# 四大陆星球 v5.0 · Demo6 定稿代码

> 2026-11-23　状态：**定稿（v5.0 快照）**　对应 `art/定稿/四大陆星球v5.0`
> 运行工程：`code/demo/stellar-era-works-demo`　场景：`Assets/Scenes/Demo6PlanetTerrain.unity`
>
> **v6.1 更新（2026-11-24）**：森林改群落制数据层——每大陆 4 片森林（×4 大陆 = 16 片），
> 一片林 2~3 个树种（油松+蒙古栎+白桦等六个群落），林外另有 160 簇零散小树；树量 16000（实测落位 7921）。
> 树系统细节见 `docs/代码设计/21-森林与树种分布v6.0.md`。本文档其余参数（地形、大气、海洋）仍为当前值；

## 文件

| 文件 | 说明 |
|------|------|
| `PlanetManager.cs` | 地形/资源/水体/树木生成；含 `useFourContinentLayout` 四洲分支、洲间深槽、按半径缩放的山湖与树量 |
| `AtmosphereManager.cs` | 连续大气穹顶（与 Demo4 同一套）；Demo6 序列化参数完全沿用 Demo4 |
| `SetupDemo6Planet.cs` | 复制 Demo4 → Demo6，写入 v5 参数并注册 Build Settings；保留场景 `.meta` GUID |
| `PlanetV5Capture.cs` | 4km/6km 六视图 + 资源六视图出图；不再覆盖大气参数 |
| `DemoMenuPage.cs` | 主菜单新增「Demo6 · 四大陆 6km 星球」入口 |
| `Demo6PlanetTerrain.unity` | 6km 场景定稿（radius 3000、树 16000 / 每大陆 4 林斑 / 岸线 165m；v6.1 值） |

## 关键配置

| 参数 | 值 |
|------|----|
| `radius` | 3000（6km 直径） |
| `subdivisions` | 8 |
| `seed` | 20261123 |
| `waterFraction` | 0.50 |
| `waterLevel` | −2.6 |
| `useFourContinentLayout` | true |
| 山体 | 8 条，4km 基准高 55–85m / 基半径 150–230m，按半径 ×1.5 |
| 植被 | 16000 棵上限（实测 7921）/ 每大陆 4 片森林 / 岸线留空 165m（v6.1） |
| 相机 | `zoomProfile.planetRadius = 3000`，其余由 `PlanetCameraManager` 自动适配 |

## 表现约定

- **大气与海洋沿用 Demo4**：海深归一化 `0.28`、浅滩色带 `520m`、`AtmosphereManager` 使用 Demo4 序列化值。
- v5 深蓝海洋（`0.16` / `430m`）保留在 `code/demo/script/探索/星球地形重构与资源分布重新设计v5.0`，本定稿未启用。
- 四洲：晨曦（北极 90°）、翡翠（−24°, 25°）、赤铜（−26°, 145°）、霜脊（−32°, 265°）；陆地 51.2%，南极点为开阔大洋。

## 复现

```powershell
$exe = 'D:\Program Files\Tuanjie Hub\2022.3.62t16\Editor\Tuanjie.exe'
Start-Process -FilePath $exe -Wait -PassThru -ArgumentList @(
  '-batchmode','-quit',
  '-projectPath','d:\gitcode\stellar-era-works-2\code\demo\stellar-era-works-demo',
  '-executeMethod','SetupDemo6Planet.RunBatch','-logFile','setup6.log')
```

运行游戏：`code/demo/script/unity/build-run.ps1`，主菜单点「Demo6 · 四大陆 6km 星球」。
