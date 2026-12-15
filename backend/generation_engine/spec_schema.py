"""
Structured Object Specification Schema for PolyGen GEM-02.
Defines validated Pydantic v2 models representing interpreted 3D objects,
constituent geometric components, real-world dimensions, materials/finishes,
transforms, and computed spatial relationships.
"""

from __future__ import annotations

import math
from enum import Enum
from typing import Any, Dict, List, Optional, Tuple
from pydantic import BaseModel, Field, field_validator, model_validator


class UnsupportedPromptError(ValueError):
    """Raised when a prompt describes an object outside supported procedural families."""

    def __init__(self, prompt: str, reason: str, supported_families: List[str]):
        self.prompt = prompt
        self.reason = reason
        self.supported_families = supported_families
        super().__init__(
            f"Unsupported prompt '{prompt}': {reason}. "
            f"Supported object families: {', '.join(supported_families)}."
        )


class SpecificationValidationError(ValueError):
    """Raised when an ObjectSpecification fails structural, dimensional, or geometric validation."""


class PrimitiveType(str, Enum):
    BOX = "box"
    BEVELED_BOX = "beveled_box"
    ROUNDED_ENCLOSURE = "rounded_enclosure"
    CYLINDER = "cylinder"
    SPHERE = "sphere"
    CONE = "cone"
    TRUNCATED_CONE = "truncated_cone"
    HOLLOW_TRUNCATED_CONE = "hollow_truncated_cone"
    TORUS = "torus"
    CAPSULE = "capsule"
    TUBE = "tube"
    CURVED_TUBE = "curved_tube"
    EXTRUDED_PROFILE = "extruded_profile"
    REVOLVED_PROFILE = "revolved_profile"
    SWEPT_PROFILE = "swept_profile"
    CUTOUT_PANEL = "cutout_panel"
    PANEL = "panel"
    GEAR = "gear"


class RelationshipType(str, Enum):
    ATTACHED_TO = "attached_to"
    POSITIONED_ABOVE = "positioned_above"
    POSITIONED_BELOW = "positioned_below"
    CONNECTED_TO = "connected_to"
    SURROUNDING = "surrounding"
    INSIDE = "inside"
    PARALLEL_TO = "parallel_to"
    PERPENDICULAR_TO = "perpendicular_to"
    SYMMETRICAL_WITH = "symmetrical_with"
    ROTATED_RELATIVE_TO = "rotated_relative_to"
    MOUNTED_ON = "mounted_on"
    FIXED_TO = "fixed_to"
    ALIGNED_WITH = "aligned_with"
    CONCENTRIC_WITH = "concentric_with"
    OFFSET_FROM = "offset_from"
    MIRRORED_ACROSS = "mirrored_across"
    PARENT_OF = "parent_of"
    CHILD_OF = "child_of"
    ROTATES_AROUND = "rotates_around"
    SLIDES_ALONG = "slides_along"
    INSERTED_INTO = "inserted_into"


class MaterialFinish(str, Enum):
    MATTE = "matte"
    GLOSSY = "glossy"
    METALLIC = "metallic"
    TRANSPARENT = "transparent"
    ROUGH = "rough"
    SMOOTH = "smooth"
    DEFAULT = "default"


MIN_DIMENSION_METERS: float = 0.005
MAX_DIMENSION_METERS: float = 500.0


