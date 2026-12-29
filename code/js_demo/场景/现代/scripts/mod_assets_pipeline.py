# -*- coding: utf-8 -*-
"""
mod_assets_pipeline.py — 10 Modular Captain-of-Industry Conveyor & Transparent-Sight-Glass Fluid Pipe Kits
1. pipe_belt_straight    — Modern Flat Rubber Conveyor Belt (Straight 8m, safety rails, rollers, support legs)
2. pipe_belt_curve       — 90-Degree Roller Curve Conveyor Belt
3. pipe_belt_ramp        — Elevated Inclined Conveyor Ramp with H-Frame Steel Trestles
4. pipe_belt_balancer    — 2-to-2 Automated Splitter / Merger Balancer Station
5. pipe_belt_bulk_u      — Dust-Sealed U-Shape Bulk Material Conveyor Trough (Ore/Coal/Sand/Pellets)
6. pipe_fluid_straight   — Transparent Sight-Glass Industrial Fluid Pipe (Straight 8m + color bands + arrow)
7. pipe_fluid_elbow      — 90-Degree Flanged Fluid Pipe Elbow with Pressure Gauge & Sight Stub
8. pipe_fluid_tee        — 3-Way Industrial Fluid Pipe Tee with Handwheel Valve & Sight Windows
9. pipe_fluid_rack       — Double-Deck Elevated Multi-Pipe Steel Rack Bridge (4 Color-Coded Fluids Overhead!)
10. pipe_fluid_port_dock — Standardized Factory Connection Manifold (Flat Belt + U-Bulk + 3 Fluid Ports!)
"""
import math
from sculta_mod_kit import ModernBuilder, f


def build_pipe_belt_straight():
    b = ModernBuilder("belt_straight", "CoI Flat Rubber Conveyor Belt (8m Straight Module)")
    # Steel trestle legs & cross-braces
    for sx in (-3.2, 0.0, 3.2):
        for sy in (-0.82, 0.82):
            b.box(0.14, 0.14, 1.18, x=sx, y=sy, z0=0, mat="steel_slate", grp="frame")
        b.box(0.14, 1.78, 0.14, x=sx, y=0, z0=0.42, mat="steel_dark", grp="frame")
        b.box(0.28, 1.88, 0.08, x=sx, y=0, z0=0, mat="conc_dark", grp="frame")
    # Twin C-channel side stringers + safety yellow side bumpers
    for sy in (-0.84, 0.84):
        b.box(8.0, 0.14, 0.32, x=0, y=sy, z0=1.06, mat="steel_slate", grp="frame")
        b.box(8.0, 0.08, 0.14, x=0, y=sy * 1.07, z0=1.34, mat="safety_yellow", grp="guard")
    # Textured rubber belt bed + steel drive rollers + direction chevron cleats
    b.box(8.0, 1.48, 0.14, x=0, y=0, z0=1.18, mat="rubber_belt", grp="belt")
    rollers = [(-3.6 + i * 0.9, 0, 1.12) for i in range(9)]
    b.inst(f'cyl(0.08, 1.56, segs=8, axis="y") | {b.m("alu_silver")}', rollers, grp="rollers", tag="rl")
    cleats = [(-3.2 + i * 1.6, 0, 1.32) for i in range(5)]
    b.inst(f"box(0.10, 1.32, 0.04, z0=0) | {b.m('steel_dark')}", cleats, grp="belt", tag="cl")
    # Side electric drive motor + cyan flow status strip
    b.cyl(0.26, 0.65, x=2.2, y=-1.18, z0=1.18, segs=10, axis="x", mat="ind_blue", grp="motor")
    b.box(0.85, 0.06, 0.10, x=0, y=-0.92, z0=1.22, mat="led_cyan", grp="motor")
    return b.build()


