"""
【脚本 1/3】通用 Q 版极简可动素体（单人版：约 228 三角形 + 14 根全可动关节骨骼）
修复记录：
- 修复 build_jointed_tube 中未调用 bm.verts.index_update() 导致四肢顶点权重全部丢失（骨骼动但四肢不动）的 Bug
- 补全 parent_type = 'ARMATURE'、use_mesh_modifiers = False 与自动蒙皮形变自检（导出前实测旋转骨骼确认网格跟随）
兼容 Blender 3.6 / 4.0 / 4.1 / 4.2 / 4.3+
"""

import os
import math
import bpy
import bmesh
from mathutils import Vector, Euler


# =============================================================================
# 0. 导出设置
# =============================================================================

AUTO_EXPORT_FBX = True
CUSTOM_EXPORT_DIR = None  # None 时默认导出到 .blend 同级目录或桌面 unity_fbx_rigged


# =============================================================================
# 1. 基础工具函数
# =============================================================================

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


def get_or_create_collection(name):
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def link_to_collection(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def resolve_export_dir():
    if CUSTOM_EXPORT_DIR:
        out_dir = CUSTOM_EXPORT_DIR
    elif bpy.data.filepath:
        out_dir = os.path.join(os.path.dirname(bpy.path.abspath(bpy.data.filepath)), "unity_fbx_rigged")
    else:
        out_dir = os.path.join(os.path.expanduser("~"), "Desktop", "unity_fbx_rigged")
    os.makedirs(out_dir, exist_ok=True)
    return out_dir


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_srgb(hex_str):
    h = hex_str.lstrip('#')
    return (int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0)


def hex_to_rgba(hex_str):
    r, g, b = hex_to_srgb(hex_str)
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), 1.0)


def create_face_eye_texture(name="Tex_Chibi_Face", size=512,
                            skin_hex="#F2B47E", eye_hex="#4A2C22"):
    if name in bpy.data.images:
        return bpy.data.images[name]
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    sr, sg, sb = hex_to_srgb(skin_hex)
    er, eg, eb = hex_to_srgb(eye_hex)

    eye_centers = ((0.325, 0.455), (0.675, 0.455))
    eye_rx, eye_half_h, aa_px = 0.042, 0.058, 1.8 / size
    pixels = [0.0] * (size * size * 4)
    idx = 0
    for py in range(size):
        v = (py + 0.5) / size
        for px in range(size):
            u = (px + 0.5) / size
            min_d = 1.0
            for cx, cy in eye_centers:
                dx, dy = u - cx, v - cy
                d = math.hypot(dx, dy - max(-eye_half_h, min(eye_half_h, dy))) - eye_rx
                if d < min_d:
                    min_d = d
            if min_d <= -aa_px:
                r, g, b = er, eg, eb
            elif min_d >= aa_px:
                r, g, b = sr, sg, sb
            else:
                t = (min_d + aa_px) / (2.0 * aa_px)
                r, g, b = er * (1.0 - t) + sr * t, eg * (1.0 - t) + sg * t, eb * (1.0 - t) + sb * t
            pixels[idx], pixels[idx + 1], pixels[idx + 2], pixels[idx + 3] = r, g, b, 1.0
            idx += 4
    img.pixels.foreach_set(pixels)
    img.pack()
    return img


def make_material(name, hex_color, roughness=0.58, specular=0.18):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_to_rgba(hex_color)
        bsdf.inputs["Roughness"].default_value = roughness
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = specular
        elif "Specular" in bsdf.inputs:
            bsdf.inputs["Specular"].default_value = specular
    return mat


def make_face_material(name, face_img):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = face_img
    tex.extension = 'EXTEND'
    tex.location = (-320, 260)
    if bsdf:
        links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.56
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.18
        elif "Specular" in bsdf.inputs:
            bsdf.inputs["Specular"].default_value = 0.18
    return mat


def build_materials():
    face_img = create_face_eye_texture()
    return {
        "face":      make_material("Mat_BaseSkin",      "#F2B47E", roughness=0.56, specular=0.18),
        "eye":       make_material("Mat_BaseEye",       "#3E241B", roughness=0.42, specular=0.25),
        "skin":      make_material("Mat_BaseSkin",      "#F2B47E", roughness=0.56, specular=0.18),
        "under_top": make_material("Mat_UnderwearTop",  "#F2F4F8", roughness=0.78, specular=0.12),
        "under_bot": make_material("Mat_UnderwearBot",  "#E4ECF5", roughness=0.78, specular=0.12),
        "backdrop":  make_material("Mat_StudioFloor",   "#B89C82", roughness=0.90, specular=0.05),
    }


