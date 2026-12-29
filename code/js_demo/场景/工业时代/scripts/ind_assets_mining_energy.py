# -*- coding: utf-8 -*-
"""
ind_assets_mining_energy.py — Era 2 Pure 19th-Century Victorian Industrial Assets (Part 1: 15 Assets)
- Mining & Energy (7): coal_mine, iron_mine, copper_mine, quarry, coke_oven, steam_boiler, coal_power_plant
- Metallurgy, Masonry & Chemical (8): bessemer_steel, copper_smelter, cement_kiln, masonry_works,
                                      niter_refinery, victorian_chem, gunpowder_mill, lightbulb_factory
"""
import math
from sculta_ind_kit import VictorianBuilder, f


def build_ind_coal_mine():
    b = VictorianBuilder("coal_mine", "19th-Century Deep-Shaft Coal Mine, Steel A-Frame Headframe & Winding House (~18m x 14m x 18.5m)")
    b.yard(17.6, 13.6, 0.22, mat="cinder_earth", curb="stone_granite")
    b.rail_track(16.8, x=0, y=-4.6, z0=0.22, axis="x")
    # Brick steam winding engine house (+X) driving hoist cables
    b.brick_hall(6.4, 5.2, 5.4, x=4.6, y=1.8, z0=0.22, bays_x=3, bays_y=2, floors=1, grp="engine_house")
    b.gable_roof(6.4, 5.2, 2.3, x=4.6, y=1.8, z0=5.62, axis="x", roof_mat="roof_slate", clerestory=False)
    b.factory_window_row(4.6, -0.80, 1.85, 2, 3.0, w=1.2, h=2.2, face="-y", warm=True)
    b.brick_chimney_stack(7.2, 4.6, 0.22, total_h=15.5, r_base=1.0, r_top=0.52)
    # Iconic riveted steel A-frame pithead tower + twin spoke sheave wheels (grouped under hoist/wheels!)
    b.box(5.6, 5.6, 1.4, x=-2.4, y=1.8, z0=0.22, mat="stone_granite", grp="shaft")
    b.box(3.4, 3.4, 0.25, x=-2.4, y=1.8, z0=1.60, mat="coal_black", grp="shaft")
    # Four battered vertical lattice legs + angled backstay struts toward winding house
    for sx in (-1.7, 1.7):
        for sy in (-1.7, 1.7):
            b.tube([(-2.4 + sx, 1.8 + sy, 1.62), (-2.4 + sx * 0.65, 1.8 + sy * 0.65, 15.6)], r=0.17, mat="cast_iron", grp="headframe")
        b.tube([(-2.4 + sx * 0.65, 1.8 + 1.1, 15.4), (2.2, 1.8 + sx * 0.6, 3.6)], r=0.14, mat="iron_rivet", grp="headframe")
    # Horizontal bracing tiers & top sheave deck
    for hz, hw in [(5.8, 3.2), (10.4, 2.8), (15.4, 2.6)]:
        b.box(hw, hw, 0.22, x=-2.4, y=1.8, z0=hz, mat="iron_rivet", grp="headframe")
    # Twin elevated headframe spoked winding wheels (dynamic hook: coal_mine/hoist_wheels)
    for wy in (1.15, 2.45):
        b.pipe(1.75, 1.48, 0.22, x=-2.4, y=wy, z0=16.8, segs=18, mat="iron_rust", grp="hoist_wheels", rot=(90, 0, 0))
        b.cyl(0.32, 0.44, x=-2.4, y=wy, z0=16.8, segs=10, axis="y", mat="cast_iron", grp="hoist_wheels")
        for k in range(4):
            b.box(3.25, 0.12, 0.12, x=-2.4, y=wy, z0=16.74, mat="cast_iron", grp="hoist_wheels", rot=(0, k * 45, 0))
        b.tube([(-2.4, wy, 16.8), (1.8, wy, 4.4)], r=0.055, mat="steel_rail", grp="headframe")
    # Elevated timber/iron coal sorting tipple & rail loading chute over track!
    b.box(6.2, 3.8, 3.4, x=-4.4, y=-2.6, z0=3.4, mat="wood_oak", grp="tipple")
    b.gable_roof(6.2, 3.8, 1.6, x=-4.4, y=-2.6, z0=6.8, axis="x", roof_mat="roof_corrugated", gable_mat="wood_oak")
    b.inst(f"box(0.26, 0.26, 3.3, z0=0.22) | {b.m('cast_iron')}",
           [(-7.2, -4.1, 0), (-1.6, -4.1, 0), (-7.2, -1.1, 0), (-1.6, -1.1, 0)], grp="tipple", tag="tp")
    b.cone(2.2, 0.35, 2.1, x=-6.6, y=3.6, z0=0.22, segs=12, mat="coal_black", grp="coal_pile")
    b.cone(1.6, 0.25, 1.5, x=-4.2, y=4.6, z0=0.22, segs=10, mat="coal_black", grp="coal_pile")
    b.gas_lamp(2.4, -2.8, 0.22)
    return b.build()


def build_ind_iron_mine():
    b = VictorianBuilder("iron_mine", "19th-Century Heavy Iron Ore Steam Winch & Crusher Works (~18m x 14m x 13.5m)")
    b.yard(17.6, 13.6, 0.22, mat="cinder_earth", curb="stone_granite")
    b.rail_track(16.8, x=0, y=-4.6, z0=0.22, axis="x")
    # Terraced iron-rich rocky cliff face (+Y) with reinforced brick-arched tunnel adit
    b.box(15.6, 4.6, 4.8, x=0, y=4.2, z0=0.22, mat="stone_dark", grp="cliff")
    b.box(11.2, 3.4, 2.6, x=-1.4, y=4.6, z0=4.8, mat="ore_iron", grp="cliff")
    b.box(4.6, 1.4, 4.2, x=-2.8, y=1.9, z0=0.22, mat="brick_red", grp="portal")
    b.box(2.9, 1.0, 3.3, x=-2.8, y=1.7, z0=0.22, mat="coal_black", grp="portal")
    b.box(5.0, 1.6, 0.38, x=-2.8, y=1.9, z0=4.35, mat="stone_trim", grp="portal")
    # Narrow-gauge ore tramway leading from tunnel to steam ore crusher hall
    b.rail_track(5.8, x=-2.8, y=-1.0, z0=0.22, axis="y", gauge=1.05, grp="tram")
    # Steam ore crusher & winch building (+X) with iron hopper & smokestack
    b.brick_hall(7.2, 5.6, 5.8, x=3.8, y=-0.4, z0=0.22, bays_x=3, bays_y=2, floors=2, grp="crusher")
    b.sawtooth_roof(7.2, 5.6, h=1.8, bays=2, x=3.8, y=-0.4, z0=6.02, axis="x", roof_mat="roof_corrugated")
    b.factory_window_row(3.8, -3.20, 1.6, 3, 4.6, w=1.05, h=1.55, face="-y", warm=True)
    b.factory_window_row(3.8, -3.20, 3.9, 3, 4.6, w=1.05, h=1.45, face="-y", warm=False)
    b.brick_chimney_stack(6.6, 3.2, 0.22, total_h=13.2, r_base=0.92, r_top=0.48)
    # Iron steam crane gantry loading iron ore onto railway wagons (-X)
    b.inst(f"box(0.28, 0.28, 5.8, z0=0.22) | {b.m('iron_rivet')}", [(-7.4, -3.2, 0), (-7.4, -5.8, 0), (-3.8, -3.2, 0), (-3.8, -5.8, 0)], grp="gantry", tag="gp")
    b.box(4.6, 3.2, 0.45, x=-5.6, y=-4.5, z0=5.85, mat="iron_rust", grp="gantry")
    b.cone(2.1, 0.35, 1.9, x=-6.4, y=0.2, z0=0.22, segs=10, mat="ore_iron", grp="ore_pile")
    b.cone(1.5, 0.22, 1.35, x=-0.4, y=-1.8, z0=0.22, segs=10, mat="ore_iron", grp="ore_pile")
    return b.build()


