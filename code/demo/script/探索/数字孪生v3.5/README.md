# 数字孪生 v3.5 代码快照（山体与湖岸轮廓自然化）

本目录是 2026-11-22 v3.5 迭代的代码快照，运行时以 `Assets` 下同名文件为准。
本轮只改地形形态；2026-11-22 用户审核通过后已把 Demo4 场景的 `naturalTerrainMix` 改为 1 并打包验证。

## 本版改动

1. **山体不再是正圆锥（假山感的根因）**
   - `PlanetManager.MountainHeight` 保留旧的径向公式作为基线，新增
     `NaturalMountainHeight` 并按 `naturalTerrainMix` 混合。
   - 山脚轮廓：两层噪声调制有效半径（主瓣波长 ≈ 1.25×基础半径、碎边 ≈ 0.5×），
     再沿一条确定性主轴拉长 22%，轮廓变成 5~8 瓣、有走向的不规则闭合曲线。
   - 山脊：ridged 噪声 `1 - |2fbm - 1|` 产生放射状脊线与次峰，峰顶不再是孤立尖点。
   - 振幅调制：低频噪声让山体一侧陡、一侧缓。
   - 外裙：山脚外再留 55% 半径的缓坡，`q = 1` 处严格收敛到 0，与原地形连续。

2. **湖岸不再被常数频率抹成正圆**
   - 旧代码 `Fbm(d * 11f, ...)` 的波长约 1.14km，而湖半径只有 78~235m，
     噪声在整片湖面上近似常数 → 湖岸是正圆。
   - 新增 `LakeOutlineFreq(r) = 2πR / max(20, 0.8r)`，按湖半径换算频率；
     `LakeWobble` 统一供 `ApplyLakes` 与 `LakeDepthCap` 使用。

3. **开关：审核后已接入 Demo4**
   - 新增 `[Range(0,1)] public float naturalTerrainMix = 0f`。
   - `0` = v3.4 原样（正圆山体 + 正圆湖岸）；`1` = 本版自然形态。
   - 用户审核通过后，`Demo4PlanetTerrain.unity` 已写入 `naturalTerrainMix: 1`。

4. **出图入口**
   - `PlanetGrassCapture.CaptureV35`：同一机位把 `naturalTerrainMix` 0 / 1 各拍一张，
     另外补斜视、山脚、星球级远景与湖岸。
   - 产物目录：`art/探索/数字孪生v3.5/4km`。

## 设计文档

`docs/代码设计/11-山体与湖岸轮廓的自然化.md`
（根因反思、噪声频率换算规则 `k = 2πR / λ`、公式、参数、验收与遗留问题）

## 对应快照文件

| 文件 | 作用 |
|---|---|
| `PlanetManager.cs` | `MountainHeight` / `NaturalMountainHeight` / `FreqForWavelength` / `LakeWobble` / `LakeOutlineFreq` / `naturalTerrainMix` |
| `PlanetGrassCapture.cs` | `CaptureV35` / `ShootAerial` / `ShootFoot` / `FindMountainPeak` / `FindDownhillTangent` |
| `Demo4PlanetTerrain.unity` | 4km 星球场景（`naturalTerrainMix: 1`） |

其余文件与 v3.4 快照一致（`GrassManager.cs`、`CelestialBody.cs`、`AtmosphereManager.cs`、着色器等），本版未改。

## 已知遗留（本版未处理）

- 草遮罩不含坡度/高程：山坡仍被草覆盖，近看是「绿山包」，不是裸岩山体。
- 9.4m 顶点间距：山脊近看有面片感。
- 树木落点仍走解析高程，未走三角面插值。
