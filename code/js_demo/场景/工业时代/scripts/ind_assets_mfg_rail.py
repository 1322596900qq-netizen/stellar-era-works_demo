# -*- coding: utf-8 -*-
"""
ind_assets_mfg_rail.py — Era 2 Pure 19th-Century Victorian Industrial Assets (Part 2: 12 Assets)
- Manufacturing & Agro (5): textile_mill, machinery_works, loco_works, glass_greenhouse, steam_farm
- Victorian Rail & Bridges (7): victorian_station, freight_yard, roundhouse, rail_water_tower,
                                stone_viaduct, iron_truss_bridge, signal_box
"""
import math
from sculta_ind_kit import VictorianBuilder, f


def build_ind_textile_mill():
    b = VictorianBuilder("textile_mill", "Anno 1800 Style 4-Story Red-Brick Victorian Textile Mill & Clock Tower (~20m x 14m x 20.5m)")
    b.yard(19.6, 13.6, 0.22, mat="cobble_yard", curb="stone_granite")
    # Classic 4-story Manchester/Anno 1800 red-brick cotton/textile mill with rhythmic pilasters & stone lintels!
    b.brick_hall(14.8, 7.6, 12.4, x=-1.4, y=0.8, z0=0.22, wall_mat="brick_red", trim_mat="stone_sand", bays_x=7, bays_y=3, floors=4, grp="mill")
    b.gable_roof(14.8, 7.6, 2.8, x=-1.4, y=0.8, z0=12.62, axis="x", roof_mat="roof_slate", clerestory=True)
    # Four full floors of dense Victorian arched factory windows on front & back
    for fz in (1.75, 4.45, 7.15, 9.85):
        b.factory_window_row(-1.4, -3.00, fz, 6, 11.4, w=1.22, h=1.80, face="-y", warm=(fz < 7.5), arched=(fz > 9.0))
        b.factory_window_row(-1.4, 4.60, fz, 6, 11.4, w=1.22, h=1.80, face="+y", warm=(fz < 5.0), arched=False)
    # Corner stair & mill clock tower (+X front) with pyramidal slate roof
    b.brick_hall(3.8, 3.8, 15.8, x=6.8, y=-1.6, z0=0.22, wall_mat="brick_deep", bays_x=1, bays_y=1, floors=4, grp="clock_tower")
    b.cone(2.65, 0.12, 3.6, x=6.8, y=-1.6, z0=16.02, segs=4, mat="roof_slate", grp="clock_tower", rotz=45)
    b.cyl(0.88, 0.18, x=6.8, y=-3.55, z0=13.6, segs=16, axis="y", mat="clock_face", grp="clock_tower")
    b.pipe(0.95, 0.85, 0.22, x=6.8, y=-3.58, z0=13.6, segs=16, mat="brass_bright", grp="clock_tower", rot=(90, 0, 0))
    # Tall brick steam engine chimney (+X rear) + cotton bale loading dock
    b.brick_chimney_stack(7.4, 4.2, 0.22, total_h=20.2, r_base=1.12, r_top=0.56)
    b.box(5.6, 2.0, 0.85, x=-2.2, y=-4.0, z0=0.22, mat="stone_granite", grp="dock")
    b.industrial_door(-2.2, -3.0, 1.07, face="-y", w=2.2, h=2.7)
    b.cargo_crates(-4.2, -4.4, 1.07)
    b.gas_lamp(-7.6, -5.2, 0.22)
    b.gas_lamp(3.8, -5.2, 0.22)
    return b.build()


def build_ind_machinery_works():
    b = VictorianBuilder("machinery", "Anno 1800 Sawtooth-Roof Steam Machinery & Engine Works (e2_steam, ~20m x 14.5m x 16.5m)")
    b.yard(19.6, 14.2, 0.22, mat="cobble_yard", curb="stone_granite")
    # Signature 4-bay Sawtooth North-Light Red-Brick Machine Shop!
    b.brick_hall(14.6, 9.2, 6.8, x=-1.4, y=0.6, z0=0.22, wall_mat="brick_red", bays_x=6, bays_y=3, floors=2, grp="shop")
    b.sawtooth_roof(14.6, 9.2, h=2.4, bays=4, x=-1.4, y=0.6, z0=7.02, axis="x", roof_mat="roof_slate", glass_mat="glass_crystal")
    b.factory_window_row(-1.4, -4.00, 1.8, 5, 11.2, w=1.45, h=3.8, face="-y", warm=True, arched=True)
    b.factory_window_row(-1.4, 5.20, 1.8, 5, 11.2, w=1.45, h=3.8, face="+y", warm=False, arched=True)
    # Outdoor giant spoked cast-iron steam flywheel + copper piston cylinders (+X annex)!
    b.box(3.8, 5.2, 2.4, x=7.4, y=1.2, z0=0.22, mat="brick_deep", grp="steam_unit")
    b.cyl(0.85, 3.6, x=7.4, y=1.2, z0=3.15, segs=14, axis="y", mat="iron_rivet", grp="steam_unit")
    b.pipe(2.15, 1.82, 0.36, x=8.6, y=1.2, z0=2.85, segs=18, mat="flag_crimson", grp="flywheel", rot=(0, 90, 0))
    b.cyl(0.38, 0.65, x=8.6, y=1.2, z0=2.85, segs=10, axis="x", mat="brass_bright", grp="flywheel")
    for k in range(4):
        b.box(0.14, 3.85, 0.14, x=8.6, y=1.2, z0=2.78, mat="cast_iron", grp="flywheel", rot=(k * 45, 0, 0))
    b.brick_chimney_stack(7.2, 5.2, 0.22, total_h=16.2, r_base=1.02, r_top=0.52)
    b.industrial_door(-8.7, 0.6, 0.22, face="-x", w=3.2, h=4.0, mat="iron_vic_green")
    b.cargo_crates(4.2, -5.2, 0.22)
    b.gas_lamp(-6.6, -5.6, 0.22)
    return b.build()


