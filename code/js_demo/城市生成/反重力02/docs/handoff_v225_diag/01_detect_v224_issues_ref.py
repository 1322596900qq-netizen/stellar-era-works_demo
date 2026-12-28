import re, json, base64, io, os, math
import numpy as np
from scipy.ndimage import distance_transform_edt
from PIL import Image
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
import matplotlib.patches as mpatches
from matplotlib.gridspec import GridSpec
import matplotlib.patheffects as pe

font_path = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
try:
    font_manager.fontManager.addfont(font_path)
    plt.rcParams["font.sans-serif"] = ["Noto Sans CJK SC", "Noto Sans CJK JP", "DejaVu Sans"]
except Exception:
    pass
plt.rcParams["axes.unicode_minus"] = False

SRC_HTML = "/working_dir/c_d43f14dd8ba8dfe6/artifacts/file_generation/ttl=63d/intermediate/fzl02_v224/road_vector_editor_v224_standalone.html"
OUT_PNG = "/working_dir/c_d43f14dd8ba8dfe6/artifacts/file_generation/ttl=63d/output/V224_MajR_Problem_Detection_Map.png"

with open(SRC_HTML, "r", encoding="utf-8") as f:
    html = f.read()

m_data = re.search(r"const MAP_DATA\s*=\s*(\{.*?\});\s*\n", html, re.S)
assert m_data, "MAP_DATA not found!"
md = json.loads(m_data.group(1))
HALF = md["half"]          # 3350
WORLD = 2.0 * HALF         # 6700
TN = md["tn"]              # 96
CELL_M = WORLD / (TN - 1)  # ~70.53m

THETA = np.frombuffer(base64.b64decode(md["thetaB64"]), dtype=np.uint8).reshape((TN, TN))
USABLE = np.frombuffer(base64.b64decode(md["usableB64"]), dtype=np.uint8).reshape((TN, TN))

# High-res distance transform to unusable terrain (mountains/water) in meters
# Note: USABLE[iy, ix] uses y_pos indexing: iy=0 -> y=-HALF, iy=TN-1 -> y=+HALF
# Upsample USABLE 4x for smoother contour & distance sampling (~17.6m/px)
SCALE_UP = 4
from scipy.ndimage import zoom
usable_hi = zoom(USABLE.astype(np.float32), SCALE_UP, order=1) >= 0.5
edt_m = distance_transform_edt(usable_hi) * (WORLD / (TN * SCALE_UP - 1))
HI_N = usable_hi.shape[0]

def sample_edt(wx, wy):
    u = (wx + HALF) / WORLD
    v = (wy + HALF) / WORLD
    ix = max(0, min(HI_N - 1, int(round(u * (HI_N - 1)))))
    iy = max(0, min(HI_N - 1, int(round(v * (HI_N - 1)))))
    return float(edt_m[iy, ix])

def sample_theta(wx, wy):
    ix = max(0, min(TN - 1, int(round(((wx + HALF) / WORLD) * (TN - 1)))))
    iy = max(0, min(TN - 1, int(round(((wy + HALF) / WORLD) * (TN - 1)))))
    return (float(THETA[iy, ix]) / 255.0) * math.pi

def densify_poly(pts, step=25.0):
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

maj_roads = [r for r in md["roads"] if r.get("tier") == "majR" and len(r.get("ctrl", [])) >= 2]
sec_roads = [r for r in md["roads"] if r.get("tier") == "secR" and len(r.get("ctrl", [])) >= 2]
art_paths = [p for p in md.get("artBg", []) if len(p) >= 2] + [r["ctrl"] for r in md["roads"] if r.get("tier") == "artR" and len(r.get("ctrl", [])) >= 2]

# --- 1. Detect all 3 issue categories ---
cat_A = []  # Coastal/mountain clearance oscillation
cat_B_turn = []  # Sharp turn / wiggle
cat_B_cv = []    # Uneven step length
cat_C = []  # Severe tensor misalignment

road_by_id = {r["id"]: r for r in maj_roads}

