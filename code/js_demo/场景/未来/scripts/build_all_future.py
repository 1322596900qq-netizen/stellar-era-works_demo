# -*- coding: utf-8 -*-
"""
build_all_future.py — Compile all 50 Era 4 Hard-Sci-Fi Sculta 0.4.7 assets:
  - 8 Sci-Fi City, Biosphere & Terraforming Buildings
  - 10 Post-Scarcity Fusion, Collider & Dyson Space Industrial Facilities
  - 6 Contactless Superconducting Maglev Rails & Transparent Magnetic-Confinement Plasma Conduits
  - 5 Ultimate Era 4 Megastructure Wonders
  - 7 Era 4 Surface & Interstellar Wargame Units (incl. Hover Railgun Tank, Neutron Droplet, Frigate, Twin-Ring Warp Ship)
  - 14 High-Detail Era 4 Sci-Fi Quantum, Antimatter, Dyson & Terraforming Products
Writes models/lod0/*.glb, renders 22 studio quad PNG previews in previews/, and writes data/manifest_future_50.json.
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

from fut_assets_city_industry import FUTURE_CITY_INDUSTRY_SPECS
from fut_assets_wonders_fleet import FUTURE_WONDERS_FLEET_SPECS
from fut_assets_products import FUTURE_PRODUCT_SPECS

SCULTA_EXE = shutil.which("sculta") or r"C:\Users\13225\sculta\sculta.exe"

PREVIEW_IDS = {
    "fut_arcology_lifetree", "fut_holo_quantum_nexus", "fut_maglev_transit_hub", "fut_exo_geodesic_dome",
    "fut_tokamak_fusion_plant", "fut_giant_hadron_ring", "fut_em_rail_ejector", "fut_vertical_launch_silo",
    "fut_interstellar_logistics_tower", "fut_pipe_manifold_rack",
    "won_e4_space_elevator", "won_e4_dyson_hub", "won_e4_laplace_nexus",
    "won_e4_equatorial_eden_ring", "won_e4_l1_magnetic_shield",
    "mil_e4_hover_railgun_tank", "mil_e4_orbital_defense_tower", "mil_e4_hypersonic_fighter",
    "mil_e4_armed_dropship", "mil_e4_neutron_sheath_shuttle", "mil_e4_interstellar_frigate",
    "mil_e4_alcubierre_warp_ship",
    "res_e4_antimatter_bottle", "res_e4_quantum_chip", "res_e4_supercond_coil", "res_e4_dyson_frame_node",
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
    all_specs = FUTURE_CITY_INDUSTRY_SPECS + FUTURE_WONDERS_FLEET_SPECS + FUTURE_PRODUCT_SPECS
    print(f"Building all {len(all_specs)} Era 4 Hard-Sci-Fi Sculta 0.4.7 assets...")
    t0 = time.time()

    results = {}
    errors = []
    with ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 4)) as ex:
        for aid, ok, payload in ex.map(compile_one, all_specs):
            if not ok:
                errors.append((aid, payload))
                print(f"  [FAIL] {aid}: {payload.strip()[:280]}")
            else:
                results[aid] = payload
                tris, nodes, fsize = payload
                print(f"  [OK]   {aid:34s} | {tris:5d} tris | {nodes:3d} nodes | {fsize/1024:6.1f} KB")

    if errors:
        print(f"\nFAILED: {len(errors)} / {len(all_specs)} Era 4 assets failed!")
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
            "era": "era4",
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
        "title": "星纪工厂 · 第四时代（未来硬科幻）50 套建筑、奇观、星际舰队与量子产物精模库 (V1.0)",
        "era": "era4",
        "scultaVersion": "0.4.7",
        "generatedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
        "categories": [
            {"id": "all",          "label": "全部科幻资产 (50)"},
            {"id": "fut_wonder",   "label": "🌌 终极巨构奇观 (5)"},
            {"id": "fut_city",     "label": "🏙️ 生态城与穹顶 (8)"},
            {"id": "fut_industry", "label": "⚛️ 聚变与戴森工业 (10)"},
            {"id": "fut_pipeline", "label": "➰ 磁浮与等离子管 (6)"},
            {"id": "fut_military", "label": "🚀 星际兵推舰队 (7)"},
            {"id": "fut_product",  "label": "💎 第四代科幻产物 (14)"},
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

    mf_path = os.path.join(ROOT_DIR, "data", "manifest_future_50.json")
    with open(mf_path, "w", encoding="utf-8") as fp:
        json.dump(manifest, fp, ensure_ascii=False, indent=2)
    print(f"\nSUCCESS: Built all {len(all_specs)}/{len(all_specs)} Era 4 Future LOD0 GLBs in {time.time()-t0:.2f}s ({tot_tris:,} tris)")


if __name__ == "__main__":
    main()
