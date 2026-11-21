# stellar-era-works-demo

星纪工厂终极项目的 Unity / 团结引擎 PC Demo（不做 ARM / 移动端）。

| 项 | 值 |
|----|----|
| 当前版本 | **v3.5**（2026-11-21，脚本按 Common/Config/Entity/Core/Manager/Controller/UI 分层重构） |
| 引擎 | 团结 / Unity **2022.3.62t16** |
| 目标平台 | Windows Standalone（后续可加 Linux） |
| 星球权威源 | `stellar-era-works/resource/探索/m0_little_planet_r1000.fbx`（直径 2km） |
| 生成脚本 | `code/demo/script/map/` |

## 打开

```powershell
& "D:\Program Files\Tuanjie Hub\2022.3.62t16\Editor\Tuanjie.exe" `
  -projectPath "D:\gitcode\stellar-era-works\code\demo\stellar-era-works-demo"
```

Demo3 星球网格：菜单 →「Demo3 · 星球网格建造」；或编辑器菜单 `StellarEra/Setup Demo3 Planet Grid Scene`
（批处理 `-executeMethod SetupPlanetGridDemo.RunBatch`）。
网格规则（`PlanetGridBuilder`）：赤道 512 列（细格 12.3m），每半球 128 行且行高一致；
列数按 cos(纬度) 减半（512→256→…→8），分带边界约 60° / 75.5° / 82.8°，极区收敛为 8 扇形；
三级格子同源取子集：细格 / 中格 4×4（49m）/ 大格 16×16（196m），细格与中格按相机离地高度显示。
列数必须取 2 的幂且每带能被整除，否则主经线会与格线错开半格，出现「很窄的格子」。

Demo4 动态星球地形（= v3.0）：菜单 →「Demo4 · 动态星球地形」；或编辑器菜单 `StellarEra/Setup Demo4 Planet Terrain Scene`
（批处理 `-executeMethod SetupPlanetTerrainDemo.RunBatch`）。
交互场景与 v3.0 出图口径一致：4km 星球（半径 2000m）/ 8 级细分（65.5 万顶点、8.2m 间距）+ 球面草地 + 唯一连续大气。
进场景后 HUD 显示「生成中… + 当前阶段」，后台线程按 CPU 核数并行生成地形/森林，本机实测数据生成约 25 秒
（icosphere 0.4s、地形/湖/岸线 6s、微地形 2.4s、地表配色 1.5s、森林 14s），加建网格共约 30 秒，
生成期间窗口会短暂无响应属正常。

Demo5 游戏数据导入与导出（持续更新，最后更新 2026-11-21）：菜单 →「Demo5 · 游戏数据导入与导出」；
或编辑器菜单 `StellarEra/Setup Demo5 Save Load Scene`（批处理 `-executeMethod SetupDemo5SaveScene.RunBatch`）。
分两层：选择页 `Demo5Entry` 先选「新建世界 / 加载存档」（此时不生成星球），进入 `Demo5SaveLoad` 后左侧面板常驻，
可切换「导入存档 / 导出存档」。只保存/恢复「地图数据层 + 玩家视角」：导出写
`%USERPROFILE%\AppData\LocalLow\StellarEraWorks\StellarEraWorksDemo\saves\planet_yyyyMMdd_HHmmss.json`，
导入在场景内列表选文件后按数据层重新生成星球并恢复视角（约 30 秒）。
格式与扩展流程见 `docs/可行性方案/探索/数字孪生/20261121-游戏数据导入与导出.md`。

> 旧的「星球预览」与「星球视角」两个 Demo 已删除（对应 `PlanetPreview` / `PlanetOrbitCamera` 场景），
> 需要时可再用 `StellarEra/Setup Planet Orbit Camera Scene` 重新生成。

## 视角操作（所有 Demo 共用 `PlanetCameraManager` + `PlanetCameraInputController`）

| 操作 | 行为 |
| --- | --- |
| 滚轮 | 缩放；远距倾角趋近 90°（直视球心）、近距 20°（贴地），最近时锁死 20° |
| 右键拖动（远景，基准倾角 > 60°） | Google Earth 世界拖拽：按住的点锁在鼠标下，往任意方向拖都跟手，可无限旋转 |
| 右键拖动（近景，≤ 60°） | 绕主轴（地心 ↔ 屏幕中心地表点）旋转；左右转、上下只改俯仰 |
| 中键拖动 | 绕**地心**翻滚：任意方向跟手旋转星球本体，只转不平移，远近都可用 |

> 模式分界 60°、最大缩放地面角 20° 等常量见 `Assets/Scripts/Common/PlanetCameraConstants.cs`；
> 设计说明见 `docs/代码设计/10-星球视角交互设计.md`。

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
│   ├── Editor/             # 编辑器工具（批处理截图、菜单搭建、Benchmark）
│   ├── Models/             # 星球 FBX（本地大文件）+ .meta（入库）
│   ├── Scenes/             # 主菜单 / Demo3 / Demo4 / Demo5
│   ├── Scripts/            # 运行时脚本，先按层再按业务域
│   │   ├── Common/         # 枚举 + 常量（禁止魔法值）
│   │   ├── Config/         # 可调参数（ScriptableObject / 参数类）
│   │   ├── Entity/         # 纯数据实体（存档 DTO）
│   │   ├── Core/           # 业务逻辑（网格 / 存档 / 缩放曲线）
│   │   ├── Manager/        # 实体生命周期（星球 / 草地 / 相机 / 大气）
│   │   ├── Controller/     # 单例流程门面（输入 / 会话传参）
│   │   └── UI/             # 页面（IMGUI 菜单 / Demo 页）
│   └── Shaders/            # 水质 / 大气 / 冰 / 顶点色 / 草
├── Packages/               # manifest（当前几乎只有内置 modules）
├── ProjectSettings/        # 工程设置（需入库）
├── Library/ Temp/ Logs/    # 本地生成，已 ignore
└── README.md
```

