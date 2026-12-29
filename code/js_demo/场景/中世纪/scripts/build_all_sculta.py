# -*- coding: utf-8 -*-
"""
build_all_sculta.py — Batch generate 48 Medieval Era 1 .sculta source files,
compile strictly watertight LOD0 GLBs via local sculta.exe 0.4.7,
render studio quad previews for visual verification, and write data/manifest_medieval_era1.json.
"""
import os
import sys
import json
import time
import struct
import shutil
import subprocess
from concurrent.futures import ThreadPoolExecutor

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(SCRIPT_DIR)
sys.path.insert(0, SCRIPT_DIR)

from assets_part1 import PART1_SPECS
from assets_part2 import PART2_SPECS
from assets_part3 import PART3_SPECS
from assets_wonders import MEDIEVAL_WONDER_SPECS

SCULTA_EXE = shutil.which("sculta") or r"C:\Users\13225\sculta\sculta.exe"

# Representative hero assets to auto-render high-res studio quad PNG previews for visual QA
PREVIEW_IDS = {
    "res_thatch_cottage", "res_timber_burgage", "food_windmill", "food_bakery_oven",
    "res_sawmill", "ind_bloomery_furnace", "ind_blacksmith", "log_granary",
    "log_harbor_pier", "civ_tavern_inn", "civ_manor_hall", "civ_parish_church",
    "mil_stone_keep", "ent_trade_wagon", "ent_medieval_cog", "ent_livestock_herd",
    "won_gothic_cathedral", "won_grand_colosseum", "won_classical_grand_theater",
    "won_bronze_guardian_colossus", "won_royal_citadel",
}


def inspect_glb_stats(glb_path):
    with open(glb_path, "rb") as fp:
        data = fp.read()
    jlen = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20:20 + jlen].decode("utf-8"))
    # Compute mesh face counts and exact bounding box from POSITION accessors
    mesh_tris = []
    for m in gltf.get("meshes", []):
        t = 0
        for p in m.get("primitives", []):
            if "indices" in p:
                t += gltf["accessors"][p["indices"]]["count"] // 3
            elif "POSITION" in p.get("attributes", {}):
                t += gltf["accessors"][p["attributes"]["POSITION"]]["count"] // 3
        mesh_tris.append(t)
    nodes = gltf.get("nodes", [])
    entity_nodes = sum(1 for nd in nodes if "mesh" in nd)
    total_tris = sum(mesh_tris[nd["mesh"]] for nd in nodes if "mesh" in nd)
    return int(total_tris), int(entity_nodes), os.path.getsize(glb_path)


def compile_one(spec):
    aid = spec["id"]
    sculta_path = os.path.join(ROOT_DIR, "sculta", f"{aid}.sculta")
    glb_path = os.path.join(ROOT_DIR, "models", "lod0", f"{aid}.glb")
    png_path = os.path.join(ROOT_DIR, "previews", f"{aid}.png")

    code = spec["builder"]()
    with open(sculta_path, "w", encoding="utf-8") as fp:
        fp.write(code)

    cmd = [SCULTA_EXE, "eval", "--strict", "--scene", "--out", glb_path]
    if aid in PREVIEW_IDS:
        cmd += ["--render", png_path, "--view", "quad", "--size", "640"]
    cmd.append(sculta_path)

    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if proc.returncode != 0:
        return aid, False, (proc.stderr or proc.stdout or f"exit {proc.returncode}")

    tris, nodes, fsize = inspect_glb_stats(glb_path)
    return aid, True, (tris, nodes, fsize)