def build_ind_copper_mine():
    b = VictorianBuilder("copper_mine", "19th-Century Open-Pit Copper Mine & Steam Stamp Mill (~17m x 13.5m x 13.8m)")
    b.yard(16.8, 13.2, 0.22, mat="cinder_earth", curb="stone_granite")
    # Stepped copper-malachite quarry terraces (+Y)
    b.box(14.8, 4.4, 2.2, x=0, y=4.0, z0=0.22, mat="stone_dark", grp="pit")
    b.box(11.6, 3.2, 1.9, x=0.6, y=4.4, z0=2.42, mat="ore_copper", grp="pit")
    b.box(6.4, 2.2, 1.4, x=-2.2, y=4.8, z0=4.32, mat="stone_granite", grp="pit")
    # Tiered Victorian red-brick stamp mill & ore washer hall (-Y)
    b.brick_hall(9.6, 5.4, 6.2, x=-1.6, y=-1.8, z0=0.22, wall_mat="brick_red", bays_x=4, bays_y=2, floors=2, grp="mill")
    b.gable_roof(9.6, 5.4, 2.4, x=-1.6, y=-1.8, z0=6.42, axis="x", roof_mat="roof_slate", clerestory=True)
    b.factory_window_row(-1.6, -4.50, 1.7, 4, 6.6, w=1.15, h=1.65, face="-y", warm=True)
    b.factory_window_row(-1.6, -4.50, 4.1, 4, 6.6, w=1.15, h=1.55, face="-y", warm=False)
    b.brick_chimney_stack(5.4, 0.8, 0.22, total_h=13.5, r_base=0.90, r_top=0.46)
    # Copper ore washing sluice tanks + wooden conveyor bridge from pit
    b.box(2.2, 4.4, 0.42, x=-1.8, y=1.8, z0=4.2, mat="wood_oak", grp="bridge", rot=(16, 0, 0))
    for tx in (4.2, 6.2):
        b.pipe(0.88, 0.76, 1.85, x=tx, y=-2.8, z0=0.22, segs=14, mat="wood_oak", grp="tanks")
        b.cyl(0.75, 1.55, x=tx, y=-2.8, z0=0.26, segs=14, mat="water_canal", grp="tanks")
    b.cone(1.8, 0.28, 1.6, x=5.6, y=-5.0, z0=0.22, segs=10, mat="ore_copper", grp="ore_pile")
    b.cargo_crates(-6.6, -5.0, 0.22)
    return b.build()


def build_ind_quarry_works():
    b = VictorianBuilder("quarry", "19th-Century Limestone Quarry & Steam Guy-Derrick Crane (~17m x 13.5m x 13.0m)")
    b.yard(16.8, 13.2, 0.22, mat="cobble_warm", curb="stone_granite")
    # Stepped white limestone quarry wall (+Y)
    b.box(15.0, 4.6, 3.6, x=0, y=3.9, z0=0.22, mat="lime_white", grp="quarry")
    b.box(10.8, 3.0, 2.2, x=-1.4, y=4.6, z0=3.82, mat="stone_sand", grp="quarry")
    # Heavy pivoted timber-and-iron steam guy-derrick crane (dynamic hook: quarry/crane_boom)
    b.box(2.4, 2.4, 1.2, x=-2.2, y=-0.4, z0=0.22, mat="stone_granite", grp="crane_base")
    b.cyl(0.28, 11.2, x=-2.2, y=-0.4, z0=1.42, segs=10, mat="cast_iron", grp="crane_boom")
    b.tube([(-2.2, -0.4, 2.4), (3.4, -2.6, 10.6)], r=0.18, mat="iron_rust", grp="crane_boom")
    b.tube([(-2.2, -0.4, 12.2), (3.4, -2.6, 10.6)], r=0.06, mat="steel_rail", grp="crane_boom")
    b.cyl(0.05, 5.2, x=3.4, y=-2.6, z0=5.4, segs=6, mat="steel_rail", grp="crane_boom")
    b.box(1.5, 1.2, 1.1, x=3.4, y=-2.6, z0=4.3, mat="stone_trim", grp="crane_boom")
    # Steam winch & dressing shed (+X)
    b.brick_hall(5.4, 4.8, 4.4, x=5.2, y=-0.8, z0=0.22, bays_x=2, bays_y=2, floors=1, grp="shed")
    b.gable_roof(5.4, 4.8, 1.9, x=5.2, y=-0.8, z0=4.62, axis="y", roof_mat="roof_slate")
    b.factory_window_row(5.2, -3.20, 1.6, 2, 2.4, w=1.0, h=1.5, face="-y", warm=True)
    b.cyl(0.32, 4.6, x=7.4, y=0.6, z0=4.6, segs=10, mat="cast_iron", grp="chimney")
    # Stacked dressed limestone ashlar blocks & crushed lime piles
    for bx, by, bz in [(-6.2, -3.4, 0.22), (-4.4, -3.4, 0.22), (-5.3, -3.4, 1.22), (-2.2, -4.4, 0.22)]:
        b.box(1.5, 1.1, 1.0, x=bx, y=by, z0=bz, mat="stone_trim", grp="blocks")
    b.cone(1.9, 0.30, 1.7, x=1.2, y=-4.6, z0=0.22, segs=10, mat="lime_white", grp="lime_pile")
    return b.build()


