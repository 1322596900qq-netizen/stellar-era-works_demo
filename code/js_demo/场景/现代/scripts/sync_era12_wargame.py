# -*- coding: utf-8 -*-
"""
Syncs reworked 3-Era high-detail resources + Era 1/2 Wargame backfills from `场景/现代`
into `场景/中世纪` (69 assets) and `场景/工业时代` (65 assets), updating manifests cleanly.
"""
import json
import os
import shutil

SCENES = r"D:\gitcode\stellar-era-works_demo\code\js_demo\场景"
MOD_DIR = os.path.join(SCENES, "现代")
ERA1_DIR = os.path.join(SCENES, "中世纪")
ERA2_DIR = os.path.join(SCENES, "工业时代")


def sync_era1():
    m_res = json.load(open(os.path.join(MOD_DIR, "data", "manifest_resources_3eras.json"), encoding="utf-8"))
    e1_items = [a for a in m_res["assets"] if a["era"] == "era1"]

    # Copy all 16 Era 1 LOD0/1/2 resource GLBs
    for tier in ("lod0", "lod1", "lod2"):
        dst_dir = os.path.join(ERA1_DIR, "models", "resources", tier)
        os.makedirs(dst_dir, exist_ok=True)
        for item in e1_items:
            aid = item["id"]
            src = os.path.join(MOD_DIR, "models", "resources", tier, f"{aid}.glb")
            shutil.copy2(src, os.path.join(dst_dir, f"{aid}.glb"))

    mf_path = os.path.join(ERA1_DIR, "data", "manifest_medieval_era1.json")
    mf = json.load(open(mf_path, encoding="utf-8"))

    # Keep the 53 non-resource assets (48 buildings + 5 wonders), replace/refresh all Era 1 res_item entries
    base_assets = [a for a in mf["assets"] if a.get("category") != "res_item"]
    for idx_off, item in enumerate(e1_items, start=len(base_assets) + 1):
        aid = item["id"]
        base_assets.append({
            "index": idx_off,
            "id": aid,
            "name": item["name"],
            "en": item["en"],
            "category": "res_item",
            "techIds": ["era1_resource"],
            "techLabel": f"时代一精模原料/产物 · {item.get('sourceLabel', 'LOD0-2')}",
            "roleId": "r07_blacksmith" if "weapon" in aid or "iron" in aid else "r03_carpenter",
            "footprint": item.get("footprint", [1.8, 1.8]),
            "dynamicHooks": ["resource_lod_item"],
            "desc": item["desc"],
            "files": {
                "lod0": f"models/resources/lod0/{aid}.glb",
                "lod1": f"models/resources/lod1/{aid}.glb",
                "lod2": f"models/resources/lod2/{aid}.glb",
            },
            "lod": item["lod"],
        })

    mf["assets"] = base_assets
    t0 = sum(a["lod"]["lod0Tris"] for a in base_assets)
    t1 = sum(a["lod"]["lod1Tris"] for a in base_assets)
    t2 = sum(a["lod"]["lod2Tris"] for a in base_assets)

    for cat in mf["categories"]:
        if cat["id"] == "all":
            cat["label"] = f"全部 ({len(base_assets)})"
        elif cat["id"] == "res_item":
            cat["label"] = f"📦 中世纪原料产物 ({len(e1_items)})"

    mf["summary"]["totalBuildings"] = len(base_assets)
    mf["summary"]["lod0TotalTris"] = t0
    mf["summary"]["lod1TotalTris"] = t1
    mf["summary"]["lod2TotalTris"] = t2
    mf["summary"]["lod1ReductionPct"] = round((1.0 - t1 / max(1, t0)) * 100.0, 1)
    mf["summary"]["lod2ReductionPct"] = round((1.0 - t2 / max(1, t0)) * 100.0, 1)

    with open(mf_path, "w", encoding="utf-8") as f:
        json.dump(mf, f, ensure_ascii=False, indent=2)
    print(f"[SYNC ERA1] {len(base_assets)} assets | LOD0={t0} -> LOD1={t1} -> LOD2={t2}")


