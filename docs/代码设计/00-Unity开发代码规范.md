# Unity / 团结 开发代码规范（分层 · 命名 · 注释 · 线程 · 资源 · Git）

> 状态：**草案 v0.2（待审核定稿）**　最后更新：2026-11-22  
> 路径：`docs/代码设计/00-Unity开发代码规范.md`（从 `可行性方案/设计规范/` 迁入；原路径仅保留跳转）  
> 适用工程：`code/demo/stellar-era-works-demo`（Demo3/4/5、GrassLab 都按本规范）  
> **本文是唯一的代码规范**：分层、命名、注释、线程、工程与资源、Git 全部写在一起，人和 AI 都只看这一份。  
> 参照思想：Android 分层（ui / entity / dao / tools / core / viewmodel / manager / controller / service），映射到 Unity 的「场景 + 文件夹 + 组件」。

---

## 0. 设计目标

1. **解耦**：UI 只负责显示与转发；业务逻辑、数据读写、线程调度各自独立，互不知道对方的实现细节。
2. **可审核**：给定一个功能，代码只可能出现在固定的几个目录；评审时按层看，不用在整个工程里跳。
3. **可替换**：以后把 IMGUI 换成 UGUI、把本地 JSON 换成远端存档，只动一层。
4. **不卡 UI**：主线程只做「渲染 + 应用结果」，重活（地形计算、文件 IO）一律走后台线程池。

---

## 1. 分层与目录

`Assets/Scripts/` 下**先按层分目录，层内再按业务域分子目录**（`Planet` / `Camera` / `Grass` / `Save` / `Grid` / `Menu`）。

```text
Assets/
├── Scenes/                        # 场景 = 可启动的「Activity」
├── Scripts/
│   ├── Common/                    # 全局枚举与常量（无逻辑、无 Unity 依赖，所有层可引用）
│   │   ├── PlanetDragMode.cs
│   │   └── PlanetCameraConstants.cs
│   ├── Config/                    # 可调参数（ScriptableObject 资产 + 数据类）
│   │   └── Camera/PlanetCameraConfig.cs
│   ├── Entity/                    # 纯数据实体，无逻辑、无 Unity 依赖
│   │   └── Save/SaveData.cs
│   ├── Dao/                       # 持久化访问（接口 + 实现）
│   │   └── Save/ISaveDao.cs、FileSaveDao.cs
│   ├── Service/                   # 平台/外部能力（文件、线程、日志、输入）
│   │   └── Concurrency/ThreadService.cs
│   ├── Core/                      # 实例业务逻辑（≈ SpringBoot 的 Service）
│   │   ├── Planet/TerrainCore.cs
│   │   └── Save/SaveCore.cs
│   ├── ViewModel/                 # 页面业务逻辑（一个页面一个 VM）
│   │   └── Save/SaveViewModel.cs
│   ├── Manager/                   # 需要创建/管理实体生命周期
│   │   ├── Planet/PlanetManager.cs
│   │   ├── Camera/PlanetCameraManager.cs
│   │   └── Grass/GrassManager.cs
│   ├── Controller/                # 单例控制（不创建实例，只做流程/状态门面）
│   │   ├── App/SceneFlowController.cs
│   │   └── Save/SaveSessionController.cs
│   ├── UI/                        # 页面与视图（Page / Panel / View）
│   │   ├── Menu/DemoMenuPage.cs
│   │   └── Save/Demo5EntryPage.cs、Demo5SavePage.cs、SaveProgressView.cs
│   └── Tools/                     # 与业务无关的通用工具
│       └── Math/GeoMath.cs
└── Editor/                        # 仅编辑器（Setup / Capture / Build），不进包体
```

### 1.1 各层职责（对应你的 Android 划分）

