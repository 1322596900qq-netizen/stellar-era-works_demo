# 星纪工厂路网 DNA 全量统一审计报告 (`road_vector_editor_v224_standalone.html`)

- 审计引擎：`dna_audit_v1.1`（零 `scipy` 依赖 · 地形引擎：`BASE_IMG_SRC_exact_800x800 (8.38m/px)` · 耗时 `7.9s`）
- 对比基线：`无`
- 路网规模：`majR = 290` 条，`secR = 234` 条（紧贴主干端点 `154` 处）| 连通分量：`1` | 老城接口：`10`
- 宏观质量：张量场误差均值 **`16.85°`**（中位 `13.55°`）| 精确 800px 贴山点（`<35m`）：**`160`** | 总计 **CRITICAL = `4`**，**WARN = `184`**

## 一、全量 DNA 门禁汇总（P0–P23）

| 规则编号 | 检查项（v1.1 标定口径） | 级别 | 命中数 | 典型样本 |
|---|---|---|---:|---|
| **P0** | 零长度退化幽灵道路 (<2m) | CRITICAL | **1** | M294 |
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
| **P3/P11** | 急折 (≥32° / R<62m) 或短距 S 型蛇形反弯 | WARN | **14** | M2, M23, M49, M92, M119 |
| **P6C** | 城外局段 70%–90% 重度平行伴行 (R=120m) | WARN | **0** | 无 |
| **P10** | 等级拓扑倒挂 (majR 断头挂接 secR / 老城低级路) | WARN | **6** | M32, M44, M103, M113, M210 |
| **P13(丁字)** | 同级丁字搭接处主线缺控制节点 (>5m) | WARN | **0** | 无 |
| **P17** | 贯穿主线在 T/三岔路口迎合折弯 (≥12°, 豁免封死单段) | WARN | **21** | M13, M51, M171, M272, M8+M9 |
| **P17C** | 平地可直通却错位 15–108m 拆成双丁字 | WARN | **9** | M59, M84, M124, M133, M135 |
| **P18A** | 折线感 / 多边形折角 + 渲染曲线极端折弯 (Q5标定) | WARN | **40** | M8, M11, M13, M14, M17 |
| **P18B** | 控制点步长失衡 (CV>0.35 或 相邻比>2.8×) | WARN | **33** | M15, M19, M20, M25, M32 |
| **P18C** | 基线健康单弧被拉直退化/反向 (Q2标定: 排除原S弯) | WARN | **0** | 无 |
| **P19A** | 精确 800px 同障碍切向山湖净距摆幅超限 | WARN | **22** | M2, M28, M29, M37, M57 |
| **P19B** | 双重张量场失配 (同时偏离全局THETA与周边街区网格) | WARN | **19** | M32, M35, M40, M58, M74 |
| **P20** | 单路中段 65°–115° 硬拐/急角 (建议拆分) | WARN | **4** | M49, M136, M176, M295 |
| **P21** | 伴铁主干道等距带摆幅超限 (≥45m) | WARN | **14** | M4, M14, M17, M18, M47 |
| **P23** | 前向无阻挡辐射断头 (Q1标定: dot≥0.25 + 精确地形) | WARN | **2** | M111, M119 |
| **P16** | 多中心稀疏度大片可建空白区 (≥18ha) | INFO | **3** | 西, 东, 西 |
| **SecR** | 次干道近主干 3–25m 疑似脱节端点 | INFO | **42** | S3, S8, S10, S11, S29 |
| **豁免·P23** | Q1 已过滤掉头/山湾假阳性 | INFO | **8** | M8, M65, M101, M116, M126 |
| **豁免·P18C** | Q2 已豁免原 S 弯修复路段 | INFO | **0** | 无 |
| **豁免·P4** | Q4 斜交跨铁道口 (38°–50°) | INFO | **0** | 无 |
| **豁免·P6A** | 合法老城门单调直连通道 | INFO | **8** | M169, M241, M244, M272, M282 |
| **豁免·P17** | 终端山/水封死合法单段联通 (如 M180) | INFO | **3** | M112+M114, M119+M120, M181+M184 |
| **豁免·P19B** | 贴合周边真实街区的局部正交道路 | INFO | **29** | M23, M24, M66, M67, M68 |

## 二、重点问题明细（按严重度排序）

