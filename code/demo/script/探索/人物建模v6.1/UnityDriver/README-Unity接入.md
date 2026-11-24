# Unity 接入说明 —— v6.1 村民平原行走

本目录的 C# 脚本**不依赖任何现有 Unity 工程**，拷贝到任意 Unity 项目（2021.3+，内置管
线或 URP 均可）即可运行。人物 FBX 由 `../Build_Villagers_V61_Walk.py` 用 Blender 生成。

## 文件

- `VillagerWalkDriverV61.cs` —— 程序化行走驱动。**不需要动画剪辑**：运行时按骨骼名
  （Thigh.L / Shin.L / UpperArm.L …）直接驱动 localRotation，与 Blender 侧
  `apply_walk_pose()` 用同一套步态参数（摆腿 ±30°、膝盖弯曲 42°、摆臂 ±22°、骨盆起伏
  0.022m、躯干前倾 3°），并沿自身 forward 以 0.8 m/s 前进。
- `VillagerPlainSceneV61.cs` —— 场景装配：`[RuntimeInitializeOnLoadMethod]` 自动创建
  草地平原、从 Resources 实例化 10 位村民（5 男前排 + 5 女后排、步态错相）、挂驱动、
  主相机跟随人群缓慢后撤。

## 接入步骤

1. 用 Blender 执行 `../Build_Villagers_V61_Walk.py`，得到 `../asset/` 下 10 个 FBX
   （约 600~700 tri/人，14 骨骼，附带 Walk 剪辑备用）；
2. 在 Unity 工程里建 `Assets/Resources/Villagers/`，把 10 个 FBX 拖进去
   （文件名保持 Villager_M01 ~ Villager_F05）；
3. 把本目录两个 `.cs` 拷到 `Assets/Scripts/`（命名空间 ChibiV61）；
4. 打开任意空场景按 Play：控制台输出 `[V61] 平原行走场景就绪：10 位村民…`，
   人群从远处朝镜头走来，相机自动跟随。

## 可调参数

- `VillagerWalkDriverV61`（Inspector 或代码）：walkSpeed（步速）、phase（错相）、
  ampThigh/ampShin/ampArm（幅度）、globalSign（若你的 Unity 导入轴向导致摆腿方向相反，
  改成 -1 即可）、groundY（平原高度；接真实地形时替换为地形采样）。
- `VillagerPlainSceneV61`：rowZ（两排起点）、gapX（横向间距）、VillagerIds（改名单即可
  换人群）。

## 实现说明

- 5 千人同屏：该驱动是纯 Transform 摆动 + 位移，无动画状态机；大规模人群建议按
  `docs/代码设计/20-人口分层与程序化人体.md` 的分层方案，近景用本 FBX，远景用
  v6.0 脚本 3 抽稀出的静态 LOD + GPU Instancing。
- FBX 里已内嵌 Walk 剪辑（Blender 烘焙的 24 帧循环）。若想改用 Unity 动画系统而不是
  程序化驱动，直接把 clip 拖进 Animator Controller 即可，步态参数一致。

## 两套 FBX（2026-11-24 更新）

- `asset/Villager_XX.fbx` —— 近景可动版（~600-700 tri / 14 骨骼 / 内嵌 Walk 剪辑）。
  由 Gemini 修复版脚本生成：四肢顶点组零权重 Bug 已修，导出参数为
  `use_mesh_modifiers=False + use_armature_deform_only=True`（纯净 SkinnedMesh 权重），
  Unity 里 Rig → Animation Type 保持 **Generic**，C# 直接驱动骨骼即可。
- `asset/LOD1_Static/Villager_XX_LOD1_Static.fbx` —— 远景静态版（250 tri、0 骨骼、
  脚底归零），由 v6.0 脚本 3（Batch_Fbx_Decimate_Strip_Rig.py）批量抽稀，
  供大规模人群 GPU Instancing 使用。

## 手臂「拍翅膀」修复（2026-11-24 第二次更新）

现象：腿前后迈步正常，手臂却左右/上下摆（像拍翅膀）。

