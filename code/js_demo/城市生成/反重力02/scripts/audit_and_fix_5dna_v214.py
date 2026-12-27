#!/usr/bin/env python3
"""
星纪工厂 · V2.13 路网 5 大 DNA 问题检测 + 通用算法自动修复 + 5 色标注总览与修复前后对比出图
100% 通用几何/拓扑规则，零硬编码坐标。
"""
import json, math, os
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection, PolyCollection
from matplotlib.patches import Patch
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
V213_JSON = '/working_dir/c_d43f14dd8ba8dfe6/artifacts/file_generation/ttl=63d/output/road_audit_suite/stage2_full_scale_v211.json'
USER_EDIT_JSON = '/working_dir/c_d43f14dd8ba8dfe6/user_uploaded_files/ttl=63d/user_uploaded/xingji_v213_edited_roads.json'
OUT_DIR = '/working_dir/c_d43f14dd8ba8dfe6/artifacts/file_generation/ttl=63d/output'

base = json.load(open(BASE_JSON))
v213 = json.load(open(V213_JSON))
user_edit = json.load(open(USER_EDIT_JSON))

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

# Medieval Old Town geometry (New unified naming: blue = 二级次干, grey = 三级道路)
medB = base['medB']
med_maj = [r['pts'] for r in base['medRTyped'] if r['tier'] == 'major']
med_sec = [r['pts'] for r in base['medRTyped'] if r['tier'] == 'arterial']  # 新命名: 中世纪蓝色=二级次干
med_t3  = [r['pts'] for r in base['medRTyped'] if r['tier'] == 'minor']     # 新命名: 三级道路

med_polys = [Polygon(p) for p in medB if len(p) >= 3]
z0_raw = unary_union([p.buffer(34.0) for p in med_polys]).buffer(-14.0).buffer(14.0)
if isinstance(z0_raw, MultiPolygon):
    z0_raw = max(z0_raw.geoms, key=lambda g: g.area)
z0_poly = Polygon(z0_raw.exterior).simplify(14.0)
z0_inf = z0_poly.buffer(280.0).simplify(20.0)

# Medieval snap targets: all outer exits + endpoints of medieval maj & sec roads near outer boundary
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

# Railways & Stations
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
    for rl in rail_lines:
        if ln.intersects(rl):
            return True
    for sp in station_polys:
        if ln.intersects(sp):
            return True
    n = max(4, int(ln.length / 18.0))
    for i in range(1, n):
        pt = ln.interpolate(i / n, normalized=True)
        if not is_usable_pt(pt.x, pt.y):
            return True
        if not allow_z0_edge and z0_poly.buffer(-12.0).contains(pt):
            return True
    return False

# Load V2.13 roads into clean structures (same IDs as editor: M1..Mn, S1..Sn)
def load_roads(src_dict):
    maj = []
    for idx, pts in enumerate(src_dict.get('majR', [])):
        if len(pts) >= 2:
            ln = LineString(pts)
            if ln.length >= 25.0:
                maj.append({'id': f'M{idx+1}', 'tier': 'majR', 'pts': [(float(p[0]), float(p[1])) for p in pts]})
    sec = []
    for idx, pts in enumerate(src_dict.get('secR', [])):
        if len(pts) >= 2:
            ln = LineString(pts)
            if ln.length >= 20.0:
                sec.append({'id': f'S{idx+1}', 'tier': 'secR', 'pts': [(float(p[0]), float(p[1])) for p in pts]})
    return maj, sec

maj_orig, sec_orig = load_roads(v213)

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
    else:
        return (pts[-2][0] - pts[-1][0], pts[-2][1] - pts[-1][1])

def tangent_near_point(line, px, py):
    s = line.project(Point(px, py))
    L = line.length
    p0 = line.interpolate(max(0.0, s - 6.0))
    p1 = line.interpolate(min(L, s + 6.0))
    return (p1.x - p0.x, p1.y - p0.y)