### CRITICAL · P4 真贴轨骑行 / 短距二次跨铁 (3 处)
- `{"id": "M36", "ride_len_m": 55.9, "mean_ang_deg": 0.9, "min_dr_m": 15.1, "double_cross": false, "pos": [-297.4, -1389.3]}`
- `{"id": "M71", "ride_len_m": 169.1, "mean_ang_deg": 3.1, "min_dr_m": 9.1, "double_cross": false, "pos": [-1076.5, 1160.9]}`
- `{"id": "M98", "ride_len_m": 90.7, "mean_ang_deg": 11.5, "min_dr_m": 2.0, "double_cross": false, "pos": [1018.4, 113.8]}`

### WARN · P23 前向无阻挡辐射断头 (Q1标定) (2 处)
- `{"id": "M111", "end": "A", "target": "M101", "dist_m": 93.4, "fwd_dot": 0.59, "unobstructed": true, "pos": [1533.6, 268.4]}`
- `{"id": "M119", "end": "B", "target": "M112", "dist_m": 227.6, "fwd_dot": 0.48, "unobstructed": true, "pos": [2219.3, -170.2]}`

### WARN · P3/P11 急折或 S 型蛇形反弯 (14 处)
- `{"id": "M2", "max_ang_deg": 22.5, "min_R_m": 48.7, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 7.3, "pos": [-31.6, -1071.2]}`
- `{"id": "M23", "max_ang_deg": 22.5, "min_R_m": 52.5, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 28.3, "pos": [-239.9, -1834.5]}`
- `{"id": "M49", "max_ang_deg": 53.3, "min_R_m": 43.9, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 13.8, "pos": [-1045.4, 1535.9]}`
- `{"id": "M92", "max_ang_deg": 26.5, "min_R_m": 59.5, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 20.0, "pos": [634.7, -462.8]}`
- `{"id": "M119", "max_ang_deg": 22.1, "min_R_m": 57.6, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 30.7, "pos": [2243.6, -276.0]}`
- `{"id": "M122", "max_ang_deg": 23.3, "min_R_m": 37.4, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 29.2, "pos": [1507.5, -699.8]}`
- `{"id": "M128", "max_ang_deg": 26.3, "min_R_m": 59.8, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 13.2, "pos": [181.7, -969.7]}`
- `{"id": "M174", "max_ang_deg": 44.5, "min_R_m": 8.5, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 22.3, "pos": [208.8, 608.5]}`
- `{"id": "M176", "max_ang_deg": 46.4, "min_R_m": 52.9, "sharp_cnt": 2, "swiggle_cnt": 0, "tensor_err_deg": 28.9, "pos": [976.0, -1084.0]}`
- `{"id": "M244", "max_ang_deg": 25.6, "min_R_m": 61.7, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 16.5, "pos": [-568.4, 215.5]}`
- `{"id": "M248", "max_ang_deg": 31.5, "min_R_m": 49.5, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 29.2, "pos": [471.8, -384.0]}`
- `{"id": "M273", "max_ang_deg": 22.9, "min_R_m": 69.3, "sharp_cnt": 0, "swiggle_cnt": 1, "tensor_err_deg": 10.3, "pos": [-714.0, -391.4]}`
- `{"id": "M291", "max_ang_deg": 30.6, "min_R_m": 51.1, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 37.5, "pos": [-531.3, 26.7]}`
- `{"id": "M295", "max_ang_deg": 32.2, "min_R_m": 101.0, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 17.4, "pos": [-1666.0, 515.0]}`

