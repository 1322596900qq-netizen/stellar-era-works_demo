# 建筑建设 v7.0（BuildV7）

《奠基 Foundation》风格的分步建造 Demo：一栋 4.6m × 6.2m 的封闭木板屋，从 1㎡ 蓝图规划开始，按资源投入逐步建成，完工后铰链木门打开、1:1 的村民 M01 走进屋内入住。

参考实现：`BuildV7_Unity_Handoff_Package/foundation_thatch_house.html`（Three.js 审核定稿版）
迁移规范：`01_Unity_CS_Migration_Guide.md`

## 运行

- **场景**：`Assets/Scenes/BuildV7Demo.unity`（场景内只有一个 `BuildV7_Bootstrap`，运行时自建全部内容）
- **代码**：`Assets/Scripts/Manager/BuildV7/`（运行期）、`Assets/Editor/BuildV7DemoCapture.cs`（录制）
- **产物**：`art/探索/建设v7.0/`（MP4 + 5 张关键静帧 + 2 张细节特写）

## 脚本职责

| 脚本 | 职责 |
|---|---|
| `BuildingResourceConfig.cs` | 6 阶段划分与资源配额（木材 8/10/4/4、木板 16、木瓦 14，共 56 单位） |
| `BlueprintGridRenderer.cs` | 精确 1.0m×1.0m 地面网格、占地白框、X/Z/Y 三维标尺与标签 |
| `ProceduralWoodenHouse.cs` | 全部程序化构件（立柱、纵梁、屋架、板墙、门窗、木瓦、雨棚、木桶）+ 蓝图/实体切换 + 完工合批 |
| `HingedDoorController.cs` | 以左门框为轴向外平滑开启 105° |
| `VillagerDemoActor.cs` | 加载 `Resources/Villagers/Villager_M01.fbx`（1:1，不缩放，仅脚底归零）、门前站位与走进屋内 |
| `BuildV7DemoDirector.cs` | 平原环境、时间线（蓝图 4s → 资源建造 14s → 开门入住）、相机运镜与 HUD |
| `BuildV7Palette.cs` / `BuildV7Primitives.cs` | 中世纪自然色板 + 程序化木纹/瓦纹/麻绳纹理 + 法线贴图 + 圆木杆/麻绳结/木桶/圆锥/斜切木板图元 |
| `BuildV7ToneMapper.cs` + `Shaders/BuildV7ACES.shader` | Built-in 管线轻量 ACES 色调映射（对应 JS 的 ACESFilmicToneMapping） |

## 关键参数（Inspector 可改）

`width 4.6` `depth 6.2` `wallHeight 2.5` `roofHeight 2.8` `doorWidth 1.4` `doorHeight 2.15`，以及 `roofStyle`（Shingle 叠压木瓦 / Turf 北欧草皮 / Bark 粗糙树皮）。

比例基准：`Villager_M01.fbx` 是 1:1 真实米制（脚底 0.00m、裸头顶 1.76m、含草帽总高 1.90m）；加载后**不做任何缩放**（`localScale = Vector3.one`），仅把脚底对齐 y=0。

## 六阶段与资源驱动

| 阶段 | 区间 | 资源 | 内容 |
|---|---|---|---|
| 0 | 0% | — | 蓝图规划、1㎡ 网格 |
| 1 | 0–18% | 木材 8 | 木料堆、室内地板、6 立柱 + 后山中柱 |
| 2 | 18–38% | 木材 10 | 左右纵梁、屋脊主梁、4 组人字屋架、麻绳结 |
| 3 | 38–60% | 木板 16 | 四面竖排板墙、门框 1.4×2.15、暖光十字窗、铰链门 |
| 4 | 60–78% | 木瓦 14 | 5 排叠压木瓦自檐口向上落位 |
| 5 | 78–90% | 木材 4 | 屋脊盖板、防风压木杆、屋脊麻绳结 |
| 6 | 90–100% | 木材 4 | 左侧雨棚、3 只品字形木桶、木箱、室内灯笼 |

进度在阶段内按"每交付 1 单位资源跳一格"离散推进，因此能看出资源批次驱动的节奏，而不是纯时间条。

## 录制

```bash
Tuanjie.exe -batchmode -quit -projectPath <proj> \
  -executeMethod BuildV7DemoCapture.Run \
  -buildv7Out <输出目录>
```

脚本会：保存最小场景 → 以固定 dt=1/30s 确定性推进 24.5s → 逐帧渲染 1280×720 → ffmpeg 合成 MP4 → 抽 5 张关键静帧。

> 注意：本机需在启动团结引擎前清掉大小写重复的代理环境变量（`HTTP_PROXY` 与 `http_proxy` 同时存在会让 Bee 构建系统崩溃）。

## v7.0.1 复审微调（Gemini 五点反馈）

