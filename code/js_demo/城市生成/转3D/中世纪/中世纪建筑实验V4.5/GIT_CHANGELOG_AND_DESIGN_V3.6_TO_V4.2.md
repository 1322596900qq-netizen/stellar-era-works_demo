# 中世纪建筑实验 V3.6 → V4.2 Git 修改记录、问题复盘与架构设计交接文档

> **用途**：供接手提交 GitHub 的 AI 直接查阅与执行提交，完整记录自 **V3.6 基线交接** 至 **V4.2（已验收）** 的全部版本演进、文件变更、历史问题根因、最终架构设计及实测验收数据。

---

## 1. GitHub 提交规范与交接指令（给接手 AI）

- **目标仓库**：`https://github.com/1322596900qq-netizen/stellar-era-works_demo`
- **Git 提交身份（强制）**：
  - `user.name`: `Gemini Neon`
  - `user.email`: `gemini01@stellar-era-works.local`
  - ⚠️ **切勿**使用用户本人的 Git 用户名或邮箱提交。
- **建议代码目录**：检查仓库内现有中世纪 3D 原型目录（如 `code/js_demo/城市生成/转3D/中世纪/`），以本 ZIP 内的完整代码覆盖更新（保留 `index.html` 模块化入口与 `index_standalone.html` 手机单文件双入口）。
- **建议文档归档**：可将本文档同步复制一份至仓库对应文档目录（如 `docs/城市生成/Gemini01/中世纪建筑实验_V3.6_to_V4.2_变更与树林LOD设计.md`），或在代码目录内保留。
- **建议 Commit Message**：

```text
feat(medieval-3d): upgrade to V4.2 with @casmo/tree.js 29-species engine, 6-tier smooth LOD0-5 & dual-factor altitude/distance culling

- Integrate @casmo/tree.js@0.9.0 (29 species × Painterly/Stylized × 4 seasons) with zero leaf misalignment & synced wind (V3.7)
- Scale 20km planet forest to 30,000 persistent zero-loss trees with CPU 250m chunk + near-tree frustum culling (V3.8-V4.0)
- Rebuild Painterly LOD1 as 1:1 zero-leaf-loss un-textured single-tri leaf plates + calibrated smooth bark (V4.0)
- Remove hardcoded triangle budget cutoff that caused mid-screen knife-edge LOD jumps (V4.2)
- Implement 6-tier smooth decimation pipeline (LOD0-LOD5): full -> 1:1 un-textured plates -> voxel-merged blocky plates -> small-group soft clusters -> macro domes -> 12-14 tri planet proxy (V4.2)
- Implement dual-factor Altitude (AGL) + View-Distance (distScale=1.8x) LOD model: finalLOD = max(heightLod, distLod) (V4.2)
- Add collapsible 6-slider real-time LOD parameter panel nested in top HUD and 6-tier catalog inspection (V4.1-V4.2)
- Rebuild mobile standalone bundle (index_standalone.html) and verify 0 console/WebGL errors on desktop & mobile
```

---

## 2. 文件变更清单（对比 V3.6 交接基线 → V4.2）

### 新增文件（1 个）
| 文件路径 | 规模 | 说明 |
|---|---|---|
| `js/tree_js_core.js` | 5,344 行 / 215 KB | 完整无损移植的 `@casmo/tree.js@0.9.0` 核心程序化树生成内核（全部 29 树种、4 季节、枝干/叶片/果实几何生成） |

