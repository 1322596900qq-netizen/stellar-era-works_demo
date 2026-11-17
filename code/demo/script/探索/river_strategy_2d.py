# -*- coding: utf-8 -*-
"""Parametric 2D river strategy → solid-color images.

Grammar (few knobs, not pixel-tracing):
  1) mean course = polyline through a small set of control points (default 5)
  2) heading-integration meander in the Frenet frame of that course
  3) width grows downstream

Fitting tunes control points + meander/width. Variants change seed / bends / ctrl jitter.
"""
from __future__ import annotations

import json
import math
import os
import random
import sys
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import List, Optional, Sequence, Tuple

import numpy as np
from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
try:
    import paths_explore as pe
    ROOT = pe.ROOT
    ART = pe.art_dir()
except Exception:
    ROOT = Path(os.environ.get("SEW_ROOT", r"C:\gitcode\stellar-era-works"))
    ART = ROOT / "art" / "探索"
    ART.mkdir(parents=True, exist_ok=True)

Point = Tuple[float, float]


@dataclass
class RiverParams:
    seed: int = 20261103
    bends: int = 5
    sinuosity: float = 1.35          # meander path inflation vs baseline length
    a1: float = 0.55                 # heading swing (smaller when baseline already curves)
    a2: float = 0.12
    a_drift: float = 0.10
    width0: float = 8.0
    width1: float = 16.0
    taper_head: float = 0.05
    taper_mouth: float = 0.08
    env_pow: float = 1.2
    step: float = 1.4
    # normalized control points along [0,1]x[0,1] image — style skeleton
    ctrl: List[List[float]] = field(default_factory=lambda: [
        [0.08, 0.45], [0.28, 0.55], [0.50, 0.40], [0.72, 0.58], [0.92, 0.48]
    ])


DEFAULT = RiverParams()


