# -*- coding: utf-8 -*-
"""数字孪生 v3.10：平原三季树木画廊预览（与 C# 拓扑参数平行）。"""
from __future__ import annotations

import math
import os
import random

from PIL import Image, ImageDraw, ImageFont

def load_font(size=16):
    candidates = [
        r"C:\Windows\Fonts\msyh.ttc",
        r"C:\Windows\Fonts\simhei.ttf",
        r"C:\Windows\Fonts\simsun.ttc",
        r"C:\Windows\Fonts\arial.ttf",
    ]
    for p in candidates:
        if os.path.isfile(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                continue
    return ImageFont.load_default()


FONT = None
FONT_SM = None

OUT = os.path.normpath(
    os.path.join(
        os.path.dirname(__file__),
        "..",
        "..",
        "..",
        "..",
        "..",
        "art",
        "探索",
        "数字孪生v3.10",
    )
)

# id, zh, latin, base_h, evergreen, biome, topology, spring_rgb, autumn_rgb, trunk_rgb
SPECIES = [
    ("PineOil", "油松", "Pinus tabuliformis", 20, True, "山地", "pineLayers", (56, 107, 51), (56, 107, 51), (89, 56, 31)),
    ("Spruce", "云杉", "Picea asperata", 28, True, "山地", "spruce", (46, 97, 71), (46, 97, 71), (82, 61, 41)),
    ("Birch", "白桦", "Betula platyphylla", 20, False, "山地/平原", "birch", (115, 158, 71), (199, 158, 46), (217, 217, 209)),
    ("Oak", "蒙古栎", "Quercus mongolica", 20, False, "平原/丘陵", "oak", (71, 122, 46), (140, 82, 26), (71, 46, 26)),
    ("Maple", "元宝枫", "Acer truncatum", 12, False, "平原", "maple", (77, 140, 56), (199, 46, 31), (77, 46, 26)),
    ("Poplar", "毛白杨", "Populus tomentosa", 25, False, "平原", "poplar", (102, 148, 64), (184, 140, 38), (140, 122, 102)),
    ("Willow", "垂柳", "Salix babylonica", 14, False, "河岸/平原", "willow", (107, 153, 56), (166, 122, 31), (89, 64, 36)),
    ("EuphratesPoplar", "胡杨", "Populus euphratica", 15, False, "沙漠绿洲", "twisted", (122, 148, 56), (179, 115, 31), (107, 77, 46)),
    ("Acacia", "金合欢", "Acacia spp.", 12, True, "沙漠边缘", "flatTop", (102, 140, 46), (102, 140, 46), (97, 71, 36)),
    ("Ginkgo", "银杏", "Ginkgo biloba", 25, False, "平原", "ginkgo", (89, 140, 51), (230, 184, 31), (102, 82, 56)),
]


def shade(rgb, k):
    return tuple(max(0, min(255, int(c * k))) for c in rgb)


def draw_cylinder(d, cx, y0, y1, r, col):
    d.ellipse([cx - r, y1 - r * 0.35, cx + r, y1 + r * 0.35], fill=shade(col, 1.05))
    d.rectangle([cx - r, y0, cx + r, y1], fill=col)
    d.ellipse([cx - r, y0 - r * 0.35, cx + r, y0 + r * 0.35], fill=shade(col, 0.9))


def draw_cone(d, cx, base_y, tip_y, r, col):
    d.polygon([(cx, tip_y), (cx - r, base_y), (cx + r, base_y)], fill=col)
    d.ellipse([cx - r, base_y - r * 0.25, cx + r, base_y + r * 0.25], fill=shade(col, 0.85))


def draw_flat_top(d, cx, y, r, thick, col):
    d.ellipse([cx - r, y - thick, cx + r, y + thick * 0.2], fill=col)
    d.rectangle([cx - int(r * 0.9), y - thick * 0.5, cx + int(r * 0.9), y], fill=shade(col, 0.9))


def draw_droops(d, cx, y, r, drop, col, n=8):
    for i in range(n):
        a = i / n * math.pi * 2
        x1 = cx + math.cos(a) * r * 0.35
        x2 = cx + math.cos(a) * r
        d.line([(x1, y), (x2, y + drop)], fill=col, width=2)


def foliage_amount(evergreen, season):
    if season == "winter" and not evergreen:
        return 0.05
    if season == "autumn" and not evergreen:
        return 0.55
    if season == "winter" and evergreen:
        return 0.9
    return 1.0


def leaf_color(sp, season):
    if season == "autumn" and not sp[4]:
        return sp[8]
    return sp[7]


def draw_tree(d, cx, ground_y, sp, season, scale=1.0):
    _id, zh, latin, base_h, evergreen, biome, topo, spring, autumn, trunk = sp
    h = base_h * 0.55 * scale  # gallery compress
    px_h = h * 8.5
    top = ground_y - px_h
    trunk_r = max(3, int(base_h * 0.22 * scale))
    fol = foliage_amount(evergreen, season)
    leaf = leaf_color(sp, season)
    canopy = 1.0

    # trunk height fraction by topology
    if topo in ("pineLayers", "spruce"):
        trunk_top = ground_y - px_h * 0.20
    elif topo == "poplar":
        trunk_top = ground_y - px_h * 0.70
    elif topo == "birch":
        trunk_top = ground_y - px_h * 0.60
    else:
        trunk_top = ground_y - px_h * 0.48

    draw_cylinder(d, cx, trunk_top, ground_y, trunk_r, trunk)

    if fol < 0.15 and not evergreen:
        # bare twigs
        for i in range(6):
            a = i / 6 * math.pi * 2
            d.line(
                [(cx, trunk_top), (cx + math.cos(a) * 18, trunk_top - 22)],
                fill=trunk,
                width=2,
            )
        return

    r_scale = 0.35 + 0.65 * fol
    if topo == "pineLayers":
        draw_cone(d, cx, ground_y - px_h * 0.55, ground_y - px_h * 0.95, int(28 * canopy * r_scale), leaf)
        draw_cone(d, cx, ground_y - px_h * 0.38, ground_y - px_h * 0.72, int(36 * canopy * r_scale), shade(leaf, 0.95))
        draw_cone(d, cx, ground_y - px_h * 0.22, ground_y - px_h * 0.55, int(42 * canopy * r_scale), shade(leaf, 0.9))
    elif topo == "spruce":
        for i in range(5):
            y0 = ground_y - px_h * (0.18 + i * 0.14)
            tip = y0 - px_h * 0.18
            rr = int((48 - i * 7) * r_scale)
            draw_cone(d, cx, y0, tip, rr, shade(leaf, 1 - i * 0.04))
    elif topo == "willow":
        draw_cone(d, cx, ground_y - px_h * 0.55, top + 8, int(40 * r_scale), leaf)
        draw_droops(d, cx, ground_y - px_h * 0.55, 38 * r_scale, 40, leaf)
    elif topo == "flatTop":
        draw_flat_top(d, cx, ground_y - px_h * 0.55, int(42 * r_scale), 18, leaf)
    elif topo == "twisted":
        bend = 10
        draw_cone(d, cx + bend, ground_y - px_h * 0.45, top + 10, int(30 * r_scale), leaf)
        draw_cone(d, cx - bend // 2, ground_y - px_h * 0.58, ground_y - px_h * 0.85, int(24 * r_scale), shade(leaf, 0.9))
    elif topo == "poplar":
        draw_cone(d, cx, ground_y - px_h * 0.72, top, int(22 * r_scale), leaf)
    elif topo == "oak":
        draw_cone(d, cx, ground_y - px_h * 0.42, top + 5, int(48 * r_scale), leaf)
        draw_cone(d, cx, ground_y - px_h * 0.58, ground_y - px_h * 0.88, int(38 * r_scale), shade(leaf, 0.92))
    elif topo == "maple":
        draw_cone(d, cx, ground_y - px_h * 0.42, top, int(40 * r_scale), leaf)
    elif topo == "birch":
        draw_cone(d, cx, ground_y - px_h * 0.55, top, int(28 * r_scale), leaf)
    else:  # ginkgo
        draw_cone(d, cx, ground_y - px_h * 0.48, top, int(34 * r_scale), leaf)
        draw_cone(d, cx, ground_y - px_h * 0.68, ground_y - px_h * 0.92, int(22 * r_scale), shade(leaf, 0.9))


def draw_litter(d, w, ground_y, n=180):
    rng = random.Random(42)
    for _ in range(n):
        x = rng.randint(40, w - 40)
        z = rng.randint(ground_y - 8, ground_y + 55)
        s = rng.randint(3, 8)
        col = (rng.randint(150, 200), rng.randint(80, 140), rng.randint(20, 50))
        d.ellipse([x - s, z - s // 2, x + s, z + s // 2], fill=col)


def draw_scene(path, season, title):
    global FONT, FONT_SM
    if FONT is None:
        FONT = load_font(20)
        FONT_SM = load_font(14)
    w, h = 1600, 700
    if season == "winter":
        sky = (184, 204, 230)
        ground = (230, 237, 245)
    elif season == "autumn":
        sky = (158, 179, 199)
        ground = (115, 92, 46)
    else:
        sky = (140, 184, 230)
        ground = (71, 122, 56)

    im = Image.new("RGB", (w, h), sky)
    d = ImageDraw.Draw(im)
    # ground
    d.rectangle([0, 420, w, h], fill=ground)
    if season == "winter":
        for y in range(420, h):
            t = (y - 420) / (h - 420)
            col = (
                int(230 + 15 * t),
                int(237 + 10 * t),
                int(245),
            )
            d.line([(0, y), (w, y)], fill=col)
    if season == "autumn":
        draw_litter(d, w, 430)

    ground_y = 430
    n = len(SPECIES)
    margin = 70
    span = w - 2 * margin
    for i, sp in enumerate(SPECIES):
        cx = margin + int((i + 0.5) * span / n)
        draw_tree(d, cx, ground_y, sp, season, scale=1.0)
        label = f"{i+1}.{sp[1]}"
        biome = sp[5]
        ink = (30, 30, 30) if season != "winter" else (40, 50, 60)
        ink2 = (60, 60, 60) if season != "winter" else (70, 80, 90)
        d.text((cx - 28, ground_y + 12), label, fill=ink, font=FONT_SM)
        d.text((cx - 36, ground_y + 30), biome, fill=ink2, font=FONT_SM)

    d.text((24, 16), title, fill=(20, 30, 40), font=FONT)
    d.text(
        (24, 44),
        "v3.10 procedural trees · 10 species · plain gallery (no planet)",
        fill=(40, 50, 60),
        font=FONT_SM,
    )
    im.save(path)
    print("saved", path)


def main():
    os.makedirs(OUT, exist_ok=True)
    draw_scene(
        os.path.join(OUT, "preview_01_spring_summer.png"),
        "spring",
        "春夏 · 满叶（常绿针叶 + 落叶青绿）",
    )
    draw_scene(
        os.path.join(OUT, "preview_02_autumn_litter.png"),
        "autumn",
        "秋 · 秋色叶 + 地面落叶（松/云杉/金合欢仍绿）",
    )
    draw_scene(
        os.path.join(OUT, "preview_03_winter_snow.png"),
        "winter",
        "冬 · 雪地 + 落叶种近秃（松/云杉/金合欢不枯）",
    )


if __name__ == "__main__":
    main()
