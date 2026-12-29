# -*- coding: utf-8 -*-
"""
assets_part2.py — Medieval Era 1 Sculta Definitions (Part 2: 18 Assets)
- Resource & Kiln (7): res_logging_camp, res_forester_lodge, res_sawmill, res_stonecutter_camp,
                       res_charcoal_kiln, res_brick_kiln, res_shaft_mine
- Craft & Industry (6): ind_bloomery_furnace, ind_blacksmith, ind_weaver_tailor, ind_glassworks,
                        ind_gold_refinery, ind_builders_guild
- Logistics & Port (5): log_storehouse, log_granary, log_wagon_post, log_shipyard, log_harbor_pier
"""
import math
from sculta_kit import ScultaBuilder, f


def build_res_logging_camp():
    b = ScultaBuilder("logging", "Forest Logging Camp & Timber Yard (e1_wood, ~11.2m x 9.2m x 4.9m)")
    b.ground_pad(11.0, 9.0, 0.14, mat="earth_path")
    # Open-sided log timber work shed
    b.add_box(5.4, 3.8, 0.18, x=-2.2, y=1.8, z0=0.14, mat="wood_plank", grp="shed")
    b.add_inst(f"cyl(0.12, 2.55, segs=6, z0=0.32) | {b.m('wood_log')}",
               [(-4.6, 0.1, 0), (-2.2, 0.1, 0), (0.2, 0.1, 0), (-4.6, 3.5, 0), (0.2, 3.5, 0)], grp="shed", tag="lp")
    b.add_box(5.2, 0.24, 2.30, x=-2.2, y=3.5, z0=0.32, mat="wood_oak", grp="shed")
    b.gable_roof(5.4, 3.8, 1.85, x=-2.2, y=1.8, z0=2.87, axis="x", overhang=0.45,
                 roof_mat="roof_shingle", gable_mat="wood_oak", thick=0.18, grp="roof")
    # Large timber log rack on +X + twin stacked log piles
    b.add_box(3.8, 0.24, 0.35, x=3.0, y=1.0, z0=0.14, mat="timber_dark", grp="yard")
    b.add_box(3.8, 0.24, 0.35, x=3.0, y=2.8, z0=0.14, mat="timber_dark", grp="yard")
    b.log_pile(3.0, 1.9, 0.45, length=3.4, r=0.22, axis="x", grp="logs")
    b.log_pile(2.8, -1.8, 0.14, length=3.2, r=0.20, axis="x", grp="logs")
    # Chopping stumps + sawhorse trestle with resting trunk
    b.add_cyl(0.45, 0.65, x=-2.8, y=-2.2, z0=0.14, segs=10, mat="wood_log", grp="props")
    b.add_cyl(0.38, 0.58, x=-1.7, y=-2.6, z0=0.14, segs=10, mat="wood_log", grp="props")
    b.add_box(2.4, 0.28, 0.28, x=0.4, y=-2.8, z0=0.95, mat="wood_log", grp="saw_trestle")
    b.add_inst(f"box(0.12, 0.72, 0.92, z0=0.14) | {b.m('timber_dark')}", [(-0.4, -2.8, 0), (1.2, -2.8, 0)], grp="saw_trestle", tag="sh")
    b.barrel(-4.6, -2.1, 0.14)
    return b.build()


def build_res_forester_lodge():
    b = ScultaBuilder("forester", "Forester's Lodge & Sapling Nursery (e1_wood note, ~9.6m x 8.4m x 5.5m)")
    b.ground_pad(9.4, 8.2, 0.14, mat="grass_yard")
    b.add_box(3.2, 3.2, 0.08, x=-1.4, y=-2.1, z0=0.14, mat="earth_path", grp="base")
    # Cozy forest wood-and-sage-plaster lodge
    b.add_box(4.8, 4.0, 0.35, x=-1.6, y=1.2, z0=0.14, mat="stone_ashlar", grp="lodge")
    b.half_timber_story(4.5, 3.7, 2.40, x=-1.6, y=1.2, z0=0.49, wall_mat="plaster_sage",
                        timber_mat="timber_dark", bays_x=2, bays_y=2, with_braces=True, with_mid_rail=False, grp="lodge")
    b.gable_roof(4.5, 3.7, 2.25, x=-1.6, y=1.2, z0=2.89, axis="x", overhang=0.50,
                 roof_mat="roof_shingle", gable_mat="plaster_sage", grp="roof")
    b.medieval_door(-1.6, -0.65, 0.49, face="-y", w=1.08, h=2.00, with_canopy=True, roof_mat="roof_shingle")
    b.medieval_window(-3.85, 1.2, 1.30, face="-x", w=0.85, h=0.90)
    b.stone_chimney(-3.6, 2.2, 2.6, h=2.8, w=0.78, d=0.78, mat="stone_ashlar", grp="chimney")
    # Iconic raised wooden sapling nursery beds with rows of young green tree saplings!
    for by in (-2.2, -0.1, 2.0):
        b.add_box(3.2, 1.35, 0.32, x=2.6, y=by, z0=0.14, mat="wood_oak", grp="nursery")
        b.add_box(2.95, 1.12, 0.20, x=2.6, y=by, z0=0.30, mat="earth_mud", grp="nursery")
        trunks = [(1.65 + i * 0.62, by, 0.48) for i in range(4)]
        crowns = [(1.65 + i * 0.62, by, 1.22) for i in range(4)]
        b.add_inst(f"cyl(0.045, 0.62, segs=6, z0=0) | {b.m('wood_log')}", trunks, grp="nursery", tag="st")
        b.add_inst(f"cone(0.28, 0.04, 0.72, segs=7, z0=0) | {b.m('foliage_bush')}", crowns, grp="nursery", tag="sc")
    # Rainwater barrel & wooden trellis frame over nursery
    b.barrel(-3.9, -1.6, 0.14)
    b.fence_run(-4.4, -3.7, 4.4, -3.7, z0=0.14, h=0.82)
    return b.build()


def build_res_sawmill():
    b = ScultaBuilder("sawmill", "Water-Powered Medieval Sawmill (e1_wood, ~12.4m x 9.2m x 6.3m)")
    b.ground_pad(12.2, 9.0, 0.16, mat="earth_path")
    # Millrace stream channel along -X edge driving the waterwheel!
    b.add_box(2.6, 8.8, 0.14, x=-4.6, y=0, z0=0.06, mat="water_pond", grp="millrace")
    b.add_box(0.45, 8.8, 0.55, x=-3.15, y=0, z0=0.16, mat="stone_ashlar", grp="millrace")
    # Main sawmill timber frame hall + sawyer loft
    b.add_box(6.6, 5.2, 0.55, x=0.4, y=0.6, z0=0.16, mat="stone_ashlar", grp="hall")
    b.half_timber_story(6.3, 4.9, 2.75, x=0.4, y=0.6, z0=0.71, wall_mat="wood_oak",
                        timber_mat="timber_dark", bays_x=3, bays_y=2, with_braces=True, with_mid_rail=False, grp="hall")
    b.gable_roof(6.3, 4.9, 2.65, x=0.4, y=0.6, z0=3.46, axis="x", overhang=0.52,
                 roof_mat="roof_shingle", gable_mat="wood_plank", grp="roof")
    # Iconic large wooden overshot waterwheel on -X wall (grouped under sawmill/wheel for rotation!)
    b.wooden_wheel(-3.55, 0.6, 2.05, r=1.82, thick=0.55, axis="x", spokes=8, grp="wheel")
    b.add_cyl(0.20, 1.35, x=-3.15, y=0.6, z0=2.05, segs=10, axis="x", mat="timber_dark", grp="wheel")
    # Wooden water flume trough feeding top of wheel
    b.add_box(0.65, 4.4, 0.38, x=-3.55, y=2.4, z0=3.85, mat="wood_oak", grp="millrace")
    b.add_inst(f"box(0.16, 0.16, 3.80, z0=0.16) | {b.m('timber_dark')}", [(-3.85, 3.6, 0), (-3.25, 3.6, 0)], grp="millrace", tag="fp")
    # Open front sawbench extension + stacks of fresh pale sawn planks!
    b.shed_roof(6.2, 2.4, 0.72, x=0.4, y=-2.8, z_low=2.40, slope_dir="-y", roof_mat="roof_shingle", grp="shed", thick=0.16)
    b.add_inst(f"box(0.16, 0.16, 2.45, z0=0.16) | {b.m('timber_dark')}", [(-2.4, -3.8, 0), (0.4, -3.8, 0), (3.2, -3.8, 0)], grp="shed", tag="sp")
    b.add_box(3.4, 0.95, 0.85, x=0.0, y=-2.6, z0=0.16, mat="timber_dark", grp="sawbench")
    b.add_box(2.8, 0.35, 0.25, x=0.0, y=-2.6, z0=1.01, mat="wood_light", grp="sawbench")
    # Neat layered sawn plank stacks on +X yard
    for pz in (0.16, 0.56, 0.96, 1.36):
        b.add_box(2.2, 1.15, 0.28, x=4.6, y=-0.6, z0=pz, mat="wood_light", grp="planks")
    b.log_pile(4.6, 2.2, 0.16, length=2.4, r=0.18, axis="x")
    return b.build()


