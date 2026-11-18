# map 脚本速查

| 文件 | 作用 |
|------|------|
| `build_m0_planet.py` | 入口：组装陆地/水/山/林/云/礁并导出 blend+fbx；光源在 `setup_world_lights_cameras` |
| `run_build_r1000.ps1` | 生成直径 2km（`LP_RADIUS=1000`）一键脚本 |
| `open_in_blender.ps1` | 打开指定 blend/fbx，切到材质预览（避免 Solid 灰模） |
| `hydrology_m0.py` | 水文场：海陆掩膜、湖塘、水深（碎小湖填回陆地） |
| `mountains_m0.py` | 雪山落位与峰形参数 |
| `forests_m0.py` | 树林分布与树种高度 |
| ~~`clouds_m0.py`~~ | **已废弃** → `code/demo/废弃/clouds_m0.py`（默认不生成云） |
| `poles_m0.py` | 极地冰盖 / 苔原着色 |
| `river_gen_m0.py` | 蜿蜒河流路径 |
| `resources_m0.py` | 资源点 / 矿产相关参数 |

| 光源 | 位置 |
|------|------|
| Blender Sun/Fill/BackKey | `build_m0_planet.py` → `setup_world_lights_cameras` |
| Unity Sun/Fill | `stellar-era-works-demo/Assets/Editor/PlanetPreviewCapture.cs`（对齐 Blender 方向） |

废弃（已移出，不参与生成）：
- `code/demo/废弃/grass_m0.py`（全星球草丛，宇宙尺度性能过差）
- `code/demo/废弃/clouds_m0.py`（程序化云团观感差，默认关闭；`LP_SKIP_CLOUDS=0` 才启用）

| 环境变量 | 含义 |
|----------|------|
| `LP_RADIUS` | 星球半径 m（直径=2×半径）；本 demo 用 `1000` |
| `LP_SUFFIX` | 输出文件名后缀，如 `_r1000` |
| `LP_SKIP_CLOUDS` | 默认 `1` 跳过云；设 `0` 才启用废弃云脚本 |
| `LP_SKIP_GRASS=1` | 跳过草（默认也应跳过） |
| `LP_TREE_SCALE` | 树木整体缩放，城建默认 `0.45`（约 4–8 m） |
| `LP_RIVER=auto` | 山脚→海洋蜿蜒河（宽约 10–20 m） |
| `LP_RIVER_WIDTH_START/END` | 河宽 m，默认 `10` / `18` |

| 输出 | 路径 |
|------|------|
| blend / 预览 | `stellar-era-works/art/generated/` |
| FBX 权威源 | `stellar-era-works/resource/探索/` |
| 树等素材 | `little-planet/resources/...`（`LP_ROOT`） |
