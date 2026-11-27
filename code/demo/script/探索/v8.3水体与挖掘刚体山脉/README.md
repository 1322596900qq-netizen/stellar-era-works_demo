# v8.3 星球水体与 3D 实心 SDF 挖洞（Unity C# 落地）

对应 JS 原型：`water_sdf_sim_v6.0_signed_off.html`（用户已签收版本）→ 本目录为 **1:1 C# 移植**。
设计/避坑文档见 `29-星球水体与3D实心SDF挖洞设计文档.md`，Gemini 原始交接指南见 `reference_js/`。

## 一、文件与 Unity 工程落位

| 本目录 | Unity 工程路径（stellar-era-works-demo） |
|---|---|
| `Core/V83Config.cs` | `Assets/Scripts/Manager/ExcavationV83/Core/` |
| `Core/V83TerrainCore.cs` | 同上 |
| `Core/V83SurfaceNets.cs` | 同上 |
| `Core/V83ShallowWater.cs` | 同上 |
| `Core/V83NavGrid.cs` | 同上 |
| `Simulation/V83Simulation.cs` | `Assets/Scripts/Manager/ExcavationV83/Simulation/` |
| `UnityView/V83Director.cs` | `Assets/Scripts/Manager/ExcavationV83/UnityView/` |
| `Shaders/V83Terrain.shader` | `Assets/Shaders/ExcavationV83/` |
| `Shaders/V83Water.shader` | 同上 |
| `Shaders/V83WaterBall.shader` | 同上 |
| `Editor/ExcavationV83Capture.cs` | `Assets/Editor/` |

依赖 v8.2 的载具视图（不重复交付）：`Assets/Scripts/Manager/ExcavationV82/UnityView/ProceduralMiningVehicles.cs`、`VehicleView`，
以及 FBX 资源 `Assets/Resources/MiningVehicles/{Excavator_Heavy_LOD0, Truck_PickupDump_LOD0, Truck_Mega797F_LOD0}.fbx`。

## 二、CLI 运行（团结 2022.3.62t16，禁止 `-nographics`）

```powershell
# 1) 彩排（只出 5 张诊断图 + 统计日志，不录视频）
& "C:\Program Files\Tuanjie\Hub\Editor\2022.3.62t16\Editor\Tuanjie.exe" -batchmode `
  -projectPath "C:\gitcode\stellar-era-works\code\demo\stellar-era-works-demo" `
  -executeMethod ExcavationV83Capture.Rehearsal `
  -logFile "C:\gitcode\stellar-era-works\temp\v83_rehearsal_editor.log"

# 2) 正式录制（硬岩 + 软土双场景，mp4 + 8 张 PNG + 日志）
& "C:\Program Files\Tuanjie\Hub\Editor\2022.3.62t16\Editor\Tuanjie.exe" -batchmode `
  -projectPath "C:\gitcode\stellar-era-works\code\demo\stellar-era-works-demo" `
  -executeMethod ExcavationV83Capture.Run `
  -excavationOut "C:\gitcode\stellar-era-works\art\探索\v8.3水体与挖掘刚体山脉" `
  -logFile "C:\gitcode\stellar-era-works\temp\v83_full_editor.log"
```

> 编辑器为批处理进程，PowerShell 用 `&` 调用会异步返回；需 `Start-Process -Wait` 或轮询 `temp\v83_full_editor.log` 确认结束。

## 三、录制流程（每场景）

1. `1×` 天空水球 8000m³ 砸向山顶盆地，0.72s 渐进注水（视觉半径 `R=∛(3V/4π)`）
2. `30×` 车队沿走廊 18 片逐斗挖穿（硬岩刚体不塌 / 软土边挖边塌），此阶段水体时间缩放 `0.02×`（近冻结）
3. `1×` 水沿真实洞底 `effFloor` 自动流出，镜头跟到洞口与全景

## 四、实测结果（2026-11-27 录制）

| 指标 | 硬岩 | 软土 |
|---|---|---|
| 挖穿完成 | True（734 视频帧） | True（852 视频帧） |
| 挖方 / 倾倒 | 288 / 288 m³ | 432 / 432 m³ |
| 土方守恒误差 | 0.0000% | 0.0000% |
| 注水量 | 8000 m³ | 8000 m³ |
| 水量守恒误差 | <0.02% | <0.02% |
| 模拟单帧 | 2.28 ms | 1.38 ms |
| 水体单步 | 1.02 ms | 1.06 ms |
| 录制 FPS | 20.8 | 21.0 |
| 卡车最大俯仰 | 38.2° | 38.2° |
| 运行时错误 | 0 | 0 |

## 五、v8.3.1 修复（Gemini v6.2 同步包 + 本地复核）

| 问题 | 根因 | 修复 |
|---|---|---|
| 软土与硬岩同色 | `ApplyMode` 切换模式时未同步 `_IsRock`，且软土色板偏灰 | `ApplyMode` 写入 `_IsRock`；Shader 软土调为暖黄褐，坡度露土阈值按 `_IsRock` 分层 |
| 山顶溢流看不见、像山底漏水 | 水面网格用 4m 粗 `EffFloor` 双线性插值，凸坡弦高比 2m SDF 表面低 0.3~1.2m，薄瀑布被山体遮挡 | 新增 `SampleExactSdfFloorAtWorld()` 按 2m SDF 精确反查水底；水面网格改用该高程 + 恒定抬升 0.20m；山口 21.6m、导流缺口加深至 5.4m |
| 满斗等车死锁隐患 | 装车/等待双阈值 + 4m 格心取整，双方互相踢皮球 | `GetSafeLoadNode` 优先 1 格近邻；14m 内末段平滑直驱接土点；`WaitTruck` 只要主装车 `Loading` 即 Pouring；回退阈值放宽到 15.5m |
| 陡坡水面出现密集锯齿斜线 | 噪声 UV 按逐格流速平移，相邻顶点采样错位叠加成锯齿；抬升量逐顶点随流速变化导致水面自折叠 | 改为全局缓流漂移 + 恒定抬升，`rStr` 上限 0.40→0.30 |

踩坑录已归档至 `问题分析与反思/问题分析与反思_水体与SDF挖洞完整踩坑录_v6.2.md`，定稿 JS 参考存放在 `resource/water_sdf_v6.2/`。


水量守恒口径：`投放 =（网格存水 − 初始存水）+ 入海吸收 + 蒸发 − 外海反补`。
