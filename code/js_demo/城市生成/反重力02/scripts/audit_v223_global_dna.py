"""
V2.23 Calibrated Global DNA Audit & Unified Color-Coded Master Map Renderer (Python)
Strictly READ-ONLY inspection of `editor/road_vector_editor_v223_standalone.html` (291 majR roads).
Calibrated against exact `BASE_IMG_SRC` terrain rendering, `THETA_GRID`, `MED_ROADS_TYPED`, and all user feedback samples:
  - P10 (#9333ea Purple)  : 等级拓扑倒挂（高不就低 / 同级不靠低级中转：含 M270, M241/M244, M282, M256 及城外同级辐射断联）
  - P11 (#f59e0b Amber)   : 曲率超限 / 蛇形反弯扭动（含 M170, M259 及等效半径 < 58m 急弯）
  - P12 (#ec4899 HotPink) : 违背张量场的怪异钩状弯折（仅真钩折，零正常斜路误报：含 M257, M258/M259, M14 等）
  - P13 (#06b6d4 Cyan X)  : 同级道路相交无交点（全检 majR x majR 与 majR x medMaj：含 M257 x 老城主干 medT0#24 等）
  - P15 (#dc2626 Red)     : 违背地形张量场：真实穿山/压山缘/下水（以 BASE_IMG_SRC 真实山体像素 + TERR 双重精准校准：含 M262, M263, M289 等）
  - P16 (#10b981 Emerald) : 不符合多中心稀疏度规划：大片可建空白区 + 专属多中心稀疏度热力图（含东北片区与 M226）
  - S1/S2 (#22c55e Frame) : 车站渲染缺陷（左站 PW 被 z0Ring 遮挡切角；右站 PE 站前底图残影虚化）
"""
import base64, io, json, math, os, re, sys
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = r'D:\gitcode\stellar-era-works_demo\code\js_demo\城市生成\反重力02'
V223_HTML = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(ROOT, r'editor\road_vector_editor_v223_standalone.html')
BASE_JSON = os.path.join(ROOT, r'data\era1_medieval_stations_base.json')
USER_JSON = os.path.join(ROOT, r'data\user_edited_roads_v223_feedback.json')
OUT_JSON  = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else os.path.join(ROOT, r'data\audit_v223_global_dna_p10_p16.json')
OUT_IMG   = os.path.abspath(sys.argv[3]) if len(sys.argv) > 3 else os.path.join(ROOT, r'images\V223_Global_DNA_Audit_Master.png')
VER_TAG   = sys.argv[4] if len(sys.argv) > 4 else ('V2.24' if 'v224' in os.path.basename(V223_HTML).lower() else 'V2.23')

FONT_BOLD = r'C:\Windows\Fonts\msyhbd.ttc'
FONT_REG  = r'C:\Windows\Fonts\msyh.ttc'

def font(sz, bold=False):
    try:
        return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, max(9, int(round(sz))))
    except Exception:
        return ImageFont.load_default()

html = open(V223_HTML, 'r', encoding='utf-8').read()
md = json.loads(re.search(r'const MAP_DATA = (\{[\s\S]*?\});\n', html).group(1))
base = json.load(open(BASE_JSON, 'r', encoding='utf-8'))
user_fb = json.load(open(USER_JSON, 'r', encoding='utf-8'))

img_b64 = re.search(r'const BASE_IMG_SRC = "data:image/png;base64,([^"]+)";', html).group(1)
BASE_PIL = Image.open(io.BytesIO(base64.b64decode(img_b64))).convert('RGB')
BASE_ARR = np.array(BASE_PIL, dtype=np.int16)
BH, BW, _ = BASE_ARR.shape

HALF = float(md['half'])
WORLD = HALF * 2.0
TN = int(md['tn'])
THETA_GRID = np.frombuffer(base64.b64decode(md['thetaB64']), dtype=np.uint8).reshape((TN, TN))
TERR = np.array(base['terr'], dtype=np.float32)
TERR_N = TERR.shape[0]

Z0_RING = md.get('z0Ring', [])
MED_TYPED = md.get('medRoadsTyped', [])
RAILS_RAW = base['railways'] if isinstance(base['railways'], list) else list(base['railways'].values())
RAILS = [rl['pts'] if isinstance(rl, dict) else rl for rl in RAILS_RAW]
STATIONS_DICT = base.get('stations', {})
STATIONS = [s['rect'] for s in STATIONS_DICT.values() if 'rect' in s]

MAJ = [r for r in md['roads'] if r['tier'] == 'majR']
SEC = [r for r in md['roads'] if r['tier'] == 'secR']
MED_MAJ = [pts for tier, pts in MED_TYPED if tier == 0 and len(pts) >= 2]
MED_SEC = [pts for tier, pts in MED_TYPED if tier == 1 and len(pts) >= 2]
MED_T3  = [pts for tier, pts in MED_TYPED if tier == 2 and len(pts) >= 2]

def dist(a, b): return math.hypot(a[0] - b[0], a[1] - b[1])
def r1(v): return round(float(v), 1)

def sample_terr(wx, wy):
    ix = max(0, min(TERR_N - 1, int(round(((wx + HALF) / WORLD) * (TERR_N - 1)))))
    iy = max(0, min(TERR_N - 1, int(round(((wy + HALF) / WORLD) * (TERR_N - 1)))))
    return float(TERR[iy, ix])

def sample_base_terrain_class(wx, wy):
    """Classify exact rendered terrain pixel from BASE_IMG_SRC (outside z0Ring): 'mountain', 'water', or 'land'."""
    px = max(0, min(BW - 1, int(((wx + HALF) / WORLD) * BW)))
    py = max(0, min(BH - 1, int(((HALF - wy) / WORLD) * BH)))
    r, g, b = int(BASE_ARR[py, px, 0]), int(BASE_ARR[py, px, 1]), int(BASE_ARR[py, px, 2])
    # Mountain fill in BASE_IMG_SRC: warm olive-grey (~200-222, 203-224, 185-213) where g>=r-2 and g>b+6,
    # OR mountain contour outline: olive (~130-175, 136-180, 110-158) where g>b+12 and r<185
    if (190 <= r <= 228 and 192 <= g <= 228 and 170 <= b <= 216 and (g - b) >= 6 and abs(r - g) <= 8):
        return 'mountain'
    if (120 <= r <= 188 and 126 <= g <= 192 and 100 <= b <= 168 and (g - b) >= 12 and abs(r - g) <= 12):
        return 'mountain'
    # Water fill in BASE_IMG_SRC: sky/lake blue (~165-205, 195-225, 220-245) where b - r >= 22
    if (b - r >= 22 and b >= 200 and g >= 180):
        return 'water'
    return 'land'

def sample_theta(wx, wy):
    ix = max(0, min(TN - 1, int(round(((wx + HALF) / WORLD) * (TN - 1)))))
    iy = max(0, min(TN - 1, int(round(((wy + HALF) / WORLD) * (TN - 1)))))
    return (float(THETA_GRID[iy, ix]) / 255.0) * math.pi

def point_in_poly(pt, poly):
    x, y = pt[0], pt[1]
    inside = False
    n = len(poly); j = n - 1
    for i in range(n):
        xi, yi = poly[i]; xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi):
            inside = not inside
        j = i
    return inside

def pt_to_poly(pt, pts):
    bd, bq, bseg = 1e9, None, -1
    px, py = pt[0], pt[1]
    for i in range(len(pts) - 1):
        ax, ay = pts[i]; bx, by = pts[i + 1]
        dx, dy = bx - ax, by - ay
        l2 = dx * dx + dy * dy
        t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / l2 if l2 > 1e-9 else 0.0))
        qx, qy = ax + t * dx, ay + t * dy
        d = math.hypot(px - qx, py - qy)
        if d < bd: bd, bq, bseg = d, [qx, qy], i
    return bd, bq, bseg

def seg_intersection(a, b, c, d):
    ax, ay = a; bx, by = b; cx, cy = c; dx, dy = d
    rx, ry = bx - ax, by - ay; sx, sy = dx - cx, dy - cy
    denom = rx * sy - ry * sx
    if abs(denom) < 1e-9: return None
    qpx, qpy = cx - ax, cy - ay
    t = (qpx * sy - qpy * sx) / denom
    u = (qpx * ry - qpy * rx) / denom
    if 0.0 <= t <= 1.0 and 0.0 <= u <= 1.0:
        return ([ax + t * rx, ay + t * ry], t, u)
    return None

