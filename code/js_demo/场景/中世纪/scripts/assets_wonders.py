# -*- coding: utf-8 -*-
"""
assets_wonders.py — 5 Monumental Era 1 Medieval Wonders (Sculta 0.4.7)
References: Manor Lords, Foundation, Farthest Frontier, Anno 1404, Age of Empires II/IV, Civilization VI.
1. won_gothic_cathedral        — Imperial Gothic Cathedral (Anno 1404 / Civ 6 / AoE IV)
2. won_grand_colosseum         — Grand Stone Colosseum Amphitheater (Civ 6 / Classical-Medieval Monument)
3. won_classical_grand_theater — Grand Classical Royal Opera & Amphitheater Hall
4. won_bronze_guardian_colossus— Monumental Bronze Guardian Knight Colossus (AoE / Civ 6)
5. won_royal_citadel           — Grand Concentric Royal Citadel & Palace Keep (Manor Lords / Foundation / AoE IV)
"""
import math
from sculta_kit import ScultaBuilder, f


def _add_sphere(b, r, x=0, y=0, z=0, segs=16, rings=10, scale=None, mat="copper_patina", grp="dome"):
    nm = b.uid("sp")
    expr = f"sphere({f(r)}, segs={segs}, rings={rings})"
    if scale:
        expr += f" | scale({f(scale[0])}, {f(scale[1])}, {f(scale[2])})"
    expr += f" | move({f(x)}, {f(y)}, {f(z)})"
    b.raw(f"{nm} = {expr} | {b.m(mat)} | {b.g(grp)}")
    return nm


def _add_cone_rot(b, r0, r1, h, x=0, y=0, z0=0, segs=4, rotz=45, mat="roof_slate", grp="roof"):
    nm = b.uid("cn")
    expr = f"cone({f(r0)}, {f(r1)}, {f(h)}, segs={segs}, z0={f(z0)})"
    if abs(rotz) > 1e-4:
        expr += f" | rot(0, 0, {f(rotz)})"
    if abs(x) > 1e-6 or abs(y) > 1e-6:
        expr += f" | move({f(x)}, {f(y)}, 0)"
    b.raw(f"{nm} = {expr} | {b.m(mat)} | {b.g(grp)}")
    return nm


