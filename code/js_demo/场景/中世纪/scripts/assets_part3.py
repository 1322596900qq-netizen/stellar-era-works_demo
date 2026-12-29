# -*- coding: utf-8 -*-
"""
assets_part3.py — Medieval Era 1 Sculta Definitions (Part 3: 13 Assets)
- Civic, Faith & Military (8): civ_tavern_inn, civ_trading_post, civ_manor_hall, civ_monastery_school,
                               civ_parish_church, civ_apothecary, mil_frontier_outpost, mil_stone_keep
- Static Entities & Props (5): ent_trade_wagon, ent_oxcart_barrow, ent_medieval_cog,
                               ent_livestock_herd, ent_ore_quarry_nodes
"""
import math
from sculta_kit import ScultaBuilder, f


def build_civ_tavern_inn():
    b = ScultaBuilder("tavern", "Medieval Half-Timber Tavern & Inn (e1_ferment, ~12.4m x 10.2m x 9.3m)")
    b.ground_pad(12.2, 10.0, 0.18, mat="stone_cobble", curb_mat="stone_trim")
    # Main stone ground floor + broad jettied 2F Fachwerk hall
    b.add_box(8.2, 5.6, 2.85, x=-0.6, y=1.1, z0=0.18, mat="stone_ashlar", grp="f1")
    b.jetty_corbels(8.2, 5.6, x=-0.6, y=1.1, z_top=3.03, count_x=6)
    b.half_timber_story(8.8, 6.2, 2.75, x=-0.6, y=1.1, z0=3.03, wall_mat="plaster_warm",
                        timber_mat="timber_dark", bays_x=4, bays_y=3, grp="f2")
    b.gable_roof(8.8, 6.2, 3.25, x=-0.6, y=1.1, z0=5.78, axis="x", overhang=0.55,
                 roof_mat="roof_terracotta", gable_mat="plaster_warm", grp="roof")
    # Front protruding gable cross-wing bay + warm tavern windows
    b.half_timber_story(3.6, 2.2, 2.75, x=-2.2, y=-2.4, z0=3.03, wall_mat="plaster_cream",
                        bays_x=2, bays_y=1, with_braces=True, with_mid_rail=False, grp="wing")
    b.gable_roof(3.6, 2.2, 2.15, x=-2.2, y=-2.4, z0=5.78, axis="y", overhang=0.38,
                 roof_mat="roof_terra_deep", gable_mat="plaster_cream", grp="wing")
    b.add_inst(f"box(0.22, 0.22, 2.85, z0=0.18) | {b.m('timber_dark')}", [(-3.7, -3.2, 0), (-0.7, -3.2, 0)], grp="porch", tag="tp")
    b.medieval_door(-2.2, -1.70, 0.24, face="-y", w=1.40, h=2.25, with_canopy=False)
    # Wrought-iron hanging tavern tankard sign!
    b.add_box(0.10, 1.45, 0.10, x=0.4, y=-2.45, z0=3.15, mat="iron_forged", grp="sign")
    b.add_box(0.08, 0.92, 0.78, x=0.4, y=-2.85, z0=2.30, mat="cloth_gold", grp="sign_swing")
    # Warm inviting glowing windows & tall stone fireplace chimney
    for wx in (0.6, 2.4):
        b.medieval_window(wx, -1.70, 1.25, face="-y", w=1.10, h=1.08)
        b.medieval_window(wx, -2.00, 3.85, face="-y", w=1.05, h=1.18, shutters=True, shutter_mat="cloth_red")
    b.medieval_window(-2.2, -3.50, 3.85, face="-y", w=1.15, h=1.18, shutters=True, shutter_mat="cloth_red")
    b.dormer(1.6, -0.75, 6.20, face="-y", w=1.45, d=1.55, h=1.15, roof_h=0.80)
    b.stone_chimney(3.6, 2.2, 0.18, h=8.8, w=1.15, d=1.10, mat="stone_ashlar", grp="chimney")
    # Outdoor beer-garden wooden tables, benches & stacked ale casks!
    for tx in (0.6, 3.6):
        b.add_box(1.9, 0.85, 0.76, x=tx, y=-3.6, z0=0.18, mat="wood_plank", grp="tables")
        b.add_box(1.9, 0.34, 0.44, x=tx, y=-2.9, z0=0.18, mat="wood_oak", grp="tables")
        b.add_box(1.9, 0.34, 0.44, x=tx, y=-4.3, z0=0.18, mat="wood_oak", grp="tables")
    b.barrel(-4.8, -2.6, 0.18, r=0.42, h=1.0)
    b.barrel(-4.8, -1.6, 0.18, r=0.42, h=1.0)
    return b.build()


def build_civ_trading_post():
    b = ScultaBuilder("trading", "Medieval Market Hall & Trading Post (e1_regime, ~14.2m x 11.2m x 8.9m)")
    b.ground_pad(14.0, 11.0, 0.18, mat="stone_cobble", curb_mat="stone_trim")
    # Classic European open-ground-arcade Market Hall with upper guild exchange chamber!
    col_pts = [(cx, cy, 0.18) for cx in (-4.2, -1.4, 1.4, 4.2) for cy in (-1.2, 3.2)]
    b.add_inst(f"box(0.45, 0.45, 3.05, z0=0) | {b.m('stone_ashlar')}", col_pts, grp="arcade", tag="ac")
    b.add_box(9.0, 4.9, 0.35, x=0, y=1.0, z0=3.05, mat="stone_trim", grp="arcade")
    b.half_timber_story(9.2, 5.1, 2.65, x=0, y=1.0, z0=3.40, wall_mat="plaster_cream", bays_x=5, bays_y=2, grp="chamber")
    b.hip_roof(9.2, 5.1, 2.85, x=0, y=1.0, z0=6.05, overhang=0.52, roof_mat="roof_terracotta", grp="roof")
    # Roof bell cupola
    b.add_cyl(0.62, 1.05, x=0, y=1.0, z0=8.60, segs=8, mat="wood_oak", grp="cupola")
    b.add_cone(0.80, 0.06, 1.05, x=0, y=1.0, z0=9.60, segs=8, mat="roof_slate", grp="cupola")
    for wx in (-3.0, -1.0, 1.0, 3.0):
        b.medieval_window(wx, -1.55, 4.25, face="-y", w=0.95, h=1.12, shutters=True, shutter_mat="cloth_blue")
    # Twin colorful striped market stalls flanking the front plaza
    for sx, cmat in [(-4.2, "cloth_red"), (4.2, "cloth_blue")]:
        b.market_awning(sx, -2.6, 2.25, w=3.2, d=1.9, mat_a=cmat, mat_b="canvas_cream", face="-y", grp="stalls")
        b.add_box(2.9, 0.90, 0.90, x=sx, y=-3.7, z0=0.18, mat="wood_plank", grp="stalls")
    # Central trade weighing scale beam + goods crates, sacks & heraldic banners
    b.add_box(0.24, 0.24, 2.45, x=0, y=-3.2, z0=0.18, mat="timber_dark", grp="props")
    b.add_box(1.85, 0.14, 0.14, x=0, y=-3.2, z0=2.45, mat="iron_forged", grp="props")
    b.crate_stack(-1.6, 0.8, 0.18)
    b.sack_pile(1.6, 0.8, 0.18)
    b.banner_pole(-6.2, -4.4, 0.18, h=4.8, color_mat="cloth_red", grp="flags")
    b.banner_pole(6.2, -4.4, 0.18, h=4.8, color_mat="cloth_blue", grp="flags")
    return b.build()


