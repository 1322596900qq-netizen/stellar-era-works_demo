# -*- coding: utf-8 -*-
"""Generate PlanetTwin v2 from map/* — carve seabed, block soils, forests, 30–60m mountains."""
from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
MAP_DIR = HERE.parents[2] / "map"
if str(MAP_DIR) not in sys.path:
    sys.path.insert(0, str(MAP_DIR))
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import forests_m0  # noqa: E402
import hydrology_m0  # noqa: E402
import mountains_m0  # noqa: E402
import resources_m0  # noqa: E402
from twin_io import (  # noqa: E402
    FLAG_NO_RIVER,
    PlanetTwin,
    index_to_latlon,
    latlon_to_dir,
    write_twin,
)

# Same spirit as build_m0_planet region_specs (large soft blocks, not texel noise)
REGION_SPECS = [
    (12.0, -8.0, 55.0, "grass_light", 0.45),
    (28.0, 22.0, 38.0, "grass_dark", 0.55),
    (-5.0, 30.0, 32.0, "grass_dark", 0.50),
    (-20.0, 10.0, 42.0, "sand", 0.50),
    (-2.0, -38.0, 36.0, "sand", 0.48),
    (35.0, -28.0, 30.0, "grass_light", 0.50),
    (-12.0, 95.0, 40.0, "sand", 0.48),
    (-25.0, -85.0, 42.0, "grass_dark", 0.50),
    (42.0, -125.0, 35.0, "grass_light", 0.45),
    (-38.0, 145.0, 38.0, "sand", 0.50),
    (8.0, 160.0, 40.0, "grass_light", 0.45),
    (18.0, -100.0, 36.0, "grass_dark", 0.50),
]

PAL_FERT = {
    "grass_light": 1.0,
    "grass_dark": 1.3,
    "sand": 0.7,
}


def _softstep(t: float) -> float:
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def soil_from_blocks(d, radius_m: float) -> tuple[float, float]:
    """Return (fertility_factor, barren_factor) from large color blocks."""
    best_w = 0.0
    best_f = 1.0
    wsum = 0.0
    fsum = 0.0
    for lat, lon, half_deg, key, hard in REGION_SPECS:
        cd = latlon_to_dir(lat, lon)
        half_m = math.radians(half_deg) * radius_m
        dist = resources_m0.angular_distance_m(d, cd, radius_m)
        edge = half_m * (0.55 + 0.45 * hard)
        if dist >= edge * 1.25:
            continue
        t = max(0.0, min(1.0, 1.0 - dist / max(1.0, edge)))
        w = t ** (0.65 + 0.7 * hard)
        f = PAL_FERT.get(key, 1.0)
        wsum += w
        fsum += w * f
        if w > best_w:
            best_w = w
            best_f = f
    if wsum <= 1e-6:
        soil = 1.0
    else:
        soil = max(0.35, min(1.45, 0.55 * (fsum / wsum) + 0.45 * best_f))
    barren = max(0.0, (1.05 - soil) / 0.55) if soil < 1.0 else 0.0
    return soil, barren


def peak_elevation_m(d, peaks, radius_m: float) -> float:
    """Steeper flanks; heights already clamped 30–60m."""
    best = 0.0
    for ps in peaks:
        if hasattr(ps, "lat"):
            lat, lon = float(ps.lat), float(ps.lon)
            base_r = float(ps.base_r_m)
            height = float(ps.height_m)
        else:
            lat = float(ps.get("lat", 0.0))
            lon = float(ps.get("lon", 0.0))
            base_r = float(ps.get("base_r_m", 80.0))
            height = float(ps.get("height_m", 45.0))
        height = max(30.0, min(60.0, height))
        # tighter footprint than v1 round dome
        edge = max(25.0, base_r * 0.85)
        cd = latlon_to_dir(lat, lon)
        dist = resources_m0.angular_distance_m(d, cd, radius_m)
        if dist >= edge:
            continue
        t = 1.0 - dist / edge
        # steeper: power curve
        t = t ** 1.65
        best = max(best, height * t)
    return best


