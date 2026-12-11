"""
Comprehensive Unit & Regression Tests for PolyGen GEM-01 Generation Engine.
"""

import asyncio
import math
import numpy as np
import pytest
import trimesh
from httpx import AsyncClient, ASGITransport

from app.main import app
from app.models.schemas import GenerationRequest
from app.providers.base import extract_glb_telemetry
from app.providers.demo_provider import DemoProvider
from app.providers.meshy_provider import MeshyProvider
from app.providers.tripo_provider import Tripo3DProvider
from app.services.job_manager import JobManager
from generation_engine import (
    AssemblyEngine,
    ComponentLibrary,
    ComponentSpec,
    DimensionsSpec,
    GeometryPlanner,
    ObjectSpecification,
    PipelineAdapter,
    PrimitiveType,
    PromptInterpreter,
    RelationshipSpec,
    SpecificationValidationError,
    TransformSpec,
    UnsupportedPromptError,
)
from mesh_processing.uv_unwrapper import UVUnwrapper


# ---------------------------------------------------------------------------
# 1. Regression Tests for Core Object Families
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "prompt,expected_name,min_components",
    [
        ("A modern red metal desk lamp with a circular base, articulated arm, and conical lampshade", "desk_lamp", 6),
        ("A wooden dining chair with four legs and a curved backrest", "dining_chair", 7),
        ("A portable cylindrical bluetooth speaker with driver rings", "bluetooth_speaker", 4),
        ("A compact DSLR camera with a cylindrical zoom lens", "dslr_camera", 5),
        ("A futuristic quadcopter surveillance drone with four rotor arms", "quadrotor_drone", 10),
        ("A two-story suburban residential house with pitched roof and front porch", "residential_house", 6),
        ("A stainless steel insulated water bottle with screw cap", "bottle", 4),
        ("A classic analog wall clock with wooden bezel and clock hands", "wall_clock", 5),
    ],
)
def test_supported_family_end_to_end_assembly(prompt: str, expected_name: str, min_components: int):
    spec = PromptInterpreter.interpret(prompt, style="realistic", poly_budget="medium", raise_on_unsupported=True)
    assert spec.is_supported is True
    assert spec.object_name == expected_name

    planned = GeometryPlanner.plan(spec)
    assert len(planned.components) >= min_components
    assert len(planned.relationships) >= 1

    assembly = AssemblyEngine.assemble(planned)
    assert assembly.success is True
    assert assembly.validation.is_valid is True
    assert assembly.validation.component_count == len(planned.components)
    assert assembly.validation.total_faces > 0
    assert assembly.validation.has_finite_coords is True
    assert assembly.validation.has_non_zero_extents is True


# ---------------------------------------------------------------------------
# 2. Reusable Component Library Primitives
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "comp",
    [
        ComponentSpec(name="p_box", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 1.0, "height": 0.5, "depth": 0.8})),
        ComponentSpec(name="p_cyl", primitive=PrimitiveType.CYLINDER, dimensions=DimensionsSpec(values={"radius": 0.4, "height": 1.0})),
        ComponentSpec(name="p_sph", primitive=PrimitiveType.SPHERE, dimensions=DimensionsSpec(values={"radius": 0.5})),
        ComponentSpec(name="p_cone", primitive=PrimitiveType.CONE, dimensions=DimensionsSpec(values={"radius": 0.5, "height": 1.0})),
        ComponentSpec(name="p_tcone", primitive=PrimitiveType.TRUNCATED_CONE, dimensions=DimensionsSpec(values={"bottom_radius": 0.6, "top_radius": 0.2, "height": 0.8})),
        ComponentSpec(name="p_torus", primitive=PrimitiveType.TORUS, dimensions=DimensionsSpec(values={"major_radius": 0.5, "minor_radius": 0.1})),
        ComponentSpec(name="p_caps", primitive=PrimitiveType.CAPSULE, dimensions=DimensionsSpec(values={"radius": 0.2, "height": 0.9})),
        ComponentSpec(name="p_tube", primitive=PrimitiveType.TUBE, dimensions=DimensionsSpec(values={"outer_radius": 0.5, "inner_radius": 0.35, "height": 0.7})),
        ComponentSpec(
            name="p_ctube",
            primitive=PrimitiveType.CURVED_TUBE,
            dimensions=DimensionsSpec(values={"radius": 0.05}),
            control_points=[(0.0, 0.0, 0.0), (0.3, 0.6, 0.0), (0.6, 1.0, 0.0)],
        ),
        ComponentSpec(
            name="p_ext",
            primitive=PrimitiveType.EXTRUDED_PROFILE,
            dimensions=DimensionsSpec(values={"depth": 0.6}),
            profile_2d=[(-0.5, 0.0), (0.5, 0.0), (0.0, 0.6)],
        ),
        ComponentSpec(name="p_panel", primitive=PrimitiveType.PANEL, dimensions=DimensionsSpec(values={"width": 1.0, "height": 0.8, "thickness": 0.05})),
        ComponentSpec(name="p_gear", primitive=PrimitiveType.GEAR, dimensions=DimensionsSpec(values={"outer_radius": 0.5, "inner_radius": 0.38, "thickness": 0.15})),
    ],
)
def test_component_library_all_primitives(comp: ComponentSpec):
    mesh = ComponentLibrary.build_component(comp, poly_budget="medium")
    assert isinstance(mesh, trimesh.Trimesh)
    assert len(mesh.vertices) > 0
    assert len(mesh.faces) > 0
    assert np.all(np.isfinite(mesh.vertices))
    assert float(np.max(mesh.extents)) > 0.0


