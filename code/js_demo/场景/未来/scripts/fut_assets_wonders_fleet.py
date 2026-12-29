# -*- coding: utf-8 -*-
"""
fut_assets_wonders_fleet.py — 5 Era 4 Ultimate Megastructure Wonders & 7 Era 4 Interstellar/Surface Wargame Units
Benchmarks:
  - Dyson Sphere Program / Anno 2205 / IXION / Stellaris / X4: Foundations / NASA IXS Enterprise
  - Three-Body Problem / data_era4_space.js `e4_droplet` (Neutron-Sheath Mirror-Chrome Teardrop Shuttle!)
"""
import math
from sculta_fut_kit import FutureBuilder, f


# ==============================================================================
# PART 1 — 5 ERA 4 ULTIMATE MEGASTRUCTURE WONDERS
# ==============================================================================

def build_won_e4_space_elevator():
    """Equatorial Space Elevator Base Fortress, 116m Braided CNT Tether & Orbital Climber Pod (e4_space_elevator, ~44m x 44m x 116m)."""
    b = FutureBuilder("elevator", "Era 4 Equatorial Space Elevator Anchor Base, CNT Tether & Climber Pod (e4_space_elevator, ~44m x 44m x 116m)")
    b.hex_pad(22.4, 0.55, glow_mat="em_cyan")

    # Massive Hexagonal Counter-Tension Anchor Fortress + 6 Sweeping Titanium Buttress Legs!
    b.cyl(13.8, 6.2, x=0, y=0, z0=0.55, segs=12, mat="carbon_frame", grp="anchor_base")
    b.pipe(14.4, 12.6, 4.2, x=0, y=0, z0=1.35, segs=12, mat="ti_white", grp="anchor_base")
    b.pipe(12.6, 8.8, 3.6, x=0, y=0, z0=6.75, segs=12, mat="ti_pearl", grp="anchor_base")
    b.pipe(14.6, 14.1, 0.35, x=0, y=0, z0=3.45, segs=12, mat="em_cyan", grp="anchor_base")
    for k in range(6):
        ang = k * (math.pi / 3.0)
        ux, uy = math.cos(ang), math.sin(ang)
        b.tube([(ux * 20.2, uy * 20.2, 0.55), (ux * 13.5, uy * 13.5, 9.5), (ux * 6.4, uy * 6.4, 24.5)],
               r=0.92, mat="ti_white", grp="buttresses")
        b.tube([(ux * 18.6, uy * 18.6, 0.55), (ux * 7.5, uy * 7.5, 18.5)], r=0.45, mat="armor_slate", grp="buttresses")
        # 3 Maglev Cargo Loading Ports + 3 Fusion Power Plasma Sockets around the hexagonal anchor!
        if k % 2 == 0:
            b.box(3.8, 4.2, 3.4, x=ux * 15.2, y=uy * 15.2, z0=0.55, mat="ti_white", grp="loading_bays", rot=(0, 0, math.degrees(ang)))
        else:
            b.radiator_fin_bank(ux * 15.6, uy * 15.6, 0.65, count=6, spacing=0.52, fin_w=2.4, fin_h=4.4,
                                axis=("x" if k in (1, 5) else "y"), grp="radiators")

    # Triple Electromagnetic Power-Beaming Ring Collars (Z = 14m, 22m, 30m) focusing energy up the tether!
    for rz, rr in [(14.0, 8.6), (22.0, 6.8), (30.0, 5.2)]:
        b.pipe(rr, rr - 1.25, 1.35, x=0, y=0, z0=rz, segs=18, mat="ti_white", grp="focus_rings")
        b.pipe(rr + 0.14, rr - 0.12, 0.28, x=0, y=0, z0=rz + 0.55, segs=18, mat="em_cyan", grp="focus_rings")

    # SOARING 116m BRAIDED CARBON-NANOTUBE (CNT) RIBBON TETHER + 3 LASER GUIDE RAILS!
    b.cyl(1.15, 114.5, x=0, y=0, z0=1.5, segs=16, mat="carbon_frame", grp="cnt_tether")
    for k in range(3):
        ang = k * (2.0 * math.pi / 3.0)
        ux, uy = math.cos(ang), math.sin(ang)
        b.cyl(0.28, 114.0, x=ux * 1.65, y=uy * 1.65, z0=2.0, segs=10, mat="ti_pearl", grp="cnt_tether")
        b.cyl(0.09, 113.5, x=ux * 1.32, y=uy * 1.32, z0=2.2, segs=8, mat="em_cyan", grp="laser_beams")
    # Helical CNT tension-braid bands up to 114m
    for hz in range(12, 112, 10):
        b.pipe(1.92, 1.52, 0.45, x=0, y=0, z0=hz, segs=12, mat="armor_slate", grp="cnt_tether")

    # INDEPENDENT DYNAMIC SUBNODE: `elevator/climber_pod` (Double-Deck Hexagonal Orbital Climber Car gripping the tether at Z=54m!)
    cz = 54.0
    b.pipe(4.65, 2.05, 8.4, x=0, y=0, z0=cz, segs=12, mat="ti_white", grp="climber_pod")
    b.pipe(4.75, 2.00, 1.8, x=0, y=0, z0=cz + 3.3, segs=12, mat="dome_glass", grp="climber_pod")
    b.pipe(4.85, 4.45, 0.36, x=0, y=0, z0=cz + 0.4, segs=12, mat="em_amber", grp="climber_pod")
    b.pipe(4.85, 4.45, 0.36, x=0, y=0, z0=cz + 7.6, segs=12, mat="em_cyan", grp="climber_pod")
    for k in range(6):
        ang = k * (math.pi / 3.0)
        b.box(1.1, 1.4, 9.2, x=math.cos(ang) * 4.4, y=math.sin(ang) * 4.4, z0=cz - 0.4,
              mat="armor_slate", grp="climber_pod", rot=(0, 0, math.degrees(ang)))
    return b.build()


