# -*- coding: utf-8 -*-
"""
mod_assets_industrial.py — 16 Missing Era 3 Modern Industrial, Energy, CoI Ported Facilities & Logistics Hubs
Every facility includes standardized Captain-of-Industry physical ports:
  - Flat Belt Ports (Yellow Frame + Cyan/Amber LED)
  - U-Bulk Loose Chute Ports (Orange Frame)
  - Flanged Fluid Pipe Sockets (Color-coded ISO collar + Sight Glass stub)
"""
import math
from sculta_mod_kit import ModernBuilder, f


def build_mod_chlor_alkali_plant():
    b = ModernBuilder("chlor_alkali", "Era 3 Industrial Chlor-Alkali Brine Electrolysis Plant (e3_electrolysis, ~22m x 16m x 11m)")
    b.pad(21.6, 15.6, 0.28)
    # High-current DC Rectifier & Cell Room Hall (+Y rear)
    b.steel_hall(14.0, 7.2, 6.2, x=-2.2, y=2.6, z0=0.28, wall_mat="steel_light", accent_mat="ind_teal", bays_x=5, bays_y=2, grp="cell_hall")
    # Heavy Copper Busbar Bridge carrying DC power from rectifier transformer into cell banks!
    b.box(4.6, 4.4, 3.8, x=7.4, y=2.6, z0=0.28, mat="steel_slate", grp="rectifier")
    for by in (1.4, 2.6, 3.8):
        b.box(3.4, 0.28, 0.24, x=5.6, y=by, z0=3.2, mat="copper_bus", grp="busbars")
    # Twin vertical Gas Scrubbing & Drying Towers (-Y front): Yellow-Green Chlorine + Cyan Hydrogen!
    b.process_column(-5.6, -4.2, 0.28, r=1.25, h=8.6, mat="steel_white", band_mat="fl_chlorine", decks=2, grp="cl2_tower")
    b.process_column(-1.2, -4.2, 0.28, r=1.15, h=7.8, mat="steel_white", band_mat="fl_gas", decks=2, grp="h2_tower")
    # Horizontal pressurized gas spherical/cylindrical buffer tanks (+X front)
    for tx, fm in [(3.4, "fl_chlorine"), (6.8, "fl_gas")]:
        b.cyl(1.15, 4.2, x=tx, y=-4.2, z0=2.0, segs=14, axis="y", mat="steel_white", grp="tanks")
        b.pipe(1.22, 1.12, 0.55, x=tx, y=-4.2, z0=2.0, segs=14, mat=fm, grp="tanks", rot=(90, 0, 0))
        for sy in (-5.6, -2.8):
            b.box(1.6, 0.35, 1.35, x=tx, y=sy, z0=0.28, mat="conc_mid", grp="tanks")
    # Standardized CoI Pipe Ports: Brine IN (-X), Chlorine OUT (+Y/-Y), Hydrogen OUT (+X)!
    b.port_pipe_socket(-9.2, 2.6, 1.55, face="-x", fluid_mat="fl_brine", io="in")
    b.port_pipe_socket(-5.6, -6.8, 1.55, face="-y", fluid_mat="fl_chlorine", io="out")
    b.port_pipe_socket(-1.2, -6.8, 1.55, face="-y", fluid_mat="fl_gas", io="out")
    b.sight_pipe_seg(-5.6, -2.8, 4.6, -5.6, -1.0, 4.6, r=0.26, fluid_mat="fl_chlorine")
    b.sight_pipe_seg(-1.2, -2.8, 4.6, -1.2, -1.0, 4.6, r=0.26, fluid_mat="fl_gas")
    return b.build()


def build_mod_lithium_battery_fab():
    b = ModernBuilder("lithium_fab", "Era 3 EV & Grid Lithium-Ion Battery Gigafactory (e2_libattery, ~26m x 18m x 11m)")
    b.pad(25.6, 17.6, 0.28)
    # Sleek Cleanroom Dry-Room White & Cobalt-Blue Battery Coating + Cell Assembly Hall
    b.steel_hall(20.6, 10.8, 8.2, x=0, y=1.4, z0=0.28, wall_mat="clean_white", accent_mat="ind_blue", bays_x=7, bays_y=3, grp="gigahall")
    # Rooftop Dry-Room Dehumidifier Silos & Solar Accent Panels
    for sx in (-6.5, -2.2, 2.2, 6.5):
        b.box(3.4, 2.2, 1.35, x=sx, y=2.6, z0=8.72, mat="steel_light", grp="rooftop")
        b.box(3.2, 2.4, 0.14, x=sx, y=-1.6, z0=8.95, mat="glass_solar", grp="rooftop", rot=(18, 0, 0))
    # Front Glass R&D Mezzanine & Glowing High-Voltage Battery Icon Sign (-Y)
    b.box(9.2, 2.2, 5.2, x=0, y=-4.6, z0=0.28, mat="glass_curtain", grp="front_lab")
    b.box(9.6, 2.5, 0.45, x=0, y=-4.6, z0=5.48, mat="ind_blue", grp="front_lab")
    b.box(3.2, 0.16, 0.72, x=0, y=-5.82, z0=6.45, mat="led_cyan", grp="signage")
    # Electrolyte Solvent Silo Pair (+X side)
    for sy in (-1.2, 2.6):
        b.cyl(1.25, 6.4, x=11.4, y=sy, z0=0.28, segs=14, mat="alu_silver", grp="electrolyte")
        b.pipe(1.30, 1.22, 0.45, x=11.4, y=sy, z0=4.8, segs=14, mat="fl_acid", grp="electrolyte")
    # Standardized CoI Ports: Lithium/Acid Pipe IN (-X), Copper/Graphite Belt IN (-X), Battery Module Belt OUT (+X & -Y)!
    b.port_pipe_socket(-10.3, 4.2, 1.55, face="-x", fluid_mat="fl_acid", io="in")
    b.port_flat_belt(-10.3, -1.2, 0.28, face="-x", io="in")
    b.port_flat_belt(10.3, -2.8, 0.28, face="+x", io="out")
    b.port_flat_belt(6.2, -4.0, 0.28, face="-y", io="out")
    return b.build()


