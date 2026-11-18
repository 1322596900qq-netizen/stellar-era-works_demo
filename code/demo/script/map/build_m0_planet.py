# -*- coding: utf-8 -*-
"""M0 Little Planet — Round I1f (H4 + I1e spacing + ridge_block shape fix)
Temporarily diameter 4km ⇒ RADIUS=2000 m.
Large soft vertex-color blocks: light green / dark green / sand yellow.
Water from seedable spherical hydrology field/mask (not ellipse lottery).
F2 lake method: carve basins + projected water + shore only on Land VC (no sand mesh).
I1f mountains locked; Round I2e forests coverage-fill ON (scatter assets + L4 distribution).
Round H4 water kept. Real-scale trees (crown <=5m).
clouds-i1: seedable procedural soft puffs; grass-i1: plains cluster cover (not tree assets / not hard ellipse stamps). Eevee.
"""
import bpy
import bmesh
import math
import json
import os
import random
import shutil
import sys
import time
from mathutils import Vector

# stellar-era-works：脚本在 code/demo/script/map；素材仍读 little-planet resources
SCRIPTS_DIR_BOOT = os.path.dirname(os.path.abspath(__file__))
if SCRIPTS_DIR_BOOT not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR_BOOT)
import hydrology_m0
import mountains_m0
import forests_m0
import poles_m0
# clouds script deprecated → code/demo/废弃/clouds_m0.py (ugly / unused at planet scale)
clouds_m0 = None
try:
    import importlib.util
    _cloud_path = os.path.normpath(os.path.join(SCRIPTS_DIR_BOOT, "..", "..", "废弃", "clouds_m0.py"))
    if os.path.isfile(_cloud_path):
        _spec = importlib.util.spec_from_file_location("clouds_m0_deprecated", _cloud_path)
        clouds_m0 = importlib.util.module_from_spec(_spec)
        _spec.loader.exec_module(clouds_m0)
except Exception as _cloud_imp_e:
    print("CLOUDS_IMPORT_SKIP", _cloud_imp_e, flush=True)
# 草已迁到 code/demo/废弃/grass_m0.py（宇宙尺度不铺草）
try:
    _废弃 = os.path.normpath(os.path.join(SCRIPTS_DIR_BOOT, "..", "..", "废弃"))
    if _废弃 not in sys.path:
        sys.path.append(_废弃)
    import grass_m0  # optional
except Exception:
    grass_m0 = None

# 环境变量可覆盖：LP_RADIUS 星球半径(m)、LP_MAP 地图档案名、LP_SUFFIX 输出文件名后缀
RADIUS = float(os.environ.get("LP_RADIUS", "1000.0"))  # 直径 2 km
GEO = RADIUS / 2000.0  # 地貌级米制比例（湖/山尺寸与间距）；树木等道具不乘 GEO
MAP_NAME = os.environ.get("LP_MAP", "v1_default")
SUF = os.environ.get("LP_SUFFIX", "")
ENABLE_FORESTS = True  # I2e: coverage fill + resource R
# Default OFF — cloud puffs look bad at planet scale; set LP_SKIP_CLOUDS=0 to force on
ENABLE_CLOUDS = os.environ.get("LP_SKIP_CLOUDS", "1") != "1" and clouds_m0 is not None
# 默认关草；仅当显式 LP_ENABLE_GRASS=1 且 grass_m0 可导入时开启
ENABLE_GRASS = os.environ.get("LP_ENABLE_GRASS", "0") == "1" and grass_m0 is not None
# 城建 demo：树冠真实感约 4–8 m（原 pine 12–22，默认再乘 0.45）
TREE_SCALE = float(os.environ.get("LP_TREE_SCALE", "0.45"))
# 珊瑚/海星可视缩放：直径 2km 轨道预览下 1m 道具看不见，默认放大便于验收
# Match little-planet christmas-gift reef prop size (1.0). Oversized 3.5 was R=1000 trial only.
REEF_SCALE = float(os.environ.get("LP_REEF_SCALE", "1.0"))

def progress(pct, phase, detail=""):
    """机器可读进度行：PROGRESS 42% |||||..... phase detail"""
    pct = max(0, min(100, int(pct)))
    filled = pct // 5
    bar = "#" * filled + "-" * (20 - filled)
    extra = (" " + str(detail)) if detail else ""
    print("PROGRESS %d%% [%s] %s%s" % (pct, bar, phase, extra), flush=True)
# 强制补一座山："lat,lon,base_r_m,height_m"（用于把山放到指定位置）
FIXED_MNT = os.environ.get("LP_FIXED_MOUNTAIN", "")
# 河流路径："lat,lon;lat,lon;..."（按顺序连接，自动贴地生成水面带）；"auto" = 程序化蜿蜒生成
RIVER_SPEC = os.environ.get("LP_RIVER", "")
# auto 河流终点（河口，Z-up 经纬度）
RIVER_END = os.environ.get("LP_RIVER_END", "")
# 极地冰盖：极冠的张角（度，从北极点算起；60 ≈ 冰原覆盖星球一半）；-1 = 按主题默认
ICE_CAP_DEG = float(os.environ.get("LP_ICE_CAP_DEG", "-1"))
# 相机轴（Z-up 经纬度，覆盖原来硬编码的朝向）
CAM_A_SPEC = os.environ.get("LP_CAM_A", "")
CAM_B_SPEC = os.environ.get("LP_CAM_B", "")
# 主洋面质心目标（Z-up 经纬度）；留空则沿用历史 la/lo 推导
OCEAN_TARGET = os.environ.get("LP_OCEAN_TARGET", "")

SEW_ROOT = os.environ.get("SEW_ROOT", r"C:\gitcode\stellar-era-works")
LP_ROOT = os.environ.get("LP_ROOT", r"C:\gitcode\little-planet")
ROOT_DIR = LP_ROOT  # 树/草/地图等资源仍来自小小星球
ART_DIR = os.path.join(SEW_ROOT, "art", "generated")
SCRIPTS_DIR = SCRIPTS_DIR_BOOT
RES_BLEND_DIR = os.path.join(LP_ROOT, "resources", "blender", "m0_planet")
RES_FBX_DIR = os.path.join(SEW_ROOT, "resource", "探索")  # 导出 FBX 统一落这里，避免 Blender/Unity 源不一致
RES_PREV_DIR = os.path.join(SEW_ROOT, "art", "generated")
RES_TREE_DIR = os.path.join(LP_ROOT, "resources", "models", "trees")
RES_MAP_DIR = os.path.join(LP_ROOT, "resources", "maps", MAP_NAME)
RES_GRASS_DIR = os.path.join(LP_ROOT, "resources", "models", "grass")
DL_DIR = os.path.join(SEW_ROOT, "temp")
GROKBOT_DIR = r"C:\Users\lenovo\.grokbot"

os.makedirs(ART_DIR, exist_ok=True)
os.makedirs(RES_FBX_DIR, exist_ok=True)
os.makedirs(DL_DIR, exist_ok=True)

OUT_BLEND = os.path.join(ART_DIR, "m0_little_planet%s.blend" % SUF)
OUT_FBX = os.path.join(ART_DIR, "m0_little_planet%s.fbx" % SUF)
PREVIEW_A = os.path.join(ART_DIR, "preview_a%s.png" % SUF)
PREVIEW_B = os.path.join(ART_DIR, "preview_b%s.png" % SUF)
PREVIEW_C = os.path.join(ART_DIR, "preview_c%s.png" % SUF)
PREVIEW_POLE = os.path.join(ART_DIR, "preview_pole%s.png" % SUF)

PALETTE = {
    "grass_light": (0.42, 0.64, 0.26, 1.0),   # 浅绿草甸
    "grass_dark": (0.10, 0.32, 0.12, 1.0),    # 深绿林区
    "sand": (0.86, 0.74, 0.48, 1.0),          # 浅黄旱地/海滩平原
    "sand_wet": (0.68, 0.56, 0.36, 1.0),
    "rock": (0.34, 0.34, 0.36, 1.0),
    "rock_dark": (0.18, 0.18, 0.20, 1.0),
    "soil_brown": (0.58, 0.42, 0.28, 1.0),  # foothill organic brown
    "soil_tan": (0.72, 0.58, 0.40, 1.0),
    "snow": (0.95, 0.96, 0.98, 1.0),
    "ice_blue": (0.82, 0.90, 0.96, 1.0),   # polar ice tint
    "tundra": (0.52, 0.55, 0.40, 1.0),     # 冻土灰绿褐
    "tundra_dry": (0.62, 0.58, 0.46, 1.0),
    "water": (0.22, 0.42, 0.58, 1.0),  # lake-style opaque mid blue (planet-readable)
    "tree_leaf": (0.08, 0.30, 0.14, 1.0),
    "tree_leaf_b": (0.14, 0.38, 0.16, 1.0),
    "tree_leaf_c": (0.06, 0.24, 0.12, 1.0),
    "broad_leaf": (0.22, 0.50, 0.18, 1.0),
    "broad_leaf_b": (0.28, 0.56, 0.20, 1.0),
    "broad_leaf_c": (0.16, 0.44, 0.15, 1.0),
    "tree_trunk": (0.40, 0.26, 0.14, 1.0),
    "cloud": (0.92, 0.94, 0.96, 1.0),
    "space": (0.015, 0.03, 0.08, 1.0),
    "star": (0.92, 0.94, 1.0, 1.0),
}

# 主题皮肤：LP_THEME=snow 时把所有"土地"色替换为雪原色（水、云、树保持原样）
THEME = os.environ.get("LP_THEME", "")
if THEME == "snow":
    PALETTE.update({
        "grass_light": (0.93, 0.95, 0.99, 1.0),   # 雪面主色
        "grass_dark": (0.80, 0.87, 0.95, 1.0),    # 雪地阴影/蓝灰
        "sand": (0.88, 0.91, 0.96, 1.0),          # 灰白雪面
        "sand_wet": (0.76, 0.84, 0.92, 1.0),      # 岸边湿雪偏蓝
        "soil_brown": (0.72, 0.78, 0.86, 1.0),    # 山脚雪泥
        "soil_tan": (0.84, 0.88, 0.94, 1.0),
        "tundra": (0.86, 0.90, 0.95, 1.0),
        "tundra_dry": (0.90, 0.93, 0.97, 1.0),
        "snow": (0.97, 0.98, 1.0, 1.0),
        "ice_blue": (0.82, 0.90, 0.96, 1.0),
    })
elif THEME == "polar":
    # 极冠 + 浅绿沃土 + 更深枯黄贫瘠地
    PALETTE.update({
        "grass_light": (0.50, 0.67, 0.32, 1.0),   # 浅绿草甸
        "grass_dark": (0.25, 0.45, 0.18, 1.0),    # 中绿林区
        "sand": (0.60, 0.47, 0.21, 1.0),          # 更深枯黄
        "sand_wet": (0.48, 0.37, 0.17, 1.0),
        "soil_brown": (0.40, 0.30, 0.17, 1.0),
        "soil_tan": (0.55, 0.44, 0.24, 1.0),
        "tundra": (0.54, 0.55, 0.39, 1.0),
        "tundra_dry": (0.63, 0.59, 0.43, 1.0),
        "snow": (0.94, 0.96, 0.99, 1.0),
        "ice_blue": (0.69, 0.82, 0.92, 1.0),
        "water": (0.045, 0.46, 0.60, 1.0),
        "rock": (0.44, 0.42, 0.40, 1.0),
        "rock_dark": (0.26, 0.26, 0.28, 1.0),
    })

if ICE_CAP_DEG < 0:
    ICE_CAP_DEG = 60.0 if THEME == "polar" else 0.0


