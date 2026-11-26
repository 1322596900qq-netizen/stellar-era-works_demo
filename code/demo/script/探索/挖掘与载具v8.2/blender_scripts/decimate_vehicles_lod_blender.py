"""
Blender 3.6+ / 4.x Python Script:
Hard-Surface & Rigid-Body Vehicle Auto-Decimation / Multi-LOD FBX Pipeline
(Specifically engineered for mechanical vehicles — DO NOT use organic character decimation!)

Generates Unity LODGroup-ready FBX tiers from each vehicle's .blend (or _LOD0.fbx):
  - LOD0 (< 80m)   : Full detail + complete rigid-body joint hierarchy & exact pivots
  - LOD1 (80~250m) : Strips small `lod_detail == "decor"` parts (handrails, mirrors, beacons,
                     ladders, ribs, rollers), runs Planar + gentle angle-limited hard-surface
                     decimation, PRESERVES primary mechanical joint pivots!
  - LOD2 (> 250m)  : Planet zoom-out ultra-light static hull! Strips all decor, joins all
                     remaining parts into ONE single static mesh (~100-220 tris), zero joints,
                     ready for Unity GPU Instancing!

Usage (headless CLI):
  blender --background --python decimate_vehicles_lod_blender.py -- --in ./vehicles_fbx_out --out ./vehicles_lod_out
"""

import os
import sys
import math
import bpy


def parse_args():
    in_dir = os.path.join(os.getcwd(), "vehicles_fbx_out")
    out_dir = os.path.join(os.getcwd(), "vehicles_lod_out")
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1:]
        if "--in" in args:
            i = args.index("--in")
            if i + 1 < len(args):
                in_dir = args[i + 1]
        if "--out" in args:
            i = args.index("--out")
            if i + 1 < len(args):
                out_dir = args[i + 1]
    os.makedirs(out_dir, exist_ok=True)
    return in_dir, out_dir


def count_tris(objects):
    total = 0
    deps = bpy.context.evaluated_depsgraph_get()
    for obj in objects:
        if obj.type != "MESH":
            continue
        eval_obj = obj.evaluated_get(deps)
        mesh = eval_obj.to_mesh()
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
        eval_obj.to_mesh_clear()
    return total


def is_decor_part(obj):
    if obj.get("lod_detail") == "decor":
        return True
    # Fallback name heuristic for imported FBX files where custom props may be absent
    low = obj.name.lower()
    decor_keywords = ("rail", "ladder", "mirror", "beacon", "lamp", "light", "rib",
                      "roller", "vent", "exhaust", "fuel", "grille", "badge", "rim", "hub", "cyl", "rod")
    return any(k in low for k in decor_keywords)


def apply_hard_surface_decimate(mesh_obj, planar_deg=6.0, collapse_ratio=0.72):
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj

    # 1) Planar decimate dissolves coplanar/near-coplanar faces without distorting flat steel plates
    mod_p = mesh_obj.modifiers.new(name="LOD_Planar", type="DECIMATE")
    mod_p.decimate_type = "DISSOLVE"
    mod_p.angle_limit = math.radians(planar_deg)
    bpy.ops.object.modifier_apply(modifier=mod_p.name)

    # 2) Gentle Collapse only on higher-poly parts (like cylinders/tires), preserving silhouette
    if len(mesh_obj.data.polygons) > 24 and collapse_ratio < 0.99:
        mod_c = mesh_obj.modifiers.new(name="LOD_Collapse", type="DECIMATE")
        mod_c.decimate_type = "COLLAPSE"
        mod_c.ratio = collapse_ratio
        bpy.ops.object.modifier_apply(modifier=mod_c.name)


def export_selected_fbx(filepath):
    bpy.ops.export_scene.fbx(
        filepath=filepath,
        use_selection=True,
        object_types={"EMPTY", "MESH"},
        use_mesh_modifiers=True,
        apply_unit_scale=True,
        apply_scale_options="FBX_SCALE_ALL",
        axis_forward="-Z",
        axis_up="Y",
        bake_anim=False,
        path_mode="AUTO",
    )


