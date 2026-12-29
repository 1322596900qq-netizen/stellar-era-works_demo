# 星纪工厂路网 DNA 全量统一审计报告 (`road_vector_editor_v229_standalone.html`)

- 审计引擎：`dna_audit_v1.1`（零 `scipy` 依赖 · 地形引擎：`BASE_IMG_SRC_exact_800x800 (8.38m/px)` · 耗时 `8.35s`）
- 对比基线：`road_vector_editor_v225_standalone.html`
- 路网规模：`majR = 292` 条，`secR = 234` 条（紧贴主干端点 `178` 处）| 连通分量：`1` | 老城接口：`10`
- 宏观质量：张量场误差均值 **`16.96°`**（中位 `13.82°`）| 精确 800px 贴山点（`<35m`）：**`120`** | 总计 **CRITICAL = `15`**，**WARN = `167`**

## 一、全量 DNA 门禁汇总（P0–P23）

| 规则编号 | 检查项（v1.1 标定口径） | 级别 | 命中数 | 典型样本 |
|---|---|---|---:|---|
| **P0** | 零长度退化幽灵道路 (<2m) | CRITICAL | **0** | 无 |
| **P1** | 老城主干出口未接 (严检 <=2.0m) | CRITICAL | **0** | 无 |
| **P3(回折)** | 极端回折/微刺发卡弯 (≥100° 或 ≥65°&R<10m) | CRITICAL | **3** | M244, M246, M289 |
| **P4** | 真贴轨骑行 (Q4标定: ≥40m&<38° / 非跨铁≥30m / 短距二次跨铁) | CRITICAL | **1** | M2 |
| **P5** | 游离孤岛断网分量 | CRITICAL | **0** | 无 |
| **P6A** | 现代主干侵入老城 z0Ring (豁免单调合法城门通道) | CRITICAL | **0** | 无 |
| **P6B** | 城外局段 ≥90% 贴身平行重叠 (R=120m, d≤24m) | CRITICAL | **3** | M96, M58, M280 |
| **P9** | 近距无阻挡断连 (≤85m 精确地形/铁路无障碍) | CRITICAL | **2** | M59, M278 |
| **P13(十字)** | 同级渲染曲线跨交无节点 (含 majR×majR 与 majR×medMaj) | CRITICAL | **2** | M280×M292, M257×老城主干#24 |
| **P15** | 精确像素穿山/下水 + 站箱内部穿模 (Q3标定, 含Hermite曲线) | CRITICAL | **4** | M14, M36, M100, M299 |
| **S/H** | 矢量车站缺失 或 老城底隐藏现代路 | CRITICAL | **0** | 无 |
| **P3(锐角)** | 同级路口锐角 (<48°) | WARN | **5** | M14×M257, M19×M96, M51×M55, M88×M303, M280×M292 |
| **P3/P11** | 急折 (≥32° / R<62m) 或短距 S 型蛇形反弯 | WARN | **18** | M2, M13, M14, M19, M55 |
| **P6C** | 城外局段 70%–90% 重度平行伴行 (R=120m) | WARN | **5** | M136, M49, M302, M95, M277 |
| **P10** | 等级拓扑倒挂 (majR 断头挂接 secR / 老城低级路) | WARN | **5** | M103, M113, M126, M214, M239 |
| **P13(丁字)** | 同级丁字搭接处主线缺控制节点 (>5m) | WARN | **1** | M93 |
| **P17** | 贯穿主线在 T/三岔路口迎合折弯 (≥12°, 豁免封死单段) | WARN | **33** | M88, M288, M2+M3, M4+M10, M13+M104 |
| **P17C** | 平地可直通却错位 15–108m 拆成双丁字 | WARN | **7** | M84, M124, M135, M137, M137 |
| **P18A** | 折线感 / 多边形折角 + 渲染曲线极端折弯 (Q5标定) | WARN | **7** | M37, M57, M80, M98, M136 |
| **P18B** | 控制点步长失衡 (CV>0.35 或 相邻比>2.8×) | WARN | **7** | M55, M88, M241, M244, M246 |
| **P18C** | 基线健康单弧被拉直退化/反向 (Q2标定: 排除原S弯) | WARN | **7** | M3, M70, M136, M246, M257 |
| **P19A** | 精确 800px 同障碍切向山湖净距摆幅超限 | WARN | **21** | M2, M32, M37, M57, M60 |
| **P19B** | 双重张量场失配 (同时偏离全局THETA与周边街区网格) | WARN | **29** | M2, M18, M32, M35, M40 |
| **P20** | 单路中段 65°–115° 硬拐/急角 (建议拆分) | WARN | **7** | M2, M136, M244, M246, M289 |
| **P21** | 伴铁主干道等距带摆幅超限 (≥45m) | WARN | **12** | M5, M14, M17, M18, M47 |
| **P23** | 前向无阻挡辐射断头 (Q1标定: dot≥0.25 + 精确地形) | WARN | **3** | M59, M207, M278 |
| **P16** | 多中心稀疏度大片可建空白区 (≥18ha) | INFO | **3** | 西, 东, 西 |
| **SecR** | 次干道近主干 3–25m 疑似脱节端点 | INFO | **17** | S10, S17, S39, S42, S44 |
| **豁免·P23** | Q1 已过滤掉头/山湾假阳性 | INFO | **11** | M8, M65, M116, M119, M123 |
| **豁免·P18C** | Q2 已豁免原 S 弯修复路段 | INFO | **2** | M14, M295 |
| **豁免·P4** | Q4 斜交跨铁道口 (38°–50°) | INFO | **1** | M98 |
| **豁免·P6A** | 合法老城门单调直连通道 | INFO | **8** | M169, M241, M244, M272, M282 |
| **豁免·P17** | 终端山/水封死合法单段联通 (如 M180) | INFO | **11** | M14+M15, M45+M230, M48+M51, M95+M301, M100+M101 |
| **豁免·P19B** | 贴合周边真实街区的局部正交道路 | INFO | **21** | M23, M24, M67, M68, M70 |

