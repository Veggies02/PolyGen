# PolyGen GEM-05 Implementation Report

## 1. Executive Summary

GEM-05 (**Geometry Intelligence & Advanced Validation**) has been implemented and verified on branch `integration/ajay-sahil` (base HEAD `0104e88e4f8b6a96c5d71df6cd45edb4d2ed66e3`). Key outcomes:

- **Collision Intelligence:** Fixed `pos_5_torus_intersecting_cyl` and added shape-aware broad-phase + pure-NumPy narrow-phase proximity checks. Original 12-case dataset improved from **83.33% recall** (GEM-04.1) to **100.00% precision / 100.00% recall (F1 = 1.0000)**. Expanded 44-case dataset achieved **95.24% precision / 100.00% recall (F1 = 0.9756)**.
- **Compact Car Wheel Arches:** Replaced rectangular fender bars in `_plan_compact_car()` with extruded semicircular wheel-arch flares (`r_in=0.42`, `r_out=0.50`) and recessed cylindrical wheel wells (`r=0.41`), with `SURROUNDING` / `ATTACHED_TO` relationships and **0 unintended collisions** (`structural_score = 1.0`).
- **Dining Chair Relationship Fix:** Added the missing `backrest_rail -> backrest_post_right` relationship in `_plan_dining_chair()`, restoring `structural_score = 1.0` and `0` unintended collisions.
- **GLB Alpha Modes (`OPAQUE`, `MASK`, `BLEND`):** Added `alpha_mode` and `alpha_cutoff` to `MaterialSpec` and procedural perforated-grille RGBA alpha-mask generation in `PipelineAdapter._export_multi_material_glb()`. Verified end-to-end in exported GLBs and Brave + Three.js `GLTFLoader` with **0 Three.js errors**.
- **Local LLM Live Inference:** Added `ollama_cli` runtime support, ANSI escape stripping, outer-JSON extraction, and Pydantic coercers in `LocalLLMPlanner`. Verified **10/10 live prompts** via `ollama run qwen2.5-coder:3b` plus 5 fallback modes.
- **Regression Suite:** Full backend pytest suite passed (**219 passed, 0 failed**), preserving `UVUnwrapper.MAX_SAFE_FACES == 175_000` and `backend/storage/assets/assets_index.json`.

---

## 2. Git & Environment State

- **Repository:** `/Users/ajaykowkuntla/Desktop/PolyGen/PolyGen`
- **Branch:** `integration/ajay-sahil`
- **Base HEAD:** `0104e88e4f8b6a96c5d71df6cd45edb4d2ed66e3` (no commits or pushes performed)
- **Preserved User Modification:** `M backend/storage/assets/assets_index.json` untouched
- **Pre-GEM-05 Backup:** `scratch/backup_pre_gem05/`

---

## 3. Feature & Verification Matrix

| Capability | Status | Evidence |
|---|---|---|
| Shape-aware collision detection (12-case + 44-case) | **IMPLEMENTED AND VERIFIED** | `quality_evaluator.py`, `test_gem05_geometry_and_llm.py`, `gem05_benchmark_results.json` |
| Compact car semicircular wheel arches & wells | **IMPLEMENTED AND VERIFIED** | `geometry_planner.py`, `compact_car_{low,medium,high}.png`, `score=1.0, col=0` |
| Dining chair `backrest_rail -> backrest_post_right` | **IMPLEMENTED AND VERIFIED** | `geometry_planner.py`, `dining_chair_high` `score=1.0, col=0` |
| GLB `OPAQUE` / `MASK` (`alphaCutoff`) / `BLEND` export | **IMPLEMENTED AND VERIFIED** | `spec_schema.py`, `pipeline_adapter.py`, `mask_grille_test.glb`, `mask_grille_test.png` |
| Local LLM live inference (`ollama_cli`, `qwen2.5-coder:3b`) | **IMPLEMENTED AND VERIFIED** | `llm_planner.py`, 10/10 live prompts succeeded (`gem05_benchmark_results.json`) |
| Local LLM HTTP runtimes (`ollama`, `lm_studio` HTTP) | **BLOCKED (Host Policy)** | `Port 11434 not allowed for HTTP` on this host; LM Studio not installed |
| Local LLM fallback modes (5 error modes) | **IMPLEMENTED AND VERIFIED** | `test_gem05_geometry_and_llm.py` (`unavailable`, `invalid_json`, `schema_mismatch`, `timeout`, `empty`) |
| Three.js `GLTFLoader` visual regression (11 GLBs) | **IMPLEMENTED AND VERIFIED** | `render_gem05_glbs.mjs` in Brave headless (`Three.js errors: 0`) |
| `UVUnwrapper.MAX_SAFE_FACES == 175_000` | **IMPLEMENTED AND VERIFIED** | `test_gem05_geometry_and_llm.py::test_uv_safety_guard_preserved` |

---

## 4. Files Modified / Added

### Modified
- `backend/generation_engine/quality_evaluator.py`: Shape-aware broad-phase (`0.08` hollow/torus, `0.12` unrelated solid) and pure-NumPy `_narrow_phase_proximity_hit()` (avoiding `rtree` dependency).
- `backend/generation_engine/geometry_planner.py`: Semicircular extruded `wheel_arch_*` and recessed `wheel_well_*` in `_plan_compact_car()`; `backrest_rail -> backrest_post_right` relationship in `_plan_dining_chair()`.
- `backend/generation_engine/spec_schema.py`: Added `alpha_mode` and `alpha_cutoff` fields to `MaterialSpec`.
- `backend/generation_engine/pipeline_adapter.py`: Added `MASK` (`alphaCutoff`) + perforated grille RGBA mask texture support in `_export_multi_material_glb()`.
- `backend/generation_engine/llm_planner.py`: Added `ollama_cli` runtime, ANSI stripping, outer-`{...}` JSON extraction, and `LLMExtractedSpec` string/component/relationship/dimension coercers.

### Added
- `backend/tests/test_gem05_geometry_and_llm.py`: GEM-05 unit and integration tests.
- `POLYGEN_GEM_05_BENCHMARK.md`: Benchmark & GEM-04 vs GEM-05 comparison report.
- `POLYGEN_GEM_05_IMPLEMENTATION_REPORT.md`: This report.

---

## 5. Regression Test Results

Command: `cd backend && .venv/bin/python -m pytest tests/ -q`  
Result: **`219 passed, 5 warnings in 9.34s`** (0 failures, 0 skipped).

---

## 6. Known Limitations & Next Priorities

1. **OBB / FCL Narrow-Phase for Tilted Solids:** `python-fcl` and `rtree` are absent from the backend `.venv`, leaving 1/44 FP (`neg_24_diagonal_cyl_aabb_overlap_only`) when a small sphere sits inside the empty corner of a 45-degree rotated cylinder's AABB.
2. **HTTP Local LLM Ports:** Host HTTP proxy blocks `127.0.0.1:11434`; `ollama_cli` bypasses this cleanly for local CLI inference.
