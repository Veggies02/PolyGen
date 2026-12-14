"""
Geometry Planner for PolyGen GEM-01.
Converts a validated ObjectSpecification into a full multi-component assembly
plan with explicit dimensions, transforms, materials, and structural relationships.
Uses reusable sub-assembly builders across object families.
"""

from __future__ import annotations

import math
from typing import Callable, Dict, List, Tuple

from .spec_schema import (
    AssemblySpec,
    ComponentSpec,
    DimensionsSpec,
    MaterialSpec,
    ObjectSpecification,
    PrimitiveType,
    RelationshipSpec,
    RelationshipType,
    TransformSpec,
    UnsupportedPromptError,
)
from .subassembly_library import SubassemblyLibrary


class GeometryPlanner:
    """
    Plans multi-component 3D assemblies for supported object families.
    Coordinate convention: Y-up, floor at Y=0 where applicable.
    """

    @classmethod
    def plan(cls, spec: ObjectSpecification) -> ObjectSpecification:
        """Populates `components` and `relationships` on `spec` and validates it."""
        if not spec.is_supported:
            raise UnsupportedPromptError(
                spec.prompt,
                spec.unsupported_reason or "Object family not supported.",
                spec.supported_families,
            )

        planners: Dict[str, Callable[[ObjectSpecification], None]] = {
            # Furniture
            "desk_lamp": cls._plan_desk_lamp,
            "dining_chair": cls._plan_dining_chair,
            "office_desk": cls._plan_office_desk,
            "coffee_table": cls._plan_coffee_table,
            # Electronics
            "headphones": cls._plan_headphones,
            "bluetooth_speaker": cls._plan_bluetooth_speaker,
            "dslr_camera": cls._plan_dslr_camera,
            "wifi_router": cls._plan_wifi_router,
            # Vehicles
            "quadrotor_drone": cls._plan_quadrotor_drone,
            "compact_car": cls._plan_compact_car,
            "motorcycle": cls._plan_motorcycle,
            "passenger_airplane": cls._plan_passenger_airplane,
            # Architecture
            "residential_house": cls._plan_residential_house,
            "observation_tower": cls._plan_observation_tower,
            "suspension_bridge": cls._plan_suspension_bridge,
            "commercial_building": cls._plan_commercial_building,
            # Everyday
            "bottle": cls._plan_bottle,
            "mug": cls._plan_mug,
            "backpack": cls._plan_backpack,
            "wall_clock": cls._plan_wall_clock,
            # Geology / legacy compatibility
            "crystal_cluster": cls._plan_crystal_cluster,
            "helmet": cls._plan_helmet,
            # Hierarchical Robotics & Machinery (GEM-06)
            "inspection_robot": cls._plan_inspection_robot,
            "cnc_machine": cls._plan_cnc_machine,
            "printer_3d": cls._plan_printer_3d,
        }

        planner = planners.get(spec.object_name)
        if planner is None:
            raise UnsupportedPromptError(
                spec.prompt,
                f"No geometry planner registered for '{spec.object_name}'.",
                spec.supported_families,
            )

        spec.components = []
        spec.assemblies = []
        spec.root_assembly = None
        spec.relationships = []
        planner(spec)
        if spec.root_assembly is None and spec.object_name in {"dslr_camera", "quadrotor_drone"}:
            cls._promote_to_hierarchy(spec)
        spec.validate_for_construction()
        return spec

    # ------------------------------------------------------------------
    # Reusable Sub-Assembly Helpers
    # ------------------------------------------------------------------

    @staticmethod
    def _dark_rubber(name: str = "rubber_tire") -> MaterialSpec:
        return MaterialSpec(name=name, category="rubber", base_color_rgb=(0.12, 0.13, 0.14), metallic=0.0, roughness=0.85)

    @staticmethod
    def _chrome_metal(name: str = "chrome_rim") -> MaterialSpec:
        return MaterialSpec(name=name, category="brushed_metal", base_color_rgb=(0.78, 0.80, 0.84), metallic=0.88, roughness=0.22)

    @staticmethod
    def _glass_mat(name: str = "glass_pane", rgb: Tuple[float, float, float] = (0.35, 0.62, 0.82)) -> MaterialSpec:
        return MaterialSpec(name=name, category="glass", base_color_rgb=rgb, metallic=0.15, roughness=0.08, opacity=0.38)

    @staticmethod
    def _emissive_mat(name: str = "warm_emitter", rgb: Tuple[float, float, float] = (0.98, 0.92, 0.72)) -> MaterialSpec:
        return MaterialSpec(name=name, category="emissive", base_color_rgb=rgb, metallic=0.0, roughness=0.30)

    @classmethod
    def _add_four_legs(
        cls,
        spec: ObjectSpecification,
        prefix: str,
        x_span: float,
        z_span: float,
        leg_height: float,
        leg_radius: float,
        mat: MaterialSpec,
        target_name: str,
        cylindrical: bool = True,
    ) -> None:
        hx, hz = x_span / 2.0, z_span / 2.0
        positions = [("fl", -hx, hz), ("fr", hx, hz), ("bl", -hx, -hz), ("br", hx, -hz)]
        for tag, lx, lz in positions:
            cname = f"{prefix}_{tag}"
            prim = PrimitiveType.CYLINDER if cylindrical else PrimitiveType.BOX
            dims = (
                {"radius": leg_radius, "height": leg_height}
                if cylindrical
                else {"width": leg_radius * 2.0, "height": leg_height, "depth": leg_radius * 2.0}
            )
            spec.components.append(
                ComponentSpec(
                    name=cname,
                    primitive=prim,
                    material=mat,
                    dimensions=DimensionsSpec(values=dims),
                    transform=TransformSpec(position=(lx, leg_height / 2.0, lz)),
                    attach_to=target_name,
                )
            )
            spec.relationships.append(RelationshipSpec(source=cname, target=target_name, relation="supports"))

    @classmethod
    def _add_wheel_assembly(
        cls,
        spec: ObjectSpecification,
        name: str,
        pos: Tuple[float, float, float],
        major_radius: float,
        minor_radius: float,
        target_name: str,
        axis_x: bool = True,
    ) -> None:
        rot = (0.0, 90.0, 0.0) if axis_x else (0.0, 0.0, 0.0)
        tire_name = f"{name}_tire"
        hub_name = f"{name}_hub"
        spec.components.append(
            ComponentSpec(
                name=tire_name,
                primitive=PrimitiveType.TORUS,
                material=cls._dark_rubber(f"{name}_rubber"),
                dimensions=DimensionsSpec(values={"major_radius": major_radius, "minor_radius": minor_radius}),
                transform=TransformSpec(position=pos, rotation_deg=rot),
                attach_to=target_name,
            )
        )
        hub_rot = (0.0, 0.0, 90.0) if axis_x else (90.0, 0.0, 0.0)
        spec.components.append(
            ComponentSpec(
                name=hub_name,
                primitive=PrimitiveType.CYLINDER,
                material=cls._chrome_metal(f"{name}_rim"),
                dimensions=DimensionsSpec(values={"radius": major_radius * 0.72, "height": minor_radius * 1.5}),
                transform=TransformSpec(position=pos, rotation_deg=hub_rot),
                attach_to=tire_name,
            )
        )
        spec.relationships.append(RelationshipSpec(source=tire_name, target=target_name, relation="mounted_to"))
        spec.relationships.append(RelationshipSpec(source=hub_name, target=tire_name, relation="centered_in"))

    # ------------------------------------------------------------------
    # FURNITURE
    # ------------------------------------------------------------------

    @staticmethod
    def _complexity(spec: ObjectSpecification) -> str:
        c = (spec.complexity or spec.poly_budget or "medium").lower()
        return c if c in {"low", "medium", "high"} else "medium"

    @classmethod
    def _plan_desk_lamp(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material
        comp_lvl = cls._complexity(spec)

        # 1. Weighted beveled circular base via revolved profile
        base_r = 0.65 if spec.feature_flags.get("weighted_base") else 0.58
        spec.components.append(
            ComponentSpec(
                name="base",
                primitive=PrimitiveType.REVOLVED_PROFILE,
                material=pmat,
                profile_2d=[
                    (base_r, 0.0),
                    (base_r, 0.075),
                    (base_r * 0.90, 0.115),
                    (base_r * 0.45, 0.125),
                ],
                transform=TransformSpec(position=(0.0, 0.0, 0.0)),
            )
        )
        # 2. Base collar joint (positioned_above base via relationship solver)
        spec.components.append(
            ComponentSpec(
                name="base_joint",
                primitive=PrimitiveType.CYLINDER,
                material=smat,
                dimensions=DimensionsSpec(values={"radius": 0.10, "height": 0.12}),
                transform=TransformSpec(position=(-0.18, 0.0, 0.0)),
                attach_to="base",
                use_relative_placement=True,
            )
        )
        spec.relationships.append(
            RelationshipSpec(
                source="base_joint",
                target="base",
                relation=RelationshipType.POSITIONED_ABOVE.value,
                offset=(-0.18, -0.01, 0.0),
                solve_position=True,
            )
        )
        # 3. Curved metallic neck/stem rising & arching forward
        spec.components.append(
            ComponentSpec(
                name="stem",
                primitive=PrimitiveType.CURVED_TUBE,
                material=smat,
                dimensions=DimensionsSpec(values={"radius": 0.044}),
                control_points=[
                    (-0.18, 0.18, 0.0),
                    (-0.34, 0.92, 0.0),
                    (-0.22, 1.66, 0.0),
                    (0.22, 1.90, 0.0),
                    (0.42, 1.70, 0.0),
                ],
                attach_to="base_joint",
            )
        )
        spec.relationships.append(RelationshipSpec(source="stem", target="base_joint", relation=RelationshipType.CONNECTED_TO.value))

        # 4. Hollow conical lampshade with real wall thickness & inner cavity
        spec.components.append(
            ComponentSpec(
                name="lampshade",
                primitive=PrimitiveType.HOLLOW_TRUNCATED_CONE,
                material=pmat,
                dimensions=DimensionsSpec(values={"bottom_radius": 0.42, "top_radius": 0.14, "height": 0.48, "thickness": 0.032}),
                transform=TransformSpec(position=(0.54, 1.44, 0.0), rotation_deg=(0.0, 0.0, -28.0)),
                attach_to="stem",
            )
        )
        spec.relationships.append(RelationshipSpec(source="lampshade", target="stem", relation=RelationshipType.ATTACHED_TO.value))

        if comp_lvl in {"medium", "high"}:
            # Mid-arm hinge joint + shade neck socket + warm bulb inside shade
            spec.components.append(
                ComponentSpec(
                    name="arm_hinge",
                    primitive=PrimitiveType.SPHERE,
                    material=smat,
                    dimensions=DimensionsSpec(values={"radius": 0.072}),
                    transform=TransformSpec(position=(-0.30, 1.15, 0.0)),
                    attach_to="stem",
                )
            )
            spec.components.append(
                ComponentSpec(
                    name="shade_neck",
                    primitive=PrimitiveType.CYLINDER,
                    material=smat,
                    dimensions=DimensionsSpec(values={"radius": 0.088, "height": 0.14}),
                    transform=TransformSpec(position=(0.45, 1.62, 0.0), rotation_deg=(0.0, 0.0, -28.0)),
                    attach_to="stem",
                )
            )
            spec.components.append(
                ComponentSpec(
                    name="bulb",
                    primitive=PrimitiveType.SPHERE,
                    material=cls._emissive_mat("lamp_bulb"),
                    dimensions=DimensionsSpec(values={"radius": 0.105}),
                    transform=TransformSpec(position=(0.0, 0.0, 0.0)),
                    attach_to="lampshade",
                    use_relative_placement=True,
                )
            )
            spec.relationships.extend([
                RelationshipSpec(source="arm_hinge", target="stem", relation=RelationshipType.ATTACHED_TO.value),
                RelationshipSpec(source="shade_neck", target="stem", relation=RelationshipType.ATTACHED_TO.value),
                RelationshipSpec(source="lampshade", target="shade_neck", relation=RelationshipType.ATTACHED_TO.value),
                RelationshipSpec(
                    source="bulb",
                    target="lampshade",
                    relation=RelationshipType.INSIDE.value,
                    offset=(0.04, -0.08, 0.0),
                    solve_position=True,
                ),
            ])

        if comp_lvl == "high":
            # Power toggle switch on base + decorative base rim ring
            spec.components.append(
                ComponentSpec(
                    name="power_switch",
                    primitive=PrimitiveType.CYLINDER,
                    material=cls._chrome_metal("power_button"),
                    dimensions=DimensionsSpec(values={"radius": 0.045, "height": 0.04}),
                    transform=TransformSpec(position=(0.24, 0.0, 0.0)),
                    attach_to="base",
                    use_relative_placement=True,
                )
            )
            spec.components.append(
                ComponentSpec(
                    name="base_bevel_ring",
                    primitive=PrimitiveType.TORUS,
                    material=smat,
                    dimensions=DimensionsSpec(values={"major_radius": base_r * 0.96, "minor_radius": 0.025}),
                    transform=TransformSpec(position=(0.0, 0.11, 0.0), rotation_deg=(90.0, 0.0, 0.0)),
                    attach_to="base",
                )
            )
            spec.relationships.extend([
                RelationshipSpec(
                    source="power_switch",
                    target="base",
                    relation=RelationshipType.POSITIONED_ABOVE.value,
                    offset=(0.24, -0.005, 0.0),
                    solve_position=True,
                ),
                RelationshipSpec(source="base_bevel_ring", target="base", relation=RelationshipType.SURROUNDING.value),
            ])

    @classmethod
    def _plan_dining_chair(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material
        seat_y = 0.92
        seat_w, seat_d, seat_h = 0.95, 0.92, 0.09

        # Beveled seat cushion/panel
        spec.components.append(
            ComponentSpec(
                name="seat",
                primitive=PrimitiveType.BEVELED_BOX,
                material=pmat,
                dimensions=DimensionsSpec(values={"width": seat_w, "height": seat_h, "depth": seat_d, "bevel": 0.025}),
                transform=TransformSpec(position=(0.0, seat_y, 0.0)),
            )
        )
        # Four legs supporting seat
        cls._add_four_legs(spec, "leg", x_span=0.78, z_span=0.76, leg_height=seat_y - seat_h / 2.0, leg_radius=0.045, mat=pmat, target_name="seat")

        # Two backrest uprights
        for side, sx in [("left", -0.38), ("right", 0.38)]:
            uname = f"backrest_post_{side}"
            spec.components.append(
                ComponentSpec(
                    name=uname,
                    primitive=PrimitiveType.CURVED_TUBE,
                    material=pmat,
                    dimensions=DimensionsSpec(values={"radius": 0.042}),
                    control_points=[
                        (sx, seat_y, -0.40),
                        (sx, seat_y + 0.45, -0.45),
                        (sx, seat_y + 0.95, -0.50),
                    ],
                    attach_to="seat",
                )
            )
            spec.relationships.append(RelationshipSpec(source=uname, target="seat", relation="attached_to"))

        # Backrest rail
        spec.components.append(
            ComponentSpec(
                name="backrest_rail",
                primitive=PrimitiveType.CURVED_TUBE,
                material=smat,
                dimensions=DimensionsSpec(values={"radius": 0.08}),
                control_points=[
                    (-0.40, seat_y + 0.85, -0.46),
                    (-0.18, seat_y + 0.90, -0.54),
                    (0.18, seat_y + 0.90, -0.54),
                    (0.40, seat_y + 0.85, -0.46),
                ],
                attach_to="backrest_post_left",
            )
        )
        spec.relationships.append(RelationshipSpec(source="backrest_rail", target="backrest_post_left", relation="spans"))
        spec.relationships.append(RelationshipSpec(source="backrest_rail", target="backrest_post_right", relation="spans"))

        if cls._complexity(spec) == "high":
            # Vertical backrest slats + side leg stretchers
            for s_idx, sx in enumerate([-0.16, 0.0, 0.16]):
                slat = f"backrest_slat_{s_idx+1}"
                spec.components.append(
                    ComponentSpec(
                        name=slat,
                        primitive=PrimitiveType.BOX,
                        material=pmat,
                        dimensions=DimensionsSpec(values={"width": 0.055, "height": 0.78, "depth": 0.03}),
                        transform=TransformSpec(position=(sx, seat_y + 0.44, -0.47), rotation_deg=(-6.0, 0.0, 0.0)),
                        attach_to="seat",
                    )
                )
                spec.relationships.append(RelationshipSpec(source=slat, target="seat", relation=RelationshipType.POSITIONED_ABOVE.value))
            for side, sx, leg_ref in [("left", -0.39, "leg_fl"), ("right", 0.39, "leg_fr")]:
                str_name = f"leg_stretcher_{side}"
                spec.components.append(
                    ComponentSpec(
                        name=str_name,
                        primitive=PrimitiveType.CYLINDER,
                        material=pmat,
                        dimensions=DimensionsSpec(values={"radius": 0.025, "height": 0.74}),
                        transform=TransformSpec(position=(sx, 0.28, 0.0), rotation_deg=(90.0, 0.0, 0.0)),
                        attach_to=leg_ref,
                    )
                )
                spec.relationships.append(RelationshipSpec(source=str_name, target=leg_ref, relation=RelationshipType.CONNECTED_TO.value))

        if spec.feature_flags.get("armrests"):
            for side, sx in [("left", -0.46), ("right", 0.46)]:
                aname = f"armrest_{side}"
                spec.components.append(
                    ComponentSpec(
                        name=aname,
                        primitive=PrimitiveType.CURVED_TUBE,
                        material=pmat,
                        dimensions=DimensionsSpec(values={"radius": 0.04}),
                        control_points=[
                            (sx, seat_y + 0.32, -0.42),
                            (sx, seat_y + 0.35, 0.0),
                            (sx, seat_y + 0.35, 0.36),
                            (sx, seat_y + 0.04, 0.38),
                        ],
                        attach_to="seat",
                    )
                )
                spec.relationships.append(RelationshipSpec(source=aname, target="seat", relation="attached_to"))

    @classmethod
    def _plan_office_desk(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material
        desk_w, desk_d, top_y, top_h = 2.4, 1.15, 1.45, 0.09

        spec.components.append(
            ComponentSpec(
                name="desktop",
                primitive=PrimitiveType.BOX,
                material=pmat,
                dimensions=DimensionsSpec(values={"width": desk_w, "height": top_h, "depth": desk_d}),
                transform=TransformSpec(position=(0.0, top_y, 0.0)),
            )
        )
        cls._add_four_legs(spec, "desk_leg", x_span=2.16, z_span=0.95, leg_height=top_y - top_h / 2.0, leg_radius=0.045, mat=smat, target_name="desktop", cylindrical=False)

        # Drawer pedestal
        drawers = max(1, int(spec.feature_flags.get("drawers", 2)))
        ped_h = 0.68
        ped_y = top_y - top_h / 2.0 - ped_h / 2.0
        spec.components.append(
            ComponentSpec(
                name="drawer_cabinet",
                primitive=PrimitiveType.BOX,
                material=pmat,
                dimensions=DimensionsSpec(values={"width": 0.62, "height": ped_h, "depth": 0.92}),
                transform=TransformSpec(position=(0.76, ped_y, 0.0)),
                attach_to="desktop",
            )
        )
        spec.relationships.append(RelationshipSpec(source="drawer_cabinet", target="desktop", relation="suspended_under"))
        for i in range(drawers):
            dy = ped_y + ped_h * (0.24 if i == 0 else -0.24)
            hname = f"drawer_handle_{i+1}"
            spec.components.append(
                ComponentSpec(
                    name=hname,
                    primitive=PrimitiveType.BOX,
                    material=smat,
                    dimensions=DimensionsSpec(values={"width": 0.22, "height": 0.035, "depth": 0.05}),
                    transform=TransformSpec(position=(0.76, dy, 0.48)),
                    attach_to="drawer_cabinet",
                )
            )
            spec.relationships.append(RelationshipSpec(source=hname, target="drawer_cabinet", relation="mounted_on"))

    @classmethod
    def _plan_coffee_table(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material
        top_y, top_h = 0.85, 0.08
        spec.components.append(
            ComponentSpec(
                name="tabletop",
                primitive=PrimitiveType.BOX,
                material=pmat,
                dimensions=DimensionsSpec(values={"width": 2.0, "height": top_h, "depth": 1.1}),
                transform=TransformSpec(position=(0.0, top_y, 0.0)),
            )
        )
        spec.components.append(
            ComponentSpec(
                name="lower_shelf",
                primitive=PrimitiveType.BOX,
                material=smat,
                dimensions=DimensionsSpec(values={"width": 1.72, "height": 0.05, "depth": 0.86}),
                transform=TransformSpec(position=(0.0, 0.30, 0.0)),
                attach_to="tabletop",
            )
        )
        spec.relationships.append(RelationshipSpec(source="lower_shelf", target="tabletop", relation="parallel_below"))
        cls._add_four_legs(spec, "table_leg", x_span=1.78, z_span=0.88, leg_height=top_y - top_h / 2.0, leg_radius=0.05, mat=pmat, target_name="tabletop")

    # ------------------------------------------------------------------
    # ELECTRONICS
    # ------------------------------------------------------------------

    @classmethod
    def _plan_headphones(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material

        # Curved headband arch
        spec.components.append(
            ComponentSpec(
                name="headband",
                primitive=PrimitiveType.CURVED_TUBE,
                material=pmat,
                dimensions=DimensionsSpec(values={"radius": 0.075}),
                control_points=[
                    (-0.68, 0.72, 0.0),
                    (-0.64, 1.32, 0.0),
                    (0.0, 1.62, 0.0),
                    (0.64, 1.32, 0.0),
                    (0.68, 0.72, 0.0),
                ],
            )
        )
        for side, sx, sign in [("left", -0.68, -1.0), ("right", 0.68, 1.0)]:
            cup = f"earcup_{side}"
            pad = f"earpad_{side}"
            yoke = f"yoke_{side}"
            spec.components.append(
                ComponentSpec(
                    name=yoke,
                    primitive=PrimitiveType.CYLINDER,
                    material=smat,
                    dimensions=DimensionsSpec(values={"radius": 0.04, "height": 0.24}),
                    transform=TransformSpec(position=(sx, 0.62, 0.0)),
                    attach_to="headband",
                )
            )
            spec.components.append(
                ComponentSpec(
                    name=cup,
                    primitive=PrimitiveType.CYLINDER,
                    material=pmat,
                    dimensions=DimensionsSpec(values={"radius": 0.28, "height": 0.16}),
                    transform=TransformSpec(position=(sx + sign * 0.04, 0.42, 0.0), rotation_deg=(0.0, 0.0, 90.0)),
                    attach_to=yoke,
                )
            )
            spec.components.append(
                ComponentSpec(
                    name=pad,
                    primitive=PrimitiveType.TORUS,
                    material=cls._dark_rubber(f"{side}_cushion"),
                    dimensions=DimensionsSpec(values={"major_radius": 0.23, "minor_radius": 0.075}),
                    transform=TransformSpec(position=(sx - sign * 0.06, 0.42, 0.0), rotation_deg=(0.0, 90.0, 0.0)),
                    attach_to=cup,
                )
            )
            spec.relationships.extend([
                RelationshipSpec(source=yoke, target="headband", relation="attached_to"),
                RelationshipSpec(source=cup, target=yoke, relation="pivots_on"),
                RelationshipSpec(source=pad, target=cup, relation="attached_to"),
            ])

    @classmethod
    def _plan_bluetooth_speaker(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material

        # Contoured revolved acoustic enclosure
        spec.components.append(
            ComponentSpec(
                name="acoustic_body",
                primitive=PrimitiveType.REVOLVED_PROFILE,
                material=pmat,
                profile_2d=[
                    (0.36, 0.04),
                    (0.43, 0.14),
                    (0.44, 0.68),
                    (0.43, 1.22),
                    (0.36, 1.32),
                ],
                transform=TransformSpec(position=(0.0, 0.0, 0.0)),
            )
        )
        for cap_name, cy in [("top_cap", 1.34), ("bottom_cap", 0.04)]:
            spec.components.append(
                ComponentSpec(
                    name=cap_name,
                    primitive=PrimitiveType.CYLINDER,
                    material=smat,
                    dimensions=DimensionsSpec(values={"radius": 0.37, "height": 0.06}),
                    transform=TransformSpec(position=(0.0, cy, 0.0)),
                    attach_to="acoustic_body",
                )
            )
            spec.relationships.append(RelationshipSpec(source=cap_name, target="acoustic_body", relation="caps"))

        # Front driver cones & rings
        for idx, dy in enumerate([0.45, 0.92]):
            dname = f"driver_ring_{idx+1}"
            cname = f"driver_cone_{idx+1}"
            spec.components.append(
                ComponentSpec(
                    name=dname,
                    primitive=PrimitiveType.TORUS,
                    material=smat,
                    dimensions=DimensionsSpec(values={"major_radius": 0.18, "minor_radius": 0.03}),
                    transform=TransformSpec(position=(0.0, dy, 0.42)),
                    attach_to="acoustic_body",
                )
            )
            spec.components.append(
                ComponentSpec(
                    name=cname,
                    primitive=PrimitiveType.TRUNCATED_CONE,
                    material=cls._dark_rubber(cname),
                    dimensions=DimensionsSpec(values={"bottom_radius": 0.16, "top_radius": 0.06, "height": 0.06}),
                    transform=TransformSpec(position=(0.0, dy, 0.42), rotation_deg=(90.0, 0.0, 0.0)),
                    attach_to=dname,
                )
            )
            spec.relationships.extend([
                RelationshipSpec(source=dname, target="acoustic_body", relation="mounted_on"),
                RelationshipSpec(source=cname, target=dname, relation=RelationshipType.INSIDE.value),
                RelationshipSpec(source=cname, target="acoustic_body", relation=RelationshipType.ATTACHED_TO.value),
            ])

        # Efficient horizontal metallic speaker grille slats
        slat_count = 5 if cls._complexity(spec) == "low" else 7
        for s_idx in range(slat_count):
            sy = 0.28 + s_idx * (0.80 / max(1, slat_count - 1))
            sname = f"grille_slat_{s_idx+1}"
            spec.components.append(
                ComponentSpec(
                    name=sname,
                    primitive=PrimitiveType.BOX,
                    material=cls._chrome_metal(sname),
                    dimensions=DimensionsSpec(values={"width": 0.44, "height": 0.022, "depth": 0.025}),
                    transform=TransformSpec(position=(0.0, sy, 0.455)),
                    attach_to="acoustic_body",
                )
            )
            spec.relationships.append(RelationshipSpec(source=sname, target="acoustic_body", relation=RelationshipType.ATTACHED_TO.value))

        if cls._complexity(spec) in {"medium", "high"}:
            # Side passive bass radiators
            for side, sx in [("left", -0.43), ("right", 0.43)]:
                rname = f"passive_radiator_{side}"
                spec.components.append(
                    ComponentSpec(
                        name=rname,
                        primitive=PrimitiveType.CYLINDER,
                        material=cls._dark_rubber(rname),
                        dimensions=DimensionsSpec(values={"radius": 0.18, "height": 0.04}),
                        transform=TransformSpec(position=(sx, 0.68, 0.0), rotation_deg=(0.0, 0.0, 90.0)),
                        attach_to="acoustic_body",
                    )
                )
                spec.relationships.append(RelationshipSpec(source=rname, target="acoustic_body", relation=RelationshipType.ATTACHED_TO.value))

            for b_idx, bx in enumerate([-0.14, 0.0, 0.14]):
                bname = f"control_button_{b_idx+1}"
                spec.components.append(
                    ComponentSpec(
                        name=bname,
                        primitive=PrimitiveType.CYLINDER,
                        material=cls._chrome_metal(bname),
                        dimensions=DimensionsSpec(values={"radius": 0.035, "height": 0.03}),
                        transform=TransformSpec(position=(bx, 1.38, 0.08)),
                        attach_to="top_cap",
                    )
                )
                spec.relationships.append(RelationshipSpec(source=bname, target="top_cap", relation=RelationshipType.POSITIONED_ABOVE.value))

    @classmethod
    def _plan_dslr_camera(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material

        # Beveled main camera body
        spec.components.append(
            ComponentSpec(
                name="camera_body",
                primitive=PrimitiveType.BEVELED_BOX,
                material=pmat,
                dimensions=DimensionsSpec(values={"width": 1.35, "height": 0.85, "depth": 0.52, "bevel": 0.05}),
                transform=TransformSpec(position=(0.0, 0.45, 0.0)),
            )
        )
        # Right-hand ergonomic grip
        spec.components.append(
            ComponentSpec(
                name="grip",
                primitive=PrimitiveType.CAPSULE,
                material=cls._dark_rubber("camera_grip"),
                dimensions=DimensionsSpec(values={"radius": 0.22, "height": 0.82}),
                transform=TransformSpec(position=(-0.56, 0.45, 0.14)),
                attach_to="camera_body",
            )
        )
        # Pentaprism viewfinder hump
        spec.components.append(
            ComponentSpec(
                name="viewfinder_hump",
                primitive=PrimitiveType.TRUNCATED_CONE,
                material=pmat,
                dimensions=DimensionsSpec(values={"bottom_radius": 0.34, "top_radius": 0.22, "height": 0.26}),
                transform=TransformSpec(position=(0.0, 1.00, -0.02)),
                attach_to="camera_body",
            )
        )
        # Stepped revolved zoom lens barrel
        lens_len = 0.72 if spec.feature_flags.get("zoom_lens") else 0.48
        spec.components.append(
            ComponentSpec(
                name="lens_barrel",
                primitive=PrimitiveType.REVOLVED_PROFILE,
                material=smat,
                profile_2d=[
                    (0.35, -lens_len / 2.0),
                    (0.35, -lens_len * 0.1),
                    (0.32, 0.0),
                    (0.34, lens_len * 0.35),
                    (0.34, lens_len / 2.0),
                ],
                transform=TransformSpec(position=(0.08, 0.45, 0.26 + lens_len / 2.0), rotation_deg=(90.0, 0.0, 0.0)),
                attach_to="camera_body",
            )
        )
        # Front glass element
        spec.components.append(
            ComponentSpec(
                name="lens_glass",
                primitive=PrimitiveType.CYLINDER,
                material=cls._glass_mat("lens_optics", (0.18, 0.35, 0.58)),
                dimensions=DimensionsSpec(values={"radius": 0.28, "height": 0.04}),
                transform=TransformSpec(position=(0.08, 0.45, 0.26 + lens_len + 0.01), rotation_deg=(90.0, 0.0, 0.0)),
                attach_to="lens_barrel",
            )
        )
        # Shutter button & mode dial
        spec.components.append(
            ComponentSpec(
                name="shutter_button",
                primitive=PrimitiveType.CYLINDER,
                material=cls._chrome_metal("shutter_dial"),
                dimensions=DimensionsSpec(values={"radius": 0.09, "height": 0.08}),
                transform=TransformSpec(position=(-0.44, 0.91, 0.10)),
                attach_to="camera_body",
            )
        )
        if cls._complexity(spec) == "high":
            spec.components.append(
                ComponentSpec(
                    name="hot_shoe",
                    primitive=PrimitiveType.BOX,
                    material=cls._chrome_metal("hot_shoe"),
                    dimensions=DimensionsSpec(values={"width": 0.22, "height": 0.04, "depth": 0.20}),
                    transform=TransformSpec(position=(0.0, 1.14, -0.02)),
                    attach_to="viewfinder_hump",
                )
            )
            spec.components.append(
                ComponentSpec(
                    name="lens_focus_ring",
                    primitive=PrimitiveType.TORUS,
                    material=cls._dark_rubber("focus_ring"),
                    dimensions=DimensionsSpec(values={"major_radius": 0.345, "minor_radius": 0.03}),
                    transform=TransformSpec(position=(0.08, 0.45, 0.26 + lens_len * 0.65)),
                    attach_to="lens_barrel",
                )
            )
            spec.components.append(
                ComponentSpec(
                    name="mode_dial",
                    primitive=PrimitiveType.GEAR,
                    material=cls._chrome_metal("mode_dial"),
                    dimensions=DimensionsSpec(values={"outer_radius": 0.11, "inner_radius": 0.095, "thickness": 0.06}),
                    transform=TransformSpec(position=(0.42, 0.90, -0.02), rotation_deg=(90.0, 0.0, 0.0)),
                    detail_params={"teeth": 16},
                    attach_to="camera_body",
                )
            )
            spec.relationships.extend([
                RelationshipSpec(source="hot_shoe", target="viewfinder_hump", relation=RelationshipType.POSITIONED_ABOVE.value),
                RelationshipSpec(source="lens_focus_ring", target="lens_barrel", relation=RelationshipType.SURROUNDING.value),
                RelationshipSpec(source="mode_dial", target="camera_body", relation=RelationshipType.POSITIONED_ABOVE.value),
            ])
        spec.relationships.extend([
            RelationshipSpec(source="grip", target="camera_body", relation="attached_to"),
            RelationshipSpec(source="viewfinder_hump", target="camera_body", relation="mounted_on_top"),
            RelationshipSpec(source="lens_barrel", target="camera_body", relation="mounted_front"),
            RelationshipSpec(source="lens_glass", target="lens_barrel", relation="recessed_in"),
            RelationshipSpec(source="shutter_button", target="camera_body", relation="mounted_on_top"),
        ])

    @classmethod
    def _plan_wifi_router(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material
        spec.components.append(
            ComponentSpec(
                name="chassis",
                primitive=PrimitiveType.BOX,
                material=pmat,
                dimensions=DimensionsSpec(values={"width": 1.65, "height": 0.24, "depth": 1.05}),
                transform=TransformSpec(position=(0.0, 0.14, 0.0)),
            )
        )
        ant_count = max(2, int(spec.feature_flags.get("antennas", 4)))
        xs = [-0.66, -0.22, 0.22, 0.66] if ant_count >= 4 else [-0.55, 0.55]
        for idx, ax in enumerate(xs):
            aname = f"antenna_{idx+1}"
            spec.components.append(
                ComponentSpec(
                    name=aname,
                    primitive=PrimitiveType.CAPSULE,
                    material=smat,
                    dimensions=DimensionsSpec(values={"radius": 0.038, "height": 0.95}),
                    transform=TransformSpec(position=(ax, 0.62, -0.45), rotation_deg=(-12.0, 0.0, 0.0)),
                    attach_to="chassis",
                )
            )
            spec.relationships.append(RelationshipSpec(source=aname, target="chassis", relation="pivots_on"))

        # Front LED strip
        spec.components.append(
            ComponentSpec(
                name="led_bar",
                primitive=PrimitiveType.BOX,
                material=cls._emissive_mat("status_led", (0.18, 0.85, 0.98)),
                dimensions=DimensionsSpec(values={"width": 0.85, "height": 0.03, "depth": 0.04}),
                transform=TransformSpec(position=(0.0, 0.16, 0.525)),
                attach_to="chassis",
            )
        )
        spec.relationships.append(RelationshipSpec(source="led_bar", target="chassis", relation="mounted_front"))

    # ------------------------------------------------------------------
    # VEHICLES
    # ------------------------------------------------------------------

    @classmethod
    def _plan_quadrotor_drone(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material

        spec.components.append(
            ComponentSpec(
                name="central_fuselage",
                primitive=PrimitiveType.BEVELED_BOX,
                material=pmat,
                dimensions=DimensionsSpec(values={"width": 0.72, "height": 0.26, "depth": 1.05, "bevel": 0.05}),
                transform=TransformSpec(position=(0.0, 0.36, 0.0)),
            )
        )
        # Camera gimbal underneath
        spec.components.append(
            ComponentSpec(
                name="camera_gimbal",
                primitive=PrimitiveType.SPHERE,
                material=smat,
                dimensions=DimensionsSpec(values={"radius": 0.15}),
                transform=TransformSpec(position=(0.0, 0.16, 0.35)),
                attach_to="central_fuselage",
            )
        )
        spec.relationships.append(RelationshipSpec(source="camera_gimbal", target="central_fuselage", relation="suspended_under"))

        # 4 diagonal rotor arms + motor pods + rotor discs
        arm_angles = [45.0, 135.0, 225.0, 315.0]
        for idx, deg in enumerate(arm_angles):
            rad = math.radians(deg)
            arm_len = 1.05
            cx, cz = math.cos(rad) * (arm_len * 0.52), math.sin(rad) * (arm_len * 0.52)
            mx, mz = math.cos(rad) * arm_len, math.sin(rad) * arm_len
            arm_name = f"rotor_arm_{idx+1}"
            motor_name = f"motor_pod_{idx+1}"
            blade_name = f"propeller_{idx+1}"

            spec.components.append(
                ComponentSpec(
                    name=arm_name,
                    primitive=PrimitiveType.BOX,
                    material=smat,
                    dimensions=DimensionsSpec(values={"width": arm_len, "height": 0.07, "depth": 0.09}),
                    transform=TransformSpec(position=(cx, 0.38, cz), rotation_deg=(0.0, -deg, 0.0)),
                    attach_to="central_fuselage",
                )
            )
            spec.components.append(
                ComponentSpec(
                    name=motor_name,
                    primitive=PrimitiveType.CYLINDER,
                    material=pmat,
                    dimensions=DimensionsSpec(values={"radius": 0.11, "height": 0.16}),
                    transform=TransformSpec(position=(mx, 0.42, mz)),
                    attach_to=arm_name,
                )
            )
            # Two-blade crossed propeller instead of flat disc
            spec.components.append(
                ComponentSpec(
                    name=blade_name,
                    primitive=PrimitiveType.BOX,
                    material=cls._chrome_metal(f"rotor_blade_a_{idx+1}"),
                    dimensions=DimensionsSpec(values={"width": 0.82, "height": 0.014, "depth": 0.075}),
                    transform=TransformSpec(position=(mx, 0.52, mz), rotation_deg=(0.0, deg + 20.0, 0.0)),
                    attach_to=motor_name,
                )
            )
            blade_b = f"propeller_b_{idx+1}"
            spec.components.append(
                ComponentSpec(
                    name=blade_b,
                    primitive=PrimitiveType.BOX,
                    material=cls._chrome_metal(f"rotor_blade_b_{idx+1}"),
                    dimensions=DimensionsSpec(values={"width": 0.075, "height": 0.014, "depth": 0.82}),
                    transform=TransformSpec(position=(mx, 0.52, mz), rotation_deg=(0.0, deg + 20.0, 0.0)),
                    attach_to=motor_name,
                )
            )
            spec.relationships.extend([
                RelationshipSpec(source=arm_name, target="central_fuselage", relation="extends_from"),
                RelationshipSpec(source=motor_name, target=arm_name, relation="mounted_at_tip"),
                RelationshipSpec(source=blade_name, target=motor_name, relation="mounted_on_top"),
                RelationshipSpec(source=blade_b, target=motor_name, relation="mounted_on_top"),
            ])

        if cls._complexity(spec) == "high":
            for side, sx in [("left", -0.34), ("right", 0.34)]:
                skid = f"landing_skid_{side}"
                spec.components.append(
                    ComponentSpec(
                        name=skid,
                        primitive=PrimitiveType.CYLINDER,
                        material=smat,
                        dimensions=DimensionsSpec(values={"radius": 0.025, "height": 0.95}),
                        transform=TransformSpec(position=(sx, 0.08, 0.0), rotation_deg=(90.0, 0.0, 0.0)),
                        attach_to="central_fuselage",
                    )
                )
                spec.relationships.append(RelationshipSpec(source=skid, target="central_fuselage", relation=RelationshipType.POSITIONED_BELOW.value))

    @classmethod
    def _plan_compact_car(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material

        # Beveled lower chassis body
        spec.components.append(
            ComponentSpec(
                name="chassis_body",
                primitive=PrimitiveType.BEVELED_BOX,
                material=pmat,
                dimensions=DimensionsSpec(values={"width": 1.65, "height": 0.56, "depth": 3.50, "bevel": 0.08}),
                transform=TransformSpec(position=(0.0, 0.56, 0.0)),
            )
        )
        # Cabin greenhouse (extruded side profile or sloped box)
        cabin_profile = [(-0.85, 0.0), (0.95, 0.0), (0.55, 0.52), (-0.52, 0.52)]
        spec.components.append(
            ComponentSpec(
                name="cabin",
                primitive=PrimitiveType.EXTRUDED_PROFILE,
                material=cls._glass_mat("cabin_glass", (0.20, 0.30, 0.42)),
                dimensions=DimensionsSpec(values={"depth": 1.38}),
                profile_2d=cabin_profile,
                transform=TransformSpec(position=(0.0, 0.84, -0.15), rotation_deg=(0.0, 90.0, 0.0)),
                attach_to="chassis_body",
            )
        )
        spec.relationships.append(RelationshipSpec(source="cabin", target="chassis_body", relation="mounted_on_top"))

        # Wheels (4 or 6) with semicircular extruded fender wheel-arch flares & recessed wheel wells
        wheel_r = 0.30
        z_positions = [1.10, -1.10] if spec.feature_flags.get("wheels", 4) != 6 else [1.15, 0.0, -1.15]
        arch_steps = 10
        r_in, r_out = 0.42, 0.50
        outer_arc = [
            (r_out * math.cos(math.pi * k / arch_steps), r_out * math.sin(math.pi * k / arch_steps))
            for k in range(arch_steps + 1)
        ]
        inner_arc = [
            (r_in * math.cos(math.pi * k / arch_steps), r_in * math.sin(math.pi * k / arch_steps))
            for k in range(arch_steps, -1, -1)
        ]
        arch_profile = outer_arc + inner_arc

        for z_idx, wz in enumerate(z_positions):
            for side, wx, arch_x, well_x in [("l", -0.85, -0.84, -0.73), ("r", 0.85, 0.84, 0.73)]:
                cls._add_wheel_assembly(
                    spec, f"wheel_{z_idx+1}_{side}", (wx, wheel_r + 0.06, wz),
                    major_radius=wheel_r, minor_radius=0.10, target_name="chassis_body", axis_x=True,
                )
                arch_name = f"wheel_arch_{z_idx+1}_{side}"
                spec.components.append(
                    ComponentSpec(
                        name=arch_name,
                        primitive=PrimitiveType.EXTRUDED_PROFILE,
                        material=smat,
                        dimensions=DimensionsSpec(values={"depth": 0.14}),
                        profile_2d=arch_profile,
                        transform=TransformSpec(position=(arch_x, wheel_r + 0.06, wz), rotation_deg=(0.0, 90.0, 0.0)),
                        attach_to="chassis_body",
                    )
                )
                well_name = f"wheel_well_{z_idx+1}_{side}"
                spec.components.append(
                    ComponentSpec(
                        name=well_name,
                        primitive=PrimitiveType.CYLINDER,
                        material=cls._dark_rubber(well_name),
                        dimensions=DimensionsSpec(values={"radius": 0.41, "height": 0.04}),
                        transform=TransformSpec(position=(well_x, wheel_r + 0.06, wz), rotation_deg=(0.0, 0.0, 90.0)),
                        attach_to="chassis_body",
                    )
                )
                spec.relationships.extend([
                    RelationshipSpec(source=arch_name, target="chassis_body", relation=RelationshipType.ATTACHED_TO.value),
                    RelationshipSpec(source=arch_name, target=f"wheel_{z_idx+1}_{side}_tire", relation=RelationshipType.SURROUNDING.value),
                    RelationshipSpec(source=well_name, target="chassis_body", relation=RelationshipType.ATTACHED_TO.value),
                    RelationshipSpec(source=well_name, target=arch_name, relation=RelationshipType.ATTACHED_TO.value),
                    RelationshipSpec(source=well_name, target=f"wheel_{z_idx+1}_{side}_tire", relation=RelationshipType.ATTACHED_TO.value),
                ])

        if spec.feature_flags.get("spoiler"):
            spec.components.append(
                ComponentSpec(
                    name="rear_spoiler",
                    primitive=PrimitiveType.BOX,
                    material=smat,
                    dimensions=DimensionsSpec(values={"width": 1.50, "height": 0.06, "depth": 0.24}),
                    transform=TransformSpec(position=(0.0, 1.02, -1.62)),
                    attach_to="chassis_body",
                )
            )
            spec.relationships.append(RelationshipSpec(source="rear_spoiler", target="chassis_body", relation="mounted_rear"))

        if cls._complexity(spec) == "high":
            for side, hx in [("left", -0.56), ("right", 0.56)]:
                hl_name = f"headlight_{side}"
                spec.components.append(
                    ComponentSpec(
                        name=hl_name,
                        primitive=PrimitiveType.BOX,
                        material=cls._emissive_mat(hl_name, (0.98, 0.96, 0.85)),
                        dimensions=DimensionsSpec(values={"width": 0.26, "height": 0.12, "depth": 0.06}),
                        transform=TransformSpec(position=(hx, 0.62, 1.76)),
                        attach_to="chassis_body",
                    )
                )
                spec.relationships.append(RelationshipSpec(source=hl_name, target="chassis_body", relation=RelationshipType.ATTACHED_TO.value))
            spec.components.append(
                ComponentSpec(
                    name="front_grille",
                    primitive=PrimitiveType.BOX,
                    material=cls._chrome_metal("grille"),
                    dimensions=DimensionsSpec(values={"width": 0.72, "height": 0.16, "depth": 0.05}),
                    transform=TransformSpec(position=(0.0, 0.52, 1.76)),
                    attach_to="chassis_body",
                )
            )
            spec.relationships.append(RelationshipSpec(source="front_grille", target="chassis_body", relation=RelationshipType.ATTACHED_TO.value))
            # Taillights & side mirrors
            for side, sx in [("left", -0.58), ("right", 0.58)]:
                tl_name = f"taillight_{side}"
                spec.components.append(
                    ComponentSpec(
                        name=tl_name,
                        primitive=PrimitiveType.BOX,
                        material=cls._emissive_mat(tl_name, (0.92, 0.12, 0.12)),
                        dimensions=DimensionsSpec(values={"width": 0.28, "height": 0.10, "depth": 0.05}),
                        transform=TransformSpec(position=(sx, 0.62, -1.76)),
                        attach_to="chassis_body",
                    )
                )
                spec.relationships.append(RelationshipSpec(source=tl_name, target="chassis_body", relation=RelationshipType.ATTACHED_TO.value))
            for side, mx in [("left", -0.88), ("right", 0.88)]:
                m_name = f"side_mirror_{side}"
                spec.components.append(
                    ComponentSpec(
                        name=m_name,
                        primitive=PrimitiveType.BEVELED_BOX,
                        material=pmat,
                        dimensions=DimensionsSpec(values={"width": 0.18, "height": 0.11, "depth": 0.14, "bevel": 0.02}),
                        transform=TransformSpec(position=(mx, 0.88, 0.52)),
                        attach_to="chassis_body",
                    )
                )
                spec.relationships.append(RelationshipSpec(source=m_name, target="chassis_body", relation=RelationshipType.ATTACHED_TO.value))

    @classmethod
    def _plan_motorcycle(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material

        spec.components.append(
            ComponentSpec(
                name="frame",
                primitive=PrimitiveType.BOX,
                material=smat,
                dimensions=DimensionsSpec(values={"width": 0.34, "height": 0.46, "depth": 1.35}),
                transform=TransformSpec(position=(0.0, 0.66, 0.0)),
            )
        )
        # Fuel tank
        spec.components.append(
            ComponentSpec(
                name="fuel_tank",
                primitive=PrimitiveType.CAPSULE,
                material=pmat,
                dimensions=DimensionsSpec(values={"radius": 0.20, "height": 0.68}),
                transform=TransformSpec(position=(0.0, 0.96, 0.22), rotation_deg=(75.0, 0.0, 0.0)),
                attach_to="frame",
            )
        )
        # Seat
        spec.components.append(
            ComponentSpec(
                name="seat",
                primitive=PrimitiveType.BOX,
                material=cls._dark_rubber("leather_seat"),
                dimensions=DimensionsSpec(values={"width": 0.30, "height": 0.12, "depth": 0.68}),
                transform=TransformSpec(position=(0.0, 0.88, -0.34), rotation_deg=(-8.0, 0.0, 0.0)),
                attach_to="frame",
            )
        )
        # Front fork & handlebars
        spec.components.append(
            ComponentSpec(
                name="front_fork",
                primitive=PrimitiveType.CYLINDER,
                material=cls._chrome_metal("fork"),
                dimensions=DimensionsSpec(values={"radius": 0.045, "height": 0.98}),
                transform=TransformSpec(position=(0.0, 0.78, 0.74), rotation_deg=(-24.0, 0.0, 0.0)),
                attach_to="frame",
            )
        )
        spec.components.append(
            ComponentSpec(
                name="handlebars",
                primitive=PrimitiveType.CURVED_TUBE,
                material=smat,
                dimensions=DimensionsSpec(values={"radius": 0.03}),
                control_points=[(-0.42, 1.18, 0.46), (-0.18, 1.22, 0.56), (0.18, 1.22, 0.56), (0.42, 1.18, 0.46)],
                attach_to="front_fork",
            )
        )
        cls._add_wheel_assembly(spec, "front_wheel", (0.0, 0.40, 0.94), 0.34, 0.09, "front_fork", axis_x=True)
        cls._add_wheel_assembly(spec, "rear_wheel", (0.0, 0.40, -0.82), 0.34, 0.10, "frame", axis_x=True)
        spec.relationships.extend([
            RelationshipSpec(source="fuel_tank", target="frame", relation="mounted_on_top"),
            RelationshipSpec(source="seat", target="frame", relation="mounted_on_top"),
            RelationshipSpec(source="front_fork", target="frame", relation="mounted_front"),
            RelationshipSpec(source="handlebars", target="front_fork", relation="attached_to_top"),
        ])

    @classmethod
    def _plan_passenger_airplane(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material

        # Fuselage
        spec.components.append(
            ComponentSpec(
                name="fuselage",
                primitive=PrimitiveType.CAPSULE,
                material=pmat,
                dimensions=DimensionsSpec(values={"radius": 0.38, "height": 3.80}),
                transform=TransformSpec(position=(0.0, 0.85, 0.0), rotation_deg=(90.0, 0.0, 0.0)),
            )
        )
        # Swept main wings
        for side, sign in [("left", -1.0), ("right", 1.0)]:
            wname = f"wing_{side}"
            ename = f"engine_{side}"
            spec.components.append(
                ComponentSpec(
                    name=wname,
                    primitive=PrimitiveType.BOX,
                    material=pmat,
                    dimensions=DimensionsSpec(values={"width": 1.85, "height": 0.06, "depth": 0.62}),
                    transform=TransformSpec(position=(sign * 1.12, 0.78, -0.05), rotation_deg=(0.0, sign * -18.0, sign * 4.0)),
                    attach_to="fuselage",
                )
            )
            spec.components.append(
                ComponentSpec(
                    name=ename,
                    primitive=PrimitiveType.TUBE,
                    material=smat,
                    dimensions=DimensionsSpec(values={"outer_radius": 0.15, "inner_radius": 0.10, "height": 0.48}),
                    transform=TransformSpec(position=(sign * 0.85, 0.62, 0.15), rotation_deg=(90.0, 0.0, 0.0)),
                    attach_to=wname,
                )
            )
            spec.relationships.extend([
                RelationshipSpec(source=wname, target="fuselage", relation="attached_to"),
                RelationshipSpec(source=ename, target=wname, relation="slung_under"),
            ])

        # Vertical tail stabilizer & horizontal tailplane
        spec.components.append(
            ComponentSpec(
                name="vertical_tail",
                primitive=PrimitiveType.EXTRUDED_PROFILE,
                material=smat,
                dimensions=DimensionsSpec(values={"depth": 0.06}),
                profile_2d=[(-0.35, 0.0), (0.30, 0.0), (-0.15, 0.72), (-0.42, 0.72)],
                transform=TransformSpec(position=(0.0, 1.12, -1.55), rotation_deg=(0.0, 90.0, 0.0)),
                attach_to="fuselage",
            )
        )
        spec.components.append(
            ComponentSpec(
                name="horizontal_tailplane",
                primitive=PrimitiveType.BOX,
                material=pmat,
                dimensions=DimensionsSpec(values={"width": 1.35, "height": 0.04, "depth": 0.36}),
                transform=TransformSpec(position=(0.0, 0.96, -1.62)),
                attach_to="fuselage",
            )
        )
        spec.relationships.extend([
            RelationshipSpec(source="vertical_tail", target="fuselage", relation="mounted_rear_top"),
            RelationshipSpec(source="horizontal_tailplane", target="fuselage", relation="mounted_rear"),
        ])

    # ------------------------------------------------------------------
    # ARCHITECTURE
    # ------------------------------------------------------------------

    @classmethod
    def _plan_residential_house(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material
        wall_w, wall_h, wall_d = 2.4, 1.55, 2.0

        spec.components.append(
            ComponentSpec(
                name="walls",
                primitive=PrimitiveType.BOX,
                material=pmat,
                dimensions=DimensionsSpec(values={"width": wall_w, "height": wall_h, "depth": wall_d}),
                transform=TransformSpec(position=(0.0, wall_h / 2.0, 0.0)),
            )
        )
        # Pitched gable roof with overhang
        roof_poly = [(-1.42, 0.0), (1.42, 0.0), (0.0, 0.96)]
        spec.components.append(
            ComponentSpec(
                name="pitched_roof",
                primitive=PrimitiveType.EXTRUDED_PROFILE,
                material=MaterialSpec(name="roof_shingles", category="concrete", base_color_rgb=(0.48, 0.22, 0.18), metallic=0.05, roughness=0.82),
                dimensions=DimensionsSpec(values={"depth": 2.36}),
                profile_2d=roof_poly,
                transform=TransformSpec(position=(0.0, wall_h, 0.0)),
                attach_to="walls",
            )
        )
        # Chimney
        spec.components.append(
            ComponentSpec(
                name="chimney",
                primitive=PrimitiveType.BOX,
                material=smat,
                dimensions=DimensionsSpec(values={"width": 0.28, "height": 0.85, "depth": 0.28}),
                transform=TransformSpec(position=(0.68, wall_h + 0.55, -0.42)),
                attach_to="pitched_roof",
            )
        )
        # Front door
        spec.components.append(
            ComponentSpec(
                name="front_door",
                primitive=PrimitiveType.BOX,
                material=MaterialSpec(name="wood_door", category="wood", base_color_rgb=(0.42, 0.25, 0.14), metallic=0.02, roughness=0.65),
                dimensions=DimensionsSpec(values={"width": 0.44, "height": 0.88, "depth": 0.08}),
                transform=TransformSpec(position=(0.0, 0.44, wall_d / 2.0 + 0.02)),
                attach_to="walls",
            )
        )
        # Windows with framed cutout surrounds
        for side, wx in [("left", -0.68), ("right", 0.68)]:
            wname = f"window_{side}"
            fname = f"window_frame_{side}"
            spec.components.append(
                ComponentSpec(
                    name=wname,
                    primitive=PrimitiveType.BOX,
                    material=cls._glass_mat(wname),
                    dimensions=DimensionsSpec(values={"width": 0.42, "height": 0.42, "depth": 0.06}),
                    transform=TransformSpec(position=(wx, 0.86, wall_d / 2.0 + 0.02)),
                    attach_to="walls",
                )
            )
            spec.relationships.append(RelationshipSpec(source=wname, target="walls", relation="inset_on"))
            if cls._complexity(spec) in {"medium", "high"}:
                spec.components.append(
                    ComponentSpec(
                        name=fname,
                        primitive=PrimitiveType.CUTOUT_PANEL,
                        material=MaterialSpec(name=fname, category="wood", base_color_rgb=(0.90, 0.90, 0.88), metallic=0.0, roughness=0.55),
                        dimensions=DimensionsSpec(values={"width": 0.52, "height": 0.52, "thickness": 0.08, "cutout_width": 0.38, "cutout_height": 0.38}),
                        transform=TransformSpec(position=(wx, 0.86, wall_d / 2.0 + 0.025)),
                        attach_to=wname,
                    )
                )
                spec.relationships.append(RelationshipSpec(source=fname, target=wname, relation=RelationshipType.SURROUNDING.value))

        if spec.feature_flags.get("porch"):
            spec.components.append(
                ComponentSpec(
                    name="front_porch_deck",
                    primitive=PrimitiveType.BOX,
                    material=smat,
                    dimensions=DimensionsSpec(values={"width": 1.6, "height": 0.12, "depth": 0.65}),
                    transform=TransformSpec(position=(0.0, 0.06, wall_d / 2.0 + 0.32)),
                    attach_to="walls",
                )
            )
            spec.relationships.append(RelationshipSpec(source="front_porch_deck", target="walls", relation="attached_front"))

        if cls._complexity(spec) == "high":
            spec.components.append(
                ComponentSpec(
                    name="door_handle",
                    primitive=PrimitiveType.SPHERE,
                    material=cls._chrome_metal("door_knob"),
                    dimensions=DimensionsSpec(values={"radius": 0.04}),
                    transform=TransformSpec(position=(0.14, 0.44, wall_d / 2.0 + 0.07)),
                    attach_to="front_door",
                )
            )
            spec.relationships.append(RelationshipSpec(source="door_handle", target="front_door", relation=RelationshipType.ATTACHED_TO.value))

        spec.relationships.extend([
            RelationshipSpec(source="pitched_roof", target="walls", relation="caps"),
            RelationshipSpec(source="chimney", target="pitched_roof", relation="mounted_on"),
            RelationshipSpec(source="front_door", target="walls", relation="mounted_front"),
        ])

    @classmethod
    def _plan_observation_tower(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material

        spec.components.append(
            ComponentSpec(
                name="plinth_base",
                primitive=PrimitiveType.CYLINDER,
                material=smat,
                dimensions=DimensionsSpec(values={"radius": 0.92, "height": 0.25}),
                transform=TransformSpec(position=(0.0, 0.125, 0.0)),
            )
        )
        spec.components.append(
            ComponentSpec(
                name="tower_shaft",
                primitive=PrimitiveType.TRUNCATED_CONE,
                material=pmat,
                dimensions=DimensionsSpec(values={"bottom_radius": 0.68, "top_radius": 0.48, "height": 2.60}),
                transform=TransformSpec(position=(0.0, 1.55, 0.0)),
                attach_to="plinth_base",
            )
        )
        spec.components.append(
            ComponentSpec(
                name="observation_deck",
                primitive=PrimitiveType.CYLINDER,
                material=cls._glass_mat("deck_glass"),
                dimensions=DimensionsSpec(values={"radius": 0.85, "height": 0.42}),
                transform=TransformSpec(position=(0.0, 2.98, 0.0)),
                attach_to="tower_shaft",
            )
        )
        spec.components.append(
            ComponentSpec(
                name="deck_roof",
                primitive=PrimitiveType.CONE,
                material=smat,
                dimensions=DimensionsSpec(values={"radius": 0.94, "height": 0.55}),
                transform=TransformSpec(position=(0.0, 3.45, 0.0)),
                attach_to="observation_deck",
            )
        )
        spec.components.append(
            ComponentSpec(
                name="spire",
                primitive=PrimitiveType.CYLINDER,
                material=cls._chrome_metal("spire_mast"),
                dimensions=DimensionsSpec(values={"radius": 0.04, "height": 0.65}),
                transform=TransformSpec(position=(0.0, 3.98, 0.0)),
                attach_to="deck_roof",
            )
        )
        spec.relationships.extend([
            RelationshipSpec(source="tower_shaft", target="plinth_base", relation="stands_on"),
            RelationshipSpec(source="observation_deck", target="tower_shaft", relation="mounted_on_top"),
            RelationshipSpec(source="deck_roof", target="observation_deck", relation="caps"),
            RelationshipSpec(source="spire", target="deck_roof", relation="mounted_on_top"),
        ])

    @classmethod
    def _plan_suspension_bridge(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material

        # Roadway deck
        spec.components.append(
            ComponentSpec(
                name="road_deck",
                primitive=PrimitiveType.BOX,
                material=smat,
                dimensions=DimensionsSpec(values={"width": 4.80, "height": 0.16, "depth": 0.95}),
                transform=TransformSpec(position=(0.0, 0.55, 0.0)),
            )
        )
        # Two main H-pylon towers
        for idx, px in enumerate([-1.35, 1.35]):
            for side, pz in [("f", 0.42), ("b", -0.42)]:
                tname = f"pylon_{idx+1}_{side}"
                spec.components.append(
                    ComponentSpec(
                        name=tname,
                        primitive=PrimitiveType.BOX,
                        material=pmat,
                        dimensions=DimensionsSpec(values={"width": 0.18, "height": 2.15, "depth": 0.18}),
                        transform=TransformSpec(position=(px, 1.075, pz)),
                        attach_to="road_deck",
                    )
                )
                spec.relationships.append(RelationshipSpec(source=tname, target="road_deck", relation="supports"))
            cross_name = f"pylon_crossbar_{idx+1}"
            spec.components.append(
                ComponentSpec(
                    name=cross_name,
                    primitive=PrimitiveType.BOX,
                    material=pmat,
                    dimensions=DimensionsSpec(values={"width": 0.16, "height": 0.14, "depth": 0.98}),
                    transform=TransformSpec(position=(px, 1.98, 0.0)),
                    attach_to=f"pylon_{idx+1}_f",
                )
            )
            spec.relationships.append(RelationshipSpec(source=cross_name, target=f"pylon_{idx+1}_f", relation="connects"))

        # Twin parabolic suspension cables
        for side, pz in [("front", 0.42), ("back", -0.42)]:
            cname = f"main_cable_{side}"
            spec.components.append(
                ComponentSpec(
                    name=cname,
                    primitive=PrimitiveType.CURVED_TUBE,
                    material=cls._chrome_metal(cname),
                    dimensions=DimensionsSpec(values={"radius": 0.032}),
                    control_points=[
                        (-2.35, 0.62, pz),
                        (-1.35, 2.10, pz),
                        (0.0, 0.88, pz),
                        (1.35, 2.10, pz),
                        (2.35, 0.62, pz),
                    ],
                    attach_to="road_deck",
                )
            )
            spec.relationships.append(RelationshipSpec(source=cname, target="road_deck", relation="suspends"))

    @classmethod
    def _plan_commercial_building(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material

        spec.components.append(
            ComponentSpec(
                name="podium_lobby",
                primitive=PrimitiveType.BOX,
                material=smat,
                dimensions=DimensionsSpec(values={"width": 2.20, "height": 0.55, "depth": 1.80}),
                transform=TransformSpec(position=(0.0, 0.275, 0.0)),
            )
        )
        spec.components.append(
            ComponentSpec(
                name="main_curtain_tower",
                primitive=PrimitiveType.BOX,
                material=pmat,
                dimensions=DimensionsSpec(values={"width": 1.65, "height": 2.85, "depth": 1.45}),
                transform=TransformSpec(position=(0.0, 1.975, 0.0)),
                attach_to="podium_lobby",
            )
        )
        spec.components.append(
            ComponentSpec(
                name="mechanical_penthouse",
                primitive=PrimitiveType.BOX,
                material=smat,
                dimensions=DimensionsSpec(values={"width": 1.05, "height": 0.36, "depth": 0.95}),
                transform=TransformSpec(position=(0.0, 3.58, 0.0)),
                attach_to="main_curtain_tower",
            )
        )
        spec.relationships.extend([
            RelationshipSpec(source="main_curtain_tower", target="podium_lobby", relation="rises_from"),
            RelationshipSpec(source="mechanical_penthouse", target="main_curtain_tower", relation="mounted_on_top"),
        ])

    # ------------------------------------------------------------------
    # EVERYDAY OBJECTS
    # ------------------------------------------------------------------

    @classmethod
    def _plan_bottle(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material

        spec.components.append(
            ComponentSpec(
                name="bottle_body",
                primitive=PrimitiveType.CYLINDER,
                material=pmat,
                dimensions=DimensionsSpec(values={"radius": 0.36, "height": 1.35}),
                transform=TransformSpec(position=(0.0, 0.675, 0.0)),
            )
        )
        spec.components.append(
            ComponentSpec(
                name="shoulder_taper",
                primitive=PrimitiveType.TRUNCATED_CONE,
                material=pmat,
                dimensions=DimensionsSpec(values={"bottom_radius": 0.36, "top_radius": 0.14, "height": 0.32}),
                transform=TransformSpec(position=(0.0, 1.51, 0.0)),
                attach_to="bottle_body",
            )
        )
        spec.components.append(
            ComponentSpec(
                name="neck",
                primitive=PrimitiveType.CYLINDER,
                material=pmat,
                dimensions=DimensionsSpec(values={"radius": 0.14, "height": 0.16}),
                transform=TransformSpec(position=(0.0, 1.75, 0.0)),
                attach_to="shoulder_taper",
            )
        )
        spec.components.append(
            ComponentSpec(
                name="screw_cap",
                primitive=PrimitiveType.CYLINDER,
                material=smat,
                dimensions=DimensionsSpec(values={"radius": 0.16, "height": 0.18}),
                transform=TransformSpec(position=(0.0, 1.90, 0.0)),
                attach_to="neck",
            )
        )
        spec.relationships.extend([
            RelationshipSpec(source="shoulder_taper", target="bottle_body", relation="tapers_from"),
            RelationshipSpec(source="neck", target="shoulder_taper", relation="extends_from"),
            RelationshipSpec(source="screw_cap", target="neck", relation="caps"),
        ])

    @classmethod
    def _plan_mug(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material

        # Hollow mug wall + solid base floor
        spec.components.append(
            ComponentSpec(
                name="mug_wall",
                primitive=PrimitiveType.TUBE,
                material=pmat,
                dimensions=DimensionsSpec(values={"outer_radius": 0.44, "inner_radius": 0.37, "height": 0.96}),
                transform=TransformSpec(position=(0.0, 0.52, 0.0)),
            )
        )
        spec.components.append(
            ComponentSpec(
                name="mug_bottom",
                primitive=PrimitiveType.CYLINDER,
                material=pmat,
                dimensions=DimensionsSpec(values={"radius": 0.44, "height": 0.08}),
                transform=TransformSpec(position=(0.0, 0.04, 0.0)),
                attach_to="mug_wall",
            )
        )
        spec.components.append(
            ComponentSpec(
                name="handle",
                primitive=PrimitiveType.CURVED_TUBE,
                material=smat if spec.feature_flags.get("curved") else pmat,
                dimensions=DimensionsSpec(values={"radius": 0.065}),
                control_points=[
                    (0.40, 0.80, 0.0),
                    (0.76, 0.76, 0.0),
                    (0.78, 0.52, 0.0),
                    (0.74, 0.28, 0.0),
                    (0.40, 0.24, 0.0),
                ],
                attach_to="mug_wall",
            )
        )
        spec.relationships.extend([
            RelationshipSpec(source="mug_bottom", target="mug_wall", relation="seals_bottom"),
            RelationshipSpec(source="handle", target="mug_wall", relation="attached_to_side"),
        ])

    @classmethod
    def _plan_backpack(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material

        spec.components.append(
            ComponentSpec(
                name="main_pack",
                primitive=PrimitiveType.BOX,
                material=pmat,
                dimensions=DimensionsSpec(values={"width": 0.96, "height": 1.32, "depth": 0.52}),
                transform=TransformSpec(position=(0.0, 0.66, 0.0)),
            )
        )
        spec.components.append(
            ComponentSpec(
                name="front_pocket",
                primitive=PrimitiveType.BOX,
                material=smat,
                dimensions=DimensionsSpec(values={"width": 0.78, "height": 0.66, "depth": 0.18}),
                transform=TransformSpec(position=(0.0, 0.42, 0.34)),
                attach_to="main_pack",
            )
        )
        spec.components.append(
            ComponentSpec(
                name="top_carry_loop",
                primitive=PrimitiveType.CURVED_TUBE,
                material=smat,
                dimensions=DimensionsSpec(values={"radius": 0.038}),
                control_points=[(-0.14, 1.30, -0.05), (0.0, 1.52, -0.05), (0.14, 1.30, -0.05)],
                attach_to="main_pack",
            )
        )
        for side, sx in [("left", -0.28), ("right", 0.28)]:
            sname = f"shoulder_strap_{side}"
            spec.components.append(
                ComponentSpec(
                    name=sname,
                    primitive=PrimitiveType.CURVED_TUBE,
                    material=smat,
                    dimensions=DimensionsSpec(values={"radius": 0.048}),
                    control_points=[
                        (sx, 1.22, -0.24),
                        (sx * 1.1, 0.92, -0.44),
                        (sx * 1.1, 0.42, -0.44),
                        (sx, 0.16, -0.24),
                    ],
                    attach_to="main_pack",
                )
            )
            spec.relationships.append(RelationshipSpec(source=sname, target="main_pack", relation="attached_rear"))
        spec.relationships.extend([
            RelationshipSpec(source="front_pocket", target="main_pack", relation="mounted_front"),
            RelationshipSpec(source="top_carry_loop", target="main_pack", relation="mounted_on_top"),
        ])

    @classmethod
    def _plan_wall_clock(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material

        # Outer circular bezel frame
        spec.components.append(
            ComponentSpec(
                name="clock_bezel",
                primitive=PrimitiveType.TUBE,
                material=pmat,
                dimensions=DimensionsSpec(values={"outer_radius": 0.78, "inner_radius": 0.68, "height": 0.14}),
                transform=TransformSpec(position=(0.0, 0.80, 0.0), rotation_deg=(90.0, 0.0, 0.0)),
            )
        )
        # Dial face
        spec.components.append(
            ComponentSpec(
                name="dial_face",
                primitive=PrimitiveType.CYLINDER,
                material=MaterialSpec(name="clock_dial", category="ceramic", base_color_rgb=(0.94, 0.93, 0.90), metallic=0.0, roughness=0.40),
                dimensions=DimensionsSpec(values={"radius": 0.69, "height": 0.06}),
                transform=TransformSpec(position=(0.0, 0.80, -0.02), rotation_deg=(90.0, 0.0, 0.0)),
                attach_to="clock_bezel",
            )
        )
        # Hour hand & minute hand
        spec.components.append(
            ComponentSpec(
                name="hour_hand",
                primitive=PrimitiveType.BOX,
                material=smat,
                dimensions=DimensionsSpec(values={"width": 0.05, "height": 0.36, "depth": 0.03}),
                transform=TransformSpec(position=(0.11, 0.91, 0.035), rotation_deg=(0.0, 0.0, -45.0)),
                attach_to="dial_face",
            )
        )
        spec.components.append(
            ComponentSpec(
                name="minute_hand",
                primitive=PrimitiveType.BOX,
                material=smat,
                dimensions=DimensionsSpec(values={"width": 0.035, "height": 0.54, "depth": 0.03}),
                transform=TransformSpec(position=(0.0, 1.04, 0.05)),
                attach_to="dial_face",
            )
        )
        spec.components.append(
            ComponentSpec(
                name="center_pin",
                primitive=PrimitiveType.CYLINDER,
                material=cls._chrome_metal("clock_pin"),
                dimensions=DimensionsSpec(values={"radius": 0.05, "height": 0.08}),
                transform=TransformSpec(position=(0.0, 0.80, 0.045), rotation_deg=(90.0, 0.0, 0.0)),
                attach_to="dial_face",
            )
        )
        if cls._complexity(spec) == "high":
            # 12 hour tick markers + 12 intermediate minute markers around the dial
            for h in range(12):
                ang = math.radians(h * 30.0)
                tx = math.sin(ang) * 0.56
                ty = 0.80 + math.cos(ang) * 0.56
                tname = f"hour_marker_{h+1}"
                spec.components.append(
                    ComponentSpec(
                        name=tname,
                        primitive=PrimitiveType.BOX,
                        material=smat,
                        dimensions=DimensionsSpec(values={"width": 0.035, "height": 0.09, "depth": 0.02}),
                        transform=TransformSpec(position=(tx, ty, 0.025), rotation_deg=(0.0, 0.0, -h * 30.0)),
                        attach_to="dial_face",
                    )
                )
                spec.relationships.append(RelationshipSpec(source=tname, target="dial_face", relation=RelationshipType.ATTACHED_TO.value))

                m_ang = math.radians(h * 30.0 + 15.0)
                mx = math.sin(m_ang) * 0.58
                my = 0.80 + math.cos(m_ang) * 0.58
                mname = f"minute_marker_{h+1}"
                spec.components.append(
                    ComponentSpec(
                        name=mname,
                        primitive=PrimitiveType.BOX,
                        material=smat,
                        dimensions=DimensionsSpec(values={"width": 0.018, "height": 0.045, "depth": 0.015}),
                        transform=TransformSpec(position=(mx, my, 0.024), rotation_deg=(0.0, 0.0, -(h * 30.0 + 15.0))),
                        attach_to="dial_face",
                    )
                )
                spec.relationships.append(RelationshipSpec(source=mname, target="dial_face", relation=RelationshipType.ATTACHED_TO.value))
        spec.relationships.extend([
            RelationshipSpec(source="dial_face", target="clock_bezel", relation="inset_in"),
            RelationshipSpec(source="hour_hand", target="dial_face", relation="mounted_on"),
            RelationshipSpec(source="minute_hand", target="dial_face", relation="mounted_on"),
            RelationshipSpec(source="center_pin", target="dial_face", relation="centered_on"),
        ])

    # ------------------------------------------------------------------
    # GEOLOGY / LEGACY COMPATIBILITY
    # ------------------------------------------------------------------

    @classmethod
    def _plan_crystal_cluster(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material
        spec.components.append(
            ComponentSpec(
                name="mineral_base",
                primitive=PrimitiveType.CYLINDER,
                material=smat,
                dimensions=DimensionsSpec(values={"radius": 0.72, "height": 0.24}),
                transform=TransformSpec(position=(0.0, 0.12, 0.0)),
                detail_params={"sections": 8},
            )
        )
        spires = [
            ("crystal_spire_main", (0.0, 0.95, 0.0), (0.0, 0.0, 0.0), 0.24, 1.50),
            ("crystal_spire_1", (0.28, 0.68, 0.18), (18.0, 0.0, -22.0), 0.15, 0.95),
            ("crystal_spire_2", (-0.26, 0.64, 0.14), (14.0, 0.0, 24.0), 0.14, 0.90),
            ("crystal_spire_3", (0.04, 0.60, -0.28), (-20.0, 0.0, 8.0), 0.13, 0.85),
        ]
        for cname, pos, rot, rad, h in spires:
            spec.components.append(
                ComponentSpec(
                    name=cname,
                    primitive=PrimitiveType.TRUNCATED_CONE,
                    material=pmat,
                    dimensions=DimensionsSpec(values={"bottom_radius": rad, "top_radius": rad * 0.18, "height": h}),
                    transform=TransformSpec(position=pos, rotation_deg=rot),
                    detail_params={"sections": 6},
                    attach_to="mineral_base",
                )
            )
            spec.relationships.append(RelationshipSpec(source=cname, target="mineral_base", relation="grows_from"))

    @classmethod
    def _plan_helmet(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        smat = spec.secondary_material
        spec.components.append(
            ComponentSpec(
                name="helmet_shell",
                primitive=PrimitiveType.SPHERE,
                material=pmat,
                dimensions=DimensionsSpec(values={"radius": 0.68}),
                transform=TransformSpec(position=(0.0, 0.72, 0.0), scale=(0.95, 1.05, 1.08)),
            )
        )
        spec.components.append(
            ComponentSpec(
                name="visor_shield",
                primitive=PrimitiveType.BOX,
                material=cls._emissive_mat("visor_optics", (0.14, 0.86, 0.96)),
                dimensions=DimensionsSpec(values={"width": 0.78, "height": 0.24, "depth": 0.26}),
                transform=TransformSpec(position=(0.0, 0.74, 0.62)),
                attach_to="helmet_shell",
            )
        )
        for side, sx in [("left", -0.64), ("right", 0.64)]:
            pname = f"ear_module_{side}"
            spec.components.append(
                ComponentSpec(
                    name=pname,
                    primitive=PrimitiveType.CYLINDER,
                    material=smat,
                    dimensions=DimensionsSpec(values={"radius": 0.18, "height": 0.12}),
                    transform=TransformSpec(position=(sx, 0.66, 0.0), rotation_deg=(0.0, 0.0, 90.0)),
                    attach_to="helmet_shell",
                )
            )
            spec.relationships.append(RelationshipSpec(source=pname, target="helmet_shell", relation="mounted_on"))
        spec.relationships.append(RelationshipSpec(source="visor_shield", target="helmet_shell", relation="mounted_front"))

    # ------------------------------------------------------------------
    # GEM-06 Hierarchical Multi-Component Showcase Planners
    # ------------------------------------------------------------------

    @classmethod
    def _promote_to_hierarchy(cls, spec: ObjectSpecification) -> None:
        """Promotes flat showcase components (dslr_camera, quadrotor_drone) into a nested AssemblySpec tree."""
        if spec.object_name == "dslr_camera":
            body_comps, lens_comps, ctrl_comps = [], [], []
            for c in spec.components:
                if "lens" in c.name:
                    lens_comps.append(c)
                elif any(k in c.name for k in ("shutter", "dial", "viewfinder", "display", "screen", "flash")):
                    ctrl_comps.append(c)
                else:
                    body_comps.append(c)
            children: List[AssemblySpec] = []
            if body_comps:
                children.append(AssemblySpec(id="camera_body_assembly", name="CameraBodyAssembly", parent_id="dslr_camera_root", components=body_comps))
            if lens_comps:
                children.append(AssemblySpec(id="lens_assembly", name="InterchangeableLensAssembly", parent_id="dslr_camera_root", components=lens_comps))
            if ctrl_comps:
                children.append(AssemblySpec(id="controls_assembly", name="ControlsAndDisplayAssembly", parent_id="dslr_camera_root", components=ctrl_comps))
            spec.root_assembly = AssemblySpec(id="dslr_camera_root", name="DSLR_Camera", child_assemblies=children)
        elif spec.object_name == "quadrotor_drone":
            airframe, propulsion, payload, gear = [], [], [], []
            for c in spec.components:
                if any(k in c.name for k in ("arm_", "motor_", "propeller_", "rotor")):
                    propulsion.append(c)
                elif any(k in c.name for k in ("camera", "gimbal", "battery", "sensor")):
                    payload.append(c)
                elif "skid" in c.name or "gear" in c.name or "landing" in c.name:
                    gear.append(c)
                else:
                    airframe.append(c)
            children = []
            if airframe:
                children.append(AssemblySpec(id="airframe_assembly", name="AirframeAssembly", parent_id="quadrotor_root", components=airframe))
            if propulsion:
                children.append(AssemblySpec(id="propulsion_assembly", name="PropulsionAssembly", parent_id="quadrotor_root", components=propulsion))
            if payload:
                children.append(AssemblySpec(id="payload_assembly", name="GimbalAndBatteryAssembly", parent_id="quadrotor_root", components=payload))
            if gear:
                children.append(AssemblySpec(id="landing_gear_assembly", name="LandingGearAssembly", parent_id="quadrotor_root", components=gear))
            spec.root_assembly = AssemblySpec(id="quadrotor_root", name="AutonomousQuadrotor", child_assemblies=children)

    @classmethod
    def _plan_inspection_robot(cls, spec: ObjectSpecification) -> None:
        pmat = spec.primary_material
        if pmat.category == "plastic":
            pmat = MaterialSpec(name="robot_alu", category="brushed_aluminium", base_color_rgb=(0.74, 0.77, 0.80), metallic=0.86, roughness=0.30)

        # 1. Chassis Assembly (+ nested Battery Pack & Mounting Brackets)
        chassis_plate = ComponentSpec(
            id="chassis_main_frame",
            name="chassis_main_frame",
            primitive=PrimitiveType.BEVELED_BOX,
            material=pmat,
            dimensions=DimensionsSpec(values={"width": 1.24, "height": 0.24, "depth": 1.84, "bevel": 0.03}),
            transform=TransformSpec(position=(0.0, 0.44, 0.0)),
        )
        bat_asm, bat_rels = SubassemblyLibrary.battery_pack(
            assembly_id="battery_assembly",
            name="BatteryAssembly",
            width=0.52,
            height=0.18,
            depth=0.40,
            transform=TransformSpec(position=(0.0, 0.65, -0.45)),
            parent_id="chassis_assembly",
        )
        brk_l, brk_l_rels = SubassemblyLibrary.bracket_assembly(
            assembly_id="bracket_left",
            name="MountingBracketLeft",
            size=0.18,
            transform=TransformSpec(position=(-0.44, 0.58, 0.45)),
            parent_id="chassis_assembly",
        )
        brk_r, brk_r_rels = SubassemblyLibrary.bracket_assembly(
            assembly_id="bracket_right",
            name="MountingBracketRight",
            size=0.18,
            transform=TransformSpec(position=(0.44, 0.58, 0.45)),
            parent_id="chassis_assembly",
        )
        chassis_asm = AssemblySpec(
            id="chassis_assembly",
            name="ChassisAssembly",
            parent_id="inspection_robot_root",
            components=[chassis_plate],
            child_assemblies=[bat_asm, brk_l, brk_r],
        )

        # 2. Mobility Assembly (4 instanced rubber wheels + hubs + suspension struts)
        mob_asm, mob_rels = SubassemblyLibrary.four_wheel_arrangement(
            assembly_id="mobility_assembly",
            name="MobilityAssembly",
            track_width=1.42,
            wheelbase=1.34,
            wheel_radius=0.22,
            tire_thickness=0.08,
            parent_id="inspection_robot_root",
        )

        # 3. Vision Assembly (2 horizontally aligned front cameras)
        cam_l, cam_l_rels = SubassemblyLibrary.camera_module(
            assembly_id="front_camera_left",
            name="FrontCameraLeft",
            width=0.18,
            transform=TransformSpec(position=(-0.28, 0.58, 0.94)),
            parent_id="vision_assembly",
        )
        cam_r, cam_r_rels = SubassemblyLibrary.camera_module(
            assembly_id="front_camera_right",
            name="FrontCameraRight",
            width=0.18,
            transform=TransformSpec(position=(0.28, 0.58, 0.94)),
            parent_id="vision_assembly",
        )
        vision_asm = AssemblySpec(
            id="vision_assembly",
            name="VisionAssembly",
            parent_id="inspection_robot_root",
            child_assemblies=[cam_l, cam_r],
        )

        # 4. Sensor Assembly (rotating mast + LiDAR housing)
        mast = ComponentSpec(
            id="lidar_rotating_mast",
            name="lidar_rotating_mast",
            primitive=PrimitiveType.CYLINDER,
            material=cls._chrome_metal("mast_steel"),
            dimensions=DimensionsSpec(values={"radius": 0.055, "height": 0.44}),
            transform=TransformSpec(position=(0.0, 0.78, 0.25)),
        )
        lidar_mod, lidar_rels = SubassemblyLibrary.sensor_module(
            assembly_id="lidar_sensor_module",
            name="LiDARHousing",
            radius=0.14,
            height=0.15,
            transform=TransformSpec(position=(0.0, 1.07, 0.25)),
            parent_id="sensor_assembly",
        )
        sensor_asm = AssemblySpec(
            id="sensor_assembly",
            name="SensorAssembly",
            parent_id="inspection_robot_root",
            components=[mast],
            child_assemblies=[lidar_mod],
        )

        spec.root_assembly = AssemblySpec(
            id="inspection_robot_root",
            name="IndustrialInspectionRobot",
            child_assemblies=[chassis_asm, mob_asm, vision_asm, sensor_asm],
        )
        spec.relationships.extend(bat_rels + brk_l_rels + brk_r_rels + mob_rels + cam_l_rels + cam_r_rels + lidar_rels)
        spec.relationships.extend([
            RelationshipSpec(source="battery_assembly_enclosure", target="chassis_main_frame", relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source="bracket_left_base_plate", target="chassis_main_frame", relation=RelationshipType.FIXED_TO.value),
            RelationshipSpec(source="bracket_right_base_plate", target="chassis_main_frame", relation=RelationshipType.FIXED_TO.value),
            RelationshipSpec(source="front_camera_left_housing", target="chassis_main_frame", relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source="front_camera_right_housing", target="chassis_main_frame", relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source="front_camera_right_housing", target="front_camera_left_housing", relation=RelationshipType.ALIGNED_WITH.value),
            RelationshipSpec(source="lidar_rotating_mast", target="chassis_main_frame", relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source="lidar_sensor_module_housing", target="lidar_rotating_mast", relation=RelationshipType.ROTATES_AROUND.value),
        ])
        for tag in ("front_left", "front_right", "rear_left", "rear_right"):
            spec.relationships.append(
                RelationshipSpec(source=f"mobility_assembly_{tag}_strut", target="chassis_main_frame", relation=RelationshipType.ATTACHED_TO.value)
            )

    @classmethod
    def _plan_cnc_machine(cls, spec: ObjectSpecification) -> None:
        frame_asm, frame_rels = SubassemblyLibrary.rectangular_frame(
            assembly_id="cnc_frame_assembly",
            name="SteelFrameAssembly",
            width=1.44,
            height=1.10,
            depth=1.40,
            beam=0.08,
            parent_id="cnc_machine_root",
        )
        y_act, y_rels = SubassemblyLibrary.linear_actuator_assembly(
            assembly_id="y_axis_assembly",
            name="YAxisBedAssembly",
            length=1.16,
            transform=TransformSpec(position=(0.0, 0.14, 0.0), rotation_deg=(0.0, 90.0, 0.0)),
            parent_id="cnc_machine_root",
        )
        work_bed = ComponentSpec(
            id="cnc_work_bed",
            name="cnc_work_bed",
            primitive=PrimitiveType.BEVELED_BOX,
            material=cls._chrome_metal("cnc_bed_alu"),
            dimensions=DimensionsSpec(values={"width": 0.92, "height": 0.05, "depth": 0.92, "bevel": 0.01}),
            transform=TransformSpec(position=(0.0, 0.25, 0.0)),
        )
        y_act.components.append(work_bed)

        x_act, x_rels = SubassemblyLibrary.linear_actuator_assembly(
            assembly_id="x_axis_gantry",
            name="XAxisGantryAssembly",
            length=1.28,
            transform=TransformSpec(position=(0.0, 0.86, 0.0)),
            parent_id="cnc_machine_root",
        )

        spindle_housing = ComponentSpec(
            name="z_spindle_housing",
            primitive=PrimitiveType.BEVELED_BOX,
            material=MaterialSpec(name="spindle_alu", category="brushed_aluminium", base_color_rgb=(0.68, 0.72, 0.78), metallic=0.85, roughness=0.28),
            dimensions=DimensionsSpec(values={"width": 0.18, "height": 0.34, "depth": 0.18, "bevel": 0.015}),
            transform=TransformSpec(position=(0.0, 0.82, 0.14)),
        )
        spindle_motor = ComponentSpec(
            name="z_stepper_motor",
            primitive=PrimitiveType.BOX,
            material=MaterialSpec(name="stepper_black", category="plastic", base_color_rgb=(0.14, 0.15, 0.17), metallic=0.1, roughness=0.55),
            dimensions=DimensionsSpec(values={"width": 0.14, "height": 0.14, "depth": 0.14}),
            transform=TransformSpec(position=(0.0, 1.06, 0.14)),
        )
        spindle_chuck = ComponentSpec(
            name="z_spindle_chuck",
            primitive=PrimitiveType.CYLINDER,
            material=cls._chrome_metal("chuck_steel"),
            dimensions=DimensionsSpec(values={"radius": 0.045, "height": 0.14}),
            transform=TransformSpec(position=(0.0, 0.58, 0.14)),
        )
        spindle_bit = ComponentSpec(
            name="z_cutting_tool",
            primitive=PrimitiveType.CONE,
            material=cls._chrome_metal("carbide_bit"),
            dimensions=DimensionsSpec(values={"radius": 0.018, "height": 0.12}),
            transform=TransformSpec(position=(0.0, 0.45, 0.14), rotation_deg=(180.0, 0.0, 0.0)),
        )
        z_asm = AssemblySpec(
            id="z_axis_spindle_assembly",
            name="ZAxisSpindleAssembly",
            parent_id="cnc_machine_root",
            components=[spindle_housing, spindle_motor, spindle_chuck, spindle_bit],
        )

        ctrl_box = ComponentSpec(
            name="control_enclosure_box",
            primitive=PrimitiveType.BEVELED_BOX,
            material=MaterialSpec(name="ctrl_steel", category="painted_metal", base_color_rgb=(0.20, 0.23, 0.27), metallic=0.65, roughness=0.42),
            dimensions=DimensionsSpec(values={"width": 0.34, "height": 0.52, "depth": 0.42, "bevel": 0.02}),
            transform=TransformSpec(position=(0.94, 0.28, 0.0)),
        )
        disp_asm, disp_rels = SubassemblyLibrary.display_module(
            assembly_id="cnc_display",
            name="ControlDisplay",
            width=0.24,
            height=0.16,
            transform=TransformSpec(position=(0.94, 0.42, 0.22)),
            parent_id="control_enclosure_assembly",
        )
        ctrl_asm = AssemblySpec(
            id="control_enclosure_assembly",
            name="ControlEnclosureAssembly",
            parent_id="cnc_machine_root",
            components=[ctrl_box],
            child_assemblies=[disp_asm],
        )

        spec.root_assembly = AssemblySpec(
            id="cnc_machine_root",
            name="DesktopCNCMachine",
            child_assemblies=[frame_asm, y_act, x_act, z_asm, ctrl_asm],
        )
        spec.relationships.extend(frame_rels + y_rels + x_rels + disp_rels)
        spec.relationships.extend([
            RelationshipSpec(source="cnc_work_bed", target="y_axis_assembly_carriage", relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source="y_axis_assembly_guide_rail", target="cnc_frame_assembly_base_bed", relation=RelationshipType.FIXED_TO.value),
            RelationshipSpec(source="x_axis_gantry_guide_rail", target="cnc_frame_assembly_top_rail_left", relation=RelationshipType.ATTACHED_TO.value),
            RelationshipSpec(source="x_axis_gantry_guide_rail", target="cnc_frame_assembly_top_rail_right", relation=RelationshipType.ATTACHED_TO.value),
            RelationshipSpec(source="z_spindle_housing", target="x_axis_gantry_carriage", relation=RelationshipType.SLIDES_ALONG.value),
            RelationshipSpec(source="z_stepper_motor", target="z_spindle_housing", relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source="z_spindle_chuck", target="z_spindle_housing", relation=RelationshipType.ATTACHED_TO.value),
            RelationshipSpec(source="z_cutting_tool", target="z_spindle_chuck", relation=RelationshipType.INSERTED_INTO.value),
            RelationshipSpec(source="cnc_display_bezel", target="control_enclosure_box", relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source="control_enclosure_box", target="cnc_frame_assembly_base_bed", relation=RelationshipType.ATTACHED_TO.value),
        ])

    @classmethod
    def _plan_printer_3d(cls, spec: ObjectSpecification) -> None:
        frame_asm, frame_rels = SubassemblyLibrary.rectangular_frame(
            assembly_id="printer_frame_assembly",
            name="PrinterFrameAssembly",
            width=0.96,
            height=1.08,
            depth=0.90,
            beam=0.055,
            parent_id="printer_3d_root",
        )
        print_bed = ComponentSpec(
            name="heated_print_bed",
            primitive=PrimitiveType.BEVELED_BOX,
            material=MaterialSpec(name="pei_bed", category="brushed_aluminium", base_color_rgb=(0.22, 0.24, 0.28), metallic=0.75, roughness=0.35),
            dimensions=DimensionsSpec(values={"width": 0.62, "height": 0.03, "depth": 0.62, "bevel": 0.008}),
            transform=TransformSpec(position=(0.0, 0.16, 0.0)),
        )
        bed_rail = ComponentSpec(
            name="y_bed_rail",
            primitive=PrimitiveType.BOX,
            material=cls._chrome_metal("y_rail_alu"),
            dimensions=DimensionsSpec(values={"width": 0.08, "height": 0.06, "depth": 0.78}),
            transform=TransformSpec(position=(0.0, 0.10, 0.0)),
        )
        bed_asm = AssemblySpec(
            id="print_bed_assembly",
            name="PrintBedAssembly",
            parent_id="printer_3d_root",
            components=[bed_rail, print_bed],
        )

        z_rod_l = ComponentSpec(
            name="z_axis_rod_left",
            primitive=PrimitiveType.CYLINDER,
            material=cls._chrome_metal("z_rod_steel"),
            dimensions=DimensionsSpec(values={"radius": 0.022, "height": 1.08}),
            transform=TransformSpec(position=(-0.45, 0.595, 0.0)),
        )
        z_rod_r = ComponentSpec(
            name="z_axis_rod_right",
            primitive=PrimitiveType.CYLINDER,
            material=cls._chrome_metal("z_rod_steel"),
            dimensions=DimensionsSpec(values={"radius": 0.022, "height": 1.08}),
            transform=TransformSpec(position=(0.45, 0.595, 0.0)),
            instance_of="z_axis_rod_left",
        )
        x_rail = ComponentSpec(
            name="x_gantry_rail",
            primitive=PrimitiveType.BOX,
            material=cls._chrome_metal("x_rail_alu"),
            dimensions=DimensionsSpec(values={"width": 0.86, "height": 0.06, "depth": 0.07}),
            transform=TransformSpec(position=(0.0, 0.72, 0.0)),
        )
        ext_body = ComponentSpec(
            name="extruder_carriage",
            primitive=PrimitiveType.BEVELED_BOX,
            material=MaterialSpec(name="extruder_abs", category="plastic", base_color_rgb=(0.15, 0.16, 0.19), metallic=0.08, roughness=0.52),
            dimensions=DimensionsSpec(values={"width": 0.16, "height": 0.18, "depth": 0.15, "bevel": 0.012}),
            transform=TransformSpec(position=(0.0, 0.72, 0.08)),
        )
        nozzle = ComponentSpec(
            name="hotend_nozzle",
            primitive=PrimitiveType.CONE,
            material=MaterialSpec(name="brass_nozzle", category="metal", base_color_rgb=(0.86, 0.68, 0.24), metallic=0.92, roughness=0.22),
            dimensions=DimensionsSpec(values={"radius": 0.024, "height": 0.08}),
            transform=TransformSpec(position=(0.0, 0.59, 0.08), rotation_deg=(180.0, 0.0, 0.0)),
        )
        fan_asm, fan_rels = SubassemblyLibrary.cooling_fan_assembly(
            assembly_id="hotend_fan",
            name="HotendCoolingFan",
            size=0.14,
            transform=TransformSpec(position=(0.0, 0.72, 0.18)),
            parent_id="x_gantry_assembly",
        )
        gantry_asm = AssemblySpec(
            id="x_gantry_assembly",
            name="XGantryAndExtruderAssembly",
            parent_id="printer_3d_root",
            components=[z_rod_l, z_rod_r, x_rail, ext_body, nozzle],
            child_assemblies=[fan_asm],
        )

        spool_arm = ComponentSpec(
            name="spool_holder_arm",
            primitive=PrimitiveType.BOX,
            material=cls._chrome_metal("spool_arm"),
            dimensions=DimensionsSpec(values={"width": 0.05, "height": 0.24, "depth": 0.05}),
            transform=TransformSpec(position=(-0.45, 1.30, 0.0)),
        )
        spool_ring = ComponentSpec(
            name="filament_spool",
            primitive=PrimitiveType.TORUS,
            material=MaterialSpec(name="pla_filament", category="plastic", base_color_rgb=(0.18, 0.62, 0.88), metallic=0.05, roughness=0.42),
            dimensions=DimensionsSpec(values={"major_radius": 0.16, "minor_radius": 0.055}),
            transform=TransformSpec(position=(-0.45, 1.46, 0.0), rotation_deg=(0.0, 90.0, 0.0)),
        )
        spool_asm = AssemblySpec(
            id="spool_assembly",
            name="FilamentSpoolAssembly",
            parent_id="printer_3d_root",
            components=[spool_arm, spool_ring],
        )

        disp_asm, disp_rels = SubassemblyLibrary.display_module(
            assembly_id="printer_display",
            name="ControlDisplayAssembly",
            width=0.28,
            height=0.16,
            transform=TransformSpec(position=(0.30, 0.14, 0.49), rotation_deg=(-25.0, 0.0, 0.0)),
            parent_id="printer_3d_root",
        )

        spec.root_assembly = AssemblySpec(
            id="printer_3d_root",
            name="Desktop3DPrinter",
            child_assemblies=[frame_asm, bed_asm, gantry_asm, spool_asm, disp_asm],
        )
        spec.relationships.extend(frame_rels + fan_rels + disp_rels)
        spec.relationships.extend([
            RelationshipSpec(source="heated_print_bed", target="y_bed_rail", relation=RelationshipType.SLIDES_ALONG.value),
            RelationshipSpec(source="y_bed_rail", target="printer_frame_assembly_base_bed", relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source="z_axis_rod_left", target="printer_frame_assembly_base_bed", relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source="z_axis_rod_right", target="printer_frame_assembly_base_bed", relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source="x_gantry_rail", target="z_axis_rod_left", relation=RelationshipType.SLIDES_ALONG.value),
            RelationshipSpec(source="x_gantry_rail", target="z_axis_rod_right", relation=RelationshipType.SLIDES_ALONG.value),
            RelationshipSpec(source="extruder_carriage", target="x_gantry_rail", relation=RelationshipType.SLIDES_ALONG.value),
            RelationshipSpec(source="hotend_nozzle", target="extruder_carriage", relation=RelationshipType.ATTACHED_TO.value),
            RelationshipSpec(source="hotend_fan_frame", target="extruder_carriage", relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source="spool_holder_arm", target="printer_frame_assembly_top_rail_left", relation=RelationshipType.MOUNTED_ON.value),
            RelationshipSpec(source="filament_spool", target="spool_holder_arm", relation=RelationshipType.ROTATES_AROUND.value),
            RelationshipSpec(source="printer_display_bezel", target="printer_frame_assembly_base_bed", relation=RelationshipType.MOUNTED_ON.value),
        ])
