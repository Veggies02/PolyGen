"""
GEM-08 Computational Geometry Operations Engine.
Provides real, topology-preserving 3D modeling operations:
- Boolean CSG (Union, Difference, Intersection) via manifold3d
- Plane Slicing with optional watertight capping (positive, negative, both)
- Topological Face Extrusion (positive/negative distance)
- Topological Face Inset with inversion guard
- Edge Bevel & Chamfer with segment count control
"""

from __future__ import annotations

import base64
import io
import math
from collections import Counter
from typing import Any, Dict, List, Optional, Sequence, Tuple

import manifold3d
import numpy as np
import trimesh


class ModelingOperationError(ValueError):
    """Raised when a modeling operation receives invalid inputs or cannot be completed safely."""


def _glb_b64_to_trimesh(glb_b64: str) -> trimesh.Trimesh:
    if not glb_b64:
        raise ModelingOperationError("Empty GLB payload.")
    try:
        raw = base64.b64decode(glb_b64)
        loaded = trimesh.load(io.BytesIO(raw), file_type="glb", force="mesh")
        if isinstance(loaded, trimesh.Scene):
            geoms = list(loaded.geometry.values())
            if not geoms:
                raise ModelingOperationError("GLB contains no mesh geometry.")
            loaded = trimesh.util.concatenate(geoms)
        if not isinstance(loaded, trimesh.Trimesh) or len(loaded.faces) == 0:
            raise ModelingOperationError("Decoded object is not a valid non-empty Trimesh.")
        return loaded
    except ModelingOperationError:
        raise
    except Exception as exc:
        raise ModelingOperationError(f"Failed to decode GLB mesh: {exc}") from exc


def _trimesh_to_glb_b64(mesh: trimesh.Trimesh, name: str = "modeled_mesh") -> str:
    m = mesh.copy()
    m.fix_normals()
    # Ensure valid UVs so Three.js PBR textures/shaders never fail
    if not hasattr(m.visual, "uv") or m.visual.uv is None or len(m.visual.uv) != len(m.vertices):
        verts = m.vertices
        span = np.maximum(m.extents, 1e-4)
        u = np.clip((verts[:, 0] - m.bounds[0, 0]) / span[0], 0.0, 1.0)
        v = np.clip((verts[:, 1] - m.bounds[0, 1]) / span[1], 0.0, 1.0)
        m.visual = trimesh.visual.TextureVisuals(uv=np.column_stack([u, v]))
    scene = trimesh.Scene()
    scene.add_geometry(m, node_name=name, geom_name=name)
    raw = scene.export(file_type="glb", include_normals=True)
    glb_bytes = raw if isinstance(raw, bytes) else bytes(raw)
    return base64.b64encode(glb_bytes).decode("ascii")


def _validate_mesh(mesh: trimesh.Trimesh, label: str = "mesh") -> None:
    if mesh is None or len(mesh.vertices) == 0 or len(mesh.faces) == 0:
        raise ModelingOperationError(f"{label} has no geometry.")
    if not np.all(np.isfinite(mesh.vertices)):
        raise ModelingOperationError(f"{label} contains non-finite vertex coordinates.")


def _to_manifold(mesh: trimesh.Trimesh, label: str = "mesh") -> manifold3d.Manifold:
    _validate_mesh(mesh, label)
    m = mesh.copy()
    m.merge_vertices()
    if not m.is_watertight:
        trimesh.repair.fill_holes(m)
    if not m.is_watertight:
        raise ModelingOperationError(
            f"'{label}' is not a closed watertight solid (required for manifold CSG/capped slicing)."
        )
    mf_mesh = manifold3d.Mesh(
        vert_properties=np.asarray(m.vertices, dtype=np.float32),
        tri_verts=np.asarray(m.faces, dtype=np.uint32),
    )
    mf = manifold3d.Manifold(mf_mesh)
    if mf.is_empty():
        raise ModelingOperationError(f"'{label}' could not form a valid manifold solid.")
    return mf


