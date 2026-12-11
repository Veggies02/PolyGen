"""
Reusable Procedural Component Library for PolyGen GEM-03.
Constructs clean, Y-up, manifold-friendly Trimesh primitives including beveled boxes,
rounded enclosures, hollow cones/tubes, lathed/revolved profiles, swept profiles,
curved pipes, cutout panels, and gears with adaptive polygon-budget tessellation.
"""

from __future__ import annotations

import math
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np
import trimesh

from .spec_schema import ComponentSpec, PrimitiveType


class ComponentLibrary:
    """
    Factory for 18 reusable parametric 3D primitives using Trimesh & NumPy.
    All primitives are centered around the local origin unless documented otherwise.
    """

    BUDGET_SEGMENTS: Dict[str, Dict[str, int]] = {
        "low": {"radial": 14, "sphere_sub": 1, "tubular": 14, "torus_maj": 16, "torus_min": 8, "corner": 3},
        "medium": {"radial": 28, "sphere_sub": 2, "tubular": 28, "torus_maj": 28, "torus_min": 14, "corner": 5},
        "high": {"radial": 44, "sphere_sub": 3, "tubular": 42, "torus_maj": 44, "torus_min": 20, "corner": 8},
    }

    @classmethod
    def get_segments(cls, poly_budget: str = "medium") -> Dict[str, int]:
        return cls.BUDGET_SEGMENTS.get(poly_budget.lower(), cls.BUDGET_SEGMENTS["medium"])

    @classmethod
    def build_component(cls, spec: ComponentSpec, poly_budget: str = "medium") -> trimesh.Trimesh:
        """Dispatches a ComponentSpec to the appropriate primitive builder and cleans degenerate faces."""
        segs = cls.get_segments(poly_budget)
        d = spec.dimensions.values
        p = spec.primitive

        if p == PrimitiveType.BOX:
            mesh = cls.create_box(
                width=d.get("width", 1.0),
                height=d.get("height", 1.0),
                depth=d.get("depth", 1.0),
            )
        elif p == PrimitiveType.BEVELED_BOX:
            mesh = cls.create_beveled_box(
                width=d.get("width", 1.0),
                height=d.get("height", 1.0),
                depth=d.get("depth", 1.0),
                bevel=d.get("bevel", 0.06),
            )
        elif p == PrimitiveType.ROUNDED_ENCLOSURE:
            mesh = cls.create_rounded_enclosure(
                width=d.get("width", 1.0),
                height=d.get("height", 1.0),
                depth=d.get("depth", 1.0),
                corner_radius=d.get("corner_radius", 0.12),
                corner_sections=int(spec.detail_params.get("corner_sections", segs["corner"])),
            )
        elif p == PrimitiveType.CYLINDER:
            mesh = cls.create_cylinder(
                radius=d.get("radius", 0.5),
                height=d.get("height", 1.0),
                sections=int(spec.detail_params.get("sections", segs["radial"])),
            )
        elif p == PrimitiveType.SPHERE:
            mesh = cls.create_sphere(
                radius=d.get("radius", 0.5),
                subdivisions=int(spec.detail_params.get("subdivisions", segs["sphere_sub"])),
            )
        elif p == PrimitiveType.CONE:
            mesh = cls.create_cone(
                radius=d.get("radius", 0.5),
                height=d.get("height", 1.0),
                sections=int(spec.detail_params.get("sections", segs["radial"])),
            )
        elif p == PrimitiveType.TRUNCATED_CONE:
            mesh = cls.create_truncated_cone(
                bottom_radius=d.get("bottom_radius", 0.6),
                top_radius=d.get("top_radius", 0.25),
                height=d.get("height", 0.8),
                sections=int(spec.detail_params.get("sections", segs["radial"])),
            )
        elif p == PrimitiveType.HOLLOW_TRUNCATED_CONE:
            mesh = cls.create_hollow_truncated_cone(
                bottom_radius=d.get("bottom_radius", 0.6),
                top_radius=d.get("top_radius", 0.25),
                height=d.get("height", 0.8),
                thickness=d.get("thickness", 0.035),
                sections=int(spec.detail_params.get("sections", segs["radial"])),
            )
        elif p == PrimitiveType.TORUS:
            mesh = cls.create_torus(
                major_radius=d.get("major_radius", 0.5),
                minor_radius=d.get("minor_radius", 0.12),
                major_sections=int(spec.detail_params.get("major_sections", segs["torus_maj"])),
                minor_sections=int(spec.detail_params.get("minor_sections", segs["torus_min"])),
            )
        elif p == PrimitiveType.CAPSULE:
            mesh = cls.create_capsule(
                radius=d.get("radius", 0.25),
                height=d.get("height", 0.8),
                sections=int(spec.detail_params.get("sections", segs["radial"])),
            )
        elif p == PrimitiveType.TUBE:
            mesh = cls.create_tube(
                outer_radius=d.get("outer_radius", 0.5),
                inner_radius=d.get("inner_radius", 0.38),
                height=d.get("height", 0.6),
                sections=int(spec.detail_params.get("sections", segs["radial"])),
            )
        elif p == PrimitiveType.CURVED_TUBE:
            mesh = cls.create_curved_tube(
                control_points=spec.control_points or [(0.0, 0.0, 0.0), (0.0, 1.0, 0.0)],
                radius=d.get("radius", 0.06),
                tubular_sections=int(spec.detail_params.get("tubular_sections", segs["tubular"])),
                radial_sections=int(spec.detail_params.get("radial_sections", max(10, segs["radial"] // 2))),
            )
        elif p == PrimitiveType.EXTRUDED_PROFILE:
            mesh = cls.create_extruded_profile(
                profile_2d=spec.profile_2d or [(-0.5, -0.5), (0.5, -0.5), (0.0, 0.5)],
                depth=d.get("depth", 1.0),
            )
        elif p == PrimitiveType.REVOLVED_PROFILE:
            mesh = cls.create_revolved_profile(
                profile_2d=spec.profile_2d or [(0.3, -0.5), (0.5, 0.0), (0.2, 0.5)],
                sections=int(spec.detail_params.get("sections", segs["radial"])),
                cap_ends=bool(spec.detail_params.get("cap_ends", True)),
            )
        elif p == PrimitiveType.SWEPT_PROFILE:
            profile = spec.profile_2d or [(-0.04, -0.04), (0.04, -0.04), (0.04, 0.04), (-0.04, 0.04)]
            mesh = cls.create_swept_profile(
                control_points=spec.control_points or [(0.0, 0.0, 0.0), (0.0, 1.0, 0.0)],
                profile_2d=profile,
                tubular_sections=int(spec.detail_params.get("tubular_sections", segs["tubular"])),
            )
        elif p == PrimitiveType.CUTOUT_PANEL:
            mesh = cls.create_cutout_panel(
                width=d.get("width", 1.0),
                height=d.get("height", 1.0),
                thickness=d.get("thickness", 0.08),
                cutout_width=d.get("cutout_width", 0.55),
                cutout_height=d.get("cutout_height", 0.55),
            )
        elif p == PrimitiveType.PANEL:
            mesh = cls.create_panel(
                width=d.get("width", 1.0),
                height=d.get("height", 1.0),
                thickness=d.get("thickness", 0.05),
                bevel=d.get("bevel", 0.0),
            )
        elif p == PrimitiveType.GEAR:
            mesh = cls.create_gear(
                outer_radius=d.get("outer_radius", 0.5),
                inner_radius=d.get("inner_radius", 0.38),
                bore_radius=d.get("bore_radius", 0.12),
                thickness=d.get("thickness", 0.15),
                teeth=int(spec.detail_params.get("teeth", 12)),
            )
        else:
            raise ValueError(f"Unsupported primitive type: {p}")

        # Remove zero-area faces and enforce consistent outward normals
        if len(mesh.faces) > 0:
            areas = mesh.area_faces
            valid = areas > 1e-12
            if not np.all(valid) and np.any(valid):
                mesh.update_faces(valid)
            mesh.fix_normals()
        return mesh

    @staticmethod
    def create_box(width: float = 1.0, height: float = 1.0, depth: float = 1.0) -> trimesh.Trimesh:
        return trimesh.creation.box(extents=[width, height, depth])

    @staticmethod
    def create_beveled_box(
        width: float = 1.0,
        height: float = 1.0,
        depth: float = 1.0,
        bevel: float = 0.05,
    ) -> trimesh.Trimesh:
        """
        Creates a clean chamfered/beveled box preserving exact outer dimensions (width, height, depth)
        by taking the convex hull of 8 inset boxes/octahedra at the corners.
        """
        b = min(bevel, width * 0.25, height * 0.25, depth * 0.25)
        if b <= 1e-5:
            return trimesh.creation.box(extents=[width, height, depth])

        hx, hy, hz = width / 2.0, height / 2.0, depth / 2.0
        ix, iy, iz = hx - b, hy - b, hz - b
        # 24 chamfered corner vertices (3 per octant corner)
        verts: List[List[float]] = []
        for sx in (-1.0, 1.0):
            for sy in (-1.0, 1.0):
                for sz in (-1.0, 1.0):
                    verts.append([sx * ix, sy * hy, sz * hz])
                    verts.append([sx * hx, sy * iy, sz * hz])
                    verts.append([sx * hx, sy * hy, sz * iz])
        hull = trimesh.convex.convex_hull(np.asarray(verts, dtype=np.float64))
        return hull

    @classmethod
    def create_rounded_enclosure(
        cls,
        width: float = 1.0,
        height: float = 1.0,
        depth: float = 1.0,
        corner_radius: float = 0.12,
        corner_sections: int = 5,
    ) -> trimesh.Trimesh:
        """
        Creates a rounded-corner rectangular enclosure (rounded XY silhouette extruded along Z).
        """
        r = min(corner_radius, width * 0.45, height * 0.45)
        if r <= 1e-5:
            return cls.create_box(width=width, height=height, depth=depth)

        hx, hy = width / 2.0 - r, height / 2.0 - r
        n_arc = max(2, corner_sections)
        centers = [
            (hx, hy, 0.0, math.pi / 2.0),
            (-hx, hy, math.pi / 2.0, math.pi),
            (-hx, -hy, math.pi, 1.5 * math.pi),
            (hx, -hy, 1.5 * math.pi, 2.0 * math.pi),
        ]
        profile: List[Tuple[float, float]] = []
        for cx, cy, a0, a1 in centers:
            for ang in np.linspace(a0, a1, n_arc, endpoint=True):
                profile.append((cx + r * math.cos(float(ang)), cy + r * math.sin(float(ang))))
        return cls.create_extruded_profile(profile, depth=depth)

    @staticmethod
    def create_cylinder(radius: float = 0.5, height: float = 1.0, sections: int = 28) -> trimesh.Trimesh:
        m = trimesh.creation.cylinder(radius=radius, height=height, sections=max(6, sections))
        rot = trimesh.transformations.rotation_matrix(math.pi / 2.0, [1.0, 0.0, 0.0])
        m.apply_transform(rot)
        return m

    @staticmethod
    def create_sphere(radius: float = 0.5, subdivisions: int = 2) -> trimesh.Trimesh:
        return trimesh.creation.icosphere(subdivisions=max(1, min(4, subdivisions)), radius=radius)

    @staticmethod
    def create_cone(radius: float = 0.5, height: float = 1.0, sections: int = 28) -> trimesh.Trimesh:
        m = trimesh.creation.cone(radius=radius, height=height, sections=max(6, sections))
        m.apply_translation([0.0, 0.0, -height / 2.0])
        rot = trimesh.transformations.rotation_matrix(-math.pi / 2.0, [1.0, 0.0, 0.0])
        m.apply_transform(rot)
        return m

    @staticmethod
    def create_truncated_cone(
        bottom_radius: float = 0.6,
        top_radius: float = 0.25,
        height: float = 0.8,
        sections: int = 28,
    ) -> trimesh.Trimesh:
        """Y-up frustum centered at Y=0 with solid bottom and top caps."""
        n = max(6, sections)
        angles = np.linspace(0.0, 2.0 * math.pi, n, endpoint=False)
        cos_a, sin_a = np.cos(angles), np.sin(angles)
        y_bot, y_top = -height / 2.0, height / 2.0

        verts: List[List[float]] = []
        for i in range(n):
            verts.append([bottom_radius * cos_a[i], y_bot, bottom_radius * sin_a[i]])
        for i in range(n):
            verts.append([top_radius * cos_a[i], y_top, top_radius * sin_a[i]])
        bot_center = len(verts)
        verts.append([0.0, y_bot, 0.0])
        top_center = len(verts)
        verts.append([0.0, y_top, 0.0])

        faces: List[List[int]] = []
        for i in range(n):
            nxt = (i + 1) % n
            b0, b1 = i, nxt
            t0, t1 = n + i, n + nxt
            faces.append([b0, t0, t1])
            faces.append([b0, t1, b1])
            faces.append([bot_center, b0, b1])
            faces.append([top_center, t1, t0])

        return trimesh.Trimesh(vertices=np.array(verts, dtype=np.float64), faces=np.array(faces, dtype=np.int64), process=True)

    @staticmethod
    def create_hollow_truncated_cone(
        bottom_radius: float = 0.6,
        top_radius: float = 0.25,
        height: float = 0.8,
        thickness: float = 0.035,
        sections: int = 28,
    ) -> trimesh.Trimesh:
        """
        Y-up hollow open-ended frustum (e.g., realistic lampshade with real wall thickness
        and interior cavity rather than a solid flat-bottomed cone).
        """
        n = max(8, sections)
        t = min(thickness, bottom_radius * 0.4, top_radius * 0.6)
        in_bot = max(0.02, bottom_radius - t)
        in_top = max(0.02, top_radius - t)
        angles = np.linspace(0.0, 2.0 * math.pi, n, endpoint=False)
        cos_a, sin_a = np.cos(angles), np.sin(angles)
        yb, yt = -height / 2.0, height / 2.0

        verts: List[List[float]] = []
        for i in range(n):
            verts.append([bottom_radius * cos_a[i], yb, bottom_radius * sin_a[i]])
        for i in range(n):
            verts.append([top_radius * cos_a[i], yt, top_radius * sin_a[i]])
        for i in range(n):
            verts.append([in_bot * cos_a[i], yb, in_bot * sin_a[i]])
        for i in range(n):
            verts.append([in_top * cos_a[i], yt, in_top * sin_a[i]])

        faces: List[List[int]] = []
        for i in range(n):
            nxt = (i + 1) % n
            ob0, ob1 = i, nxt
            ot0, ot1 = n + i, n + nxt
            ib0, ib1 = 2 * n + i, 2 * n + nxt
            it0, it1 = 3 * n + i, 3 * n + nxt
            faces.append([ob0, ot0, ot1])
            faces.append([ob0, ot1, ob1])
            faces.append([ib0, ib1, it1])
            faces.append([ib0, it1, it0])
            faces.append([ot0, it0, it1])
            faces.append([ot0, it1, ot1])
            faces.append([ob0, ob1, ib1])
            faces.append([ob0, ib1, ib0])

        return trimesh.Trimesh(vertices=np.array(verts, dtype=np.float64), faces=np.array(faces, dtype=np.int64), process=True)

    @staticmethod
    def create_torus(
        major_radius: float = 0.5,
        minor_radius: float = 0.12,
        major_sections: int = 28,
        minor_sections: int = 14,
    ) -> trimesh.Trimesh:
        return trimesh.creation.torus(
            major_radius=major_radius,
            minor_radius=minor_radius,
            major_sections=max(8, major_sections),
            minor_sections=max(6, minor_sections),
        )

    @staticmethod
    def create_capsule(radius: float = 0.25, height: float = 0.8, sections: int = 28) -> trimesh.Trimesh:
        cyl_h = max(0.01, height - 2.0 * radius)
        m = trimesh.creation.capsule(height=cyl_h, radius=radius, count=[max(6, sections // 2), max(8, sections)])
        rot = trimesh.transformations.rotation_matrix(math.pi / 2.0, [1.0, 0.0, 0.0])
        m.apply_transform(rot)
        return m

    @staticmethod
    def create_tube(
        outer_radius: float = 0.5,
        inner_radius: float = 0.35,
        height: float = 0.6,
        sections: int = 28,
    ) -> trimesh.Trimesh:
        """Y-up hollow cylinder with annular end caps."""
        inner_r = min(inner_radius, outer_radius * 0.92)
        n = max(8, sections)
        angles = np.linspace(0.0, 2.0 * math.pi, n, endpoint=False)
        cos_a, sin_a = np.cos(angles), np.sin(angles)
        yb, yt = -height / 2.0, height / 2.0

        verts: List[List[float]] = []
        for i in range(n):
            verts.append([outer_radius * cos_a[i], yb, outer_radius * sin_a[i]])
        for i in range(n):
            verts.append([outer_radius * cos_a[i], yt, outer_radius * sin_a[i]])
        for i in range(n):
            verts.append([inner_r * cos_a[i], yb, inner_r * sin_a[i]])
        for i in range(n):
            verts.append([inner_r * cos_a[i], yt, inner_r * sin_a[i]])

        faces: List[List[int]] = []
        for i in range(n):
            nxt = (i + 1) % n
            ob0, ob1 = i, nxt
            ot0, ot1 = n + i, n + nxt
            ib0, ib1 = 2 * n + i, 2 * n + nxt
            it0, it1 = 3 * n + i, 3 * n + nxt
            faces.append([ob0, ot0, ot1])
            faces.append([ob0, ot1, ob1])
            faces.append([ib0, ib1, it1])
            faces.append([ib0, it1, it0])
            faces.append([ot0, it0, it1])
            faces.append([ot0, it1, ot1])
            faces.append([ob0, ob1, ib1])
            faces.append([ob0, ib1, ib0])

        return trimesh.Trimesh(vertices=np.array(verts, dtype=np.float64), faces=np.array(faces, dtype=np.int64), process=True)

    @staticmethod
    def _sample_catmull_rom(points: Sequence[Tuple[float, float, float]], samples: int) -> np.ndarray:
        pts = np.asarray(points, dtype=np.float64)
        if len(pts) == 2:
            t = np.linspace(0.0, 1.0, max(2, samples))[:, None]
            return pts[0] * (1.0 - t) + pts[1] * t

        padded = np.vstack([pts[0] - (pts[1] - pts[0]), pts, pts[-1] + (pts[-1] - pts[-2])])
        num_seg = len(pts) - 1
        per_seg = max(3, samples // num_seg)
        out: List[np.ndarray] = []
        for s in range(num_seg):
            p0, p1, p2, p3 = padded[s], padded[s + 1], padded[s + 2], padded[s + 3]
            ts = np.linspace(0.0, 1.0, per_seg, endpoint=(s == num_seg - 1))
            for t in ts:
                t2 = t * t
                t3 = t2 * t
                val = 0.5 * (
                    (2.0 * p1)
                    + (-p0 + p2) * t
                    + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                    + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
                )
                out.append(val)
        return np.asarray(out, dtype=np.float64)

    @classmethod
    def create_curved_tube(
        cls,
        control_points: Sequence[Tuple[float, float, float]],
        radius: float = 0.05,
        tubular_sections: int = 28,
        radial_sections: int = 14,
    ) -> trimesh.Trimesh:
        """Sweeps a circular cross-section along a C1-continuous Catmull-Rom spline."""
        angles = np.linspace(0.0, 2.0 * math.pi, max(6, radial_sections), endpoint=False)
        circle_2d = [(radius * math.cos(float(a)), radius * math.sin(float(a))) for a in angles]
        return cls.create_swept_profile(
            control_points=control_points,
            profile_2d=circle_2d,
            tubular_sections=tubular_sections,
        )

    @classmethod
    def create_swept_profile(
        cls,
        control_points: Sequence[Tuple[float, float, float]],
        profile_2d: Sequence[Tuple[float, float]],
        tubular_sections: int = 28,
    ) -> trimesh.Trimesh:
        """Sweeps an arbitrary 2D cross-section along a 3D spline with parallel-transport frames."""
        spine = cls._sample_catmull_rom(control_points, max(6, tubular_sections))
        m_pts = len(spine)
        prof = np.asarray(profile_2d, dtype=np.float64)
        r_sec = len(prof)

        tangents = np.zeros_like(spine)
        tangents[0] = spine[1] - spine[0]
        tangents[-1] = spine[-1] - spine[-2]
        if m_pts > 2:
            tangents[1:-1] = spine[2:] - spine[:-2]
        norms = np.linalg.norm(tangents, axis=1, keepdims=True)
        norms = np.where(norms < 1e-8, 1.0, norms)
        tangents = tangents / norms

        ref = np.array([1.0, 0.0, 0.0]) if abs(tangents[0, 0]) < 0.8 else np.array([0.0, 1.0, 0.0])
        normal = np.cross(tangents[0], ref)
        normal /= max(1e-8, float(np.linalg.norm(normal)))

        verts: List[np.ndarray] = []
        for i in range(m_pts):
            t = tangents[i]
            if i > 0:
                proj = normal - np.dot(normal, t) * t
                nrm = float(np.linalg.norm(proj))
                if nrm > 1e-8:
                    normal = proj / nrm
            binormal = np.cross(t, normal)
            binormal /= max(1e-8, float(np.linalg.norm(binormal)))
            ring = spine[i][None, :] + prof[:, 0:1] * normal[None, :] + prof[:, 1:2] * binormal[None, :]
            verts.append(ring)

        vert_arr = np.vstack(verts)
        start_cap_idx = len(vert_arr)
        end_cap_idx = start_cap_idx + 1
        vert_arr = np.vstack([vert_arr, spine[0], spine[-1]])

        faces: List[List[int]] = []
        for i in range(m_pts - 1):
            base0 = i * r_sec
            base1 = (i + 1) * r_sec
            for j in range(r_sec):
                jn = (j + 1) % r_sec
                faces.append([base0 + j, base1 + j, base1 + jn])
                faces.append([base0 + j, base1 + jn, base0 + jn])

        last_base = (m_pts - 1) * r_sec
        for j in range(r_sec):
            jn = (j + 1) % r_sec
            faces.append([start_cap_idx, jn, j])
            faces.append([end_cap_idx, last_base + j, last_base + jn])

        return trimesh.Trimesh(vertices=vert_arr, faces=np.array(faces, dtype=np.int64), process=True)

    @classmethod
    def create_revolved_profile(
        cls,
        profile_2d: Sequence[Tuple[float, float]],
        sections: int = 28,
        cap_ends: bool = True,
    ) -> trimesh.Trimesh:
        """
        Lathes / revolves a 2D (radius, y) profile around the Y-axis.
        """
        prof = np.asarray(profile_2d, dtype=np.float64)
        n = max(8, sections)
        k = len(prof)
        angles = np.linspace(0.0, 2.0 * math.pi, n, endpoint=False)
        cos_a, sin_a = np.cos(angles), np.sin(angles)

        verts: List[List[float]] = []
        for r, y in prof:
            rr = max(0.0, float(r))
            for i in range(n):
                verts.append([rr * cos_a[i], float(y), rr * sin_a[i]])

        faces: List[List[int]] = []
        for row in range(k - 1):
            b0 = row * n
            b1 = (row + 1) * n
            for i in range(n):
                inxt = (i + 1) % n
                faces.append([b0 + i, b1 + i, b1 + inxt])
                faces.append([b0 + i, b1 + inxt, b0 + inxt])

        if cap_ends:
            if prof[0, 0] > 1e-4:
                bc = len(verts)
                verts.append([0.0, float(prof[0, 1]), 0.0])
                for i in range(n):
                    faces.append([bc, i, (i + 1) % n])
            if prof[-1, 0] > 1e-4:
                tc = len(verts)
                verts.append([0.0, float(prof[-1, 1]), 0.0])
                top_base = (k - 1) * n
                for i in range(n):
                    faces.append([tc, top_base + (i + 1) % n, top_base + i])

        return trimesh.Trimesh(vertices=np.array(verts, dtype=np.float64), faces=np.array(faces, dtype=np.int64), process=True)

    @classmethod
    def create_cutout_panel(
        cls,
        width: float = 1.0,
        height: float = 1.0,
        thickness: float = 0.08,
        cutout_width: float = 0.55,
        cutout_height: float = 0.55,
    ) -> trimesh.Trimesh:
        """Creates a solid rectangular frame with a clean centered rectangular cutout (e.g. window/grille)."""
        cw = min(cutout_width, width * 0.85)
        ch = min(cutout_height, height * 0.85)
        bar_w = (width - cw) / 2.0
        bar_h = (height - ch) / 2.0
        parts = [
            trimesh.creation.box(extents=[width, bar_h, thickness]).apply_translation([0.0, (height - bar_h) / 2.0, 0.0]),
            trimesh.creation.box(extents=[width, bar_h, thickness]).apply_translation([0.0, -(height - bar_h) / 2.0, 0.0]),
            trimesh.creation.box(extents=[bar_w, ch, thickness]).apply_translation([-(width - bar_w) / 2.0, 0.0, 0.0]),
            trimesh.creation.box(extents=[bar_w, ch, thickness]).apply_translation([(width - bar_w) / 2.0, 0.0, 0.0]),
        ]
        return trimesh.util.concatenate(parts)

    @staticmethod
    def _ear_clip_2d(poly: np.ndarray) -> List[Tuple[int, int, int]]:
        """Pure-NumPy ear-clipping triangulation for a simple 2D polygon (CCW)."""
        n = len(poly)
        if n < 3:
            return []
        area = 0.0
        for i in range(n):
            j = (i + 1) % n
            area += poly[i, 0] * poly[j, 1] - poly[j, 0] * poly[i, 1]
        indices = list(range(n))
        if area < 0:
            indices.reverse()

        def _cross2d(a: np.ndarray, b: np.ndarray, c: np.ndarray) -> float:
            return float((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))

        def _point_in_tri(p: np.ndarray, a: np.ndarray, b: np.ndarray, c: np.ndarray) -> bool:
            c1 = _cross2d(a, b, p)
            c2 = _cross2d(b, c, p)
            c3 = _cross2d(c, a, p)
            return c1 >= -1e-9 and c2 >= -1e-9 and c3 >= -1e-9

        tris: List[Tuple[int, int, int]] = []
        guard = 0
        while len(indices) > 3 and guard < n * n:
            guard += 1
            ear_found = False
            m = len(indices)
            for k in range(m):
                i_prev = indices[(k - 1) % m]
                i_curr = indices[k]
                i_next = indices[(k + 1) % m]
                a, b, c = poly[i_prev], poly[i_curr], poly[i_next]
                if _cross2d(a, b, c) <= 1e-9:
                    continue
                if any(
                    idx not in (i_prev, i_curr, i_next) and _point_in_tri(poly[idx], a, b, c)
                    for idx in indices
                ):
                    continue
                tris.append((i_prev, i_curr, i_next))
                indices.pop(k)
                ear_found = True
                break
            if not ear_found:
                break
        if len(indices) == 3:
            tris.append((indices[0], indices[1], indices[2]))
        return tris

    @classmethod
    def create_extruded_profile(
        cls,
        profile_2d: Sequence[Tuple[float, float]],
        depth: float = 1.0,
    ) -> trimesh.Trimesh:
        """Extrudes a 2D (x, y) polygon along Z in [-depth/2, +depth/2] without external earcut deps."""
        poly = np.asarray(profile_2d, dtype=np.float64)
        n = len(poly)
        tris = cls._ear_clip_2d(poly)
        if not tris:
            tris = [(0, i, i + 1) for i in range(1, n - 1)]

        hz = depth / 2.0
        front = np.column_stack([poly, np.full(n, hz)])
        back = np.column_stack([poly, np.full(n, -hz)])
        verts = np.vstack([front, back])

        faces: List[List[int]] = []
        for a, b, c in tris:
            faces.append([a, b, c])
            faces.append([n + a, n + c, n + b])

        area = sum(poly[i, 0] * poly[(i + 1) % n, 1] - poly[(i + 1) % n, 0] * poly[i, 1] for i in range(n))
        for i in range(n):
            j = (i + 1) % n
            if area >= 0:
                faces.append([i, n + i, n + j])
                faces.append([i, n + j, j])
            else:
                faces.append([j, n + j, n + i])
                faces.append([j, n + i, i])

        return trimesh.Trimesh(vertices=verts, faces=np.array(faces, dtype=np.int64), process=True)

    @classmethod
    def create_panel(
        cls,
        width: float = 1.0,
        height: float = 1.0,
        thickness: float = 0.05,
        bevel: float = 0.0,
    ) -> trimesh.Trimesh:
        if bevel > 1e-5:
            return cls.create_beveled_box(width=width, height=height, depth=thickness, bevel=bevel)
        return cls.create_box(width=width, height=height, depth=thickness)

    @classmethod
    def create_gear(
        cls,
        outer_radius: float = 0.5,
        inner_radius: float = 0.38,
        bore_radius: float = 0.12,
        thickness: float = 0.15,
        teeth: int = 12,
    ) -> trimesh.Trimesh:
        """Creates a gear/cog wheel in XY plane extruded along Z."""
        t_count = max(6, teeth)
        pts_per_tooth = 4
        total = t_count * pts_per_tooth
        angles = np.linspace(0.0, 2.0 * math.pi, total, endpoint=False)
        radii = np.empty(total, dtype=np.float64)
        for i in range(total):
            mod = i % 4
            radii[i] = outer_radius if mod in (1, 2) else inner_radius

        outer_2d = np.column_stack([radii * np.cos(angles), radii * np.sin(angles)])
        return cls.create_extruded_profile(list(map(tuple, outer_2d)), depth=thickness)
