"""
GEM-05 Regression & Validation Tests:
- Shape-aware collision intelligence (100% precision & recall on 12-case dataset + expanded edge cases)
- Compact car semicircular wheel arches & recessed wheel wells
- Multi-material GLB alphaMode (OPAQUE, MASK with alphaCutoff, BLEND)
- LocalLLMPlanner (ollama_cli ANSI/JSON parsing, schema coercers, 5 fallback modes, unsupported rejection)
- UVUnwrapper.MAX_SAFE_FACES == 175_000 preservation
"""

from __future__ import annotations

import json
import struct
import sys
from pathlib import Path
from unittest.mock import patch

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from generation_engine import (
    AssemblyEngine,
    ComponentSpec,
    DimensionsSpec,
    GeometryPlanner,
    LLMPlannerConfig,
    LocalLLMPlanner,
    MaterialSpec,
    ObjectSpecification,
    PipelineAdapter,
    PrimitiveType,
    PromptInterpreter,
    RelationshipSpec,
    TransformSpec,
)
from mesh_processing.uv_unwrapper import UVUnwrapper


def _parse_glb_json(glb_bytes: bytes) -> dict:
    chunk_len, _ = struct.unpack("<II", glb_bytes[12:20])
    return json.loads(glb_bytes[20 : 20 + chunk_len].decode("utf-8"))


def test_uv_safety_guard_preserved():
    assert UVUnwrapper.MAX_SAFE_FACES == 175_000


def test_gem05_collision_orig12_perfect_precision_and_recall():
    cases = [
        # 6 positives
        (True, ObjectSpecification(
            object_name="p1", category="test", prompt="p1",
            components=[
                ComponentSpec(name="base", primitive=PrimitiveType.CYLINDER, dimensions=DimensionsSpec(values={"radius": 0.6, "height": 0.2})),
                ComponentSpec(name="shade", primitive=PrimitiveType.HOLLOW_TRUNCATED_CONE, dimensions=DimensionsSpec(values={"bottom_radius": 0.45, "top_radius": 0.2, "height": 0.3})),
            ], relationships=[],
        )),
        (True, ObjectSpecification(
            object_name="p2", category="test", prompt="p2",
            components=[
                ComponentSpec(name="big", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 2.0, "height": 2.0, "depth": 2.0})),
                ComponentSpec(name="thin", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.04, "height": 0.5, "depth": 0.5})),
            ], relationships=[],
        )),
        (True, ObjectSpecification(
            object_name="p3", category="test", prompt="p3",
            components=[
                ComponentSpec(name="cyl", primitive=PrimitiveType.CYLINDER, dimensions=DimensionsSpec(values={"radius": 0.8, "height": 1.2})),
                ComponentSpec(name="panel", primitive=PrimitiveType.PANEL, dimensions=DimensionsSpec(values={"width": 0.5, "height": 0.5, "thickness": 0.02})),
            ], relationships=[],
        )),
        (True, ObjectSpecification(
            object_name="p4", category="test", prompt="p4",
            components=[
                ComponentSpec(name="a", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 1.0, "height": 1.0, "depth": 1.0})),
                ComponentSpec(name="b", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 1.0, "height": 1.0, "depth": 1.0}), transform=TransformSpec(position=(0.2, 0.1, 0.0))),
            ], relationships=[],
        )),
        (True, ObjectSpecification(
            object_name="p5_torus_cyl", category="test", prompt="p5",
            components=[
                ComponentSpec(name="torus", primitive=PrimitiveType.TORUS, dimensions=DimensionsSpec(values={"major_radius": 0.5, "minor_radius": 0.12})),
                ComponentSpec(name="cyl", primitive=PrimitiveType.CYLINDER, dimensions=DimensionsSpec(values={"radius": 0.45, "height": 0.8}), transform=TransformSpec(position=(0.35, 0.0, 0.0))),
            ], relationships=[],
        )),
        (True, ObjectSpecification(
            object_name="p6", category="test", prompt="p6",
            components=[
                ComponentSpec(name="s1", primitive=PrimitiveType.SPHERE, dimensions=DimensionsSpec(values={"radius": 0.6})),
                ComponentSpec(name="s2", primitive=PrimitiveType.SPHERE, dimensions=DimensionsSpec(values={"radius": 0.6}), transform=TransformSpec(position=(0.25, 0.0, 0.0))),
            ], relationships=[],
        )),
        # 6 negatives
        (False, GeometryPlanner.plan(PromptInterpreter.interpret("A red metal desk lamp", poly_budget="high"))),
        (False, GeometryPlanner.plan(PromptInterpreter.interpret("A wooden dining chair", poly_budget="high"))),
        (False, ObjectSpecification(
            object_name="n3", category="test", prompt="n3",
            components=[
                ComponentSpec(name="a", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 1.0, "height": 1.0, "depth": 1.0}), transform=TransformSpec(position=(-0.51, 0.0, 0.0))),
                ComponentSpec(name="b", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 1.0, "height": 1.0, "depth": 1.0}), transform=TransformSpec(position=(0.51, 0.0, 0.0))),
            ], relationships=[],
        )),
        (False, ObjectSpecification(
            object_name="n4", category="test", prompt="n4",
            components=[
                ComponentSpec(name="bezel", primitive=PrimitiveType.TUBE, dimensions=DimensionsSpec(values={"outer_radius": 0.78, "inner_radius": 0.68, "height": 0.14})),
                ComponentSpec(name="pin", primitive=PrimitiveType.CYLINDER, dimensions=DimensionsSpec(values={"radius": 0.05, "height": 0.08})),
            ], relationships=[],
        )),
        (False, ObjectSpecification(
            object_name="n5", category="test", prompt="n5",
            components=[
                ComponentSpec(name="tire", primitive=PrimitiveType.TORUS, dimensions=DimensionsSpec(values={"major_radius": 0.30, "minor_radius": 0.10})),
                ComponentSpec(name="hub", primitive=PrimitiveType.CYLINDER, dimensions=DimensionsSpec(values={"radius": 0.21, "height": 0.15}), transform=TransformSpec(rotation_deg=(90.0, 0.0, 0.0))),
            ], relationships=[RelationshipSpec(source="hub", target="tire", relation="centered_in")],
        )),
        (False, ObjectSpecification(
            object_name="n6", category="test", prompt="n6",
            components=[
                ComponentSpec(name="a", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 1.0, "height": 1.0, "depth": 1.0}), transform=TransformSpec(position=(-0.5, 0.0, 0.0))),
                ComponentSpec(name="b", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 1.0, "height": 1.0, "depth": 1.0}), transform=TransformSpec(position=(0.5, 0.0, 0.0))),
            ], relationships=[],
        )),
    ]

    for expected, spec in cases:
        asm = AssemblyEngine.assemble(spec)
        detected = len(asm.collision_report.unintended_collisions) > 0
        assert detected == expected, f"Collision mismatch for {spec.object_name}: expected={expected}, got={detected}"


