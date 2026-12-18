"""
Project Storage Manager for PolyGen GEM-09.
Isolates .polygen project directories under STORAGE_DIR/projects/ without touching
assets_index.json, using atomic file writes for crash-safe persistence.
"""

from __future__ import annotations

import base64
import json
import os
import re
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.config import settings
from .project_format import (
    ProjectFormatError,
    ProjectManifest,
    decode_b64_optional,
    migrate_manifest_dict,
    pack_polygen_archive,
    unpack_polygen_archive,
)


def _safe_id(raw: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]", "", raw.strip())
    if not cleaned:
        raise ProjectFormatError("Invalid project ID.")
    return cleaned


def _atomic_write_bytes(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + f".tmp_{os.getpid()}")
    tmp.write_bytes(data)
    os.replace(tmp, path)


class ProjectStore:
    """Manages isolated project directories and .polygen archives on disk."""

    def __init__(self, root_dir: Optional[Path] = None):
        self.root_dir: Path = (root_dir or (settings.STORAGE_DIR / "projects")).resolve()
        self.root_dir.mkdir(parents=True, exist_ok=True)

    def _project_dir(self, project_id: str) -> Path:
        pid = _safe_id(project_id)
        pdir = (self.root_dir / pid).resolve()
        if not pdir.is_relative_to(self.root_dir):
            raise ProjectFormatError("Project path escapes project storage root.")
        return pdir

    def _summary(self, manifest: ProjectManifest, pdir: Path) -> Dict[str, Any]:
        thumb_path = pdir / "assets" / "thumbnail.png"
        thumb_b64 = None
        if thumb_path.exists():
            thumb_b64 = "data:image/png;base64," + base64.b64encode(thumb_path.read_bytes()).decode("ascii")
        glb_path = pdir / manifest.assets.scene_glb
        glb_bytes_len = glb_path.stat().st_size if glb_path.exists() else 0
        return {
            "project_id": manifest.project_id,
            "name": manifest.name,
            "schema_version": manifest.schema_version,
            "created_at": manifest.created_at,
            "updated_at": manifest.updated_at,
            "prompt": manifest.prompt,
            "units": manifest.units,
            "glb_size_bytes": glb_bytes_len,
            "has_thumbnail": bool(thumb_b64),
            "thumbnail_data_url": thumb_b64,
            "metadata": manifest.metadata,
        }

    def list_projects(self) -> List[Dict[str, Any]]:
        items: List[Dict[str, Any]] = []
        for entry in self.root_dir.iterdir():
            if not entry.is_dir():
                continue
            m_path = entry / "manifest.json"
            if not m_path.exists():
                continue
            try:
                raw = json.loads(m_path.read_text(encoding="utf-8"))
                manifest = ProjectManifest.model_validate(migrate_manifest_dict(raw))
                items.append(self._summary(manifest, entry))
            except Exception:
                continue
        items.sort(key=lambda x: x["updated_at"], reverse=True)
        return items

    def create_project(
        self,
        name: str,
        scene_glb_base64: Optional[str] = None,
        prompt: Optional[str] = None,
        hierarchy: Optional[Dict[str, Any]] = None,
        units: str = "m",
        settings_dict: Optional[Dict[str, Any]] = None,
        modeling_history: Optional[List[Dict[str, Any]]] = None,
        parametric_components: Optional[Dict[str, Any]] = None,
        evaluation_settings: Optional[Dict[str, Any]] = None,
        sketches: Optional[Dict[str, Any]] = None,
        feature_history: Optional[List[Dict[str, Any]]] = None,
        materials: Optional[Dict[str, Any]] = None,
        material_assignments: Optional[Dict[str, Any]] = None,
        render_settings: Optional[Dict[str, Any]] = None,
        thumbnail_base64: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        pid = f"proj_{uuid.uuid4().hex[:10]}"
        now = datetime.now(timezone.utc).isoformat()
        manifest = ProjectManifest(
            project_id=pid,
            name=(name or "Untitled Project").strip(),
            created_at=now,
            updated_at=now,
            prompt=prompt,
            units=units,
            settings=settings_dict or {},
            hierarchy=hierarchy,
            modeling_history=modeling_history or [],
            parametric_components=parametric_components or {},
            evaluation_settings=evaluation_settings or {"debounceMs": 180, "maxSubdivTris": 60000},
            sketches=sketches or {},
            feature_history=feature_history or [],
            materials=materials or {},
            material_assignments=material_assignments or {},
            render_settings=render_settings or {},
            metadata=metadata or {},
        )
        pdir = self._project_dir(pid)
        pdir.mkdir(parents=True, exist_ok=True)
        (pdir / "assets").mkdir(parents=True, exist_ok=True)

        glb_bytes = decode_b64_optional(scene_glb_base64) or b""
        thumb_bytes = decode_b64_optional(thumbnail_base64)
        if glb_bytes:
            _atomic_write_bytes(pdir / manifest.assets.scene_glb, glb_bytes)
        if thumb_bytes:
            manifest.assets.thumbnail = "assets/thumbnail.png"
            _atomic_write_bytes(pdir / "assets" / "thumbnail.png", thumb_bytes)

        _atomic_write_bytes(pdir / "manifest.json", manifest.model_dump_json(indent=2).encode("utf-8"))
        if glb_bytes:
            archive = pack_polygen_archive(manifest, glb_bytes, thumb_bytes)
            _atomic_write_bytes(pdir / "project.polygen", archive)
        return self.get_project(pid)

    def get_project(self, project_id: str) -> Dict[str, Any]:
        pdir = self._project_dir(project_id)
        m_path = pdir / "manifest.json"
        if not m_path.exists():
            raise FileNotFoundError(f"Project '{project_id}' not found.")
        raw = json.loads(m_path.read_text(encoding="utf-8"))
        manifest = ProjectManifest.model_validate(migrate_manifest_dict(raw))

        glb_path = pdir / manifest.assets.scene_glb
        glb_b64 = base64.b64encode(glb_path.read_bytes()).decode("ascii") if glb_path.exists() else None
        summary = self._summary(manifest, pdir)
        return {
            **summary,
            "manifest": manifest.model_dump(),
            "scene_glb_base64": glb_b64,
        }

    def save_project(
        self,
        project_id: str,
        name: Optional[str] = None,
        scene_glb_base64: Optional[str] = None,
        hierarchy: Optional[Dict[str, Any]] = None,
        units: Optional[str] = None,
        settings_dict: Optional[Dict[str, Any]] = None,
        modeling_history: Optional[List[Dict[str, Any]]] = None,
        parametric_components: Optional[Dict[str, Any]] = None,
        evaluation_settings: Optional[Dict[str, Any]] = None,
        sketches: Optional[Dict[str, Any]] = None,
        feature_history: Optional[List[Dict[str, Any]]] = None,
        materials: Optional[Dict[str, Any]] = None,
        material_assignments: Optional[Dict[str, Any]] = None,
        render_settings: Optional[Dict[str, Any]] = None,
        thumbnail_base64: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        pdir = self._project_dir(project_id)
        m_path = pdir / "manifest.json"
        if not m_path.exists():
            raise FileNotFoundError(f"Project '{project_id}' not found.")

        raw = json.loads(m_path.read_text(encoding="utf-8"))
        manifest = ProjectManifest.model_validate(migrate_manifest_dict(raw))
        manifest.updated_at = datetime.now(timezone.utc).isoformat()
        if name is not None and name.strip():
            manifest.name = name.strip()
        if hierarchy is not None:
            manifest.hierarchy = hierarchy
        if units is not None:
            manifest.units = units
        if settings_dict is not None:
            manifest.settings = settings_dict
        if modeling_history is not None:
            manifest.modeling_history = modeling_history
        if parametric_components is not None:
            manifest.parametric_components = parametric_components
        if evaluation_settings is not None:
            manifest.evaluation_settings = evaluation_settings
        if sketches is not None:
            manifest.sketches = sketches
        if feature_history is not None:
            manifest.feature_history = feature_history
        if materials is not None:
            manifest.materials = materials
        if material_assignments is not None:
            manifest.material_assignments = material_assignments
        if render_settings is not None:
            manifest.render_settings = render_settings
        if metadata is not None:
            manifest.metadata = {**manifest.metadata, **metadata}

        glb_path = pdir / manifest.assets.scene_glb
        new_glb = decode_b64_optional(scene_glb_base64)
        if new_glb is not None:
            _atomic_write_bytes(glb_path, new_glb)
        glb_bytes = new_glb if new_glb is not None else (glb_path.read_bytes() if glb_path.exists() else b"")

        new_thumb = decode_b64_optional(thumbnail_base64)
        thumb_path = pdir / "assets" / "thumbnail.png"
        if new_thumb is not None:
            manifest.assets.thumbnail = "assets/thumbnail.png"
            _atomic_write_bytes(thumb_path, new_thumb)
        thumb_bytes = new_thumb if new_thumb is not None else (thumb_path.read_bytes() if thumb_path.exists() else None)

        _atomic_write_bytes(m_path, manifest.model_dump_json(indent=2).encode("utf-8"))
        if glb_bytes:
            archive = pack_polygen_archive(manifest, glb_bytes, thumb_bytes)
            _atomic_write_bytes(pdir / "project.polygen", archive)
        return self.get_project(project_id)

    def duplicate_project(self, project_id: str, new_name: Optional[str] = None) -> Dict[str, Any]:
        src = self.get_project(project_id)
        dup_name = new_name or f"{src['name']} (Copy)"
        return self.create_project(
            name=dup_name,
            scene_glb_base64=src.get("scene_glb_base64"),
            prompt=src.get("prompt"),
            hierarchy=src["manifest"].get("hierarchy"),
            units=src.get("units", "m"),
            settings_dict=src["manifest"].get("settings"),
            modeling_history=src["manifest"].get("modeling_history"),
            parametric_components=src["manifest"].get("parametric_components"),
            evaluation_settings=src["manifest"].get("evaluation_settings"),
            sketches=src["manifest"].get("sketches"),
            feature_history=src["manifest"].get("feature_history"),
            materials=src["manifest"].get("materials"),
            material_assignments=src["manifest"].get("material_assignments"),
            render_settings=src["manifest"].get("render_settings"),
            thumbnail_base64=src.get("thumbnail_data_url"),
            metadata={**(src.get("metadata") or {}), "duplicated_from": project_id},
        )

    def delete_project(self, project_id: str) -> bool:
        pdir = self._project_dir(project_id)
        if not pdir.exists():
            raise FileNotFoundError(f"Project '{project_id}' not found.")
        shutil.rmtree(pdir)
        return True

    def import_polygen(self, archive_bytes: bytes) -> Dict[str, Any]:
        new_pid = f"proj_{uuid.uuid4().hex[:10]}"
        pdir = self._project_dir(new_pid)
        pdir.mkdir(parents=True, exist_ok=True)
        try:
            manifest, glb_bytes, thumb_bytes, _ = unpack_polygen_archive(archive_bytes, extract_dir=pdir)
            manifest.project_id = new_pid
            manifest.updated_at = datetime.now(timezone.utc).isoformat()
            _atomic_write_bytes(pdir / "manifest.json", manifest.model_dump_json(indent=2).encode("utf-8"))
            archive = pack_polygen_archive(manifest, glb_bytes, thumb_bytes)
            _atomic_write_bytes(pdir / "project.polygen", archive)
            return self.get_project(new_pid)
        except Exception:
            shutil.rmtree(pdir, ignore_errors=True)
            raise

    def export_polygen(self, project_id: str) -> bytes:
        pdir = self._project_dir(project_id)
        m_path = pdir / "manifest.json"
        if not m_path.exists():
            raise FileNotFoundError(f"Project '{project_id}' not found.")
        raw = json.loads(m_path.read_text(encoding="utf-8"))
        manifest = ProjectManifest.model_validate(migrate_manifest_dict(raw))
        glb_path = pdir / manifest.assets.scene_glb
        if not glb_path.exists():
            raise ProjectFormatError(f"Project '{project_id}' has no scene GLB to export.")
        thumb_path = pdir / "assets" / "thumbnail.png"
        thumb_bytes = thumb_path.read_bytes() if thumb_path.exists() else None
        return pack_polygen_archive(manifest, glb_path.read_bytes(), thumb_bytes)


project_store = ProjectStore()
