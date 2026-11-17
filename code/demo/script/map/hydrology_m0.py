# -*- coding: utf-8 -*-
"""M0 spherical hydrology: seedable field -> water mask -> basins -> organic rims.

NOT an ellipse lottery. Contours come from iso-lines of a warped noise field,
plus a few inland depression basins (CS / TF2 "flood the low land" idea on a sphere).
"""
from __future__ import annotations

import math
import random
from dataclasses import dataclass
from typing import Callable, Dict, List, Optional, Sequence, Tuple

Vec3 = Tuple[float, float, float]

DEFAULT_SEED = 20261103

DEFAULT_PARAMS: Dict = {
    "rule_version": "m0-hydro-1",
    "water_fraction_target": 0.34,
    "domain_warp": 0.78,
    "noise_octaves": 5,
    "continent_bias_lat": 30.0,   # prefer continuous northern land
    "continent_strength": 0.58,
    "archipelago_south": 0.42,    # southern hemisphere more broken / watery
    "major_lake_count": 2,
    "pond_count": 1,
    "lake_radius_m_range": (280.0, 520.0),
    "pond_radius_m_range": (70.0, 120.0),
    "lake_depth_field": 0.98,     # how strongly lakes pull field below threshold
    "lake_elongation": 2.35,      # H4: anisotropic inland basins (S/bean)
    "rim_segments": 128,
    "sample_count": 9000,
    "min_ocean_area_frac": 0.12,
    "min_lake_area_frac": 0.0020,
    "shore_wiggle": 0.18,         # extra mid-freq warp on rim only
}


@dataclass
class Basin:
    name: str
    kind: str  # ocean | lake | pond
    lat: float
    lon: float
    rim_radii_m: List[float]
    area_frac: float
    max_radius_m: float
    segments: int


def clamp(x: float, a: float = 0.0, b: float = 1.0) -> float:
    return a if x < a else b if x > b else x


def hash01(x: float, y: float, z: float, seed: float = 0.0) -> float:
    n = math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed * 19.19) * 43758.5453
    return n - math.floor(n)


def _fade(t: float) -> float:
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def value_noise3(p: Vec3, seed: float) -> float:
    x, y, z = p
    xi, yi, zi = math.floor(x), math.floor(y), math.floor(z)
    xf, yf, zf = x - xi, y - yi, z - zi
    u, v, w = _fade(xf), _fade(yf), _fade(zf)
    corners = []
    for dz in (0, 1):
        for dy in (0, 1):
            for dx in (0, 1):
                corners.append(hash01(xi + dx, yi + dy, zi + dz, seed))
    # trilinear
    c00 = corners[0] * (1 - u) + corners[1] * u
    c01 = corners[2] * (1 - u) + corners[3] * u
    c10 = corners[4] * (1 - u) + corners[5] * u
    c11 = corners[6] * (1 - u) + corners[7] * u
    c0 = c00 * (1 - v) + c01 * v
    c1 = c10 * (1 - v) + c11 * v
    return c0 * (1 - w) + c1 * w


def fbm3(p: Vec3, seed: float, octaves: int = 4) -> float:
    amp = 0.5
    freq = 1.0
    total = 0.0
    norm = 0.0
    x, y, z = p
    for i in range(octaves):
        total += amp * value_noise3((x * freq, y * freq, z * freq), seed + i * 17.13)
        norm += amp
        amp *= 0.5
        freq *= 2.03
    return total / max(1e-9, norm)


def domain_warp_point(p: Vec3, seed: float, strength: float) -> Vec3:
    x, y, z = p
    wx = fbm3((x + 3.1, y - 1.7, z + 0.4), seed + 101.0, 3) - 0.5
    wy = fbm3((x - 2.2, y + 4.8, z - 1.1), seed + 202.0, 3) - 0.5
    wz = fbm3((x + 0.9, y + 1.3, z + 5.5), seed + 303.0, 3) - 0.5
    return (x + strength * wx, y + strength * wy, z + strength * wz)


def latlon_to_dir(lat: float, lon: float) -> Vec3:
    la = math.radians(lat)
    lo = math.radians(lon)
    cl = math.cos(la)
    return (cl * math.cos(lo), cl * math.sin(lo), math.sin(la))


