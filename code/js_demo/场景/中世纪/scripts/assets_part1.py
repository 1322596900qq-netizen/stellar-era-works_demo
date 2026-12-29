# -*- coding: utf-8 -*-
"""
assets_part1.py — Medieval Era 1 Sculta Definitions (Part 1: 17 Assets)
- Residential (5): res_pioneer_tent_hut, res_thatch_cottage, res_timber_burgage, res_merchant_house, res_stone_manor_villa
- Food & Agro (9): food_forager_hut, food_hunter_camp, food_butcher_shop, food_fisherman_wharf, food_farmhouse_barn,
                   food_windmill, food_bakery_oven, food_brewery_malthouse, food_village_well
- Livestock (3):   live_sheepfold, live_cattle_barn, live_horse_stable
"""
import math
from sculta_kit import ScultaBuilder, f


def build_res_pioneer_tent_hut():
    b = ScultaBuilder("pioneer_hut", "Pioneer Settlement Tent & Lean-to Shelter (e1_build1, ~7.6m x 6.4m x 3.6m)")
    b.ground_pad(7.4, 6.2, 0.14, mat="earth_path")
    # Timber A-frame canvas shelter
    b.add_box(3.8, 3.0, 0.14, x=-0.9, y=0.5, z0=0.14, mat="wood_plank", grp="floor")
    b.gable_roof(3.6, 2.9, 2.35, x=-0.9, y=0.5, z0=0.28, axis="y", overhang=0.25,
                 roof_mat="canvas_cream", gable_mat="burlap_tan", ridge_mat="wood_log", thick=0.12, grp="tent")
    # Dark interior doorway on -Y
    b.add_box(1.15, 0.18, 1.65, x=-0.9, y=-0.96, z0=0.28, mat="timber_dark", grp="entry")
    # Ridge pole extending beyond gable
    b.add_cyl(0.08, 3.9, x=-0.9, y=0.5, z0=2.66, segs=8, axis="y", mat="wood_log", grp="tent")
    # Side firewood lean-to rack
    b.add_inst(f"cyl(0.08, 1.85, segs=6, z0=0.14) | {b.m('wood_log')}",
               [(1.6, 1.6, 0), (2.9, 1.6, 0), (1.6, 0.2, 0), (2.9, 0.2, 0)], grp="lean_to", tag="ltp")
    b.shed_roof(1.5, 1.6, 0.45, x=2.25, y=0.9, z_low=1.65, slope_dir="-y", roof_mat="roof_thatch", grp="lean_to", thick=0.14)
    b.log_pile(2.25, 0.9, 0.14, length=1.25, r=0.14, axis="x", grp="props")
    # Campfire + sitting log + crates + barrel
    b.campfire(1.75, -1.65, 0.14, grp="fire")
    b.add_cyl(0.20, 1.75, x=0.25, y=-2.15, z0=0.34, segs=8, axis="x", mat="wood_log", grp="props")
    b.crate_stack(-2.7, -1.9, 0.14, grp="props")
    b.barrel(-2.9, 1.8, 0.14, grp="props")
    b.banner_pole(3.15, -2.25, 0.14, h=3.4, color_mat="cloth_blue", grp="flags")
    return b.build()


def build_res_thatch_cottage():
    b = ScultaBuilder("cottage", "Tier-1 Pioneer Thatched Timber Cottage (Manor Lords Burgage Lv1, ~9.6m x 8.4m x 5.9m)")
    b.ground_pad(9.4, 8.2, 0.14, mat="grass_yard")
    b.add_box(2.0, 2.8, 0.08, x=0.2, y=-2.7, z0=0.14, mat="earth_path", grp="base")
    # Stone plinth + 1F half-timber wattle-and-daub body
    b.add_box(6.4, 4.8, 0.42, x=-0.3, y=0.6, z0=0.14, mat="stone_ashlar", grp="body")
    b.half_timber_story(6.1, 4.5, 2.45, x=-0.3, y=0.6, z0=0.56, wall_mat="plaster_warm",
                        timber_mat="timber_dark", bays_x=3, bays_y=2, with_braces=True, with_mid_rail=False)
    # Thick overhanging medieval thatch gable roof
    b.gable_roof(6.1, 4.5, 2.55, x=-0.3, y=0.6, z0=3.01, axis="x", overhang=0.55,
                 roof_mat="roof_thatch", gable_mat="plaster_warm", ridge_mat="wood_oak", thick=0.30, grp="roof")
    # Door & cozy warm glowing windows with wooden shutters
    b.medieval_door(0.2, -1.65, 0.56, face="-y", w=1.10, h=2.05, with_canopy=True, roof_mat="roof_thatch")
    b.medieval_window(-2.0, -1.65, 1.38, face="-y", w=0.88, h=0.95, shutters=True, shutter_mat="wood_oak")
    b.medieval_window(2.0, -1.65, 1.38, face="-y", w=0.82, h=0.90, shutters=True, shutter_mat="wood_oak")
    b.medieval_window(-3.35, 0.6, 1.38, face="-x", w=0.88, h=0.95)
    b.medieval_window(2.75, 0.6, 1.38, face="+x", w=0.88, h=0.95)
    # Stepped side stone hearth & chimney
    b.stone_chimney(-3.65, 0.9, 0.14, h=5.55, w=1.05, d=1.15, mat="stone_ashlar", grp="chimney")
    # Rustic front wattle fence + firewood pile + backyard vegetable beds + barrel
    b.fence_run(-4.4, -3.7, -1.0, -3.7, z0=0.14, h=0.88)
    b.fence_run(1.4, -3.7, 4.4, -3.7, z0=0.14, h=0.88)
    b.fence_run(-4.4, -3.7, -4.4, 3.7, z0=0.14, h=0.88)
    b.fence_run(4.4, -3.7, 4.4, 3.7, z0=0.14, h=0.88)
    b.log_pile(3.55, -0.4, 0.14, length=1.9, r=0.14, axis="y", grp="props")
    b.barrel(-2.3, -2.25, 0.14, grp="props")
    # Raised garden bed behind cottage
    b.add_box(4.2, 1.2, 0.24, x=0.4, y=3.3, z0=0.14, mat="earth_mud", grp="garden")
    b.add_inst(f"icosphere(0.28, subdiv=1) | scale(1.2, 1.0, 0.7) | {b.m('foliage_bush')}",
               [(-1.0, 3.3, 0.42), (0.0, 3.3, 0.42), (1.0, 3.3, 0.42), (1.9, 3.3, 0.42)], grp="garden", tag="vg")
    return b.build()


def build_res_timber_burgage():
    b = ScultaBuilder("burgage", "Tier-2 Two-Story Fachwerk Townhouse (Manor Lords Burgage Lv2, ~10.4m x 9.2m x 8.7m)")
    b.ground_pad(10.2, 9.0, 0.16, mat="stone_cobble", curb_mat="stone_dark")
    # Ground floor stone masonry + heavy arch entry
    b.add_box(6.6, 5.4, 2.75, x=0, y=0.2, z0=0.16, mat="stone_ashlar", grp="ground")
    b.add_box(6.9, 5.7, 0.36, x=0, y=0.2, z0=0.16, mat="stone_dark", grp="ground")
    # Jetty corbels + overhanging 2nd floor half-timber Fachwerk
    b.jetty_corbels(6.6, 5.4, x=0, y=0.2, z_top=2.91, count_x=5)
    b.half_timber_story(7.1, 6.0, 2.70, x=0, y=0.2, z0=2.91, wall_mat="plaster_cream",
                        timber_mat="timber_dark", bays_x=4, bays_y=3, with_braces=True, with_mid_rail=True, grp="upper")
    # Steep terracotta tiled gable roof + 2 gabled dormers
    b.gable_roof(7.1, 6.0, 2.95, x=0, y=0.2, z0=5.61, axis="x", overhang=0.50,
                 roof_mat="roof_terracotta", gable_mat="plaster_cream", thick=0.24, grp="roof")
    b.dormer(-1.6, -1.65, 6.05, face="-y", w=1.45, d=1.70, h=1.15, roof_h=0.82, roof_mat="roof_terracotta")
    b.dormer(1.6, -1.65, 6.05, face="-y", w=1.45, d=1.70, h=1.15, roof_h=0.82, roof_mat="roof_terracotta")
    # Door, front awning & windows
    b.medieval_door(-1.3, -2.50, 0.24, face="-y", w=1.22, h=2.18, with_canopy=False)
    b.market_awning(1.4, -2.52, 2.25, w=2.5, d=1.35, mat_a="cloth_red", mat_b="canvas_cream", face="-y")
    b.medieval_window(1.4, -2.50, 1.12, face="-y", w=1.10, h=1.02)
    b.medieval_window(-2.1, -2.80, 3.80, face="-y", w=0.95, h=1.12, shutters=True, shutter_mat="cloth_red")
    b.medieval_window(0.0, -2.80, 3.80, face="-y", w=0.95, h=1.12, shutters=True, shutter_mat="cloth_red")
    b.medieval_window(2.1, -2.80, 3.80, face="-y", w=0.95, h=1.12, shutters=True, shutter_mat="cloth_red")
    b.medieval_window(-3.55, 0.2, 3.80, face="-x", w=0.95, h=1.10)
    b.medieval_window(3.55, 0.2, 3.80, face="+x", w=0.95, h=1.10)
    # Tall brick chimney & rear fenced yard
    b.stone_chimney(2.4, 1.8, 5.2, h=3.6, w=0.95, d=0.90, mat="brick_red", grp="chimney")
    b.fence_run(-4.6, 3.1, -4.6, 4.2, z0=0.16, h=1.05)
    b.fence_run(4.6, 3.1, 4.6, 4.2, z0=0.16, h=1.05)
    b.fence_run(-4.6, 4.2, 4.6, 4.2, z0=0.16, h=1.05)
    b.barrel(-3.9, -1.9, 0.16)
    b.crate_stack(3.6, -1.8, 0.16)
    return b.build()


