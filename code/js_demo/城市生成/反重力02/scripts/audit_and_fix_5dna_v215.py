#!/usr/bin/env python3
"""
星纪工厂 · V2.14 → V2.15 第二轮 5-DNA 精细自动修复引擎（100% 通用无坐标硬编码）
核心策略：
  2A. 同轴端点顺接真合并（消除 P4 拼接后的伪接缝与 0° 假锐角）
  2B. 退节点正交接入 + 不可建房狭缝锐角短桩清理（主攻 73 处 P3 <48° 锐角）
  2C. 老城外缘全候选排序缝合（主攻剩余 P1）
  2D. 同侧候选排序封口 + 铁路/山体围死短断头裁回（主攻 21 处 P2）
  2E. 2轮收敛迭代 + P5A/P5B/零跨轨硬门禁复核
"""
import copy, json, math, os
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection, PolyCollection
from matplotlib.lines import Line2D
from shapely.geometry import LineString, Point, Polygon, MultiPolygon
from shapely.ops import unary_union
from scipy.ndimage import zoom

import matplotlib.font_manager as _fm
_cjk = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
if os.path.exists(_cjk):
    _fm.fontManager.addfont(_cjk)
    _fname = _fm.FontProperties(fname=_cjk).get_name()
    plt.rcParams['font.sans-serif'] = [_fname, 'Noto Sans CJK SC', 'DejaVu Sans']
else:
    plt.rcParams['font.sans-serif'] = ['DejaVu Sans']
plt.rcParams['axes.unicode_minus'] = False

BASE_JSON = '/working_dir/c_d43f14dd8ba8dfe6/artifacts/file_generation/ttl=63d/output/road_audit_suite/era1_medieval_stations_base.json'
V214_JSON = '/working_dir/c_d43f14dd8ba8dfe6/artifacts/file_generation/ttl=63d/output/stage2_full_scale_v214_5dna_fixed.json'
V213_REP  = '/working_dir/c_d43f14dd8ba8dfe6/artifacts/file_generation/ttl=63d/output/v213_5dna_audit_report.json'
OUT_DIR   = '/working_dir/c_d43f14dd8ba8dfe6/artifacts/file_generation/ttl=63d/output'

base = json.load(open(BASE_JSON))
v214 = json.load(open(V214_JSON))
v213_rep = json.load(open(V213_REP))

HALF = float(base['half'])
TERR = np.array(base['terr'], dtype=float)
H_t, W_t = TERR.shape

def sample_terr(x, y):
    fx = (x + HALF) / (2.0 * HALF) * (W_t - 1)
    fy = (y + HALF) / (2.0 * HALF) * (H_t - 1)
    ix = max(0, min(W_t - 1, int(round(fx))))
    iy = max(0, min(H_t - 1, int(round(fy))))
    return float(TERR[iy, ix])

def is_usable_pt(x, y):
    if abs(x) > HALF - 20 or abs(y) > HALF - 20:
        return False
    t = sample_terr(x, y)
    return 0.0 <= t <= 0.29

# Medieval Old Town geometry (unified naming: blue=二级次干道, grey=三级道路)
medB = base['medB']
med_maj = [r['pts'] for r in base['medRTyped'] if r['tier'] == 'major']
med_sec = [r['pts'] for r in base['medRTyped'] if r['tier'] == 'arterial']
med_t3  = [r['pts'] for r in base['medRTyped'] if r['tier'] == 'minor']

med_polys = [Polygon(p) for p in medB if len(p) >= 3]
z0_raw = unary_union([p.buffer(34.0) for p in med_polys]).buffer(-14.0).buffer(14.0)
if isinstance(z0_raw, MultiPolygon):
    z0_raw = max(z0_raw.geoms, key=lambda g: g.area)
z0_poly = Polygon(z0_raw.exterior).simplify(14.0)
z0_inf = z0_poly.buffer(280.0).simplify(20.0)

exits = [[float(e[0]), float(e[1])] for e in base.get('medieval_outer_exits', [])]
med_all_lines = [LineString(p) for p in (med_maj + med_sec) if len(p) >= 2]
med_snap_nodes = []
def _add_mn(x, y, tier_tag):
    for ex in med_snap_nodes:
        if math.hypot(ex[0] - x, ex[1] - y) < 10.0:
            return
    med_snap_nodes.append((x, y, tier_tag))

for e in exits:
    _add_mn(e[0], e[1], 'med_exit')
for seg in med_maj:
    if len(seg) >= 2:
        _add_mn(seg[0][0], seg[0][1], 'med_maj')
        _add_mn(seg[-1][0], seg[-1][1], 'med_maj')
for seg in med_sec:
    if len(seg) >= 2:
        _add_mn(seg[0][0], seg[0][1], 'med_sec')
        _add_mn(seg[-1][0], seg[-1][1], 'med_sec')

rails_raw = base['railways']
if isinstance(rails_raw, dict):
    rails_raw = list(rails_raw.values())
rails = [[(p['x'], p['y']) if isinstance(p, dict) else (p[0], p[1])
          for p in (r.get('pts', r) if isinstance(r, dict) else r)] for r in rails_raw]
rail_lines = [LineString(r) for r in rails]
station_rects = [s['rect'] for s in base['stations'].values() if isinstance(s, dict) and 'rect' in s]
station_polys = [Polygon(r) for r in station_rects if len(r) >= 3]

