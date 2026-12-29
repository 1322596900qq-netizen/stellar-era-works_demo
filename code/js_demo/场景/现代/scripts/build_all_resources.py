# -*- coding: utf-8 -*-
"""
build_all_resources.py — Compile ALL 46 3-Era Resources & Products via Sculta 0.4.7
Outputs models/resources/lod0/*.glb, renders 12 studio quad QA PNGs, writes data/manifest_resources_3eras.json.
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

from res_assets_3eras import RESOURCES_3ERAS_SPECS

SCULTA_EXE = shutil.which("sculta") or r"C:\Users\13225\sculta\sculta.exe"

PREVIEW_IDS = {
    "res_e1_wood", "res_e1_weapons_armor",
    "res_e2_steel_coil", "res_e2_steam_motor",
    "res_e3_ibc_tote", "res_e3_tnt_crate", "res_e3_medicine_box", "res_e3_silicon_wafer",
    "res_e3_pcb_board", "res_e3_microchip", "res_e3_precision_cnc", "res_e3_container_20ft",
    "res_e3_v8_diesel_engine", "res_e3_hydraulic_excavator", "res_e3_mining_dump_truck",
    "res_e3_heavy_tbm", "res_e3_passenger_airliner", "res_e3_omnic_robot", "res_e3_gps_satellite",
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
    glb_path = os.path.join(ROOT_DIR, "models", "resources", "lod0", f"{aid}.glb")
    png_path = os.path.join(ROOT_DIR, "previews", f"{aid}.png")

    code = spec["builder"]()
    with open(sculta_path, "w", encoding="utf-8") as fp:
        fp.write(code)

    cmd = [SCULTA_EXE, "eval", "--strict", "--scene", "--out", glb_path]
    if aid in PREVIEW_IDS:
        cmd += ["--render", png_path, "--view", "quad", "--size", "512"]
    cmd.append(sculta_path)

    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if proc.returncode != 0:
        return aid, False, (proc.stderr or proc.stdout or f"exit {proc.returncode}")

    tris, nodes, fsize = inspect_glb_stats(glb_path)
    return aid, True, (tris, nodes, fsize)


def main():
    print(f"Building all {len(RESOURCES_3ERAS_SPECS)} 3-Era Resources & Products via Sculta 0.4.7...")
    t0 = time.time()
    results = {}
    errors = []
    with ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 4)) as ex:
        for aid, ok, payload in ex.map(compile_one, RESOURCES_3ERAS_SPECS):
            if not ok:
                errors.append((aid, payload))
                print(f"  [FAIL] {aid}: {payload.strip()[:260]}")
            else:
                results[aid] = payload
                tris, nodes, fsize = payload
                print(f"  [OK]   {aid:26s} | {tris:4d} tris | {nodes:3d} nodes | {fsize/1024:5.1f} KB")

    if errors:
        print(f"\nFAILED: {len(errors)} resources failed!")
        sys.exit(1)

    assets = []
    tot_tris = 0
    for idx, sp in enumerate(RESOURCES_3ERAS_SPECS, 1):
        aid = sp["id"]
        tris, nodes, fsize = results[aid]
        tot_tris += tris
        assets.append({
            "index": idx,
            "id": aid,
            "era": sp["era"],
            "category": sp["era"],
            "name": sp["name"],
            "en": sp["en"],
            "desc": sp["desc"],
            "files": {
                "sculta": f"sculta/{aid}.sculta",
                "lod0": f"models/resources/lod0/{aid}.glb",
                "lod1": f"models/resources/lod1/{aid}.glb",
                "lod2": f"models/resources/lod2/{aid}.glb",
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

    e1_cnt = sum(1 for a in assets if a["era"] == "era1")
    e2_cnt = sum(1 for a in assets if a["era"] == "era2")
    e3_cnt = sum(1 for a in assets if a["era"] == "era3")
    manifest = {
        "title": f"星纪工厂 · 全三代（中世纪/工业/现代）{len(assets)} 种原料、重工装备与产物精细模型库 (V2.0 照片级重做版)",
        "scultaVersion": "0.4.7",
        "generatedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
        "categories": [
            {"id": "all",  "label": f"全部物资 ({len(assets)})"},
            {"id": "era1", "label": f"🏰 中世纪物资 ({e1_cnt})"},
            {"id": "era2", "label": f"🏭 工业时代物资 ({e2_cnt})"},
            {"id": "era3", "label": f"🏙️ 现代高精产物 ({e3_cnt})"},
        ],
        "summary": {
            "totalBuildings": len(assets),
            "lod0TotalTris": tot_tris,
            "lod1TotalTris": tot_tris,
            "lod2TotalTris": tot_tris,
            "entityRetentionPct": 100.0,
        },
        "assets": assets,
    }
    mf_path = os.path.join(ROOT_DIR, "data", "manifest_resources_3eras.json")
    with open(mf_path, "w", encoding="utf-8") as fp:
        json.dump(manifest, fp, ensure_ascii=False, indent=2)
    print(f"\nSUCCESS: Built all {len(assets)}/{len(assets)} 3-Era Resource GLBs in {time.time()-t0:.2f}s ({tot_tris:,} tris)")


if __name__ == "__main__":
    main()