def ensure_dirs():
    for d in (ART_DIR, RES_BLEND_DIR, RES_FBX_DIR, RES_PREV_DIR, RES_TREE_DIR, RES_MAP_DIR, DL_DIR, GROKBOT_DIR):
        os.makedirs(d, exist_ok=True)


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for data in (bpy.data.meshes, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for block in list(data):
            data.remove(block)


def set_flat(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = False


def set_smooth(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if hasattr(obj.data, "use_auto_smooth"):
        obj.data.use_auto_smooth = False


def latlon_to_dir(lat_deg, lon_deg):
    lat = math.radians(lat_deg)
    lon = math.radians(lon_deg)
    return Vector((
        math.cos(lat) * math.cos(lon),
        math.sin(lat),
        math.cos(lat) * math.sin(lon),
    )).normalized()


def dir_to_latlon(v):
    v = v.normalized()
    lat = math.degrees(math.asin(max(-1.0, min(1.0, v.y))))
    lon = math.degrees(math.atan2(v.z, v.x))
    return lat, lon


def latlon_to_dir_hydro(lat_deg, lon_deg):
    """Z-up lat/lon — MUST match hydrology_m0 / mountains_m0 (Water field contract).

    build_m0_planet.latlon_to_dir is historically Y-up (asin(y)); using it to spawn
    mountains from mountains_m0 lat/lon drops peaks into the ocean.
    """
    lat = math.radians(lat_deg)
    lon = math.radians(lon_deg)
    cl = math.cos(lat)
    return Vector((cl * math.cos(lon), cl * math.sin(lon), math.sin(lat))).normalized()




def basis_quat(normal):
    return Vector((0.0, 0.0, 1.0)).rotation_difference(normal.normalized())


def link_to(obj, coll):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    coll.objects.link(obj)


def tangent_basis(n):
    n = n.normalized()
    helper = Vector((0.0, 1.0, 0.0)) if abs(n.y) < 0.9 else Vector((1.0, 0.0, 0.0))
    tx = n.cross(helper).normalized()
    ty = n.cross(tx).normalized()
    return tx, ty


def hash_noise(x, y, z, seed=0):
    n = math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed * 19.19) * 43758.5453
    return n - math.floor(n)


def meters_to_deg(meters):
    return math.degrees(meters / RADIUS)


def bean_radius_scale(theta, bean, wobble, phase, phase3):
    shape = (
        1.0
        + bean * math.cos(2.0 * theta + phase)
        + wobble * math.sin(3.0 * theta + phase3)
        + 0.04 * math.cos(theta + 0.7)
    )
    return max(0.72, shape)


def lake_theta(p, n, tx, ty):
    dot = max(-1.0, min(1.0, p.dot(n)))
    rej = p - n * dot
    if rej.length < 1e-9:
        return 0.0
    rej_n = rej.normalized()
    return math.atan2(rej_n.dot(ty), rej_n.dot(tx))


def make_mat_plain(name, rgba, roughness=0.9, metallic=0.0, specular=0.08):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = metallic
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    elif "Specular" in bsdf.inputs:
        bsdf.inputs["Specular"].default_value = specular
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    mat.diffuse_color = rgba
    return mat




def make_mat_cloud(name, rgba, alpha=0.62, roughness=0.98):
    """Soft translucent white for concept popcorn clouds (Eevee alpha blend)."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    col = list(rgba)
    if len(col) < 4:
        col = col + [1.0] * (4 - len(col))
    col[3] = float(alpha)
    bsdf.inputs["Base Color"].default_value = tuple(col)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.02
    elif "Specular" in bsdf.inputs:
        bsdf.inputs["Specular"].default_value = 0.02
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = float(alpha)
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 0.08
    elif "Transmission" in bsdf.inputs:
        bsdf.inputs["Transmission"].default_value = 0.08
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    mat.diffuse_color = tuple(col)
    try:
        mat.blend_method = "BLEND"
    except Exception:
        pass
    try:
        mat.shadow_method = "NONE"
    except Exception:
        pass
    try:
        mat.use_backface_culling = False
    except Exception:
        pass
    try:
        mat.show_transparent_back = False
    except Exception:
        pass
    return mat

def make_mat_water(name, rgba, alpha=0.72, roughness=0.20, transmission=0.12,
                   wave_scale=1.7, wave_strength=0.30, alpha_grazing=0.0,
                   alpha_attr=None):
    """Translucent shallow water: vertex-tinted depth colour + animated-looking ripples.

    Alpha blending (not pure refraction) keeps the seabed readable in EEVEE, which
    matches the reference: clear turquoise shallows over a visible bottom.
    """
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    attr = nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "Col"
    attr.location = (-560, 240)
    col = list(rgba)
    if len(col) < 4:
        col = col + [1.0] * (4 - len(col))
    col[3] = float(alpha)
    bsdf.inputs["Base Color"].default_value = tuple(col)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.52
    elif "Specular" in bsdf.inputs:
        bsdf.inputs["Specular"].default_value = 0.52
    if "IOR" in bsdf.inputs:
        bsdf.inputs["IOR"].default_value = 1.33
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = float(transmission)
    elif "Transmission" in bsdf.inputs:
        bsdf.inputs["Transmission"].default_value = float(transmission)
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = float(alpha)
    if alpha_attr and "Alpha" in bsdf.inputs:
        # Depth-driven transparency (attribute baked per water vertex from the
        # hydrology field): ankle-deep water is almost clear, deep ocean keeps
        # the blue reading.  Fresnel adds a small grazing-angle boost so the
        # water disc still reads from orbit.
        attr_a = nodes.new("ShaderNodeAttribute")
        attr_a.attribute_name = alpha_attr
        attr_a.location = (-560, -330)
        fres = nodes.new("ShaderNodeFresnel")
        fres.location = (-560, -520)
        fres.inputs["IOR"].default_value = 1.33
        fmul = nodes.new("ShaderNodeMath")
        fmul.operation = "MULTIPLY"
        fmul.location = (-330, -520)
        fmul.inputs[1].default_value = 0.30
        add_mat = nodes.new("ShaderNodeMath")
        add_mat.operation = "ADD"
        add_mat.use_clamp = True
        add_mat.location = (-150, -400)
        links.new(fres.outputs["Fac"], fmul.inputs[0])
        links.new(attr_a.outputs["Fac"], add_mat.inputs[0])
        links.new(fmul.outputs[0], add_mat.inputs[1])
        links.new(add_mat.outputs[0], bsdf.inputs["Alpha"])
    elif alpha_grazing > 0.0 and "Alpha" in bsdf.inputs:
        # Fresnel alpha: looking straight down the water is nearly clear (seabed
        # reads through), while grazing angles turn opaque so the ocean band is
        # still visible from orbit.
        fres = nodes.new("ShaderNodeFresnel")
        fres.location = (-560, -330)
        fres.inputs["IOR"].default_value = 1.33
        mul = nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        mul.location = (-330, -330)
        mul.inputs[1].default_value = float(alpha_grazing) - float(alpha)
        add_mat = nodes.new("ShaderNodeMath")
        add_mat.operation = "ADD"
        add_mat.location = (-150, -330)
        add_mat.inputs[1].default_value = float(alpha)
        links.new(fres.outputs["Fac"], mul.inputs[0])
        links.new(mul.outputs[0], add_mat.inputs[0])
        links.new(add_mat.outputs[0], bsdf.inputs["Alpha"])

    # Two noise octaves drive a gentle ripple normal: broad swell + fine chop.
    tc = nodes.new("ShaderNodeTexCoord")
    tc.location = (-900, -180)
    n_broad = nodes.new("ShaderNodeTexNoise")
    n_broad.location = (-700, -120)
    n_broad.inputs["Scale"].default_value = wave_scale
    n_broad.inputs["Detail"].default_value = 3.0
    n_broad.inputs["Roughness"].default_value = 0.55
    n_broad.inputs["Distortion"].default_value = 0.25
    n_fine = nodes.new("ShaderNodeTexNoise")
    n_fine.location = (-700, -360)
    n_fine.inputs["Scale"].default_value = wave_scale * 6.5
    n_fine.inputs["Detail"].default_value = 2.0
    n_fine.inputs["Roughness"].default_value = 0.45
    add = nodes.new("ShaderNodeMath")
    add.operation = "ADD"
    add.location = (-470, -220)
    add.inputs[1].default_value = 0.65
    bump = nodes.new("ShaderNodeBump")
    bump.location = (-250, -220)
    bump.inputs["Strength"].default_value = wave_strength
    bump.inputs["Distance"].default_value = 0.22
    links.new(tc.outputs["Object"], n_broad.inputs["Vector"])
    links.new(tc.outputs["Object"], n_fine.inputs["Vector"])
    links.new(n_broad.outputs["Fac"], add.inputs[0])
    links.new(n_fine.outputs["Fac"], add.inputs[1])
    links.new(add.outputs[0], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    mat.diffuse_color = tuple(col)
    for _attr, _val in (("surface_render_method", "BLENDED"), ("blend_method", "BLEND")):
        try:
            setattr(mat, _attr, _val)
        except Exception:
            pass
    for _attr in ("shadow_method",):
        try:
            setattr(mat, _attr, "NONE")
        except Exception:
            pass
    for _attr, _val in (("use_raytrace_refraction", True),
                        ("use_screen_refraction", True),
                        ("use_backface_culling", False),
                        ("show_transparent_back", False)):
        try:
            setattr(mat, _attr, _val)
        except Exception:
            pass
    return mat


def make_mat_vertex_color(name, attr_name="Col", roughness=0.95, specular=0.04):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    attr = nodes.new("ShaderNodeAttribute")
    attr.attribute_name = attr_name
    attr.location = (-300, 0)
    bsdf.location = (0, 0)
    out.location = (280, 0)
    bsdf.inputs["Roughness"].default_value = roughness
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = specular
    elif "Specular" in bsdf.inputs:
        bsdf.inputs["Specular"].default_value = specular
    links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    mat.diffuse_color = PALETTE["grass_light"]
    return mat


def point_in_any_lake(lat, lon, lake_specs, margin_m=12.0):
    p = latlon_to_dir(lat, lon)
    for spec in lake_specs:
        lat0, lon0, wr, bean, wobble, phase, phase3 = spec
        n = latlon_to_dir(lat0, lon0)
        tx, ty = tangent_basis(n)
        dot = max(-1.0, min(1.0, p.dot(n)))
        ang = math.acos(dot)
        theta = lake_theta(p, n, tx, ty)
        shape = bean_radius_scale(theta, bean, wobble, phase, phase3)
        water_ang = ((wr + margin_m) / RADIUS) * shape
        if ang <= water_ang:
            return True
    return False


def softstep(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def paint_land_color_blocks(obj, region_specs, attr_name="Col"):
    """Large soft-edged color blocks (light green / dark green / sand), not fine stellar noise.
    region_specs: list of (lat, lon, half_angle_deg, color_key, hardness)
    Soft blend by angular distance; within core = solid color.
    """
    mesh = obj.data
    while mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes[0])
    ca = mesh.color_attributes.new(name=attr_name, type="FLOAT_COLOR", domain="POINT")

    regions = []
    for lat, lon, half_deg, key, hard in region_specs:
        regions.append((latlon_to_dir(lat, lon), math.radians(half_deg), PALETTE[key], hard))

    # default meadow
    default = PALETTE["grass_light"]

    for i, v in enumerate(mesh.vertices):
        p = Vector(v.co).normalized()
        # accumulate weighted colors
        acc = [0.0, 0.0, 0.0]
        wsum = 0.0
        for n, half_ang, col, hard in regions:
            ang = math.acos(max(-1.0, min(1.0, p.dot(n))))
            # soft falloff: full inside hard*half, fade to 0 at half
            core = half_ang * hard
            if ang <= core:
                w = 1.0
            elif ang >= half_ang:
                w = 0.0
            else:
                w = 1.0 - softstep((ang - core) / max(1e-9, half_ang - core))
            if w <= 0.0:
                continue
            # slight priority boost for darker/sand so blocks read clearly when overlapping
            wsum += w
            acc[0] += col[0] * w
            acc[1] += col[1] * w
            acc[2] += col[2] * w
        if wsum < 1e-6:
            col = default
        else:
            # if total weight < 1, blend toward light grass base
            base_w = max(0.0, 1.0 - wsum)
            col = (
                (acc[0] + default[0] * base_w) / (wsum + base_w),
                (acc[1] + default[1] * base_w) / (wsum + base_w),
                (acc[2] + default[2] * base_w) / (wsum + base_w),
                1.0,
            )
            # tiny micro variation only (not stellar noise)
            nse = (hash_noise(p.x * 0.8, p.y * 0.8, p.z * 0.8, 3) - 0.5) * 0.018
            col = (
                max(0.0, min(1.0, col[0] + nse)),
                max(0.0, min(1.0, col[1] + nse * 0.5)),
                max(0.0, min(1.0, col[2] + nse * 0.25)),
                1.0,
            )
        if isinstance(col, tuple) and len(col) == 4:
            ca.data[i].color = col
        else:
            ca.data[i].color = (col[0], col[1], col[2], 1.0)
    print("COLOR_BLOCKS painted verts", len(mesh.vertices), "regions", len(regions))



def snow_patch_weight(abs_lat, d, p):
    """Patchy snow coverage inside the polar transition band.

    Between ice_edge_abs_lat (outer) and ice_core_abs_lat (continuous core) the
    coverage target ramps 0.05 -> 0.85; a 2-octave hash noise is soft-thresholded
    against it so the ground gets scattered snow clumps that thin out equator-
    ward instead of a smooth, obviously pasted-on tint.
    """
    core = float(p.get("ice_core_abs_lat", 84.0))
    edge = float(p.get("ice_edge_abs_lat", 78.5))
    if abs_lat >= core:
        return 1.0
    if abs_lat <= edge:
        return 0.0
    t = (abs_lat - edge) / max(1e-6, core - edge)
    target = 0.05 + 0.80 * (t ** 0.75)
    blob = (0.62 * hash_noise(d.x * 6.0, d.y * 6.0, d.z * 6.0, 21)
            + 0.38 * hash_noise(d.x * 17.0, d.y * 17.0, d.z * 17.0, 33))
    return clamp01((blob - (1.0 - target)) * 3.5)


def paint_polar_caps(obj, params=None, attr_name="Col"):
    """Overlay small N/S tundra + ice caps by latitude (poles-i1). Soft blend into existing VC."""
    p = dict(getattr(poles_m0, "DEFAULT_PARAMS", {}))
    if isinstance(params, dict):
        p.update(params)
    mesh = obj.data
    ca = mesh.color_attributes.get(attr_name)
    if ca is None:
        print("POLAR_PAINT_SKIP no color attr", attr_name, flush=True)
        return
    ice_col = PALETTE.get("ice_blue", PALETTE["snow"])
    snow_col = PALETTE["snow"]
    tu_col = PALETTE["tundra"]
    tu2 = PALETTE.get("tundra_dry", tu_col)
    n_ice = 0
    n_tu = 0
    for i, v in enumerate(mesh.vertices):
        d = Vector(v.co).normalized()
        lat = math.degrees(math.asin(max(-1.0, min(1.0, d.z))))
        ice_w, tu_w = poles_m0.polar_weights(abs(lat), p)
        if ice_w <= 1e-4 and tu_w <= 1e-4:
            continue
        # micro lon noise so caps aren't perfectly smooth disks
        nse = (hash_noise(d.x * 2.1, d.y * 2.1, d.z * 2.1, 9) - 0.5)
        ice_w = max(0.0, min(1.0, ice_w + nse * 0.06))
        if 0.0 < ice_w < 1.0:
            # Transition band: noise-clumped snow patches instead of a flat tint.
            ice_w = snow_patch_weight(abs(lat), d, p)
        tu_w = max(0.0, min(1.0, tu_w + nse * 0.08))
        base = list(ca.data[i].color)
        # mix tundra then ice on top
        if tu_w > 0.0:
            # slight dry/wet tundra variation
            tw = tu_col if (hash_noise(d.x, d.y, d.z, 4) > 0.45) else tu2
            for k in range(3):
                base[k] = base[k] * (1.0 - tu_w) + tw[k] * tu_w
            n_tu += 1
        if ice_w > 0.0:
            # core whiter, rim bluish
            ic = snow_col if ice_w > 0.72 else ice_col
            for k in range(3):
                base[k] = base[k] * (1.0 - ice_w) + ic[k] * ice_w
            n_ice += 1
        ca.data[i].color = (base[0], base[1], base[2], 1.0)
    print(
        "POLAR_CAPS painted", "ice_verts", n_ice, "tundra_verts", n_tu,
        "ice_core", p.get("ice_core_abs_lat"), "tundra_edge", p.get("tundra_edge_abs_lat"),
        flush=True,
    )


def flatten_polar_land(obj, params=None, squash=0.15, min_above_m=0.05):
    """Flatten terrain relief inside the polar snow core.

    The caps are painted on the existing Land surface instead of being a separate
    ice shell, so the snowfield must also be flat *in geometry*: inside
    ice_core_abs_lat the positive relief shrinks to `squash`, fading out across
    the ice band.  Vertices are never pushed below min_above_m so the snow stays
    above the sea-ice surface.
    """
    p = dict(getattr(poles_m0, "DEFAULT_PARAMS", {}))
    if isinstance(params, dict):
        p.update(params)
    core = float(p.get("ice_core_abs_lat", 84.0))
    edge = float(p.get("ice_edge_abs_lat", 78.5))
    n_flat = 0
    for v in obj.data.vertices:
        d = Vector(v.co).normalized()
        abs_lat = abs(math.degrees(math.asin(max(-1.0, min(1.0, d.z)))))
        if abs_lat <= edge:
            continue
        r = v.co.length
        if r <= RADIUS:
            continue
        w = 1.0 if abs_lat >= core else (abs_lat - edge) / max(1e-6, core - edge)
        w = w * w * (3.0 - 2.0 * w)
        r_new = RADIUS + max(min_above_m, (r - RADIUS) * (1.0 - (1.0 - squash) * w))
        v.co = d * r_new
        n_flat += 1
    obj.data.update()
    print("POLAR_FLATTEN verts", n_flat, flush=True)


def paint_polar_sea_ice(obj, params=None, attr_col="Col", attr_alpha="WAlpha", skip_basins=None, extra_skip=None):
    """Paint the polar ocean surface as a flat ice sheet (attached, not a shell).

    The water mesh is a perfect sphere at R+0.02, so colouring it white with an
    opaque WAlpha gives a geometrically flat cap with no extra geometry and hence
    no pole singularity.  Patchy snow (snow_patch_weight) handles the transition
    band so the sheet breaks up equatorward instead of ending on a hard ring.

    `skip_basins` keeps named lakes open water; `extra_skip` punches an irregular
    open-water hole (a polar polynya) at a given lat/lon/radius so a lake can sit
    on the ice sheet where there is no land to carve into.
    """
    p = dict(getattr(poles_m0, "DEFAULT_PARAMS", {}))
    if isinstance(params, dict):
        p.update(params)
    mesh = obj.data
    ca = mesh.color_attributes.get(attr_col)
    if ca is None:
        print("POLAR_SEA_ICE_SKIP no color attr", attr_col, flush=True)
        return
    aa = mesh.color_attributes.get(attr_alpha)
    core = float(p.get("ice_core_abs_lat", 84.0))
    edge = float(p.get("ice_edge_abs_lat", 78.5))
    keep = []
    for b in (skip_basins or []):
        # area-equivalent radius: max_radius_m includes irregular lobes and would
        # punch a far too large hole in the ice sheet
        ang_r = math.sqrt(max(0.0, 4.0 * float(getattr(b, "area_frac", 0.0)))) * 1.06
        keep.append((Vector(latlon_to_dir_hydro(b.lat, b.lon)), ang_r, 0.0))
    for spec in (extra_skip or []):
        keep.append((Vector(latlon_to_dir_hydro(float(spec[0]), float(spec[1]))),
                     float(spec[2]) / max(1e-6, RADIUS), 0.16))
    n_ice = 0
    n_keep = 0
    for i, v in enumerate(mesh.vertices):
        d = Vector(v.co).normalized()
        if keep:
            skip = False
            for kd, kang, kjit in keep:
                ang = math.acos(max(-1.0, min(1.0, d.dot(kd))))
                lim = kang
                if kjit > 0.0:
                    lim = kang * (0.90 + kjit * hash_noise(d.x * 6.0, d.y * 6.0, d.z * 6.0, 91))
                if ang <= lim:
                    skip = True
                    break
            if skip:
                n_keep += 1
                continue
        abs_lat = abs(math.degrees(math.asin(max(-1.0, min(1.0, d.z)))))
        if abs_lat < edge:
            continue
        if abs_lat >= core:
            w = 1.0
        else:
            w = snow_patch_weight(abs_lat, d, p)
            if w <= 1e-3:
                continue
        jit = 0.010 * (hash_noise(d.x * 13.0, d.y * 13.0, d.z * 13.0, 61) - 0.5)
        ca.data[i].color = (clamp01(0.930 + jit), clamp01(0.950 + jit), clamp01(0.975 + jit), 1.0)
        if aa is not None:
            # Opaque only where the ice sheet is solid; the band still shows water.
            aa.data[i].value = 0.35 + 0.65 * w
        n_ice += 1
    print("POLAR_SEA_ICE verts", n_ice, "lake_kept", n_keep, flush=True)


def densify_land_near_lakes(land, lake_specs, ring_extra_m=100.0, passes=4, cuts=1):
    mesh = land.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    lakes = []
    for spec in lake_specs:
        lat, lon, wr, bean, wobble, phase, phase3 = spec
        n = latlon_to_dir(lat, lon)
        lakes.append((n, wr + ring_extra_m))

    def select_near():
        bm.edges.ensure_lookup_table()
        bm.verts.ensure_lookup_table()
        for e in bm.edges:
            e.select = False
        count = 0
        for e in bm.edges:
            ok = False
            for v in e.verts:
                p = v.co.normalized()
                for n, reach_m in lakes:
                    ang = math.acos(max(-1.0, min(1.0, p.dot(n))))
                    if ang < (reach_m / RADIUS):
                        ok = True
                        break
                if ok:
                    break
            e.select = ok
            if ok:
                count += 1
        return count

    total_sel = 0
    for pi in range(passes):
        sel = select_near()
        total_sel += sel
        selected = [e for e in bm.edges if e.select]
        print("DENSIFY_PASS", pi, "edges", sel)
        if not selected:
            break
        bmesh.ops.subdivide_edges(bm, edges=selected, cuts=cuts, use_grid_fill=True)
        for v in bm.verts:
            rlen = v.co.length
            if rlen < 1e-8:
                continue
            if abs(rlen - RADIUS) > 40.0:
                v.co = v.co.normalized() * RADIUS

    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    print("DENSIFY_TOTAL_EDGE_SELS", total_sel, "VERTS_NOW", len(mesh.vertices))


def carve_lake_basins(land, lake_specs, basin_depth_m=12.0, rim_blend_m=14.0):
    mesh = land.data
    lakes = []
    for spec in lake_specs:
        lat, lon, wr, bean, wobble, phase, phase3 = spec
        n = latlon_to_dir(lat, lon)
        tx, ty = tangent_basis(n)
        lakes.append((n, tx, ty, wr, bean, wobble, phase, phase3))

    carved = 0
    for v in mesh.vertices:
        p = Vector(v.co).normalized()
        best_depth = 0.0
        for n, tx, ty, wr, bean, wobble, phase, phase3 in lakes:
            dot = max(-1.0, min(1.0, p.dot(n)))
            ang = math.acos(dot)
            theta = lake_theta(p, n, tx, ty)
            shape = bean_radius_scale(theta, bean, wobble, phase, phase3)
            water_ang = (wr / RADIUS) * shape
            outer_ang = water_ang + (rim_blend_m / RADIUS)
            if ang > outer_ang:
                continue
            if ang <= water_ang:
                t = ang / max(1e-9, water_ang)
                dish = 1.0 - 0.25 * t * t
                depth = basin_depth_m * dish
            else:
                u = (ang - water_ang) / max(1e-9, (outer_ang - water_ang))
                u = softstep(u)
                depth = basin_depth_m * 0.75 * (1.0 - u)
            if depth > best_depth:
                best_depth = depth
        if best_depth > 0.05:
            v.co = p * (RADIUS - best_depth)
            carved += 1
    mesh.update()
    print("CARVE_BASIN verts", carved, "depth_m", basin_depth_m)


def paint_shore_rings_on_land(land, lake_specs, shore_width_m=16.0):
    mesh = land.data
    ca = mesh.color_attributes.get("Col")
    if ca is None:
        return
    lakes_n = []
    for spec in lake_specs:
        lat, lon, wr, bean, wobble, phase, phase3 = spec
        lakes_n.append((latlon_to_dir(lat, lon), (wr + 80.0) / RADIUS))
    local_lens = []
    for e in mesh.edges:
        v0 = mesh.vertices[e.vertices[0]].co
        v1 = mesh.vertices[e.vertices[1]].co
        el = (v0 - v1).length
        p = ((v0 + v1) * 0.5).normalized()
        for n, reach_ang in lakes_n:
            if math.acos(max(-1.0, min(1.0, p.dot(n)))) < reach_ang:
                local_lens.append(el)
                break
        if len(local_lens) > 12000:
            break
    mean_edge = (sum(local_lens) / len(local_lens)) if local_lens else 40.0
    effective_shore = max(10.0, min(22.0, max(shore_width_m, mean_edge * 0.85)))
    if mean_edge > 22.0:
        effective_shore = min(22.0, max(12.0, mean_edge * 0.65))
    print("SHORE_PAINT local_edges", len(local_lens), "mean_local", round(mean_edge, 2),
          "effective_shore_m", round(effective_shore, 2))

    sand = PALETTE["sand"]
    sand_wet = PALETTE["sand_wet"]
    lakes = []
    for spec in lake_specs:
        lat, lon, wr, bean, wobble, phase, phase3 = spec
        n = latlon_to_dir(lat, lon)
        tx, ty = tangent_basis(n)
        lakes.append((n, tx, ty, wr, bean, wobble, phase, phase3))

    painted = 0
    for i, v in enumerate(mesh.vertices):
        p = Vector(v.co).normalized()
        best = None
        for n, tx, ty, wr, bean, wobble, phase, phase3 in lakes:
            dot = max(-1.0, min(1.0, p.dot(n)))
            ang = math.acos(dot)
            if ang > (wr / RADIUS) * 2.5:
                continue
            theta = lake_theta(p, n, tx, ty)
            shape = bean_radius_scale(theta, bean, wobble, phase, phase3)
            water_ang = (wr / RADIUS) * shape
            outer_ang = water_ang + (effective_shore / RADIUS)
            if water_ang <= ang <= outer_ang:
                t = (ang - water_ang) / max(1e-9, (outer_ang - water_ang))
                t = max(0.0, min(1.0, t))
                if best is None or t < best[0]:
                    best = (t, t < 0.35)
        if best is not None:
            t, wet = best
            w = softstep(1.0 - t)
            w = 0.30 + 0.50 * w
            sc = sand_wet if wet else sand
            old = ca.data[i].color
            ca.data[i].color = (
                old[0] * (1 - w) + sc[0] * w,
                old[1] * (1 - w) + sc[1] * w,
                old[2] * (1 - w) + sc[2] * w,
                1.0,
            )
            painted += 1
    print("SHORE_PAINTED_VERTS", painted)


def paint_mountain_footprint_on_land(land, footprint_specs):
    """Organic mountain footprints on Land VC: rock -> brown soil -> grass fade.

    footprint_specs: list of dicts with lat, lon, base_r_m, soil_ring_scale,
    wiggle_amp, wiggle_freq, wiggle_phase (from mountains_m0).
    Also accepts legacy (lat, lon, base_r) tuples.
    """
    mesh = land.data
    ca = mesh.color_attributes.get("Col")
    if ca is None:
        return
    rock = PALETTE["rock"]
    rock_d = PALETTE["rock_dark"]
    snow = PALETTE["snow"]
    soil = PALETTE.get("soil_brown", (0.58, 0.42, 0.28, 1.0))
    soil_tan = PALETTE.get("soil_tan", (0.72, 0.58, 0.40, 1.0))

    specs = []
    for item in footprint_specs:
        if isinstance(item, dict):
            specs.append(item)
        else:
            lat, lon, base_r_m = item
            specs.append({
                "lat": lat, "lon": lon, "base_r_m": base_r_m,
                "soil_ring_scale": 1.3, "wiggle_amp": 0.12,
                "wiggle_freq": 3.0, "wiggle_phase": 0.0,
            })

    painted = 0
    for spec in specs:
        lat = float(spec["lat"])
        lon = float(spec["lon"])
        base_r_m = float(spec["base_r_m"])
        soil_s = float(spec.get("soil_ring_scale", 1.3))
        wig_amp = float(spec.get("wiggle_amp", 0.12))
        wig_freq = float(spec.get("wiggle_freq", 3.0))
        wig_phase = float(spec.get("wiggle_phase", 0.0))
        n = latlon_to_dir_hydro(lat, lon)
        tx, ty = tangent_basis(n)
        ang_base = base_r_m / RADIUS
        ang_outer = ang_base * soil_s
        elong = float(spec.get("elongation", 1.0) or 1.0)
        ridge_az = math.radians(float(spec.get("ridge_az_deg", 0.0) or 0.0))
        axis = tx * math.cos(ridge_az) + ty * math.sin(ridge_az)
        perp = -tx * math.sin(ridge_az) + ty * math.cos(ridge_az)
        for i, v in enumerate(mesh.vertices):
            p = Vector(v.co).normalized()
            # anisotropic radius for continuous ridge footprints
            if elong > 1.05:
                # project offset onto tangent basis
                # use rejection from n
                # approximate geodesic offset in tangent plane
                rel = p - n * p.dot(n)
                along = rel.dot(axis)
                side = rel.dot(perp)
                # convert to anisotropic angular distance
                a = math.sqrt((along / max(1e-6, elong)) ** 2 + side ** 2)
            else:
                a = math.acos(max(-1.0, min(1.0, p.dot(n))))
            if a > ang_outer * 1.08:
                continue
            # angular wiggle on outer contour (avoid perfect round stamp)
            # azimuth in tangent plane
            rel = p - n * p.dot(n)
            if rel.length > 1e-8:
                rel.normalize()
                az = math.atan2(rel.dot(ty), rel.dot(tx))
            else:
                az = 0.0
            wig = 1.0 + wig_amp * math.sin(wig_freq * az + wig_phase)
            wig += 0.04 * wig_amp * math.sin(2.3 * wig_freq * az + wig_phase * 1.7)
            local_outer = ang_outer * wig
            local_base = ang_base * (0.96 + 0.04 * math.sin(az * 2.0 + wig_phase))
            if a > local_outer:
                continue
            t = a / max(1e-9, local_base)
            # rings relative to base radius t
            if t < 0.15:
                # weak snow/bright rock projection near peak center
                u = softstep(1.0 - t / 0.15)
                w = 0.55 * u
                sc = snow if t < 0.10 else rock_d
            elif t < 0.55:
                u = (t - 0.15) / 0.40
                u = softstep(u)
                w = 0.88 * (1.0 - 0.20 * u)
                sc = (
                    rock_d[0] * (1 - u) + rock[0] * u,
                    rock_d[1] * (1 - u) + rock[1] * u,
                    rock_d[2] * (1 - u) + rock[2] * u,
                    1.0,
                )
            elif t < 1.05:
                # rock x brown soil soft blend (organic foothill) — stronger brown band
                u = (t - 0.55) / 0.50
                u = softstep(clamp01(u))
                w = 0.86 * (1.0 - 0.22 * u)
                sc = (
                    rock[0] * (1 - u) + soil[0] * u,
                    rock[1] * (1 - u) + soil[1] * u,
                    rock[2] * (1 - u) + soil[2] * u,
                    1.0,
                )
            else:
                # brown/tan fade into original land color
                u = (t - 1.05) / max(1e-9, (local_outer / max(1e-9, local_base) - 1.05))
                u = softstep(clamp01(u))
                w = 0.62 * (1.0 - u)
                sc = soil if u < 0.45 else soil_tan
            w = max(0.0, min(1.0, w))
            if w <= 1e-4:
                continue
            old = ca.data[i].color
            ca.data[i].color = (
                old[0] * (1 - w) + sc[0] * w,
                old[1] * (1 - w) + sc[1] * w,
                old[2] * (1 - w) + sc[2] * w,
                1.0,
            )
            painted += 1
    print("MOUNTAIN_FOOTPRINT_PAINTED", painted, "specs", len(specs))


def clamp01(x):
    return 0.0 if x < 0.0 else 1.0 if x > 1.0 else float(x)


def create_land(mats, coll):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=7, radius=RADIUS, location=(0, 0, 0))
    land = bpy.context.active_object
    land.name = "Land"
    bm = bmesh.new()
    bm.from_mesh(land.data)
    for v in bm.verts:
        n = v.co.normalized()
        h = (hash_noise(n.x, n.y, n.z, 9) - 0.5) * (RADIUS * 0.0018)
        h2 = (hash_noise(n.x * 2.1, n.y * 2.1, n.z * 2.1, 11) - 0.5) * (RADIUS * 0.0009)
        h3 = max(0.0, hash_noise(n.x * 0.7, n.y * 0.7, n.z * 0.7, 15) - 0.78) * (RADIUS * 0.004)
        v.co = n * (RADIUS + h + h2 + h3)
    bm.to_mesh(land.data)
    bm.free()
    land.data.update()
    land.data.materials.append(mats["land_vc"])
    set_smooth(land)
    link_to(land, coll)
    return land


def delete_forbidden_sand_objects():
    banned = ("sand", "beach", "shore", "湖底", "湖岸mesh", "sandtray", "sand_tray")
    removed = []
    for obj in list(bpy.data.objects):
        low = obj.name.lower()
        if any(b in low for b in banned):
            mesh = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            if isinstance(mesh, bpy.types.Mesh) and mesh.users == 0:
                bpy.data.meshes.remove(mesh)
            removed.append(low)
    print("DELETED_SAND_OBJECTS", removed)


def make_water_patch(name, lat, lon, radius_m, mats, coll,
                     segments=96, rings=12, bean=0.16, wobble=0.06,
                     inset_m=2.0, phase=None, phase3=None):
    n = latlon_to_dir(lat, lon)
    tx, ty = tangent_basis(n)
    half_ang = radius_m / RADIUS
    rng = random.Random((hash(name) ^ int(lat * 97) ^ int(lon * 53)) & 0xFFFFFFFF)
    if phase is None:
        phase = rng.uniform(0, math.pi)
    if phase3 is None:
        phase3 = rng.uniform(0, math.pi)

    rim_scale = []
    for i in range(segments):
        ang = (2.0 * math.pi * i) / segments
        rim_scale.append(bean_radius_scale(ang, bean, wobble, phase, phase3))

    radial = RADIUS - inset_m
    verts = []
    verts.append(n * radial)
    for ring in range(1, rings + 1):
        t = ring / float(rings)
        t_ease = t * t * (3.0 - 2.0 * t) if ring == rings else t
        for i in range(segments):
            ang = (2.0 * math.pi * i) / segments
            a = half_ang * rim_scale[i] * t_ease
            direction = (n * math.cos(a) + (tx * math.cos(ang) + ty * math.sin(ang)) * math.sin(a)).normalized()
            verts.append(direction * radial)

    faces = []
    for i in range(segments):
        a = 1 + i
        b = 1 + ((i + 1) % segments)
        faces.append([0, a, b])
    for ring in range(rings - 1):
        base0 = 1 + ring * segments
        base1 = 1 + (ring + 1) * segments
        for i in range(segments):
            i2 = (i + 1) % segments
            faces.append([base0 + i, base1 + i, base1 + i2, base0 + i2])

    mesh = bpy.data.meshes.new(name + "_Mesh")
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.update()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bm.faces:
        avg = Vector((0, 0, 0))
        for f in bm.faces:
            avg += f.normal
        avg /= len(bm.faces)
        if avg.dot(n) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

    obj = bpy.data.objects.new(name, mesh)
    link_to(obj, coll)
    obj.data.materials.append(mats["water"])
    set_smooth(obj)
    print("WATER", name, "verts", len(verts), "r_m", radius_m, "inset", inset_m)
    return (phase, phase3)


def paint_mesh_vertex_colors(obj, colors_fn, attr_name="Col"):
    mesh = obj.data
    while mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes[0])
    ca = mesh.color_attributes.new(name=attr_name, type="FLOAT_COLOR", domain="POINT")
    for i, v in enumerate(mesh.vertices):
        ca.data[i].color = colors_fn(v.co, i)


def create_pine(name, lat, lon, height, mats, coll, leaf_key="tree_leaf", crown_r_max=5.0, bvh=None):
    n = latlon_to_dir_hydro(lat, lon)
    rng = random.Random(hash(name) & 0xFFFFFFFF)
    layers = 3 if rng.random() > 0.3 else 2
    trunk_h = max(3.0, min(6.0, height * 0.28))
    trunk_r = rng.uniform(0.18, 0.32)
    base = ground_point(bvh, n, -0.05) if bvh is not None else n * RADIUS  # snap to Land (noise +-3.6 m)

    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=trunk_r, depth=trunk_h, location=(0, 0, 0))
    trunk = bpy.context.active_object
    trunk.name = name + "_Trunk"
    trunk.rotation_mode = "QUATERNION"
    trunk.rotation_quaternion = basis_quat(n)
    trunk.location = base + n * (trunk_h * 0.45)
    trunk.data.materials.append(mats["tree_trunk"])
    set_flat(trunk)
    link_to(trunk, coll)

    cursor = trunk_h * 0.70
    for li in range(layers):
        crown_h = height * (0.42 - 0.08 * li)
        crown_r = min(crown_r_max, 4.6 - 1.1 * li) * rng.uniform(0.92, 1.05)
        crown_r = max(1.6, crown_r)
        bpy.ops.mesh.primitive_cone_add(vertices=7, radius1=crown_r, depth=crown_h, location=(0, 0, 0))
        crown = bpy.context.active_object
        crown.name = f"{name}_Crown{li}"
        crown.rotation_mode = "QUATERNION"
        crown.rotation_quaternion = basis_quat(n)
        crown.location = base + n * (cursor + crown_h * 0.28)
        keys = [leaf_key, "tree_leaf_b", "tree_leaf_c"]
        crown.data.materials.append(mats[keys[li % 3]])
        set_flat(crown)
        link_to(crown, coll)
        cursor += crown_h * 0.55


def create_broadleaf(name, lat, lon, height, mats, coll, leaf_key="broad_leaf", crown_r_max=5.0, bvh=None):
    n = latlon_to_dir_hydro(lat, lon)
    rng = random.Random(hash(name) & 0xFFFFFFFF)
    trunk_h = max(2.2, min(4.5, height * 0.30))
    trunk_r = rng.uniform(0.15, 0.28)
    base = ground_point(bvh, n, -0.05) if bvh is not None else n * RADIUS  # snap to Land (noise +-3.6 m)
    tx, ty = tangent_basis(n)

    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=trunk_r, depth=trunk_h, location=(0, 0, 0))
    trunk = bpy.context.active_object
    trunk.name = name + "_Trunk"
    trunk.rotation_mode = "QUATERNION"
    trunk.rotation_quaternion = basis_quat(n)
    trunk.location = base + n * (trunk_h * 0.45)
    trunk.data.materials.append(mats["tree_trunk"])
    set_flat(trunk)
    link_to(trunk, coll)

    crown_base = trunk_h * 0.85
    blobs = [
        (0.0, 0.0, 0.0, 1.00),
        (0.45, 0.18, 0.10, 0.70),
        (-0.38, -0.12, 0.14, 0.62),
    ]
    n_blobs = 3 if rng.random() > 0.35 else 2
    main_r = rng.uniform(3.2, min(5.0, crown_r_max))
    for i, (ox, oy, oz, rmul) in enumerate(blobs[:n_blobs]):
        r = main_r * rmul * rng.uniform(0.92, 1.08)
        loc = (
            base
            + n * (crown_base + height * 0.18 + oz * height * 0.12)
            + tx * (ox * main_r * 0.55)
            + ty * (oy * main_r * 0.55)
        )
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=r, location=loc)
        puff = bpy.context.active_object
        puff.name = f"{name}_Leaf{i}"
        puff.scale = (1.05, 1.05, 0.88)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        keys = [leaf_key, "broad_leaf_b", "broad_leaf_c"]
        puff.data.materials.append(mats[keys[i % 3]])
        set_smooth(puff)
        link_to(puff, coll)


MOUNTAIN_SLOPE_MAX_DEG = float(os.environ.get("LP_MOUNTAIN_SLOPE_DEG", "40"))
MOUNTAIN_SLOPE_TAN = math.tan(math.radians(MOUNTAIN_SLOPE_MAX_DEG))


def slope_limited_radius(r, h, sx=1.0, sy=1.0):
    """Widen a cone base so its flank never exceeds the requested slope angle.

    A pure height cut would shrink the landmark; widening the base instead keeps
    the peak height while turning 70–80° needles into 30–45° mountain flanks.
    """
    scale = min(abs(float(sx)), abs(float(sy))) or 1.0
    return max(float(r), float(h) / (MOUNTAIN_SLOPE_TAN * scale))


def create_snow_mountain(name, lat, lon, base_r, height, mats, coll,
                         with_shoulder=True, shoulder_az_deg=0.0, seed_local=0,
                         shape_type="twin_shoulder", ridge_az_deg=0.0,
                         ridge_length_m=0.0, ridge_peak_count=0):
    """Build a snow mountain cluster from a seedable shape type.

    shape_type:
      - triple_merge: 3 different cones fused (central tall + two side peaks) — concept frame
      - ridge_block: elongated ridge / 2–3 peaks along a tangent axis (横断阻断感)
      - twin_shoulder: main + asymmetric shoulder
      - massif: broader lower rock body + smaller snow tip (+ optional nub)

    lat/lon are hydrology/mountains_m0 Z-up degrees (NOT build_m0_planet Y-up latlon_to_dir).
    """
    n = latlon_to_dir_hydro(lat, lon)
    tx, ty = tangent_basis(n)
    rng = random.Random((seed_local or (hash(name) & 0xFFFFFFFF)) ^ 0x51A1)
    shape = (shape_type or "twin_shoulder").strip().lower()
    if shape not in ("triple_merge", "ridge_block", "twin_shoulder", "massif"):
        shape = "twin_shoulder"

    def rock_col(co, idx):
        # Darker rock for clearer 雪山 contrast against white caps
        base = (0.12, 0.12, 0.14, 1.0)
        mid = (0.26, 0.25, 0.27, 1.0)
        nse = hash_noise(co.x * 0.02, co.y * 0.02, co.z * 0.02, idx + 7)
        t = nse
        return (
            base[0] * (1 - t) + mid[0] * t,
            base[1] * (1 - t) + mid[1] * t,
            base[2] * (1 - t) + mid[2] * t,
            1.0,
        )

    def wobble_xy(obj, amp=0.16, seed_off=0):
        mesh = obj.data
        for vi, v in enumerate(mesh.vertices):
            xy = math.sqrt(v.co.x * v.co.x + v.co.y * v.co.y)
            if xy > 1e-4:
                nse = hash_noise(v.co.x * 0.03, v.co.y * 0.03, v.co.z * 0.02, seed_local + seed_off + vi)
                k = 1.0 + (nse - 0.5) * amp
                v.co.x *= k
                v.co.y *= k
        mesh.update()

    def add_rock_cone(suffix, r1, h, offset_vec, sink_k, sx=1.0, sy=1.0, sz=1.0, verts=None, tip=None, orient_quat=None, wobble_amp=None):
        # 30–45° 山坡：底半径不足时按坡度下限放宽，峰顶高度保持不变
        r1 = slope_limited_radius(r1, h, sx, sy)
        vn = verts if verts is not None else rng.choice([6, 7, 8, 9])
        tip_r = tip if tip is not None else r1 * rng.uniform(0.03, 0.08)
        bpy.ops.mesh.primitive_cone_add(
            vertices=vn, radius1=r1, radius2=tip_r, depth=h, location=(0, 0, 0),
        )
        body = bpy.context.active_object
        body.name = name + suffix
        body.rotation_mode = "QUATERNION"
        body.rotation_quaternion = orient_quat if orient_quat is not None else basis_quat(n)
        body.location = n * (RADIUS + h * sink_k) + offset_vec
        body.scale = (sx, sy, sz)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        amp = wobble_amp if wobble_amp is not None else (0.14 if shape != "massif" else 0.10)
        wobble_xy(body, amp=amp, seed_off=hash(suffix) & 255)
        paint_mesh_vertex_colors(body, rock_col, "Col")
        body.data.materials.clear()
        body.data.materials.append(mats["rock_vc"])
        set_flat(body)
        link_to(body, coll)
        return body, h

    def add_snow_cap(suffix, r1, h, offset_vec, lift_k, verts=None, wobble_amp=0.0):
        """Snow cone sharing the rock apex: radius2=0 keeps a sharp white summit."""
        # Smooth 12-gon: more sides than any rock cone (6~10) so the snow
        # surface fully wraps the faceted rock instead of letting corners poke out.
        vn = verts if verts is not None else 12
        bpy.ops.mesh.primitive_cone_add(
            vertices=vn, radius1=r1, radius2=0.0, depth=h, location=(0, 0, 0),
        )
        snow = bpy.context.active_object
        snow.name = name + suffix
        snow.rotation_mode = "QUATERNION"
        snow.rotation_quaternion = basis_quat(n)
        snow.location = n * (RADIUS + lift_k) + offset_vec
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        if wobble_amp > 0.0:
            wobble_xy(snow, amp=wobble_amp, seed_off=91 + (hash(suffix) & 127))
        snow.data.materials.append(mats["snow"])
        set_flat(snow)
        link_to(snow, coll)
        return snow

    def snow_cap_from_rock(suffix, r0, tip_r, h, sink_k, offset_vec,
                           snow_frac=0.42, widen=1.22, verts=None):
        """Snow cap derived from the rock cone: same apex, base 1.22x wider.

        With a shared apex and a wider base the cap surface is strictly outside
        the rock surface, so the dark cone can never poke through the snow.
        """
        z_top = (sink_k + 0.5) * h
        z_base = z_top - snow_frac * h
        f_base = max(0.0, min(1.0, 1.0 - snow_frac))
        # 与 add_rock_cone 使用同一坡度放宽，避免加宽后的岩面顶穿雪帽
        r0 = slope_limited_radius(r0, h)
        r_at_base = r0 * (1.0 - f_base) + tip_r * f_base
        cap_base_r = max(0.55, r_at_base * widen)
        cap_h = max(0.55, z_top - z_base)
        lift_k = 0.5 * (z_base + z_top)
        return add_snow_cap(suffix, cap_base_r, cap_h, offset_vec, lift_k, verts=verts)

    az0 = math.radians(shoulder_az_deg)
    ridge = math.radians(ridge_az_deg if ridge_az_deg else shoulder_az_deg)
    # Less sink so more of the sharp summit clears the horizon
    MAIN_SINK = 0.34

    if shape == "triple_merge":
        # Classic 3 fused cones: central tall + two different side peaks (concept frame)
        main_h = height * rng.uniform(1.00, 1.08)
        main_r = base_r * rng.uniform(0.92, 1.00)
        add_rock_cone("_Rock", main_r, main_h, Vector((0, 0, 0)), MAIN_SINK,
                      sx=1.0, sy=1.0, sz=1.0,
                      tip=0.0)
        # Side A
        az_a = az0
        off_a = (tx * math.cos(az_a) + ty * math.sin(az_a)) * (base_r * rng.uniform(0.52, 0.68))
        ha = height * rng.uniform(0.62, 0.78)
        ra = base_r * rng.uniform(0.42, 0.55)
        add_rock_cone("_RockA", ra, ha, off_a, 0.38,
                      sx=1.0, sy=1.0, sz=1.0,
                      verts=rng.choice([5, 6, 7]), tip=0.0)
        # Side B (different height/radius — not mirror)
        az_b = az0 + math.radians(rng.uniform(110.0, 160.0))
        off_b = (tx * math.cos(az_b) + ty * math.sin(az_b)) * (base_r * rng.uniform(0.48, 0.64))
        hb = height * rng.uniform(0.48, 0.66)
        rb = base_r * rng.uniform(0.36, 0.48)
        add_rock_cone("_RockB", rb, hb, off_b, 0.36,
                      sx=1.0, sy=1.0, sz=1.0,
                      verts=rng.choice([5, 6, 7]), tip=0.0)
        # Snow: caps share the rock apex so every summit reads white
        snow_cap_from_rock("_Snow", main_r, 0.0, main_h, MAIN_SINK, Vector((0, 0, 0)),
                           snow_frac=0.40, widen=1.22)
        snow_cap_from_rock("_SnowA", ra, 0.0, ha, 0.38, off_a * 0.96,
                           snow_frac=0.44, widen=1.22)
        snow_cap_from_rock("_SnowB", rb, 0.0, hb, 0.36, off_b * 0.95,
                           snow_frac=0.44, widen=1.22)
        return

    if shape == "ridge_block":
        # I1f: one coherent elongated ridge mass + crest peaks CONTAINED in footprint.
        # Fix vs I1c–I1e: no flat pancake + ruler-straight cone parade hanging off the ends.
        from mathutils import Matrix
        axis = (tx * math.cos(ridge) + ty * math.sin(ridge)).normalized()
        # Orthonormal tangent frame: local X=along ridge, Y=across, Z=up (normal)
        ax = (axis - n * axis.dot(n))
        if ax.length < 1e-6:
            ax = tx.copy()
        else:
            ax.normalize()
        pr = n.cross(ax).normalized()
        ax = pr.cross(n).normalized()
        ridge_orient = Matrix((
            (ax.x, pr.x, n.x),
            (ax.y, pr.y, n.y),
            (ax.z, pr.z, n.z),
        )).to_quaternion()

        ridge_len = float(ridge_length_m or 0.0)
        ridge_n = int(ridge_peak_count or 0)
        # Parent mass first — NOT a low pancake: taller ridge body, faceted, elongated on ridge axis
        parent_r = base_r * rng.uniform(1.00, 1.12)
        sx_along = rng.uniform(1.38, 1.62)   # long axis
        sy_across = rng.uniform(0.68, 0.84)  # short axis
        parent_half_len = parent_r * sx_along
        parent_half_wid = parent_r * sy_across
        body_h = height * rng.uniform(0.72, 0.90)
        add_rock_cone(
            "_RockBase",
            parent_r,
            body_h,
            Vector((0, 0, 0)),
            0.46,
            sx=sx_along,
            sy=sy_across,
            sz=rng.uniform(0.92, 1.05),
            tip=parent_r * rng.uniform(0.22, 0.34),  # blunter crest, less needle
            verts=rng.choice([6, 7, 8]),
            orient_quat=ridge_orient,
            wobble_amp=0.11,  # keep some facets; avoid mush
        )

        # Contain crest chain inside parent ellipse with margin for each peak's own radius
        # usable half-length for peak CENTERS after reserving peak base radius
        if ridge_n < 3 or ridge_n > 5:
            ridge_n = rng.randint(3, 5)
        # Cap requested ridge_len so end peaks cannot overhang
        max_chain = max(40.0, 2.0 * parent_half_len * 0.72)
        if ridge_len <= 1.0:
            ridge_len = rng.uniform(0.55, 0.78) * max_chain
        ridge_len = min(ridge_len, max_chain)
        half = ridge_len * 0.5

        # Irregular crest samples (staggered, not collinear ruler)
        peaks = []
        crest_bias = rng.uniform(-0.22, 0.22)
        for i in range(ridge_n):
            u = 0.0 if ridge_n == 1 else (i / (ridge_n - 1)) * 2.0 - 1.0
            # along jitter + across stagger (stronger than I1e ±0.12*base)
            along_m = u * half + rng.uniform(-0.10, 0.10) * parent_half_len
            side_m = rng.uniform(-0.38, 0.38) * parent_half_wid * (0.55 + 0.45 * (1.0 - abs(u)))
            # Peak size first so we can clamp containment
            crest = math.exp(-((u - crest_bias) ** 2) / 0.55)
            hh = height * (0.50 + 0.55 * crest) * rng.uniform(0.90, 1.08)
            rr = base_r * (0.22 + 0.26 * crest) * rng.uniform(0.88, 1.05)
            # Containment: peak disk must sit inside parent ellipse (approx AABB then radial shrink)
            margin = 4.0
            max_along = max(8.0, parent_half_len - rr - margin)
            max_side = max(6.0, parent_half_wid - rr - margin)
            along_m = max(-max_along, min(max_along, along_m))
            side_m = max(-max_side, min(max_side, side_m))
            # Soft ellipse clamp
            el = (along_m / max(1.0, max_along)) ** 2 + (side_m / max(1.0, max_side)) ** 2
            if el > 1.0:
                s = 1.0 / math.sqrt(el)
                along_m *= s
                side_m *= s
            off = ax * along_m + pr * side_m
            peaks.append((off, hh, rr, crest, along_m, side_m))

        for i, (off, hh, rr, crest, along_m, side_m) in enumerate(peaks):
            sink_i = 0.52 + 0.08 * (1.0 - crest)
            # Faceted crest rocks (勾勒棱角): fewer sides, sharp tip, mild anisotropic scale
            add_rock_cone(
                f"_RockR{i}",
                rr,
                hh,
                off,
                sink_i,  # sink into parent so they grow from it
                sx=1.0, sy=1.0, sz=1.0,
                verts=rng.choice([5, 6, 7]),
                tip=0.0,
                orient_quat=ridge_orient,
                wobble_amp=0.16,
            )
            if crest > 0.48 or i == max(range(ridge_n), key=lambda k: peaks[k][3]):
                snow_cap_from_rock(
                    f"_SnowR{i}",
                    rr, 0.0, hh, sink_i,
                    off * 0.96,
                    snow_frac=0.44, widen=1.22,
                )
        print(
            "RIDGE_BLOCK_I1F",
            name,
            "n", ridge_n,
            "parent_half", round(parent_half_len, 1), round(parent_half_wid, 1),
            "chain", round(ridge_len, 1),
            "contained", all(
                (abs(a) + r) <= parent_half_len + 1e-3 and (abs(s) + r) <= parent_half_wid + 1e-3
                for (_o, _h, r, _c, a, s) in peaks
            ),
            flush=True,
        )
        return

    if shape == "massif":
        # Broad lower rock body + sharply pointed summit
        body_h = height * rng.uniform(0.92, 1.02)
        body_r = base_r * rng.uniform(0.98, 1.08)
        add_rock_cone("_Rock", body_r, body_h, Vector((0, 0, 0)), MAIN_SINK,
                      sx=1.0, sy=1.0, sz=1.0,
                      tip=0.0,
                      verts=rng.choice([8, 9, 10]))
        # Small nub / shoulder (also sharp)
        az = az0
        off = (tx * math.cos(az) + ty * math.sin(az)) * (base_r * rng.uniform(0.40, 0.55))
        nh = height * rng.uniform(0.38, 0.52)
        nr = base_r * rng.uniform(0.28, 0.40)
        add_rock_cone("_Nub", nr, nh, off, 0.36, verts=rng.choice([5, 6]), tip=0.0)
        # Snow caps share each rock apex -> white summit always visible
        snow_cap_from_rock("_Snow", body_r, 0.0, body_h, MAIN_SINK,
                           Vector((0, 0, 0)), snow_frac=0.42, widen=1.22)
        snow_cap_from_rock("_SnowNub", nr, 0.0, nh, 0.36, off * 0.94,
                           snow_frac=0.46, widen=1.22)
        return

    # twin_shoulder (default / improved)
    rock_h = height * rng.uniform(0.98, 1.06)
    rock_r = base_r
    verts_n = rng.choice([6, 7, 8, 9])
    add_rock_cone("_Rock", rock_r, rock_h, Vector((0, 0, 0)), MAIN_SINK,
                  sx=1.0, sy=1.0, sz=1.0,
                  verts=verts_n, tip=0.0)
    az = az0
    offset = (tx * math.cos(az) + ty * math.sin(az)) * (base_r * rng.uniform(0.50, 0.68))
    offset = offset + (-tx * math.sin(az) + ty * math.cos(az)) * (base_r * rng.uniform(-0.12, 0.12))
    sh_h = height * rng.uniform(0.50, 0.64)
    sh_r = base_r * rng.uniform(0.42, 0.56)
    if with_shoulder:
        add_rock_cone("_Shoulder", sh_r, sh_h, offset, 0.36,
                      sx=1.0, sy=1.0, sz=1.0,
                      verts=rng.choice([5, 6, 7]), tip=0.0)
    snow_cap_from_rock("_Snow", rock_r, 0.0, rock_h, MAIN_SINK,
                       Vector((0, 0, 0)), snow_frac=0.42, widen=1.22)
    if with_shoulder:
        snow_cap_from_rock("_Snow2", sh_r, 0.0, sh_h, 0.36,
                           offset * 0.94, snow_frac=0.46, widen=1.22)


def create_cloud_puff(name, lat, lon, height_above_m, radius_m, scale_xyz, mats, coll):
    """One soft sphere puff at lat/lon + height (procedural clouds-i1)."""
    n = latlon_to_dir(lat, lon)
    loc = n * (RADIUS + float(height_above_m))
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=20, ring_count=14, radius=float(radius_m), location=loc
    )
    puff = bpy.context.active_object
    puff.name = name
    sx, sy, sz = scale_xyz
    puff.scale = (float(sx), float(sy), float(sz))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    puff.rotation_mode = "QUATERNION"
    puff.rotation_quaternion = n.to_track_quat("Z", "Y")
    puff.data.materials.append(mats["cloud"])
    set_smooth(puff)
    link_to(puff, coll)
    return puff


def place_procedural_clouds(mats, coll, hydro, seed=None, params=None):
    """L6 clouds-i1: seedable irregular multi-puff clusters (hydrology-like)."""
    cloud_params = dict(getattr(clouds_m0, "DEFAULT_PARAMS", {}))
    if params:
        cloud_params.update({k: v for k, v in params.items() if k not in ("notes",)})
    try:
        sp = os.path.join(RES_MAP_DIR, "seed.json")
        if os.path.isfile(sp):
            with open(sp, "r", encoding="utf-8") as sf:
                so = json.load(sf)
            if isinstance(so.get("clouds"), dict):
                cloud_params.update({k: v for k, v in so["clouds"].items() if k not in ("notes",)})
            if seed is None and "seed" in so:
                seed = int(so.get("seed") or getattr(clouds_m0, "DEFAULT_SEED", 20261103))
    except Exception as e:
        print("CLOUDS_SEED_WARN", e, flush=True)
    if seed is None:
        seed = int(getattr(clouds_m0, "DEFAULT_SEED", 20261103))
    is_water = hydro.get("is_water_latlon") if isinstance(hydro, dict) else None
    built = clouds_m0.build_clouds(
        seed=int(seed),
        radius_m=RADIUS,
        params=cloud_params,
        is_water_latlon=is_water,
    )
    for pf in built.get("puffs") or []:
        create_cloud_puff(
            pf.id, pf.lat, pf.lon, pf.height_above_m, pf.radius_m, pf.scale, mats, coll
        )
    out_json = os.path.join(RES_MAP_DIR, "clouds.json")
    try:
        clouds_m0.write_clouds_json(out_json, built)
        print("CLOUDS_JSON", out_json, flush=True)
    except Exception as e:
        print("CLOUDS_JSON_WARN", e, flush=True)
    st = built.get("stats") or {}
    print(
        "CLOUDS_PLACED",
        "clusters", st.get("clusters"),
        "puffs", st.get("puffs"),
        "rule", built.get("rule_version"),
        flush=True,
    )
    return built


def create_stars(mats, coll, count=50):
    rng = random.Random(7)
    for i in range(count):
        lat = rng.uniform(-85, 85)
        lon = rng.uniform(-180, 180)
        n = latlon_to_dir(lat, lon)
        dist = RADIUS * rng.uniform(5.5, 8.5)
        r = RADIUS * rng.uniform(0.032, 0.070)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=4, ring_count=2, radius=r, location=n * dist)
        star = bpy.context.active_object
        star.name = f"Star_{i}"
        star.data.materials.append(mats["star"])
        set_flat(star)
        link_to(star, coll)


def look_at(cam_obj, target=Vector((0, 0, 0))):
    cam_obj.rotation_euler = (target - cam_obj.location).to_track_quat("-Z", "Y").to_euler()


def apply_preview_view(cam):
    """Save the .blend so it opens exactly like the preview render.

    The user reviews the model by double-clicking the .blend; landing in a
    random perspective/solid view makes it impossible to compare with the
    preview PNG.  Force Layout workspace + Camera view + Rendered shading (no
    overlays) before saving, so the first frame they see matches Camera_A.
    """
    try:
        sc = bpy.context.scene
        if cam is not None:
            sc.camera = cam
    except Exception:
        pass
    try:
        ws = bpy.data.workspaces.get("Layout")
        if ws is not None and bpy.context.window is not None:
            bpy.context.window.workspace = ws
    except Exception:
        pass
    for screen in bpy.data.screens:
        for area in screen.areas:
            for space in area.spaces:
                if space.type == "VIEW_3D":
                    try:
                        space.shading.type = "RENDERED"
                        space.region_3d.view_perspective = "CAMERA"
                        space.region_3d.view_camera_zoom = 1.0
                        space.region_3d.view_camera_offset = (0.0, 0.0)
                        space.overlay.show_overlays = False
                    except Exception:
                        pass
    print("REVIEW_VIEW_APPLIED", getattr(cam, "name", None), flush=True)



def setup_world_lights_cameras(near_look_dir, near_lake_r_m=500.0, cam_a_axis=None, cam_b_axis=None,
                               lit_dir=None):
    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = PALETTE["space"]
        bg.inputs["Strength"].default_value = 0.70

    if hasattr(bpy.context.scene, "view_settings"):
        try:
            bpy.context.scene.view_settings.view_transform = "Standard"
            bpy.context.scene.view_settings.look = "None"
        except Exception:
            pass

    # Day/night: one directional sun sits ~58 deg off the Camera-A axis so the
    # terminator cuts across the visible disk. A weak fill + low ambient keeps the
    # night side readable without washing the terminator away.
    a_dir = Vector(cam_a_axis or (0.66, -0.52, 0.50)).normalized()
    _sun_off = math.radians(58.0)
    _side = a_dir.cross(Vector((0.0, 0.0, 1.0)))
    if _side.length < 1e-4:
        _side = a_dir.cross(Vector((1.0, 0.0, 0.0)))
    _side.normalize()
    if lit_dir is not None:
        _lv = Vector(lit_dir)
        _proj = _lv - a_dir * a_dir.dot(_lv)
        if _proj.length > 1e-4 and _proj.dot(_side) < 0.0:
            _side = -_side
    _sun_dir = (a_dir * math.cos(_sun_off) + _side * math.sin(_sun_off)).normalized()

    bpy.ops.object.light_add(type="SUN", location=(0, 0, 0))
    sun = bpy.context.active_object
    sun.name = "Sun"
    sun.data.energy = 3.4
    sun.data.angle = math.radians(5.0)
    sun.data.color = (1.0, 0.97, 0.92)
    if hasattr(sun.data, "use_shadow"):
        sun.data.use_shadow = True
    sun.rotation_euler = (-_sun_dir).to_track_quat('-Z', 'Y').to_euler()

    bpy.ops.object.light_add(type="SUN", location=(0, 0, 0))
    fill = bpy.context.active_object
    fill.name = "Fill"
    fill.data.energy = 0.18
    fill.data.angle = math.radians(35.0)
    fill.data.color = (0.62, 0.74, 1.0)
    if hasattr(fill.data, "use_shadow"):
        fill.data.use_shadow = False
    fill.rotation_euler = (math.radians(-35), math.radians(60), math.radians(-45))
    dist_a = RADIUS * 3.3
    bpy.ops.object.camera_add(location=tuple(a_dir * dist_a))
    cam_a = bpy.context.active_object
    cam_a.name = "Camera_A"
    cam_a.data.lens = 35
    cam_a.data.clip_start = 2.0
    cam_a.data.clip_end = RADIUS * 80
    look_at(cam_a)

    # Camera B: back hemisphere (more seas)
    b_dir = Vector(cam_b_axis or (-0.70, 0.45, 0.48)).normalized()
    dist_b = RADIUS * 3.2
    bpy.ops.object.camera_add(location=tuple(b_dir * dist_b))
    cam_b = bpy.context.active_object
    cam_b.name = "Camera_B"
    cam_b.data.lens = 35
    cam_b.data.clip_start = 2.0
    cam_b.data.clip_end = RADIUS * 80
    look_at(cam_b)

    # Back-side key + rim, OFF by default; main() turns them on only for preview_b
    bpy.ops.object.light_add(type="SUN", location=(0, 0, 0))
    back_key = bpy.context.active_object
    back_key.name = "BackKey"
    back_key.data.energy = 0.0
    back_key.data.angle = math.radians(10.0)
    back_key.data.color = (0.60, 0.72, 1.00)
    back_key.rotation_euler = (-b_dir).to_track_quat('-Z', 'Y').to_euler()

    bpy.ops.object.light_add(type="SUN", location=(0, 0, 0))
    back_rim = bpy.context.active_object
    back_rim.name = "BackRim"
    back_rim.data.energy = 0.0
    back_rim.data.angle = math.radians(40.0)
    back_rim.data.color = (0.65, 0.78, 1.0)
    side = Vector((b_dir.z, 0.0, -b_dir.x)).normalized()
    back_rim.rotation_euler = (-(b_dir * 0.4 + side).normalized()).to_track_quat('-Z', 'Y').to_euler()


    for area in getattr(bpy.context.screen, "areas", []) or []:
        if area.type == "VIEW_3D":
            for space in area.spaces:
                if space.type == "VIEW_3D":
                    space.clip_end = RADIUS * 80
                    space.clip_start = 1.0

    bpy.context.scene.camera = cam_a
    return cam_a, cam_b


def configure_eevee(scene):
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 1200
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    ee = getattr(scene, "eevee", None)
    if not ee:
        return
    if hasattr(ee, "taa_render_samples"):
        ee.taa_render_samples = 96
    if hasattr(ee, "use_soft_shadows"):
        ee.use_soft_shadows = True
    if hasattr(ee, "use_raytracing"):
        ee.use_raytracing = True
    for attr, val in [
        ("use_gtao", True),
        ("gtao_distance", 60.0),
        ("gtao_factor", 1.1),
        ("gtao_quality", 0.6),
        ("shadow_cube_size", "1024"),
        ("shadow_cascade_size", "2048"),
        ("use_shadow_high_bitdepth", True),
    ]:
        if hasattr(ee, attr):
            try:
                setattr(ee, attr, val)
            except Exception as e:
                print("EEVEE_ATTR_SKIP", attr, e)

    for light in bpy.data.lights:
        if light.type == "SUN":
            if hasattr(light, "use_contact_shadow"):
                light.use_contact_shadow = True
                if hasattr(light, "contact_shadow_distance"):
                    light.contact_shadow_distance = 60.0
                if hasattr(light, "contact_shadow_thickness"):
                    light.contact_shadow_thickness = 6.0
                if hasattr(light, "contact_shadow_softness"):
                    light.contact_shadow_softness = 0.25
            if hasattr(light, "shadow_cascade_count"):
                try:
                    light.shadow_cascade_count = 4
                except Exception:
                    pass
            if hasattr(light, "shadow_cascade_max_distance"):
                try:
                    light.shadow_cascade_max_distance = RADIUS * 12
                except Exception:
                    pass


def render_cam(cam, filepath, pct=None):
    scene = bpy.context.scene
    scene.camera = cam
    scene.render.filepath = filepath
    cname = getattr(cam, "name", "?")
    if pct is not None:
        progress(pct, "render", cname)
    print("RENDER_START", cname, filepath, flush=True)
    bpy.ops.render.render(write_still=True)
    print("RENDERED", filepath, flush=True)



def snap_existing_trees(land, sink_m=0.05):
    """Post-pass for an already built blend: move every tree instance (has ref_crown) onto the Land surface.
    Returns (n_moved, max_abs_shift_m, n_floating_gt_0p5, n_buried_gt_0p5)."""
    bvh = make_land_bvh(land)
    moved = 0
    mx = 0.0
    fl = bu = 0
    for o in bpy.data.objects:
        if o.name.startswith("Template_") or o.get("ref_crown") is None:
            continue
        p = o.matrix_world.translation.copy()
        n = p.normalized()
        q = ground_point(bvh, n, -sink_m)
        d = p.length - q.length
        if d > 0.5:
            fl += 1
        elif d < -0.5:
            bu += 1
        mx = max(mx, abs(d))
        o.location = q
        moved += 1
    bpy.context.view_layer.update()
    return moved, mx, fl, bu


def load_tree_templates(coll):
    """Import FBX prototypes once; return dict prefab_id -> object (hidden template)."""
    man_path = os.path.join(RES_TREE_DIR, "manifest.json")
    templates = {}
    if not os.path.isfile(man_path):
        print("TREE_MANIFEST_MISSING", man_path, flush=True)
        return templates
    with open(man_path, "r", encoding="utf-8") as f:
        man = json.load(f)
    for asset in man.get("assets", []):
        pid = asset["prefab_id"]
        fbx = os.path.join(ROOT_DIR, asset["fbx"].replace("/", os.sep))
        if not os.path.isfile(fbx):
            print("TREE_FBX_MISSING", pid, fbx, flush=True)
            continue
        before = set(bpy.data.objects)
        bpy.ops.import_scene.fbx(filepath=fbx, ignore_leaf_bones=True, automatic_bone_orientation=False)
        after = [o for o in bpy.data.objects if o not in before]
        if not after:
            print("TREE_FBX_EMPTY", pid, flush=True)
            continue
        for o in after:
            o.select_set(True)
        bpy.context.view_layer.objects.active = after[0]
        if len(after) > 1:
            bpy.ops.object.join()
        obj = bpy.context.active_object
        obj.name = f"Template_{pid}"
        link_to(obj, coll)
        obj.hide_render = True
        obj.hide_viewport = True
        obj["prefab_id"] = pid
        obj["ref_height"] = float(asset.get("height_m_ref") or 16.0)
        obj["ref_crown"] = float(asset.get("crown_r_m_ref") or 4.0)
        templates[pid] = obj
        print("TREE_TEMPLATE", pid, "ref_h", obj["ref_height"], flush=True)
    return templates


def instance_tree_from_template(template, name, lat, lon, height_m, yaw_deg, coll, bvh=None, sink_m=0.05):
    from mathutils import Quaternion
    n = latlon_to_dir_hydro(lat, lon)
    obj = template.copy()
    obj.data = template.data.copy()
    obj.name = name
    obj.hide_render = False
    obj.hide_viewport = False
    ref_h = float(template.get("ref_height", 16.0)) or 16.0
    ref_cr = float(template.get("ref_crown", 4.0)) or 4.0
    scale = max(0.35, float(height_m) / ref_h)
    if ref_cr * scale > 5.0:
        scale = 5.0 / max(ref_cr, 1e-3)
    q = basis_quat(n)
    q_yaw = Quaternion(n, math.radians(float(yaw_deg)))
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = q_yaw @ q
    obj.scale = (scale, scale, scale)
    obj.location = ground_point(bvh, n, -sink_m) if bvh is not None else n * RADIUS  # snap to Land surface
    link_to(obj, coll)
    return obj




def load_grass_templates(coll):
    """Import grass FBX prototypes; linked instances share mesh data."""
    man_path = os.path.join(RES_GRASS_DIR, "manifest.json")
    templates = {}
    if not os.path.isfile(man_path):
        print("GRASS_MANIFEST_MISSING", man_path, flush=True)
        return templates
    with open(man_path, "r", encoding="utf-8") as f:
        man = json.load(f)
    for asset in man.get("assets", []):
        pid = asset.get("prefab_id") or asset.get("name")
        fbx_rel = asset.get("fbx") or ""
        if os.path.isabs(fbx_rel):
            fbx = fbx_rel
        else:
            fbx = os.path.join(ROOT_DIR, str(fbx_rel).replace("/", os.sep))
        if not os.path.isfile(fbx):
            fbx = os.path.join(RES_GRASS_DIR, os.path.basename(str(fbx_rel)))
        if not os.path.isfile(fbx):
            # last resort: name.fbx in grass dir
            fbx = os.path.join(RES_GRASS_DIR, f"{pid}.fbx")
        if not os.path.isfile(fbx):
            print("GRASS_FBX_MISSING", pid, fbx, flush=True)
            continue
        before = set(bpy.data.objects)
        bpy.ops.import_scene.fbx(filepath=fbx, ignore_leaf_bones=True, automatic_bone_orientation=False)
        after = [o for o in bpy.data.objects if o not in before]
        if not after:
            print("GRASS_FBX_EMPTY", pid, flush=True)
            continue
        for o in after:
            o.select_set(True)
        bpy.context.view_layer.objects.active = after[0]
        if len(after) > 1:
            bpy.ops.object.join()
        obj = bpy.context.active_object
        obj.name = f"Template_{pid}"
        link_to(obj, coll)
        obj.hide_render = True
        obj.hide_viewport = True
        obj["prefab_id"] = pid
        obj["ref_height"] = float(asset.get("height_m_approx") or asset.get("height_m_ref") or 0.5)
        templates[pid] = obj
        print("GRASS_TEMPLATE", pid, flush=True)
    return templates


def instance_grass_from_template(template, name, lat, lon, scale, yaw_deg, coll, bvh=None, sink_m=0.04):
    from mathutils import Quaternion
    n = latlon_to_dir_hydro(lat, lon)
    obj = template.copy()
    obj.data = template.data  # share mesh
    obj.name = name
    obj.hide_render = False
    obj.hide_viewport = False
    q = basis_quat(n)
    q_yaw = Quaternion(n, math.radians(float(yaw_deg)))
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = q_yaw @ q
    s = float(scale)
    obj.scale = (s, s, s)
    obj.location = ground_point(bvh, n, -sink_m) if bvh is not None else n * RADIUS
    obj["lp_grass"] = True
    link_to(obj, coll)
    return obj


def render_grass_closeup(look_lat, look_lon, filepath):
    """Low altitude camera over a fertile grass plain."""
    from mathutils import Vector
    n = Vector(latlon_to_dir_hydro(look_lat, look_lon))
    up = n.normalized()
    helper = Vector((0.0, 0.0, 1.0)) if abs(up.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    east = up.cross(helper).normalized()
    north = east.cross(up).normalized()
    cam_loc = up * (RADIUS + 28.0) + east * 22.0 + north * 10.0
    cam_data = bpy.data.cameras.new("CamGrassClose")
    cam = bpy.data.objects.new("CamGrassClose", cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = cam_loc
    target = up * RADIUS
    direction = target - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 50
    cam.data.clip_start = 0.5
    cam.data.clip_end = RADIUS * 20
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.resolution_x = 1280
    sc.render.resolution_y = 720
    sc.render.image_settings.file_format = "PNG"
    sc.render.filepath = filepath
    bpy.ops.render.render(write_still=True)
    print("GRASS_CLOSE", filepath, flush=True)
    return cam


# ======================================================================
# grass-i2: far = Meadow ground mask + shader, near = ground-snapped LOD blade patch
# ======================================================================
def make_land_bvh(land):
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    return BVHTree.FromObject(land, dg)


def ground_point(bvh, n, lift=0.0):
    """Surface point of Land along direction n (Land verts are noise-displaced +-3 m, so RADIUS is wrong)."""
    n = Vector(n).normalized()
    hit = bvh.ray_cast(n * (RADIUS + 80.0), -n, 160.0)
    if hit and hit[0] is not None:
        return hit[0] + n * lift
    return n * (RADIUS + lift)


def carve_river_channel(land, path_latlons, width_start, width_end,
                        depth_m=0.55, shoulder_scale=1.5, step_m=0.6):
    """Cut a shallow trench into Land along the river path.

    Without this the river ribbon just lies on the surface and reads as a pale
    thread.  Vertices within shoulder_scale * half-width are pushed down radially
    with a parabolic profile so the water sits depth_m below its banks.
    """
    dirs = [Vector(latlon_to_dir_hydro(float(a), float(b))) for a, b in path_latlons]
    pts = []
    for a, b in zip(dirs[:-1], dirs[1:]):
        steps = max(2, int(a.angle(b) * RADIUS / step_m))
        for k in range(steps):
            pts.append(a.lerp(b, k / float(steps)).normalized())
    pts.append(dirs[-1].normalized())
    n = len(pts)
    lats = [math.degrees(math.asin(max(-1.0, min(1.0, p.z)))) for p in pts]
    lons = [math.degrees(math.atan2(p.y, p.x)) for p in pts]
    la_lo, la_hi = min(lats) - 5.0, max(lats) + 5.0
    lo_lo, lo_hi = min(lons) - 8.0, max(lons) + 8.0
    mesh = land.data
    touched = 0
    for v in mesh.vertices:
        d = v.co.normalized()
        la = math.degrees(math.asin(max(-1.0, min(1.0, d.z))))
        if la < la_lo or la > la_hi:
            continue
        lo = math.degrees(math.atan2(d.y, d.x))
        if lo < lo_lo or lo > lo_hi:
            continue
        best = -1.0
        bi = 0
        for i, rp in enumerate(pts):
            dot = d.dot(rp)
            if dot > best:
                best = dot
                bi = i
        ang = math.acos(max(-1.0, min(1.0, best)))
        lateral = ang * RADIUS
        t = bi / float(max(1, n - 1))
        w = width_start * (1.0 - t) + width_end * t
        shoulder = 0.5 * w * shoulder_scale
        if lateral < shoulder:
            dep = depth_m * (1.0 - (lateral / shoulder) ** 2)
            v.co = d * (v.co.length - dep)
            touched += 1
    mesh.update()
    print("RIVER_CHANNEL_CARVED", touched, "verts depth_m", depth_m, flush=True)


def create_river(name, path_latlons, mats, coll, bvh, width_start=4.0, width_end=9.0,
                 lift=0.30, step_m=2.0, mat_key="water", vcol=(0.12, 0.52, 0.62),
                 lift_end=None, lift_ramp_m=0.0):
    """贴地生成一条河流水面带（从山脚流向海）；路径由经纬度点串定义。

    lift_end / lift_ramp_m: 末端最后 ``lift_ramp_m`` 米内把高度由 lift 平滑过渡到
    lift_end（冰川段尾端沉入融水冰潭，与下游水面严丝合缝）。
    """
    dirs = [Vector(latlon_to_dir_hydro(float(a), float(b))) for a, b in path_latlons]
    pts = []
    for a, b in zip(dirs[:-1], dirs[1:]):
        steps = max(2, int(a.angle(b) * RADIUS / step_m))
        for k in range(steps):
            pts.append((a.lerp(b, k / float(steps))).normalized())
    pts.append(dirs[-1].normalized())
    n = len(pts)
    verts = []
    _ramp_pts = 0
    if lift_end is not None and lift_ramp_m > 0.0:
        _ramp_pts = max(2, int(round(lift_ramp_m / max(0.2, step_m))))
    for i, d in enumerate(pts):
        _l = lift
        if _ramp_pts and i >= n - 1 - _ramp_pts:
            tt = (i - (n - 1 - _ramp_pts)) / float(_ramp_pts)
            tt = tt * tt * (3.0 - 2.0 * tt)
            _l = lift * (1.0 - tt) + lift_end * tt
        p = ground_point(bvh, d, _l)
        if i == 0:
            tang = pts[1] - pts[0]
        elif i == n - 1:
            tang = pts[-1] - pts[-2]
        else:
            tang = pts[i + 1] - pts[i - 1]
        side = d.cross(tang).normalized()
        t = i / float(n - 1)
        w = width_start * (1.0 - t) + width_end * t
        verts.append(tuple(p - side * (w * 0.5)))
        verts.append(tuple(p + side * (w * 0.5)))
    faces = []
    for i in range(n - 1):
        a0, a1 = 2 * i, 2 * i + 1
        b0, b1 = 2 * i + 2, 2 * i + 3
        faces.append((a0, b0, b1, a1))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    # The water shader reads vertex colour from "Col"; the river needs it too,
    # otherwise the attribute falls back to black and the ribbon renders as a scar.
    ca = mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    for i in range(len(mesh.vertices)):
        t = i / float(max(1, len(mesh.vertices) - 1))
        edge = 0.030 * math.sin(t * 21.0 + 1.4)
        ca.data[i].color = (clamp01(vcol[0] + edge), clamp01(vcol[1] + edge),
                            clamp01(vcol[2] + edge), 1.0)
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mats[mat_key])
    coll.objects.link(obj)
    return obj


def upgrade_land_material_meadow(mat, attr_col="Col", attr_meadow="Meadow"):
    """Land shader = vertex-color base; where Meadow>0 blend in a procedural mottled grass ground texture.

    This is the 'Foundation-style' ground layer: the texture carries the grassland look from far to near
    (world-space noise, so it needs no UVs and can be animated by offsetting the noise with time/wind).
    """
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial"); out.location = (900, 0)
    bsdf = nodes.new("ShaderNodeBsdfPrincipled"); bsdf.location = (640, 0)
    bsdf.inputs["Roughness"].default_value = 0.96
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.03
    a_col = nodes.new("ShaderNodeAttribute"); a_col.attribute_name = attr_col; a_col.location = (-700, 300)
    a_mea = nodes.new("ShaderNodeAttribute"); a_mea.attribute_name = attr_meadow; a_mea.location = (-700, -100)
    sep = nodes.new("ShaderNodeSeparateColor"); sep.location = (-480, -100)
    links.new(a_mea.outputs["Color"], sep.inputs["Color"])
    mr = nodes.new("ShaderNodeMapRange"); mr.location = (-260, -100)
    mr.inputs[1].default_value = 0.02; mr.inputs[2].default_value = 0.35
    mr.inputs[3].default_value = 0.0; mr.inputs[4].default_value = 1.0
    mr.clamp = True
    links.new(sep.outputs["Red"], mr.inputs[0])
    tc = nodes.new("ShaderNodeTexCoord"); tc.location = (-900, -450)
    n1 = nodes.new("ShaderNodeTexNoise"); n1.location = (-640, -400)
    n1.inputs["Scale"].default_value = 1.7; n1.inputs["Detail"].default_value = 5.0; n1.inputs["Roughness"].default_value = 0.6
    n2 = nodes.new("ShaderNodeTexNoise"); n2.location = (-640, -650)
    n2.inputs["Scale"].default_value = 0.045; n2.inputs["Detail"].default_value = 3.0; n2.inputs["Roughness"].default_value = 0.55
    links.new(tc.outputs["Object"], n1.inputs["Vector"])
    links.new(tc.outputs["Object"], n2.inputs["Vector"])
    mx = nodes.new("ShaderNodeMath"); mx.operation = "ADD"; mx.location = (-380, -520)
    mx.use_clamp = True
    m1 = nodes.new("ShaderNodeMath"); m1.operation = "MULTIPLY"; m1.location = (-380, -420); m1.inputs[1].default_value = 0.55
    m2 = nodes.new("ShaderNodeMath"); m2.operation = "MULTIPLY"; m2.location = (-380, -650); m2.inputs[1].default_value = 0.75
    links.new(n1.outputs["Fac"], m1.inputs[0]); links.new(n2.outputs["Fac"], m2.inputs[0])
    links.new(m1.outputs[0], mx.inputs[0]); links.new(m2.outputs[0], mx.inputs[1])
    ramp = nodes.new("ShaderNodeValToRGB"); ramp.location = (-150, -520)
    ramp.color_ramp.elements[0].position = 0.32
    ramp.color_ramp.elements[0].color = (0.06, 0.28, 0.04, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (0.26, 0.52, 0.09, 1.0)
    links.new(mx.outputs[0], ramp.inputs["Fac"])
    mix = nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.location = (300, 100)
    links.new(mr.outputs["Result"], mix.inputs[0])
    links.new(a_col.outputs["Color"], mix.inputs[6])
    links.new(ramp.outputs["Color"], mix.inputs[7])
    links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def paint_meadow_attr(land, instances, params, attr_name="Meadow", col_attr="Col"):
    """Meadow mask (0..1) per Land vertex = gaussian splat of grass.json seeds, killed on sand/snow/rock/water-edge."""
    from mathutils.kdtree import KDTree
    sigma = float(params.get("meadow_sigma_m", 140.0))
    gain = float(params.get("meadow_gain", 0.9))
    lw = dict(params.get("meadow_layer_weight") or {"plains": 1.0, "normal": 0.55, "sparse": 0.10})
    kd = KDTree(max(1, len(instances)))
    wts = []
    is_pl = []
    for i, g in enumerate(instances):
        kd.insert(latlon_to_dir_hydro(float(g["lat"]), float(g["lon"])) * RADIUS, i)
        wts.append(float(lw.get(g.get("layer", "normal"), 0.5)))
        is_pl.append(g.get("layer") == "plains")
    kd.balance()
    k_ord = float(params.get("near_ordinary_mult", 5.0))
    k_pl = float(params.get("near_plains_mult", 10.0))
    dattr = mesh_dens = None
    mesh = land.data
    old = mesh.color_attributes.get(attr_name)
    if old is not None:
        mesh.color_attributes.remove(old)
    ca = mesh.color_attributes.new(name=attr_name, type="FLOAT_COLOR", domain="POINT")
    old_d = mesh.color_attributes.get("GrassDens")
    if old_d is not None:
        mesh.color_attributes.remove(old_d)
    da = mesh.color_attributes.new(name="GrassDens", type="FLOAT_COLOR", domain="POINT")  # R = (mult-1)/9, mult in 1..10
    base = mesh.color_attributes.get(col_attr)
    n_green = 0
    wsum = 0.0
    for i, v in enumerate(mesh.vertices):
        p = Vector(v.co).normalized() * RADIUS
        s = 0.0
        s_pl = 0.0
        for (_co, idx, dist) in kd.find_range(p, 2.6 * sigma):
            e = wts[idx] * math.exp(-((dist / sigma) ** 2))
            s += e
            if is_pl[idx]:
                s_pl += e
        w = 1.0 - math.exp(-gain * s)
        if base is not None and w > 0.0:
            c = base.data[i].color
            gr = c[1] - c[0]
            f = max(0.0, min(1.0, (gr - 0.06) / 0.14))  # kill on sand / snow / rock / tundra
            w *= f
        ca.data[i].color = (w, w, w, 1.0)
        # near-field density multiplier: smooth over the green->yellow transition, 5x ordinary .. 10x plains
        gs = max(0.0, min(1.0, (w - 0.12) / 0.48))
        gs = gs * gs * (3.0 - 2.0 * gs)
        pf = max(0.0, min(1.0, (s_pl / max(s, 1e-6) - 0.25) / 0.5))
        pf = pf * pf * (3.0 - 2.0 * pf)
        mult = 1.0 + ((k_ord + (k_pl - k_ord) * pf) - 1.0) * gs
        dv = (mult - 1.0) / 9.0
        da.data[i].color = (dv, dv, dv, 1.0)
        if w > 0.25:
            n_green += 1
        wsum += w
    print("MEADOW_PAINTED verts", len(mesh.vertices), "green_verts", n_green, "mean_w", round(wsum / max(1, len(mesh.vertices)), 4), flush=True)
    return {"verts": len(mesh.vertices), "green_verts": n_green}


def remove_grass_instances():
    victims = [o for o in bpy.data.objects
               if o.get("lp_grass") or (o.name.startswith("grass_") and o.type == "MESH" and not o.name.startswith("Template"))]
    if victims:
        bpy.data.batch_remove(victims)
    return len(victims)


def pick_meadow_focus(instances, sun_travel, min_lit=0.38, max_lit=0.62):
    """Plains seed with most plains neighbours within 170 m on the sunlit side."""
    from mathutils.kdtree import KDTree
    pl = [g for g in instances if g.get("layer") == "plains"]
    kd = KDTree(len(pl))
    pos = []
    for i, g in enumerate(pl):
        p = latlon_to_dir_hydro(float(g["lat"]), float(g["lon"]))
        pos.append(p)
        kd.insert(p * RADIUS, i)
    kd.balance()
    best = None
    for i, g in enumerate(pl):
        lit = -pos[i].dot(sun_travel)
        if lit < min_lit or lit > max_lit:
            continue
        cnt = len(kd.find_range(pos[i] * RADIUS, 170.0))
        sc = cnt
        if best is None or sc > best[0]:
            best = (sc, g, cnt, lit)
    return best


def apply_grass_i2(land, coll, grass_payload, templates, params, hydro_water=None):
    """Instances snapped to Land surface + Meadow mask + meadow ground material. Returns stats dict."""
    import time as _t
    t0 = _t.time()
    inst = list(grass_payload.get("instances", []))
    remove_grass_instances()
    gc = bpy.data.collections.get("GrassI2")
    if gc is None:
        gc = bpy.data.collections.new("GrassI2")
        coll.children.link(gc)
    bvh = make_land_bvh(land)
    placed = 0
    for g in inst:
        pid = g.get("prefab_id") or "grass_cluster_a"
        if pid not in templates:
            continue
        instance_grass_from_template(templates[pid], g.get("id"), float(g["lat"]), float(g["lon"]),
                                     float(g.get("scale", 5.0)), float(g.get("yaw_deg", 0.0)), gc, bvh=bvh)
        placed += 1
    t1 = _t.time()
    mst = paint_meadow_attr(land, inst, params)
    mat = land.data.materials[0]
    upgrade_land_material_meadow(mat)
    t2 = _t.time()
    print("GRASS_I2_APPLY placed", placed, "inst_s", round(t1 - t0, 2), "meadow_s", round(t2 - t1, 2), flush=True)
    return {"placed": placed, "inst_s": t1 - t0, "meadow_s": t2 - t1, "bvh": bvh, "coll": gc, **mst}


class LandField:
    """IDW sampler (4 nearest Land verts) of Meadow weight and near-field density multiplier."""

    def __init__(self, land):
        from mathutils.kdtree import KDTree
        me = land.data
        nv = len(me.vertices)
        self.kd = KDTree(nv)
        self.pos = []
        for i, v in enumerate(me.vertices):
            pv = Vector(v.co).normalized() * RADIUS
            self.pos.append(pv)
            self.kd.insert(pv, i)
        self.kd.balance()
        buf = [0.0] * (nv * 4)
        me.color_attributes["Meadow"].data.foreach_get("color", buf)
        self.w = buf[0::4]
        buf2 = [0.0] * (nv * 4)
        me.color_attributes["GrassDens"].data.foreach_get("color", buf2)
        self.m = [1.0 + 9.0 * x for x in buf2[0::4]]

    def set_water(self, land_bvh, water_obj):
        from mathutils.bvhtree import BVHTree
        self.land_bvh = land_bvh
        self.water_bvh = BVHTree.FromObject(water_obj, bpy.context.evaluated_depsgraph_get()) if water_obj is not None else None

    def is_water(self, v):
        if getattr(self, "water_bvh", None) is None:
            return False
        n = Vector(v).normalized()
        o = n * (RADIUS + 120.0)
        hw = self.water_bvh.ray_cast(o, -n, 260.0)
        if not hw or hw[0] is None:
            return False
        hl = self.land_bvh.ray_cast(o, -n, 260.0)
        if not hl or hl[0] is None:
            return True
        return hl[0].length < hw[0].length + 0.5

    def at_vec(self, v):
        p = Vector(v).normalized() * RADIUS
        sw = sm = sk = 0.0
        for (_co, idx, dist) in self.kd.find_n(p, 4):
            k = 1.0 / (dist + 0.5)
            sw += self.w[idx] * k
            sm += self.m[idx] * k
            sk += k
        return sw / sk, sm / sk

    def at_latlon(self, lat, lon):
        return self.at_vec(latlon_to_dir_hydro(lat, lon))


def spawn_near_patch(coll, templates, near, bvh):
    for g in near:
        pid = g["prefab_id"]
        if pid not in templates:
            continue
        instance_grass_from_template(templates[pid], g["id"], g["lat"], g["lon"], g["scale"], g["yaw_deg"], coll, bvh=bvh, sink_m=0.05)
    return len(near)


def get_near_collection(root):
    gn = bpy.data.collections.get("GrassNear")
    if gn is None:
        gn = bpy.data.collections.new("GrassNear")
        root.children.link(gn)
    return gn


def clear_near_patch():
    victims = [o for o in bpy.data.objects if o.name.startswith("near_") and o.get("lp_grass")]
    if victims:
        bpy.data.batch_remove(victims)
    return len(victims)


def _hide_clouds(flag):
    n = 0
    for o in bpy.data.objects:
        if o.type == "MESH" and any(m and m.name.startswith("cloud") for m in o.data.materials):
            o.hide_render = bool(flag)
            n += 1
    return n


def render_ground_view(name, focus_lat, focus_lon, bvh, back_m, cam_up_m, look_up_m, lens, filepath,
                       res=(1280, 720), samples=None, az_deg=200.0, shadow_dist=900.0):
    """Camera at back_m from focus (direction az_deg from east toward north), cam_up_m over ground."""
    n = Vector(latlon_to_dir_hydro(focus_lat, focus_lon))
    helper = Vector((0.0, 0.0, 1.0)) if abs(n.z) < 0.9 else Vector((1.0, 0.0, 0.0))
    east = n.cross(helper).normalized()
    north = n.cross(east) * -1.0
    north = east.cross(n).normalized()
    a = math.radians(az_deg)
    horiz = east * math.cos(a) + north * math.sin(a)
    gp = ground_point(bvh, n)
    cam_dir = (n * RADIUS + horiz * back_m).normalized()
    cg = ground_point(bvh, cam_dir)
    cam_loc = cg + cam_dir * cam_up_m
    target = gp + n * look_up_m
    cd = bpy.data.cameras.new(name)
    cam = bpy.data.objects.new(name, cd)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = cam_loc
    fwd = (target - cam_loc).normalized()
    upv = Vector(cam_dir)  # local "up" = planet normal, keeps the horizon level
    right = fwd.cross(upv).normalized()
    cup = right.cross(fwd).normalized()
    from mathutils import Matrix
    cam.rotation_euler = Matrix((right, cup, -fwd)).transposed().to_euler()
    cd.lens = lens
    cd.clip_start = 0.1
    cd.clip_end = RADIUS * 20
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.filepath = filepath
    ee = getattr(sc, "eevee", None)
    old_samples = None
    if ee is not None and samples and hasattr(ee, "taa_render_samples"):
        old_samples = ee.taa_render_samples
        ee.taa_render_samples = int(samples)
    for light in bpy.data.lights:
        if light.type == "SUN" and hasattr(light, "shadow_cascade_max_distance"):
            try:
                light.shadow_cascade_max_distance = shadow_dist
            except Exception:
                pass
    import time as _t
    t0 = _t.time()
    bpy.ops.render.render(write_still=True)
    dt = _t.time() - t0
    if old_samples is not None:
        ee.taa_render_samples = old_samples
    print("GRASS_VIEW", name, filepath, "render_s", round(dt, 1), "cam_alt_over_ground", round((cam_loc.length - cg.length), 2), flush=True)
    return dt


def scatter_cluster_spaced(center_lat, center_lon, count, spread_m, seed, min_sep_m=10.0):
    rng = random.Random(seed)
    spread_deg = meters_to_deg(spread_m)
    min_sep_deg = meters_to_deg(min_sep_m)
    pts = []
    attempts = 0
    while len(pts) < count and attempts < count * 60:
        attempts += 1
        pla = center_lat + rng.uniform(-spread_deg, spread_deg)
        plo = center_lon + rng.uniform(-spread_deg, spread_deg)
        ok = True
        for a, b in pts:
            if (pla - a) ** 2 + (plo - b) ** 2 < min_sep_deg ** 2:
                ok = False
                break
        if ok:
            pts.append((pla, plo))
    return pts




def rim_scale_at_theta(rim_radii_m, segments, theta):
    if not rim_radii_m:
        return 1.0
    if theta < 0:
        theta += 2.0 * math.pi
    t = (theta / (2.0 * math.pi)) * segments
    i0 = int(math.floor(t)) % segments
    i1 = (i0 + 1) % segments
    f = t - math.floor(t)
    r = rim_radii_m[i0] * (1.0 - f) + rim_radii_m[i1] * f
    return max(1e-3, r)


def point_in_water_mask(lat, lon, hydro, margin_m=12.0):
    return hydro["is_water_latlon"](lat, lon, margin_m=margin_m)


def densify_land_near_shore_field(land, field_fn, threshold, band=0.075, passes=3, cuts=1):
    mesh = land.data
    bm = bmesh.new()
    bm.from_mesh(mesh)

    def select_near():
        bm.edges.ensure_lookup_table()
        count = 0
        for e in bm.edges:
            e.select = False
            ok = False
            for v in e.verts:
                p = v.co.normalized()
                h = field_fn((p.x, p.y, p.z))
                if abs(h - threshold) < band:
                    ok = True
                    break
            e.select = ok
            if ok:
                count += 1
        return count

    total_sel = 0
    for pi in range(passes):
        sel = select_near()
        total_sel += sel
        selected = [e for e in bm.edges if e.select]
        print("DENSIFY_FIELD_PASS", pi, "edges", sel)
        if not selected:
            break
        bmesh.ops.subdivide_edges(bm, edges=selected, cuts=cuts, use_grid_fill=True)
        for v in bm.verts:
            rlen = v.co.length
            if rlen < 1e-8:
                continue
            if abs(rlen - RADIUS) > 40.0:
                v.co = v.co.normalized() * RADIUS
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    print("DENSIFY_FIELD_TOTAL", total_sel, "VERTS_NOW", len(mesh.vertices))


def carve_basins_from_field(land, field_fn, threshold, basin_depth_m=4.0, shore_band=0.05):
    """Carve a shallow, walk-in lake/ocean bed (0 m at the coast -> basin_depth_m inside)."""
    mesh = land.data
    carved = 0
    for v in mesh.vertices:
        p = Vector(v.co).normalized()
        h = field_fn((p.x, p.y, p.z))
        if h >= threshold:
            continue
        # smooth shelf: no vertical step at the shoreline
        t = clamp01((threshold - h) / max(1e-6, 0.28))
        depth = basin_depth_m * (t ** 0.60)
        if depth > 0.01:
            v.co = p * (RADIUS - depth)
            carved += 1
    mesh.update()
    print("CARVE_FIELD verts", carved, "depth_m", basin_depth_m)


class FieldCache:
    """Quantized direction cache to avoid re-evaluating expensive FBM millions of times."""
    def __init__(self, field_fn, quant=512):
        self.field_fn = field_fn
        self.quant = quant
        self.cache = {}
        self.hits = 0
        self.miss = 0

    def _key(self, p):
        q = self.quant
        return (int(round(p[0] * q)), int(round(p[1] * q)), int(round(p[2] * q)))

    def __call__(self, p):
        # p: tuple/Vector-like
        if hasattr(p, "x"):
            pt = (float(p.x), float(p.y), float(p.z))
        else:
            pt = (float(p[0]), float(p[1]), float(p[2]))
        # normalize lightly
        n2 = pt[0]*pt[0] + pt[1]*pt[1] + pt[2]*pt[2]
        if n2 <= 1e-12:
            pt = (0.0, 0.0, 1.0)
        else:
            inv = n2 ** -0.5
            pt = (pt[0]*inv, pt[1]*inv, pt[2]*inv)
        k = self._key(pt)
        if k in self.cache:
            self.hits += 1
            return self.cache[k]
        self.miss += 1
        v = self.field_fn(pt)
        self.cache[k] = v
        return v



def paint_shore_from_field(land, field_fn, threshold, shore_band=0.04):
    mesh = land.data
    ca = mesh.color_attributes.get("Col")
    if ca is None:
        return
    sand = PALETTE["sand"]
    sand_wet = PALETTE["sand_wet"]
    painted = 0
    for i, v in enumerate(mesh.vertices):
        p = Vector(v.co).normalized()
        h = field_fn((p.x, p.y, p.z))
        # paint a thin tan rim on both sides of the coastline
        if abs(h - threshold) > shore_band:
            continue
        # land-side preferred
        t = abs(h - threshold) / max(1e-6, shore_band)
        t = clamp01(t)
        wet = h < threshold + shore_band * 0.35
        w = softstep(1.0 - t)
        w = 0.28 + 0.55 * w
        sc = sand_wet if wet else sand
        old = ca.data[i].color
        ca.data[i].color = (
            old[0] * (1 - w) + sc[0] * w,
            old[1] * (1 - w) + sc[1] * w,
            old[2] * (1 - w) + sc[2] * w,
            1.0,
        )
        painted += 1
    print("SHORE_FIELD_PAINTED", painted)



def _lerp3(a, b, u):
    return (a[0] + (b[0] - a[0]) * u,
            a[1] + (b[1] - a[1]) * u,
            a[2] + (b[2] - a[2]) * u)


def paint_seabed_from_field(land, field_fn, threshold, band=0.28):
    """Tint the carved bed: sandy shelf near the coast -> deep olive/teal offshore."""
    mesh = land.data
    ca = mesh.color_attributes.get("Col")
    if ca is None:
        return
    c_sh = (0.95, 0.87, 0.67)
    c_md = (0.78, 0.73, 0.52)
    c_dp = (0.16, 0.36, 0.36)
    painted = 0
    for i, v in enumerate(mesh.vertices):
        p = Vector(v.co).normalized()
        h = field_fn((p.x, p.y, p.z))
        if h >= threshold:
            continue
        t = clamp01((threshold - h) / max(1e-6, band)) ** 0.70
        if t < 0.65:
            col = _lerp3(c_sh, c_md, t / 0.65)
        else:
            col = _lerp3(c_md, c_dp, (t - 0.65) / 0.35)
        ca.data[i].color = (col[0], col[1], col[2], 1.0)
        painted += 1
    print("SEABED_FIELD_PAINTED", painted)


def paint_water_depth_color(obj, field_fn, threshold, band=0.26, attr_name="Col"):
    """Turquoise shallows -> deep teal water, with a subtle chop mottle."""
    mesh = obj.data
    ca = mesh.color_attributes.get(attr_name)
    if ca is None:
        ca = mesh.color_attributes.new(name=attr_name, type="FLOAT_COLOR", domain="POINT")
    wa = mesh.attributes.get("WAlpha")
    if wa is None:
        wa = mesh.attributes.new(name="WAlpha", type="FLOAT", domain="POINT")
    c_sh = (0.30, 0.78, 0.84)
    c_md = (0.12, 0.56, 0.70)
    c_dp = (0.03, 0.20, 0.45)
    painted = 0
    for i, v in enumerate(mesh.vertices):
        p = Vector(v.co).normalized()
        h = field_fn((p.x, p.y, p.z))
        t = clamp01((threshold - h) / max(1e-6, band)) ** 0.65
        if t < 0.60:
            col = _lerp3(c_sh, c_md, t / 0.60)
        else:
            col = _lerp3(c_md, c_dp, (t - 0.60) / 0.40)
        mott = 0.030 * math.sin(p.x * 17.0 + p.y * 9.0 + 2.1) * math.sin(p.z * 13.0 - p.x * 5.0 + 1.3)
        ca.data[i].color = (
            clamp01(col[0] + mott), clamp01(col[1] + mott), clamp01(col[2] + mott), 1.0,
        )
        # Physical depth drives opacity: shallows nearly clear (seabed/coral read
        # through), deep ocean still readable blue from orbit.
        depth_m = 4.2 * (clamp01((threshold - h) / 0.28) ** 0.60)
        wa.data[i].value = 0.08 + 0.42 * min(1.0, depth_m / 4.0)
        painted += 1
    print("WATER_DEPTH_PAINTED", painted)


def create_shore_foam(name, water_obj, mats, coll, width_m=1.0, lift_m=0.05, max_edges=36000,
                      field_fn=None, threshold=None):
    """Thin white foam band straddling every coastline edge of the water shell."""
    bm = bmesh.new()
    bm.from_mesh(water_obj.data)
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    bedges = [e for e in bm.edges if e.is_boundary]
    if len(bedges) > max_edges:
        step = int(math.ceil(len(bedges) / float(max_edges)))
        bedges = bedges[::step]
    verts = []
    faces = []
    R = RADIUS + lift_m
    half_w = width_m * 0.5
    for e in bedges:
        v1, v2 = e.verts
        p1 = v1.co.copy()
        p2 = v2.co.copy()
        tang = p2 - p1
        if tang.length < 1e-6:
            continue
        nmid = (p1 + p2).normalized()
        # Skip UV-seam "boundary" edges that are not real coastline: they sit
        # well below the water threshold and would draw a stripe across the ocean.
        if field_fn is not None and threshold is not None:
            if threshold - field_fn((nmid.x, nmid.y, nmid.z)) > 0.012:
                continue
        side = nmid.cross(tang)
        if side.length < 1e-6:
            continue
        side.normalize()
        i0 = len(verts)
        verts.extend([
            ((p1 + side * half_w).normalized()) * R,
            ((p2 + side * half_w).normalized()) * R,
            ((p2 - side * half_w).normalized()) * R,
            ((p1 - side * half_w).normalized()) * R,
        ])
        faces.append((i0, i0 + 1, i0 + 2, i0 + 3))
    bm.free()
    if not faces:
        print("SHORE_FOAM_SKIP empty", flush=True)
        return None
    me = bpy.data.meshes.new(name + "_Mesh")
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    link_to(ob, coll)
    me.materials.append(mats["foam"])
    set_flat(ob)
    print("SHORE_FOAM", name, "edges", len(bedges), "faces", len(faces), flush=True)
    return ob


def create_polar_ice_floes(name, north, core_deg, edge_deg, mats, coll, bvh,
                           field_fn=None, threshold=None, seed=13, spacing_m=2.1):
    """Scattered snow patches / sea-ice floes filling the polar transition band.

    The continuous snow cap is now painted onto the Land / Water surfaces; between
    core_deg and edge_deg the ground gets noise-clumped snow and the sea gets
    broken floes, with density ramping 0.85 -> 0.05 so the cap edge dissolves into
    the terrain instead of ending on a visible circle.  Everything is merged into
    one mesh.
    """
    rng = random.Random(seed)
    verts, cols, faces = [], [], []
    n_patch = 0
    core_rad = math.radians(core_deg)
    edge_rad = math.radians(edge_deg)
    ring_step = math.radians(0.55)
    th = core_rad
    while th < edge_rad - 1e-6:
        t = (th - core_rad) / max(1e-6, edge_rad - core_rad)
        n_ring = max(12, int(round(2.0 * math.pi * RADIUS * math.sin(th) / spacing_m)))
        density = 0.05 + 0.80 * (1.0 - t) ** 1.05
        for j in range(n_ring):
            lon = 2.0 * math.pi * j / n_ring + rng.uniform(0.0, 0.45) * (2.0 * math.pi / n_ring)
            th_j = th + math.radians(rng.uniform(-0.28, 0.28))
            st, ct = math.sin(th_j), math.cos(th_j)
            n = Vector((st * math.cos(lon), st * math.sin(lon),
                        ct if north else -ct)).normalized()
            blob = (0.60 * hash_noise(n.x * 7.0, n.y * 7.0, n.z * 7.0, 41)
                    + 0.40 * hash_noise(n.x * 19.0, n.y * 19.0, n.z * 19.0, 53))
            if blob <= 1.0 - density:
                continue
            pr = rng.uniform(0.65, 1.35) * (1.55 - 0.85 * t) * 1.35
            depth = _seabed_depth(field_fn, n, threshold) if field_fn else 0.0
            if depth > 0.02:
                base = n * (RADIUS + 0.12)
                jit = rng.uniform(-0.02, 0.02)
                c = (0.86 + jit, 0.91 + jit, 0.98 + jit)
            else:
                base = ground_point(bvh, n, 0.06)
                jit = rng.uniform(-0.015, 0.015)
                c = (0.94 + jit, 0.95 + jit, 0.98 + jit)
            east = Vector((0, 0, 1)).cross(n)
            if east.length < 1e-5:
                east = Vector((1, 0, 0))
            east.normalize()
            north_t = n.cross(east).normalized()
            nsides = rng.randint(6, 10)
            cidx = len(verts)
            verts.append(tuple(base))
            cols.append((c[0], c[1], c[2], 1.0))
            for k in range(nsides):
                a = 2.0 * math.pi * k / nsides + rng.uniform(-0.18, 0.18)
                rr = pr * rng.uniform(0.72, 1.0)
                off = (east * (math.cos(a) * rr)
                       + north_t * (math.sin(a) * rr * 0.82))
                verts.append(tuple(base + off))
                cols.append((c[0], c[1], c[2], 1.0))
            for k in range(nsides):
                faces.append((cidx, cidx + 1 + k, cidx + 1 + (k + 1) % nsides))
            n_patch += 1
        th += ring_step
    if not faces:
        print("ICE_FLOES_SKIP", name, flush=True)
        return None
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth = True
    ca = mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    for i, c in enumerate(cols):
        ca.data[i].color = c
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mats["ice_vc"])
    coll.objects.link(obj)
    print("ICE_FLOES", name, "patches", n_patch, "verts", len(verts), flush=True)
    return obj


def make_water_from_land_mask(name, land, mats, coll, field_fn, threshold, inset_m=2.8, keep_band=0.0):
    """Build water by cloning densified Land and deleting land-side verts.

    Coasts then share the same subdivision as shore painting — no coarse ico hex chunks.
    """
    src = land.data
    mesh = src.copy()
    mesh.name = name + "_Mesh"
    obj = bpy.data.objects.new(name, mesh)
    link_to(obj, coll)

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    kill = []
    for v in bm.verts:
        p = v.co.normalized()
        h = field_fn((p.x, p.y, p.z))
        if h >= threshold - keep_band:
            kill.append(v)
        else:
            v.co = p * (RADIUS - inset_m)
    bmesh.ops.delete(bm, geom=kill, context="VERTS")
    # drop degenerate loose geometry
    bm.faces.ensure_lookup_table()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # slight boundary smooth: average boundary verts with neighbors then reproject
    bm.verts.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    for _ in range(2):
        moves = []
        for v in bm.verts:
            if not v.is_boundary:
                continue
            acc = Vector((0.0, 0.0, 0.0))
            n = 0
            for e in v.link_edges:
                for ov in e.verts:
                    if ov is not v:
                        acc += ov.co
                        n += 1
            if n:
                avg = acc / float(n)
                mixed = v.co.lerp(avg, 0.35)
                moves.append((v, mixed.normalized() * (RADIUS - inset_m)))
        for v, co in moves:
            v.co = co
            # re-enforce water
            p = v.co.normalized()
            if field_fn((p.x, p.y, p.z)) >= threshold:
                # push slightly inward angularly toward any water neighbor
                pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    while mesh.materials:
        mesh.materials.pop(index=0)
    mesh.materials.append(mats["water"])
    set_smooth(obj)
    print("WATER_FROM_LAND", name, "verts", len(mesh.vertices), "faces", len(mesh.polygons), "inset", inset_m, flush=True)
    return obj

def make_water_from_mask(name, mats, coll, field_fn, threshold, inset_m=2.6, subdivisions=7):
    """Icosphere clipped to water mask — supports wrapping seas + inland lakes in one mesh."""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdivisions, radius=RADIUS - inset_m, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    # delete land vertices
    to_del = []
    for v in bm.verts:
        p = v.co.normalized()
        h = field_fn((p.x, p.y, p.z))
        if h >= threshold:
            to_del.append(v)
        else:
            v.co = p * (RADIUS - inset_m)
    bmesh.ops.delete(bm, geom=to_del, context="VERTS")
    # one boundary refine pass for less hex-chunk coasts
    bm.edges.ensure_lookup_table()
    bm.verts.ensure_lookup_table()
    boundary = [e for e in bm.edges if e.is_boundary]
    if boundary:
        bmesh.ops.subdivide_edges(bm, edges=boundary, cuts=1, use_grid_fill=True)
        # re-clip: landward new verts delete; water stay on sphere
        bm.verts.ensure_lookup_table()
        kill = []
        for v in bm.verts:
            p = v.co.normalized()
            h = field_fn((p.x, p.y, p.z))
            if h >= threshold:
                kill.append(v)
            else:
                v.co = p * (RADIUS - inset_m)
        if kill:
            bmesh.ops.delete(bm, geom=kill, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    # unlink from scene collection then link to our coll
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    link_to(obj, coll)
    if not obj.data.materials:
        obj.data.materials.append(mats["water"])
    else:
        obj.data.materials[0] = mats["water"]
    set_smooth(obj)
    print("WATER_MASK", name, "verts", len(mesh.vertices), "faces", len(mesh.polygons), "inset", inset_m)
    return obj



def assert_no_sand_meshes():
    banned = ("sand", "beach", "shoretray", "sand_tray", "sandtray")
    bad = [o.name for o in bpy.data.objects if any(b in o.name.lower() for b in banned)]
    if bad:
        raise RuntimeError("Forbidden sand/beach objects still present: " + ", ".join(bad))
    print("ASSERT_NO_SAND_MESH_OK")


def estimate_water_fraction(lake_specs):
    """Rough planar sum of pi r^2 / (4 pi R^2); bean ~1 average."""
    area = 0.0
    for lat, lon, wr, bean, wobble, phase, phase3 in lake_specs:
        # slight bean inflation average ~1.0
        area += math.pi * (wr ** 2)
    frac = area / (4.0 * math.pi * RADIUS * RADIUS)
    print("WATER_FRAC_ESTIMATE", round(frac, 3), "lakes", len(lake_specs))
    return frac


def copy_to_resources(script_src):
    targets = [
        (OUT_BLEND, os.path.join(RES_BLEND_DIR, "m0_little_planet%s.blend" % SUF)),
        (script_src, os.path.join(RES_BLEND_DIR, "build_m0_planet.py")),
        (OUT_FBX, os.path.join(RES_FBX_DIR, "m0_little_planet%s.fbx" % SUF)),
        (PREVIEW_A, os.path.join(RES_PREV_DIR, "preview_a%s.png" % SUF)),
        (PREVIEW_B, os.path.join(RES_PREV_DIR, "preview_b%s.png" % SUF)),
        (PREVIEW_C, os.path.join(RES_PREV_DIR, "preview_c%s.png" % SUF)),
        (OUT_BLEND, os.path.join(DL_DIR, "m0_little_planet%s.blend" % SUF)),
        (OUT_FBX, os.path.join(DL_DIR, "m0_little_planet%s.fbx" % SUF)),
        (PREVIEW_A, os.path.join(DL_DIR, "preview_a%s.png" % SUF)),
        (PREVIEW_B, os.path.join(DL_DIR, "preview_b%s.png" % SUF)),
        (PREVIEW_A, os.path.join(DL_DIR, "round_h_a%s.png" % SUF)),
        (PREVIEW_B, os.path.join(DL_DIR, "round_h_b%s.png" % SUF)),
        (PREVIEW_A, os.path.join(GROKBOT_DIR, "preview_a%s.png" % SUF)),
        (PREVIEW_B, os.path.join(GROKBOT_DIR, "preview_b%s.png" % SUF)),
        (script_src, os.path.join(ART_DIR, "build_m0_planet.py")),
        (script_src, os.path.join(DL_DIR, "build_m0_planet.py")),
    ]
    for src, dst in targets:
        if not os.path.isfile(src):
            print("MISSING_SRC", src)
            continue
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        if os.path.abspath(src) != os.path.abspath(dst):
            shutil.copy2(src, dst)
            print("COPIED", dst)


def vec_to_latlon(v):
    v = Vector(v).normalized()
    return math.degrees(math.asin(max(-1.0, min(1.0, v.z)))), math.degrees(math.atan2(v.y, v.x))


def find_fertile_focus(fld, sun_travel, seed=11):
    """Land vertex deep inside fertile plains (10x everywhere within 60 m), moderately lit."""
    rng = random.Random(seed)
    cand = [i for i in range(len(fld.w)) if fld.m[i] >= 9.8]
    rng.shuffle(cand)
    for i in cand[:3000]:
        n = fld.pos[i].normalized()
        lit = -n.dot(sun_travel)
        if lit < 0.40 or lit > 0.62:
            continue
        helper = Vector((0.0, 0.0, 1.0)) if abs(n.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        east = n.cross(helper).normalized()
        north = east.cross(n).normalized()
        ok = True
        for a in range(0, 360, 45):
            d = east * math.cos(math.radians(a)) + north * math.sin(math.radians(a))
            for r in (25.0, 60.0):
                if fld.at_vec(n * RADIUS + d * r)[1] < 9.5:
                    ok = False
                    break
            if not ok:
                break
        if ok:
            return n * RADIUS, {"lit": round(lit, 2), "latlon": tuple(round(x, 4) for x in vec_to_latlon(n))}
    return None


def find_transition_view(fld, sun_travel, seed=7, tries=4000):
    """Point M (Meadow weight ~0.5) with fertile green behind the camera and a wide yellow plain ahead.
    Returns (M_vec, az_deg of the green side, info). Direction frame == render_ground_view's (east/north)."""
    rng = random.Random(seed)
    cand = [i for i in range(len(fld.w)) if 0.40 < fld.w[i] < 0.60]
    rng.shuffle(cand)
    best = None
    cnt = {"lit": 0, "wet": 0, "fert": 0, "yel": 0, "ok": 0}
    for i in cand[:tries]:
        n = fld.pos[i].normalized()
        lit = -n.dot(sun_travel)
        if lit < 0.38 or lit > 0.66:
            cnt["lit"] += 1
            continue
        helper = Vector((0.0, 0.0, 1.0)) if abs(n.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        east = n.cross(helper).normalized()
        north = east.cross(n).normalized()
        for az in range(0, 360, 20):
            a = math.radians(az)
            dirc = east * math.cos(a) + north * math.sin(a)
            perp = dirc.cross(n).normalized()
            wet = False
            for d in (-100.0, -60.0, -30.0, 0.0, 25.0, 50.0, 75.0):
                for off in (0.0, 30.0, -30.0):
                    if fld.is_water(n * RADIUS + dirc * d + perp * off):
                        wet = True
                        break
                if wet:
                    break
            if wet:
                cnt["wet"] += 1
                continue
            g = [fld.at_vec(n * RADIUS + dirc * d) for d in (20.0, 45.0, 70.0)]
            y = [fld.at_vec(n * RADIUS - dirc * d)[0] for d in (30.0, 60.0, 100.0)]
            if g[0][0] < 0.6 or g[0][1] < 5.0:
                cnt["fert"] += 1
                continue
            if y[0] > 0.38 or y[2] > 0.3:
                cnt["yel"] += 1
                continue
            cnt["ok"] += 1
            sc = (g[0][0] - y[0]) + 0.5 * (g[2][0] - y[2]) - abs(lit - 0.5)
            if best is None or sc > best[0]:
                best = (sc, n * RADIUS, az, {"w_green_20_45_70": [round(x[0], 2) for x in g], "dens_green_20m": round(g[0][1], 2), "w_yellow_30_60_100": [round(x, 2) for x in y], "lit": round(lit, 2), "latlon": tuple(round(x, 4) for x in vec_to_latlon(n))})
    print("GRASS_I3_TRANSITION_SEARCH cand", len(cand), "found", best is not None, cnt, flush=True)
    if best is None:
        return None
    return best[1], best[2], best[3]


def render_grass_i3_previews(st, templates, params, payload, preview_a=None, preview_b=None, out_dir=None, copy_final=True):
    """grass-i3: dense fertility-scaled near patch. Renders close / transition / meadow ground views."""
    land = bpy.data.objects["Land"]
    seeds_coll, bvh = st["coll"], st["bvh"]
    root = bpy.data.collections.get("M0_LittlePlanet") or bpy.context.scene.collection
    near_coll = get_near_collection(root)
    clear_near_patch()
    fld = LandField(land)
    fld.set_water(bvh, bpy.data.objects.get("WaterMask"))
    sun = bpy.data.objects["Sun"]
    sun_travel = (sun.matrix_world.to_3x3() @ Vector((0, 0, -1))).normalized()
    out_dir = out_dir or ART_DIR
    sc = bpy.context.scene
    sc.render.film_transparent = False
    _hide_clouds(True)
    seeds_coll.hide_render = True  # drop the x5 preview seed clusters: near view is carried by the real-scale near patch
    seed = params.get("seed", grass_m0.DEFAULT_SEED)
    stats = {}
    results = {}

    def near_density(la, lo):
        return fld.at_latlon(la, lo)[1]

    # ---- A: plains focus (close + meadow) ----
    only = os.environ.get("LP_ONLY", "")
    ff = find_fertile_focus(fld, sun_travel)
    if ff is not None:
        print("GRASS_I3_FERTILE_FOCUS", ff[1], flush=True)
        flat, flon = vec_to_latlon(ff[0])
    else:
        best = pick_meadow_focus(payload["instances"], sun_travel)
        flat, flon = float(best[1]["lat"]), float(best[1]["lon"])
    w_f, m_f = fld.at_latlon(flat, flon)
    print("GRASS_I3_FOCUS", flat, flon, "meadow_w", round(w_f, 2), "density_mult", round(m_f, 2), flush=True)
    # camera for close shot sits 9 m from focus -> patch centred on the camera ground position
    def patch_center(back_m, az):
        n = Vector(latlon_to_dir_hydro(flat, flon))
        helper = Vector((0.0, 0.0, 1.0)) if abs(n.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        east = n.cross(helper).normalized()
        north = east.cross(n).normalized()
        a = math.radians(az)
        c = (n * RADIUS + (east * math.cos(a) + north * math.sin(a)) * back_m).normalized()
        return vec_to_latlon(c)
    tris = {"grass_cross_a": 20, "grass_cluster_a": 70, "grass_cluster_b": 90}
    t0 = time.time()
    if only != "transition":
        clat, clon = patch_center(9.0, 200.0)
        near = grass_m0.build_near_patch(seed, clat, clon, RADIUS, params, density_fn=near_density)
        t_build = time.time() - t0
        t0 = time.time()
        n_a = spawn_near_patch(near_coll, templates, near, bvh)
        t_spawn = time.time() - t0
        inner = sum(1 for g in near if g["ring"] == "inner")
        tri_a = sum(tris.get(g["prefab_id"], 80) for g in near)
        by_band = {}
        for lo_, hi_ in ((0, 8), (8, 20), (20, 35), (35, 55), (55, 230)):
            pass
        stats["close_patch"] = {"instances": n_a, "inner": inner, "tris": tri_a, "build_s": round(t_build, 3), "spawn_s": round(t_spawn, 1), "focus_density_mult": round(m_f, 2)}
        print("GRASS_I3_PATCH_A", stats["close_patch"], flush=True)
        results["close"] = render_ground_view("CamClose", flat, flon, bvh, back_m=9.0, cam_up_m=1.4, look_up_m=0.2,
            lens=32, filepath=os.path.join(out_dir, "grass_i3_close.png"), res=(1600, 900), samples=48, shadow_dist=150.0)
        results["meadow"] = render_ground_view("CamMeadow", flat, flon, bvh, back_m=330.0, cam_up_m=120.0, look_up_m=0.0,
            lens=30, filepath=os.path.join(out_dir, "grass_i3_meadow.png"), res=(1600, 900), samples=48)
    clear_near_patch()

    # ---- B: green -> yellow transition view ----
    tv = find_transition_view(fld, sun_travel)
    if tv is not None:
        M, az, info = tv
        print("GRASS_I3_TRANSITION", info, flush=True)
        mlat, mlon = vec_to_latlon(M)
        # camera 22 m on the green side of M, patch centred on the camera, looking at M + 12 m into the yellow
        n = M.normalized()
        helper = Vector((0.0, 0.0, 1.0)) if abs(n.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        east = n.cross(helper).normalized()
        north = east.cross(n).normalized()
        a = math.radians(az)
        dirc = east * math.cos(a) + north * math.sin(a)  # from M toward the camera (green side)
        tgt = (n * RADIUS - dirc * 25.0).normalized()
        tlat, tlon = vec_to_latlon(tgt)
        cvec = (n * RADIUS + dirc * 25.0).normalized()
        clat2, clon2 = vec_to_latlon(cvec)
        t0 = time.time()
        near2 = grass_m0.build_near_patch(seed, clat2, clon2, RADIUS, params, density_fn=near_density)
        tb2 = time.time() - t0
        t0 = time.time()
        n_b = spawn_near_patch(near_coll, templates, near2, bvh)
        ts2 = time.time() - t0
        stats["transition_patch"] = {"instances": n_b, "tris": sum(tris.get(g["prefab_id"], 80) for g in near2), "build_s": round(tb2, 3), "spawn_s": round(ts2, 1)}
        print("GRASS_I3_PATCH_B", stats["transition_patch"], flush=True)
        results["transition"] = render_ground_view("CamTransition", tlat, tlon, bvh, back_m=50.0, cam_up_m=3.5, look_up_m=0.0,
            lens=28, filepath=os.path.join(out_dir, "grass_i3_transition.png"), res=(1600, 900), samples=48, az_deg=az, shadow_dist=200.0)
        results["transition_wide"] = render_ground_view("CamTransitionHi", tlat, tlon, bvh, back_m=90.0, cam_up_m=35.0, look_up_m=0.0,
            lens=30, filepath=os.path.join(out_dir, "grass_i3_transition_wide.png"), res=(1600, 900), samples=48, az_deg=az, shadow_dist=400.0)
        clear_near_patch()
    else:
        print("GRASS_I3_NO_TRANSITION_FOUND", flush=True)
    seeds_coll.hide_render = False
    print("GRASS_I3_STATS", json.dumps(stats), "RENDER_S", {k: round(v, 1) for k, v in results.items()}, flush=True)
    if not copy_final:
        return stats
    names = ["grass_i3_close%s.png" % SUF, "grass_i3_meadow%s.png" % SUF,
             "grass_i3_transition%s.png" % SUF, "grass_i3_transition_wide%s.png" % SUF]
    box_prev = r"C:\Users\lenovo\.grokbot\little-planet-previews"
    for name in names:
        src = os.path.join(out_dir, name)
        if not os.path.isfile(src):
            continue
        for d in (ART_DIR, GROKBOT_DIR, box_prev, r"C:\Users\lenovo\Downloads", r"C:\Downloads"):
            try:
                os.makedirs(d, exist_ok=True)
                dst = os.path.join(d, name)
                if os.path.abspath(src) != os.path.abspath(dst):
                    shutil.copy2(src, dst)
            except Exception as ce:
                print("GRASS_I3_COPY_WARN", d, name, ce, flush=True)
    print("GRASS_I3_PREVIEWS_COPIED", flush=True)
    return stats


# ---------------- underwater reef life (clear-water acceptance) ----------------

def _seabed_depth(field_fn, n, threshold, basin_depth_m=4.2):
    h = field_fn((n.x, n.y, n.z))
    if h >= threshold:
        return 0.0
    return basin_depth_m * (clamp01((threshold - h) / 0.28) ** 0.60)


def _append_tube(verts, faces, p0, p1, r0, r1, sides=5):
    d = p1 - p0
    L = d.length
    if L < 1e-5:
        return
    a = d / L
    helper = Vector((0, 0, 1)) if abs(a.z) < 0.9 else Vector((1, 0, 0))
    u = a.cross(helper).normalized()
    v = a.cross(u).normalized()
    base = len(verts)
    for p, r in ((p0, r0), (p1, r1)):
        for i in range(sides):
            ang = 2.0 * math.pi * i / sides
            off = (u * math.cos(ang) + v * math.sin(ang)) * r
            verts.append(tuple(p + off))
    for i in range(sides):
        j = (i + 1) % sides
        faces.append((base + i, base + j, base + sides + j, base + sides + i))


def _mesh_object(name, verts, faces, mat, coll, smooth=True):
    me = bpy.data.meshes.new(name + "_Mesh")
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate()
    me.update()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(mat)
    coll.objects.link(ob)
    return ob


def _coral_geo(rng, height):
    """Branching coral: 5-8 tapered tubes leaning outward from a common base."""
    verts, faces = [], []
    nb = rng.randint(5, 8)
    base_r = height * rng.uniform(0.10, 0.15)
    for b in range(nb):
        ang = 2.0 * math.pi * b / nb + rng.uniform(-0.30, 0.30)
        lean = rng.uniform(0.10, 0.42)
        h = height * rng.uniform(0.55, 1.0)
        mid = Vector((math.cos(ang) * lean * h * 0.45,
                      math.sin(ang) * lean * h * 0.45, h * 0.58))
        tip = Vector((math.cos(ang) * lean * h,
                      math.sin(ang) * lean * h, h))
        _append_tube(verts, faces, Vector((0, 0, 0)), mid, base_r, base_r * 0.70)
        _append_tube(verts, faces, mid, tip, base_r * 0.70, base_r * 0.30)
    return verts, faces


def _seaweed_geo(rng, height, blades=4):
    """Ribbon kelp: several swaying strips rooted at the origin."""
    verts, faces = [], []
    for _ in range(blades):
        ang = rng.uniform(0, 2 * math.pi)
        lean = rng.uniform(0.10, 0.45)
        phase = rng.uniform(0, 2 * math.pi)
        w0 = height * rng.uniform(0.045, 0.075)
        sx = math.cos(ang + 0.5 * math.pi)
        sy = math.sin(ang + 0.5 * math.pi)
        segs = 7
        prev = None
        for k in range(segs + 1):
            t = k / float(segs)
            radial = (lean * height * (t ** 1.6)
                      + 0.10 * height * math.sin(3.0 * math.pi * t + phase) * t)
            cx = math.cos(ang) * radial
            cy = math.sin(ang) * radial
            w = w0 * (1.0 - 0.72 * t)
            verts.append((cx - sx * w, cy - sy * w, height * t))
            verts.append((cx + sx * w, cy + sy * w, height * t))
            if prev is not None:
                i = len(verts) - 2
                faces.append((prev, prev + 1, i + 1, i))
            prev = len(verts) - 2
    return verts, faces


def _starfish_geo(radius):
    verts = [Vector((0, 0, 0.05 * radius))]
    for i in range(10):
        a = 0.5 * math.pi + i * math.pi / 5.0
        r = radius * (1.0 if i % 2 == 0 else 0.40)
        verts.append(Vector((math.cos(a) * r, math.sin(a) * r, 0.0)))
    faces = [(0, 1 + i, 1 + ((i + 1) % 10)) for i in range(10)]
    return verts, faces


def _fish_geo(length):
    """Low-poly spindle fish with a flat tail fin, body along local +X."""
    sides = 6
    radi = (0.30, 0.10, -0.10, -0.30, -0.40)
    rads = (0.085, 0.120, 0.115, 0.075, 0.030)
    verts = [(length * 0.52, 0.0, 0.0)]
    starts = []
    for x, r in zip(radi, rads):
        starts.append(len(verts))
        for i in range(sides):
            a = 2.0 * math.pi * i / sides
            verts.append((length * x,
                          length * r * math.cos(a),
                          length * r * math.sin(a)))
    faces = []
    for i in range(sides):
        faces.append((0, 1 + i, 1 + ((i + 1) % sides)))
    for k in range(len(starts) - 1):
        b0, b1 = starts[k], starts[k + 1]
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((b0 + i, b0 + j, b1 + j, b1 + i))
    tail = len(verts)
    verts.append((length * -0.62, 0.0, 0.0))
    verts.append((length * -0.38, 0.0, length * 0.16))
    verts.append((length * -0.38, 0.0, length * -0.16))
    faces.append((tail, tail + 1, tail + 2))
    return verts, faces


def _load_reef_params():
    """Reef distribution params (seed.json["reef"]) with safe defaults."""
    p = {
        "coverage_fraction": 0.20,
        "depth_min_m": 0.6,
        "depth_max_m": 3.5,
        "cluster_count_min": 6,
        "cluster_count_max": 26,
        "cluster_min_sep_m": 9.0,
        "core_radius_m": [2.4, 5.2],
        "halo_scale": 1.5,
        "prop_density_per_m2": 0.55,
        "prop_min_sep_m": 0.45,
        "cluster_count": 0,
    }
    try:
        sp = os.path.join(RES_MAP_DIR, "seed.json")
        if os.path.isfile(sp):
            with open(sp, "r", encoding="utf-8") as sf:
                doc = json.load(sf)
            if isinstance(doc.get("reef"), dict):
                p.update({k: v for k, v in doc["reef"].items() if k != "notes"})
    except Exception as e:
        print("REEF_SEED_WARN", e, flush=True)
    return p


def estimate_shallow_area(field_fn, threshold, depth_min, depth_max, samples=6000,
                          max_abs_lat=90.0):
    """Sphere area (m^2) whose seabed depth falls inside the shallow reef band."""
    golden = math.pi * (3.0 - math.sqrt(5.0))
    sin_lat = math.sin(math.radians(min(90.0, max_abs_lat)))
    hits = 0
    for i in range(samples):
        y = 1.0 - (i / float(max(1, samples - 1))) * 2.0
        if abs(y) > sin_lat:
            continue
        r = math.sqrt(max(0.0, 1.0 - y * y))
        th = golden * i
        n = Vector((math.cos(th) * r, y, math.sin(th) * r))
        d = _seabed_depth(field_fn, n, threshold)
        if depth_min <= d <= depth_max:
            hits += 1
    sphere_m2 = 4.0 * math.pi * RADIUS * RADIUS
    return sphere_m2 * hits / float(samples)


def choose_reef_sites(field_fn, threshold, params, prefer_dir=None, seed=57):
    """Neyman-Scott parent sites: halo footprint total = coverage x shallow area.

    Parents are picked greedily from shallow-water candidates with a minimum
    separation, then their radii are uniformly rescaled so the summed halo disc
    area matches the budget.  Returns (sites, shallow_area_m2, target_m2).
    """
    rng = random.Random(seed)
    dmin = float(params["depth_min_m"])
    dmax = float(params["depth_max_m"])
    max_abs_lat = float(params.get("max_abs_lat", 40.0))
    sin_lat = math.sin(math.radians(min(90.0, max_abs_lat)))
    shallow_m2 = estimate_shallow_area(field_fn, threshold, dmin, dmax,
                                      max_abs_lat=max_abs_lat)
    target_m2 = shallow_m2 * float(params["coverage_fraction"])
    halo_scale = float(params["halo_scale"])
    r0, r1 = [float(x) for x in params["core_radius_m"]]
    sep_m = float(params["cluster_min_sep_m"])
    n_max = int(params["cluster_count_max"])
    n_min = int(params["cluster_count_min"])
    fixed_n = int(params.get("cluster_count") or 0)
    pref = Vector(prefer_dir).normalized() if prefer_dir is not None else Vector((0, 0, 1))

    golden = math.pi * (3.0 - math.sqrt(5.0))
    scored = []
    samples = 2400
    for i in range(samples):
        y = 1.0 - (i / float(samples - 1)) * 2.0
        r = math.sqrt(max(0.0, 1.0 - y * y))
        th = golden * i
        d = Vector((math.cos(th) * r, y, math.sin(th) * r))
        if abs(d.z) > sin_lat:
            # Polar seas are covered by the painted ice sheet: keep props out.
            continue
        depth = _seabed_depth(field_fn, d, threshold)
        if depth < dmin or depth > dmax:
            continue
        span = max(1e-6, 0.5 * (dmax - dmin))
        depth_pref = 1.0 - abs(depth - 0.5 * (dmin + dmax)) / span
        nse = hash_noise(d.x * 9.0, d.y * 9.0, d.z * 9.0, 5)
        score = (0.50 * nse
                 + 0.28 * clamp01(d.dot(pref))
                 + 0.22 * clamp01(depth_pref))
        scored.append((score, d, depth))
    scored.sort(key=lambda t: -t[0])

    sites = []
    acc_area = 0.0
    for score, d, depth in scored:
        if len(sites) >= n_max:
            break
        if fixed_n > 0 and len(sites) >= fixed_n:
            break
        if any(RADIUS * math.sqrt(max(0.0, 2.0 * (1.0 - d.dot(s["dir"])))) < sep_m
               for s in sites):
            continue
        if len(sites) >= n_min and acc_area >= target_m2:
            break
        core_r = rng.uniform(r0, r1)
        sites.append({
            "dir": d, "depth": depth, "score": score, "core_r": core_r,
            "halo_r": core_r * halo_scale,
            "lat": math.degrees(math.asin(max(-1.0, min(1.0, d.z)))),
            "lon": math.degrees(math.atan2(d.y, d.x)),
        })
        acc_area += math.pi * (core_r * halo_scale) ** 2

    # Uniform rescale so the summed footprint hits the budget.
    if sites and acc_area > 0.0 and target_m2 > 0.0:
        k = max(0.65, min(1.45, math.sqrt(target_m2 / acc_area)))
        for s in sites:
            s["core_r"] *= k
            s["halo_r"] = s["core_r"] * halo_scale
        acc_area *= k * k

    coverage = (acc_area / shallow_m2 * 100.0) if shallow_m2 > 0.0 else 0.0
    print("SHALLOW_AREA_M2", round(shallow_m2, 1),
          "REEF_TARGET_M2", round(target_m2, 1),
          "REEF_CLUSTERS", len(sites),
          "REEF_COVERAGE_PCT", round(coverage, 1), flush=True)
    return sites, shallow_m2, target_m2


def create_reef_clusters(mats, coll, bvh, field_fn, threshold, sites, params, seed=57):
    """Populate each Neyman-Scott site: core-dense, halo-sparse, non-uniform."""
    from mathutils import Quaternion
    rng = random.Random(seed)
    up = Vector((0, 0, 1))
    stats = {"coral": 0, "seaweed": 0, "rock": 0, "starfish": 0, "shell": 0}
    dmin = float(params["depth_min_m"])
    dmax = float(params["depth_max_m"])
    sep_m = float(params["prop_min_sep_m"])
    density = float(params["prop_density_per_m2"])
    for site in sites:
        core_r = site["core_r"]
        halo_r = site["halo_r"]
        want = int(round(density * math.pi * core_r * core_r * 1.5))
        placed = []
        got = 0
        tried = 0
        while got < want and tried < want * 16:
            tried += 1
            dist = halo_r * (rng.random() ** 0.72)
            bear = rng.uniform(0, 2.0 * math.pi)
            lat, lon = mountains_m0.offset_latlon(site["lat"], site["lon"], dist, bear, RADIUS)
            n = Vector(latlon_to_dir_hydro(lat, lon))
            depth = _seabed_depth(field_fn, n, threshold)
            if depth < dmin or depth > dmax:
                continue
            # Density kernel: thick in the coral core, thin scatter in the halo.
            w = math.exp(-((dist / max(0.1, core_r)) ** 1.6))
            if rng.random() > 0.22 + 0.78 * w:
                continue
            if any(RADIUS * math.sqrt(max(0.0, 2.0 * (1.0 - n.dot(od)))) < sep_m
                   for od in placed):
                continue
            placed.append(n)
            got += 1
            p = ground_point(bvh, n)
            r = rng.random()
            s = 1.0
            q = Quaternion(n, rng.uniform(0, 2.0 * math.pi)) @ up.rotation_difference(n)
            rs = max(1.0, float(REEF_SCALE))
            if r < 0.30:
                kind = "coral"
                v, f = _coral_geo(rng, min(1.35 * rs, depth * 0.62 * rs))
                s = rng.uniform(0.75, 1.30) * rs
                mat = mats["coral_a"] if rng.random() < 0.55 else mats["coral_b"]
            elif r < 0.58:
                kind = "seaweed"
                v, f = _seaweed_geo(rng, min(2.6 * rs, depth * 0.80 * rs))
                s = rng.uniform(0.9, 1.35) * rs
                mat = mats["seaweed"] if rng.random() < 0.6 else mats["seaweed_b"]
            elif r < 0.70:
                kind = "rock"
                v, f = None, None
                s = rng.uniform(0.18, 0.42) * rs
                mat = mats["searock"]
            elif r < 0.87:
                kind = "starfish"
                v, f = _starfish_geo(1.0)
                s = rng.uniform(0.22, 0.42) * rs
                mat = mats["starfish"]
            else:
                kind = "shell"
                v, f = None, None
                s = rng.uniform(0.26, 0.44) * rs
                mat = mats["shell"]
            if kind in ("rock", "shell"):
                bm = bmesh.new()
                try:
                    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
                except TypeError:
                    bmesh.ops.create_icosphere(bm, subdivisions=2, diameter=1.0)
                if kind == "shell":
                    # Scallop: flat dome with wavy radial ribs along the rim.
                    for vv in bm.verts:
                        ang = math.atan2(vv.co.y, vv.co.x)
                        rib = 1.0 + 0.10 * math.cos(9.0 * ang)
                        vv.co.x *= rib
                        vv.co.y *= rib
                        vv.co.z = abs(vv.co.z) * 0.30
                else:
                    for vv in bm.verts:
                        vv.co *= 1.0 + rng.uniform(-0.14, 0.10)
                me = bpy.data.meshes.new("Reef_%s_%d_Mesh" % (kind, sum(stats.values())))
                bm.to_mesh(me)
                bm.free()
                me.update()
                for pp in me.polygons:
                    pp.use_smooth = True
                ob = bpy.data.objects.new("Reef_%s_%d" % (kind, sum(stats.values())), me)
                ob.data.materials.append(mat)
                coll.objects.link(ob)
            else:
                ob = _mesh_object("Reef_%s_%d" % (kind, sum(stats.values())), v, f, mat, coll)
            ob.rotation_mode = "QUATERNION"
            ob.rotation_quaternion = q
            ob.scale = (s, s, s)
            ob.location = p
            stats[kind] += 1
    print("REEF_PROPS", stats, "clusters", len(sites), flush=True)
    return stats


def create_fish_schools(mats, coll, bvh, field_fn, threshold, sites, seed=71):
    from mathutils import Quaternion
    rng = random.Random(seed)
    total = 0
    si = 0
    for site in sites:
        for _ in range(rng.randint(1, 2)):
            dist = site["halo_r"] * rng.uniform(0.15, 0.85)
            bear = rng.uniform(0, 2.0 * math.pi)
            lat, lon = mountains_m0.offset_latlon(site["lat"], site["lon"], dist, bear, RADIUS)
            n = Vector(latlon_to_dir_hydro(lat, lon))
            depth = _seabed_depth(field_fn, n, threshold)
            if depth < 0.7:
                continue
            si += 1
            bed = ground_point(bvh, n)
            hover = min(1.9, depth * 0.55)
            center = bed + n * hover
            count = rng.randint(6, 9)
            base_yaw = rng.uniform(0, 2.0 * math.pi)
            mat = mats["fish_a"] if si % 2 == 0 else mats["fish_b"]
            for i in range(count):
                off = Vector((rng.gauss(0, 1.0), rng.gauss(0, 1.0), rng.gauss(0, 0.30)))
                L = rng.uniform(0.42, 0.62)
                v, f = _fish_geo(L)
                ob = _mesh_object("Reef_Fish_%d_%d" % (si, i), v, f, mat, coll)
                ob.rotation_mode = "QUATERNION"
                ob.rotation_quaternion = (Quaternion(n, base_yaw + math.radians(rng.uniform(-25, 25)))
                                          @ basis_quat(n))
                ob.location = center + off
                total += 1
    print("REEF_FISH", total, flush=True)
    return total


def create_reef_camera(site_lat, site_lon, name="Camera_C"):
    n = Vector(latlon_to_dir_hydro(site_lat, site_lon))
    east = Vector((0, 0, 1)).cross(n)
    if east.length < 1e-4:
        east = Vector((1, 0, 0))
    east.normalize()
    # REEF_SCALE 放大后需同步拉远，否则相机会埋进珊瑚
    rs = max(1.0, float(REEF_SCALE))
    cam_loc = n * (RADIUS + 11.0 * rs) + east * (10.0 * rs)
    tgt = n * (RADIUS - 1.2)
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = 45.0
    cam = bpy.data.objects.new(name, cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = cam_loc
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = (tgt - cam_loc).normalized().to_track_quat("-Z", "Y")
    print("REEF_CAMERA", name, round(site_lat, 2), round(site_lon, 2), flush=True)
    # keep a handle so the close-up can hide the orbit-scale foam band
    return cam


def create_reef_light(site_lat, site_lon, name="ReefKey"):
    """Soft disc light above the reef, only switched on for the close-up shot."""
    n = Vector(latlon_to_dir_hydro(site_lat, site_lon))
    d = bpy.data.lights.new(name, type="AREA")
    d.shape = "DISK"
    d.size = 7.0
    d.energy = 0.0
    d.color = (1.0, 0.96, 0.88)
    east = Vector((0, 0, 1)).cross(n)
    if east.length < 1e-4:
        east = Vector((1, 0, 0))
    east.normalize()
    # Put the light on the far side from the camera so its specular highlight
    # reflects away from the lens instead of white-washing the water.
    loc = n * (RADIUS + 18.0) - east * 12.0
    ob = bpy.data.objects.new(name, d)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = (n * RADIUS - loc).normalized().to_track_quat("-Z", "Y")
    return ob


def _retarget_mountain_cluster(mountains, cluster_id, lat, lon):
    """Move a peak's footprint / ore-zone records to its new location."""
    for fs in mountains.get("footprint_specs") or []:
        if fs.get("cluster_id") == cluster_id:
            fs["lat"] = lat
            fs["lon"] = lon
    for oz in mountains.get("ore_zones") or []:
        if oz.get("id") == cluster_id:
            oz["lat"] = round(lat, 4)
            oz["lon"] = round(lon, 4)


def enforce_mountain_separation(mountains, fixed_name, params, is_land_fn, lat_cap=85.0):
    """Landmark-first re-pack: push away peaks that sit inside the landmark's disk.

    The fixed landmark is placed after the procedural peaks, so a peak that was
    legal against the *requested* point can end up close to the *final* point.
    This walks every offender to the best vacant inland spot that satisfies the
    same exclusion radius used by the procedural packer (seed min_separation_m),
    then re-checks them pairwise.
    """
    p = dict(params or {})
    ore_s = float(p.get("ore_radius_scale", 1.4))
    peaks = mountains.get("peak_specs") or []
    fixed = next((sp for sp in peaks if sp.name == fixed_name), None)
    if fixed is None or len(peaks) < 2:
        return 0

    def excl_of(sp):
        return mountains_m0.exclusion_radius_m(sp.base_r_m, sp.base_r_m * ore_s, p)

    fixed_d = Vector(latlon_to_dir_hydro(fixed.lat, fixed.lon))
    moved = 0
    for _pass in range(4):
        conflict = None
        for sp in peaks:
            if sp is fixed:
                continue
            need = max(excl_of(sp), excl_of(fixed))
            sd = Vector(latlon_to_dir_hydro(sp.lat, sp.lon))
            if mountains_m0.angular_distance_m(fixed_d, sd, RADIUS) < need:
                conflict = sp
                break
        if conflict is None:
            break
        clear = max(30.0, mountains_m0.water_clearance_m(
            conflict.base_r_m, conflict.base_r_m * ore_s, p))
        need = excl_of(conflict)
        best = None
        for i in range(2400):
            y = 1.0 - (2.0 * i) / 2399.0
            r = math.sqrt(max(0.0, 1.0 - y * y))
            th = math.pi * (3.0 - math.sqrt(5.0)) * i
            d = Vector((r * math.cos(th), y, r * math.sin(th)))
            lat = math.degrees(math.asin(max(-1.0, min(1.0, d.z))))
            lon = math.degrees(math.atan2(d.y, d.x))
            if abs(lat) > lat_cap:
                continue
            ok, _why = mountains_m0.disk_all_land(lat, lon, clear, RADIUS, is_land_fn,
                                                  ring_samples=24)
            if not ok:
                continue
            d_fixed = mountains_m0.angular_distance_m(fixed_d, d, RADIUS)
            if d_fixed < need:
                continue
            others = [mountains_m0.angular_distance_m(
                d, Vector(latlon_to_dir_hydro(o.lat, o.lon)), RADIUS)
                for o in peaks if o is not conflict and o is not fixed]
            if others and min(others) < need:
                continue
            # Closest spot that still satisfies the exclusion rule: keeps the
            # rest of the range layout as close to the original as possible.
            score = -d_fixed + 0.15 * (min(others) if others else RADIUS)
            if best is None or score > best[0]:
                best = (score, lat, lon)
        if best is None:
            print("MOUNTAIN_PUSH_FAIL", conflict.name, "no vacant inland spot", flush=True)
            break
        old = (conflict.lat, conflict.lon)
        conflict.lat, conflict.lon = best[1], best[2]
        _retarget_mountain_cluster(mountains, conflict.cluster_id, best[1], best[2])
        moved += 1
        print("MOUNTAIN_PUSHED_AWAY", conflict.name,
              "from", round(old[0], 2), round(old[1], 2),
              "to", round(best[1], 2), round(best[2], 2),
              "sep_m", round(mountains_m0.angular_distance_m(
                  fixed_d, Vector(latlon_to_dir_hydro(best[1], best[2])), RADIUS), 1),
              flush=True)
    if moved:
        print("MOUNTAIN_GLOBAL_SEP_OK", "pushed", moved, flush=True)
    # stats were computed before the push; refresh the pairwise arcs
    _dirs = [Vector(latlon_to_dir_hydro(sp.lat, sp.lon)) for sp in peaks]
    _pairs = []
    for _i in range(len(_dirs)):
        for _j in range(_i + 1, len(_dirs)):
            _pairs.append(round(mountains_m0.angular_distance_m(_dirs[_i], _dirs[_j], RADIUS), 1))
    _st = mountains.setdefault("stats", {})
    _st["pairwise_arc_m"] = _pairs
    _st["min_pairwise_arc_m"] = min(_pairs) if _pairs else 0.0
    return moved


def create_pole_camera(name="Camera_Pole"):
    """Top-down look at the north cap: checks that the painted snowfield is flat."""
    n = Vector((0.0, 0.0, 1.0))
    cam_loc = n * (RADIUS + 80.0)
    tgt = n * (RADIUS - 1.0)
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = 20.0
    cam_data.clip_start = 1.0
    cam_data.clip_end = RADIUS * 80
    cam = bpy.data.objects.new(name, cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = cam_loc
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = (tgt - cam_loc).normalized().to_track_quat("-Z", "Y")
    return cam


def create_pole_light(name="PoleKey"):
    """Soft disc light above the north pole, only switched on for the pole shot."""
    n = Vector((0.0, 0.0, 1.0))
    d = bpy.data.lights.new(name, type="AREA")
    d.shape = "DISK"
    d.size = 30.0
    d.energy = 0.0
    d.color = (1.0, 0.98, 0.94)
    ob = bpy.data.objects.new(name, d)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = n * (RADIUS + 32.0)
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = (n * RADIUS - ob.location).normalized().to_track_quat("-Z", "Y")
    return ob


def main():
    progress(1, "init", "clear_scene")
    ensure_dirs()
    clear_scene()
    delete_forbidden_sand_objects()
    root = bpy.data.collections.new("M0_LittlePlanet")
    bpy.context.scene.collection.children.link(root)

    mats = {}
    mats["land_vc"] = make_mat_vertex_color("land_vc", "Col", roughness=0.96, specular=0.03)
    mats["rock_vc"] = make_mat_vertex_color("rock_vc", "Col", roughness=0.94, specular=0.05)
    # little-planet christmas clear-water: Alpha/WAlpha blend, not muddy transmission
    # Lake-readable opaque mid-blue (planet scale); not clear/transmissive
    mats["water"] = make_mat_water("water", PALETTE["water"], alpha=0.92, roughness=0.28,
                                   transmission=0.0, wave_scale=1.4, wave_strength=0.06,
                                   alpha_attr=None)
    mats["river"] = make_mat_water("river", PALETTE["water"], alpha=0.92, roughness=0.26,
                                   transmission=0.0, wave_scale=1.8, wave_strength=0.07)
    mats["foam"] = make_mat_plain("foam", (0.93, 0.97, 1.0, 1.0), roughness=0.88, specular=0.05)
    mats["tree_leaf"] = make_mat_plain("tree_leaf", PALETTE["tree_leaf"], roughness=0.96, specular=0.03)
    mats["tree_leaf_b"] = make_mat_plain("tree_leaf_b", PALETTE["tree_leaf_b"], roughness=0.96, specular=0.03)
    mats["tree_leaf_c"] = make_mat_plain("tree_leaf_c", PALETTE["tree_leaf_c"], roughness=0.96, specular=0.03)
    mats["broad_leaf"] = make_mat_plain("broad_leaf", PALETTE["broad_leaf"], roughness=0.95, specular=0.04)
    mats["broad_leaf_b"] = make_mat_plain("broad_leaf_b", PALETTE["broad_leaf_b"], roughness=0.95, specular=0.04)
    mats["broad_leaf_c"] = make_mat_plain("broad_leaf_c", PALETTE["broad_leaf_c"], roughness=0.95, specular=0.04)
    mats["tree_trunk"] = make_mat_plain("tree_trunk", PALETTE["tree_trunk"], roughness=0.97, specular=0.02)
    mats["cloud"] = make_mat_cloud("cloud", PALETTE["cloud"], alpha=0.64, roughness=0.99)
    mats["snow"] = make_mat_plain("snow", PALETTE["snow"], roughness=0.52, specular=0.30)
    # Faint self-emission keeps the summit reading as white snow even on the
    # shaded slope (otherwise it turns the same grey as the rock next to it).
    try:
        _sbsdf = mats["snow"].node_tree.nodes.get("Principled BSDF")
        if _sbsdf is not None:
            if "Emission Color" in _sbsdf.inputs:
                _sbsdf.inputs["Emission Color"].default_value = (0.86, 0.92, 1.0, 1.0)
                _sbsdf.inputs["Emission Strength"].default_value = 0.24
    except Exception as _snow_em_e:
        print("SNOW_EMISSION_WARN", _snow_em_e, flush=True)
    mats["ice_vc"] = make_mat_vertex_color("ice_vc", "Col", roughness=0.55, specular=0.08)
    # Frozen upper reach of the river: matte blue-white, no water waves.
    mats["ice_stream"] = make_mat_vertex_color("ice_stream", "Col", roughness=0.62, specular=0.10)
    mats["star"] = make_mat_plain("star", PALETTE["star"], roughness=1.0, specular=0.0)
    # ---- underwater reef props ----
    mats["coral_a"] = make_mat_plain("coral_a", (0.98, 0.42, 0.48, 1.0), roughness=0.68)
    mats["coral_b"] = make_mat_plain("coral_b", (1.00, 0.62, 0.30, 1.0), roughness=0.72)
    mats["seaweed"] = make_mat_plain("seaweed", (0.22, 0.62, 0.30, 1.0), roughness=0.88)
    mats["seaweed_b"] = make_mat_plain("seaweed_b", (0.36, 0.80, 0.36, 1.0), roughness=0.88)
    mats["shell"] = make_mat_plain("shell", (0.97, 0.92, 0.82, 1.0), roughness=0.45)
    mats["searock"] = make_mat_plain("searock", (0.24, 0.27, 0.24, 1.0), roughness=0.92)
    mats["starfish"] = make_mat_plain("starfish", (0.98, 0.45, 0.38, 1.0), roughness=0.70)
    mats["fish_a"] = make_mat_plain("fish_a", (1.00, 0.58, 0.20, 1.0), roughness=0.55)
    mats["fish_b"] = make_mat_plain("fish_b", (0.32, 0.72, 0.90, 1.0), roughness=0.55)
    # Faint self-emission keeps reef colours readable through the cyan water
    # (water tint otherwise desaturates everything into grey-green).
    for _m, _c, _s in ((mats["coral_a"], (0.95, 0.35, 0.42), 0.22),
                       (mats["coral_b"], (0.98, 0.55, 0.25), 0.20),
                       (mats["seaweed"], (0.20, 0.60, 0.28), 0.10),
                       (mats["seaweed_b"], (0.30, 0.75, 0.32), 0.10),
                       (mats["starfish"], (0.95, 0.40, 0.35), 0.12)):
        try:
            _b = _m.node_tree.nodes.get("Principled BSDF")
            if _b is not None:
                _b.inputs["Emission Color"].default_value = (_c[0], _c[1], _c[2], 1.0)
                _b.inputs["Emission Strength"].default_value = _s
        except Exception as _ee:
            print("PROP_EMISSION_WARN", _ee, flush=True)

    progress(5, "land", "create_land")
    land = create_land(mats, root)

    if CAM_A_SPEC:
        _ca, _co = [float(x) for x in CAM_A_SPEC.split(",")]
        cam_a_dir = Vector(latlon_to_dir_hydro(_ca, _co)).normalized()
    else:
        cam_a_dir = Vector((0.66, -0.52, 0.50)).normalized()
    if CAM_B_SPEC:
        _cb, _cbo = [float(x) for x in CAM_B_SPEC.split(",")]
        cam_b_dir = Vector(latlon_to_dir_hydro(_cb, _cbo)).normalized()
    else:
        cam_b_dir = Vector((-0.70, 0.45, 0.48)).normalized()
    la, lo = dir_to_latlon(cam_a_dir)
    lb, lob = dir_to_latlon(cam_b_dir)
    print("FACE_A", la, lo, "FACE_B", lb, lob)
    print("RADIUS", RADIUS)

    # ---- Large color-block regions (lat, lon, half_angle_deg, key, hardness) ----
    # Soft edges but LARGE blocks. Align so Camera_A sees light/dark/sand.
    region_specs = [
        # Front (Camera A): light meadow large
        (la + 5, lo - 5, 55.0, "grass_light", 0.45),
        # Dark forest block left/upper
        (la + 22, lo + 18, 38.0, "grass_dark", 0.55),
        (la - 8, lo + 28, 32.0, "grass_dark", 0.50),
        # Big sand/arid plains lower-right (like reference)
        (la - 18, lo + 8, 42.0, "sand", 0.50),
        (la - 5, lo - 35, 36.0, "sand", 0.48),
        # Extra light meadow strip
        (la + 30, lo - 25, 30.0, "grass_light", 0.50),
        # Back (Camera B): more dark + sand + light
        (lb + 10, lob + 5, 45.0, "grass_light", 0.45),
        (lb - 15, lob + 25, 40.0, "grass_dark", 0.52),
        (lb + 20, lob - 20, 38.0, "sand", 0.50),
        (lb - 25, lob - 10, 35.0, "grass_dark", 0.50),
        # Side / poles fill
        (5, 100, 40.0, "sand", 0.48),
        (-20, -80, 42.0, "grass_dark", 0.50),
        (40, -120, 35.0, "grass_light", 0.45),
        (-35, 140, 38.0, "sand", 0.50),
    ]

    # ---- Procedural hydrology (field/mask), seedable — Round H ----
    HYDRO_SEED = getattr(hydrology_m0, "DEFAULT_SEED", 20261103)
    progress(8, "hydro", "build_hydrology")
    print("HYDRO_BUILD_START", HYDRO_SEED, flush=True)
    # 城建向：少碎湖。只留 1 洋 + 1 大湖；pond=0；抬高 min 面积，碎水面由 hydrology 填回陆地
    hydro_params = {"sample_count": 8000, "rim_segments": 112, "noise_octaves": 5,
                    "water_fraction_target": 0.30, "domain_warp": 0.78, "shore_wiggle": 0.18,
                    "major_lake_count": 1, "pond_count": 0, "lake_depth_field": 0.98,
                    "lake_radius_m_range": (220.0 * GEO, 380.0 * GEO),
                    "pond_radius_m_range": (70.0 * GEO, 120.0 * GEO),
                    "lake_elongation": 2.20, "min_lake_area_frac": 0.0080,
                    "continent_strength": 0.66, "archipelago_south": 0.36,
                    "min_ocean_area_frac": 0.12}
    # 档案里的 hydrology 段可以直接覆盖（含 exclude_lake_points 填湖）
    try:
        _sp = os.path.join(RES_MAP_DIR, "seed.json")
        if os.path.isfile(_sp):
            with open(_sp, "r", encoding="utf-8") as _hf:
                _hseed = json.load(_hf)
            _h = _hseed.get("hydrology") or {}
            for _k in ("water_fraction_target", "domain_warp", "noise_octaves", "shore_wiggle",
                       "major_lake_count", "pond_count", "lake_depth_field", "lake_elongation",
                       "min_lake_area_frac", "continent_strength", "archipelago_south",
                       "min_ocean_area_frac", "exclude_lake_points"):
                if _k in _h:
                    hydro_params[_k] = _h[_k]
            if "lake_radius_m_range" in _h:
                hydro_params["lake_radius_m_range"] = tuple(_h["lake_radius_m_range"])
            if "pond_radius_m_range" in _h:
                hydro_params["pond_radius_m_range"] = tuple(_h["pond_radius_m_range"])
    except Exception as _he:
        print("HYDRO_SEED_WARN", _he, flush=True)
    # 城建 demo：不要碎湖遍地，但陆面保留约 3 块分散小湖（宜居/景观）
    hydro_params["major_lake_count"] = 0
    hydro_params["pond_count"] = 3
    hydro_params["min_lake_area_frac"] = 0.0012
    hydro_params["pond_radius_m_range"] = (85.0, 150.0)  # 绝对米制小湖，不随 GEO 再砍半
    hydro_params["lake_radius_m_range"] = (180.0 * GEO, 280.0 * GEO)
    hydro_params["water_fraction_target"] = 0.30
    print("HYDRO_CITY_FORCE", {k: hydro_params.get(k) for k in (
        "major_lake_count", "pond_count", "min_lake_area_frac",
        "pond_radius_m_range", "lake_radius_m_range", "water_fraction_target")}, flush=True)
    hydro = hydrology_m0.build_hydrology(HYDRO_SEED, RADIUS, hydro_params)
    # H4: park primary ocean on Camera A front so wrapping gulfs read in preview_a
    if OCEAN_TARGET:
        target_lat, target_lon = [float(x) for x in OCEAN_TARGET.split(",")]
    else:
        target_lat, target_lon = la - 4.0, lo + 4.0
    hydro = hydrology_m0.apply_orientation(hydro, target_lat, target_lon)
    print("HYDRO_ORIENT", hydro.get("orientation"), flush=True)
    print("HYDRO_BUILD_DONE", hydro["stats"], flush=True)
    progress(15, "hydro", "done")
    field_fn = FieldCache(hydro["field_dir"], quant=420)
    threshold = hydro["threshold"]
    basins = hydro["basins"]
    print("HYDRO_STATS", hydro["stats"])
    for b in basins:
        print("BASIN", b.kind, b.name, "lat", round(b.lat, 1), "lon", round(b.lon, 1),
              "area", round(b.area_frac, 4), "max_r", round(b.max_radius_m, 1))

    # ---- Procedural mountains (seedable) — Round I1f (I1e spacing + ridge_block containment) ----
    MNT_SEED = getattr(mountains_m0, "DEFAULT_SEED", HYDRO_SEED)
    mnt_params = None
    try:
        seed_path = os.path.join(RES_MAP_DIR, "seed.json")
        if os.path.isfile(seed_path):
            with open(seed_path, "r", encoding="utf-8") as _sf:
                _seed_obj = json.load(_sf)
            if isinstance(_seed_obj.get("mountains"), dict):
                mnt_params = dict(_seed_obj["mountains"])
                MNT_SEED = int(mnt_params.get("seed", MNT_SEED))
                for _k in ("notes", "notes_i1b", "notes_i1", "notes_i1c", "notes_i1d", "notes_i1e", "notes_i1f", "ore_outcrop_notes"):
                    mnt_params.pop(_k, None)
    except Exception as _e:
        print("MNT_SEED_JSON_WARN", _e, flush=True)
        mnt_params = None

    # Land-mesh land dirs: same field contract as Water mesh (field_fn >= threshold)
    land_dirs = []
    try:
        _step = max(1, len(land.data.vertices) // 2500)
        for _vi, _v in enumerate(land.data.vertices):
            if (_vi % _step) != 0:
                continue
            _p = Vector(_v.co).normalized()
            _pt = (_p.x, _p.y, _p.z)
            if field_fn(_pt) >= threshold:
                land_dirs.append(_pt)
        print("MNT_LAND_DIR_CANDIDATES", len(land_dirs), "from_land_verts", flush=True)
    except Exception as _e:
        print("MNT_LAND_DIRS_WARN", _e, flush=True)
        land_dirs = []

    _fix_req = None
    _fix_avoid_pts = None
    if FIXED_MNT:
        _fix_req = tuple(float(x) for x in FIXED_MNT.split(","))
        _fix_avoid_pts = [(_fix_req[0], _fix_req[1], 3.2 * _fix_req[2] + 26.0 + 55.0)]

    # 半径缩小时（如 1km）必须缩放山体间距：基准 R=2000 / sep=2400，否则两座山放不下会 RuntimeError
    if mnt_params is None:
        mnt_params = {}
    else:
        mnt_params = dict(mnt_params)
    mnt_params["min_separation_m"] = max(350.0, float(mnt_params.get("min_separation_m", 2400.0)) * GEO)
    # 山体绝对尺寸此前未乘 GEO：R=1000 时仍是 90–140m 基座，相对球体偏大一倍 → 再乘 GEO（约缩小 50%）
    br = mnt_params.get("base_radius_m_range", (90.0, 140.0))
    hr = mnt_params.get("height_m_range", (75.0, 120.0))
    mnt_params["base_radius_m_range"] = (float(br[0]) * GEO, float(br[1]) * GEO)
    mnt_params["height_m_range"] = (float(hr[0]) * GEO, float(hr[1]) * GEO)
    if RADIUS <= 1200.0:
        mnt_params["cluster_count"] = 1
        mnt_params["cluster_count_min"] = 1
        mnt_params["cluster_count_soft_cap"] = 1
    print("MNT_PARAMS_SCALED", {k: mnt_params.get(k) for k in (
        "min_separation_m", "base_radius_m_range", "height_m_range",
        "cluster_count", "cluster_count_min", "cluster_count_soft_cap")}, "GEO", GEO, flush=True)

    mountains = mountains_m0.build_mountains(
        MNT_SEED,
        RADIUS,
        params=mnt_params,
        field_fn=field_fn,
        threshold=threshold,
        land_dirs=land_dirs,
        require_all_land=True,
        prefer_latlons=None,  # do NOT bias toward Camera-A ocean front
        avoid_points=_fix_avoid_pts,
    )
    if FIXED_MNT:
        _fl, _fn, _fb, _fh = _fix_req
        _mnt_p = mnt_params or {}
        _ore_s = float(_mnt_p.get("ore_radius_scale", 1.4))
        _ore_r = _fb * _ore_s
        # Use the SAME exclusion contract as the procedural peaks (seed's
        # min_separation_m) instead of the old relaxed 3.2*r + 26 cap that let a
        # neighbouring peak sit only ~50 m away.
        _need_clear = max(40.0, mountains_m0.water_clearance_m(_fb, _ore_r, _mnt_p))
        _need_sep = max(40.0, mountains_m0.exclusion_radius_m(_fb, _ore_r, _mnt_p))
        # Snow is painted onto the ground now, so the landmark may sit on the
        # snowfield; only the true polar core stays off limits.
        _lat_cap = 66.0 if ICE_CAP_DEG > 0 else 85.0
        _is_land_fn = lambda _d: field_fn((float(_d[0]), float(_d[1]), float(_d[2]))) >= threshold

        def _fixed_ok(clat, clon):
            if abs(clat) > _lat_cap:
                return False, "ice"
            ok, why = mountains_m0.disk_all_land(
                clat, clon, _need_clear, RADIUS, _is_land_fn, ring_samples=36
            )
            if not ok:
                return False, why
            cd = latlon_to_dir_hydro(clat, clon)
            for sp in mountains["peak_specs"]:
                sd = latlon_to_dir_hydro(sp.lat, sp.lon)
                _sp_sep = max(_need_sep, mountains_m0.exclusion_radius_m(
                    sp.base_r_m, sp.base_r_m * _ore_s, _mnt_p))
                if mountains_m0.angular_distance_m(cd, sd, RADIUS) < _sp_sep:
                    return False, "sep"
            return True, ""

        _fl_ok, _fn_ok = _fl, _fn
        _found = _fixed_ok(_fl, _fn)[0]
        _searched = 0.0
        for _rad in (0.0, 6.0, 10.0, 15.0, 21.0, 28.0, 36.0, 45.0, 56.0, 68.0,
                     82.0, 100.0, 120.0, 140.0):
            if _found:
                break
            _searched = _rad
            _n_bear = 1 if _rad <= 0.0 else 36
            for _bi in range(_n_bear):
                _bear = 2.0 * math.pi * _bi / float(_n_bear)
                _clat, _clon = mountains_m0.offset_latlon(_fl, _fn, _rad, _bear, RADIUS)
                if _fixed_ok(_clat, _clon)[0]:
                    _fl_ok, _fn_ok = _clat, _clon
                    _found = True
                    break
        if _found and (abs(_fl_ok - _fl) > 1e-6 or abs(_fn_ok - _fn) > 1e-6):
            print("FIXED_MOUNTAIN_MOVED", "from", round(_fl, 2), round(_fn, 2),
                  "to", round(_fl_ok, 2), round(_fn_ok, 2),
                  "search_m", round(_searched, 1), flush=True)
        elif not _found:
            print("FIXED_MOUNTAIN_KEEP requested point (no spot 130 m clear within 140 m);"
                  " neighbours will be pushed away instead", flush=True)
        _fl, _fn = _fl_ok, _fn_ok
        _cid = "ore_fx"
        mountains["peak_specs"].append(mountains_m0.PeakSpec(
            name="SnowPeak_Fixed", lat=_fl, lon=_fn, base_r_m=_fb, height_m=_fh,
            with_shoulder=True, shoulder_az_deg=40.0, seed_local=13579,
            cluster_id=_cid, shape_type="massif",
        ))
        mountains["footprint_specs"].append({
            "lat": _fl, "lon": _fn, "base_r_m": _fb, "soil_ring_scale": 1.35,
            "wiggle_amp": 0.12, "wiggle_freq": 3.0, "wiggle_phase": 0.0,
            "cluster_id": _cid, "shape_type": "massif",
        })
        mountains["ore_zones"].append({
            "id": _cid, "lat": round(_fl, 4), "lon": round(_fn, 4),
            "radius_m": round(_fb * 1.4, 2), "base_r_m": round(_fb, 2),
            "height_m": round(_fh, 2), "peak_count": 1, "tier": "common",
            "seed_local": 13579, "shape_type": "massif",
        })
        print("FIXED_MOUNTAIN", _fl, _fn, "base", _fb, "h", _fh, flush=True)
        # The landmark was placed AFTER the procedural pack, so any peak that is
        # now too close to its final position has to be walked away too.
        enforce_mountain_separation(mountains, "SnowPeak_Fixed", _mnt_p, _is_land_fn, _lat_cap)
    print("MOUNTAINS_STATS", mountains["stats"], flush=True)
    progress(22, "mountains", "placed")
    print("MOUNTAIN_SHAPE_COUNTS", mountains["stats"].get("shape_counts"), flush=True)
    print("MOUNTAIN_PAIRWISE_ARC_M", mountains["stats"].get("pairwise_arc_m"), "MIN", mountains["stats"].get("min_pairwise_arc_m"), flush=True)
    for oz in mountains["ore_zones"]:
        print(
            "ORE_ZONE", oz["id"], "lat", oz["lat"], "lon", oz["lon"],
            "r", oz["radius_m"], "base", oz["base_r_m"], "h", oz["height_m"],
            "peaks", oz["peak_count"], "shape", oz.get("shape_type"),
            flush=True,
        )
    # Hard print LAND/WATER verification using same field_fn (recomputed because
    # peaks pushed away by the landmark re-pack must be re-verified).
    _ver = mountains_m0.verify_ore_zones_land(mountains["ore_zones"], field_fn, threshold)
    _water_n = 0
    for _row in _ver:
        print(
            "ORE_VERIFY", _row.get("id"), _row.get("tag"),
            "lat", _row.get("lat"), "lon", _row.get("lon"),
            "field", _row.get("field"), "thr", round(float(threshold), 5),
            "shape", _row.get("shape_type"),
            flush=True,
        )
        if _row.get("tag") != "LAND":
            _water_n += 1
    if _water_n:
        raise RuntimeError("I1c abort: %d mountain ore centers still in WATER" % _water_n)
    print("ORE_VERIFY_ALL_LAND", len(_ver), flush=True)
    ore_json = os.path.join(RES_MAP_DIR, "ore_zones.json")
    mountains_m0.write_ore_zones_json(ore_json, mountains)
    print("ORE_ZONES_JSON", ore_json, flush=True)

    densify_land_near_shore_field(land, field_fn, threshold, band=0.05, passes=2, cuts=1)
    paint_land_color_blocks(land, region_specs, "Col")
    # poles-i1: small N/S tundra + ice
    _pole_params = dict(getattr(poles_m0, "DEFAULT_PARAMS", {}))
    try:
        _sp = os.path.join(RES_MAP_DIR, "seed.json")
        if os.path.isfile(_sp):
            with open(_sp, "r", encoding="utf-8") as _pf:
                _po = json.load(_pf)
            if isinstance(_po.get("poles"), dict):
                _pole_params.update({k: v for k, v in _po["poles"].items() if k not in ("notes",)})
    except Exception as _pe:
        print("POLES_SEED_WARN", _pe, flush=True)
    paint_polar_caps(land, _pole_params, "Col")
    flatten_polar_land(land, _pole_params)
    carve_basins_from_field(land, field_fn, threshold, basin_depth_m=4.2, shore_band=0.05)
    paint_mountain_footprint_on_land(land, mountains["footprint_specs"])
    paint_seabed_from_field(land, field_fn, threshold, band=0.28)
    paint_shore_from_field(land, field_fn, threshold, shore_band=0.038)
    _water_obj = make_water_from_land_mask("WaterMask", land, mats, root, field_fn, threshold, inset_m=-0.02)
    paint_water_depth_color(_water_obj, field_fn, threshold, band=0.26)
    _lake_basins = [b for b in hydro.get("basins", [])
                    if str(getattr(b, "kind", "")) in ("lake", "pond")
                    or str(getattr(b, "name", "")).startswith(("Lake", "Pond"))]
    _extra_skip = []
    _south_lake = os.environ.get("LP_SOUTH_LAKE", "-72,20,20")
    if _south_lake:
        _sp = [float(x) for x in _south_lake.split(",")]
        _extra_skip.append((_sp[0], _sp[1], _sp[2] if len(_sp) > 2 else 20.0))
        print("POLAR_SOUTH_LAKE", _sp, flush=True)
    paint_polar_sea_ice(_water_obj, _pole_params, skip_basins=_lake_basins, extra_skip=_extra_skip)
    create_shore_foam("ShoreFoam", _water_obj, mats, root, width_m=0.95, lift_m=0.06,
                      field_fn=field_fn, threshold=threshold)

    # ---- clear-water reef: clustered seabed life + close-up camera (acceptance shot) ----
    progress(28, "reef", "sites")
    cam_c = None
    _reef_bvh = make_land_bvh(land)
    _reef_params = _load_reef_params()
    _sites, _shallow_m2, _target_m2 = choose_reef_sites(
        field_fn, threshold, _reef_params, Vector(cam_a_dir))
    if _sites:
        create_reef_clusters(mats, root, _reef_bvh, field_fn, threshold, _sites, _reef_params)
        create_fish_schools(mats, root, _reef_bvh, field_fn, threshold, _sites)
        _cam_site = max(_sites, key=lambda s: s["score"])
        cam_c = create_reef_camera(_cam_site["lat"], _cam_site["lon"])
        create_reef_light(_cam_site["lat"], _cam_site["lon"])
    else:
        print("REEF_SITE_MISSING", flush=True)

    if RIVER_SPEC:
        _river_pts = []
        if RIVER_SPEC == "auto":
            import river_gen_m0
            # 源头：固定山 / 第一座程序山 / 环境变量；河口：洋盆中心（宜居城沿河）
            if FIXED_MNT:
                _slat, _slon = _fl, _fn
            elif mountains.get("peak_specs"):
                _ps0 = mountains["peak_specs"][0]
                _slat, _slon = float(_ps0.lat), float(_ps0.lon)
            else:
                _ss = os.environ.get("LP_RIVER_START", "12,28")
                _slat, _slon = [float(x) for x in _ss.split(",")]
            _oceans = [b for b in (hydro.get("basins") or [])
                       if (getattr(b, "kind", None) or (b.get("kind") if isinstance(b, dict) else None)) == "ocean"]
            if RIVER_END:
                _elat, _elon = [float(x) for x in RIVER_END.split(",")]
            elif _oceans:
                _ob = _oceans[0]
                _elat = float(getattr(_ob, "lat", None) if not isinstance(_ob, dict) else _ob["lat"])
                _elon = float(getattr(_ob, "lon", None) if not isinstance(_ob, dict) else _ob["lon"])
            else:
                _elat, _elon = 16.0, -21.0
            _river_pts = river_gen_m0.generate_meander(
                _slat, _slon, _elat, _elon, RADIUS, seed=HYDRO_SEED, step_m=1.5)
            _rlen = river_gen_m0.river_length_m(_river_pts, RADIUS)
            # 城建小溪：宽约 10–20 m（可用 LP_RIVER_WIDTH_START/END 覆盖）
            _w0 = float(os.environ.get("LP_RIVER_WIDTH_START", "10.0"))
            _w1 = float(os.environ.get("LP_RIVER_WIDTH_END", "18.0"))
            _depth = float(os.environ.get("LP_RIVER_DEPTH", "3.2"))
            _drop = float(os.environ.get("LP_RIVER_BANK_DROP", "0.55"))
            print("RIVER_AUTO", "start", round(_slat, 2), round(_slon, 2),
                  "end", round(_elat, 2), round(_elon, 2),
                  "len_m", round(_rlen, 1), "width", _w0, "->", _w1, flush=True)
            _bvh_pre = make_land_bvh(land)
            _shoulder = 1.0 / math.sqrt(max(1e-3, 1.0 - _drop / max(1e-3, _depth)))
            _shoulder = min(_shoulder, 1.08)
            carve_river_channel(land, _river_pts, _w0, _w1, depth_m=_depth,
                                shoulder_scale=_shoulder)
            create_river("River_1", _river_pts, mats, root, _bvh_pre,
                         width_start=_w0, width_end=_w1, lift=-_drop,
                         mat_key="river", vcol=(0.10, 0.50, 0.60))
            print("RIVER_CITY", "depth_m", _depth, "bank_drop_m", _drop,
                  "shoulder_scale", round(_shoulder, 2), flush=True)
        else:
            for _seg in RIVER_SPEC.split(";"):
                _a, _b = [float(x) for x in _seg.split(",")]
                _river_pts.append((_a, _b))
            create_river("River_1", _river_pts, mats, root, make_land_bvh(land),
                         width_start=10.0, width_end=18.0)
        print("RIVER_SPAWNED", len(_river_pts), flush=True)
    if ICE_CAP_DEG > 0:
        # The continuous cap is painted onto Land/Water (no separate shell mesh,
        # which is what produced the old star-shaped pole artifact).  Only the
        # broken-up transition band still needs real floe geometry.
        _ice_bvh = make_land_bvh(land)
        _ice_edge_deg = ICE_CAP_DEG + 16.0
        create_polar_ice_floes("IceFloe_N", True, ICE_CAP_DEG, _ice_edge_deg, mats, root,
                               _ice_bvh, field_fn, threshold, seed=HYDRO_SEED + 31)
        create_polar_ice_floes("IceFloe_S", False, ICE_CAP_DEG, _ice_edge_deg, mats, root,
                               _ice_bvh, field_fn, threshold, seed=HYDRO_SEED + 43)
        print("ICE_FLOE_BANDS", ICE_CAP_DEG, "to", _ice_edge_deg, flush=True)
    print("FIELD_CACHE hits", getattr(field_fn, "hits", "?"), "miss", getattr(field_fn, "miss", "?"), "size", len(getattr(field_fn, "cache", {})), flush=True)


    # NOTE: do NOT re-run delete_forbidden_sand_objects() here: its ban list
    # contains "shore", which would delete the just-created ShoreFoam band.
    assert_no_sand_meshes()

    for ps in mountains["peak_specs"]:
        create_snow_mountain(
            ps.name, ps.lat, ps.lon, ps.base_r_m, ps.height_m, mats, root,
            with_shoulder=ps.with_shoulder,
            shoulder_az_deg=ps.shoulder_az_deg,
            seed_local=ps.seed_local,
            shape_type=getattr(ps, "shape_type", "twin_shoulder"),
            ridge_az_deg=getattr(ps, "ridge_az_deg", 0.0),
            ridge_length_m=float(getattr(ps, "ridge_length_m", 0.0) or 0.0),
            ridge_peak_count=int(getattr(ps, "ridge_peak_count", 0) or 0),
        )
    print("MOUNTAINS_SPAWNED", len(mountains["peak_specs"]), flush=True)
    progress(35, "mountains", "spawned")
    print("MOUNTAIN_SHAPE_COUNTS", mountains["stats"].get("shape_counts"), flush=True)
    print(
        "MOUNTAIN_REJECTS",
        "in_water", mountains["stats"].get("rejected_in_water"),
        "coast", mountains["stats"].get("rejected_for_coast"),
        "land_disk", mountains["stats"].get("rejected_land_disk"),
        "sep", mountains["stats"].get("rejected_for_sep"),
        flush=True,
    )

    # ---- I2 forests: L4 distribution + tree asset instances ----
    tree_json_path = os.path.join(RES_MAP_DIR, "trees.json")
    forests = None
    fertility_blocks = []
    yellow_blocks = []
    if ENABLE_FORESTS:
        forest_params = dict(getattr(forests_m0, "DEFAULT_PARAMS", {}))
        forest_seed = getattr(forests_m0, "DEFAULT_SEED", HYDRO_SEED)
        try:
            with open(os.path.join(RES_MAP_DIR, "seed.json"), "r", encoding="utf-8") as _sf:
                _seed_doc = json.load(_sf)
            if "forests" in _seed_doc:
                forest_params.update(_seed_doc["forests"])
                forest_seed = int(_seed_doc["forests"].get("seed", forest_seed))
        except Exception as _fe:
            print("FOREST_SEED_JSON_WARN", _fe, flush=True)

        progress(38, "forests", "pack")
        # 城建尺度：树高约 4–8 m（覆盖 seed 里偏高的 12–22）
        forest_params["pine_height_m"] = (5.0, 8.0)
        forest_params["broadleaf_height_m"] = (4.0, 7.0)
        print("FOREST_BUILD_START", forest_seed, forest_params.get("rule_version"),
              "pine_h", forest_params["pine_height_m"], "TREE_SCALE", TREE_SCALE, flush=True)
        # Soil blocks + moisture + ore → resource field R (I2d)
        fertility_blocks = []
        yellow_blocks = []
        for _rs in region_specs:
            _lat, _lon, _half, _key, _hard = _rs
            fertility_blocks.append({
                "lat": float(_lat), "lon": float(_lon),
                "half_angle_deg": float(_half),
                "key": str(_key), "hardness": float(_hard),
            })
            if _key == "sand":
                yellow_blocks.append({
                    "lat": float(_lat), "lon": float(_lon),
                    "half_angle_deg": float(_half) * 0.85,
                    "key": "sand", "hardness": float(_hard),
                })
        forest_params["fertility_blocks"] = fertility_blocks
        forest_params["yellow_blocks"] = yellow_blocks
        # Inland moisture cues (lakes/ponds) — not ocean — for patch elongation / density
        moisture_points = []
        for _b in (hydro.get("basins") or []):
            _kind = getattr(_b, "kind", None) or (_b.get("kind") if isinstance(_b, dict) else None)
            if _kind in ("lake", "pond"):
                if isinstance(_b, dict):
                    moisture_points.append({"lat": float(_b["lat"]), "lon": float(_b["lon"]), "kind": _kind})
                else:
                    moisture_points.append({"lat": float(_b.lat), "lon": float(_b.lon), "kind": _kind})
        forest_params["moisture_points"] = moisture_points
        print("FOREST_FERTILITY_BLOCKS", len(fertility_blocks), "YELLOW", len(yellow_blocks), "MOISTURE", len(moisture_points), flush=True)

        forests = forests_m0.build_forests(
            seed=forest_seed,
            radius_m=RADIUS,
            field_fn=field_fn,
            threshold=threshold,
            is_water_latlon=hydro["is_water_latlon"],
            ore_zones=mountains.get("ore_zones") or [],
            footprint_specs=mountains.get("footprint_specs") or [],
            params=forest_params,
        )
        forests_m0.write_trees_json(tree_json_path, forests)
        # I2d: coarse resource field samples for gameplay / debug
        try:
            import resources_m0
            _samples = []
            _cores_r = []
            for _z in (mountains.get("ore_zones") or []) + (mountains.get("footprint_specs") or []):
                _lat = float(_z.get("lat", 0.0)); _lon = float(_z.get("lon", 0.0))
                _br = float(_z.get("base_r_m") or _z.get("radius_m") or 100.0)
                from forests_m0 import latlon_to_dir
                _cores_r.append({"lat": _lat, "lon": _lon, "dir": latlon_to_dir(_lat, _lon), "base_r_m": _br})
            # reuse forest centers + fibonacci subset already evaluated
            for _c in (forests.get("centers") or []):
                _samples.append({
                    "lat": _c.get("lat"), "lon": _c.get("lon"),
                    "R": _c.get("R"), "fert": _c.get("fert"), "kind": "forest_center",
                })
            # extra land probes
            for _i, _d in enumerate(list(__import__("forests_m0").fibonacci_dirs(180))):
                _la, _lo = __import__("forests_m0").dir_to_latlon(_d)
                if hydro["is_water_latlon"](_la, _lo, margin_m=0.0):
                    continue
                _R, _info = forests_m0.resource_richness_at(_d, _la, _lo, RADIUS, forest_params, _cores_r)
                if _i % 3 == 0:
                    _samples.append({
                        "lat": round(_la, 3), "lon": round(_lo, 3),
                        "R": round(_R, 3), "soil": round(_info.get("soil", 1.0), 3),
                        "water_term": round(_info.get("water_term", 1.0), 3),
                        "ore_term": round(_info.get("ore_term", 1.0), 3),
                        "kind": "probe",
                    })
            _rpath = os.path.join(RES_MAP_DIR, "resources_field.json")
            resources_m0.write_resources_field_json(_rpath, _samples, meta={"radius_m": RADIUS, "n": len(_samples)})
            print("RESOURCES_FIELD_JSON", _rpath, "n", len(_samples), flush=True)
        except Exception as _re:
            print("RESOURCES_FIELD_WARN", _re, flush=True)

        print("FOREST_STATS", json.dumps(forests.get("stats", {}), ensure_ascii=False), flush=True)

        tmpl_coll = bpy.data.collections.new("TreeTemplates")
        root.children.link(tmpl_coll)
        templates = load_tree_templates(tmpl_coll)

        pine_i = 0
        broad_i = 0
        placed_water = 0
        tree_bvh = make_land_bvh(land)  # trees must sit ON the displaced Land, not on the R=2000 sphere
        _tree_list = forests.get("trees", [])
        _tree_n = max(1, len(_tree_list))
        progress(42, "forests", "instance 0/%d" % _tree_n)
        for _ti, t in enumerate(_tree_list):
            if _ti > 0 and _ti % 500 == 0:
                # 树林实例化通常占墙钟大半：42%→68%
                progress(42 + int(26.0 * _ti / _tree_n), "forests",
                         "instance %d/%d" % (_ti, _tree_n))
            la = float(t["lat"])
            lo = float(t["lon"])
            if point_in_water_mask(la, lo, hydro, margin_m=float(forest_params.get("inland_water_margin_m", 28.0))):
                placed_water += 1
                continue
            if point_in_water_mask(la, lo, hydro, margin_m=float(forest_params.get("coast_clear_m", 110.0))):
                placed_water += 1
                continue
            pid = t.get("prefab_id") or ("pine_a" if t.get("species") == "pine" else "broadleaf_a")
            name = t.get("id") or f"Tree_{pine_i + broad_i}"
            height = float(t.get("height_m", 14.0)) * TREE_SCALE
            yaw = float(t.get("yaw_deg", 0.0))
            if pid in templates:
                instance_tree_from_template(templates[pid], name, la, lo, height, yaw, root, bvh=tree_bvh)
            else:
                if t.get("species") == "broadleaf":
                    leaf_cycle = ["broad_leaf", "broad_leaf_b", "broad_leaf_c"]
                    create_broadleaf(name, la, lo, height, mats, root, leaf_cycle[broad_i % 3], bvh=tree_bvh)
                else:
                    leaf_cycle = ["tree_leaf", "tree_leaf_b", "tree_leaf_c"]
                    create_pine(name, la, lo, height, mats, root, leaf_cycle[pine_i % 3], bvh=tree_bvh)
            if t.get("species") == "broadleaf":
                broad_i += 1
            else:
                pine_i += 1
        progress(68, "forests", "done pines=%d broads=%d" % (pine_i, broad_i))
        print("PINES_PLACED", pine_i, flush=True)
        print("BROADS_PLACED", broad_i, flush=True)
        print("TREES_SKIPPED_WATER", placed_water, flush=True)
        print("TREE_TEMPLATES", list(templates.keys()), flush=True)
    else:
        print("FORESTS_DISABLED", flush=True)
        print("PINES_PLACED", 0, flush=True)
        print("BROADS_PLACED", 0, flush=True)




    # ---- L4b grass-i1: plains cover (clusters), sparse in forest, none barren/coast ----
    grass_json_path = os.path.join(RES_MAP_DIR, "grass.json")
    grass_payload = None
    grass_i2_state = None
    forests_local = None
    try:
        forests_local = forests
    except NameError:
        forests_local = None
    if ENABLE_GRASS:
        grass_params = dict(getattr(grass_m0, "DEFAULT_PARAMS", {}))
        grass_seed = getattr(grass_m0, "DEFAULT_SEED", HYDRO_SEED)
        try:
            with open(os.path.join(RES_MAP_DIR, "seed.json"), "r", encoding="utf-8") as _sf:
                _seed_doc = json.load(_sf)
            if isinstance(_seed_doc.get("grass"), dict):
                grass_params.update({k: v for k, v in _seed_doc["grass"].items() if k not in ("notes",)})
                grass_seed = int(_seed_doc["grass"].get("seed", grass_seed))
        except Exception as _ge:
            print("GRASS_SEED_JSON_WARN", _ge, flush=True)

        try:
            _fert = fertility_blocks
            _yell = yellow_blocks
        except NameError:
            _fert = []
            _yell = []
            for _rs in region_specs:
                _lat, _lon, _half, _key, _hard = _rs
                _fert.append({
                    "lat": float(_lat), "lon": float(_lon),
                    "half_angle_deg": float(_half),
                    "key": str(_key), "hardness": float(_hard),
                })
                if _key == "sand":
                    _yell.append({
                        "lat": float(_lat), "lon": float(_lon),
                        "half_angle_deg": float(_half) * 0.85,
                        "key": "sand", "hardness": float(_hard),
                    })
        grass_params["fertility_blocks"] = _fert
        grass_params["yellow_blocks"] = _yell

        forest_centers = []
        if isinstance(forests_local, dict):
            forest_centers = list(forests_local.get("centers") or [])
        if not forest_centers:
            try:
                with open(tree_json_path, "r", encoding="utf-8") as _tf:
                    forest_centers = list(json.load(_tf).get("centers") or [])
            except Exception:
                forest_centers = []

        print("GRASS_BUILD_START", grass_seed, grass_params.get("rule_version"), "target", grass_params.get("global_target"), flush=True)
        grass_payload = grass_m0.build_grass(
            seed=grass_seed,
            radius_m=RADIUS,
            is_water_latlon=hydro["is_water_latlon"],
            forest_centers=forest_centers,
            params=grass_params,
            fertility_blocks=grass_params.get("fertility_blocks"),
            yellow_blocks=grass_params.get("yellow_blocks"),
        )
        grass_m0.write_grass_json(grass_json_path, grass_payload)
        print("GRASS_STATS", json.dumps(grass_payload.get("stats", {}), ensure_ascii=False), flush=True)

        g_tmpl_coll = bpy.data.collections.new("GrassTemplates")
        root.children.link(g_tmpl_coll)
        g_templates = load_grass_templates(g_tmpl_coll)
        grass_i2_state = apply_grass_i2(bpy.data.objects["Land"], root, grass_payload, g_templates, grass_params)
        grass_i2_templates = g_templates
        grass_i2_params = grass_params
        print("GRASS_PLACED", grass_i2_state["placed"], flush=True)
    else:
        print("GRASS_DISABLED", flush=True)


    # ---- L6 clouds-i1: procedural soft clusters (like lakes, not tree assets) ----
    progress(72, "clouds", "start")
    if ENABLE_CLOUDS:
        place_procedural_clouds(mats, root, hydro, seed=HYDRO_SEED)
    else:
        print("CLOUDS_DISABLED", flush=True)

    progress(78, "lights", "cameras")
    create_stars(mats, root, count=50)
    near_dir = latlon_to_dir(la - 8, lo + 12)
    cam_a, cam_b = setup_world_lights_cameras(
        near_dir, near_lake_r_m=780.0 * GEO,
        cam_a_axis=cam_a_dir, cam_b_axis=cam_b_dir,
        lit_dir=(Vector(latlon_to_dir_hydro(_fl, _fn)) if FIXED_MNT else None),
    )

    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0
    bpy.ops.object.select_all(action="DESELECT")

    progress(80, "export", "blend+fbx")
    configure_eevee(bpy.context.scene)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
    bpy.ops.export_scene.fbx(
        filepath=OUT_FBX, use_selection=False,
        apply_scale_options="FBX_SCALE_ALL", axis_forward="-Z", axis_up="Y",
    )
    print("SAVED_BLEND", OUT_BLEND, flush=True)
    print("SAVED_FBX", OUT_FBX, flush=True)

    if grass_i2_state:
        grass_i2_state["coll"].hide_render = True  # orbit LOD: grassland is carried by the Meadow ground layer
    render_cam(cam_a, PREVIEW_A, pct=85)
    # Night hemisphere: cool moonlight instead of a strong day-time back key
    for _nm, _en in (("BackKey", 0.30), ("BackRim", 0.55)):
        _ob = bpy.data.objects.get(_nm)
        if _ob is not None:
            _ob.data.energy = _en
    render_cam(cam_b, PREVIEW_B, pct=90)
    for _nm in ("BackKey", "BackRim"):
        _ob = bpy.data.objects.get(_nm)
        if _ob is not None:
            _ob.data.energy = 0.0
    if cam_c is not None:
        _rk = bpy.data.objects.get("ReefKey")
        _sun = bpy.data.objects.get("Sun")
        # Close-up: kill hard raking sun shadows, use a soft top disc instead.
        _sun_energy = _sun.data.energy if _sun is not None else 0.0
        if _rk is not None:
            _rk.data.energy = 4200.0
            _rk.data.use_shadow = True
        if _sun is not None:
            # The sun sits low relative to the reef; turning it off (then
            # restoring) avoids both the raking shadows and surface glare.
            _sun.data.energy = 0.0
            _sun.data.use_shadow = False
        _foam = bpy.data.objects.get("ShoreFoam")
        if _foam is not None:
            _foam.hide_render = True
        render_cam(cam_c, PREVIEW_C, pct=94)
        if _foam is not None:
            _foam.hide_render = False
        if _rk is not None:
            _rk.data.energy = 0.0
        if _sun is not None:
            _sun.data.energy = _sun_energy
            _sun.data.use_shadow = True
    if grass_i2_state:
        grass_i2_state["coll"].hide_render = False

    if ICE_CAP_DEG > 0:
        _cam_p = create_pole_camera()
        _pk = create_pole_light()
        _pk.data.energy = 9000.0
        _sun = bpy.data.objects.get("Sun")
        _sun_energy_p = _sun.data.energy if _sun is not None else 0.0
        if _sun is not None:
            _sun.data.energy = 0.0
        render_cam(_cam_p, PREVIEW_POLE, pct=96)
        if _sun is not None:
            _sun.data.energy = _sun_energy_p
        _pk.data.energy = 0.0
        print("PREVIEW_POLE", PREVIEW_POLE, flush=True)
    progress(97, "finalize", "copy+save")
    apply_preview_view(cam_a)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

    script_src = os.path.abspath(__file__) if "__file__" in dir() else os.path.join(ART_DIR, "build_m0_planet.py")
    art_script = os.path.join(ART_DIR, "build_m0_planet.py")
    try:
        if os.path.abspath(script_src) != os.path.abspath(art_script):
            shutil.copy2(script_src, art_script)
    except Exception as e:
        print("SCRIPT_COPY_WARN", e)
        art_script = script_src
    copy_to_resources(art_script if os.path.isfile(art_script) else script_src)
    
    # Named previews for review bots
    try:
        for tag in ("i2e", "poles_i1", "clouds_i1", "clouds_i1b"):
            shutil.copy2(PREVIEW_A, os.path.join(GROKBOT_DIR, f"{tag}_A{SUF}.png"))
            shutil.copy2(PREVIEW_B, os.path.join(GROKBOT_DIR, f"{tag}_B{SUF}.png"))
            shutil.copy2(PREVIEW_A, os.path.join(ART_DIR, f"{tag}_A{SUF}.png"))
            shutil.copy2(PREVIEW_B, os.path.join(ART_DIR, f"{tag}_B{SUF}.png"))
        box_prev = r"C:\Users\lenovo\.grokbot\little-planet-previews"
        os.makedirs(box_prev, exist_ok=True)
        shutil.copy2(PREVIEW_A, os.path.join(box_prev, "clouds_i1b_A%s.png" % SUF))
        shutil.copy2(PREVIEW_B, os.path.join(box_prev, "clouds_i1b_B%s.png" % SUF))
        # phone / CopyToBox friendly copies
        for dest_dir in (r"C:\Users\lenovo\.grokbot", r"C:\Users\lenovo\Downloads", r"C:\Downloads"):
            try:
                os.makedirs(dest_dir, exist_ok=True)
                shutil.copy2(PREVIEW_A, os.path.join(dest_dir, "clouds_i1b_A%s.png" % SUF))
                shutil.copy2(PREVIEW_B, os.path.join(dest_dir, "clouds_i1b_B%s.png" % SUF))
            except Exception as _ce:
                print("CLOUDS_I1B_COPY_WARN", dest_dir, _ce, flush=True)
        print("CLOUDS_I1B_PREVIEWS_COPIED", flush=True)
    except Exception as _pe:
        print("CLOUDS_I1_PREVIEW_COPY_WARN", _pe, flush=True)

    # grass-i2 previews: orbit A/B (Meadow layer), mid meadow view, close-up with streamed near patch
    try:
        if grass_i2_state and not os.environ.get("LP_SKIP_GRASS_PREVIEWS"):
            render_grass_i3_previews(grass_i2_state, grass_i2_templates, grass_i2_params, grass_payload, PREVIEW_A, PREVIEW_B)
    except Exception as _gpe:
        import traceback; traceback.print_exc()
        print("GRASS_I2_PREVIEW_WARN", _gpe, flush=True)

    progress(100, "done", "ok")
    print(
        "DONE_OK_ROUND_CLOUDS_I1B RADIUS", RADIUS,
        "HYDRO_SEED", HYDRO_SEED, "MNT_SEED", MNT_SEED,
        "FORESTS", ENABLE_FORESTS,
        "CLOUDS", ENABLE_CLOUDS,
        "GRASS", ENABLE_GRASS,
        "MNT_RULE", mountains.get("rule_version"),
        "POLES", getattr(poles_m0, "DEFAULT_PARAMS", {}).get("rule_version"),
        "CLOUD_RULE", getattr(clouds_m0, "DEFAULT_PARAMS", {}).get("rule_version"),
        flush=True,
    )


if __name__ == "__main__":
    main()
