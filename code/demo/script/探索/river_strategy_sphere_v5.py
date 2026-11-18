# -*- coding: utf-8 -*-
"""Sphere river from planar v5 shape: mountain → continent center → FAR ocean.

Maps the v5 2D polyline (ctrl bends + meander) into the sphere Frenet frame of a
mountain→center→far-ocean corridor — so the river is NOT a straight great-circle.
"""
from __future__ import annotations

import json
import math
import os
import sys
from dataclasses import asdict, replace
from pathlib import Path
from typing import List, Sequence, Tuple

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import paths_explore as pe
import river_strategy_2d as strat
import river_strategy_sphere as base

ROOT = pe.ROOT
ART = pe.art_dir()
RES = pe.resource_dir()

Point = Tuple[float, float]
LatLon = Tuple[float, float]
Vec3 = base.Vec3


def load_v5_params() -> strat.RiverParams:
    meta = ART / "river_variants_meta.json"
    if meta.exists():
        rows = json.loads(meta.read_text(encoding="utf-8"))
        for row in rows:
            if row.get("name") == "v5_narrow":
                return strat.RiverParams(**row["params"])
    # fallback reconstruct
    fit = ART / "river_fit_params.json"
    if fit.exists():
        p = strat.RiverParams(**json.loads(fit.read_text(encoding="utf-8"))["params"])
        return replace(
            p,
            seed=p.seed + 67,
            a1=0.12,
            a2=0.03,
            width0=max(3.0, p.width0 * 0.65),
            width1=max(5.0, p.width1 * 0.7),
        )
    return replace(strat.DEFAULT, a1=0.12, a2=0.03, width0=6.0, width1=11.0, seed=68)