def build_res_stonecutter_camp():
    b = ScultaBuilder("stonecutter", "Stonecutter Quarry Camp & Hoist Derrick (e1_stone_tool, ~11.4m x 9.2m x 5.8m)")
    b.ground_pad(11.2, 9.0, 0.14, mat="earth_path")
    # Raw rock outcrop on rear-left (+Y, -X)
    b.add_box(4.8, 3.4, 2.2, x=-2.8, y=2.4, z0=0.14, mat="stone_dark", grp="quarry")
    b.add_box(3.2, 2.4, 1.5, x=-3.6, y=2.8, z0=2.25, mat="stone_ashlar", grp="quarry")
    b.add_box(2.4, 2.2, 1.3, x=-0.4, y=2.9, z0=0.14, mat="stone_ashlar", grp="quarry")
    # Wooden A-frame quarry derrick crane hoisting a dressed stone block
    b.add_tube([(-1.2, 0.6, 0.14), (0.6, -0.4, 5.45)], r=0.13, mat="timber_dark", grp="crane_arm")
    b.add_tube([(1.2, 0.8, 0.14), (0.6, -0.4, 5.45)], r=0.13, mat="timber_dark", grp="crane_arm")
    b.add_tube([(0.0, 2.2, 0.14), (0.6, -0.4, 5.45)], r=0.10, mat="timber_dark", grp="crane_arm")
    b.add_cyl(0.04, 2.6, x=0.6, y=-0.4, z0=2.85, segs=6, mat="burlap_tan", grp="crane_arm")
    b.add_box(0.95, 0.80, 0.72, x=0.6, y=-0.4, z0=2.12, mat="stone_trim", grp="crane_arm")
    # Mason work shed on +X
    b.add_inst(f"cyl(0.11, 2.45, segs=6, z0=0.14) | {b.m('wood_log')}",
               [(2.4, 0.6, 0), (5.0, 0.6, 0), (2.4, 3.6, 0), (5.0, 3.6, 0)], grp="shed", tag="mp")
    b.shed_roof(3.0, 3.4, 0.72, x=3.7, y=2.1, z_low=2.25, slope_dir="-y", roof_mat="roof_shingle", grp="shed", thick=0.16)
    b.add_box(1.6, 0.85, 0.86, x=3.7, y=2.2, z0=0.14, mat="wood_plank", grp="shed")
    # Dressed cut ashlar stone blocks stacked neatly in front yard
    for sx, sy, sz in [(2.6, -2.4, 0.14), (3.8, -2.4, 0.14), (3.2, -2.4, 0.82), (-2.6, -2.6, 0.14), (-3.8, -2.4, 0.14)]:
        b.add_box(1.05, 0.82, 0.68, x=sx, y=sy, z0=sz, mat="stone_trim", grp="blocks")
    b.barrel(-0.6, -3.0, 0.14)
    return b.build()


def build_res_charcoal_kiln():
    b = ScultaBuilder("charcoal", "Medieval Charcoal Burner's Earth Mounds (e1_charcoal, ~11.2m x 9.2m x 4.6m)")
    b.ground_pad(11.0, 9.0, 0.14, mat="earth_mud")
    # Twin iconic earth-covered smoldering charcoal dome mounds (Meiler)!
    for mx, my, mr, mh in [(-2.2, 0.8, 2.35, 2.65), (2.5, 1.2, 1.95, 2.25)]:
        b.add_cyl(mr, 0.45, x=mx, y=my, z0=0.14, segs=14, mat="charcoal_black", grp="mounds")
        b.add_cone(mr, 0.42, mh, x=mx, y=my, z0=0.59, segs=14, mat="earth_mud", grp="mounds")
        # Top central smoke flue + glowing smoldering vent
        b.add_pipe(0.46, 0.28, 0.42, x=mx, y=my, z0=0.59 + mh - 0.10, segs=10, mat="brick_soot", grp="kiln_vent")
        b.add_cyl(0.28, 0.25, x=mx, y=my, z0=0.59 + mh - 0.08, segs=10, mat="fire_ember", grp="kiln_vent")
        # Wooden leaning inspection ladder against mound
        b.add_tube([(mx - 0.25, my - mr - 0.15, 0.14), (mx - 0.25, my - 0.55, 0.59 + mh)], r=0.05, mat="wood_oak", grp="mounds")
        b.add_tube([(mx + 0.25, my - mr - 0.15, 0.14), (mx + 0.25, my - 0.55, 0.59 + mh)], r=0.05, mat="wood_oak", grp="mounds")
    # Hardwood billet piles & bagged charcoal storage lean-to
    b.log_pile(-3.2, -2.8, 0.14, length=2.6, r=0.17, axis="x")
    b.add_inst(f"cyl(0.09, 2.1, segs=6, z0=0.14) | {b.m('wood_log')}",
               [(1.2, -3.5, 0), (4.2, -3.5, 0), (1.2, -1.6, 0), (4.2, -1.6, 0)], grp="shed", tag="cp")
    b.shed_roof(3.4, 2.3, 0.55, x=2.7, y=-2.55, z_low=1.95, slope_dir="-y", roof_mat="roof_shingle", grp="shed", thick=0.15)
    # Dark charcoal mound & burlap sacks
    b.add_cone(0.95, 0.18, 0.85, x=2.0, y=-2.5, z0=0.14, segs=10, mat="charcoal_black", grp="props")
    b.sack_pile(3.3, -2.5, 0.14)
    return b.build()


def build_res_brick_kiln():
    b = ScultaBuilder("brick_kiln", "Clay Pit & Medieval Red Brick Kiln (e1_smelt, ~12.4m x 10.0m x 7.9m)")
    b.ground_pad(12.2, 9.8, 0.16, mat="earth_path")
    # Excavated reddish clay pit zone on -X
    b.add_box(4.2, 4.4, 0.12, x=-3.6, y=-1.6, z0=0.16, mat="clay_earth", grp="clay_pit")
    b.add_cone(1.15, 0.22, 1.05, x=-4.0, y=-2.2, z0=0.22, segs=10, mat="clay_earth", grp="clay_pit")
    # Heavy vaulted brick horseshoe kiln with buttresses, tall square flue stack & glowing fireboxes!
    b.add_box(5.4, 5.2, 2.65, x=1.6, y=1.4, z0=0.16, mat="brick_red", grp="kiln")
    b.gable_roof(5.4, 5.2, 1.95, x=1.6, y=1.4, z0=2.81, axis="y", overhang=0.25,
                 roof_mat="brick_soot", gable_mat="brick_red", ridge_mat="stone_dark", thick=0.22, grp="kiln")
    # Tall chimney rising behind kiln
    b.stone_chimney(1.6, 3.6, 0.16, h=7.5, w=1.45, d=1.45, mat="brick_red", pot=False, grp="chimney")
    b.add_box(1.65, 1.65, 0.24, x=1.6, y=3.6, z0=7.55, mat="brick_soot", grp="chimney")
    # Twin glowing furnace mouths on -Y front
    for kx in (0.4, 2.8):
        b.add_box(1.18, 0.28, 1.38, x=kx, y=-1.24, z0=0.16, mat="stone_dark", grp="kiln")
        b.add_box(0.84, 0.18, 1.02, x=kx, y=-1.32, z0=0.26, mat="fire_ember", grp="kiln_fire")
    # Open drying shed for raw mud bricks on -X rear
    b.add_inst(f"box(0.14, 0.14, 2.25, z0=0.16) | {b.m('timber_dark')}",
               [(-5.2, 1.2, 0), (-2.2, 1.2, 0), (-5.2, 4.0, 0), (-2.2, 4.0, 0)], grp="dry_shed", tag="dp")
    b.shed_roof(3.4, 3.2, 0.65, x=-3.7, y=2.6, z_low=2.15, slope_dir="-y", roof_mat="roof_shingle", grp="dry_shed", thick=0.15)
    for rz in (0.55, 1.15, 1.70):
        b.add_box(2.5, 1.8, 0.18, x=-3.7, y=2.6, z0=rz, mat="clay_earth", grp="dry_shed")
    # Finished stacked fired red bricks in front +X yard
    for bx, by in [(1.2, -3.4), (3.2, -3.4), (4.6, -1.8)]:
        b.add_box(1.35, 1.05, 1.08, x=bx, y=by, z0=0.16, mat="brick_red", grp="bricks")
    return b.build()


