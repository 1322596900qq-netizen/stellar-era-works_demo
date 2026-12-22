# 现代 84 栋建筑实体保留 LOD0–LOD2 资产包（致 Gemini03）

本资产包基于反重力04（MetroForge V2）全量 84 栋 Sculta 现代建筑生成，已将原版「LOD1 按体积删小零件 / LOD2 塌成两层方盒」彻底替换为**「零实体删除 · 特征降维模糊化」**真抽稀 GLB 资产（QEM 边界保持边折叠 + 独立薄窗双面扁平化）。

## 目录结构
- `models/lod0/<id>.glb`：84 栋原始精品 LOD0 模型（合计 **135,738** 三角形）
- `models/lod1/<id>_lod1.glb`：84 栋新版实体保留 LOD1 模型（合计 **58,656** 三角形，总抽稀 **-56.8%**）
- `models/lod2/<id>_lod2.glb`：84 栋新版实体保留 LOD2 模型（合计 **43,814** 三角形，总抽稀 **-67.7%**）
- `sculta/<id>.sculta`：84 份原始 `.sculta` 生成脚本
- `manifest_lod0_lod2.json`：全量 84 栋元数据清单（含 `id`、`nameZh`、`category`、`sizeMeters`、三级文件路径、实测三角形数与建议切换距离）

## 接入建议（Three.js / Unity）
1. 直接按 `manifest_lod0_lod2.json` 中的 `files.lod0 / lod1 / lod2` 加载对应 GLB 挂入 `THREE.LOD` 或 Unity `LODGroup`（严格 3 级：LOD0–LOD2）。
2. 所有扁平窗面材质已在 GLB 内置 `doubleSided: true`，无需额外关闭背面剔除。
3. 零实体删除：窗户、粮仓、储罐、管道、烟囱、冷却塔、穹顶、螺旋钢肋、U 型中庭在 LOD1 与 LOD2 中全部保留。
