# -*- coding: utf-8 -*-
"""
res_assets_3eras.py — Complete 46-Asset 3-Era Resources & Products Library (Sculta 0.4.7)
Strictly Zero Plain Color Cubes — every single resource has realistic layered geometry, pallets/crates/hoops/traces!
  - Era 1 Medieval (15): wood, plank, charcoal, stone, clay, brick, iron_ore, iron_ingot, iron_tool, sand, glass, gold_bar, wheat, flour_bread, cloth_garment
  - Era 2 Industrial (14): coal, coke, steel_beam, steel_coil, cement, concrete, copper_ingot, copper_wire, gear, steam_motor, saltpeter_sulfur, gunpowder, lightbulb, fertilizer
  - Era 3 Modern (17): oil_barrel, ibc_tote, plastic_pellets, rubber_tire, asphalt_block, tnt_crate, medicine_box, silicon_wafer, pcb_board, microchip, lithium_battery, solar_panel, titanium_alloy, precision_cnc, appliance_box, uranium_rod, container_20ft
Standard Unit Footprint: ~1.1m-1.3m (fits seamlessly onto 1.48m conveyor belts & stacks cleanly in Era 1/2 depots!).
"""
import math
from sculta_mod_kit import ModernBuilder, f


def _pallet(b, w=1.24, d=1.16, h=0.14, mat="wood_plank"):
    """Detailed slatted wooden shipping pallet base."""
    for sy in (-d * 0.38, 0.0, d * 0.38):
        b.box(w, 0.14, h * 0.65, x=0, y=sy, z0=0, mat="wood_bark", grp="pallet")
    for k in range(5):
        sx = -w * 0.44 + k * (w * 0.88 / 4.0)
        b.box(0.18, d, h * 0.38, x=sx, y=0, z0=h * 0.65, mat=mat, grp="pallet")
    return h


# ==================== ERA 1: MEDIEVAL RESOURCES & PRODUCTS (15) ====================

def build_res_e1_wood():
    b = ModernBuilder("res_e1_wood", "Era 1 Bundled Timber Logs with Rope Straps")
    b.box(1.15, 0.14, 0.08, x=0, y=-0.42, z0=0, mat="wood_bark", grp="base")
    b.box(1.15, 0.14, 0.08, x=0, y=0.42, z0=0, mat="wood_bark", grp="base")
    # 6 stacked bark-wrapped logs with pale cut end-grain discs!
    log_pos = [(-0.36, 0.24), (0.0, 0.24), (0.36, 0.24), (-0.18, 0.54), (0.18, 0.54), (0.0, 0.82)]
    for lx, lz in log_pos:
        b.cyl(0.17, 1.32, x=lx, y=0, z0=lz, segs=10, axis="y", mat="wood_bark", grp="logs")
        b.cyl(0.14, 1.35, x=lx, y=0, z0=lz, segs=10, axis="y", mat="wood_cut", grp="logs")
    # Twin hemp rope binding collars
    for ry in (-0.38, 0.38):
        b.box(1.12, 0.08, 0.08, x=0, y=ry, z0=0.06, mat="burlap_tan", grp="ropes")
        b.box(0.08, 0.08, 0.64, x=-0.54, y=ry, z0=0.08, mat="burlap_tan", grp="ropes")
        b.box(0.08, 0.08, 0.64, x=0.54, y=ry, z0=0.08, mat="burlap_tan", grp="ropes")
    return b.build()


def build_res_e1_plank():
    b = ModernBuilder("res_e1_plank", "Era 1 Stacked Sawn Timber Planks with Stickers")
    z0 = _pallet(b, 1.28, 1.12, 0.12)
    for layer in range(4):
        lz = z0 + layer * 0.20
        for row in (-0.36, 0.0, 0.36):
            b.box(1.26, 0.30, 0.13, x=0, y=row, z0=lz, mat="wood_plank" if layer % 2 == 0 else "wood_cut", grp="planks")
        if layer < 3:
            for sx in (-0.42, 0.42):
                b.box(0.08, 1.06, 0.06, x=sx, y=0, z0=lz + 0.13, mat="wood_bark", grp="planks")
    return b.build()


def build_res_e1_charcoal():
    b = ModernBuilder("res_e1_charcoal", "Era 1 Woven Basket Overflowing with High-Heat Charcoal")
    # Woven cylindrical timber basket + iron/reed hoops
    b.cyl(0.56, 0.72, x=0, y=0, z0=0, segs=12, mat="burlap_tan", grp="basket")
    for hz in (0.14, 0.42, 0.66):
        b.pipe(0.60, 0.54, 0.07, x=0, y=0, z0=hz, segs=12, mat="wood_bark", grp="basket")
    # Heaped irregular black charcoal lumps mounded on top!
    pts = [(0, 0, 0.76), (-0.24, -0.18, 0.74), (0.25, -0.15, 0.74), (-0.18, 0.24, 0.74),
           (0.22, 0.22, 0.74), (0.05, -0.05, 0.94), (-0.12, 0.08, 0.88)]
    b.inst(f"box(0.28, 0.22, 0.22) | rot(22, 34, 18) | {b.m('charcoal')}", pts, grp="lumps", tag="ch")
    return b.build()


def build_res_e1_stone():
    b = ModernBuilder("res_e1_stone", "Era 1 Dressed Ashlar Cut Stone Blocks")
    z0 = _pallet(b, 1.24, 1.12, 0.12)
    blocks = [
        (-0.32, -0.26, z0, 0.56, 0.48, 0.34, "conc_light"),
        ( 0.32, -0.26, z0, 0.56, 0.48, 0.34, "conc_mid"),
        (-0.32,  0.26, z0, 0.56, 0.48, 0.34, "conc_mid"),
        ( 0.32,  0.26, z0, 0.56, 0.48, 0.34, "conc_light"),
        (-0.26,  0.00, z0 + 0.34, 0.52, 0.72, 0.32, "conc_light"),
        ( 0.30,  0.02, z0 + 0.34, 0.52, 0.70, 0.32, "conc_mid"),
    ]
    for x, y, z, w, d, h, m in blocks:
        b.box(w, d, h, x=x, y=y, z0=z, mat=m, grp="stones")
    return b.build()


def build_res_e1_clay():
    b = ModernBuilder("res_e1_clay", "Era 1 Timber Box Filled with Molded Red Clay")
    b.box(1.18, 1.18, 0.58, x=0, y=0, z0=0, mat="wood_plank", grp="crate")
    for sx in (-0.56, 0.56):
        for sy in (-0.56, 0.56):
            b.box(0.12, 0.12, 0.66, x=sx, y=sy, z0=0, mat="wood_bark", grp="crate")
    # Rich red-terracotta clay mound + molded clay bricks on top
    b.sphere(0.54, x=0, y=0, z=0.56, segs=12, rings=8, scale=(1.0, 1.0, 0.58), mat="clay_red", grp="clay")
    b.box(0.32, 0.18, 0.12, x=-0.22, y=-0.16, z0=0.80, mat="clay_red", grp="clay", rot=(0, 0, 18))
    b.box(0.32, 0.18, 0.12, x=0.22, y=0.14, z0=0.78, mat="clay_red", grp="clay", rot=(0, 0, -24))
    return b.build()


def build_res_e1_brick():
    b = ModernBuilder("res_e1_brick", "Era 1 Kiln-Fired Red Brick Pallet Stack")
    z0 = _pallet(b, 1.24, 1.16, 0.12)
    for layer in range(4):
        lz = z0 + layer * 0.16
        if layer % 2 == 0:
            pts = [(-0.36 + ix * 0.36, -0.34 + iy * 0.22, lz) for ix in range(3) for iy in range(4)]
            b.inst(f"box(0.32, 0.18, 0.14, z0=0) | {b.m('brick_red')}", pts, grp="bricks", tag="b1")
        else:
            pts = [(-0.34 + ix * 0.22, -0.36 + iy * 0.36, lz) for ix in range(4) for iy in range(3)]
            b.inst(f"box(0.18, 0.32, 0.14, z0=0) | {b.m('clay_red')}", pts, grp="bricks", tag="b2")
    return b.build()


def build_res_e1_iron_ore():
    b = ModernBuilder("res_e1_iron_ore", "Era 1 Timber Mine Hopper Crate of Raw Hematite Iron Ore")
    b.box(1.18, 1.18, 0.54, x=0, y=0, z0=0, mat="wood_bark", grp="crate")
    b.box(1.24, 1.24, 0.10, x=0, y=0, z0=0.46, mat="steel_dark", grp="crate")
    pts = [(0, 0, 0.62), (-0.28, -0.22, 0.58), (0.28, -0.20, 0.58), (-0.22, 0.26, 0.58),
           (0.24, 0.24, 0.58), (0.04, 0.02, 0.84)]
    b.inst(f"icosphere(0.28, subdiv=1) | scale(1.15, 0.9, 0.85) | {b.m('ore_iron')}", pts, grp="ore", tag="or")
    b.inst(f"icosphere(0.20, subdiv=1) | {b.m('conc_dark')}", [(-0.18, 0.0, 0.72), (0.20, -0.04, 0.72)], grp="ore", tag="rk")
    return b.build()


def build_res_e1_iron_ingot():
    b = ModernBuilder("res_e1_iron_ingot", "Era 1 Cross-Stacked Forged Iron Ingot Pyramid")
    z0 = _pallet(b, 1.20, 1.12, 0.12)
    # 3 layers of metallic trapezoidal forged iron bars
    for i in range(4):
        b.box(0.96, 0.20, 0.16, x=0, y=-0.36 + i * 0.24, z0=z0, mat="iron_ingot", grp="ingots")
    for i in range(3):
        b.box(0.20, 0.96, 0.16, x=-0.26 + i * 0.26, y=0, z0=z0 + 0.16, mat="steel_galv", grp="ingots")
    for i in range(2):
        b.box(0.92, 0.20, 0.16, x=0, y=-0.14 + i * 0.28, z0=z0 + 0.32, mat="iron_ingot", grp="ingots")
    return b.build()


def build_res_e1_iron_tool():
    b = ModernBuilder("res_e1_iron_tool", "Era 1 Open Blacksmith Tool Crate with Pickaxes & Hammers")
    b.box(1.16, 0.92, 0.52, x=0, y=0, z0=0, mat="wood_plank", grp="crate")
    b.box(1.22, 0.98, 0.08, x=0, y=0, z0=0.46, mat="steel_dark", grp="crate")
    # 3 protruding wooden handles topped with forged steel hammer & pickaxe heads!
    for tx, rotz in [(-0.34, 10), (0.0, -8), (0.34, 14)]:
        b.cyl(0.05, 0.88, x=tx, y=0, z0=0.22, segs=8, mat="wood_cut", grp="tools")
        b.box(0.42, 0.14, 0.14, x=tx, y=0, z0=0.98, mat="iron_ingot", grp="tools", rot=(0, 0, rotz))
    return b.build()


def build_res_e1_sand():
    b = ModernBuilder("res_e1_sand", "Era 1 Open Burlap Sacks of White Quartz Silica Sand")
    for sx, sy, h in [(-0.30, -0.18, 0.72), (0.28, -0.16, 0.68), (0.0, 0.26, 0.76)]:
        b.cyl(0.32, h, x=sx, y=sy, z0=0, segs=12, mat="burlap_tan", grp="sacks")
        b.pipe(0.34, 0.28, 0.12, x=sx, y=sy, z0=h - 0.08, segs=12, mat="wood_plank", grp="sacks")
        b.cone(0.30, 0.08, 0.26, x=sx, y=sy, z0=h - 0.04, segs=12, mat="sand_white", grp="sand")
    return b.build()


def build_res_e1_glass():
    b = ModernBuilder("res_e1_glass", "Era 1 A-Frame Timber Glazier Rack Holding Leaded Glass Panes")
    z0 = _pallet(b, 1.24, 1.12, 0.12)
    # Central A-frame timber rack
    for sy in (-0.42, 0.42):
        b.box(0.10, 0.10, 0.96, x=-0.16, y=sy, z0=z0, mat="wood_bark", grp="rack", rot=(0, 14, 0))
        b.box(0.10, 0.10, 0.96, x=0.16, y=sy, z0=z0, mat="wood_bark", grp="rack", rot=(0, -14, 0))
    b.box(0.14, 1.04, 0.10, x=0, y=0, z0=z0 + 0.94, mat="wood_bark", grp="rack")
    # Shimmering leaded glass window panes leaning against both sides of the A-frame!
    for s in (-1, 1):
        b.box(0.08, 0.92, 0.86, x=s * 0.28, y=0, z0=z0 + 0.04, mat="glass_curtain", grp="panes", rot=(0, s * -12, 0))
        b.box(0.10, 0.96, 0.08, x=s * 0.32, y=0, z0=z0 + 0.44, mat="steel_dark", grp="panes", rot=(0, s * -12, 0))
    return b.build()


def build_res_e1_gold_bar():
    b = ModernBuilder("res_e1_gold_bar", "Era 1 Iron-Banded Treasury Chest of Refined Gold Bullion")
    b.box(1.14, 0.82, 0.48, x=0, y=0, z0=0, mat="wood_bark", grp="chest")
    for sx in (-0.44, 0.0, 0.44):
        b.box(0.08, 0.86, 0.52, x=sx, y=0, z0=0, mat="steel_dark", grp="chest")
    # Gleaming pyramid of cast gold bullion bars inside open chest!
    for ix in (-0.28, 0.0, 0.28):
        for iy in (-0.18, 0.18):
            b.box(0.24, 0.28, 0.14, x=ix, y=iy, z0=0.46, mat="gold_bar", grp="gold")
    for ix in (-0.14, 0.14):
        b.box(0.24, 0.28, 0.14, x=ix, y=0, z0=0.60, mat="gold_bar", grp="gold")
    b.box(0.24, 0.28, 0.14, x=0, y=0, z0=0.74, mat="gold_bar", grp="gold")
    return b.build()


def build_res_e1_wheat():
    b = ModernBuilder("res_e1_wheat", "Era 1 Bound Golden Wheat Sheaves")
    for sx, sy in [(-0.28, -0.22), (0.28, -0.22), (0.0, 0.26)]:
        b.cone(0.32, 0.16, 0.46, x=sx, y=sy, z0=0, segs=10, mat="wheat_gold", grp="sheaves")
        b.cone(0.16, 0.34, 0.48, x=sx, y=sy, z0=0.44, segs=10, mat="wheat_gold", grp="sheaves")
        b.pipe(0.22, 0.14, 0.10, x=sx, y=sy, z0=0.42, segs=10, mat="wood_bark", grp="sheaves")
    return b.build()


def build_res_e1_flour_bread():
    b = ModernBuilder("res_e1_flour_bread", "Era 1 Flour Sacks & Wicker Baker's Basket of Loaves")
    # Tied white flour sack (-X) + Wicker bread basket filled with golden baked loaves (+X)
    b.cyl(0.34, 0.68, x=-0.30, y=0, z0=0, segs=12, mat="cloth_cream", grp="flour")
    b.cone(0.14, 0.28, 0.20, x=-0.30, y=0, z0=0.68, segs=10, mat="cloth_cream", grp="flour")
    b.pipe(0.18, 0.12, 0.08, x=-0.30, y=0, z0=0.66, segs=10, mat="wood_bark", grp="flour")
    b.box(0.68, 0.92, 0.36, x=0.30, y=0, z0=0, mat="burlap_tan", grp="basket")
    for ly in (-0.24, 0.0, 0.24):
        b.sphere(0.24, x=0.30, y=ly, z=0.42, segs=10, rings=8, scale=(1.15, 0.65, 0.68), mat="bread_crust", grp="bread")
    return b.build()


