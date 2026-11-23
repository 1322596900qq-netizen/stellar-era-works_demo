# 星球地形重构与资源分布重新设计 v5.0 代码快照（四大陆 · 文明均衡）

本目录是 2026-11-23 v5.0 迭代的代码快照，运行时以 `Assets` 下同名文件为准。
本轮把「一块随机泛大陆」重构为**四洲分离**舞台（晨曦 / 翡翠 / 赤铜 / 霜脊），
每洲独立的资源禀赋、气候与地表色，保证 1P+3AI 各据一洲也能跑通科技链。
**不修改 Demo4**：全部新逻辑由 `useFourContinentLayout` 开关隔离，默认 `false`；本轮新增 Demo6 场景。

## 本版改动

1. **四洲布局开关（PlanetManager）**
   - 新增 `public bool useFourContinentLayout = false;`，`false` 时 Demo4 走原路径，零影响。
   - `BaseField()` 开头分支到 `BaseFieldV5()`。
   - 四洲按「超级大陆裂解后板块漂移」布局：**最大一块以北极点为洲心，三块较小的克拉通漂到南半球**：
     晨曦（北极，欧亚型，σ=52°）、翡翠（lat −22°/lon 25°，非洲型，σ=40°）、
     赤铜（lat −26°/lon 145°，美洲型，σ=37°）、霜脊（lat −32°/lon 265°，澳洲型，σ=31°）。
     三块南方大陆经度相隔约 120°，围绕北极洲环列；南极点没有陆地，保持开阔大洋。
   - **大陆不再由半径决定**：每洲只是「椭圆高斯软偏置 + 若干深海湾 + 若干半岛」，
     海湾/半岛的**数量、方向、长短、宽窄**按洲由固定种子派生（8/6/6/5 个湾、6/4/4/3 个半岛），
     每洲另有 1 处内陆海（北极洲 2 处），海岸线由四层噪声与全局水线切出，与 Demo4 同源。
   - **海岸崎岖化（四洲通用）**：方位角三尺度起伏 `coastWob = 1 + 0.34w1 + 0.16w2 + 0.07w3`
     （其余三洲 0.28/0.14/0.06）+ 沿岸带分形扰动 `coastBand*(surf16*0.36 + surf33*0.18)`；
     海湾中心压在外缘 0.90~1.08R 向海开口，不会再在陆内挖出圆形湖泊。
   - **北极巨陆额外**：正对三块南方大陆的方向各开一个宽而浅的裂解湾 + `aNear*(ridge12*0.40 + crag24*0.24 + grain42*0.10)`。
   - **雪**：|lat|>70° 渐变出极冠（84° 压白到 95%）；|lat|>46° 且海拔 12–38m 以上的山脊/峰顶叠加积雪，
     北极巨陆能看到明显雪顶；南半球三洲没有极冠，只有霜脊洲南缘高山可能见雪。
   - 水线取场值的 50 分位（`V5WaterFraction = 0.50`），实测陆地 **51.5%**；
     远洋整体下压 0.55，保证水线落在陆坡而不是远洋噪声上。
   - 已移除 `V5PairCarve`（垂直平分面压海峡）——它会切出像河流一样的平滑水道，改为靠洲间距 + 海岸分形自然隔开。
   - 洲心两两相距 98.6°–122°，最近一对 3440m；实测四洲内部陆地占比 67.7 / 53.5 / 47.9 / 34.0%。

2. **每洲资源乘子**
   - 森林 `0.85 / 1.50 / 0.60 / 0.80`；肥沃 `1.60 / 0.80 / 0.55 / 0.90`；
     矿脉 `0.90 / 1.00 / 1.30 / 1.15`；干旱 `0.82 / 0.72 / 1.22 / 0.98`。
   - 乘子分别作用于 `_forestMask`、`_fertility`、`_oreMask`、`_aridVal`，不新增视觉色块。
   - 全球荒漠压到 7%（`aridCut` 0.93 分位），赤铜成为唯一大面积荒漠洲；v5 荒漠色改为更暖更深的沙色。
   - 实测肥沃均值：晨曦 0.885 > 霜脊 0.579 ≈ 翡翠 0.566 > 赤铜 0.233。

3. **每洲湖泊与山脉**
   - `PickLakeCentersV5`：每洲最多 1 个湖，半径 120/110/115/100m；湖心限定在 0.30R–0.62R，
     避开洲心，防止出现「正中一个圆坑」。
   - v5 湖岸噪声频率提高到 70（旧版 11），小湖也能长出自然岸线，不再正圆。
   - `BuildMountainSpecsV5`：每洲最多 2 条山系，洲内最小间距 800m，避开湖泊。
   - Demo6 场景：树 3500 棵 / 28 簇，山脉 8 条（高 55–85m，基半径 150–230m）。

4. **地表色**
   - `RegionColorV5`：晨曦亮黄绿、翡翠深绿、赤铜橄榄干草、霜脊冷绿偏青；只做轻微色相偏移。

5. **Demo6 场景与出图**
   - `SetupDemo6Planet.RunBatch()`：复制 Demo4 → Demo6，写入 v5 参数并注册 Build Settings。
   - `PlanetV5Capture.CaptureAll()`：真实编辑器渲染，输出星球六视角 + 5 组资源六视图；
     clean 视图做大气蓝色辉光像素断言，资源视图不校验蓝色比例（整场去饱和）。

## 复现命令

```powershell
# 1. 重建 Demo6 场景
& 'D:\Program Files\Tuanjie Hub\2022.3.62t16\Editor\Tuanjie.exe' -batchmode -quit `
  -projectPath 'd:\gitcode\stellar-era-works-2\code\demo\stellar-era-works-demo' `
  -executeMethod SetupDemo6Planet.RunBatch -logFile setup6.log

# 2. 出图（art/探索/星球地形重构与资源分布重新设计v5.0）
& 'D:\Program Files\Tuanjie Hub\2022.3.62t16\Editor\Tuanjie.exe' -batchmode -quit `
  -projectPath 'd:\gitcode\stellar-era-works-2\code\demo\stellar-era-works-demo' `
  -executeMethod PlanetV5Capture.CaptureAll -logFile capture5.log
```

## 设计文档

`docs/探索/星球地形重构与资源分布重新设计v5.0/设计文档.md`
（四洲布局与距离校验、资源禀赋与起步保底、E0–E8 科技链自给校验、代码改动点、Demo6 参数、验收标准）

## 对应快照文件

| 文件 | 作用 |
|---|---|
| `PlanetManager.cs` | `useFourContinentLayout`、`BaseFieldV5`、`ContinentMaskV5`、每洲乘子、v5 湖泊/山脉/地表色 |
| `SetupDemo6Planet.cs` | 复制 Demo4 → Demo6 并写入 v5 参数、注册 Build Settings |
| `PlanetV5Capture.cs` | 星球六视角 + 资源六视图批处理出图与大气断言 |
| `Demo6PlanetTerrain.unity` | Demo6 场景（v5 参数已序列化） |
| `Shaders/` | `VertexColorLit`、`PlanetWater`（资源层显示依赖） |

## 已知遗留

- 四洲之外的共有大陆、岛屿链未做（按本轮要求只做 4 洲）。
- 树木在星球视角仍是黑色小点、星球边缘会有成排树剪影，沿用 v2.4 历史画风。
- 资源掩码不随挖掘重算；矿脉仍是程序化权重，没有真实矿种与储量。
- 四洲在水平六视图中各自占满画面（50% 陆地的必然结果），四洲分离关系请以 top / bottom 两张极视图为准。