### WARN · P18A 弯曲折线感 (Q5标定) (40 处)
- `{"id": "M8", "facet_pts": 1, "max_ang_deg": 17.8, "rend_max_sub_deg": 10.0, "pos": [152.3, -1147.1]}`
- `{"id": "M11", "facet_pts": 1, "max_ang_deg": 16.1, "rend_max_sub_deg": 14.8, "pos": [-80.4, -808.9]}`
- `{"id": "M13", "facet_pts": 2, "max_ang_deg": 16.8, "rend_max_sub_deg": 17.4, "pos": [948.0, 107.0]}`
- `{"id": "M14", "facet_pts": 1, "max_ang_deg": 22.3, "rend_max_sub_deg": 12.7, "pos": [736.8, 102.2]}`
- `{"id": "M17", "facet_pts": 1, "max_ang_deg": 17.4, "rend_max_sub_deg": 13.1, "pos": [995.7, 222.7]}`
- `{"id": "M19", "facet_pts": 1, "max_ang_deg": 15.2, "rend_max_sub_deg": 15.3, "pos": [890.0, 315.5]}`
- `{"id": "M32", "facet_pts": 1, "max_ang_deg": 14.1, "rend_max_sub_deg": 13.5, "pos": [-183.7, -2403.0]}`
- `{"id": "M35", "facet_pts": 1, "max_ang_deg": 20.0, "rend_max_sub_deg": 12.9, "pos": [-531.9, -1627.7]}`
- `{"id": "M58", "facet_pts": 1, "max_ang_deg": 19.5, "rend_max_sub_deg": 11.7, "pos": [-1194.2, 897.6]}`
- `{"id": "M62", "facet_pts": 1, "max_ang_deg": 17.6, "rend_max_sub_deg": 9.1, "pos": [-1521.3, 717.7]}`
- `{"id": "M76", "facet_pts": 1, "max_ang_deg": 15.9, "rend_max_sub_deg": 15.8, "pos": [-485.3, 772.6]}`
- `{"id": "M79", "facet_pts": 2, "max_ang_deg": 18.3, "rend_max_sub_deg": 12.0, "pos": [-679.7, 1443.3]}`
- `{"id": "M80", "facet_pts": 1, "max_ang_deg": 19.4, "rend_max_sub_deg": 11.1, "pos": [480.9, -872.0]}`
- `{"id": "M81", "facet_pts": 1, "max_ang_deg": 15.3, "rend_max_sub_deg": 17.1, "pos": [612.6, -972.1]}`
- `{"id": "M85", "facet_pts": 1, "max_ang_deg": 18.8, "rend_max_sub_deg": 8.2, "pos": [670.9, -688.2]}`
- `{"id": "M86", "facet_pts": 2, "max_ang_deg": 21.5, "rend_max_sub_deg": 9.9, "pos": [658.3, -1105.3]}`
- `{"id": "M98", "facet_pts": 1, "max_ang_deg": 26.7, "rend_max_sub_deg": 9.9, "pos": [1132.8, 183.5]}`
- `{"id": "M101", "facet_pts": 1, "max_ang_deg": 25.7, "rend_max_sub_deg": 17.1, "pos": [1390.9, 211.1]}`
- `{"id": "M104", "facet_pts": 1, "max_ang_deg": 24.0, "rend_max_sub_deg": 13.7, "pos": [1050.7, -79.4]}`
- `{"id": "M105", "facet_pts": 1, "max_ang_deg": 19.9, "rend_max_sub_deg": 13.9, "pos": [-349.9, -1207.1]}`
- `{"id": "M116", "facet_pts": 1, "max_ang_deg": 17.7, "rend_max_sub_deg": 12.2, "pos": [1874.2, -306.7]}`
- `{"id": "M123", "facet_pts": 1, "max_ang_deg": 16.4, "rend_max_sub_deg": 16.5, "pos": [1519.8, -534.7]}`
- `{"id": "M133", "facet_pts": 1, "max_ang_deg": 17.0, "rend_max_sub_deg": 14.3, "pos": [1193.8, -1436.6]}`
- `{"id": "M137", "facet_pts": 1, "max_ang_deg": 20.2, "rend_max_sub_deg": 11.8, "pos": [101.5, -1633.2]}`
- `{"id": "M171", "facet_pts": 1, "max_ang_deg": 24.5, "rend_max_sub_deg": 9.0, "pos": [-417.3, 460.0]}`

