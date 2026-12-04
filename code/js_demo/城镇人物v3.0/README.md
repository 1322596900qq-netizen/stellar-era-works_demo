# 星纪工厂 · 城镇方块人 53 职业融合版 (v3.0)

## 双入口说明
- **`index_pc.html`**：电脑端模块化多文件入口（`css/styles.css` + `js/vendor/three.min.js` + `js/util` `js/character` `js/scene` `js/ui` 各模块）。
- **`index_mobile.html`**：手机端零外链离线直开入口（已把 `three.min.js` 与全部样式脚本内联，安卓文件管理器点开即用）。
- **`index.html`**：按 UA / 屏幕尺寸自动跳到上面两版，双击它就能打开。

## 融合亮点
1. **城镇场景与方块人美术（来自 blocky-villager）**：明亮渐变天空、程序化像素草地与石板广场、26 棵方块树、9 座双坡屋顶村落小屋、22 座远景丘陵；人物采用 6 面烘焙 AO + 像素噪点纹理 + 无缝肩胯枢轴。
2. **全量 53 职业角色（覆盖 143 科技节点）**：按 时代一(14) / 时代二(9) / 时代三(16) / 时代四(9) / 理论社会(5) 分类，支持搜索与导出 JSON（`data/all_53_roles_town_v3.json`）。
3. **三大预览模式一键切换**：
   - **👤 单人预览**：支持待机/行走/奔跑/劳作/挥手/欢呼/手动 5 关节姿势、自转、线框、自然版(MC)/Q版及经典像素脸/可爱矩形眼切换。
   - **👥 阵列预览**：将当前时代或全部 53 角色排成整齐方阵同屏做动作检阅。
   - **🏘️ 城镇自由移动**：沿用 InstancedMesh 高性能架构，支持 53 / 300 / 1000 / 2500 / 5000 人在城镇石板广场自由漫游与避让。

## 目录
```
index.html            设备分发（PC/手机自动跳转）
index_pc.html         电脑端（模块化）
index_mobile.html     手机端（单体离线）
css/styles.css
js/vendor/three.min.js    r149，本地化，离线可用
js/util/geom.js           顶点色盒子与合并
js/util/pixel.js          程序化像素贴图（草地/石板/噪点/假阴影）
js/character/roles.js     53 职业 × 143 科技节点 + 配色
js/character/blockman.js  方块人几何（关节枢轴、AO、脸部）
js/character/animator.js  待机/行走/奔跑/劳作/挥手/欢呼 与 5 关节手动
js/scene/stage.js         城镇场景（广场/小屋/树/丘陵）+ 相机
js/character/crowd.js     InstancedMesh 人群（单人/阵列/城镇）
js/ui/app.js              面板、图鉴、HUD、压测
data/all_53_roles_town_v3.json   53 职业数据（导出用）
```

## 性能（1600×900，Chrome 桌面独显，非垂直同步）
| 场景 | 三角面 | DrawCall | FPS |
| --- | --- | --- | --- |
| 单人 | 324（人均） | 11 | 144 |
| 阵列 53 人 | 17,796 | 324 | 100 |
| 城镇 300 人 | 100,776 | 324 | 144 |
| 城镇 2500 人 | 839,412 | 324 | 117 |
| 城镇 5000 人 | 1,678,836 | 324 | 76 |

> 53 套职业各有一组 InstancedMesh（每套 6 个部位），所以 DC 固定 324 不再随人数涨；逻辑耗时 5000 人约 8.9ms。

> 自测截图不进仓库，放在 `art/探索/城镇人物v3.0/`（网页版在 `web_preview/`，Unity 版在同级）。