class DimensionConstraints(BaseModel):
    """
    Real-world dimensional constraints in meters (world-unit convention).
    """
    target_height: Optional[float] = None
    target_width: Optional[float] = None
    target_depth: Optional[float] = None
    target_diameter: Optional[float] = None
    aspect_ratio: Optional[Tuple[float, float]] = None
    unit_source: Optional[str] = None
    raw_expressions: List[str] = Field(default_factory=list)

    @field_validator("target_height", "target_width", "target_depth", "target_diameter")
    @classmethod
    def _check_bound_meters(cls, v: Optional[float]) -> Optional[float]:
        if v is None:
            return None
        if not math.isfinite(v) or v <= 0.0:
            raise SpecificationValidationError(f"Dimension must be positive and finite, got {v}")
        if v < MIN_DIMENSION_METERS or v > MAX_DIMENSION_METERS:
            raise SpecificationValidationError(
                f"Dimension {v:.4f} m is outside realistic bounds [{MIN_DIMENSION_METERS}, {MAX_DIMENSION_METERS}] m."
            )
        return float(v)

    @field_validator("aspect_ratio")
    @classmethod
    def _check_aspect(cls, v: Optional[Tuple[float, float]]) -> Optional[Tuple[float, float]]:
        if v is None:
            return None
        if len(v) != 2 or not all(math.isfinite(x) and x > 0.0 for x in v):
            raise SpecificationValidationError(f"Aspect ratio must be two positive numbers, got {v}")
        if v[0] / v[1] > 50.0 or v[1] / v[0] > 50.0:
            raise SpecificationValidationError(f"Extreme aspect ratio {v[0]}:{v[1]} is unsupported.")
        return (float(v[0]), float(v[1]))

    @model_validator(mode="after")
    def _check_conflicts(self) -> "DimensionConstraints":
        if self.target_diameter is not None and self.target_width is not None:
            diff = abs(self.target_diameter - self.target_width) / max(self.target_diameter, self.target_width)
            if diff > 0.25:
                raise SpecificationValidationError(
                    f"Conflicting width ({self.target_width} m) and diameter ({self.target_diameter} m)."
                )
        if self.aspect_ratio is not None and self.target_width is not None and self.target_height is not None:
            actual_ratio = self.target_width / self.target_height
            expected_ratio = self.aspect_ratio[0] / self.aspect_ratio[1]
            if abs(actual_ratio - expected_ratio) / max(actual_ratio, expected_ratio) > 0.35:
                raise SpecificationValidationError(
                    f"Conflicting explicit width/height ({self.target_width}/{self.target_height}) "
                    f"and aspect ratio {self.aspect_ratio[0]}:{self.aspect_ratio[1]}."
                )
        return self

    def has_explicit_constraints(self) -> bool:
        return any(
            x is not None
            for x in (self.target_height, self.target_width, self.target_depth, self.target_diameter, self.aspect_ratio)
        )


class TransformSpec(BaseModel):
    """3D rigid-body transform in object space (Y-up, meters/unit scale)."""
    position: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    rotation_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    scale: Tuple[float, float, float] = (1.0, 1.0, 1.0)

    @field_validator("position", "rotation_deg")
    @classmethod
    def _check_finite_vec3(cls, v: Tuple[float, float, float]) -> Tuple[float, float, float]:
        if len(v) != 3 or not all(math.isfinite(x) for x in v):
            raise ValueError(f"Vector3 must contain 3 finite numbers, got {v}")
        return (float(v[0]), float(v[1]), float(v[2]))

    @field_validator("scale")
    @classmethod
    def _check_positive_scale(cls, v: Tuple[float, float, float]) -> Tuple[float, float, float]:
        if len(v) != 3 or not all(math.isfinite(x) and x > 0.0 for x in v):
            raise ValueError(f"Scale must contain 3 positive finite numbers, got {v}")
        return (float(v[0]), float(v[1]), float(v[2]))