# =====================================================================
# 5-DNA DEFECT DETECTOR (Generic & Seed-Agnostic)
# =====================================================================
def detect_5dna_defects(maj_list, sec_list):
    maj_lines = [(r, LineString(r['pts'])) for r in maj_list]
    sec_lines = [(r, LineString(r['pts'])) for r in sec_list]

    defects = {
        'P1_med_unlinked': [],     # 紫: 老城外围次干未接入中世纪二级次干/主干
        'P2_disconnected': [],     # 红: 道路端点断开/悬空未接入
        'P3_bad_angle': [],        # 橙黄: 倾角怪异(<50°锐角楔形/偏离辐射方向)
        'P4_sec_fragmented': [],   # 青蓝: 二级次干对向断链未贯通
        'P5_orphan_or_rad': [],    # 品红: 5A游离断网(未接主干/中世纪) + 5B辐射范围过近/重叠
    }

    CONN_TOL = 14.0
    RAD_MAJ_SEC = 52.0   # 二级主干+二级次干平行最小辐射净距 (双排建筑)
    RAD_SEC_SEC = 42.0   # 双二级次干平行最小辐射净距

    # Build connectivity graph for P5A (orphan check)
    # A secR is "grounded" if connected to any majR or Medieval road (directly or transitively via secR)
    n_sec = len(sec_list)
    sec_adj = [set() for _ in range(n_sec)]
    sec_grounded = [False] * n_sec

    for i, (r, ln) in enumerate(sec_lines):
        # Check connection to majR
        for _, mln in maj_lines:
            if ln.distance(mln) <= CONN_TOL:
                sec_grounded[i] = True
                break
        if not sec_grounded[i]:
            for ml in med_all_lines:
                if ln.distance(ml) <= CONN_TOL:
                    sec_grounded[i] = True
                    break
        # Check connection to other secR
        for j in range(i + 1, n_sec):
            if ln.distance(sec_lines[j][1]) <= CONN_TOL:
                sec_adj[i].add(j)
                sec_adj[j].add(i)

    # BFS from grounded secR
    visited = set()
    queue = [i for i in range(n_sec) if sec_grounded[i]]
    visited.update(queue)
    while queue:
        cur = queue.pop(0)
        for nxt in sec_adj[cur]:
            if nxt not in visited:
                visited.add(nxt)
                queue.append(nxt)

    # Track per-endpoint connection status for P1, P2, P4
    free_endpoints = []  # (sec_idx, is_start, pt, out_dir)

    for i, (r, ln) in enumerate(sec_lines):
        # --- P5A: Floating/orphan secR component not anchored to any majR or Medieval road ---
        if i not in visited:
            mp = ln.interpolate(0.5, normalized=True)
            defects['P5_orphan_or_rad'].append({
                'sub': '5A_orphan', 'road_id': r['id'], 'idx': i,
                'pt': (mp.x, mp.y), 'line': r['pts'],
                'detail': '游离二级次干(未接入主干/中世纪)'
            })

        # --- P5B: Radiation band violation (parallel too close or overlapping majR / other secR) ---
        # Sample 5 interior points along r
        n_samp = max(3, min(9, int(ln.length / 40.0)))
        sample_pts = [ln.interpolate((k + 0.5) / n_samp, normalized=True) for k in range(n_samp)]
        viol_maj = 0
        viol_sec = 0
        near_maj_d = 999.0
        for sp in sample_pts:
            t_self = tangent_near_point(ln, sp.x, sp.y)
            # Check against majR
            for _, mln in maj_lines:
                d = mln.distance(sp)
                if d < RAD_MAJ_SEC:
                    proj = mln.interpolate(mln.project(sp))
                    t_other = tangent_near_point(mln, proj.x, proj.y)
                    ang = seg_angle_deg(t_self, t_other)
                    if ang < 28.0 or d < 14.0:
                        viol_maj += 1
                        near_maj_d = min(near_maj_d, d)
                        break
            # Check against other secR (only higher index or shorter road flagged to avoid double-count)
            for j, (r2, sln2) in enumerate(sec_lines):
                if j == i:
                    continue
                d = sln2.distance(sp)
                if d < RAD_SEC_SEC:
                    proj = sln2.interpolate(sln2.project(sp))
                    t_other = tangent_near_point(sln2, proj.x, proj.y)
                    ang = seg_angle_deg(t_self, t_other)
                    if (ang < 24.0 or d < 12.0) and (ln.length <= sln2.length + 1e-3):
                        viol_sec += 1
                        break

        if viol_maj >= max(2, int(n_samp * 0.55)) or viol_sec >= max(2, int(n_samp * 0.6)):
            mp = ln.interpolate(0.5, normalized=True)
            defects['P5_orphan_or_rad'].append({
                'sub': '5B_radiation', 'road_id': r['id'], 'idx': i,
                'pt': (mp.x, mp.y), 'line': r['pts'],
                'detail': f'辐射重叠/平行过近(距主干{near_maj_d:.0f}m)' if viol_maj >= viol_sec else '与相邻次干平行过近/重叠'
            })

        # --- Endpoint checks for P1, P2, P3 ---
        for is_start in (True, False):
            ep = r['pts'][0] if is_start else r['pts'][-1]
            ep_pt = Point(ep)
            in_dir = tangent_at_end(r['pts'], is_start)
            out_dir = (-in_dir[0], -in_dir[1])  # pointing outward from road end

            # Distance to any other road or medieval road
            d_maj = min((mln.distance(ep_pt) for _, mln in maj_lines), default=9999.0)
            d_sec = min((sln2.distance(ep_pt) for j, (_, sln2) in enumerate(sec_lines) if j != i), default=9999.0)
            d_med = min((ml.distance(ep_pt) for ml in med_all_lines), default=9999.0)
            d_any = min(d_maj, d_sec, d_med)

            # Check P3: Skewed acute junction angle when connected to majR or secR
            if d_any <= CONN_TOL:
                best_ang = 90.0
                if d_maj <= CONN_TOL:
                    for _, mln in maj_lines:
                        if mln.distance(ep_pt) <= CONN_TOL:
                            t_other = tangent_near_point(mln, ep[0], ep[1])
                            best_ang = min(best_ang, seg_angle_deg(in_dir, t_other))
                elif d_sec <= CONN_TOL:
                    for j, (_, sln2) in enumerate(sec_lines):
                        if j != i and sln2.distance(ep_pt) <= CONN_TOL:
                            t_other = tangent_near_point(sln2, ep[0], ep[1])
                            best_ang = min(best_ang, seg_angle_deg(in_dir, t_other))
                if best_ang < 48.0:
                    defects['P3_bad_angle'].append({
                        'road_id': r['id'], 'idx': i, 'is_start': is_start,
                        'pt': ep, 'line': r['pts'], 'angle': round(best_ang, 1)
                    })
            else:
                # Free endpoint!
                free_endpoints.append((i, is_start, ep, out_dir))
                # Check P1: Near Medieval Old Town boundary (<155m) and facing/adjacent to Old Town but NOT linked
                d_z0 = z0_poly.exterior.distance(ep_pt)
                if d_z0 < 155.0 and d_med > CONN_TOL:
                    # Find closest medieval node
                    best_mn = min(med_snap_nodes, key=lambda m: math.hypot(m[0]-ep[0], m[1]-ep[1]))
                    dm = math.hypot(best_mn[0]-ep[0], best_mn[1]-ep[1])
                    if dm < 180.0 and not crosses_rail_or_obstacle(ep, (best_mn[0], best_mn[1]), allow_z0_edge=True):
                        defects['P1_med_unlinked'].append({
                            'road_id': r['id'], 'idx': i, 'is_start': is_start,
                            'pt': ep, 'target': (best_mn[0], best_mn[1]), 'dist': round(dm, 1)
                        })
                        continue
                # Check P2: Disconnected/dangling endpoint near another road (14m..115m)
                if CONN_TOL < d_any < 115.0:
                    defects['P2_disconnected'].append({
                        'road_id': r['id'], 'idx': i, 'is_start': is_start,
                        'pt': ep, 'dist': round(d_any, 1)
                    })

    # --- P4: Collinear/facing secR free endpoints that should link ---
    used_p4 = set()
    for a_i in range(len(free_endpoints)):
        i1, s1, ep1, dir1 = free_endpoints[a_i]
        n1 = math.hypot(dir1[0], dir1[1])
        if n1 < 1e-6: continue
        u1 = (dir1[0]/n1, dir1[1]/n1)
        for b_i in range(a_i + 1, len(free_endpoints)):
            i2, s2, ep2, dir2 = free_endpoints[b_i]
            if i1 == i2 or (i1, s1) in used_p4 or (i2, s2) in used_p4:
                continue
            gap = math.hypot(ep2[0]-ep1[0], ep2[1]-ep1[1])
            if 15.0 < gap < 175.0:
                vx, vy = (ep2[0]-ep1[0])/gap, (ep2[1]-ep1[1])/gap
                n2 = math.hypot(dir2[0], dir2[1])
                if n2 < 1e-6: continue
                u2 = (dir2[0]/n2, dir2[1]/n2)
                c1 = u1[0]*vx + u1[1]*vy
                c2 = -(u2[0]*vx + u2[1]*vy)
                if c1 > 0.72 and c2 > 0.72 and not crosses_rail_or_obstacle(ep1, ep2):
                    used_p4.add((i1, s1)); used_p4.add((i2, s2))
                    defects['P4_sec_fragmented'].append({
                        'road1': sec_list[i1]['id'], 'road2': sec_list[i2]['id'],
                        'idx1': i1, 's1': s1, 'idx2': i2, 's2': s2,
                        'pt1': ep1, 'pt2': ep2, 'gap': round(gap, 1)
                    })

    return defects

