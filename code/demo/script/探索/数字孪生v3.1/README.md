# 数字孪生 v3.1 脚本快照（2026-11-21）

对应 Unity 工程：`code/demo/stellar-era-works-demo`
版本基线：v3.0（4km 星球草地）→ v3.1（草地光影：方向光 + 草簇明暗 + 自建草地投影 + 风场性能评估）。

本目录是 Unity 工程的**版本快照**，实际运行以 `Assets/` 下的源文件为准；改代码请改源文件再同步这里。

## 本版解决什么

v2.5/v3.0 的草叶光照是“假光照”：法线固定在叶片局部空间、不随草叶朝向旋转，
叠加后的光照倍率能到 1.39，叶尖绿色通道被截断 —— 所以整片草看起来又平又白
（实测草叶区平均 RGB ≈ 217,217,160，G 通道 p99 已打满 255）。

v3.1 做了五件事：

1. **法线随草叶朝向旋转**：`normalize(bx + up*1.25)`，每根草按自身朝向受光。
   注意法线**不能带 `lv.x`**——带上以后同一片叶子左右顶点法线相反，插值到中间正好垂直于太阳，整片草会大面积发黑。
2. **能量守恒的光照公式**：`_Ambient*0.70 + _SunColor*(0.18 + ndl*0.86 + nak*0.40)`，
   正面受光、背面按薄叶透射发暖光，上限压在 1 附近，不再过曝发白。
3. **根部自遮挡（AO）**：`lerp(0.48,1.0,pow(lv.y,0.55))`，叶片越靠地面越暗，草才有扎根感。
4. **草簇明暗斑**：`GrassClumpShadow`（6m / 1.6m / 0.4m 三层噪声，沿太阳方位拉长），
   草和地面共用同一份公式，模拟阳光穿过草簇落下的亮暗。
5. **自建草地投影**：沿太阳方向把整片草正交投影到 1024² 贴图（只写 alpha），
   地面着色器按世界坐标采样 → 阳光下的草地出现草影。

引擎阴影贴图这条路已验证走不通：`DrawProcedural` 提交的草写不进 `LightEvent.BeforeShadowMapPass`
的阴影贴图（同场景方柱影子正常，草开/关投影两张图完全一致），所以改为自建投影贴图。

投影 UV 用显式两根平面轴 `_GrassShadowRight/_GrassShadowFwd` + 中心点计算，**不用 `UNITY_MATRIX_VP`**：
渲染到贴图时的平台 Y 翻转会让影子镜像或错位；贴图垂直方向由 `SystemInfo.graphicsUVStartsAtTop` 决定。

## 文件职责

| 文件 | Unity 路径 | 职责 |
|------|------------|------|
| `GrassField.cs` | `Assets/Scripts/Grass/` | 草地四层 LOD；v3.1 新增 `grassShadow` / `shadowAreaSize` / `shadowResolution` / `shadowStrength` / `shadowWidthBoost`，以及 `windEnabled`、`extraDepthPass`（性能实验开关） |
| `GrassBlade.shader` | `Assets/Shaders/` | 三个 Pass：主渲染、ShadowCaster（深度实验用）、GrassShadowGlyph（投影贴图用，只写 alpha） |
| `GrassBladeCommon.cginc` | `Assets/Shaders/` | 顶点生成唯一来源（主 Pass 与投影 Pass 共用）；v3.1 修正法线、光照能量、草簇明暗斑 |
| `GrassLabGround.shader` | `Assets/Shaders/` | 实验室地面：与草共用光照与草簇公式，并采样草地投影贴图（9 抽样柔化） |
| `GrassBenchmark.cs` | `Assets/Scripts/Grass/` | `-grassbench` 启动的 GPU 基准：光照明 / 草影 × 风开 / 风关 × 四档高度 |
| `GrassLabCapture.cs` | `Assets/Editor/` | 出图入口 `CaptureShadows`：5 张实拍 + 关草影对照 + 导出投影贴图 |
| `GrassLab.unity` | `Assets/Scenes/` | 平原草场场景（`planetMode=false`） |

## 关键参数

| 项 | 值 |
|----|----|
| 投影覆盖 | 24m 边长（跟随相机） |
| 投影分辨率 | 1024 × 1024，Bilinear + Clamp |
| 投影加宽 | 草叶 ×2.6，避免细叶在阴影图上消失 |
| 草影浓度 | 0.50 |
| 太阳方向 | `(0.52, 0.72, 0.45)`，与草叶共用同一份 uniform |
| 环境光 / 阳光 | `(0.34,0.42,0.50)` / `(1.0,0.95,0.84)` |

## 性能（GTX 1650 / 1920×1080）

| 项目 | 大陆级 | 城市级 | 建筑级 |
|---|---|---|---|
| 草本身 | +0.45ms | +0.09ms | +0.51ms |
| 草影投影（深度 Pass 代测量，v2.6 口径） | +0.45ms | +0.07ms | +0.16ms |
| 风场 | +0.01~0.02ms（噪声） | 同 | 同 |

结论与证据见 `docs/可行性方案/探索/数字孪生/v3.1/20261121-数字孪生v3.1-草地光影与风场性能结论.md`。
