# Gemini 交接包路径契约（一键覆盖）

下游用 `package_script/apply_gemini_overlay.ps1` 把 zip **按路径直接盖进仓库**。要让这一键成立，Gemini 交出来的包必须遵守下面规则。

## 必须

1. **zip 内路径 = 相对仓库根 `stellar-era-works/` 的路径**  
   正确：
   ```
   code/demo/stellar-era-works-demo/Assets/Scripts/Manager/C4Blast/Core/C4Terrain.cs
   docs/代码设计/xx.md
   ```
   错误：
   ```
   C4Terrain.cs
   Assets/Scripts/...
   Fix_Pack/C4Terrain.cs
   stellar-era-works/code/...
   ```
2. **只改源码 / 文档 / shader**，不要交 Unity `Library`、`Temp`、整工程拷贝。
3. **不要交 `.meta`**（GUID 以本仓库为准）。
4. **不要交媒体**：`fbx` / `mp4` / `png` / `jpg` / `blend` / `zip`。
5. 新建模块时仍用完整仓库相对路径建目录，例如  
   `code/demo/stellar-era-works-demo/Assets/Scripts/Manager/NewModule/...`  
   覆盖脚本允许 `NEW` 文件，但路径前缀必须是 `code/`、`docs/` 或 `package_script/`。

## 推荐 zip 形态

- 根目录不要再套一层无关文件夹名；若必须有一层，内层第一级仍须是 `code/` 或 `docs/`。
- 附带一张很短的 `README.txt`（可选，覆盖时会被跳过若不以约定前缀开头——当前脚本会 `SKIP root`；说明文档请放 `docs/...`）。

## 本机一键

只覆盖：

```powershell
.\apply_gemini_overlay.ps1 -Source D:\Download\xxx.zip
.\apply_gemini_overlay.ps1 -Source D:\Download\xxx.zip -DryRun
```

覆盖 + 编译运行（推荐，可把 zip 拖到参数位）：

```powershell
cd package_script
.\apply-and-build.ps1 D:\Download\C4Blast_Core_And_View_Fix_v3.zip
```

更完整的工程说明见：

`code/demo/stellar-era-works-demo/README-for-gemini.md`

## 验收口令（给 Gemini）

> 修复包路径必须从 `code/` 或 `docs/` 起笔，与仓库树一致；Blender 脚本进 `code/demo/stellar-era-works-demo/blender/<分类>/`；JS 原型进 `.../js_demo/<分类>/`；不要 `.meta` 和媒体。下游用 `apply-and-build.ps1 <zip>` 一键覆盖并编译运行。
