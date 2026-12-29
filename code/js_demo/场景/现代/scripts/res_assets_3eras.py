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


# ==================== ERA 3: MODERN CONVEYOR & PORT PRODUCTS (17) ====================

def build_res_e3_oil_barrel():
    b = ModernBuilder("res_e3_oil_barrel", "Era 3 Standard 200L Ribbed Steel Oil & Diesel Drums (4-Pack)")
    z0 = _pallet(b, 1.22, 1.22, 0.12, mat="ind_blue")
    cfgs = [(-0.28, -0.28, "steel_dark", "safety_yellow"), (0.28, -0.28, "ind_blue", "clean_white"),
            (-0.28, 0.28, "safety_yellow", "steel_dark"), (0.28, 0.28, "hazard_red", "clean_white")]
    for sx, sy, m_body, m_band in cfgs:
        b.cyl(0.25, 0.84, x=sx, y=sy, z0=z0, segs=14, mat=m_body, grp="drums")
        for hz in (0.24, 0.56):
            b.pipe(0.265, 0.245, 0.05, x=sx, y=sy, z0=z0 + hz, segs=14, mat=m_band, grp="drums")
    return b.build()


def build_res_e3_ibc_tote():
    b = ModernBuilder("res_e3_ibc_tote", "Era 3 Caged 1000L Chemical IBC Tote Tank with Sight Fluid & Valve")
    z0 = _pallet(b, 1.22, 1.12, 0.14, mat="steel_dark")
    # Translucent chemical HDPE tank inner body glowing slightly with cyan/purple chemical fluid!
    b.box(1.06, 0.96, 0.86, x=0, y=0, z0=z0, mat="glass_sight", grp="tank")
    b.box(0.98, 0.88, 0.64, x=0, y=0, z0=z0 + 0.04, mat="fl_acid", grp="fluid")
    # Iconic galvanized tubular steel outer protective cage!
    for sx in (-0.54, 0.0, 0.54):
        for sy in (-0.49, 0.49):
            b.box(0.05, 0.05, 0.88, x=sx, y=sy, z0=z0, mat="alu_silver", grp="cage")
    for hz in (0.22, 0.54, 0.84):
        b.box(1.12, 1.02, 0.04, x=0, y=0, z0=z0 + hz, mat="alu_silver", grp="cage")
    # Top red fill cap & bottom drain valve
    b.cyl(0.14, 0.10, x=0, y=0, z0=z0 + 0.86, segs=10, mat="hazard_red", grp="valve")
    b.cyl(0.08, 0.16, x=0, y=-0.52, z0=z0 + 0.12, segs=8, axis="y", mat="ind_blue", grp="valve")
    return b.build()


def build_res_e3_plastic_pellets():
    b = ModernBuilder("res_e3_plastic_pellets", "Era 3 Polymer PE Plastic Pellet Bags on Blue Euro-Pallet")
    z0 = _pallet(b, 1.24, 1.16, 0.12, mat="ind_blue")
    for layer in range(4):
        lz = z0 + layer * 0.16
        for ix in (-0.31, 0.31):
            for iy in (-0.26, 0.26):
                b.box(0.55, 0.44, 0.14, x=ix, y=iy, z0=lz, mat="clean_white", grp="bags")
                b.box(0.32, 0.16, 0.15, x=ix, y=iy, z0=lz, mat="ind_blue" if layer % 2 == 0 else "led_cyan", grp="bags")
    return b.build()


def build_res_e3_rubber_tire():
    b = ModernBuilder("res_e3_rubber_tire", "Era 3 Stacked Synthetic Rubber Treaded Heavy Vehicle Tires")
    z0 = _pallet(b, 1.20, 1.20, 0.12, mat="steel_slate")
    for k in range(3):
        tz = z0 + k * 0.28
        b.pipe(0.50, 0.26, 0.25, x=0, y=0, z0=tz, segs=16, mat="rubber_belt", grp="tires")
        b.pipe(0.52, 0.48, 0.14, x=0, y=0, z0=tz + 0.05, segs=16, mat="steel_dark", grp="tires")
    return b.build()


