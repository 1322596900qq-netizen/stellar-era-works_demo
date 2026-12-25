"""
High-Resolution 2x SSAA Pillow Renderer for TGBD-V5.x Cross-Era City Audit & Comparison.
Generates 3 comprehensive audit sheets per version:
  1. city_{ver}_masterplan.png       - Full Cross-Era Functional City Masterplan (with height shading & legend)
  2. city_{ver}_pure_roads_3way.png  - Side-by-Side "Buildings-Off Pure Road Network" (V4.7.17 vs V2.13 vs TGBD-V5.x)
                                       STRICTLY ZERO industrial color overlays on pure road view!
  3. city_{ver}_zoom_details.png     - 6-Panel Microscopic Zoomed Inspection Sheet (CBD/Station, University,
                                       Hospital/School, Rail Reverse Tensor Bridge, Industrial Town, Open Suburb)
"""
import sys
import os
import json
import math
from PIL import Image, ImageDraw, ImageFont

ROOT = r'D:\gitcode\stellar-era-works_demo\code\js_demo\城市生成\反重力02'
VER = sys.argv[1] if len(sys.argv) > 1 else 'v50'

FONT_BOLD = r'C:\Windows\Fonts\msyhbd.ttc'
FONT_REG  = r'C:\Windows\Fonts\msyh.ttc'

def font(size, bold=False):
    try:
        return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, max(8, int(round(size))))
    except Exception:
        return ImageFont.load_default()

era1 = json.load(open(os.path.join(ROOT, r'baseline\v213\era1_medieval_stations_base.json'), 'r', encoding='utf-8'))
city = json.load(open(os.path.join(ROOT, 'renders', f'city_{VER}.json'), 'r', encoding='utf-8'))
v4717 = json.load(open(os.path.join(ROOT, r'baseline\v4717\v4717_with_medieval_tier2.json'), 'r', encoding='utf-8'))
v213  = json.load(open(os.path.join(ROOT, r'baseline\v213\stage2_full_scale_v211.json'), 'r', encoding='utf-8'))
base_audit = json.load(open(os.path.join(ROOT, r'tests\baseline_audit_metrics.json'), 'r', encoding='utf-8'))

HALF = era1['half']
TERR = era1['terr']
TN = len(TERR)

# Pre-bake terrain raster as RGB Pillow Image (origin lower -> flip vertically for screen Y-down!)
def build_terrain_image(size_px, x0, x1, y0, y1):
    # First create at native terrain resolution covering crop window, then smooth bilinear resize
    gx0 = max(0, int(((x0 + HALF) / (2 * HALF)) * (TN - 1)))
    gx1 = min(TN - 1, int(math.ceil(((x1 + HALF) / (2 * HALF)) * (TN - 1))))
    gy0 = max(0, int(((y0 + HALF) / (2 * HALF)) * (TN - 1)))
    gy1 = min(TN - 1, int(math.ceil(((y1 + HALF) / (2 * HALF)) * (TN - 1))))
    cw = max(2, gx1 - gx0 + 1)
    ch = max(2, gy1 - gy0 + 1)
    raw = Image.new('RGB', (cw, ch))
    px = raw.load()
    for iy in range(ch):
        ty = gy1 - iy  # top pixel = north (+y)
        row = TERR[ty]
        for ix in range(cw):
            v = row[gx0 + ix]
            if v < 0.0:
                # Cool cartographic bay/lake blue (exact match to reference maps!)
                px[ix, iy] = (171, 202, 217)
            else:
                e = min(1.0, max(0.0, v))
                if e < 0.18:
                    t = e / 0.18
                    r = int(236 - t * 6)
                    g = int(233 - t * 6)
                    b = int(221 - t * 11)
                elif e < 0.42:
                    t = (e - 0.18) / 0.24
                    r = int(230 - t * 18)
                    g = int(227 - t * 16)
                    b = int(210 - t * 22)
                else:
                    t = min(1.0, (e - 0.42) / 0.30)
                    r = int(212 - t * 34)
                    g = int(211 - t * 36)
                    b = int(188 - t * 32)
                px[ix, iy] = (r, g, b)
    return raw.resize((size_px, size_px), Image.BILINEAR)

