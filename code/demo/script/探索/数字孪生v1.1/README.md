# 数字孪生 v1.1 · 脚本快照

v1.1 在 v1.0 基础上加：真实光影/阴影、顶点 AO、深度渐变半透水体、可挖填演示。
实际运行代码在 `code/demo/stellar-era-works-demo/Assets` 下。

| 文件 | 实际路径 | 作用 |
|------|----------|------|
| `ProceduralPlanet.cs` | `Assets/Scripts/Planet/ProceduralPlanet.cs` | 地形生成；新增顶点 AO、海底蓝移、`_soil[]` 挖填痕迹、挖方陡剖面 |
| `SetupPlanetTerrainDemo.cs` | `Assets/Editor/SetupPlanetTerrainDemo.cs` | 环境光 0.26 / 主光 1.05 / `shadowDistance 3200` / 雾 / 水体材质参数 |
| `PlanetTerrainCapture.cs` | `Assets/Editor/PlanetTerrainCapture.cs` | 六视图 + 浅水特写 + 挖坑演示（局部切平面斜视相机） |
| `PlanetTerrainHud.cs` | `Assets/Scripts/UI/PlanetTerrainHud.cs` | Demo4 信息面板 |
| `Shaders/PlanetWater.shader` | `Assets/Shaders/PlanetWater.shader` | 深度渐变态、热带青蓝、太阳高光 |
| `Shaders/VertexColorLit.shader` | `Assets/Shaders/VertexColorLit.shader` | 顶点色地形着色 |

方案与结果：`docs/可行性方案/探索/数字孪生/v1.1/20261119-数字孪生v1.1-3D光影与水体-方案.md`