def build_res_e1_cloth_garment():
    b = ModernBuilder("res_e1_cloth_garment", "Era 1 Stacked Dyed Wool Cloth Bolts & Tailor Crate")
    z0 = _pallet(b, 1.20, 1.10, 0.12)
    bolts = [
        (-0.34, z0 + 0.18, "cloth_royal"),
        ( 0.00, z0 + 0.18, "cloth_blue"),
        ( 0.34, z0 + 0.18, "cloth_cream"),
        (-0.18, z0 + 0.48, "cloth_cream"),
        ( 0.18, z0 + 0.48, "cloth_royal"),
        ( 0.00, z0 + 0.78, "cloth_blue"),
    ]
    for bx, bz, bm in bolts:
        b.cyl(0.17, 1.06, x=bx, y=0, z0=bz, segs=12, axis="y", mat=bm, grp="cloth")
        b.cyl(0.06, 1.12, x=bx, y=0, z0=bz, segs=8, axis="y", mat="wood_cut", grp="cloth")
    return b.build()


# ==================== ERA 2: INDUSTRIAL RESOURCES & PRODUCTS (14) ====================

def build_res_e2_coal():
    b = ModernBuilder("res_e2_coal", "Era 2 Riveted Steel Coal Hopper Tub Filled with Bituminous Coal")
    b.box(1.18, 1.14, 0.56, x=0, y=0, z0=0, mat="steel_dark", grp="hopper")
    b.box(1.26, 1.22, 0.10, x=0, y=0, z0=0.50, mat="steel_slate", grp="hopper")
    pts = [(0, 0, 0.64), (-0.28, -0.20, 0.60), (0.26, -0.22, 0.60), (-0.22, 0.24, 0.60),
           (0.24, 0.22, 0.60), (0.02, 0.0, 0.86)]
    b.inst(f"box(0.32, 0.28, 0.26) | rot(26, 38, 14) | {b.m('charcoal')}", pts, grp="coal", tag="cl")
    return b.build()


def build_res_e2_coke():
    b = ModernBuilder("res_e2_coke", "Era 2 Steel Mesh Quench Cage of Porous Metallurgical Coke")
    b.box(1.16, 1.16, 0.52, x=0, y=0, z0=0, mat="steel_slate", grp="cage")
    for sx in (-0.54, 0.54):
        for sy in (-0.54, 0.54):
            b.box(0.10, 0.10, 0.72, x=sx, y=sy, z0=0, mat="safety_orange", grp="cage")
    pts = [(0, 0, 0.64), (-0.24, -0.22, 0.58), (0.26, -0.18, 0.58), (-0.20, 0.24, 0.58), (0.22, 0.22, 0.58), (0, 0.04, 0.84)]
    b.inst(f"icosphere(0.24, subdiv=1) | {b.m('conc_dark')}", pts, grp="coke", tag="ck")
    return b.build()


def build_res_e2_steel_beam():
    b = ModernBuilder("res_e2_steel_beam", "Era 2 Bundled Rolled Steel H-Beams with Straps")
    b.box(1.16, 0.14, 0.08, x=0, y=-0.42, z0=0, mat="wood_bark", grp="base")
    b.box(1.16, 0.14, 0.08, x=0, y=0.42, z0=0, mat="wood_bark", grp="base")
    # 4 Authentic I/H-profile structural steel beams stacked in 2x2 bundle!
    for bx in (-0.28, 0.28):
        for bz in (0.10, 0.46):
            b.box(0.42, 1.36, 0.07, x=bx, y=0, z0=bz, mat="steel_galv", grp="beams")
            b.box(0.42, 1.36, 0.07, x=bx, y=0, z0=bz + 0.26, mat="steel_galv", grp="beams")
            b.box(0.10, 1.36, 0.26, x=bx, y=0, z0=bz + 0.04, mat="steel_slate", grp="beams")
    for sy in (-0.36, 0.36):
        b.box(1.06, 0.07, 0.74, x=0, y=sy, z0=0.08, mat="safety_yellow", grp="straps")
    return b.build()


def build_res_e2_steel_coil():
    b = ModernBuilder("res_e2_steel_coil", "Era 2 Heavy Cold-Rolled Steel Sheet Coil on Cradle")
    b.box(1.12, 1.06, 0.16, x=0, y=0, z0=0, mat="wood_bark", grp="cradle")
    b.box(0.24, 1.04, 0.28, x=-0.38, y=0, z0=0.14, mat="wood_bark", grp="cradle")
    b.box(0.24, 1.04, 0.28, x=0.38, y=0, z0=0.14, mat="wood_bark", grp="cradle")
    # Giant gleaming metallic hollow rolled steel coil resting horizontally!
    b.pipe(0.54, 0.24, 0.88, x=0, y=0, z0=0.66, segs=18, mat="alu_silver", grp="coil", rot=(90, 0, 0))
    for sy in (-0.26, 0.26):
        b.pipe(0.56, 0.52, 0.06, x=0, y=sy, z0=0.66, segs=18, mat="steel_dark", grp="coil", rot=(90, 0, 0))
    return b.build()


def build_res_e2_cement():
    b = ModernBuilder("res_e2_cement", "Era 2 Palletized Portland Cement Kraft Paper Bags")
    z0 = _pallet(b, 1.24, 1.16, 0.12)
    for layer in range(4):
        lz = z0 + layer * 0.17
        for ix in (-0.32, 0.32):
            for iy in (-0.26, 0.26):
                b.box(0.56, 0.44, 0.15, x=ix, y=iy, z0=lz, mat="burlap_tan" if layer % 2 == 0 else "cardboard", grp="bags")
                b.box(0.28, 0.22, 0.16, x=ix, y=iy, z0=lz, mat="conc_light", grp="bags")
    return b.build()


def build_res_e2_concrete():
    b = ModernBuilder("res_e2_concrete", "Era 2 Precast Reinforced Concrete Slabs with Exposed Rebar")
    z0 = _pallet(b, 1.24, 1.16, 0.12)
    for layer in range(3):
        lz = z0 + layer * 0.24
        b.box(1.18, 1.06, 0.18, x=0, y=0, z0=lz, mat="conc_light", grp="slabs")
        # Protruding steel rebar ends along -X/+X!
        for sy in (-0.34, 0.0, 0.34):
            b.cyl(0.03, 1.38, x=0, y=sy, z0=lz + 0.09, segs=6, axis="x", mat="steel_dark", grp="rebar")
    return b.build()


def build_res_e2_copper_ingot():
    b = ModernBuilder("res_e2_copper_ingot", "Era 2 Cross-Stacked Electrolytic Copper Bullion Ingots")
    z0 = _pallet(b, 1.20, 1.12, 0.12)
    for i in range(4):
        b.box(0.96, 0.20, 0.16, x=0, y=-0.36 + i * 0.24, z0=z0, mat="copper_bus", grp="copper")
    for i in range(3):
        b.box(0.20, 0.96, 0.16, x=-0.26 + i * 0.26, y=0, z0=z0 + 0.16, mat="copper_bus", grp="copper")
    for i in range(2):
        b.box(0.92, 0.20, 0.16, x=0, y=-0.14 + i * 0.28, z0=z0 + 0.32, mat="copper_bus", grp="copper")
    return b.build()


def build_res_e2_copper_wire():
    b = ModernBuilder("res_e2_copper_wire", "Era 2 Heavy Wooden Spool Reel Wound with Copper Wire")
    b.box(1.16, 1.02, 0.12, x=0, y=0, z0=0, mat="wood_bark", grp="base")
    # Twin round wooden cable reel flanges + gleaming wound copper coil core!
    for sy in (-0.36, 0.36):
        b.cyl(0.54, 0.10, x=0, y=sy, z0=0.66, segs=16, axis="y", mat="wood_plank", grp="reel")
    b.cyl(0.44, 0.64, x=0, y=0, z0=0.66, segs=16, axis="y", mat="copper_bus", grp="wire")
    b.cyl(0.14, 0.92, x=0, y=0, z0=0.66, segs=10, axis="y", mat="steel_dark", grp="reel")
    return b.build()


def build_res_e2_gear():
    b = ModernBuilder("res_e2_gear", "Era 2 Precision Machined Steel Cogwheel Gear Assembly")
    z0 = _pallet(b, 1.18, 1.18, 0.12)
    # Main heavy toothed gear wheel resting on pallet + secondary vertical pinion!
    b.pipe(0.48, 0.26, 0.22, x=0, y=0, z0=z0, segs=16, mat="alu_silver", grp="gear")
    b.cyl(0.18, 0.34, x=0, y=0, z0=z0, segs=12, mat="copper_bus", grp="gear")
    for k in range(12):
        ang = k * 30.0
        rad = math.radians(ang)
        b.box(0.14, 0.10, 0.22, x=math.cos(rad) * 0.50, y=math.sin(rad) * 0.50, z0=z0, mat="steel_galv", grp="gear", rot=(0, 0, ang))
    # Smaller companion gear stacked offset atop
    b.pipe(0.32, 0.14, 0.18, x=0.14, y=-0.10, z0=z0 + 0.22, segs=12, mat="steel_slate", grp="gear")
    b.cyl(0.12, 0.26, x=0.14, y=-0.10, z0=z0 + 0.22, segs=10, mat="gold_bar", grp="gear")
    return b.build()


def build_res_e2_steam_motor():
    b = ModernBuilder("res_e2_steam_motor", "Era 2 Cast-Iron Steam Piston Motor & Flywheel Skid")
    z0 = _pallet(b, 1.24, 1.12, 0.12)
    b.box(0.86, 0.52, 0.44, x=-0.12, y=0, z0=z0, mat="steel_dark", grp="motor")
    b.cyl(0.24, 0.72, x=-0.12, y=0, z0=z0 + 0.46, segs=12, axis="x", mat="ind_green", grp="motor")
    b.cyl(0.14, 0.34, x=-0.32, y=0, z0=z0 + 0.66, segs=10, mat="copper_bus", grp="motor")
    # Iconic crimson cast-iron spoked flywheel at +X end!
    b.pipe(0.42, 0.32, 0.12, x=0.38, y=0, z0=z0 + 0.44, segs=16, mat="hazard_red", grp="flywheel", rot=(0, 90, 0))
    b.box(0.10, 0.74, 0.08, x=0.38, y=0, z0=z0 + 0.40, mat="hazard_red", grp="flywheel")
    b.box(0.10, 0.08, 0.74, x=0.38, y=0, z0=z0 + 0.07, mat="hazard_red", grp="flywheel")
    return b.build()


def build_res_e2_saltpeter_sulfur():
    b = ModernBuilder("res_e2_saltpeter_sulfur", "Era 2 Chemical Drums of Bright Yellow Sulfur & Saltpeter")
    z0 = _pallet(b, 1.18, 1.18, 0.12)
    for sx, sy, top_m in [(-0.28, -0.26, "sulfur_yel"), (0.28, -0.26, "sulfur_yel"), (0.0, 0.28, "sand_white")]:
        b.cyl(0.26, 0.72, x=sx, y=sy, z0=z0, segs=12, mat="steel_slate", grp="drums")
        b.pipe(0.28, 0.25, 0.10, x=sx, y=sy, z0=z0 + 0.32, segs=12, mat="safety_yellow", grp="drums")
        b.cone(0.24, 0.06, 0.20, x=sx, y=sy, z0=z0 + 0.70, segs=10, mat=top_m, grp="crystals")
    return b.build()


def build_res_e2_gunpowder():
    b = ModernBuilder("res_e2_gunpowder", "Era 2 Iron-Hooped Black Powder Kegs with Red Hazard Bands")
    z0 = _pallet(b, 1.18, 1.12, 0.12)
    for sx, sy in [(-0.28, -0.24), (0.28, -0.24), (0.0, 0.26)]:
        b.cyl(0.27, 0.72, x=sx, y=sy, z0=z0, segs=12, mat="wood_bark", grp="kegs")
        for hz in (0.14, 0.56):
            b.pipe(0.29, 0.26, 0.07, x=sx, y=sy, z0=z0 + hz, segs=12, mat="steel_dark", grp="kegs")
        b.pipe(0.29, 0.26, 0.14, x=sx, y=sy, z0=z0 + 0.30, segs=12, mat="hazard_red", grp="kegs")
    return b.build()


def build_res_e2_lightbulb():
    b = ModernBuilder("res_e2_lightbulb", "Era 2 Partitioned Wooden Crate of Glowing Incandescent Lightbulbs")
    b.box(1.16, 1.16, 0.36, x=0, y=0, z0=0, mat="wood_plank", grp="crate")
    # 4 glowing Edison incandescent glass bulbs with brass screw bases!
    for sx in (-0.28, 0.28):
        for sy in (-0.28, 0.28):
            b.cyl(0.12, 0.18, x=sx, y=sy, z0=0.34, segs=10, mat="gold_bar", grp="bulbs")
            b.sphere(0.22, x=sx, y=sy, z=0.66, segs=12, rings=8, scale=(0.92, 0.92, 1.18), mat="window_warm", grp="bulbs")
    return b.build()


def build_res_e2_fertilizer():
    b = ModernBuilder("res_e2_fertilizer", "Era 2 Green-Labeled Agricultural Fertilizer Sack Pallet")
    z0 = _pallet(b, 1.24, 1.16, 0.12)
    for layer in range(3):
        lz = z0 + layer * 0.20
        for ix in (-0.30, 0.30):
            for iy in (-0.26, 0.26):
                b.box(0.54, 0.44, 0.18, x=ix, y=iy, z0=lz, mat="cloth_cream", grp="bags")
                b.box(0.32, 0.26, 0.19, x=ix, y=iy, z0=lz, mat="ind_green", grp="bags")
    return b.build()


# ==================== ERA 1 WARGAME BACKFILL (1) ====================