def build_res_e3_asphalt_block():
    b = ModernBuilder("res_e3_asphalt_block", "Era 3 Bitumen Asphalt Drum & Graded Aggregate Bin")
    z0 = _pallet(b, 1.22, 1.14, 0.12, mat="steel_dark")
    b.cyl(0.28, 0.78, x=-0.30, y=0, z0=z0, segs=14, mat="fl_heavy", grp="bitumen")
    b.pipe(0.30, 0.27, 0.10, x=-0.30, y=0, z0=z0 + 0.36, segs=14, mat="safety_orange", grp="bitumen")
    b.box(0.56, 0.86, 0.56, x=0.28, y=0, z0=z0, mat="asphalt_dark", grp="aggregate")
    b.box(0.52, 0.80, 0.10, x=0.28, y=0, z0=z0 + 0.54, mat="asphalt_line", grp="aggregate")
    return b.build()


def build_res_e3_tnt_crate():
    b = ModernBuilder("res_e3_tnt_crate", "Era 3 Military-Spec Industrial TNT Blasting Explosives Crate")
    b.box(1.16, 0.88, 0.64, x=0, y=0, z0=0, mat="hazard_red", grp="crate")
    b.box(1.22, 0.94, 0.12, x=0, y=0, z0=0.06, mat="steel_dark", grp="crate")
    b.box(1.22, 0.94, 0.12, x=0, y=0, z0=0.48, mat="steel_dark", grp="crate")
    # High-visibility yellow explosive diamond stripe on front/back!
    b.box(0.52, 0.92, 0.26, x=0, y=0, z0=0.20, mat="safety_yellow", grp="warning")
    b.box(0.22, 0.95, 0.22, x=0, y=0, z0=0.22, mat="steel_dark", grp="warning")
    return b.build()


def build_res_e3_medicine_box():
    b = ModernBuilder("res_e3_medicine_box", "Era 3 Sterile Cold-Chain Pharmaceutical Bio-Container")
    b.box(1.14, 0.88, 0.66, x=0, y=0, z0=0, mat="clean_white", grp="box")
    b.box(1.18, 0.92, 0.14, x=0, y=0, z0=0.56, mat="clean_blue", grp="box")
    # Crisp red medical cross emblem on front, back & top!
    b.box(0.42, 0.92, 0.12, x=0, y=0, z0=0.28, mat="hazard_red", grp="cross")
    b.box(0.12, 0.92, 0.42, x=0, y=0, z0=0.13, mat="hazard_red", grp="cross")
    b.box(0.42, 0.12, 0.04, x=0, y=0, z0=0.70, mat="hazard_red", grp="cross")
    b.box(0.12, 0.42, 0.04, x=0, y=0, z0=0.70, mat="hazard_red", grp="cross")
    return b.build()


def build_res_e3_silicon_wafer():
    b = ModernBuilder("res_e3_silicon_wafer", "Era 3 12-Inch Monocrystalline Silicon Wafer FOUP Cleanroom Pod")
    # Cleanroom white-and-cyan FOUP wafer carrier frame exposing shimmering stacked rainbow silicon wafers!
    b.box(1.16, 1.06, 0.14, x=0, y=0, z0=0, mat="clean_white", grp="foup")
    b.box(1.16, 1.06, 0.14, x=0, y=0, z0=0.72, mat="clean_white", grp="foup")
    for sx in (-0.52, 0.52):
        for sy in (-0.46, 0.46):
            b.box(0.12, 0.12, 0.72, x=sx, y=sy, z0=0.06, mat="clean_blue", grp="foup")
    # 5 Gleaming Iridescent Blue-Violet Monocrystalline 300mm Silicon Wafer Discs stacked visibly inside!
    for k in range(5):
        b.cyl(0.44, 0.045, x=0, y=0, z0=0.18 + k * 0.11, segs=20, mat="wafer_irid", grp="wafers")
    b.box(0.42, 0.18, 0.10, x=0, y=0, z0=0.86, mat="led_cyan", grp="foup")
    return b.build()


