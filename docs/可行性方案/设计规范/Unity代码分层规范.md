# Unity / 团结 Demo 代码分层规范

> **注意**：本文第 2 节「按域分包、不要按技术层拆」的建议已由 [Unity开发代码规范.md](./Unity开发代码规范.md)（按 Android 分层：ui / entity / dao / core / viewmodel / manager / controller / service）取代。
> 本文其余内容（资源与 `.meta`、Git 提交边界、查 bug 路径）仍然有效。

> 读者假设：熟悉 SpringBoot 或 Android，较少写 Unity。  
> 目标：**好找文件、好改、好查 bug**；先服务 `code/demo/stellar-era-works-demo`，以后正式游戏可同构放大。

---

## 1. 和你熟悉的栈怎么对应

| 你熟悉的 | Unity Demo 里 roughly 是 |
|----------|---------------------------|
| Android `app` module / Spring `boot jar` | 一个 **Unity Project**（`stellar-era-works-demo/`） |
| `Activity` / `Controller` | **Scene**（`Assets/Scenes/*.unity`）+ 场景里挂的入口组件 |
| `Fragment` / 页面 | 同一场景内的功能块，或加裁场景 |
| `ViewModel` / `Service` | `Assets/Scripts/` 下按域分包的 `MonoBehaviour` / 纯 C# 类 |
| `res/` 布局与图 | `Scenes` + `Settings`（ScriptableObject）+ 少量 UI 脚本 |
| `gradle` / `pom` 依赖 | `Packages/manifest.json` |
| `build/` 输出 | `Library/`（**永远不提交**） |
| 仪器测试 APK | Standalone 构建（以后）；现在用 Editor Play + 录屏 gif |

Unity **没有**强制的 Spring「一层一个 jar」；约定靠 **文件夹 + 命名 + 单场景职责**。

---

## 2. Demo 工程推荐结构

```text
stellar-era-works-demo/
├── Assets/
│   ├── Scenes/                 # 场景 = 可启动的「页面」
│   ├── Scripts/
│   │   ├── Camera/             # 域：相机
│   │   ├── UI/                 # 域：菜单 / HUD
│   │   ├── Planet/             # 域：星球运行时逻辑（以后）
│   │   └── …                   # 按玩法域加，不要按「技术层」乱拆
│   ├── Editor/                 # 仅编辑器：批处理、搭场景、离线录屏（不进包体）
│   ├── Settings/               # ScriptableObject 配置（像 application.yml 片段）
│   ├── Shaders/
│   ├── Models/                 # FBX 本体 ignore；.meta 提交
│   └── Materials/              # 需要时再加
├── Packages/
├── ProjectSettings/            # 要提交
└── README.md
```

### 2.1 按「域」分包，不要按 MVC 硬拆

| 推荐 | 不推荐 |
|------|--------|
| `Scripts/Camera/PlanetCameraRig.cs` | `Scripts/Controllers/` + `Scripts/Views/` 空壳分层 |
| `Scripts/UI/DemoMenuHud.cs` | 所有脚本扔 `Scripts/` 根目录 |
| 一个功能一个文件夹 | 过早上 DI 框架 / 巨石 `GameManager` |

域文件夹 ≈ Android 的 `feature/xxx` 或 Spring 的 `package ...camera`。

### 2.2 Scene 职责（像 Activity 单一入口）

| 场景 | 职责 | 不要塞什么 |
|------|------|------------|
| `MainMenu` | 进 Demo 列表 | 星球逻辑 |
| `PlanetPreview` | 静态对齐 Blender 截图 | 运行时轨道相机 |
| `PlanetOrbitCamera` | 戴森球式缩放倾斜 Demo | 截图管线改写 Preview |

**新 Demo = 新场景 + 菜单一张卡片**，避免在一个场景里 if-else 堆所有试验。

### 2.3 Runtime vs Editor

| | 放哪 | 类比 |
|--|------|------|
| 玩家/运行时会跑的 | `Assets/Scripts/**` | `main` |
| 只在编辑器点菜单、批处理录视频 | `Assets/Editor/**` | `test` / 内部工具，不进 Release 逻辑 |

查 bug：先分清是 **Play 模式逻辑** 还是 **Editor 工具** 弄脏了场景。

### 2.4 配置

- 可调参数 → `ScriptableObject`（如 `Settings/PlanetCameraConfig.asset`）  
- 像把魔法数从代码挪到 `application.yml`；改手感不用改 C# 再编译大逻辑。

---

## 3. 仓库里 code 与资源的边界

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
| 截图和 Blender 不一致 | `Editor/PlanetPreviewCapture` |

---

## 4. 命名与提交

### 4.1 命名

| 类型 | 约定 | 例 |
|------|------|----|
| 场景 | PascalCase，功能名 | `PlanetOrbitCamera` |
| 运行时脚本 | 域前缀 + 角色 | `PlanetCameraRig` |
| Editor 工具 | 动词开头或 Setup/Record | `SetupPlanetOrbitCamera` |
| SO 配置 | 功能 + Config | `PlanetCameraConfig` |

### 4.2 Git（Unity 特有）

| 提交 | 不提交 |
|------|--------|
| `.cs` `.shader` `.unity` `.asset` **所有 `.meta`** | `Library/` `Temp/` `Logs/` |
| `ProjectSettings/` `Packages/manifest.json` | `Assets/Models/*.fbx` |
| Demo README | `UserSettings/` |

**丢 `.meta` = Android 丢了资源 id 映射**，场景会大面积粉红 Missing。

### 4.3 Commit 文风（跟现有仓库）

```text
feat: …
docs: …
fix: …
todo: …
```

中文短句说明「为什么」，与现有 `feat: 新增戴森球式星球相机 Demo` 一致。

---

## 5. 查 bug 路径（实用）

1. **能复现的场景？** → 打开对应 `Scenes/*.unity` Play。  
2. **是输入还是位姿？** → `*Input` vs `*Rig`；相机问题先看 Rig 公式文档。  
3. **是资源还是逻辑？** → 换占位球还坏 = 逻辑；只有真 FBX 坏 = 资源/导入。  
4. **只有 Editor 菜单坏？** → 看 `Assets/Editor`，别改 Runtime。  
5. **Console 报缺场景** → Build Settings 是否包含该 scene。

以后正式项目可加：

- `Scripts/Core/`（与玩法无关的工具）  
- `Scripts/Gameplay/<Feature>/`  
- 程序集定义 `.asmdef`（像多 module，Demo 阶段不必上）

**现在 Demo 阶段：域文件夹 + 单场景单职责 就够。**

---

## 6. 和「设计规范」其它篇的关系

- 交付 gif / 截图 → [仓库目录与交付规范.md](./仓库目录与交付规范.md) 的 `art/`  
- 大 FBX / blend → 同文档的 `resource/`  
- 相机算法细节 → `可行性方案/unity_星球相机/`

---

*Demo 演进时只增域文件夹与场景，不在根目录堆脚本。*
