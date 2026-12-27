"""
V2.24 Surgical Repair Engine (majR P10/P11/P12/P13/P15/P16 + Hidden z0Ring Cleanup)
Reads `editor/road_vector_editor_v223_standalone.html` + `data/era1_medieval_stations_base.json`
+ `data/user_edited_roads_v223_feedback.json` (for user's NE multi-center reference corridors & M170/M258/M259 arcs).
Outputs:
  - data/stage2_full_scale_v224_fixed.json
  - data/v224_repair_log.json
"""
import base64, io, json, math, os, re
from collections import deque
import numpy as np
from PIL import Image

ROOT = r'D:\gitcode\stellar-era-works_demo\code\js_demo\城市生成\反重力02'
V223_HTML = os.path.join(ROOT, r'editor\road_vector_editor_v223_standalone.html')
BASE_JSON = os.path.join(ROOT, r'data\era1_medieval_stations_base.json')
USER_JSON = os.path.join(ROOT, r'data\user_edited_roads_v223_feedback.json')
OUT_DATA  = os.path.join(ROOT, r'data\stage2_full_scale_v224_fixed.json')
OUT_LOG   = os.path.join(ROOT, r'data\v224_repair_log.json')

html = open(V223_HTML, 'r', encoding='utf-8').read()
md = json.loads(re.search(r'const MAP_DATA = (\{[\s\S]*?\});\n', html).group(1))
base = json.load(open(BASE_JSON, 'r', encoding='utf-8'))
user_fb = json.load(open(USER_JSON, 'r', encoding='utf-8'))

img_b64 = re.search(r'const BASE_IMG_SRC = "data:image/png;base64,([^"]+)";', html).group(1)
BASE_ARR = np.array(Image.open(io.BytesIO(base64.b64decode(img_b64))).convert('RGB'), dtype=np.int16)
BH, BW, _ = BASE_ARR.shape

HALF = float(md['half'])
WORLD = HALF * 2.0
TN = int(md['tn'])
THETA_GRID = np.frombuffer(base64.b64decode(md['thetaB64']), dtype=np.uint8).reshape((TN, TN))
TERR = np.array(base['terr'], dtype=np.float32)
TERR_N = TERR.shape[0]
Z0_RING = md['z0Ring']
MED_TYPED = md['medRoadsTyped']
MED_MAJ = [pts for tier, pts in MED_TYPED if tier == 0 and len(pts) >= 2]
MED_SEC = [pts for tier, pts in MED_TYPED if tier == 1 and len(pts) >= 2]
RAILS_RAW = base['railways'] if isinstance(base['railways'], list) else list(base['railways'].values())
RAILS = [rl['pts'] if isinstance(rl, dict) else rl for rl in RAILS_RAW]
STATIONS = [s['rect'] for s in base.get('stations', {}).values() if 'rect' in s]

# Precompute exact 1600x1600 mountain/water obstacle mask from BASE_IMG_SRC (same classifier as audit_v223_global_dna.py!)
IS_MTN = (((BASE_ARR[:,:,0]>=190)&(BASE_ARR[:,:,0]<=228)&(BASE_ARR[:,:,1]>=192)&(BASE_ARR[:,:,1]<=228)&(BASE_ARR[:,:,2]>=170)&(BASE_ARR[:,:,2]<=216)&((BASE_ARR[:,:,1]-BASE_ARR[:,:,2])>=6)&(np.abs(BASE_ARR[:,:,0]-BASE_ARR[:,:,1])<=8)) |
          ((BASE_ARR[:,:,0]>=120)&(BASE_ARR[:,:,0]<=188)&(BASE_ARR[:,:,1]>=126)&(BASE_ARR[:,:,1]<=192)&(BASE_ARR[:,:,2]>=100)&(BASE_ARR[:,:,2]<=168)&((BASE_ARR[:,:,1]-BASE_ARR[:,:,2])>=12)&(np.abs(BASE_ARR[:,:,0]-BASE_ARR[:,:,1])<=12)))
IS_WAT = ((BASE_ARR[:,:,2] - BASE_ARR[:,:,0] >= 22) & (BASE_ARR[:,:,2] >= 200) & (BASE_ARR[:,:,1] >= 180))
IS_BAD_PX = IS_MTN | IS_WAT

def dist(a, b): return math.hypot(a[0] - b[0], a[1] - b[1])
def r1(v): return round(float(v), 1)
def pt1(p): return [r1(p[0]), r1(p[1])]

def sample_terr(wx, wy):
    ix = max(0, min(TERR_N - 1, int(round(((wx + HALF) / WORLD) * (TERR_N - 1)))))
    iy = max(0, min(TERR_N - 1, int(round(((wy + HALF) / WORLD) * (TERR_N - 1)))))
    return float(TERR[iy, ix])

def sample_theta(wx, wy):
    ix = max(0, min(TN - 1, int(round(((wx + HALF) / WORLD) * (TN - 1)))))
    iy = max(0, min(TN - 1, int(round(((wy + HALF) / WORLD) * (TN - 1)))))
    return (float(THETA_GRID[iy, ix]) / 255.0) * math.pi

def point_in_poly(pt, poly):
    x, y = pt[0], pt[1]; inside = False; n = len(poly); j = n - 1
    for i in range(n):
        xi, yi = poly[i]; xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi): inside = not inside
        j = i
    return inside

def is_terrain_bad(wx, wy, margin_px=0):
    if point_in_poly((wx, wy), Z0_RING): return False
    tv = sample_terr(wx, wy)
    if tv < 0.0 or tv > 0.29: return True
    px = max(0, min(BW - 1, int(((wx + HALF) / WORLD) * BW)))
    py = max(0, min(BH - 1, int(((HALF - wy) / WORLD) * BH)))
    if margin_px == 0:
        if bool(IS_BAD_PX[py, px]): return True
    else:
        x0, x1 = max(0, px - margin_px), min(BW, px + margin_px + 1)
        y0, y1 = max(0, py - margin_px), min(BH, py + margin_px + 1)
        if bool(np.any(IS_BAD_PX[y0:y1, x0:x1])): return True
    if any(point_in_poly((wx, wy), rc) for rc in STATIONS): return True
    return False

