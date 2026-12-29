# 星纪工厂路网 DNA 全量统一审计报告 (`road_vector_editor_v225_standalone.html`)

- 审计引擎：`dna_audit_v1.1`（零 `scipy` 依赖 · 地形引擎：`BASE_IMG_SRC_exact_800x800 (8.38m/px)` · 耗时 `7.77s`）
- 对比基线：`road_vector_editor_v224_standalone.html`
- 路网规模：`majR = 292` 条，`secR = 234` 条（紧贴主干端点 `168` 处）| 连通分量：`1` | 老城接口：`10`
- 宏观质量：张量场误差均值 **`17.22°`**（中位 `14.09°`）| 精确 800px 贴山点（`<35m`）：**`176`** | 总计 **CRITICAL = `3`**，**WARN = `138`**

## 一、全量 DNA 门禁汇总（P0–P23）

| 规则编号 | 检查项（v1.1 标定口径） | 级别 | 命中数 | 典型样本 |
|---|---|---|---:|---|
| **P0** | 零长度退化幽灵道路 (<2m) | CRITICAL | **0** | 无 |
| **P1** | 老城主干出口未接 (严检 <=2.0m) | CRITICAL | **0** | 无 |
| **P3(回折)** | 极端回折/微刺发卡弯 (≥100° 或 ≥65°&R<10m) | CRITICAL | **0** | 无 |
| **P4** | 真贴轨骑行 (Q4标定: ≥40m&<38° / 非跨铁≥30m / 短距二次跨铁) | CRITICAL | **3** | M36, M71, M98 |
| **P5** | 游离孤岛断网分量 | CRITICAL | **0** | 无 |
| **P6A** | 现代主干侵入老城 z0Ring (豁免单调合法城门通道) | CRITICAL | **0** | 无 |
| **P6B** | 城外局段 ≥90% 贴身平行重叠 (R=120m, d≤24m) | CRITICAL | **0** | 无 |
| **P9** | 近距无阻挡断连 (≤85m 精确地形/铁路无障碍) | CRITICAL | **0** | 无 |
| **P13(十字)** | 同级渲染曲线跨交无节点 (含 majR×majR 与 majR×medMaj) | CRITICAL | **0** | 无 |
| **P15** | 精确像素穿山/下水 + 站箱内部穿模 (Q3标定, 含Hermite曲线) | CRITICAL | **0** | 无 |
| **S/H** | 矢量车站缺失 或 老城底隐藏现代路 | CRITICAL | **0** | 无 |
| **P3(锐角)** | 同级路口锐角 (<48°) | WARN | **0** | 无 |
| **P3/P11** | 急折 (≥32° / R<62m) 或短距 S 型蛇形反弯 | WARN | **4** | M13, M58, M244, M295 |
| **P6C** | 城外局段 70%–90% 重度平行伴行 (R=120m) | WARN | **0** | 无 |
| **P10** | 等级拓扑倒挂 (majR 断头挂接 secR / 老城低级路) | WARN | **6** | M32, M44, M103, M113, M210 |
| **P13(丁字)** | 同级丁字搭接处主线缺控制节点 (>5m) | WARN | **0** | 无 |
| **P17** | 贯穿主线在 T/三岔路口迎合折弯 (≥12°, 豁免封死单段) | WARN | **18** | M13, M129, M8+M9, M17+M18, M18+M299 |
| **P17C** | 平地可直通却错位 15–108m 拆成双丁字 | WARN | **9** | M59, M84, M124, M133, M135 |
| **P18A** | 折线感 / 多边形折角 + 渲染曲线极端折弯 (Q5标定) | WARN | **33** | M2, M3, M8, M11, M14 |
| **P18B** | 控制点步长失衡 (CV>0.35 或 相邻比>2.8×) | WARN | **0** | 无 |
| **P18C** | 基线健康单弧被拉直退化/反向 (Q2标定: 排除原S弯) | WARN | **13** | M28, M57, M60, M92, M102 |
| **P19A** | 精确 800px 同障碍切向山湖净距摆幅超限 | WARN | **18** | M2, M28, M37, M57, M60 |
| **P19B** | 双重张量场失配 (同时偏离全局THETA与周边街区网格) | WARN | **20** | M32, M35, M40, M74, M108 |
| **P20** | 单路中段 65°–115° 硬拐/急角 (建议拆分) | WARN | **2** | M136, M295 |
| **P21** | 伴铁主干道等距带摆幅超限 (≥45m) | WARN | **14** | M2, M4, M14, M17, M18 |
| **P23** | 前向无阻挡辐射断头 (Q1标定: dot≥0.25 + 精确地形) | WARN | **1** | M111 |
| **P16** | 多中心稀疏度大片可建空白区 (≥18ha) | INFO | **3** | 西, 东, 西 |
| **SecR** | 次干道近主干 3–25m 疑似脱节端点 | INFO | **23** | S10, S29, S33, S42, S44 |
| **豁免·P23** | Q1 已过滤掉头/山湾假阳性 | INFO | **10** | M8, M65, M101, M116, M119 |
| **豁免·P18C** | Q2 已豁免原 S 弯修复路段 | INFO | **2** | M85, M301 |
| **豁免·P4** | Q4 斜交跨铁道口 (38°–50°) | INFO | **0** | 无 |
| **豁免·P6A** | 合法老城门单调直连通道 | INFO | **8** | M169, M241, M244, M272, M282 |
| **豁免·P17** | 终端山/水封死合法单段联通 (如 M180) | INFO | **4** | M112+M114, M119+M120, M181+M184, M237+M238 |
| **豁免·P19B** | 贴合周边真实街区的局部正交道路 | INFO | **30** | M23, M24, M66, M67, M68 |

