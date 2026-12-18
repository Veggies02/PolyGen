"""
Native .polygen ZIP Project Container, Schema Versioning, Migration,
and Path-Traversal-Safe Archive Handling (GEM-09).
"""

from __future__ import annotations

import base64
import io
import json
import zipfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
from typing import Any, Dict, List, Optional, Tuple

from pydantic import BaseModel, Field

CURRENT_SCHEMA_VERSION = "1.0.0"
SUPPORTED_MAJOR_VERSION = 1
MAX_ZIP_ENTRIES = 256
MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024  # 100 MB


class ProjectFormatError(ValueError):
    """Base error for invalid or corrupted .polygen files."""


class UnsupportedProjectVersionError(ProjectFormatError):
    """Raised when a .polygen file targets an unsupported future schema version."""


class UnsafeArchiveError(ProjectFormatError):
    """Raised when a .polygen archive attempts path traversal or unsafe extraction."""


class ProjectAssetRefs(BaseModel):
    scene_glb: str = "assets/scene.glb"
    thumbnail: Optional[str] = None
    textures: List[str] = Field(default_factory=list)


class ProjectManifest(BaseModel):
    format: str = "polygen-project"
    schema_version: str = CURRENT_SCHEMA_VERSION
    app_compatibility: Dict[str, str] = Field(
        default_factory=lambda: {"min_app_version": "1.0.0", "milestone": "GEM-09"}
    )
    project_id: str
    name: str
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    updated_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    prompt: Optional[str] = None
    style: str = "realistic"
    poly_budget: str = "medium"
    units: str = "m"
    settings: Dict[str, Any] = Field(default_factory=dict)
    hierarchy: Optional[Dict[str, Any]] = None
    modeling_history: List[Dict[str, Any]] = Field(default_factory=list)
    parametric_components: Dict[str, Any] = Field(default_factory=dict)
    evaluation_settings: Dict[str, Any] = Field(
        default_factory=lambda: {"debounceMs": 180, "maxSubdivTris": 60000}
    )
    sketches: Dict[str, Any] = Field(default_factory=dict)
    feature_history: List[Dict[str, Any]] = Field(default_factory=list)
    materials: Dict[str, Any] = Field(default_factory=dict)
    material_assignments: Dict[str, Any] = Field(default_factory=dict)
    render_settings: Dict[str, Any] = Field(default_factory=dict)
    assets: ProjectAssetRefs = Field(default_factory=ProjectAssetRefs)
    metadata: Dict[str, Any] = Field(default_factory=dict)


def _parse_semver(ver: str) -> Tuple[int, int, int]:
    parts = str(ver).strip().split(".")
    if len(parts) != 3 or not all(p.isdigit() for p in parts):
        raise ProjectFormatError(f"Invalid semantic version '{ver}'.")
    return int(parts[0]), int(parts[1]), int(parts[2])


def migrate_manifest_dict(raw: Dict[str, Any]) -> Dict[str, Any]:
    """
    Validates schema version and migrates older project manifests (e.g. 0.9.x GEM-06/07/08
    or legacy flat spec manifests) to CURRENT_SCHEMA_VERSION (1.0.0).
    Rejects unsupported future major versions cleanly.
    """
    if not isinstance(raw, dict):
        raise ProjectFormatError("Manifest root must be a JSON object.")

    ver_str = str(raw.get("schema_version") or raw.get("version") or "0.9.0")
    major, minor, _ = _parse_semver(ver_str)
    if major > SUPPORTED_MAJOR_VERSION:
        raise UnsupportedProjectVersionError(
            f"Project schema version '{ver_str}' is newer than supported major version {SUPPORTED_MAJOR_VERSION}.x."
        )

    migrated = dict(raw)
    if major == 0:
        # Migrate legacy 0.x manifest to 1.0.0
        migrated.setdefault("format", "polygen-project")
        migrated["schema_version"] = CURRENT_SCHEMA_VERSION
        migrated.setdefault("units", "m")
        migrated.setdefault("settings", {})
        migrated.setdefault("modeling_history", [])
        migrated.setdefault("parametric_components", {})
        migrated.setdefault("evaluation_settings", {"debounceMs": 180, "maxSubdivTris": 60000})
        migrated.setdefault("sketches", {})
        migrated.setdefault("feature_history", [])
        migrated.setdefault("materials", {})
        migrated.setdefault("material_assignments", {})
        migrated.setdefault("render_settings", {})
        migrated.setdefault("assets", {"scene_glb": "assets/scene.glb", "textures": []})
        meta = dict(migrated.get("metadata") or {})
        meta["migrated_from_version"] = ver_str
        migrated["metadata"] = meta
    elif minor == 0:
        migrated["schema_version"] = CURRENT_SCHEMA_VERSION

    return migrated


