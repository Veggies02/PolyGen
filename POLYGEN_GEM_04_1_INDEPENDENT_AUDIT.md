# POLYGEN GEM-04.1 — Independent Read-Only Audit

**Repository:** `https://github.com/Veggies02/PolyGen` (`/Users/ajaykowkuntla/Desktop/PolyGen/PolyGen`)  
**Branch / Base Commit:** `integration/ajay-sahil` @ `0104e88e4f8b6a96c5d71df6cd45edb4d2ed66e3`  
**Audit Mode:** Strict Read-Only (zero source, test, dependency, or Git history changes; `M backend/storage/assets/assets_index.json` preserved untouched)

---

## 1. Audit Methodology

All claims in `POLYGEN_GEM_04_IMPLEMENTATION_REPORT.md` were independently tested via:
1. Git branch, HEAD, and working-tree verification.
2. A 12-case collision precision/recall dataset (6 positive collisions, 6 negative non-collisions/intentional joints) executed against `AssemblyEngine.assemble()`.
3. Full end-to-end `DemoProvider.generate()` execution across all 8 object families at `high` complexity with `tracemalloc` memory profiling and raw glTF 2.0 JSON chunk parsing.
4. Read-only probing of local LLM ports (`127.0.0.1:11434` Ollama, `127.0.0.1:1234` LM Studio) and `LocalLLMPlanner` unit/fallback verification.
5. Full backend regression test suite execution (`pytest tests/ -q`).

---

## 2. Git Integrity

| Check | Result | Status |
| :--- | :--- | :---: |
| Current branch | `integration/ajay-sahil` | **VERIFIED PASS** |
| Current HEAD | `0104e88e4f8b6a96c5d71df6cd45edb4d2ed66e3` | **VERIFIED PASS** |
| `backend/storage/assets/assets_index.json` preserved | Untouched (`M backend/storage/assets/assets_index.json`) | **VERIFIED PASS** |
| `UVUnwrapper.MAX_SAFE_FACES` | `175_000` at `backend/mesh_processing/uv_unwrapper.py:85` | **VERIFIED PASS** |

---

## 3. Regression Test Results

```bash
cd /Users/ajaykowkuntla/Desktop/PolyGen/PolyGen/backend && .venv/bin/python -m pytest tests/ -q
```
- **Result:** **`213 passed, 0 failed`** in `9.56s` — **VERIFIED PASS**.

---

## 4. Collision Detection Precision & Recall

Evaluated on an independent 12-case dataset (`scratch/gem04_1_audit_results.json`):
- **True Positives (TP):** `5` (`pos_1_hollow_shade_in_base`, `pos_2_thin_box_in_box`, `pos_3_thin_panel_in_cyl`, `pos_4_overlapping_boxes`, `pos_6_overlapping_spheres`)
- **False Positives (FP):** `0`
- **True Negatives (TN):** `6` (`neg_1_desk_lamp_high`, `neg_2_dining_chair_high`, `neg_3_near_contact_boxes`, `neg_4_pin_inside_hollow_bezel`, `neg_5_hub_in_tire_related`, `neg_6_surface_touching_boxes`)
- **False Negatives (FN):** `1` (`pos_5_torus_intersecting_cyl`)

