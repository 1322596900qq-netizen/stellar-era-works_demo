"""
【脚本 2/3】《奠基 Foundation》风格 10 位 Q 版村民（5 男 + 5 女，全可动 14 骨骼版）
职责单一：只生成并导出 10 位带骨骼的可动村民 FBX（Villager_M01.fbx ~ Villager_F05.fbx），
         不包含抽稀逻辑；需要无骨骼低面远景版时，直接用脚本 3 批量处理导出的文件夹即可！
兼容 Blender 3.6 / 4.0 / 4.1 / 4.2 / 4.3+
"""

import os
import math
import bpy
import bmesh
from mathutils import Vector, Euler


# =============================================================================
# 0. 用户开关
# =============================================================================

AUTO_EXPORT_FBX = True
SINGLE_EXPORT_ID = None   # None=全部10人，或填 "M01"~"F05" 仅导出单人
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


def create_face_eye_texture(name="Tex_Villager_Face", size=512,
                            skin_hex="#F2B47E", eye_hex="#4A2C22"):
    if name in bpy.data.images:
        return bpy.data.images[name]
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=False)
    img.colorspace_settings.name = 'sRGB'
    sr, sg, sb = hex_to_srgb(skin_hex)
    er, eg, eb = hex_to_srgb(eye_hex)

    eye_centers = ((0.325, 0.425), (0.675, 0.425))
    eye_rx, eye_half_h, aa_px = 0.042, 0.056, 1.8 / size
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


def get_mat(name, hex_color, roughness=0.78, specular=0.16, metallic=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = hex_to_rgba(hex_color)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = specular
        elif "Specular" in bsdf.inputs:
            bsdf.inputs["Specular"].default_value = specular
    return mat


def get_face_mat(face_img):
    name = "Mat_Villager_Face"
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
            bsdf.inputs["Specular IOR Level"].default_value = 0.20
        elif "Specular" in bsdf.inputs:
            bsdf.inputs["Specular"].default_value = 0.20
    return mat


def build_palette():
    face_img = create_face_eye_texture()
    return {
        "face":          get_mat("Mat_Skin",         "#F2B47E", roughness=0.56, specular=0.20),
        "eye":           get_mat("Mat_Eye",          "#3E241B", roughness=0.42, specular=0.25),
        "skin":          get_mat("Mat_Skin",         "#F2B47E", roughness=0.56, specular=0.20),
        "linen":         get_mat("Mat_Linen",        "#ECE1CC", roughness=0.84),
        "white_apron":   get_mat("Mat_WhiteApron",   "#F4EFE6", roughness=0.82),
        "straw":         get_mat("Mat_Straw",        "#D8B36A", roughness=0.88),
        "moss_green":    get_mat("Mat_MossGreen",    "#5A744D", roughness=0.82),
        "sage_green":    get_mat("Mat_SageGreen",    "#6C896C", roughness=0.82),
        "forest_shawl":  get_mat("Mat_ForestShawl",  "#3E5B50", roughness=0.84),
        "russet_red":    get_mat("Mat_RussetRed",    "#A84A3A", roughness=0.80),
        "brick_dress":   get_mat("Mat_BrickDress",   "#B95845", roughness=0.82),
        "ochre":         get_mat("Mat_Ochre",        "#C89340", roughness=0.80),
        "mustard":       get_mat("Mat_Mustard",      "#B88435", roughness=0.82),
        "cobalt":        get_mat("Mat_Cobalt",       "#3B5A87", roughness=0.78),
        "dusty_blue":    get_mat("Mat_DustyBlue",    "#527292", roughness=0.82),
        "slate_pants":   get_mat("Mat_SlatePants",   "#46505E", roughness=0.84),
        "plum":          get_mat("Mat_Plum",         "#7D4E6B", roughness=0.82),
        "charcoal":      get_mat("Mat_Charcoal",     "#423F3D", roughness=0.84),
        "earth_brown":   get_mat("Mat_EarthBrown",   "#5D4535", roughness=0.84),
        "leather":       get_mat("Mat_Leather",      "#543624", roughness=0.68, specular=0.25),
        "boot":          get_mat("Mat_Boot",         "#442C1E", roughness=0.65, specular=0.24),
        "gold_trim":     get_mat("Mat_GoldTrim",     "#D4A34A", roughness=0.55, specular=0.35),
        "steel":         get_mat("Mat_Steel",        "#838E9A", roughness=0.38, specular=0.45, metallic=0.65),
        "hair_brown":    get_mat("Mat_HairBrown",    "#6A4631", roughness=0.78),
        "hair_dark":     get_mat("Mat_HairDark",     "#3A2B24", roughness=0.76),
        "hair_auburn":   get_mat("Mat_HairAuburn",   "#964C34", roughness=0.76),
        "hair_blonde":   get_mat("Mat_HairBlonde",   "#D9AE5B", roughness=0.78),
        "backdrop":      get_mat("Mat_GrassGround",  "#8D9B6E", roughness=0.92, specular=0.04),
    }


def bind_to_bone(obj, arm_obj, bone_name):
    obj.parent = arm_obj
    vg = obj.vertex_groups.new(name=bone_name)
    verts = [v.index for v in obj.data.vertices]
    if verts:
        vg.add(verts, 1.0, 'REPLACE')


def bind_torso_weights(obj, arm_obj, z_split=0.64, blend_half=0.08):
    obj.parent = arm_obj
    vg_p, vg_s = obj.vertex_groups.new(name="Pelvis"), obj.vertex_groups.new(name="Spine")
    for v in obj.data.vertices:
        t = max(0.0, min(1.0, (v.co.z - (z_split - blend_half)) / (2.0 * blend_half)))
        ws = t * t * (3.0 - 2.0 * t)
        if 1.0 - ws > 1e-4:
            vg_p.add([v.index], 1.0 - ws, 'REPLACE')
        if ws > 1e-4:
            vg_s.add([v.index], ws, 'REPLACE')


def create_mesh_object(name, bm, mat, col, location=(0, 0, 0), rotation=(0, 0, 0), smooth=True):
    mesh = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location, obj.rotation_euler = location, rotation
    if mat is not None:
        obj.data.materials.append(mat)
    for poly in obj.data.polygons:
        poly.use_smooth = smooth
    link_to_collection(obj, col)
    return obj


# =============================================================================
# 2. 几何构造器（一体化块面发型 + 500 面基底部件）
# =============================================================================

def sgn_pow(val, exp):
    return 0.0 if abs(val) < 1e-8 else math.copysign(abs(val) ** exp, val)


def make_round_head_bm(rx=0.41, ry=0.37, rz=0.36):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=7, radius=1.0)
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
                loop[uv_layer].uv = (max(0.02, min(0.98, 0.5 + co.x / uv_sx)),
                                     max(0.02, min(0.98, 0.5 + co.z / uv_sz)))
            else:
                loop[uv_layer].uv = (0.04, 0.04)
    return bm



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