## 二、重点问题明细（按严重度排序）

### CRITICAL · P4 真贴轨骑行 / 短距二次跨铁 (3 处)
- `{"id": "M36", "ride_len_m": 55.9, "mean_ang_deg": 0.9, "min_dr_m": 15.1, "double_cross": false, "pos": [-297.4, -1389.3]}`
- `{"id": "M71", "ride_len_m": 163.9, "mean_ang_deg": 2.1, "min_dr_m": 9.4, "double_cross": false, "pos": [-1076.6, 1168.2]}`
- `{"id": "M98", "ride_len_m": 90.7, "mean_ang_deg": 11.5, "min_dr_m": 2.0, "double_cross": false, "pos": [1018.4, 113.8]}`

### WARN · P23 前向无阻挡辐射断头 (Q1标定) (1 处)
- `{"id": "M111", "end": "A", "target": "M101", "dist_m": 93.4, "fwd_dot": 0.59, "unobstructed": true, "pos": [1533.6, 268.4]}`

### WARN · P3/P11 急折或 S 型蛇形反弯 (4 处)
- `{"id": "M13", "max_ang_deg": 26.7, "min_R_m": 59.3, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 26.4, "pos": [948.8, 73.2]}`
- `{"id": "M58", "max_ang_deg": 23.1, "min_R_m": 46.1, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 33.7, "pos": [-1194.2, 897.6]}`
- `{"id": "M244", "max_ang_deg": 25.6, "min_R_m": 61.7, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 16.5, "pos": [-568.4, 215.5]}`
- `{"id": "M295", "max_ang_deg": 32.2, "min_R_m": 101.0, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 17.4, "pos": [-1666.0, 515.0]}`

### WARN · P18C 健康单弧被拉直退化 (Q2标定) (13 处)
- `{"id": "M28", "sag_old": 0.172, "sag_new": 0.0631, "base_flips": 0, "base_max_ang": 9.2, "sign_flipped": false}`
- `{"id": "M57", "sag_old": -0.2849, "sag_new": -0.0638, "base_flips": 0, "base_max_ang": 10.7, "sign_flipped": false}`
- `{"id": "M60", "sag_old": 0.4704, "sag_new": 0.2659, "base_flips": 0, "base_max_ang": 11.6, "sign_flipped": false}`
- `{"id": "M92", "sag_old": -0.0475, "sag_new": -0.0132, "base_flips": 1, "base_max_ang": 26.5, "sign_flipped": false}`
- `{"id": "M102", "sag_old": 0.1115, "sag_new": 0.0674, "base_flips": 0, "base_max_ang": 4.7, "sign_flipped": false}`
- `{"id": "M119", "sag_old": 0.0486, "sag_new": -0.001, "base_flips": 0, "base_max_ang": 22.1, "sign_flipped": true}`
- `{"id": "M170", "sag_old": -0.116, "sag_new": -0.0767, "base_flips": 0, "base_max_ang": 14.6, "sign_flipped": false}`
- `{"id": "M171", "sag_old": -0.1241, "sag_new": -0.0445, "base_flips": 0, "base_max_ang": 24.5, "sign_flipped": false}`
- `{"id": "M179", "sag_old": 0.0825, "sag_new": 0.0426, "base_flips": 0, "base_max_ang": 6.4, "sign_flipped": false}`
- `{"id": "M183", "sag_old": -0.1478, "sag_new": 0.0617, "base_flips": 0, "base_max_ang": 11.1, "sign_flipped": true}`
- `{"id": "M224", "sag_old": -0.0768, "sag_new": -0.0516, "base_flips": 0, "base_max_ang": 7.1, "sign_flipped": false}`
- `{"id": "M225", "sag_old": -0.1656, "sag_new": -0.1227, "base_flips": 0, "base_max_ang": 10.4, "sign_flipped": false}`
- `{"id": "M238", "sag_old": 0.0904, "sag_new": 0.0543, "base_flips": 0, "base_max_ang": 13.8, "sign_flipped": false}`

