import json
import sys
from pathlib import Path

import bpy

out = Path(sys.argv[sys.argv.index("--") + 1])
items = []
total = 0
for obj in bpy.data.objects:
    if obj.type != "MESH":
        continue
    obj.data.calc_loop_triangles()
    tris = len(obj.data.loop_triangles)
    items.append({
        "name": obj.name,
        "triangles": tris,
        "dimensions": [round(float(x), 3) for x in obj.dimensions],
    })
    total += tris
maxd = 0.0
for it in items:
    maxd = max(maxd, max(it["dimensions"]) if it["dimensions"] else 0)
data = {
    "name": "m0_little_planet_r1000",
    "triangles": total,
    "radius_m": 1000,
    "max_dimension_m": maxd,
    "meshes": items,
}
out.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps(data, ensure_ascii=False, indent=2))