### WARN · P18B 步长失衡 (33 处)
- `{"id": "M15", "cv": 0.67, "adj_ratio": 2.64, "min_seg_m": 10.8, "max_seg_m": 73.8, "pos": [848.0, -198.1]}`
- `{"id": "M19", "cv": 0.72, "adj_ratio": 3.83, "min_seg_m": 27.9, "max_seg_m": 107.2, "pos": [890.0, 315.5]}`
- `{"id": "M20", "cv": 0.54, "adj_ratio": 3.6, "min_seg_m": 27.9, "max_seg_m": 100.9, "pos": [146.7, -1994.8]}`
- `{"id": "M25", "cv": 0.5, "adj_ratio": 2.92, "min_seg_m": 27.9, "max_seg_m": 81.7, "pos": [6.4, -1802.1]}`
- `{"id": "M32", "cv": 0.77, "adj_ratio": 4.77, "min_seg_m": 25.3, "max_seg_m": 133.5, "pos": [-183.7, -2403.0]}`
- `{"id": "M35", "cv": 0.39, "adj_ratio": 1.52, "min_seg_m": 28.0, "max_seg_m": 70.7, "pos": [-531.9, -1627.7]}`
- `{"id": "M37", "cv": 0.53, "adj_ratio": 3.41, "min_seg_m": 27.9, "max_seg_m": 95.4, "pos": [-70.6, -1528.0]}`
- `{"id": "M42", "cv": 0.45, "adj_ratio": 2.63, "min_seg_m": 28.0, "max_seg_m": 76.6, "pos": [-540.2, -1482.0]}`
- `{"id": "M44", "cv": 0.49, "adj_ratio": 3.26, "min_seg_m": 27.9, "max_seg_m": 91.3, "pos": [-1522.0, -1438.2]}`
- `{"id": "M49", "cv": 0.43, "adj_ratio": 2.76, "min_seg_m": 28.0, "max_seg_m": 77.3, "pos": [-1045.4, 1535.9]}`
- `{"id": "M51", "cv": 0.7, "adj_ratio": 4.05, "min_seg_m": 27.9, "max_seg_m": 113.2, "pos": [-1149.5, 1065.3]}`
- `{"id": "M52", "cv": 0.59, "adj_ratio": 3.2, "min_seg_m": 27.9, "max_seg_m": 89.7, "pos": [-1337.7, 1210.7]}`
- `{"id": "M71", "cv": 0.75, "adj_ratio": 4.05, "min_seg_m": 27.9, "max_seg_m": 113.0, "pos": [-1079.1, 1174.7]}`
- `{"id": "M79", "cv": 0.46, "adj_ratio": 1.33, "min_seg_m": 27.9, "max_seg_m": 81.1, "pos": [-679.7, 1443.3]}`
- `{"id": "M81", "cv": 0.43, "adj_ratio": 2.39, "min_seg_m": 28.0, "max_seg_m": 66.9, "pos": [612.6, -972.1]}`
- `{"id": "M92", "cv": 0.41, "adj_ratio": 1.73, "min_seg_m": 28.0, "max_seg_m": 75.3, "pos": [634.7, -462.8]}`
- `{"id": "M132", "cv": 0.43, "adj_ratio": 2.61, "min_seg_m": 28.0, "max_seg_m": 73.0, "pos": [983.7, -1585.1]}`
- `{"id": "M147", "cv": 0.5, "adj_ratio": 3.6, "min_seg_m": 27.9, "max_seg_m": 100.7, "pos": [-165.5, 2378.9]}`
- `{"id": "M156", "cv": 0.4, "adj_ratio": 2.69, "min_seg_m": 10.4, "max_seg_m": 49.9, "pos": [-435.9, 1858.3]}`
- `{"id": "M158", "cv": 0.5, "adj_ratio": 2.86, "min_seg_m": 27.9, "max_seg_m": 80.1, "pos": [-259.8, 922.1]}`
- `{"id": "M168", "cv": 0.99, "adj_ratio": 5.05, "min_seg_m": 12.1, "max_seg_m": 141.1, "pos": [-150.8, 746.6]}`
- `{"id": "M169", "cv": 0.82, "adj_ratio": 10.21, "min_seg_m": 8.8, "max_seg_m": 89.6, "pos": [-207.8, 495.0]}`
- `{"id": "M171", "cv": 0.4, "adj_ratio": 1.61, "min_seg_m": 27.9, "max_seg_m": 70.2, "pos": [-417.3, 460.0]}`
- `{"id": "M173", "cv": 0.36, "adj_ratio": 2.26, "min_seg_m": 28.0, "max_seg_m": 63.3, "pos": [-12.6, 842.1]}`
- `{"id": "M174", "cv": 0.45, "adj_ratio": 2.66, "min_seg_m": 6.9, "max_seg_m": 18.4, "pos": [208.8, 608.5]}`

### WARN · P20 单路中段硬拐点 (4 处)
- `{"id": "M49", "max_single_deg": 53.3, "corner_net_deg": 71.6, "pos": [-1045.4, 1535.9]}`
- `{"id": "M136", "max_single_deg": 21.3, "corner_net_deg": 80.0, "pos": [-45.0, -1434.0]}`
- `{"id": "M176", "max_single_deg": 46.4, "corner_net_deg": 129.7, "pos": [976.0, -1084.0]}`
- `{"id": "M295", "max_single_deg": 32.2, "corner_net_deg": 79.3, "pos": [-1642.0, 582.0]}`

