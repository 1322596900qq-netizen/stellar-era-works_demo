# 数字孪生 v3.6 代码快照（资源层 + 正北朝上）

本目录是 2026-11-22 v3.6 迭代的代码快照，运行时以 `Assets` 下同名文件为准。
本轮新增「资源层」可视化与「N 键正北朝上」，不改地形生成规则，Demo4 场景无需挂新物体
（UI 与设置面板一样，由 `[RuntimeInitializeOnLoadMethod]` 在运行时自动挂载）。

## 本版改动

1. **N 键正北朝上**
   - `PlanetCameraManager.AlignNorthUp()`：取 `planetRoot.up`（正北）与相机 `up` 在屏幕平面上的投影，
     求二者夹角后绕视线轴 `RotateAround` 旋转星球本体；相机位姿不变，画面中心景物基本不动。
   - 触发：`PlanetResourceLayerOverlay` 每帧监听 `N`（设置面板打开时不响应）。

2. **左下角「资源层」按钮与面板**
   - `PlanetResourceLayerOverlay`：左下角按钮开关资源层；面板四行勾选框
     （森林 / 肥沃土壤 / 水资源 / 矿脉），默认全开，整行点击即切换。
   - 打开时：屏幕整体去饱和（地表 / 水面 / 草 / 天空四个着色器同步），
     森林绿、肥沃土壤黄、矿脉橙、水资源蓝高亮；树木网格临时隐藏避免遮挡。
   - 资源层打开时按 `ESC` 只退出资源层，不会弹出设置面板；
     `EscBlockFrame` 与 `PlanetSettingsOverlay` 配合，保证一次 `Esc` 只做一件事。
   - 鼠标落在按钮/面板上时 `PointerOverUi = true`，相机输入层不响应拖拽与滚轮。
   - 星球生成期间（`PlanetManager.IsBuilt == false`，即 Demo4 加载页）不绘制按钮、不响应 N/Esc，
     生成完成或换种子重建完成后才出现。

3. **资源掩码（PlanetManager）**
   - `BuildResourceMasks()`：森林沿用成林场条件、肥沃复用 `_fertility`、
     矿脉用波长约 240m 的脊状噪声（高处更富集）、水资源由水面着色器整片高亮。
   - `BuildResourceMaskTexture()`：烘成 1024×512 等距圆柱贴图（R=森林 G=肥沃 B=矿脉），
     逐顶点按双线性权重摊到相邻 4 像素后除以权重和，避免方块阶梯；
     贴图懒创建并复用四份 `float[1024*512]` 累积缓冲。
   - 森林散生带使用 `smoothstep` 平滑过渡，不再是硬阈值色块。
   - 资源层关闭时无逐帧开销；打开时每个片元只多一次贴图采样与三次 `lerp`。

4. **配置持久化**
   - `ResourceLayerSettings`：`PlayerPrefs` 四个键
     `planet.resource.forest / fertile / water / ore`（等价 Android 的 MMKV 键值对），
     默认全开，勾选即时落盘。资源层开关本身不持久化，进场景默认关闭。

5. **出图入口**
   - `PlanetGrassCapture.CaptureResourceLayer`：山体 380m / 1200m、海岸 600m 资源层开图，
     外加一张关闭对比图；产物 `Build/reslayer_check`（临时验收图）。

## 设计文档

`docs/代码设计/12-资源层与正北朝向.md`
（正北对齐数学、资源数据来源、掩码烘焙、四着色器改动、ESC 优先级、持久化键、验收与遗留）

## 对应快照文件

| 文件 | 作用 |
|---|---|
| `PlanetCameraManager.cs` | `AlignNorthUp()` 正北对齐 |
| `PlanetManager.cs` | `BuildResourceMasks` / `BuildResourceMaskTexture` / `SetTreesVisible` |
| `PlanetResourceLayerOverlay.cs` | 左下角按钮、资源面板、N/ESC 处理、全局 uniform |
| `ResourceLayerSettings.cs` | PlayerPrefs 持久化 |
| `PlanetCameraInputController.cs` | `PointerOverUi` 时相机输入避让 |
| `PlanetSettingsOverlay.cs` | 资源层打开时不抢 `Esc` |
| `PlanetGrassCapture.cs` | `CaptureResourceLayer` 验收出图 |
| `Demo4PlanetTerrain.unity` | 4km 星球场景（本轮未改场景内容） |
| `Shaders/` | `VertexColorLit`、`PlanetWater`、`GrassBlade`、`SkyDome` 四个着色器 |

## 已知遗留

- 资源掩码不随挖掘重算：`RebuildLandMesh` 只重烘贴图，挖低后的森林/矿脉权重不重新判定。
- 矿脉是程序化生成，没有真实矿物种类与储量。
- 贴图赤道约 12m/像素，小于 12m 的资源斑块会被模糊。
- 资源层目前只有左下角按钮入口，没有快捷键。
