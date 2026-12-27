"""
High-Res Visual Audit Renderer for V2.22 Secondary-Arterial (二级主干道 majR ONLY) P1–P9 Inspection.
Generates:
  1. images/V222_MajR_P1_P9_FullAudit.png  — Full-map R=120m radiation + P1–P9 overview + 4 breakdown panels
  2. images/V222_MajR_P1_P9_ZoomCards.png  — 12 high-zoom 4x3 close-up cards of key user samples + top newly found issues
"""
import json, math, os, re
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = r'D:\gitcode\stellar-era-works_demo\code\js_demo\城市生成\反重力02'
FONT_BOLD = r'C:\Windows\Fonts\msyhbd.ttc'
FONT_REG  = r'C:\Windows\Fonts\msyh.ttc'

def font(sz, bold=False):
    try:
        return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, max(9, int(round(sz))))
    except Exception:
        return ImageFont.load_default()

html = open(os.path.join(ROOT, r'editor\road_vector_editor_v222.html'), 'r', encoding='utf-8').read()
m = re.search(r'const MAP_DATA = (\{[\s\S]*?\});\n', html)
md = json.loads(m.group(1))
base = json.load(open(os.path.join(ROOT, r'data\era1_medieval_stations_base.json'), 'r', encoding='utf-8'))
audit = json.load(open(os.path.join(ROOT, r'data\audit_majr_p1_p9_v222.json'), 'r', encoding='utf-8'))

HALF = float(md['half'])
TERR = np.array(base['terr'], dtype=np.float32)
TN = TERR.shape[0]
MAJ = [r for r in md['roads'] if r['tier'] == 'majR']
MAJ_BY_ID = {r['id']: r for r in MAJ}
MED_TYPED = md.get('medRoadsTyped', [])
Z0_RING = md.get('z0Ring', [])
RAILS_RAW = base['railways'] if isinstance(base['railways'], list) else list(base['railways'].values())
RAILS = [rl['pts'] if isinstance(rl, dict) else rl for rl in RAILS_RAW]
STATIONS = list(base['stations'].values())

ISS = audit['issues']
CNT = audit['counts']

# Precompute 256-entry Skylines-style overlap-darkening LUT
LUT = np.zeros((256, 4), dtype=np.uint8)
_stops = [
    (0,   0,   0,   0,   0),
    (1,  56, 189, 248,  68),  # 1x: sky blue
    (2,  29,  78, 216, 118),  # 2x: deep cobalt
    (3, 109,  40, 217, 152),  # 3x: violet
    (4, 190,  18,  60, 178),  # 4x+: crimson
    (8, 136,  19,  55, 200),
]
for v in range(256):
    s0, s1 = _stops[0], _stops[-1]
    for k in range(len(_stops) - 1):
        if _stops[k][0] <= v <= _stops[k + 1][0]:
            s0, s1 = _stops[k], _stops[k + 1]
            break
    span = max(1, s1[0] - s0[0])
    t = min(1.0, max(0.0, (v - s0[0]) / span))
    for c in range(4):
        LUT[v, c] = int(round(s0[c + 1] + (s1[c + 1] - s0[c + 1]) * t))


def build_terrain_img(bw, bh, x0, x1, y0, y1):
    gx0 = max(0, int(((x0 + HALF) / (2 * HALF)) * (TN - 1)))
    gx1 = min(TN - 1, int(math.ceil(((x1 + HALF) / (2 * HALF)) * (TN - 1))))
    gy0 = max(0, int(((y0 + HALF) / (2 * HALF)) * (TN - 1)))
    gy1 = min(TN - 1, int(math.ceil(((y1 + HALF) / (2 * HALF)) * (TN - 1))))
    sub_t = TERR[gy0:gy1 + 1, gx0:gx1 + 1][::-1, :]  # flip Y so north is up
    rgb = np.empty((sub_t.shape[0], sub_t.shape[1], 3), dtype=np.uint8)
    rgb[:, :] = (247, 246, 241)
    rgb[sub_t < 0.0] = (182, 213, 232)
    rgb[sub_t > 0.29] = (209, 210, 196)
    return Image.fromarray(rgb, 'RGB').resize((bw, bh), Image.BILINEAR)


