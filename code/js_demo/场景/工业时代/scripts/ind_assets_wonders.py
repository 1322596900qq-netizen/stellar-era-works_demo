# -*- coding: utf-8 -*-
"""
ind_assets_wonders.py — 5 Monumental 19th-Century Pure Industrial Era Wonders
1. won_crystal_palace          — World's Fair Crystal Palace (Anno 1800 / 1851 London)
2. won_iron_tower              — Grand Wrought-Iron Eiffel Tower (Anno 1800 / Victoria 3)
3. won_grand_clock_tower       — Victorian Parliament Clock Tower / Big Ben (Victoria 3)
4. won_colossus_of_industry    — Monumental Patina-Bronze Colossus of Liberty & Industry (Victoria 3)
5. won_grand_victorian_terminus — Imperial Domed Cast-Iron Grand Railway Terminus (Victoria 3 / St Pancras)
"""
import math
from sculta_ind_kit import VictorianBuilder, f


def build_won_crystal_palace():
    b = VictorianBuilder("crystal_palace", "WONDER: 1851 World's Fair Crystal Palace (Anno 1800 Benchmark, ~34m x 22m x 20.5m)")
    b.yard(34.0, 22.0, 0.28, mat="cobble_warm", curb="stone_trim")
    # Grand terraced marble/granite ceremonial plaza podium
    b.box(31.2, 16.4, 0.65, x=0, y=1.2, z0=0.28, mat="stone_trim", grp="podium")
    # Three-tiered stepped Crystal Glass & Victorian-Green Cast-Iron Nave Galleries!
    # Tier 1 widest base gallery (30m x 14m)
    b.box(29.6, 13.6, 4.4, x=0, y=1.2, z0=0.93, mat="glass_crystal", grp="tier1")
    t1_cols = [(x, y, 0.93) for x in [-14.6 + i * 2.92 for i in range(11)] for y in (-5.6, 8.0)]
    b.inst(f"box(0.24, 0.24, 4.5, z0=0) | {b.m('iron_vic_green')}", t1_cols, grp="tier1_frame", tag="c1")
    b.box(30.0, 14.0, 0.34, x=0, y=1.2, z0=5.30, mat="iron_cream", grp="tier1_frame")
    # Tier 2 stepped gallery (24m x 10m)
    b.box(23.6, 9.6, 3.8, x=0, y=1.2, z0=5.64, mat="glass_crystal", grp="tier2")
    t2_cols = [(x, y, 5.64) for x in [-11.6 + i * 2.9 for i in range(9)] for y in (-3.6, 6.0)]
    b.inst(f"box(0.22, 0.22, 3.9, z0=0) | {b.m('iron_vic_green')}", t2_cols, grp="tier2_frame", tag="c2")
    b.box(24.0, 10.0, 0.32, x=0, y=1.2, z0=9.42, mat="iron_cream", grp="tier2_frame")
    # Tier 3 upper glazed clerestory nave (18m x 6m)
    b.box(17.8, 5.8, 2.8, x=0, y=1.2, z0=9.74, mat="glass_crystal", grp="tier3")
    b.box(18.2, 6.2, 0.30, x=0, y=1.2, z0=12.50, mat="iron_vic_green", grp="tier3_frame")
    # ICONIC soaring Central Semicircular Barrel-Vault Crystal Transept crossing perpendicular (along Y)!
    # Fully enclosed glass transept walls rising seamlessly from Tier 1 to vault springing line (Z=11.6)
    b.box(10.6, 16.4, 10.7, x=0, y=1.2, z0=0.93, mat="glass_crystal", grp="transept_walls")
    tr_posts = [(sx, -7.0 + i * 2.73, 0.93) for sx in (-5.3, 5.3) for i in range(7)]
    b.inst(f"box(0.28, 0.28, 10.8, z0=0) | {b.m('iron_vic_green')}", tr_posts, grp="transept_walls", tag="tp")
    for hz in (5.30, 9.42, 11.55):
        b.box(10.9, 16.8, 0.28, x=0, y=1.2, z0=hz, mat="iron_cream", grp="transept_walls")
    b.cast_iron_arch_shed(10.8, 16.8, wall_h=0.4, arch_h=6.2, x=0, y=1.2, z0=11.60, ribs=7, axis="y",
                          frame_mat="iron_vic_green", glass_mat="glass_crystal", grp="transept_vault")
    # Ornate arched central glazed triumphal front gable (-Y entrance) with radial fanlight mullions & golden sunburst!
    b.box(9.8, 0.48, 4.6, x=0, y=-7.2, z0=0.93, mat="iron_vic_green", grp="portal")
    b.box(4.2, 0.56, 3.8, x=0, y=-7.2, z0=0.93, mat="window_warm", grp="portal")
    b.box(10.6, 0.22, 6.2, x=0, y=-7.18, z0=5.55, mat="glass_crystal", grp="portal")
    for mx in (-3.6, -1.8, 0.0, 1.8, 3.6):
        b.box(0.22, 0.30, 6.2, x=mx, y=-7.22, z0=5.55, mat="iron_vic_green", grp="portal")
    b.cyl(1.45, 0.28, x=0, y=-7.26, z0=14.6, segs=16, axis="y", mat="gold_leaf", grp="portal")
    # Twin side glazed exhibition corner domes cleanly seated on tall pavilion drums (no bottom protrusion!)
    for ex in (-12.2, 12.2):
        b.cyl(2.65, 3.2, x=ex, y=1.2, z0=8.60, segs=16, mat="iron_cream", grp="side_domes")
        b.pipe(2.74, 2.55, 0.34, x=ex, y=1.2, z0=11.60, segs=16, mat="iron_vic_green", grp="side_domes")
        b.sphere(2.55, x=ex, y=1.2, z=11.75, segs=16, rings=10, scale=(1.0, 1.0, 0.82), mat="glass_crystal", grp="side_domes")
        b.cyl(0.12, 2.2, x=ex, y=1.2, z0=13.7, segs=8, mat="gold_leaf", grp="side_domes")
    # Front Ceremonial Fountain & International Expo Flag Row (-Y)
    b.cyl(2.4, 0.55, x=0, y=-9.2, z0=0.28, segs=16, mat="stone_trim", grp="fountain")
    b.cyl(2.05, 0.32, x=0, y=-9.2, z0=0.58, segs=16, mat="water_canal", grp="fountain")
    b.cyl(0.32, 1.65, x=0, y=-9.2, z0=0.58, segs=10, mat="copper_patina", grp="fountain")
    for fx, fc in [(-12.4, "flag_crimson"), (-8.2, "flag_navy"), (-4.2, "flag_gold"), (4.2, "flag_gold"), (8.2, "flag_navy"), (12.4, "flag_crimson")]:
        b.banner(fx, -9.8, 0.28, h=6.4, color=fc)
    return b.build()