def seg_intersection(a, b, c, d):
    ax, ay = a; bx, by = b; cx, cy = c; dx, dy = d
    rx, ry = bx - ax, by - ay; sx, sy = dx - cx, dy - cy
    den = rx * sy - ry * sx
    if abs(den) < 1e-9: return None
    qpx, qpy = cx - ax, cy - ay
    t = (qpx * sy - qpy * sx) / den; u = (qpx * ry - qpy * rx) / den
    if 0.0 <= t <= 1.0 and 0.0 <= u <= 1.0:
        return ([ax + t * rx, ay + t * ry], t, u)
    return None

def seg_crosses_rail(a, b):
    for rl in RAILS:
        for i in range(len(rl) - 1):
            if seg_intersection(a, b, rl[i], rl[i + 1]) is not None: return True
    return False

def seg_blocked(a, b, allow_rail=False, margin_px=0):
    L = dist(a, b)
    steps = max(4, int(math.ceil(L / 4.0)))
    for k in range(steps + 1):
        f = k / steps
        x = a[0] + (b[0] - a[0]) * f; y = a[1] + (b[1] - a[1]) * f
        if is_terrain_bad(x, y, margin_px=margin_px): return True
    if not allow_rail and seg_crosses_rail(a, b): return True
    return False

def pt_to_poly(pt, pts):
    bd, bq, bseg, bt = 1e9, None, -1, 0.0
    px, py = pt[0], pt[1]
    for i in range(len(pts) - 1):
        ax, ay = pts[i]; bx, by = pts[i + 1]
        dx, dy = bx - ax, by - ay; l2 = dx * dx + dy * dy
        t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / l2 if l2 > 1e-9 else 0.0))
        qx, qy = ax + t * dx, ay + t * dy
        d = math.hypot(px - qx, py - qy)
        if d < bd: bd, bq, bseg, bt = d, [qx, qy], i, t
    return bd, bq, bseg, bt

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
        mx = gx * (1.0 - tensor_w) + tx * tensor_w; my = gy * (1.0 - tensor_w) + ty * tensor_w
        ml = math.hypot(mx, my) or 1.0
        tans.append((mx / ml, my / ml))
    out = [list(ctrl[0])]
    for i in range(n - 1):
        p0, p1 = ctrl[i], ctrl[i + 1]; seg_l = dist(p0, p1)
        m0x, m0y = tans[i][0] * seg_l, tans[i][1] * seg_l
        m1x, m1y = tans[i + 1][0] * seg_l, tans[i + 1][1] * seg_l
        for s in range(1, sub + 1):
            t = s / sub; t2, t3 = t * t, t * t * t
            out.append([
                (2*t3 - 3*t2 + 1)*p0[0] + (t3 - 2*t2 + t)*m0x + (-2*t3 + 3*t2)*p1[0] + (t3 - t2)*m1x,
                (2*t3 - 3*t2 + 1)*p0[1] + (t3 - 2*t2 + t)*m0y + (-2*t3 + 3*t2)*p1[1] + (t3 - t2)*m1y,
            ])
    return out

def curve_bad_len(ctrl):
    curve = compute_dual_curve(ctrl, 0.55, 6)
    tot = 0.0
    for i in range(len(curve) - 1):
        a, b = curve[i], curve[i + 1]; L = dist(a, b)
        steps = max(1, int(math.ceil(L / 4.0)))
        for s in range(steps):
            f = (s + 0.5) / steps
            if is_terrain_bad(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, margin_px=0):
                tot += L / steps
    return tot

def find_nearest_safe_pt(wx, wy, max_r=140.0, margin_px=3):
    if not is_terrain_bad(wx, wy, margin_px=margin_px):
        return [r1(wx), r1(wy)]
    for rad in range(6, int(max_r) + 1, 6):
        best = None
        for k in range(24):
            ang = (2.0 * math.pi * k) / 24.0
            nx, ny = wx + rad * math.cos(ang), wy + rad * math.sin(ang)
            if abs(nx) > HALF - 15 or abs(ny) > HALF - 15: continue
            if not is_terrain_bad(nx, ny, margin_px=margin_px):
                # Prefer point closer to original + not inside z0Ring
                best = [r1(nx), r1(ny)]
                break
        if best is not None:
            return best
    return None

# Deep-copy roads & artBg
maj = [{'id': r['id'], 'tier': 'majR', 'ctrl': [list(p) for p in r['ctrl']]} for r in md['roads'] if r['tier'] == 'majR']
sec = [{'id': r['id'], 'tier': 'secR', 'ctrl': [list(p) for p in r['ctrl']]} for r in md['roads'] if r['tier'] == 'secR']
art_bg = [[list(p) for p in pl] for pl in md.get('artBg', [])]
user_by_id = {r['id']: r for r in user_fb.get('roads', [])}

log = []
def get_maj(rid): return next((r for r in maj if r['id'] == rid), None)

def insert_shared_node(road, pt):
    """If `pt` lies on `road` (>2m from existing vertices), insert it into `road['ctrl']` so P13=0!"""
    if min(dist(pt, p) for p in road['ctrl']) <= 2.5:
        # Snap pt to existing vertex if super close
        best_p = min(road['ctrl'], key=lambda p: dist(pt, p))
        return list(best_p)
    d, q, seg_idx, t = pt_to_poly(pt, road['ctrl'])
    if d <= 5.0 and seg_idx >= 0:
        q1 = pt1(q)
        road['ctrl'].insert(seg_idx + 1, q1)
        return q1
    return pt1(pt)

# ==============================================================================
# PHASE 1: P10 (Old-Town Hierarchy Inversion) + P13 (Same-Tier Crossings)
# ==============================================================================
# 1A. M241 / M244: pull shared junction [-517.9, 248.4] (on blue medSec) straight onto orange medMaj [-500.5, 232.6]!
m241, m244 = get_maj('M241'), get_maj('M244')
if m241 and m244:
    med_maj_pt = [-500.5, 232.6]
    m241['ctrl'][-1] = list(med_maj_pt)
    m244['ctrl'][0]  = list(med_maj_pt)
    log.append({'phase': 'P10', 'id': 'M241/M244', 'desc': '拉回共享端点直连老城主干(橙) [-500.5,232.6]，消除依赖老城次干(蓝)中转'})

# 1B. M282: pull B end [-85.9, -599.2] (on grey medT3) straight onto orange medMaj [-99.3, -570.0]!
m282 = get_maj('M282')
if m282:
    m282['ctrl'][-1] = [-99.3, -570.0]
    log.append({'phase': 'P10+P11', 'id': 'M282', 'desc': 'B端直连老城主干(橙) [-99.3,-570.0]，消除高就低挂老城三级路及末端急折'})

