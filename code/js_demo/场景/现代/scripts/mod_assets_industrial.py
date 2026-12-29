# -*- coding: utf-8 -*-
"""
mod_assets_industrial.py — 16 High-Detail Era 3 Modern Industrial, Energy, CoI Ported Facilities & Logistics Hubs
Reworked with real-world architectural & mechanical anatomy (zero blocky placeholders).
Every industrial facility includes standardized Captain-of-Industry physical ports:
  - Flat Belt Ports (Yellow Frame + Cyan/Amber LED)
  - U-Bulk Loose Chute Ports (Orange Frame)
  - Flanged Fluid Pipe Sockets (Color-coded ISO collar + Sight Glass stub)
"""
import math
from sculta_mod_kit import ModernBuilder, f


def build_mod_chlor_alkali_plant():
    b = ModernBuilder("chlor_alkali", "Era 3 Industrial Chlor-Alkali Brine Electrolysis Plant (e3_electrolysis, ~22m x 16m x 11m)")
    b.pad(21.6, 15.6, 0.28)
    # High-current DC Rectifier & Membrane Cell Room Hall (+Y rear)
    b.steel_hall(14.0, 7.2, 6.2, x=-2.2, y=2.6, z0=0.28, wall_mat="steel_light", accent_mat="ind_teal", bays_x=5, bays_y=2, grp="cell_hall")
    # Heavy Transformer Yard + Copper Busbar Bridge carrying 100kA DC into membrane cells
    b.box(4.6, 4.4, 3.8, x=7.4, y=2.6, z0=0.28, mat="steel_slate", grp="rectifier")
    for rf in range(5):
        b.box(0.14, 4.7, 3.2, x=5.5 + rf * 0.95, y=2.6, z0=0.45, mat="steel_dark", grp="rectifier")
    for bx_i in (6.4, 7.4, 8.4):
        b.cyl(0.20, 1.35, x=bx_i, y=2.6, z0=4.08, segs=10, mat="clean_white", grp="rectifier")
    for by in (1.4, 2.6, 3.8):
        b.box(3.4, 0.28, 0.24, x=5.6, y=by, z0=3.2, mat="copper_bus", grp="busbars")
    # Twin vertical Gas Scrubbing & Drying Towers (-Y front): Yellow-Green Chlorine + Cyan Hydrogen
    b.process_column(-5.6, -4.2, 0.28, r=1.25, h=8.6, mat="steel_white", band_mat="fl_chlorine", decks=2, grp="cl2_tower")
    b.process_column(-1.2, -4.2, 0.28, r=1.15, h=7.8, mat="steel_white", band_mat="fl_gas", decks=2, grp="h2_tower")
    # Horizontal pressurized gas bullet tanks (+X front) with hemispherical heads & pressure relief valves
    for tx, fm in [(3.4, "fl_chlorine"), (6.8, "fl_gas")]:
        b.cyl(1.15, 4.2, x=tx, y=-4.2, z0=2.0, segs=16, axis="y", mat="steel_white", grp="tanks")
        b.sphere(1.15, x=tx, y=-6.3, z=2.0, segs=14, rings=8, scale=(1, 0.6, 1), mat="steel_white", grp="tanks")
        b.sphere(1.15, x=tx, y=-2.1, z=2.0, segs=14, rings=8, scale=(1, 0.6, 1), mat="steel_white", grp="tanks")
        b.pipe(1.22, 1.12, 0.55, x=tx, y=-4.2, z0=2.0, segs=16, mat=fm, grp="tanks", rot=(90, 0, 0))
        b.cyl(0.18, 0.65, x=tx, y=-4.2, z0=3.15, segs=8, mat="safety_yellow", grp="tanks")
        for sy in (-5.4, -3.0):
            b.box(1.7, 0.38, 1.35, x=tx, y=sy, z0=0.28, mat="conc_mid", grp="tanks")
    # Standardized CoI Pipe Ports
    b.port_pipe_socket(-9.2, 2.6, 1.55, face="-x", fluid_mat="fl_brine", io="in")
    b.port_pipe_socket(-5.6, -6.8, 1.55, face="-y", fluid_mat="fl_chlorine", io="out")
    b.port_pipe_socket(-1.2, -6.8, 1.55, face="-y", fluid_mat="fl_gas", io="out")
    b.sight_pipe_seg(-5.6, -2.8, 4.6, -5.6, -1.0, 4.6, r=0.26, fluid_mat="fl_chlorine")
    b.sight_pipe_seg(-1.2, -2.8, 4.6, -1.2, -1.0, 4.6, r=0.26, fluid_mat="fl_gas")
    return b.build()


def build_mod_lithium_battery_fab():
    b = ModernBuilder("lithium_fab", "Era 3 EV & Grid Lithium-Ion Battery Gigafactory (e2_libattery, ~26m x 18m x 12.5m)")
    b.pad(25.6, 17.6, 0.28)
    # Sleek Cleanroom Dry-Room White & Cobalt-Blue Electrode Coating + Cell Assembly Gigahall
    b.steel_hall(20.6, 10.8, 8.2, x=-0.6, y=1.4, z0=0.28, wall_mat="clean_white", accent_mat="ind_blue", bays_x=7, bays_y=3, grp="gigahall")
    # Rooftop Dry-Room Desiccant Dehumidifier Units + Stainless Duct Headers + Angled Solar Array
    b.cyl(0.42, 16.4, x=-0.6, y=3.9, z0=9.35, segs=12, axis="x", mat="alu_silver", grp="rooftop")
    for sx in (-6.8, -2.6, 1.6, 5.8):
        b.box(3.3, 2.2, 1.45, x=sx, y=2.5, z0=8.72, mat="steel_light", grp="rooftop")
        b.cyl(0.28, 1.4, x=sx, y=3.6, z0=9.35, segs=10, axis="y", mat="alu_silver", grp="rooftop")
        b.box(3.2, 2.4, 0.12, x=sx, y=-1.6, z0=9.05, mat="glass_solar", grp="rooftop", rot=(18, 0, 0))
        b.box(0.14, 0.14, 0.65, x=sx, y=-0.7, z0=8.72, mat="steel_slate", grp="rooftop")
    # Tall NMP Solvent Recovery Distillation Column + Electrolyte Silo Pair (+X side)
    b.process_column(11.1, 4.8, 0.28, r=0.95, h=10.2, mat="alu_silver", band_mat="ind_blue", decks=2, grp="nmp_recovery")
    for sy in (-1.4, 1.8):
        b.cyl(1.18, 6.4, x=11.2, y=sy, z0=0.28, segs=16, mat="alu_silver", grp="electrolyte")
        b.sphere(1.18, x=11.2, y=sy, z=6.68, segs=14, rings=8, scale=(1, 1, 0.55), mat="alu_silver", grp="electrolyte")
        b.pipe(1.24, 1.15, 0.45, x=11.2, y=sy, z0=4.8, segs=16, mat="fl_acid", grp="electrolyte")
    # Front Glass R&D Battery Formation Lab Mezzanine, Mullions & Glowing High-Voltage Pack Signage (-Y)
    b.box(9.6, 2.4, 5.2, x=-0.6, y=-4.8, z0=0.28, mat="glass_curtain", grp="front_lab")
    for mx in (-4.4, -2.5, -0.6, 1.3, 3.2):
        b.box(0.14, 2.52, 5.2, x=mx, y=-4.8, z0=0.28, mat="steel_dark", grp="front_lab")
    b.box(10.0, 2.7, 0.45, x=-0.6, y=-4.8, z0=5.48, mat="ind_blue", grp="front_lab")
    # Glowing 3-bar battery charge emblem on facade
    b.box(3.8, 0.18, 1.05, x=-0.6, y=-6.02, z0=6.35, mat="steel_dark", grp="signage")
    for bi, bm in [(-1.6, "led_green"), (-0.6, "led_cyan"), (0.4, "led_cyan")]:
        b.box(0.78, 0.22, 0.68, x=bi, y=-6.06, z0=6.53, mat=bm, grp="signage")
    # Standardized CoI Ports
    b.port_pipe_socket(-10.9, 4.2, 1.55, face="-x", fluid_mat="fl_acid", io="in")
    b.port_flat_belt(-10.9, -1.2, 0.28, face="-x", io="in")
    b.port_flat_belt(9.7, -3.4, 0.28, face="+x", io="out")
    b.port_flat_belt(5.6, -4.0, 0.28, face="-y", io="out")
    return b.build()


