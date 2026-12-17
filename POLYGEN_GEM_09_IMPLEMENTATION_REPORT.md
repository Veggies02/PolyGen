# PolyGen GEM-09 Implementation Report — Native Project Management & Persistence

## 1. Architecture

PolyGen GEM-09 introduces native `.polygen` project persistence while keeping external `.glb` model export separate:

- **Backend Project Engine (`backend/project_engine/`):**
  - `project_format.py`: Defines `ProjectManifest`, `ProjectAssetRefs`, schema versioning (`1.0.0`), legacy `0.9.x` migration (`migrate_manifest_dict`), future-version rejection (`UnsupportedProjectVersionError`), and path-traversal-safe ZIP packing/unpacking (`pack_polygen_archive`, `unpack_polygen_archive`).
  - `project_store.py`: Manages isolated project directories under `backend/storage/projects/<project_id>/` using atomic temp-file writes (`os.replace`) so interrupted saves do not corrupt project files, leaving `backend/storage/assets/assets_index.json` untouched.
- **Backend Project API (`backend/app/api/routes_projects.py`):** Mounted at `/api/projects`.
- **Frontend Persistence & UI:** `ProjectBrowserView.tsx`, `projectRecovery.ts`, `Canvas3D.tsx` (`exportFullSceneGlbBase64` / `loadSceneFromGlbBase64`), `Sidebar.tsx`, `Header.tsx`, `App.tsx`, `api/client.ts`, `types/index.ts`.

---

## 2. Native `.polygen` File Format

A `.polygen` file is a standard DEFLATE-compressed ZIP archive containing:
- `manifest.json`: `format` (`"polygen-project"`), `schema_version` (`"1.0.0"`), `app_compatibility`, `project_id`, `name`, `created_at`, `updated_at`, `prompt`, `style`, `poly_budget`, `units`, `settings`, `hierarchy` (full `SceneHierarchyNode` tree), `modeling_history`, `assets` references, and `metadata`.
- `assets/scene.glb`: Full editable hierarchical glTF 2.0 binary preserving all nodes, transforms, PBR materials, textures, `NORMAL`, and `TEXCOORD_0`.
- `assets/thumbnail.png` (optional) and `assets/textures/*` (optional project-local textures).

---

## 3. Project APIs (`backend/app/api/routes_projects.py`)

| Method & Path | Purpose |
|---|---|
| `POST /api/projects` | Create a new project with manifest, GLB, hierarchy, and history |
| `GET /api/projects` | List projects sorted by `updated_at` descending |
| `GET /api/projects/{project_id}` | Load project manifest, metadata, and base64 `scene.glb` |
| `PUT /api/projects/{project_id}` & `POST /api/projects/{project_id}/save` | Atomic project update / rename / save |
| `POST /api/projects/{project_id}/duplicate` | Duplicate project into an isolated directory |
| `DELETE /api/projects/{project_id}` | Delete project directory |
| `POST /api/projects/import` | Validate, migrate, and import `.polygen` ZIP archive safely |
| `GET /api/projects/{project_id}/export` | Download `.polygen` ZIP archive |

---

## 4. Frontend Features, Autosave & Recovery

- **Project Browser (`ProjectBrowserView.tsx`):** Accessible from the sidebar (`Projects (.polygen)`), supporting Open, Rename, Duplicate, Delete (with confirmation), Import `.polygen`, Export `.polygen`, and New Project from Studio.
- **Studio Persistence Bar (`App.tsx`):** Displays active project name, live save status (`saved`, `unsaved`, `saving`, `error`), `Save .polygen`, `Save As`, and `Export .polygen`.
- **Autosave & Crash Recovery (`projectRecovery.ts`, `App.tsx`):** Debounced 30-second autosave when dirty (`isDirty`) that writes a recovery snapshot to `localStorage` (`polygen_recovery_session_v1`, stripping GLB payloads `> 4 MB` to avoid quota overflow) and auto-saves to the backend when a project is open. On startup, if an unsaved recovery session exists, a **Recover Unsaved Session** action restores it in Studio.

---

## 5. Versioning & Archive Security

- **Versioning:** `0.9.x` manifests are automatically migrated to `1.0.0` (`migrated_from_version` recorded in `metadata`). Unsupported future major versions (`>= 2.0.0`) raise `UnsupportedProjectVersionError` (HTTP 422).
- **Security:** `validate_safe_zip_member` and `unpack_polygen_archive` reject `..` path traversals, absolute paths, backslashes, drive prefixes, symlinks, >256 entries, and >100 MB uncompressed payloads, and verify `dest_path.is_relative_to(dest_root)`.

---

## 6. Test Results

| Check | Command | Result |
|---|---|---|
| Backend Full Suite | `cd backend && .venv/bin/python -m pytest tests/ -q` | **244 passed, 5 warnings** (0 failed; includes cross-milestone GEM-06..12 `.polygen` round-trip test; `UVUnwrapper.MAX_SAFE_FACES == 175_000` preserved) |
| Frontend TypeScript | `cd frontend && npx tsc --noEmit` | **0 errors** |
| Frontend Unit Tests | `cd frontend && npm test` | **28 passed, 0 failed** (7 suites) |
| Frontend Prod Build | `cd frontend && npm run build` | **Built in 318ms** |

### Cross-Milestone Integration Updates
- Extended `RecoverySnapshot` in `frontend/src/utils/projectRecovery.ts` and `handleRestoreRecovery` / autosave in `frontend/src/App.tsx` to preserve and restore `parametricComponents`, `sketches`, `featureHistory`, `materials`, and `materialAssignments` (including re-applying procedural materials after GLB reload).
- Added `test_gem09_cross_milestone_full_project_roundtrip` in `backend/tests/test_gem09_project_persistence.py` verifying `.polygen` export/import round-trip across GEM-06..12.

---

## 7. Known Limitations

- Full-stack browser E2E clicking through the Project Browser and Studio Save buttons against live FastAPI/Vite servers was not separately automated in this pass; backend APIs, `.polygen` ZIP round-trip/security/migration, frontend recovery helpers, TypeScript compilation, and production build were all directly executed and verified.
- Recovery snapshots stored in `localStorage` omit `sceneGlbBase64` when the encoded GLB exceeds 4 MB (preserving metadata/hierarchy instead).
