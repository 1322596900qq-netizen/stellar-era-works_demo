# -*- coding: utf-8 -*-
"""M0 procedural forests (Round I2e).

Seedable L4: coverage-oriented forests (fill eligible land) driven by resource
field R. Irregular multi-lobe patches — NOT mountain-style exclusion packing.
Lesson from lakes H4: no stamped circular disks.
Does not import bpy — pure placement; build_m0_planet instances meshes/assets.
"""
from __future__ import annotations

import json
import math
import os
import random
from dataclasses import asdict, dataclass
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

import resources_m0
import poles_m0

Vec3 = Tuple[float, float, float]

DEFAULT_SEED = 20261103
DEFAULT_PARAMS: Dict = {
    "rule_version": "m0-forests-i2e",
    "substream": "L4_forest",
    # I2e: coverage packing (fill plates), NOT mountain-style exclusion
    "pine_cluster_count": 52,
    "pine_cluster_count_min": 40,
    "pine_cluster_count_max": 72,
    "pine_per_cluster": (140, 320),
    "pine_spread_m": (200.0, 380.0),
    "pine_min_sep_m": (9.0, 13.0),
    "pine_sep_floor_m": 7.5,
    "pine_sep_ceil_m": 16.0,
    "pine_height_m": (12.0, 22.0),
    "broadleaf_global_target": 1100,
    "broadleaf_min_sep_m": (22.0, 48.0),
    "broadleaf_height_m": (8.0, 16.0),
    "coast_clear_m": 110.0,
    "inland_water_margin_m": 28.0,
    "snow_core_scale": 0.55,
    # poles-i1: thin trees toward polar ice/tundra
    "polar_ice_core_abs_lat": 84.0,
    "polar_ice_edge_abs_lat": 78.5,
    "polar_tundra_core_abs_lat": 74.0,
    "polar_tundra_edge_abs_lat": 66.0,
    "polar_tree_hard_reject_abs_lat": 80.0,
    "polar_tree_fade_start_abs_lat": 62.0,
    "polar_tree_fade_end_abs_lat": 78.0,
    "polar_tundra_fertility": 0.55,
    "polar_ice_fertility": 0.35,
    "foot_boost_inner": 0.75,
    "foot_boost_outer": 2.60,
    "candidate_count": 4800,
    # Soft proximity only — forests may form continuous belts (<< mountain 2400m)
    "cluster_nms_min_sep_m": 320.0,
    "coverage_gap_m": 380.0,
    "coverage_fill_passes": True,
    "foot_ring_seeds_per_core": 6,
    "suitability_threshold": 0.24,
    "plain_max_suitability": 0.70,
    "fertility_normal": 1.0,
    "fertility_green": 1.3,
    "fertility_yellow": 0.7,
    "fertility_blocks": [],
    "yellow_core_scale": 0.72,
    "yellow_soft_scale": 1.15,
    "yellow_hard_reject": False,
    "yellow_blocks": [],
    "resource_water": 1.1,
    "resource_mineral": 1.2,
    "R_size_exponent": 1.25,
    "R_min": 0.55,
    "R_max": 1.90,
    "ore_ring_inner": 0.55,
    "ore_ring_outer": 3.10,
    "ore_ring_peak": 1.25,
    "patch_lobes_min": 2,
    "patch_lobes_max": 5,
    "patch_aspect_min": 1.40,
    "patch_aspect_max": 2.95,
    "patch_warp": 0.58,
    "patch_falloff_gamma": 1.45,
    "moisture_pull_m": 280.0,
    "moisture_boost": 0.24,
    "moisture_points": [],
    "pine_prefabs": ["pine_a", "pine_b", "pine_c"],
    "broadleaf_prefabs": ["broadleaf_a", "broadleaf_b", "broadleaf_c"],
}

@dataclass
class TreeInstance:
    id: str
    lat: float
    lon: float
    species: str  # pine | broadleaf
    prefab_id: str
    height_m: float
    yaw_deg: float
    crown_r_m: float
    layer: str = "forest"


def clamp(x: float, a: float = 0.0, b: float = 1.0) -> float:
    return a if x < a else b if x > b else x


def latlon_to_dir(lat: float, lon: float) -> Vec3:
    la = math.radians(lat)
    lo = math.radians(lon)
    cl = math.cos(la)
    return (cl * math.cos(lo), cl * math.sin(lo), math.sin(la))


def dir_to_latlon(d: Vec3) -> Tuple[float, float]:
    x, y, z = vnorm(d)
    lat = math.degrees(math.asin(clamp(z, -1.0, 1.0)))
    lon = math.degrees(math.atan2(y, x))
    return lat, lon


def vnorm(a: Vec3) -> Vec3:
    n = math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) or 1.0
    return (a[0] / n, a[1] / n, a[2] / n)


def vdot(a: Vec3, b: Vec3) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def vcross(a: Vec3, b: Vec3) -> Vec3:
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def angular_distance_m(a: Vec3, b: Vec3, radius_m: float) -> float:
    dot = clamp(vdot(vnorm(a), vnorm(b)), -1.0, 1.0)
    return radius_m * math.acos(dot)


def fibonacci_dirs(n: int) -> List[Vec3]:
    out: List[Vec3] = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(max(1, n)):
        y = 1.0 - (2.0 * i) / max(1, n - 1)
        r = math.sqrt(max(0.0, 1.0 - y * y))
        th = golden * i
        out.append(vnorm((r * math.cos(th), r * math.sin(th), y)))
    return out


