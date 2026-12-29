# 《星纪工厂》时代一：中世纪拓荒 3D 场景与 48 套 Sculta 建筑实体库 (V1.0)

本模块位于 `js_demo/场景/中世纪`，面向《星纪工厂》科技树 **时代一（中世纪拓荒 · 20 个科技节点）**，参考 **《庄园领主 Manor Lords》《奠基 Foundation》《遥远边陲 Farthest Frontier》** 写实暖哑光中世纪城建美学，采用本机 **Sculta 0.4.7** 完整建模并导出了 **48 套静态建筑与核心实体（LOD0–LOD2 共 144 个 GLB）**，无缝集成了仓库既有的 **tree.js 6 级 LOD 树木**、**无缝多频噪声草地**、**无重叠石板/土路路网**与 **时代一 14 职业方块人**。

## 快速运行（双入口）

1. **零配置双击直开（推荐，支持 PC & 手机离线秒开）**：
   - 直接在资源管理器中双击打开 **`index_standalone.html`**（已将 Three.js、tree.js 森林、14 职业方块人、全部 CSS/JS、清单与 **144 个 LOD0–LOD2 GLB** 完整 Gzip+Base64 内联为单个 ~2.9 MB 离线文件，无需起本地服务器）。
2. **多文件开发模式（需本地 HTTP 服务）**：
   ```powershell
   cd D:\gitcode\stellar-era-works_demo\code\js_demo\场景\中世纪
   python -m http.server 8091
   # 浏览器打开 http://127.0.0.1:8091/
   ```

## 重新构建与打包管线

```powershell
# 1. 生成全部 48 套 .sculta 源码并经 sculta.exe --strict --scene 导出 LOD0 GLB + 16 张四视图预览
python scripts/build_all_sculta.py

# 2. 运行实体保留多进程抽稀管线生成 LOD1 / LOD2 GLB 并更新 data/manifest_medieval_era1.json
python scripts/entity_preserving_lod.py --all

# 3. 一键打包全部代码与 144 个 GLB 为单文件双击离线版 index_standalone.html
python scripts/build_standalone.py
```

## 资产与性能指标

- **全量覆盖**：43 栋中世纪科技树与市政建筑 + 5 套中世纪静态实体（篷布贸易马车、牛车与手推车、单桅柯克帆船、农牧家畜群、矿脉与浆果资源点），100% 覆盖时代一 20 个科技节点及备注补充项（护林人小屋、车马驿站）。
- **实体保留 3 级建筑 LOD（100% 零节点删除）**：
  - 全库 48 套总面数：`66,292 (LOD0) → 26,502 (LOD1, -60.0%) → 17,228 (LOD2, -74.0%)`。
- **世界 6 级 LOD 联动（对齐 `a357fe7` 提交规范）**：
  - 世界/树木 `LOD0–LOD1` → 建筑 `LOD0`
  - 世界/树木 `LOD2–LOD3` → 建筑 `LOD1`
  - 世界/树木 `LOD4–LOD5` → 建筑 `LOD2`
- **未来动态化预留**：V1.0 为纯静态版本，所有动态潜质部件（如 `windmill/sails`、`sawmill/wheel`、`harbor/crane`、`wagon/wheels`、`cog_ship/sail`、`*/fire_flame`、`*/chimney_top`、`*/flags`）均已独立分组导出为独立 glTF 节点。
