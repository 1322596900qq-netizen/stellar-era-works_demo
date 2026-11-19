# 数字孪生 v1.0 · Unity 运行时地形（脚本快照）

本目录是 v1.0 交付时的脚本快照，实际运行代码在 `code/demo/stellar-era-works-demo/Assets` 下。

| 文件 | 实际路径 | 作用 |
|------|----------|------|
| `ProceduralPlanet.cs` | `Assets/Scripts/Planet/ProceduralPlanet.cs` | Icosphere 地形生成：FBM 高度场、水陆阈值、海底、顶点色、森林簇与树木合并网格、`ApplyHeightDelta`/`RebuildLandMesh` |
| `SetupPlanetTerrainDemo.cs` | `Assets/Editor/SetupPlanetTerrainDemo.cs` | 生成 Demo4 场景与材质（地形/水/树）、设置光照与相机 |
| `PlanetTerrainCapture.cs` | `Assets/Editor/PlanetTerrainCapture.cs` | Editor 批处理六视图截图 |
| `PlanetTerrainHud.cs` | `Assets/Scripts/UI/PlanetTerrainHud.cs` | Demo4 运行时信息面板 |

复盘见 `docs/探索/数字孪生/v1.0/20261119-数字孪生v1.0-失败与成功复盘.md`。