def composite_maj_radiation(img_rgb, x0, x1, y0, y1, rad_m=120.0, opacity=0.72):
    bw, bh = img_rgb.size
    ds = 0.5
    ow, oh = max(4, int(bw * ds)), max(4, int(bh * ds))
    sc = ow / (x1 - x0)
    lw = max(2, int(round(rad_m * 2.0 * sc)))
    acc = np.zeros((oh, ow), dtype=np.uint16)
    pad = rad_m + 30
    for r in MAJ:
        pts = r['ctrl']
        if len(pts) < 2:
            continue
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        if max(xs) < x0 - pad or min(xs) > x1 + pad or max(ys) < y0 - pad or min(ys) > y1 + pad:
            continue
        layer = Image.new('L', (ow, oh), 0)
        ld = ImageDraw.Draw(layer)
        ppx = [((p[0] - x0) * sc, (y1 - p[1]) * sc) for p in pts]
        ld.line(ppx, fill=1, width=lw, joint='curve')
        # Round endcaps + joints cleanly
        rr = lw * 0.5
        for px, py in ppx:
            ld.ellipse([px - rr, py - rr, px + rr, py + rr], fill=1)
        acc += np.array(layer, dtype=np.uint16)

    clipped = np.minimum(acc, 8).astype(np.uint8)
    rgba = LUT[clipped]
    rgba[:, :, 3] = (rgba[:, :, 3].astype(np.float32) * opacity).astype(np.uint8)
    ov = Image.fromarray(rgba, 'RGBA').resize((bw, bh), Image.BILINEAR)
    out = img_rgb.convert('RGBA')
    out.alpha_composite(ov)
    return out.convert('RGB')


def draw_rail(draw, pts_px, w):
    if len(pts_px) < 2:
        return
    draw.line(pts_px, fill='#334155', width=max(3, int(w * 1.45)), joint='curve')
    draw.line(pts_px, fill='#f8fafc', width=max(1, int(w * 0.65)), joint='curve')


def draw_tag(draw, x, y, text, bg='#0f172a', fg='#ffffff', border=None, fnt=None, anchor='lb'):
    if fnt is None:
        fnt = font(12, bold=True)
    bb = draw.textbbox((0, 0), text, font=fnt)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    px, py = 4, 2
    if anchor == 'c':
        rx0, ry0 = x - tw / 2 - px, y - th / 2 - py
    elif anchor == 'lt':
        rx0, ry0 = x + 4, y + 4
    else:
        rx0, ry0 = x + 5, y - th - py * 2 - 3
    rx1, ry1 = rx0 + tw + px * 2, ry0 + th + py * 2
    draw.rounded_rectangle([rx0, ry0, rx1, ry1], radius=4, fill=bg, outline=border, width=1 if border else 0)
    draw.text((rx0 + px, ry0 + py - bb[1]), text, fill=fg, font=fnt)


def draw_dashed_line(draw, p1, p2, fill, width=3, dash=8, gap=5):
    dx, dy = p2[0] - p1[0], p2[1] - p1[1]
    dist = math.hypot(dx, dy)
    if dist < 1:
        return
    ux, uy = dx / dist, dy / dist
    d = 0.0
    while d < dist:
        d2 = min(dist, d + dash)
        draw.line([(p1[0] + ux * d, p1[1] + uy * d), (p1[0] + ux * d2, p1[1] + uy * d2)], fill=fill, width=width)
        d += dash + gap


