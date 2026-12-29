#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
星纪工厂 (Gemini06_CrossEra_Exp / 反重力02) — 路网 DNA 全量统一检测脚本 (Shared Audit Suite v1.1)
================================================================================
定位：供 Gemini 与 Antigravity (反重力) 共用、长期保留并共同维护的统一路网 DNA 验收脚本。
核心升级 (v1.0 -> v1.1)：
  1. 彻底移除 scipy 依赖（消除 NumPy 2.x ABI 崩溃风险），内置纯 NumPy Jump Flooding (JFA+1) 精确 SDF。
  2. 地形精度从 96x96 USABLE (70.5m/px) 升级至 800x800/1600x1600 BASE_IMG_SRC 真实山湖像素 (8.38m/px, 0.0px零偏移)，
     并同步校验控制多边形与前端渲染曲线 compute_dual_curve(tension=0.55) 穿山/下水/撞站。
  3. 完整合入并标定 P1–P23 全量规则 + S1/S2 车站渲染 + z0Ring 老城隐藏路 + secR 脱节审计：
     - Q1 (P23): 剔除自身对端主干基点 + 增加前向航向门槛 (dot>=0.25 / 短距>=0.15) + 精确800px地形阻挡 + 山湾豁免
     - Q2 (P18C): 仅考核基线中“健康单弧道路”(flips<=1 & maxAng<32°)，修复蛇形弯绝不误报拉直；同时捕捉弧向反转
     - Q3 (P15): 区分“站内建筑穿模(禁入, >2.5m)”与“站前广场接驳(豁免)”，彻底消除 USABLE 栅格白地误报
     - Q4 (P4):  区分“真连续贴轨骑行(≥40m且夹角<38° / 非跨铁贴轨≥30m / 120m内二次跨铁)”与“正常垂直/斜交道口”
     - Q5 (P18A): 控制折角离散检出 + 步长均衡 CV/相邻比 (P18B) + 渲染曲线极端折弯复检
     - 保留 P1 严检(<=2m)、P6A 合法老城门通道豁免、P6B/P6C 局段平行重叠、P13 含 majR×medMaj 与丁字缺节点、
       P16 多中心稀疏度空白区、P17 含封死终端单段豁免(如 M180)、P19A/B 精确同障碍SDF与双重张量场防误报。

用法：
    python scripts/dna_full_audit.py <target_standalone.html> [--baseline <prev_standalone.html>] [--out-dir <dir>] [--strict]

输出：
    1. 终端分级汇总表 (CRITICAL / WARN / INFO)
    2. <out-dir>/dna_audit_summary.json  (标准化机器可读指标，方便 Before/After Diff)
    3. <out-dir>/dna_audit_report.md     (人类可读全量问题与豁免明细)