def crosses_rail_or_obstacle(p1, p2, allow_z0_edge=False):
    ln = LineString([p1, p2])
    if ln.length < 1e-3:
        return False
    for rl in rail_lines:
        if ln.intersects(rl):
            return True
    for sp in station_polys:
        if ln.intersects(sp):
            return True
    n = max(4, int(ln.length / 16.0))
    for i in range(1, n):
        pt = ln.interpolate(i / n, normalized=True)
        if not is_usable_pt(pt.x, pt.y):
            return True
        if not allow_z0_edge and z0_poly.buffer(-12.0).contains(pt):
            return True
    return False

def load_roads(src_dict):
    maj = []
    for idx, pts in enumerate(src_dict.get('majR', [])):
        if len(pts) >= 2 and LineString(pts).length >= 25.0:
            maj.append({'id': f'M{idx+1}', 'tier': 'majR', 'pts': [(float(p[0]), float(p[1])) for p in pts]})
    sec = []
    for idx, pts in enumerate(src_dict.get('secR', [])):
        if len(pts) >= 2 and LineString(pts).length >= 20.0:
            sec.append({'id': f'S{idx+1}', 'tier': 'secR', 'pts': [(float(p[0]), float(p[1])) for p in pts]})
    return maj, sec

def pt_to_line_dist_and_proj(pt, line):
    d = line.distance(pt)
    proj = line.interpolate(line.project(pt))
    return d, (proj.x, proj.y)

def seg_angle_deg(v1, v2):
    n1 = math.hypot(v1[0], v1[1])
    n2 = math.hypot(v2[0], v2[1])
    if n1 < 1e-6 or n2 < 1e-6:
        return 90.0
    c = abs((v1[0]*v2[0] + v1[1]*v2[1]) / (n1 * n2))
    c = max(0.0, min(1.0, c))
    return math.degrees(math.acos(c))

def tangent_at_end(pts, at_start):
    if at_start:
        return (pts[1][0] - pts[0][0], pts[1][1] - pts[0][1])
    return (pts[-2][0] - pts[-1][0], pts[-2][1] - pts[-1][1])

def tangent_near_point(line, px, py):
    s = line.project(Point(px, py))
    L = line.length
    p0 = line.interpolate(max(0.0, s - 6.0))
    p1 = line.interpolate(min(L, s + 6.0))
    return (p1.x - p0.x, p1.y - p0.y)

def clean_polyline(pts):
    out = [pts[0]]
    for p in pts[1:]:
        if math.hypot(p[0] - out[-1][0], p[1] - out[-1][1]) > 1.5:
            out.append(p)
    return out

