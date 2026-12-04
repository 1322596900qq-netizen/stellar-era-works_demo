## doc_type: troubleshooting_and_postmortem_for_ai
project: 星纪工厂 / TensorRoadsLab
latest_version: v9.14
target_platforms: \[WebJS_ES6, Unity_CSharp\]
audience: AI_Coding_Agents (Antigravity, Cursor, Gemini, Claude)

# TensorRoads 问题排查与防再犯手册（AI 专用 Markdown 版 · v3.1 → v9.14）

## 0. 全局防再犯检查表（`@AI_ANTI_PATTERNS` — 每次改代码前必读）

```
[AP-01] 绝不把高频动态量塞进低频静态缓存签名：
  v9.11 把 highways.length 和 _matureOuterBoost 写进 256² LUT 签名，导致 10 年重烘 46 次、单次卡死 6.9s（占 CPU 97.8%）。
  => 正确做法：静态基础场（160² LUT）与高频动态量（40×40 高速空间哈希、外扩势能）彻底解耦，查询时 O(1) 实时叠加。

[AP-02] 绝不在事件回调或灾损重建中调用全局 expandHorizonTo()：
  v8.0–v9.12 在 hasActiveRecon 与 _triggerReconstruction 中调用全局 expandHorizonTo()，导致丢一颗核弹唤醒全城沉睡队列大兴土木 14 个月。
  => 正确做法：所有破坏/拆除/战后重建必须严格限定在受损局部框 (cx, cy, r) 内，走 expandSpecificTips(..., { boundsBox, targetDensityMap })。

[AP-03] 绝不靠 array.length 判脏静态缓存：
  v9.12 的 _staticTerrCache 只比对 features.length / parks.length；刷新绿化若恰好随机出相同数量会命中旧缓存。
  => 正确做法：使用单调自增版本号（TerrainManager.terrainVersion / TensorField.configVersion / HighwayNetwork.edgesVersion）。

[AP-04] 绝不在数学模型里混用不同量纲的数值，也绝不把时间变量 t 写进区域成长率：
  v9.13 的 TargetDensityMap 把 TIER_TARGET_WEIGHT 设为 [0, 2.2, 6.8, 14.5]，比真实 _incRoadCount（38~52/格）低 3 倍，导致高新一级中心刚长 35% 就误判 ui=100% 停工。
  => 正确做法：目标权重必须与实际统计网格同量纲校准（[0, 7.5, 21.0, 44.0]）；区域发展方程只依赖局部状态 (Ni, Ki)，不含 totalMonths。

[AP-05] 绝不用“单波次 + 极小交叉上限”去修高密核心区：
  v9.13 重建高密核爆区时只跑 1 波且 maxCrossSpawns=6，把原本上百条街的高密核心修成了稀疏大路骨架。
  => 正确做法：按 TargetDensityMap 分 4 波次渐进重建（Wave 1 主干骨架 -> Wave 2 次干加密 -> Wave 3-4 三级细街补全；稀疏区自动跳过第 2-4 波）。

[AP-06] 绝不在热循环中全量扫描只增不减的历史数组或无条件写 DOM：
  plannedSegments 后期达 35,000+ 段（95% 已建/取消），全量遍历耗时 33ms/月；60Hz 重写 innerHTML 制造海量 GC。
  => 正确做法：维护轻量 activePlannedSegments（O(1) swap-pop）、O(1) 增量统计、DOM 脏签名守卫、6ms 帧预算熔断。

[AP-07] 绝不靠猜测做性能优化：
  必须先跑真实长周期（200年 ×50倍速）逐函数 Profiling 拿到真数据，按木桶短板法则逐轮击穿并做前后对比。

```

## 1. 近期核心深度复盘（v9.11 → v9.14）

### Case 52 (v9.11 → v9.12): 盲改“反向优化”卡死 vs. 250 年手机 90 FPS 突破

* **Symptom**:

  * `v9.8` 基线（海港城市 200 年 ×50 倍速）：WebJS 总耗 `321.8s`（Y150 月均 `158.25ms`），Unity Y120–Y200 仅 `3.0 FPS (337.17ms/帧)`，161 次 Full GC。

  * `v9.11` 盲改上线后反而慢 21 倍：WebJS 前 12 年耗时 `146.5s`（Y10 月均 `1,068.10ms`，单月尖峰 `6,907.33ms`）。

