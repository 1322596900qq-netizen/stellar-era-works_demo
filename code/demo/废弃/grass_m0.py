# -*- coding: utf-8 -*-
"""L4b grass placement (grass-i1). Pure Python — no bpy.

Rules (like forests):
- plains / grass_light (high fertility): large grass cover
- forest interiors (near pine centers): sparse
- barren / yellow: almost none
- coast / water / snow: clear
"""
from __future__ import annotations

import json
import math
import os
import random
from dataclasses import asdict, dataclass
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

import forests_m0 as F

Vec3 = Tuple[float, float, float]

DEFAULT_SEED = 20261103
DEFAULT_PARAMS: Dict[str, Any] = {
    "rule_version": "m0-grass-i3",
    "substream": "L4b_grass",
    "candidate_count": 16000,
    "global_target": 5200,
    "min_sep_m_plains": 14.0,
    "min_sep_m_normal": 26.0,
    "min_sep_m_sparse": 48.0,
    "coast_clear_m": 110.0,
    "inland_water_margin_m": 28.0,
    "barren_fert_max": 0.85,
    "plains_fert_min": 1.12,
    "forest_center_clear_m": 90.0,
    "forest_sparse_prob": 0.12,
    "accept_plains": 0.92,
    "accept_normal": 0.45,
    "accept_low": 0.08,
    "preview_scale_mul": 5.0,  # Blender mid-view readability; Unity uses real ~0.5 m
    "height_m": (0.28, 0.55),
    "prefabs": ["grass_cross_a", "grass_cluster_a", "grass_cluster_b"],
    "plains_prefab_weights": [0.25, 0.40, 0.35],
    # --- grass-i2: far field = ground tint mask (Meadow weight), near field = streamed blade patch ---
    "meadow_sigma_m": 140.0,            # gaussian splat radius of one grass seed on the Meadow mask
    "meadow_layer_weight": {"plains": 1.0, "normal": 0.55, "sparse": 0.10},
    "meadow_gain": 0.9,               # w = 1-exp(-gain*sum)
    "near_inner_radius_m": 55.0,       # dense blade ring around the camera/focus
    "near_inner_spacing_m": 1.5,
    "near_outer_radius_m": 230.0,      # medium ring
    "near_outer_spacing_m": 5.0,
    "near_scale_mul": 1.0,
    # grass-i3: density scaled by fertility mask (1x = i2 baseline on yellow ... 5x ordinary green ... 10x plains)
    "near_density_cap": 10.0,
    "near_ordinary_mult": 5.0,
    "near_plains_mult": 10.0,
    "near_lod_full_m": 8.0,
    "near_lod_end_m": 55.0,             # preview scale of near blades (Unity: 1.0 = real size)
    "notes": "grass-i2: far = Meadow ground mask+shader, near = LOD blade patch; i1 rules unchanged",
}


@dataclass
class GrassInstance:
    id: str
    lat: float
    lon: float
    prefab_id: str
    yaw_deg: float
    scale: float
    height_m: float
    fert: float
    layer: str  # plains | normal | sparse


def merge_params(overrides: Optional[Dict] = None) -> Dict:
    p = dict(DEFAULT_PARAMS)
    if overrides:
        p.update({k: v for k, v in overrides.items() if k != "notes" or "notes" not in p})
        if "notes" in overrides:
            p["notes"] = overrides["notes"]
    return p


def _pair(v, default=(0.0, 1.0)):
    if isinstance(v, (list, tuple)) and len(v) >= 2:
        return float(v[0]), float(v[1])
    return float(default[0]), float(default[1])


