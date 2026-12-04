#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""时代建筑套件 t181：中世纪 / 工业时代 / 现代 / 赛博朋克。

一层 = 4m。极简形体 + 时代特征细节（木构梁架、老虎窗、烟囱、霓虹等）。
日夜两套，夜里窗户/霓虹用自发光，不用真灯。

  blender --background --python build_era_buildings_t181.py -- [era]

era 可省略（做全部），或为：中世纪 工业时代 现代 赛博朋克
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import bpy
import mathutils

FLOOR = 4.0
ROOT = Path(r"D:\gitcode\stellar-era-works")
OUT_BASE = ROOT / "resource" / "探索" / "20261117"
SCRIPT_DIR = Path(__file__).resolve().parent

COL = {
    # medieval
    "plaster": (208, 186, 152),
    "timber": (74, 48, 32),
    "stone": (158, 150, 138),
    "stone_dk": (128, 120, 108),
    "roof_orange": (196, 84, 40),
    "roof_brown": (118, 62, 40),
    "roof_red": (150, 46, 36),
    "roof_blue": (62, 78, 104),
    "roof_green": (74, 98, 58),
    "roof_slate": (70, 76, 86),
    "thatch": (168, 132, 64),
    "thatch_dk": (128, 100, 48),
    "door": (64, 40, 28),
    "brick": (148, 78, 60),
    "wheat": (196, 160, 62),
    "grass": (102, 128, 62),
    # industrial
    "ind_brick": (164, 92, 72),
    "ind_plaster": (220, 208, 188),
    "ind_roof": (150, 60, 48),
    "ind_teal": (46, 128, 120),
    "ind_steel": (92, 90, 88),
    "ind_truss": (168, 46, 40),
    "ind_concrete": (174, 168, 156),
    "ind_tank": (206, 202, 194),
    "ind_rust": (140, 78, 50),
    "ind_frame": (232, 226, 214),
    "ind_iron": (56, 54, 52),
    "ind_glass": (120, 150, 160),
    # modern
    "mod_glass": (70, 110, 140),
    "mod_glass_dk": (36, 48, 62),
    "mod_concrete": (150, 150, 148),
    "mod_white": (186, 188, 190),
    "mod_clad": (118, 128, 136),
    "mod_green": (68, 122, 70),
    "mod_eco": (132, 148, 132),
    "mod_eco_wall": (118, 140, 118),
    "mod_solar": (32, 42, 62),
    "mod_pavement": (120, 122, 124),
    "mod_frame": (40, 44, 48),
    # cyberpunk
    "cy_metal": (38, 42, 50),
    "cy_metal_dk": (22, 24, 30),
    "cy_metal_lt": (64, 70, 80),
    "cy_concrete": (86, 82, 76),
    "cy_neon_c": (40, 220, 255),
    "cy_neon_m": (255, 40, 180),
    "cy_neon_y": (255, 220, 40),
    "cy_neon_w": (230, 240, 255),
    "cy_bill_p": (180, 40, 200),
    "cy_bill_b": (30, 80, 200),
    "cy_logo": (240, 250, 255),
    # windows
    "win_day": (44, 40, 36),
    "win_day_cool": (48, 58, 70),
    "win_night_warm": (255, 188, 90),
    "win_night_off": (22, 20, 18),
    "win_night_cool": (230, 230, 200),
    "win_night_cy": (140, 220, 255),
    "ground_dirt": (150, 138, 100),
    "ground_ind": (128, 122, 112),
    "ground_mod": (110, 112, 116),
    "ground_cy": (48, 50, 56),
}


def argv_eras():
    argv = sys.argv
    rest = argv[argv.index("--") + 1 :] if "--" in argv else []
    all_eras = ["中世纪", "工业时代", "现代", "赛博朋克"]
    if not rest:
        return all_eras
    return [e for e in rest if e in all_eras] or all_eras


def srgb_to_lin(c):
    def ch(x):
        x = x / 255.0 if x > 1 else x
        return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    if len(c) == 3:
        return (ch(c[0]), ch(c[1]), ch(c[2]), 1.0)
    return (ch(c[0]), ch(c[1]), ch(c[2]), c[3] if c[3] <= 1 else c[3] / 255.0)


def make_mat(name, color, roughness=0.72, emission=None, e_strength=0.0, metallic=0.0, unique=True):
    if unique:
        # always new, day/night isolation
        mat = bpy.data.materials.new(name)
    else:
        mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = srgb_to_lin(color)
    if "Roughness" in bsdf.inputs:
        bsdf.inputs["Roughness"].default_value = roughness
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = metallic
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


def win_mat(name, night, style="warm"):
    if not night:
        col = COL["win_day_cool"] if style in ("cool", "cy") else COL["win_day"]
        return make_mat(name, col, roughness=0.25)
    if style == "cool":
        return make_mat(name, COL["win_night_cool"], roughness=0.3,
                        emission=COL["win_night_cool"], e_strength=2.4)
    if style == "cy":
        return make_mat(name, COL["win_night_cy"], roughness=0.3,
                        emission=(120, 200, 230), e_strength=2.2)
    return make_mat(name, COL["win_night_warm"], roughness=0.35,
                    emission=COL["win_night_warm"], e_strength=5.5)


def win_off_mat(name):
    return make_mat(name, COL["win_night_off"], roughness=0.4)


def neon_mat(name, color, strength):
    return make_mat(name, color, roughness=0.35, emission=color, e_strength=strength)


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

    def ngon(self, vs, mi):
        i = len(self.verts)
        self.verts.extend(vs)
        self.faces.append(tuple(range(i, i + len(vs))))
        self.fmats.append(mi)

    def box(self, cx, cy, cz, sx, sy, sz, mi):
        x0, x1 = cx - sx / 2, cx + sx / 2
        y0, y1 = cy - sy / 2, cy + sy / 2
        z0, z1 = cz - sz / 2, cz + sz / 2
        self.quad([(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)], mi)
        self.quad([(x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1)], mi)
        self.quad([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], mi)
        self.quad([(x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1)], mi)
        self.quad([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)], mi)
        self.quad([(x0, y1, z0), (x1, y1, z0), (x1, y0, z0), (x0, y0, z0)], mi)

    def beam(self, p0, p1, width, depth, mi, up=(0, 0, 1)):
        a = mathutils.Vector(p0)
        b = mathutils.Vector(p1)
        direc = b - a
        length = direc.length
        if length < 1e-6:
            return
        direc.normalize()
        upv = mathutils.Vector(up)
        if abs(direc.dot(upv)) > 0.95:
            upv = mathutils.Vector((1, 0, 0) if abs(direc.x) < 0.9 else (0, 1, 0))
        side = direc.cross(upv).normalized()
        nrm = direc.cross(side).normalized()
        hw, hd = width / 2, depth / 2
        corners_a = [
            a - side * hw - nrm * hd,
            a + side * hw - nrm * hd,
            a + side * hw + nrm * hd,
            a - side * hw + nrm * hd,
        ]
        corners_b = [
            b - side * hw - nrm * hd,
            b + side * hw - nrm * hd,
            b + side * hw + nrm * hd,
            b - side * hw + nrm * hd,
        ]
        self.quad([corners_a[0], corners_a[1], corners_a[2], corners_a[3]], mi)
        self.quad([corners_b[1], corners_b[0], corners_b[3], corners_b[2]], mi)
        self.quad([corners_a[1], corners_b[1], corners_b[2], corners_a[2]], mi)
        self.quad([corners_b[0], corners_a[0], corners_a[3], corners_b[3]], mi)
        self.quad([corners_a[3], corners_a[2], corners_b[2], corners_b[3]], mi)
        self.quad([corners_a[0], corners_b[0], corners_b[1], corners_a[1]], mi)

    def lathe(self, cx, cy, rings, segs, mi, cap_bottom=True, cap_top=True):
        # rings: list of (radius, z)
        pts = []
        for r, z in rings:
            ring = []
            for i in range(segs):
                a = 2 * math.pi * i / segs
                ring.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
            pts.append(ring)
        for k in range(len(pts) - 1):
            for i in range(segs):
                j = (i + 1) % segs
                self.quad([pts[k][i], pts[k][j], pts[k + 1][j], pts[k + 1][i]], mi)
        if cap_bottom and rings[0][0] > 1e-4:
            self.ngon(list(reversed(pts[0])), mi)
        if cap_top and rings[-1][0] > 1e-4:
            self.ngon(pts[-1], mi)
        elif cap_top and rings[-1][0] <= 1e-4:
            # already a point? if r=0 the ring is degenerate; use tris to tip
            pass

    def cone(self, cx, cy, z0, r, h, segs, mi, overhang=0.0):
        tip = (cx, cy, z0 + h)
        base = []
        rr = r + overhang
        for i in range(segs):
            a = 2 * math.pi * i / segs
            base.append((cx + rr * math.cos(a), cy + rr * math.sin(a), z0))
        for i in range(segs):
            j = (i + 1) % segs
            self.tri([base[i], base[j], tip], mi)
        self.ngon(list(reversed(base)), mi)

    def to_obj(self, name, mats, location=(0, 0, 0)):
        return mesh_object(name, self.verts, self.faces, self.fmats, mats, location)


def count_tris(obj) -> int:
    mesh = obj.data
    mesh.calc_loop_triangles()
    return len(mesh.loop_triangles)


def linspace(a, b, n):
    if n == 1:
        return [(a + b) / 2]
    return [a + (b - a) * i / (n - 1) for i in range(n)]


def lit_hash(i, j, seed=0):
    return ((i * 17 + j * 13 + seed * 7) % 10) not in (0, 2, 3, 6, 8)


# ---------------------------------------------------------------------------
# Timber / medieval
# ---------------------------------------------------------------------------

def add_window(b, cx, cy, cz, sx, sy, sz, axis, win_mi, frame_mi, frame=0.08, outset=0.04):
    """Window glass + frame on an axis-aligned wall. axis='y' means wall is constant y, sy is depth."""
    if axis == "y":
        # glass
        b.box(cx, cy, cz, sx, sy, sz, win_mi)
        # frame as slightly larger/deeper timber around
        fw = sx + frame * 2
        fh = sz + frame * 2
        fd = sy * 0.7
        # four sides
        b.box(cx, cy, cz + sz / 2 + frame / 2, fw, fd, frame, frame_mi)  # top
        b.box(cx, cy, cz - sz / 2 - frame / 2, fw, fd, frame, frame_mi)  # bot
        b.box(cx - sx / 2 - frame / 2, cy, cz, frame, fd, sz, frame_mi)
        b.box(cx + sx / 2 + frame / 2, cy, cz, frame, fd, sz, frame_mi)
        # mullion
        if sx > 0.8:
            b.box(cx, cy, cz, frame * 0.7, fd, sz, frame_mi)
        if sz > 1.2:
            b.box(cx, cy, cz, sx, fd, frame * 0.7, frame_mi)
    else:
        b.box(cx, cy, cz, sx, sy, sz, win_mi)
        fw = sy + frame * 2
        fh = sz + frame * 2
        fd = sx * 0.7
        b.box(cx, cy, cz + sz / 2 + frame / 2, fd, fw, frame, frame_mi)
        b.box(cx, cy, cz - sz / 2 - frame / 2, fd, fw, frame, frame_mi)
        b.box(cx, cy - sy / 2 - frame / 2, cz, fd, frame, sz, frame_mi)
        b.box(cx, cy + sy / 2 + frame / 2, cz, fd, frame, sz, frame_mi)
        if sy > 0.8:
            b.box(cx, cy, cz, fd, frame * 0.7, sz, frame_mi)
        if sz > 1.2:
            b.box(cx, cy, cz, fd, sy, frame * 0.7, frame_mi)


def add_timber_ywall(b, y, x0, x1, z0, z1, floors, mi, outward=1, braces=True, n_posts=None):
    bw, bd = 0.18, 0.11
    yc = y + outward * (bd / 2)
    width = x1 - x0
    if n_posts is None:
        n_posts = max(3, int(round(width / 2.15)) + 1)
    xs = linspace(x0, x1, n_posts)
    fh = (z1 - z0) / floors
    # verticals
    for x in xs:
        b.box(x, yc, (z0 + z1) / 2, bw, bd, z1 - z0 + 0.04, mi)
    # horizontals at floors + mid-rails
    zs = [z0 + i * fh for i in range(floors + 1)]
    for z in zs:
        b.box((x0 + x1) / 2, yc, z, width + 0.02, bd, bw, mi)
    for fl in range(floors):
        b.box((x0 + x1) / 2, yc, z0 + (fl + 0.5) * fh, width + 0.02, bd, bw * 0.85, mi)
    if braces:
        for i in range(len(xs) - 1):
            for fl in range(floors):
                xa, xb = xs[i] + bw * 0.6, xs[i + 1] - bw * 0.6
                za = z0 + fl * fh + bw * 0.6
                zb = z0 + (fl + 1) * fh - bw * 0.6
                # mid rail splits into two triangles; one diagonal in lower, opposite in upper
                zm = z0 + (fl + 0.5) * fh
                if (i + fl) % 2 == 0:
                    b.beam((xa, yc, za), (xb, yc, zm - bw * 0.4), bw * 0.7, bd * 0.8, mi)
                    b.beam((xb, yc, zm + bw * 0.4), (xa, yc, zb), bw * 0.7, bd * 0.8, mi)
                else:
                    b.beam((xb, yc, za), (xa, yc, zm - bw * 0.4), bw * 0.7, bd * 0.8, mi)
                    b.beam((xa, yc, zm + bw * 0.4), (xb, yc, zb), bw * 0.7, bd * 0.8, mi)