def build_won_iron_tower():
    b = VictorianBuilder("iron_tower", "WONDER: Grand 1889 Wrought-Iron Eiffel Tower (Anno 1800 / Victoria 3, ~20m x 20m x 44m)")
    b.yard(20.0, 20.0, 0.28, mat="cobble_warm", curb="stone_trim")
    # Lush Champ-de-Mars manicured corner lawn beds
    for sx in (-6.8, 6.8):
        for sy in (-6.8, 6.8):
            b.box(4.6, 4.6, 0.14, x=sx, y=sy, z0=0.28, mat="grass_park", grp="garden")
    # 4 massive battered granite masonry foot piers at (+/-6.8, +/-6.8)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box(3.8, 3.8, 2.6, x=sx * 6.8, y=sy * 6.8, z0=0.28, mat="stone_granite", grp="piers")
            b.box(4.1, 4.1, 0.32, x=sx * 6.8, y=sy * 6.8, z0=2.88, mat="stone_trim", grp="piers")
    # Stage 1: 4 Curved Inclined Latticed Wrought-Iron Legs rising from piers (Z=3.0) to 1st Platform (Z=11.5)!
    for sx in (-1, 1):
        for sy in (-1, 1):
            # Main twin outer & inner corner chords per leg for true open-work lattice look!
            b.tube([(sx * 7.5, sy * 7.5, 2.9), (sx * 4.5, sy * 4.5, 11.6)], r=0.38, mat="iron_rust", grp="legs_t1")
            b.tube([(sx * 5.8, sy * 5.8, 2.9), (sx * 3.1, sy * 3.1, 11.6)], r=0.30, mat="cast_iron", grp="legs_t1")
            b.tube([(sx * 7.5, sy * 5.8, 2.9), (sx * 4.5, sy * 3.1, 11.6)], r=0.26, mat="iron_rust", grp="legs_t1")
            b.tube([(sx * 5.8, sy * 7.5, 2.9), (sx * 3.1, sy * 4.5, 11.6)], r=0.26, mat="iron_rust", grp="legs_t1")
            # Cross X-bracing diagonals on each leg
            b.tube([(sx * 7.5, sy * 7.5, 3.5), (sx * 4.6, sy * 4.6, 7.6)], r=0.14, mat="cast_iron", grp="legs_t1")
            b.tube([(sx * 5.8, sy * 7.5, 3.5), (sx * 4.5, sy * 3.1, 11.0)], r=0.12, mat="cast_iron", grp="legs_t1")
    # Iconic 4 Semicircular Decorative Cast-Iron Arches spanning between the 4 legs!
    for face_rot, fx, fy in [(0, 0, -5.1), (0, 0, 5.1), (90, -5.1, 0), (90, 5.1, 0)]:
        segs = 10
        pts = [(math.cos(math.pi * (1 - i / segs)) * 4.9, math.sin(math.pi * (1 - i / segs)) * 4.2) for i in range(segs + 1)]
        pts += [(math.cos(math.pi * (i / segs)) * 4.1, math.sin(math.pi * (i / segs)) * 3.5) for i in range(segs + 1)]
        pstr = ", ".join(f"({f(p[0])}, {f(p[1])})" for p in pts)
        nm = b.uid("arch")
        b.raw(f"{nm} = extrude2d([{pstr}], -0.22, 0.22) | rot(90, 0, {face_rot}) | move({f(fx)}, {f(fy)}, 5.8) | {b.m('iron_rust')} | {b.g('arches')}")
    # 1st Observation Deck Platform (Z=11.4, 11.4m x 11.4m) with glazed Victorian restaurant pavilions!
    b.box(11.2, 11.2, 1.35, x=0, y=0, z0=11.4, mat="iron_rust", grp="deck1")
    b.box(11.8, 11.8, 0.34, x=0, y=0, z0=12.65, mat="brass_bright", grp="deck1")
    b.box(8.8, 8.8, 1.15, x=0, y=0, z0=12.95, mat="window_warm", grp="deck1")
    # Stage 2: 4 Tapered Lattice Legs rising from 1st Deck (Z=12.9) to 2nd Deck (Z=22.4)!
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.tube([(sx * 4.1, sy * 4.1, 12.8), (sx * 2.1, sy * 2.1, 22.6)], r=0.30, mat="iron_rust", grp="legs_t2")
            b.tube([(sx * 2.9, sy * 2.9, 12.8), (sx * 1.4, sy * 1.4, 22.6)], r=0.22, mat="cast_iron", grp="legs_t2")
    # Cross truss bracing between Stage 2 legs
    for z_a, r_a, z_b, r_b in [(13.4, 3.9, 17.8, 2.9), (17.8, 2.9, 22.2, 2.0)]:
        for s in (-1, 1):
            b.tube([(-r_a, s * r_a, z_a), (r_b, s * r_b, z_b)], r=0.12, mat="cast_iron", grp="legs_t2")
            b.tube([(r_a, s * r_a, z_a), (-r_b, s * r_b, z_b)], r=0.12, mat="cast_iron", grp="legs_t2")
            b.tube([(s * r_a, -r_a, z_a), (s * r_b, r_b, z_b)], r=0.12, mat="cast_iron", grp="legs_t2")
            b.tube([(s * r_a, r_a, z_a), (s * r_b, -r_b, z_b)], r=0.12, mat="cast_iron", grp="legs_t2")
    # 2nd Observation Deck (Z=22.4, 6.2m x 6.2m)
    b.box(6.2, 6.2, 1.25, x=0, y=0, z0=22.4, mat="iron_rust", grp="deck2")
    b.box(6.7, 6.7, 0.30, x=0, y=0, z0=23.6, mat="brass_bright", grp="deck2")
    # Stage 3: Soaring Tapered Iron Lattice Spire rising from Z=23.8 to Z=38.8!
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.tube([(sx * 1.9, sy * 1.9, 23.8), (sx * 0.65, sy * 0.65, 38.6)], r=0.22, mat="iron_rust", grp="spire")
    for hz, hw in [(27.5, 3.1), (31.2, 2.4), (35.0, 1.8)]:
        b.box(hw, hw, 0.24, x=0, y=0, z0=hz, mat="cast_iron", grp="spire")
    # Top Summit Lantern Pavilion, Beacon Light & Wireless Telegraph Antenna Mast (44m total)!
    b.box(2.5, 2.5, 1.35, x=0, y=0, z0=38.4, mat="iron_rust", grp="summit")
    b.cyl(0.95, 1.45, x=0, y=0, z0=39.75, segs=12, mat="lamp_glow", grp="summit_beacon")
    b.sphere(0.98, x=0, y=0, z=41.2, segs=12, rings=8, mat="copper_patina", grp="summit")
    b.cyl(0.10, 3.2, x=0, y=0, z0=41.8, segs=8, mat="gold_leaf", grp="summit")
    for lx in (-9.2, 9.2):
        for ly in (-9.2, 9.2):
            b.gas_lamp(lx, ly, 0.28, h=3.8)
    return b.build()


