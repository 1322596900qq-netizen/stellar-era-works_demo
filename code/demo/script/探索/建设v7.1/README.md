# 建筑建设 v7.1（Medieval Pack16）

在建设 v7.0 管线之上落地 **16 栋中世纪石木建筑**：同一平原 4×4 排布，蓝图 → 同步渐进建造 → 铰链开门 → 村民进屋。

参考：`Medieval_Pack16_Unity_Handoff`（Gemini 审核 JS）  
设计文档：`docs/可行性方案/建造/20261125-跨时代独特建筑双层建造体系-可行性与设计方案.md`

## 运行

- **场景**：`Assets/Scenes/Pack16Demo.unity`（`Pack16_Bootstrap`）
- **代码**：`Assets/Scripts/Manager/BuildV71/` + `Assets/Editor/Pack16DemoCapture.cs`
- **产物**：`art/探索/建设v7.1/`（远景 MP4 + 远景关键静帧 + 16 近景）

## 脚本职责

| 脚本 | 职责 |
|---|---|
| `ConstructableBuildingBase.cs` | 蓝图/进度/落位/合批 + SnapPort 预留 |
| `MedievalBuilders.cs` | 空心石墙、半木构、双坡叠瓦、四坡顶、烟囱、侧梯 |
| `MedievalBuilding.cs` | 16 款菜谱（对照 JS `buildAsset`） |
| `Pack16DemoDirector.cs` | 平原环境、4×4 排布、时间线、远景/近景机位 |
| `Pack16Bootstrap.cs` | 空场景引导 |
| `Pack16DemoCapture.cs` | 批处理录制 |

## 录制

见 `art/探索/建设v7.1/README.md`。
