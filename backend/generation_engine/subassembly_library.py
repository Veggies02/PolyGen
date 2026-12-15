"""
Reusable Procedural Subassembly Library for PolyGen GEM-06.
Provides parameterized, composable AssemblySpec builders across mechanical,
electronics, and structural categories, each returning multi-component
assemblies with valid transforms, material overrides, and relationships.
"""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

from .spec_schema import (
    AssemblySpec,
    ComponentSpec,
    DimensionsSpec,
    MaterialFinish,
    MaterialSpec,
    PrimitiveType,
    RelationshipSpec,
    RelationshipType,
    TransformSpec,
)


def _metal(name: str, rgb: Tuple[float, float, float] = (0.72, 0.75, 0.78), metallic: float = 0.88, roughness: float = 0.28) -> MaterialSpec:
    return MaterialSpec(name=name, category="brushed_aluminium", finish=MaterialFinish.METALLIC, base_color_rgb=rgb, metallic=metallic, roughness=roughness)


def _rubber(name: str) -> MaterialSpec:
    return MaterialSpec(name=name, category="rubber", finish=MaterialFinish.MATTE, base_color_rgb=(0.10, 0.11, 0.12), metallic=0.02, roughness=0.88)


def _plastic(name: str, rgb: Tuple[float, float, float] = (0.16, 0.18, 0.20)) -> MaterialSpec:
    return MaterialSpec(name=name, category="plastic", finish=MaterialFinish.MATTE, base_color_rgb=rgb, metallic=0.05, roughness=0.58)


def _glass(name: str, rgb: Tuple[float, float, float] = (0.45, 0.75, 0.92), opacity: float = 0.42) -> MaterialSpec:
    return MaterialSpec(name=name, category="glass", finish=MaterialFinish.TRANSPARENT, base_color_rgb=rgb, metallic=0.05, roughness=0.08, opacity=opacity, alpha_mode="BLEND")


