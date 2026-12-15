"""
PolyGen External Mesh Ingestion & Texture Processing API Router
Provides endpoints to upload external 3D models (OBJ, GLB), parameterize UVs,
apply procedural or neural Stable Diffusion textures, compile glTF PBR assets,
and store them in AssetStorageService.
"""

from __future__ import annotations

import asyncio
import io
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field, field_validator

from mesh_processing.pipeline import MeshProcessingPipeline, PipelineConfig, PipelineResult
from mesh_processing.mesh_simplifier import MeshSimplifier
from ..services.storage import asset_storage
from texture_engine.texture_config import TextureStyle, TextureGeneratorProvider
from texture_engine.texture_generator import TextureGenerator
from texture_engine.stable_diffusion_provider import StableDiffusionProvider

router = APIRouter(prefix="/mesh", tags=["Mesh Processing"])

# Maximum upload file size: 50 MB
MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024
SUPPORTED_FORMATS = {"obj", "glb"}
VALID_STYLES = {s.value for s in TextureStyle}

# Async semaphore to restrict concurrent neural diffusion model inference to 1 job at a time,
# preventing Apple Silicon Unified Memory and GPU VRAM exhaustion.
_diffusion_concurrency_semaphore = asyncio.Semaphore(1)


class MeshProcessConfig(BaseModel):
    """Pydantic validation model for mesh processing parameters."""
    texture_provider: str = Field("procedural", description="Texture synthesis backend: 'procedural' or 'stable_diffusion'")
    texture_style: Optional[str] = Field("scifi", description="Material style preset")
    texture_prompt: Optional[str] = Field(None, description="Custom prompt guiding texture appearance")
    texture_resolution: int = Field(512, ge=64, le=2048, description="Square resolution in pixels (e.g. 256, 512, 1024)")
    texture_seed: Optional[int] = Field(None, description="Deterministic seed for reproducible texturing")
    negative_prompt: Optional[str] = Field(None, description="Negative prompt for neural diffusion")
    fallback_to_procedural: bool = Field(True, description="Allow procedural fallback if neural model is unavailable")
    title: Optional[str] = Field(None, description="Human-readable asset title")
    metallic_factor: float = Field(0.2, ge=0.0, le=1.0, description="PBR metallic factor")
    roughness_factor: float = Field(0.6, ge=0.0, le=1.0, description="PBR roughness factor")
    enable_optimization: bool = Field(False, description="Whether to decimate mesh polygon count using QEM")
    target_faces: Optional[int] = Field(None, ge=1, description="Target face count for simplified mesh")
    reduction_ratio: Optional[float] = Field(None, gt=0.0, lt=1.0, description="Fraction of faces to eliminate")

    @field_validator("texture_provider")
    @classmethod
    def validate_provider(cls, v: str) -> str:
        cleaned = v.strip().lower()
        if cleaned not in ["procedural", "stable_diffusion"]:
            raise ValueError(f"Invalid texture_provider: '{v}'. Must be 'procedural' or 'stable_diffusion'.")
        return cleaned

    @field_validator("texture_style")
    @classmethod
    def validate_style(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip().lower()
        if cleaned not in VALID_STYLES:
            raise ValueError(
                f"Invalid texture_style: '{v}'. Supported styles are: {', '.join(sorted(VALID_STYLES))}."
            )
        return cleaned


class MeshProcessResponse(BaseModel):
    """Response contract returning processed asset metadata, formats, and verification telemetry."""
    success: bool
    asset_id: str
    title: str
    format_uploaded: str
    poly_count: int
    vertex_count: int
    requested_texture_provider: str
    actual_texture_provider: str
    is_fallback: bool
    texture_style: Optional[str] = None
    texture_resolution: List[int]
    formats: Dict[str, str]
    download_url: str
    metrics: Dict[str, Any]
    warnings: List[str] = []


@router.get("/capabilities", response_model=Dict[str, Any])
async def get_mesh_capabilities():
    """Returns supported formats, file limits, and texture provider capabilities."""
    sd_info = StableDiffusionProvider.get_device_info()
    sd_available = TextureGenerator.get_provider("stable_diffusion").is_available
    return {
        "supported_formats": sorted(list(SUPPORTED_FORMATS)),
        "max_upload_size_bytes": MAX_UPLOAD_SIZE_BYTES,
        "max_upload_size_mb": MAX_UPLOAD_SIZE_BYTES // (1024 * 1024),
        "texture_providers": {
            "procedural": {
                "available": True,
                "supported_styles": sorted(list(VALID_STYLES)),
            },
            "stable_diffusion": {
                "available": sd_available,
                "default_model": StableDiffusionProvider.DEFAULT_MODEL_ID,
                "device_info": sd_info,
            },
        },
        "qem_simplification": {
            "available": MeshSimplifier.is_engine_available(),
            "algorithm": MeshSimplifier.ALGORITHM_NAME,
        },
    }


@router.post("/process", response_model=MeshProcessResponse, status_code=status.HTTP_201_CREATED)
async def process_external_mesh(
    file: UploadFile = File(..., description="External 3D mesh file in Wavefront OBJ (.obj) or glTF binary (.glb) format"),
    texture_provider: str = Form("procedural", description="Texture synthesis backend: 'procedural' or 'stable_diffusion'"),
    texture_style: Optional[str] = Form("scifi", description="Procedural style: metallic, wood, stone, marble, carbon_fiber, fabric, ceramic, scifi, organic"),
    texture_prompt: Optional[str] = Form(None, description="Custom prompt guiding texture appearance"),
    texture_resolution: int = Form(512, description="Square texture resolution (128, 256, 512, 1024, 2048)"),
    texture_seed: Optional[int] = Form(None, description="Deterministic seed for reproducibility"),
    negative_prompt: Optional[str] = Form(None, description="Negative prompt for neural diffusion"),
    fallback_to_procedural: bool = Form(True, description="Allow procedural fallback if neural model is unavailable"),
    title: Optional[str] = Form(None, description="Asset title"),
    metallic_factor: float = Form(0.2, description="PBR metallic factor (0.0 to 1.0)"),
    roughness_factor: float = Form(0.6, description="PBR roughness factor (0.0 to 1.0)"),
    enable_optimization: bool = Form(False, description="Whether to decimate mesh polygon count using QEM"),
    target_faces: Optional[int] = Form(None, description="Target face count for simplified mesh"),
    reduction_ratio: Optional[float] = Form(None, description="Fraction of faces to eliminate (0.0 to 1.0)"),
):
    """
    Ingests an external 3D model (OBJ or GLB), validates geometry, generates UVs,
    synthesizes and maps textures (procedural or Stable Diffusion), builds PBR materials,
    exports binary GLB, and registers the asset in storage.
    """
    # 1. Parameter Validation via Pydantic
    try:
        config_params = MeshProcessConfig(
            texture_provider=texture_provider,
            texture_style=texture_style,
            texture_prompt=texture_prompt,
            texture_resolution=texture_resolution,
            texture_seed=texture_seed,
            negative_prompt=negative_prompt,
            fallback_to_procedural=fallback_to_procedural,
            title=title,
            metallic_factor=metallic_factor,
            roughness_factor=roughness_factor,
            enable_optimization=enable_optimization,
            target_faces=target_faces,
            reduction_ratio=reduction_ratio,
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid mesh processing configuration: {str(e)}",
        )

    # 2. File Format and Extension Validation
    filename = file.filename or "uploaded_model"
    ext = Path(filename).suffix.lower().lstrip(".")
    if not ext or ext not in SUPPORTED_FORMATS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format '{ext or 'unknown'}'. Supported formats are: {', '.join(sorted(SUPPORTED_FORMATS))}.",
        )

    # 3. Safe File Reading & Size Boundary Check
    file_bytes = await file.read()
    file_size = len(file_bytes)

    if file_size == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty (0 bytes).",
        )

    if file_size > MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Uploaded file size ({file_size / (1024 * 1024):.1f} MB) exceeds maximum allowed limit of {MAX_UPLOAD_SIZE_BYTES // (1024 * 1024)} MB.",
        )

    # 4. Format-Specific Magic Header / Syntax Pre-Validation
    if ext == "glb":
        if not file_bytes.startswith(b"glTF"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Malformed GLB file: Binary header does not start with glTF magic bytes ('glTF').",
            )
    elif ext == "obj":
        try:
            head_sample = file_bytes[:2048].decode("utf-8", errors="replace")
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Malformed OBJ file: File content could not be decoded as text.",
            )
        # Check that file contains vertex coordinates (space or tab delimited)
        has_vertices = any(line.strip().startswith(('v ', 'v\t')) for line in head_sample.splitlines())
        if not has_vertices:
            # Check full file if first 2KB had comments/mtl headers
            full_text = file_bytes.decode("utf-8", errors="replace")
            if not any(line.strip().startswith(('v ', 'v\t')) for line in full_text.splitlines()[:500]):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Malformed OBJ file: No geometric vertex declarations ('v ') found in mesh.",
                )

    # 5. Asset Title Resolution
    resolved_title = (
        config_params.title
        or Path(filename).stem.replace("_", " ").replace("-", " ").title()
    )

    # 6. Configure Mesh Processing Pipeline
    pipeline_cfg = PipelineConfig(
        apply_texture=True,
        generate_procedural_texture=(config_params.texture_provider == "procedural"),
        texture_provider=config_params.texture_provider,
        texture_style=config_params.texture_style,
        texture_prompt=config_params.texture_prompt or resolved_title,
        texture_negative_prompt=config_params.negative_prompt,
        texture_resolution=config_params.texture_resolution,
        texture_seed=config_params.texture_seed,
        texture_fallback_to_procedural=config_params.fallback_to_procedural,
        use_calibration_texture=False,
        metallic_factor=config_params.metallic_factor,
        roughness_factor=config_params.roughness_factor,
        material_name=f"{resolved_title.replace(' ', '_')}_PBR_Material",
        enable_optimization=config_params.enable_optimization,
        target_faces=config_params.target_faces,
        reduction_ratio=config_params.reduction_ratio,
    )

    # 7. Execute Pipeline with Concurrency Guard for Stable Diffusion
    def _run_pipeline() -> PipelineResult:
        return MeshProcessingPipeline.process_mesh(
            mesh_source=io.BytesIO(file_bytes),
            file_type=ext,
            config=pipeline_cfg,
            title=resolved_title,
        )

    if config_params.texture_provider == "stable_diffusion":
        async with _diffusion_concurrency_semaphore:
            pipe_res = await asyncio.to_thread(_run_pipeline)
    else:
        pipe_res = await asyncio.to_thread(_run_pipeline)

    if not pipe_res.success:
        err_msg = "; ".join(pipe_res.errors) if pipe_res.errors else "Unknown mesh processing failure."
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Mesh processing pipeline failed: {err_msg}",
        )

    # 8. Save Processed Asset in AssetStorageService
    actual_provider = pipe_res.attributes.get("actual_texture_provider", config_params.texture_provider)
    is_fallback = pipe_res.attributes.get("is_fallback", False)

    asset = asset_storage.save_asset(
        title=resolved_title,
        prompt=config_params.texture_prompt or f"Ingested {ext.upper()} model with {actual_provider} texture",
        provider="external_ingestion",
        style=config_params.texture_style or "scifi",
        glb_bytes=pipe_res.glb_bytes,
        obj_str=pipe_res.obj_str,
        stl_bytes=pipe_res.stl_bytes,
        poly_count=pipe_res.poly_count,
        vertex_count=pipe_res.vertex_count,
        tags=[ext, "external-mesh", actual_provider, "textured"],
        attributes={
            "source_filename": filename,
            "source_format": ext,
            "requested_provider": config_params.texture_provider,
            "actual_provider": actual_provider,
            "is_fallback": is_fallback,
            **pipe_res.attributes,
        },
        negative_prompt=config_params.negative_prompt,
        is_demo=False,
    )

    # 9. Format Response
    metrics_summary = {
        "is_watertight": pipe_res.attributes.get("is_watertight", False),
        "surface_area": pipe_res.attributes.get("surface_area", 0.0),
        "dimensions": pipe_res.attributes.get("dimensions", [0, 0, 0]),
        "uv_chart_count": pipe_res.attributes.get("uv_chart_count", 0),
        "seam_vertex_duplications": pipe_res.attributes.get("seam_vertex_duplications", 0),
        "round_trip_success": (pipe_res.round_trip_report or {}).get("round_trip_success", True),
        "optimization": pipe_res.attributes.get("optimization_metrics", {}),
    }

    return MeshProcessResponse(
        success=True,
        asset_id=asset.id,
        title=resolved_title,
        format_uploaded=ext,
        poly_count=pipe_res.poly_count,
        vertex_count=pipe_res.vertex_count,
        requested_texture_provider=config_params.texture_provider,
        actual_texture_provider=actual_provider,
        is_fallback=is_fallback,
        texture_style=config_params.texture_style,
        texture_resolution=[config_params.texture_resolution, config_params.texture_resolution],
        formats=asset.formats,
        download_url=asset.formats.get("glb", f"/api/assets/{asset.id}/download/glb"),
        metrics=metrics_summary,
        warnings=pipe_res.warnings,
    )