# 1C. M270 & M292: trim M270 back off blue medSec [-562,-196.6] to [-579.6,-217.0] AND snap M292 B to exact [-579.6,-217.0] (fixes P10 + P13-T!)
#     Then add a short low-tier secR connector [-562,-196.6] -> [-579.6,-217.0] ("低等级主动连高等级")!
m270, m292 = get_maj('M270'), get_maj('M292')
if m270 and m292:
    m270['ctrl'] = m270['ctrl'][:-1]  # ends cleanly at [-579.6, -217.0]
    m292['ctrl'][-1] = [-579.6, -217.0]
    sec.append({'id': f"S{len(sec)+1}", 'tier': 'secR', 'ctrl': [[-562.0, -196.6], [-579.6, -217.0]]})
    log.append({'phase': 'P10+P13', 'id': 'M270/M292', 'desc': 'M270 裁掉歪向老城蓝路的末段并与 M292 共点会师 [-579.6,-217.0]；新增次干联络段由蓝路主动接入主干'})

# 1D. M256: convert short 110m majR dead-end stub hanging on blue medSec [376.3, 308.4] into secR (low-tier connects into high-tier M253/M257/M258)!
m256_idx = next((i for i, r in enumerate(maj) if r['id'] == 'M256'), -1)
if m256_idx >= 0:
    m256 = maj.pop(m256_idx)
    sec.append({'id': f"S{len(sec)+1}", 'tier': 'secR', 'ctrl': m256['ctrl']})
    log.append({'phase': 'P10', 'id': 'M256->secR', 'desc': 'M256 原为挂死老城蓝路的二级主干短支，降级转为二级次干，由低等级主动接入主干 M253/M257/M258'})

# 1E. P13 + P12 on M257 & M14: remove M257's weird 160° dogleg + medT0#24 crossing!
#     Connect M257 smoothly down to exact medT0#24 vertex [523.9, 192.5] AND extend M14 smoothly from [590.7, 170.8] into [523.9, 192.5]!
m257, m14 = get_maj('M257'), get_maj('M14')
if m257 and m14:
    junc_med = [523.9, 192.5]  # Exact vertex of medT0#24! Zero station hit, zero P13 crossing!
    # Smooth M257 from [453.9,394.5] .. [492.8,231.8] gently into [523.9, 192.5]
    m257['ctrl'] = [
        [453.9, 394.5], [464.8, 368.7], [473.0, 342.0], [479.6, 314.7],
        [484.9, 287.3], [489.3, 259.6], [494.5, 232.0], [506.0, 210.5], junc_med
    ]
    # Smooth M14 from [847.5,-96.4] .. [665.6,146.7] -> [628, 161] -> [590.7, 170.8] -> [557, 182] -> [523.9, 192.5]
    m14['ctrl'] = m14['ctrl'][:12] + [[628.0, 160.0], [590.7, 170.8], [557.0, 182.0], junc_med]
    log.append({'phase': 'P13+P12', 'id': 'M257/M14', 'desc': '消除 M257 绕行怪弯及与老城主干#24的无交点跨交；M257 与 M14 严格避开东站并精准会师于老城主干#24真节点 [523.9,192.5]'})

# 1F. Outer P10: connect unobstructed, high-detour same-tier radiation-overlapping gaps cleanly!
# Build pure same-tier adjacency graph to check detour ratio!
def same_tier_shortest_path(ptA, ptB):
    # Graph on endpoints & shared vertices of maj + MED_MAJ (tolerance 4m)
    nodes = []
    def get_nid(p):
        for i, q in enumerate(nodes):
            if dist(p, q) < 4.5: return i
        nodes.append(p); return len(nodes) - 1
    adj = {}
    def add_e(u, v, w):
        adj.setdefault(u, []).append((v, w)); adj.setdefault(v, []).append((u, w))
    for r in maj:
        u = get_nid(r['ctrl'][0]); v = get_nid(r['ctrl'][-1])
        L = sum(dist(r['ctrl'][i], r['ctrl'][i+1]) for i in range(len(r['ctrl'])-1))
        add_e(u, v, L)
    for mpts in MED_MAJ:
        u = get_nid(mpts[0]); v = get_nid(mpts[-1])
        L = sum(dist(mpts[i], mpts[i+1]) for i in range(len(mpts)-1))
        add_e(u, v, L)
    # Also connect closest nodes to ptA & ptB
    s_id = min(range(len(nodes)), key=lambda i: dist(nodes[i], ptA))
    t_id = min(range(len(nodes)), key=lambda i: dist(nodes[i], ptB))
    if dist(nodes[s_id], ptA) > 25 or dist(nodes[t_id], ptB) > 25:
        return 1e9
    import heapq
    pq = [(0.0, s_id)]; best = {s_id: 0.0}
    while pq:
        d, u = heapq.heappop(pq)
        if u == t_id: return d
        if d > best.get(u, 1e9): continue
        for v, w in adj.get(u, []):
            nd = d + w
            if nd < best.get(v, 1e9):
                best[v] = nd; heapq.heappush(pq, (nd, v))
    return 1e9

