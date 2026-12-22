# Highway Viaduct Lab V4.7.6 (开源交通算法反向优化版)

本版本基于原 `Gemini06_Highway_Exp/highway_viaduct_lab_v4`（忠实移植自 `C4RL05/pcg-ts` Gabriel+RNG 与 `BCB-3DHA* + OpenTTD` 货运铁路），针对 V4.6.1 真实城市底图整合与 1:1 3D 尺寸校核中暴露的 5 项工程几何/拓扑问题完成反向优化，并保持 100% 向后兼容。

## 核心优化清单

1. **6 处城际对外高速接口（消除边缘 V 形折角）** — `js/algo_gabriel_port.js`
   - 为全部 6 个 `borderGates` 沿外法向延伸 `620m` 真实城际高速高架（`portalSpurs`，`isPortalSpur: true`），彻底消除两条边界高速在图边形成死折的问题。
2. **高速级平滑与 3~6 向 V5 分层立交自动提取** — `js/algo_gabriel_port.js`
   - 升级为 `24m` 重采样 + `26` 遍老城保护拉普拉斯平滑；在 5 处边界汇交口与城内多向汇交口自动探测 3~6 向臂角并调用 `buildLayeredThroughInterchangeV5(angles, 115, 38)` 输出 `interchanges[]`，高速桥宽锁定 `11.4m`。
3. **现实规范（JTG D20 / CJJ 129 / AASHTO）平滑切线辅路匝道** — `js/algo_gabriel_port.js` (`buildSmoothSlipRampIC`)
   - 以 `1:15` 锐角分流/合流鼻端 + `122m` 五次缓和 S 曲线匝道（`5.4m` 宽，`L2 → L1 → L0`）+ 双侧 `7.0m` 平行地面辅路（`L0`，沿主线曲率共形）替代钝角突刺匝道；实测匝道最大折角 `1.4°–6.0°`，现代拆迁降至 `297` 栋、老城 `0` 拆迁。
4. **1:1 真实 3D 车站占地校准** — `js/algo_rail_bcb3dha.js` (`buildRailStationFootprint1to1`)
   - 对齐 `蒸汽火车v2.1` 真实 3D 模型 12 顶点切角占地：中央大站（6 股道）`124 × 56.1 m (4,450 m²)`，资源小站（2 股道）`96 × 24.2 m (1,550 m²)`，双线铁路桥宽锁定 `8.4 m`（替代原版偏大 4.8×–7.6× 的 `340×100m` / `170×44m`）。
5. **无抽搐铁路平滑与宏观共线进站** — `js/algo_rail_bcb3dha.js` (`_railBuildZeroTwitchAlignment`)
   - 采用 `55+25` 遍老城保护平滑、`220m` 小站宏观来线共线对齐、`320m/210m` 温和 `0.42` 张力三次 Hermite 咽喉对接，Node.js 冒烟测试 7 条铁路全线最大转角压降至 **`2.45°`**，最大纵坡严守 **`<= 2.0%`**。

## 目录结构（双入口规范）
- `index.html` + `js/` + `css/`：模块化源码（供桌面开发与 GitHub 维护）
- `index_standalone.html`：由 `node build_standalone.js` 编译的单文件直开版（支持移动端 `content://` 直接打开）
- `previews/`：V4.7.6 全城总览与四格平滑匝道检验图