## 二、重点问题明细（按严重度排序）

### CRITICAL · P15 精确像素穿山/下水与撞站箱体 (4 处)
- `{"id": "M14", "types": ["撞站箱体"], "len_m": 51.2, "pos": [581.6, 199.7]}`
- `{"id": "M36", "types": ["穿山/压山体"], "len_m": 54.6, "pos": [-225.3, -1286.5]}`
- `{"id": "M100", "types": ["穿山/压山体"], "len_m": 37.0, "pos": [1152.6, 37.0]}`
- `{"id": "M299", "types": ["穿山/压山体"], "len_m": 66.0, "pos": [950.3, 1286.7]}`

### CRITICAL · P3 极端回折与微刺发卡弯 (3 处)
- `{"id": "M244", "vidx": 2, "angle_deg": 117.0, "R_m": 6.2, "seg_lens_m": [45.9, 20.3], "pos": [-565.1, 244.0]}`
- `{"id": "M246", "vidx": 3, "angle_deg": 71.3, "R_m": 1.5, "seg_lens_m": [20.4, 2.1], "pos": [650.1, -123.3]}`
- `{"id": "M289", "vidx": 6, "angle_deg": 164.6, "R_m": 0.2, "seg_lens_m": [21.1, 2.4], "pos": [312.6, 804.1]}`

### CRITICAL · P4 真贴轨骑行 / 短距二次跨铁 (1 处)
- `{"id": "M2", "ride_len_m": 108.8, "mean_ang_deg": 35.4, "min_dr_m": 1.0, "double_cross": true, "pos": [-38.8, -1044.4]}`

### CRITICAL · P6B 城外 ≥90% 贴身平行重叠 (3 处)
- `{"id": "M96", "vs": "M19", "run_len_m": 54, "min_dist_m": 0.3, "max_ov_pct": 100, "pos": [887.8, 369.0]}`
- `{"id": "M58", "vs": "M51", "run_len_m": 91, "min_dist_m": 23.5, "max_ov_pct": 90, "pos": [-1169.8, 888.6]}`
- `{"id": "M280", "vs": "M292", "run_len_m": 37, "min_dist_m": 0.4, "max_ov_pct": 100, "pos": [-561.4, -47.5]}`