def build_pipe_belt_curve():
    b = ModernBuilder("belt_curve", "CoI 90-Degree Industrial Conveyor Curve (4.5m Radius)")
    # Curved 90-degree sweep from (-2.5, -2.5) to (+2.5, +2.5) pivoting around (+2.5, -2.5)
    cx, cy = 2.5, -2.5
    segs = 8
    r_mid = 3.2
    for i in range(segs):
        a0 = math.pi * 0.5 * (i / segs) + math.pi * 0.5  # 90 -> 180 deg
        a1 = math.pi * 0.5 * ((i + 1) / segs) + math.pi * 0.5
        am = 0.5 * (a0 + a1)
        deg = math.degrees(am)
        mx = cx + math.cos(am) * r_mid
        my = cy + math.sin(am) * r_mid
        seg_len = r_mid * (a1 - a0) + 0.14
        b.box(1.52, seg_len, 0.16, x=mx, y=my, z0=1.18, mat="rubber_belt", grp="belt", rot=(0, 0, deg))
        # Inner & outer safety guardrails
        for dr in (-0.82, 0.82):
            gx = cx + math.cos(am) * (r_mid + dr)
            gy = cy + math.sin(am) * (r_mid + dr)
            b.box(0.14, seg_len + 0.06, 0.34, x=gx, y=gy, z0=1.08, mat="steel_slate", grp="frame", rot=(0, 0, deg))
            b.box(0.08, seg_len + 0.06, 0.14, x=gx, y=gy, z0=1.38, mat="safety_yellow", grp="guard", rot=(0, 0, deg))
        if i % 2 == 0:
            for dr in (-0.80, 0.80):
                lx = cx + math.cos(am) * (r_mid + dr)
                ly = cy + math.sin(am) * (r_mid + dr)
                b.box(0.14, 0.14, 1.18, x=lx, y=ly, z0=0, mat="steel_dark", grp="frame")
    return b.build()


def build_pipe_belt_ramp():
    b = ModernBuilder("belt_ramp", "CoI Elevated Inclined Conveyor Ramp (8m Span, Z=1.2m to Z=4.4m)")
    # Rising along +X from z=1.20 to z=4.40 (slope angle ~22 deg)
    ang = math.degrees(math.atan2(3.2, 8.0))
    slope_len = math.hypot(8.0, 3.2)
    b.box(slope_len, 1.48, 0.16, x=0, y=0, z0=2.72, mat="rubber_belt", grp="belt", rot=(0, -ang, 0))
    for sy in (-0.84, 0.84):
        b.box(slope_len, 0.14, 0.34, x=0, y=sy, z0=2.65, mat="steel_slate", grp="frame", rot=(0, -ang, 0))
        b.box(slope_len, 0.08, 0.16, x=0, y=sy * 1.07, z0=2.96, mat="safety_yellow", grp="guard", rot=(0, -ang, 0))
    # Anti-slip cleats along inclined belt
    for i in range(7):
        t = (i + 0.5) / 7.0
        px = -4.0 + t * 8.0
        pz = 1.28 + t * 3.2
        b.box(0.12, 1.36, 0.08, x=px, y=0, z0=pz, mat="steel_dark", grp="belt", rot=(0, -ang, 0))
    # Heavy H-frame steel support trestles at 3 heights
    for sx, zh in [(-3.4, 1.38), (0.0, 2.74), (3.4, 4.10)]:
        for sy in (-0.86, 0.86):
            b.box(0.18, 0.18, zh, x=sx, y=sy, z0=0, mat="steel_dark", grp="trestle")
        b.box(0.18, 1.88, 0.18, x=sx, y=0, z0=zh - 0.18, mat="steel_slate", grp="trestle")
        if zh > 2.2:
            b.tube([(sx, -0.84, 0.4), (sx, 0.84, zh - 0.5)], r=0.07, mat="steel_slate", grp="trestle")
            b.tube([(sx, 0.84, 0.4), (sx, -0.84, zh - 0.5)], r=0.07, mat="steel_slate", grp="trestle")
    return b.build()