| 路径 | 作用 |
|------|------|
| `Assets/Scenes/MainMenu.unity` | 启动场景；标题 Stellar Era Works Demo |
| `Assets/Scenes/Demo3PlanetGrid.unity` | Demo3 星球网格场景（一个 2km 球体 + 建造网格 + 轨道相机） |
| `Assets/Scenes/Demo4PlanetTerrain.unity` | Demo4 程序化星球地形（4km / 8 级 + 球面草地，可交互） |
| `Assets/Scenes/Demo5Entry.unity` | Demo5 选择页（新建世界 / 加载存档） |
| `Assets/Scenes/Demo5SaveLoad.unity` | Demo5 存档页（地图数据层 + 玩家视角的导出/导入） |
| `Assets/Scripts/Core/Save/SaveCore.cs` | JSON 存档：导出、枚举、读取、ApplyMap/ApplyPlayer |
| `Assets/Scripts/Common/PlanetCameraConstants.cs` | 相机交互常量（模式分界 60°、贴地角 20° 等，禁止魔法值） |
| `Assets/Scripts/Manager/Camera/PlanetCameraManager.cs` | 星球相机状态、闭式姿态、世界拖拽/绕轴旋转/地心翻滚 |
| `Assets/Scripts/Controller/Camera/PlanetCameraInputController.cs` | 滚轮缩放、右键/中键拖拽分发、Esc 回主菜单 |
| `Assets/Scripts/Core/Grid/PlanetGridCore.cs` | 生成球体与极区扇形 / 纬向方格网格（MeshTopology.Lines） |
| `Assets/Scripts/UI/Grid/PlanetGridPage.cs` | Demo3 左上角标题、操作提示与网格参数 |
| `Assets/Editor/SetupPlanetGridDemo.cs` | 批处理搭建 Demo3 场景、材质与 Build Settings |
| `Assets/Shaders/PlanetGridLine.shader` | 网格线发光材质（按相机距离淡出） |
| `Assets/Scripts/UI/Menu/DemoMenuPage.cs` | 主菜单 + Demo 用例网格（IMGUI） |
| `Assets/Editor/SetupDemoMenu.cs` | 编辑器侧菜单/场景辅助 |
| `Assets/Editor/PlanetPreviewCapture.cs` | 从 `resource/探索` 同步 FBX → 导入（旧「星球预览」场景已删除，保留作图工具） |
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