for r in maj_roads:
    rid = r["id"]
    pts = r["ctrl"]
    # Step lengths & CV
    lens = [math.hypot(pts[i+1][0]-pts[i][0], pts[i+1][1]-pts[i][1]) for i in range(len(pts)-1)]
    total_len = sum(lens)
    if len(lens) >= 2 and np.mean(lens) > 1e-3:
        cv = float(np.std(lens) / np.mean(lens))
        if cv > 0.35:
            cat_B_cv.append({"id": rid, "cv": cv, "n": len(pts), "len": total_len})

    # Turns & sign flips
    turns = []
    for i in range(1, len(pts) - 1):
        v1 = (pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1])
        v2 = (pts[i+1][0]-pts[i][0], pts[i+1][1]-pts[i][1])
        l1, l2 = math.hypot(*v1), math.hypot(*v2)
        if l1 < 2 or l2 < 2:
            continue
        ang = math.degrees(math.atan2(v1[0]*v2[1]-v1[1]*v2[0], v1[0]*v2[0]+v1[1]*v2[1]))
        turns.append(ang)
    max_turn = max([abs(a) for a in turns], default=0.0)
    flips = 0
    last_s = 0
    for a in turns:
        if abs(a) >= 4.0:
            s = 1 if a > 0 else -1
            if last_s != 0 and s != last_s:
                flips += 1
            last_s = s
    if flips >= 2 or max_turn >= 28.0:
        cat_B_turn.append({"id": rid, "max_turn": max_turn, "flips": flips, "n": len(pts)})

    # Tensor misalignment
    t_errs = [e for i in range(len(pts)-1) if (e := seg_tensor_err_deg(pts[i], pts[i+1])) is not None]
    if t_errs:
        mean_t = float(np.mean(t_errs))
        if mean_t > 20.0:
            cat_C.append({"id": rid, "mean_err": mean_t, "max_err": float(np.max(t_errs)), "len": total_len})

    # Mountain/lake edge clearance oscillation (Category A)
    dpts = densify_poly(pts, step=20.0)
    ds = [sample_edt(p[0], p[1]) for p in dpts]
    if len(ds) >= 5:
        d_min, d_max = min(ds), max(ds)
        swing = d_max - d_min
        # Count significant reversals (local peaks/valleys with >= 20m change)
        rev = 0
        trend = 0
        ref_v = ds[0]
        for v in ds[1:]:
            if v - ref_v >= 22.0:
                if trend == -1:
                    rev += 1
                trend = 1
                ref_v = v
            elif ref_v - v >= 22.0:
                if trend == 1:
                    rev += 1
                trend = -1
                ref_v = v
            else:
                if trend == 1 and v > ref_v:
                    ref_v = v
                elif trend == -1 and v < ref_v:
                    ref_v = v
        # Near-edge corridor: median/max within 260m, min <= 130m, swing >= 55m, >= 1 reversal
        if d_min <= 130.0 and d_max <= 270.0 and swing >= 55.0 and rev >= 1:
            cat_A.append({"id": rid, "d_min": d_min, "d_max": d_max, "swing": swing, "rev": rev, "len": total_len})

cat_A.sort(key=lambda x: -x["swing"])
cat_B_turn.sort(key=lambda x: -(x["max_turn"] + x["flips"]*10))
cat_B_cv.sort(key=lambda x: -x["cv"])
cat_C.sort(key=lambda x: -x["mean_err"])

print(f"Detected Cat A (沿山/沿湖忽远忽近): {len(cat_A)}")
for x in cat_A:
    p0 = road_by_id[x['id']]['ctrl'][0]
    print(f"  {x['id']}: {x['d_min']:.0f}~{x['d_max']:.0f}m (摆幅{x['swing']:.0f}m, {x['rev']}次折返) @ ({p0[0]:.0f},{p0[1]:.0f})")

print(f"\nDetected Cat B-Turn (急折/蛇形反弯): {len(cat_B_turn)}")
for x in cat_B_turn:
    p0 = road_by_id[x['id']]['ctrl'][0]
    print(f"  {x['id']}: max={x['max_turn']:.1f}°, flips={x['flips']} @ ({p0[0]:.0f},{p0[1]:.0f})")

print(f"\nDetected Cat B-CV (步长极不均 CV>0.35): {len(cat_B_cv)} (Top 6)")
for x in cat_B_cv[:6]:
    p0 = road_by_id[x['id']]['ctrl'][0]
    print(f"  {x['id']}: CV={x['cv']:.2f} ({x['n']}pts) @ ({p0[0]:.0f},{p0[1]:.0f})")

print(f"\nDetected Cat C (张量场偏角>20°): {len(cat_C)} (Top 10)")
for x in cat_C[:10]:
    p0 = road_by_id[x['id']]['ctrl'][0]
    print(f"  {x['id']}: mean={x['mean_err']:.1f}°, max={x['max_err']:.1f}° @ ({p0[0]:.0f},{p0[1]:.0f})")

