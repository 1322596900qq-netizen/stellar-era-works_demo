# 挖掘与载具 v8.2

对照 Gemini 交接包 JS 的 Unity C# Demo：任务 A 载具 LOD + 任务 B 挖掘/堆土（寻路 v8.0 红区版本重规划）。

## 目录

| 路径 | 说明 |
|------|------|
| `Core/` `Simulation/` `Nav/` | 4m 逻辑、守恒挖倒、FIFO、A* 版本重规划 |
| `UnityView/` | 2m 高度场 + 通路膜 + 刚体载具 |
| `Editor/ExcavationV82Capture.cs` | 20× 双模式 Capture（禁止 `-nographics`） |
| `Shaders/` | `ExcavationTerrain` |
| `blender_scripts/` | 生成 + LOD 抽稀 |
| `reference_js/` | 功能真源 |

## Capture

```powershell
& "D:\Program Files\Tuanjie Hub\2022.3.62t16\Editor\Tuanjie.exe" `
  -batchmode -quit `
  -projectPath "D:\gitcode\stellar-era-works\code\demo\stellar-era-works-demo" `
  -executeMethod ExcavationV82Capture.Run `
  -excavationOut "D:\gitcode\stellar-era-works\art\探索\挖掘与载具v8.2"
```

## 交付拆分

- 通道 1：`art/探索/挖掘与载具v8.2/` 图+视频  
- 通道 2：`temp/Excavation_Vehicles_Delivery_YYYYMMDD.zip`（无媒体）