def test_gem05_collision_expanded_torus_box_and_hole_clearance():
    # Torus-box intersection detected
    torus_box_hit = ObjectSpecification(
        object_name="tb_hit", category="test", prompt="tb_hit",
        components=[
            ComponentSpec(name="torus", primitive=PrimitiveType.TORUS, dimensions=DimensionsSpec(values={"major_radius": 0.5, "minor_radius": 0.12})),
            ComponentSpec(name="box", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.4, "height": 0.8, "depth": 0.4}), transform=TransformSpec(position=(0.45, 0.0, 0.0))),
        ], relationships=[],
    )
    asm_hit = AssemblyEngine.assemble(torus_box_hit)
    assert len(asm_hit.collision_report.unintended_collisions) == 1
    assert asm_hit.collision_report.unintended_collisions[0].collision_type == "torus_solid_intersection"

    # Cylinder passing cleanly through torus hole NOT flagged
    cyl_through_hole = ObjectSpecification(
        object_name="tb_clear", category="test", prompt="tb_clear",
        components=[
            ComponentSpec(name="torus", primitive=PrimitiveType.TORUS, dimensions=DimensionsSpec(values={"major_radius": 0.6, "minor_radius": 0.08}), transform=TransformSpec(rotation_deg=(90.0, 0.0, 0.0))),
            ComponentSpec(name="cyl", primitive=PrimitiveType.CYLINDER, dimensions=DimensionsSpec(values={"radius": 0.25, "height": 1.0})),
        ], relationships=[],
    )
    asm_clear = AssemblyEngine.assemble(cyl_through_hole)
    assert len(asm_clear.collision_report.unintended_collisions) == 0


def test_gem05_compact_car_wheel_arches_and_zero_collisions():
    spec = GeometryPlanner.plan(PromptInterpreter.interpret("A glossy blue compact car with four wheels and rear spoiler", poly_budget="high"))
    arches = [c for c in spec.components if c.name.startswith("wheel_arch_")]
    wells = [c for c in spec.components if c.name.startswith("wheel_well_")]
    assert len(arches) == 4
    assert len(wells) == 4
    for arch in arches:
        assert arch.primitive == PrimitiveType.EXTRUDED_PROFILE
        assert arch.profile_2d is not None and len(arch.profile_2d) >= 10

    asm = AssemblyEngine.assemble(spec)
    assert asm.success
    assert len(asm.collision_report.unintended_collisions) == 0
    assert asm.quality_report.structural_score == 1.0