def add_timber_xwall(b, x, y0, y1, z0, z1, floors, mi, outward=1, braces=True, n_posts=None):
    bw, bd = 0.18, 0.11
    xc = x + outward * (bd / 2)
    width = y1 - y0
    if n_posts is None:
        n_posts = max(3, int(round(width / 2.15)) + 1)
    ys = linspace(y0, y1, n_posts)
    fh = (z1 - z0) / floors
    for y in ys:
        b.box(xc, y, (z0 + z1) / 2, bd, bw, z1 - z0 + 0.04, mi)
    zs = [z0 + i * fh for i in range(floors + 1)]
    for z in zs:
        b.box(xc, (y0 + y1) / 2, z, bd, width + 0.02, bw, mi)
    for fl in range(floors):
        b.box(xc, (y0 + y1) / 2, z0 + (fl + 0.5) * fh, bd, width + 0.02, bw * 0.85, mi)
    if braces:
        for i in range(len(ys) - 1):
            for fl in range(floors):
                ya, yb = ys[i] + bw * 0.6, ys[i + 1] - bw * 0.6
                za = z0 + fl * fh + bw * 0.6
                zb = z0 + (fl + 1) * fh - bw * 0.6
                zm = z0 + (fl + 0.5) * fh
                if (i + fl) % 2 == 0:
                    b.beam((xc, ya, za), (xc, yb, zm - bw * 0.4), bw * 0.7, bd * 0.8, mi)
                    b.beam((xc, yb, zm + bw * 0.4), (xc, ya, zb), bw * 0.7, bd * 0.8, mi)
                else:
                    b.beam((xc, yb, za), (xc, ya, zm - bw * 0.4), bw * 0.7, bd * 0.8, mi)
                    b.beam((xc, ya, zm + bw * 0.4), (xc, yb, zb), bw * 0.7, bd * 0.8, mi)


def add_gable_roof(b, hx, hy, z, rh, ox, oy, roof_mi, gable_mi, ridge_along="x"):
    """Steep gable. ridge_along='x' means ridge is parallel to X (ends are on ±X)."""
    if ridge_along == "x":
        r1 = (-hx - ox, 0.0, z + rh)
        r2 = (hx + ox, 0.0, z + rh)
        b.quad([(hx + ox, hy + oy, z), (-hx - ox, hy + oy, z), r1, r2], roof_mi)
        b.quad([(-hx - ox, -hy - oy, z), (hx + ox, -hy - oy, z), r2, r1], roof_mi)
        # gable walls
        b.tri([(hx, hy, z), (hx, -hy, z), (hx, 0.0, z + rh)], gable_mi)
        b.tri([(-hx, -hy, z), (-hx, hy, z), (-hx, 0.0, z + rh)], gable_mi)
        # barge boards
        b.beam((hx + 0.02, hy, z), (hx + 0.02, 0.0, z + rh), 0.1, 0.1, 1)
        b.beam((hx + 0.02, -hy, z), (hx + 0.02, 0.0, z + rh), 0.1, 0.1, 1)
        b.beam((-hx - 0.02, hy, z), (-hx - 0.02, 0.0, z + rh), 0.1, 0.1, 1)
        b.beam((-hx - 0.02, -hy, z), (-hx - 0.02, 0.0, z + rh), 0.1, 0.1, 1)
    else:
        r1 = (0.0, -hy - oy, z + rh)
        r2 = (0.0, hy + oy, z + rh)
        b.quad([(hx + ox, -hy - oy, z), (hx + ox, hy + oy, z), r2, r1], roof_mi)
        b.quad([(-hx - ox, hy + oy, z), (-hx - ox, -hy - oy, z), r1, r2], roof_mi)
        b.tri([(hx, hy, z), (-hx, hy, z), (0.0, hy, z + rh)], gable_mi)
        b.tri([(-hx, -hy, z), (hx, -hy, z), (0.0, -hy, z + rh)], gable_mi)


def add_chimney(b, cx, cy, z_base, h, mi, cap=True):
    b.box(cx, cy, z_base + h / 2, 0.7, 0.85, h, mi)
    if cap:
        b.box(cx, cy, z_base + h + 0.08, 0.9, 1.05, 0.16, mi)
        b.box(cx, cy, z_base + h + 0.28, 0.45, 0.5, 0.28, mi)


def add_dormer_gable(b, cx, side, wall_h, roof_h, hy_eave, win_mi, wall_mi, roof_mi, frame_mi):
    """Small gable dormer on the ±Y roof slope. ridge of main roof along X, ridge at y=0."""
    t = 0.32
    y_root = (hy_eave * (1 - t)) * side
    z_root = wall_h + roof_h * t
    dw, dd, dh = 1.5, 1.35, 1.55
    y_face = y_root + side * dd
    # dormer body
    b.box(cx, (y_root + y_face) / 2, z_root + dh / 2 * 0.55, dw, dd, dh * 0.7, wall_mi)
    # face window
    add_window(b, cx, y_face + side * 0.04, z_root + dh * 0.35, 0.7, 0.08, 0.85, "y", win_mi, frame_mi, frame=0.06)
    # dormer roof
    z_top = z_root + dh
    ox = 0.15
    b.tri([
        (cx - dw / 2 - ox, y_face + side * 0.1, z_root + dh * 0.55),
        (cx + dw / 2 + ox, y_face + side * 0.1, z_root + dh * 0.55),
        (cx, y_face + side * 0.1, z_top),
    ], wall_mi)
    b.quad([
        (cx - dw / 2 - ox, y_face + side * 0.1, z_root + dh * 0.55),
        (cx, y_face + side * 0.1, z_top),
        (cx, y_root - side * 0.1, z_top - 0.15),
        (cx - dw / 2 - ox, y_root, z_root + 0.15),
    ], roof_mi)
    b.quad([
        (cx, y_face + side * 0.1, z_top),
        (cx + dw / 2 + ox, y_face + side * 0.1, z_root + dh * 0.55),
        (cx + dw / 2 + ox, y_root, z_root + 0.15),
        (cx, y_root - side * 0.1, z_top - 0.15),
    ], roof_mi)


def mats_medieval(prefix, roof_key, night):
    thatch = roof_key == "thatch"
    roof_col = COL["thatch"] if thatch else COL[f"roof_{roof_key}"]
    return [
        make_mat(f"{prefix}_plaster", COL["plaster"]),
        make_mat(f"{prefix}_timber", COL["timber"], roughness=0.82),
        make_mat(f"{prefix}_stone", COL["stone"], roughness=0.85),
        make_mat(f"{prefix}_roof", roof_col, roughness=0.7),
        win_mat(f"{prefix}_win", night, "warm"),
        make_mat(f"{prefix}_door", COL["door"], roughness=0.8),
        make_mat(f"{prefix}_brick", COL["brick"], roughness=0.8),
        make_mat(f"{prefix}_stone_dk", COL["stone_dk"], roughness=0.85),
        win_off_mat(f"{prefix}_win_off") if night else win_mat(f"{prefix}_win2", False, "warm"),
        make_mat(f"{prefix}_thatch_dk", COL["thatch_dk"], roughness=0.9),
    ]


def build_timber_house(name, sx, sy, floors, roof_key, night, jetty=0.32, dormers=False, ridge="x"):
    mats = mats_medieval(name, roof_key, night)
    b = Builder()
    plinth = 0.85
    # per-floor sizes with jetty on all sides
    sizes = []
    for fl in range(floors):
        grow = jetty * fl
        sizes.append((sx / 2 + grow, sy / 2 + grow))
    wall_h = floors * FLOOR
    # plinth uses ground floor size
    hx0, hy0 = sizes[0]
    b.box(0, 0, plinth / 2, hx0 * 2 + 0.16, hy0 * 2 + 0.16, plinth, 2)

    for fl in range(floors):
        hx, hy = sizes[fl]
        z0 = fl * FLOOR if fl > 0 else plinth
        z1 = (fl + 1) * FLOOR
        # plaster walls
        b.quad([(hx, hy, z0), (-hx, hy, z0), (-hx, hy, z1), (hx, hy, z1)], 0)
        b.quad([(-hx, -hy, z0), (hx, -hy, z0), (hx, -hy, z1), (-hx, -hy, z1)], 0)
        b.quad([(hx, -hy, z0), (hx, hy, z0), (hx, hy, z1), (hx, -hy, z1)], 0)
        b.quad([(-hx, hy, z0), (-hx, -hy, z0), (-hx, -hy, z1), (-hx, hy, z1)], 0)
        # soffit under jetty
        if fl > 0:
            px, py = sizes[fl - 1]
            # ring of soffits
            b.quad([(-hx, hy, z0), (hx, hy, z0), (px, py, z0), (-px, py, z0)], 1) if hy > py else None
            if hy > py:
                b.quad([(hx, hy, z0), (hx, -hy, z0), (px, -py, z0), (px, py, z0)], 1)
                b.quad([(hx, -hy, z0), (-hx, -hy, z0), (-px, -py, z0), (px, -py, z0)], 1)
                b.quad([(-hx, -hy, z0), (-hx, hy, z0), (-px, py, z0), (-px, -py, z0)], 1)
        # timber
        add_timber_ywall(b, hy, -hx, hx, z0, z1, 1, 1, outward=+1, braces=True)
        add_timber_ywall(b, -hy, -hx, hx, z0, z1, 1, 1, outward=-1, braces=True)
        add_timber_xwall(b, hx, -hy, hy, z0, z1, 1, 1, outward=+1, braces=True)
        add_timber_xwall(b, -hx, -hy, hy, z0, z1, 1, 1, outward=-1, braces=True)
        # windows in panel centers (skip door bay on ground +Y)
        nwx = max(2, int(round((2 * hx) / 2.15)))
        nwy = max(1, int(round((2 * hy) / 2.15)))
        xs = linspace(-hx, hx, nwx + 1)
        ys = linspace(-hy, hy, nwy + 1)
        win_w, win_h = 0.78, 1.15
        zc = z0 + (z1 - z0) * 0.55
        for i in range(nwx):
            cx = (xs[i] + xs[i + 1]) / 2
            # skip center-ish bay on ground for door
            skip = (fl == 0 and abs(cx) < 1.1)
            if not skip:
                miw = 4 if (not night or lit_hash(i, fl, 1)) else 8
                add_window(b, cx, hy + 0.05, zc, win_w, 0.08, win_h, "y", miw, 1, frame=0.07)
            miw = 4 if (not night or lit_hash(i, fl, 2)) else 8
            add_window(b, cx, -hy - 0.05, zc, win_w, 0.08, win_h, "y", miw, 1, frame=0.07)
        for i in range(nwy):
            cy = (ys[i] + ys[i + 1]) / 2
            if abs(cy) < 0.4 and nwy > 1:
                continue
            miw = 4 if (not night or lit_hash(i, fl, 3)) else 8
            add_window(b, hx + 0.05, cy, zc, 0.08, win_w * 0.9, win_h, "x", miw, 1, frame=0.07)
            miw = 4 if (not night or lit_hash(i, fl, 4)) else 8
            add_window(b, -hx - 0.05, cy, zc, 0.08, win_w * 0.9, win_h, "x", miw, 1, frame=0.07)

    # door on +Y ground
    hx, hy = sizes[0]
    dw, dh = 1.15, 2.25
    b.box(0, hy + 0.06, plinth + dh / 2, dw, 0.1, dh, 5)
    # door frame
    b.box(0, hy + 0.07, plinth + dh + 0.08, dw + 0.2, 0.1, 0.16, 1)
    b.box(-dw / 2 - 0.08, hy + 0.07, plinth + dh / 2, 0.16, 0.1, dh, 1)
    b.box(dw / 2 + 0.08, hy + 0.07, plinth + dh / 2, 0.16, 0.1, dh, 1)
    # step
    b.box(0, hy + 0.28, 0.12, dw + 0.3, 0.45, 0.24, 2)

    # roof
    hx, hy = sizes[-1]
    ox, oy = 0.45, 0.45
    rh = max(3.6, min(hx, hy) * 1.15)  # steep, Foundation-like
    add_gable_roof(b, hx, hy, wall_h, rh, ox, oy, 3, 0, ridge_along=ridge)
    # ridge cap
    if ridge == "x":
        b.box(0, 0, wall_h + rh + 0.06, hx * 2 + ox * 2, 0.16, 0.12, 3)
        add_chimney(b, hx * 0.35, 0.2, wall_h + rh * 0.55, rh * 0.55 + 0.8, 6)
    else:
        b.box(0, 0, wall_h + rh + 0.06, 0.16, hy * 2 + oy * 2, 0.12, 3)
        add_chimney(b, 0.2, hy * 0.35, wall_h + rh * 0.55, rh * 0.55 + 0.8, 6)
    if dormers:
        if ridge == "x":
            add_dormer_gable(b, -hx * 0.35, +1, wall_h, rh, hy + oy, 4, 0, 3, 1)
            add_dormer_gable(b, hx * 0.35, +1, wall_h, rh, hy + oy, 4, 0, 3, 1)
        else:
            add_dormer_gable(b, -hx * 0.3, +1, wall_h, rh, hy + oy, 4, 0, 3, 1)
    return b.to_obj(name, mats)