def render_map_box(bw, bh, x0, x1, y0, y1, *,
                   show_rad=True, rad_opacity=0.62,
                   layers=('P1', 'P9', 'P2', 'P3', 'P6A', 'P6B', 'P6C70', 'P6C50', 'P7'),
                   show_road_ids=False, label_issues=True, zoom_mode=False):
    sub = build_terrain_img(bw, bh, x0, x1, y0, y1)
    if show_rad:
        sub = composite_maj_radiation(sub, x0, x1, y0, y1, rad_m=120.0, opacity=rad_opacity)
    sd = ImageDraw.Draw(sub)
    sc = bw / (x1 - x0)
    to_px = lambda x, y: ((x - x0) * sc, (y1 - y) * sc)

    # Medieval z0Ring boundary
    if len(Z0_RING) >= 3:
        zpts = [to_px(p[0], p[1]) for p in Z0_RING] + [to_px(Z0_RING[0][0], Z0_RING[0][1])]
        sd.line(zpts, fill='#991b1b', width=max(2, int(round(3.5 * sc if zoom_mode else 2))))

    # Medieval typed roads
    for tier, pts in MED_TYPED:
        if len(pts) < 2:
            continue
        ppx = [to_px(p[0], p[1]) for p in pts]
        if tier == 0:
            sd.line(ppx, fill='#b83d00', width=max(2, int(round(4.0 * sc))))
        elif tier == 1:
            sd.line(ppx, fill='#1d4ed8', width=max(1, int(round(2.4 * sc))))
        else:
            sd.line(ppx, fill='#94a3b8', width=max(1, int(round(1.2 * sc))))

    # Railways & Stations
    for rl in RAILS:
        draw_rail(sd, [to_px(p[0], p[1]) for p in rl], max(2, int(round(4.0 * sc))))
    for st in STATIONS:
        sd.polygon([to_px(p[0], p[1]) for p in st['rect']], fill='#166534', outline='#052e16')

    # Modern majR base roads (crisp warm orange-brown so highlights pop!)
    maj_w = max(2, int(round(4.2 * sc if zoom_mode else 2.2)))
    for r in MAJ:
        pts = r['ctrl']
        if len(pts) < 2:
            continue
        ppx = [to_px(p[0], p[1]) for p in pts]
        sd.line(ppx, fill='#c2410c', width=maj_w, joint='curve')
        if zoom_mode:
            # Draw control nodes subtly in zoom cards
            nr = max(2.5, 3.0)
            for px, py in ppx:
                if -20 <= px <= bw + 20 and -20 <= py <= bh + 20:
                    sd.ellipse([px - nr, py - nr, px + nr, py + nr], fill='#fff7ed', outline='#9a3412', width=1)
        if show_road_ids:
            mid = pts[len(pts) // 2]
            mx, my = to_px(mid[0], mid[1])
            if 18 <= mx <= bw - 18 and 18 <= my <= bh - 18:
                draw_tag(sd, mx, my, r['id'], bg='#fff7ed', fg='#9a3412', border='#ea580c', fnt=font(11, True), anchor='c')

    # === OVERLAY ISSUES ===
    # P6C 50-70% (Golden Yellow)
    if 'P6C50' in layers:
        w50 = max(4, int(round(6.5 * sc if zoom_mode else 4)))
        for it in ISS['P6C_50_70']:
            pts = [to_px(p[0], p[1]) for p in it['pts']]
            if len(pts) >= 2:
                sd.line(pts, fill='#eab308', width=w50, joint='curve')

    # P6C 70-90% (Bright Orange)
    if 'P6C70' in layers:
        w70 = max(5, int(round(8.0 * sc if zoom_mode else 5)))
        for it in ISS['P6C_70_90']:
            pts = [to_px(p[0], p[1]) for p in it['pts']]
            if len(pts) >= 2:
                sd.line(pts, fill='#f97316', width=w70, joint='curve')
                if label_issues and (zoom_mode or it['runLenM'] >= 80):
                    cx, cy = to_px(it['center'][0], it['center'][1])
                    if 20 <= cx <= bw - 20 and 20 <= cy <= bh - 20:
                        draw_tag(sd, cx, cy, f"{it['roadId']}/{it['vsId']} {it['maxOvPct']}%", bg='#ea580c', fg='#fff', fnt=font(11 if zoom_mode else 10, True))

    # P6B >=90% (Hot Crimson Red)
    if 'P6B' in layers:
        w90 = max(6, int(round(10.0 * sc if zoom_mode else 7)))
        for it in ISS['P6B_ge90']:
            pts = [to_px(p[0], p[1]) for p in it['pts']]
            if len(pts) >= 2:
                sd.line(pts, fill='#e11d48', width=w90, joint='curve')
            if label_issues:
                cx, cy = to_px(it['center'][0], it['center'][1])
                if 15 <= cx <= bw - 15 and 15 <= cy <= bh - 15:
                    draw_tag(sd, cx, cy, f"P6B:{it['roadId']}/{it['vsId']} {it['maxOvPct']}%({it['minDistM']}m)", bg='#be123c', fg='#fff', border='#fecdd3', fnt=font(12 if zoom_mode else 11, True))

    # P6A z0Ring Intrusion (Neon Magenta/Fuchsia)
    if 'P6A' in layers:
        wa = max(6, int(round(9.5 * sc if zoom_mode else 6)))
        for it in ISS['P6A_z0Overlap']:
            pts = [to_px(p[0], p[1]) for p in it['pts']]
            if len(pts) >= 2:
                sd.line(pts, fill='#d946ef', width=wa, joint='curve')
            if label_issues and (zoom_mode or it['maxDepthM'] >= 30):
                cx, cy = to_px(it['center'][0], it['center'][1])
                if 15 <= cx <= bw - 15 and 15 <= cy <= bh - 15:
                    draw_tag(sd, cx, cy, f"P6A:{it['roadId']} 入城{it['maxDepthM']}m", bg='#a21caf', fg='#fff', border='#f5d0fe', fnt=font(11 if zoom_mode else 10, True))

    # P2 Dangling (other / blocked) — soft slate-red hollow circles
    if 'P2' in layers:
        r2 = 6 if zoom_mode else 5
        for it in ISS['P2_dangling']:
            px, py = to_px(it['pt'][0], it['pt'][1])
            if 5 <= px <= bw - 5 and 5 <= py <= bh - 5:
                sd.ellipse([px - r2, py - r2, px + r2, py + r2], fill='#fecaca', outline='#b91c1c', width=2)

    # P9 Near Unobstructed Disconnects — Bright Cyan-Teal dashed connector + ring
    if 'P9' in layers:
        r9 = 8 if zoom_mode else 7
        for it in ISS['P9_nearDisconnect']:
            p1 = to_px(it['pt'][0], it['pt'][1])
            p2 = to_px(it['targetPt'][0], it['targetPt'][1])
            draw_dashed_line(sd, p1, p2, fill='#06b6d4', width=4 if zoom_mode else 3)
            if 5 <= p1[0] <= bw - 5 and 5 <= p1[1] <= bh - 5:
                sd.ellipse([p1[0] - r9, p1[1] - r9, p1[0] + r9, p1[1] + r9], fill='#0891b2', outline='#ffffff', width=2)
                if label_issues:
                    draw_tag(sd, p1[0], p1[1], f"P9:{it['roadId']} 断{it['gapM']}m", bg='#0e7490', fg='#fff', border='#cffafe', fnt=font(11 if zoom_mode else 10, True))

    # P1 Medieval Exit Unlinked — Large Purple Diamond + dashed link
    if 'P1' in layers:
        r1 = 10 if zoom_mode else 9
        for it in ISS['P1']:
            p1 = to_px(it['pt'][0], it['pt'][1])
            p2 = to_px(it['nearPt'][0], it['nearPt'][1])
            draw_dashed_line(sd, p1, p2, fill='#7c3aed', width=4)
            if 5 <= p1[0] <= bw - 5 and 5 <= p1[1] <= bh - 5:
                sd.polygon([(p1[0], p1[1] - r1), (p1[0] + r1, p1[1]), (p1[0], p1[1] + r1), (p1[0] - r1, p1[1])], fill='#7c3aed', outline='#ffffff')
                if label_issues:
                    draw_tag(sd, p1[0], p1[1], f"P1:老城口断{it['gapM']}m({it['nearMaj']})", bg='#6d28d9', fg='#fff', border='#ede9fe', fnt=font(12 if zoom_mode else 11, True))

    # P3 Acute Junction (<48 deg) — Amber Triangle
    if 'P3' in layers:
        r3 = 9 if zoom_mode else 8
        for it in ISS['P3_acute']:
            px, py = to_px(it['pt'][0], it['pt'][1])
            if 5 <= px <= bw - 5 and 5 <= py <= bh - 5:
                sd.polygon([(px, py - r3), (px + r3, py + r3 * 0.85), (px - r3, py + r3 * 0.85)], fill='#f59e0b', outline='#0f172a')
                if label_issues:
                    draw_tag(sd, px, py, f"P3:{it['roadA']}/{it['roadB']} {it['angleDeg']}°", bg='#b45309', fg='#fff', fnt=font(11 if zoom_mode else 10, True), anchor='lt')

    # P7 Missing Outer Medieval Snap Points — Bright Lime-Green Crosshair Square (tier 0 big, tier 1/2 smaller)
    if 'P7' in layers:
        for it in ISS['P7_outerMissing']:
            px, py = to_px(it['pt'][0], it['pt'][1])
            if not (5 <= px <= bw - 5 and 5 <= py <= bh - 5):
                continue
            if it['tier'] == 0:
                r7 = 10 if zoom_mode else 9
                sd.rectangle([px - r7, py - r7, px + r7, py + r7], fill='#10b981', outline='#022c22', width=2)
                if label_issues:
                    draw_tag(sd, px, py, f"P7:老城主干尾缺吸附({it['nearestMedNodeDistM']}m)", bg='#047857', fg='#fff', border='#d1fae5', fnt=font(12 if zoom_mode else 10, True), anchor='lt')
            elif zoom_mode or it['tier'] == 1:
                r7 = 5 if it['tier'] == 1 else 3.5
                sd.rectangle([px - r7, py - r7, px + r7, py + r7], fill='#34d399', outline='#065f46', width=1)

    return sub


# ==============================================================================
# IMAGE 1: FULL AUDIT DASHBOARD (2800 x 1620)
# ==============================================================================
W, H = 2800, 1620
canvas = Image.new('RGB', (W, H), '#f1f5f9')
dr = ImageDraw.Draw(canvas)

# Header bar
dr.rectangle([0, 0, W, 86], fill='#0f172a')
dr.text((28, 14), '星纪工厂 V2.22「仅二级主干道 majR (296条)」P1–P9 全景可视化体检图（修改前基线 · R=120m）', fill='#ffffff', font=font(28, True))
dr.text((28, 54), f"老城口未接 P1={CNT['P1_med_exit_unlinked']}  |  无障碍误断 P9={CNT['P9_near_unobstructed_disconnect']}  |  越界扎入老城 P6A={CNT['P6A_z0_intrusion']}  |  城外>=90%叠压 P6B={CNT['P6B_ge90_overlap']}  |  70-90%重度伴行={CNT['P6C_70_90_overlap']}  |  50-70%中度伴行={CNT['P6C_50_70_overlap']}  |  锐角 P3={CNT['P3_acute_junction']}  |  老城外尾缺吸附 P7={CNT['P7_outer_med_snap_missing']}  |  游离 P5={CNT['P5_orphan_islands']}", fill='#cbd5e1', font=font(16, False))

# Left Main Panel: Full City Map with R=120m Radiation + Severe Issues
L_BOX = (24, 106, 1490, 1572)
lbw, lbh = L_BOX[2] - L_BOX[0], L_BOX[3] - L_BOX[1]
left_map = render_map_box(
    lbw, lbh, -HALF * 0.92, HALF * 0.92, -HALF * 0.92, HALF * 0.92,
    show_rad=True, rad_opacity=0.64,
    layers=('P1', 'P9', 'P3', 'P6A', 'P6B', 'P6C70', 'P7'),
    show_road_ids=False, label_issues=True, zoom_mode=False
)
canvas.paste(left_map, (L_BOX[0], L_BOX[1]))
dr.rectangle(L_BOX, outline='#334155', width=3)
draw_tag(dr, L_BOX[0] + 10, L_BOX[1] + 10, '① 全景图：二级主干 R=120m 辐射叠深 + 高优问题总览 (P1/P3/P6A/P6B/P6C70%/P7/P9)', bg='#0f172a', fg='#fff', fnt=font(15, True), anchor='lt')

# Right Top-Left Panel: Old Town Ring Zoom (ALL 20 P6A + P1 + P7)
R1_BOX = (1512, 106, 2138, 795)
r1_img = render_map_box(
    R1_BOX[2] - R1_BOX[0], R1_BOX[3] - R1_BOX[1], -760, 760, -760, 760,
    show_rad=False,
    layers=('P1', 'P6A', 'P6B', 'P7', 'P9'),
    show_road_ids=False, label_issues=True, zoom_mode=True
)
canvas.paste(r1_img, (R1_BOX[0], R1_BOX[1]))
dr.rectangle(R1_BOX, outline='#991b1b', width=3)
draw_tag(dr, R1_BOX[0] + 8, R1_BOX[1] + 8, f"② 老城环带放大：20条越界扎入老城(品红P6A) + 2处P1断口(紫菱) + P7缺吸附(绿框)", bg='#881337', fg='#fff', fnt=font(13, True), anchor='lt')

# Right Top-Right Panel: Pure Outside-z0 P6B + P6C(70-90%) + P6C(50-70%) Overlap Breakdown
R2_BOX = (2156, 106, 2776, 795)
r2_img = render_map_box(
    R2_BOX[2] - R2_BOX[0], R2_BOX[3] - R2_BOX[1], -HALF * 0.90, HALF * 0.90, -HALF * 0.90, HALF * 0.90,
    show_rad=False,
    layers=('P6B', 'P6C70', 'P6C50'),
    show_road_ids=False, label_issues=False, zoom_mode=False
)
# Add clean labels for P6B only on R2
r2_dr = ImageDraw.Draw(r2_img)
r2_sc = (R2_BOX[2] - R2_BOX[0]) / (HALF * 1.80)
for it in ISS['P6B_ge90']:
    cx = (it['center'][0] + HALF * 0.90) * r2_sc
    cy = (HALF * 0.90 - it['center'][1]) * r2_sc
    draw_tag(r2_dr, cx, cy, f"{it['roadId']}/{it['vsId']} {it['maxOvPct']}%", bg='#be123c', fg='#fff', fnt=font(11, True))
canvas.paste(r2_img, (R2_BOX[0], R2_BOX[1]))
dr.rectangle(R2_BOX, outline='#c2410c', width=3)
draw_tag(dr, R2_BOX[0] + 8, R2_BOX[1] + 8, f"③ 城外平行重叠分级：红>=90%({CNT['P6B_ge90_overlap']}) / 橙70-90%({CNT['P6C_70_90_overlap']}) / 黄50-70%({CNT['P6C_50_70_overlap']})", bg='#9a3412', fg='#fff', fnt=font(13, True), anchor='lt')

# Right Bottom-Left Panel: Connectivity Map (P1 + P9 + P2 + P3)
R3_BOX = (1512, 815, 2138, 1572)
r3_img = render_map_box(
    R3_BOX[2] - R3_BOX[0], R3_BOX[3] - R3_BOX[1], -HALF * 0.90, HALF * 0.90, -HALF * 0.90, HALF * 0.90,
    show_rad=False,
    layers=('P1', 'P9', 'P2', 'P3'),
    show_road_ids=False, label_issues=True, zoom_mode=False
)
canvas.paste(r3_img, (R3_BOX[0], R3_BOX[1]))
dr.rectangle(R3_BOX, outline='#0e7490', width=3)
draw_tag(dr, R3_BOX[0] + 8, R3_BOX[1] + 8, f"④ 连通与路口体检：青P9无障碍断({CNT['P9_near_unobstructed_disconnect']}) / 粉P2其余断头({CNT['P2_dangling_other']}) / 黄三角P3锐角({CNT['P3_acute_junction']})", bg='#155e75', fg='#fff', fnt=font(13, True), anchor='lt')

# Right Bottom-Right Panel: Clean Legend + Top Actionable Issue Scorecard
R4_BOX = (2156, 815, 2776, 1572)
dr.rectangle(R4_BOX, fill='#ffffff', outline='#334155', width=3)
tx, ty = R4_BOX[0] + 18, R4_BOX[1] + 16
dr.text((tx, ty), '⑤ 图例与「待审核」问题分级清单 (majR)', fill='#0f172a', font=font(19, True))
ty += 34

legend_items = [
    ('#d946ef', f"P6A 越界扎入老城叠压 ({CNT['P6A_z0_intrusion']}条) — 建议全部精准截断在老城外口"),
    ('#e11d48', f"P6B 城外 >=90% 贴身重叠 ({CNT['P6B_ge90_overlap']}组) — 必改：删冗余或外移"),
    ('#f97316', f"P6C 城外 70%~90% 重度伴行 ({CNT['P6C_70_90_overlap']}组) — 高疑似冗余待确认"),
    ('#eab308', f"P6C 城外 50%~70% 中度伴行 ({CNT['P6C_50_70_overlap']}组) — 慎重审视(内密外疏)"),
    ('#7c3aed', f"P1 老城主干出口未联通 ({CNT['P1_med_exit_unlinked']}处) — 严格<=2m补接"),
    ('#0891b2', f"P9 近距无障碍误断 ({CNT['P9_near_unobstructed_disconnect']}处) — 补接成连续走廊"),
    ('#f59e0b', f"P3 锐角路口<48° ({CNT['P3_acute_junction']}处) / 急拐<125° ({CNT['P3_sharp_kink']}处)"),
    ('#10b981', f"P7 老城外缘缺失吸附点 ({CNT['P7_outer_med_snap_missing']}个，主干1/次干5/三级34)"),
    ('#fecaca', f"P2 其余城内断头 ({CNT['P2_dangling_other']}处，多为隔铁/隔山/外围尽端)"),
]
for col, txt in legend_items:
    dr.rounded_rectangle([tx, ty + 3, tx + 18, ty + 19], radius=3, fill=col, outline='#334155')
    dr.text((tx + 26, ty), txt, fill='#1e293b', font=font(13, True))
    ty += 26

ty += 8
dr.line([(tx, ty), (R4_BOX[2] - 18, ty)], fill='#cbd5e1', width=2)
ty += 10
dr.text((tx, ty), '重点排查明细（按严重度排序，详见交互网页可逐条定位）：', fill='#0f172a', font=font(14, True))
ty += 24

lines = [
    ('P1 未接老城口:', ', '.join([f"{x['nearMaj']}(差{x['gapM']}m)" for x in ISS['P1']])),
    ('P6A 入城最深Top8:', ', '.join([f"{x['roadId']}({x['maxDepthM']}m)" for x in ISS['P6A_z0Overlap'][:8]])),
    ('P6A 其余12条:', ', '.join([f"{x['roadId']}({x['maxDepthM']}m)" for x in ISS['P6A_z0Overlap'][8:]])),
    (f"P6B >=90% 全部{CNT['P6B_ge90_overlap']}组:", ' | '.join([f"{x['roadId']}/{x['vsId']}({x['minDistM']}m,{x['runLenM']}m)" for x in ISS['P6B_ge90']])),
    (f"P6C 70-90% 全部{CNT['P6C_70_90_overlap']}组:", ' | '.join([f"{x['roadId']}/{x['vsId']}({x['minDistM']}m,{x['runLenM']}m)" for x in ISS['P6C_70_90'][:8]])),
    ('P9 无障碍断口Top8:', ' | '.join([f"{x['roadId']}->{x['target']}({x['gapM']}m)" for x in ISS['P9_nearDisconnect'][:8]])),
    ('P3 锐角(<48°):', ' | '.join([f"{x['roadA']}/{x['roadB']}({x['angleDeg']}°)" for x in ISS['P3_acute']])),
]
for hdr, body in lines:
    dr.text((tx, ty), hdr, fill='#b91c1c' if hdr.startswith('P6') else '#1d4ed8', font=font(12, True))
    ty += 18
    # Wrap body into ~48 char lines
    cur = ''
    for ch in body:
        cur += ch
        if len(cur) >= 48 and ch in ', |)':
            dr.text((tx + 8, ty), cur.strip(), fill='#334155', font=font(11.5, False))
            ty += 17
            cur = ''
    if cur.strip():
        dr.text((tx + 8, ty), cur.strip(), fill='#334155', font=font(11.5, False))
        ty += 20

out1 = os.path.join(ROOT, r'images\V222_MajR_P1_P9_FullAudit.png')
canvas.save(out1, optimize=True)
print('Saved:', out1)

# ==============================================================================
# IMAGE 2: 12-PANEL 4x3 HIGH-ZOOM CLOSE-UP INSPECTION CARDS (2400 x 1860)
# ==============================================================================
def road_center(rid):
    r = MAJ_BY_ID.get(rid)
    if not r:
        return (0.0, 0.0)
    pts = r['ctrl']
    return pts[len(pts) // 2]

ZOOM_CARDS = [
    ('1. P6A 样本：M248 扎入老城 97.3m',         (420, -320),   240, ('P6A', 'P1', 'P7')),
    ('2. P6A 样本：M169 扎入老城 78.5m',         (-190, 480),   230, ('P6A', 'P6B', 'P7')),
    ('3. P6A+P6B 样本：M175/M275 贴身94%+入城',  (180, 520),    240, ('P6A', 'P6B', 'P6C70', 'P7')),
    ('4. P6A 样本：M171 扎入老城 48.5m',         (-400, 340),   250, ('P6A', 'P7')),
    ('5. P1+P6A 样本：M272 老城口断2.9m+入城',    (-310, -530),  230, ('P1', 'P6A', 'P7')),
    ('6. P1 样本：M_new1/M270 老城口断15.4m',    (-560, -350),  230, ('P1', 'P6A', 'P7')),
    ('7. P7+P6A 样本：M293 老城主干尾缺吸附点',   (617, -100),   210, ('P7', 'P6A', 'P1')),
    ('8. P9 样本：M89 距 M247/M287 莫名断 15.4m', (465, -590),   260, ('P9', 'P6B', 'P3')),
    ('9. P6B+P3 新揪出：M60/M61 & M56/M58 双线', (-1180, 860),  310, ('P6B', 'P6C70', 'P3')),
    ('10. P6A+P9 新揪出：M14/M257/M256 老城东',  (460, 170),    290, ('P6A', 'P9', 'P6C70', 'P7')),
    ('11. P6C 重度：M95/M98 (224m伴行) + M98断', (980, 160),    340, ('P6C70', 'P6C50', 'P9')),
    ('12. P9+P6C：M6/M109/M110 & M94/M80 南侧',  (150, -960),   420, ('P9', 'P6C70', 'P6C50', 'P3')),
]

CW, CH = 2400, 1860
zimg = Image.new('RGB', (CW, CH), '#0f172a')
zdr = ImageDraw.Draw(zimg)
zdr.text((24, 14), '星纪工厂 V2.22「二级主干道 majR」12处核心问题高清放大审图卡（左8张=你的批注样本 · 后4张=脚本新揪出城外重灾区）', fill='#ffffff', font=font(24, True))
zdr.text((24, 48), '提示：橙棕线=二级主干(白点=控制节点) | 品红=扎入老城P6A | 红=城外>=90% P6B | 橙=70-90% P6C | 黄=50-70% P6C | 紫菱=P1未接老城 | 青虚线=P9无障碍断口 | 绿框=P7缺吸附点', fill='#cbd5e1', font=font(14, False))

cols, rows = 4, 3
pad_x, pad_y = 18, 18
top_y = 82
card_w = (CW - pad_x * (cols + 1)) // cols
card_h = (CH - top_y - pad_y * (rows + 1)) // rows

for idx, (title, (cx, cy), span, lay) in enumerate(ZOOM_CARDS):
    r_i, c_i = divmod(idx, cols)
    x0_px = pad_x + c_i * (card_w + pad_x)
    y0_px = top_y + r_i * (card_h + pad_y)
    hdr_h = 34
    map_h = card_h - hdr_h
    aspect = card_w / map_h
    half_x = span * aspect
    half_y = span
    tile = render_map_box(
        card_w, map_h, cx - half_x, cx + half_x, cy - half_y, cy + half_y,
        show_rad=True, rad_opacity=0.42,
        layers=lay, show_road_ids=True, label_issues=True, zoom_mode=True
    )
    zdr.rectangle([x0_px, y0_px, x0_px + card_w, y0_px + hdr_h], fill='#1e293b')
    zdr.text((x0_px + 10, y0_px + 7), title, fill='#f8fafc', font=font(14, True))
    zimg.paste(tile, (x0_px, y0_px + hdr_h))
    zdr.rectangle([x0_px, y0_px, x0_px + card_w, y0_px + card_h], outline='#475569', width=2)

out2 = os.path.join(ROOT, r'images\V222_MajR_P1_P9_ZoomCards.png')
zimg.save(out2, optimize=True)
print('Saved:', out2)