def process_vehicle_blend(blend_path, out_dir):
    base_name = os.path.splitext(os.path.basename(blend_path))[0]
    report = {"name": base_name}

    # --- LOD0: Copy/Export clean full-detail rigid-body hierarchy ---
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    all_objs = list(bpy.context.scene.objects)
    report["LOD0_tris"] = count_tris(all_objs)
    bpy.ops.object.select_all(action="SELECT")
    export_selected_fbx(os.path.join(out_dir, f"{base_name}_LOD0.fbx"))

    # --- LOD1: Strip decor parts + hard-surface decimate, KEEP primary joint pivots ---
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    for obj in list(bpy.context.scene.objects):
        if obj.name.endswith("_LOD0"):
            obj.name = obj.name.replace("_LOD0", "_LOD1")
        if obj.type == "MESH" and is_decor_part(obj):
            bpy.data.objects.remove(obj, do_unlink=True)
    for obj in list(bpy.context.scene.objects):
        if obj.type == "MESH":
            apply_hard_surface_decimate(obj, planar_deg=8.0, collapse_ratio=0.65)
    report["LOD1_tris"] = count_tris(list(bpy.context.scene.objects))
    bpy.ops.object.select_all(action="SELECT")
    export_selected_fbx(os.path.join(out_dir, f"{base_name}_LOD1.fbx"))

    # --- LOD2: Planet Zoom-Out Static Hull (Single Merged Mesh, Zero Joints, GPU-Instancing Ready!) ---
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    meshes = []
    for obj in list(bpy.context.scene.objects):
        if obj.type == "MESH":
            if is_decor_part(obj) or "soil" in obj.name.lower():
                bpy.data.objects.remove(obj, do_unlink=True)
            else:
                meshes.append(obj)

    # Unparent meshes while preserving world transform, then join into ONE static hull
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        mat_world = m.matrix_world.copy()
        m.parent = None
        m.matrix_world = mat_world
        m.select_set(True)
    # Remove all empty joint pivots for LOD2
    for obj in list(bpy.context.scene.objects):
        if obj.type == "EMPTY":
            bpy.data.objects.remove(obj, do_unlink=True)

    if meshes:
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
        merged = bpy.context.active_object
        merged.name = f"{base_name}_LOD2"
        # Aggressive planar + collapse to hit ~100-220 tris while keeping crisp blocky vehicle silhouette
        apply_hard_surface_decimate(merged, planar_deg=15.0, collapse_ratio=0.38)
        report["LOD2_tris"] = count_tris([merged])
        bpy.ops.object.select_all(action="DESELECT")
        merged.select_set(True)
        export_selected_fbx(os.path.join(out_dir, f"{base_name}_LOD2.fbx"))

    print(
        f"[LOD REPORT] {report['name']}: "
        f"LOD0={report['LOD0_tris']} tris -> "
        f"LOD1={report['LOD1_tris']} tris -> "
        f"LOD2={report.get('LOD2_tris', 0)} tris"
    )
    return report


def main():
    in_dir, out_dir = parse_args()
    blends = sorted([f for f in os.listdir(in_dir) if f.endswith(".blend")])
    if not blends:
        print(f"[WARN] No .blend files found in {in_dir}. Run generate_mining_vehicles_blender.py first.")
        return
    summary_lines = ["# Vehicle Multi-LOD Decimation Report\n"]
    for fn in blends:
        r = process_vehicle_blend(os.path.join(in_dir, fn), out_dir)
        summary_lines.append(
            f"- {r['name']}: LOD0={r['LOD0_tris']} tris | LOD1={r['LOD1_tris']} tris | LOD2={r.get('LOD2_tris', 0)} tris\n"
        )
    with open(os.path.join(out_dir, "lod_decimation_report.txt"), "w", encoding="utf-8") as f:
        f.writelines(summary_lines)
    print("[DONE] All vehicle LOD0/LOD1/LOD2 FBX files exported to:", out_dir)


if __name__ == "__main__":
    main()
