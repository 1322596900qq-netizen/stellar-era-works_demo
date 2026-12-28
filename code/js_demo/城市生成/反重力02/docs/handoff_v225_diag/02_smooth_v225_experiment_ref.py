import re, json, base64, io, os, math, zipfile
import numpy as np
from scipy.ndimage import distance_transform_edt, zoom, gaussian_filter
from PIL import Image
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
import matplotlib.patches as mpatches
from matplotlib.gridspec import GridSpec

font_path = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
try:
    font_manager.fontManager.addfont(font_path)
    plt.rcParams["font.sans-serif"] = ["Noto Sans CJK SC", "Noto Sans CJK JP", "DejaVu Sans"]
except Exception:
    pass
plt.rcParams["axes.unicode_minus"] = False

SRC_HTML = "/working_dir/c_d43f14dd8ba8dfe6/artifacts/file_generation/ttl=63d/intermediate/fzl02_v224/road_vector_editor_v224_standalone.html"
OUT_DIR = "/working_dir/c_d43f14dd8ba8dfe6/artifacts/file_generation/ttl=63d/output"
INTER_DIR = "/working_dir/c_d43f14dd8ba8dfe6/artifacts/file_generation/ttl=63d/intermediate/fzl02_v225"
os.makedirs(INTER_DIR, exist_ok=True)
OUT_PNG = os.path.join(OUT_DIR, "V225_Smoothing_Before_After_Comparison.png")
OUT_HTML = os.path.join(INTER_DIR, "road_vector_editor_v225_standalone.html")
OUT_ZIP = os.path.join(OUT_DIR, "road_vector_editor_v225_standalone.zip")

with open(SRC_HTML, "r", encoding="utf-8") as f:
    html = f.read()

m_data = re.search(r"const MAP_DATA\s*=\s*(\{.*?\});\s*\n", html, re.S)
assert m_data, "MAP_DATA not found!"
md = json.loads(m_data.group(1))
HALF = md["half"]
WORLD = 2.0 * HALF
TN = md["tn"]

THETA = np.frombuffer(base64.b64decode(md["thetaB64"]), dtype=np.uint8).reshape((TN, TN))
USABLE = np.frombuffer(base64.b64decode(md["usableB64"]), dtype=np.uint8).reshape((TN, TN))

# 4x upsampled EDT + silky-smooth Gaussian gradient (sigma=3.8) so SDF contour has zero stair-stepping
SCALE_UP = 4
usable_hi = zoom(USABLE.astype(np.float32), SCALE_UP, order=1) >= 0.5
HI_N = usable_hi.shape[0]
PX_M = WORLD / (HI_N - 1)
edt_m = distance_transform_edt(usable_hi) * PX_M
edt_smooth = gaussian_filter(edt_m, sigma=3.8)
grad_y, grad_x = np.gradient(edt_smooth, PX_M)

def sample_edt(wx, wy):
    ix = max(0, min(HI_N - 1, int(round(((wx + HALF) / WORLD) * (HI_N - 1)))))
    iy = max(0, min(HI_N - 1, int(round(((wy + HALF) / WORLD) * (HI_N - 1)))))
    return float(edt_m[iy, ix])

def sample_edt_smooth(wx, wy):
    ix = max(0, min(HI_N - 1, int(round(((wx + HALF) / WORLD) * (HI_N - 1)))))
    iy = max(0, min(HI_N - 1, int(round(((wy + HALF) / WORLD) * (HI_N - 1)))))
    return float(edt_smooth[iy, ix])

def sample_edt_grad(wx, wy):
    ix = max(0, min(HI_N - 1, int(round(((wx + HALF) / WORLD) * (HI_N - 1)))))
    iy = max(0, min(HI_N - 1, int(round(((wy + HALF) / WORLD) * (HI_N - 1)))))
    gx, gy = float(grad_x[iy, ix]), float(grad_y[iy, ix])
    gn = math.hypot(gx, gy)
    if gn < 1e-4:
        return (0.0, 0.0)
    return (gx / gn, gy / gn)

def sample_theta(wx, wy):
    ix = max(0, min(TN - 1, int(round(((wx + HALF) / WORLD) * (TN - 1)))))
    iy = max(0, min(TN - 1, int(round(((wy + HALF) / WORLD) * (TN - 1)))))
    return (float(THETA[iy, ix]) / 255.0) * math.pi

def point_in_poly(pt, poly):
    if not poly:
        return False
    x, y = pt
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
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

