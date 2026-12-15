"""
GEM-11 Precision CAD Sketch-to-3D Feature & .polygen Persistence Tests:
- Sketch Extrude across XY, XZ, YZ planes (+ / - depth, invalid profile rejection)
- Sketch Revolve (360° full, 180° partial, self-intersecting profile rejection)
- Sketch Sweep along 3D path
- .polygen persistence round-trip for sketches, constraints, and feature_history
- UVUnwrapper.MAX_SAFE_FACES preservation
"""

from __future__ import annotations

import base64
import io
import sys
from pathlib import Path

import trimesh
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app
from mesh_processing.uv_unwrapper import UVUnwrapper

client = TestClient(app)


def _decode_glb(glb_b64: str) -> trimesh.Trimesh:
    raw = base64.b64decode(glb_b64)
    loaded = trimesh.load(io.BytesIO(raw), file_type="glb", force="mesh")
    assert isinstance(loaded, trimesh.Trimesh)
    return loaded


def test_gem11_sketch_extrude_planes_and_validation():
    square = [[0.0, 0.0], [0.2, 0.0], [0.2, 0.2], [0.0, 0.2]]
    for plane in ("XY", "XZ", "YZ"):
        res = client.post(
            "/api/mesh/modeling/sketch-extrude",
            json={"profile_2d": square, "plane": plane, "depth": 0.3},
        )
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["is_watertight"] is True
        m = _decode_glb(data["glb_base64"])
        assert abs(float(m.volume) - (0.2 * 0.2 * 0.3)) < 1e-4

    # Negative extrusion
    neg = client.post(
        "/api/mesh/modeling/sketch-extrude",
        json={"profile_2d": square, "plane": "XY", "depth": -0.25},
    )
    assert neg.status_code == 200
    assert neg.json()["is_watertight"] is True

    # Collinear invalid profile rejected
    bad = client.post(
        "/api/mesh/modeling/sketch-extrude",
        json={"profile_2d": [[0, 0], [0.1, 0], [0.2, 0]], "plane": "XY", "depth": 0.2},
    )
    assert bad.status_code == 422


def test_gem11_sketch_revolve_and_sweep():
    # Offset rectangle for clean torus-like revolution
    prof = [[0.2, 0.0], [0.35, 0.0], [0.35, 0.2], [0.2, 0.2]]

    rev_full = client.post(
        "/api/mesh/modeling/sketch-revolve",
        json={"profile_2d": prof, "plane": "XY", "axis": "y", "angle_deg": 360.0, "segments": 24},
    )
    assert rev_full.status_code == 200, rev_full.text
    assert rev_full.json()["is_watertight"] is True

    rev_part = client.post(
        "/api/mesh/modeling/sketch-revolve",
        json={"profile_2d": prof, "plane": "XY", "axis": "y", "angle_deg": 180.0, "segments": 16},
    )
    assert rev_part.status_code == 200, rev_part.text
    assert rev_part.json()["is_watertight"] is True

    # Self-intersecting profile crossing axis rejected
    bad_prof = [[-0.1, 0.0], [0.2, 0.0], [0.2, 0.2], [-0.1, 0.2]]
    rev_bad = client.post(
        "/api/mesh/modeling/sketch-revolve",
        json={"profile_2d": bad_prof, "plane": "XY", "axis": "y", "angle_deg": 360.0},
    )
    assert rev_bad.status_code == 422

    # Sweep along 3D path
    swp = client.post(
        "/api/mesh/modeling/sketch-sweep",
        json={
            "profile_2d": [[-0.05, -0.05], [0.05, -0.05], [0.05, 0.05], [-0.05, 0.05]],
            "path_3d": [[0.0, 0.0, 0.0], [0.0, 0.2, 0.1], [0.0, 0.4, 0.0]],
        },
    )
    assert swp.status_code == 200, swp.text
    assert swp.json()["is_watertight"] is True


def test_gem11_polygen_persists_sketches_and_feature_history():
    square = [[0.0, 0.0], [0.1, 0.0], [0.1, 0.1], [0.0, 0.1]]
    ext = client.post(
        "/api/mesh/modeling/sketch-extrude",
        json={"profile_2d": square, "plane": "XZ", "depth": 0.15},
    ).json()

    sketches_payload = {
        "sk_1": {
            "id": "sk_1",
            "name": "BasePlateSketch",
            "plane": "XZ",
            "units": "mm",
            "solverStatus": "fully_constrained",
            "dof": 0,
            "constraints": [{"id": "c1", "type": "rect_width", "value": 100}],
        }
    }
    features_payload = [
        {"id": "f1", "name": "BasePlateSketch", "type": "sketch", "sketchId": "sk_1", "status": "valid", "suppressed": False},
        {"id": "f2", "name": "Extrude_1", "type": "extrude", "sketchId": "sk_1", "dependencies": ["f1"], "params": {"depth": 0.15}, "status": "valid", "suppressed": False},
    ]

    c_res = client.post(
        "/api/projects",
        json={
            "name": "CAD Plate Project",
            "scene_glb_base64": ext["glb_base64"],
            "sketches": sketches_payload,
            "feature_history": features_payload,
        },
    )
    assert c_res.status_code == 201, c_res.text
    pid = c_res.json()["project_id"]

    exp = client.get(f"/api/projects/{pid}/export")
    imp = client.post(
        "/api/projects/import",
        files={"file": ("cad.polygen", exp.content, "application/zip")},
    )
    assert imp.status_code == 201
    manifest = imp.json()["manifest"]
    assert manifest["sketches"]["sk_1"]["plane"] == "XZ"
    assert manifest["sketches"]["sk_1"]["solverStatus"] == "fully_constrained"
    assert len(manifest["feature_history"]) == 2
    assert manifest["feature_history"][1]["dependencies"] == ["f1"]

    client.delete(f"/api/projects/{pid}")
    client.delete(f"/api/projects/{imp.json()['project_id']}")
    assert UVUnwrapper.MAX_SAFE_FACES == 175_000
