# -*- coding: utf-8 -*-
"""Schematic previews for v4.1 (real lighting night, terminator, sunset)."""
from __future__ import annotations

import math
import os

from PIL import Image, ImageDraw

OUT = os.path.normpath(
    os.path.join(os.path.dirname(__file__), "..", "..", "..", "..", "..", "art", "探索", "星系v4.1")
)


def shade_color(base, ndl):
    shade = max(0.0, min(1.0, (ndl + 0.10) / 0.32))
    shade = shade * shade * (3 - 2 * shade)
    dusk = max(0.0, 1.0 - abs(ndl) / 0.42) ** 2
    dusk_w = dusk * (1.0 - max(0.0, min(1.0, ndl * 2.8)))
    # night = dim same hue (no blue lid)
    c = [int(base[i] * (0.03 + 0.97 * shade)) for i in range(3)]
    warm = (int(base[0] * 1.45), int(base[1] * 0.68), int(base[2] * 0.32))
    c = [int(c[i] * (1 - dusk_w * 0.75) + warm[i] * shade * dusk_w * 0.75) for i in range(3)]
    return tuple(max(0, min(255, v)) for v in c)


def draw_sphere(draw, cx, cy, r, sun_az, base=(70, 165, 55)):
    sx, sy, sz = math.cos(sun_az), 0.08, math.sin(sun_az)
    sl = math.sqrt(sx * sx + sy * sy + sz * sz)
    sx, sy, sz = sx / sl, sy / sl, sz / sl
    for y in range(-r, r + 1):
        for x in range(-r, r + 1):
            if x * x + y * y > r * r:
                continue
            nz = math.sqrt(max(0.0, 1.0 - (x * x + y * y) / float(r * r)))
            ndl = (x / r) * sx + (-y / r) * sy + nz * sz
            draw.point((cx + x, cy + y), fill=shade_color(base, ndl))


def long_shadow_scene(path):
    im = Image.new("RGB", (960, 540), (18, 22, 40))
    d = ImageDraw.Draw(im)
    # ground gradient dusk
    for y in range(260, 540):
        t = (y - 260) / 280.0
        col = (int(40 + 30 * t), int(55 + 20 * t), int(35 + 10 * t))
        d.line([(0, y), (960, y)], fill=col)
    # sky sunset
    for y in range(0, 260):
        t = y / 260.0
        col = (
            int(255 * (1 - t) + 30 * t),
            int(120 * (1 - t) + 40 * t),
            int(40 * (1 - t) + 70 * t),
        )
        d.line([(0, y), (960, y)], fill=col)
    # sun disk
    d.ellipse([780, 180, 820, 220], fill=(255, 210, 120))
    # trees + long shadows toward right-down (away from sun left)
    for i, x in enumerate((180, 260, 340, 420, 500)):
        top = 320 - (i % 3) * 8
        d.polygon([(x, top), (x - 18, 400), (x + 18, 400)], fill=(25, 70, 30))
        # long shadow
        d.polygon(
            [(x - 8, 400), (x + 8, 400), (x + 140, 520), (x + 100, 520)],
            fill=(12, 18, 10),
        )
    d.text((24, 16), "v4.1 terminator long shadow (schematic)", fill=(240, 230, 210))
    im.save(path)


def main():
    os.makedirs(OUT, exist_ok=True)

    im = Image.new("RGB", (900, 520), (0, 0, 0))
    d = ImageDraw.Draw(im)
    draw_sphere(d, 280, 270, 180, sun_az=0.55)
    d.text((500, 80), "01 Day hemisphere", fill=(230, 230, 230))
    d.text((500, 120), "Real shade, not falsecolor lid", fill=(180, 180, 190))
    im.save(os.path.join(OUT, "preview_01_day.png"))

    im = Image.new("RGB", (900, 520), (0, 0, 0))
    d = ImageDraw.Draw(im)
    draw_sphere(d, 280, 270, 180, sun_az=0.55 + math.pi)
    d.text((500, 80), "02 Night = no light", fill=(230, 230, 230))
    d.text((500, 120), "Same land hue, dimmed", fill=(180, 180, 190))
    im.save(os.path.join(OUT, "preview_02_night.png"))

    im = Image.new("RGB", (900, 520), (0, 0, 0))
    d = ImageDraw.Draw(im)
    draw_sphere(d, 280, 270, 180, sun_az=0.05)
    d.text((500, 80), "03 Terminator", fill=(230, 230, 230))
    d.text((500, 120), "Warm dusk band + shade", fill=(180, 180, 190))
    im.save(os.path.join(OUT, "preview_03_terminator.png"))

    long_shadow_scene(os.path.join(OUT, "preview_04_long_shadow.png"))

    # sunset sky schematic
    im = Image.new("RGB", (960, 540), (0, 0, 0))
    d = ImageDraw.Draw(im)
    for y in range(540):
        t = y / 540.0
        if t < 0.55:
            u = t / 0.55
            col = (int(255 - 80 * u), int(90 + 40 * u), int(30 + 90 * u))
        else:
            u = (t - 0.55) / 0.45
            col = (int(40 + 30 * u), int(70 + 40 * u), int(35 + 20 * u))
        d.line([(0, y), (960, y)], fill=col)
    d.ellipse([700, 200, 760, 260], fill=(255, 200, 90))
    d.text((24, 16), "05 Surface sunset sky (schematic)", fill=(255, 240, 220))
    im.save(os.path.join(OUT, "preview_05_sunset_sky.png"))
    print("wrote", OUT)


if __name__ == "__main__":
    main()
