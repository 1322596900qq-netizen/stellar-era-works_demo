# -*- coding: utf-8 -*-
"""
ind_assets_port_civic.py — Era 2 Pure 19th-Century Victorian Industrial Assets (Part 3: 17 Assets)
- Port, Shipyard & Storage (5): iron_port_wharf, steel_drydock, brick_warehouse, gasometer_tanks, steam_pump_hub
- Victorian Residential & Civic (8): worker_rowhouses, artisan_corner_house, engineer_villa, victorian_city_hall,
                                     central_bank, royal_post_telegraph, polytechnic_observatory, brick_hospital_fire
- Static Transport & Street Entities (4): ent_steam_train_set, ent_steamships_pack, ent_steam_vehicles_tram, ent_victorian_street_props
"""
import math
from sculta_ind_kit import VictorianBuilder, f


def build_ind_iron_port_wharf():
    b = VictorianBuilder("iron_port", "Anno 1800 Style Cast-Iron Portal Crane Industrial Deep-Water Wharf (~24m x 16m x 16m)")
    # Deep harbor canal (-Y) & dressed granite quay wall (+Y)
    b.box(23.6, 7.6, 0.16, x=0, y=-4.0, z0=0, mat="water_canal", grp="water")
    b.box(23.6, 8.4, 1.85, x=0, y=4.0, z0=0, mat="stone_granite", grp="quay")
    b.box(23.6, 0.55, 0.28, x=0, y=0.05, z0=1.85, mat="stone_trim", grp="quay")
    # Dockside standard-gauge cargo rail track along quay edge
    b.rail_track(22.6, x=0, y=1.8, z0=1.85, axis="x")
    # Twin 19th-century Rail-Mounted Steam Cast-Iron Portal Jib Cranes (dynamic hook: iron_port/cranes)!
    for cx in (-5.2, 4.8):
        # Straddling portal legs spanning over the dockside railway track!
        b.inst(f"box(0.30, 0.30, 4.4, z0=1.85) | {b.m('cast_iron')}",
               [(cx - 1.6, 0.4, 0), (cx + 1.6, 0.4, 0), (cx - 1.6, 3.2, 0), (cx + 1.6, 3.2, 0)], grp="cranes", tag="cl")
        b.box(3.8, 3.4, 0.45, x=cx, y=1.8, z0=6.25, mat="iron_rivet", grp="cranes")
        # Rotating steam boiler & operator cab atop gantry
        b.box(2.6, 2.8, 2.6, x=cx, y=1.8, z0=6.70, mat="iron_vic_green", grp="cranes")
        b.cyl(0.24, 2.2, x=cx + 0.8, y=2.6, z0=9.30, segs=8, mat="cast_iron", grp="cranes")
        # Long latticed iron jib reaching out over water (-Y)
        b.tube([(cx, 0.8, 7.4), (cx, -5.2, 14.8)], r=0.20, mat="iron_rust", grp="cranes")
        b.tube([(cx, 2.6, 9.2), (cx, -5.2, 14.8)], r=0.07, mat="steel_rail", grp="cranes")
        b.cyl(0.05, 8.2, x=cx, y=-5.2, z0=6.6, segs=6, mat="steel_rail", grp="cranes")
        b.box(1.6, 1.4, 1.2, x=cx, y=-5.2, z0=5.4, mat="wood_crate", grp="cranes")
    # Dockside red-brick customs transit shed (+Y rear)
    b.brick_hall(14.8, 4.2, 5.2, x=-0.4, y=5.8, z0=1.85, wall_mat="brick_red", bays_x=6, bays_y=2, floors=1, grp="shed")
    b.gable_roof(14.8, 4.2, 2.0, x=-0.4, y=5.8, z0=7.05, axis="x", roof_mat="roof_slate")
    for dx in (-4.8, -0.4, 4.0):
        b.industrial_door(dx, 3.7, 1.85, face="-y", w=2.2, h=2.9, mat="wood_mahogany")
    b.cargo_crates(-9.6, 4.6, 1.85)
    b.cargo_crates(9.2, 4.6, 1.85)
    b.gas_lamp(-10.4, 0.5, 1.85)
    b.gas_lamp(10.4, 0.5, 1.85)
    return b.build()


def build_ind_steel_drydock():
    b = VictorianBuilder("steel_dock", "19th-Century Heavy Steel Steamship Graving Drydock & Gantry Cranes (e2_steelship, ~26m x 18m x 17.5m)")
    b.box(25.6, 4.2, 0.16, x=0, y=-6.8, z0=0, mat="water_canal", grp="water")
    # Massive stepped granite graving drydock walls flanking central ship basin
    b.box(6.4, 13.6, 2.6, x=-9.6, y=2.0, z0=0, mat="stone_granite", grp="basin")
    b.box(6.4, 13.6, 2.6, x=9.6, y=2.0, z0=0, mat="stone_granite", grp="basin")
    b.box(25.6, 3.2, 2.6, x=0, y=7.2, z0=0, mat="stone_granite", grp="basin")
    b.box(12.8, 10.6, 0.45, x=0, y=0.5, z0=0, mat="stone_dark", grp="basin")
    # Riveted steel ironclad/steamship hull under construction on keel blocks inside drydock!
    b.raw(
        f'wip_hull = loft(['
        f' (0.85, [(0,-5.4),(1.5,-3.2),(2.0,0.5),(1.5,3.8),(0,5.0),(-1.5,3.8),(-2.0,0.5),(-1.5,-3.2)]),'
        f' (3.85, [(0,-6.8),(2.5,-3.6),(3.1,0.5),(2.6,4.2),(0,5.6),(-2.6,4.2),(-3.1,0.5),(-2.5,-3.6)])'
        f']) | {b.m("iron_rust")} | {b.g("ship_wip")}'
    )
    b.box(4.4, 5.2, 1.8, x=0, y=1.4, z0=3.85, mat="iron_rivet", grp="ship_wip")
    b.cyl(0.68, 3.6, x=0, y=0.2, z0=5.65, segs=12, mat="cast_iron", grp="ship_wip")
    # Tall steel truss shipbuilding gantry framing BOTH sides of the drydock!
    for sx in (-5.6, 5.6):
        b.inst(f"box(0.32, 0.32, 11.4, z0=2.6) | {b.m('iron_rivet')}",
               [(sx, -3.4, 0), (sx, 0.6, 0), (sx, 4.6, 0)], grp="gantry", tag="sp")
        b.box(0.45, 9.2, 0.55, x=sx, y=0.6, z0=13.8, mat="iron_rivet", grp="gantry")
    # Overhead traveling bridge crane spanning across the hull (dynamic hook: steel_dock/overhead_crane)
    b.box(12.6, 1.4, 0.85, x=0, y=-0.4, z0=14.3, mat="iron_rust", grp="overhead_crane")
    b.cyl(0.06, 6.2, x=0, y=-0.4, z0=8.1, segs=6, mat="steel_rail", grp="overhead_crane")
    # Brick boiler & plate-bending shop on -X quay
    b.brick_hall(5.2, 9.6, 5.4, x=-9.8, y=2.2, z0=2.6, wall_mat="brick_red", bays_x=2, bays_y=4, floors=1, grp="shop")
    b.sawtooth_roof(5.2, 9.6, h=1.8, bays=3, x=-9.8, y=2.2, z0=8.0, axis="y", roof_mat="roof_slate")
    b.brick_chimney_stack(10.6, 6.4, 2.6, total_h=14.5, r_base=0.95, r_top=0.48)
    return b.build()