def build_pipe_belt_balancer():
    b = ModernBuilder("belt_balancer", "CoI 2-to-2 Automated Belt Splitter & Merger Balancer (~4.5m x 4.5m x 3.4m)")
    b.pad(4.4, 4.4, 0.24, mat="conc_pad", curb="conc_dark", hazard_strip=False)
    # Dual parallel roller belt decks with entry/exit steel portal flanges & side rollers
    for sy in (-1.1, 1.1):
        b.box(4.4, 1.42, 0.18, x=0, y=sy, z0=1.08, mat="rubber_belt", grp="belts")
        b.box(4.4, 1.66, 0.16, x=0, y=sy, z0=0.92, mat="steel_slate", grp="frame")
        for rx in (-1.8, -1.2, 1.2, 1.8):
            b.cyl(0.07, 1.54, x=rx, y=sy, z0=1.04, segs=8, axis="y", mat="alu_silver", grp="belts")
        for sx_l in (-1.8, 1.8):
            for sy_l in (-0.72, 0.72):
                b.box(0.14, 0.14, 0.68, x=sx_l, y=sy + sy_l, z0=0.24, mat="steel_dark", grp="frame")
    # Heavy Automated Robotic Diverter Gantry Housing with Side Sight Windows revealing Internal Pneumatic Diverter Arms!
    b.box(2.3, 4.2, 0.86, x=0, y=0, z0=0.24, mat="steel_dark", grp="housing")
    for sx_p in (-1.02, 1.02):
        for sy_p in (-1.98, 0.0, 1.98):
            b.box(0.24, 0.24, 1.68, x=sx_p, y=sy_p, z0=1.10, mat="steel_dark", grp="housing")
    # Internal yellow pneumatic diverter blades + optical scanner bar visible through side glass windows!
    b.box(1.15, 0.14, 0.42, x=-0.2, y=-0.45, z0=1.30, mat="safety_yellow", grp="diverter", rot=(0, 0, 28))
    b.box(1.15, 0.14, 0.42, x=0.2, y=0.45, z0=1.30, mat="safety_orange", grp="diverter", rot=(0, 0, -28))
    for sy_w in (-2.08, 2.08):
        b.box(1.75, 0.08, 1.18, x=0, y=sy_w, z0=1.35, mat="glass_sight", grp="windows")
    # Upper Servo Gearbox Deck + PLC Control Cabinet + Cyan/Amber Priority Bars & Tower Stack Light!
    b.box(2.36, 4.34, 0.36, x=0, y=0, z0=2.68, mat="safety_yellow", grp="housing")
    b.box(1.92, 3.85, 0.42, x=0, y=0, z0=3.04, mat="ind_blue", grp="housing")
    b.box(0.65, 0.36, 0.95, x=0, y=-2.22, z0=1.42, mat="steel_light", grp="plc_box")
    b.cyl(0.08, 0.08, x=0.14, y=-2.42, z0=1.95, segs=8, axis="y", mat="hazard_red", grp="plc_box")
    for sx in (-1.18, 1.18):
        b.box(0.08, 1.28, 0.20, x=sx, y=-1.1, z0=2.36, mat="led_cyan", grp="leds")
        b.box(0.08, 1.28, 0.20, x=sx, y=1.1, z0=2.36, mat="led_amber", grp="leds")
    for lz, lm in [(3.46, "led_red"), (3.62, "led_amber"), (3.78, "led_green")]:
        b.cyl(0.16, 0.15, x=0, y=0, z0=lz, segs=10, mat=lm, grp="leds")
    return b.build()


