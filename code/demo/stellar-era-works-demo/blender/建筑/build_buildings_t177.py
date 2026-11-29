#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""低面数建筑套件（图1 拜占庭 / 图4 盎格鲁-撒克逊 / 图5 罗马伦蒂尼恩）。

一层 = 4m。配色从概念图取样，日夜两套（夜里窗户自发光）。
在 Blender 4.1 后台运行：

  blender --background --python build_buildings_t177.py -- OUT_DIR
"""

from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path

import bpy

FLOOR = 4.0

# sRGB 0-255，来自图1/图5 屋顶与墙面聚类，再略提亮受光面
COL = {
    "wall": (214, 194, 158),
    "wall_warm": (220, 196, 164),
    "roof": (158, 92, 58),
    "roof_dk": (132, 74, 46),
    "stone": (186, 176, 158),
    "stone_dk": (150, 140, 122),
    "pave": (158, 136, 102),
    "sand": (176, 150, 102),
    "wood": (82, 58, 36),
    "thatch": (110, 92, 52),
    "timber": (90, 70, 48),
    "palisade": (110, 104, 86),
    "window_day": (36, 32, 28),
    "window_night": (28, 22, 16),
    "window_emit": (255, 184, 82),
    "door": (72, 48, 32),
    "grass": (102, 122, 58),
    "ground": (150, 138, 100),
}


def argv_out_dir() -> Path:
    argv = sys.argv
    if "--" in argv:
        rest = argv[argv.index("--") + 1 :]
        if rest:
            return Path(rest[0])
    return Path(r"D:\gitcode\stellar-era-works\resource\探索\20261117")


def srgb_to_lin(c):
    def ch(x):
        x = x / 255.0 if x > 1 else x
        return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4

    return (ch(c[0]), ch(c[1]), ch(c[2]), 1.0)


def make_mat(name, color, roughness=0.7, emission=None, e_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = srgb_to_lin(color)
    if "Roughness" in bsdf.inputs:
        bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None:
        lin = srgb_to_lin(emission)
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = lin
            bsdf.inputs["Emission Strength"].default_value = e_strength
        elif "Emission" in bsdf.inputs:
            bsdf.inputs["Emission"].default_value = lin
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = e_strength
    return mat


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def mesh_object(name, verts, faces, face_mats, materials, location=(0.0, 0.0, 0.0)):
    mesh = bpy.data.meshes.new(name + "_mesh")
    mesh.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    mesh.validate()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    for m in materials:
        obj.data.materials.append(m)
    for i, poly in enumerate(obj.data.polygons):
        poly.use_smooth = False
        if i < len(face_mats):
            poly.material_index = face_mats[i]
    bpy.context.collection.objects.link(obj)
    obj.location = location
    return obj


class Builder:
    def __init__(self):
        self.verts = []
        self.faces = []
        self.fmats = []

    def quad(self, v4, mi):
        i = len(self.verts)
        self.verts.extend(v4)
        self.faces.append((i, i + 1, i + 2, i + 3))
        self.fmats.append(mi)

    def tri(self, v3, mi):
        i = len(self.verts)
        self.verts.extend(v3)
        self.faces.append((i, i + 1, i + 2))
        self.fmats.append(mi)

    def box(self, cx, cy, cz, sx, sy, sz, mi):
        """Axis-aligned box, center (cx,cy,cz), size sx,sy,sz."""
        x0, x1 = cx - sx / 2, cx + sx / 2
        y0, y1 = cy - sy / 2, cy + sy / 2
        z0, z1 = cz - sz / 2, cz + sz / 2
        self.quad([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], mi)  # -Y
        self.quad([(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)], mi)  # +Y
        self.quad([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], mi)  # +X
        self.quad([(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)], mi)  # -X
        self.quad([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], mi)  # top
        self.quad([(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)], mi)  # bottom


def count_tris(obj) -> int:
    mesh = obj.data
    mesh.calc_loop_triangles()
    return len(mesh.loop_triangles)


def build_house(name, sx, sy, floors, roof="hip", overhang=0.28, roof_h=None, night=False, mats=None):
    wall_h = floors * FLOOR
    if roof_h is None:
        roof_h = max(1.8, min(sx, sy) * 0.40)
    b = Builder()
    hx, hy = sx / 2.0, sy / 2.0
    # walls
    b.quad([(hx, hy, 0), (-hx, hy, 0), (-hx, hy, wall_h), (hx, hy, wall_h)], 0)
    b.quad([(-hx, -hy, 0), (hx, -hy, 0), (hx, -hy, wall_h), (-hx, -hy, wall_h)], 0)
    b.quad([(hx, -hy, 0), (hx, hy, 0), (hx, hy, wall_h), (hx, -hy, wall_h)], 0)
    b.quad([(-hx, hy, 0), (-hx, -hy, 0), (-hx, -hy, wall_h), (-hx, hy, wall_h)], 0)

    eps = 0.03
    win_w, win_h = 0.85, 1.05
    for fl in range(floors):
        z0 = fl * FLOOR + 1.15
        z1 = z0 + win_h
        nwin = 2 if sx >= 7.0 else 1
        xs = [0.0] if nwin == 1 else [-sx * 0.22, sx * 0.22]
        yf, yb = hy + eps, -hy - eps
        for cx in xs:
            b.quad([(cx + win_w / 2, yf, z0), (cx - win_w / 2, yf, z0), (cx - win_w / 2, yf, z1), (cx + win_w / 2, yf, z1)], 2)
            b.quad([(cx - win_w / 2, yb, z0), (cx + win_w / 2, yb, z0), (cx + win_w / 2, yb, z1), (cx - win_w / 2, yb, z1)], 2)
        if sy >= 6.0:
            xr, xl = hx + eps, -hx - eps
            b.quad([(xr, -win_w / 2, z0), (xr, win_w / 2, z0), (xr, win_w / 2, z1), (xr, -win_w / 2, z1)], 2)
            b.quad([(xl, win_w / 2, z0), (xl, -win_w / 2, z0), (xl, -win_w / 2, z1), (xl, win_w / 2, z1)], 2)

    # door on +Y, offset so it doesn't sit on a window
    dw, dh = 1.1, 2.2
    y = hy + eps
    dx = sx * 0.18 if sx >= 7 else 0.0
    b.quad([(dx + dw / 2, y, 0.02), (dx - dw / 2, y, 0.02), (dx - dw / 2, y, dh), (dx + dw / 2, y, dh)], 3)

    ox, oy = hx + overhang, hy + overhang
    z = wall_h
    rh = roof_h
    if roof == "hip":
        ridge_len = max(0.2, abs(sx - sy))
        if sx >= sy:
            r1 = (-ridge_len / 2, 0.0, z + rh)
            r2 = (ridge_len / 2, 0.0, z + rh)
            b.quad([(ox, oy, z), (-ox, oy, z), r1, r2], 1)
            b.quad([(-ox, -oy, z), (ox, -oy, z), r2, r1], 1)
            b.tri([(ox, oy, z), (ox, -oy, z), r2], 1)
            b.tri([(-ox, -oy, z), (-ox, oy, z), r1], 1)
        else:
            r1 = (0.0, -ridge_len / 2, z + rh)
            r2 = (0.0, ridge_len / 2, z + rh)
            b.quad([(ox, -oy, z), (ox, oy, z), r2, r1], 1)
            b.quad([(-ox, oy, z), (-ox, -oy, z), r1, r2], 1)
            b.tri([(ox, oy, z), (-ox, oy, z), r2], 1)
            b.tri([(-ox, -oy, z), (ox, -oy, z), r1], 1)
    else:
        # gable, ridge along longer axis
        if sx >= sy:
            r1 = (-ox, 0.0, z + rh)
            r2 = (ox, 0.0, z + rh)
            b.quad([(ox, oy, z), (-ox, oy, z), r1, r2], 1)
            b.quad([(-ox, -oy, z), (ox, -oy, z), r2, r1], 1)
            b.tri([(hx, hy, z), (hx, -hy, z), (hx, 0.0, z + rh)], 0)
            b.tri([(-hx, -hy, z), (-hx, hy, z), (-hx, 0.0, z + rh)], 0)
        else:
            r1 = (0.0, -oy, z + rh)
            r2 = (0.0, oy, z + rh)
            b.quad([(ox, -oy, z), (ox, oy, z), r2, r1], 1)
            b.quad([(-ox, oy, z), (-ox, -oy, z), r1, r2], 1)
            b.tri([(hx, hy, z), (-hx, hy, z), (0.0, hy, z + rh)], 0)
            b.tri([(-hx, -hy, z), (hx, -hy, z), (0.0, -hy, z + rh)], 0)

    return mesh_object(name, b.verts, b.faces, b.fmats, mats, (0, 0, 0))


def build_stone_wall(name, length=8.0, height=6.0, thick=2.4, merlons=4, mats=None):
    b = Builder()
    body_h = height - 1.0
    b.box(0, 0, body_h / 2, length, thick, body_h, 0)
    # merlons along +X
    gap_ratio = 0.45
    cell = length / merlons
    mw = cell * (1.0 - gap_ratio)
    for i in range(merlons):
        cx = -length / 2 + cell * (i + 0.5)
        b.box(cx, 0, body_h + 0.5, mw, thick * 0.9, 1.0, 0)
    return mesh_object(name, b.verts, b.faces, b.fmats, mats)


def build_hall(name, night=False, mats=None):
    # 稍大的院落大屋，两层，仍用同一套红瓦乳墙
    return build_house(name, sx=14.0, sy=10.0, floors=2, roof="hip", overhang=0.4, roof_h=3.2, night=night, mats=mats)


def build_temple(name, night=False, mats=None):
    b = Builder()
    # podium
    px, py, pz = 14.0, 10.0, 1.5
    b.box(0, 0, pz / 2, px, py, pz, 0)
    # cella
    cx, cy, ch = 8.0, 6.0, 8.0
    b.box(0, -0.4, pz + ch / 2, cx, cy, ch, 1)
    # pronaos columns (box, 6)
    col_h = 8.0
    col_s = 0.55
    ys = 3.6
    xs = [-3.0, -1.0, 1.0, 3.0]
    # front row and a second row of 2 corner-ish? keep 4 in front + 2 side back = 6
    for x in xs:
        b.box(x, 3.3, pz + col_h / 2, col_s, col_s, col_h, 0)
    # lintel
    b.box(0, 3.3, pz + col_h + 0.25, 8.2, 0.8, 0.5, 0)
    # gable roof over cella + porch
    z = pz + ch
    ox, oy, rh = 5.0, 5.2, 2.6
    # shift roof to cover porch
    cy0 = -0.2
    r1 = (-ox, cy0, z + rh)
    r2 = (ox, cy0, z + rh)
    # actually ridge along X
    y_front = 4.0
    y_back = -4.0
    r1 = (-ox, cy0, z + rh)
    r2 = (ox, cy0, z + rh)
    b.quad([(ox, y_front, z), (-ox, y_front, z), r1, r2], 2)
    b.quad([(-ox, y_back, z), (ox, y_back, z), r2, r1], 2)
    b.tri([(ox, y_front, z), (ox, y_back, z), r2], 2)
    b.tri([(-ox, y_back, z), (-ox, y_front, z), r1], 2)
    # pediment triangle on front, wall color
    b.tri([(-4.2, y_front + 0.02, z), (4.2, y_front + 0.02, z), (0.0, y_front + 0.02, z + rh * 0.9)], 1)
    # door
    b.quad([(-0.7, cy / 2 - 0.4 + 0.03, pz), (0.7, cy / 2 - 0.4 + 0.03, pz), (0.7, cy / 2 - 0.4 + 0.03, pz + 3.2), (-0.7, cy / 2 - 0.4 + 0.03, pz + 3.2)], 3)
    return mesh_object(name, b.verts, b.faces, b.fmats, mats)


def build_forum_portico(name, mats=None):
    """一段广场围廊：8m 开间，内侧一排方柱 + 屋顶。"""
    b = Builder()
    length, depth, col_h = 8.0, 3.2, 4.5
    b.box(0, -depth / 2 + 0.15, col_h + 0.2, length, depth, 0.4, 1)  # roof slab
    # back wall
    b.box(0, -depth / 2 + 0.15, col_h / 2, length, 0.3, col_h, 0)
    # 3 columns along front
    for i, x in enumerate((-3.0, 0.0, 3.0)):
        b.box(x, depth / 2 - 0.3, col_h / 2, 0.5, 0.5, col_h, 0)
    return mesh_object(name, b.verts, b.faces, b.fmats, mats)


def build_amphitheater(name, n=16, mats=None):
    b = Builder()
    rx_out, ry_out = 24.0, 20.0
    rx_mid, ry_mid = 18.0, 15.0
    rx_in, ry_in = 12.0, 10.0
    h_wall, h_mid, h_arena = 6.0, 3.5, 0.15

    def ring_pts(rx, ry):
        pts = []
        for i in range(n):
            a = 2 * math.pi * i / n
            pts.append((rx * math.cos(a), ry * math.sin(a)))
        return pts

    o = ring_pts(rx_out, ry_out)
    m = ring_pts(rx_mid, ry_mid)
    inn = ring_pts(rx_in, ry_in)

    # outer wall outer face, inner face, top walk
    for i in range(n):
        j = (i + 1) % n
        b.quad([(o[i][0], o[i][1], 0), (o[j][0], o[j][1], 0), (o[j][0], o[j][1], h_wall), (o[i][0], o[i][1], h_wall)], 0)
        b.quad([(m[j][0], m[j][1], h_mid), (m[i][0], m[i][1], h_mid), (m[i][0], m[i][1], h_wall), (m[j][0], m[j][1], h_wall)], 0)
        b.quad([(o[i][0], o[i][1], h_wall), (o[j][0], o[j][1], h_wall), (m[j][0], m[j][1], h_wall), (m[i][0], m[i][1], h_wall)], 0)
        # upper seats
        b.quad([(m[i][0], m[i][1], h_mid), (m[j][0], m[j][1], h_mid), (inn[j][0], inn[j][1], h_mid), (inn[i][0], inn[i][1], h_mid)], 1)
        b.quad([(inn[j][0], inn[j][1], h_arena), (inn[i][0], inn[i][1], h_arena), (inn[i][0], inn[i][1], h_mid), (inn[j][0], inn[j][1], h_mid)], 1)
    # arena floor
    for i in range(1, n - 1):
        b.tri([(inn[0][0], inn[0][1], h_arena), (inn[i][0], inn[i][1], h_arena), (inn[i + 1][0], inn[i + 1][1], h_arena)], 2)
    return mesh_object(name, b.verts, b.faces, b.fmats, mats)


def build_hut(name, night=False, mats=None):
    # 低于标准层高的早期小屋，墙 3.2m
    sx, sy, wall_h, roof_h = 4.5, 5.5, 3.2, 1.8
    b = Builder()
    hx, hy = sx / 2, sy / 2
    b.quad([(hx, hy, 0), (-hx, hy, 0), (-hx, hy, wall_h), (hx, hy, wall_h)], 0)
    b.quad([(-hx, -hy, 0), (hx, -hy, 0), (hx, -hy, wall_h), (-hx, -hy, wall_h)], 0)
    b.quad([(hx, -hy, 0), (hx, hy, 0), (hx, hy, wall_h), (hx, -hy, wall_h)], 0)
    b.quad([(-hx, hy, 0), (-hx, -hy, 0), (-hx, -hy, wall_h), (-hx, hy, wall_h)], 0)
    eps = 0.03
    # one window + door
    b.quad([(0.5, hy + eps, 1.0), (-0.5, hy + eps, 1.0), (-0.5, hy + eps, 1.9), (0.5, hy + eps, 1.9)], 2)
    b.quad([(0.45, -hy - eps, 0.02), (-0.45, -hy - eps, 0.02), (-0.45, -hy - eps, 2.0), (0.45, -hy - eps, 2.0)], 3)
    # thatch gable along Y (sy longer)
    ox, oy, z = hx + 0.25, hy + 0.25, wall_h
    r1 = (0.0, -oy, z + roof_h)
    r2 = (0.0, oy, z + roof_h)
    b.quad([(ox, -oy, z), (ox, oy, z), r2, r1], 1)
    b.quad([(-ox, oy, z), (-ox, -oy, z), r1, r2], 1)
    b.tri([(hx, hy, z), (-hx, hy, z), (0.0, hy, z + roof_h)], 0)
    b.tri([(-hx, -hy, z), (hx, -hy, z), (0.0, -hy, z + roof_h)], 0)
    return mesh_object(name, b.verts, b.faces, b.fmats, mats)


def build_palisade(name, length=10.0, height=3.8, thick=0.9, mats=None):
    b = Builder()
    # earth bank
    b.box(0, -0.35, 0.7, length, 1.6, 1.4, 0)
    # main wall
    b.box(0, 0, height / 2, length, thick, height, 0)
    # walkway behind
    b.box(0, -0.7, 2.15, length, 1.1, 0.12, 0)
    # simple posts along the outer face, low tris
    npost = 6
    for i in range(npost):
        x = -length / 2 + (i + 0.5) * (length / npost)
        b.box(x, thick / 2 + 0.08, height / 2 + 0.1, 0.22, 0.22, height + 0.2, 0)
    return mesh_object(name, b.verts, b.faces, b.fmats, mats)


def make_ground(name, sx, sy, mats):
    b = Builder()
    b.quad([(-sx / 2, -sy / 2, 0), (sx / 2, -sy / 2, 0), (sx / 2, sy / 2, 0), (-sx / 2, sy / 2, 0)], 0)
    obj = mesh_object(name, b.verts, b.faces, b.fmats, mats, (0, 0, -0.02))
    return obj


def ensure_collection(name):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(col)
    return col


def move_to_collection(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def setup_world_day():
    world = bpy.data.worlds.new("WorldDay")
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    bg.inputs[0].default_value = srgb_to_lin((176, 196, 210))
    bg.inputs[1].default_value = 0.55
    bpy.context.scene.world = world


def setup_world_night():
    world = bpy.data.worlds.get("WorldNight")
    if world is None:
        world = bpy.data.worlds.new("WorldNight")
        world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    if bg is None:
        bg = nt.nodes.new("ShaderNodeBackground")
        out = nt.nodes.get("World Output") or nt.nodes.new("ShaderNodeOutputWorld")
        nt.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs[0].default_value = srgb_to_lin((18, 24, 42))
    bg.inputs[1].default_value = 0.25
    bpy.context.scene.world = world


def add_sun(name, energy, color, rot, angle=0.15):
    light = bpy.data.lights.new(name, type="SUN")
    light.energy = energy
    light.color = color
    light.angle = angle
    obj = bpy.data.objects.new(name, light)
    bpy.context.collection.objects.link(obj)
    obj.rotation_euler = rot
    return obj


def add_camera(name, loc, look_at, lens=35, ortho=False, ortho_scale=80):
    cam = bpy.data.cameras.new(name)
    cam.lens = lens
    if ortho:
        cam.type = "ORTHO"
        cam.ortho_scale = ortho_scale
    obj = bpy.data.objects.new(name, cam)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    direction = (look_at[0] - loc[0], look_at[1] - loc[1], look_at[2] - loc[2])
    obj.rotation_euler = direction_to_euler(direction)
    return obj


def direction_to_euler(d):
    # track -Z, up Y
    import mathutils
    vec = mathutils.Vector(d)
    rot = vec.to_track_quat("-Z", "Y").to_euler()
    return rot


def setup_eevee(scene, resx=1920, resy=1080):
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = resx
    scene.render.resolution_y = resy
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    ee = scene.eevee
    if hasattr(ee, "taa_render_samples"):
        ee.taa_render_samples = 32
    if hasattr(ee, "use_soft_shadows"):
        ee.use_soft_shadows = True
    if hasattr(ee, "shadow_cascade_size"):
        ee.shadow_cascade_size = "2048"
    if hasattr(ee, "use_gtao"):
        ee.use_gtao = True


def hide_set(objs, hide):
    for o in objs:
        o.hide_render = hide
        o.hide_viewport = hide


def export_fbx(filepath, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
        o.hide_viewport = False
        o.hide_render = False
    bpy.ops.export_scene.fbx(
        filepath=str(filepath),
        use_selection=True,
        apply_scale_options="FBX_SCALE_ALL",
        object_types={"MESH"},
        mesh_smooth_type="FACE",
        bake_space_transform=True,
        axis_forward="-Z",
        axis_up="Y",
        add_leaf_bones=False,
    )
    bpy.ops.object.select_all(action="DESELECT")


def inspect_planet(blend_path: Path) -> dict | None:
    if not blend_path.exists():
        return None
    # Can't load another blend without losing the current file; count via a stored
    # value if a sidecar exists, else skip (main() may have pre-inspected).
    sidecar = blend_path.with_suffix(".tris.json")
    if sidecar.exists():
        try:
            return json.loads(sidecar.read_text(encoding="utf-8"))
        except Exception:
            return None
    return None


def main():
    out_dir = argv_out_dir()
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "renders").mkdir(exist_ok=True)
    (out_dir / "fbx").mkdir(exist_ok=True)

    reset_scene()
    setup_eevee(bpy.context.scene)

    mat_wall = make_mat("wall_cream", COL["wall"], 0.72)
    mat_roof = make_mat("roof_terra", COL["roof"], 0.62)
    mat_win_day = make_mat("window_day", COL["window_day"], 0.35)
    mat_win_night = make_mat("window_night", COL["window_night"], 0.35, emission=COL["window_emit"], e_strength=8.0)
    mat_door = make_mat("door_wood", COL["door"], 0.7)
    mat_stone = make_mat("stone", COL["stone"], 0.78)
    mat_stone_dk = make_mat("stone_dk", COL["stone_dk"], 0.78)
    mat_sand = make_mat("sand", COL["sand"], 0.85)
    mat_pave = make_mat("pave", COL["pave"], 0.8)
    mat_timber = make_mat("timber", COL["timber"], 0.75)
    mat_thatch = make_mat("thatch", COL["thatch"], 0.85)
    mat_palisade = make_mat("palisade", COL["palisade"], 0.8)
    mat_grass = make_mat("grass", COL["grass"], 0.9)
    mat_ground = make_mat("ground", COL["ground"], 0.9)

    house_day = [mat_wall, mat_roof, mat_win_day, mat_door]
    house_night = [mat_wall, mat_roof, mat_win_night, mat_door]
    stone_wall_mats = [mat_stone]
    temple_mats_day = [mat_stone, mat_wall, mat_roof, mat_door]
    temple_mats_night = [mat_stone, mat_wall, mat_roof, mat_door]  # temple door only
    # give temple a night window? skip, it's a cella door
    amph_mats = [mat_stone, mat_stone_dk, mat_sand]
    portico_mats = [mat_stone, mat_roof]
    hut_day = [mat_timber, mat_thatch, mat_win_day, mat_door]
    hut_night = [mat_timber, mat_thatch, mat_win_night, mat_door]
    palisade_mats = [mat_palisade]

    specs = [
        ("house_1f", "民居_单层", dict(sx=6.0, sy=8.0, floors=1, roof="hip")),
        ("house_1f_small", "民居_单层小", dict(sx=5.0, sy=6.0, floors=1, roof="hip")),
        ("house_2f", "民居_两层", dict(sx=6.0, sy=8.0, floors=2, roof="hip")),
        ("house_wide", "民居_宽屋", dict(sx=8.0, sy=12.0, floors=1, roof="gable")),
    ]

    col_day = ensure_collection("DayKit")
    col_night = ensure_collection("NightKit")
    col_cluster = ensure_collection("DayCluster")
    col_cluster_n = ensure_collection("NightCluster")
    col_ground = ensure_collection("Ground")

    kit_day = []
    kit_night = []
    stats_models = []

    # catalog spacing
    x = 0.0
    catalog = []

    def place(obj, x, y, col, bucket):
        obj.location = (x, y, 0.0)
        move_to_collection(obj, col)
        bucket.append(obj)
        return obj

    for key, label, kw in specs:
        od = build_house(f"{key}_day", night=False, mats=house_day, **kw)
        on = build_house(f"{key}_night", night=True, mats=house_night, **kw)
        catalog.append((key, label, od, on, 10.0 if kw["sx"] < 9 else 14.0))

    hall_d = build_hall("citadel_hall_day", night=False, mats=house_day)
    hall_n = build_hall("citadel_hall_night", night=True, mats=house_night)
    catalog.append(("citadel_hall", "卫城大屋", hall_d, hall_n, 18.0))

    wall_d = build_stone_wall("citadel_wall_8m", mats=stone_wall_mats)
    wall_n = build_stone_wall("citadel_wall_8m_night", mats=stone_wall_mats)
    catalog.append(("citadel_wall_8m", "石城墙_8m段", wall_d, wall_n, 12.0))

    tmp_d = build_temple("forum_temple_day", night=False, mats=temple_mats_day)
    tmp_n = build_temple("forum_temple_night", night=True, mats=temple_mats_night)
    catalog.append(("forum_temple", "广场神庙", tmp_d, tmp_n, 20.0))

    por_d = build_forum_portico("forum_portico_8m", mats=portico_mats)
    por_n = build_forum_portico("forum_portico_8m_night", mats=portico_mats)
    catalog.append(("forum_portico_8m", "广场围廊_8m段", por_d, por_n, 12.0))

    amph_d = build_amphitheater("amphitheater", mats=amph_mats)
    amph_n = build_amphitheater("amphitheater_night", mats=amph_mats)
    catalog.append(("amphitheater", "圆形竞技场", amph_d, amph_n, 56.0))

    hut_d = build_hut("anglo_hut_day", night=False, mats=hut_day)
    hut_n = build_hut("anglo_hut_night", night=True, mats=hut_night)
    catalog.append(("anglo_hut", "盎格鲁小屋", hut_d, hut_n, 10.0))

    pal_d = build_palisade("anglo_palisade_10m", mats=palisade_mats)
    pal_n = build_palisade("anglo_palisade_10m_night", mats=palisade_mats)
    catalog.append(("anglo_palisade_10m", "盎格鲁围墙_10m段", pal_d, pal_n, 14.0))

    # compact catalog grid so the camera can see every type
    # row 0: houses + hall + wall + hut
    # row 1: portico, temple, palisade; amphitheater to the right with a real gap
    catalog_pos = {
        "house_1f": (0.0, 0.0),
        "house_1f_small": (12.0, 0.0),
        "house_2f": (24.0, 0.0),
        "house_wide": (38.0, 0.0),
        "citadel_hall": (56.0, 0.0),
        "citadel_wall_8m": (72.0, 0.0),
        "anglo_hut": (84.0, 0.0),
        "forum_portico_8m": (0.0, 22.0),
        "forum_temple": (18.0, 22.0),
        "anglo_palisade_10m": (38.0, 22.0),
        "amphitheater": (90.0, 16.0),
    }
    for key, label, od, on, span in catalog:
        cx, cy = catalog_pos[key]
        place(od, cx, cy, col_day, kit_day)
        place(on, cx, cy, col_night, kit_night)
        tris = count_tris(od)
        stats_models.append({
            "name": key,
            "label": label,
            "triangles": tris,
            "size_m": None,
        })

    # packed street cluster (fig1/fig5 language)
    cluster_plan = [
        ("house_1f", 0.0, 48.0, 0.1),
        ("house_2f", 8.2, 47.4, -0.2),
        ("house_1f_small", 15.6, 48.6, 0.3),
        ("house_wide", 2.0, 58.5, 1.2),
        ("house_1f", 12.5, 59.8, -0.4),
        ("house_2f", -8.0, 49.0, 0.5),
        ("house_1f_small", -14.5, 47.8, -0.15),
        ("house_1f", -9.0, 58.0, 0.2),
        ("house_2f", 20.0, 57.0, 0.0),
        ("citadel_hall", -22.0, 58.0, 0.4),
    ]
    lookup_day = {}
    lookup_night = {}
    for key, label, od, on, span in catalog:
        lookup_day[key] = od
        lookup_night[key] = on

    cluster_day, cluster_night = [], []
    for key, cx, cy, rot_z in cluster_plan:
        src_d = lookup_day[key]
        src_n = lookup_night[key]
        d = src_d.copy()
        d.data = src_d.data
        d.name = f"cluster_{key}_{len(cluster_day)}_day"
        n = src_n.copy()
        n.data = src_n.data
        n.name = f"cluster_{key}_{len(cluster_night)}_night"
        bpy.context.collection.objects.link(d)
        bpy.context.collection.objects.link(n)
        d.location = (cx, cy, 0)
        n.location = (cx, cy, 0)
        d.rotation_euler[2] = rot_z
        n.rotation_euler[2] = rot_z
        move_to_collection(d, col_cluster)
        move_to_collection(n, col_cluster_n)
        cluster_day.append(d)
        cluster_night.append(n)

    # Anglo group: three huts inside a short U-shaped palisade
    hut_pos = [(70.0, 54.0, 0.3), (76.5, 56.5, -0.8), (68.5, 60.0, 1.1)]
    for i, (hx, hy, rz) in enumerate(hut_pos):
        d = lookup_day["anglo_hut"].copy()
        d.data = lookup_day["anglo_hut"].data
        d.name = f"cluster_hut_{i}_day"
        n = lookup_night["anglo_hut"].copy()
        n.data = lookup_night["anglo_hut"].data
        n.name = f"cluster_hut_{i}_night"
        bpy.context.collection.objects.link(d)
        bpy.context.collection.objects.link(n)
        d.location = (hx, hy, 0)
        n.location = (hx, hy, 0)
        d.rotation_euler[2] = rz
        n.rotation_euler[2] = rz
        move_to_collection(d, col_cluster)
        move_to_collection(n, col_cluster_n)
        cluster_day.append(d)
        cluster_night.append(n)
    pal_layout = (
        (70.0, 48.5, 0.0),
        (80.5, 54.0, 1.2),
        (63.0, 57.5, -1.05),
    )
    for i, (px, py, rz) in enumerate(pal_layout):
        d = lookup_day["anglo_palisade_10m"].copy()
        d.data = lookup_day["anglo_palisade_10m"].data
        d.name = f"cluster_pal_{i}_day"
        bpy.context.collection.objects.link(d)
        d.location = (px, py, 0)
        d.rotation_euler[2] = rz
        move_to_collection(d, col_cluster)
        cluster_day.append(d)
        n = lookup_night["anglo_palisade_10m"].copy()
        n.data = lookup_night["anglo_palisade_10m"].data
        n.name = f"cluster_pal_{i}_night"
        bpy.context.collection.objects.link(n)
        n.location = (px, py, 0)
        n.rotation_euler[2] = rz
        move_to_collection(n, col_cluster_n)
        cluster_night.append(n)

    # temple + portico courtyard west of amphitheater, with a gap
    ens = [
        ("forum_temple", 118.0, 58.0, 0.0),
        ("forum_portico_8m", 110.0, 66.5, 0.0),
        ("forum_portico_8m", 118.0, 66.5, 0.0),
        ("forum_portico_8m", 126.0, 66.5, 0.0),
        ("amphitheater", 160.0, 58.0, 0.0),
    ]
    for key, cx, cy, rz in ens:
        d = lookup_day[key].copy()
        d.data = lookup_day[key].data
        d.name = f"ens_{key}_{len(cluster_day)}_day"
        n = lookup_night[key].copy()
        n.data = lookup_night[key].data
        n.name = f"ens_{key}_{len(cluster_night)}_night"
        bpy.context.collection.objects.link(d)
        bpy.context.collection.objects.link(n)
        d.location = (cx, cy, 0)
        n.location = (cx, cy, 0)
        d.rotation_euler[2] = rz
        n.rotation_euler[2] = rz
        move_to_collection(d, col_cluster)
        move_to_collection(n, col_cluster_n)
        cluster_day.append(d)
        cluster_night.append(n)

    g1 = make_ground("ground_catalog", 200, 90, [mat_ground])
    g1.location = (45, 8, -0.02)
    move_to_collection(g1, col_ground)
    g2 = make_ground("ground_cluster", 80, 40, [mat_grass])
    g2.location = (2, 54, -0.02)
    move_to_collection(g2, col_ground)
    g3 = make_ground("ground_roman", 110, 50, [mat_grass])
    g3.location = (140, 58, -0.02)
    move_to_collection(g3, col_ground)
    g4 = make_ground("ground_anglo", 40, 30, [mat_grass])
    g4.location = (72, 56, -0.02)
    move_to_collection(g4, col_ground)
    grounds = [g1, g2, g3, g4]

    sun_day = add_sun("SunDay", energy=4.5, color=(1.0, 0.95, 0.88), rot=(math.radians(50), 0, math.radians(40)), angle=0.18)
    sun_night = add_sun("MoonNight", energy=0.35, color=(0.65, 0.75, 1.0), rot=(math.radians(40), 0, math.radians(-20)), angle=0.25)

    # cameras: high oblique like the concept art
    cam_cat = add_camera("CamCatalog", loc=(42, -70, 48), look_at=(42, 8, 2), lens=28)
    cam_cluster = add_camera("CamCluster", loc=(20, 20, 38), look_at=(6, 54, 2), lens=35)
    cam_roman = add_camera("CamRoman", loc=(138, 8, 48), look_at=(140, 58, 3), lens=28)
    cam_anglo = add_camera("CamAnglo", loc=(72, 32, 24), look_at=(72, 55, 1.5), lens=32)

    # write mesh stats (unique kit only)
    planet_info = None
    sidecar = Path(r"D:\gitcode\stellar-era-works\resource\探索\m0_little_planet_r1000.tris.json")
    if sidecar.exists():
        try:
            planet_info = json.loads(sidecar.read_text(encoding="utf-8"))
        except Exception:
            planet_info = None

    stats = {
        "unit": "meters",
        "floor_m": FLOOR,
        "note": "一层=4m；配色取自概念图1/5；夜里窗户为Emission而非真灯",
        "models": stats_models,
    }
    if planet_info:
        stats["planet"] = planet_info
    stats_path = out_dir / "mesh_stats.json"
    stats_path.write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")

    # Save blend before renders
    blend_path = out_dir / "buildings_kit_t177.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))

    # export fbx
    export_fbx(out_dir / "fbx" / "buildings_kit_t177_day.fbx", kit_day)
    export_fbx(out_dir / "fbx" / "buildings_kit_t177_night.fbx", kit_night)

    scene = bpy.context.scene

    def render(path, camera, show, hide, world_fn, sun_on, moon_on, grounds_show):
        world_fn()
        sun_day.hide_render = not sun_on
        sun_day.hide_viewport = not sun_on
        sun_night.hide_render = not moon_on
        sun_night.hide_viewport = not moon_on
        hide_set(hide, True)
        hide_set(show, False)
        hide_set(grounds, True)
        hide_set(grounds_show, False)
        scene.camera = camera
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)

    all_night = kit_night + cluster_night
    all_day = kit_day + cluster_day

    renders = out_dir / "renders"
    render(renders / "catalog_day.png", cam_cat, kit_day, all_night + cluster_day + cluster_night, setup_world_day, True, False, [g1])
    render(renders / "catalog_night.png", cam_cat, kit_night, all_day + cluster_day + cluster_night, setup_world_night, False, True, [g1])
    render(renders / "cluster_day.png", cam_cluster, cluster_day, kit_day + all_night, setup_world_day, True, False, [g2])
    render(renders / "cluster_night.png", cam_cluster, cluster_night, kit_night + all_day, setup_world_night, False, True, [g2])
    render(renders / "roman_ensemble_day.png", cam_roman, cluster_day, kit_day + all_night, setup_world_day, True, False, [g3])
    render(renders / "anglo_day.png", cam_anglo, cluster_day, kit_day + all_night, setup_world_day, True, False, [g4])

    bpy.ops.wm.save_mainfile()
    print("DONE", blend_path)
    print("STATS", stats_path)
    for m in stats_models:
        print(f"  {m['label']}: {m['triangles']} tris")


if __name__ == "__main__":
    main()
