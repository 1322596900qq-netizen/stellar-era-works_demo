# Unity C# 迁移与运行技术指导文档（建筑建设 v7.0）

本文档用于指导开发 Agent 将随附的 `foundation_thatch_house.html`（Three.js 审核定稿版）完整迁移为 Unity C# 程序化建筑与分步建造系统，并在平坦草地平原 Demo 场景中运行、录屏交付。

---

## 1. 审核定稿的基准规格与色板

### 1.1 精确米制尺寸（1 Unity 单位 = 1 米）
所有建筑尺寸均以用户既有的 **Q 版农夫村民 `Villager_M01`**（身体高 `1.76m`，戴草帽总高 `1.88m`，帽檐半径 `0.74m`）为 1:1 比例基准，支持在 Inspector 中自由修改并动态重算：

| 参数字段 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `width` (X) | `4.6f` m | 房屋净宽 |
| `depth` (Z) | `6.2f` m | 房屋净深（占地面积 `28.5 ㎡`） |
| `wallHeight` (Y) | `2.5f` m | 四面封闭墙体净高 |
| `roofHeight` (Y) | `2.8f` m | 屋顶人字坡高（屋脊总高 `5.3m`） |
| `doorWidth` | `1.4f` m | 正面门洞净宽（确保戴帽村民宽松通过） |
| `doorHeight` | `2.15f` m | 正面门洞净高（比 1.88m 戴帽村民高 0.27m） |
| `blueprintGridCellSize` | `1.0f` m | 蓝图地面网格每格严格为 `1m × 1m (1㎡)` |

### 1.2 审核定稿的折中自然中世纪色板
在 Unity 材质中请直接按以下 Hex 色值配平（避免深色贴图与深色 Tint 再次相乘导致发黑）：

- **结构承重圆木 / 门框 / 屋架 (`timberPost`)**：`#785437`（沉稳栗木色，Smoothness `0.12`）
- **墙面竖排木板 A / B (`plankA` / `plankB`)**：`#b3895d` / `#a47b51`（自然风化橡木，错落铺设）
- **门板 / 木桶 / 杂物箱 (`plankLight`)**：`#bf9668`（温暖中调松木）
- **方案 1 叠压木瓦 A / B (`shingleA` / `shingleB`)**：`#a85e3b` / `#965132`（沉稳红雪松陶木色，默认主推）
- **屋脊木盖板 (`shingleCap`)**：`#763e26`
- **铁铰链 / 门环 / 木桶铁箍 (`iron`)**：`#393d42`（Metallic `0.7`，Smoothness `0.5`）
- **麻绳捆扎结 (`rope`)**：`#d4c7aa`
- **室内暖光窗与灯笼 (`lantern`)**：`#ffbd52`（开启 Emission）
- **蓝图全息虚影材质 (`blueprintGhost`)**：基础色 `#22c8ff`，自发光 `#0284c7`，Transparent 混合，Alpha `0.28~0.36` 呼吸波动，关闭 `ZWrite`
- **蓝图地面 1㎡ 网格线 (`bpGridLine`)**：`#7ceeff`；建筑净占地高亮边框：`#ffffff`

---

## 2. Three.js 到 Unity 的坐标系转换规则

Three.js 与 Unity **同样为 Y 轴朝上（Y-up）**，但 Three.js 为**右手坐标系**，Unity 为**左手坐标系**，迁移代码时遵循以下 3 条映射即可 100% 对齐：

1. **位置坐标**：`(x, y, z)_Three` → `(x, y, -z)_Unity`（或保持对称结构不变，仅将“前墙朝向 `+Z`”统一定义为 Unity 局部正前方 `+Z`）。
2. **欧拉旋转**：绕 Y 轴和绕 Z 轴的旋转角符号取反（例如 Three.js 中铰链门向外开 `rotation.y = -1.82 rad (-105°)`，在 Unity 中按实际门轴侧实测取 `+105°` 或 `-105°`，确保门板**向外平顺打开**、不穿透前墙）。
3. **两点建圆木杆 (`CreateTimberPole`)**：
   ```csharp
   Vector3 dir = p2 - p1;
   float len = dir.magnitude;
   pole.transform.position = (p1 + p2) * 0.5f;
   pole.transform.rotation = Quaternion.FromToRotation(Vector3.up, dir.normalized);
   // Unity 默认 Cylinder 高度为 2.0f，因此 Y 缩放为 len * 0.5f
   pole.transform.localScale = new Vector3(radius * 2f, len * 0.5f, radius * 2f);
   ```

