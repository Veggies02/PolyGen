"""
GEM-07 Interactive Assembly Editing Backend Tests:
- GET /api/mesh/subassemblies catalog
- POST /api/mesh/subassemblies/build hierarchical GLB generation
- Unknown builder rejection (HTTP 400)
"""

from __future__ import annotations

import base64
import json
import struct
import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app
from mesh_processing.uv_unwrapper import UVUnwrapper

client = TestClient(app)


def _parse_glb_json(glb_bytes: bytes) -> dict:
    chunk_len, _ = struct.unpack("<II", glb_bytes[12:20])
    return json.loads(glb_bytes[20 : 20 + chunk_len].decode("utf-8"))


def test_gem07_list_subassemblies_catalog():
    res = client.get("/api/mesh/subassemblies")
    assert res.status_code == 200
    items = res.json()
    assert len(items) == 20
    builders = {item["builder"] for item in items}
    assert {"four_wheel_arrangement", "battery_pack", "camera_module", "rectangular_frame"} <= builders


def test_gem07_build_subassembly_returns_hierarchical_glb():
    for builder in ("battery_pack", "camera_module", "four_wheel_arrangement"):
        res = client.post(
            "/api/mesh/subassemblies/build",
            json={
                "builder_name": builder,
                "position": [0.25, 0.5, -0.1],
                "rotation_deg": [0.0, 15.0, 0.0],
            },
        )
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["success"] is True
        assert data["poly_count"] > 0
        glb_bytes = base64.b64decode(data["glb_base64"])
        gltf = _parse_glb_json(glb_bytes)
        nodes = gltf.get("nodes", [])
        assert any("children" in n for n in nodes), f"Expected parent node in {builder} GLB"
        for mesh in gltf.get("meshes", []):
            for prim in mesh.get("primitives", []):
                assert "NORMAL" in prim["attributes"]
                assert "TEXCOORD_0" in prim["attributes"]
    assert UVUnwrapper.MAX_SAFE_FACES == 175_000


def test_gem07_unknown_subassembly_builder_rejected():
    res = client.post(
        "/api/mesh/subassemblies/build",
        json={"builder_name": "nonexistent_builder_xyz"},
    )
    assert res.status_code == 400
