# 数字孪生 v2.4 脚本快照（2026-11-20）

对应 Unity 工程：`code/demo/stellar-era-works-demo`
版本基线：v2.3（陆地微地形 + 戴森球土色）→ v2.4（沙/土/草三分 + 大气增强 + 2km/4km 双尺度）。
**v2.3 目录保留原样，未覆盖。**

## 两个尺度的差异

同一份代码，只改两处参数：

| 目录 | 半径 | subdivisions | 顶点数 | 顶点间距 |
|------|------|--------------|--------|----------|
| `2km/` | 1000 | 7 | 163,842 | ≈8.2m |
| `4km/` | 2000 | 8 | 655,362 | ≈8.2m |

出图入口：`PlanetTerrainCapture.CaptureAll2km()` / `CaptureAll4km()`，内部共用
`CaptureAll(radius, subdiv, subDir)`，会同步材质的 `_Radius` 与大气 `skyHeight`。

## 文件职责

| 文件 | 职责 |
|------|------|
| `ProceduralPlanet.cs` | 程序化星球：高度场、海床分层/海岭/海沟、湖泊、微地形、**v2.4 沙/土/草三分类**、森林、可挖可堆 |
| `CelestialBody.cs` | 天体基类；v2.4 细分范围放宽到 8 级 |
| `PlanetAtmosphere.cs` | 大气组件；v2.4 更亮更蓝、辉光范围 +约30% |
| `AtmosphereShell.shader` | 太空轮廓辉光（面向相机公告板 + 角度衰减） |
| `SkyDome.shader` | 地面天空穹顶 + 太阳圆盘 |
| `SetupPlanetTerrainDemo.cs` | 场景/材质/光照/大气参数一键搭建 |
| `PlanetTerrainCapture.cs` | 六视图 + 地面 + 微地形/岸线/浅水/深海/挖掘批量截图，支持 2km/4km |
| `PlanetWater.shader` | 水体：按真实海深渐变、浅水带、深度 alpha、波纹、泡沫 |
| `VertexColorLit.shader` | 地表着色：岸线 SDF、沙带、海床分带、焦散、坡度岩石、顶点 AO、近景微起伏、大气边缘光 |

## v2.4 关键改动（v2.4.1 修订后）

1. **地表两分类（数据层）**
   - 只保留「荒漠沙石 / 草地」；v2.4 初版的土壤层已按用户反馈移除。
   - `AridValue()`：低频域扭曲 fBm（`d*1.55`、3+2 个八度、高地 −0.10），
     噪声尺度放大到数百米，形成**云团状荒漠**而不是几十米的迷彩碎斑。
   - `ComputeSurfaceCuts()` 取陆地 70 分位作阈值 → 荒漠 30% / 草地 70%，
     面积由分位数保证（实测 70.0 / 30.0）。
   - `SandWeight()` 过渡带宽 `±0.055`（v2.4 为 ±0.020），边界跨几十米渐变。
   - 树的门禁用 `IsGrassGround()`，荒漠里不长树。
2. **调色板**
   - 草地更亮更饱和：`GrassLight (0.55,0.86,0.32)`、`GrassDark (0.36,0.72,0.26)`；
   - 荒漠沙石：`DesertBase (0.85,0.78,0.60)` → `DesertLight (0.92,0.87,0.70)`；
   - 沙滩仍由着色器 `_SandColor (0.96,0.90,0.70)` 描边。
3. **海洋（v2.4.1 重做）**
   - 海床按 45m 收口：`SandWet → ShallowSea (0.30,0.58,0.64) → SeabedDeep (0.16,0.34,0.44)`；
   - 水体 `_Color (0.12,0.78,0.92)`、`_DeepColor (0.14,0.50,0.74)`、
     `_MinAlpha 0.36`、`_MaxAlpha 0.82`、`_DepthFade 36`；
   - 去掉深藏青：海面是半透明青蓝，“亮蓝”交给大气。
4. **大气**
   - `shellIntensity 1.15 → 1.50`、`glowWidth 0.40 → 0.60`、`glowPower 2.2 → 1.75`；
   - `dayColor` 更青蓝、`zenith/horizon/haze` 更亮；
   - 天空穹顶高度随半径缩放（`radius * 0.6`），4km 版不会出现天空过于贴地。
5. **双尺度出图**
   - 4km 用 8 级细分维持 8.2m 顶点间距，代价是 4× 顶点与约 4× 地形生成 CPU 时间；
   - 湖泊/山脉/树木仍按绝对米制尺寸，4km 版相对更小、陆地更开阔（已知差异，见 art README）。

## 注意

- 本目录是**快照**，实际运行以 Unity 工程内文件为准。
- 海底波长必须 ≥300m；所有湿顶点必须低于 `waterLevel`。
- **版本号变更必须经用户审核，不得自行递增。**
