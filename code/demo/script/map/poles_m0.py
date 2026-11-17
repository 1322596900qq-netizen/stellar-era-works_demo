# -*- coding: utf-8 -*-
"""M0 polar tundra / ice caps (Round poles-i1).

Small N/S polar bands only — not a planet-wide climate rewrite.
Ice core near the poles; tundra ring equatorward; forests thin out toward ice.
Pure helpers (no bpy). Consumed by build_m0_planet + forests_m0.
"""
from __future__ import annotations

from typing import Dict, Optional, Tuple

DEFAULT_SEED = 20261103
DEFAULT_PARAMS: Dict = {
    "rule_version": "m0-poles-i1",
    "substream": "L5_poles",
    # Absolute latitude thresholds (degrees). Soft bands, small caps.
    # R=2000 m → 8° arc ≈ 279 m, 14° ≈ 489 m.
    "ice_core_abs_lat": 84.0,      # |lat| >= → full ice/snow ground
    "ice_edge_abs_lat": 78.5,      # fade ice → tundra
    "tundra_core_abs_lat": 74.0,   # strong tundra
    "tundra_edge_abs_lat": 66.0,   # fade tundra → meadow
    # Forest coherence
    "tree_hard_reject_abs_lat": 80.0,  # no trees on ice
    "tree_fade_start_abs_lat": 62.0,   # begin thinning
    "tree_fade_end_abs_lat": 78.0,     # near-zero by here
    "tundra_fertility": 0.55,          # below barren yellow 0.7
    "ice_fertility": 0.35,             # not plantable in practice
    "notes": "少量极地冻土+冰雪；不盖满星球；林缘向冰线稀疏",
}


def clamp(x: float, a: float = 0.0, b: float = 1.0) -> float:
    return a if x < a else b if x > b else x


def softstep(t: float) -> float:
    t = clamp(t)
    return t * t * (3.0 - 2.0 * t)


def polar_weights(abs_lat: float, p: Optional[Dict] = None) -> Tuple[float, float]:
    """Return (ice_w, tundra_w) in 0..1 for a given |lat|."""
    p = dict(DEFAULT_PARAMS if p is None else {**DEFAULT_PARAMS, **p})
    ice_c = float(p["ice_core_abs_lat"])
    ice_e = float(p["ice_edge_abs_lat"])
    tu_c = float(p["tundra_core_abs_lat"])
    tu_e = float(p["tundra_edge_abs_lat"])
    a = abs(float(abs_lat))

    if a >= ice_c:
        ice_w = 1.0
    elif a <= ice_e:
        ice_w = 0.0
    else:
        ice_w = softstep((a - ice_e) / max(1e-6, ice_c - ice_e))

    # tundra peaks between edge and ice_edge; fades below tu_e and under ice
    if a >= ice_c:
        tu_w = 0.0
    elif a >= tu_c:
        # blend toward ice: keep some tundra under ice fade
        tu_w = 1.0 - ice_w
    elif a <= tu_e:
        tu_w = 0.0
    else:
        tu_w = softstep((a - tu_e) / max(1e-6, tu_c - tu_e))
        tu_w *= 1.0 - ice_w
    return clamp(ice_w), clamp(tu_w)


def tree_polar_factor(abs_lat: float, p: Optional[Dict] = None) -> float:
    """1 = full forest OK, 0 = no trees (ice / far polar)."""
    p = dict(DEFAULT_PARAMS if p is None else {**DEFAULT_PARAMS, **p})
    a = abs(float(abs_lat))
    hard = float(p["tree_hard_reject_abs_lat"])
    if a >= hard:
        return 0.0
    fade0 = float(p["tree_fade_start_abs_lat"])
    fade1 = float(p["tree_fade_end_abs_lat"])
    if a <= fade0:
        return 1.0
    if a >= fade1:
        return 0.05
    t = (a - fade0) / max(1e-6, fade1 - fade0)
    return clamp(1.0 - softstep(t) * 0.95)


def fertility_polar_mul(abs_lat: float, p: Optional[Dict] = None) -> float:
    """Multiply soil fertility toward tundra/ice floors."""
    p = dict(DEFAULT_PARAMS if p is None else {**DEFAULT_PARAMS, **p})
    ice_w, tu_w = polar_weights(abs_lat, p)
    ft = float(p["tundra_fertility"])
    fi = float(p["ice_fertility"])
    # blend: start at 1.0, pull toward tundra then ice
    mul = 1.0
    mul = mul * (1.0 - tu_w) + ft * tu_w
    mul = mul * (1.0 - ice_w) + fi * ice_w
    return clamp(mul, 0.30, 1.0)
