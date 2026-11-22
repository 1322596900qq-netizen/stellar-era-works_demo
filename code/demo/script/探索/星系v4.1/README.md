# 星系 v4.1 · 真光影晨昏与夕阳天空（探索）

> **已定稿** → 权威快照见 `code/demo/script/定稿/星系v4.1` 与 `art/定稿/星系v4.1`。本目录保留为探索对照。

## 相对 v4.0

1. **夜不是盖子**：地表色保留，用 `shade(N·L)` 压暗（无直射光 ≈ 黑）。
2. **晨昏长影**：运行时强制 Soft 阴影 + `shadowDistance≈1800m` + 2 cascade（≈0.4～0.9 ms）。
3. **地表夕阳**：SkyDome 暖带加宽加浓；低太阳时平行光偏橙。
4. **太阳球**：沿用角径亮球体。

## GPU（1080p 目标 ≤1ms）

| 项 | 增量 |
|----|------|
| 半球 shade | &lt;0.05 ms |
| Soft 阴影（预算档） | 0.4～0.9 ms |
| 夕阳光色/天空 | &lt;0.05 ms |
| **合计** | **≈0.5～1.0 ms** |

降级：Hard 阴影 / 缩短 shadowDistance / 远景关影。

## 文件

| 路径 | 说明 |
|------|------|
| `Shaders/VertexColorLit.shader` | 无夜色盖子 |
| `Shaders/PlanetWater.shader` | 同上 |
| `Shaders/SkyDome.shader` | 夕阳暖带 |
| `PseudoSunLightManager.cs` | 阴影预算 + 低太阳暖光 |
| `V41DuskCaptureSelfTest.cs` | `-V41DuskCapture` 截图 |
| `gen_preview_art.py` | 示意预览（可选） |

## 验收图

`art/探索/星系v4.1/`（由自测或手工拷贝）

## 可行性

`docs/可行性方案/探索/星系/20261122-真光影晨昏与夕阳天空-v4.1.md`
