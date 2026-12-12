"""
Assembly Engine and Pre-Pipeline Mesh Validator for PolyGen GEM-02.
Constructs multi-component 3D scenes from ObjectSpecification, solves explicit
spatial relationships, applies real-world dimensional constraints, validates
geometry integrity, and preserves per-component material identities.
"""

from __future__ import annotations

import math
import time
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import trimesh
from pydantic import BaseModel, Field

from .component_library import ComponentLibrary
from .quality_evaluator import (
    CollisionValidationReport,
    GeometryQualityReport,
    QualityEvaluator,
)
from .spec_schema import (
    ComponentSpec,
    DimensionConstraints,
    ObjectSpecification,
    RelationshipSpec,
    RelationshipType,
)


class AssemblyValidationReport(BaseModel):
    is_valid: bool = True
    component_count: int = 0
    total_vertices: int = 0
    total_faces: int = 0
    bounds_min: List[float] = Field(default_factory=lambda: [0.0, 0.0, 0.0])
    bounds_max: List[float] = Field(default_factory=lambda: [0.0, 0.0, 0.0])
    extents: List[float] = Field(default_factory=lambda: [0.0, 0.0, 0.0])
    has_finite_coords: bool = True
    has_valid_indices: bool = True
    has_non_zero_extents: bool = True
    errors: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)


class AssemblyResult(BaseModel):
    success: bool = True
    object_name: str
    category: str
    scene: Any = None
    combined_mesh: Any = None
    component_meshes: Dict[str, Any] = Field(default_factory=dict)
    face_component_colors: Optional[Any] = None  # (F, 3) uint8 per-face albedo for UV baking
    face_component_roughness: Optional[Any] = None  # (F,) float32 per-face roughness
    face_component_metallic: Optional[Any] = None   # (F,) float32 per-face metallic
    validation: AssemblyValidationReport
    collision_report: Optional[CollisionValidationReport] = None
    quality_report: Optional[GeometryQualityReport] = None
    construction_time_seconds: float = 0.0
    assembly_time_seconds: float = 0.0
    validation_time_seconds: float = 0.0

    model_config = {"arbitrary_types_allowed": True}