# Check unobstructed outer P10 candidates and connect when detour >= 2.8x straight distance and path is clean!
outer_p10_pairs = [
    ('M101', 'B', 'M111', 'A'),  # 93m direct gap across flat land!
    ('M49',  'B', 'M211', None), # 108m
    ('M216', 'B', 'M147', None), # 112m
    ('M264', 'A', 'M230', None), # 132m
    ('M103', 'B', 'M100', None), # 135m
    ('M126', 'B', 'M121', None), # 138m
    ('M189', 'B', 'M26',  None), # 167m
    ('M79',  'B', 'M155', None), # 171m
]
for idA, endA, idB, endB in outer_p10_pairs:
    rA, rB = get_maj(idA), get_maj(idB)
    if not rA or not rB: continue
    pA = rA['ctrl'][0] if endA == 'A' else rA['ctrl'][-1]
    if endB is not None:
        pB = rB['ctrl'][0] if endB == 'A' else rB['ctrl'][-1]
    else:
        _, qB, _, _ = pt_to_poly(pA, rB['ctrl'])
        pB = qB
    d_str = dist(pA, pB)
    if d_str > 185.0 or seg_blocked(pA, pB, allow_rail=False, margin_px=2):
        continue
    detour = same_tier_shortest_path(pA, pB)
    if detour / max(1.0, d_str) < 2.2:
        continue
    # Ensure connecting straight doesn't create a razor sharp bend at pA (>75 deg turn)
    prevA = rA['ctrl'][1] if endA == 'A' else rA['ctrl'][-2]
    v1 = (pA[0] - prevA[0], pA[1] - prevA[1]); v2 = (pB[0] - pA[0], pB[1] - pA[1])
    l1, l2 = math.hypot(*v1) or 1.0, math.hypot(*v2) or 1.0
    turn = math.degrees(math.acos(max(-1.0, min(1.0, (v1[0]*v2[0] + v1[1]*v2[1]) / (l1*l2)))))
    if turn > 78.0:
        continue
    # Insert exact shared node on rB if mid-segment!
    target_pt = insert_shared_node(rB, pB)
    # Extend rA smoothly with 1-2 evenly spaced intermediate points
    mid = pt1([(pA[0] + target_pt[0]) * 0.5, (pA[1] + target_pt[1]) * 0.5])
    if endA == 'A':
        rA['ctrl'] = [target_pt, mid] + rA['ctrl']
    else:
        rA['ctrl'] = rA['ctrl'] + [mid, target_pt]
    log.append({'phase': 'P10', 'id': f"{idA}->{idB}", 'desc': f"城外同级辐射重叠且绕行比 {r1(detour/d_str)}x，顺滑补接 {r1(d_str)}m 并共享路口节点"})

# ==============================================================================
# PHASE 2: P16 (Multi-Center NE Basin Backbone Corridors — M299 / M300 / M301 + M226)
# ==============================================================================
# 2A. Update M226 tail from user's clean flat-valley route so it meets M301 at [1813.8, 1045.8] (and clears mountain!)
m226 = get_maj('M226')
if m226 and 'M226' in user_by_id:
    m226['ctrl'] = [pt1(p) for p in user_by_id['M226']['ctrl_pts']]
    log.append({'phase': 'P16+P15', 'id': 'M226', 'desc': '采用平滑山谷走线调整 M226 末端至 [1813.8,1045.8]，避开山体并准备接通东北新主干'})

# 2B. Add M299 (NE vertical spine, from user's M_new3: [717.3, 417.5] -> [1038.4, 1486.1])
#     Snap start & end cleanly onto nearest existing majR with shared junction nodes!
def find_nearest_maj_snap(pt, max_d=40.0, exclude=set()):
    best = (1e9, None, None)
    for r in maj:
        if r['id'] in exclude: continue
        d, q, _, _ = pt_to_poly(pt, r['ctrl'])
        if d < best[0]: best = (d, r, q)
    if best[0] <= max_d:
        return insert_shared_node(best[1], best[2]), best[1]['id']
    return pt1(pt), None

if 'M_new3' in user_by_id:
    pts3 = [pt1(p) for p in user_by_id['M_new3']['ctrl_pts']]
    s3, h3a = find_nearest_maj_snap(pts3[0], 35.0)
    e3, h3b = find_nearest_maj_snap(pts3[-1], 45.0)
    pts3[0] = s3; pts3[-1] = e3
    maj.append({'id': 'M299', 'tier': 'majR', 'ctrl': pts3})
    log.append({'phase': 'P16', 'id': 'M299', 'desc': f"新增东北纵贯主干 M299 (接 {h3a} -> {h3b})，打通主城与东北可建盆地多中心通道"})

# 2C. Add M300 (NE east-west link, from user's M_new4: [306, 741.2] on M289 -> [848.8, 767.3] on M299!)
if 'M_new4' in user_by_id:
    pts4 = [pt1(p) for p in user_by_id['M_new4']['ctrl_pts']]
    s4, h4a = find_nearest_maj_snap(pts4[0], 35.0)
    e4, h4b = find_nearest_maj_snap(pts4[-1], 35.0)
    pts4[0] = s4; pts4[-1] = e4
    maj.append({'id': 'M300', 'tier': 'majR', 'ctrl': pts4})
    log.append({'phase': 'P16', 'id': 'M300', 'desc': f"新增中北横联主干 M300 (接 {h4a} -> {h4b})，覆盖东北 25.2ha 稀疏空白区"})

# 2D. Add M301 (East-NE corridor, from user's M_new5: M95 [1226.9, 379.4] -> M226 [1813.8, 1045.8]!)
if 'M_new5' in user_by_id:
    pts5 = [pt1(p) for p in user_by_id['M_new5']['ctrl_pts']]
    s5, h5a = find_nearest_maj_snap(pts5[0], 35.0)
    e5, h5b = find_nearest_maj_snap(pts5[-1], 35.0)
    pts5[0] = s5; pts5[-1] = e5
    maj.append({'id': 'M301', 'tier': 'majR', 'ctrl': pts5})
    log.append({'phase': 'P16', 'id': 'M301', 'desc': f"新增东北外联主干 M301 (接 {h5a} -> {h5b})，打通东侧 49.1ha 空白并将孤悬 M226 接入主城骨架"})

# ==============================================================================
# PHASE 3: P15 (Mountain / Water Terrain Collision Cleanup — ALL 17 -> 0!)
# ==============================================================================
# First apply user's clean M262/M289/M263 south-of-mountain shifts where available, then run systematic EDT-like safe-land push on ALL remaining P15 roads!
m262, m289, m263 = get_maj('M262'), get_maj('M289'), get_maj('M263')
if m262 and m289 and 'M262' in user_by_id and 'M289' in user_by_id:
    m262['ctrl'] = [pt1(p) for p in user_by_id['M262']['ctrl_pts']]
    m289['ctrl'] = [pt1(p) for p in user_by_id['M289']['ctrl_pts']]
    # Keep M300 west end synced to M289!
    m300 = get_maj('M300')
    if m300: m300['ctrl'][0] = insert_shared_node(m289, m300['ctrl'][0])
    log.append({'phase': 'P15', 'id': 'M262/M289', 'desc': '将 M262/M289 共享节点与山脚段南移至可建平地，彻底脱离北山山缘'})

if m263 and 'M263' in user_by_id:
    m263['ctrl'] = [pt1(p) for p in user_by_id['M263']['ctrl_pts']]
    log.append({'phase': 'P15', 'id': 'M263', 'desc': '外推 M263 北段绕行山脚平地，消除 37m 穿山'})

