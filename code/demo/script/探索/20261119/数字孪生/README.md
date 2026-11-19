# 20261119 数字孪生探索

本期约定（v2）：**无河流**；**山 = 30–60m 高程**；海/湖 = **凹地 elevation + 半透水**；土壤 = **大块草/土色块**；树 = `trees.json`。权威 `SEWTWIN2`。

## map → Twin 映射

| map 脚本 | 作用 | Twin 字段 |
|----------|------|-----------|
| `hydrology_m0.py` | 海陆场 / 湖 | `water`；陆地 `elevation` 基底 |
| `mountains_m0.py` | 峰落位与高度 | 叠加进 `elevation`（无山 Mesh） |
| `resources_m0.py` | 丰度 / 矿环 | `ore`、辅助 `oil` |
| `forests_m0` 思路 | 肥沃/林 | `fertility` / `forest` / `barren` |
| `river_gen_m0` | 河流 | **关闭**（flags 无河） |
| `build_m0_planet.py` | 旧一站式 bake | 由本目录 `bake_twin_to_blend.py` 替代探索路径 |

## 脚本

| 文件 | 作用 |
|------|------|
| `twin_io.py` | SEWTWIN1 读写 |
| `gen_planet_twin.py` | 生成 `out/planet_twin.planet.bin` |
| `render_twin_six_views.py` | 无建模六视图伪彩 → `art/探索/20261119/` |
| `render_elevated_six_views.py` | 高程位移六视图 → `blend_view_*`（无 Blender 回退） |
| `bake_twin_to_blend.py` | bpy：孪生→`.blend` + 六视图（需本机 Blender） |

## 运行

```powershell
cd code/demo/script/探索/20261119/数字孪生
python gen_planet_twin.py --res-u 360 --res-v 180
python render_twin_six_views.py          # twin_view_* 伪彩
python render_elevated_six_views.py      # blend_view_* 高程位移预览（无 Blender 时用）
# 有 Blender 时写 .blend + 官方渲染：
# & "D:\Program Files\Blender Foundation\Blender 4.1\blender.exe" -b -P bake_twin_to_blend.py -- --twin out/planet_twin.planet.bin --out-blend D:\gitcode\stellar-era-works\resource\探索\20261119\planet_twin_bake.blend --out-dir D:\gitcode\stellar-era-works\art\探索\20261119
```

`.bin` 已 gitignore；交付图进 `art/探索/20261119/`。