# ------------------------------------------------------------------
# GEM-07: Reusable Subassembly Catalog & Live Subassembly Builder
# ------------------------------------------------------------------

SUBASSEMBLY_CATALOG: List[Dict[str, Any]] = [
    {"builder": "four_wheel_arrangement", "label": "Four-Wheel Arrangement", "category": "mechanical", "default_params": {"track_width": 1.5, "wheelbase": 1.9, "wheel_radius": 0.26}},
    {"builder": "two_wheel_arrangement", "label": "Two-Wheel Arrangement", "category": "mechanical", "default_params": {"wheelbase": 1.4, "wheel_radius": 0.3}},
    {"builder": "gear_assembly", "label": "Gear Assembly", "category": "mechanical", "default_params": {"outer_radius": 0.25, "thickness": 0.06}},
    {"builder": "shaft_and_bearing_assembly", "label": "Shaft & Bearing", "category": "mechanical", "default_params": {"shaft_radius": 0.05, "shaft_length": 0.5}},
    {"builder": "hinge_assembly", "label": "Hinge Assembly", "category": "mechanical", "default_params": {"width": 0.16, "height": 0.12}},
    {"builder": "bracket_assembly", "label": "Mounting Bracket", "category": "mechanical", "default_params": {"size": 0.2}},
    {"builder": "fastener_assembly", "label": "Fastener Bolt", "category": "mechanical", "default_params": {"radius": 0.025, "length": 0.12}},
    {"builder": "linear_actuator_assembly", "label": "Linear Actuator", "category": "mechanical", "default_params": {"length": 1.2}},
    {"builder": "pcb_assembly", "label": "PCB Module", "category": "electronics", "default_params": {"width": 0.24, "depth": 0.18}},
    {"builder": "sensor_module", "label": "LiDAR / Sensor Module", "category": "electronics", "default_params": {"radius": 0.14, "height": 0.16}},
    {"builder": "camera_module", "label": "Camera Module", "category": "electronics", "default_params": {"width": 0.16}},
    {"builder": "display_module", "label": "Display Module", "category": "electronics", "default_params": {"width": 0.34, "height": 0.22}},
    {"builder": "connector_assembly", "label": "Connector Assembly", "category": "electronics", "default_params": {}},
    {"builder": "battery_pack", "label": "Battery Pack", "category": "electronics", "default_params": {"width": 0.42, "height": 0.22, "depth": 0.3}},
    {"builder": "cooling_fan_assembly", "label": "Cooling Fan", "category": "electronics", "default_params": {"size": 0.22}},
    {"builder": "rectangular_frame", "label": "Rectangular Frame", "category": "structural", "default_params": {"width": 1.4, "height": 1.2, "depth": 1.4}},
    {"builder": "cylindrical_enclosure", "label": "Cylindrical Enclosure", "category": "structural", "default_params": {"radius": 0.25, "height": 0.4}},
    {"builder": "mounting_platform", "label": "Mounting Platform", "category": "structural", "default_params": {"width": 0.8, "depth": 0.8}},
    {"builder": "panel_assembly", "label": "Panel Assembly", "category": "structural", "default_params": {"width": 0.6, "height": 0.4}},
    {"builder": "support_structure", "label": "Support Structure", "category": "structural", "default_params": {"height": 0.8}},
]