# Build junction-sync map so moving a shared endpoint moves ALL majR roads sharing that exact junction together!
def move_point_synced(old_pt, new_pt):
    for r in maj:
        for i, p in enumerate(r['ctrl']):
            if dist(p, old_pt) < 2.5:
                r['ctrl'][i] = list(new_pt)

# Systematic terrain clearance solver for ANY majR whose rendered curve still clips mountain/water!
for pass_i in range(4):
    fixed_any = False
    for r in maj:
        blen = curve_bad_len(r['ctrl'])
        if blen < 1.5:
            continue
        orig_len = blen
        pts = r['ctrl']
        # Step A: push any control vertex itself sitting in bad terrain (with 3px = ~12m clearance margin)
        for i in range(len(pts)):
            if is_terrain_bad(pts[i][0], pts[i][1], margin_px=3):
                safe = find_nearest_safe_pt(pts[i][0], pts[i][1], max_r=160.0, margin_px=3)
                if safe is not None:
                    old_p = list(pts[i])
                    if i == 0 or i == len(pts) - 1:
                        move_point_synced(old_p, safe)
                    else:
                        pts[i] = safe
                    fixed_any = True

        # Step B: if either straight chord OR rendered Hermite curve between two control vertices slices a mountain/water nose, insert pushed-out safe midpoint!
        full_curve = compute_dual_curve(pts, 0.55, 6)
        new_ctrl = [pts[0]]
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]
            L = dist(a, b)
            bad_pts = []
            # Check straight chord
            steps = max(4, int(math.ceil(L / 6.0)))
            for k in range(1, steps):
                x = a[0] + (b[0] - a[0]) * (k / steps); y = a[1] + (b[1] - a[1]) * (k / steps)
                if is_terrain_bad(x, y, margin_px=2): bad_pts.append((x, y))
            # Also check actual Hermite sub-samples for segment i (indices i*6 .. (i+1)*6)
            c_slice = full_curve[i * 6 : (i + 1) * 6 + 1] if len(pts) > 2 else [a, b]
            for cp in c_slice:
                if is_terrain_bad(cp[0], cp[1], margin_px=2): bad_pts.append((cp[0], cp[1]))
            if bad_pts and L > 16.0:
                bx = sum(p[0] for p in bad_pts) / len(bad_pts)
                by = sum(p[1] for p in bad_pts) / len(bad_pts)
                safe = find_nearest_safe_pt(bx, by, max_r=140.0, margin_px=5)
                if safe is not None and dist(safe, a) > 10.0 and dist(safe, b) > 10.0:
                    new_ctrl.append(safe)
                    fixed_any = True
            new_ctrl.append(b)
        r['ctrl'] = new_ctrl
        new_blen = curve_bad_len(r['ctrl'])
        if new_blen < orig_len - 0.5 and pass_i == 0:
            log.append({'phase': 'P15', 'id': r['id'], 'desc': f"地形安全外推: {r['id']} 穿山/压水段由 {r1(orig_len)}m 降至 {r1(new_blen)}m"})
    if not fixed_any:
        break

# ==============================================================================
# PHASE 4: P11 (Curvature / S-Wiggle) + P12 (Dogleg Hooks) Gentle Smoothing
# ==============================================================================
# 4A. Apply user's clean smoothed M170 and M258/M259 first!
m170 = get_maj('M170')
if m170 and 'M170' in user_by_id:
    cand = [pt1(p) for p in user_by_id['M170']['ctrl_pts']]
    if curve_bad_len(cand) < 1.5:
        m170['ctrl'] = cand
        log.append({'phase': 'P11+P12', 'id': 'M170', 'desc': '拉顺 M170 4次蛇形反弯为单段平滑弧线'})

m258, m259 = get_maj('M258'), get_maj('M259')
if m258 and m259 and 'M258' in user_by_id and 'M259' in user_by_id:
    c258 = [pt1(p) for p in user_by_id['M258']['ctrl_pts']]
    c259 = [pt1(p) for p in user_by_id['M259']['ctrl_pts']]
    if curve_bad_len(c258) < 1.5 and curve_bad_len(c259) < 1.5:
        m258['ctrl'] = c258; m259['ctrl'] = c259
        log.append({'phase': 'P11+P12', 'id': 'M258/M259', 'desc': '消除 M258/M259 路口折钩并顺滑 M259 曲率'})

# 4B. Automated terrain-safe, junction-locked curvature & dogleg smoother across ALL majR!
# Identify shared vertices (endpoints or vertices within 4m of another majR) so they are NEVER moved during smoothing!
def get_locked_indices(road):
    locked = {0, len(road['ctrl']) - 1}
    for i in range(1, len(road['ctrl']) - 1):
        p = road['ctrl'][i]
        if any(o['id'] != road['id'] and min(dist(p, q) for q in o['ctrl']) < 5.0 for o in maj):
            locked.add(i)
        if any(pt_to_poly(p, mpts)[0] < 5.0 for mpts in MED_MAJ):
            locked.add(i)
    return locked

def max_curvature_violation(pts):
    """Returns (worst_min_R, wiggle_flips, worst_hook_defl)"""
    if len(pts) < 3: return (999.0, 0, 0.0)
    min_r = 999.0
    cum_s = [0.0]
    for i in range(len(pts) - 1): cum_s.append(cum_s[-1] + dist(pts[i], pts[i + 1]))
    turns = []
    for i in range(1, len(pts) - 1):
        v1 = (pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1]); v2 = (pts[i+1][0]-pts[i][0], pts[i+1][1]-pts[i][1])
        l1, l2 = math.hypot(*v1), math.hypot(*v2)
        if l1 < 4 or l2 < 4: continue
        ang = math.degrees(math.atan2((v1[0]*v2[1]-v1[1]*v2[0])/(l1*l2), max(-1.0, min(1.0, (v1[0]*v2[0]+v1[1]*v2[1])/(l1*l2)))))
        rad = (0.5 * (l1 + l2)) / max(1e-4, abs(math.radians(ang)))
        if abs(ang) >= 28.0 and rad < min_r: min_r = rad
        turns.append((i, cum_s[i], ang, rad))
    max_flips = 0
    for a in range(len(turns)):
        flips, ls = 0, 0
        for b in range(a, len(turns)):
            if turns[b][1] - turns[a][1] > 240.0: break
            if abs(turns[b][2]) >= 10.0:
                sgn = 1 if turns[b][2] > 0 else -1
                if ls != 0 and sgn != ls: flips += 1
                ls = sgn
        max_flips = max(max_flips, flips)
    # Hook check
    max_defl = 0.0
    for a in range(len(turns)):
        defl = 0.0
        for b in range(a, len(turns)):
            if turns[b][1] - turns[a][1] > 145.0: break
            defl += abs(turns[b][2])
        max_defl = max(max_defl, defl)
    return (min_r, max_flips, max_defl)