def build_mod_synthetic_rubber_plant():
    b = ModernBuilder("rubber_plant", "Era 3 Synthetic Rubber Polymerization & Tire Plant (e3_rubber, ~22m x 16m x 11.5m)")
    b.pad(21.6, 15.6, 0.28)
    # Vulcanization & Calendering Steel Hall (+X)
    b.steel_hall(12.4, 9.6, 6.8, x=3.2, y=1.0, z0=0.28, wall_mat="steel_light", accent_mat="safety_orange", bays_x=4, bays_y=3, grp="calender_hall")
    # Polymerization Reactor Kettle Vessels + Steam Vent Stack (-X)
    for ry in (-2.2, 2.2):
        b.process_column(-5.8, ry, 0.28, r=1.45, h=8.2, mat="steel_slate", band_mat="fl_naphtha", decks=2, grp="reactors")
    b.sight_pipe_seg(-4.4, -2.2, 3.8, -3.0, -2.2, 3.8, r=0.28, fluid_mat="fl_naphtha")
    b.sight_pipe_seg(-4.4, 2.2, 3.8, -3.0, 2.2, 3.8, r=0.28, fluid_mat="fl_steam")
    # Outdoor Tire Curing Yard Rack (-Y)
    for tx in (-2.2, 0.2, 2.6):
        for k in range(3):
            b.pipe(0.75, 0.36, 0.34, x=tx, y=-5.6, z0=0.30 + k * 0.36, segs=12, mat="rubber_belt", grp="tire_yard")
    # Standardized CoI Ports: Naphtha Pipe IN (-X), Sulfur U-Bulk IN (-X), Rubber/Tire Flat Belt OUT (+X)!
    b.port_pipe_socket(-8.8, -2.2, 1.55, face="-x", fluid_mat="fl_naphtha", io="in")
    b.port_bulk_u(-8.8, 3.6, 0.28, face="-x", io="in")
    b.port_flat_belt(9.4, 1.0, 0.28, face="+x", io="out")
    return b.build()


def build_mod_nitration_tnt_plant():
    b = ModernBuilder("tnt_plant", "Era 3 Blast-Walled TNT Nitration Chemical Facility (e3_tnt, ~20m x 16m x 9.5m)")
    b.pad(19.6, 15.6, 0.28, hazard_strip=True)
    # Reinforced Sloped Concrete Blast-Deflection Berm Walls ringing the Nitration Reactors!
    for sy in (-6.6, 6.6):
        b.box(16.8, 1.15, 4.4, x=0, y=sy, z0=0.28, mat="conc_mid", grp="blast_wall")
        b.box(16.8, 1.25, 0.36, x=0, y=sy, z0=4.68, mat="hazard_red", grp="blast_wall")
    # Armored Nitration Control Bunker (+X) & 3 Stainless Nitration Autoclaves (-X)
    b.steel_hall(8.2, 8.8, 5.6, x=3.6, y=0, z0=0.28, wall_mat="conc_light", accent_mat="hazard_red", bays_x=3, bays_y=2, grp="bunker", clerestory=False)
    for ny in (-3.0, 0.0, 3.0):
        b.cyl(1.15, 5.2, x=-4.2, y=ny, z0=0.88, segs=14, mat="alu_silver", grp="autoclaves")
        b.sphere(1.15, x=-4.2, y=ny, z=6.08, segs=14, rings=8, scale=(1, 1, 0.55), mat="alu_silver", grp="autoclaves")
        b.box(1.8, 1.8, 0.65, x=-4.2, y=ny, z0=0.28, mat="conc_dark", grp="autoclaves")
    # Overhead red hazard warning beacon + Twin Acid/Naphtha Pipe Inputs & Blast-Proof Belt OUT!
    b.cyl(0.28, 0.45, x=3.6, y=0, z0=6.12, segs=10, mat="led_red", grp="beacon")
    b.port_pipe_socket(-8.4, -2.2, 1.55, face="-x", fluid_mat="fl_acid", io="in")
    b.port_pipe_socket(-8.4, 2.2, 1.55, face="-x", fluid_mat="fl_naphtha", io="in")
    b.port_flat_belt(7.8, 0, 0.28, face="+x", io="out")
    return b.build()


def build_mod_asphalt_batch_plant():
    b = ModernBuilder("asphalt_plant", "Era 3 Continuous Heavy-Oil Asphalt Batching Tower (e3_asphalt, ~22m x 15m x 14.5m)")
    b.pad(21.6, 14.6, 0.28)
    # 4-Bin Cold Aggregate Feeder Hoppers (-X) feeding inclined Rotary Dryer Drum!
    for i in range(3):
        hy = -3.4 + i * 3.4
        b.cone(1.45, 0.45, 2.4, x=-7.6, y=hy, z0=1.2, segs=4, mat="steel_slate", grp="hoppers", rotz=45)
        b.box(2.2, 2.2, 1.0, x=-7.6, y=hy, z0=0.28, mat="steel_dark", grp="hoppers")
    # Inclined Rotary Aggregate Dryer Drum (Center)
    b.cyl(1.35, 7.6, x=-1.6, y=0, z0=2.8, segs=14, axis="x", mat="steel_dark", grp="dryer", rot=(0, -8, 0))
    b.pipe(1.44, 1.34, 0.45, x=-1.6, y=0, z0=2.8, segs=14, mat="safety_orange", grp="dryer", rot=(0, 82, 0))
    # Tall Hot-Mix Mixing & Truck Loadout Silo Tower (+X = +5.6, rising to 14.5m!)
    b.box(5.4, 5.4, 4.2, x=5.6, y=0, z0=0.28, mat="steel_dark", grp="mixing_tower")  # drive-through truck bay
    b.box(5.6, 5.6, 9.2, x=5.6, y=0, z0=4.48, mat="steel_light", grp="mixing_tower")
    b.box(5.8, 5.8, 0.55, x=5.6, y=0, z0=13.2, mat="safety_yellow", grp="mixing_tower")
    # Heated Bitumen Heavy-Oil Storage Tank (+Y rear)
    b.cyl(1.85, 5.6, x=-1.2, y=4.6, z0=2.1, segs=14, axis="x", mat="steel_slate", grp="bitumen_tank")
    b.pipe(1.92, 1.84, 0.45, x=-1.2, y=4.6, z0=2.1, segs=14, mat="fl_heavy", grp="bitumen_tank", rot=(0, 90, 0))
    # Ports: Heavy Oil Pipe IN (+Y), Aggregate U-Bulk IN (-X), Asphalt Belt OUT (+X)
    b.port_pipe_socket(-1.2, 6.2, 1.55, face="+y", fluid_mat="fl_heavy", io="in")
    b.port_bulk_u(-9.4, 0, 0.28, face="-x", io="in")
    b.port_flat_belt(8.4, 0, 0.28, face="+x", io="out")
    return b.build()