def validate_safe_zip_member(member_name: str) -> PurePosixPath:
    """Rejects absolute paths, parent traversals ('..'), backslashes, and drive prefixes."""
    if not member_name or "\\" in member_name or member_name.startswith("/") or ":" in member_name:
        raise UnsafeArchiveError(f"Unsafe archive entry path: '{member_name}'")
    posix = PurePosixPath(member_name)
    if posix.is_absolute() or ".." in posix.parts:
        raise UnsafeArchiveError(f"Path traversal blocked in archive entry: '{member_name}'")
    return posix


def pack_polygen_archive(
    manifest: ProjectManifest,
    scene_glb_bytes: bytes,
    thumbnail_bytes: Optional[bytes] = None,
    textures: Optional[Dict[str, bytes]] = None,
) -> bytes:
    """Packs manifest.json + binary assets into a compressed .polygen ZIP archive."""
    if not scene_glb_bytes:
        raise ProjectFormatError("Cannot pack .polygen archive without scene GLB bytes.")

    m_copy = manifest.model_copy(deep=True)
    m_copy.assets.scene_glb = "assets/scene.glb"
    if thumbnail_bytes:
        m_copy.assets.thumbnail = "assets/thumbnail.png"
    tex_map = textures or {}
    if tex_map:
        m_copy.assets.textures = [f"assets/textures/{Path(k).name}" for k in tex_map.keys()]

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("manifest.json", m_copy.model_dump_json(indent=2))
        zf.writestr("assets/scene.glb", scene_glb_bytes)
        if thumbnail_bytes:
            zf.writestr("assets/thumbnail.png", thumbnail_bytes)
        for tex_name, tex_bytes in tex_map.items():
            safe_name = Path(tex_name).name
            zf.writestr(f"assets/textures/{safe_name}", tex_bytes)
    return buf.getvalue()


def unpack_polygen_archive(
    archive_bytes: bytes,
    extract_dir: Optional[Path] = None,
) -> Tuple[ProjectManifest, bytes, Optional[bytes], Dict[str, bytes]]:
    """
    Validates, migrates, and extracts a .polygen ZIP container safely.
    If `extract_dir` is provided, writes verified files strictly inside `extract_dir`.
    """
    try:
        zf = zipfile.ZipFile(io.BytesIO(archive_bytes), mode="r")
    except zipfile.BadZipFile as exc:
        raise ProjectFormatError(f"Corrupted .polygen archive: {exc}") from exc

    with zf:
        infos = zf.infolist()
        if len(infos) > MAX_ZIP_ENTRIES:
            raise UnsafeArchiveError(f"Archive exceeds maximum entry limit ({MAX_ZIP_ENTRIES}).")

        total_size = sum(info.file_size for info in infos)
        if total_size > MAX_UNCOMPRESSED_BYTES:
            raise UnsafeArchiveError("Archive uncompressed size exceeds 100 MB safety limit.")

        entries: Dict[str, bytes] = {}
        for info in infos:
            if info.is_dir():
                validate_safe_zip_member(info.filename.rstrip("/") or "dir")
                continue
            # Reject symlinks (Unix mode 0o120000)
            if (info.external_attr >> 16) & 0o170000 == 0o120000:
                raise UnsafeArchiveError(f"Symlink entry blocked in archive: '{info.filename}'")
            safe_rel = validate_safe_zip_member(info.filename)
            data = zf.read(info.filename)
            entries[safe_rel.as_posix()] = data

            if extract_dir is not None:
                dest_root = extract_dir.resolve()
                dest_path = (dest_root / safe_rel.as_posix()).resolve()
                if not dest_path.is_relative_to(dest_root):
                    raise UnsafeArchiveError(f"Resolved path escapes project directory: '{info.filename}'")
                dest_path.parent.mkdir(parents=True, exist_ok=True)
                dest_path.write_bytes(data)

    if "manifest.json" not in entries:
        raise ProjectFormatError("Invalid .polygen archive: missing 'manifest.json'.")

    try:
        raw_manifest = json.loads(entries["manifest.json"].decode("utf-8"))
    except Exception as exc:
        raise ProjectFormatError(f"Corrupted manifest.json: {exc}") from exc

    migrated = migrate_manifest_dict(raw_manifest)
    try:
        manifest = ProjectManifest.model_validate(migrated)
    except Exception as exc:
        raise ProjectFormatError(f"Manifest validation failed: {exc}") from exc

    glb_key = manifest.assets.scene_glb
    if glb_key not in entries or not entries[glb_key]:
        raise ProjectFormatError(f"Missing or empty scene geometry asset '{glb_key}'.")

    thumb_bytes = entries.get(manifest.assets.thumbnail) if manifest.assets.thumbnail else None
    textures: Dict[str, bytes] = {
        k: v for k, v in entries.items() if k.startswith("assets/textures/")
    }
    return manifest, entries[glb_key], thumb_bytes, textures


def decode_b64_optional(val: Optional[str]) -> Optional[bytes]:
    if not val:
        return None
    if "," in val and val.startswith("data:"):
        val = val.split(",", 1)[1]
    return base64.b64decode(val)
