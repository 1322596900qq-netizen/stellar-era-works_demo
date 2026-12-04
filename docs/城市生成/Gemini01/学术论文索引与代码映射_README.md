## doc_type: academic_paper_index_and_code_mapping
project: 星纪工厂 / TensorRoadsLab
drive_folder: https://drive.google.com/drive/folders/1oPOy_YgBQHiqsxNLw7fNmb-2WLRTCZiL
updated: 2026-12-04
audience: AI_Coding_Agents & Developers

# 星纪工厂 · 城市生成与路网演进学术论文资料库（README）

本索引记录《星纪工厂》城市程序化生成、张量场路网、多中心演进与城市发展吸引力所采用的全部核心学术论文与工程参考，明确每篇文献的**核心作用、解决的工程问题、数学公式及对应代码落位**。

## 一、张量场与程序化路网生成论文（First Nature & Road Topology）

### 1. Interactive Procedural Street Modeling (Chen et al., SIGGRAPH 2008)

* **链接**：[PDF 原文](https://www.sci.utah.edu/~chengu/street_sig08/street_sig08.pdf)

* **核心作用**：确立 2D 对称无迹张量场（Symmetric Traceless Tensor Field）的数学表示、多场源叠加、边界切向张量引导与拉普拉斯平滑算法。

* **解决的问题**：避免手工拼贴死板正交网格；让海湾海岸线、山麓等高线、湖泊与城市公园边界的走向自然平滑渗透至整片可建平原。

* **代码大致怎么写**：

  * `field/tensor.js`：用 `(m0, m1) = (r*cos(2θ), r*sin(2θ))` 表示张量，避免 180° 方向翻转跳变，支持无二义性加权叠加与双线性插值。

  * `world/bay_terrain_field.js`：对海岸线与山麓计算 128×128 两遍 Chamfer SDF，提取岸线/等高线切向张量并执行 14 轮离散拉普拉斯平滑。

  * `roads/streamlines.js`：沿张量主/次特征向量（`getMajor()` / `getMinor()`）执行 RK4 四阶龙格-库塔流线积分。

### 2. ProbableTrain / MapGenerator (Procedural City Street Generation)

* **链接**：[GitHub 仓库](https://github.com/probabletrain/mapgenerator)

* **核心作用**：提供轻量级浏览器端张量场流线 + `SpatialGrid` 间距控制（`dSep` / `dTest`）+ T 字吸附截断的工程范式。

* **解决的问题**：防止道路彼此压线重叠（叠罗汉），实现主干 → 次干 → 支路的分级流线探索。

* **代码大致怎么写**：

  * `roads/streamlines.js`：`SpatialGrid` 维护采样点桶，新流线播种前检查 `hasNear(x, y, dSep)`，积分中用 `findNearest(x, y, dTest)` 触发 T 字路口吸附止步。

### 3. Elementary Processes Governing the Evolution of Road Networks (Strano et al., 2012)

* **链接**：[arXiv:1203.0300](https://arxiv.org/abs/1203.0300)

* **核心作用**：实证揭示真实城市路网演化的两大基本过程——**探索（Exploration，稀疏主干先圈地）**与**加密（Densification，次干与细街后填缝）**。

* **解决的问题**：消除早期版本“一圈一圈全密推进”与“同心圆膜”假象，构建真实历史演化节奏。

* **代码大致怎么写**：

  * `roads/streamlines.js` & `simulation/road_growth.js`：在 `getWaveScore` 中拉开 `major / arterial / minor` 的 `tierLag`（`0 / 0.095 / 0.195`），外围先由稀疏 `major` 圈地，内圈滞后加密 `arterial` 与 `minor`。

### 4. Nodes vs. Linkages & Highway Non-Development Principle (TF2 Wiki & Rodrigue)

* **链接**：[Transport Fever 2: Streets and Tracks](https://www.transportfever2.com/wiki/gamemanual/streetstracks.html) | [Transportation and the Urban Form](https://transportgeography.org/contents/chapter8/transportation-urban-form/)

* **核心作用**：阐明全封闭高速公路属于“连接通道（Linkage）”而非“沿线开发触发器”，开发只在节点（Nodes：主城、立交出入口 IC、卫星镇）聚集。

* **解决的问题**：根治现代城市沿城际高速无限拉长的“海星长腿”畸形结构，并确立高速与地面道路双层拓扑隔离（严禁平交）。

* **代码大致怎么写**：

  * `field/tensor_field.js`：野外高速沿线开发吸引势归零（`0.0`），仅在主城近郊 IC 出口处留微弱吸引。

  * `roads/road_graph.js` & `roads/highway_network.js`：建立 `hw` 与 `st` 双层隔离寻路图，仅在 `Service IC` 显式焊接匝道边。

### 5. Urban Block Scale & Hierarchy Report (World Bank)

* **链接**：[World Bank PDF](https://documents1.worldbank.org/curated/en/099050124115211048/pdf/P156504199ce9f09b1893415fa45090ea63.pdf)

* **核心作用**：给出真实城市核心区细密街区（50–100m）→ 中圈（150–250m）→ 郊区工业/设施超大街区（300–600m）的实证尺度梯度。

* **解决的问题**：解决全图均匀密饼、郊区无法留出大块工业/农田用地的问题。

* **代码大致怎么写**：

  * `world/target_density_map.js` & `roads/streamlines.js`：三圈层门槛解耦（`majorMinD / arterialMinD / minorMinD`）+ 郊区动态放大 `dSep`（1x → 2x → 3x → 3.8x）。

## 二、城市吸引度、多中心与非地形演化论文（Second Nature & Attractiveness）

### 6. First Nature vs. Second Nature Geography (Beijing-Tianjin-Hebei Location Study, 2025)

* **链接**：[ResearchGate 原文](https://www.researchgate.net/publication/396796370_From_Policy-Driven_to_Park_Clustering_Evolution_and_Attribution_of_Location_Selection_for_Pollution-Intensive_Industries_in_the_Beijing-Tianjin-Hebei_Urban_Agglomeration)

* **核心作用**：将区位吸引力清晰解耦为**第一自然（地形、水体、坡度）**与**第二自然（市场规模、产业集聚、交通可达性、园区规划）**。

* **解决的问题**：明确架构边界——地形全部交给地形张量场与可建掩码，而城市内部的非均匀开发必须由“第二自然吸引场”驱动。

* **代码大致怎么写**：

  * `world/bay_terrain_field.js`（第一自然阻挡与切向张量）与 `field/tensor_field.js`（第二自然吸引力 160² 静态 LUT）完全解耦。

### 7. Modeling the Spatial Growth of Cities (2026 Review) & Spatial Drivers of Urban Growth (MDPI, 2025)

* **链接**：[arXiv:2510.03045v2](https://arxiv.org/html/2510.03045v2) | [MDPI IJGI 14(2):44](https://www.mdpi.com/2220-9964/14/2/44)

* **核心作用**：证明交通可达性（距主干道/高速 IC/已建城区通达度）是比单纯人口增长更强的城市扩张驱动力，高中心性节点与高密度之间存在正反馈闭环。

* **解决的问题**：解释并建模城市为何沿交通干道和枢纽节点优先扩展、连片生长而非在荒野随机孤立开花。

* **代码大致怎么写**：

  * `field/tensor_field.js`：在基础吸引势中叠加主城↔一级中心连通走廊势能与近核高速出口可达性加成；`simulation/road_growth.js` 优先从已建干道开放前沿连片外延。

### 8. Modeling the Polycentric Transition of Cities (Louf & Barthelemy, PRL / arXiv:1309.3961)

* **链接**：[arXiv:1309.3961](https://arxiv.org/pdf/1309.3961)

* **核心作用**：基于 Fujita–Ogawa 空间经济学，证明**集聚外部性（拉向中心）**与**通勤拥堵/地租成本（撕裂单中心）**的博弈必然使大都市演化出**非均匀分布的多中心（Polycentric Subcenters）**，且每个候选中心具备异质固有吸引力 $\eta_j$。

* **解决的问题**：打破“单核摊大饼”和“次中心均匀等角排布在圆周上”的人工感。

* **代码大致怎么写**：

  * `simulation/road_growth.js` & `field/tensor_field.js`：为每个一/二级中心赋予异质吸引力 `sc.eta ∈ [0.85, 1.25]` 与非对称瓣 `sc.lobePhase`；新中心选址强制与已有核心保持最小排斥间距（拥堵撕裂效应），并在卫星镇走廊完成后才立项一级新区。

### 9. Network-Based Huff Gravity Model for Urban Clusters (Huff, 1964 / Modern Extensions 2025)

* **链接**：[Network Huff Model Preprint](https://media.voog.com/0000/0036/2451/files/patronage%20of%20urban%20commercial%20clusters%20preprint.pdf) | [Huff Gravity Model Applications (2025)](https://www.researchgate.net/publication/389361077_Huff_gravity_model_applications_A_data_driven_machine_learning_modelfor_store_close_decisions_strategy_assessing_the_efficacy_of_market_share_models_using_this_approach_on_large-scale_transactional_da)

* **核心作用**：给出多中心引力叠加公式 $G_{ij} \propto W_j^\alpha e^{-\beta D_{ij}}$，描述地块在不同规模中心之间的吸引力竞争与叠加。

* **解决的问题**：合理平衡主城核、一级中心（高新/天府）、二级副中心与外围卫星镇的辐射权重，避免卫星镇反客为主吞掉主城或圈外荒野无限漫灌。

* **代码大致怎么写**：

  * `field/tensor_field.js` `_evalBaseAttractionRaw()`：按中心等级权重 $W_j$ 与衰减半径计算引力场，严格收紧圈外隐形裙边防止荒野摊饼。

### 10. Urban Amenities & Beautiful City (568-Paper Review 2026 & Carlino & Saiz, MIT/FRBP)

* **链接**：[Research Trends on Urban Amenities (2026)](https://www.researchgate.net/publication/414551313_Research_Trends_and_Future_Agenda_on_Urban_Amenities_A_Bibliometric_Analysis_and_Critical_Review) | [Beautiful City: Leisure Amenities and Urban Growth](https://www.philadelphiafed.org/-/media/frbp/assets/working-papers/2019/wp19-16.pdf)

* **核心作用**：量化证实城市宜居设施（公园绿地、滨湖/滨海景观、公共文娱设施）会显著抬升周边地块的开发吸引力与地价。

* **解决的问题**：改变旧版只把湿地公园/城市小湖当“障碍物躲开”的做法，在公园/湖岸外围 140m–480m 赋予正向宜居吸引环带，拉动辐射圈内濒水/临园空地优先开发。

* **代码大致怎么写**：

  * `field/tensor_field.js` `_evalBaseAttractionRaw()`：遍历 `terrain.features`（公园/小湖/湿地），对距离 `d ∈ [r, r + 480]` 的可建平地叠加温和正向宜居势 `+0.13 * exp(-((d - (r + 120)) / 240)^2)`（受郊区稀疏上限保护）。

### 11. White & Engelen Cellular Automata: Multiplicative Skewed Perturbation (Pinto & Antunes Survey)

* **链接**：[UPCommons Literature Survey](https://upcommons.upc.edu/bitstreams/eb51ea8a-1f05-40a7-93ab-8d0a815c17f2/download)

* **核心作用**：提出在城市发展潜力上乘以**重尾偏态随机因子** $S(x,y)$（绝大多数区域接近 1，少数随机风口片区显著 $>1$），比普通高斯噪声更能模拟真实城市的非对称片区兴衰。

* **解决的问题**：打破同心圆饼形态，同时避免深负值 FBM 噪声在辐射圈内挖出莫名其妙的空白死坑。

* **代码大致怎么写**：

  * `field/tensor_field.js`：`skewS = 0.92 + 0.45 * pow(max(0, fbm - 0.38) / 0.62, 2.2)`，烘焙进 160² 静态 LUT，并用 `TargetDensityMap` 锁死郊区稀疏门槛。

### 12. Agglomeration Diminishing Returns & Utility-Driven Urban Evolution (2023 / 2026)

* **链接**：[Human Capital Agglomeration in China (Emerald, 2026)](https://www.emerald.com/ijse/article/53/11/1696/1384289/Human-capital-agglomeration-urbanisation-and) | [Utility-Driven Spatiotemporal Evolution (PMC10081807, 2023)](https://pmc.ncbi.nlm.nih.gov/articles/PMC10081807/)

* **核心作用**：指出集聚收益在超高密度核心处存在边际递减与拥堵拐点，配合局部承载力模型自然形成饱和收口与多中心外溢。

* **解决的问题**：支撑**去时间化局部 Logistic 发展模型**（$\Delta N_i \propto u_i (1 - u_i)$）：老城饱和自动降速，新区或战后受损区因局部 $u_i$ 较低自动获得高发展势能。

* **代码大致怎么写**：

  * `simulation/road_growth.js` `_stepLocalRegionGrowth()` + `world/target_density_map.js`：每个中心独立核算 `(Ni, Ki, ui)`，不依赖时间 `t`，并按 8 方位扇区优先补齐该中心最空的可建平地象限。
## 三、高速公路建制门槛与分级时序规范（Highway Thresholds & Multi-Center Pacing）

### 13. FHWA Highway Functional Classification Guidelines & Handbook
* **链接**：[FHWA Guidelines PDF](https://www.dot.state.mn.us/planning/program/pdf/FHWA%20Guidelines.pdf) | [Functional Classification Handbook](https://www.r2ctpo.org/wp-content/uploads/Functional-Classification-Handbook.pdf)
* **核心作用**：明确高速公路/主干快线（Principal Arterial / Freeway）的城镇规模与交通量（AADT）准入门槛——高速服务于人口 ≥ 2.5万~5万的成熟城镇群，而小规模聚落（< 5,000 人）严格仅由农村干道/集散道路（Arterial/Collector）连通，绝不提前修全封闭高速。
* **解决的问题**：根治“城未建、高速先行”的违和现象，建立“地面干道先行 → 城镇规模达标（≥ 1.0 km 直径）→ 按需立项高速”的真实演进次序。
* **代码大致怎么写**：
  * `roads/highway_network.js`：在 `_collectNodes()` 与动态高速规划中强制调用 `sim.getNodeBuiltDiameter(x, y)`，凡直径 `< 1000 m` 的卫星镇或新生副中心一律禁止作为高速端点。
  * `simulation/road_growth.js`：`_spawnGroundCorridorsToFarHub()` 在 T08 先修建 2 条地面一级干道走廊（道路先行），禁止提前触发高速。

### 14. 交通运输部《公路工程技术标准》(JTG B01) & 《城市道路交通规划设计规范》(GB 50220-95)
* **链接**：[JTG B01 标准原文](https://xxgk.mot.gov.cn/jigou/glj/202006/P020200623696253534010.pdf) | [GB 50220-95 规范原文](http://wxghy.com/upload/file/2019/07/25/13092278954.pdf)
* **核心作用**：确立公路等级严格依据路网功能、预测交通量（AADT）与服务水平分级核定；城镇早期优先以二级/三级双车道地面公路承担混合交通与集散功能，且大中城市对外必须具备多条主干出口（≥ 2~3 条通道）消除单通道瓶颈，随后才在饱和走廊上升级全立交高速公路。
* **解决的问题**：为 **T08 → T09** 的双通道走廊达标判定（至少 2 座卫星镇直径 ≥ 500 m 且各连通 ≥ 2 条地面走廊）与 **T09 → T10** 的三核分阶段立项（第二一级中心直径 ≥ 3.0 km 且带 ≥ 2 座二级中心）提供国标工程依据。
* **代码大致怎么写**：
  * `simulation/road_growth.js`：`getT08CorridorProgress()`（500 m 直径 + 双地面走廊门槛）与 `getPrimaryCenterProgress()`（基于 Voronoi 归属的 3.0 km 真实直径 + 归属二级中心 ≥ 2 门槛）。
  * `simulation/era_timeline.js`：扩展为 T01–T11 完整 11 阶段时序状态机。

### 15. Transport Fever 2 Wiki: Streets and Tracks（交通模拟工程参考）
* **链接**：[Transport Fever 2 Wiki](https://www.transportfever2.com/wiki/gamemanual/streetstracks.html)
* **核心作用**：验证经典交通建设模拟游戏的核心设计范式——城镇与资源点开局仅以普通乡间/城际地面道路连通，随城镇扩容与客货运量攀升再逐步升级干道与立交高速。
* **解决的问题**：确保玩家视角下的阶段节奏自然可信：先看地面双通道带动卫星镇生长，再看高新一级中心与成熟城镇逐步接入高速网，最后触发天府第三一级中心实现三核合龙。
* **代码大致怎么写**：
  * `simulation/road_growth.js` + `roads/highway_network.js`：T08 纯地面双走廊联通 + T09 1.0 km 规模门槛高速 + T10 天府三核联动。