def build_won_e4_dyson_hub():
    """Dyson Sphere Ray-Receiver & Artificial Star Icosahedral Dyson Shell Hub (e4_dyson_sphere / DSP Artificial Star + Ray Receiver, ~42m x 42m x 34m)."""
    b = FutureBuilder("dyson_hub", "Era 4 Dyson Sphere Energy Receiver & Miniature Star Dyson Shell Wonder (e4_dyson_sphere, ~42m x 42m x 34m)")
    b.hex_pad(21.4, 0.48, glow_mat="em_amber")

    # 8 Parabolic Golden-Quantum Collector Petals arranged radially around the Magnetic Stellar Pedestal!
    b.cyl(10.5, 4.4, x=0, y=0, z0=0.48, segs=16, mat="carbon_frame", grp="pedestal")
    b.pipe(11.0, 9.8, 2.2, x=0, y=0, z0=1.45, segs=16, mat="ti_white", grp="pedestal")
    for k in range(8):
        ang = k * (math.pi * 0.25)
        ux, uy = math.cos(ang), math.sin(ang)
        deg = math.degrees(ang) + 90
        # Angled collector dish petal + quantum solar foil lining + support hydraulic strut!
        b.box(4.8, 7.6, 0.42, x=ux * 14.6, y=uy * 14.6, z0=3.4, mat="ti_white", grp="collector_petals", rot=(24, 0, deg))
        b.box(4.2, 6.8, 0.16, x=ux * 14.4, y=uy * 14.4, z0=3.75, mat="cryo_gold", grp="collector_petals", rot=(24, 0, deg))
        b.tube([(ux * 10.2, uy * 10.2, 1.2), (ux * 15.6, uy * 15.6, 3.8)], r=0.38, mat="armor_slate", grp="collector_petals")
        # 4 Tall Magnetic Confinement Arches curving inward around the Artificial Star (on even indices)!
        if k % 2 == 0:
            b.tube([(ux * 10.4, uy * 10.4, 4.8), (ux * 12.2, uy * 12.2, 18.5), (ux * 5.8, uy * 5.8, 30.8)],
                   r=0.62, mat="ti_white", grp="confinement_arches")
            b.tube([(ux * 9.8, uy * 9.8, 5.2), (ux * 11.4, uy * 11.4, 18.5), (ux * 5.2, uy * 5.2, 30.2)],
                   r=0.18, mat="em_cyan", grp="confinement_arches")

    # BLAZING MINIATURE ARTIFICIAL STAR + INDEPENDENT `dyson_hub/dyson_shell` GEODESIC DYSON FRAME & SOLAR SAILS (Z = 18.5m)!
    sz = 18.5
    b.sphere(3.6, x=0, y=0, z=sz, segs=22, rings=16, mat="pl_qgp", grp="star_core")
    b.torus_ring(5.2, 0.18, x=0, y=0, z=sz, segs=24, plane="xy", mat="em_amber", grp="star_core", tilt_x=18, tilt_y=-12)
    # Multi-Ring Geodesic Golden & Carbon Dyson Sphere Megastructure Shell encircling the star (`R = 8.4m`)!
    R_d = 8.4
    b.torus_ring(R_d, 0.34, x=0, y=0, z=sz, segs=24, plane="xy", mat="cryo_gold", grp="dyson_shell")
    b.torus_ring(R_d, 0.30, x=0, y=0, z=sz, segs=24, plane="xz", mat="carbon_frame", grp="dyson_shell", tilt_y=25)
    b.torus_ring(R_d, 0.30, x=0, y=0, z=sz, segs=24, plane="yz", mat="carbon_frame", grp="dyson_shell", tilt_x=-25)
    b.torus_ring(R_d * 0.96, 0.24, x=0, y=0, z=sz, segs=24, plane="xy", mat="cryo_gold", grp="dyson_shell", tilt_x=52)
    b.torus_ring(R_d * 0.96, 0.24, x=0, y=0, z=sz, segs=24, plane="xy", mat="cryo_gold", grp="dyson_shell", tilt_x=-52)
    # Hexagonal Quantum Solar-Sail Panels partially populating the Dyson Frame!
    for k in range(8):
        ang = k * math.pi * 0.25 + 0.2
        phi = 0.35 if k % 2 == 0 else -0.35
        px = math.cos(ang) * math.cos(phi) * (R_d - 0.15)
        py = math.sin(ang) * math.cos(phi) * (R_d - 0.15)
        pz = sz + math.sin(phi) * (R_d - 0.15)
        b.cyl(1.85, 0.12, x=px, y=py, z0=pz, segs=6, mat="solar_quantum", grp="dyson_shell",
              rot=(-math.degrees(phi) + 90, 0, math.degrees(ang) + 90))
    # Top Energy-Focus Crown Ring at Z=31.2m
    b.pipe(5.8, 4.2, 0.95, x=0, y=0, z0=30.8, segs=16, mat="ti_white", grp="crown")
    b.pipe(5.9, 5.5, 0.24, x=0, y=0, z0=31.2, segs=16, mat="em_amber", grp="crown")
    return b.build()


def build_won_e4_laplace_nexus():
    """Laplace Planetary Supercomputer & Traversable Information Wormhole Nexus (e4_info_wormhole / e4_silicon_life, ~38m x 38m x 33m)."""
    b = FutureBuilder("laplace", "Era 4 Laplace Planetary Quantum Brain & Information Wormhole Nexus (e4_info_wormhole, ~38m x 38m x 33m)")
    b.hex_pad(19.4, 0.46, glow_mat="em_violet")

    # Cryogenic Liquid-Helium Supercomputing Moat Basin + 8 Inward-Cantilevered Obsidian & Gold-Circuit Quantum Monoliths!
    b.pipe(15.2, 13.8, 1.45, x=0, y=0, z0=0.46, segs=16, mat="ti_white", grp="moat")
    b.cyl(13.8, 0.25, x=0, y=0, z0=0.55, segs=24, mat="dome_glass", grp="moat")
    b.cyl(6.2, 4.8, x=0, y=0, z0=0.46, segs=16, mat="carbon_frame", grp="core_pedestal")
    for k in range(8):
        ang = k * (math.pi * 0.25)
        ux, uy = math.cos(ang), math.sin(ang)
        deg = math.degrees(ang) + 90
        # Towering 29m Inward-Tilted Quantum Server Blade Monolith (Titanium outer spine + Dark Carbon inner matrix + Gold circuit buses!)
        b.tube([(ux * 14.2, uy * 14.2, 0.8), (ux * 8.2, uy * 8.2, 29.5)], r=1.05, mat="ti_white", grp="monoliths")
        b.tube([(ux * 12.8, uy * 12.8, 1.2), (ux * 7.0, uy * 7.0, 28.5)], r=0.82, mat="carbon_frame", grp="monoliths")
        b.tube([(ux * 11.9, uy * 11.9, 2.0), (ux * 6.3, uy * 6.3, 27.6)], r=0.16, mat=("cryo_gold" if k % 2 == 0 else "em_cyan"), grp="monoliths")
        # Radial cryogenic data-bridge linking pedestal to monolith
        b.box(1.4, 8.2, 0.85, x=ux * 10.0, y=uy * 10.0, z0=1.2, mat="ti_pearl", grp="bridges", rot=(0, 0, deg))

    # SUSPENDED LAPLACE QUANTUM BRAIN + INDEPENDENT `laplace/wormhole_rings` TRAVERSABLE INFORMATION WORMHOLE (Z = 16.5m)!
    wz = 16.5
    b.sphere(2.85, x=0, y=0, z=wz, segs=20, rings=14, mat="em_violet", grp="wormhole_rings")
    b.sphere(3.55, x=0, y=0, z=wz, segs=18, rings=12, mat="cryo_glass", grp="wormhole_rings")
    b.torus_ring(5.2, 0.32, x=0, y=0, z=wz, segs=28, plane="xy", mat="cryo_gold", grp="wormhole_rings", tilt_x=15)
    b.torus_ring(6.3, 0.26, x=0, y=0, z=wz, segs=28, plane="xz", mat="ti_white", grp="wormhole_rings", tilt_y=28)
    b.torus_ring(6.3, 0.14, x=0, y=0, z=wz, segs=28, plane="xz", mat="em_cyan", grp="wormhole_rings", tilt_y=28)
    b.torus_ring(7.2, 0.22, x=0, y=0, z=wz, segs=28, plane="yz", mat="armor_slate", grp="wormhole_rings", tilt_x=-24)
    # Upper Halo Crown linking the 8 monolith tips at Z=29.2m!
    b.torus_ring(7.8, 0.45, x=0, y=0, z=29.2, segs=24, plane="xy", mat="ti_white", grp="crown")
    b.torus_ring(7.8, 0.16, x=0, y=0, z=29.7, segs=24, plane="xy", mat="em_violet", grp="crown")
    return b.build()