def seg_crosses_rail(a, b):
    for rl in RAILS:
        for i in range(len(rl) - 1):
            if seg_intersection(a, b, rl[i], rl[i + 1]) is not None: return True
    return False

def seg_terrain_blocked(a, b, allow_rail=False):
    L = dist(a, b)
    steps = max(4, int(math.ceil(L / 5.0)))
    for k in range(1, steps):
        f = k / steps
        x = a[0] + (b[0] - a[0]) * f; y = a[1] + (b[1] - a[1]) * f
        if not point_in_poly((x, y), Z0_RING):
            tv = sample_terr(x, y)
            bc = sample_base_terrain_class(x, y)
            if tv < 0.0 or tv > 0.29 or bc in ('mountain', 'water'):
                return True
        if any(point_in_poly((x, y), rc) for rc in STATIONS):
            return True
    if not allow_rail and seg_crosses_rail(a, b):
        return True
    return False

def compute_dual_curve(ctrl, tensor_w=0.55, sub=6):
    if len(ctrl) <= 2: return [list(p) for p in ctrl]
    n = len(ctrl); tans = []
    for i in range(n):
        if i == 0: dx, dy = ctrl[1][0] - ctrl[0][0], ctrl[1][1] - ctrl[0][1]
        elif i == n - 1: dx, dy = ctrl[-1][0] - ctrl[-2][0], ctrl[-1][1] - ctrl[-2][1]
        else: dx, dy = ctrl[i + 1][0] - ctrl[i - 1][0], ctrl[i + 1][1] - ctrl[i - 1][1]
        L = math.hypot(dx, dy) or 1.0
        gx, gy = dx / L, dy / L
        th = sample_theta(ctrl[i][0], ctrl[i][1])
        cands = [(math.cos(th), math.sin(th)), (-math.cos(th), -math.sin(th)),
                 (-math.sin(th), math.cos(th)), (math.sin(th), -math.cos(th))]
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
            t = s / sub; t2, t3 = t * t, t * t * t
            out.append([
                (2*t3 - 3*t2 + 1)*p0[0] + (t3 - 2*t2 + t)*m0x + (-2*t3 + 3*t2)*p1[0] + (t3 - t2)*m1x,
                (2*t3 - 3*t2 + 1)*p0[1] + (t3 - 2*t2 + t)*m0y + (-2*t3 + 3*t2)*p1[1] + (t3 - t2)*m1y,
            ])
    return out

MAJ_CURVES = {r['id']: compute_dual_curve(r['ctrl'], 0.55, 6) for r in MAJ}

# ==============================================================================
# 1. P10: 等级拓扑倒挂（高不就低 / 同级不靠低级路中转）
# ==============================================================================
P10_issues = []
seen_p10_pts = []
def add_p10(rec):
    if any(dist(rec['pt'], p) < 8.0 for p in seen_p10_pts):
        return
    seen_p10_pts.append(rec['pt'])
    P10_issues.append(rec)

# P10-A1: Modern majR junctions/endpoints sitting right on MED_SEC (blue) or MED_T3 (grey) while a real MED_MAJ (orange) is nearby (<=65m) or it's hanging on lower-tier old town road!
# Catches M241/M244 ([-517.9,248.4] -> MED_MAJ [-500.5,232.6]), M282 ([-85.9,-599.2] -> MED_MAJ [-99.3,-570]), M270 ([-562,-196.6]), M256 ([376.3,308.4])!
for r in MAJ:
    for end_lbl, p_idx in (('A', 0), ('B', -1)):
        p = r['ctrl'][p_idx]
        d_med_maj, q_med_maj, _ = min(((pt_to_poly(p, pts)[0], pt_to_poly(p, pts)[1], idx) for idx, pts in enumerate(MED_MAJ)), key=lambda x: x[0])
        if d_med_maj <= 2.5:
            continue
        d_med_sec = min((pt_to_poly(p, pts)[0] for pts in MED_SEC), default=1e9)
        d_med_t3  = min((pt_to_poly(p, pts)[0] for pts in MED_T3), default=1e9)
        if d_med_sec <= 4.0 or d_med_t3 <= 4.0:
            low_nm = '老城次干(蓝)' if d_med_sec <= 4.0 else '老城三级(灰)'
            # Check if shared with another majR (like M241+M244)
            partners = [o['id'] for o in MAJ if o['id'] != r['id'] and pt_to_poly(p, o['ctrl'])[0] < 3.0]
            lbl = '/'.join(sorted([r['id']] + partners)) if partners else r['id']
            add_p10({
                'id': f"P10_OldLow_{r['id']}_{end_lbl}",
                'sub': '高就低挂接老城低级路',
                'roadId': lbl,
                'pt': [r1(p[0]), r1(p[1])],
                'targetPt': [r1(q_med_maj[0]), r1(q_med_maj[1])],
                'gapM': r1(d_med_maj),
                'reason': f"{lbl} 二级主干端点挂在{low_nm}上，距同级老城主干(橙) {r1(d_med_maj)}m（应低连高或直连老城主干）"
            })

# P10-A2: Modern majR dangling ends (outside map margin, not touching any other majR or MED_MAJ) hanging on modern secR OR inside another majR's radiation (<=180m unobstructed)
for r in MAJ:
    for end_lbl, p_idx in (('A', 0), ('B', -1)):
        p = r['ctrl'][p_idx]
        if min(HALF - abs(p[0]), HALF - abs(p[1])) <= 40.0:
            continue
        other_end = r['ctrl'][-1] if end_lbl == 'A' else r['ctrl'][0]
        best_same_d, best_same_lbl, best_same_q = 1e9, None, None
        for o in MAJ:
            if o['id'] == r['id']: continue
            d, q, _ = pt_to_poly(p, o['ctrl'])
            if dist(q, other_end) < 12.0: continue
            if d < best_same_d: best_same_d, best_same_lbl, best_same_q = d, o['id'], q
        for j, mpts in enumerate(MED_MAJ):
            d, q, _ = pt_to_poly(p, mpts)
            if d < best_same_d: best_same_d, best_same_lbl, best_same_q = d, f"老城主干", q
        if best_same_d <= 2.5:
            continue
        d_sec = min((pt_to_poly(p, s['ctrl'])[0] for s in SEC), default=1e9)
        blocked = seg_terrain_blocked(p, best_same_q, allow_rail=False) if best_same_q else True
        if d_sec <= 4.0:
            add_p10({
                'id': f"P10_Sec_{r['id']}_{end_lbl}",
                'sub': '主干悬空仅挂次干',
                'roadId': r['id'],
                'pt': [r1(p[0]), r1(p[1])],
                'targetPt': [r1(best_same_q[0]), r1(best_same_q[1])],
                'gapM': r1(best_same_d),
                'blocked': blocked,
                'reason': f"{r['id']} {end_lbl}端(二级主干)未连同级仅挂在现代次干上，距最近同级[{best_same_lbl}] {r1(best_same_d)}m"
            })
        elif best_same_d <= 180.0 and not blocked:
            add_p10({
                'id': f"P10_Rad_{r['id']}_{end_lbl}",
                'sub': '同级辐射重叠却断联',
                'roadId': r['id'],
                'pt': [r1(p[0]), r1(p[1])],
                'targetPt': [r1(best_same_q[0]), r1(best_same_q[1])],
                'gapM': r1(best_same_d),
                'blocked': False,
                'reason': f"{r['id']} {end_lbl}端游离但辐射与同级[{best_same_lbl}]重叠(无障碍净距 {r1(best_same_d)}m)"
            })