def build_res_merchant_house():
    b = ScultaBuilder("merchant", "Tier-3 Three-Story Merchant Townhouse (Double Jetty & Bay Window, ~11.0m x 9.8m x 11.4m)")
    b.ground_pad(10.8, 9.6, 0.18, mat="stone_cobble", curb_mat="stone_trim")
    # 1F stone mercantile ground floor with colonnade & shop awning
    b.add_box(7.2, 6.0, 2.95, x=0, y=0.3, z0=0.18, mat="stone_ashlar", grp="f1")
    b.add_box(7.5, 6.3, 0.35, x=0, y=0.3, z0=0.18, mat="stone_dark", grp="f1")
    # 2F jetty ochre half-timber
    b.jetty_corbels(7.2, 6.0, x=0, y=0.3, z_top=3.13, count_x=6)
    b.half_timber_story(7.8, 6.6, 2.75, x=0, y=0.3, z0=3.13, wall_mat="plaster_ochre",
                        timber_mat="timber_dark", bays_x=4, bays_y=3, grp="f2")
    # 3F second jetty cream half-timber
    b.jetty_corbels(7.8, 6.6, x=0, y=0.3, z_top=5.88, count_x=6)
    b.half_timber_story(8.3, 7.1, 2.55, x=0, y=0.3, z0=5.88, wall_mat="plaster_cream",
                        timber_mat="timber_dark", bays_x=4, bays_y=3, grp="f3")
    # Steep slate/terracotta gable roof facing street (axis="y" gable front!)
    b.gable_roof(8.3, 7.1, 3.05, x=0, y=0.3, z0=8.43, axis="y", overhang=0.52,
                 roof_mat="roof_terra_deep", gable_mat="plaster_cream", thick=0.24, grp="roof")
    # Iconic cantilevered corner oriel bay window on 2F/3F
    b.add_cyl(0.92, 4.95, x=-3.85, y=-2.95, z0=3.45, segs=6, mat="plaster_cream", grp="oriel")
    b.add_cone(1.08, 0.08, 1.95, x=-3.85, y=-2.95, z0=8.40, segs=6, mat="roof_slate", grp="oriel")
    b.add_cone(0.35, 0.92, 0.65, x=-3.85, y=-2.95, z0=2.80, segs=6, mat="stone_trim", grp="oriel")
    b.medieval_window(-3.85, -3.86, 4.15, face="-y", w=0.72, h=1.05)
    b.medieval_window(-3.85, -3.86, 6.65, face="-y", w=0.72, h=1.05)
    # Shop front door + blue-white awning + hanging merchant sign
    b.medieval_door(0.0, -2.70, 0.24, face="-y", w=1.40, h=2.30, with_canopy=False)
    b.market_awning(2.1, -2.72, 2.40, w=2.5, d=1.45, mat_a="cloth_blue", mat_b="canvas_cream", face="-y")
    b.add_box(0.10, 1.35, 0.10, x=3.85, y=-3.25, z0=3.10, mat="iron_forged", grp="sign")
    b.add_box(0.08, 0.85, 0.72, x=3.85, y=-3.55, z0=2.32, mat="cloth_gold", grp="sign_swing")
    # Multi-floor facade windows
    for wx in (-1.7, 0.4, 2.3):
        b.medieval_window(wx, -3.00, 3.95, face="-y", w=0.95, h=1.18, shutters=True, shutter_mat="cloth_blue")
        b.medieval_window(wx, -3.25, 6.65, face="-y", w=0.92, h=1.12)
    b.medieval_window(0.0, -3.25, 9.20, face="-y", w=0.88, h=1.00)
    b.stone_chimney(2.6, 2.2, 8.1, h=3.6, w=1.0, d=0.95, mat="brick_red", grp="chimney")
    b.crate_stack(-3.8, -3.9, 0.18)
    b.barrel(3.6, -3.3, 0.18)
    return b.build()


def build_res_stone_manor_villa():
    b = ScultaBuilder("manor_villa", "L-Shaped Stone & Timber Noble Villa (~14.2m x 12.2m x 9.6m)")
    b.ground_pad(14.0, 12.0, 0.18, mat="stone_cobble", curb_mat="stone_ashlar")
    # Main east-west wing (rear +Y)
    b.add_box(11.4, 5.2, 2.95, x=0.4, y=2.6, z0=0.18, mat="stone_ashlar", grp="main_wing")
    b.half_timber_story(11.7, 5.5, 2.65, x=0.4, y=2.6, z0=3.13, wall_mat="plaster_cream", bays_x=5, bays_y=2, grp="main_upper")
    b.hip_roof(11.7, 5.5, 3.25, x=0.4, y=2.6, z0=5.78, overhang=0.52, roof_mat="roof_terracotta", grp="roof")
    # Perpendicular west wing extending forward (-Y)
    b.add_box(5.0, 6.8, 2.95, x=-3.2, y=-1.6, z0=0.18, mat="stone_ashlar", grp="side_wing")
    b.half_timber_story(5.3, 7.1, 2.65, x=-3.2, y=-1.6, z0=3.13, wall_mat="plaster_warm", bays_x=2, bays_y=3, grp="side_upper")
    b.gable_roof(5.3, 7.1, 2.90, x=-3.2, y=-1.6, z0=5.78, axis="y", overhang=0.48,
                 roof_mat="roof_terra_deep", gable_mat="plaster_warm", grp="roof")
    # Courtyard stone garden wall enclosing SE corner with arched entry gate
    b.add_box(6.4, 0.48, 1.95, x=2.8, y=-5.2, z0=0.18, mat="stone_ashlar", grp="courtyard")
    b.add_box(0.48, 5.6, 1.95, x=6.0, y=-2.4, z0=0.18, mat="stone_ashlar", grp="courtyard")
    b.add_box(2.2, 0.56, 2.55, x=2.6, y=-5.2, z0=0.18, mat="stone_trim", grp="courtyard")
    b.add_box(1.5, 0.25, 2.15, x=2.6, y=-5.2, z0=0.18, mat="wood_oak", grp="courtyard")
    # Doors, dormers, windows & chimney
    b.medieval_door(1.6, -0.02, 0.24, face="-y", w=1.45, h=2.35, with_canopy=True, roof_mat="roof_terracotta")
    b.dormer(2.8, 0.65, 6.25, face="-y", w=1.50, d=1.60, h=1.15, roof_h=0.80)
    for wx in (-0.4, 3.6):
        b.medieval_window(wx, -0.02, 1.15, face="-y", w=1.05, h=1.12)
        b.medieval_window(wx, -0.15, 3.90, face="-y", w=1.05, h=1.18, shutters=True, shutter_mat="cloth_green")
    b.medieval_window(-3.2, -5.0, 1.15, face="-y", w=1.15, h=1.15)
    b.medieval_window(-3.2, -5.15, 3.90, face="-y", w=1.15, h=1.20, shutters=True, shutter_mat="cloth_green")
    b.stone_chimney(-3.6, 2.2, 5.6, h=4.2, w=1.10, d=1.05, mat="stone_ashlar", grp="chimney")
    # Courtyard planter & oak barrel
    b.add_box(2.2, 2.2, 0.35, x=3.2, y=-2.4, z0=0.18, mat="stone_trim", grp="garden")
    b.add_box(1.8, 1.8, 0.22, x=3.2, y=-2.4, z0=0.38, mat="grass_yard", grp="garden")
    b.add_inst(f"icosphere(0.42, subdiv=1) | {b.m('foliage_bush')}", [(2.8, -2.2, 0.85), (3.5, -2.6, 0.80)], grp="garden", tag="sh")
    return b.build()