def build_res_e3_pcb_board():
    b = ModernBuilder("res_e3_pcb_board", "Era 3 High-Density SMT Printed Circuit Board (PCB) Tray")
    # ESD anti-static black carrier frame cradling a hyper-detailed green gold-finger PCB!
    b.box(1.24, 1.02, 0.12, x=0, y=0, z0=0, mat="steel_dark", grp="tray")
    # Vivid Solder-Mask Emerald Green PCB Substrate
    b.box(1.12, 0.88, 0.08, x=0, y=0, z0=0.12, mat="pcb_green", grp="pcb")
    # Iconic Golden PCIe Edge-Connector Gold Fingers along -Y edge!
    fingers = [(-0.42 + i * 0.09, -0.43, 0.20) for i in range(10)]
    b.inst(f"box(0.055, 0.12, 0.025, z0=0) | {b.m('gold_bar')}", fingers, grp="gold_fingers", tag="gf")
    # Main Black QFP Processor IC + Secondary Memory Chips + Copper/Gold Traces + Capacitors!
    b.box(0.36, 0.36, 0.10, x=-0.16, y=0.06, z0=0.20, mat="charcoal", grp="ics")
    b.box(0.24, 0.24, 0.03, x=-0.16, y=0.06, z0=0.30, mat="alu_silver", grp="ics")
    b.box(0.22, 0.34, 0.08, x=0.28, y=0.10, z0=0.20, mat="charcoal", grp="ics")
    b.box(0.56, 0.04, 0.02, x=0.05, y=-0.18, z0=0.20, mat="gold_bar", grp="traces")
    b.box(0.04, 0.44, 0.02, x=0.08, y=0.04, z0=0.20, mat="gold_bar", grp="traces")
    caps = [(0.34, -0.22, 0.20), (0.44, -0.22, 0.20), (-0.42, 0.26, 0.20)]
    b.inst(f"cyl(0.05, 0.14, segs=8, z0=0) | {b.m('alu_silver')}", caps, grp="caps", tag="cp")
    return b.build()


def build_res_e3_microchip():
    b = ModernBuilder("res_e3_microchip", "Era 3 Packaged Microprocessor & AI TPU Carrier Tray (4-Pack)")
    b.box(1.20, 1.20, 0.14, x=0, y=0, z0=0, mat="steel_dark", grp="esd_tray")
    for sx in (-0.28, 0.28):
        for sy in (-0.28, 0.28):
            # Green/teal ceramic substrate + gleaming golden leadframe pins + silver IHS heat spreader + cyan core mark!
            b.box(0.46, 0.46, 0.08, x=sx, y=sy, z0=0.14, mat="ind_teal", grp="chips")
            b.box(0.50, 0.36, 0.04, x=sx, y=sy, z0=0.15, mat="gold_bar", grp="chips")
            b.box(0.36, 0.50, 0.04, x=sx, y=sy, z0=0.15, mat="gold_bar", grp="chips")
            b.box(0.32, 0.32, 0.08, x=sx, y=sy, z0=0.22, mat="alu_silver", grp="chips")
            b.box(0.14, 0.14, 0.03, x=sx, y=sy, z0=0.30, mat="led_cyan", grp="chips")
    return b.build()


