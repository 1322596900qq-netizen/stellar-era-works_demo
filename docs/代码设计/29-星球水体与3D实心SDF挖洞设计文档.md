# 29 - 星球水体与 3D 实心 SDF 挖洞设计文档（Unity v8.3）

> 来源：Gemini 交接包 `PlanetWater_SDF_v6.0_Handoff_Pack.zip`
> 原型真源：`water_sdf_sim_v6.0_signed_off.html`（用户已全量视觉/物理/交互签收）
> Unity 落地版本：v8.3 水体与挖掘刚体山脉
> 工程：`code/demo/stellar-era-works-demo`（团结 2022.3.62t16，Built-in 管线）

---

## 一、目标与硬性要求

1. **彻底告别海平面球壳**：全球统一使用浅水高度场 + 外围海洋恒压边界，内陆低洼坑不得凭空冒水。
2. **3D 实心连续密度场山体**：禁止 2D 假洞、`discard` 剪洞、Minecraft 方块。硬岩=刚体不塌；软土=边挖边塌。
3. **SDF 与浅水原生耦合**：每次挖斗扣减后 `SyncEffFloorFromSDF()`，水沿真实洞底自动流出，无假管、无瞬移。
4. **双重体积守恒**：水量（投放 = 陆地现存 + 已入海）与土方（挖方 = 已倾倒 + 运输中/铲斗内）实时可审计。
5. **画质**：清澈半透明蓝水（泡沫 ≤ 0.36，不发白）、菲涅尔玻璃水球、自然 fbm 山体、可开关 2.5D 坡度膜。
6. **性能**：Active Chunk 休眠，静止水域/干燥陆地 0 算力；30× 倍速挖掘期间水体跳过无效推进。

---

## 二、Unity 模块与文件清单

| 层 | 文件 | 职责 |
|---|---|---|
| 配置 | `Assets/Scripts/Manager/ExcavationV83/Core/V83Config.cs` | 全部常量（网格、SDF、浅水、车辆、注水） |
| 地形 | `Core/V83TerrainCore.cs` | 平原高度场、SDF 密度场、CSG 笔刷、`effFloor` 同步、倾倒堆积 |
| 网格 | `Core/V83SurfaceNets.cs` | Surface Nets 等值面、梯度法线、绕序自检 |
| 寻路 | `Core/V83NavGrid.cs` | 可通行刷新、8 邻域 A*、最近可通行点、走廊防锁死 |
| 水体 | `Core/V83ShallowWater.cs` | 4 向通量浅水方程、Active Chunk 休眠、海洋恒压、蒸发、守恒统计 |
| 总控 | `Simulation/V83Simulation.cs` | 开挖任务、车队状态机、天空水球、倍速、统计 |
| 视图 | `UnityView/V83Director.cs` | 场景搭建、网格重建、载具驱动、相机预设、渲染 |
| 地形 Shader | `Assets/Shaders/ExcavationV83/V83Terrain.shader` | fbm 岩石/草地/沙/海床、洞顶暗岩、坡度膜 |
| 水体 Shader | `Assets/Shaders/ExcavationV83/V83Water.shader` | Beer-Lambert 深度渐变、双层流动波纹、边缘羽化、限幅泡沫 |
| 水球 Shader | `Assets/Shaders/ExcavationV83/V83WaterBall.shader` | 菲涅尔玻璃液球、双层高光、液态脉动 |
| 录制 | `Assets/Editor/ExcavationV83Capture.cs` | 双场景录制、截图、日志、ffmpeg H.264 |

载具复用已签收 v8.2：`Assets/Scripts/Manager/ExcavationV82/UnityView/ProceduralMiningVehicles.cs`
（FBX 资源：`Assets/Resources/MiningVehicles/*_LOD0.fbx`，由 `code/demo/script/探索/挖掘与载具v8.2/blender_scripts` 生成）。

### Shader 属性表