| # | 修改 | 文件 |
|---|---|---|
| 1 | 村民去除 `NormalizeHeight()` 的 1.76 缩放，保持 1:1 米制（仅脚底归零） | `VillagerDemoActor.cs` |
| 2 | 建造动效改为"原尺寸落位"：部件全程 100% 真实尺寸，从上方/外侧 0.35~0.5m 平滑短距落位（easeOutCubic + 尾段轻过冲定格），落位瞬间触发木屑/尘土粒子（确定性 dt 驱动） | `ProceduralWoodenHouse.cs` |
| 3 | 前后山墙木板内侧补三角形木质封板（贴合屋顶斜角），封严阶梯板顶的透光缝 | `ProceduralWoodenHouse.cs` + `BuildV7Primitives.GableSeal()` |
| 4 | 去掉最前端（z=HD+0.4）横穿前墙外部的水平拉梁，保留室内屋架拉梁 | `ProceduralWoodenHouse.cs` |
| 5 | HUD 状态行、村民标签、尺寸标签统一改为浅色字 + 半透明深色圆角底板 `rgba(20,18,14,0.78)` | `BuildV7DemoDirector.cs` / `BlueprintGridRenderer.cs` / `BuildV7Palette.Panel()` |

## v7.0.2 收尾微调（Gemini 终审三点反馈）

| # | 修改 | 文件 |
|---|---|---|
| 1 | 删除建造中途 `buildT>=0.52` 处短暂关闭蓝图的逻辑。规则固定为：**蓝图开关开启 → 100% 完工前全程显示虚影与 1㎡ 网格**；新增 `SetBlueprintEnabled(bool)` / `ToggleBlueprint()` 交互接口，完工时自动关闭且不再打开 | `BuildV7DemoDirector.cs` |
| 2 | 左上角 4 行 HUD 文字由 4 条独立黑底合并为**一整块统一圆角深色卡片**：新增程序化圆角矩形网格 `RoundedCard`（圆角半径固定，不会随卡片宽高比拉伸）与 `BuildV7Palette.PanelSolid()`，卡片尺寸按四行文字整体包围盒每帧刷新 | `BuildV7DemoDirector.cs` / `BlueprintGridRenderer.cs` / `BuildV7Palette.cs` |
| 3 | 村民进屋（`walkU > 0.6f`）后隐藏头顶悬浮标签，避免标签底板被前墙裁切 | `BuildV7DemoDirector.cs`（`UpdateVillagerLabel`） |

## 已知取舍

- 完工时静态部件按材质 `Mesh.CombineMeshes` 合并（门保留独立），但合批后蓝图模式不再能逐件回退——Demo 只在 100% 后合并一次。
- 叠压木瓦用矩形瓦片近似，未做 JS 里的顶点抖动；草皮/树皮方案为简化实现（保留切换能力）。
- 村民行走用位移 + 上下起伏表现（FBX 的 Animator 已禁用），不依赖动画剪辑。


## v7.1 视觉打磨（Gemini 第二版任务）

| # | 修改 | 文件 |
|---|---|---|
| 1 | 补回前山墙水平结构横木：贴齐前墙外沿（z = HD + 0.10）、两端顶到两侧立柱，高度 y = wallHeight + 0.35 | `ProceduralWoodenHouse.cs` |
| 2 | 色彩与光照对齐 JS：Trilight 暖天光 `#ece6d8 / #c8bfa8 / #587342`；主光 `#fff1d6` 1.22 且方向改为 JS 的 `(14,22,12)`（原先反了，导致前墙背光）；新增自写 ACES 色调映射（Gamma→线性→ACES→Gamma，饱和度 0.92）压掉橘红与荧光绿 | `BuildV7DemoDirector.cs` / `BuildV7ToneMapper.cs` / `Shaders/BuildV7ACES.shader` |
| 3 | 木板/瓦片纹理重做：512² 纵向纤维 + 木节 + 板缝 AO + 瓦片端部 AO；程序化法线贴图（DXT5nm：G=Y、A=X）绑定 `_BumpMap`，`_BumpScale` 0.30~0.90，启用 `_NORMALMAP` | `BuildV7Palette.cs` |
| 4 | 屋顶压实：新增深色屋顶底板托底；瓦片加密为 7 排 × 9 列；层叠偏移改为沿屋面法线（0.012×r）；倾角 `SlopeAngle - 0.035`；压风木杆下压贴瓦面 | `ProceduralWoodenHouse.cs` |
| 5 | 山墙木板改为 **斜切顶边棱柱**（新增 `PlankPrism`）：顶边逐块贴合屋顶斜线，消除近景锯齿状“栅栏”轮廓 | `BuildV7Primitives.cs` / `ProceduralWoodenHouse.cs` |
| 6 | 录制器新增 `06/07` 特写机位与 `-buildv7Quick` 快速预览；特写时临时隐藏 HUD / 村民标签 / 村民本体 | `BuildV7DemoCapture.cs` |

### 与 JS 观感差距的根因（复盘）

1. **色彩空间与色调映射**：工程是 Gamma 色彩空间，JS 是线性工作流 + `ACESFilmicToneMapping`。没有 ACES 时高光直接截断，木瓦 `#a85e3b` 与草地 `#7ac151` 会过饱和发橘/发荧光，这是最大差异。
2. **纹理分辨率与法线**：原 256² 纹理对比度低且没有 `_BumpMap`，720p + Mipmap 双线性后木纹被平均成纯色。
3. **主光方向相反**：原 `Euler(48,-32,0)` 使光从后上方来，正面山墙处于背光；JS 是 `(14,22,12)` 前右上。
4. **瓦片沿世界 Y 硬抬且无底板**：排间靠世界 Y 抬升而不是屋面法线，侧视会错层、悬浮、透缝。

## 视觉验收对照（自动截图）

渲染脚本会在 `-buildv7Quick` 下只推进时间轴并输出 7 张静帧，便于对色/对纹理快速迭代；正式录制时输出 MP4 + 7 张 PNG。