def build_ind_brick_warehouse():
    b = VictorianBuilder("warehouse", "19th-Century Speicherstadt Multi-Story Red-Brick Industrial Warehouse (~20m x 14m x 15m)")
    b.yard(19.6, 13.6, 0.22, mat="cobble_yard", curb="stone_granite")
    # Hamburg Speicherstadt / London Docklands inspired 3-story brick warehouse with projecting loading lucarnes!
    b.brick_hall(15.6, 8.8, 10.6, x=0, y=0.6, z0=0.22, wall_mat="brick_red", trim_mat="stone_sand", bays_x=6, bays_y=3, floors=3, grp="warehouse")
    b.gable_roof(15.6, 8.8, 3.6, x=0, y=0.6, z0=10.82, axis="x", roof_mat="roof_slate", clerestory=False)
    # Two iconic projecting brick hoist gables (lucarnes) with overhanging cast-iron pulley booms!
    for gx in (-4.2, 4.2):
        b.box(2.8, 1.2, 12.2, x=gx, y=-4.1, z0=0.22, mat="brick_deep", grp="hoist_gables")
        b.gable_roof(2.8, 1.8, 2.0, x=gx, y=-4.1, z0=12.42, axis="y", roof_mat="roof_slate", gable_mat="brick_deep")
        b.box(0.24, 2.2, 0.24, x=gx, y=-5.1, z0=13.2, mat="cast_iron", grp="hoist_beams")
        # Vertically aligned cargo loading shutter doors on floors 1, 2, 3
        for dz in (1.2, 4.4, 7.6):
            b.box(1.55, 0.22, 2.25, x=gx, y=-4.72, z0=dz, mat="wood_mahogany", grp="hoist_gables")
    # Arched warehouse windows flanking hoist bays
    for fz in (1.7, 4.6, 7.6):
        b.factory_window_row(0, -3.80, fz, 1, 0, w=1.45, h=1.85, face="-y", warm=True)
        b.factory_window_row(0, 5.00, fz, 5, 11.6, w=1.30, h=1.85, face="+y", warm=False)
    # Stone loading platform along front (-Y) + crates & barrels
    b.box(16.2, 2.2, 0.95, x=0, y=-4.9, z0=0.22, mat="stone_granite", grp="dock")
    b.cargo_crates(-6.6, -5.2, 1.17)
    b.cargo_crates(0.0, -5.2, 1.17)
    b.gas_lamp(-8.4, -5.8, 0.22)
    b.gas_lamp(8.4, -5.8, 0.22)
    return b.build()


def build_ind_gasometer_tanks():
    b = VictorianBuilder("gasometer", "19th-Century Victorian Cast-Iron Guide-Frame Gasometer & Water Cisterns (e2_storage2, ~20m x 14m x 14.5m)")
    b.yard(19.6, 13.6, 0.22, mat="cobble_yard", curb="stone_granite")
    # ICONIC 19th-Century Telescopic Iron Gas Holder (Gasometer) wrapped in an ornate cast-iron lattice cage!
    gx, gy = -3.4, 0.6
    b.cyl(5.2, 1.6, x=gx, y=gy, z0=0.22, segs=20, mat="brick_red", grp="gasometer")
    b.cyl(4.65, 8.6, x=gx, y=gy, z0=1.82, segs=20, mat="iron_vic_green", grp="gasometer_bell")
    b.sphere(4.65, x=gx, y=gy, z=10.35, segs=18, rings=8, scale=(1.0, 1.0, 0.24), mat="iron_rivet", grp="gasometer_bell")
    # External 10-column Victorian cast-iron guide frame & horizontal ring girders surrounding the bell!
    g_pts = [(gx + 5.15 * math.cos(i * math.pi / 5), gy + 5.15 * math.sin(i * math.pi / 5), 1.82) for i in range(10)]
    b.inst(f"cyl(0.22, 12.2, segs=8, z0=0) | {b.m('cast_iron')}", g_pts, grp="guide_frame", tag="gc")
    for hz in (5.6, 9.6, 13.6):
        b.pipe(5.28, 5.02, 0.34, x=gx, y=gy, z0=hz, segs=20, mat="cast_iron", grp="guide_frame")
    # Twin riveted iron vertical fresh-water tanks (+X) with brick valve pump house
    for ty in (-2.4, 2.8):
        b.cyl(2.25, 1.2, x=5.6, y=ty, z0=0.22, segs=16, mat="stone_granite", grp="water_tanks")
        b.cyl(2.05, 6.2, x=5.6, y=ty, z0=1.42, segs=16, mat="iron_rivet", grp="water_tanks")
        b.pipe(2.12, 2.04, 0.14, x=5.6, y=ty, z0=3.4, segs=16, mat="cast_iron", grp="water_tanks")
        b.pipe(2.12, 2.04, 0.14, x=5.6, y=ty, z0=5.6, segs=16, mat="cast_iron", grp="water_tanks")
        b.cone(2.15, 0.15, 1.15, x=5.6, y=ty, z0=7.62, segs=16, mat="iron_rust", grp="water_tanks")
    b.tube([(5.6, -2.4, 3.0), (5.6, 2.8, 3.0)], r=0.24, mat="copper_pipe", grp="pipes")
    b.tube([(5.6, 0.2, 3.0), (1.8, 0.6, 3.0)], r=0.26, mat="copper_pipe", grp="pipes")
    b.iron_fence_run(-9.4, -6.4, 9.4, -6.4, z0=0.22)
    return b.build()


def build_ind_steam_pump_hub():
    b = VictorianBuilder("steam_hub", "Frostpunk-Inspired Victorian High-Pressure Steam Manifold & Pumping House (~15m x 12m x 14.5m)")
    b.yard(14.6, 11.6, 0.22, mat="cobble_yard", curb="stone_granite")
    # Ornate octagonal red-brick Victorian Pumping Station (Crossness / Frostpunk aesthetic!)
    b.cyl(4.2, 6.2, x=-1.4, y=0.6, z0=0.22, segs=8, mat="brick_red", grp="pump_house")
    b.pipe(4.45, 3.95, 0.35, x=-1.4, y=0.6, z0=6.22, segs=8, mat="stone_trim", grp="pump_house")
    b.cone(4.35, 1.05, 3.4, x=-1.4, y=0.6, z0=6.57, segs=8, mat="copper_patina", grp="pump_house")
    b.cyl(1.15, 1.4, x=-1.4, y=0.6, z0=9.92, segs=8, mat="cast_iron", grp="pump_house")
    b.cone(1.35, 0.10, 1.2, x=-1.4, y=0.6, z0=11.3, segs=8, mat="brass_bright", grp="pump_house")
    # Heavy brass & copper overhead steam distribution manifold pipes radiating outward!
    b.cyl(1.45, 4.2, x=4.6, y=0.6, z0=1.2, segs=14, mat="iron_rivet", grp="manifold")
    b.sphere(1.45, x=4.6, y=0.6, z=5.4, segs=12, rings=8, mat="brass_bright", grp="manifold")
    b.box(3.2, 3.2, 1.0, x=4.6, y=0.6, z0=0.22, mat="stone_granite", grp="manifold")
    b.tube([(-1.4, 0.6, 4.2), (4.6, 0.6, 4.2)], r=0.38, mat="copper_pipe", grp="pipes")
    b.tube([(4.6, 0.6, 4.2), (4.6, -4.6, 4.2), (4.6, -4.6, 0.5)], r=0.26, mat="copper_pipe", grp="pipes")
    b.tube([(4.6, 0.6, 4.2), (4.6, 4.8, 4.2), (4.6, 4.8, 0.5)], r=0.26, mat="copper_pipe", grp="pipes")
    b.brick_chimney_stack(-5.6, 3.8, 0.22, total_h=14.2, r_base=0.88, r_top=0.45)
    b.industrial_door(-1.4, -3.55, 0.22, face="-y", w=1.9, h=2.8, mat="iron_vic_green")
    b.gas_lamp(-4.6, -4.6, 0.22)
    b.gas_lamp(1.8, -4.6, 0.22)
    return b.build()