def build_res_e1_weapons_armor():
    b = ModernBuilder("res_e1_weapons_armor", "Era 1 Medieval Forged Iron Weapons, Halberds, Shields & Plate Cuirass Rack (e1_smelt2)")
    z0 = _pallet(b, 1.32, 1.12, 0.12)
    # Heavy oak A-frame armory rack
    for sx in (-0.52, 0.52):
        b.box(0.10, 0.12, 1.06, x=sx, y=-0.18, z0=z0, mat="wood_bark", grp="rack", rot=(-8, 0, 0))
        b.box(0.10, 0.12, 1.06, x=sx, y=0.18, z0=z0, mat="wood_bark", grp="rack", rot=(8, 0, 0))
    for hz in (0.36, 0.78, 1.08):
        b.box(1.18, 0.08, 0.08, x=0, y=0, z0=z0 + hz, mat="wood_plank", grp="rack")
    # 3 Knightly Longswords + 2 Tall Polearm Halberds with steel blades & brass crossguards
    for kx in (-0.36, -0.14, 0.08):
        b.box(0.06, 0.025, 0.76, x=kx, y=-0.16, z0=z0 + 0.18, mat="alu_silver", grp="swords")
        b.cone(0.035, 0.005, 0.14, x=kx, y=-0.16, z0=z0 + 0.94, segs=4, mat="alu_silver", grp="swords", rotz=45)
        b.box(0.20, 0.04, 0.035, x=kx, y=-0.16, z0=z0 + 0.92, mat="gold_bar", grp="swords")
        b.cyl(0.024, 0.16, x=kx, y=-0.16, z0=z0 + 0.95, segs=8, mat="wood_bark", grp="swords")
        b.sphere(0.038, x=kx, y=-0.16, z=z0 + 1.12, segs=8, rings=6, mat="gold_bar", grp="swords")
    for hx in (0.28, 0.44):
        b.cyl(0.026, 1.38, x=hx, y=0.08, z0=z0, segs=8, mat="wood_cut", grp="halberds")
        b.box(0.18, 0.025, 0.24, x=hx - 0.06, y=0.08, z0=z0 + 1.10, mat="iron_ingot", grp="halberds")
        b.cone(0.032, 0.004, 0.22, x=hx, y=0.08, z0=z0 + 1.34, segs=6, mat="alu_silver", grp="halberds")
    # Forged Steel Breastplate Cuirass & Heraldic Heater Shield on +Y / -Y!
    b.cyl(0.22, 0.46, x=-0.22, y=0.26, z0=z0 + 0.38, segs=12, mat="iron_ingot", grp="armor")
    b.sphere(0.23, x=-0.22, y=0.26, z=z0 + 0.84, segs=12, rings=8, scale=(1.1, 0.75, 0.55), mat="alu_silver", grp="armor")
    b.sphere(0.14, x=-0.22, y=0.26, z=z0 + 1.06, segs=10, rings=8, mat="iron_ingot", grp="helmet")
    b.box(0.42, 0.06, 0.54, x=0.34, y=-0.28, z0=z0 + 0.22, mat="cloth_royal", grp="shield", rot=(10, 0, 0))
    b.box(0.46, 0.04, 0.58, x=0.34, y=-0.27, z0=z0 + 0.20, mat="gold_bar", grp="shield", rot=(10, 0, 0))
    b.sphere(0.08, x=0.34, y=-0.32, z=z0 + 0.48, segs=10, rings=6, mat="alu_silver", grp="shield")
    return b.build()


# ==================== ERA 3: PHOTO-REFERENCED HIGH-DETAIL MODERN PRODUCTS (25) ====================

def build_res_e3_oil_barrel():
    b = ModernBuilder("res_e3_oil_barrel", "Photo-Ref 200L Ribbed Steel Oil/Chemical Drums on Strapped Euro Pallet")
    z0 = _pallet(b, 1.24, 1.24, 0.14, mat="ind_blue")
    cfgs = [
        (-0.30, -0.30, "steel_dark", "safety_yellow"),
        ( 0.30, -0.30, "ind_blue",   "clean_white"),
        (-0.30,  0.30, "safety_yellow", "steel_dark"),
        ( 0.30,  0.30, "hazard_red", "clean_white"),
    ]
    for sx, sy, m_body, m_band in cfgs:
        # Main 200L steel cylinder + painted hazard middle band + top/bottom rolled chime rims + twin stamped rolling hoops!
        b.cyl(0.265, 0.86, x=sx, y=sy, z0=z0, segs=20, mat=m_body, grp="drums")
        b.cyl(0.267, 0.26, x=sx, y=sy, z0=z0 + 0.30, segs=20, mat=m_band, grp="drums")
        for hz in (0.01, 0.28, 0.57, 0.83):
            b.pipe(0.282, 0.258, 0.032, x=sx, y=sy, z0=z0 + hz, segs=20, mat="alu_silver" if hz in (0.01, 0.83) else m_body, grp="hoops")
        # Recessed top head + 2-inch fill bung & 3/4-inch vent bung!
        b.cyl(0.245, 0.02, x=sx, y=sy, z0=z0 + 0.85, segs=16, mat="steel_slate", grp="tops")
        b.cyl(0.038, 0.045, x=sx - 0.12, y=sy, z0=z0 + 0.86, segs=10, mat="alu_silver", grp="bungs")
        b.cyl(0.022, 0.040, x=sx + 0.13, y=sy, z0=z0 + 0.86, segs=8, mat="gold_bar", grp="bungs")
    # Horizontal steel securing strap wrapping all 4 drums!
    b.box(1.18, 1.18, 0.04, x=0, y=0, z0=z0 + 0.44, mat="steel_galv", grp="straps")
    return b.build()


def build_res_e3_ibc_tote():
    b = ModernBuilder("res_e3_ibc_tote", "Photo-Ref 1000L Tubular Galvanized Cage IBC Tote with Sight Fluid & Butterfly Valve")
    # Galvanized steel 4-way forklift skid pallet base
    b.box(1.20, 1.02, 0.05, x=0, y=0, z0=0.10, mat="steel_galv", grp="skid")
    for sx in (-0.52, 0.0, 0.52):
        for sy in (-0.44, 0.0, 0.44):
            b.box(0.14, 0.14, 0.10, x=sx, y=sy, z0=0, mat="steel_dark", grp="skid")
    z0 = 0.15
    # Inner translucent blow-molded HDPE bottle + visible purple acid liquid core (75% fill level!)
    b.box(1.06, 0.90, 0.88, x=0, y=0, z0=z0 + 0.02, mat="glass_sight", grp="bottle")
    b.box(0.99, 0.83, 0.66, x=0, y=0, z0=z0 + 0.04, mat="fl_acid", grp="fluid")
    # Welded tubular galvanized steel mesh cage (6 vertical x 4 horizontal rings!)
    v_bars_y = [(sx, sy, z0) for sx in (-0.50, -0.30, -0.10, 0.10, 0.30, 0.50) for sy in (-0.47, 0.47)]
    b.inst(f"cyl(0.014, 0.92, segs=8, z0=0) | {b.m('alu_silver')}", v_bars_y, grp="cage", tag="cv1")
    v_bars_x = [(sx, sy, z0) for sy in (-0.36, -0.12, 0.12, 0.36) for sx in (-0.55, 0.55)]
    b.inst(f"cyl(0.014, 0.92, segs=8, z0=0) | {b.m('alu_silver')}", v_bars_x, grp="cage", tag="cv2")
    for hz in (0.18, 0.40, 0.64, 0.88):
        for sy in (-0.47, 0.47):
            b.cyl(0.015, 1.12, x=0, y=sy, z0=z0 + hz, segs=8, axis="x", mat="alu_silver", grp="cage")
        for sx in (-0.55, 0.55):
            b.cyl(0.015, 0.96, x=sx, y=0, z0=z0 + hz, segs=8, axis="y", mat="alu_silver", grp="cage")
    # Top tie-bars + Red 150mm screw fill cap with breather vent + Front GHS placard plate + Bottom S60 butterfly drain valve!
    for sx in (-0.28, 0.28):
        b.cyl(0.016, 0.96, x=sx, y=0, z0=z0 + 0.92, segs=8, axis="y", mat="alu_silver", grp="cage")
    b.cyl(0.13, 0.08, x=0, y=0, z0=z0 + 0.90, segs=14, mat="hazard_red", grp="cap")
    b.cyl(0.035, 0.05, x=0, y=0, z0=z0 + 0.98, segs=8, mat="clean_white", grp="cap")
    b.box(0.38, 0.02, 0.28, x=0, y=-0.49, z0=z0 + 0.52, mat="clean_white", grp="placard")
    b.box(0.14, 0.025, 0.14, x=-0.08, y=-0.495, z0=z0 + 0.58, mat="hazard_red", grp="placard", rot=(0, 45, 0))
    # Recessed S60x6 butterfly discharge valve at bottom front
    b.box(0.22, 0.12, 0.16, x=0, y=-0.44, z0=z0 + 0.01, mat="steel_dark", grp="valve")
    b.cyl(0.055, 0.18, x=0, y=-0.52, z0=z0 + 0.08, segs=12, axis="y", mat="clean_white", grp="valve")
    b.cyl(0.062, 0.05, x=0, y=-0.61, z0=z0 + 0.08, segs=12, axis="y", mat="ind_blue", grp="valve")
    b.box(0.16, 0.03, 0.04, x=0, y=-0.54, z0=z0 + 0.15, mat="safety_yellow", grp="valve")
    return b.build()


def build_res_e3_plastic_pellets():
    b = ModernBuilder("res_e3_plastic_pellets", "Photo-Ref FIBC Jumbo Bulk Ton-Bag & Acrylic Sampling Hopper of Virgin PE Pellets")
    z0 = _pallet(b, 1.26, 1.16, 0.14, mat="ind_blue")
    # Bulging woven polypropylene FIBC Jumbo Ton-Bag (-X) with 4 corner lifting loops & top fill spout!
    b.sphere(0.42, x=-0.26, y=0, z=z0 + 0.42, segs=16, rings=12, scale=(0.92, 0.96, 1.05), mat="clean_white", grp="fibc_bag")
    b.box(0.62, 0.68, 0.64, x=-0.26, y=0, z0=z0 + 0.04, mat="clean_white", grp="fibc_bag")
    for sx in (-0.54, 0.02):
        for sy in (-0.32, 0.32):
            b.box(0.05, 0.05, 0.86, x=sx, y=sy, z0=z0 + 0.04, mat="ind_blue", grp="loops")
            b.pipe(0.07, 0.045, 0.05, x=sx, y=sy, z0=z0 + 0.92, segs=10, mat="safety_yellow", grp="loops", rot=(90, 0, 0))
    b.cyl(0.13, 0.18, x=-0.26, y=0, z0=z0 + 0.82, segs=12, mat="clean_white", grp="spout")
    b.pipe(0.14, 0.11, 0.04, x=-0.26, y=0, z0=z0 + 0.92, segs=12, mat="ind_blue", grp="spout")
    # Stainless-frame Transparent Acrylic Pellet Inspection Hopper (+X) showing gleaming white polymer granules inside!
    b.cone(0.12, 0.28, 0.26, x=0.34, y=0, z0=z0 + 0.14, segs=12, mat="alu_silver", grp="hopper")
    b.cyl(0.28, 0.46, x=0.34, y=0, z0=z0 + 0.40, segs=14, mat="glass_sight", grp="hopper")
    b.cyl(0.25, 0.34, x=0.34, y=0, z0=z0 + 0.41, segs=14, mat="clean_white", grp="pellets")
    b.cone(0.24, 0.04, 0.12, x=0.34, y=0, z0=z0 + 0.75, segs=12, mat="clean_white", grp="pellets")
    for ang in (0, 90, 180, 270):
        rad = math.radians(ang)
        b.cyl(0.022, 0.86, x=0.34 + math.cos(rad) * 0.27, y=math.sin(rad) * 0.27, z0=z0, segs=6, mat="steel_galv", grp="hopper")
    return b.build()


def build_res_e3_rubber_tire():
    b = ModernBuilder("res_e3_rubber_tire", "Photo-Ref Off-Road Radial Heavy Equipment Tires with Chevron Treads & Bolted Alloy Rims")
    z0 = _pallet(b, 1.24, 1.24, 0.14, mat="steel_slate")
    # Two horizontal stacked heavy tires (-X) + one upright display tire (+X) showing deep chevron lugs & 10-lug yellow wheel hub!
    for idx_t, (tx, ty, tz, upright) in enumerate([(-0.22, 0, z0, False), (-0.22, 0, z0 + 0.30, False), (0.36, 0, z0 + 0.46, True)]):
        if not upright:
            b.pipe(0.42, 0.22, 0.28, x=tx, y=ty, z0=tz, segs=20, mat="rubber_belt", grp="tires")
            b.cyl(0.23, 0.24, x=tx, y=ty, z0=tz + 0.02, segs=16, mat="safety_yellow", grp="rims")
            b.cyl(0.11, 0.27, x=tx, y=ty, z0=tz + 0.01, segs=12, mat="steel_dark", grp="rims")
            for k in range(16):
                ang = k * 22.5
                rad = math.radians(ang)
                b.box(0.07, 0.05, 0.26, x=tx + math.cos(rad) * 0.43, y=ty + math.sin(rad) * 0.43, z0=tz + 0.01,
                      mat="charcoal", grp="treads", rot=(0, 0, ang + 20))
        else:
            b.pipe(0.44, 0.23, 0.28, x=tx, y=ty, z0=tz, segs=20, mat="rubber_belt", grp="tires", rot=(0, 90, 0))
            b.cyl(0.24, 0.22, x=tx, y=ty, z0=tz, segs=16, axis="x", mat="safety_yellow", grp="rims")
            b.cyl(0.12, 0.26, x=tx, y=ty, z0=tz, segs=12, axis="x", mat="steel_dark", grp="rims")
            for k in range(10):
                ang = k * math.pi / 5.0
                b.cyl(0.018, 0.25, x=tx, y=ty + math.cos(ang) * 0.17, z0=tz + math.sin(ang) * 0.17, segs=6, axis="x", mat="alu_silver", grp="bolts")
            for k in range(16):
                ang = k * math.pi / 8.0
                b.box(0.26, 0.07, 0.05, x=tx, y=ty + math.cos(ang) * 0.45, z0=tz + math.sin(ang) * 0.45 - 0.025,
                      mat="charcoal", grp="treads", rot=(math.degrees(ang), 0, 0))
    return b.build()


def build_res_e3_asphalt_block():
    b = ModernBuilder("res_e3_asphalt_block", "Photo-Ref Heated Thermal-Jacketed Bitumen ISO Tank Skid & Hot-Mix Hopper")
    z0 = _pallet(b, 1.32, 1.16, 0.12, mat="steel_dark")
    # ISO Steel Tank Container Frame + Stainless Cladded Heated Bitumen Cylinder
    for sx in (-0.60, 0.60):
        for sy in (-0.52, 0.52):
            b.box(0.06, 0.06, 0.84, x=sx, y=sy, z0=z0, mat="safety_orange", grp="frame")
    for hz in (0.02, 0.80):
        b.box(1.26, 1.10, 0.05, x=0, y=0, z0=z0 + hz, mat="safety_orange", grp="frame")
    b.cyl(0.42, 1.14, x=0, y=0, z0=z0 + 0.45, segs=20, axis="x", mat="steel_slate", grp="tank")
    for hx in (-0.36, 0.0, 0.36):
        b.pipe(0.44, 0.415, 0.06, x=hx, y=0, z0=z0 + 0.45, segs=20, mat="alu_silver", grp="bands", rot=(0, 90, 0))
    # Top Manway Dome, Steam Heating Coil Stubs, Ladder & Glossy Black Bitumen Sample Trough!
    b.cyl(0.14, 0.12, x=0, y=0, z0=z0 + 0.84, segs=12, mat="steel_dark", grp="manway")
    b.cyl(0.17, 0.03, x=0, y=0, z0=z0 + 0.95, segs=12, mat="safety_yellow", grp="manway")
    for rz in (0.25, 0.45, 0.65):
        b.box(0.24, 0.03, 0.03, x=-0.34, y=-0.53, z0=z0 + rz, mat="alu_silver", grp="ladder")
    b.cyl(0.06, 0.18, x=0.58, y=0, z0=z0 + 0.24, segs=10, axis="x", mat="fl_heavy", grp="valve")
    b.box(0.18, 0.03, 0.18, x=0, y=-0.45, z0=z0 + 0.42, mat="hazard_red", grp="placard", rot=(0, 45, 0))
    return b.build()