def make_sculpted_hair_bm(style="short", under_hat=False):
    bm = bmesh.new()
    u_steps, v_rings = 12, 4
    rx = 0.458 if under_hat else 0.478
    ry = 0.420 if under_hat else 0.440
    rz = 0.402 if under_hat else 0.420

    def hairline_elev(phi):
        d_front = abs(math.atan2(math.sin(phi + math.pi * 0.5), math.cos(phi + math.pi * 0.5)))
        if d_front < 1.05:
            if style == "parted":
                return 0.24 - 0.14 * math.sin(d_front * 2.6)
            return 0.17 - 0.14 * math.cos(d_front * 3.0)
        t_back = min(1.0, (d_front - 1.05) / (math.pi - 1.05))
        if style in ("bob", "braids"):
            return -0.22 - 0.28 * t_back
        if style == "bun":
            return -0.10 - 0.16 * t_back
        return -0.12 - 0.22 * t_back

    v_top = bm.verts.new((0.0, 0.0, rz))
    rings = []
    for ir in range(1, v_rings + 1):
        t = ir / v_rings
        row = []
        for iu in range(u_steps):
            phi = -math.pi * 0.5 + (2.0 * math.pi * iu / u_steps)
            elev = math.pi * 0.5 * (1.0 - t) + hairline_elev(phi) * t
            puff = 1.0 + (0.045 if not under_hat else 0.015) * math.sin(math.pi * t)
            d_front = abs(math.atan2(math.sin(phi + math.pi * 0.5), math.cos(phi + math.pi * 0.5)))
            r_hor = math.cos(elev) * puff + (0.045 if d_front < 1.05 and t > 0.7 else 0.0)
            row.append(bm.verts.new((rx * r_hor * math.cos(phi), ry * r_hor * math.sin(phi), rz * math.sin(elev))))
        rings.append(row)

    for iu in range(u_steps):
        bm.faces.new([v_top, rings[0][iu], rings[0][(iu + 1) % u_steps]])
    for ir in range(len(rings) - 1):
        for iu in range(u_steps):
            nu = (iu + 1) % u_steps
            bm.faces.new([rings[ir][iu], rings[ir + 1][iu], rings[ir + 1][nu], rings[ir][nu]])
    inner_ring = [bm.verts.new((v.co.x * 0.86, v.co.y * 0.86, v.co.z + 0.025)) for v in rings[-1]]
    for iu in range(u_steps):
        nu = (iu + 1) % u_steps
        bm.faces.new([rings[-1][iu], inner_ring[iu], inner_ring[nu], rings[-1][nu]])
    return bm


