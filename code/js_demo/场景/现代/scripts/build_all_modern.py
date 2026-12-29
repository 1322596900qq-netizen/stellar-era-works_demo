# -*- coding: utf-8 -*-
"""
build_all_modern.py — Compile all 47 Modern Era 3 Sculta assets + 2 Era 2 Victorian Wargame Backfill units:
  - 16 High-Detail Era 3 Modern Industrial, Energy, CoI-Ported & Logistics Facilities
  - 10 Captain-of-Industry Modular Conveyor & Transparent Sight-Glass Fluid Pipe Modules
  - 5 Monumental Modern Wonders
  - 3 Modern High-Speed Rail (HSR) System Assets (CR400AF Fuxing, Ballastless Viaduct, Wave-Roof HSR Terminal)
  - 13 Modern Era 3 Land/Air/Naval Wargame Units & Defense Facilities
  (+ exports 2 Era 2 Victorian Wargame units into 场景\工业时代\models\lod0\ as well!)
Writes models/lod0/*.glb, studio quad PNG previews in previews/, and data/manifest_modern_new31.json.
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
SCENES_DIR = os.path.dirname(ROOT_DIR)
IND_ROOT_DIR = os.path.join(SCENES_DIR, "工业时代")
sys.path.insert(0, SCRIPT_DIR)

from mod_assets_industrial import INDUSTRIAL_NEW16_SPECS
from mod_assets_pipeline import PIPELINE_SPECS
from mod_assets_wonders import MODERN_WONDER_SPECS
from mod_assets_military_hsr import MODERN_HSR_MILITARY_SPECS, ERA2_WARGAME_BACKFILL_SPECS

SCULTA_EXE = shutil.which("sculta") or r"C:\Users\13225\sculta\sculta.exe"

PREVIEW_IDS = {
    "mod_container_terminal_hub", "mod_wind_turbine_array", "mod_telecom_5g_tower",
    "mod_coi_belt_warehouse", "mod_asphalt_batch_plant", "mod_freight_interchange",
    "pipe_belt_balancer", "pipe_belt_bulk_u",
    "mod_hsr_fuxing_trainset", "mod_hsr_viaduct_module", "mod_hsr_terminal_station",
    "mil_e3_mbt_tank", "mil_e3_sph_artillery", "mil_e3_ifv_apc", "mil_e3_sam_launcher",
    "mil_e3_stealth_fighter", "mil_e3_attack_heli", "mil_e3_transport_aircraft",
    "mil_e3_aegis_destroyer", "mil_e3_aircraft_carrier",
    "mil_e3_arsenal_plant", "mil_e3_military_airbase", "mil_e3_missile_radar_site",
    "mil_e2_field_artillery", "mil_e2_ironclad_battleship",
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


def compile_one(task):
    spec, target_root = task
    aid = spec["id"]
    sculta_path = os.path.join(target_root, "sculta", f"{aid}.sculta")
    glb_path = os.path.join(target_root, "models", "lod0", f"{aid}.glb")
    png_path = os.path.join(ROOT_DIR, "previews", f"{aid}.png")
    os.makedirs(os.path.dirname(sculta_path), exist_ok=True)
    os.makedirs(os.path.dirname(glb_path), exist_ok=True)
    os.makedirs(os.path.dirname(png_path), exist_ok=True)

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
    all_specs = INDUSTRIAL_NEW16_SPECS + PIPELINE_SPECS + MODERN_WONDER_SPECS + MODERN_HSR_MILITARY_SPECS
    tasks = [(sp, ROOT_DIR) for sp in all_specs]
    if os.path.isdir(IND_ROOT_DIR):
        tasks += [(sp, IND_ROOT_DIR) for sp in ERA2_WARGAME_BACKFILL_SPECS]

    print(f"Building {len(all_specs)} Modern Era 3 Sculta assets (+ {len(tasks)-len(all_specs)} Era 2 wargame backfills)...")
    t0 = time.time()

    results = {}
    errors = []
    with ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 4)) as ex:
        for aid, ok, payload in ex.map(compile_one, tasks):
            if not ok:
                errors.append((aid, payload))
                print(f"  [FAIL] {aid}: {payload.strip()[:280]}")
            else:
                results[aid] = payload
                tris, nodes, fsize = payload
                print(f"  [OK]   {aid:30s} | {tris:5d} tris | {nodes:3d} nodes | {fsize/1024:6.1f} KB")

    if errors:
        print(f"\nFAILED: {len(errors)} / {len(tasks)} Sculta assets failed!")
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
        "title": f"星纪工厂 · 时代三现代增量 {len(manifest_assets)} 套 Sculta 工业、高铁、军工兵推与奇观精模库 (V2.0)",
        "era": "era3",
        "scultaVersion": "0.4.7",
        "generatedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
        "categories": [
            {"id": "all", "label": f"全部新增 ({len(manifest_assets)})"},
            {"id": "mod_military", "label": "🪖 陆海空军工兵推 (13)"},
            {"id": "mod_hsr", "label": "🚄 现代高速铁路 (3)"},
            {"id": "mod_wonder", "label": "🏛️ 现代奇观 (5)"},
            {"id": "pipeline", "label": "➰ 传送带与管道 (10)"},
            {"id": "mod_coi", "label": "🏭 衔接式工业 (5)"},
            {"id": "mod_chem", "label": "⚗️ 石化与建材 (4)"},
            {"id": "mod_hitech", "label": "💾 锂电/5G/无人机 (3)"},
            {"id": "mod_energy", "label": "⚡ 燃机与风电 (2)"},
            {"id": "mod_logistics", "label": "⚓ 集装箱与立体货运 (2)"},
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

    mf_path = os.path.join(ROOT_DIR, "data", "manifest_modern_new31.json")
    with open(mf_path, "w", encoding="utf-8") as fp:
        json.dump(manifest, fp, ensure_ascii=False, indent=2)
    print(f"\nSUCCESS: Built all {len(all_specs)}/{len(all_specs)} Modern LOD0 GLBs (+2 Era2 Wargame GLBs) in {time.time()-t0:.2f}s ({tot_tris:,} tris)")


if __name__ == "__main__":
    main()