### CRITICAL · P9 近距无阻挡断连 (2 处)
- `{"id": "M59", "end": "A", "target": "M51", "dist_m": 13.2, "fwd_dot": 1.0, "unobstructed": true, "pos": [-1110.0, 844.6]}`
- `{"id": "M278", "end": "B", "target": "M291", "dist_m": 45.9, "fwd_dot": 0.93, "unobstructed": true, "pos": [-578.2, 34.1]}`

### CRITICAL · P13 同级跨交无共享节点 (2 处)
- `{"roadA": "M280", "roadB": "M292", "dNodeA_m": 9.9, "dNodeB_m": 3.6, "pos": [-580.5, -55.3]}`
- `{"roadA": "M257", "roadB": "老城主干#24", "dNodeA_m": 6.4, "dNodeB_m": 6.4, "pos": [527.0, 198.2]}`

### WARN · P3 同级路口锐角 (<48°) (5 处)
- `{"kind": "end-end", "roadA": "M14", "roadB": "M257", "angle_deg": 44.8, "pos": [523.9, 192.5]}`
- `{"kind": "end-end", "roadA": "M19", "roadB": "M96", "angle_deg": 2.8, "pos": [868.1, 386.4]}`
- `{"kind": "end-end", "roadA": "M51", "roadB": "M55", "angle_deg": 21.9, "pos": [-1123.2, 844.6]}`
- `{"kind": "end-end", "roadA": "M88", "roadB": "M303", "angle_deg": 37.5, "pos": [940.7, -936.6]}`
- `{"kind": "end-end", "roadA": "M280", "roadB": "M292", "angle_deg": 3.3, "pos": [-544.1, -41.1]}`

### WARN · P13 丁字搭接主线缺节点 (1 处)
- `{"guest": "M5", "host": "M93", "dHost_m": 9.8, "pos": [320.3, -732.7]}`

### WARN · P23 前向无阻挡辐射断头 (Q1标定) (3 处)
- `{"id": "M59", "end": "A", "target": "M51", "dist_m": 13.2, "fwd_dot": 1.0, "unobstructed": true, "pos": [-1110.0, 844.6]}`
- `{"id": "M207", "end": "B", "target": "M299", "dist_m": 98.3, "fwd_dot": 0.36, "unobstructed": true, "pos": [882.4, 1431.0]}`
- `{"id": "M278", "end": "B", "target": "M291", "dist_m": 45.9, "fwd_dot": 0.93, "unobstructed": true, "pos": [-578.2, 34.1]}`