def build_mod_synthetic_rubber_plant():
    b = ModernBuilder("rubber_plant", "Era 3 Synthetic Rubber Polymerization & Tire Plant (e3_rubber, ~22m x 16m x 11.5m)")
    b.pad(21.6, 15.6, 0.28)
    # Vulcanization & Calendering Steel Hall (+X)
    b.steel_hall(12.4, 9.6, 6.8, x=3.2, y=1.0, z0=0.28, wall_mat="steel_light", accent_mat="safety_orange", bays_x=4, bays_y=3, grp="calender_hall")
    # Twin Polymerization Reactor Kettle Vessels + Overhead Condenser Pipe Bridge (-X)
    for ry in (-2.2, 2.2):
        b.process_column(-5.8, ry, 0.28, r=1.45, h=8.2, mat="steel_slate", band_mat="fl_naphtha", decks=2, grp="reactors")
        b.cyl(0.45, 1.1, x=-5.8, y=ry, z0=10.1, segs=10, mat="ind_blue", grp="reactors")  # top agitator motor!
    b.sight_pipe_seg(-4.4, -2.2, 3.8, -3.0, -2.2, 3.8, r=0.28, fluid_mat="fl_naphtha")
    b.sight_pipe_seg(-4.4, 2.2, 3.8, -3.0, 2.2, 3.8, r=0.28, fluid_mat="fl_steam")
    # Outdoor Steel Pallet Racks loaded with Vulcanized Heavy Radial Tires (-Y)
    b.box(7.8, 2.2, 0.14, x=0.4, y=-5.6, z0=0.28, mat="steel_slate", grp="tire_yard")
    for tx in (-2.4, -0.5, 1.4, 3.3):
        for k in range(4):
            b.pipe(0.76, 0.38, 0.34, x=tx, y=-5.6, z0=0.42 + k * 0.36, segs=14, mat="rubber_belt", grp="tire_yard")
    # Standardized CoI Ports
    b.port_pipe_socket(-8.8, -2.2, 1.55, face="-x", fluid_mat="fl_naphtha", io="in")
    b.port_bulk_u(-8.8, 3.6, 0.28, face="-x", io="in")
    b.port_flat_belt(9.4, 1.0, 0.28, face="+x", io="out")
    return b.build()


def build_mod_nitration_tnt_plant():
    b = ModernBuilder("tnt_plant", "Era 3 Blast-Walled TNT Nitration Chemical Facility (e3_tnt, ~20m x 16m x 11m)")
    b.pad(19.6, 15.6, 0.28, hazard_strip=True)
    # Buttressed Sloped Concrete Blast-Deflection Berm Walls + 4 Tall Lightning Arrestor Masts!
    for sy, sgn in [(-6.5, -1), (6.5, 1)]:
        b.box(17.2, 1.25, 4.5, x=0, y=sy, z0=0.28, mat="conc_mid", grp="blast_wall")
        b.box(17.4, 1.38, 0.36, x=0, y=sy, z0=4.78, mat="hazard_red", grp="blast_wall")
        for bx_i in (-6.8, -3.4, 0.0, 3.4, 6.8):
            b.box(0.55, 1.1, 3.6, x=bx_i, y=sy + sgn * 0.85, z0=0.28, mat="conc_dark", grp="blast_wall", rot=(sgn * 14, 0, 0))
    for lx in (-8.8, 8.8):
        for ly in (-7.0, 7.0):
            b.cone(0.14, 0.03, 10.4, x=lx, y=ly, z0=0.28, segs=8, mat="steel_galv", grp="lightning_masts")
    # Armored Nitration Control Bunker (+X) & 3 Jacketed Stainless Nitration Autoclaves (-X) with Agitator Drives & Red Deluge Header
    b.steel_hall(8.2, 8.8, 5.6, x=3.8, y=0, z0=0.28, wall_mat="conc_light", accent_mat="hazard_red", bays_x=3, bays_y=2, grp="bunker", clerestory=False)
    b.tube([(-4.2, -3.8, 7.1), (-4.2, 3.8, 7.1)], r=0.14, mat="hazard_red", grp="deluge_fire")
    for ny in (-3.0, 0.0, 3.0):
        b.box(1.9, 1.9, 0.65, x=-4.2, y=ny, z0=0.28, mat="conc_dark", grp="autoclaves")
        b.cyl(1.18, 5.0, x=-4.2, y=ny, z0=0.92, segs=16, mat="alu_silver", grp="autoclaves")
        # External cooling coil jacket rings + agitator gearbox motor
        for cz in (1.8, 3.0, 4.2):
            b.pipe(1.26, 1.16, 0.24, x=-4.2, y=ny, z0=cz, segs=16, mat="ind_blue", grp="autoclaves")
        b.sphere(1.18, x=-4.2, y=ny, z=5.92, segs=16, rings=8, scale=(1, 1, 0.55), mat="alu_silver", grp="autoclaves")
        b.cyl(0.36, 1.05, x=-4.2, y=ny, z0=6.45, segs=10, mat="steel_dark", grp="autoclaves")
        b.sight_pipe_seg(-3.0, ny, 3.6, -0.3, ny, 3.6, r=0.22, fluid_mat="fl_acid", grp="autoclaves")
    # Overhead red hazard warning beacon + Twin Acid/Naphtha Pipe Inputs & Blast-Proof Belt OUT
    b.cyl(0.28, 0.45, x=3.8, y=0, z0=6.12, segs=10, mat="led_red", grp="beacon")
    b.port_pipe_socket(-8.4, -2.2, 1.55, face="-x", fluid_mat="fl_acid", io="in")
    b.port_pipe_socket(-8.4, 2.2, 1.55, face="-x", fluid_mat="fl_naphtha", io="in")
    b.port_flat_belt(7.9, 0, 0.28, face="+x", io="out")
    return b.build()


def build_mod_asphalt_batch_plant():
    b = ModernBuilder("asphalt_plant", "Era 3 Continuous Heavy-Oil Asphalt Batching Tower (e3_asphalt, ~22m x 15m x 15m)")
    b.pad(21.6, 14.6, 0.28)
    # 3-Bin Cold Aggregate Feeder Hoppers (-X) + Collector Belt feeding Rotary Dryer Drum!
    b.box(2.6, 8.8, 0.22, x=-7.6, y=0, z0=0.85, mat="rubber_belt", grp="hoppers")
    for i in range(3):
        hy = -3.2 + i * 3.2
        b.cone(1.45, 0.45, 2.3, x=-7.6, y=hy, z0=1.25, segs=4, mat="steel_slate", grp="hoppers", rotz=45)
        b.box(2.3, 2.3, 0.35, x=-7.6, y=hy, z0=3.52, mat="safety_yellow", grp="hoppers")
        for lx in (-8.5, -6.7):
            for ly in (hy - 0.9, hy + 0.9):
                b.box(0.18, 0.18, 1.25, x=lx, y=ly, z0=0.28, mat="steel_dark", grp="hoppers")
    # Inclined Counter-Flow Rotary Aggregate Dryer Drum with Twin Trunnion Riding Rings & Cradle Pedestals (Center)
    b.cyl(1.32, 7.6, x=-1.6, y=-0.6, z0=2.85, segs=16, axis="x", mat="steel_dark", grp="dryer", rot=(0, -8, 0))
    for rx, rz in [(-3.6, 2.57), (0.6, 3.16)]:
        b.pipe(1.52, 1.30, 0.38, x=rx, y=-0.6, z0=rz, segs=16, mat="safety_orange", grp="dryer", rot=(0, 82, 0))
        b.box(1.1, 2.4, rz - 1.25, x=rx, y=-0.6, z0=0.28, mat="conc_mid", grp="dryer_base")
    # Baghouse Dust Filter Collector + Exhaust Blower Stack (+Y side)
    b.box(5.4, 3.2, 4.2, x=-1.8, y=4.2, z0=1.6, mat="steel_light", grp="baghouse")
    for hx in (-3.4, -1.8, -0.2):
        b.cone(0.95, 0.25, 1.3, x=hx, y=4.2, z0=0.35, segs=4, mat="steel_slate", grp="baghouse", rotz=45)
    b.cyl(0.45, 9.6, x=1.2, y=4.6, z0=0.28, segs=12, mat="alu_silver", grp="baghouse")
    b.tube([(-1.2, -0.6, 3.9), (-1.2, 3.8, 5.2)], r=0.38, mat="steel_galv", grp="baghouse")
    # Vertical Hot-Aggregate Bucket Elevator + Multi-Deck Screening & Hot-Mix Loadout Silo Tower (+X = +5.6, 15m!)
    b.box(1.35, 1.55, 13.8, x=2.8, y=-0.6, z0=0.28, mat="safety_yellow", grp="bucket_elevator")
    for sx in (3.6, 7.6):
        for sy in (-2.6, 2.2):
            b.box(0.36, 0.36, 4.4, x=sx, y=sy, z0=0.28, mat="steel_dark", grp="mixing_tower")
    b.box(5.4, 5.2, 8.8, x=5.6, y=-0.2, z0=4.68, mat="steel_light", grp="mixing_tower")
    for bz in (6.8, 9.6, 12.6):
        b.box(5.65, 5.45, 0.32, x=5.6, y=-0.2, z0=bz, mat="ind_blue", grp="mixing_tower")
    b.box(5.8, 5.6, 0.55, x=5.6, y=-0.2, z0=13.48, mat="safety_yellow", grp="mixing_tower")
    # Elevated Stilt Operator Control Cabin (-Y) + Heated Bitumen Heavy-Oil Tank
    b.box(2.8, 2.2, 2.4, x=1.2, y=-4.6, z0=2.4, mat="clean_white", grp="control_cab")
    b.box(2.6, 0.16, 1.1, x=1.2, y=-5.72, z0=3.1, mat="glass_curtain", grp="control_cab")
    b.box(0.24, 0.24, 2.15, x=0.2, y=-4.6, z0=0.28, mat="steel_slate", grp="control_cab")
    b.box(0.24, 0.24, 2.15, x=2.2, y=-4.6, z0=0.28, mat="steel_slate", grp="control_cab")
    b.cyl(1.45, 4.8, x=-5.6, y=4.5, z0=1.85, segs=14, axis="x", mat="steel_slate", grp="bitumen_tank")
    b.pipe(1.52, 1.43, 0.45, x=-5.6, y=4.5, z0=1.85, segs=14, mat="fl_heavy", grp="bitumen_tank", rot=(0, 90, 0))
    # Ports: Heavy Oil Pipe IN (+Y), Aggregate U-Bulk IN (-X), Asphalt Belt OUT (+X)
    b.port_pipe_socket(-5.6, 6.0, 1.55, face="+y", fluid_mat="fl_heavy", io="in")
    b.port_bulk_u(-9.4, 0, 0.28, face="-x", io="in")
    b.port_flat_belt(8.4, -0.2, 0.28, face="+x", io="out")
    return b.build()