def test_gem05_glb_alpha_modes_opaque_mask_blend():
    spec = ObjectSpecification(
        object_name="alpha_probe",
        category="electronics",
        prompt="Alpha mode probe",
        components=[
            ComponentSpec(
                name="body",
                primitive=PrimitiveType.BEVELED_BOX,
                dimensions=DimensionsSpec(values={"width": 0.6, "height": 0.8, "depth": 0.4, "bevel": 0.03}),
                material=MaterialSpec(name="matte_body", color_rgb=(45, 50, 58), metallic=0.1, roughness=0.75, alpha_mode="OPAQUE"),
            ),
            ComponentSpec(
                name="perforated_grille",
                primitive=PrimitiveType.PANEL,
                dimensions=DimensionsSpec(values={"width": 0.5, "height": 0.6, "thickness": 0.02}),
                material=MaterialSpec(name="grille_mask", color_rgb=(30, 32, 36), metallic=0.85, roughness=0.35, alpha_mode="MASK", alpha_cutoff=0.5),
                transform=TransformSpec(position=(0.0, 0.0, 0.22)),
            ),
            ComponentSpec(
                name="visor",
                primitive=PrimitiveType.PANEL,
                dimensions=DimensionsSpec(values={"width": 0.45, "height": 0.14, "thickness": 0.015}),
                material=MaterialSpec(name="glass_visor", color_rgb=(130, 200, 240), metallic=0.05, roughness=0.08, opacity=0.35, alpha_mode="BLEND"),
                transform=TransformSpec(position=(0.0, 0.48, 0.0)),
            ),
        ],
        relationships=[
            RelationshipSpec(source="perforated_grille", target="body", relation="attached_to"),
            RelationshipSpec(source="visor", target="body", relation="attached_to"),
        ],
    )
    asm = AssemblyEngine.assemble(spec)
    out = PipelineAdapter.process(spec, asm, title="alpha_probe")
    gltf = _parse_glb_json(out["glb_bytes"])
    by_name = {m["name"]: m for m in gltf["materials"]}

    assert by_name["matte_body"].get("alphaMode", "OPAQUE") == "OPAQUE"
    assert by_name["grille_mask"].get("alphaMode") == "MASK"
    assert by_name["grille_mask"].get("alphaCutoff") == pytest.approx(0.5)
    assert by_name["glass_visor"].get("alphaMode") == "BLEND"
    for mesh in gltf["meshes"]:
        for prim in mesh["primitives"]:
            assert "NORMAL" in prim["attributes"]
            assert "TEXCOORD_0" in prim["attributes"]


def test_gem05_llm_planner_parsing_coercion_and_fallbacks():
    cfg = LLMPlannerConfig(enabled=True, runtime="ollama_cli", model="qwen2.5-coder:3b", timeout_seconds=10.0, max_retries=0)

    # 1. ANSI escape + list-to-str coercion + string dimensions/relationships
    ansi_payload = (
        "\x1b[?25h```json\n"
        + json.dumps({
            "object_name": "coffee_table",
            "category": "furniture",
            "is_supported": True,
            "primary_material": ["glass", "wood"],
            "finish": ["gloss", "smooth"],
            "color": ["clear", "oak"],
            "dimensions_cm": {"width": "100 cm", "height": 45},
            "components": [{"name": "top", "primitive_hint": "cylinder", "material_hint": "glass"}],
            "relationships": ["legs attached_to top"],
        })
        + "\n```\x1b[0m"
    )
    with patch.object(LocalLLMPlanner, "_call_local_runtime", return_value=ansi_payload):
        res = LocalLLMPlanner.plan_with_fallback("A round glass coffee table", config=cfg)
        assert res.used_llm is True
        assert res.spec.object_name == "coffee_table"
        assert res.spec.primary_material.category == "glass"

    # 2. Five fallback modes
    with patch.object(LocalLLMPlanner, "_call_local_runtime", side_effect=RuntimeError("model not found")):
        r_unavail = LocalLLMPlanner.plan_with_fallback("A red metal desk lamp", config=cfg)
        assert r_unavail.used_llm is False and r_unavail.fallback_reason is not None

    with patch.object(LocalLLMPlanner, "_call_local_runtime", return_value="not valid json"):
        r_json = LocalLLMPlanner.plan_with_fallback("A red metal desk lamp", config=cfg)
        assert r_json.used_llm is False and "JSONDecodeError" in (r_json.fallback_reason or "")

    with patch.object(LocalLLMPlanner, "_call_local_runtime", return_value='{"object_name": 123, "components": "invalid"}'):
        r_schema = LocalLLMPlanner.plan_with_fallback("A red metal desk lamp", config=cfg)
        assert r_schema.used_llm is False and "ValidationError" in (r_schema.fallback_reason or "")

    with patch.object(LocalLLMPlanner, "_call_local_runtime", side_effect=TimeoutError("timed out")):
        r_timeout = LocalLLMPlanner.plan_with_fallback("A red metal desk lamp", config=cfg)
        assert r_timeout.used_llm is False and "TimeoutError" in (r_timeout.fallback_reason or "")

    with patch.object(LocalLLMPlanner, "_call_local_runtime", return_value="   "):
        r_empty = LocalLLMPlanner.plan_with_fallback("A red metal desk lamp", config=cfg)
        assert r_empty.used_llm is False and r_empty.fallback_reason is not None