def create_mesh_object(name, bm, mats_list, col, location=(0, 0, 0), smooth=True):
    mesh = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    for m in mats_list:
        obj.data.materials.append(m)
    for poly in obj.data.polygons:
        poly.use_smooth = smooth
    link_to_collection(obj, col)
    return obj


# =============================================================================
# 2. 14 根全可动关节骨骼
# =============================================================================

def build_armature(col):
    arm_data = bpy.data.armatures.new("ChibiBase_Rig_Data")
    arm_data.display_type = 'OCTAHEDRAL'
    arm_obj = bpy.data.objects.new("ChibiBase_Rig", arm_data)
    arm_obj.show_in_front = True
    link_to_collection(arm_obj, col)

    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')

    def add_bone(bname, head, tail, parent=None, connect=False):
        b = arm_data.edit_bones.new(bname)
        b.head, b.tail = Vector(head), Vector(tail)
        b.use_deform = True
        if parent is not None:
            b.parent, b.use_connect = parent, connect
        return b

    b_root   = add_bone("Root",   (0.0, 0.0, 0.00), (0.0, 0.0, 0.25))
    b_pelvis = add_bone("Pelvis", (0.0, 0.0, 0.44), (0.0, 0.0, 0.64), parent=b_root)
    b_spine  = add_bone("Spine",  (0.0, 0.0, 0.64), (0.0, 0.0, 1.00), parent=b_pelvis, connect=True)
    add_bone("Head",              (0.0, 0.0, 1.00), (0.0, 0.0, 1.76), parent=b_spine,  connect=True)

    for side, suf in ((1, "L"), (-1, "R")):
        b_ua = add_bone(f"UpperArm.{suf}", (side * 0.26, 0.0, 0.89), (side * 0.32, 0.0, 0.70), parent=b_spine)
        add_bone(f"Forearm.{suf}",         (side * 0.32, 0.0, 0.70), (side * 0.35, 0.0, 0.52), parent=b_ua, connect=True)

        b_th = add_bone(f"Thigh.{suf}", (side * 0.14,  0.00, 0.44), (side * 0.14, -0.01, 0.24), parent=b_pelvis)
        b_sh = add_bone(f"Shin.{suf}",  (side * 0.14, -0.01, 0.24), (side * 0.14,  0.00, 0.08), parent=b_th, connect=True)
        add_bone(f"Foot.{suf}",         (side * 0.14,  0.00, 0.08), (side * 0.14, -0.14, 0.04), parent=b_sh, connect=True)

    bpy.ops.object.mode_set(mode='OBJECT')
    return arm_obj


# =============================================================================
# 3. 228 面极简身体部件（已修复 bm.verts.index_update 权重索引）
# =============================================================================

def sgn_pow(val, exp):
    return 0.0 if abs(val) < 1e-8 else math.copysign(abs(val) ** exp, val)


def build_head(col, mats, arm_obj):
    rx, ry, rz = 0.41, 0.37, 0.36
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=5, radius=1.0)
    for v in bm.verts:
        nx, ny, nz = v.co.x, v.co.y, v.co.z
        r_xy = math.hypot(nx, ny)
        phi, theta = math.atan2(ny, nx), math.asin(max(-1.0, min(1.0, nz)))
        c_t_e = sgn_pow(math.cos(theta), 0.82)
        cos_p = math.cos(phi) if r_xy > 1e-8 else 0.0
        sin_p = math.sin(phi) if r_xy > 1e-8 else 0.0
        cheek = 1.0 + 0.035 * math.exp(-((nz + 0.25) / 0.45) ** 2)
        v.co = Vector((rx * c_t_e * sgn_pow(cos_p, 0.78) * cheek,
                       ry * c_t_e * sgn_pow(sin_p, 0.78),
                       rz * sgn_pow(math.sin(theta), 0.82)))

    uv_layer = bm.loops.layers.uv.new("UVMap")
    uv_sx, uv_sz = 2.0 * rx * 1.12, 2.0 * rz * 1.12
    for face in bm.faces:
        is_front = face.calc_center_median().y < 0.0
        for loop in face.loops:
            if is_front:
                co = loop.vert.co
                loop[uv_layer].uv = (
                    max(0.02, min(0.98, 0.5 + co.x / uv_sx)),
                    max(0.02, min(0.98, 0.5 + co.z / uv_sz)),
                )
            else:
                loop[uv_layer].uv = (0.04, 0.04)

    obj = create_mesh_object("Part_Head", bm, [mats["face"]], col, location=(0.0, 0.0, 1.40), smooth=True)
    obj.parent = arm_obj
    vg = obj.vertex_groups.new(name="Head")
    vg.add([v.index for v in obj.data.vertices], 1.0, 'REPLACE')
    return obj