def make_capsule_between_bm(p_start, p_end, r_start, r_end, u_segments=5):
    p0, p1 = Vector(p_start), Vector(p_end)
    axis = p1 - p0
    z_dir = axis.normalized() if axis.length > 1e-5 else Vector((0.0, 0.0, 1.0))
    ref = Vector((0.0, 1.0, 0.0)) if abs(z_dir.y) < 0.9 else Vector((1.0, 0.0, 0.0))
    x_dir = ref.cross(z_dir).normalized()
    y_dir = z_dir.cross(x_dir).normalized()

    bm = bmesh.new()
    rings = [
        [bm.verts.new(p0 + (x_dir * math.cos(2.0 * math.pi * i / u_segments)
                            + y_dir * math.sin(2.0 * math.pi * i / u_segments)) * r_start)
         for i in range(u_segments)],
        [bm.verts.new(p1 + (x_dir * math.cos(2.0 * math.pi * i / u_segments)
                            + y_dir * math.sin(2.0 * math.pi * i / u_segments)) * r_end)
         for i in range(u_segments)],
    ]
    v_bot = bm.verts.new(p0 - z_dir * r_start)
    v_top = bm.verts.new(p1 + z_dir * r_end)
    for i in range(u_segments):
        ni = (i + 1) % u_segments
        bm.faces.new([v_bot, rings[0][ni], rings[0][i]])
        bm.faces.new([rings[0][i], rings[0][ni], rings[1][ni], rings[1][i]])
        bm.faces.new([rings[1][i], rings[1][ni], v_top])
    return bm


def make_lathe_bm(profile, u_segments=8, cap_bottom=True, cap_top=True):
    bm = bmesh.new()
    rings = [
        [bm.verts.new((rx * math.cos(2.0 * math.pi * i / u_segments),
                       y_off + ry * math.sin(2.0 * math.pi * i / u_segments), z))
         for i in range(u_segments)]
        for z, rx, ry, y_off in profile
    ]
    for ir in range(len(rings) - 1):
        for i in range(u_segments):
            ni = (i + 1) % u_segments
            bm.faces.new([rings[ir][i], rings[ir][ni], rings[ir + 1][ni], rings[ir + 1][i]])
    if cap_bottom:
        v_bot = bm.verts.new((0.0, profile[0][3], profile[0][0] - 0.02))
        for i in range(u_segments):
            bm.faces.new([v_bot, rings[0][(i + 1) % u_segments], rings[0][i]])
    if cap_top:
        v_top = bm.verts.new((0.0, profile[-1][3], profile[-1][0] + 0.02))
        for i in range(u_segments):
            bm.faces.new([rings[-1][i], rings[-1][(i + 1) % u_segments], v_top])
    return bm


def make_box_bm(sx, sy, sz):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    return bm


# =============================================================================
# 3. 14 根可动骨骼 & 服饰配件
# =============================================================================

def build_armature(name, col, location):
    arm_data = bpy.data.armatures.new(f"{name}_Data")
    arm_data.display_type = 'OCTAHEDRAL'
    arm_obj = bpy.data.objects.new(name, arm_data)
    arm_obj.location = location
    arm_obj.show_in_front = True
    link_to_collection(arm_obj, col)

    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')

    def add_bone(bn, head, tail, parent=None, connect=False):
        b = arm_data.edit_bones.new(bn)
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
        b_ua = add_bone(f"UpperArm.{suf}", (side * 0.27, 0.0, 0.89), (side * 0.33, 0.0, 0.70), parent=b_spine)
        add_bone(f"Forearm.{suf}",         (side * 0.33, 0.0, 0.70), (side * 0.36, 0.0, 0.52), parent=b_ua, connect=True)
        b_th = add_bone(f"Thigh.{suf}", (side * 0.145,  0.00, 0.44), (side * 0.145, -0.01, 0.25), parent=b_pelvis)
        b_sh = add_bone(f"Shin.{suf}",  (side * 0.145, -0.01, 0.25), (side * 0.145,  0.00, 0.09), parent=b_th, connect=True)
        add_bone(f"Foot.{suf}",         (side * 0.145,  0.00, 0.09), (side * 0.145, -0.15, 0.05), parent=b_sh, connect=True)

    bpy.ops.object.mode_set(mode='OBJECT')
    return arm_obj