def build_civ_manor_hall():
    b = ScultaBuilder("manor_hall", "Lord's Manor Hall & Medieval Town Hall (e1_regime, ~16.2m x 12.4m x 15.6m)")
    b.ground_pad(16.0, 12.2, 0.22, mat="stone_cobble", curb_mat="stone_trim")
    # Raised grand ashlar stone podium + symmetrical double external stone staircase
    b.add_box(12.2, 7.2, 1.45, x=0, y=0.8, z0=0.22, mat="stone_ashlar", grp="podium")
    b.add_box(4.8, 2.2, 1.45, x=0, y=-3.8, z0=0.22, mat="stone_trim", grp="stairs")
    for i in range(4):
        b.add_box(2.2, 1.35, 0.34, x=-3.1 - i * 0.42, y=-3.8, z0=1.22 - i * 0.34, mat="stone_trim", grp="stairs")
        b.add_box(2.2, 1.35, 0.34, x=3.1 + i * 0.42, y=-3.8, z0=1.22 - i * 0.34, mat="stone_trim", grp="stairs")
    # Grand stone first hall + overhanging Fachwerk council story
    b.add_box(11.6, 6.6, 3.25, x=0, y=0.8, z0=1.67, mat="stone_ashlar", grp="hall")
    b.jetty_corbels(11.6, 6.6, x=0, y=0.8, z_top=4.92, count_x=8)
    b.half_timber_story(12.2, 7.2, 2.85, x=0, y=0.8, z0=4.92, wall_mat="plaster_cream",
                        timber_mat="timber_dark", bays_x=6, bays_y=3, grp="council")
    # Steep terracotta hipped roof + central projecting entrance gable + towering octagonal clock/belfry spire!
    b.hip_roof(12.2, 7.2, 3.55, x=0, y=0.8, z0=7.77, overhang=0.55, roof_mat="roof_terracotta", grp="roof")
    b.gable_roof(4.2, 3.6, 2.65, x=0, y=-2.0, z0=7.77, axis="y", overhang=0.40,
                 roof_mat="roof_terra_deep", gable_mat="plaster_cream", grp="roof")
    # Central ornate octagonal belfry spire rising to 15.6m
    b.add_cyl(1.45, 2.45, x=0, y=0.8, z0=10.65, segs=8, mat="wood_oak", grp="belfry")
    b.add_cyl(1.15, 0.95, x=0, y=0.8, z0=13.10, segs=8, mat="timber_dark", grp="belfry")
    b.add_cone(1.62, 0.08, 2.65, x=0, y=0.8, z0=13.85, segs=8, mat="roof_slate", grp="belfry")
    b.add_cyl(0.06, 1.15, x=0, y=0.8, z0=16.35, segs=8, mat="gold_ingot", grp="belfry")
    # Grand portal, arched council windows & royal lord banners
    b.medieval_door(0, -2.50, 1.67, face="-y", w=1.85, h=2.65, with_canopy=False)
    for wx in (-4.2, -2.2, 2.2, 4.2):
        b.medieval_window(wx, -2.50, 2.65, face="-y", w=1.08, h=1.35)
        b.medieval_window(wx, -2.80, 5.75, face="-y", w=1.08, h=1.25, shutters=True, shutter_mat="cloth_red")
    b.medieval_window(0, -2.80, 5.75, face="-y", w=1.45, h=1.40)
    b.banner_pole(-6.6, -4.8, 0.22, h=5.6, color_mat="cloth_red", grp="flags")
    b.banner_pole(6.6, -4.8, 0.22, h=5.6, color_mat="cloth_red", grp="flags")
    return b.build()


def build_civ_monastery_school():
    b = ScultaBuilder("school", "Medieval Monastery School & Scriptorium (Unlocks Theory Science Track, ~15.2m x 12.2m x 14.0m)")
    b.ground_pad(15.0, 12.0, 0.18, mat="stone_cobble", curb_mat="stone_trim")
    # Main ashlar stone library & lecture hall (+Y wing)
    b.add_box(11.6, 5.0, 4.45, x=0.4, y=2.6, z0=0.18, mat="stone_ashlar", grp="hall")
    b.gable_roof(11.6, 5.0, 3.15, x=0.4, y=2.6, z0=4.63, axis="x", overhang=0.45,
                 roof_mat="roof_slate", gable_mat="stone_ashlar", grp="roof")
    # Perpendicular Scriptorium cloister wing (-X) & stone arched cloister walk around lush garden quad!
    b.add_box(4.2, 6.2, 3.65, x=-4.4, y=-1.6, z0=0.18, mat="stone_ashlar", grp="wing")
    b.gable_roof(4.2, 6.2, 2.45, x=-4.4, y=-1.6, z0=3.83, axis="y", overhang=0.40,
                 roof_mat="roof_slate", gable_mat="stone_ashlar", grp="wing")
    # Tall scholarly bell & astronomy clock tower at NW junction (14.0m)
    b.add_box(3.4, 3.4, 9.65, x=-4.4, y=2.6, z0=0.18, mat="stone_ashlar", grp="bell_tower")
    b.add_box(3.7, 3.7, 0.30, x=-4.4, y=2.6, z0=9.75, mat="stone_trim", grp="bell_tower")
    b.raw(f'school_spire = cone(2.68, 0.08, 3.95, segs=4, z0=10.05) | rot(0, 0, 45) | move(-4.4, 2.6, 0) | {b.m("roof_slate")} | {b.g("bell_tower")}')
    b.add_cyl(0.68, 0.18, x=-4.4, y=0.86, z0=8.20, segs=12, axis="y", mat="cloth_gold", grp="bell_tower")
    # Cloister grass quadrangle with central stone fountain & study benches
    b.add_box(6.6, 5.4, 0.14, x=2.2, y=-2.6, z0=0.18, mat="grass_yard", grp="quad")
    b.add_cyl(1.15, 0.58, x=2.2, y=-2.6, z0=0.32, segs=10, mat="stone_trim", grp="quad")
    b.add_cyl(0.92, 0.25, x=2.2, y=-2.6, z0=0.72, segs=10, mat="water_pond", grp="quad")
    b.add_cyl(0.22, 1.05, x=2.2, y=-2.6, z0=0.32, segs=8, mat="stone_trim", grp="quad")
    # Cloister arcade columns along south side of main hall
    b.add_inst(f"cyl(0.18, 2.75, segs=8, z0=0.18) | {b.m('stone_trim')}",
               [(-1.6, -0.5, 0), (0.2, -0.5, 0), (2.0, -0.5, 0), (3.8, -0.5, 0), (5.6, -0.5, 0)], grp="cloister", tag="cl")
    b.shed_roof(7.8, 1.4, 0.65, x=2.0, y=-0.3, z_low=2.75, slope_dir="-y", roof_mat="roof_slate", grp="cloister", thick=0.16)
    # Tall gothic scholar windows & blue academic banners
    for wx in (-0.8, 1.4, 3.6):
        b.medieval_window(wx, 0.10, 1.55, face="-y", w=1.05, h=1.85, warm=True)
    b.medieval_door(-4.4, -4.70, 0.22, face="-y", w=1.45, h=2.35, with_canopy=True, roof_mat="roof_slate")
    b.banner_pole(6.4, -4.8, 0.18, h=5.0, color_mat="cloth_blue", grp="flags")
    return b.build()