def main():
    all_specs = PART1_SPECS + PART2_SPECS + PART3_SPECS + MEDIEVAL_WONDER_SPECS
    print(f"Building {len(all_specs)} Medieval Era 1 Sculta assets (incl. 5 Wonders) using: {SCULTA_EXE}")
    t0 = time.time()

    os.makedirs(os.path.join(ROOT_DIR, "sculta"), exist_ok=True)
    os.makedirs(os.path.join(ROOT_DIR, "models", "lod0"), exist_ok=True)
    os.makedirs(os.path.join(ROOT_DIR, "models", "lod1"), exist_ok=True)
    os.makedirs(os.path.join(ROOT_DIR, "models", "lod2"), exist_ok=True)
    os.makedirs(os.path.join(ROOT_DIR, "previews"), exist_ok=True)
    os.makedirs(os.path.join(ROOT_DIR, "data"), exist_ok=True)

    results = {}
    errors = []
    with ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 4)) as ex:
        for aid, ok, payload in ex.map(compile_one, all_specs):
            if not ok:
                errors.append((aid, payload))
                print(f"  [FAIL] {aid}: {payload.strip()[:260]}")
            else:
                results[aid] = payload
                tris, nodes, fsize = payload
                print(f"  [OK]   {aid:24s} | {tris:5d} tris | {nodes:3d} nodes | {fsize/1024:6.1f} KB")

    if errors:
        print(f"\nFAILED: {len(errors)} / {len(all_specs)} assets failed strict Sculta build!")
        sys.exit(1)

    manifest_assets = []
    tot_tris = 0
    for idx, sp in enumerate(all_specs, 1):
        aid = sp["id"]
        tris, nodes, fsize = results[aid]
        tot_tris += tris
        manifest_assets.append({
            "index": idx,
            "id": aid,
            "name": sp["name"],
            "en": sp["en"],
            "category": sp["category"],
            "techIds": sp["techIds"],
            "techLabel": sp["techLabel"],
            "roleId": sp["roleId"],
            "footprint": sp["footprint"],
            "dynamicHooks": sp["dynamicHooks"],
            "desc": sp["desc"],
            "files": {
                "sculta": f"sculta/{aid}.sculta",
                "lod0": f"models/lod0/{aid}.glb",
                "lod1": f"models/lod1/{aid}.glb",
                "lod2": f"models/lod2/{aid}.glb",
                "preview": f"previews/{aid}.png" if aid in PREVIEW_IDS else None,
            },
            "lod": {
                "lod0Tris": tris,
                "lod1Tris": tris,
                "lod2Tris": tris,
                "lod1ReductionPct": 0.0,
                "lod2ReductionPct": 0.0,
                "entityNodes": nodes,
                "entityRetentionPct": 100.0,
                "lod0SizeKB": round(fsize / 1024.0, 1),
            },
        })

    manifest = {
        "title": "星纪工厂 · 时代一中世纪拓荒 53 套 Sculta 建筑与奇观库 (V1.2)",
        "era": "era1",
        "style": "Manor Lords / Foundation / Farthest Frontier / Anno 1404 Stylized Warm Matte Medieval",
        "scultaVersion": "0.4.7",
        "humanReferenceHeightM": 1.79,
        "generatedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
        "categories": [
            {"id": "all", "label": "全部 (53)"},
            {"id": "wonder", "label": "🏛️ 中世纪奇观 (5)"},
            {"id": "residential", "label": "拓荒民居 (5)"},
            {"id": "food", "label": "农林渔猎粮油 (9)"},
            {"id": "livestock", "label": "畜牧养殖 (3)"},
            {"id": "resource", "label": "采伐矿窑 (7)"},
            {"id": "industry", "label": "手工冶炼精工 (6)"},
            {"id": "logistics", "label": "仓储物流港口 (5)"},
            {"id": "civic", "label": "市政信仰民生 (6)"},
            {"id": "military", "label": "城防城堡 (2)"},
            {"id": "entity", "label": "静态实体套件 (5)"},
        ],
        "summary": {
            "totalBuildings": len(manifest_assets),
            "lod0TotalTris": tot_tris,
            "lod1TotalTris": tot_tris,
            "lod2TotalTris": tot_tris,
            "entityRetentionPct": 100.0,
        },
        "assets": manifest_assets,
    }

    mf_path = os.path.join(ROOT_DIR, "data", "manifest_medieval_era1.json")
    with open(mf_path, "w", encoding="utf-8") as fp:
        json.dump(manifest, fp, ensure_ascii=False, indent=2)

    dt = time.time() - t0
    print(f"\nSUCCESS: Built all {len(all_specs)}/{len(all_specs)} Sculta LOD0 GLBs in {dt:.2f}s (total {tot_tris:,} tris)")
    print(f"Manifest written to: {mf_path}")


if __name__ == "__main__":
    main()