def build_ind_worker_rowhouses():
    b = VictorianBuilder("worker_row", "Anno 1800 Worker-Tier Red-Brick Terraced Row Houses (e2_build3, ~16m x 10.5m x 10.5m)")
    b.yard(15.6, 10.2, 0.22, mat="cobble_warm", curb="stone_granite")
    # 3 linked Victorian red-brick terraced worker houses with stone bay trims & rhythmic chimney pots!
    b.brick_hall(13.8, 6.2, 6.4, x=0, y=0.8, z0=0.22, wall_mat="brick_red", trim_mat="stone_sand", bays_x=6, bays_y=2, floors=2, grp="rowhouses")
    b.gable_roof(13.8, 6.2, 2.7, x=0, y=0.8, z0=6.62, axis="x", roof_mat="roof_slate", gable_mat="brick_red")
    # 3 distinct front terraced doors + stone steps + 6 upper/lower sash windows
    for dx in (-4.4, 0.0, 4.4):
        b.industrial_door(dx - 1.1, -2.30, 0.22, face="-y", w=1.05, h=2.25, mat="wood_mahogany")
        b.factory_window_row(dx + 0.8, -2.30, 1.35, 1, 0, w=1.15, h=1.45, face="-y", warm=True, arched=False)
        b.factory_window_row(dx, -2.30, 4.15, 2, 2.1, w=1.05, h=1.45, face="-y", warm=True, arched=False)
        # Shared brick party-wall chimney stacks with twin clay pots
        b.box(1.15, 0.95, 2.6, x=dx + 2.2 if dx < 3 else dx - 2.2, y=1.4, z0=7.6, mat="brick_soot", grp="chimney_top")
        b.cyl(0.16, 0.55, x=(dx + 2.2 if dx < 3 else dx - 2.2) - 0.25, y=1.4, z0=10.2, segs=8, mat="roof_terra", grp="chimney_top")
        b.cyl(0.16, 0.55, x=(dx + 2.2 if dx < 3 else dx - 2.2) + 0.25, y=1.4, z0=10.2, segs=8, mat="roof_terra", grp="chimney_top")
    b.iron_fence_run(-7.4, -4.6, 7.4, -4.6, z0=0.22, h=1.05)
    b.gas_lamp(-6.6, -4.2, 0.22)
    b.gas_lamp(6.6, -4.2, 0.22)
    return b.build()


def build_ind_artisan_corner_house():
    b = VictorianBuilder("artisan_house", "Anno 1800 Artisan-Tier 3-Story Victorian Mansard Townhouse (~13m x 11.5m x 13.8m)")
    b.yard(12.6, 11.2, 0.22, mat="cobble_warm", curb="stone_trim")
    # Refined 3-story brick-and-cream-sandstone Victorian townhouse with mansard slate attic & corner turret!
    b.brick_hall(9.6, 7.6, 9.6, x=0, y=0.4, z0=0.22, wall_mat="brick_ochre", trim_mat="stone_trim", pilaster_mat="stone_sand", bays_x=4, bays_y=3, floors=3, grp="house")
    b.mansard_roof(9.6, 7.6, h=2.8, x=0, y=0.4, z0=9.82, roof_mat="roof_slate", dormers_x=3)
    # Corner Victorian octagonal bay-window turret with copper-patina dome (-X, -Y)!
    b.cyl(1.45, 9.6, x=-4.6, y=-3.2, z0=0.22, segs=8, mat="stone_sand", grp="turret")
    b.cone(1.62, 0.10, 3.2, x=-4.6, y=-3.2, z0=9.82, segs=8, mat="copper_patina", grp="turret")
    # Ground shopfront mahogany doors + 2F/3F ornate windows + wrought-iron balcony
    b.industrial_door(1.6, -3.40, 0.22, face="-y", w=1.7, h=2.6, mat="wood_mahogany")
    b.factory_window_row(-1.6, -3.40, 1.25, 1, 0, w=2.1, h=1.75, face="-y", warm=True, arched=True)
    b.factory_window_row(0.4, -3.40, 4.15, 3, 5.4, w=1.15, h=1.75, face="-y", warm=True, arched=True)
    b.factory_window_row(0.4, -3.40, 7.15, 3, 5.4, w=1.15, h=1.65, face="-y", warm=False, arched=True)
    b.box(4.8, 0.85, 0.18, x=0.4, y=-3.90, z0=3.95, mat="stone_trim", grp="balcony")
    b.iron_fence_run(-1.9, -4.25, 2.7, -4.25, z0=4.13, h=0.88, grp="balcony")
    b.gas_lamp(5.2, -4.6, 0.22)
    return b.build()


def build_ind_engineer_villa():
    b = VictorianBuilder("engineer_villa", "Anno 1800 Engineer/Investor-Tier Victorian Stone Villa & Garden (~16m x 14m x 14.5m)")
    b.yard(15.6, 13.6, 0.22, mat="grass_park", curb="stone_trim")
    b.box(12.2, 9.8, 0.12, x=0, y=0.6, z0=0.22, mat="cobble_warm", grp="base")
    # Grand sandstone & cream-plaster Victorian villa with symmetrical portico & tower!
    b.brick_hall(11.4, 7.8, 8.2, x=-0.4, y=1.0, z0=0.34, wall_mat="plaster_cream", trim_mat="stone_trim", pilaster_mat="stone_sand", bays_x=5, bays_y=3, floors=2, grp="villa")
    b.mansard_roof(11.4, 7.8, h=2.9, x=-0.4, y=1.0, z0=8.54, roof_mat="roof_slate", dormers_x=4)
    # Grand neoclassical stone columned front entrance portico (-Y)
    b.box(4.8, 2.6, 0.85, x=-0.4, y=-4.1, z0=0.34, mat="stone_trim", grp="portico")
    b.inst(f"cyl(0.24, 3.6, segs=10, z0=1.19) | {b.m('stone_trim')}", [(-2.3, -5.0, 0), (-1.1, -5.0, 0), (0.3, -5.0, 0), (1.5, -5.0, 0)], grp="portico", tag="pc")
    b.box(5.0, 2.7, 0.35, x=-0.4, y=-4.1, z0=4.79, mat="stone_trim", grp="portico")
    b.iron_fence_run(-2.7, -5.3, 1.9, -5.3, z0=5.14, h=0.85, grp="portico")
    # Belvedere side square tower with copper roof (+X)
    b.brick_hall(3.6, 3.6, 11.4, x=5.0, y=-1.6, z0=0.34, wall_mat="stone_sand", trim_mat="stone_trim", bays_x=1, bays_y=1, floors=3, grp="tower")
    b.cone(2.55, 0.12, 2.9, x=5.0, y=-1.6, z0=11.74, segs=4, mat="copper_patina", grp="tower", rotz=45)
    b.factory_window_row(-0.4, -2.90, 2.0, 4, 8.6, w=1.15, h=1.85, face="-y", warm=True)
    b.factory_window_row(-0.4, -2.90, 5.4, 4, 8.6, w=1.15, h=1.80, face="-y", warm=True)
    b.industrial_door(-0.4, -2.90, 1.19, face="-y", w=1.8, h=2.8, mat="wood_mahogany")
    b.iron_fence_run(-7.4, -6.4, -2.0, -6.4, z0=0.22)
    b.iron_fence_run(1.4, -6.4, 7.4, -6.4, z0=0.22)
    b.gas_lamp(-2.2, -6.4, 0.22)
    b.gas_lamp(1.6, -6.4, 0.22)
    return b.build()


