"""
PolyGen GEM-01 Generation Engine
Modular pipeline:
Prompt -> Structured ObjectSpecification -> GeometryPlanner -> ComponentLibrary -> AssemblyEngine -> PipelineAdapter.
"""

from .spec_schema import (
    AssemblySpec,
    ComponentSpec,
    DimensionConstraints,
    DimensionsSpec,
    MaterialFinish,
    MaterialSpec,
    NestedAssemblySpec,
    ObjectSpecification,
    PrimitiveType,
    RelationshipSpec,
    RelationshipType,
    TransformSpec,
    UnsupportedPromptError,
    SpecificationValidationError,
)
from .subassembly_library import SubassemblyLibrary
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
from .llm_planner import LLMPlanResult, LLMPlannerConfig, LocalLLMPlanner

__all__ = [
    "AssemblySpec",
    "NestedAssemblySpec",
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
    "SubassemblyLibrary",
    "GeometryPlanner",
    "AssemblyEngine",
    "AssemblyResult",
    "AssemblyValidationReport",
    "CollisionPair",
    "CollisionValidationReport",
    "GeometryQualityReport",
    "QualityEvaluator",
    "PipelineAdapter",
    "LLMPlanResult",
    "LLMPlannerConfig",
    "LocalLLMPlanner",
]
