# 致 Unity 开发 AI：全套 17 栋中世纪建筑「1:1 色值校准 + 穿模修复」交接说明

你好！先坦诚道个歉并同步一个重要前提：

## 一、关于之前 JS 与 Unity 颜色不一致的致歉与校准

之前我导出的两份 Three.js 网页原型（最初的 `BuildV7` 叠压木瓦小木屋 + `Pack16` 16 栋中世纪建筑群）存在**我这边的光照过曝问题**：Three.js r128 场景中我设了过高的 `HemisphereLight(0.88) + DirectionalLight(1.32)`（总照度接近 2.0 倍过曝），在 ACESFilmic 色调映射下把原本偏深的 Hex（例如 `#b46f43`、`#73b34d`）自动“漂淡”成了柔和清透的治愈系淡色调。而之前交接文档里只给了源码里的深色 Hex，导致你按原值实现后画面必然偏深，这不是你的理解问题，**这部分误差由我来背锅并已彻底修正**。

现在压缩包内附带的两份新版 HTML/JS 文件已经全部重做为**所见即所得（1:1 真实色值）管线**：
- `01_foundation_thatch_house_calibrated.html`（第 1 栋：初始叠压木瓦小木屋）
- `02_medieval_building_pack_16_calibrated.html`（第 2~17 栋：16 款中世纪石木建筑群）

两份文件都已改为：
1. 所有程序化纹理底色统一为**中性近纯白**（`#f6f6f4` ~ `#faf9f5`），仅提供木纹/石缝微结构；
2. 所有固有色由顶部 `CANONICAL_PALETTE` 单点控制，杜绝「贴图底色 × 材质色」双重相乘；
3. 场景光照归一化为中性日光（总受光 ~1.0），**代码里的 Hex 就是玩家肉眼看到的真实淡雅色调**。

---

## 二、请你一次性修改全部 17 栋建筑的 2 大任务

### 任务 1：统一 17 栋建筑色调至「清透淡雅治愈系」（直接 1:1 对齐新版 JS）
请同步更新 `BuildV7Palette.cs`（覆盖全部 17 栋建筑：1 栋初始小木屋 + 16 栋 Pack16）和 `Pack16DemoDirector.cs`（及初始小木屋演示场景灯光）：

1. **禁止「贴图底色 × 材质色」双重相乘（`BuildV7Palette.cs`）**：
   - 将 `WoodTex()`、`ShingleTex()`、`StoneTex()`、`GrassTex()`、`TurfTex()`、`BarkTex()`、`DirtTex()` 的底色统一改为**中性近纯白 `#f6f6f4` ~ `#f8f5ef`**（仅保留低对比度微纹与接缝），固有色完全由材质 `_Color` 控制。
   - 按新版 JS 的 `CANONICAL_PALETTE` 1:1 填写材质 `_Color`：
     - `shingleA`（浅蜂蜜木瓦主色）：`#d6b385`
     - `shingleB`（次浅蜂蜜木瓦）：`#c9a476`
     - `shingleCap`（屋脊木条）：`#b3895d`
     - `timber` / `timberPost`（浅暖原木框架，去掉深巧克力色）：`#9c7853`
     - `plankA` / `plankB` / `plankLight`（小木屋墙板）：`#d2b488` / `#c4a272` / `#dec49c`
     - `doorWood`（浅原木门板）：`#c4a272`
     - `floorWood`（室内木地板）：`#b59369`
     - `plaster`（柔白米灰墙）：`#eae5d8`
     - `stone` / `stoneA` / `stoneB` / `stoneC`（浅冷灰石砖，去掉泥褐色）：`#b6b4aa` / `#b6b4aa` / `#a8a69d` / `#c2c0b6`
     - `thatch`（12 号高坡顶麦秆）：`#dec587`
     - `underlay`（屋面暗底板）：`#5c4734`
     - `grass`（柔和粉嫩草地）：`#b3d68c`（严禁再与绿色贴图双重相乘！）
     - `dirt`（小木屋沙土垫地）：`#c2af8e`
     - `pineLeaf` / `pineTrunk`（柔和远景松树）：`#5c8552` / `#785c42`

