# Unity 戴森球式星球相机 — 可行性方案

> 对应任务：`docs/todo/任务树.md` → code  
> 「unity视角切换参考戴森球，缩小预览星球，放大则是相机角度逐渐变倾斜然后右键操控」  
> 本文只做调研与设计，**不写代码、不落地 Demo**。

---

## 1. 目标与边界

### 1.1 要验证什么

在现有 `stellar-era-works-demo` 里，后续可新增一张 Demo 卡片 + 独立场景，验证：

1. **滚轮缩小（拉远）**：整颗星球进入画面，相机接近「径向俯视 / 看地心」的预览姿态。
2. **滚轮放大（拉近）**：相机逐渐从俯视转为**贴近地表的倾斜视角**（视线更平行于地表切面）。
3. **近距操控**：拉近后可用右键（或中键）拖动改变观察方位；远距时以星球概览为主。
4. 尺度对齐当前权威星球：`m0_little_planet_r1000`，**半径 R = 1000 m**。

### 1.2 本期不做

- 机甲第三人称跟随、建造吸附、行星视图 / 星图跨层切换（戴森球的 M / V）。
- 大气层内外天空变色（另有任务树条目）。
- 完整输入重映射与存档记忆。

---

## 2. 现有工程落点

| 项 | 现状 |
|----|------|
| 工程 | `code/demo/stellar-era-works-demo`（团结 / Unity 2022.3.62t16） |
| 主菜单 | `Assets/Scenes/MainMenu.unity` + `DemoMenuHud.cs`（IMGUI 卡片网格） |
| 已有场景 | `PlanetPreview.unity`：静态机位，对齐 Blender `Camera_B`，**无运行时轨道相机** |
| 截图脚本 | `PlanetPreviewCapture.cs` 写死 `camDist` / LookAt，不参与交互 |

后续 Demo 建议：**新建场景**（如 `PlanetOrbitCamera.unity`），主菜单加一张卡片；不要污染静态截图用的 `PlanetPreview`。

卡片草案：

- 标题：星球视角 · 戴森球式缩放倾斜  
- 副标题：滚轮远近联动俯仰；近距右键环视  

---

## 3. 戴森球参考结论

### 3.1 玩家侧行为（手册 / Wiki）

行星表面 / 建造相关镜头：

| 操作 | 戴森球 | 本 Demo 建议 |
|------|--------|--------------|
| 滚轮 | 拉近 / 拉远 | 同左，驱动「距离 + 默认俯仰」 |
| 中键拖动 | 镜头旋转（绕观察点） | 近距 / 中距：改方位角；远距可绕球心转 |
| 右键拖动 | 镜头翻滚 | Demo 可先做成「环视 / 改俯仰」，与任务树「右键操控」对齐；翻滚可二期 |
| M 行星视图 | 太空看整星 | 可用「拉到最远」近似，不必单独模式 |
| 建造模式自动调镜 | 进出建造会改 zoom / pitch | Demo **不做**自动跳变 |

官网与攻略未公开「俯仰 = f(距离)」公式，但体感与任务树描述一致：**越远越俯视整星，越近越斜切地表**。

### 3.2 模组反编译露出的内部模型（高置信）

`CameraMemory` 等模组对 `GameCamera` 的读写表明，行星 RTS 镜头状态大致为：

```text
GameCamera
  ├─ rtsPoser   （行星表面 / 上帝建造类）
  │     yawWanted
  │     pitchCoefWanted   ← 归一化俯仰系数
  │     distCoefWanted    ← 归一化距离系数
  └─ sailPoser  （航行，本期忽略）
```

要点：

1. **距离与俯仰都用系数（Coef）**，再映射到米制距离与欧拉角，而不是直接存世界坐标。
2. `pitchCoef` 与 `distCoef` **作为独立状态存档**，说明玩家可手动改俯仰；并非「只有一个 zoom 旋钮」。
3. `BuildModeNoAutoZoom` 一类模组证明：进出建造模式会**同时改距离与俯仰**——引擎侧存在「按模式套用姿态」的逻辑。
4. `FarZoom` 只抬高最大距离 clamp，说明缩放核心是 **距离上限 + 系数插值**，不是改 FOV 冒充缩放。

### 3.3 对「猜测」的裁定

| 猜测 | 裁定 |
|------|------|
| 滚轮放大 → 越来越倾斜、贴近地表水平 | **采纳为 Demo 默认联动**（与体感 / 任务一致） |
| 滚轮缩小 → 越来越垂直地心 | **采纳为远距默认姿态** |
| 俯仰完全锁死、只能由滚轮决定 | **不采纳**；戴森球允许中键改姿态。Demo 应用「默认曲线 + 手动偏移」 |
| 缩小预览 = 单独行星视图场景 | **一期可用最远 zoom 近似**；不必先做 M 键模式机 |