@router.get("/subassemblies", response_model=List[Dict[str, Any]])
async def list_subassemblies():
    """Returns available GEM-06 SubassemblyLibrary builders for interactive assembly editing."""
    return SUBASSEMBLY_CATALOG


@router.post("/subassemblies/build", response_model=Dict[str, Any])
async def build_subassembly(payload: Dict[str, Any]):
    """Builds a parameterized subassembly via SubassemblyLibrary and returns a hierarchical GLB."""
    import base64
    import uuid
    from PIL import Image
    from generation_engine import (
        AssemblyEngine,
        ObjectSpecification,
        PipelineAdapter,
        SubassemblyLibrary,
        TransformSpec,
    )

    builder_name = str(payload.get("builder_name", "")).strip()
    entry = next((item for item in SUBASSEMBLY_CATALOG if item["builder"] == builder_name), None)
    if entry is None:
        raise HTTPException(status_code=400, detail=f"Unknown subassembly builder '{builder_name}'.")

    builder_fn = getattr(SubassemblyLibrary, builder_name, None)
    if builder_fn is None:
        raise HTTPException(status_code=500, detail=f"Builder '{builder_name}' not found.")

    uid = uuid.uuid4().hex[:6]
    asm_id = str(payload.get("assembly_id") or f"{builder_name}_{uid}")
    name = str(payload.get("name") or f"{entry['label'].replace(' ', '')}_{uid}")
    pos = tuple(float(x) for x in payload.get("position", [0.0, 0.0, 0.0]))
    rot = tuple(float(x) for x in payload.get("rotation_deg", [0.0, 0.0, 0.0]))
    raw_params = payload.get("params") or {}
    allowed = set(entry["default_params"].keys())
    safe_params = {k: float(v) for k, v in raw_params.items() if k in allowed and float(v) > 0.0}

    sub_asm, sub_rels = builder_fn(
        assembly_id=asm_id,
        name=name,
        transform=TransformSpec(position=pos, rotation_deg=rot),
        **safe_params,
    )
    spec = ObjectSpecification(
        object_name=name,
        category=entry["category"],
        prompt=f"Interactive subassembly {name}",
        root_assembly=sub_asm,
        relationships=sub_rels,
    )
    asm_res = AssemblyEngine.assemble(spec)
    if not asm_res.success or asm_res.combined_mesh is None:
        raise HTTPException(status_code=422, detail=f"Subassembly build failed: {'; '.join(asm_res.validation.errors)}")

    neutral_tex = Image.new("RGB", (64, 64), (210, 214, 220))
    glb_bytes = PipelineAdapter._export_multi_material_glb(
        spec=spec,
        component_meshes=asm_res.component_meshes,
        procedural_tex=neutral_tex,
        assembly=asm_res,
    )
    return {
        "success": True,
        "assembly_id": asm_id,
        "name": name,
        "poly_count": len(asm_res.combined_mesh.faces),
        "vertex_count": len(asm_res.combined_mesh.vertices),
        "hierarchy": asm_res.hierarchy_tree,
        "glb_base64": base64.b64encode(glb_bytes).decode("ascii"),
    }


