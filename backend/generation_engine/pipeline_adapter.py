"""
Pipeline Adapter for PolyGen GEM-04.
Executes downstream MeshValidator, MeshSimplifier (QEM), UVUnwrapper (xatlas),
ProceduralGenerator, multi-material PBR export (preserving distinct materials,
OPAQUE/MASK/BLEND transparency, baseColorTexture, metallicRoughnessTexture,
TEXCOORD_0, NORMAL attributes, and scene hierarchy) while preserving
UVUnwrapper.MAX_SAFE_FACES = 175_000.
"""

from __future__ import annotations

import time
from typing import Any, Callable, Dict, List, Optional, Tuple

import numpy as np
from PIL import Image, ImageDraw
import trimesh
from trimesh.exchange.obj import export_obj

from mesh_processing.mesh_simplifier import MeshSimplifier, SimplificationOptions
from mesh_processing.mesh_validator import MeshValidator
from mesh_processing.pipeline import PipelineConfig, PipelineResult
from mesh_processing.texture_mapper import MaterialConfig, TextureMapper
from mesh_processing.uv_unwrapper import UVUnwrapOptions, UVUnwrapper
from texture_engine import TextureGenerator
from .assembly_engine import AssemblyResult
from .spec_schema import ComponentSpec, MaterialSpec, ObjectSpecification


