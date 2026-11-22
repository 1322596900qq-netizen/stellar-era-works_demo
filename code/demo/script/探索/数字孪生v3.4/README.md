# 数字孪生 v3.4 代码快照（4km 星球草地铺满 + 三角面高程投影 + 草毯修正）

本目录是 2026-11-21 v3.4 迭代的代码快照，运行时以 `Assets` 下同名文件为准。
对应提交：`0e363c8 feat: 数字孪生v3.4 草地铺满草原、地表三角面投影与草毯修正`
（文件名沿用 v3.5 分层重构后的新命名，内容对应 `0e363c8`；重构只做分层改名与注释，不改逻辑）

## v3.5 修复（2026-11-21）

v3.4 落地后暴露两个缺陷，已在 `Assets` 与快照同步修复，详见
`docs/问题修复及反思/20261121-v3.4缩放进地穿模与草地悬空.md`：

1. **缩放进地（穿模）**：`FocusBlend(t)` 把注视点拉向球心时下沉 `blend × (R + 地表高程)`，
   旧式 `dist = h(t) + blend × 0.2R` 补偿不足；近景高度压到 1.6m 后中段缩放相机会被拖到地表以下，
   再被防穿地硬顶回地面。改为 `dist = h(t) + sink`（`sink = blend × (R + focusGround)`）。
2. **草地悬空**：贴图用世界方向去查本地方向的地形数据，星球一旋转就整体错位；
   现在生成端 `ToLocalDir`、着色器端 `_PlanetWorldToLocal` 统一换算到星球本地空间，
   `rootPos` 补上 `_PlanetCenter`。

## v3.5 输入与设置（2026-11-21）

改 `docs/代码设计/10-星球视角交互设计.md` 到 v2.3 并同步代码：

1. **右键像素级跟手**：旧实现固定 `dragDegreesPerPixel × MouseAxisToPixels ≈ 3.24°/px`，放大后
   鼠标 100px 地面能飞 1000px。新增 `Core/Camera/CameraDragCore.cs`，按
   `2·d·tan(FOV/2)/屏高 / R` 把像素折算成绕球心角度（`d` = 相机到焦点地表点的距离），
   `PlanetCameraManager.DragGlobeByPixels` 调用后拖 100px 画面也走 100px。
2. **两个旋转键拆分**：绕地心（默认右键）/ 绕视角中心轴（默认中键）独立绑定，
   `Config/Camera/PlanetInputSettings.cs` 负责互斥（只接受右键 / 中键）与 PlayerPrefs 持久化。
3. **删除按缩放切模式**：`PlanetDragMode.cs`、`ModeSwitchPitchDeg`、`ModeBlendHalfWidthDeg`、
   `PlanetModeWeight` / `CurrentDragMode` 全部移除。
4. **Esc 设置面板**：`UI/Settings/PlanetSettingsOverlay.cs` 自动挂载，左栏「控制 / 退出」；
   控制页含两个按键下拉（右键 / 中键，互斥自动让键）、中轴灵敏度 10%~200%、滚轮方向下拉；
   退出弹二次确认（退出到桌面 / 返回主页面）。打开时 `SettingsOpen = true` 屏蔽相机输入。


## 本版改动

1. **建筑级视角真正可达（关键）**
   - `PlanetZoomProfile.nearAltitudeRatio 0.055 → 0.0008`、`nearAltitudeMin 1.2`，
     相机近景高度下限从约 110m 降到 1.2m，1.6m 人眼高度才真正能进得去。
   - 根因之一是 `Demo4PlanetTerrain.unity` 序列化了 `planetHeight: 7 / planetFadeOut: 2`，
     覆盖了代码默认值，导致「改了代码但 Demo4 看起来没变」。
     本版场景改为 `planetHeight = 20`、`planetFadeOut = 10`。

2. **地表草毯兜底层（`VertexColorLit.shader`）**
   - 远景绿色区域始终铺满，不出现稀疏黑点；仅作用于
     `grassBiome = saturate((g-r)*8) * landMask`。
   - 按像素覆盖淡出：`px = length(fwidth(objPos))`，
     `gFade = saturate(1 - (px - 0.10)/0.20)`，`px > 0.30m` 归零。
   - 颗粒改用 `vnoise(objPos*2.7)` / `vnoise(objPos*6.1+7.3)`（0.37m / 0.16m），幅度 ±8%。
   - 修复 v3.3 遗留的「高空深绿色软斑」：旧阈值 `gp > 0.98` 过宽，1032m 仍残留约 26% 覆盖，
     大像素混叠成深绿团块。