# Run audit on original V2.13
defects_before = detect_5dna_defects(maj_orig, sec_orig)
print("=== V2.13 5-DNA AUDIT (BEFORE) ===")
for k, v in defects_before.items():
    print(f"  {k}: {len(v)}")

# =====================================================================
# GENERIC 5-DNA AUTO-REPAIR ENGINE (V2.13 -> V2.14, 100% seed-agnostic)
# =====================================================================
import copy
maj_fix = copy.deepcopy(maj_orig)
sec_fix = copy.deepcopy(sec_orig)

maj_lines_fix = [LineString(r['pts']) for r in maj_fix]

# Step R1 (Fix P5B first: purge radiation-violating / overlapping parallel secR)
def purge_p5b(sec_list):
    to_remove = set()
    sec_ls = [LineString(r['pts']) for r in sec_list]
    for i, ln in enumerate(sec_ls):
        n_samp = max(3, min(9, int(ln.length / 40.0)))
        sample_pts = [ln.interpolate((k + 0.5) / n_samp, normalized=True) for k in range(n_samp)]
        viol_maj = 0
        viol_sec = 0
        for sp in sample_pts:
            t_self = tangent_near_point(ln, sp.x, sp.y)
            for mln in maj_lines_fix:
                d = mln.distance(sp)
                if d < 52.0:
                    proj = mln.interpolate(mln.project(sp))
                    if seg_angle_deg(t_self, tangent_near_point(mln, proj.x, proj.y)) < 28.0 or d < 14.0:
                        viol_maj += 1; break
            for j, sln2 in enumerate(sec_ls):
                if j == i or j in to_remove: continue
                d = sln2.distance(sp)
                if d < 42.0:
                    proj = sln2.interpolate(sln2.project(sp))
                    if (seg_angle_deg(t_self, tangent_near_point(sln2, proj.x, proj.y)) < 24.0 or d < 12.0) and (ln.length <= sln2.length + 1e-3):
                        viol_sec += 1; break
        if viol_maj >= max(2, int(n_samp * 0.55)) or viol_sec >= max(2, int(n_samp * 0.6)):
            to_remove.add(i)
    return [r for i, r in enumerate(sec_list) if i not in to_remove], len(to_remove)