def build_grass(
    seed: int,
    radius_m: float,
    is_water_latlon: Optional[Callable] = None,
    forest_centers: Optional[Sequence[Dict]] = None,
    params: Optional[Dict] = None,
    fertility_blocks: Optional[Sequence[Dict]] = None,
    yellow_blocks: Optional[Sequence[Dict]] = None,
) -> Dict[str, Any]:
    p = merge_params(params)
    rng = F.derived_rng(int(seed), str(p.get("substream", "L4b_grass")))
    if is_water_latlon is None:
        is_water_latlon = lambda la, lo, margin_m=0.0: False  # noqa: E731

    # fertility blocks into forests_m0 shape
    fp = dict(p)
    raw_fert = list(fertility_blocks or p.get("fertility_blocks") or [])
    fert_norm = []
    for b in raw_fert:
        if isinstance(b, dict):
            lat = float(b.get("lat", 0.0))
            lon = float(b.get("lon", 0.0))
            half_deg = float(b.get("half_angle_deg") or b.get("half_deg") or 30.0)
            key = str(b.get("key") or "grass_light")
            hard = float(b.get("hardness", 0.5))
        else:
            lat, lon, half_deg, key = float(b[0]), float(b[1]), float(b[2]), str(b[3])
            hard = float(b[4]) if len(b) > 4 else 0.5
        fert_norm.append({
            "lat": lat, "lon": lon, "dir": F.latlon_to_dir(lat, lon),
            "half_m": math.radians(half_deg) * radius_m,
            "half_angle_deg": half_deg, "key": key, "hardness": hard,
        })
    fp["fertility_blocks"] = fert_norm
    yb = []
    for b in list(yellow_blocks or []):
        if isinstance(b, dict):
            lat = float(b.get("lat", 0.0))
            lon = float(b.get("lon", 0.0))
            half_deg = float(b.get("half_angle_deg") or 30.0)
            hard = float(b.get("hardness", 0.5))
        else:
            continue
        yb.append({
            "lat": lat, "lon": lon, "dir": F.latlon_to_dir(lat, lon),
            "half_m": math.radians(half_deg) * radius_m,
            "half_angle_deg": half_deg, "key": "sand", "hardness": hard,
        })
    if not yb:
        yb = [b for b in fert_norm if b.get("key") == "sand"]
    fp["yellow_blocks"] = yb

    centers = []
    for c in list(forest_centers or []):
        lat = float(c.get("lat", 0.0))
        lon = float(c.get("lon", 0.0))
        centers.append({"lat": lat, "lon": lon, "dir": F.latlon_to_dir(lat, lon)})

    coast_m = float(p["coast_clear_m"])
    inland_m = float(p["inland_water_margin_m"])
    barren_max = float(p["barren_fert_max"])
    plains_min = float(p["plains_fert_min"])
    forest_clear = float(p["forest_center_clear_m"])
    target = int(p["global_target"])
    n_cand = int(p["candidate_count"])
    h0, h1 = _pair(p.get("height_m"), (0.28, 0.55))
    prefabs = list(p.get("prefabs") or ["grass_cluster_a"])
    weights = list(p.get("plains_prefab_weights") or [1.0] * len(prefabs))
    if len(weights) < len(prefabs):
        weights += [1.0] * (len(prefabs) - len(weights))
    wsum = sum(weights) or 1.0
    weights = [w / wsum for w in weights]

    stats = {
        "candidates": 0,
        "rejected_water": 0,
        "rejected_coast": 0,
        "rejected_snow": 0,
        "rejected_barren": 0,
        "rejected_forest": 0,
        "rejected_sep": 0,
        "rejected_rng": 0,
        "placed": 0,
        "plains": 0,
        "normal": 0,
        "sparse": 0,
    }

    occupied: List[Vec3] = []
    instances: List[GrassInstance] = []

    dirs = F.fibonacci_dirs(n_cand)
    # jitter order
    order = list(range(len(dirs)))
    rng.shuffle(order)

    def near_forest(d: Vec3) -> bool:
        for c in centers:
            if F.angular_distance_m(d, c["dir"], radius_m) < forest_clear:
                return True
        return False

    def pick_prefab() -> str:
        u = rng.random()
        acc = 0.0
        for pref, w in zip(prefabs, weights):
            acc += w
            if u <= acc:
                return pref
        return prefabs[-1]

    for idx in order:
        if len(instances) >= target:
            break
        d = dirs[idx]
        stats["candidates"] += 1
        lat, lon = F.dir_to_latlon(d)

        if is_water_latlon(lat, lon, margin_m=inland_m):
            stats["rejected_water"] += 1
            continue
        if is_water_latlon(lat, lon, margin_m=coast_m):
            stats["rejected_coast"] += 1
            continue

        fert = F.fertility_at(d, lat, lon, radius_m, fp)
        # polar / snow hard reject via poles helper if available
        if abs(lat) >= 78.5:
            stats["rejected_snow"] += 1
            continue
        try:
            import poles_m0
            fert *= float(poles_m0.fertility_polar_mul(abs(lat), None))
        except Exception:
            pass

        if fert <= barren_max:
            # tiny chance on edge barren
            if rng.random() > 0.02:
                stats["rejected_barren"] += 1
                continue
            layer = "sparse"
            sep = float(p["min_sep_m_sparse"])
            accept = float(p["accept_low"])
        elif fert >= plains_min:
            layer = "plains"
            sep = float(p["min_sep_m_plains"])
            accept = float(p["accept_plains"])
        else:
            layer = "normal"
            sep = float(p["min_sep_m_normal"])
            accept = float(p["accept_normal"])

        in_forest = near_forest(d)
        if in_forest:
            if rng.random() > float(p["forest_sparse_prob"]):
                stats["rejected_forest"] += 1
                continue
            layer = "sparse"
            sep = max(sep, float(p["min_sep_m_sparse"]))
            accept = min(accept, 0.25)

        if rng.random() > accept:
            stats["rejected_rng"] += 1
            continue

        # separation
        ok = True
        for od in occupied:
            if F.angular_distance_m(d, od, radius_m) < sep:
                ok = False
                break
        if not ok:
            stats["rejected_sep"] += 1
            continue

        height = h0 + (h1 - h0) * rng.random()
        scale = (0.85 + 0.45 * rng.random()) * float(p.get("preview_scale_mul", 1.0))
        inst = GrassInstance(
            id=f"grass_{len(instances):04d}",
            lat=round(lat, 5),
            lon=round(lon, 5),
            prefab_id=pick_prefab(),
            yaw_deg=round(rng.random() * 360.0, 2),
            scale=round(scale, 3),
            height_m=round(height, 3),
            fert=round(fert, 3),
            layer=layer,
        )
        instances.append(inst)
        occupied.append(d)
        stats["placed"] += 1
        stats[layer] = stats.get(layer, 0) + 1

    payload = {
        "rule_version": p["rule_version"],
        "seed": int(seed),
        "substream": p.get("substream", "L4b_grass"),
        "params": {
            "global_target": target,
            "coast_clear_m": coast_m,
            "plains_fert_min": plains_min,
            "barren_fert_max": barren_max,
            "preview_scale_mul": p.get("preview_scale_mul"),
            "forest_center_clear_m": forest_clear,
        },
        "instances": [asdict(g) for g in instances],
        "stats": stats,
        "notes": p.get("notes"),
    }
    return payload


