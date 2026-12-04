"""【人物建模 v6.1】让 v6.0 的 10 位 Q 版村民在平原上行走

职责：
1. 复用 人物建模v6.0/Chibi_Foundation_Villagers_7.py 生成 10 位带骨骼村民；
2. 为每根骨架烘焙「原地行走」循环动作（24 帧一个步态周期），
   并导出带 Walk 动画的 FBX（asset/Villager_M01.fbx ~ Villager_F05.fbx）；
3. 搭一个平原场景（草地 + 草丘 + 天空），让 10 位村民从远处朝镜头真实走过来，
   渲染 96 帧（24fps 4 秒）并用 ffmpeg 合成视频 art/20261124/v61-村民平原行走.mp4。

用法：
    blender.exe --background --factory-startup --python Build_Villagers_V61_Walk.py
兼容 Blender 3.6 ~ 5.x（EEVEE）

行走姿态函数与 UnityDriver/VillagerWalkDriverV61.cs 使用同一套参数，
Unity 侧不需要动画剪辑，直接程序化驱动骨骼即可。
"""

import os
import sys
import math
import subprocess

import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

# -----------------------------------------------------------------------------
# 路径
# -----------------------------------------------------------------------------

HERE = os.path.dirname(os.path.abspath(__file__))
V60_DIR = os.path.join(os.path.dirname(HERE), "人物建模v6.1")
ASSET_DIR = os.path.join(HERE, "asset")
RENDER_DIR = os.path.join(HERE, "render")
REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", "..", ".."))
ART = os.path.join(REPO, "art", "20261124")
VIDEO_OUT = os.path.join(ART, "v61-村民平原行走.mp4")
FFMPEG = "C:/ProgramData/ffmpeg/bin/ffmpeg.exe"

for p in (V60_DIR, ASSET_DIR, RENDER_DIR, ART):
    os.makedirs(p, exist_ok=True)
sys.path.insert(0, V60_DIR)

# Gemini 新版村民脚本：修复了四肢顶点组零权重、导出参数 use_mesh_modifiers=False
# + use_armature_deform_only=True（纯净 SkinnedMesh 权重），并在 build_villager 内置蒙皮自检
import Chibi_Foundation_Villagers_V61_r10 as V60  # noqa: E402

# -----------------------------------------------------------------------------
# 行走参数（与 UnityDriver/VillagerWalkDriverV61.cs 保持一致）
# -----------------------------------------------------------------------------

FPS = 24
CYCLE_FRAMES = 24          # 一个完整步态周期的帧数（1 秒）
RENDER_FRAMES = 96         # 渲染 4 秒
LEG_LENGTH = 0.44           # 髋(0.44)到脚底(0)，实测
WALK_SPEED = 4.0 * LEG_LENGTH * math.sin(math.radians(21.0)) / (CYCLE_FRAMES / float(FPS))
                            # 步幅精确联动：周期位移 = 4·L·sin(θ)（左右各一步），÷周期时长(1s)
                            # = 4*0.44*sin(21°)/1.0 ≈ 0.630 m/s —— 位移与迈步几何严格一致，不滑地
AMP_THIGH = 21.0           # 大腿前后摆动幅度（度）—— 原 30 减 30%
AMP_SHIN = 29.0            # 膝盖弯曲幅度 —— 原 42 减 30%
AMP_ARM = 18.0             # 手臂摆动幅度 —— 原 26 减 30%
AMP_FOREARM = 10.0         # 手肘固定弯曲 —— 原 14 减 30%
AMP_FOOT = 10.0            # 脚面补偿 —— 原 14 减 30%
AMP_BOB = 0.015            # 骨盆上下起伏（米）—— 原 0.022 减 30%
SPINE_LEAN = 3.0           # 躯干前倾（度）

WALK_SCENE_FPS = 24


# -----------------------------------------------------------------------------
# 行走姿态：给一根骨架的 pose 骨骼设置当帧角度
# -----------------------------------------------------------------------------


def _fcurves(act):
    """兼容 Blender 旧版（action.fcurves）与 4.4+/5.x（slotted action）。"""
    try:
        return act.fcurves
    except AttributeError:
        pass
    layer = act.layers[0]
    strip = layer.strips[0]
    slot = act.slots[0] if len(act.slots) else None
    cb = strip.channelbag(slot, ensure=True)
    return cb.fcurves