def build_food_forager_hut():
    b = ScultaBuilder("forager", "Woodland Berry Forager Hut (e1_berry, ~7.8m x 6.8m x 4.9m)")
    b.ground_pad(7.6, 6.6, 0.14, mat="grass_yard")
    b.add_box(3.2, 3.0, 0.08, x=0.4, y=-1.7, z0=0.14, mat="earth_path", grp="base")
    # Small rustic timber & wattle cabin
    b.add_box(4.2, 3.6, 0.28, x=-0.9, y=0.9, z0=0.14, mat="stone_cobble", grp="body")
    b.half_timber_story(3.9, 3.3, 2.25, x=-0.9, y=0.9, z0=0.42, wall_mat="wood_plank",
                        timber_mat="wood_log", bays_x=2, bays_y=2, with_braces=False, with_mid_rail=False)
    b.gable_roof(3.9, 3.3, 2.05, x=-0.9, y=0.9, z0=2.67, axis="x", overhang=0.52,
                 roof_mat="roof_thatch", gable_mat="wood_oak", ridge_mat="wood_log", thick=0.26, grp="roof")
    b.medieval_door(-0.9, -0.75, 0.42, face="-y", w=1.05, h=1.95, with_canopy=True, roof_mat="roof_thatch")
    b.medieval_window(-2.85, 0.9, 1.25, face="-x", w=0.75, h=0.80)
    # Side open sorting porch & woven berry baskets filled with bright berries!
    b.add_inst(f"cyl(0.08, 2.1, segs=6, z0=0.14) | {b.m('wood_log')}", [(2.8, 2.1, 0), (2.8, -0.2, 0)], grp="porch", tag="pp")
    b.shed_roof(2.1, 2.6, 0.55, x=1.95, y=0.95, z_low=2.05, slope_dir="+x", roof_mat="roof_thatch", grp="porch", thick=0.16)
    b.add_box(1.5, 0.8, 0.82, x=2.1, y=0.9, z0=0.14, mat="wood_plank", grp="props")
    # Baskets with red berry mounds
    for bx, by, bz in [(1.7, 0.9, 0.96), (2.4, 0.9, 0.96), (0.8, -1.6, 0.14), (1.5, -1.8, 0.14)]:
        b.add_cyl(0.28, 0.34, x=bx, y=by, z0=bz, segs=10, mat="burlap_tan", grp="baskets")
        b.add_inst(f"icosphere(0.24, subdiv=1) | scale(1.0, 1.0, 0.62) | {b.m('berry_red')}", [(bx, by, bz + 0.34)], grp="baskets", tag="br")
    # Wild berry bushes growing along the back & left
    bush_pts = [(-3.0, -2.0, 0.65), (-2.3, -2.4, 0.58), (2.7, -2.1, 0.62), (-3.1, 2.4, 0.68)]
    b.add_inst(f"icosphere(0.65, subdiv=1) | scale(1.1, 1.0, 0.85) | {b.m('foliage_bush')}", bush_pts, grp="bushes", tag="bu")
    berry_dots = [(x + dx, y + dy, z + 0.25) for (x, y, z) in bush_pts for dx, dy in [(-0.28, -0.25), (0.25, -0.22), (0.0, 0.32)]]
    b.add_inst(f"icosphere(0.11, subdiv=0) | {b.m('berry_red')}", berry_dots, grp="bushes", tag="bd")
    return b.build()


def build_food_hunter_camp():
    b = ScultaBuilder("hunter", "Forest Hunter's Camp & Tannery Rack (e1_hunt, ~9.2m x 8.0m x 4.9m)")
    b.ground_pad(9.0, 7.8, 0.14, mat="grass_yard")
    b.add_box(5.6, 4.8, 0.08, x=0.4, y=-0.8, z0=0.14, mat="earth_path", grp="base")
    # Timber log hunting lodge with steep A-frame shingled roof
    b.add_box(4.6, 3.8, 2.25, x=-1.4, y=1.3, z0=0.14, mat="wood_log", grp="lodge")
    b.gable_roof(4.6, 3.8, 2.35, x=-1.4, y=1.3, z0=2.39, axis="x", overhang=0.50,
                 roof_mat="roof_shingle", gable_mat="wood_oak", thick=0.20, grp="roof")
    b.medieval_door(-1.4, -0.60, 0.18, face="-y", w=1.08, h=1.95, with_canopy=True, roof_mat="roof_shingle")
    b.stone_chimney(-3.95, 1.4, 0.14, h=4.8, w=0.85, d=0.90, mat="stone_dark", grp="chimney")
    # Iconic stretched animal hide drying frames (x2)
    for rx, ry, rz in [(2.2, 1.8, -18), (3.1, -0.2, 12)]:
        b.add_box(0.10, 0.10, 2.15, x=rx - 0.8, y=ry, z0=0.14, mat="wood_log", grp="racks")
        b.add_box(0.10, 0.10, 2.15, x=rx + 0.8, y=ry, z0=0.14, mat="wood_log", grp="racks")
        b.add_box(1.85, 0.10, 0.10, x=rx, y=ry, z0=2.15, mat="wood_log", grp="racks")
        b.add_box(1.85, 0.10, 0.10, x=rx, y=ry, z0=0.45, mat="wood_log", grp="racks")
        b.add_box(1.25, 0.08, 1.38, x=rx, y=ry, z0=0.62, mat="hide_brown", grp="racks", rot=(0, 0, rz * 0.2))
    # Meat smoking / hanging tripod rack + campfire
    b.campfire(0.9, -2.0, 0.14, grp="fire")
    b.add_tube([(0.1, -2.0, 0.14), (0.9, -2.0, 1.95), (1.7, -2.0, 0.14)], r=0.06, mat="wood_log", grp="props")
    b.add_box(0.52, 0.24, 0.58, x=0.9, y=-2.0, z0=1.02, mat="meat_red", grp="props")
    # Archery straw target on wooden tripod
    b.add_cyl(0.55, 0.22, x=-3.1, y=-2.4, z0=1.25, segs=12, axis="y", mat="wheat_gold", grp="target")
    b.add_cyl(0.24, 0.25, x=-3.1, y=-2.4, z0=1.25, segs=12, axis="y", mat="cloth_red", grp="target")
    b.add_tube([(-3.5, -2.1, 0.14), (-3.1, -2.3, 1.6), (-2.7, -2.1, 0.14)], r=0.05, mat="wood_oak", grp="target")
    b.barrel(2.8, -2.3, 0.14)
    return b.build()


def build_food_butcher_shop():
    b = ScultaBuilder("butcher", "Medieval Butcher Shop & Brick Smokehouse (e1_hunt, ~10.2m x 8.4m x 7.0m)")
    b.ground_pad(10.0, 8.2, 0.16, mat="stone_cobble", curb_mat="stone_dark")
    # Main timber-framed butcher shop
    b.add_box(5.8, 5.0, 0.45, x=-1.1, y=0.4, z0=0.16, mat="stone_ashlar", grp="shop")
    b.half_timber_story(5.5, 4.7, 2.75, x=-1.1, y=0.4, z0=0.61, wall_mat="plaster_cream", bays_x=3, bays_y=2, grp="shop")
    b.gable_roof(5.5, 4.7, 2.45, x=-1.1, y=0.4, z0=3.36, axis="x", overhang=0.48,
                 roof_mat="roof_terracotta", gable_mat="plaster_cream", grp="roof")
    # Attached brick smokehouse tower on +X side with tall chimney
    b.add_box(2.9, 3.6, 3.65, x=3.05, y=0.8, z0=0.16, mat="brick_red", grp="smokehouse")
    b.hip_roof(2.9, 3.6, 1.85, x=3.05, y=0.8, z0=3.81, overhang=0.25, roof_mat="roof_slate", grp="smokehouse")
    b.stone_chimney(3.05, 0.8, 5.20, h=1.85, w=0.82, d=0.82, mat="brick_soot", grp="chimney")
    b.add_box(1.0, 0.18, 1.55, x=3.05, y=-1.02, z0=0.24, mat="iron_forged", grp="smokehouse")
    # Front red-white striped shop awning, butcher block & hanging cuts
    b.medieval_door(-2.4, -1.95, 0.61, face="-y", w=1.10, h=2.05, with_canopy=False)
    b.market_awning(0.1, -1.98, 2.35, w=2.9, d=1.55, mat_a="cloth_red", mat_b="canvas_cream", face="-y")
    b.add_box(2.2, 0.85, 0.92, x=0.1, y=-2.65, z0=0.16, mat="wood_plank", grp="counter")
    b.add_cyl(0.42, 0.88, x=-1.0, y=-2.85, z0=0.16, segs=10, mat="wood_log", grp="counter")
    b.add_inst(f"box(0.32, 0.24, 0.45, z0=0) | {b.m('meat_red')}", [(-0.4, -2.5, 1.75), (0.2, -2.5, 1.75), (0.8, -2.5, 1.75)], grp="props", tag="mt")
    b.medieval_window(0.1, -1.95, 1.35, face="-y", w=1.40, h=0.90)
    b.dormer(-1.1, -1.10, 3.85, face="-y", w=1.35, d=1.40, h=1.05, roof_h=0.72)
    b.barrel(3.4, -2.4, 0.16)
    b.log_pile(3.4, 3.1, 0.16, length=1.8, r=0.13, axis="x")
    return b.build()


