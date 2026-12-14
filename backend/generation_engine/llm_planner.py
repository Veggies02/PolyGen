"""
Optional Local LLM Object Planner for PolyGen GEM-05.
Connects to an optional local LLM runtime (LM Studio / OpenAI-compatible local API,
Ollama HTTP API, or Ollama CLI) to extract a validated ObjectSpecification JSON
from complex prompts. Always falls back cleanly to the deterministic PromptInterpreter
on any timeout, connection error, or schema validation failure.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import time
from typing import Any, Dict, List, Optional, Union

import httpx
from pydantic import BaseModel, Field, field_validator

from .prompt_interpreter import PromptInterpreter
from .spec_schema import (
    DimensionConstraints,
    ObjectSpecification,
)


class LLMPlannerConfig(BaseModel):
    enabled: bool = Field(default_factory=lambda: os.getenv("POLYGEN_LOCAL_LLM_ENABLED", "false").lower() == "true")
    runtime: str = Field(default_factory=lambda: os.getenv("POLYGEN_LOCAL_LLM_RUNTIME", "openai_compatible"))  # openai_compatible | lm_studio | ollama | ollama_cli
    endpoint: str = Field(default_factory=lambda: os.getenv("POLYGEN_LOCAL_LLM_URL", "http://127.0.0.1:1234/v1/chat/completions"))
    model: str = Field(default_factory=lambda: os.getenv("POLYGEN_LOCAL_LLM_MODEL", "qwen2.5-coder:3b"))
    timeout_seconds: float = Field(default=15.0, ge=0.1, le=120.0)
    max_retries: int = Field(default=1, ge=0, le=3)


class LLMExtractedComponent(BaseModel):
    name: str
    primitive_hint: Optional[str] = None
    material_hint: Optional[str] = None


class LLMExtractedSpec(BaseModel):
    """Strict Pydantic contract for JSON returned by a local LLM."""
    object_name: str
    category: str = "unknown"
    is_supported: bool = True
    unsupported_reason: Optional[str] = None
    primary_material: str = "plastic"
    finish: str = "default"
    color: Optional[str] = None
    dimensions_cm: Optional[Dict[str, float]] = None
    components: List[LLMExtractedComponent] = Field(default_factory=list)
    relationships: List[str] = Field(default_factory=list)
    shape_descriptors: List[str] = Field(default_factory=list)
    orientation: str = "upright"
    complexity: str = "medium"
    symmetry: bool = False
    assemblies: List[Dict[str, Any]] = Field(default_factory=list)

    @field_validator("primary_material", "finish", "color", "orientation", "complexity", mode="before")
    @classmethod
    def _coerce_str_field(cls, v: Any, info: Any) -> Any:
        if isinstance(v, list):
            v = v[0] if v else None
        if v is None:
            if info.field_name == "color":
                return None
            return {"primary_material": "plastic", "finish": "default", "orientation": "upright", "complexity": "medium"}.get(info.field_name, "")
        return str(v)

    @field_validator("components", mode="before")
    @classmethod
    def _coerce_components(cls, v: Any) -> List[Dict[str, Any]]:
        if not isinstance(v, list):
            return []
        out: List[Dict[str, Any]] = []
        for item in v:
            if isinstance(item, str):
                out.append({"name": item})
            elif isinstance(item, dict) and item.get("name"):
                out.append(item)
        return out

    @field_validator("relationships", mode="before")
    @classmethod
    def _coerce_relationships(cls, v: Any) -> List[str]:
        if not isinstance(v, list):
            return []
        out: List[str] = []
        for item in v:
            if isinstance(item, str):
                out.append(item)
            elif isinstance(item, dict):
                s = item.get("source", "")
                r = item.get("relation", "attached_to")
                t = item.get("target", "")
                if s and t:
                    out.append(f"{s}_{r}_{t}")
        return out

    @field_validator("dimensions_cm", mode="before")
    @classmethod
    def _coerce_dims(cls, v: Any) -> Optional[Dict[str, float]]:
        if not isinstance(v, dict):
            return None
        cleaned = {}
        for k, val in v.items():
            if isinstance(val, (int, float)) and val > 0:
                cleaned[str(k)] = float(val)
        return cleaned or None


class LLMPlanResult(BaseModel):
    spec: ObjectSpecification
    used_llm: bool = False
    runtime: str = "deterministic"
    llm_latency_seconds: float = 0.0
    fallback_reason: Optional[str] = None
    raw_llm_json: Optional[Dict[str, Any]] = None


class LocalLLMPlanner:
    """
    Optional local LLM planning layer with strict JSON/Pydantic validation,
    retry/timeout bounds, and deterministic PromptInterpreter fallback.
    """

    SYSTEM_PROMPT = (
        "You are a 3D object specification extractor for PolyGen. "
        "Given a user prompt, output ONLY valid JSON (no prose) matching: "
        '{"object_name": str, "category": str, "is_supported": bool, "primary_material": str, '
        '"finish": str, "color": str|null, "dimensions_cm": {"height": num}|null, '
        '"assemblies": [{"name": str, "components": [str], "subassemblies": [str]}], '
        '"components": [{"name": str, "primitive_hint": str, "material_hint": str}], '
        '"relationships": [str], "shape_descriptors": [str], "orientation": str, "complexity": str, "symmetry": bool}. '
        f"Supported object_name values: {', '.join(PromptInterpreter.SUPPORTED_FAMILIES)}. "
        "If the prompt does not match one of those supported object_name values, set is_supported=false."
    )

    ANSI_RE = re.compile(r"\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])")

    @classmethod
    def plan_with_fallback(
        cls,
        prompt: str,
        style: str = "realistic",
        poly_budget: str = "medium",
        symmetry: bool = False,
        config: Optional[LLMPlannerConfig] = None,
        raise_on_unsupported: bool = True,
    ) -> LLMPlanResult:
        cfg = config or LLMPlannerConfig()

        if not cfg.enabled:
            spec = PromptInterpreter.interpret(
                prompt=prompt,
                style=style,
                poly_budget=poly_budget,
                symmetry=symmetry,
                raise_on_unsupported=raise_on_unsupported,
            )
            return LLMPlanResult(
                spec=spec,
                used_llm=False,
                runtime="deterministic",
                llm_latency_seconds=0.0,
                fallback_reason="local_llm_disabled",
            )

        t0 = time.perf_counter()
        last_err: Optional[str] = None
        for _ in range(cfg.max_retries + 1):
            try:
                raw_text = cls._call_local_runtime(prompt, cfg)
                parsed_dict = cls._parse_json_strict(raw_text)
                extracted = LLMExtractedSpec.model_validate(parsed_dict)
                spec = cls._merge_with_deterministic(
                    extracted=extracted,
                    prompt=prompt,
                    style=style,
                    poly_budget=poly_budget,
                    symmetry=symmetry,
                    raise_on_unsupported=raise_on_unsupported,
                )
                return LLMPlanResult(
                    spec=spec,
                    used_llm=True,
                    runtime=cfg.runtime,
                    llm_latency_seconds=round(time.perf_counter() - t0, 4),
                    raw_llm_json=parsed_dict,
                )
            except Exception as exc:
                last_err = f"{type(exc).__name__}: {exc}"

        latency = round(time.perf_counter() - t0, 4)
        spec = PromptInterpreter.interpret(
            prompt=prompt,
            style=style,
            poly_budget=poly_budget,
            symmetry=symmetry,
            raise_on_unsupported=raise_on_unsupported,
        )
        return LLMPlanResult(
            spec=spec,
            used_llm=False,
            runtime="deterministic_fallback",
            llm_latency_seconds=latency,
            fallback_reason=last_err,
        )

    @classmethod
    def _call_local_runtime(cls, prompt: str, cfg: LLMPlannerConfig) -> str:
        runtime = cfg.runtime.lower()
        if runtime == "ollama_cli":
            full_prompt = f"{cls.SYSTEM_PROMPT}\n\nUser prompt: {prompt}\nJSON:"
            proc = subprocess.run(
                ["ollama", "run", cfg.model, full_prompt],
                capture_output=True,
                text=True,
                timeout=cfg.timeout_seconds,
                check=True,
            )
            return proc.stdout

        with httpx.Client(timeout=cfg.timeout_seconds) as client:
            if runtime == "ollama":
                url = cfg.endpoint if "/api/chat" in cfg.endpoint else "http://127.0.0.1:11434/api/chat"
                payload = {
                    "model": cfg.model,
                    "messages": [
                        {"role": "system", "content": cls.SYSTEM_PROMPT},
                        {"role": "user", "content": prompt},
                    ],
                    "format": "json",
                    "stream": False,
                }
                res = client.post(url, json=payload)
                res.raise_for_status()
                return res.json()["message"]["content"]

            payload = {
                "model": cfg.model,
                "messages": [
                    {"role": "system", "content": cls.SYSTEM_PROMPT},
                    {"role": "user", "content": prompt},
                ],
                "temperature": 0.1,
            }
            res = client.post(cfg.endpoint, json=payload)
            res.raise_for_status()
            return res.json()["choices"][0]["message"]["content"]

    @classmethod
    def _parse_json_strict(cls, raw_text: str) -> Dict[str, Any]:
        cleaned = cls.ANSI_RE.sub("", raw_text or "").strip()
        fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, re.DOTALL)
        if fence:
            cleaned = fence.group(1)
        else:
            # Extract outermost JSON object if spinner/text precedes it
            start = cleaned.find("{")
            end = cleaned.rfind("}")
            if start != -1 and end > start:
                cleaned = cleaned[start : end + 1]
        obj = json.loads(cleaned)
        if not isinstance(obj, dict):
            raise ValueError("LLM output must be a JSON object.")
        return obj

    @classmethod
    def _merge_with_deterministic(
        cls,
        extracted: LLMExtractedSpec,
        prompt: str,
        style: str,
        poly_budget: str,
        symmetry: bool,
        raise_on_unsupported: bool,
    ) -> ObjectSpecification:
        base_spec = PromptInterpreter.interpret(
            prompt=prompt,
            style=style,
            poly_budget=poly_budget,
            symmetry=symmetry,
            raise_on_unsupported=raise_on_unsupported,
        )

        base_spec.interpreted_features["llm_extracted_components"] = [
            c.model_dump() for c in extracted.components
        ]
        base_spec.interpreted_features["llm_extracted_relationships"] = list(extracted.relationships)
        base_spec.interpreted_features["llm_extracted_material"] = extracted.primary_material
        if extracted.shape_descriptors:
            for s in extracted.shape_descriptors:
                if s not in base_spec.shape_descriptors:
                    base_spec.shape_descriptors.append(s)
        if extracted.dimensions_cm and not base_spec.dimensions.has_explicit_constraints():
            dims_m = {k: v * 0.01 for k, v in extracted.dimensions_cm.items() if isinstance(v, (int, float)) and v > 0}
            base_spec.dimensions = DimensionConstraints(
                target_height=dims_m.get("height"),
                target_width=dims_m.get("width"),
                target_depth=dims_m.get("depth"),
                target_diameter=dims_m.get("diameter"),
                unit_source="cm",
                raw_expressions=[f"llm:{k}={v}cm" for k, v in (extracted.dimensions_cm or {}).items()],
            )
        base_spec.interpretation_method = "local_llm_assisted_v1"
        return base_spec
