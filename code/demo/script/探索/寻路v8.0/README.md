# 寻路算法 v8.0（Demo7 前置）· 3D 表现层

强解耦 HPA* 双层寻路 + 版本号 LRU + 限流合并；5000×5000 平整 Chunk 网格七分区城镇压测。

- 设计：`docs/代码设计/24-寻路算法v8.0.md`、`25-寻路子系统强解耦与跨时代可扩展性.md`
- JS 参考：`Reference/planet_5000_lru_pathfinding_bench.html`（仅算法/时间轴参考，非画面）
- **不做 Demo7**；Unity 临时场景名 `PathfindingV8Bench` 仅用于录屏。

## 目录

| 目录 | 职责 |
|------|------|
| `Core/` | 纯逻辑：空间/代价/双层 HPA*/LRU/Pipeline/屏障（不变） |
| `Simulation/` | 城镇、Agent、SELFTEST、120s Driver、日志（契约不变） |
| `UnityView/` | **真 3D**：峰/堑高度场、FlatCubic ±40m、v7 建筑、v6 小人、中近距镜头 |
| `Editor/` | 批处理 Capture（`Camera.Render`，**禁止 `-nographics`**） |
| `Shaders/` | `FlatCubicGridShell`、`PathV8TerrainVertex` |

## 表现层尺度

| 项 | 取值 |
|----|------|
| 视觉 Chunk | **18m** |
| 立方体格 | **4m** |
| 缓坡 / 山峰 / 天堑 | +8~18 / **+28~48** / **-20~-36**（峰堑分离，禁山顶挖坑） |
| 上下空间壳 | ±40m |
| 小人速度 | ~1.2~2.5 m/s |

## 批处理（必须带 GPU，勿加 -nographics）

```powershell
& "D:\Program Files\Tuanjie Hub\2022.3.62t16\Editor\Tuanjie.exe" `
  -batchmode -quit `
  -projectPath "D:\gitcode\stellar-era-works\code\demo\stellar-era-works-demo" `
  -executeMethod PathfindingV8Capture.Run `
  -pathV8Out "D:\gitcode\stellar-era-works\art\探索\寻路v8.0" `
  -logFile "D:\gitcode\stellar-era-works\capture_pathv8_3d.log"
```

固定 seed=`20261126`；全景 15–45s 中近距斜俯视；跟随 30–60s（v6 小人第三人称）。
交付 zip：`temp/寻路v8.0_3D返工_seed20261126.zip`