* **Root Cause (`v9.11` 失败原因)**:

  1. `field/tensor_field.js` `_computeLutSig()` 绑定了高频变化的 `highways.length` 和 `_matureOuterBoost`，每修 1 段高速就重烘 65,536 格，每格暴力遍历 88 条高速折线（10 年重烘 46 次，占 CPU **97.8%**）。

  2. `invalidateFieldRegion()` 写了却从未被调用。

  3. 漏抓 4 个长尾真凶：高速规划器建完后永不停机（后 180 年空转 2,209 次）、`buildServiceICs` 四层无 AABB 嵌套（单次 3,100 万次求交，峰值 `219.7ms`）、`commitModern` 每月重复算 `getWaveScore` + 81 格 `hasCrossRoadNear`、`DrawCrossField` 每帧无缓存重绘（Unity 单帧 `86.34ms`）。

  4. 引入 3 个新 Bug：近景直绘未清空 `_newlyBuiltSegs` 内存泄漏；按单端点裁剪吃掉跨屏长直路；离屏缓存签名漏含 `hubs[0]`。

* **Fix (`v9.12` 反重力 Extra 双端同步改造)**:

  * **Round-1（逻辑层）**：160×160 三通道解耦基础静态 LUT（剥离高速与外扩，200 年仅烘 7–8 次，命中率 99.1%）+ 40×40 高速折线空间哈希 + 高速规划 24 月智能退避 + 59×59 增量道路密度网格 + 静态地形代价缓存 + 副中心 6 月退避 & 有界抽样 + 公园早退 + 6ms 帧预算熔断。

  * **Round-2（渲染层 + 残余尖刺）**：`buildServiceICs` 与高速自交三级 AABB 粗筛（`219.7ms -> 16.1ms`）+ `WaveScore` 版本记忆化 & `hitCross` 单向锁存（`82.1s -> 1.8s`）+ WebJS `_crossCacheCanvas` 离屏十字场缓存（渲染 `41.4ms -> 0.20ms`）+ Unity 7 级 RenderQueue 缓存 & 6 桶不可变封口 Chunk 网格（渲染 `144.3ms -> 0.35ms`）。

* **Verified Result**: WebJS 200 年 `321.8s -> 6.61–11.19s`（Y200 月均 `1.16–2.28ms`）；Unity 后期 `3.0 FPS -> 665–737 raw FPS`（手机 250 年稳跑 60–90 FPS），GC `161 -> 12` 次。

### Case 53 (v9.13): “丢核弹反而唤醒全城大建设”根因与纯事件驱动重构

* **Symptom**: T10 后期城市基本停止建设，但丢一颗核弹后不仅弹坑周围重建，全城各处突然重新大兴土木。

* **Root Cause**:

  1. `builtR >= 0.945` 后常规月循环不再调用全局 `expandHorizonTo()`，大量未消化种子沉睡在 `_hQueues` / `_hTips` 中。

  2. 核弹 3 波冷却后进入 `rebuilding` 状态持续 14 个月，`hasActiveRecon === true` 连续 14 个月触发了 `simulation/road_growth.js` 与 `planning/reconstruction_manager.js` 中的全局 `expandHorizonTo(0.975)`，叠加 `releaseRoadQuota()` 返还配额与高速唤醒，把全图沉睡队列一口气倾泻出来。

* **Fix (`v9.13`)**:

  * 新增 `core/city_event_bus.js`（`CityEventBus` + `PEACE / WARTIME / RECONSTRUCTION` 三态 + `@AI_RULE` 强制规范）。

  * 战时（`WARTIME`）彻底冻结民用扩张与重建倒计时；安全后方玩家建造走 `PLAYER_BUILD` 局部事件；停战 `WAR_END` 统一局部重建。

  * 新增 `world/target_density_map.js`（160×160 动态疏密目标图，仅事件触发局部更新，零轮询）。

  * 彻底移除 `hasActiveRecon` 与 `_triggerReconstruction` 中的全局 `expandHorizonTo()`，改为严格局部包围盒 `expandSpecificTips()`。

  * 废除硬编码 `_matureSpawnedCount >= 420` 与时间依赖，改用去时间化局部区域模型 $(N_i, K_i)$；在 160² 静态基础 LUT 中融入 White & Engelen 偏态乘性扰动 $S_{\text{skew}}$ 与 Louf & Barthelemy 异质中心吸引力 $\eta_j$。

  * 加固 v9.12 遗留风险：`TerrainManager.terrainVersion`、`TensorField.configVersion`、`_recountBuiltStats` 重置 `hitCross`。

### Case 54 (v9.14): 手机实测 4 项关键问题排查与修复

