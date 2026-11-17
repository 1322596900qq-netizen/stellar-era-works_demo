# -*- coding: utf-8 -*-
"""ASCII-safe driver: regenerate sphere river JSON + Blender review shots."""
from __future__ import annotations

import os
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

    # 1) regenerate sphere path JSON into dated resource folder
    sphere_py = HERE / "river_strategy_sphere.py"
    r1 = subprocess.run([sys.executable, str(sphere_py)], cwd=str(HERE))
    if r1.returncode != 0:
        return r1.returncode

    blend = root / "resource"
    planet = None
    for d in blend.iterdir():
        cand = d / "m0_little_planet_r1000.blend"
        if cand.is_file():
            planet = cand
            break
    if planet is None:
        print("BLEND_MISSING", flush=True)
        return 2

    preview_py = HERE / "preview_sphere_river_blender.py"
    blender = Path(os.environ.get(
        "SEW_BLENDER",
        r"C:\Program Files\Blender Foundation\Blender 5.2\blender.exe",
    ))
    if not blender.is_file():
        print("BLENDER_MISSING", blender, flush=True)
        return 3

    os.environ["SEW_PLANET_BLEND"] = str(planet)
    os.environ["SEW_RIVER_JSON"] = str(res / "river_sphere_path.json")

    cmd = [str(blender), "-b", str(planet), "-P", str(preview_py)]
    print("BLENDER_CMD", cmd, flush=True)
    r2 = subprocess.run(cmd)
    print("EXIT", r2.returncode, flush=True)
    return r2.returncode


if __name__ == "__main__":
    raise SystemExit(main())