| 层 | Android 对应 | 职责 | 典型内容 |
|----|--------------|------|----------|
| `UI/` | `ui/` 下的 activity / fragment / view | **只做界面与输入转发**：画控件、读用户操作、把结果交给 VM；不写业务判断、不读文件、不开线程 | `Demo5SavePage`（场景级，≈Activity）、`SaveImportPanel`（页签，≈Fragment）、`SaveProgressView`（自绘进度层，≈自定义 View） |
| `ViewModel/` | `viewmodel/` | **页面业务逻辑**：本位面「当前该显示什么」、按钮点下去的完整流程编排、暴露状态给 UI | `SaveViewModel`：刷新列表 / 导入 / 导出 / 进度百分比 |
| `Core/` | `core/`（≈SpringBoot `service`） | **可实例化的业务逻辑**，尽量纯 C#（只允许 `Mathf/Vector3` 等结构体），不引用 UI/Manager | `TerrainCore`（高程/顶点/颜色计算）、`SaveCore`（DTO ↔ 文本的转换与校验） |
| `Manager/` | `manager/` | **管理实体实例**：创建、持有、更新、销毁；一份实例只能有一个 Manager | `PlanetManager`（持有 `ProceduralPlanet`）、`PlanetCameraManager`（持有 Rig） |
| `Controller/` | `controller/` | **单例流程门面**：不创建实体，只控制「当前在哪、该做什么」 | `SceneFlowController`（切场景）、`SaveSessionController`（跨页面传参，现 `Demo5Session`） |
| `Service/` | `service/` | **涉及外部系统/平台能力**，可被各层注入 | `ThreadService`（线程池）、`FileService`（目录/编码）、`LogService` |
| `Dao/` | `dao/` | **持久化接口 + 实现**：只做「读进来 / 写出去」，不含业务判断 | `ISaveDao`、`FileSaveDao`（`persistentDataPath/saves/*.json`） |
| `Entity/` | `entity/` | **纯数据**：公共字段、`[Serializable]`、默认值；无方法（最多 `Clone`/`Validate`） | `SaveData`、`MapData`、`PlayerData` |
| `Config/` | 资源里的配置 | **可调参数**：`ScriptableObject` 资产 + 对应的参数类 | `PlanetCameraConfig`、草密度参数 |
| `Common/` | 全局常量 / 枚举 | **枚举与常量**：跨层共享的语义名与固定阈值；禁止魔法值，必须从这里取 | `PlanetDragMode`（Globe / SurfaceAxis）、`PlanetCameraConstants`（最大缩放地面角 5°） |
| `Tools/` | `tools/` | 通用、无状态、与业务无关 | 经纬度换算、路径拼接、时间格式化 |

### 1.2 依赖方向（单向，禁止反向）

```text
UI ──▶ ViewModel ──▶ Core ──▶ Entity
 │         │  │        │
 │         │  └──▶ Dao ─┴──▶ Entity
 │         └─────▶ Service（线程 / 文件 / 日志）
 └───────────────▶ Controller（只做页面跳转/会话参数）
Manager ◀── 由 ViewModel / Core 调用（Manager 内部可持有 Entity 与 Unity 对象）

Common（枚举 + 常量）──▶ 以上所有层都可以只读引用，禁止反向依赖任何层
```

硬性规则：

1. `UI` 不得 `using`/引用 `Dao`、`Service`、`Core` 的内部实现；需要数据只能问 `ViewModel`。
2. `Core` 不得引用 `UI` / `Manager` / `UnityEngine.GameObject`；只能吃 `Entity` 与基础结构体。
3. `Dao` 只处理「文件 ↔ Entity」，不得为了 UI 方便返回 `SaveFileInfo` 之外的展示字段（展示字段在 VM 里组装）。
4. 跨层只能通过**接口或公开方法**，禁止 `FindObjectOfType` 到处抓对象（场景入口一次性注入，见第 6 节）。
5. 同一功能不允许出现两份实现（例如导出逻辑只准在 `SaveCore`/`SaveViewModel` 里，UI 不得再写一遍）。
6. `Common` 只能放 `enum`、`const`、纯静态常量表；不得持有运行时状态、不得引用 `UnityEngine` 场景对象，也不得被别的层反向依赖。

### 1.3 Common 层：枚举与常量（禁止魔法值）