class MaterialSpec(BaseModel):
    """Material, finish, and optical/surface PBR intent for a component."""
    name: str = "default_material"
    category: str = "plastic"  # metal, brushed_aluminium, stainless_steel, painted_metal, plastic, wood, glass, rubber, ceramic, fabric, concrete, emissive, perforated_grille
    finish: MaterialFinish = MaterialFinish.DEFAULT
    color_name: Optional[str] = None
    base_color_rgb: Tuple[float, float, float] = (0.62, 0.64, 0.68)
    metallic: float = Field(0.1, ge=0.0, le=1.0)
    roughness: float = Field(0.65, ge=0.0, le=1.0)
    opacity: float = Field(1.0, ge=0.05, le=1.0)
    alpha_mode: Optional[str] = None  # None (auto), "OPAQUE", "MASK", "BLEND"
    alpha_cutoff: float = Field(0.5, ge=0.0, le=1.0)

    @field_validator("base_color_rgb")
    @classmethod
    def _check_rgb(cls, v: Tuple[float, float, float]) -> Tuple[float, float, float]:
        if len(v) != 3 or not all(math.isfinite(c) and 0.0 <= c <= 1.0 for c in v):
            raise ValueError(f"RGB color must be 3 floats in [0, 1], got {v}")
        return (float(v[0]), float(v[1]), float(v[2]))


class DimensionsSpec(BaseModel):
    """Explicit dimension dictionary with positive finite validation."""
    values: Dict[str, float] = Field(default_factory=dict)

    @field_validator("values")
    @classmethod
    def _check_dims(cls, v: Dict[str, float]) -> Dict[str, float]:
        cleaned: Dict[str, float] = {}
        for k, val in v.items():
            if not math.isfinite(val) or val <= 0.0:
                raise ValueError(f"Dimension '{k}' must be positive and finite, got {val}")
            cleaned[k] = float(val)
        return cleaned

    def get(self, key: str, default: float) -> float:
        return self.values.get(key, default)


class ComponentSpec(BaseModel):
    """Single procedural sub-part within a multi-component 3D assembly."""
    id: Optional[str] = None
    name: str = Field(..., min_length=1)
    primitive: PrimitiveType
    material: MaterialSpec = Field(default_factory=MaterialSpec)
    inherit_material: bool = False
    dimensions: DimensionsSpec = Field(default_factory=DimensionsSpec)
    transform: TransformSpec = Field(default_factory=TransformSpec)
    control_points: Optional[List[Tuple[float, float, float]]] = None
    profile_2d: Optional[List[Tuple[float, float]]] = None
    detail_params: Dict[str, Any] = Field(default_factory=dict)
    attach_to: Optional[str] = None
    attach_point: Optional[str] = None
    use_relative_placement: bool = False
    parent_id: Optional[str] = None
    visible: bool = True
    instance_of: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _validate_primitive_requirements(self) -> "ComponentSpec":
        if self.primitive in {PrimitiveType.CURVED_TUBE, PrimitiveType.SWEPT_PROFILE}:
            if not self.control_points or len(self.control_points) < 2:
                raise ValueError(f"Component '{self.name}' ({self.primitive.value}) requires at least 2 control_points")
            for pt in self.control_points:
                if len(pt) != 3 or not all(math.isfinite(c) for c in pt):
                    raise ValueError(f"Invalid control_point in '{self.name}': {pt}")
        if self.primitive in {PrimitiveType.EXTRUDED_PROFILE, PrimitiveType.REVOLVED_PROFILE}:
            min_pts = 2 if self.primitive == PrimitiveType.REVOLVED_PROFILE else 3
            if not self.profile_2d or len(self.profile_2d) < min_pts:
                raise ValueError(f"Component '{self.name}' ({self.primitive.value}) requires at least {min_pts} profile_2d points")
            for pt in self.profile_2d:
                if len(pt) != 2 or not all(math.isfinite(c) for c in pt):
                    raise ValueError(f"Invalid profile_2d point in '{self.name}': {pt}")
        return self


class RelationshipSpec(BaseModel):
    """Explicit structural attachment or spatial relationship between components or assemblies."""
    source: str
    target: str
    relation: str = RelationshipType.ATTACHED_TO.value
    anchor: Optional[str] = None  # top, bottom, front, back, left, right, center
    offset: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    clearance: float = 0.0
    angle_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    mirror_axis: Optional[str] = None  # "x" or "z"
    solve_position: bool = False


