# 《星纪工厂》中世纪自发展小镇演化研究与原型交接简报（供反重力参考与深度优化）

- **整理方**：Gemini07（场景生成）
- **定位说明**：本文档不是“按步骤照搬的指令清单”，而是把**现有代码问题、用户已确认的设计方向、我们的 2D 原型做法与局限、以及参考的 GitHub 原代码精确地址**完整同步给你。期望你结合仓库原代码独立思考，在架构、算法自然度与可玩性上做出比本原型更好的方案。

---

## 一、参考的 GitHub 仓库与精确源码地址（基准分支 `main`，`HEAD = f283e45`）

主仓库：`https://github.com/1322596900qq-netizen/stellar-era-works_demo`

1. **待演进的现有场景项目（`中世纪自发展小镇`）**
   - 目录：`https://github.com/1322596900qq-netizen/stellar-era-works_demo/tree/main/code/js_demo/%E5%9C%BA%E6%99%AF/%E4%B8%AD%E4%B8%96%E7%BA%AA%E8%87%AA%E5%8F%91%E5%B1%95%E5%B0%8F%E9%95%87`
   - 核心演化模拟：`code/js_demo/场景/中世纪自发展小镇/js/settlement_faction_sim.js`
   - 地图与森林渲染：`code/js_demo/场景/中世纪自发展小镇/js/world_map_forest.js`
   - 建造施工系统：`code/js_demo/场景/中世纪自发展小镇/js/building_construction_system.js`
   - 配置与入口：`code/js_demo/场景/中世纪自发展小镇/js/config_medieval.js`、`js/main.js`

2. **用户已审核通过的终态参考（`Gemini06` 高密度中世纪老城 & 原生分形地形）**
   - **原生分形山脉/湖泊 + 边缘张量场**（`BayTerrainField`）：
     `https://github.com/1322596900qq-netizen/stellar-era-works_demo/blob/main/code/js_demo/%E5%9F%8E%E5%B8%82%E7%94%9F%E6%88%90/Gemini06_CrossEra_Exp/src/vendor_g02/bay_terrain_field.js`
   - **中世纪路网与致密街块生成器**（`TownGenerator`）：
     `https://github.com/1322596900qq-netizen/stellar-era-works_demo/blob/main/code/js_demo/%E5%9F%8E%E5%B8%82%E7%94%9F%E6%88%90/Gemini06_CrossEra_Exp/src/medieval/town_generator.js`
   - **几何辅助库**（`geometry.js`）：
     `https://github.com/1322596900qq-netizen/stellar-era-works_demo/blob/main/code/js_demo/%E5%9F%8E%E5%B8%82%E7%94%9F%E6%88%90/Gemini06_CrossEra_Exp/src/medieval/geometry.js`
   - **用户审核通过的 3,574 栋老城终态底图数据**（`反重力02`）：
     `https://github.com/1322596900qq-netizen/stellar-era-works_demo/blob/main/code/js_demo/%E5%9F%8E%E5%B8%82%E7%94%9F%E6%88%90/%E5%8F%8D%E9%87%8D%E5%8A%9B02/data/era1_medieval_stations_base.json`

3. **建议的最终提交位置（供参考，可按仓库习惯微调）**
   - 场景代码：`code/js_demo/场景/中世纪自发展小镇/`
   - 文档与调研资料：`docs/城市生成/Gemini07_场景生成/`（本包已附带由 Google 文档转换的完整文献综述 Markdown）

---

## 二、背景问题：为什么当前 `中世纪自发展小镇` 长不成 `Gemini06` 的老城？

我们对当前 `settlement_faction_sim.js` 跑了无头模拟并核对了几何统计，发现它在机制上被锁死在“阶段 1 稀疏小村”：
- **强制大圆排斥**：建筑选址使用固定大圆碰撞（自身半径 + 2.8m、邻居半径 + 2.2m，强制留出 ≥ 5m 空隙），导致建成区覆盖率停在 **13.3%**，平均房距 **9.3–10.3m**，无法形成连排街墙。
- **纯树状路网**：每次新建房屋向核心拉一条连接线，缺乏闭环街廓与主/次/巷层级分化。
- **线性外扩无挤压**：随建筑数增多直接放大 `territoryRadius`（最大 260m），缺少历史城市形态学中“先填满核心临街面、再纵向切分/后院填充（Burgage Cycle）”的致密化过程（详见同目录《中世纪聚落从稀疏到紧密的演化机制与文献综述.md》）。

---

## 三、用户已拍板的核心设计方向与硬约束

以下是用户明确认可的方向与红线（具体算法架构由你自由设计，只要满足效果与红线即可）：

1. **从稀疏到稠密的自然演进**：小镇应能从早期稀疏村落，随人口/资源发展平滑长成 `Gemini06` 级别的致密有机中世纪老城（而非一开局就满城，也不是永远稀疏）。
2. **“暗线”思路（Latent Masterplan）限制建筑生长倾向**：给小镇设置一条潜在的生长暗线，让自发建筑沿暗线街廓有序生长，避免无序散点；遇到大型建筑插入或玩家干预时，重新计算受影响区域的暗线。
3. **真实分形地形 + 仅边缘生效的张量场**：
   - 地貌风格需与 `Gemini06` 原生 `BayTerrainField` 一致（不规则分形山脊 + 自然湖泊，**不要平滑椭圆假山**）。
   - **张量场克制原则**：地形张量场**几乎只在地形边缘才影响中世纪道路**，引导外围路顺山脚/湖岸自然绕行；老城腹地保持中世纪有机放射感，不被张量场拉直或畸变。
   - **硬红线**：0 穿山路段、0 穿湖路段、0 压山/压水建筑、无孤立断头路。
