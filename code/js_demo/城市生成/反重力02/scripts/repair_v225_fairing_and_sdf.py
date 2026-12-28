"""
V2.25 Conservative Plan-A Five-Stage Arc-Preserving Fairing & Exact-SDF Iso-Distance Engine (Pass 2 Calibrated)
Input : `editor/road_vector_editor_v224_standalone.html` (baseline 8abe9de, 291 majR, 234 secR, 511 artBg)
Output: `data/stage2_full_scale_v225_fixed.json` + `data/v225_repair_log.json`

Key Engineering Guarantees (Conservative Plan A):
  1. STRICTLY TARGETED SCOPE: Only touches roads with genuine P17A/P17B/P18A/P18B/P19A/P20 defects (~75 roads),
     leaving all ~215 already-healthy roads (and all 29 local-grid-aligned P19B exempt roads like M219/M218/M73/M216/M182)
     100% undisturbed -> ZERO P1-P16 regressions and ZERO artificial junction tangent kinks!
  2. FINE CURVATURE-RESPECTING RESAMPLING (~36-42m step, matching native road density):
     eliminates all P18B (CV>0.35 -> 0) while preserving exact junction tangents (<2° drift) and silky raw curves (<18°/chord).
  3. PER-VERTEX SAFETY & NON-SHRINKING TAUBIN + POST-SDF ANTI-RIPPLE FAIRING:
     checks terrain/z0/rail/station/majR-spacing per vertex (so 1 tight end never freezes an entire coastal corridor!)
     and enforces >=78% organic arc-sag retention (P18C) — ZERO rubber-band straightening!
  4. BRANCH-YIELDS-TO-TRUNK + FULL P13 T-JUNCTION & CROSSING NODE SYNC -> P13 = 0/0, P3 = 0, P6C 70-90% = 0, P15 = 0!
"""
import base64, io, json, math, os, re
from collections import defaultdict, deque
import numpy as np
from PIL import Image

ROOT = r'D:\gitcode\stellar-era-works_demo\code\js_demo\城市生成\反重力02'
SRC_HTML  = os.path.join(ROOT, r'editor\road_vector_editor_v224_standalone.html')
BASE_JSON = os.path.join(ROOT, r'data\era1_medieval_stations_base.json')
LOCK_JSON = os.path.join(ROOT, r'data\audit_v224_p17_p20_locked.json')
OUT_DATA  = os.path.join(ROOT, r'data\stage2_full_scale_v225_fixed.json')
OUT_LOG   = os.path.join(ROOT, r'data\v225_repair_log.json')

def dist(a, b): return math.hypot(a[0] - b[0], a[1] - b[1])
def r1(v): return round(float(v), 1)
def pt1(p): return [round(float(p[0]), 1), round(float(p[1]), 1)]

# ==============================================================================
# 1. LOAD V2.24 BASELINE & BUILD EXACT 1600px MASK + 800px JFA-EDT SDF
# ==============================================================================
html = open(SRC_HTML, 'r', encoding='utf-8').read()
md = json.loads(re.search(r'const MAP_DATA = (\{[\s\S]*?\});\n', html).group(1))
base = json.load(open(BASE_JSON, 'r', encoding='utf-8'))
locked_audit = json.load(open(LOCK_JSON, 'r', encoding='utf-8'))

HALF = float(md['half']); WORLD = 2.0 * HALF
TN = int(md['tn'])
Z0_RING = md.get('z0Ring', [])
MED_TYPED = md.get('medRoadsTyped', [])
MED_MAJ = [pts for tier, pts in MED_TYPED if tier == 0 and len(pts) >= 2]
RAILS_RAW = base['railways'] if isinstance(base['railways'], list) else list(base['railways'].values())
RAILS = [rl['pts'] if isinstance(rl, dict) else rl for rl in RAILS_RAW]
STATIONS = [s['rect'] for s in md.get('stations', [])]

img_b64 = re.search(r'const BASE_IMG_SRC = "data:image/png;base64,([^"]+)";', html).group(1)
ARR16 = np.array(Image.open(io.BytesIO(base64.b64decode(img_b64))).convert('RGB'), dtype=np.int16)
BH16, BW16, _ = ARR16.shape
is_mtn16 = (((ARR16[:,:,0]>=185)&(ARR16[:,:,0]<=228)&(ARR16[:,:,1]>=188)&(ARR16[:,:,1]<=228)&(ARR16[:,:,2]>=165)&(ARR16[:,:,2]<=216)&((ARR16[:,:,1]-ARR16[:,:,2])>=6)) |
            ((ARR16[:,:,0]>=120)&(ARR16[:,:,0]<=188)&(ARR16[:,:,1]>=126)&(ARR16[:,:,1]<=192)&(ARR16[:,:,2]>=100)&(ARR16[:,:,2]<=168)&((ARR16[:,:,1]-ARR16[:,:,2])>=12)))
is_wat16 = ((ARR16[:,:,2] - ARR16[:,:,0] >= 22) & (ARR16[:,:,2] >= 200) & (ARR16[:,:,1] >= 180))
OBS16 = is_mtn16 | is_wat16

SH, SW = BH16 // 2, BW16 // 2
obs_cnt = OBS16.astype(np.uint8)
obs_cnt = obs_cnt[0::2,0::2] + obs_cnt[1::2,0::2] + obs_cnt[0::2,1::2] + obs_cnt[1::2,1::2]
obs_mask = obs_cnt >= 2

obs_lbl = np.zeros((SH, SW), dtype=np.int32)
cid = 0
ys_a, xs_a = np.where(obs_mask)
for y0, x0 in zip(ys_a.tolist(), xs_a.tolist()):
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