def build_mod_coi_distillation_tower():
    b = ModernBuilder("coi_distill", "Captain-of-Industry Modular Crude Oil Distillation Column (1 Crude IN -> 4 Color Pipes OUT, ~18m x 16m x 21m)")
    b.pad(17.6, 15.6, 0.28)
    b.box(5.2, 5.4, 5.8, x=-5.0, y=0, z0=0.28, mat="steel_slate", grp="furnace")
    b.cyl(0.68, 7.6, x=-5.0, y=0, z0=6.08, segs=12, mat="steel_dark", grp="furnace")
    b.pipe(0.75, 0.68, 0.55, x=-5.0, y=0, z0=12.2, segs=12, mat="hazard_red", grp="furnace")
    b.process_column(0.6, 0.4, 0.28, r=2.05, h=17.4, mat="alu_silver", band_mat="safety_yellow", decks=4, grp="main_column")
    b.process_column(5.4, -3.2, 0.28, r=1.15, h=9.6, mat="steel_galv", band_mat="fl_naphtha", decks=2, grp="stripper")
    b.box(4.8, 3.6, 2.8, x=5.2, y=3.6, z0=0.28, mat="steel_dark", grp="condenser")
    for fx in (4.0, 6.4):
        b.cyl(0.95, 0.35, x=fx, y=3.6, z0=3.08, segs=12, mat="steel_light", grp="condenser")
    b.sight_pipe_seg(-2.4, 0, 2.6, -1.2, 0.4, 2.6, r=0.34, fluid_mat="fl_crude")
    b.sight_pipe_seg(2.4, 0.4, 12.2, 5.4, -3.2, 10.6, r=0.28, fluid_mat="fl_naphtha")
    b.sight_pipe_seg(2.4, 0.4, 7.4, 5.2, 3.6, 4.2, r=0.28, fluid_mat="fl_diesel")
    b.port_pipe_socket(-7.8, 0.0, 1.55, face="-x", fluid_mat="fl_crude", io="in")
    b.port_pipe_socket(7.8, -5.2, 1.55, face="+x", fluid_mat="fl_heavy", io="out")
    b.port_pipe_socket(7.8, -1.8, 1.55, face="+x", fluid_mat="fl_diesel", io="out")
    b.port_pipe_socket(7.8,  1.8, 1.55, face="+x", fluid_mat="fl_naphtha", io="out")
    b.port_pipe_socket(7.8,  5.2, 1.55, face="+x", fluid_mat="fl_waste", io="out")
    return b.build()


def build_mod_coi_hydrocracker_unit():
    b = ModernBuilder("coi_cracker", "Captain-of-Industry Modular Catalytic Hydrocracker & Reformer Unit (~18m x 15m x 18.5m)")
    b.pad(17.6, 14.6, 0.28)
    for sx in (-3.2, 3.2):
        for sy in (-3.2, 3.2):
            b.box(0.32, 0.32, 14.8, x=sx, y=sy, z0=0.28, mat="steel_slate", grp="exoskeleton")
    for hz in (4.8, 9.6, 14.4):
        b.box(6.8, 6.8, 0.28, x=0, y=0, z0=hz, mat="steel_dark", grp="exoskeleton")
        b.box(7.0, 7.0, 0.14, x=0, y=0, z0=hz + 0.95, mat="safety_yellow", grp="exoskeleton")
        # Diagonal X-bracing on front/back faces of steel exoskeleton!
        for sy in (-3.2, 3.2):
            b.tube([(-3.1, sy, hz - 4.4), (3.1, sy, hz)], r=0.09, mat="steel_galv", grp="exoskeleton")
            b.tube([(3.1, sy, hz - 4.4), (-3.1, sy, hz)], r=0.09, mat="steel_galv", grp="exoskeleton")
    b.cyl(1.45, 13.6, x=-1.4, y=0, z0=1.2, segs=16, mat="alu_silver", grp="reactors")
    b.cyl(1.45, 13.6, x=1.4, y=0, z0=1.2, segs=16, mat="alu_silver", grp="reactors")
    b.sphere(1.45, x=-1.4, y=0, z=14.8, segs=14, rings=8, scale=(1, 1, 0.65), mat="safety_orange", grp="reactors")
    b.sphere(1.45, x=1.4, y=0, z=14.8, segs=14, rings=8, scale=(1, 1, 0.65), mat="safety_orange", grp="reactors")
    b.process_column(6.2, 2.2, 0.28, r=1.10, h=11.5, mat="steel_white", band_mat="fl_gas", decks=2, grp="separator")
    b.port_pipe_socket(-7.8, -2.6, 1.55, face="-x", fluid_mat="fl_heavy", io="in")
    b.port_pipe_socket(-7.8,  2.6, 1.55, face="-x", fluid_mat="fl_gas", io="in")
    b.port_pipe_socket(7.8, -2.6, 1.55, face="+x", fluid_mat="fl_diesel", io="out")
    b.port_pipe_socket(7.8,  2.6, 1.55, face="+x", fluid_mat="fl_gas", io="out")
    return b.build()


def build_mod_coi_tank_farm():
    b = ModernBuilder("coi_tank_farm", "Captain-of-Industry Pressurized Sphere & Vertical Sight-Glass Tank Farm (~22m x 16m x 11.5m)")
    b.pad(21.6, 15.6, 0.28)
    for sy in (-7.2, 7.2):
        b.box(20.6, 0.48, 1.15, x=0, y=sy, z0=0.28, mat="conc_mid", grp="bund")
    for sx in (-10.1, 10.1):
        b.box(0.48, 14.8, 1.15, x=sx, y=0, z0=0.28, mat="conc_mid", grp="bund")
    for ty, fm in [(-3.4, "fl_diesel"), (3.4, "fl_crude")]:
        b.cyl(2.85, 7.6, x=-5.2, y=ty, z0=0.28, segs=18, mat="steel_white", grp="vert_tanks")
        b.pipe(2.94, 2.82, 0.72, x=-5.2, y=ty, z0=5.8, segs=18, mat=fm, grp="vert_tanks")
        b.cone(2.92, 0.45, 0.95, x=-5.2, y=ty, z0=7.88, segs=18, mat="steel_light", grp="vert_tanks")
        b.cyl(0.24, 6.2, x=-5.2, y=ty + (-3.05 if ty < 0 else 3.05), z0=0.95, segs=10, mat=fm, grp="level_gauge")
    for ty, fm in [(-3.4, "fl_gas"), (3.4, "fl_naphtha")]:
        b.sphere(3.05, x=4.6, y=ty, z=5.8, segs=18, rings=12, mat="steel_white", grp="spheres")
        b.pipe(3.14, 2.98, 0.48, x=4.6, y=ty, z0=5.55, segs=18, mat=fm, grp="spheres")
        for k in range(6):
            ang = k * math.pi / 3.0
            b.cyl(0.22, 5.2, x=4.6 + math.cos(ang) * 2.55, y=ty + math.sin(ang) * 2.55, z0=0.28, segs=8, mat="steel_slate", grp="spheres")
    b.box(9.8, 1.35, 0.22, x=-0.3, y=0, z0=8.6, mat="steel_dark", grp="catwalk")
    for sx in (-4.8, 4.2):
        b.box(0.24, 0.24, 8.35, x=sx, y=0, z0=0.28, mat="steel_slate", grp="catwalk")
        b.box(1.4, 3.2, 0.20, x=sx, y=0, z0=8.6, mat="steel_dark", grp="catwalk")
    b.box(9.8, 0.08, 0.95, x=-0.3, y=-0.65, z0=8.82, mat="safety_yellow", grp="catwalk")
    b.box(9.8, 0.08, 0.95, x=-0.3, y=0.65, z0=8.82, mat="safety_yellow", grp="catwalk")
    b.port_pipe_socket(-10.1, -3.4, 1.55, face="-x", fluid_mat="fl_diesel", io="in")
    b.port_pipe_socket(-10.1,  3.4, 1.55, face="-x", fluid_mat="fl_crude", io="in")
    b.port_pipe_socket(10.1, -3.4, 1.55, face="+x", fluid_mat="fl_gas", io="out")
    b.port_pipe_socket(10.1,  3.4, 1.55, face="+x", fluid_mat="fl_naphtha", io="out")
    return b.build()