def build_mod_coi_distillation_tower():
    b = ModernBuilder("coi_distill", "Captain-of-Industry Modular Crude Oil Distillation Column (1 Crude IN -> 4 Color Pipes OUT, ~18m x 16m x 21m)")
    b.pad(17.6, 15.6, 0.28)
    # Furnace Pre-Heater Box (-X) + Giant 21m Main Fractionating Column (Center) + Secondary Stripper (+X)
    b.box(5.2, 5.4, 5.8, x=-5.0, y=0, z0=0.28, mat="steel_slate", grp="furnace")
    b.cyl(0.68, 7.6, x=-5.0, y=0, z0=6.08, segs=12, mat="steel_dark", grp="furnace")
    b.pipe(0.75, 0.68, 0.55, x=-5.0, y=0, z0=12.2, segs=12, mat="hazard_red", grp="furnace")
    # Giant Fractionating Column with 4 Yellow-Railed Circular Steel Grating Decks!
    b.process_column(0.6, 0.4, 0.28, r=2.05, h=17.4, mat="alu_silver", band_mat="safety_yellow", decks=4, grp="main_column")
    # Overhead Reflux Condenser Drum & Steel Fin-Fan Cooler Rack (+X)
    b.process_column(5.4, -3.2, 0.28, r=1.15, h=9.6, mat="steel_galv", band_mat="fl_naphtha", decks=2, grp="stripper")
    b.box(4.8, 3.6, 2.8, x=5.2, y=3.6, z0=0.28, mat="steel_dark", grp="condenser")
    for fx in (4.0, 6.4):
        b.cyl(0.95, 0.35, x=fx, y=3.6, z0=3.08, segs=12, mat="steel_light", grp="condenser")
    # Internal color-coded interconnecting transparent sight pipes linking column trays to manifold!
    b.sight_pipe_seg(-2.4, 0, 2.6, -1.2, 0.4, 2.6, r=0.34, fluid_mat="fl_crude")
    b.sight_pipe_seg(2.4, 0.4, 12.2, 5.4, -3.2, 10.6, r=0.28, fluid_mat="fl_naphtha")
    b.sight_pipe_seg(2.4, 0.4, 7.4, 5.2, 3.6, 4.2, r=0.28, fluid_mat="fl_diesel")
    # ICONIC 1-IN / 4-OUT COLOR-CODED PIPE MANIFOLD:
    # Crude Oil IN (-X) -> Heavy Oil, Diesel, Naphtha, Sour Water OUT (+X)!
    b.port_pipe_socket(-7.8, 0.0, 1.55, face="-x", fluid_mat="fl_crude", io="in")
    b.port_pipe_socket(7.8, -5.2, 1.55, face="+x", fluid_mat="fl_heavy", io="out")
    b.port_pipe_socket(7.8, -1.8, 1.55, face="+x", fluid_mat="fl_diesel", io="out")
    b.port_pipe_socket(7.8,  1.8, 1.55, face="+x", fluid_mat="fl_naphtha", io="out")
    b.port_pipe_socket(7.8,  5.2, 1.55, face="+x", fluid_mat="fl_waste", io="out")
    return b.build()


def build_mod_coi_hydrocracker_unit():
    b = ModernBuilder("coi_cracker", "Captain-of-Industry Modular Catalytic Hydrocracker & Reformer Unit (~18m x 15m x 18.5m)")
    b.pad(17.6, 14.6, 0.28)
    # Twin High-Pressure Hydrocracker Reactors inside Open Steel Exoskeleton Truss Tower!
    for sx in (-3.2, 3.2):
        for sy in (-3.2, 3.2):
            b.box(0.32, 0.32, 14.8, x=sx, y=sy, z0=0.28, mat="steel_slate", grp="exoskeleton")
    for hz in (4.8, 9.6, 14.4):
        b.box(6.8, 6.8, 0.28, x=0, y=0, z0=hz, mat="steel_dark", grp="exoskeleton")
        b.box(7.0, 7.0, 0.14, x=0, y=0, z0=hz + 0.95, mat="safety_yellow", grp="exoskeleton")
    b.cyl(1.45, 13.6, x=-1.4, y=0, z0=1.2, segs=16, mat="alu_silver", grp="reactors")
    b.cyl(1.45, 13.6, x=1.4, y=0, z0=1.2, segs=16, mat="alu_silver", grp="reactors")
    b.sphere(1.45, x=-1.4, y=0, z=14.8, segs=14, rings=8, scale=(1, 1, 0.65), mat="safety_orange", grp="reactors")
    b.sphere(1.45, x=1.4, y=0, z=14.8, segs=14, rings=8, scale=(1, 1, 0.65), mat="safety_orange", grp="reactors")
    # Adjacent Flare / Separator Drum (+X)
    b.process_column(6.2, 2.2, 0.28, r=1.10, h=11.5, mat="steel_white", band_mat="fl_gas", decks=2, grp="separator")
    # Ports: Heavy Oil + Hydrogen IN (-X); Diesel + Fuel Gas OUT (+X)!
    b.port_pipe_socket(-7.8, -2.6, 1.55, face="-x", fluid_mat="fl_heavy", io="in")
    b.port_pipe_socket(-7.8,  2.6, 1.55, face="-x", fluid_mat="fl_gas", io="in")
    b.port_pipe_socket(7.8, -2.6, 1.55, face="+x", fluid_mat="fl_diesel", io="out")
    b.port_pipe_socket(7.8,  2.6, 1.55, face="+x", fluid_mat="fl_gas", io="out")
    return b.build()