# --- 2. Prepare Base Terrain Image ---
m_img = re.search(r"data:image/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)", html)
base_pil = Image.open(io.BytesIO(base64.b64decode(m_img.group(2)))).convert("RGB")
base_arr = np.array(base_pil, dtype=np.float32)
# Soften slightly toward white so highlighted roads and labels stand out clearly
base_soft = np.clip(base_arr * 0.68 + 255.0 * 0.32, 0, 255).astype(np.uint8)

# --- 3. Build Multi-Panel Annotated Diagnostic Figure ---
fig = plt.figure(figsize=(22, 13.8), dpi=150, facecolor="#F8FAFC")
gs = GridSpec(3, 2, width_ratios=[1.82, 1.0], height_ratios=[1, 1, 1], wspace=0.08, hspace=0.18,
              left=0.025, right=0.985, top=0.875, bottom=0.035)

ax_main = fig.add_subplot(gs[:, 0])
ax_z1 = fig.add_subplot(gs[0, 1])
ax_z2 = fig.add_subplot(gs[1, 1])
ax_z3 = fig.add_subplot(gs[2, 1])

# Note on extent: in base_pil, top row (y_img=0) is wy=+HALF, bottom row is wy=-HALF
# With origin='upper' and extent=[-HALF, HALF, -HALF, HALF], world (x, y) maps directly!
EXTENT = [-HALF, HALF, -HALF, HALF]

ids_A = {x["id"]: x for x in cat_A}
ids_Bt = {x["id"]: x for x in cat_B_turn}
ids_Bc = {x["id"]: x for x in cat_B_cv[:6]}  # Top 6 spacing irregular
ids_C_top = {x["id"]: x for x in cat_C if x["mean_err"] >= 33.0}  # Most severe tensor mismatch (top ~12)