**硬性要求**：新功能先建 `Scripts/Common/`，把所有跨方法/跨类共享的枚举值与固定阈值放进去，业务代码只引用名字。

| 规则 | 说明 |
|------|------|
| 枚举代替布尔/数字 | 有多种语义的状态一律用 `enum`，禁止 `if (mode == 1)`、`bool isGlobe` 这种靠约定记忆的写法 |
| 阈值进常量 | 角度、比例、灵敏度、时间等固定值写进 `XxxConstants`，逻辑里不出现裸数字 |
| 一个文件一个类型 | 枚举与常量分文件（`PlanetDragMode.cs` / `PlanetCameraConstants.cs`），文件名 = 类型名 |
| 注释写清来由 | 每个常量注释写明「含义 + 单位 + 取值依据/调整记录」，被用户改过要记日期 |
| 运行时可调参数不进 Common | 需要策划/用户在 Inspector 调的（FOV、灵敏度）仍放 `Config/`；Common 只放**不该随手改**的语义阈值 |

已落地示例（星球相机）：

- `PlanetDragMode`：`Globe`（星球全局 / Google Earth 世界拖拽）、`SurfaceAxis`（地表绕轴旋转）。
- `PlanetCameraConstants.ModeSwitchPitchDeg = 60`：缩放导出的基准倾角大于 60° 走世界拖拽，≤ 60° 切绕轴旋转（2026-11-21 由 45° 调为 60°）。
- `PlanetCameraConstants.MaxZoomGroundPitchDeg = 5`：最大缩放（贴地）时视线相对地面的默认角度（滚轮 90°→5° 终点）。
- 其余：`ModeBlendHalfWidthDeg`、`MinPitchDeg`、`MaxPitchDeg`、`LatitudeLimitDeg`、`MouseAxisToPixels`、`MiddleDragScale`。

### 1.4 场景与页面的对应

| 场景（≈Activity） | 入口组件（UI 层） | 页面业务逻辑 |
|-------------------|-------------------|--------------|
| `MainMenu` | `DemoMenuPage` | `MenuViewModel` |
| `Demo5Entry`（选择页） | `Demo5EntryPage` | `SaveViewModel`（选择/加载分支） |
| `Demo5SaveLoad`（星球页） | `Demo5SavePage` | `SaveViewModel`（导入/导出） + `PlanetViewModel` |
| `Demo4PlanetTerrain` / `GrassLab` | 对应 HUD → `*Page` | 各自 VM |

规则：**一个场景只挂一个 Page**（作为 Activity 入口），Page 里再拆 Panel/View；新 Demo = 新场景 + 菜单一张卡片，禁止在一个场景里 if-else 堆所有试验。

---

## 2. 命名规范

### 2.1 C# 类型与成员

| 类型 | 规则 | 示例 |
|------|------|------|
| 场景级 UI | `XxxPage`（≈Activity） | `Demo5SavePage` |
| 面板/页签 UI | `XxxPanel`（≈Fragment） | `SaveImportPanel` |
| 自绘控件 | `XxxView`（≈自定义 View） | `SaveProgressView` |
| 页面业务逻辑 | `XxxViewModel` | `SaveViewModel` |
| 业务逻辑 | `XxxCore` | `TerrainCore` |
| 实体管理者 | `XxxManager` | `PlanetManager` |
| 单例控制 | `XxxController` | `SceneFlowController` |
| 平台服务 | `XxxService` | `ThreadService` |
| 持久化接口/实现 | `IXxxDao` / `FileXxxDao` | `ISaveDao` / `FileSaveDao` |
| 数据实体 | `XxxData` / `XxxInfo` / `XxxState` | `SaveData`、`SaveFileInfo` |
| 配置资产 | `XxxConfig` | `PlanetCameraConfig` |
| 编辑器工具 | `Setup* / Capture* / Build*` | `SetupDemo5SaveScene` |
| 接口 | `I` 前缀 | `ISaveDao` |
| 枚举 | 名词，单数 | `EntryMode`、`SaveTab` |

