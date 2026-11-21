# 数字孪生 v3.2 代码快照（4km 星球草地高度 + 风场可行性）

本目录是 2026-11-21 v3.2 迭代的代码快照，运行时以 `Assets` 下的同名文件为准。

## 本版改动

1. **草高随机化**
   - `GrassBladeCommon.cginc`：`h = _HeightMax * lerp(0.70, 1.0, hash11(...))`
   - 最高与最低相差 30%，不再出现“整齐切面”。

2. **富饶土壤 +30%**
   - `ProceduralPlanet.cs`：数据层新增 `Fertility[]` / `GroundSample.fertility`
     （不干旱 × 低海拔冲积平原 × 中尺度斑块噪声），UI 不展示。
   - `GrassField.cs`：`BuildPatchTexture` 把富饶度写进 patch 贴图 **B 通道**。
   - 着色器：`h *= (1 + 0.30 * hm.b)`。

3. **草原边界渐矮，且不低于 -30%**
   - 着色器：`edgeH = lerp(0.70, 1.0, smoothstep(0.55, 1.0, hm.g))`
   - 原来的随机剔除（`hm.g < hash`）保留，负责“逐渐稀疏”。

4. **风场（球面）**
   - `PlanetWindVector`：按地球三圈环流分带
     0~30° 信风（自东向西）/ 30~60° 西风（自西向东）/ 60~90° 极地东风（自东向西）。
   - 周期：信风 12s、西风 15s、极地 18s；同一带内按经度再乘 1.0~1.55（下限 12s）。
   - 峰值倾角 10~15°（`tan` 直接写进 `_WindStrength`）。
   - 位移改为世界切向，不再随每根草的 yaw 乱转。
   - `_GrassTime` 由 C# 下发，出视频时逐帧固定步长（450 帧 = 15s，与渲染耗时无关）。

5. **修复：球面草地宽度为 0**
   - v3.1 重构后 `EmitPlanet` 没有下发 `_WidthScale`，默认 0 → 星球模式草叶
     三角形退化，画面里只剩地表颜色。v3.1 只出平原图，所以没有暴露。
   - 本版在 `EmitPlanet` 里补 `cb.SetGlobalFloat(WidthScaleId, 1f)`。

## 出图入口

- 静帧：`PlanetGrassCapture.CaptureV32Stills`
- 静帧 + 15s 风场视频：`PlanetGrassCapture.CaptureV32`
- 性能：`BuildPlanetGrassPlayer.RunBatch` 打包，再运行
  `Build/PlanetGrass/PlanetGrass.exe -grassbench`

## 对应快照文件

| 文件 | 作用 |
|---|---|
| `GrassBladeCommon.cginc` | 草叶顶点生成、草高、风场、光照、草簇 |
| `GrassField.cs` | 四层 LOD、patch 贴图（R 高程 / G 遮罩 / B 富饶度）、风场时间 |
| `ProceduralPlanet.cs` | 地形数据、草地遮罩、富饶度 `Fertility` |
| `GrassBenchmark.cs` | 星球模式 GPU 基准（相机接管 + 球面摆位） |
| `PlanetGrassCapture.cs` | v3.2 出图与视频 |
| `BuildPlanetGrassPlayer.cs` | 4km 星球基准播放器打包 |
| `Demo4PlanetTerrain.unity` | 4km 星球场景（风强 0.24） |
