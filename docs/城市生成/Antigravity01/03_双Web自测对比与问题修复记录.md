# 《星纪工厂 Antigravity01》双 Web 自测对比与问题修复记录

> **自测原则**：严格执行“无头全断言逻辑验证 + 双 Web 真实 Chromium 并发对比（自然科技资源演进 vs 快捷跳转对比 + `Deepseek01` vs `Antigravity01` 对比 + `index_standalone.html` 离线包冒烟）”，发现问题当场定位修复并复测至全部通过。

---

## 一、核心需求逐项验收结果（19/19 全量通过）

### 1.1 开局状态与零作弊红线校验（`seed=2026`）
| 验收项 | 预期要求 | 实测结果（Node 无头 + Chromium UI 双重确认） | 状态 |
|---|---|---|---|
| 彻底删除直建作弊 | 无 `_stepHighSpeedCatchUp`、无免费沥青升级 | `typeof sim._stepHighSpeedCatchUp === 'undefined'`；全道路/城墙/翻修/工坊均实扣建材并经施工队建造 | ✅ PASS |
| 时代节点仅作上层观测 | `EraTimelineManager` 零底层干预 | `sim.timeline.isObserverOnly === true`，仅单向映射科技解锁进度 | ✅ PASS |
| 开局严格 0 马车/0 机动载具 | 点科技后建作坊手搓，绝不凭空刷新 | Day-1 `horse_cart=0, truck=0, car=0, locomotive=0, ship=0`，主力物流=`徒步搬运工 (porter)` | ✅ PASS |
| 有限初始库存 | 禁止无限工厂，迫使采集一级资源 | Day-1 有限库存 `wood:45, stone:35, ore:10, grain:80, plank:30, brick:10`，很快耗尽并转向小镇采运 | ✅ PASS |
| 玩家橘色工业区空地预留 | 内部不生成自动厂房 | `playerAgent.internalBuildings.length === 0`，地图标注 `🟧玩家工业区(空地预留)` | ✅ PASS |
| 施工车土路半速 + 0 跨水违例 | 允许土路 `0.5×` 速到达断裂蓝图，禁入 `T_RED` | 260 月全链路运行中 `waterViolations === 0`，最大停滞月数 `maxStallMonths = 2`（零死锁） | ✅ PASS |

### 1.2 手搓马车与载具严格因果时序实测（Node 260 月自然演进）
| 模拟月份 | 关键事件 | 实测验证值 |
|---|---|---|
| **M1** | 开局拓荒 | `horse_cart = 0`，`transportMode = 'porter'`（徒步搬运工向近郊林村/采石村拉料） |
| **M24** | 自然研发解锁 `e1_cloth`（马车与驿站） | 解锁当月 **`horse_cart === 0`**（严守“解锁科技不凭空刷马车”），自动生成 `ws_cart_workshop` 施工蓝图 |
| **M27** | 施工队实体建好 `手工马车作坊` | `ws_cart_workshop.state === 'built'`，市民上岗消耗木板启动手工生产 |
| **M28** | 首批手搓马车下线 | `horse_cart >= 1`（`M28 > M27 > M24`），物流编队自然升级为 `horse_cart` |
| **M49** | 自然研发解锁 `e1_regime`（社会体制） | 此时中世纪已真实建成 `497` 段街道 + `8/8` 闭合石城墙，自然跨入现代并外迁空地工业区 |
| **M110–M160** | 解锁炼钢/铁路/石化/内燃机并建成装配厂 | 累计真实采集一级资源 `29,177` 单位；机车 `12`、货轮 `10`、重卡 `5 → 54`、私家车 `48 → 1,200` 逐批制造上路 |

---

## 二、双 Web 对比：自然科技资源演进 vs 快捷跳转（`Antigravity01`, `seed=2026`）

> 目的：专门验证前序 AI “自然跑看不见卫星小镇和多个一级/二级中心，只有跳转才能看见”的顽疾是否已彻底解决。

