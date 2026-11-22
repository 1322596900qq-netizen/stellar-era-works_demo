# 数字孪生 v3.8 代码快照（草原分档 + 远景叶形修复）

本目录是 2026-11-22 v3.8 / v3.8.2 迭代的代码快照，运行时以 `Assets` 下同名文件为准。
本轮只改星球草场（`GrassManager` + 草叶着色器 + 基准工具 + 打包开关），未改相机与地形。

## 本版改动

1. **草场三档（需求 1、2、3）**
   - `planetHeight = 450m`：≥450m 不画草叶，铺满感交给地表草地毯。
   - `planetDetailHeight = 100m`：450~100m 为「远景模糊级」，100m 以下为「近景详细级」。
   - `detail = smoothstep(inverseLerp(450, 100, h))` 连续插值：每根草 1→3 个三角形（不抽稀，只降三角形），
     风摆 `_WindScale` 0→1 渐入。
   - 环带：近景 5 带 0~60m，模糊层 3 带 60~340m（每根恒 1 三角形）。

2. **远景叶形修复（v3.8.1）**
   - 删除“最小像素宽度”夹取，叶宽严格 = 高度 × `widthRatio`；`widthRatio` 0.06→0.085（顶角约 9.7°）。
   - 远景三带 `widthBoost` 16/24/32 全部回到 1，删除 `blurWidthBoost`。

3. **300~400m 黑白噪点环修复（v3.8.2）**
   - 新增 `_ScreenCull` / `_BladeMinPixels` / `_FlatColor`：按叶片屏幕高度 `hPx = h / (dcam * _PixelSize)`，
     1~8 像素时颜色向地表草色收敛，低于 `bladeMinPixels`（1.2px）直接不画。
   - 剔除只在主渲染 Pass 生效（阴影 Pass 的 `_WorldSpaceCameraPos` 是光源相机）。

4. **GPU 基准工具**
   - `GrassBenchmarkTool` 移到运行时目录，`-grassbench` 自动进入 Demo4、锁定同一块草场，
     采集 600m 基线 / 400m / 100m / 贴地 2m 的 `gpuFrameTime`，并截 400m / 300m / 53m / 贴地四张图。
   - `BuildPlayerTool` 打开 `PlayerSettings.enableFrameTimingStats`。

## 设计文档

- `docs/代码设计/08-草原与星球缩放.md`（v3.8.2：分档参数、叶形规则、环带表、三角形总量、三视角 GPU 实测与 2ms 结论）

## 对应快照文件

| 文件 | 作用 |
|---|---|
| `Manager/Grass/GrassManager.cs` | 三档切换、环带预算、`_ScreenCull/_BladeMinPixels/_FlatColor` 下发、统计 |
| `Manager/Grass/GrassBenchmarkTool.cs` | `-grassbench` GPU 基准与多档截图 |
| `Shaders/GrassBladeCommon.cginc` | 叶宽比例、`hPx` 收敛、亚像素剔除、风摆渐入 |
| `Editor/BuildPlayerTool.cs` | 打开 `enableFrameTimingStats`，供 `FrameTimingManager` 采集 GPU 时间 |

Demo4 场景参数：`planetHeight 450`、`planetFadeOut 60`、`patchSize 720`、`patchTextureSize 512`、
`maxTriangles 950000`、`widthRatio 0.085`。

## 实测结论（GTX 1050 / 1920×1080 / VSync off / MSAA off）

| 视角 | 相对基线 | 是否超 2ms |
|---|---|---|
| 400m 远景模糊 | 1.928ms | 否 |
| 100m 近景临界 | 3.286ms | 是（947k 三角形全屏，最坏情况） |
| 2m 贴地 20° | 1.035ms | 否 |

## 已知遗留（本版未处理）

- 53m 高度、俯角较陡时，0~40m 近景带与 60m 外模糊层的密度落差会读成一个略深的圆形草斑。
- 远景亚像素叶片被剔除后，450~250m 区间的“草”完全由地表草地毯呈现，不再有单根草叶几何。