def build_food_fisherman_wharf():
    b = ScultaBuilder("fisherman", "Lakeside Fisherman's Wharf, Net Rack & Skiff (e1_fish, ~11.2m x 8.8m x 5.4m)")
    # Shallow water front (-Y) + earthen shoreline rear (+Y)
    b.add_box(11.0, 4.4, 0.14, x=0, y=-2.1, z0=0, mat="water_pond", grp="water")
    b.add_box(11.0, 4.4, 0.34, x=0, y=2.2, z0=0, mat="earth_path", grp="shore")
    # Timber pier deck extending out over water on heavy pilings
    piling_pts = [(px, py, 0) for px in (-4.4, -2.2, 0.0, 2.2, 4.4) for py in (-3.6, -1.6, 0.4)]
    b.add_inst(f"cyl(0.15, 1.35, segs=8, z0=0) | {b.m('wood_log')}", piling_pts, grp="pier", tag="pl")
    b.add_box(9.6, 4.6, 0.22, x=0, y=-1.5, z0=0.88, mat="wood_plank", grp="pier")
    b.add_box(3.0, 2.2, 0.22, x=0.4, y=1.3, z0=0.62, mat="wood_plank", grp="pier", rot=(-14, 0, 0))
    # Timber plank fisherman's cabin on pier
    b.half_timber_story(4.6, 3.6, 2.45, x=-2.0, y=0.6, z0=1.10, wall_mat="wood_oak",
                        timber_mat="timber_dark", bays_x=2, bays_y=2, with_braces=False, with_mid_rail=False, grp="cabin")
    b.gable_roof(4.6, 3.6, 2.00, x=-2.0, y=0.6, z0=3.55, axis="x", overhang=0.45,
                 roof_mat="roof_shingle", gable_mat="wood_oak", grp="roof")
    b.medieval_door(-2.0, -1.20, 1.10, face="-y", w=1.05, h=1.95, with_canopy=True, roof_mat="roof_shingle")
    b.medieval_window(-4.30, 0.6, 1.85, face="-x", w=0.85, h=0.85)
    b.stone_chimney(-3.6, 1.6, 3.4, h=2.1, w=0.72, d=0.72, mat="brick_red", grp="chimney")
    # Fish drying net rack on east pier deck
    b.add_inst(f"cyl(0.07, 2.1, segs=6, z0=1.10) | {b.m('wood_log')}", [(1.8, -0.5, 0), (4.0, -0.5, 0)], grp="rack", tag="np")
    b.add_box(2.4, 0.09, 0.09, x=2.9, y=-0.5, z0=3.10, mat="wood_log", grp="rack")
    b.add_box(2.05, 0.05, 1.65, x=2.9, y=-0.5, z0=1.42, mat="burlap_tan", grp="rack")
    # Fish barrels + moored wooden rowing skiff in front water (grouped under boat for future bobbing)
    b.barrel(1.2, -2.4, 1.10)
    b.barrel(2.0, -2.6, 1.10)
    b.crate_stack(3.2, -2.5, 1.10)
    b.add_box(3.4, 1.25, 0.42, x=2.6, y=-3.45, z0=0.14, mat="wood_oak", grp="boat")
    b.add_cone(0.65, 0.12, 0.85, x=4.65, y=-3.45, z0=0.14, segs=4, mat="wood_oak", grp="boat")
    b.add_box(0.24, 1.18, 0.12, x=2.6, y=-3.45, z0=0.52, mat="wood_plank", grp="boat")
    b.add_cyl(0.04, 2.2, x=2.6, y=-3.25, z0=0.60, segs=6, axis="x", mat="wood_light", grp="boat")
    return b.build()


def build_food_farmhouse_barn():
    b = ScultaBuilder("barn", "Medieval Farmhouse Barn & Threshing Yard (e1_wheat / e1_plow, ~13.4m x 10.6m x 7.7m)")
    b.ground_pad(13.2, 10.4, 0.16, mat="earth_path")
    # Main large stone-base timber barn
    b.add_box(8.8, 5.8, 0.65, x=-0.8, y=1.1, z0=0.16, mat="stone_ashlar", grp="barn")
    b.half_timber_story(8.5, 5.5, 3.15, x=-0.8, y=1.1, z0=0.81, wall_mat="plaster_warm",
                        timber_mat="timber_dark", bays_x=4, bays_y=2, grp="barn")
    b.gable_roof(8.5, 5.5, 3.65, x=-0.8, y=1.1, z0=3.96, axis="x", overhang=0.55,
                 roof_mat="roof_thatch", gable_mat="wood_oak", thick=0.30, grp="roof")
    # Iconic big double barn doors + hayloft hoist beam above
    b.add_box(2.85, 0.24, 2.95, x=-0.8, y=-1.68, z0=0.16, mat="timber_dark", grp="barn_doors")
    b.add_box(1.25, 0.18, 2.75, x=-1.48, y=-1.75, z0=0.22, mat="wood_oak", grp="barn_doors")
    b.add_box(1.25, 0.18, 2.75, x=-0.12, y=-1.75, z0=0.22, mat="wood_oak", grp="barn_doors")
    b.add_box(0.22, 1.25, 0.22, x=-0.8, y=-2.15, z0=6.45, mat="timber_dark", grp="roof")
    b.add_box(1.15, 0.18, 1.10, x=-0.8, y=-1.68, z0=4.55, mat="timber_dark", grp="roof")
    # Side open lean-to ox shelter on +X
    b.add_inst(f"cyl(0.11, 2.55, segs=6, z0=0.16) | {b.m('wood_log')}", [(5.8, -1.3, 0), (5.8, 1.1, 0), (5.8, 3.5, 0)], grp="shelter", tag="sp")
    b.shed_roof(2.6, 5.2, 1.15, x=4.65, y=1.1, z_low=2.45, slope_dir="+x", roof_mat="roof_shingle", grp="shelter", thick=0.18)
    # Golden haystacks, sack pile, wooden plow & pasture fence
    b.haystack(-4.6, -2.8, 0.16, r=1.25, h=2.15)
    b.haystack(-2.8, -3.5, 0.16, r=0.95, h=1.65)
    b.sack_pile(1.8, -2.5, 0.16)
    # Simple iron-tipped wooden plow prop
    b.add_box(1.85, 0.14, 0.14, x=4.4, y=-2.8, z0=0.58, mat="wood_oak", grp="plow")
    b.add_box(0.55, 0.22, 0.35, x=5.1, y=-2.8, z0=0.22, mat="iron_forged", grp="plow")
    b.wooden_wheel(3.6, -2.55, 0.48, r=0.34, thick=0.08, axis="y", spokes=6, grp="plow")
    b.fence_run(-6.2, -4.8, -1.6, -4.8, z0=0.16, h=0.92)
    b.fence_run(2.2, -4.8, 6.2, -4.8, z0=0.16, h=0.92)
    return b.build()


