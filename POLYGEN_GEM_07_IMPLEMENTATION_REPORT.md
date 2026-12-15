# PolyGen GEM-07 Implementation Report — Interactive Assembly Editing

## 1. Features Implemented

PolyGen GEM-07 transforms PolyGen from a hierarchical procedural generator (GEM-06) into an interactive 3D assembly editor:

1. **Interactive Component & Assembly Selection (`Canvas3D.tsx`, `ModelInspector.tsx`):**
   - Viewport raycast click selection (`select`, `move`, `rotate`, `scale` modes) synchronized bidirectionally with the **Assembly Hierarchy** tree.
   - Emissive cyan subtree highlight for selected assemblies and single-component highlight for leaf meshes.
   - Displays component/assembly name, ID, parent assembly, dimensions (m), local position, rotation, scale, and material name.
2. **Three.js `TransformControls` & Numeric Transform Editing (`Canvas3D.tsx`, `ModelInspector.tsx`):**
   - Attaches `TransformControls` directly to the selected `THREE.Object3D` node (component or assembly) with `world` (`Global`) and `local` (`Local`) coordinate space switching.
   - Numeric X/Y/Z inputs for Position, Rotation (deg), and Scale update the live Three.js node immediately without rebuilding the model.
   - Transforming a parent assembly moves/rotates/scales all descendants while preserving child-relative transforms.
3. **Component & Assembly Properties Editor (`ModelInspector.tsx`, `Canvas3D.tsx`):**
   - Live Geometry Dimensions (W/H/D in meters) via targeted node scaling.
   - Live Material Editor (Base Color, Metallic, Roughness, Opacity/Transparency) with subtree propagation when an assembly is selected.
   - Independent visibility toggles (`Eye` / `EyeOff`) per assembly and component.
4. **Add & Remove Subassemblies via `SubassemblyLibrary` (`backend/app/api/routes_mesh.py`, `ModelInspector.tsx`, `Canvas3D.tsx`):**
   - `GET /api/mesh/subassemblies` exposes all 20 GEM-06 `SubassemblyLibrary` builders (mechanical, electronics, structural).
   - `POST /api/mesh/subassemblies/build` constructs parameterized `AssemblySpec` subassemblies via `AssemblyEngine` + `PipelineAdapter._export_multi_material_glb()` and inserts them into the selected parent node via `GLTFLoader.parse()`.
   - Safe node removal detaches the node, clears stale selection/gizmo references, prevents root deletion, and caches the detached `THREE.Object3D` for Undo.
5. **Undo / Redo History (`frontend/src/utils/assemblyHistory.ts`, `App.tsx`, `ModelInspector.tsx`):**
   - Reversible command/delta history (`MAX_EDIT_HISTORY = 50`, no full-GLB snapshots) covering transforms, materials, visibility, node addition, and node removal.
   - Toolbar Undo/Redo buttons + `Cmd/Ctrl + Z` and `Cmd/Ctrl + Shift + Z` keyboard shortcuts.
6. **Modified Hierarchical GLB Export (`Canvas3D.tsx`):**
   - `GLTFExporter` serializes the live edited `gltf.scene` graph (`{ binary: true }`) after temporarily clearing temporary selection emissive tints, preserving nested glTF parent-child `nodes`, edited local transforms, and edited materials.

---

## 2. Files Changed / Added

### Backend
- `backend/app/api/routes_mesh.py`: Added `SUBASSEMBLY_CATALOG`, `GET /api/mesh/subassemblies`, and `POST /api/mesh/subassemblies/build`.
- `backend/tests/test_gem07_assembly_editing.py`: Added API & hierarchical subassembly GLB tests.

### Frontend
- `frontend/src/types/index.ts`: Extended `SceneHierarchyNode` with `position`, `rotation`, `scale`, `materialProps`; added `MaterialEditProps`, `SubassemblyCatalogItem`, `SubassemblyBuildResponse`, and `SceneEditorBridge`.
- `frontend/src/utils/assemblyHistory.ts`: Implemented immutable Undo/Redo history manager (`pushEditAction`, `stepUndo`, `stepRedo`, `MAX_EDIT_HISTORY = 50`).
- `frontend/src/api/client.ts`: Added `getSubassemblies()` and `buildSubassembly()`.
- `frontend/src/components/viewer/Canvas3D.tsx`: Added viewport raycast selection, `TransformControls` node attachment & drag-commit, `SceneEditorBridge` imperative scene mutations, and clean edited `GLTFExporter` export.
- `frontend/src/components/viewer/ModelInspector.tsx`: Added Undo/Redo header buttons, node metadata, numeric Transform/Dimension inputs, Material editor, Remove button, and Add Subassembly panel.
- `frontend/src/App.tsx`: Wired editing state, Undo/Redo handlers, `Cmd/Ctrl+Z` shortcuts, and `SceneEditorBridge` between `Canvas3D` and `ModelInspector`.
- `frontend/src/api/__tests__/gem07_editing.test.mjs`: Added Undo/Redo history unit tests.

---

## 3. Verification & Test Results

| Check | Command / Script | Result |
|---|---|---|
| Backend Full Suite | `cd backend && .venv/bin/python -m pytest tests/ -q` | **228 passed, 5 warnings** (0 failed; `UVUnwrapper.MAX_SAFE_FACES == 175_000` preserved) |
| Frontend TypeScript | `cd frontend && npx tsc --noEmit` | **0 errors** |
| Frontend Unit Tests | `cd frontend && npm test` | **12 passed, 0 failed** (2 suites) |
| Frontend Prod Build | `cd frontend && npm run build` | **Built in 278ms** |
| Edited GLB Round-Trip | `node scratch/verify_gem07_editing_glb.mjs` (Brave + Three.js) | **`ok: true`**, `mobilityY: 0.25`, `wheelScaleX: 1.2`, `wheelColor: '#ef4444'`, `wheelRoughness: 0.2`, `parentName: 'MobilityAssembly'` |

---

## 4. Remaining Limitations

- Live interactive UI pointer clicking inside the full running Vite + FastAPI dev servers (clicking the `Add to Assembly` button and dragging `TransformControls` handles with a mouse in the full app UI) was not separately automated in a full-stack browser session in this pass; Three.js `GLTFLoader` / `GLTFExporter` round-trip, backend subassembly APIs, TypeScript compilation, and Undo/Redo state transitions were all directly executed and verified.
- Numeric dimension edits scale the selected node cleanly without re-tessellating procedural primitives on the backend.