# ------------------------------------------------------------------
# GEM-08: Real Computational Geometry Modeling Endpoints
# ------------------------------------------------------------------


@router.post("/modeling/boolean", response_model=Dict[str, Any])
async def modeling_boolean(payload: Dict[str, Any]):
    from modeling_engine import ModelingOperationError, ModelingOperations
    try:
        return ModelingOperations.boolean_op(
            glb_a_b64=str(payload.get("glb_a_base64", "")),
            glb_b_b64=str(payload.get("glb_b_base64", "")),
            operation=str(payload.get("operation", "union")),
            result_name=str(payload.get("name", "boolean_result")),
        )
    except ModelingOperationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/modeling/slice", response_model=Dict[str, Any])
async def modeling_slice(payload: Dict[str, Any]):
    from modeling_engine import ModelingOperationError, ModelingOperations
    try:
        return ModelingOperations.slice_mesh(
            glb_b64=str(payload.get("glb_base64", "")),
            plane_normal=payload.get("plane_normal", [0.0, 1.0, 0.0]),
            plane_origin=payload.get("plane_origin", [0.0, 0.0, 0.0]),
            keep=str(payload.get("keep", "positive")),
            cap=bool(payload.get("cap", True)),
            name=str(payload.get("name", "sliced_mesh")),
        )
    except ModelingOperationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/modeling/extrude", response_model=Dict[str, Any])