def hash_u32(s: str, seed: int) -> int:
    h = seed & 0xFFFFFFFF
    for ch in s:
        h = (h * 16777619) ^ ord(ch)
        h &= 0xFFFFFFFF
    return h


def derived_rng(seed: int, stream: str) -> random.Random:
    return random.Random(hash_u32(stream, int(seed)))


def _pair(v) -> Tuple[float, float]:
    if isinstance(v, (list, tuple)) and len(v) >= 2:
        return float(v[0]), float(v[1])
    x = float(v)
    return x, x


def offset_latlon(lat: float, lon: float, dist_m: float, bearing: float, radius_m: float) -> Tuple[float, float]:
    """Move along great-circle by dist_m at bearing (rad from north-ish local)."""
    d = latlon_to_dir(lat, lon)
    # local east / north on sphere
    north_pole = (0.0, 0.0, 1.0)
    east = vnorm(vcross(north_pole, d))
    if abs(vdot(east, east)) < 1e-8:
        east = (1.0, 0.0, 0.0)
    north = vnorm(vcross(d, east))
    ang = dist_m / max(1.0, radius_m)
    move = vnorm((
        math.cos(ang) * d[0] + math.sin(ang) * (math.cos(bearing) * north[0] + math.sin(bearing) * east[0]),
        math.cos(ang) * d[1] + math.sin(ang) * (math.cos(bearing) * north[1] + math.sin(bearing) * east[1]),
        math.cos(ang) * d[2] + math.sin(ang) * (math.cos(bearing) * north[2] + math.sin(bearing) * east[2]),
    ))
    return dir_to_latlon(move)


def hash_noise(lat: float, lon: float, seed: float) -> float:
    # deterministic [0,1)
    x = math.sin(lat * 12.9898 + lon * 78.233 + seed * 0.017) * 43758.5453
    return x - math.floor(x)


def merge_params(overrides: Optional[Dict] = None) -> Dict:
    p = dict(DEFAULT_PARAMS)
    if overrides:
        for k, v in overrides.items():
            p[k] = v
    return p


def _mountain_cores(ore_zones: Sequence[Dict], footprint_specs: Sequence[Dict]) -> List[Dict]:
    cores: List[Dict] = []
    for z in list(ore_zones or []) + list(footprint_specs or []):
        lat = float(z.get("lat", 0.0))
        lon = float(z.get("lon", 0.0))
        br = float(z.get("base_r_m") or z.get("radius_m") or 100.0)
        cores.append({"lat": lat, "lon": lon, "dir": latlon_to_dir(lat, lon), "base_r_m": br})
    return cores


FERT_KEY_MAP = {
    "grass_dark": "green",
    "grass_light": "normal",
    "sand": "yellow",
    "meadow": "normal",
    "tundra": "tundra",
    "snow": "ice",
    "ice": "ice",
    "ice_blue": "ice",
}


def fertility_at(d: Vec3, lat: float, lon: float, radius_m: float, p: Dict) -> float:
    """Smooth fertility from Land color blocks: yellow~0.7, normal~1.0, green~1.3."""
    fn = float(p.get("fertility_normal", 1.0))
    fg = float(p.get("fertility_green", 1.3))
    fy = float(p.get("fertility_yellow", 0.7))
    blocks = p.get("fertility_blocks") or []
    if not blocks:
        # fallback: yellow_blocks alone pull toward yellow
        ypen = 0.0
        for yb in (p.get("yellow_blocks") or []):
            yd = yb.get("dir")
            if not yd:
                continue
            half_m = float(yb.get("half_m") or 0.0)
            if half_m <= 1.0:
                continue
            dist = angular_distance_m(d, yd, radius_m)
            t = clamp(1.0 - dist / (half_m * 1.05))
            ypen = max(ypen, t)
        return fn * (1.0 - ypen) + fy * ypen

    # Soft max-blend like paint_land_color_blocks
    best_w = 0.0
    best_f = fn
    wsum = 0.0
    fsum = 0.0
    for b in blocks:
        bd = b.get("dir")
        if not bd:
            continue
        half_m = float(b.get("half_m") or 0.0)
        if half_m <= 1.0:
            continue
        hard = float(b.get("hardness", 0.5))
        dist = angular_distance_m(d, bd, radius_m)
        # soft edge
        edge = half_m * (0.55 + 0.45 * hard)
        if dist >= edge * 1.25:
            continue
        t = clamp(1.0 - dist / max(1.0, edge))
        w = t ** (0.65 + 0.7 * hard)
        key = str(b.get("key") or "grass_light")
        band = FERT_KEY_MAP.get(key, "normal")
        if band == "green":
            f = fg
        elif band == "yellow":
            f = fy
        elif band == "tundra":
            f = float(p.get("polar_tundra_fertility", 0.55))
        elif band == "ice":
            f = float(p.get("polar_ice_fertility", 0.35))
        else:
            f = fn
        wsum += w
        fsum += w * f
        if w > best_w:
            best_w = w
            best_f = f
    if wsum <= 1e-6:
        base = fn
    else:
        mean = fsum / wsum
        base = clamp(0.55 * mean + 0.45 * best_f, 0.35, 1.45)
    # poles-i1 latitude pull (even without polar color blocks in fertility list)
    pp = {
        "ice_core_abs_lat": float(p.get("polar_ice_core_abs_lat", 84.0)),
        "ice_edge_abs_lat": float(p.get("polar_ice_edge_abs_lat", 78.5)),
        "tundra_core_abs_lat": float(p.get("polar_tundra_core_abs_lat", 74.0)),
        "tundra_edge_abs_lat": float(p.get("polar_tundra_edge_abs_lat", 66.0)),
        "tundra_fertility": float(p.get("polar_tundra_fertility", 0.55)),
        "ice_fertility": float(p.get("polar_ice_fertility", 0.35)),
    }
    return clamp(base * poles_m0.fertility_polar_mul(abs(lat), pp), 0.30, 1.45)