成员：

- 私有字段 `_camelCase`；公开字段 `camelCase`（`Entity` 的序列化字段按存档格式定名，**发布后不改名**）；
- 常量 `PascalCase`；局部变量 `camelCase`；
- 布尔用 `is/has/can/should` 开头（`isBuilding`、`hasPending`）；
- 事件/回调 `OnXxx`；异步方法 `XxxAsync`；协程 `XxxRoutine`；
- 一个文件一个公开类型，文件名 = 类名（Unity 对 `MonoBehaviour` 是硬性要求）。
- 命名空间：当前工程尚未使用；**定稿后统一**为 `StellarEra.Demo.<Layer>.<Domain>`（如 `StellarEra.Demo.ViewModel.Save`），避免只改一半造成同名冲突。——*待你拍板是否本轮引入（见第 8 节）*

### 2.2 Unity 资源

| 资源 | 规则 | 示例 |
|------|------|------|
| 场景 | PascalCase，页面名 | `Demo5SaveLoad.unity` |
| 材质/Shader | 功能名 + 用途 | `VertexColorLit.shader` |
| 预制体 | `XxxPrefab` | `SaveRowPrefab`（如以后上 UGUI） |
| ScriptableObject 资产 | `Settings/XxxConfig.asset` | `Settings/PlanetCameraConfig.asset` |
| 移动/重命名脚本 | **必须连同 `.meta` 一起移动**；场景按 GUID 引用，路径变了不会丢引用，`meta` 丢了就会大面积 Missing | — |

---

## 3. 注释规范（硬性三条）

> 语言：中文（与工程文档一致）。使用 XML 文档注释 `///`，IDE 悬停可见。
> 覆盖范围：**所有类、所有成员变量（含私有）、所有方法（含私有）**。

### 3.1 类级注释（必须包含）

1. 这个类**是什么**、**属于哪一层**；
2. **职责边界**（做什么 / 不做什么）；
3. **依赖谁、被谁调用**；
4. 有线程、生命周期、序列化约束时必须写明。

### 3.2 成员变量注释

每个字段（包括 `SerializeField`、常量、静态字段）上方一行 `/// <summary>`，说明**含义 + 单位/取值范围 + 由谁写入**。

### 3.3 方法注释

- 用途（一句话，动词开头）；
- 每个参数 `<param name="x">含义、单位、是否可为空</param>`；
- 返回值 `<returns>`，`void` 也要说明会产生的副作用（改状态/写文件/发事件）；
- 协程/异步方法注明「在哪个线程、何时完成、如何取消」。

### 3.4 模板

```csharp
/// <summary>
/// 存档页的页面业务逻辑（ViewModel 层）。
/// 职责：维护存档列表状态、编排「导出 / 导入」流程、向 UI 暴露进度与提示。
/// 不做：不直接读写文件（交给 ISaveDao）、不直接操作星球与相机（交给 Manager）。
/// 依赖：ISaveDao、SaveCore、PlanetManager、PlanetCameraManager。
/// 线程：所有公开方法必须在主线程调用；内部把文件 IO 投递到 ThreadService。
/// </summary>
public class SaveViewModel
{
    /// <summary>存档持久化接口，只负责文件读取与写入。</summary>
    readonly ISaveDao _dao;

    /// <summary>当前页签：Import=导入存档，Export=导出存档。</summary>
    SaveTab _tab = SaveTab.Export;

    /// <summary>最近一次导出的百分比（0~100），由主线程写入，UI 只读。</summary>
    float _exportPercent;

    /// <summary>
    /// 导出当前星球数据层与玩家视角。
    /// </summary>
    /// <param name="onProgress">进度回调，参数为 0~100 的百分比；在主线程调用。</param>
    /// <param name="onDone">完成回调；参数为写出的完整文件路径，失败时为 null。</param>
    /// <returns>void；会异步写文件，完成后通过 onDone 通知。</returns>
    public void Export(SaveData data, Action<float> onProgress, Action<string> onDone) { … }

    /// <summary>
    /// 读取并校验一条存档。
    /// </summary>
    /// <param name="path">存档文件的绝对路径，不能为空。</param>
    /// <param name="error">失败原因；成功时为空字符串。</param>
    /// <returns>成功返回 SaveData；失败返回 null。</returns>
    public SaveData Load(string path, out string error) { … }
}
```

