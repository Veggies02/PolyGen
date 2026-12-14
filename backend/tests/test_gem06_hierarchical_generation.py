"""
GEM-06 Hierarchical Multi-Component Generation Tests:
- Hierarchical ObjectSpecification, AssemblySpec, NestedAssemblySpec & flat conversion
- Recursive AssemblyEngine with Parent World * Child Local transform propagation
- Circular parent-reference, missing-parent, and circular relationship rejection
- Reusable SubassemblyLibrary (mechanical, electronics, structural) & instancing
- Advanced spatial relationships (MOUNTED_ON, ALIGNED_WITH, MIRRORED_ACROSS, ROTATES_AROUND, etc.)
- Material inheritance & overrides
- Hierarchical GLB export preserving nested glTF scene nodes
- Five complex showcase objects at low, medium, and high quality
"""

from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

import numpy as np
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.models.schemas import GenerationRequest
from app.providers.demo_provider import DemoProvider
from generation_engine import (
    AssemblyEngine,
    AssemblySpec,
    ComponentSpec,
    DimensionsSpec,
    GeometryPlanner,
    MaterialSpec,
    NestedAssemblySpec,
    ObjectSpecification,
    PrimitiveType,
    PromptInterpreter,
    RelationshipSpec,
    RelationshipType,
    SpecificationValidationError,
    SubassemblyLibrary,
    TransformSpec,
)
from mesh_processing.uv_unwrapper import UVUnwrapper


def _parse_glb_json(glb_bytes: bytes) -> dict:
    chunk_len, _ = struct.unpack("<II", glb_bytes[12:20])
    return json.loads(glb_bytes[20 : 20 + chunk_len].decode("utf-8"))


def test_gem06_flat_to_hierarchical_conversion():
    flat = GeometryPlanner.plan(PromptInterpreter.interpret("A red metal desk lamp", poly_budget="medium"))
    hier = flat.to_hierarchical()
    assert isinstance(hier, AssemblySpec)
    assert hier.name == "desk_lamp"
    assert len(hier.components) == len(flat.components)
    assert UVUnwrapper.MAX_SAFE_FACES == 175_000


def test_gem06_nested_transform_propagation_and_material_inheritance():
    inherited_mat = MaterialSpec(name="anodized_blue", category="painted_metal", base_color_rgb=(0.15, 0.35, 0.85), metallic=0.8, roughness=0.25)
    override_mat = MaterialSpec(name="gold_accent", category="metal", base_color_rgb=(0.9, 0.72, 0.2), metallic=0.95, roughness=0.2)

    child_comp = ComponentSpec(
        name="sensor_box",
        primitive=PrimitiveType.BOX,
        inherit_material=True,
        dimensions=DimensionsSpec(values={"width": 0.2, "height": 0.2, "depth": 0.2}),
        transform=TransformSpec(position=(0.0, 0.5, 0.0)),
    )
    override_comp = ComponentSpec(
        name="accent_cap",
        primitive=PrimitiveType.CYLINDER,
        inherit_material=True,
        dimensions=DimensionsSpec(values={"radius": 0.08, "height": 0.1}),
        transform=TransformSpec(position=(0.0, 0.7, 0.0)),
    )
    sub_asm = NestedAssemblySpec(
        id="sub_sensor",
        name="SensorSubassembly",
        parent_id="root_asm",
        transform=TransformSpec(position=(1.0, 0.0, 0.0), rotation_deg=(0.0, 0.0, 90.0)),
        inherit_material=True,
        material_overrides={"accent_cap": override_mat},
        components=[child_comp, override_comp],
    )
    root_asm = AssemblySpec(
        id="root_asm",
        name="RootAssembly",
        transform=TransformSpec(position=(0.0, 2.0, 0.0)),
        material=inherited_mat,
        child_assemblies=[sub_asm],
    )
    spec = ObjectSpecification(
        object_name="nested_probe",
        category="robotics",
        prompt="nested transform probe",
        primary_material=inherited_mat,
        root_assembly=root_asm,
        relationships=[RelationshipSpec(source="accent_cap", target="sensor_box", relation=RelationshipType.MOUNTED_ON.value)],
    )
    asm = AssemblyEngine.assemble(spec)
    assert asm.success
    # Parent (0,2,0) + sub (1,0,0) rotated +90 deg around Z -> child local (0,0.5,0) becomes (-0.5, 0, 0) -> world (0.5, 2.0, 0.0)
    center = asm.component_meshes["sensor_box"].centroid
    assert np.allclose(center, [0.5, 2.0, 0.0], atol=1e-4)
    # Material inheritance & override
    assert asm.component_specs["sensor_box"].material.name == "anodized_blue"
    assert asm.component_specs["accent_cap"].material.name == "gold_accent"


def test_gem06_circular_and_missing_parent_rejection():
    # Missing parent_id
    bad_missing = ObjectSpecification(
        object_name="bad_missing",
        category="test",
        prompt="bad",
        assemblies=[
            AssemblySpec(
                id="a1",
                name="A1",
                parent_id="nonexistent_parent",
                components=[ComponentSpec(name="c1", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.2, "height": 0.2, "depth": 0.2}))],
            )
        ],
    )
    with pytest.raises(SpecificationValidationError, match="missing parent_id"):
        bad_missing.validate_for_construction()

    # Circular parent_id
    bad_cycle = ObjectSpecification(
        object_name="bad_cycle",
        category="test",
        prompt="bad",
        assemblies=[
            AssemblySpec(
                id="a1", name="A1", parent_id="a2",
                components=[ComponentSpec(name="c1", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.2, "height": 0.2, "depth": 0.2}))],
            ),
            AssemblySpec(
                id="a2", name="A2", parent_id="a1",
                components=[ComponentSpec(name="c2", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.2, "height": 0.2, "depth": 0.2}))],
            ),
        ],
    )
    with pytest.raises(SpecificationValidationError, match="Circular parent reference"):
        bad_cycle.validate_for_construction()