def build_farm_house(name, night):
    mats = mats_medieval(name, "thatch", night)
    b = Builder()
    sx, sy, wall_h = 10.0, 7.0, 4.2
    hx, hy = sx / 2, sy / 2
    # wood walls (use timber color as wall) + stone plinth
    b.box(0, 0, 0.5, sx + 0.2, sy + 0.2, 1.0, 2)
    # plaster/wood body
    b.quad([(hx, hy, 1.0), (-hx, hy, 1.0), (-hx, hy, wall_h), (hx, hy, wall_h)], 1)
    b.quad([(-hx, -hy, 1.0), (hx, -hy, 1.0), (hx, -hy, wall_h), (-hx, -hy, wall_h)], 1)
    b.quad([(hx, -hy, 1.0), (hx, hy, 1.0), (hx, hy, wall_h), (hx, -hy, wall_h)], 1)
    b.quad([(-hx, hy, 1.0), (-hx, -hy, 1.0), (-hx, -hy, wall_h), (-hx, hy, wall_h)], 1)
    # a few posts
    add_timber_ywall(b, hy, -hx, hx, 1.0, wall_h, 1, 1, outward=+1, braces=False, n_posts=4)
    add_timber_ywall(b, -hy, -hx, hx, 1.0, wall_h, 1, 1, outward=-1, braces=False, n_posts=4)
    add_timber_xwall(b, hx, -hy, hy, 1.0, wall_h, 1, 1, outward=+1, braces=False, n_posts=3)
    add_timber_xwall(b, -hx, -hy, hy, 1.0, wall_h, 1, 1, outward=-1, braces=False, n_posts=3)
    # big barn doors
    b.box(-1.3, hy + 0.06, 1.0 + 1.5, 2.2, 0.1, 3.0, 5)
    b.box(1.3, hy + 0.06, 1.0 + 1.5, 2.2, 0.1, 3.0, 5)
    b.box(0, hy + 0.08, 1.0 + 3.05, 0.12, 0.1, 3.0, 1)
    # small windows
    add_window(b, -3.4, hy + 0.05, 2.6, 0.7, 0.08, 0.8, "y", 4, 1, frame=0.06)
    add_window(b, 3.4, hy + 0.05, 2.6, 0.7, 0.08, 0.8, "y", 4, 1, frame=0.06)
    add_window(b, 0, -hy - 0.05, 2.8, 0.9, 0.08, 1.0, "y", 4, 1, frame=0.06)
    # thick thatch gable
    ox, oy, rh = 0.6, 0.7, 4.2
    # underside
    add_gable_roof(b, hx, hy, wall_h, rh, ox, oy, 3, 1, ridge_along="x")
    # thickness: second roof slightly above
    add_gable_roof(b, hx, hy, wall_h + 0.35, rh + 0.15, ox + 0.1, oy + 0.15, 9, 1, ridge_along="x")
    # lean-to shed on -X
    b.box(-hx - 1.6, 0, 1.5, 3.2, 5.0, 3.0, 1)
    b.box(-hx - 1.6, 0, 0.4, 3.4, 5.2, 0.8, 2)
    # shed shed roof (mono)
    z1 = 3.2
    b.quad([
        (-hx + 0.1, 2.6, wall_h - 0.2),
        (-hx + 0.1, -2.6, wall_h - 0.2),
        (-hx - 3.3, -2.6, z1),
        (-hx - 3.3, 2.6, z1),
    ], 3)
    return b.to_obj(name, mats)


def build_round_tower(name, night, radius=3.6, height=16.0, segs=16):
    mats = mats_medieval(name, "slate", night)
    b = Builder()
    # slight batter
    b.lathe(0, 0, [
        (radius + 0.35, 0.0),
        (radius + 0.25, 1.2),
        (radius, 1.2),
        (radius * 0.92, height),
    ], segs, 2, cap_bottom=True, cap_top=True)
    # walkway ring / corbel under roof
    b.lathe(0, 0, [
        (radius * 0.92 + 0.15, height - 0.15),
        (radius * 0.92 + 0.55, height),
        (radius * 0.92 + 0.55, height + 1.0),
        (radius * 0.80, height + 1.0),
    ], segs, 2, cap_bottom=False, cap_top=True)
    # merlons on ring
    for i in range(0, segs, 2):
        a = 2 * math.pi * (i + 0.5) / segs
        r = radius * 0.92 + 0.45
        b.box(r * math.cos(a), r * math.sin(a), height + 1.45, 0.7, 0.45, 0.9, 2)
    # conical roof
    b.cone(0, 0, height + 1.0, radius * 0.92 + 0.7, 5.8, segs, 3, overhang=0.0)
    # finial
    b.box(0, 0, height + 1.0 + 5.8 + 0.5, 0.18, 0.18, 1.0, 1)
    # door
    b.box(0, radius + 0.05, 1.2 + 1.3, 1.3, 0.2, 2.6, 5)
    # slit windows on 3 levels, 4 around
    for lvl, z in enumerate((5.0, 9.0, 13.0)):
        for k in range(4):
            a = 2 * math.pi * k / 4 + (0.2 if lvl % 2 else 0)
            r = radius * (0.96 - 0.02 * lvl) + 0.06
            miw = 4 if (not night or lit_hash(k, lvl, 5)) else 8
            b.box(r * math.cos(a), r * math.sin(a), z, 0.45, 0.45, 1.3, miw)
    return b.to_obj(name, mats)


def build_curtain_wall(name, length=10.0, height=7.0, thick=2.2, merlons=5):
    mats = [
        make_mat(f"{name}_stone", COL["stone"], roughness=0.85),
        make_mat(f"{name}_dk", COL["stone_dk"], roughness=0.85),
    ]
    b = Builder()
    body_h = height - 1.15
    b.box(0, 0, body_h / 2, length, thick, body_h, 0)
    # walkway
    b.box(0, 0, body_h + 0.12, length, thick + 0.3, 0.24, 1)
    # outer merlons
    cell = length / merlons
    mw = cell * 0.52
    for i in range(merlons):
        cx = -length / 2 + cell * (i + 0.5)
        b.box(cx, thick / 2 - 0.15, body_h + 0.7, mw, 0.4, 1.1, 0)
        b.box(cx, -thick / 2 + 0.15, body_h + 0.7, mw, 0.4, 1.1, 0)
    return b.to_obj(name, mats)


def build_field_wall(name, length=8.0, height=1.1, thick=0.55):
    mats = [make_mat(f"{name}_stone", COL["stone_dk"], roughness=0.9)]
    b = Builder()
    b.box(0, 0, height / 2, length, thick, height, 0)
    # uneven coping stones
    n = 5
    for i, x in enumerate(linspace(-length / 2 + 0.6, length / 2 - 0.6, n)):
        b.box(x, 0, height + 0.1, 0.7, thick + 0.08, 0.2 + (i % 3) * 0.05, 0)
    return b.to_obj(name, mats)


def build_church(name, night):
    mats = mats_medieval(name, "slate", night)
    # override plaster -> stone for church
    b = Builder()
    # nave
    nx, ny, nh = 7.0, 12.0, 9.0
    hx, hy = nx / 2, ny / 2
    b.box(0, 0, 0.5, nx + 0.3, ny + 0.3, 1.0, 2)
    b.quad([(hx, hy, 1), (-hx, hy, 1), (-hx, hy, nh), (hx, hy, nh)], 2)
    b.quad([(-hx, -hy, 1), (hx, -hy, 1), (hx, -hy, nh), (-hx, -hy, nh)], 2)
    b.quad([(hx, -hy, 1), (hx, hy, 1), (hx, hy, nh), (hx, -hy, nh)], 2)
    b.quad([(-hx, hy, 1), (-hx, -hy, 1), (-hx, -hy, nh), (-hx, hy, nh)], 2)
    # buttresses
    for y in linspace(-hy + 1.5, hy - 1.5, 4):
        b.box(hx + 0.4, y, nh / 2, 0.8, 0.7, nh, 7)
        b.box(-hx - 0.4, y, nh / 2, 0.8, 0.7, nh, 7)
    # lancet windows
    for y in linspace(-hy + 2.0, hy - 2.0, 4):
        miw = 4 if (not night or lit_hash(int(y), 1, 8)) else 8
        add_window(b, hx + 0.08, y, 5.2, 0.1, 0.7, 2.6, "x", miw, 7, frame=0.08)
        add_window(b, -hx - 0.08, y, 5.2, 0.1, 0.7, 2.6, "x", miw, 7, frame=0.08)
    # west door (+Y)
    b.box(0, hy + 0.08, 2.3, 1.8, 0.2, 3.6, 5)
    # portal arch suggestion (stepped frame)
    b.box(0, hy + 0.12, 4.2, 2.4, 0.16, 0.3, 7)
    b.box(-1.15, hy + 0.12, 2.3, 0.3, 0.16, 3.6, 7)
    b.box(1.15, hy + 0.12, 2.3, 0.3, 0.16, 3.6, 7)
    # rose window
    b.lathe(0, hy + 0.1, [(0.15, 6.6), (1.05, 6.6)], 10, 4, cap_bottom=True, cap_top=True)
    # nave roof steep
    add_gable_roof(b, hx, hy, nh, 5.5, 0.5, 0.5, 3, 2, ridge_along="y")
    # tower at -Y (east/back, keep it at the far end)
    tw, th = 4.4, 16.0
    ty = -hy - tw / 2 + 0.4
    b.box(0, ty, th / 2, tw, tw, th, 2)
    # tower openings
    for z in (8.0, 12.5):
        for sx, sy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            if sy == 1:
                continue
            miw = 4 if (not night or z > 10) else 8
            if sx != 0:
                add_window(b, sx * (tw / 2 + 0.05), ty, z, 0.1, 0.7, 1.6, "x", miw, 7, frame=0.07)
            else:
                add_window(b, 0, ty + sy * (tw / 2 + 0.05), z, 0.7, 0.1, 1.6, "y", miw, 7, frame=0.07)
    # spire
    b.cone(0, ty, th, tw * 0.72, 7.5, 8, 3)
    b.box(0, ty, th + 7.5 + 0.6, 0.16, 0.16, 1.2, 7)
    # chancel lower box already part of nave; add a small apse-like end is skip
    return b.to_obj(name, mats)


def build_wheat(name, sx=8.0, sy=6.0, h=0.7):
    mats = [make_mat(f"{name}_wheat", COL["wheat"], roughness=0.9)]
    b = Builder()
    b.box(0, 0, h / 2, sx, sy, h, 0)
    return b.to_obj(name, mats)


# ---------------------------------------------------------------------------
# Industrial
# ---------------------------------------------------------------------------

def mats_industrial(prefix, night):
    return [
        make_mat(f"{prefix}_brick", COL["ind_brick"], roughness=0.8),
        make_mat(f"{prefix}_plaster", COL["ind_plaster"]),
        make_mat(f"{prefix}_roof", COL["ind_roof"], roughness=0.7),
        make_mat(f"{prefix}_frame", COL["ind_frame"], roughness=0.5),
        win_mat(f"{prefix}_win", night, "warm"),
        make_mat(f"{prefix}_door", COL["door"], roughness=0.8),
        make_mat(f"{prefix}_steel", COL["ind_steel"], roughness=0.45, metallic=0.35),
        make_mat(f"{prefix}_teal", COL["ind_teal"], roughness=0.45),
        make_mat(f"{prefix}_concrete", COL["ind_concrete"], roughness=0.82),
        make_mat(f"{prefix}_truss", COL["ind_truss"], roughness=0.5, metallic=0.25),
        make_mat(f"{prefix}_tank", COL["ind_tank"], roughness=0.4, metallic=0.2),
        make_mat(f"{prefix}_rust", COL["ind_rust"], roughness=0.7),
        make_mat(f"{prefix}_iron", COL["ind_iron"], roughness=0.5, metallic=0.4),
        make_mat(f"{prefix}_glass", COL["ind_glass"], roughness=0.2),
        win_off_mat(f"{prefix}_off") if night else win_mat(f"{prefix}_win2", False, "warm"),
        make_mat(f"{prefix}_chimney", COL["brick"], roughness=0.8),
    ]