4. **资源点与生态联动**：山麓采石场、浆果丛林、周边原始森林应真实参与空间约束与扩城互动（例如扩城动态伐林、资源点避让或作为经济生长锚点）。
5. **玩家干预触发局部重算**：玩家放置大型建筑（如城堡、大教堂、大集市等）时，只局部重算周边受阻断的暗线与建筑排布，尽量保持未受影响区域稳定不跳变。
6. **道路三级分级与石板/土路材质规范**（城内统一三级，无四级路；一级保留给城际高速）：
   - **二级主干道（`major`）**：**石板道路，且宽度显著大于次干道**（参考全宽 ~7–8m）
   - **二级次干道（`arterial`）**：**石板道路，但比主干道窄**（参考全宽 ~4–4.8m）
   - **三级街巷 / 次级巷道（`minor`）**：**土路**（非石板，参考全宽 ~1.8–2.4m）

---

## 四、Gemini07 的原型做法、实测数据与已知局限（供你参考与超越）

为了让用户先看到直观效果，我们在本包中附带了纯 JS 验证原型（`code/js_demo/场景/中世纪自发展小镇/js/latent_skeleton_engine.js` 与 `tools/` 下两个 Node 回归脚本，以及 `preview/` 下两张 4 合 1 对比图）。以下是我们的做法说明与**刻意留给你优化的空间**：

1. **我们怎么做的**：
   - **地形与暗线底盘**：直接实例化 `BayTerrainField(512, 3600)`（`inland_hills` 模板）并传给 `TownGenerator.generateTown({ sizePreset: 'metropolis', terrainBlocked })` 生成完整暗线蓝图（4 种子实测 `3,086–4,578` 栋建筑）。
   - **边缘张量场与零穿山**：仅对距山/湖 `<= 85m` 的外围触碰路段采样 `bf.sampleBoundaryTensor()` 做切向偏转，再通过 5 点采样校验 + 中心广场 BFS 连通裁剪清零穿山与孤立断头路。
   - **资源点**：在距山体 `<= 45m` 的平地自动放置采石场，在开阔平地放置浆果林，在低海拔区撒布森林并在建成区 24m 内动态清除。
   - **玩家干预局部重算**：以玩家大型建筑为中心划定局部重算圈（`R ≈ 165–175m`），圈外 100% 冻结（实测全局路网保留率 **94.9%**），圈内清理碰撞旧路，沿玩家建筑外廓生成倒角环建绕行路并回接被切断的 Portal 端点，随后沿新路重排周边建筑。

2. **原型已知的局限（期待你用更高思考深度做出更好方案）**：
   - **局部绕行仍偏几何化**：原型里绕着玩家建筑生成的是“倒角矩形环路 + 简单直线回接”，中世纪有机弯曲感还有很大提升空间——你可以考虑基于局部张量场/流线追踪、A* 绕障平滑样条，或局部重跑 `TownGenerator` 子图缝合，让绕行路与原生老城肌理完全融为一体。
   - **暗线显化与经济模拟尚未深度耦合**：原型里的 `sampleGrowthStage` 目前仅按距中心距离 + 随机扰动做渐进显化；结合 `settlement_faction_sim.js` 真实的采石、浆果采集、人口与仓储物流，完全可以做成**资源/地价驱动的动态堡地切分（Mediation）与真实需求驱动的暗线生长**。
   - **多时代/玩家多建筑叠加**：如果玩家连续落子多座大型建筑、或者自己手绘了部分道路，局部重算区域重叠时的拓扑融合与增量更新机制，也值得你从底层重新设计得更优雅。

---

## 五、本交接包目录一览

- `ANTIGRAVITY_BRIEFING.md`（本简报副本）
- `docs/城市生成/Gemini07_场景生成/中世纪聚落从稀疏到紧密的演化机制与文献综述.md`（从 Google 文档转换的完整文献与形态学综述）
- `docs/城市生成/Gemini07_场景生成/preview/Gemini06_RealBayTerrain_EdgeTensor_4Seeds.jpg`（4 种子原生山脉 + 边缘张量场参考效果）
- `docs/城市生成/Gemini07_场景生成/preview/Gemini07_PlayerIntervention_LocalRebake_4Panels.jpg`（发展前 / 无干预 / 有干预 / 路网 Diff 四图参考效果）
- `code/js_demo/场景/中世纪自发展小镇/js/latent_skeleton_engine.js`（Gemini07 纯 JS 参考原型，供对照理解，无需照搬）
- `code/js_demo/场景/中世纪自发展小镇/tools/gen_real_bay_terrain.js` & `gen_player_intervention.js`（Node.js 无头验证脚本）
