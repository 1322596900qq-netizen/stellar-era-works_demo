import json
from PIL import Image, ImageDraw, ImageFont

ROOT = r'D:\gitcode\stellar-era-works_demo\code\js_demo\城市生成\反重力02'
data = json.load(open(ROOT + r'\tests\small_modules_data.json', 'r', encoding='utf-8'))

ZONE_COLORS = {
    'urban_village': ('#d9956a', '#8c4b27'),
    'community_mid': ('#e6be7a', '#966c2c'),
    'suburb_low':    ('#d8d29c', '#7c7844'),
    'school_k12':    ('#6aa8d8', '#2a5a85'),
    'hospital':      ('#e07b8a', '#942e3f'),
    'university':    ('#7c8ce0', '#384699'),
    'cbd':           ('#4ba0e3', '#164673'),
    'industrial':    ('#9e95ad', '#544a63'),
    'park':          ('#5cb874', '#2e7542'),
}

FONT_PATH = r'C:\Windows\Fonts\msyhbd.ttc'
FONT_REG  = r'C:\Windows\Fonts\msyh.ttc'

def font(size, bold=False):
    try:
        return ImageFont.truetype(FONT_PATH if bold else FONT_REG, max(8, int(round(size))))
    except Exception:
        return ImageFont.load_default()

# Render at 2x SSAA then downsample with LANCZOS for razor-sharp anti-aliasing!
S = 2
W, H = 2240, 1260
img = Image.new('RGB', (W * S, H * S), '#f4f1ea')
draw = ImageDraw.Draw(img)

