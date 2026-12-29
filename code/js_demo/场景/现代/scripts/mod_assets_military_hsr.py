# -*- coding: utf-8 -*-
"""
mod_assets_military_hsr.py — High-Detail Modern High-Speed Rail (HSR, 3 assets),
Modern Era 3 Land/Air/Naval Wargame Arsenal & Facilities (13 assets),
and Era 2 Victorian Wargame Backfill Units (2 assets).

All geometries follow real-world photographic & Jane's Defense / CR400AF engineering proportions:
  - Convention: Sculta Z-up, z0=0 ground, -Y front / bow / nose (exports to glTF Y-up, +Z front).
  - Independent dynamic child groups preserved for turrets, gun barrels, missile erectors,
    helicopter rotors, phased-array radars, silo blast doors, and HSR pantographs.
"""
import math
from sculta_mod_kit import ModernBuilder, f


# ==============================================================================
# PART 1 — MODERN HIGH-SPEED RAIL (HSR: CR400AF "FUXING", VIADUCT & TERMINAL)
# ==============================================================================

def build_mod_hsr_fuxing_trainset():
    """CR400AF 'Fuxing' 350 km/h Aerodynamic Bullet Trainset (2-car 28m showcase formation facing -X / +X)."""
    b = ModernBuilder("fuxing", "CR400AF Fuxing High-Speed Bullet Trainset (28m 2-Car Aerodynamic Formation, ~28m x 3.4m x 4.6m)")
    # Ballastless display slab track bed underneath so train sits realistically on rails in showcase & viaduct!
    b.box(28.4, 3.8, 0.22, x=0, y=0, z0=0, mat="conc_light", grp="track_bed")
    sleepers = [(-13.5 + i * 0.9, 0, 0.22) for i in range(31)]
    b.inst(f"box(0.26, 2.55, 0.08, z0=0) | {b.m('conc_mid')}", sleepers, grp="track_bed", tag="sl")
    for ry in (-0.72, 0.72):
        b.box(28.4, 0.11, 0.13, x=0, y=ry, z0=0.28, mat="alu_silver", grp="track_bed")

    z_rail = 0.41
    # 4 High-Speed Bogies (2 per car) with wheelsets, yaw dampers & brake discs
    for bx_c in (-8.4, -1.9, 2.1, 9.6):
        b.box(2.55, 2.35, 0.42, x=bx_c, y=0, z0=z_rail + 0.24, mat="steel_dark", grp="bogies")
        for wx in (-0.85, 0.85):
            b.cyl(0.45, 1.62, x=bx_c + wx, y=0, z0=z_rail + 0.45, segs=16, axis="y", mat="steel_slate", grp="bogies")
            b.cyl(0.32, 1.72, x=bx_c + wx, y=0, z0=z_rail + 0.45, segs=12, axis="y", mat="alu_silver", grp="bogies")
        for sy in (-1.38, 1.38):
            b.box(1.95, 0.12, 0.22, x=bx_c, y=sy, z0=z_rail + 0.46, mat="steel_dark", grp="bogies")

    # Car 1 (Lead Aerodynamic Nose Car: x = -13.6 .. -0.25) & Car 2 (Pantograph Coach: x = +0.25 .. +13.4)
    for cx, clen in [(-4.25, 7.95), (6.45, 12.3)]:
        # Underbody aerodynamic equipment skirt (dark slate)
        b.box(clen, 3.04, 0.56, x=cx, y=0, z0=z_rail + 0.46, mat="steel_dark", grp="coach_body")
        # Lower & upper pearl-white aluminum extrusion body shell + flush rounded roof crown (top = z_rail + 3.66m!)
        b.box(clen, 3.26, 1.52, x=cx, y=0, z0=z_rail + 0.98, mat="hsr_white", grp="coach_body")
        b.cyl(1.63, clen, x=cx, y=0, z0=z_rail + 2.03, segs=20, axis="x", mat="hsr_white", grp="coach_body")
        # Signature CR400AF continuous black flush window band + crimson-red Fuxing waist & brow ribbons!
        for sy in (-1.64, 1.64):
            b.box(clen - 0.35, 0.05, 0.68, x=cx, y=sy, z0=z_rail + 1.72, mat="hsr_window", grp="windows")
            b.box(clen, 0.06, 0.20, x=cx, y=sy, z0=z_rail + 1.44, mat="hsr_crimson", grp="livery")
            b.box(clen, 0.05, 0.14, x=cx, y=sy * 0.88, z0=z_rail + 2.86, mat="hsr_crimson", grp="livery")
        # Window pillar dividers & passenger doors
        n_pillars = int(clen / 1.45)
        for pi in range(n_pillars):
            px = cx - clen * 0.42 + pi * 1.42
            for sy in (-1.65, 1.65):
                b.box(0.24, 0.05, 0.70, x=px, y=sy, z0=z_rail + 1.71, mat="hsr_white", grp="windows")
        for dx_d in ([cx + clen * 0.38] if cx < 0 else [cx - clen * 0.38, cx + clen * 0.38]):
            for sy in (-1.65, 1.65):
                b.box(0.92, 0.06, 1.76, x=dx_d, y=sy, z0=z_rail + 1.02, mat="steel_light", grp="doors")
                b.box(0.58, 0.07, 0.64, x=dx_d, y=sy, z0=z_rail + 1.72, mat="hsr_window", grp="doors")

    # Inter-car aerodynamic rubber gangway diaphragm at x = 0.0 + rear tail fairing at x = +12.9
    b.box(0.56, 3.12, 2.75, x=0.0, y=0, z0=z_rail + 0.72, mat="rubber_belt", grp="gangway")
    b.cyl(1.54, 0.56, x=0.0, y=0, z0=z_rail + 2.02, segs=18, axis="x", mat="rubber_belt", grp="gangway")
    b.box(0.95, 3.16, 2.55, x=12.95, y=0, z0=z_rail + 0.78, mat="steel_light", grp="coach_body")

    # ICONIC 5.6m MULTI-STAGE SCULPTED CR400AF "FLYING DRAGON" OGIVE NOSECONE (x = -8.2 -> -13.85, 100% flush with 3.66m roof!)
    nose_slices = [
        (-8.55, 1.61, 1.25, 1.00, 1.00, 2.04),
        (-9.35, 1.50, 1.28, 0.96, 0.92, 1.94),
        (-10.2, 1.36, 1.28, 0.90, 0.82, 1.80),
        (-11.1, 1.20, 1.26, 0.82, 0.70, 1.64),
        (-12.0, 1.02, 1.26, 0.72, 0.58, 1.48),
        (-12.8, 0.82, 1.32, 0.60, 0.46, 1.34),
    ]
    for nx, rad_n, sx_s, sy_s, sz_s, zc_n in nose_slices:
        b.sphere(rad_n, x=nx, y=0, z=z_rail + zc_n, segs=20, rings=12,
                 scale=(sx_s, sy_s, sz_s), mat="hsr_white", grp="nosecone")
    b.sphere(0.58, x=-13.45, y=0, z=z_rail + 1.18, segs=18, rings=12, scale=(1.55, 0.92, 0.68), mat="hsr_white", grp="nosecone")
    b.box(2.2, 2.35, 0.38, x=-12.0, y=0, z0=z_rail + 0.46, mat="steel_dark", grp="nosecone")
    for sy in (-1, 1):
        b.tube([(-8.2, sy * 1.44, z_rail + 2.86), (-10.3, sy * 1.16, z_rail + 2.22),
                (-12.2, sy * 0.72, z_rail + 1.52), (-13.68, 0.0, z_rail + 1.20)], r=0.13, mat="hsr_crimson", grp="livery")
    b.sphere(1.08, x=-10.15, y=0, z=z_rail + 2.26, segs=18, rings=10, scale=(1.48, 0.96, 0.54), mat="hsr_window", grp="cockpit")
    for sy in (-0.74, 0.74):
        b.sphere(0.22, x=-12.75, y=sy, z=z_rail + 1.32, segs=10, rings=8, scale=(1.6, 0.9, 0.55), mat="led_cyan", grp="headlights")
        b.sphere(0.13, x=-12.95, y=sy * 0.85, z=z_rail + 1.26, segs=8, rings=6, mat="clean_white", grp="headlights")

    # Roof Aerodynamic Fairings, HVAC Pods & INDEPENDENT HIGH-VOLTAGE DSA380 SINGLE-ARM PANTOGRAPH (`fuxing/pantograph`)!
    b.box(6.4, 1.75, 0.24, x=-3.8, y=0, z0=z_rail + 3.55, mat="hsr_white", grp="roof_gear")
    b.box(8.0, 1.75, 0.24, x=5.0, y=0, z0=z_rail + 3.55, mat="hsr_white", grp="roof_gear")
    px_p = 10.6
    b.box(2.6, 1.85, 0.20, x=px_p, y=0, z0=z_rail + 3.50, mat="steel_dark", grp="roof_gear")
    for ix in (-0.80, 0.80):
        for iy in (-0.58, 0.58):
            b.cyl(0.10, 0.30, x=px_p + ix, y=iy, z0=z_rail + 3.70, segs=8, mat="clean_white", grp="pantograph")
    b.box(1.35, 1.05, 0.12, x=px_p, y=0, z0=z_rail + 3.98, mat="steel_slate", grp="pantograph")
    b.tube([(px_p - 0.3, 0, z_rail + 4.08), (px_p + 1.15, 0, z_rail + 4.78), (px_p - 0.15, 0, z_rail + 5.48)],
           r=0.065, mat="hsr_crimson", grp="pantograph")
    b.box(0.18, 1.92, 0.08, x=px_p - 0.15, y=0, z0=z_rail + 5.46, mat="alu_silver", grp="pantograph")
    for sy_h in (-0.98, 0.98):
        b.box(0.22, 0.28, 0.06, x=px_p - 0.15, y=sy_h, z0=z_rail + 5.40, mat="hsr_crimson", grp="pantograph", rot=(22 * (-1 if sy_h < 0 else 1), 0, 0))
    return b.build()


def build_mod_hsr_viaduct_module():
    """16m CRTS III Ballastless Concrete Box-Girder HSR Viaduct with Acoustic Barriers & 25kV Catenary Gantry."""
    b = ModernBuilder("hsr_viaduct", "Modern CRTS III Ballastless HSR Concrete Box-Girder Viaduct & 25kV Catenary (16m Span, ~16m x 13.2m x 13.8m)")
    # Ground Pile Cap Plinth + Streamlined Vase-Shaped Double-Track Concrete Pier at center x = 0!
    b.box(4.8, 7.6, 0.55, x=0, y=0, z0=0, mat="conc_dark", grp="pier")
    b.box(2.6, 4.6, 4.2, x=0, y=0, z0=0.55, mat="conc_light", grp="pier")
    # Flared hammerhead pier cap supporting box girder (Z=4.75..6.15m)
    b.cone(2.6, 4.8, 1.45, x=0, y=0, z0=4.70, segs=4, mat="conc_light", grp="pier", rotz=45)
    b.box(3.1, 8.8, 0.42, x=0, y=0, z0=5.82, mat="conc_mid", grp="pier")
    # Elastomeric bridge seismic bearings
    for by in (-2.4, 2.4):
        b.box(0.95, 0.95, 0.22, x=0, y=by, z0=6.24, mat="steel_dark", grp="bearings")

    # Trapezoidal Prestressed Concrete Box-Girder Span (16.0m long, Z=6.45..8.45m) + Cantilevered Deck Wings (12.6m wide)!
    b.box(16.0, 6.8, 1.55, x=0, y=0, z0=6.45, mat="conc_mid", grp="box_girder")
    b.box(16.0, 9.6, 0.55, x=0, y=0, z0=7.65, mat="conc_light", grp="box_girder")
    b.box(16.0, 12.4, 0.36, x=0, y=0, z0=8.15, mat="conc_light", grp="box_girder")
    # Drainage downspouts & cable troughs along deck edges
    for sy in (-5.95, 5.95):
        b.box(16.0, 0.48, 0.32, x=0, y=sy, z0=8.51, mat="conc_mid", grp="box_girder")

    # Dual-Track CRTS III Ballastless Concrete Track Slabs (y = -2.5m and y = +2.5m) + UIC60 Continuous Welded Steel Rails!
    z_deck = 8.51
    for ty in (-2.5, 2.5):
        b.box(16.0, 2.8, 0.22, x=0, y=ty, z0=z_deck, mat="conc_dark", grp="crts_slab")
        slabs = [(-5.4 + i * 5.4, ty, z_deck + 0.22) for i in range(3)]
        b.inst(f"box(5.15, 2.55, 0.16, z0=0) | {b.m('conc_light')}", slabs, grp="crts_slab", tag="cs")
        fasteners = [(-7.5 + i * 1.0, ty + ry, z_deck + 0.38) for i in range(16) for ry in (-0.72, 0.72)]
        b.inst(f"box(0.18, 0.22, 0.06, z0=0) | {b.m('steel_dark')}", fasteners, grp="rails", tag="fs")
        for ry in (-0.72, 0.72):
            b.box(16.0, 0.10, 0.14, x=0, y=ty + ry, z0=z_deck + 0.42, mat="alu_silver", grp="rails")

    # Modern Curved Translucent Blue Acoustic Noise Barriers along both viaduct edges (Z=8.83..11.25m)!
    for sy, sgn in [(-6.05, -1), (6.05, 1)]:
        # Lower acoustic absorption concrete/metal panel + upper blue curved polycarbonate sound window + curved top hood!
        b.box(16.0, 0.14, 0.85, x=0, y=sy, z0=8.83, mat="steel_light", grp="noise_barrier")
        b.box(16.0, 0.10, 1.25, x=0, y=sy, z0=9.68, mat="hsr_barrier", grp="noise_barrier")
        b.box(16.0, 0.38, 0.36, x=0, y=sy - sgn * 0.12, z0=10.90, mat="steel_light", grp="noise_barrier", rot=(sgn * 28, 0, 0))
        posts = [(-7.0 + i * 2.8, sy + sgn * 0.06, 8.80) for i in range(6)]
        b.inst(f"box(0.18, 0.22, 2.38, z0=0) | {b.m('steel_slate')}", posts, grp="noise_barrier", tag="nb")

    # Twin 25kV Electrified Overhead Catenary Steel H-Masts, Cantilever Arms, Composite Insulators & Contact/Messenger Wires!
    for gx in (-4.2, 4.2):
        for sy, sgn in [(-5.45, 1), (5.45, -1)]:
            ty = -2.5 if sy < 0 else 2.5
            b.box(0.26, 0.26, 5.4, x=gx, y=sy, z0=z_deck, mat="steel_galv", grp="catenary")
            # Upper inclined stay arm + horizontal registration arm + composite insulator!
            b.tube([(gx, sy, z_deck + 4.95), (gx, ty, z_deck + 4.35)], r=0.055, mat="steel_galv", grp="catenary")
            b.tube([(gx, sy, z_deck + 3.85), (gx, ty + sgn * 0.25, z_deck + 3.85)], r=0.05, mat="steel_galv", grp="catenary")
            b.cyl(0.11, 0.52, x=gx, y=sy + sgn * 0.48, z0=z_deck + 3.85, segs=8, axis="y", mat="clean_white", grp="catenary")
    # Continuous 16m Overhead Copper Contact Wire (Z = z_deck + 3.65m) + Messenger Wire (Z = z_deck + 4.35m) + Droppers!
    for ty in (-2.5, 2.5):
        b.box(16.0, 0.04, 0.04, x=0, y=ty, z0=z_deck + 3.65, mat="copper_bus", grp="catenary_wires")
        b.box(16.0, 0.04, 0.04, x=0, y=ty, z0=z_deck + 4.32, mat="steel_galv", grp="catenary_wires")
        for dx_w in (-6.0, -2.0, 2.0, 6.0):
            b.box(0.03, 0.03, 0.67, x=dx_w, y=ty, z0=z_deck + 3.65, mat="copper_bus", grp="catenary_wires")
    return b.build()