### WARN · P18A 弯曲折线感 (Q5标定) (33 处)
- `{"id": "M2", "facet_pts": 1, "max_ang_deg": 27.3, "rend_max_sub_deg": 9.9, "pos": [-28.3, -1071.7]}`
- `{"id": "M3", "facet_pts": 1, "max_ang_deg": 15.9, "rend_max_sub_deg": 11.9, "pos": [154.0, -1061.2]}`
- `{"id": "M8", "facet_pts": 1, "max_ang_deg": 17.8, "rend_max_sub_deg": 10.0, "pos": [152.3, -1147.1]}`
- `{"id": "M11", "facet_pts": 1, "max_ang_deg": 16.1, "rend_max_sub_deg": 14.8, "pos": [-80.4, -808.9]}`
- `{"id": "M14", "facet_pts": 1, "max_ang_deg": 22.3, "rend_max_sub_deg": 12.7, "pos": [736.8, 102.2]}`
- `{"id": "M17", "facet_pts": 1, "max_ang_deg": 17.4, "rend_max_sub_deg": 13.1, "pos": [995.7, 222.7]}`
- `{"id": "M29", "facet_pts": 1, "max_ang_deg": 19.5, "rend_max_sub_deg": 12.0, "pos": [254.5, -1668.8]}`
- `{"id": "M62", "facet_pts": 1, "max_ang_deg": 17.6, "rend_max_sub_deg": 9.1, "pos": [-1521.3, 717.7]}`
- `{"id": "M76", "facet_pts": 1, "max_ang_deg": 15.9, "rend_max_sub_deg": 15.8, "pos": [-485.3, 772.6]}`
- `{"id": "M80", "facet_pts": 1, "max_ang_deg": 19.4, "rend_max_sub_deg": 11.1, "pos": [480.9, -872.0]}`
- `{"id": "M86", "facet_pts": 2, "max_ang_deg": 21.5, "rend_max_sub_deg": 9.9, "pos": [658.3, -1105.3]}`
- `{"id": "M98", "facet_pts": 1, "max_ang_deg": 26.7, "rend_max_sub_deg": 7.6, "pos": [1124.0, 178.7]}`
- `{"id": "M101", "facet_pts": 1, "max_ang_deg": 25.9, "rend_max_sub_deg": 17.6, "pos": [1410.5, 224.8]}`
- `{"id": "M105", "facet_pts": 1, "max_ang_deg": 19.9, "rend_max_sub_deg": 13.9, "pos": [-349.9, -1207.1]}`
- `{"id": "M116", "facet_pts": 1, "max_ang_deg": 17.7, "rend_max_sub_deg": 12.2, "pos": [1874.2, -306.7]}`
- `{"id": "M122", "facet_pts": 1, "max_ang_deg": 16.6, "rend_max_sub_deg": 15.9, "pos": [1508.9, -676.7]}`
- `{"id": "M123", "facet_pts": 1, "max_ang_deg": 16.4, "rend_max_sub_deg": 16.5, "pos": [1519.8, -534.7]}`
- `{"id": "M130", "facet_pts": 1, "max_ang_deg": 17.2, "rend_max_sub_deg": 10.2, "pos": [832.8, -1438.7]}`
- `{"id": "M133", "facet_pts": 1, "max_ang_deg": 17.0, "rend_max_sub_deg": 14.3, "pos": [1193.8, -1436.6]}`
- `{"id": "M137", "facet_pts": 1, "max_ang_deg": 20.2, "rend_max_sub_deg": 11.8, "pos": [101.5, -1633.2]}`
- `{"id": "M216", "facet_pts": 2, "max_ang_deg": 21.4, "rend_max_sub_deg": 15.5, "pos": [-457.8, 2359.4]}`
- `{"id": "M228", "facet_pts": 1, "max_ang_deg": 17.5, "rend_max_sub_deg": 17.1, "pos": [1595.1, -1356.9]}`
- `{"id": "M240", "facet_pts": 1, "max_ang_deg": 17.6, "rend_max_sub_deg": 6.3, "pos": [-2349.4, 1158.4]}`
- `{"id": "M245", "facet_pts": 1, "max_ang_deg": 19.1, "rend_max_sub_deg": 12.0, "pos": [784.5, -219.0]}`
- `{"id": "M246", "facet_pts": 1, "max_ang_deg": 19.9, "rend_max_sub_deg": 16.5, "pos": [660.5, -129.2]}`