def build_ind_victorian_city_hall():
    b = VictorianBuilder("city_hall", "19th-Century Victorian Municipal Town Hall with Patina Copper Dome & Clock Tower (~22m x 16m x 22m)")
    b.yard(21.6, 15.6, 0.24, mat="cobble_warm", curb="stone_trim")
    # Symmetrical Beaux-Arts / Victorian Civic Palace on grand stone podium steps
    b.box(17.8, 10.2, 1.35, x=0, y=0.6, z0=0.24, mat="stone_granite", grp="podium")
    b.box(8.4, 2.2, 1.35, x=0, y=-4.8, z0=0.24, mat="stone_granite", grp="podium")
    b.box(7.8, 2.0, 0.90, x=0, y=-6.2, z0=0.24, mat="stone_trim", grp="steps")
    b.box(7.8, 1.2, 0.45, x=0, y=-6.8, z0=0.24, mat="stone_trim", grp="steps")
    b.brick_hall(17.0, 9.4, 9.2, x=0, y=0.6, z0=1.59, wall_mat="stone_sand", trim_mat="stone_trim", pilaster_mat="stone_ashlar", bays_x=7, bays_y=3, floors=2, grp="hall")
    b.mansard_roof(17.0, 9.4, h=2.8, x=0, y=0.6, z0=10.79, roof_mat="roof_slate", dormers_x=5)
    # Grand classical 6-column pediment portico (-Y center)
    b.inst(f"cyl(0.32, 6.2, segs=12, z0=1.59) | {b.m('stone_trim')}", [(-3.2 + i * 1.28, -5.2, 0) for i in range(6)], grp="portico", tag="cl")
    b.box(7.8, 2.2, 0.72, x=0, y=-4.6, z0=7.79, mat="stone_trim", grp="portico")
    b.gable_roof(7.8, 2.4, 2.1, x=0, y=-4.6, z0=8.51, axis="y", roof_mat="roof_slate", gable_mat="stone_trim")
    # Monumental central drum + ribbed oxidized patina-copper dome + golden cupola lantern (22m)!
    b.cyl(3.4, 3.6, x=0, y=0.6, z0=12.8, segs=16, mat="stone_trim", grp="dome")
    b.sphere(3.35, x=0, y=0.6, z=16.4, segs=18, rings=12, scale=(1.0, 1.0, 1.12), mat="copper_patina", grp="dome")
    b.cyl(0.75, 1.4, x=0, y=0.6, z0=20.0, segs=10, mat="stone_trim", grp="dome")
    b.cone(0.90, 0.06, 1.15, x=0, y=0.6, z0=21.4, segs=10, mat="gold_leaf", grp="dome")
    # Warm arched council windows & civic flags
    b.factory_window_row(-5.8, -4.10, 3.2, 2, 2.4, w=1.15, h=2.0, face="-y", warm=True)
    b.factory_window_row(5.8, -4.10, 3.2, 2, 2.4, w=1.15, h=2.0, face="-y", warm=True)
    b.factory_window_row(-5.8, -4.10, 6.8, 2, 2.4, w=1.15, h=2.0, face="-y", warm=True)
    b.factory_window_row(5.8, -4.10, 6.8, 2, 2.4, w=1.15, h=2.0, face="-y", warm=True)
    b.industrial_door(0, -4.10, 1.59, face="-y", w=2.6, h=3.6, mat="wood_mahogany")
    b.banner(-6.4, -6.6, 0.24, h=6.4, color="flag_navy")
    b.banner(6.4, -6.6, 0.24, h=6.4, color="flag_crimson")
    b.gas_lamp(-4.2, -6.8, 0.24, h=4.0)
    b.gas_lamp(4.2, -6.8, 0.24, h=4.0)
    return b.build()


def build_ind_central_bank():
    b = VictorianBuilder("central_bank", "19th-Century Imperial Central Bank & Stock Exchange (~20m x 15m x 15.5m)")
    b.yard(19.6, 14.6, 0.24, mat="cobble_warm", curb="stone_trim")
    # Monumental Classical Revival Granite Temple Bank with full Corinthian colonnade!
    b.box(16.2, 11.2, 1.45, x=0, y=0.4, z0=0.24, mat="stone_granite", grp="podium")
    b.box(10.8, 2.4, 0.72, x=0, y=-5.8, z0=0.24, mat="stone_trim", grp="steps")
    b.brick_hall(14.8, 9.6, 8.4, x=0, y=0.6, z0=1.69, wall_mat="stone_ashlar", trim_mat="stone_trim", pilaster_mat="stone_sand", bays_x=6, bays_y=3, floors=2, grp="vault_hall")
    # Grand 8-column classical portico facade spanning front (-Y)
    b.inst(f"cyl(0.36, 7.2, segs=12, z0=1.69) | {b.m('stone_trim')}", [(-5.6 + i * 1.6, -4.8, 0) for i in range(8)], grp="colonnade", tag="cl")
    b.box(13.2, 1.8, 0.95, x=0, y=-4.5, z0=8.89, mat="stone_trim", grp="colonnade")
    b.gable_roof(13.2, 2.2, 2.8, x=0, y=-4.5, z0=9.84, axis="y", roof_mat="roof_slate", gable_mat="stone_sand")
    # Central glazed skylight rotunda dome lighting the trading floor
    b.cyl(3.2, 2.0, x=0, y=0.8, z0=10.1, segs=16, mat="stone_trim", grp="rotunda")
    b.sphere(3.15, x=0, y=0.8, z=12.1, segs=16, rings=10, scale=(1.0, 1.0, 0.75), mat="copper_patina", grp="rotunda")
    b.sphere(0.45, x=0, y=0.8, z=14.65, segs=10, rings=8, mat="gold_leaf", grp="rotunda")
    b.industrial_door(0, -4.2, 1.69, face="-y", w=3.0, h=4.2, mat="brass_bright")
    b.factory_window_row(0, 5.40, 3.6, 5, 10.6, w=1.25, h=3.4, face="+y", warm=True)
    b.gas_lamp(-6.8, -6.2, 0.24, h=4.2)
    b.gas_lamp(6.8, -6.2, 0.24, h=4.2)
    return b.build()


