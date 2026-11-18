# 探索 / 球体河流（审核通过）

| 脚本 | 作用 |
|------|------|
| `river_strategy_sphere_v5.py` | v5 球面河流路径：山 → 大陆中心 → 远洋 |
| `preview_sphere_river_blender.py` | 开凿河道、Land 裁切水面、入海截断、统一水色并渲染审阅图 |
| `run_v5_sphere_deliver.py` | 一键交付：生成路径 + Blender 渲染 |
| `paths_explore.py` | `art/探索`、`resource/探索` 日期目录工具 |

中间迭代脚本在本地 `code/demo/script/归档/20261118/`（已 ignore）。

日期目录（`SEW_ART_DATE=YYYY-MM-DD` 可覆盖）：

| 产物目录 | 内容 |
|----------|------|
| `art/探索/<date>/` | 阶段性审阅截图（河段 + 星球 0°/180°） |
| `resource/探索/<date>/` | `m0_planet_sphere_river.blend` |
| `resource/探索/` | 底模 `m0_little_planet_r1000.blend/.fbx` |