def build_mod_coi_tank_farm():
    b = ModernBuilder("coi_tank_farm", "Captain-of-Industry Pressurized Sphere & Vertical Sight-Glass Tank Farm (~22m x 16m x 11.5m)")
    b.pad(21.6, 15.6, 0.28)
    # Concrete Secondary Containment Bund Wall ringing the tank farm!
    for sy in (-7.2, 7.2):
        b.box(20.6, 0.48, 1.15, x=0, y=sy, z0=0.28, mat="conc_mid", grp="bund")
    for sx in (-10.1, 10.1):
        b.box(0.48, 14.8, 1.15, x=sx, y=0, z0=0.28, mat="conc_mid", grp="bund")
    # Two Giant Vertical Atmospheric Fluid Tanks (-X, with external vertical transparent level sight gauges!)
    for ty, fm in [(-3.4, "fl_diesel"), (3.4, "fl_crude")]:
        b.cyl(2.85, 7.6, x=-5.2, y=ty, z0=0.28, segs=18, mat="steel_white", grp="vert_tanks")
        b.pipe(2.94, 2.82, 0.72, x=-5.2, y=ty, z0=5.8, segs=18, mat=fm, grp="vert_tanks")
        b.cone(2.92, 0.45, 0.95, x=-5.2, y=ty, z0=7.88, segs=18, mat="steel_light", grp="vert_tanks")
        # Vertical sight-level column on -Y / +Y showing fluid color!
        b.cyl(0.24, 6.2, x=-5.2, y=ty + (-3.05 if ty < 0 else 3.05), z0=0.95, segs=10, mat=fm, grp="level_gauge")
    # Two High-Pressure Spherical Hortonsphere Gas Tanks (+X) on 6 diagonal steel legs!
    for ty, fm in [(-3.4, "fl_gas"), (3.4, "fl_naphtha")]:
        b.sphere(3.05, x=4.6, y=ty, z=5.8, segs=18, rings=12, mat="steel_white", grp="spheres")
        b.pipe(3.14, 2.98, 0.48, x=4.6, y=ty, z0=5.55, segs=18, mat=fm, grp="spheres")
        for k in range(6):
            ang = k * math.pi / 3.0
            b.cyl(0.22, 5.2, x=4.6 + math.cos(ang) * 2.55, y=ty + math.sin(ang) * 2.55, z0=0.28, segs=8, mat="steel_slate", grp="spheres")
    # Connecting Catwalk Bridge with vertical steel support bents between tank tops + 4 Pipe Ports!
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
    b = ModernBuilder("coi_warehouse", "Captain-of-Industry Automated High-Bay Conveyor Buffer Warehouse (~18m x 14m x 10.5m)")
    b.pad(17.6, 13.6, 0.28)
    b.steel_hall(14.6, 10.8, 9.2, x=0, y=0, z0=0.28, wall_mat="steel_light", accent_mat="safety_yellow", bays_x=5, bays_y=3, grp="warehouse")
    # Large Digital Stock Telemetry Sign + Truck Loading Docks (-Y)
    b.box(6.4, 0.18, 1.45, x=0, y=-5.48, z0=6.8, mat="steel_dark", grp="signage")
    b.box(5.8, 0.22, 0.85, x=0, y=-5.52, z0=7.1, mat="led_amber", grp="signage")
    for dx in (-3.6, 0.0, 3.6):
        b.box(2.6, 0.32, 3.4, x=dx, y=-5.44, z0=0.28, mat="steel_dark", grp="docks")
        b.box(2.8, 0.18, 0.24, x=dx, y=-5.54, z0=3.70, mat="safety_yellow", grp="docks")
    # Quad Standardized CoI Conveyor Ports on -X (IN) & +X (OUT): Flat Belt + U-Bulk!
    b.port_flat_belt(-7.3, -2.6, 0.28, face="-x", io="in")
    b.port_bulk_u(-7.3, 2.6, 0.28, face="-x", io="in")
    b.port_flat_belt(7.3, -2.6, 0.28, face="+x", io="out")
    b.port_bulk_u(7.3, 2.6, 0.28, face="+x", io="out")
    return b.build()


def build_mod_coi_fluid_pump_hub():
    b = ModernBuilder("coi_pump_hub", "Captain-of-Industry Industrial Pipeline Booster Pump & Valve Station (~12m x 10m x 5.8m)")
    b.pad(11.6, 9.6, 0.28)
    # Open Steel Weather Canopy over 4 Color-Coded Industrial Centrifugal Booster Pumps!
    for sx in (-4.8, 4.8):
        for sy in (-3.6, 3.6):
            b.box(0.28, 0.28, 4.8, x=sx, y=sy, z0=0.28, mat="steel_slate", grp="canopy")
    b.box(10.6, 8.2, 0.34, x=0, y=0, z0=5.08, mat="steel_light", grp="canopy")
    b.box(10.8, 8.4, 0.24, x=0, y=0, z0=4.84, mat="ind_blue", grp="canopy")
    # 3 Parallel High-Flow Sight-Glass Booster Lines with Centrifugal Pump Volutes & Motors!
    for py, fm in [(-2.4, "fl_water"), (0.0, "fl_diesel"), (2.4, "fl_acid")]:
        b.sight_pipe_seg(-5.2, py, 1.55, 5.2, py, 1.55, r=0.34, fluid_mat=fm, grp="lines")
        b.cyl(0.68, 0.95, x=-0.8, y=py, z0=1.55, segs=12, axis="x", mat="ind_blue", grp="pumps")
        b.cyl(0.54, 1.15, x=0.8, y=py, z0=1.55, segs=12, axis="x", mat="steel_dark", grp="pumps")
        b.box(2.6, 1.1, 0.95, x=0, y=py, z0=0.28, mat="conc_dark", grp="pumps")
        b.port_pipe_socket(-5.2, py, 1.55, face="-x", fluid_mat=fm, io="in")
        b.port_pipe_socket(5.2, py, 1.55, face="+x", fluid_mat=fm, io="out")
    return b.build()


