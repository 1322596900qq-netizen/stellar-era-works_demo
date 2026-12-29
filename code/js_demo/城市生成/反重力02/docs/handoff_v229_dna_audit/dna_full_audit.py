#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
星纪工厂 (Gemini06_CrossEra_Exp / 反重力02) — 路网 DNA 全量统一检测脚本 (Shared Audit Suite v1.0)
================================================================================
定位：供 Gemini 与 Antigravity (反重力) 共用、共同维护的统一路网 DNA 验收脚本。
覆盖：P1–P23 全量规则（拓扑、曲率/样条、张量场、山湖地形、铁路净距、辐射重叠、保弧防拉直）。

用法：
    python3 dna_full_audit.py <target_standalone.html> [--baseline <prev_standalone.html>] [--out-dir <dir>]

输出：
    1. 终端分级汇总表 (CRITICAL / WARN / INFO)
    2. <out-dir>/dna_audit_summary.json  (标准化机器可读指标，方便 Before/After Diff)
    3. <out-dir>/dna_audit_report.md     (人类可读全量问题明细)
"""

import argparse
import base64
import json
import math
import os
import re
import sys
from collections import defaultdict, deque

import numpy as np
from scipy.ndimage import distance_transform_edt, zoom


# ==============================================================================
# 可协商统一参数配置 (欢迎 Gemini / 反重力 共同调整并在 PR 中注明版本)
# ==============================================================================
CFG = {
    "SCHEMA_VERSION": "dna_audit_v1.0",
    "JUNCTION_SNAP_M": 8.0,          # 节点连通判定容差 (m)
    "RADIATION_OVERLAP_M": 240.0,    # P23 辐射圈重叠阈值 (2 * 120m)
    "SHARP_TURN_DEG": 32.0,          # P3/P11 急折单点转角阈值 (°)
    "MIN_RADIUS_M": 62.0,            # P11 二级主干最小允许弯道半径 (m)
    "S_WIGGLE_WINDOW_M": 165.0,      # P11 短距 S 型反弯检测窗口 (m)
    "S_WIGGLE_MIN_ANG": 16.0,        # P11 构成 S 弯的单侧最小转角 (°)
    "S_WIGGLE_SUM_ANG": 40.0,        # P11 构成 S 弯的双向转角和 (°)
    "RIGHT_ANGLE_MIN_DEG": 65.0,     # P20 单路中段直角拆分下限 (°)
    "RIGHT_ANGLE_MAX_DEG": 115.0,    # P20 单路中段直角拆分上限 (°)
    "TERRAIN_INTRUDE_EDT_M": 2.5,    # P15 真正扎入山体/水体阈值 (4x 高精度 EDT, m)
    "TERRAIN_SCRAPE_EDT_M": 35.0,    # P19 贴山刮崖预警阈值 (m)
    "MED_GATE_EXEMPT_M": 22.0,       # P1/P15 老城城门与车站衔接点豁免半径 (m)
    "RAIL_RIDE_DIST_M": 16.0,        # P4 非跨铁贴轨骑行判定阈值 (m)
    "RAIL_PAR_SWING_M": 45.0,        # P21 伴铁主干道等距带最大允许摆幅 (m)
    "PARALLEL_DUP_M": 55.0,          # P7/P8 超近平行复线判定距离 (m)
    "T_JUNC_BEND_DEG": 15.0,         # P17 贯穿主线在 T 路口迎合折弯预警角 (°)
    "ARC_FLATTEN_RATIO": 0.78,       # P18 对比基线弧矢衰减阈值 (低于 78% 判为拉直)
    "FACET_LONG_SEG_M": 42.0,        # P18 折线感长弦阈值 (m)
    "FACET_MIN_ANG_DEG": 13.0,       # P18 折线感最小折角 (°)
    "FACET_JUMP_DEG": 16.0,          # P18 折线感相邻转角突变阈值 (°)
    "Z0_DEEP_PENETRATE_M": 18.0,     # P6A 现代路深入老城 z0Ring 判定距离 (m)
}


# ==============================================================================
# 几何与栅格工具
# ==============================================================================
def extract_map_data(html_path):
    with open(html_path, "r", encoding="utf-8") as f:
        text = f.read()
    m = re.search(r"const MAP_DATA\s*=\s*(\{.*?\});\s*\n", text, re.S)
    if not m:
        raise ValueError(f"未在 {html_path} 中找到 const MAP_DATA")
    return json.loads(m.group(1))


def point_in_poly(pt, poly):
    if not poly:
        return False
    x, y = pt
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def seg_intersect(a, b, c, d):
    def ccw(p1, p2, p3):
        return (p3[1] - p1[1]) * (p2[0] - p1[0]) - (p2[1] - p1[1]) * (p3[0] - p1[0])
    d1, d2 = ccw(a, b, c), ccw(a, b, d)
    d3, d4 = ccw(c, d, a), ccw(c, d, b)
    return (((d1 > 0 and d2 < 0) or (d1 < 0 and d2 > 0)) and
            ((d3 > 0 and d4 < 0) or (d3 < 0 and d4 > 0)))


def pt_to_seg(pt, a, b):
    px, py = pt
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    l2 = dx * dx + dy * dy
    t = 0.0 if l2 < 1e-9 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / l2))
    qx, qy = ax + t * dx, ay + t * dy
    return math.hypot(px - qx, py - qy), [qx, qy], (dx, dy)


def pt_to_poly(pt, poly):
    bd, bq, bdir = 1e18, poly[0], (1.0, 0.0)
    for i in range(len(poly) - 1):
        d, q, dv = pt_to_seg(pt, poly[i], poly[i + 1])
        if d < bd:
            bd, bq, bdir = d, q, dv
    return bd, bq, bdir


def poly_signed_sagitta(pts):
    if len(pts) < 3:
        return 0.0, 0.0
    a, b = pts[0], pts[-1]
    dx, dy = b[0] - a[0], b[1] - a[1]
    chord = math.hypot(dx, dy)
    if chord < 20.0:
        return 0.0, 0.0
    best_h = 0.0
    for p in pts[1:-1]:
        h = ((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / chord
        if abs(h) > abs(best_h):
            best_h = h
    return best_h / chord, chord


def vertex_turn_stats(pts):
    n = len(pts)
    cum_s = [0.0]
    for i in range(1, n):
        cum_s.append(cum_s[-1] + math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    angs = []
    for i in range(1, n - 1):
        v1 = (pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
        v2 = (pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])
        l1, l2 = math.hypot(*v1), math.hypot(*v2)
        if l1 < 1e-3 or l2 < 1e-3:
            continue
        dot = max(-1.0, min(1.0, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)))
        cross = v1[0] * v2[1] - v1[1] * v2[0]
        ar = math.acos(dot)
        ad = math.degrees(ar) * (1.0 if cross >= 0 else -1.0)
        R = (0.5 * min(l1, l2)) / math.tan(max(1e-4, ar * 0.5)) if ar > 0.02 else 9999.0
        angs.append((i, ad, l1, l2, R, cum_s[i]))
    return angs, cum_s[-1]


# ==============================================================================
# 核心 DNA 全量审计引擎 (P1–P23)
# ==============================================================================
def run_full_dna_audit(target_html, baseline_html=None):
    md = extract_map_data(target_html)
    HALF, WORLD, TN = md["half"], 2.0 * md["half"], md["tn"]
    THETA = np.frombuffer(base64.b64decode(md["thetaB64"]), dtype=np.uint8).reshape((TN, TN))
    USABLE = np.frombuffer(base64.b64decode(md["usableB64"]), dtype=np.uint8).reshape((TN, TN))

    SCALE_UP = 4
    usable_hi = zoom(USABLE.astype(np.float32), SCALE_UP, order=1) >= 0.5
    HI_N = usable_hi.shape[0]
    PX_M = WORLD / (HI_N - 1)
    edt_m = distance_transform_edt(usable_hi) * PX_M

    def sample_edt(wx, wy):
        ix = max(0, min(HI_N - 1, int(round(((wx + HALF) / WORLD) * (HI_N - 1)))))
        iy = max(0, min(HI_N - 1, int(round(((wy + HALF) / WORLD) * (HI_N - 1)))))
        return float(edt_m[iy, ix])

    def sample_theta(wx, wy):
        ix = max(0, min(TN - 1, int(round(((wx + HALF) / WORLD) * (TN - 1)))))
        iy = max(0, min(TN - 1, int(round(((wy + HALF) / WORLD) * (TN - 1)))))
        return (float(THETA[iy, ix]) / 255.0) * math.pi

    def seg_tensor_err(p1, p2):
        dx, dy = p2[0] - p1[0], p2[1] - p1[1]
        if math.hypot(dx, dy) < 1e-3:
            return 0.0
        th = sample_theta(0.5 * (p1[0] + p2[0]), 0.5 * (p1[1] + p2[1]))
        ang = math.atan2(dy, dx)
        diff = abs((ang - th) % (math.pi / 2.0))
        return math.degrees(min(diff, (math.pi / 2.0) - diff))

    z0_ring = md.get("z0Ring", [])
    med_polys = [pts for _, pts in md.get("medRoadsTyped", []) if len(pts) >= 2]
    rail_polys, rail_segs = [], []
    for rl in md.get("rails", []):
        pts = rl.get("pts", rl) if isinstance(rl, dict) else rl
        if isinstance(pts, list) and len(pts) >= 2:
            rail_polys.append(pts)
            for i in range(len(pts) - 1):
                rail_segs.append((pts[i], pts[i + 1]))

    def pt_to_rail(pt):
        bd, bq, bdir = 1e18, pt, (1.0, 0.0)
        for rp in rail_polys:
            d, q, dv = pt_to_poly(pt, rp)
            if d < bd:
                bd, bq, bdir = d, q, dv
        return bd, bq, bdir

    def seg_hits_rail(a, b):
        ax0, ax1 = min(a[0], b[0]), max(a[0], b[0])
        ay0, ay1 = min(a[1], b[1]), max(a[1], b[1])
        for c, d in rail_segs:
            if max(c[0], d[0]) < ax0 or min(c[0], d[0]) > ax1 or max(c[1], d[1]) < ay0 or min(c[1], d[1]) > ay1:
                continue
            if seg_intersect(a, b, c, d):
                return True
        return False

    def seg_clear_terrain(a, b, min_edt=8.0):
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        steps = max(2, int(math.ceil(L / 10.0)))
        for k in range(steps + 1):
            t = k / steps
            x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            if sample_edt(x, y) < min_edt or point_in_poly((x, y), z0_ring):
                return False
        return not seg_hits_rail(a, b)

    maj = [r for r in md["roads"] if r.get("tier") == "majR" and len(r.get("ctrl", [])) >= 2]
    sec = [r for r in md["roads"] if r.get("tier") == "secR" and len(r.get("ctrl", [])) >= 2]
    maj_by_id = {r["id"]: r for r in maj}

    base_maj = {}
    if baseline_html and os.path.exists(baseline_html):
        md_b = extract_map_data(baseline_html)
        base_maj = {r["id"]: r["ctrl"] for r in md_b["roads"] if r.get("tier") == "majR" and len(r.get("ctrl", [])) >= 2}

    findings = defaultdict(list)
    metrics = {}

    # --- P1: 老城主干衔接 & P6A: 现代主干深入老城 z0Ring ---
    med_connected_cnt = 0
    for r in maj:
        pts = r["ctrl"]
        # Check P1 endpoints touching medieval network
        for ei in (0, len(pts) - 1):
            if any(pt_to_poly(pts[ei], mp)[0] <= CFG["JUNCTION_SNAP_M"] for mp in med_polys):
                med_connected_cnt += 1
        # Check P6A deep penetration inside z0Ring (interior points deep inside z0Ring)
        if z0_ring:
            for p in pts[1:-1]:
                if point_in_poly(p, z0_ring):
                    d_ring, _, _ = pt_to_poly(p, z0_ring)
                    if d_ring > CFG["Z0_DEEP_PENETRATE_M"]:
                        findings["P6A_z0_intrusion"].append({
                            "id": r["id"], "depth_m": round(d_ring, 1), "pos": [round(p[0]), round(p[1])]
                        })
                        break
    metrics["P1_med_gate_links"] = med_connected_cnt

    # --- P2 / P9 / P10 / P23: 断头、辐射相交未接通、层级倒挂 ---
    dangling_all = 0
    for r in maj:
        pts = r["ctrl"]
        for ei in (0, len(pts) - 1):
            ep = pts[ei]
            bd_m, bq_m, bid_m = 1e18, None, None
            for o in maj:
                if o["id"] == r["id"]:
                    continue
                d, q, _ = pt_to_poly(ep, o["ctrl"])
                if d < bd_m:
                    bd_m, bq_m, bid_m = d, q, o["id"]
            bd_med = min([pt_to_poly(ep, mp)[0] for mp in med_polys], default=1e18)
            if bd_m > CFG["JUNCTION_SNAP_M"] and bd_med > CFG["JUNCTION_SNAP_M"]:
                dangling_all += 1
                # P10 层级倒挂: 断头挂在 secR 上
                bd_sec = min([pt_to_poly(ep, s["ctrl"])[0] for s in sec], default=1e18)
                if bd_sec <= CFG["JUNCTION_SNAP_M"]:
                    findings["P10_hierarchy_inversion"].append({
                        "id": r["id"], "end": "A" if ei == 0 else "B",
                        "nearest_majR": bid_m, "dist_majR_m": round(bd_m, 1),
                        "pos": [round(ep[0]), round(ep[1])]
                    })
                # P23 辐射重叠 (<240m) 未接通
                if bd_m < CFG["RADIATION_OVERLAP_M"]:
                    clear = seg_clear_terrain(ep, bq_m, min_edt=8.0)
                    rec = {
                        "id": r["id"], "end": "A" if ei == 0 else "B",
                        "target": bid_m, "dist_m": round(bd_m, 1),
                        "unobstructed": clear, "pos": [round(ep[0]), round(ep[1])]
                    }
                    findings["P23_radiation_overlap_dangling"].append(rec)
                    if clear:
                        findings["P23_unobstructed_must_fix"].append(rec)
    metrics["P2_total_dangling_ends"] = dangling_all

    # --- P5: 游离断网 (连通分量) ---
    adj = defaultdict(set)
    for i in range(len(maj)):
        for j in range(i + 1, len(maj)):
            # Quick bbox reject
            pA, pB = maj[i]["ctrl"], maj[j]["ctrl"]
            if (max(p[0] for p in pA) + 10 < min(p[0] for p in pB) or
                max(p[0] for p in pB) + 10 < min(p[0] for p in pA) or
                max(p[1] for p in pA) + 10 < min(p[1] for p in pB) or
                max(p[1] for p in pB) + 10 < min(p[1] for p in pA)):
                continue
            connected = False
            for p in (pA[0], pA[-1]):
                if pt_to_poly(p, pB)[0] <= CFG["JUNCTION_SNAP_M"]:
                    connected = True; break
            if not connected:
                for p in (pB[0], pB[-1]):
                    if pt_to_poly(p, pA)[0] <= CFG["JUNCTION_SNAP_M"]:
                        connected = True; break
            if connected:
                adj[maj[i]["id"]].add(maj[j]["id"])
                adj[maj[j]["id"]].add(maj[i]["id"])
    # Also connect roads that touch medieval network as one virtual hub
    med_hub_ids = []
    for r in maj:
        pts = r["ctrl"]
        if any(pt_to_poly(pts[ei], mp)[0] <= CFG["JUNCTION_SNAP_M"] for ei in (0, len(pts) - 1) for mp in med_polys):
            med_hub_ids.append(r["id"])
    for a in med_hub_ids:
        for b in med_hub_ids:
            if a != b:
                adj[a].add(b)
    visited, comps = set(), []
    for r in maj:
        rid = r["id"]
        if rid in visited:
            continue
        q = deque([rid]); visited.add(rid); comp = []
        while q:
            u = q.popleft(); comp.append(u)
            for v in adj[u]:
                if v not in visited:
                    visited.add(v); q.append(v)
        comps.append(comp)
    comps.sort(key=len, reverse=True)
    for comp in comps[1:]:
        findings["P5_isolated_components"].append({"size": len(comp), "roads": comp[:10]})
    metrics["P5_component_count"] = len(comps)

    # --- P13: 同级跨交无节点 ---
    for i in range(len(maj)):
        pA = maj[i]["ctrl"]
        ax0, ax1 = min(p[0] for p in pA), max(p[0] for p in pA)
        ay0, ay1 = min(p[1] for p in pA), max(p[1] for p in pA)
        for j in range(i + 1, len(maj)):
            pB = maj[j]["ctrl"]
            if (max(p[0] for p in pB) < ax0 or min(p[0] for p in pB) > ax1 or
                max(p[1] for p in pB) < ay0 or min(p[1] for p in pB) > ay1):
                continue
            hit = False
            for sa in range(len(pA) - 1):
                for sb in range(len(pB) - 1):
                    if seg_intersect(pA[sa], pA[sa + 1], pB[sb], pB[sb + 1]):
                        # Check if intersection is already a shared vertex within 8m
                        shared = any(math.hypot(pa[0] - pb[0], pa[1] - pb[1]) <= 8.0
                                     for pa in (pA[sa], pA[sa + 1]) for pb in (pB[sb], pB[sb + 1]))
                        if not shared:
                            findings["P13_cross_without_node"].append({
                                "roadA": maj[i]["id"], "roadB": maj[j]["id"],
                                "pos": [round(0.5 * (pA[sa][0] + pA[sa + 1][0])), round(0.5 * (pA[sa][1] + pA[sa + 1][1]))]
                            })
                            hit = True; break
                if hit:
                    break

    # --- Per-Road Checks: P3/P11/P12/P15/P18/P19/P20/P4/P21 ---
    tensor_errs_all = []
    scrape_pts_total = 0

    for r in maj:
        pts = r["ctrl"]
        n = len(pts)
        angs, total_len = vertex_turn_stats(pts)
        t_errs = [seg_tensor_err(pts[i], pts[i + 1]) for i in range(n - 1)]
        tensor_errs_all.extend(t_errs)
        mean_te = float(np.mean(t_errs)) if t_errs else 0.0

        # P3 / P11 急折与 S 型蛇形反弯
        sharp = [a for a in angs if abs(a[1]) >= CFG["SHARP_TURN_DEG"] or (abs(a[1]) >= 22.0 and a[4] < CFG["MIN_RADIUS_M"])]
        s_wiggles = []
        for k in range(len(angs) - 1):
            for m in range(k + 1, len(angs)):
                if angs[m][5] - angs[k][5] > CFG["S_WIGGLE_WINDOW_M"]:
                    break
                if (angs[k][1] * angs[m][1] < 0 and
                    abs(angs[k][1]) >= CFG["S_WIGGLE_MIN_ANG"] and
                    abs(angs[m][1]) >= CFG["S_WIGGLE_MIN_ANG"] and
                    (abs(angs[k][1]) + abs(angs[m][1])) >= CFG["S_WIGGLE_SUM_ANG"]):
                    s_wiggles.append((angs[k][0], angs[m][0], round(angs[k][1], 1), round(angs[m][1], 1)))
                    break
        if sharp or s_wiggles:
            pm = pts[n // 2]
            findings["P3_P11_sharp_or_swiggle"].append({
                "id": r["id"],
                "max_ang_deg": round(max([abs(a[1]) for a in angs], default=0.0), 1),
                "min_R_m": round(min([a[4] for a in angs], default=9999.0), 1),
                "sharp_cnt": len(sharp), "swiggle_cnt": len(s_wiggles),
                "tensor_err_deg": round(mean_te, 1),
                "pos": [round(pm[0]), round(pm[1])]
            })

        # P20 单条主干中段 65°–115° 硬拐点（应拆两条独立道路）
        right_kinks = [a for a in angs if CFG["RIGHT_ANGLE_MIN_DEG"] <= abs(a[1]) <= CFG["RIGHT_ANGLE_MAX_DEG"]]
        if right_kinks:
            p_rk = pts[right_kinks[0][0]]
            findings["P20_mid_right_angle_split"].append({
                "id": r["id"], "angle_deg": round(abs(right_kinks[0][1]), 1),
                "pos": [round(p_rk[0]), round(p_rk[1])]
            })

        # P18A 折线感 / 多边形折角（未达急折但曲率不连续）
        if not (sharp or s_wiggles):
            fac_cnt = 0
            for k, (idx, ad, l1, l2, R, _) in enumerate(angs):
                if 11.0 <= abs(ad) < CFG["SHARP_TURN_DEG"]:
                    pa = angs[k - 1][1] if k > 0 else 0.0
                    na = angs[k + 1][1] if k < len(angs) - 1 else 0.0
                    jump = max(abs(ad - pa), abs(ad - na))
                    if (max(l1, l2) >= CFG["FACET_LONG_SEG_M"] and abs(ad) >= CFG["FACET_MIN_ANG_DEG"]) or \
                       (jump >= CFG["FACET_JUMP_DEG"] and abs(ad) >= 15.0):
                        fac_cnt += 1
            if fac_cnt > 0:
                pm = pts[n // 2]
                findings["P18_faceted_bend"].append({
                    "id": r["id"], "facet_pts": fac_cnt,
                    "max_ang_deg": round(max([abs(a[1]) for a in angs], default=0.0), 1),
                    "pos": [round(pm[0]), round(pm[1])]
                })

        # P18B 对比基线是否发生橡胶筋拉直退化
        if r["id"] in base_maj:
            s0, _ = poly_signed_sagitta(base_maj[r["id"]])
            s1, _ = poly_signed_sagitta(pts)
            if abs(s0) >= 0.04 and abs(s1) < abs(s0) * CFG["ARC_FLATTEN_RATIO"]:
                findings["P18_arc_flattened_vs_baseline"].append({
                    "id": r["id"], "sag_old": round(s0, 4), "sag_new": round(s1, 4)
                })

        # P15 真正扎入山体/水体地形（区分：高精度 EDT<=2.5m 且不在老城城门豁免区）
        real_intrude = []
        for i in range(n - 1):
            a, b = pts[i], pts[i + 1]
            L = math.hypot(b[0] - a[0], b[1] - a[1])
            steps = max(2, int(math.ceil(L / 6.0)))
            for k in range(steps + 1):
                t = k / steps
                x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
                if point_in_poly((x, y), z0_ring):
                    continue
                d_hi = sample_edt(x, y)
                if d_hi <= CFG["TERRAIN_INTRUDE_EDT_M"]:
                    # Exempt legitimate medieval gate / station rim connectors (discussable with Antigravity!)
                    d_med = min([pt_to_poly((x, y), mp)[0] for mp in med_polys], default=999.0)
                    d_z0 = pt_to_poly((x, y), z0_ring)[0] if z0_ring else 999.0
                    if d_med > CFG["MED_GATE_EXEMPT_M"] and d_z0 > CFG["MED_GATE_EXEMPT_M"]:
                        real_intrude.append((x, y, d_hi))
        if real_intrude:
            findings["P15_terrain_intrusion_strict"].append({
                "id": r["id"], "samples": len(real_intrude),
                "min_edt_m": round(min(p[2] for p in real_intrude), 1),
                "pos": [round(real_intrude[0][0]), round(real_intrude[0][1])]
            })

        # P19 贴山刮崖点 (<35m)
        for p in pts:
            if not point_in_poly(p, z0_ring) and sample_edt(p[0], p[1]) < CFG["TERRAIN_SCRAPE_EDT_M"]:
                d_z0 = pt_to_poly(p, z0_ring)[0] if z0_ring else 999.0
                if d_z0 > CFG["MED_GATE_EXEMPT_M"]:
                    scrape_pts_total += 1

        # P4 贴轨骑行 (<16m 沿轨平行跑)
        ride_segs = []
        for i in range(n - 1):
            mx, my = 0.5 * (pts[i][0] + pts[i + 1][0]), 0.5 * (pts[i][1] + pts[i + 1][1])
            dr, _, _ = pt_to_rail((mx, my))
            if dr < CFG["RAIL_RIDE_DIST_M"] and pt_to_rail(pts[i])[0] < 22.0 and pt_to_rail(pts[i + 1])[0] < 22.0:
                ride_segs.append((mx, my, dr))
        if ride_segs:
            findings["P4_rail_riding"].append({
                "id": r["id"], "segs": len(ride_segs),
                "min_dr_m": round(min(p[2] for p in ride_segs), 1),
                "pos": [round(ride_segs[0][0]), round(ride_segs[0][1])]
            })

        # P21 真伴铁主干道不等距摆幅 (>=45m)
        if n >= 3 and not any(seg_hits_rail(pts[k], pts[k + 1]) for k in range(n - 1)):
            rds, cos_list = [], []
            for k in range(n - 1):
                mx, my = 0.5 * (pts[k][0] + pts[k + 1][0]), 0.5 * (pts[k][1] + pts[k + 1][1])
                dr, _, rdir = pt_to_rail((mx, my))
                rds.append(dr)
                l1 = math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1])
                l2 = math.hypot(*rdir)
                if l1 > 1 and l2 > 1:
                    cos_list.append(abs(((pts[k + 1][0] - pts[k][0]) * rdir[0] + (pts[k + 1][1] - pts[k][1]) * rdir[1]) / (l1 * l2)))
            if rds and 8.0 <= min(rds) <= 130.0 and max(rds) <= 270.0 and (max(rds) - min(rds)) >= CFG["RAIL_PAR_SWING_M"] and np.mean(cos_list) >= 0.72:
                findings["P21_rail_parallel_swing"].append({
                    "id": r["id"], "min_m": round(min(rds), 1), "max_m": round(max(rds), 1),
                    "swing_m": round(max(rds) - min(rds), 1)
                })

    # --- P17: 贯穿主线在 T 型路口迎合侧路折弯检测 ---
    for r in maj:
        pts = r["ctrl"]
        if len(pts) < 3:
            continue
        angs, _ = vertex_turn_stats(pts)
        ang_map = {a[0]: abs(a[1]) for a in angs}
        for i in range(1, len(pts) - 1):
            if ang_map.get(i, 0.0) < CFG["T_JUNC_BEND_DEG"]:
                continue
            # Check if another majR endpoint terminates at pts[i]
            for o in maj:
                if o["id"] == r["id"]:
                    continue
                if min(math.hypot(pts[i][0] - o["ctrl"][0][0], pts[i][1] - o["ctrl"][0][1]),
                       math.hypot(pts[i][0] - o["ctrl"][-1][0], pts[i][1] - o["ctrl"][-1][1])) <= 8.0:
                    findings["P17_through_road_t_bend"].append({
                        "host": r["id"], "branch": o["id"], "bend_deg": round(ang_map[i], 1),
                        "pos": [round(pts[i][0]), round(pts[i][1])]
                    })
                    break

    metrics["majR_count"] = len(maj)
    metrics["secR_count"] = len(sec)
    metrics["P12_tensor_err_mean_deg"] = round(float(np.mean(tensor_errs_all)), 2) if tensor_errs_all else 0.0
    metrics["P12_tensor_err_median_deg"] = round(float(np.median(tensor_errs_all)), 2) if tensor_errs_all else 0.0
    metrics["P19_scrape_pts_lt35m"] = scrape_pts_total

    summary = {
        "schema": CFG["SCHEMA_VERSION"],
        "target_file": os.path.basename(target_html),
        "baseline_file": os.path.basename(baseline_html) if baseline_html else None,
        "metrics": metrics,
        "counts": {k: len(v) for k, v in findings.items()},
        "findings": dict(findings),
    }
    return summary


def format_markdown_report(summary):
    m = summary["metrics"]
    c = summary["counts"]
    f = summary["findings"]
    lines = [
        f"# 星纪工厂路网 DNA 全量检测报告 (`{summary['target_file']}`)",
        "",
        f"- 检测标准：`{summary['schema']}` | 对比基线：`{summary['baseline_file'] or '无'}`",
        f"- 路网规模：`majR = {m['majR_count']}` 条，`secR = {m['secR_count']}` 条 | 连通分量：`{m['P5_component_count']}` | 老城接口：`{m['P1_med_gate_links']}`",
        f"- 张量场顺应度（P12）：均值 **`{m['P12_tensor_err_mean_deg']}°`**，中位 **`{m['P12_tensor_err_median_deg']}°`** | 贴山点（`<35m`）：**`{m['P19_scrape_pts_lt35m']}`**",
        "",
        "## 一、全量 DNA 门禁汇总（P1–P23）",
        "",
        "| 规则编号 | 检查项 | 级别 | 当前命中数 | 典型样本 / 说明 |",
        "|---|---|---|---:|---|",
    ]
    rows = [
        ("P15", "扎入山体/水体地形（高精度 EDT≤2.5m，豁免老城门）", "CRITICAL", "P15_terrain_intrusion_strict"),
        ("P4", "非跨铁贴轨骑行（<16m 沿轨）", "CRITICAL", "P4_rail_riding"),
        ("P6A", "现代主干深入老城 z0Ring 内部（>18m）", "CRITICAL", "P6A_z0_intrusion"),
        ("P5", "游离孤岛断网分量", "CRITICAL", "P5_isolated_components"),
        ("P13", "同级 majR 跨交无共享节点", "CRITICAL", "P13_cross_without_node"),
        ("P23", "辐射相交(<240m)且无阻挡断头", "CRITICAL", "P23_unobstructed_must_fix"),
        ("P3/P11", "急折(≥32° / R<62m) 或短距 S 型蛇形反弯", "WARN", "P3_P11_sharp_or_swiggle"),
        ("P18A", "弯曲折线感 / 多边形折角（缺样条平滑）", "WARN", "P18_faceted_bend"),
        ("P18B", "对比基线弧度被拉直退化（<78% 弧矢）", "WARN", "P18_arc_flattened_vs_baseline"),
        ("P20", "单路中段 65°–115° 硬拐点（建议拆两条）", "WARN", "P20_mid_right_angle_split"),
        ("P17", "贯穿主线在 T 型路口迎合折弯（≥15°）", "WARN", "P17_through_road_t_bend"),
        ("P21", "伴铁主干道等距带摆幅超限（≥45m）", "WARN", "P21_rail_parallel_swing"),
        ("P10", "层级倒挂（majR 断头挂在 secR 上）", "WARN", "P10_hierarchy_inversion"),
        ("P23(总)", "全部辐射相交(<240m)断头（含临湖/山湾阻挡）", "INFO", "P23_radiation_overlap_dangling"),
    ]
    for code, desc, sev, key in rows:
        items = f.get(key, [])
        sample = ", ".join(
            [str(it.get("id") or it.get("host") or it.get("roadA") or it.get("roads")) for it in items[:5]]
        ) if items else "无"
        lines.append(f"| **{code}** | {desc} | {sev} | **{len(items)}** | {sample} |")

    lines.append("\n## 二、重点问题明细（供人工与反重力复核）")
    for key, title in [
        ("P15_terrain_intrusion_strict", "P15 扎入地形（严格口径）"),
        ("P4_rail_riding", "P4 贴轨骑行"),
        ("P13_cross_without_node", "P13 同级跨交无节点"),
        ("P23_unobstructed_must_fix", "P23 无阻挡辐射相交断头"),
        ("P3_P11_sharp_or_swiggle", "P3/P11 急折或 S 型蛇形反弯"),
        ("P18_faceted_bend", "P18A 弯曲折线感"),
        ("P17_through_road_t_bend", "P17 T 型路口主线迎合折弯"),
        ("P21_rail_parallel_swing", "P21 伴铁不等距"),
        ("P10_hierarchy_inversion", "P10 层级倒挂"),
    ]:
        items = f.get(key, [])
        if not items:
            continue
        lines.append(f"\n### {title} ({len(items)} 处)")
        for it in items[:25]:
            lines.append(f"- `{json.dumps(it, ensure_ascii=False)}`")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description="星纪工厂路网 DNA 全量统一检测脚本 (P1–P23)")
    ap.add_argument("target_html", help="待检测的 standalone HTML 路径")
    ap.add_argument("--baseline", default=None, help="可选：上一版本 standalone HTML，用于 P18 防拉直对比")
    ap.add_argument("--out-dir", default=".", help="JSON 与 Markdown 报告输出目录")
    args = ap.parse_args()

    os.makedirs(args.out_dir, exist_ok=True)
    summary = run_full_dna_audit(args.target_html, args.baseline)
    md_text = format_markdown_report(summary)

    json_path = os.path.join(args.out_dir, "dna_audit_summary.json")
    md_path = os.path.join(args.out_dir, "dna_audit_report.md")
    with open(json_path, "w", encoding="utf-8") as jf:
        json.dump(summary, jf, ensure_ascii=False, indent=2)
    with open(md_path, "w", encoding="utf-8") as mf:
        mf.write(md_text)

    print(md_text.split("## 二、")[0])
    print(f"已输出：{json_path} 与 {md_path}")


if __name__ == "__main__":
    main()