### 3.5 可以不写的例外

- 明显的局部变量、单行 `for` 循环体；
- 覆写的 Unity 生命周期方法（`Awake/Start/Update/OnGUI`）可以只写类级注释，方法内不逐行注释；
- 自解释的 `get => _x;` 属性一行即可。

---

## 4. 线程规范（主线程 / IO 线程解耦）

### 4.1 先明确 Unity 的线程事实

| 事实 | 结论 |
|------|------|
| `Awake/Start/Update/OnGUI/协程` 都在**主线程**（= UI 线程） | 主线程只做「渲染 + 应用结果」 |
| `Mesh`、`Texture2D`、`GameObject`、`Transform`、`Material`、IMGUI **只能在主线程访问** | 后台线程禁止触碰任何 Unity 对象 |
| C# **有协程**（`IEnumerator` + `StartCoroutine`），但它在主线程按帧推进 | 协程 ≠ 线程；适合「分帧等待/轮询进度」，不适合 CPU 重活（会卡帧） |
| .NET 的 `Task/async await` 在 Unity 里也能用 | 不直接用：默认线程池生命周期不受控，异常会被吞；统一走 `ThreadService` |
| 纯托管计算（`float[]`、`List<T>`、字符串）与文件 IO 可以放后台 | 这是唯一允许离开主线程的工作 |

### 4.2 线程分层

```text
UI / ViewModel（主线程）  ──提交任务──▶  ThreadService（Service 层，线程池）
        ▲                                        │ 固定 N 个工作线程
        │◀──── 主线程回调 Post(onDone) ───────────┘
        │
        └── 也只读「数据快照」：进度用 Volatile.Write/Read，不读 Unity 对象
```

### 4.3 `ThreadService` 规范（唯一线程池）

- **单例**，放在 `Scripts/Service/Concurrency/ThreadService.cs`，由 `GameBootstrap` 初始化；
- **固定工作线程数**：默认 `Mathf.Clamp(Environment.ProcessorCount / 2, 2, 4)`；可在 `Config` 调整；
- 对外只暴露 4 个方法：
  - `void Run(Action work, Action onDone = null, Action<Exception> onError = null)`：后台执行，完成后回主线程回调；
  - `void Post(Action action)`：把回调排到主线程（等价于 `SynchronizationContext.Post`）；
  - `JobHandle Schedule(Action work, Action onDone = null)`：返回句柄，可 `Cancel()`（场景切换时用）；
  - `void Shutdown()`：停止接收任务，等待在跑任务结束（退出/切场景时调用）。
- 内部要求：
  - 队列用 `ConcurrentQueue` + 工作线程循环取任务；**线程只创建一次**，不随任务创建/销毁；
  - 任务异常必须 `try/catch` 并交给 `onError` + `LogService`，不得让工作线程退出；
  - 回主线程统一通过 `Post`（主线程在 `Update` 里 `Dequeue`），不依赖 `async/await` 的同步上下文；
  - 所有任务带 `CancellationToken`，场景销毁时取消未开始的任务，避免回调到已销毁对象。

### 4.4 禁止事项（评审直接打回）

1. `new Thread(...)` 散落在业务代码里（现 `ProceduralPlanet` 的 `new Thread(GenerateThread)` 属待整改）；
2. 直接用 `ThreadPool.QueueUserWorkItem` / `Task.Run` 去改 Unity 对象；
3. 在后台线程 `Debug.Log` 之外的 Unity API（含 `Instantiate`、`Mesh.SetVertices`、`GetComponent`）；
4. UI 里直接 `File.ReadAllText` / `File.WriteAllText`（现 `SaveService` 写文件在按钮点击的主线程里，属待整改）；
5. 用 `while(true)` 在工作线程里轮询主线程状态；
6. 线程里的回调不判空、不判 `destroyed`，直接访问 MonoBehaviour。