def build_res_e3_tnt_crate():
    b = ModernBuilder("res_e3_tnt_crate", "Photo-Ref Open Military-Spec Reinforced TNT Explosives Crate Exposing Dynamite Sticks & Blasting Caps")
    z0 = _pallet(b, 1.26, 1.06, 0.12, mat="wood_bark")
    # Heavy ribbed military olive-drab crate with black steel corner brackets, spring latches & side handles!
    b.box(1.16, 0.86, 0.46, x=0, y=0.04, z0=z0, mat="mil_olive", grp="crate")
    for kx in (-0.44, -0.22, 0.0, 0.22, 0.44):
        b.box(0.05, 0.90, 0.44, x=kx, y=0.04, z0=z0 + 0.01, mat="mil_forest", grp="ribs")
    corners = [(sx, sy, sz) for sx in (-0.57, 0.57) for sy in (-0.38, 0.46) for sz in (z0, z0 + 0.36)]
    b.inst(f"box(0.10, 0.10, 0.10, z0=0) | {b.m('steel_dark')}", corners, grp="corners", tag="tc")
    for lx in (-0.32, 0.32):
        b.box(0.08, 0.04, 0.16, x=lx, y=-0.41, z0=z0 + 0.26, mat="alu_silver", grp="latches")
    # Tilted open lid leaning back (+Y) with orange GHS 1.1D explosive diamond placard!
    b.box(1.18, 0.86, 0.08, x=0, y=0.52, z0=z0 + 0.62, mat="mil_olive", grp="lid", rot=(-58, 0, 0))
    b.box(0.32, 0.03, 0.32, x=0, y=-0.41, z0=z0 + 0.10, mat="safety_orange", grp="placard", rot=(0, 45, 0))
    # Inside open crate: 12 bundled yellow-ochre waxed TNT/dynamite sticks + brass detonator rack + red firing wire coil!
    sticks = [(-0.34 + ix * 0.14, -0.16 + iy * 0.34, z0 + 0.42) for ix in range(4) for iy in range(2)]
    b.inst(f'cyl(0.058, 0.30, segs=12, axis="y") | {b.m("safety_yellow")}', sticks, grp="tnt_sticks", tag="ts")
    bands = [(-0.34 + ix * 0.14, -0.16 + iy * 0.34, z0 + 0.42) for ix in range(4) for iy in range(2)]
    b.inst(f'cyl(0.061, 0.06, segs=12, axis="y") | {b.m("hazard_red")}', bands, grp="tnt_sticks", tag="tb")
    # Partitioned foam tray on +X holding 6 gleaming brass blasting caps!
    b.box(0.32, 0.72, 0.08, x=0.36, y=0.04, z0=z0 + 0.40, mat="steel_dark", grp="caps_tray")
    caps = [(0.30 + ix * 0.12, -0.20 + iy * 0.22, z0 + 0.46) for ix in range(2) for iy in range(3)]
    b.inst(f"cyl(0.026, 0.16, segs=10, z0=0) | {b.m('brass_shell')}", caps, grp="caps_tray", tag="bc")
    return b.build()


def build_res_e3_medicine_box():
    b = ModernBuilder("res_e3_medicine_box", "Photo-Ref Active Digital Cold-Chain Vaccine & Antibiotic Chiller Container with Glass Vials")
    z0 = _pallet(b, 1.22, 1.04, 0.12, mat="clean_blue")
    # Molded medical white-and-cobalt insulated active cryo-cooler shell + cooling louver unit (-X)
    b.box(1.12, 0.84, 0.54, x=0, y=0.02, z0=z0, mat="clean_white", grp="cooler")
    b.box(1.16, 0.88, 0.10, x=0, y=0.02, z0=z0, mat="clean_blue", grp="cooler")
    # Embedded Digital LCD Temperature Controller (-40°C cyan readout) & compressor grilles on front (-Y)!
    b.box(0.36, 0.04, 0.22, x=-0.28, y=-0.41, z0=z0 + 0.22, mat="steel_dark", grp="controller")
    b.box(0.24, 0.05, 0.11, x=-0.28, y=-0.415, z0=z0 + 0.28, mat="led_cyan", grp="controller")
    for gz in (0.16, 0.22, 0.28, 0.34):
        b.box(0.34, 0.04, 0.03, x=0.26, y=-0.41, z0=z0 + gz, mat="steel_slate", grp="louvers")
    # Crisp 3D medical red cross emblem on side/lid + hinged open top lid exposing 15 glass antibiotic vials in blue cryo-rack!
    b.box(1.14, 0.84, 0.10, x=0, y=0.46, z0=z0 + 0.68, mat="clean_blue", grp="lid", rot=(-52, 0, 0))
    b.box(0.28, 0.03, 0.08, x=0, y=-0.41, z0=z0 + 0.40, mat="hazard_red", grp="cross")
    b.box(0.08, 0.03, 0.24, x=0, y=-0.41, z0=z0 + 0.32, mat="hazard_red", grp="cross")
    b.box(0.98, 0.70, 0.06, x=0, y=0.02, z0=z0 + 0.48, mat="ind_blue", grp="cryo_rack")
    vials = [(-0.36 + ix * 0.18, -0.20 + iy * 0.20, z0 + 0.54) for ix in range(5) for iy in range(3)]
    b.inst(f"cyl(0.048, 0.16, segs=12, z0=0) | {b.m('glass_sight')}", vials, grp="vials", tag="vl")
    vial_fluid = [(p[0], p[1], p[2] + 0.01) for p in vials]
    b.inst(f"cyl(0.038, 0.10, segs=10, z0=0) | {b.m('fl_water')}", vial_fluid, grp="vials", tag="vf")
    vial_caps = [(p[0], p[1], p[2] + 0.16) for p in vials]
    b.inst(f"cyl(0.032, 0.035, segs=10, z0=0) | {b.m('alu_silver')}", vial_caps, grp="vials", tag="vc")
    return b.build()


def build_res_e3_silicon_wafer():
    b = ModernBuilder("res_e3_silicon_wafer", "Photo-Ref 300mm Semiconductor Cleanroom FOUP Pod with AMHS Overhead Flange & 8 Iridescent Wafers")
    # Authentic kinematic 3-pin coupling baseplate + dark translucent polycarbonate curved FOUP shell!
    b.box(1.16, 1.08, 0.10, x=0, y=0, z0=0, mat="steel_dark", grp="kinematic_base")
    for kx, ky in [(-0.38, -0.36), (0.38, -0.36), (0.0, 0.40)]:
        b.cyl(0.05, 0.04, x=kx, y=ky, z0=0.10, segs=10, mat="alu_silver", grp="kinematic_base")
    # Curved rear shell + transparent front inspection aperture + side comb wafer slots!
    b.cyl(0.52, 0.86, x=0, y=0.06, z0=0.10, segs=20, mat="glass_sight", grp="shell")
    b.box(1.06, 0.12, 0.86, x=0, y=0.48, z0=0.10, mat="poly_foup", grp="shell")
    for sx in (-0.52, 0.52):
        b.box(0.08, 0.76, 0.86, x=sx, y=0.04, z0=0.10, mat="clean_white", grp="shell")
        # Ergonomic side manual handles
        b.tube([(sx + (0.04 if sx > 0 else -0.04), -0.16, 0.42),
                (sx + (0.12 if sx > 0 else -0.12), -0.16, 0.42),
                (sx + (0.12 if sx > 0 else -0.12),  0.18, 0.42),
                (sx + (0.04 if sx > 0 else -0.04),  0.18, 0.42)], r=0.026, mat="clean_blue", grp="handles")
    # Top plate + Iconic AMHS OHT (Overhead Hoist Transport) Robotic Mushroom Grab Flange!
    b.box(1.08, 0.94, 0.08, x=0, y=0.04, z0=0.96, mat="clean_white", grp="top")
    b.cyl(0.09, 0.12, x=0, y=0.04, z0=1.04, segs=12, mat="steel_slate", grp="oht_flange")
    b.box(0.32, 0.32, 0.05, x=0, y=0.04, z0=1.15, mat="alu_silver", grp="oht_flange")
    b.box(0.26, 0.06, 0.05, x=0, y=-0.42, z0=0.99, mat="led_cyan", grp="status_led")
    # 8 Shimmering 300mm Monocrystalline Silicon Wafers with lithography die-grid crossbars & side comb teeth!
    for k in range(8):
        wz = 0.18 + k * 0.095
        b.cyl(0.45, 0.022, x=0, y=0.02, z0=wz, segs=24, mat="wafer_irid", grp="wafers")
        b.pipe(0.455, 0.435, 0.024, x=0, y=0.02, z0=wz, segs=24, mat="alu_silver", grp="wafers")
        for sx in (-0.46, 0.46):
            b.box(0.08, 0.56, 0.025, x=sx, y=0.02, z0=wz - 0.01, mat="clean_blue", grp="combs")
    # Lowered/offset front latch door with dual robotic latch keyholes (-Y)
    b.box(0.96, 0.06, 0.22, x=0, y=-0.48, z0=0.06, mat="clean_white", grp="door")
    for lx in (-0.26, 0.26):
        b.cyl(0.035, 0.08, x=lx, y=-0.48, z0=0.17, segs=10, axis="y", mat="alu_silver", grp="door")
    return b.build()


def build_res_e3_pcb_board():
    b = ModernBuilder("res_e3_pcb_board", "Photo-Ref Multi-Layer GPU/Motherboard Gold-Finger PCB with BGA Die, VRM Chokes, Caps & Heatpipe Fin-Stack")
    # ESD anti-static ribbed carrier tray
    b.box(1.30, 1.06, 0.08, x=0, y=0, z0=0, mat="steel_dark", grp="tray")
    for sx in (-0.61, 0.61):
        b.box(0.06, 1.06, 0.14, x=sx, y=0, z0=0, mat="charcoal", grp="tray")
    # High-density Emerald Green 8-layer PCB board + Stainless PCIe Dual-Slot I/O Bracket (-X)!
    b.box(1.14, 0.84, 0.045, x=0.02, y=0.04, z0=0.08, mat="pcb_green", grp="pcb")
    b.box(0.04, 0.92, 0.28, x=-0.56, y=0.02, z0=0.06, mat="alu_silver", grp="io_bracket")
    for py in (-0.22, 0.0, 0.22):
        b.box(0.07, 0.12, 0.06, x=-0.56, y=py, z0=0.16, mat="steel_dark", grp="io_ports")
        b.box(0.08, 0.09, 0.03, x=-0.56, y=py, z0=0.175, mat="gold_bar", grp="io_ports")
    # PCIe x16 Edge-Connector Tab + 18 Individual Plated Gold Fingers with Key Notch (-Y)!
    b.box(0.76, 0.12, 0.04, x=0.06, y=-0.42, z0=0.08, mat="pcb_green", grp="pcie_tab")
    fingers = [(-0.28 + i * 0.038, -0.44, 0.12) for i in range(18) if i != 4]
    b.inst(f"box(0.024, 0.08, 0.012, z0=0) | {b.m('gold_bar')}", fingers, grp="gold_fingers", tag="gf")
    # Central Mirror BGA GPU Silicon Die + Aluminum Retention Frame + Surrounding 8 GDDR/HBM Memory Chips!
    b.box(0.34, 0.34, 0.03, x=-0.06, y=0.08, z0=0.125, mat="alu_silver", grp="gpu_core")
    b.box(0.22, 0.22, 0.045, x=-0.06, y=0.08, z0=0.14, mat="wafer_irid", grp="gpu_core")
    vram_pts = [
        (-0.28, -0.02, 0.125), (-0.28, 0.18, 0.125),
        ( 0.16, -0.02, 0.125), ( 0.16, 0.18, 0.125),
        (-0.15,  0.30, 0.125), ( 0.03, 0.30, 0.125),
    ]
    b.inst(f"box(0.11, 0.14, 0.035, z0=0) | {b.m('pcb_black')}", vram_pts, grp="vram", tag="vr")
    # 6-Phase VRM Power Inductors (Chokes) + 6 Solid Polymer Aluminum Capacitors + 16-Pin High-Power Connector!
    chokes = [(0.34, -0.22 + i * 0.11, 0.125) for i in range(6)]
    b.inst(f"box(0.085, 0.085, 0.075, z0=0) | {b.m('steel_slate')}", chokes, grp="vrm", tag="ck")
    caps = [(0.46, -0.22 + i * 0.11, 0.125) for i in range(6)]
    b.inst(f"cyl(0.036, 0.095, segs=10, z0=0) | {b.m('alu_silver')}", caps, grp="caps", tag="cp")
    b.box(0.16, 0.09, 0.09, x=0.46, y=0.41, z0=0.125, mat="pcb_black", grp="pwr_plug")
    # Twin Copper Heatpipes + Aluminum Fin-Stack Heatsink Module on Left VRM bank!
    fins = [(-0.46 + i * 0.032, -0.18, 0.125) for i in range(5)]
    b.inst(f"box(0.014, 0.32, 0.16, z0=0) | {b.m('nickel_fin')}", fins, grp="heatsink", tag="fn")
    for hy in (-0.12, -0.22):
        b.tube([(-0.46, hy, 0.20), (-0.06, hy + 0.16, 0.17), (0.26, hy + 0.16, 0.20)], r=0.018, mat="copper_bus", grp="heatpipes")
    # Fine gold copper micro-trace buses across PCB
    for ty in (-0.28, -0.24, -0.20):
        b.box(0.46, 0.014, 0.008, x=-0.02, y=ty, z0=0.125, mat="gold_bar", grp="traces")
    return b.build()


def build_res_e3_microchip():
    b = ModernBuilder("res_e3_microchip", "Photo-Ref CoWoS Multi-Chiplet AI Tensor Processor / TPU Carrier Tray (4-Pack)")
    # Molded JEDEC Pocketed ESD Carrier Tray
    b.box(1.24, 1.24, 0.10, x=0, y=0, z0=0, mat="pcb_black", grp="jedec_tray")
    for sx in (-0.58, 0.0, 0.58):
        b.box(0.05, 1.24, 0.14, x=sx, y=0, z0=0, mat="steel_dark", grp="jedec_tray")
    for sy in (-0.58, 0.0, 0.58):
        b.box(1.24, 0.05, 0.14, x=0, y=sy, z0=0, mat="steel_dark", grp="jedec_tray")
    # 4 CoWoS AI TPU Packages: Emerald ABF Substrate + Silicon Interposer + Dual Compute Dies + 6 HBM3 Stacks + SMD MLCC Ring!
    for sx in (-0.29, 0.29):
        for sy in (-0.29, 0.29):
            b.box(0.48, 0.48, 0.04, x=sx, y=sy, z0=0.10, mat="pcb_green", grp="substrate")
            # Perimeter gold contact pads & nickel stiffening ring
            b.box(0.46, 0.46, 0.025, x=sx, y=sy, z0=0.14, mat="nickel_fin", grp="stiffener")
            b.box(0.38, 0.38, 0.032, x=sx, y=sy, z0=0.14, mat="wafer_irid", grp="interposer")
            # Twin central AI Tensor Compute Chiplets + 4 flanking HBM3 High-Bandwidth Memory Stacks!
            for dy in (-0.065, 0.065):
                b.box(0.16, 0.11, 0.045, x=sx, y=sy + dy, z0=0.17, mat="alu_silver", grp="compute_die")
                b.box(0.10, 0.06, 0.015, x=sx, y=sy + dy, z0=0.215, mat="led_cyan", grp="compute_die")
            for hx in (-0.135, 0.135):
                for hy in (-0.075, 0.075):
                    b.box(0.065, 0.11, 0.042, x=sx + hx, y=sy + hy, z0=0.17, mat="pcb_black", grp="hbm_stacks")
            # Corner gold fiducial triangle
            b.box(0.045, 0.045, 0.02, x=sx - 0.19, y=sy - 0.19, z0=0.165, mat="gold_bar", grp="fiducial")
    return b.build()