"""

import argparse
import base64
import io
import json
import math
import os
import re
import sys
import time
from collections import defaultdict, deque

import numpy as np
from PIL import Image, ImageDraw


# ==============================================================================
# 可协商统一参数配置 (v1.1 实测标定版)
# ==============================================================================
CFG = {
    "SCHEMA_VERSION": "dna_audit_v1.1",
    "JUNCTION_SNAP_M": 4.5,             # 同级节点连通/共享容差 (m)
    "MED_EXIT_STRICT_M": 2.0,           # P1 老城主干出口严检容差 (m)
    "NEAR_DISCONNECT_M": 85.0,          # P9 近距无阻挡断头强制修复上限 (m)
    "RADIATION_RADIUS_M": 120.0,        # majR 单侧辐射半径 (m)
    "RADIATION_OVERLAP_M": 240.0,       # P23 辐射圈重叠阈值 (2 * 120m)
    "P23_FWD_DOT_LONG": 0.25,           # Q1: P23 远距(>85m)前向航向余弦门槛 (~75.5°前锥)
    "P23_FWD_DOT_SHORT": 0.15,          # Q1: P23 短距(<=85m)前向航向余弦门槛
    "P23_COVE_RAY_M": 160.0,            # Q1: 前向山/湖封死山湾探测距离 (m)
    "SHARP_TURN_DEG": 32.0,             # P3/P11 急折单点转角阈值 (°)
    "ACUTE_JUNC_DEG": 48.0,             # P3 路口锐角阈值 (°)
    "MICRO_FOLD_DEG": 100.0,            # P3 极端回折发卡弯阈值 (°)
    "MIN_RADIUS_M": 62.0,               # P11 二级主干最小允许弯道半径 (m)
    "S_WIGGLE_WINDOW_M": 165.0,         # P11 短距 S 型反弯检测窗口 (m)
    "S_WIGGLE_MIN_ANG": 16.0,           # P11 构成 S 弯的单侧最小转角 (°)
    "S_WIGGLE_SUM_ANG": 40.0,           # P11 构成 S 弯的双向转角和 (°)
    "RIGHT_ANGLE_MIN_DEG": 65.0,        # P20 单路中段直角拆分下限 (°)
    "RIGHT_ANGLE_MAX_DEG": 115.0,       # P20 单路中段直角拆分上限 (°)
    "TERRAIN_INTRUDE_LEN_M": 6.0,       # P15 真实像素山/水侵入最小连续长度 (m)
    "STATION_PENETRATE_DEPTH_M": 2.5,   # Q3: 撞入车站框体内部判定深度 (m)
    "STATION_INTRUDE_LEN_M": 6.0,       # Q3: 撞入车站最小连续长度 (m)
    "TERRAIN_SCRAPE_EDT_M": 35.0,       # P19 贴山刮崖预警阈值 (m)
    "RAIL_RIDE_DIST_M": 16.0,           # Q4: 贴轨判定距离 (m)
    "RAIL_RIDE_MIN_LEN_M": 40.0,        # Q4: 跨铁/连续贴轨骑行最小连续长度 (m)
    "RAIL_RIDE_NONCROSS_LEN_M": 30.0,   # Q4: 非跨铁平行贴轨最小连续长度 (m)
    "RAIL_RIDE_MAX_ANG_DEG": 38.0,      # Q4: 平行贴轨最大夹角 (°; >=40°单次跨铁视为正常道口)
    "RAIL_DOUBLE_CROSS_SPAN_M": 120.0,  # Q4: 短距二次跨铁穿插判定跨度 (m)
    "RAIL_PAR_SWING_M": 45.0,           # P21 伴铁主干道等距带最大允许摆幅 (m)
    "T_JUNC_BEND_DEG": 12.0,            # P17 贯穿主线在 T 路口迎合折弯预警角 (°)
    "ARC_FLATTEN_RATIO": 0.78,          # Q2: P18C 健康单弧基线弧矢衰减阈值 (<78%)
    "FACET_LONG_SEG_M": 42.0,           # Q5: P18A 折线感长弦阈值 (m)
    "FACET_MIN_ANG_DEG": 13.0,          # Q5: P18A 折线感最小折角 (°)
    "FACET_JUMP_DEG": 16.0,             # Q5: P18A 折线感相邻转角突变阈值 (°)
    "STEP_CV_MAX": 0.35,                # P18B 步长变异系数上限
    "STEP_ADJ_RATIO_MAX": 2.8,          # P18B 相邻段长比上限
    "Z0_PENETRATE_M": 4.0,              # P6A 现代路侵入 z0Ring 判定深度 (m)
    "Z0_CLEAN_GATE_MAX_M": 35.0,        # P6A 老城门合法接驳最大缓冲深度 (m)
    "P16_MIN_VOID_HA": 18.0,            # P16 稀疏度空白区最小面积 (ha)
    "P16_REACH_R_M": 2350.0,            # P16 城市开发圈半径 (m)
}


# ==============================================================================
# 基础几何与纯 NumPy 高精度栅格工具 (零 scipy 依赖)
# ==============================================================================
def extract_editor_assets(html_path):
    """提取 MAP_DATA、BASE_IMG_SRC 及 HTML 源码。"""
    with open(html_path, "r", encoding="utf-8") as f:
        text = f.read()
    m = re.search(r"const MAP_DATA\s*=\s*(\{[\s\S]*?\});\r?\n", text)
    if not m:
        raise ValueError(f"未在 {html_path} 中找到 const MAP_DATA")
    md = json.loads(m.group(1))
    m_img = re.search(r'const BASE_IMG_SRC\s*=\s*"data:image/[^;]+;base64,([^"]+)";', text)
    base_arr = None
    if m_img:
        pil_im = Image.open(io.BytesIO(base64.b64decode(m_img.group(1)))).convert("RGB")
        base_arr = np.array(pil_im, dtype=np.int16)
    return md, base_arr, text


def dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def r1(v):
    return round(float(v), 1)


def r2(v):
    return round(float(v), 2)


def poly_len(pts):
    return sum(dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))


def point_in_poly(pt, poly):
    if not poly or len(poly) < 3:
        return False
    x, y = pt[0], pt[1]
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def seg_intersection(a, b, c, d):
    ax, ay = a
    bx, by = b
    cx, cy = c
    dx, dy = d
    rx, ry = bx - ax, by - ay
    sx, sy = dx - cx, dy - cy
    denom = rx * sy - ry * sx
    if abs(denom) < 1e-9:
        return None
    qpx, qpy = cx - ax, cy - ay
    t = (qpx * sy - qpy * sx) / denom
    u = (qpx * ry - qpy * rx) / denom
    if 0.0 <= t <= 1.0 and 0.0 <= u <= 1.0:
        return ([ax + t * rx, ay + t * ry], t, u)
    return None


def seg_intersect_strict(a, b, c, d):
    def ccw(p1, p2, p3):
        return (p3[1] - p1[1]) * (p2[0] - p1[0]) - (p2[1] - p1[1]) * (p3[0] - p1[0])
    d1, d2 = ccw(a, b, c), ccw(a, b, d)
    d3, d4 = ccw(c, d, a), ccw(c, d, b)
    return (((d1 > 0 and d2 < 0) or (d1 < 0 and d2 > 0)) and
            ((d3 > 0 and d4 < 0) or (d3 < 0 and d4 > 0)))


def pt_to_seg_full(pt, a, b):
    px, py = pt
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    l2 = dx * dx + dy * dy
    raw_t = ((px - ax) * dx + (py - ay) * dy) / l2 if l2 > 1e-9 else 0.0
    t = max(0.0, min(1.0, raw_t))
    qx, qy = ax + t * dx, ay + t * dy
    return math.hypot(px - qx, py - qy), [qx, qy], (dx, dy), raw_t, t


def pt_to_poly_full(pt, poly, ux=0.0, uy=0.0, closed=False):
    bd = 1e18
    bq = poly[0]
    bdir = (1.0, 0.0)
    bseg = 0
    bcos = 0.0
    bclamped = False
    blong = 0.0
    n_segs = len(poly) if closed else len(poly) - 1
    for i in range(n_segs):
        a = poly[i]
        b = poly[(i + 1) % len(poly)]
        d, q, dv, raw_t, t = pt_to_seg_full(pt, a, b)
        if d < bd:
            bd, bq, bdir, bseg = d, q, dv, i
            ol = math.hypot(dv[0], dv[1]) or 1.0
            tx, ty = dv[0] / ol, dv[1] / ol
            bcos = abs(ux * tx + uy * ty)
            bclamped = (not closed) and ((i == 0 and raw_t < 0.0) or (i == len(poly) - 2 and raw_t > 1.0))
            blong = (abs((pt[0] - q[0]) * tx + (pt[1] - q[1]) * ty) / d) if d > 1e-6 else 0.0
    return bd, bq, bdir, bseg, bcos, bclamped, blong


def pt_to_poly(pt, poly, closed=False):
    bd, bq, bdir, _, _, _, _ = pt_to_poly_full(pt, poly, closed=closed)
    return bd, bq, bdir


def dir_out(pts, is_start):
    a = pts[0] if is_start else pts[-1]
    b = pts[1] if is_start else pts[-2]
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy) or 1.0
    return (dx / L, dy / L)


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


def vertex_turn_stats(pts, min_seg=0.5):
    """计算控制点逐顶点有符号转角与等效曲率半径（min_seg=0.5m，绝不漏检 2m 级回折微刺）。"""
    n = len(pts)
    cum_s = [0.0]
    for i in range(1, n):
        cum_s.append(cum_s[-1] + dist(pts[i - 1], pts[i]))
    angs = []
    for i in range(1, n - 1):
        v1 = (pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
        v2 = (pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])
        l1, l2 = math.hypot(*v1), math.hypot(*v2)
        if l1 < min_seg or l2 < min_seg:
            continue
        dot = max(-1.0, min(1.0, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)))
        cross = v1[0] * v2[1] - v1[1] * v2[0]
        ar = math.acos(dot)
        ad = math.degrees(ar) * (1.0 if cross >= 0 else -1.0)
        R = (0.5 * min(l1, l2)) / math.tan(max(1e-4, ar * 0.5)) if ar > 0.02 else 9999.0
        angs.append((i, ad, l1, l2, R, cum_s[i]))
    return angs, cum_s[-1]


def count_sign_flips(angs, min_deg=8.0):
    flips, last_s = 0, 0
    for a in angs:
        if abs(a[1]) >= min_deg:
            s = 1 if a[1] > 0 else -1
            if last_s != 0 and s != last_s:
                flips += 1
            last_s = s
    return flips


def jfa_edt(mask):
    """纯 NumPy Jump Flooding Algorithm (JFA+1) 精确欧氏距离变换，零 scipy 依赖。"""
    hh, ww = mask.shape
    yy, xx = np.indices((hh, ww), dtype=np.int32)
    sy = np.where(mask, yy, -100000)
    sx = np.where(mask, xx, -100000)
    best_d2 = np.where(mask, 0, 10**9).astype(np.int64)
    step = 1
    while (step << 1) < max(hh, ww):
        step <<= 1
    steps = []
    while step >= 1:
        steps.append(step)
        step >>= 1
    steps.append(1)
    for st in steps:
        for dy in (-st, 0, st):
            for dx in (-st, 0, st):
                if dy == 0 and dx == 0:
                    continue
                y0_d = max(0, -dy)
                y1_d = min(hh, hh - dy)
                x0_d = max(0, -dx)
                x1_d = min(ww, ww - dx)
                if y0_d >= y1_d or x0_d >= x1_d:
                    continue
                cy = sy[y0_d + dy:y1_d + dy, x0_d + dx:x1_d + dx]
                cx = sx[y0_d + dy:y1_d + dy, x0_d + dx:x1_d + dx]
                valid = cy >= 0
                if not np.any(valid):
                    continue
                dy_v = yy[y0_d:y1_d, x0_d:x1_d].astype(np.int64) - cy.astype(np.int64)
                dx_v = xx[y0_d:y1_d, x0_d:x1_d].astype(np.int64) - cx.astype(np.int64)
                d2 = dy_v * dy_v + dx_v * dx_v
                cur = best_d2[y0_d:y1_d, x0_d:x1_d]
                upd = valid & (d2 < cur)
                if np.any(upd):
                    cur[upd] = d2[upd]
                    sy[y0_d:y1_d, x0_d:x1_d][upd] = cy[upd]
                    sx[y0_d:y1_d, x0_d:x1_d][upd] = cx[upd]
    return np.sqrt(best_d2.astype(np.float32)), sy, sx


def smooth2d_gauss(arr, r=2):
    k = np.exp(-0.5 * (np.arange(-r * 2, r * 2 + 1) / float(r)) ** 2)
    k /= k.sum()
    tmp = np.apply_along_axis(lambda m: np.convolve(np.pad(m, len(k) // 2, mode="edge"), k, mode="valid"), 1, arr)
    return np.apply_along_axis(lambda m: np.convolve(np.pad(m, len(k) // 2, mode="edge"), k, mode="valid"), 0, tmp)


def build_exact_terrain_field(md, base_arr):
    """基于 1600x1600 BASE_IMG_SRC 构建零偏移 800x800 精确山/湖障碍连通域与 SDF 场（无 BASE_IMG_SRC 时退回 USABLE）。"""
    HALF = float(md["half"])
    WORLD = 2.0 * HALF
    TN = int(md["tn"])
    USABLE = np.frombuffer(base64.b64decode(md["usableB64"]), dtype=np.uint8).reshape((TN, TN))

    if base_arr is not None:
        BH16, BW16, _ = base_arr.shape
        is_mtn16 = (
            ((base_arr[:, :, 0] >= 185) & (base_arr[:, :, 0] <= 228) &
             (base_arr[:, :, 1] >= 188) & (base_arr[:, :, 1] <= 228) &
             (base_arr[:, :, 2] >= 165) & (base_arr[:, :, 2] <= 216) &
             ((base_arr[:, :, 1] - base_arr[:, :, 2]) >= 6) &
             (np.abs(base_arr[:, :, 0] - base_arr[:, :, 1]) <= 8))
            |
            ((base_arr[:, :, 0] >= 120) & (base_arr[:, :, 0] <= 188) &
             (base_arr[:, :, 1] >= 126) & (base_arr[:, :, 1] <= 192) &
             (base_arr[:, :, 2] >= 100) & (base_arr[:, :, 2] <= 168) &
             ((base_arr[:, :, 1] - base_arr[:, :, 2]) >= 12) &
             (np.abs(base_arr[:, :, 0] - base_arr[:, :, 1]) <= 12))
        )
        is_wat16 = ((base_arr[:, :, 2] - base_arr[:, :, 0] >= 22) &
                    (base_arr[:, :, 2] >= 200) & (base_arr[:, :, 1] >= 180))
        obs16 = (is_mtn16 | is_wat16).astype(np.uint8)
        SH, SW = BH16 // 2, BW16 // 2
        obs_cnt = obs16[0::2, 0::2] + obs16[1::2, 0::2] + obs16[0::2, 1::2] + obs16[1::2, 1::2]
        obs_mask = obs_cnt >= 2

        # 连通域去杂斑 (<12px) 并标记各山/湖 ID（供 P19A 同障碍 SDF 判定）
        obs_lbl = np.zeros((SH, SW), dtype=np.int32)
        cid = 0
        ys_all, xs_all = np.where(obs_mask)
        for y0, x0 in zip(ys_all.tolist(), xs_all.tolist()):
            if obs_lbl[y0, x0] != 0:
                continue
            cid += 1
            q = deque([(y0, x0)])
            obs_lbl[y0, x0] = cid
            cells = [(y0, x0)]
            while q:
                cy, cx = q.popleft()
                for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < SH and 0 <= nx < SW and obs_mask[ny, nx] and obs_lbl[ny, nx] == 0:
                        obs_lbl[ny, nx] = cid
                        q.append((ny, nx))
                        cells.append((ny, nx))
            if len(cells) < 12:
                for cy, cx in cells:
                    obs_lbl[cy, cx] = 0
                    obs_mask[cy, cx] = False

        clean_obs = obs_lbl > 0
        px_m = WORLD / float(SW)
        edt_px, near_y, near_x = jfa_edt(clean_obs)
        edt_m = edt_px * px_m
        edt_sm = smooth2d_gauss(edt_m, r=2)
        gy_img, gx_img = np.gradient(edt_sm, px_m)

        def sample_sdf_full(wx, wy):
            px = max(0, min(SW - 1, int(round(((wx + HALF) / WORLD) * (SW - 1)))))
            py = max(0, min(SH - 1, int(round(((HALF - wy) / WORLD) * (SH - 1)))))
            d = float(edt_m[py, px])
            ny, nx = int(near_y[py, px]), int(near_x[py, px])
            c_id = int(obs_lbl[ny, nx]) if 0 <= ny < SH and 0 <= nx < SW else 0
            gx = float(gx_img[py, px])
            gy = -float(gy_img[py, px])
            gn = math.hypot(gx, gy)
            if gn > 1e-5:
                gx /= gn
                gy /= gn
            return d, c_id, gx, gy

        def sample_pixel_class(wx, wy):
            px = max(0, min(BW16 - 1, int(((wx + HALF) / WORLD) * BW16)))
            py = max(0, min(BH16 - 1, int(((HALF - wy) / WORLD) * BH16)))
            if is_wat16[py, px]:
                return "water"
            if is_mtn16[py, px]:
                return "mountain"
            return "land"

        return {
            "mode": f"BASE_IMG_SRC_exact_{SW}x{SH} ({px_m:.2f}m/px)",
            "sample_sdf_full": sample_sdf_full,
            "sample_pixel_class": sample_pixel_class,
            "obs16": obs16,
        }

    # Fallback: USABLE 96x96 via pure-NumPy JFA (for synthetic tests without BASE_IMG_SRC)
    obs_mask = (USABLE == 0)
    px_m = WORLD / float(TN - 1)
    edt_px, near_y, near_x = jfa_edt(obs_mask)
    edt_m = edt_px * px_m
    gy_img, gx_img = np.gradient(edt_m, px_m)

    def sample_sdf_full_fb(wx, wy):
        ix = max(0, min(TN - 1, int(round(((wx + HALF) / WORLD) * (TN - 1)))))
        iy = max(0, min(TN - 1, int(round(((wy + HALF) / WORLD) * (TN - 1)))))
        d = float(edt_m[iy, ix])
        gx, gy = float(gx_img[iy, ix]), float(gy_img[iy, ix])
        gn = math.hypot(gx, gy)
        if gn > 1e-5:
            gx /= gn
            gy /= gn
        return d, (1 if d <= 240.0 else 0), gx, gy

    def sample_pixel_class_fb(wx, wy):
        ix = max(0, min(TN - 1, int(round(((wx + HALF) / WORLD) * (TN - 1)))))
        iy = max(0, min(TN - 1, int(round(((wy + HALF) / WORLD) * (TN - 1)))))
        return "mountain" if USABLE[iy, ix] == 0 else "land"

    return {
        "mode": f"USABLE_fallback_{TN}x{TN} ({px_m:.2f}m/px)",
        "sample_sdf_full": sample_sdf_full_fb,
        "sample_pixel_class": sample_pixel_class_fb,
    }


def make_theta_sampler(md):
    HALF = float(md["half"])
    WORLD = 2.0 * HALF
    TN = int(md["tn"])
    THETA = np.frombuffer(base64.b64decode(md["thetaB64"]), dtype=np.uint8).reshape((TN, TN))

    def sample_theta(wx, wy):
        ix = max(0, min(TN - 1, int(round(((wx + HALF) / WORLD) * (TN - 1)))))
        iy = max(0, min(TN - 1, int(round(((wy + HALF) / WORLD) * (TN - 1)))))
        return (float(THETA[iy, ix]) / 255.0) * math.pi

    return sample_theta


def compute_dual_curve(ctrl, sample_theta, tensor_w=0.55, sub=6):
    """与前端编辑器 100% 同构的张量协同三次 Hermite 曲线渲染采样。"""
    if len(ctrl) <= 2:
        return [list(p) for p in ctrl]
    n = len(ctrl)
    tans = []
    for i in range(n):
        if i == 0:
            dx, dy = ctrl[1][0] - ctrl[0][0], ctrl[1][1] - ctrl[0][1]
        elif i == n - 1:
            dx, dy = ctrl[-1][0] - ctrl[-2][0], ctrl[-1][1] - ctrl[-2][1]
        else:
            dx, dy = ctrl[i + 1][0] - ctrl[i - 1][0], ctrl[i + 1][1] - ctrl[i - 1][1]
        L = math.hypot(dx, dy) or 1.0
        gx, gy = dx / L, dy / L
        th = sample_theta(ctrl[i][0], ctrl[i][1])
        cands = [
            (math.cos(th), math.sin(th)),
            (-math.cos(th), -math.sin(th)),
            (-math.sin(th), math.cos(th)),
            (math.sin(th), -math.cos(th)),
        ]
        tx, ty = max(cands, key=lambda v: v[0] * gx + v[1] * gy)
        mx = gx * (1.0 - tensor_w) + tx * tensor_w
        my = gy * (1.0 - tensor_w) + ty * tensor_w
        ml = math.hypot(mx, my) or 1.0
        tans.append((mx / ml, my / ml))
    out = [list(ctrl[0])]
    for i in range(n - 1):
        p0, p1 = ctrl[i], ctrl[i + 1]
        seg_l = dist(p0, p1)
        m0x, m0y = tans[i][0] * seg_l, tans[i][1] * seg_l
        m1x, m1y = tans[i + 1][0] * seg_l, tans[i + 1][1] * seg_l
        for s in range(1, sub + 1):
            t = s / sub
            t2, t3 = t * t, t * t * t
            out.append([
                (2 * t3 - 3 * t2 + 1) * p0[0] + (t3 - 2 * t2 + t) * m0x + (-2 * t3 + 3 * t2) * p1[0] + (t3 - t2) * m1x,
                (2 * t3 - 3 * t2 + 1) * p0[1] + (t3 - 2 * t2 + t) * m0y + (-2 * t3 + 3 * t2) * p1[1] + (t3 - t2) * m1y,
            ])
    return out


# ==============================================================================
# 核心 DNA 全量审计引擎 (P0–P23 + 车站/老城/次干完整性)
# ==============================================================================
def run_full_dna_audit_data(md, base_arr=None, html_text="", target_name="in_memory",
                            baseline_md=None, baseline_name=None, run_p16=True,
                            precomputed_terrain=None):
    t0 = time.perf_counter()
    HALF = float(md["half"])
    WORLD = 2.0 * HALF

    terrain = precomputed_terrain if precomputed_terrain is not None else build_exact_terrain_field(md, base_arr)
    sample_sdf_full = terrain["sample_sdf_full"]
    sample_pixel_class = terrain["sample_pixel_class"]
    sample_theta = make_theta_sampler(md)

    def sample_sdf(wx, wy):
        return sample_sdf_full(wx, wy)[0]

    def cross_diff_deg(a1, a2):
        d = abs((a1 - a2) % (math.pi / 2.0))
        return math.degrees(min(d, (math.pi / 2.0) - d))

    def seg_tensor_err(p1, p2):
        dx, dy = p2[0] - p1[0], p2[1] - p1[1]
        if math.hypot(dx, dy) < 1e-3:
            return 0.0
        th = sample_theta(0.5 * (p1[0] + p2[0]), 0.5 * (p1[1] + p2[1]))
        return cross_diff_deg(math.atan2(dy, dx), th)

    z0_ring = md.get("z0Ring", [])
    med_typed = md.get("medRoadsTyped", [])
    med_maj = [pts for tier, pts in med_typed if tier == 0 and len(pts) >= 2]
    med_sec = [pts for tier, pts in med_typed if tier == 1 and len(pts) >= 2]
    med_t3 = [pts for tier, pts in med_typed if tier == 2 and len(pts) >= 2]
    med_all = [pts for _, pts in med_typed if len(pts) >= 2]
    exits = md.get("exits", [])
    stations = [s["rect"] for s in md.get("stations", []) if isinstance(s, dict) and s.get("rect")]

    rail_polys, rail_segs = [], []
    for rl in md.get("rails", []):
        pts = rl.get("pts", rl) if isinstance(rl, dict) else rl
        if isinstance(pts, list) and len(pts) >= 2:
            rail_polys.append(pts)
            for i in range(len(pts) - 1):
                rail_segs.append((pts[i], pts[i + 1]))

    if rail_segs:
        _r_ax = np.array([s[0][0] for s in rail_segs], dtype=np.float64)
        _r_ay = np.array([s[0][1] for s in rail_segs], dtype=np.float64)
        _r_dx = np.array([s[1][0] - s[0][0] for s in rail_segs], dtype=np.float64)
        _r_dy = np.array([s[1][1] - s[0][1] for s in rail_segs], dtype=np.float64)
        _r_l2 = np.maximum(1e-9, _r_dx * _r_dx + _r_dy * _r_dy)
    else:
        _r_ax = _r_ay = _r_dx = _r_dy = _r_l2 = np.empty(0, dtype=np.float64)

    def pt_to_rail(pt):
        if len(_r_ax) == 0:
            return 1e18, pt, (1.0, 0.0)
        px, py = pt[0], pt[1]
        t = np.clip(((px - _r_ax) * _r_dx + (py - _r_ay) * _r_dy) / _r_l2, 0.0, 1.0)
        qx = _r_ax + t * _r_dx
        qy = _r_ay + t * _r_dy
        d2 = (px - qx) ** 2 + (py - qy) ** 2
        bi = int(np.argmin(d2))
        return math.sqrt(float(d2[bi])), [float(qx[bi]), float(qy[bi])], (float(_r_dx[bi]), float(_r_dy[bi]))

    def seg_hits_rail(a, b):
        ax0, ax1 = min(a[0], b[0]), max(a[0], b[0])
        ay0, ay1 = min(a[1], b[1]), max(a[1], b[1])
        for c, d in rail_segs:
            if max(c[0], d[0]) < ax0 or min(c[0], d[0]) > ax1 or max(c[1], d[1]) < ay0 or min(c[1], d[1]) > ay1:
                continue
            if seg_intersect_strict(a, b, c, d):
                return True
        return False

    def seg_clear_exact(a, b, min_sdf=12.0, allow_rail=False):
        L = dist(a, b)
        steps = max(3, int(math.ceil(L / 6.0)))
        for k in range(1, steps):
            t = k / steps
            x = a[0] + (b[0] - a[0]) * t
            y = a[1] + (b[1] - a[1]) * t
            if point_in_poly((x, y), z0_ring):
                return False
            if sample_pixel_class(x, y) in ("mountain", "water") or sample_sdf(x, y) < min_sdf:
                return False
            if any(point_in_poly((x, y), rc) for rc in stations):
                return False
        if not allow_rail and seg_hits_rail(a, b):
            return False
        return True

    def ray_obs_blocked(pt, ux, uy, max_d=380.0):
        def single_ray(ang_off, lim):
            ca, sa = math.cos(ang_off), math.sin(ang_off)
            rx, ry = ux * ca - uy * sa, ux * sa + uy * ca
            for d_step in range(18, int(lim) + 1, 14):
                wx, wy = pt[0] + rx * d_step, pt[1] + ry * d_step
                if abs(wx) >= HALF - 25 or abs(wy) >= HALF - 25:
                    return True
                if sample_pixel_class(wx, wy) in ("mountain", "water") or sample_sdf(wx, wy) <= 14.0:
                    return True
            return False
        if single_ray(0.0, max_d):
            return True
        if single_ray(math.radians(44.0), 260.0) and single_ray(math.radians(-44.0), 260.0):
            return True
        return False

    all_maj = [r for r in md["roads"] if r.get("tier") == "majR" and len(r.get("ctrl", [])) >= 2]
    sec = [r for r in md["roads"] if r.get("tier") == "secR" and len(r.get("ctrl", [])) >= 2]
    art_bg = [pl for pl in md.get("artBg", []) if len(pl) >= 2]

    findings = defaultdict(list)
    metrics = {}

    # --- P0: 零长度退化幽灵道路 ---
    maj = []
    for r in all_maj:
        L = poly_len(r["ctrl"])
        if L < 2.0:
            findings["P0_zero_len_ghost"].append({
                "id": r["id"], "len_m": r2(L), "pos": [r1(r["ctrl"][0][0]), r1(r["ctrl"][0][1])]
            })
        else:
            maj.append(r)
    maj_by_id = {r["id"]: r for r in maj}
    maj_curves = {r["id"]: compute_dual_curve(r["ctrl"], sample_theta, 0.55, 6) for r in maj}

    base_maj = {}
    if baseline_md is not None:
        base_maj = {r["id"]: r["ctrl"] for r in baseline_md["roads"] if r.get("tier") == "majR" and len(r.get("ctrl", [])) >= 2}

    # 收集老城外缘路端
    med_ends = []
    for idx, (tier, pts) in enumerate(med_typed):
        if not pts or len(pts) < 2:
            continue
        for p in (pts[0], pts[-1]):
            d_ring = pt_to_poly(p, z0_ring, closed=True)[0] if z0_ring else 999.0
            med_ends.append({"idx": idx, "tier": tier, "pt": p, "dRing": d_ring})

    # --- S1/S2 & H: 车站矢量渲染与老城下隐藏现代路 ---
    if html_text:
        has_vec_st = bool(md.get("stations")) and ("MAP_DATA.stations" in html_text)
        if not has_vec_st:
            findings["S_station_render_or_hidden_z0"].append({
                "kind": "S1_S2_missing_vector_stations",
                "reason": "编辑器未启用顶层矢量 MAP_DATA.stations 渲染"
            })
    if z0_ring:
        hidden_sec = [s["id"] for s in sec if any(point_in_poly(p, z0_ring) and pt_to_poly(p, z0_ring, closed=True)[0] > 4.0 for p in s["ctrl"])]
        hidden_art = sum(1 for pl in art_bg if any(point_in_poly(p, z0_ring) and pt_to_poly(p, z0_ring, closed=True)[0] > 4.0 for p in pl))
        if hidden_sec or hidden_art:
            findings["S_station_render_or_hidden_z0"].append({
                "kind": "H_hidden_modern_in_z0",
                "hidden_sec_cnt": len(hidden_sec), "hidden_art_cnt": hidden_art,
                "sample_sec": hidden_sec[:5]
            })
        metrics["H_hidden_sec_in_z0"] = len(hidden_sec)
        metrics["H_hidden_artBg_in_z0"] = hidden_art

    # --- P1: 老城主干出口严检 (<=2.0m) ---
    checked_exits = [{"src": f"exits#{i}", "pt": ex} for i, ex in enumerate(exits)]
    for me in med_ends:
        if me["tier"] != 0 or me["dRing"] > 28.0:
            continue
        if not any(dist(ce["pt"], me["pt"]) < 4.0 for ce in checked_exits):
            checked_exits.append({"src": f"medMaj#{me['idx']}", "pt": me["pt"]})
    med_linked = 0
    for ex in checked_exits:
        best_d, best_id = 1e18, None
        for r in maj:
            d, _, _ = pt_to_poly(ex["pt"], r["ctrl"])
            if d < best_d:
                best_d, best_id = d, r["id"]
        if best_d <= CFG["MED_EXIT_STRICT_M"]:
            med_linked += 1
        else:
            findings["P1_med_exit_unlinked"].append({
                "src": ex["src"], "near_majR": best_id, "gap_m": r1(best_d),
                "pos": [r1(ex["pt"][0]), r1(ex["pt"][1])]
            })
    metrics["P1_med_gate_links"] = med_linked

    # --- P6A: 现代主干越界扎入老城 z0Ring（含单调城门合法接驳豁免，消除 M282 重采样假阳性！） ---
    if z0_ring:
        for r in maj:
            pts = r["ctrl"]
            inside_segs = []
            max_depth = 0.0
            min_med_dist = 1e18
            deep_pos = None
            for i in range(len(pts) - 1):
                a, b = pts[i], pts[i + 1]
                mid = [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])]
                depths = [pt_to_poly(p, z0_ring, closed=True)[0] for p in (a, mid, b) if point_in_poly(p, z0_ring)]
                seg_d = max(depths) if depths else 0.0
                if seg_d > CFG["Z0_PENETRATE_M"]:
                    inside_segs.append(i)
                    if seg_d > max_depth:
                        max_depth = seg_d
                        deep_pos = mid
                    for mp in med_all:
                        dm = pt_to_poly(mid, mp)[0]
                        if dm < min_med_dist:
                            min_med_dist = dm
            if inside_segs and max_depth > CFG["Z0_PENETRATE_M"]:
                # 校验是否为“合法单端老城门通道”：仅连续尾部（从0开始或到n-2结束）平滑直抵合法 medMaj 端口 (<=2m)，无内部急拐，深度 <=35m 且不贴压无关老城路！
                is_prefix = (inside_segs == list(range(len(inside_segs))))
                is_suffix = (inside_segs == list(range(len(pts) - 1 - len(inside_segs), len(pts) - 1)))
                in_a = point_in_poly(pts[0], z0_ring) and pt_to_poly(pts[0], z0_ring, closed=True)[0] > CFG["Z0_PENETRATE_M"]
                in_b = point_in_poly(pts[-1], z0_ring) and pt_to_poly(pts[-1], z0_ring, closed=True)[0] > CFG["Z0_PENETRATE_M"]
                clean_gate = False
                if (is_prefix or is_suffix) and (in_a != in_b) and max_depth <= CFG["Z0_CLEAN_GATE_MAX_M"]:
                    end_pt = pts[0] if in_a else pts[-1]
                    touches_valid_med = any(
                        (e["dRing"] <= 28.0 or (e["tier"] == 0 and e["dRing"] <= CFG["Z0_CLEAN_GATE_MAX_M"])) and dist(end_pt, e["pt"]) <= 2.0
                        for e in med_ends
                    )
                    # 检查城内子段是否平顺（无 >=25° 折角）且距非目标老城路 >=6m
                    sub_v = pts[:len(inside_segs) + 1] if in_a else pts[len(pts) - 1 - len(inside_segs):]
                    sub_angs, _ = vertex_turn_stats(sub_v)
                    max_sub_turn = max((abs(a[1]) for a in sub_angs), default=0.0)
                    if touches_valid_med and max_sub_turn < 25.0 and (min_med_dist >= 6.0 or max_depth <= 6.0):
                        clean_gate = True
                if clean_gate:
                    findings["P6A_clean_gate_exempt"].append({
                        "id": r["id"], "depth_m": r1(max_depth), "segs": len(inside_segs),
                        "pos": [r1(deep_pos[0]), r1(deep_pos[1])]
                    })
                else:
                    findings["P6A_z0_intrusion"].append({
                        "id": r["id"], "depth_m": r1(max_depth), "segs": len(inside_segs),
                        "min_med_dist_m": r1(min_med_dist),
                        "pos": [r1(deep_pos[0]), r1(deep_pos[1])]
                    })

    # --- P5: 游离孤岛断网连通分量 ---
    adj = defaultdict(set)
    maj_bboxes = [
        (min(p[0] for p in r["ctrl"]), max(p[0] for p in r["ctrl"]),
         min(p[1] for p in r["ctrl"]), max(p[1] for p in r["ctrl"]))
        for r in maj
    ]
    for i in range(len(maj)):
        bA = maj_bboxes[i]
        pA = maj[i]["ctrl"]
        for j in range(i + 1, len(maj)):
            bB = maj_bboxes[j]
            if bA[1] + 6 < bB[0] or bB[1] + 6 < bA[0] or bA[3] + 6 < bB[2] or bB[3] + 6 < bA[2]:
                continue
            pB = maj[j]["ctrl"]
            conn = (any(pt_to_poly(p, pB)[0] <= CFG["JUNCTION_SNAP_M"] for p in (pA[0], pA[-1])) or
                    any(pt_to_poly(p, pA)[0] <= CFG["JUNCTION_SNAP_M"] for p in (pB[0], pB[-1])))
            if conn:
                adj[maj[i]["id"]].add(maj[j]["id"])
                adj[maj[j]["id"]].add(maj[i]["id"])
    med_hub_ids = [
        r["id"] for r in maj
        if any(pt_to_poly(r["ctrl"][ei], mp)[0] <= CFG["JUNCTION_SNAP_M"] for ei in (0, -1) for mp in med_all)
    ]
    for a_id in med_hub_ids:
        for b_id in med_hub_ids:
            if a_id != b_id:
                adj[a_id].add(b_id)
    vis, comps = set(), []
    for r in maj:
        rid = r["id"]
        if rid in vis:
            continue
        q = deque([rid])
        vis.add(rid)
        comp = []
        while q:
            u = q.popleft()
            comp.append(u)
            for v in adj[u]:
                if v not in vis:
                    vis.add(v)
                    q.append(v)
        comps.append(comp)
    comps.sort(key=len, reverse=True)
    for comp in comps[1:]:
        findings["P5_isolated_components"].append({"size": len(comp), "roads": comp[:10]})
    metrics["P5_component_count"] = len(comps)

    # --- P2 / P9 / P10 / P23(Q1校准): 断头、近距断连、层级倒挂、前向无阻挡辐射断头 ---
    sec_bboxes = [
        (min(p[0] for p in s["ctrl"]), max(p[0] for p in s["ctrl"]),
         min(p[1] for p in s["ctrl"]), max(p[1] for p in s["ctrl"]))
        for s in sec
    ]
    med_maj_bboxes = [
        (min(p[0] for p in mp), max(p[0] for p in mp), min(p[1] for p in mp), max(p[1] for p in mp))
        for mp in med_maj
    ]
    med_all_bboxes = [
        (min(p[0] for p in mp), max(p[0] for p in mp), min(p[1] for p in mp), max(p[1] for p in mp))
        for mp in med_all
    ]
    med_low = med_sec + med_t3
    med_low_bboxes = [
        (min(p[0] for p in mp), max(p[0] for p in mp), min(p[1] for p in mp), max(p[1] for p in mp))
        for mp in med_low
    ]
    def pt_bbox_lb(pt, bb):
        dx = max(bb[0] - pt[0], 0.0, pt[0] - bb[1])
        dy = max(bb[2] - pt[1], 0.0, pt[1] - bb[3])
        return math.hypot(dx, dy)

    dangling_all = 0
    for r in maj:
        pts = r["ctrl"]
        for ei, end_lbl in ((0, "A"), (len(pts) - 1, "B")):
            ep = pts[ei]
            other_end = pts[-1] if ei == 0 else pts[0]
            if min(HALF - abs(ep[0]), HALF - abs(ep[1])) <= 40.0:
                continue
            # 检查是否连上同级 majR 或 老城主干 medMaj (带 AABB 剪枝)
            bd_m, bq_m, bid_m = 1e18, None, None
            bd_m_excl_base, bq_eb, bid_eb = 1e18, None, None
            for oi, o in enumerate(maj):
                if o["id"] == r["id"]:
                    continue
                lb = pt_bbox_lb(ep, maj_bboxes[oi])
                if lb >= bd_m and lb >= bd_m_excl_base:
                    continue
                d, q, _ = pt_to_poly(ep, o["ctrl"])
                if d < bd_m:
                    bd_m, bq_m, bid_m = d, q, o["id"]
                if dist(q, other_end) >= 12.0 and d < bd_m_excl_base:
                    bd_m_excl_base, bq_eb, bid_eb = d, q, o["id"]
            bd_med_maj = 1e18
            for mi, mp in enumerate(med_maj):
                if pt_bbox_lb(ep, med_maj_bboxes[mi]) >= bd_med_maj:
                    continue
                d = pt_to_poly(ep, mp)[0]
                if d < bd_med_maj:
                    bd_med_maj = d
            if min(bd_m, bd_med_maj) <= CFG["JUNCTION_SNAP_M"]:
                continue

            # 若端点挂在老城低级路 (medSec/medT3) 上 -> P10
            bd_med_low = 1e18
            for mi, mp in enumerate(med_low):
                if pt_bbox_lb(ep, med_low_bboxes[mi]) > CFG["JUNCTION_SNAP_M"]:
                    continue
                d = pt_to_poly(ep, mp)[0]
                if d < bd_med_low:
                    bd_med_low = d
            in_z0 = point_in_poly(ep, z0_ring) and pt_to_poly(ep, z0_ring, closed=True)[0] > 4.0
            if bd_med_low <= CFG["JUNCTION_SNAP_M"]:
                findings["P10_hierarchy_inversion"].append({
                    "id": r["id"], "end": end_lbl, "sub": "老城低级路挂接",
                    "dist_medMaj_m": r1(bd_med_maj), "pos": [r1(ep[0]), r1(ep[1])]
                })
                continue
            if in_z0:
                continue

            dangling_all += 1
            bd_sec = 1e18
            for si, s in enumerate(sec):
                if pt_bbox_lb(ep, sec_bboxes[si]) > CFG["JUNCTION_SNAP_M"]:
                    continue
                d = pt_to_poly(ep, s["ctrl"])[0]
                if d < bd_sec:
                    bd_sec = d
            if bd_sec <= CFG["JUNCTION_SNAP_M"]:
                findings["P10_hierarchy_inversion"].append({
                    "id": r["id"], "end": end_lbl, "sub": "现代次干挂接",
                    "nearest_majR": bid_eb or bid_m, "dist_majR_m": r1(bd_m_excl_base if bq_eb else bd_m),
                    "pos": [r1(ep[0]), r1(ep[1])]
                })

            # Q1 标定后的 P9 & P23 检测（使用剔除自身对端基点的目标 + 前向航向 dot + 精确 800px SDF + 山湾豁免）
            if bq_eb is not None and bd_m_excl_base < CFG["RADIATION_OVERLAP_M"]:
                prev_pt = pts[1] if ei == 0 else pts[-2]
                vx, vy = ep[0] - prev_pt[0], ep[1] - prev_pt[1]
                vl = math.hypot(vx, vy) or 1.0
                ux, uy = vx / vl, vy / vl
                dx, dy = bq_eb[0] - ep[0], bq_eb[1] - ep[1]
                dl = math.hypot(dx, dy) or 1.0
                fwd_dot = ux * (dx / dl) + uy * (dy / dl)
                clear = seg_clear_exact(ep, bq_eb, min_sdf=12.0, allow_rail=False)
                rec = {
                    "id": r["id"], "end": end_lbl, "target": bid_eb,
                    "dist_m": r1(bd_m_excl_base), "fwd_dot": r2(fwd_dot),
                    "unobstructed": clear, "pos": [r1(ep[0]), r1(ep[1])]
                }
                findings["P23_radiation_overlap_all"].append(rec)

                # P9 近距无阻挡断连 (<=85m, 无障碍, 非掉头)
                if bd_m_excl_base <= CFG["NEAR_DISCONNECT_M"] and clear:
                    if fwd_dot >= CFG["P23_FWD_DOT_SHORT"] or bd_m_excl_base <= 25.0:
                        findings["P9_near_unobstructed_disconnect"].append(rec)
                        findings["P23_unobstructed_must_fix"].append(rec)
                    else:
                        rec_ex = dict(rec, exempt_reason="backward_or_lateral_base_angle")
                        findings["P23_backward_or_cove_exempt"].append(rec_ex)
                elif clear:
                    # 远距 85..240m 无障碍：必须满足前向航向 dot >= 0.25 且不属山湾探入侧向误判
                    if fwd_dot < CFG["P23_FWD_DOT_LONG"]:
                        findings["P23_backward_or_cove_exempt"].append(dict(rec, exempt_reason=f"backward_heading(dot={r2(fwd_dot)})"))
                    else:
                        fwd_blocked = any(
                            sample_pixel_class(ep[0] + ux * d_s, ep[1] + uy * d_s) in ("mountain", "water") or
                            sample_sdf(ep[0] + ux * d_s, ep[1] + uy * d_s) < 12.0
                            for d_s in range(20, int(CFG["P23_COVE_RAY_M"]) + 1, 14)
                        )
                        if fwd_blocked and bd_m_excl_base > 150.0 and fwd_dot < 0.35:
                            findings["P23_backward_or_cove_exempt"].append(dict(rec, exempt_reason="mountain_cove_lateral"))
                        else:
                            findings["P23_unobstructed_must_fix"].append(rec)
    metrics["P2_total_dangling_ends"] = dangling_all

    # --- P3 路口锐角 (<48°) ---
    seen_p3 = set()
    for i in range(len(maj)):
        pA = maj[i]["ctrl"]
        for wi in (0, len(pA) - 1):
            pi = pA[wi]
            di = dir_out(pA, wi == 0)
            for j in range(len(maj)):
                if i == j:
                    continue
                if pt_bbox_lb(pi, maj_bboxes[j]) > 5.0:
                    continue
                pB = maj[j]["ctrl"]
                if j > i:
                    for wj in (0, len(pB) - 1):
                        pj = pB[wj]
                        if dist(pi, pj) <= 4.0:
                            dj = dir_out(pB, wj == 0)
                            ang = math.degrees(math.acos(max(-1.0, min(1.0, di[0] * dj[0] + di[1] * dj[1]))))
                            if ang < CFG["ACUTE_JUNC_DEG"]:
                                key = tuple(sorted([maj[i]["id"], maj[j]["id"]])) + (round(pi[0] / 5), round(pi[1] / 5))
                                if key not in seen_p3:
                                    seen_p3.add(key)
                                    findings["P3_acute_junction"].append({
                                        "kind": "end-end", "roadA": maj[i]["id"], "roadB": maj[j]["id"],
                                        "angle_deg": r1(ang), "pos": [r1(pi[0]), r1(pi[1])]
                                    })
                d_t, _, dv_t = pt_to_poly(pi, pB)
                if d_t <= 4.0 and dist(pi, pB[0]) > 6.0 and dist(pi, pB[-1]) > 6.0:
                    lv = math.hypot(*dv_t) or 1.0
                    ang = math.degrees(math.acos(min(1.0, abs(di[0] * dv_t[0] / lv + di[1] * dv_t[1] / lv))))
                    if ang < CFG["ACUTE_JUNC_DEG"]:
                        key = ("T", maj[i]["id"], maj[j]["id"], round(pi[0] / 5), round(pi[1] / 5))
                        if key not in seen_p3:
                            seen_p3.add(key)
                            findings["P3_acute_junction"].append({
                                "kind": "T-junc", "roadA": maj[i]["id"], "roadB": maj[j]["id"],
                                "angle_deg": r1(ang), "pos": [r1(pi[0]), r1(pi[1])]
                            })

    # --- P6B (>=90%) & P6C (70-90%, 50-70%) 城外局段平行辐射重叠 (R=120m) ---
    R_MAJ = CFG["RADIATION_RADIUS_M"]
    road_samples = {}
    for r in maj:
        arr = []
        pts = r["ctrl"]
        for k in range(len(pts) - 1):
            a, b = pts[k], pts[k + 1]
            L = dist(a, b)
            if L < 1.0:
                continue
            ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
            ns = max(1, int(round(L / 10.0)))
            step = L / ns
            for s in range(ns):
                f = (s + 0.5) / ns
                pt = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
                in_z0 = point_in_poly(pt, z0_ring) and pt_to_poly(pt, z0_ring, closed=True)[0] > 4.0
                arr.append((pt, ux, uy, k + 1, step, in_z0))
        road_samples[r["id"]] = arr

    maj_lens = {r["id"]: poly_len(r["ctrl"]) for r in maj}
    p6c_50_70_cnt = 0
    for i in range(len(maj)):
        bA = maj_bboxes[i]
        for j in range(i + 1, len(maj)):
            bB = maj_bboxes[j]
            if bA[1] + 130 < bB[0] or bB[1] + 130 < bA[0] or bA[3] + 130 < bB[2] or bB[3] + 130 < bA[2]:
                continue
            rA, rB = maj[i], maj[j]
            prim, part = (rA, rB) if maj_lens[rA["id"]] <= maj_lens[rB["id"]] else (rB, rA)
            samps = road_samples[prim["id"]]
            shared_juncs = []
            for p in (prim["ctrl"][0], prim["ctrl"][-1]):
                if pt_to_poly(p, part["ctrl"])[0] <= 8.0:
                    shared_juncs.append(p)
            for p in (part["ctrl"][0], part["ctrl"][-1]):
                if pt_to_poly(p, prim["ctrl"])[0] <= 8.0:
                    shared_juncs.append(p)

            runs, cur = [], None
            for pt, ux, uy, seg_i, step, in_z0 in samps:
                if in_z0:
                    if cur:
                        runs.append(cur)
                        cur = None
                    continue
                d_p, q_p, _, _, cos_p, clamped, long_r = pt_to_poly_full(pt, part["ctrl"], ux, uy)
                ov = max(0.0, 1.0 - d_p / (2.0 * R_MAJ))
                ang_deg = math.degrees(math.acos(min(1.0, cos_p)))
                valid = (ov >= 0.50 and ang_deg <= 40.0 and not (clamped and long_r > 0.50))
                if valid and shared_juncs:
                    d_j = min(dist(pt, jp) for jp in shared_juncs)
                    near_p = min(dist(pt, prim["ctrl"][0]), dist(pt, prim["ctrl"][-1]))
                    near_o = min(dist(q_p, part["ctrl"][0]), dist(q_p, part["ctrl"][-1]))
                    if d_j < 35.0 and near_p < 35.0 and near_o < 35.0:
                        dp = dir_out(prim["ctrl"], dist(pt, prim["ctrl"][0]) < dist(pt, prim["ctrl"][-1]))
                        dq = dir_out(part["ctrl"], dist(q_p, part["ctrl"][0]) < dist(q_p, part["ctrl"][-1]))
                        if dp[0] * dq[0] + dp[1] * dq[1] < -0.5:
                            valid = False
                    if d_j < 30.0 and ang_deg >= 25.0:
                        valid = False
                if valid:
                    xr = seg_hits_rail(pt, q_p)
                    if not cur:
                        cur = {"pts": [], "len": 0.0, "len90": 0.0, "len70": 0.0, "minD": 1e9, "maxOv": 0.0, "railCnt": 0, "cnt": 0}
                    cur["pts"].append(pt)
                    cur["len"] += step
                    if ov >= 0.90:
                        cur["len90"] += step
                    if ov >= 0.70:
                        cur["len70"] += step
                    cur["minD"] = min(cur["minD"], d_p)
                    cur["maxOv"] = max(cur["maxOv"], ov)
                    cur["cnt"] += 1
                    if xr:
                        cur["railCnt"] += 1
                else:
                    if cur:
                        runs.append(cur)
                        cur = None
            if cur:
                runs.append(cur)
            for run in runs:
                if (run["railCnt"] / max(1, run["cnt"])) > 0.5:
                    continue
                cp = run["pts"][len(run["pts"]) // 2]
                rec = {
                    "id": prim["id"], "vs": part["id"], "run_len_m": round(run["len"]),
                    "min_dist_m": r1(run["minD"]), "max_ov_pct": round(run["maxOv"] * 100),
                    "pos": [r1(cp[0]), r1(cp[1])]
                }
                if run["len90"] >= 18.0 or (run["maxOv"] >= 0.90 and run["len"] >= 25.0):
                    findings["P6B_ge90_parallel_overlap"].append(rec)
                elif run["len70"] >= 45.0 and run["len"] >= 55.0:
                    findings["P6C_70_90_parallel_overlap"].append(rec)
                elif run["len"] >= 85.0:
                    p6c_50_70_cnt += 1
    metrics["P6C_50_70_count"] = p6c_50_70_cnt

    # --- P13: 同级道路相交无交点（含 majR×majR 与 majR×medMaj，同时检出十字跨交与丁字缺节点！） ---
    seen_p13 = set()
    def check_pair_p13(idA, ctrlA, curveA, idB, ctrlB, curveB):
        hits = []
        for ia in range(len(curveA) - 1):
            a0, a1 = curveA[ia], curveA[ia + 1]
            ax0, ax1 = min(a0[0], a1[0]), max(a0[0], a1[0])
            ay0, ay1 = min(a0[1], a1[1]), max(a0[1], a1[1])
            for ib in range(len(curveB) - 1):
                b0, b1 = curveB[ib], curveB[ib + 1]
                if max(b0[0], b1[0]) < ax0 or min(b0[0], b1[0]) > ax1 or max(b0[1], b1[1]) < ay0 or min(b0[1], b1[1]) > ay1:
                    continue
                res = seg_intersection(a0, a1, b0, b1)
                if res is not None:
                    hits.append(res[0])
        if not hits:
            return
        clusters = []
        for hp in hits:
            if not any(dist(hp, cl) < 8.0 for cl in clusters):
                clusters.append(hp)
        for xp in clusters:
            dNodeA = min(dist(xp, p) for p in ctrlA)
            dNodeB = min(dist(xp, p) for p in ctrlB)
            dEndA = min(dist(xp, ctrlA[0]), dist(xp, ctrlA[-1]))
            dEndB = min(dist(xp, ctrlB[0]), dist(xp, ctrlB[-1]))
            if dNodeA <= CFG["JUNCTION_SNAP_M"] and dNodeB <= CFG["JUNCTION_SNAP_M"]:
                continue
            key = f"{idA}|{idB}|{round(xp[0] / 8)}|{round(xp[1] / 8)}"
            if key in seen_p13:
                continue
            seen_p13.add(key)
            if dEndA > 6.0 and dEndB > 6.0:
                findings["P13_cross_without_node"].append({
                    "roadA": idA, "roadB": idB,
                    "dNodeA_m": r1(dNodeA), "dNodeB_m": r1(dNodeB),
                    "pos": [r1(xp[0]), r1(xp[1])]
                })
            else:
                host, guest = (idB, idA) if dEndA <= 6.0 else (idA, idB)
                dHost = dNodeB if dEndA <= 6.0 else dNodeA
                if dHost > 5.0:
                    findings["P13_tjunc_missing_host_node"].append({
                        "guest": guest, "host": host, "dHost_m": r1(dHost),
                        "pos": [r1(xp[0]), r1(xp[1])]
                    })

    curve_boxes = [
        (min(p[0] for p in maj_curves[r["id"]]) - 5, max(p[0] for p in maj_curves[r["id"]]) + 5,
         min(p[1] for p in maj_curves[r["id"]]) - 5, max(p[1] for p in maj_curves[r["id"]]) + 5)
        for r in maj
    ]
    for i in range(len(maj)):
        bA = curve_boxes[i]
        for j in range(i + 1, len(maj)):
            bB = curve_boxes[j]
            if bA[1] < bB[0] or bB[1] < bA[0] or bA[3] < bB[2] or bB[3] < bA[2]:
                continue
            check_pair_p13(maj[i]["id"], maj[i]["ctrl"], maj_curves[maj[i]["id"]],
                           maj[j]["id"], maj[j]["ctrl"], maj_curves[maj[j]["id"]])
    for i, rA in enumerate(maj):
        bA = curve_boxes[i]
        if bA[1] < -720 or bA[0] > 720 or bA[3] < -720 or bA[2] > 720:
            continue
        for mj_idx, mpts in enumerate(med_maj):
            xs = [p[0] for p in mpts]
            ys = [p[1] for p in mpts]
            if bA[1] < min(xs) - 5 or max(xs) + 5 < bA[0] or bA[3] < min(ys) - 5 or max(ys) + 5 < bA[2]:
                continue
            check_pair_p13(rA["id"], rA["ctrl"], maj_curves[rA["id"]], f"老城主干#{mj_idx}", mpts, mpts)

    # --- 预计算周边真实街区张量场 (secR + artBg，供 P19B 双重校验消除外参误报) ---
    local_segs = []
    for pl in [r["ctrl"] for r in sec] + art_bg:
        for i in range(len(pl) - 1):
            a, b = pl[i], pl[i + 1]
            L = dist(a, b)
            if L >= 8.0:
                local_segs.append((0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), math.atan2(b[1] - a[1], b[0] - a[0]), L))
    LS_X = np.array([s[0] for s in local_segs]) if local_segs else np.empty(0)
    LS_Y = np.array([s[1] for s in local_segs]) if local_segs else np.empty(0)
    LS_A = np.array([s[2] for s in local_segs]) if local_segs else np.empty(0)
    LS_L = np.array([s[3] for s in local_segs]) if local_segs else np.empty(0)

    def local_grid_angle(wx, wy, rad=220.0):
        if len(LS_X) == 0:
            return None, 0.0
        d2 = (LS_X - wx) ** 2 + (LS_Y - wy) ** 2
        idx = np.where(d2 <= rad * rad)[0]
        if len(idx) < 3:
            return None, 0.0
        w = LS_L[idx] * np.exp(-d2[idx] / (2.0 * (rad * 0.55) ** 2))
        c4 = float(np.sum(w * np.cos(4.0 * LS_A[idx])))
        s4 = float(np.sum(w * np.sin(4.0 * LS_A[idx])))
        return 0.25 * math.atan2(s4, c4), math.hypot(c4, s4) / max(1e-6, float(np.sum(w)))

    # --- 逐路综合检出: P3/P11 / P4(Q4) / P15(Q3) / P18A/B/C(Q2,Q5) / P19A/B / P20 / P21 ---
    tensor_errs_all = []
    scrape_pts_total = 0

    for r in maj:
        pts = r["ctrl"]
        curve = maj_curves[r["id"]]
        n = len(pts)
        angs, total_len = vertex_turn_stats(pts, min_seg=0.5)
        t_errs = [seg_tensor_err(pts[i], pts[i + 1]) for i in range(n - 1)]
        tensor_errs_all.extend(t_errs)
        mean_te = float(np.mean(t_errs)) if t_errs else 0.0
        lens = [dist(pts[i], pts[i + 1]) for i in range(n - 1)]

        # P3 极端回折/发卡微刺 (CRITICAL: >=100° 或 >=65°&R<10m)
        micro_folds = [a for a in angs if abs(a[1]) >= CFG["MICRO_FOLD_DEG"] or (abs(a[1]) >= 65.0 and a[4] < 10.0)]
        if micro_folds:
            worst = max(micro_folds, key=lambda x: abs(x[1]))
            findings["P3_micro_foldback_hairpin"].append({
                "id": r["id"], "vidx": worst[0], "angle_deg": r1(abs(worst[1])),
                "R_m": r1(worst[4]), "seg_lens_m": [r1(worst[2]), r1(worst[3])],
                "pos": [r1(pts[worst[0]][0]), r1(pts[worst[0]][1])]
            })

        # P3 / P11 急折与短距 S 型蛇形反弯
        sharp = [a for a in angs if abs(a[1]) >= CFG["SHARP_TURN_DEG"] or (abs(a[1]) >= 22.0 and a[4] < CFG["MIN_RADIUS_M"])]
        s_wiggles = []
        for k in range(len(angs) - 1):
            for m_i in range(k + 1, len(angs)):
                if angs[m_i][5] - angs[k][5] > CFG["S_WIGGLE_WINDOW_M"]:
                    break
                if (angs[k][1] * angs[m_i][1] < 0 and
                    abs(angs[k][1]) >= CFG["S_WIGGLE_MIN_ANG"] and
                    abs(angs[m_i][1]) >= CFG["S_WIGGLE_MIN_ANG"] and
                    (abs(angs[k][1]) + abs(angs[m_i][1])) >= CFG["S_WIGGLE_SUM_ANG"]):
                    s_wiggles.append((angs[k][0], angs[m_i][0], r1(angs[k][1]), r1(angs[m_i][1])))
                    break
        if sharp or s_wiggles:
            pm = pts[n // 2]
            findings["P3_P11_sharp_or_swiggle"].append({
                "id": r["id"],
                "max_ang_deg": r1(max([abs(a[1]) for a in angs], default=0.0)),
                "min_R_m": r1(min([a[4] for a in angs], default=9999.0)),
                "sharp_cnt": len(sharp), "swiggle_cnt": len(s_wiggles),
                "tensor_err_deg": r1(mean_te), "pos": [r1(pm[0]), r1(pm[1])]
            })

        # P20 单路中段硬拐点 (65°–115° 单点 OR <=155m 紧弯累计>=70°且单点>=20°)
        right_kinks = [a for a in angs if CFG["RIGHT_ANGLE_MIN_DEG"] <= abs(a[1]) <= CFG["RIGHT_ANGLE_MAX_DEG"]]
        best_tight = (0.0, 0.0, 0)
        for a_i in range(len(angs)):
            s_ang = 0.0
            for b_i in range(a_i, len(angs)):
                if angs[b_i][5] - angs[a_i][5] > 155.0:
                    break
                s_ang += angs[b_i][1]
                if abs(s_ang) > abs(best_tight[0]):
                    best_tight = (s_ang, angs[b_i][5] - angs[a_i][5], angs[(a_i + b_i) // 2][0])
        max_abs_a = max((abs(a[1]) for a in angs), default=0.0)
        if right_kinks or (abs(best_tight[0]) >= 70.0 and max_abs_a >= 20.0):
            vi = right_kinks[0][0] if right_kinks else best_tight[2]
            p_rk = pts[vi]
            findings["P20_mid_right_angle_split"].append({
                "id": r["id"], "max_single_deg": r1(max_abs_a),
                "corner_net_deg": r1(abs(best_tight[0])),
                "pos": [r1(p_rk[0]), r1(p_rk[1])]
            })

        # P18A (Q5标定) 折线感 + 渲染曲线极端折角复检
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
            # 渲染曲线极端折角复检 (>=18° 单步子折)
            max_sub_ang = 0.0
            for ci in range(1, len(curve) - 1):
                v1 = (curve[ci][0] - curve[ci - 1][0], curve[ci][1] - curve[ci - 1][1])
                v2 = (curve[ci + 1][0] - curve[ci][0], curve[ci + 1][1] - curve[ci][1])
                l1, l2 = math.hypot(*v1), math.hypot(*v2)
                if l1 >= 0.5 and l2 >= 0.5:
                    ang_s = abs(math.degrees(math.atan2(v1[0] * v2[1] - v1[1] * v2[0], v1[0] * v2[0] + v1[1] * v2[1])))
                    if ang_s > max_sub_ang:
                        max_sub_ang = ang_s
            if fac_cnt > 0 or max_sub_ang >= 18.0:
                pm = pts[n // 2]
                findings["P18A_faceted_bend"].append({
                    "id": r["id"], "facet_pts": fac_cnt,
                    "max_ang_deg": r1(max_abs_a), "rend_max_sub_deg": r1(max_sub_ang),
                    "pos": [r1(pm[0]), r1(pm[1])]
                })

        # P18B 步长均衡度 (CV > 0.35 OR 相邻段长比 > 2.8x)
        if len(lens) >= 2:
            cv = float(np.std(lens) / max(1e-6, np.mean(lens)))
            adj_max = max(max(lens[i], lens[i + 1]) / max(1e-3, min(lens[i], lens[i + 1])) for i in range(len(lens) - 1))
            if cv > CFG["STEP_CV_MAX"] or adj_max > CFG["STEP_ADJ_RATIO_MAX"]:
                pm = pts[n // 2]
                findings["P18B_uneven_step_spacing"].append({
                    "id": r["id"], "cv": r2(cv), "adj_ratio": r2(adj_max),
                    "min_seg_m": r1(min(lens)), "max_seg_m": r1(max(lens)),
                    "pos": [r1(pm[0]), r1(pm[1])]
                })

        # P18C (Q2标定) 对比基线防橡胶筋拉直：仅考核基线中的健康单弧道路 (flips<=1 & maxAng<32°)！
        if r["id"] in base_maj:
            b_pts = base_maj[r["id"]]
            # 仅在起终点基本一致（未大幅延长/拆改端点）时比较弧矢
            if dist(b_pts[0], pts[0]) <= 20.0 and dist(b_pts[-1], pts[-1]) <= 20.0:
                s0, ch0 = poly_signed_sagitta(b_pts)
                s1, _ = poly_signed_sagitta(pts)
                if ch0 >= 80.0 and abs(s0) >= 0.04:
                    b_angs, _ = vertex_turn_stats(b_pts, min_seg=0.5)
                    b_flips = count_sign_flips(b_angs, min_deg=8.0)
                    b_max_ang = max((abs(a[1]) for a in b_angs), default=0.0)
                    flattened = (abs(s1) < abs(s0) * CFG["ARC_FLATTEN_RATIO"]) or (s0 * s1 < 0 and abs(s0) >= 0.05)
                    if flattened:
                        rec_fl = {
                            "id": r["id"], "sag_old": round(s0, 4), "sag_new": round(s1, 4),
                            "base_flips": b_flips, "base_max_ang": r1(b_max_ang),
                            "sign_flipped": bool(s0 * s1 < 0)
                        }
                        if b_flips <= 1 and b_max_ang < CFG["SHARP_TURN_DEG"]:
                            findings["P18C_arc_flattened_vs_baseline"].append(rec_fl)
                        else:
                            findings["P18C_swiggle_fix_exempt"].append(rec_fl)

        # P15 (Q3标定) 精确像素穿山/下水 + 车站箱体内部穿模（同步检出渲染曲线 compute_dual_curve!）
        bad_runs, cur_b = [], None
        for ci in range(len(curve) - 1):
            a, b = curve[ci], curve[ci + 1]
            L = dist(a, b)
            steps = max(1, int(math.ceil(L / 4.0)))
            dl = L / steps
            for s in range(steps):
                f = (s + 0.5) / steps
                x = a[0] + (b[0] - a[0]) * f
                y = a[1] + (b[1] - a[1]) * f
                if point_in_poly((x, y), z0_ring):
                    if cur_b:
                        bad_runs.append(cur_b)
                        cur_b = None
                    continue
                cls = sample_pixel_class(x, y)
                bad_type = None
                if cls == "water":
                    bad_type = "下水"
                elif cls == "mountain":
                    bad_type = "穿山/压山体"
                else:
                    for rc in stations:
                        if point_in_poly((x, y), rc):
                            pen = pt_to_poly((x, y), rc, closed=True)[0]
                            if pen >= CFG["STATION_PENETRATE_DEPTH_M"]:
                                bad_type = "撞站箱体"
                                break
                if bad_type:
                    if not cur_b:
                        cur_b = {"types": set(), "len": 0.0, "pts": []}
                    cur_b["types"].add(bad_type)
                    cur_b["len"] += dl
                    cur_b["pts"].append((x, y))
                else:
                    if cur_b:
                        bad_runs.append(cur_b)
                        cur_b = None
        if cur_b:
            bad_runs.append(cur_b)
        sig_bad = [br for br in bad_runs if br["len"] >= CFG["TERRAIN_INTRUDE_LEN_M"]]
        if sig_bad:
            types = sorted(set(t for br in sig_bad for t in br["types"]))
            tot_bad = sum(br["len"] for br in sig_bad)
            mid_p = sig_bad[0]["pts"][len(sig_bad[0]["pts"]) // 2]
            findings["P15_terrain_and_station_intrusion"].append({
                "id": r["id"], "types": types, "len_m": r1(tot_bad),
                "pos": [r1(mid_p[0]), r1(mid_p[1])]
            })

        # P19 贴山刮崖点 (<35m 精确 800px SDF)
        for p in pts:
            if not point_in_poly(p, z0_ring) and sample_sdf(p[0], p[1]) < CFG["TERRAIN_SCRAPE_EDT_M"]:
                if not z0_ring or pt_to_poly(p, z0_ring, closed=True)[0] > 22.0:
                    scrape_pts_total += 1

        # P19A 精确 800px 同障碍切向 SDF 摆幅
        dpts = []
        for i in range(n - 1):
            a, b = pts[i], pts[i + 1]
            L = dist(a, b)
            ns = max(1, int(math.ceil(L / 15.0)))
            for k in range(ns):
                dpts.append([a[0] + (b[0] - a[0]) * k / ns, a[1] + (b[1] - a[1]) * k / ns])
        dpts.append(pts[-1])
        samps_sdf = []
        for k in range(len(dpts)):
            d_s, c_id, gx, gy = sample_sdf_full(dpts[k][0], dpts[k][1])
            p_prev = dpts[max(0, k - 1)]
            p_next = dpts[min(len(dpts) - 1, k + 1)]
            tx, ty = p_next[0] - p_prev[0], p_next[1] - p_prev[1]
            tl = math.hypot(tx, ty) or 1.0
            par = 1.0 - abs((tx / tl) * gx + (ty / tl) * gy)
            samps_sdf.append((d_s, c_id, par))
        near_s = [s for s in samps_sdf if s[0] <= 230.0 and s[1] > 0]
        if len(near_s) >= 6:
            cids = [s[1] for s in near_s]
            dom_cid = max(set(cids), key=cids.count)
            same_obs = [s for s in samps_sdf if s[1] == dom_cid and s[0] <= 240.0]
            if len(same_obs) >= 6:
                avg_par = float(np.mean([s[2] for s in same_obs]))
                ds_o = [s[0] for s in same_obs]
                dmin, dmax = min(ds_o), max(ds_o)
                swing = dmax - dmin
                rev, tr, rv = 0, 0, ds_o[0]
                for v in ds_o[1:]:
                    if v - rv >= 18.0:
                        if tr == -1:
                            rev += 1
                        tr, rv = 1, v
                    elif rv - v >= 18.0:
                        if tr == 1:
                            rev += 1
                        tr, rv = -1, v
                    else:
                        if tr == 1 and v > rv:
                            rv = v
                        elif tr == -1 and v < rv:
                            rv = v
                if avg_par >= 0.55 and dmin <= 115.0 and swing >= 45.0 and (rev >= 1 or swing >= 75.0):
                    pm = pts[n // 2]
                    findings["P19A_exact_sdf_coastal_oscillation"].append({
                        "id": r["id"], "dmin_m": r1(dmin), "dmax_m": r1(dmax),
                        "swing_m": r1(swing), "reversals": rev, "parallel": r2(avg_par),
                        "pos": [r1(pm[0]), r1(pm[1])]
                    })

        # P19B 双重张量场检验（全局 THETA + 周边真实街区网格，自动豁免与街区贴合度极佳的道路）
        th_e, lg_e, cohs = [], [], []
        for i in range(n - 1):
            a, b = pts[i], pts[i + 1]
            L = dist(a, b)
            if L < 5.0:
                continue
            mx, my = 0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])
            ra = math.atan2(b[1] - a[1], b[0] - a[0])
            th_e.append((cross_diff_deg(ra, sample_theta(mx, my)), L))
            lga, coh = local_grid_angle(mx, my)
            if lga is not None:
                lg_e.append((cross_diff_deg(ra, lga), L))
                cohs.append(coh)
        tot_s = sum(x[1] for x in th_e)
        if tot_s >= 60.0:
            m_th = sum(x[0] * x[1] for x in th_e) / tot_s
            m_lg = sum(x[0] * x[1] for x in lg_e) / max(1.0, sum(x[1] for x in lg_e)) if lg_e else -1.0
            m_coh = float(np.mean(cohs)) if cohs else 0.0
            pm = pts[n // 2]
            if m_lg >= 20.0 and m_coh >= 0.40 and m_th >= 18.0:
                findings["P19B_dual_tensor_mismatch"].append({
                    "id": r["id"], "err_theta_deg": r1(m_th), "err_local_grid_deg": r1(m_lg),
                    "local_coh": r2(m_coh), "pos": [r1(pm[0]), r1(pm[1])]
                })
            elif m_th >= 28.0 and 0.0 <= m_lg < 14.0 and m_coh >= 0.50:
                findings["P19B_local_grid_exempt"].append({
                    "id": r["id"], "err_theta_deg": r1(m_th), "err_local_grid_deg": r1(m_lg),
                    "local_coh": r2(m_coh)
                })

        # P4 (Q4标定) 真贴轨骑行 vs 合法垂直/斜交道口
        # 逐段计算贴轨连续段 + 跨铁点位
        rail_runs, cur_r = [], None
        cross_s_positions = []
        cum_l = 0.0
        for i in range(n - 1):
            a, b = pts[i], pts[i + 1]
            L = dist(a, b)
            mx, my = 0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])
            dr, _, rdir = pt_to_rail((mx, my))
            da, db = pt_to_rail(a)[0], pt_to_rail(b)[0]
            rl = math.hypot(*rdir) or 1.0
            cos_a = abs(((b[0] - a[0]) * rdir[0] + (b[1] - a[1]) * rdir[1]) / (max(1e-6, L) * rl))
            ang_r = math.degrees(math.acos(min(1.0, cos_a)))
            xhit = seg_hits_rail(a, b)
            if xhit:
                cross_s_positions.append((cum_l + 0.5 * L, ang_r, (mx, my)))
            if dr < CFG["RAIL_RIDE_DIST_M"] and da < 22.0 and db < 22.0:
                if not cur_r:
                    cur_r = {"len": 0.0, "ang_w": 0.0, "min_dr": 1e9, "cross_cnt": 0, "pos": [mx, my]}
                cur_r["len"] += L
                cur_r["ang_w"] += ang_r * L
                cur_r["min_dr"] = min(cur_r["min_dr"], dr)
                if xhit:
                    cur_r["cross_cnt"] += 1
            else:
                if cur_r:
                    rail_runs.append(cur_r)
                    cur_r = None
            cum_l += L
        if cur_r:
            rail_runs.append(cur_r)

        # 检查短距二次跨铁穿插 (<=120m内两次跨铁)
        double_cross = any(
            cross_s_positions[k + 1][0] - cross_s_positions[k][0] <= CFG["RAIL_DOUBLE_CROSS_SPAN_M"]
            for k in range(len(cross_s_positions) - 1)
        )
        p4_triggered = False
        for rr in rail_runs:
            mean_ang = rr["ang_w"] / max(1e-6, rr["len"])
            is_true_ride = (
                (rr["len"] >= CFG["RAIL_RIDE_MIN_LEN_M"] and mean_ang < CFG["RAIL_RIDE_MAX_ANG_DEG"]) or
                (rr["cross_cnt"] == 0 and rr["len"] >= CFG["RAIL_RIDE_NONCROSS_LEN_M"] and mean_ang < CFG["RAIL_RIDE_MAX_ANG_DEG"]) or
                (double_cross and rr["len"] >= CFG["RAIL_RIDE_MIN_LEN_M"])
            )
            if is_true_ride:
                p4_triggered = True
                findings["P4_rail_riding"].append({
                    "id": r["id"], "ride_len_m": r1(rr["len"]), "mean_ang_deg": r1(mean_ang),
                    "min_dr_m": r1(rr["min_dr"]), "double_cross": double_cross,
                    "pos": [r1(rr["pos"][0]), r1(rr["pos"][1])]
                })
                break
            elif rr["cross_cnt"] > 0 and mean_ang < 50.0:
                findings["P4_oblique_rail_crossing"].append({
                    "id": r["id"], "span_m": r1(rr["len"]), "ang_deg": r1(mean_ang),
                    "pos": [r1(rr["pos"][0]), r1(rr["pos"][1])]
                })
        if double_cross and not p4_triggered:
            cp = cross_s_positions[0][2]
            findings["P4_rail_riding"].append({
                "id": r["id"], "ride_len_m": r1(cross_s_positions[1][0] - cross_s_positions[0][0]),
                "mean_ang_deg": r1(cross_s_positions[0][1]), "min_dr_m": 0.0, "double_cross": True,
                "pos": [r1(cp[0]), r1(cp[1])]
            })

        # P21 真伴铁主干道不等距摆幅 (>=45m)
        if n >= 3 and not cross_s_positions:
            rds, cos_list = [], []
            for k in range(n - 1):
                mx, my = 0.5 * (pts[k][0] + pts[k + 1][0]), 0.5 * (pts[k][1] + pts[k + 1][1])
                dr, _, rdir = pt_to_rail((mx, my))
                rds.append(dr)
                l1 = dist(pts[k], pts[k + 1])
                l2 = math.hypot(*rdir)
                if l1 > 1 and l2 > 1:
                    cos_list.append(abs(((pts[k + 1][0] - pts[k][0]) * rdir[0] + (pts[k + 1][1] - pts[k][1]) * rdir[1]) / (l1 * l2)))
            if rds and 8.0 <= min(rds) <= 130.0 and max(rds) <= 270.0 and (max(rds) - min(rds)) >= CFG["RAIL_PAR_SWING_M"] and float(np.mean(cos_list)) >= 0.72:
                findings["P21_rail_parallel_swing"].append({
                    "id": r["id"], "min_m": r1(min(rds)), "max_m": r1(max(rds)),
                    "swing_m": r1(max(rds) - min(rds))
                })

    # --- P17: 贯穿主线独立拓扑（含 P17A 单线中段被拽 / P17B 三岔贯穿被拽 + 终端封死单段豁免 / P17C 错位丁字） ---
    nodes = []
    def get_node(pt, tol=3.5):
        for idx, np_p in enumerate(nodes):
            if dist(pt, np_p) <= tol:
                return idx
        nodes.append([pt[0], pt[1]])
        return len(nodes) - 1

    node_inc = defaultdict(list)
    road_nodes = {}
    for r in maj:
        pts = r["ctrl"]
        na, nb = get_node(pts[0]), get_node(pts[-1])
        road_nodes[r["id"]] = (na, nb)
        node_inc[na].append({"rid": r["id"], "end": "A", "dir": dir_out(pts, True)})
        node_inc[nb].append({"rid": r["id"], "end": "B", "dir": dir_out(pts, False)})

    # P17A: 单线中段向 T 型侧向支路迎合折弯 (>=12°)
    sec_ends = [(s["id"], s["ctrl"][0], s["ctrl"][1]) for s in sec] + [(s["id"], s["ctrl"][-1], s["ctrl"][-2]) for s in sec]
    for r in maj:
        pts = r["ctrl"]
        for i in range(1, len(pts) - 1):
            p = pts[i]
            v1 = (p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])
            v2 = (pts[i + 1][0] - p[0], pts[i + 1][1] - p[1])
            l1, l2 = math.hypot(*v1), math.hypot(*v2)
            if l1 < 3.0 or l2 < 3.0:
                continue
            u1, u2 = (v1[0] / l1, v1[1] / l1), (v2[0] / l2, v2[1] / l2)
            defl = math.degrees(math.acos(max(-1.0, min(1.0, u1[0] * u2[0] + u1[1] * u2[1]))))
            if defl < CFG["T_JUNC_BEND_DEG"]:
                continue
            pull = (u1[0] - u2[0], u1[1] - u2[1])
            lp = math.hypot(*pull) or 1.0
            pulled_by = []
            for o in maj:
                if o["id"] == r["id"]:
                    continue
                for ep, ep2 in ((o["ctrl"][0], o["ctrl"][1]), (o["ctrl"][-1], o["ctrl"][-2])):
                    if dist(p, ep) <= 5.5:
                        bv = (ep2[0] - ep[0], ep2[1] - ep[1])
                        lb = math.hypot(*bv) or 1.0
                        if ((pull[0] / lp) * (bv[0] / lb) + (pull[1] / lp) * (bv[1] / lb)) > 0.25:
                            pulled_by.append(o["id"])
            for sid, ep, ep2 in sec_ends:
                if dist(p, ep) <= 5.5:
                    bv = (ep2[0] - ep[0], ep2[1] - ep[1])
                    lb = math.hypot(*bv) or 1.0
                    if ((pull[0] / lp) * (bv[0] / lb) + (pull[1] / lp) * (bv[1] / lb)) > 0.25:
                        pulled_by.append(sid)
            if pulled_by:
                findings["P17_through_road_t_bend"].append({
                    "sub": "P17A_单线中段迎合", "host": r["id"], "branches": pulled_by,
                    "bend_deg": r1(defl), "pos": [r1(p[0]), r1(p[1])]
                })

    # P17B: 三岔贯穿主线被支路拽弯（带山/湖封死单段联通豁免，如 M180！）
    through_adj = defaultdict(list)
    for nid, inc in node_inc.items():
        k = len(inc)
        if k < 2:
            continue
        used, pairs = set(), []
        for _ in range(k // 2):
            best = (999.0, None, None)
            for a in range(k):
                if a in used:
                    continue
                for b in range(a + 1, k):
                    if b in used:
                        continue
                    d1, d2 = inc[a]["dir"], inc[b]["dir"]
                    defl = math.degrees(math.acos(max(-1.0, min(1.0, -(d1[0] * d2[0] + d1[1] * d2[1])))))
                    if defl < best[0]:
                        best = (defl, a, b)
            if best[1] is not None and best[0] <= 38.0:
                defl, a, b = best
                used.add(a)
                used.add(b)
                pairs.append((a, b, defl))
                through_adj[(inc[a]["rid"], inc[a]["end"])].append((inc[b]["rid"], inc[b]["end"]))
                through_adj[(inc[b]["rid"], inc[b]["end"])].append((inc[a]["rid"], inc[a]["end"]))
            else:
                break
        if k >= 3:
            for a, b, defl in pairs:
                if defl < CFG["T_JUNC_BEND_DEG"]:
                    continue
                others = [inc[m] for m in range(k) if m != a and m != b]
                d1, d2 = inc[a]["dir"], inc[b]["dir"]
                pull = (-(d1[0] + d2[0]), -(d1[1] + d2[1]))
                lp = math.hypot(*pull) or 1.0
                pulled = [o for o in others if ((pull[0] / lp) * o["dir"][0] + (pull[1] / lp) * o["dir"][1]) > 0.20]
                if not pulled:
                    continue
                all_blocked = True
                for o in pulled:
                    rr = maj_by_id[o["rid"]]["ctrl"]
                    far_pt = rr[-1] if o["end"] == "A" else rr[0]
                    far_prev = rr[-2] if o["end"] == "A" else rr[1]
                    fv = (far_pt[0] - far_prev[0], far_pt[1] - far_prev[1])
                    fl = math.hypot(*fv) or 1.0
                    if not ray_obs_blocked(far_pt, fv[0] / fl, fv[1] / fl):
                        all_blocked = False
                        break
                rec = {
                    "sub": "P17B_三岔贯穿偏折",
                    "trunk": [inc[a]["rid"], inc[b]["rid"]],
                    "branches": [o["rid"] for o in pulled],
                    "bend_deg": r1(defl), "pos": [r1(nodes[nid][0]), r1(nodes[nid][1])]
                }
                if all_blocked:
                    findings["P17_terminal_blocked_exempt"].append(rec)
                else:
                    findings["P17_through_road_t_bend"].append(rec)

    # P17C: 本可一线贯通却在平地错位 15~108m 拆成两段丁字口
    for r in maj:
        pts = r["ctrl"]
        L = maj_lens[r["id"]]
        if not (15.0 <= L <= 108.0):
            continue
        na, nb = road_nodes[r["id"]]
        if len(node_inc[na]) < 3 or len(node_inc[nb]) < 3:
            continue
        ux, uy = dir_out(pts, True)
        for bA in node_inc[na]:
            if bA["rid"] == r["id"] or abs(bA["dir"][0] * ux + bA["dir"][1] * uy) > 0.55:
                continue
            sideA = ux * bA["dir"][1] - uy * bA["dir"][0]
            for bB in node_inc[nb]:
                if bB["rid"] in (r["id"], bA["rid"]) or abs(bB["dir"][0] * ux + bB["dir"][1] * uy) > 0.55:
                    continue
                sideB = ux * bB["dir"][1] - uy * bB["dir"][0]
                dotAB = bA["dir"][0] * bB["dir"][0] + bA["dir"][1] * bB["dir"][1]
                if sideA * sideB < 0 and dotAB < -0.96:
                    mx, my = 0.5 * (pts[0][0] + pts[-1][0]), 0.5 * (pts[0][1] + pts[-1][1])
                    if sample_sdf(mx, my) >= 45.0:
                        findings["P17C_staggered_t_jogs"].append({
                            "jog_road": r["id"], "offset_m": r1(L),
                            "branchA": bA["rid"], "branchB": bB["rid"],
                            "align_diff_deg": r1(math.degrees(math.acos(max(-1.0, min(1.0, -dotAB))))),
                            "pos": [r1(mx), r1(my)]
                        })

    # --- P16: 多中心稀疏度大片空白区 (R<=2350m 可建地未被 120m 辐射覆盖) ---
    if run_p16:
        G = 160
        cell_m = WORLD / G
        cell_ha = (cell_m * cell_m) / 10000.0
        xs_g = -HALF + (np.arange(G) + 0.5) * cell_m
        ys_g = -HALF + (np.arange(G) + 0.5) * cell_m
        if "obs16" in terrain and terrain["obs16"] is not None:
            o16 = terrain["obs16"]
            bh16, bw16 = o16.shape
            ix_s = np.clip(((xs_g + HALF) / WORLD * bw16).astype(np.int32), 0, bw16 - 1)
            iy_s = np.clip(((HALF - ys_g) / WORLD * bh16).astype(np.int32), 0, bh16 - 1)
            usable_g = (o16[np.ix_(iy_s, ix_s)] == 0)
        else:
            usable_g = np.zeros((G, G), dtype=bool)
            for iy in range(G):
                wy = float(ys_g[iy])
                for ix in range(G):
                    if sample_pixel_class(float(xs_g[ix]), wy) == "land":
                        usable_g[iy, ix] = True
        z0_im = Image.new("L", (G, G), 0)
        if z0_ring:
            ImageDraw.Draw(z0_im).polygon([((p[0] + HALF) / cell_m, (p[1] + HALF) / cell_m) for p in z0_ring], fill=1)
        z0_m = np.array(z0_im, dtype=bool)
        cov_im = Image.new("L", (G, G), 0)
        cd = ImageDraw.Draw(cov_im)
        lw_c = max(2, int(round(2.0 * R_MAJ / cell_m)))
        rr_c = lw_c * 0.5
        for r in maj:
            gpts = [((p[0] + HALF) / cell_m, (p[1] + HALF) / cell_m) for p in maj_curves[r["id"]]]
            cd.line(gpts, fill=1, width=lw_c)
            for px_g, py_g in gpts:
                cd.ellipse([px_g - rr_c, py_g - rr_c, px_g + rr_c, py_g + rr_c], fill=1)
        cov_m = np.array(cov_im, dtype=bool)
        GX, GY = np.meshgrid(xs_g, ys_g)
        uncov = usable_g & (~z0_m) & (~cov_m) & (np.hypot(GX, GY) <= CFG["P16_REACH_R_M"])
        vg = np.zeros((G, G), dtype=bool)
        for iy in range(G):
            for ix in range(G):
                if not uncov[iy, ix] or vg[iy, ix]:
                    continue
                q = deque([(iy, ix)])
                vg[iy, ix] = True
                cells = []
                while q:
                    cy, cx = q.popleft()
                    cells.append((cy, cx))
                    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < G and 0 <= nx < G and uncov[ny, nx] and not vg[ny, nx]:
                            vg[ny, nx] = True
                            q.append((ny, nx))
                area_ha = len(cells) * cell_ha
                if area_ha < CFG["P16_MIN_VOID_HA"]:
                    continue
                cx_w = float(np.mean([xs_g[c[1]] for c in cells]))
                cy_w = float(np.mean([ys_g[c[0]] for c in cells]))
                r_core = math.hypot(cx_w, cy_w)
                if area_ha >= 25.0 or r_core <= 1650.0:
                    ang = math.degrees(math.atan2(cy_w, cx_w))
                    d_lbl = ["东", "东北", "北", "西北", "西", "西南", "南", "东南"][int(((ang + 22.5) % 360) // 45)]
                    findings["P16_sparsity_voids"].append({
                        "dir": d_lbl, "area_ha": r1(area_ha),
                        "dist_core_m": int(round(r_core)), "pos": [r1(cx_w), r1(cy_w)]
                    })
        findings["P16_sparsity_voids"].sort(key=lambda x: -x["area_ha"])

    # --- secR 丁字路口端点脱节监测 (3~25m 近距悬空，带 AABB 剪枝) ---
    sec_snapped_maj = 0
    for si, s in enumerate(sec):
        for ei, el in ((0, "A"), (len(s["ctrl"]) - 1, "B")):
            ep = s["ctrl"][ei]
            d_maj = 1e9
            for mi, m in enumerate(maj):
                if pt_bbox_lb(ep, maj_bboxes[mi]) > min(25.5, d_maj):
                    continue
                d = pt_to_poly(ep, m["ctrl"])[0]
                if d < d_maj:
                    d_maj = d
            if d_maj <= 3.0:
                sec_snapped_maj += 1
            elif d_maj <= 25.0:
                d_sec = 1e9
                for oi, o in enumerate(sec):
                    if oi == si or pt_bbox_lb(ep, sec_bboxes[oi]) > 3.5:
                        continue
                    d = pt_to_poly(ep, o["ctrl"])[0]
                    if d < d_sec:
                        d_sec = d
                d_med = 1e9
                for mi, mp in enumerate(med_all):
                    if pt_bbox_lb(ep, med_all_bboxes[mi]) > 3.5:
                        continue
                    d = pt_to_poly(ep, mp)[0]
                    if d < d_med:
                        d_med = d
                if min(d_sec, d_med) > 3.0:
                    findings["SecR_near_detachment_3_25m"].append({
                        "id": s["id"], "end": el, "gap_maj_m": r1(d_maj),
                        "pos": [r1(ep[0]), r1(ep[1])]
                    })

    elapsed = time.perf_counter() - t0
    metrics["majR_count"] = len(maj)
    metrics["secR_count"] = len(sec)
    metrics["secR_snapped_to_majR"] = sec_snapped_maj
    metrics["P12_tensor_err_mean_deg"] = r2(float(np.mean(tensor_errs_all))) if tensor_errs_all else 0.0
    metrics["P12_tensor_err_median_deg"] = r2(float(np.median(tensor_errs_all))) if tensor_errs_all else 0.0
    metrics["P19_scrape_pts_lt35m"] = scrape_pts_total
    metrics["terrain_field_mode"] = terrain["mode"]
    metrics["runtime_sec"] = r2(elapsed)

    critical_keys = [
        "P0_zero_len_ghost", "P1_med_exit_unlinked", "P3_micro_foldback_hairpin",
        "P4_rail_riding", "P5_isolated_components", "P6A_z0_intrusion",
        "P6B_ge90_parallel_overlap", "P9_near_unobstructed_disconnect",
        "P13_cross_without_node", "P15_terrain_and_station_intrusion",
        "S_station_render_or_hidden_z0",
    ]
    warn_keys = [
        "P3_acute_junction", "P3_P11_sharp_or_swiggle", "P6C_70_90_parallel_overlap",
        "P10_hierarchy_inversion", "P13_tjunc_missing_host_node",
        "P17_through_road_t_bend", "P17C_staggered_t_jogs",
        "P18A_faceted_bend", "P18B_uneven_step_spacing", "P18C_arc_flattened_vs_baseline",
        "P19A_exact_sdf_coastal_oscillation", "P19B_dual_tensor_mismatch",
        "P20_mid_right_angle_split", "P21_rail_parallel_swing",
        "P23_unobstructed_must_fix",
    ]
    metrics["total_critical"] = sum(len(findings[k]) for k in critical_keys)
    metrics["total_warn"] = sum(len(findings[k]) for k in warn_keys)

    return {
        "schema": CFG["SCHEMA_VERSION"],
        "target_file": target_name,
        "baseline_file": baseline_name,
        "metrics": metrics,
        "counts": {k: len(v) for k, v in findings.items()},
        "findings": dict(findings),
    }


def run_full_dna_audit(target_html, baseline_html=None, run_p16=True):
    md, base_arr, html_text = extract_editor_assets(target_html)
    base_md = None
    if baseline_html and os.path.exists(baseline_html):
        base_md, _, _ = extract_editor_assets(baseline_html)
    return run_full_dna_audit_data(
        md, base_arr=base_arr, html_text=html_text,
        target_name=os.path.basename(target_html),
        baseline_md=base_md,
        baseline_name=os.path.basename(baseline_html) if baseline_html else None,
        run_p16=run_p16,
    )


def format_markdown_report(summary):
    m = summary["metrics"]
    f = summary["findings"]
    lines = [
        f"# 星纪工厂路网 DNA 全量统一审计报告 (`{summary['target_file']}`)",
        "",
        f"- 审计引擎：`{summary['schema']}`（零 `scipy` 依赖 · 地形引擎：`{m['terrain_field_mode']}` · 耗时 `{m['runtime_sec']}s`）",
        f"- 对比基线：`{summary['baseline_file'] or '无'}`",
        f"- 路网规模：`majR = {m['majR_count']}` 条，`secR = {m['secR_count']}` 条（紧贴主干端点 `{m['secR_snapped_to_majR']}` 处）| 连通分量：`{m['P5_component_count']}` | 老城接口：`{m['P1_med_gate_links']}`",
        f"- 宏观质量：张量场误差均值 **`{m['P12_tensor_err_mean_deg']}°`**（中位 `{m['P12_tensor_err_median_deg']}°`）| 精确 800px 贴山点（`<35m`）：**`{m['P19_scrape_pts_lt35m']}`** | 总计 **CRITICAL = `{m['total_critical']}`**，**WARN = `{m['total_warn']}`**",
        "",
        "## 一、全量 DNA 门禁汇总（P0–P23）",
        "",
        "| 规则编号 | 检查项（v1.1 标定口径） | 级别 | 命中数 | 典型样本 |",
        "|---|---|---|---:|---|",
    ]
    rows = [
        ("P0", "零长度退化幽灵道路 (<2m)", "CRITICAL", "P0_zero_len_ghost"),
        ("P1", "老城主干出口未接 (严检 <=2.0m)", "CRITICAL", "P1_med_exit_unlinked"),
        ("P3(回折)", "极端回折/微刺发卡弯 (≥100° 或 ≥65°&R<10m)", "CRITICAL", "P3_micro_foldback_hairpin"),
        ("P4", "真贴轨骑行 (Q4标定: ≥40m&<38° / 非跨铁≥30m / 短距二次跨铁)", "CRITICAL", "P4_rail_riding"),
        ("P5", "游离孤岛断网分量", "CRITICAL", "P5_isolated_components"),
        ("P6A", "现代主干侵入老城 z0Ring (豁免单调合法城门通道)", "CRITICAL", "P6A_z0_intrusion"),
        ("P6B", "城外局段 ≥90% 贴身平行重叠 (R=120m, d≤24m)", "CRITICAL", "P6B_ge90_parallel_overlap"),
        ("P9", "近距无阻挡断连 (≤85m 精确地形/铁路无障碍)", "CRITICAL", "P9_near_unobstructed_disconnect"),
        ("P13(十字)", "同级渲染曲线跨交无节点 (含 majR×majR 与 majR×medMaj)", "CRITICAL", "P13_cross_without_node"),
        ("P15", "精确像素穿山/下水 + 站箱内部穿模 (Q3标定, 含Hermite曲线)", "CRITICAL", "P15_terrain_and_station_intrusion"),
        ("S/H", "矢量车站缺失 或 老城底隐藏现代路", "CRITICAL", "S_station_render_or_hidden_z0"),
        ("P3(锐角)", "同级路口锐角 (<48°)", "WARN", "P3_acute_junction"),
        ("P3/P11", "急折 (≥32° / R<62m) 或短距 S 型蛇形反弯", "WARN", "P3_P11_sharp_or_swiggle"),
        ("P6C", "城外局段 70%–90% 重度平行伴行 (R=120m)", "WARN", "P6C_70_90_parallel_overlap"),
        ("P10", "等级拓扑倒挂 (majR 断头挂接 secR / 老城低级路)", "WARN", "P10_hierarchy_inversion"),
        ("P13(丁字)", "同级丁字搭接处主线缺控制节点 (>5m)", "WARN", "P13_tjunc_missing_host_node"),
        ("P17", "贯穿主线在 T/三岔路口迎合折弯 (≥12°, 豁免封死单段)", "WARN", "P17_through_road_t_bend"),
        ("P17C", "平地可直通却错位 15–108m 拆成双丁字", "WARN", "P17C_staggered_t_jogs"),
        ("P18A", "折线感 / 多边形折角 + 渲染曲线极端折弯 (Q5标定)", "WARN", "P18A_faceted_bend"),
        ("P18B", "控制点步长失衡 (CV>0.35 或 相邻比>2.8×)", "WARN", "P18B_uneven_step_spacing"),
        ("P18C", "基线健康单弧被拉直退化/反向 (Q2标定: 排除原S弯)", "WARN", "P18C_arc_flattened_vs_baseline"),
        ("P19A", "精确 800px 同障碍切向山湖净距摆幅超限", "WARN", "P19A_exact_sdf_coastal_oscillation"),
        ("P19B", "双重张量场失配 (同时偏离全局THETA与周边街区网格)", "WARN", "P19B_dual_tensor_mismatch"),
        ("P20", "单路中段 65°–115° 硬拐/急角 (建议拆分)", "WARN", "P20_mid_right_angle_split"),
        ("P21", "伴铁主干道等距带摆幅超限 (≥45m)", "WARN", "P21_rail_parallel_swing"),
        ("P23", "前向无阻挡辐射断头 (Q1标定: dot≥0.25 + 精确地形)", "WARN", "P23_unobstructed_must_fix"),
        ("P16", "多中心稀疏度大片可建空白区 (≥18ha)", "INFO", "P16_sparsity_voids"),
        ("SecR", "次干道近主干 3–25m 疑似脱节端点", "INFO", "SecR_near_detachment_3_25m"),
        ("豁免·P23", "Q1 已过滤掉头/山湾假阳性", "INFO", "P23_backward_or_cove_exempt"),
        ("豁免·P18C", "Q2 已豁免原 S 弯修复路段", "INFO", "P18C_swiggle_fix_exempt"),
        ("豁免·P4", "Q4 斜交跨铁道口 (38°–50°)", "INFO", "P4_oblique_rail_crossing"),
        ("豁免·P6A", "合法老城门单调直连通道", "INFO", "P6A_clean_gate_exempt"),
        ("豁免·P17", "终端山/水封死合法单段联通 (如 M180)", "INFO", "P17_terminal_blocked_exempt"),
        ("豁免·P19B", "贴合周边真实街区的局部正交道路", "INFO", "P19B_local_grid_exempt"),
    ]
    for code, desc, sev, key in rows:
        items = f.get(key, [])
        sample = ", ".join([
            str(it.get("id") or it.get("host") or it.get("jog_road") or
                (f"{it['roadA']}×{it['roadB']}" if "roadA" in it else None) or
                (f"{it['guest']}->{it['host']}" if "guest" in it else None) or
                (f"{'+'.join(it['trunk'])}" if "trunk" in it else None) or
                it.get("dir") or it.get("kind") or it.get("src"))
            for it in items[:5]
        ]) if items else "无"
        lines.append(f"| **{code}** | {desc} | {sev} | **{len(items)}** | {sample} |")

    lines.append("\n## 二、重点问题明细（按严重度排序）")
    detail_sections = [
        ("P15_terrain_and_station_intrusion", "CRITICAL · P15 精确像素穿山/下水与撞站箱体"),
        ("P3_micro_foldback_hairpin", "CRITICAL · P3 极端回折与微刺发卡弯"),
        ("P4_rail_riding", "CRITICAL · P4 真贴轨骑行 / 短距二次跨铁"),
        ("P6A_z0_intrusion", "CRITICAL · P6A 现代主干越界侵入老城"),
        ("P6B_ge90_parallel_overlap", "CRITICAL · P6B 城外 ≥90% 贴身平行重叠"),
        ("P9_near_unobstructed_disconnect", "CRITICAL · P9 近距无阻挡断连"),
        ("P13_cross_without_node", "CRITICAL · P13 同级跨交无共享节点"),
        ("P1_med_exit_unlinked", "CRITICAL · P1 老城主干出口未接"),
        ("P3_acute_junction", "WARN · P3 同级路口锐角 (<48°)"),
        ("P13_tjunc_missing_host_node", "WARN · P13 丁字搭接主线缺节点"),
        ("P23_unobstructed_must_fix", "WARN · P23 前向无阻挡辐射断头 (Q1标定)"),
        ("P3_P11_sharp_or_swiggle", "WARN · P3/P11 急折或 S 型蛇形反弯"),
        ("P18C_arc_flattened_vs_baseline", "WARN · P18C 健康单弧被拉直退化 (Q2标定)"),
        ("P18A_faceted_bend", "WARN · P18A 弯曲折线感 (Q5标定)"),
        ("P18B_uneven_step_spacing", "WARN · P18B 步长失衡"),
        ("P20_mid_right_angle_split", "WARN · P20 单路中段硬拐点"),
        ("P17_through_road_t_bend", "WARN · P17 T/三岔路口贯穿主线折弯"),
        ("P19A_exact_sdf_coastal_oscillation", "WARN · P19A 精确 800px 山湖净距摆幅"),
        ("P19B_dual_tensor_mismatch", "WARN · P19B 双重张量场失配"),
        ("P21_rail_parallel_swing", "WARN · P21 伴铁不等距摆幅"),
        ("P10_hierarchy_inversion", "WARN · P10 等级拓扑倒挂"),
    ]
    for key, title in detail_sections:
        items = f.get(key, [])
        if not items:
            continue
        lines.append(f"\n### {title} ({len(items)} 处)")
        for it in items[:25]:
            lines.append(f"- `{json.dumps(it, ensure_ascii=False)}`")
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description="星纪工厂路网 DNA 全量统一检测脚本 (Shared Audit Suite v1.1)")
    ap.add_argument("target_html", help="待检测的 standalone HTML 路径")
    ap.add_argument("--baseline", default=None, help="可选：上一版本 standalone HTML，用于 P18C 健康单弧防拉直对比")
    ap.add_argument("--out-dir", default=".", help="JSON 与 Markdown 报告输出目录")
    ap.add_argument("--no-p16", action="store_true", help="跳过 P16 稀疏度空白区栅格扫描以加快批量回归")
    ap.add_argument("--strict", action="store_true", help="存在 CRITICAL 问题时返回非零退出码 (供 CI/门禁使用)")
    args = ap.parse_args()

    os.makedirs(args.out_dir, exist_ok=True)
    summary = run_full_dna_audit(args.target_html, args.baseline, run_p16=not args.no_p16)
    md_text = format_markdown_report(summary)

    json_path = os.path.join(args.out_dir, "dna_audit_summary.json")
    md_path = os.path.join(args.out_dir, "dna_audit_report.md")
    with open(json_path, "w", encoding="utf-8") as jf:
        json.dump(summary, jf, ensure_ascii=False, indent=2)
    with open(md_path, "w", encoding="utf-8") as mf:
        mf.write(md_text)

    print(md_text.split("## 二、")[0])
    print(f"已输出：{json_path} 与 {md_path}")
    if args.strict and summary["metrics"]["total_critical"] > 0:
        sys.exit(2)


if __name__ == "__main__":
    main()
