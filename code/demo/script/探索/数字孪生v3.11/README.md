# 数字孪生 v3.11 · 树分布与替换

- **设计**：`docs/代码设计/20-树分布与替换重构.md`
- **规则核**：`Core/TreeDistributionCore.cs`（高度抖动、生境选种、间距/聚集）
- **网格**：复用 v3.10/v2 → `Assets/Scripts/TreeV310`
- **接线**：`PlanetManager.BuildTreeSpecs` / `BuildResourceMasks` / `BuildTreeObject`
- **验收**：`Assets/Editor/TreeDistributionCapture.cs` → `art/探索/数字孪生v3.11/`
  - 六视图：`unity_view_{front,left,right,back,top,bottom}_*`
  - 近景：`closeup_forest` / `closeup_plain` / `closeup_riparian` / `closeup_desert`
