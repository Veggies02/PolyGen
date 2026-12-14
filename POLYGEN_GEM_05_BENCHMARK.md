# PolyGen GEM-05 Benchmark Report

**Branch:** `integration/ajay-sahil`  
**Base HEAD:** `0104e88e4f8b6a96c5d71df6cd45edb4d2ed66e3`  
**Benchmark Script:** `scratch/run_gem05_benchmarks.py`  
**Raw Results:** `scratch/gem05_benchmark_results.json`

---

## 1. Collision Intelligence Benchmark (GEM-04.1 vs GEM-05)

### Original 12-Case Dataset (`run_gem04_1_audit.py` equivalent)

| Metric | GEM-04.1 | GEM-05 | Delta |
|---|---:|---:|---:|
| True Positives (TP) | 5 | **6** | +1 (`pos_5_torus_intersecting_cyl` fixed) |
| False Positives (FP) | 0 | **0** | 0 |
| True Negatives (TN) | 6 | **6** | 0 |
| False Negatives (FN) | 1 | **0** | -1 |
| Precision | 100.00% | **100.00%** | 0.00% |
| Recall | 83.33% | **100.00%** | +16.67% |
| F1 Score | 0.9091 | **1.0000** | +0.0909 |

### Expanded 44-Case Collision Dataset (GEM-05)

Covers torus-cylinder, torus-box, hollow-solid, thin embedded parts, mechanical joints (all 8 showcase objects + custom joint), near-contact, separated, curved geometry, partial intersections, and non-intersecting overlapping AABBs.

| Metric | Value |
|---|---:|
| Total Cases | 44 |
| True Positives (TP) | 20 |
| False Positives (FP) | 1 (`neg_24_diagonal_cyl_aabb_overlap_only`) |
| True Negatives (TN) | 23 |
| False Negatives (FN) | 0 |
| **Precision** | **95.24%** (0.9524) |
| **Recall** | **100.00%** (1.0000) |
| **F1 Score** | **0.9756** |

**Confusion Matrix (44 Cases):**

|  | Predicted Collision | Predicted Clear |
|---|---:|---:|
| **Actual Collision (20)** | 20 (TP) | 0 (FN) |
| **Actual Clear (24)** | 1 (FP) | 23 (TN) |

*Documented Single FP Limitation:* `neg_24_diagonal_cyl_aabb_overlap_only` places a sphere inside the empty corner of a 45-degree rotated cylinder's AABB (`overlap = 1.0`), which passes the `overlap < 0.45` narrow-phase gate without an OBB/FCL check (`python-fcl` and `rtree` are not installed in the backend `.venv`).

---

## 2. Showcase Object Benchmarks (Deterministic Pipeline, `high` Quality)

Measured via `DemoProvider.generate(..., quality="high", style="realistic")` with `tracemalloc` peak memory tracking.

| Object | Total Latency (s) | Collision Val (s) | Export (s) | Peak RAM (MB) | Polys | Verts | Components | Materials | GLB Size (B) | Structural Score | Collisions |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `desk_lamp` | 0.518 | 0.0035 | 0.2398 | 30.35 | 2,096 | 1,658 | 7 | 3 | 91,456 | 1.0 | 0 |
| `dining_chair` | 0.789 | 0.0040 | 0.2748 | 29.69 | 2,816 | 2,132 | 8 | 2 | 118,040 | 1.0 | 0 |
| `dslr_camera` | 0.310 | 0.0026 | 0.1576 | 29.51 | 1,444 | 1,131 | 6 | 5 | 69,392 | 1.0 | 0 |
| `bluetooth_speaker` | 0.619 | 0.0177 | 0.3313 | 31.10 | 2,940 | 2,448 | 19 | 4 | 134,768 | 1.0 | 0 |
| `quadrotor_drone` | 0.303 | 0.0160 | 0.1517 | 29.10 | 956 | 1,063 | 18 | 3 | 71,476 | 1.0 | 0 |
| `compact_car` | 0.911 | 0.0187 | 0.5003 | 32.39 | 4,436 | 3,755 | 19 | 5 | 204,580 | 1.0 | 0 |
| `residential_house` | 0.140 | 0.0046 | 0.0591 | 31.49 | 176 | 354 | 9 | 6 | 39,128 | 1.0 | 0 |
| `wall_clock` | 0.152 | 0.0024 | 0.0737 | 27.82 | 472 | 540 | 5 | 4 | 39,484 | 1.0 | 0 |