def build_res_shaft_mine():
    b = ScultaBuilder("mine", "Tier-1 Pickaxe Shaft Mine & Wooden Headframe (e1_mine1, ~13.2m x 10.2m x 7.5m)")
    b.ground_pad(13.0, 10.0, 0.16, mat="earth_path")
    # Rocky hillside slope on rear (+Y) with dark timber-shored adit portal!
    b.add_box(10.8, 4.4, 3.8, x=0, y=2.6, z0=0.16, mat="stone_dark", grp="rock")
    b.add_box(7.8, 3.2, 2.0, x=-0.6, y=3.1, z0=3.85, mat="stone_ashlar", grp="rock")
    # Heavy timber portal frame + recessed black adit entrance
    b.add_box(3.0, 1.2, 2.95, x=-1.4, y=0.25, z0=0.16, mat="timber_dark", grp="portal")
    b.add_box(2.15, 0.85, 2.45, x=-1.4, y=0.05, z0=0.16, mat="charcoal_black", grp="portal")
    # Timber ore rails running from portal out to sorting yard
    b.add_box(0.10, 5.2, 0.10, x=-1.95, y=-2.0, z0=0.16, mat="iron_forged", grp="rails")
    b.add_box(0.10, 5.2, 0.10, x=-0.85, y=-2.0, z0=0.16, mat="iron_forged", grp="rails")
    b.add_inst(f"box(1.55, 0.18, 0.08, z0=0.16) | {b.m('wood_oak')}", [(-1.4, -4.2 + i * 0.72, 0) for i in range(7)], grp="rails", tag="sl")
    # Wooden ore minecart loaded with iron ore on rails
    b.add_box(1.25, 1.65, 0.82, x=-1.4, y=-2.6, z0=0.52, mat="wood_oak", grp="cart")
    b.add_cone(0.58, 0.18, 0.45, x=-1.4, y=-2.6, z0=1.28, segs=8, mat="ore_iron", grp="cart")
    for cx in (-2.02, -0.78):
        for cy in (-3.1, -2.1):
            b.add_cyl(0.24, 0.10, x=cx, y=cy, z0=0.40, segs=10, axis="x", mat="iron_forged", grp="cart")
    # Timber hoist windlass headframe tower on +X side (grouped under mine/hoist)
    b.add_inst(f"box(0.22, 0.22, 6.2, z0=0.16) | {b.m('timber_dark')}",
               [(2.2, -0.2, 0), (4.6, -0.2, 0), (2.2, 2.0, 0), (4.6, 2.0, 0)], grp="hoist", tag="hp")
    b.gable_roof(2.8, 2.6, 1.25, x=3.4, y=0.9, z0=6.25, axis="x", overhang=0.30,
                 roof_mat="roof_shingle", gable_mat="wood_oak", thick=0.16, grp="hoist", with_timber_barge=False)
    b.wooden_wheel(3.4, 0.9, 5.25, r=0.95, thick=0.20, axis="x", spokes=8, grp="hoist")
    b.add_box(2.5, 2.3, 0.22, x=3.4, y=0.9, z0=2.85, mat="wood_plank", grp="hoist")
    # Ore mounds & timber pit props in front
    b.add_cone(1.25, 0.20, 1.15, x=3.4, y=-2.8, z0=0.16, segs=9, mat="ore_iron", grp="props")
    b.add_cone(0.95, 0.18, 0.90, x=5.0, y=-2.4, z0=0.16, segs=9, mat="charcoal_black", grp="props")
    b.log_pile(-4.4, -2.8, 0.16, length=2.4, r=0.16, axis="y")
    return b.build()


def build_ind_bloomery_furnace():
    b = ScultaBuilder("bloomery", "Medieval Stone Bloomery & Iron Blast Furnace (e1_smelt2, ~12.4m x 10.2m x 9.3m)")
    b.ground_pad(12.2, 10.0, 0.18, mat="stone_cobble", curb_mat="stone_dark")
    # Iconic massive battered (trapezoidal) stone blast furnace stack!
    b.raw(
        f'furnace_stack = loft([(0.18, [(-2.4,-2.4),(2.4,-2.4),(2.4,2.4),(-2.4,2.4)]),'
        f' (6.8, [(-1.45,-1.45),(1.45,-1.45),(1.45,1.45),(-1.45,1.45)])])'
        f' | move(-0.6, 0.8, 0) | {b.m("stone_dark")} | {b.g("furnace")}'
    )
    b.add_box(3.3, 3.3, 0.45, x=-0.6, y=0.8, z0=6.80, mat="stone_trim", grp="furnace")
    b.add_box(2.4, 2.4, 1.95, x=-0.6, y=0.8, z0=7.25, mat="brick_soot", grp="furnace")
    b.add_box(1.5, 1.5, 0.30, x=-0.6, y=0.8, z0=9.05, mat="fire_ember", grp="furnace_fire")
    # Iron reinforcing bands around stone furnace
    for fz, fw in [(2.2, 4.45), (4.4, 3.82), (6.3, 3.20)]:
        b.add_box(fw, fw, 0.14, x=-0.6, y=0.8, z0=fz, mat="iron_forged", grp="furnace")
    # Glowing molten iron tapping arch on -Y front + cast house lean-to shelter
    b.add_box(1.85, 0.55, 1.85, x=-0.6, y=-1.55, z0=0.18, mat="brick_soot", grp="furnace")
    b.add_box(1.15, 0.25, 1.20, x=-0.6, y=-1.75, z0=0.30, mat="fire_ember", grp="furnace_fire")
    b.shed_roof(5.4, 2.8, 0.85, x=-0.6, y=-2.8, z_low=2.45, slope_dir="-y", roof_mat="roof_slate", grp="casthouse", thick=0.16)
    b.add_inst(f"box(0.18, 0.18, 2.55, z0=0.18) | {b.m('timber_dark')}", [(-3.0, -4.0, 0), (1.8, -4.0, 0)], grp="casthouse", tag="cp")
    # Side wooden waterwheel-driven bellows house on +X
    b.add_box(3.4, 3.6, 2.45, x=3.6, y=0.8, z0=0.18, mat="wood_oak", grp="bellows")
    b.gable_roof(3.4, 3.6, 1.55, x=3.6, y=0.8, z0=2.63, axis="y", overhang=0.32,
                 roof_mat="roof_shingle", gable_mat="wood_oak", thick=0.16, grp="bellows")
    b.wooden_wheel(5.55, 0.8, 1.75, r=1.50, thick=0.42, axis="x", spokes=8, grp="bellows")
    # Elevated timber charging ramp on -X grounded with full trestle supports
    b.add_box(4.2, 1.8, 0.24, x=-3.9, y=0.8, z0=3.1, mat="wood_plank", grp="ramp", rot=(0, -34, 0))
    b.add_inst(f"box(0.18, 0.18, 3.6, z0=0.18) | {b.m('timber_dark')}", [(-3.3, 0.0, 0), (-3.3, 1.6, 0)], grp="ramp", tag="rp1")
    b.add_inst(f"box(0.18, 0.18, 2.2, z0=0.18) | {b.m('timber_dark')}", [(-5.1, 0.0, 0), (-5.1, 1.6, 0)], grp="ramp", tag="rp2")
    # Raw iron ore, charcoal heap & cast iron pig ingots
    b.add_cone(1.10, 0.18, 0.95, x=-4.4, y=-3.0, z0=0.18, segs=9, mat="ore_iron", grp="props")
    b.add_cone(1.05, 0.18, 0.90, x=3.8, y=-2.8, z0=0.18, segs=9, mat="charcoal_black", grp="props")
    b.add_inst(f"box(0.55, 0.20, 0.14, z0=0) | {b.m('iron_forged')}",
               [(-1.2, -3.4, 0.18), (-0.5, -3.4, 0.18), (-0.85, -3.4, 0.32)], grp="props", tag="ig")
    return b.build()