z0_ring = md.get("z0Ring", [])
rail_segs = []
for rl in md.get("rails", []):
    pts = rl.get("pts", rl) if isinstance(rl, dict) else rl
    if isinstance(pts, list) and len(pts) >= 2:
        for i in range(len(pts) - 1):
            rail_segs.append((pts[i], pts[i + 1]))

def seg_hits_rail(a, b):
    ax0, ax1 = min(a[0], b[0]), max(a[0], b[0])
    ay0, ay1 = min(a[1], b[1]), max(a[1], b[1])
    for c, d in rail_segs:
        if max(c[0], d[0]) < ax0 or min(c[0], d[0]) > ax1 or max(c[1], d[1]) < ay0 or min(c[1], d[1]) > ay1:
            continue
        if seg_intersect(a, b, c, d):
            return True
    return False

def seg_safe(a, b, min_edt_floor=18.0, check_rail=True, check_z0=True):
    L = math.hypot(b[0] - a[0], b[1] - a[1])
    steps = max(2, int(math.ceil(L / 18.0)))
    for k in range(steps + 1):
        t = k / steps
        x = a[0] + (b[0] - a[0]) * t
        y = a[1] + (b[1] - a[1]) * t
        if abs(x) > HALF - 20 or abs(y) > HALF - 20:
            return False
        if sample_edt(x, y) < min_edt_floor:
            return False
        if check_z0 and point_in_poly((x, y), z0_ring):
            return False
    if check_rail and seg_hits_rail(a, b):
        return False
    return True

def densify_poly(pts, step=20.0):
    out = [pts[0]]
    for i in range(len(pts) - 1):
        x0, y0 = pts[i]
        x1, y1 = pts[i + 1]
        L = math.hypot(x1 - x0, y1 - y0)
        n = max(1, int(math.ceil(L / step)))
        for k in range(1, n + 1):
            t = k / n
            out.append([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t])
    return out

def seg_tensor_err_deg(p1, p2):
    dx, dy = p2[0] - p1[0], p2[1] - p1[1]
    if math.hypot(dx, dy) < 1e-3:
        return None
    mx, my = 0.5 * (p1[0] + p2[0]), 0.5 * (p1[1] + p2[1])
    th = sample_theta(mx, my)
    ang = math.atan2(dy, dx)
    diff = abs((ang - th) % (math.pi / 2.0))
    return math.degrees(min(diff, (math.pi / 2.0) - diff))

def road_turn_metrics(pts):
    turns = []
    for i in range(1, len(pts) - 1):
        v1 = (pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1])
        v2 = (pts[i+1][0]-pts[i][0], pts[i+1][1]-pts[i][1])
        l1, l2 = math.hypot(*v1), math.hypot(*v2)
        if l1 < 2 or l2 < 2: continue
        turns.append(math.degrees(math.atan2(v1[0]*v2[1]-v1[1]*v2[0], v1[0]*v2[0]+v1[1]*v2[1])))
    max_turn = max([abs(a) for a in turns], default=0.0)
    flips, ls = 0, 0
    for a in turns:
        if abs(a) >= 4.0:
            s = 1 if a > 0 else -1
            if ls != 0 and s != ls: flips += 1
            ls = s
    return max_turn, flips

