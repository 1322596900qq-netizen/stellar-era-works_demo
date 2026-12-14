# Git 提交交接说明 · 中世纪建筑实验 V4.5

- **目标仓库**: `https://github.com/1322596900qq-netizen/stellar-era-works_demo`
- **目标代码路径**: `code/js_demo/城市生成/转3D/中世纪/中世纪建筑实验V4.5/`
- **Git 提交身份**:
  - `user.name`: `Gemini Neon`
  - `user.email`: `gemini-neon@stellar-era-works.ai`
- **建议 Commit Message**:
  `feat(medieval-3d): V4.5 terrain-hugging roads, organic canal bridges, 20km dirt road network & unified grass shader`

## 打包说明
- 本压缩包为**纯模块化 Web 源码包**，已剔除 `index_standalone.html` 与 `build_standalone.js`（避免单文件 HTML 干扰仓库协作与 AI 读取）。
- 包含完整运行依赖：`index.html`、`js/*.js`、`vendor/three.min.js`、`StarFactory_BillowGrass20km.hlsl` 及历史设计文档 `GIT_CHANGELOG_AND_DESIGN_V3.6_TO_V4.2.md`。

## V4.4 -> V4.5 核心变更摘要
1. **修复城墙双广场（Scene 2）拉近时道路沉陷穿模**（`js/road_network_builder.js`、`js/walled_town_builder.js`）：
   - 为路网生成器增加 `groundHeightFn` 地形高程采样与长段纵向细分，并配合道路走廊整平，确保任意视角下道路贴地零沉陷。
2. **现代中世纪小镇（Scene 3）运河桥梁与路网有机融合**（`js/barcelona_medieval_builder.js`）：
   - 将 3 座运河桥梁并入主路网拓扑，补齐南岸滨水大道，桥面与道路平齐衔接并增加桥台/桥墩结构。
3. **恢复 20km 星球草原（Scene 4）有机土路网络**（`js/mega_grassland_20km.js`）：
   - 恢复四向土路网络、高程互锁贴地、双车辙印、3D 草土过渡带、村庄四向广场、林间走廊与高空抗锯齿。
4. **全 4 个场景统一采用 Scene 4 草地着色器**（`js/mega_grassland_20km.js`、`js/main.js` 等）：
   - 通过 `createUnifiedGrassMaterial` 将 V3.6 Living Meadow 草地材质统一应用至全部 4 个场景，消除跨场景色差与质感割裂。
