# 数字孪生 v2.4 · 2km

与 `../4km` 共用同一份代码，仅参数不同：

- `planet.radius = 1000f`（直径 2km）
- `planet.subdivisions = 7` → 163,842 顶点，顶点间距 ≈8.2m
- 大气 `skyHeight = radius * 0.6 = 600m`
- 出图批次：`PlanetTerrainCapture.CaptureAll2km`
- 实测地表配比：草地 50.1% / 沙地 24.9% / 土壤 25.0%（陆地 113,628 顶点）

代码文件见上级目录。