def build_ind_loco_works():
    b = VictorianBuilder("loco_works", "19th-Century Heavy Steam Locomotive Assembly Works (e2_train, ~24m x 16m x 18m)")
    b.yard(23.6, 15.6, 0.22, mat="cinder_earth", curb="stone_granite")
    # Twin exit railway tracks running straight out of giant arched factory doors!
    b.rail_track(22.6, x=0, y=-1.6, z0=0.22, axis="x")
    b.rail_track(22.6, x=0, y=2.6, z0=0.22, axis="x")
    # Monumental cavernous red-brick erecting shop with roof monitor clerestory
    b.brick_hall(14.8, 10.6, 9.2, x=2.6, y=0.6, z0=0.22, wall_mat="brick_red", bays_x=6, bays_y=4, floors=2, grp="erecting_shop")
    b.gable_roof(14.8, 10.6, 3.6, x=2.6, y=0.6, z0=9.42, axis="x", roof_mat="roof_slate", clerestory=True)
    b.factory_window_row(2.6, -4.70, 2.2, 5, 11.4, w=1.55, h=5.4, face="-y", warm=True, arched=True)
    b.factory_window_row(2.6, 5.90, 2.2, 5, 11.4, w=1.55, h=5.4, face="+y", warm=False, arched=True)
    # Giant double arched locomotive exit portals on -X gable end
    b.industrial_door(-4.8, -1.6, 0.22, face="-x", w=3.1, h=4.8, mat="cast_iron")
    b.industrial_door(-4.8, 2.6, 0.22, face="-x", w=3.1, h=4.8, mat="cast_iron")
    # Overhead outdoor traversing gantry crane straddling the exit tracks (-X)!
    b.inst(f"box(0.32, 0.32, 7.6, z0=0.22) | {b.m('iron_rust')}",
           [(-10.8, -4.2, 0), (-6.2, -4.2, 0), (-10.8, 5.2, 0), (-6.2, 5.2, 0)], grp="crane", tag="gp")
    b.box(5.6, 10.2, 0.55, x=-8.5, y=0.5, z0=7.55, mat="iron_rivet", grp="crane")
    b.box(1.6, 2.2, 1.1, x=-8.5, y=-1.6, z0=8.05, mat="cast_iron", grp="crane")
    # Freshly assembled steam locomotive parked on front exit track (-X)!
    b.steam_locomotive_prop(x=-7.8, y=-1.6, z0=0.42, axis="x", grp="loco")
    b.brick_chimney_stack(9.2, 6.2, 0.22, total_h=17.8, r_base=1.12, r_top=0.56)
    return b.build()


def build_ind_glass_greenhouse():
    b = VictorianBuilder("greenhouse", "19th-Century Victorian Kew-Style Cast-Iron Glass Conservatory (e2_greenhouse, ~18m x 12m x 9.6m)")
    b.yard(17.6, 11.6, 0.22, mat="grass_park", curb="stone_trim")
    b.box(15.2, 9.2, 0.16, x=0, y=0, z0=0.22, mat="cobble_warm", grp="base")
    # Low ornate red-brick & white-stone masonry dwarf base supporting airy crystal-glass vault!
    b.box(13.8, 7.4, 1.35, x=0, y=0, z0=0.38, mat="brick_red", grp="base_wall")
    b.box(14.1, 7.7, 0.20, x=0, y=0, z0=1.73, mat="stone_trim", grp="base_wall")
    # Main curved glass & cream-painted cast-iron barrel conservatory wings!
    b.cast_iron_arch_shed(13.4, 7.0, wall_h=2.8, arch_h=2.9, x=0, y=0, z0=1.93, ribs=7, axis="x", frame_mat="iron_cream", glass_mat="glass_crystal", grp="glass_wing")
    # Taller central Victorian domed glass pavilion crossing (cleanly seated above pavilion cornice!)
    b.box(5.4, 8.2, 4.5, x=0, y=0, z0=1.93, mat="glass_crystal", grp="pavilion")
    b.box(5.6, 8.4, 0.24, x=0, y=0, z0=6.35, mat="iron_cream", grp="pavilion")
    b.inst(f"cyl(0.14, 4.5, segs=8, z0=1.93) | {b.m('iron_cream')}",
           [(-2.6, -4.0, 0), (0, -4.0, 0), (2.6, -4.0, 0), (-2.6, 4.0, 0), (2.6, 4.0, 0)], grp="pavilion", tag="pp")
    b.cyl(2.68, 1.15, x=0, y=0, z0=6.45, segs=16, mat="glass_crystal", grp="pavilion")
    b.pipe(2.74, 2.58, 0.24, x=0, y=0, z0=7.50, segs=16, mat="iron_cream", grp="pavilion")
    b.sphere(2.60, x=0, y=0, z=7.55, segs=16, rings=10, scale=(1.0, 1.0, 0.72), mat="glass_crystal", grp="pavilion")
    b.cyl(0.45, 0.85, x=0, y=0, z0=9.30, segs=10, mat="iron_cream", grp="pavilion")
    # Lush greenery beds visible inside & floral planters flanking front porch
    b.box(11.6, 2.2, 0.95, x=0, y=1.4, z0=0.45, mat="foliage_green", grp="plants")
    b.box(11.6, 2.2, 0.95, x=0, y=-1.4, z0=0.45, mat="foliage_green", grp="plants")
    b.industrial_door(0, -4.1, 0.38, face="-y", w=1.9, h=2.9, mat="iron_vic_green")
    b.gas_lamp(-3.8, -4.8, 0.38)
    b.gas_lamp(3.8, -4.8, 0.38)
    return b.build()