def build_brick_townhouse(name, night, floors=3, sx=7.0, sy=9.0):
    mats = mats_industrial(name, night)
    b = Builder()
    hx, hy = sx / 2, sy / 2
    wall_h = floors * FLOOR
    # plaster front, brick sides? Anno has cream plaster with brick around windows or full brick.
    # I'll do cream plaster facade + brick sides/rear + brick quoins.
    b.quad([(hx, hy, 0), (-hx, hy, 0), (-hx, hy, wall_h), (hx, hy, wall_h)], 1)
    b.quad([(-hx, -hy, 0), (hx, -hy, 0), (hx, -hy, wall_h), (-hx, -hy, wall_h)], 0)
    b.quad([(hx, -hy, 0), (hx, hy, 0), (hx, hy, wall_h), (hx, -hy, wall_h)], 0)
    b.quad([(-hx, hy, 0), (-hx, -hy, 0), (-hx, -hy, wall_h), (-hx, hy, wall_h)], 0)
    # quoins
    for z in linspace(0.4, wall_h - 0.4, floors * 3):
        b.box(hx, hy, z, 0.35, 0.35, 0.45, 0)
        b.box(-hx, hy, z, 0.35, 0.35, 0.45, 0)
    # string courses
    for fl in range(1, floors + 1):
        b.box(0, 0, fl * FLOOR, sx + 0.12, sy + 0.12, 0.14, 3)
    # windows 2 per floor on long sides, regular
    for fl in range(floors):
        zc = fl * FLOOR + 2.15
        ww, wh = 1.05, 1.55 if fl > 0 else 1.7
        for cx in (-sx * 0.22, sx * 0.22):
            miw = 4 if (not night or lit_hash(int(cx * 10), fl, 11)) else 14
            add_window(b, cx, hy + 0.05, zc, ww, 0.08, wh, "y", miw, 3, frame=0.08)
            miw = 4 if (not night or lit_hash(int(cx * 10), fl, 12)) else 14
            add_window(b, cx, -hy - 0.05, zc, ww, 0.08, wh, "y", miw, 3, frame=0.08)
        # stone sills
        for cx in (-sx * 0.22, sx * 0.22):
            b.box(cx, hy + 0.1, zc - wh / 2 - 0.08, ww + 0.25, 0.16, 0.1, 8)
        if fl == 0:
            continue
        miw = 4 if (not night or lit_hash(fl, 0, 13)) else 14
        add_window(b, hx + 0.05, 0, zc, 0.08, 0.9, 1.4, "x", miw, 3, frame=0.07)
    # ground door
    b.box(0, hy + 0.06, 1.2, 1.2, 0.1, 2.4, 5)
    b.box(0, hy + 0.3, 0.1, 1.5, 0.5, 0.2, 8)
    # cornice
    b.box(0, 0, wall_h + 0.12, sx + 0.4, sy + 0.4, 0.24, 3)
    # roof
    rh = 3.4
    add_gable_roof(b, hx, hy, wall_h, rh, 0.4, 0.4, 2, 1, ridge_along="x")
    # dormers
    add_dormer_gable(b, -sx * 0.22, +1, wall_h, rh, hy + 0.4, 4, 1, 2, 3)
    add_dormer_gable(b, sx * 0.22, +1, wall_h, rh, hy + 0.4, 4, 1, 2, 3)
    add_dormer_gable(b, -sx * 0.22, -1, wall_h, rh, hy + 0.4, 4, 1, 2, 3)
    add_dormer_gable(b, sx * 0.22, -1, wall_h, rh, hy + 0.4, 4, 1, 2, 3)
    # two chimneys
    add_chimney(b, hx * 0.55, 0.15, wall_h + rh * 0.5, rh * 0.6 + 1.0, 15)
    add_chimney(b, -hx * 0.55, -0.15, wall_h + rh * 0.5, rh * 0.6 + 1.0, 15)
    return b.to_obj(name, mats)


def build_factory(name, night):
    mats = mats_industrial(name, night)
    b = Builder()
    sx, sy, h = 22.0, 12.0, 10.0
    hx, hy = sx / 2, sy / 2
    b.box(0, 0, h / 2, sx, sy, h, 0)
    # pilasters
    for x in linspace(-hx + 0.4, hx - 0.4, 7):
        b.box(x, hy + 0.08, h / 2, 0.45, 0.2, h, 0)
        b.box(x, -hy - 0.08, h / 2, 0.45, 0.2, h, 0)
    # factory windows: tall multi-pane on both long sides
    for i, x in enumerate(linspace(-hx + 2.0, hx - 2.0, 6)):
        for sign, y in ((+1, hy), (-1, -hy)):
            miw = 4 if (not night or lit_hash(i, sign, 20)) else 14
            add_window(b, x, y + sign * 0.06, 5.2, 1.6, 0.1, 5.0, "y", miw, 12, frame=0.08)
            b.box(x - 0.4, y + sign * 0.07, 5.2, 0.06, 0.08, 5.0, 12)
            b.box(x + 0.4, y + sign * 0.07, 5.2, 0.06, 0.08, 5.0, 12)
            for z in (3.5, 5.2, 6.9):
                b.box(x, y + sign * 0.07, z, 1.6, 0.08, 0.06, 12)
    # loading door
    b.box(-hx + 3.5, hy + 0.08, 2.2, 3.2, 0.12, 4.4, 12)
    # office annex
    b.box(hx + 3.0, hy - 3, 3.5, 6.0, 6.0, 7.0, 1)
    for fl in range(2):
        zc = 2.2 + fl * 3.2
        for cy in (-1.2, 1.2):
            miw = 4 if (not night or lit_hash(fl, int(cy), 21)) else 14
            add_window(b, hx + 6.05, hy - 3 + cy, zc, 0.08, 1.0, 1.5, "x", miw, 3, frame=0.07)
    # sawtooth / skylight roof
    # two gables along X forming sawtooth
    ridge_y = 0.0
    rh = 3.2
    # main gable
    add_gable_roof(b, hx, hy, h, rh, 0.3, 0.3, 6, 0, ridge_along="x")
    # skylight strips on +Y slope
    for x in linspace(-hx + 3, hx - 3, 4):
        b.box(x, hy * 0.45, h + rh * 0.35, 3.0, 0.2, 0.15, 13)
    # chimney
    b.lathe(hx + 1.2, -hy + 1.5, [
        (1.6, 0.0),
        (1.5, 2.0),
        (1.35, 18.0),
        (1.55, 18.4),
        (1.35, 18.4),
        (1.25, 22.0),
        (1.45, 22.3),
        (1.15, 22.3),
    ], 12, 15, cap_bottom=True, cap_top=True)
    # base for chimney
    b.box(hx + 1.2, -hy + 1.5, 1.0, 4.0, 4.0, 2.0, 0)
    return b.to_obj(name, mats)


def build_cooling_tower(name, night):
    mats = mats_industrial(name, night)
    b = Builder()
    # hyperboloid-ish
    h = 30.0
    zs = [0, 3, 8, 14, 18, 23, 27, 30]
    rs = [8.4, 7.2, 5.6, 4.6, 4.4, 4.8, 5.4, 5.6]
    b.lathe(0, 0, list(zip(rs, zs)), 16, 8, cap_bottom=True, cap_top=False)
    # top lip
    b.lathe(0, 0, [(5.6, 30.0), (5.9, 30.0), (5.9, 30.7), (5.4, 30.7)], 16, 8, cap_bottom=False, cap_top=True)
    # base ring building
    b.box(0, 0, 1.2, 18.0, 18.0, 2.4, 8)
    # a few pipes out
    b.lathe(8.5, 0, [(0.6, 1.5), (0.6, 4.0)], 8, 6, cap_bottom=True, cap_top=True)
    b.box(12.0, 0, 2.0, 7.0, 1.2, 1.2, 6)
    return b.to_obj(name, mats)


def build_tanks(name, night):
    mats = mats_industrial(name, night)
    b = Builder()
    # silo
    b.lathe(-4.5, 0, [(0.2, 0), (2.2, 0), (2.2, 10.5), (0.2, 12.0)], 12, 10, cap_bottom=True, cap_top=True)
    b.box(-4.5, 0, 0.4, 5.0, 5.0, 0.8, 8)
    # tank 1
    b.lathe(3.2, 1.5, [(3.0, 0), (3.0, 5.5), (2.6, 6.3)], 12, 10, cap_bottom=True, cap_top=True)
    # rust band
    b.lathe(3.2, 1.5, [(3.05, 2.4), (3.05, 3.1)], 12, 11, cap_bottom=False, cap_top=False)
    # tank 2 smaller
    b.lathe(3.2, -3.8, [(2.2, 0), (2.2, 4.0), (1.9, 4.6)], 12, 10, cap_bottom=True, cap_top=True)
    # pipes
    b.box(-1.0, 0.8, 3.2, 5.0, 0.45, 0.45, 6)
    b.box(3.2, -1.0, 3.2, 0.45, 5.0, 0.45, 6)
    b.box(-4.5, 2.6, 6.0, 0.4, 0.4, 5.0, 6)
    b.box(-2.0, 2.6, 8.4, 5.0, 0.4, 0.4, 6)
    # ladder
    b.box(-4.5, 2.25, 5.2, 0.08, 0.12, 10.0, 12)
    return b.to_obj(name, mats)


def build_warehouse(name, night):
    mats = mats_industrial(name, night)
    b = Builder()
    sx, sy, h = 16.0, 10.0, 8.0
    hx, hy = sx / 2, sy / 2
    b.box(0, 0, h / 2, sx, sy, h, 8)
    # clerestory
    b.box(0, 0, h + 0.8, sx * 0.55, 1.6, 1.6, 13)
    add_gable_roof(b, hx, hy, h, 3.0, 0.35, 0.35, 2, 8, ridge_along="x")
    # loading bays
    for x in (-4.5, 0.0, 4.5):
        b.box(x, hy + 0.06, 2.2, 2.8, 0.12, 4.4, 12)
        b.box(x, hy + 1.0, 0.15, 3.2, 1.8, 0.3, 8)
    # side windows
    for i, x in enumerate(linspace(-6, 6, 5)):
        miw = 4 if (not night or lit_hash(i, 0, 30)) else 14
        add_window(b, x, -hy - 0.05, 4.5, 1.2, 0.08, 1.6, "y", miw, 6, frame=0.07)
    return b.to_obj(name, mats)


def build_truss_bridge(name, length=24.0, height=6.5, width=6.0):
    mats = mats_industrial(name, False)
    b = Builder()
    # deck
    b.box(0, 0, 0.35, length, width, 0.5, 9)
    # rails
    b.box(0, width / 2 - 0.15, 1.3, length, 0.12, 1.4, 9)
    b.box(0, -width / 2 + 0.15, 1.3, length, 0.12, 1.4, 9)
    # two truss planes
    n = 6
    xs = linspace(-length / 2, length / 2, n)
    for side in (width / 2 - 0.2, -width / 2 + 0.2):
        # chords
        b.box(0, side, 0.7, length, 0.25, 0.35, 9)
        b.box(0, side, height, length, 0.25, 0.35, 9)
        for x in xs:
            b.box(x, side, height / 2, 0.28, 0.25, height, 9)
        # X braces between posts
        for i in range(n - 1):
            x0, x1 = xs[i], xs[i + 1]
            b.beam((x0, side, 0.8), (x1, side, height - 0.2), 0.18, 0.18, 9)
            b.beam((x1, side, 0.8), (x0, side, height - 0.2), 0.18, 0.18, 9)
    # cross beams
    for x in xs:
        b.box(x, 0, height, 0.22, width, 0.22, 9)
        b.box(x, 0, 0.7, 0.22, width, 0.22, 9)
    # piers at ends
    for x in (-length / 2 + 1.0, length / 2 - 1.0):
        b.box(x, 0, -2.0, 1.4, width + 0.8, 4.0, 8)
    return b.to_obj(name, mats)


# ---------------------------------------------------------------------------
# Modern
# ---------------------------------------------------------------------------

