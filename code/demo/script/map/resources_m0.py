# -*- coding: utf-8 -*-
"""Planet resource richness field R (Round I2d).

Soil / water / mineral factors combine into a continuous richness used by
forests (patch size + intra-spacing) and later gameplay. Pure math — no bpy.
"""
from __future__ import annotations

import json
import math
import os
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

Vec3 = Tuple[float, float, float]

# User-locked weights (I2d)
W_WATER = 1.1
W_FERTILE = 1.3
W_BARREN = 0.7
W_NORMAL = 1.0
W_MINERAL = 1.2

DEFAULT_RESOURCE_PARAMS: Dict = {
    "resource_water": W_WATER,
    "resource_mineral": W_MINERAL,
    "fertility_normal": W_NORMAL,
    "fertility_green": W_FERTILE,
    "fertility_yellow": W_BARREN,
    "moisture_pull_m": 260.0,
    "ore_ring_inner": 0.60,
    "ore_ring_outer": 2.80,
    "ore_ring_peak": 1.35,
    "R_min": 0.55,
    "R_max": 1.90,
}


def clamp(x: float, a: float = 0.0, b: float = 1.0) -> float:
    return a if x < a else b if x > b else x


def angular_distance_m(a: Vec3, b: Vec3, radius_m: float) -> float:
    dot = max(-1.0, min(1.0, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))
    return radius_m * math.acos(dot)


def water_term_from_moist(moist: float, p: Optional[Dict] = None) -> float:
    p = p or {}
    w = float(p.get("resource_water", W_WATER))
    return 1.0 + (w - 1.0) * clamp(moist)


def ore_term_from_prox(ore_prox: float, p: Optional[Dict] = None) -> float:
    p = p or {}
    w = float(p.get("resource_mineral", W_MINERAL))
    return 1.0 + (w - 1.0) * clamp(ore_prox)


def ore_proximity(
    d: Vec3,
    radius_m: float,
    cores: Sequence[Dict],
    p: Optional[Dict] = None,
) -> float:
    """0..1 near mountain/mineral foot ring (snow core excluded by caller)."""
    p = p or {}
    inner = float(p.get("ore_ring_inner", 0.60))
    outer = float(p.get("ore_ring_outer", 2.80))
    peak = float(p.get("ore_ring_peak", 1.35))
    best = 0.0
    for c in cores or []:
        cd = c.get("dir")
        if not cd:
            continue
        br = max(40.0, float(c.get("base_r_m") or 100.0))
        dist = angular_distance_m(d, cd, radius_m)
        if dist < br * inner or dist > br * outer:
            continue
        mid = peak * br
        half = max(1.0, 0.55 * (outer - inner) * br)
        best = max(best, clamp(1.0 - abs(dist - mid) / half))
    return best


def combine_R(soil: float, moist: float, ore_prox: float, p: Optional[Dict] = None) -> Tuple[float, Dict[str, float]]:
    """R = clamp(soil * water_term * ore_term)."""
    p = p or {}
    wt = water_term_from_moist(moist, p)
    ot = ore_term_from_prox(ore_prox, p)
    rmin = float(p.get("R_min", 0.55))
    rmax = float(p.get("R_max", 1.90))
    R = clamp(float(soil) * wt * ot, rmin, rmax)
    return R, {
        "soil": float(soil),
        "moist": float(moist),
        "ore_prox": float(ore_prox),
        "water_term": wt,
        "ore_term": ot,
        "R": R,
    }


def size_mul_from_R(R: float, exponent: float = 1.35) -> float:
    """Patch area/count scale; high R much larger, low R smaller."""
    return max(0.45, min(2.4, (max(0.55, float(R)) / 1.0) ** float(exponent)))


def sep_from_R(base_sep: float, R: float, floor_m: float = 8.0, ceil_m: float = 17.0) -> float:
    """Intra-forest spacing: dense where R high, open where scarce."""
    # R=0.7 → denom~0.72 → sep larger; R=1.5 → denom~1.16 → tighter
    denom = 0.72 + 0.50 * ((float(R) - 0.7) / 0.9)
    denom = max(0.55, denom)
    return clamp(float(base_sep) / denom, floor_m, ceil_m)


def color_mapping_table() -> List[Dict[str, Any]]:
    return [
        {"key": "grass_dark", "display": "深绿", "soil": W_FERTILE, "role": "fertile"},
        {"key": "grass_light", "display": "浅绿", "soil": W_NORMAL, "role": "normal"},
        {"key": "sand", "display": "黄沙", "soil": W_BARREN, "role": "barren"},
        {"key": "water", "display": "水面", "soil": None, "role": "water_mask"},
        {"key": "ore_zones", "display": "山/矿", "soil": None, "role": "mineral", "weight": W_MINERAL},
    ]


def write_resources_field_json(path: str, samples: List[Dict], meta: Optional[Dict] = None) -> None:
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    payload = {
        "rule": "m0-resources-i2d",
        "formula": "R = clamp(soil * water_term * ore_term, R_min, R_max)",
        "weights": {
            "water": W_WATER,
            "fertile": W_FERTILE,
            "barren": W_BARREN,
            "normal": W_NORMAL,
            "mineral": W_MINERAL,
        },
        "color_mapping": color_mapping_table(),
        "meta": meta or {},
        "samples": samples,
    }
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    # smoke
    R, info = combine_R(1.3, 1.0, 0.0)
    assert abs(R - 1.3 * 1.1) < 1e-6, info
    R2, _ = combine_R(0.7, 0.0, 0.0)
    assert abs(R2 - 0.7) < 1e-6
    print("SMOKE_OK", R, size_mul_from_R(R), sep_from_R(11.0, R))