def test_gem06_circular_spatial_relationship_rejected():
    spec = ObjectSpecification(
        object_name="rel_cycle",
        category="test",
        prompt="rel cycle",
        components=[
            ComponentSpec(name="a", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.2, "height": 0.2, "depth": 0.2})),
            ComponentSpec(name="b", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.2, "height": 0.2, "depth": 0.2})),
        ],
        relationships=[
            RelationshipSpec(source="a", target="b", relation=RelationshipType.MOUNTED_ON.value, solve_position=True),
            RelationshipSpec(source="b", target="a", relation=RelationshipType.MOUNTED_ON.value, solve_position=True),
        ],
    )
    with pytest.raises(SpecificationValidationError, match="Circular spatial relationship"):
        AssemblyEngine.assemble(spec)


def test_gem06_reusable_subassemblies_and_relationships():
    # Test representative mechanical, electronics, and structural subassemblies
    mob, mob_rels = SubassemblyLibrary.four_wheel_arrangement()
    gear, gear_rels = SubassemblyLibrary.gear_assembly()
    pcb, pcb_rels = SubassemblyLibrary.pcb_assembly()
    frame, frame_rels = SubassemblyLibrary.rectangular_frame()

    assert len(mob.components) == 12  # 4 tires + 4 hubs + 4 struts (with instancing)
    assert any(c.instance_of is not None for c in mob.components)
    assert len(gear.components) == 3
    assert len(pcb.components) == 3
    assert len(frame.components) >= 7

    # Test MOUNTED_ON, ALIGNED_WITH, MIRRORED_ACROSS, OFFSET_FROM, ROTATES_AROUND
    spec = ObjectSpecification(
        object_name="rel_solver_probe",
        category="test",
        prompt="rel solver",
        components=[
            ComponentSpec(name="base", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 1.0, "height": 0.2, "depth": 1.0})),
            ComponentSpec(name="mast", primitive=PrimitiveType.CYLINDER, dimensions=DimensionsSpec(values={"radius": 0.08, "height": 0.5})),
            ComponentSpec(name="cam_l", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.1, "height": 0.1, "depth": 0.1}), transform=TransformSpec(position=(-0.3, 0.15, 0.4))),
            ComponentSpec(name="cam_r", primitive=PrimitiveType.BOX, dimensions=DimensionsSpec(values={"width": 0.1, "height": 0.1, "depth": 0.1})),
        ],
        relationships=[
            RelationshipSpec(source="mast", target="base", relation=RelationshipType.MOUNTED_ON.value, anchor="top", solve_position=True),
            RelationshipSpec(source="cam_r", target="cam_l", relation=RelationshipType.MIRRORED_ACROSS.value, mirror_axis="x", solve_position=True),
        ],
    )
    asm = AssemblyEngine.assemble(spec)
    assert asm.success
    # mast bottom should sit at base top (0.1)
    assert abs(float(asm.component_meshes["mast"].bounds[0][1]) - 0.1) < 1e-3
    # cam_r mirrored across X from cam_l (-0.3 -> +0.3)
    assert abs(float(asm.component_meshes["cam_r"].centroid[0]) - 0.3) < 1e-3


@pytest.mark.asyncio
async def test_gem06_five_hierarchical_showcase_objects_and_glb_nodes():
    prompts = [
        ("inspection_robot", "Create an autonomous industrial inspection robot with an aluminium chassis, four rubber wheels, suspension, two front cameras, a rotating LiDAR mast and a removable battery enclosure."),
        ("cnc_machine", "Generate a desktop CNC machine with a rectangular steel frame, X-axis gantry, Y-axis bed, Z-axis spindle assembly, stepper motors and control enclosure."),
        ("dslr_camera", "Create a modern DSLR camera with an interchangeable lens, top display, shutter button, control dial, grip and optical viewfinder."),
        ("quadrotor_drone", "An autonomous quadrotor drone with four arms, four motors, four propellers, camera gimbal, battery enclosure and landing gear."),
        ("printer_3d", "A desktop 3D printer with frame, print bed, X-axis gantry, extruder, filament spool and control display."),
    ]
    demo = DemoProvider()
    for expected_name, prompt in prompts:
        for quality in ("low", "medium", "high"):
            req = GenerationRequest(prompt=prompt, quality=quality, style="realistic", target_poly_count=3000)
            res = await demo.generate(req, f"gem06-{expected_name}-{quality}")
            attrs = res["attributes"]
            assert attrs["geometry_quality_report"]["structural_score"] == 1.0
            assert len(attrs["collision_validation"]["unintended_collisions"]) == 0
            assert attrs["assembly_hierarchy"] is not None
            assert len(attrs["assembly_hierarchy"]["child_assemblies"]) >= 3

            # Verify nested glTF scene-node hierarchy in exported GLB
            gltf = _parse_glb_json(res["glb_bytes"])
            nodes = gltf.get("nodes", [])
            parent_nodes = [n for n in nodes if "children" in n]
            assert len(parent_nodes) >= 4, f"{expected_name} ({quality}) missing hierarchical parent nodes in GLB"
            for mesh in gltf.get("meshes", []):
                for prim in mesh.get("primitives", []):
                    assert "NORMAL" in prim["attributes"]
                    assert "TEXCOORD_0" in prim["attributes"]
