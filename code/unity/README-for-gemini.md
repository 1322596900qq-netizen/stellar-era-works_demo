# README for Gemini — Unity Demo 工程约定

仓库：`stellar-era-works`  
本工程：`code/demo/stellar-era-works-demo/`

你交的每一份修复 / 新增包，必须能被本机脚本 **按路径一键覆盖**，然后自动 `build-run`。

---

## 1. 交接 zip 路径格式（硬约束）

**zip 内路径 = 相对仓库根的路径**，从 `code/` 或 `docs/` 起笔。

### 正确

```text
code/demo/stellar-era-works-demo/Assets/Scripts/Manager/C4Blast/Core/C4Terrain.cs
code/demo/stellar-era-works-demo/Assets/Shaders/Foo.shader
code/demo/stellar-era-works-demo/blender/挖掘与载具v8.2/generate_mining_vehicles_blender.py
code/demo/stellar-era-works-demo/js_demo/挖掘规划v2/excavation_planner_v2_3d.html
docs/代码设计/30-挖掘与倾倒规划v2.md
```

### 错误

```text
C4Terrain.cs
Assets/Scripts/Manager/C4Blast/Core/C4Terrain.cs
Fix_Pack/C4Terrain.cs
stellar-era-works/code/demo/...
```

### 同时禁止

- `.meta`（GUID 以本仓库为准）
- 媒体 / 大二进制：`fbx` `mp4` `png` `jpg` `blend` `zip`
- `Library/` `Temp/` `Obj/` `Logs/` `UserSettings/` `Build/`

新建模块也写全路径，例如：

```text
code/demo/stellar-era-works-demo/Assets/Scripts/Manager/NewModule/Foo.cs
```

---

## 2. 本工程目录（你要认的树）

```text
stellar-era-works-demo/
├── Assets/                 # Unity 运行时代码、场景、Resources（已入库部分）
│   └── Scripts/Manager/    # 各 Demo 模块（ExcavationV82 / PlannerV2 / C4Blast / …）
├── Packages/
├── ProjectSettings/
├── blender/                # ★ 全部 Blender 生成脚本（按主题分类，给 AI 读/改）
├── js_demo/                # ★ 全部已签收 JS 原型（按主题分类，给 AI 对照）
└── README-for-gemini.md    # 本文件
```

`blender/` 与 `js_demo/` 在工程根下、**不在** `Assets/` 内，Unity 不会把它们当资源导入。

权威 C# 仍以 `Assets/Scripts/...` 为准；`code/demo/script/探索/...` 是历史探索目录，对照时以本工程 + `js_demo` / `blender` 为准即可。

---

## 3. blender/ 分类索引

| 目录 | 内容 |
|------|------|
| `blender/挖掘与载具v8.2/` | 矿车刚体建模、LOD 抽稀 |
| `blender/人物建模v6.0/` | Q 版村民基底与批次抽稀 |
| `blender/人物建模v6.1/` | v6.1 基底、村民、行走、抽稀 |
| `blender/建筑/` | 时代建筑生成与 FBX 检查 |
| `blender/河流/` | 球面河流预览 |
| `blender/数字孪生/` | blend 烘焙与六视图渲染 |

改建模管线时：把改好的 `.py` 仍放回对应分类目录，路径写全。

---

## 4. js_demo/ 分类索引

| 目录 | 内容 |
|------|------|
| `js_demo/挖掘与载具v8.2/` | 挖掘倾倒 3D sim、载具 showcase |
| `js_demo/挖掘规划v2/` | Captain-of-Industry 式规划交互（已签收） |
| `js_demo/寻路v8.0/` | 2.5D 寻路预览、Demo6 预览、5000 人 bench |
| `js_demo/水体与挖掘v8.3/` | 水体 + SDF 刚体山签收版 |
| `js_demo/城镇道路v9.0/` | 城镇分区道路 sim |
| `js_demo/建设v7.0/` | 茅草屋建设参考 |
| `js_demo/建设v7.1/` | 中世纪 16 建筑包 |
| `js_demo/Demo6/` | 星球网格检查、蓝图预览 |

Unity 落地必须以对应 JS 的算法与交互为准，**禁止**把 JS 里的占位方块车/假全图水面抄进正式资产。

---

## 5. 下游一键流程（你不用跑，但要让包能被跑）

本机命令（把 zip 拖到参数位置即可）：

```powershell
cd D:\gitcode\stellar-era-works\package_script
.\apply-and-build.ps1 D:\Download\Your_Fix_Pack.zip
```

脚本会：解压 → 按仓库相对路径覆盖 → 调用 `code/demo/script/unity/build-run.ps1` 编译并启动。

---

## 6. 给你的验收口令（回复里复述一遍）

> 修复包路径必须从 `code/` 或 `docs/` 起笔，与仓库树一致；Blender 脚本进 `code/demo/stellar-era-works-demo/blender/<分类>/`；JS 原型进 `.../js_demo/<分类>/`；不要 `.meta` 和媒体。下游用 `apply-and-build.ps1 <zip>` 一键覆盖并编译运行。
