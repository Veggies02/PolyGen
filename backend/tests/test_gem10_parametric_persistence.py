"""
GEM-10 Parametric Modeling & .polygen Persistence Tests:
- Persist & restore parametric_components (parameters, modifier stack, order, enabled, dependencies, appliedModifiers)
- Backward-compatible migration of pre-GEM-10 manifests
- Export/import .polygen round-trip preserving parametric state
- UVUnwrapper.MAX_SAFE_FACES preservation
"""

from __future__ import annotations

import base64
import io
import json
import sys
import zipfile
from pathlib import Path

import trimesh
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app
from mesh_processing.uv_unwrapper import UVUnwrapper
from modeling_engine.operations import _trimesh_to_glb_b64
from project_engine import unpack_polygen_archive

client = TestClient(app)


def test_gem10_parametric_state_polygen_roundtrip():
    glb_b64 = _trimesh_to_glb_b64(trimesh.creation.box([0.4, 0.2, 0.6]), "chassis")
    parametric_payload = {
        "chassis_main_frame": {
            "componentId": "chassis_main_frame",
            "primitive": "rounded_box",
            "parameters": {"width": 0.4, "height": 0.2, "depth": 0.6, "bevel": 0.03},
            "defaultParameters": {"width": 0.3, "height": 0.2, "depth": 0.6, "bevel": 0.03},
            "units": "m",
            "dependencies": [],
            "modifiers": [
                {"id": "mod_1", "type": "bevel", "name": "Bevel / Chamfer", "enabled": True, "order": 0, "params": {"width": 0.02, "segments": 2}},
                {"id": "mod_2", "type": "mirror", "name": "Mirror", "enabled": False, "order": 1, "params": {"axis": "x", "merge": True}},
            ],
            "appliedModifiers": ["subdivision"],
            "dirty": False,
        }
    }

    c_res = client.post(
        "/api/projects",
        json={
            "name": "Parametric Robot",
            "scene_glb_base64": glb_b64,
            "parametric_components": parametric_payload,
            "evaluation_settings": {"debounceMs": 150, "maxSubdivTris": 50000},
        },
    )
    assert c_res.status_code == 201, c_res.text
    pid = c_res.json()["project_id"]

    exp_res = client.get(f"/api/projects/{pid}/export")
    assert exp_res.status_code == 200
    imp_res = client.post(
        "/api/projects/import",
        files={"file": ("param.polygen", exp_res.content, "application/zip")},
    )
    assert imp_res.status_code == 201
    imp_data = imp_res.json()
    restored_param = imp_data["manifest"]["parametric_components"]["chassis_main_frame"]
    assert restored_param["parameters"]["width"] == 0.4
    assert len(restored_param["modifiers"]) == 2
    assert restored_param["modifiers"][0]["type"] == "bevel"
    assert restored_param["modifiers"][1]["enabled"] is False
    assert restored_param["appliedModifiers"] == ["subdivision"]

    client.delete(f"/api/projects/{pid}")
    client.delete(f"/api/projects/{imp_data['project_id']}")
    assert UVUnwrapper.MAX_SAFE_FACES == 175_000


def test_gem10_backward_compatible_migration_without_parametric_field():
    legacy = {
        "schema_version": "0.9.0",
        "project_id": "old_1",
        "name": "Old Project",
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("manifest.json", json.dumps(legacy))
        zf.writestr("assets/scene.glb", b"glTF")
    manifest, _, _, _ = unpack_polygen_archive(buf.getvalue())
    assert manifest.parametric_components == {}
    assert manifest.evaluation_settings["debounceMs"] == 180