def build_ind_royal_post_telegraph():
    b = VictorianBuilder("post_office", "19th-Century Victorian Royal Post & Electric Telegraph Bureau (t_em / e2_bulb, ~16m x 12m x 16.5m)")
    b.yard(15.6, 11.6, 0.22, mat="cobble_warm", curb="stone_trim")
    # Ornate red-brick & sandstone Victorian civic post office
    b.brick_hall(12.2, 7.6, 7.6, x=0, y=0.6, z0=0.22, wall_mat="brick_red", trim_mat="stone_trim", bays_x=5, bays_y=3, floors=2, grp="building")
    b.mansard_roof(12.2, 7.6, h=2.5, x=0, y=0.6, z0=7.82, roof_mat="roof_slate", dormers_x=3)
    b.factory_window_row(0, -3.20, 1.8, 4, 8.6, w=1.2, h=1.8, face="-y", warm=True)
    b.factory_window_row(0, -3.20, 4.8, 4, 8.6, w=1.2, h=1.7, face="-y", warm=True)
    b.industrial_door(0, -3.20, 0.22, face="-y", w=2.2, h=2.9, mat="flag_crimson")
    # Signature 19th-century Rooftop Cast-Iron Electric Telegraph Wire Derrick Tower (16.5m)!
    b.inst(f"box(0.16, 0.16, 5.8, z0=10.2) | {b.m('cast_iron')}", [(-1.2, -0.4, 0), (1.2, -0.4, 0), (-1.2, 1.6, 0), (1.2, 1.6, 0)], grp="telegraph_tower", tag="tt")
    for cz in (12.2, 14.0, 15.6):
        b.box(4.6, 0.18, 0.18, x=0, y=0.6, z0=cz, mat="iron_rivet", grp="telegraph_tower")
        b.inst(f"cyl(0.08, 0.28, segs=6, z0=0) | {b.m('stone_trim')}", [(-2.0 + k * 0.8, 0.6, cz + 0.18) for k in range(6)], grp="telegraph_tower", tag="ins")
    # Classic Victorian red pillar postbox outside front entrance!
    b.cyl(0.32, 1.35, x=-2.8, y=-4.6, z0=0.22, segs=10, mat="flag_crimson", grp="props")
    b.cone(0.38, 0.08, 0.24, x=-2.8, y=-4.6, z0=1.57, segs=10, mat="cast_iron", grp="props")
    b.gas_lamp(3.2, -4.6, 0.22)
    return b.build()


def build_ind_polytechnic_observatory():
    b = VictorianBuilder("polytechnic", "19th-Century Royal Polytechnic University & Copper-Dome Observatory (t_astro / t_physics, ~22m x 15m x 18.5m)")
    b.yard(21.6, 14.6, 0.22, mat="grass_park", curb="stone_trim")
    b.box(19.2, 11.4, 0.14, x=0, y=0.4, z0=0.22, mat="cobble_warm", grp="base")
    # Main Gothic-Revival Red-Brick & Sandstone Academic Hall (-X)
    b.brick_hall(13.4, 7.6, 8.8, x=-2.6, y=0.8, z0=0.36, wall_mat="brick_red", trim_mat="stone_sand", bays_x=6, bays_y=3, floors=2, grp="campus")
    b.gable_roof(13.4, 7.6, 3.2, x=-2.6, y=0.8, z0=9.16, axis="x", roof_mat="roof_slate", clerestory=False)
    b.factory_window_row(-2.6, -3.00, 1.9, 5, 10.2, w=1.25, h=2.1, face="-y", warm=True)
    b.factory_window_row(-2.6, -3.00, 5.2, 5, 10.2, w=1.25, h=2.1, face="-y", warm=True)
    b.industrial_door(-2.6, -3.00, 0.36, face="-y", w=2.4, h=3.2, mat="wood_mahogany")
    # Iconic 19th-Century Cylindrical Stone Astronomical Observatory Tower + Slotted Copper Dome (+X)!
    b.cyl(3.85, 10.6, x=6.2, y=0.8, z0=0.36, segs=18, mat="stone_sand", grp="obs_tower")
    b.pipe(4.15, 3.65, 0.38, x=6.2, y=0.8, z0=10.8, segs=18, mat="stone_trim", grp="obs_tower")
    # Rotating Copper-Patina Observatory Dome + brass telescope barrel peeking through slit (dynamic hook: dome)!
    b.sphere(3.75, x=6.2, y=0.8, z=11.15, segs=18, rings=12, mat="copper_patina", grp="dome")
    b.box(0.85, 4.2, 2.8, x=6.2, y=-0.9, z0=11.4, mat="cast_iron", grp="dome")
    b.tube([(6.2, 0.8, 12.6), (6.2, -3.6, 15.6)], r=0.34, mat="brass_bright", grp="dome")
    b.banner(-8.2, -5.6, 0.22, h=6.0, color="flag_navy")
    b.gas_lamp(-5.6, -5.4, 0.22)
    b.gas_lamp(1.6, -5.4, 0.22)
    return b.build()


def build_ind_brick_hospital_fire():
    b = VictorianBuilder("civic_safety", "19th-Century Victorian Red-Brick Firehouse, Watchtower & Clinic (~17m x 12.5m x 16m)")
    b.yard(16.6, 12.2, 0.22, mat="cobble_yard", curb="stone_trim")
    # Main 2-story ornate red-brick fire station & civic infirmary
    b.brick_hall(12.2, 7.4, 7.6, x=-1.4, y=0.8, z0=0.22, wall_mat="brick_red", trim_mat="stone_trim", bays_x=5, bays_y=2, floors=2, grp="station")
    b.gable_roof(12.2, 7.4, 2.8, x=-1.4, y=0.8, z0=7.82, axis="x", roof_mat="roof_slate")
    # Dual wide crimson arched steam fire-engine garage doors (-Y ground)!
    b.industrial_door(-4.0, -2.90, 0.22, face="-y", w=2.5, h=3.2, mat="flag_crimson")
    b.industrial_door(-0.6, -2.90, 0.22, face="-y", w=2.5, h=3.2, mat="flag_crimson")
    b.factory_window_row(-1.4, -2.90, 4.6, 4, 8.6, w=1.15, h=1.75, face="-y", warm=True)
    # Tall square Victorian Brick Hose-Drying & Fire-Watch Bell Tower (+X, 16m)!
    b.brick_hall(3.6, 3.6, 12.6, x=5.6, y=1.4, z0=0.22, wall_mat="brick_deep", trim_mat="stone_sand", bays_x=1, bays_y=1, floors=3, grp="watchtower")
    b.cone(2.6, 0.12, 3.2, x=5.6, y=1.4, z0=12.82, segs=4, mat="roof_slate", grp="watchtower", rotz=45)
    b.box(1.4, 0.24, 1.6, x=5.6, y=-0.42, z0=10.6, mat="lamp_glow", grp="watchtower")
    # Red cross medical plaque on upper pediment + outside cast-iron fire hydrant
    b.box(1.2, 0.18, 0.34, x=-1.4, y=-2.98, z0=8.65, mat="flag_crimson", grp="sign")
    b.box(0.34, 0.18, 1.2, x=-1.4, y=-2.98, z0=8.22, mat="flag_crimson", grp="sign")
    b.cyl(0.20, 0.88, x=4.6, y=-4.2, z0=0.22, segs=8, mat="flag_crimson", grp="props")
    b.gas_lamp(-6.6, -4.6, 0.22)
    return b.build()


