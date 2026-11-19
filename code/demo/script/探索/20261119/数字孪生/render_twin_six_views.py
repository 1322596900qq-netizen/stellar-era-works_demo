# -*- coding: utf-8 -*-
"""Render 6 resource preview images from PlanetTwin (no Blender)."""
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

COL_WATER = np.array([0.15, 0.35, 0.85], dtype=np.float32)
COL_MOUNTAIN = np.array([0.45, 0.45, 0.48], dtype=np.float32)
COL_BARREN = np.array([0.62, 0.45, 0.28], dtype=np.float32)
COL_FERTILE = np.array([0.35, 0.62, 0.28], dtype=np.float32)
COL_OIL = np.array([0.05, 0.05, 0.05], dtype=np.float32)
COL_ORE = np.array([0.55, 0.20, 0.75], dtype=np.float32)
COL_FOREST = np.array([0.05, 0.35, 0.12], dtype=np.float32)
COL_BG = np.array([0.08, 0.09, 0.12], dtype=np.float32)

VIEWS = [
    ("front", 0.0, 0.0),
    ("left", -90.0, 0.0),
    ("right", 90.0, 0.0),
    ("back", 180.0, 0.0),
    ("top", 0.0, 90.0),
    ("bottom", 0.0, -90.0),
]


def _basis(yaw_deg: float, pitch_deg: float):
    yaw = math.radians(yaw_deg)
    pitch = math.radians(pitch_deg)
    cp = math.cos(pitch)
    eye = np.array([cp * math.cos(yaw), cp * math.sin(yaw), math.sin(pitch)], dtype=np.float64)
    eye /= np.linalg.norm(eye)
    forward = -eye
    up_ref = np.array([0.0, 0.0, 1.0], dtype=np.float64)
    if abs(np.dot(forward, up_ref)) > 0.95:
        up_ref = np.array([0.0, 1.0, 0.0], dtype=np.float64)
    right = np.cross(forward, up_ref)
    right /= np.linalg.norm(right)
    up = np.cross(right, forward)
    up /= np.linalg.norm(up)
    return eye, right, up, forward


def _sample_grid(twin, nxyz):
    """nxyz: (..., 3) unit dirs → field stacks."""
    x, y, z = nxyz[..., 0], nxyz[..., 1], nxyz[..., 2]
    lat = np.degrees(np.arcsin(np.clip(z, -1.0, 1.0)))
    lon = np.degrees(np.arctan2(y, x))
    res_u, res_v = twin.res_u, twin.res_v
    u = (np.floor((lon + 180.0) / 360.0 * res_u).astype(np.int64)) % res_u
    v = np.floor((lat + 90.0) / 180.0 * (res_v - 1)).astype(np.int64)
    v = np.clip(v, 0, res_v - 1)
    shore = getattr(twin, "shore", None)
    if shore is None:
        shore = np.zeros_like(twin.water)
    return (
        twin.elevation[v, u],
        twin.water[v, u],
        twin.fertility[v, u],
        twin.oil[v, u],
        twin.ore[v, u],
        twin.forest[v, u],
        twin.barren[v, u],
        shore[v, u],
    )