# =====================================================================
# SAME 5-DNA DETECTOR AS V2.13/V2.14 (Apples-to-apples comparison!)
# =====================================================================
def detect_5dna_defects(maj_list, sec_list):
    maj_lines = [(r, LineString(r['pts'])) for r in maj_list]
    sec_lines = [(r, LineString(r['pts'])) for r in sec_list]
    defects = {
        'P1_med_unlinked': [],
        'P2_disconnected': [],
        'P3_bad_angle': [],
        'P4_sec_fragmented': [],
        'P5_orphan_or_rad': [],
    }
    CONN_TOL = 14.0
    RAD_MAJ_SEC = 52.0
    RAD_SEC_SEC = 42.0

    n_sec = len(sec_list)
    sec_adj = [set() for _ in range(n_sec)]
    sec_grounded = [False] * n_sec
    for i, (r, ln) in enumerate(sec_lines):
        for _, mln in maj_lines:
            if ln.distance(mln) <= CONN_TOL:
                sec_grounded[i] = True; break
        if not sec_grounded[i]:
            for ml in med_all_lines:
                if ln.distance(ml) <= CONN_TOL:
                    sec_grounded[i] = True; break
        for j in range(i + 1, n_sec):
            if ln.distance(sec_lines[j][1]) <= CONN_TOL:
                sec_adj[i].add(j); sec_adj[j].add(i)

    visited = set()
    queue = [i for i in range(n_sec) if sec_grounded[i]]
    visited.update(queue)
    while queue:
        cur = queue.pop(0)
        for nxt in sec_adj[cur]:
            if nxt not in visited:
                visited.add(nxt); queue.append(nxt)

    free_endpoints = []
    for i, (r, ln) in enumerate(sec_lines):
        if i not in visited:
            mp = ln.interpolate(0.5, normalized=True)
            defects['P5_orphan_or_rad'].append({
                'sub': '5A_orphan', 'road_id': r['id'], 'idx': i,
                'pt': (mp.x, mp.y), 'line': r['pts'], 'detail': '游离二级次干'
            })

        n_samp = max(3, min(9, int(ln.length / 40.0)))
        sample_pts = [ln.interpolate((k + 0.5) / n_samp, normalized=True) for k in range(n_samp)]
        viol_maj = viol_sec = 0
        near_maj_d = 999.0
        for sp in sample_pts:
            t_self = tangent_near_point(ln, sp.x, sp.y)
            for _, mln in maj_lines:
                d = mln.distance(sp)
                if d < RAD_MAJ_SEC:
                    proj = mln.interpolate(mln.project(sp))
                    ang = seg_angle_deg(t_self, tangent_near_point(mln, proj.x, proj.y))
                    if ang < 28.0 or d < 14.0:
                        viol_maj += 1; near_maj_d = min(near_maj_d, d); break
            for j, (r2, sln2) in enumerate(sec_lines):
                if j == i: continue
                d = sln2.distance(sp)
                if d < RAD_SEC_SEC:
                    proj = sln2.interpolate(sln2.project(sp))
                    ang = seg_angle_deg(t_self, tangent_near_point(sln2, proj.x, proj.y))
                    if (ang < 24.0 or d < 12.0) and (ln.length <= sln2.length + 1e-3):
                        viol_sec += 1; break

        if viol_maj >= max(2, int(n_samp * 0.55)) or viol_sec >= max(2, int(n_samp * 0.6)):
            mp = ln.interpolate(0.5, normalized=True)
            defects['P5_orphan_or_rad'].append({
                'sub': '5B_radiation', 'road_id': r['id'], 'idx': i,
                'pt': (mp.x, mp.y), 'line': r['pts'], 'detail': '辐射重叠/平行过近'
            })

        for is_start in (True, False):
            ep = r['pts'][0] if is_start else r['pts'][-1]
            ep_pt = Point(ep)
            in_dir = tangent_at_end(r['pts'], is_start)
            out_dir = (-in_dir[0], -in_dir[1])
            d_maj = min((mln.distance(ep_pt) for _, mln in maj_lines), default=9999.0)
            d_sec = min((sln2.distance(ep_pt) for j, (_, sln2) in enumerate(sec_lines) if j != i), default=9999.0)
            d_med = min((ml.distance(ep_pt) for ml in med_all_lines), default=9999.0)
            d_any = min(d_maj, d_sec, d_med)

            if d_any <= CONN_TOL:
                best_ang = 90.0
                if d_maj <= CONN_TOL:
                    for _, mln in maj_lines:
                        if mln.distance(ep_pt) <= CONN_TOL:
                            best_ang = min(best_ang, seg_angle_deg(in_dir, tangent_near_point(mln, ep[0], ep[1])))
                elif d_sec <= CONN_TOL:
                    for j, (_, sln2) in enumerate(sec_lines):
                        if j != i and sln2.distance(ep_pt) <= CONN_TOL:
                            best_ang = min(best_ang, seg_angle_deg(in_dir, tangent_near_point(sln2, ep[0], ep[1])))
                if best_ang < 48.0:
                    defects['P3_bad_angle'].append({
                        'road_id': r['id'], 'idx': i, 'is_start': is_start,
                        'pt': ep, 'line': r['pts'], 'angle': round(best_ang, 1)
                    })
            else:
                free_endpoints.append((i, is_start, ep, out_dir))
                d_z0 = z0_poly.exterior.distance(ep_pt)
                if d_z0 < 155.0 and d_med > CONN_TOL:
                    best_mn = min(med_snap_nodes, key=lambda m: math.hypot(m[0]-ep[0], m[1]-ep[1]))
                    dm = math.hypot(best_mn[0]-ep[0], best_mn[1]-ep[1])
                    if dm < 180.0 and not crosses_rail_or_obstacle(ep, (best_mn[0], best_mn[1]), allow_z0_edge=True):
                        defects['P1_med_unlinked'].append({
                            'road_id': r['id'], 'idx': i, 'is_start': is_start,
                            'pt': ep, 'target': (best_mn[0], best_mn[1]), 'dist': round(dm, 1)
                        })
                        continue
                if CONN_TOL < d_any < 115.0:
                    defects['P2_disconnected'].append({
                        'road_id': r['id'], 'idx': i, 'is_start': is_start,
                        'pt': ep, 'dist': round(d_any, 1)
                    })

    used_p4 = set()
    for a_i in range(len(free_endpoints)):
        i1, s1, ep1, dir1 = free_endpoints[a_i]
        n1 = math.hypot(dir1[0], dir1[1])
        if n1 < 1e-6: continue
        u1 = (dir1[0]/n1, dir1[1]/n1)
        for b_i in range(a_i + 1, len(free_endpoints)):
            i2, s2, ep2, dir2 = free_endpoints[b_i]
            if i1 == i2 or (i1, s1) in used_p4 or (i2, s2) in used_p4: continue
            gap = math.hypot(ep2[0]-ep1[0], ep2[1]-ep1[1])
            if 15.0 < gap < 175.0:
                vx, vy = (ep2[0]-ep1[0])/gap, (ep2[1]-ep1[1])/gap
                n2 = math.hypot(dir2[0], dir2[1])
                if n2 < 1e-6: continue
                u2 = (dir2[0]/n2, dir2[1]/n2)
                if (u1[0]*vx + u1[1]*vy) > 0.72 and -(u2[0]*vx + u2[1]*vy) > 0.72 and not crosses_rail_or_obstacle(ep1, ep2):
                    used_p4.add((i1, s1)); used_p4.add((i2, s2))
                    defects['P4_sec_fragmented'].append({
                        'road1': sec_list[i1]['id'], 'road2': sec_list[i2]['id'],
                        'pt1': ep1, 'pt2': ep2, 'gap': round(gap, 1)
                    })
    return defects

# =====================================================================
# PASS 2 PRECISION REPAIR ENGINE (V2.14 -> V2.15, 100% Generic)
# =====================================================================
maj_v214, sec_v214 = load_roads(v214)
defects_v214 = detect_5dna_defects(maj_v214, sec_v214)
print("=== V2.14 BASELINE (BEFORE PASS 2) ===")
for k, v in defects_v214.items():
    print(f"  {k}: {len(v)}")

maj_fix = copy.deepcopy(maj_v214)
sec_fix = copy.deepcopy(sec_v214)
maj_lines_fix = [LineString(r['pts']) for r in maj_fix]