def build_ind_coke_oven():
    b = VictorianBuilder("coke_oven", "19th-Century Beehive & Retort Coke Oven Battery + Quenching Tower (~20m x 14m x 18m)")
    b.yard(19.6, 13.6, 0.22, mat="cinder_earth", curb="stone_granite")
    b.rail_track(18.8, x=0, y=-4.8, z0=0.22, axis="x")
    # Long brick coke oven battery (8 glowing arched retort chambers + cast-iron buckstays!)
    b.box(13.6, 5.2, 4.4, x=-1.8, y=1.4, z0=0.22, mat="brick_deep", grp="battery")
    b.box(14.0, 5.6, 0.42, x=-1.8, y=1.4, z0=4.55, mat="stone_granite", grp="battery")
    # Steel buckstay vertical I-beams & fiery coke oven doors
    door_xs = [-7.2 + i * 1.54 for i in range(8)]
    b.inst(f"box(0.20, 0.32, 4.6, z0=0.22) | {b.m('cast_iron')}", [(dx - 0.72, -1.24, 0) for dx in door_xs] + [(door_xs[-1] + 0.72, -1.24, 0)], grp="battery", tag="bk")
    b.inst(f"box(1.02, 0.24, 2.35, z0=0.75) | {b.m('cast_iron')}", [(dx, -1.25, 0) for dx in door_xs], grp="battery", tag="od")
    b.inst(f"box(0.68, 0.16, 1.45, z0=1.05) | {b.m('fire_furnace')}", [(dx, -1.32, 0) for dx in door_xs[1::2]], grp="oven_fire", tag="of")
    # Overhead coal charging larry rail & collector gas main pipe atop battery
    b.cyl(0.52, 14.2, x=-1.8, y=3.6, z0=6.2, segs=12, axis="x", mat="iron_rivet", grp="pipes")
    b.inst(f"cyl(0.22, 1.8, segs=8, z0=4.8) | {b.m('cast_iron')}", [(dx, 2.8, 0) for dx in door_xs], grp="pipes", tag="st")
    # Tall timber & brick steam quenching tower (+X) + grand smokestack
    b.box(4.2, 4.6, 5.4, x=7.0, y=1.4, z0=0.22, mat="brick_soot", grp="quench")
    b.raw(f'q_hood = loft([(5.62, [(-2.1,-2.3),(2.1,-2.3),(2.1,2.3),(-2.1,2.3)]), (12.8, [(-1.1,-1.2),(1.1,-1.2),(1.1,1.2),(-1.1,1.2)])]) | move(7.0, 1.4, 0) | {b.m("wood_sleeper")} | {b.g("quench")}')
    b.brick_chimney_stack(-8.2, 4.8, 0.22, total_h=17.6, r_base=1.18, r_top=0.60)
    # Coal & silvery coke stock piles
    b.cone(2.2, 0.35, 2.0, x=6.8, y=-2.4, z0=0.22, segs=10, mat="coal_black", grp="props")
    b.cone(1.8, 0.28, 1.6, x=-6.4, y=-2.6, z0=0.22, segs=10, mat="stone_dark", grp="props")
    return b.build()


def build_ind_steam_boiler():
    b = VictorianBuilder("boiler", "19th-Century Unified Industrial Steam Boiler House (e2_boiler, ~18m x 14m x 18.5m)")
    b.yard(17.6, 13.6, 0.22, mat="cobble_yard", curb="stone_granite")
    # Grand arched red-brick boiler hall with roof monitor clerestory
    b.brick_hall(11.6, 8.2, 7.2, x=-1.8, y=0.6, z0=0.22, bays_x=5, bays_y=3, floors=2, grp="hall")
    b.gable_roof(11.6, 8.2, 3.1, x=-1.8, y=0.6, z0=7.42, axis="x", roof_mat="roof_slate", clerestory=True)
    b.factory_window_row(-1.8, -3.50, 1.85, 4, 7.8, w=1.45, h=3.85, face="-y", warm=True, arched=True)
    b.industrial_door(-7.6, 0.6, 0.22, face="-x", w=2.4, h=3.2, mat="cast_iron")
    # Three massive exterior riveted horizontal Lancashire steam boilers + copper pressure domes (+X)!
    for idx, by in enumerate((-2.2, 0.6, 3.4)):
        b.box(4.2, 1.8, 1.15, x=5.8, y=by, z0=0.22, mat="brick_deep", grp="boilers")
        b.cyl(1.05, 4.4, x=5.8, y=by, z0=2.05, segs=16, axis="x", mat="iron_rivet", grp="boilers")
        b.pipe(1.09, 1.04, 0.14, x=4.6, y=by, z0=2.05, segs=16, mat="brass_bright", grp="boilers", rot=(0, 90, 0))
        b.pipe(1.09, 1.04, 0.14, x=7.0, y=by, z0=2.05, segs=16, mat="brass_bright", grp="boilers", rot=(0, 90, 0))
        b.sphere(0.45, x=5.8, y=by, z=3.15, segs=10, rings=8, mat="copper_pipe", grp="boilers")
        b.tube([(5.8, by, 3.45), (5.8, by, 5.2), (3.8, by, 5.2)], r=0.20, mat="copper_pipe", grp="pipes")
    # Twin tall octagonal brick smokestacks behind hall
    b.brick_chimney_stack(-5.2, 5.4, 0.22, total_h=18.2, r_base=1.18, r_top=0.58)
    b.brick_chimney_stack(1.6, 5.4, 0.22, total_h=18.2, r_base=1.18, r_top=0.58)
    # Coal bunker & iron walkway
    b.cone(2.0, 0.30, 1.8, x=5.6, y=-4.8, z0=0.22, segs=10, mat="coal_black", grp="props")
    b.gas_lamp(-6.2, -5.2, 0.22)
    b.gas_lamp(2.4, -5.2, 0.22)
    return b.build()


