"""
GEM-08 Advanced 3D Modeling Tools Tests:
- Boolean Union, Difference, Intersection & non-manifold rejection
- Plane Slicing (positive, negative, both, cap=True/False)
- Topological Face Extrusion (+ / - distance)
- Topological Face Inset & excessive-inset guard
- Edge Bevel & Chamfer (segments=1, 2)
- GLB round-trip & UVUnwrapper.MAX_SAFE_FACES preservation
"""

from __future__ import annotations

import base64
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
import trimesh
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app
from mesh_processing.uv_unwrapper import UVUnwrapper
from modeling_engine.operations import _trimesh_to_glb_b64

client = TestClient(app)


def _decode_glb(glb_b64: str) -> trimesh.Trimesh:
    raw = base64.b64decode(glb_b64)
    loaded = trimesh.load(io.BytesIO(raw), file_type="glb", force="mesh")
    assert isinstance(loaded, trimesh.Trimesh)
    return loaded


def _parse_glb_json(glb_b64: str) -> dict:
    raw = base64.b64decode(glb_b64)
    clen, _ = struct.unpack("<II", raw[12:20])
    return json.loads(raw[20 : 20 + clen].decode("utf-8"))


def test_gem08_boolean_union_difference_intersection_and_invalid_rejection():
    box_a = trimesh.creation.box([1.0, 1.0, 1.0])
    box_b = trimesh.creation.box([1.0, 1.0, 1.0])
    box_b.apply_translation([0.3, 0.2, 0.0])
    b64_a = _trimesh_to_glb_b64(box_a, "solid_a")
    b64_b = _trimesh_to_glb_b64(box_b, "solid_b")

    for op in ("union", "difference", "intersection"):
        res = client.post(
            "/api/mesh/modeling/boolean",
            json={"glb_a_base64": b64_a, "glb_b_base64": b64_b, "operation": op},
        )
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["success"] is True
        assert data["is_watertight"] is True
        assert data["poly_count"] > 0
        m = _decode_glb(data["glb_base64"])
        assert len(m.faces) == data["poly_count"]
        gltf = _parse_glb_json(data["glb_base64"])
        for mesh in gltf["meshes"]:
            for prim in mesh["primitives"]:
                assert "NORMAL" in prim["attributes"]
                assert "TEXCOORD_0" in prim["attributes"]

    # Non-watertight open mesh must be rejected with 422
    open_mesh = trimesh.Trimesh(
        vertices=[[0, 0, 0], [1, 0, 0], [0, 1, 0]],
        faces=[[0, 1, 2]],
    )
    b64_open = _trimesh_to_glb_b64(open_mesh, "open_tri")
    bad = client.post(
        "/api/mesh/modeling/boolean",
        json={"glb_a_base64": b64_open, "glb_b_base64": b64_b, "operation": "union"},
    )
    assert bad.status_code == 422
    assert UVUnwrapper.MAX_SAFE_FACES == 175_000


def test_gem08_mesh_slicing_and_cap_generation():
    box = _trimesh_to_glb_b64(trimesh.creation.box([1.0, 1.0, 1.0]), "box")

    # Capped both halves
    res_both = client.post(
        "/api/mesh/modeling/slice",
        json={
            "glb_base64": box,
            "plane_normal": [0.0, 1.0, 0.0],
            "plane_origin": [0.0, 0.0, 0.0],
            "keep": "both",
            "cap": True,
        },
    )
    assert res_both.status_code == 200, res_both.text
    d = res_both.json()
    assert d["positive"]["is_watertight"] is True
    assert d["negative"]["is_watertight"] is True
    pos_m = _decode_glb(d["positive"]["glb_base64"])
    assert abs(float(pos_m.volume) - 0.5) < 1e-3

    # Uncapped positive slice
    res_uncapped = client.post(
        "/api/mesh/modeling/slice",
        json={
            "glb_base64": box,
            "plane_normal": [1.0, 0.0, 0.0],
            "plane_origin": [0.0, 0.0, 0.0],
            "keep": "positive",
            "cap": False,
        },
    )
    assert res_uncapped.status_code == 200
    assert res_uncapped.json()["positive"]["is_watertight"] is False


def test_gem08_extrude_and_inset_faces():
    box = _trimesh_to_glb_b64(trimesh.creation.box([1.0, 1.0, 1.0]), "box")

    # Extrude +0.25
    ext = client.post(
        "/api/mesh/modeling/extrude",
        json={"glb_base64": box, "face_indices": [0, 1], "distance": 0.25},
    )
    assert ext.status_code == 200, ext.text
    assert ext.json()["poly_count"] > 12
    assert ext.json()["is_watertight"] is True

    # Negative extrude
    ext_neg = client.post(
        "/api/mesh/modeling/extrude",
        json={"glb_base64": box, "face_indices": [0, 1], "distance": -0.15},
    )
    assert ext_neg.status_code == 200
    assert ext_neg.json()["poly_count"] > 12

    # Valid inset
    ins = client.post(
        "/api/mesh/modeling/inset",
        json={"glb_base64": box, "face_indices": [0, 1], "inset_distance": 0.1},
    )
    assert ins.status_code == 200, ins.text
    assert ins.json()["poly_count"] > 12
    assert ins.json()["is_watertight"] is True

    # Excessive inset rejected cleanly
    ins_bad = client.post(
        "/api/mesh/modeling/inset",
        json={"glb_base64": box, "face_indices": [0, 1], "inset_distance": 5.0},
    )
    assert ins_bad.status_code == 422


def test_gem08_bevel_and_chamfer():
    box = _trimesh_to_glb_b64(trimesh.creation.box([1.0, 1.0, 1.0]), "box")

    chamfer = client.post(
        "/api/mesh/modeling/bevel",
        json={"glb_base64": box, "width": 0.05, "segments": 1},
    )
    assert chamfer.status_code == 200, chamfer.text
    assert chamfer.json()["is_watertight"] is True
    assert chamfer.json()["poly_count"] > 12

    bevel = client.post(
        "/api/mesh/modeling/bevel",
        json={"glb_base64": box, "width": 0.05, "segments": 2},
    )
    assert bevel.status_code == 200, bevel.text
    assert bevel.json()["poly_count"] > chamfer.json()["poly_count"]
    assert bevel.json()["is_watertight"] is True

    # Excessive bevel width rejected
    bad_bev = client.post(
        "/api/mesh/modeling/bevel",
        json={"glb_base64": box, "width": 0.9, "segments": 2},
    )
    assert bad_bev.status_code == 422