def build_ind_steam_farm():
    b = VictorianBuilder("steam_farm", "19th-Century Mechanized Brick Estate Farm & Steam Threshing Silo (~18m x 13.5m x 12.2m)")
    b.yard(17.6, 13.2, 0.22, mat="cobble_warm", curb="stone_granite")
    # Grand Victorian red-brick estate barn with slate roof & ventilator cupola
    b.brick_hall(11.2, 6.4, 5.4, x=-2.2, y=1.4, z0=0.22, wall_mat="brick_red", bays_x=5, bays_y=2, floors=2, grp="barn")
    b.gable_roof(11.2, 6.4, 3.0, x=-2.2, y=1.4, z0=5.62, axis="x", roof_mat="roof_slate", clerestory=False)
    b.cyl(0.75, 1.25, x=-2.2, y=1.4, z0=8.45, segs=8, mat="wood_oak", grp="cupola")
    b.cone(0.95, 0.08, 1.15, x=-2.2, y=1.4, z0=9.65, segs=8, mat="copper_patina", grp="cupola")
    b.industrial_door(-2.2, -1.8, 0.22, face="-y", w=2.8, h=3.2, mat="wood_oak")
    b.factory_window_row(-2.2, -1.80, 3.7, 4, 7.6, w=1.0, h=1.2, face="-y", warm=True)
    # Tall cylindrical red-brick grain silo with conical slate cap (+X)
    b.cyl(2.35, 9.2, x=5.6, y=1.8, z0=0.22, segs=16, mat="brick_ochre", grp="silo")
    b.pipe(2.42, 2.34, 0.14, x=5.6, y=1.8, z0=3.4, segs=16, mat="cast_iron", grp="silo")
    b.pipe(2.42, 2.34, 0.14, x=5.6, y=1.8, z0=6.6, segs=16, mat="cast_iron", grp="silo")
    b.cone(2.65, 0.14, 2.65, x=5.6, y=1.8, z0=9.42, segs=16, mat="roof_slate", grp="silo")
    # Classic 19th-century portable steam traction engine parked in farmyard (-Y)!
    b.cyl(0.55, 2.5, x=2.6, y=-4.2, z0=1.35, segs=12, axis="x", mat="cast_iron", grp="tractor")
    b.cyl(0.18, 1.35, x=1.5, y=-4.2, z0=1.85, segs=10, mat="cast_iron", grp="tractor")
    b.box(1.2, 1.35, 1.5, x=4.1, y=-4.2, z0=0.85, mat="iron_vic_green", grp="tractor")
    for wx, wr in [(1.8, 0.52), (3.8, 0.82)]:
        for sy in (-0.82, 0.82):
            b.cyl(wr, 0.22, x=wx, y=-4.2 + sy, z0=0.22 + wr, segs=12, axis="y", mat="flag_crimson", grp="tractor_wheels")
    b.cargo_crates(-5.6, -4.4, 0.22)
    return b.build()


