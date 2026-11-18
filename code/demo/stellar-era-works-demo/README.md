# stellar-era-works-demo

星纪工厂终极项目的 Unity / 团结引擎 PC Demo（不做 ARM / 移动端）。

| 项 | 值 |
|----|----|
| 引擎 | 团结 / Unity **2022.3.62t16** |
| 目标平台 | Windows Standalone（后续可加 Linux） |
| 星球权威源 | `stellar-era-works/resource/探索/m0_little_planet_r1000.fbx`（直径 2km） |
| 生成脚本 | `code/demo/script/map/` |

## 打开

```powershell
& "D:\Program Files\Tuanjie Hub\2022.3.62t16\Editor\Tuanjie.exe" `
  -projectPath "D:\gitcode\stellar-era-works\code\demo\stellar-era-works-demo"
```

戴森球式视角 Demo：菜单 →「星球视角 · 戴森球式缩放倾斜」；或编辑器菜单  
`StellarEra/Setup Planet Orbit Camera Scene` / `StellarEra/Record Planet Orbit Demo Video`。  
交付样片：`art/20261117/planet_orbit_camera_zoom_rotate.mp4`。

Demo3 星球网格：菜单 →「Demo3 · 星球网格建造」；或编辑器菜单 `StellarEra/Setup Demo3 Planet Grid Scene`
（批处理 `-executeMethod SetupPlanetGridDemo.RunBatch`）。
网格规则（`PlanetGridBuilder`）：赤道 64 条经线（格宽约 98m）；纬向每行等高，
环向经线数取 cos(纬度) 对应的 2 的幂，逐级减半，极区收敛为 8 个扇形；
相邻行经线数突变的纬线作为断层主网格线，8 条 45° 主经线常显。

## 命令行打包 / 运行

```powershell
# 打包：输出 Build\Windows\StellarEraWorksDemo.exe，日志 Build\build-windows.log
powershell -ExecutionPolicy Bypass -File code\demo\script\unity\build.ps1

# 运行已打包的 exe
powershell -ExecutionPolicy Bypass -File code\demo\script\unity\run.ps1

# 打包成功后立即运行
powershell -ExecutionPolicy Bypass -File code\demo\script\unity\build-run.ps1
```

- 打包前必须关闭团结编辑器（脚本检测到 `Tuanjie.exe` 会直接中止）。
- 构建入口是 `Assets/Editor/BuildPlayerTool.cs` 的 `BuildPlayerTool.BuildWin64`（显式 `BuildPipeline.BuildPlayer`）。
- 移动/重命名脚本后报 `error CS2001` 时，加 `-Clean` 清理 `Library\Bee` 与 `Library\ScriptAssemblies` 再重跑。
- 玩家日志：`%USERPROFILE%\AppData\LocalLow\StellarEraWorks\StellarEraWorksDemo\Player.log`。

首次或换机：先把 `resource/探索/m0_little_planet_r1000.fbx` 拷到 `Assets/Models/`（与已有 `.meta` 同名同目录），再打开工程，避免 Unity 另生成新 GUID。

## 目录结构（维护用）

```
stellar-era-works-demo/
├── Assets/                 # 唯一要长期维护的内容根
│   ├── Editor/             # 编辑器工具（批处理截图、菜单搭建）
│   ├── Models/             # 星球 FBX（本地大文件）+ .meta（入库）
│   ├── Scenes/             # 主菜单 / 星球预览
│   ├── Scripts/UI/         # 运行时 UI（IMGUI 主菜单）
│   └── Shaders/            # 水质 / 大气 / 冰 / 顶点色
├── Packages/               # manifest（当前几乎只有内置 modules）
├── ProjectSettings/        # 工程设置（需入库）
├── Library/ Temp/ Logs/    # 本地生成，已 ignore
└── README.md
```

| 路径 | 作用 |
|------|------|
| `Assets/Scenes/MainMenu.unity` | 启动场景；标题 Stellar Era Works Demo |
| `Assets/Scenes/PlanetPreview.unity` | 星球预览场景（截图脚本可重建） |
| `Assets/Scenes/Demo3PlanetGrid.unity` | Demo3 星球网格场景（一个 2km 球体 + 建造网格 + 轨道相机） |
| `Assets/Scripts/PlanetGrid/PlanetGridBuilder.cs` | 生成球体与极区扇形 / 纬向方格网格（MeshTopology.Lines） |
| `Assets/Scripts/PlanetGrid/PlanetGridHud.cs` | Demo3 左上角标题、操作提示与网格参数 |
| `Assets/Editor/SetupPlanetGridDemo.cs` | 批处理搭建 Demo3 场景、材质与 Build Settings |
| `Assets/Shaders/PlanetGridLine.shader` | 网格线发光材质（按相机距离淡出） |
| `Assets/Scripts/UI/DemoMenuHud.cs` | 主菜单 + Demo 用例网格（IMGUI） |
| `Assets/Editor/SetupDemoMenu.cs` | 编辑器侧菜单/场景辅助 |
| `Assets/Editor/PlanetPreviewCapture.cs` | 从 `resource/探索` 同步 FBX → 导入 → 对齐 Blender 机位截图 |
| `Assets/Shaders/PlanetWater.shader` | 半透海水 |
| `Assets/Shaders/ThinAtmosphere.shader` | 薄大气 |
| `Assets/Shaders/IceGlass.shader` | 冰/玻璃感 |
| `Assets/Shaders/VertexColorLit.shader` | 顶点色受光 |
| `Assets/Models/*.fbx` | **不入库**（约 60MB+；见根 `.gitignore`） |
| `Assets/Models/*.fbx.meta` | **要入库**（GUID / 导入设置） |
| `ProjectSettings/` | 要入库 |
| `Packages/manifest.json` | 要入库 |
| `Library/` `Temp/` `Logs/` `UserSettings/` | 不入库 |

## Git：FBX 不提交，`.meta` 要不要交？

**要交。** 这是 Unity 大资源的常规做法，不会有问题。

| 文件 | 提交？ | 原因 |
|------|--------|------|
| `*.fbx` | 否 | 体积大；权威副本放 `resource/探索/` 或网盘 |
| `*.fbx.meta` | **是** | 固定 `guid`、缩放、材质映射等；场景引用靠它 |
| 其它 `Assets/**/*.meta` | **是** | 文件夹 / 脚本 / shader / 场景 GUID 都必须稳定 |

不交 `.meta` 的后果：别人拷回同名 FBX 后 Unity 会发新 GUID，`PlanetPreview` 等场景里的引用全变 Missing。

约定：

1. 仓库里保留 `m0_little_planet_r1000.fbx.meta`，忽略同名 `.fbx`。
2. 本机把 FBX **放到已有 `.meta` 旁边**再打开/导入，不要先空开工程让 Unity 新建 meta。
3. 更新模型时：替换 FBX → 让 Unity 再导入；若导入设置无改动，`.meta` 往往不变或仅小改，一并提交即可。

当前体量参考：`m0_little_planet_r1000.fbx` ≈ 60MB（ignore），对应 `.meta` ≈ 2MB（可提交，相对 FBX 可接受）。
