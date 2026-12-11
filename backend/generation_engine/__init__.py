"""
PolyGen GEM-01 Generation Engine
Modular pipeline:
Prompt -> Structured ObjectSpecification -> GeometryPlanner -> ComponentLibrary -> AssemblyEngine -> PipelineAdapter.
"""

from .spec_schema import (
    ComponentSpec,
    DimensionConstraints,
    DimensionsSpec,
    MaterialFinish,
    MaterialSpec,
    ObjectSpecification,
    PrimitiveType,
    RelationshipSpec,
    RelationshipType,
    TransformSpec,
    UnsupportedPromptError,
    SpecificationValidationError,
)
from .prompt_interpreter import PromptInterpreter
from .component_library import ComponentLibrary
from .geometry_planner import GeometryPlanner
from .assembly_engine import AssemblyEngine, AssemblyResult, AssemblyValidationReport
from .quality_evaluator import (
    CollisionPair,
    CollisionValidationReport,
    GeometryQualityReport,
    QualityEvaluator,
)
from .pipeline_adapter import PipelineAdapter

__all__ = [
    "ComponentSpec",
    "DimensionsSpec",
    "MaterialSpec",
    "ObjectSpecification",
    "PrimitiveType",
    "RelationshipSpec",
    "TransformSpec",
    "UnsupportedPromptError",
    "SpecificationValidationError",
    "PromptInterpreter",
    "ComponentLibrary",
    "GeometryPlanner",
    "AssemblyEngine",
    "AssemblyResult",
    "AssemblyValidationReport",
    "CollisionPair",
    "CollisionValidationReport",
    "GeometryQualityReport",
    "QualityEvaluator",
    "PipelineAdapter",
]