def build_won_e4_equatorial_eden_ring():
    """Equatorial Orbital Ring & Project Eden Planetary Megastructure Monument (e4_eden / IXION / Stellaris Ringworld, ~44m x 44m x 27m)."""
    b = FutureBuilder("eden_ring", "Era 4 Equatorial Orbital Ringworld & Project Eden Biosphere Megastructure (e4_eden, ~44m x 44m x 27m)")
    b.hex_pad(22.2, 0.48, glow_mat="em_emerald")

    # Grand Circular Eden Observatory Amphitheater + 4 Curved Titanium Cradle Pylons supporting the Orbital Ring!
    b.pipe(18.6, 16.4, 2.2, x=0, y=0, z0=0.48, segs=24, mat="ti_white", grp="observatory")
    b.pipe(16.4, 15.8, 0.35, x=0, y=0, z0=2.55, segs=24, mat="dome_glass", grp="observatory")
    b.cyl(15.8, 0.22, x=0, y=0, z0=0.48, segs=24, mat="water_eden", grp="reflecting_pool")
    b.cyl(5.2, 2.4, x=0, y=0, z0=0.48, segs=16, mat="carbon_frame", grp="central_projector")
    b.pipe(5.4, 4.9, 0.32, x=0, y=0, z0=2.65, segs=16, mat="em_cyan", grp="central_projector")
    for k in range(4):
        ang = k * math.pi * 0.5 + math.pi * 0.25
        ux, uy = math.cos(ang), math.sin(ang)
        z_ring_pt = 14.5 + (uy * 17.3) * math.sin(math.radians(10.0))
        b.tube([(ux * 19.6, uy * 19.6, 0.48), (ux * 17.3, uy * 17.3, z_ring_pt)], r=0.72, mat="ti_white", grp="cradle_pylons")

    # SUSPENDED TERRAFORMED "EDEN" MINIATURE PLANET (Z = 14.5m, R = 5.4m: Sapphire Oceans + Sculpted Emerald Continents + Polar Caps!)
    pz_c = 14.5
    b.sphere(5.35, x=0, y=0, z=pz_c, segs=24, rings=16, mat="water_eden", grp="eden_planet")
    # Emerald Terraformed Continents & Polar Ice Caps
    b.sphere(5.44, x=1.2, y=-1.4, z=pz_c + 0.8, segs=14, rings=10, scale=(0.82, 0.78, 0.65), mat="bio_turf", grp="eden_planet")
    b.sphere(5.44, x=-1.6, y=1.3, z=pz_c - 0.5, segs=14, rings=10, scale=(0.74, 0.84, 0.68), mat="bio_canopy", grp="eden_planet")
    b.sphere(5.42, x=0, y=0, z=pz_c + 4.2, segs=14, rings=8, scale=(0.56, 0.56, 0.26), mat="ti_white", grp="eden_planet")
    b.sphere(5.42, x=0, y=0, z=pz_c - 4.2, segs=14, rings=8, scale=(0.56, 0.56, 0.26), mat="ti_white", grp="eden_planet")

    # INDEPENDENT DYNAMIC SUBNODE: `eden_ring/orbital_ring` (34m-Diameter Equatorial Ringworld Habitat with Inward Biome Segments & 6 Space-Elevator Spokes!)
    R_ring = 16.8
    # Outer titanium structural hull + inner emerald biosphere terrain band + twin atmospheric retention walls!
    b.torus_ring(R_ring + 0.55, 0.68, x=0, y=0, z=pz_c, segs=32, plane="xy", mat="ti_white", grp="orbital_ring", tilt_x=10)
    b.torus_ring(R_ring - 0.25, 0.52, x=0, y=0, z=pz_c, segs=32, plane="xy", mat="bio_turf", grp="orbital_ring", tilt_x=10)
    b.torus_ring(R_ring - 0.45, 0.16, x=0, y=0, z=pz_c + 0.58, segs=32, plane="xy", mat="em_cyan", grp="orbital_ring", tilt_x=10)
    # 6 Equatorial Space-Elevator Tether Spokes connecting the Terraformed Planet directly to the Orbital Ringworld!
    tilt_r = math.radians(10.0)
    ct, st = math.cos(tilt_r), math.sin(tilt_r)
    for k in range(6):
        ang = k * (math.pi / 3.0)
        ca, sa = math.cos(ang), math.sin(ang)
        p_in = (ca * 5.2, sa * 5.2 * ct, pz_c + sa * 5.2 * st)
        p_out = (ca * (R_ring + 0.5), sa * (R_ring + 0.5) * ct, pz_c + sa * (R_ring + 0.5) * st)
        b.tube([p_in, p_out], r=0.14, mat="ti_pearl", grp="orbital_ring")
        # Orbital dock station node on exterior of Ringworld
        b.sphere(1.05, x=p_out[0], y=p_out[1], z=p_out[2], segs=10, rings=8, mat="armor_slate", grp="orbital_ring")
    return b.build()


def build_won_e4_l1_magnetic_shield():
    """L1 Lagrange Planetary Magnetic Shield Dipole Generator Megastructure (e4_l1_shield, ~40m x 40m x 31m)."""
    b = FutureBuilder("l1_shield", "Era 4 L1 Lagrange Planetary Magnetic Dipole Shield Megastructure (e4_l1_shield, ~40m x 40m x 31m)")
    b.hex_pad(20.2, 0.46, glow_mat="em_cyan")

    # Heavy Cruciform Superconducting Capacitor Base + 4 Deployed Quantum Solar & Graphene Radiator Wings!
    b.cyl(8.6, 4.6, x=0, y=0, z0=0.46, segs=16, mat="carbon_frame", grp="base")
    b.pipe(9.0, 8.0, 2.4, x=0, y=0, z0=1.45, segs=16, mat="ti_white", grp="base")
    for k in range(4):
        ang = k * math.pi * 0.5
        ux, uy = math.cos(ang), math.sin(ang)
        deg = math.degrees(ang)
        # Extended 10m quantum solar & radiator wing along +/-X and +/-Y
        b.box(8.8, 3.6, 0.28, x=ux * 14.2, y=uy * 14.2, z0=2.8, mat="solar_quantum", grp="solar_wings", rot=(0, 0, deg))
        b.box(9.2, 0.36, 0.42, x=ux * 14.2, y=uy * 14.2, z0=2.7, mat="ti_white", grp="solar_wings", rot=(0, 0, deg))
        # Twin Diagonal Gimbal Support Pylons rising to Z=17.5m on the diagonal axes
        ang_d = ang + math.pi * 0.25
        dx, dy = math.cos(ang_d), math.sin(ang_d)
        b.tube([(dx * 11.8, dy * 11.8, 0.46), (dx * 13.4, dy * 13.4, 17.5)], r=0.65, mat="ti_white", grp="pylons")
        b.sphere(1.05, x=dx * 13.4, y=dy * 13.4, z=17.5, segs=12, rings=8, mat="supercond_cu", grp="pylons")

    # INDEPENDENT DYNAMIC SUBNODE: `l1_shield/gyro_rings` (3 Nested Orthogonal Superconducting Dipole Rings + Cyan Magnetosphere Core at Z=17.5m!)
    gz = 17.5
    b.sphere(2.9, x=0, y=0, z=gz, segs=20, rings=14, mat="em_cyan", grp="gyro_rings")
    # Vertical Polar Magnetic Flux Spire passing through dipole core
    b.tube([(0, 0, 5.0), (0, 0, 30.5)], r=0.45, mat="supercond_cu", grp="gyro_rings")
    b.sphere(0.85, x=0, y=0, z=30.8, segs=12, rings=10, mat="em_cyan", grp="gyro_rings")
    # Outer Ring 1 (R=12.2m), Middle Ring 2 (R=9.8m), Inner Ring 3 (R=7.4m)
    b.torus_ring(12.2, 0.62, x=0, y=0, z=gz, segs=32, plane="xy", mat="ti_white", grp="gyro_rings", tilt_x=18, tilt_y=-14)
    b.torus_ring(12.2, 0.22, x=0, y=0, z=gz + 0.55, segs=32, plane="xy", mat="em_cyan", grp="gyro_rings", tilt_x=18, tilt_y=-14)
    b.torus_ring(9.8,  0.52, x=0, y=0, z=gz, segs=28, plane="xz", mat="supercond_cu", grp="gyro_rings", tilt_y=24)
    b.torus_ring(7.4,  0.44, x=0, y=0, z=gz, segs=24, plane="yz", mat="armor_slate", grp="gyro_rings", tilt_x=-28)
    b.torus_ring(7.4,  0.18, x=0, y=0, z=gz, segs=24, plane="yz", mat="em_amber", grp="gyro_rings", tilt_x=-28)
    return b.build()


# ==============================================================================
# PART 2 — 7 ERA 4 SCI-FI MILITARY & INTERSTELLAR WARGAME FLEET UNITS
# ==============================================================================