def smoothstep(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return x * x * (3.0 - 2.0 * x)


def _lerp(a: Point, b: Point, t: float) -> Point:
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


def _catmull(p0: Point, p1: Point, p2: Point, p3: Point, t: float) -> Point:
    t2, t3 = t * t, t * t * t
    return (
        0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
               + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
               + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
    )


def densify_ctrl(ctrl: Sequence[Point], step: float, smooth: bool = False) -> List[Point]:
    """Polyline (default) or Catmull-Rom through control points."""
    if len(ctrl) < 2:
        return list(ctrl)
    pts = [tuple(c) for c in ctrl]  # type: ignore
    if not smooth or len(pts) == 2:
        out: List[Point] = [pts[0]]
        for a, b in zip(pts[:-1], pts[1:]):
            d = math.hypot(b[0] - a[0], b[1] - a[1])
            n = max(1, int(d / max(0.5, step)))
            for i in range(1, n + 1):
                out.append(_lerp(a, b, i / n))
        return out
    ext = [pts[0], *pts, pts[-1]]
    raw: List[Point] = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        seg = math.hypot(p2[0] - p1[0], p2[1] - p1[1])
        n = max(2, int(seg / max(0.5, step)))
        for j in range(n):
            raw.append(_catmull(p0, p1, p2, p3, j / n))
    raw.append(pts[-1])
    return raw


def meander_offsets(length: float, p: RiverParams) -> List[Point]:
    """Return (s, lateral) samples for heading-integration meander on 1D course."""
    rng = random.Random(p.seed)
    bends = max(2, min(8, int(p.bends)))
    path_len = max(length * 1.02, p.sinuosity * length)
    lam1 = path_len / float(bends)
    lam2 = lam1 / 2.6
    ph1 = rng.uniform(0.0, 2.0 * math.pi)
    ph2 = rng.uniform(0.0, 2.0 * math.pi)
    phd = rng.uniform(0.0, 2.0 * math.pi)
    n = max(24, int(path_len / max(0.4, p.step)) + 1)
    ds = path_len / float(n - 1)
    sx = sy = 0.0
    raw: List[Point] = []
    for i in range(n):
        s = i * ds
        t = s / path_len
        taper = smoothstep(t / max(1e-3, p.taper_head)) * smoothstep((1.0 - t) / max(1e-3, p.taper_mouth))
        envelope = 0.75 + 0.25 * (t ** p.env_pow)
        drift = p.a_drift * math.sin(math.pi * t + phd * 0.3)
        alpha = taper * envelope * (
            p.a1 * math.sin(2.0 * math.pi * s / max(1.0, lam1) + ph1)
            + p.a2 * math.sin(2.0 * math.pi * s / max(1.0, lam2) + ph2)
            + drift
        )
        raw.append((sx, sy))
        sx += math.cos(alpha) * ds
        sy += math.sin(alpha) * ds
    if abs(raw[-1][0]) > 1e-6:
        k = length / raw[-1][0]
        raw = [(px * k, py * k) for px, py in raw]
    y_mid = sum(py for _, py in raw) / float(len(raw))
    raw = [(px, py - y_mid) for px, py in raw]
    y0, y1 = raw[0][1], raw[-1][1]
    raw = [(px, py - (y0 * (1.0 - px / length) + y1 * (px / length))) for px, py in raw]
    return raw


def generate_polyline(size: Tuple[int, int], p: RiverParams) -> List[Point]:
    w, h = size
    ctrl = [(c[0] * w, c[1] * h) for c in p.ctrl]
    base = densify_ctrl(ctrl, step=max(1.0, p.step))
    # arc length of baseline
    arcs = [0.0]
    for a, b in zip(base[:-1], base[1:]):
        arcs.append(arcs[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    length = arcs[-1] or 1.0
    offs = meander_offsets(length, p)
    pts: List[Point] = []
    for sx, lat in offs:
        s = max(0.0, min(length, sx))
        i = 0
        while i < len(arcs) - 2 and arcs[i + 1] < s:
            i += 1
        seg = max(1e-6, arcs[i + 1] - arcs[i])
        t = (s - arcs[i]) / seg
        ax, ay = base[i]
        bx, by = base[min(i + 1, len(base) - 1)]
        x = ax + (bx - ax) * t
        y = ay + (by - ay) * t
        tx, ty = bx - ax, by - ay
        tl = math.hypot(tx, ty) or 1.0
        nx, ny = -ty / tl, tx / tl
        pts.append((x + nx * lat, y + ny * lat))
    return pts


def width_at(t: float, p: RiverParams) -> float:
    t = max(0.0, min(1.0, t))
    return p.width0 * (1.0 - t) + p.width1 * t


def render_solid(
    size: Tuple[int, int],
    p: RiverParams,
    land_rgb=(40, 170, 70),
    river_rgb=(30, 110, 230),
) -> Image.Image:
    w, h = size
    img = Image.new("RGB", (w, h), land_rgb)
    draw = ImageDraw.Draw(img)
    poly = generate_polyline(size, p)
    if len(poly) < 2:
        return img
    for i in range(len(poly) - 1):
        t = i / max(1, len(poly) - 2)
        ww = max(2.0, width_at(t, p))
        x0, y0 = poly[i]
        x1, y1 = poly[i + 1]
        draw.line([(x0, y0), (x1, y1)], fill=river_rgb, width=int(round(ww)))
        r = max(1, int(round(ww * 0.45)))
        draw.ellipse([x0 - r, y0 - r, x0 + r, y0 + r], fill=river_rgb)
    return img


def to_mask(img: Image.Image, river_rgb=(30, 110, 230)) -> np.ndarray:
    arr = np.asarray(img.convert("RGB"))
    return (
        (arr[..., 0] == river_rgb[0])
        & (arr[..., 1] == river_rgb[1])
        & (arr[..., 2] == river_rgb[2])
    )


def dice(a: np.ndarray, b: np.ndarray) -> float:
    inter = np.logical_and(a, b).sum()
    s = a.sum() + b.sum()
    return 1.0 if s == 0 else float(2.0 * inter / s)


def iou(a: np.ndarray, b: np.ndarray) -> float:
    inter = np.logical_and(a, b).sum()
    union = np.logical_or(a, b).sum()
    return 1.0 if union == 0 else float(inter / union)


def dilate(m: np.ndarray, r: int) -> np.ndarray:
    if r <= 0:
        return m
    from numpy.lib.stride_tricks import sliding_window_view
    pad = np.pad(m.astype(np.uint8), r, mode="constant")
    win = sliding_window_view(pad, (2 * r + 1, 2 * r + 1))
    return win.max(axis=(-1, -2)).astype(bool)


def coverage(ref: np.ndarray, gen: np.ndarray, dilate_px: int = 2) -> dict:
    soft_ref = dilate(ref, dilate_px)
    soft_gen = dilate(gen, dilate_px)
    hit_ref = np.logical_and(ref, soft_gen).sum() / max(1, ref.sum())
    hit_gen = np.logical_and(gen, soft_ref).sum() / max(1, gen.sum())
    return {
        "dice": dice(ref, gen),
        "iou": iou(ref, gen),
        "dice_soft": dice(soft_ref, soft_gen),
        "ref_covered": float(hit_ref),
        "gen_covered": float(hit_gen),
        "score": float(0.5 * hit_ref + 0.5 * hit_gen),
    }


def medial_path_yx(m: np.ndarray) -> List[Tuple[int, int]]:
    """Medial SW→NE path as (y,x) pixels via distance-weighted Dijkstra."""
    h, w = m.shape
    ys, xs = np.where(m)
    if len(xs) < 2:
        return []

    try:
        from scipy.ndimage import distance_transform_edt
        dt = distance_transform_edt(m).astype(np.float64)
    except Exception:
        dt = np.ones((h, w), dtype=np.float64)
        dt[~m] = 0.0

    score = xs.astype(np.float64) + (h - ys.astype(np.float64))
    i0 = int(np.argmin(score))
    sy, sx = int(ys[i0]), int(xs[i0])

    def bfs_far(y0, x0):
        seen = np.zeros((h, w), dtype=bool)
        q = [(y0, x0)]
        seen[y0, x0] = True
        far = (y0, x0)
        qi = 0
        while qi < len(q):
            cy, cx = q[qi]
            qi += 1
            far = (cy, cx)
            for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                ny, nx = cy + dy, cx + dx
                if 0 <= ny < h and 0 <= nx < w and m[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    q.append((ny, nx))
        return far

    a = bfs_far(sy, sx)
    b = bfs_far(a[0], a[1])

    import heapq
    INF = 1e100
    cost = np.full((h, w), INF, dtype=np.float64)
    parent = np.full((h, w, 2), -1, dtype=np.int32)
    ay, ax = a
    cost[ay, ax] = 0.0
    heap = [(0.0, ay, ax)]
    while heap:
        c0, cy, cx = heapq.heappop(heap)
        if c0 > cost[cy, cx]:
            continue
        if (cy, cx) == b:
            break
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            ny, nx = cy + dy, cx + dx
            if not (0 <= ny < h and 0 <= nx < w and m[ny, nx]):
                continue
            step = 1.0 / max(0.25, float(dt[ny, nx]) ** 2)
            nc = c0 + step
            if nc < cost[ny, nx]:
                cost[ny, nx] = nc
                parent[ny, nx] = (cy, cx)
                heapq.heappush(heap, (nc, ny, nx))

    path = [b]
    cy, cx = b
    guard = 0
    while (cy, cx) != a and parent[cy, cx, 0] >= 0 and guard < h * w:
        cy, cx = int(parent[cy, cx, 0]), int(parent[cy, cx, 1])
        path.append((cy, cx))
        guard += 1
    path.reverse()
    s0 = path[0][1] + (h - path[0][0])
    s1 = path[-1][1] + (h - path[-1][0])
    if s0 > s1:
        path.reverse()
    return path


def _rdp(points: List[Point], eps: float) -> List[Point]:
    """Ramer–Douglas–Peucker; keeps max chord deviation ≤ eps."""
    if len(points) < 3:
        return list(points)
    ax, ay = points[0]
    bx, by = points[-1]
    lab2 = (bx - ax) ** 2 + (by - ay) ** 2 or 1.0
    max_d = -1.0
    idx = 0
    for i in range(1, len(points) - 1):
        px, py = points[i]
        t = max(0.0, min(1.0, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / lab2))
        qx, qy = ax + t * (bx - ax), ay + t * (by - ay)
        d = math.hypot(px - qx, py - qy)
        if d > max_d:
            max_d = d
            idx = i
    if max_d <= eps:
        return [points[0], points[-1]]
    left = _rdp(points[: idx + 1], eps)
    right = _rdp(points[idx:], eps)
    return left[:-1] + right


def ctrl_from_mask(m: np.ndarray, n: int = 9, eps: float = 2.5) -> List[List[float]]:
    """Control points from medial path via RDP (geometry-preserving, not uniform).

    `n` is a soft cap: if RDP returns more points, arc-resample down to n.
    """
    h, w = m.shape
    path = medial_path_yx(m)
    if len(path) < 2:
        return DEFAULT.ctrl
    pts: List[Point] = [(float(x), float(y)) for y, x in path]
    simp = _rdp(pts, float(eps))
    if n and int(n) > 0 and len(simp) > max(3, int(n)):
        # arc-resample down to n while keeping ends
        arcs = [0.0]
        for a, b in zip(simp[:-1], simp[1:]):
            arcs.append(arcs[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
        total = arcs[-1] or 1.0
        nn = max(3, int(n))
        out: List[Point] = []
        for k in range(nn):
            target = total * k / (nn - 1)
            i = 0
            while i < len(arcs) - 2 and arcs[i + 1] < target:
                i += 1
            out.append(simp[i])
        simp = out
    return [[p[0] / w, p[1] / h] for p in simp]


if __name__ == "__main__":
    img = render_solid((800, 450), DEFAULT)
    out = ART / "river_strategy_smoke.png"
    img.save(out)
    print("SMOKE", out, flush=True)
