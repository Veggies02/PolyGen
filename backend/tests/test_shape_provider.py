from app.providers.shape_provider import _process_mesh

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