def build_ind_coal_power_plant():
    b = VictorianBuilder("power_plant", "19th-Century Victorian Coal-Fired Power Station (e2_power1, ~24m x 17m x 23m)")
    b.yard(23.6, 16.6, 0.22, mat="cobble_yard", curb="stone_granite")
    # Monumental red-brick cathedral-of-power Turbine Hall (Battersea / Bankside Victorian precursor!)
    b.brick_hall(14.8, 9.2, 10.6, x=-2.2, y=0.6, z0=0.22, wall_mat="brick_red", bays_x=6, bays_y=3, floors=2, grp="turbine_hall")
    b.gable_roof(14.8, 9.2, 3.6, x=-2.2, y=0.6, z0=10.82, axis="x", roof_mat="roof_slate", clerestory=True)
    # Grand tall arched cathedral windows lighting the dynamo generators inside!
    b.factory_window_row(-2.2, -4.00, 2.2, 5, 11.2, w=1.55, h=6.4, face="-y", warm=True, arched=True)
    b.factory_window_row(-2.2, 5.20, 2.2, 5, 11.2, w=1.55, h=6.4, face="+y", warm=True, arched=True)
    # Attached lower red-brick coal boiler annex (+X)
    b.brick_hall(6.4, 7.6, 6.4, x=8.2, y=1.2, z0=0.22, wall_mat="brick_deep", bays_x=3, bays_y=3, floors=1, grp="boiler_wing")
    b.sawtooth_roof(6.4, 7.6, h=1.8, bays=2, x=8.2, y=1.2, z0=6.62, axis="y", roof_mat="roof_corrugated")
    # FOUR towering iconic Victorian corner brick chimneys (22.8m) flanking the station!
    for cx, cy in [(-8.6, 5.8), (-1.8, 5.8), (5.0, 5.8), (10.4, 5.8)]:
        b.brick_chimney_stack(cx, cy, 0.22, total_h=22.6, r_base=1.22, r_top=0.62)
    # Early 19th-century wrought-iron electrical switchyard gantry with copper busbars & ceramic insulators (-Y/+X)!
    b.box(5.4, 3.2, 0.45, x=8.2, y=-5.2, z0=0.22, mat="stone_granite", grp="switchyard")
    for tx in (6.4, 8.2, 10.0):
        b.cyl(0.68, 2.35, x=tx, y=-5.2, z0=0.67, segs=12, mat="iron_rivet", grp="switchyard")
        b.cyl(0.22, 0.95, x=tx, y=-5.2, z0=3.02, segs=10, mat="copper_pipe", grp="switchyard")
        b.sphere(0.24, x=tx, y=-5.2, z=4.05, segs=8, rings=6, mat="stone_trim", grp="switchyard")
    # Lattice iron gantry frame carrying overhead copper power cables
    b.inst(f"box(0.22, 0.22, 6.2, z0=0.67) | {b.m('cast_iron')}", [(5.8, -6.5, 0), (10.6, -6.5, 0)], grp="switchyard", tag="sp")
    b.box(5.4, 0.24, 0.28, x=8.2, y=-6.5, z0=6.45, mat="cast_iron", grp="switchyard")
    b.box(5.2, 0.12, 0.12, x=8.2, y=-6.5, z0=5.65, mat="copper_pipe", grp="switchyard")
    b.industrial_door(-9.6, 0.6, 0.22, face="-x", w=2.8, h=3.8, mat="cast_iron")
    b.gas_lamp(-8.4, -6.6, 0.22)
    b.gas_lamp(0.6, -6.6, 0.22)
    return b.build()


def build_ind_bessemer_steel():
    b = VictorianBuilder("steel_mill", "19th-Century Bessemer Steelworks & Blast Furnace Complex (e2_steel, ~24m x 18m x 22m)")
    b.yard(23.6, 17.6, 0.22, mat="cinder_earth", curb="stone_granite")
    b.rail_track(22.8, x=0, y=-6.8, z0=0.22, axis="x")
    # Massive 19th-century stone-and-riveted-iron Blast Furnace (-X) + 3 Cowper hot-blast stoves
    b.box(6.4, 6.4, 4.2, x=-6.8, y=2.4, z0=0.22, mat="stone_granite", grp="furnace")
    b.cone(2.85, 1.95, 11.4, x=-6.8, y=2.4, z0=4.42, segs=16, mat="iron_rust", grp="furnace")
    b.cyl(1.65, 3.8, x=-6.8, y=2.4, z0=15.82, segs=14, mat="cast_iron", grp="furnace")
    b.pipe(3.15, 2.75, 0.72, x=-6.8, y=2.4, z0=5.6, segs=16, mat="iron_rivet", grp="furnace")
    # Structural iron furnace scaffold + inclined ore skip bridge
    b.inst(f"box(0.32, 0.32, 18.2, z0=0.22) | {b.m('cast_iron')}",
           [(-9.6, -0.4, 0), (-4.0, -0.4, 0), (-9.6, 5.2, 0), (-4.0, 5.2, 0)], grp="scaffold", tag="sc")
    b.box(6.4, 6.4, 0.30, x=-6.8, y=2.4, z0=10.6, mat="iron_rivet", grp="scaffold")
    b.box(6.4, 6.4, 0.30, x=-6.8, y=2.4, z0=16.2, mat="iron_rivet", grp="scaffold")
    b.tube([(-6.8, 2.4, 18.8), (-1.4, 2.4, 18.8), (-1.4, 5.6, 10.6)], r=0.62, mat="iron_rivet", grp="pipes")
    # Three domed Cowper hot-blast stoves
    for sx in (-1.6, 1.4, 4.4):
        b.cyl(1.25, 13.8, x=sx, y=5.6, z0=0.22, segs=14, mat="iron_rivet", grp="stoves")
        b.sphere(1.25, x=sx, y=5.6, z=14.02, segs=12, rings=8, mat="iron_rust", grp="stoves")
    # Bessemer Converter & Steel Beam Rolling Mill Hall (+X/-Y) with fiery molten glow!
    b.brick_hall(12.2, 7.6, 7.4, x=4.4, y=-0.6, z0=0.22, wall_mat="brick_soot", bays_x=5, bays_y=3, floors=2, grp="rolling_mill")
    b.gable_roof(12.2, 7.6, 3.2, x=4.4, y=-0.6, z0=7.62, axis="x", roof_mat="roof_corrugated", clerestory=True)
    b.factory_window_row(4.4, -4.40, 2.0, 4, 8.6, w=1.5, h=3.2, face="-y", warm=True)
    # Glowing molten tap archway under blast furnace casthouse
    b.box(6.6, 4.4, 4.2, x=-6.8, y=-2.4, z0=0.22, mat="brick_deep", grp="casthouse")
    b.gable_roof(6.6, 4.4, 1.8, x=-6.8, y=-2.4, z0=4.42, axis="y", roof_mat="roof_corrugated", gable_mat="brick_deep")
    b.box(2.8, 0.28, 2.1, x=-6.8, y=-4.62, z0=0.45, mat="fire_furnace", grp="furnace_fire")
    b.brick_chimney_stack(9.2, 5.4, 0.22, total_h=21.5, r_base=1.22, r_top=0.60)
    # Stacked rolled steel I-beams & iron ore heap
    for bz in (0.22, 0.56, 0.90):
        b.box(4.6, 1.2, 0.22, x=4.2, y=-5.4, z0=bz, mat="steel_rail", grp="steel_beams")
    return b.build()