async def modeling_extrude(payload: Dict[str, Any]):
    from modeling_engine import ModelingOperationError, ModelingOperations
    try:
        return ModelingOperations.extrude_faces(
            glb_b64=str(payload.get("glb_base64", "")),
            face_indices=list(payload.get("face_indices", [])),
            distance=float(payload.get("distance", 0.1)),
            name=str(payload.get("name", "extruded_mesh")),
        )
    except ModelingOperationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/modeling/inset", response_model=Dict[str, Any])
async def modeling_inset(payload: Dict[str, Any]):
    from modeling_engine import ModelingOperationError, ModelingOperations
    try:
        return ModelingOperations.inset_faces(
            glb_b64=str(payload.get("glb_base64", "")),
            face_indices=list(payload.get("face_indices", [])),
            inset_distance=float(payload.get("inset_distance", 0.05)),
            name=str(payload.get("name", "inset_mesh")),
        )
    except ModelingOperationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/modeling/bevel", response_model=Dict[str, Any])
async def modeling_bevel(payload: Dict[str, Any]):
    from modeling_engine import ModelingOperationError, ModelingOperations
    try:
        return ModelingOperations.bevel_edges(
            glb_b64=str(payload.get("glb_base64", "")),
            width=float(payload.get("width", 0.03)),
            segments=int(payload.get("segments", 1)),
            angle_threshold_deg=float(payload.get("angle_threshold_deg", 35.0)),
            name=str(payload.get("name", "beveled_mesh")),
        )
    except ModelingOperationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/modeling/sketch-extrude", response_model=Dict[str, Any])