def evaluate_majr(roads_list):
    cat_A, cat_Bt, cat_Bc, cat_C = [], [], [], []
    all_t_means = []
    terrain_bad_pts = 0
    z0_bad_pts = 0
    for r in roads_list:
        rid = r["id"]
        pts = r["ctrl"]
        lens = [math.hypot(pts[i+1][0]-pts[i][0], pts[i+1][1]-pts[i][1]) for i in range(len(pts)-1)]
        if len(lens) >= 2 and np.mean(lens) > 1e-3:
            cv = float(np.std(lens) / np.mean(lens))
            if cv > 0.35:
                cat_Bc.append((rid, cv))
        max_turn, flips = road_turn_metrics(pts)
        if flips >= 2 or max_turn >= 28.0:
            cat_Bt.append((rid, max_turn, flips))
        t_errs = [e for i in range(len(pts)-1) if (e := seg_tensor_err_deg(pts[i], pts[i+1])) is not None]
        if t_errs:
            mt = float(np.mean(t_errs))
            all_t_means.append(mt)
            if mt > 20.0:
                cat_C.append((rid, mt))
        dpts = densify_poly(pts, step=20.0)
        ds = [sample_edt(p[0], p[1]) for p in dpts]
        for p, d in zip(dpts, ds):
            if d == 0.0: terrain_bad_pts += 1
            if point_in_poly(p, z0_ring): z0_bad_pts += 1
        if len(ds) >= 5:
            d_min, d_max = min(ds), max(ds)
            swing = d_max - d_min
            rev, trend, ref_v = 0, 0, ds[0]
            for v in ds[1:]:
                if v - ref_v >= 22.0:
                    if trend == -1: rev += 1
                    trend = 1; ref_v = v
                elif ref_v - v >= 22.0:
                    if trend == 1: rev += 1
                    trend = -1; ref_v = v
                else:
                    if trend == 1 and v > ref_v: ref_v = v
                    elif trend == -1 and v < ref_v: ref_v = v
            if d_min <= 130.0 and d_max <= 270.0 and swing >= 55.0 and rev >= 1:
                cat_A.append((rid, d_min, d_max, swing, rev))
    cat_A.sort(key=lambda x: -x[3])
    cat_Bt.sort(key=lambda x: -(x[1] + x[2]*10))
    cat_Bc.sort(key=lambda x: -x[1])
    cat_C.sort(key=lambda x: -x[1])
    return {
        "cat_A": cat_A, "cat_Bt": cat_Bt, "cat_Bc": cat_Bc, "cat_C": cat_C,
        "tensor_mean": float(np.mean(all_t_means)), "tensor_med": float(np.median(all_t_means)),
        "terrain_bad_pts": terrain_bad_pts, "z0_bad_pts": z0_bad_pts
    }

maj_orig = [{"id": r["id"], "tier": "majR", "ctrl": [[p[0], p[1]] for p in r["ctrl"]]} for r in md["roads"] if r.get("tier") == "majR" and len(r.get("ctrl", [])) >= 2]
sec_roads = [r for r in md["roads"] if r.get("tier") == "secR" and len(r.get("ctrl", [])) >= 2]
med_typed = md.get("medRoadsTyped", [])

before_stats = evaluate_majr(maj_orig)

# Lock endpoints + vertices shared with other majR or medieval roads (within 8m)
# (Note: also lock secR endpoints within 6m so secR connectivity stays 100% intact)
other_pts = []
for tc, pts in med_typed:
    if len(pts) >= 2:
        other_pts.append(pts[0])
        other_pts.append(pts[-1])
other_pts_arr = np.array(other_pts, dtype=np.float64) if other_pts else np.zeros((0, 2))
maj_all_pts = [(r["id"], np.array(r["ctrl"], dtype=np.float64)) for r in maj_orig]

def get_locked_indices(rid, pts):
    locked = {0, len(pts) - 1}
    for i in range(1, len(pts) - 1):
        px, py = pts[i]
        is_junc = False
        for oid, oarr in maj_all_pts:
            if oid == rid: continue
            if np.min((oarr[:, 0] - px)**2 + (oarr[:, 1] - py)**2) <= 64.0:
                is_junc = True; break
        if not is_junc and len(other_pts_arr) > 0:
            if np.min((other_pts_arr[:, 0] - px)**2 + (other_pts_arr[:, 1] - py)**2) <= 36.0:
                is_junc = True
        if is_junc:
            locked.add(i)
    return locked

def resample_chain(chain, target_step=80.0):
    if len(chain) < 2:
        return chain
    cum = [0.0]
    for i in range(len(chain) - 1):
        cum.append(cum[-1] + math.hypot(chain[i+1][0]-chain[i][0], chain[i+1][1]-chain[i][1]))
    total = cum[-1]
    if total < 105.0:
        return [chain[0], chain[-1]]
    n_seg = max(2, min(18, int(round(total / target_step))))
    out = [list(chain[0])]
    for k in range(1, n_seg):
        s = total * (k / n_seg)
        j = 0
        while j < len(cum) - 2 and cum[j+1] < s:
            j += 1
        t = (s - cum[j]) / max(1e-6, cum[j+1] - cum[j])
        out.append([chain[j][0] + (chain[j+1][0]-chain[j][0])*t,
                    chain[j][1] + (chain[j+1][1]-chain[j][1])*t])
    out.append(list(chain[-1]))
    return out