def build_mil_e4_hover_railgun_tank():
    """Era 4 Heavy Anti-Gravity Hover Dual-Railgun Battle Tank (~4.8m x 10.8m x 3.5m, hovering 0.42m above ground!)."""
    b = FutureBuilder("hover_tank", "Era 4 Heavy Anti-Gravity Hover Dual-Railgun Main Battle Tank (~4.8m x 10.8m x 3.5m)")
    # Subtle Dark Ground Shadow/Gravitic Footprint Pad + 4 Articulated Vector-Gravitation Hover Thruster Pods (floating at Z >= 0.42m!)
    b.cyl(2.2, 0.04, x=0, y=0.2, z0=0, segs=16, mat="base_dark", grp="grav_shadow")
    zh = 0.48  # genuine 0.48m contactless anti-gravity hover clearance!
    for sx, sgn_x in [(-1.95, -1), (1.95, 1)]:
        for sy, sgn_y in [(-2.25, -1), (2.55, 1)]:
            # Heavy Outrigger Hydraulic Strut + Tilted Armored Grav-Pod + Glowing Cyan Anti-Gravity Repulsor Ring underneath!
            b.tube([(sx * 0.58, sy * 0.88, zh + 0.65), (sx, sy, zh + 0.36)], r=0.22, mat="mech_dark", grp="hover_pods")
            b.cyl(0.96, 0.48, x=sx, y=sy, z0=zh + 0.08, segs=14, mat="armor_slate", grp="hover_pods")
            b.pipe(1.04, 0.82, 0.26, x=sx, y=sy, z0=zh + 0.20, segs=14, mat="ti_white", grp="hover_pods")
            b.pipe(0.86, 0.38, 0.10, x=sx, y=sy, z0=zh, segs=14, mat="em_cyan", grp="hover_pods")

    # Faceted Streamlined Titanium-White & Carbon-Slate Hover Hull (-Y front = -3.8m -> +3.8m)
    b.box(2.75, 6.8, 0.86, x=0, y=0.2, z0=zh + 0.35, mat="carbon_frame", grp="hull")
    b.box(3.15, 6.2, 0.68, x=0, y=0.25, z0=zh + 0.68, mat="ti_white", grp="hull")
    # Split Sloped Composite Bow Beak (-Y) with Cyan Sensor Visor + Rear Graphene Fusion Radiator Louvers (+Y)!
    for sx in (-0.85, 0.85):
        b.box(1.28, 1.95, 0.52, x=sx, y=-3.05, z0=zh + 0.58, mat="ti_white", grp="hull", rot=(18, 0, (-10 if sx < 0 else 10)))
    b.box(1.45, 0.12, 0.16, x=0, y=-3.82, z0=zh + 0.82, mat="em_cyan", grp="hull")
    b.radiator_fin_bank(0, 3.55, zh + 0.58, count=6, spacing=0.40, fin_w=0.95, fin_h=0.72, axis="x", grp="hull")

    # INDEPENDENT DYNAMIC SUBNODE 1: `hover_tank/turret` (Low-Profile Angular Sci-Fi Railgun Turret, APS Laser Dome & Missile Pod!)
    ty_t, tz_t = 0.25, zh + 1.36
    b.cyl(1.42, 0.20, x=0, y=ty_t, z0=tz_t, segs=18, mat="mech_dark", grp="turret")
    b.box(2.95, 3.85, 0.78, x=0, y=ty_t + 0.35, z0=tz_t + 0.15, mat="ti_white", grp="turret")
    b.box(2.45, 1.65, 0.62, x=0, y=ty_t + 2.35, z0=tz_t + 0.24, mat="armor_slate", grp="turret")  # rear super-capacitor bustle!
    for cx_c in (-0.75, 0.0, 0.75):
        b.cyl(0.28, 1.25, x=cx_c, y=ty_t + 2.45, z0=tz_t + 0.88, segs=12, axis="y", mat="supercond_cu", grp="turret")
    # Active-Protection Laser Interceptor Dome + Panoramic Electro-Optic Mast
    b.sphere(0.42, x=0.78, y=ty_t + 0.45, z=tz_t + 1.15, segs=14, rings=10, mat="ti_pearl", grp="turret")
    b.pipe(0.45, 0.38, 0.10, x=0.78, y=ty_t + 0.45, z0=tz_t + 1.12, segs=14, mat="em_amber", grp="turret")

    # INDEPENDENT DYNAMIC SUBNODE 2: `hover_tank/twin_railgun` (Twin Parallel Electromagnetic Hyper-Velocity Railgun Barrels!)
    gz = tz_t + 0.52
    b.box(1.35, 1.15, 0.55, x=0, y=ty_t - 1.75, z0=tz_t + 0.25, mat="mech_dark", grp="twin_railgun")
    for rx in (-0.36, 0.36):
        # Upper & lower titanium accelerator rails + glowing cyan Lorentz plasma channel between them!
        b.box(0.24, 5.45, 0.14, x=rx, y=ty_t - 4.45, z0=gz + 0.10, mat="ti_white", grp="twin_railgun")
        b.box(0.24, 5.45, 0.14, x=rx, y=ty_t - 4.45, z0=gz - 0.12, mat="armor_slate", grp="twin_railgun")
        b.box(0.10, 5.35, 0.10, x=rx, y=ty_t - 4.42, z0=gz - 0.01, mat="em_cyan", grp="twin_railgun")
        for ky in (-2.6, -3.8, -5.0, -6.2):
            b.box(0.32, 0.20, 0.44, x=rx, y=ty_t + ky, z0=gz - 0.16, mat="supercond_cu", grp="twin_railgun")
    return b.build()


def build_mil_e4_orbital_defense_tower():
    """Planetary Surface-to-Orbit Synchrotron Particle-Beam & X-Ray Laser Defense Bastion (~15m x 15m x 21.5m)."""
    b = FutureBuilder("orbital_tower", "Era 4 Planetary Surface-to-Orbit Particle-Beam & Laser Defense Bastion (~15m x 15m x 21.5m)")
    b.hex_pad(8.2, 0.38, glow_mat="em_amber")
    # Armored Hexagonal Capacitor Bastion + 3 Graphene Cooling Fin Banks
    b.cyl(5.8, 5.4, x=0, y=0, z0=0.38, segs=6, mat="armor_slate", grp="bastion")
    b.pipe(6.1, 5.3, 3.2, x=0, y=0, z0=1.35, segs=6, mat="ti_white", grp="bastion")
    for k in range(3):
        ang = k * (2.0 * math.pi / 3.0)
        b.radiator_fin_bank(math.cos(ang) * 6.4, math.sin(ang) * 6.4, 0.55, count=5, spacing=0.45, fin_w=1.8, fin_h=3.6,
                            axis=("y" if k == 0 else "x"), grp="bastion")

    # INDEPENDENT DYNAMIC SUBNODE 1: `orbital_tower/azimuth_mount` (Heavy Revolving Yoke Turret at Z=5.8..11.5m)
    b.cyl(4.4, 1.2, x=0, y=0, z0=5.78, segs=18, mat="carbon_frame", grp="azimuth_mount")
    for sx in (-2.45, 2.45):
        b.box(1.35, 3.8, 5.2, x=sx, y=0.6, z0=6.98, mat="ti_white", grp="azimuth_mount")
        b.cyl(1.15, 1.55, x=sx, y=0.6, z0=10.6, segs=16, axis="x", mat="mech_dark", grp="azimuth_mount")

    # INDEPENDENT DYNAMIC SUBNODE 2: `orbital_tower/particle_cannon` (52° Elevated Heavy Particle-Beam & X-Ray Laser Barrel!)
    elev = math.radians(52.0)
    uy, uz = -math.cos(elev), math.sin(elev)
    p_b = lambda s: (0.0, 2.2 + uy * s, 9.2 + uz * s)
    b.tube([p_b(-1.8), p_b(3.5)], r=1.45, mat="armor_slate", grp="particle_cannon")
    b.tube([p_b(3.2),  p_b(10.8)], r=0.95, mat="ti_white", grp="particle_cannon")
    b.tube([p_b(10.5), p_b(14.8)], r=0.62, mat="alu_precision", grp="particle_cannon")
    for sr in (4.5, 6.8, 9.1, 11.8, 13.8):
        b.tube([p_b(sr - 0.16), p_b(sr + 0.16)], r=(1.22 if sr < 10 else 0.85), mat="supercond_cu", grp="particle_cannon")
    b.tube([p_b(14.6), p_b(15.0)], r=0.44, mat="em_cyan", grp="particle_cannon")
    return b.build()


