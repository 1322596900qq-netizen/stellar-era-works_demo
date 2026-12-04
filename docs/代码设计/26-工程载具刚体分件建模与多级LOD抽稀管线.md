# 工程载具刚体分件建模与多级 LOD 抽稀管线设计

> 对应任务 A；对齐 `挖掘与载具v8.2` / Gemini 交接包 Blender 脚本与 `mining_vehicles_3d_showcase.html`。

## 目标

三台工程载具以**刚体父子层级**驱动（零 `SkinnedMeshRenderer`），并输出 `LOD0/1/2` FBX，供近景关节动画与星球拉远后 GPU Instancing。

## 载具规格

| 名称 | 尺寸 L×W×H | 容积 | 关键 Pivot |
|------|------------|------|-----------|
| Excavator_Heavy | 6.6×3.2×3.4 m，臂展 8.8 m | 单铲 4.0 m³ | Turret → Boom_Pivot → Stick_Pivot → Bucket_Pivot + BucketSoil_Deform |
| Truck_PickupDump | 4.8×2.1×2.2 m | 8.0 m³（2 铲） | Bed_Pivot（后铰 **-X 举升**）、Tailgate_Pivot、BedSoil_Deform、Wheel_* |
| Truck_Mega797F | 11.5×6.4×5.8 m | 48.0 m³（12 铲） | Bed_Pivot、BedSoil_Deform、6 轮 |

## 管线

1. `generate_mining_vehicles_blender.py`：生成 `.blend` + `_LOD0.fbx`（`axis_forward=-Z`, `axis_up=Y`）。
2. `decimate_vehicles_lod_blender.py`（**严禁**套用人物抽稀）：
   - **LOD0** `<80m`：完整关节 + 装饰。
   - **LOD1** `80~250m`：剔除 `lod_detail=="decor"`，平面减面，保留主 Pivot。
   - **LOD2** `>250m`：合并单一静态网格约 100~220 tris，无关节。
3. Unity：`Resources/MiningVehicles/` Prefab + `LODGroup`；运行时只改 `localRotation`；土层用顶点形变（非石块）。

## 坐标系红线

自卸车斗铰在车尾：Unity 中 `Bed_Pivot.localRotation.x` 为负时前端抬起、向后倾倒；导出后必须做一次举斗烟测。
