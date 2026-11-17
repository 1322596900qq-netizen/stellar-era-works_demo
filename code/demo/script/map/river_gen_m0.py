# -*- coding: utf-8 -*-
"""Procedural river meander generator for the M0 little planet.

Reference study (docs/建模/refs/river_meander_ref.png):
  * headwater: narrow, small tight wiggles riding almost straight
  * middle reach: clear S bends, wavelength grows downstream
  * lower reach: wide sweeping loops, amplitude ~ half a wavelength
  * width grows steadily; the mouth fans slightly before entering the sea

The path is NOT traced from the picture: it is a great-circle course between the
mountain foot and the river mouth, laterally displaced by two low-frequency
sinusoids whose amplitudes and wavelengths both grow downstream, plus a slow
curvature wander. That reproduces the reference's visual grammar without copying
its geometry.
"""
from __future__ import annotations

import math
import random
from typing import List, Tuple

Vec3 = Tuple[float, float, float]


def latlon_to_dir(lat: float, lon: float) -> Vec3:
    la = math.radians(lat)
    lo = math.radians(lon)
    cl = math.cos(la)
    return (cl * math.cos(lo), cl * math.sin(lo), math.sin(la))


def dir_to_latlon(d: Vec3) -> Tuple[float, float]:
    x, y, z = d
    n = math.sqrt(x * x + y * y + z * z) or 1.0
    x, y, z = x / n, y / n, z / n
    return math.degrees(math.asin(max(-1.0, min(1.0, z)))), math.degrees(math.atan2(y, x))


def vdot(a: Vec3, b: Vec3) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def vcross(a: Vec3, b: Vec3) -> Vec3:
    return (a[1] * b[2] - a[2] * b[1],
            a[2] * b[0] - a[0] * b[2],
            a[0] * b[1] - a[1] * b[0])


def vnorm(a: Vec3) -> Vec3:
    l = math.sqrt(vdot(a, a)) or 1.0
    return (a[0] / l, a[1] / l, a[2] / l)