def _rot(pb, deg, axis=0):
    """axis: 0=X, 1=Y, 2>Z（骨骼局部轴）。

    实测（2026-11-24，绕局部轴 +30° 测 tail 世界位移）：
    - Thigh/Shin/Foot（垂直或前伸骨骼）：绕局部 X = 前后迈步/俯仰；
    - UpperArm/Forearm（A-Pose 水平外张）：绕局部 X = 上下拍翅膀，
      绕局部 Z = 前后摆（dy 主导）。手臂必须用 Z 轴。
    """
    e = [0.0, 0.0, 0.0]
    e[axis] = math.radians(deg)
    pb.rotation_euler = Euler(e, 'XYZ')


def apply_walk_pose(arm, phase, t):
    """t: 周期内的相位 0..1（phase 为村民之间的错相偏移，单位=周期）。"""
    # pose bone 默认是 QUATERNION 模式，欧拉关键帧会被求值忽略，必须显式切 XYZ
    for pb in arm.pose.bones:
        pb.rotation_mode = 'XYZ'
    a = ((t + phase) % 1.0) * 2.0 * math.pi
    P = arm.pose.bones
    sw = math.sin(a)

    def rot(name, deg, axis=0):
        pb = P.get(name)
        if pb is not None:
            _rot(pb, deg, axis)

    rot("Thigh.L", AMP_THIGH * sw)                    # 局部 X：前后迈步
    rot("Thigh.R", -AMP_THIGH * sw)
    rot("Shin.L", AMP_SHIN * max(0.0, math.sin(a + 1.9)))
    rot("Shin.R", AMP_SHIN * max(0.0, math.sin(a + 1.9 + math.pi)))
    rot("Foot.L", -AMP_FOOT * sw)
    rot("Foot.R", AMP_FOOT * sw)
    rot("UpperArm.L", -AMP_ARM * sw)                  # (10)版垂臂：局部 X = 前后摆
    rot("UpperArm.R", AMP_ARM * sw)
    rot("Forearm.L", -AMP_FOREARM)                    # 肘部朝前弯
    rot("Forearm.R", -AMP_FOREARM)
    rot("Spine", SPINE_LEAN)

    pelvis = P.get("Pelvis")
    if pelvis is not None:
        pelvis.location = (0.0, 0.0, AMP_BOB * abs(math.sin(a)))


def make_walk_action(arm, phase):
    """原地行走循环动作（0..CYCLE_FRAMES，含首尾同帧 + CYCLES 修饰符）。"""
    act = bpy.data.actions.new(f"Walk_{arm.name}")
    arm.animation_data_create()
    arm.animation_data.action = act
    for f in range(CYCLE_FRAMES + 1):
        t = f / float(CYCLE_FRAMES)
        apply_walk_pose(arm, phase, t)
        for pb in arm.pose.bones:
            pb.keyframe_insert("rotation_euler", frame=f)
            pb.keyframe_insert("location", frame=f)
    for fc in _fcurves(act):
        fc.modifiers.new('CYCLES')
    return act


def strip_object_fcurves(act_src):
    """复制 action 并去掉对象级（location）曲线，得到纯骨骼循环动作。"""
    act = act_src.copy()
    act.name = act.name + "_Clip"
    for fc in list(_fcurves(act)):
        if fc.data_path.startswith("location") or fc.data_path.startswith("scale"):
            _fcurves(act).remove(fc)
    return act


def add_forward_keys(arm, act_walk, start_y, frames):
    """渲染用：把沿 -Y 前进的位移关键帧写进 Walk 动作（pose 循环 + 位移同帧生效）。"""
    arm.animation_data_create()
    arm.animation_data.action = act_walk
    for f in range(frames + 1):
        arm.location = (arm.location.x,
                        start_y - WALK_SPEED * f / float(FPS),
                        0.0)
        arm.keyframe_insert("location", frame=f)
    return act_walk


# -----------------------------------------------------------------------------
# 平原场景
# -----------------------------------------------------------------------------


def srgb_hex(hex_str):
    h = hex_str.lstrip('#')
    return ((int(h[0:2], 16) / 255.0, int(h[2:4], 16) / 255.0, int(h[4:6], 16) / 255.0, 1.0))


