# -*- coding: utf-8 -*-
"""M0 mountains: seedable land anchors -> multi-shape peak clusters + ore_zone tags.

Round I1f: ridge_block containment + irregular faceted crest (shape fix; keep I1e spacing).
I1e: min pairwise arc >= ~2x I1d closest (~1195->2400+); spacing may drop count to 2.
I1d: half-density via exclusion-disk packing (spacing constrains count).
I1c: placement driven by the SAME field_fn+threshold as the Water mesh
(field_fn(dir) >= threshold => land). Hard post-check; zero ocean peaks allowed.
Shapes: triple_merge (OK) + continuous ridge_block (龙泉-style attempt) + others.
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass, asdict
from typing import Callable, Dict, List, Optional, Sequence, Tuple

Vec3 = Tuple[float, float, float]
FieldFn = Callable[[Vec3], float]
IsLandDirFn = Callable[[Vec3], bool]

DEFAULT_SEED = 20261103
RULE_VERSION = "m0-mountains-1f"
SUBSTREAM = "L3_mountains"

SHAPE_TYPES = ("triple_merge", "ridge_block", "twin_shoulder", "massif")
SHAPE_WEIGHTS = (0.34, 0.33, 0.18, 0.15)

DEFAULT_PARAMS: Dict = {
    "rule_version": RULE_VERSION,
    "substream": SUBSTREAM,
    # Soft count cap: prefer spacing over count. With min_sep=2400, pack usually yields 2.
    "cluster_count": 2,
    "cluster_count_min": 2,
    "cluster_count_soft_cap": 2,
    # Baseline spacing >=2x I1d closest pair (~1195 -> 2400); exclusion disks may go higher.
    "min_separation_m": 2400.0,
    "sep_scale": 2.00,
    "use_pack_estimate": True,
    "pack_efficiency": 0.42,
    "base_radius_m_range": (90.0, 140.0),
    "height_m_range": (75.0, 120.0),
    "shoulder_probability": 0.70,
    "shoulder_base_scale": (0.45, 0.55),
    "shoulder_height_scale": (0.48, 0.58),
    "ore_radius_scale": 1.4,
    "soil_ring_scale": 1.35,
    "ridge_soil_ring_scale": 1.55,
    "min_water_clearance_m": 320.0,
    "min_water_clearance_scale": 3.6,
    "land_disk_sample_count": 20,
    "land_disk_max_water_frac": 0.0,
    "candidate_count": 720,
    "wiggle_amp": 0.12,
    "wiggle_freq": 3.0,
    "prefer_mid_lat_abs_max": 62.0,
    "shape_types": list(SHAPE_TYPES),
    "shape_weights": list(SHAPE_WEIGHTS),
    # With 2 clusters: hard-keep 1 triple_merge + 1 ridge_block
    "min_ridge_block": 1,
    "min_triple_merge": 1,
    "ore_outcrop_deferred": True,
    "ridge_length_m_range": (140.0, 220.0),
    "ridge_peak_count_range": (3, 5),
}


@dataclass
class PeakSpec:
    name: str
    lat: float
    lon: float
    base_r_m: float
    height_m: float
    with_shoulder: bool
    shoulder_az_deg: float
    seed_local: int
    cluster_id: str
    shape_type: str = "twin_shoulder"
    ridge_az_deg: float = 0.0
    ridge_length_m: float = 0.0
    ridge_peak_count: int = 0


@dataclass
class OreZone:
    id: str
    lat: float
    lon: float
    radius_m: float
    peak_count: int
    tier: str
    seed_local: int
    base_r_m: float
    height_m: float
    shape_type: str = "twin_shoulder"


@dataclass
class MountainCluster:
    id: str
    lat: float
    lon: float
    base_r_m: float
    height_m: float
    with_shoulder: bool
    shoulder_az_deg: float
    ore_radius_m: float
    soil_ring_scale: float
    wiggle_amp: float
    wiggle_freq: float
    wiggle_phase: float
    seed_local: int
    peaks: List[PeakSpec]
    shape_type: str = "twin_shoulder"
    ridge_az_deg: float = 0.0
    ridge_length_m: float = 0.0
    ridge_peak_count: int = 0
    exclusion_m: float = 0.0


def clamp(x: float, a: float = 0.0, b: float = 1.0) -> float:
    return a if x < a else b if x > b else x


def latlon_to_dir(lat: float, lon: float) -> Vec3:
    la = math.radians(lat)
    lo = math.radians(lon)
    cl = math.cos(la)
    return (cl * math.cos(lo), cl * math.sin(lo), math.sin(la))


def dir_to_latlon(d: Vec3) -> Tuple[float, float]:
    x, y, z = d
    lat = math.degrees(math.asin(clamp(z, -1.0, 1.0)))
    lon = math.degrees(math.atan2(y, x))
    return lat, lon


def vnorm(a: Vec3) -> Vec3:
    l = math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) or 1.0
    return (a[0] / l, a[1] / l, a[2] / l)


def vdot(a: Vec3, b: Vec3) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def vcross(a: Vec3, b: Vec3) -> Vec3:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def angular_distance_m(a: Vec3, b: Vec3, radius_m: float) -> float:
    d = clamp(vdot(a, b), -1.0, 1.0)
    return math.acos(d) * radius_m


def fibonacci_dirs(n: int) -> List[Vec3]:
    """Z-up fibonacci sphere (matches latlon_to_dir)."""
    out: List[Vec3] = []
    phi = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        z = 1.0 - (2.0 * i) / max(1, n - 1)
        r = math.sqrt(max(0.0, 1.0 - z * z))
        theta = phi * i
        out.append((math.cos(theta) * r, math.sin(theta) * r, z))
    return out


def hash_u32(s: str, seed: int) -> int:
    h = seed & 0xFFFFFFFF
    for ch in s:
        h = (h * 16777619) ^ ord(ch)
        h &= 0xFFFFFFFF
    return h


def derived_rng(seed: int, stream: str) -> random.Random:
    return random.Random(hash_u32(stream, seed) ^ 0x4D07A11 ^ ((seed * 2654435761) & 0xFFFFFFFF))


def _range_pair(v) -> Tuple[float, float]:
    if isinstance(v, (list, tuple)) and len(v) >= 2:
        return float(v[0]), float(v[1])
    raise ValueError("expected range pair, got %r" % (v,))


def pick_shape(rng: random.Random, types: Sequence[str], weights: Sequence[float]) -> str:
    if not types:
        return "twin_shoulder"
    if len(types) != len(weights):
        weights = [1.0] * len(types)
    total = sum(float(w) for w in weights) or 1.0
    x = rng.random() * total
    acc = 0.0
    for t, w in zip(types, weights):
        acc += float(w)
        if x <= acc:
            return str(t)
    return str(types[-1])


def make_shape_bag(
    rng: random.Random,
    n: int,
    types: Sequence[str],
    weights: Sequence[float],
    min_ridge: int = 1,
    min_triple: int = 1,
) -> List[str]:
    """Guarantee diversity: never overwrite ridge_block with triple_merge."""
    types = list(types) or list(SHAPE_TYPES)
    weights = list(weights) if weights and len(weights) == len(types) else [1.0] * len(types)
    bag: List[str] = []
    n_ridge = min(min_ridge, n) if "ridge_block" in types else 0
    n_triple = min(min_triple, max(0, n - n_ridge)) if "triple_merge" in types else 0
    bag.extend(["ridge_block"] * n_ridge)
    bag.extend(["triple_merge"] * n_triple)
    rest_types = [t for t in types if t not in ("ridge_block", "triple_merge")] or list(types)
    rest_w = []
    for t in rest_types:
        try:
            rest_w.append(float(weights[types.index(t)]))
        except Exception:
            rest_w.append(1.0)
    while len(bag) < n:
        if rest_types:
            bag.append(pick_shape(rng, rest_types, rest_w))
        else:
            bag.append(pick_shape(rng, types, weights))
    rng.shuffle(bag)
    return bag[:n]


def water_clearance_m(base_r: float, ore_r: float, p: Dict) -> float:
    """Size-scaled plain buffer away from water (bigger mountain => more plain)."""
    scale = float(p.get("min_water_clearance_scale", 3.6))
    floor_m = float(p.get("min_water_clearance_m", 320.0))
    size_m = max(float(base_r), float(ore_r) / float(p.get("ore_radius_scale", 1.4)))
    return max(floor_m, scale * size_m)


def plain_buffer_m(base_r: float, ore_r: float, p: Dict) -> float:
    """Plains reserved around a mountain: max(water clearance, soil-ring outer)."""
    soil = float(base_r) * float(p.get("soil_ring_scale", 1.35))
    return max(water_clearance_m(base_r, ore_r, p), soil)


def exclusion_radius_m(base_r: float, ore_r: float, p: Dict) -> float:
    """Spherical exclusion disk radius that also drives global count.

    excl_m = max(min_separation_m, sep_scale * (base_r + plain_buffer_m))

    Accepted clusters reserve this disk; new anchors closer than
    max(excl_new, excl_existing) are rejected. Raising min_separation /
    sep_scale therefore halves density without only hard-coding a count.
    """
    min_sep = float(p.get("min_separation_m", 2400.0))
    sep_scale = float(p.get("sep_scale", 2.00))
    plain = plain_buffer_m(base_r, ore_r, p)
    return max(min_sep, sep_scale * (float(base_r) + plain))


def estimate_pack_cap(
    radius_m: float,
    land_frac: float,
    mean_excl_m: float,
    soft_cap: int = 2,
    hard_min: int = 2,
    efficiency: float = 0.42,
) -> int:
    """Rough sphere-land packing: how many exclusion disks fit on land."""
    land_area = 4.0 * math.pi * radius_m * radius_m * max(0.05, min(1.0, land_frac))
    disk_area = math.pi * max(1.0, mean_excl_m) * max(1.0, mean_excl_m)
    raw = (land_area / disk_area) * max(0.05, min(1.0, efficiency))
    est = int(math.floor(raw + 1e-9))
    return max(hard_min, min(int(soft_cap), max(hard_min, est)))


def offset_latlon(lat: float, lon: float, dist_m: float, bearing_rad: float, radius_m: float) -> Tuple[float, float]:
    d0 = latlon_to_dir(lat, lon)
    up = (0.0, 0.0, 1.0)
    if abs(vdot(d0, up)) > 0.92:
        up = (0.0, 1.0, 0.0)
    tx = vnorm(vcross(up, d0))
    ty = vnorm(vcross(d0, tx))
    ang = dist_m / max(1.0, radius_m)
    ox = math.cos(bearing_rad) * math.sin(ang)
    oy = math.sin(bearing_rad) * math.sin(ang)
    d = vnorm((
        d0[0] * math.cos(ang) + tx[0] * ox + ty[0] * oy,
        d0[1] * math.cos(ang) + tx[1] * ox + ty[1] * oy,
        d0[2] * math.cos(ang) + tx[2] * ox + ty[2] * oy,
    ))
    return dir_to_latlon(d)


def make_is_land_dir(
    field_fn: Optional[FieldFn] = None,
    threshold: Optional[float] = None,
    is_land_dir: Optional[IsLandDirFn] = None,
) -> Optional[IsLandDirFn]:
    if is_land_dir is not None:
        return is_land_dir
    if field_fn is None or threshold is None:
        return None
    thr = float(threshold)

    def _land(d: Vec3) -> bool:
        return float(field_fn(vnorm(d))) >= thr

    return _land


def disk_all_land(
    lat: float,
    lon: float,
    clearance_m: float,
    radius_m: float,
    is_land: IsLandDirFn,
    ring_samples: int = 28,
) -> Tuple[bool, str]:
    """Center + clearance disk must be entirely land. Returns (ok, fail_reason)."""
    d0 = latlon_to_dir(lat, lon)
    if not is_land(d0):
        return False, "in_water"
    for frac in (0.30, 0.50, 0.70, 0.85, 1.0):
        dist = clearance_m * frac
        n = max(10, int(ring_samples * (0.45 + 0.55 * frac)))
        for i in range(n):
            bearing = (2.0 * math.pi * i) / n
            la, lo = offset_latlon(lat, lon, dist, bearing, radius_m)
            if not is_land(latlon_to_dir(la, lo)):
                return False, "coast" if frac > 0.45 else "in_water"
    return True, ""


def peak_count_for_shape(shape: str, with_shoulder: bool, ridge_n: int = 0) -> int:
    if shape == "triple_merge":
        return 3
    if shape == "ridge_block":
        return max(3, int(ridge_n) or 6)
    if shape == "massif":
        return 2
    return 2 if with_shoulder else 1


def verify_ore_zones_land(
    ore_zones: Sequence[Dict],
    field_fn: FieldFn,
    threshold: float,
) -> List[Dict]:
    thr = float(threshold)
    rows = []
    for oz in ore_zones:
        d = latlon_to_dir(float(oz["lat"]), float(oz["lon"]))
        h = float(field_fn(d))
        tag = "LAND" if h >= thr else "WATER"
        rows.append({
            "id": oz.get("id"),
            "lat": oz.get("lat"),
            "lon": oz.get("lon"),
            "field": round(h, 5),
            "threshold": thr,
            "tag": tag,
            "shape_type": oz.get("shape_type"),
        })
    return rows


def build_mountains(
    seed: int = DEFAULT_SEED,
    radius_m: float = 2000.0,
    is_water_latlon: Optional[Callable] = None,  # legacy; ignored when field_fn given
    params: Optional[Dict] = None,
    prefer_latlons: Optional[Sequence[Tuple[float, float]]] = None,  # deprecated / ignored for ocean safety
    field_fn: Optional[FieldFn] = None,
    threshold: Optional[float] = None,
    is_land_dir: Optional[IsLandDirFn] = None,
    land_dirs: Optional[Sequence[Vec3]] = None,
    require_all_land: bool = True,
    max_placement_rounds: int = 4,
    avoid_points: Optional[Sequence[Tuple[float, float, float]]] = None,
) -> Dict:
    """Place mountain clusters strictly on land; count driven by exclusion packing."""
    p = dict(DEFAULT_PARAMS)
    if params:
        p.update(params)
    stream = str(p.get("substream") or SUBSTREAM)
    rng = derived_rng(int(seed), stream)

    is_land = make_is_land_dir(field_fn, threshold, is_land_dir)
    # Legacy fallback: wrap is_water_latlon if no field provided
    if is_land is None and is_water_latlon is not None:
        def _land_from_water(d: Vec3) -> bool:
            lat, lon = dir_to_latlon(d)
            return not bool(is_water_latlon(lat, lon, 0.0))
        is_land = _land_from_water

    soft_cap = int(p.get("cluster_count_soft_cap", p.get("cluster_count", 3)))
    hard_min = int(p.get("cluster_count_min", 2))
    br0, br1 = _range_pair(p["base_radius_m_range"])
    h0, h1 = _range_pair(p["height_m_range"])
    ore_s = float(p["ore_radius_scale"])
    soil_s = float(p["soil_ring_scale"])
    ridge_soil_s = float(p.get("ridge_soil_ring_scale", soil_s * 1.15))
    cand_n = int(p["candidate_count"])
    wig_amp = float(p["wiggle_amp"])
    wig_freq = float(p["wiggle_freq"])
    lat_max = float(p.get("prefer_mid_lat_abs_max", 62.0))
    shape_types = list(p.get("shape_types") or SHAPE_TYPES)
    shape_weights = list(p.get("shape_weights") or SHAPE_WEIGHTS)
    min_ridge = int(p.get("min_ridge_block", 1))
    min_triple = int(p.get("min_triple_merge", 1))
    rl0, rl1 = _range_pair(p.get("ridge_length_m_range", (140.0, 220.0)))
    rp0, rp1 = _range_pair(p.get("ridge_peak_count_range", (3, 5)))

    # Mean exclusion for pack estimate (mid-size mountain)
    mid_base = 0.5 * (br0 + br1)
    mid_ore = mid_base * ore_s
    mean_excl = exclusion_radius_m(mid_base, mid_ore, p)

    # Land fraction from field samples (fallback 0.67 ~ H4 1-water)
    land_frac = 0.67
    if is_land is not None:
        probe = fibonacci_dirs(900)
        land_hits = sum(1 for d in probe if is_land(d))
        land_frac = land_hits / max(1, len(probe))

    n_from_params = int(p.get("cluster_count", soft_cap))
    if bool(p.get("use_pack_estimate", True)):
        n_pack = estimate_pack_cap(
            radius_m,
            land_frac,
            mean_excl,
            soft_cap=soft_cap,
            hard_min=hard_min,
            efficiency=float(p.get("pack_efficiency", 0.42)),
        )
        n_want = max(hard_min, min(soft_cap, min(n_from_params, n_pack)))
    else:
        n_want = max(hard_min, min(soft_cap, n_from_params))

    # Persist effective target into params copy for stats / ore json
    p["cluster_count_effective"] = n_want
    p["mean_exclusion_m"] = round(mean_excl, 1)
    p["land_frac_estimate"] = round(land_frac, 4)

    last_stats = {}
    last_payload = None
    for round_i in range(max(1, int(max_placement_rounds))):
        rng_r = derived_rng(int(seed) + round_i * 7919, stream + "_r%d" % round_i)
        shape_bag = make_shape_bag(rng_r, n_want, shape_types, shape_weights, min_ridge, min_triple)
        shape_bag_i = [0]

        candidates: List[Tuple[float, float, Vec3]] = []
        # Prefer geometric land dirs if provided (Land mesh land verts)
        if land_dirs:
            for d0 in land_dirs:
                d = vnorm(tuple(d0))  # type: ignore
                lat, lon = dir_to_latlon(d)
                if abs(lat) > lat_max:
                    continue
                if is_land is not None and not is_land(d):
                    continue
                # small jitter
                jlat = rng_r.uniform(-1.2, 1.2)
                jlon = rng_r.uniform(-1.2, 1.2)
                lat2 = clamp(lat + jlat, -89.0, 89.0)
                lon2 = ((lon + jlon + 180.0) % 360.0) - 180.0
                d2 = latlon_to_dir(lat2, lon2)
                if is_land is not None and not is_land(d2):
                    d2 = d
                    lat2, lon2 = lat, lon
                candidates.append((lat2, lon2, d2))

        # Dense fibonacci land-filtered candidates (z-up)
        dirs = fibonacci_dirs(max(cand_n, n_want * 80))
        for d0 in dirs:
            jlat = rng_r.uniform(-3.0, 3.0)
            jlon = rng_r.uniform(-3.0, 3.0)
            lat0, lon0 = dir_to_latlon(d0)
            lat = clamp(lat0 + jlat, -89.0, 89.0)
            lon = ((lon0 + jlon + 180.0) % 360.0) - 180.0
            if abs(lat) > lat_max:
                continue
            d = latlon_to_dir(lat, lon)
            if is_land is not None and not is_land(d):
                continue
            candidates.append((lat, lon, d))
        rng_r.shuffle(candidates)

        stats_reject = {
            "rejected_in_water": 0,
            "rejected_for_coast": 0,
            "rejected_for_sep": 0,
            "rejected_land_disk": 0,
            "rejected_fixed_zone": 0,
            "accepted": 0,
            "placement_round": round_i,
        }
        # chosen rows: (lat, lon, d, base_r, height, with_sh, sh_az, seed_local, shape, ridge_az, ore_r, ridge_len, ridge_n, excl_m)
        chosen = []

        def _try_add(lat, lon, d, excl_scale=1.0):
            if len(chosen) >= n_want:
                return False
            base_r = rng_r.uniform(br0, br1)
            height = rng_r.uniform(h0, h1)
            height = clamp(height, base_r * 0.58, base_r * 1.10)
            height = clamp(height, h0, h1)
            ore_r = base_r * ore_s
            clearance = water_clearance_m(base_r, ore_r, p)
            excl_m = exclusion_radius_m(base_r, ore_r, p) * float(excl_scale)

            if is_land is not None:
                ok, reason = disk_all_land(lat, lon, clearance, radius_m, is_land, ring_samples=28)
                if not ok:
                    if reason == "in_water":
                        stats_reject["rejected_in_water"] += 1
                    else:
                        stats_reject["rejected_for_coast"] += 1
                    return False

            # Reserved zone for a hand-placed landmark (e.g. fixed snow peak)
            for _alat, _alon, _ar in (avoid_points or []):
                if angular_distance_m(d, latlon_to_dir(float(_alat), float(_alon)), radius_m) < float(_ar):
                    stats_reject["rejected_fixed_zone"] += 1
                    return False

            # Exclusion-disk packing: distance >= max(excl_new, excl_existing)
            for item in chosen:
                need = max(excl_m, float(item[13]))
                if angular_distance_m(d, item[2], radius_m) < need:
                    stats_reject["rejected_for_sep"] += 1
                    return False

            shape = shape_bag[shape_bag_i[0]] if shape_bag_i[0] < len(shape_bag) else pick_shape(rng_r, shape_types, shape_weights)
            shape_bag_i[0] += 1
            with_sh = True
            sh_az = rng_r.uniform(0.0, 360.0)
            ridge_az = rng_r.uniform(0.0, 360.0)
            ridge_len = rng_r.uniform(rl0, rl1) if shape == "ridge_block" else 0.0
            ridge_n = int(rng_r.randint(int(rp0), int(rp1))) if shape == "ridge_block" else 0
            seed_local = rng_r.randint(1, 10000000)
            chosen.append((lat, lon, d, base_r, height, with_sh, sh_az, seed_local, shape, ridge_az, ore_r, ridge_len, ridge_n, excl_m))
            stats_reject["accepted"] += 1
            return True

        attempts = 0
        # NOTE: prefer_latlons intentionally unused (was biasing toward Camera-A ocean).
        for lat, lon, d in candidates:
            attempts += 1
            if len(chosen) >= n_want:
                break
            _try_add(lat, lon, d)

        # Mild exclusion-only relax (NEVER relax water / coast). Keep >=0.92 so density stays ~half.
        if len(chosen) < n_want:
            for lat, lon, d in candidates:
                if len(chosen) >= n_want:
                    break
                attempts += 1
                _try_add(lat, lon, d, excl_scale=0.92)

        clusters: List[MountainCluster] = []
        peak_specs: List[PeakSpec] = []
        ore_zones: List[Dict] = []
        footprint_specs: List[Dict] = []
        shape_counts: Dict[str, int] = {}

        for i, row in enumerate(chosen):
            (lat, lon, d, base_r, height, with_sh, sh_az, seed_local, shape, ridge_az, ore_r, ridge_len, ridge_n, excl_m) = row
            cid = "ore_%02d" % (i + 1)
            phase = (seed_local % 1000) / 1000.0 * math.pi * 2.0
            shape_counts[shape] = shape_counts.get(shape, 0) + 1
            soil_use = ridge_soil_s if shape == "ridge_block" else soil_s
            # elongated footprint axis for continuous ridge
            elong = 1.0
            if shape == "ridge_block" and ridge_len > 0:
                elong = max(1.15, min(2.2, ridge_len / max(1.0, base_r)))
            main = PeakSpec(
                name="SnowPeak_%02d" % (i + 1),
                lat=lat, lon=lon, base_r_m=base_r, height_m=height,
                with_shoulder=with_sh, shoulder_az_deg=sh_az, seed_local=seed_local,
                cluster_id=cid, shape_type=shape, ridge_az_deg=ridge_az,
                ridge_length_m=ridge_len, ridge_peak_count=ridge_n,
            )
            peak_specs.append(main)
            clusters.append(MountainCluster(
                id=cid, lat=lat, lon=lon, base_r_m=base_r, height_m=height,
                with_shoulder=with_sh, shoulder_az_deg=sh_az, ore_radius_m=ore_r,
                soil_ring_scale=soil_use, wiggle_amp=wig_amp, wiggle_freq=wig_freq,
                wiggle_phase=phase, seed_local=seed_local, peaks=[main],
                shape_type=shape, ridge_az_deg=ridge_az,
                ridge_length_m=ridge_len, ridge_peak_count=ridge_n,
                exclusion_m=float(excl_m),
            ))
            ore_zones.append(asdict(OreZone(
                id=cid, lat=round(lat, 4), lon=round(lon, 4), radius_m=round(ore_r, 2),
                peak_count=peak_count_for_shape(shape, with_sh, ridge_n), tier="common",
                seed_local=seed_local, base_r_m=round(base_r, 2), height_m=round(height, 2),
                shape_type=shape,
            )))
            footprint_specs.append({
                "lat": lat, "lon": lon, "base_r_m": base_r, "soil_ring_scale": soil_use,
                "wiggle_amp": wig_amp, "wiggle_freq": wig_freq, "wiggle_phase": phase,
                "cluster_id": cid, "shape_type": shape,
                "ridge_az_deg": ridge_az, "elongation": elong,
                "water_clearance_m": round(water_clearance_m(base_r, ore_r, p), 1),
                "exclusion_m": round(float(excl_m), 1),
            })

        pairwise_arcs = []
        for _i in range(len(clusters)):
            for _j in range(_i + 1, len(clusters)):
                _di = latlon_to_dir(clusters[_i].lat, clusters[_i].lon)
                _dj = latlon_to_dir(clusters[_j].lat, clusters[_j].lon)
                pairwise_arcs.append(round(angular_distance_m(_di, _dj, radius_m), 1))
        pairwise_arcs.sort()

        stats = {
            "cluster_count": len(clusters),
            "requested": n_want,
            "soft_cap": soft_cap,
            "pack_estimate_inputs": {
                "land_frac": round(land_frac, 4),
                "mean_exclusion_m": round(mean_excl, 1),
                "min_separation_m": float(p.get("min_separation_m", 2400.0)),
                "sep_scale": float(p.get("sep_scale", 2.00)),
            },
            "attempts_scanned": attempts,
            "mean_base_r": round(sum(c.base_r_m for c in clusters) / max(1, len(clusters)), 2) if clusters else 0.0,
            "mean_height": round(sum(c.height_m for c in clusters) / max(1, len(clusters)), 2) if clusters else 0.0,
            "mean_exclusion_m": round(sum(c.exclusion_m for c in clusters) / max(1, len(clusters)), 1) if clusters else 0.0,
            "shoulders": sum(1 for c in clusters if c.with_shoulder),
            "shape_counts": shape_counts,
            "pairwise_arc_m": pairwise_arcs,
            "min_pairwise_arc_m": pairwise_arcs[0] if pairwise_arcs else None,
            "rejected_in_water": stats_reject["rejected_in_water"],
            "rejected_for_coast": stats_reject["rejected_for_coast"],
            "rejected_for_sep": stats_reject["rejected_for_sep"],
            "rejected_land_disk": stats_reject["rejected_land_disk"],
            "accepted": stats_reject["accepted"],
            "placement_round": round_i,
            "min_water_clearance_m": float(p.get("min_water_clearance_m", 320.0)),
            "min_water_clearance_scale": float(p.get("min_water_clearance_scale", 3.6)),
            "field_driven": bool(field_fn is not None or is_land_dir is not None),
        }

        payload = {
            "clusters": clusters,
            "ore_zones": ore_zones,
            "peak_specs": peak_specs,
            "footprint_specs": footprint_specs,
            "params": p,
            "seed": int(seed),
            "stats": stats,
            "rule_version": p.get("rule_version", RULE_VERSION),
        }

        # Hard verification against field_fn
        water_centers = 0
        if field_fn is not None and threshold is not None:
            rows = verify_ore_zones_land(ore_zones, field_fn, float(threshold))
            payload["land_verification"] = rows
            water_centers = sum(1 for r in rows if r["tag"] != "LAND")
            stats["verify_water_centers"] = water_centers
            stats["verify_land_centers"] = len(rows) - water_centers
        elif is_land is not None:
            rows = []
            for oz in ore_zones:
                d = latlon_to_dir(float(oz["lat"]), float(oz["lon"]))
                tag = "LAND" if is_land(d) else "WATER"
                if tag != "LAND":
                    water_centers += 1
                rows.append({"id": oz["id"], "lat": oz["lat"], "lon": oz["lon"], "tag": tag, "shape_type": oz.get("shape_type")})
            payload["land_verification"] = rows
            stats["verify_water_centers"] = water_centers
            stats["verify_land_centers"] = len(rows) - water_centers

        last_stats = stats
        last_payload = payload

        if len(clusters) >= n_want and water_centers == 0:
            return payload
        # else retry another round
        print("MOUNTAINS_PLACEMENT_RETRY", "round", round_i, "got", len(clusters), "water_centers", water_centers, flush=True)

    if require_all_land and last_payload is not None:
        vc = int(last_stats.get("verify_water_centers", 0) or 0)
        if vc > 0 or int(last_stats.get("cluster_count", 0)) < n_want:
            raise RuntimeError(
                "mountains_m0: failed to place %d land-only clusters (last water_centers=%s stats=%s)"
                % (n_want, last_stats.get("verify_water_centers"), last_stats)
            )
    return last_payload  # type: ignore


def mountain_specs_legacy(mountains: Dict) -> List[Tuple[float, float, float]]:
    return [(ps.lat, ps.lon, ps.base_r_m) for ps in mountains["peak_specs"]]


def write_ore_zones_json(path: str, mountains: Dict) -> None:
    import json
    from pathlib import Path as _P
    payload = {
        "rule_version": mountains.get("rule_version"),
        "seed": mountains.get("seed"),
        "ore_zones": mountains.get("ore_zones", []),
        "stats": mountains.get("stats", []),
        "land_verification": mountains.get("land_verification", []),
        "notes": {
            "ore_outcrop_deferred": True,
            "ore_outcrop": "V1 space tag only; small iron/copper rock props on one mountain face deferred.",
            "placement": "field_fn+threshold same contract as Water mesh; disk_all_land hard check",
            "density": "I1f=I1e spacing (min_sep 2400, soft_cap 2) + ridge_block shape containment",
        },
    }
    # fix stats type if accidentally list
    if not isinstance(payload["stats"], dict):
        payload["stats"] = mountains.get("stats", {})
    _P(path).write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
