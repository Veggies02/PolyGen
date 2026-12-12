"""
Pipeline Adapter for PolyGen GEM-02.
Executes downstream MeshValidator, MeshSimplifier (QEM), UVUnwrapper (xatlas),
ProceduralGenerator + per-component UV albedo baking, TextureMapper, and GLB/OBJ/STL export
with per-stage timing telemetry while preserving UVUnwrapper.MAX_SAFE_FACES = 175_000.
"""

from __future__ import annotations

import time
from typing import Any, Callable, Dict, Optional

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
from .spec_schema import ObjectSpecification


class PipelineAdapter:
    """
    Adapts GEM-02 assembled multi-part geometry to PolyGen's downstream geometry
    and PBR export pipeline with 10-stage timing instrumentation.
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
            raise RuntimeError(f"GEM-02 Assembly failed for '{spec.object_name}': {errs}")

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
                face_colors = None  # face indices changed after decimation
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
        # Stage 8: Procedural Texture Synthesis + Per-Component UV Albedo Baking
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
        if mr_image is not None and hasattr(final_mesh.visual, "material") and final_mesh.visual.material is not None:
            final_mesh.visual.material.metallicRoughnessTexture = mr_image
        if not tex_result.success:
            raise RuntimeError(f"Texture mapping failed for '{title}': {'; '.join(tex_result.errors)}")
        texturing_s = round(time.perf_counter() - t_tex0, 4)

        # ------------------------------------------------------------------
        # Stage 9: GLB / OBJ+MTL / STL Export + Round-Trip Verification
        # ------------------------------------------------------------------
        t_exp0 = time.perf_counter()
        glb_bytes = TextureMapper.export_textured_glb(final_mesh)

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

    @staticmethod
    def _bake_component_albedo(
        unwrapped_mesh: trimesh.Trimesh,
        face_colors: np.ndarray,
        procedural_tex: Image.Image,
        default_rgb: tuple,
    ) -> Image.Image:
        """
        Rasterizes per-component albedo colors onto the xatlas UV atlas and modulates
        with procedural surface micro-detail so multi-part objects keep distinct colors.
        """
        w, h = procedural_tex.size
        def_u8 = tuple(int(round(c * 255)) for c in default_rgb)
        albedo_img = Image.new("RGB", (w, h), def_u8)
        draw = ImageDraw.Draw(albedo_img)

        uvs = np.asarray(unwrapped_mesh.visual.uv, dtype=np.float64)
        faces = unwrapped_mesh.faces
        for f_idx, tri in enumerate(faces):
            rgb = tuple(int(c) for c in face_colors[f_idx])
            pts = [
                (float(uvs[tri[0], 0]) * (w - 1), (1.0 - float(uvs[tri[0], 1])) * (h - 1)),
                (float(uvs[tri[1], 0]) * (w - 1), (1.0 - float(uvs[tri[1], 1])) * (h - 1)),
                (float(uvs[tri[2], 0]) * (w - 1), (1.0 - float(uvs[tri[2], 1])) * (h - 1)),
            ]
            draw.polygon(pts, fill=rgb, outline=rgb)

        # Modulate component albedo with procedural texture luminance grain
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
        """
        Bakes glTF 2.0 metallicRoughnessTexture (G=roughness, B=metallic) per UV triangle
        so rubber, glass, wood, and polished metal retain distinct PBR specularity.
        """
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