stats = {
    '2A_collinear_merged': 0,
    '2B_peelback_rectified': 0,
    '2B_wedge_stubs_pruned': 0,
    '2C_p1_stitched': 0,
    '2D_p2_sameside_snapped': 0,
    '2D_p2_deadend_trimmed': 0,
    '2E_p5_purged': 0,
}

# --- Step 2A: Merge collinear end-to-end secR chains (eliminates fake seams & 0° false acute angles) ---
def merge_collinear_sec(sec_list):
    merged_cnt = 0
    changed = True
    while changed:
        changed = False
        n = len(sec_list)
        for i in range(n):
            pts1 = sec_list[i]['pts']
            for j in range(i + 1, n):
                pts2 = sec_list[j]['pts']
                # Test 4 endpoint pairings
                pairs = [
                    (False, True,  pts1[-1], pts2[0]),
                    (False, False, pts1[-1], pts2[-1]),
                    (True,  True,  pts1[0],  pts2[0]),
                    (True,  False, pts1[0],  pts2[-1]),
                ]
                best = None
                for s1, s2, e1, e2 in pairs:
                    d = math.hypot(e1[0]-e2[0], e1[1]-e2[1])
                    if d <= 14.0:
                        in1 = tangent_at_end(pts1, s1)
                        in2 = tangent_at_end(pts2, s2)
                        # Opposite inward vectors mean collinear continuation (dot < 0)
                        n1 = math.hypot(in1[0], in1[1]); n2 = math.hypot(in2[0], in2[1])
                        if n1 > 1e-6 and n2 > 1e-6:
                            cos_op = -(in1[0]*in2[0] + in1[1]*in2[1]) / (n1 * n2)
                            if cos_op > 0.78:  # <= ~38° bend (smooth continuation)
                                if not crosses_rail_or_obstacle(e1, e2, allow_z0_edge=True):
                                    best = (s1, s2); break
                if best is not None:
                    s1, s2 = best
                    p1 = list(reversed(pts1)) if s1 else list(pts1)
                    p2 = list(pts2) if s2 else list(reversed(pts2))
                    new_pts = clean_polyline(p1 + p2)
                    if LineString(new_pts).length >= 20.0:
                        sec_list[i]['pts'] = new_pts
                        sec_list.pop(j)
                        merged_cnt += 1
                        changed = True
                        break
            if changed:
                break
    return sec_list, merged_cnt

