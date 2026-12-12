"""
Comprehensive Unit & Variation Tests for PolyGen GEM-02 (Generation Quality & Intelligence).
"""

import numpy as np
import pytest
import trimesh

from app.models.schemas import GenerationRequest
from app.providers.demo_provider import DemoProvider
from generation_engine import (
    AssemblyEngine,
    ComponentSpec,
    DimensionConstraints,
    DimensionsSpec,
    GeometryPlanner,
    MaterialFinish,
    ObjectSpecification,
    PrimitiveType,
    PromptInterpreter,
    RelationshipSpec,
    RelationshipType,
    SpecificationValidationError,
    TransformSpec,
    UnsupportedPromptError,
)
from mesh_processing.uv_unwrapper import UVUnwrapper


# ---------------------------------------------------------------------------
# 1. Prompt Variations (8 families x 3 phrasings = 24 cases)
# ---------------------------------------------------------------------------

VARIATION_CASES = [
    # Desk lamp
    ("A modern desk lamp with a circular base and curved metallic stem", "desk_lamp"),
    ("Create a minimalist silver reading lamp with a round weighted bottom and curved neck", "desk_lamp"),
    ("An adjustable industrial table lamp with a metal base and lampshade", "desk_lamp"),
    # Dining chair
    ("A wooden dining chair with four legs and a curved backrest", "dining_chair"),
    ("A classic oak kitchen chair with armrests", "dining_chair"),
    ("A minimalist walnut dining chair with padded seat", "dining_chair"),
    # Bluetooth speaker
    ("A portable cylindrical bluetooth speaker with driver rings", "bluetooth_speaker"),
    ("A matte black wireless speaker for desktop audio", "bluetooth_speaker"),
    ("A compact smart speaker wrapped in dark fabric", "bluetooth_speaker"),
    # DSLR camera
    ("A compact DSLR camera with a cylindrical zoom lens", "dslr_camera"),
    ("A matte black digital camera with telephoto lens", "dslr_camera"),
    ("A professional mirrorless camera with silver dials", "dslr_camera"),
    # Quadrotor drone
    ("A futuristic quadcopter surveillance drone with four rotor arms", "quadrotor_drone"),
    ("A compact carbon camera drone with four propellers", "quadrotor_drone"),
    ("An autonomous quadrotor UAV with under-slung gimbal", "quadrotor_drone"),
    # Compact car
    ("A low-poly red sports car with four wheels and rear spoiler", "compact_car"),
    ("A glossy blue compact car with tinted glass cabin", "compact_car"),
    ("A sleek silver sedan automobile with four wheels", "compact_car"),
    # Residential house
    ("A two-story suburban house with pitched roof and front porch", "residential_house"),
    ("A cozy stone cottage with gable roof and chimney", "residential_house"),
    ("A small residential bungalow with front door and windows", "residential_house"),
    # Analog wall clock
    ("A classic analog wall clock with wooden bezel and clock hands", "wall_clock"),
    ("A minimalist round clock with matte black frame", "wall_clock"),
    ("A vintage walnut analog clock for living room wall", "wall_clock"),
]


@pytest.mark.parametrize("prompt,expected_object", VARIATION_CASES)
def test_prompt_variations_identify_and_assemble(prompt: str, expected_object: str):
    spec = PromptInterpreter.interpret(prompt, style="realistic", poly_budget="medium", raise_on_unsupported=True)
    assert spec.is_supported is True
    assert spec.object_name == expected_object
    assert spec.interpreted_features.get("matched_phrase")

    planned = GeometryPlanner.plan(spec)
    assembly = AssemblyEngine.assemble(planned)
    assert assembly.success is True
    assert assembly.validation.is_valid is True
    assert assembly.validation.total_faces > 0


# ---------------------------------------------------------------------------
# 2. Dimension Parsing, Unit Conversion & Validation
# ---------------------------------------------------------------------------

def test_dimension_parsing_and_scaling():
    spec = PromptInterpreter.interpret("A matte black desk lamp 30 cm tall")
    assert spec.dimensions.target_height == pytest.approx(0.30, abs=1e-4)
    planned = GeometryPlanner.plan(spec)
    assembly = AssemblyEngine.assemble(planned)
    assert assembly.combined_mesh.extents[1] == pytest.approx(0.30, abs=1e-3)

    spec_m = PromptInterpreter.interpret("A steel suspension bridge 2 metres long")
    assert spec_m.dimensions.target_depth == pytest.approx(2.0, abs=1e-4)

    spec_diam = PromptInterpreter.interpret("A ceramic coffee mug 15 cm diameter")
    assert spec_diam.dimensions.target_diameter == pytest.approx(0.15, abs=1e-4)
    planned_mug = GeometryPlanner.plan(spec_diam)
    asm_mug = AssemblyEngine.assemble(planned_mug)
    assert asm_mug.combined_mesh.extents[0] == pytest.approx(0.15, abs=1e-3)

    spec_ar = PromptInterpreter.interpret("A modern office desk with 3:1 aspect ratio and 10 cm wide")
    assert spec_ar.dimensions.aspect_ratio == (3.0, 1.0)
    assert spec_ar.dimensions.target_width == pytest.approx(0.10, abs=1e-4)


