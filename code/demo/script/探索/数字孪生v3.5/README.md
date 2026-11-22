# 数字孪生 v3.5 代码快照（山体轮廓自然化 · 噪声收敛版）

本目录是 2026-11-22 v3.5 迭代的代码快照，运行时以 `Assets` 下同名文件为准。
本轮只改山体形态；Demo4 场景的 `naturalTerrainMix` 保持 `1`（湖岸未改）。

## 本版改动

1. **山体不再是正圆锥（假山感的根因）**
   - `PlanetManager.MountainHeight` 保留旧的径向公式作为基线，新增
     `NaturalMountainHeight` 并按 `naturalTerrainMix` 混合。
   - 山脚轮廓：两层噪声调制有效半径（主瓣波长 ≈ 1.25×基础半径、碎边 ≈ 0.5×），
     再沿一条确定性主轴轻微拉长，轮廓变成有走向的不规则闭合曲线。
   - 山脊：ridged 噪声 `1 - |2fbm - 1|` 产生浅脊线与次峰，峰顶不再是绝对对称尖点。
   - 振幅调制：低频噪声让山体一侧略陡、一侧略缓。
   - 外裙：山脚外再留 55% 半径的缓坡，`q = 1` 处严格收敛到 0，与原地形连续。

2. **噪声幅度收敛到 40%（用户审核反馈）**
   - 首版所有噪声项幅度为 1.0，用户审核认为与整体卡通画风不符、「噪声太多」。
   - 新增 `const float MountainNoiseGain = 0.4f`，只缩放「偏离 1 的噪声量」：
     - 轮廓 `lobe` 噪声项 ×0.4，`clamp` 收窄到 0.80~1.20；
     - 山脊高度系数 `0.96 + 0.4 × 0.24 × (ridge - 0.5)`；
     - 低频振幅 `1 + 0.4 × 0.30 × (fbm - 0.5)`。
   - 径向剖面、外裙、肩部形状不变，只把细碎噪点收掉。

3. **湖岸：本轮不改**
   - 按用户「湖泊先不改」的要求，`ApplyLakes` / `LakeDepthCap` 恢复 v3.4 的常数频率
     `0.78 + 0.44 * Fbm(d * 11f, ...)`，`naturalTerrainMix` 只作用于山体。
   - 首版的 `LakeOutlineFreq` / `LakeWobble` / `LakeDirections` 已删除。

4. **开关**
   - `[Range(0,1)] public float naturalTerrainMix = 0f`。
   - `0` = v3.4 原样（正圆锥山体）；`1` = 本版自然形态（40% 噪声）。
   - `Demo4PlanetTerrain.unity` 为 `naturalTerrainMix: 1`。

5. **出图入口**
   - `PlanetGrassCapture.CaptureV35`：同一机位把 `naturalTerrainMix` 0 / 1 各拍一张，
     另外补近景、山脚与星球级远景（湖岸出图已移除）。
   - 产物目录：`art/探索/数字孪生v3.5/4km`。

## 设计文档

`docs/代码设计/11-山体与湖岸轮廓的自然化.md`
（根因反思、噪声频率换算规则 `k = 2πR / λ`、公式、参数、验收与遗留问题）

## 对应快照文件

| 文件 | 作用 |
|---|---|
| `PlanetManager.cs` | `MountainHeight` / `NaturalMountainHeight` / `MountainNoiseGain` / `FreqForWavelength` / `naturalTerrainMix` |
| `PlanetGrassCapture.cs` | `CaptureV35` / `ShootAerial` / `ShootFoot` / `FindMountainPeak` / `FindDownhillTangent` |
| `Demo4PlanetTerrain.unity` | 4km 星球场景（`naturalTerrainMix: 1`） |

其余文件与 v3.4 快照一致（`GrassManager.cs`、`CelestialBody.cs`、`AtmosphereManager.cs`、着色器等），本版未改。

## 已知遗留（本版未处理）

- 草遮罩不含坡度/高程：山坡仍被草覆盖，近看是「绿山包」，不是裸岩山体。
- 9.4m 顶点间距：山脊近看有面片感。
- 树木落点仍走解析高程，未走三角面插值。
- 湖岸仍是正圆：按用户要求本轮不改，规则与改法记录在设计文档第一节第 4 条。