# ==============================================================================
# 4 Static 19th-Century Transport & Street Entity Kits
# ==============================================================================

def build_ent_steam_train_set():
    b = VictorianBuilder("steam_train", "19th-Century 4-4-0 Steam Locomotive, Coal Tender, Freight Boxcar & Coal Hopper Consist (~21m x 3.4m x 4.4m)")
    b.rail_track(20.6, x=0, y=0, z0=0, axis="x")
    # Front locomotive + tender centered around X=-5.0
    b.steam_locomotive_prop(x=-5.4, y=0, z0=0.22, axis="x", grp="loco")
    # Coupled 19th-century wooden Freight Boxcar (X=+2.8)
    b.box(5.6, 2.25, 2.35, x=3.2, y=0, z0=0.95, mat="wood_mahogany", grp="boxcar")
    b.box(5.9, 2.45, 0.22, x=3.2, y=0, z0=3.30, mat="roof_corrugated", grp="boxcar")
    b.box(1.6, 2.34, 2.05, x=3.2, y=0, z0=1.08, mat="wood_oak", grp="boxcar")
    for wx in (1.2, 5.2):
        for sy in (-0.82, 0.82):
            b.cyl(0.42, 0.14, x=wx, y=sy, z0=0.64, segs=10, axis="y", mat="cast_iron", grp="loco_wheels")
    # Coupled Open Coal Gondola Wagon (X=+8.4)
    b.box(4.4, 2.20, 1.15, x=8.6, y=0, z0=0.95, mat="iron_rust", grp="coal_car")
    b.box(4.0, 1.85, 0.65, x=8.6, y=0, z0=1.95, mat="coal_black", grp="coal_car")
    for wx in (7.1, 10.1):
        for sy in (-0.82, 0.82):
            b.cyl(0.42, 0.14, x=wx, y=sy, z0=0.64, segs=10, axis="y", mat="cast_iron", grp="loco_wheels")
    return b.build()


def build_ent_steamships_pack():
    b = VictorianBuilder("steamships", "19th-Century Steel Ocean Freighter & Ironclad Steam Warship Entity Pack (e2_steelship, ~20m x 11m x 10.5m)")
    # Ship 1 (-X = -3.6): Ocean Steel Cargo Steamship (twin black-and-red funnels, cargo cranes, white bridge!)
    sx = -3.4
    b.raw(
        f'freighter_hull = loft(['
        f' (0.0, [(0,-7.4),(1.5,-4.6),(2.1,0.0),(1.7,5.2),(0,7.0),(-1.7,5.2),(-2.1,0.0),(-1.5,-4.6)]),'
        f' (2.6, [(0,-8.6),(2.2,-4.8),(2.6,0.0),(2.2,5.6),(0,7.6),(-2.2,5.6),(-2.6,0.0),(-2.2,-4.8)])'
        f']) | move({f(sx)}, 0, 0) | {b.m("cast_iron")} | {b.g("freighter")}'
    )
    b.box(4.4, 11.4, 0.22, x=sx, y=0.2, z0=2.55, mat="wood_oak", grp="freighter")
    b.box(3.8, 4.4, 2.4, x=sx, y=1.4, z0=2.77, mat="plaster_cream", grp="freighter")
    b.box(3.4, 2.2, 1.6, x=sx, y=0.6, z0=5.17, mat="wood_mahogany", grp="freighter")
    # Twin iconic Victorian red-banded smokestacks
    for fy in (0.6, 2.5):
        b.cyl(0.55, 4.2, x=sx, y=fy, z0=5.17, segs=12, mat="flag_crimson", grp="freighter_funnels")
        b.cyl(0.57, 0.95, x=sx, y=fy, z0=8.42, segs=12, mat="cast_iron", grp="freighter_funnels")
    # Forward cargo hold + derrick mast
    b.cyl(0.16, 6.2, x=sx, y=-3.8, z0=2.77, segs=10, mat="wood_oak", grp="freighter")
    b.box(2.4, 2.8, 0.85, x=sx, y=-2.8, z0=2.77, mat="wood_crate", grp="freighter")

    # Ship 2 (+X = +3.6): 19th-Century Pre-Dreadnought Steel Steam Warship (turrets + armored ram bow!)
    wx = 3.6
    b.raw(
        f'warship_hull = loft(['
        f' (0.0, [(0,-8.2),(1.5,-5.0),(2.1,0.0),(1.6,5.6),(0,7.4),(-1.6,5.6),(-2.1,0.0),(-1.5,-5.0)]),'
        f' (2.4, [(0,-9.2),(2.1,-5.0),(2.5,0.0),(2.1,6.0),(0,8.0),(-2.1,6.0),(-2.5,0.0),(-2.1,-5.0)])'
        f']) | move({f(wx)}, 0, 0) | {b.m("iron_rivet")} | {b.g("warship")}'
    )
    b.box(4.2, 11.6, 0.22, x=wx, y=0, z0=2.35, mat="stone_dark", grp="warship")
    # Armored superstructure + twin battle funnels + military fighting mast
    b.box(3.2, 5.4, 2.4, x=wx, y=0.2, z0=2.57, mat="stone_granite", grp="warship")
    b.cyl(0.52, 4.5, x=wx, y=-0.6, z0=4.97, segs=12, mat="brick_ochre", grp="warship_funnels")
    b.cyl(0.52, 4.5, x=wx, y=1.4, z0=4.97, segs=12, mat="brick_ochre", grp="warship_funnels")
    b.cyl(0.20, 7.6, x=wx, y=-2.0, z0=2.57, segs=10, mat="cast_iron", grp="warship")
    # Fore & Aft rotating steel twin-gun turrets!
    for ty, dir_y in [(-4.8, -1), (4.8, 1)]:
        b.cyl(1.15, 1.05, x=wx, y=ty, z0=2.57, segs=12, mat="cast_iron", grp="warship_turrets")
        b.cyl(0.14, 2.6, x=wx - 0.32, y=ty + dir_y * 1.4, z0=3.12, segs=8, axis="y", mat="steel_rail", grp="warship_turrets")
        b.cyl(0.14, 2.6, x=wx + 0.32, y=ty + dir_y * 1.4, z0=3.12, segs=8, axis="y", mat="steel_rail", grp="warship_turrets")
    return b.build()


