# 星纪工厂路网 DNA 全量检测报告 (`road_vector_editor_v229_standalone.html`)

- 检测标准：`dna_audit_v1.0` | 对比基线：`road_vector_editor_v226_standalone.html`
- 路网规模：`majR = 292` 条，`secR = 234` 条 | 连通分量：`1` | 老城接口：`15`
- 张量场顺应度（P12）：均值 **`16.96°`**，中位 **`13.82°`** | 贴山点（`<35m`）：**`72`**

## 一、全量 DNA 门禁汇总（P1–P23）

| 规则编号 | 检查项 | 级别 | 当前命中数 | 典型样本 / 说明 |
|---|---|---|---:|---|
| **P15** | 扎入山体/水体地形（高精度 EDT≤2.5m，豁免老城门） | CRITICAL | **2** | M244, M299 |
| **P4** | 非跨铁贴轨骑行（<16m 沿轨） | CRITICAL | **7** | M1, M2, M12, M30, M46 |
| **P6A** | 现代主干深入老城 z0Ring 内部（>18m） | CRITICAL | **1** | M282 |
| **P5** | 游离孤岛断网分量 | CRITICAL | **0** | 无 |
| **P13** | 同级 majR 跨交无共享节点 | CRITICAL | **1** | M280 |
| **P23** | 辐射相交(<240m)且无阻挡断头 | CRITICAL | **22** | M8, M59, M65, M103, M113 |
| **P3/P11** | 急折(≥32° / R<62m) 或短距 S 型蛇形反弯 | WARN | **18** | M2, M13, M14, M19, M55 |
| **P18A** | 弯曲折线感 / 多边形折角（缺样条平滑） | WARN | **7** | M37, M57, M80, M98, M136 |
| **P18B** | 对比基线弧度被拉直退化（<78% 弧矢） | WARN | **17** | M3, M8, M14, M58, M70 |
| **P20** | 单路中段 65°–115° 硬拐点（建议拆两条） | WARN | **5** | M2, M244, M246, M291, M292 |
| **P17** | 贯穿主线在 T 型路口迎合折弯（≥15°） | WARN | **5** | M37, M88, M211, M246, M289 |
| **P21** | 伴铁主干道等距带摆幅超限（≥45m） | WARN | **12** | M5, M14, M17, M18, M47 |
| **P10** | 层级倒挂（majR 断头挂在 secR 上） | WARN | **7** | M44, M103, M113, M126, M207 |
| **P23(总)** | 全部辐射相交(<240m)断头（含临湖/山湾阻挡） | INFO | **23** | M8, M47, M59, M65, M103 |

## 二、重点问题明细（供人工与反重力复核）

### P15 扎入地形（严格口径） (2 处)
- `{"id": "M244", "samples": 1, "min_edt_m": 0.0, "pos": [-560, 242]}`
- `{"id": "M299", "samples": 15, "min_edt_m": 0.0, "pos": [950, 1282]}`

### P4 贴轨骑行 (7 处)
- `{"id": "M1", "segs": 1, "min_dr_m": 4.5, "pos": [71, -978]}`
- `{"id": "M2", "segs": 3, "min_dr_m": 1.0, "pos": [-39, -1044]}`
- `{"id": "M12", "segs": 1, "min_dr_m": 2.4, "pos": [913, -49]}`
- `{"id": "M30", "segs": 1, "min_dr_m": 3.7, "pos": [-435, -1765]}`
- `{"id": "M46", "segs": 1, "min_dr_m": 5.9, "pos": [-1082, 1427]}`
- `{"id": "M59", "segs": 1, "min_dr_m": 5.6, "pos": [-1096, 845]}`
- `{"id": "M98", "segs": 1, "min_dr_m": 3.9, "pos": [1018, 114]}`

### P13 同级跨交无节点 (1 处)
- `{"roadA": "M280", "roadB": "M292", "pos": [-578, -54]}`

