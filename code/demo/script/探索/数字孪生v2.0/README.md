# 数字孪生 v2.0 脚本快照（2026-11-19）

对应 Unity 工程：`code/demo/stellar-era-works-demo`

| 文件 | 职责 |
|------|------|
| `ProceduralPlanet.cs` | 程序化星球：球面高度场 `Elevation[]`、顶点色、海底分层/海岭/海沟、湖泊深度上限、森林、可挖可堆（`ApplyHeightDelta`） |
| `SetupPlanetTerrainDemo.cs` | 场景/材质/光照/水体参数一键搭建（Demo4） |
| `PlanetTerrainCapture.cs` | 六视图 + 岸线/浅水/深海/挖掘特写批量截图 |
| `PlanetTerrainHud.cs` | 运行时 HUD（地形编辑/挖掘演示） |
| `Shaders/VertexColorLit.shader` | 地表：逐像素岸线 SDF、沙带、焦散、海床分带、坡度岩石、顶点 AO |
| `Shaders/PlanetWater.shader` | 水体：Beer–Lambert 吸收、深度 alpha、波纹法线、太阳高光、岸线泡沫 |

## v2.0 关键改动

1. 海底从「4m 光滑碗」改为「浅滩 → 大陆架 → 海盆 → 海岭/海沟」，最深约 180m。
2. 湖泊单独限深（湖心 7m / 湖边 1m），不套用海洋分层。
3. 水体改为分通道吸收驱动 alpha，并加入波纹法线与太阳高光。
4. 海床顶点色按真实深度分带（沙底 → 浅海 → 深海），并叠加焦散。

## 注意

- 本目录是**快照**，实际运行以 Unity 工程内文件为准；改完记得同步。
- 海底波长必须 ≥300m（顶点间距 8.8m，更细会出现尖刺）。
- 所有湿顶点必须低于 `waterLevel`。