def build_res_e3_lithium_battery():
    b = ModernBuilder("res_e3_lithium_battery", "Era 3 EV & Grid Lithium-Ion Prismatic Battery Module Pack")
    b.box(1.22, 0.96, 0.14, x=0, y=0, z0=0, mat="steel_dark", grp="frame")
    # 6 Blue-Anodized Aluminum Prismatic Cells + Copper Busbars + High-Voltage Orange Connector!
    for k in range(6):
        cx = -0.45 + k * 0.18
        b.box(0.15, 0.84, 0.48, x=cx, y=0, z0=0.14, mat="ind_blue", grp="cells")
        b.box(0.14, 0.78, 0.04, x=cx, y=0, z0=0.62, mat="alu_silver", grp="cells")
    b.box(1.12, 0.10, 0.05, x=0, y=-0.26, z0=0.65, mat="copper_bus", grp="busbars")
    b.box(1.12, 0.10, 0.05, x=0, y=0.26, z0=0.65, mat="copper_bus", grp="busbars")
    b.box(0.28, 0.24, 0.22, x=0.46, y=-0.42, z0=0.38, mat="safety_orange", grp="hv_plug")
    b.box(0.24, 0.08, 0.10, x=-0.40, y=-0.48, z0=0.42, mat="led_green", grp="hv_plug")
    return b.build()


def build_res_e3_solar_panel():
    b = ModernBuilder("res_e3_solar_panel", "Era 3 Tilted Monocrystalline Photovoltaic Solar Panel Rack")
    z0 = _pallet(b, 1.24, 1.12, 0.12, mat="alu_silver")
    # 3 stacked tilted sapphire-blue solar panels with silver aluminum frames & gridlines!
    for k in range(3):
        py = -0.26 + k * 0.26
        b.box(1.14, 0.08, 0.82, x=0, y=py, z0=z0 + 0.04, mat="alu_silver", grp="panels", rot=(16, 0, 0))
        b.box(1.06, 0.10, 0.74, x=0, y=py, z0=z0 + 0.08, mat="glass_solar", grp="panels", rot=(16, 0, 0))
    return b.build()


def build_res_e3_titanium_alloy():
    b = ModernBuilder("res_e3_titanium_alloy", "Era 3 Aerospace Titanium Alloy Billet & Turbine Blisk Assembly")
    z0 = _pallet(b, 1.20, 1.12, 0.12, mat="steel_dark")
    # Forged titanium cylindrical billets (-X) + precision CNC turbine impeller (+X)
    b.cyl(0.18, 0.92, x=-0.30, y=0, z0=z0 + 0.18, segs=14, axis="y", mat="titanium_sheen", grp="billets")
    b.cyl(0.18, 0.92, x=0.06, y=0, z0=z0 + 0.18, segs=14, axis="y", mat="titanium_sheen", grp="billets")
    b.cyl(0.18, 0.92, x=-0.12, y=0, z0=z0 + 0.48, segs=14, axis="y", mat="alu_silver", grp="billets")
    b.cyl(0.24, 0.44, x=0.38, y=0, z0=z0, segs=14, mat="titanium_sheen", grp="turbine")
    b.pipe(0.28, 0.22, 0.10, x=0.38, y=0, z0=z0 + 0.32, segs=14, mat="led_cyan", grp="turbine")
    return b.build()


def build_res_e3_precision_cnc():
    b = ModernBuilder("res_e3_precision_cnc", "Era 3 Modern CNC Robotics & Industrial Actuator Assembly")
    z0 = _pallet(b, 1.22, 1.12, 0.12, mat="steel_dark")
    b.box(0.92, 0.82, 0.42, x=-0.06, y=0, z0=z0, mat="clean_white", grp="chassis")
    b.box(0.96, 0.86, 0.12, x=-0.06, y=0, z0=z0 + 0.36, mat="safety_orange", grp="chassis")
    # Articulated miniature industrial robot arm folded neatly on pallet!
    b.cyl(0.18, 0.26, x=0.0, y=0, z0=z0 + 0.46, segs=10, mat="safety_orange", grp="arm")
    b.tube([(0.0, 0, z0 + 0.68), (-0.24, 0, z0 + 1.02), (0.34, 0, z0 + 0.96)], r=0.09, mat="safety_orange", grp="arm")
    b.box(0.18, 0.18, 0.18, x=0.38, y=0, z0=z0 + 0.84, mat="steel_dark", grp="arm")
    return b.build()


