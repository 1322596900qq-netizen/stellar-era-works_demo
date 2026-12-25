import json, math, os, sys
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import LineCollection, PolyCollection
from matplotlib.patches import Circle, Rectangle

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from render_v477_dedup import (
    FP, FP_BOLD, LAYER_COLORS,
    render_terrain, draw_transport_1to1, add_scale_bar
)
from render_v478_ic_overpass import draw_v478_extras

def poly_pts(p):
    pts = p.get('pts') or p.get('points') or [] if isinstance(p, dict) else p
    return [(q['x'], q['y']) if isinstance(q, dict) else (q[0], q[1]) for q in pts]

def total_km(segs):
    return sum(
        math.hypot(pts[i+1][0]-pts[i][0], pts[i+1][1]-pts[i][1])
        for pts in segs for i in range(len(pts)-1)
    ) / 1000.0

def render_fullcity(d, out_path, med_major_fill='#f97316', med_major_edge='#9a3412',
                    med_color_label='橘色', subtitle_tag='橘色历史二级主干'):
    half = d['half']
    ics = d['hwIcs']

    art_lines = [poly_pts(r) for r in d.get('artR', []) if len(r) >= 2]
    sec_lines = [poly_pts(r) for r in d.get('secR', []) if len(r) >= 2]
    maj_lines = [poly_pts(r) for r in d.get('majR', []) if len(r) >= 2]

    med_major = [poly_pts(s) for s in d['medRTyped'] if s['tier'] == 'major']
    med_art   = [poly_pts(s) for s in d['medRTyped'] if s['tier'] == 'arterial']
    med_minor = [poly_pts(s) for s in d['medRTyped'] if s['tier'] == 'minor']

    med_polys = [[(p['x'], p['y']) for p in b] for b in d['medB'] if len(b) >= 3]
    mod_polys = [[(p['x'], p['y']) for p in b.get('p', [])] for b in d['modB'] if len(b.get('p', [])) >= 3]

    fig, ax = plt.subplots(figsize=(12.6, 12.2), dpi=150)
    fig.patch.set_facecolor('#f6f2e9')
    ax.set_facecolor('#f6f2e9')

    render_terrain(ax, d['terr'], half)
    if med_polys:
        ax.add_collection(PolyCollection(med_polys, facecolors='#d89578', edgecolors='none', alpha=0.21, zorder=3.2))
    if mod_polys:
        ax.add_collection(PolyCollection(mod_polys, facecolors='#96a3b3', edgecolors='none', alpha=0.18, zorder=3.3))

    # Local streets
    ax.add_collection(LineCollection(art_lines, colors='#7c8a99', linewidths=0.52, alpha=0.42, zorder=4.4))
    ax.add_collection(LineCollection(med_minor, colors='#9a8976', linewidths=0.45, alpha=0.48, zorder=4.45))

    # Secondary collectors (modern secR + medieval arterial)
    ax.add_collection(LineCollection(sec_lines, colors='#854d0e', linewidths=1.35, alpha=0.72, zorder=4.85))
    ax.add_collection(LineCollection(sec_lines, colors='#e4be86', linewidths=0.82, alpha=0.92, zorder=4.90))
    ax.add_collection(LineCollection(med_art, colors='#8a5a32', linewidths=1.25, alpha=0.78, zorder=4.92))
    ax.add_collection(LineCollection(med_art, colors='#d9a773', linewidths=0.75, alpha=0.92, zorder=4.94))

    # Modern Tier-2 primary arterial (golden yellow)
    ax.add_collection(LineCollection(maj_lines, colors='#92400e', linewidths=2.15, alpha=0.92, zorder=5.1))
    ax.add_collection(LineCollection(maj_lines, colors='#f5b841', linewidths=1.32, alpha=0.99, zorder=5.15))

    # Historic/Medieval special Tier-2 primary arterial (tangerine orange or red)
    ax.add_collection(LineCollection(med_major, colors=med_major_edge, linewidths=2.25, alpha=0.90, zorder=5.25))
    ax.add_collection(LineCollection(med_major, colors=med_major_fill, linewidths=1.40, alpha=1.0, zorder=5.30))

    draw_transport_1to1(ax, d, is_zoom=False)
    draw_v478_extras(ax, d, is_zoom=False)

    for ic in ics:
        ax.add_patch(Circle((ic['x'], ic['y']), 360, facecolor='none', edgecolor='#15803d', linewidth=1.25, ls='--', alpha=0.72, zorder=16))
        ax.scatter([ic['x']], [ic['y']], s=46, c='#15803d', edgecolors='#ffffff', linewidths=1.1, zorder=17)

    ax.set_xlim(-half, half)
    ax.set_ylim(-half, half)
    ax.set_aspect('equal')
    ax.set_xticks([])
    ax.set_yticks([])
    for sp in ax.spines.values():
        sp.set_edgecolor('#8c826d')
        sp.set_linewidth(1.2)
    add_scale_bar(ax, -half, half, -half, half, bar_len=1000)

    bx, by, bw, bh = -half + 90, -half + 90, 3420, 1280
    ax.add_patch(Rectangle((bx, by), bw, bh, facecolor='#ffffff', edgecolor='#64748b', linewidth=0.9, alpha=0.94, zorder=20))
    items_leg = [
        (LAYER_COLORS[2], "一级高速 L2 高架（蓝带 · 4座核心IC + 5座三向对外立交）"),
        (LAYER_COLORS[0], "一级高速 L0 地面（绿带 · 郊区外环）"),
        (med_major_fill, f"中世纪特殊二级主干道 + 双环（{med_color_label} · 有机曲折 · {len(med_major)}段 / {total_km(med_major):.2f}km）"),
        ('#f5b841', f"现代二级主干道 majR（金黄 · 张量场平滑 · {len(maj_lines)}段 / {total_km(maj_lines):.2f}km）"),
        ('#e4be86', f"二级次干道 secR + 老城次干 arterial（浅棕 · {len(sec_lines)}条 / {total_km(sec_lines):.2f}km）"),
        ('#7c8a99', "三/四级支路 & 老城巷道 minor（灰细线） · 建筑极淡底色（alpha ~0.2）"),
    ]
    for idx, (col, txt) in enumerate(items_leg):
        ry = by + bh - 135 - idx * 198
        ax.add_patch(Rectangle((bx + 85, ry - 44), 170, 88, facecolor=col, edgecolor='#0f172a', linewidth=0.65, zorder=20.5))
        ax.text(bx + 305, ry, txt, fontproperties=FP_BOLD, fontsize=7.3, color='#0f172a', va='center', ha='left', zorder=20.5)

    fig.suptitle(f"V4.7.17 全城完整路网总览（含地形 + 极淡建筑 + {subtitle_tag}）",
                 fontproperties=FP_BOLD, fontsize=13.5, color='#0f172a', y=0.975)
    sub = (f"中世纪特殊二级主干 {total_km(med_major):.2f}km (双环 · 有机历史线形)  |  "
           f"现代二级主干 {total_km(maj_lines):.2f}km  |  二级次干 {len(sec_lines)}条 ({total_km(sec_lines):.2f}km)  |  4座IC 0.00m对准")
    fig.text(0.5, 0.944, sub, fontproperties=FP, fontsize=9.0, color='#334155', ha='center')
    plt.subplots_adjust(left=0.02, right=0.98, top=0.92, bottom=0.02)
    plt.savefig(out_path, dpi=150, facecolor=fig.get_facecolor())
    plt.close(fig)