def build_won_gothic_cathedral():
    b = ScultaBuilder("gothic_cathedral", "WONDER: Imperial Gothic Cathedral (Anno 1404 / AoE IV, ~24m x 34m x 34m)")
    b.ground_pad(24.0, 34.0, 0.28, mat="stone_cobble", curb_mat="stone_trim")
    # Stepped grand cathedral stone podium
    b.add_box(20.6, 30.2, 0.65, x=0, y=0.6, z0=0.28, mat="stone_dark", grp="podium")
    b.add_box(11.6, 2.4, 0.40, x=0, y=-15.4, z0=0.28, mat="stone_trim", grp="podium")

    # Main Central Gothic Nave (along Y: y=-11..+10) + High Clerestory + Steep Slate Roof
    b.add_box(8.8, 22.0, 14.2, x=0, y=-0.4, z0=0.93, mat="stone_ashlar", grp="nave")
    b.gable_roof(8.8, 22.0, 5.4, x=0, y=-0.4, z0=15.13, axis="y", overhang=0.35,
                 roof_mat="roof_slate", gable_mat="stone_trim", ridge_mat="copper_patina", grp="nave_roof")
    # Lower Flanking Side Aisles (-X & +X) with lean-to roofs
    for sx in (-6.3, 6.3):
        b.add_box(4.2, 20.6, 7.6, x=sx, y=-0.4, z0=0.93, mat="stone_ashlar", grp="aisles")
        b.shed_roof(4.2, 20.6, 1.8, x=sx, y=-0.4, z_low=8.45, slope_dir=("-x" if sx < 0 else "+x"),
                    overhang=0.25, roof_mat="roof_slate", grp="aisles")

    # Wide Cruciform Transept Arms crossing at Y=+4.2
    b.add_box(20.4, 7.8, 13.8, x=0, y=4.2, z0=0.93, mat="stone_ashlar", grp="transept")
    b.gable_roof(20.4, 7.8, 5.1, x=0, y=4.2, z0=14.73, axis="x", overhang=0.35,
                 roof_mat="roof_slate", gable_mat="stone_trim", ridge_mat="copper_patina", grp="transept")
    # Transept End Rose Windows (-X & +X)
    for sx in (-10.25, 10.25):
        b.add_cyl(2.2, 0.24, x=sx, y=4.2, z0=9.4, segs=16, axis="x", mat="glass_lead", grp="windows")
        b.add_pipe(2.38, 2.08, 0.30, x=sx, y=4.2, z0=9.4, segs=16, mat="stone_trim", grp="windows", rot=(0, 90, 0))

    # Semicircular Gothic Apse Choir at +Y end (+11.0..+15.0) with radiating buttresses
    b.add_cyl(4.4, 13.8, x=0, y=10.6, z0=0.93, segs=12, mat="stone_ashlar", grp="apse")
    b.add_cone(4.65, 0.15, 5.2, x=0, y=10.6, z0=14.73, segs=12, mat="roof_slate", grp="apse")
    # Tall Central Crossing Flèche Spire (copper-patina Gothic needle rising to 31m!)
    b.add_cyl(1.15, 4.2, x=0, y=4.2, z0=19.2, segs=8, mat="copper_patina", grp="fleche")
    b.add_cone(1.35, 0.06, 7.8, x=0, y=4.2, z0=23.4, segs=8, mat="copper_patina", grp="fleche")
    b.add_cyl(0.08, 1.4, x=0, y=4.2, z0=31.0, segs=6, mat="gold_ingot", grp="fleche")

    # 10 PAIRS OF AUTHENTIC GOTHIC FLYING BUTTRESSES lining both nave flanks!
    for by in (-7.2, -4.4, -1.6, 1.2, 8.8):
        for s in (-1, 1):
            bx_out = s * 8.6
            bx_in = s * 4.4
            # Outer stone buttress pier + tall pointed pinnacle finial
            b.add_box(1.15, 1.05, 11.4, x=bx_out, y=by, z0=0.93, mat="stone_trim", grp="buttresses")
            _add_cone_rot(b, 0.72, 0.06, 3.2, x=bx_out, y=by, z0=12.33, segs=4, rotz=45, mat="stone_trim", grp="buttresses")
            # Twin stacked arched flying-buttress struts leaping to clerestory wall!
            b.add_tube([(bx_out, by, 8.4), (s * 6.5, by, 10.6), (bx_in, by, 11.4)], r=0.26, mat="stone_trim", grp="buttresses")
            b.add_tube([(bx_out, by, 10.6), (s * 6.5, by, 12.8), (bx_in, by, 13.8)], r=0.24, mat="stone_trim", grp="buttresses")
            # Warm tall stained-glass lancet clerestory window between buttresses
            b.add_box(0.20, 1.35, 3.8, x=s * 4.45, y=by + 1.3, z0=9.8, mat="window_warm", grp="windows")
            b.add_box(0.24, 0.14, 3.8, x=s * 4.48, y=by + 1.3, z0=9.8, mat="stone_trim", grp="windows")

    # ICONIC WESTWORK FACADE (-Y = -12.6): Twin Soaring 34m Gothic Bell Towers + Giant Rose Window + Triple Portals!
    b.add_box(15.2, 3.6, 17.5, x=0, y=-12.2, z0=0.93, mat="stone_ashlar", grp="westwork")
    # Giant Central Gothic Rose Window (Z=11.6) with radiating stone mullions & stained glass!
    b.add_cyl(2.65, 0.28, x=0, y=-14.05, z0=11.8, segs=20, axis="y", mat="glass_lead", grp="rose_window")
    b.add_cyl(1.45, 0.32, x=0, y=-14.08, z0=11.8, segs=16, axis="y", mat="window_warm", grp="rose_window")
    b.add_pipe(2.86, 2.52, 0.36, x=0, y=-14.10, z0=11.8, segs=20, mat="stone_trim", grp="rose_window", rot=(90, 0, 0))
    for i in range(6):
        ang = i * 30.0
        b.add_box(5.1, 0.14, 0.14, x=0, y=-14.14, z0=11.73, mat="stone_trim", grp="rose_window", rot=(0, ang, 0))
    # Triple Recessed Pointed Gothic Entrance Portals (-Y) with stone gables!
    for px, pw, ph in [(-4.8, 2.3, 4.4), (0.0, 3.2, 5.6), (4.8, 2.3, 4.4)]:
        b.add_box(pw + 0.8, 0.95, ph + 0.5, x=px, y=-14.2, z0=0.93, mat="stone_trim", grp="portals")
        b.add_box(pw, 0.35, ph, x=px, y=-14.55, z0=0.93, mat="timber_dark", grp="portals")
        _add_cone_rot(b, (pw + 0.9) * 0.55, 0.08, 2.4, x=px, y=-14.3, z0=0.93 + ph + 0.5, segs=4, rotz=45, mat="stone_trim", grp="portals")

    # Twin Soaring West Gothic Bell Towers at X = -5.6 & +5.6 (rising to 34m!)
    for tx in (-5.6, 5.6):
        b.add_box(4.8, 4.8, 23.2, x=tx, y=-12.2, z0=0.93, mat="stone_ashlar", grp="bell_towers")
        # Horizontal Gothic cornice bands & corner buttress pilasters
        for cz in (8.5, 14.8, 19.6, 24.0):
            b.add_box(5.2, 5.2, 0.38, x=tx, y=-12.2, z0=cz, mat="stone_trim", grp="bell_towers")
        # Twin tall louvered belfry lancets on front & outer side
        for ox in (-0.95, 0.95):
            b.add_box(0.85, 0.24, 3.6, x=tx + ox, y=-14.62, z0=19.9, mat="stone_dark", grp="bell_towers")
            b.add_box(0.85, 0.24, 3.2, x=tx + ox, y=-14.62, z0=15.3, mat="window_warm", grp="bell_towers")
        # Steep Octagonal Gothic Needle Spires + 4 Corner Pinnacles + Golden Crosses (34.2m)!
        b.add_cone(2.55, 0.14, 9.2, x=tx, y=-12.2, z0=24.3, segs=8, mat="roof_slate", grp="spires")
        b.add_cyl(0.08, 1.4, x=tx, y=-12.2, z0=33.3, segs=6, mat="gold_ingot", grp="spires")
        b.add_box(0.75, 0.10, 0.12, x=tx, y=-12.2, z0=34.1, mat="gold_ingot", grp="spires")
        for sx in (-2.2, 2.2):
            for sy in (-2.2, 2.2):
                _add_cone_rot(b, 0.45, 0.04, 3.2, x=tx + sx, y=-12.2 + sy, z0=24.3, segs=4, rotz=45, mat="stone_trim", grp="spires")

    b.banner_pole(-9.4, -15.6, 0.28, h=5.6, color_mat="cloth_blue")
    b.banner_pole(9.4, -15.6, 0.28, h=5.6, color_mat="cloth_red")
    return b.build()


