"""Text-to-3D provider that calls a remote Shap-E GPU server (e.g. a Colab notebook).

The raw OBJ from Shap-E is passed through the shared MeshProcessingPipeline
(validation, UV unwrapping, GLB/OBJ/STL export). If the pipeline fails, the provider
falls back to a plain trimesh export so a generation is never lost.
"""
import asyncio
import io
from typing import Callable, Awaitable, Optional, Dict, Any

import httpx

from .base import Base3DProvider
from ..config import settings
from ..models.schemas import GenerationRequest, ProviderInfo

_STEPS_BY_BUDGET = {"low": 32, "medium": 64, "high": 96}


def _basic_convert(obj_str: str) -> Dict[str, Any]:
    """Fallback: load the raw OBJ with trimesh and export GLB/STL."""
    import trimesh

    mesh = trimesh.load(
        io.BytesIO(obj_str.encode("utf-8")),
        file_type="obj", force="mesh", process=False,
    )
    if len(mesh.faces) == 0:
        raise RuntimeError("Shap-E returned an empty mesh; try a more concrete prompt.")
    return {
        "glb_bytes": mesh.export(file_type="glb"),
        "stl_bytes": mesh.export(file_type="stl"),
        "poly_count": int(len(mesh.faces)),
        "vertex_count": int(len(mesh.vertices)),
        "bounds": mesh.bounds.tolist(),
    }

def _restore_vertex_colors(obj_str: str, glb_bytes: bytes):
    """Copy Shap-E vertex colours onto the pipeline's processed mesh."""
    import numpy as np
    import trimesh
    from scipy.spatial import cKDTree

    raw = trimesh.load(io.BytesIO(obj_str.encode("utf-8")), file_type="obj",
                       force="mesh", process=False)
    if raw.visual.kind != "vertex":
        return glb_bytes, False
    colors = np.asarray(raw.visual.vertex_colors)

    scene = trimesh.load(io.BytesIO(glb_bytes), file_type="glb")
    mesh = list(scene.geometry.values())[0] if hasattr(scene, "geometry") else scene

    def norm(v):
        lo = v.min(axis=0)
        span = np.maximum(v.max(axis=0) - lo, 1e-9)
        return (v - lo) / span

    _, idx = cKDTree(norm(np.asarray(raw.vertices))).query(norm(np.asarray(mesh.vertices)))
    out = trimesh.Trimesh(vertices=mesh.vertices, faces=mesh.faces,
                          vertex_colors=colors[idx], process=False)
    return out.export(file_type="glb"), True

def _process_mesh(obj_str: str, title: str) -> Dict[str, Any]:
    reason = ""
    try:
        from mesh_processing.pipeline import MeshProcessingPipeline, PipelineConfig
        cfg = PipelineConfig(
            apply_texture=False,
            use_calibration_texture=False,
            generate_procedural_texture=False,
            material_name="Shape_Material",
        )
        res = MeshProcessingPipeline.process_mesh(
            mesh_source=obj_str.encode("utf-8"),
            config=cfg,
            title=title,
            file_type="obj",
        )
        if res.success and res.glb_bytes:
            glb = res.glb_bytes
            warns = list(res.warnings)
            try:
                glb, restored = _restore_vertex_colors(obj_str, glb)
                if restored:
                    warns.append("Vertex colours restored from raw Shap-E mesh")
            except Exception as e:
                warns.append(f"Vertex colour restore skipped: {e}")
            return {
                "glb_bytes": glb,
                "obj_str": res.obj_str or obj_str,
                "stl_bytes": res.stl_bytes,
                "poly_count": res.poly_count,
                "vertex_count": res.vertex_count,
                "pipeline_used": True,
                "pipeline_warnings": warns,
            }
        reason = "; ".join(res.errors) or "pipeline returned no GLB"
    except Exception as e:
        reason = str(e)
    out = _basic_convert(obj_str)
    out.update({
        "obj_str": obj_str,
        "pipeline_used": False,
        "pipeline_warnings": [f"Pipeline fallback: {reason}"],
    })
    return out