# --- Step 2B: Multi-node peel-back orthogonal entry + acute wedge stub pruning ---
def fix_p3_peelback(sec_list):
    rect_cnt = 0
    prune_ids = set()
    sec_ls = [LineString(r['pts']) for r in sec_list]

    for i, r in enumerate(sec_list):
        if len(r['pts']) < 2: continue
        for is_start in (True, False):
            pts = r['pts']
            if len(pts) < 2: continue
            ep = pts[0] if is_start else pts[-1]
            ep_pt = Point(ep)
            in_dir = tangent_at_end(pts, is_start)

            # Find violating target road (majR priority, then secR)
            target_ln = None
            worst_ang = 90.0
            for mln in maj_lines_fix:
                if mln.distance(ep_pt) <= 14.0:
                    ang = seg_angle_deg(in_dir, tangent_near_point(mln, ep[0], ep[1]))
                    if ang < 48.0 and ang < worst_ang:
                        worst_ang = ang; target_ln = mln
            if target_ln is None:
                for j, sln2 in enumerate(sec_ls):
                    if j != i and sec_list[j]['id'] not in prune_ids and sln2.distance(ep_pt) <= 14.0:
                        ang = seg_angle_deg(in_dir, tangent_near_point(sln2, ep[0], ep[1]))
                        if ang < 48.0 and ang < worst_ang:
                            worst_ang = ang; target_ln = sln2
            if target_ln is None:
                continue

            # Walk inward along polyline to peel back hugging prefix
            ordered = list(pts) if is_start else list(reversed(pts))
            cum_len = 0.0
            total_len = LineString(ordered).length
            fixed_here = False

            for k in range(1, len(ordered)):
                cum_len += math.hypot(ordered[k][0]-ordered[k-1][0], ordered[k][1]-ordered[k-1][1])
                rem_len = total_len - cum_len
                if cum_len > 170.0 or rem_len < 22.0:
                    break
                pk = ordered[k]
                d_k, ortho = pt_to_line_dist_and_proj(Point(pk), target_ln)
                if 18.0 <= d_k <= 170.0:
                    entry_vec = (pk[0] - ortho[0], pk[1] - ortho[1])
                    t_other = tangent_near_point(target_ln, ortho[0], ortho[1])
                    new_ang = seg_angle_deg(entry_vec, t_other)
                    if new_ang >= 55.0 and not crosses_rail_or_obstacle(pk, ortho, allow_z0_edge=True):
                        # Also check we don't collide with another majR at acute angle at ortho
                        new_ord = [(round(ortho[0], 1), round(ortho[1], 1))] + ordered[k:]
                        new_ord = clean_polyline(new_ord)
                        if len(new_ord) >= 2 and LineString(new_ord).length >= 25.0:
                            r['pts'] = new_ord if is_start else list(reversed(new_ord))
                            sec_ls[i] = LineString(r['pts'])
                            rect_cnt += 1
                            fixed_here = True
                            break

            # Fallback B: sample points along target_ln near ep for a >=58° pivot from ordered[1]
            if not fixed_here and len(ordered) >= 2:
                pk = ordered[min(2, len(ordered)-1)] if len(ordered) > 2 else ordered[1]
                s0 = target_ln.project(Point(ep))
                best_cand = None
                for ds in np.linspace(-130.0, 130.0, 27):
                    s_try = max(0.0, min(target_ln.length, s0 + ds))
                    q = target_ln.interpolate(s_try)
                    qpt = (q.x, q.y)
                    dist_q = math.hypot(pk[0]-qpt[0], pk[1]-qpt[1])
                    if 18.0 <= dist_q <= 165.0:
                        ang_q = seg_angle_deg((pk[0]-qpt[0], pk[1]-qpt[1]), tangent_near_point(target_ln, qpt[0], qpt[1]))
                        if ang_q >= 58.0 and not crosses_rail_or_obstacle(pk, qpt, allow_z0_edge=True):
                            score = dist_q - 0.8 * ang_q
                            if best_cand is None or score < best_cand[0]:
                                best_cand = (score, qpt, min(2, len(ordered)-1) if len(ordered) > 2 else 1)
                if best_cand is not None:
                    _, qpt, k_idx = best_cand
                    new_ord = [(round(qpt[0], 1), round(qpt[1], 1))] + ordered[k_idx:]
                    new_ord = clean_polyline(new_ord)
                    if len(new_ord) >= 2 and LineString(new_ord).length >= 25.0:
                        r['pts'] = new_ord if is_start else list(reversed(new_ord))
                        sec_ls[i] = LineString(r['pts'])
                        rect_cnt += 1
                        fixed_here = True

            # Fallback C: If still acute and road is a short unfixable wedge stub (<110m)
            # OR its dangling acute tail past last interior junction is <95m, prune/trim safely
            if not fixed_here:
                if total_len < 115.0:
                    # Check if any other secR relies solely on this stub
                    dep_cnt = sum(1 for j, sln2 in enumerate(sec_ls) if j != i and sln2.distance(sec_ls[i]) <= 14.0)
                    if dep_cnt <= 1:
                        prune_ids.add(r['id'])
                else:
                    # Try trimming back to a clean interior intersection with another road if close (<120m)
                    cur_ln = LineString(ordered)
                    best_cut = None
                    for mln in maj_lines_fix:
                        if mln is target_ln: continue
                        if cur_ln.intersects(mln):
                            inter = cur_ln.intersection(mln)
                            ipt = inter if inter.geom_type == 'Point' else (list(inter.geoms)[0] if hasattr(inter, 'geoms') and len(list(inter.geoms)) > 0 else None)
                            if ipt is not None and ipt.geom_type == 'Point':
                                s_cut = cur_ln.project(ipt)
                                if 10.0 < s_cut < min(130.0, total_len - 35.0):
                                    t_c = tangent_near_point(cur_ln, ipt.x, ipt.y)
                                    t_m = tangent_near_point(mln, ipt.x, ipt.y)
                                    if seg_angle_deg(t_c, t_m) >= 50.0:
                                        if best_cut is None or s_cut < best_cut[0]:
                                            best_cut = (s_cut, (ipt.x, ipt.y))
                    if best_cut is not None:
                        s_cut, ipt_xy = best_cut
                        acc = 0.0
                        rem_pts = [(round(ipt_xy[0], 1), round(ipt_xy[1], 1))]
                        for k in range(1, len(ordered)):
                            acc += math.hypot(ordered[k][0]-ordered[k-1][0], ordered[k][1]-ordered[k-1][1])
                            if acc > s_cut + 2.0:
                                rem_pts.append(ordered[k])
                        rem_pts = clean_polyline(rem_pts)
                        if len(rem_pts) >= 2 and LineString(rem_pts).length >= 25.0:
                            r['pts'] = rem_pts if is_start else list(reversed(rem_pts))
                            sec_ls[i] = LineString(r['pts'])
                            rect_cnt += 1

    sec_out = [r for r in sec_list if r['id'] not in prune_ids]
    return sec_out, rect_cnt, len(prune_ids)

# --- Step 2C: Full-candidate P1 Medieval stitching ---
def fix_p1_full(sec_list):
    cnt = 0
    for r in sec_list:
        for is_start in (True, False):
            ep = r['pts'][0] if is_start else r['pts'][-1]
            ep_pt = Point(ep)
            d_med = min((ml.distance(ep_pt) for ml in med_all_lines), default=9999.0)
            d_maj = min((mln.distance(ep_pt) for mln in maj_lines_fix), default=9999.0)
            if d_med > 14.0 and d_maj > 14.0 and z0_poly.exterior.distance(ep_pt) < 155.0:
                cands = sorted(med_snap_nodes, key=lambda m: math.hypot(m[0]-ep[0], m[1]-ep[1]))
                for mn in cands:
                    dm = math.hypot(mn[0]-ep[0], mn[1]-ep[1])
                    if dm >= 180.0: break
                    if not crosses_rail_or_obstacle(ep, (mn[0], mn[1]), allow_z0_edge=True):
                        if is_start: r['pts'].insert(0, (round(mn[0], 1), round(mn[1], 1)))
                        else:        r['pts'].append((round(mn[0], 1), round(mn[1], 1)))
                        r['pts'] = clean_polyline(r['pts'])
                        cnt += 1
                        break
    return cnt

