"""
Fast 2x SSAA Pillow Renderer for Strict 6-DNA Honest Audit (V2.13 vs Previous AI V2.15).
Shows EXACTLY where previous AI's V2.15 still had local overlaps (HotPink) AND created new
ugly sharp elbows / hockey sticks (Teal/Green diamonds!) despite reporting 'P5=0'.
"""
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFont

ROOT = r'D:\gitcode\stellar-era-works_demo\code\js_demo\城市生成\反重力02'
FONT_BOLD = r'C:\Windows\Fonts\msyhbd.ttc'
FONT_REG  = r'C:\Windows\Fonts\msyh.ttc'

def font(sz, bold=False):
    try:
        return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, max(8, int(round(sz))))
    except Exception:
        return ImageFont.load_default()

base = json.load(open(os.path.join(ROOT, r'data\era1_medieval_stations_base.json'), 'r', encoding='utf-8'))
v213 = json.load(open(os.path.join(ROOT, r'data\stage2_full_scale_v213_base.json'), 'r', encoding='utf-8'))
v215 = json.load(open(os.path.join(ROOT, r'previous_attempts\stage2_full_scale_v215_5dna_fixed.json'), 'r', encoding='utf-8'))
audit = json.load(open(os.path.join(ROOT, r'scripts\strict_audit_v213_vs_v215.json'), 'r', encoding='utf-8'))

HALF = float(base['half'])
TERR = base['terr']
TN = len(TERR)

def build_terrain_img(bw, bh, x0, x1, y0, y1):
    gx0 = max(0, int(((x0 + HALF) / (2 * HALF)) * (TN - 1)))
    gx1 = min(TN - 1, int(math.ceil(((x1 + HALF) / (2 * HALF)) * (TN - 1))))
    gy0 = max(0, int(((y0 + HALF) / (2 * HALF)) * (TN - 1)))
    gy1 = min(TN - 1, int(math.ceil(((y1 + HALF) / (2 * HALF)) * (TN - 1))))
    cw, ch = max(2, gx1 - gx0 + 1), max(2, gy1 - gy0 + 1)
    raw = Image.new('RGB', (cw, ch))
    px = raw.load()
    for iy in range(ch):
        row = TERR[gy1 - iy]
        for ix in range(cw):
            v = row[gx0 + ix]
            if v < 0.0:
                px[ix, iy] = (176, 208, 224)
            elif v > 0.29:
                px[ix, iy] = (205, 206, 189)
            else:
                px[ix, iy] = (244, 242, 234)
    return raw.resize((bw, bh), Image.BILINEAR)

def draw_rail(draw, pts_px, w):
    if len(pts_px) < 2: return
    draw.line(pts_px, fill='#1e293b', width=max(3, int(w * 1.4)), joint='curve')
    draw.line(pts_px, fill='#f8fafc', width=max(2, int(w * 0.7)), joint='curve')