def build_won_grand_clock_tower():
    b = VictorianBuilder("big_ben", "WONDER: Victorian Parliament Clock Tower (Big Ben / Victoria 3, ~24m x 15m x 38.5m)")
    b.yard(23.6, 14.6, 0.26, mat="cobble_warm", curb="stone_trim")
    # Attached Gothic-Revival Palace of Westminster Parliamentary Wing (-X = -4.6)
    b.brick_hall(14.2, 8.8, 9.8, x=-4.0, y=0.6, z0=0.26, wall_mat="stone_sand", trim_mat="stone_trim", pilaster_mat="stone_ashlar", bays_x=6, bays_y=3, floors=3, grp="parliament")
    b.gable_roof(14.2, 8.8, 3.2, x=-4.0, y=0.6, z0=10.06, axis="x", roof_mat="roof_slate", gable_mat="stone_sand")
    for fz in (1.9, 4.8, 7.6):
        b.factory_window_row(-4.0, -3.80, fz, 5, 10.6, w=1.15, h=1.85, face="-y", warm=True, arched=True)
    # Row of delicate Gothic roofline pinnacles along Parliament parapet
    p_pts = [(-10.8 + i * 2.26, -3.8, 10.0) for i in range(7)] + [(-10.8 + i * 2.26, 5.0, 10.0) for i in range(7)]
    b.inst(f"cone(0.28, 0.04, 2.2, segs=4, z0=0) | rot(0,0,45) | {b.m('stone_trim')}", p_pts, grp="pinnacles", tag="pn")
    # ICONIC Soaring Square Gothic-Revival Elizabeth Clock Tower (+X = +6.4, rising to 38.5m)!
    tx, ty = 6.4, 0.6
    b.box(6.6, 6.6, 2.6, x=tx, y=ty, z0=0.26, mat="stone_granite", grp="clock_tower")
    b.brick_hall(6.0, 6.0, 20.6, x=tx, y=ty, z0=2.86, wall_mat="stone_sand", trim_mat="stone_trim", pilaster_mat="stone_ashlar", bays_x=3, bays_y=3, floors=5, grp="clock_tower")
    # Gothic vertical tracery strips up tower shaft
    for fz in (6.4, 11.2, 16.0):
        b.factory_window_row(tx, ty - 3.00, fz, 3, 3.6, w=0.68, h=3.2, face="-y", warm=True, arched=True)
        b.factory_window_row(tx, ty + 3.00, fz, 3, 3.6, w=0.68, h=3.2, face="+y", warm=False, arched=True)
    # Projecting Ornate Belfry Clock Stage (Z=23.4..28.8) with FOUR GIANT GLOWING GOLD-FRAMED CLOCK DIALS!
    b.box(6.8, 6.8, 0.48, x=tx, y=ty, z0=23.4, mat="stone_trim", grp="clock_stage")
    b.box(6.5, 6.5, 5.2, x=tx, y=ty, z0=23.88, mat="stone_sand", grp="clock_stage")
    b.box(7.0, 7.0, 0.55, x=tx, y=ty, z0=28.9, mat="gold_leaf", grp="clock_stage")
    # Four giant illuminated clock faces on -Y, +Y, -X, +X with cast-iron clock hands!
    for sy_d in (-1, 1):
        b.cyl(2.05, 0.24, x=tx, y=ty + sy_d * 3.28, z0=26.45, segs=20, axis="y", mat="clock_face", grp="clock_dials")
        b.pipe(2.22, 1.98, 0.30, x=tx, y=ty + sy_d * 3.30, z0=26.45, segs=20, mat="gold_leaf", grp="clock_dials", rot=(90, 0, 0))
        b.box(0.16, 0.14, 1.45, x=tx + 0.38, y=ty + sy_d * 3.44, z0=26.35, mat="cast_iron", grp="clock_dials", rot=(0, -32, 0))
        b.box(0.20, 0.14, 1.05, x=tx - 0.30, y=ty + sy_d * 3.44, z0=26.35, mat="cast_iron", grp="clock_dials", rot=(0, 52, 0))
    for sx_d in (-1, 1):
        b.cyl(2.05, 0.24, x=tx + sx_d * 3.28, y=ty, z0=26.45, segs=20, axis="x", mat="clock_face", grp="clock_dials")
        b.pipe(2.22, 1.98, 0.30, x=tx + sx_d * 3.30, y=ty, z0=26.45, segs=20, mat="gold_leaf", grp="clock_dials", rot=(0, 90, 0))
        b.box(0.14, 0.16, 1.45, x=tx + sx_d * 3.44, y=ty + 0.38, z0=26.35, mat="cast_iron", grp="clock_dials", rot=(32, 0, 0))
        b.box(0.14, 0.20, 1.05, x=tx + sx_d * 3.44, y=ty - 0.30, z0=26.35, mat="cast_iron", grp="clock_dials", rot=(-52, 0, 0))
    # Steep Gothic Slate Lantern Spire + 4 Corner Spirelets + Golden Ayrton Light Finial (38.5m)!
    b.cone(4.65, 1.65, 4.2, x=tx, y=ty, z0=29.45, segs=4, mat="roof_slate", grp="spire", rotz=45)
    b.box(2.6, 2.6, 1.65, x=tx, y=ty, z0=33.5, mat="lamp_glow", grp="spire")
    b.cone(1.95, 0.10, 3.2, x=tx, y=ty, z0=35.15, segs=4, mat="roof_slate", grp="spire", rotz=45)
    b.cyl(0.08, 1.4, x=tx, y=ty, z0=38.2, segs=8, mat="gold_leaf", grp="spire")
    for sx in (-3.1, 3.1):
        for sy in (-3.1, 3.1):
            b.cone(0.45, 0.05, 2.8, x=tx + sx, y=ty + sy, z0=29.4, segs=4, mat="gold_leaf", grp="spire", rotz=45)
    b.banner(-10.2, -5.6, 0.26, h=6.4, color="flag_crimson")
    b.banner(10.2, -5.6, 0.26, h=6.4, color="flag_navy")
    return b.build()