def build_ind_victorian_station():
    b = VictorianBuilder("vic_station", "Transport Fever 2 (1850-1910) Style Victorian Brick & Cast-Iron Glass Arch Train Station (~28m x 18m x 16.5m)")
    b.yard(27.6, 17.6, 0.22, mat="cobble_warm", curb="stone_trim")
    # Two standard-gauge through railway tracks + twin raised masonry passenger platforms (+Y rear)!
    b.rail_track(27.2, x=0, y=1.6, z0=0.22, axis="x")
    b.rail_track(27.2, x=0, y=5.6, z0=0.22, axis="x")
    b.box(26.4, 2.4, 0.92, x=0, y=-0.7, z0=0.22, mat="stone_ashlar", grp="platforms")
    b.box(26.4, 2.2, 0.92, x=0, y=3.6, z0=0.22, mat="stone_ashlar", grp="platforms")
    b.box(26.4, 2.2, 0.92, x=0, y=7.7, z0=0.22, mat="stone_ashlar", grp="platforms")
    # Iconic 19th-century Curved Glass & Green Cast-Iron Train Shed spanning BOTH tracks!
    b.cast_iron_arch_shed(24.6, 10.6, wall_h=4.6, arch_h=4.4, x=0, y=3.5, z0=0.22, ribs=7, axis="x", frame_mat="iron_vic_green", glass_mat="glass_crystal", grp="train_shed")
    # Grand Victorian Red-Brick & Sandstone Front Headhouse with Central Clock Tower (-Y)!
    b.brick_hall(18.6, 5.2, 7.2, x=0, y=-4.6, z0=0.22, wall_mat="brick_red", trim_mat="stone_sand", bays_x=7, bays_y=2, floors=2, grp="headhouse")
    b.mansard_roof(18.6, 5.2, h=2.4, x=0, y=-4.6, z0=7.42, roof_mat="roof_slate", dormers_x=5)
    b.factory_window_row(0, -7.20, 1.8, 6, 14.8, w=1.25, h=1.85, face="-y", warm=True, arched=True)
    b.factory_window_row(0, -7.20, 4.4, 6, 14.8, w=1.25, h=1.75, face="-y", warm=True, arched=True)
    # Central projecting pedimented portico + grand Victorian Clock Tower rising to 16.5m!
    b.brick_hall(5.2, 5.8, 12.6, x=0, y=-4.8, z0=0.22, wall_mat="brick_red", trim_mat="stone_trim", bays_x=2, bays_y=2, floors=3, grp="clock_tower")
    b.cone(3.65, 0.14, 3.8, x=0, y=-4.8, z0=12.82, segs=4, mat="roof_slate", grp="clock_tower", rotz=45)
    b.cyl(1.15, 0.22, x=0, y=-7.78, z0=10.6, segs=18, axis="y", mat="clock_face", grp="clock_tower")
    b.pipe(1.24, 1.12, 0.26, x=0, y=-7.80, z0=10.6, segs=18, mat="gold_leaf", grp="clock_tower", rot=(90, 0, 0))
    # Grand arched entry portal + waiting locomotive under glass arch!
    b.industrial_door(0, -7.70, 0.22, face="-y", w=2.8, h=3.6, mat="wood_mahogany")
    b.steam_locomotive_prop(x=-2.2, y=1.6, z0=0.42, axis="x", grp="loco")
    for lx in (-10.4, -4.6, 4.6, 10.4):
        b.gas_lamp(lx, -8.2, 0.22)
    b.banner(-6.2, -8.2, 0.22, h=5.8, color="flag_crimson")
    b.banner(6.2, -8.2, 0.22, h=5.8, color="flag_navy")
    return b.build()


def build_ind_freight_yard():
    b = VictorianBuilder("freight_yard", "19th-Century Railway Freight Depot, Goods Shed & Hand Crane (~22m x 14m x 9.6m)")
    b.yard(21.6, 13.6, 0.22, mat="cinder_earth", curb="stone_granite")
    b.rail_track(21.0, x=0, y=-3.2, z0=0.22, axis="x")
    b.rail_track(21.0, x=0, y=3.6, z0=0.22, axis="x")
    # Classic brick goods transshipment shed with wide cantilevered wooden freight canopies
    b.box(14.4, 5.4, 1.05, x=-1.4, y=0.2, z0=0.22, mat="stone_granite", grp="platform")
    b.brick_hall(12.2, 4.2, 4.8, x=-1.4, y=0.2, z0=1.27, wall_mat="brick_red", bays_x=5, bays_y=2, floors=1, grp="shed")
    b.gable_roof(12.2, 4.2, 2.2, x=-1.4, y=0.2, z0=6.07, axis="x", overhang=1.35, roof_mat="roof_slate", clerestory=True)
    for dx in (-5.2, -1.4, 2.4):
        b.industrial_door(dx, -1.9, 1.27, face="-y", w=2.0, h=2.6, mat="wood_oak")
    # Classic cast-iron pillar freight yard jib crane on +X stone wharf!
    b.box(4.8, 4.4, 1.05, x=7.4, y=0.2, z0=0.22, mat="stone_granite", grp="crane_wharf")
    b.cyl(0.32, 4.2, x=7.4, y=-0.4, z0=1.27, segs=12, mat="cast_iron", grp="yard_crane")
    b.tube([(7.4, -0.4, 2.6), (7.4, -3.4, 6.4)], r=0.16, mat="iron_rust", grp="yard_crane")
    b.tube([(7.4, -0.4, 5.3), (7.4, -3.4, 6.4)], r=0.07, mat="steel_rail", grp="yard_crane")
    b.cyl(0.05, 3.2, x=7.4, y=-3.4, z0=3.2, segs=6, mat="steel_rail", grp="yard_crane")
    b.box(1.2, 1.2, 1.0, x=7.4, y=-3.4, z0=2.2, mat="wood_crate", grp="yard_crane")
    # Freight flatbed boxcar parked on rear siding + cargo piles
    b.box(7.2, 2.2, 2.3, x=-1.6, y=3.6, z0=0.95, mat="wood_mahogany", grp="boxcar")
    b.box(7.5, 2.4, 0.25, x=-1.6, y=3.6, z0=3.25, mat="roof_corrugated", grp="boxcar")
    b.cargo_crates(7.2, 1.2, 1.27)
    b.cargo_crates(-8.8, -5.2, 0.22)
    return b.build()


