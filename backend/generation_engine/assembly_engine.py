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
    AssemblySpec,
    ComponentSpec,
    DimensionConstraints,
    MaterialSpec,
    ObjectSpecification,
    RelationshipSpec,
    RelationshipType,
    SpecificationValidationError,
    TransformSpec,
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
    component_specs: Dict[str, Any] = Field(default_factory=dict)
    hierarchy_tree: Optional[Dict[str, Any]] = None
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
        # Stage A: Recursive Geometry Construction & Transform Propagation
        # ------------------------------------------------------------------
        t_const0 = time.perf_counter()
        built_meshes: Dict[str, trimesh.Trimesh] = {}
        local_meshes: Dict[str, trimesh.Trimesh] = {}
        comp_local_mats: Dict[str, np.ndarray] = {}
        comp_parent_asm: Dict[str, str] = {}
        comp_map: Dict[str, ComponentSpec] = {}
        asm_components: Dict[str, List[str]] = {}
        instance_cache: Dict[str, trimesh.Trimesh] = {}
        errors: List[str] = []
        warnings: List[str] = []

        root_asm = spec.to_hierarchical()
        has_explicit_hierarchy = (spec.root_assembly is not None) or bool(spec.assemblies)

        scene = trimesh.Scene()
        asm_graph_nodes: List[Tuple[str, Optional[str], np.ndarray]] = []

        def _build_recursive(
            asm: AssemblySpec,
            parent_world: np.ndarray,
            parent_node_name: Optional[str],
            inherited_mat: Optional[MaterialSpec],
            overrides: Dict[str, MaterialSpec],
            parent_visible: bool,
        ) -> Dict[str, Any]:
            local_mat = cls._transform_to_matrix(asm.transform)
            world_mat = parent_world @ local_mat
            eff_mat = asm.material if asm.material is not None else (inherited_mat if asm.inherit_material else None)
            merged_overrides = {**overrides, **asm.material_overrides}
            eff_visible = parent_visible and asm.visible
            asm_components[asm.id] = []
            asm_graph_nodes.append((asm.id, parent_node_name, local_mat))

            child_comp_nodes: List[Dict[str, Any]] = []
            for comp in asm.components:
                eff_comp = comp
                if comp.name in merged_overrides:
                    eff_comp = comp.model_copy(update={"material": merged_overrides[comp.name]})
                elif comp.inherit_material and eff_mat is not None:
                    eff_comp = comp.model_copy(update={"material": eff_mat})
                if eff_comp.parent_id is None:
                    eff_comp = eff_comp.model_copy(update={"parent_id": asm.id})

                comp_map[eff_comp.name] = eff_comp
                comp_parent_asm[eff_comp.name] = asm.id
                asm_components[asm.id].append(eff_comp.name)

                # Geometry instancing cache
                if eff_comp.instance_of and eff_comp.instance_of in instance_cache:
                    base_mesh = instance_cache[eff_comp.instance_of].copy()
                else:
                    base_mesh = ComponentLibrary.build_component(eff_comp, poly_budget=complexity)
                    instance_cache[eff_comp.name] = base_mesh
                    if eff_comp.instance_of:
                        instance_cache[eff_comp.instance_of] = base_mesh

                c_local_mat = cls._transform_to_matrix(eff_comp.transform)
                c_world_mat = world_mat @ c_local_mat
                world_mesh = base_mesh.copy()
                world_mesh.apply_transform(c_world_mat)

                comp_errs = cls._validate_single_mesh(world_mesh, eff_comp.name)
                if comp_errs:
                    errors.extend(comp_errs)
                    continue

                local_meshes[eff_comp.name] = base_mesh
                comp_local_mats[eff_comp.name] = c_local_mat
                built_meshes[eff_comp.name] = world_mesh
                child_comp_nodes.append({
                    "id": eff_comp.id or eff_comp.name,
                    "name": eff_comp.name,
                    "node_type": "component",
                    "primitive": eff_comp.primitive.value,
                    "parent_id": asm.id,
                    "visible": eff_visible and eff_comp.visible,
                    "material": {
                        "name": eff_comp.material.name,
                        "category": eff_comp.material.category,
                        "alpha_mode": eff_comp.material.alpha_mode,
                        "color_rgb": list(eff_comp.material.base_color_rgb),
                    },
                    "dimensions": [round(float(x), 4) for x in world_mesh.extents],
                    "transform": {
                        "position": list(eff_comp.transform.position),
                        "rotation_deg": list(eff_comp.transform.rotation_deg),
                        "scale": list(eff_comp.transform.scale),
                    },
                    "metadata": eff_comp.metadata,
                })

            child_asm_nodes: List[Dict[str, Any]] = []
            for child_asm in asm.child_assemblies:
                child_node = _build_recursive(
                    child_asm,
                    world_mat,
                    asm.id,
                    eff_mat,
                    merged_overrides,
                    eff_visible,
                )
                child_asm_nodes.append(child_node)
                asm_components[asm.id].extend(asm_components.get(child_asm.id, []))

            return {
                "id": asm.id,
                "name": asm.name,
                "node_type": "assembly",
                "parent_id": parent_node_name,
                "visible": eff_visible,
                "transform": {
                    "position": list(asm.transform.position),
                    "rotation_deg": list(asm.transform.rotation_deg),
                    "scale": list(asm.transform.scale),
                },
                "metadata": asm.metadata,
                "components": child_comp_nodes,
                "child_assemblies": child_asm_nodes,
            }

        hierarchy_tree = _build_recursive(
            root_asm,
            np.eye(4, dtype=np.float64),
            None,
            spec.primary_material,
            {},
            True,
        )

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
                component_specs=comp_map,
                hierarchy_tree=hierarchy_tree,
                validation=report,
                construction_time_seconds=construction_s,
                assembly_time_seconds=round(time.perf_counter() - t_asm0, 4),
            )

        # Solve explicit spatial relationships (supporting both components & assemblies)
        cls._solve_relationships(built_meshes, comp_map, spec.relationships, asm_components=asm_components)

        # Apply real-world DimensionConstraints scaling if specified
        if spec.dimensions.has_explicit_constraints():
            cls._apply_dimension_constraints(built_meshes, spec.dimensions)

        ordered_meshes: List[trimesh.Trimesh] = []
        face_colors_chunks: List[np.ndarray] = []
        face_rough_chunks: List[np.ndarray] = []
        face_metal_chunks: List[np.ndarray] = []

        # Populate hierarchical scene graph
        if has_explicit_hierarchy:
            for asm_id, parent_id, lmat in asm_graph_nodes:
                frame_from = parent_id if parent_id is not None else scene.graph.base_frame
                scene.graph.update(frame_to=asm_id, frame_from=frame_from, matrix=lmat)

        for cname, comp in comp_map.items():
            mesh = built_meshes.get(cname)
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
            if has_explicit_hierarchy and cname in local_meshes and cname in comp_parent_asm:
                lmesh = local_meshes[cname].copy()
                cls._apply_component_material(lmesh, comp)
                scene.add_geometry(
                    lmesh,
                    node_name=cname,
                    geom_name=cname,
                    parent_node_name=comp_parent_asm[cname],
                    transform=comp_local_mats[cname],
                )
            else:
                scene.add_geometry(mesh, node_name=cname, geom_name=cname)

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
                component_specs=comp_map,
                hierarchy_tree=hierarchy_tree,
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
            component_specs=comp_map,
            hierarchy_tree=hierarchy_tree,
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

    @staticmethod
    def _transform_to_matrix(t: TransformSpec) -> np.ndarray:
        """Builds a 4x4 homogeneous transform matrix T * R(xyz) * S."""
        sx, sy, sz = t.scale
        S = np.diag([sx, sy, sz, 1.0])
        rx, ry, rz = (math.radians(a) for a in t.rotation_deg)
        R = trimesh.transformations.euler_matrix(rx, ry, rz, axes="sxyz")
        T = trimesh.transformations.translation_matrix(t.position)
        return T @ R @ S

    @classmethod
    def _solve_relationships(
        cls,
        meshes: Dict[str, trimesh.Trimesh],
        comp_map: Dict[str, ComponentSpec],
        relationships: List[RelationshipSpec],
        asm_components: Optional[Dict[str, List[str]]] = None,
    ) -> None:
        """
        Resolves relative component and assembly positions for relationships flagged with
        `solve_position=True` or components with `use_relative_placement=True`, rejecting
        circular dependency chains.
        """
        asm_components = asm_components or {}

        # Validate circular solve_position dependency chains
        dep_adj: Dict[str, List[str]] = {}
        for rel in relationships:
            src_comp = comp_map.get(rel.source)
            if rel.solve_position or (src_comp and src_comp.use_relative_placement):
                dep_adj.setdefault(rel.source, []).append(rel.target)
        state: Dict[str, int] = {}

        def _dfs_cycle(node: str) -> None:
            state[node] = 1
            for nxt in dep_adj.get(node, []):
                if state.get(nxt) == 1:
                    raise SpecificationValidationError(
                        f"Circular spatial relationship dependency detected involving '{node}' -> '{nxt}'."
                    )
                if state.get(nxt, 0) == 0 and nxt in dep_adj:
                    _dfs_cycle(nxt)
            state[node] = 2

        for node in list(dep_adj.keys()):
            if state.get(node, 0) == 0:
                _dfs_cycle(node)

        def _group_meshes(key: str) -> List[trimesh.Trimesh]:
            if key in meshes:
                return [meshes[key]]
            if key in asm_components:
                return [meshes[c] for c in asm_components[key] if c in meshes]
            return []

        def _group_bounds(group: List[trimesh.Trimesh]) -> np.ndarray:
            mins = np.min([m.bounds[0] for m in group], axis=0)
            maxs = np.max([m.bounds[1] for m in group], axis=0)
            return np.vstack([mins, maxs])

        for rel in relationships:
            src_comp = comp_map.get(rel.source)
            if not rel.solve_position and not (src_comp and src_comp.use_relative_placement):
                continue
            src_group = _group_meshes(rel.source)
            tgt_group = _group_meshes(rel.target)
            if not src_group or not tgt_group:
                continue

            sb = _group_bounds(src_group)
            tb = _group_bounds(tgt_group)
            sc = (sb[0] + sb[1]) * 0.5
            tc = (tb[0] + tb[1]) * 0.5
            ox, oy, oz = rel.offset
            r_type = rel.relation

            def _translate_src(delta: List[float]) -> None:
                for m in src_group:
                    m.apply_translation(delta)

            if r_type == RelationshipType.POSITIONED_ABOVE.value:
                _translate_src([tc[0] - sc[0] + ox, (tb[1][1] + rel.clearance) - sb[0][1] + oy, tc[2] - sc[2] + oz])

            elif r_type == RelationshipType.POSITIONED_BELOW.value:
                _translate_src([tc[0] - sc[0] + ox, (tb[0][1] - rel.clearance) - sb[1][1] + oy, tc[2] - sc[2] + oz])

            elif r_type in {
                RelationshipType.ATTACHED_TO.value,
                RelationshipType.CONNECTED_TO.value,
                RelationshipType.MOUNTED_ON.value,
                RelationshipType.FIXED_TO.value,
            }:
                anchor = (rel.anchor or "top").lower()
                dx = tc[0] - sc[0] + ox
                dy = tc[1] - sc[1] + oy
                dz = tc[2] - sc[2] + oz
                if anchor == "top":
                    dy = (tb[1][1] - sb[0][1]) + rel.clearance + oy
                elif anchor == "bottom":
                    dy = (tb[0][1] - sb[1][1]) - rel.clearance + oy
                elif anchor == "front":
                    dz = (tb[1][2] - sb[0][2]) + rel.clearance + oz
                elif anchor == "back":
                    dz = (tb[0][2] - sb[1][2]) - rel.clearance + oz
                elif anchor == "right":
                    dx = (tb[1][0] - sb[0][0]) + rel.clearance + ox
                elif anchor == "left":
                    dx = (tb[0][0] - sb[1][0]) - rel.clearance + ox
                _translate_src([dx, dy, dz])

            elif r_type in {
                RelationshipType.INSIDE.value,
                RelationshipType.SURROUNDING.value,
                RelationshipType.INSERTED_INTO.value,
                RelationshipType.CONCENTRIC_WITH.value,
            }:
                _translate_src([tc[0] - sc[0] + ox, tc[1] - sc[1] + oy, tc[2] - sc[2] + oz])

            elif r_type == RelationshipType.ALIGNED_WITH.value:
                axis = (rel.anchor or "xz").lower()
                dx = (tc[0] - sc[0] + ox) if "x" in axis else ox
                dy = (tc[1] - sc[1] + oy) if "y" in axis else oy
                dz = (tc[2] - sc[2] + oz) if "z" in axis else oz
                _translate_src([dx, dy, dz])

            elif r_type in {RelationshipType.OFFSET_FROM.value, RelationshipType.SLIDES_ALONG.value}:
                _translate_src([(tc[0] + ox) - sc[0], (tc[1] + oy) - sc[1], (tc[2] + oz) - sc[2]])

            elif r_type in {RelationshipType.SYMMETRICAL_WITH.value, RelationshipType.MIRRORED_ACROSS.value}:
                axis = (rel.mirror_axis or "x").lower()
                target_pos = tc.copy()
                if axis == "x":
                    target_pos[0] = -tc[0]
                elif axis == "y":
                    target_pos[1] = -tc[1]
                elif axis == "z":
                    target_pos[2] = -tc[2]
                _translate_src([target_pos[0] - sc[0] + ox, target_pos[1] - sc[1] + oy, target_pos[2] - sc[2] + oz])

            elif r_type in {
                RelationshipType.ROTATED_RELATIVE_TO.value,
                RelationshipType.ROTATES_AROUND.value,
                RelationshipType.PERPENDICULAR_TO.value,
                RelationshipType.PARALLEL_TO.value,
            }:
                rx, ry, rz = (math.radians(a) for a in rel.angle_deg)
                if r_type == RelationshipType.PERPENDICULAR_TO.value and rx == 0.0 and ry == 0.0 and rz == 0.0:
                    ry = math.pi / 2.0
                if rx != 0.0 or ry != 0.0 or rz != 0.0:
                    pivot = tc if r_type == RelationshipType.ROTATES_AROUND.value else sc
                    rmat = trimesh.transformations.euler_matrix(rx, ry, rz, axes="sxyz")
                    for m in src_group:
                        m.apply_translation(-pivot)
                        m.apply_transform(rmat)
                        m.apply_translation(pivot)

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