### 修改文件（9 个）
| 文件路径 | 行数变化（V3.6 → V4.2） | 核心改动摘要 |
|---|---|---|
| `js/tree_js_engine.js` | `630 → 1,952` 行 | 构建 6 级 `LOD0–LOD5` 几何与材质管线（`buildTreeAllLods`、`buildPainterlyLod1LeafGeometry`、`buildPainterlyLod2LeafGeometry`、`buildLod3ClusterLeafGeometry`、`buildLod2LeafGeometry`、`buildLod3LeafGeometry`）、油画/卡通双风格材质校准与风场同步 |
| `js/tree_js_textures.js` | `35 → 43` 行（`125 KB → 252 KB`） | 补齐 `@casmo/tree.js` 全部树种油画喷溅叶卡贴图（`uSprayMap`）与树皮贴图 Base64 资源 |
| `js/mega_grassland_20km.js` | `1,859 → 2,658` 行 | 30,000 棵星球持久化森林、250m 分块（`CHUNK_SIZE = 250`）+ 视锥剔除、移除硬面数预算上限、实现 6 级双因子（高度 + 远度 `distScale`）动态分流与实时配置接口（`getPlanetLodConfig` / `setPlanetLodConfig` / `getPlanetForestStats`） |
| `js/main.js` | `821 → 1,078` 行 | 接入左侧 AGL 离地高度与 6 级 LOD 实时统计 HUD、顶部折叠式 6 滑块 LOD 参数调试面板、图鉴 6 级单树检视按钮及 `window.__MEDIEVAL_3D__` 调试验证 API |
| `js/camera_controller.js` | `339 → 349` 行 | 新增/升级 6 级 LOD 与 20km 星球视角的快捷相机预设（`lod0_view` ~ `lod5_view`, `planet_view`） |
| `js/asset_catalog.js` | `706 → 688` 行 | 适配 29 树种 + 仅保留油画（Painterly）/ 卡通（Stylized）双风格，修正分类栏动态计数（`全部 (74)` / `tree.js 树木与自然 (30)`） |
| `index.html` | `323 → 510` 行 | 新增左侧 AGL/LOD 统计浮层、嵌套在 `#hud-top-panel` 内可独立收起/展开的 6 滑块 LOD 参数面板、图鉴 6 级 LOD 切换栏，引入 `js/tree_js_core.js` |
| `build_standalone.js` | `41 → 42` 行 | 将 `js/tree_js_core.js` 纳入内联打包列表，一键生成手机端 `index_standalone.html` |
| `index_standalone.html` | `14,928 → 22,840` 行（`1,798 KB`） | 由 `node build_standalone.js` 自动编译生成的单文件移动端版本（适配 Android `content://` 协议免外部相对路径加载） |

### 未改动文件（12 个）
`StarFactory_BillowGrass20km.hlsl`、`vendor/three.min.js`，以及 10 个建筑/道路/地形/环境构建模块（`barcelona_medieval_builder.js`、`castle_and_palisade.js`、`classic_town_builder.js`、`corner_building_builder.js`、`environment_builder.js`、`house_builder.js`、`palette_and_textures.js`、`perimeter_block_builder.js`、`road_network_builder.js`、`terrain_and_roads.js`、`walled_town_builder.js`、`watchtower_builder.js`）。

---

## 3. 版本迭代时间线（V3.6 → V4.2）

1. **V3.7（树引擎无损升级基线）**：完整接入 `@casmo/tree.js@0.9.0` 全部 29 树种 × 油画/卡通双风格 × 四季预设，彻底修复叶片与树枝错位，统一全局风场动画。
2. **V3.8 – V3.9（星球级森林规模化 + 初步 4 级 LOD）**：将 20km 大草原扩展至 30,000 棵持久化 Foundation 风格密林（零丢树），增加左侧离地高度（AGL）HUD 与动态图鉴计数。
3. **V4.0（修复过早抽稀 + 重做油画 LOD1）**：引入 CPU 250m 分块 + 近树视锥剔除，将首次抽稀高度从 `15m` 推迟至 `80m`；将油画风 LOD1 重做为 **1:1 零丢叶、无纹理单三角叶面 + 光滑校准树皮**（卡通风保留既有圆润叶团）。
4. **V4.1（动态参数调试面板）**：将默认阈值调整为 `80 / 500 / 1000m`，在顶部主面板内新增可独立折叠的实时 LOD 区间滑块面板。
5. **V4.2（终版：取消硬预算刀切 + 6 级平滑抽稀 + 双因子模型）**：移除硬编码三角面预算截断；在原 LOD1 与 LOD2 之间新增两层渐进过渡（方块化纯叶面 LOD2 + 小簇软聚团 LOD3），形成完整 **LOD0–LOD5 六级体系**；建立 **高度 + 远度双因子** 分层抽稀模型，并将调试面板升级为 6 滑块（`h0–h4` + `远度倍率 distScale`）。

---

## 4. 之前存在的问题与根因复盘

在 V3.6 → V4.1 的真实移动端实测中，先后暴露并定位了 5 个核心体验/渲染问题：