def smoothstep(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return x * x * (3.0 - 2.0 * x)


def _slerp(a: Vec3, b: Vec3, t: float) -> Vec3:
    dot = max(-1.0, min(1.0, vdot(a, b)))
    ang = math.acos(dot)
    if ang < 1e-6:
        return a
    s = math.sin(ang)
    return vnorm((
        a[0] * math.sin((1.0 - t) * ang) / s + b[0] * math.sin(t * ang) / s,
        a[1] * math.sin((1.0 - t) * ang) / s + b[1] * math.sin(t * ang) / s,
        a[2] * math.sin((1.0 - t) * ang) / s + b[2] * math.sin(t * ang) / s,
    ))


def generate_meander(
    start_lat: float,
    start_lon: float,
    end_lat: float,
    end_lon: float,
    radius_m: float,
    seed: int = 20261103,
    step_m: float = 1.0,
    amp_end_m: float | None = None,
    width_start_m: float = 1.6,
    width_end_m: float = 3.8,
) -> List[Tuple[float, float]]:
    """Return a dense lat/lon polyline from the mountain foot to the river mouth.

    Heading-integration meander (the standard river-meander model): the channel
    heading oscillates around the great-circle course by ±A, and position is
    integrated along that heading, not merely side-offset.  Because the heading
    can swing past 90° at the bends, the downstream direction actually reverses
    for a short stretch — that is the "回弯" (hairpin) grammar of the reference
    image, which a sine side-offset curve can never produce (its tangent is
    bounded by atan(2πA/λ) < 90°).

    Downstream envelope: headwater keeps calm tight wiggles, bends grow as the
    river widens; ends are tapered so the source leaves the mountain foot clean
    and the mouth enters the sea squarely.
    """
    a = latlon_to_dir(start_lat, start_lon)
    b = latlon_to_dir(end_lat, end_lon)
    total_ang = math.acos(max(-1.0, min(1.0, vdot(a, b))))
    length_m = total_ang * radius_m
    if length_m < 1e-3:
        return [(start_lat, start_lon), (end_lat, end_lon)]
    rng = random.Random(seed)

    # 4-6 large bends over the whole course (reference image grammar).
    bends = int(round(length_m / (34.0 * radius_m / 100.0)))
    bends = max(3, min(6, bends))
    sinuosity = 2.40
    path_len = sinuosity * length_m
    lam1 = path_len / float(bends)
    lam2 = lam1 / 2.6
    a1 = 1.85          # primary heading swing (rad, ~106°) -> the channel turns back
    a2 = 0.30          # secondary asymmetry so bends are not mirror copies
    a_drift = 0.35     # very low frequency course wander
    ph1 = rng.uniform(0.0, 2.0 * math.pi)
    ph2 = rng.uniform(0.0, 2.0 * math.pi)
    phd = rng.uniform(0.0, 2.0 * math.pi)

    n = max(16, int(path_len / max(0.2, step_m)) + 1)
    ds = path_len / float(n - 1)
    x = y = 0.0
    raw: List[Tuple[float, float]] = []
    for i in range(n):
        s = i * ds
        t = s / path_len
        # leave the mountain foot and the mouth along the mean course
        taper = smoothstep(t / 0.06) * smoothstep((1.0 - t) / 0.10)
        # upward reach calmer, downstream loops stronger
        envelope = 0.80 + 0.20 * (t ** 1.30)
        drift = a_drift * math.sin(math.pi * t + phd * 0.3)
        alpha = taper * envelope * (
            a1 * math.sin(2.0 * math.pi * s / max(1.0, lam1) + ph1)
            + a2 * math.sin(2.0 * math.pi * s / max(1.0, lam2) + ph2)
            + drift
        )
        raw.append((x, y))
        x += math.cos(alpha) * ds
        y += math.sin(alpha) * ds

    # stretch along the course so the source-to-mouth distance stays exact
    if raw[-1][0] > 1e-6:
        k = length_m / raw[-1][0]
        raw = [(px * k, py * k) for px, py in raw]
    # centre the loops on the baseline, otherwise the whole meander bulges to
    # one side and never swings back across the course
    y_mid = sum(py for _, py in raw) / float(len(raw))
    raw = [(px, py - y_mid) for px, py in raw]
    # Pin BOTH ends onto the baseline: the source must sit exactly at the
    # mountain centre (otherwise the headwater floats tens of metres away),
    # and the mouth must land exactly on the sea.  A linear ramp between the
    # two end offsets only shifts the course as a whole; the bends stay.
    y0 = raw[0][1]
    y_end = raw[-1][1]
    raw = [(px, py - (y0 * (1.0 - px / length_m) + y_end * (px / length_m)))
           for px, py in raw]

    pts: List[Tuple[float, float]] = []
    for px, py in raw:
        base = _slerp(a, b, max(-0.02, min(1.02, px / length_m)))
        to_end = (b[0] - base[0] * vdot(b, base),
                  b[1] - base[1] * vdot(b, base),
                  b[2] - base[2] * vdot(b, base))
        tang = vnorm(to_end)
        side = vnorm(vcross(base, tang))
        ang = py / max(1.0, radius_m)
        p = vnorm((base[0] * math.cos(ang) + side[0] * math.sin(ang),
                   base[1] * math.cos(ang) + side[1] * math.sin(ang),
                   base[2] * math.cos(ang) + side[2] * math.sin(ang)))
        lat, lon = dir_to_latlon(p)
        pts.append((round(lat, 6), round(lon, 6)))

    # one light smoothing pass: remove polygon kinks but keep the loops
    sm = [pts[0]]
    for i in range(1, len(pts) - 1):
        pa = latlon_to_dir(*pts[i - 1])
        pb = latlon_to_dir(*pts[i])
        pc = latlon_to_dir(*pts[i + 1])
        d = vnorm((0.15 * pa[0] + 0.70 * pb[0] + 0.15 * pc[0],
                   0.15 * pa[1] + 0.70 * pb[1] + 0.15 * pc[1],
                   0.15 * pa[2] + 0.70 * pb[2] + 0.15 * pc[2]))
        sm.append(dir_to_latlon(d))
    sm.append(pts[-1])
    return sm


def river_length_m(path, radius_m: float) -> float:
    total = 0.0
    for p0, p1 in zip(path[:-1], path[1:]):
        a = latlon_to_dir(p0[0], p0[1])
        b = latlon_to_dir(p1[0], p1[1])
        total += math.acos(max(-1.0, min(1.0, vdot(a, b)))) * radius_m
    return total


if __name__ == "__main__":
    p = generate_meander(20.0, -64.0, 16.0, -21.0, 100.0, seed=20261103)
    print("points", len(p), "length_m", round(river_length_m(p, 100.0), 1))
    print("head", p[:2], "mouth", p[-2:])
