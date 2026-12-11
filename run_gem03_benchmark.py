import asyncio
import json
import sys
from pathlib import Path

BACKEND_DIR = Path("/Users/ajaykowkuntla/Desktop/PolyGen/PolyGen/backend")
sys.path.insert(0, str(BACKEND_DIR))

from app.models.schemas import GenerationRequest
from app.providers.demo_provider import DemoProvider

OUT_DIR = Path("/Users/ajaykowkuntla/.gemini/antigravity/brain/c0afe7bc-d87e-4d94-a5f8-e672bbdf6967/scratch/gem03_glbs")
OUT_DIR.mkdir(parents=True, exist_ok=True)

OBJECTS = [
    ("desk_lamp", "A sleek red metal desk lamp with a round weighted base, curved neck, and conical lampshade"),
    ("dining_chair", "A classic oak dining chair with four legs and curved backrest"),
    ("dslr_camera", "A matte black DSLR camera with cylindrical zoom lens"),
    ("bluetooth_speaker", "A portable cylindrical bluetooth speaker with driver rings"),
    ("quadrotor_drone", "A futuristic quadcopter drone with four rotor arms"),
    ("compact_car", "A glossy blue compact car with four wheels and rear spoiler"),
    ("residential_house", "A two-story suburban residential house with pitched roof and front porch"),
    ("wall_clock", "A classic wooden analog wall clock with hour and minute hands"),
]


async def main():
    demo = DemoProvider()
    results = []
    for name, prompt in OBJECTS:
        for budget in ("low", "medium", "high"):
            req = GenerationRequest(prompt=prompt, style="realistic", poly_budget=budget, provider="demo")
            res = await demo.generate(req, f"gem03_{name}_{budget}")
            glb_path = OUT_DIR / f"{name}_{budget}.glb"
            glb_path.write_bytes(res["glb_bytes"])
            attrs = res["attributes"]
            qrep = attrs["geometry_quality_report"]
            crep = attrs["collision_validation"]
            row = {
                "object": name,
                "complexity": budget,
                "components": attrs["component_count"],
                "polys": res["poly_count"],
                "verts": res["vertex_count"],
                "extents": attrs["assembly_bounds_extents"],
                "glb_bytes": len(res["glb_bytes"]),
                "collision_passed": crep["passed"],
                "unintended_collisions": len(crep["unintended_collisions"]),
                "floating_attachments": len(crep["floating_attachments"]),
                "structural_score": qrep["structural_score"],
                "degenerate_faces": qrep["degenerate_face_count"],
                "timings": attrs["timings"],
            }
            results.append(row)
            print(
                f"{name:18s} | {budget:6s} | comps={row['components']:2d} | polys={row['polys']:5d} "
                f"| score={row['structural_score']:.2f} | total={row['timings']['total_generation_seconds']:.4f}s"
            )
    out_json = OUT_DIR.parent / "gem03_benchmark_results.json"
    out_json.write_text(json.dumps(results, indent=2))
    print("Saved:", out_json)


if __name__ == "__main__":
    asyncio.run(main())