def build_res_e3_appliance_box():
    b = ModernBuilder("res_e3_appliance_box", "Era 3 Retail Consumer Electronics & Appliance Pallet")
    z0 = _pallet(b, 1.24, 1.16, 0.12)
    b.box(0.56, 0.52, 0.72, x=-0.28, y=-0.24, z0=z0, mat="cardboard", grp="boxes")
    b.box(0.56, 0.52, 0.72, x=0.28, y=-0.24, z0=z0, mat="clean_white", grp="boxes")
    b.box(0.56, 0.52, 0.62, x=-0.28, y=0.28, z0=z0, mat="clean_white", grp="boxes")
    b.box(0.56, 0.52, 0.62, x=0.28, y=0.28, z0=z0, mat="cardboard", grp="boxes")
    # Crisp printed blue shipping barcode strips
    b.box(0.28, 0.04, 0.18, x=-0.28, y=-0.51, z0=z0 + 0.42, mat="ind_blue", grp="labels")
    b.box(0.28, 0.04, 0.18, x=0.28, y=-0.51, z0=z0 + 0.42, mat="ind_teal", grp="labels")
    return b.build()


def build_res_e3_uranium_rod():
    b = ModernBuilder("res_e3_uranium_rod", "Era 3 Enriched Uranium Nuclear Fuel Rod Assembly & Lead Cask")
    b.box(1.16, 1.16, 0.16, x=0, y=0, z0=0, mat="safety_yellow", grp="base")
    b.box(1.06, 1.06, 0.18, x=0, y=0, z0=0.14, mat="steel_dark", grp="base")
    # 3x3 Metallic Zirconium Fuel Rod Grid Glowing Vivid Cherenkov/Nuclear Green!
    rods = [(-0.26 + ix * 0.26, -0.26 + iy * 0.26, 0.30) for ix in range(3) for iy in range(3)]
    b.inst(f"cyl(0.065, 0.88, segs=10, z0=0) | {b.m('led_green')}", rods, grp="fuel_rods", tag="ur")
    # Spacer grids + top lifting nozzle
    for hz in (0.56, 0.86, 1.14):
        b.box(0.76, 0.76, 0.06, x=0, y=0, z0=hz, mat="alu_silver", grp="grid")
    return b.build()


def build_res_e3_container_20ft():
    b = ModernBuilder("res_e3_container_20ft", "Era 3 Corrugated ISO 20ft Intermodal Shipping Container (Detailed)")
    # Scaled 2.44m x 6.06m x 2.59m authentic ISO shipping container (or 1:1 true world scale!)
    b.box(6.06, 2.44, 2.59, x=0, y=0, z0=0, mat="ind_blue", grp="shell")
    # Side corrugation vertical ribs along both +/-Y walls!
    ribs = [(-2.65 + i * 0.44, sy, 0.16) for i in range(13) for sy in (-1.24, 1.24)]
    b.inst(f"box(0.14, 0.08, 2.26, z0=0) | {b.m('clean_blue')}", ribs, grp="ribs", tag="cr")
    # 8 Heavy Cast-Steel ISO Corner Twist-Lock Castings + Twin Rear Doors + Locking Rods!
    corners = [(sx, sy, sz) for sx in (-2.96, 2.96) for sy in (-1.16, 1.16) for sz in (0.0, 2.40)]
    b.inst(f"box(0.22, 0.22, 0.22, z0=0) | {b.m('steel_dark')}", corners, grp="corners", tag="cn")
    for sy in (-0.42, -0.14, 0.14, 0.42):
        b.cyl(0.035, 2.32, x=3.06, y=sy, z0=0.14, segs=6, mat="alu_silver", grp="doors")
    b.box(2.2, 2.52, 0.42, x=-0.4, y=0, z0=1.35, mat="clean_white", grp="logo")
    return b.build()