def build_ent_steam_vehicles_tram():
    b = VictorianBuilder("steam_vehicles", "19th-Century Steam Cargo Lorry & Victorian Double-Decker Street Tram (~7.6m x 6.2m x 4.2m)")
    b.yard(7.4, 6.0, 0.12, mat="cobble_warm", curb=None)
    # 1. Victorian Brass-Boiler Steam Cargo Lorry (-X = -1.8)
    b.box(1.9, 4.6, 0.32, x=-1.8, y=0, z0=0.68, mat="cast_iron", grp="steam_lorry")
    b.cyl(0.55, 1.65, x=-1.8, y=-1.35, z0=1.55, segs=12, axis="y", mat="copper_pipe", grp="steam_lorry")
    b.cyl(0.18, 1.35, x=-1.8, y=-1.95, z0=2.05, segs=10, mat="cast_iron", grp="steam_lorry")
    b.box(1.95, 2.45, 1.25, x=-1.8, y=0.95, z0=1.00, mat="wood_oak", grp="steam_lorry")
    b.box(1.4, 1.5, 0.9, x=-1.8, y=1.1, z0=1.65, mat="wood_crate", grp="steam_lorry")
    for wy, wr in [(-1.45, 0.52), (1.35, 0.68)]:
        for sx in (-1.05, 1.05):
            b.cyl(wr, 0.20, x=-1.8 + sx, y=wy, z0=0.12 + wr, segs=12, axis="x", mat="flag_crimson", grp="lorry_wheels")
    # 2. Classic 19th-Century Victorian Crimson Double-Decker Street Tram (+X = +1.8)
    b.box(2.15, 5.2, 1.75, x=1.8, y=0, z0=0.65, mat="flag_crimson", grp="tram")
    b.box(2.22, 4.4, 0.85, x=1.8, y=0, z0=1.42, mat="window_warm", grp="tram")
    b.box(2.25, 5.4, 0.22, x=1.8, y=0, z0=2.40, mat="plaster_cream", grp="tram")
    # Upper open-top Victorian tram seating railing & bow collector
    b.box(2.15, 4.9, 0.92, x=1.8, y=0, z0=2.62, mat="flag_gold", grp="tram")
    b.box(1.85, 4.5, 0.88, x=1.8, y=0, z0=2.70, mat="wood_oak", grp="tram")
    for wy in (-1.5, 1.5):
        for sx in (-0.98, 0.98):
            b.cyl(0.38, 0.14, x=1.8 + sx, y=wy, z0=0.50, segs=10, axis="x", mat="cast_iron", grp="tram_wheels")
    return b.build()


def build_ent_victorian_street_props():
    b = VictorianBuilder("street_props", "19th-Century Victorian Industrial Streetscape Pack: Arc Lamps, Telegraph Pole, Clock Kiosk, Hydrant & Bench (~8.4m x 5.4m x 6.4m)")
    b.yard(8.2, 5.2, 0.14, mat="cobble_warm", curb="stone_granite")
    # 1. Twin ornate Victorian electric arc / gas streetlamps
    b.gas_lamp(-3.2, -1.2, 0.14, h=4.4)
    b.gas_lamp(3.2, -1.2, 0.14, h=4.4)
    # 2. Early 19th-century wooden telegraph/power pole with ceramic insulators
    b.cyl(0.14, 6.1, x=-2.4, y=1.3, z0=0.14, segs=8, mat="wood_sleeper", grp="telegraph")
    for cz in (4.9, 5.7):
        b.box(2.2, 0.14, 0.14, x=-2.4, y=1.3, z0=cz, mat="wood_oak", grp="telegraph")
        b.inst(f"cyl(0.06, 0.22, segs=6, z0=0) | {b.m('stone_trim')}", [(-3.3 + k * 0.45, 1.3, cz + 0.14) for k in range(5)], grp="telegraph", tag="ti")
    # 3. Ornate cast-iron Victorian Parisian/London street clock & news kiosk (center)
    b.cyl(0.95, 2.8, x=0, y=0.6, z0=0.14, segs=10, mat="iron_vic_green", grp="kiosk")
    b.cone(1.25, 0.12, 1.15, x=0, y=0.6, z0=2.94, segs=10, mat="copper_patina", grp="kiosk")
    b.cyl(0.36, 0.18, x=0, y=-0.38, z0=2.35, segs=12, axis="y", mat="clock_face", grp="kiosk")
    # 4. Wrought-iron park bench, red pillar postbox, crimson fire hydrant & iron cargo barrels
    b.box(1.9, 0.65, 0.48, x=2.4, y=1.2, z0=0.14, mat="wood_oak", grp="bench")
    b.box(1.9, 0.14, 0.55, x=2.4, y=1.48, z0=0.58, mat="wood_oak", grp="bench")
    b.cyl(0.28, 1.35, x=-0.8, y=-1.6, z0=0.14, segs=10, mat="flag_crimson", grp="postbox")
    b.cyl(0.18, 0.85, x=1.2, y=-1.6, z0=0.14, segs=8, mat="flag_crimson", grp="hydrant")
    return b.build()