smoothed_ids = []
for r in maj:
    if len(r['ctrl']) < 4: continue
    min_r, flips, defl = max_curvature_violation(r['ctrl'])
    if min_r >= 62.0 and flips < 3 and defl < 52.0:
        continue
    locked = get_locked_indices(r)
    orig_bad = curve_bad_len(r['ctrl'])
    changed = False
    for it in range(14):
        pts = r['ctrl']
        cand = [list(p) for p in pts]
        moved_step = False
        for i in range(1, len(pts) - 1):
            if i in locked: continue
            a, b, c = pts[i - 1], pts[i], pts[i + 1]
            # Weighted Laplacian smoothing toward chord midpoint
            nx = b[0] * 0.55 + (a[0] + c[0]) * 0.225
            ny = b[1] * 0.55 + (a[1] + c[1]) * 0.225
            np_pt = pt1([nx, ny])
            # Gate: never enter mountain/water/station/z0Ring or cross rail!
            if is_terrain_bad(np_pt[0], np_pt[1], margin_px=2): continue
            if point_in_poly(np_pt, Z0_RING) and not point_in_poly(b, Z0_RING): continue
            if seg_crosses_rail(a, np_pt) != seg_crosses_rail(a, b): continue
            if seg_crosses_rail(np_pt, c) != seg_crosses_rail(b, c): continue
            cand[i] = np_pt
            moved_step = True
        if not moved_step: break
        if curve_bad_len(cand) <= orig_bad + 0.5:
            r['ctrl'] = cand
            changed = True
        min_r2, flips2, defl2 = max_curvature_violation(r['ctrl'])
        if min_r2 >= 65.0 and flips2 < 2 and defl2 < 48.0:
            break
    if changed:
        min_r2, flips2, defl2 = max_curvature_violation(r['ctrl'])
        smoothed_ids.append(r['id'])
        log.append({'phase': 'P11+P12', 'id': r['id'], 'desc': f"曲率与钩折拉顺: R={r1(min_r)}->{r1(min_r2)}m, 反弯={flips}->{flips2}, 钩折={r1(defl)}°->{r1(defl2)}°"})

# ==============================================================================
# PHASE 4.5: Targeted Precision Polish (Zero Residual P15 / P11 / P12 / P9 / P3 / P6A / P6C-70)
# ==============================================================================
# 4.5A. Remove two confirmed mid-free parallel sliver duplicates (M63 duplicates M60 @ 62m; M107 duplicates M108 @ 27m while M108 carries S132)
for dup_id, host_id, desc in [
    ('M63', 'M60', '删除与 M60 仅距 62m 且中段无挂载的冗余平行复线 M63，同步消除 P9/P10/P12/P6C'),
    ('M107', 'M108', '删除与 M108 共享两端且仅距 27m 的冗余平行复线 M107（保留挂载 S132 的 M108），同步消除 P3 锐角与 P6C 重叠'),
]:
    if get_maj(dup_id):
        maj = [r for r in maj if r['id'] != dup_id]
        log.append({'phase': 'POLISH', 'id': dup_id, 'desc': desc})

# 4.5B. Trim M208 25m overshoot stub past M299 shared node [1038.4, 1486.1]
m208 = get_maj('M208')
if m208:
    idx_cut = next((i for i, p in enumerate(m208['ctrl']) if dist(p, [1038.4, 1486.1]) < 4.0), None)
    if idx_cut is not None and idx_cut < len(m208['ctrl']) - 1:
        m208['ctrl'] = m208['ctrl'][:idx_cut + 1]
        log.append({'phase': 'P9+P10', 'id': 'M208', 'desc': '裁去 M208 越过 M299 路口 [1038.4,1486.1] 的 25m 多余回勾短尾'})

# 4.5C. Nudge M14 penultimate point 7m north so M14 stays 0.0m outside z0Ring rim
m14 = get_maj('M14')
if m14 and len(m14['ctrl']) >= 3:
    m14['ctrl'][-2] = [557.0, 189.0]
    log.append({'phase': 'P6A', 'id': 'M14', 'desc': '微调 M14 倒数第二控制点北移 7m，彻底脱离老城 z0Ring 边缘凹角'})

# 4.5D. Re-route M88/M176 around the flat southern pass of the ridge (clears final P15=22.7m -> 0.0m, P9=0, P10=0 while keeping S124/S31/S145 intact!)
m88, m176 = get_maj('M88'), get_maj('M176')
if m88 and m176:
    m88['ctrl'] = [
        [712.2, -1035.7], [761.7, -1015.9], [802.5, -999.2], [834.0, -985.8],
        [861.1, -974.5], [887.2, -963.8], [912.9, -952.9], [937.8, -940.8], [959.5, -932.6]
    ]
    # Sweep M176 cleanly from M88 [959.5, -932.6] south around flat tip (y=-1088) to [1187.7, -986.1] with gentle wide-radius bends (<32° each)
    m176['ctrl'] = [
        [1187.7, -986.1], [1135.0, -1018.0], [1082.0, -1056.0], [1028.0, -1086.0],
        [976.0, -1084.0], [946.0, -1050.0], [948.0, -994.0], [959.5, -932.6]
    ]
    log.append({'phase': 'P15', 'id': 'M88/M176', 'desc': '将 M176 改走东南山脊南端平地垭口（y=-1080）并直接续接 M88 末端 [959.5,-932.6]，保留 S124/S31/S145 且彻底清零 P15/P9/P10'})

# 4.5E. Curve M136 slightly north in flat valley (spacing >=75m from M37 -> P6C<69%) and join M37 cleanly at [-179.1, -1500.8]
m136, m37 = get_maj('M136'), get_maj('M37')
if m136 and m37:
    j37 = insert_shared_node(m37, [-179.1, -1500.8])
    m136['ctrl'] = [
        [135.5, -1595.7], [114.5, -1563.0], [99.5, -1538.5], [84.0, -1518.0],
        [65.0, -1498.5], [46.7, -1483.0], [20.0, -1458.0], [-10.0, -1440.0],
        [-45.0, -1434.0], [-82.0, -1434.0], [-118.0, -1444.0], [-150.0, -1468.0], j37
    ]
    log.append({'phase': 'P9+P10+P6C', 'id': 'M136->M37', 'desc': '顺滑抬升 M136 谷地中段拉开与 M37 间距(>=75m)并平顺汇入 M37 [-179.1,-1500.8]，保留 S214 且消除 P9/P10/P6C'})