def build_pipe_belt_bulk_u():
    b = ModernBuilder("belt_bulk_u", "CoI Dust-Sealed U-Shape Bulk Material Conveyor Trough (8m)")
    for sx in (-3.2, 0.0, 3.2):
        for sy in (-0.92, 0.92):
            b.box(0.16, 0.16, 1.18, x=sx, y=sy, z0=0, mat="steel_dark", grp="frame")
        b.box(0.24, 2.0, 0.10, x=sx, y=0, z0=0, mat="conc_dark", grp="frame")
        b.box(0.16, 1.96, 0.16, x=sx, y=0, z0=0.52, mat="steel_slate", grp="frame")
    # 3-Roller Angled Garland Trough Idler Cradles under the U-Belt!
    for ix in (-3.4, -1.7, 0.0, 1.7, 3.4):
        b.cyl(0.07, 0.85, x=ix, y=0, z0=1.08, segs=8, axis="y", mat="alu_silver", grp="idlers")
        b.box(0.12, 0.55, 0.12, x=ix, y=-0.62, z0=1.16, mat="alu_silver", grp="idlers", rot=(-28, 0, 0))
        b.box(0.12, 0.55, 0.12, x=ix, y=0.62, z0=1.16, mat="alu_silver", grp="idlers", rot=(28, 0, 0))
    # Deep U-trough sheet metal channel + sloped side skirts + visible crushed ore/aggregate stream inside!
    b.box(8.0, 1.15, 0.14, x=0, y=0, z0=1.14, mat="rubber_belt", grp="trough")
    for sy, ang in [(-0.72, -26), (0.72, 26)]:
        b.box(8.0, 0.14, 0.58, x=0, y=sy, z0=1.16, mat="safety_orange", grp="trough", rot=(ang, 0, 0))
    b.box(7.9, 0.86, 0.22, x=0, y=0, z0=1.28, mat="ore_iron", grp="bulk_load")
    lumps = [(-3.2 + i * 0.92, (-0.18 if i % 2 == 0 else 0.18), 1.50) for i in range(8)]
    b.inst(f"sphere(0.18, segs=7, rings=5) | scale(1.3, 0.9, 0.7) | {b.m('ore_iron')}", lumps, grp="bulk_load", tag="lm")
    # Arched Translucent Polycarbonate Dust Hood with Steel Clamping Ribs & Side Inspection Latches!
    b.cyl(0.84, 7.85, x=0, y=0, z0=1.68, segs=12, axis="x", mat="glass_sight", grp="hood")
    ribs = [(-3.6 + i * 1.44, 0, 1.68) for i in range(6)]
    b.inst(f"pipe(0.90, 0.82, 0.14, segs=12) | rot(0, 90, 0) | {b.m('steel_dark')}", ribs, grp="hood", tag="rb")
    for lx in (-2.16, 0.72, 2.16):
        for sy_l in (-0.90, 0.90):
            b.box(0.24, 0.10, 0.20, x=lx, y=sy_l, z0=1.58, mat="safety_yellow", grp="hood")
    return b.build()


def build_pipe_fluid_straight():
    b = ModernBuilder("pipe_straight", "CoI Transparent Sight-Glass Industrial Fluid Pipe (8m Straight)")
    # Ground steel saddle supports at +/-3.0m
    for sx in (-3.0, 3.0):
        b.box(0.42, 0.95, 0.16, x=sx, y=0, z0=0, mat="conc_dark", grp="supports")
        b.box(0.18, 0.65, 1.05, x=sx, y=0, z0=0.16, mat="steel_slate", grp="supports")
        b.pipe(0.46, 0.36, 0.22, x=sx, y=0, z0=1.40, segs=14, mat="steel_dark", grp="supports", rot=(0, 90, 0))
    # Main straight sight-glass pipe at Z=1.40m with clear amber diesel demo core + flanges + directional chevrons!
    b.sight_pipe_seg(-4.0, 0, 1.40, 4.0, 0, 1.40, r=0.38, fluid_mat="fl_diesel", grp="pipe")
    # End bolting flanges
    for sx in (-3.92, 3.92):
        b.cyl(0.56, 0.16, x=sx, y=0, z0=1.40, segs=14, axis="x", mat="steel_dark", grp="flanges")
    # Directional flow arrow placard mounted on top of middle sight glass
    b.box(0.95, 0.12, 0.22, x=-0.1, y=0, z0=1.82, mat="fl_diesel", grp="arrow")
    b.cone(0.24, 0.02, 0.45, x=0.55, y=0, z0=1.93, segs=4, mat="safety_yellow", grp="arrow")
    return b.build()


