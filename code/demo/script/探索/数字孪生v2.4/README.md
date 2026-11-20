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

## v2.4 关键改动

1. **地表三分类（数据层）**
   - 新增 `SoilValue()` / `SandValue()`：两套独立种子的域扭曲 fBm 场，互相咬合；
     土壤偏中高地（+0.10 高程项），沙地偏低地（−0.12 高程项）。
   - `ComputeSurfaceCuts()` 用**陆地顶点分位数**定阈值：土壤取 75 分位（前 25%），
     剩余陆地中沙地取 2/3 分位（= 全陆地 25%），余下 50% 为草地；
     不写死阈值，面积比例天然达标（实测 24.9 / 25.0 / 50.1）。
   - `SurfaceWeights()` 用 ±0.02 的软边做过渡，避免生硬边界。
   - 树的门禁从旧的 `BiomeValue` 改为 `IsGrassGround()`，沙地/土壤上不长树。
2. **调色板**
   - 草地更亮更饱和：`GrassLight (0.54,0.86,0.31)`、`GrassDark (0.32,0.70,0.22)`；
   - 新增 `SandPatch (0.97,0.88,0.60)` 作为内陆沙地，沙滩 `Sand (1.0,0.93,0.66)`；
   - 土壤加深偏褐：`SoilBrown (0.72,0.58,0.35)`、`BareEarth (0.88,0.74,0.46)`，与沙地拉开差异。
3. **大气**
   - `shellIntensity 1.15 → 1.40`、`glowWidth 0.40 → 0.55`、`glowPower 2.2 → 1.9`；
   - `dayColor` 更青蓝、`zenith/horizon/haze` 更亮；
   - 天空穹顶高度随半径缩放（`radius * 0.6`），4km 版不会出现天空过于贴地。
4. **双尺度出图**
   - 4km 用 8 级细分维持 8.2m 顶点间距，代价是 4× 顶点与约 4× 地形生成 CPU 时间；
   - 湖泊/山脉/树木仍按绝对米制尺寸，4km 版相对更小、陆地更开阔（已知差异，见 art README）。

## 注意

- 本目录是**快照**，实际运行以 Unity 工程内文件为准。
- 海底波长必须 ≥300m；所有湿顶点必须低于 `waterLevel`。
- **版本号变更必须经用户审核，不得自行递增。**