def draw_panel(img, draw, box, roads_json, audit_res, x0, x1, y0, y1, title, S=2):
    bx0, by0, bx1, by1 = box
    bw, bh = bx1 - bx0, by1 - by0
    sub = build_terrain_img(bw, bh, x0, x1, y0, y1)
    sd = ImageDraw.Draw(sub)
    sc = bw / (x1 - x0)
    to_px = lambda x, y: ((x - x0) * sc, (y1 - y) * sc)

    # Medieval roads (unified naming: major=orange, arterial=blue 二级次干, minor=grey 三级道路)
    for r in base['medRTyped']:
        pts = [to_px(p[0], p[1]) for p in r['pts']]
        if len(pts) < 2: continue
        t = r['tier']
        if t == 'major': sd.line(pts, fill='#e07a38', width=max(2, int(4.5 * sc)))
        elif t == 'arterial': sd.line(pts, fill='#3b82f6', width=max(1, int(2.6 * sc)))
        else: sd.line(pts, fill='#cbd5e1', width=max(1, int(1.2 * sc)))

    # Modern secR (blue) & majR (orange)
    for r in roads_json.get('secR', []):
        pts = [to_px(p[0], p[1]) for p in (r['pts'] if isinstance(r, dict) else r)]
        if len(pts) >= 2: sd.line(pts, fill='#2563eb', width=max(2, int(3.4 * sc)))
    for r in roads_json.get('majR', []):
        pts = [to_px(p[0], p[1]) for p in (r['pts'] if isinstance(r, dict) else r)]
        if len(pts) >= 2: sd.line(pts, fill='#ea580c', width=max(3, int(5.4 * sc)))

    # Railways & Stations
    rails_raw = base['railways'] if isinstance(base['railways'], list) else list(base['railways'].values())
    for rl in rails_raw:
        pts_raw = rl['pts'] if isinstance(rl, dict) else rl
        draw_rail(sd, [to_px(p[0], p[1]) for p in pts_raw], max(2, int(4.5 * sc)))
    for st in base['stations'].values():
        sd.polygon([to_px(p[0], p[1]) for p in st['rect']], fill='#166534', outline='#052e16')

    # Overlay Strict 6-DNA Defects!
    d = audit_res['defects']
    # P5B local overlaps (thick HotPink highlight!)
    for it in d['P5B_local_overlap']:
        pts = [to_px(p[0], p[1]) for p in it['pts']]
        if len(pts) >= 2:
            sd.line(pts, fill='#ec4899', width=max(5, int(9.0 * sc)), joint='curve')
    # P5A orphans
    for it in d['P5A_orphan']:
        pts = [to_px(p[0], p[1]) for p in it['pts']]
        if len(pts) >= 2:
            sd.line(pts, fill='#be185d', width=max(5, int(8.0 * sc)))
    # P1 purple diamond
    rad = max(5, int(6.2 * S))
    for it in d['P1_med_unlinked']:
        px, py = to_px(it['pt'][0], it['pt'][1])
        sd.polygon([(px, py - rad), (px + rad, py), (px, py + rad), (px - rad, py)], fill='#8b5cf6', outline='#ffffff')
    # P2 red dot
    for it in d['P2_disconnected']:
        px, py = to_px(it['pt'][0], it['pt'][1])
        sd.ellipse([px - rad * 0.85, py - rad * 0.85, px + rad * 0.85, py + rad * 0.85], fill='#ef4444', outline='#ffffff')
    # P3 amber triangle
    for it in d['P3_bad_angle']:
        px, py = to_px(it['pt'][0], it['pt'][1])
        sd.polygon([(px, py - rad), (px + rad, py + rad * 0.85), (px - rad, py + rad * 0.85)], fill='#f59e0b', outline='#1e293b')
    # P4 cyan link
    for it in d['P4_sec_fragmented']:
        sd.line([to_px(it['pt1'][0], it['pt1'][1]), to_px(it['pt2'][0], it['pt2'][1])], fill='#06b6d4', width=max(3, int(3.5 * S)))
    # P6 NEW! Abnormal sharp elbow / hockey-stick kink (bright lime-teal square with dark outline!)
    for it in d['P6_sharp_elbow']:
        px, py = to_px(it['pt'][0], it['pt'][1])
        sd.rectangle([px - rad * 0.85, py - rad * 0.85, px + rad * 0.85, py + rad * 0.85], fill='#10b981', outline='#064e3b', width=max(1, S))

    img.paste(sub, (bx0, by0))
    draw.rectangle([bx0, by0, bx1, by1], outline='#334155', width=2 * S)
    draw.rectangle([bx0, by0 - 34 * S, bx1, by0], fill='#1e293b')
    draw.text((bx0 + 10 * S, by0 - 17 * S), title, fill='#f8fafc', font=font(12 * S, True), anchor='lm')

S = 2
W, H = 2000, 1780
img = Image.new('RGB', (W * S, H * S), '#f8fafc')
draw = ImageDraw.Draw(img)