2. **提亮场景三向环境光 + 开启柔和天蓝远景雾（`Pack16DemoDirector.cs` 等）**：
   - `RenderSettings.ambientMode = AmbientMode.Trilight;`
   - `RenderSettings.ambientSkyColor = new Color(0.95f, 0.94f, 0.90f);`（暖白明亮天光，消除阴影发黑）
   - `RenderSettings.ambientEquatorColor = new Color(0.84f, 0.87f, 0.82f);`（清透淡灰绿，消除泥褐感）
   - `RenderSettings.ambientGroundColor = new Color(0.58f, 0.68f, 0.48f);`（柔和草地反弹光）
   - `sun.color = new Color(1.0f, 0.96f, 0.88f);`
   - `sun.intensity = 1.25f;`
   - `Cam.backgroundColor = new Color(0.64f, 0.78f, 0.85f);`（淡天蓝 `#a3c6d4`）
   - 开启轻量雾效：`RenderSettings.fog = true; RenderSettings.fogMode = FogMode.ExponentialSquared; RenderSettings.fogColor = new Color(0.64f, 0.78f, 0.85f); RenderSettings.fogDensity = 0.0045f;`
   - 保留 `BuildV7ToneMapper`（ACES），确保最终画面清透不发黑。

### 任务 2：彻底修复 4 处几何穿模与偷懒替代
请严格对照 `02_medieval_building_pack_16_calibrated.html` 的几何逻辑修复以下 4 处严重问题：

1. **全部 12 栋双坡屋顶的山墙三角飘高穿模（`MedievalBuilders.cs` L310–316，涉及 01/03/04/06/07/08/10/12/13/14/15/16）**：
   - 现状：`TriPrism` 放在了 `y = roofH * 0.33f`，导致山墙底边悬空漏风（露出二楼室内）、顶部两道白边直接刺穿屋顶木瓦。
   - 修复：确保三角山墙底边严格对齐局部 `y = 0`（紧压墙顶无缝隙），顶点高度收缩为 `roofH - 0.06f`，宽度收缩为 `w - 0.08f`，严丝合缝藏在屋面垫板下方，绝不刺穿木瓦。
2. **全部 3 栋四坡空心屋顶散架漏洞（`MedievalBuilders.cs` L433–504，涉及 02/05/09）**：
   - 现状：`PlaceHipPlate` 用 4 块矩形 `Box` 硬凑，导致四角裂开大三角洞、角椽外露在半空。
   - 修复：用程序化 `Mesh` 构建 4 块真正共顶点的空心薄壳坡板（厚度 0.12m 或双面挤出）：长边 2 块精确梯形板 + 短边 2 块精确三角形板，底边精确落在四个檐角 `cFL / cFR / cBR / cBL`，顶边精确汇聚到屋脊两端 `rA / rB`，四角完全闭合、内部空心无穿模。
3. **03 乡村石砌教堂钟楼尖顶误用圆柱体（`MedievalBuilding.cs` L160）**：
   - 禁止使用 `PrimitiveType.Cylinder`，改为程序化 `Mesh` 生成真正的**四棱锥尖顶**（4 个等腰三角形侧面 + 底部封口），顶部保留十字架。
4. **04 三老虎窗庄园的老虎窗屋顶误用圆柱体（`MedievalBuilding.cs` L188）**：
   - 禁止使用 `PrimitiveType.Cylinder`，改为两片对称倾斜小木瓦板组成的迷你双坡顶 + 闭合小三角山墙。

---

## 三、重要：精简回传交付规范（节省上传时间）

后续每次修改完成，**请只打包修改后的 C# 代码文件（`.cs`）和简短的文本修改日志（`CHANGELOG.md`）给我进行代码复核**；
- **不要再把大体积的 MP4 视频和十几张 PNG 截图打进发给我的 ZIP 里**（上传太慢）。
- 渲染出来的视频和截图请直接留在本地供开发者本人审核即可，感谢配合！