def poly_to_sv(poly: Sequence[Point]) -> Tuple[List[Point], float]:
    """(s_frac, lateral_norm) from polyline; lateral relative to start→end chord."""
    if len(poly) < 2:
        return [(0.0, 0.0), (1.0, 0.0)], 1.0
    arcs = [0.0]
    for a, b in zip(poly[:-1], poly[1:]):
        arcs.append(arcs[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    total = arcs[-1] or 1.0
    x0, y0 = poly[0]
    x1, y1 = poly[-1]
    tx, ty = x1 - x0, y1 - y0
    tl = math.hypot(tx, ty) or 1.0
    nx, ny = -ty / tl, tx / tl  # left normal
    out: List[Point] = []
    max_abs = 1e-6
    for (x, y), s in zip(poly, arcs):
        # signed distance to chord
        lat = (x - x0) * nx + (y - y0) * ny
        max_abs = max(max_abs, abs(lat))
        out.append((s / total, lat))
    # normalize lateral to [-1,1]
    out = [(s, lat / max_abs) for s, lat in out]
    return out, max_abs


def sample_course(course: List[Vec3], arcs: List[float], s_m: float) -> Tuple[Vec3, Vec3, Vec3]:
    """Return base dir, tangent, side at arc length s_m."""
    length = arcs[-1] or 1.0
    s = max(0.0, min(length, s_m))
    i = 0
    while i < len(arcs) - 2 and arcs[i + 1] < s:
        i += 1
    seg = max(1e-6, arcs[i + 1] - arcs[i])
    t = (s - arcs[i]) / seg
    a = course[i]
    b = course[min(i + 1, len(course) - 1)]
    base_p = base.slerp(a, b, t)
    tang = base.vnorm((
        b[0] - base_p[0] * base.vdot(b, base_p),
        b[1] - base_p[1] * base.vdot(b, base_p),
        b[2] - base_p[2] * base.vdot(b, base_p),
    ))
    side = base.vnorm(base.vcross(base_p, tang))
    return base_p, tang, side


def v5_lateral_ratio(v5: strat.RiverParams, size: Tuple[int, int] = (1024, 576)) -> float:
    """max |lateral| / chord — preserves planar bend scale when mapped to sphere."""
    poly = strat.generate_polyline(size, v5)
    _sv, max_abs = poly_to_sv(poly)
    chord = math.hypot(poly[-1][0] - poly[0][0], poly[-1][1] - poly[0][1]) or 1.0
    return max_abs / chord


def map_v5_to_sphere(
    course: List[Vec3],
    radius_m: float,
    v5: strat.RiverParams,
    size: Tuple[int, int] = (1024, 576),
    lateral_amp_m: float | None = None,
) -> Tuple[List[LatLon], float]:
    """Transfer v5 planar shape onto sphere corridor (preserves bends, not GC-straight)."""
    poly = strat.generate_polyline(size, v5)
    sv, max_abs = poly_to_sv(poly)
    chord = math.hypot(poly[-1][0] - poly[0][0], poly[-1][1] - poly[0][1]) or 1.0
    arcs = [0.0]
    for a, b in zip(course[:-1], course[1:]):
        arcs.append(arcs[-1] + math.acos(max(-1.0, min(1.0, base.vdot(a, b)))) * radius_m)
    length = arcs[-1] or 1.0
    # Scale amp with corridor length so sphere river keeps v5 relative bends
    if lateral_amp_m is None or lateral_amp_m <= 0:
        lateral_amp_m = (max_abs / chord) * length
    # Readable bends on R=1000; cap ~24° so path does not self-wrap
    lateral_amp_m = float(max(320.0, min(lateral_amp_m, 0.22 * length, radius_m * 0.38)))

    out: List[LatLon] = []
    for s_frac, lat_n in sv:
        s_m = s_frac * length
        bp, _tang, side = sample_course(course, arcs, s_m)
        # amplify mid-course bends (city stretch)
        env = 0.55 + 0.45 * math.sin(math.pi * s_frac)
        lat_m = lat_n * lateral_amp_m * env
        ang = lat_m / max(1.0, radius_m)
        pnt = base.vnorm((
            bp[0] * math.cos(ang) + side[0] * math.sin(ang),
            bp[1] * math.cos(ang) + side[1] * math.sin(ang),
            bp[2] * math.cos(ang) + side[2] * math.sin(ang),
        ))
        out.append(base.dir_to_latlon(pnt))
    return out, float(lateral_amp_m)


def generate_v5_sphere_river(
    mountain: LatLon,
    center: LatLon,
    ocean_prefer: LatLon | None = None,
    radius_m: float = 1000.0,
    lateral_amp_m: float | None = None,
    width_m: Tuple[float, float] = (10.0, 18.0),
) -> dict:
    v5 = load_v5_params()
    m = base.latlon_to_dir(*mountain)
    c = base.latlon_to_dir(*center)
    prefer = base.latlon_to_dir(*(ocean_prefer or (-25.0, 110.0)))
    o = base.pick_far_ocean(m, c, prefer)
    sep = base.ang_deg(m, o)
    course = base.course_via_center(m, c, o, 1.0)
    # denser course for mapping
    dense: List[Vec3] = []
    for i in range(128):
        t = i / 127.0
        # resample via_center style
        via = base.slerp(m, c, min(1.0, t / 0.5)) if t <= 0.5 else base.slerp(c, o, (t - 0.5) / 0.5)
        dense.append(via)
    path, lateral_amp_m = map_v5_to_sphere(dense, radius_m, v5, lateral_amp_m=lateral_amp_m)
    widths = base.width_m_profile(len(path), width_m[0], width_m[1])

    mid = path[len(path) // 2]
    center_dist_m = base.ang_deg(base.latlon_to_dir(*mid), c) * math.pi / 180.0 * radius_m

    doc = {
        "rule": "v5-planar-shape-on-sphere-corridor",
        "source_variant": "v5_narrow",
        "radius_m": radius_m,
        "mountain": list(mountain),
        "continent_center": list(center),
        "ocean_mouth": list(base.dir_to_latlon(o)),
        "angular_span_deg": sep,
        "center_path_dist_m": center_dist_m,
        "lateral_amp_m": lateral_amp_m,
        "n_points": len(path),
        "width_m": list(width_m),
        "params_v5": asdict(v5),
        "path_latlon": [[round(a, 5), round(b, 5)] for a, b in path],
        "width_m_profile": [round(w, 2) for w in widths],
    }
    out_json = RES / "river_sphere_path.json"
    out_json.write_text(json.dumps(doc, indent=2, ensure_ascii=False), encoding="utf-8")
    print(
        "SPHERE_V5",
        "span_deg", round(sep, 1),
        "center_dist_m", round(center_dist_m, 1),
        "lat_amp", lateral_amp_m,
        "pts", len(path),
        flush=True,
    )
    print("WROTE", out_json, flush=True)
    return doc


def _unwrap_lons(lons: List[float]) -> List[float]:
    """Unwrap longitude sequence to avoid ±180 discontinuities."""
    if not lons:
        return []
    out = [lons[0]]
    for lo in lons[1:]:
        prev = out[-1]
        cand = lo
        while cand - prev > 180:
            cand -= 360
        while prev - cand > 180:
            cand += 360
        out.append(cand)
    return out


def mollweide_xy(lat_deg: float, lon_deg: float, w: int, h: int, lon0_deg: float = 0.0) -> Point:
    """Mollweide projection → pixel (lon recentered by lon0_deg)."""
    lat = math.radians(lat_deg)
    lon = math.radians(((lon_deg - lon0_deg + 180) % 360) - 180)
    # solve 2θ + sin(2θ) = π sin(lat)
    th = lat
    for _ in range(12):
        f = 2.0 * th + math.sin(2.0 * th) - math.pi * math.sin(lat)
        fp = 2.0 + 2.0 * math.cos(2.0 * th)
        th -= f / max(1e-6, fp)
    x = (2.0 * math.sqrt(2.0) / math.pi) * lon * math.cos(th)
    y = math.sqrt(2.0) * math.sin(th)
    # x in [-2√2, 2√2], y in [-√2, √2]
    px = (x / (2.0 * math.sqrt(2.0)) + 1.0) * 0.5 * (w - 1)
    py = (1.0 - (y / math.sqrt(2.0) + 1.0) * 0.5) * (h - 1)
    return px, py


def write_mollweide_compare(doc: dict, v5: strat.RiverParams, out: Path) -> dict:
    from PIL import Image, ImageDraw, ImageFont

    w, h = 1200, 600
    left = strat.render_solid((w // 2, h), v5)
    right = Image.new("RGB", (w // 2, h), (40, 170, 70))
    draw = ImageDraw.Draw(right)
    path = doc["path_latlon"]
    lons_u = _unwrap_lons([lo for _, lo in path])
    lon0 = sum(lons_u) / len(lons_u)
    pts = [mollweide_xy(la, lo, w // 2, h, lon0_deg=lon0) for (la, _), lo in zip(path, lons_u)]
    for a, b in zip(pts[:-1], pts[1:]):
        if abs(a[0] - b[0]) > (w // 2) * 0.25 or abs(a[1] - b[1]) > h * 0.25:
            continue
        draw.line([a, b], fill=(30, 110, 230), width=5)
    # markers
    for key, col in (
        ("mountain", (200, 80, 40)),
        ("continent_center", (230, 210, 40)),
        ("ocean_mouth", (40, 160, 220)),
    ):
        la, lo = doc[key]
        x, y = mollweide_xy(la, lo, w // 2, h, lon0_deg=lon0)
        r = 7
        draw.ellipse([x - r, y - r, x + r, y + r], fill=col)

    sheet = Image.new("RGB", (w, h + 36), (25, 25, 25))
    sheet.paste(left, (0, 36))
    sheet.paste(right, (w // 2, 36))
    d = ImageDraw.Draw(sheet)
    d.text((12, 8), "LEFT = planar v5_narrow (reference)", fill=(240, 240, 240))
    d.text((w // 2 + 12, 8), "RIGHT = Mollweide sphere river (v5 shape mapped)", fill=(240, 240, 240))
    sheet.save(out)

    # shape score: Frenet lateral of sphere path vs planar v5 (s, lateral_norm)
    poly = strat.generate_polyline((1024, 576), v5)
    sv_ref, _ = poly_to_sv(poly)
    m = base.latlon_to_dir(*doc["mountain"])
    c = base.latlon_to_dir(*doc["continent_center"])
    o = base.latlon_to_dir(*doc["ocean_mouth"])
    course = base.course_via_center(m, c, o, 1.0)
    dense: List[Vec3] = []
    for i in range(128):
        t = i / 127.0
        via = base.slerp(m, c, min(1.0, t / 0.5)) if t <= 0.5 else base.slerp(c, o, (t - 0.5) / 0.5)
        dense.append(via)
    arcs = [0.0]
    for a, b in zip(dense[:-1], dense[1:]):
        arcs.append(arcs[-1] + math.acos(max(-1.0, min(1.0, base.vdot(a, b)))) * float(doc.get("radius_m", 1000.0)))
    length = arcs[-1] or 1.0
    sph_lat: List[float] = []
    for la, lo in path:
        p = base.latlon_to_dir(la, lo)
        # nearest course sample → signed lateral along side
        best_i, best_dot = 0, -2.0
        for i, bp in enumerate(dense):
            d = base.vdot(p, bp)
            if d > best_dot:
                best_dot, best_i = d, i
        bp, _tang, side = sample_course(dense, arcs, arcs[best_i])
        # signed meters ≈ radius * asin(p·side)
        sph_lat.append(math.asin(max(-1.0, min(1.0, base.vdot(p, side)))) * float(doc.get("radius_m", 1000.0)))
    max_abs = max(1e-6, max(abs(x) for x in sph_lat))

    def samp(arr, n=64):
        if len(arr) < 2:
            return [0.0] * n
        out = []
        for i in range(n):
            t = i / (n - 1)
            idx = t * (len(arr) - 1)
            j = int(idx)
            f = idx - j
            if j >= len(arr) - 1:
                out.append(arr[-1])
            else:
                out.append(arr[j] * (1 - f) + arr[j + 1] * f)
        return out

    ref_l = samp([v for _, v in sv_ref])
    sph_l = samp([x / max_abs for x in sph_lat])
    mr = sum(ref_l) / len(ref_l)
    ms = sum(sph_l) / len(sph_l)
    num = sum((a - mr) * (b - ms) for a, b in zip(ref_l, sph_l))
    den = math.sqrt(sum((a - mr) ** 2 for a in ref_l) * sum((b - ms) ** 2 for b in sph_l)) or 1.0
    corr = num / den
    mae = sum(abs(a - b) for a, b in zip(ref_l, sph_l)) / len(ref_l)
    metrics = {"lateral_corr": corr, "lateral_mae": mae, "out": str(out), "lateral_amp_m": doc.get("lateral_amp_m")}
    (ART / "river_sphere_vs_v5_metrics.json").write_text(
        json.dumps(metrics, indent=2), encoding="utf-8"
    )
    print("COMPARE", "corr", round(corr, 4), "mae", round(mae, 4), flush=True)
    print("WROTE", out, flush=True)
    return metrics


def fit_lateral_amp(
    mountain: LatLon,
    center: LatLon,
    ocean_prefer: LatLon | None = None,
    target_corr: float = 0.85,
    amps: Sequence[float] = (280, 340, 400, 460, 520),
) -> dict:
    v5 = load_v5_params()
    best = None
    for amp in amps:
        doc = generate_v5_sphere_river(
            mountain, center, ocean_prefer, lateral_amp_m=float(amp)
        )
        met = write_mollweide_compare(doc, v5, ART / "river_sphere_vs_v5_mollweide.png")
        score = met["lateral_corr"] - 0.15 * met["lateral_mae"]
        row = {"amp": amp, "corr": met["lateral_corr"], "mae": met["lateral_mae"], "score": score, "doc": doc}
        print("AMP_TRY", amp, "corr", round(met["lateral_corr"], 4), flush=True)
        if best is None or row["score"] > best["score"]:
            best = row
        if met["lateral_corr"] >= target_corr:
            break
    assert best is not None
    # rewrite best
    doc = generate_v5_sphere_river(
        mountain, center, ocean_prefer, lateral_amp_m=float(best["amp"])
    )
    write_mollweide_compare(doc, v5, ART / "river_sphere_vs_v5_mollweide.png")
    # also save solid-color sphere unwrap for review
    _save_solid_sphere_preview(doc, ART / "river_sphere_v5_solid.png")
    print("BEST_AMP", best["amp"], "corr", round(best["corr"], 4), flush=True)
    return doc


def _save_solid_sphere_preview(doc: dict, out: Path) -> None:
    from PIL import Image, ImageDraw

    w, h = 1024, 512
    img = Image.new("RGB", (w, h), (40, 170, 70))
    draw = ImageDraw.Draw(img)
    path = doc["path_latlon"]
    lons_u = _unwrap_lons([lo for _, lo in path])
    lon0 = sum(lons_u) / len(lons_u)
    pts = [mollweide_xy(la, lo, w, h, lon0_deg=lon0) for (la, _), lo in zip(path, lons_u)]
    for a, b in zip(pts[:-1], pts[1:]):
        if abs(a[0] - b[0]) > w * 0.25 or abs(a[1] - b[1]) > h * 0.25:
            continue
        draw.line([a, b], fill=(30, 110, 230), width=6)
    img.save(out)
    print("WROTE", out, flush=True)


if __name__ == "__main__":
    # default anchors (overridden by blender discover when previewing)
    m = (18.0, -40.0)
    c = (5.0, 25.0)
    # allow env override "lat,lon"
    if os.environ.get("SEW_RIVER_MOUNTAIN"):
        a, b = os.environ["SEW_RIVER_MOUNTAIN"].split(",")
        m = (float(a), float(b))
    if os.environ.get("SEW_RIVER_CENTER"):
        a, b = os.environ["SEW_RIVER_CENTER"].split(",")
        c = (float(a), float(b))
    fit_lateral_amp(m, c)
