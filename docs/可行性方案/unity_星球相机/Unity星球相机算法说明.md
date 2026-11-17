# Unity 星球相机算法说明（对照需求）

> 对应实现：`Assets/Scripts/Camera/PlanetCamera*.cs`  
> 场景：`PlanetOrbitCamera`  
> 本文描述**当前已落地代码**的数学模型，并标明与你口头需求的对齐 / 缺口。

---

## 0. 结论（先看）

| 你的要求 | 当前实现 | 对齐度 |
|----------|----------|--------|
| 放大沿「当前镜头垂点 / 观察点」推进，拉近后视角变斜、拉远变俯视 | **大体对齐**：缩放始终朝向兴趣点 Focus；俯仰随缩放系数连续变陡/变斜 | **行为可用** |
| 到某个距离后才开始角度偏移 | **不是阶跃开关**。俯仰从 `t=0` 起就对 `t` 连续插值；另有 Focus→球心混合自 `t≥0.45` 起 | **公式连续，无硬阈值** |
| 右键 = 世界拖拽（按下点钉在鼠标下） | **未实现**。当前是经纬度 / yaw / pitch 的灵敏度轨道拖动 | **不对齐，见 §4** |

缩放手感可以保留；平移若要「世界拖拽」，需下一轮改输入层（位姿公式可复用）。

---

## 1. 状态变量

星球中心 `C`，半径 `R`（运行时由 Renderer bounds 估，约 1000 m）。

| 符号 | 代码字段 | 含义 |
|------|----------|------|
| \(t\in[0,1]\) | `zoomT` | 缩放系数：**0 = 最近（地表）**，**1 = 最远（宇宙）** |
| \(\lambda,\varphi\) | `focusLonDeg`, `focusLatDeg` | 地表兴趣点经纬度（度） |
| \(\psi\) | `yawDeg` | 绕当地 up 的方位偏角（度） |
| \(\delta\) | `pitchUserDeg` | 相对默认俯仰的手动偏移（度） |

滚轮只改 \(t\)；右/中键拖动改 \(\lambda,\varphi,\psi,\delta\)（见 §4）。

配置默认值（`PlanetCameraConfig`）：

\[
\begin{align*}
h_{\min}&=55\,\mathrm{m},\quad h_{\max}=3200\,\mathrm{m}\\
\theta_{\mathrm{near}}&=32^\circ,\quad \theta_{\mathrm{far}}=84^\circ\\
t_{\mathrm{blend0}}&=0.45,\quad s_{\mathrm{blend}}=0.9
\end{align*}
\]

---

## 2. 缩放与俯仰（你问的「放大」）

### 2.1 是否「沿当前镜头垂点放大」？

**当前语义：**

1. 兴趣点先定在球面上：
   \[
   \mathbf{u}=\mathrm{LonLat}(\lambda,\varphi),\quad
   \mathbf{S}=C+R\,\mathbf{u}
   \]
2. 相机始终看向 Focus（见下），缩放只改变「到 Focus 的距离」和「相对当地水平的俯仰」。
3. **不会**每帧用屏幕中心射线重算新垂点；\(\lambda,\varphi\) 在纯滚轮时不变。  
   → 等价于：**对着当前 Focus 推近/拉远**，而不是对着「相机正下方地理垂点」重钉。

当俯仰接近 \(90^\circ\)（远景）时，Focus≈视线落点≈垂点感强；近景斜视时，Focus 是斜视落点，不是相机正下方。

这与「放大时沿着正在看的那块地表推进」一致，与「严格钉住相机几何垂足」略有差别。

### 2.2 高度（对数）

\[
h(t)=h_{\min}\left(\frac{h_{\max}}{h_{\min}}\right)^{t}
\]

代码：`LogAltitude(t)`。  
\(t=0\Rightarrow h=h_{\min}\)；\(t=1\Rightarrow h=h_{\max}\)。**不用 FOV 假缩放。**

### 2.3 默认俯仰 —— 「从哪段距离开始偏角？」

定义 \(\theta\) = **相对当地水平面向下**的俯仰角：

- \(\theta=90^\circ\)：竖直向下（看向 \(-\mathbf{u}\)，接近垂直地心）
- \(\theta=0^\circ\)：平视当地切面

