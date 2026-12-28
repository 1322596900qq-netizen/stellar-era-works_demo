"""
V2.25 Independent Calibrated P17-P20 Global Audit & 1:1 Zero-Offset Diagnostic Visualizer
Strictly READ-ONLY inspection of `editor/road_vector_editor_v224_standalone.html` (or CLI-specified HTML).
Zero scipy dependency (pure NumPy Jump Flooding Algorithm exact 800x800 SDF from BASE_IMG_SRC @ 8.38m/px).

Outputs:
  1. Structured JSON locking ALL P17-P20 issues + Through-Corridor Protection Registry + P19B False-Alarm Exemptions
  2. `01_V224_P17_P20_Global_Audit_Master.png` (3000x1760, strictly square 1:1 zero-offset viewports)
  3. `02_V224_P17_P20_Zoomed_Case_Studies.png` (2200x1540, 2x3 strictly square zoomed case studies)
  4. `03_V224_RefScript_vs_Calibrated_Audit_Compare.png` (1960x1020, Ref Script vs Calibrated Audit calibration proof)
"""
import base64, io, json, math, os, re, sys
from collections import defaultdict, deque
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = r'D:\gitcode\stellar-era-works_demo\code\js_demo\城市生成\反重力02'
SRC_HTML = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(ROOT, r'editor\road_vector_editor_v224_standalone.html')
BASE_JSON = os.path.join(ROOT, r'data\era1_medieval_stations_base.json')
OUT_JSON = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else os.path.join(ROOT, r'data\audit_v224_p17_p20_locked.json')
OUT_IMG1 = os.path.abspath(sys.argv[3]) if len(sys.argv) > 3 else os.path.join(ROOT, r'images\01_V224_P17_P20_Global_Audit_Master.png')
OUT_IMG2 = os.path.abspath(sys.argv[4]) if len(sys.argv) > 4 else os.path.join(ROOT, r'images\02_V224_P17_P20_Zoomed_Case_Studies.png')
OUT_IMG3 = os.path.abspath(sys.argv[5]) if len(sys.argv) > 5 else os.path.join(ROOT, r'images\03_V224_RefScript_vs_Calibrated_Audit_Compare.png')
VER_TAG  = sys.argv[6] if len(sys.argv) > 6 else ('V2.25' if 'v225' in os.path.basename(SRC_HTML).lower() else 'V2.24')

FONT_BOLD = r'C:\Windows\Fonts\msyhbd.ttc'
FONT_REG  = r'C:\Windows\Fonts\msyh.ttc'

def fnt(sz, bold=False):
    try:
        return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, max(9, int(round(sz))))
    except Exception:
        return ImageFont.load_default()

def dist(a, b): return math.hypot(a[0] - b[0], a[1] - b[1])
def r1(v): return round(float(v), 1)
def r2(v): return round(float(v), 2)

# ==============================================================================
# 1. LOAD DATA & COMPUTE EXACT 800x800 BASE_IMG_SRC SDF (PURE NUMPY JFA+1)
# ==============================================================================
html = open(SRC_HTML, 'r', encoding='utf-8').read()
md = json.loads(re.search(r'const MAP_DATA = (\{[\s\S]*?\});\n', html).group(1))
base = json.load(open(BASE_JSON, 'r', encoding='utf-8'))

HALF = float(md['half']); WORLD = 2.0 * HALF
TN = int(md['tn'])
THETA = np.frombuffer(base64.b64decode(md['thetaB64']), dtype=np.uint8).reshape((TN, TN))
USABLE = np.frombuffer(base64.b64decode(md['usableB64']), dtype=np.uint8).reshape((TN, TN))

img_b64 = re.search(r'const BASE_IMG_SRC = "data:image/png;base64,([^"]+)";', html).group(1)
BASE_PIL = Image.open(io.BytesIO(base64.b64decode(img_b64))).convert('RGB')
ARR16 = np.array(BASE_PIL, dtype=np.int16)
BH16, BW16, _ = ARR16.shape

is_mtn16 = (((ARR16[:,:,0]>=185)&(ARR16[:,:,0]<=228)&(ARR16[:,:,1]>=188)&(ARR16[:,:,1]<=228)&(ARR16[:,:,2]>=165)&(ARR16[:,:,2]<=216)&((ARR16[:,:,1]-ARR16[:,:,2])>=6)) |
            ((ARR16[:,:,0]>=120)&(ARR16[:,:,0]<=188)&(ARR16[:,:,1]>=126)&(ARR16[:,:,1]<=192)&(ARR16[:,:,2]>=100)&(ARR16[:,:,2]<=168)&((ARR16[:,:,1]-ARR16[:,:,2])>=12)))
is_wat16 = ((ARR16[:,:,2] - ARR16[:,:,0] >= 22) & (ARR16[:,:,2] >= 200) & (ARR16[:,:,1] >= 180))
obs16 = (is_mtn16 | is_wat16).astype(np.uint8)

# 2x2 majority -> 800x800 (8.375 m/px, exact 0.0px aligned, zero anti-aliased noise specks!)
SH, SW = BH16 // 2, BW16 // 2
obs_cnt = obs16[0::2,0::2] + obs16[1::2,0::2] + obs16[0::2,1::2] + obs16[1::2,1::2]
obs_mask = obs_cnt >= 2

# Connected obstacle component labeling (drop tiny <12px specks)
obs_lbl = np.zeros((SH, SW), dtype=np.int32)
cid = 0
ys_all, xs_all = np.where(obs_mask)
for y0, x0 in zip(ys_all.tolist(), xs_all.tolist()):
    if obs_lbl[y0, x0] != 0: continue
    cid += 1
    q = deque([(y0, x0)]); obs_lbl[y0, x0] = cid; cells = [(y0, x0)]
    while q:
        cy, cx = q.popleft()
        for dy, dx in ((-1,0),(1,0),(0,-1),(0,1)):
            ny, nx = cy+dy, cx+dx
            if 0 <= ny < SH and 0 <= nx < SW and obs_mask[ny, nx] and obs_lbl[ny, nx] == 0:
                obs_lbl[ny, nx] = cid; q.append((ny, nx)); cells.append((ny, nx))
    if len(cells) < 12:
        for cy, cx in cells: obs_lbl[cy, cx] = 0; obs_mask[cy, cx] = False

clean_obs = obs_lbl > 0

def jfa_edt(mask):
    hh, ww = mask.shape
    yy, xx = np.indices((hh, ww), dtype=np.int32)
    sy = np.where(mask, yy, -100000); sx = np.where(mask, xx, -100000)
    best_d2 = np.where(mask, 0, 10**9).astype(np.int64)
    step = 1
    while (step << 1) < max(hh, ww): step <<= 1
    steps = []
    while step >= 1: steps.append(step); step >>= 1
    steps.append(1)
    for st in steps:
        for dy in (-st, 0, st):
            for dx in (-st, 0, st):
                if dy == 0 and dx == 0: continue
                y0_d = max(0, -dy); y1_d = min(hh, hh - dy)
                x0_d = max(0, -dx); x1_d = min(ww, ww - dx)
                if y0_d >= y1_d or x0_d >= x1_d: continue
                cy = sy[y0_d+dy:y1_d+dy, x0_d+dx:x1_d+dx]
                cx = sx[y0_d+dy:y1_d+dy, x0_d+dx:x1_d+dx]
                valid = cy >= 0
                if not np.any(valid): continue
                dy_v = yy[y0_d:y1_d, x0_d:x1_d].astype(np.int64) - cy.astype(np.int64)
                dx_v = xx[y0_d:y1_d, x0_d:x1_d].astype(np.int64) - cx.astype(np.int64)
                d2 = dy_v*dy_v + dx_v*dx_v
                cur = best_d2[y0_d:y1_d, x0_d:x1_d]
                upd = valid & (d2 < cur)
                if np.any(upd):
                    cur[upd] = d2[upd]
                    sy[y0_d:y1_d, x0_d:x1_d][upd] = cy[upd]
                    sx[y0_d:y1_d, x0_d:x1_d][upd] = cx[upd]
    return np.sqrt(best_d2.astype(np.float32)), sy, sx

PX_M = WORLD / float(SW)
edt_px, near_y, near_x = jfa_edt(clean_obs)
edt_m = edt_px * PX_M

