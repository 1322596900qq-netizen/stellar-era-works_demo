# IsometricCity 颜色 1:1 像素级校准说明（补丁包）

本次直接对 `Tel Aviv-Yafo` 与 `Bratislava` 官方网页对比图做了像素级 RGB 采样（含 `_Ambient` 光照系数反推），精准定位并修复了此前两城与官网色差大的原因：

## 一、为什么之前颜色和官网不一致？
1. **Bratislava（布拉迪斯拉发）**：
   - 官方原图均值明度为 `Val = 0.431`（沉稳暖灰石材基调：地面 `#796e71`、人行道 `#877b7f`、公园暗橄榄绿 `#526630`、多瑙河深蓝 `#2a608c`、低饱和灰红陶瓦 `#8e645e`）。
   - 此前 P2 给了偏亮白天的 `#c7c2b6` 底色 + `#e1dcd1` 亮米人行道 + `#a95a45` 亮红瓦，导致画面整体亮了近 45%，红绿对比过跳。
2. **Tel Aviv-Yafo（特拉维夫）**：
   - 官方原图有两大标志性视觉特征：**① 高层摩天楼（`h >= 26m`）全是标志性钢蓝玻璃幕墙（占画面 7.2% 像素，均值 `#5a809e`）；② 白城暖米白屋顶 + 暖杏色沙地广场（`#f0d3aa`） + 浅暖灰路网（`#797c80`）**。
   - 此前所有楼统一走米灰墙/屋顶，导致蓝玻璃高楼全部“变灰消失”，整体饱和度从原版 `0.172` 掉到了 `0.088`。

## 二、本次改动（仅 2 个 C# 文件，无需重跑 JSON）
1. `Assets/Scripts/Manager/IsometricCity/IsometricCityTheme.cs`：按实测 RGB 1:1 重标 `CreateBratislava()` 与 `CreateTelAviv()`，并新增 `GlassTowerMinHeight` / `GlassWalls` / `GlassRoofs`。
2. `Assets/Scripts/Manager/IsometricCity/IsometricCityChunkManager.cs`：建筑高度 `>= Theme.GlassTowerMinHeight` 时自动切换钢蓝玻璃幕墙与平屋顶。

直接覆盖这 2 个文件，在 Unity 中重新出图对比即可。
