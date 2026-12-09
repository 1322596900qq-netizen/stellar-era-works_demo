# Gemini01 兵推（v9.51.0）与 Gemini02 城市生成（v11.0.0）融合架构说明

> **归档日期**：2026-12-09  
> **覆盖目标目录**：`code/js_demo/城市生成/Antigravity01/`（完整覆盖旧版 `Antigravity01`）  
> **离线单文件产物**：`code/js_demo/城市生成/Antigravity01/index_standalone.html`（35 份脚本完整内联，约 `1.56 MB`，零外链，支持手机浏览器离线直开）  
> **目录隔离声明**：本次融合与优化**仅覆盖 `code/js_demo/城市生成/Antigravity01/`** 与 `docs/城市生成/Antigravity01/`，严格保持 `Gemini01`、`Gemini02`、`Deepseek01` 及 `code/js_demo/兵推` 零改动。

---

## 1. 融合基线与源码溯源

经核查本地仓库提交历史与目录结构，两套被融合基线如下：

| 融合来源 | 仓库路径 | 基线版本 / Commit | 核心能力范围 |
| :--- | :--- | :--- | :--- |
| **城市生成主干（Gemini02）** | `code/js_demo/城市生成/Gemini02/` | `v11.0.0`（`787d58a`） | 历经 85+ 轮全周期迭代，达成 **17/17 不可作弊硬红线全绿**；含 `4:2:1` 规范间距（`158/86/44m`）、零后门 DCEL 闭合街区驱动三级路、三档防糊缩放 LOD、`高速 / 一+二级 / 全三级 / 蓝图聚焦` 四维视图、26 项科技树与资源经济、新旧双工业区共存、海港/铁路/交通拥堵全链路。 |
| **城市攻防兵推（原 Gemini01 → 兵推）** | `code/js_demo/兵推/` | `v9.51.0`（原提交 `9e0e85f` → 迁移至 `code/js_demo/兵推` `4d09592`） | 纯班制（8–10 人）城市攻防、`0.55m` 单兵双级 LOD、走过即涂色 + Marching Squares + Chaikin 圆润边界与战线、零饿死《钢四》实体补给体系、白十字补给班（绿/黄/紫三色条）、伞兵优先夺港 + 跨海高速摆渡、固定翼空军与海战护航截杀、东西双城隔海「🪞 镜像对战」、实时战损比 & 剩余兵力曲线面板。 |

---

## 2. 融合策略与关键接缝改造清单

本次融合采用 **“以 `Gemini02 v11.0.0` 为不可动摇的城建底座，精准嫁接 `兵推 v9.51.0` 完整战术引擎与 UI”** 的策略，确保 17 条城建红线与 9 条架构铁律零破坏、零退化。

| 模块文件 | 融合策略 | 接缝改造要点 |
| :--- | :--- | :--- |
| `planning/urban_warfare_lab.js` | **全量采用 `兵推 v9.51.0`** | 完整引入 `UrbanWarfareManager`（`v9.51.0`），并在此基础上实施零行为偏移的高性能重构（详见报告 02）。 |
| `rendering/road_renderer.js` | **以 `Gemini02 v11.0.0` 为底 + 移植镜像双城通道** | 完整保留 `v11.0.0` 三级路防糊 LOD（`<0.14` 隐藏、`0.14–0.42` 无描边 `0.62px`、`>0.42` 视口高清快照）、`🔍 蓝图聚焦` 去饱和通道与 `upgradedTradeRoads` / `ringBoulevardRoads` 渲染；抽离 `_renderCityLayersOnly(ctx, st, z, isBpFocus, isMirrorPass)` 供单城与镜像双城（`W`/`E` 海对海翻转）复用；并为近景视口快照增加分槽缓存 `_vpRoadSlots['W' | 'E' | 'N']`，彻底消除双城交替绘制引发的缓存抖动。 |
| `index.html` | **合并全部 UI 控件 + 修复融合布局叠加** | 完整保留 `Gemini02 v11.0.0` 全部按钮（`高速 / 一+二级 / 全三级路网`、`🔍 蓝图聚焦`、`蓝图Debug`、`科技树`、`时代观测`、`性能监控`、`城市统计`），并合入 `兵推 v9.51.0` 的 `#warfareMiniBar`（`⚡ 一键生成最终城`、`🚀 开战演习`、`▶ 推进5回合`、`🛡 增援守军`、`🔥 增援攻军`、`🪞 镜像对战`、`⚡ 蓝装甲vs红马车`、`📈 战损曲线`、`⏹ 停战`）与 `#warfareChartPanel`。**额外修复两处融合排版冲突**：将 `#warfareMiniBar` 移至 `top: 206px; left: 12px`（紧贴科技条下方，彻底避开多行底部栏 `.dock`），将 `#warfareChartPanel` 移至 `bottom: 12px; right: 12px`（彻底避开右上角 `#perfPanel`），并纳入 `zen-ui-hidden` 沉浸隐藏规则。 |
| `ui/app.js` | **合并事件绑定与双曲线实时渲染** | 保留 `Gemini02 v11.0.0` 全部视图/科技/时代/蓝图趋势图逻辑，补齐 `兵推 v9.51.0` 新增按钮（`btnWarFastFinalCity` 一键生成 T11 最终城、`btnWarMirror` 镜像对战切换、`btnWarTechMode` 代差模式切换、`btnWarCharts` / `btnCloseWarCharts` 实时双曲线面板）及 `renderWarfareCharts()` 实时绘图循环。 |
| `simulation/road_growth.js` | **保留 `Gemini02 v11.0.0` 主干 + 校验钩子** | 确认 `stepMonth` 中的 `warfare.stepCombatTick(this)` 与和平期每 3 月 `syncPeacetimeTerritory(this)` 钩子与 `v9.51.0` 接口 100% 兼容。 |
| `planning/blueprint_scheduler.js` / `planning/rail_network.js` / `planning/reconstruction_manager.js` | **保留 `Gemini02 v11.0.0` + 校验战时冻结与核打击钩子** | 确认 `isPointFrozenByOccupation`、`onTacticalNuke`、`applyWarDamage`、`wakePostWarReconstruction` 与 `renderDamageMap` 全部无缝连通。 |
| 其余 28 个核心模块 | **完整继承 `Gemini02 v11.0.0`** | 包含 `config/economy_config.js`、`simulation/tech_tree_engine.js`、`simulation/resource_economy.js`、`simulation/era_timeline.js`、`simulation/diagnostic_logger.js`、`planning/zoning_map.js`、`planning/skeleton_coverage_field.js`、`planning/maritime_network.js`、`planning/urban_traffic_lab.js`、`planning/player_factory_zone.js`、`roads/streamlines.js`、`roads/road_graph.js`、`world/bay_terrain_field.js` 等。 |

---

## 3. 融合后文件清单与离线单文件验证

- **源码总计**：`35` 个 JS 模块 + `index.html` + `styles.css` + `index_standalone.html`。
- **语法全检**：全目录 35 个 `.js` 文件 100% 通过 `node --check` 静态语法校验（零错误、零告警）。
- **离线单文件构建**：已通过脚本将 `styles.css` 与全部 35 个 JS 文件按 `index.html` 原始依赖顺序内联打包生成 `Antigravity01/index_standalone.html`（`1,560,191` 字符），并在真实 Chromium 中通过 HTTP 200 加载、零控制台报错与全部攻防按钮可见性冒烟测试（见报告 02 截图 `05_standalone_offline_smoke.png`）。