def build_civ_parish_church():
    b = ScultaBuilder("church", "Medieval Village Stone Parish Church (Manor Lords / Foundation Icon, ~14.4m x 10.6m x 18.6m)")
    b.ground_pad(14.2, 10.4, 0.18, mat="grass_yard")
    b.add_box(2.4, 4.6, 0.10, x=0, y=-3.2, z0=0.18, mat="stone_cobble", grp="base")
    # Stone nave body + polygonal chancel apse at rear (+Y)
    b.add_box(6.8, 8.8, 5.20, x=0, y=0.6, z0=0.18, mat="stone_ashlar", grp="nave")
    b.gable_roof(6.8, 8.8, 3.65, x=0, y=0.6, z0=5.38, axis="y", overhang=0.45,
                 roof_mat="roof_terracotta", gable_mat="stone_ashlar", grp="roof")
    # External stone wall buttresses along nave sides
    butt_pts = [(sx * 3.55, by, 0.18) for sx in (-1, 1) for by in (-2.4, 0.4, 3.2)]
    b.add_inst(f"box(0.55, 0.65, 4.45, z0=0) | {b.m('stone_trim')}", butt_pts, grp="nave", tag="bt")
    # Chancel apse at +Y
    b.add_cyl(2.65, 4.55, x=0, y=5.0, z0=0.18, segs=6, mat="stone_ashlar", grp="apse")
    b.add_cone(2.95, 0.12, 2.85, x=0, y=5.0, z0=4.73, segs=6, mat="roof_terracotta", grp="apse")
    # Towering square stone Bell Tower on front (-Y) rising to 18.6m with aligned 4-sided pyramid spire & cross!
    b.add_box(3.8, 3.8, 11.4, x=0, y=-2.8, z0=0.18, mat="stone_ashlar", grp="bell_tower")
    b.add_box(4.1, 4.1, 0.34, x=0, y=-2.8, z0=6.40, mat="stone_trim", grp="bell_tower")
    b.add_box(4.1, 4.1, 0.36, x=0, y=-2.8, z0=11.45, mat="stone_trim", grp="bell_tower")
    b.raw(f'church_spire = cone(2.98, 0.10, 5.65, segs=4, z0=11.80) | rot(0, 0, 45) | move(0, -2.8, 0) | {b.m("roof_slate")} | {b.g("bell_tower")}')
    # Golden spire cross finial
    b.add_cyl(0.06, 1.35, x=0, y=-2.8, z0=17.25, segs=6, mat="gold_ingot", grp="bell_tower")
    b.add_box(0.78, 0.09, 0.09, x=0, y=-2.8, z0=18.10, mat="gold_ingot", grp="bell_tower")
    # Belfry louvers + arched rose window + grand oak church portal
    b.medieval_door(0, -4.70, 0.24, face="-y", w=1.65, h=2.65, with_canopy=False)
    b.add_cyl(0.72, 0.22, x=0, y=-4.72, z0=4.65, segs=12, axis="y", mat="window_warm", grp="wins")
    b.medieval_window(0, -4.70, 8.85, face="-y", w=1.05, h=1.65, warm=False)
    for wy in (-0.8, 2.0):
        b.medieval_window(-3.40, wy, 2.05, face="-x", w=0.95, h=2.05)
        b.medieval_window(3.40, wy, 2.05, face="+x", w=0.95, h=2.05)
    # Low perimeter churchyard stone walls
    b.add_box(4.8, 0.36, 0.92, x=-4.4, y=-4.9, z0=0.18, mat="stone_ashlar", grp="yard_wall")
    b.add_box(4.8, 0.36, 0.92, x=4.4, y=-4.9, z0=0.18, mat="stone_ashlar", grp="yard_wall")
    b.add_box(0.36, 9.6, 0.92, x=-6.7, y=0.0, z0=0.18, mat="stone_ashlar", grp="yard_wall")
    b.add_box(0.36, 9.6, 0.92, x=6.7, y=0.0, z0=0.18, mat="stone_ashlar", grp="yard_wall")
    return b.build()


def build_civ_apothecary():
    b = ScultaBuilder("apothecary", "Medieval Herbalist & Apothecary Healer's Hut (Farthest Frontier Style, ~10.2m x 8.4m x 7.1m)")
    b.ground_pad(10.0, 8.2, 0.16, mat="grass_yard")
    b.add_box(2.2, 3.0, 0.08, x=-1.0, y=-2.5, z0=0.16, mat="stone_cobble", grp="base")
    # Charming stone-ground + sage-plaster Fachwerk apothecary cottage
    b.add_box(5.6, 4.6, 0.55, x=-1.2, y=0.9, z0=0.16, mat="stone_ashlar", grp="body")
    b.half_timber_story(5.3, 4.3, 2.75, x=-1.2, y=0.9, z0=0.71, wall_mat="plaster_sage", bays_x=3, bays_y=2, grp="body")
    b.gable_roof(5.3, 4.3, 2.75, x=-1.2, y=0.9, z0=3.46, axis="x", overhang=0.52,
                 roof_mat="roof_shingle", gable_mat="plaster_sage", grp="roof")
    b.dormer(-1.2, -0.55, 3.95, face="-y", w=1.40, d=1.45, h=1.05, roof_h=0.75, roof_mat="roof_shingle", wall_mat="plaster_sage")
    b.medieval_door(-1.2, -1.25, 0.71, face="-y", w=1.12, h=2.05, with_canopy=True, roof_mat="roof_shingle")
    b.medieval_window(-3.0, -1.25, 1.55, face="-y", w=0.88, h=0.98, shutters=True, shutter_mat="cloth_green")
    b.medieval_window(0.6, -1.25, 1.55, face="-y", w=0.88, h=0.98, shutters=True, shutter_mat="cloth_green")
    b.stone_chimney(-3.9, 1.4, 0.16, h=6.7, w=0.95, d=0.95, mat="stone_ashlar", grp="chimney")
    # Lush medicinal herb garden beds + herb drying rack on +X side
    for hy in (-2.2, 0.0, 2.1):
        b.add_box(2.8, 1.35, 0.28, x=3.1, y=hy, z0=0.16, mat="wood_oak", grp="garden")
        b.add_box(2.55, 1.12, 0.18, x=3.1, y=hy, z0=0.30, mat="earth_mud", grp="garden")
        b.add_inst(f"icosphere(0.28, subdiv=1) | scale(1.1, 1.0, 0.75) | {b.m('foliage_bush')}",
                   [(2.3, hy, 0.56), (3.1, hy, 0.56), (3.9, hy, 0.56)], grp="garden", tag="hb")
    b.add_inst(f"icosphere(0.11, subdiv=0) | {b.m('cloth_gold')}", [(2.3, -2.2, 0.78), (3.1, 0.0, 0.78), (3.9, 2.1, 0.78)], grp="garden", tag="fl")
    # Stone apothecary mortar & rainwater barrel
    b.add_pipe(0.40, 0.26, 0.52, x=0.9, y=-2.4, z0=0.16, segs=10, mat="stone_trim", grp="props")
    b.barrel(-3.4, -2.2, 0.16)
    return b.build()