### 4.5 推荐的既有模式（保持）

星球生成已经是正确范式，规范把它固定下来：

1. 主线程：`RebuildAsync()` 启动协程，重置进度；
2. 后台线程（改走 `ThreadService.Run`）：只算 `float[]` 高程 / 顶点 / 顶点色等**纯数据**；
3. 后台写进度：`Volatile.Write(ref _progress, 60)`；主线程 `Volatile.Read` 轮询显示；
4. 回主线程：`Mesh.SetVertices/SetColors`、材质、`IsBuilt = true`；
5. 失败：记录日志、`SetStage("", 0)`、UI 显示可重试。

存档同理：`JsonUtility` 与 Unity API 留在主线程（数据量小，耗时可忽略），**文件读写**放 `ThreadService`，进度用「阶段 + 百分比」回主线程。

---

## 5. 编码与工程约定

1. 一个方法不超过约 60 行；一个文件不超过约 800 行，超了就拆 Core/View。
2. **禁止魔法值**：所有固定阈值先进 `Common/XxxConstants`（语义枚举进 `Common/*.cs`），运行时可调参数进 `Config`；逻辑中间不出现裸数字/裸字符串。
3. 公开字段只给 `Entity`；其余用 `[SerializeField] private` + 属性；
4. 事件用 `event Action<T>`，订阅方必须在 `OnDisable/OnDestroy` 里退订（防止场景卸载后回调）；
5. 场景引用一律在入口组件（Page）`Awake` 里一次性解析并注入下层，禁止下层 `FindObjectOfType`；
6. `Debug.Log` 统一走 `LogService`（带模块前缀），后台线程异常必须打日志；
7. 每个 Demo 的入口与 Build Settings 由 `Assets/Editor/Setup*` 生成，不手改场景——保证可复现。

---

## 6. 现有代码整改映射（建议分阶段）

> 说明：移动脚本必须连同 `.meta` 一起移动；场景按 GUID 引用，路径变化不丢引用。
> 阶段划分是为了避免一次性大改把现有 Demo 打坏。

### 阶段 1：Demo5 存档功能（优先，改动集中）

| 现有文件 | 目标 | 动作 |
|----------|------|------|
| `Scripts/Save/SaveData.cs` | `Scripts/Entity/Save/SaveData.cs` | 移动；补类/字段注释 |
| `Scripts/Save/SaveService.cs` | 拆为 `Scripts/Dao/Save/ISaveDao.cs` + `FileSaveDao.cs` + `Scripts/Core/Save/SaveCore.cs` | 读写→Dao，Capture/Apply/校验→Core；文件 IO 走 `ThreadService` |
| `Scripts/Save/Demo5Session.cs` | `Scripts/Controller/Save/SaveSessionController.cs` | 移动改名（单例：进入方式 + Pending） |
| `Scripts/UI/Demo5EntryHud.cs` | `Scripts/UI/Save/Demo5EntryPage.cs` | 改名；列表/选择流程移入 `SaveViewModel` |
| `Scripts/UI/Demo5SaveHud.cs` | `Scripts/UI/Save/Demo5SavePage.cs` + `SaveImportPanel.cs` + `SaveExportPanel.cs` + `SaveProgressView.cs` | 拆分；纯展示 |
| （新增） | `Scripts/ViewModel/Save/SaveViewModel.cs` | 列表刷新、导入/导出编排、进度状态 |
| （新增） | `Scripts/Manager/Planet/PlanetManager.cs`、`Manager/Camera/PlanetCameraManager.cs` | 持有 planet/rig，提供 `ApplyMap/ApplyPose/Rebuild` 门面 |
| （新增） | `Scripts/Service/Concurrency/ThreadService.cs` | 统一线程池 |

### 阶段 2：星球 / 相机 / 草地