def build_mod_hsr_terminal_station():
    """Large-Span Diagrid Wave-Roof Glass-Dome Modern High-Speed Rail Terminal Station (~44m x 30m x 19.5m)."""
    b = ModernBuilder("hsr_station", "Modern Large-Span Wave-Wing Steel & Glass Dome High-Speed Rail Hub (~44m x 30m x 19.5m)")
    b.pad(43.6, 29.6, 0.36, mat="conc_light", curb="conc_mid", hazard_strip=False)

    # Ground-Floor Arrival Plaza, Taxi Drop-Off Canopy & Glazed Central Departure Concourse (-Y & +Y)
    b.box(30.4, 22.8, 6.2, x=0, y=0, z0=0.36, mat="glass_curtain", grp="concourse")
    b.box(31.2, 23.4, 0.55, x=0, y=0, z0=6.45, mat="clean_white", grp="concourse")
    # Vertical structural curtain-wall mullions + grand entrance portal canopy on -Y & +Y!
    mullions = [(-14.4 + i * 2.4, sy * 11.45, 0.36) for i in range(13) for sy in (-1, 1)]
    b.inst(f"box(0.22, 0.28, 6.15, z0=0) | {b.m('steel_slate')}", mullions, grp="concourse", tag="ml")
    for sy, sgn in [(-11.6, -1), (11.6, 1)]:
        b.box(15.6, 3.2, 0.34, x=0, y=sy + sgn * 1.4, z0=4.65, mat="clean_white", grp="entrance")
        b.box(15.8, 0.18, 0.28, x=0, y=sy + sgn * 3.0, z0=4.68, mat="hsr_crimson", grp="entrance")
        # Glowing Red/Amber Chinese HSR Station Emblem & Departure LED Matrix Board!
        b.box(7.2, 0.24, 1.25, x=0, y=sy + sgn * 0.2, z0=5.15, mat="steel_dark", grp="signage")
        b.box(6.6, 0.28, 0.78, x=0, y=sy + sgn * 0.24, z0=5.38, mat="led_amber", grp="signage")
        b.pipe(0.68, 0.48, 0.22, x=-4.6, y=sy + sgn * 0.24, z0=5.75, segs=16, mat="hsr_crimson", grp="signage", rot=(90, 0, 0))

    # ELEVATED HSR THROUGH-VIADUCT DECK (Z=8.51m — exact height match with `mod_hsr_viaduct_module`!)
    # Dual Through-Tracks at y = -2.5 & y = +2.5 + Twin Wide Island Passenger Platforms at y = +/-7.4m!
    z_deck = 8.51
    for px in (-18.0, -9.0, 9.0, 18.0):
        for py in (-5.2, 5.2):
            b.cyl(0.88, 8.15, x=px, y=py, z0=0.36, segs=14, mat="conc_light", grp="piers")
    b.box(44.0, 20.6, 0.72, x=0, y=0, z0=z_deck - 0.72, mat="conc_mid", grp="elevated_deck")
    for ty in (-2.5, 2.5):
        b.box(44.0, 2.7, 0.24, x=0, y=ty, z0=z_deck, mat="conc_dark", grp="tracks")
        for ry in (-0.72, 0.72):
            b.box(44.0, 0.11, 0.14, x=0, y=ty + ry, z0=z_deck + 0.36, mat="alu_silver", grp="tracks")
        b.box(44.0, 0.05, 0.05, x=0, y=ty, z0=z_deck + 3.65, mat="copper_bus", grp="tracks")
    # Elevated Island Platforms with Yellow Tactile Safety Strips, Escalator Wells & Glass Waiting Shelters!
    for py, sgn in [(-7.2, 1), (7.2, -1)]:
        b.box(41.6, 5.2, 0.95, x=0, y=py, z0=z_deck, mat="conc_light", grp="platforms")
        b.box(41.2, 0.22, 0.04, x=0, y=py + sgn * 2.28, z0=z_deck + 0.95, mat="safety_yellow", grp="platforms")
        for bx_s in (-11.0, 0.0, 11.0):
            b.box(4.4, 1.8, 2.35, x=bx_s, y=py, z0=z_deck + 0.95, mat="glass_curtain", grp="platforms")
            b.box(4.6, 2.0, 0.18, x=bx_s, y=py, z0=z_deck + 3.30, mat="clean_white", grp="platforms")

    # SOARING 3-WAVE CURVED STEEL DIAGRID & SKYLIGHT GLASS CANOPY ROOF (inspired by Wuhan / Xiong'an HSR Stations!)
    # 8 Branching Y-Tree Tubular Steel Columns rising from Z=8.5m platforms directly into both outer wings & central vault!
    for cx in (-15.0, -5.0, 5.0, 15.0):
        for py, sgn in [(-8.4, 1), (8.4, -1)]:
            b.cyl(0.42, 4.4, x=cx, y=py, z0=z_deck + 0.95, segs=12, mat="clean_white", grp="tree_columns")
            for dx_b in (-2.4, 2.4):
                b.tube([(cx, py, z_deck + 5.1), (cx + dx_b, py - sgn * 3.2, 16.9)], r=0.19, mat="clean_white", grp="tree_columns")
                b.tube([(cx, py, z_deck + 5.1), (cx + dx_b, py + sgn * 4.4, 18.8)], r=0.19, mat="clean_white", grp="tree_columns")

    # Multi-Wave Sweeping Roof Shell (central crest 19.6m + twin wing crests) with Seamless Interlocking Panels!
    n_arch = 13
    for i in range(n_arch):
        u0 = -1.0 + 2.0 * (i / n_arch)
        u1 = -1.0 + 2.0 * ((i + 1) / n_arch)
        um = 0.5 * (u0 + u1)
        ym = um * 13.8
        zm = 19.15 - 2.65 * (um * um) + 0.75 * math.cos(um * math.pi * 2.0)
        dz = (-5.3 * um - 1.5 * math.pi * math.sin(um * math.pi * 2.0)) / 13.8
        tilt = math.degrees(math.atan(dz))
        seg_w = (27.6 / n_arch) * math.hypot(1.0, dz) + 0.45
        rmat = "glass_curtain" if (i in (2, 3, 5, 6, 7, 9, 10)) else "hsr_white"
        b.box(39.6, seg_w, 0.36, x=0, y=ym, z0=zm, mat=rmat, grp="wave_roof", rot=(tilt, 0, 0))
        for rx in (-18.0, -12.0, -6.0, 0.0, 6.0, 12.0, 18.0):
            b.box(0.42, seg_w + 0.08, 0.56, x=rx, y=ym, z0=zm - 0.14, mat="steel_light", grp="roof_truss", rot=(tilt, 0, 0))
    for sy in (-13.9, 13.9):
        b.box(40.0, 0.32, 0.34, x=0, y=sy, z0=17.15, mat="hsr_crimson", grp="wave_roof")
    return b.build()


# ==============================================================================
# PART 2 — MODERN ERA 3 MILITARY & WARGAME UNITS + FACILITIES (13 ASSETS)
# ==============================================================================

def build_mil_e3_mbt_tank():
    """Type 99A / M1A2 SEP 3rd-Gen Main Battle Tank (facing -Y, ~9.8m overall length incl. 125mm smoothbore gun)."""
    b = ModernBuilder("mbt", "Type 99A / M1A2 SEP Main Battle Tank (~3.8m x 9.8m x 3.1m, Independent Turret & 125mm Gun)")
    # Dual Caterpillar Track Assemblies (7 Road Wheels + Front Idler + Rear Drive Sprocket + Rubber-Padded Track Belt + Heavy Side Skirts!)
    for sx in (-1.52, 1.52):
        # Upper & lower continuous track runs + front/rear wrap-around track drums
        b.box(0.64, 6.45, 0.14, x=sx, y=0.2, z0=0.0, mat="rubber_belt", grp="tracks")
        b.box(0.64, 6.55, 0.12, x=sx, y=0.2, z0=0.98, mat="rubber_belt", grp="tracks")
        b.cyl(0.46, 0.64, x=sx, y=-3.05, z0=0.56, segs=14, axis="x", mat="mil_gunmetal", grp="tracks")  # front idler
        b.cyl(0.48, 0.64, x=sx, y=3.45, z0=0.58, segs=14, axis="x", mat="mil_gunmetal", grp="tracks")   # rear drive sprocket
        for wi in range(7):
            wy = -2.42 + wi * 0.88
            b.cyl(0.39, 0.60, x=sx, y=wy, z0=0.41, segs=14, axis="x", mat="mil_forest", grp="tracks")
            b.cyl(0.18, 0.65, x=sx, y=wy, z0=0.41, segs=10, axis="x", mat="mil_gunmetal", grp="tracks")
        # Serrated ballistic composite armored side skirts with ERA reactive armor modules!
        b.box(0.16, 6.95, 0.72, x=sx + (0.34 if sx > 0 else -0.34), y=0.2, z0=0.52, mat="mil_olive", grp="hull")
        for ei in range(6):
            b.box(0.10, 0.92, 0.48, x=sx + (0.42 if sx > 0 else -0.42), y=-2.3 + ei * 0.98, z0=0.68, mat="mil_era", grp="era_armor")

    # Low-Profile Armored Hull, Sloped Composite Glacis with Tiled Wedge ERA Blocks, Driver Periscopes & Rear Engine Deck + External Fuel Drums!
    b.box(2.52, 7.15, 0.96, x=0, y=0.25, z0=0.42, mat="mil_olive", grp="hull")
    b.box(3.56, 5.85, 0.36, x=0, y=0.35, z0=1.18, mat="mil_olive", grp="hull")
    # Sloped upper & lower front glacis plates (-Y front) + 8 Tiled ERA Reactive Armor Bricks + Tow Shackles + Tactical Headlights!
    b.box(3.46, 1.85, 0.28, x=0, y=-2.82, z0=1.08, mat="mil_forest", grp="hull", rot=(24, 0, 0))
    for ex in (-1.2, -0.4, 0.4, 1.2):
        b.box(0.72, 0.68, 0.18, x=ex, y=-3.05, z0=1.16, mat="mil_era", grp="era_armor", rot=(24, 0, 0))
        b.box(0.72, 0.58, 0.18, x=ex, y=-2.45, z0=1.40, mat="mil_era", grp="era_armor", rot=(24, 0, 0))
    for hx in (-1.45, 1.45):
        b.cyl(0.12, 0.18, x=hx, y=-3.55, z0=1.16, segs=10, axis="y", mat="led_amber", grp="hull")
        b.pipe(0.14, 0.08, 0.10, x=hx * 0.72, y=-3.68, z0=0.72, segs=10, mat="mil_gunmetal", grp="hull", rot=(0, 90, 0))
    # Rear V12 diesel radiator exhaust grilles & twin jettisonable cylindrical range-extension fuel drums (+Y rear = +3.95)
    for gx in (-0.75, 0.75):
        b.box(1.15, 1.65, 0.08, x=gx, y=2.65, z0=1.54, mat="steel_dark", grp="hull")
    for fx in (-0.95, 0.95):
        b.cyl(0.42, 1.32, x=fx, y=4.05, z0=1.38, segs=14, axis="x", mat="mil_forest", grp="fuel_drums")

    # INDEPENDENT DYNAMIC SUBNODE 1: `mbt/turret` (Angular Wedge Composite Armor Turret, Bustle Rack, CITV, Smoke Launchers & Roof 12.7mm HMG!)
    ty_c, tz_0 = -0.15, 1.54
    b.cyl(1.38, 0.22, x=0, y=ty_c, z0=tz_0, segs=20, mat="mil_gunmetal", grp="turret")
    b.box(2.86, 3.35, 0.86, x=0, y=ty_c + 0.25, z0=tz_0 + 0.14, mat="mil_olive", grp="turret")
    # Twin angled arrowhead composite turret cheeks with ERA tiles!
    for sx, sgn in [(-0.88, -1), (0.88, 1)]:
        b.box(1.28, 1.55, 0.78, x=sx, y=ty_c - 1.35, z0=tz_0 + 0.18, mat="mil_forest", grp="turret", rot=(12, 0, sgn * 26))
        for k in (-0.35, 0.25):
            b.box(0.54, 0.42, 0.26, x=sx + sgn * 0.18, y=ty_c - 1.65 + k * 0.4, z0=tz_0 + 0.36, mat="mil_era", grp="turret", rot=(14, 0, sgn * 26))
    # Rear turret bustle ammunition stowage basket + blow-out panels + dual radio whip antennas!
    b.box(2.65, 1.35, 0.68, x=0, y=ty_c + 2.35, z0=tz_0 + 0.24, mat="mil_forest", grp="turret")
    b.box(2.82, 0.95, 0.56, x=0, y=ty_c + 3.15, z0=tz_0 + 0.28, mat="steel_dark", grp="turret")
    for ax in (-1.15, 1.15):
        b.cyl(0.03, 2.35, x=ax, y=ty_c + 2.75, z0=tz_0 + 0.92, segs=6, mat="steel_dark", grp="turret")
    # 2x4 Multi-Barrel Smoke Grenade Dischargers on turret sides
    for sx, sgn in [(-1.52, -1), (1.52, 1)]:
        for gi in range(4):
            b.cyl(0.07, 0.42, x=sx, y=ty_c - 0.55 + gi * 0.22, z0=tz_0 + 0.58, segs=8, axis="y",
                  mat="mil_gunmetal", grp="turret", rot=(-24, 0, sgn * 18))
    # Gunner Thermal Doghouse Sight (-X front roof) + Commander 360° CITV Panoramic Sight + 12.7mm Heavy Machine Gun (+X roof)!
    b.box(0.58, 0.76, 0.46, x=-0.76, y=ty_c - 0.72, z0=tz_0 + 1.00, mat="mil_olive", grp="turret")
    b.box(0.42, 0.08, 0.26, x=-0.76, y=ty_c - 1.11, z0=tz_0 + 1.10, mat="canopy_gold", grp="turret")
    b.cyl(0.32, 0.52, x=0.72, y=ty_c + 0.35, z0=tz_0 + 1.00, segs=12, mat="mil_forest", grp="turret")
    b.sphere(0.28, x=0.72, y=ty_c + 0.35, z=tz_0 + 1.56, segs=12, rings=8, mat="mil_olive", grp="turret")
    b.box(0.28, 0.08, 0.16, x=0.72, y=ty_c + 0.08, z0=tz_0 + 1.48, mat="led_cyan", grp="turret")
    # Roof 12.7mm Anti-Aircraft HMG + ammo box
    b.box(0.24, 0.68, 0.24, x=0.82, y=ty_c - 0.55, z0=tz_0 + 1.24, mat="mil_gunmetal", grp="turret")
    b.cyl(0.045, 1.35, x=0.82, y=ty_c - 1.45, z0=tz_0 + 1.36, segs=8, axis="y", mat="mil_gunmetal", grp="turret")
    b.box(0.26, 0.34, 0.28, x=1.06, y=ty_c - 0.52, z0=tz_0 + 1.20, mat="mil_olive", grp="turret")

    # INDEPENDENT DYNAMIC SUBNODE 2: `mbt/main_gun` (125mm Smoothbore Cannon with Armored Mantlet, Thermal Sleeve, Bore Evacuator & MRS!)
    gz = tz_0 + 0.58
    b.box(0.76, 0.85, 0.56, x=0, y=ty_c - 1.72, z0=tz_0 + 0.30, mat="mil_gunmetal", grp="main_gun")
    b.cyl(0.155, 1.85, x=0, y=ty_c - 2.85, z0=gz, segs=16, axis="y", mat="mil_olive", grp="main_gun")
    # Signature eccentric/concentric Bore Evacuator (Fume Extractor) bulge mid-barrel!
    b.cyl(0.225, 0.88, x=0, y=ty_c - 3.95, z0=gz + 0.02, segs=16, axis="y", mat="mil_forest", grp="main_gun")
    b.cyl(0.135, 2.35, x=0, y=ty_c - 5.45, z0=gz, segs=16, axis="y", mat="mil_olive", grp="main_gun")
    b.pipe(0.155, 0.095, 0.24, x=0, y=ty_c - 6.68, z0=gz, segs=16, mat="mil_gunmetal", grp="main_gun", rot=(90, 0, 0))
    b.box(0.08, 0.14, 0.18, x=0, y=ty_c - 6.64, z0=gz + 0.14, mat="mil_gunmetal", grp="main_gun")  # muzzle reference sensor!
    return b.build()