if __name__ == '__main__':
    with open('/tmp/v4717_with_medieval_tier2.json') as f:
        d = json.load(f)
    # Upgrade metadata tags cleanly: medieval major = historic_primary_arterial
    for item in d['medRTyped']:
        if item['tier'] == 'major':
            item['historicTier'] = 'historic_primary_arterial'
            item['origin'] = 'medieval_organic'
        elif item['tier'] == 'arterial':
            item['historicTier'] = 'historic_secondary_collector'
            item['origin'] = 'medieval_organic'
        else:
            item['historicTier'] = 'historic_local'
            item['origin'] = 'medieval_organic'
    d['roadHierarchySpec'] = {
        'medieval_major': 'special_tier2_primary_arterial (organic winding Voronoi + routeCrossMajor double ring)',
        'medieval_arterial': 'tier2_secondary_collector',
        'medieval_minor': 'tier3_local_alley',
        'modern_majR': 'tier2_primary_arterial (tensor-field smooth)',
        'modern_secR': 'tier2_secondary_collector',
        'modern_artR': 'tier3_4_local_street',
    }
    with open('/tmp/v4717_with_medieval_tier2.json', 'w') as f:
        json.dump(d, f)

    out_orange = 'artifacts/file_generation/ttl=63d/output/V4.7.17_Terrain_PaleBldg_OrangeMedieval_FullCity.jpg'
    render_fullcity(d, out_orange, med_major_fill='#f97316', med_major_edge='#9a3412',
                    med_color_label='橘色', subtitle_tag='橘色中世纪特殊二级主干')
    print('Saved', out_orange)