3. **草地高程改用三角面重心插值（`PlanetManager.cs`）**
   - 新增 `_vtStart / _vtTri` 顶点→三角形紧凑表与
     `InterpolatedElevation(dir, nearest)`（三重积重心坐标）。
   - `SampleGround / SampleElevation` 全部走插值，物体与草根按
     `到地心方向 × (半径 + 高程)` 放置。
   - 修复 9.4m 顶点台阶导致的地面量化台阶、草根浮空/埋地。
   - 诊断日志 `[GrassPatch] step=` 从 9.4m 降到 0.27m。

4. **草叶最小叶宽 1.6px（`GrassBladeCommon.cginc` + `GrassManager.cs`）**
   - `w = max(w, 1.6 * distance(_WorldSpaceCameraPos, rootPos) * _PixelSize)`。
   - `_PixelSize = 2*tan(fov/2)/pixelHeight` 由 CPU 每帧下发（`PixelMeters(cam)`）；
     不用 `UNITY_MATRIX_P` 现算，CommandBuffer 程序化绘制里该矩阵不可靠，
     会被兜成极小值导致草叶变几十米宽的巨型绿片。

5. **水位裁剪（`GrassBladeCommon.cginc`）**
   - `elev <= _WaterLevel + 0.35` 的叶片退化为零面积，水面与沙滩不再长草。

6. **城市级环带密度调整**
   - 建筑级四带 `perCell` 改为 45 / 70 / 55 / 30（cellSize 1.5 / 3 / 6 / 10），
     在保证铺满的前提下压住三角形数。

7. **相机参数（场景序列化）**
   - `pitchNear 20 / pitchFar 90 / pitchMin 20 / pitchMax 89.5`，
     `clearanceRatio 0.0005 / clearanceMin 0.8`（防穿地）。

## 出图入口

- 诊断/出图：`PlanetGrassCapture.DiagDemoView`、`RunDiagDeepGreen`（关阴影 / 关 Rim / 关顶点色 / 关草毯对照）
- 产物：`Build/diag_demo4/`（`dg_a_base_1032m`、`dg_b_noshadow`、`dg_c_norim`、
  `dg_d_novertexcolor`、`dg_e_nocarpet_1032m`、`dg_f_base_8m`、`dg_g_nocarpet_8m`）
- 归档：`art/探索/数字孪生v3.4/4km/`（1.6m / 3.1m / 8.4m / 29m / 1032m / 海岸水位 / 草毯开-关对比）

## 对应快照文件

| 文件 | 作用 |
|---|---|
| `GrassManager.cs` | 四层 LOD、环带、世界经纬锚定、异步采样贴图（按星球本地空间采样）、`_PixelSize` 下发 |
| `PlanetManager.cs` | 地形数据、顶点哈希、`InterpolatedElevation` 三角面插值 |
| `GrassBladeCommon.cginc` | 经纬格叶片生成、`_PlanetWorldToLocal` 本地空间查表、最小叶宽、水位裁剪、风场、光照 |
| `PlanetCameraManager.cs` | 相机姿态闭式、防穿地、像素级世界拖拽（`DragGlobeByPixels`）、绕轴旋转（`AddSurfaceDrag`） |
| `ZoomProfileCore.cs` | 按星球半径推导的缩放方案（高度/俯仰/防穿地间隙） |
| `CameraDragCore.cs` | 像素 → 绕球心角度换算纯函数（按焦距与 FOV 自适应缩放级别） |
| `PlanetCameraConstants.cs` | 相机交互固定阈值（贴地 20°、倾角上下限、鼠标轴换算、中轴基准系数） |
| `PlanetInputSettings.cs` | 两个旋转键 / 中轴灵敏度 / 滚轮方向的玩家设置（互斥 + PlayerPrefs） |
| `PlanetCameraInputController.cs` | 读设置分发滚轮与双键拖拽；`SettingsOpen` / `SuspendCameraControls` 门禁 |
| `PlanetSettingsOverlay.cs` | Esc 设置面板（控制页 + 退出二次确认） |
| `GrassBlade.shader` | 草叶材质（引用 `GrassBladeCommon.cginc`） |
| `VertexColorLit.shader` | 地表着色 + 草毯兜底层（按像素覆盖淡出） |
| `PlanetWater.shader` | 半透明水体（分通道吸收 + 浅水提亮 + 波纹法线） |
| `CelestialBody.cs` | 星球实体（半径、自转、经纬换算） |
| `AtmosphereManager.cs` | 单一连续大气模型（指数密度积分，无高度开关） |
| `PlanetGrassCapture.cs` | 诊断与出图入口（含 DeepGreen 排除实验） |
| `Demo4PlanetTerrain.unity` | 4km 星球场景（`planetHeight=20`、`planetFadeOut=10`、相机近景 1.2m） |