def build_ind_copper_smelter():
    b = VictorianBuilder("copper_smelt", "19th-Century Reverberatory Copper Smelter & Wire Drawing Mill (~17m x 13m x 16.5m)")
    b.yard(16.6, 12.6, 0.22, mat="cobble_yard", curb="stone_granite")
    # Main red-brick reverberatory smelter & wire-drawing hall
    b.brick_hall(11.4, 6.8, 6.4, x=-1.4, y=0.8, z0=0.22, wall_mat="brick_red", bays_x=5, bays_y=3, floors=2, grp="hall")
    b.sawtooth_roof(11.4, 6.8, h=1.9, bays=3, x=-1.4, y=0.8, z0=6.62, axis="x", roof_mat="roof_slate")
    b.factory_window_row(-1.4, -2.60, 1.65, 4, 8.0, w=1.25, h=1.65, face="-y", warm=True)
    b.factory_window_row(-1.4, -2.60, 4.05, 4, 8.0, w=1.25, h=1.55, face="-y", warm=False)
    # Exterior brick reverberatory furnace chamber with fiery hearth & tall chimney (+X)
    b.box(4.2, 4.6, 3.8, x=5.6, y=1.2, z0=0.22, mat="brick_soot", grp="furnace")
    b.box(1.6, 0.24, 1.4, x=5.6, y=-1.12, z0=0.85, mat="fire_furnace", grp="furnace_fire")
    b.brick_chimney_stack(6.0, 4.4, 0.22, total_h=16.2, r_base=1.02, r_top=0.52)
    # Gleaming copper ingot stacks & huge wooden spools wound with bright copper wire!
    for sx in (-4.4, -2.6, -0.8):
        b.cyl(0.72, 0.95, x=sx, y=-4.4, z0=0.94, segs=14, axis="y", mat="copper_pipe", grp="spools")
        b.cyl(0.84, 0.14, x=sx, y=-4.92, z0=0.94, segs=14, axis="y", mat="wood_oak", grp="spools")
        b.cyl(0.84, 0.14, x=sx, y=-3.88, z0=0.94, segs=14, axis="y", mat="wood_oak", grp="spools")
    b.cone(1.6, 0.26, 1.4, x=4.6, y=-4.2, z0=0.22, segs=10, mat="ore_copper", grp="props")
    b.industrial_door(-7.1, 0.8, 0.22, face="-x", w=2.2, h=3.0)
    return b.build()


def build_ind_cement_kiln():
    b = VictorianBuilder("cement_kiln", "19th-Century Bottle/Shaft Portland Cement & Lime Kiln Works (e2_build3, ~19m x 14m x 18.5m)")
    b.yard(18.6, 13.6, 0.22, mat="cobble_warm", curb="stone_granite")
    # Three iconic 19th-century Victorian "Bottle Kilns" (tapered brick-stone calcining towers — authentic 1850s-1890s!)
    for kx in (-5.6, -2.0, 1.6):
        b.box(3.2, 3.2, 3.6, x=kx, y=2.6, z0=0.22, mat="stone_granite", grp="kilns")
        b.cone(1.55, 0.68, 10.6, x=kx, y=2.6, z0=3.82, segs=12, mat="brick_ochre", grp="kilns")
        b.pipe(0.84, 0.56, 0.55, x=kx, y=2.6, z0=14.3, segs=12, mat="brick_soot", grp="chimney_top")
        b.box(1.15, 0.24, 1.35, x=kx, y=0.96, z0=0.55, mat="fire_furnace", grp="kiln_fire")
    # Inclined early iron rotary kiln cylinder + brick clinker grinding mill (+X)
    b.cyl(1.15, 7.6, x=5.6, y=1.8, z0=2.8, segs=14, axis="y", mat="iron_rust", grp="rotary", rot=(10, 0, 0))
    b.box(2.4, 2.2, 2.4, x=5.6, y=-2.2, z0=0.22, mat="brick_red", grp="rotary")
    b.brick_chimney_stack(6.2, 5.2, 0.22, total_h=17.8, r_base=1.08, r_top=0.55)
    # Brick bagging warehouse & loading dock (-Y)
    b.brick_hall(9.6, 4.4, 4.8, x=-2.2, y=-3.2, z0=0.22, wall_mat="brick_ochre", bays_x=4, bays_y=2, floors=1, grp="mill")
    b.gable_roof(9.6, 4.4, 1.9, x=-2.2, y=-3.2, z0=5.02, axis="x", roof_mat="roof_slate")
    b.factory_window_row(-2.2, -5.40, 1.65, 3, 5.6, w=1.15, h=1.85, face="-y", warm=True)
    b.cone(1.8, 0.30, 1.6, x=5.4, y=-4.6, z0=0.22, segs=10, mat="lime_white", grp="props")
    return b.build()


def build_ind_masonry_works():
    b = VictorianBuilder("masonry", "19th-Century Victorian Brick, Mortar & Masonry Precast Yard (e2_build3, ~16.5m x 12.5m x 11m)")
    b.yard(16.2, 12.2, 0.22, mat="cobble_warm", curb="stone_granite")
    # Red-brick masonry & steam mortar mixer hall
    b.brick_hall(9.8, 5.8, 5.8, x=-2.2, y=1.4, z0=0.22, wall_mat="brick_red", bays_x=4, bays_y=2, floors=2, grp="hall")
    b.gable_roof(9.8, 5.8, 2.4, x=-2.2, y=1.4, z0=6.02, axis="x", roof_mat="roof_terra", clerestory=True)
    b.factory_window_row(-2.2, -1.50, 1.6, 3, 6.2, w=1.25, h=1.55, face="-y", warm=True)
    b.factory_window_row(-2.2, -1.50, 3.85, 3, 6.2, w=1.25, h=1.45, face="-y", warm=False)
    b.industrial_door(-2.2, -1.50, 0.22, face="-y", w=2.1, h=2.7)
    # Outdoor riveted steel mortar mixing drum + overhead wood/iron hoist gantry (+X)
    b.cyl(1.35, 2.2, x=5.2, y=1.6, z0=1.2, segs=14, mat="iron_rivet", grp="mixer")
    b.inst(f"box(0.24, 0.24, 4.6, z0=0.22) | {b.m('cast_iron')}", [(3.6, 0.2, 0), (6.8, 0.2, 0), (3.6, 3.0, 0), (6.8, 3.0, 0)], grp="mixer", tag="mp")
    b.box(3.8, 3.4, 0.28, x=5.2, y=1.6, z0=4.65, mat="iron_rivet", grp="mixer")
    b.brick_chimney_stack(-6.6, 4.6, 0.22, total_h=11.0, r_base=0.82, r_top=0.44)
    # Precast stone arch blocks, brick pallets & steel rebar bundles
    for bx in (-5.4, -3.2, -1.0):
        b.box(1.4, 1.1, 1.05, x=bx, y=-3.8, z0=0.22, mat="stone_trim", grp="blocks")
    b.box(1.5, 1.1, 1.05, x=1.6, y=-3.8, z0=0.22, mat="brick_red", grp="blocks")
    b.box(3.8, 0.9, 0.42, x=5.0, y=-3.8, z0=0.22, mat="steel_rail", grp="blocks")
    return b.build()


