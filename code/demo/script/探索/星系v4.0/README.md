# 星系 v4.0 代码快照（伪太阳平行光 + 地球自转 + 昼夜图）

本目录是 2026-11-22 v4.0 迭代快照。运行时以 `Assets/Scripts` 为准。

## 本版改动

1. **伪太阳平行光**：世界空间固定方向；压低环境光；`executionOrder=250` 覆盖 `_SunDir`。
2. **地表/水面半球明暗**：`VertexColorLit` / `PlanetWater` 用 `_SunDir`；关闭昼夜图后仍见晨昏带。
3. **昼夜图**：资源层上方按钮；假彩色白天/黄昏/黑夜；经度0地方时；自转轴 gizmo；与资源层互斥。
4. **地球轴倾角 23.44° + 自转** + 游戏时间倍速 1～5。

## 验收图

`art/探索/星系v4.0/`（含 `04_daynight_layer_axis.png` / `05_terminator_overlay_off.png`）

## 快照文件

| 文件 | 层 |
|------|-----|
| CelestialScaleConstants / GameTimeCore / EarthOrbitCore | Common/Core |
| GameTimeManager / EarthOrientationManager / PseudoSunLightManager / CelestialRuntimeBootstrap / EarthAxisGizmo | Manager |
| PlanetDayNightLayerOverlay | UI |
| PlanetCameraManager / Demo4PlanetPage | 联调 |
