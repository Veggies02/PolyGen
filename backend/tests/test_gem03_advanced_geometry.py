"""
Comprehensive Unit & Regression Tests for PolyGen GEM-03 (Advanced Geometry & Realism).
"""

import io
import numpy as np
import pytest
import trimesh

from app.models.schemas import GenerationRequest
from app.providers.demo_provider import DemoProvider
from generation_engine import (
    AssemblyEngine,
    ComponentLibrary,
    ComponentSpec,
    DimensionsSpec,
    GeometryPlanner,
    ObjectSpecification,
    PrimitiveType,
    PromptInterpreter,
    QualityEvaluator,
    RelationshipSpec,
    TransformSpec,
)
from mesh_processing.uv_unwrapper import UVUnwrapper


# ---------------------------------------------------------------------------
# 1. New GEM-03 Geometry Primitives & Curved Surfaces
# ---------------------------------------------------------------------------

def test_beveled_box_and_rounded_enclosure_preserve_dimensions():
    beveled = ComponentLibrary.create_beveled_box(width=1.6, height=0.8, depth=1.2, bevel=0.08)
    assert np.allclose(beveled.extents, [1.6, 0.8, 1.2], atol=1e-4)
    assert beveled.is_watertight
    assert len(beveled.faces) > 12

    rounded = ComponentLibrary.create_rounded_enclosure(width=1.4, height=0.9, depth=0.5, corner_radius=0.15, corner_sections=6)
    assert np.allclose(rounded.extents, [1.4, 0.9, 0.5], atol=1e-2)
    assert np.all(np.isfinite(rounded.vertices))
    assert np.all(rounded.area_faces > 1e-12)


def test_hollow_truncated_cone_and_revolved_profile():
    shade = ComponentLibrary.create_hollow_truncated_cone(
        bottom_radius=0.5, top_radius=0.2, height=0.6, thickness=0.04, sections=32
    )
    assert len(shade.faces) > 64
    assert np.all(np.isfinite(shade.vertices))
    assert np.all(shade.area_faces > 1e-12)
    # Hollow open interior means centroid is near center while volume is less than solid frustum
    solid = ComponentLibrary.create_truncated_cone(bottom_radius=0.5, top_radius=0.2, height=0.6, sections=32)
    assert shade.volume < solid.volume

    lathe = ComponentLibrary.create_revolved_profile(
        profile_2d=[(0.4, 0.0), (0.45, 0.3), (0.35, 0.6)], sections=28
    )
    assert np.allclose(lathe.extents[1], 0.6, atol=1e-4)
    assert lathe.is_watertight


def test_swept_profile_and_cutout_panel():
    swept = ComponentLibrary.create_swept_profile(
        control_points=[(0.0, 0.0, 0.0), (0.2, 0.5, 0.0), (0.0, 1.0, 0.0)],
        profile_2d=[(-0.05, -0.05), (0.05, -0.05), (0.05, 0.05), (-0.05, 0.05)],
        tubular_sections=24,
    )
    assert len(swept.faces) > 40
    assert np.all(np.isfinite(swept.vertices))

    frame = ComponentLibrary.create_cutout_panel(
        width=1.0, height=1.0, thickness=0.08, cutout_width=0.5, cutout_height=0.5
    )
    assert np.allclose(frame.extents, [1.0, 1.0, 0.08], atol=1e-4)
    assert len(frame.faces) == 4 * 12  # 4 rectangular frame bars


# ---------------------------------------------------------------------------
# 2. Collision Detection & Attachment Validation
# ---------------------------------------------------------------------------

def test_collision_validator_detects_unintended_overlap_and_floating():
    # Two unrelated boxes overlapping heavily -> flagged as unintended collision
    b1 = ComponentSpec(name="part_a", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 1.0, "height": 1.0, "depth": 1.0}))
    b2 = ComponentSpec(name="part_b", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.9, "height": 0.9, "depth": 0.9}), transform=TransformSpec(position=(0.1, 0.0, 0.0)))
    spec_col = ObjectSpecification(object_name="bad", category="test", prompt="bad", components=[b1, b2], relationships=[])
    asm_col = AssemblyEngine.assemble(spec_col)
    assert asm_col.collision_report is not None
    assert asm_col.collision_report.passed is False
    assert len(asm_col.collision_report.unintended_collisions) == 1
    assert asm_col.collision_report.graph_connected_components == 2

    # Two related parts far apart -> flagged as floating attachment
    c1 = ComponentSpec(name="base", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.5, "height": 0.2, "depth": 0.5}))
    c2 = ComponentSpec(name="top", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.3, "height": 0.3, "depth": 0.3}), transform=TransformSpec(position=(0.0, 3.0, 0.0)))
    spec_flt = ObjectSpecification(
        object_name="float", category="test", prompt="float", components=[c1, c2],
        relationships=[RelationshipSpec(source="top", target="base", relation="attached_to")],
    )
    asm_flt = AssemblyEngine.assemble(spec_flt)
    assert len(asm_flt.collision_report.floating_attachments) == 1


# ---------------------------------------------------------------------------
# 3. Geometry Quality Metrics & Priority Objects
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "prompt",
    [
        "A sleek red metal desk lamp with round weighted base and conical lampshade",
        "A wooden dining chair with four legs and curved backrest",
        "A matte black DSLR camera with cylindrical zoom lens",
        "A portable cylindrical bluetooth speaker with driver rings",
        "A futuristic quadcopter drone with four rotor arms",
        "A glossy blue compact car with four wheels and rear spoiler",
        "A two-story suburban residential house with pitched roof and porch",
        "A classic wooden analog wall clock with hour and minute hands",
    ],
)
def test_priority_objects_pass_quality_and_collision_checks(prompt: str):
    spec = GeometryPlanner.plan(PromptInterpreter.interpret(prompt, poly_budget="high"))
    asm = AssemblyEngine.assemble(spec)
    assert asm.success is True
    assert asm.collision_report is not None
    assert asm.collision_report.passed is True
    assert len(asm.collision_report.unintended_collisions) == 0
    assert asm.quality_report is not None
    assert asm.quality_report.is_geometrically_valid is True
    assert asm.quality_report.degenerate_face_count == 0
    assert asm.quality_report.normal_consistency_ratio == 1.0
    assert asm.quality_report.visual_resemblance_status == "requires_visual_inspection"
    assert asm.quality_report.structural_score >= 0.85


# ---------------------------------------------------------------------------
# 4. PBR Preservation, Metallic-Roughness Map & Export Compatibility
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_glb_export_preserves_pbr_textures_and_metrics():
    assert UVUnwrapper.MAX_SAFE_FACES == 175_000
    demo = DemoProvider()
    req = GenerationRequest(
        prompt="A glossy blue compact car with four wheels and rear spoiler",
        style="realistic",
        poly_budget="high",
        provider="demo",
    )
    res = await demo.generate(req, "gem03_car_pbr")
    assert res["glb_bytes"][:4] == b"glTF"
    attrs = res["attributes"]
    assert attrs["geometry_quality_report"]["is_geometrically_valid"] is True
    assert attrs["collision_validation"]["passed"] is True
    assert "collision_validation_seconds" in attrs["timings"]
    assert "quality_analysis_seconds" in attrs["timings"]

    # Reload GLB and confirm embedded PBR textures survive
    loaded = trimesh.load(io.BytesIO(res["glb_bytes"]), file_type="glb", force="mesh")
    assert len(loaded.faces) > 1000
    assert hasattr(loaded.visual, "material")
    assert loaded.visual.material.baseColorTexture is not None
    assert loaded.visual.material.metallicRoughnessTexture is not None