def build_won_grand_colosseum():
    b = ScultaBuilder("grand_colosseum", "WONDER: Monumental Elliptical Stone Colosseum Amphitheater (~34m x 28m x 16.5m)")
    b.ground_pad(34.0, 28.0, 0.26, mat="stone_cobble", curb_mat="stone_trim")

    # Elliptical parameters: outer Rx=15.2, Ry=12.2; inner arena Rx=8.4, Ry=6.2
    segs = 24
    rx_o, ry_o = 14.8, 11.8
    rx_m, ry_m = 11.8, 9.2
    rx_i, ry_i = 8.4, 6.2

    # Golden Sandy Arena Floor (elliptical cylinder via scaled cyl)
    nm_ar = b.uid("arena")
    b.raw(f"{nm_ar} = cyl(1.0, 0.35, segs=24, z0=0.26) | scale({f(rx_i + 0.5)}, {f(ry_i + 0.5)}, 1.0) | {b.m('sand_gold')} | {b.g('arena')}")
    # Wooden Arena Trapdoor Grates & Low Podium Wall ringing the arena
    b.add_box(4.2, 2.6, 0.12, x=0, y=0, z0=0.60, mat="wood_plank", grp="arena")
    b.add_box(2.0, 2.0, 0.14, x=-4.4, y=0, z0=0.60, mat="wood_oak", grp="arena")
    b.add_box(2.0, 2.0, 0.14, x=4.4, y=0, z0=0.60, mat="wood_oak", grp="arena")

    # Stepped Elliptical Stone Cavea Seating Bowl (5 concentric ascending stone seating tiers!)
    for tier in range(5):
        frac = tier / 4.0
        rx_t = rx_i + (rx_m - rx_i) * frac + 0.4
        ry_t = ry_i + (ry_m - ry_i) * frac + 0.4
        zt = 0.60 + tier * 1.45
        nm_p = b.uid("seat")
        b.raw(f"{nm_p} = pipe(1.0, 0.87, 1.48, segs=24, z0={f(zt)}) | scale({f(rx_t + 1.4)}, {f(ry_t + 1.4)}, 1.0) | {b.m('stone_ashlar' if tier % 2 == 0 else 'stone_trim')} | {b.g('cavea')}")

    # ICONIC 4-STORY ARCHED ELLIPTICAL OUTER TRAVERTINE FACADE WALL!
    # Built as 24 monumental radial piers + 3 stacked arched spandrel cornice bands + 4th-story attic + velarium poles!
    tier_zs = [(0.26, 3.6), (3.86, 3.5), (7.36, 3.4), (10.76, 3.6)]
    for t_idx, (z_bot, h_tier) in enumerate(tier_zs):
        # Continuous elliptical ring cornice band at top of each story
        nm_c = b.uid("corn")
        b.raw(f"{nm_c} = pipe(1.0, 0.90, 0.44, segs=24, z0={f(z_bot + h_tier - 0.36)}) | scale({f(rx_o + 0.55)}, {f(ry_o + 0.55)}, 1.0) | {b.m('stone_trim')} | {b.g('arcade')}")
        # Solid elliptical spandrel wall band just below cornice (creates crisp rhythmic shadow arches!)
        if t_idx < 3:
            nm_sp = b.uid("spnd")
            b.raw(f"{nm_sp} = pipe(1.0, 0.91, 1.05, segs=24, z0={f(z_bot + h_tier - 1.38)}) | scale({f(rx_o + 0.35)}, {f(ry_o + 0.35)}, 1.0) | {b.m('stone_ashlar')} | {b.g('arcade')}")
        else:
            # 4th story continuous Attic Masonry Wall (classic Roman Colosseum silhouette!)
            nm_at = b.uid("attic")
            b.raw(f"{nm_at} = pipe(1.0, 0.91, {f(h_tier - 0.32)}, segs=24, z0={f(z_bot)}) | scale({f(rx_o + 0.35)}, {f(ry_o + 0.35)}, 1.0) | {b.m('stone_ashlar')} | {b.g('arcade')}")

    # 24 Monumental Radial Arcade Piers + Engaged Half-Columns + Velarium Mast Poles around the perimeter!
    for i in range(segs):
        ang = 2.0 * math.pi * i / segs
        px = math.cos(ang) * rx_o
        py = math.sin(ang) * ry_o
        deg_z = math.degrees(ang)
        # Main vertical pier through all 3 arched tiers (Z=0.26..11.0)
        b.add_box(1.55, 1.35, 10.6, x=px, y=py, z0=0.26, mat="stone_ashlar", grp="piers", rot=(0, 0, deg_z))
        # Engaged exterior travertine half-column pilaster
        ox = math.cos(ang) * (rx_o + 0.72)
        oy = math.sin(ang) * (ry_o + 0.72)
        b.add_cyl(0.28, 13.8, x=ox, y=oy, z0=0.26, segs=8, mat="stone_trim", grp="piers")
        # Recessed dark archway interior backing between piers on ground tier
        ang_mid = ang + math.pi / segs
        mx = math.cos(ang_mid) * (rx_o - 0.45)
        my = math.sin(ang_mid) * (ry_o - 0.45)
        b.add_box(0.45, 2.35, 6.2, x=mx, y=my, z0=0.26, mat="stone_dark", grp="arcade_shadow", rot=(0, 0, math.degrees(ang_mid)))
        # Velarium wooden awning masts rising cleanly from 4th-story attic crown!
        b.add_cyl(0.08, 2.6, x=ox, y=oy, z0=13.9, segs=6, mat="timber_dark", grp="velarium")

    # 4 Grand Triumphal Cardinal Entrance Portals (N/S/E/W) + Royal Imperial Box with Crimson Canopy!
    for gx, gy, grz in [(0, -(ry_o + 0.9), 0), (0, (ry_o + 0.9), 0), (-(rx_o + 0.9), 0, 90), ((rx_o + 0.9), 0, 90)]:
        b.add_box(4.6, 1.6, 5.2, x=gx, y=gy, z0=0.26, mat="stone_trim", grp="portals", rot=(0, 0, grz))
        b.add_box(2.8, 1.75, 3.8, x=gx, y=gy, z0=0.26, mat="stone_dark", grp="portals", rot=(0, 0, grz))
    # Imperial Box & Crimson Cloth Shade Canopy overlooking the arena on +Y side
    b.add_box(5.6, 3.2, 2.4, x=0, y=ry_i + 1.8, z0=2.6, mat="stone_trim", grp="imperial_box")
    b.add_box(6.0, 3.6, 0.25, x=0, y=ry_i + 1.8, z0=7.6, mat="cloth_red", grp="imperial_box")
    for sx in (-2.6, 2.6):
        b.add_cyl(0.14, 2.6, x=sx, y=ry_i + 0.5, z0=5.0, segs=8, mat="gold_ingot", grp="imperial_box")
    # Tournament Banners & Braziers flanking the South main entrance (-Y)
    b.banner_pole(-5.4, -13.4, 0.26, h=5.4, color_mat="cloth_red")
    b.banner_pole(5.4, -13.4, 0.26, h=5.4, color_mat="cloth_red")
    b.campfire(-3.2, -13.2, 0.26, grp="brazier_l")
    b.campfire(3.2, -13.2, 0.26, grp="brazier_r")
    return b.build()


