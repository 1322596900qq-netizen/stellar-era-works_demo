import json
import math
import os
import sys
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection, LineCollection
from matplotlib.patches import Circle, Rectangle, Polygon as MplPolygon

sys.path.insert(0, 'artifacts/file_generation/ttl=63d/intermediate')
from render_v477_dedup import (
    FP, FP_BOLD, LAYER_COLORS, LAYER_EDGE,
    build_ribbon_polys, render_terrain, draw_city_base, draw_transport_1to1, add_scale_bar
)


def draw_v478_extras(ax, d, is_zoom=False, bbox=None):
    # 1. Draw R=18m curved turning fillets at each Diamond IC terminal
    for ic in d.get('hwIcs', []):
        if bbox:
            x0, x1, y0, y1 = bbox
            if ic['x'] < x0 - 220 or ic['x'] > x1 + 220 or ic['y'] < y0 - 220 or ic['y'] > y1 + 220:
                continue
        for fl in ic.get('fillets', []):
            fpts = fl['pts']
            flays = [p.get('layer', 0) for p in fpts]
            by_l, ed_l = build_ribbon_polys(fpts, flays, fl.get('w', 4.6) * 0.5)
            for lay in (0, 1, 2):
                if by_l[lay]:
                    z_r = 6.55 if lay == 0 else (9.55 if lay == 1 else 10.90)
                    ax.add_collection(PolyCollection(by_l[lay], facecolors=LAYER_COLORS[lay], edgecolors='none', alpha=0.96, zorder=z_r))
                    ax.add_collection(LineCollection(ed_l[lay], colors=LAYER_EDGE[lay], linewidths=0.6 if is_zoom else 0.28, alpha=0.94, zorder=z_r + 0.04))

    # 2. Draw L2 Secondary Arterial Overpass Bridges (二级主干道跨高速桥) cleanly ABOVE L0 ground highway!
    for ov in d.get('arterialOverpasses', []):
        if bbox:
            x0, x1, y0, y1 = bbox
            if ov['x'] < x0 - 160 or ov['x'] > x1 + 160 or ov['y'] < y0 - 160 or ov['y'] > y1 + 160:
                continue
        pts = ov['pts']
        lays = ov['layer']
        by_l, ed_l = build_ribbon_polys(pts, lays, ov.get('w', 10.6) * 0.5)
        for lay in (0, 1, 2):
            if by_l[lay]:
                z_b = 7.2 if lay == 0 else (10.2 if lay == 1 else 11.45)
                if lay >= 1 and is_zoom:
                    sh = [[(x + 2.2, y - 2.2) for (x, y) in q] for q in by_l[lay]]
                    ax.add_collection(PolyCollection(sh, facecolors='#000000', edgecolors='none', alpha=0.22, zorder=z_b - 0.08))
                deck_col = '#64748b' if lay == 0 else ('#475569' if lay == 1 else '#334155')
                rail_col = '#1e293b' if lay < 2 else '#f8fafc'
                ax.add_collection(PolyCollection(by_l[lay], facecolors=deck_col, edgecolors='none', alpha=0.98, zorder=z_b))
                ax.add_collection(LineCollection(ed_l[lay], colors=rail_col, linewidths=1.3 if (lay == 2 and is_zoom) else (0.7 if is_zoom else 0.4), alpha=0.98, zorder=z_b + 0.05))
        if is_zoom:
            cl = [[(pts[i]['x'], pts[i]['y']), (pts[i + 1]['x'], pts[i + 1]['y'])] for i in range(len(pts) - 1)]
            ax.add_collection(LineCollection(cl, colors='#fde047', linewidths=0.9, linestyles=(0, (5, 4)), alpha=0.9, zorder=11.55))