def build_mil_e3_sph_artillery():
    """PLZ-05 / PzH 2000 155mm/52-Caliber Tracked Self-Propelled Howitzer (~4.0m x 11.4m x 3.8m)."""
    b = ModernBuilder("sph", "155mm/L52 Self-Propelled Tracked Howitzer (PLZ-05 / PzH 2000, Independent Turret & L52 Howitzer Barrel)")
    # 6-Road-Wheel Tracked Artillery Chassis + Front Engine Louvers + Rear Hydraulic Recoil Spade!
    for sx in (-1.54, 1.54):
        b.box(0.62, 6.85, 0.14, x=sx, y=0.3, z0=0.0, mat="rubber_belt", grp="tracks")
        b.box(0.62, 6.95, 0.12, x=sx, y=0.3, z0=1.02, mat="rubber_belt", grp="tracks")
        b.cyl(0.46, 0.62, x=sx, y=-3.15, z0=0.58, segs=14, axis="x", mat="mil_gunmetal", grp="tracks")
        b.cyl(0.46, 0.62, x=sx, y=3.75, z0=0.58, segs=14, axis="x", mat="mil_gunmetal", grp="tracks")
        for wi in range(6):
            b.cyl(0.40, 0.58, x=sx, y=-2.35 + wi * 1.06, z0=0.42, segs=14, axis="x", mat="mil_olive", grp="tracks")
        b.box(0.14, 7.2, 0.48, x=sx + (0.33 if sx > 0 else -0.33), y=0.3, z0=0.72, mat="mil_olive", grp="hull")

    b.box(2.56, 7.45, 1.16, x=0, y=0.3, z0=0.44, mat="mil_olive", grp="hull")
    b.box(3.48, 7.2, 0.45, x=0, y=0.3, z0=1.18, mat="mil_forest", grp="hull")
    # Front engine cooling louvers (-Y) + foldable A-frame barrel travel lock + rear earth recoil spade (+Y)!
    b.box(1.95, 1.85, 0.10, x=0.45, y=-2.1, z0=1.62, mat="steel_dark", grp="hull")
    b.tube([(-0.55, -3.25, 1.62), (0, -3.45, 2.38), (0.55, -3.25, 1.62)], r=0.06, mat="mil_gunmetal", grp="hull")
    b.box(2.65, 0.24, 0.68, x=0, y=4.18, z0=0.18, mat="mil_gunmetal", grp="hull", rot=(-24, 0, 0))

    # INDEPENDENT DYNAMIC SUBNODE 1: `sph/turret` (High-Volume Automated Artillery Turret mounted aft at y = +1.15m!)
    ty_t, tz_t = 1.15, 1.63
    b.cyl(1.42, 0.22, x=0, y=ty_t, z0=tz_t, segs=18, mat="mil_gunmetal", grp="turret")
    b.box(3.12, 4.45, 1.56, x=0, y=ty_t + 0.35, z0=tz_t + 0.14, mat="mil_olive", grp="turret")
    b.box(2.75, 1.35, 1.32, x=0, y=ty_t - 1.85, z0=tz_t + 0.16, mat="mil_forest", grp="turret", rot=(18, 0, 0))
    # Rear autoloader magazine door, Panoramic artillery periscope, Muzzle-Velocity Doppler Radar Box & Roof MG!
    b.box(1.45, 0.18, 1.05, x=0, y=ty_t + 2.62, z0=tz_t + 0.34, mat="mil_gunmetal", grp="turret")
    b.cyl(0.38, 0.34, x=-0.82, y=ty_t + 0.55, z0=tz_t + 1.70, segs=12, mat="mil_forest", grp="turret")
    b.box(0.42, 0.52, 0.36, x=0, y=ty_t - 1.65, z0=tz_t + 1.55, mat="clean_white", grp="turret")  # Doppler radar!
    for sx in (-1.62, 1.62):
        for gi in range(4):
            b.cyl(0.07, 0.38, x=sx, y=ty_t - 0.8 + gi * 0.22, z0=tz_t + 0.95, segs=8, axis="y", mat="mil_gunmetal", grp="turret")

    # INDEPENDENT DYNAMIC SUBNODE 2: `sph/howitzer_gun` (Elevated 155mm/L52 Long Barrel + Fume Extractor + Multi-Baffle Slotted Muzzle Brake!)
    # Exact collinear vector along +14 deg artillery elevation (facing -Y, rising +Z)!
    elev = math.radians(14.0)
    uy_g, uz_g = -math.cos(elev), math.sin(elev)
    by0, bz0 = ty_t - 2.15, tz_t + 0.92
    p_gun = lambda s: (0.0, by0 + uy_g * s, bz0 + uz_g * s)
    b.box(0.88, 1.15, 0.82, x=0, y=ty_t - 2.10, z0=tz_t + 0.50, mat="mil_gunmetal", grp="howitzer_gun")
    b.tube([p_gun(0.0),  p_gun(2.45)], r=0.185, mat="mil_olive", grp="howitzer_gun")
    b.tube([p_gun(2.35), p_gun(3.35)], r=0.255, mat="mil_forest", grp="howitzer_gun")  # concentric fume extractor!
    b.tube([p_gun(3.25), p_gun(7.15)], r=0.145, mat="mil_olive", grp="howitzer_gun")
    pm = p_gun(7.45)
    b.box(0.46, 0.82, 0.38, x=0, y=pm[1], z0=pm[2] - 0.19, mat="mil_gunmetal", grp="howitzer_gun", rot=(-14, 0, 0))
    for sl in (-0.22, 0.0, 0.22):
        ps = p_gun(7.45 + sl)
        b.box(0.52, 0.10, 0.24, x=0, y=ps[1], z0=ps[2] - 0.12, mat="steel_dark", grp="howitzer_gun", rot=(-14, 0, 0))
    return b.build()


def build_mil_e3_ifv_apc():
    """ZBL-08 / Stryker 8x8 Wheeled Infantry Fighting Vehicle with 30mm Autocannon & Twin ATGM Launchers (~3.1m x 7.8m x 3.1m)."""
    b = ModernBuilder("ifv", "ZBL-08 / Stryker 8x8 Wheeled Infantry Fighting Vehicle (30mm Autocannon & Twin ATGM Turret)")
    # 8 Heavy Tactical Off-Road Run-Flat Tires (4 axles) with CTIS armored wheel hubs & coil suspension struts!
    for wy in (-2.45, -1.05, 0.95, 2.35):
        b.cyl(0.14, 2.45, x=0, y=wy, z0=0.58, segs=10, axis="x", mat="mil_gunmetal", grp="chassis")
        for sx in (-1.34, 1.34):
            b.cyl(0.58, 0.44, x=sx, y=wy, z0=0.58, segs=18, axis="x", mat="rubber_belt", grp="wheels")
            b.cyl(0.34, 0.47, x=sx, y=wy, z0=0.58, segs=14, axis="x", mat="mil_olive", grp="wheels")
            b.cyl(0.16, 0.50, x=sx, y=wy, z0=0.58, segs=10, axis="x", mat="mil_gunmetal", grp="wheels")
    # V-Hull Mine-Resistant Armored Body, Wave-Vane Trim Board (-Y), Side Firing Ports & Rear Hydraulic Troop Ramp (+Y)!
    b.box(2.35, 7.15, 0.72, x=0, y=0, z0=0.55, mat="mil_forest", grp="hull")
    b.box(2.88, 7.35, 1.02, x=0, y=0.05, z0=1.08, mat="mil_olive", grp="hull")
    # Sloped amphibious bow + wave deflector board + armored driver windshield shutter + LED headlights!
    b.box(2.78, 1.45, 0.62, x=0, y=-3.42, z0=1.18, mat="mil_forest", grp="hull", rot=(28, 0, 0))
    b.box(2.65, 0.10, 0.56, x=0, y=-4.02, z0=1.15, mat="mil_olive", grp="hull", rot=(-22, 0, 0))
    b.box(0.68, 0.48, 0.24, x=-0.62, y=-2.55, z0=2.08, mat="mil_gunmetal", grp="hull")
    b.box(0.56, 0.08, 0.14, x=-0.62, y=-2.80, z0=2.14, mat="glass_curtain", grp="hull")
    for hx in (-1.18, 1.18):
        b.box(0.28, 0.16, 0.18, x=hx, y=-3.72, z0=1.48, mat="led_amber", grp="hull")
    # Bolt-on ceramic applique armor panels + side vision blocks along both flanks + rear troop ramp & waterjets!
    for sx in (-1.47, 1.47):
        for pi in range(5):
            b.box(0.08, 1.18, 0.68, x=sx, y=-2.1 + pi * 1.18, z0=1.24, mat="mil_era", grp="hull")
    b.box(2.05, 0.16, 1.12, x=0, y=3.74, z0=0.88, mat="mil_forest", grp="hull")
    for wx in (-0.98, 0.98):
        b.pipe(0.26, 0.18, 0.34, x=wx, y=3.78, z0=0.86, segs=12, mat="mil_gunmetal", grp="hull", rot=(90, 0, 0))

    # INDEPENDENT DYNAMIC SUBNODE: `ifv/turret` (Unmanned/Two-Man 30mm Autocannon Turret + Twin HJ-73/TOW ATGM Tubes + EO Ball!)
    ty_t, tz_t = -0.35, 2.10
    b.cyl(0.98, 0.18, x=0, y=ty_t, z0=tz_t, segs=16, mat="mil_gunmetal", grp="turret")
    b.box(1.78, 2.15, 0.66, x=0, y=ty_t + 0.1, z0=tz_t + 0.14, mat="mil_olive", grp="turret")
    # 30mm dual-feed chain autocannon with cage barrel brace + muzzle flash hider!
    b.box(0.46, 0.65, 0.42, x=0, y=ty_t - 1.12, z0=tz_t + 0.28, mat="mil_gunmetal", grp="turret")
    b.cyl(0.065, 2.35, x=0, y=ty_t - 2.45, z0=tz_t + 0.48, segs=12, axis="y", mat="mil_gunmetal", grp="turret")
    b.pipe(0.095, 0.055, 0.22, x=0, y=ty_t - 3.65, z0=tz_t + 0.48, segs=12, mat="mil_gunmetal", grp="turret", rot=(90, 0, 0))
    # Twin side-mounted Anti-Tank Guided Missile (ATGM) launch canisters with red protective front caps!
    for sx in (-1.12, 1.12):
        b.cyl(0.18, 1.65, x=sx, y=ty_t + 0.05, z0=tz_t + 0.56, segs=12, axis="y", mat="mil_forest", grp="turret", rot=(6, 0, 0))
        b.cyl(0.19, 0.12, x=sx, y=ty_t - 0.78, z0=tz_t + 0.64, segs=12, axis="y", mat="hazard_red", grp="turret")
    # Electro-Optical FLIR sensor ball on roof
    b.sphere(0.24, x=0.45, y=ty_t - 0.25, z=tz_t + 1.02, segs=12, rings=8, mat="mil_olive", grp="turret")
    b.cyl(0.10, 0.08, x=0.45, y=ty_t - 0.46, z0=tz_t + 1.02, segs=10, axis="y", mat="led_cyan", grp="turret")
    return b.build()


def build_mil_e3_sam_launcher():
    """HQ-9 / S-400 8x8 Heavy Long-Range Surface-to-Air Missile TELAR Vehicle (~3.4m x 12.2m x 8.6m elevated!)."""
    b = ModernBuilder("sam", "HQ-9 / S-400 8x8 Long-Range Air-Defense SAM TELAR (4 Cold-Launch Missile Tubes & Flap Radar)")
    # Heavy 8x8 MZKT / Taian Off-Road Missile Carrier Chassis + 4 Deployed Hydraulic Stabilizer Outrigger Jacks!
    for wy in (-4.1, -2.5, 2.1, 3.8):
        b.cyl(0.15, 2.65, x=0, y=wy, z0=0.68, segs=10, axis="x", mat="mil_gunmetal", grp="chassis")
        for sx in (-1.42, 1.42):
            b.cyl(0.66, 0.48, x=sx, y=wy, z0=0.68, segs=18, axis="x", mat="rubber_belt", grp="wheels")
            b.cyl(0.38, 0.52, x=sx, y=wy, z0=0.68, segs=12, axis="x", mat="mil_forest", grp="wheels")
    # 4 Deployed Hydraulic Outrigger Stabilizer Pads planted firmly on ground!
    for ox in (-1.95, 1.95):
        for oy in (-0.8, 4.9):
            b.box(0.85, 0.24, 0.18, x=ox * 0.78, y=oy, z0=0.92, mat="mil_olive", grp="outriggers")
            b.cyl(0.11, 0.92, x=ox, y=oy, z0=0.10, segs=10, mat="alu_silver", grp="outriggers")
            b.cyl(0.34, 0.10, x=ox, y=oy, z0=0.0, segs=12, mat="safety_yellow", grp="outriggers")

    # Twin-Cabin Split Tactical Armored Truck Cab (-Y front = -4.6m) + Central Turbine Generator & C4ISR Shelter!
    b.box(2.75, 11.4, 0.56, x=0, y=0.1, z0=0.72, mat="mil_gunmetal", grp="chassis")
    for sx in (-0.86, 0.86):
        b.box(1.18, 2.35, 1.65, x=sx, y=-4.55, z0=1.22, mat="mil_olive", grp="cab")
        b.box(0.98, 0.10, 0.62, x=sx, y=-5.72, z0=2.02, mat="hsr_window", grp="cab")
        b.box(0.34, 0.10, 0.18, x=sx * 1.2, y=-5.74, z0=1.42, mat="led_amber", grp="cab")
    # Engine tunnel between twin cabs + central C4ISR electronics shelter + blast flame shield
    b.box(0.62, 2.25, 1.05, x=0, y=-4.5, z0=1.22, mat="mil_forest", grp="cab")
    b.box(2.86, 3.2, 1.85, x=0, y=-1.55, z0=1.28, mat="mil_forest", grp="c4isr_shelter")
    for gy in (-2.4, -1.6, -0.8):
        b.box(2.92, 0.45, 0.65, x=0, y=gy, z0=2.1, mat="steel_dark", grp="c4isr_shelter")

    # INDEPENDENT DYNAMIC SUBNODE 1: `sam/engagement_radar` (Mast-Mounted Phased-Array Fire-Control Radar Panel!)
    b.cyl(0.24, 2.15, x=0, y=-1.4, z0=3.13, segs=12, mat="mil_olive", grp="engagement_radar")
    b.box(1.85, 0.28, 1.35, x=0, y=-1.4, z0=5.15, mat="mil_tan", grp="engagement_radar", rot=(-14, 0, 0))
    b.box(1.98, 0.34, 1.48, x=0, y=-1.34, z0=5.08, mat="mil_olive", grp="engagement_radar", rot=(-14, 0, 0))

    # INDEPENDENT DYNAMIC SUBNODE 2: `sam/erector_tubes` (Quad Cold-Launch Ribbed SAM Canisters Elevated to 80° Combat Readiness!)
    # Exact collinear vector from rear trunnion pivot upward at 80° (tilted 10° forward toward -Y)!
    tilt_rad = math.radians(10.0)
    uy_m, uz_m = -math.sin(tilt_rad), math.cos(tilt_rad)
    b.box(2.45, 2.35, 0.38, x=0, y=4.35, z0=1.28, mat="mil_gunmetal", grp="erector_tubes")
    for sx in (-0.66, 0.66):
        b.tube([(sx, 0.65, 1.35), (sx, 3.65 + uy_m * 3.1, 1.65 + uz_m * 3.1)], r=0.13, mat="alu_silver", grp="erector_tubes")
    for tx in (-0.66, 0.66):
        for ty_base in (3.65, 4.82):
            p0 = (tx, ty_base, 1.62)
            p1 = (tx, ty_base + uy_m * 7.15, 1.62 + uz_m * 7.15)
            b.tube([p0, p1], r=0.53, mat="mil_olive", grp="erector_tubes")
            for rk in (1.2, 2.8, 4.4, 6.0):
                pr_a = (tx, ty_base + uy_m * (rk - 0.09), 1.62 + uz_m * (rk - 0.09))
                pr_b = (tx, ty_base + uy_m * (rk + 0.09), 1.62 + uz_m * (rk + 0.09))
                b.tube([pr_a, pr_b], r=0.58, mat="mil_forest", grp="erector_tubes")
            b.sphere(0.52, x=p1[0], y=p1[1], z=p1[2], segs=14, rings=8, scale=(1, 1, 0.45), mat="hazard_red", grp="erector_tubes")
    return b.build()