\[
\begin{align*}
u&=\mathrm{SmoothStep}(0,1,t)=t^{2}(3-2t)\\
\theta_{\mathrm{default}}(t)
&=(1-u)\,\theta_{\mathrm{near}}+u\,\theta_{\mathrm{far}}
\end{align*}
\]

最终俯仰：

\[
\theta(t,\delta)=\mathrm{clamp}\bigl(\theta_{\mathrm{default}}(t)+\delta,\;5^\circ,\;89.5^\circ\bigr)
\]

\(\delta\) 允许幅度随 \(t\) 收窄：

\[
|\delta|_{\max}(t)=(1-u)\,\delta_{\mathrm{near}}^{\max}+u\,\delta_{\mathrm{far}}^{\max}
\quad(\delta_{\mathrm{near}}^{\max}=28^\circ,\;\delta_{\mathrm{far}}^{\max}=6^\circ)
\]

**重要：没有「先垂直放大，到距离 \(d_*\) 再开始倾斜」的分段函数。**  
偏角从 \(t\) 一变就开始连续变化。若画成「相对远景的倾斜量」：

\[
\Delta\theta(t)=\theta_{\mathrm{far}}-\theta_{\mathrm{default}}(t)
\]

在 \(t\) 从 1→0（放大）时 \(\Delta\theta\) 从 0 平滑增到 \(\theta_{\mathrm{far}}-\theta_{\mathrm{near}}\)。  
若你希望「\(h>h_*\) 时 \(\theta\equiv\theta_{\mathrm{far}}\)，\(h<h_*\) 才开始变斜」，需要改成例如：

\[
\theta_{\mathrm{default}}(t)=
\begin{cases}
\theta_{\mathrm{far}} & t\ge t_*\\
\mathrm{lerp}(\theta_{\mathrm{near}},\theta_{\mathrm{far}},\frac{t}{t_*}) & t<t_*
\end{cases}
\]

当前**未**采用该分段。

### 2.4 Focus 与球心的混合（远景构图）

\[
\begin{align*}
b(t)&=
\begin{cases}
0 & t\le t_{\mathrm{blend0}}\\
s_{\mathrm{blend}}\cdot\mathrm{SmoothStep}\!\left(0,1,\dfrac{t-t_{\mathrm{blend0}}}{1-t_{\mathrm{blend0}}}\right)
& t>t_{\mathrm{blend0}}
\end{cases}\\
\mathbf{F}&=(1-b)\,\mathbf{S}+b\,C
\end{align*}
\]

默认 \(t_{\mathrm{blend0}}=0.45\)：再往远处，观察点逐渐从地表 \(\mathbf{S}\) 滑向球心 \(C\)，整星预览更稳。

距离：

\[
d(t)=h(t)+b(t)\cdot R\cdot 0.2
\]

### 2.5 相机位姿闭式

当地东 / 北（防极点退化）：

\[
\begin{align*}
\mathbf{e}&=\mathrm{normalize}(\mathbf{y}\times\mathbf{u})\quad(\text{若过短则用 }\mathbf{x}\times\mathbf{u})\\
\mathbf{n}&=\mathbf{u}\times\mathbf{e}\\
\mathbf{f}_{\parallel}&=\mathrm{Rot}(\mathbf{u},\psi)\,(-\mathbf{n})
\end{align*}
\]

视线方向（从相机指向 Focus）：

\[
\mathbf{L}
=\sin\theta\,(-\mathbf{u})+\cos\theta\,\mathbf{f}_{\parallel}
\]

相机位置：

\[
\mathbf{P}_{\mathrm{cam}}=\mathbf{F}-d\,\mathbf{L}
\]

穿地保护：若 \(\lVert\mathbf{P}_{\mathrm{cam}}-C\rVert < R+\max(8,\,0.15h)\)，则径向顶出。

朝向：

\[
\mathrm{LookRotation}\bigl(\mathrm{normalize}(\mathbf{F}-\mathbf{P}_{\mathrm{cam}}),\,\mathbf{u}\bigr)
\]