| 对比维度 | 真实 Chromium 自然演进 (`×50`, 零跳转, 第 32 秒实测) | Node 无头自然演进 (`M260`, 零跳转) | Chromium 快捷跳转 (`T08`) | Chromium 快捷跳转 (`T11`) | 结论 |
|---|---|---|---|---|---|
| **观测时代与科技进度** | `T11` · `26/26`（按 T01→T11 全序自然触发） | `T11` · `26/26` | `T08` · `21/26` | `T11` · `26/26` | ✅ 科技驱动全链路平滑贯通 |
| **一级中心 / 二级中心** | 多核成型（三核大都市，全图满配） | **`3` 一级中心 + `9` 二级中心** | 首批副中心涌现 | **`3` 一级中心 + `6–9` 二级中心** | ✅ **自然演进同样长出全部多中心！** |
| **卫星资源小镇成长** | **8 座小镇全部成长至 `Lv.5 (×4.60)`** | 最高 **`Lv.5`**（镇内建成 `1,220` 段路） | 多座升级至 Lv.3–Lv.4 | **8 座 `Lv.5 核心产区 (×4.60)`** | ✅ **自然演进与跳转完全一致！** |
| **实体工坊与市民岗位** | **`55/55` 座建成 · `2,044` 岗位** | **`55/55` 座建成 · `910` 核心岗** | 蒸汽/钢铁/铁路工坊就绪 | **`55/55` 座建成 · `2,050` 岗位** | ✅ 手工与工业产线全量实体建成 |
| **手搓载具编队** | 马 `28` · 卡 `54` · 私家车 `1,200` · 机车 `12` · 船 `10` | 马 `28` · 卡 `54` · 车 `1,200` · 机车 `12` · 船 `10` | 马 `28` · 卡 `0` · 车 `0` · 火车 `6` · 船 `5` | 马 `28` · 卡 `54` · 车 `1,200` · 火车 `12` · 船 `5` | ✅ `T08` 严格 0 私家车/0 卡车，`T11` 满编 |
| **高速公路与立交** | **`111` 段**（3向11/4向11 · IC18 · 高架13%/隧道14%） | **`62` 段** | `0` 段（未到 `e3_asphalt`） | **`34–49` 段**（3向6–12/4向2–3 · IC9–10） | ✅ 自然演进高速网甚至更饱满 |
| **人口与农田粮仓上限** | **`25,640` / `30,000`**（严格受供粮上限约束） | 供粮上限 `30,000` | **`23,240` / `30,000`** | **`22,242 – 23,208` / `30,000`** | ✅ 人口-农田-粮仓耦合生效 |
| **一级资源累计真实采运** | 全程靠小镇一级仓 → 城市二级仓运转 | **`43,790` 单位**真实采运 | 持续采运 | 持续采运（8 镇一级仓动态吞吐） | ✅ 彻底消灭无限物资 |
| **离线包 `index_standalone.html`** | — | — | 跳转 `T06` 成功：`科技 14/26 · 道路 6,289 段 · 人口 9,400 / 供粮上限 18,528`，0 报错 | — | ✅ 单文件离线版完全可用 |

### 离线单文件版 `T06` 实测留档截图
![Antigravity01 离线单文件版 T06 实测](screenshots/antigravity01_standalone_t06.png)

---

## 三、自测与把关阶段发现并修复的问题清单（Bug Log）