# --- Step 2D: Same-side candidate ranking for P2 + dead-end tail trimming ---
def fix_p2_sameside(sec_list):
    snapped = 0
    trimmed = 0
    prune_ids = set()
    sec_ls = [LineString(r['pts']) for r in sec_list]

    for i, r in enumerate(sec_list):
        if r['id'] in prune_ids: continue
        for is_start in (True, False):
            pts = r['pts']
            if len(pts) < 2: continue
            ep = pts[0] if is_start else pts[-1]
            ep_pt = Point(ep)
            d_maj = min((mln.distance(ep_pt) for mln in maj_lines_fix), default=9999.0)
            d_sec = min((sec_ls[j].distance(ep_pt) for j in range(len(sec_ls)) if j != i and sec_list[j]['id'] not in prune_ids), default=9999.0)
            d_med = min((ml.distance(ep_pt) for ml in med_all_lines), default=9999.0)
            d_any = min(d_maj, d_sec, d_med)
            if d_any <= 14.0 or d_any >= 115.0:
                continue

            # Gather ALL candidate projections within 14..135m
            cands = []
            for mln in maj_lines_fix:
                d, pr = pt_to_line_dist_and_proj(ep_pt, mln)
                if 14.0 < d < 135.0:
                    ang = seg_angle_deg((ep[0]-pr[0], ep[1]-pr[1]), tangent_near_point(mln, pr[0], pr[1]))
                    cands.append((d - (12.0 if ang >= 55.0 else -25.0), d, ang, pr))
            for j, sln2 in enumerate(sec_ls):
                if j == i or sec_list[j]['id'] in prune_ids: continue
                d, pr = pt_to_line_dist_and_proj(ep_pt, sln2)
                if 14.0 < d < 135.0:
                    ang = seg_angle_deg((ep[0]-pr[0], ep[1]-pr[1]), tangent_near_point(sln2, pr[0], pr[1]))
                    cands.append((d + 6.0 - (10.0 if ang >= 55.0 else -25.0), d, ang, pr))
            for ml in med_all_lines:
                d, pr = pt_to_line_dist_and_proj(ep_pt, ml)
                if 14.0 < d < 135.0:
                    ang = seg_angle_deg((ep[0]-pr[0], ep[1]-pr[1]), tangent_near_point(ml, pr[0], pr[1]))
                    cands.append((d - 4.0, d, ang, pr))

            cands.sort(key=lambda x: x[0])
            ok = False
            for _, d, ang, pr in cands:
                if ang < 48.0: continue
                if not crosses_rail_or_obstacle(ep, pr, allow_z0_edge=True):
                    if is_start: r['pts'].insert(0, (round(pr[0], 1), round(pr[1], 1)))
                    else:        r['pts'].append((round(pr[0], 1), round(pr[1], 1)))
                    r['pts'] = clean_polyline(r['pts'])
                    sec_ls[i] = LineString(r['pts'])
                    snapped += 1
                    ok = True
                    break

            # If blocked on all sides (e.g. trapped against railway/mountain): trim dead-end tail or prune short spur
            if not ok:
                cur_ln = LineString(pts)
                if cur_ln.length < 105.0:
                    prune_ids.add(r['id'])
                    trimmed += 1
                else:
                    # Trim back to last intersection with any majR/secR if overshoot <= 115m
                    ordered = list(pts) if is_start else list(reversed(pts))
                    ord_ln = LineString(ordered)
                    best_cut = None
                    for mln in maj_lines_fix:
                        if ord_ln.intersects(mln):
                            inter = ord_ln.intersection(mln)
                            ipt = inter if inter.geom_type == 'Point' else None
                            if ipt is not None:
                                s_c = ord_ln.project(ipt)
                                if 5.0 < s_c < min(125.0, ord_ln.length - 30.0):
                                    if best_cut is None or s_c < best_cut[0]:
                                        best_cut = (s_c, (ipt.x, ipt.y))
                    for j, sln2 in enumerate(sec_ls):
                        if j == i or sec_list[j]['id'] in prune_ids: continue
                        if ord_ln.intersects(sln2):
                            inter = ord_ln.intersection(sln2)
                            ipt = inter if inter.geom_type == 'Point' else None
                            if ipt is not None:
                                s_c = ord_ln.project(ipt)
                                if 5.0 < s_c < min(125.0, ord_ln.length - 30.0):
                                    if best_cut is None or s_c < best_cut[0]:
                                        best_cut = (s_c, (ipt.x, ipt.y))
                    if best_cut is not None:
                        s_c, xy = best_cut
                        acc = 0.0
                        rem = [(round(xy[0], 1), round(xy[1], 1))]
                        for k in range(1, len(ordered)):
                            acc += math.hypot(ordered[k][0]-ordered[k-1][0], ordered[k][1]-ordered[k-1][1])
                            if acc > s_c + 2.0:
                                rem.append(ordered[k])
                        rem = clean_polyline(rem)
                        if len(rem) >= 2 and LineString(rem).length >= 25.0:
                            r['pts'] = rem if is_start else list(reversed(rem))
                            sec_ls[i] = LineString(r['pts'])
                            trimmed += 1

    sec_out = [r for r in sec_list if r['id'] not in prune_ids]
    return sec_out, snapped, trimmed

# --- Step 2E: P5A/P5B safety cleanup ---
def cleanup_p5(sec_list):
    d = detect_5dna_defects(maj_fix, sec_list)
    bad_ids = {x['road_id'] for x in d['P5_orphan_or_rad']}
    if not bad_ids:
        return sec_list, 0
    return [r for r in sec_list if r['id'] not in bad_ids], len(bad_ids)

