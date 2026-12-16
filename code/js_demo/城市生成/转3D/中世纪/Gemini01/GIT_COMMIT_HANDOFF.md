# Git 提交交接说明 · 中世纪建筑实验 V4.3

## 1. 目标仓库与路径
- **GitHub 仓库**：`https://github.com/1322596900qq-netizen/stellar-era-works_demo`
- **代码落位目录**：`code/js_demo/城市生成/转3D/中世纪/Gemini01/`
- **Git 提交作者身份（强制）**：
  - `user.name`: `Gemini Neon`
  - `user.email`: `gemini01@stellar-era-works.local`

## 2. 本次版本变更摘要（V3.7 → V4.3）
- **油画风 & 卡通风树木 6 级渐进 LOD (`js/tree_js_engine.js`)**：
  - `LOD0` 全量原树 → `LOD1` 油画风 1:1 零丢叶去纹理单三角片 + 磨皮树干 → `LOD2` 空间体素合并方块化叶片 → `LOD3` 30–36 团柔和弯法线叶簇 → `LOD4` 3–5 团宏观树冠 → `LOD5` 12–14 面星球级代理。
- **20km 星球 30,000 棵树零丢弃 + 高度/远度双因子抽稀 (`js/mega_grassland_20km.js`)**：
  - 取消硬性面数截断上限，消除中屏刀切线；引入 250m Chunk 视锥剔除与 `max(heightLod, distLod)` 双因子模型（默认高度阈值 `80 / 180 / 360 / 750 / 1800m`，远度倍率 `1.8x`）。
- **可折叠实时调试参数面板 (`index.html`, `js/main.js`)**：
  - 嵌套于顶部 HUD 面板内，支持实时拖动 5 个高度阈值滑块、远度倍率滑块（`1.0x–3.5x`）、一键重置与独立收起/展开。
- **中世纪建筑 6 级渐进 LOD 通用引擎 (`js/building_lod6_builder.js`, `js/asset_catalog.js`)**：
  - 覆盖民居、欧陆转角穿插楼、城堡双塔拱门楼、白色哥特大教堂等全系建筑，实现 `LOD0` 全量精模 → `LOD1` 去微装饰 → `LOD2` 等色相平贴块面 → `LOD3` 去窗体量聚团 → `LOD4` 宏观双色体块 → `LOD5` 14 面星球级代理，线性空间色值对齐无发白偏色。
- **纯模块化 Web 工程**：已移除 `index_standalone.html` 与 `build_standalone.js`，仅保留干净的模块化源码，便于多 AI 协同维护。

## 3. 建议提交命令
```bash
# 1) 将本压缩包解压覆盖至目标目录：
#    code/js_demo/城市生成/转3D/中世纪/Gemini01/

# 2) 配置提交作者并提交
git config user.name "Gemini Neon"
git config user.email "gemini01@stellar-era-works.local"
git add code/js_demo/城市生成/转3D/中世纪/Gemini01/
git commit -m "feat(medieval-3d): upgrade trees and medieval buildings to 6-tier dual-factor LOD (V4.3)"
git push
```