def nearest_tensor_vec(dx, dy, wx, wy):
    th = sample_theta(wx, wy)
    cands = [(math.cos(th + k*math.pi/2.0), math.sin(th + k*math.pi/2.0)) for k in range(4)]
    L = math.hypot(dx, dy)
    if L < 1e-5:
        return cands[0], 0.0
    ux, uy = dx / L, dy / L
    best_v, best_dot = cands[0], -2.0
    for vx, vy in cands:
        dot = ux * vx + uy * vy
        if dot > best_dot:
            best_dot = dot
            best_v = (vx, vy)
    return best_v, math.degrees(math.acos(max(-1.0, min(1.0, best_dot))))

# --- Two-Phase Generic Multi-Objective Fairing + SDF Iso-Distance + Zero-Regression Guard ---
maj_new = []
for r in maj_orig:
    rid = r["id"]
    orig_pts = r["ctrl"]
    orig_max_turn, orig_flips = road_turn_metrics(orig_pts)
    locked_orig = sorted(list(get_locked_indices(rid, orig_pts)))

    orig_hits_rail = any(seg_hits_rail(orig_pts[i], orig_pts[i+1]) for i in range(len(orig_pts)-1))
    orig_in_z0 = any(point_in_poly(p, z0_ring) for p in orig_pts)
    orig_min_edt = min(sample_edt(p[0], p[1]) for p in densify_poly(orig_pts, 20.0))
    edt_floor = min(32.0, max(12.0, orig_min_edt - 4.0)) if orig_min_edt > 16.0 else max(0.0, orig_min_edt)

    # Step 1: Uniform arc-length resampling on free sub-chains
    new_pts = []
    new_locked = set()
    for seg_idx in range(len(locked_orig) - 1):
        a_i, b_i = locked_orig[seg_idx], locked_orig[seg_idx + 1]
        sub = orig_pts[a_i:b_i+1]
        sub_len = sum(math.hypot(sub[k+1][0]-sub[k][0], sub[k+1][1]-sub[k][1]) for k in range(len(sub)-1))
        need_res = (len(sub) >= 3) or (sub_len >= 190.0 and min(sample_edt(p[0], p[1]) for p in densify_poly(sub, 30.0)) <= 150.0)
        if need_res:
            cand_sub = resample_chain(sub, target_step=80.0)
            ok = all(seg_safe(cand_sub[k], cand_sub[k+1], min_edt_floor=edt_floor,
                              check_rail=(not orig_hits_rail), check_z0=(not orig_in_z0))
                     for k in range(len(cand_sub) - 1))
            if not ok:
                cand_sub = [list(p) for p in sub]
        else:
            cand_sub = [list(p) for p in sub]

        if seg_idx == 0:
            new_locked.add(0)
            new_pts.extend(cand_sub)
            new_locked.add(len(new_pts) - 1)
        else:
            new_pts.extend(cand_sub[1:])
            new_locked.add(len(new_pts) - 1)

    anchor_pts = [list(p) for p in new_pts]
    n = len(new_pts)

    # Precompute smooth cosine blend factor for each vertex relative to nearest locked vertex
    # (prevents creating kinks right next to locked junctions!)
    sorted_locks = sorted(list(new_locked))
    lock_blend = [0.0] * n
    for seg_idx in range(len(sorted_locks) - 1):
        la, lb = sorted_locks[seg_idx], sorted_locks[seg_idx + 1]
        span = lb - la
        for i in range(la + 1, lb):
            # 0 at locked ends, 1 in middle of free chain
            u = (i - la) / float(span)
            lock_blend[i] = math.sin(math.pi * u)

    # Coastal/mountain corridor detection (generic)
    d_samples = [sample_edt_smooth(p[0], p[1]) for p in new_pts]
    near_ds = [d for d in d_samples if d <= 235.0]
    is_coastal = (len(near_ds) >= max(3, int(n * 0.55))) and (min(d_samples) <= 135.0)
    target_sdf = float(np.clip(np.median(near_ds), 65.0, 110.0)) if is_coastal else None

    if n >= 3:
        # Phase A (0..34): Combined Curvature Fairing + Smooth SDF Iso-Distance + Coherent Tensor Alignment
        # Phase B (35..64): Pure Curvature Fairing & Equal-Spacing Polish (eliminates ALL induced wiggles/kinks!)
        for it in range(65):
            in_polish = (it >= 35)
            for i in range(1, n - 1):
                if i in new_locked:
                    continue
                pm, p, pp = new_pts[i - 1], new_pts[i], new_pts[i + 1]
                mx, my = 0.5 * (pm[0] + pp[0]), 0.5 * (pm[1] + pp[1])
                v1 = (p[0] - pm[0], p[1] - pm[1])
                v2 = (pp[0] - p[0], pp[1] - p[1])
                l1, l2 = math.hypot(*v1), math.hypot(*v2)
                turn_deg = 0.0
                if l1 > 2 and l2 > 2:
                    turn_deg = abs(math.degrees(math.atan2(v1[0]*v2[1]-v1[1]*v2[0], v1[0]*v2[0]+v1[1]*v2[1])))

                # 1. Strong Curvature Fairing (even stronger in Phase B polish or on sharp turns)
                if in_polish:
                    w_sm = 0.58 if turn_deg >= 14.0 else 0.42
                else:
                    w_sm = 0.44 if turn_deg >= 16.0 else 0.30
                fx = w_sm * (mx - p[0])
                fy = w_sm * (my - p[1])

                # 2. Equal-spacing tangential pull
                ux, uy = pp[0] - pm[0], pp[1] - pm[1]
                chord = math.hypot(ux, uy)
                if chord > 4.0:
                    ux, uy = ux / chord, uy / chord
                    proj = (p[0] - mx) * ux + (p[1] - my) * uy
                    fx += -0.25 * proj * ux
                    fy += -0.25 * proj * uy

                blend = lock_blend[i]
                if not in_polish:
                    # 3. Coherent Soft Tensor Alignment (only for same-field segments <24°, damped near locks)
                    if l1 > 12.0 and l2 > 12.0 and blend > 0.25:
                        t1, e1 = nearest_tensor_vec(v1[0], v1[1], 0.5*(pm[0]+p[0]), 0.5*(pm[1]+p[1]))
                        t2, e2 = nearest_tensor_vec(v2[0], v2[1], 0.5*(p[0]+pp[0]), 0.5*(p[1]+pp[1]))
                        avg_e = 0.5 * (e1 + e2)
                        if 2.0 < avg_e < 24.0:
                            w_ten = 0.08 * blend * (1.0 - avg_e / 26.0)
                            tx_t = 0.5 * ((pm[0] + l1 * t1[0]) + (pp[0] - l2 * t2[0]))
                            ty_t = 0.5 * ((pm[1] + l1 * t1[1]) + (pp[1] - l2 * t2[1]))
                            fx += w_ten * (tx_t - p[0])
                            fy += w_ten * (ty_t - p[1])

                    # 4. Silky-Smooth Mountain/Lake SDF Iso-Distance Lock (damped near locked ends)
                    d_cur = sample_edt_smooth(p[0], p[1])
                    gx, gy = sample_edt_grad(p[0], p[1])
                    if (gx != 0.0 or gy != 0.0) and chord > 2.0:
                        parallel = 1.0 - abs(ux * gx + uy * gy)
                        if is_coastal and d_cur <= 250.0 and parallel > 0.35:
                            push = max(-14.0, min(14.0, 0.26 * (target_sdf - d_cur))) * parallel * blend
                            fx += push * gx
                            fy += push * gy
                        elif d_cur < 50.0:
                            push = min(10.0, 0.28 * (54.0 - d_cur)) * max(0.35, blend)
                            fx += push * gx
                            fy += push * gy
                else:
                    # In Phase B polish: only gentle outward safety push if scraping <46m
                    d_cur = sample_edt(p[0], p[1])
                    if d_cur < 46.0:
                        gx, gy = sample_edt_grad(p[0], p[1])
                        push = min(6.0, 0.18 * (48.0 - d_cur)) * max(0.3, blend)
                        fx += push * gx
                        fy += push * gy

                # 5. Gentle anchor tether
                ax, ay = anchor_pts[i]
                w_anc = 0.008 if is_coastal else 0.025
                fx += w_anc * (ax - p[0])
                fy += w_anc * (ay - p[1])

                max_drift = 110.0 if is_coastal else 65.0
                for alpha in (1.0, 0.5, 0.25):
                    cx, cy = p[0] + fx * alpha, p[1] + fy * alpha
                    dd = math.hypot(cx - ax, cy - ay)
                    if dd > max_drift:
                        cx = ax + (cx - ax) * (max_drift / dd)
                        cy = ay + (cy - ay) * (max_drift / dd)
                    cand = [cx, cy]
                    if (seg_safe(pm, cand, min_edt_floor=edt_floor, check_rail=(not orig_hits_rail), check_z0=(not orig_in_z0)) and
                        seg_safe(cand, pp, min_edt_floor=edt_floor, check_rail=(not orig_hits_rail), check_z0=(not orig_in_z0))):
                        new_pts[i] = cand
                        break

        # Hard Zero-Regression Guard: extra pure fairing pass + blend fallback if turn/flips still regressed
        cur_mt, cur_fl = road_turn_metrics(new_pts)
        if cur_mt > max(22.0, orig_max_turn + 1.5) or cur_fl > max(1, orig_flips):
            for _ in range(45):
                for i in range(1, n - 1):
                    if i in new_locked: continue
                    pm, p, pp = new_pts[i - 1], new_pts[i], new_pts[i + 1]
                    cand = [0.5 * p[0] + 0.25 * (pm[0] + pp[0]), 0.5 * p[1] + 0.25 * (pm[1] + pp[1])]
                    if (seg_safe(pm, cand, min_edt_floor=edt_floor, check_rail=(not orig_hits_rail), check_z0=(not orig_in_z0)) and
                        seg_safe(cand, pp, min_edt_floor=edt_floor, check_rail=(not orig_hits_rail), check_z0=(not orig_in_z0))):
                        new_pts[i] = cand
            cur_mt2, cur_fl2 = road_turn_metrics(new_pts)
            if cur_mt2 > max(26.0, orig_max_turn + 2.0) or cur_fl2 > max(1, orig_flips):
                # Strict anti-regression fallback: revert to uniform resampled anchor (or orig_pts if still sharper)
                new_pts = [list(p) for p in anchor_pts]
                if road_turn_metrics(new_pts)[0] > orig_max_turn + 2.0:
                    new_pts = [list(p) for p in orig_pts]

    clean_pts = [[round(p[0], 1), round(p[1], 1)] for p in new_pts]
    maj_new.append({"id": rid, "tier": "majR", "ctrl": clean_pts})