### WARN · P3/P11 急折或 S 型蛇形反弯 (18 处)
- `{"id": "M2", "max_ang_deg": 87.3, "min_R_m": 17.5, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 21.0, "pos": [-55.4, -1039.3]}`
- `{"id": "M13", "max_ang_deg": 26.7, "min_R_m": 59.3, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 26.4, "pos": [948.8, 73.2]}`
- `{"id": "M14", "max_ang_deg": 30.3, "min_R_m": 39.8, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 10.1, "pos": [703.8, 96.9]}`
- `{"id": "M19", "max_ang_deg": 39.8, "min_R_m": 44.9, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 27.6, "pos": [898.9, 294.3]}`
- `{"id": "M55", "max_ang_deg": 58.0, "min_R_m": 7.3, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 27.8, "pos": [-1129.2, 850.0]}`
- `{"id": "M88", "max_ang_deg": 32.3, "min_R_m": 8.8, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 33.3, "pos": [849.3, -978.4]}`
- `{"id": "M95", "max_ang_deg": 20.7, "min_R_m": 68.3, "sharp_cnt": 0, "swiggle_cnt": 1, "tensor_err_deg": 11.0, "pos": [1149.3, 321.6]}`
- `{"id": "M177", "max_ang_deg": 24.6, "min_R_m": 49.0, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 16.4, "pos": [1288.4, -1012.3]}`
- `{"id": "M179", "max_ang_deg": 29.3, "min_R_m": 43.1, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 18.4, "pos": [1719.3, -1007.0]}`
- `{"id": "M244", "max_ang_deg": 117.0, "min_R_m": 6.2, "sharp_cnt": 3, "swiggle_cnt": 3, "tensor_err_deg": 24.8, "pos": [-561.3, 224.1]}`
- `{"id": "M246", "max_ang_deg": 71.3, "min_R_m": 1.5, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 34.7, "pos": [670.0, -127.8]}`
- `{"id": "M257", "max_ang_deg": 52.3, "min_R_m": 26.1, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 22.6, "pos": [504.6, 297.0]}`
- `{"id": "M262", "max_ang_deg": 27.3, "min_R_m": 52.1, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 10.2, "pos": [190.7, 830.4]}`
- `{"id": "M267", "max_ang_deg": 25.1, "min_R_m": 51.5, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 9.9, "pos": [-576.0, -426.3]}`
- `{"id": "M289", "max_ang_deg": 164.6, "min_R_m": 0.2, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 6.6, "pos": [308.1, 762.2]}`
- `{"id": "M291", "max_ang_deg": 83.7, "min_R_m": 13.9, "sharp_cnt": 2, "swiggle_cnt": 2, "tensor_err_deg": 29.4, "pos": [-532.0, 19.8]}`
- `{"id": "M292", "max_ang_deg": 75.4, "min_R_m": 12.5, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 11.1, "pos": [-580.5, -133.2]}`
- `{"id": "M295", "max_ang_deg": 39.5, "min_R_m": 75.1, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 17.2, "pos": [-1632.8, 505.2]}`

### WARN · P18C 健康单弧被拉直退化 (Q2标定) (7 处)
- `{"id": "M3", "sag_old": -0.0606, "sag_new": -0.0311, "base_flips": 0, "base_max_ang": 15.9, "sign_flipped": false}`
- `{"id": "M70", "sag_old": 0.0487, "sag_new": 0.0213, "base_flips": 0, "base_max_ang": 9.4, "sign_flipped": false}`
- `{"id": "M136", "sag_old": 0.3258, "sag_new": 0.2487, "base_flips": 0, "base_max_ang": 21.3, "sign_flipped": false}`
- `{"id": "M246", "sag_old": -0.0413, "sag_new": 0.0319, "base_flips": 1, "base_max_ang": 19.9, "sign_flipped": true}`
- `{"id": "M257", "sag_old": 0.0694, "sag_new": -0.119, "base_flips": 0, "base_max_ang": 17.5, "sign_flipped": true}`
- `{"id": "M259", "sag_old": -0.1005, "sag_new": 0.0196, "base_flips": 1, "base_max_ang": 13.5, "sign_flipped": true}`
- `{"id": "M277", "sag_old": -0.0811, "sag_new": -0.057, "base_flips": 0, "base_max_ang": 5.1, "sign_flipped": false}`

### WARN · P18A 弯曲折线感 (Q5标定) (7 处)
- `{"id": "M37", "facet_pts": 1, "max_ang_deg": 15.8, "rend_max_sub_deg": 12.3, "pos": [-76.0, -1535.7]}`
- `{"id": "M57", "facet_pts": 1, "max_ang_deg": 16.5, "rend_max_sub_deg": 15.6, "pos": [-1332.4, 789.6]}`
- `{"id": "M80", "facet_pts": 1, "max_ang_deg": 19.4, "rend_max_sub_deg": 11.1, "pos": [480.9, -872.0]}`
- `{"id": "M98", "facet_pts": 1, "max_ang_deg": 25.6, "rend_max_sub_deg": 13.1, "pos": [1120.5, 184.0]}`
- `{"id": "M136", "facet_pts": 1, "max_ang_deg": 21.9, "rend_max_sub_deg": 17.3, "pos": [-18.0, -1468.9]}`
- `{"id": "M211", "facet_pts": 1, "max_ang_deg": 20.2, "rend_max_sub_deg": 15.9, "pos": [-1053.3, 1898.3]}`
- `{"id": "M301", "facet_pts": 1, "max_ang_deg": 15.9, "rend_max_sub_deg": 10.7, "pos": [1563.4, 692.2]}`