def add_hair(parts, arm_obj, col, mat, style="short", under_hat=False):
    obj = create_mesh_object("Hair_Main", make_sculpted_hair_bm(style, under_hat), mat, col,
                             location=(0.0, 0.0, 1.40), smooth=False)
    bind_to_bone(obj, arm_obj, "Head")
    parts.append(obj)
    if style == "bun":
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.145)
        bobj = create_mesh_object("Hair_Bun", bm, mat, col, location=(0.0, 0.40, 1.50), smooth=False)
        bind_to_bone(bobj, arm_obj, "Head")
        parts.append(bobj)
    elif style == "braids":
        for side in (-1, 1):
            bm = make_capsule_between_bm((side * 0.37, 0.04, 1.38), (side * 0.40, -0.02, 1.04), 0.088, 0.065)
            bobj = create_mesh_object(f"Hair_Braid_{side}", bm, mat, col, smooth=False)
            bind_to_bone(bobj, arm_obj, "Head")
            parts.append(bobj)


def add_headgear(parts, arm_obj, col, mat, style):
    if style == "straw_hat":
        bm = make_lathe_bm([(1.60, 0.74, 0.70, 0.0), (1.65, 0.46, 0.44, 0.0), (1.88, 0.34, 0.32, 0.0)])
        obj = create_mesh_object("Hat_Straw", bm, mat, col, rotation=(-0.05, 0.0, 0.0), smooth=False)
    elif style == "beanie":
        bm = make_lathe_bm([(1.56, 0.47, 0.43, 0.01), (1.71, 0.43, 0.40, 0.03), (1.94, 0.09, 0.09, 0.13)], cap_bottom=False)
        obj = create_mesh_object("Hat_Beanie", bm, mat, col, smooth=False)
    elif style == "worker_cap":
        bm = make_lathe_bm([(1.58, 0.47, 0.44, 0.01), (1.71, 0.51, 0.47, 0.02), (1.82, 0.34, 0.32, 0.02)], cap_bottom=False)
        obj = create_mesh_object("Hat_Worker", bm, mat, col, rotation=(-0.04, 0.0, 0.0), smooth=False)
    elif style == "kettle_helmet":
        bm = make_lathe_bm([(1.57, 0.63, 0.59, 0.0), (1.63, 0.46, 0.43, 0.0), (1.91, 0.15, 0.15, 0.0)])
        obj = create_mesh_object("Hat_Helmet", bm, mat, col, smooth=False)
    elif style == "wimple":
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=6, radius=1.0)
        bmesh.ops.scale(bm, vec=(0.49, 0.46, 0.44), verts=bm.verts)
        dv = [v for v in bm.verts if v.co.y < -0.14 and abs(v.co.x) < 0.36 and v.co.z < 0.16]
        if dv:
            bmesh.ops.delete(bm, geom=dv, context='VERTS')
        obj = create_mesh_object("Hat_Wimple", bm, mat, col, location=(0.0, 0.04, 1.43), smooth=False)
    elif style == "bonnet":
        bm = make_lathe_bm([(1.59, 0.55, 0.49, 0.02), (1.69, 0.46, 0.42, 0.03), (1.83, 0.34, 0.32, 0.04)])
        obj = create_mesh_object("Hat_Bonnet", bm, mat, col, rotation=(0.10, 0.0, 0.0), smooth=False)
    else:  # hood_shawl
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=6, radius=1.0)
        bmesh.ops.scale(bm, vec=(0.50, 0.48, 0.45), verts=bm.verts)
        dv = [v for v in bm.verts if v.co.y < -0.15 and abs(v.co.x) < 0.37 and v.co.z < 0.17]
        if dv:
            bmesh.ops.delete(bm, geom=dv, context='VERTS')
        obj = create_mesh_object("Hat_Hood", bm, mat, col, location=(0.0, 0.05, 1.43), smooth=False)
        shawl = create_mesh_object("Shawl_Collar",
                                   make_lathe_bm([(0.80, 0.34, 0.27, 0.01), (0.95, 0.28, 0.23, 0.0), (1.03, 0.18, 0.16, 0.0)],
                                                 cap_bottom=False, cap_top=False),
                                   mat, col, smooth=False)
        bind_to_bone(shawl, arm_obj, "Spine")
        parts.append(shawl)

    bind_to_bone(obj, arm_obj, "Head")
    parts.append(obj)