def test_invalid_and_conflicting_dimensions_rejected():
    with pytest.raises((SpecificationValidationError, ValueError)):
        PromptInterpreter.interpret("A wooden dining chair -10 cm tall")
    with pytest.raises((SpecificationValidationError, ValueError)):
        DimensionConstraints(target_height=0.001)  # below 5mm min
    with pytest.raises((SpecificationValidationError, ValueError)):
        DimensionConstraints(target_width=1000.0)  # above 500m max
    with pytest.raises((SpecificationValidationError, ValueError)):
        DimensionConstraints(target_diameter=0.5, target_width=2.0)  # conflicting diameter vs width


# ---------------------------------------------------------------------------
# 3. Material Intelligence & Finishes
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "prompt,expected_cat,expected_finish",
    [
        ("A brushed aluminium desk lamp", "brushed_aluminium", MaterialFinish.METALLIC),
        ("A stainless steel water bottle", "stainless_steel", MaterialFinish.DEFAULT),
        ("A glossy red painted metal compact car", "painted_metal", MaterialFinish.GLOSSY),
        ("A matte black plastic bluetooth speaker", "plastic", MaterialFinish.MATTE),
        ("A transparent glass water bottle", "glass", MaterialFinish.TRANSPARENT),
        ("A rough concrete observation tower", "concrete", MaterialFinish.ROUGH),
    ],
)
def test_material_and_finish_intelligence(prompt: str, expected_cat: str, expected_finish: MaterialFinish):
    spec = PromptInterpreter.interpret(prompt)
    assert spec.primary_material.category == expected_cat
    assert spec.primary_material.finish == expected_finish
    if expected_finish == MaterialFinish.TRANSPARENT:
        assert spec.primary_material.opacity < 0.5
    if expected_finish == MaterialFinish.MATTE:
        assert spec.primary_material.roughness >= 0.75
    if expected_finish == MaterialFinish.GLOSSY:
        assert spec.primary_material.roughness <= 0.16


# ---------------------------------------------------------------------------
# 4. Component Relationship Solver
# ---------------------------------------------------------------------------

def test_relationship_solver_positions_components_relatively():
    base = ComponentSpec(
        name="base",
        primitive=PrimitiveType.CYLINDER,
        dimensions=DimensionsSpec(values={"radius": 0.5, "height": 0.2}),
        transform=TransformSpec(position=(0.0, 0.1, 0.0)),
    )
    top_cap = ComponentSpec(
        name="cap",
        primitive=PrimitiveType.BOX,
        dimensions=DimensionsSpec(values={"width": 0.3, "height": 0.4, "depth": 0.3}),
        use_relative_placement=True,
    )
    inner_core = ComponentSpec(
        name="core",
        primitive=PrimitiveType.SPHERE,
        dimensions=DimensionsSpec(values={"radius": 0.1}),
        use_relative_placement=True,
    )
    spec = ObjectSpecification(
        object_name="test_stack",
        category="test",
        prompt="test",
        components=[base, top_cap, inner_core],
        relationships=[
            RelationshipSpec(
                source="cap",
                target="base",
                relation=RelationshipType.POSITIONED_ABOVE.value,
                clearance=0.05,
                solve_position=True,
            ),
            RelationshipSpec(
                source="core",
                target="cap",
                relation=RelationshipType.INSIDE.value,
                solve_position=True,
            ),
        ],
    )
    asm = AssemblyEngine.assemble(spec)
    assert asm.success is True
    base_max_y = asm.component_meshes["base"].bounds[1][1]
    cap_min_y = asm.component_meshes["cap"].bounds[0][1]
    assert cap_min_y == pytest.approx(base_max_y + 0.05, abs=1e-4)
    assert np.allclose(asm.component_meshes["core"].centroid, asm.component_meshes["cap"].centroid, atol=1e-4)


# ---------------------------------------------------------------------------
# 5. Complexity Levels Influence Geometry & Polygon Counts
# ---------------------------------------------------------------------------

def test_complexity_levels_affect_components_and_polygons():
    prompt = "A red metal desk lamp with round base and conical lampshade"
    counts = {}
    for lvl in ("low", "medium", "high"):
        spec = GeometryPlanner.plan(PromptInterpreter.interpret(prompt, poly_budget=lvl))
        asm = AssemblyEngine.assemble(spec)
        counts[lvl] = (len(spec.components), asm.validation.total_faces)

    assert counts["low"][0] < counts["medium"][0] < counts["high"][0]
    assert counts["low"][1] < counts["medium"][1] < counts["high"][1]


# ---------------------------------------------------------------------------
# 6. Granular 10-Stage Timings & Pipeline Compatibility
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_demo_provider_ten_stage_timings_and_xatlas_guard():
    assert UVUnwrapper.MAX_SAFE_FACES == 175_000
    provider = DemoProvider()
    req = GenerationRequest(
        prompt="A modern oak dining chair with four legs and curved backrest",
        style="realistic",
        poly_budget="high",
        provider="demo",
    )
    res = await provider.generate(req, "gem02_timing_test")
    timings = res["attributes"]["timings"]
    expected_keys = [
        "prompt_interpretation_seconds",
        "geometry_planning_seconds",
        "geometry_construction_seconds",
        "assembly_seconds",
        "pre_validation_seconds",
        "mesh_validation_seconds",
        "qem_processing_seconds",
        "uv_generation_seconds",
        "texturing_seconds",
        "export_seconds",
        "total_generation_seconds",
    ]
    for k in expected_keys:
        assert k in timings
        assert timings[k] >= 0.0
    assert res["glb_bytes"][:4] == b"glTF"
    assert res["attributes"]["is_textured"] is True