def build_mod_gas_turbine_ccgt():
    b = ModernBuilder("gas_ccgt", "Modern Combined-Cycle Gas Turbine Power Plant (CCGT, ~26m x 18m x 16.5m)")
    b.pad(25.6, 17.6, 0.28)
    # Main Acoustic Gas Turbine Generator Hall (-X)
    b.steel_hall(14.4, 9.6, 7.6, x=-4.2, y=1.2, z0=0.28, wall_mat="steel_white", accent_mat="ind_blue", bays_x=5, bays_y=3, grp="turbine_hall")
    # Twin Giant HRSG (Heat Recovery Steam Generator) Exhaust Stacks (+X, 16.5m)!
    for sy in (-2.2, 3.8):
        b.box(5.6, 4.4, 8.8, x=6.4, y=sy, z0=0.28, mat="steel_slate", grp="hrsg")
        b.cyl(1.15, 7.6, x=7.4, y=sy, z0=9.08, segs=14, mat="alu_silver", grp="stacks")
        b.pipe(1.22, 1.14, 0.55, x=7.4, y=sy, z0=15.4, segs=14, mat="hazard_red", grp="stacks")
    # Air Intake Filter Houses (-Y front) + High-Voltage Switchyard Transformers (+X front)
    for ix in (-8.2, -2.6):
        b.box(3.8, 3.2, 4.4, x=ix, y=-5.4, z0=0.28, mat="steel_galv", grp="intakes")
        b.box(3.4, 0.22, 2.8, x=ix, y=-7.04, z0=1.2, mat="steel_dark", grp="intakes")
    for tx in (3.6, 7.2, 10.2):
        b.box(2.2, 2.2, 2.6, x=tx, y=-6.2, z0=0.28, mat="steel_slate", grp="switchyard")
        b.cyl(0.18, 1.8, x=tx, y=-6.2, z0=2.88, segs=8, mat="clean_white", grp="switchyard")
    # Fuel Gas & Cooling Water Pipe Ports!
    b.port_pipe_socket(-11.4, -1.2, 1.55, face="-x", fluid_mat="fl_gas", io="in")
    b.port_pipe_socket(-11.4,  3.6, 1.55, face="-x", fluid_mat="fl_water", io="in")
    return b.build()


def build_mod_wind_turbine_array():
    b = ModernBuilder("wind_turbine", "Modern Multi-Megawatt 3-Blade Wind Turbine & Step-Up Substation (~14m x 14m x 36m)")
    b.pad(13.6, 13.6, 0.28, mat="grass_turf", curb="conc_mid", hazard_strip=False)
    b.box(7.8, 7.8, 0.36, x=0, y=0, z0=0.28, mat="conc_pad", grp="pad")
    # Tapered Tubular White Steel Tower (Z=0.6..25.6m) with red aviation safety bands!
    b.cone(1.55, 0.78, 25.0, x=0, y=0, z0=0.64, segs=16, mat="clean_white", grp="tower")
    b.box(1.15, 0.35, 2.2, x=0, y=-1.52, z0=0.64, mat="steel_dark", grp="tower")
    # Sleek Aerodynamic Nacelle Housing + Aviation Beacon at Z=25.6m
    b.box(2.1, 4.8, 2.1, x=0, y=0.6, z0=24.8, mat="clean_white", grp="nacelle")
    b.cyl(0.22, 0.45, x=0, y=2.2, z0=26.9, segs=8, mat="led_red", grp="nacelle")
    # INDEPENDENT ROTOR HUB & 3 AERODYNAMIC TAPERED BLADES (11m radius, reaches 36.6m!)
    b.raw(f'hub_sp = cone(0.92, 0.14, 1.9, segs=12, z0=0) | rot(90, 0, 0) | move(0, -1.8, 25.85) | {b.m("clean_white")} | {b.g("rotor_blades")}')
    # Use rotated narrow tapered boxes for 3 crisp 120-deg wind blades facing -Y
    for deg in (0, 120, 240):
        rad = math.radians(deg)
        bx = math.sin(rad) * 5.6
        bz = 25.85 + math.cos(rad) * 5.6
        b.box(0.82, 0.22, 10.6, x=bx, y=-2.25, z0=bz - 5.3, mat="clean_white", grp="rotor_blades", rot=(0, deg, 0))
        tx = math.sin(rad) * 9.8
        tz = 25.85 + math.cos(rad) * 9.8
        b.box(0.56, 0.26, 2.0, x=tx, y=-2.25, z0=tz - 1.0, mat="hazard_red", grp="rotor_blades", rot=(0, deg, 0))
    # Ground Step-Up Transformer Container (+X)
    b.box(3.2, 2.4, 2.4, x=4.6, y=3.6, z0=0.28, mat="steel_slate", grp="substation")
    return b.build()


def build_mod_telecom_5g_tower():
    b = ModernBuilder("telecom_5g", "Era 3 Modern 5G Wide-Area Telecom Base Station & Core Shelter (t_mobile/e3_server_station, ~14m x 14m x 32m)")
    b.pad(13.6, 13.6, 0.28)
    # Armored Telecom Equipment Shelter + Backup Generator (-X)
    b.steel_hall(6.4, 5.4, 3.6, x=-3.2, y=2.4, z0=0.28, wall_mat="clean_white", accent_mat="ind_blue", bays_x=3, bays_y=2, grp="shelter", hvac=False, clerestory=False)
    b.box(2.4, 1.4, 1.6, x=-3.2, y=-3.2, z0=0.28, mat="safety_yellow", grp="generator")
    # Tall 30m 4-Legged Galvanized Steel Lattice 5G Communications Tower (+X = +2.8)!
    tx, ty = 2.8, 0.0
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.tube([(tx + sx * 2.4, ty + sy * 2.4, 0.28), (tx + sx * 0.55, ty + sy * 0.55, 29.5)], r=0.14, mat="steel_galv", grp="lattice")
    for hz, hw in [(6.5, 4.0), (13.0, 3.1), (19.5, 2.2), (25.5, 1.5)]:
        b.box(hw, hw, 0.16, x=tx, y=ty, z0=hz, mat="steel_slate", grp="lattice")
    # 5G Sector Antenna Arrays (3-sector circular mounts) + Microwave Dish Drums + Red Beacon!
    for az in (21.5, 26.8):
        b.pipe(1.45, 1.32, 0.16, x=tx, y=ty, z0=az, segs=12, mat="steel_dark", grp="antennas")
        for k in range(6):
            ang = k * math.pi / 3.0
            b.box(0.32, 0.18, 2.2, x=tx + math.cos(ang) * 1.52, y=ty + math.sin(ang) * 1.52,
                  z0=az - 0.8, mat="clean_white", grp="antennas", rot=(0, 0, math.degrees(ang) + 90))
    b.cyl(0.85, 0.35, x=tx - 1.4, y=ty - 0.6, z0=16.5, segs=14, axis="x", mat="clean_white", grp="antennas")
    b.cyl(0.16, 3.2, x=tx, y=ty, z0=29.5, segs=8, mat="hazard_red", grp="antennas")
    b.sphere(0.30, x=tx, y=ty, z=32.7, segs=10, rings=8, mat="led_red", grp="beacon")
    return b.build()