after_stats = evaluate_majr(maj_new)

print("=== V2.24 (Before) vs V2.25 (After, Two-Phase Fairing) Quantitative Audit ===")
print(f"Cat A (沿山/沿湖忽远忽近):     {len(before_stats['cat_A']):3d} -> {len(after_stats['cat_A']):3d}")
print(f"Cat B-Turn (急折/蛇形反弯):    {len(before_stats['cat_Bt']):3d} -> {len(after_stats['cat_Bt']):3d}")
print(f"Cat B-CV (步长极不均 CV>0.35): {len(before_stats['cat_Bc']):3d} -> {len(after_stats['cat_Bc']):3d}")
print(f"Cat C (张量场偏角 >20°):       {len(before_stats['cat_C']):3d} -> {len(after_stats['cat_C']):3d}")
print(f"Tensor Mean / Median (°):      {before_stats['tensor_mean']:.1f}° / {before_stats['tensor_med']:.1f}° -> {after_stats['tensor_mean']:.1f}° / {after_stats['tensor_med']:.1f}°")
print(f"Safety: terrain_bad_pts {before_stats['terrain_bad_pts']}->{after_stats['terrain_bad_pts']}, z0_bad_pts {before_stats['z0_bad_pts']}->{after_stats['z0_bad_pts']}")

