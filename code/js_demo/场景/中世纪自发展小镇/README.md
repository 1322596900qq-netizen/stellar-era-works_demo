# 中世纪自发展小镇 · Foundation 玩法闭环 + 全建筑蓝图渐进建造 + 20km 6/3/3 LOD

本目录为《星纪工厂》第一时代 **中世纪自发展小镇（PC 模块化零重复造轮子版）**，直接通过相对路径复用仓库已有的 Sculta 中世纪 LOD0–LOD2 GLB 资产、20km 草原地形、`tree.js` 6 层森林引擎、`glb_lod3_loader.js` 及 `城镇人物v3.0` 53 职业方块人系统。

## 启动方式（PC 模块化）
在 `D:\gitcode\stellar-era-works_demo\code\js_demo` 目录下启动静态 HTTP 服务：
```bash
python -m http.server 8097
```
浏览器打开：`http://127.0.0.1:8097/场景/中世纪自发展小镇/index.html`

## 核心特性
1. **严格复用，零重复造轮子**：
   - 建筑与载具/物资模型：直接复用 `../中世纪/models/lod0~lod2/` 与 `models/resources/lod0~lod2/` + `glb_lod3_loader.js`（3 层 LOD0–LOD2 + GPU Instancing）。
   - 超大地图与 6 层树木：直接复用 `mega_grassland_20km.js`（20km × 20km 6 环 Clipmap 草原 + 5,200+ 棵外围 6 层 LOD 森林）与 `tree_js_engine.js`（内圈可砍伐/倒木/树桩/护林人补种再生幼苗 6 层 LOD 互动林区）。
   - 人物 3 层抽稀：直接复用 `城镇人物v3.0`（`roles.js` / `blockman.js` / `animator.js`），实现 `LOD0` 完整 6 件 5 关节动画 + 搬运物资、`LOD1` 去骨骼合批简化体、`LOD2` 全图 1-DrawCall 远景代理。
2. **Foundation 写死职业闭环与永续林业**：
   - 建造工人、伐木工/锯木工、护林人、浆果采集工、采石石匠、麦田农夫、货栈搬运工、马车运输工（`ent_oxcart_barrow` / `ent_trade_wagon`）、磨坊/面包/酿酒/铁匠工匠、调酒师。
3. **严禁瞬刷 · 全建筑蓝图与四阶段渐进建造**：
   - 所有建筑均以 **1m×1m 青紫网格 + 真实 GLB 半透明全息轮廓 + 线框 + 资源缺口浮标** 落地，经居民搬运真实物资堆垛后，按 **地基平整与石墩 → 三维木质脚手架 → 主体自下而上剪裁升起与尘土反馈 → 拆脚手架交付** 完成施工。
4. **多 AI 文明解耦底座**：
   - 城镇抽象为独立 `SettlementFaction` 实例，默认运行 1 座无干涉自发展主镇（支持 `1× / 5× / 20×` 倍速），点击 **「⚔️ +生成第2个AI文明」** 即可在 20km 大地图远方同步实例化独立演化的 AI 竞争小镇。