def build_ind_niter_refinery():
    b = VictorianBuilder("niter", "19th-Century Saltpeter Leaching & Crystallization Refinery (e2_sulfur, ~16m x 12.5m x 13.5m)")
    b.yard(15.6, 12.2, 0.22, mat="cobble_yard", curb="stone_granite")
    # Brick boiling & crystallization workshop with high vented roof monitor
    b.brick_hall(9.2, 5.6, 5.4, x=-2.2, y=1.4, z0=0.22, wall_mat="brick_ochre", bays_x=4, bays_y=2, floors=1, grp="hall")
    b.gable_roof(9.2, 5.6, 2.3, x=-2.2, y=1.4, z0=5.62, axis="x", roof_mat="roof_slate", clerestory=True)
    b.factory_window_row(-2.2, -1.40, 1.75, 3, 5.6, w=1.2, h=2.1, face="-y", warm=True)
    b.brick_chimney_stack(-6.4, 4.6, 0.22, total_h=13.2, r_base=0.88, r_top=0.46)
    # Row of 4 timber-hooped saltpeter leaching vats & copper boiling kettles (+X)
    for vx, vy in [(4.0, 2.6), (6.0, 2.6), (4.0, 0.2), (6.0, 0.2)]:
        b.pipe(0.88, 0.76, 1.55, x=vx, y=vy, z0=0.22, segs=12, mat="wood_oak", grp="vats")
        b.cyl(0.75, 1.25, x=vx, y=vy, z0=0.26, segs=12, mat="niter_pale", grp="vats")
        b.pipe(0.91, 0.87, 0.08, x=vx, y=vy, z0=0.65, segs=12, mat="cast_iron", grp="vats")
    b.cyl(1.1, 1.6, x=5.0, y=-3.2, z0=0.22, segs=14, mat="copper_pipe", grp="kettle")
    b.tube([(5.0, -3.2, 1.8), (5.0, -3.2, 3.6), (2.2, 0.4, 3.6)], r=0.16, mat="copper_pipe", grp="pipes")
    # Pale crystalline saltpeter mounds & wooden barrels
    b.cone(1.65, 0.26, 1.45, x=-3.6, y=-3.8, z0=0.22, segs=10, mat="niter_pale", grp="props")
    b.cargo_crates(0.4, -4.0, 0.22)
    return b.build()


def build_ind_victorian_chem():
    b = VictorianBuilder("chem_works", "19th-Century Victorian Lead-Chamber Chemical Works (t_chem, ~19m x 14m x 17.5m)")
    b.yard(18.6, 13.6, 0.22, mat="cobble_yard", curb="stone_granite")
    # Brick laboratory & reaction hall (-X)
    b.brick_hall(9.2, 6.4, 6.8, x=-3.8, y=1.2, z0=0.22, wall_mat="brick_deep", bays_x=4, bays_y=2, floors=2, grp="lab_hall")
    b.gable_roof(9.2, 6.4, 2.6, x=-3.8, y=1.2, z0=7.02, axis="x", roof_mat="roof_slate", clerestory=True)
    b.factory_window_row(-3.8, -2.00, 1.7, 3, 5.8, w=1.2, h=1.6, face="-y", warm=True)
    b.factory_window_row(-3.8, -2.00, 4.1, 3, 5.8, w=1.2, h=1.6, face="-y", warm=False)
    # Iconic 19th-century Lead-Chamber Acid Towers (timber-framed lead chambers + elevated copper condensers!)
    b.box(6.6, 5.2, 5.4, x=4.8, y=1.4, z0=2.4, mat="iron_rivet", grp="chambers")
    b.inst(f"box(0.28, 0.28, 7.8, z0=0.22) | {b.m('wood_sleeper')}",
           [(1.6, -1.2, 0), (4.8, -1.2, 0), (8.0, -1.2, 0), (1.6, 4.0, 0), (8.0, 4.0, 0)], grp="chambers", tag="cp")
    b.gable_roof(6.6, 5.2, 1.9, x=4.8, y=1.4, z0=7.8, axis="x", roof_mat="roof_corrugated", gable_mat="iron_rivet")
    # Twin copper scrubbing columns & ornate overhead copper pipe bridge!
    for tx in (2.8, 6.4):
        b.cyl(1.05, 8.6, x=tx, y=-3.4, z0=0.22, segs=14, mat="copper_patina", grp="towers")
        b.pipe(1.12, 1.04, 0.16, x=tx, y=-3.4, z0=3.2, segs=14, mat="brass_bright", grp="towers")
        b.pipe(1.12, 1.04, 0.16, x=tx, y=-3.4, z0=6.2, segs=14, mat="brass_bright", grp="towers")
        b.sphere(1.05, x=tx, y=-3.4, z=8.82, segs=12, rings=8, mat="copper_pipe", grp="towers")
    b.tube([(2.8, -3.4, 9.6), (2.8, -1.2, 9.6), (-0.8, 1.2, 6.2)], r=0.22, mat="copper_pipe", grp="pipes")
    b.tube([(6.4, -3.4, 9.6), (6.4, 0.4, 9.6), (6.4, 0.4, 7.6)], r=0.22, mat="copper_pipe", grp="pipes")
    b.brick_chimney_stack(-7.6, 5.2, 0.22, total_h=17.2, r_base=1.10, r_top=0.54)
    b.cone(1.5, 0.24, 1.3, x=-4.4, y=-4.6, z0=0.22, segs=10, mat="sulfur_yellow", grp="props")
    return b.build()