def mats_modern(prefix, night):
    return [
        make_mat(f"{prefix}_glass", COL["mod_glass"], roughness=0.18, metallic=0.15),
        make_mat(f"{prefix}_glass_dk", COL["mod_glass_dk"], roughness=0.2, metallic=0.2),
        make_mat(f"{prefix}_concrete", COL["mod_concrete"], roughness=0.7),
        make_mat(f"{prefix}_white", COL["mod_white"], roughness=0.55),
        make_mat(f"{prefix}_clad", COL["mod_clad"], roughness=0.6),
        make_mat(f"{prefix}_green", COL["mod_green"], roughness=0.85),
        make_mat(f"{prefix}_eco", COL["mod_eco"], roughness=0.65),
        make_mat(f"{prefix}_eco_wall", COL["mod_eco_wall"], roughness=0.65),
        make_mat(f"{prefix}_solar", COL["mod_solar"], roughness=0.25, metallic=0.4),
        make_mat(f"{prefix}_frame", COL["mod_frame"], roughness=0.4, metallic=0.3),
        win_mat(f"{prefix}_win", night, "cool"),
        win_off_mat(f"{prefix}_off") if night else make_mat(f"{prefix}_win2", COL["mod_glass"], roughness=0.2),
        make_mat(f"{prefix}_pavement", COL["mod_pavement"], roughness=0.8),
    ]


def add_facade_grid(b, axis, pos, a0, a1, z0, z1, na, nz, night, seed, glass_mi, off_mi, frame_mi, mullion=0.08, reveal=0.05):
    """Grid of windows on a wall. axis='y' wall at y=pos, a is x. axis='x' wall at x=pos, a is y."""
    aw = (a1 - a0) / na
    zh = (z1 - z0) / nz
    for i in range(na):
        for j in range(nz):
            ca = a0 + (i + 0.5) * aw
            cz = z0 + (j + 0.5) * zh
            gw, gh = aw * 0.72, zh * 0.62
            mi = glass_mi if (not night or lit_hash(i, j, seed)) else off_mi
            if axis == "y":
                b.box(ca, pos, cz, gw, reveal, gh, mi)
            else:
                b.box(pos, ca, cz, reveal, gw, gh, mi)
    # horizontal spandrels already implied by wall; add thin mullion frames as horizontal bands
    for j in range(nz + 1):
        z = z0 + j * zh
        if axis == "y":
            b.box((a0 + a1) / 2, pos + (0.01 if reveal > 0 else 0), z, a1 - a0, 0.04, mullion, frame_mi)
        else:
            b.box(pos, (a0 + a1) / 2, z, 0.04, a1 - a0, mullion, frame_mi)


def build_office_tower(name, night, floors=16, sx=16.0, sy=14.0):
    mats = mats_modern(name, night)
    b = Builder()
    hx, hy = sx / 2, sy / 2
    h = floors * FLOOR
    # podium
    b.box(0, 0, 1.5, sx + 2.0, sy + 2.0, 3.0, 2)
    # main shaft
    b.box(0, 0, 3.0 + (h - 3) / 2, sx, sy, h - 3.0, 1)
    # window grids start above podium
    add_facade_grid(b, "y", hy + 0.06, -hx + 0.4, hx - 0.4, 3.2, h - 1.0, 6, floors - 1, night, 40, 10, 11, 9)
    add_facade_grid(b, "y", -hy - 0.06, -hx + 0.4, hx - 0.4, 3.2, h - 1.0, 6, floors - 1, night, 41, 10, 11, 9)
    add_facade_grid(b, "x", hx + 0.06, -hy + 0.4, hy - 0.4, 3.2, h - 1.0, 5, floors - 1, night, 42, 10, 11, 9)
    add_facade_grid(b, "x", -hx - 0.06, -hy + 0.4, hy - 0.4, 3.2, h - 1.0, 5, floors - 1, night, 43, 10, 11, 9)
    # crown setback
    b.box(0, 0, h + 2.0, sx * 0.72, sy * 0.72, 4.0, 3)
    add_facade_grid(b, "y", sy * 0.36 + 0.04, -sx * 0.3, sx * 0.3, h + 0.4, h + 3.6, 3, 1, night, 44, 10, 11, 9)
    # roof plant / mechanical
    b.box(0, 0, h + 4.5, 4.0, 3.0, 1.2, 4)
    b.box(0, 0, h + 6.2, 0.35, 0.35, 2.4, 9)
    return b.to_obj(name, mats)


def build_residential(name, night, floors=9, sx=14.0, sy=16.0):
    mats = mats_modern(name, night)
    b = Builder()
    hx, hy = sx / 2, sy / 2
    h = floors * FLOOR
    b.box(0, 0, h / 2, sx, sy, h, 3)
    # balcony slabs and railings on +Y
    for fl in range(1, floors):
        z = fl * FLOOR
        b.box(0, hy + 1.0, z + 0.08, sx - 0.6, 2.0, 0.16, 2)
        # railing
        b.box(0, hy + 1.9, z + 0.7, sx - 0.6, 0.08, 0.9, 9)
        b.box(-hx + 0.4, hy + 1.0, z + 0.7, 0.08, 2.0, 0.9, 9)
        b.box(hx - 0.4, hy + 1.0, z + 0.7, 0.08, 2.0, 0.9, 9)
    add_facade_grid(b, "y", hy + 0.05, -hx + 0.5, hx - 0.5, 1.0, h - 0.5, 4, floors, night, 50, 10, 11, 9)
    add_facade_grid(b, "y", -hy - 0.05, -hx + 0.5, hx - 0.5, 1.0, h - 0.5, 4, floors, night, 51, 10, 11, 9)
    add_facade_grid(b, "x", hx + 0.05, -hy + 0.5, hy - 0.5, 1.0, h - 0.5, 4, floors, night, 52, 10, 11, 9)
    add_facade_grid(b, "x", -hx - 0.05, -hy + 0.5, hy - 0.5, 1.0, h - 0.5, 4, floors, night, 53, 10, 11, 9)
    # roof parapet
    b.box(0, 0, h + 0.5, sx + 0.2, sy + 0.2, 1.0, 3)
    b.box(0, 0, h + 0.15, sx - 0.8, sy - 0.8, 0.3, 2)
    return b.to_obj(name, mats)


def build_eco_tower(name, night, floors=11, sx=14.0, sy=14.0):
    mats = mats_modern(name, night)
    b = Builder()
    # stepped volumes with planters
    # lower 4 floors full, mid 4 slightly inset + terraces, top 3 more inset
    tiers = [
        (0, 4, sx, sy, 0.0),
        (4, 8, sx - 3.0, sy - 2.0, 0.8),
        (8, 11, sx - 5.5, sy - 4.0, 1.6),
    ]
    for t0, t1, tw, td, off in tiers:
        z0, z1 = t0 * FLOOR, t1 * FLOOR
        cx, cy = off, 0.0
        b.box(cx, cy, (z0 + z1) / 2, tw, td, z1 - z0, 7)
        # planter terrace at top of lower tiers (except last)
        if t1 < floors:
            b.box(cx - tw / 2 - 1.1, cy, z1 + 0.25, 2.2, td + 1.0, 0.5, 2)
            b.box(cx - tw / 2 - 1.1, cy, z1 + 0.7, 1.8, td + 0.6, 0.55, 5)
        hx, hy = tw / 2, td / 2
        nz = t1 - t0
        add_facade_grid(b, "y", cy + hy + 0.05, cx - hx + 0.4, cx + hx - 0.4, z0 + 0.6, z1 - 0.3, 4, nz, night, 60 + t0, 10, 11, 9)
        add_facade_grid(b, "y", cy - hy - 0.05, cx - hx + 0.4, cx + hx - 0.4, z0 + 0.6, z1 - 0.3, 4, nz, night, 61 + t0, 10, 11, 9)
        add_facade_grid(b, "x", cx + hx + 0.05, cy - hy + 0.4, cy + hy - 0.4, z0 + 0.6, z1 - 0.3, 4, nz, night, 62 + t0, 10, 11, 9)
        add_facade_grid(b, "x", cx - hx - 0.05, cy - hy + 0.4, cy + hy - 0.4, z0 + 0.6, z1 - 0.3, 3, nz, night, 63 + t0, 10, 11, 9)
    # vertical green strips
    h = floors * FLOOR
    b.box(-sx / 2 + 0.3, sy / 2 + 0.12, h / 2, 0.7, 0.25, h, 5)
    b.box(sx / 2 - 2.0, sy / 2 + 0.12, 8, 0.7, 0.25, 16, 5)
    # roof solar
    b.box(1.6, 0, h + 0.4, 6.0, 5.0, 0.2, 8)
    b.box(1.6, 0, h + 0.2, 6.4, 5.4, 0.25, 2)
    # skywalk stub
    b.box(sx / 2 + 3.0, 0, 4 * FLOOR + 1.5, 6.0, 3.2, 0.35, 2)
    b.box(sx / 2 + 3.0, 1.5, 4 * FLOOR + 2.1, 6.0, 0.08, 0.9, 9)
    b.box(sx / 2 + 3.0, -1.5, 4 * FLOOR + 2.1, 6.0, 0.08, 0.9, 9)
    return b.to_obj(name, mats)


def build_commercial(name, night, floors=3, sx=16.0, sy=10.0):
    mats = mats_modern(name, night)
    b = Builder()
    hx, hy = sx / 2, sy / 2
    h = floors * FLOOR
    b.box(0, 0, h / 2, sx, sy, h, 4)
    # canopy
    b.box(0, hy + 1.4, 3.2, sx + 0.4, 2.8, 0.25, 3)
    b.box(-hx + 0.4, hy + 1.4, 1.6, 0.2, 0.2, 3.2, 9)
    b.box(hx - 0.4, hy + 1.4, 1.6, 0.2, 0.2, 3.2, 9)
    # storefronts
    for i, x in enumerate(linspace(-hx + 2.5, hx - 2.5, 3)):
        miw = 10 if (not night or lit_hash(i, 0, 70)) else 11
        b.box(x, hy + 0.06, 1.5, 3.6, 0.1, 2.6, miw)
        b.box(x, hy + 0.08, 2.8, 0.08, 0.08, 2.4, 9)
    add_facade_grid(b, "y", hy + 0.05, -hx + 0.6, hx - 0.6, FLOOR + 0.4, h - 0.4, 5, floors - 1, night, 71, 10, 11, 9)
    add_facade_grid(b, "y", -hy - 0.05, -hx + 0.6, hx - 0.6, 1.0, h - 0.4, 5, floors, night, 72, 10, 11, 9)
    add_facade_grid(b, "x", hx + 0.05, -hy + 0.4, hy - 0.4, 1.0, h - 0.4, 3, floors, night, 73, 10, 11, 9)
    add_facade_grid(b, "x", -hx - 0.05, -hy + 0.4, hy - 0.4, 1.0, h - 0.4, 3, floors, night, 74, 10, 11, 9)
    # parapet + sign band
    b.box(0, 0, h + 0.5, sx + 0.15, sy + 0.15, 1.0, 3)
    b.box(0, hy + 0.12, h + 0.7, sx * 0.6, 0.2, 0.8, 9)
    return b.to_obj(name, mats)


# ---------------------------------------------------------------------------
# Cyberpunk
# ---------------------------------------------------------------------------

def mats_cyber(prefix, night):
    neon_s = 8.0 if night else 4.5
    logo_s = 9.0 if night else 5.0
    bill_s = 6.5 if night else 3.8
    return [
        make_mat(f"{prefix}_metal", COL["cy_metal"], roughness=0.45, metallic=0.4),
        make_mat(f"{prefix}_dk", COL["cy_metal_dk"], roughness=0.5, metallic=0.35),
        make_mat(f"{prefix}_lt", COL["cy_metal_lt"], roughness=0.4, metallic=0.45),
        make_mat(f"{prefix}_concrete", COL["cy_concrete"], roughness=0.8),
        neon_mat(f"{prefix}_nc", COL["cy_neon_c"], neon_s),
        neon_mat(f"{prefix}_nm", COL["cy_neon_m"], neon_s),
        neon_mat(f"{prefix}_ny", COL["cy_neon_y"], neon_s * 0.85),
        neon_mat(f"{prefix}_logo", COL["cy_logo"], logo_s),
        neon_mat(f"{prefix}_bill_p", COL["cy_bill_p"], bill_s),
        neon_mat(f"{prefix}_bill_b", COL["cy_bill_b"], bill_s),
        win_mat(f"{prefix}_win", night, "cy"),
        win_off_mat(f"{prefix}_off") if night else make_mat(f"{prefix}_win2", COL["mod_glass_dk"], roughness=0.25, metallic=0.2),
        make_mat(f"{prefix}_frame", (16, 18, 22), roughness=0.4, metallic=0.5),
    ]