def draw_scene(ax, xlim, ylim, show_tensor=True, tensor_stride=3, is_zoom=False):
    ax.imshow(base_soft, extent=EXTENT, origin="upper", zorder=0)

    # Subtle mountain/lake boundary contour from usable_hi (for visual clarity)
    xs_hi = np.linspace(-HALF, HALF, HI_N)
    ys_hi = np.linspace(-HALF, HALF, HI_N)
    ax.contour(xs_hi, ys_hi, usable_hi.astype(float), levels=[0.5], colors=["#64748B"], linewidths=0.8 if is_zoom else 0.45, alpha=0.55, zorder=1)
    if is_zoom:
        # Show 55m ideal offset band dashed line!
        ax.contour(xs_hi, ys_hi, edt_m, levels=[55.0], colors=["#10B981"], linewidths=1.1, linestyles="--", alpha=0.75, zorder=2)

    # Subtle tensor field ticks (cross-field major axis)
    if show_tensor:
        tick_len = 52.0 if is_zoom else 95.0
        for iy in range(0, TN, tensor_stride):
            wy = -HALF + (iy / (TN - 1)) * WORLD
            if wy < ylim[0] - 100 or wy > ylim[1] + 100:
                continue
            for ix in range(0, TN, tensor_stride):
                if USABLE[iy, ix] == 0:
                    continue
                wx = -HALF + (ix / (TN - 1)) * WORLD
                if wx < xlim[0] - 100 or wx > xlim[1] + 100:
                    continue
                th = (float(THETA[iy, ix]) / 255.0) * math.pi
                dx, dy = math.cos(th) * tick_len * 0.5, math.sin(th) * tick_len * 0.5
                ax.plot([wx - dx, wx + dx], [wy - dy, wy + dy], color="#0F766E", lw=0.85 if is_zoom else 0.55, alpha=0.38 if is_zoom else 0.25, zorder=2)
                if is_zoom:
                    # Also draw perpendicular minor axis faintly
                    dx2, dy2 = -dy * 0.65, dx * 0.65
                    ax.plot([wx - dx2, wx + dx2], [wy - dy2, wy + dy2], color="#0F766E", lw=0.6, alpha=0.22, zorder=2)

    # Faint old town z0Ring
    if md.get("z0Ring"):
        z0 = np.array(md["z0Ring"] + [md["z0Ring"][0]])
        ax.fill(z0[:, 0], z0[:, 1], color="#FAF5F0", alpha=0.82, zorder=2)
        ax.plot(z0[:, 0], z0[:, 1], color="#991B1B", lw=1.0, ls="--", alpha=0.5, zorder=3)

    # Faint background roads (art, secR, normal majR)
    for pts in art_paths:
        arr = np.array(pts)
        ax.plot(arr[:, 0], arr[:, 1], color="#94A3B8", lw=0.4 if not is_zoom else 0.65, alpha=0.32, zorder=3)
    for r in sec_roads:
        arr = np.array(r["ctrl"])
        ax.plot(arr[:, 0], arr[:, 1], color="#60A5FA", lw=0.65 if not is_zoom else 1.0, alpha=0.38, zorder=4)
    for r in maj_roads:
        rid = r["id"]
        if rid in ids_A or rid in ids_Bt or rid in ids_Bc or rid in ids_C_top:
            continue
        arr = np.array(r["ctrl"])
        ax.plot(arr[:, 0], arr[:, 1], color="#FDBA74", lw=1.15 if not is_zoom else 1.8, alpha=0.62, zorder=5)

    # Highlighted Problem Roads:
    # Cat C (Purple - Severe Tensor Mismatch >33°)
    for rid, info in ids_C_top.items():
        if rid in ids_A or rid in ids_Bt:
            continue
        arr = np.array(road_by_id[rid]["ctrl"])
        ax.plot(arr[:, 0], arr[:, 1], color="#FFFFFF", lw=4.2 if is_zoom else 3.2, alpha=0.9, zorder=6)
        ax.plot(arr[:, 0], arr[:, 1], color="#7C3AED", lw=2.6 if is_zoom else 2.0, alpha=0.95, zorder=7)
        if is_zoom:
            ax.scatter(arr[:, 0], arr[:, 1], s=18, color="#7C3AED", edgecolor="white", lw=0.7, zorder=8)

    # Cat B-CV (Amber dashed - Extreme uneven step length)
    for rid, info in ids_Bc.items():
        if rid in ids_A or rid in ids_Bt:
            continue
        arr = np.array(road_by_id[rid]["ctrl"])
        ax.plot(arr[:, 0], arr[:, 1], color="#FFFFFF", lw=4.2 if is_zoom else 3.2, alpha=0.9, zorder=7)
        ax.plot(arr[:, 0], arr[:, 1], color="#D97706", lw=2.4 if is_zoom else 1.9, ls="-", alpha=0.95, zorder=8)
        if is_zoom:
            ax.scatter(arr[:, 0], arr[:, 1], s=22, color="#F59E0B", edgecolor="#1E293B", lw=0.7, zorder=9)

    # Cat B-Turn (Bright Gold/Orange with dark outline - Sharp bends / Wiggles)
    for rid, info in ids_Bt.items():
        if rid in ids_A:
            continue
        arr = np.array(road_by_id[rid]["ctrl"])
        ax.plot(arr[:, 0], arr[:, 1], color="#1E293B", lw=4.8 if is_zoom else 3.8, alpha=0.85, zorder=8)
        ax.plot(arr[:, 0], arr[:, 1], color="#FACC15", lw=2.8 if is_zoom else 2.2, alpha=1.0, zorder=9)
        if is_zoom:
            ax.scatter(arr[:, 0], arr[:, 1], s=26, color="#FACC15", edgecolor="#1E293B", lw=0.9, zorder=10)

    # Cat A (Crimson Red - Mountain/Lake clearance oscillation — Highest Priority!)
    for rid, info in ids_A.items():
        arr = np.array(road_by_id[rid]["ctrl"])
        ax.plot(arr[:, 0], arr[:, 1], color="#FFFFFF", lw=5.5 if is_zoom else 4.2, alpha=0.95, zorder=10)
        ax.plot(arr[:, 0], arr[:, 1], color="#E11D48", lw=3.2 if is_zoom else 2.5, alpha=1.0, zorder=11)
        if is_zoom:
            ax.scatter(arr[:, 0], arr[:, 1], s=28, color="#E11D48", edgecolor="white", lw=0.9, zorder=12)

    ax.set_xlim(xlim)
    ax.set_ylim(ylim)
    ax.set_aspect("equal")
    ax.tick_params(labelsize=7.5, colors="#475569")