def add_outfit_extras(parts, arm_obj, col, spec, pal):
    if spec.get("belt"):
        belt = create_mesh_object("Outfit_Belt",
                                  make_lathe_bm([(0.55, 0.282, 0.232, -0.008), (0.63, 0.280, 0.230, -0.008)],
                                                cap_bottom=False, cap_top=False),
                                  pal[spec["belt"]], col, smooth=False)
        bind_to_bone(belt, arm_obj, "Pelvis")
        bk = create_mesh_object("Outfit_Buckle", make_box_bm(0.11, 0.04, 0.09), pal["gold_trim"], col,
                                location=(0.0, -0.24, 0.59), smooth=False)
        bind_to_bone(bk, arm_obj, "Pelvis")
        parts.extend([belt, bk])

    if spec.get("tunic_skirt"):
        hem = create_mesh_object("Outfit_TunicHem",
                                 make_lathe_bm([(0.34, 0.315, 0.255, -0.004), (0.57, 0.275, 0.225, -0.008)],
                                               cap_bottom=False, cap_top=False),
                                 pal[spec["tunic_skirt"]], col, smooth=False)
        bind_to_bone(hem, arm_obj, "Pelvis")
        parts.append(hem)

    if spec.get("dress_skirt"):
        sk = create_mesh_object("Outfit_DressSkirt",
                                make_lathe_bm([(0.14, 0.385, 0.325, 0.0), (0.36, 0.325, 0.270, -0.004),
                                               (0.59, 0.278, 0.228, -0.008)], cap_bottom=False, cap_top=False),
                                pal[spec["dress_skirt"]], col, smooth=False)
        bind_to_bone(sk, arm_obj, "Pelvis")
        parts.append(sk)

    if spec.get("apron"):
        style, mk = spec["apron"]
        if style == "full":
            ap = create_mesh_object("Outfit_Apron", make_box_bm(0.28, 0.035, 0.54), pal[mk], col,
                                    location=(0.0, -0.235, 0.62), rotation=(0.10, 0.0, 0.0), smooth=False)
            bind_torso_weights(ap, arm_obj)
        else:
            ap = create_mesh_object("Outfit_HalfApron", make_box_bm(0.29, 0.035, 0.38), pal[mk], col,
                                    location=(0.0, -0.285, 0.37), rotation=(0.24, 0.0, 0.0), smooth=False)
            bind_to_bone(ap, arm_obj, "Pelvis")
        parts.append(ap)

    if spec.get("pouch"):
        pch = create_mesh_object("Outfit_Pouch", make_box_bm(0.11, 0.13, 0.14), pal[spec["pouch"]], col,
                                 location=(0.28, -0.04, 0.49), rotation=(0.0, -0.18, 0.0), smooth=False)
        bind_to_bone(pch, arm_obj, "Pelvis")
        parts.append(pch)


# =============================================================================
# 4. 10 位村民清单
# =============================================================================

