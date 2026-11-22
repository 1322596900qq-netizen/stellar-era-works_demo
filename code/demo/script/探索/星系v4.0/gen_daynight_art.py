# -*- coding: utf-8 -*-
"""Generate schematic PNGs for 星系 v4.0 day/night delivery."""
from __future__ import annotations

import math
import os

from PIL import Image, ImageDraw

# .../code/demo/script/探索/星系v4.0 -> repo root = 5 levels up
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
        "星系v4.0",
    )
)


def sphere(draw, cx, cy, r, sun_az=0.35, mode="lit"):
    for y in range(-r, r + 1):
        for x in range(-r, r + 1):
            if x * x + y * y > r * r:
                continue
            nz = math.sqrt(max(0.0, 1.0 - (x * x + y * y) / (r * r)))
            nx, ny = x / r, -y / r
            sx, sy, sz = math.cos(sun_az), 0.05, math.sin(sun_az) + 0.6
            sl = math.sqrt(sx * sx + sy * sy + sz * sz)
            sx, sy, sz = sx / sl, sy / sl, sz / sl
            ndl = nx * sx + ny * sy + nz * sz
            if ndl >= 0.22:
                lit = 1.0
            elif ndl < -0.02:
                lit = max(0.0, (ndl + 0.15) / 0.13) * 0.15
            else:
                lit = max(0.0, min(1.0, (ndl + 0.02) / 0.24))
            dusk = max(0.0, 1.0 - abs(ndl) / 0.28) * (1.0 - max(0.0, min(1.0, ndl * 4.0)))
            if mode == "false":
                day = (90, 210, 70)
                night = (15, 25, 70)
                dus = (240, 120, 45)
                t = max(0.0, min(1.0, lit))
                c = [int(night[i] * (1 - t) + day[i] * t) for i in range(3)]
                c = [int(c[i] * (1 - dusk * 0.95) + dus[i] * dusk * 0.95) for i in range(3)]
            else:
                base = (70, 170, 55)
                night = (8, 12, 28)
                dus = (180, 90, 40)
                t = max(0.12, min(1.0, 0.12 + 0.88 * lit))
                c = [int(night[i] * (1 - t) + base[i] * t) for i in range(3)]
                c = [
                    int(c[i] * (1 - dusk * 0.55) + dus[i] * dusk * 0.55) for i in range(3)
                ]
            draw.point((cx + x, cy + y), fill=tuple(max(0, min(255, v)) for v in c))


def axis(draw, cx, cy, r, tilt=0.4):
    dx, dy = math.sin(tilt) * r * 1.25, -math.cos(tilt) * r * 1.25
    draw.line([(cx - dx, cy - dy), (cx + dx, cy + dy)], fill=(255, 70, 55), width=3)
    draw.ellipse([cx + dx - 4, cy + dy - 4, cx + dx + 4, cy + dy + 4], fill=(255, 80, 60))
    draw.ellipse([cx - dx - 4, cy - dy - 4, cx - dx + 4, cy - dy + 4], fill=(70, 120, 255))


def main():
    os.makedirs(OUT, exist_ok=True)

    im = Image.new("RGB", (900, 520), (0, 0, 0))
    d = ImageDraw.Draw(im)
    sphere(d, 280, 270, 180, sun_az=0.2, mode="false")
    axis(d, 280, 270, 180, tilt=0.41)
    d.text((480, 80), "Day/Night Layer (falsecolor)", fill=(230, 230, 235))
    d.text((480, 120), "Green = Day", fill=(90, 210, 70))
    d.text((480, 150), "Orange = Dusk", fill=(240, 120, 45))
    d.text((480, 180), "Blue = Night", fill=(80, 110, 200))
    d.text((480, 230), "Red line = Rotation axis", fill=(255, 90, 70))
    d.text((480, 270), "Lon0 local solar time HUD", fill=(200, 200, 210))
    d.text((480, 320), "Sun FIXED in world", fill=(255, 200, 120))
    d.text((480, 350), "Player is NOT the light", fill=(200, 200, 210))
    im.save(os.path.join(OUT, "04_daynight_layer_axis.png"))

    im2 = Image.new("RGB", (900, 520), (0, 0, 0))
    d2 = ImageDraw.Draw(im2)
    sphere(d2, 250, 270, 170, sun_az=0.15, mode="lit")
    sphere(d2, 650, 270, 170, sun_az=0.15 + 1.2, mode="lit")
    d2.text((40, 40), "Overlay OFF: real day/night + terminator", fill=(230, 230, 235))
    d2.text((80, 460), "Rotate planet: lit face stays on SUN side", fill=(200, 200, 210))
    d2.text((520, 460), "Same sun, different yaw", fill=(200, 200, 210))
    im2.save(os.path.join(OUT, "05_terminator_overlay_off.png"))

    readme = """# 星系 v4.0 验收图（探索，未定稿）

示意伪太阳平行光下的半球受光、昼夜图假彩色、自转轴与关闭昼夜图后的晨昏线。

| 文件 | 说明 |
|------|------|
| `01_hemisphere_pseudo_sun.png` | 平行光下半球受光 + 晨昏线 |
| `02_spin_phase0.png` | 自转相位 0 |
| `03_spin_phase025.png` | 自转相位 0.25（晨昏线移动） |
| `04_daynight_layer_axis.png` | 昼夜图假彩色（绿/橙/蓝）+ 自转轴 |
| `05_terminator_overlay_off.png` | 关闭昼夜图后仍可见昼夜与交替带 |

操作：Demo4 左下「昼夜图」（在「资源层」上方）；键 `1`～`5` 调倍速；`N` 归北（保留 23.44° 倾角）。旋转星球时太阳方向固定在世界空间，玩家不是光源。
"""
    with open(os.path.join(OUT, "README.md"), "w", encoding="utf-8") as f:
        f.write(readme)
    print("wrote", OUT)


if __name__ == "__main__":
    main()