### WARN · P20 单路中段硬拐点 (2 处)
- `{"id": "M136", "max_single_deg": 21.3, "corner_net_deg": 80.0, "pos": [-45.0, -1434.0]}`
- `{"id": "M295", "max_single_deg": 32.2, "corner_net_deg": 79.3, "pos": [-1642.0, 582.0]}`

### WARN · P17 T/三岔路口贯穿主线折弯 (18 处)
- `{"sub": "P17A_单线中段迎合", "host": "M13", "branches": ["M98"], "bend_deg": 26.7, "pos": [948.0, 107.0]}`
- `{"sub": "P17A_单线中段迎合", "host": "M129", "branches": ["S99"], "bend_deg": 13.7, "pos": [843.0, -1304.2]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M8", "M9"], "branches": ["M3"], "bend_deg": 15.1, "pos": [179.8, -1072.1]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M17", "M18"], "branches": ["M13"], "bend_deg": 34.3, "pos": [921.5, 156.5]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M18", "M299"], "branches": ["M251"], "bend_deg": 38.0, "pos": [717.3, 417.5]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M28", "M130"], "branches": ["M132"], "bend_deg": 37.1, "pos": [810.7, -1519.6]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M29", "M136"], "branches": ["M137"], "bend_deg": 20.1, "pos": [135.5, -1595.7]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M39", "M40"], "branches": ["M38"], "bend_deg": 15.8, "pos": [-890.1, -1614.9]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M105", "M108"], "branches": ["M42"], "bend_deg": 23.3, "pos": [-491.6, -1357.7]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M80", "M82"], "branches": ["M81"], "bend_deg": 18.1, "pos": [472.4, -921.2]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M86", "M88"], "branches": ["M81"], "bend_deg": 12.2, "pos": [712.2, -1035.7]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M89", "M90"], "branches": ["M84"], "bend_deg": 14.0, "pos": [436.6, -751.2]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M100", "M102"], "branches": ["M104"], "bend_deg": 16.5, "pos": [1132.7, -98.0]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M111", "M112"], "branches": ["M113"], "bend_deg": 30.9, "pos": [1751.8, 384.8]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M145", "M146"], "branches": ["M141"], "bend_deg": 36.5, "pos": [559.7, 2197.5]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M167", "M168"], "branches": ["M163"], "bend_deg": 14.2, "pos": [-327.0, 659.6]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M261", "M262"], "branches": ["M173"], "bend_deg": 29.4, "pos": [60.7, 896.5]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M271", "M297"], "branches": ["M267"], "bend_deg": 21.8, "pos": [-567.8, -357.6]}`