def build_won_classical_grand_theater():
    b = ScultaBuilder("grand_theater", "WONDER: Grand Classical & Renaissance Royal Opera Theater (~28m x 24m x 19.5m)")
    b.ground_pad(28.0, 24.0, 0.26, mat="stone_cobble", curb_mat="stone_trim")
    # Grand Classical Raised Ashlar Podium + Ceremonial Wide Front Staircase (-Y)
    b.add_box(22.4, 20.0, 1.65, x=0, y=-0.2, z0=0.26, mat="stone_dark", grp="podium")
    b.add_box(14.2, 2.4, 1.15, x=0, y=-10.6, z0=0.26, mat="stone_trim", grp="steps")
    b.add_box(14.6, 1.4, 0.58, x=0, y=-11.5, z0=0.26, mat="stone_trim", grp="steps")

    # Rear Grand Opera House Rectangular Stage Fly-Tower (+Y = +5.6) with Hipped Terracotta Roof
    b.add_box(18.6, 8.6, 10.8, x=0, y=5.4, z0=1.91, mat="plaster_cream", grp="stage_house")
    b.hip_roof(18.6, 8.6, 3.6, x=0, y=5.4, z0=12.71, overhang=0.50, roof_mat="roof_terracotta", ridge_mat="gold_ingot", grp="stage_roof")
    # Flanking Curved/Rect Side Gallery Wings
    for sx in (-8.4, 8.4):
        b.add_box(4.6, 12.2, 8.2, x=sx, y=-0.4, z0=1.91, mat="plaster_warm", grp="wings")
        b.hip_roof(4.6, 12.2, 2.2, x=sx, y=-0.4, z0=10.11, overhang=0.35, roof_mat="roof_terracotta", grp="wings")
        for wy in (-4.0, -1.2, 1.6, 4.4):
            b.add_box(0.22, 1.35, 2.8, x=sx + (2.32 if sx > 0 else -2.32), y=wy, z0=5.2, mat="window_warm", grp="windows")

    # ICONIC CENTRAL SEMICIRCULAR / ROTUNDA AUDITORIUM & RIBBED COPPER-PATINA + TERRACOTTA DOME!
    b.add_cyl(7.4, 9.6, x=0, y=0.2, z0=1.91, segs=20, mat="stone_ashlar", grp="rotunda")
    b.add_pipe(7.75, 7.20, 0.52, x=0, y=0.2, z0=11.1, segs=20, mat="stone_trim", grp="rotunda")
    # Upper Clerestory Drum with 12 Engaged Columns & Warm Glowing Gallery Windows!
    b.add_cyl(5.6, 2.8, x=0, y=0.2, z0=11.5, segs=20, mat="plaster_cream", grp="dome")
    for i in range(12):
        ang = 2.0 * math.pi * i / 12.0
        b.add_cyl(0.22, 2.7, x=math.cos(ang) * 5.72, y=0.2 + math.sin(ang) * 5.72, z0=11.5, segs=8, mat="stone_trim", grp="dome")
    b.add_pipe(5.92, 5.45, 0.36, x=0, y=0.2, z0=14.1, segs=20, mat="stone_trim", grp="dome")
    # Monumental Ribbed Patina-Copper Dome + Golden Apollo Cupola Lantern (19.5m)!
    _add_sphere(b, 5.55, x=0, y=0.2, z=14.3, segs=20, rings=12, scale=(1.0, 1.0, 0.72), mat="copper_patina", grp="dome")
    b.add_cyl(1.15, 1.6, x=0, y=0.2, z0=17.9, segs=12, mat="stone_trim", grp="dome")
    b.add_cone(1.32, 0.08, 1.45, x=0, y=0.2, z0=19.4, segs=12, mat="gold_ingot", grp="dome")

    # GRAND CLASSICAL 8-COLUMN CORINTHIAN PORTICO & SCULPTED PEDIMENT (-Y Front Facade)!
    b.add_box(13.4, 4.4, 8.6, x=0, y=-5.6, z0=1.91, mat="stone_ashlar", grp="foyer")
    # Triple Warm Glowing Grand Foyer Entrance Arches recessed behind colonnade
    for dx in (-3.6, 0.0, 3.6):
        b.add_box(2.2, 0.36, 4.2, x=dx, y=-7.82, z0=1.91, mat="window_warm", grp="foyer")
        b.add_box(2.5, 0.24, 0.32, x=dx, y=-7.86, z0=6.11, mat="stone_trim", grp="foyer")
    # 8 Monumental Classical Columns standing proudly in front of the foyer wall (y=-9.55, z0=1.91)!
    col_pts = [(-5.6 + i * 1.6, -9.55, 1.91) for i in range(8)]
    b.add_inst(f"cyl(0.36, 7.6, segs=12, z0=0) | {b.m('stone_trim')}", col_pts, grp="portico", tag="cl")
    # Entablature Architrave + Triangular Classical Pediment with Golden Lyre Medallion!
    b.add_box(14.4, 4.2, 0.95, x=0, y=-8.0, z0=9.51, mat="stone_trim", grp="portico")
    b.gable_roof(14.2, 4.2, 3.2, x=0, y=-8.0, z0=10.46, axis="y", overhang=0.32,
                 roof_mat="roof_terracotta", gable_mat="stone_trim", ridge_mat="gold_ingot",
                 grp="portico", with_timber_barge=False)
    b.add_cyl(0.92, 0.26, x=0, y=-10.22, z0=11.7, segs=16, axis="y", mat="gold_ingot", grp="portico")

    # Classical Plaza Statues / Banners & Glowing Braziers
    b.banner_pole(-9.8, -11.4, 0.26, h=5.4, color_mat="cloth_red")
    b.banner_pole(9.8, -11.4, 0.26, h=5.4, color_mat="cloth_gold")
    b.campfire(-8.0, -11.2, 0.26, grp="brazier_l")
    b.campfire(8.0, -11.2, 0.26, grp="brazier_r")
    return b.build()


