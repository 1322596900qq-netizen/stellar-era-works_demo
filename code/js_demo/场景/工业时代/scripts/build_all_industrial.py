# -*- coding: utf-8 -*-
"""
build_all_industrial.py — Compile all 49 Era 2 Pure 19th-Century Industrial Sculta assets
to strict watertight LOD0 GLBs + studio quad PNG previews + data/manifest_industrial_era2.json.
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

from ind_assets_mining_energy import MINING_ENERGY_SPECS
from ind_assets_mfg_rail import MFG_RAIL_SPECS
from ind_assets_port_civic import PORT_CIVIC_SPECS
from ind_assets_wonders import INDUSTRIAL_WONDER_SPECS

SCULTA_EXE = shutil.which("sculta") or r"C:\Users\13225\sculta\sculta.exe"

PREVIEW_IDS = {
    "ind_coal_mine", "ind_coal_power_plant", "ind_bessemer_steel", "ind_cement_kiln",
    "ind_lightbulb_factory", "ind_textile_mill", "ind_machinery_works", "ind_glass_greenhouse",
    "ind_victorian_station", "ind_roundhouse", "ind_stone_viaduct", "ind_iron_truss_bridge",
    "ind_iron_port_wharf", "ind_gasometer_tanks", "ind_victorian_city_hall", "ent_steam_train_set",
    "won_crystal_palace", "won_iron_tower", "won_grand_clock_tower", "won_colossus_of_industry",
    "won_grand_victorian_terminus",
}


def inspect_glb_stats(glb_path):
    with open(glb_path, "rb") as fp:
        data = fp.read()
    jlen = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20:20 + jlen].decode("utf-8"))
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
    all_specs = MINING_ENERGY_SPECS + MFG_RAIL_SPECS + PORT_CIVIC_SPECS + INDUSTRIAL_WONDER_SPECS
    print(f"Building {len(all_specs)} Pure 19th-Century Industrial Era 2 Sculta assets using: {SCULTA_EXE}")
    t0 = time.time()

    for sub in ("sculta", "models/lod0", "models/lod1", "models/lod2", "previews", "data"):
        os.makedirs(os.path.join(ROOT_DIR, sub), exist_ok=True)

    results = {}
    errors = []
    with ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 4)) as ex:
        for aid, ok, payload in ex.map(compile_one, all_specs):
            if not ok:
                errors.append((aid, payload))
                print(f"  [FAIL] {aid}: {payload.strip()[:300]}")
            else:
                results[aid] = payload
                tris, nodes, fsize = payload
                print(f"  [OK]   {aid:30s} | {tris:5d} tris | {nodes:3d} nodes | {fsize/1024:6.1f} KB")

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
            "isWonder": sp["category"] == "wonder",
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
        "title": "星纪工厂 · 时代二：纯工业与维多利亚蒸汽时代 49 套 Sculta 建筑与奇观库 (V1.0)",
        "era": "era2",
        "style": "Anno 1800 / Victoria 3 / Transport Fever 2 (1850-1910) / Railway Empire 2 / Frostpunk",
        "scultaVersion": "0.4.7",
        "humanReferenceHeightM": 1.79,
        "generatedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
        "categories": [
            {"id": "all", "label": "全部 (49)"},
            {"id": "wonder", "label": "🏛️ 工业奇观 (5)"},
            {"id": "mining", "label": "采矿采石 (4)"},
            {"id": "energy", "label": "焦化蒸汽火电 (3)"},
            {"id": "metallurgy", "label": "炼钢铜冶建材 (4)"},
            {"id": "chemical", "label": "化工军工电灯 (4)"},
            {"id": "manufacturing", "label": "纺机温室农庄 (5)"},
            {"id": "rail", "label": "🚂 维多利亚铁路 (7)"},
            {"id": "port", "label": "⚓ 港口船坞储罐 (5)"},
            {"id": "civic", "label": "维多利亚市政民居 (8)"},
            {"id": "entity", "label": "静态车船街景 (4)"},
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

    mf_path = os.path.join(ROOT_DIR, "data", "manifest_industrial_era2.json")
    with open(mf_path, "w", encoding="utf-8") as fp:
        json.dump(manifest, fp, ensure_ascii=False, indent=2)

    dt = time.time() - t0
    print(f"\nSUCCESS: Built all {len(all_specs)}/49 Industrial Era 2 Sculta LOD0 GLBs in {dt:.2f}s (total {tot_tris:,} tris)")


if __name__ == "__main__":
    main()