def build_mod_drone_logistics_hub():
    b = ModernBuilder("drone_hub", "Era 3 Automated Urban Cargo Drone Hive & Conveyor Hub (e3_drone_net, ~22m x 18m x 12.5m)")
    b.pad(21.6, 17.6, 0.28)
    # Sleek Hexagonal / Modern Chamfered White-and-Cyan Drone Dispatch Center
    b.steel_hall(16.8, 12.6, 7.4, x=0, y=0.6, z0=0.28, wall_mat="clean_white", accent_mat="led_cyan", bays_x=6, bays_y=3, grp="hub_body", hvac=False)
    # Rooftop 4-Pad Automated Cargo Drone Landing Deck with Illuminated Cyan Rings & Parked Hexacopter Drones!
    b.box(17.4, 13.2, 0.38, x=0, y=0.6, z0=7.68, mat="asphalt_dark", grp="flight_deck")
    for px in (-4.4, 4.4):
        for py in (-2.4, 3.6):
            b.pipe(2.25, 1.95, 0.12, x=px, y=py, z0=8.08, segs=16, mat="led_cyan", grp="pads")
            b.box(1.1, 0.24, 0.08, x=px, y=py, z0=8.08, mat="safety_yellow", grp="pads")
            # Parked Heavy Quad-Rotor Cargo Drone hovering/ready on each pad!
            b.box(1.15, 0.85, 0.45, x=px, y=py, z0=8.45, mat="steel_dark", grp="drones")
            b.box(0.75, 0.55, 0.35, x=px, y=py, z0=8.12, mat="safety_orange", grp="drones")  # cargo parcel
            for rx in (-0.85, 0.85):
                for ry in (-0.75, 0.75):
                    b.pipe(0.38, 0.30, 0.08, x=px + rx, y=py + ry, z0=8.85, segs=10, mat="led_cyan", grp="drones")
    # Central Air-Traffic Control Glass Cupola rising to 12.5m
    b.cyl(2.1, 3.4, x=0, y=0.6, z0=8.06, segs=12, mat="glass_curtain", grp="atc_tower")
    b.cyl(2.4, 0.45, x=0, y=0.6, z0=11.46, segs=12, mat="clean_white", grp="atc_tower")
    # Automated Conveyor In/Out Ports on -X & +X!
    b.port_flat_belt(-8.4, 0.6, 0.28, face="-x", io="in")
    b.port_flat_belt(8.4, 0.6, 0.28, face="+x", io="out")
    return b.build()


def build_mod_container_terminal_hub():
    b = ModernBuilder("container_hub", "Transport Fever 2 / CS2 Automated Intermodal Container Terminal Hub (~32m x 22m x 18.5m)")
    b.pad(31.6, 21.6, 0.36, mat="conc_pad", curb="conc_dark", hazard_strip=True)
    # Dual Intermodal Rail Spurs along +Y rear + AGV Truck Lanes along -Y!
    for ry in (6.8, 9.2):
        b.box(31.0, 0.14, 0.12, x=0, y=ry - 0.7, z0=0.36, mat="alu_silver", grp="rails")
        b.box(31.0, 0.14, 0.12, x=0, y=ry + 0.7, z0=0.36, mat="alu_silver", grp="rails")
    # Giant Red-and-White Automated Rail-Mounted Gantry Crane (RMG) Straddling the Entire Container Stack Yard!
    for gx in (-7.2, 7.2):
        for sy in (-7.6, 5.4):
            b.box(0.85, 0.85, 13.6, x=gx, y=sy, z0=0.36, mat="hazard_red", grp="rmg_crane")
            b.box(1.6, 1.4, 1.1, x=gx, y=sy, z0=0.36, mat="safety_yellow", grp="rmg_crane")  # wheel bogie
        b.box(1.15, 16.4, 1.35, x=gx, y=-1.1, z0=13.96, mat="hazard_red", grp="rmg_crane")
        b.box(1.65, 2.2, 1.45, x=gx, y=-2.2, z0=12.4, mat="clean_white", grp="rmg_crane")  # trolley cab
        b.box(0.14, 0.14, 4.6, x=gx - 0.8, y=-2.2, z0=7.8, mat="steel_dark", grp="rmg_crane")
        b.box(0.14, 0.14, 4.6, x=gx + 0.8, y=-2.2, z0=7.8, mat="steel_dark", grp="rmg_crane")
        b.box(2.5, 5.8, 0.45, x=gx, y=-2.2, z0=7.4, mat="safety_yellow", grp="rmg_crane")  # container spreader!
    # Multi-Color Stacked 20ft/40ft Intermodal Shipping Containers inside Yard!
    cont_colors = ["hazard_red", "ind_blue", "ind_green", "safety_orange", "ind_teal", "safety_yellow"]
    idx = 0
    for cx in (-11.0, -3.5, 3.5, 11.0):
        for cy in (-4.4, -1.4, 1.8):
            tiers = 2 if (idx % 3 != 0) else 3
            for t in range(tiers):
                cm = cont_colors[(idx + t) % len(cont_colors)]
                b.box(6.1, 2.44, 2.55, x=cx, y=cy, z0=0.36 + t * 2.58, mat=cm, grp="containers")
            idx += 1
    # Automated Customs Gate & Belt Transfer Interface on -X!
    b.port_flat_belt(-15.2, -7.8, 0.36, face="-x", io="in")
    b.port_flat_belt(15.2, -7.8, 0.36, face="+x", io="out")
    return b.build()