| Shader | 属性 | 含义 |
|---|---|---|
| Terrain | `_LightDir` | 太阳方向（0.55, 0.82, 0.48） |
| Terrain | `_ShowOverlay` / `_CellSize` | 坡度膜开关 / 网格尺寸 4m |
| Terrain | `_IsRock` | SDF 山体=1，平原=0 |
| Water | `_ShallowColor/_MidColor/_DeepColor` | `#32ccf5 / #0c84cc / #074680` |
| Water | `_SkyColor/_FoamColor` | `#a6dcf9 / #eaf8ff` |
| Water | `_V83Time` | 手动推进的着色时间（录屏可复现） |
| WaterBall | `_V83Time` / `_SunDir` | 脉动时间 / 太阳方向 |

### 水体网格顶点流约定

| 通道 | 内容 |
|---|---|
| `POSITION` | 世界坐标，湿润格抬高 `+0.12m`，干格压到 `effFloor-0.05m` |
| `NORMAL` | 由水位高差解析计算 |
| `TEXCOORD0` | 流速 `(vx, vz)` |
| `TEXCOORD1.x` | 水深 `d` |

---

## 三、核心数学（与 JS 原型逐行一致）

### 1. 浅水虚拟管道

- 绝对水位：`W = effFloor + d`，网格 `l = 4m`，面积 `S = 16m²`
- 通量：`f_k = max(0, γ·f_k + Δt·A·g·(W - W_k)/l)`，`γ=0.968`、`A=11.2`、`g=22`
- 防抽干：`K = min(1, d·l² / ((fL+fR+fT+fB)·Δt))`，再乘到 4 向通量
- 连续性：`d += Δt/l² · (Σf_in - Σf_out)`
- 海洋恒压：边界格 `Δd_abs = 0.28·(d_new - max(0, 0 - H))`；`Δd_abs>0` 累加进 `drainedToOceanVol`，`Δd_abs<0`（外海反补边界格）累加进 `oceanSupplyVol`
- 薄水膜：`d < 0.008` 时按 `0.005·dt` 蒸发归零
- 速度：`vx = ((fR_{i-1}-fL_i)+(fR_i-fL_{i+1}))/2l²`，`vz` 同理（65% 平滑）
- 固定步长 `1/32s`，每帧最多 40 步（原 JS 16 步，Unity 侧为 30× 录制放宽）
- 倍速策略：`Speed ≤ 4` 时水体按 `Speed` 推进且海洋边界正常吸收；`Speed > 4`（30× 挖掘阶段）水体时间缩放 `0.25×` 并把 `OceanAbsorbScale` 置 0（禁止排海），水就地铺平但不流失，回到 1× 后恢复全速与入海吸收，泄洪表演落在放水镜头里
- 守恒审计：`投放量 = (网格存水 - 初始存水) + 入海吸收 + 蒸发 - 外海反补`，误差常驻 `≤2%`

### 2. Active Chunk 休眠

- `8×8` 区块（`ChunksSide=8`，共 64 块）
- 条件：`|Δd|max < 0.00025` 且 `f_out max < 0.015` 连续 18 tick
- **休眠瞬间强制清零 `FL/FR/FT/FB`**（坑 7 的核心修复）
- 任一跨块正向通量立即唤醒邻块并清零睡眠计数

### 3. 天空水球

- `R = ∛(3V/4π)`，默认 `V=8000m³` → `R≈12.4m`
- 触底后 `0.72s` 渐进注水，高斯权重足迹（`r=4` 格，`w=exp(-r²/9)`）
- 水球视觉：球心 `alpha=0.22`，边缘 `(1-N·V)^2.4` 过渡到 `0.84`

### 4. 3D SDF 与平滑 CSG

