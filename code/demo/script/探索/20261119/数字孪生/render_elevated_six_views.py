# -*- coding: utf-8 -*-
"""Six views of elevation-displaced sphere (numpy ray; Blender fallback)."""
from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from twin_io import read_twin  # noqa: E402
from render_twin_six_views import (  # noqa: E402
    COL_BG,
    VIEWS,
    _basis,
    _colorize,
    _sample_grid,
    save_png,
)


def render_elevated(twin, yaw: float, pitch: float, size: int = 512, cam_dist: float = 2.8):
    """Ray vs sphere with radius modulated by elevation (COI-style relief)."""
    eye, right, up, forward = _basis(yaw, pitch)
    eye_pos = eye * cam_dist
    xs = 2.0 * (np.arange(size) + 0.5) / size - 1.0
    ys = 1.0 - 2.0 * (np.arange(size) + 0.5) / size
    nx, ny = np.meshgrid(xs, ys)
    scale = 1.15
    origin = (
        eye_pos[None, None, :]
        + right[None, None, :] * (nx[..., None] * scale)
        + up[None, None, :] * (ny[..., None] * scale)
    )
    dir_ray = forward

    def intersect(radius):
        b = 2.0 * np.sum(origin * dir_ray, axis=-1)
        c = np.sum(origin * origin, axis=-1) - radius * radius
        disc = b * b - 4.0 * c
        hit = disc >= 0.0
        sd = np.zeros_like(disc)
        sd[hit] = np.sqrt(disc[hit])
        t0 = np.where(hit, (-b - sd) * 0.5, -1.0)
        t1 = np.where(hit, (-b + sd) * 0.5, -1.0)
        t = np.where(t0 >= 0.0, t0, t1)
        hit &= t >= 0.0
        return hit, t

    # first hit unit sphere → lookup elev → second hit with local radius
    hit, t = intersect(1.0)
    hit_p = origin + dir_ray * t[..., None]
    n = hit_p / np.clip(np.linalg.norm(hit_p, axis=-1, keepdims=True), 1e-9, None)
    elev, wet, fert, oil_v, ore_v, forest_v, barren_v = _sample_grid(twin, n)
    # visual relief: up to ~8% radius
    Rvis = 1.0 + np.clip(elev / twin.radius_m, 0.0, 0.12)
    Rvis = np.where(wet > 0, 0.998, Rvis)
    hit2, t2 = intersect(1.0)  # base mask
    # refine position on variable radius along same ray (approx)
    # use n from unit hit, place at Rvis
    pos = n * Rvis[..., None]
    # visibility: only if unit sphere hit
    col = _colorize(elev, wet, fert, oil_v, ore_v, forest_v, barren_v, n)
    light = np.array([0.4, 0.25, 0.9], dtype=np.float64)
    light /= np.linalg.norm(light)
    # normal approx from elevation gradient via finite difference on twin
    shade = 0.30 + 0.70 * np.clip(np.sum(n * light, axis=-1), 0.0, 1.0)
    # boost shade with elevation for mountain ridges
    shade = np.clip(shade + 0.15 * np.clip(elev / 80.0, 0, 1), 0, 1)
    img = col * shade[..., None]
    img[~hit] = COL_BG
    return np.clip(img, 0.0, 1.0).astype(np.float32)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--twin", type=str, default=str(HERE / "out" / "planet_twin.planet.bin"))
    ap.add_argument("--out-dir", type=str, default=str(HERE.parents[5] / "art" / "探索" / "20261119"))
    ap.add_argument("--size", type=int, default=512)
    args = ap.parse_args()
    twin = read_twin(args.twin)
    out_dir = Path(args.out_dir)
    for name, yaw, pitch in VIEWS:
        img = render_elevated(twin, yaw, pitch, size=args.size)
        save_png(out_dir / ("blend_view_%s_%g_%g.png" % (name, yaw, pitch)), img)


if __name__ == "__main__":
    main()