def build_mod_coi_belt_warehouse():
    b = ModernBuilder("coi_warehouse", "Captain-of-Industry Automated AS/RS High-Bay Conveyor Buffer Warehouse (~18m x 14m x 11m)")
    b.pad(17.6, 13.6, 0.28)
    b.steel_hall(14.6, 10.8, 9.2, x=0, y=0.4, z0=0.28, wall_mat="steel_light", accent_mat="safety_yellow", bays_x=5, bays_y=3, grp="warehouse")
    # Recessed Glazed AS/RS Smart Rack Observation Window on Upper Front Facade showing 3-tier Pallet Racks & Stacker Crane!
    b.box(10.4, 0.75, 3.3, x=0, y=-4.75, z0=4.65, mat="conc_dark", grp="asrs_bay")
    for rx in (-3.9, -1.3, 1.3, 3.9):
        b.box(0.14, 0.55, 3.1, x=rx, y=-4.85, z0=4.72, mat="ind_blue", grp="asrs_racks")
    for rz in (5.55, 6.75):
        b.box(9.8, 0.52, 0.12, x=0, y=-4.85, z0=rz, mat="safety_orange", grp="asrs_racks")
    for px, pz, cm in [(-2.6, 4.78, "safety_yellow"), (-2.6, 5.68, "cardboard"), (0.0, 5.68, "ind_teal"), (2.6, 4.78, "hazard_red"), (2.6, 6.88, "cardboard")]:
        b.box(1.5, 0.44, 0.68, x=px, y=-4.85, z0=pz, mat=cm, grp="asrs_pallets")
    # Yellow robotic AS/RS stacker mast inside window + outer curtain glass!
    b.box(0.32, 0.48, 3.05, x=-0.8, y=-5.02, z0=4.72, mat="safety_yellow", grp="asrs_shuttle")
    b.box(10.6, 0.12, 3.35, x=0, y=-5.08, z0=4.65, mat="glass_sight", grp="asrs_bay")
    # Cantilevered Rain Canopy + 3 Ribbed Roll-Up Truck Dock Doors + Rubber Dock Bumpers + Telemetry LED Board (-Y)
    b.box(12.2, 1.65, 0.24, x=0, y=-5.75, z0=4.15, mat="steel_dark", grp="canopy")
    b.box(12.4, 0.16, 0.30, x=0, y=-6.55, z0=4.12, mat="safety_yellow", grp="canopy")
    b.box(4.8, 0.18, 0.72, x=0, y=-5.12, z0=8.25, mat="steel_dark", grp="signage")
    b.box(4.4, 0.22, 0.44, x=0, y=-5.16, z0=8.39, mat="led_amber", grp="signage")
    for dx in (-3.8, 0.0, 3.8):
        b.box(2.5, 0.24, 3.3, x=dx, y=-5.06, z0=0.62, mat="alu_silver", grp="docks")
        for sl in range(6):
            b.box(2.46, 0.28, 0.06, x=dx, y=-5.08, z0=0.95 + sl * 0.48, mat="steel_slate", grp="docks")
        b.box(2.8, 0.65, 0.34, x=dx, y=-5.35, z0=0.28, mat="conc_mid", grp="docks")
        for bx_b in (-1.15, 1.15):
            b.box(0.24, 0.24, 0.58, x=dx + bx_b, y=-5.62, z0=0.34, mat="rubber_belt", grp="docks")
        b.cyl(0.14, 0.14, x=dx + 1.48, y=-5.12, z0=2.8, segs=8, axis="y", mat="led_green", grp="docks")
    # Quad Standardized CoI Conveyor Ports on -X (IN) & +X (OUT)
    b.port_flat_belt(-7.3, -2.2, 0.28, face="-x", io="in")
    b.port_bulk_u(-7.3, 3.0, 0.28, face="-x", io="in")
    b.port_flat_belt(7.3, -2.2, 0.28, face="+x", io="out")
    b.port_bulk_u(7.3, 3.0, 0.28, face="+x", io="out")
    return b.build()


def build_mod_coi_fluid_pump_hub():
    b = ModernBuilder("coi_pump_hub", "Captain-of-Industry Industrial Pipeline Booster Pump & Valve Station (~12m x 10m x 5.8m)")
    b.pad(11.6, 9.6, 0.28)
    for sx in (-4.8, 4.8):
        for sy in (-3.6, 3.6):
            b.box(0.28, 0.28, 4.8, x=sx, y=sy, z0=0.28, mat="steel_slate", grp="canopy")
    b.box(10.6, 8.2, 0.34, x=0, y=0, z0=5.08, mat="steel_light", grp="canopy")
    b.box(10.8, 8.4, 0.24, x=0, y=0, z0=4.84, mat="ind_blue", grp="canopy")
    for py, fm in [(-2.4, "fl_water"), (0.0, "fl_diesel"), (2.4, "fl_acid")]:
        b.sight_pipe_seg(-5.2, py, 1.55, 5.2, py, 1.55, r=0.34, fluid_mat=fm, grp="lines")
        b.cyl(0.68, 0.95, x=-0.8, y=py, z0=1.55, segs=14, axis="x", mat="ind_blue", grp="pumps")
        b.cyl(0.54, 1.15, x=0.8, y=py, z0=1.55, segs=14, axis="x", mat="steel_dark", grp="pumps")
        b.pipe(0.32, 0.24, 0.08, x=-0.8, y=py, z0=2.45, segs=12, mat="hazard_red", grp="pumps")
        b.box(2.6, 1.1, 0.95, x=0, y=py, z0=0.28, mat="conc_dark", grp="pumps")
        b.port_pipe_socket(-5.2, py, 1.55, face="-x", fluid_mat=fm, io="in")
        b.port_pipe_socket(5.2, py, 1.55, face="+x", fluid_mat=fm, io="out")
    return b.build()


def build_mod_gas_turbine_ccgt():
    b = ModernBuilder("gas_ccgt", "Modern Combined-Cycle Gas Turbine Power Plant (CCGT, ~26m x 18m x 16.8m)")
    b.pad(25.6, 17.6, 0.28)
    # Main Acoustic Gas Turbine Generator Hall (-X)
    b.steel_hall(14.4, 9.6, 7.6, x=-4.2, y=1.2, z0=0.28, wall_mat="steel_white", accent_mat="ind_blue", bays_x=5, bays_y=3, grp="turbine_hall")
    # Twin Giant HRSG (Heat Recovery Steam Generator) Casings with Expansion Ducts, Stair Towers & 16.8m Stacks (+X)!
    for sy in (-2.0, 4.0):
        b.box(2.2, 3.2, 5.4, x=3.2, y=sy, z0=0.9, mat="steel_dark", grp="hrsg")  # turbine exhaust diffuser
        b.box(5.6, 4.4, 9.0, x=6.8, y=sy, z0=0.28, mat="steel_slate", grp="hrsg")
        for rib_x in (4.8, 6.8, 8.8):
            b.box(0.24, 4.65, 9.0, x=rib_x, y=sy, z0=0.28, mat="steel_dark", grp="hrsg")
        b.cyl(1.15, 7.6, x=8.0, y=sy, z0=9.28, segs=16, mat="alu_silver", grp="stacks")
        b.pipe(1.24, 1.13, 0.55, x=8.0, y=sy, z0=15.6, segs=16, mat="hazard_red", grp="stacks")
        b.pipe(1.38, 1.14, 0.14, x=8.0, y=sy, z0=13.2, segs=16, mat="safety_yellow", grp="stacks")
    # Multi-Stage Angled Pulse-Jet Air Intake Filter Houses (-Y front)
    for ix in (-8.2, -2.6):
        b.box(3.8, 3.2, 4.4, x=ix, y=-5.2, z0=0.28, mat="steel_galv", grp="intakes")
        for lv in range(4):
            b.box(3.5, 0.45, 0.55, x=ix, y=-6.95, z0=1.0 + lv * 0.82, mat="ind_blue", grp="intakes", rot=(22, 0, 0))
        b.box(2.2, 2.0, 2.2, x=ix, y=-3.2, z0=2.2, mat="steel_slate", grp="intakes")
    # High-Voltage Step-Up Transformer Switchyard + HV Bus Portal Gantry (+X front)
    for tx in (3.6, 7.2, 10.6):
        b.box(2.3, 2.3, 2.5, x=tx, y=-6.0, z0=0.28, mat="steel_slate", grp="switchyard")
        for fin in (-0.8, 0.0, 0.8):
            b.box(0.14, 2.6, 2.0, x=tx + fin, y=-6.0, z0=0.45, mat="steel_dark", grp="switchyard")
        for bx_o in (-0.55, 0.0, 0.55):
            b.cone(0.16, 0.08, 1.65, x=tx + bx_o, y=-6.0, z0=2.78, segs=8, mat="clean_white", grp="switchyard")
    # Overhead HV gantry frame
    for gx in (2.4, 11.8):
        b.box(0.26, 0.26, 6.2, x=gx, y=-6.0, z0=0.28, mat="steel_galv", grp="switchyard")
    b.box(9.8, 0.30, 0.30, x=7.1, y=-6.0, z0=6.35, mat="steel_galv", grp="switchyard")
    # Fuel Gas & Cooling Water Pipe Ports
    b.port_pipe_socket(-11.4, -1.2, 1.55, face="-x", fluid_mat="fl_gas", io="in")
    b.port_pipe_socket(-11.4,  3.6, 1.55, face="-x", fluid_mat="fl_water", io="in")
    return b.build()