---

## 3. 推荐 Unity C# 模块化脚本架构

建议将功能拆分为职责清晰的 6 个脚本，既还原 JS 全部视觉与动画，又为后续接入正式游戏资源系统留好接口：

### 3.1 `BuildingResourceConfig.cs`（资源与阶段分层配置）
- 定义建筑每一阶段所需的资源配额（因为正式玩法需要根据资源逐步建设）：
  - **Step 0 (0%)**：蓝图放置与规划（无资源消耗，显示完整全息蓝图 + 1㎡ 网格）。
  - **Step 1 (0%–18%)**：地基木料、室内木地板与 6 根承重立柱 + 后山墙中柱（消耗：`木材 × 8`）。
  - **Step 2 (18%–38%)**：左右纵梁、屋脊主梁、4 组人字椽子屋架与前山墙麻绳结（消耗：`木材 × 10`）。
  - **Step 3 (38%–60%)**：四面全封闭竖排粗木板墙、粗木门框（`1.4m × 2.15m`）、暖光十字小窗、可旋转铰链木门（消耗：`木板 × 16`）。
  - **Step 4 (60%–78%)**：方案 1 叠压木瓦顶（5 排从檐口向上叠压铺设，也兼容切换方案 2 北欧草皮 / 方案 3 粗糙树皮）（消耗：`木瓦/木材 × 14`）。
  - **Step 5 (78%–90%)**：屋脊木盖板、斜压风木杆与屋脊麻绳结（消耗：`木材 × 4`）。
  - **Step 6 (90%–100%)**：左侧小雨棚、3 只品字形堆叠木桶、入口木箱与室内暖光灯笼（消耗：`木材 × 4`）。
- 建造总进度 `buildProgress` 由当前已投入资源总量除以总需求资源动态计算（`deliveredResources / totalRequiredResources * 100f`），Demo 演示时通过资源输送协程模拟“逐批送入资源 → 对应层级依次建成”。

### 3.2 `BlueprintGridRenderer.cs`（精确 1㎡ 蓝图网格）
- 使用 `LineRenderer` 或动态 `Mesh`（`MeshTopology.Lines`）在 `y = 0.06f` 绘制严格 `1.0m × 1.0m` 的青蓝色网格线，范围外扩至 `Mathf.CeilToInt(width / 2f) + 1` 与 `Mathf.CeilToInt(depth / 2f) + 1`。
- 内部叠一层 `width × depth` 的半透明青蓝占地填充面 + 白色高亮边框线，以及 X（宽）、Z（深）、Y（总高）三维尺寸标尺。
- 绑定 `isBlueprintMode` 开关，支持随时切换“蓝图模式 / 非蓝图模式”。

### 3.3 `ProceduralWoodenHouse.cs`（核心程序化建房 + 蓝图/实体切换）
- 维护部件列表 `List<BuildPart>`，每条记录包含：`GameObject obj`、`Renderer[] renderers`、`Material[] origMaterials`、`float startPct`、`float endPct`、`AnimType animType (Rise / Drop / Scale)`、`Vector3 basePos`、`Vector3 baseScale`、`bool isDynamicPart`（铰链门设为 `true`，不参与静态合批）。
- **核心刷新逻辑 `UpdateBuildState(float progressPct, bool isBlueprintMode)`**：
  - 若 `progressPct <= part.startPct`（未建）：
    - `isBlueprintMode == true` → 激活物体，恢复满尺寸 `basePos / baseScale`，所有 Renderer 替换为 `blueprintGhostMaterial`，关闭阴影投射；
    - `isBlueprintMode == false` → `obj.SetActive(false)`。
  - 若 `progressPct > part.startPct`（建造中 / 已建成）：
    - 激活物体，还原 `origMaterials`，开启阴影投射；
    - 计算 `ease = 1f - Mathf.Pow(1f - localT, 3f)`，按 `Rise`（自下而上长出）、`Drop`（屋顶木瓦自上而下落位）、`Scale`（横梁/绳结/木桶缩放弹出）更新局部变换。