def build_mod_freight_interchange():
    b = ModernBuilder("freight_hub", "Era 3 Modern Elevated Highway Viaduct & Logistics Cross-Dock Center (~28m x 20m x 11m)")
    b.pad(27.6, 19.6, 0.28, mat="asphalt_dark", curb="conc_mid", hazard_strip=False)
    # Modern Cross-Dock Freight Distribution Terminal Hall (-Y)
    b.steel_hall(20.6, 8.6, 6.2, x=0, y=-3.8, z0=0.28, wall_mat="steel_white", accent_mat="ind_blue", bays_x=7, bays_y=2, grp="crossdock")
    # 6 Numbered Semi-Truck Loading Bays along front (-Y)
    for dx in (-7.5, -4.5, -1.5, 1.5, 4.5, 7.5):
        b.box(2.3, 0.36, 3.2, x=dx, y=-8.15, z0=0.65, mat="steel_dark", grp="bays")
        b.box(2.5, 0.22, 0.22, x=dx, y=-8.25, z0=3.95, mat="safety_yellow", grp="bays")
    # Elevated 4-Lane Modern Concrete Box-Girder Highway Overpass along +Y rear (Z=6.8m)!
    for px in (-10.0, 0.0, 10.0):
        b.cyl(0.95, 6.2, x=px, y=5.6, z0=0.28, segs=12, mat="conc_light", grp="overpass")
        b.box(2.4, 5.2, 0.75, x=px, y=5.6, z0=6.25, mat="conc_mid", grp="overpass")
    b.box(28.0, 7.6, 0.85, x=0, y=5.6, z0=6.95, mat="asphalt_dark", grp="overpass")
    for sy in (1.9, 9.3):
        b.box(28.0, 0.36, 0.95, x=0, y=sy, z0=7.80, mat="conc_light", grp="overpass")
    # Crisp white highway lane markings + blue overhead highway gantry sign!
    for lx in (-10.5, -3.5, 3.5, 10.5):
        b.box(3.2, 0.18, 0.04, x=lx, y=5.6, z0=7.82, mat="asphalt_line", grp="overpass")
    b.box(0.28, 7.8, 0.36, x=0, y=5.6, z0=10.6, mat="steel_galv", grp="gantry_sign")
    b.box(0.32, 4.8, 1.45, x=-0.12, y=5.6, z0=9.9, mat="ind_green", grp="gantry_sign")
    # Belt Port Dock linking cross-dock to industrial network!
    b.port_flat_belt(-10.4, -3.8, 0.28, face="-x", io="in")
    b.port_flat_belt(10.4, -3.8, 0.28, face="+x", io="out")
    return b.build()