* **Issue 54-1: 第 349 年高新一级中心仍未出圈（大面积可建绿地空白）**

  * **Root Cause**: `world/target_density_map.js` 中 `TIER_TARGET_WEIGHT = [0, 2.2, 6.8, 14.5]` 比实际 `_incRoadCount`（密集格 `38~52`）低约 3 倍，导致高新区刚发育 35% 面积时 $N_i$ 就超过虚低 $K_i$（$u_i \ge 0.985$）被提前判满停工；且 `_stepLocalRegionGrowth` 几乎不主动补 `minor` 路。

  * **Fix**: 校准 `TIER_TARGET_WEIGHT = [0.0, 7.5, 21.0, 44.0]`；未饱和新区（$u_i < 0.65$）每次播撒 3–4 条尖端并按 `TargetDensityMap` 同步生成 `major/arterial/minor` 与局部横向密路。

* **Issue 54-2: 核弹炸掉高密主城区后只修出稀疏骨架**

  * **Root Cause**: 并非疏密目标图标错，而是 `_triggerReconstruction()` 只执行了 1 个单波次且 `expandSpecificTips` 将整个灾区的 `maxCrossSpawns` 写死为 `6`，无法填回半径 340m 核爆圈内原有的 80–120 条致密街巷。

  * **Fix**: 在 `planning/reconstruction_manager.js` 实现**分 4 波次多级局部重建**（Wave 1 `major` 环坑+断头骨架 → Wave 2 `arterial` 次干加密 → Wave 3–4 `minor` 三级细街补全，每波间隔 3 个月；若 `TargetDensityMap` 判定为稀疏郊区 `maxTier <= 1` 则自动跳过第 2–4 波）。

* **Issue 54-3: 灾后/战后修复触发太快**

  * **Root Cause**: `cooldownWaves = 3` 在 T10 空闲态下每 3 个月扣 1 波，×50 倍速下仅 0.25 秒；且 `WAR_END` 曾直接将 `cooldownWaves` 清零。

  * **Fix**: 统一将 `cooldownWaves` 提高至 **4 回合**（空闲每回合间隔 4 个月），`WAR_END` 保留 3 回合筹备期，重建过程分 4 波渐进推演并显示 `第X/4波` 进度。

* **Issue 54-4: 时间单位确认与日期精显**

  * **Root Cause**: `stepDays(days)` 底层本就以**天**驱动（每 30 天进 1 月），但 HUD 仅渲染到年月。

  * **Fix**: 维护 `sim.day`（1–30 日）与 `sim.totalDays`，顶部 HUD 直接展示 `第X年Y月Z日`。

## 2. 历史里程碑问题速查索引（v3.1 → v9.10）

| 版本 | 问题编号 | 核心故障 / 需求 | 最终根因与固化解法 | 
| ----- | ----- | ----- | ----- | 
| v3.2 | Q01–02 | 多级路无法统一寻路 / 中世纪穿墙突变 | 建立 `UnifiedRoadGraph` 全局求交打断 + T 型焊接 + 城门/匝道桥接；非圆凸包逐月合龙城墙并精确截断穿墙次路。 | 
| v4.1–4.2 | Q03–05 | 现代“海星长腿” / 全图密饼 / 毛刺 | 高速野外吸引势归零；三圈层解耦门槛（`0.64 / 0.44 / 0.22`）+ 郊区放大间距 + 两级剪尾；6 维全随机种子流派。 | 
| v4.3–4.4 | Q06–07 | 卫星镇饿死 / 已建道路闪烁回退 | `expandHorizonTo` 改为 Round-Robin 公平轮转；已建路段永久锁定永不回退；拉开 `tierLag` 实现疏密双速波前。 | 
| v4.5–4.8 | Q08–11 | 郊区绿楔被吞 / 无效摊饼 | 抬高 `majorMinD` 严高于空地底色 `0.1304`；主城空白方向收口 + 卫星镇喇叭口稀疏廊道 + 23 因子全参数面板。 | 
| v5.0–6.0 | Q12–13 | 高速写死模板与违章平交 / 跨时代衔接 | 零预烘焙 + 拆迁代价场 A\* + 双层拓扑隔离（`hw`/`st` 仅经 IC 匝道连通）；极角空缺扇区绕城环合龙；古城保护 + 环城林荫道。 | 
| v6.1–6.4 | Q14–17 | 高速锐角与抖动 / 城外黑十字 / 过早修高速 | $C^1$ 三次 Hermite 向量样条 + 落地 `locked:true` 零漂移；古城墙内硬禁穿；`spawnOutwardContinuation` 外延替代黑十字；规模门控触发高速。 | 
| v7.0–7.6 | Q18–25 | 时序倒序乱修 / 跳蓝图弹出 / v7.5 抢跑 | 独立 `EraTimelineManager`（T01–T10 状态机，删硬编码月数抢跑）+ `BlueprintSectorScheduler` 蓝图批次门控 + 蓝图驻留 ≥1 月铁律。 | 
| v7.7–8.0 | Q26–29 | 高速一帧铺完 / 玩家自修 / 核打击免疫 | 高速分节施工（10%/月）；玩家 5 种模板局部重算；统一 `TerrainManager`（核弹坑=天堑）+ 核爆清零城墙/高架 + 绕坑改线/无解放弃。 | 
| v8.2–8.7 | Q34–39 | 海湾直角切边 / 山顶露天高速 / 中世纪落水 | 128² 海岸+山麓 Chamfer SDF + 14 轮拉普拉斯平滑地形张量场；按真实基建造价标定高速代价（穿山强制 tunnel、跨湾 elevated）；中世纪全要素干陆 BFS 零落水。 | 
| v8.9–9.10 | Q41–51 | 公园穿园 / 立交压中心 / 自选点卡 T01 / 副中心抢名额 | 公园小尺度切向场 + 古镇级禁入；一/二级两级多中心（L1 间距 ≥3km、独立波前与最高施工优先级）；全量清除原点 `(0,0)` 硬编码；L2 先满一级中心势力范围再溢出小镇。 | 