def build_mil_e3_ammo_parts_pallet():
    """Military Logistics Ammo Crates, Brass 155mm Artillery Shells, Guided Missile Canister & Spare Tank Track Pallet."""
    b = ModernBuilder("mil_ammo", "Era 3 Military Ordnance Pallet: 155mm Brass Shells, NATO/PLA Crates & Guided Missile (~2.8m x 2.4m x 1.8m)")
    # Heavy Steel Forklift Ordnance Skid Pallet
    b.box(2.7, 2.3, 0.16, x=0, y=0, z0=0, mat="mil_gunmetal", grp="pallet")
    for fy in (-0.75, 0.75):
        b.box(2.74, 0.24, 0.12, x=0, y=fy, z0=0.02, mat="safety_yellow", grp="pallet")
    # 1. Stacked Olive-Drab Reinforced Munition Crates with Yellow Hazard Stencils & Steel Corner Hinges (-X, +Y)
    for tier, cz0 in enumerate((0.16, 0.70)):
        b.box(1.18, 0.88, 0.52, x=-0.68, y=0.52, z0=cz0, mat="mil_olive", grp="crates")
        b.box(1.22, 0.92, 0.08, x=-0.68, y=0.52, z0=cz0 + 0.44, mat="mil_forest", grp="crates")
        b.box(0.55, 0.93, 0.14, x=-0.68, y=0.52, z0=cz0 + 0.20, mat="safety_yellow", grp="crates")
        for lx in (-1.05, -0.31):
            b.box(0.10, 0.94, 0.48, x=lx, y=0.52, z0=cz0 + 0.02, mat="mil_gunmetal", grp="crates")
    # 2. Upright 6-Round Steel Rack of Gleaming 155mm Brass-Cased High-Explosive Artillery Shells (+X, +Y)!
    b.box(1.12, 0.86, 0.12, x=0.68, y=0.52, z0=0.16, mat="mil_gunmetal", grp="shells")
    b.box(1.12, 0.86, 0.08, x=0.68, y=0.52, z0=0.92, mat="mil_gunmetal", grp="shells")
    for sx in (0.34, 0.68, 1.02):
        for sy in (0.28, 0.76):
            # Gleaming brass propellant case + copper obturator driving band + olive-drab HE warhead cone + silver nose fuze!
            b.cyl(0.115, 0.72, x=sx, y=sy, z0=0.28, segs=12, mat="brass_shell", grp="shells")
            b.pipe(0.124, 0.110, 0.08, x=sx, y=sy, z0=1.02, segs=12, mat="copper_bus", grp="shells")
            b.cone(0.115, 0.04, 0.54, x=sx, y=sy, z0=1.00, segs=12, mat="mil_olive", grp="shells")
            b.cone(0.04, 0.01, 0.12, x=sx, y=sy, z0=1.54, segs=10, mat="alu_silver", grp="shells")
    # 3. Exposed Precision Air-to-Air / Tactical Missile on Cradle with Cruciform Fins & Optical Seeker Dome (-Y front)!
    for cx_s in (-0.75, 0.75):
        b.box(0.16, 0.52, 0.36, x=cx_s, y=-0.62, z0=0.16, mat="safety_yellow", grp="missile")
    b.cyl(0.16, 2.15, x=0.05, y=-0.62, z0=0.62, segs=14, axis="x", mat="clean_white", grp="missile")
    b.pipe(0.168, 0.155, 0.18, x=-0.45, y=-0.62, z0=0.62, segs=14, mat="hazard_red", grp="missile", rot=(0, 90, 0))
    b.pipe(0.168, 0.155, 0.18, x=0.45, y=-0.62, z0=0.62, segs=14, mat="safety_yellow", grp="missile", rot=(0, 90, 0))
    b.sphere(0.16, x=-1.03, y=-0.62, z=0.62, segs=12, rings=8, scale=(1.5, 1.0, 1.0), mat="canopy_gold", grp="missile")
    for fx_f in (-0.15, 0.92):
        b.box(0.32, 0.03, 0.58, x=fx_f, y=-0.62, z0=0.33, mat="mil_gunmetal", grp="missile")
        b.box(0.32, 0.58, 0.03, x=fx_f, y=-0.62, z0=0.60, mat="mil_gunmetal", grp="missile")
    return b.build()


def build_mil_e3_stealth_fighter():
    """J-20 Mighty Dragon / F-35 5th-Gen Twin-Engine Stealth Jet Fighter (~11.5m span x 16.5m length, facing -Y)."""
    b = ModernBuilder("fighter", "5th-Gen Stealth Jet Fighter (J-20 / F-35 Anatomy: Chined Nose, Gold Canopy, DSI Inlets, Canards, Canted Tails & Missiles)")
    z_f = 1.68
    # INDEPENDENT DYNAMIC SUBNODE: `fighter/landing_gear` (Tricycle Landing Gear with Twin Nose Wheels, Main Oleos & Bay Doors!)
    b.cyl(0.08, 1.25, x=0, y=-4.35, z0=0.32, segs=8, mat="clean_white", grp="landing_gear")
    for nx in (-0.16, 0.16):
        b.cyl(0.28, 0.14, x=nx, y=-4.35, z0=0.28, segs=14, axis="x", mat="rubber_belt", grp="landing_gear")
    b.box(0.08, 1.15, 0.48, x=0.28, y=-4.35, z0=0.88, mat="stealth_ram", grp="landing_gear")
    for sx in (-1.65, 1.65):
        b.cyl(0.10, 1.22, x=sx, y=1.35, z0=0.45, segs=8, mat="clean_white", grp="landing_gear")
        b.cyl(0.44, 0.24, x=sx + (0.18 if sx > 0 else -0.18), y=1.35, z0=0.44, segs=16, axis="x", mat="rubber_belt", grp="landing_gear")
        b.cyl(0.22, 0.26, x=sx + (0.18 if sx > 0 else -0.18), y=1.35, z0=0.44, segs=10, axis="x", mat="clean_white", grp="landing_gear")

    # Diamond-Section Chined Stealth Forward Fuselage & Radome (y = -7.8 -> -2.2) + EOTS Electro-Optical Prism under Nose!
    b.raw(f'radome = cone(0.72, 0.03, 3.65, segs=16, z0=0) | scale(1.28, 1.0, 0.72) | rot(90, 0, 0) | move(0, -4.35, {f(z_f)}) | {b.m("stealth_edge")} | {b.g("fuselage")}')
    b.sphere(1.05, x=0, y=-3.2, z=z_f + 0.04, segs=18, rings=10, scale=(1.22, 2.25, 0.62), mat="stealth_ram", grp="fuselage")
    # Faceted golden EOTS targeting prism beneath nose
    b.cone(0.22, 0.05, 0.48, x=0, y=-5.15, z0=z_f - 0.56, segs=4, mat="canopy_gold", grp="fuselage", rotz=45)
    # Teardrop ITO Gold-Tinted Frameless Stealth Bubble Canopy!
    b.sphere(0.66, x=0, y=-3.45, z=z_f + 0.52, segs=18, rings=12, scale=(0.86, 2.45, 0.74), mat="canopy_gold", grp="canopy")

    # Wide Blended Lifting-Body Center Fuselage + Twin DSI (Diverterless Supersonic Inlet) Bump Intakes!
    b.box(2.55, 7.6, 0.86, x=0, y=1.2, z0=z_f - 0.40, mat="stealth_ram", grp="fuselage")
    b.sphere(1.38, x=0, y=0.8, z=z_f + 0.16, segs=16, rings=10, scale=(1.12, 2.85, 0.46), mat="stealth_ram", grp="fuselage")
    for sx in (-1.38, 1.38):
        b.box(0.76, 3.8, 0.78, x=sx, y=-0.45, z0=z_f - 0.36, mat="stealth_edge", grp="intakes")
        b.box(0.62, 0.42, 0.66, x=sx, y=-2.36, z0=z_f - 0.30, mat="steel_dark", grp="intakes")  # dark intake duct throat
        b.sphere(0.36, x=sx * 0.82, y=-2.25, z=z_f + 0.02, segs=10, rings=8, scale=(0.7, 1.8, 0.7), mat="stealth_ram", grp="intakes")

    # Forward All-Moving Stealth Canards + Solid Overlapped Clipped-Delta Main Wings with Flush RAM Leading-Edge Trim!
    for sx, sgn in [(-1, -1), (1, 1)]:
        # Forward stealth canards at y = -1.15
        b.box(1.75, 1.10, 0.08, x=sx * 2.05, y=-1.15, z0=z_f + 0.06, mat="stealth_ram", grp="wings", rot=(0, 0, sgn * -28))
        b.tube([(sx * 1.35, -1.52, z_f + 0.10), (sx * 2.82, -0.68, z_f + 0.10)], r=0.055, mat="stealth_edge", grp="wings")
        # 5 smoothly overlapped delta chord strips forming a 100% solid 44° swept clipped-delta wing!
        delta_strips = [
            (1.95, 1.65, 1.35, 4.55),
            (2.85, 2.05, 1.30, 3.85),
            (3.70, 2.45, 1.25, 3.15),
            (4.50, 2.82, 1.15, 2.45),
            (5.18, 3.12, 0.95, 1.75),
        ]
        for wx_c, wy_c, w_span, w_chord in delta_strips:
            b.box(w_span, w_chord, 0.12, x=sx * wx_c, y=wy_c, z0=z_f + 0.02, mat="stealth_ram", grp="wings")
        # Continuous RAM leading-edge & trailing-edge tubes sealing the delta triangle cleanly!
        b.tube([(sx * 1.42, -0.55, z_f + 0.08), (sx * 5.62, 2.28, z_f + 0.08)], r=0.085, mat="stealth_edge", grp="wings")
        b.tube([(sx * 1.42,  3.92, z_f + 0.08), (sx * 5.62, 3.96, z_f + 0.08)], r=0.065, mat="stealth_edge", grp="wings")
        # Wingtip navigation strobes (red port / green starboard)
        b.sphere(0.09, x=sx * 5.64, y=3.12, z=z_f + 0.08, segs=8, rings=6, mat=("led_red" if sx < 0 else "led_green"), grp="wings")
        # Outward-Canted Twin All-Moving Vertical Stabilizers (+24 deg cant!) + Ventral Strakes
        b.box(0.11, 2.35, 1.88, x=sx * 1.58, y=4.65, z0=z_f + 0.35, mat="stealth_ram", grp="tails", rot=(0, sgn * 24, 0))
        b.box(0.12, 2.38, 0.22, x=sx * 1.96, y=4.65, z0=z_f + 2.02, mat="stealth_edge", grp="tails", rot=(0, sgn * 24, 0))
        b.box(0.09, 1.95, 0.58, x=sx * 1.25, y=4.55, z0=z_f - 0.85, mat="stealth_ram", grp="tails", rot=(0, sgn * -18, 0))

    # Twin Symmetric Serrated Stealth Convergent-Divergent Turbofan Nozzles with Recessed Afterburner Flame Rings (+Y = +5.0..6.3)!
    for sx in (-0.68, 0.68):
        b.cyl(0.56, 1.25, x=sx, y=5.25, z0=z_f, segs=16, axis="y", mat="mil_gunmetal", grp="engines")
        b.raw(f'{b.uid("nz")} = cone(0.56, 0.43, 0.78, segs=14, z0=0) | rot(-90, 0, 0) | move({f(sx)}, 5.82, {f(z_f)}) | {b.m("titanium_sheen")} | {b.g("engines")}')
        b.pipe(0.41, 0.16, 0.12, x=sx, y=6.18, z0=z_f, segs=14, mat="led_amber", grp="engines", rot=(90, 0, 0))

    # Open Ventral Internal Weapon Bay Doors + 4 PL-15 / AIM-120 Long-Range BVRAAMs & 2 Wing-Pylon Missiles!
    for sx in (-0.62, 0.62):
        b.box(0.08, 2.85, 0.48, x=sx * 1.45, y=0.75, z0=z_f - 0.85, mat="stealth_edge", grp="weapons")
    for mx in (-0.42, -0.14, 0.14, 0.42):
        b.cyl(0.085, 2.45, x=mx, y=0.75, z0=z_f - 0.48, segs=10, axis="y", mat="clean_white", grp="weapons")
        b.sphere(0.085, x=mx, y=-0.48, z=z_f - 0.48, segs=8, rings=6, scale=(1, 1.8, 1), mat="hazard_red", grp="weapons")
    for sx in (-3.25, 3.25):
        b.box(0.12, 1.15, 0.24, x=sx, y=1.95, z0=z_f - 0.22, mat="stealth_ram", grp="weapons")
        b.cyl(0.095, 2.55, x=sx, y=1.85, z0=z_f - 0.34, segs=10, axis="y", mat="clean_white", grp="weapons")
    return b.build()


def build_mil_e3_attack_heli():
    """WZ-10 / AH-64D Longbow Tandem-Cockpit Attack Helicopter (~12m rotor dia x 13.8m length, facing -Y)."""
    b = ModernBuilder("heli", "WZ-10 / AH-64D Attack Helicopter (Stepped Tandem Cockpit, Chin Gun, 4-Blade Main Rotor, Longbow Radar & ATGM Stub Wings)")
    # Wheeled Crashworthy Tail-Dragger Landing Gear + Main Fuselage Spine
    for sx in (-1.05, 1.05):
        b.tube([(sx * 0.45, -0.95, 0.88), (sx, -1.05, 0.34)], r=0.065, mat="mil_gunmetal", grp="gear")
        b.cyl(0.32, 0.18, x=sx, y=-1.05, z0=0.32, segs=14, axis="x", mat="rubber_belt", grp="gear")
    b.cyl(0.18, 0.12, x=0, y=6.65, z0=0.52, segs=10, axis="x", mat="rubber_belt", grp="gear")
    b.tube([(0, 6.2, 1.15), (0, 6.65, 0.52)], r=0.05, mat="mil_gunmetal", grp="gear")

    # Faceted Narrow Tandem Armored Fuselage (-Y nose = -4.8m -> tail boom +6.8m)
    b.box(1.26, 5.4, 1.18, x=0, y=-1.1, z0=0.86, mat="mil_forest", grp="fuselage")
    b.box(1.56, 3.6, 0.62, x=0, y=-0.9, z0=0.92, mat="mil_olive", grp="fuselage")  # side avionics EFAB sponsons
    b.raw(f'nose_c = cone(0.62, 0.24, 1.75, segs=8, z0=0) | scale(1.0, 0.85, 1.0) | rot(90, 0, 0) | move(0, -3.75, 1.38) | {b.m("mil_forest")} | {b.g("fuselage")}')

    # Nose TADS/PNVS Electro-Optical FLIR Sensor Turret + INDEPENDENT `heli/chin_gun` 23mm/30mm Chain Gun!
    b.cyl(0.32, 0.44, x=0, y=-4.68, z0=1.36, segs=12, mat="mil_olive", grp="sensors")
    b.cyl(0.14, 0.10, x=-0.16, y=-4.98, z0=1.42, segs=10, axis="y", mat="canopy_gold", grp="sensors")
    b.cyl(0.11, 0.10, x=0.16, y=-4.98, z0=1.42, segs=10, axis="y", mat="led_cyan", grp="sensors")
    b.box(0.34, 0.55, 0.28, x=0, y=-3.25, z0=0.58, mat="mil_gunmetal", grp="chin_gun")
    b.cyl(0.055, 1.55, x=0, y=-4.25, z0=0.68, segs=10, axis="y", mat="mil_gunmetal", grp="chin_gun")
    b.pipe(0.08, 0.045, 0.18, x=0, y=-5.04, z0=0.68, segs=10, mat="mil_gunmetal", grp="chin_gun", rot=(90, 0, 0))

    # Stepped Flat-Plate Anti-Glare Armored Glass Tandem Cockpit (Front Gunner low, Rear Pilot elevated!)
    b.box(1.04, 1.45, 0.62, x=0, y=-2.55, z0=1.86, mat="canopy_gold", grp="cockpit", rot=(16, 0, 0))
    b.box(1.08, 1.75, 0.76, x=0, y=-1.15, z0=2.08, mat="canopy_gold", grp="cockpit")
    for frame_y in (-3.15, -2.0, -0.35):
        b.box(1.14, 0.09, 0.78, x=0, y=frame_y, z0=2.02, mat="mil_gunmetal", grp="cockpit")

    # Twin Turboshaft Engine Pods with Black Intake FOD Screens & Upturned IR-Suppressor "Black Hole" Exhaust Ducts!
    b.box(1.15, 2.6, 0.92, x=0, y=0.35, z0=2.04, mat="mil_olive", grp="engines")
    for sx in (-0.98, 0.98):
        b.cyl(0.46, 2.45, x=sx, y=0.45, z0=2.28, segs=14, axis="y", mat="mil_olive", grp="engines")
        b.cyl(0.38, 0.16, x=sx, y=-0.78, z0=2.28, segs=14, axis="y", mat="steel_dark", grp="engines")
        b.box(0.54, 0.95, 0.56, x=sx * 1.08, y=1.82, z0=2.22, mat="mil_gunmetal", grp="engines", rot=(-18, 0, 0))

    # Stub Weapon Wings + 2x 19-Tube 70mm Rocket Pods (outer) + 2x4 Hellfire/AKD-10 Anti-Tank Missiles (inner)!
    for sx in (-1, 1):
        b.box(1.95, 0.95, 0.16, x=sx * 1.65, y=-0.45, z0=1.48, mat="mil_olive", grp="stub_wings", rot=(0, sx * 6, 0))
        # Outer 19-tube rocket pod
        b.cyl(0.24, 1.55, x=sx * 2.28, y=-0.45, z0=1.12, segs=14, axis="y", mat="mil_forest", grp="ordnance")
        b.cyl(0.23, 0.08, x=sx * 2.28, y=-1.24, z0=1.12, segs=14, axis="y", mat="mil_gunmetal", grp="ordnance")
        # Inner quad ATGM rail rack with 2x2 missiles!
        b.box(0.42, 0.65, 0.32, x=sx * 1.48, y=-0.45, z0=1.14, mat="mil_gunmetal", grp="ordnance")
        for mx in (-0.16, 0.16):
            for mz in (-0.14, 0.14):
                b.cyl(0.08, 1.52, x=sx * 1.48 + mx, y=-0.48, z0=1.14 + mz, segs=10, axis="y", mat="mil_gunmetal", grp="ordnance")
                b.sphere(0.08, x=sx * 1.48 + mx, y=-1.25, z=1.14 + mz, segs=8, rings=6, mat="canopy_gold", grp="ordnance")

    # Tapered Tail Boom, Vertical Fin, Stabilator & INDEPENDENT `heli/tail_rotor` 4-Blade X-Scissors Tail Rotor!
    b.raw(f'tboom = cone(0.56, 0.24, 5.1, segs=12, z0=0) | rot(-90, 0, 0) | move(0, 1.6, 1.72) | {b.m("mil_forest")} | {b.g("tail")}')
    b.box(0.18, 1.15, 2.05, x=0, y=6.55, z0=1.55, mat="mil_olive", grp="tail", rot=(-16, 0, 0))
    b.box(2.45, 0.55, 0.10, x=0, y=6.85, z0=1.52, mat="mil_olive", grp="tail")
    b.cyl(0.14, 0.36, x=-0.26, y=6.72, z0=3.15, segs=10, axis="x", mat="mil_gunmetal", grp="tail_rotor")
    for deg in (25, 75, 205, 255):
        b.box(0.04, 0.18, 1.32, x=-0.38, y=6.72, z0=3.15 - 0.66, mat="steel_dark", grp="tail_rotor", rot=(deg, 0, 0))

    # INDEPENDENT DYNAMIC SUBNODE: `heli/main_rotor` (4-Blade Composite Main Rotor + Mast-Mounted Longbow Millimeter-Wave Radar!)
    ry_m, rz_m = -0.15, 3.05
    b.cyl(0.22, 0.68, x=0, y=ry_m, z0=2.82, segs=12, mat="mil_gunmetal", grp="main_rotor")
    b.cyl(0.46, 0.20, x=0, y=ry_m, z0=3.26, segs=14, mat="mil_gunmetal", grp="main_rotor")
    # Iconic flattened oblate Longbow millimeter-wave fire-control radar dome atop rotor mast!
    b.sphere(0.76, x=0, y=ry_m, z=3.78, segs=18, rings=10, scale=(1.0, 1.0, 0.44), mat="mil_olive", grp="main_rotor")
    for deg in (0, 90, 180, 270):
        rad = math.radians(deg)
        bx = math.sin(rad) * 3.15
        by = ry_m - math.cos(rad) * 3.15
        b.box(0.42, 5.65, 0.06, x=bx, y=by, z0=3.34, mat="steel_dark", grp="main_rotor", rot=(0, 0, deg))
        tx = math.sin(rad) * 5.82
        ty = ry_m - math.cos(rad) * 5.82
        b.box(0.38, 0.42, 0.07, x=tx, y=ty, z0=3.34, mat="safety_yellow", grp="main_rotor", rot=(0, 0, deg - 18))
    return b.build()