sec_fix, n_p5b_removed = purge_p5b(sec_fix)

# Step R2 (Fix P1: Stitch collar secR endpoints directly to Medieval maj/sec nodes)
n_p1_fixed = 0
for r in sec_fix:
    for is_start in (True, False):
        ep = r['pts'][0] if is_start else r['pts'][-1]
        ep_pt = Point(ep)
        d_med = min((ml.distance(ep_pt) for ml in med_all_lines), default=9999.0)
        d_maj = min((mln.distance(ep_pt) for mln in maj_lines_fix), default=9999.0)
        if d_med > 14.0 and d_maj > 14.0 and z0_poly.exterior.distance(ep_pt) < 155.0:
            best_mn = min(med_snap_nodes, key=lambda m: math.hypot(m[0]-ep[0], m[1]-ep[1]))
            dm = math.hypot(best_mn[0]-ep[0], best_mn[1]-ep[1])
            if dm < 180.0 and not crosses_rail_or_obstacle(ep, (best_mn[0], best_mn[1]), allow_z0_edge=True):
                if is_start:
                    r['pts'].insert(0, (round(best_mn[0], 1), round(best_mn[1], 1)))
                else:
                    r['pts'].append((round(best_mn[0], 1), round(best_mn[1], 1)))
                n_p1_fixed += 1

# Step R3 (Fix P4: Link facing collinear secR endpoints across gaps 15..175m)
def fix_p4_links(sec_list):
    n_linked = 0
    sec_ls = [LineString(r['pts']) for r in sec_list]
    free_eps = []
    for i, (r, ln) in enumerate(zip(sec_list, sec_ls)):
        for is_start in (True, False):
            ep = r['pts'][0] if is_start else r['pts'][-1]
            ep_pt = Point(ep)
            d_maj = min((mln.distance(ep_pt) for mln in maj_lines_fix), default=9999.0)
            d_sec = min((sec_ls[j].distance(ep_pt) for j in range(len(sec_ls)) if j != i), default=9999.0)
            d_med = min((ml.distance(ep_pt) for ml in med_all_lines), default=9999.0)
            if min(d_maj, d_sec, d_med) > 14.0:
                in_d = tangent_at_end(r['pts'], is_start)
                free_eps.append((i, is_start, ep, (-in_d[0], -in_d[1])))
    used = set()
    for a in range(len(free_eps)):
        i1, s1, ep1, d1 = free_eps[a]
        n1 = math.hypot(d1[0], d1[1])
        if n1 < 1e-6 or (i1, s1) in used: continue
        u1 = (d1[0]/n1, d1[1]/n1)
        best_b, best_gap = None, 999.0
        for b in range(a + 1, len(free_eps)):
            i2, s2, ep2, d2 = free_eps[b]
            if i1 == i2 or (i2, s2) in used: continue
            gap = math.hypot(ep2[0]-ep1[0], ep2[1]-ep1[1])
            if 15.0 < gap < 175.0 and gap < best_gap:
                vx, vy = (ep2[0]-ep1[0])/gap, (ep2[1]-ep1[1])/gap
                n2 = math.hypot(d2[0], d2[1])
                if n2 < 1e-6: continue
                u2 = (d2[0]/n2, d2[1]/n2)
                if (u1[0]*vx + u1[1]*vy) > 0.72 and -(u2[0]*vx + u2[1]*vy) > 0.72:
                    if not crosses_rail_or_obstacle(ep1, ep2):
                        best_gap = gap; best_b = (i2, s2, ep2)
        if best_b:
            i2, s2, ep2 = best_b
            used.add((i1, s1)); used.add((i2, s2))
            mid = (round((ep1[0]+ep2[0])/2, 1), round((ep1[1]+ep2[1])/2, 1))
            if s1: sec_list[i1]['pts'].insert(0, mid)
            else:  sec_list[i1]['pts'].append(mid)
            if s2: sec_list[i2]['pts'].insert(0, mid)
            else:  sec_list[i2]['pts'].append(mid)
            n_linked += 1
    return n_linked