def resource_richness_at(
    d: Vec3,
    lat: float,
    lon: float,
    radius_m: float,
    p: Dict,
    cores: Sequence[Dict],
) -> Tuple[float, Dict[str, float]]:
    """Planet resource richness R = soil * water_term * ore_term."""
    soil = fertility_at(d, lat, lon, radius_m, p)
    moist, _ = moisture_pull(d, radius_m, p)
    ore_prox = resources_m0.ore_proximity(d, radius_m, cores, p)
    return resources_m0.combine_R(soil, moist, ore_prox, p)


def moisture_pull(d: Vec3, radius_m: float, p: Dict) -> Tuple[float, Optional[Vec3]]:
    """Boost near inland lakes/ponds; return (boost 0..1, nearest moisture dir)."""
    pts = p.get("moisture_points") or []
    pull_m = float(p.get("moisture_pull_m", 220.0))
    best = 0.0
    best_dir = None
    for mp in pts:
        md = mp.get("dir")
        if not md:
            continue
        dist = angular_distance_m(d, md, radius_m)
        # ring: not in water (handled elsewhere), peak ~40–180 m from center
        if dist < 35.0:
            continue
        if dist > pull_m * 1.4:
            continue
        mid = 0.45 * pull_m
        half = 0.55 * pull_m
        w = clamp(1.0 - abs(dist - mid) / max(1.0, half))
        if w > best:
            best = w
            best_dir = md
    return best, best_dir


def suitability_at(
    d: Vec3,
    lat: float,
    lon: float,
    radius_m: float,
    p: Dict,
    is_water_latlon: Callable,
    cores: Sequence[Dict],
    rng_noise_seed: float,
) -> Tuple[float, Dict[str, float]]:
    info = {
        "coast": 0.0, "snow": 0.0, "foot": 0.0, "noise": 0.0,
        "yellow": 0.0, "fertility": 1.0, "moisture": 0.0,
    }
    coast_m = float(p["coast_clear_m"])
    if is_water_latlon(lat, lon, margin_m=coast_m):
        return 0.0, info

    fert = fertility_at(d, lat, lon, radius_m, p)
    info["fertility"] = fert

    # optional hard yellow core (usually off in I2c — fertility handles sparseness)
    y_core = float(p.get("yellow_core_scale", 0.72))
    y_soft = float(p.get("yellow_soft_scale", 1.15))
    y_hard = bool(p.get("yellow_hard_reject", False))
    yellow_pen = 0.0
    for yb in (p.get("yellow_blocks") or []):
        yd = yb.get("dir")
        if yd is None:
            continue
        half_m = float(yb.get("half_m") or 0.0)
        if half_m <= 1.0:
            continue
        dist = angular_distance_m(d, yd, radius_m)
        if dist < half_m * y_core:
            info["yellow"] = 1.0
            if y_hard:
                return 0.0, info
            yellow_pen = max(yellow_pen, 0.35)
        elif dist < half_m * y_soft:
            yellow_pen = max(yellow_pen, 0.15)
            info["yellow"] = max(info["yellow"], 0.5)

    near_coast = is_water_latlon(lat, lon, margin_m=coast_m * 1.6)
    if near_coast:
        info["coast"] = 0.35

    snow_scale = float(p["snow_core_scale"])
    inner = float(p["foot_boost_inner"])
    outer = float(p["foot_boost_outer"])
    foot = 0.0
    snow = 0.0
    for c in cores:
        dist = angular_distance_m(d, c["dir"], radius_m)
        br = max(40.0, float(c["base_r_m"]))
        if dist < br * snow_scale:
            snow = 1.0
            break
        if br * inner <= dist <= br * outer:
            mid = 0.5 * (inner + outer) * br
            half = 0.5 * (outer - inner) * br
            foot = max(foot, 1.0 - abs(dist - mid) / max(1.0, half))
    if snow >= 1.0:
        info["snow"] = 1.0
        return 0.0, info
    info["foot"] = foot

    # poles-i1: reject / thin toward polar ice
    pp = {
        "ice_core_abs_lat": float(p.get("polar_ice_core_abs_lat", 84.0)),
        "ice_edge_abs_lat": float(p.get("polar_ice_edge_abs_lat", 78.5)),
        "tundra_core_abs_lat": float(p.get("polar_tundra_core_abs_lat", 74.0)),
        "tundra_edge_abs_lat": float(p.get("polar_tundra_edge_abs_lat", 66.0)),
        "tree_hard_reject_abs_lat": float(p.get("polar_tree_hard_reject_abs_lat", 80.0)),
        "tree_fade_start_abs_lat": float(p.get("polar_tree_fade_start_abs_lat", 62.0)),
        "tree_fade_end_abs_lat": float(p.get("polar_tree_fade_end_abs_lat", 78.0)),
        "tundra_fertility": float(p.get("polar_tundra_fertility", 0.55)),
        "ice_fertility": float(p.get("polar_ice_fertility", 0.35)),
    }
    ice_w, tu_w = poles_m0.polar_weights(abs(lat), pp)
    info["polar_ice"] = ice_w
    info["polar_tundra"] = tu_w
    polar_tree = poles_m0.tree_polar_factor(abs(lat), pp)
    info["polar_tree"] = polar_tree
    if polar_tree <= 0.02:
        info["snow"] = max(info["snow"], 1.0)
        return 0.0, info

    n1 = hash_noise(lat, lon, rng_noise_seed)
    n2 = hash_noise(lat * 1.7, lon * 1.3, rng_noise_seed + 11.0)
    noise = 0.55 * n1 + 0.45 * n2
    info["noise"] = noise
    lat_term = 1.0 - clamp(abs(lat) / 75.0) * 0.25

    moist, _ = moisture_pull(d, radius_m, p)
    info["moisture"] = moist
    moist_b = float(p.get("moisture_boost", 0.22)) * moist

    ore_prox = resources_m0.ore_proximity(d, radius_m, cores, p)
    R, rinfo = resources_m0.combine_R(fert, moist, ore_prox, p)
    info["ore_prox"] = ore_prox
    info["R"] = R
    info["water_term"] = rinfo["water_term"]
    info["ore_term"] = rinfo["ore_term"]

    # R modulates suitability: water∩fertile preferred as large-forest seeds
    r_term = 0.78 + 0.40 * ((R - 0.7) / 0.9)  # ~0.78..1.22

    suit = 0.24 + 0.34 * noise + 0.34 * foot + 0.08 * lat_term + moist_b + 0.10 * ore_prox
    suit *= r_term
    suit *= max(0.05, float(info.get("polar_tree", 1.0)))
    if yellow_pen > 0.0:
        suit *= max(0.0, 1.0 - yellow_pen)
    if near_coast:
        suit -= 0.28
    if float(info.get("polar_tundra", 0.0)) > 0.35:
        suit *= 0.55  # sparse scrub on tundra
    return clamp(suit), info