VILLAGER_SPECS = [
    {"id": "M01", "title": "农夫", "pos": (-3.6, -0.5, 0.0),
     "torso": "moss_green", "uarm": "moss_green", "farm": "skin", "thigh": "earth_brown", "shin": "earth_brown", "foot": "boot",
     "hair": ("short", "hair_brown"), "headgear": ("straw_hat", "straw"), "belt": "leather", "tunic_skirt": "moss_green"},
    {"id": "M02", "title": "伐木工", "pos": (-1.8, -0.5, 0.0),
     "torso": "russet_red", "uarm": "linen", "farm": "linen", "thigh": "charcoal", "shin": "charcoal", "foot": "boot",
     "hair": ("short", "hair_auburn"), "headgear": ("beanie", "russet_red"), "beard": "hair_auburn", "belt": "leather", "tunic_skirt": "russet_red"},
    {"id": "M03", "title": "铁匠", "pos": (0.0, -0.5, 0.0),
     "torso": "charcoal", "uarm": "charcoal", "farm": "skin", "thigh": "slate_pants", "shin": "slate_pants", "foot": "boot",
     "hair": ("parted", "hair_dark"), "belt": "leather", "apron": ("full", "leather")},
    {"id": "M04", "title": "木匠", "pos": (1.8, -0.5, 0.0),
     "torso": "ochre", "uarm": "ochre", "farm": "linen", "thigh": "slate_pants", "shin": "slate_pants", "foot": "boot",
     "hair": ("short", "hair_brown"), "headgear": ("worker_cap", "ochre"), "belt": "leather", "tunic_skirt": "ochre", "pouch": "leather"},
    {"id": "M05", "title": "村卫兵", "pos": (3.6, -0.5, 0.0),
     "torso": "cobalt", "uarm": "linen", "farm": "steel", "thigh": "charcoal", "shin": "charcoal", "foot": "boot",
     "hair": ("short", "hair_dark"), "headgear": ("kettle_helmet", "steel"), "belt": "leather", "tunic_skirt": "cobalt"},
    {"id": "F01", "title": "采集农妇", "pos": (-3.6, 1.3, 0.0),
     "torso": "brick_dress", "uarm": "linen", "farm": "skin", "thigh": "earth_brown", "shin": "skin", "foot": "boot",
     "hair": ("bob", "hair_brown"), "headgear": ("wimple", "linen"), "belt": "leather", "dress_skirt": "brick_dress", "apron": ("half", "linen")},
    {"id": "F02", "title": "面包师", "pos": (-1.8, 1.3, 0.0),
     "torso": "sage_green", "uarm": "white_apron", "farm": "skin", "thigh": "earth_brown", "shin": "skin", "foot": "boot",
     "hair": ("bun", "hair_auburn"), "belt": "leather", "dress_skirt": "sage_green", "apron": ("half", "white_apron")},
    {"id": "F03", "title": "织布女工", "pos": (0.0, 1.3, 0.0),
     "torso": "dusty_blue", "uarm": "dusty_blue", "farm": "skin", "thigh": "slate_pants", "shin": "skin", "foot": "boot",
     "hair": ("braids", "hair_blonde"), "belt": "gold_trim", "dress_skirt": "dusty_blue"},
    {"id": "F04", "title": "牧羊女", "pos": (1.8, 1.3, 0.0),
     "torso": "linen", "uarm": "linen", "farm": "skin", "thigh": "earth_brown", "shin": "skin", "foot": "boot",
     "hair": ("bob", "hair_brown"), "headgear": ("bonnet", "straw"), "belt": "leather", "dress_skirt": "plum"},
    {"id": "F05", "title": "草药师", "pos": (3.6, 1.3, 0.0),
     "torso": "mustard", "uarm": "mustard", "farm": "skin", "thigh": "earth_brown", "shin": "skin", "foot": "boot",
     "hair": ("bob", "hair_dark"), "headgear": ("hood_shawl", "forest_shawl"), "belt": "leather", "dress_skirt": "mustard", "pouch": "leather"},
]


