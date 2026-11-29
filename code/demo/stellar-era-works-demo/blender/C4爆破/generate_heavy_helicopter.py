"""
Blender Python 建模脚本：重型运输直升机（白橙配色，1:1 还原参考图）
- 兼容 Blender 3.6+ / 4.x
- 坐标系对齐 Unity（前向 +Z / 导出自动轴向转换，总长 ~14m，主旋翼直径 ~13.2m）
- 独立命名子节点：
    * MainRotor（四叶主旋翼，含橙色翼尖）
    * TailRotor（四叶尾桨）
    * CargoHook（机腹吊运挂钩锚点）
- 运行后自动导出 FBX 到：
    ../Resources/MiningVehicles/Helicopter_Heavy_LOD0.fbx

使用方法（Blender 命令行或 Scripting 面板直接运行）：
    blender --background --python Assets/Blender/generate_heavy_helicopter.py
"""

import os
import math
import bpy
import bmesh
from mathutils import Vector, Euler


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, rgba, metallic=0.1, roughness=0.4):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def set_smooth(obj):
    if obj.type != 'MESH':
        return
    for poly in obj.data.polygons:
        poly.use_smooth = True


def create_box(name, loc, scale, mat, parent=None, rot=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    if bevel > 0:
        mod = obj.modifiers.new(name="Bevel", type='BEVEL')
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.data.materials.append(mat)
    set_smooth(obj)
    if parent:
        obj.parent = parent
    return obj


def create_cyl(name, loc, radius, depth, mat, parent=None, rot=(0, 0, 0), verts=20):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    set_smooth(obj)
    if parent:
        obj.parent = parent
    return obj


def create_sphere(name, loc, scale, mat, parent=None, segs=24, rings=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    set_smooth(obj)
    if parent:
        obj.parent = parent
    return obj


def build_helicopter():
    # Blender 坐标系：+Y 向前，+Z 向上，+X 向右（FBX 导出时自动映射到 Unity +Z 前向）
    root = bpy.data.objects.new("Helicopter_Heavy_LOD0", None)
    bpy.context.collection.objects.link(root)

    mat_white = make_mat("Heli_White", (0.95, 0.96, 0.97, 1.0), metallic=0.08, roughness=0.35)
    mat_orange = make_mat("Heli_Orange", (0.96, 0.42, 0.12, 1.0), metallic=0.08, roughness=0.38)
    mat_glass = make_mat("Heli_Glass", (0.16, 0.24, 0.30, 1.0), metallic=0.25, roughness=0.12)
    mat_metal = make_mat("Heli_Metal", (0.58, 0.61, 0.65, 1.0), metallic=0.72, roughness=0.32)
    mat_dark = make_mat("Heli_DarkSteel", (0.18, 0.20, 0.22, 1.0), metallic=0.45, roughness=0.45)

    # 1. 流线型白色主机身 + 机头 + 深灰曲面座舱玻璃
    create_box("Fuselage_Main", (0.0, 0.2, 1.85), (2.35, 5.1, 2.05), mat_white, root, bevel=0.32)
    create_sphere("Nose_Cone", (0.0, 2.85, 1.65), (1.16, 1.55, 0.96), mat_white, root)
    create_sphere("Cockpit_Canopy", (0.0, 2.55, 2.08), (1.06, 1.48, 0.72), mat_glass, root)

    # 顶部双发发动机整流罩 + 进气格栅
    create_box("Engine_Deck", (0.0, -0.35, 3.08), (1.52, 3.25, 0.82), mat_white, root, bevel=0.18)
    for sx in (-0.42, 0.42):
        create_cyl(f"Exhaust_{sx}", (sx, -2.05, 3.12), 0.22, 0.55, mat_dark, root, rot=(math.radians(90), 0, 0))
    for k in range(5):
        create_box(f"VentL_{k}", (-0.77, -0.9 + k * 0.26, 3.12), (0.04, 0.10, 0.36), mat_dark, root)
        create_box(f"VentR_{k}", (0.77, -0.9 + k * 0.26, 3.12), (0.04, 0.10, 0.36), mat_dark, root)

    # 机身侧面橙色警示条纹与舷窗
    for sx in (-1.0, 1.0):
        create_box(f"OrangeStripe_{sx}", (sx * 1.19, 0.25, 1.42), (0.05, 4.75, 0.22), mat_orange, root)
        create_box(f"SideWinF_{sx}", (sx * 1.18, 1.05, 2.05), (0.05, 0.95, 0.65), mat_glass, root)
        create_box(f"SideWinB_{sx}", (sx * 1.18, -0.35, 2.05), (0.05, 1.05, 0.65), mat_glass, root)

    # 2. 细长锥形尾梁 + 垂直尾翼 + 橙色水平安定面
    bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=0.68, radius2=0.28, depth=5.6,
                                    location=(0.0, -4.8, 2.22), rotation=(math.radians(90), 0, 0))
    boom = bpy.context.active_object
    boom.name = "TailBoom"
    boom.data.materials.append(mat_white)
    set_smooth(boom)
    boom.parent = root

    for sx in (-1.0, 1.0):
        create_box(f"TailStripe_{sx}", (sx * 0.46, -4.4, 2.15), (0.05, 3.4, 0.14), mat_orange, root)

    create_box("VertFin", (0.0, -7.55, 3.15), (0.20, 1.35, 2.45), mat_white, root, rot=(math.radians(-14), 0, 0), bevel=0.05)
    create_box("VertFin_Tip", (0.0, -7.85, 4.15), (0.22, 0.55, 0.38), mat_orange, root)
    create_box("HorizStab", (0.0, -6.75, 2.22), (2.75, 0.78, 0.12), mat_white, root, bevel=0.03)
    for sx in (-1.0, 1.0):
        create_box(f"StabTip_{sx}", (sx * 1.38, -6.75, 2.28), (0.22, 0.80, 0.32), mat_orange, root)

    # 3. 双金属滑撬起落架
    for sx in (-1.0, 1.0):
        create_cyl(f"SkidTube_{sx}", (sx * 1.35, 0.55, 0.18), 0.085, 6.2, mat_metal, root, rot=(math.radians(90), 0, 0))
        create_cyl(f"SkidTip_{sx}", (sx * 1.35, 3.82, 0.38), 0.08, 0.75, mat_metal, root, rot=(math.radians(62), 0, 0))
        create_cyl(f"StrutFront_{sx}", (sx * 1.15, 1.65, 0.82), 0.065, 1.45, mat_metal, root, rot=(0, math.radians(sx * -18), 0))
        create_cyl(f"StrutRear_{sx}", (sx * 1.15, -0.85, 0.82), 0.065, 1.45, mat_metal, root, rot=(0, math.radians(sx * -18), 0))

    # 4. 独立主旋翼节点 MainRotor（四叶 + 橙色翼尖）
    create_cyl("RotorMast", (0.0, 0.40, 3.82), 0.24, 0.95, mat_metal, root)
    main_rotor = bpy.data.objects.new("MainRotor", None)
    main_rotor.location = (0.0, 0.40, 4.35)
    bpy.context.collection.objects.link(main_rotor)
    main_rotor.parent = root

    create_sphere("RotorHub", (0.0, 0.0, 0.0), (0.34, 0.34, 0.24), mat_metal, main_rotor)
    for b in range(4):
        ang = math.radians(b * 90.0)
        piv = bpy.data.objects.new(f"MainBladePivot_{b}", None)
        piv.rotation_euler = Euler((0, 0, ang), 'XYZ')
        bpy.context.collection.objects.link(piv)
        piv.parent = main_rotor
        create_box(f"MainBlade_{b}", (0.0, 3.25, 0.0), (0.32, 6.1, 0.055), mat_dark, piv, bevel=0.01)
        create_box(f"MainBladeTip_{b}", (0.0, 6.42, 0.0), (0.32, 0.42, 0.055), mat_orange, piv)

    # 5. 独立尾桨节点 TailRotor（四叶）
    tail_rotor = bpy.data.objects.new("TailRotor", None)
    tail_rotor.location = (-0.28, -7.72, 3.35)
    bpy.context.collection.objects.link(tail_rotor)
    tail_rotor.parent = root

    create_cyl("TailHub", (0.0, 0.0, 0.0), 0.14, 0.22, mat_metal, tail_rotor, rot=(0, math.radians(90), 0))
    for b in range(4):
        ang = math.radians(b * 90.0)
        piv = bpy.data.objects.new(f"TailBladePivot_{b}", None)
        piv.rotation_euler = Euler((ang, 0, 0), 'XYZ')
        bpy.context.collection.objects.link(piv)
        piv.parent = tail_rotor
        create_box(f"TailBlade_{b}", (0.0, 0.0, 0.62), (0.04, 0.15, 1.15), mat_dark, piv)
        create_box(f"TailBladeTip_{b}", (0.0, 0.0, 1.22), (0.04, 0.15, 0.16), mat_orange, piv)

    # 6. 机腹吊运挂钩锚点 CargoHook
    cargo_hook = bpy.data.objects.new("CargoHook", None)
    cargo_hook.location = (0.0, 0.20, 0.72)
    bpy.context.collection.objects.link(cargo_hook)
    cargo_hook.parent = root
    create_cyl("HookMount", (0.0, 0.0, 0.0), 0.18, 0.24, mat_dark, cargo_hook)

    return root


def export_fbx():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    out_dir = os.path.normpath(os.path.join(script_dir, "..", "Resources", "MiningVehicles"))
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, "Helicopter_Heavy_LOD0.fbx")

    bpy.ops.export_scene.fbx(
        filepath=out_path,
        use_selection=False,
        apply_unit_scale=True,
        apply_scale_options='FBX_SCALE_ALL',
        axis_forward='-Z',
        axis_up='Y',
        bake_space_transform=True,
        object_types={'EMPTY', 'MESH'},
        mesh_smooth_type='FACE',
        path_mode='AUTO',
    )
    print(f"[Helicopter] Exported FBX successfully -> {out_path}")


if __name__ == "__main__":
    clear_scene()
    build_helicopter()
    export_fbx()