def build_mil_e3_transport_aircraft():
    """Y-20 Kunpeng / C-17 Globemaster III 4-Turbofan Heavy Military Strategic Transport Aircraft (~24m span x 23m length)."""
    b = ModernBuilder("airlifter", "Y-20 / C-17 4-Turbofan Heavy Strategic Military Airlifter (~24m Span x 23m Length, High Wing & T-Tail)")
    z_c = 2.45
    # Heavy Multi-Wheel Sponson Main Landing Gear Pods (2x6 wheels!) + Nose Gear
    b.cyl(0.10, 1.05, x=0, y=-8.2, z0=0.38, segs=10, mat="clean_white", grp="gear")
    for nx in (-0.22, 0.22):
        b.cyl(0.36, 0.18, x=nx, y=-8.2, z0=0.36, segs=14, axis="x", mat="rubber_belt", grp="gear")
    for sx in (-2.35, 2.35):
        b.sphere(1.05, x=sx * 0.88, y=0.85, z=1.42, segs=14, rings=10, scale=(0.68, 2.85, 0.72), mat="navy_hull", grp="sponsons")
        for wy in (-0.35, 0.85, 2.05):
            b.cyl(0.46, 0.28, x=sx, y=wy, z0=0.46, segs=14, axis="x", mat="rubber_belt", grp="gear")
            b.cyl(0.22, 0.30, x=sx, y=wy, z0=0.46, segs=10, axis="x", mat="clean_white", grp="gear")

    # Wide-Body Chubby Pressurized Cargo Fuselage (`navy_hull` tactical airlifter grey) + Bulbous Nose Radome + Cockpit Windows!
    b.cyl(2.15, 12.8, x=0, y=-0.4, z0=z_c, segs=22, axis="y", mat="navy_hull", grp="fuselage")
    b.sphere(2.15, x=0, y=-6.8, z=z_c - 0.08, segs=20, rings=12, scale=(0.98, 1.55, 0.92), mat="navy_hull", grp="fuselage")
    b.sphere(1.12, x=0, y=-9.65, z=z_c - 0.38, segs=16, rings=10, scale=(0.95, 1.25, 0.82), mat="navy_dark", grp="fuselage")  # weather radar nose!
    # Multi-pane armored flight deck windshield + upper IFR refueling probe!
    b.sphere(1.52, x=0, y=-7.75, z=z_c + 0.76, segs=16, rings=10, scale=(0.96, 1.05, 0.56), mat="hsr_window", grp="cockpit")
    for wx in (-0.55, 0.0, 0.55):
        b.box(0.08, 0.95, 0.56, x=wx, y=-8.25, z0=z_c + 0.74, mat="navy_hull", grp="cockpit", rot=(24, 0, 0))

    # Upswept Rear Cargo Tailcone + Partially Lowered Rear Heavy Vehicle Loading Ramp (+Y = +6.0..10.6)!
    b.raw(f'tail_c = cone(2.12, 0.78, 5.2, segs=20, z0=0) | rot(-90, 0, 0) | move(0, 6.0, {f(z_c + 0.42)}) | {b.m("navy_hull")} | {b.g("fuselage")}')
    b.box(2.55, 3.6, 0.18, x=0, y=7.6, z0=0.82, mat="steel_dark", grp="cargo_ramp", rot=(14, 0, 0))

    # Towering T-Tail Vertical Fin + High-Mounted Swept Horizontal Stabilizer!
    b.box(0.38, 3.4, 4.65, x=0, y=9.4, z0=z_c + 1.1, mat="navy_hull", grp="t_tail", rot=(-22, 0, 0))
    b.cyl(0.42, 2.4, x=0, y=10.35, z0=z_c + 5.75, segs=12, axis="y", mat="navy_dark", grp="t_tail")
    for sx, sgn in [(-1, -1), (1, 1)]:
        b.box(4.8, 1.55, 0.18, x=sx * 2.15, y=10.75, z0=z_c + 5.65, mat="navy_hull", grp="t_tail", rot=(0, 0, sgn * -22))

    # High-Mounted Anhedral Supercritical Swept Main Wing (24.2m Wingspan, seamless overlap!) + Winglets + 4 High-Bypass Turbofan Engines!
    b.box(5.6, 3.6, 0.56, x=0, y=-1.1, z0=z_c + 1.78, mat="navy_hull", grp="wing_box")
    for sx, sgn in [(-1, -1), (1, 1)]:
        b.box(6.8, 2.95, 0.34, x=sx * 4.5, y=-0.30, z0=z_c + 1.70, mat="navy_hull", grp="wings", rot=(0, sgn * 3, sgn * -21))
        b.box(6.4, 2.15, 0.24, x=sx * 9.3, y=1.48, z0=z_c + 1.48, mat="navy_hull", grp="wings", rot=(0, sgn * 3, sgn * -21))
        # Cantilevered vertical C-17/Y-20 wingtip winglets + navigation lights!
        b.box(0.14, 1.25, 1.25, x=sx * 11.95, y=2.35, z0=z_c + 1.45, mat="navy_dark", grp="wings", rot=(0, sgn * -12, 0))
        b.sphere(0.12, x=sx * 12.05, y=2.2, z=z_c + 2.68, segs=8, rings=6, mat=("led_red" if sx < 0 else "led_green"), grp="wings")
        # 2 Underwing Pylons & High-Bypass Turbofan Engine Nacelles per wing (4 engines total!)
        for ex, ey, ez in [(4.2, -1.55, z_c + 0.58), (7.8, -0.15, z_c + 0.42)]:
            b.box(0.24, 1.85, 0.92, x=sx * ex, y=ey + 0.35, z0=ez + 0.45, mat="navy_hull", grp="engines")
            b.cyl(0.88, 2.65, x=sx * ex, y=ey, z0=ez, segs=18, axis="y", mat="navy_hull", grp="engines")
            b.pipe(0.91, 0.78, 0.28, x=sx * ex, y=ey - 1.32, z0=ez, segs=18, mat="alu_silver", grp="engines", rot=(90, 0, 0))
            b.cyl(0.76, 0.14, x=sx * ex, y=ey - 1.18, z0=ez, segs=16, axis="y", mat="steel_dark", grp="engines")
            b.cone(0.24, 0.03, 0.45, x=sx * ex, y=ey - 1.25, z0=ez, segs=10, mat="clean_white", grp="engines")
            b.lines.pop()
            b.raw(f'{b.uid("spn")} = cone(0.24, 0.03, 0.45, segs=10, z0=0) | rot(90, 0, 0) | move({f(sx * ex)}, {f(ey - 1.20)}, {f(ez)}) | {b.m("clean_white")} | {b.g("engines")}')
            b.cyl(0.58, 0.65, x=sx * ex, y=ey + 1.48, z0=ez, segs=14, axis="y", mat="mil_gunmetal", grp="engines")
    return b.build()


def build_mil_e3_aegis_destroyer():
    """Type 055 Renhai / Arleigh Burke Flight III Guided-Missile Stealth Destroyer (~34m micro-scale, bow -Y)."""
    b = ModernBuilder("destroyer", "Type 055 / Arleigh Burke III Guided-Missile Destroyer (~5.2m x 34m x 9.6m, 112-Cell VLS, Stealth Mast & Helipad)")
    # Red Anti-Fouling Lower Hull + Bow Bulbous Sonar Dome + Twin Brass Propellers!
    b.box(3.85, 25.5, 0.95, x=0, y=1.5, z0=0.0, mat="navy_red_boot", grp="lower_hull")
    b.raw(f'bow_red = cone(1.92, 0.18, 7.6, segs=8, z0=0) | scale(1.0, 0.48, 1.0) | rot(90, 0, 0) | move(0, -11.2, 0.48) | {b.m("navy_red_boot")} | {b.g("lower_hull")}')
    b.sphere(0.76, x=0, y=-16.4, z=0.45, segs=14, rings=10, scale=(0.82, 2.35, 0.62), mat="navy_red_boot", grp="lower_hull")
    for px in (-0.95, 0.95):
        b.cyl(0.38, 0.18, x=px, y=14.4, z0=0.38, segs=10, axis="y", mat="brass_shell", grp="lower_hull")

    # Flared Stealth Grey Main Hull + Enclosed Wave-Piercing Forecastle (-Y = -17.2 -> +15.8)!
    b.box(4.45, 24.8, 1.65, x=0, y=2.2, z0=0.92, mat="navy_hull", grp="hull")
    b.raw(f'bow_grey = cone(2.24, 0.12, 8.8, segs=8, z0=0) | scale(1.0, 0.75, 1.0) | rot(90, 0, 0) | move(0, -10.2, 1.75) | {b.m("navy_hull")} | {b.g("hull")}')
    b.box(4.35, 24.5, 0.14, x=0, y=2.2, z0=2.55, mat="navy_dark", grp="deck")
    # Anchor hawseholes & foredeck breakwater
    b.box(2.4, 0.18, 0.35, x=0, y=-12.2, z0=2.65, mat="navy_hull", grp="deck")

    # INDEPENDENT DYNAMIC SUBNODE 1: `destroyer/main_gun` (130mm H/PJ-45 Faceted Stealth Naval Gun Turret at y = -11.0m!)
    b.cyl(0.88, 0.22, x=0, y=-10.8, z0=2.68, segs=16, mat="navy_dark", grp="main_gun")
    b.cone(1.05, 0.62, 0.92, x=0, y=-10.8, z0=2.85, segs=6, mat="navy_hull", grp="main_gun")
    b.tube([(0, -11.2, 3.28), (0, -13.95, 3.66)], r=0.11, mat="mil_gunmetal", grp="main_gun")

    # FORWARD 64-CELL FLUSH VERTICAL LAUNCH SYSTEM (VLS) MISSILE MATRIX (y = -8.6 .. -5.6) + TYPE 1130 11-BARREL CIWS!
    b.box(2.85, 3.15, 0.16, x=0, y=-7.1, z0=2.68, mat="steel_light", grp="vls")
    vls_fore = [(-1.05 + ix * 0.70, -8.25 + iy * 0.75, 2.84) for ix in range(4) for iy in range(4)]
    b.inst(f"box(0.58, 0.62, 0.06, z0=0) | {b.m('navy_dark')}", vls_fore, grp="vls", tag="vf")
    # Forward CIWS pedestal & white radar dome + rotary Gatling barrel cluster at y = -4.5m!
    b.box(1.65, 1.45, 0.88, x=0, y=-4.5, z0=2.68, mat="navy_hull", grp="ciws")
    b.cyl(0.32, 0.68, x=0, y=-4.5, z0=3.56, segs=12, mat="clean_white", grp="ciws")
    b.cyl(0.10, 0.78, x=0, y=-5.02, z0=3.78, segs=10, axis="y", mat="mil_gunmetal", grp="ciws")

    # INTEGRATED STEALTH BRIDGE SUPERSTRUCTURE + INDEPENDENT `destroyer/integrated_mast` (Dual-Band S/X AESA Panels!)
    b.box(3.65, 5.4, 2.35, x=0, y=-1.1, z0=2.68, mat="navy_hull", grp="superstructure")
    b.box(2.95, 0.14, 0.42, x=0, y=-3.82, z0=4.22, mat="hsr_window", grp="superstructure")  # armored bridge windows!
    # 4 Flat Octagonal S-Band AESA Phased-Array Radar Arrays flush on upper bridge faces!
    for sx in (-1.85, 1.85):
        b.box(0.08, 1.65, 1.35, x=sx, y=-1.6, z0=3.35, mat="navy_dark", grp="integrated_mast")
    for sy_r in (-3.83, 1.63):
        b.box(1.65, 0.08, 1.25, x=0, y=sy_r, z0=3.35, mat="navy_dark", grp="integrated_mast")
    # Tapered Enclosed Integrated Stealth Mast rising to Z=9.6m with X-band radar faces & TACAN spire!
    b.cone(1.38, 0.56, 3.65, x=0, y=-1.1, z0=5.03, segs=4, mat="navy_hull", grp="integrated_mast", rotz=45)
    for k in range(4):
        ang = k * math.pi * 0.5
        b.box(0.75 if k % 2 == 0 else 0.08, 0.08 if k % 2 == 0 else 0.75, 0.75,
              x=math.sin(ang) * 0.76, y=-1.1 - math.cos(ang) * 0.76, z0=6.45, mat="navy_dark", grp="integrated_mast")
    b.cyl(0.08, 1.45, x=0, y=-1.1, z0=8.68, segs=8, mat="alu_silver", grp="integrated_mast")

    # Twin Enclosed Gas-Turbine Exhaust Uptakes + Midship AFT 48-CELL VLS + Aft Dual Helicopter Hangar & HQ-10 RAM Launcher!
    b.box(3.35, 3.6, 1.95, x=0, y=3.35, z0=2.68, mat="navy_hull", grp="funnels")
    for fx in (-0.82, 0.82):
        b.cyl(0.52, 0.45, x=fx, y=3.35, z0=4.63, segs=12, mat="steel_dark", grp="funnels")
    b.box(2.75, 2.55, 0.18, x=0, y=6.5, z0=2.68, mat="steel_light", grp="vls")
    vls_aft = [(-0.95 + ix * 0.64, 5.65 + iy * 0.60, 2.86) for ix in range(4) for iy in range(4)]
    b.inst(f"box(0.52, 0.50, 0.06, z0=0) | {b.m('navy_dark')}", vls_aft, grp="vls", tag="va")
    # Aft Helicopter Hangar + HQ-10 24-cell Rolling-Airframe Missile Box Launcher on Hangar Roof!
    b.box(3.55, 3.65, 1.85, x=0, y=9.75, z0=2.68, mat="navy_hull", grp="hangar")
    for hx in (-0.85, 0.85):
        b.box(1.15, 0.12, 1.42, x=hx, y=11.58, z0=2.68, mat="steel_dark", grp="hangar")
    b.box(0.88, 1.15, 0.68, x=0, y=10.4, z0=4.65, mat="navy_hull", grp="ciws", rot=(-16, 0, 0))
    b.box(0.82, 0.08, 0.62, x=0, y=11.0, z0=4.74, mat="navy_dark", grp="ciws")

    # Stern Flight Deck (y = +11.6 .. +15.5) with White Helipad Circle & Parked ASW Naval Helicopter!
    b.box(4.25, 4.1, 0.14, x=0, y=13.55, z0=2.56, mat="flight_deck", grp="helipad")
    b.pipe(1.42, 1.26, 0.04, x=0, y=13.55, z0=2.70, segs=20, mat="clean_white", grp="helipad")
    b.box(0.65, 2.1, 0.58, x=0, y=13.45, z0=2.82, mat="navy_hull", grp="helipad")
    b.box(2.3, 0.14, 0.04, x=0, y=13.35, z0=3.48, mat="steel_dark", grp="helipad", rot=(0, 0, 35))
    b.box(0.14, 2.3, 0.04, x=0, y=13.35, z0=3.48, mat="steel_dark", grp="helipad", rot=(0, 0, 35))
    return b.build()