def build_mil_e4_hypersonic_fighter():
    """Mach-12 Trans-Atmospheric Hypersonic Aerospace Interceptor (~13m span x 18m length, facing -Y)."""
    b = FutureBuilder("hypersonic", "Era 4 Trans-Atmospheric Hypersonic Scramjet/Fusion Spaceplane Fighter (~13m Span x 18m Length)")
    zf = 1.95
    # Magnetic Skid / Wheeled Landing Gear (`hypersonic/gear`)
    b.cyl(0.08, 1.35, x=0, y=-5.2, z0=0.32, segs=8, mat="ti_pearl", grp="gear")
    b.cyl(0.30, 0.22, x=0, y=-5.2, z0=0.30, segs=12, axis="x", mat="carbon_frame", grp="gear")
    for sx in (-1.95, 1.95):
        b.cyl(0.10, 1.35, x=sx, y=1.8, z0=0.38, segs=8, mat="ti_pearl", grp="gear")
        b.cyl(0.38, 0.26, x=sx, y=1.8, z0=0.38, segs=14, axis="x", mat="carbon_frame", grp="gear")

    # Razor-Sharp Hypersonic Waverider Nose & Blended Lifting-Body Spine (-Y = -8.8 -> +7.6)
    b.raw(f'wv_nose = cone(0.76, 0.02, 4.8, segs=12, z0=0) | scale(1.65, 1.0, 0.52) | rot(90, 0, 0) | move(0, -4.2, {f(zf)}) | {b.m("carbon_frame")} | {b.g("fuselage")}')
    b.sphere(1.25, x=0, y=-1.6, z=zf + 0.08, segs=18, rings=10, scale=(1.35, 3.6, 0.52), mat="ti_white", grp="fuselage")
    b.box(2.65, 8.8, 0.72, x=0, y=1.8, z0=zf - 0.34, mat="ti_white", grp="fuselage")
    # Flush Armored Golden Plasma-Shielded Cockpit Visor + Dorsal Spine Energy Strip!
    b.sphere(0.68, x=0, y=-3.4, z=zf + 0.48, segs=16, rings=10, scale=(0.82, 2.4, 0.58), mat="cockpit_visor", grp="cockpit")
    b.box(0.16, 6.8, 0.14, x=0, y=1.8, z0=zf + 0.42, mat="em_cyan", grp="fuselage")
    # Ventral Scramjet Compression Intake Scoop
    b.box(1.95, 4.8, 0.46, x=0, y=0.6, z0=zf - 0.78, mat="carbon_frame", grp="scramjet")

    # Cranked-Arrow Hypersonic Swept Delta Wings (65° sweep!) + Downward-Drooped Waverider Wingtips & Inward V-Tails!
    for sx, sgn in [(-1, -1), (1, 1)]:
        strips = [
            (1.95, 1.4, 1.35, 6.2),
            (2.90, 2.3, 1.30, 5.0),
            (3.80, 3.1, 1.25, 3.8),
            (4.65, 3.8, 1.20, 2.7),
            (5.45, 4.4, 1.05, 1.8),
        ]
        for wx_c, wy_c, ws, wc in strips:
            b.box(ws, wc, 0.12, x=sx * wx_c, y=wy_c, z0=zf, mat="ti_white", grp="wings")
        # Black Carbon-Carbon Thermal Protection Leading Edge from nose chine to wingtip!
        b.tube([(sx * 1.15, -3.2, zf + 0.04), (sx * 5.98, 3.55, zf + 0.04)], r=0.10, mat="carbon_frame", grp="wings")
        # Downward-canted hypersonic compression wingtip fin + cyan/violet strobe!
        b.box(0.10, 1.85, 1.25, x=sx * 6.02, y=4.4, z0=zf - 1.05, mat="armor_slate", grp="wings", rot=(0, sgn * -22, 0))
        # Twin Low-Drag Canted V-Tails
        b.box(0.11, 2.45, 1.65, x=sx * 1.48, y=5.4, z0=zf + 0.25, mat="ti_white", grp="tails", rot=(0, sgn * 32, 0))
        # Underwing Antimatter Tactical Lance Missile
        b.tube([(sx * 3.1, 1.2, zf - 0.24), (sx * 3.1, 4.0, zf - 0.24)], r=0.11, mat="armor_slate", grp="ordnance")
        b.sphere(0.11, x=sx * 3.1, y=1.15, z=zf - 0.24, segs=8, rings=6, scale=(1, 2.2, 1), mat="em_violet", grp="ordnance")

    # Twin Rectangular 2D Thrust-Vectoring Fusion/Scramjet Plasma Exhaust Nozzles (+Y = +6.4..7.5)!
    for sx in (-0.76, 0.76):
        b.box(1.12, 1.35, 0.66, x=sx, y=6.55, z0=zf - 0.30, mat="mech_dark", grp="engines")
        b.box(0.88, 0.14, 0.42, x=sx, y=7.22, z0=zf - 0.18, mat="em_cyan", grp="engines")
    return b.build()


def build_mil_e4_armed_dropship():
    """Quad-Tilt-Fusion Heavy Orbital-to-Surface Armed Assault Dropship (~15m span x 17m length, facing -Y)."""
    b = FutureBuilder("dropship", "Era 4 Orbital-to-Surface Quad-Tilt-Fusion Armed Assault Dropship (~15m Span x 17m Length)")
    zd = 1.65
    # 4 Heavy Shock-Absorbing Assault Landing Struts
    for sx in (-1.85, 1.85):
        for sy in (-3.2, 3.4):
            b.tube([(sx * 0.75, sy, zd), (sx, sy, 0.18)], r=0.11, mat="mech_dark", grp="gear")
            b.box(0.55, 0.75, 0.18, x=sx, y=sy, z0=0.0, mat="carbon_frame", grp="gear")

    # Armored Angular Assault Troop & Hover-IFV Bay Fuselage + Tandems Armored Visor Cockpit (-Y = -7.6) +Chin Rotary Plasma Turret!
    b.box(3.35, 9.6, 2.25, x=0, y=0.6, z0=zd, mat="armor_slate", grp="hull")
    b.box(3.55, 8.2, 1.35, x=0, y=0.6, z0=zd + 0.55, mat="ti_pearl", grp="hull")
    b.box(2.65, 2.8, 1.45, x=0, y=-5.2, z0=zd + 0.15, mat="ti_white", grp="cockpit", rot=(16, 0, 0))
    b.box(2.15, 1.45, 0.58, x=0, y=-5.5, z0=zd + 1.05, mat="cockpit_visor", grp="cockpit", rot=(22, 0, 0))
    # INDEPENDENT `dropship/chin_turret` Rotary Plasma Gatling Gun + Side Micro-Missile Pods!
    b.sphere(0.46, x=0, y=-6.2, z=zd - 0.10, segs=12, rings=8, mat="mech_dark", grp="chin_turret")
    b.tube([(0, -6.4, zd - 0.12), (0, -7.85, zd - 0.18)], r=0.10, mat="alu_precision", grp="chin_turret")
    for sx in (-2.15, 2.15):
        b.box(0.85, 2.4, 0.88, x=sx, y=-1.6, z0=zd + 0.35, mat="armor_slate", grp="ordnance")
        b.box(0.68, 0.10, 0.68, x=sx, y=-2.82, z0=zd + 0.45, mat="em_amber", grp="ordnance")
    # Twin High Tail Booms + Rear Lowered Assault Ramp flush with Fuselage Floor (+Y = +5.2..7.6)
    b.box(2.55, 2.75, 0.18, x=0, y=6.35, z0=1.02, mat="mech_dark", grp="ramp", rot=(-24, 0, 0))
    for sx in (-1.45, 1.45):
        b.box(0.24, 3.2, 2.1, x=sx, y=5.8, z0=zd + 1.6, mat="ti_white", grp="tail", rot=(0, (12 if sx > 0 else -12), 0))

    # INDEPENDENT DYNAMIC SUBNODE: `dropship/tilt_engines` (4 Articulated Vectoring Fusion-Ducted Thruster Pods!)
    for sx in (-1, 1):
        for ey, wx, ez in [(-2.2, 4.8, zd + 1.85), (3.6, 5.6, zd + 2.15)]:
            b.box(wx - 1.5, 1.15, 0.36, x=sx * (wx * 0.5 + 0.6), y=ey, z0=ez, mat="ti_white", grp="wings")
            b.cyl(1.12, 2.85, x=sx * wx, y=ey, z0=ez + 0.15, segs=16, axis="y", mat="carbon_frame", grp="tilt_engines")
            b.pipe(1.20, 1.05, 1.45, x=sx * wx, y=ey, z0=ez + 0.15, segs=16, mat="ti_white", grp="tilt_engines", rot=(90, 0, 0))
            b.pipe(0.95, 0.35, 0.14, x=sx * wx, y=ey + 1.44, z0=ez + 0.15, segs=16, mat="em_cyan", grp="tilt_engines", rot=(90, 0, 0))
    return b.build()