def build_mil_frontier_outpost():
    b = ScultaBuilder("outpost", "Frontier Outpost, Palisade & Watchtower Barracks (e1_regime, ~14.4m x 12.2m x 11.4m)")
    b.ground_pad(14.2, 12.0, 0.16, mat="earth_path")
    # Pointed log palisade curtain wall enclosing rear & sides with front gate gap
    def palisade_line(x0, y0, x1, y1):
        dx, dy = x1 - x0, y1 - y0
        dist = math.hypot(dx, dy)
        n = max(3, int(dist / 0.38))
        pts = [(x0 + dx * i / (n - 1), y0 + dy * i / (n - 1), 0.16) for i in range(n)]
        b.add_inst(f"cyl(0.16, 2.85, segs=6, z0=0) | {b.m('wood_log')}", pts, grp="palisade", tag="pl")
        b.add_inst(f"cone(0.16, 0.02, 0.45, segs=6, z0=2.85) | {b.m('wood_light')}", pts, grp="palisade", tag="pt")

    palisade_line(-6.6, -5.4, -2.0, -5.4)
    palisade_line(2.0, -5.4, 6.6, -5.4)
    palisade_line(-6.6, -5.4, -6.6, 5.4)
    palisade_line(6.6, -5.4, 6.6, 5.4)
    palisade_line(-6.6, 5.4, 6.6, 5.4)
    # Stone-base Timber Watchtower overlooking front gate (-X, -Y corner)
    b.add_box(3.6, 3.6, 3.25, x=-4.4, y=-3.0, z0=0.16, mat="stone_ashlar", grp="watchtower")
    b.add_box(4.2, 4.2, 2.65, x=-4.4, y=-3.0, z0=3.41, mat="wood_oak", grp="watchtower")
    b.add_inst(f"box(0.22, 0.22, 1.85, z0=6.06) | {b.m('timber_dark')}",
               [(-6.2, -4.8, 0), (-2.6, -4.8, 0), (-6.2, -1.2, 0), (-2.6, -1.2, 0)], grp="watchtower", tag="wp")
    b.raw(f'wt_spire = cone(3.35, 0.10, 3.15, segs=4, z0=7.85) | rot(0, 0, 45) | move(-4.4, -3.0, 0) | {b.m("roof_shingle")} | {b.g("watchtower")}')
    # Garrison Barracks Longhouse inside compound (+X, +Y)
    b.half_timber_story(7.2, 4.2, 2.65, x=2.2, y=2.6, z0=0.16, wall_mat="wood_oak", bays_x=3, bays_y=2, grp="barracks")
    b.gable_roof(7.2, 4.2, 2.35, x=2.2, y=2.6, z0=2.81, axis="x", overhang=0.45,
                 roof_mat="roof_terracotta", gable_mat="wood_oak", grp="barracks")
    b.medieval_door(2.2, 0.50, 0.16, face="-y", w=1.25, h=2.05, with_canopy=True, roof_mat="roof_shingle")
    # Training yard: weapon rack, wooden sparring dummies, campfire & outpost banner
    b.campfire(1.8, -2.4, 0.16, grp="fire")
    for dx in (4.2, 5.2):
        b.add_cyl(0.12, 1.85, x=dx, y=-2.2, z0=0.16, segs=6, mat="wood_log", grp="training")
        b.add_box(1.15, 0.14, 0.14, x=dx, y=-2.2, z0=1.38, mat="wood_oak", grp="training")
        b.add_cyl(0.22, 0.52, x=dx, y=-2.2, z0=1.25, segs=8, mat="burlap_tan", grp="training")
    b.banner_pole(-1.9, -5.6, 0.16, h=5.4, color_mat="cloth_red", grp="flags")
    b.banner_pole(1.9, -5.6, 0.16, h=5.4, color_mat="cloth_red", grp="flags")
    return b.build()