def build_ind_roundhouse():
    b = VictorianBuilder("roundhouse", "Railway Empire 2 Style Victorian Brick Locomotive Roundhouse & Turntable (~24m x 18m x 10.5m)")
    b.yard(23.6, 17.6, 0.22, mat="cinder_earth", curb="stone_granite")
    # Central recessed circular turntable pit (-Y front center) + rotating steel bridge girder!
    b.pipe(5.4, 4.7, 0.45, x=0, y=-3.2, z0=0.22, segs=24, mat="stone_granite", grp="pit")
    b.cyl(4.7, 0.16, x=0, y=-3.2, z0=0.22, segs=24, mat="stone_dark", grp="pit")
    b.box(9.2, 2.2, 0.38, x=0, y=-3.2, z0=0.45, mat="iron_rust", grp="turntable")
    b.box(9.2, 0.16, 1.15, x=0, y=-4.25, z0=0.45, mat="cast_iron", grp="turntable")
    b.box(9.2, 0.16, 1.15, x=0, y=-2.15, z0=0.45, mat="cast_iron", grp="turntable")
    b.rail_track(9.0, x=0, y=-3.2, z0=0.72, axis="x", grp="turntable")
    # Lead track entering turntable from -Y
    b.rail_track(4.4, x=0, y=-6.8, z0=0.22, axis="y")
    # 5 fan-arranged radial red-brick locomotive stalls curving around +Y arc!
    angles_deg = [-52, -26, 0, 26, 52]
    for idx, deg in enumerate(angles_deg):
        rad = math.radians(deg)
        sx = math.sin(rad) * 9.8
        sy = -3.2 + math.cos(rad) * 9.8
        # Radial red-brick stall bay rotated toward turntable center
        b.box(4.2, 7.6, 5.4, x=sx, y=sy, z0=0.22, mat="brick_red", grp="stalls", rot=(0, 0, -deg))
        b.box(4.4, 7.9, 0.35, x=sx, y=sy, z0=5.55, mat="roof_slate", grp="stalls", rot=(0, 0, -deg))
        # Tall roundhouse smoke exhaust jack chimney above every bay!
        jx = math.sin(rad) * 11.4
        jy = -3.2 + math.cos(rad) * 11.4
        b.cyl(0.32, 3.2, x=jx, y=jy, z0=5.8, segs=10, mat="cast_iron", grp="chimney_top")
        b.cone(0.50, 0.12, 0.42, x=jx, y=jy, z0=8.95, segs=10, mat="cast_iron", grp="chimney_top")
        # Dark arched locomotive bay door facing the turntable
        dx = math.sin(rad) * 6.0
        dy = -3.2 + math.cos(rad) * 6.0
        b.box(2.7, 0.32, 3.9, x=dx, y=dy, z0=0.22, mat="cast_iron", grp="stalls", rot=(0, 0, -deg))
        # Radial spur rails between pit & stall
        rx = math.sin(rad) * 5.3
        ry = -3.2 + math.cos(rad) * 5.3
        b.box(1.5, 1.8, 0.12, x=rx, y=ry, z0=0.22, mat="steel_rail", grp="rail", rot=(0, 0, -deg))
    b.gas_lamp(-6.2, -6.2, 0.22)
    b.gas_lamp(6.2, -6.2, 0.22)
    return b.build()


def build_ind_rail_water_tower():
    b = VictorianBuilder("water_tower", "19th-Century Railway Steam Water Tower & Coaling Stage (~12m x 10m x 13.5m)")
    b.yard(11.6, 9.6, 0.22, mat="cinder_earth", curb="stone_granite")
    b.rail_track(11.2, x=0, y=-2.8, z0=0.22, axis="x")
    # Classic wooden stave / iron-hooped elevated water tank on heavy timber & stone bents (-X)
    b.box(4.4, 4.4, 1.2, x=-2.4, y=1.8, z0=0.22, mat="stone_granite", grp="tower")
    b.inst(f"box(0.30, 0.30, 5.2, z0=1.42) | {b.m('wood_sleeper')}",
           [(-4.0, 0.2, 0), (-0.8, 0.2, 0), (-4.0, 3.4, 0), (-0.8, 3.4, 0)], grp="tower", tag="lg")
    b.box(4.6, 4.6, 0.32, x=-2.4, y=1.8, z0=6.62, mat="wood_oak", grp="tower")
    b.cyl(2.25, 3.9, x=-2.4, y=1.8, z0=6.94, segs=16, mat="wood_mahogany", grp="tower")
    for hz in (7.4, 8.3, 9.2, 10.1):
        b.pipe(2.31, 2.24, 0.10, x=-2.4, y=1.8, z0=hz, segs=16, mat="cast_iron", grp="tower")
    b.cone(2.65, 0.14, 2.45, x=-2.4, y=1.8, z0=10.84, segs=16, mat="roof_slate", grp="tower")
    # Pivoting trackside water crane spout reaching toward locomotive (-Y)!
    b.tube([(-2.4, 1.8, 6.9), (-2.4, -0.8, 5.4), (-2.4, -2.4, 3.8)], r=0.18, mat="iron_rust", grp="water_spout")
    # Adjacent timber & iron locomotive coaling stage tower (+X)
    b.box(3.8, 3.8, 4.6, x=3.2, y=1.8, z0=0.22, mat="brick_deep", grp="coaling")
    b.box(4.2, 4.2, 2.8, x=3.2, y=1.8, z0=4.82, mat="wood_oak", grp="coaling")
    b.gable_roof(4.2, 4.2, 1.6, x=3.2, y=1.8, z0=7.62, axis="x", roof_mat="roof_corrugated", gable_mat="wood_oak")
    b.box(1.1, 2.2, 0.45, x=3.2, y=-1.0, z0=4.4, mat="iron_rivet", grp="coaling", rot=(32, 0, 0))
    b.cone(1.5, 0.24, 1.35, x=3.4, y=-4.4, z0=0.22, segs=10, mat="coal_black", grp="props")
    return b.build()