# ---------------------------------------------------------------------------
# 3. Prompt Interpretation Edge Cases & Collision Avoidance
# ---------------------------------------------------------------------------

def test_unsupported_and_ambiguous_prompts():
    for bad_prompt in [
        "a realistic golden retriever dog",
        "a detailed human portrait face",
        "a red metal thing",
        "x",
    ]:
        spec = PromptInterpreter.interpret(bad_prompt, raise_on_unsupported=False)
        assert spec.is_supported is False
        assert len(spec.supported_families) >= 20
        with pytest.raises(UnsupportedPromptError):
            PromptInterpreter.interpret(bad_prompt, raise_on_unsupported=True)


def test_substring_collision_fixes():
    # Previously: "faceted" matched "face" -> helmet; "stone watchtower" matched "stone" -> crystal
    crystal_spec = PromptInterpreter.interpret("A glowing faceted quartz crystal cluster on a stone base")
    assert crystal_spec.object_name == "crystal_cluster"

    tower_spec = PromptInterpreter.interpret("A medieval stone watchtower with crenellated battlements")
    assert tower_spec.object_name == "observation_tower"

    headphones_spec = PromptInterpreter.interpret("Over-ear wireless headphones with padded earcups")
    assert headphones_spec.object_name == "headphones"


# ---------------------------------------------------------------------------
# 4. Specification, Dimension, Placement & Mesh Validation Error Handling
# ---------------------------------------------------------------------------

def test_invalid_dimensions_and_transforms():
    with pytest.raises(ValueError):
        DimensionsSpec(values={"radius": -1.0})
    with pytest.raises(ValueError):
        DimensionsSpec(values={"width": 0.0})
    with pytest.raises(ValueError):
        DimensionsSpec(values={"height": float("nan")})
    with pytest.raises(ValueError):
        TransformSpec(position=(0.0, float("inf"), 0.0))
    with pytest.raises(ValueError):
        TransformSpec(scale=(1.0, 0.0, 1.0))


def test_invalid_specifications_missing_and_duplicate_components():
    empty_spec = ObjectSpecification(object_name="desk_lamp", category="furniture", prompt="desk lamp", components=[])
    with pytest.raises(SpecificationValidationError):
        empty_spec.validate_for_construction()

    c1 = ComponentSpec(name="base", primitive=PrimitiveType.CYLINDER, dimensions=DimensionsSpec(values={"radius": 0.5, "height": 0.1}))
    dup_spec = ObjectSpecification(object_name="desk_lamp", category="furniture", prompt="desk lamp", components=[c1, c1])
    with pytest.raises(SpecificationValidationError):
        dup_spec.validate_for_construction()

    bad_rel = ObjectSpecification(
        object_name="desk_lamp",
        category="furniture",
        prompt="desk lamp",
        components=[c1],
        relationships=[RelationshipSpec(source="base", target="missing_part", relation="attached_to")],
    )
    with pytest.raises(SpecificationValidationError):
        bad_rel.validate_for_construction()