def build_near_patch(
    seed: int,
    focus_lat: float,
    focus_lon: float,
    radius_m: float,
    params: Optional[Dict] = None,
    is_water_latlon: Optional[Callable] = None,
    density_fn: Optional[Callable] = None,
    tone_fn: Optional[Callable] = None,
) -> List[Dict[str, Any]]:
    """Near LOD around a focus (= camera) point. Pure Python, deterministic from (seed, focus).

    grass-i3 (default, no near_fertile_per_m2):
      baseline rho0 = 1/near_inner_spacing^2 clusters per m^2 (kept on yellow / barren).
      On green ground rho = rho0 * (1 + (m-1) * lod(d)).
      m = density_fn(lat, lon) in [1, near_density_cap]
        (1 = yellow, ~5 ordinary green, ~10 plains).

    grass-i4 (near_fertile_per_m2 set, used by the little-wilds migration):
      rho0 stays the barren density (yellow unchanged).
      rho = rho0 + (near_fertile_per_m2 - rho0) * ((m-1)/(cap-1)) * lod(d)
      so m=cap and lod=1 matches the little-wilds carpet (~35 tufts/m^2),
      m=1 stays rho0, and the blend is linear in fertility.
      lod(d) is 1 inside near_lod_full_m and falls to 0 at near_lod_end_m,
      which is the zoom LOD: far from the camera the carpet thins back to rho0
      even on fertile ground. Set near_lod_full_m >= near_inner_radius_m to
      turn distance thinning off inside the patch (fertility-only gradient shot).

    tone_fn(x, y) -> prefab_id, local east/north metres, optional (cloud tones).
    density_fn=None => m=1 everywhere.
    """
    p = merge_params(params)
    rng = F.derived_rng(int(seed), "L4b_grass_near_%0.3f_%0.3f" % (focus_lat, focus_lon))
    n = F.latlon_to_dir(focus_lat, focus_lon)
    helper = (0.0, 0.0, 1.0) if abs(n[2]) < 0.9 else (1.0, 0.0, 0.0)
    east = F.vnorm((n[1] * helper[2] - n[2] * helper[1], n[2] * helper[0] - n[0] * helper[2], n[0] * helper[1] - n[1] * helper[0]))
    north = (n[1] * east[2] - n[2] * east[1], n[2] * east[0] - n[0] * east[2], n[0] * east[1] - n[1] * east[0])
    r_in = float(p["near_inner_radius_m"])
    r_out = float(p["near_outer_radius_m"])
    s_in = float(p["near_inner_spacing_m"])
    s_out = float(p["near_outer_spacing_m"])
    mul = float(p["near_scale_mul"])
    cap = float(p.get("near_density_cap", 10.0))
    lod_full = float(p.get("near_lod_full_m", 8.0))
    lod_end = float(p.get("near_lod_end_m", 55.0))
    prefabs = list(p.get("prefabs") or ["grass_cluster_a"])
    weights = list(p.get("plains_prefab_weights") or [1.0] * len(prefabs))
    out: List[Dict[str, Any]] = []

    def pick() -> str:
        u = rng.random() * (sum(weights) or 1.0)
        acc = 0.0
        for pref, w in zip(prefabs, weights):
            acc += w
            if u <= acc:
                return pref
        return prefabs[-1]

    def lod(d: float) -> float:
        if d <= lod_full:
            return 1.0
        if d >= lod_end:
            return 0.0
        t = 1.0 - (d - lod_full) / (lod_end - lod_full)
        return t * t

    fertile_rho = p.get("near_fertile_per_m2")
    fertile_rho = float(fertile_rho) if fertile_rho else 0.0

    def add(x: float, y: float, d: float, ring_name: str, dens: float) -> None:
        v = F.vnorm((n[0] * radius_m + east[0] * x + north[0] * y,
                     n[1] * radius_m + east[1] * x + north[1] * y,
                     n[2] * radius_m + east[2] * x + north[2] * y))
        la, lo = F.dir_to_latlon(v)
        if is_water_latlon is not None and is_water_latlon(la, lo, margin_m=20.0):
            return
        pref = tone_fn(x, y) if tone_fn is not None else pick()
        out.append({
            "id": "near_%05d" % len(out), "lat": round(la, 6), "lon": round(lo, 6),
            "prefab_id": pref, "yaw_deg": round(rng.random() * 360.0, 1),
            "scale": round((0.85 + 0.3 * rng.random()) * mul * (1.0 if d < r_in else 1.35), 3),
            "ring": ring_name, "density_mult": round(dens, 2),
            "x": round(x, 3), "y": round(y, 3),
        })

    def fertility_at(x: float, y: float, L: float) -> float:
        m = 1.0
        if density_fn is not None and (L > 0.0 or fertile_rho > 0.0):
            v = F.vnorm((n[0] * radius_m + east[0] * x + north[0] * y,
                         n[1] * radius_m + east[1] * x + north[1] * y,
                         n[2] * radius_m + east[2] * x + north[2] * y))
            la, lo = F.dir_to_latlon(v)
            m = max(1.0, min(cap, float(density_fn(la, lo))))
        return m

    # inner field: fine jittered grid + probabilistic acceptance
    if fertile_rho > 0.0:
        # i4: grid at the fertile carpet density; accept rho/rho_max
        rho0 = 1.0 / (s_in * s_in)
        rho_max = max(fertile_rho, rho0)
        h = 1.0 / math.sqrt(rho_max)
    else:
        rho0 = 0.0
        rho_max = 0.0
        h = s_in / math.sqrt(cap)
    k = int(r_in / h) + 1
    for ix in range(-k, k + 1):
        for iy in range(-k, k + 1):
            x = (ix + (rng.random() - 0.5) * 0.95) * h
            y = (iy + (rng.random() - 0.5) * 0.95) * h
            d = math.hypot(x, y)
            if d >= r_in:
                continue
            L = lod(d)
            if fertile_rho > 0.0:
                m = fertility_at(x, y, L)
                fert_t = 0.0 if cap <= 1.0 else (m - 1.0) / (cap - 1.0)
                rho = rho0 + (rho_max - rho0) * fert_t * L
                if rng.random() > rho / rho_max:
                    continue
                add(x, y, d, "inner", m)
                continue
            u = rng.random()
            if u > (1.0 + (cap - 1.0) * L) / cap:
                continue
            m = fertility_at(x, y, L) if L > 0.0 else 1.0
            if u > (1.0 + (m - 1.0) * L) / cap:
                continue
            add(x, y, d, "inner", m)

    # outer ring (i2): sparse, thins to the rim
    k = int(r_out / s_out) + 1
    for ix in range(-k, k + 1):
        for iy in range(-k, k + 1):
            x = (ix + (rng.random() - 0.5) * 0.9) * s_out
            y = (iy + (rng.random() - 0.5) * 0.9) * s_out
            d = math.hypot(x, y)
            if d < r_in or d >= r_out:
                continue
            keep = 1.0 - ((d - r_in) / max(1e-6, r_out - r_in)) ** 1.3
            if rng.random() > keep:
                continue
            add(x, y, d, "outer", 1.0)
    return out


def write_grass_json(path: str, payload: Dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    out = build_grass(DEFAULT_SEED, 2000.0, forest_centers=[])
    print("DEMO", out["stats"])