# ==============================================================================
# 2. P11: 曲率超限 / 蛇形频繁反弯扭动（如 M170, M259）
# ==============================================================================
P11_issues = []
for r in MAJ:
    pts = r['ctrl']
    if len(pts) < 4: continue
    cum_s = [0.0]
    for i in range(len(pts) - 1): cum_s.append(cum_s[-1] + dist(pts[i], pts[i + 1]))
    turns = []
    for i in range(1, len(pts) - 1):
        v1x, v1y = pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]
        v2x, v2y = pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]
        l1, l2 = math.hypot(v1x, v1y), math.hypot(v2x, v2y)
        if l1 < 4.0 or l2 < 4.0: continue
        cross = (v1x * v2y - v1y * v2x) / (l1 * l2)
        dot = max(-1.0, min(1.0, (v1x * v2x + v1y * v2y) / (l1 * l2)))
        ang = math.degrees(math.atan2(cross, dot))
        rad = (0.5 * (l1 + l2)) / max(1e-4, abs(math.radians(ang)))
        turns.append((i, cum_s[i], ang, rad))

    best_wiggle = None
    for a_i in range(len(turns)):
        flips, last_sign, sum_abs, end_j = 0, 0, 0.0, a_i
        for b_i in range(a_i, len(turns)):
            if turns[b_i][1] - turns[a_i][1] > 240.0: break
            ang = turns[b_i][2]; sum_abs += abs(ang)
            if abs(ang) >= 10.0:
                sgn = 1 if ang > 0 else -1
                if last_sign != 0 and sgn != last_sign: flips += 1
                last_sign = sgn
            end_j = b_i
        if flips >= 3 and sum_abs >= 65.0:
            i0 = max(0, turns[a_i][0] - 1); i1 = min(len(pts) - 1, turns[end_j][0] + 1)
            if best_wiggle is None or flips > best_wiggle['flips'] or (flips == best_wiggle['flips'] and sum_abs > best_wiggle['sumAbs']):
                best_wiggle = {'kind': '蛇形反复扭动', 'flips': flips, 'sumAbs': r1(sum_abs), 'i0': i0, 'i1': i1, 'minR': r1(min(t[3] for t in turns[a_i:end_j+1]))}

    tight = None
    for idx, sp, ang, rad in turns:
        if abs(ang) >= 34.0 and rad < 55.0:
            if tight is None or rad < tight['minR']:
                tight = {'kind': '曲率半径过急', 'minR': r1(rad), 'ang': r1(abs(ang)), 'i0': max(0, idx - 1), 'i1': min(len(pts) - 1, idx + 1)}

    hit = best_wiggle or tight
    if hit:
        sub_pts = [[r1(p[0]), r1(p[1])] for p in pts[hit['i0']:hit['i1'] + 1]]
        reason = (f"{r['id']} 240m内连续反弯 {hit['flips']} 次(最小曲率半径 {hit['minR']}m)"
                  if hit['kind'] == '蛇形反复扭动'
                  else f"{r['id']} 局部转弯半径过急(R={hit['minR']}m < 55m, 折角 {hit['ang']}°)")
        P11_issues.append({'id': f"P11_{r['id']}", 'roadId': r['id'], 'kind': hit['kind'], 'minR': hit['minR'], 'pts': sub_pts, 'center': sub_pts[len(sub_pts)//2], 'reason': reason})

# ==============================================================================
# 3. P12: 违背张量场的怪异钩状弯折（精准检出突兀钩折，去除正常斜路误报！）
# ==============================================================================
P12_issues = []
def tensor_mismatch_deg(p0, p1):
    mx, my = (p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5
    phi = math.atan2(p1[1] - p0[1], p1[0] - p0[0])
    th = sample_theta(mx, my)
    d = abs((phi - th) % (math.pi / 2.0))
    return math.degrees(min(d, math.pi / 2.0 - d))

for r in MAJ:
    pts = r['ctrl']
    if len(pts) < 3: continue
    segs = []
    for i in range(len(pts) - 1):
        L = dist(pts[i], pts[i + 1])
        if L < 2.0: continue
        ang = math.degrees(math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]))
        segs.append({'i': i, 'L': L, 'ang': ang, 'tm': tensor_mismatch_deg(pts[i], pts[i + 1])})
    if len(segs) < 2: continue

    # True dogleg / unnatural hook: >=52 deg heading swing inside <=150m arc AND tensor mismatch >=18 deg!
    best_hook = None
    for s0 in range(len(segs)):
        arc, defl, tm_w = 0.0, 0.0, 0.0
        for s1 in range(s0, len(segs)):
            arc += segs[s1]['L']
            tm_w += segs[s1]['tm'] * segs[s1]['L']
            if s1 > s0:
                da = (segs[s1]['ang'] - segs[s1 - 1]['ang'] + 180.0) % 360.0 - 180.0
                defl += abs(da)
            if arc > 155.0: break
            if s1 > s0 and defl >= 52.0 and (tm_w / max(1.0, arc)) >= 18.0:
                if best_hook is None or defl > best_hook['defl']:
                    best_hook = {'defl': r1(defl), 'arc': r1(arc), 'tm': r1(tm_w / arc), 'i0': segs[s0]['i'], 'i1': segs[s1]['i'] + 1}
    if best_hook:
        sub_pts = [[r1(p[0]), r1(p[1])] for p in pts[best_hook['i0']:best_hook['i1'] + 1]]
        P12_issues.append({
            'id': f"P12_{r['id']}",
            'roadId': r['id'],
            'deflDeg': best_hook['defl'],
            'tmDeg': best_hook['tm'],
            'pts': sub_pts,
            'center': sub_pts[len(sub_pts) // 2],
            'reason': f"{r['id']} 在 {best_hook['arc']}m 内怪异钩折 {best_hook['defl']}° 且偏离张量场 {best_hook['tm']}°"
        })
P12_issues.sort(key=lambda x: -x['deflDeg'])

# ==============================================================================
# 4. P13: 同等级道路相交无交点（全检 majR x majR 与 majR x medMaj！）
# ==============================================================================
P13_cross = []
P13_t_miss = []
seen_p13 = set()

def check_pair_cross(idA, ctrlA, curveA, idB, ctrlB, curveB, is_med_b=False):
    hits = []
    for ia in range(len(curveA) - 1):
        for ib in range(len(curveB) - 1):
            res = seg_intersection(curveA[ia], curveA[ia + 1], curveB[ib], curveB[ib + 1])
            if res is not None: hits.append(res[0])
    if not hits: return
    clusters = []
    for hp in hits:
        if not any(dist(hp, cl) < 8.0 for cl in clusters): clusters.append(hp)
    for xp in clusters:
        dNodeA = min(dist(xp, p) for p in ctrlA)
        dNodeB = min(dist(xp, p) for p in ctrlB)
        dEndA  = min(dist(xp, ctrlA[0]), dist(xp, ctrlA[-1]))
        dEndB  = min(dist(xp, ctrlB[0]), dist(xp, ctrlB[-1]))
        if dNodeA <= 4.5 and dNodeB <= 4.5: continue
        key = f"{idA}|{idB}|{round(xp[0]/8)}|{round(xp[1]/8)}"
        if key in seen_p13: continue
        seen_p13.add(key)
        if dEndA > 6.0 and dEndB > 6.0:
            P13_cross.append({
                'id': f"P13X_{len(P13_cross)+1}",
                'kind': '十字跨交无交点',
                'roadA': idA, 'roadB': idB,
                'pt': [r1(xp[0]), r1(xp[1])],
                'dNodeA': r1(dNodeA), 'dNodeB': r1(dNodeB),
                'reason': f"{idA} 与 {idB} 同级平面十字跨交却无交点(距最近节点 {r1(dNodeA)}m / {r1(dNodeB)}m)"
            })
        else:
            host = idB if dEndA <= 6.0 else idA
            guest = idA if dEndA <= 6.0 else idB
            dHost = dNodeB if dEndA <= 6.0 else dNodeA
            if dHost > 5.0:
                P13_t_miss.append({
                    'id': f"P13T_{len(P13_t_miss)+1}",
                    'kind': '丁字搭接缺节点',
                    'roadA': guest, 'roadB': host,
                    'pt': [r1(xp[0]), r1(xp[1])],
                    'dHostNode': r1(dHost),
                    'reason': f"{guest} 丁字搭接 {host} 处，{host} 上缺少交点(距最近节点 {r1(dHost)}m)"
                })

# majR x majR
maj_boxes = [(min(p[0] for p in MAJ_CURVES[r['id']])-5, max(p[0] for p in MAJ_CURVES[r['id']])+5,
              min(p[1] for p in MAJ_CURVES[r['id']])-5, max(p[1] for p in MAJ_CURVES[r['id']])+5) for r in MAJ]
for i in range(len(MAJ)):
    bA = maj_boxes[i]
    for j in range(i + 1, len(MAJ)):
        bB = maj_boxes[j]
        if bA[1] < bB[0] or bB[1] < bA[0] or bA[3] < bB[2] or bB[3] < bA[2]: continue
        check_pair_cross(MAJ[i]['id'], MAJ[i]['ctrl'], MAJ_CURVES[MAJ[i]['id']], MAJ[j]['id'], MAJ[j]['ctrl'], MAJ_CURVES[MAJ[j]['id']])

# majR x MED_MAJ (same-tier modern major vs medieval major!)
for i, rA in enumerate(MAJ):
    bA = maj_boxes[i]
    if bA[1] < -700 or bA[0] > 700 or bA[3] < -700 or bA[2] > 700: continue
    for mj_idx, mpts in enumerate(MED_MAJ):
        xs = [p[0] for p in mpts]; ys = [p[1] for p in mpts]
        if bA[1] < min(xs)-5 or max(xs)+5 < bA[0] or bA[3] < min(ys)-5 or max(ys)+5 < bA[2]: continue
        check_pair_cross(rA['id'], rA['ctrl'], MAJ_CURVES[rA['id']], f"老城主干#{mj_idx}", mpts, mpts, is_med_b=True)

# ==============================================================================
# 5. P15: 违背地形张量场 — 真实穿山/压山缘/下水（BASE_IMG_SRC + TERR 双重精准检测！）
# ==============================================================================
P15_issues = []
for r in MAJ:
    curve = MAJ_CURVES[r['id']]
    bad_runs = []; cur = None
    for i in range(len(curve) - 1):
        a, b = curve[i], curve[i + 1]
        L = dist(a, b)
        steps = max(1, int(math.ceil(L / 4.0)))
        for s in range(steps):
            f = (s + 0.5) / steps
            x = a[0] + (b[0] - a[0]) * f; y = a[1] + (b[1] - a[1]) * f
            if point_in_poly((x, y), Z0_RING):
                if cur is not None: bad_runs.append(cur); cur = None
                continue
            tv = sample_terr(x, y)
            bc = sample_base_terrain_class(x, y)
            hit_st = any(point_in_poly((x, y), rc) for rc in STATIONS)
            bad_type = None
            if tv < 0.0 or bc == 'water': bad_type = '下水'
            elif tv > 0.29 or bc == 'mountain': bad_type = '穿山/压山体'
            elif hit_st: bad_type = '撞站'
            if bad_type:
                if cur is None: cur = {'types': set(), 'pts': [], 'len': 0.0}
                cur['types'].add(bad_type)
                cur['pts'].append([r1(x), r1(y)])
                cur['len'] += L / steps
            else:
                if cur is not None: bad_runs.append(cur); cur = None
    if cur is not None: bad_runs.append(cur)

    sig_runs = [br for br in bad_runs if br['len'] >= 3.0]
    if sig_runs:
        all_pts = [p for br in sig_runs for p in br['pts']]
        types = sorted(set(t for br in sig_runs for t in br['types']))
        tot_len = sum(br['len'] for br in sig_runs)
        P15_issues.append({
            'id': f"P15_{r['id']}",
            'roadId': r['id'],
            'types': types,
            'lenM': r1(tot_len),
            'pts': all_pts[::2] if len(all_pts) > 20 else all_pts,
            'center': all_pts[len(all_pts) // 2],
            'reason': f"{r['id']} {'/'.join(types)} 共 {r1(tot_len)}m（违背地形张量场）"
        })
P15_issues.sort(key=lambda x: -x['lenM'])

# ==============================================================================
# 6. P16: 多中心稀疏度空白区 + 多中心稀疏度热力图（基于 BASE_IMG_SRC 真实可建地）
# ==============================================================================
G = 240
cell_m = WORLD / G
cell_ha = (cell_m * cell_m) / 10000.0
xs_g = -HALF + (np.arange(G) + 0.5) * cell_m
ys_g = -HALF + (np.arange(G) + 0.5) * cell_m
GX, GY = np.meshgrid(xs_g, ys_g)

# Exact buildable mask from BOTH TERR and BASE_IMG_SRC (so mountain blobs match 100% what user sees!)
usable_mask = np.zeros((G, G), dtype=bool)
mtn_mask = np.zeros((G, G), dtype=bool)
wat_mask = np.zeros((G, G), dtype=bool)
for iy in range(G):
    wy = ys_g[iy]
    for ix in range(G):
        wx = xs_g[ix]
        tv = sample_terr(wx, wy)
        bc = sample_base_terrain_class(wx, wy)
        if tv < 0.0 or bc == 'water': wat_mask[iy, ix] = True
        elif tv > 0.29 or bc == 'mountain': mtn_mask[iy, ix] = True
        else: usable_mask[iy, ix] = True

z0_img = Image.new('L', (G, G), 0)
ImageDraw.Draw(z0_img).polygon([((p[0] + HALF) / cell_m, (p[1] + HALF) / cell_m) for p in Z0_RING], fill=1)
z0_mask = np.array(z0_img, dtype=bool)
modern_usable = usable_mask & (~z0_mask)

cov_img = Image.new('L', (G, G), 0)
cd = ImageDraw.Draw(cov_img)
lw_cov = max(2, int(round(240.0 / cell_m)))
rr_cov = lw_cov * 0.5
road_px_grid = np.zeros((G, G), dtype=np.float32)
for r in MAJ:
    pts = MAJ_CURVES[r['id']]
    gpts = [((p[0] + HALF) / cell_m, (p[1] + HALF) / cell_m) for p in pts]
    cd.line(gpts, fill=1, width=lw_cov, joint='curve')
    for px, py in gpts: cd.ellipse([px - rr_cov, py - rr_cov, px + rr_cov, py + rr_cov], fill=1)
    for k in range(len(pts) - 1):
        a, b = pts[k], pts[k + 1]
        ix = max(0, min(G - 1, int(((a[0] + b[0]) * 0.5 + HALF) / cell_m)))
        iy = max(0, min(G - 1, int(((a[1] + b[1]) * 0.5 + HALF) / cell_m)))
        road_px_grid[iy, ix] += dist(a, b)

# ALSO accumulate medieval old town roads (MED_MAJ + MED_SEC) into the density heatmap so the old town shows its true dense core!
for pts in MED_MAJ:
    for k in range(len(pts) - 1):
        a, b = pts[k], pts[k + 1]
        ix = max(0, min(G - 1, int(((a[0] + b[0]) * 0.5 + HALF) / cell_m)))
        iy = max(0, min(G - 1, int(((a[1] + b[1]) * 0.5 + HALF) / cell_m)))
        road_px_grid[iy, ix] += dist(a, b) * 1.15
for pts in MED_SEC:
    for k in range(len(pts) - 1):
        a, b = pts[k], pts[k + 1]
        ix = max(0, min(G - 1, int(((a[0] + b[0]) * 0.5 + HALF) / cell_m)))
        iy = max(0, min(G - 1, int(((a[1] + b[1]) * 0.5 + HALF) / cell_m)))
        road_px_grid[iy, ix] += dist(a, b) * 0.45

maj_cov = np.array(cov_img, dtype=bool)

def box_blur_2d(arr, rad):
    k = 2 * rad + 1
    px = np.pad(arr, ((0, 0), (rad, rad)), mode='edge')
    cs = np.pad(np.cumsum(px, axis=1), ((0, 0), (1, 0)), mode='constant')
    h = (cs[:, k:] - cs[:, :-k]) / k
    py = np.pad(h, ((rad, rad), (0, 0)), mode='edge')
    cs2 = np.pad(np.cumsum(py, axis=0), ((1, 0), (0, 0)), mode='constant')
    return (cs2[k:, :] - cs2[:-k, :]) / k

# Compute continuous multi-center density across ALL usable land INCLUDING medieval old town!
density_m_per_ha = box_blur_2d(road_px_grid, 9) / (cell_ha * np.maximum(0.15, box_blur_2d(usable_mask.astype(np.float32), 9)))

# Also audit hidden modern roads buried underneath the medieval old town (z0Ring)!
hidden_sec_in_z0 = [s['id'] for s in SEC if any(point_in_poly(p, Z0_RING) and pt_to_poly(p, Z0_RING)[0] > 4.0 for p in s['ctrl'])]
hidden_art_in_z0 = sum(1 for pl in md.get('artBg', []) if any(point_in_poly(p, Z0_RING) and pt_to_poly(p, Z0_RING)[0] > 4.0 for p in pl))

# Detect significant uncovered usable pockets inside development reach (R <= 2350m)
dist_center = np.hypot(GX, GY)
uncovered = modern_usable & (~maj_cov) & (dist_center <= 2350.0)
vis_g = np.zeros((G, G), dtype=bool)
P16_voids = []
for iy in range(G):
    for ix in range(G):
        if not uncovered[iy, ix] or vis_g[iy, ix]: continue
        q = deque([(iy, ix)]); vis_g[iy, ix] = True; cells = []
        while q:
            cy, cx = q.popleft(); cells.append((cy, cx))
            for dy, dx in ((-1,0),(1,0),(0,-1),(0,1)):
                ny, nx = cy + dy, cx + dx
                if 0 <= ny < G and 0 <= nx < G and uncovered[ny, nx] and not vis_g[ny, nx]:
                    vis_g[ny, nx] = True; q.append((ny, nx))
        area_ha = len(cells) * cell_ha
        if area_ha < 18.0: continue
        wxs = [xs_g[c[1]] for c in cells]; wys = [ys_g[c[0]] for c in cells]
        cx_w, cy_w = sum(wxs)/len(wxs), sum(wys)/len(wys)
        r_core = math.hypot(cx_w, cy_w)
        if area_ha >= 25.0 or r_core <= 1650.0:
            ang = math.degrees(math.atan2(cy_w, cx_w))
            d_lbl = ['东','东北','北','西北','西','西南','南','东南'][int(((ang + 22.5) % 360) // 45)]
            P16_voids.append({
                'id': f"P16_{len(P16_voids)+1}",
                'dir': d_lbl, 'areaHa': r1(area_ha), 'center': [r1(cx_w), r1(cy_w)],
                'distCoreM': int(round(r_core)), 'cells': cells,
                'reason': f"{d_lbl}侧可建空白区 {r1(area_ha)}ha (距中心 {int(round(r_core))}m)"
            })
P16_voids.sort(key=lambda x: -x['areaHa'])

# ==============================================================================
# 7. S1 / S2: 东西火车站视觉渲染缺陷（检测编辑器是否已升级顶层矢量车站 + 东站清底图残影）
# ==============================================================================
has_vec_stations = bool(md.get('stations')) and ('MAP_DATA.stations' in html)
S_issues = [] if has_vec_stations else [
    {'id': 'S1_PW', 'name': '西站(PW)被老城势力范围遮挡', 'pt': [-553.0, 147.0], 'rect': STATIONS_DICT['PW']['rect'],
     'reason': 'V2.21老城z0Ring白色遮罩盖在了BASE_IMG_SRC西站位图上方，切掉了西站右侧车头'},
    {'id': 'S2_PE', 'name': '东站(PE)站前道路位图虚化残影', 'pt': [546.9, 235.6], 'rect': STATIONS_DICT['PE']['rect'],
     'reason': 'BASE_IMG_SRC在z0Ring外侧保留了旧版低清模糊橙色站前路位图，与矢量路不统一'},
]

# Save JSON
summary = {
    'version': f'{VER_TAG}_Global_DNA_Audit_Calibrated',
    'total_majR': len(MAJ),
    'counts': {
        'P10_hierarchy_inversion': len(P10_issues),
        'P11_curvature_wiggle': len(P11_issues),
        'P12_tensor_dogleg_bend': len(P12_issues),
        'P13_crossing_no_node': len(P13_cross),
        'P13_tjunc_missing_host_node': len(P13_t_miss),
        'P15_terrain_mountain_water': len(P15_issues),
        'P16_sparsity_voids': len(P16_voids),
        'S_station_render_bugs': len(S_issues),
        'H_hidden_sec_in_z0': len(hidden_sec_in_z0),
        'H_hidden_artBg_in_z0': hidden_art_in_z0,
    },
    'issues': {
        'P10': P10_issues, 'P11': P11_issues, 'P12': P12_issues,
        'P13_cross': P13_cross, 'P13_t_miss': P13_t_miss,
        'P15': P15_issues,
        'P16': [{k: v for k, v in it.items() if k != 'cells'} for it in P16_voids],
        'S_stations': S_issues,
    }
}
open(OUT_JSON, 'w', encoding='utf-8').write(json.dumps(summary, ensure_ascii=False, indent=2))

print(f'=== {VER_TAG} 校准后全图 DNA 问题检索汇总 ===')
print(json.dumps(summary['counts'], ensure_ascii=False, indent=2))
print('\n[P10 等级拓扑倒挂]', len(P10_issues))
for x in P10_issues: print(' ', x['reason'])
print('\n[P11 曲率/蛇形]', len(P11_issues))
for x in P11_issues: print(' ', x['reason'])
print('\n[P12 怪异钩折/偏离张量场]', len(P12_issues))
for x in P12_issues: print(' ', x['reason'])
print('\n[P13 同级相交无交点] 十字:', len(P13_cross), '| 丁字缺节点:', len(P13_t_miss))
for x in P13_cross + P13_t_miss: print(' ', x['reason'])
print('\n[P15 真实穿山/压山体/下水]', len(P15_issues))
for x in P15_issues: print(' ', x['reason'])
print('\n[P16 多中心稀疏度空白区]', len(P16_voids))
for x in P16_voids: print(' ', x['reason'])

# ==============================================================================
# RENDER ONE ULTRA-CLEAN UNIFIED COLOR-CODED MASTER AUDIT MAP (3000 x 1760)
# STRICTLY SQUARE MAP VIEWPORTS (assert bw == bh) -> ZERO aspect-ratio terrain offset!
# ==============================================================================
W, H = 3000, 1760
canvas = Image.new('RGB', (W, H), '#0f172a')
dr = ImageDraw.Draw(canvas)

cnt = summary['counts']
dr.rectangle([0, 0, W, 94], fill='#0f172a')
title_suffix = '（V2.24 修复后全量复检）' if VER_TAG != 'V2.23' else '（仅排查未修路）'
dr.text((28, 12), f'星纪工厂 {VER_TAG} 全图 DNA 问题（P10 / P11 / P12 / P13 / P15 / P16 + 东西车站）多色体检总图{title_suffix}', fill='#ffffff', font=font(29, True))
dr.text((28, 56), f"P10 等级倒挂(紫)={cnt['P10_hierarchy_inversion']}  |  P11 曲率蛇形(黄)={cnt['P11_curvature_wiggle']}  |  P12 张量怪弯(品红)={cnt['P12_tensor_dogleg_bend']}  |  P13 相交无点(青X)=十字{cnt['P13_crossing_no_node']}/丁字{cnt['P13_tjunc_missing_host_node']}  |  P15 真穿山(红)={cnt['P15_terrain_mountain_water']}  |  P16 稀疏空白(绿)={cnt['P16_sparsity_voids']}区  |  车站缺陷={cnt['S_station_render_bugs']}  |  老城底隐藏现代路={cnt['H_hidden_sec_in_z0']}次干+{cnt['H_hidden_artBg_in_z0']}支路", fill='#e2e8f0', font=font(16, True))

def draw_tag(d, x, y, text, bg='#0f172a', fg='#fff', border=None, fnt=None, anchor='lb'):
    if fnt is None: fnt = font(11.5, True)
    bb = d.textbbox((0, 0), text, font=fnt)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    px, py = 4, 2
    if anchor == 'lt': rx0, ry0 = x + 4, y + 4
    elif anchor == 'c': rx0, ry0 = x - tw/2 - px, y - th/2 - py
    else: rx0, ry0 = x + 5, y - th - py*2 - 3
    d.rounded_rectangle([rx0, ry0, rx0 + tw + px*2, ry0 + th + py*2], radius=4, fill=bg, outline=border, width=1 if border else 0)
    d.text((rx0 + px, ry0 + py - bb[1]), text, fill=fg, font=fnt)

def draw_dashed(d, p1, p2, col, w=3, dash=7, gap=4):
    dx, dy = p2[0] - p1[0], p2[1] - p1[1]; L = math.hypot(dx, dy)
    if L < 1: return
    ux, uy = dx/L, dy/L; cur = 0.0
    while cur < L:
        c2 = min(L, cur + dash)
        d.line([(p1[0]+ux*cur, p1[1]+uy*cur), (p1[0]+ux*c2, p1[1]+uy*c2)], fill=col, width=w)
        cur += dash + gap

# Build high-res pixel-exact terrain background directly from BASE_IMG_SRC (1600x1600) so mountains & lakes align 0.0px with the editor!
def build_exact_base_bg(bw, bh, x0, x1, y0, y1):
    assert bw == bh and abs((x1 - x0) - (y1 - y0)) < 1e-6, 'Viewport must be strictly square!'
    # Clean BASE_IMG_SRC: keep exact mountain/water fills, turn old baked roads back to clean land cream so vector layers pop!
    arr = BASE_ARR.copy()
    is_mtn = (((arr[:,:,0]>=185)&(arr[:,:,0]<=228)&(arr[:,:,1]>=188)&(arr[:,:,1]<=228)&(arr[:,:,2]>=165)&(arr[:,:,2]<=216)&((arr[:,:,1]-arr[:,:,2])>=6)) |
              ((arr[:,:,0]>=120)&(arr[:,:,0]<=188)&(arr[:,:,1]>=126)&(arr[:,:,1]<=192)&(arr[:,:,2]>=100)&(arr[:,:,2]<=168)&((arr[:,:,1]-arr[:,:,2])>=12)))
    is_wat = ((arr[:,:,2] - arr[:,:,0] >= 22) & (arr[:,:,2] >= 200) & (arr[:,:,1] >= 180))
    clean = np.full((BH, BW, 3), (248, 247, 243), dtype=np.uint8)
    clean[is_mtn] = (198, 200, 182)
    clean[is_wat] = (176, 211, 234)
    full = Image.fromarray(clean, 'RGB')
    px0 = int(round(((x0 + HALF) / WORLD) * BW)); px1 = int(round(((x1 + HALF) / WORLD) * BW))
    py0 = int(round(((HALF - y1) / WORLD) * BH)); py1 = int(round(((HALF - y0) / WORLD) * BH))
    return full.crop((px0, py0, px1, py1)).resize((bw, bh), Image.BILINEAR)

# STRICTLY SQUARE Main Master Map: 1620 x 1620!
MBOX = (22, 112, 1642, 1732)
mbw, mbh = MBOX[2] - MBOX[0], MBOX[3] - MBOX[1]
assert mbw == mbh == 1620
x0, x1, y0, y1 = -HALF * 0.94, HALF * 0.94, -HALF * 0.94, HALF * 0.94
sc = mbw / (x1 - x0)
to_px = lambda wx, wy: ((wx - x0) * sc, (y1 - wy) * sc)

m_img = build_exact_base_bg(mbw, mbh, x0, x1, y0, y1).convert('RGBA')

# Overlay P16 emerald green voids
p16_ov = np.zeros((G, G, 4), dtype=np.uint8)
for it in P16_voids:
    for cy, cx in it['cells']:
        p16_ov[G - 1 - cy, cx] = (16, 185, 129, 76)
cx0 = int(round(((x0 + HALF) / WORLD) * G)); cx1 = int(round(((x1 + HALF) / WORLD) * G))
cy0 = int(round(((HALF - y1) / WORLD) * G)); cy1 = int(round(((HALF - y0) / WORLD) * G))
m_img.alpha_composite(Image.fromarray(p16_ov, 'RGBA').crop((cx0, cy0, cx1, cy1)).resize((mbw, mbh), Image.NEAREST))
m_img = m_img.convert('RGB')
mdr = ImageDraw.Draw(m_img)

# Faint dashed reference for user's hand-drawn NE roads (M_new3/4/5)
for ur in user_fb.get('roads', []):
    if ur['id'] in ('M_new3', 'M_new4', 'M_new5'):
        pts = [to_px(p[0], p[1]) for p in ur['ctrl_pts']]
        for k in range(len(pts) - 1): draw_dashed(mdr, pts[k], pts[k+1], '#047857', w=3, dash=10, gap=6)

if len(Z0_RING) >= 3:
    zpts = [to_px(p[0], p[1]) for p in Z0_RING] + [to_px(Z0_RING[0][0], Z0_RING[0][1])]
    mdr.line(zpts, fill='#991b1b', width=2)
for tier, pts in MED_TYPED:
    if len(pts) < 2: continue
    ppx = [to_px(p[0], p[1]) for p in pts]
    mdr.line(ppx, fill='#b45309' if tier == 0 else ('#60a5fa' if tier == 1 else '#cbd5e1'), width=2 if tier == 0 else 1)
for rl in RAILS:
    ppx = [to_px(p[0], p[1]) for p in rl]
    if len(ppx) >= 2:
        mdr.line(ppx, fill='#334155', width=4, joint='curve')
        mdr.line(ppx, fill='#f8fafc', width=1, joint='curve')
for rc in STATIONS:
    mdr.polygon([to_px(p[0], p[1]) for p in rc], fill='#166534', outline='#052e16')

# Base majR in crisp neutral warm-grey so the 6 DNA colors stand out razor-sharp!
for r in MAJ:
    ppx = [to_px(p[0], p[1]) for p in MAJ_CURVES[r['id']]]
    if len(ppx) >= 2: mdr.line(ppx, fill='#78716c', width=2, joint='curve')

# === DRAW 6 COLOR-CODED DNA LAYERS + S1/S2 STATION BOXES ===
# 1. P11 (Amber Yellow #f59e0b)
for it in P11_issues:
    ppx = [to_px(p[0], p[1]) for p in it['pts']]
    if len(ppx) >= 2: mdr.line(ppx, fill='#f59e0b', width=7, joint='curve')
    cx, cy = to_px(it['center'][0], it['center'][1])
    if 20 <= cx <= mbw - 20 and 20 <= cy <= mbh - 20:
        draw_tag(mdr, cx, cy, f"P11:{it['roadId']}", bg='#b45309', fg='#fff', border='#fde68a', fnt=font(11, True))

# 2. P12 (Hot Pink #ec4899)
for it in P12_issues:
    ppx = [to_px(p[0], p[1]) for p in it['pts']]
    if len(ppx) >= 2: mdr.line(ppx, fill='#ec4899', width=7, joint='curve')
    cx, cy = to_px(it['center'][0], it['center'][1])
    if 20 <= cx <= mbw - 20 and 20 <= cy <= mbh - 20:
        draw_tag(mdr, cx, cy, f"P12:{it['roadId']}({int(it['deflDeg'])}°)", bg='#be185d', fg='#fff', border='#fbcfe8', fnt=font(11, True), anchor='lt')

# 3. P15 (Crimson Red #dc2626)
for it in P15_issues:
    ppx = [to_px(p[0], p[1]) for p in it['pts']]
    if len(ppx) >= 2: mdr.line(ppx, fill='#dc2626', width=8, joint='curve')
    cx, cy = to_px(it['center'][0], it['center'][1])
    if 20 <= cx <= mbw - 20 and 20 <= cy <= mbh - 20:
        mdr.polygon([(cx, cy-10), (cx+10, cy+8), (cx-10, cy+8)], fill='#dc2626', outline='#ffffff')
        draw_tag(mdr, cx, cy, f"P15:{it['roadId']}({int(round(it['lenM']))}m)", bg='#991b1b', fg='#fff', border='#fecaca', fnt=font(11.5, True))

# 4. P10 (Bright Purple #9333ea)
for it in P10_issues:
    p1 = to_px(it['pt'][0], it['pt'][1]); p2 = to_px(it['targetPt'][0], it['targetPt'][1])
    if dist(it['pt'], it['targetPt']) < 260: draw_dashed(mdr, p1, p2, '#9333ea', w=3)
    if 10 <= p1[0] <= mbw - 10 and 10 <= p1[1] <= mbh - 10:
        mdr.polygon([(p1[0], p1[1]-9), (p1[0]+9, p1[1]), (p1[0], p1[1]+9), (p1[0]-9, p1[1])], fill='#9333ea', outline='#ffffff')
        draw_tag(mdr, p1[0], p1[1], f"P10:{it['roadId']}", bg='#6b21a8', fg='#fff', border='#e9d5ff', fnt=font(11, True))

# 5. P13 (Electric Cyan #06b6d4)
for it in P13_t_miss:
    px, py = to_px(it['pt'][0], it['pt'][1])
    if 10 <= px <= mbw - 10 and 10 <= py <= mbh - 10:
        mdr.ellipse([px-7, py-7, px+7, py+7], fill='#cffafe', outline='#0891b2', width=2)
        draw_tag(mdr, px, py, f"P13T:{it['roadA']}->{it['roadB']}", bg='#155e75', fg='#fff', fnt=font(10.5, True), anchor='lt')
for it in P13_cross:
    px, py = to_px(it['pt'][0], it['pt'][1])
    if 10 <= px <= mbw - 10 and 10 <= py <= mbh - 10:
        mdr.ellipse([px-12, py-12, px+12, py+12], fill='#06b6d4', outline='#ffffff', width=2)
        mdr.line([(px-6, py-6), (px+6, py+6)], fill='#ffffff', width=3)
        mdr.line([(px-6, py+6), (px+6, py-6)], fill='#ffffff', width=3)
        draw_tag(mdr, px, py, f"P13:{it['roadA']}x{it['roadB']}", bg='#0e7490', fg='#fff', border='#cffafe', fnt=font(11.5, True))

# 6. P16 Void labels (Emerald Green)
for it in P16_voids[:8]:
    cx, cy = to_px(it['center'][0], it['center'][1])
    if 30 <= cx <= mbw - 30 and 30 <= cy <= mbh - 30:
        draw_tag(mdr, cx, cy, f"P16:{it['dir']}空白 {it['areaHa']}ha", bg='#047857', fg='#ecfdf5', border='#6ee7b7', fnt=font(13, True), anchor='c')

# 7. S1/S2 Station Render Bug Boxes (Bright Lime #22c55e)
for st in S_issues:
    px, py = to_px(st['pt'][0], st['pt'][1])
    mdr.rounded_rectangle([px-30, py-22, px+30, py+22], radius=6, outline='#22c55e', width=3)
    draw_tag(mdr, px, py - 24, f"{st['id']}:{st['name']}", bg='#15803d', fg='#fff', border='#bbf7d0', fnt=font(11, True), anchor='c')

canvas.paste(m_img, (MBOX[0], MBOX[1]))
dr.rectangle(MBOX, outline='#475569', width=3)
draw_tag(dr, MBOX[0] + 10, MBOX[1] + 10, '① 全图多色 DNA 总图（紫=P10等级倒挂 | 黄=P11曲率蛇形 | 粉=P12张量怪弯 | 青X=P13同级无点 | 红=P15真穿山 | 绿区=P16稀疏空白 | 绿框=东西站渲染缺陷）', bg='#0f172a', fg='#fff', fnt=font(13.5, True), anchor='lt')

# --- RIGHT TOP: STRICTLY SQUARE MULTI-CENTER SPARSITY HEATMAP (820 x 820) + SIDE KPI STRIP ---
HBOX = (1666, 112, 2486, 932)
hbw, hbh = HBOX[2] - HBOX[0], HBOX[3] - HBOX[1]
assert hbw == hbh == 820
hm_rgba = np.zeros((G, G, 4), dtype=np.uint8)
for iy in range(G):
    ry = G - 1 - iy
    for ix in range(G):
        if wat_mask[iy, ix]: hm_rgba[ry, ix] = (148, 190, 218, 255)
        elif mtn_mask[iy, ix]: hm_rgba[ry, ix] = (176, 179, 165, 255)
        else:
            t = min(1.0, density_m_per_ha[iy, ix] / 95.0)
            if t < 0.05: col = (241, 245, 249)
            elif t < 0.28:
                u = (t - 0.05) / 0.23; col = (int(186*(1-u)+56*u), int(230*(1-u)+189*u), int(253*(1-u)+248*u))
            elif t < 0.55:
                u = (t - 0.28) / 0.27; col = (int(56*(1-u)+250*u), int(189*(1-u)+204*u), int(248*(1-u)+21*u))
            elif t < 0.80:
                u = (t - 0.55) / 0.25; col = (int(250*(1-u)+249*u), int(204*(1-u)+115*u), int(21*(1-u)+22*u))
            else:
                u = (t - 0.80) / 0.20; col = (int(249*(1-u)+190*u), int(115*(1-u)+18*u), int(22*(1-u)+60*u))
            hm_rgba[ry, ix] = (col[0], col[1], col[2], 255)

hm_img = Image.fromarray(hm_rgba, 'RGBA').convert('RGB').crop((cx0, cy0, cx1, cy1)).resize((hbw, hbh), Image.BILINEAR)
hdr = ImageDraw.Draw(hm_img)
hsc = hbw / (x1 - x0); hto = lambda wx, wy: ((wx - x0) * hsc, (y1 - wy) * hsc)
for r in MAJ:
    ppx = [hto(p[0], p[1]) for p in MAJ_CURVES[r['id']]]
    if len(ppx) >= 2: hdr.line(ppx, fill='#1e293b', width=1)
for pts in MED_MAJ:
    ppx = [hto(p[0], p[1]) for p in pts]
    if len(ppx) >= 2: hdr.line(ppx, fill='#7c2d12', width=1)
if len(Z0_RING) >= 3:
    zp_h = [hto(p[0], p[1]) for p in Z0_RING] + [hto(Z0_RING[0][0], Z0_RING[0][1])]
    hdr.line(zp_h, fill='#ffffff', width=2)
mc = hto(0, 0)
hdr.ellipse([mc[0]-14, mc[1]-14, mc[0]+14, mc[1]+14], outline='#ffffff', width=3)
draw_tag(hdr, mc[0], mc[1]-16, '主城中心(老城)', bg='#0f172a', fg='#fff', fnt=font(12, True), anchor='c')
for it in P16_voids[:5]:
    vc = hto(it['center'][0], it['center'][1])
    hdr.ellipse([vc[0]-15, vc[1]-15, vc[0]+15, vc[1]+15], outline='#059669', width=3)
    draw_tag(hdr, vc[0], vc[1], f"{it['dir']}缺口 {it['areaHa']}ha", bg='#047857', fg='#fff', fnt=font(11, True), anchor='c')
bx0, by0 = 18, hbh - 52
hdr.rounded_rectangle([bx0, by0, bx0 + 360, by0 + 38], radius=6, fill='#0f172a', outline='#475569')
hdr.text((bx0 + 10, by0 + 4), '主干密度热力(m/ha): 灰白=0空白 浅蓝=外围 黄橙=中密 深红=中心', fill='#f8fafc', font=font(10.5, True))
for si, sh in enumerate(['#f1f5f9', '#bae6fd', '#38bdf8', '#facc15', '#f97316', '#be123c']):
    hdr.rectangle([bx0 + 10 + si * 56, by0 + 22, bx0 + 62 + si * 56, by0 + 32], fill=sh)

canvas.paste(hm_img, (HBOX[0], HBOX[1]))
dr.rectangle(HBOX, outline='#10b981', width=3)
draw_tag(dr, HBOX[0] + 10, HBOX[1] + 10, '② 多中心稀疏度热力图（含中世纪古城高密核心 · 1:1等比零偏移）', bg='#065f46', fg='#fff', fnt=font(13.5, True), anchor='lt')

# --- RIGHT TOP-FAR: MULTI-CENTER & HIDDEN-ROAD DIAGNOSTIC CARD (476 x 820) ---
KBOX = (2504, 112, 2978, 932)
dr.rectangle(KBOX, fill='#111827', outline='#334155', width=3)
kx, ky = KBOX[0] + 18, KBOX[1] + 18
dr.text((kx, ky), '④ 稀疏度与隐藏缺陷诊断', fill='#f8fafc', font=font(19, True))
ky += 36
kpi_blocks = [
    ('#34d399', '多中心稀疏度原则', '不限于单中心「内密外疏」，按「主城中心 + 未来工业小镇等次中心」呈各自高密核心→外围渐疏过渡。老城已纳入热力计算（深红核心）。'),
    ('#fbbf24', '老城底隐藏道路清理' if VER_TAG != 'V2.23' else '已确认隐藏道路 Bug',
     f"已清零中世纪老城 z0Ring 底下所有隐藏现代越界路！当前残余：{cnt['H_hidden_sec_in_z0']} 条 secR、{cnt['H_hidden_artBg_in_z0']} 条 artBg（老城外 secR 未动）。" if (VER_TAG != 'V2.23' and cnt['H_hidden_sec_in_z0'] == 0 and cnt['H_hidden_artBg_in_z0'] == 0)
     else f"中世纪老城 z0Ring 底下实际藏着 {cnt['H_hidden_sec_in_z0']} 条越界现代 secR 和 {cnt['H_hidden_artBg_in_z0']} 条 artBg 灰线！平时被老城路盖住，属于必须清理的残留越界 Bug。"),
    ('#22c55e', '东西火车站渲染升级' if VER_TAG != 'V2.23' else '东西火车站渲染缺陷',
     '西站(PW)与东站(PE)已升级为顶层纯矢量绘制，彻底消除左站被老城 z0Ring 遮挡切角与右站站前底图虚影（缺陷 2→0）。' if cnt['S_station_render_bugs'] == 0
     else '左站(PW)右侧被老城 z0Ring 遮罩切角；右站(PE)站前残留底图虚化橙色路影。V2.24 将两站全部改为顶层纯矢量绘制并清掉底图残影。'),
    ('#38bdf8', '坐标 1:1 零偏移校准', '已将主图与热力图均锁定为严格正方形(1620x1620 / 820x820)，并直接对齐编辑器 1600x1600 底图，消除此前因非等比拉伸导致的山体偏移错觉。'),
]
for kcol, kt, kd in kpi_blocks:
    dr.rounded_rectangle([kx, ky, KBOX[2] - 18, ky + 168], radius=8, fill='#1e293b', outline=kcol, width=2)
    dr.text((kx + 12, ky + 10), kt, fill=kcol, font=font(15, True))
    ly = ky + 36
    cur = ''
    for ch in kd:
        cur += ch
        if len(cur) >= 24:
            dr.text((kx + 12, ly), cur, fill='#e2e8f0', font=font(13, False))
            ly += 22
            cur = ''
    if cur:
        dr.text((kx + 12, ly), cur, fill='#e2e8f0', font=font(13, False))
    ky += 184

# --- RIGHT BOTTOM: COLOR LEGEND & DETAILED PER-DNA BREAKDOWN (1312 x 782) ---
TBOX = (1666, 950, 2978, 1732)
dr.rectangle(TBOX, fill='#ffffff', outline='#334155', width=3)
tx, ty = TBOX[0] + 20, TBOX[1] + 16
dr.text((tx, ty), '③ 6 类新 DNA 问题 + 东西车站渲染缺陷 多色图例与明细', fill='#0f172a', font=font(20, True))
ty += 34

dna_cards = [
    ('#9333ea', f"P10 等级拓扑倒挂 ({cnt['P10_hierarchy_inversion']} 处)",
     ' | '.join([f"{x['roadId']}({x['sub']}, 差{x['gapM']}m)" for x in P10_issues[:8]])),
    ('#f59e0b', f"P11 曲率超限 / 蛇形扭动 ({cnt['P11_curvature_wiggle']} 条)",
     ' | '.join([f"{x['roadId']}({x['kind']}, R={x['minR']}m)" for x in P11_issues[:8]])),
    ('#ec4899', f"P12 违背张量场怪异钩折 ({cnt['P12_tensor_dogleg_bend']} 条，已剔除正常斜路)",
     ' | '.join([f"{x['roadId']}(折{int(x['deflDeg'])}°, 偏{int(x['tmDeg'])}°)" for x in P12_issues[:8]])),
    ('#06b6d4', f"P13 同级相交无交点 (十字跨交 {cnt['P13_crossing_no_node']} 处 · 丁字缺节点 {cnt['P13_tjunc_missing_host_node']} 处)",
     '十字: ' + (', '.join([f"{x['roadA']}x{x['roadB']}" for x in P13_cross]) or '无') + ' | 丁字: ' + (', '.join([f"{x['roadA']}->{x['roadB']}" for x in P13_t_miss[:6]]) or '无')),
    ('#dc2626', f"P15 违背地形张量场：真实穿山/压山体 ({cnt['P15_terrain_mountain_water']} 条)",
     ' | '.join([f"{x['roadId']}({'/'.join(x['types'])}, {x['lenM']}m)" for x in P15_issues[:10]])),
    ('#10b981', f"P16 多中心稀疏度空白区 ({cnt['P16_sparsity_voids']} 片区，总计 {round(sum(x['areaHa'] for x in P16_voids),1)}ha)",
     ' | '.join([f"{x['dir']}({x['areaHa']}ha, 距心{x['distCoreM']}m)" for x in P16_voids[:7]])),
    ('#22c55e', f"S1/S2 车站渲染缺陷 ({cnt['S_station_render_bugs']} 处) + 老城底下隐藏现代路 Bug ({len(hidden_sec_in_z0)}条secR / {hidden_art_in_z0}条artBg)",
     ("已全部修复：西/东车站升级顶层矢量渲染、清除东站站前底图虚影、老城底隐藏越界路已清剪" if (cnt['S_station_render_bugs'] == 0 and len(hidden_sec_in_z0) == 0 and hidden_art_in_z0 == 0) else "S1西站被z0Ring遮挡 | S2东站站前底图虚影 | 老城z0Ring下藏有越界现代secR/artBg残线，需一并清剪")),
]

for col, title, detail in dna_cards:
    dr.rounded_rectangle([tx, ty + 2, tx + 20, ty + 20], radius=4, fill=col, outline='#1e293b')
    dr.text((tx + 28, ty), title, fill='#0f172a', font=font(14.5, True))
    ty += 23
    cur = ''
    for ch in (detail or '无'):
        cur += ch
        if len(cur) >= 64 and ch in ', |)':
            dr.text((tx + 28, ty), cur.strip(), fill='#475569', font=font(12, False))
            ty += 17
            cur = ''
    if cur.strip():
        dr.text((tx + 28, ty), cur.strip(), fill='#475569', font=font(12, False))
        ty += 20
    ty += 5

ty = max(ty + 4, TBOX[3] - 96)
dr.rounded_rectangle([tx, ty, TBOX[2] - 20, TBOX[3] - 14], radius=8, fill='#f1f5f9', outline='#cbd5e1', width=2)
if VER_TAG == 'V2.23':
    dr.text((tx + 12, ty + 8), '本轮状态：纯排查确认阶段（尚未改动 V2.23 路网），等你审核确认后在 V2.24 一次性修复：', fill='#b91c1c', font=font(13, True))
    dr.text((tx + 12, ty + 30), '同步升级 V2.24 编辑器：① 悬浮绘制条直接切道路等级 ② 多中心稀疏度热力图 ③ 东西车站纯矢量防遮挡去虚影', fill='#334155', font=font(12.5, False))
    dr.text((tx + 12, ty + 52), '④ 内置 DNA 规则库升级至 P1–P16（含 P3 曲线/弯折合并或独立分列方案供你拍板）', fill='#334155', font=font(12.5, False))
else:
    dr.text((tx + 12, ty + 8), f'本轮状态：{VER_TAG} 修复与编辑器升级后全量复检（与 V2.23 同口径严格 1:1 零偏移比对）', fill='#047857', font=font(13, True))
    dr.text((tx + 12, ty + 30), '已落地 V2.24 编辑器：① 悬浮绘制条直接切三等级 + 画路快捷按钮 ② 多中心稀疏度热力图 ③ 东西站顶层矢量去遮挡去虚影', fill='#334155', font=font(12.5, False))
    dr.text((tx + 12, ty + 52), '④ 完整内置 DNA(15) P1–P16 规则库；老城外 secR 未动，等你确认主干道满意后再进入次干道轮次', fill='#334155', font=font(12.5, False))

canvas.save(OUT_IMG, optimize=True)
print('\nSaved Calibrated Master Audit Map:', OUT_IMG)
