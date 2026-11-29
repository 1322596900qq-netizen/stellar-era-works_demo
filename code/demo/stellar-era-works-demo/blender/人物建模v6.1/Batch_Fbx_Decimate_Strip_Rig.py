"""
【脚本 3/3】独立批量 FBX「去骨骼 + 自动抽稀至低三角形 + 脚底归零」处理脚本
职责单一：完全解耦，专门读取任意文件夹下导出的带骨骼 FBX（村民、素体、雪装或你以后任何模型），
         逐个清除全部骨骼与蒙皮权重、合并为单一静态网格、保护材质与眼睛 UV 自动抽稀到目标面数、
         把脚底轴心严格归零到 Z=0，再批量导出为 *_LOD1_Static.fbx 供 Unity 星球远景实例化使用！
兼容 Blender 3.6 / 4.0 / 4.1 / 4.2 / 4.3+

使用方法：
1. 先运行脚本 1 或脚本 2，默认会在桌面生成 unity_fbx_rigged 文件夹（里面放着带骨骼的 FBX）
2. 在 Blender Scripting 面板运行本脚本（或命令行 blender --background --python batch_fbx_decimate_strip_rig.py）
3. 自动在桌面生成 unity_fbx_lod1_static 文件夹，里面就是全部 0 骨骼、约 250 面的远景静态 FBX！
"""

import os
import bpy
from mathutils import Vector


# =============================================================================
# 0. 批处理参数配置
# =============================================================================

# 输入目录：存放带骨骼 FBX 的文件夹（留空 None 时自动读取桌面 unity_fbx_rigged）
INPUT_DIR = None

# 输出目录：存放去骨骼抽稀后 FBX 的文件夹（留空 None 时自动输出到桌面 unity_fbx_lod1_static）
OUTPUT_DIR = None

# 目标抽稀三角形数量（推荐 200 ~ 300，适合 Unity 5000 人 GPU Instancing）
TARGET_TRIS = 250


# =============================================================================
# 1. 核心批处理函数
# =============================================================================

def resolve_dirs():
    desktop = os.path.join(os.path.expanduser("~"), "Desktop")
    in_dir = INPUT_DIR or os.path.join(desktop, "unity_fbx_rigged")
    out_dir = OUTPUT_DIR or os.path.join(desktop, "unity_fbx_lod1_static")
    os.makedirs(out_dir, exist_ok=True)
    return in_dir, out_dir


def clear_scene():
    if bpy.context.active_object and bpy.context.active_object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.lights,
                  bpy.data.cameras, bpy.data.armatures, bpy.data.images):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def count_tris(obj):
    return sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)