class AssemblySpec(BaseModel):
    """Hierarchical assembly node supporting nested child assemblies, components, local transforms, and material inheritance."""
    id: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1)
    parent_id: Optional[str] = None
    transform: TransformSpec = Field(default_factory=TransformSpec)
    material: Optional[MaterialSpec] = None
    inherit_material: bool = False
    material_overrides: Dict[str, MaterialSpec] = Field(default_factory=dict)
    visible: bool = True
    metadata: Dict[str, Any] = Field(default_factory=dict)
    components: List[ComponentSpec] = Field(default_factory=list)
    child_assemblies: List["AssemblySpec"] = Field(default_factory=list)


NestedAssemblySpec = AssemblySpec
AssemblySpec.model_rebuild()


class ObjectSpecification(BaseModel):
    """Complete interpreted specification for a 3D object prior to geometry construction."""
    object_name: str
    category: str
    prompt: str
    style: str = "realistic"
    poly_budget: str = "medium"
    complexity: str = "medium"
    orientation: str = "upright"
    symmetry: bool = False
    is_supported: bool = True
    unsupported_reason: Optional[str] = None
    supported_families: List[str] = Field(default_factory=list)
    interpretation_method: str = "deterministic_rule_parser_v2"
    confidence: float = Field(1.0, ge=0.0, le=1.0)
    dimensions: DimensionConstraints = Field(default_factory=DimensionConstraints)
    primary_material: MaterialSpec = Field(default_factory=MaterialSpec)
    secondary_material: MaterialSpec = Field(default_factory=MaterialSpec)
    shape_descriptors: List[str] = Field(default_factory=list)
    feature_flags: Dict[str, Any] = Field(default_factory=dict)
    interpreted_features: Dict[str, Any] = Field(default_factory=dict)
    components: List[ComponentSpec] = Field(default_factory=list)
    assemblies: List[AssemblySpec] = Field(default_factory=list)
    root_assembly: Optional[AssemblySpec] = None
    relationships: List[RelationshipSpec] = Field(default_factory=list)
    notes: List[str] = Field(default_factory=list)

    def to_hierarchical(self) -> AssemblySpec:
        """
        Returns a unified hierarchical AssemblySpec tree, converting flat
        ComponentSpec lists seamlessly when no explicit hierarchy is present.
        """
        if self.root_assembly is not None:
            return self.root_assembly
        if self.assemblies:
            return AssemblySpec(
                id=f"{self.object_name}_root",
                name=self.object_name,
                material=self.primary_material,
                components=list(self.components),
                child_assemblies=list(self.assemblies),
                metadata={"category": self.category, "converted_from": "assemblies"},
            )
        return AssemblySpec(
            id=f"{self.object_name}_root",
            name=self.object_name,
            material=self.primary_material,
            components=list(self.components),
            child_assemblies=[],
            metadata={"category": self.category, "converted_from": "flat"},
        )

    def iter_all_components(self) -> List[ComponentSpec]:
        """
        Flattens all components across flat `components`, `assemblies`, and
        `root_assembly`, preserving declaration order and deduplicating by name.
        """
        seen: set[str] = set()
        ordered: List[ComponentSpec] = []

        def _walk_asm(asm: AssemblySpec, inherited_mat: Optional[MaterialSpec], overrides: Dict[str, MaterialSpec]) -> None:
            eff_mat = asm.material if asm.material is not None else (inherited_mat if asm.inherit_material else None)
            merged_overrides = {**overrides, **asm.material_overrides}
            for comp in asm.components:
                if comp.name in seen:
                    continue
                seen.add(comp.name)
                c = comp
                if comp.name in merged_overrides:
                    c = comp.model_copy(update={"material": merged_overrides[comp.name]})
                elif comp.inherit_material and eff_mat is not None:
                    c = comp.model_copy(update={"material": eff_mat})
                if c.parent_id is None:
                    c = c.model_copy(update={"parent_id": asm.id})
                ordered.append(c)
            for child in asm.child_assemblies:
                _walk_asm(child, eff_mat, merged_overrides)

        if self.root_assembly is not None:
            _walk_asm(self.root_assembly, self.primary_material, {})
        for asm in self.assemblies:
            _walk_asm(asm, self.primary_material, {})
        for comp in self.components:
            if comp.name not in seen:
                seen.add(comp.name)
                ordered.append(comp)
        return ordered

    def validate_for_construction(self) -> None:
        """Validates that the spec is supported, non-empty, acyclic, and internally consistent."""
        if not self.is_supported:
            raise UnsupportedPromptError(
                self.prompt,
                self.unsupported_reason or "Object family not supported.",
                self.supported_families,
            )

        # Validate hierarchical assembly graph (unique IDs, parent_id existence, cycle detection)
        asm_nodes: Dict[str, AssemblySpec] = {}
        parent_edges: Dict[str, Optional[str]] = {}

        def _register_asm(asm: AssemblySpec, expected_parent: Optional[str]) -> None:
            if asm.id in asm_nodes:
                raise SpecificationValidationError(
                    f"Duplicate assembly id '{asm.id}' in '{self.object_name}'."
                )
            asm_nodes[asm.id] = asm
            parent_edges[asm.id] = asm.parent_id if asm.parent_id is not None else expected_parent
            for child in asm.child_assemblies:
                _register_asm(child, asm.id)

        if self.root_assembly is not None:
            _register_asm(self.root_assembly, None)
        for asm in self.assemblies:
            _register_asm(asm, asm.parent_id)

        # Missing parent check
        for aid, pid in parent_edges.items():
            if pid is not None and pid not in asm_nodes:
                raise SpecificationValidationError(
                    f"Assembly '{aid}' references missing parent_id '{pid}'."
                )

        # Circular parent-reference check
        for aid in asm_nodes:
            visited: set[str] = set()
            cur: Optional[str] = aid
            while cur is not None:
                if cur in visited:
                    raise SpecificationValidationError(
                        f"Circular parent reference detected involving assembly '{cur}'."
                    )
                visited.add(cur)
                cur = parent_edges.get(cur)

        # Check component names for duplicates within flat list and within assembly trees
        flat_names = [c.name for c in self.components]
        if len(flat_names) != len(set(flat_names)):
            raise SpecificationValidationError(
                f"Duplicate component names detected in '{self.object_name}': {flat_names}"
            )

        tree_names: List[str] = []

        def _collect_tree_names(asm: AssemblySpec) -> None:
            tree_names.extend(c.name for c in asm.components)
            for child in asm.child_assemblies:
                _collect_tree_names(child)

        if self.root_assembly is not None:
            _collect_tree_names(self.root_assembly)
        for asm in self.assemblies:
            _collect_tree_names(asm)
        if len(tree_names) != len(set(tree_names)):
            raise SpecificationValidationError(
                f"Duplicate component names detected in '{self.object_name}': {tree_names}"
            )

        all_comps = self.iter_all_components()
        if not all_comps:
            raise SpecificationValidationError(
                f"ObjectSpecification for '{self.object_name}' has no components."
            )
        names = [c.name for c in all_comps]
        valid_targets = set(names) | set(asm_nodes.keys()) | {a.name for a in asm_nodes.values()}
        for comp in all_comps:
            if comp.parent_id is not None and asm_nodes and comp.parent_id not in asm_nodes:
                # Allow parent_id only if it references a valid assembly when assemblies are defined
                if comp.parent_id != f"{self.object_name}_root":
                    raise SpecificationValidationError(
                        f"Component '{comp.name}' references missing parent_id '{comp.parent_id}'."
                    )
        for rel in self.relationships:
            if rel.source not in valid_targets or rel.target not in valid_targets:
                raise SpecificationValidationError(
                    f"Relationship '{rel.source} -> {rel.target}' references unknown component or assembly."
                )