def build_food_windmill():
    b = ScultaBuilder("windmill", "Medieval Smock Windmill (Manor Lords / Foundation Landmark, ~9.6m x 9.6m x 13.8m)\nSails face -Y front (glTF +Z) and are grouped under windmill/sails for future rotation.")
    # Circular earthen mound + octagonal ashlar stone plinth
    b.add_cyl(4.6, 0.26, segs=12, z0=0, mat="earth_path", grp="base")
    b.add_cyl(3.15, 2.30, segs=8, z0=0.26, mat="stone_ashlar", grp="base")
    b.add_cyl(3.32, 0.24, segs=8, z0=2.56, mat="stone_trim", grp="base")
    # Entry door & steps on -Y front
    b.add_box(1.9, 1.2, 0.46, x=0, y=-3.10, z0=0.26, mat="stone_ashlar", grp="entry")
    b.medieval_door(0, -2.90, 0.68, face="-y", w=1.12, h=1.98, with_canopy=False)
    # Tapered octagonal timber & plaster smock tower + wraparound wooden gallery
    b.add_cone(2.85, 1.95, 5.60, segs=8, z0=2.80, mat="plaster_cream", grp="tower")
    b.add_cyl(3.38, 0.24, segs=8, z0=3.08, mat="wood_plank", grp="gallery")
    gpts = [(3.12 * math.cos(i * math.pi / 4), 3.12 * math.sin(i * math.pi / 4), 3.32) for i in range(8)]
    b.add_inst(f"box(0.14, 0.14, 1.05, z0=0) | {b.m('timber_dark')}", gpts, grp="gallery", tag="gp")
    b.add_pipe(3.18, 3.04, 0.14, segs=8, z0=4.26, mat="timber_dark", grp="gallery")
    b.add_pipe(2.60, 2.38, 0.22, segs=8, z0=5.48, mat="timber_dark", grp="tower")
    b.add_pipe(2.15, 1.90, 0.24, segs=8, z0=8.22, mat="timber_dark", grp="tower")
    # Warm tower windows
    b.medieval_window(0, 2.36, 5.95, face="+y", w=0.82, h=0.95)
    b.medieval_window(-2.36, 0, 5.95, face="-x", w=0.82, h=0.95)
    b.medieval_window(2.36, 0, 5.95, face="+x", w=0.82, h=0.95)
    # Rotating cap + conical terracotta shingle roof + rear tailpole grounded with cart wheel
    b.add_cyl(2.08, 1.15, segs=8, z0=8.40, mat="wood_oak", grp="cap")
    b.add_cone(2.42, 0.16, 2.95, segs=8, z0=9.52, mat="roof_terracotta", grp="cap")
    b.add_cyl(0.08, 0.88, segs=8, z0=12.40, mat="iron_forged", grp="cap")
    b.add_tube([(0, 1.9, 8.9), (0, 5.2, 0.68)], r=0.14, mat="timber_dark", grp="cap")
    b.add_tube([(-1.2, 1.6, 8.6), (0, 4.4, 2.2)], r=0.09, mat="timber_dark", grp="cap")
    b.add_tube([(1.2, 1.6, 8.6), (0, 4.4, 2.2)], r=0.09, mat="timber_dark", grp="cap")
    b.wooden_wheel(0, 5.2, 0.68, r=0.42, thick=0.10, axis="x", spokes=6, grp="cap")
    # Iconic 4-Blade Lattice Canvas Windmill Sails on -Y front (Z=9.02, Y=-2.65)
    b.add_cyl(0.36, 1.25, x=0, y=-2.20, z0=9.02, segs=12, axis="y", mat="timber_dark", grp="sails")
    b.raw(f'sail_nose = sphere(0.38, segs=12, rings=8) | move(0, -2.82, 9.02) | {b.m("iron_forged")} | {b.g("sails")}')
    b.raw(f'_spar = box(0.22, 0.20, 9.80) | {b.m("timber_dark")}')
    b.raw(f'sail_spar_a = _spar | rot(0, 22, 0) | move(0, -2.65, 9.02) | {b.g("sails")}')
    b.raw(f'sail_spar_b = _spar | rot(0, 112, 0) | move(0, -2.65, 9.02) | {b.g("sails")}')
    b.raw(f'_cloth = box(1.18, 0.07, 3.85) | move(0.62, -0.06, 2.85) | {b.m("canvas_cream")}')
    b.raw(f'_fedge = box(0.09, 0.11, 3.90) | move(1.20, -0.04, 2.85) | {b.m("wood_oak")}')
    b.raw(f'_rung = box(1.22, 0.12, 0.08) | move(0.62, -0.04, 0) | {b.m("timber_dark")}')
    rots = "[(0, 22, 0), (0, 112, 0), (0, 202, 0), (0, 292, 0)]"
    ats = "[(0, -2.65, 9.02), (0, -2.65, 9.02), (0, -2.65, 9.02), (0, -2.65, 9.02)]"
    b.raw(f'sail_cloths = inst(_cloth, at={ats}, rot={rots}, group="windmill/sails", name="sc")')
    b.raw(f'sail_edges = inst(_fedge, at={ats}, rot={rots}, group="windmill/sails", name="se")')
    # Props: Flour sacks, leaning stone millstone, oak barrel
    b.sack_pile(-2.0, -2.9, 0.26)
    b.add_pipe(0.75, 0.18, 0.24, x=2.35, y=-2.45, z0=0.95, segs=14, mat="stone_trim", grp="props", rot=(76, 0, -28))
    b.barrel(2.75, -1.15, 0.26)
    return b.build()


def build_food_bakery_oven():
    b = ScultaBuilder("bakery", "Communal Medieval Bakery & Domed Brick Oven (e1_wheat, ~10.4m x 8.4m x 7.3m)")
    b.ground_pad(10.2, 8.2, 0.16, mat="stone_cobble", curb_mat="stone_dark")
    # Main timber-framed bakery hall
    b.add_box(6.0, 5.0, 0.45, x=-1.1, y=0.3, z0=0.16, mat="stone_ashlar", grp="body")
    b.half_timber_story(5.7, 4.7, 2.70, x=-1.1, y=0.3, z0=0.61, wall_mat="plaster_cream", bays_x=3, bays_y=2, grp="body")
    b.gable_roof(5.7, 4.7, 2.55, x=-1.1, y=0.3, z0=3.31, axis="x", overhang=0.48,
                 roof_mat="roof_terracotta", gable_mat="plaster_cream", grp="roof")
    # Iconic bulging domed brick bread oven projecting on +X side with glowing ember mouth!
    b.add_box(3.0, 3.2, 1.15, x=2.9, y=0.5, z0=0.16, mat="stone_ashlar", grp="oven")
    b.raw(f'oven_dome = sphere(1.45, segs=14, rings=10) | scale(1.05, 1.0, 0.92) | move(2.9, 0.5, 1.35) | {b.m("brick_red")} | {b.g("oven")}')
    b.add_box(1.15, 0.30, 0.85, x=2.9, y=-1.02, z0=1.25, mat="brick_soot", grp="oven")
    b.add_box(0.80, 0.18, 0.56, x=2.9, y=-1.12, z0=1.35, mat="fire_ember", grp="oven_fire")
    b.stone_chimney(2.1, 0.8, 2.2, h=4.9, w=0.95, d=0.95, mat="brick_red", grp="chimney")
    # Front display stall with fresh golden bread loaves + awning
    b.medieval_door(-2.5, -2.05, 0.61, face="-y", w=1.10, h=2.05, with_canopy=False)
    b.market_awning(0.1, -2.08, 2.32, w=2.7, d=1.45, mat_a="cloth_gold", mat_b="canvas_cream", face="-y")
    b.add_box(2.2, 0.78, 0.88, x=0.1, y=-2.70, z0=0.16, mat="wood_plank", grp="counter")
    b.add_inst(f"icosphere(0.20, subdiv=1) | scale(1.35, 0.85, 0.68) | {b.m('wheat_gold')}",
               [(-0.5, -2.7, 1.12), (0.1, -2.7, 1.12), (0.7, -2.7, 1.12)], grp="props", tag="br")
    b.medieval_window(0.1, -2.05, 1.40, face="-y", w=1.25, h=0.92)
    b.dormer(-1.1, -1.15, 3.80, face="-y", w=1.35, d=1.45, h=1.05, roof_h=0.75)
    b.sack_pile(-4.1, -2.2, 0.16)
    b.log_pile(3.4, -2.6, 0.16, length=1.8, r=0.13, axis="x")
    return b.build()


