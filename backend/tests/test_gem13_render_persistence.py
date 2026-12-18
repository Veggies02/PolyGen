"""GEM-13 backend .polygen persistence tests for rendering, lighting, camera & post-processing settings."""

from __future__ import annotations

import base64
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from project_engine.project_format import migrate_manifest_dict
from project_engine.project_store import ProjectStore


SAMPLE_RENDER_SETTINGS = {
    "schemaVersion": 1,
    "activePresetId": "luxury_product",
    "lights": [
        {
            "id": "light_lux_key",
            "name": "Warm Key",
            "type": "spot",
            "enabled": True,
            "color": "#fde68a",
            "intensity": 34,
            "position": [3.5, 5.5, 3.5],
            "rotation": [0, 0, 0],
            "castShadow": True,
            "shadowBias": -0.0003,
            "angleDeg": 38,
            "penumbra": 0.7,
        }
    ],
    "environment": {
        "presetId": "dark_rim",
        "intensity": 1.15,
        "rotationDeg": 35,
        "showBackground": False,
    },
    "camera": {
        "projection": "perspective",
        "fov": 32,
        "focalLengthMm": 62,
        "position": [3.0, 1.8, 4.2],
        "target": [0, 0.4, 0],
        "dofEnabled": True,
        "focusDistance": 4.8,
        "aperture": 1.8,
        "turntableEnabled": False,
        "turntableSpeed": 0.4,
        "activeView": "isometric",
    },
    "backgroundGround": {
        "backgroundMode": "gradient",
        "groundEnabled": True,
        "groundMaterial": "reflective",
        "gridVisible": False,
        "floorReflections": True,
    },
    "postProcessing": {
        "enabled": True,
        "toneMapping": "aces",
        "exposure": 1.1,
        "bloomEnabled": True,
        "vignetteEnabled": True,
        "colorGradingEnabled": True,
        "antialiasing": "smaa",
    },
    "output": {
        "format": "png",
        "aspectRatio": "16:9",
        "width": 1920,
        "height": 1080,
        "transparent": False,
        "samples": 8,
        "filename": "luxury_export",
    },
}


def test_legacy_manifest_migration_adds_render_settings_default():
    migrated = migrate_manifest_dict(
        {"schema_version": "0.9.5", "project_id": "proj_old", "name": "Legacy"}
    )
    assert migrated["schema_version"] == "1.0.0"
    assert migrated["render_settings"] == {}


def test_project_store_persists_and_restores_render_settings(tmp_path: Path):
    store = ProjectStore(tmp_path)
    created = store.create_project(
        name="Render Studio Project",
        scene_glb_base64=base64.b64encode(b"glTFdummy").decode("ascii"),
        render_settings=SAMPLE_RENDER_SETTINGS,
    )
    pid = created["project_id"]

    loaded = store.get_project(pid)
    assert loaded["manifest"]["render_settings"]["activePresetId"] == "luxury_product"
    assert loaded["manifest"]["render_settings"]["camera"]["fov"] == 32
    assert loaded["manifest"]["render_settings"]["output"]["width"] == 1920

    dup = store.duplicate_project(pid, "Render Studio Copy")
    assert dup["manifest"]["render_settings"]["activePresetId"] == "luxury_product"

    archive_bytes = store.export_polygen(pid)
    imported = store.import_polygen(archive_bytes)
    assert imported["manifest"]["render_settings"]["postProcessing"]["antialiasing"] == "smaa"


def test_projects_api_roundtrip_render_settings():
    client = TestClient(app)
    res = client.post(
        "/api/projects",
        json={
            "name": "API Render Settings Test",
            "render_settings": SAMPLE_RENDER_SETTINGS,
        },
    )
    assert res.status_code == 201
    pid = res.json()["project_id"]
    try:
        assert res.json()["manifest"]["render_settings"]["activePresetId"] == "luxury_product"
        updated = {**SAMPLE_RENDER_SETTINGS, "activePresetId": "cinematic"}
        save_res = client.post(
            f"/api/projects/{pid}/save",
            json={"render_settings": updated},
        )
        assert save_res.status_code == 200
        assert save_res.json()["manifest"]["render_settings"]["activePresetId"] == "cinematic"
    finally:
        client.delete(f"/api/projects/{pid}")