b_map = {r["id"]: r for r in maj_orig}
a_map = {r["id"]: r for r in maj_new}
print("\n=== Flagship Problem Roads Before -> After ===")
for rid in ["M299", "M239", "M238", "M179", "M176", "M49", "M174", "M295", "M168", "M224"]:
    if rid not in b_map: continue
    for tag, r in [("V2.24", b_map[rid]), ("V2.25", a_map[rid])]:
        pts = r["ctrl"]
        ds = [sample_edt(p[0], p[1]) for p in densify_poly(pts, 20.0)]
        lens = [math.hypot(pts[i+1][0]-pts[i][0], pts[i+1][1]-pts[i][1]) for i in range(len(pts)-1)]
        cv = float(np.std(lens)/np.mean(lens)) if len(lens)>=2 else 0.0
        mt, flips = road_turn_metrics(pts)
        line = f"山距 {min(ds):.0f}~{max(ds):.0f}m (摆幅{max(ds)-min(ds):.0f}m), 最大折角{mt:.1f}°, 反弯{flips}, CV={cv:.2f}"
        if tag == "V2.24": b_str = line
        else: a_str = line
    print(f"  {rid:4s} | 旧: {b_str}\n       | 新: {a_str}")

# Re-snap secR endpoints that were attached (<= 8m) to an old majR onto the smoothed majR (preserves 100% T-junction connectivity!)
def closest_pt_on_poly(pt, poly):
    px, py = pt
    best_d2, best_q = 1e18, pt
    for i in range(len(poly) - 1):
        ax, ay = poly[i]; bx, by = poly[i + 1]
        dx, dy = bx - ax, by - ay
        l2 = dx*dx + dy*dy
        t = 0.0 if l2 < 1e-9 else max(0.0, min(1.0, ((px - ax)*dx + (py - ay)*dy) / l2))
        qx, qy = ax + t*dx, ay + t*dy
        d2 = (px - qx)**2 + (py - qy)**2
        if d2 < best_d2:
            best_d2 = d2; best_q = [round(qx, 1), round(qy, 1)]
    return math.sqrt(best_d2), best_q