def build_villager(spec, pal, col, location):
    vid = spec["id"]
    arm_obj = build_armature(f"Villager_{vid}_Rig", col, location=location)
    parts = []

    torso_obj = create_mesh_object(
        f"{vid}_Torso",
        make_lathe_bm([(0.43, 0.220, 0.180, 0.0), (0.55, 0.270, 0.220, -0.009),
                       (0.71, 0.260, 0.210, -0.007), (0.89, 0.236, 0.188, 0.0), (1.01, 0.130, 0.118, 0.0)]),
        pal[spec["torso"]], col, location=(0.0, 0.0, 0.0), smooth=True
    )
    bind_torso_weights(torso_obj, arm_obj)
    parts.append(torso_obj)

    head_obj = create_mesh_object(f"{vid}_Head", make_round_head_bm(), pal["face"], col, location=(0.0, 0.0, 1.40), smooth=True)
    bind_to_bone(head_obj, arm_obj, "Head")
    parts.append(head_obj)

    eyes_obj = create_mesh_object(f"{vid}_Eyes", make_flush_eye_patches_bm(), pal["eye"], col, location=(0.0, 0.0, 1.40), smooth=False)
    bind_to_bone(eyes_obj, arm_obj, "Head")
    parts.append(eyes_obj)

    neck_obj = create_mesh_object(f"{vid}_Neck", make_capsule_between_bm((0, 0, 0.96), (0, 0, 1.10), 0.118, 0.108, 6),
                                  pal["skin"], col, smooth=True)
    bind_to_bone(neck_obj, arm_obj, "Spine")
    parts.append(neck_obj)

    for side, suf in ((1, "L"), (-1, "R")):
        for bname, bm, mk in (
            (f"UpperArm.{suf}", make_capsule_between_bm((side*0.27, 0, 0.89), (side*0.33, 0, 0.70), 0.090, 0.078), spec["uarm"]),
            (f"Forearm.{suf}",  make_capsule_between_bm((side*0.33, 0, 0.70), (side*0.36, 0, 0.52), 0.076, 0.070), spec["farm"]),
            (f"Thigh.{suf}",    make_capsule_between_bm((side*0.145, 0, 0.44), (side*0.145, -0.01, 0.25), 0.116, 0.100), spec["thigh"]),
            (f"Shin.{suf}",     make_capsule_between_bm((side*0.145, -0.01, 0.25), (side*0.145, 0, 0.09), 0.096, 0.084), spec["shin"]),
        ):
            o = create_mesh_object(f"{vid}_{bname}", bm, pal[mk], col, smooth=True)
            bind_to_bone(o, arm_obj, bname)
            parts.append(o)

        fbm = bmesh.new()
        bmesh.ops.create_uvsphere(fbm, u_segments=5, v_segments=4, radius=1.0)
        bmesh.ops.scale(fbm, vec=(0.094, 0.135, 0.062), verts=fbm.verts)
        for v in fbm.verts:
            if v.co.z < -0.048:
                v.co.z = -0.048
        ft = create_mesh_object(f"{vid}_Foot_{suf}", fbm, pal[spec["foot"]], col, location=(side*0.145, -0.045, 0.048), smooth=True)
        bind_to_bone(ft, arm_obj, f"Foot.{suf}")
        parts.append(ft)

    if "hair" in spec:
        add_hair(parts, arm_obj, col, pal[spec["hair"][1]], style=spec["hair"][0], under_hat=("headgear" in spec))
    if "headgear" in spec:
        add_headgear(parts, arm_obj, col, pal[spec["headgear"][1]], style=spec["headgear"][0])
    if "beard" in spec:
        bd = create_mesh_object("Beard", make_box_bm(0.30, 0.13, 0.14), pal[spec["beard"]], col,
                                location=(0.0, -0.32, 1.14), rotation=(0.24, 0.0, 0.0), smooth=False)
        bind_to_bone(bd, arm_obj, "Head")
        parts.append(bd)
    add_outfit_extras(parts, arm_obj, col, spec, pal)

    bpy.ops.object.select_all(action='DESELECT')
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = torso_obj
    bpy.ops.object.join()

    merged = bpy.context.view_layer.objects.active
    merged.name = f"Villager_{vid}_Mesh"
    merged.parent = arm_obj
    merged.parent_type = 'ARMATURE'
    mod = merged.modifiers.new(name="Armature", type='ARMATURE')
    mod.object = arm_obj
    mod.use_vertex_groups = True

    # 蒙皮形变自检：确认无漏绑顶点且旋转骨骼时网格真实跟随
    unweighted = [v.index for v in merged.data.vertices if sum(g.weight for g in v.groups) < 0.01]
    if unweighted:
        raise RuntimeError(f"[{vid}] 存在 {len(unweighted)} 个无权重顶点！")
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    rest_co = [v.co.copy() for v in merged.evaluated_get(dg).to_mesh().vertices]
    pb = arm_obj.pose.bones["UpperArm.L"]
    orig_rm = pb.rotation_mode
    pb.rotation_mode = 'XYZ'
    pb.rotation_euler = Euler((0.8, 0.0, 0.0), 'XYZ')
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    pm = merged.evaluated_get(dg).to_mesh()
    max_d = max((pm.vertices[i].co - rest_co[i]).length for i in range(len(rest_co)))
    merged.evaluated_get(dg).to_mesh_clear()
    pb.rotation_euler = Euler((0.0, 0.0, 0.0), 'XYZ')
    pb.rotation_mode = orig_rm
    bpy.context.view_layer.update()
    if max_d < 0.05:
        raise RuntimeError(f"[{vid}] 蒙皮形变自检失败（最大位移 {max_d:.4f}m）！")

    tris = sum(max(0, len(p.vertices) - 2) for p in merged.data.polygons)
    print(f"[{vid} {spec['title']}] 三角形: {tris:4d} tris | 骨骼: {len(arm_obj.data.bones)} 根")
    return arm_obj, merged