def norm_pts(raw):
    if not raw:
        return []
    if isinstance(raw, dict):
        raw = raw.get('pts', [])
    out = []
    for p in raw:
        if isinstance(p, dict):
            out.append((p['x'], p['y']))
        else:
            out.append((p[0], p[1]))
    return out

def draw_railway_tie(draw, pts_px, width_px):
    if len(pts_px) < 2:
        return
    draw.line(pts_px, fill='#1e293b', width=max(3, int(width_px * 1.45)), joint='curve')
    draw.line(pts_px, fill='#f8fafc', width=max(2, int(width_px * 0.80)), joint='curve')
    # Draw crisp dashed railway ties along polyline (float-safe fixed-step sampling!)
    dash = max(6.0, width_px * 2.2)
    period = dash * 2.0
    acc = 0.0
    for i in range(len(pts_px) - 1):
        x0, y0 = pts_px[i]
        x1, y1 = pts_px[i + 1]
        seg = math.hypot(x1 - x0, y1 - y0)
        if seg < 0.5:
            continue
        k_start = int(math.floor(acc / period))
        k_end = int(math.ceil((acc + seg) / period))
        for k in range(k_start, k_end + 1):
            d0 = max(0.0, k * period - acc)
            d1 = min(seg, k * period + dash - acc)
            if d1 > d0 + 0.5:
                t0, t1 = d0 / seg, d1 / seg
                draw.line([(x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0),
                           (x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1)],
                          fill='#0f172a', width=max(2, int(width_px * 0.75)))
        acc += seg

def draw_medieval_core(draw, to_px, scale_px_per_m, show_bldgs=True):
    # Medieval roads (warm amber/terracotta distinction!)
    for r in era1.get('medRTyped', []):
        pts = [to_px(p[0], p[1]) for p in r['pts']]
        if len(pts) < 2:
            continue
        tier = r.get('tier', 'minor')
        if tier == 'major':
            draw.line(pts, fill='#c26a27', width=max(2, int(5.5 * scale_px_per_m)))
        elif tier == 'arterial':
            draw.line(pts, fill='#d98a4e', width=max(1, int(3.2 * scale_px_per_m)))
        else:
            if scale_px_per_m > 0.25:
                draw.line(pts, fill='#d6b492', width=max(1, int(1.6 * scale_px_per_m)))
    if show_bldgs:
        for b in era1.get('medB', []):
            pts = [to_px(p[0], p[1]) for p in b]
            if len(pts) >= 3:
                draw.polygon(pts, fill='#d89c6a', outline='#a66a3c' if scale_px_per_m > 0.45 else None)

def draw_stations(draw, to_px):
    for st in city['stations']:
        pts = [to_px(p['x'], p['y']) for p in st['rect']]
        draw.polygon(pts, fill='#7c2d12', outline='#fef08a')

def draw_scale_bar(draw, x, y, scale_px_per_m, bar_m, S=2):
    bw = bar_m * scale_px_per_m
    bh = 7 * S
    draw.rectangle([x - 8 * S, y - 24 * S, x + bw + 14 * S, y + bh + 8 * S], fill='#ffffff', outline='#64748b', width=1 * S)
    draw.rectangle([x, y, x + bw * 0.5, y + bh], fill='#0f172a', outline='#0f172a')
    draw.rectangle([x + bw * 0.5, y, x + bw, y + bh], fill='#ffffff', outline='#0f172a')
    lbl = f'{bar_m}m' if bar_m < 1000 else f'{bar_m // 1000}km'
    draw.text((x, y - 4 * S), '0', fill='#0f172a', font=font(10 * S, True), anchor='lb')
    draw.text((x + bw, y - 4 * S), lbl, fill='#0f172a', font=font(10 * S, True), anchor='rb')