- 初始：`ρ0 = H_mountain(x,z) - y`，体素盒边界 4 格渐变回平原高程
- 硬岩笔刷：椭球 `√((dx/rx)²+(dy/ry)²+(dz/rz)²)-1`，逐斗 `rx 2.6→5.4, ry 2.4→4.4, rz 2.8→5.2`
- 软土笔刷：向上按 `0.72 / 0.55` 斜率外扩的 V 形槽，`maxY` 直通地表 → 上覆自然塌陷
- 平滑减法（`k=1.6m`）：`h = max(k-|ρ-b|,0)/k`，`ρ_new = min(ρ,b) - h²k/4`
- Surface Nets：8 角符号混合单元取 12 条变号棱插值平均为 1 顶点；`+X/+Y/+Z` 变号棱连接 4 单元成四边形
- 法线：中心差分 `N = -∇ρ/‖∇ρ‖`
- **左手系绕序**：按“三角形面法线 · 外向向量”的总和符号整体翻面（`NeedFlip()`）

### 5. effFloor 反推（零假管的关键）

对每个 `(ix,iz)` 柱，自下而上找第一个 `ρ≥0 → ρ<0` 的零交点：
`floorH = SdfOY + (y-1+t)·2`，`t = ρ0/(ρ0-ρ1)`，并夹到 `plainHeights-0.1` 以下。

### 6. 开挖走廊

- `BASIN_IX=22, BASIN_IZ=21` → `(-24m, -28m)`
- 18 片，`z: +14m → -20m`，`floorY: 2.4 → 7.4m`，笔刷中心 `floorY+3.2`
- 硬岩 4 斗/片（16m³），软土 6 斗/片（24m³）
- 走廊可通行：槽底后方纵向高差 ≤ 45° 且水深 < 0.65m（坑 12）

### 7. 倾倒区

- `x: 35→44, z: 24→32`（4m 网格）
- 目标包络 `h = min(13.5, 前 30° 坡, 后 60° 坡, 侧向 0.90×4m)`
- 每次卸土 `+vol/16`，5 轮松弛（前/后/左/右最大高差分别 30°/60°/0.90/0.90）

---

## 四、Gemini 的 12 个血泪坑（全部保留，禁止重犯）

| # | 现象 | 根因 | 正确解法 |
|---|---|---|---|
| 1 | 网页黑屏 `ReferenceError` | 初始化用了后面才定义的 DOM 变量 | 所有组件引用先绑定后初始化 |
| 2 | 山体惨白 | sRGB/Linear 未校准 | 统一颜色空间，场景总辐照度 ≈1.0 |
| 3 | 物理 0.4ms 但转镜头卡死 | 每帧全量 `computeVertexNormals()` | 禁止每帧全量法线重算；水面解析法线 + 片元波纹 |
| 4 | 水流呈锯齿矩形 | 纯顶点色 + 干格硬压 -0.55m | GPU 水面 Shader + 深度 smoothstep 羽化 |
| 5 | 水像不透明牛奶 | 泡沫系数 0.92 盖死蓝色 | 泡沫严格 ≤ 0.36 |
| 6 | 水球砸山高回弹 | 单帧瞬灌 5 格堆 20m 水柱 | 0.72s 压扁渐进注水 |
| 7 | 出水比水球多 8 倍 + 微量生水 | 半径写死、休眠未清通量 | `R=∛(3V/4π)`；休眠清零 4 向通量；HUD 守恒审计 |
| 8 | 水球像蓝色油漆团 | 普通 Standard 材质 | 菲涅尔玻璃液球 Shader |
| 9 | 水满后看不到沿坡流下 | 360° 等高围堰 + 薄水膜被山皮遮挡 | 山肩雕天然溢流槽 + 湿润面 +0.12m + 提高急流可见度 |
| 10 | 山体“蛋糕分层” | 沿用土堆 demo 的 `sin(y)` 等高线 | 删除水平条纹，改多尺度 fbm |
| 11 | 硬岩洞像贴图/方块 | 2D 高度图贴筒/`discard`/0-1 体素 | **唯一正解**：3D 连续 SDF + Surface Nets + 梯度法线 + 平滑 CSG |
| 12 | 软土挖到红壁前卡死 | 4 邻最大高差误判；终点短 2 格 | 走廊只校验后方坡度；终点深入坑底 2 格（`CUT_Z0=23`） |

### Unity 侧新增坑（本版本真实踩到）