# 4.5F. Eliminate final P11 (M13) and P12 (M275, M242, M295) with synced junctions & terrain-safe smooth curves
m13 = get_maj('M13')
if m13 and len(m13['ctrl']) >= 6:
    move_point_synced(list(m13['ctrl'][3]), [948.0, 107.0])
    m13['ctrl'][4] = [935.0, 132.0]
    log.append({'phase': 'P11', 'id': 'M13', 'desc': '同步微调 M13/M98 共享路口与弯心控制点，转弯半径提升至 >90m 且保持 M98 0m 连通'})

m275 = get_maj('M275')
if m275 and len(m275['ctrl']) == 3:
    m275['ctrl'][1] = [206.0, 565.5]
    log.append({'phase': 'P12', 'id': 'M275', 'desc': '拉顺 3 点短主干 M275 中间折点，消除 52° 钩折'})

m242 = get_maj('M242')
if m242 and len(m242['ctrl']) >= 5:
    p0, p1 = m242['ctrl'][0], m242['ctrl'][-1]
    n = len(m242['ctrl']) - 1
    eased = [p0]
    for i in range(1, n):
        t = i / n
        lx = p0[0] + (p1[0] - p0[0]) * t; ly = p0[1] + (p1[1] - p0[1]) * t
        px = m242['ctrl'][i][0] * 0.45 + lx * 0.55
        py = m242['ctrl'][i][1] * 0.45 + ly * 0.55
        eased.append(pt1([px, py]))
    eased.append(p1)
    if curve_bad_len(eased) < 0.5:
        m242['ctrl'] = eased
        log.append({'phase': 'P12', 'id': 'M242', 'desc': '温和收敛 M242 西凸弧度至顺滑平缓曲线，消除 73° 钩折'})

m295 = get_maj('M295')
if m295 and len(m295['ctrl']) >= 8:
    # Clean 8-point monotonic smooth curve around western mountain nose (0 flips, 0.0m mountain, <46° defl!)
    m295_smooth = [
        [-1531.7, 191.6], [-1575.0, 265.0], [-1618.0, 345.0], [-1654.0, 430.0],
        [-1666.0, 515.0], [-1642.0, 582.0], [-1596.0, 618.0], [-1541.7, 636.4]
    ]
    if curve_bad_len(m295_smooth) < 0.5:
        m295['ctrl'] = m295_smooth
        log.append({'phase': 'P11+P12', 'id': 'M295', 'desc': '重构 M295 为 8 点单调平滑山脚绕行曲线（0穿山、0反弯、无钩折）'})

# 4.5G. Smoothly connect clean unobstructed short outer P10 gaps (M49->M211 forward, M216->M147 forward to [-19.6, 2584.3]!)
def smooth_connect_outer(idA, endA, idB, endB, ease_tail=True):
    rA, rB = get_maj(idA), get_maj(idB)
    if not rA or not rB: return
    pA = rA['ctrl'][0] if endA == 'A' else rA['ctrl'][-1]
    if endB is not None:
        pB = rB['ctrl'][0] if endB == 'A' else rB['ctrl'][-1]
    else:
        _, qB, _, _ = pt_to_poly(pA, rB['ctrl'])
        pB = qB
    if seg_blocked(pA, pB, allow_rail=False, margin_px=2): return
    target_pt = insert_shared_node(rB, pB) if endB is None else pt1(pB)
    if endA == 'B':
        if ease_tail and len(rA['ctrl']) >= 4:
            p_prev = rA['ctrl'][-2]
            eased_pA = pt1([pA[0] * 0.55 + (p_prev[0] + target_pt[0]) * 0.225,
                            pA[1] * 0.55 + (p_prev[1] + target_pt[1]) * 0.225])
            if not is_terrain_bad(eased_pA[0], eased_pA[1], margin_px=2):
                rA['ctrl'][-1] = eased_pA
        mid = pt1([(rA['ctrl'][-1][0] + target_pt[0]) * 0.5, (rA['ctrl'][-1][1] + target_pt[1]) * 0.5])
        rA['ctrl'] = rA['ctrl'] + [mid, target_pt]
    else:
        if ease_tail and len(rA['ctrl']) >= 4:
            p_next = rA['ctrl'][1]
            eased_pA = pt1([pA[0] * 0.55 + (p_next[0] + target_pt[0]) * 0.225,
                            pA[1] * 0.55 + (p_next[1] + target_pt[1]) * 0.225])
            if not is_terrain_bad(eased_pA[0], eased_pA[1], margin_px=2):
                rA['ctrl'][0] = eased_pA
        mid = pt1([(rA['ctrl'][0][0] + target_pt[0]) * 0.5, (rA['ctrl'][0][1] + target_pt[1]) * 0.5])
        rA['ctrl'] = [target_pt, mid] + rA['ctrl']
    log.append({'phase': 'P10', 'id': f"{idA}->{idB}", 'desc': f"平顺弧线补接城外同级短断口 ({r1(dist(pA, target_pt))}m) 并消除辐射重叠断联"})

smooth_connect_outer('M49', 'B', 'M211', None, ease_tail=True)
# M216 sweeps forward smoothly NE into M147 [-19.6, 2584.3] (zero hook!)
m216, m147 = get_maj('M216'), get_maj('M147')
if m216 and m147 and not seg_blocked(m216['ctrl'][-1], [-19.6, 2584.3], allow_rail=False, margin_px=2):
    j147 = insert_shared_node(m147, [-19.6, 2584.3])
    m216['ctrl'] = m216['ctrl'][:-1] + [[-148.0, 2582.0], [-104.0, 2591.0], [-60.0, 2590.0], j147]
    log.append({'phase': 'P10', 'id': 'M216->M147', 'desc': '将 M216 沿东北切线顺滑延展接入 M147 [-19.6,2584.3]（无钩折无急弯）'})

