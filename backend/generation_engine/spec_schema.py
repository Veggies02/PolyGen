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
    category: str = "plastic"  # metal, brushed_aluminium, stainless_steel, painted_metal, plastic, wood, glass, rubber, ceramic, fabric, concrete, emissive
    finish: MaterialFinish = MaterialFinish.DEFAULT
    color_name: Optional[str] = None
    base_color_rgb: Tuple[float, float, float] = (0.62, 0.64, 0.68)
    metallic: float = Field(0.1, ge=0.0, le=1.0)
    roughness: float = Field(0.65, ge=0.0, le=1.0)
    opacity: float = Field(1.0, ge=0.05, le=1.0)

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
    name: str = Field(..., min_length=1)
    primitive: PrimitiveType
    material: MaterialSpec = Field(default_factory=MaterialSpec)
    dimensions: DimensionsSpec = Field(default_factory=DimensionsSpec)
    transform: TransformSpec = Field(default_factory=TransformSpec)
    control_points: Optional[List[Tuple[float, float, float]]] = None
    profile_2d: Optional[List[Tuple[float, float]]] = None
    detail_params: Dict[str, Any] = Field(default_factory=dict)
    attach_to: Optional[str] = None
    attach_point: Optional[str] = None
    use_relative_placement: bool = False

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
    """Explicit structural attachment or spatial relationship between components."""
    source: str
    target: str
    relation: str = RelationshipType.ATTACHED_TO.value
    anchor: Optional[str] = None  # top, bottom, front, back, left, right, center
    offset: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    clearance: float = 0.0
    angle_deg: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    mirror_axis: Optional[str] = None  # "x" or "z"
    solve_position: bool = False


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
    relationships: List[RelationshipSpec] = Field(default_factory=list)
    notes: List[str] = Field(default_factory=list)

    def validate_for_construction(self) -> None:
        """Validates that the spec is supported, non-empty, and internally consistent."""
        if not self.is_supported:
            raise UnsupportedPromptError(
                self.prompt,
                self.unsupported_reason or "Object family not supported.",
                self.supported_families,
            )
        if not self.components:
            raise SpecificationValidationError(
                f"ObjectSpecification for '{self.object_name}' has no components."
            )
        names = [c.name for c in self.components]
        if len(names) != len(set(names)):
            raise SpecificationValidationError(
                f"Duplicate component names detected in '{self.object_name}': {names}"
            )
        name_set = set(names)
        for rel in self.relationships:
            if rel.source not in name_set or rel.target not in name_set:
                raise SpecificationValidationError(
                    f"Relationship '{rel.source} -> {rel.target}' references unknown component."
                )
