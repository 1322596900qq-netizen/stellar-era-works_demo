"""
Blender 3.6+ / 4.x Python Script:
Generate 3 High-Detail Rigid-Body Mining Vehicles (Zero Skeletal Skinning!)
  1. Excavator_Heavy   (6.6m x 3.2m x 3.4m, 4.0 m3 bucket)
  2. Truck_PickupDump  (4.8m x 2.1m x 2.2m, 8.0 m3 bed, 2 scoops)
  3. Truck_Mega797F    (11.5m x 6.4m x 5.8m, 48.0 m3 bed, 12 scoops)

Usage (headless CLI):
  blender --background --python generate_mining_vehicles_blender.py -- --out ./output_fbx

Notes for Unity Import:
  - Coordinate convention: Blender (+Y forward, +Z up) -> exported FBX with
    axis_forward='-Z', axis_up='Y' so Unity gets clean +Z forward, +Y up!
  - Rigid-body pivots (Empty parents) are placed at exact mechanical hinge axes:
      Excavator: Turret_Pivot (Z-spin), Boom_Pivot (X-pitch), Stick_Pivot (X-pitch), Bucket_Pivot (X-curl)
      Pickup:    Bed_Pivot (rear hinge), Tailgate_Pivot (top rear hinge), Wheel_FL/FR/RL/RR
      Mega797F:  Bed_Pivot (rear hinge incl. forward canopy), Wheel_FL/FR/RL_Inner/RL_Outer/RR_Inner/RR_Outer
  - Small decorative parts carry custom property `lod_detail = "decor"` so
    `decimate_vehicles_lod_blender.py` strips them cleanly for LOD1/LOD2.
"""

import os
import sys
import math
import bpy
from mathutils import Vector, Euler