def build_won_bronze_guardian_colossus():
    b = ScultaBuilder("bronze_colossus", "WONDER: Monumental Bronze Guardian Knight Colossus (~18m x 18m x 32.5m)")
    b.ground_pad(18.0, 18.0, 0.30, mat="stone_cobble", curb_mat="stone_dark")

    # Terraced Octagonal Fortified Harbor Stone Plinth (Z=0.30..3.6)
    b.add_cyl(8.2, 2.2, x=0, y=0, z0=0.30, segs=8, mat="stone_dark", grp="plinth")
    b.add_cyl(7.4, 1.3, x=0, y=0, z0=2.50, segs=8, mat="stone_ashlar", grp="plinth")
    # Monumental Tapered Sanctuary Pedestal with 4 Corner Buttresses & 4 Eternal Fire Braziers!
    b.add_box(7.8, 7.8, 6.2, x=0, y=0, z0=3.80, mat="stone_ashlar", grp="pedestal")
    b.add_box(8.4, 8.4, 0.65, x=0, y=0, z0=9.90, mat="stone_trim", grp="pedestal")
    b.add_box(6.6, 6.6, 1.85, x=0, y=0, z0=10.55, mat="stone_dark", grp="pedestal")
    # 4 corner stone buttress pedestals topped with eternal flaming bronze fire braziers!
    for sx in (-4.4, 4.4):
        for sy in (-4.4, 4.4):
            b.add_box(2.0, 2.0, 4.6, x=sx, y=sy, z0=2.50, mat="stone_trim", grp="pedestal")
            b.add_cone(0.75, 0.42, 0.72, x=sx, y=sy, z0=7.10, segs=10, mat="copper_aged", grp="braziers")
            b.add_cone(0.56, 0.06, 1.35, x=sx, y=sy, z0=7.75, segs=8, mat="fire_ember", grp="brazier_flames")

    # ICONIC 20m TALL WEATHERED BRONZE & PATINA-COPPER GUARDIAN KNIGHT COLOSSUS (Z=12.4..32.5m)!
    # Armored Legs & Greaves planted firmly on pedestal
    for sx in (-1.35, 1.35):
        b.add_box(1.75, 2.4, 0.85, x=sx, y=-0.25, z0=12.4, mat="copper_aged", grp="statue")  # armored sabaton boots
        b.add_cone(0.88, 0.72, 6.4, x=sx, y=0, z0=13.1, segs=10, mat="copper_patina", grp="statue")
        b.add_box(1.15, 1.15, 0.75, x=sx, y=-0.35, z0=16.0, mat="gold_ingot", grp="statue")  # knee poleyns
    # Armored Tassets & Sculpted Breastplate Cuirass
    b.add_cone(2.25, 1.65, 2.8, x=0, y=0, z0=19.2, segs=10, mat="copper_aged", grp="statue")
    b.add_box(4.2, 2.4, 4.6, x=0, y=0, z0=21.8, mat="copper_patina", grp="statue")
    b.add_box(2.4, 0.35, 3.2, x=0, y=-1.26, z0=22.4, mat="gold_ingot", grp="statue")  # golden chest cross plate
    # Flowing Sculpted Heroic Back Cloak cascading down behind legs!
    b.add_box(4.8, 0.55, 11.4, x=0, y=1.55, z0=14.4, mat="copper_aged", grp="statue", rot=(10, 0, 0))
    # Massive Sculpted Shoulder Pauldrons
    for sx in (-2.55, 2.55):
        _add_sphere(b, 1.25, x=sx, y=0, z=25.9, segs=12, rings=8, scale=(1.1, 1.0, 0.9), mat="copper_aged", grp="statue")
    # Great-Helm Crowned Head with Radiant Imperial Crown!
    b.add_cyl(0.68, 1.0, x=0, y=0, z0=26.3, segs=10, mat="copper_patina", grp="statue")
    b.add_cyl(1.12, 2.25, x=0, y=0, z0=27.2, segs=10, mat="copper_patina", grp="statue")
    b.add_box(1.65, 0.32, 0.35, x=0, y=-1.10, z0=28.35, mat="stone_dark", grp="statue")  # knight visor slit
    b.add_pipe(1.22, 1.05, 0.58, x=0, y=0, z0=29.2, segs=10, mat="gold_ingot", grp="statue")
    for k in range(5):
        ang = math.radians(-60 + k * 30)
        b.add_cone(0.18, 0.04, 0.95, x=math.sin(ang) * 1.12, y=-math.cos(ang) * 1.12, z0=29.75, segs=4, mat="gold_ingot", grp="statue")

    # Left Arm resting on Monumental Heraldic Kite Shield (-X) emblazoned with Golden Cross!
    b.add_tube([(-2.5, 0, 25.8), (-3.1, -0.5, 22.8), (-2.6, -1.2, 20.6)], r=0.52, mat="copper_patina", grp="statue")
    b.add_box(2.7, 0.45, 5.8, x=-2.7, y=-1.65, z0=15.4, mat="copper_aged", grp="shield", rot=(0, 0, -14))
    b.add_box(0.42, 0.54, 4.8, x=-2.7, y=-1.75, z0=15.9, mat="gold_ingot", grp="shield", rot=(0, 0, -14))
    b.add_box(2.1, 0.54, 0.42, x=-2.7, y=-1.75, z0=18.8, mat="gold_ingot", grp="shield", rot=(0, 0, -14))

    # Right Arm raised high gripping a Towering Upright Golden-Hilted Greatsword (reaching 32.5m)!
    b.add_tube([(2.5, 0, 25.8), (3.4, -0.6, 26.8), (3.2, -1.2, 28.4)], r=0.50, mat="copper_patina", grp="statue")
    # Greatsword Pommel, Grip, Wide Crossguard, and Gleaming Blade pointing straight to heaven!
    b.add_cyl(0.24, 2.4, x=3.2, y=-1.35, z0=26.4, segs=8, mat="copper_aged", grp="sword")
    b.add_box(2.6, 0.36, 0.38, x=3.2, y=-1.35, z0=28.8, mat="gold_ingot", grp="sword")
    b.add_box(0.52, 0.18, 6.2, x=3.2, y=-1.35, z0=29.15, mat="gold_ingot", grp="sword")
    _add_cone_rot(b, 0.36, 0.04, 1.25, x=3.2, y=-1.35, z0=35.35, segs=4, rotz=45, mat="gold_ingot", grp="sword")

    b.banner_pole(-6.8, -7.2, 0.30, h=5.2, color_mat="cloth_blue")
    b.banner_pole(6.8, -7.2, 0.30, h=5.2, color_mat="cloth_red")
    return b.build()


