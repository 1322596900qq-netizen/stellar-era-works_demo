# 数字孪生 v3.0 脚本快照（2026-11-21）

对应 Unity 工程：`code/demo/stellar-era-works-demo`
版本基线：v2.4（沙/土/草三分 + 大气增强）→ v3.0（4km 星球草地生物群系 + 唯一连续大气）。
**v2.4 及更早目录保留原样，未覆盖。**

## 为什么这个版本没有 Python 脚本

v1.0/v1.1 的 Python 生成 `.bin` 再导入 Unity 的管线已废弃。
从 v2.0 起，地形、水体、大气、草地全部是 **Unity C# 运行时程序化生成**，
因此 v3.0 的"代码"就是下面这些 `.cs` / `.shader`，源文件在 Unity 工程的 `Assets/` 下，
本目录是它们的**版本快照**。此前只归档了 art 与 docs、漏了本目录，现已补齐。

## 文件职责

| 文件 | Unity 路径 | 职责 |
|------|------------|------|
| `ProceduralPlanet.cs` | `Assets/Scripts/Planet/` | 程序化星球：高度场、海床分层、地表三分类、森林；v3.0 新增 `SampleGround`（高程/草地遮罩/离岸距离）、`TreeCount` |
| `CelestialBody.cs` | `Assets/Scripts/Planet/` | 天体基类，细分 8 级 / 半径 2000m |
| `PlanetAtmosphere.cs` | `Assets/Scripts/Planet/` | 大气组件：只创建跟随相机的 `SkyDome`，每帧下发行星/太阳/厚度参数 |
| `SkyDome.shader` | `Assets/Shaders/` | **唯一连续大气**：视线求交 + 8 段指数密度积分 + 顶部渐隐窗 + 太阳明暗 |
| `GrassField.cs` | `Assets/Scripts/Grass/` | 星球模式草地：四层 LOD（建筑/城市/大陆/星球级）、环形密度表、只长在草地生物群系 |
| `GrassBlade.shader` | `Assets/Shaders/` | 草叶：顶点着色器生成三角形、风摆、根/尖渐变、远景淡出 |
| `GrassBenchmark.cs` | `Assets/Scripts/Grass/` | 三角形预算与帧耗时基准（GTX 1650 上限约 80 万三角形） |
| `PlanetWater.shader` | `Assets/Shaders/` | 水体：分通道吸收、浅水提亮、波纹、泡沫 |
| `VertexColorLit.shader` | `Assets/Shaders/` | 地表：岸线 SDF、沙带、海床分带、焦散、坡度岩石、顶点 AO |
| `PlanetGrassCapture.cs` | `Assets/Editor/` | v3.0 出图唯一入口：六图 + 300 帧缩放视频，`Shoot()` 强制刷新大气并做像素断言 |
| `SetupPlanetTerrainDemo.cs` | `Assets/Editor/` | 场景/材质/光照/大气参数一键搭建（含 `glowWidth 0.09`、`densityScaleHeight 0.20`） |

## 关键参数

| 项 | 值 |
|----|----|
| 星球半径 / 细分 | 2000m / 8 级（顶点间距 ≈8.2m） |
| 大气几何厚度 | `glowWidth = 0.09R` = 180m |
| 密度标高 | `densityScaleHeight = 0.20` → H = 36m |
| 顶部渐隐窗 | `taper = 1 - smoothstep(0.35, 1, h/Δ)`（禁止硬截断） |
| 草地 LOD | 星球级 ≥900m 不画 / 大陆 70~900m / 城市 7~70m / 建筑 <7m |
| 草地三角形上限 | 800,000 |

大气最终方案见 `docs/可行性方案/探索/数字孪生/20261121-大气层渲染方案-定稿.md`。

## 出图

```powershell
$p="d:\gitcode\stellar-era-works\code\demo\stellar-era-works-demo"
if (Test-Path "$p\Temp\UnityLockfile") { Remove-Item "$p\Temp\UnityLockfile" -Force }
Start-Process -FilePath "D:\Program Files\Tuanjie Hub\2022.3.62t16\Editor\Tuanjie.exe" `
  -ArgumentList "-batchmode","-quit","-projectPath",$p,"-executeMethod","PlanetGrassCapture.CaptureAll","-logFile","$p\Build\v3capture.log" -Wait
```

输出：`art/探索/数字孪生v3.0/4km/`（六张 PNG + 300 帧）；视频用 ffmpeg 由帧序列合成，**mp4 不入库**（`.gitignore` 已全局忽略）。

## 注意

- 本目录是**快照**，实际运行以 Unity 工程内文件为准；改代码请改 `Assets/` 下的源文件，再同步快照。
- 大气禁止拆成两套系统、禁止按相机高度开关、禁止在外球处硬截断。
- **版本号变更必须经用户审核，不得自行递增。**