def build_won_colossus_of_industry():
    b = VictorianBuilder("colossus", "WONDER: Monumental Patina-Bronze Colossus of Liberty & Industry (Victoria 3, ~18m x 18m x 36.5m)")
    b.yard(18.0, 18.0, 0.28, mat="cobble_warm", curb="stone_granite")
    # Star-Fortress Fortified Granite Bastion Base (11-point / double-rotated star!)
    b.box(13.6, 13.6, 3.2, x=0, y=0, z0=0.28, mat="stone_granite", grp="star_fort")
    b.box(13.6, 13.6, 3.2, x=0, y=0, z0=0.28, mat="stone_granite", grp="star_fort", rot=(0, 0, 45))
    b.box(10.6, 10.6, 0.45, x=0, y=0, z0=3.48, mat="stone_trim", grp="star_fort")
    # Monumental Classical Neoclassical Pedestal (Z=3.9..16.2) with arched colonnades!
    b.box(8.8, 8.8, 3.8, x=0, y=0, z0=3.93, mat="stone_ashlar", grp="pedestal")
    b.box(7.6, 7.6, 6.2, x=0, y=0, z0=7.73, mat="stone_sand", grp="pedestal")
    # Classical columns ringing the upper pedestal gallery
    for i in range(4):
        off = -2.4 + i * 1.6
        for sy in (-3.85, 3.85):
            b.cyl(0.22, 3.6, x=off, y=sy, z0=10.2, segs=8, mat="stone_trim", grp="pedestal")
        for sx in (-3.85, 3.85):
            b.cyl(0.22, 3.6, x=sx, y=off, z0=10.2, segs=8, mat="stone_trim", grp="pedestal")
    b.box(8.4, 8.4, 0.95, x=0, y=0, z0=13.9, mat="stone_trim", grp="pedestal")
    b.box(6.4, 6.4, 1.35, x=0, y=0, z0=14.85, mat="stone_ashlar", grp="pedestal")
    # ICONIC Oxidized Patina-Copper Colossus Sculpture rising from Z=16.2 to Z=36.5m!
    # Draped neoclassical flowing robe skirt & belted torso
    b.cone(2.65, 1.55, 8.2, x=0, y=0, z0=16.2, segs=12, mat="copper_patina", grp="statue")
    b.cone(1.65, 1.85, 3.8, x=0, y=0, z0=24.2, segs=12, mat="copper_patina", grp="statue")
    b.box(3.8, 1.65, 1.25, x=0, y=0, z0=27.2, mat="copper_patina", grp="statue")  # broad sculpted shoulders
    # Sculpted toga sash drape across torso
    b.box(1.1, 1.95, 4.4, x=-0.3, y=-0.1, z0=23.6, mat="copper_patina", grp="statue", rot=(0, 26, 0))
    # Head + 7-Ray Radiant Crown Diadem!
    b.cyl(0.55, 0.9, x=0, y=0, z0=28.3, segs=10, mat="copper_patina", grp="statue")
    b.sphere(1.05, x=0, y=0, z=29.9, segs=14, rings=10, scale=(0.92, 1.0, 1.15), mat="copper_patina", grp="statue")
    for deg in (-60, -40, -20, 0, 20, 40, 60):
        rad = math.radians(deg)
        b.tube([(math.sin(rad) * 0.9, -0.35, 30.6 + math.cos(rad) * 0.6),
                (math.sin(rad) * 2.2, -0.45, 30.8 + math.cos(rad) * 1.9)], r=0.10, mat="gold_leaf", grp="statue")
    # Left Arm cradling Industrial Charter Tablet & Brass Cogwheel!
    b.tube([(-1.7, 0, 27.6), (-2.4, -0.6, 25.0), (-1.4, -1.2, 24.4)], r=0.44, mat="copper_patina", grp="statue")
    b.box(1.4, 0.36, 2.2, x=-1.45, y=-1.45, z0=23.8, mat="copper_patina", grp="statue", rot=(0, -14, 12))
    b.pipe(0.85, 0.45, 0.25, x=-1.45, y=-1.68, z0=24.8, segs=12, mat="brass_bright", grp="statue", rot=(90, 0, 12))
    # Right Arm raised high holding the blazing Golden Torch of Enlightenment (36.5m)!
    b.tube([(1.7, 0, 27.8), (2.2, -0.2, 31.2), (1.9, -0.3, 34.0)], r=0.42, mat="copper_patina", grp="statue")
    b.cone(0.32, 0.68, 1.25, x=1.9, y=-0.3, z0=33.8, segs=12, mat="brass_bright", grp="torch_flame")
    b.pipe(0.82, 0.56, 0.22, x=1.9, y=-0.3, z0=34.95, segs=12, mat="copper_patina", grp="torch_flame")
    b.cone(0.56, 0.08, 1.55, x=1.9, y=-0.3, z0=35.10, segs=10, mat="lamp_glow", grp="torch_flame")
    for sx in (-7.6, 7.6):
        b.gas_lamp(sx, -7.6, 0.28, h=4.2)
    return b.build()