def build_mod_wind_turbine_array():
    b = ModernBuilder("wind_turbine", "Modern Multi-Megawatt 3-Blade Wind Turbine & Step-Up Substation (~14m x 14m x 37m)")
    b.pad(13.6, 13.6, 0.28, mat="grass_turf", curb="conc_mid", hazard_strip=False)
    # Octagonal Concrete Gravity Pedestal + Access Stair Landing
    b.cyl(3.8, 0.42, x=0, y=0, z0=0.28, segs=8, mat="conc_pad", grp="pad")
    b.cyl(2.1, 0.55, x=0, y=0, z0=0.70, segs=16, mat="conc_mid", grp="pad")
    b.box(1.6, 1.6, 0.65, x=0, y=-2.4, z0=0.28, mat="steel_galv", grp="pad")
    # Tapered Tubular White Steel Tower (Z=1.25..25.8m) with Bolted Section Flanges & Aviation Red Band!
    b.cone(1.58, 0.82, 24.55, x=0, y=0, z0=1.25, segs=20, mat="clean_white", grp="tower")
    for fz, fr in [(7.5, 1.40), (14.0, 1.20), (20.5, 0.99)]:
        b.pipe(fr + 0.06, fr - 0.04, 0.16, x=0, y=0, z0=fz, segs=20, mat="steel_light", grp="tower")
    b.pipe(1.10, 0.98, 1.6, x=0, y=0, z0=18.2, segs=20, mat="hazard_red", grp="tower")
    b.box(0.95, 0.28, 2.15, x=0, y=-1.52, z0=1.25, mat="steel_dark", grp="tower")
    # Aerodynamic Streamlined Nacelle Housing, Yaw Bearing Collar, Rear Cooler Radiator & Dual Anemometer Mast
    b.cyl(0.98, 0.45, x=0, y=0, z0=25.55, segs=18, mat="steel_dark", grp="nacelle")
    b.box(2.35, 5.2, 2.25, x=0, y=0.75, z0=25.85, mat="clean_white", grp="nacelle")
    b.sphere(1.18, x=0, y=3.35, z=26.98, segs=14, rings=10, scale=(1.0, 0.8, 0.95), mat="clean_white", grp="nacelle")
    # Rear top cooling heat-exchanger box + louvers + helicopter hoist rail + anemometers + strobe
    b.box(1.85, 1.95, 0.68, x=0, y=2.0, z0=28.10, mat="steel_slate", grp="nacelle")
    for ly in (1.35, 1.8, 2.25, 2.7):
        b.box(1.75, 0.12, 0.14, x=0, y=ly, z0=28.78, mat="alu_silver", grp="nacelle")
    for ax in (-0.55, 0.55):
        b.cyl(0.05, 1.15, x=ax, y=2.75, z0=28.78, segs=6, mat="alu_silver", grp="nacelle")
        b.sphere(0.12, x=ax, y=2.75, z=29.95, segs=8, rings=6, mat="steel_dark", grp="nacelle")
    b.cyl(0.20, 0.42, x=0, y=2.85, z0=28.78, segs=10, mat="led_red", grp="nacelle")
    # INDEPENDENT ROTOR HUB & 3 MULTI-SEGMENT TWISTED TAPERED AIRFOIL BLADES (11.2m radius -> 38.2m tip!)
    cy, cz = -2.15, 26.98
    b.cyl(0.76, 1.15, x=0, y=-1.55, z0=cz, segs=16, axis="y", mat="clean_white", grp="rotor_blades")
    b.raw(f'hub_sp = cone(0.98, 0.16, 2.05, segs=16, z0=0) | rot(90, 0, 0) | move(0, {f(cy)}, {f(cz)}) | {b.m("clean_white")} | {b.g("rotor_blades")}')
    for deg in (0, 120, 240):
        rad = math.radians(deg)
        sx_u, sz_u = math.sin(rad), math.cos(rad)
        # Cylindrical blade pitch bearing root (r=0.9..2.1m)
        rx_p, rz_p = sx_u * 1.45, cz + sz_u * 1.45
        b.box(0.58, 0.58, 1.35, x=rx_p, y=cy - 0.10, z0=rz_p - 0.68, mat="steel_light", grp="rotor_blades", rot=(0, deg, 0))
        # 4 progressively tapered & twisted airfoil chord sections + red aviation safety tip + swept winglet!
        segs_cfg = [
            (2.9,  1.95, 1.06, 0.28, "clean_white"),
            (5.1,  2.65, 0.88, 0.22, "clean_white"),
            (7.5,  2.45, 0.66, 0.17, "clean_white"),
            (9.5,  1.75, 0.46, 0.14, "hazard_red"),
            (10.8, 1.05, 0.28, 0.11, "clean_white"),
        ]
        for r_mid, slen, chord, thick, bmat in segs_cfg:
            px = sx_u * r_mid
            pz = cz + sz_u * r_mid
            b.box(chord, thick, slen, x=px, y=cy - 0.12, z0=pz - slen * 0.5, mat=bmat, grp="rotor_blades", rot=(0, deg, 0))
    # Pad-Mounted Step-Up MV Transformer Kiosk with Radiator Fins & Switchgear (+X, +Y)
    b.box(3.4, 2.5, 2.45, x=4.5, y=3.7, z0=0.28, mat="steel_slate", grp="substation")
    b.box(3.55, 2.65, 0.22, x=4.5, y=3.7, z0=2.73, mat="ind_blue", grp="substation")
    for fx in (3.3, 3.9, 4.5, 5.1, 5.7):
        b.box(0.10, 0.24, 1.85, x=fx, y=2.35, z0=0.55, mat="steel_dark", grp="substation")
    return b.build()