def dir_to_latlon(d: Vec3) -> Tuple[float, float]:
    x, y, z = d
    n = math.sqrt(x * x + y * y + z * z) or 1.0
    x, y, z = x / n, y / n, z / n
    lat = math.degrees(math.asin(max(-1.0, min(1.0, z))))
    lon = math.degrees(math.atan2(y, x))
    return lat, lon


def vadd(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def vscale(a: Vec3, s: float) -> Vec3:
    return (a[0] * s, a[1] * s, a[2] * s)


def vdot(a: Vec3, b: Vec3) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def vnorm(a: Vec3) -> Vec3:
    l = math.sqrt(vdot(a, a)) or 1.0
    return (a[0] / l, a[1] / l, a[2] / l)


def tangent_basis(n: Vec3) -> Tuple[Vec3, Vec3]:
    nx, ny, nz = n
    if abs(nz) < 0.9:
        a = (0.0, 0.0, 1.0)
    else:
        a = (0.0, 1.0, 0.0)
    tx = vnorm((ny * a[2] - nz * a[1], nz * a[0] - nx * a[2], nx * a[1] - ny * a[0]))
    ty = vnorm((ny * tx[2] - nz * tx[1], nz * tx[0] - nx * tx[2], nx * tx[1] - ny * tx[0]))
    # fix orientation
    ty = vnorm((ny * tx[2] - nz * tx[1], nz * tx[0] - nx * tx[2], nx * tx[1] - ny * tx[0]))
    # recompute properly
    cx = n[1] * a[2] - n[2] * a[1]
    cy = n[2] * a[0] - n[0] * a[2]
    cz = n[0] * a[1] - n[1] * a[0]
    tx = vnorm((cx, cy, cz))
    cx = n[1] * tx[2] - n[2] * tx[1]
    cy = n[2] * tx[0] - n[0] * tx[2]
    cz = n[0] * tx[1] - n[1] * tx[0]
    ty = vnorm((cx, cy, cz))
    return tx, ty




def mat_align(a: Vec3, b: Vec3):
    """Return 3x3 row-major rotating unit vector a -> b."""
    a = vnorm(a)
    b = vnorm(b)
    dot = max(-1.0, min(1.0, vdot(a, b)))
    if dot > 0.999999:
        return ((1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0))
    if dot < -0.999999:
        # 180 deg around any orthogonal axis
        axis = (1.0, 0.0, 0.0) if abs(a[0]) < 0.9 else (0.0, 1.0, 0.0)
        axis = vnorm((a[1]*axis[2]-a[2]*axis[1], a[2]*axis[0]-a[0]*axis[2], a[0]*axis[1]-a[1]*axis[0]))
        x, y, z = axis
        return (
            (-1+2*x*x, 2*x*y, 2*x*z),
            (2*x*y, -1+2*y*y, 2*y*z),
            (2*x*z, 2*y*z, -1+2*z*z),
        )
    # Rodrigues
    c = (
        a[1]*b[2]-a[2]*b[1],
        a[2]*b[0]-a[0]*b[2],
        a[0]*b[1]-a[1]*b[0],
    )
    s = math.sqrt(vdot(c, c))
    c = vnorm(c)
    k = c
    K = (
        (0.0, -k[2], k[1]),
        (k[2], 0.0, -k[0]),
        (-k[1], k[0], 0.0),
    )
    # R = I + K*sin + K^2*(1-cos)
    cos_t = dot
    sin_t = s
    # K^2
    K2 = (
        (K[0][0]*K[0][0]+K[0][1]*K[1][0]+K[0][2]*K[2][0],
         K[0][0]*K[0][1]+K[0][1]*K[1][1]+K[0][2]*K[2][1],
         K[0][0]*K[0][2]+K[0][1]*K[1][2]+K[0][2]*K[2][2]),
        (K[1][0]*K[0][0]+K[1][1]*K[1][0]+K[1][2]*K[2][0],
         K[1][0]*K[0][1]+K[1][1]*K[1][1]+K[1][2]*K[2][1],
         K[1][0]*K[0][2]+K[1][1]*K[1][2]+K[1][2]*K[2][2]),
        (K[2][0]*K[0][0]+K[2][1]*K[1][0]+K[2][2]*K[2][0],
         K[2][0]*K[0][1]+K[2][1]*K[1][1]+K[2][2]*K[2][1],
         K[2][0]*K[0][2]+K[2][1]*K[1][2]+K[2][2]*K[2][2]),
    )
    R = []
    for i in range(3):
        row = []
        for j in range(3):
            ij = (1.0 if i == j else 0.0) + sin_t * K[i][j] + (1.0 - cos_t) * K2[i][j]
            row.append(ij)
        R.append(tuple(row))
    return (R[0], R[1], R[2])


def mat_mul_vec(R, v: Vec3) -> Vec3:
    return (
        R[0][0]*v[0] + R[0][1]*v[1] + R[0][2]*v[2],
        R[1][0]*v[0] + R[1][1]*v[1] + R[1][2]*v[2],
        R[2][0]*v[0] + R[2][1]*v[1] + R[2][2]*v[2],
    )

def fibonacci_dirs(n: int) -> List[Vec3]:
    out = []
    offset = 2.0 / n
    ga = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        y = i * offset - 1.0 + offset / 2.0
        r = math.sqrt(max(0.0, 1.0 - y * y))
        phi = i * ga
        out.append((math.cos(phi) * r, y, math.sin(phi) * r))
    return out


def continent_term(d: Vec3, params: Dict) -> float:
    """Positive => more land. Northern continuous continent + southern breakup."""
    lat = math.degrees(math.asin(max(-1.0, min(1.0, d[2]))))
    bias = (lat - 0.0) / 90.0  # -1..1
    north = clamp(0.5 + 0.5 * bias, 0.0, 1.0)
    # large lobes via low-freq
    lobe = fbm3(vscale(d, 1.35), 7.7, 3)
    # southern archipelago: punch holes
    south_pen = 0.0
    if lat < 5.0:
        south_pen = params["archipelago_south"] * (fbm3(vscale(d, 3.2), 19.1, 3) - 0.35)
    return params["continent_strength"] * (0.55 * north + 0.45 * lobe) - south_pen


def base_height_field(d: Vec3, seed: float, params: Dict) -> float:
    """Higher = land. Warped FBM + continent bias."""
    w = domain_warp_point(vscale(d, 2.0), seed, params["domain_warp"])
    h = fbm3(w, seed, params["noise_octaves"])
    # mid-frequency coast detail (gulfs / channels)
    detail = fbm3(vscale(d, 5.5), seed + 55.0, 3)
    detail2 = fbm3(vscale(d, 9.0), seed + 91.0, 2)
    h = 0.62 * h + 0.26 * detail + 0.12 * detail2
    h = h + continent_term(d, params)
    return h


def depression_kernel(ang: float, radius_ang: float) -> float:
    if ang >= radius_ang:
        return 0.0
    t = ang / max(1e-9, radius_ang)
    # soft bowl with irregular falloff already handled by warped center tests
    return (1.0 - t * t) ** 1.35


def place_inland_depressions(
    seed: int,
    params: Dict,
    radius_m: float,
    land_dirs: Sequence[Vec3],
    rng: random.Random,
) -> List[Tuple[Vec3, float, str]]:
    """Return list of (center_dir, radius_m, kind) carved into land."""
    lakes = []
    n_major = int(params["major_lake_count"])
    n_pond = int(params["pond_count"])
    if not land_dirs:
        return lakes

    def pick_far(existing: List[Tuple[Vec3, float, str]], rmin: float, rmax: float, kind: str):
        for _ in range(80):
            c = land_dirs[rng.randrange(len(land_dirs))]
            # reject poles extremes a bit
            lat, _ = dir_to_latlon(c)
            if abs(lat) > 70:
                continue
            rm = rng.uniform(rmin, rmax)
            ok = True
            for ec, er, _k in existing:
                ang = math.acos(max(-1.0, min(1.0, vdot(c, ec))))
                if ang * radius_m < 1.15 * (rm + er):
                    ok = False
                    break
            if ok:
                return (c, rm, kind)
        # fallback
        c = land_dirs[rng.randrange(len(land_dirs))]
        return (c, rng.uniform(rmin, rmax), kind)

    lo, hi = params["lake_radius_m_range"]
    for i in range(n_major):
        lakes.append(pick_far(lakes, lo, hi, "lake"))
    plo, phi = params["pond_radius_m_range"]
    for i in range(n_pond):
        lakes.append(pick_far(lakes, plo, phi, "pond"))
    return lakes


def evaluate_field(
    d: Vec3,
    seed: float,
    params: Dict,
    depressions: Sequence[Tuple[Vec3, float, str]],
    radius_m: float,
) -> float:
    h = base_height_field(d, seed, params)
    elong = float(params.get("lake_elongation", 1.0))
    for c, rm, kind in depressions:
        # H4: anisotropic (elongated / S-bean) inland bowls instead of circular stamps
        tx, ty = tangent_basis(c)
        phase = hash01(c[0], c[1], c[2], 4.1) * 6.283185307179586
        # rotate local tangent frame
        ca, sa = math.cos(phase), math.sin(phase)
        ux = vadd(vscale(tx, ca), vscale(ty, sa))
        uy = vadd(vscale(tx, -sa), vscale(ty, ca))
        rej = vadd(d, vscale(c, -vdot(d, c)))
        if vdot(rej, rej) < 1e-14:
            ang_eff = 0.0
            theta = 0.0
        else:
            rn = vnorm(rej)
            x = vdot(rn, ux)
            y = vdot(rn, uy)
            # elliptical radius: stretch major axis
            aspect = elong if kind == "lake" else max(1.15, elong * 0.55)
            ang = math.acos(max(-1.0, min(1.0, vdot(d, c))))
            # map to equivalent circular angle under ellipse metric
            ang_eff = ang * math.sqrt((x * aspect) ** 2 + (y / max(1e-6, aspect)) ** 2 + 1e-9) / max(1e-6, math.sqrt(x * x + y * y + 1e-9))
            theta = math.atan2(y, x)
        # S-curve / bean wobble on rim
        wob = 0.22 * math.sin(2.0 * theta + hash01(c[0], c[1], c[2], 3.3) * 6.0)
        wob += 0.14 * math.sin(3.0 * theta + 1.7)
        if kind == "lake":
            wob += 0.10 * math.sin(theta + phase)  # mild banana bend
        k = depression_kernel(ang_eff, (rm / radius_m) * (1.0 + wob))
        if k > 0.0:
            h -= params["lake_depth_field"] * k
    return h


def choose_threshold(values: List[float], target_water_frac: float) -> float:
    """Water where height < threshold. Pick quantile."""
    ordered = sorted(values)
    # water_frac = portion below threshold => threshold = quantile(water_frac)
    idx = int(clamp(target_water_frac, 0.05, 0.7) * (len(ordered) - 1))
    return ordered[idx]


def connected_components(
    dirs: Sequence[Vec3],
    is_water: Sequence[bool],
    link_ang: float,
) -> List[List[int]]:
    n = len(dirs)
    parent = list(range(n))

    def find(a: int) -> int:
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    def union(a: int, b: int) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    water_idx = [i for i, w in enumerate(is_water) if w]
    # O(k^2) is heavy for 9k; use angular bin hashing
    # simple latitude bands + lon cells
    cells: Dict[Tuple[int, int], List[int]] = {}
    for i in water_idx:
        lat, lon = dir_to_latlon(dirs[i])
        key = (int(lat // 4), int((lon + 180) // 4))
        cells.setdefault(key, []).append(i)

    cos_link = math.cos(link_ang)
    for key, idxs in cells.items():
        la, lo = key
        neigh = []
        for dla in (-1, 0, 1):
            for dlo in (-1, 0, 1):
                neigh.extend(cells.get((la + dla, (lo + dlo) % 90), []))
        for a in idxs:
            da = dirs[a]
            for b in neigh:
                if b <= a:
                    continue
                if vdot(da, dirs[b]) >= cos_link:
                    union(a, b)

    comps: Dict[int, List[int]] = {}
    for i in water_idx:
        r = find(i)
        comps.setdefault(r, []).append(i)
    return list(comps.values())


def component_centroid(dirs: Sequence[Vec3], idxs: Sequence[int]) -> Vec3:
    acc = (0.0, 0.0, 0.0)
    for i in idxs:
        acc = vadd(acc, dirs[i])
    return vnorm(acc)


def sample_rim_radii(
    center: Vec3,
    field_fn: Callable[[Vec3], float],
    threshold: float,
    radius_m: float,
    segments: int,
    max_ang: float,
    shore_wiggle: float,
    seed: float,
) -> List[float]:
    tx, ty = tangent_basis(center)
    radii = []
    # binary search water edge along each ray; water = field < threshold
    for i in range(segments):
        ang0 = (2.0 * math.pi * i) / segments
        # mid-freq shoreline wiggle on search direction only (visual coast complexity)
        wig = shore_wiggle * (
            math.sin(3.0 * ang0 + seed) * 0.6
            + math.sin(5.0 * ang0 + seed * 1.7) * 0.4
        )
        theta = ang0 + wig
        dir_t = vnorm(vadd(vscale(tx, math.cos(theta)), vscale(ty, math.sin(theta))))

        lo, hi = 0.0, max_ang
        # ensure start is water-ish; if center not water, still search
        for _ in range(18):
            mid = 0.5 * (lo + hi)
            # point on sphere at angular distance mid from center toward dir_t
            p = vnorm(vadd(vscale(center, math.cos(mid)), vscale(dir_t, math.sin(mid))))
            if field_fn(p) < threshold:
                lo = mid
            else:
                hi = mid
        radii.append(hi * radius_m)
    # smooth rim slightly to avoid spikes while keeping inlets
    sm = radii[:]
    for i in range(segments):
        a = radii[(i - 1) % segments]
        b = radii[i]
        c = radii[(i + 1) % segments]
        sm[i] = 0.25 * a + 0.5 * b + 0.25 * c
    return sm


def build_hydrology(
    seed: int = 20261102,
    radius_m: float = 2000.0,
    params: Optional[Dict] = None,
) -> Dict:
    """Build seedable hydrology.

    Returns dict with:
      basins: List[Basin]
      threshold: float
      water_fraction: float
      is_water_dir: callable(dir)->bool
      is_water_latlon: callable(lat,lon)->bool
      field_latlon: callable(lat,lon)->float
      params: dict
      seed: int
    """
    p = dict(DEFAULT_PARAMS)
    if params:
        p.update(params)
    rng = random.Random(seed ^ 0xA5A5_5A5A)
    seed_f = float(seed) * 0.001 + 2.17

    dirs = fibonacci_dirs(int(p["sample_count"]))
    # First pass: land candidates without depressions for lake placement
    base_vals = [base_height_field(d, seed_f, p) for d in dirs]
    # provisional threshold for land sampling
    prov_t = choose_threshold(base_vals, p["water_fraction_target"] * 0.85)
    land_dirs = [d for d, h in zip(dirs, base_vals) if h >= prov_t]

    depressions = place_inland_depressions(seed, p, radius_m, land_dirs, rng)
    # 可选：按经纬度剔除湖泊（用于"填平某片湖"，把它变回陆地）
    excl = p.get("exclude_lake_points") or []
    if excl and depressions:
        kept = []
        for c, rm, kind in depressions:
            drop = False
            for e in excl:
                elat, elon = float(e[0]), float(e[1])
                erad = float(e[2]) if len(e) > 2 else 60.0
                ang = math.acos(max(-1.0, min(1.0, vdot(c, latlon_to_dir(elat, elon)))))
                if ang * radius_m < erad:
                    drop = True
                    break
            if not drop:
                kept.append((c, rm, kind))
        depressions = kept

    values = [evaluate_field(d, seed_f, p, depressions, radius_m) for d in dirs]
    threshold = choose_threshold(values, p["water_fraction_target"])
    is_water = [h < threshold for h in values]
    water_fraction = sum(1 for w in is_water if w) / float(len(is_water))

    # connectivity: ~4 deg neighbors
    comps = connected_components(dirs, is_water, link_ang=math.radians(4.5))
    comps.sort(key=lambda c: len(c), reverse=True)

    def field_fn(d: Vec3) -> float:
        return evaluate_field(d, seed_f, p, depressions, radius_m)

    basins: List[Basin] = []
    segs = int(p["rim_segments"])
    sphere_area_proxy = float(len(dirs))

    for ci, idxs in enumerate(comps):
        area_frac = len(idxs) / sphere_area_proxy
        if area_frac < p["min_lake_area_frac"] and ci > 0:
            continue
        center = component_centroid(dirs, idxs)
        lat, lon = dir_to_latlon(center)
        # classify
        if ci == 0 and area_frac >= p["min_ocean_area_frac"]:
            kind = "ocean"
            name = "OceanPrimary"
            max_ang = math.radians(95.0)
        elif area_frac >= 0.004:
            kind = "lake"
            name = f"Lake_{len([b for b in basins if b.kind == 'lake']) + 1}"
            max_ang = math.radians(40.0)
        else:
            kind = "pond"
            name = f"Pond_{len([b for b in basins if b.kind == 'pond']) + 1}"
            max_ang = math.radians(20.0)

        # max extent from samples
        max_r = 0.0
        for i in idxs:
            ang = math.acos(max(-1.0, min(1.0, vdot(center, dirs[i]))))
            max_r = max(max_r, ang * radius_m)
        max_ang = min(max_ang, (max_r / radius_m) * 1.35 + math.radians(2.0))

        rim = sample_rim_radii(
            center, field_fn, threshold, radius_m, segs, max_ang,
            shore_wiggle=p["shore_wiggle"], seed=seed_f + ci * 9.1,
        )
        # clamp tiny
        if max(rim) < 40.0:
            continue
        basins.append(
            Basin(
                name=name,
                kind=kind,
                lat=lat,
                lon=lon,
                rim_radii_m=rim,
                area_frac=area_frac,
                max_radius_m=max(rim),
                segments=segs,
            )
        )

    # Prefer hierarchy: keep 1 ocean + up to major_lake_count lakes + ponds
    oceans = [b for b in basins if b.kind == "ocean"]
    lakes = [b for b in basins if b.kind == "lake"]
    ponds = [b for b in basins if b.kind == "pond"]
    lakes = sorted(lakes, key=lambda b: b.area_frac, reverse=True)[: int(p["major_lake_count"])]
    ponds = sorted(ponds, key=lambda b: b.area_frac, reverse=True)[: int(p["pond_count"])]
    # If no ocean tagged but largest is big, force it
    if not oceans and basins:
        big = max(basins, key=lambda b: b.area_frac)
        big.kind = "ocean"
        big.name = "OceanPrimary"
        oceans = [big]
        lakes = [b for b in lakes if b is not big]
    final = oceans[:1] + lakes + ponds

    def _inside_basin_rim(d: Vec3, b: Basin, margin_m: float = 0.0) -> bool:
        c = latlon_to_dir(b.lat, b.lon)
        ang = math.acos(max(-1.0, min(1.0, vdot(d, c))))
        if ang * radius_m > b.max_radius_m + margin_m:
            return False
        tx, ty = tangent_basis(c)
        rej = vadd(d, vscale(c, -vdot(d, c)))
        if vdot(rej, rej) < 1e-12:
            return True
        rn = vnorm(rej)
        theta = math.atan2(vdot(rn, ty), vdot(rn, tx))
        if theta < 0:
            theta += 2.0 * math.pi
        idx = int((theta / (2.0 * math.pi)) * b.segments) % b.segments
        return ang * radius_m <= b.rim_radii_m[idx] + margin_m

    def _kept_water(d: Vec3) -> bool:
        """仅保留最终 basin（主洋+大湖）；噪声碎坑一律填回陆地，避免干涸小湖/占城建空地。"""
        dn = vnorm(d)
        if field_fn(dn) >= threshold:
            return False
        for b in final:
            if _inside_basin_rim(dn, b, margin_m=8.0):
                return True
        return False

    def is_water_dir(d: Vec3) -> bool:
        return _kept_water(d)

    def is_water_latlon(lat: float, lon: float, margin_m: float = 0.0) -> bool:
        d = latlon_to_dir(lat, lon)
        if margin_m <= 0:
            return _kept_water(d)
        if _kept_water(d):
            return True
        for b in final:
            if _inside_basin_rim(d, b, margin_m=margin_m):
                return True
        return False

    def field_latlon(lat: float, lon: float) -> float:
        return field_dir(latlon_to_dir(lat, lon))

    def field_dir(d: Vec3) -> float:
        dn = vnorm(d)
        h = field_fn(dn)
        if h >= threshold:
            return h
        if _kept_water(dn):
            return h
        # 填平碎小水面：抬到略高于阈值 → 陆地
        return threshold + 0.05

    stats = {
        "seed": seed,
        "rule_version": p["rule_version"],
        "water_fraction": water_fraction,
        "threshold": threshold,
        "n_components_raw": len(comps),
        "n_basins": len(final),
        "ocean_count": len([b for b in final if b.kind == "ocean"]),
        "lake_count": len([b for b in final if b.kind == "lake"]),
        "pond_count": len([b for b in final if b.kind == "pond"]),
        "depressions_placed": len(depressions),
    }
    return {
        "basins": final,
        "threshold": threshold,
        "water_fraction": water_fraction,
        "is_water_dir": is_water_dir,
        "is_water_latlon": is_water_latlon,
        "field_latlon": field_latlon,
        "field_dir": field_dir,
        "params": p,
        "seed": seed,
        "stats": stats,
        "radius_m": radius_m,
    }


def basins_as_legacy_specs(basins: Sequence[Basin]) -> List[Tuple]:
    """Compatibility: (lat, lon, max_radius_m, rim_radii_m, segments, kind, name)."""
    out = []
    for b in basins:
        out.append((b.lat, b.lon, b.max_radius_m, b.rim_radii_m, b.segments, b.kind, b.name))
    return out



def apply_orientation(hydro: Dict, target_lat: float, target_lon: float) -> Dict:
    """Rotate hydrology so primary ocean centroid moves to target lat/lon."""
    basins = hydro["basins"]
    oceans = [b for b in basins if b.kind == "ocean"]
    if not oceans:
        return hydro
    ocean = oceans[0]
    src = latlon_to_dir(ocean.lat, ocean.lon)
    dst = latlon_to_dir(target_lat, target_lon)
    R = mat_align(src, dst)  # maps src -> dst; field was in unrotated world; we want new_field(d)=old_field(R^{-1} d)
    # Since R maps ocean to target, for a world point d_world, local = R^T * d_world
    Rt = (
        (R[0][0], R[1][0], R[2][0]),
        (R[0][1], R[1][1], R[2][1]),
        (R[0][2], R[1][2], R[2][2]),
    )
    old_field = hydro["field_dir"]
    old_thr = hydro["threshold"]

    def field_dir(d):
        if hasattr(d, "x"):
            dw = (float(d.x), float(d.y), float(d.z))
        else:
            dw = (float(d[0]), float(d[1]), float(d[2]))
        local = mat_mul_vec(Rt, vnorm(dw))
        return old_field(local)

    def is_water_dir(d):
        return field_dir(d) < old_thr

    def is_water_latlon(lat, lon, margin_m=0.0):
        return hydro["is_water_latlon"].__wrapped__(lat, lon, margin_m) if False else (
            # reimplement via rotated dir
            (lambda: (
                (lambda d: (
                    is_water_dir(d) if margin_m <= 0 else
                    # margin: check nearby angular samples
                    (is_water_dir(d) or any(
                        is_water_dir(vnorm((
                            d[0] + 0.01 * ox,
                            d[1] + 0.01 * oy,
                            d[2] + 0.01 * oz,
                        ))) for ox,oy,oz in ((1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1))
                    ))
                ))(latlon_to_dir(lat, lon))
            ))()
        )

    # simpler is_water_latlon
    def is_water_latlon(lat: float, lon: float, margin_m: float = 0.0) -> bool:
        d = latlon_to_dir(lat, lon)
        if margin_m <= 0:
            return is_water_dir(d)
        if is_water_dir(d):
            return True
        # angular margin
        # rough: step toward 6 axes
        ang = margin_m / max(1.0, hydro.get("radius_m", 2000.0))
        for ax in ((1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1)):
            p = vnorm(vadd(d, vscale(ax, ang)))
            if is_water_dir(p):
                return True
        return False

    def field_latlon(lat, lon):
        return field_dir(latlon_to_dir(lat, lon))

    # rotate basin centers
    new_basins = []
    for b in basins:
        c = latlon_to_dir(b.lat, b.lon)
        c2 = vnorm(mat_mul_vec(R, c))
        lat, lon = dir_to_latlon(c2)
        nb = Basin(b.name, b.kind, lat, lon, list(b.rim_radii_m), b.area_frac, b.max_radius_m, b.segments)
        new_basins.append(nb)

    out = dict(hydro)
    out["basins"] = new_basins
    out["field_dir"] = field_dir
    out["field_latlon"] = field_latlon
    out["is_water_dir"] = is_water_dir
    out["is_water_latlon"] = is_water_latlon
    out["orientation"] = {"from": (ocean.lat, ocean.lon), "to": (target_lat, target_lon)}
    return out


if __name__ == "__main__":
    h = build_hydrology(20261102, 2000.0)
    st = h["stats"]
    print("HYDRO_STATS", st)
    for b in h["basins"]:
        print(b.kind, b.name, "lat", round(b.lat, 1), "lon", round(b.lon, 1),
              "max_r", round(b.max_radius_m, 1), "area", round(b.area_frac, 4),
              "rim_min", round(min(b.rim_radii_m), 1), "rim_max", round(max(b.rim_radii_m), 1))