def build_ind_blacksmith():
    b = ScultaBuilder("blacksmith", "Medieval Blacksmith Forge & Armorer (e1_smelt2, ~10.4m x 8.6m x 6.9m)")
    b.ground_pad(10.2, 8.4, 0.16, mat="stone_cobble", curb_mat="stone_dark")
    # Main enclosed workshop + massive outdoor hearth chimney
    b.add_box(5.6, 4.8, 2.70, x=-1.4, y=0.8, z0=0.16, mat="stone_ashlar", grp="workshop")
    b.gable_roof(5.6, 4.8, 2.55, x=-1.4, y=0.8, z0=2.86, axis="x", overhang=0.50,
                 roof_mat="roof_slate", gable_mat="plaster_warm", grp="roof")
    b.stone_chimney(1.6, 1.6, 0.16, h=6.55, w=1.45, d=1.45, mat="stone_dark", grp="chimney")
    # Open covered smithy forge porch on +X with glowing hearth, anvil, bellows & quench tub!
    b.add_inst(f"box(0.20, 0.20, 2.55, z0=0.16) | {b.m('timber_dark')}", [(4.4, -1.5, 0), (4.4, 2.8, 0)], grp="porch", tag="fp")
    b.shed_roof(3.4, 4.8, 0.95, x=3.1, y=0.65, z_low=2.45, slope_dir="+x", roof_mat="roof_slate", grp="porch", thick=0.18)
    # Stone hearth bench with bright glowing forge coals
    b.add_box(1.55, 1.65, 1.05, x=2.1, y=0.2, z0=0.16, mat="stone_dark", grp="forge")
    b.add_box(1.05, 1.15, 0.24, x=2.1, y=0.2, z0=1.12, mat="fire_ember", grp="forge_fire")
    # Iconic forged iron anvil on oak stump + water quench barrel
    b.add_cyl(0.38, 0.65, x=3.2, y=-1.3, z0=0.16, segs=10, mat="wood_log", grp="anvil")
    b.add_box(0.75, 0.34, 0.36, x=3.2, y=-1.3, z0=0.81, mat="iron_forged", grp="anvil")
    b.add_cone(0.16, 0.04, 0.42, x=3.70, y=-1.3, z0=0.98, segs=8, mat="iron_forged", grp="anvil")
    b.barrel(1.6, -2.5, 0.16, r=0.40, h=0.88)
    # Door, windows, weapon/tool display rack & coal bin
    b.medieval_door(-2.2, -1.60, 0.22, face="-y", w=1.18, h=2.10, with_canopy=True, roof_mat="roof_slate")
    b.medieval_window(-0.1, -1.60, 1.25, face="-y", w=0.95, h=0.95)
    b.add_box(1.85, 0.55, 1.45, x=-3.6, y=-2.5, z0=0.16, mat="wood_oak", grp="rack")
    b.add_inst(f"box(0.08, 0.08, 1.30, z0=0.35) | {b.m('iron_forged')}", [(-4.1, -2.5, 0), (-3.6, -2.5, 0), (-3.1, -2.5, 0)], grp="rack", tag="sw")
    b.add_box(1.5, 1.2, 0.65, x=3.8, y=2.6, z0=0.16, mat="wood_oak", grp="props")
    b.add_cone(0.55, 0.15, 0.52, x=3.8, y=2.6, z0=0.72, segs=8, mat="charcoal_black", grp="props")
    return b.build()


def build_ind_weaver_tailor():
    b = ScultaBuilder("weaver", "Weaver's Workshop, Dye Vats & Tailor Shop (e1_cloth, ~11.2m x 9.2m x 7.5m)")
    b.ground_pad(11.0, 9.0, 0.16, mat="stone_cobble", curb_mat="stone_dark")
    # Bright 2-story half-timber workshop with wide weaver dormer for daylight!
    b.add_box(6.4, 5.2, 2.55, x=-1.4, y=0.8, z0=0.16, mat="stone_ashlar", grp="workshop")
    b.jetty_corbels(6.4, 5.2, x=-1.4, y=0.8, z_top=2.71, count_x=5)
    b.half_timber_story(6.8, 5.6, 2.45, x=-1.4, y=0.8, z0=2.71, wall_mat="plaster_cream", bays_x=3, bays_y=2, grp="workshop")
    b.gable_roof(6.8, 5.6, 2.45, x=-1.4, y=0.8, z0=5.16, axis="x", overhang=0.48,
                 roof_mat="roof_terracotta", gable_mat="plaster_cream", grp="roof")
    b.dormer(-1.4, -0.75, 5.55, face="-y", w=2.2, d=1.55, h=1.15, roof_h=0.78)
    b.medieval_door(-2.8, -1.80, 0.22, face="-y", w=1.15, h=2.05, with_canopy=False)
    b.market_awning(-0.1, -1.82, 2.20, w=2.6, d=1.35, mat_a="cloth_blue", mat_b="canvas_cream", face="-y")
    for wx in (-2.9, -1.4, 0.1):
        b.medieval_window(wx, -2.00, 3.55, face="-y", w=0.92, h=1.08)
    # Outdoor colorful cloth drying racks (red, blue, gold hanging drapes!) on +X courtyard
    b.add_inst(f"cyl(0.08, 2.65, segs=6, z0=0.16) | {b.m('wood_log')}",
               [(2.8, -2.0, 0), (2.8, 2.4, 0), (4.6, -2.0, 0), (4.6, 2.4, 0)], grp="cloth_banners", tag="rp")
    b.add_box(0.10, 4.6, 0.10, x=2.8, y=0.2, z0=2.68, mat="wood_oak", grp="cloth_banners")
    b.add_box(0.10, 4.6, 0.10, x=4.6, y=0.2, z0=2.68, mat="wood_oak", grp="cloth_banners")
    b.add_box(0.10, 1.15, 1.85, x=2.8, y=-1.0, z0=0.82, mat="cloth_red", grp="cloth_banners")
    b.add_box(0.10, 1.15, 1.85, x=2.8, y=0.4, z0=0.82, mat="cloth_blue", grp="cloth_banners")
    b.add_box(0.10, 1.15, 1.85, x=2.8, y=1.7, z0=0.82, mat="cloth_gold", grp="cloth_banners")
    b.add_box(0.10, 1.25, 1.85, x=4.6, y=-0.8, z0=0.82, mat="canvas_cream", grp="cloth_banners")
    b.add_box(0.10, 1.25, 1.85, x=4.6, y=1.0, z0=0.82, mat="cloth_green", grp="cloth_banners")
    # Trio of wooden dye vats in front yard
    for vx, cmat in [(2.6, "cloth_red"), (3.7, "cloth_blue"), (4.8, "cloth_gold")]:
        b.add_pipe(0.48, 0.38, 0.72, x=vx, y=-3.2, z0=0.16, segs=12, mat="wood_oak", grp="vats")
        b.add_cyl(0.38, 0.58, x=vx, y=-3.2, z0=0.20, segs=12, mat=cmat, grp="vats")
    return b.build()


def build_ind_glassworks():
    b = ScultaBuilder("glassworks", "Medieval Beehive Glassworks & Window Workshop (e1_glass, ~11.4m x 9.4m x 8.5m)")
    b.ground_pad(11.2, 9.2, 0.16, mat="stone_cobble", curb_mat="stone_dark")
    # Iconic conical brick glass-melting beehive furnace cone (glashütte)!
    b.add_cyl(2.65, 2.40, x=2.2, y=0.9, z0=0.16, segs=14, mat="brick_red", grp="kiln")
    b.add_cone(2.68, 0.85, 4.95, x=2.2, y=0.9, z0=2.56, segs=14, mat="brick_red", grp="kiln")
    b.add_pipe(0.95, 0.72, 0.95, x=2.2, y=0.9, z0=7.45, segs=12, mat="brick_soot", grp="kiln")
    # Glowing glory-hole glassblowing ports around furnace
    b.add_box(1.10, 0.32, 0.95, x=2.2, y=-1.75, z0=0.95, mat="stone_dark", grp="kiln")
    b.add_box(0.75, 0.20, 0.65, x=2.2, y=-1.86, z0=1.08, mat="fire_ember", grp="kiln_fire")
    # Attached timber annealing & leaded-window assembly hall on -X
    b.half_timber_story(5.2, 4.8, 2.75, x=-2.4, y=0.9, z0=0.16, wall_mat="plaster_cream", bays_x=3, bays_y=2, grp="hall")
    b.gable_roof(5.2, 4.8, 2.45, x=-2.4, y=0.9, z0=2.91, axis="x", overhang=0.45,
                 roof_mat="roof_slate", gable_mat="plaster_cream", grp="roof")
    b.medieval_door(-2.4, -1.50, 0.22, face="-y", w=1.18, h=2.05, with_canopy=True, roof_mat="roof_slate")
    b.medieval_window(-4.0, -1.50, 1.25, face="-y", w=0.95, h=1.05, warm=False)
    b.medieval_window(-0.8, -1.50, 1.25, face="-y", w=0.95, h=1.05, warm=False)
    # Quartz sand bin + gleaming leaded glass window panes on A-frame display rack!
    b.add_box(2.2, 1.8, 0.65, x=3.2, y=-3.2, z0=0.16, mat="wood_oak", grp="sand")
    b.add_cone(0.88, 0.16, 0.68, x=3.2, y=-3.2, z0=0.72, segs=10, mat="sand_gold", grp="sand")
    b.add_box(2.2, 0.65, 1.45, x=-2.6, y=-3.1, z0=0.16, mat="wood_plank", grp="windows_rack")
    for gx in (-3.2, -2.5, -1.8):
        b.add_box(0.55, 0.10, 1.15, x=gx, y=-3.25, z0=0.35, mat="glass_lead", grp="windows_rack", rot=(-12, 0, 0))
    return b.build()


