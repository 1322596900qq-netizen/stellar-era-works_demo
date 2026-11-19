# 数字孪生 v1.2 · 脚本快照

v1.2 在 v1.1 基础上解决岸线阶梯/菱形锯齿：几何冲刷 + 逐像素 SDF 着色 + 岸线泡沫。

| 文件 | 实际路径 | 作用 |
|------|----------|------|
| `ProceduralPlanet.cs` | `Assets/Scripts/Planet/ProceduralPlanet.cs` | 新增 `ErodeShores()`（近水 FBM 扰动 + 2 遍局部平滑）；删除逐顶点岸带涂色；水下颜色改按最终高程 |
| `SetupPlanetTerrainDemo.cs` | `Assets/Editor/SetupPlanetTerrainDemo.cs` | 地表 `_Radius/_WaterLevel/_ShoreWidth`；水体泡沫参数 |
| `PlanetTerrainCapture.cs` | `Assets/Editor/PlanetTerrainCapture.cs` | 新增 `closeup_shore`，输出到 `art/探索/数字孪生v1.2` |
| `PlanetTerrainHud.cs` | `Assets/Scripts/UI/PlanetTerrainHud.cs` | Demo4 信息面板 |
| `Shaders/VertexColorLit.shader` | `Assets/Shaders/VertexColorLit.shader` | 逐像素岸线 SDF、噪声扭曲、沙滩带、浅水染色 |
| `Shaders/PlanetWater.shader` | `Assets/Shaders/PlanetWater.shader` | 屏幕空间泡沫带 + 低频噪声 |

方案：`docs/可行性方案/探索/数字孪生/v1.2/20261119-数字孪生v1.2-岸线圆润方案.md`