PORT_CIVIC_SPECS = [
    {"id": "ind_iron_port_wharf", "name": "铸铁龙门吊工业深水码头", "en": "Victorian Cast-Iron Portal Crane Wharf", "category": "port", "techIds": ["e2_steelship", "e2_train"], "techLabel": "工业港口与铁水联运", "roleId": "r22_train_driver", "footprint": [23.6, 16.0], "dynamicHooks": ["iron_port/cranes"], "desc": "花岗岩深水岸壁、双台跨铁轨蒸汽铸铁门座吊机、临岸铁轨专线与红砖海关转运库。", "builder": build_ind_iron_port_wharf},
    {"id": "ind_steel_drydock", "name": "重型钢制蒸汽船干船坞", "en": "Steel Steamship Graving Drydock", "category": "port", "techIds": ["e2_steelship"], "techLabel": "钢制舰船（蒸汽船）", "roleId": "r16_steelworker", "footprint": [25.6, 18.0], "dynamicHooks": ["steel_dock/overhead_crane", "steel_dock/chimney_top"], "desc": "石砌下沉干船坞池、在建铆接铁壳蒸汽巨轮、双侧高大钢龙门行车架与船板弯制红砖车间。", "builder": build_ind_steel_drydock},
    {"id": "ind_brick_warehouse", "name": "大型红砖工业仓储货场", "en": "Victorian Multi-Story Brick Warehouse", "category": "port", "techIds": ["e1_storage1", "e2_build3"], "techLabel": "工业大宗仓储", "roleId": "r20_tank_op", "footprint": [19.6, 13.6], "dynamicHooks": ["warehouse/hoist_beams"], "desc": "汉堡仓库城/伦敦码头风三层红砖大库房，含双悬挑山墙滑轮吊货梁与高架石装卸月台。", "builder": build_ind_brick_warehouse},
    {"id": "ind_gasometer_tanks", "name": "维多利亚铁架煤气柜与储水罐", "en": "Victorian Cast-Iron Gasometer & Cisterns", "category": "port", "techIds": ["e2_storage2"], "techLabel": "二级存储技术（气液储罐）", "roleId": "r20_tank_op", "footprint": [19.6, 13.6], "dynamicHooks": ["gasometer/gasometer_bell"], "desc": "纯19世纪工业象征：十柱铸铁导轨架升降式煤气柜（Gasometer）配双联铆接铁制淡水塔。", "builder": build_ind_gasometer_tanks},
    {"id": "ind_steam_pump_hub", "name": "蒸汽管网泵站与高压汇流枢纽", "en": "Victorian Steam Pumping & Pipe Hub", "category": "port", "techIds": ["e2_boiler", "t_fluid"], "techLabel": "流体管网与蒸汽输送", "roleId": "r21_steam_mech", "footprint": [14.6, 11.6], "dynamicHooks": ["steam_hub/chimney_top"], "desc": "《冰汽时代》风格八角红砖铜顶泵房，外置黄铜高压蓄汽罐与架空紫铜蒸汽输送干管。", "builder": build_ind_steam_pump_hub},
    {"id": "ind_worker_rowhouses", "name": "工业工人红砖联排住宅", "en": "Victorian Worker Red-Brick Row Houses", "category": "civic", "techIds": ["e2_build3"], "techLabel": "工业时代工人住宅", "roleId": "r19_builder3", "footprint": [15.6, 10.2], "dynamicHooks": ["worker_row/chimney_top"], "desc": "三联排两层维多利亚红砖工人住宅，石窗楣、铸铁院栅与屋顶成排烟囱陶罐，烟火气十足。", "builder": build_ind_worker_rowhouses},
    {"id": "ind_artisan_corner_house", "name": "工匠维多利亚街角商住楼", "en": "Victorian Artisan Mansard Townhouse", "category": "civic", "techIds": ["e2_build3", "e2_bulb"], "techLabel": "建造技术 III（工匠住宅）", "roleId": "r19_builder3", "footprint": [12.6, 11.2], "dynamicHooks": ["artisan_house/turret"], "desc": "三层黄砖白石孟莎石板顶商住楼，配转角铜绿尖顶八角凸窗塔、锻铁阳台与温暖电灯窗。", "builder": build_ind_artisan_corner_house},
    {"id": "ind_engineer_villa", "name": "工程师维多利亚庄园洋房", "en": "Victorian Engineer Stone Villa", "category": "civic", "techIds": ["e2_build3", "e2_bulb"], "techLabel": "建造技术 III（高阶住宅）", "roleId": "r23_electrician", "footprint": [15.6, 13.6], "dynamicHooks": ["engineer_villa/tower"], "desc": "四柱古典石门廊、侧翼观景铜顶方塔、双折坡孟莎顶与锻铁围栏花园，代表工业上层住宅。", "builder": build_ind_engineer_villa},
    {"id": "ind_victorian_city_hall", "name": "维多利亚古典市政厅", "en": "Victorian Classical City Hall", "category": "civic", "techIds": ["e1_regime", "e2_build3"], "techLabel": "工业时代市政中枢", "roleId": "r19_builder3", "footprint": [21.6, 15.6], "dynamicHooks": ["city_hall/dome", "city_hall/flags"], "desc": "六柱古典山花门廊、高大砂岩双层议事宫殿、中央宏伟氧化铜绿圆顶与双面市政旗阵。", "builder": build_ind_victorian_city_hall},
    {"id": "ind_central_bank", "name": "帝国中央银行与证券交易所", "en": "Imperial Central Bank & Exchange", "category": "civic", "techIds": ["e1_gold", "e2_build3"], "techLabel": "工业金融贸易中枢", "roleId": "r23_electrician", "footprint": [19.6, 14.6], "dynamicHooks": ["central_bank/rotunda"], "desc": "八柱科林斯神庙式花岗岩大银行，厚重黄铜金库大门与顶部铜绿圆形交易大厅采光穹顶。", "builder": build_ind_central_bank},
    {"id": "ind_royal_post_telegraph", "name": "维多利亚皇家邮局与电报局", "en": "Royal Post & Telegraph Bureau", "category": "civic", "techIds": ["t_em", "e2_bulb"], "techLabel": "电磁学 / 有线电报通讯", "roleId": "r23_electrician", "footprint": [15.6, 11.6], "dynamicHooks": ["post_office/telegraph_tower"], "desc": "红砖孟莎顶邮电大楼、屋顶高耸三层瓷瓶电报架线铁塔，门前立有维多利亚经典红漆邮筒。", "builder": build_ind_royal_post_telegraph},
    {"id": "ind_polytechnic_observatory", "name": "皇家工业大学与天文台", "en": "Royal Polytechnic & Observatory", "category": "civic", "techIds": ["t_astro", "t_physics", "t_thermo"], "techLabel": "天文学 / 经典物理 / 热力学", "roleId": "r18_botanist", "footprint": [21.6, 14.6], "dynamicHooks": ["polytechnic/dome"], "desc": "红砖学院讲堂连体圆柱形砂岩天文台，配氧化铜绿开槽观测穹顶与伸出的巨型黄铜望远镜。", "builder": build_ind_polytechnic_observatory},
    {"id": "ind_brick_hospital_fire", "name": "红砖消防站与市民诊所", "en": "Victorian Brick Firehouse & Clinic", "category": "civic", "techIds": ["e2_build3", "e2_steam"], "techLabel": "城市消防与公共卫生", "roleId": "r19_builder3", "footprint": [16.6, 12.2], "dynamicHooks": ["civic_safety/watchtower"], "desc": "双开大红蒸汽消防车库门、16m高红砖晾水带瞭望钟楼、红十字标牌与门前铸铁消防栓。", "builder": build_ind_brick_hospital_fire},
    {"id": "ent_steam_train_set", "name": "19世纪蒸汽机车与货运编组", "en": "1880s Steam Locomotive & Freight Consist", "category": "entity", "techIds": ["e2_train"], "techLabel": "蒸汽火车头与货厢", "roleId": "r22_train_driver", "footprint": [20.6, 3.4], "dynamicHooks": ["steam_train/loco_wheels"], "desc": "4-4-0经典维多利亚蒸汽机车头（黄铜汽包/红动轮/排障器）+ 煤水车 + 木棚车 + 运煤敞车。", "builder": build_ent_steam_train_set},
    {"id": "ent_steamships_pack", "name": "钢制远洋货轮与铁甲战舰组", "en": "Steel Ocean Steamers & Ironclad Pack", "category": "entity", "techIds": ["e2_steelship"], "techLabel": "钢制舰船（货轮与战船）", "roleId": "r22_train_driver", "footprint": [12.0, 17.5], "dynamicHooks": ["steamships/warship_turrets", "steamships/freighter_funnels"], "desc": "双烟囱红黑漆钢壳远洋蒸汽货轮 + 双联炮塔撞角前无畏铁甲战舰双船实体合集。", "builder": build_ent_steamships_pack},
    {"id": "ent_steam_vehicles_tram", "name": "蒸汽货运卡车与双层有轨电车", "en": "Steam Cargo Lorry & Victorian Tram", "category": "entity", "techIds": ["e2_steam", "e2_bulb"], "techLabel": "蒸汽马车与城市有轨电车", "roleId": "r21_steam_mech", "footprint": [7.4, 6.0], "dynamicHooks": ["steam_vehicles/lorry_wheels", "steam_vehicles/tram_wheels"], "desc": "立式铜锅炉早期蒸汽载货车与经典深红金边维多利亚双层露天观光电车组合实体。", "builder": build_ent_steam_vehicles_tram},
    {"id": "ent_victorian_street_props", "name": "维多利亚工业街景设施套件", "en": "Victorian Streetlamps, Telegraph & Kiosk Pack", "category": "entity", "techIds": ["e2_bulb", "t_em"], "techLabel": "城市照明与电报街景", "roleId": "r23_electrician", "footprint": [8.2, 5.2], "dynamicHooks": ["street_props/lamps"], "desc": "铸铁电弧/煤气路灯、木质瓷瓶电报电线杆、铜顶铸铁街角报刊时钟亭、红邮筒、消防栓与长椅。", "builder": build_ent_victorian_street_props},
]