### WARN · P19A 精确 800px 山湖净距摆幅 (18 处)
- `{"id": "M2", "dmin_m": 8.4, "dmax_m": 100.8, "swing_m": 92.5, "reversals": 0, "parallel": 0.62, "pos": [-28.3, -1071.7]}`
- `{"id": "M28", "dmin_m": 37.5, "dmax_m": 89.0, "swing_m": 51.6, "reversals": 2, "parallel": 0.75, "pos": [616.7, -1616.2]}`
- `{"id": "M37", "dmin_m": 42.7, "dmax_m": 112.7, "swing_m": 70.0, "reversals": 2, "parallel": 0.68, "pos": [-101.4, -1517.9]}`
- `{"id": "M57", "dmin_m": 48.8, "dmax_m": 149.8, "swing_m": 101.0, "reversals": 0, "parallel": 0.58, "pos": [-1337.3, 795.0]}`
- `{"id": "M60", "dmin_m": 23.7, "dmax_m": 149.8, "swing_m": 126.1, "reversals": 0, "parallel": 0.58, "pos": [-1358.8, 934.3]}`
- `{"id": "M119", "dmin_m": 23.7, "dmax_m": 121.9, "swing_m": 98.3, "reversals": 0, "parallel": 0.57, "pos": [2238.1, -299.5]}`
- `{"id": "M127", "dmin_m": 58.6, "dmax_m": 109.2, "swing_m": 50.6, "reversals": 1, "parallel": 0.71, "pos": [534.0, -1168.8]}`
- `{"id": "M145", "dmin_m": 41.9, "dmax_m": 135.0, "swing_m": 93.2, "reversals": 3, "parallel": 0.68, "pos": [500.9, 1860.9]}`
- `{"id": "M179", "dmin_m": 26.5, "dmax_m": 82.5, "swing_m": 56.0, "reversals": 1, "parallel": 0.67, "pos": [1714.8, -992.9]}`
- `{"id": "M183", "dmin_m": 41.9, "dmax_m": 123.7, "swing_m": 81.8, "reversals": 2, "parallel": 0.59, "pos": [2299.0, -1057.4]}`
- `{"id": "M185", "dmin_m": 41.9, "dmax_m": 110.2, "swing_m": 68.3, "reversals": 3, "parallel": 0.66, "pos": [2774.5, -1295.2]}`
- `{"id": "M224", "dmin_m": 11.8, "dmax_m": 117.2, "swing_m": 105.4, "reversals": 3, "parallel": 0.56, "pos": [1549.1, 1574.5]}`
- `{"id": "M225", "dmin_m": 8.4, "dmax_m": 86.2, "swing_m": 77.9, "reversals": 3, "parallel": 0.6, "pos": [1937.2, 1567.7]}`
- `{"id": "M238", "dmin_m": 23.7, "dmax_m": 162.6, "swing_m": 138.9, "reversals": 4, "parallel": 0.66, "pos": [-1875.4, 1126.5]}`
- `{"id": "M283", "dmin_m": 18.7, "dmax_m": 112.4, "swing_m": 93.6, "reversals": 1, "parallel": 0.58, "pos": [-1656.4, 18.4]}`
- `{"id": "M295", "dmin_m": 8.4, "dmax_m": 67.0, "swing_m": 58.6, "reversals": 1, "parallel": 0.79, "pos": [-1666.0, 515.0]}`
- `{"id": "M300", "dmin_m": 50.2, "dmax_m": 169.6, "swing_m": 119.3, "reversals": 1, "parallel": 0.56, "pos": [577.7, 781.7]}`
- `{"id": "M301", "dmin_m": 11.8, "dmax_m": 72.0, "swing_m": 60.2, "reversals": 3, "parallel": 0.78, "pos": [1551.9, 707.5]}`

