from abc import ABC, abstractmethod
import io
from typing import Callable, Awaitable, Optional, Dict, Any
import trimesh
from ..models.schemas import GenerationRequest, ProviderInfo, AssetMetadata


def extract_glb_telemetry(glb_bytes: bytes) -> Dict[str, Any]:
    """
    Parses a downloaded GLB buffer to extract actual polygon/vertex counts
    and generate OBJ/STL exports instead of relying on hardcoded estimates.
    """
    if not glb_bytes or glb_bytes[:4] != b"glTF":
        raise ValueError("Downloaded payload is not a valid glTF 2.0 binary (GLB).")

    loaded = trimesh.load(io.BytesIO(glb_bytes), file_type="glb", force="mesh")
    if isinstance(loaded, trimesh.Scene):
        meshes = [g for g in loaded.geometry.values() if isinstance(g, trimesh.Trimesh)]
        if not meshes:
            raise ValueError("Downloaded GLB scene contains no triangle meshes.")
        mesh = trimesh.util.concatenate(meshes)
    else:
        mesh = loaded

    if mesh is None or len(mesh.faces) == 0 or len(mesh.vertices) == 0:
        raise ValueError("Downloaded GLB mesh has zero geometry.")

    obj_raw = mesh.export(file_type="obj")
    obj_str = obj_raw.decode("utf-8", errors="replace") if isinstance(obj_raw, bytes) else str(obj_raw)
    stl_raw = mesh.export(file_type="stl")
    stl_bytes = stl_raw if isinstance(stl_raw, bytes) else str(stl_raw).encode("ascii")

    return {
        "poly_count": int(len(mesh.faces)),
        "vertex_count": int(len(mesh.vertices)),
        "obj_str": obj_str,
        "stl_bytes": stl_bytes,
    }

class Base3DProvider(ABC):
    @property
    @abstractmethod
    def provider_id(self) -> str:
        """Unique identifier for this provider (e.g. 'demo', 'tripo', 'meshy')."""
        pass

    @abstractmethod
    def get_info(self) -> ProviderInfo:
        """Returns metadata, capability flags, and configuration status."""
        pass

    @abstractmethod
    def is_configured(self) -> bool:
        """Returns whether required API credentials are set."""
        pass

    @abstractmethod
    async def generate(
        self,
        request: GenerationRequest,
        job_id: str,
        progress_callback: Optional[Callable[[int, str], Awaitable[None]]] = None
    ) -> Dict[str, Any]:
        """
        Executes generation, emitting progress via callback.
        Returns a dict containing file contents or file paths:
        {
            'title': str,
            'glb_bytes': bytes,
            'obj_str': str,
            'stl_bytes': bytes,
            'poly_count': int,
            'vertex_count': int,
            'tags': list[str],
            'attributes': dict
        }
        """
        pass