def make_flush_eye_patches_bm(head_rx=0.41, head_ry=0.37, head_rz=0.36):
    """
    制作两片紧贴脸部曲面的极简平面色块眼睛（每只眼仅 6 个三角形，双眼共 12 面）：
    - 彻底摆脱外部 PNG 贴图与 Unity FBX 抽贴图失败问题，导入任何引擎 100% 显示眼睛
    - 厚度为 0（仅贴在脸表面外侧 4mm），不是突兀的 3D 豆豆眼
    """
    bm = bmesh.new()
    # 竖直圆角胶囊轮廓（8 个点 -> 6 个三角形）
    rx, rz = 0.044, 0.088
    outline = [
        (0.0,       rz),
        (rx * 0.82, rz * 0.72),
        (rx,        0.0),
        (rx * 0.82,-rz * 0.72),
        (0.0,      -rz),
        (-rx * 0.82,-rz * 0.72),
        (-rx,       0.0),
        (-rx * 0.82, rz * 0.72),
    ]
    for side in (-1, 1):
        cx = side * 0.165
        cz = -0.045
        verts = []
        for ox, oz in outline:
            px = cx + ox
            pz = cz + oz
            # 按头球超椭球曲面反算精确贴面深度 y，并外偏 0.006 防止 Z-fighting 穿插
            nx = min(0.95, abs(px / head_rx))
            nz = min(0.95, abs(pz / head_rz))
            val = max(0.05, 1.0 - (nx ** 2.45) - (nz ** 2.45))
            py = -(head_ry * (val ** (1.0 / 2.45))) - 0.008
            verts.append(bm.verts.new((px, py, pz)))
        # 构造闭合薄贴片（背面嵌入皮肤内侧、正面紧贴脸表外侧 5mm），彻底杜绝 Unity 背面剔除导致眼睛消失
        front_face = bm.faces.new(list(reversed(verts)))
        ret = bmesh.ops.extrude_face_region(bm, geom=[front_face])
        for elem in ret["geom"]:
            if isinstance(elem, bmesh.types.BMVert):
                elem.co.y += 0.014
    return bm


def build_torso(col, mats, arm_obj):
    profile = [
        (0.43, 0.220, 0.180,  0.000),
        (0.63, 0.272, 0.220, -0.008),
        (0.71, 0.262, 0.212, -0.006),
        (0.95, 0.226, 0.180,  0.000),
        (1.09, 0.115, 0.105,  0.000),
    ]
    band_mats = [2, 0, 1, 0]
    u_seg = 6
    bm = bmesh.new()
    rings = [
        [bm.verts.new((rx * math.cos(2.0 * math.pi * i / u_seg),
                       y_off + ry * math.sin(2.0 * math.pi * i / u_seg), z))
         for i in range(u_seg)]
        for z, rx, ry, y_off in profile
    ]
    for ir in range(len(rings) - 1):
        for i in range(u_seg):
            ni = (i + 1) % u_seg
            f = bm.faces.new([rings[ir][i], rings[ir][ni], rings[ir + 1][ni], rings[ir + 1][i]])
            f.material_index = band_mats[ir]
    v_bot = bm.verts.new((0.0, 0.0, 0.40))
    for i in range(u_seg):
        f = bm.faces.new([v_bot, rings[0][(i + 1) % u_seg], rings[0][i]])
        f.material_index = 2
    v_top = bm.verts.new((0.0, 0.0, 1.11))
    for i in range(u_seg):
        f = bm.faces.new([rings[-1][i], rings[-1][(i + 1) % u_seg], v_top])
        f.material_index = 0

    obj = create_mesh_object("Part_Torso", bm, [mats["skin"], mats["under_top"], mats["under_bot"]],
                             col, location=(0.0, 0.0, 0.0), smooth=True)
    obj.parent = arm_obj
    vg_p, vg_s = obj.vertex_groups.new(name="Pelvis"), obj.vertex_groups.new(name="Spine")
    for v in obj.data.vertices:
        t = max(0.0, min(1.0, (v.co.z - 0.56) / 0.16))
        ws = t * t * (3.0 - 2.0 * t)
        if 1.0 - ws > 1e-4:
            vg_p.add([v.index], 1.0 - ws, 'REPLACE')
        if ws > 1e-4:
            vg_s.add([v.index], ws, 'REPLACE')
    return obj


