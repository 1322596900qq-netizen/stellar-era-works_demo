# Gemini01 × Antigravity01（`303d7ab`）合流说明与 L1–L7 全量自测报告

> **合流基线**：`origin/main` `303d7ab`（`feat(城市生成/Antigravity01): OPEN-03~16 全量清零 + 农田实验室回归 + T11 性能根治`）  
> **合流执行方**：Gemini01（兵推专项）  
> **测试日期**：2026-12-09  
> **涉及代码文件**（共 4 个）：
> - `code/js_demo/城市生成/Antigravity01/planning/urban_warfare_lab.js`
> - `code/js_demo/城市生成/Antigravity01/rendering/road_renderer.js`
> - `code/js_demo/城市生成/Antigravity01/ui/app.js`
> - `code/js_demo/城市生成/Antigravity01/index_standalone.html`（已全量重新内联构建，38 模块完整同步）

---

## 一、版本对比与取优合流清单

本次以 `Antigravity01` 远端最新提交 `303d7ab` 为底盘（完整保留其城建 17 红线、农田实验室 + 资源视图、`OPEN-03` 战役联动、`OPEN-05` 12 向螺旋干地吸附 + 步末不变量、`OPEN-06/08/10~16` 与 T11 50× 性能根治），将 `Gemini01` 的 4 项兵推优势能力无冲突嫁接至 `303d7ab`：

1. **全图国土与城市势力范围无缺失覆盖（升级 `OPEN-09` / 新增 `WAR-07`）**
   - `303d7ab` 原版在 `mirrorMode` 下硬编码 `11200×5600` 边界，导致西南角远郊城镇（如 `矿业小镇小站`）被裁出势力范围外；且 `OPEN-09` 跳过开放轮廓填充后，接触图边的国家领土出现大面积无填色。
   - 合流版将单城网格扩展至 `190×190 @ 80m`（覆盖 `±7600m`）、镜像对战扩展至 `220×128 @ 120m`（覆盖 `±13200m × ±7680m`，兼顾 100% 全图覆盖与 `<= 28ms` 帧预算）；城区绘制补全全部 `field.hubs` 与 `rail.stations`；在 Marching Squares 抽轮廓前注入 1 圈 `zeroOuterBorder` 外框收口，确保所有领土轮廓天然闭合（`openPolys === 0`），同时保留 Pass 1 闭合面 / Pass 2 开放轮廓拆分合批作为兜底防线。
2. **坦克/突击班进攻停滞根治（新增 `WAR-08`）**
   - 解决实测中进攻方坦克停在海湾或残余蓝色据点前不推进的问题：提升单回合 A* 预算至 `20`；陆军寻敌加 `continue` 跳过海面舰船防止隔海盯梢；路网寻路改从真实路段端点 `seg.a` 出发；`bestBreach` 增加同连通域校验；新增沿海岸滑动贴边寻路 + 3 回合冷却网格 A* 兜底 + 跨岛无可直达时自动转往己方港口等待两栖/空运投送。
3. **点击/轻触作战班查看计划进攻路线与目标 HUD（新增 `WAR-09`）**
   - `urban_warfare_lab.js` 新增 `pickSquadAtScreen(renderer, sx, sy, hitRadiusPx)` 与 `_renderSelectedSquadPlan(ctx, renderer)`，实时高亮选中班的 A* 计划推进路径（发光折线 + 方向箭头）、计划目标红色十字准星，以及底部悬浮战术信息卡（编号/兵种/状态/目标据点/HP/Org/补给）。
   - `ui/app.js` 在 `isCleanTap` 轻触回调中接入点选与空白处取消选择，不干扰地图拖拽缩放。
4. **镜像西岸全模块文字正向渲染升级（升级 `OPEN-07`）**
   - `303d7ab` 原版仅在 3 个文件 5 处标牌做了 `_mirrorFlipX` 局部反翻，仍有 10 处文字调用存在水平倒置风险。
   - 合流版在 `road_renderer.js` 新增通道级 `renderWithUprightTextIfFlipped(flipped, drawFn)`，统一包装 `ctx.fillText` 与 `ctx.strokeText`，覆盖全部 6 个渲染模块 15 处文字调用，并在通道内强制置 `this._mirrorFlipX = false` 彻底杜绝与原版 5 处局部逻辑的双重翻转。

---

## 二、L1–L7 自动化自测与实机录屏验收结果

