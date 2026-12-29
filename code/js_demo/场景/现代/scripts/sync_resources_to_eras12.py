# -*- coding: utf-8 -*-
"""
sync_resources_to_eras12.py — Sync Era 1 (15 Medieval Resources) into 场景/中世纪
and Era 2 (14 Industrial Resources) into 场景/工业时代 (models + manifests, idempotent).
"""
import os
import json
import shutil

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
MODERN_ROOT = os.path.dirname(SCRIPT_DIR)
SCENES_ROOT = os.path.dirname(MODERN_ROOT)
MED_ROOT = os.path.join(SCENES_ROOT, "中世纪")
IND_ROOT = os.path.join(SCENES_ROOT, "工业时代")

RES_MANIFEST_PATH = os.path.join(MODERN_ROOT, "data", "manifest_resources_3eras.json")


def sync_era(era_key, target_root, manifest_rel, cat_label, tech_prefix, default_role):
    res_manifest = json.load(open(RES_MANIFEST_PATH, "r", encoding="utf-8"))
    era_items = [a for a in res_manifest["assets"] if a["era"] == era_key]

    # 1. Copy all LOD0-LOD2 GLBs into target_root/models/resources/lod0..2/
    for tier in ("lod0", "lod1", "lod2"):
        dst_dir = os.path.join(target_root, "models", "resources", tier)
        os.makedirs(dst_dir, exist_ok=True)
        for item in era_items:
            src_rel = item["files"][tier]
            src_abs = os.path.join(MODERN_ROOT, src_rel.replace("/", os.sep))
            dst_abs = os.path.join(dst_dir, os.path.basename(src_abs))
            shutil.copy2(src_abs, dst_abs)

    # 2. Update target manifest idempotently (strip previous res_item entries then append cleanly)
    m_path = os.path.join(target_root, manifest_rel)
    manifest = json.load(open(m_path, "r", encoding="utf-8"))

    base_assets = [a for a in manifest["assets"] if a.get("category") != "res_item"]
    next_idx = len(base_assets) + 1
    synced_entries = []
    for item in era_items:
        synced_entries.append({
            "index": next_idx,
            "id": item["id"],
            "name": item["name"],
            "en": item["en"],
            "category": "res_item",
            "techIds": [f"{era_key}_resource"],
            "techLabel": tech_prefix,
            "roleId": default_role,
            "footprint": [1.8, 1.8],
            "dynamicHooks": ["resource_lod_item"],
            "desc": item["desc"],
            "files": {
                "lod0": item["files"]["lod0"],
                "lod1": item["files"]["lod1"],
                "lod2": item["files"]["lod2"],
            },
            "lod": item["lod"],
        })
        next_idx += 1

    all_assets = base_assets + synced_entries
    manifest["assets"] = all_assets

    # Update categories list
    cats = [c for c in manifest["categories"] if c["id"] != "res_item"]
    for c in cats:
        if c["id"] == "all":
            c["label"] = f"全部 ({len(all_assets)})"
    cats.insert(2, {"id": "res_item", "label": f"{cat_label} ({len(synced_entries)})"})
    manifest["categories"] = cats

    # Recompute exact summary
    t0 = sum(a["lod"]["lod0Tris"] for a in all_assets)
    t1 = sum(a["lod"]["lod1Tris"] for a in all_assets)
    t2 = sum(a["lod"]["lod2Tris"] for a in all_assets)
    manifest["summary"]["totalBuildings"] = len(all_assets)
    manifest["summary"]["lod0TotalTris"] = t0
    manifest["summary"]["lod1TotalTris"] = t1
    manifest["summary"]["lod2TotalTris"] = t2
    manifest["summary"]["lod1ReductionPct"] = round((1 - t1 / max(1, t0)) * 100, 1)
    manifest["summary"]["lod2ReductionPct"] = round((1 - t2 / max(1, t0)) * 100, 1)

    with open(m_path, "w", encoding="utf-8") as fp:
        json.dump(manifest, fp, ensure_ascii=False, indent=2)

    print(f"Synced {len(synced_entries)} {era_key} resources ({len(synced_entries)*3} GLBs) -> {m_path} (total {len(all_assets)} assets)")


if __name__ == "__main__":
    sync_era("era1", MED_ROOT, os.path.join("data", "manifest_medieval_era1.json"),
             "📦 中世纪原料产物", "时代一原料/产物 · LOD0-2", "r03_carpenter")
    sync_era("era2", IND_ROOT, os.path.join("data", "manifest_industrial_era2.json"),
             "📦 工业原料产物", "时代二工业物资 · LOD0-2", "r18_machinist")
