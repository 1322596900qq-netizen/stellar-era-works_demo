# -*- coding: utf-8 -*-
"""Step 5: spherical river from mountain across continent center to FAR ocean.

Requirement:
  - start at mountain / highland
  - path crosses near continent center (for city)
  - mouth is the ocean nearly opposite — NOT the nearest coast

Uses the same heading-integration grammar as river_strategy_2d, mapped onto
the sphere tangent frame along a long great-circle (≈ half world).
"""
from __future__ import annotations

import json
import math
import os
import random
import sys
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import List, Tuple

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import paths_explore as pe
import river_strategy_2d as strat

ROOT = pe.ROOT
ART = pe.art_dir()
RES = pe.resource_dir()

Vec3 = Tuple[float, float, float]
LatLon = Tuple[float, float]


@dataclass
class SphereRiverSpec:
    radius_m: float = 1000.0
    mountain_lat: float = 18.0
    mountain_lon: float = -40.0
    # Desired mouth roughly antipodal on ocean side of continent
    ocean_lat: float = -25.0
    ocean_lon: float = 110.0
    # Pull path through continent center waypoint (city site)
    center_lat: float = 5.0
    center_lon: float = 25.0
    # Force mountain→center→far-ocean (city sits on the river)
    center_weight: float = 1.0
    params: strat.RiverParams | None = None


def latlon_to_dir(lat: float, lon: float) -> Vec3:
    la, lo = math.radians(lat), math.radians(lon)
    cl = math.cos(la)
    return (cl * math.cos(lo), cl * math.sin(lo), math.sin(la))


def dir_to_latlon(d: Vec3) -> LatLon:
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


def slerp(a: Vec3, b: Vec3, t: float) -> Vec3:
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


def ang_deg(a: Vec3, b: Vec3) -> float:
    return math.degrees(math.acos(max(-1.0, min(1.0, vdot(vnorm(a), vnorm(b))))))


def pick_far_ocean(mountain: Vec3, center: Vec3, prefer: Vec3 | None = None) -> Vec3:
    """Mouth ≈ opposite hemisphere from mountain, still on the far side of center."""
    # Reflect mountain through origin as antipode seed, blend with prefer
    anti = vnorm((-mountain[0], -mountain[1], -mountain[2]))
    if prefer is not None:
        anti = vnorm((
            0.55 * anti[0] + 0.45 * prefer[0],
            0.55 * anti[1] + 0.45 * prefer[1],
            0.55 * anti[2] + 0.45 * prefer[2],
        ))
    # Ensure angular separation from mountain is large (>= ~120°)
    if ang_deg(mountain, anti) < 120.0:
        # rotate around center pole-ish
        axis = vnorm(vcross(mountain, center)) if abs(vdot(vcross(mountain, center), (1, 0, 0))) + abs(vdot(vcross(mountain, center), (0, 1, 0))) > 1e-6 else (0.0, 0.0, 1.0)
        # 150° rotation of mountain around axis
        th = math.radians(150.0)
        # Rodrigues
        k = axis
        v = mountain
        cth, sth = math.cos(th), math.sin(th)
        anti = vnorm((
            v[0] * cth + (k[1] * v[2] - k[2] * v[1]) * sth + k[0] * vdot(k, v) * (1 - cth),
            v[1] * cth + (k[2] * v[0] - k[0] * v[2]) * sth + k[1] * vdot(k, v) * (1 - cth),
            v[2] * cth + (k[0] * v[1] - k[1] * v[0]) * sth + k[2] * vdot(k, v) * (1 - cth),
        ))
    return anti


def course_via_center(m: Vec3, c: Vec3, o: Vec3, w: float) -> List[Vec3]:
    """Piecewise great-circle mountain→center→ocean, dense samples as mean course."""
    w = max(0.0, min(1.0, w))
    # If weight 0: direct m→o. If 1: force through c.
    n = 64
    pts = []
    for i in range(n):
        t = i / (n - 1)
        direct = slerp(m, o, t)
        via = slerp(m, c, min(1.0, t / 0.5)) if t <= 0.5 else slerp(c, o, (t - 0.5) / 0.5)
        p = vnorm((
            (1 - w) * direct[0] + w * via[0],
            (1 - w) * direct[1] + w * via[1],
            (1 - w) * direct[2] + w * via[2],
        ))
        pts.append(p)
    return pts