def sync_era2():
    m_res = json.load(open(os.path.join(MOD_DIR, "data", "manifest_resources_3eras.json"), encoding="utf-8"))
    m_new = json.load(open(os.path.join(MOD_DIR, "data", "manifest_modern_new31.json"), encoding="utf-8"))

    e2_items = [a for a in m_res["assets"] if a["era"] == "era2"]
    e2_mil = [a for a in m_new["assets"] if a["id"] in ("mil_e2_field_artillery", "mil_e2_ironclad_battleship")]

    # Copy all 14 Era 2 LOD0/1/2 resource GLBs
    for tier in ("lod0", "lod1", "lod2"):
        dst_res = os.path.join(ERA2_DIR, "models", "resources", tier)
        os.makedirs(dst_res, exist_ok=True)
        for item in e2_items:
            aid = item["id"]
            shutil.copy2(
                os.path.join(MOD_DIR, "models", "resources", tier, f"{aid}.glb"),
                os.path.join(dst_res, f"{aid}.glb"),
            )
        # Copy the 2 Era 2 Victorian wargame GLBs into models/lod{0,1,2}/
        dst_mod = os.path.join(ERA2_DIR, "models", tier)
        os.makedirs(dst_mod, exist_ok=True)
        for unit in e2_mil:
            uid = unit["id"]
            shutil.copy2(
                os.path.join(MOD_DIR, "models", tier, f"{uid}.glb"),
                os.path.join(dst_mod, f"{uid}.glb"),
            )

    # Also copy their .sculta files for full reproducibility
    os.makedirs(os.path.join(ERA2_DIR, "sculta"), exist_ok=True)
    for unit in e2_mil:
        uid = unit["id"]
        src_sc = os.path.join(MOD_DIR, "sculta", f"{uid}.sculta")
        if os.path.exists(src_sc):
            shutil.copy2(src_sc, os.path.join(ERA2_DIR, "sculta", f"{uid}.sculta"))

    mf_path = os.path.join(ERA2_DIR, "data", "manifest_industrial_era2.json")
    mf = json.load(open(mf_path, encoding="utf-8"))

    base_assets = [
        a for a in mf["assets"]
        if a.get("category") != "res_item" and a["id"] not in ("mil_e2_field_artillery", "mil_e2_ironclad_battleship")
    ]

    # Append the 2 Victorian wargame military units
    for unit in e2_mil:
        uid = unit["id"]
        base_assets.append({
            "index": len(base_assets) + 1,
            "id": uid,
            "name": unit["name"],
            "en": unit["en"],
            "category": "military",
            "isWonder": False,
            "techIds": unit.get("techIds", ["e2_steel", "e2_gunpowder"]),
            "techLabel": unit.get("techLabel", "维多利亚陆海兵推装备"),
            "roleId": "r16_steelworker",
            "footprint": unit.get("footprint", [8.0, 5.0]),
            "dynamicHooks": unit.get("dynamicHooks", []),
            "desc": unit["desc"],
            "files": {
                "sculta": f"sculta/{uid}.sculta",
                "lod0": f"models/lod0/{uid}.glb",
                "lod1": f"models/lod1/{uid}.glb",
                "lod2": f"models/lod2/{uid}.glb",
                "preview": None,
            },
            "lod": unit["lod"],
        })

    # Append all 14 refreshed Era 2 resources
    for item in e2_items:
        aid = item["id"]
        base_assets.append({
            "index": len(base_assets) + 1,
            "id": aid,
            "name": item["name"],
            "en": item["en"],
            "category": "res_item",
            "isWonder": False,
            "techIds": ["era2_resource"],
            "techLabel": f"时代二精模工业物资 · {item.get('sourceLabel', 'LOD0-2')}",
            "roleId": "r18_machinist",
            "footprint": item.get("footprint", [1.8, 1.8]),
            "dynamicHooks": ["resource_lod_item"],
            "desc": item["desc"],
            "files": {
                "lod0": f"models/resources/lod0/{aid}.glb",
                "lod1": f"models/resources/lod1/{aid}.glb",
                "lod2": f"models/resources/lod2/{aid}.glb",
            },
            "lod": item["lod"],
        })

    mf["assets"] = base_assets
    t0 = sum(a["lod"]["lod0Tris"] for a in base_assets)
    t1 = sum(a["lod"]["lod1Tris"] for a in base_assets)
    t2 = sum(a["lod"]["lod2Tris"] for a in base_assets)

    has_mil_cat = False
    for cat in mf["categories"]:
        if cat["id"] == "all":
            cat["label"] = f"全部 ({len(base_assets)})"
        elif cat["id"] == "res_item":
            cat["label"] = f"📦 工业原料产物 ({len(e2_items)})"
        elif cat["id"] == "military":
            cat["label"] = f"⚔️ 维多利亚兵推军工 ({len(e2_mil)})"
            has_mil_cat = True
    if not has_mil_cat:
        mf["categories"].insert(2, {
            "id": "military",
            "label": f"⚔️ 维多利亚兵推军工 ({len(e2_mil)})",
        })

    mf["summary"]["totalBuildings"] = len(base_assets)
    mf["summary"]["lod0TotalTris"] = t0
    mf["summary"]["lod1TotalTris"] = t1
    mf["summary"]["lod2TotalTris"] = t2
    mf["summary"]["lod1ReductionPct"] = round((1.0 - t1 / max(1, t0)) * 100.0, 1)
    mf["summary"]["lod2ReductionPct"] = round((1.0 - t2 / max(1, t0)) * 100.0, 1)

    with open(mf_path, "w", encoding="utf-8") as f:
        json.dump(mf, f, ensure_ascii=False, indent=2)
    print(f"[SYNC ERA2] {len(base_assets)} assets | LOD0={t0} -> LOD1={t1} -> LOD2={t2}")


if __name__ == "__main__":
    sync_era1()
    sync_era2()
