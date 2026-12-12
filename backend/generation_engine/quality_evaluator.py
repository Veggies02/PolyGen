"""
Component Collision Validation & Structural Geometry Quality Evaluator for PolyGen GEM-03.
Distinguishes intentional joint overlaps from unintended collisions, detects
floating attachments and duplicate parts, and measures mesh quality metrics.
"""

from __future__ import annotations

import time
from collections import deque
from typing import Any, Dict, List, Optional, Set, Tuple

import numpy as np
import trimesh
from pydantic import BaseModel, Field

from .spec_schema import ComponentSpec, ObjectSpecification, RelationshipSpec


class CollisionPair(BaseModel):
    component_a: str
    component_b: str
    penetration_depth: List[float]
    overlap_ratio: float
    reason: str


class CollisionValidationReport(BaseModel):
    passed: bool = True
    unintended_collisions: List[CollisionPair] = Field(default_factory=list)
    floating_attachments: List[str] = Field(default_factory=list)
    duplicate_components: List[Tuple[str, str]] = Field(default_factory=list)
    graph_connected_components: int = 1
    validation_time_seconds: float = 0.0


class GeometryQualityReport(BaseModel):
    # Geometric validity
    is_geometrically_valid: bool = True
    polygon_count: int = 0
    vertex_count: int = 0
    degenerate_face_count: int = 0
    non_manifold_edge_count: int = 0
    normal_consistency_ratio: float = 1.0
    watertight_component_count: int = 0
    object_dimensions: List[float] = Field(default_factory=lambda: [0.0, 0.0, 0.0])

    # Structural correctness
    component_count: int = 0
    graph_connected_components: int = 1
    attachment_validity_ratio: float = 1.0
    unintended_collision_count: int = 0
    floating_component_count: int = 0
    duplicate_component_count: int = 0
    structural_score: float = 1.0
    score_formula: str = (
        "clamp(1.0 - 0.25*unintended_collisions - 0.15*floating_components "
        "- 0.20*(degenerate_faces>0) - 0.15*(graph_components>1), 0.0, 1.0)"
    )

    # Material quality
    distinct_material_count: int = 1
    has_pbr_properties: bool = True

    # Visual resemblance (never inferred from mesh statistics alone)
    visual_resemblance_status: str = "requires_visual_inspection"
    evaluation_time_seconds: float = 0.0