def build_ind_stone_viaduct():
    b = VictorianBuilder("viaduct", "19th-Century Multi-Arch Red-Brick & Stone Railway Viaduct Module (~24m x 7.5m x 11.5m)")
    # 3 graceful semicircular Victorian masonry arches spanning 24m with refuges & double tracks!
    b.box(24.0, 7.2, 0.25, x=0, y=0, z0=0, mat="water_canal", grp="river")
    # Four massive tapered granite piers with cutwaters
    for px in (-10.8, -3.6, 3.6, 10.8):
        b.box(2.2, 6.4, 6.4, x=px, y=0, z0=0.25, mat="stone_granite", grp="piers")
        b.box(2.5, 6.8, 0.35, x=px, y=0, z0=6.55, mat="stone_trim", grp="piers")
        # Symmetric sharp triangular cutwater noses pointing directly into river (+/-Y)
        b.cone(1.05, 0.14, 4.4, x=px, y=-3.2, z0=0.25, segs=3, mat="stone_ashlar", grp="piers", rotz=-90)
        b.cone(1.05, 0.14, 4.4, x=px, y=3.2, z0=0.25, segs=3, mat="stone_ashlar", grp="piers", rotz=90)
    # Three true semicircular brick arch spandrels via extrude2d!
    for ax in (-7.2, 0.0, 7.2):
        segs = 10
        r_arch = 2.65
        pts = [(-3.6, 0.0), (-3.6, 3.45), (3.6, 3.45), (3.6, 0.0)]
        for i in range(segs + 1):
            ang = math.pi * (i / segs)  # 0 -> pi (right to left along arch curve)
            pts.append((math.cos(ang) * r_arch, math.sin(ang) * r_arch))
        p_str = ", ".join(f"({f(p[0])}, {f(p[1])})" for p in pts)
        nm = b.uid("arch")
        b.raw(f"{nm} = extrude2d([{p_str}], -2.85, 2.85) | rot(90, 0, 0) | move({f(ax)}, 0, 6.65) | {b.m('brick_red')} | {b.g('arches')}")
    # Viaduct deck cornice, stone parapet walls & twin railway tracks atop (Z=10.10)!
    b.box(24.0, 6.5, 0.35, x=0, y=0, z0=10.05, mat="stone_trim", grp="deck")
    b.box(24.0, 0.45, 1.15, x=0, y=-3.0, z0=10.40, mat="brick_deep", grp="parapet")
    b.box(24.0, 0.45, 1.15, x=0, y=3.0, z0=10.40, mat="brick_deep", grp="parapet")
    b.rail_track(23.6, x=0, y=-1.35, z0=10.40, axis="x")
    b.rail_track(23.6, x=0, y=1.35, z0=10.40, axis="x")
    return b.build()


def build_ind_iron_truss_bridge():
    b = VictorianBuilder("truss_bridge", "19th-Century Riveted Cast-Iron Pratt Truss Railway Bridge (~24m x 7.6m x 12.2m)")
    b.box(24.0, 7.2, 0.25, x=0, y=0, z0=0, mat="water_canal", grp="river")
    # Heavy stone bridge abutments at both ends (-10.8, +10.8) with decorative Victorian corner turrets!
    for sx in (-10.4, 10.4):
        b.box(3.4, 7.2, 6.2, x=sx, y=0, z0=0.25, mat="stone_granite", grp="abutments")
        b.box(3.7, 7.5, 0.35, x=sx, y=0, z0=6.35, mat="stone_trim", grp="abutments")
        for sy in (-3.2, 3.2):
            b.box(1.3, 1.3, 4.4, x=sx, y=sy, z0=6.65, mat="stone_ashlar", grp="abutments")
            b.cone(0.95, 0.10, 1.3, x=sx, y=sy, z0=11.05, segs=4, mat="roof_slate", grp="abutments", rotz=45)
    # Bridge steel deck & standard-gauge track at Z=6.45
    b.box(23.6, 5.4, 0.55, x=0, y=0, z0=6.15, mat="cast_iron", grp="truss")
    b.rail_track(23.6, x=0, y=0, z0=6.70, axis="x")
    # Riveted 6-panel Iron Pratt Truss girders on both +/-Y sides + overhead portal cross-bracing!
    panel_xs = [-9.0 + i * 3.0 for i in range(7)]
    for sy in (-2.55, 2.55):
        b.box(18.4, 0.32, 0.36, x=0, y=sy, z0=6.50, mat="iron_rivet", grp="truss")
        b.box(15.4, 0.32, 0.36, x=0, y=sy, z0=11.45, mat="iron_rivet", grp="truss")
        # End inclined chords
        b.tube([(-9.0, sy, 6.65), (-7.5, sy, 11.6)], r=0.18, mat="iron_rivet", grp="truss")
        b.tube([(9.0, sy, 6.65), (7.5, sy, 11.6)], r=0.18, mat="iron_rivet", grp="truss")
        # Vertical posts & diagonal tension braces across panels
        for i in range(1, 6):
            px = panel_xs[i]
            b.box(0.24, 0.26, 4.95, x=px, y=sy, z0=6.65, mat="cast_iron", grp="truss")
        for i in range(1, 5):
            b.tube([(panel_xs[i], sy, 6.75), (panel_xs[i + 1], sy, 11.5)], r=0.12, mat="cast_iron", grp="truss")
            b.tube([(panel_xs[i + 1], sy, 6.75), (panel_xs[i], sy, 11.5)], r=0.10, mat="iron_rust", grp="truss")
    # Overhead steel cross-portal struts connecting +/-Y truss tops
    for px in (-6.0, -3.0, 0.0, 3.0, 6.0):
        b.box(0.24, 5.3, 0.28, x=px, y=0, z0=11.45, mat="cast_iron", grp="truss")
    return b.build()