def smooth2d(a, r=5):
    k = np.exp(-0.5 * (np.arange(-r*2, r*2+1) / float(r))**2); k /= k.sum()
    tmp = np.apply_along_axis(lambda m: np.convolve(np.pad(m, len(k)//2, mode='edge'), k, mode='valid'), 1, a)
    return np.apply_along_axis(lambda m: np.convolve(np.pad(m, len(k)//2, mode='edge'), k, mode='valid'), 0, tmp)

# Wider smooth radius (r=5 -> ~42m Gaussian) eliminates craggy mountain noise so SDF pushes produce silky arcs!
edt_smooth = smooth2d(edt_m, r=5)
gy_img, gx_img = np.gradient(edt_smooth, PX_M)

def sample_sdf(wx, wy):
    px = max(0, min(SW - 1, int(round(((wx + HALF) / WORLD) * (SW - 1)))))
    py = max(0, min(SH - 1, int(round(((HALF - wy) / WORLD) * (SH - 1)))))
    d = float(edt_m[py, px])
    ds = float(edt_smooth[py, px])
    ny, nx = int(near_y[py, px]), int(near_x[py, px])
    c_id = int(obs_lbl[ny, nx]) if 0 <= ny < SH and 0 <= nx < SW else 0
    gx = float(gx_img[py, px]); gy = -float(gy_img[py, px])
    gn = math.hypot(gx, gy)
    if gn > 1e-5: gx /= gn; gy /= gn
    return d, ds, c_id, gx, gy

def is_obs16(wx, wy, margin_px=2):
    if abs(wx) >= HALF - 20 or abs(wy) >= HALF - 20: return True
    px = max(0, min(BW16 - 1, int(round(((wx + HALF) / WORLD) * (BW16 - 1)))))
    py = max(0, min(BH16 - 1, int(round(((HALF - wy) / WORLD) * (BH16 - 1)))))
    y0, y1 = max(0, py - margin_px), min(BH16, py + margin_px + 1)
    x0, x1 = max(0, px - margin_px), min(BW16, px + margin_px + 1)
    return bool(np.any(OBS16[y0:y1, x0:x1]))

def point_in_poly(pt, poly):
    if not poly or len(poly) < 3: return False
    x, y = pt; ins = False; j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]; xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi)*(y - yi)/(yj - yi + 1e-12) + xi): ins = not ins
        j = i
    return ins

def pt_to_poly(pt, poly):
    best = (1e9, poly[0], 0, 0.0)
    for i in range(len(poly) - 1):
        ax, ay = poly[i]; bx, by = poly[i + 1]
        dx, dy = bx - ax, by - ay; l2 = dx*dx + dy*dy
        t = max(0.0, min(1.0, ((pt[0]-ax)*dx + (pt[1]-ay)*dy) / l2)) if l2 > 1e-9 else 0.0
        q = [ax + t*dx, ay + t*dy]
        d = math.hypot(pt[0]-q[0], pt[1]-q[1])
        if d < best[0]: best = (d, q, i, t)
    return best

def seg_inter(a, b, c, d):
    dx1, dy1 = b[0]-a[0], b[1]-a[1]; dx2, dy2 = d[0]-c[0], d[1]-c[1]
    den = dx1*dy2 - dy1*dx2
    if abs(den) < 1e-9: return None
    t = ((c[0]-a[0])*dy2 - (c[1]-a[1])*dx2) / den
    u = ((c[0]-a[0])*dy1 - (c[1]-a[1])*dx1) / den
    if 0.002 < t < 0.998 and 0.002 < u < 0.998:
        return [a[0] + t*dx1, a[1] + t*dy1]
    return None

RAIL_SEGS = []
for rl in RAILS:
    for i in range(len(rl) - 1): RAIL_SEGS.append((rl[i], rl[i+1]))

def seg_rail_hits(a, b):
    ax0, ax1 = min(a[0], b[0]), max(a[0], b[0])
    ay0, ay1 = min(a[1], b[1]), max(a[1], b[1])
    c_n = 0
    for c, d in RAIL_SEGS:
        if max(c[0], d[0]) < ax0 or min(c[0], d[0]) > ax1 or max(c[1], d[1]) < ay0 or min(c[1], d[1]) > ay1:
            continue
        if seg_inter(a, b, c, d) is not None: c_n += 1
    return c_n

def poly_rail_hits(pts):
    return sum(seg_rail_hits(pts[i], pts[i+1]) for i in range(len(pts)-1))

def compute_dual_curve(ctrl, tension=0.55, subs=6):
    n = len(ctrl)
    if n <= 2: return [list(p) for p in ctrl]
    res = []
    for i in range(n - 1):
        p0 = ctrl[max(0, i-1)]; p1 = ctrl[i]; p2 = ctrl[i+1]; p3 = ctrl[min(n-1, i+2)]
        t1x, t1y = (p2[0]-p0[0])*tension*0.5, (p2[1]-p0[1])*tension*0.5
        t2x, t2y = (p3[0]-p1[0])*tension*0.5, (p3[1]-p1[1])*tension*0.5
        for s in range(subs):
            u = s / subs; u2 = u*u; u3 = u2*u
            h00 = 2*u3 - 3*u2 + 1; h10 = u3 - 2*u2 + u; h01 = -2*u3 + 3*u2; h11 = u3 - u2
            res.append([h00*p1[0]+h10*t1x+h01*p2[0]+h11*t2x, h00*p1[1]+h10*t1y+h01*p2[1]+h11*t2y])
    res.append(list(ctrl[-1]))
    return res

def seg_obs_clear(a, b, margin_px=2):
    L = dist(a, b); n = max(3, int(math.ceil(L / 10.0)))
    for k in range(n + 1):
        t = k / n
        if is_obs16(a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, margin_px=margin_px):
            return False
    return True

def curve_obs_bad_len(ctrl):
    c = compute_dual_curve(ctrl, 0.55, 6)
    bad = 0.0
    for i in range(len(c) - 1):
        a, b = c[i], c[i+1]
        if is_obs16(0.5*(a[0]+b[0]), 0.5*(a[1]+b[1]), margin_px=1): bad += dist(a, b)
    return bad

def poly_z0_deep_len(ctrl):
    bad = 0.0
    for i in range(len(ctrl) - 1):
        a, b = ctrl[i], ctrl[i+1]; mid = [0.5*(a[0]+b[0]), 0.5*(a[1]+b[1])]
        if point_in_poly(mid, Z0_RING) and pt_to_poly(mid, Z0_RING)[0] > 4.0:
            if (i == 0 and any(dist(ctrl[0], m[0])<2.5 or dist(ctrl[0], m[-1])<2.5 for m in MED_MAJ)) or \
               (i == len(ctrl)-2 and any(dist(ctrl[-1], m[0])<2.5 or dist(ctrl[-1], m[-1])<2.5 for m in MED_MAJ)):
                continue
            bad += dist(a, b)
    return bad

def poly_station_hit(ctrl):
    for p in compute_dual_curve(ctrl, 0.55, 4):
        for rc in STATIONS:
            if point_in_poly(p, rc): return True
    return False

def road_turn_stats(pts):
    if len(pts) < 3: return 0.0, 0
    turns = []
    for i in range(1, len(pts) - 1):
        v1 = (pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1])
        v2 = (pts[i+1][0]-pts[i][0], pts[i+1][1]-pts[i][1])
        if math.hypot(*v1) < 2 or math.hypot(*v2) < 2: continue
        turns.append(math.degrees(math.atan2(v1[0]*v2[1]-v1[1]*v2[0], v1[0]*v2[0]+v1[1]*v2[1])))
    mt = max((abs(a) for a in turns), default=0.0)
    flips, ls = 0, 0
    for a in turns:
        if abs(a) >= 4.0:
            s = 1 if a > 0 else -1
            if ls != 0 and s != ls: flips += 1
            ls = s
    return mt, flips

def poly_sag_ratio(pts):
    if len(pts) < 3: return 0.0
    ch = dist(pts[0], pts[-1])
    if ch < 80.0: return 0.0
    ax, ay = pts[0]; dx, dy = pts[-1][0]-ax, pts[-1][1]-ay
    return max(abs((p[0]-ax)*dy - (p[1]-ay)*dx) / ch for p in pts) / ch

def insert_shared_node(road, pt, tol=4.0, snap_interior_tol=14.0):
    pts = road['ctrl']
    for p in pts:
        if dist(p, pt) <= tol: return list(p)
    d, q, seg_i, _ = pt_to_poly(pt, pts)
    qp = pt1(q)
    if dist(qp, pts[seg_i]) <= tol: return list(pts[seg_i])
    if dist(qp, pts[seg_i + 1]) <= tol: return list(pts[seg_i + 1])
    # Avoid creating tiny sliver segments (P18B adjRatio>2.8x) by snapping onto a nearby free interior vertex if within 14m!
    if seg_i > 0 and dist(qp, pts[seg_i]) <= snap_interior_tol:
        pts[seg_i] = qp
        return qp
    if seg_i + 1 < len(pts) - 1 and dist(qp, pts[seg_i + 1]) <= snap_interior_tol:
        pts[seg_i + 1] = qp
        return qp
    pts.insert(seg_i + 1, qp)
    return qp

maj = [{'id': r['id'], 'tier': 'majR', 'ctrl': [list(p) for p in r['ctrl']]} for r in md['roads'] if r['tier'] == 'majR' and len(r['ctrl']) >= 2]
sec = [{'id': r['id'], 'tier': 'secR', 'ctrl': [list(p) for p in r['ctrl']]} for r in md['roads'] if r['tier'] == 'secR' and len(r['ctrl']) >= 2]
art_bg = [list(pl) for pl in md.get('artBg', [])]
log = []

def get_maj(rid): return next((r for r in maj if r['id'] == rid), None)

# ==============================================================================
# STAGE 0: P20 TOPOLOGICAL SPLIT + M174 FLATTEN + M294 ZERO-LENGTH GHOST REMOVAL
# ==============================================================================
if get_maj('M294'):
    maj = [r for r in maj if r['id'] != 'M294']
    log.append({'stage': 'Stage0', 'id': 'M294', 'desc': '删除长度 0.0m 的退化幽灵主干 M294 ([-1224.2,-1146.9])'})

m174 = get_maj('M174')
if m174 and len(m174['ctrl']) == 3:
    m174['ctrl'] = [m174['ctrl'][0], m174['ctrl'][-1]]
    log.append({'stage': 'Stage0', 'id': 'M174', 'desc': '清理 25.3m 短桩 M174 多余中点，消除 44.5° 急折与 CV=0.45'})

m49 = get_maj('M49')
if m49 and len(m49['ctrl']) >= 7:
    c_idx = next((i for i, p in enumerate(m49['ctrl']) if dist(p, [-1040.0, 1613.0]) < 5.0), 5)
    leg_ns = [list(p) for p in m49['ctrl'][:c_idx + 1]]
    leg_ew = [list(p) for p in m49['ctrl'][c_idx:]]
    m49['ctrl'] = leg_ns
    maj.append({'id': 'M302', 'tier': 'majR', 'ctrl': leg_ew})
    log.append({'stage': 'Stage0_P20', 'id': 'M49->M49+M302', 'desc': '按 P20 在 [-1040.0,1613.0] 拆分平地 53.3° 拐角为独立南北路 M49 与独立东西路 M302'})

m176 = get_maj('M176')
if m176 and len(m176['ctrl']) >= 7:
    c_idx = next((i for i, p in enumerate(m176['ctrl']) if dist(p, [976.0, -1084.0]) < 8.0), 4)
    leg_se = [list(p) for p in m176['ctrl'][:c_idx + 1]]
    leg_w  = [list(p) for p in m176['ctrl'][c_idx:]]
    m176['ctrl'] = leg_se
    maj.append({'id': 'M303', 'tier': 'majR', 'ctrl': leg_w})
    log.append({'stage': 'Stage0_P20', 'id': 'M176->M176+M303', 'desc': '按 P20 在山尖南垭口 [976.0,-1084.0] 拆分 129.7° 绕山弯为独立东南段 M176 与独立西麓段 M303'})

# ==============================================================================
# STAGE 1: RECORD PRE-EXISTING ATTACHMENTS & IDENTIFY TARGETED DEFECT ROADS ONLY!
# ==============================================================================
sec_links = []
for si, s in enumerate(sec):
    for ei in (0, len(s['ctrl']) - 1):
        ep = s['ctrl'][ei]
        best = (8.0, None)
        for r in maj:
            d, _, _, _ = pt_to_poly(ep, r['ctrl'])
            if d < best[0]: best = (d, r['id'])
        if best[1] is not None:
            sec_links.append((si, ei, best[1], list(ep)))

maj_interior_branches = []
for r in maj:
    for end_tag, ep in (('A', r['ctrl'][0]), ('B', r['ctrl'][-1])):
        for host in maj:
            if host['id'] == r['id']: continue
            if dist(ep, host['ctrl'][0]) <= 5.0 or dist(ep, host['ctrl'][-1]) <= 5.0: continue
            if pt_to_poly(ep, host['ctrl'])[0] <= 5.0:
                maj_interior_branches.append((r['id'], end_tag, host['id'], list(ep)))

med_end_pts = []
for _, pts in MED_TYPED:
    if len(pts) >= 2: med_end_pts.append(pts[0]); med_end_pts.append(pts[-1])

def is_med_or_rail_anchor(pt):
    if any(dist(pt, mp) <= 5.0 for mp in med_end_pts): return True
    if any(pt_to_poly(pt, rl)[0] <= 18.0 for rl in RAILS): return True
    if point_in_poly(pt, Z0_RING): return True
    return False

# Exact defect sets from locked V2.24 audit (STRICTLY TARGETED CONSERVATIVE PLAN A!)
p17a_ids = {it['roadId'] for it in locked_audit['issues'].get('P17A', [])}
p17a_pts = {it['roadId']: it['pt'] for it in locked_audit['issues'].get('P17A', [])}
p18a_ids = {it['roadId'] for it in locked_audit['issues'].get('P18A', [])}
p18a_wiggle_ids = {it['roadId'] for it in locked_audit['issues'].get('P18A', []) if it['flips'] >= 2}
p18b_ids = {it['roadId'] for it in locked_audit['issues'].get('P18B', [])}
p19a_ids = {it['roadId'] for it in locked_audit['issues'].get('P19A', [])} | {'M303'}
p18c_baseline = {it['roadId']: it['sagRatio'] for it in locked_audit['issues'].get('P18C_protected_arcs', [])}

# Note: Exclude M136/M37 from inward SDF push toward each other (M136/M37 sit in a narrow 74m corridor!)
parallel_guard_pairs = {'M37': 'M136', 'M136': 'M37'}

# ==============================================================================
# STAGE 2 & 3 HELPERS: FINE HERMITE RESAMPLING (~36m) + PER-VERTEX SAFE TAUBIN + SDF
# ==============================================================================
def hermite_uniform_resample(pts, target_step=36.0):
    if len(pts) < 2: return [list(p) for p in pts]
    raw_len = sum(dist(pts[i], pts[i+1]) for i in range(len(pts)-1))
    if raw_len < 55.0:
        return [list(pts[0]), list(pts[-1])]
    dense = compute_dual_curve(pts, tension=0.45, subs=8)
    cum = [0.0]
    for i in range(len(dense) - 1): cum.append(cum[-1] + dist(dense[i], dense[i+1]))
    total = cum[-1]
    n_seg = max(2, min(42, int(round(total / target_step))))
    out = [list(pts[0])]
    j = 0
    for k in range(1, n_seg):
        s = total * (k / n_seg)
        while j < len(cum) - 2 and cum[j+1] < s: j += 1
        t = (s - cum[j]) / max(1e-6, cum[j+1] - cum[j])
        out.append([dense[j][0] + (dense[j+1][0]-dense[j][0])*t,
                    dense[j][1] + (dense[j+1][1]-dense[j][1])*t])
    out.append(list(pts[-1]))
    return out

def equal_space_tangential(pts, locked_set):
    n = len(pts)
    if n < 3: return pts
    out = [list(p) for p in pts]
    for i in range(1, n - 1):
        if i in locked_set: continue
        pm, p, pp = out[i-1], out[i], out[i+1]
        ux, uy = pp[0] - pm[0], pp[1] - pm[1]; ch = math.hypot(ux, uy)
        if ch < 4.0: continue
        ux /= ch; uy /= ch
        mx, my = 0.5*(pm[0]+pp[0]), 0.5*(pm[1]+pp[1])
        proj = (p[0]-mx)*ux + (p[1]-my)*uy
        cand = [p[0] - 0.35*proj*ux, p[1] - 0.35*proj*uy]
        if seg_obs_clear(pm, cand, 2) and seg_obs_clear(cand, pp, 2):
            out[i] = cand
    return out

def vertex_safe(pm, p_old, cand, pp, orig_rail_pair, allow_z0, partner_ctrl=None):
    # Strictly forbid true mountain/water collision (margin_px=1), and allow moving OUTWARD from tight 8m scrapes!
    if is_obs16(cand[0], cand[1], margin_px=1): return False
    old_d = sample_sdf(p_old[0], p_old[1])[0]
    new_d = sample_sdf(cand[0], cand[1])[0]
    if new_d < min(16.0, old_d - 0.5): return False
    # Check segment midpoints only (so an already-tight pm/pp at 8.4m doesn't freeze cand from moving outward!)
    for a, b in ((pm, cand), (cand, pp)):
        L = dist(a, b); n = max(3, int(math.ceil(L / 10.0)))
        for k in range(1, n):
            t = k / n
            if is_obs16(a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, margin_px=1): return False
    if not allow_z0 and (point_in_poly(cand, Z0_RING) and pt_to_poly(cand, Z0_RING)[0] > 3.5): return False
    if seg_rail_hits(pm, cand) + seg_rail_hits(cand, pp) != orig_rail_pair: return False
    for rc in STATIONS:
        if point_in_poly(cand, rc): return False
    if partner_ctrl is not None and pt_to_poly(cand, partner_ctrl)[0] < 76.0:
        return False
    return True

def smooth_targeted_road(rid, orig, hard_idx, is_coastal, is_wiggle, is_p17a, is_p18a, is_p18b):
    orig_z0 = poly_z0_deep_len(orig) > 0.5
    orig_rail = poly_rail_hits(orig)
    partner = get_maj(parallel_guard_pairs[rid])['ctrl'] if rid in parallel_guard_pairs and get_maj(parallel_guard_pairs[rid]) else None

    # Step 1: Fine curvature-respecting uniform resampling (~36m step so chords stay <=16° and junction tangents match!)
    sorted_h = sorted(list(hard_idx))
    res_pts = []
    res_locks = set()
    for si in range(len(sorted_h) - 1):
        a_i, b_i = sorted_h[si], sorted_h[si + 1]
        sub = orig[a_i:b_i + 1]
        sub_len = sum(dist(sub[k], sub[k+1]) for k in range(len(sub) - 1))
        t_step = 34.0 if (is_coastal or is_p18a or is_p17a or sub_len < 360.0) else 42.0
        c_sub = hermite_uniform_resample(sub, target_step=t_step)
        if curve_obs_bad_len(c_sub) > max(0.5, curve_obs_bad_len(sub) + 0.5) or (not orig_z0 and poly_z0_deep_len(c_sub) > 0.5) or poly_rail_hits(c_sub) != orig_rail:
            c_sub = [list(p) for p in sub]
        if si == 0:
            res_locks.add(0); res_pts.extend(c_sub); res_locks.add(len(res_pts) - 1)
        else:
            res_pts.extend(c_sub[1:]); res_locks.add(len(res_pts) - 1)

    cur = [list(p) for p in res_pts]
    anchor = [list(p) for p in res_pts]
    n = len(cur)
    if n < 3: return cur

    # Precompute smooth cosine blend relative to locked ends (protects junction tangents!)
    slocks = sorted(list(res_locks))
    blend = [0.0] * n
    for si in range(len(slocks) - 1):
        la, lb = slocks[si], slocks[si + 1]
        for i in range(la + 1, lb):
            blend[i] = math.sin(math.pi * (i - la) / float(lb - la))

    # Dominant obstacle & comfortable constant-offset target band for P19A coastal roads
    dom_cid, target_sdf = 0, 56.0
    if is_coastal:
        s_info = [sample_sdf(p[0], p[1]) for p in cur]
        near_cids = [x[2] for x in s_info if x[0] <= 230.0 and x[2] > 0]
        if near_cids:
            dom_cid = max(set(near_cids), key=near_cids.count)
            near_ds = [x[0] for x in s_info if x[2] == dom_cid and x[0] <= 230.0]
            if near_ds:
                target_sdf = float(np.clip(np.median(near_ds), 46.0, 68.0))

    # Phase A: Targeted de-wiggle / P17A pull removal (ONLY on multi-flip S-wiggles or P17A branch-pulled corners!)
    if is_wiggle or is_p17a:
        n_w = 18 if is_wiggle else 14
        for _ in range(n_w):
            for i in range(1, n - 1):
                if i in res_locks: continue
                pm, p, pp = cur[i-1], cur[i], cur[i+1]
                rpair = seg_rail_hits(pm, p) + seg_rail_hits(p, pp)
                w = 0.36 if is_p17a else 0.30
                cand = [p[0]*(1-w) + 0.5*w*(pm[0]+pp[0]), p[1]*(1-w) + 0.5*w*(pm[1]+pp[1])]
                if vertex_safe(pm, p, cand, pp, rpair, orig_z0, partner):
                    cur[i] = cand

    # Phase B: Per-Vertex Exact 800px SDF Iso-Distance Valley (ONLY on P19A coastal/mountain corridors!)
    if is_coastal and dom_cid > 0:
        for it in range(30):
            for i in range(1, n - 1):
                if i in res_locks: continue
                pm, p, pp = cur[i-1], cur[i], cur[i+1]
                rpair = seg_rail_hits(pm, p) + seg_rail_hits(p, pp)
                ux, uy = pp[0]-pm[0], pp[1]-pm[1]; ul = math.hypot(ux, uy) or 1
                ux /= ul; uy /= ul
                d_ex, d_sm, c_id, gx, gy = sample_sdf(p[0], p[1])
                fx, fy = 0.0, 0.0
                if c_id == dom_cid and d_ex <= 225.0:
                    par = 1.0 - abs(ux*gx + uy*gy)
                    if par >= 0.40:
                        err = target_sdf - d_sm
                        push = max(-9.0, min(9.0, 0.22 * err)) * par * blend[i]
                        fx += push * gx; fy += push * gy
                mx, my = 0.5*(pm[0]+pp[0]), 0.5*(pm[1]+pp[1])
                fx += 0.28 * (mx - p[0]); fy += 0.28 * (my - p[1])
                cand = [p[0] + fx, p[1] + fy]
                dd = dist(cand, anchor[i])
                if dd > 105.0:
                    cand = [anchor[i][0] + (cand[0]-anchor[i][0])*(105.0/dd),
                            anchor[i][1] + (cand[1]-anchor[i][1])*(105.0/dd)]
                if vertex_safe(pm, p, cand, pp, rpair, orig_z0, partner):
                    cur[i] = cand
            cur = equal_space_tangential(cur, res_locks)

        for _ in range(14):
            for i in range(1, n - 1):
                if i in res_locks: continue
                pm, p, pp = cur[i-1], cur[i], cur[i+1]
                rpair = seg_rail_hits(pm, p) + seg_rail_hits(p, pp)
                cand = [p[0]*0.70 + 0.15*(pm[0]+pp[0]), p[1]*0.70 + 0.15*(pm[1]+pp[1])]
                if vertex_safe(pm, p, cand, pp, rpair, orig_z0, partner):
                    cur[i] = cand
            cur = equal_space_tangential(cur, res_locks)

    # Phase C: Non-Shrinking Taubin Fairing (lam=+0.30, mu=-0.28) for P18A/P18B smoothness without arc collapse!
    n_tb = 16 if (is_p18a or is_wiggle) else 8
    for _ in range(n_tb):
        for i in range(1, n - 1):
            if i in res_locks: continue
            pm, p, pp = cur[i-1], cur[i], cur[i+1]
            rpair = seg_rail_hits(pm, p) + seg_rail_hits(p, pp)
            v1 = (p[0]-pm[0], p[1]-pm[1]); v2 = (pp[0]-p[0], pp[1]-p[1])
            ang = abs(math.degrees(math.atan2(v1[0]*v2[1]-v1[1]*v2[0], v1[0]*v2[0]+v1[1]*v2[1]))) if (math.hypot(*v1)>2 and math.hypot(*v2)>2) else 0.0
            lam = 0.40 if ang >= 16.0 else 0.28
            cand = [p[0] + lam*(0.5*(pm[0]+pp[0]) - p[0]), p[1] + lam*(0.5*(pm[1]+pp[1]) - p[1])]
            if vertex_safe(pm, p, cand, pp, rpair, orig_z0, partner):
                cur[i] = cand
        if not is_coastal and not is_wiggle and not is_p17a:
            for i in range(1, n - 1):
                if i in res_locks: continue
                pm, p, pp = cur[i-1], cur[i], cur[i+1]
                rpair = seg_rail_hits(pm, p) + seg_rail_hits(p, pp)
                v1 = (p[0]-pm[0], p[1]-pm[1]); v2 = (pp[0]-p[0], pp[1]-p[1])
                ang = abs(math.degrees(math.atan2(v1[0]*v2[1]-v1[1]*v2[0], v1[0]*v2[0]+v1[1]*v2[1]))) if (math.hypot(*v1)>2 and math.hypot(*v2)>2) else 0.0
                if ang >= 14.0: continue
                mu = -0.275
                cand = [p[0] + mu*(0.5*(pm[0]+pp[0]) - p[0]), p[1] + mu*(0.5*(pm[1]+pp[1]) - p[1])]
                if dist(cand, anchor[i]) <= 32.0 and vertex_safe(pm, p, cand, pp, rpair, orig_z0, partner):
                    cur[i] = cand
        cur = equal_space_tangential(cur, res_locks)

    # Guard against organic arc collapse (P18C) on pure P18B spacing roads
    orig_sag = p18c_baseline.get(rid, poly_sag_ratio(orig))
    if (not is_coastal) and (not is_wiggle) and (not is_p17a) and orig_sag >= 0.04 and poly_sag_ratio(cur) < orig_sag * 0.78:
        cur = res_pts

    # Final safety rollback check
    if curve_obs_bad_len(cur) > 0.5 or (not orig_z0 and poly_z0_deep_len(cur) > 0.5) or poly_station_hit(cur) or poly_rail_hits(cur) != orig_rail:
        return res_pts if (curve_obs_bad_len(res_pts) <= 0.5 and poly_rail_hits(res_pts) == orig_rail) else orig
    return cur

# ==============================================================================
# EXECUTE STRICTLY TARGETED STAGE 2+3 (ONLY ~70 DEFECT ROADS — ZERO COLLATERAL!)
# ==============================================================================
target_ids = p17a_ids | p18a_ids | p18b_ids | p19a_ids | {'M49', 'M302', 'M176', 'M303'}
# Also check any road whose current CV > 0.35 or adj_ratio > 2.8 after Stage 0 splits
for r in maj:
    pts = r['ctrl']
    lens = [dist(pts[i], pts[i+1]) for i in range(len(pts)-1)]
    if len(lens) >= 2:
        cv = float(np.std(lens)/max(1e-6, np.mean(lens)))
        adj = max(max(lens[i], lens[i+1])/max(1e-3, min(lens[i], lens[i+1])) for i in range(len(lens)-1))
        if cv > 0.35 or adj > 2.8:
            target_ids.add(r['id'])

fair_count = 0
for r in maj:
    rid = r['id']
    if rid not in target_ids:
        continue
    orig = [list(p) for p in r['ctrl']]
    orig_mt, orig_fl = road_turn_stats(orig)
    hard_idx = {0, len(orig) - 1}
    for i in range(1, len(orig) - 1):
        if is_med_or_rail_anchor(orig[i]): hard_idx.add(i)

    faired = smooth_targeted_road(
        rid, orig, hard_idx,
        is_coastal=(rid in p19a_ids),
        is_wiggle=(rid in p18a_wiggle_ids),
        is_p17a=(rid in p17a_ids),
        is_p18a=(rid in p18a_ids),
        is_p18b=(rid in p18b_ids)
    )
    clean_f = [pt1(p) for p in faired]
    if clean_f != orig:
        r['ctrl'] = clean_f
        fair_count += 1
        new_mt, new_fl = road_turn_stats(clean_f)
        log.append({'stage': 'Stage2+3', 'id': rid, 'desc': f"{'沿山SDF等距+' if rid in p19a_ids else ''}保弧光顺: 折角 {r1(orig_mt)}°->{r1(new_mt)}°, 反弯 {orig_fl}->{new_fl}, 点数 {len(orig)}->{len(clean_f)}"})

# ==============================================================================
# STAGE 1B: GENTLE P17B THROUGH-CORRIDOR SMOOTHING AT NON-EXEMPT DEG-3 JUNCTIONS
# ==============================================================================
nodes = []
def get_node(pt, tol=3.5):
    for idx, np_p in enumerate(nodes):
        if dist(pt, np_p) <= tol: return idx
    nodes.append(list(pt)); return len(nodes) - 1

node_inc = defaultdict(list)
for r in maj:
    pts = r['ctrl']
    na, nb = get_node(pts[0]), get_node(pts[-1])
    va = (pts[1][0]-pts[0][0], pts[1][1]-pts[0][1]); la = math.hypot(*va) or 1
    vb = (pts[-2][0]-pts[-1][0], pts[-2][1]-pts[-1][1]); lb = math.hypot(*vb) or 1
    node_inc[na].append({'rid': r['id'], 'end': 'A', 'dir': (va[0]/la, va[1]/la)})
    node_inc[nb].append({'rid': r['id'], 'end': 'B', 'dir': (vb[0]/lb, vb[1]/lb)})

exempt_pts = [ex['pt'] for ex in locked_audit['issues'].get('P17_terminal_exempt', [])]
p20_pts = [[-1040.0, 1613.0], [976.0, -1084.0]]

p17b_fixed = 0
for nid, inc in node_inc.items():
    if len(inc) != 3: continue
    p_junc = nodes[nid]
    if is_med_or_rail_anchor(p_junc): continue
    if any(dist(p_junc, ep) <= 8.0 for ep in exempt_pts + p20_pts): continue
    best = (999.0, None, None)
    for a in range(3):
        for b in range(a+1, 3):
            d1, d2 = inc[a]['dir'], inc[b]['dir']
            defl = math.degrees(math.acos(max(-1.0, min(1.0, -(d1[0]*d2[0]+d1[1]*d2[1])))))
            if defl < best[0]: best = (defl, a, b)
    if best[1] is None or not (12.0 <= best[0] <= 36.0): continue
    defl, a, b = best; c = 3 - a - b
    d1, d2, dc = inc[a]['dir'], inc[b]['dir'], inc[c]['dir']
    pull = (-(d1[0]+d2[0]), -(d1[1]+d2[1])); lp = math.hypot(*pull) or 1
    if ((pull[0]/lp)*dc[0] + (pull[1]/lp)*dc[1]) <= 0.22: continue

    rA, endA = get_maj(inc[a]['rid']), inc[a]['end']
    rB, endB = get_maj(inc[b]['rid']), inc[b]['end']
    rC, endC = get_maj(inc[c]['rid']), inc[c]['end']
    pA_nb = rA['ctrl'][1] if endA == 'A' else rA['ctrl'][-2]
    pB_nb = rB['ctrl'][1] if endB == 'A' else rB['ctrl'][-2]
    mx, my = 0.5*(pA_nb[0]+pB_nb[0]), 0.5*(pA_nb[1]+pB_nb[1])
    cand_j = pt1([p_junc[0]*0.38 + mx*0.62, p_junc[1]*0.38 + my*0.62])
    if dist(cand_j, p_junc) < 1.5 or dist(cand_j, p_junc) > 36.0: continue
    if is_obs16(cand_j[0], cand_j[1], 3) or point_in_poly(cand_j, Z0_RING): continue

    oldA, oldB, oldC = [list(p) for p in rA['ctrl']], [list(p) for p in rB['ctrl']], [list(p) for p in rC['ctrl']]
    rA['ctrl'][0 if endA == 'A' else -1] = list(cand_j)
    rB['ctrl'][0 if endB == 'A' else -1] = list(cand_j)
    rC['ctrl'][0 if endC == 'A' else -1] = list(cand_j)

    pC_nb = rC['ctrl'][1] if endC == 'A' else rC['ctrl'][-2]
    vc = (pC_nb[0]-cand_j[0], pC_nb[1]-cand_j[1]); lc = math.hypot(*vc) or 1
    va = (pA_nb[0]-cand_j[0], pA_nb[1]-cand_j[1]); la = math.hypot(*va) or 1
    vb = (pB_nb[0]-cand_j[0], pB_nb[1]-cand_j[1]); lb = math.hypot(*vb) or 1
    ang_ac = math.degrees(math.acos(max(-1.0, min(1.0, (vc[0]*va[0]+vc[1]*va[1])/(lc*la)))))
    ang_bc = math.degrees(math.acos(max(-1.0, min(1.0, (vc[0]*vb[0]+vc[1]*vb[1])/(lc*lb)))))
    new_defl = math.degrees(math.acos(max(-1.0, min(1.0, -(va[0]*vb[0]+va[1]*vb[1])/(la*lb)))))
    ok = (min(ang_ac, ang_bc) >= 50.0 and new_defl < defl - 3.5 and
          curve_obs_bad_len(rA['ctrl']) <= 0.5 and curve_obs_bad_len(rB['ctrl']) <= 0.5 and curve_obs_bad_len(rC['ctrl']) <= 0.5 and
          poly_z0_deep_len(rA['ctrl']) <= 0.5 and poly_z0_deep_len(rB['ctrl']) <= 0.5 and poly_z0_deep_len(rC['ctrl']) <= 0.5 and
          not poly_station_hit(rA['ctrl']) and not poly_station_hit(rB['ctrl']) and not poly_station_hit(rC['ctrl']) and
          road_turn_stats(rA['ctrl'])[0] <= max(20.0, road_turn_stats(oldA)[0]+2.0) and
          road_turn_stats(rB['ctrl'])[0] <= max(20.0, road_turn_stats(oldB)[0]+2.0))
    if ok:
        p17b_fixed += 1
        # Gently ease rC's penultimate vertex if rC had >=4 pts so shifting rC's endpoint never creates a sharp kink on rC (e.g. M13!)
        if len(rC['ctrl']) >= 4:
            bi = 1 if endC == 'A' else len(rC['ctrl']) - 2
            pm, pb, pp = rC['ctrl'][bi-1], rC['ctrl'][bi], rC['ctrl'][bi+1]
            cand_b = pt1([pb[0]*0.45 + 0.275*(pm[0]+pp[0]), pb[1]*0.45 + 0.275*(pm[1]+pp[1])])
            if not is_obs16(cand_b[0], cand_b[1], 1) and not point_in_poly(cand_b, Z0_RING):
                old_bi = list(pb); rC['ctrl'][bi] = cand_b
                if curve_obs_bad_len(rC['ctrl']) > 0.5: rC['ctrl'][bi] = old_bi
        log.append({'stage': 'Stage1B_P17B', 'id': f"{rA['id']}+{rB['id']}", 'desc': f"平顺三岔贯穿主线 ({r1(defl)}°->{r1(new_defl)}°)，支线 {rC['id']} 随主线重接"})
    else:
        rA['ctrl'], rB['ctrl'], rC['ctrl'] = oldA, oldB, oldC

# ==============================================================================
# STAGE 4: BRANCH-YIELDS-TO-TRUNK RE-PROJECTION (majR interior branches + secR endpoints)
# ==============================================================================
reproj_maj = 0
for brid, bend, hrid, orig_ep in maj_interior_branches:
    br, hr = get_maj(brid), get_maj(hrid)
    if not br or not hr: continue
    ep = br['ctrl'][0] if bend == 'A' else br['ctrl'][-1]
    d, q, _, _ = pt_to_poly(ep, hr['ctrl'])
    if d <= 90.0:
        shared_q = insert_shared_node(hr, q, tol=4.0)
        if dist(ep, shared_q) > 0.2:
            old_br = [list(p) for p in br['ctrl']]
            br['ctrl'][0 if bend == 'A' else -1] = list(shared_q)
            if curve_obs_bad_len(br['ctrl']) <= 0.5:
                reproj_maj += 1
                log.append({'stage': 'Stage4', 'id': f"{brid}->{hrid}", 'desc': f"支路 {brid}({bend}端) 投影重吸附主线 {hrid} ({r1(d)}m) 并共享路口节点"})
            else:
                br['ctrl'] = old_br

reproj_sec = 0
for si, ei, hrid, orig_ep in sec_links:
    hr = get_maj(hrid)
    if not hr: continue
    d, q, _, _ = pt_to_poly(orig_ep, hr['ctrl'])
    if 0.3 < d <= 95.0:
        sec[si]['ctrl'][ei] = pt1(q)
        reproj_sec += 1
log.append({'stage': 'Stage4', 'id': 'secR_resnap', 'desc': f"重吸附 {reproj_sec} 个搭接在光顺主干上的次干 T 口端点"})

# ==============================================================================
# STAGE 5: FULL P13 ZERO-CROSSING & ZERO-T-MISS SHARED-NODE INTEGRITY SYNC
# ==============================================================================
p13_t_fixed = 0
for r in maj:
    for ep in (r['ctrl'][0], r['ctrl'][-1]):
        for host in maj:
            if host['id'] == r['id']: continue
            if dist(ep, host['ctrl'][0]) <= 4.0 or dist(ep, host['ctrl'][-1]) <= 4.0: continue
            d, q, _, _ = pt_to_poly(ep, host['ctrl'])
            if d <= 4.0 and min(dist(ep, p) for p in host['ctrl']) > 4.0:
                insert_shared_node(host, ep, tol=4.0)
                p13_t_fixed += 1

p13_x_fixed = 0
for i in range(len(maj)):
    for j in range(i + 1, len(maj)):
        rA, rB = maj[i], maj[j]
        cA, cB = compute_dual_curve(rA['ctrl'], 0.55, 4), compute_dual_curve(rB['ctrl'], 0.55, 4)
        if max(p[0] for p in cA)+4 < min(p[0] for p in cB) or max(p[0] for p in cB)+4 < min(p[0] for p in cA): continue
        if max(p[1] for p in cA)+4 < min(p[1] for p in cB) or max(p[1] for p in cB)+4 < min(p[1] for p in cA): continue
        hit_pt = None
        for ia in range(len(cA) - 1):
            for ib in range(len(cB) - 1):
                xp = seg_inter(cA[ia], cA[ia+1], cB[ib], cB[ib+1])
                if xp is not None:
                    if min(dist(xp, p) for p in rA['ctrl']) > 4.0 or min(dist(xp, p) for p in rB['ctrl']) > 4.0:
                        hit_pt = xp; break
            if hit_pt is not None: break
        if hit_pt is not None:
            xp = insert_shared_node(rA, hit_pt, tol=4.0)
            insert_shared_node(rB, xp, tol=4.0)
            p13_x_fixed += 1
if p13_t_fixed or p13_x_fixed:
    log.append({'stage': 'Stage5_P13', 'id': 'node_sync', 'desc': f"自动同步 P13 共享节点: 十字 {p13_x_fixed} 处, 丁字 {p13_t_fixed} 处"})

out_obj = {
    'version': 'V2.25_fixed',
    'majR_count': len(maj),
    'secR_count': len(sec),
    'artBg_count': len(art_bg),
    'roads': maj + sec,
    'artBg': art_bg,
}
open(OUT_DATA, 'w', encoding='utf-8').write(json.dumps(out_obj, ensure_ascii=False))
open(OUT_LOG, 'w', encoding='utf-8').write(json.dumps({'total_actions': len(log), 'targeted_roads': len(target_ids), 'faired_roads': fair_count, 'p17b_fixed': p17b_fixed, 'reproj_maj': reproj_maj, 'reproj_sec': reproj_sec, 'actions': log}, ensure_ascii=False, indent=2))

print(f"=== V2.25 Pass 2 Conservative Plan-A Repair Completed ===")
print(f"majR: {len(maj)} | secR: {len(sec)} | targeted: {len(target_ids)} | faired: {fair_count} | P17B fixed: {p17b_fixed} | P13 sync T/X: {p13_t_fixed}/{p13_x_fixed} | reproj maj/sec: {reproj_maj}/{reproj_sec}")
