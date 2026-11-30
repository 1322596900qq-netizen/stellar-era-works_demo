# -*- coding: utf-8 -*-
"""Render six views of the reference m0 blend. Run via Blender -b -P."""
from __future__ import annotations

import math
import sys
from pathlib import Path


def _parse(argv):
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = argv[1:]
    import argparse

    ap = argparse.ArgumentParser()
    ap.add_argument("--blend", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--size", type=int, default=512)
    ap.add_argument("--prefix", type=str, default="ref_blend_view")
    return ap.parse_args(argv)


def main():
    args = _parse(sys.argv)
    import bpy
    from mathutils import Vector

    blend = Path(args.blend)
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.open_mainfile(filepath=str(blend))
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = int(args.size)
    scene.render.resolution_y = int(args.size)
    scene.render.film_transparent = False

    # estimate radius from mesh bounds
    R = 1000.0
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        for v in obj.bound_box:
            R = max(R, abs(v[0]), abs(v[1]), abs(v[2]))
    # prefer named land
    for name in ("Land", "Planet", "m0"):
        if name in bpy.data.objects:
            obj = bpy.data.objects[name]
            for v in obj.bound_box:
                w = obj.matrix_world @ Vector(v)
                R = max(R, w.length)

    cam_data = bpy.data.cameras.new("TwinRefCam")
    cam = bpy.data.objects.new("TwinRefCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam
    cam_data.lens = 50
    cam_data.clip_start = 0.1
    cam_data.clip_end = max(100000.0, R * 20.0)

    # ensure a sun
    has_sun = any(o.type == "LIGHT" for o in bpy.data.objects)
    if not has_sun:
        sun = bpy.data.lights.new("TwinRefSun", type="SUN")
        sun.energy = 3.0
        sun_obj = bpy.data.objects.new("TwinRefSun", sun)
        bpy.context.collection.objects.link(sun_obj)
        sun_obj.rotation_euler = (math.radians(50), math.radians(20), math.radians(10))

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
        direction = Vector((0, 0, 0)) - cam.location
        cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        fp = out_dir / ("%s_%s_%g_%g.png" % (args.prefix, name, yaw, pitch))
        scene.render.filepath = str(fp)
        bpy.ops.render.render(write_still=True)
        print("WROTE", fp)


if __name__ == "__main__":
    main()