---

## 4. 推荐数学模型

### 4.1 坐标系（球面局部）

以星球中心 `C`、半径 `R` 为准。观察落点用球面坐标：

- `λ`：经度（方位 / yaw）
- `φ`：纬度  
- 地表点：`P = C + R · dir(λ, φ)`  
- 当地「上」：`up = (P - C).normalized`  
- 当地「北 / 东」：由 `up` 构造正交基，避免万向节锁在极点单独处理

相机不盯死球心，而是盯 **地表兴趣点 / 机位点** `Focus`（一期可用球面上一点；二期跟建筑或角色）。

### 4.2 归一化缩放参数 `t ∈ [0, 1]`

滚轮改 `t`（或改 `distCoef`，再映到 `t`）：

- `t = 0`：最近（建造 / 地表浏览）
- `t = 1`：最远（整星预览）

距离用指数或平滑阶更自然（戴森球也是「系数」而非线性米）：

```text
altitude = lerp_log(alt_min, alt_max, t)     // 相对地表高度
// 或
dist_to_focus = alt_min * (alt_max / alt_min)^t
```

对 R = 1000 m 的初值建议（可调）：

| 参数 | 建议初值 | 含义 |
|------|----------|------|
| `alt_min` | 25 ~ 80 m | 近地表，能看清地形起伏 |
| `alt_max` | 2500 ~ 4500 m | 整星入画（直径 2 km，需大于约 2R 才舒服） |
| `fov` | 固定 35° 或 40° | 与现有 `PlanetPreview` 的 35° 一致更易对比 |

**优先改高度，不要用 FOV 假缩放**（与 FarZoom 改 max distance 的做法一致）。

### 4.3 俯仰与 `t` 的默认联动

定义「视线相对当地水平面的倾角」`pitch`：

- `pitch ≈ 90°`：竖直向下（看地心方向）
- `pitch ≈ 15°~35°`：斜视地表（建造舒适区）

默认曲线（可做成 `AnimationCurve`）：

```text
pitch_default(t) = lerp(pitch_near, pitch_far, SmoothStep(t))
```

建议初值：

| | 角度（相对当地水平，向下为正） |
|--|--|
| `pitch_near`（t→0） | 25° ~ 40° |
| `pitch_far`（t→1） | 75° ~ 88° |

任务树说的「放大倾斜、缩小垂直」= **`pitch_default` 随 `t` 单调变陡**。

手动偏移：

```text
pitch = clamp(pitch_default(t) + pitch_user, pitch_min(t), pitch_max(t))
```

- 远距时收窄 `pitch_user` 允许范围（接近只能俯视），避免整星预览翻倒。  
- 近距放宽，接近戴森球「中键可调、系数独立」的手感。

### 4.4 相机位姿合成

```text
Focus = 球面上兴趣点
back  = 在当地切平面内，由 yaw 决定的「后退方向」
dir   = RotateAround(back, 当地右轴, -pitch)   // 视线方向
CamPos = Focus + up * (altitude * cos相关...) + horizontal_offset
       // 更干净的写法：
CamPos = Focus - forward(pitch, yaw) * dist + up * height_bias
Cam.LookAt(Focus, up)   // up 必须用当地 up，不能用世界 Y
```

远距时可将 `Focus` 逐渐 lerp 向球心 `C`，使「缩小预览星球」构图稳定；近距 `Focus` 贴地。

```text
FocusBlend = lerp(SurfacePoint, C, smooth(t_far_only))
```

### 4.5 与「绕球心 Orbit」的区别

| 方案 | 适用 | 问题 |
|------|------|------|
| 纯球心 Orbit + 改半径 | 远景好看 | 近景仍看球心，不像建造视角 |
| 纯地表第三人称 | 近景好 | 拉远不像整星预览 |
| **按 t 混合 Focus + pitch 曲线（推荐）** | 一条滚轮贯通远近 | 实现稍复杂，但最接近戴森球 |

---

## 5. 输入与模式（Demo）

### 5.1 一期交互

| 输入 | 行为 |
|------|------|
| 滚轮 | 改 `t`（距离 + 默认俯仰） |
| 右键拖动 | 近/中距：改 `yaw`（及少量 `pitch_user`）；任务树指定的「右键操控」 |
| 中键拖动 | 可选同右键，或只改 yaw（对齐戴森球「中键旋转」） |
| Esc | 回主菜单 |