def road_mid(rid):
    pts = road_by_id[rid]["ctrl"]
    return pts[len(pts)//2]

def add_tag(ax, rid, text, color, offset_xy, fontsize=8.0):
    mx, my = road_mid(rid)
    ax.annotate(
        text,
        xy=(mx, my),
        xytext=(mx + offset_xy[0], my + offset_xy[1]),
        fontsize=fontsize,
        fontweight="bold",
        color="#FFFFFF",
        bbox=dict(boxstyle="round,pad=0.25", facecolor=color, edgecolor="#FFFFFF", linewidth=0.9, alpha=0.94),
        arrowprops=dict(arrowstyle="-|>", color=color, lw=1.2, shrinkA=2, shrinkB=3,
                        path_effects=[pe.Stroke(linewidth=2.4, foreground="white"), pe.Normal()]),
        zorder=20
    )

# Draw Full Map
draw_scene(ax_main, (-HALF, HALF), (-HALF, HALF), show_tensor=True, tensor_stride=3, is_zoom=False)
ax_main.set_title("V2.24 全图二级主干道 (majR, 291条) 问题探测总览  |  底图叠加张量场方向短线 (青绿)", fontsize=12.5, fontweight="bold", color="#0F172A", pad=8)

# Place clean, spaced callouts on Main Map for key offenders
main_labels = [
    # Cat A (Crimson)
    ("M299", "M299 山缘 0~192m (4折)", "#E11D48", (340, 480)),
    ("M238", "M238 湖山摆幅 71~213m", "#E11D48", (-450, 520)),
    ("M179", "M179 山缘 30~158m", "#E11D48", (420, -480)),
    ("M96",  "M96 山缘 21~128m", "#E11D48", (550, 120)),
    ("M224", "M224 摆幅 66~150m", "#E11D48", (320, 420)),
    ("M176", "M176 62~142m+46°折", "#E11D48", (350, -820)),
    ("M193", "M193 129~240m", "#E11D48", (400, -320)),
    ("M210", "M210 129~241m", "#E11D48", (-850, 380)),
    # Cat B (Gold/Dark)
    ("M49",  "M49 急折 53.3°", "#B45309", (-780, -380)),
    ("M174", "M174 急折 44.5°", "#B45309", (-680, -650)),
    ("M295", "M295 折角 32.2°", "#B45309", (-920, -180)),
    ("M168", "M168 步长不均 CV=0.99", "#D97706", (-1050, 200)),
    # Cat C (Purple - Top Tensor Mismatch)
    ("M219", "M219 逆张量 40.0°", "#7C3AED", (380, 360)),
    ("M261", "M261 逆张量 40.0°", "#7C3AED", (-480, 620)),
    ("M251", "M251 逆张量 39.0°", "#7C3AED", (450, -280)),
    ("M93",  "M93 逆张量 39.0°", "#7C3AED", (-820, -450)),
]

for rid, txt, col, off in main_labels:
    if rid in road_by_id:
        # Clamp label position inside map bounds
        mx, my = road_mid(rid)
        ox, oy = off
        if mx + ox > HALF - 950: ox = -abs(ox) - 350
        if mx + ox < -HALF + 250: ox = abs(ox) + 150
        if my + oy > HALF - 260: oy = -abs(oy)
        if my + oy < -HALF + 260: oy = abs(oy)
        add_tag(ax_main, rid, txt, col, (ox, oy), fontsize=7.8)

# --- 4. Three Zoomed-in Detail Crops on the Right ---
# Crop 1: M299 + M96 (East mountain edge)
p299 = np.array(road_by_id["M299"]["ctrl"])
cx1, cy1 = float(np.mean(p299[:, 0])) + 120, float(np.mean(p299[:, 1])) - 40
R1 = 680
draw_scene(ax_z1, (cx1 - R1, cx1 + R1), (cy1 - R1*0.62, cy1 + R1*0.62), show_tensor=True, tensor_stride=1, is_zoom=True)
ax_z1.set_title("特写1: 东侧山缘 M299 (0~192m, 4折) vs 55m理想等距线", fontsize=10, fontweight="bold", color="#9F1239", pad=5)
add_tag(ax_z1, "M299", "M299\n0~192m (4折)", "#E11D48", (-260, 140), fontsize=7.8)

# Draw zoom box 1 on main map
ax_main.add_patch(mpatches.Rectangle((cx1-R1, cy1-R1*0.62), 2*R1, 2*R1*0.62, fill=False, edgecolor="#E11D48", lw=1.6, ls="--", zorder=18))
ax_main.text(cx1-R1+30, cy1+R1*0.62-110, "特写1", fontsize=8, fontweight="bold", color="#E11D48", bbox=dict(facecolor="white", alpha=0.85, pad=1.5, edgecolor="#E11D48"), zorder=19)

# Crop 2: M179 + M176 (SE mountain edge + sharp turn 46.4°)
p179 = np.array(road_by_id["M179"]["ctrl"])
p176 = np.array(road_by_id["M176"]["ctrl"])
cx2 = float(0.5 * (np.mean(p179[:, 0]) + np.mean(p176[:, 0])))
cy2 = float(0.5 * (np.mean(p179[:, 1]) + np.mean(p176[:, 1])))
R2 = 620
draw_scene(ax_z2, (cx2 - R2, cx2 + R2), (cy2 - R2*0.62, cy2 + R2*0.62), show_tensor=True, tensor_stride=1, is_zoom=True)
ax_z2.set_title("特写2: 东南山缘 M179 (30~158m) & M176 (62~142m + 46.4°折)", fontsize=10, fontweight="bold", color="#9F1239", pad=5)
add_tag(ax_z2, "M179", "M179\n30~158m", "#E11D48", (160, 130), fontsize=7.8)
add_tag(ax_z2, "M176", "M176\n62~142m / 46.4°", "#E11D48", (-340, -130), fontsize=7.8)
ax_main.add_patch(mpatches.Rectangle((cx2-R2, cy2-R2*0.62), 2*R2, 2*R2*0.62, fill=False, edgecolor="#B45309", lw=1.6, ls="--", zorder=18))
ax_main.text(cx2-R2+30, cy2+R2*0.62-110, "特写2", fontsize=8, fontweight="bold", color="#B45309", bbox=dict(facecolor="white", alpha=0.85, pad=1.5, edgecolor="#B45309"), zorder=19)

# Crop 3: M219 (Worst tensor mismatch 40.0° — let's show road vs green tensor cross-field!)
p219 = np.array(road_by_id["M219"]["ctrl"])
cx3, cy3 = float(np.mean(p219[:, 0])), float(np.mean(p219[:, 1]))
R3 = 680
draw_scene(ax_z3, (cx3 - R3, cx3 + R3), (cy3 - R3*0.62, cy3 + R3*0.62), show_tensor=True, tensor_stride=1, is_zoom=True)
ax_z3.set_title("特写3: 张量场严重脱节示例 M219 (平均偏角 40.0°, 几乎45°斜切张量网格)", fontsize=10, fontweight="bold", color="#5B21B6", pad=5)
add_tag(ax_z3, "M219", "M219\n偏角 40.0°", "#7C3AED", (180, 120), fontsize=7.8)
ax_main.add_patch(mpatches.Rectangle((cx3-R3, cy3-R3*0.62), 2*R3, 2*R3*0.62, fill=False, edgecolor="#7C3AED", lw=1.6, ls="--", zorder=18))
ax_main.text(cx3-R3+30, cy3+R3*0.62-110, "特写3", fontsize=8, fontweight="bold", color="#7C3AED", bbox=dict(facecolor="white", alpha=0.85, pad=1.5, edgecolor="#7C3AED"), zorder=19)

# --- 5. Global Title & Legend ---
fig.suptitle("星纪工厂 V2.24 二级主干道 (majR) 三类问题自动探测标注图", fontsize=16, fontweight="bold", color="#0F172A", y=0.972)

legend_handles = [
    mpatches.Patch(color="#E11D48", label=f"A类 沿山/沿湖忽远忽近 ({len(cat_A)}条, 摆幅55~215m)"),
    mpatches.Patch(color="#FACC15", label=f"B类 手绘急折/蛇形反弯 ({len(cat_B_turn)}条, 最大53.3°)"),
    mpatches.Patch(color="#D97706", label=f"B类 控制点步长极不均 (共{len(cat_B_cv)}条 CV>0.35, 标注Top6)"),
    mpatches.Patch(color="#7C3AED", label=f"C类 张量场严重脱节 (共{len(cat_C)}条>20°, 紫色标注≥33°重灾区)"),
    mpatches.Patch(color="#10B981", label="特写绿虚线: 理想 55m 山湖等距参考线 (SDF)"),
]
fig.legend(handles=legend_handles, loc="upper center", bbox_to_anchor=(0.5, 0.938), ncol=5, frameon=True,
           facecolor="white", edgecolor="#CBD5E1", fontsize=8.8)

plt.savefig(OUT_PNG, dpi=150)
plt.close(fig)
print(f"\nSaved annotated diagnostic map: {OUT_PNG} ({os.path.getsize(OUT_PNG)/1024:.1f} KB)")