def build_food_brewery_malthouse():
    b = ScultaBuilder("brewery", "Medieval Malthouse & Brewery (e1_ferment, ~12.2m x 9.4m x 9.8m)")
    b.ground_pad(12.0, 9.2, 0.16, mat="stone_cobble", curb_mat="stone_dark")
    # Main stone-ground / timber-upper brewing hall
    b.add_box(7.4, 5.4, 2.55, x=-1.4, y=0.6, z0=0.16, mat="stone_ashlar", grp="hall")
    b.half_timber_story(7.7, 5.7, 2.35, x=-1.4, y=0.6, z0=2.71, wall_mat="plaster_ochre", bays_x=4, bays_y=2, grp="hall")
    b.gable_roof(7.7, 5.7, 2.65, x=-1.4, y=0.6, z0=5.06, axis="x", overhang=0.48,
                 roof_mat="roof_terra_deep", gable_mat="plaster_ochre", grp="roof")
    # Iconic conical malting oast kiln tower on +X end (Manor Lords Malthouse silhouette!)
    b.add_cyl(2.15, 4.45, x=3.65, y=0.9, z0=0.16, segs=12, mat="brick_red", grp="kiln")
    b.add_cone(2.35, 0.42, 4.15, x=3.65, y=0.9, z0=4.61, segs=12, mat="roof_slate", grp="kiln")
    b.add_cyl(0.50, 0.85, x=3.65, y=0.9, z0=8.68, segs=10, mat="wood_oak", grp="kiln_vent")
    b.add_cone(0.68, 0.06, 0.62, x=3.65, y=0.9, z0=9.48, segs=10, mat="iron_forged", grp="kiln_vent")
    # Outdoor copper mash tun & row of large oak fermentation vats + barrels
    b.add_cyl(0.95, 1.35, x=3.4, y=-2.6, z0=0.16, segs=14, mat="copper_aged", grp="vats")
    b.add_pipe(1.00, 0.88, 0.14, x=3.4, y=-2.6, z0=1.45, segs=14, mat="iron_forged", grp="vats")
    for bx in (-4.2, -3.2, -2.2):
        b.barrel(bx, -3.0, 0.16, r=0.40, h=1.02)
    b.medieval_door(-0.6, -2.10, 0.22, face="-y", w=1.35, h=2.15, with_canopy=True, roof_mat="roof_shingle")
    b.medieval_window(-3.2, -2.10, 1.15, face="-y", w=1.0, h=0.95)
    b.medieval_window(-3.2, -2.25, 3.45, face="-y", w=0.95, h=1.05)
    b.medieval_window(0.6, -2.25, 3.45, face="-y", w=0.95, h=1.05)
    b.sack_pile(1.4, -2.9, 0.16)
    return b.build()


def build_food_village_well():
    b = ScultaBuilder("well", "Village Stone Well with Timber Roof & Winch (e1_stone_tool, ~4.6m x 4.6m x 4.4m)")
    b.add_cyl(2.25, 0.18, segs=12, z0=0, mat="stone_cobble", grp="base")
    b.add_cyl(1.45, 0.18, segs=10, z0=0.18, mat="stone_trim", grp="base")
    # Cylindrical ashlar well curb + deep water surface inside
    b.add_pipe(1.08, 0.78, 0.96, segs=12, z0=0.36, mat="stone_ashlar", grp="well")
    b.add_pipe(1.16, 0.74, 0.14, segs=12, z0=1.28, mat="stone_trim", grp="well")
    b.add_cyl(0.76, 0.35, segs=12, z0=0.45, mat="water_pond", grp="well")
    # Dual timber posts + cross winch axle + crank + hanging wooden bucket
    b.add_box(0.20, 0.20, 2.35, x=-1.02, y=0, z0=0.36, mat="timber_dark", grp="frame")
    b.add_box(0.20, 0.20, 2.35, x=1.02, y=0, z0=0.36, mat="timber_dark", grp="frame")
    b.add_cyl(0.11, 2.15, x=0, y=0, z0=1.95, segs=10, axis="x", mat="wood_oak", grp="winch")
    b.add_tube([(1.15, 0, 1.95), (1.35, 0, 1.95), (1.35, -0.35, 1.95), (1.60, -0.35, 1.95)], r=0.04, mat="iron_forged", grp="winch")
    b.add_cyl(0.03, 0.65, x=0, y=0, z0=1.35, segs=6, mat="burlap_tan", grp="winch")
    b.add_cone(0.18, 0.23, 0.38, x=0, y=0, z0=1.18, segs=10, mat="wood_oak", grp="winch")
    # Steep terracotta tiled gable cap
    b.gable_roof(2.4, 2.0, 1.45, x=0, y=0, z0=2.68, axis="x", overhang=0.32,
                 roof_mat="roof_terracotta", gable_mat="wood_oak", thick=0.16, grp="roof", with_timber_barge=False)
    # Side stone watering trough & spare bucket
    b.add_box(1.35, 0.58, 0.45, x=0, y=-1.65, z0=0.18, mat="stone_ashlar", grp="props")
    b.add_box(1.10, 0.38, 0.14, x=0, y=-1.65, z0=0.52, mat="water_pond", grp="props")
    b.add_cone(0.17, 0.22, 0.36, x=-1.45, y=-1.15, z0=0.18, segs=10, mat="wood_oak", grp="props")
    return b.build()


def build_live_sheepfold():
    b = ScultaBuilder("sheepfold", "Medieval Sheepfold, Shearing Shed & Wool Bales (e1_livestock, ~13.2m x 11.0m x 4.6m)")
    b.ground_pad(13.0, 10.8, 0.14, mat="grass_yard")
    b.add_box(7.2, 5.4, 0.06, x=1.5, y=-0.6, z0=0.14, mat="earth_path", grp="base")
    # Open-front thatched sheep shelter along +Y back
    b.add_box(7.4, 0.35, 2.25, x=-2.2, y=4.2, z0=0.14, mat="wood_oak", grp="shed")
    b.add_box(0.35, 3.6, 2.25, x=-5.8, y=2.5, z0=0.14, mat="wood_oak", grp="shed")
    b.add_inst(f"cyl(0.11, 2.25, segs=6, z0=0.14) | {b.m('wood_log')}",
               [(-5.8, 0.8, 0), (-3.4, 0.8, 0), (-1.0, 0.8, 0), (1.4, 0.8, 0), (1.4, 4.2, 0)], grp="shed", tag="sp")
    b.gable_roof(7.4, 3.6, 1.95, x=-2.2, y=2.5, z0=2.39, axis="x", overhang=0.45,
                 roof_mat="roof_thatch", gable_mat="wood_oak", thick=0.24, grp="roof")
    # Small wool storage hut on +X
    b.half_timber_story(3.6, 3.4, 2.35, x=4.1, y=2.6, z0=0.14, wall_mat="plaster_warm",
                        bays_x=2, bays_y=2, with_braces=False, with_mid_rail=False, grp="hut")
    b.gable_roof(3.6, 3.4, 1.75, x=4.1, y=2.6, z0=2.49, axis="y", overhang=0.35,
                 roof_mat="roof_thatch", gable_mat="plaster_warm", thick=0.22, grp="hut")
    b.medieval_door(4.1, 0.9, 0.14, face="-y", w=1.05, h=1.95, with_canopy=False)
    # Full perimeter wooden fence paddock with front gate opening
    b.fence_run(-6.1, -5.0, -1.2, -5.0, z0=0.14, h=0.95)
    b.fence_run(1.4, -5.0, 6.1, -5.0, z0=0.14, h=0.95)
    b.fence_run(-6.1, -5.0, -6.1, 4.6, z0=0.14, h=0.95)
    b.fence_run(6.1, -5.0, 6.1, 4.6, z0=0.14, h=0.95)
    # Hay manger + watering trough + white wool bales + 3 stylized static sheep!
    b.add_box(2.4, 0.65, 0.52, x=-2.4, y=-1.6, z0=0.14, mat="wood_oak", grp="props")
    b.add_box(2.1, 0.45, 0.25, x=-2.4, y=-1.6, z0=0.58, mat="wheat_gold", grp="props")
    b.add_inst(f"icosphere(0.45, subdiv=1) | scale(1.15, 0.95, 0.85) | {b.m('wool_white')}",
               [(3.8, -0.6, 0.52), (4.6, -0.7, 0.52), (4.2, -0.65, 1.15)], grp="props", tag="wb")
    for sx, sy, rotz in [(-3.6, -3.1, 25), (0.8, -2.6, -40), (2.4, -3.4, 70)]:
        b.add_box(0.85, 0.50, 0.50, x=sx, y=sy, z0=0.52, mat="wool_white", grp="sheep", rot=(0, 0, rotz))
        b.add_box(0.32, 0.28, 0.28, x=sx + 0.48 * math.cos(math.radians(rotz)), y=sy + 0.48 * math.sin(math.radians(rotz)),
                  z0=0.72, mat="hide_dark", grp="sheep", rot=(0, 0, rotz))
        b.add_box(0.68, 0.36, 0.42, x=sx, y=sy, z0=0.14, mat="hide_dark", grp="sheep", rot=(0, 0, rotz))
    b.haystack(-4.6, -0.5, 0.14, r=1.0, h=1.7)
    return b.build()


