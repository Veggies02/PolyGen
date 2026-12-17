"""
GEM-09 Native .polygen Project Management & Persistence Tests:
- Project CRUD (create, list, get, save, rename, duplicate, delete)
- .polygen ZIP container export/import round-trip (hierarchy, geometry, textures, history)
- Schema version migration (0.9.0 -> 1.0.0) & future version rejection (2.0.0)
- Corrupted archive handling & path traversal security blocking
- End-to-end hierarchical inspection_robot .polygen persistence
"""

from __future__ import annotations

import asyncio
import base64
import io
import json
import sys
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app
from app.models.schemas import GenerationRequest
from app.providers.demo_provider import DemoProvider
from mesh_processing.uv_unwrapper import UVUnwrapper
from project_engine import (
    CURRENT_SCHEMA_VERSION,
    ProjectManifest,
    pack_polygen_archive,
    unpack_polygen_archive,
)

client = TestClient(app)


def test_gem09_project_crud_export_import_and_robot_roundtrip(tmp_path: Path):
    # Generate a real hierarchical inspection robot
    demo = DemoProvider()
    gen_res = asyncio.run(
        demo.generate(
            GenerationRequest(
                prompt="Create an autonomous industrial inspection robot with four rubber wheels and LiDAR mast",
                quality="medium",
                style="realistic",
            ),
            "gem09-robot",
        )
    )
    glb_b64 = base64.b64encode(gen_res["glb_bytes"]).decode("ascii")
    hierarchy = gen_res["attributes"]["assembly_hierarchy"]

    # 1. Create project
    c_res = client.post(
        "/api/projects",
        json={
            "name": "Inspection Robot Alpha",
            "scene_glb_base64": glb_b64,
            "prompt": "Create an autonomous industrial inspection robot",
            "hierarchy": hierarchy,
            "units": "m",
            "modeling_history": [{"type": "transform", "nodeId": "ChassisAssembly"}],
        },
    )
    assert c_res.status_code == 201, c_res.text
    proj = c_res.json()
    pid = proj["project_id"]
    assert proj["name"] == "Inspection Robot Alpha"
    assert proj["schema_version"] == CURRENT_SCHEMA_VERSION
    assert proj["manifest"]["hierarchy"]["name"] == "IndustrialInspectionRobot"

    # 2. List & Get
    listed = client.get("/api/projects").json()
    assert any(p["project_id"] == pid for p in listed)
    fetched = client.get(f"/api/projects/{pid}").json()
    assert fetched["scene_glb_base64"] == glb_b64

    # 3. Save / Rename
    s_res = client.post(f"/api/projects/{pid}/save", json={"name": "Inspection Robot Beta"})
    assert s_res.status_code == 200
    assert s_res.json()["name"] == "Inspection Robot Beta"

    # 4. Export .polygen & Re-import
    exp_res = client.get(f"/api/projects/{pid}/export")
    assert exp_res.status_code == 200
    assert exp_res.content[:2] == b"PK"  # ZIP magic bytes

    imp_res = client.post(
        "/api/projects/import",
        files={"file": ("robot.polygen", exp_res.content, "application/zip")},
    )
    assert imp_res.status_code == 201, imp_res.text
    imp_proj = imp_res.json()
    imp_pid = imp_proj["project_id"]
    assert imp_pid != pid
    assert imp_proj["manifest"]["hierarchy"]["name"] == "IndustrialInspectionRobot"
    assert base64.b64decode(imp_proj["scene_glb_base64"]) == gen_res["glb_bytes"]

    # 5. Duplicate & Delete cleanup
    dup_res = client.post(f"/api/projects/{pid}/duplicate", json={"name": "Robot Copy"})
    assert dup_res.status_code == 201
    dup_pid = dup_res.json()["project_id"]

    for target_id in (pid, imp_pid, dup_pid):
        del_res = client.delete(f"/api/projects/{target_id}")
        assert del_res.status_code == 200

    assert UVUnwrapper.MAX_SAFE_FACES == 175_000


