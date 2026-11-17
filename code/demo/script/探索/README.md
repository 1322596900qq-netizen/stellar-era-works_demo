# 探索 / 河流重构

| 脚本 | 作用 |
|------|------|
| `extract_river_mask.py` | 概念图拆出河流纯色蒙版（河蓝 / 陆绿） |
| `river_strategy_2d.py` | 可调参航向积分蜿蜒 → 平面纯色河图 |
| `fit_river_overlap.py` | 与蒙版软重叠拟合（目标 ≥95%） |
| `gen_river_variants.py` | 弯折算法说明 + 多风格变体 |
| `river_strategy_sphere.py` | 球面版：山 → 大陆中心 → 远端海洋（近半圈） |
| `preview_sphere_river_blender.py` | 在星球 blend 上建模长河并渲染审阅截图 |
| `run_river_pipeline.ps1` | 一键跑平面 1→拟合→变体 |
| `run_preview_sphere_river.ps1` | 重生球面 JSON + Blender 截图 |

日期目录（可用 `SEW_ART_DATE=YYYY-MM-DD` 覆盖，默认今天）：

| 产物目录 | 内容 |
|----------|------|
| `art/探索/<date>/` | 蒙版、拟合、变体、球面展开、**Blender 截图** |
| `resource/探索/<date>/` | `river_sphere_path.json`、`m0_planet_sphere_river.blend` |
| `resource/探索/` | 底模 `m0_little_planet_r1000.blend/.fbx`（共用） |

Blender 标记色：橙=山源，黄=大陆中心（城），青=远端河口。