def build_won_grand_victorian_terminus():
    b = VictorianBuilder("grand_terminus", "WONDER: Imperial Domed Victorian Grand Railway Terminus (St Pancras / Victoria Terminus, ~36m x 24m x 25m)")
    b.yard(35.6, 23.6, 0.26, mat="cobble_warm", curb="stone_trim")
    # 4 Standard-Gauge Terminus Railway Tracks entering twin monumental glazed cast-iron vaults (+Y)!
    for tx in (-10.8, -6.4, 6.4, 10.8):
        b.rail_track(14.6, x=tx, y=4.2, z0=0.26, axis="y")
    for px in (-13.6, -8.6, 0.0, 8.6, 13.6):
        b.box(2.2, 13.8, 0.92, x=px, y=4.4, z0=0.26, mat="stone_ashlar", grp="platforms")
    # TWIN MONUMENTAL CURVED GLASS & CAST-IRON BARREL TRAIN SHEDS side-by-side (+Y)!
    b.cast_iron_arch_shed(13.8, 13.6, wall_h=5.2, arch_h=6.2, x=-7.4, y=4.4, z0=0.26, ribs=6, axis="y", frame_mat="iron_vic_green", glass_mat="glass_crystal", grp="west_vault")
    b.cast_iron_arch_shed(13.8, 13.6, wall_h=5.2, arch_h=6.2, x=7.4, y=4.4, z0=0.26, ribs=6, axis="y", frame_mat="iron_vic_green", glass_mat="glass_crystal", grp="east_vault")
    # Grand Neo-Baroque / Victorian Gothic Red-Brick & Sandstone Front Palace Headhouse (-Y)!
    b.brick_hall(32.4, 7.4, 10.6, x=0, y=-5.6, z0=0.26, wall_mat="brick_red", trim_mat="stone_trim", pilaster_mat="stone_sand", bays_x=11, bays_y=3, floors=3, grp="palace")
    b.mansard_roof(32.4, 7.4, h=3.2, x=0, y=-5.6, z0=10.86, roof_mat="roof_slate", dormers_x=7)
    for fz in (2.0, 5.2, 8.0):
        b.factory_window_row(-10.2, -9.30, fz, 3, 6.4, w=1.25, h=1.85, face="-y", warm=True)
        b.factory_window_row(10.2, -9.30, fz, 3, 6.4, w=1.25, h=1.85, face="-y", warm=True)
    # Central Triumphant Grand Concourse Pavilion + Giant Ribbed Copper-Patina Dome (25m)!
    b.brick_hall(9.6, 8.6, 13.2, x=0, y=-5.8, z0=0.26, wall_mat="stone_sand", trim_mat="stone_trim", bays_x=3, bays_y=2, floors=3, grp="central_hall")
    # Ornate Grand Arched Clerestory Windows & Entrance Canopy on the Central Sandstone Pavilion (-Y)!
    b.factory_window_row(0, -10.10, 6.2, 3, 6.4, w=1.45, h=4.4, face="-y", warm=True, arched=True)
    b.box(8.8, 2.2, 0.24, x=0, y=-10.9, z0=4.35, mat="iron_vic_green", grp="central_hall")
    b.box(8.4, 1.8, 0.14, x=0, y=-10.9, z0=4.55, mat="glass_crystal", grp="central_hall")
    b.cyl(4.1, 3.8, x=0, y=-5.8, z0=13.46, segs=18, mat="stone_trim", grp="grand_dome")
    b.sphere(4.05, x=0, y=-5.8, z=17.26, segs=18, rings=12, scale=(1.0, 1.0, 1.15), mat="copper_patina", grp="grand_dome")
    b.cyl(0.95, 1.8, x=0, y=-5.8, z0=21.8, segs=10, mat="stone_trim", grp="grand_dome")
    b.cone(1.15, 0.08, 1.65, x=0, y=-5.8, z0=23.5, segs=10, mat="gold_leaf", grp="grand_dome")
    # Flanking Twin Ornate Gothic-Victorian Corner Clock Towers at X=-15.4 and X=+15.4 (22m)!
    for tx in (-15.4, 15.4):
        b.brick_hall(4.4, 5.4, 16.4, x=tx, y=-5.6, z0=0.26, wall_mat="brick_deep", trim_mat="stone_trim", bays_x=1, bays_y=1, floors=4, grp="corner_towers")
        b.cone(3.15, 0.14, 4.8, x=tx, y=-5.6, z0=16.66, segs=4, mat="roof_slate", grp="corner_towers", rotz=45)
        b.cyl(1.05, 0.22, x=tx, y=-8.38, z0=13.8, segs=16, axis="y", mat="clock_face", grp="corner_towers")
        b.pipe(1.14, 1.02, 0.26, x=tx, y=-8.40, z0=13.8, segs=16, mat="gold_leaf", grp="corner_towers", rot=(90, 0, 0))
    # Triple Grand Arched Entry Portals + Two Steam Locomotives parked inside terminus!
    for dx in (-2.6, 0.0, 2.6):
        b.industrial_door(dx, -10.1, 0.26, face="-y", w=2.0, h=3.8, mat="wood_mahogany")
    b.steam_locomotive_prop(x=-6.4, y=4.8, z0=0.46, axis="y", grp="loco_west")
    b.steam_locomotive_prop(x=6.4, y=4.8, z0=0.46, axis="y", grp="loco_east")
    for fx in (-12.2, -5.8, 5.8, 12.2):
        b.gas_lamp(fx, -10.8, 0.26, h=4.2)
    b.banner(-8.6, -11.0, 0.26, h=6.6, color="flag_crimson")
    b.banner(8.6, -11.0, 0.26, h=6.6, color="flag_navy")
    return b.build()