def main():
    with open('/tmp/v478_ic_overpass_snap.json') as f:
        d = json.load(f)
    half, st = d['half'], d['stats']
    ics = d['hwIcs']

    # Friendly names for the 6 demand-weighted V4.7.8 ICs
    ic_names = [
        'IC#0 城南火车站枢纽互通 (城区高架)',
        'IC#1 西北高密区互通 (城区高架)',
        'IC#2 东北片区互通 (城区高架)',
        'IC#3 城东高密区/东站互通 (城区高架)',
        'IC#4 东北郊跨高速桥互通 (主干道上跨)',
        'IC#5 东南郊跨高速桥互通 (主干道上跨)',
    ]

    # --- 1. Full-City V4.7.8 Verification Map ---
    fig, ax = plt.subplots(figsize=(12.2, 11.6), dpi=140)
    fig.patch.set_facecolor('#f6f2e9')
    ax.set_facecolor('#f6f2e9')
    render_terrain(ax, d['terr'], half)
    draw_city_base(ax, d, is_zoom=False)
    draw_transport_1to1(ax, d, is_zoom=False)
    draw_v478_extras(ax, d, is_zoom=False)

    label_offsets = [
        (-420, -440),  # IC#0 south hub
        (-420, 420),   # IC#1 NW
        (460, -340),   # IC#2 NE
        (460, -280),   # IC#3 East CBD
        (-520, 180),   # IC#4 NE suburb overpass
        (-180, 420),   # IC#5 SE suburb overpass
    ]
    for i, ic in enumerate(ics):
        col = '#0f766e' if ic.get('isOverpassStyle') else '#15803d'
        ax.add_patch(Circle((ic['x'], ic['y']), 400, facecolor='none', edgecolor=col, linewidth=1.6, alpha=0.85, zorder=16))
        ax.scatter([ic['x']], [ic['y']], s=60, c=col, edgecolors='#ffffff', linewidths=1.3, zorder=17)
        dx, dy = label_offsets[i] if i < len(label_offsets) else (0, 320)
        tag = f"IC#{i} {'[主干道跨桥]' if ic.get('isOverpassStyle') else '[高架菱形]'}\n400m内 {ic['bldg400']}栋"
        ax.annotate(
            tag, xy=(ic['x'], ic['y']), xytext=(ic['x'] + dx, ic['y'] + dy),
            fontproperties=FP_BOLD, fontsize=7.6, color='#ffffff', ha='center', va='center',
            bbox=dict(boxstyle='round,pad=0.24', fc=col, ec='#ffffff', lw=0.85, alpha=0.96),
            arrowprops=dict(arrowstyle='->', color=col, lw=1.2), zorder=18
        )

    ax.set_xlim(-half, half)
    ax.set_ylim(-half, half)
    ax.set_aspect('equal')
    ax.set_xticks([])
    ax.set_yticks([])
    for sp in ax.spines.values():
        sp.set_edgecolor('#8c826d')
        sp.set_linewidth(1.2)
    add_scale_bar(ax, -half, half, -half, half, bar_len=1000)

    # Compact legend
    bx, by, bw, bh = -half + 90, -half + 90, 3150, 920
    ax.add_patch(Rectangle((bx, by), bw, bh, facecolor='#ffffff', edgecolor='#64748b', linewidth=0.9, alpha=0.95, zorder=20))
    items_leg = [
        (LAYER_COLORS[2], "L2 城区高速高架（主干道桥下直穿）"),
        (LAYER_COLORS[0], "L0 郊区地面高速（低密外环降本）"),
        (LAYER_COLORS[1], "L1 1:15 渐变菱形上下匝道 + R=18m 圆角"),
        ('#334155', "L2 二级主干道跨高速桥（郊区主干道上跨地面高速）"),
    ]
    for idx, (col, txt) in enumerate(items_leg):
        ry = by + bh - 170 - idx * 205
        ax.add_patch(Rectangle((bx + 90, ry - 48), 180, 96, facecolor=col, edgecolor='#0f172a', linewidth=0.7, zorder=20.5))
        ax.text(bx + 320, ry, txt, fontproperties=FP_BOLD, fontsize=7.8, color='#0f172a', va='center', ha='left', zorder=20.5)

    fig.suptitle("V4.7.8 全城总览 · 人口需求加权选址 + 菱形圆角直插主干道 + 郊区主干道跨高速桥",
                 fontproperties=FP_BOLD, fontsize=13.5, color='#0f172a', y=0.975)
    sub = (f"demoPenalty 3.5→2.4  |  城东盲区 1973m→386m · 城南火车站 1709m→235m  |  "
           f"老城 0 拆迁 · 0 重影 · IC 0 碰撞 · 2座二级主干道跨高速桥")
    fig.text(0.5, 0.943, sub, fontproperties=FP, fontsize=9.2, color='#334155', ha='center')
    plt.subplots_adjust(left=0.02, right=0.98, top=0.92, bottom=0.02)
    out_full = 'artifacts/file_generation/ttl=63d/output/Inland_V4.7.8_FullCity.jpg'
    fig.savefig(out_full, dpi=135, pil_kwargs={'quality': 82, 'optimize': True})
    plt.close(fig)

    # --- 2. 2x3 Close-Up Audit Image Table of ALL 6 V4.7.8 ICs ---
    fig2, axes = plt.subplots(2, 3, figsize=(18.6, 12.6), dpi=140)
    fig2.patch.set_facecolor('#f8fafc')
    zoom_r = 215
    for idx, (ax_i, ic) in enumerate(zip(axes.flat, ics)):
        cx, cy = ic['x'], ic['y']
        x0, x1, y0, y1 = cx - zoom_r, cx + zoom_r, cy - zoom_r, cy + zoom_r
        ax_i.set_facecolor('#f6f2e9')
        render_terrain(ax_i, d['terr'], half)
        draw_city_base(ax_i, d, is_zoom=True)
        draw_transport_1to1(ax_i, d, is_zoom=True, bbox=(x0, x1, y0, y1))
        draw_v478_extras(ax_i, d, is_zoom=True, bbox=(x0, x1, y0, y1))
        for t_obj in list(ax_i.texts):
            if '平行辅路' in t_obj.get_text():
                t_obj.remove()

        ax_i.set_xlim(x0, x1)
        ax_i.set_ylim(y0, y1)
        ax_i.set_aspect('equal')
        ax_i.set_xticks([])
        ax_i.set_yticks([])
        for sp in ax_i.spines.values():
            sp.set_edgecolor('#475569')
            sp.set_linewidth(1.4)
        add_scale_bar(ax_i, x0, x1, y0, y1, bar_len=100)

        is_ov = ic.get('isOverpassStyle', False)
        badge_bg = '#0f766e' if is_ov else '#15803d'
        badge_txt = (f"L0地面高速 + L2主干道跨高速桥  |  400m内 {ic['bldg400']}栋"
                     if is_ov else
                     f"L2城区高架 + L0主干道菱形圆角  |  400m内 {ic['bldg400']}栋")
        ax_i.text(
            x0 + 10, y1 - 10, badge_txt,
            fontproperties=FP_BOLD, fontsize=7.6, color='#ffffff', ha='left', va='top',
            bbox=dict(boxstyle='round,pad=0.25', fc=badge_bg, ec='#ffffff', lw=0.8, alpha=0.95),
            zorder=20
        )
        title = ic_names[idx] if idx < len(ic_names) else f"IC#{idx}"
        ax_i.set_title(f"{title} ({int(cx)}, {int(cy)})", fontproperties=FP_BOLD, fontsize=9.5, color='#0f172a', pad=8)

    fig2.suptitle("V4.7.8 全部 6 座上下高速（IC）1:1 特写审核图片表格（无断头辅路 · 带转弯圆角 · 郊区建跨高速桥）",
                  fontproperties=FP_BOLD, fontsize=14.8, color='#0f172a', y=0.975)
    sub2 = ("前4格：城区高密区 L2高架高速 + 4条菱形匝道带R=18m圆角直插地面主干道  |  后2格：郊区 L0地面高速 + 深灰L2二级主干道跨高速桥")
    fig2.text(0.5, 0.944, sub2, fontproperties=FP, fontsize=9.8, color='#334155', ha='center')
    plt.subplots_adjust(left=0.02, right=0.98, top=0.91, bottom=0.02, wspace=0.06, hspace=0.11)
    out_table = 'artifacts/file_generation/ttl=63d/output/V4.7.8_IC_Overpass_Audit_Table.png'
    fig2.savefig(out_table, dpi=140)
    plt.close(fig2)
    print('SAVED:', out_full, os.path.getsize(out_full), 'SAVED:', out_table, os.path.getsize(out_table))


if __name__ == '__main__':
    main()
