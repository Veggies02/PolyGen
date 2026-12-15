"""
Comprehensive Unit & Regression Tests for PolyGen GEM-04
(Geometry Reliability, Export Fidelity, Detailing & Optional Local LLM Planner).
"""

import io
import json
import struct
from unittest.mock import patch

import httpx
import numpy as np
import pytest
import trimesh

from app.models.schemas import GenerationRequest
from app.providers.demo_provider import DemoProvider
from generation_engine import (
    AssemblyEngine,
    ComponentSpec,
    DimensionsSpec,
    GeometryPlanner,
    LLMPlannerConfig,
    LocalLLMPlanner,
    ObjectSpecification,
    PrimitiveType,
    PromptInterpreter,
    RelationshipSpec,
    TransformSpec,
)
from mesh_processing.uv_unwrapper import UVUnwrapper


def _parse_glb_json(glb_bytes: bytes) -> dict:
    chunk_len, _ = struct.unpack("<II", glb_bytes[12:20])
    return json.loads(glb_bytes[20 : 20 + chunk_len].decode("utf-8"))


# ---------------------------------------------------------------------------
# 1. Collision Detection Refinement (False-Negative & False-Positive Fixes)
# ---------------------------------------------------------------------------

def test_collision_detects_hollow_solid_and_embedded_thin_part():
    # Hollow lampshade slicing into solid cylinder base
    base = ComponentSpec(name="base", primitive=PrimitiveType.CYLINDER, dimensions=DimensionsSpec(values={"radius": 0.6, "height": 0.2}))
    shade = ComponentSpec(
        name="shade",
        primitive=PrimitiveType.HOLLOW_TRUNCATED_CONE,
        dimensions=DimensionsSpec(values={"bottom_radius": 0.45, "top_radius": 0.2, "height": 0.3}),
        transform=TransformSpec(position=(0.0, 0.0, 0.0)),
    )
    bad_lamp = ObjectSpecification(object_name="bad_lamp", category="test", prompt="bad", components=[base, shade], relationships=[])
    asm_lamp = AssemblyEngine.assemble(bad_lamp)
    assert asm_lamp.collision_report.passed is False
    assert len(asm_lamp.collision_report.unintended_collisions) == 1
    pair = asm_lamp.collision_report.unintended_collisions[0]
    assert pair.collision_type == "hollow_solid_intersection"
    assert pair.is_intentional is False
    assert pair.suggested_correction

    # Thin 0.04m box buried inside a 2.0m box
    big = ComponentSpec(name="big", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 2.0, "height": 2.0, "depth": 2.0}))
    thin = ComponentSpec(name="thin", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.04, "height": 0.5, "depth": 0.5}))
    asm_thin = AssemblyEngine.assemble(ObjectSpecification(object_name="thin", category="test", prompt="thin", components=[big, thin], relationships=[]))
    assert asm_thin.collision_report.passed is False
    assert asm_thin.collision_report.unintended_collisions[0].collision_type == "embedded_thin_part"


def test_collision_close_non_intersecting_and_disconnected():
    b1 = ComponentSpec(name="left_part", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.5, "height": 0.5, "depth": 0.5}), transform=TransformSpec(position=(-0.3, 0.0, 0.0)))
    b2 = ComponentSpec(name="right_part", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.5, "height": 0.5, "depth": 0.5}), transform=TransformSpec(position=(0.3, 0.0, 0.0)))
    asm = AssemblyEngine.assemble(ObjectSpecification(object_name="close", category="test", prompt="close", components=[b1, b2], relationships=[]))
    assert len(asm.collision_report.unintended_collisions) == 0
    assert asm.collision_report.graph_connected_components == 2


# ---------------------------------------------------------------------------
# 2. Dining Chair Structural Fix
# ---------------------------------------------------------------------------

def test_dining_chair_structural_score_is_perfect():
    spec = GeometryPlanner.plan(PromptInterpreter.interpret("A wooden dining chair with four legs and curved backrest", poly_budget="high"))
    asm = AssemblyEngine.assemble(spec)
    assert asm.collision_report.passed is True
    assert asm.collision_report.floating_attachments == []
    assert asm.quality_report.structural_score == 1.0
    rel_map = {r.source: r.target for r in spec.relationships}
    assert rel_map["leg_stretcher_left"] == "leg_fl"
    assert rel_map["leg_stretcher_right"] == "leg_fr"