def build_mil_stone_keep():
    b = ScultaBuilder("keep", "Medieval Stone Castle Keep & Four Corner Turrets (e1_regime, ~16.2m x 15.2m x 18.8m)")
    b.ground_pad(16.0, 15.0, 0.24, mat="stone_cobble", curb_mat="stone_dark")
    # Heavy battered stone talus base + massive central square Donjon Keep
    b.raw(
        f'keep_talus = loft([(0.24, [(-5.8,-5.4),(5.8,-5.4),(5.8,5.4),(-5.8,5.4)]),'
        f' (2.40, [(-5.0,-4.6),(5.0,-4.6),(5.0,4.6),(-5.0,4.6)])]) | {b.m("stone_dark")} | {b.g("donjon")}'
    )
    b.add_box(10.0, 9.2, 9.80, x=0, y=0, z0=2.40, mat="stone_ashlar", grp="donjon")
    b.add_box(10.5, 9.7, 0.45, x=0, y=0, z0=12.05, mat="stone_trim", grp="donjon")
    # Battlement crenellations (merlons) along top of central donjon
    merlons = []
    for mx in (-4.4, -2.2, 0.0, 2.2, 4.4):
        merlons.append((mx, -4.55, 12.50))
        merlons.append((mx, 4.55, 12.50))
    for my in (-2.4, 0.0, 2.4):
        merlons.append((-4.95, my, 12.50))
        merlons.append((4.95, my, 12.50))
    b.add_inst(f"box(1.15, 0.55, 1.05, z0=0) | {b.m('stone_ashlar')}", merlons, grp="donjon", tag="ml")
    # Steep central terracotta hip roof inside battlements
    b.hip_roof(8.6, 7.8, 3.65, x=0, y=0, z0=12.50, overhang=0.25, roof_mat="roof_terracotta", grp="roof")
    # Four iconic circular corner turrets with conical terracotta roofs!
    for tx, ty, th in [(-5.2, -4.8, 12.8), (5.2, -4.8, 12.8), (-5.2, 4.8, 13.8), (5.2, 4.8, 14.6)]:
        b.add_cyl(2.05, th, x=tx, y=ty, z0=0.24, segs=12, mat="stone_ashlar", grp="turrets")
        b.add_cyl(2.25, 0.40, x=tx, y=ty, z0=th + 0.14, segs=12, mat="stone_trim", grp="turrets")
        b.add_cone(2.42, 0.10, 3.85, x=tx, y=ty, z0=th + 0.54, segs=12, mat="roof_terracotta", grp="turrets")
    # Grand arched portcullis gatehouse entrance on -Y front
    b.add_box(4.2, 1.45, 5.2, x=0, y=-5.1, z0=0.24, mat="stone_trim", grp="gate")
    b.add_box(2.45, 0.45, 3.25, x=0, y=-5.75, z0=0.24, mat="timber_dark", grp="gate")
    # Iron portcullis lattice bars
    b.add_inst(f"box(0.08, 0.12, 3.15, z0=0.28) | {b.m('iron_forged')}", [(-0.9 + i * 0.45, -5.85, 0) for i in range(5)], grp="gate", tag="pb")
    # Arrow-slit warm windows & royal banners atop highest tower
    for wz in (5.2, 8.8):
        for wx in (-2.4, 0.0, 2.4):
            b.medieval_window(wx, -4.60, wz, face="-y", w=0.65, h=1.35)
    b.banner_pole(5.2, 4.8, 18.4, h=2.8, color_mat="cloth_red", grp="flags")
    b.banner_pole(-3.0, -6.2, 0.24, h=5.5, color_mat="cloth_red", grp="flags")
    b.banner_pole(3.0, -6.2, 0.24, h=5.5, color_mat="cloth_red", grp="flags")
    return b.build()


# ==============================================================================
# 5 Static Medieval Entity Kits (Vehicles, Sailing Ship, Livestock, Resources)
# ==============================================================================

def build_ent_trade_wagon():
    b = ScultaBuilder("wagon", "Medieval Covered 4-Wheel Trade Wagon Entity (e1_cloth, ~4.9m x 2.2m x 2.7m)")
    # Four spoked wooden wheels (grouped under wagon/wheels for future spinning!)
    for wy in (-1.05, 1.15):
        b.wooden_wheel(-0.92, wy, 0.58, r=0.58, thick=0.11, axis="x", spokes=8, grp="wheels")
        b.wooden_wheel(0.92, wy, 0.58, r=0.58, thick=0.11, axis="x", spokes=8, grp="wheels")
        b.add_cyl(0.08, 2.05, x=0, y=wy, z0=0.58, segs=8, axis="x", mat="timber_dark", grp="chassis")
    # Wooden chassis bed, ribbed sideboard cargo box & driver seat bench
    b.add_box(1.58, 3.25, 0.18, x=0, y=0.15, z0=0.62, mat="timber_dark", grp="chassis")
    b.add_box(1.62, 3.15, 0.78, x=0, y=0.22, z0=0.80, mat="wood_oak", grp="body")
    b.add_box(1.42, 0.52, 0.14, x=0, y=-1.35, z0=1.28, mat="wood_plank", grp="body")
    # Front hitch shafts (-Y)
    b.add_box(0.09, 1.65, 0.09, x=-0.42, y=-2.15, z0=0.72, mat="wood_oak", grp="chassis")
    b.add_box(0.09, 1.65, 0.09, x=0.42, y=-2.15, z0=0.72, mat="wood_oak", grp="chassis")
    b.add_box(1.05, 0.09, 0.09, x=0, y=-2.85, z0=0.72, mat="timber_dark", grp="chassis")
    # Iconic arched canvas wagon tilt cover (vaulted semi-cylinder + hoop ribs)
    b.add_cyl(0.86, 2.95, x=0, y=0.35, z0=1.72, segs=14, axis="y", mat="canvas_cream", grp="canopy")
    for hy in (-1.05, -0.15, 0.75, 1.65):
        b.add_pipe(0.89, 0.83, 0.08, x=0, y=hy, z0=1.72, segs=14, mat="wood_oak", grp="canopy", rot=(90, 0, 0))
    # Rear visible cargo crate & lantern
    b.add_box(0.65, 0.55, 0.52, x=-0.32, y=1.52, z0=1.05, mat="wood_light", grp="cargo")
    b.add_box(0.18, 0.18, 0.28, x=0.78, y=-1.40, z0=1.55, mat="window_warm", grp="lantern")
    return b.build()


def build_ent_oxcart_barrow():
    b = ScultaBuilder("oxcart", "Medieval Two-Wheel Ox Cart & Wooden Wheelbarrow Set (e1_storage1 / e1_wood, ~4.4m x 3.2m x 1.8m)")
    # Left (-X): Heavy 2-wheel wooden ox cart loaded with logs & grain sacks
    b.wooden_wheel(-1.72, 0.2, 0.65, r=0.65, thick=0.12, axis="x", spokes=8, grp="wheels")
    b.wooden_wheel(-0.12, 0.2, 0.65, r=0.65, thick=0.12, axis="x", spokes=8, grp="wheels")
    b.add_cyl(0.09, 1.80, x=-0.92, y=0.2, z0=0.65, segs=8, axis="x", mat="timber_dark", grp="oxcart")
    b.add_box(1.42, 2.35, 0.16, x=-0.92, y=0.2, z0=0.68, mat="wood_oak", grp="oxcart")
    b.add_box(0.10, 2.30, 0.65, x=-1.58, y=0.2, z0=0.84, mat="wood_plank", grp="oxcart")
    b.add_box(0.10, 2.30, 0.65, x=-0.26, y=0.2, z0=0.84, mat="wood_plank", grp="oxcart")
    b.add_box(0.10, 1.85, 0.10, x=-0.92, y=-1.65, z0=0.68, mat="wood_oak", grp="oxcart")
    b.add_box(1.35, 0.14, 0.14, x=-0.92, y=-2.45, z0=0.72, mat="timber_dark", grp="oxcart")  # ox yoke
    b.log_pile(-0.92, 0.35, 0.84, length=2.15, r=0.17, axis="y", grp="cargo")
    # Right (+X): Classic medieval wooden porter's wheelbarrow loaded with sacks
    b.wooden_wheel(1.35, -0.85, 0.30, r=0.30, thick=0.08, axis="x", spokes=6, grp="barrow_wheel")
    b.add_box(0.75, 1.15, 0.45, x=1.35, y=-0.05, z0=0.45, mat="wood_oak", grp="barrow")
    b.add_box(0.08, 1.85, 0.08, x=1.02, y=0.05, z0=0.48, mat="timber_dark", grp="barrow")
    b.add_box(0.08, 1.85, 0.08, x=1.68, y=0.05, z0=0.48, mat="timber_dark", grp="barrow")
    b.add_box(0.08, 0.08, 0.45, x=1.02, y=0.45, z0=0.0, mat="timber_dark", grp="barrow")
    b.add_box(0.08, 0.08, 0.45, x=1.68, y=0.45, z0=0.0, mat="timber_dark", grp="barrow")
    b.sack_pile(1.08, -0.05, 0.72, grp="barrow")
    return b.build()