INDUSTRIAL_NEW16_SPECS = [
    {"id": "mod_chlor_alkali_plant", "name": "工业电解制氯制氢厂", "en": "Chlor-Alkali Electrolysis Plant", "category": "mod_chem", "techIds": ["e3_electrolysis"], "techLabel": "时代三化工 · 电解盐水", "roleId": "r26_chem_op", "footprint": [21.6, 15.6], "dynamicHooks": ["chlor_alkali/pipe_ports"], "desc": "补齐 e3_electrolysis：直流整流器室、铜母排桥、黄绿氯气与青白氢气干燥塔及标准化盐水/双气视窗管口。", "builder": build_mod_chlor_alkali_plant},
    {"id": "mod_lithium_battery_fab", "name": "锂电池超级工厂", "en": "Lithium-Ion Battery Gigafactory", "category": "mod_hitech", "techIds": ["e2_libattery"], "techLabel": "时代三储能 · 动力锂电池", "roleId": "r28_assembler", "footprint": [25.6, 17.6], "dynamicHooks": ["lithium_fab/ports", "lithium_fab/pipe_ports"], "desc": "补齐 e2_libattery：白蓝洁净干燥车间、屋顶除湿与光伏板、紫酸电解液罐及双传送带模组出货口。", "builder": build_mod_lithium_battery_fab},
    {"id": "mod_synthetic_rubber_plant", "name": "合成橡胶与轮胎厂", "en": "Synthetic Rubber & Tire Plant", "category": "mod_chem", "techIds": ["e3_rubber"], "techLabel": "时代三石化 · 合成橡胶", "roleId": "r26_chem_op", "footprint": [21.6, 15.6], "dynamicHooks": ["rubber_plant/ports"], "desc": "补齐 e3_rubber：石脑油聚合反应釜、压延硫化厂房、轮胎堆场与硫磺U型散料口+轮胎传送带出口。", "builder": build_mod_synthetic_rubber_plant},
    {"id": "mod_nitration_tnt_plant", "name": "TNT 硝化安全化工厂", "en": "Blast-Walled TNT Nitration Plant", "category": "mod_chem", "techIds": ["e3_tnt"], "techLabel": "时代三爆破 · TNT 硝化", "roleId": "r29_road_tbm", "footprint": [19.6, 15.6], "dynamicHooks": ["tnt_plant/beacon"], "desc": "补齐 e3_tnt：钢筋混凝土防爆挡墙、三联不锈钢硝化反应釜、双酸/甲苯管道口与防爆传送带出口。", "builder": build_mod_nitration_tnt_plant},
    {"id": "mod_asphalt_batch_plant", "name": "现代重油沥青拌合站", "en": "Heavy-Oil Asphalt Batching Plant", "category": "mod_chem", "techIds": ["e3_asphalt"], "techLabel": "时代三路网 · 沥青拌合", "roleId": "r29_road_tbm", "footprint": [21.6, 14.6], "dynamicHooks": ["asphalt_plant/dryer"], "desc": "补齐 e3_asphalt：冷骨料三联料斗、倾斜回转烘干滚筒、重油保温储罐与高架热料装车塔。", "builder": build_mod_asphalt_batch_plant},
    {"id": "mod_coi_distillation_tower", "name": "衔接式三级原油分馏塔", "en": "CoI Modular Crude Distillation Column", "category": "mod_coi", "techIds": ["e3_dist1", "e3_dist2", "e3_dist3"], "techLabel": "工业巨头接口 · 原油三级分馏", "roleId": "r26_chem_op", "footprint": [17.6, 15.6], "dynamicHooks": ["coi_distill/pipe_ports"], "desc": "参考《工业巨头》接口级核心装置：21m四层黄护栏钢梯主塔，1路黑褐原油进，4路重油/柴油/石脑油/酸性水多色管出。", "builder": build_mod_coi_distillation_tower},
    {"id": "mod_coi_hydrocracker_unit", "name": "衔接式催化裂化加氢塔", "en": "CoI Catalytic Hydrocracker Unit", "category": "mod_coi", "techIds": ["e3_crack"], "techLabel": "工业巨头接口 · 催化裂化", "roleId": "r26_chem_op", "footprint": [17.6, 14.6], "dynamicHooks": ["coi_cracker/pipe_ports"], "desc": "外骨骼钢架双高压反应器 + 气体分离塔，接收重油与氢气双管，产出高标号柴油与清洁燃料气。", "builder": build_mod_coi_hydrocracker_unit},
    {"id": "mod_coi_tank_farm", "name": "衔接式石化球罐与储罐群", "en": "CoI Sight-Gauge Petrochem Tank Farm", "category": "mod_coi", "techIds": ["e3_oil", "e3_dist3"], "techLabel": "工业巨头接口 · 石化储运", "roleId": "r26_chem_op", "footprint": [21.6, 15.6], "dynamicHooks": ["coi_tank_farm/pipe_ports"], "desc": "防溢混凝土围堤内设双立式油罐（带外部液位透明色柱）与双球罐，四路法兰管口无缝对接管网。", "builder": build_mod_coi_tank_farm},
    {"id": "mod_coi_belt_warehouse", "name": "衔接式自动化智能立库", "en": "CoI Automated High-Bay Buffer Warehouse", "category": "mod_coi", "techIds": ["e3_conveyor"], "techLabel": "工业巨头接口 · 自动缓冲仓", "roleId": "r28_assembler", "footprint": [17.6, 13.6], "dynamicHooks": ["coi_warehouse/ports"], "desc": "左右双侧标配平板传送带与U型散料双接口，正面配三联货运装卸月台与琥珀LED库存屏。", "builder": build_mod_coi_belt_warehouse},
    {"id": "mod_coi_fluid_pump_hub", "name": "工业管网加压泵站与阀室", "en": "CoI Pipeline Booster Pump Station", "category": "mod_coi", "techIds": ["e3_conveyor"], "techLabel": "工业巨头接口 · 流体泵站", "roleId": "r26_chem_op", "footprint": [11.6, 9.6], "dynamicHooks": ["coi_pump_hub/pumps"], "desc": "钢棚下方并排三套离心加压泵组与透明观察视窗管道，支持净水、柴油与强酸干线增压。", "builder": build_mod_coi_fluid_pump_hub},
    {"id": "mod_gas_turbine_ccgt", "name": "燃气轮机联合循环电站", "en": "Modern Combined-Cycle Gas Power Plant", "category": "mod_energy", "techIds": ["e3_dist3", "e3_crack"], "techLabel": "现代能源 · 燃气联合循环", "roleId": "r38_nuclear_eng", "footprint": [25.6, 17.6], "dynamicHooks": ["gas_ccgt/stacks"], "desc": "高效现代清洁调峰电厂：隔音燃机主厂房、双余热锅炉高烟囱、空气过滤室、高压升压站与燃料气管口。", "builder": build_mod_gas_turbine_ccgt},
    {"id": "mod_wind_turbine_array", "name": "现代兆瓦级风力发电机组", "en": "Modern Multi-MW 3-Blade Wind Turbine", "category": "mod_energy", "techIds": ["e3_solar", "t_aero"], "techLabel": "现代能源 · 绿色风电", "roleId": "r35_net_eng", "footprint": [13.6, 13.6], "dynamicHooks": ["wind_turbine/rotor_blades"], "desc": "36m高锥形白色钢塔、航空红白警示涂装三叶片独立旋转风轮与箱式升压站。", "builder": build_mod_wind_turbine_array},
    {"id": "mod_telecom_5g_tower", "name": "5G 广域通信基站与机房", "en": "5G Telecom Base Station & Lattice Tower", "category": "mod_hitech", "techIds": ["t_mobile", "e3_server_station"], "techLabel": "现代通信 · 5G 与物联网", "roleId": "r35_net_eng", "footprint": [13.6, 13.6], "dynamicHooks": ["telecom_5g/beacon"], "desc": "补齐 t_mobile / e3_server_station：32m镀锌四脚钢桁架塔、双层5G扇区天线阵、微波锅与核心机房。", "builder": build_mod_telecom_5g_tower},
    {"id": "mod_drone_logistics_hub", "name": "城市无人机蜂巢货运港", "en": "Automated Urban Cargo Drone Hive Hub", "category": "mod_hitech", "techIds": ["e3_drone_net", "e4_swarm"], "techLabel": "现代物流 · 无人机货运网", "roleId": "r37_pilot", "footprint": [21.6, 17.6], "dynamicHooks": ["drone_hub/drones"], "desc": "补齐 e3_drone_net：屋顶四格青色发光无人机停机坪、四架货运四旋翼无人机、玻璃空管塔与地面传送带口。", "builder": build_mod_drone_logistics_hub},
    {"id": "mod_container_terminal_hub", "name": "全自动集装箱深水泊位场", "en": "Automated Intermodal Container Terminal", "category": "mod_logistics", "techIds": ["e3_dtrain", "e3_asphalt"], "techLabel": "现代交通 · 集装箱海铁联运", "roleId": "r30_excavator_op", "footprint": [31.6, 21.6], "dynamicHooks": ["container_hub/rmg_crane"], "desc": "参考《狂热运输2》现代港口：双红白轨道式龙门吊、多色三层集装箱堆场、双货运铁轨与两侧传送带接驳口。", "builder": build_mod_container_terminal_hub},
    {"id": "mod_freight_interchange", "name": "立体高速货运分拨枢纽", "en": "Elevated Highway & Cross-Dock Freight Hub", "category": "mod_logistics", "techIds": ["e3_asphalt", "e3_mine2"], "techLabel": "现代交通 · 立体高速货运", "roleId": "r30_excavator_op", "footprint": [27.6, 19.6], "dynamicHooks": ["freight_hub/ports"], "desc": "参考《天际线2》现代立体物流：六连半挂卡车月台分拨中心背靠四车道混凝土高架高速桥与绿牌龙门架。", "builder": build_mod_freight_interchange},
]