def build_ind_signal_box():
    b = VictorianBuilder("signal_box", "19th-Century Victorian Brick Railway Signal Box & Semaphore Gantry (~10m x 9m x 10.5m)")
    b.yard(9.6, 8.6, 0.22, mat="cinder_earth", curb="stone_granite")
    b.rail_track(9.2, x=0, y=-2.4, z0=0.22, axis="x")
    # Classic British/European 2-story signal box: brick ground locking room + glazed timber upper cabin!
    b.brick_hall(5.4, 3.8, 3.4, x=-1.2, y=1.8, z0=0.22, wall_mat="brick_red", bays_x=2, bays_y=2, floors=1, grp="lower")
    b.box(5.7, 4.1, 2.55, x=-1.2, y=1.8, z0=3.62, mat="iron_cream", grp="cabin")
    b.gable_roof(5.7, 4.1, 1.95, x=-1.2, y=1.8, z0=6.17, axis="x", overhang=0.55, roof_mat="roof_slate", gable_mat="iron_cream")
    # Full panoramic wrap-around observation windows on upper signal cabin!
    b.factory_window_row(-1.2, -0.25, 4.2, 3, 3.8, w=1.05, h=1.55, face="-y", warm=True, arched=False)
    b.factory_window_row(1.8, -4.05, 4.2, 2, 1.8, w=1.05, h=1.55, face="-x", warm=True, arched=False)
    # External wooden stair landing up to upper lever frame room
    b.box(1.4, 2.2, 0.22, x=2.2, y=1.8, z0=3.55, mat="wood_oak", grp="stairs")
    b.tube([(2.2, 0.8, 3.6), (2.2, -0.6, 0.22)], r=0.14, mat="wood_oak", grp="stairs")
    # Tall cast-iron mechanical semaphore signal post with red/white signal arm (dynamic hook: signal_box/semaphore)!
    b.cyl(0.14, 7.6, x=3.2, y=-0.6, z0=0.22, segs=8, mat="iron_cream", grp="semaphore")
    b.box(1.55, 0.10, 0.34, x=2.55, y=-0.6, z0=6.9, mat="flag_crimson", grp="semaphore", rot=(0, -18, 0))
    b.sphere(0.18, x=3.2, y=-0.6, z=7.95, segs=8, rings=6, mat="brass_bright", grp="semaphore")
    b.box(0.24, 0.24, 0.32, x=3.0, y=-0.6, z0=6.85, mat="lamp_glow", grp="semaphore")
    return b.build()


