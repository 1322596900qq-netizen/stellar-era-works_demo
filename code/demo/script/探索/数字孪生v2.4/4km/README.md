# 数字孪生 v2.4 · 4km

与 `../2km` 共用同一份代码，仅参数不同：

- `planet.radius = 2000f`（直径 4km）
- `planet.subdivisions = 8` → 655,362 顶点，顶点间距 ≈8.2m（与 2km 版一致）
- 大气 `skyHeight = radius * 0.6 = 1200m`
- 出图批次：`PlanetTerrainCapture.CaptureAll4km`
- 实测地表配比：草地 50.1% / 沙地 24.9% / 土壤 25.0%（陆地 443,658 顶点）
- 地形生成耗时约 4×（`ApplyRelief` 13.4s、`ComputeSurfaceCuts` 16.1s，仅批处理出图成本）

代码文件见上级目录。