**Metrics:**
- **Precision:** **`1.0000`** (100%) — **VERIFIED PASS**
- **Recall:** **`0.8333`** (83.33%) — **PARTIALLY VERIFIED** (`pos_5_torus_intersecting_cyl` missed because the off-center cylinder's AABB volume vs. thin torus produced `overlap_ratio < 0.40` broad-phase threshold).

---

## 5. Geometry Findings Across All 8 Families

All 8 families (`high` complexity) completed `DemoProvider.generate()` with:
- **`structural_score = 1.00`** on **8 / 8** families (including `dining_chair`, confirming `leg_stretcher_right -> leg_fr` fix) — **VERIFIED PASS**.
- **`floating_attachments = 0`** and **`collision_passed = True`** on **8 / 8** families — **VERIFIED PASS**.

---

## 6. GLB Export Fidelity Results

Raw glTF 2.0 JSON chunk inspection across all 8 `high`-complexity GLBs (`scratch/gem04_1_audit_results.json`):

| Object | Polys | GLTF Nodes | GLTF Materials | Alpha Modes | `NORMAL` | `TEXCOORD_0` | `baseColorTexture` & `MR` | Status |
| :--- | :-: | :-: | :-: | :--- | :-: | :-: | :-: | :---: |
| `desk_lamp` | 7,312 | 9 | 4 | `['OPAQUE']` | Yes | Yes | Yes | **VERIFIED PASS** |
| `dining_chair` | 6,680 | 13 | 2 | `['OPAQUE']` | Yes | Yes | Yes | **VERIFIED PASS** |
| `dslr_camera` | 4,972 | 9 | 5 | `['BLEND', 'OPAQUE']` | Yes | Yes | Yes | **VERIFIED PASS** |
| `bluetooth_speaker` | 5,628 | 19 | 4 | `['OPAQUE']` | Yes | Yes | Yes | **VERIFIED PASS** |
| `quadrotor_drone` | 2,524 | 20 | 3 | `['OPAQUE']` | Yes | Yes | Yes | **VERIFIED PASS** |
| `compact_car` | 8,136 | 22 | 7 | `['BLEND', 'OPAQUE']` | Yes | Yes | Yes | **VERIFIED PASS** |
| `residential_house` | 1,456 | 10 | 7 | `['BLEND', 'OPAQUE']` | Yes | Yes | Yes | **VERIFIED PASS** |
| `wall_clock` | 1,016 | 29 | 4 | `['OPAQUE']` | Yes | Yes | Yes | **VERIFIED PASS** |

- **`MASK` alphaMode:** Supported in code path, **NOT TESTED** in current 8 object families.
- **QEM Fallback Note:** `PipelineAdapter` skips `_export_multi_material_glb()` when `qem_applied=True` (falling back to single-material GLB). None of the 8 `high`-complexity models triggered QEM.

---

## 7. Local LLM Integration Status

| Capability | Status | Evidence |
| :--- | :---: | :--- |
| API compatibility (`openai_compatible`, `lm_studio`, `ollama`) | **VERIFIED PASS** | Inspected `LocalLLMPlanner._call_local_runtime()` |
| Strict JSON parsing & Pydantic validation | **VERIFIED PASS** | `test_llm_json_parsing_and_validation` |
| Timeout, invalid JSON & deterministic fallback | **VERIFIED PASS** | `test_llm_planner_timeout_and_invalid_json_fallback` |
| Live local runtime connection | **NOT TESTED** | `ollama_11434: False`, `lm_studio_1234: False` in sandbox |
| Real local model inference & `ObjectSpecification` accuracy | **NOT TESTED** | No local LLM server/weights running; real inference is unverified |

---

## 8. Performance Comparison (GEM-03 vs. GEM-04, `high` Complexity, `tracemalloc` Active)

| Object | GEM-03 (`gem03_1_audit`, single-mat) Time / RAM | GEM-04 (`gem04_1_audit`, multi-mat) Time / RAM | Delta |
| :--- | :-: | :-: | :--- |
| `desk_lamp` | 1.1058s / 34.51 MB | 1.4388s / 34.40 MB | +0.33s (per-component UV + multi-mat export) |
| `dining_chair` | 1.4132s / 33.32 MB | 1.7317s / 33.33 MB | +0.32s |
| `dslr_camera` | 0.6456s / 33.79 MB | 0.9288s / 33.18 MB | +0.28s |
| `bluetooth_speaker` | 0.6253s / 33.77 MB | 1.1238s / 33.45 MB | +0.50s (+11 new grille/cone/radiator parts) |
| `quadrotor_drone` | 0.4280s / 30.62 MB | 0.5619s / 30.61 MB | +0.13s |
| `compact_car` | 0.9453s / 35.03 MB | 1.3410s / 35.26 MB | +0.40s (+4 wheel arches + 7 materials) |
| `residential_house` | 0.2596s / 32.97 MB | 0.3466s / 32.96 MB | +0.09s |
| `wall_clock` | 0.2871s / 28.43 MB | 0.4059s / 28.42 MB | +0.12s |

*(Both runs measured identically under `tracemalloc` active; memory footprint remained virtually unchanged at `28.42–35.26 MB`.)*

---

## 9. Visual Inspection Findings

Confirmed against `scratch/gem04_screenshots/*_high.png` (rendered in Brave + Three.js with 0 errors):
- **Improved:** Smooth specular shading on curved `desk_lamp` shade and `dslr_camera` lens (`NORMAL` attributes), `BLEND` translucent car cabin, and `bluetooth_speaker` grille/drivers/radiators.
- **Remaining Visual Defect:** `compact_car` `wheel_arch_*` fender flares sit slightly high on the upper fender edge rather than forming semicircular wheel-well cutouts.

---

## 10. Remaining Defects & Recommended GEM-05 Priorities

1. **P2 — Hollow Torus Off-Center Overlap (`Recall = 0.8333`):** Lower broad-phase `overlap_ratio` threshold (e.g. `0.15`) before narrow-phase hollow-cavity filtering in `QualityEvaluator.validate_collisions()`.
2. **P2 — Live Local LLM Inference Verification:** Test `LocalLLMPlanner` against a real running Ollama/LM Studio model on host.
3. **P2 — `compact_car` Semicircular Wheel-Arch Wells:** Replace rectangular `wheel_arch_*` bars with extruded semicircular fender arches.
4. **P3 — Multi-Material Preservation When QEM Runs:** Preserve per-material face groups or bake multi-material maps when `qem_applied=True`.

### Verdict
**GEM-04 is genuinely ready for further development:** all 213 backend tests pass, multi-material PBR + `BLEND` transparency + `NORMAL` attributes are verified in exported GLBs, `dining_chair` structural integrity is fixed (`1.00`), and collision precision is `100%` (`recall 83.33%`).