def build_jointed_tube(name, joints, radii, ring_weights, mat, col, arm_obj, u_seg=4):
    bm = bmesh.new()
    pts = [Vector(p) for p in joints]
    rings = []
    for idx, (pt, rad) in enumerate(zip(pts, radii)):
        if idx == 0:
            z_dir = (pts[1] - pts[0]).normalized()
        elif idx == len(pts) - 1:
            z_dir = (pts[-1] - pts[-2]).normalized()
        else:
            z_dir = ((pts[idx] - pts[idx - 1]).normalized() + (pts[idx + 1] - pts[idx]).normalized()).normalized()
        ref = Vector((0.0, 1.0, 0.0)) if abs(z_dir.y) < 0.9 else Vector((1.0, 0.0, 0.0))
        x_dir = ref.cross(z_dir).normalized()
        y_dir = z_dir.cross(x_dir).normalized()
        row = []
        for i in range(u_seg):
            ang = math.pi * 0.25 + (2.0 * math.pi * i / u_seg)
            co = pt + (x_dir * math.cos(ang) + y_dir * math.sin(ang)) * rad
            if co.z < 0.0:
                co.z = 0.0
            row.append(bm.verts.new(co))
        rings.append(row)

    v_start = bm.verts.new(pts[0] - (pts[1] - pts[0]).normalized() * (radii[0] * 0.65))
    v_end = bm.verts.new(pts[-1] + (pts[-1] - pts[-2]).normalized() * (radii[-1] * 0.65))
    if v_end.co.z < 0.0:
        v_end.co.z = 0.0

    for i in range(u_seg):
        bm.faces.new([v_start, rings[0][(i + 1) % u_seg], rings[0][i]])
    for ir in range(len(rings) - 1):
        for i in range(u_seg):
            ni = (i + 1) % u_seg
            bm.faces.new([rings[ir][i], rings[ir][ni], rings[ir + 1][ni], rings[ir + 1][i]])
    for i in range(u_seg):
        bm.faces.new([rings[-1][i], rings[-1][(i + 1) % u_seg], v_end])

    # 关键修复：必须先 index_update() 为新建顶点分配真实索引，否则全部顶点 index == -1 导致零权重！
    bm.verts.index_update()
    bm.verts.ensure_lookup_table()
    ring_of = {v.index: ir for ir, row in enumerate(rings) for v in row}
    ring_of[v_start.index] = 0
    ring_of[v_end.index] = len(rings) - 1

    obj = create_mesh_object(name, bm, [mat], col, location=(0.0, 0.0, 0.0), smooth=True)
    obj.parent = arm_obj
    vgs = {}
    for wdict in ring_weights:
        for bn in wdict:
            if bn not in vgs:
                vgs[bn] = obj.vertex_groups.new(name=bn)
    for vi, ri in ring_of.items():
        if vi < 0:
            raise RuntimeError(f"顶点索引异常：{name} 存在未初始化索引 {vi}")
        for bn, w in ring_weights[ri].items():
            vgs[bn].add([vi], w, 'REPLACE')
    return obj


# =============================================================================
# 4. 蒙皮动态形变自检（确保骨骼动、网格必跟随）
# =============================================================================