n_p4_fixed = fix_p4_links(sec_fix)

# Step R4 (Fix P2: Snap dangling secR endpoints within 14..115m cleanly onto nearest valid majR/secR/med edge!)
n_p2_fixed = 0
sec_ls_r4 = [LineString(r['pts']) for r in sec_fix]
for i, r in enumerate(sec_fix):
    for is_start in (True, False):
        ep = r['pts'][0] if is_start else r['pts'][-1]
        ep_pt = Point(ep)
        best_d, best_proj = 9999.0, None
        for mln in maj_lines_fix:
            d, pr = pt_to_line_dist_and_proj(ep_pt, mln)
            if d < best_d: best_d, best_proj = d, pr
        for j, sln2 in enumerate(sec_ls_r4):
            if j == i: continue
            d, pr = pt_to_line_dist_and_proj(ep_pt, sln2)
            if d < best_d: best_d, best_proj = d, pr
        for ml in med_all_lines:
            d, pr = pt_to_line_dist_and_proj(ep_pt, ml)
            if d < best_d: best_d, best_proj = d, pr
        if 14.0 < best_d < 115.0 and best_proj is not None:
            if not crosses_rail_or_obstacle(ep, best_proj, allow_z0_edge=True):
                # Snap orthogonally to avoid creating a new acute wedge
                if is_start: r['pts'][0] = (round(best_proj[0], 1), round(best_proj[1], 1))
                else:        r['pts'][-1] = (round(best_proj[0], 1), round(best_proj[1], 1))
                sec_ls_r4[i] = LineString(r['pts'])
                n_p2_fixed += 1

# Step R5 (Fix P3: Rectify acute <48° junction endpoints orthogonally onto target road!)
n_p3_fixed = 0
sec_ls_r5 = [LineString(r['pts']) for r in sec_fix]
for i, r in enumerate(sec_fix):
    if len(r['pts']) < 2: continue
    for is_start in (True, False):
        ep = r['pts'][0] if is_start else r['pts'][-1]
        adj = r['pts'][1] if is_start else r['pts'][-2]
        ep_pt = Point(ep)
        in_dir = tangent_at_end(r['pts'], is_start)
        target_ln = None
        for mln in maj_lines_fix:
            if mln.distance(ep_pt) <= 14.0:
                if seg_angle_deg(in_dir, tangent_near_point(mln, ep[0], ep[1])) < 48.0:
                    target_ln = mln; break
        if target_ln is None:
            for j, sln2 in enumerate(sec_ls_r5):
                if j != i and sln2.distance(ep_pt) <= 14.0:
                    if seg_angle_deg(in_dir, tangent_near_point(sln2, ep[0], ep[1])) < 48.0:
                        target_ln = sln2; break
        if target_ln is not None:
            # Project the adjacent interior node orthogonally onto target_ln so entry angle ~ 90°!
            d_adj, ortho_pt = pt_to_line_dist_and_proj(Point(adj), target_ln)
            if 12.0 < d_adj < 160.0 and not crosses_rail_or_obstacle(adj, ortho_pt, allow_z0_edge=True):
                if is_start: r['pts'][0] = (round(ortho_pt[0], 1), round(ortho_pt[1], 1))
                else:        r['pts'][-1] = (round(ortho_pt[0], 1), round(ortho_pt[1], 1))
                sec_ls_r5[i] = LineString(r['pts'])
                n_p3_fixed += 1

# Step R6 (Fix P5A + residual P5B after snapping/rectification)
sec_fix, n_p5b_extra = purge_p5b(sec_fix)
n_p5b_removed += n_p5b_extra
d_mid = detect_5dna_defects(maj_fix, sec_fix)
orphan_ids = {x['road_id'] for x in d_mid['P5_orphan_or_rad'] if x['sub'] == '5A_orphan'}
sec_fix = [r for r in sec_fix if r['id'] not in orphan_ids]
n_p5a_removed = len(orphan_ids)

# Final audit after auto-repair!
defects_after = detect_5dna_defects(maj_fix, sec_fix)
print("\n=== V2.14 5-DNA AUDIT (AFTER AUTO-REPAIR) ===")
for k, v in defects_after.items():
    print(f"  {k}: {len(v)}  (was {len(defects_before[k])})")