def build_res_e3_lithium_battery():
    b = ModernBuilder("res_e3_lithium_battery", "Photo-Ref CTP Liquid-Cooled EV Prismatic Lithium Battery Module with Copper Busbars & HVIL")
    # Extruded ribbed aluminum lower liquid-cooling cold-plate tray + 4 lifting lugs!
    b.box(1.28, 0.92, 0.10, x=0, y=0, z0=0, mat="alu_silver", grp="cold_plate")
    for sx in (-0.62, 0.62):
        b.box(0.06, 0.96, 0.56, x=sx, y=0, z0=0.06, mat="steel_slate", grp="endplates")
        for sy in (-0.44, 0.44):
            b.pipe(0.05, 0.025, 0.04, x=sx, y=sy, z0=0.62, segs=10, mat="alu_silver", grp="lugs", rot=(90, 0, 0))
    # 12 Blue-Anodized Prismatic Aluminum Lithium Cells with top vent valves & terminal posts!
    for k in range(12):
        cx = -0.522 + k * 0.095
        b.box(0.082, 0.82, 0.48, x=cx, y=0, z0=0.10, mat="ind_blue", grp="cells")
        b.box(0.076, 0.80, 0.02, x=cx, y=0, z0=0.58, mat="pcb_black", grp="cell_tops")
        b.box(0.03, 0.08, 0.015, x=cx, y=0, z0=0.60, mat="alu_silver", grp="vents")
        for ty in (-0.28, 0.28):
            b.cyl(0.022, 0.03, x=cx, y=ty, z0=0.60, segs=8, mat="alu_silver", grp="terminals")
    # Laser-welded U-shaped Copper Series Busbars + Central Flexible Orange FPC BMS Harness + Dual HVIL Orange Plugs + Blue Coolant Nozzles!
    for k in range(11):
        cx = -0.475 + k * 0.095
        by = -0.28 if (k % 2 == 0) else 0.28
        b.box(0.115, 0.07, 0.018, x=cx, y=by, z0=0.625, mat="copper_bus", grp="busbars")
    b.box(1.08, 0.14, 0.016, x=0, y=0, z0=0.615, mat="safety_orange", grp="bms_fpc")
    b.box(0.22, 0.18, 0.05, x=-0.46, y=0, z0=0.62, mat="pcb_green", grp="bms_board")
    for sy in (-0.24, 0.24):
        b.cyl(0.042, 0.14, x=0.66, y=sy, z0=0.46, segs=10, axis="x", mat="safety_orange", grp="hvil_plugs")
    for sy in (-0.26, 0.26):
        b.cyl(0.032, 0.14, x=-0.66, y=sy, z0=0.05, segs=10, axis="x", mat="fl_water", grp="coolant_nozzles")
    return b.build()


def build_res_e3_solar_panel():
    b = ModernBuilder("res_e3_solar_panel", "Photo-Ref Dual-Glass Monocrystalline PERC Solar PV Modules with Busbar Grid on Galvanized A-Frame")
    z0 = _pallet(b, 1.30, 1.14, 0.12, mat="steel_galv")
    # Galvanized tubular steel A-frame transport rack
    for sx in (-0.48, 0.48):
        b.box(0.06, 0.06, 0.92, x=sx, y=-0.16, z0=z0, mat="steel_slate", grp="a_frame", rot=(-14, 0, 0))
        b.box(0.06, 0.06, 0.92, x=sx, y=0.16, z0=z0, mat="steel_slate", grp="a_frame", rot=(14, 0, 0))
    b.box(1.12, 0.08, 0.06, x=0, y=0, z0=z0 + 0.88, mat="steel_slate", grp="a_frame")
    # Tilted front & back solar modules with anodized aluminum frame + sapphire cell matrix + crisp silver busbar gridlines + rear IP68 junction box!
    for side in (-1, 1):
        ang = side * 14
        py = side * 0.25
        b.box(1.18, 0.045, 0.86, x=0, y=py, z0=z0 + 0.04, mat="alu_silver", grp="frame", rot=(ang, 0, 0))
        b.box(1.12, 0.052, 0.80, x=0, y=py, z0=z0 + 0.07, mat="glass_solar", grp="cells", rot=(ang, 0, 0))
        for gx in (-0.38, -0.19, 0.0, 0.19, 0.38):
            b.box(0.014, 0.056, 0.78, x=gx, y=py, z0=z0 + 0.08, mat="alu_silver", grp="busbars", rot=(ang, 0, 0))
        for gz in (0.26, 0.46, 0.66):
            b.box(1.10, 0.056, 0.012, x=0, y=py + side * (gz - 0.45) * (-0.24), z0=z0 + gz, mat="alu_silver", grp="busbars")
    b.box(0.16, 0.06, 0.14, x=0, y=0.05, z0=z0 + 0.62, mat="pcb_black", grp="jbox")
    return b.build()


def build_res_e3_titanium_alloy():
    b = ModernBuilder("res_e3_titanium_alloy", "Photo-Ref VAR Aerospace Titanium Ingot & 5-Axis Machined Turbofan Blisk Impeller")
    z0 = _pallet(b, 1.28, 1.14, 0.12, mat="steel_dark")
    # Two Vacuum-Arc-Remelted (VAR) silver-violet titanium cylindrical billets on V-blocks (-X)
    for by in (-0.22, 0.22):
        b.box(0.46, 0.22, 0.12, x=-0.30, y=by, z0=z0, mat="safety_yellow", grp="cradle")
        b.cyl(0.16, 0.56, x=-0.30, y=by, z0=z0 + 0.24, segs=18, axis="x", mat="titanium_sheen", grp="ingots")
        b.pipe(0.165, 0.15, 0.05, x=-0.30, y=by, z0=z0 + 0.24, segs=18, mat="ind_blue", grp="ingots", rot=(0, 90, 0))
    # Precision 5-Axis Machined Wide-Chord Swept Aero-Engine Titanium Blisk (18 radial blades!) on display pedestal (+X)!
    b.cyl(0.32, 0.12, x=0.32, y=0, z0=z0, segs=20, mat="steel_slate", grp="blisk")
    b.cyl(0.16, 0.26, x=0.32, y=0, z0=z0 + 0.12, segs=18, mat="titanium_sheen", grp="blisk")
    b.cone(0.14, 0.02, 0.22, x=0.32, y=0, z0=z0 + 0.38, segs=16, mat="alu_silver", grp="spinner")
    for k in range(18):
        ang = k * 20.0
        rad = math.radians(ang)
        bx = 0.32 + math.cos(rad) * 0.24
        by = math.sin(rad) * 0.24
        b.box(0.18, 0.022, 0.22, x=bx, y=by, z0=z0 + 0.14, mat="titanium_sheen", grp="blades", rot=(28, 0, ang))
    return b.build()


def build_res_e3_precision_cnc():
    b = ModernBuilder("res_e3_precision_cnc", "Photo-Ref 5-Axis CNC Machining Center with Glass Doors, Trunnion Rotary Table, ATC & Pendant")
    # Heavy cast-iron vibration-damping base bed
    b.box(1.36, 1.12, 0.20, x=0, y=0, z0=0, mat="steel_dark", grp="bed")
    # White & slate enclosed sheet-metal machining cabin + large angled tempered-glass sliding front doors (-Y)!
    b.box(1.04, 0.56, 0.88, x=-0.12, y=0.22, z0=0.20, mat="clean_white", grp="cabin")
    for sx in (-0.61, 0.37):
        b.box(0.08, 0.96, 0.88, x=sx, y=0.02, z0=0.20, mat="clean_white", grp="cabin")
    b.box(1.06, 0.98, 0.10, x=-0.12, y=0.02, z0=1.06, mat="ind_blue", grp="cabin")
    # Sliding panoramic glass front window exposing internal 5-axis trunnion rotary table & high-speed milling spindle!
    b.box(0.88, 0.04, 0.62, x=-0.12, y=-0.44, z0=0.34, mat="glass_sight", grp="window")
    b.box(0.46, 0.10, 0.22, x=-0.12, y=-0.04, z0=0.22, mat="steel_slate", grp="trunnion")
    b.cyl(0.18, 0.08, x=-0.12, y=-0.04, z0=0.38, segs=16, mat="alu_silver", grp="trunnion")
    b.cyl(0.09, 0.28, x=-0.12, y=-0.04, z0=0.72, segs=14, mat="steel_dark", grp="spindle")
    b.cone(0.05, 0.012, 0.16, x=-0.12, y=-0.04, z0=0.56, segs=10, mat="titanium_sheen", grp="spindle")
    # Side Disc-Type ATC (Automatic Tool Changer) Magazine (-X) + Swivel Operator CNC Control Pendant (+X) + 3-Color Stack Light!
    b.cyl(0.24, 0.14, x=-0.68, y=0.08, z0=0.74, segs=16, axis="x", mat="safety_orange", grp="atc")
    b.box(0.28, 0.44, 0.78, x=0.52, y=-0.12, z0=0.20, mat="steel_slate", grp="pendant")
    b.box(0.24, 0.06, 0.34, x=0.52, y=-0.36, z0=0.56, mat="steel_dark", grp="pendant")
    b.box(0.18, 0.07, 0.18, x=0.52, y=-0.37, z0=0.68, mat="led_cyan", grp="pendant")
    for lz, lm in [(1.16, "led_green"), (1.23, "led_amber"), (1.30, "led_red")]:
        b.cyl(0.035, 0.065, x=0.34, y=-0.38, z0=lz, segs=10, mat=lm, grp="stack_light")
    return b.build()


def build_res_e3_appliance_box():
    b = ModernBuilder("res_e3_appliance_box", "Photo-Ref Modern Front-Load Glass-Door Drum Washer & Smart Split AC/Fridge Display Pallet")
    z0 = _pallet(b, 1.28, 1.12, 0.12, mat="wood_plank")
    # Left (-X): Front-Load Smart Drum Washing Machine with chrome porthole ring, glass bowl, stainless inner drum & dial!
    b.box(0.56, 0.56, 0.78, x=-0.31, y=0, z0=z0, mat="clean_white", grp="washer")
    b.box(0.54, 0.03, 0.14, x=-0.31, y=-0.28, z0=z0 + 0.62, mat="steel_slate", grp="washer_ui")
    b.cyl(0.045, 0.04, x=-0.31, y=-0.29, z0=z0 + 0.69, segs=12, axis="y", mat="alu_silver", grp="washer_ui")
    b.box(0.14, 0.04, 0.06, x=-0.16, y=-0.29, z0=z0 + 0.66, mat="led_cyan", grp="washer_ui")
    b.pipe(0.20, 0.15, 0.05, x=-0.31, y=-0.28, z0=z0 + 0.34, segs=20, mat="nickel_fin", grp="washer_door", rot=(90, 0, 0))
    b.sphere(0.15, x=-0.31, y=-0.25, z=z0 + 0.34, segs=16, rings=10, scale=(1.0, 0.45, 1.0), mat="glass_sight", grp="washer_door")
    b.cyl(0.14, 0.24, x=-0.31, y=-0.14, z0=z0 + 0.34, segs=14, axis="y", mat="alu_silver", grp="washer_drum")
    # Right (+X): Inverter AC Outdoor Condenser Unit (bottom, with fan shroud & copper valves) + French-Door Smart Fridge Mini/Top Unit!
    b.box(0.58, 0.32, 0.44, x=0.31, y=-0.10, z0=z0, mat="clean_white", grp="ac_unit")
    b.pipe(0.17, 0.15, 0.03, x=0.23, y=-0.27, z0=z0 + 0.22, segs=18, mat="steel_dark", grp="ac_fan", rot=(90, 0, 0))
    for deg in (0, 60, 120):
        b.box(0.28, 0.02, 0.05, x=0.23, y=-0.25, z0=z0 + 0.195, mat="ind_blue", grp="ac_fan", rot=(0, deg, 0))
    b.box(0.56, 0.50, 0.88, x=0.31, y=0.20, z0=z0, mat="titanium_sheen", grp="fridge")
    b.box(0.015, 0.03, 0.52, x=0.31, y=-0.06, z0=z0 + 0.32, mat="steel_dark", grp="fridge")
    b.box(0.10, 0.03, 0.16, x=0.43, y=-0.06, z0=z0 + 0.56, mat="led_cyan", grp="fridge")
    return b.build()


def build_res_e3_uranium_rod():
    b = ModernBuilder("res_e3_uranium_rod", "Photo-Ref PWR 5x5 Zirconium Nuclear Fuel Assembly & Finned Lead Radiation Transfer Cask")
    z0 = _pallet(b, 1.28, 1.14, 0.12, mat="safety_yellow")
    # Left (-X): Finned Stainless/Lead Radiation Transport Cask with bolted trunnions & yellow trefoil hazard ring!
    b.cyl(0.28, 0.88, x=-0.32, y=0, z0=z0, segs=18, mat="steel_slate", grp="cask")
    for k in range(8):
        hz = z0 + 0.10 + k * 0.09
        b.pipe(0.33, 0.275, 0.022, x=-0.32, y=0, z0=hz, segs=18, mat="alu_silver", grp="cask_fins")
    b.pipe(0.30, 0.275, 0.08, x=-0.32, y=0, z0=z0 + 0.44, segs=18, mat="safety_yellow", grp="cask")
    b.cyl(0.30, 0.08, x=-0.32, y=0, z0=z0 + 0.88, segs=18, mat="hazard_red", grp="cask_lid")
    # Right (+X): Authentic PWR Nuclear Fuel Assembly (bottom/top stainless nozzles, hold-down springs, 4 Zircaloy spacer grids & 25 fuel rods!)
    b.box(0.46, 0.46, 0.10, x=0.32, y=0, z0=z0, mat="steel_dark", grp="nozzles")
    rods = [(0.32 - 0.16 + ix * 0.08, -0.16 + iy * 0.08, z0 + 0.10) for ix in range(5) for iy in range(5)]
    b.inst(f"cyl(0.024, 0.92, segs=10, z0=0) | {b.m('titanium_sheen')}", rods, grp="fuel_rods", tag="fr")
    glow_cores = [(0.32 - 0.08 + ix * 0.08, -0.08 + iy * 0.08, z0 + 0.12) for ix in range(3) for iy in range(3)]
    b.inst(f"cyl(0.027, 0.88, segs=8, z0=0) | {b.m('led_green')}", glow_cores, grp="fuel_rods", tag="fg")
    for gz in (0.26, 0.48, 0.70, 0.92):
        b.box(0.44, 0.44, 0.045, x=0.32, y=0, z0=z0 + gz, mat="nickel_fin", grp="spacer_grids")
    b.box(0.46, 0.46, 0.09, x=0.32, y=0, z0=z0 + 1.02, mat="steel_dark", grp="nozzles")
    for sx in (0.18, 0.46):
        for sy in (-0.14, 0.14):
            b.cyl(0.032, 0.10, x=sx, y=sy, z0=z0 + 1.11, segs=8, mat="copper_bus", grp="springs")
    return b.build()