# ---------------------------------------------------------------------------
# 3 & 4 & 5. Multi-Material GLB, Glass Transparency (BLEND) & NORMAL Attributes
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_glb_preserves_multiple_materials_transparency_and_normals():
    assert UVUnwrapper.MAX_SAFE_FACES == 175_000
    demo = DemoProvider()
    req = GenerationRequest(
        prompt="A glossy blue compact car with four wheels and rear spoiler",
        style="realistic",
        poly_budget="high",
        provider="demo",
    )
    res = await demo.generate(req, "gem04_car_export")
    glb = res["glb_bytes"]
    gltf = _parse_glb_json(glb)

    # Multiple materials & hierarchy preserved
    mats = gltf.get("materials", [])
    assert len(mats) >= 4
    assert len(gltf.get("nodes", [])) >= 10

    # Transparency: cabin glass uses BLEND while solid chassis/tires use OPAQUE
    alpha_modes = {m.get("name"): m.get("alphaMode", "OPAQUE") for m in mats}
    assert "BLEND" in alpha_modes.values()
    assert "OPAQUE" in alpha_modes.values()

    # Every primitive has NORMAL & TEXCOORD_0
    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            attrs = prim.get("attributes", {})
            assert "NORMAL" in attrs
            assert "TEXCOORD_0" in attrs

    # Reload via trimesh and verify finite unit normals
    scene = trimesh.load(io.BytesIO(glb), file_type="glb")
    assert isinstance(scene, trimesh.Scene)
    for geom in scene.geometry.values():
        vn = geom.vertex_normals
        norms = np.linalg.norm(vn, axis=1)
        assert np.all(np.isfinite(vn))
        assert np.all(norms > 0.9)


# ---------------------------------------------------------------------------
# 6 & 7. Bluetooth Speaker & Compact Car Detailing
# ---------------------------------------------------------------------------

def test_bluetooth_speaker_and_compact_car_detailing():
    spk_spec = GeometryPlanner.plan(PromptInterpreter.interpret("A portable bluetooth speaker", poly_budget="high"))
    spk_names = {c.name for c in spk_spec.components}
    assert any(n.startswith("grille_slat_") for n in spk_names)
    assert any(n.startswith("driver_cone_") for n in spk_names)
    assert "passive_radiator_left" in spk_names
    assert AssemblyEngine.assemble(spk_spec).collision_report.passed is True

    car_spec = GeometryPlanner.plan(PromptInterpreter.interpret("A compact car with four wheels", poly_budget="high"))
    car_names = {c.name for c in car_spec.components}
    assert any(n.startswith("wheel_arch_") for n in car_names)
    assert AssemblyEngine.assemble(car_spec).collision_report.passed is True


# ---------------------------------------------------------------------------
# 8, 9, 10. Local LLM Planner Parsing, Validation, Timeout & Fallback
# ---------------------------------------------------------------------------

def test_llm_json_parsing_and_validation():
    fenced = '```json\n{"object_name": "desk_lamp", "category": "furniture", "primary_material": "metal", "dimensions_cm": {"height": 35.0}}\n```'
    parsed = LocalLLMPlanner._parse_json_strict(fenced)
    assert parsed["object_name"] == "desk_lamp"

    with pytest.raises(ValueError):
        LocalLLMPlanner._parse_json_strict("not json at all")


def test_llm_planner_timeout_and_invalid_json_fallback():
    cfg = LLMPlannerConfig(enabled=True, runtime="openai_compatible", timeout_seconds=0.5, max_retries=0)

    # 1. Timeout -> clean fallback to PromptInterpreter
    with patch.object(LocalLLMPlanner, "_call_local_runtime", side_effect=httpx.ReadTimeout("timed out")):
        res = LocalLLMPlanner.plan_with_fallback("A modern red metal desk lamp", config=cfg)
        assert res.used_llm is False
        assert res.runtime == "deterministic_fallback"
        assert "ReadTimeout" in (res.fallback_reason or "")
        assert res.spec.object_name == "desk_lamp"

    # 2. Invalid JSON -> clean fallback to PromptInterpreter
    with patch.object(LocalLLMPlanner, "_call_local_runtime", return_value="{bad json"):
        res2 = LocalLLMPlanner.plan_with_fallback("A wooden dining chair", config=cfg)
        assert res2.used_llm is False
        assert res2.spec.object_name == "dining_chair"

    # 3. Valid mocked local LLM JSON -> enriches specification
    valid_json = json.dumps({
        "object_name": "desk_lamp",
        "category": "furniture",
        "is_supported": True,
        "primary_material": "metal",
        "finish": "matte",
        "color": "black",
        "dimensions_cm": {"height": 42.0},
        "components": [{"name": "base", "primitive_hint": "cylinder", "material_hint": "metal"}],
        "relationships": ["stem_attached_to_base"],
        "shape_descriptors": ["articulated"],
        "orientation": "upright",
        "complexity": "high",
    })
    with patch.object(LocalLLMPlanner, "_call_local_runtime", return_value=valid_json):
        res3 = LocalLLMPlanner.plan_with_fallback("Create a modern black metal desk lamp", config=cfg)
        assert res3.used_llm is True
        assert res3.spec.object_name == "desk_lamp"
        assert res3.spec.dimensions.target_height == pytest.approx(0.42, abs=1e-4)
        assert "llm_extracted_components" in res3.spec.interpreted_features