def build_pipe_fluid_elbow():
    b = ModernBuilder("pipe_elbow", "CoI 90-Degree Flanged Fluid Pipe Elbow with Pressure Gauge")
    b.box(0.65, 0.65, 0.18, x=0, y=0, z0=0, mat="conc_dark", grp="supports")
    b.cyl(0.14, 1.05, x=0, y=0, z0=0.18, segs=10, mat="steel_slate", grp="supports")
    # Two orthogonal sight-glass stubs meeting at central spherical elbow knuckle (0, 0, 1.40)
    b.sight_pipe_seg(-2.5, 0, 1.40, -0.35, 0, 1.40, r=0.38, fluid_mat="fl_water", grp="pipe")
    b.sight_pipe_seg(0, 0.35, 1.40, 0, 2.5, 1.40, r=0.38, fluid_mat="fl_water", grp="pipe")
    b.sphere(0.46, x=0, y=0, z=1.40, segs=14, rings=10, mat="steel_galv", grp="pipe")
    b.cyl(0.56, 0.16, x=-2.42, y=0, z0=1.40, segs=14, axis="x", mat="steel_dark", grp="flanges")
    b.cyl(0.56, 0.16, x=0, y=2.42, z0=1.40, segs=14, axis="y", mat="steel_dark", grp="flanges")
    # Top pressure dial gauge!
    b.cyl(0.06, 0.42, x=0, y=0, z0=1.82, segs=8, mat="steel_dark", grp="gauge")
    b.cyl(0.24, 0.12, x=0, y=-0.04, z0=2.34, segs=14, axis="y", mat="clean_white", grp="gauge")
    b.pipe(0.28, 0.23, 0.14, x=0, y=-0.04, z0=2.34, segs=14, mat="steel_dark", grp="gauge", rot=(90, 0, 0))
    return b.build()


def build_pipe_fluid_tee():
    b = ModernBuilder("pipe_tee", "CoI 3-Way Fluid Pipe Tee Manifold with Red Handwheel Valve")
    b.box(0.72, 0.72, 0.18, x=0, y=0, z0=0, mat="conc_dark", grp="supports")
    b.cyl(0.16, 1.05, x=0, y=0, z0=0.18, segs=10, mat="steel_slate", grp="supports")
    b.sight_pipe_seg(-3.0, 0, 1.40, 3.0, 0, 1.40, r=0.38, fluid_mat="fl_acid", grp="pipe")
    b.sight_pipe_seg(0, 0.35, 1.40, 0, 3.0, 1.40, r=0.38, fluid_mat="fl_acid", grp="pipe")
    b.box(1.05, 1.05, 1.05, x=0, y=0, z0=0.88, mat="steel_dark", grp="valve_body")
    # Iconic bright red industrial gate-valve stem & spoked handwheel atop!
    b.cyl(0.10, 0.65, x=0, y=0, z0=1.92, segs=8, mat="alu_silver", grp="valve_wheel")
    b.pipe(0.46, 0.36, 0.10, x=0, y=0, z0=2.52, segs=14, mat="hazard_red", grp="valve_wheel")
    b.box(0.86, 0.08, 0.08, x=0, y=0, z0=2.53, mat="hazard_red", grp="valve_wheel")
    b.box(0.08, 0.86, 0.08, x=0, y=0, z0=2.53, mat="hazard_red", grp="valve_wheel")
    return b.build()


def build_pipe_fluid_rack():
    b = ModernBuilder("pipe_rack", "CoI Double-Deck Overhead Multi-Pipe Steel Rack Bridge (10m Span, 4 Color Fluids)")
    # Twin tall steel portal bents spanning a 10m industrial truck road (clearance Z=4.6m!)
    for sx in (-4.4, 4.4):
        for sy in (-2.4, 2.4):
            b.box(0.65, 0.65, 0.45, x=sx, y=sy, z0=0, mat="conc_dark", grp="portal")
            b.box(0.32, 0.32, 6.4, x=sx, y=sy, z0=0.45, mat="steel_slate", grp="portal")
            b.box(0.38, 0.38, 0.85, x=sx, y=sy, z0=0.45, mat="safety_yellow", grp="portal")
        b.box(0.30, 5.2, 0.34, x=sx, y=0, z0=4.65, mat="steel_dark", grp="portal")
        b.box(0.30, 5.2, 0.34, x=sx, y=0, z0=6.35, mat="steel_dark", grp="portal")
    # Longitudinal steel truss stringers
    for sy in (-2.3, 2.3):
        b.box(10.0, 0.22, 0.26, x=0, y=sy, z0=4.70, mat="steel_slate", grp="truss")
        b.box(10.0, 0.22, 0.26, x=0, y=sy, z0=6.40, mat="steel_slate", grp="truss")
        b.box(10.0, 0.08, 0.10, x=0, y=sy * 1.04, z0=5.65, mat="safety_yellow", grp="truss")
    # 4 PARALLEL COLOR-CODED TRANSPARENT SIGHT-GLASS PIPES RUNNING OVERHEAD!
    # Lower deck (Z=5.32): Crude Oil (dark brown) + Diesel (amber) + Clean Water (blue)
    # Upper deck (Z=7.02): Naphtha (yellow) + Purple Acid + Cyan Fuel Gas!
    pipes_cfg = [
        (-1.4, 5.36, "fl_crude"),
        ( 0.0, 5.36, "fl_diesel"),
        ( 1.4, 5.36, "fl_water"),
        (-1.4, 7.06, "fl_naphtha"),
        ( 0.0, 7.06, "fl_acid"),
        ( 1.4, 7.06, "fl_gas"),
    ]
    for py, pz, fm in pipes_cfg:
        b.sight_pipe_seg(-5.0, py, pz, 5.0, py, pz, r=0.34, fluid_mat=fm, grp="pipes")
    return b.build()