def build_live_cattle_barn():
    b = ScultaBuilder("cattle_barn", "Medieval Cattle Barn & Ox Paddock (e1_livestock / e1_plow, ~14.2m x 11.2m x 6.4m)")
    b.ground_pad(14.0, 11.0, 0.16, mat="grass_yard")
    b.add_box(11.6, 6.2, 0.06, x=0, y=-1.8, z0=0.16, mat="earth_mud", grp="base")
    # Heavy stone-base timber cattle barn with hayloft
    b.add_box(10.6, 4.4, 0.62, x=0, y=2.6, z0=0.16, mat="stone_ashlar", grp="barn")
    b.half_timber_story(10.3, 4.1, 2.65, x=0, y=2.6, z0=0.78, wall_mat="wood_oak",
                        timber_mat="timber_dark", bays_x=5, bays_y=2, grp="barn")
    b.gable_roof(10.3, 4.1, 2.75, x=0, y=2.6, z0=3.43, axis="x", overhang=0.52,
                 roof_mat="roof_shingle", gable_mat="wood_plank", thick=0.22, grp="roof")
    # Three open stall arches on -Y front
    for sx in (-3.2, 0.0, 3.2):
        b.add_box(1.9, 0.22, 2.35, x=sx, y=0.52, z0=0.16, mat="timber_dark", grp="barn")
    b.dormer(0, 1.35, 3.95, face="-y", w=1.6, d=1.5, h=1.15, roof_h=0.80, roof_mat="roof_shingle", wall_mat="wood_plank")
    # Heavy cattle paddock rails
    b.fence_run(-6.5, -5.0, -1.5, -5.0, z0=0.16, h=1.15)
    b.fence_run(1.5, -5.0, 6.5, -5.0, z0=0.16, h=1.15)
    b.fence_run(-6.5, -5.0, -6.5, 4.6, z0=0.16, h=1.15)
    b.fence_run(6.5, -5.0, 6.5, 4.6, z0=0.16, h=1.15)
    # Stone water trough + haystacks + 2 static oxen
    b.add_box(2.6, 0.78, 0.58, x=-3.6, y=-3.2, z0=0.16, mat="stone_ashlar", grp="props")
    b.add_box(2.3, 0.55, 0.16, x=-3.6, y=-3.2, z0=0.62, mat="water_pond", grp="props")
    b.haystack(4.8, -3.3, 0.16, r=1.15, h=1.95)
    for ox, oy, rz in [(-1.4, -2.4, -18), (2.2, -2.0, 145)]:
        b.add_box(1.65, 0.72, 0.78, x=ox, y=oy, z0=0.78, mat="hide_brown", grp="oxen", rot=(0, 0, rz))
        b.add_box(0.55, 0.48, 0.50, x=ox + 0.95 * math.cos(math.radians(rz)), y=oy + 0.95 * math.sin(math.radians(rz)),
                  z0=0.98, mat="hide_dark", grp="oxen", rot=(0, 0, rz))
        b.add_box(1.30, 0.56, 0.68, x=ox, y=oy, z0=0.16, mat="hide_dark", grp="oxen", rot=(0, 0, rz))
    return b.build()


def build_live_horse_stable():
    b = ScultaBuilder("stable", "Medieval Horse Stable & Training Paddock (e1_livestock, ~14.2m x 10.6m x 6.8m)")
    b.ground_pad(14.0, 10.4, 0.16, mat="earth_path")
    # Classic 3-stall stone-and-Fachwerk stable building with overhanging porch eaves
    b.add_box(10.8, 4.6, 2.55, x=0, y=2.2, z0=0.16, mat="stone_ashlar", grp="stable")
    b.half_timber_story(11.1, 4.9, 1.45, x=0, y=2.2, z0=2.71, wall_mat="plaster_cream",
                        bays_x=5, bays_y=2, with_braces=False, with_mid_rail=False, grp="stable")
    b.gable_roof(11.1, 4.9, 2.65, x=0, y=2.2, z0=4.16, axis="x", overhang=0.55,
                 roof_mat="roof_terracotta", gable_mat="plaster_cream", grp="roof")
    # Front timber colonnade porch over the 3 Dutch stable doors
    b.shed_roof(11.0, 1.8, 0.65, x=0, y=-1.0, z_low=2.45, slope_dir="-y", roof_mat="roof_terracotta", grp="porch", thick=0.16)
    b.add_inst(f"box(0.18, 0.18, 2.55, z0=0.16) | {b.m('timber_dark')}",
               [(-5.0, -1.75, 0), (-1.7, -1.75, 0), (1.7, -1.75, 0), (5.0, -1.75, 0)], grp="porch", tag="pp")
    for sx in (-3.3, 0.0, 3.3):
        b.add_box(1.55, 0.22, 2.25, x=sx, y=-0.12, z0=0.16, mat="timber_dark", grp="doors")
        b.add_box(1.30, 0.18, 1.25, x=sx, y=-0.18, z0=0.20, mat="wood_oak", grp="doors")
    b.dormer(0, 0.85, 4.45, face="-y", w=1.65, d=1.55, h=1.15, roof_h=0.82)
    # Paddock fence + hitching rail + water trough + static horses
    b.fence_run(-6.4, -4.8, -1.6, -4.8, z0=0.16, h=1.10)
    b.fence_run(1.6, -4.8, 6.4, -4.8, z0=0.16, h=1.10)
    b.fence_run(-6.4, -4.8, -6.4, 4.4, z0=0.16, h=1.10)
    b.fence_run(6.4, -4.8, 6.4, 4.4, z0=0.16, h=1.10)
    b.add_box(2.2, 0.65, 0.55, x=4.2, y=-3.2, z0=0.16, mat="wood_oak", grp="props")
    b.add_box(1.9, 0.45, 0.15, x=4.2, y=-3.2, z0=0.60, mat="water_pond", grp="props")
    b.haystack(-4.6, -3.4, 0.16, r=1.0, h=1.7)
    for hx, hy, rz in [(-1.8, -3.1, 15), (1.6, -2.9, -155)]:
        b.add_box(1.60, 0.58, 0.65, x=hx, y=hy, z0=0.92, mat="hide_brown", grp="horses", rot=(0, 0, rz))
        b.add_box(0.38, 0.34, 0.72, x=hx + 0.78 * math.cos(math.radians(rz)), y=hy + 0.78 * math.sin(math.radians(rz)),
                  z0=1.28, mat="hide_brown", grp="horses", rot=(0, -24, rz))
        b.add_box(1.30, 0.44, 0.82, x=hx, y=hy, z0=0.16, mat="hide_dark", grp="horses", rot=(0, 0, rz))
    return b.build()