def build_megatower(name, night, floors=22):
    mats = mats_cyber(name, night)
    b = Builder()
    # stacked volumes of different footprints
    tiers = [
        (0, 6, 20.0, 16.0, 0.0, 0.0),
        (6, 14, 16.0, 14.0, 1.5, 0.0),
        (14, 20, 12.0, 12.0, 3.0, 1.0),
        (20, 22, 8.0, 8.0, 4.0, 1.0),
    ]
    for t0, t1, tw, td, ox, oy in tiers:
        z0, z1 = t0 * FLOOR, t1 * FLOOR
        b.box(ox, oy, (z0 + z1) / 2, tw, td, z1 - z0, 0)
        hx, hy = tw / 2, td / 2
        nz = t1 - t0
        add_facade_grid(b, "y", oy + hy + 0.06, ox - hx + 0.5, ox + hx - 0.5, z0 + 0.5, z1 - 0.3, 5, nz, night, 80 + t0, 10, 11, 12)
        add_facade_grid(b, "y", oy - hy - 0.06, ox - hx + 0.5, ox + hx - 0.5, z0 + 0.5, z1 - 0.3, 5, nz, night, 81 + t0, 10, 11, 12)
        add_facade_grid(b, "x", ox + hx + 0.06, oy - hy + 0.5, oy + hy - 0.5, z0 + 0.5, z1 - 0.3, 4, nz, night, 82 + t0, 10, 11, 12)
        add_facade_grid(b, "x", ox - hx - 0.06, oy - hy + 0.5, oy + hy - 0.5, z0 + 0.5, z1 - 0.3, 4, nz, night, 83 + t0, 10, 11, 12)
        # neon bands at tier joints and mid
        b.box(ox, oy + hy + 0.1, z1 - 0.15, tw + 0.2, 0.12, 0.3, 4 if t0 % 8 == 0 else 5)
        b.box(ox, oy - hy - 0.1, z1 - 0.15, tw + 0.2, 0.12, 0.3, 4 if t0 % 8 == 0 else 5)
        b.box(ox + hx + 0.1, oy, z1 - 0.15, 0.12, td + 0.2, 0.3, 4 if t0 % 8 == 0 else 5)
        b.box(ox - hx - 0.1, oy, z1 - 0.15, 0.12, td + 0.2, 0.3, 4 if t0 % 8 == 0 else 5)
        if t1 - t0 >= 6:
            zm = (z0 + z1) / 2
            b.box(ox, oy + hy + 0.1, zm, tw * 0.9, 0.1, 0.22, 6)
    # mid protrusion / sky dock
    b.box(12.0, 0, 6 * FLOOR + 2, 8.0, 8.0, 6.0, 1)
    b.box(16.0, 0, 6 * FLOOR + 2, 0.3, 6.0, 0.3, 4)
    # antenna farm
    h = floors * FLOOR
    b.box(4.0, 1.0, h + 4, 0.25, 0.25, 8.0, 2)
    b.box(5.5, -1.0, h + 3, 0.18, 0.18, 6.0, 2)
    b.box(3.0, 0.0, h + 5.5, 0.12, 0.12, 4.0, 4)
    b.box(4.0, 1.0, h + 8.2, 1.2, 0.08, 0.4, 5)
    return b.to_obj(name, mats)


def build_billboard_building(name, night, floors=10, sx=12.0, sy=10.0):
    mats = mats_cyber(name, night)
    b = Builder()
    hx, hy = sx / 2, sy / 2
    h = floors * FLOOR
    b.box(0, 0, h / 2, sx, sy, h, 1)
    add_facade_grid(b, "y", -hy - 0.05, -hx + 0.4, hx - 0.4, 1.0, h - 0.5, 4, floors, night, 90, 10, 11, 12)
    add_facade_grid(b, "x", hx + 0.05, -hy + 0.4, hy - 0.4, 1.0, h - 0.5, 3, floors, night, 91, 10, 11, 12)
    add_facade_grid(b, "x", -hx - 0.05, -hy + 0.4, hy - 0.4, 1.0, h - 0.5, 3, floors, night, 92, 10, 11, 12)
    # huge billboards on +Y
    b.box(-2.2, hy + 0.25, h * 0.62, 6.5, 0.35, 16.0, 8)
    b.box(4.0, hy + 0.25, h * 0.38, 5.0, 0.35, 10.0, 9)
    b.box(-2.2, hy + 0.25, h * 0.22, 6.5, 0.35, 5.0, 5)
    # frame around billboards
    b.box(-2.2, hy + 0.2, h * 0.62 + 8.2, 6.9, 0.2, 0.25, 2)
    b.box(-2.2, hy + 0.2, h * 0.62 - 8.2, 6.9, 0.2, 0.25, 2)
    # neon edge
    b.box(0, hy + 0.12, h - 0.2, sx + 0.2, 0.12, 0.3, 4)
    b.box(0, 0, h + 1.5, 2.0, 2.0, 3.0, 0)
    b.box(0, 0, h + 4.0, 0.2, 0.2, 3.0, 6)
    return b.to_obj(name, mats)


def build_arcology_bridge(name, night, length=28.0, width=8.0):
    mats = mats_cyber(name, night)
    b = Builder()
    # thick deck
    b.box(0, 0, 0, length, width, 2.2, 0)
    # underside neon
    b.box(0, 0, -1.2, length * 0.95, 0.4, 0.18, 4)
    b.box(0, width / 2 - 0.3, -1.2, length * 0.95, 0.15, 0.12, 5)
    b.box(0, -width / 2 + 0.3, -1.2, length * 0.95, 0.15, 0.12, 5)
    # railings / sides
    b.box(0, width / 2, 1.6, length, 0.25, 1.6, 2)
    b.box(0, -width / 2, 1.6, length, 0.25, 1.6, 2)
    # neon rail
    b.box(0, width / 2, 2.45, length, 0.12, 0.16, 4)
    b.box(0, -width / 2, 2.45, length, 0.12, 0.16, 4)
    # small booth / kiosk on deck
    b.box(-4, 0, 2.5, 5.0, 5.0, 3.5, 1)
    add_window(b, -4, 2.55, 2.6, 2.2, 0.1, 1.6, "y", 10, 12, frame=0.06)
    # support piers
    for x in (-length / 2 + 3, length / 2 - 3):
        b.box(x, 0, -6.0, 2.2, width * 0.55, 10.0, 3)
        b.box(x, 0, -1.8, 3.2, width * 0.7, 1.4, 0)
    # end stubs (building attachments)
    for x in (-length / 2 - 1.0, length / 2 + 1.0):
        b.box(x, 0, 2.0, 2.0, width + 2, 8.0, 1)
        b.box(x, 0, 6.2, width + 1.5, 0.15, 0.2, 5)
    return b.to_obj(name, mats)


def build_corp_hq(name, night):
    mats = mats_cyber(name, night)
    b = Builder()
    # Arasaka-like: wide stacked horizontal slabs + a core, logo on the face
    # base plinth
    b.box(0, 0, 3.0, 28.0, 18.0, 6.0, 3)
    # slab 1
    b.box(0, 0, 10.0, 26.0, 16.0, 8.0, 0)
    # gap / inset glass belt
    b.box(0, 0, 15.0, 24.0, 14.0, 2.0, 1)
    # slab 2 (slightly smaller, offset)
    b.box(-1.0, 0, 21.0, 22.0, 14.0, 10.0, 0)
    b.box(-1.0, 0, 27.0, 20.0, 12.0, 2.0, 1)
    # top slab / crown
    b.box(-1.0, 0, 32.0, 16.0, 12.0, 8.0, 0)
    # core tower rising through
    b.box(0, 0, 22.0, 8.0, 8.0, 36.0, 1)
    b.box(0, 0, 41.0, 6.0, 6.0, 4.0, 2)
    # window belts on slabs
    add_facade_grid(b, "y", 8.05, -12, 12, 6.5, 13.5, 8, 2, night, 100, 10, 11, 12)
    add_facade_grid(b, "y", 7.05, -11, 9, 16.5, 25.5, 7, 2, night, 101, 10, 11, 12)
    add_facade_grid(b, "y", 6.05, -8, 6, 28.5, 35.5, 5, 2, night, 102, 10, 11, 12)
    add_facade_grid(b, "y", -8.05, -12, 12, 6.5, 13.5, 8, 2, night, 103, 10, 11, 12)
    add_facade_grid(b, "x", 13.05, -7, 7, 6.5, 13.5, 5, 2, night, 104, 10, 11, 12)
    add_facade_grid(b, "x", 10.05, -6, 6, 16.5, 25.5, 4, 2, night, 105, 10, 11, 12)
    # logo panel on +Y of middle slab
    b.box(-1.0, 7.3, 21.0, 8.0, 0.3, 3.2, 7)
    # neon edges on slabs
    for z, sx, sy, ox in ((13.9, 26.2, 16.2, 0.0), (25.9, 22.2, 14.2, -1.0), (35.9, 16.2, 12.2, -1.0)):
        b.box(ox, sy / 2, z, sx, 0.12, 0.22, 4)
        b.box(ox, -sy / 2, z, sx, 0.12, 0.22, 4)
    # antenna
    b.box(0, 0, 45.5, 0.3, 0.3, 6.0, 2)
    b.box(0, 0, 48.8, 1.6, 0.1, 0.5, 4)
    return b.to_obj(name, mats)


# ---------------------------------------------------------------------------
# Scene helpers
# ---------------------------------------------------------------------------

def make_ground(name, sx, sy, mats):
    b = Builder()
    b.quad([(-sx / 2, -sy / 2, 0), (sx / 2, -sy / 2, 0), (sx / 2, sy / 2, 0), (-sx / 2, sy / 2, 0)], 0)
    return b.to_obj(name, mats, (0, 0, -0.02))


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


def setup_world_day(rgb=(176, 196, 210), strength=0.55):
    world = bpy.data.worlds.get("WorldDay") or bpy.data.worlds.new("WorldDay")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = srgb_to_lin(rgb)
    bg.inputs[1].default_value = strength
    bpy.context.scene.world = world


def setup_world_night(rgb=(18, 24, 42), strength=0.25):
    world = bpy.data.worlds.get("WorldNight") or bpy.data.worlds.new("WorldNight")
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    if bg is None:
        bg = nt.nodes.new("ShaderNodeBackground")
        out = nt.nodes.get("World Output") or nt.nodes.new("ShaderNodeOutputWorld")
        nt.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs[0].default_value = srgb_to_lin(rgb)
    bg.inputs[1].default_value = strength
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


def direction_to_euler(d):
    vec = mathutils.Vector(d)
    return vec.to_track_quat("-Z", "Y").to_euler()


def add_camera(name, loc, look_at, lens=35):
    cam = bpy.data.cameras.new(name)
    cam.lens = lens
    obj = bpy.data.objects.new(name, cam)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = direction_to_euler((look_at[0] - loc[0], look_at[1] - loc[1], look_at[2] - loc[2]))
    return obj


def setup_eevee(scene, resx=1920, resy=1080, bloom=False, bloom_threshold=1.2, bloom_intensity=0.08, bloom_radius=5.0):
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
    if hasattr(ee, "use_bloom"):
        ee.use_bloom = bloom
        if bloom:
            ee.bloom_threshold = bloom_threshold
            ee.bloom_intensity = bloom_intensity
            ee.bloom_radius = bloom_radius


def hide_set(objs, hide):
    for o in objs:
        if o is None:
            continue
        o.hide_render = hide
        o.hide_viewport = hide


def export_fbx(filepath, objects):
    filepath = Path(filepath)
    filepath.parent.mkdir(parents=True, exist_ok=True)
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


def place(obj, x, y, col, rot_z=0.0, z=0.0):
    obj.location = (x, y, z)
    obj.rotation_euler[2] = rot_z
    move_to_collection(obj, col)
    return obj


# ---------------------------------------------------------------------------
# Era assembly
# ---------------------------------------------------------------------------

def planet_info():
    sidecar = ROOT / "resource" / "探索" / "m0_little_planet_r1000.tris.json"
    if sidecar.exists():
        try:
            raw = json.loads(sidecar.read_text(encoding="utf-8"))
            return {
                "name": raw.get("name", "m0_little_planet_r1000"),
                "radius_m": raw.get("radius_m", 1000),
                "triangles": raw.get("triangles"),
                "note": "来自 FBX 实测 sidecar，仅保留摘要",
            }
        except Exception:
            return None
    return None


def write_stats(out_dir, models):
    stats = {
        "unit": "meters",
        "floor_m": FLOOR,
        "note": "一层=4m；极简形体+时代细节；夜里窗户/霓虹为Emission，不是真灯",
        "models": models,
    }
    p = planet_info()
    if p:
        stats["planet"] = p
    path = out_dir / "mesh_stats.json"
    path.write_text(json.dumps(stats, ensure_ascii=False, indent=2), encoding="utf-8")
    return stats, path