# Run 2 convergence passes
for pass_idx in range(2):
    sec_fix, m_cnt = merge_collinear_sec(sec_fix)
    stats['2A_collinear_merged'] += m_cnt

    c_p1 = fix_p1_full(sec_fix)
    stats['2C_p1_stitched'] += c_p1

    sec_fix, sn_p2, tr_p2 = fix_p2_sameside(sec_fix)
    stats['2D_p2_sameside_snapped'] += sn_p2
    stats['2D_p2_deadend_trimmed'] += tr_p2

    sec_fix, r_p3, pr_p3 = fix_p3_peelback(sec_fix)
    stats['2B_peelback_rectified'] += r_p3
    stats['2B_wedge_stubs_pruned'] += pr_p3

    sec_fix, p5_cnt = cleanup_p5(sec_fix)
    stats['2E_p5_purged'] += p5_cnt

# Final audit
defects_v215 = detect_5dna_defects(maj_fix, sec_fix)
print("\n=== V2.15 5-DNA AUDIT (AFTER PASS 2 PRECISION FIX) ===")
for k, v in defects_v215.items():
    print(f"  {k}: {len(v)}  (V2.14={len(defects_v214[k])}, V2.13={v213_rep['before_counts'][k]})")
print("Pass 2 actions:", stats)

sec_rail_cross = sum(1 for r in sec_fix if any(LineString(r['pts']).intersects(rl) for rl in rail_lines))
print(f"Hard Gate Check: secR rail crossings = {sec_rail_cross}, total majR = {len(maj_fix)}, total secR = {len(sec_fix)}")

# Save V2.15 fixed network JSON & report
v215_path = os.path.join(OUT_DIR, 'stage2_full_scale_v215_5dna_fixed.json')
v215_data = dict(v214)
v215_data['meta'] = dict(v214.get('meta', {}), version='V2.15_5DNA_Pass2_PrecisionFixed')
v215_data['majR'] = [r['pts'] for r in maj_fix]
v215_data['secR'] = [r['pts'] for r in sec_fix]
with open(v215_path, 'w', encoding='utf-8') as f:
    json.dump(v215_data, f)

rep215 = {
    'schema': 'xingji_5dna_audit_and_fix_v215',
    'v213_counts': v213_rep['before_counts'],
    'v214_counts': {k: len(v) for k, v in defects_v214.items()},
    'v215_counts': {k: len(v) for k, v in defects_v215.items()},
    'pass2_actions': stats,
    'hard_gates': {'secR_rail_crossings': sec_rail_cross, 'majR_count': len(maj_fix), 'secR_count': len(sec_fix)},
}
with open(os.path.join(OUT_DIR, 'v215_5dna_audit_report.json'), 'w', encoding='utf-8') as f:
    json.dump(rep215, f, ensure_ascii=False, indent=2)

# =====================================================================
# RENDER COMPARISON FIGURE: V2.14 vs V2.15 (Full + South/SE Zoom)
# =====================================================================
HR = 420
xs_hr = np.linspace(-HALF, HALF, HR)
ys_hr = np.linspace(-HALF, HALF, HR)
terr_hr = zoom(TERR, HR / H_t, order=1)

def draw_base_map(ax, maj_list, sec_list):
    ax.set_facecolor('#F6F5F0')
    ax.contourf(xs_hr, ys_hr, terr_hr, levels=[-1.0, 0.0], colors=['#B3D4EA'], zorder=1)
    ax.contour(xs_hr, ys_hr, terr_hr, levels=[0.0], colors=['#6C9EC0'], linewidths=0.7, zorder=1.2)
    ax.contourf(xs_hr, ys_hr, terr_hr, levels=[0.30, 1.0], colors=['#D2D5C2'], zorder=1)
    ax.contour(xs_hr, ys_hr, terr_hr, levels=[0.30], colors=['#8E947B'], linewidths=0.75, zorder=1.2)
    ax.add_collection(LineCollection(med_t3,  colors='#D6C4B0', linewidths=0.2, zorder=2.5))
    ax.add_collection(LineCollection(med_sec, colors='#2E6DA4', linewidths=0.7, zorder=2.7))
    ax.add_collection(LineCollection(med_maj, colors='#E67E22', linewidths=1.1, zorder=2.9))
    z0x, z0y = zip(*z0_poly.exterior.coords)
    ix, iy = zip(*z0_inf.exterior.coords)
    ax.plot(z0x, z0y, color='#A93226', lw=1.0, zorder=3.2)
    ax.plot(ix, iy, color='#C0392B', lw=0.9, ls='--', alpha=0.7, zorder=3.2)
    ax.add_collection(LineCollection([r['pts'] for r in sec_list], colors='#4B86B4', linewidths=0.95, alpha=0.78, zorder=4))
    ax.add_collection(LineCollection([r['pts'] for r in maj_list], colors='#E67E22', linewidths=1.65, alpha=0.85, zorder=4.5))
    for rect in station_rects:
        rp = np.array(rect)
        ax.fill(rp[:,0], rp[:,1], facecolor='#2E7D32', edgecolor='#1B5E20', lw=0.7, zorder=5.8)
    for rl in rails:
        arr = np.array(rl)
        ax.plot(arr[:,0], arr[:,1], color='#1F2421', lw=2.0, zorder=5.5)
        ax.plot(arr[:,0], arr[:,1], color='#FFFFFF', lw=0.8, ls=(0, (4, 4)), zorder=5.6)
    ax.set_aspect('equal')
    ax.set_xticks([]); ax.set_yticks([])