### WARN · P17 T/三岔路口贯穿主线折弯 (21 处)
- `{"sub": "P17A_单线中段迎合", "host": "M13", "branches": ["M98"], "bend_deg": 15.3, "pos": [948.0, 107.0]}`
- `{"sub": "P17A_单线中段迎合", "host": "M51", "branches": ["S101"], "bend_deg": 13.5, "pos": [-1146.5, 1037.4]}`
- `{"sub": "P17A_单线中段迎合", "host": "M171", "branches": ["S186"], "bend_deg": 24.5, "pos": [-386.0, 413.5]}`
- `{"sub": "P17A_单线中段迎合", "host": "M272", "branches": ["S117"], "bend_deg": 13.0, "pos": [-324.5, -534.6]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M8", "M9"], "branches": ["M3"], "bend_deg": 15.1, "pos": [179.8, -1072.1]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M13", "M19"], "branches": ["M18"], "bend_deg": 12.8, "pos": [921.5, 156.5]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M17", "M18"], "branches": ["M13"], "bend_deg": 34.3, "pos": [921.5, 156.5]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M18", "M299"], "branches": ["M251"], "bend_deg": 12.7, "pos": [717.3, 417.5]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M29", "M136"], "branches": ["M137"], "bend_deg": 22.1, "pos": [135.5, -1595.7]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M39", "M40"], "branches": ["M38"], "bend_deg": 15.8, "pos": [-890.1, -1614.9]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M105", "M108"], "branches": ["M42"], "bend_deg": 23.3, "pos": [-491.6, -1357.7]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M80", "M82"], "branches": ["M81"], "bend_deg": 18.1, "pos": [472.4, -921.2]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M86", "M88"], "branches": ["M81"], "bend_deg": 12.2, "pos": [712.2, -1035.7]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M89", "M90"], "branches": ["M84"], "bend_deg": 14.0, "pos": [436.6, -751.2]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M111", "M112"], "branches": ["M113"], "bend_deg": 14.9, "pos": [1751.8, 384.8]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M129", "M130"], "branches": ["M131"], "bend_deg": 28.8, "pos": [854.1, -1329.0]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M167", "M168"], "branches": ["M163"], "bend_deg": 14.1, "pos": [-327.0, 659.6]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M261", "M262"], "branches": ["M173"], "bend_deg": 29.4, "pos": [60.7, 896.5]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M225", "M226"], "branches": ["M222"], "bend_deg": 32.9, "pos": [2143.6, 1500.0]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M271", "M297"], "branches": ["M267"], "bend_deg": 21.8, "pos": [-567.8, -357.6]}`
- `{"sub": "P17B_三岔贯穿偏折", "trunk": ["M277", "M298"], "branches": ["M273"], "bend_deg": 27.2, "pos": [-782.1, -397.2]}`