def test_assembly_validation_empty_and_nonfinite_mesh():
    empty = trimesh.Trimesh(vertices=np.zeros((0, 3)), faces=np.zeros((0, 3), dtype=np.int64))
    rep_empty = AssemblyEngine.validate_assembled_mesh(empty)
    assert rep_empty.is_valid is False
    assert any("empty" in e.lower() for e in rep_empty.errors)

    nan_mesh = trimesh.Trimesh(
        vertices=np.array([[0.0, 0.0, 0.0], [1.0, math.nan, 0.0], [0.0, 1.0, 0.0]]),
        faces=np.array([[0, 1, 2]]),
        process=False,
    )
    rep_nan = AssemblyEngine.validate_assembled_mesh(nan_mesh)
    assert rep_nan.is_valid is False
    assert rep_nan.has_finite_coords is False


def test_component_placement_and_bounds():
    spec = GeometryPlanner.plan(PromptInterpreter.interpret("A red metal desk lamp"))
    assembly = AssemblyEngine.assemble(spec)
    base_mesh = assembly.component_meshes["base"]
    shade_mesh = assembly.component_meshes["lampshade"]
    # Lampshade must sit significantly above the base (Y-up)
    assert shade_mesh.centroid[1] > base_mesh.centroid[1] + 0.8


# ---------------------------------------------------------------------------
# 5. Provider Failure Handling, Pipeline Integration & API Compatibility
# ---------------------------------------------------------------------------

def test_xatlas_safety_threshold_preserved():
    assert UVUnwrapper.MAX_SAFE_FACES == 175_000


@pytest.mark.asyncio
async def test_demo_provider_full_pipeline_and_unsupported_rejection():
    provider = DemoProvider()
    req = GenerationRequest(
        prompt="A sleek red metal desk lamp with a round base and conical lampshade",
        style="realistic",
        poly_budget="medium",
        provider="demo",
    )
    res = await provider.generate(req, "test_lamp_job")
    assert res["glb_bytes"][:4] == b"glTF"
    assert "v " in res["obj_str"]
    assert len(res["stl_bytes"]) > 84
    assert res["poly_count"] > 0
    assert res["attributes"]["is_procedural"] is True
    assert res["attributes"]["is_neural"] is False
    assert res["attributes"]["object_name"] == "desk_lamp"
    assert res["attributes"]["component_count"] >= 6

    bad_req = GenerationRequest(prompt="a realistic golden retriever dog", style="realistic", provider="demo")
    with pytest.raises(UnsupportedPromptError):
        await provider.generate(bad_req, "test_bad_job")


def test_provider_isolation_and_telemetry_helper():
    jm = JobManager()
    with pytest.raises(ValueError):
        jm.get_provider("nonexistent_provider")

    with pytest.raises(ValueError):
        extract_glb_telemetry(b"NOT_A_GLB")

    tripo = Tripo3DProvider()
    meshy = MeshyProvider()
    assert tripo.is_configured() is False
    assert meshy.is_configured() is False


@pytest.mark.asyncio
async def test_api_unconfigured_provider_does_not_fallback_to_demo():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.post(
            "/api/generate",
            json={"prompt": "A wooden dining chair", "provider": "tripo", "style": "realistic"},
        )
        assert res.status_code == 400
        assert "not configured" in res.json()["detail"].lower()


@pytest.mark.asyncio
async def test_api_unsupported_prompt_fails_honestly():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.post(
            "/api/generate",
            json={"prompt": "a realistic golden retriever dog", "provider": "demo", "style": "realistic"},
        )
        assert res.status_code == 200
        job_id = res.json()["id"]
        for _ in range(15):
            await asyncio.sleep(0.1)
            j = (await client.get(f"/api/generate/jobs/{job_id}")).json()
            if j["status"] == "failed":
                assert "unsupported" in (j.get("error") or "").lower()
                return
        pytest.fail("Expected unsupported prompt job to fail honestly instead of succeeding with random preset")