def build_mil_e3_aircraft_carrier():
    """Type 003 Fujian / USS Gerald R. Ford Electromagnetic Catapult (EMALS) Supercarrier (~15.4m x 48m x 12.2m, bow -Y)."""
    b = ModernBuilder("carrier", "Type 003 Fujian / Ford-Class EMALS Supercarrier (~15.4m x 48m x 12.2m, Angled Deck, 3 EMALS Tracks & Air Wing)")
    # Massive Red Anti-Fouling Lower Hull + Bulbous Bow + Quad Brass Propellers!
    b.box(8.6, 40.5, 1.35, x=0, y=1.5, z0=0.0, mat="navy_red_boot", grp="lower_hull")
    b.raw(f'cbow_r = cone(4.3, 0.5, 7.8, segs=10, z0=0) | scale(1.0, 0.34, 1.0) | rot(90, 0, 0) | move(0, -18.7, 0.68) | {b.m("navy_red_boot")} | {b.g("lower_hull")}')
    b.sphere(1.25, x=0, y=-24.2, z=0.65, segs=14, rings=10, scale=(0.9, 2.2, 0.65), mat="navy_red_boot", grp="lower_hull")

    # Flared Naval-Grey Hangar Hull + Starboard/Port Defensive CIWS & SeaRAM Sponsons!
    b.box(9.8, 41.6, 3.05, x=0, y=1.0, z0=1.35, mat="navy_hull", grp="hull")
    b.raw(f'cbow_g = cone(4.9, 1.2, 6.8, segs=10, z0=0) | scale(1.0, 0.65, 1.0) | rot(90, 0, 0) | move(0, -19.8, 2.85) | {b.m("navy_hull")} | {b.g("hull")}')
    # Open hangar bay doors visible on starboard side under elevators + 3 Defensive CIWS/SeaRAM Sponsons!
    for hy in (-2.0, 10.5):
        b.box(0.24, 4.8, 1.85, x=4.85, y=hy, z0=2.1, mat="steel_dark", grp="hull")
    for sx_s, sy_s in [(-5.8, -12.5), (-6.8, 14.5), (6.4, 17.5)]:
        b.box(2.1, 2.4, 0.45, x=sx_s, y=sy_s, z0=3.75, mat="navy_hull", grp="sponsons")
        b.cyl(0.28, 0.65, x=sx_s, y=sy_s, z0=4.20, segs=10, mat="clean_white", grp="sponsons")

    # OVERHANGING FULL-WIDTH FLIGHT DECK + PORT ANGLED LANDING RUNWAY DECK (Z = 4.40..4.76m)!
    zd = 4.76
    # Main axial flight deck (-23.8 .. +22.4) + port angled waist sponson (-5.5 .. +21.5 extending to x = -7.6m!)
    b.box(11.6, 46.2, 0.38, x=0.6, y=-0.7, z0=4.38, mat="flight_deck", grp="flight_deck")
    b.box(4.8, 27.5, 0.38, x=-5.1, y=5.5, z0=4.38, mat="flight_deck", grp="flight_deck", rot=(0, 0, 8.5))
    # Twin Starboard Deck-Edge Aircraft Elevators (with yellow hazard perimeter stripes!)
    for ey in (-2.0, 11.2):
        b.box(3.4, 4.6, 0.32, x=7.4, y=ey, z0=4.42, mat="flight_deck", grp="elevators")
        b.box(3.5, 4.7, 0.04, x=7.4, y=ey, z0=4.74, mat="safety_yellow", grp="elevators")

    # CRISP FLIGHT DECK RUNWAY MARKINGS, 4 ARRESTING WIRES, 3 EMALS ELECTROMAGNETIC CATAPULT TRACKS & JET BLAST DEFLECTORS!
    # Angled landing runway port/starboard white boundary lines + dashed yellow centerline (angled 8.5 deg!)
    for dx_l in (-1.95, 1.95):
        b.box(0.18, 28.5, 0.03, x=-3.1 + dx_l, y=6.8, z0=zd, mat="clean_white", grp="deck_markings", rot=(0, 0, 8.5))
    for di in range(7):
        t = -11.5 + di * 3.8
        rad_a = math.radians(8.5)
        b.box(0.16, 2.1, 0.03, x=-3.1 - math.sin(rad_a) * t, y=6.8 + math.cos(rad_a) * t,
              z0=zd, mat="safety_yellow", grp="deck_markings", rot=(0, 0, 8.5))
    # 4 Transverse Arresting Gear Cables across aft landing zone
    for ay in (15.2, 16.8, 18.4, 20.0):
        b.box(4.6, 0.07, 0.04, x=-1.1, y=ay, z0=zd + 0.01, mat="alu_silver", grp="arresting_gear", rot=(0, 0, 8.5))
    # 3 EMALS Electromagnetic Catapult Shuttle Tracks (2 bow tracks + 1 waist track) + Raised Jet Blast Deflectors (JBDs)!
    cat_specs = [
        (-1.6, -15.5, 15.2, 0.0,  -7.4),   # Bow Catapult 1
        ( 2.1, -15.5, 15.2, 0.0,  -7.4),   # Bow Catapult 2
        (-5.2,  -1.8, 13.5, 5.0,   5.4),   # Waist Catapult 3
    ]
    for cx_c, cy_c, clen, cang, jbd_y in cat_specs:
        b.box(0.32, clen, 0.04, x=cx_c, y=cy_c, z0=zd, mat="steel_light", grp="emals", rot=(0, 0, cang))
        b.box(0.10, clen - 0.3, 0.05, x=cx_c, y=cy_c, z0=zd + 0.01, mat="steel_dark", grp="emals", rot=(0, 0, cang))
        # Raised hydraulic Jet Blast Deflector panel behind catapult launch point!
        b.box(2.15, 0.16, 0.95, x=cx_c, y=jbd_y, z0=zd, mat="steel_slate", grp="emals", rot=(-38, 0, cang))
        b.box(2.20, 0.18, 0.12, x=cx_c, y=jbd_y, z0=zd + 0.72, mat="safety_yellow", grp="emals", rot=(-38, 0, cang))

    # COMPACT STEALTH STARBOARD ISLAND SUPERSTRUCTURE (x = +4.85, y = +4.2) + INDEPENDENT `carrier/radar_mast`!
    ix, iy = 4.95, 4.2
    b.box(2.65, 6.8, 3.85, x=ix, y=iy, z0=zd, mat="navy_hull", grp="island")
    # Overhanging Navigation Bridge + Pri-Fly (Primary Flight Control) panoramic glass windows!
    b.box(3.15, 2.8, 0.95, x=ix - 0.25, y=iy - 1.4, z0=zd + 2.65, mat="navy_hull", grp="island")
    b.box(0.18, 2.6, 0.56, x=ix - 1.82, y=iy - 1.4, z0=zd + 2.85, mat="hsr_window", grp="island")
    b.box(2.85, 0.18, 0.56, x=ix - 0.25, y=iy - 2.82, z0=zd + 2.85, mat="hsr_window", grp="island")
    # Integrated Dual-Band 4-Face AESA Phased-Array Radar Tower + Satcom Radomes + Mast Spire (`carrier/radar_mast`)!
    b.box(2.05, 2.45, 2.55, x=ix, y=iy + 0.3, z0=zd + 3.85, mat="navy_hull", grp="radar_mast")
    for sx_r in (-1.05, 1.05):
        b.box(0.08, 1.45, 1.45, x=ix + sx_r, y=iy + 0.3, z0=zd + 4.45, mat="navy_dark", grp="radar_mast")
    for sy_r in (-0.95, 1.55):
        b.box(1.35, 0.08, 1.45, x=ix, y=iy + 0.3 + sy_r, z0=zd + 4.45, mat="navy_dark", grp="radar_mast")
    b.sphere(0.48, x=ix, y=iy - 1.8, z=zd + 4.35, segs=12, rings=8, mat="clean_white", grp="radar_mast")
    b.cyl(0.12, 2.65, x=ix, y=iy + 0.3, z0=zd + 6.40, segs=8, mat="alu_silver", grp="radar_mast")

    # EMBARKED CARRIER AIR WING ON DECK: 4 Stealth Carrier Fighters (J-35 / F-35C, 1 ready on Bow Catapult + 3 parked with Folded Wings!) + 1 KJ-600 / E-2D Rotodome AWACS!
    def mini_carrier_jet(jx, jy, rotz, folded=True):
        b.box(0.72, 3.35, 0.36, x=jx, y=jy, z0=zd + 0.22, mat="stealth_ram", grp="air_wing", rot=(0, 0, rotz))
        b.sphere(0.28, x=jx - math.sin(math.radians(rotz)) * (-0.85), y=jy + math.cos(math.radians(rotz)) * (-0.85),
                 z=zd + 0.62, segs=10, rings=6, scale=(0.75, 1.6, 0.65), mat="canopy_gold", grp="air_wing")
        if folded:
            b.box(1.95, 1.25, 0.08, x=jx, y=jy + 0.2, z0=zd + 0.36, mat="stealth_ram", grp="air_wing", rot=(0, 0, rotz))
            for ws in (-1.05, 1.05):
                wx = jx + math.cos(math.radians(rotz)) * ws
                wy = jy + math.sin(math.radians(rotz)) * ws
                b.box(0.08, 0.88, 0.72, x=wx, y=wy, z0=zd + 0.40, mat="stealth_edge", grp="air_wing", rot=(0, 0, rotz))
        else:
            b.box(2.95, 1.35, 0.08, x=jx, y=jy + 0.2, z0=zd + 0.36, mat="stealth_ram", grp="air_wing", rot=(0, 0, rotz))
        for ts in (-0.34, 0.34):
            tx = jx + math.cos(math.radians(rotz)) * ts - math.sin(math.radians(rotz)) * 1.25
            ty = jy + math.sin(math.radians(rotz)) * ts + math.cos(math.radians(rotz)) * 1.25
            b.box(0.07, 0.65, 0.56, x=tx, y=ty, z0=zd + 0.48, mat="stealth_ram", grp="air_wing", rot=(0, 18 * (-1 if ts < 0 else 1), rotz))

    mini_carrier_jet(-1.6, -10.2, 0.0, folded=False)   # Jet 1 locked onto Bow EMALS Catapult 1 ready to launch!
    mini_carrier_jet(3.8,  -5.4, -36.0, folded=True)   # Jet 2 parked forward of island
    mini_carrier_jet(4.2,  11.0, -45.0, folded=True)   # Jet 3 on aft starboard elevator
    mini_carrier_jet(4.0,  16.2, -45.0, folded=True)   # Jet 4 on fantail deck
    # Carrier-borne KJ-600 / E-2D Hawkeye AWACS aircraft with signature white dorsal Radar Rotodome!
    ax_w, ay_w = -4.2, -5.6
    b.box(0.75, 3.4, 0.45, x=ax_w, y=ay_w, z0=zd + 0.24, mat="clean_white", grp="air_wing", rot=(0, 0, 28))
    b.box(3.8, 0.72, 0.10, x=ax_w, y=ay_w, z0=zd + 0.58, mat="clean_white", grp="air_wing", rot=(0, 0, 28))
    b.cyl(1.18, 0.18, x=ax_w, y=ay_w + 0.15, z0=zd + 1.02, segs=18, mat="clean_white", grp="air_wing")
    b.pipe(1.20, 1.08, 0.20, x=ax_w, y=ay_w + 0.15, z0=zd + 1.01, segs=18, mat="navy_dark", grp="air_wing")
    return b.build()


def build_mil_e3_arsenal_plant():
    """Modern Heavy Defense Arsenal & Armored Vehicle Assembly Plant (~28m x 20m x 11.5m)."""
    b = ModernBuilder("arsenal", "Era 3 Modern Heavy Defense Arsenal & Tank Assembly Facility (~28m x 20m x 11.5m, CoI Steel/TNT Belt Ports)")
    b.pad(27.6, 19.6, 0.28, hazard_strip=True)
    # Main Armored Heavy Ordnance & Tank Final Assembly Hall (+Y) with Sawtooth Clerestory Roof & Overhead Bridge Crane Monitor!
    b.steel_hall(21.6, 11.2, 8.2, x=-1.2, y=2.8, z0=0.28, wall_mat="steel_slate", accent_mat="mil_olive", bays_x=6, bays_y=3, grp="assembly_hall", hvac=False)
    for sx in (-8.4, -3.6, 1.2, 6.0):
        b.box(4.2, 8.6, 1.35, x=sx, y=2.8, z0=8.65, mat="mil_forest", grp="sawtooth", rot=(0, 14, 0))
        b.box(0.14, 8.2, 1.15, x=sx + 2.05, y=2.8, z0=8.55, mat="glass_curtain", grp="sawtooth")
    # Twin Heavy Armored Rollout Bay Blast Doors (-Y face) + Military Star/Chevron Warning Signage!
    for dx in (-5.6, 2.8):
        b.box(4.6, 0.36, 4.8, x=dx, y=-2.85, z0=0.28, mat="mil_gunmetal", grp="rollout_bays")
        b.box(4.9, 0.42, 0.38, x=dx, y=-2.90, z0=5.08, mat="safety_yellow", grp="rollout_bays")
    b.box(6.2, 0.22, 1.1, x=-1.4, y=-2.95, z0=6.35, mat="mil_forest", grp="signage")
    b.box(5.6, 0.26, 0.48, x=-1.4, y=-2.98, z0=6.66, mat="led_amber", grp="signage")

    # Outdoor Armored Proofing Apron (-Y front): MBT Hull on Assembly Jig + Overhead Yellow Jib Gantry hoisting a Tank Turret + Shell Crates!
    jx, jy = -5.6, -6.2
    for gx in (jx - 2.4, jx + 2.4):
        b.box(0.28, 0.28, 4.6, x=gx, y=jy, z0=0.28, mat="safety_yellow", grp="test_gantry")
    b.box(5.4, 0.36, 0.38, x=jx, y=jy, z0=4.85, mat="safety_yellow", grp="test_gantry")
    b.box(2.3, 4.2, 0.88, x=jx, y=jy, z0=0.45, mat="mil_olive", grp="wip_tank")
    for tx_t in (-1.2, 1.2):
        b.box(0.45, 4.0, 0.56, x=jx + tx_t, y=jy, z0=0.28, mat="rubber_belt", grp="wip_tank")
    b.box(1.9, 2.2, 0.65, x=jx, y=jy, z0=2.55, mat="mil_forest", grp="wip_tank")
    b.cyl(0.09, 2.4, x=jx, y=jy - 1.9, z0=2.88, segs=10, axis="y", mat="mil_gunmetal", grp="wip_tank")
    b.box(0.10, 0.10, 1.65, x=jx, y=jy, z0=3.20, mat="steel_dark", grp="test_gantry")

    # Ballistic Test Firing Tunnel Bunker (+X = +11.4) + CoI Steel & TNT Conveyor Input Ports (-X) & Munitions Belt Output (+X)!
    b.box(3.2, 10.6, 3.6, x=11.4, y=2.8, z0=0.28, mat="conc_dark", grp="test_tunnel")
    b.cyl(0.95, 10.8, x=11.4, y=2.8, z0=2.1, segs=12, axis="y", mat="conc_mid", grp="test_tunnel")
    b.port_flat_belt(-12.0, 0.2, 0.28, face="-x", io="in")
    b.port_flat_belt(-12.0, 5.4, 0.28, face="-x", io="in")
    b.port_flat_belt(2.8, -8.4, 0.28, face="+x", io="out")
    return b.build()