def _check_geometry(obj_str: str) -> Dict[str, Any]:
    """Reject unusable Shap-E meshes and report quality warnings."""
    import trimesh
    mesh = trimesh.load(io.BytesIO(obj_str.encode("utf-8")), file_type="obj",
                        force="mesh", process=False)
    if len(mesh.faces) == 0:
        raise RuntimeError("Shap-E returned an empty mesh; try a more concrete prompt.")
    if (mesh.extents <= 1e-6).any():
        raise RuntimeError("Shap-E returned a flat mesh; try a more concrete prompt.")
    warnings = []
    degenerate = int((~mesh.nondegenerate_faces()).sum())
    if degenerate:
        warnings.append(f"{degenerate} degenerate faces in raw mesh")
    watertight = bool(mesh.is_watertight)
    if not watertight:
        warnings.append("Raw mesh is not watertight")
    return {"geometry_warnings": warnings, "watertight": watertight}

def _process_mesh_checked(obj_str: str, title: str) -> Dict[str, Any]:
    geo = _check_geometry(obj_str)
    out = _process_mesh(obj_str, title)
    out["pipeline_warnings"] = list(out.get("pipeline_warnings", [])) + geo["geometry_warnings"]
    out["watertight"] = geo["watertight"]
    return out

class ShapEProvider(Base3DProvider):
    @property
    def provider_id(self) -> str:
        return "shape"

    def is_configured(self) -> bool:
        return bool(settings.SHAPE_REMOTE_URL.strip() and settings.SHAPE_API_TOKEN.strip())

    def get_info(self) -> ProviderInfo:
        return ProviderInfo(
            id="shape",
            name="Shap-E (Remote GPU)",
            description="Open-source text-to-3D (OpenAI Shap-E) running on a remote GPU. "
                        "Produces a raw coloured mesh.",
            is_configured=self.is_configured(),
            is_demo=False,
            supported_formats=["glb", "obj", "stl"],
            capabilities=["Open-source model", "No per-generation cost", "Raw OBJ geometry"],
            speed_estimate="~20-60 seconds",
        )

    async def generate(
        self,
        request: GenerationRequest,
        job_id: str,
        progress_callback: Optional[Callable[[int, str], Awaitable[None]]] = None,
    ) -> Dict[str, Any]:
        if not self.is_configured():
            raise ValueError(
                "Shap-E is not configured. Set SHAPE_REMOTE_URL and SHAPE_API_TOKEN in backend/.env "
                "or choose another provider."
            )

        async def progress(pct: int, msg: str):
            if progress_callback:
                await progress_callback(pct, msg)

        base = settings.SHAPE_REMOTE_URL.rstrip("/")
        headers = {
            "x-api-token": settings.SHAPE_API_TOKEN,
            "ngrok-skip-browser-warning": "1",
        }
        payload = {
            "prompt": request.prompt,
            "seed": request.seed,
            "steps": _STEPS_BY_BUDGET.get(request.poly_budget, 64),
        }

        await progress(10, "Sending prompt to Shap-E GPU server...")
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(300.0, connect=15.0)) as client:
                task = asyncio.create_task(client.post(f"{base}/generate", json=payload, headers=headers))
                pct = 15
                while not task.done():
                    await progress(pct, "Shap-E is sampling the 3D model on the GPU...")
                    pct = min(pct + 5, 85)
                    await asyncio.sleep(2.0)
                res = await task
        except httpx.ConnectError:
            raise RuntimeError("Cannot reach the Shap-E server. Is the Colab notebook running?")
        except httpx.TimeoutException:
            raise RuntimeError("Shap-E server timed out.")

        if res.status_code == 401:
            raise RuntimeError("Shap-E server rejected the API token.")
        res.raise_for_status()
        data = res.json()

        words = [w for w in request.prompt.split() if len(w) > 3][:3]
        title = " ".join(words).title() if words else "Generated Asset"
        full_title = f"{title} (Shap-E)"

        await progress(90, "Processing mesh (validation, UV unwrap, export)...")
        converted = await asyncio.to_thread(_process_mesh_checked, data["obj"], full_title)
        await progress(100, "Asset compilation complete!")

        return {
            "title": full_title,
            "glb_bytes": converted.pop("glb_bytes"),
            "obj_str": converted.pop("obj_str"),
            "stl_bytes": converted.pop("stl_bytes"),
            "poly_count": converted.pop("poly_count"),
            "vertex_count": converted.pop("vertex_count"),
            "tags": ["shap-e", "ai-generated", "raw-mesh"],
            "attributes": {
                "engine": "Shap-E text300M (remote)",
                "prompt": request.prompt,
                "seed": data.get("seed", request.seed),
                "is_demo": False,
                **converted,
            },
        }