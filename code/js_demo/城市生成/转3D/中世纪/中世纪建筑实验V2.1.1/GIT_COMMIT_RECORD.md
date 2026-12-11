# Git 提交记录与版本更新日志（V1.7 → V2.1.1）

## 建议提交信息（Commit Message）

```text
feat(medieval): V1.7~V2.1.1 任意角度转角建筑图鉴(49)、橘顶小镇集成与WebGL合批性能优化

- V1.7/V1.7.1: 新增任意角度(45°-158°)欧陆转角建筑生成器(corner_building_builder.js)，支持削角/尖塔/锐脊三种转角形态；修复滑块拖拽WebGL显存泄漏(disposeObjectTree + rAF/45ms节流 + 上下文恢复)
- V1.8: 基于街景参考新增6类转角原型(孟莎折坡/红砖尖塔熨斗/德式半木构架/大进深内院拱门/紧凑锐角楔形/浅蓝缓弯折转)，转角建筑增至7项、图鉴总计43项
- V1.9: 补齐4类屋顶与老虎窗变体(平顶截锥密窗/大进深陡坡四坡/半歇山双排单坡窗/蓝白木构双排眉形窗)，转角建筑增至11项、图鉴总计47项
- V2.0: 新增高低错落双翼穿插建筑(createInterlockingWingBuilding)，主翼半歇山+木色长单坡窗与低矮副翼任意角垂直穿插+白色高烟囱，转角建筑增至13项、图鉴总计49项
- V2.1: 将49项图鉴完整融入小镇网页并默认进入现代中世纪小镇；街区凸转角与长边自动集成任意角度转角建筑与双翼穿插楼(0.0m无缝贴合)；全镇民居/水岸/乡间小屋屋顶统一切换为暖橘色瓦顶(修复贴图叠乘发红与南岸水岸天窗朝向)
- V2.1.1: 修复多场景来回切换导致的WebGL崩溃与低帧率问题；新增空间网格静态几何合批(batchStaticScene)与切场景显存释放(disposeSceneEntry)，DrawCalls从6924降至259(降幅26x)，通过手机分辨率连续20次四模式切换压测(零泄漏、ERRORS:[])
```

---

## 各版本详细更新内容（自上次 Git 打包以来）

### 1. V1.7 & V1.7.1 — 任意角度转角建筑引擎 & 滑块 GPU 修复
- **新增 `js/corner_building_builder.js`**：实现可在 `45°–158°` 任意街道夹角实时变形的欧陆转角建筑，统一双翼高度/坡度/立面材质与内外阳脊/阴谷屋顶交汇，消除拼接锯齿。
- **GPU 稳定性修复**：为 `asset_catalog.js` 增加 `disposeObjectTree()` 自动销毁旧 `BufferGeometry`，移除重建时的多余材质克隆，增加滑块防抖与 `webglcontextlost / webglcontextrestored` 处理。

### 2. V1.8 — 扩充 6 类任意角度转角原型（图鉴 37 → 43）
- 新增：`corner_mansard_chamfer`（孟莎折坡削角）、`corner_redbrick_flatiron`（红砖尖塔熨斗）、`corner_halftimber_fachwerk`（德式半木构架）、`corner_long_courtyard_l`（大进深内院拱门）、`corner_compact_wedge`（紧凑锐角楔形）、`corner_pastel_curve`（浅蓝缓弯折转）。

### 3. V1.9 — 补全 4 类屋顶与老虎窗变体（图鉴 43 → 47）
- 新增：`corner_low_flattop`（平顶截锥密窗）、`corner_deep_hip_courtyard`（大进深陡坡四坡）、`corner_jerkinhead_shed`（半歇山双排单坡窗）、`corner_eyebrow_blue_timber`（蓝白木构双排眉形窗）。

### 4. V2.0 — 高低错落双翼穿插建筑（图鉴 47 → 49）
- 在 `js/corner_building_builder.js` 新增 `createInterlockingWingBuilding`，实现高大主翼（半歇山 + 长条木色单坡窗）与低矮副翼（三连单坡窗 + 谷口白色高烟囱）以任意角度穿插交汇。
- 新增图鉴条目：`corner_cross_wing_courtyard`（内院双翼穿插屋）、`corner_cross_wing_street`（临街山墙穿插楼）。

### 5. V2.1 — 图鉴融入橘顶小镇 & 街区转角实装
- **`js/corner_building_builder.js`**：支持 `noCenterShift` 原位角点对齐、`allowShortWing` 紧凑翼长，以及 `roofStyle: 'orange' / 'orange_warm' / 'orange_soft'`。
- **`js/perimeter_block_builder.js`**：`buildPerimeterBlock` 在不规则多边形街区的凸转角自动放置任意角度转角建筑，在大中庭长边自动穿插双翼楼，剩余直边由 `buildTrapezoidTownhouse` 无缝填充；支持 `orangeOnly` 全橘色屋顶。
- **`js/barcelona_medieval_builder.js`**：全镇民居、水岸排屋与乡间小屋启用 `orangeOnly: true` 暖橘色瓦顶；修复 `mats.roofOrange` 克隆叠乘深色导致发红的色偏问题；修正南岸水岸排屋多边形绕向（消除天窗伸入河道问题）；动态车辆标记 `userData.isDynamic = true`。
- **`js/main.js` & `index.html`**：默认直接启动 **现代中世纪小镇 (V2.1)**，保留 **经典村镇 (V1.2)**、**城墙双广场 (V1.3)** 与 **资产图鉴 (49)** 顶部切换。

### 6. V2.1.1 — 切换崩溃修复 & 26 倍 DrawCalls 性能优化
- **`js/main.js`**：
  - 新增 `batchStaticScene()`：按 `52m` 空间网格 + 材质/阴影状态合并静态网格并销毁散碎原几何体，`barcelona` 场景 DrawCalls 由 **6,924** 降至 **259**，几何体数由 **7,335** 降至 **375–524**；`classic` 降至 **151**，`walled` 降至 **104**。
  - 新增 `disposeSceneEntry()`：切换场景或打开图鉴时自动释放非活跃场景 GPU 几何体，彻底消除多场景来回切换导致的显存堆积与崩溃。
  - 完善 `webglcontextrestored`：支持图鉴与小镇双模式上下文恢复；切换场景时立即刷新 HUD 统计；移动端自动限制 `pixelRatio <= 1.5` 与阴影贴图 `1024×1024`。
- **`js/perimeter_block_builder.js`**：移除逐栋 `rMat.clone()`，复用共享材质实例。
- **压测验证**：无头 Chromium（412×915 手机分辨率）连续 20 次四模式切换，几何体数量恒定无泄漏，`ERRORS: []`。

---

## 核心变更文件清单
- `index.html`（UI 标题、模式切换按钮、转角控制面板、图鉴抽屉）
- `index_standalone.html` & `build_standalone.js`（单文件离线构建）
- `js/corner_building_builder.js`（13 类任意角度转角与双翼穿插建筑）
- `js/asset_catalog.js`（49 项资产图鉴清单与 GPU 销毁）
- `js/perimeter_block_builder.js`（街区转角/穿插楼自动布局与全橘顶支持）
- `js/barcelona_medieval_builder.js`（橘顶小镇构建与水岸朝向修正）
- `js/main.js`（静态几何合批、切场景显存释放、上下文恢复与移动端调优）