| 验收层级 | 测试项 | 实测结果 | 门槛标准 | 状态 |
| :---: | :--- | :--- | :--- | :---: |
| **L1** | 38 模块语法完整性 (`node --check`) | `38 / 38` 通过 | 零语法错误 | ✅ PASS |
| **L2-单城** | 单城攻防 100 回合无头压测 | `avgTickMs = 18.25 ms`, `maxWaterViol = 0`, `starvedDef = 0`, `starvedAtk = 0`, `warshipsSunk = 31`, `deliveries = 57` | `avgTickMs <= 23 ms`, `maxWaterViol === 0`, 零饿死 | ✅ PASS |
| **L2-镜像** | 镜像对战 100 回合无头压测 | `avgTickMs = 25.75 ms`, `maxWaterViol = 0`, `starvedDef = 0`, `starvedAtk = 0`, `warshipsSunk = 38`, `deliveries = 93` | `avgTickMs <= 28 ms`, `maxWaterViol === 0`, 零饿死 | ✅ PASS |
| **L3** | `OPEN-09` 闭合面/开放轮廓分批校验 | `fill()` 批次 = `1`（`M=1, Z=1`），开放轮廓仅 `stroke`（批次 = `2`） | 开放轮廓零 `fill()` | ✅ PASS |
| **L4** | `OPEN-07` 镜像通道全文字正向与无双重翻转 | 镜像通道 10 处文本调用 `0` 倒置（全部 `netScaleX === +1`），退出后 `ctx` 完整复原 | `flipped === 0` | ✅ PASS |
| **L5** | `OPEN-12` 战时拆路缓存失效断言 | `removedSegs = 282`, `_cacheEpoch: 0 -> 2`, `_incEpochKey: "0\|0\|0" -> "0\|2\|0"` | 拆路触发 `_cacheEpoch` 递增 | ✅ PASS |
| **L6** | `WAR-08/09` + `OPEN-03` 联调验收 | 点选命中 `980161 (进攻据点：内陆矿业镇)`；单城进攻推进至 `warResult = atk_victory`, `remDef = 0` | 坦克不卡死、残余据点可清零、点选命中路线 | ✅ PASS |
| **L7** | 全图国土与城市势力范围完整性 | 单城 & 镜像均 `uncovered = 0`, `outSps = 0`, `missUrban = 0`, `openPolys = 0` | 全项为 `0` | ✅ PASS |

---

## 三、配套实机演示与交接说明

- **实机录屏 GIF**：`Antigravity01_合流版实机演示.gif`（真实无头 Chromium 加载合流后 `index_standalone.html`，完整运行 T11 最终城 → 镜像对战全图无缺失领土与正向中文标牌 → 单城坦克突击 + 实机点击装甲班显示高亮进攻路径、红色目标准星与底部战术信息卡）。
- **Git 提交指南**：见压缩包根目录 `GIT_COMMIT_GUIDE.md`，已列出精确文件路径、标准 Commit Message 及推送前校验命令，可直接交由下一位 AI 执行推送。

---

## 四、v9.53.0 增量升级（战区将军指令层 + 主攻方向视图 + 空壳吞并 + 内外双环清剿）与 L8 实机自测

- **新增能力**：`TheaterCommander` 战区将军指令层（AI 与玩家共用同一套主攻箭头接口）、`🎯 主攻方向` / `✏️ 玩家画主攻` / `🤖 交还AI将军` 按钮、空壳包围区零 GC 自动翻转为围堵方正常领土色、活跃包围圈 `pocket_clear` 内环专职清剿（上限 `<= 35%` 保外环防线）以及顶层单班微操覆盖底座 `setSquadManualOrder`。
- **实机 Chromium L2 + L8 验收结果（全部 PASS）**：
  - **L2 实机压测**：单城 60 回合 `maxWaterViol=0, starved=0/0, emptyAbsorbed=10, arrows=2/2`；镜像 60 回合 `maxWaterViol=0, starved=0/0, emptyAbsorbed=2, arrows=2/1`。
  - **L8.1 AI 将军双钳主攻**：自动生成蓝/红双方弯曲钳形箭头（`主钳穿插` + `副钳合龙`）。
  - **L8.2 空壳包围秒吞**：孤立空地 100% 翻转为围堵方正常领土色（`enc=0`）。
  - **L8.3 活跃包围圈内外双环**：成功抽调内环 `pocket_clear`（`3.8% <= 35%`），外环 `line=25` 班稳固。
  - **L8.4 玩家将军手绘覆盖与交还**：玩家箭头即时获 `15` 个突破班服从（`planTargetKind='battleplan'`），并可无损交还 AI 将军。
  - **L8.5 单班微操底座**：`setSquadManualOrder` 可覆盖驻防与将军指令（`planTargetKind='manual'`）。
- **新增实机录屏 GIF**：`Antigravity01_v953_将军主攻与包围清剿实机演示.gif`。
