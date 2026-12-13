from app.providers.shape_provider import _process_mesh
import io
from app.providers.shape_provider import _restore_vertex_colors
import pytest
from app.providers.shape_provider import _check_geometry

CUBE_OBJ = """v -1 -1 -1
v 1 -1 -1
v 1 1 -1
v -1 1 -1
v -1 -1 1
v 1 -1 1
v 1 1 1
v -1 1 1
f 1 3 2
f 1 4 3
f 5 6 7
f 5 7 8
f 1 2 6
f 1 6 5
f 2 3 7
f 2 7 6
f 3 4 8
f 3 8 7
f 4 1 5
f 4 5 8
"""


def test_shape_mesh_goes_through_pipeline():
    out = _process_mesh(CUBE_OBJ, "Cube (Shap-E)")
    assert out["pipeline_used"], out["pipeline_warnings"]
    assert out["glb_bytes"][:4] == b"glTF"
    assert out["stl_bytes"]
    assert out["poly_count"] == 12
    assert out["vertex_count"] >= 8


def test_check_geometry_rejects_empty_mesh():
    with pytest.raises(RuntimeError):
        _check_geometry("v 0 0 0\nv 1 0 0\nv 0 1 0\n")


def test_check_geometry_rejects_flat_mesh():
    with pytest.raises(RuntimeError):
        _check_geometry("v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n")


def test_check_geometry_warns_on_open_mesh():
    # Tetrahedron missing one face: 3D, but not watertight
    obj = (
        "v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\n"
        "f 1 3 2\nf 1 2 4\nf 1 4 3\n"
    )
    res = _check_geometry(obj)
    assert res["watertight"] is False
    assert any("watertight" in w for w in res["geometry_warnings"])


def test_restore_vertex_colors_roundtrip():
    import trimesh
    box = trimesh.creation.box()
    obj = "".join(f"v {x} {y} {z} {1 if x > 0 else 0} 0 0\n" for x, y, z in box.vertices)
    obj += "".join(f"f {a+1} {b+1} {c+1}\n" for a, b, c in box.faces)
    out, ok = _restore_vertex_colors(obj, box.export(file_type="glb"))
    assert ok
    mesh = list(trimesh.load(io.BytesIO(out), file_type="glb").geometry.values())[0]
    cols = mesh.visual.vertex_colors
    assert cols[:, 0].max() == 255 and cols[:, 0].min() == 0