根因（Gemini 复核确认）：**摆动轴写错，骨骼没绑错**。
- Thigh 垂直向下，绕局部 X = 前后迈步 ✓
- UpperArm 是 A-Pose 水平外张骨骼，绕局部 X = 上下拍（错）；**绕局部 Z = 前后摆**。
  Blender 实测（绕局部轴 +30° 测 tail 世界位移）：UpperArm 绕 X → dz=0.084（上下），
  绕 Z → dy=0.085（前后）。腿和臂的正确轴不同！

修复（两侧同步）：
1. Blender `Build_Villagers_V61_Walk.py`：`_rot()` 增加轴参数，UpperArm/Forearm 改
   绕局部 Z（FBX 内嵌 Walk 剪辑同步修正）；
2. C# `VillagerWalkDriverV61.cs`：弃用硬编码 `Quaternion.Euler(deg,0,0)`，改为
   `SetSwing()` —— 把世界摆动轴（腿=角色右侧水平轴 transform.right，臂=世界竖直轴
   Vector3.up）经 `InverseTransformDirection` 换算成每根骨骼自己的局部轴再旋转，
   与 FBX 轴转换方式解耦，任何导入设置下都成立。
   注意肘部只能朝前弯：右臂 +ampForearm、左臂 -ampForearm（左右取反）。

## 颜色对齐 Blender（2026-11-24 第三次更新，已验证）

Unity 与 Blender 渲染颜色不一致的三个根因与修法（对照图
`art/20261124/v610-左右对比-左Blender右Unity.png`）：

1. **工程 Color Space 必须是 Linear**（ProjectSettings → Player → Other Settings →
   Rendering → Color Space）。Gamma 空间下光照乘在 sRGB 数值上，整体偏暗偏饱和。
   本工程已改为 Linear（m_ActiveColorSpace: 1）。
2. **FBX 材质颜色双重转换**：Blender 导出线性色 → Unity 按 sRGB 再转线性 →
   偏暗偏橙。解决：`VillagerBlenderMatchV61.cs` 用 Blender 同源 sRGB hex 重赋
   全部材质色（27 个材质映射表已内置，自动执行）。
3. **灯光参数对齐**：Flat 环境光 = Blender 世界背景色（sRGB 222,228,215）；
   方向光 intensity 1.1、白光、方向 LookRotation(-0.293,-0.660,-0.692)
   （= Blender SUN energy 3.5、rotation (0.85,0,0.4) 换算）。
   `VillagerBlenderMatchV61.cs` 自动覆盖（放在 VillagerPlainSceneV61 之后执行）。

注意：Linear 色彩空间会让工程里旧场景的整体观感变亮，属预期行为。

## 步幅精确联动（2026-11-24 第四次更新）

用户反馈步幅/手臂幅度太大且滑步。修改（Blender 与 C# 两侧同步）：

1. **幅度全部减 30%**：ampThigh 28→21、ampShin 38→29、ampArm 26→18、
   ampForearm 14→10、ampFoot 12→10、ampBob 0.022→0.015（Blender 侧 AMP_*
   同步 21/29/18/10/10/0.015）。
2. **位移与步幅几何严格联动，消除滑步**：
   - 腿长实测 L=0.44m（髋 0.44 → 脚底 0）；
   - 周期位移 stride = 4·L·sin(θ)（左右各一步）= 4×0.44×sin(21°) ≈ **0.630m**；
   - C#：`t += dt·walkSpeed/cycleTime`、`pos += forward·stride·walkSpeed/cycleTime·dt`，
     walkSpeed 语义改为**速度倍率**（1=几何精确），场景装配脚本已改设 1；
   - Blender：WALK_SPEED 由同一公式自动算出 ≈0.6307 m/s（周期 CYCLE_FRAMES/FPS=1s）；
   - 相机跟随 followSpeed 0.8→0.63 对齐。
   原滑步根因：C# 位移 1.6m/周期 vs 几何 0.826m/周期，滑了约 2 倍。
3. Unity 视频验证：60 帧（2 周期 @30fps）逐帧精确位移 + SMR disable/enable 刷新，
   `art/20261124/v610-unity行走-小步幅.mp4`；Blender 同参数视频同步重渲。