class AssemblyEngine:
    """
    Constructs, positions via relationships, scales to dimensional constraints,
    and validates multi-component 3D assemblies.
    """

    MAX_REASONABLE_FACES: int = 175_000

    @classmethod
    def assemble(cls, spec: ObjectSpecification) -> AssemblyResult:
        spec.validate_for_construction()
        complexity = spec.complexity or spec.poly_budget

        # ------------------------------------------------------------------
        # Stage A: Geometry Construction (primitive generation)
        # ------------------------------------------------------------------
        t_const0 = time.perf_counter()
        built_meshes: Dict[str, trimesh.Trimesh] = {}
        comp_map: Dict[str, ComponentSpec] = {c.name: c for c in spec.components}
        errors: List[str] = []
        warnings: List[str] = []

        for comp in spec.components:
            mesh = ComponentLibrary.build_component(comp, poly_budget=complexity)
            mesh = cls._apply_transform(mesh, comp)
            comp_errs = cls._validate_single_mesh(mesh, comp.name)
            if comp_errs:
                errors.extend(comp_errs)
                continue
            built_meshes[comp.name] = mesh

        construction_s = round(time.perf_counter() - t_const0, 4)

        # ------------------------------------------------------------------
        # Stage B: Relationship Solving, Dimension Scaling & Scene Assembly
        # ------------------------------------------------------------------
        t_asm0 = time.perf_counter()
        if not built_meshes or errors:
            report = AssemblyValidationReport(
                is_valid=False,
                component_count=len(built_meshes),
                errors=errors or ["Assembly produced zero valid component meshes."],
                warnings=warnings,
            )
            return AssemblyResult(
                success=False,
                object_name=spec.object_name,
                category=spec.category,
                scene=trimesh.Scene(),
                combined_mesh=None,
                component_meshes=built_meshes,
                validation=report,
                construction_time_seconds=construction_s,
                assembly_time_seconds=round(time.perf_counter() - t_asm0, 4),
            )

        # Solve explicit spatial relationships (positioned_above, attached_to, inside, etc.)
        cls._solve_relationships(built_meshes, comp_map, spec.relationships)

        # Apply real-world DimensionConstraints scaling if specified
        if spec.dimensions.has_explicit_constraints():
            cls._apply_dimension_constraints(built_meshes, spec.dimensions)

        scene = trimesh.Scene()
        ordered_meshes: List[trimesh.Trimesh] = []
        face_colors_chunks: List[np.ndarray] = []
        face_rough_chunks: List[np.ndarray] = []
        face_metal_chunks: List[np.ndarray] = []

        for comp in spec.components:
            mesh = built_meshes.get(comp.name)
            if mesh is None:
                continue
            cls._apply_component_material(mesh, comp)
            r, g, b = comp.material.base_color_rgb
            rgb_u8 = np.array([int(round(r * 255)), int(round(g * 255)), int(round(b * 255))], dtype=np.uint8)
            n_faces = len(mesh.faces)
            face_colors_chunks.append(np.tile(rgb_u8, (n_faces, 1)))
            face_rough_chunks.append(np.full(n_faces, float(comp.material.roughness), dtype=np.float32))
            face_metal_chunks.append(np.full(n_faces, float(comp.material.metallic), dtype=np.float32))
            ordered_meshes.append(mesh)
            scene.add_geometry(mesh, node_name=comp.name, geom_name=comp.name)

        combined = trimesh.util.concatenate(ordered_meshes)
        face_component_colors = np.vstack(face_colors_chunks) if face_colors_chunks else None
        face_component_roughness = np.concatenate(face_rough_chunks) if face_rough_chunks else None
        face_component_metallic = np.concatenate(face_metal_chunks) if face_metal_chunks else None
        assembly_s = round(time.perf_counter() - t_asm0, 4)

        # ------------------------------------------------------------------
        # Stage C: Pre-Pipeline Validation, Collision Check & Quality Analysis
        # ------------------------------------------------------------------
        t_val0 = time.perf_counter()
        report = cls.validate_assembled_mesh(combined, component_count=len(ordered_meshes), warnings=warnings)
        collision_rep = QualityEvaluator.validate_collisions(spec, built_meshes)
        quality_rep = QualityEvaluator.evaluate_quality(spec, combined, built_meshes, collision_rep)
        if collision_rep.unintended_collisions:
            warnings.extend([c.reason for c in collision_rep.unintended_collisions])
        validation_s = round(time.perf_counter() - t_val0, 4)

        if not report.is_valid:
            return AssemblyResult(
                success=False,
                object_name=spec.object_name,
                category=spec.category,
                scene=scene,
                combined_mesh=combined,
                component_meshes=built_meshes,
                face_component_colors=face_component_colors,
                face_component_roughness=face_component_roughness,
                face_component_metallic=face_component_metallic,
                validation=report,
                collision_report=collision_rep,
                quality_report=quality_rep,
                construction_time_seconds=construction_s,
                assembly_time_seconds=assembly_s,
                validation_time_seconds=validation_s,
            )

        return AssemblyResult(
            success=True,
            object_name=spec.object_name,
            category=spec.category,
            scene=scene,
            combined_mesh=combined,
            component_meshes=built_meshes,
            face_component_colors=face_component_colors,
            face_component_roughness=face_component_roughness,
            face_component_metallic=face_component_metallic,
            validation=report,
            collision_report=collision_rep,
            quality_report=quality_rep,
            construction_time_seconds=construction_s,
            assembly_time_seconds=assembly_s,
            validation_time_seconds=validation_s,
        )

    @classmethod
    def _solve_relationships(
        cls,
        meshes: Dict[str, trimesh.Trimesh],
        comp_map: Dict[str, ComponentSpec],
        relationships: List[RelationshipSpec],
    ) -> None:
        """
        Resolves relative component positions for relationships flagged with
        `solve_position=True` or components with `use_relative_placement=True`.
        """
        for rel in relationships:
            src_comp = comp_map.get(rel.source)
            if not rel.solve_position and not (src_comp and src_comp.use_relative_placement):
                continue
            src = meshes.get(rel.source)
            tgt = meshes.get(rel.target)
            if src is None or tgt is None:
                continue

            sb = src.bounds
            tb = tgt.bounds
            sc = (sb[0] + sb[1]) * 0.5
            tc = (tb[0] + tb[1]) * 0.5
            ox, oy, oz = rel.offset
            r_type = rel.relation

            if r_type == RelationshipType.POSITIONED_ABOVE.value:
                dx = tc[0] - sc[0] + ox
                dy = (tb[1][1] + rel.clearance) - sb[0][1] + oy
                dz = tc[2] - sc[2] + oz
                src.apply_translation([dx, dy, dz])

            elif r_type == RelationshipType.POSITIONED_BELOW.value:
                dx = tc[0] - sc[0] + ox
                dy = (tb[0][1] - rel.clearance) - sb[1][1] + oy
                dz = tc[2] - sc[2] + oz
                src.apply_translation([dx, dy, dz])

            elif r_type in {RelationshipType.ATTACHED_TO.value, RelationshipType.CONNECTED_TO.value}:
                anchor = (rel.anchor or "top").lower()
                dx = tc[0] - sc[0] + ox
                dy = tc[1] - sc[1] + oy
                dz = tc[2] - sc[2] + oz
                if anchor == "top":
                    dy = (tb[1][1] - sb[0][1]) + oy
                elif anchor == "bottom":
                    dy = (tb[0][1] - sb[1][1]) + oy
                elif anchor == "front":
                    dz = (tb[1][2] - sb[0][2]) + oz
                elif anchor == "back":
                    dz = (tb[0][2] - sb[1][2]) + oz
                elif anchor == "right":
                    dx = (tb[1][0] - sb[0][0]) + ox
                elif anchor == "left":
                    dx = (tb[0][0] - sb[1][0]) + ox
                src.apply_translation([dx, dy, dz])

            elif r_type in {RelationshipType.INSIDE.value, RelationshipType.SURROUNDING.value}:
                src.apply_translation([tc[0] - sc[0] + ox, tc[1] - sc[1] + oy, tc[2] - sc[2] + oz])

            elif r_type == RelationshipType.SYMMETRICAL_WITH.value:
                axis = (rel.mirror_axis or "x").lower()
                target_pos = tc.copy()
                if axis == "x":
                    target_pos[0] = -tc[0]
                elif axis == "z":
                    target_pos[2] = -tc[2]
                src.apply_translation([target_pos[0] - sc[0] + ox, target_pos[1] - sc[1] + oy, target_pos[2] - sc[2] + oz])

            elif r_type in {
                RelationshipType.ROTATED_RELATIVE_TO.value,
                RelationshipType.PERPENDICULAR_TO.value,
                RelationshipType.PARALLEL_TO.value,
            }:
                rx, ry, rz = (math.radians(a) for a in rel.angle_deg)
                if r_type == RelationshipType.PERPENDICULAR_TO.value and rx == 0.0 and ry == 0.0 and rz == 0.0:
                    ry = math.pi / 2.0
                if rx != 0.0 or ry != 0.0 or rz != 0.0:
                    center = (src.bounds[0] + src.bounds[1]) * 0.5
                    src.apply_translation(-center)
                    src.apply_transform(trimesh.transformations.euler_matrix(rx, ry, rz, axes="sxyz"))
                    src.apply_translation(center)

    @classmethod
    def _apply_dimension_constraints(
        cls,
        meshes: Dict[str, trimesh.Trimesh],
        dims: DimensionConstraints,
    ) -> None:
        """Scales all assembled components to satisfy real-world DimensionConstraints (meters)."""
        combined_tmp = trimesh.util.concatenate(list(meshes.values()))
        ext = combined_tmp.extents
        cur_w, cur_h, cur_d = float(ext[0]), float(ext[1]), float(ext[2])
        if cur_w <= 1e-6 or cur_h <= 1e-6 or cur_d <= 1e-6:
            return

        # Base uniform scale from primary provided dimension
        sx = sy = sz = 1.0
        if dims.target_height is not None:
            uniform = dims.target_height / cur_h
            sx = sy = sz = uniform
        elif dims.target_diameter is not None:
            uniform = dims.target_diameter / max(cur_w, cur_d)
            sx = sy = sz = uniform
        elif dims.target_width is not None:
            uniform = dims.target_width / cur_w
            sx = sy = sz = uniform
        elif dims.target_depth is not None:
            uniform = dims.target_depth / cur_d
            sx = sy = sz = uniform

        # Apply independent axis overrides if explicitly specified
        if dims.target_width is not None:
            sx = dims.target_width / cur_w
        if dims.target_height is not None:
            sy = dims.target_height / cur_h
        if dims.target_depth is not None:
            sz = dims.target_depth / cur_d
        if dims.target_diameter is not None:
            sx = dims.target_diameter / cur_w
            sz = dims.target_diameter / cur_d

        # Apply aspect_ratio (width : height) if specified
        if dims.aspect_ratio is not None:
            ar_w, ar_h = dims.aspect_ratio
            desired_ratio = ar_w / ar_h
            new_h = cur_h * sy
            sx = (new_h * desired_ratio) / cur_w

        # Scale around floor center (min_y stays anchored)
        min_y = float(combined_tmp.bounds[0][1])
        smat = np.diag([sx, sy, sz, 1.0])
        for m in meshes.values():
            m.apply_translation([0.0, -min_y, 0.0])
            m.apply_transform(smat)
            m.apply_translation([0.0, min_y, 0.0])

    @staticmethod
    def _apply_transform(mesh: trimesh.Trimesh, comp: ComponentSpec) -> trimesh.Trimesh:
        m = mesh.copy()
        sx, sy, sz = comp.transform.scale
        if (sx, sy, sz) != (1.0, 1.0, 1.0):
            m.apply_transform(np.diag([sx, sy, sz, 1.0]))

        rx, ry, rz = (math.radians(a) for a in comp.transform.rotation_deg)
        if rx != 0.0 or ry != 0.0 or rz != 0.0:
            m.apply_transform(trimesh.transformations.euler_matrix(rx, ry, rz, axes="sxyz"))

        tx, ty, tz = comp.transform.position
        if tx != 0.0 or ty != 0.0 or tz != 0.0:
            m.apply_translation([tx, ty, tz])
        return m

    @staticmethod
    def _apply_component_material(mesh: trimesh.Trimesh, comp: ComponentSpec) -> None:
        r, g, b = comp.material.base_color_rgb
        alpha = int(round(comp.material.opacity * 255))
        rgba_u8 = [int(round(r * 255)), int(round(g * 255)), int(round(b * 255)), alpha]
        mat = trimesh.visual.material.PBRMaterial(
            name=comp.material.name,
            baseColorFactor=rgba_u8,
            metallicFactor=float(comp.material.metallic),
            roughnessFactor=float(comp.material.roughness),
            alphaMode="BLEND" if comp.material.opacity < 0.99 else "OPAQUE",
            doubleSided=True,
        )
        mesh.visual = trimesh.visual.TextureVisuals(material=mat)

    @staticmethod
    def _validate_single_mesh(mesh: trimesh.Trimesh, name: str) -> List[str]:
        errs: List[str] = []
        if mesh is None or len(mesh.vertices) == 0 or len(mesh.faces) == 0:
            errs.append(f"Component '{name}' produced empty geometry.")
            return errs
        if not np.all(np.isfinite(mesh.vertices)):
            errs.append(f"Component '{name}' contains NaN or Inf vertex coordinates.")
        if np.any(mesh.faces < 0) or np.any(mesh.faces >= len(mesh.vertices)):
            errs.append(f"Component '{name}' has out-of-range face indices.")
        ext = mesh.extents
        if not np.all(np.isfinite(ext)) or float(np.max(ext)) <= 1e-6:
            errs.append(f"Component '{name}' has zero bounding-box extents.")
        return errs

    @classmethod
    def validate_assembled_mesh(
        cls,
        mesh: trimesh.Trimesh,
        component_count: int = 1,
        warnings: Optional[List[str]] = None,
    ) -> AssemblyValidationReport:
        warn_list = list(warnings or [])
        errs: List[str] = []

        if mesh is None or not isinstance(mesh, trimesh.Trimesh):
            return AssemblyValidationReport(
                is_valid=False,
                component_count=component_count,
                errors=["Assembled geometry is missing or not a Trimesh instance."],
            )

        v_count = int(len(mesh.vertices))
        f_count = int(len(mesh.faces))
        if v_count == 0 or f_count == 0:
            errs.append("Assembled mesh has empty vertices or faces.")

        finite_ok = bool(v_count > 0 and np.all(np.isfinite(mesh.vertices)))
        if not finite_ok:
            errs.append("Assembled mesh contains non-finite (NaN/Inf) coordinates.")

        indices_ok = bool(
            f_count > 0 and v_count > 0 and np.all(mesh.faces >= 0) and np.all(mesh.faces < v_count)
        )
        if not indices_ok:
            errs.append("Assembled mesh contains invalid face vertex indices.")

        extents = [0.0, 0.0, 0.0]
        bmin = [0.0, 0.0, 0.0]
        bmax = [0.0, 0.0, 0.0]
        non_zero_ext = False
        if finite_ok and v_count > 0:
            bmin = [round(float(x), 4) for x in mesh.bounds[0]]
            bmax = [round(float(x), 4) for x in mesh.bounds[1]]
            extents = [round(float(x), 4) for x in mesh.extents]
            non_zero_ext = bool(max(extents) > 1e-5)
            if not non_zero_ext:
                errs.append("Assembled mesh has zero bounding-box dimensions.")

        if f_count > cls.MAX_REASONABLE_FACES:
            warn_list.append(
                f"Assembled face count ({f_count}) exceeds {cls.MAX_REASONABLE_FACES}; "
                "downstream QEM simplification will be required before xatlas UV unwrapping."
            )

        return AssemblyValidationReport(
            is_valid=len(errs) == 0,
            component_count=component_count,
            total_vertices=v_count,
            total_faces=f_count,
            bounds_min=bmin,
            bounds_max=bmax,
            extents=extents,
            has_finite_coords=finite_ok,
            has_valid_indices=indices_ok,
            has_non_zero_extents=non_zero_ext,
            errors=errs,
            warnings=warn_list,
        )