def build_mil_e3_military_airbase():
    """Modern Military Airbase: Hardened Concrete Aircraft Shelter (HAS), Tactical Runway Strip & Radar ATC Tower (~34m x 24m x 14.5m)."""
    b = ModernBuilder("airbase", "Era 3 Military Airbase: Hardened Concrete Aircraft Shelter (HAS), Tactical Runway & Radar ATC Tower (~34m x 24m x 14.5m)")
    b.pad(33.6, 23.6, 0.28, mat="asphalt_dark", curb="conc_mid", hazard_strip=False)

    # Tactical Jet Runway & Taxiway Apron along -Y half (y = -5.2m) with Piano-Key Threshold Stripes, Centerline & Blue/Green Edge Lights!
    b.box(33.2, 9.4, 0.08, x=0, y=-5.6, z0=0.28, mat="conc_dark", grp="runway")
    for py_k in (-8.8, -7.6, -6.4, -4.8, -3.6, -2.4):
        b.box(2.8, 0.52, 0.03, x=-13.8, y=py_k, z0=0.36, mat="clean_white", grp="runway")
        b.box(2.8, 0.52, 0.03, x=13.8, y=py_k, z0=0.36, mat="clean_white", grp="runway")
    for cx_l in (-8.5, -3.0, 2.5, 8.0):
        b.box(3.2, 0.22, 0.03, x=cx_l, y=-5.6, z0=0.36, mat="clean_white", grp="runway")
    # Taxiway yellow lead-in arc into Hardened Aircraft Shelter!
    b.box(0.22, 5.8, 0.03, x=-5.8, y=-1.6, z0=0.36, mat="safety_yellow", grp="runway")
    lights = [(-14.5 + i * 4.1, sy_l, 0.36) for i in range(8) for sy_l in (-10.4, -0.8)]
    b.inst(f"cyl(0.11, 0.16, segs=8, z0=0) | {b.m('led_cyan')}", lights, grp="runway_lights", tag="rl")

    # Reinforced Concrete Arched Hardened Aircraft Shelter (HAS) Bunker (-X = -5.8, +Y = +5.2, ~18m x 12.5m x 7.6m)!
    hx, hy = -5.8, 5.4
    b.cyl(7.6, 12.4, x=hx, y=hy, z0=0.35, segs=18, axis="y", mat="conc_mid", grp="has_bunker")
    b.box(16.2, 12.2, 1.45, x=hx, y=hy, z0=0.28, mat="mil_olive", grp="has_bunker")  # earth-covered blast berm flanks!
    # Recessed dark hangar interior + rear jet exhaust blast deflector tunnel + Twin Sliding Steel Blast Doors (open)!
    b.cyl(6.4, 1.2, x=hx, y=hy - 5.7, z0=0.45, segs=16, axis="y", mat="conc_dark", grp="has_bunker")
    for dx_d in (-5.6, 5.6):
        b.box(3.6, 0.65, 5.6, x=hx + dx_d, y=hy - 6.35, z0=0.36, mat="mil_gunmetal", grp="blast_doors")
        b.box(3.65, 0.72, 0.38, x=hx + dx_d, y=hy - 6.38, z0=0.95, mat="safety_yellow", grp="blast_doors")
    b.box(4.6, 2.2, 3.6, x=hx, y=hy + 6.8, z0=0.28, mat="conc_dark", grp="has_bunker")

    # Military Air-Traffic Control (ATC) Tower + Aviation Fuel Bowser Tank (+X = +9.8, +Y = +5.6)!
    tx, ty = 10.2, 6.2
    b.box(5.8, 5.6, 3.6, x=tx, y=ty, z0=0.28, mat="conc_light", grp="atc_tower")
    b.cone(1.65, 1.28, 7.2, x=tx, y=ty, z0=3.88, segs=8, mat="conc_light", grp="atc_tower")
    # Sloped 360-degree anti-glare glass ATC cab + roof catwalk + INDEPENDENT `airbase/asr_radar` rotating surveillance radar!
    b.cone(2.15, 2.65, 2.05, x=tx, y=ty, z0=11.08, segs=8, mat="glass_curtain", grp="atc_tower")
    b.cyl(2.85, 0.32, x=tx, y=ty, z0=13.13, segs=8, mat="clean_white", grp="atc_tower")
    b.cyl(0.28, 0.75, x=tx, y=ty, z0=13.45, segs=10, mat="steel_slate", grp="asr_radar")
    b.box(3.15, 0.28, 0.92, x=tx, y=ty, z0=14.15, mat="hazard_red", grp="asr_radar", rot=(-10, 0, 25))
    b.box(2.85, 0.12, 0.24, x=tx, y=ty - 0.22, z0=15.08, mat="clean_white", grp="asr_radar", rot=(0, 0, 25))
    # Aviation JP-8 Fuel Tank + CoI Diesel/Kerosene Pipe Input!
    b.cyl(1.45, 5.2, x=6.2, y=1.2, z0=1.65, segs=14, axis="x", mat="mil_olive", grp="fuel_depot")
    b.pipe(1.52, 1.43, 0.45, x=6.2, y=1.2, z0=1.65, segs=14, mat="fl_diesel", grp="fuel_depot", rot=(0, 90, 0))
    b.port_pipe_socket(14.8, 6.2, 1.55, face="+x", fluid_mat="fl_diesel", io="in")
    return b.build()


def build_mil_e3_missile_radar_site():
    """Strategic ICBM Missile Launch Silo (Half-Open Blast Door) & PAVE PAWS Phased-Array Early-Warning Radar (~26m x 22m x 16.5m)."""
    b = ModernBuilder("missile_radar", "Strategic ICBM Silo (Half-Open 80-Ton Blast Door & Missile) + PAVE PAWS Phased-Array Radar (~26m x 22m x 16.5m)")
    b.pad(25.6, 21.6, 0.28, hazard_strip=True)

    # 1. UNDERGROUND STRATEGIC ICBM LAUNCH SILO (-X = -5.8, y = -0.8) WITH HALF-OPEN SLIDING BLAST DOOR (`silo/blast_door`)!
    sx, sy = -5.8, -0.8
    b.cyl(4.85, 0.65, x=sx, y=sy, z0=0.28, segs=16, mat="conc_mid", grp="silo_collar")
    b.pipe(4.92, 3.15, 0.35, x=sx, y=sy, z0=0.93, segs=16, mat="safety_yellow", grp="silo_collar")
    b.cyl(3.15, 0.16, x=sx, y=sy, z0=0.35, segs=20, mat="steel_dark", grp="silo_tube")
    b.pipe(3.18, 2.75, 0.98, x=sx, y=sy, z0=0.35, segs=20, mat="conc_dark", grp="silo_tube")
    # Heavy guide rails + 80-Ton Octagonal Armored Blast Door slid +3.8m along -Y/+Y rails to expose the ICBM inside!
    for rx_r in (-3.55, 3.55):
        b.box(0.28, 10.6, 0.24, x=sx + rx_r, y=sy + 1.8, z0=1.28, mat="steel_dark", grp="silo_collar")
    b.cyl(3.55, 0.92, x=sx, y=sy + 4.35, z0=1.35, segs=8, mat="conc_light", grp="blast_door")
    b.pipe(3.62, 3.45, 0.94, x=sx, y=sy + 4.35, z0=1.34, segs=8, mat="hazard_red", grp="blast_door")
    # Exposed Multi-Stage Strategic ICBM / ABM Interceptor Nosecone emerging inside open silo shaft!
    b.cyl(1.18, 4.2, x=sx, y=sy, z0=0.45, segs=18, mat="clean_white", grp="icbm_missile")
    b.pipe(1.22, 1.15, 0.45, x=sx, y=sy, z0=3.2, segs=18, mat="steel_dark", grp="icbm_missile")
    b.cone(1.18, 0.14, 3.15, x=sx, y=sy, z0=4.65, segs=18, mat="mil_gunmetal", grp="icbm_missile")
    b.sphere(0.16, x=sx, y=sy, z=7.82, segs=10, rings=8, mat="hazard_red", grp="icbm_missile")
    # 4 Tall Perimeter Lightning Protection Masts around the ICBM Silo!
    for lx in (-10.8, -0.8):
        for ly in (-6.2, 5.4):
            b.cone(0.15, 0.03, 13.5, x=lx, y=ly, z0=0.28, segs=8, mat="steel_galv", grp="lightning_towers")

    # 2. PAVE PAWS PYRAMIDAL EARLY-WARNING PHASED-ARRAY STRATEGIC RADAR BUILDING (+X = +6.4, y = +0.4, 16.2m tall)!
    rx_p, ry_p = 6.4, 0.4
    b.box(10.6, 10.6, 2.6, x=rx_p, y=ry_p, z0=0.28, mat="conc_dark", grp="pave_paws")
    # Truncated 3-sided / 4-sided sloped concrete radar pyramid (Z=2.88..15.2m)!
    b.cone(6.8, 2.4, 12.4, x=rx_p, y=ry_p, z0=2.88, segs=4, mat="conc_light", grp="pave_paws", rotz=45)
    b.box(3.6, 3.6, 0.45, x=rx_p, y=ry_p, z0=15.28, mat="steel_slate", grp="pave_paws")
    # Twin Giant Circular Solid-State AESA Phased-Array Radar Faces mounted FLUSH on the -Y and +X sloped pyramid faces!
    # Sloped pyramid face angle = atan(((6.8 - 2.4) / sqrt(2)) / 12.4) = 14.1 deg!
    b.tube([(rx_p, ry_p - 3.05, 8.75), (rx_p, ry_p - 3.45, 8.85)], r=3.75, mat="clean_white", grp="radar_arrays")
    b.tube([(rx_p, ry_p - 3.12, 8.77), (rx_p, ry_p - 3.54, 8.88)], r=3.48, mat="navy_dark", grp="radar_arrays")
    b.tube([(rx_p + 3.05, ry_p, 8.75), (rx_p + 3.45, ry_p, 8.85)], r=3.75, mat="clean_white", grp="radar_arrays")
    b.tube([(rx_p + 3.12, ry_p, 8.77), (rx_p + 3.54, ry_p, 8.88)], r=3.48, mat="navy_dark", grp="radar_arrays")
    # Satcom radome + red aircraft warning strobe atop pyramid!
    b.sphere(1.05, x=rx_p, y=ry_p, z=16.45, segs=14, rings=10, mat="clean_white", grp="pave_paws")
    b.cyl(0.18, 0.55, x=rx_p + 1.2, y=ry_p - 1.2, z0=15.73, segs=8, mat="led_red", grp="pave_paws")
    return b.build()


# ==============================================================================
# PART 3 — ERA 2 VICTORIAN WARGAME BACKFILL (KRUPP ARTILLERY & STEAM IRONCLAD)
# ==============================================================================

def build_mil_e2_field_artillery():
    """19th-Century Victorian Krupp Breech-Loading Rifled Field Cannon & Ammunition Limber (~3.4m x 7.4m x 1.9m)."""
    b = ModernBuilder("e2_cannon", "Era 2 Victorian Krupp Rifled Breech-Loading Field Artillery & Ammo Limber (~3.4m x 7.4m x 1.9m)")
    # Cobblestone / earthen gun battery base pad
    b.box(3.4, 7.2, 0.14, x=0, y=0.2, z0=0, mat="conc_dark", grp="base")
    # 1. TWO LARGE SPOKED WOOD-AND-IRON ARTILLERY WHEELS (x = +/-1.08, y = -1.25, r = 0.76m)!
    wy_g, wz_g = -1.25, 0.90
    b.cyl(0.11, 2.35, x=0, y=wy_g, z0=wz_g, segs=10, axis="x", mat="mil_gunmetal", grp="carriage")
    for sx in (-1.08, 1.08):
        b.pipe(0.76, 0.64, 0.16, x=sx, y=wy_g, z0=wz_g, segs=20, mat="mil_gunmetal", grp="wheels", rot=(0, 90, 0))
        b.pipe(0.65, 0.54, 0.14, x=sx, y=wy_g, z0=wz_g, segs=20, mat="wood_bark", grp="wheels", rot=(0, 90, 0))
        b.cyl(0.18, 0.30, x=sx, y=wy_g, z0=wz_g, segs=12, axis="x", mat="brass_shell", grp="wheels")
        for sp in range(6):
            b.box(0.07, 0.07, 1.24, x=sx, y=wy_g, z0=wz_g - 0.62, mat="wood_plank", grp="wheels", rot=(sp * 30, 0, 0))

    # Riveted Victorian Steel Box-Trail Carriage + armored gun shield + elevation handwheel + trail spade!
    for sx in (-0.34, 0.34):
        b.tube([(sx, wy_g - 0.15, wz_g + 0.10), (sx * 0.65, 1.85, 0.22)], r=0.11, mat="mil_gunmetal", grp="carriage")
    b.box(1.15, 0.22, 0.32, x=0, y=1.95, z0=0.14, mat="mil_gunmetal", grp="carriage")
    b.box(1.52, 0.08, 1.05, x=0, y=wy_g - 0.28, z0=0.68, mat="steel_slate", grp="carriage", rot=(16, 0, 0))
    b.pipe(0.22, 0.17, 0.05, x=-0.52, y=wy_g + 0.35, z0=1.02, segs=12, mat="brass_shell", grp="carriage", rot=(0, 90, 0))

    # INDEPENDENT DYNAMIC SUBNODE: `e2_cannon/barrel` (Tapered Blued-Steel & Brass-Ringed Krupp Rifled Breech-Loading Barrel!)
    b.box(0.46, 0.68, 0.44, x=0, y=wy_g + 0.35, z0=1.06, mat="mil_gunmetal", grp="barrel")  # sliding wedge breech block!
    b.cyl(0.09, 0.36, x=0.34, y=wy_g + 0.35, z0=1.28, segs=10, axis="x", mat="brass_shell", grp="barrel")
    b.tube([(0, wy_g + 0.08, 1.28), (0, wy_g - 1.15, 1.38)], r=0.20, mat="mil_gunmetal", grp="barrel")
    b.tube([(0, wy_g - 1.10, 1.38), (0, wy_g - 2.68, 1.50)], r=0.145, mat="mil_gunmetal", grp="barrel")
    b.tube([(0, wy_g - 0.50, 1.33), (0, wy_g - 0.68, 1.34)], r=0.23, mat="brass_shell", grp="barrel")
    b.tube([(0, wy_g - 2.54, 1.49), (0, wy_g - 2.74, 1.51)], r=0.18, mat="brass_shell", grp="barrel")
    b.tube([(0, wy_g - 2.68, 1.50), (0, wy_g - 2.76, 1.51)], r=0.095, mat="charcoal", grp="barrel")

    # 2. TWO-WHEEL AMMUNITION CAISSON LIMBER (+Y = +2.45m) + STACKED BRASS SHELLS & CAST-IRON SHOT!
    ly = 2.55
    for sx in (-0.98, 0.98):
        b.pipe(0.64, 0.54, 0.14, x=sx, y=ly, z0=0.78, segs=18, mat="mil_gunmetal", grp="limber", rot=(0, 90, 0))
        b.cyl(0.15, 0.24, x=sx, y=ly, z0=0.78, segs=10, axis="x", mat="brass_shell", grp="limber")
        for sp in range(6):
            b.box(0.06, 0.06, 1.04, x=sx, y=ly, z0=0.78 - 0.52, mat="wood_plank", grp="limber", rot=(sp * 30, 0, 0))
    b.box(1.48, 0.98, 0.68, x=0, y=ly, z0=0.82, mat="wood_bark", grp="limber")
    b.box(1.54, 1.04, 0.10, x=0, y=ly, z0=1.48, mat="copper_bus", grp="limber")
    for sy_b in (0.65, 1.05):
        for sx_b in (-1.15, -0.85):
            b.cyl(0.09, 0.48, x=sx_b, y=sy_b, z0=0.14, segs=10, mat="brass_shell", grp="ammo")
            b.cone(0.09, 0.02, 0.26, x=sx_b, y=sy_b, z0=0.62, segs=10, mat="mil_gunmetal", grp="ammo")
    return b.build()