def _patch_major_bearing(
    cen_lat: float,
    cen_lon: float,
    cen_dir: Vec3,
    radius_m: float,
    cores: Sequence[Dict],
    p: Dict,
    rng: random.Random,
) -> float:
    """Prefer elongation along mountain-foot arc or toward inland moisture."""
    # mountain foot: tangent = perpendicular to radial from nearest core
    best_core = None
    best_d = 1e18
    for c in cores:
        dist = angular_distance_m(cen_dir, c["dir"], radius_m)
        br = float(c["base_r_m"])
        if br * 0.7 <= dist <= br * 2.5 and dist < best_d:
            best_d = dist
            best_core = c
    if best_core is not None:
        # bearing of tangent: offset 90° from direction toward core
        # approximate: random pick of two tangent senses
        # compute bearing toward core then +pi/2
        # crude: use lon/lat delta
        dlat = best_core["lat"] - cen_lat
        dlon = (best_core["lon"] - cen_lon + 180) % 360 - 180
        toward = math.atan2(dlon, dlat)
        return toward + (math.pi * 0.5 if rng.random() < 0.5 else -math.pi * 0.5)

    moist, md = moisture_pull(cen_dir, radius_m, p)
    if md is not None and moist > 0.15:
        mlat, mlon = dir_to_latlon(md)
        dlat = mlat - cen_lat
        dlon = (mlon - cen_lon + 180) % 360 - 180
        return math.atan2(dlon, dlat)

    return rng.random() * math.pi * 2.0