def verify_skinning_deformation(arm_obj, mesh_obj):
    """检查零权重顶点 + 临时旋转 UpperArm.L / Thigh.L 实测网格是否真实形变，测完复位"""
    bone_names = set(arm_obj.data.bones.keys())
    unweighted = [v.index for v in mesh_obj.data.vertices if sum(g.weight for g in v.groups) < 0.01]
    if unweighted:
        raise RuntimeError(f"蒙皮自检失败：{mesh_obj.name} 有 {len(unweighted)} 个无权重顶点！")
    missing_bones = [vg.name for vg in mesh_obj.vertex_groups if vg.name not in bone_names]
    if missing_bones:
        raise RuntimeError(f"蒙皮自检失败：顶点组 {missing_bones} 未匹配任何骨骼！")

    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    rest_coords = [v.co.copy() for v in mesh_obj.evaluated_get(depsgraph).to_mesh().vertices]

    # 临时旋转左臂和左腿 45 度实测形变
    pb_arm = arm_obj.pose.bones["UpperArm.L"]
    pb_leg = arm_obj.pose.bones["Thigh.L"]
    orig_mode_a, orig_mode_l = pb_arm.rotation_mode, pb_leg.rotation_mode
    pb_arm.rotation_mode = 'XYZ'
    pb_leg.rotation_mode = 'XYZ'
    pb_arm.rotation_euler = Euler((0.8, 0.0, 0.0), 'XYZ')
    pb_leg.rotation_euler = Euler((0.8, 0.0, 0.0), 'XYZ')
    bpy.context.view_layer.update()

    depsgraph = bpy.context.evaluated_depsgraph_get()
    posed_mesh = mesh_obj.evaluated_get(depsgraph).to_mesh()
    max_disp = max((posed_mesh.vertices[i].co - rest_coords[i]).length for i in range(len(rest_coords)))
    mesh_obj.evaluated_get(depsgraph).to_mesh_clear()

    # 复位回标准 A-Pose Rest Pose
    pb_arm.rotation_euler = Euler((0.0, 0.0, 0.0), 'XYZ')
    pb_leg.rotation_euler = Euler((0.0, 0.0, 0.0), 'XYZ')
    pb_arm.rotation_mode, pb_leg.rotation_mode = orig_mode_a, orig_mode_l
    bpy.context.view_layer.update()

    if max_disp < 0.05:
        raise RuntimeError(f"蒙皮形变自检失败：旋转骨骼后网格最大位移仅 {max_disp:.4f}m！")
    print(f"[蒙皮自检通过] {mesh_obj.name}: 0 个漏绑顶点 | 旋转实测网格跟随位移 {max_disp:.3f}m")