draw.text((W * S // 2, 26 * S),
          'TGBD-V5.0 阶段A：8 大「建筑驱动 + 张量场适配」功能小模块独立验收总图（不规则斜向多边形实测）',
          fill='#0f172a', font=font(24 * S, True), anchor='mt')

cols, rows = 4, 2
padX, padY = 26, 78
gapX, gapY = 20, 24
cellW = (W - padX * 2 - gapX * (cols - 1)) // cols
cellH = (H - padY - 26 - gapY * (rows - 1)) // rows

for idx, item in enumerate(data):
    r_i, c_i = divmod(idx, cols)
    x0 = (padX + c_i * (cellW + gapX)) * S
    y0 = (padY + r_i * (cellH + gapY)) * S
    cw, ch = cellW * S, cellH * S

    # Card background & header
    draw.rounded_rectangle([x0, y0, x0 + cw, y0 + ch], radius=14 * S, fill='#ebe7dc', outline='#94a3b8', width=2 * S)
    headH = 54 * S
    draw.rounded_rectangle([x0, y0, x0 + cw, y0 + headH], radius=12 * S, fill='#1e293b')
    draw.rectangle([x0, y0 + headH - 12 * S, x0 + cw, y0 + headH], fill='#1e293b')

    st = item['stats']
    draw.text((x0 + 12 * S, y0 + 8 * S), item['title'], fill='#f8fafc', font=font(13 * S, True))
    stat_txt = f"用地 {st['areaHa']}ha | {st['bldgCount']}栋 | 高度 {st['hRange']} | 越界:{st['bleed']} 重叠:{st['overlap']} 无路:{st['noRoad']}"
    draw.text((x0 + 12 * S, y0 + 30 * S), stat_txt, fill='#6ee7b7' if (st['bleed']==0 and st['overlap']==0 and st['noRoad']==0) else '#fca5a5', font=font(11.5 * S))

    mod = item['mod']
    bpts = mod['boundary']
    xs = [p['x'] for p in bpts]
    ys = [p['y'] for p in bpts]
    minX, maxX, minY, maxY = min(xs), max(xs), min(ys), max(ys)
    span = max(maxX - minX, maxY - minY, 1.0)
    cx_w, cy_w = (minX + maxX) * 0.5, (minY + maxY) * 0.5
    plotW, plotH = cw - 36 * S, ch - headH - 36 * S
    scale = min(plotW, plotH) / (span * 1.18)
    ox, oy = x0 + cw * 0.5, y0 + headH + (ch - headH) * 0.5

    def to_px(p):
        return (ox + (p['x'] - cx_w) * scale, oy - (p['y'] - cy_w) * scale)

    def poly_px(pts):
        return [to_px(p) for p in pts]

    # Parcel base
    bg_col = '#dbe8d0' if item['key'] in ('university', 'school_k12', 'suburb_low') else '#e7e2d5'
    draw.polygon(poly_px(bpts), fill=bg_col, outline='#64748b')

    # Parks / Courtyards
    for pk in mod.get('parks', []):
        draw.polygon(poly_px(pk['poly']), fill='#9ad489', outline='#55944a')

    # Features
    for ft in mod.get('features', []):
        k = ft.get('kind', '')
        if k in ('athletic_track', 'university_stadium_400m'):
            pts = poly_px(ft['poly'])
            draw.polygon(pts, fill='#cc6b4e', outline='#ffffff')
            inner_pts = ft.get('innerPoly')
            if inner_pts:
                draw.polygon(poly_px(inner_pts), fill='#5da854', outline='#ffffff')
            else:
                cx, cy = ft['cx'], ft['cy']
                inner = [{'x': (p['x'] - cx) * 0.72 + cx, 'y': (p['y'] - cy) * 0.60 + cy} for p in ft['poly']]
                draw.polygon(poly_px(inner), fill='#5da854', outline='#ffffff')
        elif k == 'park_lake':
            draw.polygon(poly_px(ft['poly']), fill='#79c4e6', outline='#4c94b8')
        elif k == 'logistics_yard':
            draw.polygon(poly_px(ft['poly']), fill='#c9c0b1', outline='#7d7365')
        elif k in ('storage_tank', 'grain_silo'):
            px, py = to_px({'x': ft['cx'], 'y': ft['cy']})
            rr = ft['r'] * scale
            draw.ellipse([px - rr, py - rr, px + rr, py + rr], fill='#cbd5e1', outline='#475569', width=2 * S)
        elif k == 'park_tree':
            px, py = to_px({'x': ft['cx'], 'y': ft['cy']})
            rr = ft['r'] * scale
            draw.ellipse([px - rr, py - rr, px + rr, py + rr], fill='#4c9e47', outline='#2d6e29', width=1 * S)
        elif k == 'helipad_medical':
            px, py = to_px({'x': ft['cx'], 'y': ft['cy']})
            rr = ft['r'] * scale
            draw.ellipse([px - rr, py - rr, px + rr, py + rr], fill='#334155', outline='#facc15', width=2 * S)
            draw.text((px, py), 'H', fill='#facc15', font=font(10 * S, True), anchor='mm')

    # Internal roads
    for r in mod.get('internalRoads', []):
        pts = poly_px(r['pts'])
        if len(pts) >= 2:
            draw.line(pts, fill='#64748b', width=max(3, int(6 * S)), joint='curve')
            draw.line(pts, fill='#f8fafc', width=max(2, int(3.5 * S)), joint='curve')

    # Perimeter roads
    for r in item['perimRoads']:
        pts = poly_px(r['pts'])
        col = '#e89c28' if r['tier'] == 'maj' else '#c99352'
        w_line = int((8 if r['tier'] == 'maj' else 6) * S)
        draw.line(pts, fill='#334155', width=w_line + 3 * S)
        draw.line(pts, fill=col, width=w_line)

    # Buildings
    for b in mod.get('buildings', []):
        pts = poly_px(b['poly'])
        bf, be = ZONE_COLORS.get(b['zone'], ('#cbd5e1', '#475569'))
        if b['zone'] == 'cbd':
            if b['h'] >= 95: bf = '#1d6fb8'
            elif b['h'] >= 70: bf = '#3b8fd6'
            else: bf = '#72b6eb'
        elif b['zone'] == 'community_mid':
            bf = '#d49a4a' if b['h'] >= 42 else '#e8c27a'
        draw.polygon(pts, fill=bf, outline=be)
        # Draw crisp height tag on prominent buildings
        if b['w'] * scale > 26 * S or item['key'] in ('school_k12', 'hospital', 'university'):
            px, py = to_px({'x': b['cx'], 'y': b['cy']})
            tc = '#ffffff' if (b['zone'] == 'cbd' and b['h'] >= 78) else '#0f172a'
            draw.text((px, py), f"{int(round(b['h']))}m", fill=tc, font=font(9.5 * S, True), anchor='mm')

    # Scale bar (50m) at bottom-right of each panel
    sb_px = 50 * scale
    sx1 = x0 + cw - 16 * S
    sy1 = y0 + ch - 14 * S
    draw.line([(sx1 - sb_px, sy1), (sx1, sy1)], fill='#1e293b', width=3 * S)
    draw.text((sx1 - sb_px * 0.5, sy1 - 4 * S), '50m', fill='#1e293b', font=font(10 * S, True), anchor='mb')

img_final = img.resize((W, H), Image.LANCZOS)
out_path = ROOT + r'\renders\01_small_modules_showcase_v50.png'
img_final.save(out_path)
print('Saved:', out_path)