RESOURCES_3ERAS_SPECS = [
    # Era 1 Medieval (15)
    {"id": "res_e1_wood",         "era": "era1", "name": "捆扎原木垛",       "en": "Bundled Timber Logs",        "desc": "带树皮与切面年轮、双麻绳捆扎的中世纪伐木场原木垛。", "builder": build_res_e1_wood},
    {"id": "res_e1_plank",        "era": "era1", "name": "标准锯切木板垛",   "en": "Sawn Timber Plank Stack",    "desc": "带隔条通风垫木的四层标准锯木板栈板。", "builder": build_res_e1_plank},
    {"id": "res_e1_charcoal",     "era": "era1", "name": "炭篓高热木炭",     "en": "Woven Charcoal Basket",      "desc": "木箍编织篓满载不规则乌黑块炭，中世纪冶炼能源总阀。", "builder": build_res_e1_charcoal},
    {"id": "res_e1_stone",        "era": "era1", "name": "凿毛方石料垛",     "en": "Dressed Ashlar Stone Stack", "desc": "采石场规整切割的灰白砌筑方石栈板。", "builder": build_res_e1_stone},
    {"id": "res_e1_clay",         "era": "era1", "name": "木框湿粘土",       "en": "Molded Red Clay Crate",      "desc": "加固木箱盛装赤褐可塑粘土与坯块。", "builder": build_res_e1_clay},
    {"id": "res_e1_brick",        "era": "era1", "name": "窑烧红砖垛",       "en": "Kiln-Fired Red Brick Stack", "desc": "四层交错码放的高温烧制红砖立方垛。", "builder": build_res_e1_brick},
    {"id": "res_e1_iron_ore",     "era": "era1", "name": "赤铁矿石筐",       "en": "Raw Hematite Iron Ore Crate","desc": "铁箍矿箱盛装赤铁矿晶簇与围岩矿块。", "builder": build_res_e1_iron_ore},
    {"id": "res_e1_iron_ingot",   "era": "era1", "name": "熟铁锭金字塔",     "en": "Forged Iron Ingot Stack",    "desc": "块炼炉冶炼后交错叠放的金属熟铁锭。", "builder": build_res_e1_iron_ingot},
    {"id": "res_e1_iron_tool",    "era": "era1", "name": "铁器工具木箱",     "en": "Blacksmith Iron Tool Crate", "desc": "插放锻铁镐头、铁锤与硬木手柄的工匠工具箱。", "builder": build_res_e1_iron_tool},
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

    # Era 3 Modern (17)
    {"id": "res_e3_oil_barrel",       "era": "era3", "name": "200L 钢制石油桶组","en": "200L Steel Oil & Diesel Drums","desc": "蓝/黑/黄/红四色带加强筋标准工业油桶托盘。", "builder": build_res_e3_oil_barrel},
    {"id": "res_e3_ibc_tote",         "era": "era3", "name": "IBC 镀锌笼化工吨桶","en": "Caged 1000L Chemical IBC Tote","desc": "镀锌钢管笼包裹透明液胆，清晰可见紫色化工酸液与排液阀。", "builder": build_res_e3_ibc_tote},
    {"id": "res_e3_plastic_pellets",  "era": "era3", "name": "聚合塑料颗粒栈板", "en": "Polymer PE Pellet Bags",     "desc": "蓝色欧标托盘码放白色聚乙烯塑料粒料袋。", "builder": build_res_e3_plastic_pellets},
    {"id": "res_e3_rubber_tire",      "era": "era3", "name": "合成橡胶轮胎栈",   "en": "Synthetic Rubber Tire Stack","desc": "三层带胎纹重型工程车辆橡胶轮胎叠柱。", "builder": build_res_e3_rubber_tire},
    {"id": "res_e3_asphalt_block",    "era": "era3", "name": "改性沥青与骨料箱", "en": "Bitumen Drum & Asphalt Bin", "desc": "深棕重油沥青桶配热拌沥青碎石料槽。", "builder": build_res_e3_asphalt_block},
    {"id": "res_e3_tnt_crate",        "era": "era3", "name": "工业 TNT 爆破军规箱","en": "Industrial TNT Blasting Crate","desc": "红黑钢箍配黄黑爆炸菱形警示标的爆破箱。", "builder": build_res_e3_tnt_crate},
    {"id": "res_e3_medicine_box",     "era": "era3", "name": "冷链无菌医药箱",   "en": "Cold-Chain Pharma Box",      "desc": "白蓝恒温医疗箱体带立体红十字徽标。", "builder": build_res_e3_medicine_box},
    {"id": "res_e3_silicon_wafer",    "era": "era3", "name": "12寸单晶硅晶圆提篮","en": "300mm Silicon Wafer FOUP",  "desc": "洁净室 FOUP 载具，内部五片蓝紫金属光泽单晶硅晶圆清晰可见。", "builder": build_res_e3_silicon_wafer},
    {"id": "res_e3_pcb_board",        "era": "era3", "name": "SMT 精密 PCB 电路板","en": "SMT Gold-Finger PCB Board", "desc": "防静电托盘承托翠绿阻焊板、金色金手指、黑色主控IC、金铜走线与铝电容。", "builder": build_res_e3_pcb_board},
    {"id": "res_e3_microchip",        "era": "era3", "name": "微芯片与 TPU 载盘", "en": "Microchip & AI TPU Tray",   "desc": "四颗陶瓷基板+金引脚+金属散热盖+青光核心标微处理器载盘。", "builder": build_res_e3_microchip},
    {"id": "res_e3_lithium_battery",  "era": "era3", "name": "动力锂电池模组包", "en": "EV Lithium Battery Module",  "desc": "六联蓝铝方形电芯、双排铜母排与橙色高压接插件。", "builder": build_res_e3_lithium_battery},
    {"id": "res_e3_solar_panel",      "era": "era3", "name": "单晶硅光伏板栈架", "en": "Solar Photovoltaic Panel Rack","desc": "铝框倾斜运输架叠装三片深蓝单晶硅太阳能电池板。", "builder": build_res_e3_solar_panel},
    {"id": "res_e3_titanium_alloy",   "era": "era3", "name": "航空钛合金与涡轮件","en": "Aerospace Titanium Alloy",  "desc": "银紫光泽钛合金棒坯与精密数控涡轮叶盘。", "builder": build_res_e3_titanium_alloy},
    {"id": "res_e3_precision_cnc",    "era": "era3", "name": "工业机器人与数控模块","en": "CNC Robotics Actuator Unit","desc": "白橙涂装精密机械臂与自动化执行器总成。", "builder": build_res_e3_precision_cnc},
    {"id": "res_e3_appliance_box",    "era": "era3", "name": "现代消费电子包装栈","en": "Consumer Electronics Pallet","desc": "带蓝色条码标签的现代家电与消费品标准纸箱栈板。", "builder": build_res_e3_appliance_box},
    {"id": "res_e3_uranium_rod",      "era": "era3", "name": "核燃料棒栅格组件", "en": "Enriched Uranium Fuel Rods", "desc": "黄黑防辐射基座+九根翠绿发光锆合金核燃料棒束。", "builder": build_res_e3_uranium_rod},
    {"id": "res_e3_container_20ft",   "era": "era3", "name": "20尺标准海运集装箱","en": "ISO 20ft Shipping Container","desc": "真实瓦楞波纹侧壁、八角锁孔、双开门锁定杆的现代海运标准集装箱。", "builder": build_res_e3_container_20ft},
]