### P23 无阻挡辐射相交断头 (22 处)
- `{"id": "M8", "end": "B", "target": "M7", "dist_m": 97.8, "unobstructed": true, "pos": [151, -1166]}`
- `{"id": "M59", "end": "A", "target": "M51", "dist_m": 13.2, "unobstructed": true, "pos": [-1110, 845]}`
- `{"id": "M65", "end": "B", "target": "M69", "dist_m": 209.8, "unobstructed": true, "pos": [-1012, 542]}`
- `{"id": "M103", "end": "B", "target": "M102", "dist_m": 106.9, "unobstructed": true, "pos": [1239, -90]}`
- `{"id": "M113", "end": "B", "target": "M111", "dist_m": 29.9, "unobstructed": true, "pos": [1743, 422]}`
- `{"id": "M116", "end": "B", "target": "M112", "dist_m": 102.5, "unobstructed": true, "pos": [1874, -264]}`
- `{"id": "M119", "end": "B", "target": "M112", "dist_m": 218.7, "unobstructed": true, "pos": [2202, -180]}`
- `{"id": "M122", "end": "B", "target": "M121", "dist_m": 117.6, "unobstructed": true, "pos": [1496, -734]}`
- `{"id": "M123", "end": "B", "target": "M121", "dist_m": 86.4, "unobstructed": true, "pos": [1512, -530]}`
- `{"id": "M125", "end": "B", "target": "M121", "dist_m": 168.0, "unobstructed": true, "pos": [1102, -516]}`
- `{"id": "M126", "end": "B", "target": "M121", "dist_m": 88.1, "unobstructed": true, "pos": [1310, -365]}`
- `{"id": "M139", "end": "A", "target": "M141", "dist_m": 215.8, "unobstructed": true, "pos": [432, 2618]}`
- `{"id": "M186", "end": "B", "target": "M185", "dist_m": 111.8, "unobstructed": true, "pos": [2675, -1020]}`
- `{"id": "M198", "end": "B", "target": "M197", "dist_m": 222.3, "unobstructed": true, "pos": [1908, -2435]}`
- `{"id": "M200", "end": "B", "target": "M193", "dist_m": 194.3, "unobstructed": true, "pos": [1697, -2524]}`
- `{"id": "M204", "end": "B", "target": "M219", "dist_m": 196.0, "unobstructed": true, "pos": [1219, 1597]}`
- `{"id": "M207", "end": "B", "target": "M299", "dist_m": 98.3, "unobstructed": true, "pos": [882, 1431]}`
- `{"id": "M210", "end": "B", "target": "M242", "dist_m": 228.2, "unobstructed": true, "pos": [-835, 246]}`
- `{"id": "M214", "end": "B", "target": "M211", "dist_m": 140.2, "unobstructed": true, "pos": [-1053, 2208]}`
- `{"id": "M237", "end": "A", "target": "M240", "dist_m": 139.8, "unobstructed": true, "pos": [-2506, 1126]}`
- `{"id": "M240", "end": "B", "target": "M238", "dist_m": 128.6, "unobstructed": true, "pos": [-2330, 1222]}`
- `{"id": "M278", "end": "B", "target": "M291", "dist_m": 45.9, "unobstructed": true, "pos": [-578, 34]}`

