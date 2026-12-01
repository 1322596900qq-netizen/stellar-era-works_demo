# IsometricCity P2 模块化重构与布拉迪斯拉发配色/水体修复说明（Gemini 交接文档）

本包已完成 **布拉迪斯拉发配色与多瑙河水体 Bug 修复** 以及 **完整 P2 模块化重构**，目录结构与主工程完全一致，可直接解压覆盖到仓库根目录。

---

## 一、布拉迪斯拉发截图实锤的 3 个根因与修复方案

### 1. 【严重】多瑙河南岸整片被蓝色淹没 + 左下角河面出现绿色斜切三角
- **哪里错了**（原 `build_city_data.js` 第 260–277 行）：
  - 多瑙河在 OSM 里是 `type=multipolygon` 关系，外轮廓由多条**开放 `way`** 组成。原代码直接对每条 `outer` 单独当闭合环塞进 `areas`，导致开放折线首尾硬连成大弦，把整个 Petržalka 南岸淹成蓝海，左下角又切出绿色三角缺口。
  - 同时原代码直接丢弃了 `role === "inner"`，河心岛、公园湖泊和合院天井全被实心盖死。
- **已修复**（`build_city_data.js`）：
  - 新增 `stitchWaysToRings()`：先将多段开放 `outer` / `inner` 按端点首尾拼接成真正闭合环（支持反向片段与 bbox 截断双岸配对，丢弃大开口残弧，绝不拉出横穿城区的错误大弦）。
  - 新增 `assignHolesToOuters()`：将内环洞归属到最小包含外环，以 Unity `JsonUtility` 兼容格式 `hl: [{ p: [...] }]` 导出（规避 `JsonUtility` 不支持 `float[][]` 的坑；旧 JSON 无 `hl` 字段时 100% 向后兼容）。
  - `areaKind()` 补全 `waterway=river` / `t.water` / `place=square` / `leisure=stadium` / `landuse=recreation_ground`。

### 2. 【配色】整城偏艳偏绿、天井露亮草绿，与原版中欧低饱和质感脱节
- **哪里错了**（原 `IsometricCityBuilder.cs` 第 35–66 行）：
  - JSON 里虽然写了 `style`，但 Unity 侧全程**从未读取 `Data.style`**，三座城市全部强行套用斯图加特高饱和山谷绿（`BaseGreen = #a8c06c`）与亮砖红瓦（`#c25c40`）；无 `landuse` 覆盖的老城天井与路边直接露底成亮草绿。
- **已修复**（新增 `IsometricCityTheme.cs`）：
  - 按 `Data.style` / `cityId` 自动切换独立主题预设：
    - `stuttgart`：保留已验收基线配色；
    - `tel-aviv-yafo`：地中海暖沙石底色 + 浅石灰建筑 + 清透海蓝；
    - `bratislava`：**低饱和写实中欧建筑昼景**（城区底色改温润暖石灰 `#c7c2b6`、多瑙河深蓝灰 `#346d96`、压低草地与陶瓦饱和度，告别亮绿发塑感）；
    - `modern-city`：预留给后续星纪现代城市直接调参复用。

### 3. 【几何】个别复杂凹多边形建筑屋顶仍有细碎扭曲
- **哪里错了**：原 `AddPolygon` 为简易无洞耳切法，遇到共线点或复杂凹角易提前跳出丢面。
- **已修复**：引入纯 C# 单文件 Mapbox `Earcut`（`IsometricCityEarcut.cs`），支持任意内环洞、Z-order 空间索引与退化自交恢复；同时建筑带天井内环洞时自动挤出内壁并走平屋顶。

---

## 二、P2 架构重构清单（882 行巨型 Builder 拆为 5 个单一职责模块）

| 文件 | 职责 |
|---|---|
| `IsometricCityData.cs` | 数据模型升级：`CityArea` / `CityBuilding` 增加 `Ring2D[] hl` 可选内环洞字段（兼容旧 JSON） |
| `IsometricCityTheme.cs` | 多城市与现代城市主题色板（`stuttgart` / `tel-aviv-yafo` / `bratislava` / `modern-city`） |
| `IsometricCityEarcut.cs` | 纯 C# 单文件 Mapbox Earcut 带洞三角化器（零 DLL 依赖） |
| `IsometricCityMeshBuilder.cs` | 通用几何构造器（急弯 Bevel 平带、虚线、圆盘、Earcut 带洞面、建筑挤出与凸包坡屋顶） |
| `IsometricCityChunkManager.cs` | **512m×512m 空间分块与拓扑解耦管理器**：独立子层 RenderQueue（`2000→2010→2015→2020/2022/2024→2030→2036/2038/2040/2042→2050`）保证跨 Chunk 零接缝；暴露 `RebuildRoadChunk(coord)` / `RebuildBuildingChunk(coord)` 接口供现代城市动态修路/拆迁复用 |
| `IsometricCityBuilder.cs` | 精简为 ~200 行总控调度器，保持全部既有公共接口与场景/出图脚本 100% 兼容 |
| `IsometricCityUI.cs` | 兜底城市列表收敛为 3 城（`stuttgart` / `tel-aviv-yafo` / `bratislava`） |
| `build_city_data.js` | 修复 `multipolygon` 拼环 + 导出 `hl` 内环洞 + 确保写入 `style` |

---

## 三、本机执行与验收步骤（交给本地 AI / Cursor 执行）

1. **覆盖文件**：将本压缩包直接解压覆盖到仓库根目录（不破坏任何 `.unity` 场景引用）。
2. **重跑一次数据导出（必须执行，才能修好布拉迪斯拉发多瑙河与内环洞）**：
   ```bash
   cd code/demo/script/isometric-city
   node build_city_data.js stuttgart tel-aviv-yafo bratislava
   ```
   检查日志中 `面 X(带洞 Y)`、`建筑 X(带洞 Y)` 数量正常。
3. **Unity 编译与出图验收**：
   - 编译确认零报错、零 Warning；
   - 跑 `Demo7IsometricCity` 与 `IsometricCityCapture.RunBatch` 出图，重点检查：
     - [ ] 布拉迪斯拉发多瑙河南岸（Petržalka）不再被蓝水淹没，左下角无绿色斜切大三角；
     - [ ] 布拉迪斯拉发整体色调转为温润低饱和中欧建筑感，合院天井不再露刺眼亮草绿；
     - [ ] 跨 512m Chunk 边界的路口与铁轨无接缝、无遮挡错乱；
     - [ ] 三城切换（`Stuttgart` / `Tel Aviv-Yafo` / `Bratislava`）主题自动切换正常，退回主菜单无内存泄漏。