def build_ent_medieval_cog():
    b = ScultaBuilder("cog_ship", "Medieval Hanseatic Single-Mast Cog Sailing Ship (e1_sail / e1_port, ~12.6m x 4.6m x 11.8m)")
    # Sculpted curved oak hull using multi-section Z-loft (bow facing -Y, stern +Y)!
    b.raw(
        f'ship_hull = loft(['
        f' (0.0,  [(0,-4.6),(0.65,-3.2),(0.95,0.0),(0.65,3.2),(0,4.2),(-0.65,3.2),(-0.95,0.0),(-0.65,-3.2)]),'
        f' (1.25, [(0,-5.4),(1.45,-3.5),(2.05,0.0),(1.55,3.5),(0,4.7),(-1.55,3.5),(-2.05,0.0),(-1.45,-3.5)]),'
        f' (2.45, [(0,-6.0),(1.75,-3.8),(2.25,0.0),(1.85,3.8),(0,5.0),(-1.85,3.8),(-2.25,0.0),(-1.75,-3.8)])'
        f']) | {b.m("wood_oak")} | {b.g("hull")}'
    )
    # Main plank deck + raised stern castle & forecastle (signature Medieval Cog silhouette!)
    b.add_box(3.7, 7.6, 0.22, x=0, y=0.0, z0=2.35, mat="wood_plank", grp="deck")
    # High Aft Stern Castle (+Y)
    b.add_box(3.5, 2.8, 1.95, x=0, y=3.35, z0=2.45, mat="wood_oak", grp="castle")
    b.add_box(3.7, 3.0, 0.22, x=0, y=3.35, z0=4.35, mat="timber_dark", grp="castle")
    b.add_box(3.6, 0.16, 0.78, x=0, y=4.75, z0=4.55, mat="wood_plank", grp="castle")
    b.add_box(0.16, 2.9, 0.78, x=-1.75, y=3.35, z0=4.55, mat="wood_plank", grp="castle")
    b.add_box(0.16, 2.9, 0.78, x=1.75, y=3.35, z0=4.55, mat="wood_plank", grp="castle")
    # Forecastle deck & bowsprit (-Y)
    b.add_box(2.7, 2.0, 1.25, x=0, y=-4.2, z0=2.45, mat="wood_oak", grp="castle")
    b.add_tube([(0, -4.6, 3.4), (0, -7.4, 4.9)], r=0.14, mat="timber_dark", grp="rigging")
    # Main mast + crow's nest + yardarm + billowing square sail with bold red heraldic cross!
    b.add_cyl(0.22, 9.2, x=0, y=-0.3, z0=2.45, segs=12, mat="timber_dark", grp="sail")
    b.add_pipe(0.68, 0.54, 0.72, x=0, y=-0.3, z0=9.45, segs=10, mat="wood_oak", grp="sail")
    b.add_cyl(0.13, 6.2, x=0, y=-0.65, z0=8.65, segs=10, axis="x", mat="timber_dark", grp="sail")
    b.add_cyl(0.10, 5.8, x=0, y=-0.65, z0=4.25, segs=10, axis="x", mat="timber_dark", grp="sail")
    # Smooth curved billowing square sail via 2D arc-profile extrusion along X!
    b.raw(
        f'sail_canvas = extrude2d(['
        f' (-0.65, 8.65), (-1.22, 7.60), (-1.45, 6.45), (-1.22, 5.25), (-0.65, 4.25),'
        f' (-0.50, 4.25), (-1.05, 5.25), (-1.28, 6.45), (-1.05, 7.60), (-0.50, 8.65)'
        f'], -2.85, 2.85) | rot(90, 0, 90) | {b.m("canvas_cream")} | {b.g("sail")}'
    )
    # Bold red heraldic cross hugging the curved sail belly
    b.raw(
        f'sail_cross_v = extrude2d(['
        f' (-0.98, 8.05), (-1.34, 7.25), (-1.52, 6.45), (-1.34, 5.65), (-0.98, 4.85),'
        f' (-0.82, 4.85), (-1.18, 5.65), (-1.36, 6.45), (-1.18, 7.25), (-0.82, 8.05)'
        f'], -0.32, 0.32) | rot(90, 0, 90) | {b.m("cloth_red")} | {b.g("sail")}'
    )
    b.add_box(3.35, 0.24, 0.62, x=0, y=-1.39, z0=6.14, mat="cloth_red", grp="sail")
    # Masthead pennant & standing shroud stays
    b.add_box(0.08, 1.95, 0.42, x=0, y=0.65, z0=11.15, mat="cloth_red", grp="flags")
    b.add_tube([(0, -0.3, 10.6), (-2.05, -0.3, 2.45)], r=0.04, mat="burlap_tan", grp="rigging")
    b.add_tube([(0, -0.3, 10.6), (2.05, -0.3, 2.45)], r=0.04, mat="burlap_tan", grp="rigging")
    b.add_tube([(0, -0.3, 10.8), (0, -5.6, 3.65)], r=0.04, mat="burlap_tan", grp="rigging")
    # Cargo barrels on deck & wooden stern rudder
    b.barrel(-0.95, 1.1, 2.57)
    b.barrel(0.95, 1.1, 2.57)
    b.add_box(0.20, 0.95, 2.35, x=0, y=4.95, z0=0.25, mat="timber_dark", grp="hull")
    return b.build()