def test_gem09_version_migration_and_texture_preservation():
    legacy_manifest = {
        "schema_version": "0.9.0",
        "project_id": "legacy_1",
        "name": "Legacy Robot",
        "prompt": "desk lamp",
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("manifest.json", json.dumps(legacy_manifest))
        zf.writestr("assets/scene.glb", b"glTF_dummy_binary")
        zf.writestr("assets/textures/albedo.png", b"PNG_DATA")

    manifest, glb, _, textures = unpack_polygen_archive(buf.getvalue())
    assert manifest.schema_version == CURRENT_SCHEMA_VERSION
    assert manifest.metadata["migrated_from_version"] == "0.9.0"
    assert glb == b"glTF_dummy_binary"
    assert "assets/textures/albedo.png" in textures

    # Future unsupported major version rejected (422)
    future_manifest = {**legacy_manifest, "schema_version": "2.0.0"}
    buf2 = io.BytesIO()
    with zipfile.ZipFile(buf2, "w") as zf:
        zf.writestr("manifest.json", json.dumps(future_manifest))
        zf.writestr("assets/scene.glb", b"glTF_dummy_binary")
    bad_ver = client.post(
        "/api/projects/import",
        files={"file": ("future.polygen", buf2.getvalue(), "application/zip")},
    )
    assert bad_ver.status_code == 422


def test_gem09_archive_security_and_corrupted_handling():
    # 1. Corrupted non-zip bytes
    bad_zip = client.post(
        "/api/projects/import",
        files={"file": ("corrupt.polygen", b"not_a_zip_file", "application/zip")},
    )
    assert bad_zip.status_code == 422

    # 2. Path traversal entry '../evil.txt' blocked
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("manifest.json", ProjectManifest(project_id="p1", name="Evil").model_dump_json())
        zf.writestr("assets/scene.glb", b"glTF")
        zf.writestr("../../outside_evil.txt", b"pwned")
    trav = client.post(
        "/api/projects/import",
        files={"file": ("evil.polygen", buf.getvalue(), "application/zip")},
    )
    assert trav.status_code == 422


def test_gem09_cross_milestone_full_project_roundtrip():
    """Verify .polygen save/export/import preserves GEM-06..12 data together."""
    payload = {
        "name": "Full Cross-Milestone Project",
        "scene_glb_base64": base64.b64encode(b"glTF_cross_milestone").decode("ascii"),
        "hierarchy": {"id": "root", "name": "Robot", "nodeType": "assembly", "children": [{"id": "part_1", "name": "Chassis", "nodeType": "component", "children": []}]},
        "modeling_history": [{"type": "transform", "nodeId": "part_1"}],
        "parametric_components": {"part_1": {"componentId": "part_1", "primitive": "box", "parameters": {"width": 1.5}, "modifiers": [{"id": "m1", "type": "bevel", "enabled": True}]}},
        "sketches": {"sk_1": {"id": "sk_1", "name": "Sketch_1", "plane": "XY", "entities": [], "constraints": []}},
        "feature_history": [{"id": "feat_1", "name": "Extrude_1", "type": "extrude", "sketchId": "sk_1"}],
        "materials": {"schemaVersion": 1, "activeMaterialId": "mat_1", "materials": {"mat_1": {"id": "mat_1", "name": "Brushed Metal", "nodes": [], "connections": []}}},
        "material_assignments": {"byNodeId": {"part_1": "mat_1"}},
    }
    res = client.post("/api/projects", json=payload)
    assert res.status_code == 201
    pid = res.json()["project_id"]
    try:
        exp = client.get(f"/api/projects/{pid}/export")
        assert exp.status_code == 200
        imp = client.post(
            "/api/projects/import",
            files={"file": ("full.polygen", exp.content, "application/zip")},
        )
        assert imp.status_code == 201
        imp_id = imp.json()["project_id"]
        try:
            manifest = imp.json()["manifest"]
            assert manifest["hierarchy"]["children"][0]["id"] == "part_1"
            assert manifest["modeling_history"][0]["type"] == "transform"
            assert manifest["parametric_components"]["part_1"]["modifiers"][0]["type"] == "bevel"
            assert manifest["sketches"]["sk_1"]["plane"] == "XY"
            assert manifest["feature_history"][0]["type"] == "extrude"
            assert manifest["materials"]["activeMaterialId"] == "mat_1"
            assert manifest["material_assignments"]["byNodeId"]["part_1"] == "mat_1"
        finally:
            client.delete(f"/api/projects/{imp_id}")
    finally:
        client.delete(f"/api/projects/{pid}")