---

## Case 58 (v9.19): 严格 T08 卫星镇双通道门控、新增 T10 第三一级中心时序、高速 1.0km 规模门槛与百度风格吸引度热力图

- **symptom**:
  1. T08 刚激活远郊小镇就立刻跳入下一阶段，导致第二/第三一级中心立项过早、卫星镇尚未发育稳定；
  2. 高速路在城镇尚未成规模时提前直连（“城未建、高速先行”）；
  3. 缺乏连续平滑的百度地图风格吸引度热力图视图（无法直观检查第二自然吸引场分布）；
  4. 研发自测阶段拦截并修复了 3 个隐藏缺陷：(a) T08 仅激活小镇内部种子未主动铺设地面城际通道导致走廊数=0卡死；(b) `_maybeSpawnModernSubcenter` 分支漏检 `needPrimary` 导致 L1 抢跑；(c) `getPrimaryCenterProgress` 未按 Voronoi 归属过滤主城外缘旧路且 `sc1.id` (`p1_1`) 与 `anchors` (`p1_0`) 索引错位。
- **root_cause**:
  - 缺少“道路先行”地面走廊生成逻辑及城镇实测直径/Voronoi 归属度量函数；高速节点收集器未对城镇/副中心校验直径门槛。
- **fix_implemented**:
  - `simulation/road_growth.js`: 新增 `getNodeBuiltDiameter()`、`countGroundCorridorsToMain()`、`getT08CorridorProgress()`、`getPrimaryCenterProgress()`（Voronoi 归属防误判）及 `_spawnGroundCorridorsToFarHub()`（T08 道路先行 2 条地面一级干道）；修复 `needPrimary` 门控与 `p1_${curPrimary.length}` ID 对齐。
  - `simulation/era_timeline.js`: 升级为 **T01–T11** 11 阶段时序——T08 强制 ≥2 座卫星镇直径 ≥500m 且与主城通 ≥2 条地面通道才进 T09；T09 强制第二一级中心（高新）直径 ≥3.0km 且含 ≥2 座自有二级中心才进 T10（立项第三一级中心天府）；T11 三核稳态。
  - `roads/highway_network.js`: 依据 FHWA / JTG B01 / GB 50220-95 / TF2 规范，为所有卫星镇与副中心加上 **实测直径 ≥ 1.0 km** 高速准入门槛。
  - `rendering/road_renderer.js` + `index.html` + `ui/app.js`: 新增 `🔥 吸引度热力图` 按钮，直接读取 `field._baseAttrLut` (160×160) 离屏生成带双线性平滑与地形掩码的连续彩虹渐变热力图（蓝→青→绿→黄→橙→红，百度底图风格）。
- **verification**:
  - 21 个 JS 模块全部通过 `node --check`；
  - Node.js V8 950 月全流程压测双地形通过：`#2026 inland_hills`（`T08 M=376→T09 M=423→T10 M=528→T11 M=534`，最终 3 一级中心 / 8 二级中心 / 81 高速段 / 16,014 路段，T09 前高速=0）与 `#2026 flat`（`T08 M=330→T09 M=376→T10 M=722→T11 M=728`，最终 3 一级中心 / 6 二级中心 / 78 高速段 / 17,273 路段）。