class SubassemblyLibrary:
    """Factory of reusable procedural AssemblySpec templates."""

    # ------------------------------------------------------------------
    # Mechanical Assemblies
    # ------------------------------------------------------------------
    @classmethod
    def four_wheel_arrangement(
        cls,
        assembly_id: str = "mobility_assembly",
        name: str = "MobilityAssembly",
        track_width: float = 1.50,
        wheelbase: float = 1.90,
        wheel_radius: float = 0.26,
        tire_thickness: float = 0.09,
        transform: Optional[TransformSpec] = None,
        material_overrides: Optional[Dict[str, MaterialSpec]] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        half_x = track_width * 0.5
        half_z = wheelbase * 0.5
        tire_mat = _rubber(f"{assembly_id}_tire")
        hub_mat = _metal(f"{assembly_id}_hub", (0.78, 0.80, 0.84))
        strut_mat = _metal(f"{assembly_id}_strut", (0.35, 0.38, 0.42))

        comps: List[ComponentSpec] = []
        rels: List[RelationshipSpec] = []
        positions = [
            ("front_left", -half_x, half_z),
            ("front_right", half_x, half_z),
            ("rear_left", -half_x, -half_z),
            ("rear_right", half_x, -half_z),
        ]
        tire_template = f"{assembly_id}_tire_template"
        hub_template = f"{assembly_id}_hub_template"
        strut_template = f"{assembly_id}_strut_template"

        for idx, (tag, wx, wz) in enumerate(positions):
            t_name = f"{assembly_id}_{tag}_tire"
            h_name = f"{assembly_id}_{tag}_hub"
            s_name = f"{assembly_id}_{tag}_strut"
            comps.append(
                ComponentSpec(
                    id=t_name,
                    name=t_name,
                    primitive=PrimitiveType.TORUS,
                    material=tire_mat,
                    dimensions=DimensionsSpec(values={"major_radius": wheel_radius, "minor_radius": tire_thickness}),
                    transform=TransformSpec(position=(wx, wheel_radius + tire_thickness * 0.5, wz), rotation_deg=(0.0, 90.0, 0.0)),
                    instance_of=tire_template if idx > 0 else None,
                    metadata={"role": "wheel_tire", "corner": tag},
                )
            )
            comps.append(
                ComponentSpec(
                    id=h_name,
                    name=h_name,
                    primitive=PrimitiveType.CYLINDER,
                    material=hub_mat,
                    dimensions=DimensionsSpec(values={"radius": wheel_radius * 0.72, "height": tire_thickness * 1.4}),
                    transform=TransformSpec(position=(wx, wheel_radius + tire_thickness * 0.5, wz), rotation_deg=(0.0, 0.0, 90.0)),
                    instance_of=hub_template if idx > 0 else None,
                    metadata={"role": "wheel_hub", "corner": tag},
                )
            )
            sx = wx * 0.72
            comps.append(
                ComponentSpec(
                    id=s_name,
                    name=s_name,
                    primitive=PrimitiveType.CYLINDER,
                    material=strut_mat,
                    dimensions=DimensionsSpec(values={"radius": 0.04, "height": 0.28}),
                    transform=TransformSpec(position=(sx, wheel_radius + tire_thickness + 0.10, wz)),
                    instance_of=strut_template if idx > 0 else None,
                    metadata={"role": "suspension_strut", "corner": tag},
                )
            )
            if idx == 0:
                tire_template = t_name
                hub_template = h_name
                strut_template = s_name
            rels.extend([
                RelationshipSpec(source=h_name, target=t_name, relation=RelationshipType.CONCENTRIC_WITH.value),
                RelationshipSpec(source=s_name, target=h_name, relation=RelationshipType.MOUNTED_ON.value),
            ])

        asm = AssemblySpec(
            id=assembly_id,
            name=name,
            parent_id=parent_id,
            transform=transform or TransformSpec(),
            material_overrides=material_overrides or {},
            components=comps,
            metadata={"subassembly_type": "four_wheel_arrangement", "track_width": track_width, "wheelbase": wheelbase},
        )
        return asm, rels

    @classmethod
    def two_wheel_arrangement(
        cls,
        assembly_id: str = "two_wheel_assembly",
        name: str = "TwoWheelAssembly",
        wheelbase: float = 1.40,
        wheel_radius: float = 0.30,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        half_z = wheelbase * 0.5
        tire_mat = _rubber(f"{assembly_id}_tire")
        hub_mat = _metal(f"{assembly_id}_hub")
        comps: List[ComponentSpec] = []
        rels: List[RelationshipSpec] = []
        for idx, (tag, wz) in enumerate([("front", half_z), ("rear", -half_z)]):
            t_name = f"{assembly_id}_{tag}_tire"
            h_name = f"{assembly_id}_{tag}_hub"
            comps.extend([
                ComponentSpec(
                    name=t_name,
                    primitive=PrimitiveType.TORUS,
                    material=tire_mat,
                    dimensions=DimensionsSpec(values={"major_radius": wheel_radius, "minor_radius": 0.08}),
                    transform=TransformSpec(position=(0.0, wheel_radius + 0.04, wz), rotation_deg=(0.0, 90.0, 0.0)),
                    instance_of=f"{assembly_id}_front_tire" if idx > 0 else None,
                ),
                ComponentSpec(
                    name=h_name,
                    primitive=PrimitiveType.CYLINDER,
                    material=hub_mat,
                    dimensions=DimensionsSpec(values={"radius": wheel_radius * 0.7, "height": 0.11}),
                    transform=TransformSpec(position=(0.0, wheel_radius + 0.04, wz), rotation_deg=(0.0, 0.0, 90.0)),
                    instance_of=f"{assembly_id}_front_hub" if idx > 0 else None,
                ),
            ])
            rels.append(RelationshipSpec(source=h_name, target=t_name, relation=RelationshipType.CONCENTRIC_WITH.value))
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "two_wheel_arrangement"}), rels

    @classmethod
    def gear_assembly(
        cls,
        assembly_id: str = "gear_assembly",
        name: str = "GearAssembly",
        outer_radius: float = 0.25,
        thickness: float = 0.06,
        teeth: int = 12,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        steel = _metal(f"{assembly_id}_steel", (0.65, 0.68, 0.72))
        g_name = f"{assembly_id}_gear"
        s_name = f"{assembly_id}_shaft"
        c_name = f"{assembly_id}_collar"
        comps = [
            ComponentSpec(name=g_name, primitive=PrimitiveType.GEAR, material=steel, dimensions=DimensionsSpec(values={"outer_radius": outer_radius, "inner_radius": outer_radius * 0.78, "thickness": thickness, "teeth": float(teeth)})),
            ComponentSpec(name=s_name, primitive=PrimitiveType.CYLINDER, material=steel, dimensions=DimensionsSpec(values={"radius": outer_radius * 0.25, "height": thickness * 3.0}), transform=TransformSpec(rotation_deg=(90.0, 0.0, 0.0))),
            ComponentSpec(name=c_name, primitive=PrimitiveType.TUBE, material=_metal(f"{assembly_id}_brass", (0.82, 0.68, 0.30)), dimensions=DimensionsSpec(values={"outer_radius": outer_radius * 0.40, "inner_radius": outer_radius * 0.26, "height": thickness * 1.4}), transform=TransformSpec(rotation_deg=(90.0, 0.0, 0.0))),
        ]
        rels = [
            RelationshipSpec(source=s_name, target=g_name, relation=RelationshipType.INSERTED_INTO.value),
            RelationshipSpec(source=c_name, target=s_name, relation=RelationshipType.CONCENTRIC_WITH.value),
        ]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "gear_assembly"}), rels

    @classmethod
    def shaft_and_bearing_assembly(
        cls,
        assembly_id: str = "shaft_bearing",
        name: str = "ShaftAndBearingAssembly",
        shaft_radius: float = 0.05,
        shaft_length: float = 0.50,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        steel = _metal(f"{assembly_id}_steel")
        sh = f"{assembly_id}_shaft"
        br = f"{assembly_id}_bearing_ring"
        comps = [
            ComponentSpec(name=sh, primitive=PrimitiveType.CYLINDER, material=steel, dimensions=DimensionsSpec(values={"radius": shaft_radius, "height": shaft_length})),
            ComponentSpec(name=br, primitive=PrimitiveType.TUBE, material=_metal(f"{assembly_id}_race", (0.50, 0.52, 0.56)), dimensions=DimensionsSpec(values={"outer_radius": shaft_radius * 2.2, "inner_radius": shaft_radius * 1.1, "height": shaft_length * 0.24})),
        ]
        rels = [RelationshipSpec(source=br, target=sh, relation=RelationshipType.CONCENTRIC_WITH.value)]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "shaft_and_bearing_assembly"}), rels

    @classmethod
    def hinge_assembly(
        cls,
        assembly_id: str = "hinge_assembly",
        name: str = "HingeAssembly",
        width: float = 0.16,
        height: float = 0.12,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        steel = _metal(f"{assembly_id}_steel")
        la = f"{assembly_id}_leaf_a"
        lb = f"{assembly_id}_leaf_b"
        pin = f"{assembly_id}_pin"
        comps = [
            ComponentSpec(name=la, primitive=PrimitiveType.BOX, material=steel, dimensions=DimensionsSpec(values={"width": width * 0.45, "height": height, "depth": 0.015}), transform=TransformSpec(position=(-width * 0.28, 0.0, 0.0))),
            ComponentSpec(name=lb, primitive=PrimitiveType.BOX, material=steel, dimensions=DimensionsSpec(values={"width": width * 0.45, "height": height, "depth": 0.015}), transform=TransformSpec(position=(width * 0.28, 0.0, 0.0))),
            ComponentSpec(name=pin, primitive=PrimitiveType.CYLINDER, material=steel, dimensions=DimensionsSpec(values={"radius": 0.014, "height": height * 1.15})),
        ]
        rels = [
            RelationshipSpec(source=la, target=pin, relation=RelationshipType.ROTATES_AROUND.value),
            RelationshipSpec(source=lb, target=pin, relation=RelationshipType.ROTATES_AROUND.value),
        ]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "hinge_assembly"}), rels

    @classmethod
    def bracket_assembly(
        cls,
        assembly_id: str = "bracket_assembly",
        name: str = "BracketAssembly",
        size: float = 0.20,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        alu = _metal(f"{assembly_id}_alu")
        base = f"{assembly_id}_base_plate"
        wall = f"{assembly_id}_vertical_flange"
        comps = [
            ComponentSpec(name=base, primitive=PrimitiveType.BOX, material=alu, dimensions=DimensionsSpec(values={"width": size, "height": 0.025, "depth": size})),
            ComponentSpec(name=wall, primitive=PrimitiveType.BOX, material=alu, dimensions=DimensionsSpec(values={"width": size, "height": size * 0.85, "depth": 0.025}), transform=TransformSpec(position=(0.0, size * 0.425, -size * 0.43))),
        ]
        rels = [RelationshipSpec(source=wall, target=base, relation=RelationshipType.FIXED_TO.value)]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "bracket_assembly"}), rels

    @classmethod
    def fastener_assembly(
        cls,
        assembly_id: str = "fastener_assembly",
        name: str = "FastenerAssembly",
        radius: float = 0.025,
        length: float = 0.12,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        steel = _metal(f"{assembly_id}_steel")
        hd = f"{assembly_id}_head"
        ws = f"{assembly_id}_washer"
        sh = f"{assembly_id}_shank"
        comps = [
            ComponentSpec(name=hd, primitive=PrimitiveType.CYLINDER, material=steel, dimensions=DimensionsSpec(values={"radius": radius * 1.8, "height": radius * 1.1}), transform=TransformSpec(position=(0.0, length * 0.5, 0.0))),
            ComponentSpec(name=ws, primitive=PrimitiveType.TUBE, material=steel, dimensions=DimensionsSpec(values={"outer_radius": radius * 2.2, "inner_radius": radius * 1.05, "height": radius * 0.3}), transform=TransformSpec(position=(0.0, length * 0.42, 0.0))),
            ComponentSpec(name=sh, primitive=PrimitiveType.CYLINDER, material=steel, dimensions=DimensionsSpec(values={"radius": radius, "height": length})),
        ]
        rels = [
            RelationshipSpec(source=hd, target=sh, relation=RelationshipType.FIXED_TO.value),
            RelationshipSpec(source=ws, target=sh, relation=RelationshipType.CONCENTRIC_WITH.value),
        ]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "fastener_assembly"}), rels

    @classmethod
    def linear_actuator_assembly(
        cls,
        assembly_id: str = "linear_actuator",
        name: str = "LinearActuatorAssembly",
        length: float = 1.20,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        alu = _metal(f"{assembly_id}_rail")
        dark = _plastic(f"{assembly_id}_carriage", (0.20, 0.22, 0.26))
        rail = f"{assembly_id}_guide_rail"
        motor = f"{assembly_id}_stepper_motor"
        car = f"{assembly_id}_carriage"
        comps = [
            ComponentSpec(name=rail, primitive=PrimitiveType.BEVELED_BOX, material=alu, dimensions=DimensionsSpec(values={"width": length, "height": 0.09, "depth": 0.11, "bevel": 0.01})),
            ComponentSpec(name=motor, primitive=PrimitiveType.BOX, material=dark, dimensions=DimensionsSpec(values={"width": 0.14, "height": 0.14, "depth": 0.14}), transform=TransformSpec(position=(-length * 0.5 - 0.07, 0.0, 0.0))),
            ComponentSpec(name=car, primitive=PrimitiveType.BEVELED_BOX, material=_metal(f"{assembly_id}_car", (0.28, 0.42, 0.65)), dimensions=DimensionsSpec(values={"width": 0.20, "height": 0.13, "depth": 0.16, "bevel": 0.015}), transform=TransformSpec(position=(0.0, 0.06, 0.0))),
        ]
        rels = [
            RelationshipSpec(source=motor, target=rail, relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source=car, target=rail, relation=RelationshipType.SLIDES_ALONG.value),
        ]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "linear_actuator_assembly"}), rels

    # ------------------------------------------------------------------
    # Electronics Assemblies
    # ------------------------------------------------------------------
    @classmethod
    def pcb_assembly(
        cls,
        assembly_id: str = "pcb_assembly",
        name: str = "PCBAssembly",
        width: float = 0.24,
        depth: float = 0.18,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        board_mat = _plastic(f"{assembly_id}_fr4", (0.10, 0.42, 0.20))
        chip_mat = _plastic(f"{assembly_id}_ic", (0.10, 0.10, 0.12))
        brd = f"{assembly_id}_board"
        ic = f"{assembly_id}_mcu"
        cap = f"{assembly_id}_cap"
        comps = [
            ComponentSpec(name=brd, primitive=PrimitiveType.BOX, material=board_mat, dimensions=DimensionsSpec(values={"width": width, "height": 0.015, "depth": depth})),
            ComponentSpec(name=ic, primitive=PrimitiveType.BOX, material=chip_mat, dimensions=DimensionsSpec(values={"width": width * 0.28, "height": 0.018, "depth": depth * 0.28}), transform=TransformSpec(position=(0.0, 0.016, 0.0))),
            ComponentSpec(name=cap, primitive=PrimitiveType.CYLINDER, material=_metal(f"{assembly_id}_cap_alu"), dimensions=DimensionsSpec(values={"radius": 0.018, "height": 0.032}), transform=TransformSpec(position=(width * 0.26, 0.024, depth * 0.22))),
        ]
        rels = [
            RelationshipSpec(source=ic, target=brd, relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source=cap, target=brd, relation=RelationshipType.MOUNTED_ON.value),
        ]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "pcb_assembly"}), rels

    @classmethod
    def sensor_module(
        cls,
        assembly_id: str = "sensor_module",
        name: str = "SensorModule",
        radius: float = 0.14,
        height: float = 0.16,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        housing = f"{assembly_id}_housing"
        ring = f"{assembly_id}_optical_window"
        collar = f"{assembly_id}_collar"
        comps = [
            ComponentSpec(name=housing, primitive=PrimitiveType.CYLINDER, material=_metal(f"{assembly_id}_alu", (0.22, 0.24, 0.28)), dimensions=DimensionsSpec(values={"radius": radius, "height": height})),
            ComponentSpec(name=ring, primitive=PrimitiveType.TUBE, material=_glass(f"{assembly_id}_visor", (0.18, 0.22, 0.28), opacity=0.45), dimensions=DimensionsSpec(values={"outer_radius": radius * 1.02, "inner_radius": radius * 0.90, "height": height * 0.55})),
            ComponentSpec(name=collar, primitive=PrimitiveType.CYLINDER, material=_metal(f"{assembly_id}_base"), dimensions=DimensionsSpec(values={"radius": radius * 0.85, "height": 0.04}), transform=TransformSpec(position=(0.0, -height * 0.52, 0.0))),
        ]
        rels = [
            RelationshipSpec(source=ring, target=housing, relation=RelationshipType.SURROUNDING.value),
            RelationshipSpec(source=collar, target=housing, relation=RelationshipType.ATTACHED_TO.value),
        ]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "sensor_module"}), rels

    @classmethod
    def camera_module(
        cls,
        assembly_id: str = "camera_module",
        name: str = "CameraModule",
        width: float = 0.16,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        body = f"{assembly_id}_housing"
        barrel = f"{assembly_id}_lens_barrel"
        glass = f"{assembly_id}_lens_glass"
        comps = [
            ComponentSpec(name=body, primitive=PrimitiveType.BEVELED_BOX, material=_plastic(f"{assembly_id}_body", (0.14, 0.15, 0.17)), dimensions=DimensionsSpec(values={"width": width, "height": width * 0.72, "depth": width * 0.75, "bevel": 0.012})),
            ComponentSpec(name=barrel, primitive=PrimitiveType.CYLINDER, material=_metal(f"{assembly_id}_ring", (0.25, 0.27, 0.30)), dimensions=DimensionsSpec(values={"radius": width * 0.28, "height": width * 0.38}), transform=TransformSpec(position=(0.0, 0.0, width * 0.50), rotation_deg=(90.0, 0.0, 0.0))),
            ComponentSpec(name=glass, primitive=PrimitiveType.CYLINDER, material=_glass(f"{assembly_id}_glass"), dimensions=DimensionsSpec(values={"radius": width * 0.23, "height": 0.02}), transform=TransformSpec(position=(0.0, 0.0, width * 0.69), rotation_deg=(90.0, 0.0, 0.0))),
        ]
        rels = [
            RelationshipSpec(source=barrel, target=body, relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source=glass, target=barrel, relation=RelationshipType.ATTACHED_TO.value),
        ]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "camera_module"}), rels

    @classmethod
    def display_module(
        cls,
        assembly_id: str = "display_module",
        name: str = "DisplayModule",
        width: float = 0.34,
        height: float = 0.22,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        bez = f"{assembly_id}_bezel"
        scr = f"{assembly_id}_screen"
        comps = [
            ComponentSpec(name=bez, primitive=PrimitiveType.BEVELED_BOX, material=_plastic(f"{assembly_id}_bez", (0.14, 0.15, 0.18)), dimensions=DimensionsSpec(values={"width": width, "height": height, "depth": 0.04, "bevel": 0.01})),
            ComponentSpec(name=scr, primitive=PrimitiveType.PANEL, material=MaterialSpec(name=f"{assembly_id}_lcd", category="glass", finish=MaterialFinish.GLOSSY, base_color_rgb=(0.12, 0.42, 0.68), metallic=0.1, roughness=0.15), dimensions=DimensionsSpec(values={"width": width * 0.88, "height": height * 0.82, "thickness": 0.01}), transform=TransformSpec(position=(0.0, 0.0, 0.022))),
        ]
        rels = [RelationshipSpec(source=scr, target=bez, relation=RelationshipType.MOUNTED_ON.value)]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "display_module"}), rels

    @classmethod
    def connector_assembly(
        cls,
        assembly_id: str = "connector_assembly",
        name: str = "ConnectorAssembly",
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        shr = f"{assembly_id}_shroud"
        pin1 = f"{assembly_id}_pin_1"
        pin2 = f"{assembly_id}_pin_2"
        gold = _metal(f"{assembly_id}_gold", (0.88, 0.72, 0.26))
        comps = [
            ComponentSpec(name=shr, primitive=PrimitiveType.BOX, material=_plastic(f"{assembly_id}_shroud"), dimensions=DimensionsSpec(values={"width": 0.12, "height": 0.06, "depth": 0.08})),
            ComponentSpec(name=pin1, primitive=PrimitiveType.CYLINDER, material=gold, dimensions=DimensionsSpec(values={"radius": 0.01, "height": 0.05}), transform=TransformSpec(position=(-0.03, 0.0, 0.05), rotation_deg=(90.0, 0.0, 0.0))),
            ComponentSpec(name=pin2, primitive=PrimitiveType.CYLINDER, material=gold, dimensions=DimensionsSpec(values={"radius": 0.01, "height": 0.05}), transform=TransformSpec(position=(0.03, 0.0, 0.05), rotation_deg=(90.0, 0.0, 0.0))),
        ]
        rels = [
            RelationshipSpec(source=pin1, target=shr, relation=RelationshipType.INSERTED_INTO.value),
            RelationshipSpec(source=pin2, target=shr, relation=RelationshipType.INSERTED_INTO.value),
        ]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "connector_assembly"}), rels

    @classmethod
    def battery_pack(
        cls,
        assembly_id: str = "battery_pack",
        name: str = "BatteryPack",
        width: float = 0.42,
        height: float = 0.22,
        depth: float = 0.30,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        enc = f"{assembly_id}_enclosure"
        t_pos = f"{assembly_id}_terminal_pos"
        t_neg = f"{assembly_id}_terminal_neg"
        comps = [
            ComponentSpec(name=enc, primitive=PrimitiveType.BEVELED_BOX, material=_plastic(f"{assembly_id}_case", (0.18, 0.22, 0.26)), dimensions=DimensionsSpec(values={"width": width, "height": height, "depth": depth, "bevel": 0.02})),
            ComponentSpec(name=t_pos, primitive=PrimitiveType.CYLINDER, material=_metal(f"{assembly_id}_pos", (0.85, 0.22, 0.18)), dimensions=DimensionsSpec(values={"radius": 0.025, "height": 0.04}), transform=TransformSpec(position=(-width * 0.25, height * 0.52, 0.0))),
            ComponentSpec(name=t_neg, primitive=PrimitiveType.CYLINDER, material=_metal(f"{assembly_id}_neg", (0.20, 0.22, 0.24)), dimensions=DimensionsSpec(values={"radius": 0.025, "height": 0.04}), transform=TransformSpec(position=(width * 0.25, height * 0.52, 0.0))),
        ]
        rels = [
            RelationshipSpec(source=t_pos, target=enc, relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source=t_neg, target=enc, relation=RelationshipType.MOUNTED_ON.value),
        ]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "battery_pack"}), rels

    @classmethod
    def cooling_fan_assembly(
        cls,
        assembly_id: str = "cooling_fan",
        name: str = "CoolingFanAssembly",
        size: float = 0.22,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        frm = f"{assembly_id}_frame"
        hub = f"{assembly_id}_hub"
        ring = f"{assembly_id}_shroud"
        dark = _plastic(f"{assembly_id}_abs", (0.14, 0.15, 0.17))
        comps = [
            ComponentSpec(name=frm, primitive=PrimitiveType.BOX, material=dark, dimensions=DimensionsSpec(values={"width": size, "height": size, "depth": 0.05})),
            ComponentSpec(name=ring, primitive=PrimitiveType.TUBE, material=dark, dimensions=DimensionsSpec(values={"outer_radius": size * 0.44, "inner_radius": size * 0.36, "height": 0.055}), transform=TransformSpec(rotation_deg=(90.0, 0.0, 0.0))),
            ComponentSpec(name=hub, primitive=PrimitiveType.CYLINDER, material=_metal(f"{assembly_id}_hub"), dimensions=DimensionsSpec(values={"radius": size * 0.14, "height": 0.055}), transform=TransformSpec(rotation_deg=(90.0, 0.0, 0.0))),
        ]
        rels = [
            RelationshipSpec(source=ring, target=frm, relation=RelationshipType.INSIDE.value),
            RelationshipSpec(source=hub, target=ring, relation=RelationshipType.CONCENTRIC_WITH.value),
            RelationshipSpec(source=hub, target=frm, relation=RelationshipType.INSIDE.value),
        ]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "cooling_fan_assembly"}), rels

    # ------------------------------------------------------------------
    # Structural Assemblies
    # ------------------------------------------------------------------
    @classmethod
    def rectangular_frame(
        cls,
        assembly_id: str = "rect_frame",
        name: str = "RectangularFrame",
        width: float = 1.40,
        height: float = 1.20,
        depth: float = 1.40,
        beam: float = 0.07,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        steel = _metal(f"{assembly_id}_steel", (0.36, 0.39, 0.43))
        hx = width * 0.5 - beam * 0.5
        hz = depth * 0.5 - beam * 0.5
        comps: List[ComponentSpec] = []
        rels: List[RelationshipSpec] = []
        base = f"{assembly_id}_base_bed"
        comps.append(ComponentSpec(name=base, primitive=PrimitiveType.BOX, material=steel, dimensions=DimensionsSpec(values={"width": width, "height": beam, "depth": depth}), transform=TransformSpec(position=(0.0, beam * 0.5, 0.0))))
        for idx, (tag, px, pz) in enumerate([("fl", -hx, hz), ("fr", hx, hz), ("rl", -hx, -hz), ("rr", hx, -hz)]):
            pname = f"{assembly_id}_post_{tag}"
            comps.append(
                ComponentSpec(
                    name=pname,
                    primitive=PrimitiveType.BOX,
                    material=steel,
                    dimensions=DimensionsSpec(values={"width": beam, "height": height, "depth": beam}),
                    transform=TransformSpec(position=(px, beam + height * 0.5, pz)),
                    instance_of=f"{assembly_id}_post_fl" if idx > 0 else None,
                )
            )
            rels.append(RelationshipSpec(source=pname, target=base, relation=RelationshipType.MOUNTED_ON.value))
        top_front = f"{assembly_id}_top_beam_front"
        top_rear = f"{assembly_id}_top_beam_rear"
        top_left = f"{assembly_id}_top_rail_left"
        top_right = f"{assembly_id}_top_rail_right"
        y_top = beam + height + beam * 0.5
        comps.extend([
            ComponentSpec(name=top_front, primitive=PrimitiveType.BOX, material=steel, dimensions=DimensionsSpec(values={"width": width, "height": beam, "depth": beam}), transform=TransformSpec(position=(0.0, y_top, hz))),
            ComponentSpec(name=top_rear, primitive=PrimitiveType.BOX, material=steel, dimensions=DimensionsSpec(values={"width": width, "height": beam, "depth": beam}), transform=TransformSpec(position=(0.0, y_top, -hz))),
            ComponentSpec(name=top_left, primitive=PrimitiveType.BOX, material=steel, dimensions=DimensionsSpec(values={"width": beam, "height": beam, "depth": depth}), transform=TransformSpec(position=(-hx, y_top, 0.0))),
            ComponentSpec(name=top_right, primitive=PrimitiveType.BOX, material=steel, dimensions=DimensionsSpec(values={"width": beam, "height": beam, "depth": depth}), transform=TransformSpec(position=(hx, y_top, 0.0))),
        ])
        rels.extend([
            RelationshipSpec(source=top_front, target=f"{assembly_id}_post_fl", relation=RelationshipType.ATTACHED_TO.value),
            RelationshipSpec(source=top_front, target=f"{assembly_id}_post_fr", relation=RelationshipType.ATTACHED_TO.value),
            RelationshipSpec(source=top_rear, target=f"{assembly_id}_post_rl", relation=RelationshipType.ATTACHED_TO.value),
            RelationshipSpec(source=top_rear, target=f"{assembly_id}_post_rr", relation=RelationshipType.ATTACHED_TO.value),
            RelationshipSpec(source=top_left, target=f"{assembly_id}_post_fl", relation=RelationshipType.ATTACHED_TO.value),
            RelationshipSpec(source=top_left, target=f"{assembly_id}_post_rl", relation=RelationshipType.ATTACHED_TO.value),
            RelationshipSpec(source=top_right, target=f"{assembly_id}_post_fr", relation=RelationshipType.ATTACHED_TO.value),
            RelationshipSpec(source=top_right, target=f"{assembly_id}_post_rr", relation=RelationshipType.ATTACHED_TO.value),
        ])
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "rectangular_frame"}), rels

    @classmethod
    def cylindrical_enclosure(
        cls,
        assembly_id: str = "cyl_enclosure",
        name: str = "CylindricalEnclosure",
        radius: float = 0.25,
        height: float = 0.40,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        alu = _metal(f"{assembly_id}_alu")
        wall = f"{assembly_id}_wall"
        cap_t = f"{assembly_id}_top_cap"
        cap_b = f"{assembly_id}_bottom_cap"
        comps = [
            ComponentSpec(name=wall, primitive=PrimitiveType.TUBE, material=alu, dimensions=DimensionsSpec(values={"outer_radius": radius, "inner_radius": radius * 0.85, "height": height})),
            ComponentSpec(name=cap_t, primitive=PrimitiveType.CYLINDER, material=alu, dimensions=DimensionsSpec(values={"radius": radius, "height": 0.03}), transform=TransformSpec(position=(0.0, height * 0.5 + 0.015, 0.0))),
            ComponentSpec(name=cap_b, primitive=PrimitiveType.CYLINDER, material=alu, dimensions=DimensionsSpec(values={"radius": radius, "height": 0.03}), transform=TransformSpec(position=(0.0, -height * 0.5 - 0.015, 0.0))),
        ]
        rels = [
            RelationshipSpec(source=cap_t, target=wall, relation=RelationshipType.ATTACHED_TO.value),
            RelationshipSpec(source=cap_b, target=wall, relation=RelationshipType.ATTACHED_TO.value),
        ]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "cylindrical_enclosure"}), rels

    @classmethod
    def mounting_platform(
        cls,
        assembly_id: str = "mounting_platform",
        name: str = "MountingPlatform",
        width: float = 0.80,
        depth: float = 0.80,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        alu = _metal(f"{assembly_id}_alu")
        plate = f"{assembly_id}_plate"
        comps = [ComponentSpec(name=plate, primitive=PrimitiveType.BEVELED_BOX, material=alu, dimensions=DimensionsSpec(values={"width": width, "height": 0.04, "depth": depth, "bevel": 0.008}))]
        rels: List[RelationshipSpec] = []
        for idx, (tag, sx, sz) in enumerate([("fl", -width * 0.4, depth * 0.4), ("fr", width * 0.4, depth * 0.4), ("rl", -width * 0.4, -depth * 0.4), ("rr", width * 0.4, -depth * 0.4)]):
            st = f"{assembly_id}_standoff_{tag}"
            comps.append(ComponentSpec(name=st, primitive=PrimitiveType.CYLINDER, material=alu, dimensions=DimensionsSpec(values={"radius": 0.025, "height": 0.08}), transform=TransformSpec(position=(sx, -0.06, sz)), instance_of=f"{assembly_id}_standoff_fl" if idx > 0 else None))
            rels.append(RelationshipSpec(source=st, target=plate, relation=RelationshipType.FIXED_TO.value))
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "mounting_platform"}), rels

    @classmethod
    def panel_assembly(
        cls,
        assembly_id: str = "panel_assembly",
        name: str = "PanelAssembly",
        width: float = 0.60,
        height: float = 0.40,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        pnl = f"{assembly_id}_panel"
        trim = f"{assembly_id}_trim"
        comps = [
            ComponentSpec(name=pnl, primitive=PrimitiveType.PANEL, material=_plastic(f"{assembly_id}_mat", (0.25, 0.28, 0.32)), dimensions=DimensionsSpec(values={"width": width, "height": height, "thickness": 0.02})),
            ComponentSpec(name=trim, primitive=PrimitiveType.BEVELED_BOX, material=_metal(f"{assembly_id}_trim"), dimensions=DimensionsSpec(values={"width": width + 0.04, "height": height + 0.04, "depth": 0.015, "bevel": 0.005}), transform=TransformSpec(position=(0.0, 0.0, -0.018))),
        ]
        rels = [RelationshipSpec(source=pnl, target=trim, relation=RelationshipType.MOUNTED_ON.value)]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "panel_assembly"}), rels

    @classmethod
    def support_structure(
        cls,
        assembly_id: str = "support_structure",
        name: str = "SupportStructure",
        height: float = 0.80,
        transform: Optional[TransformSpec] = None,
        parent_id: Optional[str] = None,
    ) -> Tuple[AssemblySpec, List[RelationshipSpec]]:
        steel = _metal(f"{assembly_id}_steel")
        foot = f"{assembly_id}_foot"
        col = f"{assembly_id}_column"
        top = f"{assembly_id}_top_plate"
        comps = [
            ComponentSpec(name=foot, primitive=PrimitiveType.CYLINDER, material=steel, dimensions=DimensionsSpec(values={"radius": 0.22, "height": 0.04})),
            ComponentSpec(name=col, primitive=PrimitiveType.CYLINDER, material=steel, dimensions=DimensionsSpec(values={"radius": 0.06, "height": height}), transform=TransformSpec(position=(0.0, height * 0.5 + 0.02, 0.0))),
            ComponentSpec(name=top, primitive=PrimitiveType.BOX, material=steel, dimensions=DimensionsSpec(values={"width": 0.28, "height": 0.03, "depth": 0.28}), transform=TransformSpec(position=(0.0, height + 0.035, 0.0))),
        ]
        rels = [
            RelationshipSpec(source=col, target=foot, relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source=top, target=col, relation=RelationshipType.MOUNTED_ON.value),
        ]
        return AssemblySpec(id=assembly_id, name=name, parent_id=parent_id, transform=transform or TransformSpec(), components=comps, metadata={"subassembly_type": "support_structure"}), rels