async def modeling_sketch_extrude(payload: Dict[str, Any]):
    from modeling_engine import ModelingOperationError, ModelingOperations
    try:
        return ModelingOperations.sketch_extrude(
            profile_2d=list(payload.get("profile_2d", [])),
            plane=str(payload.get("plane", "XY")),
            depth=float(payload.get("depth", 0.2)),
            origin_3d=tuple(payload.get("origin_3d", [0.0, 0.0, 0.0])),
            name=str(payload.get("name", "sketch_extrude")),
        )
    except ModelingOperationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/modeling/sketch-revolve", response_model=Dict[str, Any])
async def modeling_sketch_revolve(payload: Dict[str, Any]):
    from modeling_engine import ModelingOperationError, ModelingOperations
    try:
        return ModelingOperations.sketch_revolve(
            profile_2d=list(payload.get("profile_2d", [])),
            plane=str(payload.get("plane", "XY")),
            axis=str(payload.get("axis", "y")),
            angle_deg=float(payload.get("angle_deg", 360.0)),
            segments=int(payload.get("segments", 32)),
            origin_3d=tuple(payload.get("origin_3d", [0.0, 0.0, 0.0])),
            name=str(payload.get("name", "sketch_revolve")),
        )
    except ModelingOperationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/modeling/sketch-sweep", response_model=Dict[str, Any])
async def modeling_sketch_sweep(payload: Dict[str, Any]):
    from modeling_engine import ModelingOperationError, ModelingOperations
    try:
        return ModelingOperations.sketch_sweep(
            profile_2d=list(payload.get("profile_2d", [])),
            path_3d=list(payload.get("path_3d", [])),
            name=str(payload.get("name", "sketch_sweep")),
        )
    except ModelingOperationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