def meander_along_course(course: List[Vec3], radius_m: float, p: strat.RiverParams) -> List[LatLon]:
    """Apply heading meander in the unfolding of the course arc-length frame."""
    arcs = [0.0]
    for a, b in zip(course[:-1], course[1:]):
        arcs.append(arcs[-1] + math.acos(max(-1.0, min(1.0, vdot(a, b)))) * radius_m)
    length = arcs[-1] or 1.0
    from dataclasses import replace as _replace
    p_m = _replace(p, step=max(2.0, float(p.step)))
    offs = strat.meander_offsets(length, p_m)

    out: List[LatLon] = []
    for px, py in offs:
        s = max(0.0, min(length, px))
        i = 0
        while i < len(arcs) - 2 and arcs[i + 1] < s:
            i += 1
        seg = max(1e-6, arcs[i + 1] - arcs[i])
        t = (s - arcs[i]) / seg
        base = slerp(course[i], course[min(i + 1, len(course) - 1)], t)
        nxt = course[min(i + 1, len(course) - 1)]
        tang = vnorm((
            nxt[0] - base[0] * vdot(nxt, base),
            nxt[1] - base[1] * vdot(nxt, base),
            nxt[2] - base[2] * vdot(nxt, base),
        ))
        side = vnorm(vcross(base, tang))
        # scale planar meander lateral into meters (py already ~ meters from integration)
        ang = py / max(1.0, radius_m)
        pnt = vnorm((
            base[0] * math.cos(ang) + side[0] * math.sin(ang),
            base[1] * math.cos(ang) + side[1] * math.sin(ang),
            base[2] * math.cos(ang) + side[2] * math.sin(ang),
        ))
        out.append(dir_to_latlon(pnt))
    return out


def width_m_profile(n: int, w0: float = 10.0, w1: float = 18.0) -> List[float]:
    return [w0 * (1.0 - t) + w1 * t for t in (i / max(1, n - 1) for i in range(n))]


def generate_sphere_river(spec: SphereRiverSpec | None = None) -> dict:
    spec = spec or SphereRiverSpec()
    from dataclasses import replace as _replace
    p = spec.params or _load_fit_params()
    # Keep fitted meander grammar; sphere widths tracked separately in meters
    p = _replace(p, step=max(2.0, float(p.step)))

    m = latlon_to_dir(spec.mountain_lat, spec.mountain_lon)
    c = latlon_to_dir(spec.center_lat, spec.center_lon)
    prefer = latlon_to_dir(spec.ocean_lat, spec.ocean_lon)
    o = pick_far_ocean(m, c, prefer)

    sep = ang_deg(m, o)
    course = course_via_center(m, c, o, spec.center_weight)
    path = meander_along_course(course, spec.radius_m, p)
    widths = width_m_profile(len(path), 10.0, 18.0)

    # distance to continent center — for QA
    cd = latlon_to_dir(spec.center_lat, spec.center_lon)
    mid = path[len(path) // 2]
    mid_d = latlon_to_dir(*mid)
    center_dist_m = ang_deg(mid_d, cd) * math.pi / 180.0 * spec.radius_m

    doc = {
        "rule": "sphere-meander-via-continent-center",
        "radius_m": spec.radius_m,
        "mountain": [spec.mountain_lat, spec.mountain_lon],
        "continent_center": [spec.center_lat, spec.center_lon],
        "ocean_mouth": list(dir_to_latlon(o)),
        "angular_span_deg": sep,
        "center_path_dist_m": center_dist_m,
        "n_points": len(path),
        "width_m": [10.0, 18.0],
        "params": asdict(p),
        "path_latlon": [[round(a, 5), round(b, 5)] for a, b in path],
        "width_m_profile": [round(w, 2) for w in widths],
    }
    out_json = RES / "river_sphere_path.json"
    out_json.write_text(json.dumps(doc, indent=2, ensure_ascii=False), encoding="utf-8")
    print(
        "SPHERE_RIVER", "span_deg", round(sep, 1),
        "center_dist_m", round(center_dist_m, 1),
        "pts", len(path), flush=True,
    )
    print("WROTE", out_json, flush=True)

    # Flat preview unwrap for review (not the planet render)
    _preview_unwrap(path, spec.radius_m, ART / "river_sphere_unwrap.png")
    return doc


def _load_fit_params() -> strat.RiverParams:
    fp = ART / "river_fit_params.json"
    if fp.exists():
        doc = json.loads(fp.read_text(encoding="utf-8"))
        return strat.RiverParams(**doc["params"])
    return strat.DEFAULT


def _preview_unwrap(path: List[LatLon], radius_m: float, out: Path) -> None:
    """Simple equirectangular sketch: lon→x, lat→y, green land / blue river."""
    from PIL import Image, ImageDraw
    w, h = 1024, 512
    img = Image.new("RGB", (w, h), (40, 170, 70))
    draw = ImageDraw.Draw(img)
    pts = []
    for lat, lon in path:
        x = (lon + 180.0) / 360.0 * w
        y = (90.0 - lat) / 180.0 * h
        pts.append((x, y))
    if len(pts) >= 2:
        draw.line(pts, fill=(30, 110, 230), width=4)
    img.save(out)
    print("WROTE", out, flush=True)


if __name__ == "__main__":
    generate_sphere_river()