def build_ind_gold_refinery():
    b = ScultaBuilder("gold_mint", "Fortified Gold Refinery & Royal Mint House (e1_gold, ~11.2m x 9.4m x 8.4m)")
    b.ground_pad(11.0, 9.2, 0.18, mat="stone_cobble", curb_mat="stone_trim")
    # Heavy fortress-like ashlar stone vault building with iron-barred windows
    b.add_box(7.8, 5.8, 3.25, x=-0.4, y=0.6, z0=0.18, mat="stone_ashlar", grp="vault")
    b.add_box(8.1, 6.1, 0.42, x=-0.4, y=0.6, z0=0.18, mat="stone_dark", grp="vault")
    b.add_box(8.1, 6.1, 0.24, x=-0.4, y=0.6, z0=3.32, mat="stone_trim", grp="vault")
    # Corner stone pilasters
    b.add_inst(f"box(0.52, 0.52, 3.35, z0=0.18) | {b.m('stone_trim')}",
               [(-4.2, -2.2, 0), (3.4, -2.2, 0), (-4.2, 3.4, 0), (3.4, 3.4, 0)], grp="vault", tag="pl")
    # Steep slate hip roof + gilded finial cupola + high cupellation smelter chimney
    b.hip_roof(7.8, 5.8, 3.10, x=-0.4, y=0.6, z0=3.56, overhang=0.45, roof_mat="roof_slate", grp="roof")
    b.add_cyl(0.65, 1.05, x=-0.4, y=0.6, z0=6.60, segs=8, mat="wood_oak", grp="cupola")
    b.add_cone(0.82, 0.06, 1.15, x=-0.4, y=0.6, z0=7.62, segs=8, mat="gold_ingot", grp="cupola")
    b.stone_chimney(3.6, 1.6, 0.18, h=7.8, w=1.25, d=1.25, mat="brick_red", grp="chimney")
    # Iron-bound vault door + gilded crest + iron-barred windows
    b.medieval_door(-0.4, -2.30, 0.24, face="-y", w=1.45, h=2.35, with_canopy=True, roof_mat="roof_slate")
    b.add_cyl(0.45, 0.12, x=-0.4, y=-2.36, z0=3.02, segs=12, axis="y", mat="gold_ingot", grp="crest")
    for wx in (-2.7, 1.9):
        b.medieval_window(wx, -2.30, 1.35, face="-y", w=1.0, h=1.15)
    # Guarded bullion crates with gleaming gold bars + banner
    b.add_box(1.5, 1.0, 0.78, x=-3.4, y=-3.3, z0=0.18, mat="wood_oak", grp="bullion")
    b.add_inst(f"box(0.32, 0.16, 0.12, z0=0) | {b.m('gold_ingot')}",
               [(-3.7, -3.3, 0.96), (-3.3, -3.3, 0.96), (-3.5, -3.3, 1.08)], grp="bullion", tag="gb")
    b.banner_pole(3.8, -3.1, 0.18, h=4.4, color_mat="cloth_gold", grp="flags")
    return b.build()


def build_ind_builders_guild():
    b = ScultaBuilder("guild", "Builder's Hut & Master Mason's Guild Yard (e1_build1/2, ~11.4m x 9.4m x 6.9m)")
    b.ground_pad(11.2, 9.2, 0.16, mat="earth_path")
    # 2-story guild office cabin on -X
    b.add_box(4.6, 4.4, 2.55, x=-2.8, y=1.4, z0=0.16, mat="stone_ashlar", grp="office")
    b.half_timber_story(4.9, 4.7, 2.25, x=-2.8, y=1.4, z0=2.71, wall_mat="plaster_cream", bays_x=2, bays_y=2, grp="office")
    b.gable_roof(4.9, 4.7, 2.05, x=-2.8, y=1.4, z0=4.96, axis="y", overhang=0.42,
                 roof_mat="roof_terracotta", gable_mat="plaster_cream", grp="roof")
    b.medieval_door(-2.8, -0.80, 0.22, face="-y", w=1.15, h=2.05, with_canopy=True, roof_mat="roof_terracotta")
    b.medieval_window(-2.8, -0.95, 3.45, face="-y", w=1.05, h=1.05)
    # Open carpentry & masonry assembly yard on +X with wooden timber A-frame crane
    b.add_tube([(1.2, 2.4, 0.16), (2.6, 0.8, 5.65)], r=0.13, mat="timber_dark", grp="crane_arm")
    b.add_tube([(4.0, 2.4, 0.16), (2.6, 0.8, 5.65)], r=0.13, mat="timber_dark", grp="crane_arm")
    b.add_tube([(2.6, 3.8, 0.16), (2.6, 0.8, 5.65)], r=0.10, mat="timber_dark", grp="crane_arm")
    b.add_cyl(0.04, 2.4, x=2.6, y=0.8, z0=3.25, segs=6, mat="burlap_tan", grp="crane_arm")
    b.add_box(1.8, 0.28, 0.28, x=2.6, y=0.8, z0=3.10, mat="wood_oak", grp="crane_arm")
    # Material stacks: planks, fired bricks, dressed stones, roof tiles & workbench
    for pz in (0.16, 0.50, 0.84):
        b.add_box(2.4, 1.0, 0.24, x=3.4, y=-2.4, z0=pz, mat="wood_light", grp="materials")
    b.add_box(1.3, 1.0, 0.92, x=0.6, y=-2.8, z0=0.16, mat="brick_red", grp="materials")
    b.add_box(1.3, 1.0, 0.72, x=-1.1, y=-2.9, z0=0.16, mat="stone_trim", grp="materials")
    b.add_box(2.1, 0.85, 0.85, x=-3.6, y=-2.8, z0=0.16, mat="wood_plank", grp="materials")
    return b.build()


def build_log_storehouse():
    b = ScultaBuilder("storehouse", "Tier-1 Solid Timber Storehouse & Loading Yard (e1_storage1, ~14.2m x 10.4m x 7.7m)")
    b.ground_pad(14.0, 10.2, 0.18, mat="stone_cobble", curb_mat="stone_dark")
    # Broad heavy-timber warehouse hall with stone foundation
    b.add_box(9.8, 6.2, 0.75, x=-0.8, y=0.8, z0=0.18, mat="stone_ashlar", grp="hall")
    b.half_timber_story(9.5, 5.9, 3.20, x=-0.8, y=0.8, z0=0.93, wall_mat="plaster_warm",
                        timber_mat="timber_dark", bays_x=5, bays_y=3, grp="hall")
    b.gable_roof(9.5, 5.9, 3.45, x=-0.8, y=0.8, z0=4.13, axis="x", overhang=0.58,
                 roof_mat="roof_terracotta", gable_mat="wood_oak", thick=0.24, grp="roof")
    # Front covered loading bay porch + roof hoist dormer & pulley beam
    b.shed_roof(9.2, 2.2, 0.75, x=-0.8, y=-3.2, z_low=2.65, slope_dir="-y", roof_mat="roof_terracotta", grp="porch", thick=0.16)
    b.add_inst(f"box(0.20, 0.20, 2.65, z0=0.18) | {b.m('timber_dark')}",
               [(-5.0, -4.1, 0), (-2.2, -4.1, 0), (0.6, -4.1, 0), (3.4, -4.1, 0)], grp="porch", tag="sp")
    # Wide double cargo doors + overhead hoist beam
    b.add_box(2.8, 0.26, 2.65, x=-0.8, y=-2.18, z0=0.22, mat="timber_dark", grp="doors")
    b.add_box(2.4, 0.18, 2.45, x=-0.8, y=-2.24, z0=0.24, mat="wood_oak", grp="doors")
    b.dormer(-0.8, -1.35, 4.75, face="-y", w=1.75, d=1.65, h=1.25, roof_h=0.85)
    b.add_box(0.22, 1.45, 0.22, x=-0.8, y=-2.55, z0=6.25, mat="timber_dark", grp="hoist_beam")
    # Side bulk storage yard (+X) with logs, stone, ore, barrels & crates
    b.log_pile(5.2, 2.4, 0.18, length=2.4, r=0.18, axis="y")
    b.add_box(1.4, 1.2, 0.85, x=5.2, y=-0.4, z0=0.18, mat="stone_trim", grp="cargo")
    b.crate_stack(4.6, -2.8, 0.18, grp="cargo")
    b.barrel(-4.2, -3.3, 0.18)
    b.barrel(-3.3, -3.3, 0.18)
    b.sack_pile(1.8, -3.3, 0.18)
    return b.build()