def render_still(path, camera, show, hide, world_fn, sun, moon, use_sun, grounds_show, grounds_all):
    world_fn()
    sun.hide_render = not use_sun
    sun.hide_viewport = not use_sun
    moon.hide_render = use_sun
    moon.hide_viewport = use_sun
    hide_set(hide, True)
    hide_set(show, False)
    hide_set(grounds_all, True)
    hide_set(grounds_show, False)
    scene = bpy.context.scene
    scene.camera = camera
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def build_medieval_scene(out_dir: Path):
    col_day = ensure_collection("DayKit")
    col_night = ensure_collection("NightKit")
    col_vd = ensure_collection("DayVignette")
    col_vn = ensure_collection("NightVignette")
    col_g = ensure_collection("Ground")

    specs = [
        ("timber_2f_orange", "木构民居_两层橙顶", dict(sx=6.4, sy=7.6, floors=2, roof_key="orange", jetty=0.32, dormers=False)),
        ("timber_3f_blue", "木构民居_三层蓝顶", dict(sx=6.0, sy=7.0, floors=3, roof_key="blue", jetty=0.28, dormers=True)),
        ("timber_2f_green", "木构民居_两层绿顶", dict(sx=7.2, sy=6.4, floors=2, roof_key="green", jetty=0.36, dormers=False, ridge="y")),
        ("timber_2f_red", "木构民居_两层红顶", dict(sx=5.6, sy=8.0, floors=2, roof_key="red", jetty=0.3, dormers=False)),
    ]
    catalog = []
    stats_models = []
    kit_day, kit_night = [], []

    # catalog row
    x = 0.0
    for key, label, kw in specs:
        od = build_timber_house(f"{key}_day", night=False, **kw)
        on = build_timber_house(f"{key}_night", night=True, **kw)
        place(od, x, 0.0, col_day)
        place(on, x, 0.0, col_night)
        kit_day.append(od)
        kit_night.append(on)
        catalog.append((key, label, od, on))
        stats_models.append({"name": key, "label": label, "triangles": count_tris(od)})
        x += 16.0

    farm_d = build_farm_house("farm_house_day", night=False)
    farm_n = build_farm_house("farm_house_night", night=True)
    place(farm_d, x, 0, col_day)
    place(farm_n, x, 0, col_night)
    kit_day.append(farm_d)
    kit_night.append(farm_n)
    catalog.append(("farm_house", "茅草农舍", farm_d, farm_n))
    stats_models.append({"name": "farm_house", "label": "茅草农舍", "triangles": count_tris(farm_d)})
    x += 20.0

    tw_d = build_round_tower("round_tower_day", night=False)
    tw_n = build_round_tower("round_tower_night", night=True)
    place(tw_d, x, 0, col_day)
    place(tw_n, x, 0, col_night)
    kit_day += [tw_d]
    kit_night += [tw_n]
    catalog.append(("round_tower", "圆石塔", tw_d, tw_n))
    stats_models.append({"name": "round_tower", "label": "圆石塔", "triangles": count_tris(tw_d)})
    x += 16.0

    wall_d = build_curtain_wall("curtain_wall_10m")
    wall_n = build_curtain_wall("curtain_wall_10m_night")
    place(wall_d, x, 0, col_day)
    place(wall_n, x, 0, col_night)
    kit_day += [wall_d]
    kit_night += [wall_n]
    catalog.append(("curtain_wall_10m", "石城墙_10m段", wall_d, wall_n))
    stats_models.append({"name": "curtain_wall_10m", "label": "石城墙_10m段", "triangles": count_tris(wall_d)})
    x += 16.0

    ch_d = build_church("church_day", night=False)
    ch_n = build_church("church_night", night=True)
    place(ch_d, x, 0, col_day)
    place(ch_n, x, 0, col_night)
    kit_day += [ch_d]
    kit_night += [ch_n]
    catalog.append(("church", "石砌小教堂", ch_d, ch_n))
    stats_models.append({"name": "church", "label": "石砌小教堂", "triangles": count_tris(ch_d)})

    fw_d = build_field_wall("field_wall_8m")
    fw_n = build_field_wall("field_wall_8m_night")
    place(fw_d, x + 16, 0, col_day)
    place(fw_n, x + 16, 0, col_night)
    kit_day += [fw_d]
    kit_night += [fw_n]
    catalog.append(("field_wall_8m", "田间石墙_8m段", fw_d, fw_n))
    stats_models.append({"name": "field_wall_8m", "label": "田间石墙_8m段", "triangles": count_tris(fw_d)})

    catalog_pos = {
        "timber_2f_orange": (0.0, 0.0),
        "timber_3f_blue": (14.0, 0.0),
        "timber_2f_green": (28.0, 0.0),
        "timber_2f_red": (42.0, 0.0),
        "farm_house": (58.0, 0.0),
        "round_tower": (14.0, 24.0),
        "curtain_wall_10m": (28.0, 24.0),
        "church": (44.0, 24.0),
        "field_wall_8m": (60.0, 24.0),
    }
    for key, label, od, on in catalog:
        cx, cy = catalog_pos[key]
        od.location = (cx, cy, 0.0)
        on.location = (cx, cy, 0.0)

    lookup_d = {k: od for k, label, od, on in catalog}
    lookup_n = {k: on for k, label, od, on in catalog}

    def inst(key, x, y, rz, col_d, col_n, bucket_d, bucket_n, z=0.0):
        d = lookup_d[key].copy()
        d.data = lookup_d[key].data
        d.name = f"v_{key}_{len(bucket_d)}_day"
        n = lookup_n[key].copy()
        n.data = lookup_n[key].data
        n.name = f"v_{key}_{len(bucket_n)}_night"
        bpy.context.collection.objects.link(d)
        bpy.context.collection.objects.link(n)
        d.location = (x, y, z)
        n.location = (x, y, z)
        d.rotation_euler[2] = rz
        n.rotation_euler[2] = rz
        move_to_collection(d, col_d)
        move_to_collection(n, col_n)
        bucket_d.append(d)
        bucket_n.append(n)

    vd, vn = [], []
    # vignette around origin, shifted to y=50 so catalog at y=0 is separate
    # cluster of timber houses, wall+tower, church, farm slightly out, wheat
    oy = 55.0
    plan = [
        ("timber_2f_orange", 0.0, oy, 0.15),
        ("timber_3f_blue", 8.2, oy + 1.2, -0.25),
        ("timber_2f_green", 16.5, oy - 0.4, 0.4),
        ("timber_2f_red", 3.5, oy + 9.5, 0.9),
        ("timber_2f_orange", 12.0, oy + 10.0, -0.6),
        ("church", -13.0, oy + 4.0, 0.05),
        ("round_tower", 26.0, oy + 6.0, 0.0),
        ("curtain_wall_10m", 26.0, oy + 14.5, 0.0),
        ("curtain_wall_10m", 33.5, oy + 6.0, math.radians(90)),
        ("farm_house", -4.0, oy - 18.0, 0.15),
        ("field_wall_8m", 4.0, oy - 14.0, 0.05),
        ("field_wall_8m", 12.0, oy - 14.5, -0.08),
    ]
    for key, x, y, rz in plan:
        inst(key, x, y, rz, col_vd, col_vn, vd, vn)

    wheat = build_wheat("wheat_patch", 10, 7, 0.65)
    wheat.location = (7.0, oy - 20.5, 0)
    move_to_collection(wheat, col_g)

    g1 = make_ground("ground_catalog", 160, 50, [make_mat("g_cat", COL["ground_dirt"])])
    g1.location = (30, 10, -0.02)
    move_to_collection(g1, col_g)
    g2 = make_ground("ground_vignette", 70, 55, [make_mat("g_grass", COL["grass"])])
    g2.location = (6, oy - 2, -0.02)
    move_to_collection(g2, col_g)

    sun = add_sun("SunDay", 3.6, (1.0, 0.94, 0.86), (math.radians(48), 0, math.radians(35)), 0.16)
    moon = add_sun("MoonNight", 0.35, (0.65, 0.75, 1.0), (math.radians(40), 0, math.radians(-20)), 0.25)
    cam_cat = add_camera("CamCatalog", loc=(30, -64, 34), look_at=(30, 10, 5), lens=26)
    cam_vig = add_camera("CamVignette", loc=(16, oy - 48, 34), look_at=(6, oy + 0, 5), lens=28)

    return {
        "kit_day": kit_day,
        "kit_night": kit_night,
        "vig_day": vd,
        "vig_night": vn,
        "grounds_all": [g1, g2, wheat],
        "grounds_cat": [g1],
        "grounds_vig": [g2, wheat],
        "sun": sun,
        "moon": moon,
        "cam_cat": cam_cat,
        "cam_vig": cam_vig,
        "stats": stats_models,
        "world_day": lambda: setup_world_day((176, 196, 210), 0.55),
        "world_night": lambda: setup_world_night((18, 24, 42), 0.25),
        "bloom_night": True,
        "bloom_threshold": 0.85,
        "bloom_intensity": 0.12,
        "bloom_radius": 5.5,
        "blend_name": "era_medieval_t181.blend",
        "fbx_day": "fbx/era_medieval_t181_day.fbx",
        "fbx_night": "fbx/era_medieval_t181_night.fbx",
    }


def build_industrial_scene(out_dir: Path):
    col_day = ensure_collection("DayKit")
    col_night = ensure_collection("NightKit")
    col_vd = ensure_collection("DayVignette")
    col_vn = ensure_collection("NightVignette")
    col_g = ensure_collection("Ground")

    builders = [
        ("brick_townhouse", "砖砌联排屋_老虎窗", lambda n, night: build_brick_townhouse(n, night)),
        ("factory", "砖厂_大烟囱", lambda n, night: build_factory(n, night)),
        ("cooling_tower", "冷却塔", lambda n, night: build_cooling_tower(n, night)),
        ("tanks", "储罐与筒仓", lambda n, night: build_tanks(n, night)),
        ("warehouse", "仓库", lambda n, night: build_warehouse(n, night)),
        ("truss_bridge", "红钢桁架桥段", lambda n, night: build_truss_bridge(n)),
    ]
    kit_day, kit_night, catalog, stats_models = [], [], [], []
    x = 0
    spans = [14, 32, 24, 18, 22, 30]
    for (key, label, fn), span in zip(builders, spans):
        od = fn(f"{key}_day", False)
        on = fn(f"{key}_night", True)
        place(od, x, 0, col_day)
        place(on, x, 0, col_night)
        kit_day.append(od)
        kit_night.append(on)
        catalog.append((key, label, od, on))
        stats_models.append({"name": key, "label": label, "triangles": count_tris(od)})
        x += span

    lookup_d = {k: od for k, label, od, on in catalog}
    lookup_n = {k: on for k, label, od, on in catalog}

    def inst(key, x, y, rz, col_d, col_n, bucket_d, bucket_n, z=0.0):
        d = lookup_d[key].copy(); d.data = lookup_d[key].data; d.name = f"v_{key}_{len(bucket_d)}_day"
        n = lookup_n[key].copy(); n.data = lookup_n[key].data; n.name = f"v_{key}_{len(bucket_n)}_night"
        bpy.context.collection.objects.link(d); bpy.context.collection.objects.link(n)
        d.location = (x, y, z); n.location = (x, y, z)
        d.rotation_euler[2] = rz; n.rotation_euler[2] = rz
        move_to_collection(d, col_d); move_to_collection(n, col_n)
        bucket_d.append(d); bucket_n.append(n)

    vd, vn = [], []
    oy = 60.0
    inst("brick_townhouse", -18, oy + 8, math.pi + 0.1, col_vd, col_vn, vd, vn)
    inst("brick_townhouse", -10.5, oy + 8.5, math.pi, col_vd, col_vn, vd, vn)
    inst("factory", 8, oy + 10, 0.0, col_vd, col_vn, vd, vn)
    inst("warehouse", 22, oy - 2, -0.2, col_vd, col_vn, vd, vn)
    inst("tanks", -8, oy - 6, 0.3, col_vd, col_vn, vd, vn)
    inst("cooling_tower", 28, oy + 16, 0.0, col_vd, col_vn, vd, vn)
    inst("truss_bridge", 2, oy - 16, 0.05, col_vd, col_vn, vd, vn, z=4.0)

    g1 = make_ground("ground_catalog", 180, 60, [make_mat("gi_cat", COL["ground_ind"])])
    g1.location = (55, 0, -0.02)
    move_to_collection(g1, col_g)
    g2 = make_ground("ground_vignette", 80, 60, [make_mat("gi_vig", COL["ground_ind"])])
    g2.location = (6, oy, -0.02)
    move_to_collection(g2, col_g)

    sun = add_sun("SunDay", 4.8, (1.0, 0.96, 0.9), (math.radians(52), 0, math.radians(35)), 0.16)
    moon = add_sun("MoonNight", 0.32, (0.7, 0.78, 1.0), (math.radians(38), 0, math.radians(-30)), 0.25)
    cam_cat = add_camera("CamCatalog", loc=(60, -80, 48), look_at=(55, 2, 6), lens=26)
    cam_vig = add_camera("CamVignette", loc=(8, oy - 52, 34), look_at=(6, oy + 6, 8), lens=28)

    return {
        "kit_day": kit_day, "kit_night": kit_night,
        "vig_day": vd, "vig_night": vn,
        "grounds_all": [g1, g2], "grounds_cat": [g1], "grounds_vig": [g2],
        "sun": sun, "moon": moon, "cam_cat": cam_cat, "cam_vig": cam_vig,
        "stats": stats_models,
        "world_day": lambda: setup_world_day((170, 190, 206), 0.55),
        "world_night": lambda: setup_world_night((16, 20, 32), 0.22),
        "bloom_night": True,
        "bloom_threshold": 1.0,
        "bloom_intensity": 0.09,
        "bloom_radius": 5.0,
        "blend_name": "era_industrial_t181.blend",
        "fbx_day": "fbx/era_industrial_t181_day.fbx",
        "fbx_night": "fbx/era_industrial_t181_night.fbx",
    }