PART1_SPECS = [
    {
        "id": "res_pioneer_tent_hut", "name": "拓荒者营帐木棚", "en": "Pioneer Tent Shelter",
        "category": "residential", "techIds": ["e1_build1"], "techLabel": "建造技术 I：木制建筑",
        "roleId": "r02_carpenter", "footprint": [7.4, 6.2], "dynamicHooks": ["pioneer_hut/fire_flame", "pioneer_hut/flags"],
        "desc": "拓荒开局首批定居营帐与木框柴棚，配有石圈篝火、原木座凳与补给木箱。",
        "builder": build_res_pioneer_tent_hut,
    },
    {
        "id": "res_thatch_cottage", "name": "1层拓荒茅草木屋", "en": "Pioneer Thatch Cottage",
        "category": "residential", "techIds": ["e1_build1"], "techLabel": "建造技术 I：木制建筑",
        "roleId": "r02_carpenter", "footprint": [9.4, 8.2], "dynamicHooks": ["cottage/chimney_top"],
        "desc": "参考《庄园领主》1级农舍：块石基座、灰泥木筋墙体、厚实茅草双坡顶、外置石烟囱与后院菜畦。",
        "builder": build_res_thatch_cottage,
    },
    {
        "id": "res_timber_burgage", "name": "2层半木构瓦顶镇屋", "en": "Fachwerk Burgage Townhouse",
        "category": "residential", "techIds": ["e1_build2"], "techLabel": "建造技术 II：石质砖瓦",
        "roleId": "r02_carpenter", "footprint": [10.2, 9.0], "dynamicHooks": ["burgage/chimney_top"],
        "desc": "中世纪城镇主力中密度住宅：石砌底层、悬挑托架二层 Fachwerk 露明木筋斜撑、陶橙坡顶与双老虎窗。",
        "builder": build_res_timber_burgage,
    },
    {
        "id": "res_merchant_house", "name": "3层富商石木大宅", "en": "Three-Story Merchant House",
        "category": "residential", "techIds": ["e1_build2"], "techLabel": "建造技术 II：石质砖瓦",
        "roleId": "r12_weaver", "footprint": [10.8, 9.6], "dynamicHooks": ["merchant/sign_swing", "merchant/chimney_top"],
        "desc": "老城核心商住三层逐级悬挑大宅，配转角六角凸窗小塔、临街蓝白遮阳篷与铁艺悬挑商号牌。",
        "builder": build_res_merchant_house,
    },
    {
        "id": "res_stone_manor_villa", "name": "乡绅石砌双翼宅邸", "en": "L-Shaped Noble Stone Villa",
        "category": "residential", "techIds": ["e1_build2"], "techLabel": "建造技术 II：石质砖瓦",
        "roleId": "r02_carpenter", "footprint": [14.0, 12.0], "dynamicHooks": ["manor_villa/chimney_top"],
        "desc": "双翼 L 形石木乡绅府邸，围合私家石墙庭院与拱形大门，体现二级石砖建筑最高居住品质。",
        "builder": build_res_stone_manor_villa,
    },
    {
        "id": "food_forager_hut", "name": "浆果采集小屋", "en": "Berry Forager Hut",
        "category": "food", "techIds": ["e1_berry"], "techLabel": "浆果采集",
        "roleId": "r01_gatherer", "footprint": [7.6, 6.6], "dynamicHooks": ["forager/entry"],
        "desc": "林缘拓荒采集小屋：茅草木屋配敞开分拣侧棚、盛满红浆果的编织篓与屋畔野生浆果灌木丛。",
        "builder": build_food_forager_hut,
    },
    {
        "id": "food_hunter_camp", "name": "猎人狩猎营地", "en": "Forest Hunter Camp",
        "category": "food", "techIds": ["e1_hunt"], "techLabel": "野猪狩猎与肉铺",
        "roleId": "r08_hunter", "footprint": [9.0, 7.8], "dynamicHooks": ["hunter/fire_flame", "hunter/chimney_top"],
        "desc": "森林狩猎木屋与鞣皮晒架、悬挂熏肉篝火三脚架、草垛箭靶，保障早期肉食与毛皮供给。",
        "builder": build_food_hunter_camp,
    },
    {
        "id": "food_butcher_shop", "name": "屠夫肉铺与熏肉房", "en": "Butcher & Smokehouse",
        "category": "food", "techIds": ["e1_hunt"], "techLabel": "野猪狩猎与肉铺",
        "roleId": "r08_hunter", "footprint": [10.0, 8.2], "dynamicHooks": ["butcher/chimney_top"],
        "desc": "临街红白遮阳篷肉铺与砖砌高烟囱熏肉塔一体建筑，配有切肉原木砧台与肉品挂架。",
        "builder": build_food_butcher_shop,
    },
    {
        "id": "food_fisherman_wharf", "name": "临水渔夫小屋与栈桥", "en": "Fisherman Wharf & Hut",
        "category": "food", "techIds": ["e1_fish"], "techLabel": "渔屋",
        "roleId": "r07_fisher", "footprint": [11.0, 8.8], "dynamicHooks": ["fisherman/boat", "fisherman/chimney_top"],
        "desc": "木桩架空伸入河湖水面的渔夫栈桥、木板渔屋、晾晒鱼网架、鱼桶与泊岸小木舟。",
        "builder": build_food_fisherman_wharf,
    },
    {
        "id": "food_farmhouse_barn", "name": "农庄谷仓与麦田棚", "en": "Farmhouse Barn",
        "category": "food", "techIds": ["e1_wheat", "e1_plow"], "techLabel": "小麦面包 / 牛耕耕地",
        "roleId": "r05_farmer", "footprint": [13.2, 10.4], "dynamicHooks": ["barn/barn_doors"],
        "desc": "宽大双开仓门的中世纪麦田谷仓，含干草阁楼吊梁、侧翼牛棚、金黄麦垛与铁犁农具。",
        "builder": build_food_farmhouse_barn,
    },
    {
        "id": "food_windmill", "name": "中世纪柱式风车磨坊", "en": "Medieval Smock Windmill",
        "category": "food", "techIds": ["e1_wheat"], "techLabel": "小麦、面粉与面包",
        "roleId": "r05_farmer", "footprint": [9.4, 9.4], "dynamicHooks": ["windmill/sails", "windmill/cap"],
        "desc": "《庄园领主/奠基》核心农业地标：八角石基、木廊塔身、四叶白帆大风车翼、后置尾舵轮与石磨面袋。",
        "builder": build_food_windmill,
    },
    {
        "id": "food_bakery_oven", "name": "公共石窑烘焙面包房", "en": "Communal Stone Bakery",
        "category": "food", "techIds": ["e1_wheat"], "techLabel": "小麦、面粉与面包",
        "roleId": "r06_baker", "footprint": [10.2, 8.2], "dynamicHooks": ["bakery/oven_fire", "bakery/chimney_top"],
        "desc": "半木构面包工坊与外凸大圆拱砖砌烤窑，窑口炭火余烬发光，门前设金黄面包展示木柜。",
        "builder": build_food_bakery_oven,
    },
    {
        "id": "food_brewery_malthouse", "name": "麦芽烘烤与酿酒坊", "en": "Malthouse & Brewery",
        "category": "food", "techIds": ["e1_ferment"], "techLabel": "小麦发酵与酒馆",
        "roleId": "r06_baker", "footprint": [12.0, 9.2], "dynamicHooks": ["brewery/kiln_vent"],
        "desc": "石木酿造长屋与高耸圆锥烘麦窑塔，院外置铜质糖化煮锅与成排重型橡木发酵酒桶。",
        "builder": build_food_brewery_malthouse,
    },
    {
        "id": "food_village_well", "name": "村口木顶石水井", "en": "Village Stone Well",
        "category": "food", "techIds": ["e1_stone_tool"], "techLabel": "石制工具（挖水井）",
        "roleId": "r01_gatherer", "footprint": [4.5, 4.5], "dynamicHooks": ["well/winch"],
        "desc": "石制工具附加解锁的聚落核心水源：块石圆井栏、手摇木辘轳吊桶、石砌饮水槽与橙瓦陡顶。",
        "builder": build_food_village_well,
    },
    {
        "id": "live_sheepfold", "name": "牧羊场与剪毛棚", "en": "Sheepfold & Wool Shed",
        "category": "livestock", "techIds": ["e1_livestock"], "techLabel": "畜牧业（牧羊）",
        "roleId": "r11_herder", "footprint": [13.0, 10.8], "dynamicHooks": ["sheepfold/sheep"],
        "desc": "木栏围合牧羊草场、茅草羊舍、羊毛仓库与成堆白羊毛包，内含风格化静态绵羊群。",
        "builder": build_live_sheepfold,
    },
    {
        "id": "live_cattle_barn", "name": "牧牛棚与耕牛畜栏", "en": "Cattle Barn & Ox Pen",
        "category": "livestock", "techIds": ["e1_livestock", "e1_plow"], "techLabel": "畜牧业 / 牛耕耕地",
        "roleId": "r11_herder", "footprint": [14.0, 11.0], "dynamicHooks": ["cattle_barn/oxen"],
        "desc": "重木构三跨敞开式牛棚、干草阁楼、石砌饮水槽与厚木围栏，饲养耕牛与肉牛。",
        "builder": build_live_cattle_barn,
    },
    {
        "id": "live_horse_stable", "name": "牧马场与石木马厩", "en": "Horse Stable & Paddock",
        "category": "livestock", "techIds": ["e1_livestock", "e1_cloth"], "techLabel": "畜牧业（牧马）",
        "roleId": "r13_coachman", "footprint": [14.0, 10.4], "dynamicHooks": ["stable/horses"],
        "desc": "三联半高马厩门长屋与遮雨挑檐廊、围栏训练场与挽马实体，支撑马车物流与骑兵。",
        "builder": build_live_horse_stable,
    },
]
