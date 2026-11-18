# -*- coding: utf-8 -*-
"""Deliver pipeline: Blender carve+render, then Mollweide v5 compare (system Python/PIL)."""
from __future__ import annotations

import json
import os
import runpy
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

import paths_explore as pe


def main() -> int:
    os.environ.setdefault("SEW_ROOT", str(pe.ROOT))
    os.environ.setdefault("SEW_ART_DATE", pe.ART_DATE)
    os.environ["PYTHONUNBUFFERED"] = "1"
    root = pe.ROOT
    art = pe.art_dir()
    res = pe.resource_dir()
    print("ART", art, flush=True)
    print("RES", res, flush=True)

    blend = None
    for d in (root / "resource").iterdir():
        cand = d / "m0_little_planet_r1000.blend"
        if cand.is_file():
            blend = cand
            break
    if blend is None:
        print("BLEND_MISSING", flush=True)
        return 2
    blender = Path(os.environ.get(
        "SEW_BLENDER",
        r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe",
    ))
    if not blender.is_file():
        print("BLENDER_MISSING", flush=True)
        return 3

    os.environ["SEW_PLANET_BLEND"] = str(blend)
    preview = HERE / "preview_sphere_river_blender.py"
    print("BLENDER_RUN", flush=True)
    r = subprocess.run([str(blender), "-b", str(blend), "-P", str(preview)])
    if r.returncode != 0:
        print("BLENDER_FAIL", r.returncode, flush=True)
        return r.returncode

    # Mollweide compare with system PIL (single pass — blender already carved)
    import river_strategy_sphere_v5 as v5sph
    doc_path = res / "river_sphere_path.json"
    if not doc_path.exists():
        print("JSON_MISSING", doc_path, flush=True)
        return 4
    doc = json.loads(doc_path.read_text(encoding="utf-8"))
    v5 = v5sph.load_v5_params()
    v5sph.write_mollweide_compare(doc, v5, art / "river_sphere_vs_v5_mollweide.png")
    v5sph._save_solid_sphere_preview(doc, art / "river_sphere_v5_solid.png")

    print("DELIVER_OK", flush=True)
    print("SHOTS", flush=True)
    for pattern in (
        "river_seg_*.png",
        "planet_view_*.png",
        "river_sphere_vs_v5*.png",
        "river_sphere_v5_solid.png",
        "river_sphere_path*.json",
    ):
        for p in sorted(art.glob(pattern)):
            print(" ", p.name, p.stat().st_size, flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