def parse_out_dir():
    out_dir = os.path.join(os.getcwd(), "vehicles_fbx_out")
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1:]
        if "--out" in args:
            idx = args.index("--out")
            if idx + 1 < len(args):
                out_dir = args[idx + 1]
    os.makedirs(out_dir, exist_ok=True)
    return out_dir


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, roughness=0.45, metallic=0.2, emission=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (rgba[0], rgba[1], rgba[2], 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if len(rgba) == 4 and rgba[3] < 0.99:
            bsdf.inputs["Alpha"].default_value = rgba[3]
            mat.blend_method = "BLEND"
        if emission > 0.0:
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = (rgba[0], rgba[1], rgba[2], 1.0)
                bsdf.inputs["Emission Strength"].default_value = emission
            elif "Emission" in bsdf.inputs:
                bsdf.inputs["Emission"].default_value = (rgba[0], rgba[1], rgba[2], 1.0)
    return mat


def build_materials():
    return {
        "cat_yellow":  make_mat("Mat_CatYellow",  (0.96, 0.65, 0.08), roughness=0.38, metallic=0.20),
        "cat_dark":    make_mat("Mat_CatDarkYel", (0.85, 0.54, 0.04), roughness=0.48, metallic=0.18),
        "pickup_blue": make_mat("Mat_PickupBlue", (0.15, 0.39, 0.92), roughness=0.35, metallic=0.28),
        "pickup_trim": make_mat("Mat_PickupTrim", (0.12, 0.23, 0.54), roughness=0.45, metallic=0.25),
        "bed_steel":   make_mat("Mat_BedSteel",   (0.28, 0.33, 0.41), roughness=0.55, metallic=0.35),
        "steel_dark":  make_mat("Mat_SteelDark",  (0.12, 0.14, 0.17), roughness=0.55, metallic=0.48),
        "steel_mid":   make_mat("Mat_SteelMid",   (0.32, 0.36, 0.42), roughness=0.48, metallic=0.58),
        "steel_track": make_mat("Mat_SteelTrack", (0.36, 0.33, 0.27), roughness=0.78, metallic=0.35),
        "chrome":      make_mat("Mat_Chrome",     (0.89, 0.91, 0.94), roughness=0.15, metallic=0.92),
        "glass":       make_mat("Mat_CabGlass",   (0.60, 0.84, 0.88, 0.72), roughness=0.10, metallic=0.25),
        "tire":        make_mat("Mat_RubberTire", (0.08, 0.09, 0.11), roughness=0.92, metallic=0.05),
        "headlight":   make_mat("Mat_Headlight",  (1.00, 0.94, 0.55), roughness=0.20, metallic=0.10, emission=1.2),
        "taillight":   make_mat("Mat_Taillight",  (0.94, 0.25, 0.25), roughness=0.25, metallic=0.10, emission=1.0),
        "beacon":      make_mat("Mat_Beacon",     (0.98, 0.45, 0.09), roughness=0.20, metallic=0.10, emission=1.4),
        "soil":        make_mat("Mat_SoftSoil",   (0.65, 0.49, 0.28), roughness=0.96, metallic=0.00),
    }


def make_empty(name, loc=(0, 0, 0), parent=None):
    emp = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(emp)
    emp.empty_display_type = "ARROWS"
    emp.empty_display_size = 0.5
    emp.location = Vector(loc)
    if parent:
        emp.parent = parent
    return emp


def add_box(name, size, loc, rot=(0, 0, 0), mat=None, parent=None, decor=False):
    # Note: Blender uses (X=right, Y=forward, Z=up)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = Vector(size)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    if mat:
        obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    if decor:
        obj["lod_detail"] = "decor"
    return obj


def add_cyl(name, radius, depth, loc, rot=(0, 0, 0), verts=18, mat=None, parent=None, decor=False):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    obj.location = Vector(loc)
    obj.rotation_euler = Euler(rot, "XYZ")
    if mat:
        obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    if decor:
        obj["lod_detail"] = "decor"
    return obj


def add_deformable_soil_bed(name, size, loc, mat, parent):
    """Subdivided top-surface soil block matching wall-to-wall bed fill (deformable in Unity via BlendShape/Vertex)."""
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=6, y_subdivisions=8, size=1.0, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    # Extrude downward slightly to form solid soil volume with soft arched top
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.extrude_region_move(TRANSFORM_OT_translate={"value": (0, 0, -size[2])})
    bpy.ops.mesh.select_all(action="SELECT")
    # Blender 5.x 移除了 outside 关键字，等价写法为 inside=False（法线统一朝外）
    try:
        bpy.ops.mesh.normals_make_consistent(outside=True)
    except TypeError:
        bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    for v in obj.data.vertices:
        v.co.x *= size[0]
        v.co.y *= size[1]
        if v.co.z > -size[2] * 0.5:
            nx = v.co.x / (size[0] * 0.5 + 1e-5)
            ny = v.co.y / (size[1] * 0.5 + 1e-5)
            arch = max(0.0, 1.0 - (nx * nx * 0.32 + ny * ny * 0.24))
            v.co.z = size[2] * (0.72 + 0.40 * arch)
        else:
            v.co.z = 0.0
    obj.location = Vector(loc)
    obj.data.materials.append(mat)
    obj.parent = parent
    return obj


# ==============================================================================
# 1. Heavy Tracked Hydraulic Excavator (6.6m x 3.2m x 3.4m, 4.0 m3 Bucket)
# ==============================================================================
def create_excavator(mats):
    root = make_empty("Excavator_Heavy_LOD0", (0, 0, 0))

    # Undercarriage & Tracks (Y=forward, Z=up)
    for tag, sx in [("L", -1.25), ("R", 1.25)]:
        add_box(f"TrackBelt_{tag}", (0.80, 4.50, 0.96), (sx, 0.0, 0.48), mat=mats["steel_track"], parent=root)
        add_box(f"TrackFrame_{tag}", (0.72, 4.10, 0.58), (sx, 0.0, 0.52), mat=mats["steel_mid"], parent=root, decor=True)
        for end_tag, sy in [("F", 2.25), ("B", -2.25)]:
            add_cyl(f"TrackWheel_{tag}_{end_tag}", 0.48, 0.82, (sx, sy, 0.48), (0, math.pi * 0.5, 0), 16, mats["steel_track"], root)
        for idx, ry in enumerate([-1.5, -0.75, 0.0, 0.75, 1.5]):
            add_cyl(f"TrackRoller_{tag}_{idx}", 0.16, 0.86, (sx, ry, 0.18), (0, math.pi * 0.5, 0), 10, mats["steel_dark"], root, decor=True)

    add_box("Undercarriage_Center", (2.10, 2.60, 0.42), (0, 0, 0.72), mat=mats["steel_dark"], parent=root)
    add_cyl("SlewRing", 0.90, 0.34, (0, 0, 1.05), verts=18, mat=mats["steel_dark"], parent=root)

    # Turret Pivot (rotates around Z in Blender / Y in Unity)
    turret = make_empty("Turret_Pivot", (0, 0, 1.22), parent=root)
    add_box("Turret_Deck", (2.90, 3.80, 1.15), (0, -0.45, 0.62), mat=mats["cat_yellow"], parent=turret)
    add_box("Engine_Hood", (1.90, 1.80, 0.28), (0.35, -1.35, 1.32), mat=mats["steel_dark"], parent=turret, decor=True)
    add_cyl("Exhaust_Stack", 0.08, 1.05, (0.75, -1.75, 1.65), verts=10, mat=mats["steel_dark"], parent=turret, decor=True)
    for tag, sx in [("L", -1.45), ("R", 1.45)]:
        add_box(f"SideVent_{tag}", (0.08, 1.45, 0.52), (sx, -1.20, 0.72), mat=mats["steel_dark"], parent=turret, decor=True)

    # Operator Cab
    add_box("Cab_Base", (1.18, 1.80, 0.42), (-0.78, 0.55, 1.32), mat=mats["steel_dark"], parent=turret)
    add_box("Cab_Glass", (1.10, 1.66, 1.28), (-0.78, 0.55, 2.02), mat=mats["glass"], parent=turret)
    add_box("Cab_Roof", (1.24, 1.86, 0.14), (-0.78, 0.55, 2.70), mat=mats["steel_dark"], parent=turret)
    add_cyl("Cab_Beacon", 0.10, 0.18, (-0.78, 0.10, 2.86), verts=10, mat=mats["beacon"], parent=turret, decor=True)
    add_box("Cab_WorkLamp", (0.24, 0.12, 0.14), (-0.78, 1.50, 2.68), mat=mats["headlight"], parent=turret, decor=True)

    # Boom Pivot -> Stick Pivot -> Bucket Pivot
    boom = make_empty("Boom_Pivot", (0.45, 0.85, 1.05), parent=turret)
    add_box("Boom_Lower", (0.56, 3.20, 0.78), (0, 1.10, 1.15), (0.78, 0, 0), mats["cat_yellow"], boom)
    add_box("Boom_Upper", (0.50, 2.80, 0.68), (0, 2.95, 2.65), (0.25, 0, 0), mats["cat_yellow"], boom)
    for tag, cx in [("L", -0.36), ("R", 0.36)]:
        add_cyl(f"BoomCyl_{tag}", 0.11, 1.80, (cx, 1.35, 0.72), (-0.55, 0, 0), 10, mats["steel_dark"], boom, decor=True)
        add_cyl(f"BoomRod_{tag}", 0.07, 1.40, (cx, 1.75, 1.42), (-0.55, 0, 0), 10, mats["chrome"], boom, decor=True)

    stick = make_empty("Stick_Pivot", (0, 4.15, 2.95), parent=boom)
    add_box("Stick_Arm", (0.42, 0.52, 3.30), (0, 0.25, -1.45), (-0.16, 0, 0), mats["cat_yellow"], stick)
    add_cyl("Stick_Cyl", 0.11, 1.60, (0, -0.75, 0.25), (-1.25, 0, 0), 10, mats["cat_yellow"], stick, decor=True)

    bucket = make_empty("Bucket_Pivot", (0, 0.52, -3.05), parent=stick)
    add_box("Bucket_Back", (1.45, 0.22, 1.05), (0, -0.35, -0.35), mat=mats["steel_track"], parent=bucket)
    add_box("Bucket_Floor", (1.45, 1.15, 0.20), (0, 0.15, -0.82), mat=mats["steel_track"], parent=bucket)
    for tag, sx in [("L", -0.66), ("R", 0.66)]:
        add_box(f"Bucket_Cheek_{tag}", (0.14, 1.05, 0.95), (sx, 0.12, -0.35), mat=mats["steel_track"], parent=bucket)
    add_deformable_soil_bed("BucketSoil_Deform", (1.22, 0.92, 0.60), (0, 0.12, -0.72), mats["soil"], bucket)
    return root


# ==============================================================================
# 2. Detailed Light Pickup Dump Truck (4.8m x 2.1m x 2.2m, 8.0 m3 Bed)
# ==============================================================================
def create_pickup_dump(mats):
    root = make_empty("Truck_PickupDump_LOD0", (0, 0, 0))

    # Chassis + Fuel Tank + Exhaust
    for tag, sx in [("L", -0.52), ("R", 0.52)]:
        add_box(f"ChassisRail_{tag}", (0.16, 4.45, 0.24), (sx, 0.05, 0.58), mat=mats["steel_dark"], parent=root)
    add_box("FuelTank", (0.38, 0.78, 0.34), (-0.82, -0.15, 0.58), mat=mats["steel_mid"], parent=root, decor=True)
    add_cyl("ExhaustPipe", 0.05, 1.30, (0.84, -0.05, 1.35), verts=8, mat=mats["chrome"], parent=root, decor=True)

    # Hood + Grille + Bumper + Headlights + Taillights + Mirrors + Cab
    add_box("Hood", (1.86, 1.25, 0.68), (0, 1.72, 1.06), mat=mats["pickup_blue"], parent=root)
    add_box("Grille", (1.18, 0.08, 0.42), (0, 2.36, 1.02), mat=mats["steel_dark"], parent=root, decor=True)
    add_box("FrontBumper", (2.02, 0.28, 0.26), (0, 2.34, 0.64), mat=mats["steel_dark"], parent=root)
    add_box("Cab_Lower", (1.92, 1.25, 0.74), (0, 0.62, 1.09), mat=mats["pickup_blue"], parent=root)
    add_box("Cab_Glass", (1.80, 1.10, 0.64), (0, 0.58, 1.72), mat=mats["glass"], parent=root)
    add_box("Cab_Roof", (1.90, 1.26, 0.12), (0, 0.58, 2.08), mat=mats["pickup_blue"], parent=root)
    add_cyl("Roof_Beacon", 0.11, 0.16, (0, 0.62, 2.22), verts=10, mat=mats["beacon"], parent=root, decor=True)

    for tag, sx in [("L", -0.74), ("R", 0.74)]:
        add_box(f"Headlight_{tag}", (0.28, 0.08, 0.18), (sx, 2.36, 1.06), mat=mats["headlight"], parent=root, decor=True)
        add_box(f"Taillight_{tag}", (0.24, 0.08, 0.14), (sx * 1.15, -2.18, 0.64), mat=mats["taillight"], parent=root, decor=True)
        add_box(f"Mirror_{tag}", (0.08, 0.14, 0.24), (sx * 1.54, 1.02, 1.56), mat=mats["steel_dark"], parent=root, decor=True)

    # Rear-Hinged Dump Bed Pivot (rotate X to lift front UP and dump BACKWARD!)
    bed = make_empty("Bed_Pivot", (0, -2.10, 0.78), parent=root)
    add_box("Bed_Floor", (2.04, 2.28, 0.14), (0, 1.14, 0.07), mat=mats["bed_steel"], parent=bed)
    add_box("Bed_FrontWall", (2.04, 0.12, 1.05), (0, 2.22, 0.58), mat=mats["bed_steel"], parent=bed)
    for tag, sx in [("L", -0.96), ("R", 0.96)]:
        add_box(f"Bed_Side_{tag}", (0.12, 2.28, 0.78), (sx, 1.14, 0.46), mat=mats["bed_steel"], parent=bed)
        for idx, ry in enumerate([0.3, 0.9, 1.5, 2.0]):
            add_box(f"Bed_Rib_{tag}_{idx}", (0.18, 0.09, 0.74), (sx, ry, 0.46), mat=mats["steel_mid"], parent=bed, decor=True)

    tailgate = make_empty("Tailgate_Pivot", (0, 0.02, 0.82), parent=bed)
    add_box("Tailgate_Door", (1.88, 0.10, 0.72), (0, 0, -0.36), mat=mats["bed_steel"], parent=tailgate)
    add_deformable_soil_bed("BedSoil_Deform", (1.82, 2.12, 0.80), (0, 1.14, 0.14), mats["soil"], bed)

    # 4 Rigid Wheel Pivots
    for name, wx, wy in [("Wheel_FL", -0.98, 1.48), ("Wheel_FR", 0.98, 1.48), ("Wheel_RL", -0.98, -1.22), ("Wheel_RR", 0.98, -1.22)]:
        wp = make_empty(name, (wx, wy, 0.48), parent=root)
        add_cyl(f"{name}_Tire", 0.48, 0.36, (0, 0, 0), (0, math.pi * 0.5, 0), 18, mats["tire"], wp)
        add_cyl(f"{name}_Rim", 0.26, 0.39, (0, 0, 0), (0, math.pi * 0.5, 0), 12, mats["chrome"], wp, decor=True)
    return root


# ==============================================================================
# 3. CAT 797F Ultra-Class Giant Haul Truck (11.5m x 6.4m x 5.8m, 48.0 m3 Bed)
# ==============================================================================
def create_mega_797f(mats):
    root = make_empty("Truck_Mega797F_LOD0", (0, 0, 0))

    add_box("Mega_Chassis", (4.20, 8.60, 1.10), (0, -0.30, 1.85), mat=mats["steel_dark"], parent=root)
    add_box("Mega_FrontDeck", (5.60, 2.20, 1.55), (0, 3.60, 2.75), mat=mats["cat_yellow"], parent=root)
    add_box("Mega_Grille", (2.60, 0.22, 1.45), (0, 4.72, 2.65), mat=mats["steel_dark"], parent=root, decor=True)
    add_box("Mega_Bumper", (5.80, 0.55, 0.55), (0, 4.65, 1.65), mat=mats["cat_dark"], parent=root)
    for idx, sx in enumerate([-2.1, -1.6, 1.6, 2.1]):
        add_box(f"Mega_Headlight_{idx}", (0.32, 0.12, 0.22), (sx, 4.94, 1.72), mat=mats["headlight"], parent=root, decor=True)

    # Diagonal Front Ladder + Safety Handrails (tagged decor for LOD1 removal)
    add_box("Mega_Ladder", (0.52, 0.16, 2.55), (-0.35, 4.92, 2.45), (0, 0.58, 0), mats["cat_yellow"], root, decor=True)
    add_box("Mega_RailTop", (5.45, 0.09, 0.09), (0, 4.65, 4.42), mat=mats["steel_dark"], parent=root, decor=True)
    add_box("Mega_RailMid", (5.45, 0.07, 0.07), (0, 4.65, 4.00), mat=mats["steel_dark"], parent=root, decor=True)
    for idx, rx in enumerate([-2.65, -1.76, -0.88, 0.0, 0.88, 1.76, 2.65]):
        add_box(f"Mega_RailPost_{idx}", (0.08, 0.08, 0.95), (rx, 4.65, 3.98), mat=mats["steel_dark"], parent=root, decor=True)

    # Offset Operator Cab
    add_box("Mega_Cab", (2.15, 2.15, 1.55), (-1.35, 3.15, 4.25), mat=mats["steel_dark"], parent=root)
    add_box("Mega_CabGlass", (1.85, 0.14, 0.72), (-1.35, 4.22, 4.42), mat=mats["glass"], parent=root)

    # Rear-Hinged Massive Ribbed Dump Body + Iconic Forward Canopy
    bed = make_empty("Bed_Pivot", (0, -4.45, 2.15), parent=root)
    add_box("Mega_BedFloor", (5.80, 7.60, 0.42), (0, 3.60, 0.35), (0.08, 0, 0), mats["cat_yellow"], bed)
    add_box("Mega_BedFrontWall", (5.80, 0.38, 2.65), (0, 7.25, 1.85), mat=mats["cat_yellow"], parent=bed)
    add_box("Mega_Canopy", (5.95, 3.40, 0.48), (0, 8.65, 3.25), mat=mats["cat_yellow"], parent=bed)
    add_box("Mega_CanopyBadge", (3.20, 0.10, 0.44), (0, 10.36, 3.25), mat=mats["steel_dark"], parent=bed, decor=True)
    for tag, sx in [("L", -2.85), ("R", 2.85)]:
        add_box(f"Mega_BedSide_{tag}", (0.32, 7.50, 2.25), (sx, 3.65, 1.75), mat=mats["cat_yellow"], parent=bed)
        for idx, ry in enumerate([0.6, 1.85, 3.1, 4.35, 5.6, 6.8]):
            add_box(f"Mega_BedRib_{tag}_{idx}", (0.46, 0.24, 2.15), (sx + (0.12 if sx > 0 else -0.12), ry, 1.72), mat=mats["cat_dark"], parent=bed, decor=True)

    add_deformable_soil_bed("BedSoil_Deform", (5.40, 6.90, 2.30), (0, 3.65, 0.56), mats["soil"], bed)

    # 6 Giant Tires (Front Single + Rear DUAL)
    wheel_specs = [
        ("Wheel_FL", -2.55, 2.85), ("Wheel_FR", 2.55, 2.85),
        ("Wheel_RL_In", -2.05, -2.55), ("Wheel_RL_Out", -3.10, -2.55),
        ("Wheel_RR_In",  2.05, -2.55), ("Wheel_RR_Out",  3.10, -2.55),
    ]
    for name, wx, wy in wheel_specs:
        wp = make_empty(name, (wx, wy, 1.48), parent=root)
        add_cyl(f"{name}_Tire", 1.48, 0.96, (0, 0, 0), (0, math.pi * 0.5, 0), 22, mats["tire"], wp)
        add_cyl(f"{name}_Rim", 0.80, 1.02, (0, 0, 0), (0, math.pi * 0.5, 0), 16, mats["cat_yellow"], wp)
        add_cyl(f"{name}_Hub", 0.36, 1.08, (0, 0, 0), (0, math.pi * 0.5, 0), 10, mats["steel_dark"], wp, decor=True)
    return root


def select_hierarchy(root):
    bpy.ops.object.select_all(action="DESELECT")
    stack = [root]
    while stack:
        o = stack.pop()
        o.select_set(True)
        stack.extend(o.children)
    bpy.context.view_layer.objects.active = root


def export_vehicle_fbx(root, filepath):
    select_hierarchy(root)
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
    print(f"[EXPORT] Saved {filepath}")


def main():
    out_dir = parse_out_dir()
    builders = [
        ("Excavator_Heavy", create_excavator),
        ("Truck_PickupDump", create_pickup_dump),
        ("Truck_Mega797F", create_mega_797f),
    ]
    for name, fn in builders:
        clear_scene()
        mats = build_materials()
        root = fn(mats)
        fbx_path = os.path.join(out_dir, f"{name}_LOD0.fbx")
        blend_path = os.path.join(out_dir, f"{name}.blend")
        bpy.ops.wm.save_as_mainfile(filepath=blend_path)
        export_vehicle_fbx(root, fbx_path)
    print("[DONE] Generated all 3 mining vehicles (.blend + _LOD0.fbx) in:", out_dir)


if __name__ == "__main__":
    main()
