# -*- coding: utf-8 -*-
"""Blender: load planet blend, build long continent-center river, render review shots.

Run via Blender:
  blender -b <planet.blend> -P preview_sphere_river_blender.py

Env:
  SEW_ROOT, SEW_ART_DATE
  SEW_PLANET_BLEND  (optional override)
  SEW_RIVER_JSON    (optional override)
"""
from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import paths_explore as pe

ROOT = pe.ROOT
ART = pe.art_dir()
RES = pe.resource_dir()

BLEND = Path(os.environ.get(
    "SEW_PLANET_BLEND",
    str(ROOT / "resource" / "探索" / "m0_little_planet_r1000.blend"),
))
RIVER_JSON = Path(os.environ.get(
    "SEW_RIVER_JSON",
    str(RES / "river_sphere_path.json"),
))
OUT_BLEND = RES / "m0_planet_sphere_river.blend"
RADIUS = 1000.0


def latlon_to_dir(lat_deg: float, lon_deg: float) -> Vector:
    lat = math.radians(lat_deg)
    lon = math.radians(lon_deg)
    cl = math.cos(lat)
    return Vector((cl * math.cos(lon), cl * math.sin(lon), math.sin(lat))).normalized()


def find_land():
    for name in ("Land", "land", "PlanetLand", "M0_Land"):
        ob = bpy.data.objects.get(name)
        if ob is not None:
            return ob
    # fallback: largest mesh
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError("No mesh objects in blend")
    meshes.sort(key=lambda o: len(o.data.vertices), reverse=True)
    return meshes[0]


def make_bvh(land):
    deps = bpy.context.evaluated_depsgraph_get()
    ev = land.evaluated_get(deps)
    return BVHTree.FromObject(ev, deps)


def ground_point(bvh, direction: Vector, lift: float = 0.35) -> Vector:
    d = direction.normalized()
    hit = bvh.ray_cast(d * (RADIUS * 3.0), -d)
    if hit[0] is None:
        return d * (RADIUS + lift)
    return Vector(hit[0]) + d * lift


def ensure_emissive_mat(name: str, rgb, strength: float = 3.0):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    em = nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
    em.inputs["Strength"].default_value = strength
    links.new(em.outputs[0], out.inputs[0])
    return mat


def ensure_water_mat(name: str = "RiverSphereWater"):
    """High-visibility review material (emissive cyan) so the long river reads in EEVEE."""
    return ensure_emissive_mat(name, (0.15, 0.55, 1.0), strength=8.0)


def marker_ball(name: str, latlon, color, radius_m: float = 28.0, lift: float = 40.0):
    d = latlon_to_dir(*latlon)
    loc = d * (RADIUS + lift)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius_m, location=loc)
    ob = bpy.context.active_object
    ob.name = name
    mat = ensure_emissive_mat(f"Mat_{name}", color, strength=6.0)
    if ob.data.materials:
        ob.data.materials[0] = mat
    else:
        ob.data.materials.append(mat)
    return ob