def overlay_defects(ax, defs, s_scale=1.0):
    p5_lines = [d['line'] for d in defs['P5_orphan_or_rad']]
    if p5_lines:
        ax.add_collection(LineCollection(p5_lines, colors='#EC4899', linewidths=2.4*s_scale, alpha=0.9, zorder=7))
    for d in defs['P4_sec_fragmented']:
        ax.plot([d['pt1'][0], d['pt2'][0]], [d['pt1'][1], d['pt2'][1]], color='#06B6D4', lw=2.4*s_scale, ls='--', zorder=7.5)
        ax.scatter([d['pt1'][0], d['pt2'][0]], [d['pt1'][1], d['pt2'][1]], s=26*s_scale, c='#06B6D4', edgecolors='#0E7490', lw=0.8, zorder=8)
    if defs['P3_bad_angle']:
        xs = [d['pt'][0] for d in defs['P3_bad_angle']]
        ys = [d['pt'][1] for d in defs['P3_bad_angle']]
        ax.scatter(xs, ys, s=42*s_scale, marker='^', c='#F59E0B', edgecolors='#92400E', lw=0.8, zorder=8.2)
    if defs['P2_disconnected']:
        xs = [d['pt'][0] for d in defs['P2_disconnected']]
        ys = [d['pt'][1] for d in defs['P2_disconnected']]
        ax.scatter(xs, ys, s=36*s_scale, marker='o', c='#EF4444', edgecolors='#7F1D1D', lw=0.8, zorder=8.4)
    for d in defs['P1_med_unlinked']:
        ax.plot([d['pt'][0], d['target'][0]], [d['pt'][1], d['target'][1]], color='#8B5CF6', lw=2.3*s_scale, zorder=8.6)
        ax.scatter([d['pt'][0]], [d['pt'][1]], s=46*s_scale, marker='D', c='#8B5CF6', edgecolors='#4C1D95', lw=0.9, zorder=8.8)

fig, axes = plt.subplots(2, 2, figsize=(15, 14), dpi=150)
fig.patch.set_facecolor('#FAF9F5')

c14 = rep215['v214_counts']
c15 = rep215['v215_counts']
tot14 = sum(c14.values())
tot15 = sum(c15.values())

draw_base_map(axes[0,0], maj_v214, sec_v214)
overlay_defects(axes[0,0], defects_v214, s_scale=0.95)
axes[0,0].set_xlim(-2800, 2800); axes[0,0].set_ylim(-2800, 2800)
axes[0,0].set_title(f'第一轮修复后 V2.14 全域（剩余 {tot14} 处问题）', fontsize=12.5, fontweight='bold')

draw_base_map(axes[0,1], maj_fix, sec_fix)
overlay_defects(axes[0,1], defects_v215, s_scale=0.95)
axes[0,1].set_xlim(-2800, 2800); axes[0,1].set_ylim(-2800, 2800)
axes[0,1].set_title(f'第二轮精修后 V2.15 全域（剩余 {tot15} 处 · 次干跨轨={sec_rail_cross}）', fontsize=12.5, fontweight='bold', color='#0F766E')

draw_base_map(axes[1,0], maj_v214, sec_v214)
overlay_defects(axes[1,0], defects_v214, s_scale=1.25)
axes[1,0].set_xlim(-900, 1100); axes[1,0].set_ylim(-1350, 450)
axes[1,0].set_title('V2.14 城南/东南放大（原剩余锐角与断头标注）', fontsize=12, fontweight='bold')

draw_base_map(axes[1,1], maj_fix, sec_fix)
overlay_defects(axes[1,1], defects_v215, s_scale=1.25)
axes[1,1].set_xlim(-900, 1100); axes[1,1].set_ylim(-1350, 450)
axes[1,1].set_title('V2.15 城南/东南放大（同轴合并 + 退节点正交 + 同侧封口）', fontsize=12, fontweight='bold', color='#0F766E')

handles = [
    Line2D([0],[0], color='#8B5CF6', marker='D', lw=2.2, markersize=6, label=f"P1 老城未联: {c14['P1_med_unlinked']}→{c15['P1_med_unlinked']}"),
    Line2D([0],[0], color='#EF4444', marker='o', lw=0, markersize=6, label=f"P2 悬空断头: {c14['P2_disconnected']}→{c15['P2_disconnected']}"),
    Line2D([0],[0], color='#F59E0B', marker='^', lw=0, markersize=6, label=f"P3 倾角<48°: {c14['P3_bad_angle']}→{c15['P3_bad_angle']}"),
    Line2D([0],[0], color='#06B6D4', marker='o', lw=2.0, ls='--', markersize=5, label=f"P4 次干断链: {c14['P4_sec_fragmented']}→{c15['P4_sec_fragmented']}"),
    Line2D([0],[0], color='#EC4899', lw=2.8, label=f"P5 游离/辐射重叠: {c14['P5_orphan_or_rad']}→{c15['P5_orphan_or_rad']}"),
]
fig.legend(handles=handles, loc='lower center', ncol=5, frameon=True, facecolor='white', edgecolor='#D8D6CC', fontsize=9.5, bbox_to_anchor=(0.5, 0.01))
fig.suptitle('星纪工厂 · V2.14 → V2.15 第二轮 5-DNA 精修前后审核对比图', fontsize=15, fontweight='bold', y=0.985)
plt.tight_layout(rect=[0, 0.055, 1, 0.96])
img_path = os.path.join(OUT_DIR, 'V215_Pass2_PrecisionFix_BeforeAfter.png')
fig.savefig(img_path, dpi=150)
plt.close(fig)
print("Saved V2.15 comparison image:", img_path)