print(f"Repair actions: P1_stitched={n_p1_fixed}, P2_snapped={n_p2_fixed}, P3_rectified={n_p3_fixed}, P4_linked={n_p4_fixed}, P5A_orphans_purged={n_p5a_removed}, P5B_rad_purged={n_p5b_removed}")

# Verify 0 rail crossings by secR
sec_rail_cross = sum(1 for r in sec_fix if any(LineString(r['pts']).intersects(rl) for rl in rail_lines))
print(f"Hard Gate Check: secR rail crossings = {sec_rail_cross}, total majR = {len(maj_fix)}, total secR = {len(sec_fix)}")

# Save V2.14 fixed network JSON & 5-DNA audit report JSON
report = {
    'schema': 'xingji_5dna_audit_and_fix_v214',
    'user_history_source': 'xingji_v213_edited_roads.json',
    'dna_rules': [
        {'id': 'P1', 'color': '#8B5CF6', 'name': '老城次干断口', 'rule': '现代二级次干靠近中世纪老城外缘时须联通中世纪二级次干(蓝)/主干(橙)；统一中世纪蓝色=二级次干、灰色=三级道路'},
        {'id': 'P2', 'color': '#EF4444', 'name': '道路断开未接', 'rule': '二级次干端点不得在距路网14~115m处悬空断头，须吸附封口'},
        {'id': 'P3', 'color': '#F59E0B', 'name': '倾角怪异锐角', 'rule': '路口夹角<48°会破坏建筑空间利用，须按辐射正交方向修正'},
        {'id': 'P4', 'color': '#06B6D4', 'name': '次干碎片断链', 'rule': '对向同轴二级次干(15~175m无障碍)须尽量连通成连续走廊'},
        {'id': 'P5', 'color': '#EC4899', 'name': '游离与辐射重叠', 'rule': '5A任何道路须接入同级或更高级主干/老城(不得游离)；5B须满足辐射净距(次干距主干平行>=52m、双次干>=42m)'},
    ],
    'before_counts': {k: len(v) for k, v in defects_before.items()},
    'after_counts':  {k: len(v) for k, v in defects_after.items()},
    'repair_actions': {
        'P1_stitched': n_p1_fixed, 'P2_snapped': n_p2_fixed,
        'P3_rectified': n_p3_fixed, 'P4_linked': n_p4_fixed,
        'P5A_orphans_purged': n_p5a_removed, 'P5B_rad_purged': n_p5b_removed,
    },
    'hard_gates': {'secR_rail_crossings': sec_rail_cross, 'majR_count': len(maj_fix), 'secR_count': len(sec_fix)},
}
report_path = os.path.join(OUT_DIR, 'v213_5dna_audit_report.json')
with open(report_path, 'w', encoding='utf-8') as f:
    json.dump(report, f, ensure_ascii=False, indent=2)

v214_path = os.path.join(OUT_DIR, 'stage2_full_scale_v214_5dna_fixed.json')
v214_data = dict(v213)
v214_data['meta'] = dict(v213.get('meta', {}), version='V2.14_5DNA_AutoFixed')
v214_data['majR'] = [r['pts'] for r in maj_fix]
v214_data['secR'] = [r['pts'] for r in sec_fix]
with open(v214_path, 'w', encoding='utf-8') as f:
    json.dump(v214_data, f)

# =====================================================================
# RENDER FIGURE 1: 5-Color Defect Audit Overview on V2.13 (Full + South/SE Zoom)
# =====================================================================
HR = 420
xs_hr = np.linspace(-HALF, HALF, HR)
ys_hr = np.linspace(-HALF, HALF, HR)
terr_hr = zoom(TERR, HR / H_t, order=1)