def build_ind_gunpowder_mill():
    b = VictorianBuilder("gunpowder", "19th-Century Blast-Walled Black Powder Mill & Arsenal Foundry (e2_gunpowder, ~17m x 13m x 14m)")
    b.yard(16.6, 12.6, 0.22, mat="cobble_yard", curb="stone_granite")
    # Thick sloped granite blast-berm retaining wall protecting the powder mill
    b.box(15.6, 0.65, 2.4, x=0, y=5.8, z0=0.22, mat="stone_granite", grp="blast_wall")
    b.box(0.65, 11.4, 2.4, x=-7.6, y=0, z0=0.22, mat="stone_granite", grp="blast_wall")
    # Heavy red-brick ordnance & cannon foundry hall (+X)
    b.brick_hall(8.6, 6.0, 6.2, x=2.6, y=1.2, z0=0.22, wall_mat="brick_deep", bays_x=4, bays_y=2, floors=2, grp="arsenal")
    b.gable_roof(8.6, 6.0, 2.5, x=2.6, y=1.2, z0=6.42, axis="x", roof_mat="roof_slate", clerestory=True)
    b.factory_window_row(2.6, -1.80, 1.7, 3, 5.4, w=1.15, h=1.6, face="-y", warm=True)
    b.factory_window_row(2.6, -1.80, 4.0, 3, 5.4, w=1.15, h=1.5, face="-y", warm=False)
    # Separate powder incorporating mill with steam wheel on -X (isolated for safety!)
    b.brick_hall(4.8, 4.6, 4.2, x=-4.6, y=1.2, z0=0.22, wall_mat="brick_red", bays_x=2, bays_y=2, floors=1, grp="mill")
    b.gable_roof(4.8, 4.6, 1.8, x=-4.6, y=1.2, z0=4.42, axis="y", roof_mat="roof_corrugated")
    b.pipe(1.45, 1.20, 0.32, x=-1.95, y=1.2, z0=2.2, segs=16, mat="cast_iron", grp="mill_wheel", rot=(0, 90, 0))
    b.brick_chimney_stack(6.4, 4.6, 0.22, total_h=13.8, r_base=0.92, r_top=0.48)
    # Outdoor brass cannon barrels on proofing racks & powder kegs!
    for cy in (-3.6, -4.6):
        b.cyl(0.24, 2.8, x=2.6, y=cy, z0=1.05, segs=12, axis="x", mat="brass_bright", grp="cannons")
        b.box(0.42, 0.72, 0.82, x=1.9, y=cy, z0=0.22, mat="wood_oak", grp="cannons")
        b.box(0.42, 0.72, 0.82, x=3.3, y=cy, z0=0.22, mat="wood_oak", grp="cannons")
    b.cone(1.4, 0.22, 1.2, x=-4.6, y=-3.8, z0=0.22, segs=10, mat="sulfur_yellow", grp="props")
    b.cargo_crates(-2.0, -4.0, 0.22)
    b.banner(6.8, -4.6, 0.22, h=5.2, color="flag_crimson")
    return b.build()


def build_ind_lightbulb_factory():
    b = VictorianBuilder("bulb_factory", "19th-Century Edison Carbon-Filament Lightbulb Works (e2_bulb Era2 Finale, ~18m x 13.5m x 15m)")
    b.yard(17.6, 13.2, 0.22, mat="cobble_yard", curb="stone_trim")
    # Prestigious ornate red-brick & sandstone multi-story Victorian electrical factory!
    b.brick_hall(13.2, 7.6, 8.6, x=-0.8, y=0.8, z0=0.22, wall_mat="brick_red", trim_mat="stone_trim", bays_x=6, bays_y=3, floors=3, grp="factory")
    b.sawtooth_roof(13.2, 7.6, h=2.1, bays=4, x=-0.8, y=0.8, z0=8.82, axis="x", roof_mat="roof_slate", glass_mat="glass_crystal")
    # Glowing multi-story rows of illuminated filament test windows!
    for fz in (1.7, 4.2, 6.6):
        b.factory_window_row(-0.8, -3.00, fz, 5, 9.8, w=1.35, h=1.75, face="-y", warm=True, arched=(fz > 5.0))
        b.factory_window_row(-0.8, 4.60, fz, 5, 9.8, w=1.35, h=1.75, face="+y", warm=True, arched=False)
    # Ornate front entry clock gable & glowing giant Victorian test bulb marquee!
    b.box(3.4, 1.2, 4.2, x=-0.8, y=-3.5, z0=0.22, mat="stone_sand", grp="entry")
    b.industrial_door(-0.8, -4.1, 0.22, face="-y", w=2.0, h=2.8, mat="wood_mahogany")
    b.sphere(0.68, x=-0.8, y=-4.1, z=5.05, segs=12, rings=10, mat="lamp_glow", grp="marquee_bulb")
    b.cyl(0.32, 0.45, x=-0.8, y=-4.1, z0=4.22, segs=10, mat="brass_bright", grp="marquee_bulb")
    # Brick vacuum-pump annex & slender brick smokestack (+X)
    b.brick_chimney_stack(7.0, 4.2, 0.22, total_h=14.8, r_base=0.92, r_top=0.48)
    b.gas_lamp(-5.8, -5.0, 0.22, h=3.8)
    b.gas_lamp(4.2, -5.0, 0.22, h=3.8)
    b.iron_fence_run(-8.4, -6.2, -2.6, -6.2, z0=0.22)
    b.iron_fence_run(1.2, -6.2, 8.4, -6.2, z0=0.22)
    return b.build()