**放大（\(t\downarrow\)）时：** \(h\downarrow\)，\(\theta_{\mathrm{default}}\to\theta_{\mathrm{near}}\)（更斜），\(b\to0\)（Focus 贴地）。  
**缩小（\(t\uparrow\)）时：** \(h\uparrow\)，\(\theta\to\theta_{\mathrm{far}}\)（更垂直），\(b\to s_{\mathrm{blend}}\)（Focus 偏球心）。

这与「放大倾斜、缩小垂直地心」的需求一致；实现路径是 **\(t\mapsto(h,\theta,b)\) 连续映射**，不是距离阈值触发。

---

## 3. 与「屏幕中心垂点缩放」的几何关系

记相机位置 \(\mathbf{P}\)，地理垂足：

\[
\mathbf{N}=C+R\,\mathrm{normalize}(\mathbf{P}-C)
\]

当前缩放锚定的是 \(\mathbf{F}\)（近距时 \(\mathbf{F}=\mathbf{S}\)），不是 \(\mathbf{N}\)。  
近距斜视时 \(\mathbf{S}\neq\mathbf{N}\)；远距 \(\theta\approx84^\circ\) 时二者接近。

若下一版要「严格向屏幕中心地表点缩放」：滚轮前用视线射线打球面得 \(\mathbf{S}'\)，写入 \((\lambda,\varphi)\)，再改 \(t\)。

---

## 4. 平移 / 右键 —— 不是世界拖拽

### 4.1 当前实现（轨道灵敏度）

按下右键或中键后，按鼠标轴增量：

- \(t>0.55\)：主要改 \(\lambda,\varphi\)（转星球），混少量 \(\psi,\delta\)
- \(t\le0.55\)：主要改 \(\psi,\delta\)，少量 \(\lambda\)

这是 **「拖鼠标 = 改角度」**，**不是**「按下的世界点钉在光标下」。

### 4.2 你要的世界拖拽（目标模型，未实现）

1. `MouseDown`：射线 ∩ 球面 → 抓取点 \(\mathbf{G}\)（世界坐标，落在球面上）。
2. 每一帧：求旋转 \(R\)（绕 \(C\)）使 \(\mathbf{G}\) 的屏幕投影仍落在当前鼠标像素，或等价地：
   - 当前鼠标射线 ∩ 球面 → \(\mathbf{Q}\)
   - 令 \(\mathbf{a}=\mathrm{normalize}(\mathbf{G}-C),\;\mathbf{b}=\mathrm{normalize}(\mathbf{Q}-C)\)
   - \(\boldsymbol{\omega}=\mathbf{a}\times\mathbf{b}\)，\(\alpha=\angle(\mathbf{a},\mathbf{b})\)
   - 对兴趣点方向（及相机绕 \(C\) 的方位）施加 \(\mathrm{Rot}(\boldsymbol{\omega},\alpha)\)，使抓取点「跟着鼠标走」——点本身不动，变的是观察方位。
3. `MouseUp`：清除 \(\mathbf{G}\)。

戴森球行星视图的中键旋转更接近球面抓取；当前 Demo 为省事用了灵敏度轨道，**不符合你定义的世界拖拽**。

---

## 5. 参数速查（默认）

| 量 | 默认 | 作用 |
|----|------|------|
| \(h_{\min},h_{\max}\) | 55 / 3200 m | 最近 / 最远相对高度 |
| \(\theta_{\mathrm{near}},\theta_{\mathrm{far}}\) | 32° / 84° | 近斜 / 远俯 |
| \(t_{\mathrm{blend0}}\) | 0.45 | Focus 开始偏向球心 |
| 输入 \(t\) 分界 | 0.55 | 拖动偏「转球」还是「改 yaw/pitch」 |
| FOV | 35° | 固定 |

---

## 6. 建议的后续（若要完全贴需求）

1. **俯仰分段（可选）**：若坚持「远于某高度完全俯视，近于某高度才开始斜」，把 §2.3 换成带 \(t_*\) 的分段。
2. **缩放钉点（可选）**：滚轮前把 Focus 更新为屏幕中心（或光标）球面交点。
3. **世界拖拽（建议做）**：用 §4.2 替换 `PlanetCameraInput` 的增量角逻辑；`PlanetCameraRig` 的位姿公式可不动。

---

*文档对应代码版本：`feat/unity-planet-orbit-camera` 首次落地。*