def scatter_irregular_patch(
    center_lat: float,
    center_lon: float,
    count: int,
    spread_m: float,
    min_sep_m: float,
    radius_m: float,
    rng: random.Random,
    accept: Callable[[float, float], bool],
    cores: Sequence[Dict],
    p: Dict,
    noise_seed: float,
    resource_fn: Optional[Callable[[float, float], float]] = None,
) -> List[Tuple[float, float]]:
    """Multi-lobe warped blob; local R drives accept + spacing (no disks)."""
    cen_dir = latlon_to_dir(center_lat, center_lon)
    n_lobes = int(rng.randint(int(p.get("patch_lobes_min", 2)), int(p.get("patch_lobes_max", 4))))
    aspect = float(rng.uniform(float(p.get("patch_aspect_min", 1.45)), float(p.get("patch_aspect_max", 2.75))))
    warp = float(p.get("patch_warp", 0.55))
    gamma = float(p.get("patch_falloff_gamma", 1.55))
    major_b = _patch_major_bearing(center_lat, center_lon, cen_dir, radius_m, cores, p, rng)
    sep_floor = float(p.get("pine_sep_floor_m", 8.0))
    sep_ceil = float(p.get("pine_sep_ceil_m", 17.0))

    lobes: List[Dict] = []
    for i in range(n_lobes):
        along = (rng.random() * 2.0 - 1.0) * spread_m * 0.42
        across = (rng.random() * 2.0 - 1.0) * spread_m * 0.22 / aspect
        along += (hash_noise(center_lat + i, center_lon, noise_seed + i) - 0.5) * spread_m * warp * 0.30
        across += (hash_noise(center_lat, center_lon + i * 3.1, noise_seed + 7 + i) - 0.5) * spread_m * warp * 0.22
        dist = math.hypot(along, across)
        bearing = major_b + (math.atan2(across, along) if dist > 1e-6 else 0.0)
        la, lo = offset_latlon(center_lat, center_lon, dist, bearing, radius_m)
        r_major = spread_m * rng.uniform(0.42, 0.68)
        r_minor = r_major / aspect * rng.uniform(0.88, 1.12)
        lobes.append({
            "lat": la, "lon": lo, "dir": latlon_to_dir(la, lo),
            "r_major": r_major, "r_minor": r_minor,
            "orient": major_b + rng.uniform(-0.30, 0.30),
        })

    geo: List[Tuple[float, float, float, float]] = []  # la, lo, w, R
    target_geo = max(count * 5, count + 80)
    attempts = 0
    max_geo = max(400, count * 32)
    while len(geo) < target_geo and attempts < max_geo:
        attempts += 1
        lobe = lobes[rng.randrange(len(lobes))]
        ang_off = rng.random() * math.pi * 2.0
        u = rng.random() ** 0.62
        rm, rn = lobe["r_major"], lobe["r_minor"]
        finger = 0.72 + 0.40 * hash_noise(attempts * 0.017, lobe["lat"], noise_seed + 19.0)
        x = rm * u * math.cos(ang_off) * finger
        y = rn * u * math.sin(ang_off) * finger
        x += (hash_noise(attempts * 0.01, lobe["lon"], noise_seed) - 0.5) * rm * warp * 0.25
        y += (hash_noise(lobe["lat"], attempts * 0.02, noise_seed + 3) - 0.5) * rn * warp * 0.25
        dist = math.hypot(x, y)
        bearing = lobe["orient"] + math.atan2(y, x)
        la, lo = offset_latlon(lobe["lat"], lobe["lon"], dist, bearing, radius_m)
        w = clamp(1.0 - u) ** gamma
        if w < 0.05:
            continue
        Rx = 1.0
        if resource_fn is not None:
            Rx = float(resource_fn(la, lo))
        # denser accept where R high / core weight high
        accept_p = (0.22 + 0.55 * w) * (0.70 + 0.45 * ((Rx - 0.7) / 0.9))
        accept_p = clamp(accept_p, 0.08, 0.98)
        if rng.random() > accept_p:
            continue
        geo.append((la, lo, w, Rx))

    geo.sort(key=lambda g: (g[2] * (0.85 + 0.30 * ((g[3] - 0.7) / 0.9))), reverse=True)
    pts: List[Tuple[float, float]] = []
    dirs: List[Vec3] = []
    seps: List[float] = []
    for la, lo, _w, Rx in geo:
        if len(pts) >= count:
            break
        if not accept(la, lo):
            continue
        d = latlon_to_dir(la, lo)
        local_sep = resources_m0.sep_from_R(min_sep_m, Rx, sep_floor, sep_ceil)
        ok = True
        for pd, ps in zip(dirs, seps):
            need = 0.5 * (local_sep + ps)
            if angular_distance_m(d, pd, radius_m) < need:
                ok = False
                break
        if ok:
            pts.append((la, lo))
            dirs.append(d)
            seps.append(local_sep)
    return pts