def build_twin(seed: int = 20261119, radius_m: float = 1000.0, res_u: int = 360, res_v: int = 180) -> PlanetTwin:
    hydro = hydrology_m0.build_hydrology(seed=seed, radius_m=radius_m)
    threshold = float(hydro["threshold"])
    field_dir = hydro["field_dir"]
    is_water_latlon = hydro["is_water_latlon"]

    mtn_params = dict(mountains_m0.DEFAULT_PARAMS)
    mtn_params["height_m_range"] = (30.0, 60.0)
    mtn_params["base_radius_m_range"] = (55.0, 95.0)
    mountains = mountains_m0.build_mountains(
        seed=seed,
        radius_m=radius_m,
        field_fn=field_dir,
        threshold=threshold,
        require_all_land=True,
        params=mtn_params,
    )
    peaks = mountains.get("peak_specs") or mountains.get("clusters") or []
    cores = []
    for oz in mountains.get("ore_zones") or []:
        cores.append(
            {
                "dir": latlon_to_dir(float(oz["lat"]), float(oz["lon"])),
                "base_r_m": float(oz.get("base_r_m") or 80.0),
            }
        )

    moisture_points = []
    for b in hydro.get("basins") or []:
        kind = getattr(b, "kind", None)
        if kind in ("lake", "pond"):
            moisture_points.append(
                {"lat": float(b.lat), "lon": float(b.lon), "kind": kind}
            )

    fert_blocks = []
    for lat, lon, half_deg, key, hard in REGION_SPECS:
        fert_blocks.append(
            {
                "lat": lat,
                "lon": lon,
                "half_angle_deg": half_deg,
                "key": key,
                "hardness": hard,
            }
        )

    forest_params = {
        "fertility_blocks": fert_blocks,
        "yellow_blocks": [b for b in fert_blocks if b["key"] == "sand"],
        "moisture_points": moisture_points,
        "candidate_count": 1600,
    }
    forests = forests_m0.build_forests(
        seed=seed,
        radius_m=radius_m,
        field_fn=field_dir,
        threshold=threshold,
        is_water_latlon=is_water_latlon,
        ore_zones=mountains.get("ore_zones"),
        footprint_specs=mountains.get("footprint_specs"),
        params=forest_params,
    )

    trees = []
    forest_dirs = []
    for t in forests.get("trees") or []:
        lat = float(t.get("lat", 0.0))
        lon = float(t.get("lon", 0.0))
        species = str(t.get("species") or t.get("prefab_id") or "pine")
        prefab = str(t.get("prefab_id") or "")
        trees.append(
            {
                "lat": lat,
                "lon": lon,
                "species": species,
                "prefab_id": prefab,
                "height_m": float(t.get("height_m") or 6.0),
                "yaw_deg": float(t.get("yaw_deg") or 0.0),
            }
        )
        forest_dirs.append(latlon_to_dir(lat, lon))

    elev = np.zeros((res_v, res_u), dtype=np.float32)
    water = np.zeros((res_v, res_u), dtype=np.uint8)
    shore = np.zeros((res_v, res_u), dtype=np.uint8)
    fertility = np.zeros((res_v, res_u), dtype=np.uint8)
    oil = np.zeros((res_v, res_u), dtype=np.uint8)
    ore = np.zeros((res_v, res_u), dtype=np.uint8)
    forest = np.zeros((res_v, res_u), dtype=np.uint8)
    barren = np.zeros((res_v, res_u), dtype=np.uint8)

    basin_depth_m = 4.0
    shore_band = 0.04

    for v in range(res_v):
        for u in range(res_u):
            lat, lon = index_to_latlon(v, u, res_u, res_v)
            d = latlon_to_dir(lat, lon)
            fv = float(field_dir(d))
            wet = fv < threshold
            water[v, u] = 1 if wet else 0

            # shore intensity near threshold (both sides)
            dh = abs(fv - threshold)
            if dh <= shore_band:
                shore[v, u] = int(max(0, min(255, (1.0 - dh / shore_band) * 255)))

            if wet:
                # carve: 0 at coast -> basin_depth inside (map carve_basins_from_field)
                t = max(0.0, min(1.0, (threshold - fv) / 0.28))
                depth = basin_depth_m * (t ** 0.60)
                elev[v, u] = -float(depth)
                fertility[v, u] = 0
                barren[v, u] = 0
                continue

            soil, barren_f = soil_from_blocks(d, radius_m)
            h_peak = peak_elevation_m(d, peaks, radius_m)
            h_base = max(0.0, (fv - threshold) * 8.0)  # mild continental relief
            elev[v, u] = float(h_base + h_peak)

            fertility[v, u] = int(max(0, min(255, (soil / 1.45) * 255)))
            barren[v, u] = int(max(0, min(255, barren_f * 255)))

            ore_prox = resources_m0.ore_proximity(d, radius_m, cores)
            ore[v, u] = int(max(0, min(255, ore_prox * 255)))
            oil_v = max(0.0, (0.95 - soil)) * (1.0 - min(1.0, h_peak / 50.0)) * 0.5
            oil[v, u] = int(max(0, min(255, oil_v * 255)))

    # paint forest cover near tree instances (local window, not full-grid)
    du = max(1, int(28.0 / radius_m * res_u / (2 * math.pi) * 1.2))
    dv = max(1, int(28.0 / radius_m * res_v / math.pi * 1.2))
    for t in trees:
        lat, lon = float(t["lat"]), float(t["lon"])
        td = latlon_to_dir(lat, lon)
        vc0 = int((lat + 90.0) / 180.0 * (res_v - 1))
        uc0 = int((lon + 180.0) / 360.0 * res_u) % res_u
        for vv in range(max(0, vc0 - dv), min(res_v, vc0 + dv + 1)):
            for uu in range(uc0 - du, uc0 + du + 1):
                u2 = uu % res_u
                if water[vv, u2]:
                    continue
                d = latlon_to_dir(*index_to_latlon(vv, u2, res_u, res_v))
                dist = resources_m0.angular_distance_m(d, td, radius_m)
                if dist < 28.0:
                    forest[vv, u2] = max(
                        int(forest[vv, u2]),
                        int(max(0, min(255, (1.0 - dist / 28.0) * 220))),
                    )

    if not trees:
        forest = np.where(
            (water == 0) & (fertility > 160) & (elev < 50),
            np.clip((fertility.astype(np.int16) - 140) * 3, 0, 200).astype(np.uint8),
            forest,
        )

    # subsample trees if too many
    if len(trees) > 2500:
        trees = trees[:: max(1, len(trees) // 2500)]

    # if forests returned no points, synthesize from forest mask peaks
    if not trees:
        rng = np.random.default_rng(seed)
        ys, xs = np.where((forest > 120) & (water == 0))
        if len(ys) > 0:
            pick = rng.choice(len(ys), size=min(800, len(ys)), replace=False)
            for i in pick:
                lat, lon = index_to_latlon(int(ys[i]), int(xs[i]), res_u, res_v)
                trees.append({"lat": lat, "lon": lon, "species": "pine"})

    return PlanetTwin(
        radius_m=float(radius_m),
        res_u=res_u,
        res_v=res_v,
        flags=FLAG_NO_RIVER,
        elevation=elev,
        water=water,
        shore=shore,
        fertility=fertility,
        oil=oil,
        ore=ore,
        forest=forest,
        barren=barren,
        trees=trees,
        meta={
            "seed": seed,
            "version": 2,
            "no_river": True,
            "mountains": "elevation_30_60m",
            "basin_depth_m": basin_depth_m,
            "hydro_water_fraction": hydro.get("water_fraction"),
            "mountain_stats": mountains.get("stats"),
            "forest_stats": {k: forests.get(k) for k in ("stats", "rule_version") if k in forests},
            "tree_count": len(trees),
        },
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=20261119)
    ap.add_argument("--radius", type=float, default=1000.0)
    ap.add_argument("--res-u", type=int, default=360)
    ap.add_argument("--res-v", type=int, default=180)
    ap.add_argument("--out", type=str, default=str(HERE / "out" / "planet_twin.planet.bin"))
    args = ap.parse_args()
    twin = build_twin(seed=args.seed, radius_m=args.radius, res_u=args.res_u, res_v=args.res_v)
    out = write_twin(args.out, twin)
    print(
        "WROTE",
        out,
        "elev",
        float(twin.elevation.min()),
        float(twin.elevation.max()),
        "water",
        float(twin.water.mean()),
        "trees",
        len(twin.trees),
    )


if __name__ == "__main__":
    main()