def build_mil_e4_neutron_sheath_shuttle():
    """Strong-Interaction Neutron-Sheath 'Droplet' Probe/Shuttle (e4_droplet: Flawless Mirror-Chrome Teardrop + Contactless Plasma Rings, ~7m x 21m x 7.8m)!"""
    b = FutureBuilder("droplet", "Era 4 Strong-Interaction Neutron-Sheath Mirror-Chrome Teardrop Shuttle (e4_droplet, ~7m x 21m x 7.8m)")
    # Electromagnetic Cradle Display Base with Twin Curved Levitation Field Emitters (Shuttle floats completely untouched at Z = 4.2m!)
    b.tech_pad(6.8, 12.6, 0.28, glow_mat="em_cyan")
    for sy in (-3.6, 2.4):
        b.torus_ring(2.1, 0.12, x=0, y=sy, z=0.42, segs=20, plane="xy", mat="em_cyan", grp="cradle")

    # FLAWLESS LIQUID-MIRROR CHROME MATHEMATICAL TEARDROP HULL (`chrome_mirror`, metallic=0.99, roughness=0.04!)
    # Sculpted along Y from rounded spherical bow (y = -7.8) to maximum waist (y = -4.2, r = 2.45m) tapering smoothly to needle tip (y = +9.6)!
    zc = 4.15
    teardrop_profile = [
        (-6.2, 1.65, 1.0, 1.35, 1.0),
        (-5.1, 2.22, 1.0, 1.25, 1.0),
        (-3.8, 2.45, 1.0, 1.35, 1.0),
        (-2.2, 2.32, 1.0, 1.40, 1.0),
        (-0.5, 2.02, 1.0, 1.45, 1.0),
        ( 1.2, 1.66, 1.0, 1.45, 1.0),
        ( 2.9, 1.28, 1.0, 1.45, 1.0),
        ( 4.5, 0.92, 1.0, 1.45, 1.0),
        ( 6.0, 0.58, 1.0, 1.50, 1.0),
    ]
    for py, rad, sx_s, sy_s, sz_s in teardrop_profile:
        b.sphere(rad, x=0, y=py, z=zc, segs=24, rings=16, scale=(sx_s, sy_s, sz_s), mat="chrome_mirror", grp="mirror_hull")
    # Razor-sharp needle tailcone extending from y = +5.8 to y = +10.2!
    b.raw(f'drop_tail = cone(0.62, 0.015, 4.4, segs=20, z0=0) | rot(-90, 0, 0) | move(0, 5.8, {f(zc)}) | {b.m("chrome_mirror")} | {b.g("mirror_hull")}')

    # INDEPENDENT DYNAMIC SUBNODE: `droplet/plasma_rings` (Twin Contactless Blue-Violet Pinch-Field Propulsion Halo Rings encircling the needle tail!)
    b.torus_ring(1.95, 0.11, x=0, y=7.2, z=zc, segs=24, plane="xz", mat="em_cyan", grp="plasma_rings")
    b.torus_ring(2.55, 0.09, x=0, y=8.6, z=zc, segs=24, plane="xz", mat="em_violet", grp="plasma_rings")
    b.sphere(0.32, x=0, y=10.35, z=zc, segs=12, rings=10, mat="em_cyan", grp="plasma_rings")
    return b.build()


def build_mil_e4_interstellar_frigate():
    """Era 4 Interstellar Spinal-Railgun Escort Frigate (IXION / X4 / Expanse Hard-Sci-Fi Warship, ~10.8m x 36m x 11.2m)."""
    b = FutureBuilder("frigate", "Era 4 Interstellar Spinal-Railgun Escort Frigate (~10.8m x 36m x 11.2m, Bow -Y)")
    # Drydock Magnetic Display Pedestal Pylons (holding starship hovering at Z = 4.6m!)
    b.tech_pad(9.6, 22.0, 0.30, glow_mat="em_cyan")
    for sy in (-6.5, 6.5):
        b.tube([(0, sy, 0.30), (0, sy, 2.8)], r=0.42, mat="carbon_frame", grp="cradle")

    zf = 5.2
    # SPINAL 26m HEAVY MASS-DRIVER RAILGUN PROW (-Y = -17.8 -> -3.5): Twin Armored Jaw Prongs framing a Glowing Cyan Rail Channel!
    for sx in (-0.92, 0.92):
        b.box(1.15, 14.6, 1.85, x=sx, y=-10.2, z0=zf - 0.85, mat="ti_white", grp="prow")
        b.box(1.35, 11.2, 0.72, x=sx * 1.15, y=-8.5, z0=zf - 0.30, mat="naval_titanium", grp="prow")
    b.box(0.36, 14.2, 0.42, x=0, y=-10.1, z0=zf - 0.15, mat="em_cyan", grp="spinal_railgun")
    for ky in (-15.5, -12.5, -9.5, -6.5):
        b.box(3.15, 0.45, 2.15, x=0, y=ky, z0=zf - 1.0, mat="armor_slate", grp="prow")

    # Armored Midship Combat Citadel, VLS Torpedo Cells, Armored Command Bridge Spire & Graphene Thermal Radiator Wings!
    b.box(4.8, 16.4, 3.6, x=0, y=3.2, z0=zf - 1.6, mat="naval_titanium", grp="citadel")
    b.box(5.6, 12.6, 1.85, x=0, y=3.4, z0=zf - 0.75, mat="ti_white", grp="citadel")
    # Command CIC Bridge Tower + Phased-Array Sensor Mast
    b.box(2.8, 5.2, 1.95, x=0, y=1.8, z0=zf + 2.0, mat="ti_white", grp="bridge")
    b.box(2.3, 0.16, 0.45, x=0, y=-0.82, z0=zf + 3.1, mat="em_cyan", grp="bridge")
    b.cone(0.35, 0.08, 2.8, x=0, y=2.6, z0=zf + 3.95, segs=8, mat="alu_precision", grp="bridge")
    # 4 Deployed Diagonal Graphene Heat-Rejection Radiator Wings aft!
    for sx, sgn_x in [(-1, -1), (1, 1)]:
        for sz_s in (-1, 1):
            b.tube([(sx * 2.2, 7.8, zf + sz_s * 0.8), (sx * 5.2, 10.6, zf + sz_s * 2.8)], r=0.22, mat="ti_pearl", grp="radiators")
            b.box(3.4, 3.8, 0.12, x=sx * 3.8, y=9.4, z0=zf + sz_s * 1.9, mat="rad_graphene", grp="radiators",
                  rot=(0, sgn_x * sz_s * -32, 0))

    # INDEPENDENT DYNAMIC SUBNODE: `frigate/dorsal_turrets` (Twin Dual-Barrel Railgun / Laser Point-Defense Turrets Fore & Aft!)
    for ty_t, tz_t in [(-3.6, zf + 2.0), (7.6, zf + 2.0)]:
        b.cyl(0.95, 0.55, x=0, y=ty_t, z0=tz_t, segs=14, mat="armor_slate", grp="dorsal_turrets")
        for gx in (-0.32, 0.32):
            b.tube([(gx, ty_t - 0.3, tz_t + 0.42), (gx, ty_t - 2.65, tz_t + 0.72)], r=0.09, mat="alu_precision", grp="dorsal_turrets")

    # 3 Massive Rear Fusion-Torch Magnetic Bell Nozzles (+Y = +11.4 -> +16.8) with Blazing Electric-Cyan Plasma Cores!
    for ex, ez_e, er in [(0.0, zf + 0.4, 1.55), (-1.85, zf - 0.65, 1.25), (1.85, zf - 0.65, 1.25)]:
        b.cyl(er * 0.85, 2.4, x=ex, y=12.4, z0=ez_e, segs=18, axis="y", mat="carbon_frame", grp="drives")
        b.raw(f'{b.uid("fnz")} = cone({f(er * 0.82)}, {f(er * 1.32)}, 3.2, segs=20, z0=0) | rot(-90, 0, 0) | move({f(ex)}, 13.5, {f(ez_e)}) | {b.m("mech_dark")} | {b.g("drives")}')
        b.sphere(er * 0.76, x=ex, y=14.6, z=ez_e, segs=16, rings=10, mat="em_cyan", grp="drives")
    return b.build()