| 现有文件 | 目标 |
|----------|------|
| `Scripts/Planet/ProceduralPlanet.cs` | `Manager/Planet/PlanetManager.cs`（生命周期）+ `Core/Planet/TerrainCore.cs`（`GenerateData` 计算）+ `Core/Planet/MeshBuilderCore.cs`（纯数据→顶点数组） |
| `Scripts/Planet/CelestialBody.cs` | `Entity/Planet/CelestialState.cs` + `Core/Planet/CelestialCore.cs`（按实际耦合再定） |
| `Scripts/Planet/PlanetAtmosphere.cs` | `Manager/Planet/AtmosphereManager.cs` |
| `Scripts/Camera/PlanetCameraRig.cs` | `Manager/Camera/PlanetCameraManager.cs` |
| `Scripts/Camera/PlanetCameraInput.cs` | `Controller/Camera/PlanetCameraInputController.cs` |
| `Scripts/Camera/PlanetCameraConfig.cs` | `Config/Camera/PlanetCameraConfig.cs` |
| `Scripts/Camera/PlanetZoomProfile.cs` | `Core/Camera/ZoomProfileCore.cs` |
| `Scripts/Grass/GrassField.cs` | `Manager/Grass/GrassManager.cs` + `Core/Grass/GrassBuildCore.cs` |
| `Scripts/Grass/GrassBenchmark.cs` | `Editor/Benchmark/GrassBenchmarkTool.cs` |
| `Scripts/PlanetGrid/*` | `Core/Grid/PlanetGridCore.cs` + `UI/Grid/PlanetGridPage.cs` |
| `Scripts/UI/DemoMenuHud.cs` | `UI/Menu/DemoMenuPage.cs` + `ViewModel/Menu/MenuViewModel.cs` |

### 阶段 3：工程级约束（可选）

- 为 `Core/`、`Entity/` 建 `.asmdef`（不允许引用 `UnityEngine.UI`、`Editor`），从编译期挡住反向依赖；
- 为 `Tools/` 建独立 `.asmdef`；
- 引入命名空间（`StellarEra.Demo.<Layer>.<Domain>`）。

---

## 7. 评审 Checklist（每个 MR / 每次改动）

- [ ] 文件放在正确的层与域目录，类名后缀符合第 2 节
- [ ] 依赖方向单向（第 1.2 节），UI 里没有 `File.` / `new Thread` / `ThreadPool`
- [ ] 固定阈值/语义状态没有魔法值：枚举在 `Common/`，常量在 `Common/*Constants`（第 1.3 节）
- [ ] 类注释、**全部**成员变量注释、**全部**方法（含私有）的用途 + 参数 + 返回值齐全
- [ ] 重活走 `ThreadService`，后台线程没碰 Unity 对象，进度用 Volatile/回调回主线程
- [ ] 没有重复实现（同一业务只有一处）
- [ ] 新增场景已在 `EditorBuildSettings` 注册，场景生成仍由 `Setup*` 脚本完成
- [ ] `.meta` 与脚本一起提交；`Library/` `Temp/` 未进版本库
- [ ] 改动后 CLI 打包并运行 exe 验证（`code/demo/script/unity/build.ps1`）

---

## 8. 需要你拍板的点

| # | 议题 | 我的建议 | 备选 |
|---|------|----------|------|
| 1 | 目录是先分层还是先分域 | **先分层、层内分域**（符合你给的 Android 结构） | 先分域、域内分层（改动小，但与你的规范不一致） |
| 2 | 业务逻辑类的后缀 | `*Core`（`TerrainCore`、`SaveCore`），把 `*Service` 留给平台能力 | 核心逻辑也叫 `*Service`，平台能力叫 `*Api` |
| 3 | 是否本轮就引入命名空间 | 阶段 3 再引入（先完成目录与拆类） | 现在就统一加 `namespace` |
| 4 | `JsonUtility` 放哪个线程 | 留在主线程（数据 1~2KB，耗时可忽略），只把文件读写放后台 | 全部放后台（需确认 `JsonUtility` 跨线程安全） |
| 5 | 规范落地顺序 | 阶段 1 只改 Demo5（本轮需求相关），其余等评审通过后按阶段推进 | 一次性全量重构 |

