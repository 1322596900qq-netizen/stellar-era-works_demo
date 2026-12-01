# IsometricCity P0 审查补丁与 P1 改动说明（Gemini 交接文档）

本包基于 `IsometricCity_Demo1_LatestCode.zip` 直接修改，目录结构与主工程完全一致，可直接覆盖回 `code/demo/stellar-era-works-demo/` 验证运行。

---

## 一、P0 代码审查发现并已直接修复的 5 个问题

### 1. 步道（`r.c == 7`）与机动车道混排导致随机压断柏油路
- **原问题**（`IsometricCityBuilder.cs` `BuildStreets`）：第 3 遍在同一个 `foreach` 中同时画米色步道与深灰沥青。在 `ZWrite Off` 画家算法下，排在后面的步道会直接覆盖压断机动车道；且 3 遍循环重复调用了 3 次 `ToPoints(r.l)`，多产生约 3.7 万个临时 `List<Vector2>`。
- **已修复**：只解析一次 `ToPoints` 并拆成 `footPaths` 与 `carRoads`；改为 **4 遍写入：`步道 → 墨线 → 人行道 → 沥青与路口芯`**，步道不再压断马路，同时消除冗余分配。

### 2. `IsometricCityFlatLayer.shader` 的 `RenderType` 误标为 `"Transparent"`
- **原问题**（`IsometricCityFlatLayer.shader:11`）：该 Shader 无 `Blend`、输出 `alpha = 1.0` 且跑在 `2000~2040` 不透明队列，但 `RenderType` 标成了 `"Transparent"`，会导致后续挂深度图、SSAO 或描边 ReplacementShader 时跳过整个地表与路网。
- **已修复**：改为 `"RenderType" = "Opaque"`。

### 3. 退出场景时动态 Mesh 与静态材质内存泄漏
- **原问题**（`IsometricCityBuilder.cs`）：`Clear()` 仅在切城时调用，缺少 `OnDestroy()`；且 `_layerMats` / `_buildingMat` 为 `static` 运行时 `new Material`，切场景或关闭 Domain Reload 时不释放。
- **已修复**：新增 `void OnDestroy() { Clear(); ReleaseMaterials(); }`，并将运行时材质改为实例字段统一销毁。

### 4. `IsometricCityUI` 切城失败永久死锁按钮 & 相机重复复位
- **原问题**（`IsometricCityUI.cs` / `IsometricCityBuilder.cs`）：JSON 缺失或解析失败时 `BuildCityRoutine` 直接 `yield break`，不触发事件，导致 `IsometricCityUI._busy` 永远卡死在 `true`；成功时 `IsometricCityCamera` 与 `IsometricCityUI` 各自调用了一次 `ApplyCityData`。
- **已修复**：`IsometricCityBuilder` 新增 `CityBuildFailed` 事件并在失败分支触发；`IsometricCityUI` 订阅该事件复位 `_busy`；同时去除了成功时的重复 `ApplyCityData` 调用。

### 5. 复杂 OSM 脚印坡屋顶自交穿帮（5 行止血）
- **原问题**（`IsometricCityBuilder.cs` `AddBuilding` / `AddPitchedRoof`）：L 形、U 形、回字形凹多边形脚印的质心可能落在多边形外，导致向质心收缩的屋脊穿出外墙自交。
- **已修复**：新增 `IsConvex(ring)` 检查，当 `b.s == 0 || n > 6 || !IsConvex(ring)` 时自动退回平屋顶，只对凸多边形/近似矩形生成双坡屋顶。

---

## 二、同步完成的 P1 升级项

### 1. 相机手感修复 + 键位对齐项目规范（`IsometricCityCamera.cs`）
- **修复纵向拖动反向 + 补 45° 纵深补偿**：将 `_target += fwd * (d.y * mPerPx)` 改为 `_target -= fwd * (d.y * mPerPx / sinPitch)`，拖动地图横纵 1:1 跟手。
- **对齐全局键位规范**：改为 **右键拖动平移 / 中键拖动旋转朝向（同步更新太阳方向 `ApplySun`） / 滚轮缩放**，HUD 提示文案已同步更新。
- 正交相机 `nearClipPlane` 收紧到 `100f`、`farClipPlane` 收紧到 `12000f`。

### 2. 道路急弯斜切 Bevel（`IsometricCityBuilder.cs` `MeshBuilder.AddRibbon`）
- 过滤连续零长度重复点，避免退化法线。
- 缓弯（相邻段法线点积 `>= 0.35`，约 70° 以内）继续走平滑斜接（miter）；急弯（`< 0.35`）断开斜接并补斜切三角桥接，消除盘山发卡弯和立交匝道的 2.5 倍尖刺与折返毛刺。

---

## 三、覆盖路径与验收清单

直接覆盖以下 4 个文件（无新增第三方依赖，无需改场景引用）：
1. `code/demo/stellar-era-works-demo/Assets/Shaders/IsometricCityFlatLayer.shader`
2. `code/demo/stellar-era-works-demo/Assets/Scripts/Manager/IsometricCity/IsometricCityBuilder.cs`
3. `code/demo/stellar-era-works-demo/Assets/Scripts/Manager/IsometricCity/IsometricCityCamera.cs`
4. `code/demo/stellar-era-works-demo/Assets/Scripts/Manager/IsometricCity/IsometricCityUI.cs`

### 建议实机/出图验收项
- [ ] 编译零报错、零 Warning（`Demo7IsometricCity` 与 `IsometricCityCapture.RunBatch` 均可正常跑通）。
- [ ] 公园步道与主路交叉处：米色步道不再压断深灰沥青。
- [ ] 发卡弯 / 立交匝道：无尖刺、无折返黑三角。
- [ ] 复杂合院建筑（如 Schlossplatz 周边）：无自交炸裂坡屋顶。
- [ ] 相机交互：右键拖动横纵 1:1 跟手不反向、中键可顺滑旋转并保持建筑明暗方向一致、退出 Demo7 返回主菜单无残留 Mesh 泄漏。

---

## 四、后续 P2 方向（供下一阶段参考）
1. 拆分 `IsometricCityBuilder`（配置调色板 / 路网与地块几何生成 / 建筑生成 / 材质生命周期解耦）。
2. 引入纯 C# 单文件 Mapbox `Earcut` 替换 `AddPolygon`，支持带内环洞的公园/广场与回字形建筑。
3. 路网按空间 Chunk 分块，并将“路网拓扑数据”与“网格生成”解耦，作为后续现代城市动态修路、道路拓宽与沿街建筑排布的正式基底。
