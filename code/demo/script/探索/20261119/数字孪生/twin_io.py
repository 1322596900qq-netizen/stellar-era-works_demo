# -*- coding: utf-8 -*-
"""PlanetTwin SEWTWIN2 binary IO (v2: seabed elevation + shore)."""
from __future__ import annotations

import json
import math
import struct
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

MAGIC = b"SEWTWIN2"
VERSION = 2
FLAG_NO_RIVER = 1 << 0
HEADER_FMT = "<8sIfHHI"  # magic, version, radius_m, res_u, res_v, flags


@dataclass
class PlanetTwin:
    radius_m: float
    res_u: int
    res_v: int
    flags: int
    elevation: np.ndarray  # f32 [V,U] land positive / seabed negative
    water: np.ndarray
    shore: np.ndarray
    fertility: np.ndarray
    oil: np.ndarray
    ore: np.ndarray
    forest: np.ndarray
    barren: np.ndarray
    meta: Optional[Dict[str, Any]] = None
    trees: List[Dict[str, Any]] = field(default_factory=list)


def write_twin(path: str | Path, twin: PlanetTwin) -> Path:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    res_u, res_v = int(twin.res_u), int(twin.res_v)

    def vu(arr, dtype):
        a = np.asarray(arr, dtype=dtype).reshape((res_v, res_u))
        return a

    elev = vu(twin.elevation, np.float32)
    layers = [
        vu(twin.water, np.uint8),
        vu(twin.shore, np.uint8),
        vu(twin.fertility, np.uint8),
        vu(twin.oil, np.uint8),
        vu(twin.ore, np.uint8),
        vu(twin.forest, np.uint8),
        vu(twin.barren, np.uint8),
    ]
    with path.open("wb") as f:
        f.write(
            struct.pack(
                HEADER_FMT,
                MAGIC,
                VERSION,
                float(twin.radius_m),
                res_u,
                res_v,
                int(twin.flags) & 0xFFFFFFFF,
            )
        )
        elev.tofile(f)
        for layer in layers:
            layer.tofile(f)

    meta_path = Path(str(path) + ".meta.json")
    meta = dict(twin.meta or {})
    meta.update(
        {
            "magic": MAGIC.decode("ascii"),
            "version": VERSION,
            "radius_m": float(twin.radius_m),
            "res_u": res_u,
            "res_v": res_v,
            "flags": int(twin.flags),
            "flag_no_river": bool(twin.flags & FLAG_NO_RIVER),
            "path": str(path).replace("\\", "/"),
            "tree_count": len(twin.trees or []),
        }
    )
    meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    trees_path = path.parent / "trees.json"
    trees_path.write_text(
        json.dumps({"trees": twin.trees or [], "radius_m": twin.radius_m}, ensure_ascii=False, indent=2)
        + "\n",
        encoding="utf-8",
    )
    return path


def read_twin(path: str | Path) -> PlanetTwin:
    path = Path(path)
    with path.open("rb") as f:
        hdr = f.read(struct.calcsize(HEADER_FMT))
        magic, ver, radius, res_u, res_v, flags = struct.unpack(HEADER_FMT, hdr)
        if magic not in (MAGIC, b"SEWTWIN1"):
            raise ValueError("bad magic %r" % (magic,))
        n = int(res_u) * int(res_v)
        elev = np.fromfile(f, dtype=np.float32, count=n).reshape((res_v, res_u))
        if magic == b"SEWTWIN1" or int(ver) == 1:
            water = np.fromfile(f, dtype=np.uint8, count=n).reshape((res_v, res_u))
            fertility = np.fromfile(f, dtype=np.uint8, count=n).reshape((res_v, res_u))
            oil = np.fromfile(f, dtype=np.uint8, count=n).reshape((res_v, res_u))
            ore = np.fromfile(f, dtype=np.uint8, count=n).reshape((res_v, res_u))
            forest = np.fromfile(f, dtype=np.uint8, count=n).reshape((res_v, res_u))
            barren = np.fromfile(f, dtype=np.uint8, count=n).reshape((res_v, res_u))
            shore = np.zeros((res_v, res_u), dtype=np.uint8)
        else:
            water = np.fromfile(f, dtype=np.uint8, count=n).reshape((res_v, res_u))
            shore = np.fromfile(f, dtype=np.uint8, count=n).reshape((res_v, res_u))
            fertility = np.fromfile(f, dtype=np.uint8, count=n).reshape((res_v, res_u))
            oil = np.fromfile(f, dtype=np.uint8, count=n).reshape((res_v, res_u))
            ore = np.fromfile(f, dtype=np.uint8, count=n).reshape((res_v, res_u))
            forest = np.fromfile(f, dtype=np.uint8, count=n).reshape((res_v, res_u))
            barren = np.fromfile(f, dtype=np.uint8, count=n).reshape((res_v, res_u))

    meta = None
    meta_path = Path(str(path) + ".meta.json")
    if meta_path.is_file():
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
    trees: List[Dict[str, Any]] = []
    trees_path = path.parent / "trees.json"
    if trees_path.is_file():
        trees = list((json.loads(trees_path.read_text(encoding="utf-8")) or {}).get("trees") or [])

    return PlanetTwin(
        radius_m=float(radius),
        res_u=int(res_u),
        res_v=int(res_v),
        flags=int(flags),
        elevation=elev,
        water=water,
        shore=shore,
        fertility=fertility,
        oil=oil,
        ore=ore,
        forest=forest,
        barren=barren,
        meta=meta,
        trees=trees,
    )


def index_to_latlon(v: int, u: int, res_u: int, res_v: int) -> Tuple[float, float]:
    lon = (u + 0.5) / res_u * 360.0 - 180.0
    lat = (v / max(1, res_v - 1)) * 180.0 - 90.0
    return lat, lon


def latlon_to_dir(lat: float, lon: float) -> Tuple[float, float, float]:
    la = math.radians(lat)
    lo = math.radians(lon)
    cl = math.cos(la)
    return (cl * math.cos(lo), cl * math.sin(lo), math.sin(la))