def flat_mat(name, hex_color, roughness=0.9):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = srgb_hex(hex_color)
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def build_plain(col):
    """草地平原 + 草丘 + 天空 + 太阳 + 相机。"""
    ground = flat_mat("Mat_Grass", "#6F8C4B", 0.95)
    hill_mats = [flat_mat("Mat_HillA", "#7A9A54", 0.95),
                 flat_mat("Mat_HillB", "#63834B", 0.95)]

    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=1.0)
    bmesh.ops.scale(bm, vec=(34.0, 26.0, 1.0), verts=bm.verts)
    gm = bpy.data.meshes.new("Plain_Ground")
    bm.to_mesh(gm)
    bm.free()
    go = bpy.data.objects.new("Plain_Ground", gm)
    go.data.materials.append(ground)
    col.objects.link(go)

    # 远处的草丘（压扁的二十面体，营造平原起伏）
    import random
    rng = random.Random(61)
    for i in range(16):
        r = rng.uniform(0.7, 2.2)
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        x = rng.uniform(-20, 20)
        y = rng.uniform(6, 30) if i % 2 == 0 else rng.uniform(-24, -14)
        hm = bpy.data.meshes.new("Hill_%02d" % i)
        bmesh.ops.transform(bm, matrix=Matrix.Diagonal((1.0, 1.0, rng.uniform(0.28, 0.5), 1.0)), verts=bm.verts)
        bm.to_mesh(hm)
        bm.free()
        ho = bpy.data.objects.new("Hill_%02d" % i, hm)
        ho.location = (x, y, -r * 0.25)
        ho.data.materials.append(hill_mats[i % 2])
        col.objects.link(ho)

    world = bpy.context.scene.world or bpy.data.worlds.new("PlainWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = srgb_hex("#AFC7DD")
        bg.inputs["Strength"].default_value = 1.0

    sun = bpy.data.lights.new("Sun", type='SUN')
    sun.energy = 3.2
    sun.color = srgb_hex("#FFF2DC")[:3]
    sun.angle = 0.35
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = Euler((math.radians(52), 0.0, math.radians(-24)), 'XYZ')
    col.objects.link(so)

    fill = bpy.data.lights.new("Fill", type='AREA')
    fill.energy = 260.0
    fill.size = 12.0
    fill.color = srgb_hex("#D8E6F5")[:3]
    fo = bpy.data.objects.new("Fill", fill)
    fo.location = (-9.0, -9.0, 5.5)
    fo.rotation_euler = (Vector((0, 0, 0.8)) - Vector(fo.location)).to_track_quat('-Z', 'Y').to_euler()
    col.objects.link(fo)

    cd = bpy.data.cameras.new("WalkCam")
    cd.lens = 40.0
    co = bpy.data.objects.new("WalkCam", cd)
    co.location = (5.8, -10.4, 2.5)
    co.rotation_euler = (Vector((0.0, -1.0, 0.72)) - Vector(co.location)).to_track_quat('-Z', 'Y').to_euler()
    col.objects.link(co)
    bpy.context.scene.camera = co


def setup_render():
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.render.fps = WALK_SCENE_FPS
    try:
        scene.eevee.taa_render_samples = 48
    except Exception:
        pass
    return scene


# -----------------------------------------------------------------------------
# 主流程
# -----------------------------------------------------------------------------


def main():
    scene = bpy.context.scene
    V60.clear_scene()
    pal = V60.build_palette()
    v_col = V60.get_or_create_collection("Villagers_V61")
    s_col = V60.get_or_create_collection("PlainEnvironment")

    village = []
    for i, spec in enumerate(V60.VILLAGER_SPECS):
        loc = (spec["pos"][0], 0.0, 0.0)
        arm_obj, mesh_obj = V60.build_villager(spec, pal, v_col, loc)
        phase = (i * 0.37) % 1.0
        act_walk = make_walk_action(arm_obj, phase)
        act_clip = strip_object_fcurves(act_walk)     # 导出用：纯骨骼循环
        start_y = -2.0 if spec["id"].startswith("M") else 4.0
        add_forward_keys(arm_obj, act_walk, start_y, RENDER_FRAMES)
        village.append({
            "id": spec["id"], "title": spec["title"], "arm": arm_obj,
            "act_clip": act_clip, "act_walk": act_walk, "start_y": start_y,
        })

    # 导出带 Walk 动画的 FBX
    for v in village:
        arm_obj, mesh_obj = v["arm"], v["arm"].children[0] if v["arm"].children else None
        # v6.0 的结构：mesh 在 children 里（join 后 parent=arm）
        meshes = [c for c in arm_obj.children if c.type == 'MESH']
        orig = arm_obj.location.copy()
        arm_obj.location = Vector((0.0, 0.0, 0.0))
        arm_obj.animation_data.action = v["act_clip"]
        bpy.context.view_layer.update()
        bpy.ops.object.select_all(action='DESELECT')
        for o in meshes:
            o.select_set(True)
        arm_obj.select_set(True)
        bpy.context.view_layer.objects.active = arm_obj
        bpy.ops.export_scene.fbx(
            filepath=os.path.join(ASSET_DIR, f"Villager_{v['id']}.fbx"),
            use_selection=True,
            apply_scale_options='FBX_SCALE_ALL',
            object_types={'ARMATURE', 'MESH'},
            use_mesh_modifiers=False, use_armature_deform_only=True,
            add_leaf_bones=False,
            bake_anim=True, bake_anim_use_all_actions=False,
            bake_anim_use_nla_strips=False, bake_anim_force_startend_keying=True,
            path_mode='COPY', embed_textures=True,
        )
        arm_obj.location = orig
        arm_obj.animation_data.action = v["act_walk"]
        bpy.context.view_layer.update()
        print(f"[FBX] Villager_{v['id']}.fbx 带骨骼 + Walk 动画导出完成")

    # 平原场景与视频渲染
    build_plain(s_col)
    setup_render()
    scene.frame_start = 0
    scene.frame_end = RENDER_FRAMES
    bpy.context.view_layer.update()

    for f in range(1, RENDER_FRAMES + 1):
        scene.frame_set(f)
        scene.render.filepath = os.path.join(RENDER_DIR, "frame_%04d.png" % f)
        bpy.ops.render.render(write_still=True)
        if f % 12 == 0:
            print(f"[render] frame {f}/{RENDER_FRAMES}")

    # ffmpeg 合成
    if os.path.exists(FFMPEG):
        cmd = [FFMPEG, "-y", "-framerate", str(WALK_SCENE_FPS),
               "-i", os.path.join(RENDER_DIR, "frame_%04d.png"),
               "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18",
               VIDEO_OUT]
        subprocess.run(cmd, check=True, capture_output=True)
        print("[video]", VIDEO_OUT)
    else:
        print("[video] 未找到 ffmpeg，帧序列在", RENDER_DIR)

    # 抽稀：v6.0 脚本 3 批量去骨骼 → 约 250 tri 静态 LOD，供远景 GPU Instancing
    # （用子进程跑独立 Blender，避免与本场景互相干扰）
    batch_path = os.path.join(os.path.dirname(HERE), "人物建模v6.0", "Batch_Fbx_Decimate_Strip_Rig.py")
    blender_exe = os.environ.get("BLENDER_EXE",
                                 "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe")
    if os.path.exists(batch_path):
        lod_dir = os.path.join(ASSET_DIR, "LOD1_Static")
        os.makedirs(lod_dir, exist_ok=True)
        wrapper = os.path.join(RENDER_DIR, "_run_decimate.py")
        with open(wrapper, "w", encoding="utf-8") as f:
            f.write("import io, os\n")
            f.write("HERE = r'%s'\nASSET = os.path.join(HERE, '..', 'asset')\n" % HERE)
            f.write("LOD = os.path.join(ASSET, 'LOD1_Static')\n")
            f.write("os.makedirs(LOD, exist_ok=True)\n")
            f.write("bp = r'%s'\n" % batch_path)
            f.write("src = io.open(bp, encoding='utf-8').read()\n")
            f.write("src = src.replace('INPUT_DIR = None', 'INPUT_DIR = r' + repr(os.path.abspath(ASSET)))\n")
            f.write("src = src.replace('OUTPUT_DIR = None', 'OUTPUT_DIR = r' + repr(os.path.abspath(LOD)))\n")
            f.write("src = src.replace('if __name__ == \"__main__\":', 'if False:')\n")
            f.write("g = {'__name__': 'batch'}\n")
            f.write("exec(compile(src, 'batch', 'exec'), g)\n")
            f.write("g['main']()\n")
        try:
            subprocess.run([blender_exe, "--background", "--factory-startup",
                            "--python", wrapper], check=True, timeout=600)
            print("[LOD1]", lod_dir)
        except Exception as e:
            print("[LOD1] 抽稀失败（可单独运行 Batch_Fbx_Decimate_Strip_Rig.py）:", e)


main()