def build_modern_scene(out_dir: Path):
    col_day = ensure_collection("DayKit")
    col_night = ensure_collection("NightKit")
    col_vd = ensure_collection("DayVignette")
    col_vn = ensure_collection("NightVignette")
    col_g = ensure_collection("Ground")

    builders = [
        ("office_tower", "玻璃办公塔", lambda n, night: build_office_tower(n, night)),
        ("residential", "住宅楼_阳台", lambda n, night: build_residential(n, night)),
        ("eco_tower", "生态绿塔", lambda n, night: build_eco_tower(n, night)),
        ("commercial", "底层商业", lambda n, night: build_commercial(n, night)),
    ]
    kit_day, kit_night, catalog, stats_models = [], [], [], []
    x = 0
    spans = [28, 26, 28, 24]
    for (key, label, fn), span in zip(builders, spans):
        od = fn(f"{key}_day", False)
        on = fn(f"{key}_night", True)
        place(od, x, 0, col_day)
        place(on, x, 0, col_night)
        kit_day.append(od); kit_night.append(on)
        catalog.append((key, label, od, on))
        stats_models.append({"name": key, "label": label, "triangles": count_tris(od)})
        x += span

    lookup_d = {k: od for k, label, od, on in catalog}
    lookup_n = {k: on for k, label, od, on in catalog}

    def inst(key, x, y, rz, col_d, col_n, bucket_d, bucket_n):
        d = lookup_d[key].copy(); d.data = lookup_d[key].data; d.name = f"v_{key}_{len(bucket_d)}_day"
        n = lookup_n[key].copy(); n.data = lookup_n[key].data; n.name = f"v_{key}_{len(bucket_n)}_night"
        bpy.context.collection.objects.link(d); bpy.context.collection.objects.link(n)
        d.location = (x, y, 0); n.location = (x, y, 0)
        d.rotation_euler[2] = rz; n.rotation_euler[2] = rz
        move_to_collection(d, col_d); move_to_collection(n, col_n)
        bucket_d.append(d); bucket_n.append(n)

    vd, vn = [], []
    oy = 80.0
    inst("office_tower", 8, oy + 10, 0.05, col_vd, col_vn, vd, vn)
    inst("residential", -16, oy + 6, math.pi + 0.1, col_vd, col_vn, vd, vn)
    inst("eco_tower", 28, oy + 8, -0.15, col_vd, col_vn, vd, vn)
    inst("commercial", -4, oy - 14, math.pi, col_vd, col_vn, vd, vn)
    inst("commercial", 16, oy - 14, math.pi, col_vd, col_vn, vd, vn)

    g1 = make_ground("ground_catalog", 140, 70, [make_mat("gm_cat", COL["mod_pavement"])])
    g1.location = (40, 0, -0.02)
    move_to_collection(g1, col_g)
    g2 = make_ground("ground_vignette", 80, 70, [make_mat("gm_vig", COL["mod_pavement"])])
    g2.location = (6, oy, -0.02)
    move_to_collection(g2, col_g)
    # simple road strip
    road = make_ground("road", 70, 10, [make_mat("gm_road", (70, 72, 74))])
    road.location = (6, oy - 14, 0.01)
    move_to_collection(road, col_g)

    sun = add_sun("SunDay", 5.0, (1.0, 0.97, 0.92), (math.radians(55), 0, math.radians(30)), 0.12)
    moon = add_sun("MoonNight", 0.22, (0.6, 0.7, 1.0), (math.radians(42), 0, math.radians(-40)), 0.25)
    cam_cat = add_camera("CamCatalog", loc=(40, -90, 55), look_at=(40, 0, 16), lens=26)
    cam_vig = add_camera("CamVignette", loc=(10, oy - 85, 58), look_at=(8, oy + 6, 22), lens=28)

    return {
        "kit_day": kit_day, "kit_night": kit_night,
        "vig_day": vd, "vig_night": vn,
        "grounds_all": [g1, g2, road], "grounds_cat": [g1], "grounds_vig": [g2, road],
        "sun": sun, "moon": moon, "cam_cat": cam_cat, "cam_vig": cam_vig,
        "stats": stats_models,
        "world_day": lambda: setup_world_day((140, 180, 210), 0.7),
        "world_night": lambda: setup_world_night((8, 12, 24), 0.18),
        "bloom_night": True,
        "bloom_threshold": 1.6,
        "bloom_intensity": 0.05,
        "bloom_radius": 4.0,
        "blend_name": "era_modern_t181.blend",
        "fbx_day": "fbx/era_modern_t181_day.fbx",
        "fbx_night": "fbx/era_modern_t181_night.fbx",
    }


def build_cyberpunk_scene(out_dir: Path):
    col_day = ensure_collection("DayKit")
    col_night = ensure_collection("NightKit")
    col_vd = ensure_collection("DayVignette")
    col_vn = ensure_collection("NightVignette")
    col_g = ensure_collection("Ground")

    builders = [
        ("megatower", "霓虹巨塔", lambda n, night: build_megatower(n, night)),
        ("billboard", "广告牌大楼", lambda n, night: build_billboard_building(n, night)),
        ("bridge", "立体城桥段", lambda n, night: build_arcology_bridge(n, night)),
        ("corp_hq", "企业总部_徽标", lambda n, night: build_corp_hq(n, night)),
    ]
    kit_day, kit_night, catalog, stats_models = [], [], [], []
    x = 0
    spans = [36, 24, 36, 36]
    for (key, label, fn), span in zip(builders, spans):
        od = fn(f"{key}_day", False)
        on = fn(f"{key}_night", True)
        place(od, x, 0, col_day)
        place(on, x, 0, col_night)
        kit_day.append(od); kit_night.append(on)
        catalog.append((key, label, od, on))
        stats_models.append({"name": key, "label": label, "triangles": count_tris(od)})
        x += span

    lookup_d = {k: od for k, label, od, on in catalog}
    lookup_n = {k: on for k, label, od, on in catalog}

    def inst(key, x, y, rz, col_d, col_n, bucket_d, bucket_n, z=0.0):
        d = lookup_d[key].copy(); d.data = lookup_d[key].data; d.name = f"v_{key}_{len(bucket_d)}_day"
        n = lookup_n[key].copy(); n.data = lookup_n[key].data; n.name = f"v_{key}_{len(bucket_n)}_night"
        bpy.context.collection.objects.link(d); bpy.context.collection.objects.link(n)
        d.location = (x, y, z); n.location = (x, y, z)
        d.rotation_euler[2] = rz; n.rotation_euler[2] = rz
        move_to_collection(d, col_d); move_to_collection(n, col_n)
        bucket_d.append(d); bucket_n.append(n)

    vd, vn = [], []
    oy = 90.0
    inst("megatower", 16, oy + 16, 0.1, col_vd, col_vn, vd, vn)
    inst("corp_hq", -20, oy + 10, math.pi - 0.1, col_vd, col_vn, vd, vn)
    inst("billboard", -6, oy - 8, math.pi + 0.15, col_vd, col_vn, vd, vn)
    inst("bridge", 8, oy - 4, 0.0, col_vd, col_vn, vd, vn, z=16.0)

    g1 = make_ground("ground_catalog", 160, 80, [make_mat("gc_cat", COL["ground_cy"])])
    g1.location = (50, 0, -0.02)
    move_to_collection(g1, col_g)
    g2 = make_ground("ground_vignette", 90, 70, [make_mat("gc_vig", COL["ground_cy"])])
    g2.location = (0, oy, -0.02)
    move_to_collection(g2, col_g)

    sun = add_sun("SunDay", 3.8, (1.0, 0.92, 0.82), (math.radians(35), 0, math.radians(50)), 0.2)
    moon = add_sun("MoonNight", 0.18, (0.5, 0.7, 1.0), (math.radians(30), 0, math.radians(-20)), 0.3)
    cam_cat = add_camera("CamCatalog", loc=(50, -95, 50), look_at=(50, 0, 14), lens=26)
    cam_vig = add_camera("CamVignette", loc=(14, oy - 88, 40), look_at=(2, oy + 12, 22), lens=26)

    return {
        "kit_day": kit_day, "kit_night": kit_night,
        "vig_day": vd, "vig_night": vn,
        "grounds_all": [g1, g2], "grounds_cat": [g1], "grounds_vig": [g2],
        "sun": sun, "moon": moon, "cam_cat": cam_cat, "cam_vig": cam_vig,
        "stats": stats_models,
        "world_day": lambda: setup_world_day((160, 175, 185), 0.5),
        "world_night": lambda: setup_world_night((6, 10, 22), 0.16),
        "bloom_night": True,
        "bloom_threshold": 1.4,
        "bloom_intensity": 0.10,
        "bloom_radius": 5.0,
        "blend_name": "era_cyberpunk_t181.blend",
        "fbx_day": "fbx/era_cyberpunk_t181_day.fbx",
        "fbx_night": "fbx/era_cyberpunk_t181_night.fbx",
    }


ERA_BUILDERS = {
    "中世纪": build_medieval_scene,
    "工业时代": build_industrial_scene,
    "现代": build_modern_scene,
    "赛博朋克": build_cyberpunk_scene,
}


def run_era(era: str):
    out_dir = OUT_BASE / era
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "fbx").mkdir(exist_ok=True)
    (out_dir / "renders").mkdir(exist_ok=True)

    reset_scene()
    scene = bpy.context.scene
    setup_eevee(scene, bloom=True)  # defaults overwritten after build via info

    info = ERA_BUILDERS[era](out_dir)
    setup_eevee(
        scene,
        bloom=info.get("bloom_night", True),
        bloom_threshold=info.get("bloom_threshold", 1.2),
        bloom_intensity=info.get("bloom_intensity", 0.08),
        bloom_radius=info.get("bloom_radius", 5.0),
    )
    stats, stats_path = write_stats(out_dir, info["stats"])

    blend_path = out_dir / info["blend_name"]
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))

    export_fbx(out_dir / info["fbx_day"], info["kit_day"])
    export_fbx(out_dir / info["fbx_night"], info["kit_night"])

    renders = out_dir / "renders"
    all_day = info["kit_day"] + info["vig_day"]
    all_night = info["kit_night"] + info["vig_night"]

    render_still(renders / "catalog_day.png", info["cam_cat"], info["kit_day"], all_night + info["vig_day"],
                 info["world_day"], info["sun"], info["moon"], True, info["grounds_cat"], info["grounds_all"])
    render_still(renders / "catalog_night.png", info["cam_cat"], info["kit_night"], all_day + info["vig_night"],
                 info["world_night"], info["sun"], info["moon"], False, info["grounds_cat"], info["grounds_all"])
    render_still(renders / "vignette_day.png", info["cam_vig"], info["vig_day"], all_night + info["kit_day"],
                 info["world_day"], info["sun"], info["moon"], True, info["grounds_vig"], info["grounds_all"])
    render_still(renders / "vignette_night.png", info["cam_vig"], info["vig_night"], all_day + info["kit_night"],
                 info["world_night"], info["sun"], info["moon"], False, info["grounds_vig"], info["grounds_all"])

    bpy.ops.wm.save_mainfile()
    print("DONE ERA", era, blend_path)
    for m in info["stats"]:
        print(f"  {m['label']}: {m['triangles']} tris")
    return stats


def main():
    eras = argv_eras()
    print("Building eras:", eras)
    for era in eras:
        print("=" * 60)
        print("ERA", era)
        run_era(era)
    print("ALL DONE")


if __name__ == "__main__":
    main()