| 编号 | 历史现象（之前的问题） | 根因分析 |
|---|---|---|
| **问题 1** | **0–80m 近景过早抽稀**（用户期望 80m 内保持原树，但 15m 就开始退化） | V3.8/V3.9 未做视锥剔除且首档阈值设为 15m，导致低空仍把大量屏幕外树木计入渲染开销而被迫提前降级。 |
| **问题 2** | **油画风 LOD0 → LOD1 突变感极强**（树叶突然缩成一坨圆球/菱块） | V3.8/V3.9 对油画风 LOD1 直接使用了 K-Means 体素聚类球，丢失了单叶轮廓与叶片数量，导致 80m 边界出现“树叶突然糊成一团”的断层（卡通风本身就是块状，无此违和感）。 |
| **问题 3** | **屏幕中段出现“一刀切”LOD 断层线**（明明把 `LOD1→LOD2` 拉到了 `1400m`，在 `72.6m` 高度下画面前半截是 LOD1、后半截却突然全变 LOD2） | V4.0/V4.1 为了防爆显存在 `mega_grassland_20km.js` 中保留了硬编码三角面预算保护（移动端 `920k` / 桌面端 `1,450k`），按距离从近到远塞满约 149 棵 LOD1 后，第 150 棵树无论距离多近都会被强行一刀切降级到 LOD2。 |
| **问题 4** | **中远景过渡层级过少、跨度过大**（从精细叶片直接跳到 3–5 个大圆顶，视觉跳变明显） | 原 4 级体系缺少“去细节纯方块叶面”和“少数叶片小聚团”两个中间缓冲态，单步降面比过于激进。 |
| **问题 5** | **单一距离阈值无法兼顾“升高”与“平视远眺”** | 相机高度 $H$ 略微抬升时，地面可见面积按 $H^2$ 平方级暴涨，需要较快抽稀；而低空平视远方地平线时，树木受透视缩小较平缓，若与高度用同一套阈值会导致远方抽稀过重。 |

---

## 5. V4.2 最终架构设计方案

### 5.1 六级平滑递进 LOD 体系（`LOD0` ~ `LOD5`）
在 `js/tree_js_engine.js` 中为全部 29 树种构建统一 6 级几何与材质（图鉴单树与 20km 星球林共用同一套资产）：

| 层级 | 油画风（Painterly）视觉与几何特征 | 卡通风（Stylized）对应实现 | 典型单树面数（夏·英国橡树 `seed=101`） |
|---|---|---|---|
| **LOD0** | 原版全量树：带 `uSprayMap` Alpha 镂空叶片贴图、完整主干/细枝与果实 | 原版全量卡通树 | `17,664` tris |
| **LOD1** | **1:1 零丢叶无纹理叶面**：保留 100% 原始叶卡数量与朝向，转为不透明单三角片（`alphaTest=0`, `map=null`），保留 `aMass`/`aPaint`/`casmoPaintGradient` 油画明暗渐变；树皮磨皮校准 | 圆润多簇叶球（既定效果良好，保持不变） | `7,032` tris（`6,528/6,528` 叶片零丢失） |
| **LOD2（新增）** | **方块化纯矩形叶面**：通过空间体素对重叠叶卡做局部合并，生成约 `1.2×–1.6×` 大小的纯色不透明扁平方块叶面，彻底去掉微观细节但保留外轮廓剪影与油画渐变 | 中等颗粒度叶簇 | `1,319` tris |
| **LOD3（新增）** | **少数叶片软聚团**：将局部叶片归并为约 `30–36` 个带弯曲法线（bent-normal）的柔和叶枕，进一步平滑过渡 | 小组软聚团 | `461` tris |
| **LOD4** | **宏观体块树冠**（原 LOD2）：`3–5` 个大弯曲法线树冠圆顶 + 精简树干 | 宏观体块树冠 | `93` tris |
| **LOD5（预留/星球级）** | **星球代理树**（原 LOD3）：1 根树干 + 1 个整体树冠（阔叶 8 面圆顶 / 针叶 6 面锥体，冬季落叶树保留光杆），支撑 20km 星球全览 30,000 棵零丢树 | 12–14 面星球代理树 | `12–14` tris |