### `compact_car` Multi-Budget Comparison

| Budget | Total Latency (s) | Peak RAM (MB) | Polys | GLB Size (B) | Structural Score | Collisions |
|---|---:|---:|---:|---:|---:|---:|
| `low` | 0.902 | 32.47 | 4,436 | 204,344 | 1.0 | 0 |
| `medium` | 0.914 | 32.67 | 4,436 | 204,572 | 1.0 | 0 |
| `high` | 0.911 | 32.39 | 4,436 | 204,580 | 1.0 | 0 |

---

## 3. GLB Alpha Mode & PBR Verification

Tested end-to-end via `AssemblyEngine.assemble()` + `PipelineAdapter.process()` (`mask_grille_test.glb`, 17,548 bytes, 3 materials):
- `matte_body`: `alphaMode = "OPAQUE"`, `baseColorTexture = True`, `metallicRoughnessTexture = True`
- `grille_mask`: `alphaMode = "MASK"`, `alphaCutoff = 0.5`, `baseColorTexture = True`, `metallicRoughnessTexture = True`
- `tinted_glass`: `alphaMode = "BLEND"`, `baseColorTexture = True`, `metallicRoughnessTexture = True`
- All primitives across `mask_grille_test.glb` and all 8 showcase GLBs verified to contain `NORMAL` and `TEXCOORD_0` attributes, and rendered in Brave + Three.js `GLTFLoader` with **0 Three.js/WebGL errors**.

---

## 4. Live Local LLM Benchmark (`ollama_cli` / `qwen2.5-coder:3b`)

Ollama HTTP (`127.0.0.1:11434`) is blocked by host HTTP policy (`Port 11434 not allowed for HTTP`); live inference was executed via `LocalLLMPlanner.plan_with_fallback(..., runtime="ollama_cli", model="qwen2.5-coder:3b")`.

| # | Prompt | `used_llm` | Interpreted `object_name` | Category | Latency (s) | Fallback |
|---:|---|---|---|---:|---:|---|
| 1 | A sleek red metal desk lamp with a round weighted base and curved neck | True | `desk_lamp` | `furniture` | 3.725 | None |
| 2 | A classic oak dining chair with four legs and curved backrest | True | `dining_chair` | `furniture` | 4.410 | None |
| 3 | A matte black DSLR camera with cylindrical zoom lens | True | `dslr_camera` | `electronics` | 4.094 | None |
| 4 | A portable cylindrical bluetooth speaker with metallic grille | True | `bluetooth_speaker` | `electronics` | 4.139 | None |
| 5 | A futuristic quadcopter drone with four rotor arms | True | `quadrotor_drone` | `vehicles` | 6.808 | None |
| 6 | A glossy blue compact car with four wheels and rear spoiler | True | `compact_car` | `vehicles` | 5.019 | None |
| 7 | A two-story residential house with pitched roof | True | `residential_house` | `architecture` | 3.363 | None |
| 8 | A wooden analog wall clock with hour and minute hands | True | `wall_clock` | `everyday` | 4.963 | None |
| 9 | A tall stainless steel water bottle 25 cm tall | True | `bottle` | `everyday` | 3.285 | None |
| 10 | A minimalist round glass coffee table with wooden legs | True | `coffee_table` | `furniture` | 3.849 | None |

- **Live LLM Success Rate:** **10/10 (100%)**
- **Average LLM Latency:** **4.37 s** (vs `< 0.001 s` deterministic `PromptInterpreter`)
- **Fallback Verification:** `unavailable_model`, `invalid_json`, `schema_mismatch`, `timeout`, and `empty_response` all fall back cleanly to deterministic `PromptInterpreter` (`used_llm=False`).
