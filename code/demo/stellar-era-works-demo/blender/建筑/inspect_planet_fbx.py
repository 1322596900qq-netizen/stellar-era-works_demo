# -*- coding: utf-8 -*-
"""Import m0_little_planet_r1000.fbx in Blender 4.1 and write triangle counts."""
import json
from pathlib import Path

import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
fbx = Path(r"D:\gitcode\stellar-era-works\resource\探索\m0_little_planet_r1000.fbx")
out = Path(r"D:\gitcode\stellar-era-works\resource\探索\m0_little_planet_r1000.tris.json")
print("IMPORT", fbx)
bpy.ops.import_scene.fbx(filepath=str(fbx))
items = []
total = 0
maxd = 0.0
for obj in bpy.data.objects:
    if obj.type != "MESH":
        continue
    obj.data.calc_loop_triangles()
    tris = len(obj.data.loop_triangles)
    dims = [round(float(x), 3) for x in obj.dimensions]
    items.append({"name": obj.name, "triangles": tris, "dimensions": dims})
    total += tris
    if dims:
        maxd = max(maxd, max(dims))
data = {
    "name": "m0_little_planet_r1000",
    "triangles": total,
    "radius_m": 1000,
    "max_dimension_m": maxd,
    "source": "fbx",
    "meshes": items,
}
out.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
print(json.dumps({k: data[k] for k in data if k != "meshes"}, ensure_ascii=False, indent=2))
print("MESH_COUNT", len(items))