### WARN · P18B 步长失衡 (7 处)
- `{"id": "M55", "cv": 0.38, "adj_ratio": 2.74, "min_seg_m": 8.1, "max_seg_m": 22.2, "pos": [-1129.2, 850.0]}`
- `{"id": "M88", "cv": 0.33, "adj_ratio": 6.09, "min_seg_m": 5.1, "max_seg_m": 39.0, "pos": [849.3, -978.4]}`
- `{"id": "M241", "cv": 0.37, "adj_ratio": 2.29, "min_seg_m": 18.8, "max_seg_m": 53.5, "pos": [-532.2, 302.5]}`
- `{"id": "M244", "cv": 0.4, "adj_ratio": 2.27, "min_seg_m": 20.3, "max_seg_m": 45.9, "pos": [-561.3, 224.1]}`
- `{"id": "M246", "cv": 0.5, "adj_ratio": 9.67, "min_seg_m": 2.1, "max_seg_m": 20.5, "pos": [670.0, -127.8]}`
- `{"id": "M289", "cv": 0.38, "adj_ratio": 8.68, "min_seg_m": 2.4, "max_seg_m": 26.6, "pos": [308.1, 762.2]}`
- `{"id": "M296", "cv": 0.83, "adj_ratio": 10.47, "min_seg_m": 4.2, "max_seg_m": 43.9, "pos": [1244.8, 357.9]}`

### WARN · P20 单路中段硬拐点 (7 处)
- `{"id": "M2", "max_single_deg": 87.3, "corner_net_deg": 87.3, "pos": [-55.4, -1039.3]}`
- `{"id": "M136", "max_single_deg": 21.9, "corner_net_deg": 74.2, "pos": [-80.8, -1452.3]}`
- `{"id": "M244", "max_single_deg": 117.0, "corner_net_deg": 117.0, "pos": [-561.3, 224.1]}`
- `{"id": "M246", "max_single_deg": 71.3, "corner_net_deg": 71.5, "pos": [650.1, -123.3]}`
- `{"id": "M289", "max_single_deg": 164.6, "corner_net_deg": 164.6, "pos": [312.6, 804.1]}`
- `{"id": "M291", "max_single_deg": 83.7, "corner_net_deg": 83.7, "pos": [-563.3, -16.1]}`
- `{"id": "M292", "max_single_deg": 75.4, "corner_net_deg": 75.4, "pos": [-579.5, -51.9]}`

### WARN · P17 T/三岔路口贯穿主线折弯 (33 处)
- `{"sub": "P17A_单线中段迎合", "host": "M88", "branches": ["M303"], "bend_deg": 32.3, "pos": [937.8, -940.8]}`
- `{"sub": "P17A_单线中段迎合", "host": "M288", "branches": ["S205"], "bend_deg": 13.4, "pos": [196.5, -750.8]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M2", "M3"], "branches": ["M1"], "bend_deg": 15.7, "pos": [99.8, -1045.9]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M4", "M10"], "branches": ["M11"], "bend_deg": 20.0, "pos": [-81.0, -898.9]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M13", "M104"], "branches": ["M12"], "bend_deg": 31.5, "pos": [949.6, -28.2]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M13", "M19"], "branches": ["M18"], "bend_deg": 15.1, "pos": [921.5, 156.5]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M15", "M91"], "branches": ["M245"], "bend_deg": 16.7, "pos": [845.1, -236.8]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M17", "M95"], "branches": ["M96"], "bend_deg": 24.1, "pos": [1038.4, 258.8]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M18", "M299"], "branches": ["M251"], "bend_deg": 18.8, "pos": [717.3, 417.5]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M32", "M33"], "branches": ["M24"], "bend_deg": 20.0, "pos": [-34.3, -2288.4]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M28", "M130"], "branches": ["M132"], "bend_deg": 23.6, "pos": [810.7, -1519.6]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M39", "M40"], "branches": ["M38"], "bend_deg": 22.2, "pos": [-890.1, -1614.9]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M35", "M41"], "branches": ["M42"], "bend_deg": 25.9, "pos": [-582.2, -1602.2]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M105", "M108"], "branches": ["M42"], "bend_deg": 17.8, "pos": [-491.6, -1357.7]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M47", "M48"], "branches": ["M46"], "bend_deg": 16.3, "pos": [-1180.0, 1426.8]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M74", "M76"], "branches": ["M72"], "bend_deg": 12.5, "pos": [-606.3, 702.8]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M78", "M212"], "branches": ["M211"], "bend_deg": 34.7, "pos": [-955.2, 1630.6]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M80", "M82"], "branches": ["M81"], "bend_deg": 18.2, "pos": [472.4, -921.2]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M86", "M88"], "branches": ["M81"], "bend_deg": 14.0, "pos": [712.2, -1035.7]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M89", "M90"], "branches": ["M84"], "bend_deg": 20.6, "pos": [436.6, -751.2]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M103", "M104"], "branches": ["M100"], "bend_deg": 18.0, "pos": [1132.7, -98.0]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M111", "M112"], "branches": ["M113"], "bend_deg": 25.7, "pos": [1755.1, 392.0]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M122", "M123"], "branches": ["M121"], "bend_deg": 14.7, "pos": [1512.8, -617.3]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M179", "M183"], "branches": ["M124"], "bend_deg": 23.0, "pos": [2048.1, -975.8]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M145", "M146"], "branches": ["M141"], "bend_deg": 34.9, "pos": [559.7, 2197.5]}`

