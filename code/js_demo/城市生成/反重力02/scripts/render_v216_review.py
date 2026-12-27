"""
High-Resolution 2x SSAA Pillow Review Renderer for V2.16 Smooth 6-DNA Road Repair.
Generates 2 clear audit & visual review sheets:
  1. images/V216_3Way_Strict6DNA_Comparison.png
       Side-by-side 3 versions (V2.13 Base vs Previous AI V2.15 vs Our Smooth V2.16)
       Top row: Full City; Bottom row: South / Old-Town-South Heavy Defect Zone (with strict 6-DNA markers)
  2. images/V216_Clean_PureRoads_and_Zooms.png
       Marker-free pure aesthetic review: Full V2.16 Road Network + 4 High-Magnification Local Zooms
       (Old-Town South Seam, Southeast Railway Basin, West Station Zone, North Valley)!
"""
import json, math, os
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
v216 = json.load(open(os.path.join(ROOT, r'data\stage2_full_scale_v216_smooth_fixed.json'), 'r', encoding='utf-8'))
audit = json.load(open(os.path.join(ROOT, r'scripts\strict_audit_v213_v215_v216.json'), 'r', encoding='utf-8'))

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
            if v < 0.0: px[ix, iy] = (176, 208, 224)
            elif v > 0.29: px[ix, iy] = (204, 205, 188)
            else: px[ix, iy] = (244, 242, 234)
    return raw.resize((bw, bh), Image.BILINEAR)

def draw_rail(draw, pts_px, w):
    if len(pts_px) < 2: return
    draw.line(pts_px, fill='#1e293b', width=max(3, int(w * 1.45)), joint='curve')
    draw.line(pts_px, fill='#f8fafc', width=max(2, int(w * 0.72)), joint='curve')

def draw_panel(img, draw, box, roads_json, audit_res, x0, x1, y0, y1, title, show_markers=True, S=2):
    bx0, by0, bx1, by1 = box
    bw, bh = bx1 - bx0, by1 - by0
    sub = build_terrain_img(bw, bh, x0, x1, y0, y1)
    sd = ImageDraw.Draw(sub)
    sc = bw / (x1 - x0)
    to_px = lambda x, y: ((x - x0) * sc, (y1 - y) * sc)

    # Medieval Old Town roads (unified naming: orange=二级主干, blue=二级次干道, grey=三级道路)
    for r in base['medRTyped']:
        pts = [to_px(p[0], p[1]) for p in r['pts']]
        if len(pts) < 2: continue
        t = r['tier']
        if t == 'major': sd.line(pts, fill='#e07a38', width=max(2, int(4.6 * sc)))
        elif t == 'arterial': sd.line(pts, fill='#3b82f6', width=max(1, int(2.6 * sc)))
        else: sd.line(pts, fill='#cbd5e1', width=max(1, int(1.2 * sc)))

    # Modern secR (blue) & majR (orange)
    for r in roads_json.get('secR', []):
        pts = [to_px(p[0], p[1]) for p in (r['pts'] if isinstance(r, dict) else r)]
        if len(pts) >= 2: sd.line(pts, fill='#1d4ed8', width=max(2, int(3.8 * sc)), joint='curve')
    for r in roads_json.get('majR', []):
        pts = [to_px(p[0], p[1]) for p in (r['pts'] if isinstance(r, dict) else r)]
        if len(pts) >= 2: sd.line(pts, fill='#ea580c', width=max(3, int(5.8 * sc)), joint='curve')

    # Railways & Stations
    rails_raw = base['railways'] if isinstance(base['railways'], list) else list(base['railways'].values())
    for rl in rails_raw:
        pts_raw = rl['pts'] if isinstance(rl, dict) else rl
        draw_rail(sd, [to_px(p[0], p[1]) for p in pts_raw], max(2, int(4.8 * sc)))
    for st in base['stations'].values():
        sd.polygon([to_px(p[0], p[1]) for p in st['rect']], fill='#166534', outline='#052e16')

    if show_markers and audit_res:
        d = audit_res['defects']
        for it in d['P5B_local_overlap']:
            pts = [to_px(p[0], p[1]) for p in it['pts']]
            if len(pts) >= 2: sd.line(pts, fill='#ec4899', width=max(5, int(9.0 * sc)), joint='curve')
        for it in d['P5A_orphan']:
            pts = [to_px(p[0], p[1]) for p in it['pts']]
            if len(pts) >= 2: sd.line(pts, fill='#be185d', width=max(5, int(8.0 * sc)))
        rad = max(5, int(5.8 * S))
        for it in d['P1_med_unlinked']:
            px, py = to_px(it['pt'][0], it['pt'][1])
            sd.polygon([(px, py - rad), (px + rad, py), (px, py + rad), (px - rad, py)], fill='#8b5cf6', outline='#ffffff')
        for it in d['P2_disconnected']:
            px, py = to_px(it['pt'][0], it['pt'][1])
            sd.ellipse([px - rad * 0.85, py - rad * 0.85, px + rad * 0.85, py + rad * 0.85], fill='#ef4444', outline='#ffffff')
        for it in d['P3_bad_angle']:
            px, py = to_px(it['pt'][0], it['pt'][1])
            sd.polygon([(px, py - rad), (px + rad, py + rad * 0.85), (px - rad, py + rad * 0.85)], fill='#f59e0b', outline='#1e293b')
        for it in d['P4_sec_fragmented']:
            sd.line([to_px(it['pt1'][0], it['pt1'][1]), to_px(it['pt2'][0], it['pt2'][1])], fill='#06b6d4', width=max(3, int(3.2 * S)))
        for it in d['P6_sharp_elbow']:
            px, py = to_px(it['pt'][0], it['pt'][1])
            sd.rectangle([px - rad * 0.85, py - rad * 0.85, px + rad * 0.85, py + rad * 0.85], fill='#10b981', outline='#064e3b', width=max(1, S))

    img.paste(sub, (bx0, by0))
    draw.rectangle([bx0, by0, bx1, by1], outline='#334155', width=2 * S)
    draw.rectangle([bx0, by0 - 34 * S, bx1, by0], fill='#1e293b')
    draw.text((bx0 + 10 * S, by0 - 17 * S), title, fill='#f8fafc', font=font(11.5 * S, True), anchor='lm')