def build_ent_livestock_herd():
    b = ScultaBuilder("livestock", "Medieval Livestock & Wildlife Static Entity Pack: Horse, Ox, 2 Sheep, Wild Boar (~5.6m x 4.4m x 2.0m)")
    b.ground_pad(5.4, 4.2, 0.10, mat="grass_yard")
    # 1. Draft Horse (-1.6, 0.8) — realistic ~1.85m head height matching 1.79m human
    hx, hy = -1.55, 0.85
    b.add_box(0.62, 1.65, 0.68, x=hx, y=hy, z0=0.92, mat="hide_brown", grp="horse")
    for lx, ly in [(-0.22, -0.62), (0.22, -0.62), (-0.22, 0.62), (0.22, 0.62)]:
        b.add_box(0.14, 0.14, 0.84, x=hx + lx, y=hy + ly, z0=0.10, mat="hide_dark", grp="horse")
    b.add_box(0.32, 0.42, 0.72, x=hx, y=hy - 0.85, z0=1.28, mat="hide_brown", grp="horse", rot=(-24, 0, 0))
    b.add_box(0.28, 0.56, 0.28, x=hx, y=hy - 1.15, z0=1.72, mat="hide_brown", grp="horse", rot=(20, 0, 0))
    b.add_box(0.12, 0.18, 0.65, x=hx, y=hy + 0.88, z0=0.82, mat="hide_dark", grp="horse", rot=(-16, 0, 0))
    # 2. Plow Ox (1.35, 0.85) — sturdy horned bull/ox
    ox, oy = 1.35, 0.85
    b.add_box(0.80, 1.75, 0.82, x=ox, y=oy, z0=0.78, mat="hide_dark", grp="ox")
    for lx, ly in [(-0.28, -0.66), (0.28, -0.66), (-0.28, 0.66), (0.28, 0.66)]:
        b.add_box(0.18, 0.18, 0.72, x=ox + lx, y=oy + ly, z0=0.10, mat="hide_dark", grp="ox")
    b.add_box(0.52, 0.52, 0.52, x=ox, y=oy - 0.98, z0=1.02, mat="hide_brown", grp="ox")
    b.add_box(0.95, 0.10, 0.10, x=ox, y=oy - 1.05, z0=1.48, mat="canvas_cream", grp="ox")
    # 3. Two Woolly Sheep (-1.1, -1.05) and (0.2, -1.25)
    for sx, sy in [(-1.15, -1.05), (0.15, -1.25)]:
        b.add_box(0.54, 0.92, 0.54, x=sx, y=sy, z0=0.46, mat="wool_white", grp="sheep")
        for lx, ly in [(-0.18, -0.32), (0.18, -0.32), (-0.18, 0.32), (0.18, 0.32)]:
            b.add_box(0.10, 0.10, 0.38, x=sx + lx, y=sy + ly, z0=0.10, mat="hide_dark", grp="sheep")
        b.add_box(0.28, 0.34, 0.28, x=sx, y=sy - 0.55, z0=0.68, mat="hide_dark", grp="sheep")
    # 4. Wild Forest Boar (1.65, -1.05)
    bx, by = 1.65, -1.05
    b.add_box(0.48, 0.98, 0.48, x=bx, y=by, z0=0.38, mat="charcoal_black", grp="boar")
    for lx, ly in [(-0.16, -0.34), (0.16, -0.34), (-0.16, 0.34), (0.16, 0.34)]:
        b.add_box(0.10, 0.10, 0.32, x=bx + lx, y=by + ly, z0=0.10, mat="hide_dark", grp="boar")
    b.add_box(0.30, 0.32, 0.28, x=bx, y=by - 0.56, z0=0.45, mat="charcoal_black", grp="boar")
    b.add_box(0.36, 0.12, 0.08, x=bx, y=by - 0.72, z0=0.48, mat="canvas_cream", grp="boar")
    return b.build()


def build_ent_ore_quarry_nodes():
    b = ScultaBuilder("resources", "Medieval Natural Resource Nodes: Iron Vein, Gold Vein, Stone Boulder, Sand Mound & Berry Bushes (~6.8m x 4.8m x 2.3m)")
    b.ground_pad(6.6, 4.6, 0.10, mat="grass_yard")
    # 1. Iron Ore Vein Outcrop (-2.2, 0.9)
    b.add_inst(f"icosphere(0.85, subdiv=1) | scale(1.2, 1.0, 0.85) | {b.m('stone_dark')}", [(-2.2, 0.9, 0.72)], grp="iron_ore", tag="ir")
    b.add_inst(f"icosphere(0.38, subdiv=1) | {b.m('ore_iron')}", [(-2.6, 0.5, 0.85), (-1.8, 0.7, 1.05), (-2.1, 1.3, 0.92)], grp="iron_ore", tag="iv")
    # 2. Gold Ore Seam Rock (0.2, 1.0)
    b.add_inst(f"icosphere(0.82, subdiv=1) | scale(1.15, 0.95, 0.92) | {b.m('stone_ashlar')}", [(0.2, 1.0, 0.74)], grp="gold_ore", tag="gr")
    b.add_inst(f"icosphere(0.28, subdiv=1) | {b.m('gold_ingot')}", [(-0.2, 0.6, 0.88), (0.5, 0.7, 1.10), (0.3, 1.3, 0.82)], grp="gold_ore", tag="gv")
    # 3. Surface Limestone Quarry Boulders (2.3, 0.9)
    b.add_inst(f"icosphere(0.75, subdiv=1) | scale(1.25, 0.95, 0.72) | {b.m('stone_trim')}", [(2.2, 0.9, 0.52), (2.7, 0.3, 0.42)], grp="stone_node", tag="sr")
    # 4. Quartz Sand Deposit (-1.6, -1.2)
    b.add_cone(1.25, 0.18, 0.92, x=-1.6, y=-1.2, z0=0.10, segs=12, mat="sand_gold", grp="sand_node")
    # 5. Wild Berry Bush Cluster (1.4, -1.2)
    b.add_inst(f"icosphere(0.68, subdiv=1) | scale(1.15, 1.05, 0.88) | {b.m('foliage_bush')}",
               [(0.9, -1.2, 0.62), (1.8, -1.0, 0.72), (1.5, -1.6, 0.56)], grp="berry_bush", tag="bb")
    b.add_inst(f"icosphere(0.11, subdiv=0) | {b.m('berry_red')}",
               [(0.6, -1.5, 0.88), (1.1, -0.9, 0.96), (1.7, -0.7, 1.12), (2.1, -1.2, 0.92), (1.4, -1.9, 0.82)], grp="berry_bush", tag="br")
    return b.build()