### WARN · P19A 精确 800px 山湖净距摆幅 (22 处)
- `{"id": "M2", "dmin_m": 8.4, "dmax_m": 107.3, "swing_m": 98.9, "reversals": 0, "parallel": 0.6, "pos": [-31.6, -1071.2]}`
- `{"id": "M28", "dmin_m": 50.9, "dmax_m": 108.9, "swing_m": 57.9, "reversals": 1, "parallel": 0.82, "pos": [646.0, -1654.9]}`
- `{"id": "M29", "dmin_m": 8.4, "dmax_m": 58.6, "swing_m": 50.2, "reversals": 1, "parallel": 0.74, "pos": [255.4, -1660.4]}`
- `{"id": "M37", "dmin_m": 42.7, "dmax_m": 112.7, "swing_m": 70.0, "reversals": 2, "parallel": 0.69, "pos": [-70.6, -1528.0]}`
- `{"id": "M57", "dmin_m": 59.2, "dmax_m": 149.8, "swing_m": 90.6, "reversals": 0, "parallel": 0.73, "pos": [-1309.0, 732.6]}`
- `{"id": "M60", "dmin_m": 35.5, "dmax_m": 149.8, "swing_m": 114.3, "reversals": 0, "parallel": 0.75, "pos": [-1399.8, 987.9]}`
- `{"id": "M102", "dmin_m": 53.0, "dmax_m": 125.6, "swing_m": 72.7, "reversals": 1, "parallel": 0.58, "pos": [1147.5, -263.9]}`
- `{"id": "M119", "dmin_m": 16.8, "dmax_m": 121.9, "swing_m": 105.2, "reversals": 0, "parallel": 0.63, "pos": [2243.6, -276.0]}`
- `{"id": "M127", "dmin_m": 58.6, "dmax_m": 113.9, "swing_m": 55.3, "reversals": 1, "parallel": 0.73, "pos": [530.7, -1165.2]}`
- `{"id": "M145", "dmin_m": 59.2, "dmax_m": 144.1, "swing_m": 84.9, "reversals": 2, "parallel": 0.76, "pos": [476.9, 1878.8]}`
- `{"id": "M176", "dmin_m": 23.7, "dmax_m": 106.6, "swing_m": 82.9, "reversals": 2, "parallel": 0.59, "pos": [976.0, -1084.0]}`
- `{"id": "M179", "dmin_m": 8.4, "dmax_m": 117.5, "swing_m": 109.2, "reversals": 1, "parallel": 0.58, "pos": [1717.4, -1015.3]}`
- `{"id": "M183", "dmin_m": 67.0, "dmax_m": 177.7, "swing_m": 110.7, "reversals": 1, "parallel": 0.66, "pos": [2327.1, -960.0]}`
- `{"id": "M185", "dmin_m": 41.9, "dmax_m": 110.2, "swing_m": 68.3, "reversals": 3, "parallel": 0.74, "pos": [2768.7, -1293.6]}`
- `{"id": "M224", "dmin_m": 11.8, "dmax_m": 108.9, "swing_m": 97.0, "reversals": 3, "parallel": 0.59, "pos": [1548.6, 1566.2]}`
- `{"id": "M225", "dmin_m": 26.5, "dmax_m": 92.1, "swing_m": 65.6, "reversals": 2, "parallel": 0.68, "pos": [1954.5, 1583.3]}`
- `{"id": "M238", "dmin_m": 30.2, "dmax_m": 162.6, "swing_m": 132.4, "reversals": 4, "parallel": 0.69, "pos": [-1876.4, 1109.1]}`
- `{"id": "M277", "dmin_m": 67.0, "dmax_m": 112.4, "swing_m": 45.4, "reversals": 1, "parallel": 0.79, "pos": [-782.1, -225.2]}`
- `{"id": "M295", "dmin_m": 8.4, "dmax_m": 67.0, "swing_m": 58.6, "reversals": 1, "parallel": 0.79, "pos": [-1666.0, 515.0]}`
- `{"id": "M299", "dmin_m": 16.8, "dmax_m": 185.0, "swing_m": 168.3, "reversals": 3, "parallel": 0.63, "pos": [862.9, 922.7]}`
- `{"id": "M300", "dmin_m": 83.8, "dmax_m": 167.5, "swing_m": 83.8, "reversals": 3, "parallel": 0.65, "pos": [725.2, 740.8]}`
- `{"id": "M301", "dmin_m": 11.8, "dmax_m": 69.1, "swing_m": 57.2, "reversals": 3, "parallel": 0.81, "pos": [1587.8, 709.1]}`