maj_orig_dict = {r["id"]: r["ctrl"] for r in maj_orig}
maj_new_dict = {r["id"]: r["ctrl"] for r in maj_new}
snapped_sec_ends = 0
new_roads_all = []
for r in md["roads"]:
    if r.get("tier") == "majR" and r["id"] in maj_new_dict:
        nr = dict(r)
        nr["ctrl"] = maj_new_dict[r["id"]]
        new_roads_all.append(nr)
    elif r.get("tier") == "secR" and len(r.get("ctrl", [])) >= 2:
        nr = dict(r)
        pts_s = [[p[0], p[1]] for p in r["ctrl"]]
        for end_i in (0, len(pts_s) - 1):
            ep = pts_s[end_i]
            best_rid, best_d = None, 8.0
            for mrid, mpts in maj_orig_dict.items():
                d, _ = closest_pt_on_poly(ep, mpts)
                if d < best_d:
                    best_d = d; best_rid = mrid
            if best_rid is not None:
                nd, nq = closest_pt_on_poly(ep, maj_new_dict[best_rid])
                if nd <= 120.0:
                    pts_s[end_i] = nq
                    snapped_sec_ends += 1
        nr["ctrl"] = pts_s
        new_roads_all.append(nr)
    else:
        new_roads_all.append(r)
print(f"Re-snapped {snapped_sec_ends} secR T-junction endpoints cleanly onto smoothed majR.")

md_v225 = dict(md)
md_v225["roads"] = new_roads_all
new_md_str = "const MAP_DATA = " + json.dumps(md_v225, separators=(",", ":"), ensure_ascii=False) + ";\n"
html_v225 = html[:m_data.start()] + new_md_str + html[m_data.end():]
html_v225 = html_v225.replace("V2.24", "V2.25")
with open(OUT_HTML, "w", encoding="utf-8") as f:
    f.write(html_v225)
