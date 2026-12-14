# Gemini06_CrossEra_Exp (v2.7) — 跨时代山川/海湾城市路网演化实验

> 所属模块：**Gemini06道路融建筑**（独立实验目录，严守目录隔离，不修改 `Gemini02/`、`Gemini06/` 基线及其他 AI 目录）  
> 目标仓库：`https://github.com/1322596900qq-netizen/stellar-era-works_demo`

## 1. 实验目标与核心架构
将 **`Gemini06 v7.2`（100% 大都会中世纪古镇）** 与 **`Gemini02`（山川湖泊 / 海湾地形 + 张量场流线引擎）** 融合到同一 4,800m × 4,800m 物理尺度中，验证：
1. **任意时刻工业化触发（30%–100%）**：中世纪在 12%–100% 之间按原生 `birthT` 非饼状多叶生长；用户可在 30%–100% 任意进度触发工业化。
2. **双轨时序控制**：工业化触发后，未接入现代路网的中世纪侧降速至 `0.22x` 缓慢生长，已接入侧自动冻结；现代张量场路网按严格单步限额（`major: 9 / arterial: 13 / minor: 24`）匀速铺开，4 个外围工业枢纽按 `0.14 → 0.36 → 0.58 → 0.78` 错峰启动。
3. **地形前置避海/避山**：将 `BayTerrainField.isRoadBlocked` 直接注入 `town_generator.js` 街区与道路生成阶段，零向海延伸二级路，零水域建筑/道路重叠。
4. **二/三/四级同级无缝衔接 + 末梢全量搭桥**：
   - 中世纪路网仅注册进 `_hAllGrid` 消除外部排斥护城河，并通过中世纪建筑 + 5 处公园空间哈希防止现代主干穿入古城。
   - `frontier_capture.js` 基于端点度数（`deg === 1`）自动采集全部外缘二/三/四级末梢，扇区接管时从精确端点 `p0` 顺切线焊接，并在外围铺开后对 145m 内仍悬空的末梢自动搭桥合拢（`inland_hills` 实测二/三/四级焊缝 `27 / 81 / 151` 处，16/16 扇区全量接通）。
5. **工业化后渐进沥青化 + 纯羊皮纸古地图风格**：
   - 工业化前保持 `Gemini06 v7.2` 原版 `Hearthvale` 羊皮纸负空间画风（暖米黄底图、浅沙黄概念地块、公园与树冠、等高线山丘与复古湖泊）。
   - 工业化触发后，中世纪二级/三级干道由外向内渐进翻新为深灰沥青路，与外部张量场现代沥青路网无缝贯通，四级小巷保留羊皮纸负空间肌理。

## 2. 目录结构（全模块化）
- `index.html` / `styles.css`：交互实验台入口（支持 `csl_peninsula` 海湾半岛与 `inland_hills` 山川湖泊切换、30%–100% 触发滑块、倍速与快进控制）
- `src/vendor_g02/`：迁移自 `Gemini02` 的地形与张量场模块（`bay_terrain_field.js`, `terrain_manager.js`, `tensor.js`, `tensor_field.js`, `streamlines.js` 新增 `workBudget` 限额与古城核心保护, `road_graph.js` 等）
- `src/medieval/`：沿用 `Gemini06 v7.2` 的中世纪核心模块（`geometry.js`, `town_generator.js` 地形前置版, `g06_renderer.js` 原版羊皮纸渲染器）
- `src/cross_era/`：跨时代核心引擎（`frontier_capture.js`, `cross_era_sim.js`）
- `src/renderer.js` / `src/app.js`：羊皮纸地形底图渲染、渐进沥青铺装叠加与交互控制

## 3. 迭代踩坑与修复摘要（v1.0 → v2.7）
- **v1.0 → v2.0**：修复自定义径向排序导致的“饼状生长”和 14km 地形导致古镇过小的问题，恢复 100% 原生 `birthT` 与 4,800m 尺标，改为地形前置避海。
- **v2.0 → v2.1**：移除中世纪道路注入 `_hGrids` 造成的 65–120m 排斥护城河，实现 0m 零断层二/三/四级同级焊缝；拦截地图外缘越界溢出。
- **v2.1 → v2.2**：为 `expandHorizonTo` 加入 `workBudget` 单步限额实现受控匀速时序；新增中世纪核心空间哈希防止大尺度古城被现代主干穿城。
- **v2.2 → v2.5**：新增工业化后中世纪二/三级道路渐进沥青化，并还原整张羊皮纸古地图底图与概念色块画风。
- **v2.6 → v2.7**：升级 `deg === 1` 末梢全量识别与 145m 顺切搭桥（三/四级接入点翻倍至 `81 / 151` 处），将中世纪公园纳入防穿透保护，新增 `pruneTinyModernIslands()` 剪枝山脚孤立碎段。

## 4. 建议 Git 提交信息
```text
feat(Gemini06): add Gemini06_CrossEra_Exp v2.7 cross-era parchment mountain/bay city road prototype

- Integrate Gemini06 v7.2 Hearthvale metropolis (native birthT, parchment style) with Gemini02 terrain & tensor-field streamlines at 4800m scale
- Support arbitrary 30%-100% industrialization trigger, dual-speed clock, and controlled per-step streamline budget
- Implement 3-tier (major/arterial/minor) seamless perimeter welding, deg=1 peripheral bridging, park/core protection, and island pruning
- Add post-industrialization progressive asphalt paving for medieval 2nd/3rd-tier roads on vintage parchment terrain
```