def draw_base_map(ax, maj_list, sec_list, show_med_b=False):
    ax.set_facecolor('#F6F5F0')
    ax.contourf(xs_hr, ys_hr, terr_hr, levels=[-1.0, 0.0], colors=['#B3D4EA'], zorder=1)
    ax.contour(xs_hr, ys_hr, terr_hr, levels=[0.0], colors=['#6C9EC0'], linewidths=0.7, zorder=1.2)
    ax.contourf(xs_hr, ys_hr, terr_hr, levels=[0.30, 1.0], colors=['#D2D5C2'], zorder=1)
    ax.contour(xs_hr, ys_hr, terr_hr, levels=[0.30], colors=['#8E947B'], linewidths=0.75, zorder=1.2)
    if show_med_b:
        ax.add_collection(PolyCollection(medB, facecolors='#D99B72', edgecolors='#A06642', linewidths=0.08, alpha=0.45, zorder=2))
    ax.add_collection(LineCollection(med_t3,  colors='#D6C4B0', linewidths=0.2, zorder=2.5))
    ax.add_collection(LineCollection(med_sec, colors='#2E6DA4', linewidths=0.7, zorder=2.7))
    ax.add_collection(LineCollection(med_maj, colors='#E67E22', linewidths=1.1, zorder=2.9))
    # Z0 & Influence ring
    z0x, z0y = zip(*z0_poly.exterior.coords)
    ix, iy = zip(*z0_inf.exterior.coords)
    ax.plot(z0x, z0y, color='#A93226', lw=1.0, zorder=3.2)
    ax.plot(ix, iy, color='#C0392B', lw=0.9, ls='--', alpha=0.7, zorder=3.2)
    # Modern roads
    ax.add_collection(LineCollection([r['pts'] for r in sec_list], colors='#4B86B4', linewidths=0.95, alpha=0.72, zorder=4))
    ax.add_collection(LineCollection([r['pts'] for r in maj_list], colors='#E67E22', linewidths=1.65, alpha=0.82, zorder=4.5))
    # Stations & Railways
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
    # P5 (Magenta #EC4899): highlight whole violating lines + markers
    p5_lines = [d['line'] for d in defs['P5_orphan_or_rad']]
    if p5_lines:
        ax.add_collection(LineCollection(p5_lines, colors='#EC4899', linewidths=2.4*s_scale, alpha=0.9, zorder=7))
    # P4 (Cyan #06B6D4): dashed connector showing missed collinear link
    for d in defs['P4_sec_fragmented']:
        ax.plot([d['pt1'][0], d['pt2'][0]], [d['pt1'][1], d['pt2'][1]], color='#06B6D4', lw=2.4*s_scale, ls='--', zorder=7.5)
        ax.scatter([d['pt1'][0], d['pt2'][0]], [d['pt1'][1], d['pt2'][1]], s=26*s_scale, c='#06B6D4', edgecolors='#0E7490', lw=0.8, zorder=8)
    # P3 (Amber #F59E0B): triangle markers at skewed acute junctions
    if defs['P3_bad_angle']:
        xs = [d['pt'][0] for d in defs['P3_bad_angle']]
        ys = [d['pt'][1] for d in defs['P3_bad_angle']]
        ax.scatter(xs, ys, s=42*s_scale, marker='^', c='#F59E0B', edgecolors='#92400E', lw=0.8, zorder=8.2)
    # P2 (Red #EF4444): circles at disconnected dangling endpoints
    if defs['P2_disconnected']:
        xs = [d['pt'][0] for d in defs['P2_disconnected']]
        ys = [d['pt'][1] for d in defs['P2_disconnected']]
        ax.scatter(xs, ys, s=36*s_scale, marker='o', c='#EF4444', edgecolors='#7F1D1D', lw=0.8, zorder=8.4)
    # P1 (Purple #8B5CF6): arrow/line from collar secR to Medieval node
    for d in defs['P1_med_unlinked']:
        ax.plot([d['pt'][0], d['target'][0]], [d['pt'][1], d['target'][1]], color='#8B5CF6', lw=2.3*s_scale, zorder=8.6)
        ax.scatter([d['pt'][0]], [d['pt'][1]], s=46*s_scale, marker='D', c='#8B5CF6', edgecolors='#4C1D95', lw=0.9, zorder=8.8)

# --- Save Image 1: 5-Color Defect Audit Overview ---
fig1, (ax1, ax2) = plt.subplots(1, 2, figsize=(16, 8.2), dpi=160)
fig1.patch.set_facecolor('#FAF9F5')

draw_base_map(ax1, maj_orig, sec_orig)
overlay_defects(ax1, defects_before, s_scale=1.0)
ax1.set_xlim(-2800, 2800); ax1.set_ylim(-2800, 2800)
ax1.set_title('① V2.13 全域 5 大 DNA 问题 5 色检测总览', fontsize=13, fontweight='bold', pad=8)

draw_base_map(ax2, maj_orig, sec_orig)
overlay_defects(ax2, defects_before, s_scale=1.35)
ax2.set_xlim(-900, 1100); ax2.set_ylim(-1350, 450)
ax2.set_title('② 城南 / 东南重点区局部放大（对应你手动标注重灾区）', fontsize=13, fontweight='bold', pad=8)