PART3_SPECS = [
    {
        "id": "civ_tavern_inn", "name": "中世纪酒馆与旅店", "en": "Medieval Tavern & Inn",
        "category": "civic", "techIds": ["e1_ferment"], "techLabel": "小麦发酵与酒馆",
        "roleId": "r06_baker", "footprint": [12.2, 10.0], "dynamicHooks": ["tavern/sign_swing", "tavern/chimney_top"],
        "desc": "提升聚落精神度的核心社交建筑：大悬挑木筋酒馆、铁艺招牌、露天木桌长凳与成排橡木酒桶。",
        "builder": build_civ_tavern_inn,
    },
    {
        "id": "civ_trading_post", "name": "集市贸易站与交易大厅", "en": "Market Hall & Trading Post",
        "category": "civic", "techIds": ["e1_regime", "e1_gold"], "techLabel": "社会体制（贸易站）",
        "roleId": "r03_porter", "footprint": [14.0, 11.0], "dynamicHooks": ["trading/flags"],
        "desc": "欧陆经典敞开石拱底层交易大厅、二层商会厅、钟塔与广场两侧彩条纹布篷摊位及货秤架。",
        "builder": build_civ_trading_post,
    },
    {
        "id": "civ_manor_hall", "name": "领主庄园与市政厅", "en": "Lord's Manor & Town Hall",
        "category": "civic", "techIds": ["e1_regime"], "techLabel": "社会体制（政府）",
        "roleId": "r02_carpenter", "footprint": [16.0, 12.2], "dynamicHooks": ["manor_hall/flags", "manor_hall/belfry"],
        "desc": "时代一政府与社会体制中枢地标：高台石基、双跑迎宾石阶、二层木筋议事厅与高耸八角钟楼尖塔。",
        "builder": build_civ_manor_hall,
    },
    {
        "id": "civ_monastery_school", "name": "修道院学堂（早期学校）", "en": "Monastery School & Scriptorium",
        "category": "civic", "techIds": ["e1_regime"], "techLabel": "社会体制（学校·开启理论轨）",
        "roleId": "r12_weaver", "footprint": [15.0, 12.0], "dynamicHooks": ["school/bell_tower", "school/flags"],
        "desc": "修建后正式开启顶部【理论科学轨】研究！石砌讲堂、抄经室、钟塔与带喷泉的静谧回廊庭院。",
        "builder": build_civ_monastery_school,
    },
    {
        "id": "civ_parish_church", "name": "乡间石砌木顶教堂", "en": "Village Stone Parish Church",
        "category": "civic", "techIds": ["e1_regime", "e1_build2"], "techLabel": "社会体制 / 聚落信仰",
        "roleId": "r02_carpenter", "footprint": [14.2, 10.4], "dynamicHooks": ["church/bell_tower"],
        "desc": "《庄园领主/奠基》城镇灵魂地标：扶壁石中殿、多边形圣坛、18.6m 高方形钟楼尖顶与玫瑰圆窗。",
        "builder": build_civ_parish_church,
    },
    {
        "id": "civ_apothecary", "name": "草药医馆与疗养屋", "en": "Apothecary & Healer's Hut",
        "category": "civic", "techIds": ["e1_berry", "e1_regime"], "techLabel": "草药疗养（遥远边陲拓展）",
        "roleId": "r01_gatherer", "footprint": [10.0, 8.2], "dynamicHooks": ["apothecary/chimney_top"],
        "desc": "补齐中世纪民生医疗：暖绿灰泥半木构医馆、三排药草花圃、石药臼与高烟囱熬药室。",
        "builder": build_civ_apothecary,
    },
    {
        "id": "mil_frontier_outpost", "name": "边疆前哨站与木堡兵营", "en": "Frontier Outpost & Barracks",
        "category": "military", "techIds": ["e1_regime", "e1_smelt2"], "techLabel": "社会体制（前哨站）",
        "roleId": "r08_hunter", "footprint": [14.2, 12.0], "dynamicHooks": ["outpost/flags", "outpost/fire_flame"],
        "desc": "削尖原木栅栏围墙、石基木构箭楼瞭望哨塔、驻军营房长屋与院内训练假人篝火。",
        "builder": build_mil_frontier_outpost,
    },
    {
        "id": "mil_stone_keep", "name": "中世纪石砌城堡主堡", "en": "Medieval Stone Castle Keep",
        "category": "military", "techIds": ["e1_regime", "e1_build2"], "techLabel": "社会体制（城堡攻防）",
        "roleId": "r09_miner1", "footprint": [16.0, 15.0], "dynamicHooks": ["keep/flags", "keep/gate"],
        "desc": "时代一终极防御奇观：斜坡护脚石主堡、女儿墙雉堞垛口、四角红顶圆塔、铁吊栅拱门与领主旌旗。",
        "builder": build_mil_stone_keep,
    },
    {
        "id": "ent_trade_wagon", "name": "四轮篷布贸易马车", "en": "Covered Trade Wagon",
        "category": "entity", "techIds": ["e1_cloth"], "techLabel": "手工业：马车物流",
        "roleId": "r13_coachman", "footprint": [4.9, 2.2], "dynamicHooks": ["wagon/wheels"],
        "desc": "静态陆路物流核心实体：四只八辐木车轮（独立组预留滚动）、拱形帆布车篷、车辕与货箱提灯。",
        "builder": build_ent_trade_wagon,
    },
    {
        "id": "ent_oxcart_barrow", "name": "农用牛车与木手推车组", "en": "Ox Cart & Wheelbarrow Pack",
        "category": "entity", "techIds": ["e1_storage1", "e1_wood"], "techLabel": "一级存储 / 伐木搬运",
        "roleId": "r03_porter", "footprint": [4.4, 3.2], "dynamicHooks": ["oxcart/wheels", "oxcart/barrow_wheel"],
        "desc": "中世纪工地与农场短途搬运双实体：满载原木的两轮牛车（带牛轭）与满载粮袋的木制独轮手推车。",
        "builder": build_ent_oxcart_barrow,
    },
    {
        "id": "ent_medieval_cog", "name": "中世纪单桅柯克帆船", "en": "Medieval Hanseatic Cog Ship",
        "category": "entity", "techIds": ["e1_sail", "e1_port"], "techLabel": "帆船 / 港口航海",
        "roleId": "r14_sailor", "footprint": [12.6, 4.6], "dynamicHooks": ["cog_ship/sail", "cog_ship/flags"],
        "desc": "时代一毕业级远洋贸易木帆船：多截面放样橡木船体、前后高耸战楼、主桅瞭望斗与红十字鼓风白帆。",
        "builder": build_ent_medieval_cog,
    },
    {
        "id": "ent_livestock_herd", "name": "中世纪农牧家畜群组", "en": "Medieval Livestock Entity Pack",
        "category": "entity", "techIds": ["e1_livestock", "e1_hunt"], "techLabel": "畜牧业 / 野猪狩猎",
        "roleId": "r11_herder", "footprint": [5.4, 4.2], "dynamicHooks": ["livestock/horse", "livestock/ox", "livestock/sheep", "livestock/boar"],
        "desc": "严格匹配 1.79m 方块人比例的静态畜群实体包：挽马、带角耕牛、双绵羊与林中野猪。",
        "builder": build_ent_livestock_herd,
    },
    {
        "id": "ent_ore_quarry_nodes", "name": "矿脉露头与浆果资源组", "en": "Natural Resource Nodes Pack",
        "category": "entity", "techIds": ["e1_mine1", "e1_berry", "e1_stone_tool"], "techLabel": "一级挖掘 / 浆果 / 拾石",
        "roleId": "r09_miner1", "footprint": [6.6, 4.6], "dynamicHooks": ["resources/berry_bush"],
        "desc": "地表天然采集资源实体合集：赤褐铁矿脉、闪光金矿脉、石灰岩露头、石英砂堆与挂果野生浆果丛。",
        "builder": build_ent_ore_quarry_nodes,
    },
]