def build_res_e3_container_20ft():
    b = ModernBuilder("res_e3_container_20ft", "Photo-Ref ISO 1CC 20ft Corrugated Intermodal Container with Hollow Corner Castings & 4 Cam-Locking Door Bars")
    # Main ISO 6.06m x 2.44m x 2.59m recessed core + heavy top/bottom longitudinal rails & corner posts!
    b.box(5.86, 2.28, 2.42, x=0, y=0, z0=0.08, mat="ind_blue", grp="core")
    for sy in (-1.18, 1.18):
        for sz in (0.04, 2.46):
            b.box(5.90, 0.12, 0.12, x=0, y=sy, z0=sz, mat="ind_blue", grp="rails")
    for sx in (-2.96, 2.96):
        for sy in (-1.18, 1.18):
            b.box(0.14, 0.14, 2.46, x=sx, y=sy, z0=0.06, mat="ind_blue", grp="posts")
    # Forklift pockets in bottom side rails!
    for fx in (-0.95, 0.95):
        b.box(0.36, 2.46, 0.10, x=fx, y=0, z0=0.02, mat="steel_dark", grp="fork_pockets")
    # 18 Deep Trapezoidal Side-Wall Corrugations per side + 16 Roof Corrugation Ribs!
    side_ribs = [(-2.64 + i * 0.31, sy, 0.16) for i in range(18) for sy in (-1.17, 1.17)]
    b.inst(f"box(0.15, 0.08, 2.28, z0=0) | {b.m('clean_blue')}", side_ribs, grp="side_corrugation", tag="sc")
    roof_ribs = [(-2.56 + i * 0.34, 0, 2.50) for i in range(16)]
    b.inst(f"box(0.16, 2.22, 0.05, z0=0) | {b.m('clean_blue')}", roof_ribs, grp="roof_corrugation", tag="rc")
    # 8 Authentic ISO 1161 Corner Castings with dark twist-lock aperture slots!
    corners = [(sx, sy, sz) for sx in (-2.97, 2.97) for sy in (-1.16, 1.16) for sz in (0.0, 2.39)]
    b.inst(f"box(0.20, 0.18, 0.20, z0=0) | {b.m('steel_galv')}", corners, grp="corner_castings", tag="cc")
    holes = [(sx * 1.01, sy * 1.01, sz + 0.06) for sx in (-2.97, 2.97) for sy in (-1.16, 1.16) for sz in (0.0, 2.39)]
    b.inst(f"box(0.09, 0.08, 0.08, z0=0) | {b.m('charcoal')}", holes, grp="corner_castings", tag="ch")
    # Rear (+X) Twin Hinged Doors, Black Rubber Gasket Perimeter, 4 Galvanized Vertical Cam-Keeper Locking Rods & Handles!
    for dy in (-0.56, 0.56):
        b.box(0.06, 1.06, 2.28, x=2.99, y=dy, z0=0.15, mat="clean_blue", grp="doors")
        b.box(0.04, 1.10, 2.32, x=2.97, y=dy, z0=0.13, mat="charcoal", grp="gaskets")
    for ly in (-0.82, -0.30, 0.30, 0.82):
        b.cyl(0.024, 2.34, x=3.05, y=ly, z0=0.12, segs=8, mat="alu_silver", grp="lock_bars")
        b.box(0.06, 0.18, 0.04, x=3.07, y=ly + 0.07, z0=0.98, mat="safety_yellow", grp="handles")
        for kz in (0.20, 1.25, 2.32):
            b.box(0.07, 0.06, 0.06, x=3.03, y=ly, z0=kz, mat="steel_dark", grp="keepers")
    # Crisp Shipping Line Stencil Plaque & CSC Data Plate
    b.box(1.90, 2.46, 0.44, x=-0.55, y=0, z0=1.38, mat="clean_white", grp="branding")
    b.box(0.04, 0.42, 0.34, x=3.03, y=-0.56, z0=1.42, mat="clean_white", grp="csc_plate")
    return b.build()


# --- 8 NEWLY BACKFILLED TECH-TREE ERA 3 INDUSTRIAL, MINING, AVIATION & AI PRODUCTS ---

def build_res_e3_v8_diesel_engine():
    b = ModernBuilder("res_e3_v8_diesel_engine", "Tech-Tree e3_ice: Heavy Twin-Turbo V8 Diesel Internal Combustion Engine Skid")
    z0 = _pallet(b, 1.32, 1.10, 0.12, mat="steel_dark")
    # Oil pan sump + V8 engine block + left/right angled cylinder heads & valve covers!
    b.box(0.86, 0.46, 0.22, x=-0.04, y=0, z0=z0, mat="steel_dark", grp="block")
    b.box(0.82, 0.42, 0.30, x=-0.04, y=0, z0=z0 + 0.20, mat="ind_blue", grp="block")
    for s in (-1, 1):
        b.box(0.78, 0.24, 0.24, x=-0.04, y=s * 0.22, z0=z0 + 0.42, mat="alu_silver", grp="heads", rot=(s * -32, 0, 0))
        b.box(0.74, 0.18, 0.08, x=-0.04, y=s * 0.28, z0=z0 + 0.62, mat="hazard_red", grp="valve_covers", rot=(s * -32, 0, 0))
    # Twin Exhaust Turbocharger Snails + Charge-Air Intercooler Crossover Pipes + Front Radiator Fan & Pulley Belt + Rear Flywheel!
    for s in (-1, 1):
        b.pipe(0.11, 0.04, 0.10, x=-0.28, y=s * 0.32, z0=z0 + 0.66, segs=14, mat="steel_galv", grp="turbos", rot=(0, 90, 0))
        b.tube([(-0.28, s * 0.32, z0 + 0.72), (0.36, s * 0.20, z0 + 0.76), (0.46, s * 0.16, z0 + 0.48)], r=0.036, mat="alu_silver", grp="intercooler")
    # Front (-X -> +X at +0.48) Radiator core & 6-blade cooling fan + serpentine belt pulleys
    b.box(0.12, 0.66, 0.64, x=0.50, y=0, z0=z0 + 0.08, mat="steel_slate", grp="radiator")
    b.cyl(0.22, 0.04, x=0.41, y=0, z0=z0 + 0.38, segs=16, axis="x", mat="charcoal", grp="fan")
    # Rear (-0.50) Bellhousing & toothed starter flywheel
    b.cyl(0.26, 0.12, x=-0.50, y=0, z0=z0 + 0.32, segs=18, axis="x", mat="steel_slate", grp="flywheel")
    return b.build()


def build_res_e3_hydraulic_excavator():
    b = ModernBuilder("res_e3_hydraulic_excavator", "Tech-Tree e3_mine2: Modern Tracked Hydraulic Excavator with Articulated Boom, Cylinders & Toothed Bucket")
    # Twin Tracked Undercarriage Frames with Sprockets, Idlers & Track Shoes
    for sy in (-0.72, 0.72):
        b.box(2.40, 0.36, 0.38, x=0, y=sy, z0=0.06, mat="charcoal", grp="tracks")
        for wx in (-1.04, 1.04):
            b.cyl(0.25, 0.38, x=wx, y=sy, z0=0.25, segs=14, axis="y", mat="steel_dark", grp="tracks")
        for rx in (-0.56, 0.0, 0.56):
            b.cyl(0.13, 0.40, x=rx, y=sy, z0=0.14, segs=10, axis="y", mat="safety_yellow", grp="rollers")
    b.box(1.30, 1.24, 0.24, x=0, y=0, z0=0.22, mat="steel_dark", grp="carbody")
    b.cyl(0.48, 0.16, x=0, y=0, z0=0.44, segs=16, mat="steel_slate", grp="slewing_ring")
    # Upper House: Counterweight (+X), Engine Hood, Panoramic Glass Operator Cab (-X, +Y)!
    b.box(1.96, 1.56, 0.76, x=0.18, y=0, z0=0.58, mat="safety_yellow", grp="upper_house")
    b.cyl(0.78, 0.74, x=0.96, y=0, z0=0.58, segs=14, mat="steel_dark", grp="counterweight")
    b.box(0.96, 0.70, 1.08, x=-0.36, y=0.42, z0=0.60, mat="steel_dark", grp="cab")
    b.box(0.86, 0.62, 0.76, x=-0.38, y=0.43, z0=0.82, mat="glass_curtain", grp="cab_glass")
    # Articulated Boom + Stick + Chrome Hydraulic Piston Rams + 5-Tooth Heavy Rock Bucket (-X)!
    b.tube([(0.05, -0.15, 1.15), (-1.15, -0.15, 2.35), (-2.15, -0.15, 1.95)], r=0.15, mat="safety_yellow", grp="boom")
    b.tube([(-2.15, -0.15, 1.95), (-2.55, -0.15, 0.62)], r=0.12, mat="safety_yellow", grp="stick")
    # Twin chrome hydraulic lift cylinders & stick cylinder!
    for cy in (-0.28, -0.02):
        b.tube([(0.10, cy, 0.85), (-0.55, cy, 1.55)], r=0.055, mat="steel_dark", grp="hydraulics")
        b.tube([(-0.55, cy, 1.55), (-1.05, cy, 2.15)], r=0.035, mat="nickel_fin", grp="hydraulics")
    b.tube([(-1.20, -0.15, 2.46), (-2.05, -0.15, 2.14)], r=0.045, mat="nickel_fin", grp="hydraulics")
    # Curved steel rock bucket + 5 forged digger teeth!
    b.box(0.56, 0.68, 0.46, x=-2.62, y=-0.15, z0=0.16, mat="steel_dark", grp="bucket", rot=(0, 22, 0))
    for ty in (-0.40, -0.27, -0.15, -0.03, 0.10):
        b.cone(0.038, 0.008, 0.18, x=-2.92, y=ty, z0=0.18, segs=4, mat="alu_silver", grp="teeth", rotz=45)
    return b.build()


def build_res_e3_mining_dump_truck():
    b = ModernBuilder("res_e3_mining_dump_truck", "Tech-Tree e3_mine2: 100-Ton Off-Highway Haulage Mining Dump Truck")
    # 4 Giant Off-Road Mining Tires (Twin rear duals!) with yellow rims
    for wx, is_rear in [(-1.05, False), (0.98, True)]:
        for s in (-1, 1):
            w_th = 0.48 if is_rear else 0.34
            b.cyl(0.56, w_th, x=wx, y=s * 0.96, z0=0.56, segs=20, axis="y", mat="rubber_belt", grp="wheels")
            b.cyl(0.30, w_th + 0.03, x=wx, y=s * 0.96, z0=0.56, segs=14, axis="y", mat="safety_yellow", grp="wheels")
            b.cyl(0.14, w_th + 0.06, x=wx, y=s * 0.96, z0=0.56, segs=10, axis="y", mat="steel_dark", grp="wheels")
    # Heavy box-section chassis + Front radiator grille, diagonal access stairway & offset operator cab (-X)!
    b.box(2.90, 1.26, 0.36, x=0, y=0, z0=0.52, mat="steel_dark", grp="chassis")
    b.box(0.86, 1.88, 0.92, x=-1.18, y=0, z0=0.84, mat="safety_yellow", grp="front_deck")
    b.box(0.10, 1.12, 0.72, x=-1.62, y=0, z0=0.90, mat="charcoal", grp="radiator")
    b.box(0.72, 0.64, 0.68, x=-1.12, y=0.58, z0=1.76, mat="safety_yellow", grp="cab")
    b.box(0.64, 0.56, 0.46, x=-1.16, y=0.59, z0=1.90, mat="glass_curtain", grp="cab")
    # Ribbed V-Bottom Heavy Rock Dump Bed with Cab Canopy Shield!
    b.box(2.38, 2.08, 0.94, x=0.38, y=0, z0=1.06, mat="safety_yellow", grp="dump_bed", rot=(0, -5, 0))
    b.box(0.92, 2.06, 0.14, x=-0.98, y=0, z0=2.36, mat="safety_yellow", grp="canopy")
    for rx in (-0.45, 0.05, 0.55, 1.05):
        b.box(0.12, 2.16, 0.88, x=rx, y=0, z0=1.08, mat="safety_orange", grp="ribs")
    b.box(1.75, 1.72, 0.38, x=0.40, y=0, z0=1.88, mat="ore_iron", grp="ore_load")
    return b.build()


def build_res_e3_heavy_tbm():
    b = ModernBuilder("res_e3_heavy_tbm", "Tech-Tree e3_tbm: Full-Face Hard-Rock Tunnel Boring Machine (TBM) with Disc-Cutterhead & Hydraulic Jacks")
    # Heavy Steel Launch Cradle
    b.box(3.40, 1.64, 0.18, x=0.10, y=0, z0=0, mat="conc_dark", grp="cradle")
    for sx in (-1.10, 0.20, 1.30):
        b.box(0.28, 1.56, 0.34, x=sx, y=0, z0=0.18, mat="safety_yellow", grp="cradle")
    # INDEPENDENT ROTATING FRONT CUTTERHEAD (-X face, R=1.02m!) studded with 22 Alloy Disc Cutters & 4 Muck Scraper Slots!
    cx, cz = -1.52, 1.18
    b.cyl(1.02, 0.30, x=cx, y=0, z0=cz, segs=24, axis="x", mat="hazard_red", grp="cutterhead")
    b.cyl(0.28, 0.36, x=cx - 0.04, y=0, z0=cz, segs=16, axis="x", mat="clean_white", grp="cutterhead")
    for deg in (0, 90, 180, 270):
        rad = math.radians(deg)
        b.box(0.34, 0.18, 0.78, x=cx - 0.01, y=math.cos(rad) * 0.50, z0=cz + math.sin(rad) * 0.50 - 0.39,
              mat="clean_white", grp="cutterhead", rot=(deg, 0, 0))
        b.box(0.33, 0.14, 0.54, x=cx - 0.01, y=math.cos(rad + 0.78) * 0.52, z0=cz + math.sin(rad + 0.78) * 0.52 - 0.27,
              mat="charcoal", grp="cutterhead", rot=(deg + 45, 0, 0))
    cutters = [(cx - 0.16, math.cos(a) * r, cz + math.sin(a) * r)
               for r, n in [(0.38, 6), (0.68, 10), (0.90, 8)]
               for a in [k * 2 * math.pi / n for k in range(n)]]
    b.inst(f'cyl(0.068, 0.07, segs=10, axis="y") | {b.m("titanium_sheen")}', cutters, grp="cutterhead", tag="dc")
    # Forward & Gripper Shield Cylinders + Ring of 12 Chrome Thrust Hydraulic Jacks + Rear Segment Erector & Screw Muck Conveyor!
    b.cyl(1.00, 1.32, x=-0.72, y=0, z0=cz, segs=24, axis="x", mat="clean_white", grp="shield")
    b.pipe(1.02, 0.98, 0.22, x=-0.72, y=0, z0=cz, segs=24, mat="ind_blue", grp="shield", rot=(0, 90, 0))
    for k in range(12):
        ang = k * math.pi / 6.0
        b.cyl(0.055, 0.86, x=0.34, y=math.cos(ang) * 0.82, z0=cz + math.sin(ang) * 0.82, segs=8, axis="x", mat="nickel_fin", grp="thrust_jacks")
    b.pipe(0.98, 0.78, 0.82, x=1.16, y=0, z0=cz, segs=20, mat="steel_slate", grp="backup_gantry", rot=(0, 90, 0))
    b.cyl(0.22, 1.85, x=0.95, y=0, z0=cz - 0.18, segs=12, axis="x", mat="safety_orange", grp="screw_conveyor", rot=(0, -10, 0))
    return b.build()