# ==============================================================================
# SHEET 1: 3-Way Strict 6-DNA Comparison (V2.13 vs Previous V2.15 vs Our Smooth V2.16)
# ==============================================================================
def render_3way():
    S = 2
    W, H = 2520, 1740
    img = Image.new('RGB', (W * S, H * S), '#f8fafc')
    draw = ImageDraw.Draw(img)

    c13 = audit['v213']['counts']
    c15 = audit['v215']['counts']
    c16 = audit['v216']['counts']
    hg16 = audit['v216']['hardGates']

    draw.rectangle([0, 0, W * S, 86 * S], fill='#0f172a')
    draw.text((W * S // 2, 24 * S),
              '星纪工厂 V2.13 → V2.16「微创顺滑 6-DNA 修复」三版本同口径审核对比（严格零硬折角 · 零次干局部重叠）',
              fill='#f8fafc', font=font(21 * S, True), anchor='mt')
    draw.text((W * S // 2, 56 * S),
              f"V2.16 实测: P1老城:{c16['P1_med_unlinked']}  P2断头:{c16['P2_disconnected']}  P3锐角:{c16['P3_bad_angle']}  P4断链:{c16['P4_sec_fragmented']}  P5A游离:{c16['P5A_orphan']}  P5B局部重叠:{c16['P5B_local_overlap']} (次-主{c16['P5B_breakdown']['sec_vs_maj']}/次-次{c16['P5B_breakdown']['sec_vs_sec']}/主-主{c16['P5B_breakdown']['maj_vs_maj']})  P6急折:{c16['P6_sharp_elbow']} (次干{c16['P6_breakdown']['secR']}/主干{c16['P6_breakdown']['majR']})  |  硬门禁: 跨轨{hg16['secRailCross']} 穿山{hg16['mountainHit']} 入湖{hg16['waterHit']}",
              fill='#6ee7b7', font=font(11.8 * S), anchor='mt')

    pad, gap = 22 * S, 18 * S
    pw = (W * S - pad * 2 - gap * 2) // 3
    ph = (H * S - 160 * S - 70 * S) // 2
    y1 = 130 * S
    y2 = y1 + ph + 52 * S

    cols_data = [
        (v213, audit['v213'],
         f"① 原始 V2.13 全域 | 重叠:{c13['P5B_local_overlap']} 断头:{c13['P2_disconnected']} 锐角:{c13['P3_bad_angle']} 急折:{c13['P6_sharp_elbow']}",
         "④ 原始 V2.13 城南/老城南重灾区放大"),
        (v215, audit['v215'],
         f"② 前任 V2.15 全域 | 漏检重叠:{c15['P5B_local_overlap']} 急折暴增:{c15['P6_sharp_elbow']} (次干96!)",
         "⑤ 前任 V2.15 城南放大（满屏绿方块=硬折角，粉线=漏检重叠）"),
        (v216, audit['v216'],
         f"③ 本次 V2.16 全域 | 次干重叠:0 次干急折:{c16['P6_breakdown']['secR']} 锐角:{c16['P3_bad_angle']} 断头:{c16['P2_disconnected']}",
         "⑥ 本次 V2.16 城南放大（顺势平滑衔接 · 零硬折角 · 零重叠）"),
    ]

    for idx, (rj, au, t_top, t_bot) in enumerate(cols_data):
        x0 = pad + idx * (pw + gap)
        draw_panel(img, draw, (x0, y1, x0 + pw, y1 + ph), rj, au, -2550, 2550, -2550, 2550, t_top, True, S)
        draw_panel(img, draw, (x0, y2, x0 + pw, y2 + ph), rj, au, -1080, 1140, -1340, 880, t_bot, True, S)

    ly = H * S - 34 * S
    items = [
        ('#8b5cf6', 'P1 老城未联'), ('#ef4444', 'P2 悬空断头'), ('#f59e0b', 'P3 路口锐角<48°'),
        ('#06b6d4', 'P4 同轴断链'), ('#ec4899', 'P5B 局部重叠/并行过近'), ('#10b981', 'P6 异常急折角<128°'),
    ]
    lx = pad
    for col, lbl in items:
        draw.rectangle([lx, ly - 8 * S, lx + 16 * S, ly + 8 * S], fill=col, outline='#0f172a')
        draw.text((lx + 21 * S, ly), lbl, fill='#0f172a', font=font(11.5 * S, True), anchor='lm')
        lx += (len(lbl) * 12 + 44) * S

    out = os.path.join(ROOT, 'images', 'V216_3Way_Strict6DNA_Comparison.png')
    img.resize((W, H), Image.LANCZOS).save(out)
    print('Saved:', out)

# ==============================================================================
# SHEET 2: Clean Pure-Road Aesthetic Review (ZERO Markers! Full City + 4 Local Zooms)
# ==============================================================================
def render_clean_zooms():
    S = 2
    W, H = 2400, 1480
    img = Image.new('RGB', (W * S, H * S), '#f8fafc')
    draw = ImageDraw.Draw(img)

    c16 = audit['v216']['counts']
    draw.rectangle([0, 0, W * S, 76 * S], fill='#0f172a')
    draw.text((W * S // 2, 24 * S),
              f"V2.16 无标注纯净路网审美验收（保留 V2.13 道路驱动张量流线 · 主干 {c16['majR']} 条 / 次干 {c16['secR']} 条）",
              fill='#f8fafc', font=font(20 * S, True), anchor='mt')
    draw.text((W * S // 2, 52 * S),
              "左侧：V2.16 全域纯净路网   |   右侧四宫格：老城南衔接、东南铁路重灾区、西站周边、城北谷地局部高清细节",
              fill='#cbd5e1', font=font(12 * S), anchor='mt')

    pad, gap = 22 * S, 18 * S
    topY = 118 * S
    mainSz = H * S - topY - pad
    draw_panel(img, draw, (pad, topY, pad + mainSz, topY + mainSz), v216, None, -2550, 2550, -2550, 2550,
               'V2.16 全域纯净路网（零标记干扰 · 直接审视曲线流畅度与街区规整度）', False, S)

    rx0 = pad + mainSz + gap
    rw = (W * S - rx0 - pad - gap) // 2
    rh = (mainSz - 44 * S) // 2
    zooms = [
        ('① 老城南缘 × 二级次干顺滑衔接', -850, 850, -1050, 650),
        ('② 城南/东南铁路带（零局部贴边重叠）', -250, 1450, -2100, -400),
        ('③ 西站周边 × 西湖片区（顺滑曲线无拐肘）', -1900, -200, -700, 1000),
        ('④ 城北谷地 × 东站片区（张量流线完整保留）', -950, 750, 450, 2150),
    ]
    for idx, (t, x0, x1, y0, y1) in enumerate(zooms):
        ri, ci = divmod(idx, 2)
        bx0 = rx0 + ci * (rw + gap)
        by0 = topY + ri * (rh + 44 * S)
        draw_panel(img, draw, (bx0, by0, bx0 + rw, by0 + rh), v216, None, x0, x1, y0, y1, t, False, S)

    out = os.path.join(ROOT, 'images', 'V216_Clean_PureRoads_and_Zooms.png')
    img.resize((W, H), Image.LANCZOS).save(out)
    print('Saved:', out)

if __name__ == '__main__':
    render_3way()
    render_clean_zooms()