> 其余抽检代表树种面数递进（油画风夏季 `seed=101`）：
> - 垂枝桦 `birch`：`8,532 → 3,821 (3,444/3,444) → 1,765 → 461 → 93 → 14`
> - 挪威云杉 `spruce`：`8,062 → 2,980 (2,604/2,604) → 1,135 → 461 → 93 → 12`
> - 樱花树 `cherry`：`19,060 → 6,988 (6,528/6,528) → 1,499 → 461 → 109 → 14`

### 5.2 双因子（高度 + 远度）分流模型与无刀切视锥剔除
在 `js/mega_grassland_20km.js` 中彻底移除硬编码三角面预算截断，改为 **250m 空间分块 + 视锥剔除 + 双因子 LOD**：

1. **高度因子 `heightLod(AGL)`（控制全局基准档位，抽稀较快）**：
   - 默认阈值：`h0 = 80m`、`h1 = 180m`、`h2 = 360m`、`h3 = 750m`、`h4 = 1800m`。
   - 物理依据：俯视时视锥地面覆盖面积按高度平方 $H^2$ 增长，抬高相机必须更快降档。
2. **远度因子 `distLod(3D dist)`（控制地平线视锥纵深渐进，抽稀较慢）**：
   - 按 `d_k = h_k × distScale` 计算，默认倍率 `distScale = 1.8×`，对应距离阈值 `144 / 324 / 648 / 1350 / 3240m`。
   - 物理依据：参考开放世界/城市建造游戏的屏幕投影像素占比（Screen-Size LOD），低空斜看远方时距离需拉得更远才切换下一档，避免近中景突兀退化。
3. **最终每棵树层级合成**：
   $$\text{finalLOD} = \max\big(\text{heightLod}(\text{AGL}),\; \text{distLod}(\text{3D Distance})\big)$$
4. **CPU 250m 分块 + 视锥剔除**：
   - 30,000 棵树按 `250m × 250m` 划分 Chunk，先做 Chunk AABB 视锥剔除，再对近景树做球体视锥剔除；屏幕外 Chunk 零 GPU 实例开销，同时星球总树数始终保持 `30,000` 棵零丢失。

### 5.3 实时可折叠 6 滑块调试面板
- 嵌套于 `#hud-top-panel > .hud-body` 内，移动端默认收起，支持独立「展开 ▼ / 收起 ▲」与「重置」。
- 提供 6 个实时滑块：`高度 0→1 (h0)`、`高度 1→2 (h1)`、`高度 2→3 (h2)`、`高度 3→4 (h3)`、`高度 4→5 (h4)`、`远度倍率 (1.0×–3.5×)`，自动保证单调递增约束并实时刷新画面与底部预设标签。

---

## 6. 自动化与实测验收数据（V4.2）

在 Headless Chromium 移动端视口（`390×844`，直接加载 `index_standalone.html`）与桌面端（`1280×720`）均通过测试，**控制台与 WebGL 报错均为 `0`**（`errors: []`）：

| 离地高度 (AGL) | 视锥渲染树数 | 各级分布 `[LOD0, LOD1, LOD2, LOD3, LOD4, LOD5]` | 树林总三角面 | 结论 |
|---|---|---|---|---|
| `22.4m` | `32` | `[32, 0, 0, 0, 0, 0]` | `430.3k` | 近景 100% 原树，无过早抽稀 |
| `54.7m` | `77` | `[77, 0, 0, 0, 0, 0]` | `1,053.7k` | 80m 内保持全量 LOD0 |
| `111.0m` | `463` | `[0, 283, 180, 0, 0, 0]` | `1,756.9k` | 高度进入 LOD1，远景按远度自然过渡到方块化 LOD2，无刀切 |
| `241.0m` | `812` | `[0, 0, 608, 204, 0, 0]` | `892.4k` | LOD2 → LOD3 小聚团平滑过渡 |
| `497.4m` | `1,288` | `[0, 0, 0, 1288, 0, 0]` | `593.8k` | 中高空稳定控制在 600k 面以内 |
| `10.30km`（星球视角） | `30,000 / 30,000` | `[0, 0, 0, 0, 0, 30000]` | `402.0k` | 全星球 30,000 棵零丢树，仅 402k 面 |

---

## 7. 后续可调优方向（供参考）
- 若在真机上需要调整默认抽稀手感，只需修改 `js/mega_grassland_20km.js` 中的 `planetLodConfig` 初始值及 `js/main.js` 中的重置默认值，并重新执行 `node build_standalone.js` 编译 `index_standalone.html`。