def build_mod_telecom_5g_tower():
    b = ModernBuilder("telecom_5g", "Era 3 Modern 5G Wide-Area Telecom Base Station & Core Shelter (t_mobile/e3_server_station, ~14m x 14m x 33m)")
    b.pad(13.6, 13.6, 0.28)
    # Perimeter Security Fence Corner Posts & Top Rail
    for fx in (-6.4, 6.4):
        for fy in (-6.4, 6.4):
            b.box(0.18, 0.18, 2.1, x=fx, y=fy, z0=0.28, mat="steel_slate", grp="fence")
    # Armored Telecom BBU Core Shelter with Split AC Condensers + Backup Diesel Generator (-X)
    b.steel_hall(6.4, 5.4, 3.6, x=-3.2, y=2.4, z0=0.28, wall_mat="clean_white", accent_mat="ind_blue", bays_x=3, bays_y=2, grp="shelter", hvac=False, clerestory=False)
    for ay in (1.2, 3.4):
        b.box(0.55, 1.05, 0.85, x=-6.65, y=ay, z0=1.6, mat="steel_light", grp="shelter")
    b.box(2.6, 1.5, 1.75, x=-3.2, y=-3.4, z0=0.28, mat="safety_yellow", grp="generator")
    b.cyl(0.12, 0.85, x=-4.1, y=-3.4, z0=2.03, segs=8, mat="steel_dark", grp="generator")
    # 30m 4-Legged Galvanized Steel Lattice 5G Tower (+X = +2.8) WITH FULL X-DIAGONAL CROSS-BRACING & COAX FEEDER LADDER!
    tx, ty = 2.8, 0.0
    tiers = [(0.28, 2.40), (6.5, 1.98), (12.8, 1.56), (19.0, 1.15), (24.8, 0.78), (29.8, 0.52)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.tube([(tx + sx * 2.40, ty + sy * 2.40, 0.28), (tx + sx * 0.52, ty + sy * 0.52, 29.8)], r=0.14, mat="steel_galv", grp="lattice")
            b.box(0.75, 0.75, 0.45, x=tx + sx * 2.40, y=ty + sy * 2.40, z0=0.28, mat="conc_mid", grp="lattice")
    for ti in range(len(tiers) - 1):
        z_a, w_a = tiers[ti]
        z_b, w_b = tiers[ti + 1]
        b.box(w_b * 2.08, w_b * 2.08, 0.14, x=tx, y=ty, z0=z_b, mat="steel_slate", grp="lattice")
        # X-diagonal cross braces on all 4 faces!
        for s in (-1, 1):
            b.tube([(tx - w_a, ty + s * w_a, z_a), (tx + w_b, ty + s * w_b, z_b)], r=0.055, mat="steel_galv", grp="lattice")
            b.tube([(tx + w_a, ty + s * w_a, z_a), (tx - w_b, ty + s * w_b, z_b)], r=0.055, mat="steel_galv", grp="lattice")
            b.tube([(tx + s * w_a, ty - w_a, z_a), (tx + s * w_b, ty + w_b, z_b)], r=0.055, mat="steel_galv", grp="lattice")
            b.tube([(tx + s * w_a, ty + w_a, z_a), (tx + s * w_b, ty - w_b, z_b)], r=0.055, mat="steel_galv", grp="lattice")
    # Internal vertical black RF fiber/power feeder bundle + cable bridge into BBU shelter
    b.box(0.28, 0.28, 28.5, x=tx, y=ty, z0=1.2, mat="steel_dark", grp="feeder")
    b.box(3.2, 0.45, 0.18, x=-0.1, y=2.0, z0=3.1, mat="steel_slate", grp="feeder")
    # Dual Circular Maintenance Platforms with 3-Sector 5G Massive MIMO AAU Panels + RRU Radio Boxes!
    for az, pr in [(21.5, 1.65), (26.8, 1.38)]:
        b.pipe(pr, pr - 0.35, 0.14, x=tx, y=ty, z0=az, segs=12, mat="steel_dark", grp="antennas")
        b.pipe(pr + 0.04, pr - 0.04, 0.10, x=tx, y=ty, z0=az + 0.92, segs=12, mat="safety_yellow", grp="antennas")
        for k in range(3):
            for off in (-0.28, 0.28):
                ang = k * (2.0 * math.pi / 3.0) + off
                ax = tx + math.cos(ang) * (pr + 0.18)
                ay = ty + math.sin(ang) * (pr + 0.18)
                deg = math.degrees(ang) + 90
                # Tall 4G/5G panel + compact square 64T64R Massive MIMO AAU + RRU heat-sink box behind!
                b.box(0.36, 0.16, 2.25, x=ax, y=ay, z0=az - 0.65, mat="clean_white", grp="antennas", rot=(0, 0, deg))
                b.box(0.42, 0.18, 0.82, x=ax, y=ay, z0=az + 1.72, mat="steel_light", grp="antennas", rot=(0, 0, deg))
                rx_u = tx + math.cos(ang) * (pr - 0.16)
                ry_u = ty + math.sin(ang) * (pr - 0.16)
                b.box(0.32, 0.24, 0.58, x=rx_u, y=ry_u, z0=az + 0.2, mat="alu_silver", grp="antennas", rot=(0, 0, deg))
    # Dual Point-to-Point Microwave Backhaul Drum Dishes + Lightning Mast + Aviation Beacon
    b.cyl(0.92, 0.42, x=tx - 1.55, y=ty - 0.4, z0=16.4, segs=16, axis="x", mat="clean_white", grp="antennas")
    b.pipe(0.95, 0.86, 0.46, x=tx - 1.55, y=ty - 0.4, z0=16.4, segs=16, mat="ind_blue", grp="antennas", rot=(0, 90, 0))
    b.cyl(0.68, 0.36, x=tx + 0.4, y=ty - 1.45, z0=14.2, segs=16, axis="y", mat="clean_white", grp="antennas")
    b.cyl(0.14, 3.2, x=tx, y=ty, z0=29.8, segs=8, mat="hazard_red", grp="antennas")
    b.sphere(0.28, x=tx, y=ty, z=33.0, segs=10, rings=8, mat="led_red", grp="beacon")
    return b.build()


def build_mod_drone_logistics_hub():
    b = ModernBuilder("drone_hub", "Era 3 Automated Urban Cargo Drone Hive & Conveyor Hub (e3_drone_net, ~22m x 18m x 12.5m)")
    b.pad(21.6, 17.6, 0.28)
    b.steel_hall(16.8, 12.6, 7.4, x=0, y=0.6, z0=0.28, wall_mat="clean_white", accent_mat="led_cyan", bays_x=6, bays_y=3, grp="hub_body", hvac=False)
    b.box(17.4, 13.2, 0.38, x=0, y=0.6, z0=7.68, mat="asphalt_dark", grp="flight_deck")
    for px in (-4.4, 4.4):
        for py in (-2.4, 3.6):
            b.pipe(2.25, 1.95, 0.12, x=px, y=py, z0=8.08, segs=16, mat="led_cyan", grp="pads")
            b.box(1.1, 0.24, 0.08, x=px, y=py, z0=8.08, mat="safety_yellow", grp="pads")
            # High-detail Heavy Quad-Rotor Cargo Drone with carbon landing skids, diagonal arms, ducted rotors & parcel!
            b.box(1.15, 0.82, 0.42, x=px, y=py, z0=8.48, mat="steel_dark", grp="drones")
            b.box(0.75, 0.55, 0.34, x=px, y=py, z0=8.12, mat="safety_orange", grp="drones")
            for sy_s in (-0.42, 0.42):
                b.box(1.25, 0.07, 0.07, x=px, y=py + sy_s, z0=8.08, mat="alu_silver", grp="drones")
            for rx in (-0.88, 0.88):
                for ry in (-0.78, 0.78):
                    b.tube([(px, py, 8.68), (px + rx, py + ry, 8.85)], r=0.055, mat="steel_slate", grp="drones")
                    b.pipe(0.42, 0.34, 0.09, x=px + rx, y=py + ry, z0=8.84, segs=12, mat="led_cyan", grp="drones")
    b.cyl(2.1, 3.4, x=0, y=0.6, z0=8.06, segs=14, mat="glass_curtain", grp="atc_tower")
    b.cyl(2.4, 0.45, x=0, y=0.6, z0=11.46, segs=14, mat="clean_white", grp="atc_tower")
    b.port_flat_belt(-8.4, 0.6, 0.28, face="-x", io="in")
    b.port_flat_belt(8.4, 0.6, 0.28, face="+x", io="out")
    return b.build()


def build_mod_container_terminal_hub():
    b = ModernBuilder("container_hub", "Transport Fever 2 / CS2 Automated Intermodal Container Terminal Hub (~32m x 22m x 19m)")
    b.pad(31.6, 21.6, 0.36, mat="conc_pad", curb="conc_dark", hazard_strip=True)
    # Dual Intermodal Rail Spurs with Concrete Sleepers along +Y rear + Yellow AGV Truck Lane Markings along -Y!
    sleepers = [(-14.4 + i * 1.2, ry, 0.36) for i in range(25) for ry in (6.8, 9.2)]
    b.inst(f"box(0.32, 2.1, 0.08, z0=0) | {b.m('conc_dark')}", sleepers, grp="rails", tag="sl")
    for ry in (6.8, 9.2):
        b.box(31.0, 0.14, 0.14, x=0, y=ry - 0.72, z0=0.42, mat="alu_silver", grp="rails")
        b.box(31.0, 0.14, 0.14, x=0, y=ry + 0.72, z0=0.42, mat="alu_silver", grp="rails")
    for lx in (-11.0, -3.6, 3.6, 11.0):
        b.box(3.4, 0.16, 0.03, x=lx, y=-8.2, z0=0.37, mat="asphalt_line", grp="agv_lane")
    # Parked Modern Container Semi-Trailer Truck + AGV Flatbed on -Y Transfer Lane!
    # Cabover tractor at (-5.5, -8.2) + 20ft container trailer
    b.box(2.3, 2.45, 2.85, x=-8.4, y=-8.2, z0=0.78, mat="clean_white", grp="semi_truck")
    b.box(0.16, 2.25, 1.15, x=-9.52, y=-8.2, z0=2.15, mat="hsr_window", grp="semi_truck")
    b.box(0.18, 1.95, 0.85, x=-9.52, y=-8.2, z0=0.95, mat="steel_dark", grp="semi_truck")
    b.box(9.6, 2.38, 0.35, x=-3.6, y=-8.2, z0=1.02, mat="steel_slate", grp="semi_truck")
    b.box(6.1, 2.44, 2.58, x=-2.2, y=-8.2, z0=1.37, mat="ind_teal", grp="semi_truck")
    for wx in (-8.5, -6.6, -1.2, 0.4):
        b.cyl(0.52, 2.56, x=wx, y=-8.2, z0=0.88, segs=12, axis="y", mat="rubber_belt", grp="semi_truck")
    # Twin Automated Rail-Mounted Gantry Cranes (RMG) with Cantilever Rail Extensions, Cross-Braced Legs, Stairs & Glazed Trolley Cab!
    b.box(30.6, 0.18, 0.14, x=0, y=-6.4, z0=0.36, mat="steel_dark", grp="crane_rails")
    b.box(30.6, 0.18, 0.14, x=0, y=5.2, z0=0.36, mat="steel_dark", grp="crane_rails")
    for gx, ty_trolley in [(-7.4, -2.4), (7.4, 1.4)]:
        for sy in (-6.4, 5.2):
            b.box(2.8, 1.45, 0.95, x=gx, y=sy, z0=0.48, mat="safety_yellow", grp="rmg_crane")
            for wx in (-0.9, 0.9):
                b.cyl(0.38, 1.55, x=gx + wx, y=sy, z0=0.76, segs=10, axis="y", mat="steel_dark", grp="rmg_crane")
            # A-frame twin portal legs rising to Z=14.4m!
            b.tube([(gx - 1.05, sy, 1.35), (gx - 0.55, sy, 14.4)], r=0.34, mat="hazard_red", grp="rmg_crane")
            b.tube([(gx + 1.05, sy, 1.35), (gx + 0.55, sy, 14.4)], r=0.34, mat="hazard_red", grp="rmg_crane")
            b.box(1.75, 0.36, 0.36, x=gx, y=sy, z0=7.6, mat="clean_white", grp="rmg_crane")
        # Twin parallel main bridge box-girders with +Y cantilever overhanging the dual rail tracks!
        for dx_g in (-0.72, 0.72):
            b.box(0.55, 19.6, 1.38, x=gx + dx_g, y=0.6, z0=14.4, mat="hazard_red", grp="rmg_crane")
            b.box(0.60, 19.8, 0.14, x=gx + dx_g, y=0.6, z0=15.78, mat="safety_yellow", grp="rmg_crane")
        # Diagonal pipe stay-struts bracing the +Y rail cantilever
        b.tube([(gx, 5.2, 15.8), (gx, 5.2, 17.8), (gx, 9.8, 15.6)], r=0.14, mat="clean_white", grp="rmg_crane")
        b.tube([(gx, 5.2, 17.8), (gx, -1.5, 15.8)], r=0.14, mat="clean_white", grp="rmg_crane")
        # Traversing Machinery Trolley + Under-Slung Glass Operator Cabin + 4 Hoist Cables + Telescopic Twistlock Spreader!
        b.box(2.3, 2.8, 0.95, x=gx, y=ty_trolley, z0=15.6, mat="ind_blue", grp="rmg_crane")
        b.box(1.35, 1.65, 1.35, x=gx, y=ty_trolley - 0.8, z0=13.05, mat="clean_white", grp="rmg_crane")
        b.box(1.42, 1.45, 0.78, x=gx, y=ty_trolley - 0.9, z0=13.20, mat="glass_curtain", grp="rmg_crane")
        for cx_c in (-0.75, 0.75):
            for cy_c in (-0.95, 0.95):
                b.box(0.08, 0.08, 4.8, x=gx + cx_c, y=ty_trolley + cy_c, z0=9.6, mat="steel_dark", grp="rmg_crane")
        b.box(6.15, 2.50, 0.48, x=gx, y=ty_trolley, z0=9.15, mat="safety_yellow", grp="rmg_crane")
        b.box(6.10, 2.44, 2.56, x=gx, y=ty_trolley, z0=6.58, mat="safety_orange", grp="rmg_crane")  # container mid-hoist!
    # Detailed Stacked 20ft ISO Corrugated Containers (with Corner Castings, Ribbed Sidewalls, Locking Bars & Reefer Units!)
    cont_colors = ["hazard_red", "ind_blue", "ind_green", "safety_orange", "clean_white", "ind_teal"]
    rib_offsets = []
    corner_pts = []
    bar_pts = []
    idx = 0
    for cx in (-11.2, -3.7, 3.7, 11.2):
        for cy in (-4.3, -1.2, 2.0):
            tiers = 2 if ((idx + 1) % 3 != 0) else 3
            for t in range(tiers):
                cz0 = 0.36 + t * 2.58
                cm = cont_colors[(idx + t) % len(cont_colors)]
                b.box(5.98, 2.38, 2.54, x=cx, y=cy, z0=cz0, mat=cm, grp="containers")
                # White reefer containers get front refrigeration compressor grille!
                if cm == "clean_white":
                    b.box(0.14, 1.85, 1.95, x=cx - 3.02, y=cy, z0=cz0 + 0.30, mat="steel_dark", grp="containers")
                for rx_i in (-2.2, -1.1, 0.0, 1.1, 2.2):
                    rib_offsets.append((cx + rx_i, cy, cz0 + 0.12))
                for sx_c in (-2.96, 2.96):
                    for sy_c in (-1.16, 1.16):
                        corner_pts.append((cx + sx_c, cy + sy_c, cz0 + 2.34))
                bar_pts.append((cx + 3.01, cy - 0.38, cz0 + 0.15))
                bar_pts.append((cx + 3.01, cy + 0.38, cz0 + 0.15))
            idx += 1
    b.inst(f"box(0.22, 2.46, 2.30, z0=0) | {b.m('steel_dark')}", rib_offsets, grp="container_ribs", tag="cr")
    b.inst(f"box(0.22, 0.22, 0.22, z0=0) | {b.m('alu_silver')}", corner_pts, grp="container_castings", tag="cc")
    b.inst(f"box(0.08, 0.08, 2.24, z0=0) | {b.m('alu_silver')}", bar_pts, grp="container_bars", tag="cb")
    # Automated Customs OCR Portal & CoI Belt Transfer Interfaces
    b.port_flat_belt(-15.2, -7.8, 0.36, face="-x", io="in")
    b.port_flat_belt(15.2, -7.8, 0.36, face="+x", io="out")
    return b.build()


def build_mod_freight_interchange():
    b = ModernBuilder("freight_hub", "Era 3 Modern Elevated Highway Viaduct & Logistics Cross-Dock Center (~28m x 20m x 12m)")
    b.pad(27.6, 19.6, 0.28, mat="asphalt_dark", curb="conc_mid", hazard_strip=False)
    # Modern Cross-Dock Freight Distribution Terminal Hall (-Y)
    b.steel_hall(20.6, 7.6, 6.2, x=0, y=-2.8, z0=0.28, wall_mat="steel_white", accent_mat="ind_blue", bays_x=7, bays_y=2, grp="crossdock")
    # 6 Numbered Semi-Truck Loading Bays along front (-Y) + 3 Parked Articulated Semi-Trailer Trucks!
    for i, dx in enumerate((-7.5, -4.5, -1.5, 1.5, 4.5, 7.5)):
        b.box(2.3, 0.36, 3.2, x=dx, y=-6.65, z0=0.65, mat="steel_dark", grp="bays")
        b.box(2.5, 0.28, 0.24, x=dx, y=-6.75, z0=3.95, mat="safety_yellow", grp="bays")
        if i in (1, 3, 5):
            tm = ["clean_white", "ind_blue", "safety_orange"][i // 2]
            # Box trailer backed flush to dock seal + cabover tractor facing -Y!
            b.box(2.38, 2.5, 2.65, x=dx, y=-7.95, z0=0.95, mat=tm, grp="docked_trucks")
            b.box(2.25, 1.45, 2.45, x=dx, y=-9.05, z0=0.72, mat="clean_white", grp="docked_trucks")
            b.box(2.05, 0.14, 0.92, x=dx, y=-9.74, z0=1.95, mat="hsr_window", grp="docked_trucks")
            for wy in (-7.4, -9.1):
                b.cyl(0.46, 2.48, x=dx, y=wy, z0=0.74, segs=10, axis="x", mat="rubber_belt", grp="docked_trucks")
    # Elevated 4-Lane Modern Concrete Box-Girder Highway Overpass along +Y rear (Z=6.8m) with Median Barrier, Streetlamps & Truck!
    for px in (-10.0, 0.0, 10.0):
        b.cyl(0.95, 6.0, x=px, y=5.6, z0=0.28, segs=14, mat="conc_light", grp="overpass")
        b.box(2.6, 5.6, 0.85, x=px, y=5.6, z0=6.15, mat="conc_mid", grp="overpass")
    b.box(28.0, 7.8, 0.92, x=0, y=5.6, z0=6.90, mat="conc_light", grp="overpass")
    b.box(28.0, 7.2, 0.10, x=0, y=5.6, z0=7.80, mat="asphalt_dark", grp="overpass")
    for sy in (1.85, 5.6, 9.35):
        b.box(28.0, 0.34, 0.92, x=0, y=sy, z0=7.82, mat="conc_light", grp="overpass")
    for lx in (-10.5, -3.5, 3.5, 10.5):
        for ly in (3.7, 7.5):
            b.box(2.8, 0.16, 0.04, x=lx, y=ly, z0=7.90, mat="asphalt_line", grp="overpass")
    # Highway LED Streetlamp Poles + Overhead Steel Truss Highway Sign Gantry!
    for sx in (-11.5, 11.5):
        b.cyl(0.10, 4.2, x=sx, y=9.35, z0=8.7, segs=8, mat="steel_galv", grp="streetlamps")
        b.box(0.35, 1.4, 0.12, x=sx, y=8.7, z0=12.85, mat="led_amber", grp="streetlamps")
    for sy in (1.85, 9.35):
        b.box(0.32, 0.32, 3.6, x=0, y=sy, z0=8.7, mat="steel_galv", grp="gantry_sign")
    b.box(0.36, 7.8, 0.42, x=0, y=5.6, z0=11.9, mat="steel_galv", grp="gantry_sign")
    b.box(0.22, 5.4, 1.55, x=-0.22, y=5.6, z0=11.1, mat="ind_green", grp="gantry_sign")
    b.box(0.26, 4.6, 0.24, x=-0.24, y=5.6, z0=11.95, mat="clean_white", grp="gantry_sign")
    # Belt Port Dock linking cross-dock to industrial network
    b.port_flat_belt(-10.4, -2.8, 0.28, face="-x", io="in")
    b.port_flat_belt(10.4, -2.8, 0.28, face="+x", io="out")
    return b.build()


INDUSTRIAL_NEW16_SPECS = [
    {"id": "mod_chlor_alkali_plant", "name": "工业电解制氯制氢厂", "en": "Chlor-Alkali Electrolysis Plant", "category": "mod_chem", "techIds": ["e3_electrolysis"], "techLabel": "时代三化工 · 电解盐水", "roleId": "r26_chem_op", "footprint": [21.6, 15.6], "dynamicHooks": ["chlor_alkali/pipe_ports"], "desc": "补齐 e3_electrolysis：散热翅片整流变、三路大截面铜母排桥、黄绿氯气与青白氢气干燥塔、半球封头卧罐及视窗管口。", "builder": build_mod_chlor_alkali_plant},
    {"id": "mod_lithium_battery_fab", "name": "锂电池超级工厂", "en": "Lithium-Ion Battery Gigafactory", "category": "mod_hitech", "techIds": ["e2_libattery"], "techLabel": "时代三储能 · 动力锂电池", "roleId": "r28_assembler", "footprint": [25.6, 17.6], "dynamicHooks": ["lithium_fab/ports", "lithium_fab/pipe_ports"], "desc": "补齐 e2_libattery：白蓝洁净干燥车间、NMP溶剂回收精馏塔、屋顶转轮除湿风管与光伏阵、紫酸电解液罐及发光电量标牌。", "builder": build_mod_lithium_battery_fab},
    {"id": "mod_synthetic_rubber_plant", "name": "合成橡胶与轮胎厂", "en": "Synthetic Rubber & Tire Plant", "category": "mod_chem", "techIds": ["e3_rubber"], "techLabel": "时代三石化 · 合成橡胶", "roleId": "r26_chem_op", "footprint": [21.6, 15.6], "dynamicHooks": ["rubber_plant/ports"], "desc": "补齐 e3_rubber：带顶置搅拌电机的石脑油聚合反应釜、压延硫化厂房、子午线轮胎钢托架与硫磺U型散料口。", "builder": build_mod_synthetic_rubber_plant},
    {"id": "mod_nitration_tnt_plant", "name": "TNT 硝化安全化工厂", "en": "Blast-Walled TNT Nitration Plant", "category": "mod_chem", "techIds": ["e3_tnt"], "techLabel": "时代三爆破 · TNT 硝化", "roleId": "r29_road_tbm", "footprint": [19.6, 15.6], "dynamicHooks": ["tnt_plant/beacon"], "desc": "补齐 e3_tnt：斜撑钢筋混凝土防爆挡墙、四角独立避雷针塔、盘管夹套三联不锈钢硝化釜、消防雨淋红管与防爆出料口。", "builder": build_mod_nitration_tnt_plant},
    {"id": "mod_asphalt_batch_plant", "name": "现代重油沥青拌合站", "en": "Heavy-Oil Asphalt Batching Plant", "category": "mod_chem", "techIds": ["e3_asphalt"], "techLabel": "时代三路网 · 沥青拌合", "roleId": "r29_road_tbm", "footprint": [21.6, 14.6], "dynamicHooks": ["asphalt_plant/dryer"], "desc": "补齐 e3_asphalt：三联冷骨料斗、双托轮滚圈倾斜烘干滚筒、布袋除尘器群、斗式提升机、高架筛分拌合楼与主控室。", "builder": build_mod_asphalt_batch_plant},
    {"id": "mod_coi_distillation_tower", "name": "衔接式三级原油分馏塔", "en": "CoI Modular Crude Distillation Column", "category": "mod_coi", "techIds": ["e3_dist1", "e3_dist2", "e3_dist3"], "techLabel": "工业巨头接口 · 原油三级分馏", "roleId": "r26_chem_op", "footprint": [17.6, 15.6], "dynamicHooks": ["coi_distill/pipe_ports"], "desc": "参考《工业巨头》接口级核心装置：21m四层黄护栏钢梯主塔，1路黑褐原油进，4路重油/柴油/石脑油/酸性水多色管出。", "builder": build_mod_coi_distillation_tower},
    {"id": "mod_coi_hydrocracker_unit", "name": "衔接式催化裂化加氢塔", "en": "CoI Catalytic Hydrocracker Unit", "category": "mod_coi", "techIds": ["e3_crack"], "techLabel": "工业巨头接口 · 催化裂化", "roleId": "r26_chem_op", "footprint": [17.6, 14.6], "dynamicHooks": ["coi_cracker/pipe_ports"], "desc": "交叉斜撑外骨骼钢架双高压反应器 + 气体分离塔，接收重油与氢气双管，产出高标号柴油与清洁燃料气。", "builder": build_mod_coi_hydrocracker_unit},
    {"id": "mod_coi_tank_farm", "name": "衔接式石化球罐与储罐群", "en": "CoI Sight-Gauge Petrochem Tank Farm", "category": "mod_coi", "techIds": ["e3_oil", "e3_dist3"], "techLabel": "工业巨头接口 · 石化储运", "roleId": "r26_chem_op", "footprint": [21.6, 15.6], "dynamicHooks": ["coi_tank_farm/pipe_ports"], "desc": "防溢混凝土围堤内设双立式油罐（带外部液位透明色柱）与双球罐，四路法兰管口无缝对接管网。", "builder": build_mod_coi_tank_farm},
    {"id": "mod_coi_belt_warehouse", "name": "衔接式自动化智能立库", "en": "CoI Automated AS/RS High-Bay Warehouse", "category": "mod_coi", "techIds": ["e3_conveyor"], "techLabel": "工业巨头接口 · 自动缓冲立库", "roleId": "r28_assembler", "footprint": [17.6, 13.6], "dynamicHooks": ["coi_warehouse/ports", "coi_warehouse/asrs_shuttle"], "desc": "正面设通透玻璃高架立体货架视窗（内见三层托盘与堆垛机）、挑出雨棚、三联卷帘防撞装卸月台及双侧四传送带口。", "builder": build_mod_coi_belt_warehouse},
    {"id": "mod_coi_fluid_pump_hub", "name": "工业管网加压泵站与阀室", "en": "CoI Pipeline Booster Pump Station", "category": "mod_coi", "techIds": ["e3_conveyor"], "techLabel": "工业巨头接口 · 流体泵站", "roleId": "r26_chem_op", "footprint": [11.6, 9.6], "dynamicHooks": ["coi_pump_hub/pumps"], "desc": "钢棚下方并排三套离心加压泵组、红手轮阀门与透明观察视窗管道，支持净水、柴油与强酸干线增压。", "builder": build_mod_coi_fluid_pump_hub},
    {"id": "mod_gas_turbine_ccgt", "name": "燃气轮机联合循环电站", "en": "Modern Combined-Cycle Gas Power Plant", "category": "mod_energy", "techIds": ["e3_dist3", "e3_crack"], "techLabel": "现代能源 · 燃气联合循环", "roleId": "r38_nuclear_eng", "footprint": [25.6, 17.6], "dynamicHooks": ["gas_ccgt/stacks"], "desc": "高效现代清洁调峰电厂：隔音燃机主厂房、带膨胀节双余热锅炉高烟囱、百叶空气过滤室与三相瓷瓶高压升压开关站。", "builder": build_mod_gas_turbine_ccgt},
    {"id": "mod_wind_turbine_array", "name": "现代兆瓦级风力发电机组", "en": "Modern Multi-MW 3-Blade Wind Turbine", "category": "mod_energy", "techIds": ["e3_solar", "t_aero"], "techLabel": "现代能源 · 绿色风电", "roleId": "r35_net_eng", "footprint": [13.6, 13.6], "dynamicHooks": ["wind_turbine/rotor_blades"], "desc": "38m高法兰分段锥形白钢塔、尾顶散热器与双风速仪机舱、五段扭转渐缩翼型红白三叶片风轮与散热翅片箱变。", "builder": build_mod_wind_turbine_array},
    {"id": "mod_telecom_5g_tower", "name": "5G 广域通信基站与机房", "en": "5G Telecom Base Station & Lattice Tower", "category": "mod_hitech", "techIds": ["t_mobile", "e3_server_station"], "techLabel": "现代通信 · 5G 与物联网", "roleId": "r35_net_eng", "footprint": [13.6, 13.6], "dynamicHooks": ["telecom_5g/beacon"], "desc": "补齐 t_mobile / e3_server_station：五层交叉斜撑镀锌角钢塔、馈线桥架、双层三扇区64T64R Massive MIMO AAU+RRU与微波鼓。", "builder": build_mod_telecom_5g_tower},
    {"id": "mod_drone_logistics_hub", "name": "城市无人机蜂巢货运港", "en": "Automated Urban Cargo Drone Hive Hub", "category": "mod_hitech", "techIds": ["e3_drone_net", "e4_swarm"], "techLabel": "现代物流 · 无人机货运网", "roleId": "r37_pilot", "footprint": [21.6, 17.6], "dynamicHooks": ["drone_hub/drones"], "desc": "补齐 e3_drone_net：屋顶四格青色发光停机坪、四架带滑橇与涵道桨的重载货运四旋翼无人机、玻璃空管塔与地面传送带口。", "builder": build_mod_drone_logistics_hub},
    {"id": "mod_container_terminal_hub", "name": "全自动集装箱深水泊位场", "en": "Automated Intermodal Container Terminal", "category": "mod_logistics", "techIds": ["e3_dtrain", "e3_asphalt"], "techLabel": "现代交通 · 集装箱海铁联运", "roleId": "r30_excavator_op", "footprint": [31.6, 21.6], "dynamicHooks": ["container_hub/rmg_crane"], "desc": "参考《狂热运输2》现代港：双悬臂A字门腿RMG轨道龙门吊（含玻璃司机室与吊具）、带瓦楞肋/角件/锁杆集装箱堆场与集卡。", "builder": build_mod_container_terminal_hub},
    {"id": "mod_freight_interchange", "name": "立体高速货运分拨枢纽", "en": "Elevated Highway & Cross-Dock Freight Hub", "category": "mod_logistics", "techIds": ["e3_asphalt", "e3_mine2"], "techLabel": "现代交通 · 立体高速货运", "roleId": "r30_excavator_op", "footprint": [27.6, 19.6], "dynamicHooks": ["freight_hub/ports"], "desc": "参考《天际线2》立体物流：停靠三辆铰接半挂重卡的六门分拨中心，背靠中央防撞墙+路灯+绿牌龙门架的四车道高架高速桥。", "builder": build_mod_freight_interchange},
]