def build_river_ribbon(path_latlon, widths, bvh, name="River_Sphere_Long"):
    # subsample for mesh size
    step = max(1, len(path_latlon) // 420)
    latlons = path_latlon[::step]
    if latlons[-1] != path_latlon[-1]:
        latlons.append(path_latlon[-1])
    wprof = widths[::step] if widths else [12.0] * len(latlons)
    while len(wprof) < len(latlons):
        wprof.append(wprof[-1])

    dirs = [latlon_to_dir(a, b) for a, b in latlons]
    verts = []
    for i, d in enumerate(dirs):
        p = ground_point(bvh, d, lift=0.55)
        if i == 0:
            tang = dirs[1] - dirs[0]
        elif i == len(dirs) - 1:
            tang = dirs[-1] - dirs[-2]
        else:
            tang = dirs[i + 1] - dirs[i - 1]
        side = d.cross(tang)
        if side.length < 1e-8:
            side = d.cross(Vector((0, 0, 1)))
        side.normalize()
        w = float(wprof[i])
        # exaggerate for review visibility on little-planet scale
        w_vis = max(22.0, w * 2.2)
        verts.append(tuple(p - side * (w_vis * 0.5)))
        verts.append(tuple(p + side * (w_vis * 0.5)))

    faces = []
    n = len(dirs)
    for i in range(n - 1):
        a0, a1 = 2 * i, 2 * i + 1
        b0, b1 = 2 * i + 2, 2 * i + 3
        faces.append((a0, b0, b1, a1))

    # replace old
    old = bpy.data.objects.get(name)
    if old is not None:
        bpy.data.objects.remove(old, do_unlink=True)
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    for poly in me.polygons:
        poly.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    mat = ensure_water_mat()
    ob.data.materials.append(mat)
    return ob


def hide_old_short_rivers():
    for ob in bpy.data.objects:
        n = ob.name.lower()
        if n.startswith("river_") and "sphere" not in n:
            ob.hide_render = True
            ob.hide_viewport = True


def look_at(cam, target=Vector((0.0, 0.0, 0.0))):
    direction = (target - cam.location).normalized()
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def make_cam(name: str, eye: Vector, target: Vector, lens: float = 35.0):
    old = bpy.data.objects.get(name)
    if old is not None:
        bpy.data.objects.remove(old, do_unlink=True)
    cam_data = bpy.data.cameras.new(name + "Data")
    cam_data.lens = lens
    cam_data.clip_start = 2.0
    cam_data.clip_end = RADIUS * 80.0
    cam = bpy.data.objects.new(name, cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = eye
    look_at(cam, target)
    return cam


def ensure_lights(focus_dir: Vector):
    sun = bpy.data.objects.get("Sun")
    if sun is None or sun.type != "LIGHT":
        light = bpy.data.lights.new("Sun", type="SUN")
        sun = bpy.data.objects.new("Sun", light)
        bpy.context.scene.collection.objects.link(sun)
    sun.data.energy = 4.2
    sun.data.color = (1.0, 0.97, 0.92)
    sun.rotation_euler = (-focus_dir.normalized()).to_track_quat("-Z", "Y").to_euler()
    fill = bpy.data.objects.get("Fill")
    if fill is None or fill.type != "LIGHT":
        light = bpy.data.lights.new("Fill", type="SUN")
        fill = bpy.data.objects.new("Fill", light)
        bpy.context.scene.collection.objects.link(fill)
    fill.data.energy = 0.35
    fill.data.color = (0.62, 0.74, 1.0)
    # brighten world so ocean shots aren't ink-black
    world = bpy.context.scene.world
    if world is None:
        world = bpy.data.worlds.new("World")
        bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg is not None:
        bg.inputs[0].default_value = (0.22, 0.32, 0.48, 1.0)
        bg.inputs[1].default_value = 0.85


def setup_render(w=1600, h=1200):
    sc = bpy.context.scene
    # Blender 5: EEVEE next
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            sc.render.engine = eng
            break
        except Exception:
            continue
    sc.render.resolution_x = w
    sc.render.resolution_y = h
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.film_transparent = False
    ee = getattr(sc, "eevee", None)
    if ee is not None and hasattr(ee, "taa_render_samples"):
        ee.taa_render_samples = 64


def render_cam(cam, path: Path):
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.filepath = str(path)
    print("RENDER_START", cam.name, path, flush=True)
    bpy.ops.render.render(write_still=True)
    print("RENDERED", path, flush=True)


def main():
    if not BLEND.is_file():
        raise FileNotFoundError(BLEND)
    if not RIVER_JSON.is_file():
        raise FileNotFoundError(RIVER_JSON)

    print("OPEN_BLEND", BLEND, flush=True)
    bpy.ops.wm.open_mainfile(filepath=str(BLEND))

    doc = json.loads(RIVER_JSON.read_text(encoding="utf-8"))
    path = doc["path_latlon"]
    widths = doc.get("width_m_profile") or []
    mountain = doc["mountain"]
    center = doc["continent_center"]
    mouth = doc["ocean_mouth"]
    span = float(doc.get("angular_span_deg", 0.0))

    land = find_land()
    print("LAND", land.name, "verts", len(land.data.vertices), flush=True)
    bvh = make_bvh(land)
    hide_old_short_rivers()

    river = build_river_ribbon(path, widths, bvh)
    print("RIVER_MESH", river.name, "span_deg", round(span, 1), "pts", len(path), flush=True)

    # markers: mountain / city center / far ocean
    for ob_name in ("Mark_Mountain", "Mark_CityCenter", "Mark_OceanMouth"):
        old = bpy.data.objects.get(ob_name)
        if old is not None:
            bpy.data.objects.remove(old, do_unlink=True)
    marker_ball("Mark_Mountain", mountain, (0.85, 0.35, 0.12), radius_m=32)
    marker_ball("Mark_CityCenter", center, (1.0, 0.92, 0.15), radius_m=30)
    marker_ball("Mark_OceanMouth", mouth, (0.15, 0.95, 1.0), radius_m=32)

    setup_render()

    m_dir = latlon_to_dir(*mountain)
    c_dir = latlon_to_dir(*center)
    o_dir = latlon_to_dir(*mouth)
    mid_ll = path[len(path) // 2]
    mid_dir = latlon_to_dir(*mid_ll)
    # Prefer existing planet lookdev camera as overview base
    cam_a = bpy.data.objects.get("Camera_A")
    focus = c_dir if cam_a is None else cam_a.location.normalized()
    ensure_lights(focus)

    side = m_dir.cross(o_dir)
    if side.length < 1e-6:
        side = m_dir.cross(Vector((0.0, 0.0, 1.0)))
    side.normalize()

    shots = [
        (
            "Cam_RiverOverview",
            ART / "blender_river_overview.png",
            (cam_a.location.copy() if cam_a is not None else c_dir * (RADIUS * 3.3)),
            Vector((0, 0, 0)),
            35.0,
        ),
        (
            "Cam_RiverCity",
            ART / "blender_river_city_center.png",
            c_dir * (RADIUS * 2.35),
            c_dir * RADIUS,
            40.0,
        ),
        (
            "Cam_RiverSource",
            ART / "blender_river_mountain.png",
            m_dir * (RADIUS * 2.35),
            m_dir * RADIUS,
            40.0,
        ),
        (
            "Cam_RiverMouth",
            ART / "blender_river_ocean_mouth.png",
            o_dir * (RADIUS * 2.35),
            o_dir * RADIUS,
            40.0,
        ),
        (
            "Cam_RiverSpan",
            ART / "blender_river_half_planet.png",
            (mid_dir * 0.75 + side * 0.65).normalized() * (RADIUS * 3.4),
            mid_dir * RADIUS,
            30.0,
        ),
    ]

    meta = {
        "blend_src": str(BLEND),
        "river_json": str(RIVER_JSON),
        "out_blend": str(OUT_BLEND),
        "angular_span_deg": span,
        "mountain": mountain,
        "continent_center": center,
        "ocean_mouth": mouth,
        "center_path_dist_m": doc.get("center_path_dist_m"),
        "markers": {
            "orange": "mountain source",
            "yellow": "continent center (city)",
            "cyan": "far ocean mouth",
        },
        "shots": [],
    }

    for name, out, eye, target, lens in shots:
        cam = make_cam(name, eye, target, lens=lens)
        render_cam(cam, out)
        meta["shots"].append({"cam": name, "file": str(out)})

    OUT_BLEND.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT_BLEND))
    print("WROTE_BLEND", OUT_BLEND, flush=True)

    meta_path = ART / "blender_river_review.json"
    meta_path.write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print("WROTE_META", meta_path, flush=True)
    print("DONE_OK sphere river blender preview", flush=True)


if __name__ == "__main__":
    main()