MFG_RAIL_SPECS = [
    {"id": "ind_textile_mill", "name": "红砖多层维多利亚纺织厂", "en": "Victorian 4-Story Textile Mill", "category": "manufacturing", "techIds": ["e2_steam", "e1_cloth"], "techLabel": "蒸汽纺织工业（纪元1800标杆）", "roleId": "r21_steam_mech", "footprint": [19.6, 13.6], "dynamicHooks": ["textile_mill/chimney_top"], "desc": "4层密集红砖拱窗曼彻斯特式大纺织厂，配转角金框时钟塔、高耸砖烟囱与装货月台。", "builder": build_ind_textile_mill},
    {"id": "ind_machinery_works", "name": "锯齿顶蒸汽机械制造厂", "en": "Sawtooth Steam Machinery Works", "category": "manufacturing", "techIds": ["e2_steam"], "techLabel": "蒸汽马达与蒸汽机", "roleId": "r21_steam_mech", "footprint": [19.6, 14.2], "dynamicHooks": ["machinery/flywheel", "machinery/chimney_top"], "desc": "四跨经典锯齿玻璃采光天窗红砖厂房，侧置巨型红色铸铁蒸汽飞轮与汽缸传动组。", "builder": build_ind_machinery_works},
    {"id": "ind_loco_works", "name": "大型蒸汽机车总装工厂", "en": "Steam Locomotive Assembly Works", "category": "manufacturing", "techIds": ["e2_train"], "techLabel": "蒸汽火车与铁路网", "roleId": "r22_train_driver", "footprint": [23.6, 15.6], "dynamicHooks": ["loco_works/loco_wheels", "loco_works/crane", "loco_works/chimney_top"], "desc": "双轨直通出厂门洞的重型红砖机车总装大厅，配跨轨龙门行车与整装待发的蒸汽机车头。", "builder": build_ind_loco_works},
    {"id": "ind_glass_greenhouse", "name": "维多利亚铸铁玻璃大温室", "en": "Victorian Cast-Iron Conservatory", "category": "manufacturing", "techIds": ["e2_greenhouse", "t_agronomy"], "techLabel": "基础农耕与现代温室", "roleId": "r18_botanist", "footprint": [17.6, 11.6], "dynamicHooks": ["greenhouse/pavilion"], "desc": "19世纪邱园风格红砖矮墙、乳白铸铁弧形肋架与晶莹拱顶玻璃穹顶植物温室。", "builder": build_ind_glass_greenhouse},
    {"id": "ind_steam_farm", "name": "机械化灌溉农庄与蒸汽脱粒场", "en": "Victorian Steam Estate Farm", "category": "manufacturing", "techIds": ["e2_greenhouse", "e2_steam"], "techLabel": "蒸汽拖拉机与农庄", "roleId": "r18_botanist", "footprint": [17.6, 13.2], "dynamicHooks": ["steam_farm/tractor_wheels"], "desc": "红砖庄园大谷仓、高耸铁箍圆砖粮仓筒，院内停放19世纪经典蒸汽牵引农用机车。", "builder": build_ind_steam_farm},
    {"id": "ind_victorian_station", "name": "维多利亚拱顶蒸汽火车总站", "en": "Victorian Cast-Iron Arch Train Station", "category": "rail", "techIds": ["e2_train"], "techLabel": "蒸汽火车与铁路网（1850-1910）", "roleId": "r22_train_driver", "footprint": [27.6, 17.6], "dynamicHooks": ["vic_station/loco_wheels"], "desc": "纯19世纪铁路标杆：红砖孟莎顶钟楼站房 + 跨双轨维多利亚绿铸铁玻璃大拱棚 + 进站蒸汽列车。", "builder": build_ind_victorian_station},
    {"id": "ind_freight_yard", "name": "铁路货运编组站与货棚", "en": "Victorian Railway Freight Depot", "category": "rail", "techIds": ["e2_train"], "techLabel": "蒸汽火车与铁路货运", "roleId": "r22_train_driver", "footprint": [21.6, 13.6], "dynamicHooks": ["freight_yard/yard_crane"], "desc": "双轨红砖转运货棚、深出挑石板防雨檐、立柱式铸铁货场摇臂吊机与停靠棚车。", "builder": build_ind_freight_yard},
    {"id": "ind_roundhouse", "name": "扇形蒸汽机车检修库与转车盘", "en": "Victorian Locomotive Roundhouse", "category": "rail", "techIds": ["e2_train"], "techLabel": "蒸汽铁路机务段", "roleId": "r22_train_driver", "footprint": [23.6, 17.6], "dynamicHooks": ["roundhouse/turntable", "roundhouse/chimney_top"], "desc": "《铁路帝国2》经典5股道扇形红砖弧库、每跨独立排烟烟道帽与中央下沉钢梁旋转转车盘。", "builder": build_ind_roundhouse},
    {"id": "ind_rail_water_tower", "name": "蒸汽机车高架水塔与加煤塔", "en": "Railway Water & Coaling Tower", "category": "rail", "techIds": ["e2_train", "e2_steam"], "techLabel": "蒸汽铁路补给", "roleId": "r21_steam_mech", "footprint": [11.6, 9.6], "dynamicHooks": ["water_tower/water_spout"], "desc": "石基重木支架铁箍圆水箱配跨轨注水鹤管，并列砖木加煤塔与滑槽，保障蒸汽机车续航。", "builder": build_ind_rail_water_tower},
    {"id": "ind_stone_viaduct", "name": "多跨红砖石拱铁路高架桥", "en": "Victorian Brick Arch Railway Viaduct", "category": "rail", "techIds": ["e2_train", "e2_build3"], "techLabel": "铁路桥梁工程", "roleId": "r19_builder3", "footprint": [24.0, 7.5], "dynamicHooks": ["viaduct/arches"], "desc": "三跨半圆真拱券红砖高架桥，配花岗岩分水尖桥墩、砖砌护墙与桥面标准双线铁轨。", "builder": build_ind_stone_viaduct},
    {"id": "ind_iron_truss_bridge", "name": "19世纪铆接钢桁架铁路桥", "en": "Victorian Riveted Iron Truss Bridge", "category": "rail", "techIds": ["e2_train", "e2_steel"], "techLabel": "钢梁桥梁工程", "roleId": "r16_steelworker", "footprint": [24.0, 7.6], "dynamicHooks": ["truss_bridge/truss"], "desc": "花岗岩双堡式桥头堡与六跨帕拉特式铆接锻铁交叉桁架桥体，展现19世纪钢铁力学美学。", "builder": build_ind_iron_truss_bridge},
    {"id": "ind_signal_box", "name": "维多利亚砖石铁路信号楼", "en": "Victorian Railway Signal Box", "category": "rail", "techIds": ["e2_train", "t_em"], "techLabel": "铁路闭塞信号系统", "roleId": "r22_train_driver", "footprint": [9.6, 8.6], "dynamicHooks": ["signal_box/semaphore"], "desc": "下砖上木全周观景窗二层扳道房、室外木梯与高耸机械红白臂板信号机。", "builder": build_ind_signal_box},
]
