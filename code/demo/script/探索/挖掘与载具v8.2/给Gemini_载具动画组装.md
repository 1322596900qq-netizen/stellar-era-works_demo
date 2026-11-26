# 给 Gemini：关节修复已按审核包落地

`Excavation_v8.2_Audited_Animation_Fix_Pack` 里的三份 C# 已覆盖进工程，并按指南先跑平原 1×，再跑 20× 穿山和挖坑。

平原动画里：转台水平转，大臂抬起再下探，皮卡车斗前端抬起向后倒，巨卡车斗同样前端抬起。Cut 20× conservationErr=0，Pit 20× conservationErr=0.022。车身仍是 `yaw * Upright`，没有贴坡面法线。

下面是修复前的组装说明，留作对照。

# 给 Gemini：Blender 载具是怎么被接成动画的

用户判定：Blender 导出的模型一运动，动画就是错的。网格不要重做。请改关节驱动，让表现和 `reference_js/mining_vehicles_3d_showcase.html` 一致。下游只按 Pivot 名字转 `localRotation`，轴和符号是错的。

## 模型从哪来

`blender_scripts/generate_mining_vehicles_blender.py`

- 导出：`axis_forward='-Z'`，`axis_up='Y'`，无骨骼、无动画曲线。
- 铰链是 Empty，名字必须原样保留：
  - 挖掘机：`Turret_Pivot`（父=根）、`Boom_Pivot`（父=转台）、`Stick_Pivot`（父=大臂）、`Bucket_Pivot`（父=斗杆）、`BucketSoil_Deform`
  - 皮卡：`Bed_Pivot`（父=根，铰在车尾）、`Tailgate_Pivot`（父=车斗）、`BedSoil_Deform`
  - 巨卡：`Bed_Pivot`（父=根，铰在车尾）、`BedSoil_Deform`
- Blender 里大臂网格自己带休息角，例如 `Boom_Lower.rotation_euler.x = +0.78`。Three.js 展示页里同一块网格是 `rotation.x = -0.78`。符号相反，因为一个 Z-up、一个 Y-up。
- Unity 实测（2022.3.62t16，`bakeAxisConversion=0`）：实例化后根节点 `localEulerAngles = (270, 0, 0)`，也就是绕 X 转 -90°。各 Pivot 的 `localRotation` 是单位四元数。视觉上的“上”在网格的局部 Z，不在 Transform.up。

FBX 放在 Unity `Assets/Resources/MiningVehicles/`，运行时 `Resources.Load("MiningVehicles/" + 文件名不含扩展名)`。

## 下游现在怎么驱动

唯一的组装代码：`UnityView/ProceduralMiningVehicles.cs`

1. `SpawnFbx` 实例化 LOD0。
2. `Bind` 按上面的名字找 Transform。`Upright = 根.localRotation`（就是那个 270° X）。
3. 车身不贴坡。`PlaceOnGround`：

```csharp
v.Root.rotation = Quaternion.Euler(0f, yawRad * Mathf.Rad2Deg, 0f) * v.Upright;
v.Root.position = new Vector3(pos.x, h + v.GroundOffset + 0.05f, pos.z);
```

`yaw * Upright` 必须保留。改成纯 `Euler(0, yaw, 0)` 会把 -90° X 清掉，车会躺下。

4. 关节是覆盖 `localRotation`，没有乘休息旋转：

| 关节 | 挖掘仿真 `SyncExcavator` / `SyncTruck` | 平原 1x 展示 `Editor/ExcavationV82Capture.cs` `RunPlainAnim` |
|---|---|---|
| 转台 | `Euler(0, TurretYaw°, 0)` | `Euler(0, sin(phase)*0.48°, 0)` |
| 大臂 | `Euler(BoomX°, 0, 0)` | `Euler((sin(phase*2)*0.22 - 0.08)°, 0, 0)` |
| 斗杆 | `Euler(StickX°, 0, 0)` | `Euler((-sin(phase*2)*0.36)°, 0, 0)` |
| 铲斗 | **没写** | `Euler((cos(phase*2)*0.55)°, 0, 0)` |
| 车斗 | `Euler(BedTip°, 0, 0)`，仿真里 `BedTip = -tip*0.70` | `Euler(-tip*0.72°, 0, 0)` |
| 尾门 | `Euler(TailTip°, 0, 0)`，`TailTip = tip*0.70` | `Euler(+tip*0.72°, 0, 0)` |
| 土 | 只缩 `localScale.y` | 同样只缩 Y |

角度单位：仿真字段是弧度，乘 `Rad2Deg` 后送进 `Quaternion.Euler`。Three.js 展示页直接把弧度写进 `rotation.x` / `rotation.y`（`mining_vehicles_3d_showcase.html` 约 785–815 行）。数值是照抄的，轴没有按 FBX 转换重算。

挖掘状态机在 `Simulation/ExcavationSimulation.cs`：挖土时 `BoomX`、`StickX` 用正弦；倒土时按到车斗的距离插值。没有 `BucketX` 字段。

## 请改哪里

用户看到的现象：模型静止时是正的，一播放关节动画，大臂、斗杆、铲斗、车斗的方向就不对。车身栽进坡里的问题已经单独修掉了，不要再按坡面法线转根节点。

请改 `ProceduralMiningVehicles.SyncExcavator`、`SyncTruck`，以及 `ExcavationV82Capture.RunPlainAnim` 里同一套 Euler：

1. 在 Unity 局部空间核对每个 Pivot 的轴。Three.js 的 `rotation.y`（转台）和 `rotation.x`（大臂/斗杆/铲斗/车斗/尾门）不能假设还是 Unity 的 local Y / local X。FBX 根上有 -90° X，子节点局部轴可能已经换过。
2. 转台只绕竖直轴。大臂、斗杆、铲斗只绕各自铰链俯仰，方向与 JS 展示一致：大臂抬起再探到车斗上方，铲斗卷土，不是插进地面或转向侧面。
3. 车斗负向抬起的是前端，土从车尾倒出。尾门随车斗打开。皮卡铰在车尾，这是 Blender 脚本里 `Bed_Pivot` 的位置约定。
4. 挖掘仿真补上 `Bucket_Pivot`。现在只有平原展示视频在转铲斗。
5. 不要改网格、不要改 LOD 抽稀、不要把根旋转改回坡面法线。