def build_log_granary():
    b = ScultaBuilder("granary", "Elevated Medieval Timber Granary (Manor Lords Staddle-Stone Style, ~11.2m x 9.2m x 7.5m)")
    b.ground_pad(11.0, 9.0, 0.16, mat="earth_path")
    # Signature Manor Lords moisture/rat-proof elevated stone staddle piers!
    pier_pts = [(px, py, 0.16) for px in (-3.2, -1.1, 1.1, 3.2) for py in (-1.8, 0.4, 2.6)]
    b.add_inst(f"box(0.55, 0.55, 0.95, z0=0) | {b.m('stone_ashlar')}", pier_pts, grp="piers", tag="pr")
    b.add_inst(f"box(0.78, 0.78, 0.18, z0=0.95) | {b.m('stone_trim')}", pier_pts, grp="piers", tag="pc")
    # Heavy oak floor platform + high steep timber-framed granary body
    b.add_box(7.6, 5.4, 0.28, x=0, y=0.4, z0=1.29, mat="timber_dark", grp="body")
    b.half_timber_story(7.3, 5.1, 2.65, x=0, y=0.4, z0=1.57, wall_mat="plaster_cream",
                        timber_mat="timber_dark", bays_x=4, bays_y=2, grp="body")
    b.gable_roof(7.3, 5.1, 3.15, x=0, y=0.4, z0=4.22, axis="x", overhang=0.58,
                 roof_mat="roof_thatch", gable_mat="wood_oak", thick=0.30, grp="roof")
    # External wooden loading stairs & porch landing leading up to elevated door
    b.add_box(2.6, 1.6, 0.24, x=0, y=-2.85, z0=1.29, mat="wood_plank", grp="stairs")
    b.add_inst(f"box(0.16, 0.16, 1.25, z0=0.16) | {b.m('timber_dark')}", [(-1.15, -3.5, 0), (1.15, -3.5, 0)], grp="stairs", tag="sp")
    for i in range(4):
        b.add_box(1.8, 0.36, 0.26, x=0, y=-3.70 - i * 0.28, z0=1.02 - i * 0.28, mat="wood_oak", grp="stairs")
    b.medieval_door(0, -2.15, 1.57, face="-y", w=1.45, h=2.15, with_canopy=True, roof_mat="roof_thatch")
    # Grain sacks, barrels & covered cart alcove underneath/beside granary
    b.sack_pile(-3.2, -3.1, 0.16)
    b.sack_pile(2.6, -3.0, 0.16)
    b.barrel(3.8, -2.2, 0.16)
    b.barrel(-4.2, -1.8, 0.16)
    return b.build()


def build_log_wagon_post():
    b = ScultaBuilder("wagon_post", "Carriage Post & Wagonwright Station (e1_cloth note, ~13.4m x 10.2m x 7.9m)")
    b.ground_pad(13.2, 10.0, 0.16, mat="stone_cobble", curb_mat="earth_path")
    # 2-story coaching inn / dispatch house on -X
    b.add_box(5.6, 5.2, 2.65, x=-3.0, y=1.1, z0=0.16, mat="stone_ashlar", grp="house")
    b.jetty_corbels(5.6, 5.2, x=-3.0, y=1.1, z_top=2.81, count_x=4)
    b.half_timber_story(6.0, 5.6, 2.45, x=-3.0, y=1.1, z0=2.81, wall_mat="plaster_ochre", bays_x=3, bays_y=2, grp="house")
    b.gable_roof(6.0, 5.6, 2.55, x=-3.0, y=1.1, z0=5.26, axis="x", overhang=0.48,
                 roof_mat="roof_terracotta", gable_mat="plaster_ochre", grp="roof")
    b.medieval_door(-3.0, -1.50, 0.22, face="-y", w=1.22, h=2.10, with_canopy=True, roof_mat="roof_terracotta")
    b.medieval_window(-4.4, -1.70, 3.60, face="-y", w=0.92, h=1.08)
    b.medieval_window(-1.6, -1.70, 3.60, face="-y", w=0.92, h=1.08)
    b.stone_chimney(-5.2, 2.2, 4.9, h=3.0, w=0.90, d=0.88, mat="brick_red", grp="chimney")
    # Large open covered wagon coach-bay shelter on +X
    b.add_inst(f"box(0.22, 0.22, 3.15, z0=0.16) | {b.m('timber_dark')}",
               [(0.6, -1.4, 0), (3.4, -1.4, 0), (6.0, -1.4, 0), (0.6, 3.6, 0), (3.4, 3.6, 0), (6.0, 3.6, 0)], grp="coach_bay", tag="cp")
    b.add_box(5.6, 0.24, 2.85, x=3.3, y=3.6, z0=0.16, mat="wood_oak", grp="coach_bay")
    b.gable_roof(5.8, 5.2, 2.15, x=3.3, y=1.1, z0=3.31, axis="x", overhang=0.42,
                 roof_mat="roof_shingle", gable_mat="wood_oak", thick=0.18, grp="coach_bay")
    # Parked covered wagon inside bay + spare wooden cartwheels leaning against wall!
    b.add_box(3.0, 1.55, 0.85, x=3.2, y=1.0, z0=0.72, mat="wood_oak", grp="wagon")
    b.add_cyl(0.82, 2.9, x=3.2, y=1.0, z0=1.55, segs=12, axis="x", mat="canvas_cream", grp="wagon")
    for wx in (2.2, 4.2):
        for wy in (0.18, 1.82):
            b.wooden_wheel(wx, wy, 0.68, r=0.52, thick=0.10, axis="y", spokes=6, grp="wagon")
    b.wooden_wheel(0.15, -1.55, 0.72, r=0.58, thick=0.10, axis="y", spokes=8, grp="props")
    b.wooden_wheel(0.45, -1.70, 0.72, r=0.58, thick=0.10, axis="y", spokes=8, grp="props")
    # Post signpost & horse trough
    b.add_box(0.16, 0.16, 3.2, x=-5.6, y=-3.4, z0=0.16, mat="timber_dark", grp="sign")
    b.add_box(1.15, 0.10, 0.55, x=-4.9, y=-3.4, z0=2.65, mat="cloth_gold", grp="sign_swing")
    b.add_box(2.0, 0.62, 0.52, x=-2.2, y=-3.5, z0=0.16, mat="wood_oak", grp="props")
    b.add_box(1.7, 0.44, 0.14, x=-2.2, y=-3.5, z0=0.56, mat="water_pond", grp="props")
    return b.build()