### P3/P11 急折或 S 型蛇形反弯 (18 处)
- `{"id": "M2", "max_ang_deg": 87.3, "min_R_m": 17.5, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 21.0, "pos": [-55, -1039]}`
- `{"id": "M13", "max_ang_deg": 26.7, "min_R_m": 59.3, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 26.4, "pos": [949, 73]}`
- `{"id": "M14", "max_ang_deg": 30.3, "min_R_m": 39.8, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 10.1, "pos": [704, 97]}`
- `{"id": "M19", "max_ang_deg": 39.8, "min_R_m": 44.9, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 27.6, "pos": [899, 294]}`
- `{"id": "M55", "max_ang_deg": 58.0, "min_R_m": 7.3, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 27.8, "pos": [-1129, 850]}`
- `{"id": "M88", "max_ang_deg": 32.3, "min_R_m": 8.8, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 33.3, "pos": [849, -978]}`
- `{"id": "M95", "max_ang_deg": 20.7, "min_R_m": 68.3, "sharp_cnt": 0, "swiggle_cnt": 1, "tensor_err_deg": 11.0, "pos": [1149, 322]}`
- `{"id": "M177", "max_ang_deg": 24.6, "min_R_m": 49.0, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 16.4, "pos": [1288, -1012]}`
- `{"id": "M179", "max_ang_deg": 29.3, "min_R_m": 43.1, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 18.4, "pos": [1719, -1007]}`
- `{"id": "M244", "max_ang_deg": 117.0, "min_R_m": 6.2, "sharp_cnt": 3, "swiggle_cnt": 3, "tensor_err_deg": 24.8, "pos": [-561, 224]}`
- `{"id": "M246", "max_ang_deg": 71.3, "min_R_m": 1.5, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 34.7, "pos": [670, -128]}`
- `{"id": "M257", "max_ang_deg": 52.3, "min_R_m": 26.1, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 22.6, "pos": [505, 297]}`
- `{"id": "M262", "max_ang_deg": 27.3, "min_R_m": 52.1, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 10.2, "pos": [191, 830]}`
- `{"id": "M267", "max_ang_deg": 25.1, "min_R_m": 51.5, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 9.9, "pos": [-576, -426]}`
- `{"id": "M289", "max_ang_deg": 164.6, "min_R_m": 0.2, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 6.6, "pos": [308, 762]}`
- `{"id": "M291", "max_ang_deg": 83.7, "min_R_m": 13.9, "sharp_cnt": 2, "swiggle_cnt": 2, "tensor_err_deg": 29.4, "pos": [-532, 20]}`
- `{"id": "M292", "max_ang_deg": 75.4, "min_R_m": 12.5, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 11.1, "pos": [-580, -133]}`
- `{"id": "M295", "max_ang_deg": 39.5, "min_R_m": 75.1, "sharp_cnt": 1, "swiggle_cnt": 0, "tensor_err_deg": 17.2, "pos": [-1633, 505]}`

### P18A 弯曲折线感 (7 处)
- `{"id": "M37", "facet_pts": 1, "max_ang_deg": 15.8, "pos": [-76, -1536]}`
- `{"id": "M57", "facet_pts": 1, "max_ang_deg": 16.5, "pos": [-1332, 790]}`
- `{"id": "M80", "facet_pts": 1, "max_ang_deg": 19.4, "pos": [481, -872]}`
- `{"id": "M98", "facet_pts": 1, "max_ang_deg": 25.6, "pos": [1120, 184]}`
- `{"id": "M136", "facet_pts": 1, "max_ang_deg": 21.9, "pos": [-18, -1469]}`
- `{"id": "M211", "facet_pts": 1, "max_ang_deg": 20.2, "pos": [-1053, 1898]}`
- `{"id": "M301", "facet_pts": 1, "max_ang_deg": 15.9, "pos": [1563, 692]}`

### P17 T 型路口主线迎合折弯 (5 处)
- `{"host": "M37", "branch": "M136", "bend_deg": 15.8, "pos": [-179, -1500]}`
- `{"host": "M88", "branch": "M303", "bend_deg": 32.3, "pos": [938, -941]}`
- `{"host": "M211", "branch": "M302", "bend_deg": 20.2, "pos": [-965, 1661]}`
- `{"host": "M246", "branch": "M293", "bend_deg": 71.3, "pos": [650, -123]}`
- `{"host": "M289", "branch": "M262", "bend_deg": 164.6, "pos": [313, 804]}`

### P21 伴铁不等距 (12 处)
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

### P10 层级倒挂 (7 处)
- `{"id": "M44", "end": "B", "nearest_majR": "M231", "dist_majR_m": 293.9, "pos": [-1518, -1153]}`
- `{"id": "M103", "end": "B", "nearest_majR": "M102", "dist_majR_m": 106.9, "pos": [1239, -90]}`
- `{"id": "M113", "end": "B", "nearest_majR": "M111", "dist_majR_m": 29.9, "pos": [1743, 422]}`
- `{"id": "M126", "end": "B", "nearest_majR": "M121", "dist_majR_m": 88.1, "pos": [1310, -365]}`
- `{"id": "M207", "end": "B", "nearest_majR": "M299", "dist_majR_m": 98.3, "pos": [882, 1431]}`
- `{"id": "M214", "end": "B", "nearest_majR": "M211", "dist_majR_m": 140.2, "pos": [-1053, 2208]}`
- `{"id": "M239", "end": "B", "nearest_majR": "M238", "dist_majR_m": 277.0, "pos": [-2259, 822]}`