def build_won_royal_citadel():
    b = ScultaBuilder("royal_citadel", "WONDER: Grand Concentric Royal Citadel & Palace Fortress (~34m x 30m x 28m)")
    b.ground_pad(34.0, 30.0, 0.28, mat="grass_yard", curb_mat="stone_dark")
    # Raised Fortified Escarpment Plateau + Moat Water Strip across Front (-Y)
    b.add_box(33.2, 4.2, 0.16, x=0, y=-12.4, z0=0.28, mat="water_pond", grp="water")
    b.add_box(30.4, 22.8, 1.35, x=0, y=1.6, z0=0.28, mat="stone_dark", grp="escarpment")
    # Stone Moat Causeway Bridge crossing water straight into Barbican Gatehouse (-Y)
    b.add_box(4.8, 5.4, 1.45, x=0, y=-11.8, z0=0.28, mat="stone_cobble", grp="bridge")
    for sx in (-2.2, 2.2):
        b.add_box(0.45, 5.4, 0.95, x=sx, y=-11.8, z0=1.73, mat="stone_trim", grp="bridge")

    # OUTER CONCENTRIC CURTAIN WALL (28.4m x 20.6m) with Battlement Merlons!
    cz = 1.63
    wh = 6.2
    b.add_box(28.4, 1.45, wh, x=0, y=11.6, z0=cz, mat="stone_ashlar", grp="outer_wall")
    b.add_box(1.45, 20.6, wh, x=-13.8, y=1.6, z0=cz, mat="stone_ashlar", grp="outer_wall")
    b.add_box(1.45, 20.6, wh, x=13.8, y=1.6, z0=cz, mat="stone_ashlar", grp="outer_wall")
    # Front curtain wall segments flanking Barbican Gatehouse
    b.add_box(9.6, 1.45, wh, x=-9.0, y=-8.4, z0=cz, mat="stone_ashlar", grp="outer_wall")
    b.add_box(9.6, 1.45, wh, x=9.0, y=-8.4, z0=cz, mat="stone_ashlar", grp="outer_wall")
    # Instanced Battlement Merlons crowning all 4 outer curtain walls
    merlons = [(x, 11.6, cz + wh) for x in [-12.0 + i * 2.0 for i in range(13)]]
    merlons += [(-13.8, y, cz + wh) for y in [-6.4 + i * 2.0 for i in range(9)]]
    merlons += [(13.8, y, cz + wh) for y in [-6.4 + i * 2.0 for i in range(9)]]
    b.add_inst(f"box(0.95, 0.95, 0.95, z0=0) | {b.m('stone_trim')}", merlons, grp="merlons", tag="mr")

    # 4 MASSIVE ROUND CORNER DRUM TOWERS with Steep Slate Witch-Hat Roofs & Gold Finials!
    for tx in (-13.8, 13.8):
        for ty in (-8.4, 11.6):
            b.add_cyl(2.65, 11.2, x=tx, y=ty, z0=cz, segs=14, mat="stone_ashlar", grp="corner_towers")
            b.add_pipe(2.92, 2.45, 1.05, x=tx, y=ty, z0=cz + 10.6, segs=14, mat="stone_trim", grp="corner_towers")
            b.add_cone(3.15, 0.14, 5.4, x=tx, y=ty, z0=cz + 11.65, segs=14, mat="roof_slate", grp="corner_towers")
            b.add_cyl(0.08, 1.15, x=tx, y=ty, z0=cz + 16.9, segs=6, mat="gold_ingot", grp="corner_towers")

    # FRONT TWIN-TOWERED BARBICAN GATEHOUSE (-Y = -8.4) with Portcullis & Crimson Royal Banners!
    for gx in (-3.2, 3.2):
        b.add_cyl(2.1, 10.6, x=gx, y=-8.6, z0=cz, segs=12, mat="stone_ashlar", grp="barbican")
        b.add_cone(2.45, 0.12, 4.4, x=gx, y=-8.6, z0=cz + 10.6, segs=12, mat="roof_slate", grp="barbican")
    b.add_box(5.6, 3.2, 4.2, x=0, y=-8.4, z0=cz + 4.4, mat="stone_trim", grp="barbican")
    b.add_box(3.4, 0.35, 4.4, x=0, y=-9.8, z0=cz, mat="iron_forged", grp="barbican")  # iron portcullis gate

    # INNER ELEVATED ROYAL PALACE BAILEY + TOWERING 28m ROYAL GREAT DONJON KEEP!
    b.add_box(22.4, 15.2, 1.4, x=0, y=2.6, z0=cz, mat="stone_cobble", grp="inner_bailey")
    iz = cz + 1.4
    # Attached Royal Great Hall & Feasting Wing (-X = -5.2) with Steep Terracotta Roof & Warm Arched Windows
    b.add_box(9.8, 8.6, 8.4, x=-5.0, y=3.2, z0=iz, mat="plaster_cream", grp="great_hall")
    b.gable_roof(9.8, 8.6, 4.2, x=-5.0, y=3.2, z0=iz + 8.4, axis="x", overhang=0.45,
                 roof_mat="roof_terracotta", gable_mat="stone_trim", grp="great_hall")
    for wx in (-8.2, -5.8, -3.4):
        b.add_box(1.15, 0.22, 2.8, x=wx, y=-1.12, z0=iz + 4.2, mat="window_warm", grp="great_hall")
        b.add_box(1.15, 0.22, 1.8, x=wx, y=-1.12, z0=iz + 1.4, mat="window_warm", grp="great_hall")

    # MONUMENTAL 5-STORY ROYAL GREAT DONJON KEEP (+X = +3.8, rising to 28m!)
    kx, ky = 3.8, 3.4
    b.add_box(9.6, 9.6, 17.6, x=kx, y=ky, z0=iz, mat="stone_ashlar", grp="donjon")
    b.add_box(10.2, 10.2, 0.55, x=kx, y=ky, z0=iz + 17.4, mat="stone_trim", grp="donjon")
    # Steep Royal Blue-Slate Hipped Roof + Golden Crown Cupola on Donjon (28.2m)!
    b.hip_roof(9.6, 9.6, 5.4, x=kx, y=ky, z0=iz + 17.95, overhang=0.45, roof_mat="roof_slate", ridge_mat="gold_ingot", grp="donjon")
    b.add_cyl(0.08, 2.2, x=kx, y=ky, z0=iz + 23.2, segs=6, mat="gold_ingot", grp="donjon")
    b.add_box(0.08, 1.6, 1.0, x=kx, y=ky - 0.85, z0=iz + 24.1, mat="cloth_red", grp="flags")
    # 4 Bartizan Corner Turrets clinging to the Great Donjon Keep!
    for sx in (-4.8, 4.8):
        for sy in (-4.8, 4.8):
            b.add_cyl(1.35, 19.2, x=kx + sx, y=ky + sy, z0=iz, segs=10, mat="stone_trim", grp="donjon")
            b.add_cone(1.65, 0.10, 3.8, x=kx + sx, y=ky + sy, z0=iz + 19.2, segs=10, mat="roof_slate", grp="donjon")
    # Royal Great Keep Warm Glowing Gothic Hall Windows
    for fz in (5.2, 10.4, 14.4):
        for ox in (-2.2, 0.0, 2.2):
            b.add_box(1.05, 0.24, 2.3, x=kx + ox, y=ky - 4.82, z0=iz + fz, mat="window_warm", grp="donjon_win")
            b.add_box(1.05, 0.24, 2.3, x=kx + ox, y=ky + 4.82, z0=iz + fz, mat="window_warm", grp="donjon_win")

    b.banner_pole(-4.8, -10.8, 0.28, h=5.6, color_mat="cloth_red")
    b.banner_pole(4.8, -10.8, 0.28, h=5.6, color_mat="cloth_gold")
    return b.build()