### WARN · P19B 双重张量场失配 (19 处)
- `{"id": "M32", "err_theta_deg": 26.2, "err_local_grid_deg": 27.5, "local_coh": 0.99, "pos": [-183.7, -2403.0]}`
- `{"id": "M35", "err_theta_deg": 25.3, "err_local_grid_deg": 29.4, "local_coh": 0.6, "pos": [-531.9, -1627.7]}`
- `{"id": "M40", "err_theta_deg": 36.2, "err_local_grid_deg": 35.7, "local_coh": 0.52, "pos": [-809.3, -1540.8]}`
- `{"id": "M58", "err_theta_deg": 34.3, "err_local_grid_deg": 22.4, "local_coh": 0.44, "pos": [-1194.2, 897.6]}`
- `{"id": "M74", "err_theta_deg": 34.1, "err_local_grid_deg": 20.3, "local_coh": 0.73, "pos": [-668.2, 646.2]}`
- `{"id": "M108", "err_theta_deg": 18.1, "err_local_grid_deg": 21.9, "local_coh": 0.6, "pos": [-567.3, -1339.5]}`
- `{"id": "M117", "err_theta_deg": 18.9, "err_local_grid_deg": 21.7, "local_coh": 0.82, "pos": [1652.1, -608.8]}`
- `{"id": "M123", "err_theta_deg": 37.5, "err_local_grid_deg": 25.7, "local_coh": 0.48, "pos": [1519.8, -534.7]}`
- `{"id": "M213", "err_theta_deg": 33.5, "err_local_grid_deg": 22.1, "local_coh": 0.66, "pos": [-845.4, 2035.1]}`
- `{"id": "M214", "err_theta_deg": 32.7, "err_local_grid_deg": 37.2, "local_coh": 0.97, "pos": [-992.8, 2164.1]}`
- `{"id": "M242", "err_theta_deg": 25.0, "err_local_grid_deg": 29.9, "local_coh": 0.72, "pos": [-602.0, 293.0]}`
- `{"id": "M245", "err_theta_deg": 28.3, "err_local_grid_deg": 26.6, "local_coh": 0.59, "pos": [784.5, -219.0]}`
- `{"id": "M246", "err_theta_deg": 31.0, "err_local_grid_deg": 24.6, "local_coh": 0.72, "pos": [660.5, -129.2]}`
- `{"id": "M250", "err_theta_deg": 22.6, "err_local_grid_deg": 20.6, "local_coh": 0.56, "pos": [1636.4, -1479.4]}`
- `{"id": "M259", "err_theta_deg": 29.5, "err_local_grid_deg": 31.1, "local_coh": 0.49, "pos": [360.6, 533.0]}`
- `{"id": "M285", "err_theta_deg": 36.2, "err_local_grid_deg": 22.0, "local_coh": 0.51, "pos": [233.7, -678.6]}`
- `{"id": "M288", "err_theta_deg": 25.4, "err_local_grid_deg": 32.1, "local_coh": 0.46, "pos": [184.6, -754.8]}`
- `{"id": "M291", "err_theta_deg": 36.9, "err_local_grid_deg": 22.4, "local_coh": 0.54, "pos": [-531.3, 26.7]}`
- `{"id": "M299", "err_theta_deg": 18.8, "err_local_grid_deg": 23.4, "local_coh": 0.73, "pos": [862.9, 922.7]}`

### WARN · P21 伴铁不等距摆幅 (14 处)
- `{"id": "M4", "min_m": 93.2, "max_m": 139.0, "swing_m": 45.8}`
- `{"id": "M14", "min_m": 16.1, "max_m": 106.2, "swing_m": 90.1}`
- `{"id": "M17", "min_m": 61.2, "max_m": 134.9, "swing_m": 73.7}`
- `{"id": "M18", "min_m": 51.0, "max_m": 225.8, "swing_m": 174.8}`
- `{"id": "M47", "min_m": 95.6, "max_m": 202.4, "swing_m": 106.7}`
- `{"id": "M49", "min_m": 44.6, "max_m": 102.7, "swing_m": 58.1}`
- `{"id": "M51", "min_m": 25.8, "max_m": 75.7, "swing_m": 49.9}`
- `{"id": "M66", "min_m": 23.8, "max_m": 70.3, "swing_m": 46.4}`
- `{"id": "M68", "min_m": 129.0, "max_m": 232.2, "swing_m": 103.2}`
- `{"id": "M100", "min_m": 75.7, "max_m": 192.5, "swing_m": 116.8}`
- `{"id": "M105", "min_m": 86.3, "max_m": 155.7, "swing_m": 69.4}`
- `{"id": "M211", "min_m": 87.6, "max_m": 134.4, "swing_m": 46.9}`
- `{"id": "M244", "min_m": 64.2, "max_m": 120.1, "swing_m": 55.9}`
- `{"id": "M274", "min_m": 115.4, "max_m": 172.0, "swing_m": 56.6}`

### WARN · P10 等级拓扑倒挂 (6 处)
- `{"id": "M32", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M39", "dist_majR_m": 660.7, "pos": [-432.0, -2554.5]}`
- `{"id": "M44", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M231", "dist_majR_m": 295.4, "pos": [-1519.6, -1146.9]}`
- `{"id": "M103", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M100", "dist_majR_m": 135.5, "pos": [1273.1, -88.3]}`
- `{"id": "M113", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M301", "dist_majR_m": 306.9, "pos": [1738.4, 430.7]}`
- `{"id": "M210", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M278", "dist_majR_m": 211.7, "pos": [-841.3, 237.7]}`
- `{"id": "M214", "end": "B", "sub": "现代次干挂接", "nearest_majR": "M47", "dist_majR_m": 188.8, "pos": [-1055.1, 2207.7]}`