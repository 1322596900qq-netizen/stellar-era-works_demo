# 数字孪生 v3.9 代码快照（草原三档 + 覆盖全部青色 + 矿脉无草）

> v3.9.2 修订（2026-11-22）：实机 66.8m 看不见草、100m 以上模糊草也看不见，已修复：
> 屏幕密度封顶只在 ≥95m 生效（低空保留满密度详细草）、`farFlat` 收敛 0.62→0.18、
> 远景带压暗、近/远预算 0.58/0.42、100m 抽稀下限 0.42；基准新增 `ShotNadir` 实机视角截图验收。
> 详见 `docs/问题修复及反思/20261122-v3.9实际游玩看不见草.md`。

本目录是 2026-11-22 v3.9 迭代的代码快照，运行时以 `Assets` 下同名文件为准。
本轮改星球草场（`GrassManager` + 草叶着色器 + 基准工具）与地表采样（`PlanetManager` 矿脉排除）。

## 本版改动

1. **三档草地（不抽稀、只降三角形）**
   - `planetHeight = 450m`：≥450m 不画草叶，铺满感交给地表草地毯。
   - 450~100m：所有环带恒为 1 个三角形，**不剔除、不抽稀**，必须看得出草；风摆 `_WindScale` 0→1。
   - <100m：启用圆环——圆内 3 个三角形（详细）、圆外 1 个，100~110m 为 10m 窄混合带。

2. **取消亚像素剔除（v3.9 关键修复）**
   - 删除 `bladeMinPixels` / `_ScreenCull` / `_BladeMinPixels`。200~450m 不再因为亚像素被整片剔除，
     248m 等高度稳定可见草叶。
   - 远景颜色收敛改为 `farFlat = saturate(1 - (hPx - 1) / 7) * 0.62`，外围模糊草不至于过淡。

3. **覆盖全部青色地面：双采样贴图**
   - 近贴图 `patchSize = 720m`（±360m，512²，约 1.4m/px）。
   - 新增远贴图 `farPatchSize = 2000m`（±1000m，512²，约 3.9m/px），近贴图 UV 越界时改查远贴图，
     消除 360m 处“草突然没了”的硬圆边。
   - 远景贴图未构建好时（`_FarPatchSize <= 0`）整根不画，避免插到错误高度。

4. **屏幕密度封顶，消除 100m 以上暗核圆盘 / 靶心**
   - 近景带（`trisNear>1`）每格草叶数取 `min(b.perCell, capPerCell)`，
     `capPerCell = round(1.48 * dRef² / d² * cellSize² * dens)`（`dRef = sqrt(alt² + 90²)`）。
   - 高高度时近景带被压到与 60~120m 带相同的屏幕密度，密度曲线平滑过渡；
     贴地时上限远高于原密度、不生效，近处仍是完整密度的详细草。

5. **100m 抽稀兜底**
   - `nearDensity = lerp(0.5, 1, clamp01((100 - CameraHeight) / 40))`：100m 附近近景带抽稀一半，
     降到 60m 补满。本机实测全部 <2ms，暂不需要触发，保留为低端 GPU 开关。

6. **新增 340~600m / 600~1000m 两个远景带 + 可见距离裁剪**
   - `dMax = VisibleGroundDistance(...)`，只提交 `inner < dMax` 的环带，
     避免看向地平线时白画大量屏幕外三角形。

7. **矿脉无草（PlanetManager）**
   - `SampleGround`：按 `smoothstep(0.35, 0.72, ore)` 把草地遮罩压到 0。
   - `IsGrassVertex`：`_oreMask >= 0.53` 的顶点直接返回 false。
   - 与地表着色器矿脉高亮共用阈值，矿山矿脉区域不再长草。

## 设计文档

- `docs/代码设计/08-草原与星球缩放.md`（v3.9：三档规则、双贴图、环带表、屏幕密度封顶、各视角 GPU 实测与 2ms 结论）
- `docs/问题修复及反思/20261122-v3.8.3草地分档理解纠偏.md`（本轮理解纠偏反思）

## 对应快照文件

| 文件 | 作用 |
|---|---|
| `Manager/Grass/GrassManager.cs` | 三档、圆环门控、屏幕密度封顶、双贴图请求/上传、可见距离裁剪、统计 |
| `Manager/Grass/GrassBenchmarkTool.cs` | `-grassbench` GPU 基准与多档截图（400/300/248/150/100/53/2m） |
| `Manager/Planet/PlanetManager.cs` | 地表采样、矿脉排除（`SampleGround` / `IsGrassVertex`） |
| `Shaders/GrassBladeCommon.cginc` | 叶宽比例、双贴图采样、`hPx` 颜色收敛（不剔除）、风摆渐入 |
| `Editor/BuildPlayerTool.cs` | 打开 `enableFrameTimingStats`，供 `FrameTimingManager` 采集 GPU 时间 |

Demo4 场景参数：`planetHeight 450`、`planetDetailHeight 100`、`ringBlendHeight 10`、`planetFadeOut 60`、
`patchSize 720`、`patchTextureSize 512`、`farPatchSize 2000`、`farPatchTextureSize 512`、
`maxTriangles 950000`、`widthRatio 0.085`。

## 实测结论（GTX 1050 / 1920×1080 / VSync off / MSAA off）

| 视角 | 草叶数 | 三角形数 | 相对基线 | 是否超 2ms |
|---|---|---|---|---|
| 400m 远景模糊 | 302,114 | 302,114 | 1.093ms | 否 |
| 300m 远景模糊 | 302,564 | 302,564 | 0.667ms | 否 |
| 248m 远景模糊 | 303,896 | 303,896 | 0.813ms | 否 |
| 150m 远景模糊 | 308,910 | 308,910 | 1.235ms | 否 |
| 100m 近景临界 | 301,530 | 337,305 | 1.204ms | 否 |
| 53m 近景圆环 | 326,397 | 493,191 | 0.495ms | 否 |
| 2m 贴地 20° | 444,945 | 848,835 | 0.688ms | 否 |

全部视角草净开销 <2ms；100m 近景三角形由 214k 降到 72k、53m 圆环由 606k 降到 250k，画面中心暗核/靶心消失。

## 已知遗留（本版未处理）

- 100m 临界视角 `trisPerBlade = 2`（3→1 的过渡点），属于圆环启用的窄混合带，属预期行为。
- 基准工具使用 `lockPatchDirection` 正视草场，圆环会在画面中心呈现；正式游玩草场跟随相机星下点，
  圆环中心自然落在画面下方。