def build_mil_e4_alcubierre_warp_ship():
    """Alcubierre Twin-Ring Faster-Than-Light Warp Starship (e4_warp / NASA IXS Enterprise Benchmark, ~18.5m x 42m x 18.5m)!"""
    b = FutureBuilder("warp_ship", "Era 4 Alcubierre Twin-Ring FTL Warp Starship (e4_warp / IXS Enterprise, ~18.5m x 42m x 18.5m)")
    # Ground Orbital Cradle Base (Starship suspended cleanly at Z = 9.6m centerline so 17m Warp Rings clear the ground!)
    b.tech_pad(14.0, 26.0, 0.34, glow_mat="em_violet")
    for sy in (-7.2, 7.2):
        b.tube([(-3.2, sy, 0.34), (0, sy, 8.2)], r=0.36, mat="carbon_frame", grp="cradle")
        b.tube([( 3.2, sy, 0.34), (0, sy, 8.2)], r=0.36, mat="carbon_frame", grp="cradle")

    zw = 9.6
    # CENTRAL STREAMLINED TITANIUM-WHITE & GOLD-FOIL STARSHIP SPINE (-Y bow = -20.5m -> +20.2m stern)!
    # Golden Whipple Micrometeoroid Deflector Nose Dish (-Y = -20.4) + Forward Command Habitat Module!
    b.raw(f'deflector = cone(0.45, 2.15, 1.85, segs=20, z0=0) | rot(90, 0, 0) | move(0, -18.6, {f(zw)}) | {b.m("cryo_gold")} | {b.g("hull")}')
    b.sphere(0.75, x=0, y=-19.6, z=zw, segs=14, rings=10, mat="em_cyan", grp="hull")
    b.sphere(2.35, x=0, y=-14.2, z=zw, segs=20, rings=14, scale=(1.15, 2.25, 0.88), mat="ti_white", grp="hull")
    b.box(3.2, 0.16, 0.48, x=0, y=-18.4, z0=zw + 0.55, mat="dome_glass", grp="hull")
    # Central Cryo-Spine Truss + 6 Golden Antimatter Spherical Fuel Pods + Aft Sub-Light Ion Drive!
    b.cyl(1.45, 28.5, x=0, y=1.2, z0=zw, segs=18, axis="y", mat="ti_pearl", grp="hull")
    for fy in (-2.5, 1.5, 5.5):
        for sx in (-2.05, 2.05):
            b.sphere(1.15, x=sx, y=fy, z=zw, segs=14, rings=10, mat="cryo_gold", grp="fuel_pods")
    b.raw(f'warp_tail = cone(1.55, 2.35, 3.8, segs=20, z0=0) | rot(-90, 0, 0) | move(0, 15.4, {f(zw)}) | {b.m("mech_dark")} | {b.g("hull")}')
    b.sphere(1.42, x=0, y=17.4, z=zw, segs=16, rings=10, mat="em_cyan", grp="hull")

    # INDEPENDENT DYNAMIC SUBNODE: `warp_ship/warp_rings` (TWIN GIANT 16.8m-DIAMETER ALCUBIERRE EXOTIC-MATTER NEGATIVE-ENERGY TORUS RINGS!)
    R_w = 8.2
    for ry_w in (-5.6, 8.2):
        # Heavy Titanium-White Outer Casing Torus + Inner Glowing Violet-Cyan Alcubierre Casimir-Field Emitter Track!
        b.torus_ring(R_w, 0.92, x=0, y=ry_w, z=zw, segs=32, plane="xz", mat="ti_white", grp="warp_rings")
        b.torus_ring(R_w - 0.72, 0.24, x=0, y=ry_w, z=zw, segs=32, plane="xz", mat="em_violet", grp="warp_rings")
        b.torus_ring(R_w + 0.74, 0.18, x=0, y=ry_w, z=zw, segs=32, plane="xz", mat="em_cyan", grp="warp_rings")
        # 8 Superconducting Exotic-Matter Coil Collars around each Warp Ring + 4 Radial Structural Pylons to Central Spine!
        for c in range(8):
            ang = c * math.pi * 0.25
            ca, sa = math.cos(ang), math.sin(ang)
            p_a = (ca * R_w - sa * 0.35, ry_w, zw + sa * R_w + ca * 0.35)
            p_b = (ca * R_w + sa * 0.35, ry_w, zw + sa * R_w - ca * 0.35)
            b.tube([p_a, p_b], r=1.12, mat="armor_slate", grp="warp_rings")
        for k in range(4):
            ang = k * math.pi * 0.5 + math.pi * 0.25
            b.tube([(math.cos(ang) * 1.35, ry_w, zw + math.sin(ang) * 1.35),
                    (math.cos(ang) * (R_w - 0.6), ry_w, zw + math.sin(ang) * (R_w - 0.6))],
                   r=0.38, mat="ti_white", grp="warp_rings")
    return b.build()