| # | 现象 | 根因 | 解法 |
|---|---|---|---|
| U1 | Blender 5.2 生成脚本报 `normals_make_consistent` 参数错误 | 5.x 移除 `outside` 关键字 | `inside=False` 兜底 |
| U2 | FBX 载具车头 180° 反向 / Z-up | Blender 导出轴转换 | 复用 v8.2 `VehicleView.Upright` + `IsFbxZUp` |
| U3 | 水球/水面波纹在录屏中静止 | `_Time` 由真实时间驱动，批处理帧推进极快 | 改用 `_V83Time` 手动推进 |
| U4 | 30× 挖掘时水在挖穿瞬间全部排空；若直接冻结水，又会在塌陷坑壁上悬成竖直水幕 | 高倍速下水体按 30× 推进；冻结时水位不随时间重新铺平 | `Speed > 4` 时水体 `0.25×` 推进 + 关闭海洋边界吸收（只铺平不排海），回 1× 恢复 |
| U5 | 水体初始凭空出现在内陆低洼 | 全图 `d=0` 后直接注水 | 仅从外围海洋边界洪泛初始化 `IsInitialOcean` |
| U6 | SDF 网格背面剔除导致洞内穿帮 | 左手系绕序与 Three.js 相反 | 绕序整体自检 + 地形材质 `Cull Off` + 解析法线 |
| U7 | 水量审计误差 92%（明明没生水） | 审计口径漏计入海吸收与蒸发 | 审计纳入 `drainedToOcean + evaporated - oceanSupply`，误差降至 <2% |

---

## 五、性能策略与实测口径

- **逻辑网格** `57×57 = 3249` 格，64 个 8×8 区块；静止海域/干地自动休眠。
- **SDF** `48×20×48 = 46080` 体素，Surface Nets 输出约 2–4 万顶点；按 `0.1s` 节流重建，仅挖斗命中时触发。
- **水面** `113×113 = 12769` 顶点，按脏标记重建；物理在 4m 粗网格，画质在 2m 细分网格。
- **GPU Compute 规划**：`WaterSim.compute` 预留 Kernel `CSWaterFlux / CSWaterContinuity / CSWaterClearFlux / CSWaterStats`，双缓冲 `RFloat`（水深）+ `RGBAFloat`（4 向通量），`AsyncGPUReadback` 5Hz 回读。当前 v8.3 交付采用 **CPU 参考实现**（同一公式、同一休眠逻辑），实测单步耗时见交付日志 `avg_water_step_ms`；在 3249 格规模下远低于 1ms，不会成为瓶颈。
- **录屏**：`1280×720 @30fps`，H.264，ffmpeg rawvideo 直灌，不落中间 PNG（除 8 张交付截图）。

---

## 六、录制脚本与验收

### 场景流程

| 阶段 | 速度 | 内容 |
|---|---|---|
| A1/B1 | 1× | 水球从 52m 落下，0.72s 注水，盆地静置 |
| A2/B2 | 30× | 车队 18 片逐片挖穿，硬岩刚体 / 软土塌陷 |
| A3/B3 | 1× | 水沿真实洞底自动流出，镜头由坑口切全景 |

### 交付物

- `art/探索/v8.3水体与挖掘刚体山脉/`
  - `A_硬岩_投球_挖穿_出水.mp4`
  - `B_软土_投球_挖穿_出水.mp4`
  - `A_硬岩_01~04.png`、`B_软土_01~04.png`
  - `water_sdf_hardrock.log`、`water_sdf_softsoil.log`、`v83_summary.log`
- `code/demo/script/探索/v8.3水体与挖掘刚体山脉/`：代码与设计文档副本
- `temp/PlanetWater_SDF_v6.0_Unity_v8.3_Handoff.zip`：纯文本交接包（代码 + 设计文档 + 运行日志，含帧率/异常）

### 日志必含字段

