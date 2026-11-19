# -*- coding: utf-8 -*-
"""
Bake PlanetTwin v2 → Blender:
  Land (elevation incl. seabed) + translucent Water + shore VC + trees.
Blender 4.1:
  blender -b -P bake_twin_to_blend.py -- --twin ... --out-blend ... --out-dir ...
"""
from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path


def _parse_args(argv):
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = argv[1:]
    import argparse

    ap = argparse.ArgumentParser()
    ap.add_argument("--twin", required=True)
    ap.add_argument("--out-blend", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--segments", type=int, default=256)
    ap.add_argument("--rings", type=int, default=128)
    ap.add_argument("--size", type=int, default=512)
    ap.add_argument("--lp-root", type=str, default=os.environ.get("LP_ROOT", r"D:\gitcode\little-planet"))
    return ap.parse_args(argv)


def main():
    args = _parse_args(sys.argv)
    import bpy
    import bmesh
    import numpy as np
    from mathutils import Vector, Euler, Matrix

    twin_path = Path(args.twin)
    script_dir = Path(__file__).resolve().parent
    if str(script_dir) not in sys.path:
        sys.path.insert(0, str(script_dir))
    from twin_io import read_twin

    twin = read_twin(twin_path)
    R = float(twin.radius_m)

    bpy.ops.wm.read_factory_settings(use_empty=True)

    # ---- Land ----
    mesh = bpy.data.meshes.new("Land")
    land = bpy.data.objects.new("Land", mesh)
    bpy.context.collection.objects.link(land)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(
        bm, u_segments=int(args.segments), v_segments=int(args.rings), radius=1.0
    )
    bm.to_mesh(mesh)
    bm.free()
    mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    col_attr = mesh.color_attributes["Col"]

    coords = np.zeros(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", coords)
    coords = coords.reshape((-1, 3))
    norms = np.linalg.norm(coords, axis=1, keepdims=True)
    dirs = coords / np.clip(norms, 1e-9, None)
    lat = np.degrees(np.arcsin(np.clip(dirs[:, 2], -1, 1)))
    lon = np.degrees(np.arctan2(dirs[:, 1], dirs[:, 0]))
    uu = (np.floor((lon + 180.0) / 360.0 * twin.res_u).astype(np.int64)) % twin.res_u
    vv = np.clip(
        np.floor((lat + 90.0) / 180.0 * (twin.res_v - 1)).astype(np.int64),
        0,
        twin.res_v - 1,
    )
    elev = twin.elevation[vv, uu].astype(np.float64)
    wet = twin.water[vv, uu]
    shore = twin.shore[vv, uu]
    fert = twin.fertility[vv, uu]
    barren = twin.barren[vv, uu]
    oil = twin.oil[vv, uu]
    ore = twin.ore[vv, uu]

    # radial position: R + elevation (seabed negative)
    new_co = dirs * (R + elev).reshape(-1, 1)
    mesh.vertices.foreach_set("co", new_co.astype(np.float32).ravel())
    mesh.update()

    # vertex colors: grass/soil blocks + shore wash + seabed tint
    colors = np.zeros((len(mesh.vertices), 4), dtype=np.float32)
    sand = np.array([0.86, 0.74, 0.48], dtype=np.float32)
    sand_wet = np.array([0.68, 0.56, 0.36], dtype=np.float32)
    grass_l = np.array([0.42, 0.64, 0.26], dtype=np.float32)
    grass_d = np.array([0.10, 0.32, 0.12], dtype=np.float32)
    seabed_sh = np.array([0.95, 0.87, 0.67], dtype=np.float32)
    seabed_dp = np.array([0.16, 0.36, 0.36], dtype=np.float32)
    for i in range(len(mesh.vertices)):
        if wet[i]:
            # seabed color by depth
            depth = max(0.0, min(1.0, -float(elev[i]) / 4.0))
            col = seabed_sh * (1 - depth) + seabed_dp * depth
            colors[i, :3] = col
        else:
            f = fert[i] / 255.0
            b = barren[i] / 255.0
            if b > 0.45 and b >= f * 0.85:
                col = sand.copy()
            elif f > 0.78:
                col = grass_d.copy()
            elif f > 0.55:
                col = grass_l * 0.65 + grass_d * 0.35
            else:
                col = grass_l * (1 - b) + sand * b
            # shore wash
            sw = shore[i] / 255.0
            if sw > 0.05:
                sc = sand_wet if sw > 0.55 else sand
                w = 0.25 + 0.55 * sw
                col = col * (1 - w) + sc * w
            if oil[i] > 120:
                w = oil[i] / 255.0 * 0.55
                col = col * (1 - w)
            if ore[i] > 100:
                w = ore[i] / 255.0 * 0.45
                col = col * (1 - w) + np.array([0.45, 0.22, 0.55]) * w
            colors[i, :3] = col
        colors[i, 3] = 1.0
    for i, c in enumerate(colors):
        col_attr.data[i].color = c.tolist()

    mat_land = bpy.data.materials.new("LandVC")
    mat_land.use_nodes = True
    nt = mat_land.node_tree
    nt.nodes.clear()
    out_n = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "Col"
    nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bsdf.outputs["BSDF"], out_n.inputs["Surface"])
    land.data.materials.append(mat_land)

    # ---- Water shell at sea level R (translucent) ----
    wmesh = bpy.data.meshes.new("Water")
    water_obj = bpy.data.objects.new("Water", wmesh)
    bpy.context.collection.objects.link(water_obj)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(
        bm, u_segments=int(args.segments), v_segments=int(args.rings), radius=R
    )
    bm.to_mesh(wmesh)
    bm.free()
    wmesh.color_attributes.new(name="WAlpha", type="FLOAT_COLOR", domain="POINT")
    wa = wmesh.color_attributes["WAlpha"]
    wcoords = np.zeros(len(wmesh.vertices) * 3, dtype=np.float32)
    wmesh.vertices.foreach_get("co", wcoords)
    wcoords = wcoords.reshape((-1, 3))
    wn = wcoords / np.clip(np.linalg.norm(wcoords, axis=1, keepdims=True), 1e-9, None)
    wlat = np.degrees(np.arcsin(np.clip(wn[:, 2], -1, 1)))
    wlon = np.degrees(np.arctan2(wn[:, 1], wn[:, 0]))
    wuu = (np.floor((wlon + 180.0) / 360.0 * twin.res_u).astype(np.int64)) % twin.res_u
    wvv = np.clip(
        np.floor((wlat + 90.0) / 180.0 * (twin.res_v - 1)).astype(np.int64),
        0,
        twin.res_v - 1,
    )
    wmask = twin.water[wvv, wuu]
    for i in range(len(wmesh.vertices)):
        a = 0.72 if wmask[i] else 0.0
        wa.data[i].color = (0.2, 0.45, 0.85, a)

    mat_w = bpy.data.materials.new("WaterTwin")
    mat_w.use_nodes = True
    mat_w.blend_method = "BLEND"
    mat_w.shadow_method = "NONE"
    nt = mat_w.node_tree
    nt.nodes.clear()
    out_n = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.12, 0.35, 0.75, 1.0)
    if "Transmission" in bsdf.inputs:
        bsdf.inputs["Transmission"].default_value = 0.55
    elif "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 0.55
    bsdf.inputs["Roughness"].default_value = 0.18
    bsdf.inputs["Alpha"].default_value = 0.55
    # mix with vertex alpha
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = "WAlpha"
    math_n = nt.nodes.new("ShaderNodeMath")
    math_n.operation = "MULTIPLY"
    math_n.inputs[1].default_value = 0.75
    nt.links.new(vc.outputs["Alpha"], math_n.inputs[0])
    nt.links.new(math_n.outputs[0], bsdf.inputs["Alpha"])
    nt.links.new(bsdf.outputs["BSDF"], out_n.inputs["Surface"])
    water_obj.data.materials.append(mat_w)

    # ---- Trees (cones fallback or FBX templates) ----
    tree_coll = bpy.data.collections.new("Trees")
    bpy.context.scene.collection.children.link(tree_coll)
    templates = {}
    tree_dir = Path(args.lp_root) / "resources" / "models" / "trees"
    man = tree_dir / "manifest.json"
    if man.is_file():
        try:
            manifest = json.loads(man.read_text(encoding="utf-8"))
            for item in manifest.get("trees") or manifest.get("prefabs") or []:
                pid = str(item.get("id") or item.get("prefab_id") or "")
                fbx = tree_dir / str(item.get("fbx") or item.get("file") or "")
                if pid and fbx.is_file():
                    templates[pid] = str(fbx)
        except Exception as e:
            print("TREE_MANIFEST_ERR", e)

    # simple cone template
    def make_cone_tree(name, height=6.0):
        mesh_t = bpy.data.meshes.new(name + "_mesh")
        obj = bpy.data.objects.new(name, mesh_t)
        bm = bmesh.new()
        bmesh.ops.create_cone(
            bm, cap_ends=True, segments=6, radius1=height * 0.18, radius2=0.02, depth=height
        )
        bm.to_mesh(mesh_t)
        bm.free()
        mat = bpy.data.materials.new(name + "_mat")
        mat.use_nodes = True
        mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (
            0.05,
            0.32,
            0.10,
            1.0,
        )
        obj.data.materials.append(mat)
        return obj

    cone_proto = make_cone_tree("TreeProto", 6.0)
    cone_proto.hide_render = True
    cone_proto.hide_viewport = True

    trees = list(twin.trees or [])
    # densify if few
    if len(trees) < 80:
        rng = np.random.default_rng(20261119)
        ys, xs = np.where((twin.forest > 100) & (twin.water == 0))
        if len(ys):
            pick = rng.choice(len(ys), size=min(400, len(ys)), replace=False)
            for i in pick:
                la = (float(ys[i]) / max(1, twin.res_v - 1)) * 180.0 - 90.0
                lo = (float(xs[i]) + 0.5) / twin.res_u * 360.0 - 180.0
                trees.append({"lat": la, "lon": lo, "species": "pine", "height_m": 6.0})

    placed = 0
    for i, t in enumerate(trees[:1200]):
        la, lo = float(t["lat"]), float(t["lon"])
        # skip water
        u = int((lo + 180.0) / 360.0 * twin.res_u) % twin.res_u
        v = int((la + 90.0) / 180.0 * (twin.res_v - 1))
        v = max(0, min(twin.res_v - 1, v))
        if twin.water[v, u]:
            continue
        elev_m = float(twin.elevation[v, u])
        la_r, lo_r = math.radians(la), math.radians(lo)
        cl = math.cos(la_r)
        d = Vector((cl * math.cos(lo_r), cl * math.sin(lo_r), math.sin(la_r)))
        pos = d * (R + elev_m)
        # gameplay tree ~4–8m is invisible at R=1000 orbital preview; boost for bake review
        h = float(t.get("height_m") or 6.0) * 0.45
        h_vis = max(35.0, h * 12.0)
        inst = cone_proto.copy()
        inst.data = cone_proto.data
        inst.hide_render = False
        inst.hide_viewport = False
        inst.name = "Tree_%04d" % i
        quat = d.to_track_quat("Z", "Y")
        inst.rotation_euler = quat.to_euler()
        inst.scale = (h_vis / 6.0, h_vis / 6.0, h_vis / 6.0)
        inst.location = pos + d * (h_vis * 0.45)
        tree_coll.objects.link(inst)
        placed += 1
    print("TREES_PLACED", placed, "of", len(trees))

    # lights + camera
    sun = bpy.data.lights.new("Sun", type="SUN")
    sun.energy = 3.5
    sun_obj = bpy.data.objects.new("Sun", sun)
    bpy.context.collection.objects.link(sun_obj)
    sun_obj.rotation_euler = Euler((math.radians(50), math.radians(15), math.radians(10)))

    fill = bpy.data.lights.new("Fill", type="SUN")
    fill.energy = 0.6
    fill_obj = bpy.data.objects.new("Fill", fill)
    bpy.context.collection.objects.link(fill_obj)
    fill_obj.rotation_euler = Euler((math.radians(-30), math.radians(120), 0))

    cam_data = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_data)
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    cam_data.lens = 50
    cam_data.clip_start = 0.1
    cam_data.clip_end = max(100000.0, R * 20.0)

    out_blend = Path(args.out_blend)
    out_blend.parent.mkdir(parents=True, exist_ok=True)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = int(args.size)
    scene.render.resolution_y = int(args.size)
    scene.render.film_transparent = False
    scene.eevee.use_ssr = True
    scene.world = bpy.data.worlds.new("World")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.08, 0.09, 0.12, 1.0)

    views = [
        ("front", 0.0, 0.0),
        ("left", -90.0, 0.0),
        ("right", 90.0, 0.0),
        ("back", 180.0, 0.0),
        ("top", 0.0, 90.0),
        ("bottom", 0.0, -90.0),
    ]
    dist = R * 2.8
    for name, yaw, pitch in views:
        yaw_r = math.radians(yaw)
        pitch_r = math.radians(pitch)
        cp = math.cos(pitch_r)
        loc = Vector((cp * math.cos(yaw_r), cp * math.sin(yaw_r), math.sin(pitch_r))) * dist
        cam.location = loc
        cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        fp = out_dir / ("blend_view_%s_%g_%g.png" % (name, yaw, pitch))
        scene.render.filepath = str(fp)
        bpy.ops.render.render(write_still=True)
        print("WROTE", fp)

    bpy.ops.wm.save_as_mainfile(filepath=str(out_blend))
    print("WROTE_BLEND", out_blend)


if __name__ == "__main__":
    main()
