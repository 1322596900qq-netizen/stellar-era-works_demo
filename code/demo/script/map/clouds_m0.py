# -*- coding: utf-8 -*-
"""M0 procedural clouds (Round clouds-i1).

Seedable L6: soft white multi-puff clusters above the planet — like hydrology
(irregular / field-driven), NOT tree-style mesh assets and NOT hard ellipse stamps.
i1b: ~2.5× clusters vs i1; ~30% puffs seeded larger (1.4–1.8×).
Does not import bpy — pure placement; build_m0_planet instances soft spheres.
"""
from __future__ import annotations

import json
import math
import random
from dataclasses import asdict, dataclass
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

Vec3 = Tuple[float, float, float]

DEFAULT_SEED = 20261103
DEFAULT_PARAMS: Dict = {
    "rule_version": "m0-clouds-i1b",
    "substream": "L6_clouds",
    "cluster_count": 35,
    "cluster_count_min": 30,
    "cluster_count_max": 40,
    "puffs_per_cluster": (4, 8),
    # Height above surface (m). Concept: low popcorn layer hugging planet.
    "height_m": (70.0, 160.0),
    # Horizontal envelope of one cluster (m along tangent)
    "spread_m": (55.0, 130.0),
    "puff_radius_m": (14.0, 38.0),
    "cluster_nms_arc_m": 260.0,  # denser packing for ~2.5× vs i1 (420→260)
    "candidate_count": 1400,
    # Prefer near coasts / water margin (concept often sits on horizon/coast)
    "coast_prefer_m": 380.0,
    "coast_prefer_boost": 0.35,
    "over_water_ok": True,
    "over_land_ok": True,
    "min_land_clear_m": 0.0,
    # Irregular lobe warp (H4 lesson)
    "lobe_warp": 0.55,
    "aspect_min": 1.25,
    "aspect_max": 2.40,
    "flatten_z": (0.55, 0.82),  # vertical squash of puffs
    # i1b: fraction of puffs get a seeded linear size boost
    "large_puff_fraction": 0.30,
    "large_puff_scale": (1.40, 1.80),
    "notes": "i1b：数量约2.5×；约30% puff 放大1.4–1.8×；概念低空软白团",
}


@dataclass
class CloudPuff:
    id: str
    lat: float
    lon: float
    height_above_m: float
    radius_m: float
    scale: Tuple[float, float, float]
    cluster_id: str


@dataclass
class CloudCluster:
    id: str
    lat: float
    lon: float
    height_above_m: float
    spread_m: float
    puff_count: int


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
    d = clamp(vdot(vnorm(a), vnorm(b)), -1.0, 1.0)
    return radius_m * math.acos(d)


def hash_noise(x: float, y: float, z: float, salt: float = 0.0) -> float:
    s = math.sin(x * 127.1 + y * 311.7 + z * 74.7 + salt * 19.3) * 43758.5453
    return s - math.floor(s)


def fibonacci_dirs(n: int) -> List[Vec3]:
    out: List[Vec3] = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        y = 1.0 - (i / max(1.0, n - 1)) * 2.0
        r = math.sqrt(max(0.0, 1.0 - y * y))
        th = golden * i
        out.append(vnorm((math.cos(th) * r, y, math.sin(th) * r)))
    return out


def _pair(v, default=(0.0, 1.0)):
    if isinstance(v, (list, tuple)) and len(v) >= 2:
        return float(v[0]), float(v[1])
    return float(default[0]), float(default[1])


def tangent_basis(n: Vec3) -> Tuple[Vec3, Vec3]:
    north = (0.0, 0.0, 1.0)
    east = vcross(north, n)
    if vdot(east, east) < 1e-8:
        east = vcross((0.0, 1.0, 0.0), n)
    east = vnorm(east)
    north_t = vnorm(vcross(n, east))
    return east, north_t