- **完工合批优化（`FinalizeAndCombineStaticMeshes()`）**：
  - 当 `progressPct >= 100f` 时，隐藏蓝图网格（可选保留开关），将所有 `isDynamicPart == false` 的静态子网格按材质分组调用 `Mesh.CombineMeshes`，把一栋房的 DrawCall 压低至 3~5 个，同时**完整保留 `HingedDoorPivot` 独立可动**。
- **零件工厂解耦**：将 `CreatePole`、`CreatePlank`、`CreateShingle`、`CreateBarrel` 封装为可替换方法，未来无缝切换为 Blender 导出的 5 个微型 Prefab。

### 3.4 `HingedDoorController.cs`（可开关铰链木门）
- `doorPivot` 锚点严格位于**左侧门框内沿**（`doorLeft, 0.08f, +depth/2`）。
- 提供 `SetDoorOpen(bool open)`，在 `Update` 中用 `Quaternion.Slerp` 平滑旋转门扇 `0° ↔ 105°`。

### 3.5 `VillagerDemoActor.cs`（参考小人 + 完工入住动画）
- 若项目中已有 `Villager_M01.fbx`，直接加载该 Prefab 并确保世界身高为 `1.76m`（戴草帽 `1.88m`）；若 Demo 需零依赖独立运行，则按 `foundation_thatch_house.html` 中 `buildExactVillagerM01()` 的完全一致参数用 C# 程序化生成同款 Q 版农夫村民。
- 默认站立在房屋正门右前方的 1㎡ 网格上作为比例参考。
- 提供 `WalkIntoHouse(Vector3 doorFrontPos, Vector3 insidePos)` 协程：在建筑 100% 完工并触发开门后，小人转向门前、带轻微走路上下起伏（或播放 Walk 动画）穿过 `1.4m × 2.15m` 门洞走进封闭屋内，进屋后可顺势关闭木门或保持敞开展示室内。

### 3.6 `BuildV7DemoDirector.cs`（平原演示场景与自动录屏导演脚本）
- 创建平坦亮绿草地平原（`#7ac151`）与背景深绿针叶树群，还原 JS 预览的明快中世纪日光环境。
- 自动编排演示流程（兼顾手动 UI 按钮控制与自动演示录屏）：
  1. **0s–4s**：蓝图规划阶段（`isBlueprintMode = true, progress = 0%`），镜头环绕展示全息蓝图虚影、1㎡ 地面网格、尺寸标尺与旁站小人；
  2. **4s–18s**：资源驱动分步建造（模拟木材/木板/木瓦分批投入，进度从 `0% → 100%` 逐层完成 Step 1~6，展示实体逐件填实蓝图虚影；中途可短切一次“非蓝图模式”再切回“蓝图模式”展示模式切换能力）；
  3. **18s–24s**：建筑 100% 完工，镜头推近至正门，触发 `HingedDoorController.SetDoorOpen(true)` 打开木门，参考小人迈步走进封闭屋内完成入住！

---

## 4. Unity 运行与视频录制检查清单

1. **透明材质渲染管线适配**：若项目为 URP，确保 `blueprintGhostMaterial` 使用 `Universal Render Pipeline/Lit`（Surface Type = Transparent, Blending = Alpha, Depth Write = Off）或自定义 Fresnel 蓝图 Shader；若为 Built-in，使用 `Standard`（Rendering Mode = Transparent）。
2. **门洞净空自检**：在 Scene 视图运行“村民入住”阶段，确认戴草帽村民（高 `1.88m`、帽宽 `1.48m`）穿过 `1.4m × 2.15m` 门洞时无穿模、门扇向外开启不碰小人。
3. **视频录制交付**：推荐使用 **Unity Recorder**（Package Manager 安装 `com.unity.recorder`）录制 1080p / 30~60fps MP4 视频，确保完整覆盖“蓝图规划 → 资源驱动 6 步建造 → 完工开门 → 小人走入屋内”全流程。