INDUSTRIAL_WONDER_SPECS = [
    {"id": "won_crystal_palace", "name": "奇观：世界博览会水晶宫", "en": "Wonder: 1851 World's Fair Crystal Palace", "category": "wonder", "techIds": ["e2_steel", "e1_glass", "e2_bulb"], "techLabel": "工业奇观 · 万国工业博览会", "roleId": "r23_electrician", "footprint": [34.0, 22.0], "dynamicHooks": ["crystal_palace/flags"], "desc": "《纪元1800》世界博览会标杆：三层退台式铸铁玻璃画廊、巨型中央半圆玻璃铁艺拱顶、双翼玻璃穹顶与万国旗喷泉广场。", "builder": build_won_crystal_palace},
    {"id": "won_iron_tower", "name": "奇观：埃菲尔式巨型铸铁塔", "en": "Wonder: Grand 1889 Wrought-Iron Tower", "category": "wonder", "techIds": ["e2_steel", "t_physics", "t_em"], "techLabel": "工业奇观 · 钢铁工程巅峰", "roleId": "r16_steelworker", "footprint": [20.0, 20.0], "dynamicHooks": ["iron_tower/summit_beacon"], "desc": "44m高纯19世纪铆接锻铁巨塔：四足花岗岩墩基、四面半圆铸铁装饰拱、三层镂空交叉桁架塔身、观景灯台与无线电避雷尖塔。", "builder": build_won_iron_tower},
    {"id": "won_grand_clock_tower", "name": "奇观：维多利亚议会钟楼（大本钟）", "en": "Wonder: Parliament Clock Tower (Big Ben)", "category": "wonder", "techIds": ["e2_build3", "e2_bulb"], "techLabel": "工业奇观 · 帝国议会地标", "roleId": "r19_builder3", "footprint": [23.6, 14.6], "dynamicHooks": ["big_ben/clock_dials", "big_ben/flags"], "desc": "《维多利亚3》地标：38.5m哥特复兴砂岩方塔、四面巨型金框发光大钟盘、四角簇拥尖塔、深青尖锥顶与附属议会拱廊宫殿。", "builder": build_won_grand_clock_tower},
    {"id": "won_colossus_of_industry", "name": "奇观：自由与工业青铜巨像", "en": "Wonder: Patina-Bronze Colossus of Liberty", "category": "wonder", "techIds": ["e2_steel", "e2_bulb", "e1_regime"], "techLabel": "工业奇观 · 文明灯塔巨像", "roleId": "r16_steelworker", "footprint": [18.0, 18.0], "dynamicHooks": ["colossus/torch_flame"], "desc": "星形花岗岩堡垒基座、古典柱廊高碑与氧化铜绿雕塑巨像，头戴七芒金冠、手捧工业齿轮法典、高举36.5m炽亮火炬。", "builder": build_won_colossus_of_industry},
    {"id": "won_grand_victorian_terminus", "name": "奇观：帝国铸铁穹顶蒸汽总站", "en": "Wonder: Imperial Domed Grand Railway Terminus", "category": "wonder", "techIds": ["e2_train", "e2_steel", "e2_bulb"], "techLabel": "工业奇观 · 蒸汽铁路帝国枢纽", "roleId": "r22_train_driver", "footprint": [35.6, 23.6], "dynamicHooks": ["grand_terminus/loco_west_wheels", "grand_terminus/loco_east_wheels"], "desc": "宏伟新巴洛克红砖石雕总站宫殿、25m中央铜绿穹顶、双侧钟楼，后接双跨巨型玻璃铁艺大拱棚并停靠双列蒸汽列车。", "builder": build_won_grand_victorian_terminus},
]