不做：滚轮在最远继续滚进星图、建造自动拉镜、翻滚（右键在戴森球是 roll）。

### 5.2 手感细节

- 滚轮使用**对数距离** + 平滑跟随（`SmoothDamp` / 指数逼近 `Wanted`），对应模组里的 `*Wanted` + `ToWanted()` 模式。  
- 近距移动 `Focus` 时速度随 `altitude` 缩放（Cesium 等地球相机同理），避免贴地飞太快、远景又太慢。  
- 极点：限制 `pitch_user` 或冻结滚转，防止万向节翻转。

---

## 6. Unity 落地架构（设计级，仍不写代码）

```text
Assets/
  Scenes/PlanetOrbitCamera.unity          # 新场景
  Scripts/Camera/
    PlanetCameraRig.cs                    # 读 t / yaw / pitch，写 Camera transform
    PlanetCameraInput.cs                  # 滚轮 / 右键
    PlanetCameraConfig.cs                 # ScriptableObject：曲线与 clamp
  Scripts/UI/DemoMenuHud.cs               # 新卡片 → LoadScene
```

`PlanetCameraConfig` 建议序列化：

- `alt_min` / `alt_max`
- `pitchNear` / `pitchFar`（AnimationCurve 更佳）
- `focusBlendCurve`
- 输入灵敏度、平滑时间

Rig 每帧：

1. 读输入 → 更新 wanted 状态  
2. 阻尼到 current  
3. 由球面 Focus + pitch/yaw/altitude 算出位姿  
4. `Camera.main` 应用；`near/far clip` 随 altitude 动态收放（远景防裁切，近景防 z-fight）

星球引用：复用 `Assets/Models/m0_little_planet_r1000`（与 Preview 同一套 FBX/.meta）。

---

## 7. 可行性判断

| 维度 | 结论 |
|------|------|
| 技术难度 | **低～中**。无自定义渲染；标准 Transform 数学即可。 |
| 与现工程兼容 | **高**。独立场景 + 一张菜单卡片，不动截图管线。 |
| 对标戴森球 | **行为可对标到 70%+**（缩放联动俯仰 + 近距拖动）。完整 poser / 建造自动镜 / 星图层不做。 |
| 风险 | 极点万向节；远近 Focus 切换跳变；clip plane；R=1000 参数需实机微调。 |
| 结论 | **可行，建议作为下一张相机 Demo 优先落地。** |

---

## 8. 建议实施顺序（将来写代码时）

1. **静态可调**：Inspector 拖 `t`，看 pitch/altitude 曲线是否顺眼。  
2. **滚轮驱动 `t`**，无拖动。  
3. **右键改 yaw**（近距），远距可选绕球心。  
4. **Focus 随 t 混合** 球心，做出「缩小预览整星」。  
5. 挂菜单卡片、写操作提示 HUD。  
6. 参数进 ScriptableObject，与 `PlanetPreview` 截图机位对比留档。

验收标准（Demo）：

- 滚到最远：整星大致完整入画，接近俯视。  
- 滚到最近：明显斜视地表，不再「顶视贴图」。  
- 近距右键拖动能转方位，松手后姿态稳定。  
- Esc 回 Demo 用例列表。

---

## 9. 参考资料

| 来源 | 用途 |
|------|------|
| 戴森球快捷键 / 游民星空上手指南 | 滚轮缩放、中键旋转、右键翻滚 |
| biligame DSP Wiki「伊卡洛斯」 | 行星视图 M、星图 V 的分层 |
| Thunderstore `CameraMemory` 反编译 | `rtsPoser.yaw / pitchCoef / distCoef` |
| Thunderstore `FarZoom` | 行星相机本质是距离 clamp |
| `BuildModeNoAutoZoom` | 建造模式会联动改 zoom + pitch |
| indienova 戴森球比例设定日志 | 微观 m 制 + 俯视建造的设计动机 |
| 本仓库 `PlanetPreviewCapture.cs` | 现有静态机位与 FOV=35 基线 |
| Unity / Cesium / Google Earth 类球面相机讨论 | 当地 up、高度相关移动速度 |

---

## 10. 开放问题（实现前拍板）

1. Demo 右键：对齐任务树做「环视」，还是严格对齐戴森球做「翻滚」？**建议一期环视。**  
2. 最远是否允许看到「太空黑背景 + 整星」，还是保持 `PlanetPreview` 深蓝清屏？  
3. Focus 是否一期就支持点击地表选点，还是固定赤道某点即可？  
4. 是否要在远距禁用右键，强制只能滚轮 + 中键转球？

---

*文档状态：调研完成，待确认开放问题后再进入编码 / Demo 卡片实现。*