def build_clouds(
    seed: int,
    radius_m: float,
    params: Optional[Dict] = None,
    is_water_latlon: Optional[Callable] = None,
) -> Dict[str, Any]:
    """Return clusters + puff instances (lat/lon/height/radius)."""
    p = dict(DEFAULT_PARAMS)
    if params:
        p.update({k: v for k, v in params.items() if k not in ("notes",)})
    rng = random.Random(int(seed) ^ 0xC10DD5)
    n_want = int(p.get("cluster_count", 14))
    n_want = max(int(p.get("cluster_count_min", 10)), min(int(p.get("cluster_count_max", 18)), n_want))
    nms = float(p.get("cluster_nms_arc_m", 420.0))
    cand_n = int(p.get("candidate_count", 900))
    coast_m = float(p.get("coast_prefer_m", 380.0))
    coast_boost = float(p.get("coast_prefer_boost", 0.35))
    over_water = bool(p.get("over_water_ok", True))
    over_land = bool(p.get("over_land_ok", True))

    # Candidate dirs + score
    dirs = fibonacci_dirs(cand_n)
    scored: List[Tuple[float, Vec3, float, float]] = []
    for i, d in enumerate(dirs):
        lat, lon = dir_to_latlon(d)
        # jitter
        jlat = lat + (hash_noise(lat, lon, seed, 1) - 0.5) * 6.0
        jlon = lon + (hash_noise(lat, lon, seed, 2) - 0.5) * 8.0
        d2 = latlon_to_dir(jlat, jlon)
        lat, lon = dir_to_latlon(d2)
        water = False
        near_coast = False
        if is_water_latlon is not None:
            try:
                water = bool(is_water_latlon(lat, lon, margin_m=0.0))
                near_coast = bool(is_water_latlon(lat, lon, margin_m=coast_m)) != water
                # also ring around water
                if not near_coast:
                    near_coast = bool(is_water_latlon(lat, lon, margin_m=coast_m * 0.55))
            except Exception:
                water = False
                near_coast = False
        if water and not over_water:
            continue
        if (not water) and not over_land:
            continue
        nse = 0.55 * hash_noise(lat, lon, seed, 3) + 0.45 * hash_noise(lat * 1.3, lon * 0.7, seed, 4)
        score = 0.35 + 0.55 * nse
        if near_coast:
            score += coast_boost
        # mild mid-lat preference (concept rarely dumps only on poles)
        score *= 1.0 - 0.15 * clamp(abs(lat) / 85.0)
        scored.append((score, d2, lat, lon))
    scored.sort(key=lambda t: -t[0])

    centers: List[Dict] = []
    for score, d, lat, lon in scored:
        if len(centers) >= n_want:
            break
        ok = True
        for c in centers:
            if angular_distance_m(d, c["dir"], radius_m) < nms:
                ok = False
                break
        if not ok:
            continue
        h0, h1 = _pair(p["height_m"], (70.0, 160.0))
        s0, s1 = _pair(p["spread_m"], (55.0, 130.0))
        centers.append({
            "dir": d,
            "lat": lat,
            "lon": lon,
            "score": score,
            "height_m": h0 + (h1 - h0) * rng.random(),
            "spread_m": s0 + (s1 - s0) * rng.random(),
        })

    # coverage gap fill if short
    if len(centers) < n_want:
        for score, d, lat, lon in scored:
            if len(centers) >= n_want:
                break
            gap = nms * 0.72
            if any(angular_distance_m(d, c["dir"], radius_m) < gap for c in centers):
                continue
            h0, h1 = _pair(p["height_m"], (70.0, 160.0))
            s0, s1 = _pair(p["spread_m"], (55.0, 130.0))
            centers.append({
                "dir": d, "lat": lat, "lon": lon, "score": score * 0.9,
                "height_m": h0 + (h1 - h0) * rng.random(),
                "spread_m": s0 + (s1 - s0) * rng.random(),
            })

    puff_n0, puff_n1 = _pair(p["puffs_per_cluster"], (4, 8))
    r0, r1 = _pair(p["puff_radius_m"], (14.0, 38.0))
    flat0, flat1 = _pair(p["flatten_z"], (0.55, 0.82))
    warp = float(p.get("lobe_warp", 0.55))
    asp0 = float(p.get("aspect_min", 1.25))
    asp1 = float(p.get("aspect_max", 2.40))

    clusters_out: List[CloudCluster] = []
    puffs_out: List[CloudPuff] = []
    for ci, c in enumerate(centers):
        cid = f"cloud_{ci:02d}"
        n_puffs = int(round(puff_n0 + (puff_n1 - puff_n0) * rng.random()))
        n_puffs = max(3, n_puffs)
        clusters_out.append(CloudCluster(
            id=cid, lat=c["lat"], lon=c["lon"],
            height_above_m=c["height_m"], spread_m=c["spread_m"], puff_count=n_puffs,
        ))
        east, north_t = tangent_basis(c["dir"])
        aspect = asp0 + (asp1 - asp0) * rng.random()
        yaw = rng.random() * math.pi * 2.0
        # multi-lobe offsets in unit disk with warp
        lobes = max(2, min(5, n_puffs // 2))
        lobe_dirs = []
        for li in range(lobes):
            ang = yaw + li * (2.0 * math.pi / lobes) + (rng.random() - 0.5) * 0.6
            lobe_dirs.append((math.cos(ang), math.sin(ang)))
        for pi in range(n_puffs):
            # pick nearest lobe + noise
            ang = yaw + rng.random() * 2.0 * math.pi
            rad = (rng.random() ** 0.65)  # denser core
            # warp radius by aspect & lobe attraction
            ux, uy = math.cos(ang), math.sin(ang)
            # stretch
            ux *= aspect
            # pull toward closest lobe
            best = 0.0
            bx, by = ux, uy
            for lx, ly in lobe_dirs:
                pull = ux * lx + uy * ly
                if pull > best:
                    best = pull
                    bx = ux * (1.0 - warp * 0.35) + lx * rad * warp
                    by = uy * (1.0 - warp * 0.35) + ly * rad * warp
            ox = bx * c["spread_m"] * 0.55
            oy = by * c["spread_m"] * 0.55
            # convert offset meters on tangent to angular displacement
            # approx: move dir then renormalize
            moved = (
                c["dir"][0] + east[0] * (ox / radius_m) + north_t[0] * (oy / radius_m),
                c["dir"][1] + east[1] * (ox / radius_m) + north_t[1] * (oy / radius_m),
                c["dir"][2] + east[2] * (ox / radius_m) + north_t[2] * (oy / radius_m),
            )
            md = vnorm(moved)
            plat, plon = dir_to_latlon(md)
            pr = r0 + (r1 - r0) * rng.random()
            # smaller toward rim
            pr *= 0.55 + 0.45 * (1.0 - rad)
            # Height jitter / floor must scale with the planet, not be absolute
            # meters: the old +-28 m jitter and 40 m floor lifted every puff to
            # >= 40 m, i.e. 40% of the radius on an R=100 planet.
            h_jit = c["height_m"] + (rng.random() - 0.5) * 0.35 * c["height_m"]
            sx = rng.uniform(0.92, 1.18)
            sy = rng.uniform(0.92, 1.18)
            sz = flat0 + (flat1 - flat0) * rng.random()
            puffs_out.append(CloudPuff(
                id=f"{cid}_p{pi}",
                lat=plat, lon=plon,
                height_above_m=max(radius_m * 0.012, h_jit),
                radius_m=pr,
                scale=(sx, sy, sz),
                cluster_id=cid,
            ))

    # i1b: enlarge ~30% of puffs (seeded, stable)
    large_frac = float(p.get("large_puff_fraction", 0.0) or 0.0)
    ls0, ls1 = _pair(p.get("large_puff_scale", (1.4, 1.8)), (1.4, 1.8))
    n_large = 0
    if large_frac > 0.0 and puffs_out:
        # independent stream so layout seed stays stable when toggling fraction
        rng_big = random.Random(int(seed) ^ 0xB165C10D)
        idxs = list(range(len(puffs_out)))
        rng_big.shuffle(idxs)
        n_take = max(1, int(round(len(puffs_out) * large_frac)))
        for ii in idxs[:n_take]:
            mul = ls0 + (ls1 - ls0) * rng_big.random()
            pf = puffs_out[ii]
            puffs_out[ii] = CloudPuff(
                id=pf.id,
                lat=pf.lat,
                lon=pf.lon,
                height_above_m=pf.height_above_m,
                radius_m=float(pf.radius_m) * mul,
                scale=pf.scale,
                cluster_id=pf.cluster_id,
            )
            n_large += 1

    stats = {
        "clusters": len(clusters_out),
        "puffs": len(puffs_out),
        "nms_m": nms,
        "want": n_want,
        "rule": p.get("rule_version"),
        "large_puffs": n_large,
        "large_fraction_target": large_frac,
    }
    return {
        "rule_version": p.get("rule_version"),
        "seed": int(seed),
        "clusters": clusters_out,
        "puffs": puffs_out,
        "stats": stats,
        "params": p,
    }


def write_clouds_json(path: str, clouds: Dict[str, Any]) -> None:
    payload = {
        "rule_version": clouds.get("rule_version"),
        "seed": clouds.get("seed"),
        "stats": clouds.get("stats"),
        "clusters": [asdict(c) for c in clouds.get("clusters") or []],
        "puffs": [asdict(p) for p in clouds.get("puffs") or []],
    }
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