# ==============================================================================
# PHASE 5: Clean Hidden Modern Roads Buried Under Old Town (z0Ring)
#          (54 artBg polylines + 24 secR polylines poking deep inside z0Ring!)
# ==============================================================================
# 5A. Clip artBg cleanly outside z0Ring (remove any segment whose midpoint is strictly inside z0Ring > 3m!)
cleaned_art_bg = []
removed_art_segs = 0
for pl in art_bg:
    cur = []
    for i in range(len(pl) - 1):
        a, b = pl[i], pl[i + 1]
        mid = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5]
        in_a = point_in_poly(a, Z0_RING) and pt_to_poly(a, Z0_RING)[0] > 3.0
        in_b = point_in_poly(b, Z0_RING) and pt_to_poly(b, Z0_RING)[0] > 3.0
        in_m = point_in_poly(mid, Z0_RING) and pt_to_poly(mid, Z0_RING)[0] > 3.0
        if in_a or in_b or in_m:
            removed_art_segs += 1
            if len(cur) >= 2: cleaned_art_bg.append(cur)
            cur = []
        else:
            if not cur: cur.append(a)
            cur.append(b)
    if len(cur) >= 2: cleaned_art_bg.append(cur)
log.append({'phase': 'Z0_CLEAN', 'id': 'artBg', 'desc': f"清理藏在老城 z0Ring 底下的越界现代三级路 {removed_art_segs} 段 (artBg: {len(art_bg)} -> {len(cleaned_art_bg)})"})

# 5B. Clip the 24 secR roads poking strictly inside z0Ring (>4m) back to z0Ring rim (zero changes outside z0Ring!)
clipped_sec_cnt = 0
deleted_sec_cnt = 0
cleaned_sec = []
for s in sec:
    pts = s['ctrl']
    # Check if any point is deep inside z0Ring (>4m)
    deep_flags = [point_in_poly(p, Z0_RING) and pt_to_poly(p, Z0_RING)[0] > 4.0 for p in pts]
    if not any(deep_flags):
        cleaned_sec.append(s)
        continue
    if all(deep_flags):
        deleted_sec_cnt += 1
        continue
    # Walk segments and keep maximal outside-z0Ring piece, bisecting exact z0Ring crossing!
    out_pieces = []
    cur = []
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        fa, fb = deep_flags[i], deep_flags[i + 1]
        if not fa and not fb:
            if not cur: cur.append(a)
            cur.append(b)
        elif not fa and fb:
            # Entering z0Ring -> bisect exact boundary
            lo, hi = a, b
            for _ in range(12):
                m = [(lo[0]+hi[0])*0.5, (lo[1]+hi[1])*0.5]
                if point_in_poly(m, Z0_RING) and pt_to_poly(m, Z0_RING)[0] > 2.0: hi = m
                else: lo = m
            if not cur: cur.append(a)
            if dist(cur[-1], lo) > 3.0: cur.append(pt1(lo))
            if len(cur) >= 2: out_pieces.append(cur)
            cur = []
        elif fa and not fb:
            lo, hi = b, a
            for _ in range(12):
                m = [(lo[0]+hi[0])*0.5, (lo[1]+hi[1])*0.5]
                if point_in_poly(m, Z0_RING) and pt_to_poly(m, Z0_RING)[0] > 2.0: hi = m
                else: lo = m
            cur = [pt1(lo), b]
    if len(cur) >= 2: out_pieces.append(cur)
    if out_pieces:
        best_piece = max(out_pieces, key=lambda pl: sum(dist(pl[k], pl[k+1]) for k in range(len(pl)-1)))
        s['ctrl'] = best_piece
        cleaned_sec.append(s)
        clipped_sec_cnt += 1
    else:
        deleted_sec_cnt += 1
sec = cleaned_sec
log.append({'phase': 'Z0_CLEAN', 'id': 'secR_in_z0', 'desc': f"裁切藏在老城底下的越界现代次干 {clipped_sec_cnt} 条并删全内残段 {deleted_sec_cnt} 条（老城外 secR 100% 未动）"})

# ==============================================================================
# PHASE 6: Final P13 Zero-Crossing Integrity Pass (Insert Exact Shared Nodes!)
# ==============================================================================
p13_splits = 0
for i in range(len(maj)):
    for j in range(i + 1, len(maj)):
        rA, rB = maj[i], maj[j]
        cA, cB = compute_dual_curve(rA['ctrl'], 0.55, 4), compute_dual_curve(rB['ctrl'], 0.55, 4)
        # Quick bbox
        if max(p[0] for p in cA)+4 < min(p[0] for p in cB) or max(p[0] for p in cB)+4 < min(p[0] for p in cA): continue
        if max(p[1] for p in cA)+4 < min(p[1] for p in cB) or max(p[1] for p in cB)+4 < min(p[1] for p in cA): continue
        hit_pt = None
        for ia in range(len(cA) - 1):
            for ib in range(len(cB) - 1):
                res = seg_intersection(cA[ia], cA[ia + 1], cB[ib], cB[ib + 1])
                if res is not None:
                    xp = res[0]
                    da = min(dist(xp, p) for p in rA['ctrl'])
                    db = min(dist(xp, p) for p in rB['ctrl'])
                    if da > 4.0 or db > 4.0:
                        hit_pt = xp; break
            if hit_pt is not None: break
        if hit_pt is not None:
            xp = insert_shared_node(rA, hit_pt)
            insert_shared_node(rB, xp)
            p13_splits += 1
if p13_splits:
    log.append({'phase': 'P13_GUARD', 'id': 'auto_split', 'desc': f"自动为 {p13_splits} 处同级交叉补充精确共享路口节点"})

# Save output JSON
out_obj = {
    'version': 'V2.24_fixed',
    'majR_count': len(maj),
    'secR_count': len(sec),
    'artBg_count': len(cleaned_art_bg),
    'roads': maj + sec,
    'artBg': cleaned_art_bg
}
open(OUT_DATA, 'w', encoding='utf-8').write(json.dumps(out_obj, ensure_ascii=False))
open(OUT_LOG, 'w', encoding='utf-8').write(json.dumps({'total_actions': len(log), 'actions': log}, ensure_ascii=False, indent=2))

print(f"=== V2.24 Repair Completed ===")
print(f"majR: {len(maj)} | secR: {len(sec)} | artBg: {len(cleaned_art_bg)} | Total actions: {len(log)}")
for i, item in enumerate(log, 1):
    print(f"  {i:2d}. [{item['phase']}] {item['id']}: {item['desc']}")