### WARN · P19B 双重张量场失配 (20 处)
- `{"id": "M32", "err_theta_deg": 25.7, "err_local_grid_deg": 27.8, "local_coh": 1.0, "pos": [-215.9, -2446.4]}`
- `{"id": "M35", "err_theta_deg": 28.1, "err_local_grid_deg": 29.6, "local_coh": 0.6, "pos": [-502.3, -1665.2]}`
- `{"id": "M40", "err_theta_deg": 36.2, "err_local_grid_deg": 35.7, "local_coh": 0.52, "pos": [-809.3, -1540.8]}`
- `{"id": "M74", "err_theta_deg": 34.1, "err_local_grid_deg": 20.3, "local_coh": 0.73, "pos": [-668.2, 646.2]}`
- `{"id": "M108", "err_theta_deg": 18.1, "err_local_grid_deg": 21.9, "local_coh": 0.6, "pos": [-567.3, -1339.5]}`
- `{"id": "M112", "err_theta_deg": 22.3, "err_local_grid_deg": 31.1, "local_coh": 0.99, "pos": [1957.3, 62.2]}`
- `{"id": "M117", "err_theta_deg": 18.9, "err_local_grid_deg": 21.7, "local_coh": 0.82, "pos": [1652.1, -608.8]}`
- `{"id": "M123", "err_theta_deg": 37.5, "err_local_grid_deg": 25.7, "local_coh": 0.48, "pos": [1519.8, -534.7]}`
- `{"id": "M176", "err_theta_deg": 39.9, "err_local_grid_deg": 27.5, "local_coh": 0.42, "pos": [1066.4, -1042.1]}`
- `{"id": "M213", "err_theta_deg": 33.5, "err_local_grid_deg": 22.1, "local_coh": 0.66, "pos": [-845.4, 2035.1]}`
- `{"id": "M214", "err_theta_deg": 32.7, "err_local_grid_deg": 37.2, "local_coh": 0.97, "pos": [-992.8, 2164.1]}`
- `{"id": "M242", "err_theta_deg": 25.0, "err_local_grid_deg": 29.9, "local_coh": 0.72, "pos": [-602.0, 293.0]}`
- `{"id": "M245", "err_theta_deg": 28.3, "err_local_grid_deg": 26.6, "local_coh": 0.58, "pos": [784.5, -219.0]}`
- `{"id": "M246", "err_theta_deg": 31.0, "err_local_grid_deg": 24.6, "local_coh": 0.72, "pos": [660.5, -129.2]}`
- `{"id": "M250", "err_theta_deg": 22.6, "err_local_grid_deg": 20.6, "local_coh": 0.56, "pos": [1636.4, -1479.4]}`
- `{"id": "M259", "err_theta_deg": 28.4, "err_local_grid_deg": 30.0, "local_coh": 0.49, "pos": [360.6, 533.0]}`
- `{"id": "M285", "err_theta_deg": 36.2, "err_local_grid_deg": 21.8, "local_coh": 0.5, "pos": [233.7, -678.6]}`
- `{"id": "M288", "err_theta_deg": 25.4, "err_local_grid_deg": 32.0, "local_coh": 0.46, "pos": [184.6, -754.8]}`
- `{"id": "M291", "err_theta_deg": 35.9, "err_local_grid_deg": 22.5, "local_coh": 0.53, "pos": [-531.4, 26.4]}`
- `{"id": "M302", "err_theta_deg": 28.3, "err_local_grid_deg": 23.9, "local_coh": 0.81, "pos": [-990.5, 1644.8]}`

### WARN · P21 伴铁不等距摆幅 (14 处)
- `{"id": "M2", "min_m": 20.4, "max_m": 69.0, "swing_m": 48.6}`
- `{"id": "M4", "min_m": 93.2, "max_m": 139.0, "swing_m": 45.8}`
- `{"id": "M14", "min_m": 16.1, "max_m": 106.2, "swing_m": 90.1}`
- `{"id": "M17", "min_m": 61.2, "max_m": 134.9, "swing_m": 73.7}`
- `{"id": "M18", "min_m": 51.0, "max_m": 225.8, "swing_m": 174.8}`
- `{"id": "M47", "min_m": 95.6, "max_m": 202.4, "swing_m": 106.7}`
- `{"id": "M51", "min_m": 22.0, "max_m": 74.0, "swing_m": 52.0}`
- `{"id": "M66", "min_m": 23.8, "max_m": 70.3, "swing_m": 46.4}`
- `{"id": "M68", "min_m": 129.0, "max_m": 232.2, "swing_m": 103.2}`
- `{"id": "M100", "min_m": 75.7, "max_m": 192.5, "swing_m": 116.8}`
- `{"id": "M105", "min_m": 86.3, "max_m": 155.7, "swing_m": 69.4}`
- `{"id": "M211", "min_m": 88.1, "max_m": 134.7, "swing_m": 46.6}`
- `{"id": "M244", "min_m": 64.2, "max_m": 120.1, "swing_m": 55.9}`
- `{"id": "M274", "min_m": 115.4, "max_m": 172.0, "swing_m": 56.6}`

### WARN · P10 等级拓扑倒挂 (6 处)
- `{"id": "M32", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M39", "dist_majR_m": 660.7, "pos": [-432.0, -2554.5]}`
- `{"id": "M44", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M231", "dist_majR_m": 295.4, "pos": [-1519.6, -1146.9]}`
- `{"id": "M103", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M100", "dist_majR_m": 135.5, "pos": [1273.1, -88.3]}`
- `{"id": "M113", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M301", "dist_majR_m": 318.3, "pos": [1738.4, 430.7]}`
- `{"id": "M210", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M278", "dist_majR_m": 211.7, "pos": [-841.3, 237.7]}`
- `{"id": "M214", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M47", "dist_majR_m": 188.8, "pos": [-1055.1, 2207.7]}`