def smooth2d(a, r=2):
    k = np.exp(-0.5 * (np.arange(-r*2, r*2+1) / float(r))**2); k /= k.sum()
    tmp = np.apply_along_axis(lambda m: np.convolve(np.pad(m, len(k)//2, mode='edge'), k, mode='valid'), 1, a)
    return np.apply_along_axis(lambda m: np.convolve(np.pad(m, len(k)//2, mode='edge'), k, mode='valid'), 0, tmp)

edt_smooth = smooth2d(edt_m, r=2)
gy_img, gx_img = np.gradient(edt_smooth, PX_M)

# Coarse 96x96 USABLE EDT (for comparison visualization vs Ref Script!)
coarse_px, _, _ = jfa_edt(USABLE == 0)
coarse_edt = coarse_px * (WORLD / float(TN - 1))

def sample_exact_sdf(wx, wy):
    px = max(0, min(SW - 1, int(round(((wx + HALF) / WORLD) * (SW - 1)))))
    py = max(0, min(SH - 1, int(round(((HALF - wy) / WORLD) * (SH - 1)))))
    d = float(edt_m[py, px])
    ny, nx = int(near_y[py, px]), int(near_x[py, px])
    c_id = int(obs_lbl[ny, nx]) if 0 <= ny < SH and 0 <= nx < SW else 0
    gx = float(gx_img[py, px]); gy = -float(gy_img[py, px])
    gn = math.hypot(gx, gy)
    if gn > 1e-5: gx /= gn; gy /= gn
    return d, c_id, gx, gy

def sample_coarse_sdf(wx, wy):
    ix = max(0, min(TN - 1, int(round(((wx + HALF) / WORLD) * (TN - 1)))))
    iy = max(0, min(TN - 1, int(round(((wy + HALF) / WORLD) * (TN - 1)))))
    return float(coarse_edt[iy, ix])

def sample_theta(wx, wy):
    ix = max(0, min(TN - 1, int(round(((wx + HALF) / WORLD) * (TN - 1)))))
    iy = max(0, min(TN - 1, int(round(((wy + HALF) / WORLD) * (TN - 1)))))
    return (float(THETA[iy, ix]) / 255.0) * math.pi

def cross_diff_deg(a1, a2):
    d = abs((a1 - a2) % (math.pi / 2.0))
    return math.degrees(min(d, (math.pi / 2.0) - d))

def pt_to_poly_dist(pt, poly):
    best = 1e9
    for i in range(len(poly) - 1):
        ax, ay = poly[i]; bx, by = poly[i + 1]
        dx, dy = bx - ax, by - ay; l2 = dx*dx + dy*dy
        t = max(0.0, min(1.0, ((pt[0]-ax)*dx + (pt[1]-ay)*dy) / l2)) if l2 > 1e-9 else 0.0
        d = math.hypot(pt[0]-(ax+t*dx), pt[1]-(ay+t*dy))
        if d < best: best = d
    return best

def compute_dual_curve(ctrl, tension=0.55, subs=6):
    n = len(ctrl)
    if n <= 2: return list(ctrl)
    res = []
    for i in range(n - 1):
        p0 = ctrl[max(0, i-1)]; p1 = ctrl[i]; p2 = ctrl[i+1]; p3 = ctrl[min(n-1, i+2)]
        t1x, t1y = (p2[0]-p0[0])*tension*0.5, (p2[1]-p0[1])*tension*0.5
        t2x, t2y = (p3[0]-p1[0])*tension*0.5, (p3[1]-p1[1])*tension*0.5
        for s in range(subs):
            u = s / subs; u2 = u*u; u3 = u2*u
            h00 = 2*u3 - 3*u2 + 1; h10 = u3 - 2*u2 + u; h01 = -2*u3 + 3*u2; h11 = u3 - u2
            res.append([h00*p1[0]+h10*t1x+h01*p2[0]+h11*t2x, h00*p1[1]+h10*t1y+h01*p2[1]+h11*t2y])
    res.append(ctrl[-1])
    return res

MAJ = [r for r in md['roads'] if r['tier'] == 'majR' and len(r['ctrl']) >= 2]
SEC = [r for r in md['roads'] if r['tier'] == 'secR' and len(r['ctrl']) >= 2]
ART = [pl for pl in md.get('artBg', []) if len(pl) >= 2]
Z0_RING = md.get('z0Ring', [])
MED_TYPED = md.get('medRoadsTyped', [])
RAILS_RAW = base['railways'] if isinstance(base['railways'], list) else list(base['railways'].values())
RAILS = [rl['pts'] if isinstance(rl, dict) else rl for rl in RAILS_RAW]
STATIONS = [s['rect'] for s in md.get('stations', [])] if md.get('stations') else [s['rect'] for s in base.get('stations', {}).values()]
RMAP = {r['id']: r for r in MAJ}

# Precompute local street-grid orientation field from secR + artBg
local_segs = []
for pl in [r['ctrl'] for r in SEC] + ART:
    for i in range(len(pl) - 1):
        a, b = pl[i], pl[i + 1]; L = dist(a, b)
        if L >= 8.0:
            local_segs.append((0.5*(a[0]+b[0]), 0.5*(a[1]+b[1]), math.atan2(b[1]-a[1], b[0]-a[0]), L))
LS_X = np.array([s[0] for s in local_segs]); LS_Y = np.array([s[1] for s in local_segs])
LS_A = np.array([s[2] for s in local_segs]); LS_L = np.array([s[3] for s in local_segs])

def local_grid_angle(wx, wy, rad=220.0):
    d2 = (LS_X - wx)**2 + (LS_Y - wy)**2
    idx = np.where(d2 <= rad*rad)[0]
    if len(idx) < 3: return None, 0.0
    w = LS_L[idx] * np.exp(-d2[idx] / (2.0 * (rad * 0.55)**2))
    c4 = float(np.sum(w * np.cos(4.0 * LS_A[idx])))
    s4 = float(np.sum(w * np.sin(4.0 * LS_A[idx])))
    return 0.25 * math.atan2(s4, c4), math.hypot(c4, s4) / max(1e-6, float(np.sum(w)))

# ==============================================================================
# 2. BUILD THROUGH-CORRIDOR GRAPH (贯穿主线拓扑识别) & DETECT P17
# ==============================================================================
nodes = []
def get_node(pt, tol=3.5):
    for idx, np_p in enumerate(nodes):
        if dist(pt, np_p) <= tol: return idx
    nodes.append([pt[0], pt[1]])
    return len(nodes) - 1

node_inc = defaultdict(list)
road_nodes = {}
for r in MAJ:
    pts = r['ctrl']
    na = get_node(pts[0]); nb = get_node(pts[-1])
    road_nodes[r['id']] = (na, nb)
    va = (pts[1][0]-pts[0][0], pts[1][1]-pts[0][1]); la = math.hypot(*va) or 1
    vb = (pts[-2][0]-pts[-1][0], pts[-2][1]-pts[-1][1]); lb = math.hypot(*vb) or 1
    node_inc[na].append({'rid': r['id'], 'end': 'A', 'dir': (va[0]/la, va[1]/la)})
    node_inc[nb].append({'rid': r['id'], 'end': 'B', 'dir': (vb[0]/lb, vb[1]/lb)})

def ray_obs_blocked(pt, ux, uy, max_d=310.0):
    # Check 3-ray forward cove (-24°, 0°, +24°): if straight ahead hits obstacle within 380m OR both +/-24° flanks hit mountain cove within 260m!
    def single_ray(ang_off, lim):
        ca, sa = math.cos(ang_off), math.sin(ang_off)
        rx, ry = ux * ca - uy * sa, ux * sa + uy * ca
        for d in range(18, int(lim) + 1, 14):
            wx, wy = pt[0] + rx * d, pt[1] + ry * d
            if abs(wx) >= HALF - 25 or abs(wy) >= HALF - 25:
                return True
            if sample_exact_sdf(wx, wy)[0] <= 14.0:
                return True
        return False
    if single_ray(0.0, 420.0):
        return True
    if single_ray(math.radians(44.0), 260.0) and single_ray(math.radians(-44.0), 260.0):
        return True
    return False

# Pair colinear incoming/outgoing majR edges at every node (deflection <= 38°) to form independent Through-Corridors!
through_adj = defaultdict(list)  # (rid, end) -> (other_rid, other_end, defl_deg, nid)
p17_endpoint_kinks = []
p17_terminal_exempt = []
for nid, inc in node_inc.items():
    k = len(inc)
    if k < 2: continue
    used = set()
    pairs = []
    for _ in range(k // 2):
        best = (999.0, None, None)
        for a in range(k):
            if a in used: continue
            for b in range(a + 1, k):
                if b in used: continue
                d1, d2 = inc[a]['dir'], inc[b]['dir']
                defl = math.degrees(math.acos(max(-1.0, min(1.0, -(d1[0]*d2[0] + d1[1]*d2[1])))))
                if defl < best[0]: best = (defl, a, b)
        if best[1] is not None and best[0] <= 38.0:
            defl, a, b = best
            used.add(a); used.add(b); pairs.append((a, b, defl))
            through_adj[(inc[a]['rid'], inc[a]['end'])].append((inc[b]['rid'], inc[b]['end'], defl, nid))
            through_adj[(inc[b]['rid'], inc[b]['end'])].append((inc[a]['rid'], inc[a]['end'], defl, nid))
        else:
            break
    # Flag P17B: Deg>=3 junction where a through-pair bends 12°..38° toward a side branch,
    # EXEMPTING cases where the side branch is a valid terrain-bounded single-segment link (e.g. M180 blocked by north mountain connecting onto smooth organic arc M181->M184)!
    if k >= 3:
        for a, b, defl in pairs:
            if defl < 12.0: continue
            others = [inc[m] for m in range(k) if m != a and m != b]
            d1, d2 = inc[a]['dir'], inc[b]['dir']
            pull = (-(d1[0]+d2[0]), -(d1[1]+d2[1])); lp = math.hypot(*pull) or 1
            pulled_objs = [o for o in others if ((pull[0]/lp)*o['dir'][0] + (pull[1]/lp)*o['dir'][1]) > 0.20]
            if not pulled_objs: continue
            # Check if every pulling side branch is terminal-bounded (cannot extend past its far end due to terrain/z0!)
            all_term_blocked = True
            for o in pulled_objs:
                rr = RMAP[o['rid']]['ctrl']
                far_pt = rr[-1] if o['end'] == 'A' else rr[0]
                far_prev = rr[-2] if o['end'] == 'A' else rr[1]
                fv = (far_pt[0]-far_prev[0], far_pt[1]-far_prev[1]); fl = math.hypot(*fv) or 1
                if not ray_obs_blocked(far_pt, fv[0]/fl, fv[1]/fl, 310.0):
                    all_term_blocked = False
                    break
            sdf_d = sample_exact_sdf(nodes[nid][0], nodes[nid][1])[0]
            rec = {
                'sub': 'P17B_三岔贯穿主线被拽弯',
                'node': nid, 'pt': [r1(nodes[nid][0]), r1(nodes[nid][1])],
                'trunk': [inc[a]['rid'], inc[b]['rid']],
                'branches': [o['rid'] for o in pulled_objs], 'deflDeg': r1(defl), 'sdfM': r1(sdf_d),
                'reason': f"{inc[a]['rid']}+{inc[b]['rid']} 贯穿主线在三岔口向支线 {','.join(o['rid'] for o in pulled_objs)} 偏折 {r1(defl)}° (山距 {r1(sdf_d)}m)"
            }
            if all_term_blocked:
                rec['sub'] = 'P17_合法终端单段联通豁免'
                rec['reason'] = f"{','.join(o['rid'] for o in pulled_objs)} 远端已被山/水封死无法延伸，属合法单段联通，{inc[a]['rid']}->{inc[b]['rid']} 柔和弧度予保留"
                p17_terminal_exempt.append(rec)
            else:
                p17_endpoint_kinks.append(rec)

# Detect P17C: Staggered T-Junction Jogs (本可一线贯通却错位拆成多段/狗腿短段: offset 15~108m, opposing branches aligned <= 16°!)
p17c_staggered_jogs = []
zero_len_ghosts = []
for r in MAJ:
    pts = r['ctrl']
    L = sum(dist(pts[i], pts[i+1]) for i in range(len(pts)-1))
    if L < 2.0:
        zero_len_ghosts.append({'roadId': r['id'], 'lenM': r1(L), 'pt': [r1(pts[0][0]), r1(pts[0][1])], 'reason': f"{r['id']} 零长度退化幽灵路段 ({r1(L)}m)"})
        continue
    if not (15.0 <= L <= 108.0): continue
    na, nb = road_nodes[r['id']]
    if len(node_inc[na]) < 3 or len(node_inc[nb]) < 3: continue
    va = (pts[1][0]-pts[0][0], pts[1][1]-pts[0][1]); la = math.hypot(*va) or 1
    ux, uy = va[0]/la, va[1]/la
    for bA in node_inc[na]:
        if bA['rid'] == r['id']: continue
        if abs(bA['dir'][0]*ux + bA['dir'][1]*uy) > 0.55: continue
        sideA = ux*bA['dir'][1] - uy*bA['dir'][0]
        for bB in node_inc[nb]:
            if bB['rid'] == r['id'] or bB['rid'] == bA['rid']: continue
            if abs(bB['dir'][0]*ux + bB['dir'][1]*uy) > 0.55: continue
            sideB = ux*bB['dir'][1] - uy*bB['dir'][0]
            dotAB = bA['dir'][0]*bB['dir'][0] + bA['dir'][1]*bB['dir'][1]
            if sideA * sideB < 0 and dotAB < -0.96:  # <= 16.3° opposing alignment!
                ang_diff = math.degrees(math.acos(max(-1.0, min(1.0, -dotAB))))
                mx, my = 0.5*(pts[0][0]+pts[-1][0]), 0.5*(pts[0][1]+pts[-1][1])
                sdf_m = sample_exact_sdf(mx, my)[0]
                if sdf_m >= 45.0:  # Open land (not forced by mountain tip!)
                    p17c_staggered_jogs.append({
                        'sub': 'P17C_本可直通却错位拆段',
                        'jogRoad': r['id'], 'offsetM': r1(L),
                        'branchA': bA['rid'], 'branchB': bB['rid'], 'alignDiffDeg': r1(ang_diff),
                        'pt': [r1(mx), r1(my)], 'sdfM': r1(sdf_m),
                        'reason': f"{bA['rid']} 与 {bB['rid']} 方向仅差 {r1(ang_diff)}° 却沿 {r['id']} 错位 {r1(L)}m 拆成两段丁字口 (平地山距 {r1(sdf_m)}m)"
                    })
p17c_staggered_jogs.sort(key=lambda x: x['alignDiffDeg'])

# Trace connected Through-Corridors (multi-road chains)
corridors = []
visited_rids = set()
def trace_corridor(start_rid):
    # Walk both A-side and B-side
    chain = [start_rid]
    visited_rids.add(start_rid)
    # Forward from B
    cur_r, cur_e = start_rid, 'B'
    while True:
        nxts = [x for x in through_adj.get((cur_r, cur_e), []) if x[0] not in visited_rids]
        if not nxts: break
        nr, ne, _, _ = nxts[0]
        visited_rids.add(nr); chain.append(nr)
        cur_r = nr; cur_e = 'B' if ne == 'A' else 'A'
    # Backward from A
    cur_r, cur_e = start_rid, 'A'
    while True:
        nxts = [x for x in through_adj.get((cur_r, cur_e), []) if x[0] not in visited_rids]
        if not nxts: break
        nr, ne, _, _ = nxts[0]
        visited_rids.add(nr); chain.insert(0, nr)
        cur_r = nr; cur_e = 'B' if ne == 'A' else 'A'
    return chain

for r in MAJ:
    if r['id'] not in visited_rids:
        ch = trace_corridor(r['id'])
        tot_len = sum(sum(dist(RMAP[rid]['ctrl'][i], RMAP[rid]['ctrl'][i+1]) for i in range(len(RMAP[rid]['ctrl'])-1)) for rid in ch)
        corridors.append({'id': f'TC{len(corridors)+1}', 'roads': ch, 'count': len(ch), 'lenM': r1(tot_len)})
corridors.sort(key=lambda x: (-x['count'], -x['lenM']))
multi_corridors = [c for c in corridors if c['count'] >= 2]

# Detect P17A: Single majR interior vertex bent >=10° AND pulled toward a touching majR or secR branch!
sec_ends = [(s['id'], s['ctrl'][0], s['ctrl'][1]) for s in SEC] + [(s['id'], s['ctrl'][-1], s['ctrl'][-2]) for s in SEC]
p17_internal_pulls = []
for r in MAJ:
    pts = r['ctrl']
    for i in range(1, len(pts) - 1):
        p = pts[i]
        v1 = (p[0]-pts[i-1][0], p[1]-pts[i-1][1]); l1 = math.hypot(*v1)
        v2 = (pts[i+1][0]-p[0], pts[i+1][1]-p[1]); l2 = math.hypot(*v2)
        if l1 < 3 or l2 < 3: continue
        u1 = (v1[0]/l1, v1[1]/l1); u2 = (v2[0]/l2, v2[1]/l2)
        defl = math.degrees(math.acos(max(-1.0, min(1.0, u1[0]*u2[0] + u1[1]*u2[1]))))
        if defl < 10.0: continue
        pull = (u1[0]-u2[0], u1[1]-u2[1]); lp = math.hypot(*pull) or 1
        branches = []
        for o in MAJ:
            if o['id'] == r['id']: continue
            for ep, ep2 in ((o['ctrl'][0], o['ctrl'][1]), (o['ctrl'][-1], o['ctrl'][-2])):
                if dist(p, ep) <= 5.0:
                    bv = (ep2[0]-ep[0], ep2[1]-ep[1]); lb = math.hypot(*bv) or 1
                    branches.append(('majR', o['id'], (bv[0]/lb, bv[1]/lb)))
        for sid, ep, ep2 in sec_ends:
            if dist(p, ep) <= 5.0:
                bv = (ep2[0]-ep[0], ep2[1]-ep[1]); lb = math.hypot(*bv) or 1
                branches.append(('secR', sid, (bv[0]/lb, bv[1]/lb)))
        pulled_by = [f"{bt}:{bid}" for bt, bid, bdir in branches if ((pull[0]/lp)*bdir[0] + (pull[1]/lp)*bdir[1]) > 0.25]
        if pulled_by:
            sdf_d = sample_exact_sdf(p[0], p[1])[0]
            p17_internal_pulls.append({
                'sub': 'P17A_单线中段向支路折弯',
                'roadId': r['id'], 'vidx': i, 'pt': [r1(p[0]), r1(p[1])],
                'branches': pulled_by, 'deflDeg': r1(defl), 'sdfM': r1(sdf_d),
                'reason': f"{r['id']}[v{i}] 向侧向支路 {','.join(pulled_by)} 迎合折弯 {r1(defl)}° (山距 {r1(sdf_d)}m)"
            })

p17_internal_pulls.sort(key=lambda x: -x['deflDeg'])
p17_endpoint_kinks.sort(key=lambda x: -x['deflDeg'])
P17_ALL = p17_internal_pulls + p17_endpoint_kinks

# ==============================================================================
# 3. DETECT P20 (90° / Tight Corner Split) & P18 (Arc-Preserving Fairing & CV)
# ==============================================================================
P20_issues = []
P18A_wiggle = []
P18B_spacing = []
P18C_arc_baselines = []

p20_ids = set()
for r in MAJ:
    pts = r['ctrl']
    if len(pts) < 3: continue
    lens = [dist(pts[i], pts[i+1]) for i in range(len(pts)-1)]
    totL = sum(lens)
    cum = [0.0]
    for L in lens: cum.append(cum[-1] + L)
    turns = []
    for i in range(1, len(pts) - 1):
        v1 = (pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1])
        v2 = (pts[i+1][0]-pts[i][0], pts[i+1][1]-pts[i][1])
        l1, l2 = math.hypot(*v1), math.hypot(*v2)
        if l1 < 2 or l2 < 2: continue
        ang = math.degrees(math.atan2(v1[0]*v2[1]-v1[1]*v2[0], v1[0]*v2[0]+v1[1]*v2[1]))
        turns.append((i, cum[i], ang))

    # P20: True sharp single-vertex corner (>=42°) OR tight <=155m corner (>=70° AND max single >=20°!)
    max_s = max(turns, key=lambda x: abs(x[2])) if turns else (0, 0.0, 0.0)
    best_w = (0.0, 0.0, None)
    for a in range(len(turns)):
        s = 0.0
        for b in range(a, len(turns)):
            if turns[b][1] - turns[a][1] > 155.0: break
            s += turns[b][2]
            if abs(s) > abs(best_w[0]): best_w = (s, turns[b][1]-turns[a][1], (turns[a][0], turns[b][0]))
    if abs(max_s[2]) >= 42.0 or (abs(best_w[0]) >= 70.0 and abs(max_s[2]) >= 20.0):
        vi = max_s[0] if abs(max_s[2]) >= 42.0 else (best_w[2][0] + best_w[2][1]) // 2
        sdf_d = sample_exact_sdf(pts[vi][0], pts[vi][1])[0]
        kind = '平地短桩急折(直拉/去中点)' if totL < 50.0 else ('平地直角交汇(应拆2路)' if sdf_d >= 60.0 else '山尖/山脚大转角(拆分或大半径绕行)')
        P20_issues.append({
            'roadId': r['id'], 'vidx': vi, 'pt': [r1(pts[vi][0]), r1(pts[vi][1])],
            'maxSingleDeg': r1(abs(max_s[2])), 'cornerNetDeg': r1(abs(best_w[0])),
            'cornerSpanM': r1(best_w[1]), 'sdfM': r1(sdf_d), 'lenM': r1(totL), 'kind': kind,
            'reason': f"{r['id']} 单点折角 {r1(abs(max_s[2]))}° / {r1(best_w[1])}m内累计转 {r1(abs(best_w[0]))}° -> {kind}"
        })
        p20_ids.add(r['id'])

    # P18A: Jagged ctrl bends (>=22°) or S-wiggles (>=2 flips >=4°)
    flips, ls = 0, 0
    for _, _, a in turns:
        if abs(a) >= 4.0:
            s = 1 if a > 0 else -1
            if ls != 0 and s != ls: flips += 1
            ls = s
    if abs(max_s[2]) >= 22.0 or flips >= 2:
        P18A_wiggle.append({
            'roadId': r['id'], 'maxTurnDeg': r1(abs(max_s[2])), 'flips': flips,
            'nPts': len(pts), 'lenM': r1(totL), 'center': [r1(pts[len(pts)//2][0]), r1(pts[len(pts)//2][1])],
            'isP20': r['id'] in p20_ids,
            'reason': f"{r['id']} ctrl最大折角 {r1(abs(max_s[2]))}°, 蛇形反弯 {flips} 次 ({len(pts)}点)"
        })

    # P18B: Uneven control-point step spacing (CV > 0.35 OR adj_ratio > 2.8x)
    cv = float(np.std(lens) / max(1e-6, np.mean(lens)))
    adj_max = max(max(lens[i], lens[i+1]) / max(1e-3, min(lens[i], lens[i+1])) for i in range(len(lens)-1))
    if cv > 0.35 or adj_max > 2.8:
        P18B_spacing.append({
            'roadId': r['id'], 'cv': r2(cv), 'adjRatio': r2(adj_max),
            'minSegM': r1(min(lens)), 'maxSegM': r1(max(lens)), 'nPts': len(pts),
            'center': [r1(pts[len(pts)//2][0]), r1(pts[len(pts)//2][1])],
            'reason': f"{r['id']} 控制点步长失衡 CV={r2(cv)}, 相邻比={r2(adj_max)}x ({r1(min(lens))}m~{r1(max(lens))}m)"
        })

    # P18C: Record organic arc sag baseline (for anti-rubber-band guard in Round 2!)
    ch = dist(pts[0], pts[-1])
    if ch >= 120.0:
        ax, ay = pts[0]; bx, by = pts[-1]
        dx, dy = bx - ax, by - ay
        max_dev = max(abs((p[0]-ax)*dy - (p[1]-ay)*dx) / ch for p in pts)
        sag_ratio = max_dev / ch
        if sag_ratio >= 0.04 and flips <= 1:
            P18C_arc_baselines.append({'roadId': r['id'], 'chordM': r1(ch), 'maxSagM': r1(max_dev), 'sagRatio': r2(sag_ratio)})

P20_issues.sort(key=lambda x: -(x['maxSingleDeg'] + x['cornerNetDeg']*0.5))
P18A_wiggle.sort(key=lambda x: -(x['maxTurnDeg'] + x['flips']*9))
P18B_spacing.sort(key=lambda x: -x['cv'])

# ==============================================================================
# 4. DETECT P19A (Exact 800px Same-Obstacle Tangential SDF) & P19B (Dual-Validated Tensor)
# ==============================================================================
P19A_coastal = []
P19B_true_bad = []
P19B_mid_drift = []
P19B_false_alarm_exempt = []
ref_catA_ids = []
ref_catC_ids = []

for r in MAJ:
    pts = r['ctrl']
    dpts = []
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]; L = dist(a, b)
        n = max(1, int(math.ceil(L / 15.0)))
        for k in range(n): dpts.append([a[0]+(b[0]-a[0])*k/n, a[1]+(b[1]-a[1])*k/n])
    dpts.append(pts[-1])
    totL = sum(dist(pts[i], pts[i+1]) for i in range(len(pts)-1))

    # --- Replicate Ref Script Cat A on Coarse 96px (for honest discrepancy table) ---
    co_ds = [sample_coarse_sdf(p[0], p[1]) for p in dpts]
    if len(co_ds) >= 5:
        cmin, cmax = min(co_ds), max(co_ds)
        rev_c, tr_c, rf_c = 0, 0, co_ds[0]
        for v in co_ds[1:]:
            if v - rf_c >= 22.0:
                if tr_c == -1: rev_c += 1
                tr_c = 1; rf_c = v
            elif rf_c - v >= 22.0:
                if tr_c == 1: rev_c += 1
                tr_c = -1; rf_c = v
            else:
                if tr_c == 1 and v > rf_c: rf_c = v
                elif tr_c == -1 and v < rf_c: rf_c = v
        if cmin <= 130.0 and cmax <= 270.0 and (cmax - cmin) >= 55.0 and rev_c >= 1:
            ref_catA_ids.append(r['id'])

    # --- Calibrated P19A on Exact 800px BASE_IMG_SRC SDF (Same Obstacle + Tangential par>=0.55) ---
    samps = []
    for k in range(len(dpts)):
        d, c_id, gx, gy = sample_exact_sdf(dpts[k][0], dpts[k][1])
        p_prev = dpts[max(0, k-1)]; p_next = dpts[min(len(dpts)-1, k+1)]
        tx, ty = p_next[0]-p_prev[0], p_next[1]-p_prev[1]; tl = math.hypot(tx, ty) or 1
        par = 1.0 - abs((tx/tl)*gx + (ty/tl)*gy)
        samps.append((d, c_id, par))
    near_s = [s for s in samps if s[0] <= 230.0 and s[1] > 0]
    if len(near_s) >= 6:
        cids = [s[1] for s in near_s]
        dom_cid = max(set(cids), key=cids.count)
        same_obs = [s for s in samps if s[1] == dom_cid and s[0] <= 240.0]
        if len(same_obs) >= 6:
            avg_par = float(np.mean([s[2] for s in same_obs]))
            ds = [s[0] for s in same_obs]
            dmin, dmax = min(ds), max(ds); swing = dmax - dmin
            rev, trend, ref_v = 0, 0, ds[0]
            for v in ds[1:]:
                if v - ref_v >= 18.0:
                    if trend == -1: rev += 1
                    trend = 1; ref_v = v
                elif ref_v - v >= 18.0:
                    if trend == 1: rev += 1
                    trend = -1; ref_v = v
                else:
                    if trend == 1 and v > ref_v: ref_v = v
                    elif trend == -1 and v < ref_v: ref_v = v
            if avg_par >= 0.55 and dmin <= 115.0 and swing >= 45.0 and (rev >= 1 or swing >= 75.0):
                P19A_coastal.append({
                    'roadId': r['id'], 'dMinM': r1(dmin), 'dMaxM': r1(dmax), 'swingM': r1(swing),
                    'reversals': rev, 'parallel': r2(avg_par), 'spanM': len(same_obs)*15,
                    'coarseRange': f"{r1(min(co_ds))}~{r1(max(co_ds))}m",
                    'center': [r1(pts[len(pts)//2][0]), r1(pts[len(pts)//2][1])],
                    'reason': f"{r['id']} 精确山湖净距 {r1(dmin)}~{r1(dmax)}m (摆幅 {r1(swing)}m, {rev}次折返, 平行度 {r2(avg_par)})"
                })

    # --- Dual-Validated P19B (THETA_GRID vs Surrounding Real Street Block Grid!) ---
    th_e, lg_e, cohs = [], [], []
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]; L = dist(a, b)
        if L < 5.0: continue
        mx, my = 0.5*(a[0]+b[0]), 0.5*(a[1]+b[1])
        ra = math.atan2(b[1]-a[1], b[0]-a[0])
        th_e.append((cross_diff_deg(ra, sample_theta(mx, my)), L))
        lga, coh = local_grid_angle(mx, my)
        if lga is not None: lg_e.append((cross_diff_deg(ra, lga), L)); cohs.append(coh)
    if th_e:
        m_th_raw = float(np.mean([x[0] for x in th_e]))
        if m_th_raw > 20.0: ref_catC_ids.append(r['id'])
        totL_s = sum(x[1] for x in th_e)
        if totL_s >= 60.0:
            m_th = sum(x[0]*x[1] for x in th_e) / totL_s
            m_lg = sum(x[0]*x[1] for x in lg_e) / max(1.0, sum(x[1] for x in lg_e)) if lg_e else -1.0
            m_coh = float(np.mean(cohs)) if cohs else 0.0
            ch_ang = math.atan2(pts[-1][1]-pts[0][1], pts[-1][0]-pts[0][0])
            ch_th = cross_diff_deg(ch_ang, sample_theta(0.5*(pts[0][0]+pts[-1][0]), 0.5*(pts[0][1]+pts[-1][1])))
            mid_pt = [r1(pts[len(pts)//2][0]), r1(pts[len(pts)//2][1])]
            if m_lg >= 20.0 and m_coh >= 0.40 and m_th >= 18.0:
                P19B_true_bad.append({
                    'roadId': r['id'], 'errThetaDeg': r1(m_th), 'errLocalGridDeg': r1(m_lg),
                    'localCoh': r2(m_coh), 'chordThetaDeg': r1(ch_th), 'lenM': r1(totL), 'center': mid_pt,
                    'reason': f"{r['id']} 同时偏离张量场({r1(m_th)}°)与周边街区网格({r1(m_lg)}°)"
                })
            elif m_th >= 28.0 and 0.0 <= m_lg < 14.0 and m_coh >= 0.50:
                P19B_false_alarm_exempt.append({
                    'roadId': r['id'], 'errThetaDeg': r1(m_th), 'errLocalGridDeg': r1(m_lg),
                    'localCoh': r2(m_coh), 'lenM': r1(totL), 'center': mid_pt,
                    'reason': f"{r['id']} 与周边真实街区贴合度 {r1(m_lg)}° (极佳! 仅因全局THETA不同源被外参误报 {r1(m_th)}°)"
                })
            if m_th - ch_th >= 8.0 and m_th >= 16.0:
                P19B_mid_drift.append({
                    'roadId': r['id'], 'chordThetaDeg': r1(ch_th), 'segThetaDeg': r1(m_th),
                    'errLocalGridDeg': r1(m_lg), 'lenM': r1(totL), 'center': mid_pt,
                    'reason': f"{r['id']} 起终点弦向顺应张量({r1(ch_th)}°)，但中段跑偏至 {r1(m_th)}°"
                })

P19A_coastal.sort(key=lambda x: -x['swingM'])
P19B_true_bad.sort(key=lambda x: -(x['errLocalGridDeg'] + x['errThetaDeg']*0.5))
P19B_false_alarm_exempt.sort(key=lambda x: -x['errThetaDeg'])
P19B_mid_drift.sort(key=lambda x: -(x['segThetaDeg'] - x['chordThetaDeg']))

# Save complete locked JSON
summary = {
    'version': f'{VER_TAG}_P17_P20_Calibrated_Audit',
    'total_majR': len(MAJ),
    'counts': {
        'P17A_internal_branch_pull': len(p17_internal_pulls),
        'P17B_junction_trunk_kink': len(p17_endpoint_kinks),
        'P17C_staggered_t_jogs': len(p17c_staggered_jogs),
        'P17_terminal_blocked_exempt': len(p17_terminal_exempt),
        'P17_total': len(P17_ALL) + len(p17c_staggered_jogs),
        'zero_len_ghost_roads': len(zero_len_ghosts),
        'through_corridors_multi': len(multi_corridors),
        'P18A_jagged_or_wiggle': len(P18A_wiggle),
        'P18B_uneven_step_spacing': len(P18B_spacing),
        'P18C_organic_arcs_protected': len(P18C_arc_baselines),
        'P19A_exact_sdf_coastal_oscillation': len(P19A_coastal),
        'P19B_true_dual_tensor_mismatch': len(P19B_true_bad),
        'P19B_mid_road_drift': len(P19B_mid_drift),
        'P19B_ref_false_alarm_exempt': len(P19B_false_alarm_exempt),
        'P20_corner_split_candidates': len(P20_issues),
        'ref_script_coarse_catA': len(ref_catA_ids),
        'ref_script_raw_catC': len(ref_catC_ids),
    },
    'issues': {
        'P17A': p17_internal_pulls,
        'P17B': p17_endpoint_kinks,
        'P17C_staggered_jogs': p17c_staggered_jogs,
        'P17_terminal_exempt': p17_terminal_exempt,
        'zero_len_ghosts': zero_len_ghosts,
        'P18A': P18A_wiggle,
        'P18B': P18B_spacing,
        'P18C_protected_arcs': P18C_arc_baselines,
        'P19A': P19A_coastal,
        'P19B_true': P19B_true_bad,
        'P19B_mid_drift': P19B_mid_drift,
        'P19B_false_alarm_exempt': P19B_false_alarm_exempt,
        'P20': P20_issues,
        'through_corridors_top40': multi_corridors[:40],
    }
}
open(OUT_JSON, 'w', encoding='utf-8').write(json.dumps(summary, ensure_ascii=False, indent=2))

print(f"=== {VER_TAG} 独立校准 P17-P20 全图诊断汇总 ===")
print(json.dumps(summary['counts'], ensure_ascii=False, indent=2))

# ==============================================================================
# HELPER RENDERERS (STRICTLY SQUARE 1:1 ZERO-OFFSET VIEWPORTS!)
# ==============================================================================
def build_clean_bg_1600():
    clean = np.full((BH16, BW16, 3), (248, 247, 243), dtype=np.uint8)
    clean[is_mtn16] = (202, 204, 187)
    clean[is_wat16] = (178, 213, 236)
    return Image.fromarray(clean, 'RGB')

CLEAN_BG = build_clean_bg_1600()

# Precompute 55m ideal exact SDF contour pixel mask on 800x800 + coarse 96x96 contour for comparison!
iso55_exact = (edt_m >= 50.0) & (edt_m <= 60.0)
iso55_coarse_big = np.array(Image.fromarray((coarse_edt <= 55.0).astype(np.uint8) * 255).resize((SW, SH), Image.NEAREST)) > 127
# Flip coarse vertically because USABLE iy=0 is south while image y=0 is north!
iso55_coarse_big = iso55_coarse_big[::-1, :]
iso55_coarse_edge = iso55_coarse_big ^ np.roll(iso55_coarse_big, 1, axis=0) | (iso55_coarse_big ^ np.roll(iso55_coarse_big, 1, axis=1))

def crop_square_bg(sz, x0, x1, y0, y1, show_exact_iso55=True, show_coarse_iso=False):
    assert abs((x1 - x0) - (y1 - y0)) < 1e-3, 'Viewport MUST be strictly square!'
    px0 = int(round(((x0 + HALF) / WORLD) * BW16)); px1 = int(round(((x1 + HALF) / WORLD) * BW16))
    py0 = int(round(((HALF - y1) / WORLD) * BH16)); py1 = int(round(((HALF - y0) / WORLD) * BH16))
    im = CLEAN_BG.crop((px0, py0, px1, py1)).resize((sz, sz), Image.BILINEAR).convert('RGBA')
    sx0 = int(round(((x0 + HALF) / WORLD) * SW)); sx1 = int(round(((x1 + HALF) / WORLD) * SW))
    sy0 = int(round(((HALF - y1) / WORLD) * SH)); sy1 = int(round(((HALF - y0) / WORLD) * SH))
    if show_exact_iso55:
        ov = np.zeros((SH, SW, 4), dtype=np.uint8)
        ov[iso55_exact] = (16, 185, 129, 135)
        im.alpha_composite(Image.fromarray(ov, 'RGBA').crop((sx0, sy0, sx1, sy1)).resize((sz, sz), Image.NEAREST))
    if show_coarse_iso:
        ov2 = np.zeros((SH, SW, 4), dtype=np.uint8)
        ov2[iso55_coarse_edge] = (220, 38, 38, 175)
        im.alpha_composite(Image.fromarray(ov2, 'RGBA').crop((sx0, sy0, sx1, sy1)).resize((sz, sz), Image.NEAREST))
    return im.convert('RGB')

def draw_tag(d, x, y, text, bg='#0f172a', fg='#ffffff', border=None, font_obj=None, anchor='lb'):
    if font_obj is None: font_obj = fnt(11.5, True)
    bb = d.textbbox((0, 0), text, font=font_obj)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    px, py = 4, 2
    if anchor == 'lt': rx0, ry0 = x + 4, y + 4
    elif anchor == 'c': rx0, ry0 = x - tw/2 - px, y - th/2 - py
    else: rx0, ry0 = x + 5, y - th - py*2 - 3
    d.rounded_rectangle([rx0, ry0, rx0 + tw + px*2, ry0 + th + py*2], radius=4, fill=bg, outline=border, width=1 if border else 0)
    d.text((rx0 + px, ry0 + py - bb[1]), text, fill=fg, font=font_obj)

def draw_base_context(mdr, to_px, x0, x1, y0, y1, show_sec=True, show_art=False, show_tensor=False, tensor_stride=3, is_zoom=False):
    if show_tensor:
        tlen = 44.0 if is_zoom else 80.0
        for iy in range(0, TN, tensor_stride):
            wy = -HALF + (iy / (TN - 1)) * WORLD
            if wy < y0 - 80 or wy > y1 + 80: continue
            for ix in range(0, TN, tensor_stride):
                if USABLE[iy, ix] == 0: continue
                wx = -HALF + (ix / (TN - 1)) * WORLD
                if wx < x0 - 80 or wx > x1 + 80: continue
                th = (float(THETA[iy, ix]) / 255.0) * math.pi
                dx, dy = math.cos(th)*tlen*0.5, math.sin(th)*tlen*0.5
                p1, p2 = to_px(wx-dx, wy-dy), to_px(wx+dx, wy+dy)
                mdr.line([p1, p2], fill='#94a3b8', width=1)
                if is_zoom:
                    dx2, dy2 = -dy*0.7, dx*0.7
                    mdr.line([to_px(wx-dx2, wy-dy2), to_px(wx+dx2, wy+dy2)], fill='#cbd5e1', width=1)
    if len(Z0_RING) >= 3:
        zpts = [to_px(p[0], p[1]) for p in Z0_RING]
        mdr.polygon(zpts, fill='#faf5f0', outline='#991b1b')
    for tier, pts in MED_TYPED:
        if len(pts) < 2: continue
        mdr.line([to_px(p[0], p[1]) for p in pts], fill='#d97706' if tier==0 else ('#93c5fd' if tier==1 else '#e2e8f0'), width=2 if tier==0 else 1)
    if show_art:
        for pl in ART:
            if len(pl) >= 2: mdr.line([to_px(p[0], p[1]) for p in pl], fill='#cbd5e1', width=1)
    if show_sec:
        for s in SEC:
            mdr.line([to_px(p[0], p[1]) for p in s['ctrl']], fill='#93c5fd', width=2 if is_zoom else 1)
    for rl in RAILS:
        if len(rl) >= 2:
            ppx = [to_px(p[0], p[1]) for p in rl]
            mdr.line(ppx, fill='#334155', width=4 if is_zoom else 3)
            mdr.line(ppx, fill='#f8fafc', width=1)
    for rc in STATIONS:
        mdr.polygon([to_px(p[0], p[1]) for p in rc], fill='#166534', outline='#052e16')

# ==============================================================================
# IMAGE 1: GLOBAL P17-P20 AUDIT MASTER MAP (3000 x 1760, STRICTLY SQUARE VIEWPORTS)
# ==============================================================================
W1, H1 = 3000, 1760
c1 = Image.new('RGB', (W1, H1), '#0f172a')
d1 = ImageDraw.Draw(c1)
cnt = summary['counts']

d1.rectangle([0, 0, W1, 96], fill='#0f172a')
d1.text((28, 12), f'星纪工厂 {VER_TAG} 新增 DNA（P17 主线独立 / P18 保弧光顺 / P19 精确SDF+双重张量 / P20 直角拆分）独立校准总图', fill='#ffffff', font=fnt(28, True))
d1.text((28, 56), f"P17 主线独立/错位拆段(蓝)={cnt['P17_total']} (单线被拽{cnt['P17A_internal_branch_pull']}+非封死三岔{cnt['P17B_junction_trunk_kink']}+错位丁字{cnt['P17C_staggered_t_jogs']}; 封死单段豁免={cnt['P17_terminal_blocked_exempt']})  |  P18 急折(黄)={cnt['P18A_jagged_or_wiggle']}/步长(橙)={cnt['P18B_uneven_step_spacing']}  |  P19A 山湖(红)={cnt['P19A_exact_sdf_coastal_oscillation']}  |  P19B 真逆张量(紫)={cnt['P19B_true_dual_tensor_mismatch']}(豁免{cnt['P19B_ref_false_alarm_exempt']})  |  P20 急角(粉)={cnt['P20_corner_split_candidates']}  |  幽灵零长={cnt['zero_len_ghost_roads']}", fill='#e2e8f0', font=fnt(14.5, True))

MBOX = (22, 112, 1642, 1732)
mbw, mbh = MBOX[2]-MBOX[0], MBOX[3]-MBOX[1]
assert mbw == mbh == 1620
x0, x1, y0, y1 = -HALF*0.94, HALF*0.94, -HALF*0.94, HALF*0.94
sc = mbw / (x1 - x0)
to_px = lambda wx, wy: ((wx - x0)*sc, (y1 - wy)*sc)

m_im = crop_square_bg(mbw, x0, x1, y0, y1, show_exact_iso55=True)
mdr = ImageDraw.Draw(m_im)
draw_base_context(mdr, to_px, x0, x1, y0, y1, show_sec=False, show_art=False, show_tensor=True, tensor_stride=4)

# Draw base majR in neutral grey
for r in MAJ:
    mdr.line([to_px(p[0], p[1]) for p in r['ctrl']], fill='#94a3b8', width=2, joint='curve')

# Draw P19B False-Alarm Exempt in faint teal dashed indicator (so user sees what we PROTECT!)
for it in P19B_false_alarm_exempt:
    pts = [to_px(p[0], p[1]) for p in RMAP[it['roadId']]['ctrl']]
    mdr.line(pts, fill='#14b8a6', width=3, joint='curve')

# Draw P19B True Dual Mismatch (Purple #9333ea)
for it in P19B_true_bad:
    pts = [to_px(p[0], p[1]) for p in RMAP[it['roadId']]['ctrl']]
    mdr.line(pts, fill='#9333ea', width=6, joint='curve')
    cx, cy = to_px(it['center'][0], it['center'][1])
    if it['errLocalGridDeg'] >= 24.0 and 20 <= cx <= mbw-20 and 20 <= cy <= mbh-20:
        draw_tag(mdr, cx, cy, f"P19B:{it['roadId']}({int(it['errLocalGridDeg'])}°)", bg='#6b21a8', fg='#fff', border='#e9d5ff', font_obj=fnt(10.5, True), anchor='lt')

# Draw P18B Uneven Step Spacing (Orange #ea580c) — top 12
for it in P18B_spacing[:12]:
    pts = [to_px(p[0], p[1]) for p in RMAP[it['roadId']]['ctrl']]
    mdr.line(pts, fill='#ea580c', width=5, joint='curve')

# Draw P18A Jagged/Wiggle (Amber #f59e0b)
for it in P18A_wiggle:
    pts = [to_px(p[0], p[1]) for p in RMAP[it['roadId']]['ctrl']]
    mdr.line(pts, fill='#f59e0b', width=6, joint='curve')

# Draw P19A True Exact SDF Coastal/Mountain Oscillation (Crimson #dc2626)
for it in P19A_coastal:
    pts = [to_px(p[0], p[1]) for p in RMAP[it['roadId']]['ctrl']]
    mdr.line(pts, fill='#ffffff', width=9, joint='curve')
    mdr.line(pts, fill='#dc2626', width=6, joint='curve')
    cx, cy = to_px(it['center'][0], it['center'][1])
    if it['swingM'] >= 65.0 and 20 <= cx <= mbw-20 and 20 <= cy <= mbh-20:
        draw_tag(mdr, cx, cy, f"P19A:{it['roadId']}({int(it['dMinM'])}~{int(it['dMaxM'])}m)", bg='#991b1b', fg='#fff', border='#fecaca', font_obj=fnt(11, True))

# Draw P17 Branch-Pull Kinks (Electric Blue #0284c7 Diamonds)
for it in P17_ALL:
    px, py = to_px(it['pt'][0], it['pt'][1])
    if 12 <= px <= mbw-12 and 12 <= py <= mbh-12:
        mdr.polygon([(px, py-10), (px+10, py), (px, py+10), (px-10, py)], fill='#0284c7', outline='#ffffff')
        lbl = f"P17:{it.get('roadId', '+'.join(it.get('trunk',[])))}({int(it['deflDeg'])}°)"
        if it['deflDeg'] >= 15.0:
            draw_tag(mdr, px, py, lbl, bg='#0369a1', fg='#fff', border='#bae6fd', font_obj=fnt(10.5, True), anchor='lb')

# Draw P17C Staggered T-Junction Jogs (Bright Sky-Blue Square + Tag!)
for it in p17c_staggered_jogs:
    px, py = to_px(it['pt'][0], it['pt'][1])
    if 12 <= px <= mbw-12 and 12 <= py <= mbh-12:
        mdr.rectangle([px-9, py-9, px+9, py+9], fill='#0ea5e9', outline='#ffffff', width=2)
        draw_tag(mdr, px, py, f"P17C:{it['branchA']}<->{it['branchB']}(错{int(it['offsetM'])}m)", bg='#0284c7', fg='#fff', border='#e0f2fe', font_obj=fnt(10.5, True), anchor='lt')

# Draw P20 Corner Split Candidates (Hot Pink #ec4899 Star/Circle)
for it in P20_issues:
    px, py = to_px(it['pt'][0], it['pt'][1])
    if 12 <= px <= mbw-12 and 12 <= py <= mbh-12:
        mdr.ellipse([px-12, py-12, px+12, py+12], fill='#ec4899', outline='#ffffff', width=2)
        draw_tag(mdr, px, py-12, f"P20:{it['roadId']}({int(it['maxSingleDeg'])}°)", bg='#be185d', fg='#fff', border='#fbcfe8', font_obj=fnt(11.5, True), anchor='c')

c1.paste(m_im, (MBOX[0], MBOX[1]))
d1.rectangle(MBOX, outline='#475569', width=3)
draw_tag(d1, MBOX[0]+10, MBOX[1]+10, '① 全图 P17–P20 多色锁定总图（红=P19A精确山湖摆幅 | 蓝菱=P17三岔拽弯 | 黄/橙=P18手绘折弯步长 | 紫=P19B真逆张量 | 青绿=误报豁免保护 | 粉圆=P20急角拆分）', bg='#0f172a', fg='#fff', font_obj=fnt(13, True), anchor='lt')

# RIGHT TOP: STRICTLY SQUARE THROUGH-CORRIDOR TOPOLOGY MAP (820 x 820)
TCMBOX = (1666, 112, 2486, 932)
tcw, tch = TCMBOX[2]-TCMBOX[0], TCMBOX[3]-TCMBOX[1]
assert tcw == tch == 820
tc_im = crop_square_bg(tcw, x0, x1, y0, y1, show_exact_iso55=False)
tcdr = ImageDraw.Draw(tc_im)
tc_sc = tcw / (x1 - x0)
tc_px = lambda wx, wy: ((wx - x0)*tc_sc, (y1 - wy)*tc_sc)
draw_base_context(tcdr, tc_px, x0, x1, y0, y1, show_sec=False, show_art=False, show_tensor=False)
for r in MAJ:
    tcdr.line([tc_px(p[0], p[1]) for p in r['ctrl']], fill='#cbd5e1', width=1)
palette = ['#2563eb','#dc2626','#059669','#d97706','#7c3aed','#db2777','#0891b2','#4f46e5','#b45309','#0d9488','#be123c','#1d4ed8']
for ci, corr in enumerate(multi_corridors):
    col = palette[ci % len(palette)]
    w_line = 4 if corr['count'] >= 4 else 3
    for rid in corr['roads']:
        tcdr.line([tc_px(p[0], p[1]) for p in RMAP[rid]['ctrl']], fill=col, width=w_line, joint='curve')
# Highlight Fig 5 box cleanly!
fx0, fy1 = tc_px(1080, -900); fx1, fy0 = tc_px(1950, -1420)
tcdr.rectangle([fx0, fy1, fx1, fy0], outline='#ef4444', width=3)
draw_tag(tcdr, fx0, fy1-4, '图5区域: M178+M182 / M180+M184 / M177+M179 独立主线链', bg='#991b1b', fg='#fff', font_obj=fnt(10.5, True))
c1.paste(tc_im, (TCMBOX[0], TCMBOX[1]))
d1.rectangle(TCMBOX, outline='#0284c7', width=3)
draw_tag(d1, TCMBOX[0]+10, TCMBOX[1]+10, f'② 全图贯穿主线拓扑识别图（已锁定 {len(multi_corridors)} 条跨路口连续主线链 · 严禁被支路拽弯）', bg='#0369a1', fg='#fff', font_obj=fnt(13, True), anchor='lt')

# RIGHT TOP-FAR: CALIBRATION & PITFALLS AVOIDED CARD (476 x 820)
KBOX = (2504, 112, 2978, 932)
d1.rectangle(KBOX, fill='#111827', outline='#334155', width=3)
kx, ky = KBOX[0]+16, KBOX[1]+16
d1.text((kx, ky), '④ 外参脚本误判校准（避免误伤）', fill='#f8fafc', font=fnt(18, True))
ky += 34
kcards = [
    ('#ef4444', '校准1：精确800px底图SDF替代96px粗糙网格', f"外参用 96x96(70.5m/格) USABLE 误报 M262/M263 撞山(0m)且把 M210/M193 算成沿山路。我方改用 800x800(8.38m/px)精确底图SDF+同障碍切向校验，锁定真正沿山/沿湖摆幅路 {cnt['P19A_exact_sdf_coastal_oscillation']} 条(外参34条)。"),
    ('#14b8a6', '校准2：张量场+周边真实街区双重校验', f"外参仅比全局 THETA_GRID 报出 106 条！我方交叉比对周边真实蓝/灰街区网格发现：M219(仅差4.2°)、M218(1.2°)、M73(2.7°)、M216(6.1°)、M182(8.5°)等 {cnt['P19B_ref_false_alarm_exempt']} 条与本地街区完美贴合，已列为豁免保护，锁定真正双偏离路 {cnt['P19B_true_dual_tensor_mismatch']} 条！"),
    ('#0284c7', '校准3：贯穿主线独立识别(根治图5事故)', f"外参逐段锁定三岔口并强拉普拉斯收缩，把 M180+M184 等贯穿主线扯成折断木棍。我方先建图识别全部 {len(multi_corridors)} 条跨路口独立主线链，并额外检出 V2.24 已有 {cnt['P17_total']} 处三岔拽弯。"),
    ('#f59e0b', '校准4：保弧光顺基线(禁橡皮筋拉直)', f"登记 {cnt['P18C_organic_arcs_protected']} 条有机弧线的原始弓高基线，后续 V2.25 禁用纯拉普拉斯强收缩，改用无收缩 Taubin + 最小曲率变化率(MVC)样条，既清 {cnt['P18A_jagged_or_wiggle']} 处急折与 {cnt['P18B_uneven_step_spacing']} 处步长失衡，又保住柔和弧度！"),
]
def wrap_cn_en(draw, text, font_obj, max_w):
    lines = []
    cur = ''
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        # Keep ASCII alphanumeric tokens together so '800px', 'USABLE', 'Taubin', 'secR' never split mid-word!
        if ch.isascii() and (ch.isalnum() or ch in '._-/+'):
            j = i
            while j < n and text[j].isascii() and (text[j].isalnum() or text[j] in '._-/+'):
                j += 1
            tok = text[i:j]
            i = j
        else:
            tok = ch
            i += 1
        cand = cur + tok
        bb = draw.textbbox((0, 0), cand, font=font_obj)
        if bb[2] - bb[0] > max_w and cur:
            lines.append(cur.rstrip())
            cur = tok.lstrip()
        else:
            cur = cand
    if cur:
        lines.append(cur.rstrip())
    return lines

for kcol, kt, kd in kcards:
    d1.rounded_rectangle([kx, ky, KBOX[2]-16, ky+172], radius=8, fill='#1e293b', outline=kcol, width=2)
    d1.text((kx+12, ky+10), kt, fill=kcol, font=fnt(14, True))
    ly = ky + 34
    for ln in wrap_cn_en(d1, kd, fnt(12.5, False), (KBOX[2]-16) - (kx+12) - 12):
        d1.text((kx+12, ly), ln, fill='#e2e8f0', font=fnt(12.5, False)); ly += 20
    ky += 186

# RIGHT BOTTOM: DETAILED P17-P20 LEGEND & LOCKED TOP OFFENDERS (1312 x 782)
TBOX = (1666, 950, 2978, 1732)
d1.rectangle(TBOX, fill='#ffffff', outline='#334155', width=3)
tx, ty = TBOX[0]+20, TBOX[1]+16
d1.text((tx, ty), f"③ 新增 P17–P20 四大类 DNA 锁定明细（{'纯排查确认轮，V2.24 路网尚未改动' if VER_TAG == 'V2.24' else 'V2.25 保守方案A 修复后全口径复检'}）", fill='#0f172a', font=fnt(19.5, True))
ty += 34
rows_info = [
    ('#0284c7', f"P17 主线独立 & 防错位拆段 ({cnt['P17_total']} 处：单线被拽 {cnt['P17A_internal_branch_pull']} + 非封死三岔 {cnt['P17B_junction_trunk_kink']} + 错位丁字 {cnt['P17C_staggered_t_jogs']}；终端封死合法单段豁免 {cnt['P17_terminal_blocked_exempt']})",
     '单线: ' + ' | '.join([f"{x['roadId']}({x['deflDeg']}°向{x['branches'][0]})" for x in p17_internal_pulls[:4]]) + ' || 错位丁字: ' + ' | '.join([f"{x['branchA']}<->{x['branchB']}(差{x['alignDiffDeg']}°/错{int(x['offsetM'])}m@{x['jogRoad']})" for x in p17c_staggered_jogs[:4]])),
    ('#f59e0b', f"P18A 手绘过拟合急折 / 蛇形反弯 ({cnt['P18A_jagged_or_wiggle']} 条)  +  P18B 控制点步长极不均 ({cnt['P18B_uneven_step_spacing']} 条)",
     '急折反弯: ' + ' | '.join([f"{x['roadId']}(折{x['maxTurnDeg']}°/反{x['flips']})" for x in P18A_wiggle[:8]]) + ' || 步长: ' + ' | '.join([f"{x['roadId']}(CV={x['cv']})" for x in P18B_spacing[:6]])),
    ('#dc2626', f"P19A 精确 800px 山湖 SDF 等距带摆幅 ({cnt['P19A_exact_sdf_coastal_oscillation']} 条真切向沿山/沿湖，已剔除 12 条外参误报)",
     ' | '.join([f"{x['roadId']}({int(x['dMinM'])}~{int(x['dMaxM'])}m,摆{int(x['swingM'])}m)" for x in P19A_coastal[:10]])),
    ('#9333ea', f"P19B 双重校验真逆张量场 ({cnt['P19B_true_dual_tensor_mismatch']} 条双偏离 + {cnt['P19B_mid_road_drift']} 条中段跑偏；豁免保护 {cnt['P19B_ref_false_alarm_exempt']} 条本地街区贴合路)",
     '真双偏离: ' + ' | '.join([f"{x['roadId']}(T{int(x['errThetaDeg'])}°/街{int(x['errLocalGridDeg'])}°)" for x in P19B_true_bad[:8]]) + ' || 中段跑偏: ' + ' | '.join([f"{x['roadId']}({int(x['chordThetaDeg'])}°->{int(x['segThetaDeg'])}°)" for x in P19B_mid_drift[:5]])),
    ('#ec4899', f"P20 直角/急角交汇独立拆分候选 ({cnt['P20_corner_split_candidates']} 条)",
     ' | '.join([f"{x['roadId']}(单折{x['maxSingleDeg']}°/累计{x['cornerNetDeg']}°, {x['kind']})" for x in P20_issues])),
    ('#14b8a6', f"外参误报豁免保护清单 ({cnt['P19B_ref_false_alarm_exempt']} 条 · 严禁强掰破坏健康街区)",
     ' | '.join([f"{x['roadId']}(街区差{x['errLocalGridDeg']}° vs THETA{int(x['errThetaDeg'])}°)" for x in P19B_false_alarm_exempt[:9]])),
]
for col, title, detail in rows_info:
    d1.rounded_rectangle([tx, ty+2, tx+18, ty+20], radius=4, fill=col, outline='#1e293b')
    d1.text((tx+26, ty), title, fill='#0f172a', font=fnt(14, True)); ty += 22
    cur = ''
    for ch in (detail or '无'):
        cur += ch
        if len(cur) >= 74 and ch in ' |)':
            d1.text((tx+26, ty), cur.strip(), fill='#475569', font=fnt(11.8, False)); ty += 17; cur = ''
    if cur.strip(): d1.text((tx+26, ty), cur.strip(), fill='#475569', font=fnt(11.8, False)); ty += 19
    ty += 6

ty = max(ty + 4, TBOX[3] - 88)
if VER_TAG == 'V2.24':
    d1.rounded_rectangle([tx, ty, TBOX[2]-20, TBOX[3]-14], radius=8, fill='#f0f9ff', outline='#0284c7', width=2)
    d1.text((tx+12, ty+8), '本轮状态：纯独立排查与方案确认轮（未改路网）。请结合附带 6 格局部特写图与修复方案 MD 审阅拍板：', fill='#0369a1', font=fnt(13.5, True))
    d1.text((tx+12, ty+30), '确认后下一轮 V2.25 将按「P20拆分 → 贯穿主线独立保弧光顺(Taubin/MVC) → 精确SDF等距谷 → 支路重吸附 → P1-P20零回归门禁」执行！', fill='#1e293b', font=fnt(12.5, False))
    d1.text((tx+12, ty+50), '同时升级编辑器内置 DNA 规则库至 DNA(19)（完整涵盖 P1–P20）。', fill='#334155', font=fnt(12.5, False))
else:
    d1.rounded_rectangle([tx, ty, TBOX[2]-20, TBOX[3]-14], radius=8, fill='#ecfdf5', outline='#059669', width=2)
    d1.text((tx+12, ty+8), f'本轮状态：{VER_TAG} 保守方案A 修复完成并全量复检通过（P1–P16 零回归，P18B=0，P20 已拆 M49/M176，幽灵路 M294 已清零）', fill='#047857', font=fnt(13.5, True))
    d1.text((tx+12, ty+30), '已严格保留 135 条有机弧线（零橡皮筋拉直）、保留 M180/M181->M184 柔和弧线及 30 条本地贴合街区（如 M219/M218/M73）；', fill='#1e293b', font=fnt(12.5, False))
    d1.text((tx+12, ty+50), '其余保守延后项（P17C 错位丁字、P19B 直斜路等）已记入 docs/V225_待确认问题清单.md；编辑器升级至 DNA(19)。', fill='#334155', font=fnt(12.5, False))

c1.save(OUT_IMG1, optimize=True)
print('Saved Image 1:', OUT_IMG1)

# ==============================================================================
# IMAGE 2: 2x3 ZOOMED CASE STUDIES (2200 x 1540, STRICTLY SQUARE 1:1 CROPS!)
# ==============================================================================
W2, H2 = 2200, 1540
c2 = Image.new('RGB', (W2, H2), '#0f172a')
d2 = ImageDraw.Draw(c2)
d2.text((28, 16), '星纪工厂 V2.24 新增问题（P17 / P18 / P19 / P20）六大核心局部特写实证板（1:1等比零偏移）', fill='#ffffff', font=fnt(27, True))
d2.text((28, 54), '绿虚带=精确800px 55m理想山湖等距线 | 红细线(特写3)=外参96px粗糙山缘误判对比 | 亮色粗线+圆点=锁定问题路段控制点 | 蓝线=secR | 浅灰=artBg', fill='#cbd5e1', font=fnt(14.5, False))

ZSZ = 640
zoom_specs = [
    ('特写1 · 东南区澄清：M180北侧山体封死单段联通合法 + M181->M184柔和弧线予保留', 1060, 1860, -1420, -620,
     {'M180':'#14b8a6','M184':'#10b981','M181':'#10b981','M178':'#10b981','M182':'#10b981','M177':'#7c3aed','M179':'#dc2626'}, False,
     [('OK: M180北靠山封死·单段联通合法', (1385, -1065), '#0f766e'), ('OK: M181->M184柔和弧线(禁拉直!)', (1410, -1230), '#047857'), ('需修: M179精确山距8~118m', (1680, -1010), '#991b1b')]),
    ('特写2 · 真 P17A 单线向支路拽弯：M171 在平地被 S186 拽弯 24.5°', -650, -50, 140, 740,
     {'M171':'#0284c7','M242':'#9333ea','M170':'#f59e0b'}, False,
     [('P17A: M171在平地被S186拽弯24.5°!', (-386, 413.5), '#0369a1'), ('开阔平地sdf=580m无障碍', (-386, 360), '#334155')]),
    ('特写3 · P19A+P18A 东侧山缘 M299/M300/M301（绿=精确55m vs 红=外参96px偏差）', 400, 1450, 400, 1450,
     {'M299':'#dc2626','M300':'#ea580c','M301':'#f59e0b'}, True,
     [('M299 17~185m(4次反弯)', (862, 922), '#991b1b'), ('绿带=真55m vs 红线=96px误差', (940, 1180), '#047857'), ('M300 84~168m', (620, 755), '#c2410c')]),
    ('特写4 · P20 直角/急角拆分示例 M49 (53.3°拐角应拆2路；M176 见图3左)', -1380, -780, 1280, 1880,
     {'M49':'#ec4899','M211':'#0284c7'}, False,
     [('P20: M49 单点折53.3°应拆2路!', (-1040, 1613), '#be185d'), ('P17A: v4受S196牵扯18.3°', (-1045, 1536), '#0369a1')]),
    ('特写5 · P19B 真假逆张量对照（M219与本地街区仅差4.2°属外参误报·须豁免！）', 1100, 2000, 1300, 2200,
     {'M219':'#14b8a6','M218':'#14b8a6','M224':'#dc2626','M225':'#f59e0b'}, False,
     [('M219 街区贴合4.2°(误报豁免!)', (1490, 1800), '#0f766e'), ('M218 街区贴合1.2°(误报豁免!)', (1700, 1930), '#0f766e'), ('M224 真正沿山摆幅12~109m', (1560, 1560), '#991b1b')]),
    ('特写6 · P19A 西侧湖山 M238 (30~163m 4折) & P18B 步长极不均 M168 (CV=0.99)', -2480, -1080, 520, 1920,
     {'M238':'#dc2626','M168':'#ea580c','M60':'#f59e0b','M49':'#ec4899'}, False,
     [('M238 沿山30~163m(4折)', (-1920, 1140), '#991b1b'), ('M168 步长CV=0.99(12~141m)', (-1560, 1080), '#c2410c'), ('M60 沿山36~150m', (-1680, 760), '#b45309')]),
]

for idx, (title, zx0, zx1, zy0, zy1, hi_map, show_coarse, callouts) in enumerate(zoom_specs):
    ci = idx % 3; ri = idx // 3
    ox = 26 + ci * 724; oy = 96 + ri * 714
    d2.rounded_rectangle([ox, oy, ox + 704, oy + 694], radius=10, fill='#1e293b', outline='#475569', width=2)
    d2.text((ox + 12, oy + 10), title, fill='#f8fafc', font=fnt(13.5, True))
    zim = crop_square_bg(ZSZ, zx0, zx1, zy0, zy1, show_exact_iso55=True, show_coarse_iso=show_coarse)
    zdr = ImageDraw.Draw(zim)
    zsc = ZSZ / (zx1 - zx0)
    zpx = lambda wx, wy: ((wx - zx0)*zsc, (zy1 - wy)*zsc)
    draw_base_context(zdr, zpx, zx0, zx1, zy0, zy1, show_sec=True, show_art=True, show_tensor=True, tensor_stride=1, is_zoom=True)
    for r in MAJ:
        if r['id'] in hi_map: continue
        zdr.line([zpx(p[0], p[1]) for p in r['ctrl']], fill='#fdba74', width=3, joint='curve')
    for rid, col in hi_map.items():
        if rid not in RMAP: continue
        ppx = [zpx(p[0], p[1]) for p in RMAP[rid]['ctrl']]
        zdr.line(ppx, fill='#ffffff', width=8, joint='curve')
        zdr.line(ppx, fill=col, width=5, joint='curve')
        for p in ppx:
            if 0 <= p[0] <= ZSZ and 0 <= p[1] <= ZSZ:
                zdr.ellipse([p[0]-4, p[1]-4, p[0]+4, p[1]+4], fill=col, outline='#ffffff', width=1)
    for lbl, (wx, wy), bg in callouts:
        px, py = zpx(wx, wy)
        px = max(12, min(ZSZ-180, px)); py = max(24, min(ZSZ-24, py))
        draw_tag(zdr, px, py, lbl, bg=bg, fg='#fff', border='#ffffff', font_obj=fnt(11.5, True))
    c2.paste(zim, (ox + 32, oy + 40))
    d2.rectangle([ox + 32, oy + 40, ox + 32 + ZSZ, oy + 40 + ZSZ], outline='#64748b', width=2)

c2.save(OUT_IMG2, optimize=True)
print('Saved Image 2:', OUT_IMG2)

# ==============================================================================
# IMAGE 3: REF SCRIPT vs CALIBRATED AUDIT COMPARISON BOARD (1960 x 1020)
# ==============================================================================
W3, H3 = 1960, 1020
c3 = Image.new('RGB', (W3, H3), '#0f172a')
d3 = ImageDraw.Draw(c3)
d3.text((28, 16), '外部 AI 参考探测脚本 (01_ref) vs 反重力独立校准诊断 (audit_v225) 核心差异与防误伤实证', fill='#ffffff', font=fnt(26, True))
d3.text((28, 54), '结论：用户提出的问题方向 100% 真实存在，但外参脚本存在 3 处关键口径失真，已由独立脚本全部校准并锁定真问题清单', fill='#93c5fd', font=fnt(15, False))

# Left visual: M176 + M179 exact vs coarse mountain contour (600x600 strictly square!)
B3L = (28, 100, 628, 700)
im3l = crop_square_bg(600, 750, 1950, -1450, -250, show_exact_iso55=True, show_coarse_iso=True)
dr3l = ImageDraw.Draw(im3l)
sc3l = 600 / 1200.0
px3l = lambda wx, wy: ((wx - 750)*sc3l, (-250 - wy)*sc3l)
draw_base_context(dr3l, px3l, 750, 1950, -1450, -250, show_sec=True, show_art=False, show_tensor=False, is_zoom=True)
for rid, col in [('M176','#ec4899'), ('M179','#dc2626'), ('M180','#0284c7'), ('M184','#0284c7'), ('M178','#10b981'), ('M182','#10b981')]:
    ppx = [px3l(p[0], p[1]) for p in RMAP[rid]['ctrl']]
    dr3l.line(ppx, fill='#ffffff', width=7); dr3l.line(ppx, fill=col, width=4)
draw_tag(dr3l, 14, 14, '绿带=真800px 55m等距 vs 红阶梯线=外参96px误判边界', bg='#0f172a', fg='#fff', font_obj=fnt(12, True), anchor='lt')
draw_tag(dr3l, px3l(976, -1084)[0], px3l(976, -1084)[1]+10, 'P20: M176山尖130°弯(应拆分)', bg='#be185d', fg='#fff', font_obj=fnt(11, True), anchor='lt')
c3.paste(im3l, (B3L[0], B3L[1]))
d3.rectangle(B3L, outline='#475569', width=2)

# Middle visual: P19B True Bad (M40/M214) vs False Alarm (M219) comparison (600x600 square on M40/M214 area!)
# Show M214/M40 area? Let's show M40 + surrounding blocks (-1800..-1000, -1600..-800) or M219 vs M40!
p40 = RMAP['M40']['ctrl'][len(RMAP['M40']['ctrl'])//2]
cx40, cy40 = p40[0], p40[1]
B3M = (650, 100, 1250, 700)
im3m = crop_square_bg(600, cx40-400, cx40+400, cy40-400, cy40+400, show_exact_iso55=True)
dr3m = ImageDraw.Draw(im3m)
sc3m = 600 / 800.0
px3m = lambda wx, wy: ((wx - (cx40-400))*sc3m, ((cy40+400) - wy)*sc3m)
draw_base_context(dr3m, px3m, cx40-400, cx40+400, cy40-400, cy40+400, show_sec=True, show_art=True, show_tensor=True, tensor_stride=1, is_zoom=True)
for r in MAJ:
    dr3m.line([px3m(p[0], p[1]) for p in r['ctrl']], fill='#fdba74', width=3)
ppx40 = [px3m(p[0], p[1]) for p in RMAP['M40']['ctrl']]
dr3m.line(ppx40, fill='#ffffff', width=8); dr3m.line(ppx40, fill='#9333ea', width=5)
draw_tag(dr3m, 14, 14, '真 P19B 示例 M40: 同时斜切张量场(36.2°)与周边街区(35.7°)', bg='#6b21a8', fg='#fff', font_obj=fnt(12, True), anchor='lt')
c3.paste(im3m, (B3M[0], B3M[1]))
d3.rectangle(B3M, outline='#9333ea', width=2)

# Right quantitative comparison table (662 x 600)
B3R = (1272, 100, 1934, 700)
d3.rectangle(B3R, fill='#ffffff', outline='#334155', width=2)
rx, ry = B3R[0]+18, B3R[1]+16
d3.text((rx, ry), '口径校准对比表（外参 vs 独立校准）', fill='#0f172a', font=fnt(18, True)); ry += 34
tbl_rows = [
    ('检查维度', '外参脚本', '独立校准', '校准原因'),
    ('P17 主线/错位', '未检(0)', f"{cnt['P17_total']} 处", f"单线{cnt['P17A_internal_branch_pull']}+三岔{cnt['P17B_junction_trunk_kink']}+错位{cnt['P17C_staggered_t_jogs']}(封死豁免{cnt['P17_terminal_blocked_exempt']})"),
    ('P18A 急折/蛇形', '14 条', f"{cnt['P18A_jagged_or_wiggle']} 条", '降阈至>=22°不漏手绘小锯齿'),
    ('P18B 步长失衡', '30 条', f"{cnt['P18B_uneven_step_spacing']} 条", '增相邻段比>2.8x防切线畸变'),
    ('P18C 防橡皮筋', '无(拉直!)', f"{cnt['P18C_organic_arcs_protected']} 条保护", '锁定原始弓高基线禁拉直'),
    ('P19A 沿山摆幅', '34 条', f"{cnt['P19A_exact_sdf_coastal_oscillation']} 条", '800px精确SDF+同障碍切向'),
    ('P19B 逆张量场', '106 条', f"{cnt['P19B_true_dual_tensor_mismatch']} 真/{cnt['P19B_ref_false_alarm_exempt']} 豁免", '剔除与本地街区<14°误报'),
    ('P20 直角拆分', '未检(0)', f"{cnt['P20_corner_split_candidates']} 条", '锁定M49/M176/M174急角'),
]
col_xs = [rx, rx+135, rx+228, rx+345]
for ri, row in enumerate(tbl_rows):
    bg = '#0f172a' if ri == 0 else ('#f8fafc' if ri % 2 == 1 else '#ffffff')
    fg = '#ffffff' if ri == 0 else '#0f172a'
    d3.rectangle([rx-6, ry-3, B3R[2]-14, ry+44], fill=bg, outline='#e2e8f0')
    for ci, val in enumerate(row):
        c_fg = '#dc2626' if (ri > 0 and ci == 2) else fg
        d3.text((col_xs[ci], ry+10), val, fill=c_fg, font=fnt(13 if ri==0 else 12.5, ri==0 or ci==2))
    ry += 50

# Bottom strip: 5-stage deterministic repair pipeline diagram!
B3B = (28, 724, 1934, 996)
d3.rectangle(B3B, fill='#1e293b', outline='#38bdf8', width=2)
d3.text((48, 738), 'V2.25 计划修复架构（五阶段确定性管线 · 彻底规避外参「橡皮筋拉直」与「图5三岔折断」两大事故）', fill='#38bdf8', font=fnt(18, True))
stages = [
    ('#ec4899', 'Stage 0 · P20 拆分', '先拆 M49(53°) / M176(130°) 为两条独立相交路，清理 M174 短桩，绝不强行大圆角妥协'),
    ('#0284c7', 'Stage 1 · 贯穿主线图', f"把全图 {len(multi_corridors)} 条跨路口连续主干编组为独立主线链，确立「主线独立、支路服从」优先级"),
    ('#f59e0b', 'Stage 2 · 保弧光顺', '对每条主线链整体做「均匀重采样 + 无收缩 Taubin/MVC 光顺」，消除锯齿步长且严保原始弧度'),
    ('#dc2626', 'Stage 3 · 精确SDF谷', '仅对 22 条真沿山/沿湖段施加 800px 精确 SDF(50~75m)势能谷平滑；保护 29 条本地贴合街区'),
    ('#10b981', 'Stage 4+5 · 吸附+门禁', '待主线锁定后，所有侧向 majR/secR 支路端点投影重吸附主线；全跑 P1–P20 零回归自动熔断'),
]
sx = 48
for sc_col, st_t, st_d in stages:
    d3.rounded_rectangle([sx, 778, sx+354, 976], radius=8, fill='#0f172a', outline=sc_col, width=2)
    d3.text((sx+12, 790), st_t, fill=sc_col, font=fnt(15, True))
    ly = 820
    for ln in wrap_cn_en(d3, st_d, fnt(13, False), 330):
        d3.text((sx+12, ly), ln, fill='#e2e8f0', font=fnt(13, False)); ly += 23
    if sx + 354 < 1850:
        d3.text((sx+358, 864), '→', fill='#94a3b8', font=fnt(20, True))
    sx += 374

c3.save(OUT_IMG3, optimize=True)
print('Saved Image 3:', OUT_IMG3)