ZONE_STYLE = {
    'cbd':           ('#2563eb', '#1e3a8a', '#dbeafe'),
    'urban_village': ('#d97757', '#7c2d12', '#f3e5d8'),
    'community_mid': ('#d9a54c', '#854d0e', '#f4ebd9'),
    'suburb_low':    ('#b5b36b', '#5c5a27', '#ebeade'),
    'school_k12':    ('#0284c7', '#0c4a6e', '#d6ecfa'),
    'hospital':      ('#e11d48', '#881337', '#fce4ec'),
    'university':    ('#6366f1', '#312e81', '#e0e7ff'),
    'industrial':    ('#6b667a', '#373042', '#e4e0eb'),
    'park':          ('#22c55e', '#14532d', '#c7e8c0'),
}

def shade_hex(hex_col, mult):
    h = hex_col.lstrip('#')
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    r = max(0, min(255, int(r * mult)))
    g = max(0, min(255, int(g * mult)))
    b = max(0, min(255, int(b * mult)))
    return f'#{r:02x}{g:02x}{b:02x}'

def draw_v5_city_into(img, draw, box, x0, x1, y0, y1, show_buildings=True, show_labels=False, S=2):
    bx0, by0, bx1, by1 = box
    bw, bh = bx1 - bx0, by1 - by0
    # Render onto an isolated clipped sub-image so polygons/lines NEVER bleed outside panel borders!
    sub_im = build_terrain_image(bw, x0, x1, y0, y1)
    sdraw = ImageDraw.Draw(sub_im)
    span = x1 - x0
    scale = bw / span

    def to_px(x, y):
        return ((x - x0) * scale, (y1 - y) * scale)

    def in_view(cx, cy, pad=220):
        return (x0 - pad) <= cx <= (x1 + pad) and (y0 - pad) <= cy <= (y1 + pad)

    # 1. Parcel zone subtle washes + Parks (ONLY when show_buildings=True!)
    if show_buildings:
        for pc in city['parcels']:
            if not in_view(pc['cx'], pc['cy'], 360):
                continue
            z = pc['zone']
            wash = ZONE_STYLE.get(z, ('#94a3b8', '#475569', '#e5e7eb'))[2]
            pts = [to_px(p['x'], p['y']) for p in pc['poly']]
            if len(pts) >= 3:
                sdraw.polygon(pts, fill=wash)

        for pk in city['parks']:
            pts = [to_px(p['x'], p['y']) for p in pk['poly']]
            if len(pts) >= 3:
                sdraw.polygon(pts, fill='#88cc7e', outline='#4c9446' if scale > 0.5 else None)

        for ft in city['features']:
            k = ft.get('kind', '')
            cx, cy = ft.get('cx', 0), ft.get('cy', 0)
            if not in_view(cx, cy, 180):
                continue
            if k in ('athletic_track', 'university_stadium_400m'):
                pts = [to_px(p['x'], p['y']) for p in ft['poly']]
                sdraw.polygon(pts, fill='#c85a3b', outline='#ffffff')
                if ft.get('innerPoly'):
                    sdraw.polygon([to_px(p['x'], p['y']) for p in ft['innerPoly']], fill='#4ea845', outline='#ffffff')
            elif k == 'park_lake':
                pts = [to_px(p['x'], p['y']) for p in ft['poly']]
                if len(pts) >= 3:
                    sdraw.polygon(pts, fill='#6cc2e8', outline='#3b8ab0')
            elif k in ('storage_tank', 'grain_silo'):
                px, py = to_px(cx, cy)
                rr = max(2, ft.get('r', 7) * scale)
                sdraw.ellipse([px - rr, py - rr, px + rr, py + rr], fill='#cbd5e1', outline='#334155', width=max(1, int(scale * 1.2)))
            elif k == 'park_tree' and scale > 0.5:
                px, py = to_px(cx, cy)
                rr = max(2, ft.get('r', 3.5) * scale)
                sdraw.ellipse([px - rr, py - rr, px + rr, py + rr], fill='#3f8f3b')
            elif k == 'helipad_medical' and scale > 0.45:
                px, py = to_px(cx, cy)
                rr = max(3, ft.get('r', 6.5) * scale)
                sdraw.ellipse([px - rr, py - rr, px + rr, py + rr], fill='#1e293b', outline='#facc15', width=max(1, int(scale * 1.5)))

    # 2. Locked Era-1 Medieval Old Town
    draw_medieval_core(sdraw, to_px, scale, show_bldgs=show_buildings)

    # 3. Tier-4 Local Access Streets (`artR`)
    art_w = max(1, int(max(1.2, 4.2 * scale)))
    for r in city['artR']:
        pts = [to_px(p['x'], p['y']) for p in r['pts']]
        if len(pts) >= 2:
            sdraw.line(pts, fill='#94a3b8' if show_buildings else '#78889b', width=art_w)

    # 4. Tier-3 Collector Roads (`secR`)
    sec_w = max(2, int(max(2.0, 7.8 * scale)))
    for r in city['secR']:
        pts = [to_px(p['x'], p['y']) for p in r['pts']]
        if len(pts) >= 2:
            sdraw.line(pts, fill='#475569' if show_buildings else '#334155', width=sec_w + 1)
            sdraw.line(pts, fill='#f8fafc', width=max(1, sec_w - 1))

    # 5. Buildings with height-modulated shading!
    if show_buildings:
        for b in city['buildings']:
            if not in_view(b['cx'], b['cy'], 90):
                continue
            pts = [to_px(p['x'], p['y']) for p in b['poly']]
            if len(pts) < 3:
                continue
            base_c, edge_c, _ = ZONE_STYLE.get(b['zone'], ('#94a3b8', '#475569', '#eee'))
            h_norm = min(1.0, b.get('h', 15) / 115.0)
            fill_c = shade_hex(base_c, 1.12 - h_norm * 0.34)
            sdraw.polygon(pts, fill=fill_c, outline=edge_c if scale > 0.35 else None)
            if show_labels and scale > 0.9 and b.get('h', 0) >= 22:
                px, py = to_px(b['cx'], b['cy'])
                sdraw.text((px, py), f"{int(round(b['h']))}m", fill='#ffffff', font=font(8.5 * S, True), anchor='mm')

    # 6. Tier-2 Grade-2 Arterial Backbone (`majR`)
    maj_w = max(4, int(max(4.5, 13.5 * scale)))
    for r in city['majR']:
        pts = [to_px(p['x'], p['y']) for p in r['pts']]
        if len(pts) >= 2:
            sdraw.line(pts, fill='#1e293b', width=maj_w + 2, joint='curve')
            sdraw.line(pts, fill='#f59e0b' if not show_buildings else '#fbbf24', width=max(2, maj_w - 1), joint='curve')

    # 7. Locked Era-1 Railways & Dual Paris Terminus Stations
    rail_w = max(3, int(max(3.6, 8.4 * scale)))
    for rl in city['railways']:
        pts = [to_px(p['x'], p['y']) for p in rl['pts']]
        draw_railway_tie(sdraw, pts, rail_w)
    draw_stations(sdraw, to_px)

    # Orthogonal Rail Bridge decks cleanly OVER railways!
    for br in city['bridges']:
        pL = to_px(br['pL']['x'], br['pL']['y'])
        pR = to_px(br['pR']['x'], br['pR']['y'])
        sdraw.line([pL, pR], fill='#0f172a', width=maj_w + 4)
        sdraw.line([pL, pR], fill='#fcd34d', width=max(2, maj_w))

    if show_buildings and show_labels and span > 4000:
        def tag(x, y, txt, bg):
            px, py = to_px(x, y)
            tw = len(txt) * 11 * S + 14 * S
            sdraw.rounded_rectangle([px - tw * 0.5, py - 11 * S, px + tw * 0.5, py + 11 * S], radius=5 * S, fill=bg, outline='#ffffff', width=1 * S)
            sdraw.text((px, py), txt, fill='#ffffff', font=font(10.5 * S, True), anchor='mm')
        tag(0, 0, '中世纪老城 (锁定)', '#9a3412')
        if city['anchors'].get('cbd'):
            tag(city['anchors']['cbd']['x'], city['anchors']['cbd']['y'], 'CBD 商务核心', '#1d4ed8')
        if city['anchors'].get('university'):
            tag(city['anchors']['university']['x'], city['anchors']['university']['y'], '大学城超街区', '#4338ca')
        for idx, h in enumerate(city['anchors'].get('hospitals', [])):
            tag(h['x'], h['y'], f'综合医院{idx+1}', '#be123c')
        for ind in city['anchors'].get('industrialTowns', []):
            tag(ind['x'], ind['y'], ind['name'], '#475569')

    img.paste(sub_im, (bx0, by0))
    draw.rectangle([bx0, by0, bx1, by1], outline='#334155', width=2 * S)