def build_mil_e2_ironclad_battleship():
    """Victorian Pre-Dreadnought Steam Ironclad Battleship (~5.4m x 28m x 10.2m, Ram Bow -Y, Twin Funnels & Dual Turrets)."""
    b = ModernBuilder("e2_ironclad", "Era 2 Victorian Steam Ironclad Pre-Dreadnought Battleship (~5.4m x 28m x 10.2m, Bronze Ram Bow & Twin Dual-Gun Turrets)")
    # Red Anti-Fouling Lower Hull + Iconic Forward Underwater Bronze Ram Bow (-Y = -14.2m)!
    b.box(4.6, 20.6, 1.05, x=0, y=0.4, z0=0.0, mat="navy_red_boot", grp="hull")
    b.raw(f'ram_bow = cone(2.3, 0.22, 4.6, segs=10, z0=0) | scale(1.0, 0.46, 1.0) | rot(96, 0, 0) | move(0, -9.8, 0.55) | {b.m("navy_red_boot")} | {b.g("hull")}')
    b.sphere(0.62, x=0, y=-14.2, z=0.42, segs=12, rings=8, scale=(0.75, 1.85, 0.65), mat="brass_shell", grp="hull")
    b.raw(f'stern_r = cone(2.3, 0.35, 3.6, segs=10, z0=0) | scale(1.0, 0.46, 1.0) | rot(-90, 0, 0) | move(0, 10.7, 0.55) | {b.m("navy_red_boot")} | {b.g("hull")}')

    # Tumblehome Black-Iron Armored Belt Hull + Teak-Planked Main Weather Deck + Side Casemate Secondary Guns!
    b.box(4.85, 20.2, 1.45, x=0, y=0.4, z0=1.05, mat="charcoal", grp="hull")
    b.raw(f'ibow_b = cone(2.42, 0.28, 4.0, segs=10, z0=0) | scale(1.0, 0.60, 1.0) | rot(86, 0, 0) | move(0, -9.6, 1.75) | {b.m("charcoal")} | {b.g("hull")}')
    b.raw(f'istern_b = cone(2.42, 0.45, 3.4, segs=10, z0=0) | scale(1.0, 0.60, 1.0) | rot(-90, 0, 0) | move(0, 10.5, 1.75) | {b.m("charcoal")} | {b.g("hull")}')
    b.box(4.45, 22.8, 0.16, x=0, y=0.3, z0=2.48, mat="wood_plank", grp="deck")
    # Victorian Gold Bow Crest + 6 Side Armored Casemate 6-Inch Secondary Guns (3 port, 3 starboard)!
    b.pipe(0.45, 0.28, 0.16, x=0, y=-13.1, z0=2.05, segs=12, mat="gold_bar", grp="hull", rot=(90, 0, 0))
    for cy_g in (-2.4, 0.4, 3.2):
        for sx, sgn in [(-2.45, -1), (2.45, 1)]:
            b.cyl(0.48, 0.92, x=sx, y=cy_g, z0=1.42, segs=10, mat="mil_gunmetal", grp="casemates")
            b.cyl(0.08, 1.15, x=sx + sgn * 0.55, y=cy_g, z0=1.92, segs=8, axis="x", mat="brass_shell", grp="casemates")

    # INDEPENDENT DYNAMIC SUBNODES: `e2_ironclad/fore_turret` (y = -7.4) & `e2_ironclad/aft_turret` (y = +7.8) — Heavy Twin-12-Inch Barbette Turrets!
    for ty_t, grp_t, dir_s in [(-7.4, "fore_turret", -1), (7.8, "aft_turret", 1)]:
        b.cyl(1.42, 0.62, x=0, y=ty_t, z0=2.62, segs=18, mat="mil_gunmetal", grp=grp_t)
        b.cone(1.52, 1.18, 0.85, x=0, y=ty_t, z0=3.20, segs=16, mat="steel_light", grp=grp_t)
        for gx in (-0.42, 0.42):
            b.cyl(0.14, 2.95, x=gx, y=ty_t + dir_s * 1.95, z0=3.62, segs=12, axis="y", mat="mil_gunmetal", grp=grp_t)
            b.pipe(0.17, 0.11, 0.18, x=gx, y=ty_t + dir_s * 3.42, z0=3.62, segs=12, mat="brass_shell", grp=grp_t, rot=(90, 0, 0))

    # Central Victorian Citadel Superstructure, Armored Conning Bridge, Lifeboats, Twin Ochre/Black Steam Funnels & Fighting-Top Masts!
    b.box(3.45, 9.6, 1.35, x=0, y=0.3, z0=2.64, mat="clean_white", grp="citadel")
    b.box(4.05, 1.85, 0.88, x=0, y=-3.8, z0=3.98, mat="wood_bark", grp="citadel")  # Victorian teak wheelhouse & flying bridge
    b.box(4.45, 0.16, 0.35, x=0, y=-4.72, z0=4.86, mat="brass_shell", grp="citadel")
    # 4 White Whaleboat Lifeboats hung on davits along upper deck
    for lx in (-1.92, 1.92):
        for ly in (-0.8, 2.2):
            b.sphere(0.36, x=lx, y=ly, z=4.22, segs=12, rings=8, scale=(0.8, 3.2, 0.7), mat="clean_white", grp="lifeboats")
    # Twin Towering Victorian Buff-Yellow & Black-Topped Coal Steam Funnels!
    for fy in (-1.2, 1.8):
        b.cyl(0.74, 3.85, x=0, y=fy, z0=3.98, segs=16, mat="wheat_gold", grp="funnels")
        b.cyl(0.76, 0.92, x=0, y=fy, z0=7.80, segs=16, mat="charcoal", grp="funnels")
    # Fore & Aft Military Masts with Circular "Fighting-Top" Crow's Nests & Signal Yardarms!
    for my in (-4.0, 4.6):
        b.cone(0.22, 0.08, 6.2, x=0, y=my, z0=3.98, segs=10, mat="clean_white", grp="masts")
        b.cyl(0.72, 0.38, x=0, y=my, z0=7.35, segs=14, mat="charcoal", grp="masts")
        b.box(3.2, 0.10, 0.10, x=0, y=my, z0=8.85, mat="clean_white", grp="masts")
    return b.build()


MODERN_HSR_MILITARY_SPECS = [
    # --- 3 Modern High-Speed Rail (HSR) System Assets ---
    {"id": "mod_hsr_fuxing_trainset", "name": "复兴号 CR400AF 高速动车组", "en": "CR400AF Fuxing Bullet Trainset", "category": "mod_hsr", "techIds": ["e3_dtrain", "e3_grid"], "techLabel": "现代高铁 · 350km/h 动车组", "roleId": "r37_pilot", "footprint": [28.4, 3.8], "dynamicHooks": ["fuxing/pantograph", "fuxing/bogies"], "desc": "现代铁路全面升级：多级流线飞龙车头、中国红飘带涂装、黑色齐平连续车窗带、转向架裙板与独立DSA380受电弓子节点。", "builder": build_mod_hsr_fuxing_trainset},
    {"id": "mod_hsr_viaduct_module", "name": "无砟轨道高铁高架桥与接触网", "en": "CRTS III Ballastless HSR Viaduct & Catenary", "category": "mod_hsr", "techIds": ["e3_dtrain", "e3_asphalt"], "techLabel": "现代高铁 · 无砟高架与声屏障", "roleId": "r29_road_tbm", "footprint": [16.0, 13.2], "dynamicHooks": ["hsr_viaduct/catenary_wires"], "desc": "花瓶式混凝土双线桥墩、预应力箱梁、CRTS III型无砟轨道板、半透明弧形蓝色声屏障及25kV电气化接触网腕臂与承力索。", "builder": build_mod_hsr_viaduct_module},
    {"id": "mod_hsr_terminal_station", "name": "大跨度钢结构玻璃穹顶高铁站", "en": "Wave-Wing Steel & Glass Dome HSR Terminal", "category": "mod_hsr", "techIds": ["e3_dtrain", "e3_grid"], "techLabel": "现代高铁 · 旗舰综合枢纽站", "roleId": "r37_pilot", "footprint": [43.6, 29.6], "dynamicHooks": ["hsr_station/signage"], "desc": "三波浪大跨度树状Y型钢柱+菱形天窗玻璃穹顶，二层8.5m高架双岛四线无砟站台无缝衔接高架桥走廊，底层通透玻璃候车厅。", "builder": build_mod_hsr_terminal_station},

    # --- 13 Modern Era 3 Military & Wargame Core Units & Facilities ---
    {"id": "mil_e3_mbt_tank", "name": "99A / M1A2 第三代主战坦克", "en": "3rd-Gen Main Battle Tank (99A / M1A2)", "category": "mod_military", "techIds": ["e3_tank", "e3_steel_alloy"], "techLabel": "陆军兵推 · 主战坦克", "roleId": "r33_soldier", "footprint": [3.8, 9.8], "dynamicHooks": ["mbt/turret", "mbt/main_gun", "mbt/tracks"], "desc": "七对负重轮+诱导轮/主动轮履带、披挂楔形ERA反应装甲首上与炮塔、车长周视镜/炮长热像仪、烟幕弹、高射机枪与抽气装置125mm滑膛炮。", "builder": build_mil_e3_mbt_tank},
    {"id": "mil_e3_sph_artillery", "name": "155mm 52倍径自行榴弹炮", "en": "155mm/L52 Self-Propelled Howitzer", "category": "mod_military", "techIds": ["e3_artillery", "e3_tnt"], "techLabel": "陆军兵推 · 远程重装火炮", "roleId": "r33_soldier", "footprint": [4.0, 11.4], "dynamicHooks": ["sph/turret", "sph/howitzer_gun"], "desc": "六轮履带式底盘配车尾液压驻锄与行军固定器，后置全自动大容积炮塔、初速多普勒雷达与三室开槽制退器52倍径155mm加榴炮管。", "builder": build_mil_e3_sph_artillery},
    {"id": "mil_e3_ifv_apc", "name": "8×8 轮式步兵战车 / 装甲车", "en": "8x8 Wheeled Infantry Fighting Vehicle", "category": "mod_military", "techIds": ["e3_tank", "e3_rubber"], "techLabel": "陆军兵推 · 轮式装甲突击", "roleId": "r33_soldier", "footprint": [3.1, 7.8], "dynamicHooks": ["ifv/turret", "ifv/wheels"], "desc": "八轮越野防弹轮胎、防雷V型底盘、车首防浪板、侧挂陶瓷附加装甲、车尾喷水推进器与30mm机炮+双联反坦克导弹无人炮塔。", "builder": build_mil_e3_ifv_apc},
    {"id": "mil_e3_sam_launcher", "name": "远程防空导弹发射车 (TELAR)", "en": "HQ-9 / S-400 Long-Range SAM Launcher", "category": "mod_military", "techIds": ["e3_missile", "e3_radar"], "techLabel": "防空兵推 · 战略防空导弹", "roleId": "r33_soldier", "footprint": [4.2, 12.2], "dynamicHooks": ["sam/erector_tubes", "sam/engagement_radar"], "desc": "重型8×8双驾驶室越野导弹底盘、四支展开液压支腿、桅杆火控相控阵雷达与78°起竖的四联装加强筋冷发射防空导弹筒。", "builder": build_mil_e3_sam_launcher},
    {"id": "mil_e3_ammo_parts_pallet", "name": "军工弹药箱与重炮弹备件组", "en": "Military Ordnance, 155mm Shells & Missile Skid", "category": "mod_military", "techIds": ["e3_tnt", "e3_artillery"], "techLabel": "军工物流 · 弹药与备件", "roleId": "r33_soldier", "footprint": [2.8, 2.4], "dynamicHooks": ["mil_ammo/missile"], "desc": "叉车钢托盘装载双层军绿黄标弹药箱、6枚黄铜药筒+紫铜弹带155mm榴弹立架与带镀金导引头战术导弹。", "builder": build_mil_e3_ammo_parts_pallet},
    {"id": "mil_e3_stealth_fighter", "name": "第五代隐身喷气战斗机", "en": "5th-Gen Stealth Jet Fighter (J-20 / F-35)", "category": "mod_military", "techIds": ["e3_jet", "e3_radar"], "techLabel": "空军兵推 · 制空隐身战机", "roleId": "r37_pilot", "footprint": [11.5, 16.5], "dynamicHooks": ["fighter/landing_gear", "fighter/weapons"], "desc": "菱形棱线隐身机头、ITO镀金水滴座舱盖、机腹EOTS光电窗、DSI鼓包进气道、鸭翼+切尖三角翼、外倾双垂尾、锯齿加力尾喷口与腹部弹舱。", "builder": build_mil_e3_stealth_fighter},
    {"id": "mil_e3_attack_heli", "name": "长弓重型武装直升机", "en": "Tandem-Cockpit Attack Helicopter (WZ-10 / AH-64D)", "category": "mod_military", "techIds": ["e3_heli", "e3_missile"], "techLabel": "陆航兵推 · 反坦武装直升机", "roleId": "r37_pilot", "footprint": [12.0, 13.8], "dynamicHooks": ["heli/main_rotor", "heli/tail_rotor", "heli/chin_gun"], "desc": "阶梯串列防弹平板玻璃座舱、机鼻光电球+23/30mm链炮、红外抑制尾喷口、短翼火箭巢+四联反坦克导弹及顶置长弓毫米波雷达四叶主旋翼。", "builder": build_mil_e3_attack_heli},
    {"id": "mil_e3_transport_aircraft", "name": "四发大型战略军用运输机", "en": "4-Turbofan Heavy Military Airlifter (Y-20 / C-17)", "category": "mod_military", "techIds": ["e3_airliner", "e3_jet"], "techLabel": "空军兵推 · 战略空投运输机", "roleId": "r37_pilot", "footprint": [24.2, 23.0], "dynamicHooks": ["airlifter/cargo_ramp", "airlifter/engines"], "desc": "宽体增压货舱机身、多轮整流罩主起落架、高置超临界后掠机翼配翼梢小翼、四台大涵道比涡扇发动机、高耸T型尾翼与开启式尾跳板。", "builder": build_mil_e3_transport_aircraft},
    {"id": "mil_e3_aegis_destroyer", "name": "万吨级宙斯盾导弹驱逐舰", "en": "Type 055 / Burke III Stealth Guided-Missile Destroyer", "category": "mod_military", "techIds": ["e3_carrier", "e3_radar", "e3_missile"], "techLabel": "海军兵推 · 区域防空大驱", "roleId": "r36_captain", "footprint": [5.2, 34.0], "dynamicHooks": ["destroyer/main_gun", "destroyer/integrated_mast"], "desc": "球鼻艏防污红水线船体、130mm隐身舰炮、前后共112单元齐平垂发VLS阵列、1130近防炮、一体化四面双波段相控阵隐身桅杆与舰尾直升机甲板。", "builder": build_mil_e3_aegis_destroyer},
    {"id": "mil_e3_aircraft_carrier", "name": "现代电磁弹射航空母舰", "en": "Type 003 Fujian / Ford EMALS Aircraft Carrier", "category": "mod_military", "techIds": ["e3_carrier", "e3_nuclear", "e3_jet"], "techLabel": "海军兵推 · 远洋航母打击群", "roleId": "r36_captain", "footprint": [15.4, 48.0], "dynamicHooks": ["carrier/radar_mast", "carrier/elevators", "carrier/air_wing"], "desc": "48m微缩旗舰：斜角降落跑道与四道拦阻索、三条EMALS电磁弹射轨道与偏流板、右舷双升降机、四面相控阵隐身舰岛及4架折叠翼隐身舰载机+预警机。", "builder": build_mil_e3_aircraft_carrier},
    {"id": "mil_e3_arsenal_plant", "name": "现代重型兵工厂与总装车间", "en": "Modern Heavy Defense Arsenal & Tank Plant", "category": "mod_military", "techIds": ["e3_tank", "e3_artillery", "e3_conveyor"], "techLabel": "军工设施 · 陆战重装总装", "roleId": "r28_assembler", "footprint": [27.6, 19.6], "dynamicHooks": ["arsenal/ports", "arsenal/test_gantry"], "desc": "锯齿采光防爆总装车间、双装甲卷帘出厂大门、门外龙门吊装中的主战坦克车体/炮塔工装台、弹道试射隧道及钢材/TNT双传送带接口。", "builder": build_mil_e3_arsenal_plant},
    {"id": "mil_e3_military_airbase", "name": "军用机场硬化机堡与空管塔", "en": "Military Airbase Hardened Shelter & Radar ATC", "category": "mod_military", "techIds": ["e3_jet", "e3_radar", "e3_asphalt"], "techLabel": "军工设施 · 空军战备机场", "roleId": "r37_pilot", "footprint": [33.6, 23.6], "dynamicHooks": ["airbase/asr_radar", "airbase/blast_doors"], "desc": "钢筋混凝土拱形防爆机堡（双开厚重防爆钢门与尾喷导流槽）、带琴键标线与助航灯战术跑道、军用油库及带旋转空管雷达的控制塔台。", "builder": build_mil_e3_military_airbase},
    {"id": "mil_e3_missile_radar_site", "name": "洲际导弹发射井与战略相控阵雷达", "en": "ICBM Silo & PAVE PAWS Phased-Array Radar Site", "category": "mod_military", "techIds": ["e3_missile", "e3_radar", "e3_nuclear"], "techLabel": "军工设施 · 战略威慑与预警", "roleId": "r33_soldier", "footprint": [25.6, 21.6], "dynamicHooks": ["missile_radar/blast_door", "missile_radar/icbm_missile"], "desc": "半滑开80吨八角形防爆井盖露出井内多级洲际导弹弹头与四座避雷塔，旁立双巨型圆阵面金字塔式PAVE PAWS远程战略预警相控阵雷达。", "builder": build_mil_e3_missile_radar_site},
]

ERA2_WARGAME_BACKFILL_SPECS = [
    {"id": "mil_e2_field_artillery", "name": "克虏伯后膛线膛野战炮与前车", "en": "Victorian Krupp Rifled Field Cannon & Limber", "category": "military", "techIds": ["e2_breech", "e2_smokeless"], "techLabel": "工业兵推 · 近代线膛火炮", "roleId": "r19_machinist", "footprint": [3.4, 7.4], "dynamicHooks": ["e2_cannon/barrel", "e2_cannon/wheels"], "desc": "补齐工业时代陆战兵推：铁箍木辐大炮轮、铆接钢制架尾与防盾、黄铜箍环克虏伯后膛线膛炮管及双轮弹药前车与黄铜炮弹。", "builder": build_mil_e2_field_artillery},
    {"id": "mil_e2_ironclad_battleship", "name": "维多利亚蒸汽铁甲战列舰", "en": "Victorian Pre-Dreadnought Steam Ironclad", "category": "military", "techIds": ["e2_ironclad", "e2_turbine"], "techLabel": "工业兵推 · 蒸汽铁甲主力舰", "roleId": "r21_captain", "footprint": [5.4, 28.0], "dynamicHooks": ["e2_ironclad/fore_turret", "e2_ironclad/aft_turret"], "desc": "补齐工业时代海战兵推：水下青铜撞角红底内倾黑铁装甲舰体、柚木甲板、前后双联重炮露炮塔、两侧廓装副炮、双高耸黄黑蒸汽烟囱与战斗桅楼。", "builder": build_mil_e2_ironclad_battleship},
]