def build_log_shipyard():
    b = ScultaBuilder("shipyard", "Medieval Coastal Shipyard & Wooden Slipway (e1_sail, ~16.2m x 11.4m x 8.7m)")
    # Coastal water (-Y) & stone quay yard (+Y)
    b.add_box(16.0, 5.4, 0.14, x=0, y=-2.9, z0=0, mat="water_pond", grp="water")
    b.add_box(16.0, 6.0, 0.65, x=0, y=2.7, z0=0, mat="stone_cobble", grp="quay")
    # Inclined timber boatbuilding slipway ramp entering the sea
    b.add_box(5.6, 8.8, 0.30, x=-1.8, y=-0.8, z0=0.45, mat="wood_plank", grp="slipway", rot=(7, 0, 0))
    # Ship hull under construction (keel + curved ribs + half-planked sides!)
    b.add_box(0.45, 7.2, 0.55, x=-1.8, y=-0.6, z0=0.72, mat="timber_dark", grp="hull_wip", rot=(7, 0, 0))
    b.add_box(2.6, 5.4, 1.35, x=-1.8, y=-0.6, z0=1.08, mat="wood_oak", grp="hull_wip", rot=(7, 0, 0))
    for i in range(6):
        ry = -3.0 + i * 0.96
        rz = 1.05 + i * 0.12
        b.add_box(3.1, 0.16, 1.65, x=-1.8, y=ry, z0=rz, mat="wood_plank", grp="hull_wip")
    # Twin tall timber scaffolding towers flanking the ship hull
    for sx in (-4.3, 0.7):
        b.add_inst(f"box(0.20, 0.20, 6.2, z0=0.25) | {b.m('timber_dark')}",
                   [(sx, -3.4, 0), (sx, -0.6, 0), (sx, 2.2, 0)], grp="scaffold", tag="sc")
        b.add_box(0.75, 6.2, 0.16, x=sx, y=-0.6, z0=2.85, mat="wood_plank", grp="scaffold")
        b.add_box(0.75, 6.2, 0.16, x=sx, y=-0.6, z0=5.15, mat="wood_plank", grp="scaffold")
    # Tall timber derrick jib crane hoisting mast/planks
    b.add_cyl(0.20, 7.6, x=2.6, y=0.6, z0=0.65, segs=10, mat="timber_dark", grp="crane_arm")
    b.add_tube([(2.6, 0.6, 7.8), (-0.8, -0.8, 8.2)], r=0.14, mat="wood_oak", grp="crane_arm")
    b.add_cyl(0.05, 3.6, x=-0.8, y=-0.8, z0=4.6, segs=6, mat="burlap_tan", grp="crane_arm")
    # Sailmaker & shipwright shed on +X quay
    b.half_timber_story(4.6, 4.4, 2.65, x=5.2, y=2.6, z0=0.65, wall_mat="plaster_warm", bays_x=2, bays_y=2, grp="shed")
    b.gable_roof(4.6, 4.4, 2.25, x=5.2, y=2.6, z0=3.30, axis="y", overhang=0.42,
                 roof_mat="roof_terracotta", gable_mat="plaster_warm", grp="shed")
    b.medieval_door(5.2, 0.40, 0.65, face="-y", w=1.25, h=2.10, with_canopy=False)
    # Rolled canvas sails & stacked oak timber planks
    b.add_cyl(0.32, 2.8, x=5.0, y=-0.4, z0=0.95, segs=10, axis="x", mat="canvas_cream", grp="props")
    b.log_pile(-6.0, 2.8, 0.65, length=3.0, r=0.20, axis="y")
    return b.build()


def build_log_harbor_pier():
    b = ScultaBuilder("harbor", "Medieval Harbor Pier, Treadwheel Crane & Beacon Tower (e1_port, ~18.2m x 12.2m x 12.6m)")
    # Harbor deep water (-Y) & heavy ashlar stone quay wall (+Y)
    b.add_box(18.0, 6.4, 0.14, x=0, y=-2.8, z0=0, mat="water_pond", grp="water")
    b.add_box(18.0, 5.8, 1.35, x=0, y=3.1, z0=0, mat="stone_ashlar", grp="quay")
    b.add_box(18.0, 0.45, 0.26, x=0, y=0.35, z0=1.35, mat="stone_trim", grp="quay")
    # Deep-water timber pier jetty projecting out to -Y on pilings
    p_pts = [(px, py, 0) for px in (-2.4, 0.0, 2.4) for py in (-5.2, -3.2, -1.2)]
    b.add_inst(f"cyl(0.18, 1.75, segs=8, z0=0) | {b.m('wood_log')}", p_pts, grp="jetty", tag="jp")
    b.add_box(5.8, 5.8, 0.28, x=0, y=-2.6, z0=1.18, mat="wood_plank", grp="jetty")
    # ICONIC Medieval Double-Treadwheel Harbor Crane (Gdańsk / Lüneburg / Manor Lords style!)
    b.add_box(2.8, 2.8, 1.25, x=0, y=-1.6, z0=1.46, mat="stone_dark", grp="crane")
    b.add_box(2.3, 2.6, 3.25, x=0, y=-1.6, z0=2.71, mat="wood_oak", grp="crane")
    b.gable_roof(2.5, 2.8, 1.55, x=0, y=-1.6, z0=5.96, axis="y", overhang=0.30,
                 roof_mat="roof_slate", gable_mat="wood_oak", thick=0.16, grp="crane", with_timber_barge=False)
    b.wooden_wheel(-1.35, -1.6, 4.15, r=1.42, thick=0.35, axis="x", spokes=8, grp="crane")
    b.wooden_wheel(1.35, -1.6, 4.15, r=1.42, thick=0.35, axis="x", spokes=8, grp="crane")
    b.add_tube([(0, -1.6, 5.5), (0, -5.2, 8.4)], r=0.16, mat="timber_dark", grp="crane")
    b.add_tube([(0, -1.6, 4.2), (0, -4.4, 7.6)], r=0.11, mat="timber_dark", grp="crane")
    b.add_cyl(0.05, 4.4, x=0, y=-5.2, z0=4.0, segs=6, mat="burlap_tan", grp="crane")
    b.add_box(1.05, 1.05, 0.95, x=0, y=-5.2, z0=3.05, mat="wood_plank", grp="crane")
    # Port Customs Warehouse on -X quay
    b.half_timber_story(5.8, 4.2, 3.05, x=-5.6, y=3.2, z0=1.35, wall_mat="plaster_cream", bays_x=3, bays_y=2, grp="warehouse")
    b.gable_roof(5.8, 4.2, 2.55, x=-5.6, y=3.2, z0=4.40, axis="x", overhang=0.45,
                 roof_mat="roof_terracotta", gable_mat="plaster_cream", grp="warehouse")
    b.medieval_door(-5.6, 1.10, 1.35, face="-y", w=1.45, h=2.15, with_canopy=False)
    # Stone Coastal Beacon Lighthouse Tower on +X quay with blazing fire brazier!
    b.add_cyl(2.05, 7.45, x=6.2, y=2.6, z0=1.35, segs=12, mat="stone_ashlar", grp="lighthouse")
    b.add_cyl(2.25, 0.35, x=6.2, y=2.6, z0=8.80, segs=12, mat="stone_trim", grp="lighthouse")
    b.add_inst(f"box(0.16, 0.16, 1.65, z0=9.15) | {b.m('stone_trim')}",
               [(6.2 + 1.55 * math.cos(i * math.pi / 3), 2.6 + 1.55 * math.sin(i * math.pi / 3), 0) for i in range(6)], grp="lighthouse", tag="lp")
    b.add_cone(2.15, 0.10, 1.85, x=6.2, y=2.6, z0=10.75, segs=12, mat="roof_terracotta", grp="lighthouse")
    b.add_cyl(0.75, 0.65, x=6.2, y=2.6, z0=9.15, segs=10, mat="iron_forged", grp="beacon_fire")
    b.add_cone(0.68, 0.12, 0.95, x=6.2, y=2.6, z0=9.75, segs=10, mat="fire_ember", grp="beacon_fire")
    # Cargo crates, barrels & mooring bollards
    b.crate_stack(-5.6, 0.6, 1.35)
    b.barrel(2.2, 1.4, 1.35)
    b.barrel(3.0, 1.4, 1.35)
    b.banner_pole(3.8, 0.7, 1.35, h=4.6, color_mat="cloth_blue", grp="flags")
    return b.build()