MINING_ENERGY_SPECS = [
    {"id": "ind_coal_mine", "name": "深井煤矿提升井架与煤仓", "en": "Victorian Deep-Shaft Coal Mine", "category": "mining", "techIds": ["e1_mine1", "e2_steel"], "techLabel": "煤炭深井采掘", "roleId": "r21_steam_mech", "footprint": [17.6, 13.6], "dynamicHooks": ["coal_mine/hoist_wheels", "coal_mine/chimney_top"], "desc": "19世纪经典钢桁架A字提升井架、双辐天轮、红砖蒸汽卷扬机房与跨轨煤炭装车漏斗仓。", "builder": build_ind_coal_mine},
    {"id": "ind_iron_mine", "name": "重型露天铁矿蒸汽绞车场", "en": "Steam Iron Ore Mine & Crusher", "category": "mining", "techIds": ["e2_steel"], "techLabel": "钢梁冶炼（重型铁矿）", "roleId": "r16_steelworker", "footprint": [17.6, 13.6], "dynamicHooks": ["iron_mine/chimney_top"], "desc": "红砖拱门矿洞、窄轨矿车斜坡、锯齿顶蒸汽碎矿车间与跨铁轨装矿钢龙门架。", "builder": build_ind_iron_mine},
    {"id": "ind_copper_mine", "name": "露天铜矿与洗矿选矿厂", "en": "Victorian Copper Stamp Mill", "category": "mining", "techIds": ["e2_power1", "e2_bulb"], "techLabel": "铜矿开采与选矿", "roleId": "r23_electrician", "footprint": [16.8, 13.2], "dynamicHooks": ["copper_mine/chimney_top"], "desc": "阶梯状孔雀绿铜矿采壁、木架运矿桥、双层红砖捣矿厂房与室外洗矿木槽。", "builder": build_ind_copper_mine},
    {"id": "ind_quarry_works", "name": "石灰石采石场与蒸汽吊机", "en": "Limestone Quarry & Steam Derrick", "category": "mining", "techIds": ["e2_build3"], "techLabel": "建造技术 III（石灰石）", "roleId": "r19_builder3", "footprint": [16.8, 13.2], "dynamicHooks": ["quarry/crane_boom"], "desc": "阶梯白灰岩采石崖、重型拉索式蒸汽旋臂吊机、红砖绞车房与精切方石荒料场。", "builder": build_ind_quarry_works},
    {"id": "ind_coke_oven", "name": "工业炼焦炉组与熄焦塔", "en": "Victorian Coke Oven Battery", "category": "energy", "techIds": ["e2_steel"], "techLabel": "钢梁冶炼（焦炭）", "roleId": "r16_steelworker", "footprint": [19.6, 13.6], "dynamicHooks": ["coke_oven/oven_fire", "coke_oven/chimney_top"], "desc": "8联红砖干馏炼焦炉群配炽热炉门、铸铁立柱拉筋、架空荒煤气管与高耸木构熄焦塔。", "builder": build_ind_coke_oven},
    {"id": "ind_steam_boiler", "name": "统一工业蒸汽锅炉房", "en": "Victorian Steam Boiler House", "category": "energy", "techIds": ["e2_boiler"], "techLabel": "锅炉与蒸汽发电", "roleId": "r21_steam_mech", "footprint": [17.6, 13.6], "dynamicHooks": ["boiler/chimney_top"], "desc": "高拱窗红砖锅炉大厅、室外三联铆接卧式兰开夏蒸汽锅炉配紫铜汽包与双砖砌大烟囱。", "builder": build_ind_steam_boiler},
    {"id": "ind_coal_power_plant", "name": "维多利亚燃煤火力发电厂", "en": "Victorian Coal Power Station", "category": "energy", "techIds": ["e2_power1", "t_em"], "techLabel": "一级能源（燃煤火电）", "roleId": "r23_electrician", "footprint": [23.6, 16.6], "dynamicHooks": ["power_plant/chimney_top"], "desc": "教堂级高拱窗红砖汽轮机大厅、四座22.6m高耸红砖大烟囱与早期铸铁瓷瓶变电出线构架。", "builder": build_ind_coal_power_plant},
    {"id": "ind_bessemer_steel", "name": "贝塞麦炼钢厂与高炉群", "en": "Bessemer Steelworks & Furnace", "category": "metallurgy", "techIds": ["e2_steel"], "techLabel": "钢梁冶炼", "roleId": "r16_steelworker", "footprint": [23.6, 17.6], "dynamicHooks": ["steel_mill/furnace_fire", "steel_mill/chimney_top"], "desc": "19世纪石基铆接钢壳高炉、三座穹顶热风炉、炽红铁水出铁屋与贝塞麦转炉轧钢长厅。", "builder": build_ind_bessemer_steel},
    {"id": "ind_copper_smelter", "name": "精铜冶炼与铜线拉丝厂", "en": "Copper Smelter & Wire Mill", "category": "metallurgy", "techIds": ["e2_power1", "e2_bulb"], "techLabel": "精铜件与铜导线", "roleId": "r23_electrician", "footprint": [16.6, 12.6], "dynamicHooks": ["copper_smelt/furnace_fire", "copper_smelt/chimney_top"], "desc": "锯齿天窗红砖拉丝车间、室外反射炉与满绕亮红铜线的巨型木线盘堆场。", "builder": build_ind_copper_smelter},
    {"id": "ind_cement_kiln", "name": "维多利亚瓶式水泥窑厂", "en": "Victorian Bottle Cement Kilns", "category": "metallurgy", "techIds": ["e2_build3"], "techLabel": "建造技术 III（水泥）", "roleId": "r19_builder3", "footprint": [18.6, 13.6], "dynamicHooks": ["cement_kiln/kiln_fire", "cement_kiln/chimney_top"], "desc": "19世纪极具辨识度的三联红黄砖瓶式波特兰水泥煅烧窑与早期倾斜回转筒窑（绝非现代水泥塔）。", "builder": build_ind_cement_kiln},
    {"id": "ind_masonry_works", "name": "砖石预制与砂浆搅拌工坊", "en": "Victorian Masonry Precast Yard", "category": "metallurgy", "techIds": ["e2_build3"], "techLabel": "建造技术 III（砖石建材）", "roleId": "r19_builder3", "footprint": [16.2, 12.2], "dynamicHooks": ["masonry/chimney_top"], "desc": "两层红砖建材工坊、铆接铁制蒸汽砂浆搅拌塔与成排石拱预制件、红砖垛与钢梁束。", "builder": build_ind_masonry_works},
    {"id": "ind_niter_refinery", "name": "硝石结晶提炼厂", "en": "Saltpeter Leaching Refinery", "category": "chemical", "techIds": ["e2_sulfur"], "techLabel": "硝石提炼", "roleId": "r15_niter_worker", "footprint": [15.6, 12.2], "dynamicHooks": ["niter/chimney_top"], "desc": "黄砖结晶熬煮房、四联铁箍木质硝土淋滤池、紫铜煮硝大锅与浅黄硝石结晶堆。", "builder": build_ind_niter_refinery},
    {"id": "ind_victorian_chem", "name": "维多利亚铅室化工厂", "en": "Victorian Lead-Chamber Chemical Works", "category": "chemical", "techIds": ["t_chem", "e2_sulfur"], "techLabel": "基础化学 / 工业化工", "roleId": "r15_niter_worker", "footprint": [18.6, 13.6], "dynamicHooks": ["chem_works/chimney_top"], "desc": "19世纪木架铅室反应塔、双座铜绿洗涤吸收塔、高架紫铜冷凝管桥与硫磺原料堆。", "builder": build_ind_victorian_chem},
    {"id": "ind_gunpowder_mill", "name": "黑火药磨坊与军工厂", "en": "Black Powder Mill & Arsenal", "category": "chemical", "techIds": ["e2_gunpowder"], "techLabel": "黑火药与热武器（武器 II）", "roleId": "r17_musketeer", "footprint": [16.6, 12.6], "dynamicHooks": ["gunpowder/mill_wheel", "gunpowder/chimney_top"], "desc": "花岗岩防爆隔离墙、独立火药碾磨间、红砖火炮铸造大厅与室外黄铜试炮架。", "builder": build_ind_gunpowder_mill},
    {"id": "ind_lightbulb_factory", "name": "电灯泡真空吹制封装厂", "en": "Victorian Lightbulb Works", "category": "chemical", "techIds": ["e2_bulb"], "techLabel": "电灯泡与城市照明（跨入时代三）", "roleId": "r23_electrician", "footprint": [17.6, 13.2], "dynamicHooks": ["bulb_factory/marquee_bulb", "bulb_factory/chimney_top"], "desc": "三层红砖锯齿天窗电气工厂，全立面点亮暖黄碳丝试灯窗，门楣高悬巨型发光玻璃灯泡雕塑。", "builder": build_ind_lightbulb_factory},
]