def process_single_fbx(in_path, out_path, target_tris):
    clear_scene()

    # 1. 导入原始带骨骼 FBX
    bpy.ops.import_scene.fbx(filepath=in_path)
    bpy.context.view_layer.update()

    # 2. 收集所有网格，彻底剥离骨骼父级、Armature 修改器与顶点组
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    if not meshes:
        print(f"[跳过] {os.path.basename(in_path)} 未包含网格")
        return

    for m in meshes:
        # 保留当前世界变换的同时解除父子绑定
        world_mat = m.matrix_world.copy()
        m.parent = None
        m.matrix_world = world_mat

        # 移除所有 Armature 修改器，应用其他修改器
        bpy.ops.object.select_all(action='DESELECT')
        m.select_set(True)
        bpy.context.view_layer.objects.active = m
        for mod in list(m.modifiers):
            if mod.type == 'ARMATURE':
                m.modifiers.remove(mod)
            else:
                try:
                    bpy.ops.object.modifier_apply(modifier=mod.name)
                except Exception:
                    m.modifiers.remove(mod)
        m.vertex_groups.clear()

    # 删除全部骨骼与非网格物体（彻底 0 骨骼）
    for o in list(bpy.context.scene.objects):
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)

    # 3. 合并为单一静态网格并烘焙变换
    bpy.ops.object.select_all(action='DESELECT')
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()

    lod_obj = bpy.context.view_layer.objects.active
    stem = os.path.splitext(os.path.basename(in_path))[0]
    lod_obj.name = f"{stem}_LOD1_Static"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # 4. 严格将脚底正中对齐到世界原点 (0, 0, 0)，彻底杜绝 Unity 或视口中模型入地！
    xs = [v.co.x for v in lod_obj.data.vertices]
    ys = [v.co.y for v in lod_obj.data.vertices]
    zs = [v.co.z for v in lod_obj.data.vertices]
    if zs:
        pivot = Vector(((min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, min(zs)))
        for v in lod_obj.data.vertices:
            v.co -= pivot
    lod_obj.location = Vector((0.0, 0.0, 0.0))

    # 5. 合并极近重合顶点，提升抽稀质量
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=0.002)
    bpy.ops.object.mode_set(mode='OBJECT')

    orig_tris = count_tris(lod_obj)

    # 6. 自动抽稀（优先保护材质与眼睛 UV 边界；若保护后仍超出目标 25%，二段仅保材质继续抽稀）
    if orig_tris > target_tris:
        dec1 = lod_obj.modifiers.new(name="Decimate_Pass1", type='DECIMATE')
        dec1.decimate_type = 'COLLAPSE'
        dec1.ratio = max(0.05, min(0.98, target_tris / float(orig_tris)))
        dec1.delimit = {'MATERIAL', 'UV'}
        dec1.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=dec1.name)

        mid_tris = count_tris(lod_obj)
        if mid_tris > target_tris * 1.25:
            dec2 = lod_obj.modifiers.new(name="Decimate_Pass2", type='DECIMATE')
            dec2.decimate_type = 'COLLAPSE'
            dec2.ratio = max(0.10, min(0.98, target_tris / float(mid_tris)))
            dec2.delimit = {'MATERIAL'}
            dec2.use_collapse_triangulate = True
            bpy.ops.object.modifier_apply(modifier=dec2.name)

    final_tris = count_tris(lod_obj)

    # 7. 导出纯静态、0 骨骼、脚底归零的 Unity FBX（自动嵌入贴图）
    bpy.ops.object.select_all(action='DESELECT')
    lod_obj.select_set(True)
    bpy.context.view_layer.objects.active = lod_obj
    bpy.ops.export_scene.fbx(
        filepath=out_path,
        use_selection=True,
        apply_scale_options='FBX_SCALE_ALL',
        object_types={'MESH'},
        use_mesh_modifiers=True,
        bake_anim=False,
        path_mode='COPY',
        embed_textures=True,
    )
    print(f"[抽稀完成] {os.path.basename(in_path)} -> {os.path.basename(out_path)} | "
          f"{orig_tris} tris -> {final_tris} tris | 骨骼: 0 根")


def main():
    in_dir, out_dir = resolve_dirs()
    if not os.path.isdir(in_dir):
        raise FileNotFoundError(f"输入目录不存在：{in_dir}（请先导出带骨骼 FBX 或修改 INPUT_DIR）")

    fbx_files = sorted(
        f for f in os.listdir(in_dir)
        if f.lower().endswith(".fbx") and not f.lower().endswith("_lod1_static.fbx")
    )
    if not fbx_files:
        print(f"目录 {in_dir} 中没有找到可处理的 .fbx 文件。")
        return

    print(f"开始批量去骨骼与抽稀（目标 {TARGET_TRIS} tris），共 {len(fbx_files)} 个文件...")
    for fname in fbx_files:
        stem = os.path.splitext(fname)[0]
        in_path = os.path.join(in_dir, fname)
        out_path = os.path.join(out_dir, f"{stem}_LOD1_Static.fbx")
        process_single_fbx(in_path, out_path, TARGET_TRIS)

    print(f"\n全部处理完成！静态无骨骼低面 FBX 已保存至：{out_dir}")


if __name__ == "__main__":
    main()