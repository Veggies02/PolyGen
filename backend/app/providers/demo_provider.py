import asyncio
import time
from typing import Callable, Awaitable, Optional, Dict, Any
from .base import Base3DProvider
from ..models.schemas import GenerationRequest, ProviderInfo
from generation_engine import (
    LocalLLMPlanner,
    GeometryPlanner,
    AssemblyEngine,
    PipelineAdapter,
)

class DemoProvider(Base3DProvider):
    @property
    def provider_id(self) -> str:
        return "demo"

    def is_configured(self) -> bool:
        return True  # Always configured and available without external API keys

    def get_info(self) -> ProviderInfo:
        return ProviderInfo(
            id="demo",
            name="PolyGen Procedural Core (GEM-01 Component Engine)",
            description="Built-in deterministic component-based procedural 3D synthesis engine. Interprets supported prompts into structured multi-part assemblies and compiles GLB, OBJ, and STL locally.",
            is_configured=True,
            is_demo=True,
            supported_formats=["glb", "obj", "stl"],
            capabilities=[
                "Structured prompt interpretation",
                "Component-based procedural assembly",
                "Compliant glTF 2.0 binary output",
                "Automatic UV unwrapping & PBR texturing"
            ],
            speed_estimate="~1-3 seconds"
        )

    async def generate(
        self,
        request: GenerationRequest,
        job_id: str,
        progress_callback: Optional[Callable[[int, str], Awaitable[None]]] = None
    ) -> Dict[str, Any]:
        total_t0 = time.perf_counter()

        # 1. Structured Prompt Interpretation
        if progress_callback:
            await progress_callback(15, "Interpreting prompt into structured 3D specification...")

        t_interp0 = time.perf_counter()
        plan_res = LocalLLMPlanner.plan_with_fallback(
            prompt=request.prompt,
            style=request.style,
            poly_budget=request.poly_budget,
            symmetry=request.symmetry,
            raise_on_unsupported=True,
        )
        spec = plan_res.spec
        interp_s = round(time.perf_counter() - t_interp0, 4)

        # 2. Geometry Planning
        if progress_callback:
            await progress_callback(30, f"Planning multi-component assembly for '{spec.object_name}'...")

        t_plan0 = time.perf_counter()
        spec = GeometryPlanner.plan(spec)
        plan_s = round(time.perf_counter() - t_plan0, 4)

        # 3. Component-Based Mesh Construction & Pre-Pipeline Validation
        if progress_callback:
            await progress_callback(45, f"Constructing {len(spec.components)} procedural components...")

        assembly = AssemblyEngine.assemble(spec)
        if not assembly.success:
            errs = "; ".join(assembly.validation.errors) or "Assembly validation failed"
            raise RuntimeError(f"Procedural assembly validation failed: {errs}")

        # Title heuristic
        words = [w for w in request.prompt.split() if len(w) > 3][:3]
        title = " ".join(words).title() if words else spec.object_name.replace("_", " ").title()
        full_title = f"{title} ({request.style.capitalize()})"

        # 4. Existing Processing Pipeline Integration (Validation, QEM, UV, PBR, Export)
        if progress_callback:
            await progress_callback(65, "Running UV unwrapping, PBR materials & glTF 2.0 export...")

        adapted = PipelineAdapter.process(
            spec=spec,
            assembly=assembly,
            title=full_title,
            seed=request.seed,
        )
        pipe_res = adapted["pipeline_result"]
        total_s = round(time.perf_counter() - total_t0, 4)

        if progress_callback:
            await progress_callback(90, "Finalizing multi-format asset package...")
            await asyncio.sleep(0.05)

        merged_attributes = {
            "symmetry": request.symmetry,
            "poly_budget": request.poly_budget,
            "complexity": spec.complexity,
            "seed": request.seed,
            "engine": "PolyGen GEM-03 Procedural Component Engine",
            "generation_method": "procedural_component_assembly",
            "is_procedural": True,
            "is_neural": False,
            "is_demo": True,
            "object_name": spec.object_name,
            "object_category": spec.category,
            "orientation": spec.orientation,
            "shape_descriptors": spec.shape_descriptors,
            "interpreted_features": spec.interpreted_features,
            "dimension_constraints": spec.dimensions.model_dump(),
            "primary_material": spec.primary_material.model_dump(),
            "component_count": len(spec.components),
            "component_names": [c.name for c in spec.components],
            "relationship_count": len(spec.relationships),
            "interpretation_method": spec.interpretation_method,
            "interpretation_confidence": spec.confidence,
            "assembly_bounds_extents": assembly.validation.extents,
            "collision_validation": assembly.collision_report.model_dump() if assembly.collision_report else None,
            "geometry_quality_report": assembly.quality_report.model_dump() if assembly.quality_report else None,
            "llm_planner": {
                "used_llm": plan_res.used_llm,
                "runtime": plan_res.runtime,
                "llm_latency_seconds": plan_res.llm_latency_seconds,
                "fallback_reason": plan_res.fallback_reason,
            },
            "timings": {
                "prompt_interpretation_seconds": interp_s,
                "geometry_planning_seconds": plan_s,
                "geometry_construction_seconds": assembly.construction_time_seconds,
                "assembly_seconds": assembly.assembly_time_seconds,
                "collision_validation_seconds": assembly.collision_report.validation_time_seconds if assembly.collision_report else 0.0,
                "quality_analysis_seconds": assembly.quality_report.evaluation_time_seconds if assembly.quality_report else 0.0,
                "pre_validation_seconds": assembly.validation_time_seconds,
                **adapted["stage_timings"],
                "total_generation_seconds": total_s,
            },
            **pipe_res.attributes
        }

        return {
            "title": full_title,
            "glb_bytes": adapted["glb_bytes"],
            "obj_str": adapted["obj_str"],
            "stl_bytes": adapted["stl_bytes"],
            "poly_count": adapted["poly_count"],
            "vertex_count": adapted["vertex_count"],
            "tags": [
                request.style,
                "procedural",
                "component-assembly",
                spec.category,
                spec.object_name,
                f"budget-{request.poly_budget}",
            ],
            "attributes": merged_attributes
        }
