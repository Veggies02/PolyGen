# PolyGen GEM-10 Implementation Report — Parametric Modeling & Non-Destructive Modifiers

## 1. Architecture

PolyGen GEM-10 introduces a parametric geometry layer and non-destructive modifier stack integrated with GEM-06 assemblies, GEM-07 editing, GEM-08 modeling operations, and GEM-09 `.polygen` persistence:

- **Parametric Primitives & Validation (`frontend/src/modeling/modifiers/`):**
  - `modifierTypes.ts`: Defines `ParametricPrimitiveType`, `ModifierType`, `ModifierInstance`, `ParametricComponentState`, `ParametricDependency`, and `EvaluationSettings`.
  - `modifierValidation.ts`: Enforces parameter bounds (`PRIMITIVE_CONSTRAINTS`), torus `minorRadius < 0.95 * majorRadius`, rounded box bevel limits, and modifier parameter constraints.
  - `parametricPrimitives.ts`: Builds `THREE.BufferGeometry` for `box`, `sphere`, `cylinder`, `cone`, `torus`, `plane`, `rounded_box`, and `extruded_profile` with valid normals and UVs.
- **Modifier Stack & Evaluation Engine:**
  - `modifierRegistry.ts` & `modifierStack.ts`: Immutable stack operations (`addModifierToStack`, `removeModifierFromStack`, `reorderModifierInStack`, `toggleModifierInStack`, `updateModifierParamsInStack`).
  - `modifierEvaluator.ts`: Targeted single-component evaluation (`evaluateParametricComponent`), geometry caching keyed by component + parameters + active modifiers, monotonic `latestEvalToken` stale-evaluation cancellation, and explicit dependency propagation (`resolveParametricDependencies`).
- **Modifier Library (`frontend/src/modeling/modifiers/modifiers/`):**
  - `bevel.ts`: Real watertight bevel/chamfer via backend `manifold3d` (`modelingApi.bevelEdges`) with offline fallback.
  - `mirror.ts`: X/Y/Z mirror with clipping, triangle winding flip, normal recomputation, and `merge` support.
  - `array.ts`: Linear and circular radial array (`count`, `relativeOffset`, `constantOffset`, `rotationOffsetDeg`, `circularRadius`).
  - `subdivision.ts`: Midpoint triangle subdivision (`level` 1–3) with polygon budget protection (`maxTriangles = 60,000`) and optional smooth normal averaging.

---

## 2. `.polygen` Persistence & GLB Export

- **`.polygen` Persistence (`backend/project_engine/project_format.py`, `project_store.py`, `routes_projects.py`):**
  - Added `parametric_components` and `evaluation_settings` to `ProjectManifest` with backward-compatible migration for legacy `0.9.x` and pre-GEM-10 manifests.
  - Saving and reopening a `.polygen` project restores editable parameter values, modifier stacks, order, enabled states, dependencies, and applied modifier history.
- **GLB Export (`Canvas3D.tsx`):**
  - `Canvas3D` renders the evaluated `BufferGeometry` on each `THREE.Mesh` while preserving the original base geometry in `parametricBaseGeoRef`, so `GLTFExporter` exports the exact evaluated scene while `.polygen` retains full parametric editability.

---

## 3. Frontend Integration (`ModelInspector.tsx`, `App.tsx`, `Canvas3D.tsx`)

- Added **Parametric & Modifiers** collapsible panel in `ModelInspector` with:
  - Attach Modifier Stack / Make Parametric Box actions
  - Live parameter inputs + Reset Parameters
  - Add / Remove / Reorder (`↑`/`↓`) / Enable-Disable / Edit Modifier controls
  - Apply Modifiers Permanently action
  - Evaluation status badge (`idle`, `evaluating`, `cached`, `error`) with 180 ms debounced reevaluation.

---

## 4. Files Changed / Added

### Backend
- `backend/project_engine/project_format.py`, `backend/project_engine/project_store.py`, `backend/app/api/routes_projects.py`: Added `parametric_components` & `evaluation_settings` persistence and migration.
- `backend/tests/test_gem10_parametric_persistence.py`: Added `.polygen` parametric round-trip & migration tests.

### Frontend
- `frontend/src/modeling/modifiers/{modifierTypes.ts, modifierValidation.ts, parametricPrimitives.ts, modifierRegistry.ts, modifierStack.ts, modifierEvaluator.ts}`
- `frontend/src/modeling/modifiers/modifiers/{bevel.ts, mirror.ts, array.ts, subdivision.ts}`
- `frontend/src/api/client.ts`, `frontend/src/types/index.ts`, `frontend/src/components/viewer/{Canvas3D.tsx, ModelInspector.tsx}`, `frontend/src/App.tsx`
- `frontend/src/api/__tests__/gem10_modifiers.test.mjs`

---

## 5. Verification Results

| Check | Command | Result |
|---|---|---|
| Backend Full Suite | `cd backend && .venv/bin/python -m pytest tests/ -q` | **244 passed, 5 warnings** (0 failed; `UVUnwrapper.MAX_SAFE_FACES == 175_000` preserved) |
| Frontend TypeScript | `cd frontend && npx tsc --noEmit` | **0 errors** |
| Frontend Unit Tests | `cd frontend && npm test` | **28 passed, 0 failed** (7 suites) |
| Frontend Prod Build | `cd frontend && npm run build` | **Built in 318ms** |

### Cross-Milestone Integration Updates
- Updated `applyEvaluatedGeometry` in `frontend/src/components/viewer/Canvas3D.tsx` to preserve `mesh.material`/`userData` and automatically compute vertex normals and planar fallback UVs when modifier outputs lack `normal` or `uv` attributes, ensuring compatibility with GEM-12 procedural PBR materials.

---

## 6. Known Limitations

- Parametric dependency links (`ParametricDependency`) are supported in the evaluator and persisted in `.polygen`, and must be explicitly configured on `ParametricComponentState` rather than being auto-inferred across unrelated components.
- Full-stack browser UI click-testing of the Modifier Stack panel against live FastAPI/Vite servers was not separately run in this pass; primitive generation, modifiers, dependency propagation, `.polygen` persistence, TypeScript compilation, and production bundle build were all directly executed and verified.