class QualityEvaluator:
    """
    Performs geometry-aware collision detection, attachment checking, and
    structured mesh quality analysis on assembled multi-component models.
    """

    HOLLOW_PRIMITIVES = {"tube", "torus", "hollow_truncated_cone", "cutout_panel"}

    @classmethod
    def validate_collisions(
        cls,
        spec: ObjectSpecification,
        component_meshes: Dict[str, trimesh.Trimesh],
    ) -> CollisionValidationReport:
        t0 = time.perf_counter()
        comp_map = {c.name: c for c in spec.components}
        names = [c.name for c in spec.components if c.name in component_meshes]

        # Build relationship adjacency
        adj: Dict[str, Set[str]] = {n: set() for n in names}
        related_pairs: Set[Tuple[str, str]] = set()
        for c in spec.components:
            if c.attach_to and c.attach_to in adj and c.name in adj:
                adj[c.name].add(c.attach_to)
                adj[c.attach_to].add(c.name)
                related_pairs.add(tuple(sorted((c.name, c.attach_to))))
        for rel in spec.relationships:
            if rel.source in adj and rel.target in adj:
                adj[rel.source].add(rel.target)
                adj[rel.target].add(rel.source)
                related_pairs.add(tuple(sorted((rel.source, rel.target))))

        # Count graph-connected components
        visited: Set[str] = set()
        graph_comps = 0
        for n in names:
            if n not in visited:
                graph_comps += 1
                q = deque([n])
                visited.add(n)
                while q:
                    cur = q.popleft()
                    for nxt in adj[cur]:
                        if nxt not in visited:
                            visited.add(nxt)
                            q.append(nxt)

        # Check floating attachments for directly attached/connected relationships
        floating: List[str] = []
        checked_rel: Set[Tuple[str, str]] = set()
        for rel in spec.relationships:
            if rel.relation in {"parallel_to", "symmetrical_with"}:
                continue
            pair = tuple(sorted((rel.source, rel.target)))
            if pair in checked_rel:
                continue
            checked_rel.add(pair)
            ma = component_meshes.get(rel.source)
            mb = component_meshes.get(rel.target)
            if ma is None or mb is None:
                continue
            gap = cls._aabb_gap(ma.bounds, mb.bounds)
            # Allow small joint clearance; flag large unexplained disconnection
            max_dim = max(float(np.max(ma.extents)), float(np.max(mb.extents)), 0.5)
            if gap > max(0.35, 0.35 * max_dim):
                floating.append(f"{rel.source} -> {rel.target} (gap={gap:.3f})")

        # Pairwise unintended collision & duplicate detection
        unintended: List[CollisionPair] = []
        duplicates: List[Tuple[str, str]] = []
        for i in range(len(names)):
            for j in range(i + 1, len(names)):
                na, nb = names[i], names[j]
                ma, mb = component_meshes[na], component_meshes[nb]

                # Duplicate geometry check
                if (
                    np.allclose(ma.centroid, mb.centroid, atol=1e-4)
                    and np.allclose(ma.extents, mb.extents, atol=1e-4)
                    and len(ma.faces) == len(mb.faces)
                ):
                    duplicates.append((na, nb))

                pair = tuple(sorted((na, nb)))
                if pair in related_pairs:
                    continue  # Intentional joint / attachment overlap allowed

                # Check if they share a common parent (sibling parts like spokes/markers)
                if adj[na].intersection(adj[nb]):
                    # Siblings only flagged if severely overlapping
                    thresh = 0.60
                else:
                    thresh = 0.40

                overlap, pen = cls._aabb_overlap_ratio(ma.bounds, mb.bounds)
                if overlap > thresh and min(pen) > 0.05:
                    # Avoid AABB false positives when a component sits inside a hollow ring/frame
                    pa = comp_map[na].primitive.value
                    pb = comp_map[nb].primitive.value
                    if pa in cls.HOLLOW_PRIMITIVES or pb in cls.HOLLOW_PRIMITIVES:
                        hollow_m, other_m = (ma, mb) if pa in cls.HOLLOW_PRIMITIVES else (mb, ma)
                        # Pure-NumPy check: if all vertices of other_m are well separated from
                        # hollow_m's shell vertices, it sits cleanly inside the hollow opening.
                        pts_o = other_m.vertices[: min(60, len(other_m.vertices))]
                        pts_h = hollow_m.vertices[: min(240, len(hollow_m.vertices))]
                        if len(pts_o) > 0 and len(pts_h) > 0:
                            d_mat = np.linalg.norm(pts_o[:, None, :] - pts_h[None, :, :], axis=2)
                            if float(np.min(d_mat)) > 0.04:
                                continue
                    unintended.append(
                        CollisionPair(
                            component_a=na,
                            component_b=nb,
                            penetration_depth=[round(float(x), 4) for x in pen],
                            overlap_ratio=round(float(overlap), 4),
                            reason=f"Unrelated components '{na}' and '{nb}' intersect heavily (overlap={overlap:.2f}).",
                        )
                    )

        elapsed = round(time.perf_counter() - t0, 4)
        return CollisionValidationReport(
            passed=len(unintended) == 0 and len(duplicates) == 0,
            unintended_collisions=unintended,
            floating_attachments=floating,
            duplicate_components=duplicates,
            graph_connected_components=graph_comps,
            validation_time_seconds=elapsed,
        )

    @classmethod
    def evaluate_quality(
        cls,
        spec: ObjectSpecification,
        combined_mesh: trimesh.Trimesh,
        component_meshes: Dict[str, trimesh.Trimesh],
        collision_report: CollisionValidationReport,
    ) -> GeometryQualityReport:
        t0 = time.perf_counter()

        poly_count = int(len(combined_mesh.faces))
        vert_count = int(len(combined_mesh.vertices))
        extents = [round(float(x), 4) for x in combined_mesh.extents]

        # Degenerate faces (area <= 1e-12)
        areas = combined_mesh.area_faces if poly_count > 0 else np.array([])
        degenerate_count = int(np.sum(areas <= 1e-12)) if len(areas) > 0 else 0

        # Non-manifold edges (edges shared by != 2 faces)
        non_manifold_edges = 0
        if poly_count > 0:
            edges = combined_mesh.edges_sorted
            _, counts = np.unique(edges, axis=0, return_counts=True)
            non_manifold_edges = int(np.sum(counts != 2))

        # Surface normal consistency (finite unit normals)
        normal_ratio = 1.0
        if poly_count > 0:
            fn = combined_mesh.face_normals
            norms = np.linalg.norm(fn, axis=1)
            valid_n = np.isfinite(norms) & (norms > 0.5)
            normal_ratio = round(float(np.mean(valid_n)), 4)

        watertight_comps = sum(1 for m in component_meshes.values() if bool(m.is_watertight))

        # Distinct materials
        mat_sigs = {
            (c.material.category, c.material.base_color_rgb, round(c.material.metallic, 2), round(c.material.roughness, 2))
            for c in spec.components
        }

        total_rels = max(1, len(spec.relationships))
        valid_rels = max(0, total_rels - len(collision_report.floating_attachments))
        attach_ratio = round(valid_rels / float(total_rels), 4)

        raw_score = (
            1.0
            - 0.25 * len(collision_report.unintended_collisions)
            - 0.15 * len(collision_report.floating_attachments)
            - (0.20 if degenerate_count > 0 else 0.0)
            - (0.15 if collision_report.graph_connected_components > 1 else 0.0)
        )
        structural_score = round(max(0.0, min(1.0, raw_score)), 4)

        return GeometryQualityReport(
            is_geometrically_valid=(poly_count > 0 and degenerate_count == 0 and normal_ratio > 0.99),
            polygon_count=poly_count,
            vertex_count=vert_count,
            degenerate_face_count=degenerate_count,
            non_manifold_edge_count=non_manifold_edges,
            normal_consistency_ratio=normal_ratio,
            watertight_component_count=watertight_comps,
            object_dimensions=extents,
            component_count=len(component_meshes),
            graph_connected_components=collision_report.graph_connected_components,
            attachment_validity_ratio=attach_ratio,
            unintended_collision_count=len(collision_report.unintended_collisions),
            floating_component_count=len(collision_report.floating_attachments),
            duplicate_component_count=len(collision_report.duplicate_components),
            structural_score=structural_score,
            distinct_material_count=len(mat_sigs),
            has_pbr_properties=True,
            visual_resemblance_status="requires_visual_inspection",
            evaluation_time_seconds=round(time.perf_counter() - t0, 4),
        )

    @staticmethod
    def _aabb_gap(b1: np.ndarray, b2: np.ndarray) -> float:
        dx = max(0.0, float(b1[0][0] - b2[1][0]), float(b2[0][0] - b1[1][0]))
        dy = max(0.0, float(b1[0][1] - b2[1][1]), float(b2[0][1] - b1[1][1]))
        dz = max(0.0, float(b1[0][2] - b2[1][2]), float(b2[0][2] - b1[1][2]))
        return float(np.sqrt(dx * dx + dy * dy + dz * dz))

    @staticmethod
    def _aabb_overlap_ratio(b1: np.ndarray, b2: np.ndarray) -> Tuple[float, np.ndarray]:
        ov_x = max(0.0, min(float(b1[1][0]), float(b2[1][0])) - max(float(b1[0][0]), float(b2[0][0])))
        ov_y = max(0.0, min(float(b1[1][1]), float(b2[1][1])) - max(float(b1[0][1]), float(b2[0][1])))
        ov_z = max(0.0, min(float(b1[1][2]), float(b2[1][2])) - max(float(b1[0][2]), float(b2[0][2])))
        pen = np.array([ov_x, ov_y, ov_z], dtype=np.float64)
        vol_ov = ov_x * ov_y * ov_z
        if vol_ov <= 0.0:
            return 0.0, pen
        vol1 = float(np.prod(np.maximum(b1[1] - b1[0], 1e-6)))
        vol2 = float(np.prod(np.maximum(b2[1] - b2[0], 1e-6)))
        return vol_ov / min(vol1, vol2), pen