def build_res_e3_passenger_airliner():
    b = ModernBuilder("res_e3_passenger_airliner", "Tech-Tree e3_aviation: Modern Twin-Turbofan Widebody Passenger Airliner")
    # Fuselage along Y (-Y nose front -> +Y tail), z0 grounded on tricycle landing gear!
    fz = 0.82
    b.cyl(0.42, 3.20, x=0, y=0.05, z0=fz, segs=20, axis="y", mat="hsr_white", grp="fuselage")
    b.sphere(0.42, x=0, y=-1.55, z=fz, segs=18, rings=12, scale=(1.0, 1.85, 0.95), mat="hsr_white", grp="nose")
    b.sphere(0.42, x=0, y=1.65, z=fz + 0.04, segs=16, rings=10, scale=(0.92, 2.15, 0.92), mat="hsr_white", grp="tailcone")
    b.box(0.50, 0.34, 0.16, x=0, y=-1.92, z0=fz + 0.08, mat="hsr_window", grp="cockpit")
    b.box(0.86, 3.10, 0.08, x=0, y=0.05, z0=fz - 0.04, mat="ind_blue", grp="cheatline")
    # Swept Supercritical Main Wings + Blended Winglets + Tailplane + Tall Swept Vertical Fin!
    for s in (-1, 1):
        b.box(2.15, 0.62, 0.07, x=s * 1.28, y=0.16, z0=fz - 0.10, mat="alu_silver", grp="wings", rot=(0, s * -4, s * -22))
        b.box(0.06, 0.32, 0.38, x=s * 2.28, y=0.58, z0=fz - 0.02, mat="ind_blue", grp="winglets", rot=(0, s * -12, 0))
        b.box(0.86, 0.34, 0.05, x=s * 0.54, y=2.12, z0=fz + 0.08, mat="alu_silver", grp="h_stab", rot=(0, 0, s * -24))
        # High-Bypass Underwing Turbofan Nacelles with Titanium Fan Cone!
        b.pipe(0.24, 0.18, 0.66, x=s * 0.92, y=-0.12, z0=fz - 0.32, segs=18, mat="hsr_white", grp="engines", rot=(90, 0, 0))
        b.cyl(0.18, 0.42, x=s * 0.92, y=-0.06, z0=fz - 0.32, segs=14, axis="y", mat="titanium_sheen", grp="engines")
        b.box(0.08, 0.44, 0.22, x=s * 0.92, y=-0.04, z0=fz - 0.20, mat="alu_silver", grp="pylons")
    b.box(0.08, 0.68, 0.96, x=0, y=2.04, z0=fz + 0.26, mat="ind_blue", grp="v_fin", rot=(24, 0, 0))
    # Tricycle Landing Gear struts & dual bogie tires
    b.cyl(0.035, 0.58, x=0, y=-1.52, z0=0.14, segs=8, mat="alu_silver", grp="gear")
    b.cyl(0.12, 0.14, x=0, y=-1.52, z0=0.12, segs=12, axis="x", mat="rubber_belt", grp="gear")
    for s in (-1, 1):
        b.cyl(0.04, 0.58, x=s * 0.44, y=0.18, z0=0.14, segs=8, mat="alu_silver", grp="gear")
        b.cyl(0.14, 0.22, x=s * 0.44, y=0.18, z0=0.14, segs=12, axis="x", mat="rubber_belt", grp="gear")
    return b.build()


def build_res_e3_cargo_drone():
    b = ModernBuilder("res_e3_cargo_drone", "Tech-Tree e3_drone_net: Industrial Heavy-Lift Octocopter Logistics Cargo Drone")
    # Tubular Carbon-Fiber Landing Skids + Quick-Release Standardized Smart Parcel Pod underneath!
    for sx in (-0.38, 0.38):
        b.cyl(0.024, 1.04, x=sx, y=0, z0=0.03, segs=8, axis="y", mat="charcoal", grp="skids")
        for sy in (-0.28, 0.28):
            b.tube([(sx, sy, 0.03), (sx * 0.65, sy * 0.75, 0.52)], r=0.022, mat="charcoal", grp="skids")
    b.box(0.56, 0.48, 0.34, x=0, y=0, z0=0.12, mat="safety_orange", grp="cargo_pod")
    b.box(0.58, 0.50, 0.05, x=0, y=0, z0=0.28, mat="steel_dark", grp="cargo_pod")
    # Central Carbon-White Avionics Body + Front Gimbal LiDAR/Optical Dome (-Y) + Top GPS Puck!
    b.box(0.58, 0.72, 0.20, x=0, y=0, z0=0.50, mat="clean_white", grp="body")
    b.box(0.50, 0.62, 0.08, x=0, y=0, z0=0.70, mat="pcb_black", grp="body")
    b.sphere(0.10, x=0, y=-0.38, z=0.54, segs=12, rings=8, mat="glass_curtain", grp="lidar_gimbal")
    b.cyl(0.07, 0.09, x=0, y=0.06, z0=0.78, segs=12, mat="led_cyan", grp="gps_mast")
    # 8 Radial Carbon Arms + Brushless Motors + Twin-Blade Propellers & Rotor Guard Rings (independent `rotors` group!)
    for k in range(8):
        ang = math.radians(22.5 + k * 45.0)
        rx, ry = math.cos(ang) * 0.72, math.sin(ang) * 0.72
        b.tube([(math.cos(ang) * 0.22, math.sin(ang) * 0.22, 0.60), (rx, ry, 0.64)], r=0.024, mat="charcoal", grp="arms")
        b.cyl(0.065, 0.08, x=rx, y=ry, z0=0.62, segs=12, mat="ind_blue", grp="motors")
        b.pipe(0.24, 0.22, 0.03, x=rx, y=ry, z0=0.68, segs=16, mat="steel_slate", grp="guards")
        b.box(0.42, 0.045, 0.014, x=rx, y=ry, z0=0.71, mat="alu_silver", grp="rotors", rot=(0, 0, k * 37))
    return b.build()


def build_res_e3_omnic_robot():
    b = ModernBuilder("res_e3_omnic_robot", "Tech-Tree e3_world_model: World-Model Bipedal Humanoid Omnic Industrial Robot (~1.82m)")
    # Circular charging dock platform
    b.cyl(0.56, 0.08, x=0, y=0, z0=0, segs=20, mat="steel_dark", grp="dock")
    b.pipe(0.52, 0.46, 0.03, x=0, y=0, z0=0.07, segs=20, mat="led_cyan", grp="dock")
    # Bipedal Articulated Titanium/White Legs, Knee Actuators & Pelvis
    for sx in (-0.17, 0.17):
        b.box(0.16, 0.28, 0.09, x=sx, y=-0.03, z0=0.08, mat="steel_slate", grp="legs")
        b.cyl(0.075, 0.42, x=sx, y=0, z0=0.17, segs=12, mat="clean_white", grp="legs")
        b.cyl(0.085, 0.12, x=sx, y=0, z0=0.58, segs=12, axis="x", mat="titanium_sheen", grp="knees")
        b.cyl(0.085, 0.40, x=sx, y=0, z0=0.62, segs=12, mat="clean_white", grp="legs")
    b.box(0.42, 0.24, 0.18, x=0, y=0, z0=0.98, mat="steel_dark", grp="pelvis")
    # Hydraulic Spine + Faceted White Composite Chest Armor + Glowing Cyan World-Model Core Reactor!
    b.cyl(0.11, 0.22, x=0, y=0.02, z0=1.14, segs=12, mat="steel_slate", grp="torso")
    b.box(0.52, 0.30, 0.38, x=0, y=0, z0=1.28, mat="clean_white", grp="torso")
    b.pipe(0.11, 0.05, 0.04, x=0, y=-0.16, z0=1.48, segs=16, mat="titanium_sheen", grp="core", rot=(90, 0, 0))
    b.cyl(0.06, 0.05, x=0, y=-0.16, z0=1.48, segs=14, axis="y", mat="led_cyan", grp="core")
    # Multi-DOF Arms, Shoulder Servos & Grippers + Visor Sensor Head!
    for s in (-1, 1):
        b.sphere(0.11, x=s * 0.33, y=0, z=1.58, segs=12, rings=8, mat="safety_orange", grp="arms")
        b.cyl(0.065, 0.34, x=s * 0.35, y=0, z0=1.24, segs=10, mat="titanium_sheen", grp="arms")
        b.sphere(0.075, x=s * 0.35, y=0, z=1.22, segs=10, rings=8, mat="steel_dark", grp="arms")
        b.tube([(s * 0.35, 0, 1.22), (s * 0.34, -0.22, 1.02)], r=0.055, mat="clean_white", grp="arms")
        b.box(0.09, 0.12, 0.10, x=s * 0.34, y=-0.28, z0=0.96, mat="steel_dark", grp="hands")
    b.cyl(0.065, 0.10, x=0, y=0, z0=1.66, segs=10, mat="steel_dark", grp="head")
    b.sphere(0.145, x=0, y=-0.01, z=1.84, segs=16, rings=12, scale=(0.92, 1.08, 1.05), mat="clean_white", grp="head")
    b.box(0.22, 0.06, 0.07, x=0, y=-0.14, z0=1.81, mat="led_cyan", grp="visor")
    return b.build()


def build_res_e3_gps_satellite():
    b = ModernBuilder("res_e3_gps_satellite", "Tech-Tree e3_rocket: Gold-Foil MLI GPS Navigation & Earth-Observation Satellite")
    # Cleanroom Satellite Integration Pedestal Stand
    b.cyl(0.42, 0.10, x=0, y=0, z0=0, segs=16, mat="steel_dark", grp="stand")
    b.cyl(0.08, 0.56, x=0, y=0, z0=0.10, segs=12, mat="alu_silver", grp="stand")
    # Octagonal Gold Kapton MLI-Wrapped Spacecraft Bus (z0=0.64..1.38)
    b.cyl(0.38, 0.72, x=0, y=0, z0=0.64, segs=8, mat="mli_gold", grp="bus")
    b.pipe(0.40, 0.36, 0.06, x=0, y=0, z0=0.64, segs=8, mat="alu_silver", grp="bus")
    b.pipe(0.40, 0.36, 0.06, x=0, y=0, z0=1.30, segs=8, mat="alu_silver", grp="bus")
    # Nadir L-Band Helical Phased-Array GPS Antenna Array (12 helical elements facing -Y!) + Parabolic High-Gain Dish (+Z)!
    b.box(0.48, 0.06, 0.48, x=0, y=-0.39, z0=0.76, mat="clean_white", grp="gps_array")
    ant_pts = [(-0.15 + ix * 0.10, -0.48, 0.85 + iz * 0.11) for ix in range(4) for iz in range(3)]
    b.inst(f'cyl(0.025, 0.14, segs=8, axis="y") | {b.m("alu_silver")}', ant_pts, grp="gps_array", tag="ga")
    b.cone(0.30, 0.05, 0.14, x=0, y=0.06, z0=1.38, segs=18, mat="clean_white", grp="dish")
    b.cyl(0.022, 0.22, x=0, y=0.06, z0=1.42, segs=8, mat="mli_gold", grp="dish")
    # Twin Deployed Multi-Panel Monocrystalline Solar Wings (+/-X, span 2.8m, independent `solar_wings` group!)
    for s in (-1, 1):
        b.cyl(0.03, 1.15, x=s * 0.92, y=0, z0=1.00, segs=8, axis="x", mat="alu_silver", grp="solar_wings")
        for p in range(2):
            px = s * (0.66 + p * 0.56)
            b.box(0.52, 0.035, 0.62, x=px, y=0, z0=0.69, mat="alu_silver", grp="solar_wings", rot=(24, 0, 0))
            b.box(0.48, 0.042, 0.58, x=px, y=0, z0=0.71, mat="glass_solar", grp="solar_wings", rot=(24, 0, 0))
    return b.build()