# ==============================================================================
# SHEET 1: Full Cross-Era Functional City Masterplan
# ==============================================================================
def render_masterplan():
    S = 2
    W, H = 1860, 1980
    img = Image.new('RGB', (W * S, H * S), '#f8fafc')
    draw = ImageDraw.Draw(img)

    au = city['audit']
    r = au['roads']
    b = au['buildings']
    draw.rectangle([0, 0, W * S, 94 * S], fill='#0f172a')
    draw.text((W * S // 2, 28 * S),
              f"{au['version']} 跨时代「建筑驱动 + 保留张量场」全城功能总图（中世纪锁定 → 现代铁路双站 → 现代城市）",
              fill='#f8fafc', font=font(22 * S, True), anchor='mt')
    sub = (f"零高速(Era2A) | 二级主干 {r['majKm']}km ({r['majBackboneComponents']}连通主网) | 次干 {r['secKm']}km (断头{r['secDeadEndPct']}%) | "
           f"跨铁违章: 次干{r['railCrossings']['sec']}/支路{r['railCrossings']['art']}/斜交{r['railCrossings']['obliqueMajUnder55deg']} | "
           f"主干平行重叠<55m: {r['parallelCloseMajUnder55m']} | 工业小镇主干直达: {au['industrialAccess']['allConnectedPct']}% | "
           f"现代建筑 {b['totalModernBuildings']}栋 (高度{b['heightM_P10_P50_P90_Max']}m · 涉水{b['waterOverlap']}/重叠{b['bldgOverlaps']})")
    draw.text((W * S // 2, 62 * S), sub, fill='#6ee7b7', font=font(12.2 * S), anchor='mt')

    map_sz = 1780 * S
    mx0 = (W * S - map_sz) // 2
    my0 = 112 * S
    draw_v5_city_into(img, draw, (mx0, my0, mx0 + map_sz, my0 + map_sz), -HALF, HALF, -HALF, HALF,
                      show_buildings=True, show_labels=True, S=S)
    draw_scale_bar(draw, mx0 + map_sz - 340 * S, my0 + map_sz - 38 * S, map_sz / (2 * HALF), 1000, S=S)

    # Legend bar at bottom
    ly = my0 + map_sz + 18 * S
    legend_items = [
        ('#d89c6a', '中世纪老城(锁定)'),
        ('#2563eb', 'CBD商务核心(45~138m)'),
        ('#d97757', '城中村/高密过渡(14~28m)'),
        ('#d9a54c', '现代中密小区(24~58m)'),
        ('#b5b36b', '低密郊区院落(7~12m)'),
        ('#0284c7', '中小学校园(操场+楼)'),
        ('#e11d48', '综合医院院区'),
        ('#6366f1', '大学城超街区'),
        ('#6b667a', '外围工业小镇'),
        ('#22c55e', '任意多边形公园'),
        ('#fbbf24', '二级主干(无高速)'),
        ('#0f172a', '双线铁路与巴黎尽端站'),
    ]
    lx = mx0
    for col, label in legend_items:
        draw.rectangle([lx, ly, lx + 16 * S, ly + 16 * S], fill=col, outline='#1e293b', width=1 * S)
        draw.text((lx + 21 * S, ly + 8 * S), label, fill='#0f172a', font=font(10.5 * S, True), anchor='lm')
        lx += (len(label) * 10.5 + 34) * S
        if lx > mx0 + map_sz - 120 * S:
            lx = mx0
            ly += 24 * S

    out_path = os.path.join(ROOT, 'renders', f'city_{VER}_masterplan.png')
    img.resize((W, H), Image.LANCZOS).save(out_path)
    print('Saved:', out_path)


# ==============================================================================
# SHEET 2: "Buildings-Off Pure Road Network" 3-Way Comparison (V4.7.17 vs V2.13 vs TGBD-V5.x)
#   STRICTLY ZERO industrial color overlays on pure road view!
# ==============================================================================
def draw_baseline_pure_roads(img, draw, box, data_obj, is_v4717, S=2):
    bx0, by0, bx1, by1 = box
    bw = bx1 - bx0
    terr_im = build_terrain_image(bw, -HALF, HALF, -HALF, HALF)
    img.paste(terr_im, (bx0, by0))
    scale = bw / (2 * HALF)
    to_px = lambda x, y: (bx0 + (x + HALF) * scale, by0 + (HALF - y) * scale)

    # Medieval roads only (no modern buildings, no industrial polygons!)
    draw_medieval_core(draw, to_px, scale, show_bldgs=False)

    # artR
    art_w = max(1, int(max(1.0, 3.8 * scale)))
    for r in data_obj.get('artR', []):
        pts = [to_px(x, y) for x, y in norm_pts(r)]
        if len(pts) >= 2:
            draw.line(pts, fill='#78889b', width=art_w)
    # secR
    sec_w = max(2, int(max(1.8, 7.2 * scale)))
    for r in data_obj.get('secR', []):
        pts = [to_px(x, y) for x, y in norm_pts(r)]
        if len(pts) >= 2:
            draw.line(pts, fill='#334155', width=sec_w + 1)
            draw.line(pts, fill='#f8fafc', width=max(1, sec_w - 1))
    # majR
    maj_w = max(3, int(max(3.6, 12.5 * scale)))
    for r in data_obj.get('majR', []):
        pts = [to_px(x, y) for x, y in norm_pts(r)]
        if len(pts) >= 2:
            draw.line(pts, fill='#1e293b', width=maj_w + 2, joint='curve')
            draw.line(pts, fill='#f59e0b', width=max(2, maj_w - 1), joint='curve')
    # V4.7.17 had premature highways — draw in crimson so user sees why removing them in Era 2A matters
    if is_v4717:
        for hw in data_obj.get('hwCorridors', []):
            pts = [to_px(x, y) for x, y in norm_pts(hw)]
            if len(pts) >= 2:
                draw.line(pts, fill='#dc2626', width=maj_w + 3, joint='curve')
    # Railways & Stations
    rail_w = max(3, int(max(3.2, 8.0 * scale)))
    for rl in city['railways']:
        pts = [to_px(p['x'], p['y']) for p in rl['pts']]
        draw_railway_tie(draw, pts, rail_w)
    draw_stations(draw, to_px)
    draw.rectangle([bx0, by0, bx1, by1], outline='#334155', width=2 * S)

def render_pure_roads_3way():
    S = 2
    W, H = 2640, 1080
    img = Image.new('RGB', (W * S, H * S), '#f1f5f9')
    draw = ImageDraw.Draw(img)

    draw.rectangle([0, 0, W * S, 82 * S], fill='#0f172a')
    draw.text((W * S // 2, 24 * S),
              f"「去建筑纯路网」三版本同尺度客观对比：V4.7.17 基线  vs  V2.13 铁路张量场  vs  {city['audit']['version']}（严禁叠加工业区色块）",
              fill='#f8fafc', font=font(21 * S, True), anchor='mt')
    draw.text((W * S // 2, 54 * S),
              "琥珀粗线 = 二级主干(majR)  |  白心深边 = 次干(secR)  |  灰细线 = 支路(artR)  |  黑白铁轨 = 铁路  |  红线(仅V4.7.17) = 提前修建的一级高速",
              fill='#cbd5e1', font=font(12 * S), anchor='mt')

    pad = 26 * S
    gap = 22 * S
    panelW = (W * S - pad * 2 - gap * 2) // 3
    mapY0 = 136 * S
    mapSz = panelW

    a4 = base_audit['audit4717']
    a2 = base_audit['audit213']
    a5 = city['audit']['roads']
    ind5 = city['audit']['industrialAccess']['allConnectedPct']

    panels = [
        (
            '① 旧主线 V4.7.17（流线+提前高速）',
            f"孤岛:{a4['isolatedIslands']}  主干断裂:{a4['majDisconnectedIslands']}  次干断头:{a4['secDeadEndPct']}%  斜交铁:{a4['railCrossings']['obliqueMajUnder55deg']}  次干穿铁:{a4['railCrossings']['sec']}",
            '#fca5a5', 'v4717'
        ),
        (
            '② 旧支线 V2.13（融入铁路张量场）',
            f"孤岛:{a2['isolatedIslands']}  主干重叠<55m:{a2['parallelCloseMajUnder55m']}  次干断头:{a2['secDeadEndPct']}%  急弯:{a2['sharpBendsMaj']}  工业主干直达:0%",
            '#fcd34d', 'v213'
        ),
        (
            f"③ 新引擎 {city['audit']['version']}（建筑驱动+保留张量场）",
            f"孤岛:{a5['isolatedIslands']}  主干重叠<55m:{a5['parallelCloseMajUnder55m']}  次干断头:{a5['secDeadEndPct']}%  穿铁:{a5['railCrossings']['sec']}/{a5['railCrossings']['art']}  斜交:{a5['railCrossings']['obliqueMajUnder55deg']}  工业直达:{ind5}%",
            '#6ee7b7', 'v5'
        ),
    ]

    for idx, (title, kpi, col, mode) in enumerate(panels):
        px0 = pad + idx * (panelW + gap)
        draw.rounded_rectangle([px0, 92 * S, px0 + panelW, mapY0 - 4 * S], radius=8 * S, fill='#1e293b')
        draw.text((px0 + 14 * S, 100 * S), title, fill='#ffffff', font=font(13.5 * S, True))
        draw.text((px0 + 14 * S, 118 * S), kpi, fill=col, font=font(10.8 * S))
        box = (px0, mapY0, px0 + mapSz, mapY0 + mapSz)
        if mode == 'v4717':
            draw_baseline_pure_roads(img, draw, box, v4717, True, S=S)
        elif mode == 'v213':
            draw_baseline_pure_roads(img, draw, box, v213, False, S=S)
        else:
            draw_v5_city_into(img, draw, box, -HALF, HALF, -HALF, HALF, show_buildings=False, show_labels=False, S=S)
        draw_scale_bar(draw, px0 + mapSz - 175 * S, mapY0 + mapSz - 32 * S, mapSz / (2 * HALF), 1000, S=S)

    out_path = os.path.join(ROOT, 'renders', f'city_{VER}_pure_roads_3way.png')
    img.resize((W, H), Image.LANCZOS).save(out_path)
    print('Saved:', out_path)


# ==============================================================================
# SHEET 3: 6-Panel Microscopic Zoomed Inspection Sheet (Auto-Centered on Anchors!)
# ==============================================================================
def render_zoom_details():
    S = 2
    W, H = 2280, 1580
    img = Image.new('RGB', (W * S, H * S), '#f1f5f9')
    draw = ImageDraw.Draw(img)

    draw.rectangle([0, 0, W * S, 76 * S], fill='#0f172a')
    draw.text((W * S // 2, 24 * S),
              f"{city['audit']['version']} 微观局部放大核验图（6 大核心城市功能场景 · 实测建筑尺度与道路衔接检查）",
              fill='#f8fafc', font=font(21 * S, True), anchor='mt')

    anc = city['anchors']
    cbd = anc.get('cbd') or {'x': 0, 'y': 750}
    uni = anc.get('university') or {'x': -900, 'y': 900}
    hospitals = [p for p in city['parcels'] if p['zone'] == 'hospital' and p.get('bldgCount', 0) > 0]
    schools = [p for p in city['parcels'] if p['zone'] == 'school_k12' and p.get('bldgCount', 0) >= 3]
    schools.sort(key=lambda s: math.hypot(s['cx'], s['cy']))
    sch = schools[0] if schools else (hospitals[0] if hospitals else {'cx': 800, 'cy': -700})
    br = (city.get('bridges') or [{'x': 900, 'y': 0}])[0]
    ind = (anc.get('industrialTowns') or [{'x': -1200, 'y': 200, 'name': '工业小镇'}])[0]
    spur = (anc.get('suburbanSpurs') or [{'x': 1500, 'y': -1200}])[0]

    crops = [
        ('① 老城边界 × 火车站广场 × CBD 超高层核心', cbd['x'], cbd['y'], 520),
        ('② 大学城完整超街区（400m体育场 · 零穿城主干）', uni['x'], uni['y'], 360),
        ('③ 综合医院 / 中小学校园与中密居住区衔接', sch['cx'] if 'cx' in sch else sch['x'], sch['cy'] if 'cy' in sch else sch['y'], 380),
        ('④ 铁路反转张量带 × 正交二级跨铁立交桥', br['x'], br['y'], 420),
        (f"⑤ 外围独立工业小镇（{ind.get('name', '工业小镇')} · 二级主干直达）", ind['x'], ind['y'], 440),
        ('⑥ 外围开放式低密郊区延伸触角（无硬包围圈）', spur['x'] * 0.85, spur['y'] * 0.85, 480),
    ]

    cols, rows = 3, 2
    padX, padY = 24 * S, 92 * S
    gapX, gapY = 20 * S, 20 * S
    cellW = (W * S - padX * 2 - gapX * (cols - 1)) // cols
    cellH = (H * S - padY - 24 * S - gapY * (rows - 1)) // rows
    headH = 38 * S
    sz = min(cellW, cellH - headH)

    for idx, (title, cx, cy, half_r) in enumerate(crops):
        ri, ci = divmod(idx, cols)
        x0 = padX + ci * (cellW + gapX) + (cellW - sz) // 2
        y0 = padY + ri * (cellH + gapY)
        draw.rounded_rectangle([x0, y0, x0 + sz, y0 + headH], radius=8 * S, fill='#1e293b')
        draw.text((x0 + 12 * S, y0 + headH // 2), title, fill='#f8fafc', font=font(12.5 * S, True), anchor='lm')
        box = (x0, y0 + headH + 4 * S, x0 + sz, y0 + headH + 4 * S + sz)
        draw_v5_city_into(img, draw, box, cx - half_r, cx + half_r, cy - half_r, cy + half_r,
                          show_buildings=True, show_labels=True, S=S)
        draw_scale_bar(draw, x0 + sz - 155 * S, y0 + headH + sz - 28 * S, sz / (2 * half_r), 200, S=S)

    out_path = os.path.join(ROOT, 'renders', f'city_{VER}_zoom_details.png')
    img.resize((W, H), Image.LANCZOS).save(out_path)
    print('Saved:', out_path)


if __name__ == '__main__':
    render_masterplan()
    render_pure_roads_3way()
    render_zoom_details()