c13 = audit['v213']['counts']
c15 = audit['v215']['counts']
draw.rectangle([0, 0, W * S, 86 * S], fill='#0f172a')
draw.text((W * S // 2, 24 * S),
          '升级版严格 6-DNA 检测器真实体检：V2.13（起点） vs 前任 V2.15（抓出隐藏的局部重叠与生硬拐肘！）',
          fill='#f8fafc', font=font(20 * S, True), anchor='mt')
draw.text((W * S // 2, 56 * S),
          f"前任 V2.15 自称 P5=0，但严格检测仍抓出: 局部重叠/过近 {c15['P5B_local_overlap']}处 (次-主{c15['P5B_breakdown']['sec_vs_maj']} / 次-次{c15['P5B_breakdown']['sec_vs_sec']} / 主-主{c15['P5B_breakdown']['maj_vs_maj']})  |  生硬急折角/拐肘 {c15['P6_sharp_elbow']}处 (次干{c15['P6_breakdown']['secR']} / 主干{c15['P6_breakdown']['majR']})",
          fill='#fca5a5', font=font(12.2 * S), anchor='mt')

pad = 24 * S
gap = 20 * S
pw = (W * S - pad * 2 - gap) // 2
ph = (H * S - 165 * S - 72 * S) // 2

yRow1 = 132 * S
yRow2 = yRow1 + ph + 54 * S

t1 = f"① V2.13 全域严格体检 | P1:{c13['P1_med_unlinked']} P2:{c13['P2_disconnected']} P3:{c13['P3_bad_angle']} P4:{c13['P4_sec_fragmented']} P5B重叠:{c13['P5B_local_overlap']} P6急折:{c13['P6_sharp_elbow']}"
t2 = f"② 前任 V2.15 全域严格体检 | P1:{c15['P1_med_unlinked']} P2:{c15['P2_disconnected']} P3:{c15['P3_bad_angle']} P5B重叠:{c15['P5B_local_overlap']} P6急折:{c15['P6_sharp_elbow']}（变多/仍严重!）"
t3 = "③ V2.13 城南/老城南放大（局部贴边平行与原始断口）"
t4 = "④ 前任 V2.15 城南/老城南放大（绿方块=修出的硬折角，粉粗线=漏检的局部重叠！）"

draw_panel(img, draw, (pad, yRow1, pad + pw, yRow1 + ph), v213, audit['v213'], -2600, 2600, -2600, 2600, t1, S)
draw_panel(img, draw, (pad + pw + gap, yRow1, pad + pw * 2 + gap, yRow1 + ph), v215, audit['v215'], -2600, 2600, -2600, 2600, t2, S)
draw_panel(img, draw, (pad, yRow2, pad + pw, yRow2 + ph), v213, audit['v213'], -1100, 1150, -1350, 900, t3, S)
draw_panel(img, draw, (pad + pw + gap, yRow2, pad + pw * 2 + gap, yRow2 + ph), v215, audit['v215'], -1100, 1150, -1350, 900, t4, S)

# Legend strip
ly = H * S - 36 * S
items = [
    ('#8b5cf6', 'P1 老城未联(紫菱)'),
    ('#ef4444', 'P2 悬空断头(红圆)'),
    ('#f59e0b', 'P3 路口锐角<48°(橙三角)'),
    ('#06b6d4', 'P4 同轴断链(青线)'),
    ('#ec4899', 'P5B 局部重叠/并行过近(粉粗线 · 含主干-主干!)'),
    ('#10b981', 'P6 异常急折角/拐肘<128°(绿方块 · 新增!)'),
]
lx = pad
for col, lbl in items:
    draw.rectangle([lx, ly - 8 * S, lx + 16 * S, ly + 8 * S], fill=col, outline='#0f172a')
    draw.text((lx + 21 * S, ly), lbl, fill='#0f172a', font=font(11 * S, True), anchor='lm')
    lx += (len(lbl) * 11 + 42) * S

out_path = os.path.join(ROOT, 'images', 'Audit_Strict_6DNA_V213_vs_V215.png')
img.resize((W, H), Image.LANCZOS).save(out_path)
print('Saved:', out_path)