RESOURCES_3ERAS_SPECS = [
    # Era 1 Medieval (16 — incl. Wargame Weapons & Armor Rack!)
    {"id": "res_e1_wood",         "era": "era1", "name": "捆扎原木垛",       "en": "Bundled Timber Logs",        "desc": "带树皮与切面年轮、双麻绳捆扎的中世纪伐木场原木垛。", "builder": build_res_e1_wood},
    {"id": "res_e1_plank",        "era": "era1", "name": "标准锯切木板垛",   "en": "Sawn Timber Plank Stack",    "desc": "带隔条通风垫木的四层标准锯木板栈板。", "builder": build_res_e1_plank},
    {"id": "res_e1_charcoal",     "era": "era1", "name": "炭篓高热木炭",     "en": "Woven Charcoal Basket",      "desc": "木箍编织篓满载不规则乌黑块炭，中世纪冶炼能源总阀。", "builder": build_res_e1_charcoal},
    {"id": "res_e1_stone",        "era": "era1", "name": "凿毛方石料垛",     "en": "Dressed Ashlar Stone Stack", "desc": "采石场规整切割的灰白砌筑方石栈板。", "builder": build_res_e1_stone},
    {"id": "res_e1_clay",         "era": "era1", "name": "木框湿粘土",       "en": "Molded Red Clay Crate",      "desc": "加固木箱盛装赤褐可塑粘土与坯块。", "builder": build_res_e1_clay},
    {"id": "res_e1_brick",        "era": "era1", "name": "窑烧红砖垛",       "en": "Kiln-Fired Red Brick Stack", "desc": "四层交错码放的高温烧制红砖立方垛。", "builder": build_res_e1_brick},
    {"id": "res_e1_iron_ore",     "era": "era1", "name": "赤铁矿石筐",       "en": "Raw Hematite Iron Ore Crate","desc": "铁箍矿箱盛装赤铁矿晶簇与围岩矿块。", "builder": build_res_e1_iron_ore},
    {"id": "res_e1_iron_ingot",   "era": "era1", "name": "熟铁锭金字塔",     "en": "Forged Iron Ingot Stack",    "desc": "块炼炉冶炼后交错叠放的金属熟铁锭。", "builder": build_res_e1_iron_ingot},
    {"id": "res_e1_iron_tool",    "era": "era1", "name": "铁器工具木箱",     "en": "Blacksmith Iron Tool Crate", "desc": "插放锻铁镐头、铁锤与硬木手柄的工匠工具箱。", "builder": build_res_e1_iron_tool},
    {"id": "res_e1_weapons_armor","era": "era1", "name": "铁质刀剑长戟与板甲架","en": "Medieval Weapons & Plate Armor","desc": "补齐 e1_smelt2 兵推军械：锻钢骑士长剑、长柄战戟、纹章盾牌与全身板甲头盔架。", "builder": build_res_e1_weapons_armor},
    {"id": "res_e1_sand",         "era": "era1", "name": "石英白砂麻袋",     "en": "Quartz Silica Sand Sacks",   "desc": "三联敞口粗麻袋装满洁白玻璃熔砂。", "builder": build_res_e1_sand},
    {"id": "res_e1_glass",        "era": "era1", "name": "木框铅条玻璃架",   "en": "A-Frame Leaded Glass Rack",  "desc": "A字木运架斜倚双面透蓝铅框平板玻璃。", "builder": build_res_e1_glass},
    {"id": "res_e1_gold_bar",     "era": "era1", "name": "金库精炼金条箱",   "en": "Treasury Gold Bullion Chest","desc": "铁箍橡木箱内金字塔堆叠的高纯度铸造金条。", "builder": build_res_e1_gold_bar},
    {"id": "res_e1_wheat",        "era": "era1", "name": "束腰金黄麦捆",     "en": "Bound Golden Wheat Sheaves", "desc": "三束饱满金黄麦穗捆，农耕与磨坊核心原料。", "builder": build_res_e1_wheat},
    {"id": "res_e1_flour_bread",  "era": "era1", "name": "面粉袋与面包筐",   "en": "Flour Sack & Bread Basket",  "desc": "绑口白面粉袋配柳条烤盘香脆金黄面包。", "builder": build_res_e1_flour_bread},
    {"id": "res_e1_cloth_garment","era": "era1", "name": "染色毛呢布卷垛",   "en": "Dyed Wool Cloth Bolts",      "desc": "绯红、靛蓝与本白木轴布匹卷叠栈。", "builder": build_res_e1_cloth_garment},

    # Era 2 Industrial (14)
    {"id": "res_e2_coal",             "era": "era2", "name": "动力原煤铁斗",   "en": "Bituminous Coal Hopper",     "desc": "铆接钢斗满载乌黑块状动力烟煤。", "builder": build_res_e2_coal},
    {"id": "res_e2_coke",             "era": "era2", "name": "冶金焦炭淬火笼", "en": "Metallurgical Coke Cage",    "desc": "橙柱钢笼装满多孔高热冶金焦炭块。", "builder": build_res_e2_coke},
    {"id": "res_e2_steel_beam",       "era": "era2", "name": "轧制工字钢梁束", "en": "Rolled Steel H-Beam Bundle", "desc": "四根标准工字截面钢梁以黄色钢带捆扎。", "builder": build_res_e2_steel_beam},
    {"id": "res_e2_steel_coil",       "era": "era2", "name": "冷轧工业大钢卷", "en": "Cold-Rolled Steel Coil",     "desc": "木鞍座承托的重型冷轧金属板钢卷与紧固箍。", "builder": build_res_e2_steel_coil},
    {"id": "res_e2_cement",           "era": "era2", "name": "波特兰水泥袋垛", "en": "Portland Cement Pallet",     "desc": "四层整齐码放的牛皮纸工业水泥袋栈板。", "builder": build_res_e2_cement},
    {"id": "res_e2_concrete",         "era": "era2", "name": "预制钢筋混凝土板","en": "Precast Reinforced Concrete","desc": "三层外露钢筋端头的预制建筑混凝土构件。", "builder": build_res_e2_concrete},
    {"id": "res_e2_copper_ingot",     "era": "era2", "name": "电解紫铜锭栈",   "en": "Electrolytic Copper Ingots", "desc": "玫瑰铜光泽梯形精炼紫铜锭叠堆。", "builder": build_res_e2_copper_ingot},
    {"id": "res_e2_copper_wire",      "era": "era2", "name": "木轴工业铜导线盘","en": "Wooden Copper Cable Drum",   "desc": "重型木法兰电缆卷盘密绕亮橙导电铜丝。", "builder": build_res_e2_copper_wire},
    {"id": "res_e2_gear",             "era": "era2", "name": "精密机械齿轮组", "en": "Machined Steel Cogwheel Set","desc": "带齿形轮廓、铜轴套与双级啮合齿轮组件。", "builder": build_res_e2_gear},
    {"id": "res_e2_steam_motor",      "era": "era2", "name": "蒸汽马达总成",   "en": "Cast-Iron Steam Motor Skid", "desc": "绿色汽缸、铜蒸汽阀与猩红辐条飞轮整机。", "builder": build_res_e2_steam_motor},
    {"id": "res_e2_saltpeter_sulfur", "era": "era2", "name": "硝石与硫磺化工桶","en": "Sulfur & Saltpeter Drums",  "desc": "黄带钢桶盛装明黄天然硫磺与雪白结晶硝石。", "builder": build_res_e2_saltpeter_sulfur},
    {"id": "res_e2_gunpowder",        "era": "era2", "name": "铁箍黑火药木桶", "en": "Hazard Black Powder Kegs",   "desc": "铁箍配醒目红色易燃环带的黑火药桶组。", "builder": build_res_e2_gunpowder},
    {"id": "res_e2_lightbulb",        "era": "era2", "name": "电灯泡防震木箱", "en": "Incandescent Lightbulb Crate","desc": "分格木箱嵌装四枚铜螺口发光玻璃电灯泡。", "builder": build_res_e2_lightbulb},
    {"id": "res_e2_fertilizer",       "era": "era2", "name": "化肥麻袋栈板",   "en": "Agricultural Fertilizer Bags","desc": "绿色农化标识三层化肥包装袋托盘。", "builder": build_res_e2_fertilizer},

    # Era 3 Modern Photo-Referenced High-Detail Products (25)
    {"id": "res_e3_container_20ft",     "era": "era3", "name": "20尺ISO海运集装箱",   "en": "ISO 20ft Corrugated Container", "desc": "查图重做：18道梯形深瓦楞侧板/顶板、8角三孔标准角件、双开箱门与4根外置门锁杆把手。", "builder": build_res_e3_container_20ft},
    {"id": "res_e3_ibc_tote",           "era": "era3", "name": "1000L镀锌管笼IBC吨桶","en": "Caged 1000L Chemical IBC Tote", "desc": "查图重做：纵横圆管焊接镀锌网格护笼、半透明内胆可见紫酸液位、红透气盖与底部S60蝶阀。", "builder": build_res_e3_ibc_tote},
    {"id": "res_e3_oil_barrel",         "era": "era3", "name": "200L滚筋钢制石油桶组","en": "200L Ribbed Steel Oil Drums",   "desc": "查图重做：双道冲压滚筋、卷边顶底凸缘、大小双透气注油螺塞与打包钢带托盘。", "builder": build_res_e3_oil_barrel},
    {"id": "res_e3_silicon_wafer",      "era": "era3", "name": "300mm晶圆FOUP统集盒", "en": "300mm Cleanroom Wafer FOUP",    "desc": "查图重做：半透明洁净盒、顶部AMHS天车蘑菇抓取法兰、侧提手、梳齿槽与8片12寸单晶硅圆片。", "builder": build_res_e3_silicon_wafer},
    {"id": "res_e3_pcb_board",          "era": "era3", "name": "高精显卡/主板级PCB",  "en": "Multi-Layer GPU Gold-Finger PCB","desc": "查图重做：18pin防呆PCIe金手指、镜面BGA核心+6颗显存、6相供电电感电容、铜热管散热鳍片与I/O挡板。", "builder": build_res_e3_pcb_board},
    {"id": "res_e3_microchip",          "era": "era3", "name": "CoWoS张量芯片/TPU盘", "en": "CoWoS AI TPU Chiplet Tray",     "desc": "查图重做：JEDEC防静电格栅盘、硅中介层、双AI计算核环绕4组HBM3显存堆叠与金属加固框。", "builder": build_res_e3_microchip},
    {"id": "res_e3_lithium_battery",    "era": "era3", "name": "CTP液冷动力锂电池包", "en": "CTP Liquid-Cooled EV Battery",  "desc": "查图重做：挤压铝水冷底板、12联蓝铝方壳电芯、激光焊紫铜串联母排、BMS软板与HVIL橙色高压插头。", "builder": build_res_e3_lithium_battery},
    {"id": "res_e3_precision_cnc",      "era": "era3", "name": "五轴联动数控加工中心","en": "5-Axis CNC Machining Center",   "desc": "查图重做：斜视玻璃推拉门防护舱、内部双轴摇篮转台与高速电主轴、圆盘自动刀库与悬臂数控操作台。", "builder": build_res_e3_precision_cnc},
    {"id": "res_e3_tnt_crate",          "era": "era3", "name": "开盖军规TNT爆破箱",   "en": "Military TNT Dynamite Crate",   "desc": "查图重做（淘汰原60面盒）：棱筋军规防爆箱、包钢护角锁扣、开盖内露圆柱TNT药柱捆与黄铜雷管排。", "builder": build_res_e3_tnt_crate},
    {"id": "res_e3_medicine_box",       "era": "era3", "name": "主动温控疫苗医药冷链箱","en": "Active Cold-Chain Pharma Box", "desc": "查图重做（淘汰原72面盒）：嵌入式数字温控屏与制冷百叶、开盖内露蓝冰冷排与15支玻璃抗生素西林瓶。", "builder": build_res_e3_medicine_box},
    {"id": "res_e3_solar_panel",        "era": "era3", "name": "双玻单晶光伏板A字架", "en": "PERC Solar PV A-Frame Rack",    "desc": "查图重做：阳极铝框、单晶硅电池矩阵银色主栅线分格、背面IP68接线盒与镀锌A字防倾运输架。", "builder": build_res_e3_solar_panel},
    {"id": "res_e3_appliance_box",      "era": "era3", "name": "现代滚筒洗衣机与智能家电","en": "Smart Drum Washer & Fridge",  "desc": "查图重做：告别纯纸箱，直现镀铬玻璃圆窗滚筒洗衣机、变频空调外机风扇与双开门智能冰箱实物。", "builder": build_res_e3_appliance_box},
    {"id": "res_e3_titanium_alloy",     "era": "era3", "name": "海绵钛铸锭与航发叶盘","en": "VAR Titanium Ingot & Blisk",    "desc": "查图重做：真空电弧重熔钛合金大圆锭 + 18叶片五轴铣削航空发动机宽弦整体叶盘（Blisk）。", "builder": build_res_e3_titanium_alloy},
    {"id": "res_e3_uranium_rod",        "era": "era3", "name": "压水堆核燃料组件与铅罐","en": "PWR Fuel Assembly & Lead Cask","desc": "查图重做：5×5锆合金核燃料棒束+4层定位格架+压紧弹簧管座，配带8道散热鳍片的防辐射铅转运罐。", "builder": build_res_e3_uranium_rod},
    {"id": "res_e3_rubber_tire",        "era": "era3", "name": "人字胎纹工程巨胎总成","en": "Off-Road Chevron Radial Tires", "desc": "查图重做：立体交错人字越野胎面花纹块、黄色合金轮毂与10孔轮毂紧固螺栓细节。", "builder": build_res_e3_rubber_tire},
    {"id": "res_e3_plastic_pellets",    "era": "era3", "name": "太空吨袋与透明仓塑料粒","en": "FIBC Jumbo Bag & Pellet Hopper","desc": "查图重做：四角吊环工业FIBC太空吨袋 + 不锈钢支架透明亚克力抽检料仓内见白色聚合物颗粒。", "builder": build_res_e3_plastic_pellets},
    {"id": "res_e3_asphalt_block",      "era": "era3", "name": "伴热夹套改性沥青罐箱","en": "Thermal-Jacketed Bitumen Tank", "desc": "查图重做：橙色ISO罐式集装箱框架、不锈钢保温沥青罐体、顶部人孔法兰、爬梯与排料阀。", "builder": build_res_e3_asphalt_block},
    {"id": "res_e3_v8_diesel_engine",   "era": "era3", "name": "双涡轮V8重柴内燃机总成","en": "Twin-Turbo V8 Diesel Engine", "desc": "补齐科技树 e3_ice：V型八缸缸体、红色气门室盖、双废气涡轮增压器、中冷管、水箱风扇与飞轮。", "builder": build_res_e3_v8_diesel_engine},
    {"id": "res_e3_hydraulic_excavator","era": "era3", "name": "现代履带式液压挖掘机","en": "Tracked Hydraulic Excavator",   "desc": "补齐科技树 e3_mine2：履带行走底盘、全景驾驶室、铰接动臂斗杆、镀铬液压油缸与五齿岩石铲斗。", "builder": build_res_e3_hydraulic_excavator},
    {"id": "res_e3_mining_dump_truck",  "era": "era3", "name": "百吨级矿用自卸巨卡",  "en": "100-Ton Mining Haul Truck",     "desc": "补齐科技树 e3_mine2：双后轮工程巨胎、散热格栅登车梯、偏置防滚驾驶室与加强筋满载矿石举升斗。", "builder": build_res_e3_mining_dump_truck},
    {"id": "res_e3_heavy_tbm",          "era": "era3", "name": "全断面硬岩穿山盾构机","en": "Full-Face Tunnel Boring Machine","desc": "补齐科技树 e3_tbm：镶嵌24把合金滚刀的旋转大刀盘（独立子节点）、盾体、12组推进液压缸与螺旋出土机。", "builder": build_res_e3_heavy_tbm},
    {"id": "res_e3_passenger_airliner", "era": "era3", "name": "现代双发宽体干线客机","en": "Widebody Twin-Jet Airliner",    "desc": "补齐科技树 e3_aviation：流线机头风挡、翼下双大涵道比涡扇发动机、融合翼梢小翼与前三点起落架。", "builder": build_res_e3_passenger_airliner},
    {"id": "res_e3_cargo_drone",        "era": "era3", "name": "八旋翼重载工业无人机","en": "Heavy Octocopter Cargo Drone",  "desc": "补齐科技树 e3_drone_net：八轴碳纤机臂、护圈螺旋桨、前视激光雷达球与腹部快拆智能货箱。", "builder": build_res_e3_cargo_drone},
    {"id": "res_e3_omnic_robot",        "era": "era3", "name": "世界模型双足智械机器人","en": "Bipedal World-Model Omnic",   "desc": "补齐科技树 e3_world_model：1.82m钛白仿生双足机体、胸口环形青光核心、多自由度机械臂与传感器面罩。", "builder": build_res_e3_omnic_robot},
    {"id": "res_e3_gps_satellite",      "era": "era3", "name": "金色隔热膜GPS导航卫星","en": "Gold-MLI GPS Satellite",       "desc": "补齐科技树 e3_rocket：金色聚酰亚胺隔热膜八角星体、12单元L波段螺旋导航天线阵、高增益锅与双太阳翼。", "builder": build_res_e3_gps_satellite},
]