### WARN · P19A 精确 800px 山湖净距摆幅 (21 处)
- `{"id": "M2", "dmin_m": 8.4, "dmax_m": 100.8, "swing_m": 92.5, "reversals": 0, "parallel": 0.57, "pos": [-55.4, -1039.3]}`
- `{"id": "M32", "dmin_m": 109.2, "dmax_m": 218.4, "swing_m": 109.2, "reversals": 2, "parallel": 0.69, "pos": [-221.5, -2434.6]}`
- `{"id": "M37", "dmin_m": 42.7, "dmax_m": 117.2, "swing_m": 74.5, "reversals": 2, "parallel": 0.67, "pos": [-76.0, -1535.7]}`
- `{"id": "M57", "dmin_m": 53.6, "dmax_m": 149.8, "swing_m": 96.2, "reversals": 0, "parallel": 0.62, "pos": [-1332.4, 789.6]}`
- `{"id": "M60", "dmin_m": 34.5, "dmax_m": 149.8, "swing_m": 115.3, "reversals": 0, "parallel": 0.62, "pos": [-1358.1, 942.1]}`
- `{"id": "M95", "dmin_m": 18.7, "dmax_m": 65.4, "swing_m": 46.7, "reversals": 1, "parallel": 0.67, "pos": [1149.3, 321.6]}`
- `{"id": "M119", "dmin_m": 37.5, "dmax_m": 121.9, "swing_m": 84.5, "reversals": 0, "parallel": 0.58, "pos": [2238.2, -302.4]}`
- `{"id": "M127", "dmin_m": 58.6, "dmax_m": 113.9, "swing_m": 55.3, "reversals": 1, "parallel": 0.71, "pos": [534.4, -1167.6]}`
- `{"id": "M145", "dmin_m": 45.1, "dmax_m": 135.0, "swing_m": 89.9, "reversals": 3, "parallel": 0.69, "pos": [510.1, 1874.9]}`
- `{"id": "M146", "dmin_m": 41.9, "dmax_m": 89.0, "swing_m": 47.2, "reversals": 2, "parallel": 0.76, "pos": [764.4, 2242.0]}`
- `{"id": "M179", "dmin_m": 18.7, "dmax_m": 100.8, "swing_m": 82.1, "reversals": 1, "parallel": 0.65, "pos": [1719.3, -1007.0]}`
- `{"id": "M183", "dmin_m": 41.9, "dmax_m": 123.7, "swing_m": 81.8, "reversals": 2, "parallel": 0.61, "pos": [2301.2, -1053.2]}`
- `{"id": "M185", "dmin_m": 41.9, "dmax_m": 110.2, "swing_m": 68.3, "reversals": 3, "parallel": 0.68, "pos": [2771.7, -1294.2]}`
- `{"id": "M225", "dmin_m": 8.4, "dmax_m": 92.1, "swing_m": 83.8, "reversals": 3, "parallel": 0.6, "pos": [1943.8, 1585.6]}`
- `{"id": "M226", "dmin_m": 23.7, "dmax_m": 75.4, "swing_m": 51.7, "reversals": 2, "parallel": 0.77, "pos": [2004.9, 1254.7]}`
- `{"id": "M238", "dmin_m": 25.1, "dmax_m": 162.6, "swing_m": 137.5, "reversals": 4, "parallel": 0.67, "pos": [-1887.8, 1121.8]}`
- `{"id": "M262", "dmin_m": 26.5, "dmax_m": 75.4, "swing_m": 48.9, "reversals": 1, "parallel": 0.75, "pos": [190.7, 830.4]}`
- `{"id": "M283", "dmin_m": 18.7, "dmax_m": 107.3, "swing_m": 88.5, "reversals": 1, "parallel": 0.59, "pos": [-1639.8, 34.5]}`
- `{"id": "M299", "dmin_m": 41.9, "dmax_m": 185.0, "swing_m": 143.1, "reversals": 2, "parallel": 0.6, "pos": [915.7, 1023.0]}`
- `{"id": "M300", "dmin_m": 50.2, "dmax_m": 162.6, "swing_m": 112.4, "reversals": 1, "parallel": 0.56, "pos": [590.3, 779.6]}`
- `{"id": "M301", "dmin_m": 18.7, "dmax_m": 79.5, "swing_m": 60.7, "reversals": 3, "parallel": 0.8, "pos": [1563.4, 692.2]}`

