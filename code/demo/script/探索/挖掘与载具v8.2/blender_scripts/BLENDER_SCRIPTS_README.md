# Blender 工程载具建模与多级 LOD 抽稀脚本指南

本目录提供两套可直接在 Blender 3.6 LTS / 4.x 命令行一键执行的 Python 脚本，专门针对**硬表面 + 刚体机械关节工程载具**设计（严禁套用有机人物抽稀脚本）。

---

## 一键运行流程（命令行示例）

```bash
# 第一步：生成 3 台高精度刚体分件载具 (.blend + _LOD0.fbx)
blender --background --python generate_mining_vehicles_blender.py -- --out ./vehicles_fbx_out

# 第二步：自动生成 LOD0 / LOD1 / LOD2 三级抽稀 FBX + 三角面统计报告
blender --background --python decimate_vehicles_lod_blender.py -- --in ./vehicles_fbx_out --out ./vehicles_lod_out
```

---

## 刚体层级与 Unity `LODGroup` 对接规范

1. **零骨骼蒙皮（Zero SkinnedMeshRenderer）**：所有可动部件均挂在精确对齐机械轴心的 `Empty` 节点下，进 Unity 后直接通过 `Transform.localRotation` 驱动：
   - **Excavator_Heavy**：`Turret_Pivot`（Y 轴回转）→ `Boom_Pivot`（X 轴抬升）→ `Stick_Pivot`（X 轴屈伸）→ `Bucket_Pivot`（X 轴铲挖），内含 `BucketSoil_Deform`；
   - **Truck_PickupDump**：`Bed_Pivot`（后轴举斗，负 X 抬头向后倾倒）→ `Tailgate_Pivot`（尾门自开）+ `BedSoil_Deform` + `Wheel_FL/FR/RL/RR`；
   - **Truck_Mega797F**：`Bed_Pivot`（后轴举斗含标志性前探遮阳檐，负 X 抬头向后倾倒）+ `BedSoil_Deform` + 前单/后双共 6 巨轮。
2. **星球缩放视角 LOD 策略**：
   - `LOD0`（近景 `< 80m`）：完整细节 + 全部刚体关节动画；
   - `LOD1`（中景 `80~250m`）：自动剥离 `lod_detail == "decor"` 小装饰件（护栏、爬梯、后视镜、警示灯、加强筋、滚轮）并做硬表面平面简化，保留主关节；
   - `LOD2`（远景 / 缩小星球视角 `> 250m`）：合并整车为**单一静态低模网格**（约 100~220 三角面，零关节），在 Unity 材质勾选 **Enable GPU Instancing** 即可支撑全星球大规模车队同屏展示。