MEDIEVAL_WONDER_SPECS = [
    {
        "id": "won_gothic_cathedral",
        "name": "奇观：帝国哥特式大教堂",
        "en": "Wonder: Imperial Gothic Cathedral",
        "category": "wonder",
        "techIds": ["e1_stone_proc", "e1_glass", "e1_regime"],
        "techLabel": "中世纪奇观 · 宗教建筑巅峰",
        "roleId": "r13_noble_guard",
        "footprint": [24.0, 34.0],
        "dynamicHooks": ["gothic_cathedral/flags"],
        "desc": "参考《纪元1404》《文明6》《帝国时代4》：34m双尖塔西立面、巨型彩绘玫瑰花窗、三连尖拱圣门、10对飞扶壁、十字耳堂与铜绿交叉塔尖。",
        "builder": build_won_gothic_cathedral,
    },
    {
        "id": "won_grand_colosseum",
        "name": "奇观：巨型石砌圆形斗兽场",
        "en": "Wonder: Grand Stone Colosseum",
        "category": "wonder",
        "techIds": ["e1_stone_proc", "e1_regime"],
        "techLabel": "中世纪奇观 · 史诗竞技丰碑",
        "roleId": "r13_noble_guard",
        "footprint": [34.0, 28.0],
        "dynamicHooks": ["grand_colosseum/brazier_l_flame", "grand_colosseum/brazier_r_flame", "grand_colosseum/flags"],
        "desc": "参考《文明6》经典奇观：24柱廊四层椭圆洞石拱廊外墙、顶层遮阳桅杆、五阶环形看台、黄沙竞技场木质机关与皇家猩红观礼台。",
        "builder": build_won_grand_colosseum,
    },
    {
        "id": "won_classical_grand_theater",
        "name": "奇观：皇家古典大歌剧院",
        "en": "Wonder: Grand Classical Royal Theater",
        "category": "wonder",
        "techIds": ["e1_stone_proc", "e1_glass", "e1_paper"],
        "techLabel": "中世纪奇观 · 艺术文化殿堂",
        "roleId": "r14_sage_scholar",
        "footprint": [28.0, 24.0],
        "dynamicHooks": ["grand_theater/brazier_l_flame", "grand_theater/brazier_r_flame", "grand_theater/flags"],
        "desc": "参考古典文艺复兴歌剧殿堂：八柱科林斯柱廊门厅与山花徽记、十二柱采光鼓座、氧化铜绿大穹顶、红瓦舞台塔楼与广场火盆。",
        "builder": build_won_classical_grand_theater,
    },
    {
        "id": "won_bronze_guardian_colossus",
        "name": "奇观：巨型青铜守护神雕像",
        "en": "Wonder: Bronze Guardian Colossus",
        "category": "wonder",
        "techIds": ["e1_copper_smelt", "e1_iron_smelt", "e1_regime"],
        "techLabel": "中世纪奇观 · 青铜铸造巨像",
        "roleId": "r07_blacksmith",
        "footprint": [18.0, 18.0],
        "dynamicHooks": ["bronze_colossus/brazier_flames", "bronze_colossus/flags"],
        "desc": "参考《帝国时代》《文明6》海港巨像：八角石砌堡垒台基、四角长明火盆圣座、35m高氧化铜绿甲胄骑士巨像，手擎金十字大盾与擎天巨剑。",
        "builder": build_won_bronze_guardian_colossus,
    },
    {
        "id": "won_royal_citadel",
        "name": "奇观：宏伟皇家城堡要塞",
        "en": "Wonder: Grand Concentric Royal Citadel",
        "category": "wonder",
        "techIds": ["e1_stone_proc", "e1_regime", "e1_iron_smelt"],
        "techLabel": "中世纪奇观 · 封建王权要塞",
        "roleId": "r13_noble_guard",
        "footprint": [34.0, 30.0],
        "dynamicHooks": ["royal_citadel/flags"],
        "desc": "参考《庄园领主》《奠基》《帝国时代4》：护城河石桥、双塔瓮城吊闸、四圆角女巫帽塔楼外城墙、内堡宴会大殿与28m五层四角悬挑塔王室大主堡。",
        "builder": build_won_royal_citadel,
    },
]