def build_forests(
    seed: int,
    radius_m: float,
    field_fn: Optional[Callable] = None,
    threshold: Optional[float] = None,
    is_water_latlon: Optional[Callable] = None,
    is_land_dir: Optional[Callable] = None,
    ore_zones: Optional[Sequence[Dict]] = None,
    footprint_specs: Optional[Sequence[Dict]] = None,
    params: Optional[Dict] = None,
) -> Dict[str, Any]:
    p = merge_params(params)
    rng = derived_rng(int(seed), str(p.get("substream", "L4_forest")))
    if is_water_latlon is None:
        is_water_latlon = lambda la, lo, margin_m=0.0: False  # noqa: E731

    def land_ok_dir(d: Vec3) -> bool:
        if is_land_dir is not None:
            return bool(is_land_dir(d))
        la, lo = dir_to_latlon(d)
        return not is_water_latlon(la, lo, margin_m=0.0)

    cores = _mountain_cores(ore_zones or [], footprint_specs or [])

    # Normalize fertility + yellow blocks to dirs + half arc length (m)
    def _norm_blocks(raw, default_key=None):
        out = []
        for b in list(raw or []):
            if isinstance(b, (list, tuple)) and len(b) >= 4:
                lat, lon, half_deg, key = float(b[0]), float(b[1]), float(b[2]), str(b[3])
                hard = float(b[4]) if len(b) > 4 else 0.5
            else:
                lat = float(b.get("lat", 0.0))
                lon = float(b.get("lon", 0.0))
                half_deg = float(b.get("half_angle_deg") or b.get("half_deg") or 30.0)
                key = str(b.get("key") or default_key or "grass_light")
                hard = float(b.get("hardness", 0.5))
            half_m = math.radians(half_deg) * radius_m
            out.append({
                "lat": lat, "lon": lon, "dir": latlon_to_dir(lat, lon),
                "half_m": half_m, "half_angle_deg": half_deg, "key": key, "hardness": hard,
            })
        return out

    p["fertility_blocks"] = _norm_blocks(p.get("fertility_blocks") or [])
    # yellow from sand keys if not provided
    yblocks = _norm_blocks(p.get("yellow_blocks") or [])
    if not yblocks:
        yblocks = [b for b in p["fertility_blocks"] if b.get("key") == "sand"]
    p["yellow_blocks"] = yblocks

    # moisture points
    mpts = []
    for mp in list(p.get("moisture_points") or []):
        lat = float(mp.get("lat", 0.0))
        lon = float(mp.get("lon", 0.0))
        mpts.append({"lat": lat, "lon": lon, "dir": latlon_to_dir(lat, lon), "kind": mp.get("kind", "lake")})
    p["moisture_points"] = mpts

    noise_seed = float(hash_u32("suit_noise", int(seed)) % 10000)

    # --- candidate land samples with suitability ---
    n_cand = int(p.get("candidate_count", 2200))
    cands: List[Dict] = []
    for d in fibonacci_dirs(n_cand):
        if not land_ok_dir(d):
            continue
        lat, lon = dir_to_latlon(d)
        if is_water_latlon(lat, lon, margin_m=float(p["coast_clear_m"]) * 0.35):
            continue
        suit, info = suitability_at(d, lat, lon, radius_m, p, is_water_latlon, cores, noise_seed)
        if suit <= 0.0:
            continue
        R_val = float(info.get("R") or 1.0)
        cands.append({"lat": lat, "lon": lon, "dir": d, "suit": suit, "info": info, "fert": info.get("fertility", 1.0), "R": R_val})

    thr = float(p["suitability_threshold"])
    forestish = [c for c in cands if c["suit"] >= thr]
    nms_sep = float(p["cluster_nms_min_sep_m"])
    cov_gap = float(p.get("coverage_gap_m", nms_sep * 1.15))
    centers: List[Dict] = []
    n_want = int(p.get("pine_cluster_count", 48))
    n_want = max(int(p.get("pine_cluster_count_min", 36)), min(int(p.get("pine_cluster_count_max", 72)), n_want))

    def _far_from_centers(d: Vec3, sep: float) -> bool:
        for e in centers:
            if angular_distance_m(d, e["dir"], radius_m) < sep:
                return False
        return True

    def _add_center(c: Dict, tag: str = "suit") -> bool:
        if not _far_from_centers(c["dir"], nms_sep * 0.92):
            return False
        c = dict(c)
        c["seed_tag"] = tag
        centers.append(c)
        return True

    # --- A. Mountain-foot ring seeds (forested up to rock/snow) ---
    n_ring = int(p.get("foot_ring_seeds_per_core", 6))
    for core in cores:
        br = max(40.0, float(core["base_r_m"]))
        ring_r = br * float(rng.uniform(0.95, 1.85))
        base_az = rng.random() * math.pi * 2.0
        for k in range(n_ring):
            az = base_az + (2.0 * math.pi * k / n_ring) + rng.uniform(-0.15, 0.15)
            la, lo = offset_latlon(core["lat"], core["lon"], ring_r, az, radius_m)
            d = latlon_to_dir(la, lo)
            if not land_ok_dir(d):
                continue
            if is_water_latlon(la, lo, margin_m=float(p["coast_clear_m"]) * 0.5):
                continue
            suit, info = suitability_at(d, la, lo, radius_m, p, is_water_latlon, cores, noise_seed)
            if suit <= 0.05 or info.get("snow", 0.0) >= 1.0:
                continue
            R_val = float(info.get("R") or 1.0)
            cand = {
                "lat": la, "lon": lo, "dir": d, "suit": max(suit, 0.45),
                "info": info, "fert": info.get("fertility", 1.0), "R": R_val,
            }
            _add_center(cand, tag="foot_ring")

    # --- B. Ranked fill on green / high-R / foot land ---
    ordered = sorted(
        forestish,
        key=lambda x: (
            x["info"].get("foot", 0.0) * 1.15
            + x["suit"]
            + 0.65 * (x.get("R", x.get("fert", 1.0)) - 0.7)
            + 0.22 * x["info"].get("moisture", 0.0)
            + 0.18 * x["info"].get("ore_prox", 0.0)
        ),
        reverse=True,
    )
    for c in ordered:
        if len(centers) >= n_want:
            break
        Rv = float(c.get("R", c.get("fert", 1.0)))
        if Rv < 0.85 and rng.random() < 0.22:
            continue
        if Rv < 0.95 and c["info"].get("foot", 0.0) < 0.2 and rng.random() < 0.12:
            continue
        _add_center(c, tag="ranked")

    # --- C. Coverage gap fill: no large empty eligible plate ---
    if bool(p.get("coverage_fill_passes", True)):
        max_c = int(p.get("pine_cluster_count_max", 72))
        pool = sorted(
            [c for c in cands if c["suit"] >= thr * 0.72],
            key=lambda x: x.get("R", 1.0) + x["info"].get("foot", 0.0),
            reverse=True,
        )
        for c in pool:
            if len(centers) >= max_c:
                break
            if not _far_from_centers(c["dir"], cov_gap):
                continue
            Rv = float(c.get("R", 1.0))
            if Rv < 0.78 and rng.random() < 0.55:
                continue
            _add_center(c, tag="coverage_gap")

    _tag_counts = {}
    for c in centers:
        _tag_counts[c.get("seed_tag", "?")] = _tag_counts.get(c.get("seed_tag", "?"), 0) + 1
    print(
        "FOREST_CENTERS", len(centers), "want", n_want,
        "nms", nms_sep, "cov_gap", cov_gap, "tags", _tag_counts,
        flush=True,
    )

    pine_prefabs = list(p.get("pine_prefabs") or ["pine_a"])
    broad_prefabs = list(p.get("broadleaf_prefabs") or ["broadleaf_a"])
    h_pine = _pair(p["pine_height_m"])
    h_broad = _pair(p["broadleaf_height_m"])
    per_cl = _pair(p["pine_per_cluster"])
    spr = _pair(p["pine_spread_m"])
    sep_p = _pair(p["pine_min_sep_m"])
    inland_m = float(p["inland_water_margin_m"])
    coast_m = float(p["coast_clear_m"])

    stats = {
        "candidates_land": len(cands),
        "forestish": len(forestish),
        "centers": len(centers),
        "rejected_water": 0,
        "rejected_coast": 0,
        "rejected_snow": 0,
        "rejected_yellow": 0,
        "rejected_sep": 0,
        "pines": 0,
        "broadleafs": 0,
        "fertility_mean_centers": 0.0,
        "R_mean_centers": 0.0,
        "R_min_centers": 0.0,
        "R_max_centers": 0.0,
        "patch_mode": "irregular_multi_lobe_R_coverage",
    }
    if centers:
        stats["fertility_mean_centers"] = round(
            sum(c.get("fert", 1.0) for c in centers) / len(centers), 3
        )
        Rs = [float(c.get("R", c.get("fert", 1.0))) for c in centers]
        stats["R_mean_centers"] = round(sum(Rs) / len(Rs), 3)
        stats["R_min_centers"] = round(min(Rs), 3)
        stats["R_max_centers"] = round(max(Rs), 3)

    instances: List[TreeInstance] = []
    occupied: List[Vec3] = []

    def hard_accept(la: float, lo: float, for_plain: bool = False) -> bool:
        # Single margin query (coast_clear dominates inland_water_margin) — cuts field lookups ~2x
        margin = max(inland_m, coast_m) if not for_plain else max(inland_m, coast_m * 0.85)
        # Cheap point check first (margin 0), then one margin ring
        if is_water_latlon(la, lo, margin_m=0.0):
            stats["rejected_water"] += 1
            return False
        if is_water_latlon(la, lo, margin_m=margin):
            stats["rejected_coast"] += 1
            return False
        d = latlon_to_dir(la, lo)
        hard_lat = float(p.get("polar_tree_hard_reject_abs_lat", 80.0))
        if abs(la) >= hard_lat:
            stats["rejected_snow"] += 1
            return False
        for c in cores:
            dist = angular_distance_m(d, c["dir"], radius_m)
            if dist < float(c["base_r_m"]) * float(p["snow_core_scale"]):
                stats["rejected_snow"] += 1
                return False
        if bool(p.get("yellow_hard_reject", False)):
            y_core = float(p.get("yellow_core_scale", 0.72))
            for yb in (p.get("yellow_blocks") or []):
                yd = yb.get("dir")
                if not yd:
                    continue
                if angular_distance_m(d, yd, radius_m) < float(yb.get("half_m") or 0.0) * y_core:
                    stats["rejected_yellow"] += 1
                    return False
        return True

    def far_enough(d: Vec3, min_sep: float) -> bool:
        for o in occupied:
            if angular_distance_m(d, o, radius_m) < min_sep:
                stats["rejected_sep"] += 1
                return False
        return True

    # --- irregular pine patches (R-scaled size + local spacing) ---
    print("FOREST_PATCHES", len(centers), "mode", stats.get("patch_mode"), flush=True)
    size_exp = float(p.get("R_size_exponent", 1.35))
    for ci, cen in enumerate(centers):
        R_c = float(cen.get("R") or cen.get("info", {}).get("R") or 1.0)
        if "R" not in cen or R_c <= 0.0:
            R_c, rinfo = resource_richness_at(cen["dir"], cen["lat"], cen["lon"], radius_m, p, cores)
            cen["R"] = R_c
            cen["rinfo"] = rinfo
        fert = float(cen.get("fert") or cen.get("info", {}).get("fertility") or 1.0)
        size_mul = resources_m0.size_mul_from_R(R_c, size_exp)
        # high variance: water∩fertile much larger; barren smaller
        cnt_scale = float(p.get("pine_count_scale", 1.0))
        count = int(round(rng.uniform(per_cl[0], per_cl[1]) * size_mul * cnt_scale))
        count = max(int(round(55 * cnt_scale)), count)
        spread = float(rng.uniform(spr[0], spr[1])) * size_mul
        spread = max(120.0, spread)
        base_sep = float(rng.uniform(sep_p[0], sep_p[1]))

        # Fast R approx for scatter: falloff from center R (full R too slow at I2e scale)
        def _res_fn(la, lo, _Rc=R_c, _clat=cen["lat"], _clon=cen["lon"], _spr=spread):
            # angular-ish planar proxy
            dlat = (la - _clat) * (math.pi / 180.0) * radius_m
            dlon = (lo - _clon) * math.cos(math.radians(_clat)) * (math.pi / 180.0) * radius_m
            dist = math.hypot(dlat, dlon)
            t = clamp(1.0 - dist / max(80.0, _spr * 1.05))
            # edge slightly poorer
            return clamp(_Rc * (0.82 + 0.22 * t), 0.55, 1.90)

        pts = scatter_irregular_patch(
            cen["lat"], cen["lon"], count, spread, base_sep, radius_m, rng,
            accept=lambda la, lo: hard_accept(la, lo, for_plain=False),
            cores=cores, p=p, noise_seed=noise_seed + ci * 17.0,
            resource_fn=_res_fn,
        )
        for pi, (la, lo) in enumerate(pts):
            d = latlon_to_dir(la, lo)
            Rx = float(_res_fn(la, lo))
            local_sep = resources_m0.sep_from_R(
                base_sep, Rx,
                float(p.get("pine_sep_floor_m", 8.0)),
                float(p.get("pine_sep_ceil_m", 17.0)),
            )
            if not far_enough(d, local_sep * 0.92):
                continue
            t = rng.random()
            height = h_pine[0] + (h_pine[1] - h_pine[0]) * (0.15 + 0.85 * (t ** 0.7))
            if rng.random() < 0.18:
                height *= rng.uniform(0.55, 0.75)
            height = clamp(height, h_pine[0] * 0.55, h_pine[1])
            prefab = pine_prefabs[(ci + pi) % len(pine_prefabs)]
            crown = min(5.0, 2.2 + height * 0.14) * rng.uniform(0.9, 1.05)
            crown = min(5.0, crown)
            instances.append(TreeInstance(
                id=f"pine_{ci:02d}_{pi:03d}",
                lat=round(la, 5), lon=round(lo, 5),
                species="pine", prefab_id=prefab,
                height_m=round(height, 2),
                yaw_deg=round(rng.uniform(0, 360), 1),
                crown_r_m=round(crown, 2),
                layer="forest",
            ))
            occupied.append(d)
            stats["pines"] += 1
        print(
            "FOREST_PATCH_DONE", ci,
            "pines_so_far", stats["pines"],
            "R", round(R_c, 3),
            "size_mul", round(size_mul, 2),
            "n_pts", len(pts),
            "spread", round(spread, 1),
            flush=True,
        )

    # --- plain broadleaf (fertility-weighted density) ---
    sep_b = _pair(p["broadleaf_min_sep_m"])
    target = int(p["broadleaf_global_target"])
    plain_max = float(p["plain_max_suitability"])
    plain_pool = [c for c in cands if 0.10 < c["suit"] < plain_max and c["info"].get("foot", 0.0) < 0.55]
    # weight shuffle: fertile first with jitter
    plain_pool.sort(key=lambda c: c.get("R", c.get("fert", 1.0)) + rng.random() * 0.15, reverse=True)
    bi = 0
    for c in plain_pool:
        if stats["broadleafs"] >= target:
            break
        fert = float(c.get("fert", 1.0))
        Rx = float(c.get("R", fert))
        # low R sparsifies: skip more often
        skip_p = clamp(0.55 - 0.40 * ((Rx - 0.7) / 0.9), 0.05, 0.55)
        if rng.random() < skip_p:
            continue
        la, lo = c["lat"], c["lon"]
        if not hard_accept(la, lo, for_plain=True):
            continue
        d = c["dir"]
        base = float(rng.uniform(sep_b[0], sep_b[1]))
        min_sep = resources_m0.sep_from_R(base, Rx, floor_m=28.0, ceil_m=85.0)
        if not far_enough(d, min_sep):
            continue
        height = float(rng.uniform(h_broad[0], h_broad[1]))
        prefab = broad_prefabs[bi % len(broad_prefabs)]
        crown = min(5.0, max(3.0, height * 0.28)) * rng.uniform(0.92, 1.06)
        crown = min(5.0, max(3.0, crown))
        instances.append(TreeInstance(
            id=f"broad_{bi:03d}",
            lat=round(la, 5), lon=round(lo, 5),
            species="broadleaf", prefab_id=prefab,
            height_m=round(height, 2),
            yaw_deg=round(rng.uniform(0, 360), 1),
            crown_r_m=round(crown, 2),
            layer="plain",
        ))
        occupied.append(d)
        stats["broadleafs"] += 1
        bi += 1

    payload = {
        "rule_version": p["rule_version"],
        "seed": int(seed),
        "substream": p.get("substream", "L4_forest"),
        "params": {
            "coast_clear_m": coast_m,
            "inland_water_margin_m": inland_m,
            "pine_cluster_count": len(centers),
            "broadleaf_global_target": target,
            "fertility_green": p.get("fertility_green"),
            "fertility_yellow": p.get("fertility_yellow"),
            "resource_water": p.get("resource_water"),
            "resource_mineral": p.get("resource_mineral"),
            "patch_mode": "irregular_multi_lobe_R_coverage",
            "R_size_exponent": p.get("R_size_exponent"),
        },
        "centers": [
            {
                "lat": round(c["lat"], 4), "lon": round(c["lon"], 4),
                "suit": round(c["suit"], 3),
                "fert": round(c.get("fert", 1.0), 3),
                "R": round(float(c.get("R", c.get("fert", 1.0))), 3),
            }
            for c in centers
        ],
        "trees": [asdict(t) for t in instances],
        "stats": stats,
        "notes": (
            "I2e: coverage fill (not mountain exclusion); R-driven size/sep; irregular multi-lobe; "
            "size~R^1.35; intra-forest sep from local R; assets under resources/models/trees/"
        ),
    }
    return payload


def write_trees_json(path: str, forests: Dict) -> None:
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(forests, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    out = build_forests(
        DEFAULT_SEED, 2000.0,
        is_water_latlon=lambda la, lo, margin_m=0.0: False,
        is_land_dir=lambda d: True,
        ore_zones=[{"lat": 40.0, "lon": -30.0, "base_r_m": 110.0}],
        params={
            "pine_cluster_count": 3, "broadleaf_global_target": 20, "candidate_count": 400,
            "fertility_blocks": [
                (40.0, -30.0, 25.0, "grass_dark", 0.5),
                (10.0, 40.0, 30.0, "sand", 0.5),
            ],
        },
    )
    print("SMOKE", out["stats"], "rule", out["rule_version"])