def _from_manifold(mf: manifold3d.Manifold) -> trimesh.Trimesh:
    if mf.is_empty():
        raise ModelingOperationError("Operation resulted in empty geometry (no overlapping or remaining volume).")
    mm = mf.to_mesh()
    verts = np.asarray(mm.vert_properties[:, :3], dtype=np.float64)
    faces = np.asarray(mm.tri_verts, dtype=np.int64)
    if len(faces) == 0:
        raise ModelingOperationError("Operation produced zero triangles.")
    out = trimesh.Trimesh(vertices=verts, faces=faces, process=True)
    out.fix_normals()
    _validate_mesh(out, "result")
    return out


def _mesh_stats(mesh: trimesh.Trimesh, name: str) -> Dict[str, Any]:
    return {
        "glb_base64": _trimesh_to_glb_b64(mesh, name=name),
        "poly_count": int(len(mesh.faces)),
        "vertex_count": int(len(mesh.vertices)),
        "is_watertight": bool(mesh.is_watertight),
        "dimensions": [round(float(x), 4) for x in mesh.extents],
    }


class ModelingOperations:
    """Stateless computational geometry operations on Trimesh / GLB meshes."""

    @classmethod
    def boolean_op(
        cls,
        glb_a_b64: str,
        glb_b_b64: str,
        operation: str,
        result_name: str = "boolean_result",
    ) -> Dict[str, Any]:
        op = operation.lower().strip()
        if op not in {"union", "difference", "intersection"}:
            raise ModelingOperationError(f"Unsupported boolean operation '{operation}'.")

        ma = _glb_b64_to_trimesh(glb_a_b64)
        mb = _glb_b64_to_trimesh(glb_b_b64)
        mfa = _to_manifold(ma, "solid_a")
        mfb = _to_manifold(mb, "solid_b")

        if op == "union":
            res_mf = mfa + mfb
        elif op == "difference":
            res_mf = mfa - mfb
        else:
            res_mf = mfa ^ mfb

        out_mesh = _from_manifold(res_mf)
        return {"success": True, "operation": op, **_mesh_stats(out_mesh, result_name)}

    @classmethod
    def slice_mesh(
        cls,
        glb_b64: str,
        plane_normal: Sequence[float],
        plane_origin: Sequence[float],
        keep: str = "positive",
        cap: bool = True,
        name: str = "sliced_mesh",
    ) -> Dict[str, Any]:
        keep_mode = keep.lower().strip()
        if keep_mode not in {"positive", "negative", "both"}:
            raise ModelingOperationError(f"Invalid slice keep mode '{keep}'.")

        n = np.asarray(plane_normal, dtype=np.float64)
        n_norm = float(np.linalg.norm(n))
        if n_norm < 1e-8 or not np.all(np.isfinite(n)):
            raise ModelingOperationError("Plane normal must be a non-zero finite vector.")
        n = n / n_norm

        orig = np.asarray(plane_origin, dtype=np.float64)
        if orig.shape != (3,) or not np.all(np.isfinite(orig)):
            raise ModelingOperationError("Plane origin must be a finite 3D point.")

        mesh = _glb_b64_to_trimesh(glb_b64)
        _validate_mesh(mesh, "slice_target")

        out: Dict[str, Any] = {"success": True, "cap": cap, "keep": keep_mode}

        if cap:
            mf = _to_manifold(mesh, "slice_target")
            d_pos = float(np.dot(n, orig))
            if keep_mode in {"positive", "both"}:
                pos_mesh = _from_manifold(mf.trim_by_plane(n.tolist(), d_pos))
                out["positive"] = _mesh_stats(pos_mesh, f"{name}_pos")
            if keep_mode in {"negative", "both"}:
                neg_mesh = _from_manifold(mf.trim_by_plane((-n).tolist(), -d_pos))
                out["negative"] = _mesh_stats(neg_mesh, f"{name}_neg")
        else:
            if keep_mode in {"positive", "both"}:
                pos_mesh = cls._slice_uncapped_numpy(mesh, n, orig)
                _validate_mesh(pos_mesh, "positive_slice")
                out["positive"] = _mesh_stats(pos_mesh, f"{name}_pos")
            if keep_mode in {"negative", "both"}:
                neg_mesh = cls._slice_uncapped_numpy(mesh, -n, orig)
                _validate_mesh(neg_mesh, "negative_slice")
                out["negative"] = _mesh_stats(neg_mesh, f"{name}_neg")

        return out

    @staticmethod
    def _slice_uncapped_numpy(
        mesh: trimesh.Trimesh,
        normal: np.ndarray,
        origin: np.ndarray,
    ) -> trimesh.Trimesh:
        """Pure-NumPy half-space triangle clipper (no shapely dependency)."""
        verts = mesh.vertices.tolist()
        new_faces: List[List[int]] = []
        d_verts = np.dot(mesh.vertices - origin, normal)
        edge_cache: Dict[Tuple[int, int], int] = {}

        def _interp(ia: int, ib: int) -> int:
            key = (min(ia, ib), max(ia, ib))
            if key in edge_cache:
                return edge_cache[key]
            da, db = float(d_verts[ia]), float(d_verts[ib])
            t = da / (da - db) if abs(da - db) > 1e-12 else 0.5
            pt = mesh.vertices[ia] + t * (mesh.vertices[ib] - mesh.vertices[ia])
            idx = len(verts)
            verts.append([float(pt[0]), float(pt[1]), float(pt[2])])
            edge_cache[key] = idx
            return idx

        for tri in mesh.faces:
            i0, i1, i2 = int(tri[0]), int(tri[1]), int(tri[2])
            ins = [i for i in (i0, i1, i2) if d_verts[i] >= -1e-7]
            outs = [i for i in (i0, i1, i2) if d_verts[i] < -1e-7]
            if len(ins) == 3:
                new_faces.append([i0, i1, i2])
            elif len(ins) == 1:
                a = ins[0]
                idx_a = [i0, i1, i2].index(a)
                b = [i0, i1, i2][(idx_a + 1) % 3]
                c = [i0, i1, i2][(idx_a + 2) % 3]
                new_faces.append([a, _interp(a, b), _interp(a, c)])
            elif len(ins) == 2:
                o = outs[0]
                idx_o = [i0, i1, i2].index(o)
                a = [i0, i1, i2][(idx_o + 1) % 3]
                b = [i0, i1, i2][(idx_o + 2) % 3]
                pa = _interp(b, o)
                pb = _interp(a, o)
                new_faces.append([a, b, pa])
                new_faces.append([a, pa, pb])

        if not new_faces:
            raise ModelingOperationError("Slice plane produced no geometry on the requested side.")
        out = trimesh.Trimesh(vertices=np.asarray(verts, dtype=np.float64), faces=np.asarray(new_faces, dtype=np.int64), process=True)
        out.fix_normals()
        return out

    @classmethod
    def extrude_faces(
        cls,
        glb_b64: str,
        face_indices: List[int],
        distance: float,
        name: str = "extruded_mesh",
    ) -> Dict[str, Any]:
        if not face_indices:
            raise ModelingOperationError("Select at least one face to extrude.")
        if not math.isfinite(distance) or abs(distance) < 1e-5:
            raise ModelingOperationError("Extrusion distance must be non-zero and finite.")

        mesh = _glb_b64_to_trimesh(glb_b64)
        _validate_mesh(mesh, "extrude_target")
        n_faces = len(mesh.faces)
        sel = sorted({int(i) for i in face_indices if 0 <= int(i) < n_faces})
        if not sel:
            raise ModelingOperationError("Selected face indices are out of bounds.")

        sel_set = set(sel)
        # Area-weighted normal of selected faces
        weighted = np.sum(mesh.face_normals[sel] * mesh.area_faces[sel, None], axis=0)
        wn = float(np.linalg.norm(weighted))
        if wn < 1e-8:
            raise ModelingOperationError("Selected faces have degenerate or cancelling normals.")
        extrude_dir = (weighted / wn) * float(distance)

        # Find directed boundary edges of the selected region
        edge_counts: Counter[Tuple[int, int]] = Counter()
        directed_edges: List[Tuple[int, int]] = []
        for fi in sel:
            a, b, c = int(mesh.faces[fi][0]), int(mesh.faces[fi][1]), int(mesh.faces[fi][2])
            for u, v in ((a, b), (b, c), (c, a)):
                directed_edges.append((u, v))
                key = (min(u, v), max(u, v))
                edge_counts[key] += 1

        boundary_directed = [(u, v) for (u, v) in directed_edges if edge_counts[(min(u, v), max(u, v))] == 1]
        if not boundary_directed:
            raise ModelingOperationError("Selected faces form a closed shell with no boundary loop to extrude.")

        verts = mesh.vertices.tolist()
        old_to_new: Dict[int, int] = {}
        for fi in sel:
            for vi in mesh.faces[fi]:
                vi_int = int(vi)
                if vi_int not in old_to_new:
                    old_to_new[vi_int] = len(verts)
                    p = mesh.vertices[vi_int] + extrude_dir
                    verts.append([float(p[0]), float(p[1]), float(p[2])])

        new_faces: List[List[int]] = []
        for fi in range(n_faces):
            if fi not in sel_set:
                new_faces.append([int(x) for x in mesh.faces[fi]])

        # Cap faces (flip winding if negative extrusion)
        for fi in sel:
            a, b, c = int(mesh.faces[fi][0]), int(mesh.faces[fi][1]), int(mesh.faces[fi][2])
            na, nb, nc = old_to_new[a], old_to_new[b], old_to_new[c]
            if distance >= 0:
                new_faces.append([na, nb, nc])
            else:
                new_faces.append([na, nc, nb])

        # Side walls along boundary loop
        for u, v in boundary_directed:
            nu, nv = old_to_new[u], old_to_new[v]
            if distance >= 0:
                new_faces.append([u, v, nv])
                new_faces.append([u, nv, nu])
            else:
                new_faces.append([u, nv, v])
                new_faces.append([u, nu, nv])

        out = trimesh.Trimesh(vertices=np.asarray(verts, dtype=np.float64), faces=np.asarray(new_faces, dtype=np.int64), process=True)
        out.fix_normals()
        _validate_mesh(out, "extruded_mesh")
        return {"success": True, "extruded_faces": len(sel), **_mesh_stats(out, name)}

    @classmethod
    def inset_faces(
        cls,
        glb_b64: str,
        face_indices: List[int],
        inset_distance: float,
        name: str = "inset_mesh",
    ) -> Dict[str, Any]:
        if not face_indices:
            raise ModelingOperationError("Select at least one face to inset.")
        if not math.isfinite(inset_distance) or inset_distance <= 0.0:
            raise ModelingOperationError("Inset distance must be positive.")

        mesh = _glb_b64_to_trimesh(glb_b64)
        _validate_mesh(mesh, "inset_target")
        n_faces = len(mesh.faces)
        sel = sorted({int(i) for i in face_indices if 0 <= int(i) < n_faces})
        if not sel:
            raise ModelingOperationError("Selected face indices are out of bounds.")

        sel_set = set(sel)
        edge_counts: Counter[Tuple[int, int]] = Counter()
        directed_edges: List[Tuple[int, int]] = []
        region_vert_ids: set[int] = set()
        for fi in sel:
            a, b, c = int(mesh.faces[fi][0]), int(mesh.faces[fi][1]), int(mesh.faces[fi][2])
            region_vert_ids.update((a, b, c))
            for u, v in ((a, b), (b, c), (c, a)):
                directed_edges.append((u, v))
                edge_counts[(min(u, v), max(u, v))] += 1

        boundary_directed = [(u, v) for (u, v) in directed_edges if edge_counts[(min(u, v), max(u, v))] == 1]
        if not boundary_directed:
            raise ModelingOperationError("Selected faces have no boundary loop to inset.")

        region_pts = mesh.vertices[list(region_vert_ids)]
        centroid = np.mean(region_pts, axis=0)
        dists = np.linalg.norm(region_pts - centroid, axis=1)
        min_radius = float(np.min(dists))
        if inset_distance >= min_radius * 0.92:
            raise ModelingOperationError(
                f"Inset distance ({inset_distance:.4f} m) is too large for selected region (max safe: {min_radius * 0.90:.4f} m)."
            )

        verts = mesh.vertices.tolist()
        old_to_new: Dict[int, int] = {}
        for vi in sorted(region_vert_ids):
            vec = centroid - mesh.vertices[vi]
            vlen = float(np.linalg.norm(vec))
            step = (vec / vlen) * inset_distance if vlen > 1e-8 else np.zeros(3)
            p = mesh.vertices[vi] + step
            old_to_new[vi] = len(verts)
            verts.append([float(p[0]), float(p[1]), float(p[2])])

        new_faces: List[List[int]] = [
            [int(x) for x in mesh.faces[fi]]
            for fi in range(n_faces)
            if fi not in sel_set
        ]
        # Inner inset triangles
        for fi in sel:
            a, b, c = int(mesh.faces[fi][0]), int(mesh.faces[fi][1]), int(mesh.faces[fi][2])
            new_faces.append([old_to_new[a], old_to_new[b], old_to_new[c]])
        # Rim quads connecting outer loop to inset loop
        for u, v in boundary_directed:
            nu, nv = old_to_new[u], old_to_new[v]
            new_faces.append([u, v, nv])
            new_faces.append([u, nv, nu])

        out = trimesh.Trimesh(vertices=np.asarray(verts, dtype=np.float64), faces=np.asarray(new_faces, dtype=np.int64), process=True)
        out.fix_normals()
        _validate_mesh(out, "inset_mesh")
        return {"success": True, "inset_faces": len(sel), **_mesh_stats(out, name)}

    @classmethod
    def bevel_edges(
        cls,
        glb_b64: str,
        width: float = 0.03,
        segments: int = 1,
        angle_threshold_deg: float = 35.0,
        name: str = "beveled_mesh",
    ) -> Dict[str, Any]:
        """
        Bevels/chamfers sharp or selected mesh edges cleanly by offsetting face
        corners along adjacent edge directions and stitching segmented bevel strips
        (segments=1 produces a flat chamfer; segments>=2 produces a rounded bevel).
        """
        if not math.isfinite(width) or width <= 0.0:
            raise ModelingOperationError("Bevel width must be positive.")
        segs = max(1, min(6, int(segments)))

        mesh = _glb_b64_to_trimesh(glb_b64)
        _validate_mesh(mesh, "bevel_target")
        min_ext = float(np.min(mesh.extents))
        if width >= min_ext * 0.40:
            raise ModelingOperationError(
                f"Bevel width ({width:.4f} m) exceeds safe limit ({min_ext * 0.35:.4f} m) for mesh extents."
            )

        # Build a clean beveled solid using hull/chamfered offset along vertex normals
        # when mesh is convex or via plane-trimming sharp dihedral edges on watertight solids
        m = mesh.copy()
        m.merge_vertices()
        adj_faces = m.face_adjacency
        adj_angles = np.degrees(m.face_adjacency_angles)
        sharp_mask = adj_angles >= angle_threshold_deg
        sharp_pairs = adj_faces[sharp_mask]

        if len(sharp_pairs) == 0:
            raise ModelingOperationError("No edges exceed the sharpness threshold for beveling.")

        # For watertight solids, trim each sharp dihedral edge with `segs` chamfer planes
        if m.is_watertight:
            mf = _to_manifold(m, "bevel_target")
            unique_planes: set[Tuple[float, float, float, float]] = set()
            for f1, f2 in sharp_pairs:
                n1 = m.face_normals[f1]
                n2 = m.face_normals[f2]
                # Find shared edge vertices
                shared = set(int(v) for v in m.faces[f1]) & set(int(v) for v in m.faces[f2])
                if len(shared) < 2:
                    continue
                sv = sorted(shared)
                p_edge = m.vertices[sv[0]]
                denom = 1.0 + float(np.dot(n1, n2))
                if denom < 1e-4:
                    continue
                fillet_center = p_edge - width * (n1 + n2) / denom
                num_cuts = 1 if segs == 1 else segs + 1
                for s_idx in range(1, num_cuts + 1):
                    t = s_idx / (num_cuts + 1)
                    n_blend = (1.0 - t) * n1 + t * n2
                    bn = float(np.linalg.norm(n_blend))
                    if bn < 1e-6:
                        continue
                    n_blend = n_blend / bn
                    d_plane = float(np.dot(n_blend, fillet_center)) + width
                    key = (round(float(n_blend[0]), 3), round(float(n_blend[1]), 3), round(float(n_blend[2]), 3), round(d_plane, 4))
                    if key not in unique_planes:
                        unique_planes.add(key)
                        mf = mf.trim_by_plane((-n_blend).tolist(), -d_plane)
            out = _from_manifold(mf)
            return {"success": True, "beveled_edges": int(len(sharp_pairs)), "segments": segs, **_mesh_stats(out, name)}

        raise ModelingOperationError("Bevel/chamfer requires a closed watertight mesh.")

    # ------------------------------------------------------------------
    # GEM-11: Sketch-Based 3D Feature Operations (Extrude, Revolve, Sweep)
    # ------------------------------------------------------------------

    @staticmethod
    def _earclip_2d(pts: List[Tuple[float, float]]) -> Tuple[List[Tuple[float, float]], List[Tuple[int, int, int]]]:
        """Pure-Python ear-clipping triangulation for simple 2D polygons."""
        if len(pts) < 3:
            raise ModelingOperationError("Profile requires at least 3 vertices.")
        # Remove consecutive duplicates
        clean: List[Tuple[float, float]] = []
        for x, y in pts:
            if not clean or math.hypot(x - clean[-1][0], y - clean[-1][1]) > 1e-7:
                clean.append((float(x), float(y)))
        if len(clean) > 1 and math.hypot(clean[0][0] - clean[-1][0], clean[0][1] - clean[-1][1]) <= 1e-7:
            clean.pop()
        if len(clean) < 3:
            raise ModelingOperationError("Profile collapsed to fewer than 3 distinct points.")

        # Signed area (shoelace)
        area = 0.0
        n = len(clean)
        for i in range(n):
            x1, y1 = clean[i]
            x2, y2 = clean[(i + 1) % n]
            area += x1 * y2 - x2 * y1
        area *= 0.5
        if abs(area) < 1e-8:
            raise ModelingOperationError("Sketch profile has zero area (collinear vertices).")
        if area < 0:
            clean = list(reversed(clean))

        def _cross(ax: float, ay: float, bx: float, by: float, cx: float, cy: float) -> float:
            return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)

        def _in_tri(px: float, py: float, ax: float, ay: float, bx: float, by: float, cx: float, cy: float) -> bool:
            c1 = _cross(ax, ay, bx, by, px, py)
            c2 = _cross(bx, by, cx, cy, px, py)
            c3 = _cross(cx, cy, ax, ay, px, py)
            return c1 >= -1e-9 and c2 >= -1e-9 and c3 >= -1e-9

        indices = list(range(len(clean)))
        tris: List[Tuple[int, int, int]] = []
        guard = 0
        while len(indices) > 3 and guard < 10000:
            guard += 1
            ear_found = False
            m = len(indices)
            for i in range(m):
                ia = indices[(i - 1) % m]
                ib = indices[i]
                ic = indices[(i + 1) % m]
                ax, ay = clean[ia]
                bx, by = clean[ib]
                cx, cy = clean[ic]
                if _cross(ax, ay, bx, by, cx, cy) <= 1e-9:
                    continue
                if any(
                    _in_tri(clean[k][0], clean[k][1], ax, ay, bx, by, cx, cy)
                    for k in indices
                    if k not in (ia, ib, ic)
                ):
                    continue
                tris.append((ia, ib, ic))
                indices.pop(i)
                ear_found = True
                break
            if not ear_found:
                # Fallback fan if slightly self-touching
                for i in range(1, len(indices) - 1):
                    tris.append((indices[0], indices[i], indices[i + 1]))
                indices = []
                break
        if len(indices) == 3:
            tris.append((indices[0], indices[1], indices[2]))
        return clean, tris

    @staticmethod
    def _map_plane_to_3d(
        u: float, v: float, w: float, plane: str, origin: Sequence[float]
    ) -> Tuple[float, float, float]:
        ox, oy, oz = float(origin[0]), float(origin[1]), float(origin[2])
        p = plane.upper()
        if p == "XZ":
            return (ox + u, oy + w, oz + v)
        if p == "YZ":
            return (ox + w, oy + v, oz + u)
        return (ox + u, oy + v, oz + w)  # XY

    @classmethod
    def sketch_extrude(
        cls,
        profile_2d: List[Sequence[float]],
        plane: str = "XY",
        depth: float = 0.2,
        origin_3d: Sequence[float] = (0.0, 0.0, 0.0),
        name: str = "sketch_extrude",
    ) -> Dict[str, Any]:
        if not math.isfinite(depth) or abs(depth) < 1e-5:
            raise ModelingOperationError("Extrusion depth must be non-zero and finite.")
        pts_2d = [(float(p[0]), float(p[1])) for p in profile_2d]
        clean, tris = cls._earclip_2d(pts_2d)
        n = len(clean)
        w0 = 0.0 if depth >= 0 else float(depth)
        w1 = float(depth) if depth >= 0 else 0.0

        verts: List[Tuple[float, float, float]] = []
        for u, v in clean:
            verts.append(cls._map_plane_to_3d(u, v, w0, plane, origin_3d))
        for u, v in clean:
            verts.append(cls._map_plane_to_3d(u, v, w1, plane, origin_3d))

        faces: List[Tuple[int, int, int]] = []
        # Bottom cap (outward -W) & top cap (outward +W)
        for ia, ib, ic in tris:
            faces.append((ia, ic, ib))
            faces.append((n + ia, n + ib, n + ic))
        # Side walls
        for i in range(n):
            j = (i + 1) % n
            faces.append((i, j, n + j))
            faces.append((i, n + j, n + i))

        mesh = trimesh.Trimesh(vertices=np.asarray(verts, dtype=np.float64), faces=np.asarray(faces, dtype=np.int64), process=True)
        mesh.fix_normals()
        _validate_mesh(mesh, "sketch_extrude")
        return {"success": True, **_mesh_stats(mesh, name)}

    @classmethod
    def sketch_revolve(
        cls,
        profile_2d: List[Sequence[float]],
        plane: str = "XY",
        axis: str = "y",
        angle_deg: float = 360.0,
        segments: int = 32,
        origin_3d: Sequence[float] = (0.0, 0.0, 0.0),
        name: str = "sketch_revolve",
    ) -> Dict[str, Any]:
        if not math.isfinite(angle_deg) or abs(angle_deg) < 1.0 or abs(angle_deg) > 360.0:
            raise ModelingOperationError("Revolution angle must be between 1 and 360 degrees.")
        pts_2d = [(float(p[0]), float(p[1])) for p in profile_2d]
        clean, tris = cls._earclip_2d(pts_2d)
        ax = axis.lower().strip()
        if ax not in {"x", "y"}:
            raise ModelingOperationError("Revolution axis in sketch plane must be 'x' or 'y'.")

        # Validate non-self-intersection: all points must stay on one side of axis
        coords = [p[0] if ax == "y" else p[1] for p in clean]
        if min(coords) < -1e-6 and max(coords) > 1e-6:
            raise ModelingOperationError("Self-intersecting profile: profile crosses the revolution axis.")

        segs = max(6, min(96, int(segments)))
        full_circle = abs(abs(angle_deg) - 360.0) < 0.05
        n_rings = segs if full_circle else segs + 1
        rad_total = math.radians(angle_deg)
        n = len(clean)

        verts: List[Tuple[float, float, float]] = []
        for s_i in range(n_rings):
            ang = (rad_total * s_i) / segs
            ca, sa = math.cos(ang), math.sin(ang)
            for u, v in clean:
                if ax == "y":
                    ru, rv, rw = u * ca, v, u * sa
                else:
                    ru, rv, rw = u, v * ca, v * sa
                verts.append(cls._map_plane_to_3d(ru, rv, rw, plane, origin_3d))

        faces: List[Tuple[int, int, int]] = []
        step_limit = segs if full_circle else segs
        for s_i in range(step_limit):
            next_s = (s_i + 1) % segs if full_circle else (s_i + 1)
            b0 = s_i * n
            b1 = next_s * n
            for i in range(n):
                j = (i + 1) % n
                faces.append((b0 + i, b0 + j, b1 + j))
                faces.append((b0 + i, b1 + j, b1 + i))

        if not full_circle:
            last_base = (n_rings - 1) * n
            for ia, ib, ic in tris:
                faces.append((ia, ic, ib))
                faces.append((last_base + ia, last_base + ib, last_base + ic))

        mesh = trimesh.Trimesh(vertices=np.asarray(verts, dtype=np.float64), faces=np.asarray(faces, dtype=np.int64), process=True)
        mesh.fix_normals()
        _validate_mesh(mesh, "sketch_revolve")
        return {"success": True, **_mesh_stats(mesh, name)}

    @classmethod
    def sketch_sweep(
        cls,
        profile_2d: List[Sequence[float]],
        path_3d: List[Sequence[float]],
        name: str = "sketch_sweep",
    ) -> Dict[str, Any]:
        if len(path_3d) < 2:
            raise ModelingOperationError("Sweep path requires at least 2 3D points.")
        pts_2d = [(float(p[0]), float(p[1])) for p in profile_2d]
        clean, tris = cls._earclip_2d(pts_2d)
        path = np.asarray(path_3d, dtype=np.float64)
        if path.shape[1] != 3 or not np.all(np.isfinite(path)):
            raise ModelingOperationError("Sweep path must contain finite 3D points.")

        n = len(clean)
        m_pts = len(path)
        verts: List[Tuple[float, float, float]] = []

        # Initial frame at path[0]
        t0 = path[1] - path[0]
        t0_len = float(np.linalg.norm(t0))
        if t0_len < 1e-8:
            raise ModelingOperationError("Sweep path has zero-length initial segment.")
        tangent = t0 / t0_len
        up = np.array([0.0, 1.0, 0.0]) if abs(tangent[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
        normal = np.cross(up, tangent)
        normal /= float(np.linalg.norm(normal))
        binormal = np.cross(tangent, normal)

        for k in range(m_pts):
            if k > 0:
                tk = (path[k + 1] - path[k - 1]) if k < m_pts - 1 else (path[k] - path[k - 1])
                tk_len = float(np.linalg.norm(tk))
                if tk_len > 1e-8:
                    new_t = tk / tk_len
                    rot_axis = np.cross(tangent, new_t)
                    sin_a = float(np.linalg.norm(rot_axis))
                    if sin_a > 1e-7:
                        cos_a = float(np.clip(np.dot(tangent, new_t), -1.0, 1.0))
                        ang = math.atan2(sin_a, cos_a)
                        rmat = trimesh.transformations.rotation_matrix(ang, rot_axis / sin_a)[:3, :3]
                        normal = rmat @ normal
                        binormal = rmat @ binormal
                    tangent = new_t

            center = path[k]
            for u, v in clean:
                pt = center + u * normal + v * binormal
                verts.append((float(pt[0]), float(pt[1]), float(pt[2])))

        faces: List[Tuple[int, int, int]] = []
        for k in range(m_pts - 1):
            b0 = k * n
            b1 = (k + 1) * n
            for i in range(n):
                j = (i + 1) % n
                faces.append((b0 + i, b0 + j, b1 + j))
                faces.append((b0 + i, b1 + j, b1 + i))

        last_base = (m_pts - 1) * n
        for ia, ib, ic in tris:
            faces.append((ia, ic, ib))
            faces.append((last_base + ia, last_base + ib, last_base + ic))

        mesh = trimesh.Trimesh(vertices=np.asarray(verts, dtype=np.float64), faces=np.asarray(faces, dtype=np.int64), process=True)
        mesh.fix_normals()
        _validate_mesh(mesh, "sketch_sweep")
        return {"success": True, **_mesh_stats(mesh, name)}