### WARN · P19B 双重张量场失配 (29 处)
- `{"id": "M2", "err_theta_deg": 21.3, "err_local_grid_deg": 29.2, "local_coh": 0.47, "pos": [-55.4, -1039.3]}`
- `{"id": "M18", "err_theta_deg": 19.3, "err_local_grid_deg": 26.5, "local_coh": 0.56, "pos": [742.6, 248.2]}`
- `{"id": "M32", "err_theta_deg": 22.7, "err_local_grid_deg": 30.6, "local_coh": 1.0, "pos": [-221.5, -2434.6]}`
- `{"id": "M35", "err_theta_deg": 27.0, "err_local_grid_deg": 28.3, "local_coh": 0.59, "pos": [-511.8, -1657.3]}`
- `{"id": "M40", "err_theta_deg": 37.2, "err_local_grid_deg": 35.4, "local_coh": 0.52, "pos": [-816.1, -1544.2]}`
- `{"id": "M41", "err_theta_deg": 18.3, "err_local_grid_deg": 23.4, "local_coh": 0.51, "pos": [-680.2, -1576.9]}`
- `{"id": "M74", "err_theta_deg": 30.1, "err_local_grid_deg": 20.2, "local_coh": 0.73, "pos": [-678.1, 635.3]}`
- `{"id": "M78", "err_theta_deg": 22.6, "err_local_grid_deg": 23.1, "local_coh": 0.78, "pos": [-966.8, 1486.2]}`
- `{"id": "M108", "err_theta_deg": 19.3, "err_local_grid_deg": 21.2, "local_coh": 0.59, "pos": [-560.4, -1343.9]}`
- `{"id": "M112", "err_theta_deg": 19.6, "err_local_grid_deg": 23.7, "local_coh": 0.9, "pos": [1931.4, 31.9]}`
- `{"id": "M117", "err_theta_deg": 18.9, "err_local_grid_deg": 24.8, "local_coh": 0.85, "pos": [1652.0, -607.5]}`
- `{"id": "M123", "err_theta_deg": 35.2, "err_local_grid_deg": 27.5, "local_coh": 0.52, "pos": [1516.6, -558.9]}`
- `{"id": "M176", "err_theta_deg": 40.6, "err_local_grid_deg": 27.3, "local_coh": 0.45, "pos": [1066.6, -1042.6]}`
- `{"id": "M213", "err_theta_deg": 33.6, "err_local_grid_deg": 22.1, "local_coh": 0.66, "pos": [-844.8, 2034.7]}`
- `{"id": "M214", "err_theta_deg": 33.1, "err_local_grid_deg": 37.8, "local_coh": 0.96, "pos": [-992.9, 2163.9]}`
- `{"id": "M227", "err_theta_deg": 21.6, "err_local_grid_deg": 20.2, "local_coh": 0.58, "pos": [1347.8, -1352.8]}`
- `{"id": "M242", "err_theta_deg": 23.9, "err_local_grid_deg": 31.1, "local_coh": 0.7, "pos": [-604.0, 277.5]}`
- `{"id": "M244", "err_theta_deg": 26.0, "err_local_grid_deg": 29.3, "local_coh": 0.7, "pos": [-561.3, 224.1]}`
- `{"id": "M245", "err_theta_deg": 25.3, "err_local_grid_deg": 20.5, "local_coh": 0.59, "pos": [760.2, -212.6]}`
- `{"id": "M246", "err_theta_deg": 33.6, "err_local_grid_deg": 27.4, "local_coh": 0.72, "pos": [670.0, -127.8]}`
- `{"id": "M250", "err_theta_deg": 24.9, "err_local_grid_deg": 22.6, "local_coh": 0.63, "pos": [1616.7, -1491.0]}`
- `{"id": "M257", "err_theta_deg": 21.8, "err_local_grid_deg": 20.3, "local_coh": 0.58, "pos": [504.6, 297.0]}`
- `{"id": "M259", "err_theta_deg": 38.7, "err_local_grid_deg": 35.7, "local_coh": 0.51, "pos": [372.6, 563.4]}`
- `{"id": "M261", "err_theta_deg": 18.6, "err_local_grid_deg": 26.9, "local_coh": 0.5, "pos": [32.7, 931.6]}`
- `{"id": "M270", "err_theta_deg": 22.4, "err_local_grid_deg": 20.8, "local_coh": 0.7, "pos": [-598.2, -278.1]}`