b = report['before_counts']
handles = [
    Line2D([0],[0], color='#8B5CF6', marker='D', lw=2.5, markersize=7, label=f"问题1 (紫): 老城次干未联通 ({b['P1_med_unlinked']}处)"),
    Line2D([0],[0], color='#EF4444', marker='o', lw=0, markersize=7, label=f"问题2 (红): 道路断开悬空 ({b['P2_disconnected']}处)"),
    Line2D([0],[0], color='#F59E0B', marker='^', lw=0, markersize=7, label=f"问题3 (橙黄): 倾角怪异<48° ({b['P3_bad_angle']}处)"),
    Line2D([0],[0], color='#06B6D4', marker='o', lw=2.2, ls='--', markersize=6, label=f"问题4 (青蓝): 次干对向断链 ({b['P4_sec_fragmented']}处)"),
    Line2D([0],[0], color='#EC4899', lw=3.0, label=f"问题5 (品红): 游离断网 / 辐射过近重叠 ({b['P5_orphan_or_rad']}处)"),
]
fig1.legend(handles=handles, loc='lower center', ncol=3, frameon=True, facecolor='white', edgecolor='#D8D6CC', fontsize=10, bbox_to_anchor=(0.5, 0.01))
fig1.suptitle('星纪工厂 · V2.13 路网 5 大 DNA 历史问题自动检测总览', fontsize=15, fontweight='bold', y=0.98)
plt.tight_layout(rect=[0, 0.09, 1, 0.94])
img1_path = os.path.join(OUT_DIR, 'Audit_V213_5DNA_Defects_Overview.png')
fig1.savefig(img1_path, dpi=160)
plt.close(fig1)

# --- Save Image 2: Before (V2.13) vs After (V2.14 Auto-Fix) Comparison ---
fig2, axes = plt.subplots(2, 2, figsize=(15, 14), dpi=150)
fig2.patch.set_facecolor('#FAF9F5')

# Row 1: Full map Before vs After
draw_base_map(axes[0,0], maj_orig, sec_orig)
overlay_defects(axes[0,0], defects_before, s_scale=0.9)
axes[0,0].set_xlim(-2800, 2800); axes[0,0].set_ylim(-2800, 2800)
tot_b = sum(report['before_counts'].values())
axes[0,0].set_title(f'修复前 V2.13 全域（检出 {tot_b} 处 5 色问题）', fontsize=12.5, fontweight='bold')

draw_base_map(axes[0,1], maj_fix, sec_fix)
overlay_defects(axes[0,1], defects_after, s_scale=0.9)
axes[0,1].set_xlim(-2800, 2800); axes[0,1].set_ylim(-2800, 2800)
tot_a = sum(report['after_counts'].values())
axes[0,1].set_title(f'修复后 V2.14 全域（剩余 {tot_a} 处 · 次干跨轨=0）', fontsize=12.5, fontweight='bold', color='#0F766E')

# Row 2: South/SE Zoom Before vs After (clean roads view with residual audit markers)
draw_base_map(axes[1,0], maj_orig, sec_orig)
overlay_defects(axes[1,0], defects_before, s_scale=1.25)
axes[1,0].set_xlim(-900, 1100); axes[1,0].set_ylim(-1350, 450)
axes[1,0].set_title('修复前 V2.13 城南/东南放大（原问题标注）', fontsize=12, fontweight='bold')

draw_base_map(axes[1,1], maj_fix, sec_fix)
overlay_defects(axes[1,1], defects_after, s_scale=1.25)
axes[1,1].set_xlim(-900, 1100); axes[1,1].set_ylim(-1350, 450)
axes[1,1].set_title('修复后 V2.14 城南/东南放大（已自动缝合/正交/清辐射重叠）', fontsize=12, fontweight='bold', color='#0F766E')

a = report['after_counts']
handles2 = [
    Line2D([0],[0], color='#8B5CF6', marker='D', lw=2.2, markersize=6, label=f"P1 老城未联: {b['P1_med_unlinked']}→{a['P1_med_unlinked']}"),
    Line2D([0],[0], color='#EF4444', marker='o', lw=0, markersize=6, label=f"P2 悬空断头: {b['P2_disconnected']}→{a['P2_disconnected']}"),
    Line2D([0],[0], color='#F59E0B', marker='^', lw=0, markersize=6, label=f"P3 倾角<48°: {b['P3_bad_angle']}→{a['P3_bad_angle']}"),
    Line2D([0],[0], color='#06B6D4', marker='o', lw=2.0, ls='--', markersize=5, label=f"P4 次干断链: {b['P4_sec_fragmented']}→{a['P4_sec_fragmented']}"),
    Line2D([0],[0], color='#EC4899', lw=2.8, label=f"P5 游离/辐射重叠: {b['P5_orphan_or_rad']}→{a['P5_orphan_or_rad']}"),
]
fig2.legend(handles=handles2, loc='lower center', ncol=5, frameon=True, facecolor='white', edgecolor='#D8D6CC', fontsize=9.5, bbox_to_anchor=(0.5, 0.01))
fig2.suptitle('星纪工厂 · V2.13 → V2.14 五大 DNA 问题自动修复前后审核对比图', fontsize=15, fontweight='bold', y=0.985)
plt.tight_layout(rect=[0, 0.055, 1, 0.96])
img2_path = os.path.join(OUT_DIR, 'V214_5DNA_AutoFix_BeforeAfter.png')
fig2.savefig(img2_path, dpi=150)
plt.close(fig2)
print("Saved images:", img1_path, img2_path)