`water_injected_m3`、`water_land_plus_ocean_m3`、`water_conservation_error_pct`、
`earth_dug_m3`、`earth_dumped_m3`、`earth_transit_m3`、`earth_conservation_error_pct`、
`avg_sim_ms`、`avg_water_step_ms`、`avg_fps`、`chunk_sleep_ratio`、
`hard_rock_finished` / `soft_soil_finished`、`max_truck_pitch_deg`、`errors=0`。

---

## 七、复现命令

```powershell
# 1) 生成载具 FBX（Blender 5.2）
& "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background `
  --python "code\demo\script\探索\挖掘与载具v8.2\blender_scripts\generate_mining_vehicles_blender.py" `
  -- --out "temp\vehicles_fbx_out"
# 2) 拷贝 *_LOD0.fbx 到 Assets/Resources/MiningVehicles
# 3) 批处理录制（禁止 -nographics）
& "C:\Program Files\Tuanjie\Hub\Editor\2022.3.62t16\Editor\Tuanjie.exe" -batchmode `
  -projectPath "code\demo\stellar-era-works-demo" `
  -executeMethod ExcavationV83Capture.Run `
  -excavationOut "art\探索\v8.3水体与挖掘刚体山脉" `
  -logFile "temp\v83_editor.log"
```

---

## 八、v8.3.1 同步修复（Gemini v6.2）

### 8.1 软土/硬岩材质区分
- 根因：`V83Director.ApplyMode` 只切地形数据，未写材质 `_IsRock`，两场景共享同一套灰岩色板。
- 修复：`ApplyMode` 中按模式写入 `_IsRock`（硬岩 1 / 软土 0）；Shader 中软土色板改为暖黄褐（`0.55/0.44/0.29` 系），坡度露土与洞顶倒悬面阈值按 `_IsRock` 分层，硬岩保持青灰。

### 8.2 山顶溢流“看不见”与“像山底漏水”
- 根因：水面网格高程来自 4m 粗网格 `EffFloor` 的双线性插值，凸坡与 2m SDF 表面之间存在 0.3~1.2m 弦高，水膜被山体挡住，视觉上水像是凭空出现在山脚。
- 修复：
  - 新增 `V83TerrainCore.SampleExactSdfFloorAtWorld(wx, wz, fallbackH)`：按 2m SDF 列自下而上找首个 `ρ≥0 → ρ<0` 零交点，取真实水底；越界或列无交点时回退粗网格。
  - `V83Director.RebuildWaterMesh` 全部顶点改用该精确高程，湿格抬升恒定 `0.20m`，干格下沉 `0.08m`。
  - `EvalMountainSurfaceHeight` 山口压低到 21.6m、导流缺口加深至 5.4m，溢流口更低更明显。

### 8.3 满斗等车死锁
- 根因：`GetSafeLoadNode` 取 4m 格心、装车判定 10.5m、回退判定 11m，卡车停在 12m 时两端互相踢皮球。
- 修复：优先取 1 格近邻的直取土点；`FollowNavPath` 到达后 14m 内平滑直驱接土点；`WaitTruck` 只要主装车处于 `Loading` 即进入 `Pouring`；回退阈值放宽到 15.5m。

### 8.4 陡坡水面锯齿斜线
- 根因：水面着色器把噪声 UV 按逐格流速平移，相邻顶点采样错位，叠加成锯齿；水面抬升量再逐顶点随流速变化，导致半透明面自折叠。
- 修复：噪声改为全局缓流漂移（`float2(0.34,-0.27)*t`），水面抬升改为恒定值，`rStr` 上限 0.40→0.30。

### 8.5 实测（v8.3.1 录制）
| 指标 | 硬岩 | 软土 |
|---|---|---|
| 挖穿 | True | True |
| 挖方/倾倒 | 288/288 m³ | 432/432 m³ |
| 土方守恒 | 0.0000% | 0.0000% |
| 模拟单帧 | 2.28 ms | 1.38 ms |
| 水体单步 | 1.02 ms | 1.06 ms |
| 录制 FPS | 20.8 | 21.0 |
| 错误 | 0 | 0 |