def export_rigged_fbx(filepath, mesh_obj, arm_obj):
    orig = arm_obj.location.copy()
    arm_obj.location = Vector((0.0, 0.0, 0.0))
    bpy.context.view_layer.update()

    bpy.ops.object.select_all(action='DESELECT')
    mesh_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.export_scene.fbx(
        filepath=filepath, use_selection=True,
        apply_scale_options='FBX_SCALE_ALL',
        object_types={'ARMATURE', 'MESH'},
        use_mesh_modifiers=False, use_armature_deform_only=True,
        add_leaf_bones=False, bake_anim=False,
        path_mode='COPY', embed_textures=True,
    )
    arm_obj.location = orig
    bpy.context.view_layer.update()


def build_studio_environment(pal, col, single_mode=False):
    bm = bmesh.new()
    profile = [(-6.0, 0.0), (4.0, 0.0), (5.2, 0.25), (6.4, 1.2), (7.2, 3.0), (7.2, 8.5)]
    rows = [(bm.verts.new((-11.0, y, z)), bm.verts.new((11.0, y, z))) for y, z in profile]
    for i in range(len(rows) - 1):
        bm.faces.new([rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]])
    create_mesh_object("Studio_Backdrop", bm, pal["backdrop"], col, smooth=True)

    world = bpy.context.scene.world or bpy.data.worlds.new("VillageWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = hex_to_rgba("#A8B9C7")
        bg.inputs["Strength"].default_value = 0.65

    for name, loc, energy, col_hex, sz in (
        ("Light_Sun",  ( 4.5, -5.0, 6.2), 850.0, "#FFF5E0", 4.5),
        ("Light_Fill", (-5.0, -3.5, 3.2), 320.0, "#DDE9F8", 5.0),
        ("Light_Rim",  ( 0.0,  5.0, 4.5), 360.0, "#FFEED4", 5.0),
    ):
        ld = bpy.data.lights.new(name=name, type='AREA')
        ld.energy, ld.color, ld.size = energy, hex_to_rgba(col_hex)[:3], sz
        lo = bpy.data.objects.new(name=name, object_data=ld)
        lo.location = loc
        lo.rotation_euler = (Vector((0.0, 0.4, 1.0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        link_to_collection(lo, col)

    cd = bpy.data.cameras.new(name="Village_Camera")
    co = bpy.data.objects.new("Village_Camera", cd)
    if single_mode:
        cd.lens, co.location, tgt = 58.0, (0.0, -4.8, 1.35), Vector((0.0, 0.0, 0.96))
    else:
        cd.lens, co.location, tgt = 42.0, (0.0, -8.8, 3.35), Vector((0.0, 0.45, 0.92))
    co.rotation_euler = (tgt - Vector(co.location)).to_track_quat('-Z', 'Y').to_euler()
    link_to_collection(co, col)
    bpy.context.scene.camera = co


def main():
    clear_scene()
    pal = build_palette()
    v_col = get_or_create_collection("Villagers_Rigged")
    s_col = get_or_create_collection("StudioEnvironment")
    out_dir = resolve_export_dir() if AUTO_EXPORT_FBX else None
    if AUTO_EXPORT_FBX and out_dir and "Tex_Villager_Face" in bpy.data.images:
        img = bpy.data.images["Tex_Villager_Face"]
        tex_path = os.path.join(out_dir, "Tex_Villager_Face.png")
        img.filepath_raw = tex_path
        img.file_format = 'PNG'
        img.save()
        print(f"已保存面部眼睛贴图：{tex_path}")

    specs = VILLAGER_SPECS if SINGLE_EXPORT_ID is None else [s for s in VILLAGER_SPECS if s["id"] == SINGLE_EXPORT_ID]
    single_mode = (SINGLE_EXPORT_ID is not None)

    last_arm = None
    for spec in specs:
        pos = (0.0, 0.0, 0.0) if single_mode else spec["pos"]
        arm_obj, mesh_obj = build_villager(spec, pal, v_col, pos)
        last_arm = arm_obj
        if AUTO_EXPORT_FBX and out_dir:
            export_rigged_fbx(os.path.join(out_dir, f"Villager_{spec['id']}.fbx"), mesh_obj, arm_obj)

    build_studio_environment(pal, s_col, single_mode=single_mode)
    if last_arm:
        bpy.context.view_layer.objects.active = last_arm
    if AUTO_EXPORT_FBX and out_dir:
        print(f"\n10 位可动村民 FBX 导出完成：{out_dir}")


if __name__ == "__main__":
    main()