PART2_SPECS = [
    {
        "id": "res_logging_camp", "name": "森林伐木营地", "en": "Forest Logging Camp",
        "category": "resource", "techIds": ["e1_wood"], "techLabel": "伐木与木板",
        "roleId": "r04_lumberjack", "footprint": [11.0, 9.0], "dynamicHooks": ["logging/saw_trestle"],
        "desc": "林区原木采伐据点：敞开木工棚、架空存木台、原木垛、伐木桩与锯木支架。",
        "builder": build_res_logging_camp,
    },
    {
        "id": "res_forester_lodge", "name": "护林人育苗小屋", "en": "Forester's Lodge & Nursery",
        "category": "resource", "techIds": ["e1_wood"], "techLabel": "伐木与木板（护林补齐）",
        "roleId": "r04_lumberjack", "footprint": [9.4, 8.2], "dynamicHooks": ["forester/chimney_top"],
        "desc": "按科技树备注补齐的护林人小屋：暖绿灰泥林中小屋配三排木框育苗苗圃，保障森林永续轮伐。",
        "builder": build_res_forester_lodge,
    },
    {
        "id": "res_sawmill", "name": "水力锯木厂", "en": "Water-Powered Sawmill",
        "category": "resource", "techIds": ["e1_wood"], "techLabel": "伐木与木板",
        "roleId": "r04_lumberjack", "footprint": [12.2, 9.0], "dynamicHooks": ["sawmill/wheel"],
        "desc": "临溪水渠驱动的木板锯切工坊：大型八辐上击木水车轮、架空输水槽、锯床长廊与金黄木板垛。",
        "builder": build_res_sawmill,
    },
    {
        "id": "res_stonecutter_camp", "name": "石匠采石与抛光营地", "en": "Stonecutter Quarry Camp",
        "category": "resource", "techIds": ["e1_stone_tool"], "techLabel": "石制工具与抛光技术",
        "roleId": "r09_miner1", "footprint": [11.2, 9.0], "dynamicHooks": ["stonecutter/crane_arm"],
        "desc": "露天岩壁采石与打磨营地：A字木臂吊石机、石匠棚与整齐码放的方石荒料。",
        "builder": build_res_stonecutter_camp,
    },
    {
        "id": "res_charcoal_kiln", "name": "闷烧木炭窑场", "en": "Charcoal Burner's Kiln",
        "category": "resource", "techIds": ["e1_charcoal"], "techLabel": "烧炭窑与砖坯",
        "roleId": "r10_blacksmith", "footprint": [11.0, 9.0], "dynamicHooks": ["charcoal/kiln_vent"],
        "desc": "中世纪时代一核心能源枢纽：双座经典覆土圆顶闷烧炭堆（Meiler），配检修木梯与炭袋棚。",
        "builder": build_res_charcoal_kiln,
    },
    {
        "id": "res_brick_kiln", "name": "粘土坑与低温红砖窑", "en": "Clay Pit & Brick Kiln",
        "category": "resource", "techIds": ["e1_smelt", "e1_charcoal"], "techLabel": "冶炼技术 I（低温烧砖）",
        "roleId": "r10_blacksmith", "footprint": [12.2, 9.8], "dynamicHooks": ["brick_kiln/kiln_fire", "brick_kiln/chimney_top"],
        "desc": "粘土采坑、泥砖晾晒架与厚实拱顶双火口砖窑一体，产出支撑二级石屋与城墙的红砖/石砖。",
        "builder": build_res_brick_kiln,
    },
    {
        "id": "res_shaft_mine", "name": "一级石镐矿井口", "en": "Pickaxe Shaft Mine",
        "category": "resource", "techIds": ["e1_mine1"], "techLabel": "一级挖掘技术（石镐）",
        "roleId": "r09_miner1", "footprint": [13.0, 10.0], "dynamicHooks": ["mine/hoist", "mine/cart"],
        "desc": "解锁铁/煤/铜/石灰石/硫/锂/金/沙全基础矿脉：重木支护矿洞、轨道矿车与木绞盘提升井架。",
        "builder": build_res_shaft_mine,
    },
    {
        "id": "ind_bloomery_furnace", "name": "中世纪石砌炼铁高炉", "en": "Stone Bloomery Blast Furnace",
        "category": "industry", "techIds": ["e1_smelt2"], "techLabel": "冶炼技术 II（铁器与高炉）",
        "roleId": "r10_blacksmith", "footprint": [12.2, 10.0], "dynamicHooks": ["bloomery/bellows", "bloomery/furnace_fire"],
        "desc": "梯形截锥厚重石砌鼓风炉，配铁箍加固、水轮木风箱房、高架上料坡与炽红出铁口。",
        "builder": build_ind_bloomery_furnace,
    },
    {
        "id": "ind_blacksmith", "name": "铁匠铺与锻造坊", "en": "Blacksmith Forge & Armorer",
        "category": "industry", "techIds": ["e1_smelt2"], "techLabel": "冶炼技术 II（铁器与高炉）",
        "roleId": "r10_blacksmith", "footprint": [10.2, 8.4], "dynamicHooks": ["blacksmith/forge_fire", "blacksmith/chimney_top"],
        "desc": "石壁高烟囱锻铁坊，敞开廊棚内含炽热炭火锻炉、重型铁砧、淬火木桶与成品武器工具架。",
        "builder": build_ind_blacksmith,
    },
    {
        "id": "ind_weaver_tailor", "name": "织布坊与裁缝铺", "en": "Weaver & Tailor Workshop",
        "category": "industry", "techIds": ["e1_cloth"], "techLabel": "手工业：织布与棉衣",
        "roleId": "r12_weaver", "footprint": [11.0, 9.0], "dynamicHooks": ["weaver/cloth_banners"],
        "desc": "宽大采光老虎窗的二层木筋织坊，院外立有三色染缸与垂挂红蓝金绿多彩布匹的长晒架。",
        "builder": build_ind_weaver_tailor,
    },
    {
        "id": "ind_glassworks", "name": "中世纪高温玻璃工坊", "en": "Medieval Glassworks",
        "category": "industry", "techIds": ["e1_glass"], "techLabel": "沙子冶炼与玻璃（含窗户）",
        "roleId": "r10_blacksmith", "footprint": [11.2, 9.2], "dynamicHooks": ["glassworks/kiln_fire"],
        "desc": "标志性砖砌锥顶熔玻璃蜂巢窑，配石英砂仓、退火车间与成品镶铅玻璃窗展示架。",
        "builder": build_ind_glassworks,
    },
    {
        "id": "ind_gold_refinery", "name": "黄金精炼坊与铸币局", "en": "Gold Refinery & Royal Mint",
        "category": "industry", "techIds": ["e1_gold"], "techLabel": "黄金冶炼与高权重贸易",
        "roleId": "r10_blacksmith", "footprint": [11.0, 9.2], "dynamicHooks": ["gold_mint/chimney_top", "gold_mint/flags"],
        "desc": "坚固方石金库式贵金属精炼局，镀金小穹顶、高烟囱灰吹坩埚室与门前护卫金锭货箱。",
        "builder": build_ind_gold_refinery,
    },
    {
        "id": "ind_builders_guild", "name": "建造工棚与泥瓦匠行会", "en": "Builder's Guild Yard",
        "category": "industry", "techIds": ["e1_build1", "e1_build2"], "techLabel": "建造技术 I / II",
        "roleId": "r02_carpenter", "footprint": [11.2, 9.2], "dynamicHooks": ["guild/crane_arm"],
        "desc": "统筹城镇施工的泥瓦匠与木匠行会：二层行会小屋、A字起重吊架与木板红砖石料堆场。",
        "builder": build_ind_builders_guild,
    },
    {
        "id": "log_storehouse", "name": "一级固体木结构仓库", "en": "Solid Timber Storehouse",
        "category": "logistics", "techIds": ["e1_storage1"], "techLabel": "一级存储技术（固体仓库）",
        "roleId": "r03_porter", "footprint": [14.0, 10.2], "dynamicHooks": ["storehouse/hoist_beam"],
        "desc": "区域大宗固体物资集散仓库：宽大双坡重木构库房、装卸廊檐、阁楼吊货梁与室外建材货场。",
        "builder": build_log_storehouse,
    },
    {
        "id": "log_granary", "name": "防潮架空木质粮仓", "en": "Elevated Timber Granary",
        "category": "logistics", "techIds": ["e1_storage1", "e1_wheat"], "techLabel": "一级存储技术（粮仓）",
        "roleId": "r03_porter", "footprint": [11.0, 9.0], "dynamicHooks": ["granary/entry"],
        "desc": "参考《庄园领主》防鼠防潮石柱架空粮仓：12根蘑菇石墩托举厚重木仓、外置木梯与满堆麦袋。",
        "builder": build_log_granary,
    },
    {
        "id": "log_wagon_post", "name": "马车作坊与车马驿站", "en": "Wagonwright & Coach Post",
        "category": "logistics", "techIds": ["e1_cloth"], "techLabel": "马车与驿站（备注拆分）",
        "roleId": "r13_coachman", "footprint": [13.2, 10.0], "dynamicHooks": ["wagon_post/sign_swing", "wagon_post/wagon"],
        "desc": "陆路马车物流核心节点：二层木筋驿站旅舍、敞开篷车停靠棚、备件大木轮与马匹饮水槽。",
        "builder": build_log_wagon_post,
    },
    {
        "id": "log_shipyard", "name": "海湾木质造船厂", "en": "Medieval Coastal Shipyard",
        "category": "logistics", "techIds": ["e1_sail"], "techLabel": "帆船",
        "roleId": "r14_sailor", "footprint": [16.0, 11.4], "dynamicHooks": ["shipyard/crane_arm"],
        "desc": "倾斜入海的木质龙骨滑道船台，呈现正在铺装肋骨船壳的帆船、双侧脚手架与风帆工棚。",
        "builder": build_log_shipyard,
    },
    {
        "id": "log_harbor_pier", "name": "海港石木码头与踏轮吊", "en": "Harbor Pier & Treadwheel Crane",
        "category": "logistics", "techIds": ["e1_port"], "techLabel": "港口与航海",
        "roleId": "r14_sailor", "footprint": [18.0, 12.2], "dynamicHooks": ["harbor/crane", "harbor/beacon_fire", "harbor/flags"],
        "desc": "跨大洲航海贸易枢纽：石堤深水木栈桥、经典中世纪双踏轮人力木吊车、海关货栈与烽火引航灯塔。",
        "builder": build_log_harbor_pier,
    },
]
