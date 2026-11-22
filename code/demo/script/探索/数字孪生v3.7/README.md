# 数字孪生 v3.7 代码快照（缩放点锁定 + 镜头 HUD）

本目录是 2026-11-22 v3.7 迭代的代码快照，运行时以 `Assets` 下同名文件为准。
本轮只改星球视角交互（相机 / 输入 / 设置 / Demo4 HUD），未改地形、草地与着色器。

## 本版改动

1. **缩放点锁定（需求 2，修订版）**
   - 按住可配置的锁定键（默认左 Ctrl）时，用按下瞬间的鼠标位置做射线-球面求交，
     锁存该点的**世界方向**；按住期间滚轮只朝这个方向放大，鼠标漂移不影响落点；松开立即清空。
   - `PlanetCameraManager` 新增 `RecordZoomFocus` / `ClearZoomFocus` / `ZoomFocusLocked`，
     `SetZoomDelta` 在锁定期间先把焦点对准锁存方向；`SetPoseImmediate`（存档导入）内部自动清空。
   - 清空时机：松开键、面板/存档列表占用鼠标、切换星球与 R 换种子、存档导入。
   - 首版「鼠标指针焦点」模式（每次滚轮按当前鼠标位置重算焦点）会因相机同时飞行而产生落点漂移，已删除。

2. **设置面板第五行：缩放点锁定键**
   - 按钮显示当前按键（`ZoomLockKeyName`，常用键给中文名）；点击后显示「请录入需要配置的按键」，
     按任意键盘键生效，Esc 取消，鼠标键不参与绑定。
   - PlayerPrefs 键 `planet.input.zoomLockKey` 持久化；面板 860×660。

3. **Demo4 镜头 HUD（需求 1）**
   - `PlanetCameraManager` 新增 `EyeAltitude`：`ApplyPose` 防穿地之后用
     `相机球心距 − (R + 该方向地表高程)` 求得离地高度。
   - `Demo4PlanetPage` 展示「镜头离地 x m/km · 镜头俯角 x.x°」，提示行显示当前锁定键名。

## 设计文档

`docs/代码设计/10-星球视角交互设计.md`（v2.5：5.6 缩放点锁定与清空时机、控制页第五项、参数与验收清单）

## 对应快照文件

| 文件 | 作用 |
|---|---|
| `Config/Camera/PlanetInputSettings.cs` | 五项玩家设置（两键、灵敏度、滚轮方向、缩放锁定键）+ 互斥与持久化 |
| `Controller/Camera/PlanetCameraInputController.cs` | 锁定键按下记录 / 松开清空，滚轮缩放 |
| `Manager/Camera/PlanetCameraManager.cs` | `RecordZoomFocus` / `ClearZoomFocus` / `ZoomFocusLocked` / `TryRaySphere` / `EyeAltitude` |
| `UI/Settings/PlanetSettingsOverlay.cs` | 「缩放点锁定键」录入、面板 860×660、下拉互斥 |
| `UI/Planet/Demo4PlanetPage.cs` | 左上角离地高度 / 俯角 HUD、锁定键提示、重建时清空锁定 |

其余文件与 v3.4 / v3.5 快照一致（`GrassManager.cs`、`CelestialBody.cs`、`AtmosphereManager.cs`、
`CameraDragCore.cs`、`ZoomProfileCore.cs`、着色器与 Demo4 场景），本版未改。

## 已知遗留（本版未处理）

- 缩放点按「基准球 + 一次高程校正」求交，极高山脊边缘可能有一两个像素的落点偏差。
- 焦点飞行沿用 `orbitSmoothTime`，跨半球远距离点击时中途会略过球面（沿最短角插值），不做路径避让。
- 设置面板仍是 IMGUI，分辨率极小时（高度 < 660）面板会超出屏幕，暂未做自适应缩放。