def _colorize(elev, wet, fert, oil_v, ore_v, forest_v, barren_v, nxyz, shore=None, mountain_h=28.0):
    shape = elev.shape
    col = np.zeros(shape + (3,), dtype=np.float32)
    land = wet == 0
    col[~land] = COL_WATER

    fert_f = fert.astype(np.float32) / 255.0
    barren_f = barren_v.astype(np.float32) / 255.0
    base = COL_BARREN * (1.0 - fert_f[..., None]) + COL_FERTILE * fert_f[..., None]
    use_barren = land & (barren_v > fert) & (barren_v > 80)
    base[use_barren] = COL_BARREN
    use_fert = land & (fert > 140) & ~use_barren
    base[use_fert] = COL_FERTILE
    col[land] = base[land]
    if shore is not None:
        sw = shore.astype(np.float32) / 255.0
        shore_m = land & (sw > 0.15)
        sand = np.array([0.86, 0.74, 0.48], dtype=np.float32)
        col[shore_m] = col[shore_m] * (1.0 - 0.55 * sw[shore_m, None]) + sand * (0.55 * sw[shore_m, None])

    mountain = land & (elev >= mountain_h)
    w = np.clip((elev - mountain_h) / 35.0, 0.0, 1.0)
    col[mountain] = (
        col[mountain] * (1.0 - w[mountain, None]) + COL_MOUNTAIN * w[mountain, None]
    )

    oil_m = land & (oil_v > 90)
    ow = np.clip(oil_v.astype(np.float32) / 255.0, 0.0, 1.0)
    col[oil_m] = col[oil_m] * (1.0 - 0.85 * ow[oil_m, None]) + COL_OIL * (0.85 * ow[oil_m, None])

    ore_m = land & (ore_v > 70)
    rw = np.clip(ore_v.astype(np.float32) / 220.0, 0.0, 1.0)
    col[ore_m] = col[ore_m] * (1.0 - 0.7 * rw[ore_m, None]) + COL_ORE * (0.7 * rw[ore_m, None])

    # forest dots
    hx = (nxyz[..., 0] * 1e4).astype(np.int64)
    hy = (nxyz[..., 1] * 1e4).astype(np.int64)
    hz = (nxyz[..., 2] * 1e4).astype(np.int64)
    h = np.abs((hx * 73856093) ^ (hy * 19349663) ^ (hz * 83492791)) % 1000
    forest_m = land & (forest_v > 100) & (h < (forest_v.astype(np.int64) * 12 // 10))
    col[forest_m] = COL_FOREST
    return col


def render_view(twin, yaw: float, pitch: float, size: int = 512, cam_dist: float = 2.6):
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
    b = 2.0 * np.sum(origin * dir_ray, axis=-1)
    c = np.sum(origin * origin, axis=-1) - 1.0
    disc = b * b - 4.0 * c
    hit_mask = disc >= 0.0
    sqrt_disc = np.zeros_like(disc)
    sqrt_disc[hit_mask] = np.sqrt(disc[hit_mask])
    t0 = np.where(hit_mask, (-b - sqrt_disc) * 0.5, -1.0)
    t1 = np.where(hit_mask, (-b + sqrt_disc) * 0.5, -1.0)
    t = np.where(t0 >= 0.0, t0, t1)
    hit_mask &= t >= 0.0
    hit = origin + dir_ray * t[..., None]
    n = hit / np.clip(np.linalg.norm(hit, axis=-1, keepdims=True), 1e-9, None)

    elev, wet, fert, oil_v, ore_v, forest_v, barren_v, shore = _sample_grid(twin, n)
    col = _colorize(elev, wet, fert, oil_v, ore_v, forest_v, barren_v, n, shore=shore)
    light = np.array([0.4, 0.2, 0.9], dtype=np.float64)
    light /= np.linalg.norm(light)
    shade = 0.35 + 0.65 * np.clip(np.sum(n * light, axis=-1), 0.0, 1.0)
    img = col * shade[..., None]
    img[~hit_mask] = COL_BG
    return np.clip(img, 0.0, 1.0).astype(np.float32)


def save_png(path: Path, img: np.ndarray):
    path.parent.mkdir(parents=True, exist_ok=True)
    u8 = (np.clip(img, 0, 1) * 255).astype(np.uint8)
    try:
        from PIL import Image

        Image.fromarray(u8, mode="RGB").save(path)
        print("WROTE", path)
        return path
    except ImportError:
        ppm = path.with_suffix(".ppm")
        h, w, _ = img.shape
        with ppm.open("wb") as f:
            f.write(f"P6\n{w} {h}\n255\n".encode("ascii"))
            f.write(u8.tobytes())
        print("WROTE", ppm)
        return ppm


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--twin", type=str, default=str(HERE / "out" / "planet_twin.planet.bin"))
    ap.add_argument(
        "--out-dir",
        type=str,
        default=str(HERE.parents[5] / "art" / "探索" / "20261119"),
    )
    ap.add_argument("--size", type=int, default=512)
    args = ap.parse_args()
    twin = read_twin(args.twin)
    out_dir = Path(args.out_dir)
    for name, yaw, pitch in VIEWS:
        img = render_view(twin, yaw, pitch, size=args.size)
        save_png(out_dir / ("twin_view_%s_%g_%g.png" % (name, yaw, pitch)), img)


if __name__ == "__main__":
    main()