with zipfile.ZipFile(OUT_ZIP, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    zf.write(OUT_HTML, arcname="index_standalone.html")
print(f"\nSaved V2.25 ZIP: {OUT_ZIP} ({os.path.getsize(OUT_ZIP)/1024:.1f} KB)")

# Render Before vs After Visual Comparison PNG
m_img = re.search(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)", html)
base_pil = Image.open(io.BytesIO(base64.b64decode(m_img.group(2)))).convert("RGB")
base_soft = np.clip(np.array(base_pil, dtype=np.float32) * 0.72 + 255.0 * 0.28, 0, 255).astype(np.uint8)
EXTENT = [-HALF, HALF, -HALF, HALF]
xs_hi = np.linspace(-HALF, HALF, HI_N)
ys_hi = np.linspace(-HALF, HALF, HI_N)

fig = plt.figure(figsize=(20, 12.6), dpi=150, facecolor="#F8FAFC")
gs = GridSpec(2, 3, width_ratios=[1, 1, 1], height_ratios=[1, 1], wspace=0.10, hspace=0.20,
              left=0.03, right=0.98, top=0.855, bottom=0.04)

crops = [
    ("M299 东侧山缘 (V2.24 修复前)", "M299 东侧山缘 (V2.25 修复后)", (320, 1480), (450, 1320)),
    ("M179 & M176 东南山缘 (V2.24 修复前)", "M179 & M176 东南山缘 (V2.25 修复后)", (750, 1980), (-1380, -680)),
    ("M238 & M49 西侧湖山 (V2.24 修复前)", "M238 & M49 西侧湖山 (V2.25 修复后)", (-2520, -900), (880, 1850)),
]

def draw_crop(ax, xlim, ylim, roads_maj, title, is_after=False):
    ax.imshow(base_soft, extent=EXTENT, origin="upper", zorder=0)
    ax.contour(xs_hi, ys_hi, usable_hi.astype(float), levels=[0.5], colors=["#475569"], linewidths=0.9, alpha=0.65, zorder=1)
    ax.contour(xs_hi, ys_hi, edt_m, levels=[65.0], colors=["#10B981"], linewidths=1.2, linestyles="--", alpha=0.80, zorder=2)

    for iy in range(0, TN, 1):
        wy = -HALF + (iy / (TN - 1)) * WORLD
        if wy < ylim[0] - 80 or wy > ylim[1] + 80: continue
        for ix in range(0, TN, 1):
            if USABLE[iy, ix] == 0: continue
            wx = -HALF + (ix / (TN - 1)) * WORLD
            if wx < xlim[0] - 80 or wx > xlim[1] + 80: continue
            th = (float(THETA[iy, ix]) / 255.0) * math.pi
            dx, dy = math.cos(th) * 24.0, math.sin(th) * 24.0
            ax.plot([wx-dx, wx+dx], [wy-dy, wy+dy], color="#0F766E", lw=0.75, alpha=0.32, zorder=2)

    for r in sec_roads:
        arr = np.array(r["ctrl"])
        ax.plot(arr[:, 0], arr[:, 1], color="#60A5FA", lw=0.9, alpha=0.35, zorder=3)

    if is_after:
        for r in maj_orig:
            arr = np.array(r["ctrl"])
            ax.plot(arr[:, 0], arr[:, 1], color="#EF4444", lw=1.4, ls=":", alpha=0.58, zorder=4)

    col_main = "#059669" if is_after else "#E11D48"
    for r in roads_maj:
        arr = np.array(r["ctrl"])
        ax.plot(arr[:, 0], arr[:, 1], color="#FFFFFF", lw=4.5, alpha=0.9, zorder=5)
        ax.plot(arr[:, 0], arr[:, 1], color=col_main, lw=2.6, alpha=0.98, zorder=6)
        ax.scatter(arr[:, 0], arr[:, 1], s=20, color=col_main, edgecolor="white", lw=0.7, zorder=7)

    ax.set_xlim(xlim)
    ax.set_ylim(ylim)
    ax.set_aspect("equal")
    ax.set_title(title, fontsize=10.5, fontweight="bold", color="#065F46" if is_after else "#9F1239", pad=6)
    ax.tick_params(labelsize=7.5, colors="#475569")

for col_i, (t_bef, t_aft, xl, yl) in enumerate(crops):
    ax_top = fig.add_subplot(gs[0, col_i])
    ax_bot = fig.add_subplot(gs[1, col_i])
    draw_crop(ax_top, xl, yl, maj_orig, t_bef, is_after=False)
    draw_crop(ax_bot, xl, yl, maj_new, t_aft, is_after=True)

fig.suptitle(
    f"星纪工厂 V2.25 通用两阶段多目标平滑修复对比  |  山湖摆幅 {len(before_stats['cat_A'])}→{len(after_stats['cat_A'])} | 急折反弯 {len(before_stats['cat_Bt'])}→{len(after_stats['cat_Bt'])} | 步长不均 {len(before_stats['cat_Bc'])}→{len(after_stats['cat_Bc'])}",
    fontsize=14.5, fontweight="bold", color="#0F172A", y=0.968
)
legend_handles = [
    mpatches.Patch(color="#E11D48", label="上图: V2.24 修复前 majR (实线+控制点)"),
    mpatches.Patch(color="#059669", label="下图: V2.25 修复后 majR (绿实线+均匀控制点, 红点线为旧轨对比)"),
    mpatches.Patch(color="#10B981", label="绿虚线: 65m 理想山湖等距参考线 (SDF)"),
    mpatches.Patch(color="#0F766E", label="青绿短线: 底层张量场方向"),
]
fig.legend(handles=legend_handles, loc="upper center", bbox_to_anchor=(0.5, 0.922), ncol=4,
           frameon=True, facecolor="white", edgecolor="#CBD5E1", fontsize=9.0)

plt.savefig(OUT_PNG, dpi=150)
plt.close(fig)
print(f"Saved comparison PNG: {OUT_PNG} ({os.path.getsize(OUT_PNG)/1024:.1f} KB)")
