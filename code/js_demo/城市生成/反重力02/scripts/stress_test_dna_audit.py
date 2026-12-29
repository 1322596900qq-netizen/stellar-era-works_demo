#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
星纪工厂 DNA 统一审计引擎 (`dna_full_audit.py` v1.1) 压测与对抗校验套件
================================================================================
长期保留脚本 (`scripts/stress_test_dna_audit.py`)，用于对统一 DNA 检测引擎进行三维度压力测试：
  A. 三版本真实地图回归对标 (V2.24 -> V2.25 -> V2.29) + 幂等确定性验证
  B. 22 项合成故障注入与误报陷阱对抗压测 (16 项真缺陷 100% 召回 + 6 项假阳性陷阱 0% 误报)
  C. 2x 路网规模性能压测 (~584 条 majR / ~468 条 secR / >6000 顶点)

用法：
    python scripts/stress_test_dna_audit.py [--out-json <path>]
"""

import argparse
import copy
import json
import math
import os
import sys
import time

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
sys.path.insert(0, SCRIPT_DIR)

import dna_full_audit as dna


def make_road(rid, ctrl, tier="majR"):
    return {"id": rid, "tier": tier, "ctrl": [list(p) for p in ctrl], "modified": True}


def run_synthetic_stress_suite(base_md, base_arr):
    """以真实 V2.25 地图为洁净底盘，逐项注入 16 类真缺陷与 6 类误报陷阱，精确校验 delta。"""
    pre_terr = dna.build_exact_terrain_field(base_md, base_arr)
    # 预先跑一次不含 P16 的洁净基准（复用 800x800 精确地形场，加速 22 项单测）
    ref = dna.run_full_dna_audit_data(
        copy.deepcopy(base_md), base_arr=base_arr, html_text="MAP_DATA.stations",
        target_name="clean_v225", baseline_md=base_md, baseline_name="clean_v225",
        run_p16=False, precomputed_terrain=pre_terr
    )
    ref_c = ref["counts"]

    def eval_case(mod_md, mod_base_md=None):
        res = dna.run_full_dna_audit_data(
            mod_md, base_arr=base_arr, html_text="MAP_DATA.stations",
            target_name="injected", baseline_md=(mod_base_md if mod_base_md is not None else base_md),
            baseline_name="baseline", run_p16=False, precomputed_terrain=pre_terr
        )
        return res["counts"], res["findings"]

    # 工具：找一段干净开阔平地与铁路线段供精准注入
    rails = [rl["pts"] if isinstance(rl, dict) else rl for rl in base_md.get("rails", [])]
    # 选用北向笔直铁路段 (约 x=-830, y=600..1200)
    rail_seg = None
    for rp in rails:
        for i in range(len(rp) - 1):
            a, b = rp[i], rp[i + 1]
            if math.hypot(b[0] - a[0], b[1] - a[1]) >= 25.0 and a[1] > 500 and a[1] < 1200:
                rail_seg = (a, b)
                break
        if rail_seg:
            break
    if rail_seg is None:
        rail_seg = (rails[0][0], rails[0][1])

    # 选用一条已有的长且健康的平滑弯曲道路用于 P6B / P18C / P13 注入
    maj_list = [r for r in base_md["roads"] if r["tier"] == "majR" and len(r["ctrl"]) >= 6]
    healthy_arc = None
    for r in maj_list:
        s0, ch0 = dna.poly_signed_sagitta(r["ctrl"])
        angs, _ = dna.vertex_turn_stats(r["ctrl"])
        fl = dna.count_sign_flips(angs, 8.0)
        mx = max((abs(a[1]) for a in angs), default=0.0)
        if ch0 >= 200.0 and abs(s0) >= 0.08 and fl == 0 and mx < 22.0:
            healthy_arc = r
            break

    # 选一条位于开阔平地、远离铁路与山体、法向 200m 无其他主干干扰的宿主道路供 P9/P13/P23 精准注入
    host_road, hr_i, hmid, hnx, hny = None, 0, None, 0.0, 1.0
    for r in maj_list:
        if dna.poly_len(r["ctrl"]) < 200.0:
            continue
        ci = len(r["ctrl"]) // 2
        a, b = r["ctrl"][ci], r["ctrl"][ci + 1]
        mid = [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])]
        dx, dy = b[0] - a[0], b[1] - a[1]
        hl = math.hypot(dx, dy) or 1.0
        for sgn in (1.0, -1.0):
            nx, ny = -dy / hl * sgn, dx / hl * sgn
            p35 = [mid[0] + nx * 35.0, mid[1] + ny * 35.0]
            p190 = [mid[0] + nx * 190.0, mid[1] + ny * 190.0]
            if all(pre_terr["sample_sdf_full"](mid[0] + nx * d, mid[1] + ny * d)[0] > 80.0 for d in (20, 60, 100, 150, 190)):
                if all(dna.pt_to_poly(p35, rp)[0] > 120.0 and dna.pt_to_poly(p190, rp)[0] > 120.0 for rp in rails):
                    d_o35 = min(dna.pt_to_poly(p35, o["ctrl"])[0] for o in maj_list if o["id"] != r["id"])
                    d_o190 = min(dna.pt_to_poly(p190, o["ctrl"])[0] for o in maj_list if o["id"] != r["id"])
                    if d_o35 > 60.0 and d_o190 > 210.0:
                        host_road, hr_i, hmid, hnx, hny = r, ci, mid, nx, ny
                        break
        if host_road is not None:
            break
    ha, hb = host_road["ctrl"][hr_i], host_road["ctrl"][hr_i + 1]

    # 选东站 PE 矩形用于 Q3 撞站 & 站前广场测试
    pe_rect = base_md["stations"][1]["rect"]
    pe_cx = sum(p[0] for p in pe_rect) / 4.0
    pe_cy = sum(p[1] for p in pe_rect) / 4.0
    # 沿 PE 长边方向穿过中心 vs 站外广场
    e01x, e01y = pe_rect[1][0] - pe_rect[0][0], pe_rect[1][1] - pe_rect[0][1]
    e01l = math.hypot(e01x, e01y) or 1.0
    ux_pe, uy_pe = e01x / e01l, e01y / e01l
    nx_pe, ny_pe = -uy_pe, ux_pe

    results = []

    def record(case_id, category, desc, passed, detail):
        results.append({
            "id": case_id, "category": category, "desc": desc,
            "passed": bool(passed), "detail": detail
        })

    # === 16 项真缺陷注入 (True Positive Recall Tests) ===
    # TP01: P0 零长度幽灵路
    m = copy.deepcopy(base_md)
    m["roads"].append(make_road("M_INJ_ZERO", [[1000.0, 1000.0], [1000.3, 1000.2]]))
    c, _ = eval_case(m)
    d = c.get("P0_zero_len_ghost", 0) - ref_c.get("P0_zero_len_ghost", 0)
    record("TP01", "TP_Recall", "P0 零长度退化幽灵道路 (0.36m)", d == 1, f"delta={d}")

    # TP02: P1 老城出口断开 10m
    m = copy.deepcopy(base_md)
    ex0 = m["exits"][0]
    for r in m["roads"]:
        if r["tier"] == "majR":
            if dna.dist(r["ctrl"][0], ex0) <= 3.0:
                v = dna.dir_out(r["ctrl"], True)
                r["ctrl"][0] = [r["ctrl"][0][0] + v[0] * 12.0, r["ctrl"][0][1] + v[1] * 12.0]
            if dna.dist(r["ctrl"][-1], ex0) <= 3.0:
                v = dna.dir_out(r["ctrl"], False)
                r["ctrl"][-1] = [r["ctrl"][-1][0] + v[0] * 12.0, r["ctrl"][-1][1] + v[1] * 12.0]
    c, _ = eval_case(m)
    d = c.get("P1_med_exit_unlinked", 0) - ref_c.get("P1_med_exit_unlinked", 0)
    record("TP02", "TP_Recall", "P1 老城主干出口缩回 12m 断连", d >= 1, f"delta={d}")

    # TP03: P3 2.2m 165° 微刺回折（复刻 V2.29 M289 故障模式）
    m = copy.deepcopy(base_md)
    m["roads"].append(make_road("M_INJ_SPIKE", [[900, 900], [930, 900], [960, 900], [958.0, 900.6]]))
    c, _ = eval_case(m)
    d1 = c.get("P3_micro_foldback_hairpin", 0) - ref_c.get("P3_micro_foldback_hairpin", 0)
    d2 = c.get("P3_P11_sharp_or_swiggle", 0) - ref_c.get("P3_P11_sharp_or_swiggle", 0)
    record("TP03", "TP_Recall", "P3 2.1m 163° 回折微刺 (复刻 M289 模式)", d1 == 1 and d2 >= 1, f"fold_delta={d1}, sharp_delta={d2}")

    # TP04: P3 路口锐角 15°
    m = copy.deepcopy(base_md)
    ep = host_road["ctrl"][0]
    vd = dna.dir_out(host_road["ctrl"], True)
    rad15 = math.radians(15.0)
    dx15 = vd[0] * math.cos(rad15) - vd[1] * math.sin(rad15)
    dy15 = vd[0] * math.sin(rad15) + vd[1] * math.cos(rad15)
    m["roads"].append(make_road("M_INJ_ACUTE", [ep, [ep[0] + dx15 * 60, ep[1] + dy15 * 60]]))
    c, _ = eval_case(m)
    d = c.get("P3_acute_junction", 0) - ref_c.get("P3_acute_junction", 0)
    record("TP04", "TP_Recall", "P3 同级路口 15° 尖锐叉角", d >= 1, f"delta={d}")

    # TP05: P4 连续平行贴轨骑行 (90m 距轨 8m, 夹角 0°)
    m = copy.deepcopy(base_md)
    ra, rb = rail_seg
    rdx, rdy = rb[0] - ra[0], rb[1] - ra[1]
    rl = math.hypot(rdx, rdy) or 1.0
    rux, ruy = rdx / rl, rdy / rl
    rnx, rny = -ruy, rux
    p0 = [ra[0] + rnx * 8.0, ra[1] + rny * 8.0]
    m["roads"].append(make_road("M_INJ_RIDE", [[p0[0] + rux * 25 * k, p0[1] + ruy * 25 * k] for k in range(5)]))
    c, _ = eval_case(m)
    d = c.get("P4_rail_riding", 0) - ref_c.get("P4_rail_riding", 0)
    record("TP05", "TP_Recall", "P4 连续 100m 平行贴轨骑行 (距轨 8m)", d == 1, f"delta={d}")

    # TP06: P4 短距二次跨铁穿插 (复刻 V2.29 M2 模式)
    m = copy.deepcopy(base_md)
    m["roads"].append(make_road("M_INJ_DBLX", [
        [ra[0] - rnx * 35, ra[1] - rny * 35],
        [ra[0] + rux * 25 + rnx * 25, ra[1] + ruy * 25 + rny * 25],
        [ra[0] + rux * 55 - rnx * 35, ra[1] + ruy * 55 - rny * 35],
    ]))
    c, _ = eval_case(m)
    d = c.get("P4_rail_riding", 0) - ref_c.get("P4_rail_riding", 0)
    record("TP06", "TP_Recall", "P4 70m 内短距二次跨铁穿插 (复刻 M2 模式)", d == 1, f"delta={d}")

    # TP07: P5 游离孤岛分量
    m = copy.deepcopy(base_md)
    m["roads"].append(make_road("M_INJ_ISLAND", [[-1850, 1550], [-1750, 1550], [-1650, 1550]]))
    c, _ = eval_case(m)
    d = c.get("P5_isolated_components", 0) - ref_c.get("P5_isolated_components", 0)
    record("TP07", "TP_Recall", "P5 游离孤岛断网分量", d == 1, f"delta={d}")

    # TP08: P6A 越界深入老城 z0Ring 内部 80m
    m = copy.deepcopy(base_md)
    m["roads"].append(make_road("M_INJ_Z0", [[0, 0], [40, 20], [80, 40]]))
    c, _ = eval_case(m)
    d = c.get("P6A_z0_intrusion", 0) - ref_c.get("P6A_z0_intrusion", 0)
    record("TP08", "TP_Recall", "P6A 现代主干越界侵入老城内部", d == 1, f"delta={d}")

    # TP09: P6B 城外 >=90% 平行贴身复线 (平移 10m = 96% 重叠)
    m = copy.deepcopy(base_md)
    clone_pts = [[p[0] + 10.0, p[1] + 5.0] for p in healthy_arc["ctrl"]]
    m["roads"].append(make_road("M_INJ_DUP", clone_pts))
    c, _ = eval_case(m)
    d = c.get("P6B_ge90_parallel_overlap", 0) - ref_c.get("P6B_ge90_parallel_overlap", 0)
    record("TP09", "TP_Recall", "P6B 城外 96% 平行贴身重叠 (d=11m)", d >= 1, f"delta={d}")

    # TP10: P9 + P23 前向近距无阻挡断连 (距主干 35m 正对直指)
    m = copy.deepcopy(base_md)
    m["roads"].append(make_road("M_INJ_P9", [
        [hmid[0] + hnx * 135, hmid[1] + hny * 135],
        [hmid[0] + hnx * 85, hmid[1] + hny * 85],
        [hmid[0] + hnx * 35, hmid[1] + hny * 35],
    ]))
    c, _ = eval_case(m)
    d9 = c.get("P9_near_unobstructed_disconnect", 0) - ref_c.get("P9_near_unobstructed_disconnect", 0)
    d23 = c.get("P23_unobstructed_must_fix", 0) - ref_c.get("P23_unobstructed_must_fix", 0)
    record("TP10", "TP_Recall", "P9/P23 前向正对无阻挡断连 (35m, dot=+1.0)", d9 >= 1 and d23 >= 1, f"P9_delta={d9}, P23_delta={d23}")

    # TP11: P13 同级十字跨交无节点
    m = copy.deepcopy(base_md)
    m["roads"].append(make_road("M_INJ_CROSS", [
        [hmid[0] - hnx * 50, hmid[1] - hny * 50],
        [hmid[0] + hnx * 50, hmid[1] + hny * 50],
    ]))
    c, _ = eval_case(m)
    d = c.get("P13_cross_without_node", 0) - ref_c.get("P13_cross_without_node", 0)
    record("TP11", "TP_Recall", "P13 同级平面十字跨交无节点", d >= 1, f"delta={d}")

    # TP12: P13 丁字搭接主线缺节点 (落于 host_road 某段中点, 距最近顶点 >= 12m)
    m = copy.deepcopy(base_md)
    # 挑一段长 >= 28m 的边
    long_seg_a, long_seg_b = ha, hb
    for r in maj_list:
        for k in range(len(r["ctrl"]) - 1):
            if dna.dist(r["ctrl"][k], r["ctrl"][k + 1]) >= 30.0:
                long_seg_a, long_seg_b = r["ctrl"][k], r["ctrl"][k + 1]
                break
    tmid = [0.5 * (long_seg_a[0] + long_seg_b[0]), 0.5 * (long_seg_a[1] + long_seg_b[1])]
    tdx, tdy = long_seg_b[0] - long_seg_a[0], long_seg_b[1] - long_seg_a[1]
    tl = math.hypot(tdx, tdy) or 1.0
    tnx, tny = -tdy / tl, tdx / tl
    m["roads"].append(make_road("M_INJ_TMISS", [tmid, [tmid[0] + tnx * 80, tmid[1] + tny * 80]]))
    c, _ = eval_case(m)
    d = c.get("P13_tjunc_missing_host_node", 0) - ref_c.get("P13_tjunc_missing_host_node", 0)
    record("TP12", "TP_Recall", "P13 丁字搭接处主线缺失控制节点", d >= 1, f"delta={d}")

    # TP13: P15 穿山（精确 BASE_IMG_SRC 山体像素：东北大山中心 [1050, 1100] -> [1150, 1100]）
    m = copy.deepcopy(base_md)
    m["roads"].append(make_road("M_INJ_MTN", [[1020, 1120], [1080, 1120], [1140, 1120]]))
    c, _ = eval_case(m)
    d = c.get("P15_terrain_and_station_intrusion", 0) - ref_c.get("P15_terrain_and_station_intrusion", 0)
    record("TP13", "TP_Recall", "P15 精确像素穿山侵入 (120m)", d == 1, f"delta={d}")

    # TP14: P15 撞入东站箱体内部 (复刻 V2.29 M14 模式)
    m = copy.deepcopy(base_md)
    m["roads"].append(make_road("M_INJ_ST", [
        [pe_cx - ux_pe * 65, pe_cy - uy_pe * 65],
        [pe_cx, pe_cy],
        [pe_cx + ux_pe * 65, pe_cy + uy_pe * 65],
    ]))
    c, _ = eval_case(m)
    d = c.get("P15_terrain_and_station_intrusion", 0) - ref_c.get("P15_terrain_and_station_intrusion", 0)
    record("TP14", "TP_Recall", "P15 撞入东站 PE 箱体内部 (复刻 M14 模式)", d == 1, f"delta={d}")

    # TP15: P18B 控制点步长严重失衡 ([6m, 70m, 6m])
    m = copy.deepcopy(base_md)
    m["roads"].append(make_road("M_INJ_STEP", [[1200, 1200], [1206, 1200], [1276, 1200], [1282, 1200]]))
    c, _ = eval_case(m)
    d = c.get("P18B_uneven_step_spacing", 0) - ref_c.get("P18B_uneven_step_spacing", 0)
    record("TP15", "TP_Recall", "P18B 控制点步长失衡 (CV>0.7, 相邻比 11.7x)", d == 1, f"delta={d}")

    # TP16: P18C 基线健康单弧被强行拉直（橡胶筋退化）
    m = copy.deepcopy(base_md)
    for r in m["roads"]:
        if r["id"] == healthy_arc["id"]:
            a0, b0 = r["ctrl"][0], r["ctrl"][-1]
            r["ctrl"] = [[a0[0] + (b0[0] - a0[0]) * k / 5.0, a0[1] + (b0[1] - a0[1]) * k / 5.0] for k in range(6)]
            break
    c, _ = eval_case(m)
    d = c.get("P18C_arc_flattened_vs_baseline", 0) - ref_c.get("P18C_arc_flattened_vs_baseline", 0)
    record("TP16", "TP_Recall", f"P18C 健康单弧 ({healthy_arc['id']}) 被橡胶筋拉直", d == 1, f"delta={d}")

    # === 6 项假阳性误报陷阱压测 (False-Positive Precision Tests) ===
    # FP01: Q4 垂直 90° 跨铁道口/立交桥 -> 绝不可误报 P4
    m = copy.deepcopy(base_md)
    m["roads"].append(make_road("M_TRAP_BRIDGE", [
        [ra[0] - rnx * 45, ra[1] - rny * 45],
        [ra[0] - rnx * 14, ra[1] - rny * 14],
        [ra[0] + rnx * 14, ra[1] + rny * 14],
        [ra[0] + rnx * 45, ra[1] + rny * 45],
    ]))
    c, _ = eval_case(m)
    d = c.get("P4_rail_riding", 0) - ref_c.get("P4_rail_riding", 0)
    record("FP01", "FP_Trap", "Q4 90° 垂直跨铁桥头段 (应豁免, P4 delta=0)", d == 0, f"P4_delta={d}")

    # FP02: Q3 东站 PE 站前广场外侧 10m 接驳路 (位于站箱之外平地) -> 绝不可误报 P15
    m = copy.deepcopy(base_md)
    # pe_rect 宽 ~48m -> 半宽 24m，向外平移 34m 即在站框外侧 10m 广场处
    m["roads"].append(make_road("M_TRAP_PLAZA", [
        [pe_cx - ux_pe * 40 - nx_pe * 34, pe_cy - uy_pe * 40 - ny_pe * 34],
        [pe_cx - nx_pe * 34, pe_cy - ny_pe * 34],
        [pe_cx + ux_pe * 40 - nx_pe * 34, pe_cy + uy_pe * 40 - ny_pe * 34],
    ]))
    c, _ = eval_case(m)
    d = c.get("P15_terrain_and_station_intrusion", 0) - ref_c.get("P15_terrain_and_station_intrusion", 0)
    record("FP02", "FP_Trap", "Q3 东站 PE 站前外侧 10m 广场路 (应豁免, P15 delta=0)", d == 0, f"P15_delta={d}")

    # FP03: Q2 基线为畸形 3×S 弯，目标修复顺直 -> 绝不可误报 P18C 拉直，且记入豁免日志
    m_base = copy.deepcopy(base_md)
    m_tgt = copy.deepcopy(base_md)
    wig_base = [[1100, -1400], [1130, -1382], [1160, -1418], [1190, -1382], [1220, -1418], [1250, -1400]]
    wig_fix  = [[1100, -1400], [1130, -1399], [1160, -1398], [1190, -1398], [1220, -1399], [1250, -1400]]
    m_base["roads"].append(make_road("M_TRAP_WIG", wig_base))
    m_tgt["roads"].append(make_road("M_TRAP_WIG", wig_fix))
    c, _ = eval_case(m_tgt, mod_base_md=m_base)
    d_bad = c.get("P18C_arc_flattened_vs_baseline", 0) - ref_c.get("P18C_arc_flattened_vs_baseline", 0)
    d_ex = c.get("P18C_swiggle_fix_exempt", 0) - ref_c.get("P18C_swiggle_fix_exempt", 0)
    record("FP03", "FP_Trap", "Q2 修复畸形 3×S 弯 (不误报 P18C 且进入豁免日志)", d_bad == 0 and d_ex == 1, f"P18C_delta={d_bad}, exempt_delta={d_ex}")

    # FP04: Q1 断头背对 110m 外的目标主干 (dot=-1.0 掉头方向) -> 绝不可误报 P23
    m = copy.deepcopy(base_md)
    m["roads"].append(make_road("M_TRAP_BACK", [
        [hmid[0] + hnx * 90, hmid[1] + hny * 90],
        [hmid[0] + hnx * 140, hmid[1] + hny * 140],
        [hmid[0] + hnx * 190, hmid[1] + hny * 190],
    ]))
    c, f_back = eval_case(m)
    # 仅检查 B 端 (远端 [190], 背对 host_road dot=-1.0) 不进 P23_unobstructed_must_fix 且进豁免
    hit_b = any(it["id"] == "M_TRAP_BACK" and it["end"] == "B" for it in f_back.get("P23_unobstructed_must_fix", []))
    ex_b = any(it["id"] == "M_TRAP_BACK" and it["end"] == "B" for it in f_back.get("P23_backward_or_cove_exempt", []))
    record("FP04", "FP_Trap", "Q1 断头背对后方主干 190m (dot=-1.0 应过滤, 不误报 P23)", (not hit_b) and ex_b, f"hit_B={hit_b}, exempt_B={ex_b}")

    # FP05: P6A 老城南门 M282 重采样为 3 段直抵合法城门 -> 绝不可误报 P6A
    m = copy.deepcopy(base_md)
    for r in m["roads"]:
        if r["id"] == "M282":
            # 复刻 V2.29 等弧长 22.4m 加密 M282
            a0, b0 = r["ctrl"][0], r["ctrl"][-1]
            r["ctrl"] = [[a0[0] + (b0[0] - a0[0]) * k / 7.0, a0[1] + (b0[1] - a0[1]) * k / 7.0] for k in range(8)]
            break
    c, f_z0 = eval_case(m)
    m282_bad = any(it["id"] == "M282" for it in f_z0.get("P6A_z0_intrusion", []))
    m282_ex = any(it["id"] == "M282" for it in f_z0.get("P6A_clean_gate_exempt", []))
    record("FP05", "FP_Trap", "P6A 老城南门 M282 等步长重采样 (应豁免, 消除 V2.29 假阳性)", (not m282_bad) and m282_ex, f"M282_bad={m282_bad}, M282_exempt={m282_ex}")

    # FP06: P17 山体封死单段联通豁免 (验证 M180 在真实底盘下稳定豁免)
    m180_bad = any("M180" in it.get("branches", []) for it in ref["findings"].get("P17_through_road_t_bend", []))
    m180_ex = any("M180" in it.get("branches", []) for it in ref["findings"].get("P17_terminal_blocked_exempt", []))
    record("FP06", "FP_Trap", "P17 北山封死单段联通 M180 (稳定保留豁免不误报)", (not m180_bad) and m180_ex, f"M180_bad={m180_bad}, M180_exempt={m180_ex}")

    return results


def run_scale_load_test(base_md, base_arr):
    """2x 规模压力测试：将全图 majR 与 secR 翻倍偏移至 ~584 majR / ~468 secR，测稳定性与耗时。"""
    m2 = copy.deepcopy(base_md)
    extra = []
    for r in base_md["roads"]:
        cp = copy.deepcopy(r)
        cp["id"] = r["id"] + "_X2"
        cp["ctrl"] = [[p[0] + 15.0, p[1] - 15.0] for p in r["ctrl"]]
        extra.append(cp)
    m2["roads"].extend(extra)
    t0 = time.perf_counter()
    res = dna.run_full_dna_audit_data(
        m2, base_arr=base_arr, html_text="MAP_DATA.stations",
        target_name="scale_2x_stress", baseline_md=None, run_p16=True
    )
    dt = time.perf_counter() - t0
    verts = sum(len(r["ctrl"]) for r in m2["roads"] if r["tier"] == "majR")
    return {
        "majR_count": res["metrics"]["majR_count"],
        "secR_count": res["metrics"]["secR_count"],
        "majR_vertices": verts,
        "runtime_sec": round(dt, 2),
        "crashed": False,
        "total_critical": res["metrics"]["total_critical"],
        "total_warn": res["metrics"]["total_warn"],
    }


def main():
    ap = argparse.ArgumentParser(description="星纪工厂 DNA 统一审计脚本 (v1.1) 压测套件")
    ap.add_argument("--out-json", default=os.path.join(ROOT, "data", "dna_audit_v11_stress_test.json"))
    args = ap.parse_args()

    v224 = os.path.join(ROOT, "editor", "road_vector_editor_v224_standalone.html")
    v225 = os.path.join(ROOT, "editor", "road_vector_editor_v225_standalone.html")
    v229 = os.path.join(ROOT, "docs", "handoff_v229_dna_audit", "road_vector_editor_v229_standalone.html")

    print("=== [Part A] 3-Version Real-Map Regression & Determinism Test ===")
    s224 = dna.run_full_dna_audit(v224)
    s225 = dna.run_full_dna_audit(v225, baseline_html=v224)
    s229 = dna.run_full_dna_audit(v229, baseline_html=v225)
    s229_repeat = dna.run_full_dna_audit(v229, baseline_html=v225)
    deterministic = (s229["counts"] == s229_repeat["counts"] and
                     s229["metrics"]["total_critical"] == s229_repeat["metrics"]["total_critical"] and
                     s229["metrics"]["total_warn"] == s229_repeat["metrics"]["total_warn"])
    print(f"  V2.24: CRITICAL={s224['metrics']['total_critical']}, WARN={s224['metrics']['total_warn']} ({s224['metrics']['runtime_sec']}s)")
    print(f"  V2.25: CRITICAL={s225['metrics']['total_critical']}, WARN={s225['metrics']['total_warn']} ({s225['metrics']['runtime_sec']}s)")
    print(f"  V2.29: CRITICAL={s229['metrics']['total_critical']}, WARN={s229['metrics']['total_warn']} ({s229['metrics']['runtime_sec']}s) | Deterministic={deterministic}")

    print("\n=== [Part B] 22 Adversarial Fault-Injection & False-Positive Trap Tests ===")
    md225, arr225, _ = dna.extract_editor_assets(v225)
    syn_results = run_synthetic_stress_suite(md225, arr225)
    tp_cases = [x for x in syn_results if x["category"] == "TP_Recall"]
    fp_cases = [x for x in syn_results if x["category"] == "FP_Trap"]
    tp_pass = sum(1 for x in tp_cases if x["passed"])
    fp_pass = sum(1 for x in fp_cases if x["passed"])
    for x in syn_results:
        tag = "PASS" if x["passed"] else "FAIL"
        print(f"  [{tag}] {x['id']} ({x['category']}): {x['desc']} -> {x['detail']}")
    print(f"  >> TP Recall: {tp_pass}/{len(tp_cases)} ({100.0 * tp_pass / len(tp_cases):.1f}%) | FP Trap Immunity: {fp_pass}/{len(fp_cases)} ({100.0 * fp_pass / len(fp_cases):.1f}%)")

    print("\n=== [Part C] 2x Scale Performance Stress Test ===")
    scale_res = run_scale_load_test(md225, arr225)
    print(f"  2x Scale ({scale_res['majR_count']} majR, {scale_res['secR_count']} secR, {scale_res['majR_vertices']} verts): {scale_res['runtime_sec']}s, crashed={scale_res['crashed']}")

    payload = {
        "schema": dna.CFG["SCHEMA_VERSION"],
        "determinism_pass": deterministic,
        "regression": {
            "V2.24": {"metrics": s224["metrics"], "counts": s224["counts"]},
            "V2.25": {"metrics": s225["metrics"], "counts": s225["counts"]},
            "V2.29": {"metrics": s229["metrics"], "counts": s229["counts"]},
        },
        "adversarial_summary": {
            "tp_passed": tp_pass, "tp_total": len(tp_cases),
            "fp_passed": fp_pass, "fp_total": len(fp_cases),
            "all_passed": (tp_pass == len(tp_cases) and fp_pass == len(fp_cases) and deterministic),
        },
        "adversarial_cases": syn_results,
        "scale_2x": scale_res,
    }
    os.makedirs(os.path.dirname(args.out_json), exist_ok=True)
    with open(args.out_json, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print(f"\nSaved full stress-test benchmark to: {args.out_json}")
    if not payload["adversarial_summary"]["all_passed"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