def build_pipe_fluid_port_dock():
    b = ModernBuilder("port_dock", "CoI Standardized Multi-Interface Factory Docking Wall (Belt + U-Bulk + 3 Fluid Ports)")
    b.pad(12.0, 5.0, 0.28, mat="conc_pad", curb="conc_dark", hazard_strip=True)
    b.box(11.4, 2.2, 4.6, x=0, y=0.8, z0=0.28, mat="steel_light", grp="wall")
    b.box(11.6, 2.4, 0.45, x=0, y=0.8, z0=4.88, mat="ind_blue", grp="wall")
    # All 3 standardized CoI physical port types arrayed cleanly side-by-side along -Y front face!
    b.port_flat_belt(-3.8, -0.3, 0.28, face="-y", io="in")
    b.port_bulk_u(-0.8, -0.3, 0.28, face="-y", io="out")
    b.port_pipe_socket(1.8, -0.3, 1.65, face="-y", fluid_mat="fl_crude", io="in")
    b.port_pipe_socket(3.4, -0.3, 1.65, face="-y", fluid_mat="fl_diesel", io="out")
    b.port_pipe_socket(5.0, -0.3, 1.65, face="-y", fluid_mat="fl_acid", io="out")
    return b.build()


PIPELINE_SPECS = [
    {"id": "pipe_belt_straight", "name": "平板橡胶传送带（直段）", "en": "CoI Flat Rubber Conveyor Belt", "category": "pipeline", "techIds": ["e3_conveyor"], "techLabel": "自动化流水线 · 平板传送带", "roleId": "r28_assembler", "footprint": [8.0, 2.2], "dynamicHooks": ["belt_straight/belt", "belt_straight/rollers"], "desc": "参考《工业巨头》标准8m现代工业橡胶传送带，含钢架托辊、黄黑安全防撞护边、驱动电机与流向指示灯。", "builder": build_pipe_belt_straight},
    {"id": "pipe_belt_curve", "name": "90°滚筒弯道传送带", "en": "CoI 90-Degree Conveyor Curve", "category": "pipeline", "techIds": ["e3_conveyor"], "techLabel": "自动化流水线 · 弯道衔接", "roleId": "r28_assembler", "footprint": [5.2, 5.2], "dynamicHooks": ["belt_curve/belt"], "desc": "90度转向工业滚筒弯道，外侧加高安全护栏确保高速输送晶圆、PCB与箱体不偏移。", "builder": build_pipe_belt_curve},
    {"id": "pipe_belt_ramp", "name": "高架爬坡传送带", "en": "CoI Elevated Conveyor Ramp", "category": "pipeline", "techIds": ["e3_conveyor"], "techLabel": "自动化流水线 · 立体爬坡", "roleId": "r28_assembler", "footprint": [8.2, 2.2], "dynamicHooks": ["belt_ramp/belt"], "desc": "由1.2m抬升至4.4m的跨路爬坡传送带，配防滑橡胶挡板与交叉斜撑H型钢立柱。", "builder": build_pipe_belt_ramp},
    {"id": "pipe_belt_balancer", "name": "自动分流/合流平衡器", "en": "CoI 2-to-2 Belt Splitter Balancer", "category": "pipeline", "techIds": ["e3_conveyor", "e3_mcu"], "techLabel": "自动化流水线 · 智能平衡", "roleId": "r28_assembler", "footprint": [4.4, 4.4], "dynamicHooks": ["belt_balancer/leds"], "desc": "参考《工业巨头》《异星工厂》双进双出自动平衡器，含光电传感器、青/琥珀优先级灯条与龙门分拨机箱。", "builder": build_pipe_belt_balancer},
    {"id": "pipe_belt_bulk_u", "name": "U型槽散料皮带机", "en": "CoI Dust-Sealed U-Bulk Conveyor", "category": "pipeline", "techIds": ["e3_conveyor"], "techLabel": "自动化流水线 · 散料输送", "roleId": "r31_deep_miner", "footprint": [8.0, 2.2], "dynamicHooks": ["belt_bulk_u/trough"], "desc": "专用矿石/原煤/石英砂/塑料粒散料U型槽皮带，橙色加深挡板搭配透明防扬尘观察顶罩。", "builder": build_pipe_belt_bulk_u},
    {"id": "pipe_fluid_straight", "name": "透明视窗工业直管道", "en": "CoI Transparent Sight-Glass Pipe", "category": "pipeline", "techIds": ["e3_conveyor", "e3_oil"], "techLabel": "自动化管网 · 可视化直管", "roleId": "r26_chem_op", "footprint": [8.0, 1.4], "dynamicHooks": ["pipe_straight/pipe"], "desc": "《工业巨头》标志性透明观察视窗工业管道，中段钢化玻璃直显内部液体色柱，两端配ISO色环与流向箭头。", "builder": build_pipe_fluid_straight},
    {"id": "pipe_fluid_elbow", "name": "90°压力表法兰弯管", "en": "CoI 90-Degree Pipe Elbow & Gauge", "category": "pipeline", "techIds": ["e3_conveyor"], "techLabel": "自动化管网 · 法兰弯头", "roleId": "r26_chem_op", "footprint": [3.6, 3.6], "dynamicHooks": ["pipe_elbow/pipe"], "desc": "带顶部圆盘压力表与双透明视窗法兰接头的90°工业液体弯管模块。", "builder": build_pipe_fluid_elbow},
    {"id": "pipe_fluid_tee", "name": "三通截止阀分流管道", "en": "CoI 3-Way Fluid Tee with Gate Valve", "category": "pipeline", "techIds": ["e3_conveyor"], "techLabel": "自动化管网 · 阀门三通", "roleId": "r26_chem_op", "footprint": [6.2, 3.8], "dynamicHooks": ["pipe_tee/valve_wheel"], "desc": "配备醒目红色手轮截止阀与三向视窗法兰的强酸/化工分流三通管件。", "builder": build_pipe_fluid_tee},
    {"id": "pipe_fluid_rack", "name": "双层架空多管工业管廊", "en": "CoI Overhead Multi-Pipe Steel Rack", "category": "pipeline", "techIds": ["e3_conveyor", "e3_dist3"], "techLabel": "自动化管网 · 跨路架空管桥", "roleId": "r26_chem_op", "footprint": [10.0, 5.4], "dynamicHooks": ["pipe_rack/pipes"], "desc": "跨越厂区道路的双层钢桁架管廊，并行承载原油、柴油、净水、石脑油、强酸与燃料气6路透明视窗管道。", "builder": build_pipe_fluid_rack},
    {"id": "pipe_fluid_port_dock", "name": "厂房标准多协议衔接端口", "en": "CoI Standardized Multi-Port Dock", "category": "pipeline", "techIds": ["e3_conveyor"], "techLabel": "自动化管网 · 接口规范示范", "roleId": "r28_assembler", "footprint": [12.0, 5.0], "dynamicHooks": ["port_dock/ports", "port_dock/pipe_ports"], "desc": "集中展示三大标准化物理接口：黄框平板传送带口、橙框U型散料口、三色带视窗法兰管道口。", "builder": build_pipe_fluid_port_dock},
]
