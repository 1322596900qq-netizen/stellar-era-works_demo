# -*- coding: utf-8 -*-
"""Blender: carve river channel into Land, fill with ocean-like translucent water.

Uses v5-mapped sphere path JSON (river_sphere_path.json). Generates path in-process
if missing. Renders review shots to art/探索/<date>/.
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
import river_strategy_sphere_v5 as v5sph

ROOT = pe.ROOT
ART = pe.art_dir()
RES = pe.resource_dir()

BLEND = Path(os.environ.get(
    "SEW_PLANET_BLEND",
    str(ROOT / "resource" / "探索" / "m0_little_planet_r1000.blend"),
))
OUT_BLEND = RES / "m0_planet_sphere_river.blend"
RADIUS = 1000.0
# Global water surface radius — river / lake / ocean must share this (no water-level steps)
SEA_LEVEL = RADIUS + 0.05


def latlon_to_dir(lat_deg: float, lon_deg: float) -> Vector:
    lat = math.radians(lat_deg)
    lon = math.radians(lon_deg)
    cl = math.cos(lat)
    return Vector((cl * math.cos(lon), cl * math.sin(lon), math.sin(lat))).normalized()


def dir_to_latlon(v: Vector):
    n = v.normalized()
    return (
        math.degrees(math.asin(max(-1.0, min(1.0, n.z)))),
        math.degrees(math.atan2(n.y, n.x)),
    )


def find_land():
    for name in ("Land", "land"):
        ob = bpy.data.objects.get(name)
        if ob is not None:
            return ob
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    meshes.sort(key=lambda o: len(o.data.vertices), reverse=True)
    return meshes[0]


def make_bvh(land):
    deps = bpy.context.evaluated_depsgraph_get()
    return BVHTree.FromObject(land.evaluated_get(deps), deps)


def ground_point(bvh, direction: Vector, lift: float = 0.25) -> Vector:
    d = direction.normalized()
    hit = bvh.ray_cast(d * (RADIUS * 3.0), -d)
    if hit[0] is None:
        return d * (RADIUS + lift)
    return Vector(hit[0]) + d * lift


def look_at(cam, target=Vector((0.0, 0.0, 0.0))):
    cam.rotation_euler = (target - cam.location).normalized().to_track_quat("-Z", "Y").to_euler()


def discover_mountain_latlon() -> tuple[float, float]:
    peaks = [o for o in bpy.data.objects if o.name.startswith("SnowPeak_") and o.type == "MESH"]
    if peaks:
        acc = Vector((0, 0, 0))
        for o in peaks:
            acc += o.matrix_world.translation
        return dir_to_latlon((acc / len(peaks)).normalized())
    return (-25.66, -95.0)


def discover_continent_center(mountain: Vector) -> tuple[float, float]:
    """Continent/city mid-land ~85° from mountain toward lit face (fig.4 flow)."""
    cam = bpy.data.objects.get("Camera_A")
    face = (-cam.location).normalized() if cam is not None else Vector((1, 0, 0))
    if math.degrees(mountain.angle(face)) < 25.0:
        side = mountain.cross(Vector((0, 0, 1)))
        if side.length < 1e-6:
            side = mountain.cross(Vector((0, 1, 0)))
        face = (mountain * 0.15 + side.normalized() * 0.85).normalized()
    # Aim ~85° along mountain→face so river crosses continental center before far ocean
    ang = mountain.angle(face)
    t = min(1.0, math.radians(85.0) / max(1e-6, ang))
    mid = mountain.slerp(face, t).normalized()
    return dir_to_latlon(mid)


# Lake-style opaque mid blue (planet-readable) + sandy shore like reference lake
LAKE_BLUE = (0.22, 0.42, 0.58, 1.0)
SAND = (0.86, 0.74, 0.48, 1.0)
SAND_WET = (0.68, 0.56, 0.36, 1.0)
SOIL_BED = (0.42, 0.30, 0.18, 1.0)


def _tangent_basis(n: Vector):
    n = n.normalized()
    tmp = Vector((0.0, 0.0, 1.0)) if abs(n.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    tx = n.cross(tmp).normalized()
    ty = n.cross(tx).normalized()
    return tx, ty


def _near_water_hit(d: Vector, water_bvh):
    if water_bvh is None:
        return None
    whit = water_bvh.ray_cast(d * (RADIUS * 3.0), -d)
    if whit[0] is None:
        return None
    wpos = Vector(whit[0])
    if wpos.dot(d) <= 0.0:
        return None
    return wpos


_WATER_EXTENT_CACHE = {}


def water_extent_m(d: Vector, water_bvh, max_r=650.0, ring_steps=8) -> float:
    """How far near-side water extends around d. Lakes stay small; ocean stays large."""
    if water_bvh is None:
        return 0.0
    key = (id(water_bvh), round(d.x, 3), round(d.y, 3), round(d.z, 3))
    cached = _WATER_EXTENT_CACHE.get(key)
    if cached is not None:
        return cached
    if _near_water_hit(d, water_bvh) is None:
        _WATER_EXTENT_CACHE[key] = 0.0
        return 0.0
    tx, ty = _tangent_basis(d)
    best = 0.0
    for r in (50.0, 100.0, 160.0, 240.0, 360.0, 500.0, 650.0):
        if r > max_r:
            break
        hits = 0
        for k in range(ring_steps):
            ang = (2.0 * math.pi * k) / float(ring_steps)
            d2 = (d + (tx * math.cos(ang) + ty * math.sin(ang)) * (r / RADIUS)).normalized()
            if _near_water_hit(d2, water_bvh) is not None:
                hits += 1
        if hits >= max(3, ring_steps // 2):
            best = r
        else:
            break
    _WATER_EXTENT_CACHE[key] = best
    return best


# Inland lakes are typically << this; true seas / open coast span much farther
OCEAN_WATER_MIN_EXTENT_M = 240.0
# Late-path coastal mouth (narrow gulfs) — still larger than typical inland lakes
COAST_WATER_MIN_EXTENT_M = 160.0


def is_ocean_water_dir(d: Vector, water_bvh, min_extent_m: float | None = None) -> bool:
    """True only for large contiguous sea — inland lakes must NOT stop the river."""
    need = OCEAN_WATER_MIN_EXTENT_M if min_extent_m is None else float(min_extent_m)
    return water_extent_m(d, water_bvh) >= need


def _under_near_sea_dir(d: Vector, water_bvh) -> bool:
    """Skip carve/tint/fill only under real ocean, not under lakes the river should cross."""
    return is_ocean_water_dir(d, water_bvh)


def tint_land_channel(land, path_latlons, width_start, width_end, shore_extra_m=14.0, water_bvh=None):
    """Lake-shore style: wet sand at waterline → dry sand rim → grass (not ditch cut)."""
    mesh = land.data
    ca = None
    if hasattr(mesh, "color_attributes") and mesh.color_attributes:
        for attr in mesh.color_attributes:
            if attr.domain == "POINT":
                ca = attr
                break
    if ca is None:
        return 0
    dirs = [latlon_to_dir(float(a), float(b)) for a, b in path_latlons]
    n = len(dirs)
    if n < 2:
        return 0
    max_w = max(width_start, width_end) * 0.5 + shore_extra_m + 8.0
    cos_gate = math.cos(max_w / RADIUS)
    step = max(1, n // 400)
    path_s = dirs[::step]
    touched = 0
    for vi, v in enumerate(mesh.vertices):
        d = v.co.normalized()
        # no sand/river trail painted under the ocean
        if _under_near_sea_dir(d, water_bvh):
            continue
        best = -1.0
        bi = 0
        for i, rp in enumerate(path_s):
            dot = d.dot(rp)
            if dot > best:
                best = dot
                bi = i * step
        if best < cos_gate:
            continue
        ang = math.acos(max(-1.0, min(1.0, best)))
        lateral = ang * RADIUS
        t = min(1.0, bi / float(max(1, n - 1)))
        w = width_start * (1.0 - t) + width_end * t
        half = w * 0.5
        wet_end = half + shore_extra_m * 0.35
        dry_end = half + shore_extra_m
        if lateral > dry_end:
            continue
        if lateral <= half * 0.90:
            # bed under water (soil, not grass)
            u = 0.92
            tgt = SOIL_BED
        elif lateral <= wet_end:
            # wet sand waterline — clear river/soil boundary
            u = 0.88
            tgt = SAND_WET
        else:
            # dry sand feather into grass
            u = 0.70 * (1.0 - (lateral - wet_end) / max(1e-6, dry_end - wet_end))
            tgt = SAND
        col = ca.data[vi].color
        ca.data[vi].color = (
            col[0] * (1 - u) + tgt[0] * u,
            col[1] * (1 - u) + tgt[1] * u,
            col[2] * (1 - u) + tgt[2] * u,
            1.0,
        )
        touched += 1
    print("RIVER_SHORE_BANK", touched, flush=True)
    return touched


def discover_far_ocean_prefer(mountain: Vector) -> tuple[float, float]:
    return dir_to_latlon((-mountain).normalized())


def discover_sea_level() -> float:
    """Read absolute ocean surface radius from WaterMask (fallback RADIUS+0.05)."""
    global SEA_LEVEL
    samples = []
    for name in ("WaterMask", "Ocean", "Sea", "water"):
        ob = bpy.data.objects.get(name)
        if ob is None or ob.type != "MESH" or not ob.data.vertices:
            continue
        vs = ob.data.vertices
        step = max(1, len(vs) // 800)
        for i in range(0, len(vs), step):
            samples.append(vs[i].co.length)
        if samples:
            break
    if samples:
        SEA_LEVEL = sum(samples) / len(samples)
    else:
        SEA_LEVEL = RADIUS + 0.05
    print("SEA_LEVEL", round(SEA_LEVEL, 4), "delta", round(SEA_LEVEL - RADIUS, 4), flush=True)
    return SEA_LEVEL


def discover_second_ocean_prefer(mountain: Vector, primary_mouth: Vector) -> tuple[float, float]:
    """Fig.2 schematic: second river toward another far-ocean azimuth (not same mouth)."""
    from mathutils import Matrix
    anti = (-mountain).normalized()
    axis = mountain.cross(Vector((0, 0, 1)))
    if axis.length < 1e-6:
        axis = mountain.cross(Vector((1, 0, 0)))
    axis.normalize()
    # ~75° swing so path is a distinct corridor into the sea
    rot = Matrix.Rotation(math.radians(75.0), 3, axis)
    pref = (rot @ anti).normalized()
    # keep far from mountain and away from primary mouth
    if math.degrees(pref.angle(primary_mouth)) < 40.0:
        rot2 = Matrix.Rotation(math.radians(-95.0), 3, axis)
        pref = (rot2 @ anti).normalized()
    return dir_to_latlon(pref)


def make_translucent_river_water(name="RiverTranslucentWater"):
    """Semi-transparent mid-blue: between ultra-clear and opaque sticker."""
    old = bpy.data.materials.get(name)
    if old is not None:
        bpy.data.materials.remove(old)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    attr_c = nodes.new("ShaderNodeAttribute")
    attr_c.attribute_name = "Col"
    attr_a = nodes.new("ShaderNodeAttribute")
    attr_a.attribute_name = "WAlpha"
    col = (0.14, 0.46, 0.60, 1.0)
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = 0.16
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 0.0
    elif "Transmission" in bsdf.inputs:
        bsdf.inputs["Transmission"].default_value = 0.0
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = 0.48
        links.new(attr_a.outputs["Fac"], bsdf.inputs["Alpha"])
    if "IOR" in bsdf.inputs:
        bsdf.inputs["IOR"].default_value = 1.33
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.42
    links.new(attr_c.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(bsdf.outputs[0], out.inputs[0])
    for attr_n, val in (
        ("blend_method", "BLEND"),
        ("surface_render_method", "BLENDED"),
        ("show_transparent_back", True),
    ):
        try:
            setattr(mat, attr_n, val)
        except Exception:
            pass
    return mat


def find_ocean_water_material():
    """Ocean `water` first (same look as sea); fallback translucent river mat."""
    for name in ("water", "Water", "M0_Water"):
        m = bpy.data.materials.get(name)
        if m is not None:
            try:
                m.blend_method = "BLEND"
            except Exception:
                pass
            try:
                m.surface_render_method = "BLENDED"
            except Exception:
                pass
            return m
    return make_translucent_river_water()


# Shared water look: slightly deeper translucent teal (river / lake / ocean same)
WATER_COL = (0.07, 0.36, 0.54, 1.0)
WATER_WALPHA = 0.55


def densify_path_dirs(path_latlons, step_m=1.2):
    dirs = [latlon_to_dir(float(a), float(b)) for a, b in path_latlons]
    pts = []
    arcs = [0.0]
    for a, b in zip(dirs[:-1], dirs[1:]):
        steps = max(2, int(a.angle(b) * RADIUS / step_m))
        for k in range(steps):
            p = a.lerp(b, k / float(steps)).normalized()
            if pts:
                arcs.append(arcs[-1] + pts[-1].angle(p) * RADIUS)
            pts.append(p)
    pts.append(dirs[-1].normalized())
    if len(arcs) < len(pts):
        arcs.append(arcs[-1] + pts[-2].angle(pts[-1]) * RADIUS)
    return pts, arcs


def find_ocean_water_object():
    for name in ("WaterMask", "Ocean", "Sea", "water", "Water"):
        ob = bpy.data.objects.get(name)
        if ob is not None and ob.type == "MESH" and ob.data.vertices:
            return ob
    return None


def pick_ocean_target_dir(from_d: Vector, prefer_dir: Vector, water_ob, water_bvh):
    """Pick a real WaterMask ocean direction near prefer_dir (v5 mouth may be dry land)."""
    if water_ob is None or water_bvh is None:
        return prefer_dir.normalized() if prefer_dir is not None else None
    prefer = (prefer_dir if prefer_dir is not None else from_d).normalized()
    best = None
    best_score = -1e9
    vs = water_ob.data.vertices
    step = max(1, len(vs) // 2500)
    for i in range(0, len(vs), step):
        p = vs[i].co.normalized()
        if p.dot(from_d) < 0.05:
            continue
        if _near_water_hit(p, water_bvh) is None:
            continue
        # cheap pre-score before expensive extent rings
        pre = p.dot(prefer) * 2.5 + p.dot(from_d)
        if best is not None and pre + 0.8 < best_score:
            continue
        ext = water_extent_m(p, water_bvh)
        if ext < COAST_WATER_MIN_EXTENT_M:
            continue
        # Prefer open sea aligned with intended mouth, not behind the source
        score = pre + ext / 1000.0
        if score > best_score:
            best_score = score
            best = p
    return best if best is not None else prefer


def extend_path_until_ocean(
    path_latlons, water_bvh, prefer_dir: Vector, water_ob=None, max_m=1400.0, step_m=8.0,
):
    """If path ends inland, walk toward a real ocean target until coastal water is hit."""
    if water_bvh is None or len(path_latlons) < 2:
        return [list(p) for p in path_latlons], False
    out = [list(p) for p in path_latlons]
    cur = latlon_to_dir(float(out[-1][0]), float(out[-1][1]))
    goal = pick_ocean_target_dir(cur, prefer_dir, water_ob, water_bvh)
    if goal is None:
        return out, False
    print(
        "RIVER_EXTEND_GOAL", "from", [round(x, 2) for x in dir_to_latlon(cur)],
        "to", [round(x, 2) for x in dir_to_latlon(goal)], flush=True,
    )
    traveled = 0.0
    while traveled < max_m:
        ang = cur.angle(goal)
        if ang < 1e-4:
            break
        t = min(1.0, step_m / max(1e-6, ang * RADIUS))
        cur = cur.slerp(goal, t).normalized()
        lat, lon = dir_to_latlon(cur)
        out.append([lat, lon])
        traveled += step_m
        ext = water_extent_m(cur, water_bvh)
        if ext >= COAST_WATER_MIN_EXTENT_M:
            print(
                "RIVER_MOUTH_EXTENDED", "travel_m", round(traveled, 1),
                "extent_m", round(ext, 1), flush=True,
            )
            return out, True
    print("RIVER_EXTEND_FAIL", "travel_m", round(traveled, 1), flush=True)
    return out, False


def clip_path_before_ocean(
    path_latlons,
    land_bvh,
    water_bvh=None,
    margin_m=1.5,
    prefer_ocean_dir: Vector | None = None,
    water_ob=None,
):
    """Continue through lakes; stop at the first true ocean sample (include mouth).

    Do NOT stop at inland lakes. Do NOT back up before the shore — river should
    visibly reach the sea, then stop (not continue across the ocean).
    """
    out = []
    n_all = len(path_latlons)
    mouthed = False
    for i, ll in enumerate(path_latlons):
        d = latlon_to_dir(float(ll[0]), float(ll[1]))
        origin = d * (RADIUS * 3.0)
        ext = water_extent_m(d, water_bvh) if water_bvh is not None else 0.0
        # Lakes are small WaterMask patches — keep going. Only large seas stop us.
        # After mid-path, also accept narrower coastal gulfs as the ocean mouth.
        ocean_here = ext >= OCEAN_WATER_MIN_EXTENT_M or (
            i >= int(n_all * 0.45) and ext >= COAST_WATER_MIN_EXTENT_M
        )
        if ocean_here:
            out.append([float(ll[0]), float(ll[1])])
            print("RIVER_MOUTH_OCEAN", "i", i, "extent_m", round(ext, 1), flush=True)
            mouthed = True
            break
        hit = land_bvh.ray_cast(origin, -d)
        if hit[0] is None:
            break
        # Submerged land alone is not enough (lake basins are also deep).
        if Vector(hit[0]).length < (SEA_LEVEL - margin_m):
            if ocean_here:
                out.append([float(ll[0]), float(ll[1])])
                mouthed = True
                break
            # inland lake basin / channel: keep flowing toward the sea
            out.append([float(ll[0]), float(ll[1])])
            continue
        out.append([float(ll[0]), float(ll[1])])
    if not mouthed and water_bvh is not None and n_all >= 4:
        # Path end may sit just inland of a gulf — walk from the end for a coast hit
        for j in range(n_all - 1, int(n_all * 0.4), -1):
            d = latlon_to_dir(float(path_latlons[j][0]), float(path_latlons[j][1]))
            ext = water_extent_m(d, water_bvh)
            if ext >= COAST_WATER_MIN_EXTENT_M:
                out = [list(p) for p in path_latlons[: j + 1]]
                print("RIVER_MOUTH_OCEAN_ENDSCAN", "j", j, "extent_m", round(ext, 1), flush=True)
                mouthed = True
                break
    if not mouthed and prefer_ocean_dir is not None:
        out, mouthed = extend_path_until_ocean(
            out, water_bvh, prefer_ocean_dir, water_ob=water_ob,
        )
    if len(out) < 2:
        return [list(p) for p in path_latlons[: max(2, len(path_latlons) // 3)]]
    print("RIVER_CLIPPED", len(path_latlons), "->", len(out), "mouthed", mouthed, flush=True)
    return out


def nearest_path_lateral(d: Vector, path_pts, arcs, refine=8):
    """Return (lateral_m, s_frac) to densified path (coarse + local refine)."""
    best = -1.0
    bi = 0
    step = max(1, len(path_pts) // 800)
    for i in range(0, len(path_pts), step):
        dot = d.dot(path_pts[i])
        if dot > best:
            best = dot
            bi = i
    lo = max(0, bi - refine * step)
    hi = min(len(path_pts), bi + refine * step + 1)
    for i in range(lo, hi):
        dot = d.dot(path_pts[i])
        if dot > best:
            best = dot
            bi = i
    ang = math.acos(max(-1.0, min(1.0, best)))
    s_frac = arcs[bi] / max(1e-6, arcs[-1]) if arcs else 0.0
    return ang * RADIUS, min(1.0, s_frac)


def hide_cloud_objects():
    n = 0
    for ob in list(bpy.data.objects):
        nm = ob.name.lower()
        if "cloud" in nm or nm.startswith("puff"):
            ob.hide_render = True
            ob.hide_viewport = True
            n += 1
    print("CLOUDS_HIDDEN", n, flush=True)
    return n


def normalize_reef_props(assumed_build_scale: float = 3.5):
    """Shrink oversized Reef_* from old LP_REEF_SCALE=3.5 builds toward christmas-gift size."""
    fixed = 0
    for ob in list(bpy.data.objects):
        if not ob.name.startswith("Reef_"):
            continue
        if max(ob.dimensions) < 6.0:
            continue
        fac = 1.0 / assumed_build_scale
        ob.scale *= fac
        fixed += 1
    if fixed:
        print("REEF_NORMALIZED", fixed, "factor", 1.0 / assumed_build_scale, flush=True)
    return fixed


def carve_river_channel(land, path_latlons, width_start, width_end,
                        depth_m=3.2, shoulder_scale=1.6, step_m=1.2, water_bvh=None):
    dirs = [latlon_to_dir(float(a), float(b)) for a, b in path_latlons]
    pts = []
    for a, b in zip(dirs[:-1], dirs[1:]):
        steps = max(2, int(a.angle(b) * RADIUS / step_m))
        for k in range(steps):
            pts.append(a.lerp(b, k / float(steps)).normalized())
    pts.append(dirs[-1].normalized())
    n = len(pts)
    # angular gate: only verts within ~max shoulder of any path sample
    max_w = max(width_start, width_end) * shoulder_scale
    cos_gate = math.cos(max_w / RADIUS)
    mesh = land.data
    touched = 0
    step = max(1, n // 500)
    path_s = pts[::step]
    for v in mesh.vertices:
        d = v.co.normalized()
        # never carve a trench that shows through translucent ocean
        if _under_near_sea_dir(d, water_bvh):
            continue
        best = -1.0
        bi = 0
        for i, rp in enumerate(path_s):
            dot = d.dot(rp)
            if dot > best:
                best = dot
                bi = i * step
        if best < cos_gate:
            continue
        ang = math.acos(max(-1.0, min(1.0, best)))
        lateral = ang * RADIUS
        t = min(1.0, bi / float(max(1, n - 1)))
        w = width_start * (1.0 - t) + width_end * t
        # Wide gentle bank (not vertical ditch): soft power falloff
        shoulder = 0.5 * w * shoulder_scale
        if lateral < shoulder:
            u = max(0.0, 1.0 - (lateral / shoulder) ** 1.15)
            dep = depth_m * (u ** 1.05)
            v.co = d * (v.co.length - dep)
            touched += 1
    mesh.update()
    print("RIVER_CHANNEL_CARVED", touched, "depth_m", depth_m, flush=True)
    return touched


def create_river_water_from_land(
    name, land, path_latlons, water_mat,
    width_start=12.0, width_end=20.0,
    sea_level: float | None = None,
    water_bvh=None,
):
    """Ocean-style river: cut from Land mesh, sit on SEA_LEVEL — organic shore, not quad strips.

    Same idea as make_water_from_land_mask: land topology + delete outside corridor,
    then soft-smooth boundary. Path must already be clipped before ocean.
    NOTE: do NOT cull by carved depth — bed verts are below SEA_LEVEL but are the
    river corridor we need. DO cull verts already under near-side ocean/lake water
    so the river never continues as a strip over the sea.
    """
    import bmesh

    sl = float(SEA_LEVEL if sea_level is None else sea_level)
    path_pts, arcs = densify_path_dirs(path_latlons, step_m=0.9)
    if len(path_pts) < 2:
        print("RIVER_WATER_SKIP", name, "short path", flush=True)
        return None

    old = bpy.data.objects.get(name)
    if old is not None:
        bpy.data.objects.remove(old, do_unlink=True)

    me = land.data.copy()
    me.name = name + "_Mesh"
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)

    def lat_and_half(d: Vector):
        lat_m, s_frac = nearest_path_lateral(d, path_pts, arcs)
        w = width_start * (1.0 - s_frac) + width_end * s_frac
        return lat_m, w

    def in_corridor(d: Vector, scale=0.58):
        # only refuse true ocean coverage — lakes on the way to sea stay in corridor
        if is_ocean_water_dir(d, water_bvh):
            return False
        lat_m, s_frac = nearest_path_lateral(d, path_pts, arcs)
        w = width_start * (1.0 - s_frac) + width_end * s_frac
        # Reject far past-mouth overshoot onto open seabed
        if s_frac > 0.985:
            end = path_pts[-1]
            ang_end = math.acos(max(-1.0, min(1.0, d.dot(end))))
            if ang_end * RADIUS > w * 0.55:
                return False
        # organic shore: slight hash jitter so edge is not a parallel strip
        h = abs(hash((round(d.x, 4), round(d.y, 4), round(d.z, 4)))) % 1000
        jitter = 0.06 * ((h / 1000.0) * 2.0 - 1.0)
        # fill most of the channel; soil bank tint outside reads as natural shore
        return lat_m <= w * (scale + jitter)

    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bm.verts.ensure_lookup_table()

    # Land verts are too coarse for a ~12–20m river — densify corridor like ocean shore
    # so the water edge can follow banks organically instead of sparse strip faces.
    densify_r = max(width_start, width_end) * 1.35
    for pass_i in range(3):
        bm.faces.ensure_lookup_table()
        bm.edges.ensure_lookup_table()
        near_edges = []
        seen = set()
        for f in bm.faces:
            c = f.calc_center_median().normalized()
            lat_m, _ = lat_and_half(c)
            if lat_m > densify_r:
                continue
            for e in f.edges:
                if e.index not in seen:
                    seen.add(e.index)
                    near_edges.append(e)
        if not near_edges:
            break
        bmesh.ops.subdivide_edges(bm, edges=near_edges, cuts=1, use_grid_fill=True)
        print("RIVER_WATER_DENSIFY", name, "pass", pass_i + 1, "edges", len(near_edges), flush=True)

    bm.verts.ensure_lookup_table()
    kill = []
    kept = 0
    for v in bm.verts:
        d = v.co.normalized()
        if not in_corridor(d, scale=0.68):
            kill.append(v)
            continue
        # Sit slightly above SEA_LEVEL so translucent water clears the carved bed
        v.co = d * (sl + 0.12)
        kept += 1
    if kill:
        bmesh.ops.delete(bm, geom=kill, context="VERTS")

    # Boundary refine like ocean mask: subdivide shore edges then re-clip
    bm.edges.ensure_lookup_table()
    bm.verts.ensure_lookup_table()
    boundary = [e for e in bm.edges if e.is_boundary]
    if boundary:
        bmesh.ops.subdivide_edges(bm, edges=boundary, cuts=1, use_grid_fill=True)
        bm.verts.ensure_lookup_table()
        kill2 = []
        for v in bm.verts:
            d = v.co.normalized()
            if not in_corridor(d, scale=0.68):
                kill2.append(v)
            else:
                v.co = d * (sl + 0.12)
        if kill2:
            bmesh.ops.delete(bm, geom=kill2, context="VERTS")

    water_r = sl + 0.12
    # soft boundary like ocean shore (average boundary verts, reproject to sphere)
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    for _ in range(4):
        moves = []
        for v in bm.verts:
            if not v.is_boundary:
                continue
            acc = Vector((0.0, 0.0, 0.0))
            n = 0
            for e in v.link_edges:
                for ov in e.verts:
                    if ov is not v:
                        acc += ov.co
                        n += 1
            if n:
                mixed = v.co.lerp(acc / float(n), 0.42)
                moves.append((v, mixed.normalized() * water_r))
        for v, co in moves:
            v.co = co

    bm.faces.ensure_lookup_table()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        c = f.calc_center_median()
        if c.length > 1e-6 and f.normal.dot(c.normalized()) < 0.0:
            f.normal_flip()
    bm.to_mesh(me)
    bm.free()
    me.update()

    # same color language as ocean / lakes; soft alpha at shore so it is not a solid bar
    boundary_idx = set()
    try:
        bm2 = bmesh.new()
        bm2.from_mesh(me)
        bm2.verts.ensure_lookup_table()
        for v in bm2.verts:
            if v.is_boundary:
                boundary_idx.add(v.index)
        bm2.free()
    except Exception:
        boundary_idx = set()
    try:
        ca = me.color_attributes.get("Col")
        if ca is None:
            ca = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
        for i in range(len(me.vertices)):
            ca.data[i].color = WATER_COL
    except Exception:
        pass
    try:
        wa = me.attributes.get("WAlpha")
        if wa is None:
            wa = me.attributes.new(name="WAlpha", type="FLOAT", domain="POINT")
        for i in range(len(me.vertices)):
            # feather shore: water reads as liquid meeting soil, not a sticker strip
            wa.data[i].value = (WATER_WALPHA * 0.28) if i in boundary_idx else WATER_WALPHA
    except Exception:
        pass
    for poly in me.polygons:
        poly.use_smooth = True

    while me.materials:
        me.materials.pop(index=0)
    me.materials.append(water_mat)
    ob.hide_render = False
    ob.hide_viewport = False
    print(
        "RIVER_WATER_LAND", name, "verts", len(me.vertices),
        "faces", len(me.polygons), "kept_pre", kept, "mat", water_mat.name,
        "sea_level", round(sl, 4), flush=True,
    )
    return ob


def unify_all_water_appearance(water_mat):
    """Force ocean / lake / river meshes to the same Col + WAlpha + material."""
    n = 0
    for ob in bpy.data.objects:
        if ob.type != "MESH":
            continue
        if ob.name.startswith("Reef_"):
            continue
        nm = ob.name.lower()
        mats = [m for m in (ob.data.materials or []) if m is not None]
        is_water = (
            ob.name.startswith("River_Sphere")
            or "watermask" in nm or nm in ("water", "ocean", "sea")
            or "lake" in nm or "basin" in nm
            or any((m.name or "").lower() in ("water", "river", "m0_water") for m in mats)
            or any((m.name or "").lower().startswith("water") for m in mats)
        )
        if not is_water:
            continue
        me = ob.data
        try:
            ca = me.color_attributes.get("Col")
            if ca is None:
                ca = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
            for i in range(len(ca.data)):
                ca.data[i].color = WATER_COL
        except Exception:
            pass
        try:
            wa = me.attributes.get("WAlpha")
            if wa is None:
                wa = me.attributes.new(name="WAlpha", type="FLOAT", domain="POINT")
            for i in range(len(wa.data)):
                wa.data[i].value = WATER_WALPHA
        except Exception:
            pass
        if not me.materials:
            me.materials.append(water_mat)
        else:
            for i in range(len(me.materials)):
                me.materials[i] = water_mat
        try:
            water_mat.blend_method = "BLEND"
        except Exception:
            pass
        try:
            water_mat.surface_render_method = "BLENDED"
        except Exception:
            pass
        n += 1
    # Ensure shared material actually samples Col/WAlpha (or at least matches defaults)
    try:
        if water_mat.use_nodes and water_mat.node_tree:
            nodes = water_mat.node_tree.nodes
            links = water_mat.node_tree.links
            bsdf = next((nd for nd in nodes if nd.type == "BSDF_PRINCIPLED"), None)
            if bsdf is not None:
                bsdf.inputs["Base Color"].default_value = WATER_COL
                if "Alpha" in bsdf.inputs:
                    bsdf.inputs["Alpha"].default_value = WATER_WALPHA
                attr_c = next(
                    (nd for nd in nodes if nd.type == "ATTRIBUTE" and getattr(nd, "attribute_name", "") == "Col"),
                    None,
                )
                if attr_c is None:
                    attr_c = nodes.new("ShaderNodeAttribute")
                    attr_c.attribute_name = "Col"
                attr_a = next(
                    (nd for nd in nodes if nd.type == "ATTRIBUTE" and getattr(nd, "attribute_name", "") == "WAlpha"),
                    None,
                )
                if attr_a is None:
                    attr_a = nodes.new("ShaderNodeAttribute")
                    attr_a.attribute_name = "WAlpha"
                try:
                    links.new(attr_c.outputs["Color"], bsdf.inputs["Base Color"])
                except Exception:
                    pass
                try:
                    if "Alpha" in bsdf.inputs:
                        links.new(attr_a.outputs["Fac"], bsdf.inputs["Alpha"])
                except Exception:
                    pass
    except Exception as e:
        print("WATER_MAT_PATCH_FAIL", e, flush=True)
    print("WATER_UNIFIED", n, "col", WATER_COL[:3], "walpha", WATER_WALPHA, flush=True)
    return n


def hide_old_rivers():
    for ob in list(bpy.data.objects):
        n = ob.name.lower()
        if n.startswith("river_") and "sphere" not in n:
            ob.hide_render = True
            ob.hide_viewport = True


def make_cam(name, eye, target, lens=35.0):
    old = bpy.data.objects.get(name)
    if old is not None:
        bpy.data.objects.remove(old, do_unlink=True)
    cd = bpy.data.cameras.new(name + "Data")
    cd.lens = lens
    cd.clip_start = 0.5
    cd.clip_end = RADIUS * 80
    cam = bpy.data.objects.new(name, cd)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = eye
    look_at(cam, target)
    return cam


def setup_render():
    sc = bpy.context.scene
    for eng in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            sc.render.engine = eng
            break
        except Exception:
            continue
    sc.render.resolution_x = 1600
    sc.render.resolution_y = 1200
    sc.render.image_settings.file_format = "PNG"
    sc.render.film_transparent = False
    # solid dark space background for planet day/night pair
    sc.world.use_nodes = True
    wn = sc.world.node_tree.nodes
    for n in wn:
        if n.type == "BACKGROUND":
            n.inputs[0].default_value = (0.02, 0.03, 0.06, 1.0)
            n.inputs[1].default_value = 1.0
    ee = getattr(sc, "eevee", None)
    if ee is not None and hasattr(ee, "taa_render_samples"):
        ee.taa_render_samples = 64


def find_sun_dir() -> Vector:
    cam = bpy.data.objects.get("Camera_A")
    if cam is not None:
        return cam.location.normalized()
    for name in ("Sun", "sun", "KeyLight", "Light_Sun", "SunKey"):
        ob = bpy.data.objects.get(name)
        if ob is not None and ob.type == "LIGHT":
            return (ob.matrix_world.to_quaternion() @ Vector((0, 0, -1))).normalized()
    return Vector((1, 0.35, 0.25)).normalized()


def force_daylight_on_point(target: Vector, name="RiverReviewSun"):
    """Aim a bright sun + fill at target so review shots are never night-black."""
    # mute other lights that make night hemisphere
    for ob in bpy.data.objects:
        if ob.type != "LIGHT":
            continue
        if ob.name.startswith("RiverReview"):
            continue
        if ob.data is not None:
            # keep a little ambience, kill night-key dominance
            if getattr(ob.data, "energy", 0) > 50:
                ob["_sew_prev_energy"] = ob.data.energy
                ob.data.energy = min(ob.data.energy, 80.0)

    old = bpy.data.objects.get(name)
    if old is not None:
        bpy.data.objects.remove(old, do_unlink=True)
    data = bpy.data.lights.new(name + "Data", type="SUN")
    data.energy = 2.8
    data.angle = 0.015
    data.color = (1.0, 0.98, 0.95)
    ob = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(ob)
    # sun from outside toward target
    eye = target.normalized() * (RADIUS * 4.0)
    ob.location = eye
    # local -Z aims at planet point
    ob.rotation_euler = (-target.normalized()).to_track_quat("-Z", "Y").to_euler()

    fill_name = name + "Fill"
    oldf = bpy.data.objects.get(fill_name)
    if oldf is not None:
        bpy.data.objects.remove(oldf, do_unlink=True)
    fdata = bpy.data.lights.new(fill_name + "Data", type="AREA")
    fdata.energy = 900.0
    fdata.size = 500.0
    fdata.color = (0.85, 0.92, 1.0)
    fob = bpy.data.objects.new(fill_name, fdata)
    bpy.context.scene.collection.objects.link(fob)
    # fill from side so terrain isn't blown out
    side = target.normalized().cross(Vector((0, 0, 1)))
    if side.length < 1e-6:
        side = Vector((0, 1, 0))
    side.normalize()
    fob.location = target.normalized() * (RADIUS * 2.4) + side * 350.0
    fob.rotation_euler = (target - fob.location).normalized().to_track_quat("-Z", "Y").to_euler()
    return ob


def restore_scene_lights():
    for ob in bpy.data.objects:
        if ob.type != "LIGHT":
            continue
        prev = ob.get("_sew_prev_energy")
        if prev is not None and ob.data is not None:
            ob.data.energy = float(prev)
            del ob["_sew_prev_energy"]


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
    print("OPEN_BLEND", BLEND, flush=True)
    bpy.ops.wm.open_mainfile(filepath=str(BLEND))

    land = find_land()
    hide_old_rivers()
    hide_cloud_objects()

    # remove previous review rivers
    for nm in ("River_Sphere_Long", "River_Sphere_V5", "River_Sphere_V5_Sea"):
        old = bpy.data.objects.get(nm)
        if old is not None:
            bpy.data.objects.remove(old, do_unlink=True)

    sea_level = discover_sea_level()

    # River A: mountain → continent center → far ocean (v5 curves)
    # River B (fig.2 schematic): second corridor into another ocean azimuth
    m_ll = discover_mountain_latlon()
    m_dir = latlon_to_dir(*m_ll)
    c_ll = discover_continent_center(m_dir)
    o_pref = discover_far_ocean_prefer(m_dir)

    normalize_reef_props(3.5)

    amp_env = os.environ.get("SEW_RIVER_LAT_AMP", "").strip()
    best_amp = float(amp_env) if amp_env else None
    w0, w1 = 12.0, 20.0
    depth_m = 8.0  # between prior translucent (~7) and opaque (~9.5)

    doc = v5sph.generate_v5_sphere_river(
        m_ll, c_ll, o_pref, lateral_amp_m=best_amp, width_m=(w0, w1)
    )
    best_amp = float(doc["lateral_amp_m"])
    path = doc["path_latlon"]
    o_d = latlon_to_dir(*doc["ocean_mouth"])

    # Second river into sea (fig.2 direction only — still v5 curves)
    o2_pref = discover_second_ocean_prefer(m_dir, o_d)
    # mid waypoint ~ halfway mountain→mouth2 so corridor stays on land
    o2_dir = latlon_to_dir(*o2_pref)
    c2 = dir_to_latlon(m_dir.slerp(o2_dir, 0.48).normalized())
    doc2 = v5sph.generate_v5_sphere_river(
        m_ll, c2, o2_pref, lateral_amp_m=best_amp * 0.92, width_m=(11.0, 18.0)
    )
    path2 = doc2["path_latlon"]
    w2_0, w2_1 = doc2["width_m"]
    # rewrite primary json last (River A is the main city corridor)
    doc = v5sph.generate_v5_sphere_river(
        m_ll, c_ll, o_pref, lateral_amp_m=best_amp, width_m=(w0, w1)
    )
    path = doc["path_latlon"]
    # keep both docs for review meta
    (RES / "river_sphere_path_sea.json").write_text(
        json.dumps(doc2, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    # Clip at ocean BEFORE carve/fill — pass lakes, reach sea, then stop
    land_bvh0 = make_bvh(land)
    ocean_ob = find_ocean_water_object()
    water_bvh0 = make_bvh(ocean_ob) if ocean_ob is not None else None
    o_d = latlon_to_dir(*doc["ocean_mouth"])
    o2_d = latlon_to_dir(*doc2["ocean_mouth"])
    path = clip_path_before_ocean(
        path, land_bvh0, water_bvh0, prefer_ocean_dir=o_d, water_ob=ocean_ob,
    )
    path2 = clip_path_before_ocean(
        path2, land_bvh0, water_bvh0, prefer_ocean_dir=o2_d, water_ob=ocean_ob,
    )

    # Carve + sandy banks, then ocean-style water cut from Land (not quad strips)
    carve_river_channel(
        land, path, w0, w1, depth_m=depth_m, shoulder_scale=2.8, step_m=0.85, water_bvh=water_bvh0,
    )
    carve_river_channel(
        land, path2, w2_0, w2_1, depth_m=depth_m * 0.95, shoulder_scale=2.8, step_m=0.85, water_bvh=water_bvh0,
    )
    tint_land_channel(land, path, w0, w1, shore_extra_m=16.0, water_bvh=water_bvh0)
    tint_land_channel(land, path2, w2_0, w2_1, shore_extra_m=16.0, water_bvh=water_bvh0)
    bpy.context.view_layer.update()

    water_mat = find_ocean_water_material()
    create_river_water_from_land(
        "River_Sphere_V5", land, path, water_mat, w0, w1,
        sea_level=sea_level, water_bvh=water_bvh0,
    )
    create_river_water_from_land(
        "River_Sphere_V5_Sea", land, path2, water_mat, w2_0, w2_1,
        sea_level=sea_level, water_bvh=water_bvh0,
    )
    unify_all_water_appearance(water_mat)

    for nm in ("Mark_Mountain", "Mark_CityCenter", "Mark_OceanMouth"):
        old = bpy.data.objects.get(nm)
        if old is not None:
            bpy.data.objects.remove(old, do_unlink=True)

    setup_render()
    sun = find_sun_dir()
    o_d = latlon_to_dir(*doc["ocean_mouth"])
    o2_d = latlon_to_dir(*doc2["ocean_mouth"])
    side = m_dir.cross(o_d)
    if side.length < 1e-6:
        side = Vector((0, 0, 1))
    side.normalize()

    # Review shots: source → mid → mouth(A into ocean) + second river into sea
    shot_specs = [
        ("Cam_RiverSeg01", "river_seg_01_source.png", path, 0.10, side),
        ("Cam_RiverSeg02", "river_seg_02_mid_a.png", path, 0.40, side),
        ("Cam_RiverSeg03", "river_seg_03_mid_b.png", path, 0.72, side),
        ("Cam_RiverSeg04", "river_seg_04_mouth.png", path, 0.92, side),
        ("Cam_RiverSea", "river_seg_05_sea_branch.png", path2, 0.88, m_dir.cross(o2_d).normalized()),
    ]
    meta = {
        "rule": doc["rule"],
        "sea_level": sea_level,
        "lateral_amp_m": best_amp,
        "angular_span_deg": doc["angular_span_deg"],
        "mountain": list(m_ll),
        "continent_center": list(c_ll),
        "ocean_mouth": doc["ocean_mouth"],
        "ocean_mouth_2": doc2["ocean_mouth"],
        "water_material": water_mat.name,
        "width_m": [w0, w1],
        "depth_m": depth_m,
        "rivers": ["River_Sphere_V5", "River_Sphere_V5_Sea"],
        "carved": True,
        "soil_bank": True,
        "shots": [],
    }
    for cam_name, fname, pth, frac, sd in shot_specs:
        if sd.length < 1e-6:
            sd = side
        idx = int(round(frac * (len(pth) - 1)))
        pdir = latlon_to_dir(*pth[idx])
        target = pdir * RADIUS
        force_daylight_on_point(target)
        eye = pdir * (RADIUS * 1.85) + sd * 90.0 + sun * 60.0
        cam = make_cam(cam_name, eye, target, 38.0)
        out = ART / fname
        render_cam(cam, out)
        meta["shots"].append({"cam": cam_name, "file": str(out)})

    # Planet 0° (day) and 180° (night face), dark background — restore scene sun first
    restore_scene_lights()
    force_daylight_on_point(sun * RADIUS, name="PlanetReviewSun")
    cam0 = make_cam("Cam_Planet0", sun * (RADIUS * 3.4), Vector((0, 0, 0)), 35.0)
    out0 = ART / "planet_view_0.png"
    render_cam(cam0, out0)
    meta["shots"].append({"cam": "Cam_Planet0", "file": str(out0)})

    # night/back face: no forced sun on that side
    restore_scene_lights()
    for nm in ("PlanetReviewSun", "PlanetReviewSunFill", "RiverReviewSun", "RiverReviewSunFill"):
        ob = bpy.data.objects.get(nm)
        if ob is not None:
            bpy.data.objects.remove(ob, do_unlink=True)
    cam180 = make_cam("Cam_Planet180", (-sun) * (RADIUS * 3.4), Vector((0, 0, 0)), 35.0)
    out180 = ART / "planet_view_180.png"
    render_cam(cam180, out180)
    meta["shots"].append({"cam": "Cam_Planet180", "file": str(out180)})

    # write anchors for external Mollweide compare
    (RES / "river_sphere_anchors.json").write_text(
        json.dumps({"mountain": m_ll, "center": c_ll, "ocean_prefer": o_pref}, indent=2),
        encoding="utf-8",
    )
    OUT_BLEND.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT_BLEND))
    (ART / "blender_river_review.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print("WROTE_BLEND", OUT_BLEND, flush=True)
    print("DONE_OK carved v5 sphere river", flush=True)


if __name__ == "__main__":
    main()