### WARN · P21 伴铁不等距摆幅 (12 处)
- `{"id": "M5", "min_m": 60.4, "max_m": 151.9, "swing_m": 91.5}`
- `{"id": "M14", "min_m": 25.5, "max_m": 113.2, "swing_m": 87.7}`
- `{"id": "M17", "min_m": 58.0, "max_m": 132.9, "swing_m": 74.8}`
- `{"id": "M18", "min_m": 55.6, "max_m": 227.9, "swing_m": 172.3}`
- `{"id": "M47", "min_m": 98.8, "max_m": 252.3, "swing_m": 153.5}`
- `{"id": "M68", "min_m": 129.0, "max_m": 232.2, "swing_m": 103.2}`
- `{"id": "M78", "min_m": 107.0, "max_m": 213.6, "swing_m": 106.6}`
- `{"id": "M100", "min_m": 78.2, "max_m": 190.4, "swing_m": 112.2}`
- `{"id": "M105", "min_m": 88.3, "max_m": 167.5, "swing_m": 79.2}`
- `{"id": "M211", "min_m": 32.6, "max_m": 135.1, "swing_m": 102.5}`
- `{"id": "M274", "min_m": 105.0, "max_m": 170.7, "swing_m": 65.7}`
- `{"id": "M278", "min_m": 36.3, "max_m": 104.1, "swing_m": 67.8}`

### WARN · P10 等级拓扑倒挂 (5 处)
- `{"id": "M103", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M97", "dist_majR_m": 267.0, "pos": [1239.4, -90.0]}`
- `{"id": "M113", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M101", "dist_majR_m": 264.1, "pos": [1742.9, 421.7]}`
- `{"id": "M126", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M121", "dist_majR_m": 88.1, "pos": [1309.8, -364.8]}`
- `{"id": "M214", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M211", "dist_majR_m": 140.2, "pos": [-1052.6, 2207.7]}`
- `{"id": "M239", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M238", "dist_majR_m": 277.0, "pos": [-2258.6, 822.3]}`