---

## 9. 工程、资源与 Git（原《Unity代码分层规范》合并）

### 9.1 Runtime 与 Editor

| | 放哪 | 类比 |
|--|------|------|
| 玩家/运行时会跑的 | `Assets/Scripts/**` | `main` |
| 只在编辑器点菜单、批处理、搭场景、离线录屏 | `Assets/Editor/**` | `test` / 内部工具，不进包体 |

查 bug 先分清是 **Play 模式逻辑** 还是 **Editor 工具** 弄脏了场景。

### 9.2 仓库里 code 与资源的边界

```text
resource/探索/*.fbx|.blend     ← 权威大文件（本机）
        │ Sync / 拷贝
        ▼
Assets/Models/*.fbx            ← 引擎导入用（gitignore 本体）
Assets/Models/*.fbx.meta       ← GUID（必须提交）
        │ 场景引用
        ▼
Assets/Scenes/*.unity
```

| 问题 | 去哪查 |
|------|--------|
| 模型形状不对 | Blender / `resource` + 生成脚本 |
| Unity 里 Missing 引用 | `.meta` GUID、是否空开工程重生了 meta |
| 相机手感不对 | `Scripts/Camera` + `Settings` |
| 菜单进不去场景 | `EditorBuildSettings` + `DemoMenuHud` |
| 截图和 Blender 不一致 | `Assets/Editor` 下的预览/截图工具 |

### 9.3 Git 提交边界（Unity 特有）

| 提交 | 不提交 |
|------|--------|
| `.cs` `.shader` `.unity` `.asset` **所有 `.meta`** | `Library/` `Temp/` `Logs/` `obj/` `UserSettings/` |
| `ProjectSettings/` `Packages/manifest.json` | `Assets/Models/*.fbx` 本体（大文件走本地资源目录） |
| 文档与 Demo README | 打包产物 `Build/` |

**丢 `.meta` = Android 丢了资源 id 映射**，场景会大面积粉红 Missing；移动/改名脚本必须连同 `.meta` 一起移动。

### 9.4 Commit 文风

```text
feat: …
docs: …
fix: …
todo: …
```

中文短句说明「为什么」，与现有 `feat: 新增戴森球式星球相机 Demo` 一致。

### 9.5 查 bug 路径（实用）

1. **能复现的场景？** → 打开对应 `Scenes/*.unity` Play。
2. **是输入还是位姿？** → `*Input` vs `*Rig`；相机问题先看 `docs/代码设计/10-星球视角交互设计.md`。
3. **是资源还是逻辑？** → 换占位球还坏 = 逻辑；只有真 FBX 坏 = 资源/导入。
4. **只有 Editor 菜单坏？** → 看 `Assets/Editor`，别改 Runtime。
5. **Console 报缺场景** → Build Settings 是否包含该 scene。

---

## 10. 附：Android → Unity 速查

| Android | 本规范 |
|---------|--------|
| `Activity` | `Scenes/*.unity` + `*Page`（挂在该场景相机/空物体上） |
| `Fragment` | `*Panel`（页签、左右栏、弹层） |
| 自定义 `View` | `*View`（自绘控件，如进度层、列表行） |
| `ViewModel` | `*ViewModel`（页面状态 + 流程编排） |
| `Service`（业务） | `*Core`（纯逻辑、可单测） |
| 管理实体 | `*Manager`（星球、相机、草地） |
| 单例 Controller | `*Controller`（SceneFlow、Session） |
| Repository / Room DAO | `Dao/`（`ISaveDao` + `FileSaveDao`） |
| `Handler.post` / 协程 | 主线程协程（分帧）+ `ThreadService.Post`（线程→主线程） |
| 线程池 | `ThreadService`（唯一入口，固定线程数） |
| `application.yml` | `ScriptableObject`（`Config/`） |