class PipelineAdapter:
    """
    Adapts GEM-04 assembled multi-part geometry to PolyGen's downstream geometry
    and PBR export pipeline with multi-material GLB fidelity and normal preservation.
    """

    BUDGET_TARGET_FACES: Dict[str, Optional[int]] = {
        "low": 3500,
        "medium": None,
        "high": None,
    }

    MAT_TO_PROC_STYLE: Dict[str, str] = {
        "wood": "wood",
        "concrete": "stone",
        "stone": "stone",
        "ceramic": "ceramic",
        "fabric": "fabric",
        "metal": "metallic",
        "brushed_aluminium": "metallic",
        "stainless_steel": "metallic",
        "painted_metal": "metallic",
        "brushed_metal": "metallic",
        "matte_metal": "metallic",
        "glass": "ceramic",
        "rubber": "carbon_fiber",
        "plastic": "metallic",
    }

    HARD_EDGE_PRIMITIVES = {"box", "beveled_box", "cutout_panel", "extruded_profile", "gear", "panel"}

    @classmethod
    def process(
        cls,
        spec: ObjectSpecification,
        assembly: AssemblyResult,
        title: str,
        seed: Optional[int] = None,
        progress_callback: Optional[Callable[[int, str], None]] = None,
    ) -> Dict[str, Any]:
        if not assembly.success or assembly.combined_mesh is None:
            errs = "; ".join(assembly.validation.errors) or "Assembly validation failed"
            raise RuntimeError(f"GEM-04 Assembly failed for '{spec.object_name}': {errs}")

        pmat = spec.primary_material
        target_faces = cls.BUDGET_TARGET_FACES.get(spec.poly_budget.lower())
        if target_faces is not None and len(assembly.combined_mesh.faces) <= target_faces:
            target_faces = None

        tex_style = (
            spec.style
            if spec.style.lower() in {"scifi", "cyberpunk", "organic"}
            else cls.MAT_TO_PROC_STYLE.get(pmat.category, "metallic")
        )

        cfg = PipelineConfig(
            apply_texture=True,
            generate_procedural_texture=True,
            texture_prompt=spec.prompt,
            texture_style=tex_style,
            use_calibration_texture=False,
            texture_resolution=512,
            uv_padding=2,
            texture_seed=seed,
            metallic_factor=float(pmat.metallic),
            roughness_factor=float(pmat.roughness),
            material_name=f"{title.replace(' ', '_')}_PBR_Material",
            target_faces=target_faces,
        )

        warnings = list(assembly.validation.warnings)

        # ------------------------------------------------------------------
        # Stage 5: Mesh Validation
        # ------------------------------------------------------------------
        t_val0 = time.perf_counter()
        raw_trimesh: trimesh.Trimesh = assembly.combined_mesh
        val_report = MeshValidator.validate_trimesh(raw_trimesh)
        mesh_validation_s = round(time.perf_counter() - t_val0, 4)
        if not val_report.is_valid:
            raise RuntimeError(f"Mesh validation failed for '{title}': {'; '.join(val_report.errors)}")

        # ------------------------------------------------------------------
        # Stage 6: QEM Simplification (when target_faces < current faces)
        # ------------------------------------------------------------------
        t_qem0 = time.perf_counter()
        simp_result = None
        face_colors = assembly.face_component_colors
        qem_applied = False
        if cfg.target_faces is not None and len(raw_trimesh.faces) > cfg.target_faces:
            simp_opts = SimplificationOptions(
                target_faces=cfg.target_faces,
                preserve_boundaries=cfg.preserve_boundaries,
                preserve_topology=cfg.preserve_topology,
                validate_result=True,
            )
            simp_mesh, simp_result = MeshSimplifier.simplify(raw_trimesh, options=simp_opts, mesh_name=title)
            if simp_result.success and simp_mesh is not None:
                raw_trimesh = simp_mesh
                face_colors = None
                qem_applied = True
                warnings.extend(simp_result.warnings)
        qem_s = round(time.perf_counter() - t_qem0, 4)

        # ------------------------------------------------------------------
        # Stage 7: xatlas UV Unwrapping (preserves MAX_SAFE_FACES = 175_000)
        # ------------------------------------------------------------------
        t_uv0 = time.perf_counter()
        uv_opts = UVUnwrapOptions(
            resolution=cfg.texture_resolution,
            padding=cfg.uv_padding,
            rotate_charts=True,
            rotate_charts_to_axis=True,
        )
        unwrapped_mesh, uv_result = UVUnwrapper.unwrap(raw_trimesh, options=uv_opts, mesh_name=title)
        uv_s = round(time.perf_counter() - t_uv0, 4)
        if not uv_result.success or unwrapped_mesh is None:
            raise RuntimeError(f"UV Unwrapping failed for '{title}': {'; '.join(uv_result.errors)}")
        warnings.extend(uv_result.warnings)

        # ------------------------------------------------------------------
        # Stage 8: Procedural Texture Synthesis + Per-Component PBR Materials
        # ------------------------------------------------------------------
        t_tex0 = time.perf_counter()
        gen_res = TextureGenerator.generate(
            prompt=cfg.texture_prompt or title,
            style=cfg.texture_style,
            resolution=cfg.texture_resolution,
            seed=cfg.texture_seed,
            provider=cfg.texture_provider,
            fallback_to_procedural=cfg.texture_fallback_to_procedural,
        )
        if not gen_res.success or gen_res.image is None:
            raise RuntimeError(f"Texture synthesis failed for '{title}': {'; '.join(gen_res.errors)}")

        tex_image = gen_res.image
        mr_image = None
        use_per_part_pbr = (
            face_colors is not None
            and len(face_colors) == len(unwrapped_mesh.faces)
            and hasattr(unwrapped_mesh.visual, "uv")
            and unwrapped_mesh.visual.uv is not None
            and spec.style.lower() not in {"scifi", "cyberpunk"}
        )
        if use_per_part_pbr:
            tex_image = cls._bake_component_albedo(
                unwrapped_mesh=unwrapped_mesh,
                face_colors=face_colors,
                procedural_tex=gen_res.image,
                default_rgb=pmat.base_color_rgb,
            )
            if (
                assembly.face_component_roughness is not None
                and assembly.face_component_metallic is not None
                and len(assembly.face_component_roughness) == len(unwrapped_mesh.faces)
            ):
                mr_image = cls._bake_metallic_roughness_map(
                    unwrapped_mesh=unwrapped_mesh,
                    face_roughness=assembly.face_component_roughness,
                    face_metallic=assembly.face_component_metallic,
                    size=gen_res.image.size,
                    default_roughness=float(pmat.roughness),
                    default_metallic=float(pmat.metallic),
                )

        mat_cfg = MaterialConfig(
            name=cfg.material_name,
            base_color_factor=[1.0, 1.0, 1.0, 1.0],
            metallic_factor=1.0 if mr_image is not None else cfg.metallic_factor,
            roughness_factor=1.0 if mr_image is not None else cfg.roughness_factor,
            double_sided=True,
        )
        final_mesh, tex_result = TextureMapper.apply_texture(
            mesh=unwrapped_mesh,
            texture=tex_image,
            material_config=mat_cfg,
            mesh_name=title,
        )
        if not tex_result.success:
            raise RuntimeError(f"Texture mapping failed for '{title}': {'; '.join(tex_result.errors)}")
        if mr_image is not None and hasattr(final_mesh.visual, "material") and final_mesh.visual.material is not None:
            final_mesh.visual.material.metallicRoughnessTexture = mr_image

        cls._ensure_valid_normals(final_mesh)
        texturing_s = round(time.perf_counter() - t_tex0, 4)

        # ------------------------------------------------------------------
        # Stage 9: Multi-Material GLB (with Normals & Transparency) + OBJ + STL
        # ------------------------------------------------------------------
        t_exp0 = time.perf_counter()
        is_hierarchical = (spec.root_assembly is not None) or bool(spec.assemblies)
        if (
            (not qem_applied or is_hierarchical)
            and spec.style.lower() not in {"scifi", "cyberpunk"}
            and len(assembly.component_meshes) >= 2
        ):
            qem_ratio = (
                float(cfg.target_faces) / max(1, len(raw_trimesh.faces))
                if (qem_applied and cfg.target_faces is not None)
                else None
            )
            glb_bytes = cls._export_multi_material_glb(
                spec=spec,
                component_meshes=assembly.component_meshes,
                procedural_tex=gen_res.image,
                assembly=assembly,
                qem_ratio=qem_ratio,
            )
        else:
            glb_raw = final_mesh.export(file_type="glb", include_normals=True)
            glb_bytes = glb_raw if isinstance(glb_raw, bytes) else bytes(glb_raw)

        obj_export_res = export_obj(final_mesh, return_texture=True)
        if isinstance(obj_export_res, tuple) and len(obj_export_res) == 2:
            obj_raw, aux_files = obj_export_res
        else:
            obj_raw, aux_files = obj_export_res, {}
        obj_str = obj_raw.decode("utf-8", errors="replace") if isinstance(obj_raw, bytes) else str(obj_raw)

        stl_raw = final_mesh.export(file_type="stl")
        stl_bytes = stl_raw if isinstance(stl_raw, bytes) else str(stl_raw).encode("ascii")

        round_trip_report = TextureMapper.verify_glb_round_trip(glb_bytes)
        if not round_trip_report.get("round_trip_success", False):
            warnings.append(
                f"GLB round-trip verification advisory: {round_trip_report.get('error', 'Inspection flagged warnings')}"
            )
        export_s = round(time.perf_counter() - t_exp0, 4)

        optimization_metrics = (
            {
                "optimized": bool(simp_result.success and simp_result.reduction_percentage > 0.0),
                "algorithm": simp_result.algorithm,
                "original_face_count": simp_result.original_face_count,
                "final_face_count": simp_result.final_face_count,
                "reduction_percentage": simp_result.reduction_percentage,
                "requested_target_faces": simp_result.requested_target_faces,
                "target_reached": simp_result.target_reached,
                "execution_time_seconds": simp_result.execution_time_seconds,
                "warnings": simp_result.warnings,
            }
            if simp_result is not None
            else {
                "optimized": False,
                "algorithm": "None",
                "original_face_count": len(final_mesh.faces),
                "final_face_count": len(final_mesh.faces),
                "reduction_percentage": 0.0,
                "requested_target_faces": cfg.target_faces,
                "target_reached": False,
                "execution_time_seconds": 0.0,
                "warnings": [],
            }
        )

        attributes = {
            "is_valid": val_report.is_valid,
            "is_watertight": val_report.metrics.is_watertight,
            "surface_area": val_report.metrics.surface_area,
            "dimensions": val_report.metrics.dimensions,
            "uv_chart_count": uv_result.metrics.chart_count if uv_result.metrics else 0,
            "seam_vertex_duplications": uv_result.metrics.seam_vertex_duplications if uv_result.metrics else 0,
            "is_textured": tex_result.texture_applied,
            "texture_resolution": [cfg.texture_resolution, cfg.texture_resolution],
            "metallic_factor": cfg.metallic_factor,
            "roughness_factor": cfg.roughness_factor,
            "has_mtl": "material.mtl" in aux_files,
            "aux_files": aux_files,
            "texture_provider": cfg.texture_provider,
            "actual_texture_provider": getattr(gen_res, "actual_provider", None) or cfg.texture_provider,
            "is_fallback": False,
            "optimization_metrics": optimization_metrics,
            "pipeline_engine": "PolyGen Unified 3D Pipeline v1.0",
            "assembly_hierarchy": assembly.hierarchy_tree,
            "pipeline_warnings": warnings,
        }

        pipe_res = PipelineResult(
            success=True,
            title=title,
            glb_bytes=glb_bytes,
            obj_str=obj_str,
            stl_bytes=stl_bytes,
            poly_count=len(final_mesh.faces),
            vertex_count=len(final_mesh.vertices),
            validation_report=val_report,
            uv_result=uv_result,
            simplification_result=simp_result,
            texture_result=tex_result,
            round_trip_report=round_trip_report,
            attributes=attributes,
            warnings=warnings,
        )

        return {
            "pipeline_result": pipe_res,
            "glb_bytes": glb_bytes,
            "obj_str": obj_str,
            "stl_bytes": stl_bytes,
            "poly_count": len(final_mesh.faces),
            "vertex_count": len(final_mesh.vertices),
            "stage_timings": {
                "mesh_validation_seconds": mesh_validation_s,
                "qem_processing_seconds": qem_s,
                "uv_generation_seconds": uv_s,
                "texturing_seconds": texturing_s,
                "export_seconds": export_s,
            },
        }

    @classmethod
    def _export_multi_material_glb(
        cls,
        spec: ObjectSpecification,
        component_meshes: Dict[str, trimesh.Trimesh],
        procedural_tex: Image.Image,
        assembly: Optional[AssemblyResult] = None,
        qem_ratio: Optional[float] = None,
    ) -> bytes:
        """
        Exports a multi-node, multi-material glTF 2.0 binary preserving:
        - Nested assembly scene-node hierarchy (when hierarchy_tree is present)
        - Distinct PBRMaterial per material group (metal, wood, glass, rubber, etc.)
        - Per-material alphaMode (OPAQUE, MASK with alphaCutoff, BLEND)
        - baseColorTexture + metallicRoughnessTexture
        - Valid TEXCOORD_0 and NORMAL attributes
        """
        scene = trimesh.Scene()
        mat_cache: Dict[Tuple, trimesh.visual.material.PBRMaterial] = {}

        # Build assembly node hierarchy in scene.graph if hierarchical
        comp_parent_node: Dict[str, str] = {}
        node_world_inv: Dict[str, np.ndarray] = {}
        use_hierarchy = (
            assembly is not None
            and assembly.hierarchy_tree is not None
            and ((spec.root_assembly is not None) or bool(spec.assemblies))
        )
        if use_hierarchy and assembly.hierarchy_tree is not None:
            from .assembly_engine import AssemblyEngine
            from .spec_schema import TransformSpec

            def _register_tree(node: Dict[str, Any], parent_frame: str, parent_world: np.ndarray) -> None:
                node_label = str(node.get("name") or node.get("id"))
                tf = node.get("transform") or {}
                lmat = AssemblyEngine._transform_to_matrix(
                    TransformSpec(
                        position=tuple(tf.get("position", (0.0, 0.0, 0.0))),
                        rotation_deg=tuple(tf.get("rotation_deg", (0.0, 0.0, 0.0))),
                        scale=tuple(tf.get("scale", (1.0, 1.0, 1.0))),
                    )
                )
                wmat = parent_world @ lmat
                scene.graph.update(frame_to=node_label, frame_from=parent_frame, matrix=lmat)
                try:
                    node_world_inv[node_label] = np.linalg.inv(wmat)
                except np.linalg.LinAlgError:
                    node_world_inv[node_label] = np.eye(4, dtype=np.float64)
                for comp_meta in node.get("components", []):
                    comp_parent_node[str(comp_meta["name"])] = node_label
                for child_node in node.get("child_assemblies", []):
                    _register_tree(child_node, node_label, wmat)

            _register_tree(assembly.hierarchy_tree, scene.graph.base_frame, np.eye(4, dtype=np.float64))

        # Downsample procedural grain once for fast per-material tinting
        grain_img = procedural_tex.convert("RGB").resize((64, 64), Image.Resampling.BILINEAR)
        proc_arr = np.asarray(grain_img, dtype=np.float32) / 255.0
        lum = 0.299 * proc_arr[..., 0] + 0.587 * proc_arr[..., 1] + 0.114 * proc_arr[..., 2]
        lum_mean = float(np.mean(lum)) if lum.size else 0.5
        grain = np.clip(0.86 + 0.32 * (lum - lum_mean), 0.68, 1.22)

        for comp in spec.iter_all_components():
            src_mesh = component_meshes.get(comp.name)
            if src_mesh is None or len(src_mesh.faces) == 0:
                continue

            m = src_mesh.copy()
            if qem_ratio is not None and qem_ratio < 0.95 and len(m.faces) > 24:
                target_c = max(16, int(len(m.faces) * qem_ratio))
                try:
                    s_res = MeshSimplifier.simplify(
                        m,
                        SimplificationOptions(target_faces=target_c, preserve_boundary=True),
                    )
                    if s_res.success and s_res.mesh is not None and len(s_res.mesh.faces) >= 4:
                        m = s_res.mesh
                except Exception:
                    pass
            if comp.primitive.value in cls.HARD_EDGE_PRIMITIVES:
                # Crisp shading on boxes, bevels, cutout frames, gears
                m.unmerge_vertices()
            cls._ensure_valid_normals(m)

            # Fast UV parameterization (xatlas when >= 16 faces, planar/box projection otherwise)
            if len(m.faces) >= 16 and len(m.faces) <= UVUnwrapper.MAX_SAFE_FACES:
                try:
                    unwrapped, uv_res = UVUnwrapper.unwrap(
                        m,
                        options=UVUnwrapOptions(resolution=256, padding=2),
                        mesh_name=comp.name,
                    )
                    if uv_res.success and unwrapped is not None:
                        if comp.primitive.value in cls.HARD_EDGE_PRIMITIVES:
                            unwrapped.unmerge_vertices()
                        cls._ensure_valid_normals(unwrapped)
                        m = unwrapped
                except Exception:
                    pass

            if not hasattr(m.visual, "uv") or m.visual.uv is None or len(m.visual.uv) != len(m.vertices):
                # Deterministic normalized planar UV fallback
                verts = m.vertices
                span = np.maximum(m.extents, 1e-4)
                u = (verts[:, 0] - m.bounds[0, 0]) / span[0]
                v = (verts[:, 1] - m.bounds[0, 1]) / span[1]
                uv_arr = np.column_stack([np.clip(u, 0.0, 1.0), np.clip(v, 0.0, 1.0)])
            else:
                uv_arr = np.asarray(m.visual.uv, dtype=np.float64)

            cmat: MaterialSpec = comp.material
            requested_alpha = (cmat.alpha_mode or "").upper()
            if not requested_alpha:
                if cmat.category in {"perforated_grille", "masked_mesh"}:
                    requested_alpha = "MASK"
                elif cmat.opacity < 0.99:
                    requested_alpha = "BLEND"
                else:
                    requested_alpha = "OPAQUE"

            sig = (
                cmat.category,
                tuple(round(c, 3) for c in cmat.base_color_rgb),
                round(float(cmat.metallic), 3),
                round(float(cmat.roughness), 3),
                round(float(cmat.opacity), 3),
                requested_alpha,
                round(float(cmat.alpha_cutoff), 3),
            )
            pbr_mat = mat_cache.get(sig)
            if pbr_mat is None:
                rgb_arr = np.array(cmat.base_color_rgb, dtype=np.float32)[None, None, :]
                tinted = np.clip(rgb_arr * grain[..., None], 0.0, 1.0)
                alpha_u8 = int(round(cmat.opacity * 255))
                if requested_alpha == "MASK":
                    # Procedural perforated grille alpha mask (circular holes -> alpha 0, ribs -> alpha 255)
                    yy, xx = np.mgrid[0:64, 0:64]
                    cell_x = (xx % 8) - 3.5
                    cell_y = (yy % 8) - 3.5
                    hole_mask = (cell_x * cell_x + cell_y * cell_y) < (2.1 * 2.1)
                    alpha_chan = np.where(hole_mask, 0, 255).astype(np.uint8)
                    rgba = np.dstack([(tinted * 255.0).astype(np.uint8), alpha_chan[..., None]])
                    base_tex = Image.fromarray(rgba, mode="RGBA")
                    alpha_u8 = 255
                elif requested_alpha == "BLEND":
                    rgba = np.dstack([(tinted * 255.0).astype(np.uint8), np.full((64, 64, 1), alpha_u8, dtype=np.uint8)])
                    base_tex = Image.fromarray(rgba, mode="RGBA")
                else:
                    base_tex = Image.fromarray((tinted * 255.0).astype(np.uint8), mode="RGB")

                g_val = int(round(max(0.0, min(1.0, float(cmat.roughness))) * 255))
                b_val = int(round(max(0.0, min(1.0, float(cmat.metallic))) * 255))
                mr_tex = Image.new("RGB", (16, 16), (255, g_val, b_val))

                mat_kwargs: Dict[str, Any] = {
                    "name": cmat.name,
                    "baseColorFactor": [255, 255, 255, alpha_u8],
                    "baseColorTexture": base_tex,
                    "metallicFactor": 1.0,
                    "roughnessFactor": 1.0,
                    "metallicRoughnessTexture": mr_tex,
                    "alphaMode": requested_alpha,
                    "doubleSided": True,
                }
                if requested_alpha == "MASK":
                    mat_kwargs["alphaCutoff"] = float(cmat.alpha_cutoff)

                pbr_mat = trimesh.visual.material.PBRMaterial(**mat_kwargs)
                mat_cache[sig] = pbr_mat

            m.visual = trimesh.visual.TextureVisuals(uv=uv_arr, material=pbr_mat)
            parent_asm_node = comp_parent_node.get(comp.name)
            if parent_asm_node and parent_asm_node in node_world_inv:
                m.apply_transform(node_world_inv[parent_asm_node])
                scene.add_geometry(m, node_name=comp.name, geom_name=comp.name, parent_node_name=parent_asm_node)
            else:
                scene.add_geometry(m, node_name=comp.name, geom_name=comp.name)

        glb_raw = scene.export(file_type="glb", include_normals=True)
        return glb_raw if isinstance(glb_raw, bytes) else bytes(glb_raw)

    @staticmethod
    def _ensure_valid_normals(mesh: trimesh.Trimesh) -> None:
        """Ensures finite, non-zero unit vertex normals and consistent face winding."""
        mesh.fix_normals()
        vn = mesh.vertex_normals
        if vn is None or len(vn) != len(mesh.vertices):
            return
        norms = np.linalg.norm(vn, axis=1)
        bad = ~np.isfinite(norms) | (norms < 1e-6)
        if np.any(bad):
            vn_fixed = vn.copy()
            vn_fixed[bad] = np.array([0.0, 1.0, 0.0], dtype=np.float64)
            norms_safe = np.linalg.norm(vn_fixed, axis=1, keepdims=True)
            norms_safe = np.where(norms_safe < 1e-6, 1.0, norms_safe)
            mesh.vertex_normals = vn_fixed / norms_safe

    @staticmethod
    def _bake_component_albedo(
        unwrapped_mesh: trimesh.Trimesh,
        face_colors: np.ndarray,
        procedural_tex: Image.Image,
        default_rgb: tuple,
    ) -> Image.Image:
        w, h = procedural_tex.size
        def_u8 = tuple(int(round(c * 255)) for c in default_rgb)
        albedo_img = Image.new("RGB", (w, h), def_u8)
        draw = ImageDraw.Draw(albedo_img)

        uvs = np.asarray(unwrapped_mesh.visual.uv, dtype=np.float64)
        for f_idx, tri in enumerate(unwrapped_mesh.faces):
            rgb = tuple(int(c) for c in face_colors[f_idx])
            pts = [
                (float(uvs[tri[0], 0]) * (w - 1), (1.0 - float(uvs[tri[0], 1])) * (h - 1)),
                (float(uvs[tri[1], 0]) * (w - 1), (1.0 - float(uvs[tri[1], 1])) * (h - 1)),
                (float(uvs[tri[2], 0]) * (w - 1), (1.0 - float(uvs[tri[2], 1])) * (h - 1)),
            ]
            draw.polygon(pts, fill=rgb, outline=rgb)

        alb_arr = np.asarray(albedo_img, dtype=np.float32) / 255.0
        proc_arr = np.asarray(procedural_tex.convert("RGB"), dtype=np.float32) / 255.0
        lum = 0.299 * proc_arr[..., 0] + 0.587 * proc_arr[..., 1] + 0.114 * proc_arr[..., 2]
        lum_mean = float(np.mean(lum)) if lum.size else 0.5
        grain = np.clip(0.85 + 0.35 * (lum - lum_mean), 0.65, 1.25)
        blended = np.clip(alb_arr * grain[..., None], 0.0, 1.0)
        return Image.fromarray((blended * 255.0).astype(np.uint8), mode="RGB")

    @staticmethod
    def _bake_metallic_roughness_map(
        unwrapped_mesh: trimesh.Trimesh,
        face_roughness: np.ndarray,
        face_metallic: np.ndarray,
        size: tuple,
        default_roughness: float,
        default_metallic: float,
    ) -> Image.Image:
        w, h = size
        def_g = int(round(max(0.0, min(1.0, default_roughness)) * 255))
        def_b = int(round(max(0.0, min(1.0, default_metallic)) * 255))
        mr_img = Image.new("RGB", (w, h), (255, def_g, def_b))
        draw = ImageDraw.Draw(mr_img)

        uvs = np.asarray(unwrapped_mesh.visual.uv, dtype=np.float64)
        for f_idx, tri in enumerate(unwrapped_mesh.faces):
            g_val = int(round(max(0.0, min(1.0, float(face_roughness[f_idx]))) * 255))
            b_val = int(round(max(0.0, min(1.0, float(face_metallic[f_idx]))) * 255))
            col = (255, g_val, b_val)
            pts = [
                (float(uvs[tri[0], 0]) * (w - 1), (1.0 - float(uvs[tri[0], 1])) * (h - 1)),
                (float(uvs[tri[1], 0]) * (w - 1), (1.0 - float(uvs[tri[1], 1])) * (h - 1)),
                (float(uvs[tri[2], 0]) * (w - 1), (1.0 - float(uvs[tri[2], 1])) * (h - 1)),
            ]
            draw.polygon(pts, fill=col, outline=col)
        return mr_img