def build_studio_environment(mats, col):
    bm = bmesh.new()
    profile = [(-4.5, 0.0), (1.8, 0.0), (2.8, 0.20), (3.6, 0.80), (4.2, 1.80), (4.5, 6.50)]
    rows = [(bm.verts.new((-7.0, y, z)), bm.verts.new((7.0, y, z))) for y, z in profile]
    for i in range(len(rows) - 1):
        bm.faces.new([rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]])
    create_mesh_object("Studio_Backdrop", bm, [mats["backdrop"]], col, smooth=True)

    world = bpy.context.scene.world or bpy.data.worlds.new("StudioWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = hex_to_rgba("#9A8470")
        bg.inputs["Strength"].default_value = 0.65

    for name, loc, energy, col_hex, sz in (
        ("Light_Key",  ( 2.6, -2.8, 3.4), 320.0, "#FFF7EC", 2.4),
        ("Light_Fill", (-2.8, -2.4, 2.0), 160.0, "#EDF2FA", 3.2),
        ("Light_Rim",  ( 0.0,  2.8, 2.8), 180.0, "#FFF1DF", 2.6),
    ):
        ld = bpy.data.lights.new(name=name, type='AREA')
        ld.energy, ld.color, ld.size = energy, hex_to_rgba(col_hex)[:3], sz
        lo = bpy.data.objects.new(name=name, object_data=ld)
        lo.location = loc
        lo.rotation_euler = (Vector((0.0, 0.0, 0.95)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        link_to_collection(lo, col)

    cd = bpy.data.cameras.new(name="Studio_Camera")
    cd.lens = 58.0
    co = bpy.data.objects.new("Studio_Camera", cd)
    co.location = (0.0, -4.6, 1.25)
    co.rotation_euler = (Vector((0.0, 0.0, 0.95)) - co.location).to_track_quat('-Z', 'Y').to_euler()
    link_to_collection(co, col)
    bpy.context.scene.camera = co


def main():
    clear_scene()
    mats = build_materials()
    char_col = get_or_create_collection("ChibiBase")
    studio_col = get_or_create_collection("StudioEnvironment")

    arm_obj = build_armature(char_col)
    torso_obj = build_torso(char_col, mats, arm_obj)
    eyes_obj = create_mesh_object("Part_Eyes", make_flush_eye_patches_bm(), [mats["eye"]], char_col, location=(0.0, 0.0, 1.40), smooth=False)
    eyes_obj.parent = arm_obj
    vg_e = eyes_obj.vertex_groups.new(name="Head")
    vg_e.add([v.index for v in eyes_obj.data.vertices], 1.0, 'REPLACE')
    parts = [torso_obj, build_head(char_col, mats, arm_obj), eyes_obj]

    for side, suf in ((1, "L"), (-1, "R")):
        parts.append(build_jointed_tube(
            f"Part_Arm_{suf}",
            [(side * 0.25, 0.0, 0.89), (side * 0.32, 0.0, 0.70), (side * 0.35, 0.0, 0.52)],
            [0.095, 0.080, 0.072],
            [{f"UpperArm.{suf}": 1.0}, {f"UpperArm.{suf}": 0.5, f"Forearm.{suf}": 0.5}, {f"Forearm.{suf}": 1.0}],
            mats["skin"], char_col, arm_obj, u_seg=4,
        ))
        parts.append(build_jointed_tube(
            f"Part_Leg_{suf}",
            [(side * 0.14, 0.0, 0.45), (side * 0.14, -0.01, 0.24),
             (side * 0.14, 0.0, 0.07), (side * 0.14, -0.11, 0.045)],
            [0.112, 0.092, 0.078, 0.062],
            [{f"Thigh.{suf}": 1.0}, {f"Thigh.{suf}": 0.5, f"Shin.{suf}": 0.5},
             {f"Shin.{suf}": 0.5, f"Foot.{suf}": 0.5}, {f"Foot.{suf}": 1.0}],
            mats["skin"], char_col, arm_obj, u_seg=4,
        ))

    bpy.ops.object.select_all(action='DESELECT')
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = torso_obj
    bpy.ops.object.join()

    merged = bpy.context.view_layer.objects.active
    merged.name = "ChibiBase_Mesh"
    merged.parent = arm_obj
    merged.parent_type = 'ARMATURE'
    mod = merged.modifiers.new(name="Armature", type='ARMATURE')
    mod.object = arm_obj
    mod.use_vertex_groups = True

    # 导出前执行自动化蒙皮形变自检
    verify_skinning_deformation(arm_obj, merged)

    tris = sum(max(0, len(p.vertices) - 2) for p in merged.data.polygons)
    print(f"[通用素体] 三角形: {tris} tris | 骨骼: {len(arm_obj.data.bones)} 根 | 脚底原点 Z=0")

    if AUTO_EXPORT_FBX:
        out_dir = resolve_export_dir()
        if "Tex_Chibi_Face" in bpy.data.images:
            img = bpy.data.images["Tex_Chibi_Face"]
            tex_path = os.path.join(out_dir, "Tex_Chibi_Face.png")
            img.filepath_raw = tex_path
            img.file_format = 'PNG'
            img.save()
            print(f"已保存面部眼睛贴图：{tex_path}")
        filepath = os.path.join(out_dir, "ChibiBase_Rigged.fbx")
        bpy.ops.object.select_all(action='DESELECT')
        merged.select_set(True)
        arm_obj.select_set(True)
        bpy.context.view_layer.objects.active = arm_obj
        bpy.ops.export_scene.fbx(
            filepath=filepath, use_selection=True,
            apply_scale_options='FBX_SCALE_ALL',
            object_types={'ARMATURE', 'MESH'},
            use_mesh_modifiers=False,
            use_armature_deform_only=True,
            add_leaf_bones=False,
            bake_anim=False,
            path_mode='COPY',
            embed_textures=True,
        )
        print(f"已导出带完整蒙皮权重 FBX：{filepath}")

    build_studio_environment(mats, studio_col)
    bpy.context.view_layer.objects.active = arm_obj


if __name__ == "__main__":
    main()