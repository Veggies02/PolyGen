"""GEM-12 backend .polygen persistence tests for procedural material graphs & assignments."""

from __future__ import annotations

import base64
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from project_engine.project_format import migrate_manifest_dict
from project_engine.project_store import ProjectStore


SAMPLE_MATERIALS = {
    "schemaVersion": 1,
    "activeMaterialId": "mat_wood_1",
    "materials": {
        "mat_wood_1": {
            "id": "mat_wood_1",
            "name": "Procedural Wood",
            "nodes": [
                {
                    "id": "n_wave",
                    "type": "tex_wave",
                    "position": {"x": 80, "y": 120},
                    "inputs": {"scale": 4.5, "distortion": 3.0, "detail": 4},
                    "params": {"waveType": "BANDS", "profile": "SIN", "seed": 14},
                },
                {
                    "id": "n_bsdf",
                    "type": "shader_principled_bsdf",
                    "position": {"x": 360, "y": 140},
                    "inputs": {"metallic": 0.0, "roughness": 0.55},
                    "params": {"alphaMode": "OPAQUE", "alphaCutoff": 0.5},
                },
                {
                    "id": "n_out",
                    "type": "shader_material_output",
                    "position": {"x": 640, "y": 150},
                    "inputs": {},
                    "params": {},
                },
            ],
            "connections": [
                {
                    "id": "c_1",
                    "fromNodeId": "n_wave",
                    "fromSocketId": "color",
                    "toNodeId": "n_bsdf",
                    "toSocketId": "baseColor",
                },
                {
                    "id": "c_2",
                    "fromNodeId": "n_bsdf",
                    "fromSocketId": "bsdf",
                    "toNodeId": "n_out",
                    "toSocketId": "surface",
                },
            ],
            "groups": [],
            "previewSettings": {"shape": "sphere", "resolution": 256},
            "updatedAt": "2026-12-15T12:00:00Z",
        }
    },
    "assignments": {"byNodeId": {"mesh_body": "mat_wood_1"}},
}

SAMPLE_ASSIGNMENTS = {"byNodeId": {"mesh_body": "mat_wood_1"}}


def test_legacy_manifest_migration_adds_material_defaults():
    migrated = migrate_manifest_dict(
        {"schema_version": "0.9.5", "project_id": "proj_old", "name": "Legacy"}
    )
    assert migrated["schema_version"] == "1.0.0"
    assert migrated["materials"] == {}
    assert migrated["material_assignments"] == {}


def test_project_store_persists_and_restores_material_graphs(tmp_path: Path):
    store = ProjectStore(tmp_path)
    created = store.create_project(
        name="Material Graph Project",
        scene_glb_base64=base64.b64encode(b"glTFdummy").decode("ascii"),
        materials=SAMPLE_MATERIALS,
        material_assignments=SAMPLE_ASSIGNMENTS,
    )
    pid = created["project_id"]

    loaded = store.get_project(pid)
    assert loaded["manifest"]["materials"]["activeMaterialId"] == "mat_wood_1"
    assert len(loaded["manifest"]["materials"]["materials"]["mat_wood_1"]["nodes"]) == 3
    assert loaded["manifest"]["material_assignments"]["byNodeId"]["mesh_body"] == "mat_wood_1"

    dup = store.duplicate_project(pid, "Material Graph Copy")
    assert dup["manifest"]["materials"]["activeMaterialId"] == "mat_wood_1"
    assert dup["manifest"]["material_assignments"]["byNodeId"]["mesh_body"] == "mat_wood_1"

    archive_bytes = store.export_polygen(pid)
    imported = store.import_polygen(archive_bytes)
    assert imported["manifest"]["materials"]["materials"]["mat_wood_1"]["name"] == "Procedural Wood"


def test_projects_api_roundtrip_materials():
    client = TestClient(app)
    res = client.post(
        "/api/projects",
        json={
            "name": "API Material Test",
            "materials": SAMPLE_MATERIALS,
            "material_assignments": SAMPLE_ASSIGNMENTS,
        },
    )
    assert res.status_code == 201
    data = res.json()
    pid = data["project_id"]
    try:
        assert data["manifest"]["materials"]["activeMaterialId"] == "mat_wood_1"
        updated_assignments = {"byNodeId": {"mesh_body": "mat_wood_1", "mesh_cap": "mat_wood_1"}}
        save_res = client.post(
            f"/api/projects/{pid}/save",
            json={"material_assignments": updated_assignments},
        )
        assert save_res.status_code == 200
        assert save_res.json()["manifest"]["material_assignments"]["byNodeId"]["mesh_cap"] == "mat_wood_1"
    finally:
        client.delete(f"/api/projects/{pid}")