| 编号 | 发现阶段 | 严重度 | 问题现象与根因 | 修复措施与验证状态 |
|---|---|---|---|---|
| **BUG-AGY-01** | 代码审计 | 🔴 严重 | `Deepseek01` 在 `road_growth.js` 埋入 `_stepHighSpeedCatchUp()` 与 `_stepCoreModernization()` 免费沥青翻修，绕过建材与施工队直接变出道路。 | 彻底删除两处作弊代码，全部道路、城墙、沥青升级均实扣 `economy_config.js` 材料并进入工地施工。（✅ 已验证） |
| **BUG-AGY-02** | 代码审计 | 🔴 严重 | `urban_traffic_lab.js:1063` 存在 `(this.stats.carOwnershipPct || 22)` 逻辑漏洞：即使 `carOwnershipPct === 0` 且 `craftedCars === 0`，只要修出高速就会强行按 22% 刷出私家车。 | 严格改为仅当 `tech.hasUnlocked('e3_mine2') && craftedCars > 0 && ownPct > 0` 才生成私家车并按手搓存量封顶。（✅ 已验证） |
| **BUG-AGY-03** | 无头 M1-M25 诊断 | 🔴 严重 | `resource_economy.js` 解锁林业小镇时漏判 `t.era === 'modern_far'`，导致 5.5km 外的现代远郊林镇第 1 月就解锁，开局 6 名徒步搬运工全部空手长途跋涉 10.8km，导致前 25 月 `extractedTotal === 0`。 | 补齐 `isFar` 科技门控，近郊中世纪村落开局即可徒步采运；禁止空载发车；每次卸货后按全市稀缺度与负载动态重选目标小镇。（✅ 已验证） |
| **BUG-AGY-04** | 无头 260 月自测 | 🔴 严重 | `ws_sawmill`、`ws_brick_kiln`、`ws_iron_smithy` 在同月内先于 `ws_cart_workshop` 执行并把 `wood` 抽到 `0`，且修路工地在月内频繁扣光 `wood/plank`，导致马车作坊建成后长期饿死产不出马车。 | ① `ws_cart_workshop` 改为消耗 `plank:5`；② 工坊按供应链层级顺序执行并保留共享原料安全垫；③ `reserveConstructionCost` 为未满编关键工坊与载具厂保留小额安全垫。（✅ M24 解锁→M27 建成→M28 造出首辆马车） |
| **BUG-AGY-05** | 无头 260 月自测 | 🟠 中等 | `blueprint_scheduler.js` 现代多中心阶段仍用单街区 `210m` 半径锁与 `maxStreets=5` 上限，导致 54 辆重卡与 96 工地槽位在后期闲置，自然演进城建规模远低于真实产能。 | 随 `subcenters.length` 与 `maxSitesCap` 动态扩展微批次与并发街道数，开启多中心并行施工，自然 260 月建成段数从 `652` 跃升至 **`6,289+`**。（✅ 已验证） |
| **BUG-AGY-06** | 无头 260 月自测 | 🟠 中等 | 科研产出偏快（`ws_school` `+10 RP/月` × 4 座），导致现代 12 项科技在 22 个月内全部点完。 | 在 `economy_config.js` 下调 `basePioneerRPPerMonth (5.5)`、`rpPerBuiltWorkshopPerMonth (0.22)`、`ws_school (2.5)`，使三时代演进节奏平滑贯穿 ~180 月。（✅ 已验证） |
| **BUG-AGY-07** | 接口一致性检查 | 🟡 轻微 | `getTransportMode(sim)` 返回字符串，而 `ui/app.js` 误读 `.label`；`resource_economy.js` 缺少 `workshopJobs/totalWorkshops/getStockCap` 别名。 | 新增 `getTransportModeInfo(sim)` 并在 `resource_economy.js` 补齐属性与别名。（✅ 已验证） |
| **BUG-AGY-08** | Chromium T11 压测 | 🔴 严重 | `player_factory_zone.js::syncFromSim()` 每月扫描 26,000 段 `sim.plannedSegments` 并 `splice`（`31.62ms/月`）；`_findConstructionPath` 绕过帧预算；`_getRoadGraph()` 每次新建包装对象导致 18,000 节点哈希桶每帧重建 16 次（`37.75ms/帧`）。 | 仅扫活跃蓝图 O(1) swap-pop、严守单帧寻路预算、哈希桶直接挂载 `nodes` 数组并复用图引用。浏览器 LOD2 `×50` 逻辑耗时从 **`33.93ms` 骤降至 `4.23ms`**（8.0× 提速）。（✅ 复测验证通过） |
| **BUG-AGY-09** | Chromium T11 复测 | 🟡 轻微 | `#perfBody` 显示 `LOD2视口高清快照(0)` 与 `DCEL 0面`（仅计数变量未累加/读错字段名），且资源镇面板出现 `Lv.5 Lv.5 核心产区` 重复前缀。 | 在 `road_renderer.js` 累加 `_vpRoadCacheHits`、`zoning_map.js` 记录 `_lastBuildMs`、`ui/app.js` 读取 `polygons.length` 并去掉重复 `Lv.` 前缀。（✅ 复测验证通过） |
| **BUG-AGY-10** | Chromium 截图复核 | 🟡 轻微 | 顶部 `.panel` 两行标题与 `#trafficMiniBar` 发生 `37px` 垂直重叠，遮挡了 `#hudStats`。 | 精简 `.panel-title` 为单行并将 `#trafficMiniBar`、`.te-panel`、`.param-panel` 下移至 `top: 136px/138px`，同步重打 `index_standalone.html`。（✅ 已修复） |