FUTURE_WONDERS_FLEET_SPECS = [
    # --- 5 Ultimate Era 4 Megastructure Wonders ---
    {"id": "won_e4_space_elevator", "name": "奇观 · 太空电梯赤道基座与天梯塔", "en": "Equatorial Space Elevator & CNT Tether", "category": "fut_wonder", "techIds": ["e4_space_elevator", "e4_graphene"], "techLabel": "终极奇观 · 地轨同步天梯", "roleId": "r41_megastruct", "footprint": [44.8, 44.8], "dynamicHooks": ["elevator/climber_pod", "elevator/focus_rings"], "desc": "对应 e4_space_elevator：六飞扶壁钛白锚定要塞、三层电磁聚能导环、直刺云霄116m多股碳纳米管编织缆索与半空双层轨道爬升舱。", "builder": build_won_e4_space_elevator},
    {"id": "won_e4_dyson_hub", "name": "奇观 · 戴森球能量枢纽与人造恒星", "en": "Dyson Sphere Shell & Ray-Receiver Wonder", "category": "fut_wonder", "techIds": ["e4_dyson_sphere", "e4_dyson_swarm"], "techLabel": "终极奇观 · 恒星级戴森巨构", "roleId": "r41_megastruct", "footprint": [42.8, 42.8], "dynamicHooks": ["dyson_hub/dyson_shell", "dyson_hub/star_core"], "desc": "对应 e4_dyson_sphere /《戴森球计划》：八瓣镀金抛物面接收阵列与四道磁约束巨拱托举炽热人造恒星及外层二十面体金黑戴森球壳。", "builder": build_won_e4_dyson_hub},
    {"id": "won_e4_laplace_nexus", "name": "奇观 · 拉普拉斯超算脑与信息虫洞", "en": "Laplace Quantum Brain & Info-Wormhole", "category": "fut_wonder", "techIds": ["e4_info_wormhole", "e4_silicon_life"], "techLabel": "终极奇观 · 行星级俄罗斯套娃脑", "roleId": "r47_silicon_asc", "footprint": [38.8, 38.8], "dynamicHooks": ["laplace/wormhole_rings"], "desc": "对应 e4_info_wormhole / e4_silicon_life：八座内倾黑曜石金脉量子刀片巨碑合围极低温液氦池，中央悬浮紫光信息虫洞与三轴金环。", "builder": build_won_e4_laplace_nexus},
    {"id": "won_e4_equatorial_eden_ring", "name": "奇观 · 赤道轨道星环与伊甸园巨构", "en": "Equatorial Ringworld & Project Eden", "category": "fut_wonder", "techIds": ["e4_eden", "e4_terra_bio"], "techLabel": "终极奇观 · 科技树通关伊甸星环", "roleId": "r48_eden_citizen", "footprint": [44.4, 44.4], "dynamicHooks": ["eden_ring/orbital_ring", "eden_ring/eden_planet"], "desc": "对应科技树终极节点 e4_eden /《群星》《IXION》：34m赤道轨道环形世界（内侧翠绿生态陆地）通过6条太空电梯辐条环抱蔚蓝伊甸母星。", "builder": build_won_e4_equatorial_eden_ring},
    {"id": "won_e4_l1_magnetic_shield", "name": "奇观 · L1 行星磁盾偶极发生器", "en": "L1 Lagrange Planetary Magnetic Shield", "category": "fut_wonder", "techIds": ["e4_l1_shield", "e4_rt_super"], "techLabel": "终极奇观 · 行星级人造磁层盾", "roleId": "r45_terraformer", "footprint": [40.4, 40.4], "dynamicHooks": ["l1_shield/gyro_rings"], "desc": "对应 e4_l1_shield：四翼深空量子光伏阵列与四座万向支座托举三层正交旋转超导偶极巨环，核心迸发抵御太阳风的青蓝磁盾等离子核。", "builder": build_won_e4_l1_magnetic_shield},

    # --- 7 Era 4 Sci-Fi Military & Interstellar Wargame Units ---
    {"id": "mil_e4_hover_railgun_tank", "name": "反重力悬浮双联电磁重型坦克", "en": "Anti-Gravity Hover Dual-Railgun Tank", "category": "fut_military", "techIds": ["e4_rt_super", "e4_poly_mat"], "techLabel": "行星兵推 · 悬浮电磁主战坦克", "roleId": "r46_warp_captain", "footprint": [4.8, 10.8], "dynamicHooks": ["hover_tank/turret", "hover_tank/twin_railgun", "hover_tank/hover_pods"], "desc": "四具青光矢量反重力浮空荚舱离地0.48m无接触悬浮，流线钛白复合倾斜装甲、紫铜超容尾舱、激光主动防御球与双联电磁轨道主炮。", "builder": build_mil_e4_hover_railgun_tank},
    {"id": "mil_e4_orbital_defense_tower", "name": "近地轨道粒子束与激光防御塔", "en": "Surface-to-Orbit Particle-Beam Bastion", "category": "fut_military", "techIds": ["e4_giant_acc", "e3_x_crack"], "techLabel": "行星防空 · 对轨粒子束巨炮", "roleId": "r46_warp_captain", "footprint": [16.4, 16.4], "dynamicHooks": ["orbital_tower/azimuth_mount", "orbital_tower/particle_cannon"], "desc": "六角超容基座配三翼石墨烯散热鳍片，全向双耳轴炮塔托举52°仰角五道紫铜聚焦磁环同步辐射粒子束/X射线激光巨炮。", "builder": build_mil_e4_orbital_defense_tower},
    {"id": "mil_e4_hypersonic_fighter", "name": "高超音速乘波体空天截击战机", "en": "Mach-12 Hypersonic Aerospace Interceptor", "category": "fut_military", "techIds": ["e4_fusion_power", "e4_poly_mat"], "techLabel": "空天兵推 · 跨大气层制空战机", "roleId": "r42_astronaut", "footprint": [13.0, 18.0], "dynamicHooks": ["hypersonic/gear", "hypersonic/ordnance"], "desc": "黑碳热防护乘波体尖锐前缘+钛白升力体机身、镀金等离子防护座舱、65°曲柄箭形三角翼配下折翼尖、腹部超燃冲压道与二维聚变喷口。", "builder": build_mil_e4_hypersonic_fighter},
    {"id": "mil_e4_armed_dropship", "name": "大气层内外四倾转重装突击艇", "en": "Quad-Tilt-Fusion Orbital Assault Dropship", "category": "fut_military", "techIds": ["e4_swarm", "e4_fusion_power"], "techLabel": "轨道兵推 · 两栖重装登陆穿梭机", "roleId": "r42_astronaut", "footprint": [15.0, 17.0], "dynamicHooks": ["dropship/tilt_engines", "dropship/chin_turret"], "desc": "配备四具可倾转青光聚变涵道推进荚舱、机鼻旋转等离子加特林炮塔、短翼微型导弹巢与尾部装甲登陆跳板的全天候突击穿梭机。", "builder": build_mil_e4_armed_dropship},
    {"id": "mil_e4_neutron_sheath_shuttle", "name": "强相互作用中子护套水滴穿梭舰", "en": "Strong-Interaction Neutron-Sheath Droplet", "category": "fut_military", "techIds": ["e4_droplet", "e4_qgp"], "techLabel": "终极兵推 · 镜面水滴强互作用舰", "roleId": "r46_warp_captain", "footprint": [6.8, 20.8], "dynamicHooks": ["droplet/plasma_rings", "droplet/mirror_hull"], "desc": "严格还原科技树 e4_droplet（中子护套水滴穿梭机）：100%全反射液态铬镜面无缝水滴曲线船体悬空浮于电磁底座，尾部环绕双道无接触蓝紫等离子推进光环。", "builder": build_mil_e4_neutron_sheath_shuttle},
    {"id": "mil_e4_interstellar_frigate", "name": "行星际轴向电磁主炮护卫舰", "en": "Interstellar Spinal-Railgun Escort Frigate", "category": "fut_military", "techIds": ["e4_fusion_power", "e4_rt_super"], "techLabel": "星际兵推 · 远征主力护卫舰", "roleId": "r46_warp_captain", "footprint": [10.8, 36.0], "dynamicHooks": ["frigate/dorsal_turrets", "frigate/drives"], "desc": "参考《IXION》《X4》硬科幻战舰：双颚分叉轴向14m青光重型质量投射主炮舰首、装甲舰桥、两座双联近防炮塔、四翼石墨烯散热帆与三台巨型聚变火炬钟形喷口。", "builder": build_mil_e4_interstellar_frigate},
    {"id": "mil_e4_alcubierre_warp_ship", "name": "阿库别瑞双环负能量曲率星舰", "en": "Alcubierre Twin-Ring FTL Warp Starship", "category": "fut_military", "techIds": ["e4_warp", "e4_antimatter"], "techLabel": "星际兵推 · 超光速曲率旗舰", "roleId": "r46_warp_captain", "footprint": [18.5, 42.0], "dynamicHooks": ["warp_ship/warp_rings", "warp_ship/fuel_pods"], "desc": "严格对应 e4_warp / NASA IXS Enterprise 构型：镀金微陨石偏转盾舰首、流线钛白指令舱与6组金球反物质燃料荚，对称悬浮于两道16.8m直径紫青奇异物质负能量曲率巨环中央！", "builder": build_mil_e4_alcubierre_warp_ship},
]
