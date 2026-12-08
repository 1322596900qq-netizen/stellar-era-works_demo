# 星纪工厂 Gemini02 v11.0.0（二审通过）AI 分批提交 Git 指南

**适用对象**：协助主创提交 Git 仓库的本地 AI（如 Cursor / Claude Code / Gemini CLI）  
**代码基线**：`stellar-era-works_demo/code/js_demo/城市生成/Gemini02/`  
**前置基线**：若本地仓库当前停留在 `v10.8.0`（初审通过，`609b96a`），建议按下方 **4 个原子批次** 分步提交，确保每次 commit 职责单一、可独立回滚、且 `node --check` 全部通过。

---

## 提交前环境与语法自检

在执行任何 `git commit` 前，先在 `Gemini02/` 目录下运行语法检查，确认零语法错误：

```bash
for f in field/tensor_field.js planning/zoning_map.js planning/blueprint_scheduler.js rendering/road_renderer.js roads/streamlines.js simulation/road_growth.js simulation/diagnostic_logger.js ui/app.js ui/presets.js; do
  node --check "$f" || exit 1
done
echo "ALL MODULES SYNTAX OK"
```

---

## 推荐分批提交方案（共 4 次提交）

### 第 1 次提交：v10.9.0 三档分级视图、蓝图聚焦与三线趋势图 + 主城 65% 高速门控与跨湾货车桥
**本批改动说明**：
- 将底栏路网视图升级为「高速」「一+二级」「全三级路网」，新增去饱和「🔍 蓝图聚焦」视图与蓝图 Debug 三曲线实时趋势图（已建 / 蓝图 / 紫图）。
- 落盘主城建成率 `< 65%` 前禁建高速公路与立交枢纽的硬门控（RL15）。
- 为海湾高新 CBD 与天河新区统一补建 6 向二级骨架种子及跨湾货车大桥（RL14），并加入 `T09` 零蓝图死锁二级骨架自愈机制（RL13）。

**涉及文件**：
- `index.html`
- `ui/app.js`
- `simulation/road_growth.js`

**建议提交命令**：
```bash
git add index.html ui/app.js simulation/road_growth.js
git commit -m "feat(Gemini02): v10.9.0 新增三档路网视图、去饱和蓝图聚焦与三线趋势图，补齐主城65%高速门控与跨湾货车桥"
```

---

### 第 2 次提交：v11.0.0 「闭合区划驱动三级路」零后门底层重构（DCEL 吸附 + 零漂移量化 + 瞬态防丢面）
**本批改动说明**：
- 彻底删除 `zoning_map.js` 中 `canBuildMinorAt()` 的 `±95m` 邻居外延妥协后门，严格要求现代三级路必须落入真实闭合 DCEL 街区（`isRoadQuarter && allowsMinor`）。
- 在 `buildDCELFromSkeleton()` 中新增 **Phase 1A 20m 真实 T 字端点吸附**，并将顶点焊接改为 **`SNAP = 1.5m` 零漂移定点量化**（彻底根除动态均值偏移导致的新路切分丢面问题）。
- 新增历史真实闭合街区辅助查询索引 `_persistedSpatialIdx`（仅查询兜底、绝不叠画旧边框、绝不凭空造区），将主城闭合区划覆盖率推升至 `92.7%`（`2,027` 块），实现全周期实时 `getPolygonAt` 违例 `=== 0`。

**涉及文件**：
- `planning/zoning_map.js`

**建议提交命令**：
```bash
git add planning/zoning_map.js
git commit -m "refactor(Gemini02): v11.0.0 重构DCEL闭合区划引擎，清除±95m后门并新增20m T字吸附、1.5m零漂移量化与瞬态防丢面索引"
```

---

### 第 3 次提交：v11.0.0 三级路防糊三档 LOD、规范 158/86/44 间距与调度器主城优先修复
**本批改动说明**：
- 校准现代路网参数为规范 `4:2:1` 间距（`158m / 86m / 44m`），移除非自然 `18m` 压缩，在 `road_renderer.js` 实现三级路三档缩放 LOD（`<0.14` 隐藏、`0.14–0.42` 无描边 `0.62px` 细线、`>0.42` 全细节），彻底根治缩小后糊成面条。
- 放开 `tensor_field.js` 城内 1/2 级闭合区划的合法三级街区生长概率（`0.50 / 0.22`），并在 `streamlines.js` 同步调优一级新区间距倍率（`1.65x`）与街区内十字支路播种，使全城骨架/三级占比稳定在 `59.1% : 40.9%`、一级新区骨架占比 `48.2%`。
- 修复 `blueprint_scheduler.js` 两大隐蔽 Bug：① 统一组级与段级三级门禁，消除“选出整组但逐段全拒”的 0 蓝图死锁；② 修正 `prioritizeMain` 误用 `distToCore`（副中心最近距离）而非主城 `hub0` 真实距离导致的 T09/T10 主城停滞问题。

**涉及文件**：
- `rendering/road_renderer.js`
- `roads/streamlines.js`
- `field/tensor_field.js`
- `planning/blueprint_scheduler.js`
- `ui/presets.js`

**建议提交命令**：
```bash
git add rendering/road_renderer.js roads/streamlines.js field/tensor_field.js planning/blueprint_scheduler.js ui/presets.js
git commit -m "feat(Gemini02): v11.0.0 落地三级路三档防糊LOD、158/86/44规范间距并修复调度器组段不一致与主城优先排序Bug"
```

---

### 第 4 次提交：v11.0.0 17 条不可作弊红线审计、手机单文件离线包与二审文档归档
**本批改动说明**：
- 升级 `diagnostic_logger.js` 至 17 条不可作弊硬红线：废除 `RL11` 缓存标记改为实时全量 `getPolygonAt` 校验，新增 `RL16`（闭合区划数量与覆盖率 `>= 80%`）与 `RL17`（三级间距 `>= 44m` 且启用防糊 LOD）。
- 重新打包零外链移动端离线单文件 `index_standalone.html`。
- 同步归档二审更新后的需求文档、近百轮全周期问题复盘文档与本提交指南。

**涉及文件**：
- `simulation/diagnostic_logger.js`
- `index_standalone.html`
- `docs/00_星纪工厂_全量功能需求清单_二审更新版_v11.0.0.md`（若放入仓库文档目录）
- `docs/城市底层转型_问题复盘与防回归工程标准.md`（若放入仓库文档目录）

**建议提交命令**：
```bash
git add simulation/diagnostic_logger.js index_standalone.html
# 如需同步归档文档至仓库 docs/ 目录，请取消下一行注释：
# git add docs/00_星纪工厂_全量功能需求清单_二审更新版_v11.0.0.md docs/城市底层转型_问题复盘与防回归工程标准.md
git commit -m "chore(Gemini02): v11.0.0 升级17条不可作弊红线审计、更新离线单文件包并完成二审全绿归档(17/17 PASS)"
```

---

## 补充说明：如果从更早基线（v10.5.0 之前）合并
若本地仓库尚停留在 `v10.4` 或更早版本，可直接使用本 ZIP 中的 `Gemini02/` 覆盖工作目录后，按 **「底盘地形与张量场 → DCEL 区划与调度器 → 路网渲染与三档 LOD → 诊断红线与离线包」** 同样的 4 批顺序执行 `git add` 与 `git commit`，全部 4 次提交均无循环依赖。
