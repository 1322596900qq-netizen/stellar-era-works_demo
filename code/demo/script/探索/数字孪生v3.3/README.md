# 数字孪生 v3.3 代码快照（4km 星球草地世界锚定 + 缩放卡顿修复）

本目录是 2026-11-21 v3.3 迭代的代码快照，运行时以 `Assets` 下同名文件为准。
对应提交：`aa6de52 feat: Demo4 草地世界锚定与缩放卡顿修复（异步贴图重建 + 环带交叉淡入）`

## 本版改动

1. **草场改成世界经纬网格锚定**
   - `GrassBladeCommon.cginc`：叶片挂在固定世界经纬网格的格索引上，
     `_CellCam` 传 `(lonIdx, latIdx, cosBand, 0)`；格子位置只与世界坐标有关。
   - 修复「相机平移时地面在走、草留在原地」的脱节问题（旧实现把草撒在相机切平面上）。

2. **环带边界交叉淡入**
   - 新增 `_BandFade`，`bandFade = smoothstep` 内外双向淡出，
     用 `hash11(bf) > bandFade` 概率剔除，避免走动时边界整批换草导致闪跳。
   - CPU 每带下发 `_BandFade = clamp(max(2*cellSize, 0.10*outer), 0.5, 40)`。

3. **缩放卡 1 秒**
   - 根因：160² 采样贴图 `BuildPatchData` 在主线程同步跑 25600 次 `SampleGround`，
     `FindNearestVertex` 的顶点哈希格子只有 48³，单次重建 400~800ms。
   - 改法：`Task.Run` + `Parallel.For` 后台构建，主线程只 `SetPixels32/Apply`；
     顶点哈希 `VHGrid 48→144` 并在后台建表；同一时刻只跑一个重建任务，
     草场中心位移超过 `patchSize*0.10` 才触发。
   - 实测：修复前逐帧 838/513/435/548ms → 修复后仅首帧暖机 140ms，`build=14.7~25.3ms`。

4. **`SampleGround` 贪心环带**
   - `GrassField` 增加 `Band` 表（cellSize/inner/outer/side/perCell），
     建筑级/城市级各四带；`patchSize = max(60, 2*radius)`。

## 出图入口

- 诊断：`PlanetGrassCapture.DiagZoom`（逐帧计时，产物是日志）
- 对照图：`Build/diag_grass/anchor_0m|2m|6m.png`、`look_flat.png`、`shore_30m.png`
- 归档：`art/探索/数字孪生v3.3/4km/`

## 对应快照文件

| 文件 | 作用 |
|---|---|
| `GrassField.cs` | 世界锚定环带、异步采样贴图、四层 LOD |
| `GrassBladeCommon.cginc` | 经纬格叶片生成、环带交叉淡入、水位裁剪前的版本 |
| `ProceduralPlanet.cs` | 地形数据、顶点哈希、`SampleGround` |
| `PlanetZoomProfile.cs` | 相机高度曲线（本版仍是 nearAltitudeRatio=0.055，v3.4 才降到 0.0008） |
| `PlanetGrassCapture.cs` | DiagZoom / DiagDemoView 诊断入口 |
| `Demo4PlanetTerrain.unity` | 4km 星球场景（本版 planetHeight=7） |
