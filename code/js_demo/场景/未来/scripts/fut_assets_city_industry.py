# -*- coding: utf-8 -*-
"""
fut_assets_city_industry.py — 24 Era 4 Hard-Sci-Fi City/Biosphere, Post-Scarcity Fusion/Collider Industry,
and Contactless Maglev & Magnetic-Confinement Plasma Pipeline Sculta 0.4.7 Models!
Strictly aligned with `科技树/data_era4_space.js` (`e3_x_crack` -> `e4_eden`).
"""
import math
from sculta_fut_kit import FutureBuilder, f


# ==============================================================================
# PART 1 — SCI-FI CITY, BIOSPHERE & PLANETARY TERRAFORMING BUILDINGS (8 ASSETS)
# ==============================================================================

def build_fut_arcology_lifetree():
    """4th-Gen Tree-Shaped Vertical Ecological Arcology (Anno 2205 / Solarpunk Titanium-White & Sky-Garden Tower, ~30m x 30m x 54m)."""
    b = FutureBuilder("lifetree", "Era 4 4th-Gen Vertical Ecological Lifetree Arcology (~30m x 30m x 54m)")
    b.hex_pad(15.2, 0.42, glow_mat="em_emerald")
    # 3 Curved Buttress Root Legs converging into the Tapered Central Structural Core + Atrium Dome!
    b.cyl(5.2, 48.5, x=0, y=0, z0=0.42, segs=12, mat="carbon_frame", grp="core")
    b.cyl(5.45, 5.2, x=0, y=0, z0=0.42, segs=12, mat="dome_glass", grp="lobby")
    for k in range(6):
        ang = k * math.pi / 3.0
        ux, uy = math.cos(ang), math.sin(ang)
        b.tube([(ux * 12.6, uy * 12.6, 0.42), (ux * 7.8, uy * 7.8, 12.0), (ux * 5.3, uy * 5.3, 46.5)],
               r=0.58, mat="ti_white", grp="exoskeleton")

    # 5 Spiraling Cantilevered Biophilic Sky-Garden Habitat Pods (3 pods per tier = 15 hanging garden terraces!)
    for tier in range(5):
        tz = 10.5 + tier * 7.6
        r_arm = 9.8 - tier * 0.55
        rot_off = tier * 0.52
        # Central floor collar + emerald bioluminescent trim ring
        b.pipe(5.75, 5.10, 0.65, x=0, y=0, z0=tz, segs=16, mat="ti_white", grp="tiers")
        b.pipe(5.82, 5.65, 0.12, x=0, y=0, z0=tz + 0.32, segs=16, mat="em_emerald", grp="tiers")
        for p in range(3):
            ang = rot_off + p * (2.0 * math.pi / 3.0)
            px, py = math.cos(ang) * r_arm, math.sin(ang) * r_arm
            # Cantilever structural support arm underneath pod
            b.tube([(math.cos(ang) * 5.0, math.sin(ang) * 5.0, tz - 1.8), (px, py, tz + 0.15)], r=0.42, mat="ti_pearl", grp="tiers")
            # Streamlined Titanium-White Habitat Bowl + Glazed Living Band + Lush Suspended Forest Canopy!
            pr = 4.35 - tier * 0.22
            b.cone(pr * 0.58, pr, 1.45, x=px, y=py, z0=tz - 0.85, segs=14, mat="ti_white", grp="pods")
            b.cyl(pr * 0.96, 2.25, x=px, y=py, z0=tz + 0.60, segs=14, mat="dome_glass", grp="pods")
            b.pipe(pr * 1.01, pr * 0.92, 0.34, x=px, y=py, z0=tz + 2.85, segs=14, mat="ti_white", grp="pods")
            b.cyl(pr * 0.90, 0.28, x=px, y=py, z0=tz + 2.95, segs=14, mat="bio_turf", grp="gardens")
            # 2 Sculpted Canopy Trees per Hanging Sky-Garden!
            for tc in (-0.38, 0.38):
                tx_t = px + math.cos(ang + 1.57) * pr * tc
                ty_t = py + math.sin(ang + 1.57) * pr * tc
                b.cyl(0.14, 1.15, x=tx_t, y=ty_t, z0=tz + 3.20, segs=6, mat="base_dark", grp="gardens")
                b.sphere(1.05, x=tx_t, y=ty_t, z=tz + 4.55, segs=10, rings=8, scale=(1.1, 1.1, 0.78), mat="bio_canopy", grp="gardens")

    # Crown Solar-Dew Collector Petal Canopy & Atmospheric Spire (Z = 48.9 -> 54.5m)!
    b.cone(6.8, 1.8, 2.1, x=0, y=0, z0=48.8, segs=12, mat="ti_white", grp="crown")
    b.pipe(7.2, 5.4, 0.22, x=0, y=0, z0=49.2, segs=16, mat="solar_quantum", grp="crown")
    b.cone(0.55, 0.08, 4.2, x=0, y=0, z0=50.9, segs=10, mat="alu_precision", grp="crown")
    b.sphere(0.32, x=0, y=0, z=55.2, segs=10, rings=8, mat="em_emerald", grp="crown")
    return b.build()


def build_fut_holo_quantum_nexus():
    """Holographic Research Center & Quantum Computing Nexus (e3_quantum / Dyson Matrix Lab, ~24m x 24m x 23m)."""
    b = FutureBuilder("quantum_nexus", "Era 4 Holographic Research Center & Cryo-Quantum Computing Nexus (~24m x 24m x 23m)")
    b.hex_pad(12.2, 0.38, glow_mat="em_cyan")
    # Lower Octagonal Cleanroom Base + 4 Cantilevered Titanium Armor Buttress Wings
    b.cyl(8.6, 4.2, x=0, y=0, z0=0.38, segs=8, mat="carbon_frame", grp="base_hall")
    b.pipe(9.1, 8.3, 1.65, x=0, y=0, z0=0.85, segs=8, mat="ti_white", grp="base_hall")
    b.pipe(8.9, 8.4, 1.35, x=0, y=0, z0=2.85, segs=8, mat="dome_glass", grp="base_hall")
    for k in range(4):
        ang = k * math.pi * 0.5 + math.pi * 0.25
        ux, uy = math.cos(ang), math.sin(ang)
        b.box(3.4, 4.8, 3.8, x=ux * 8.2, y=uy * 8.2, z0=0.38, mat="ti_white", grp="wings", rot=(0, 0, math.degrees(ang) + 90))
        b.radiator_fin_bank(ux * 9.8, uy * 9.8, 0.65, count=5, spacing=0.45, fin_w=1.8, fin_h=2.8,
                            axis=("x" if k in (0, 2) else "y"), grp="cryo_chillers")

    # Central Transparent Cylindrical Cryo-Vault Housing a Giant Golden Dilution-Refrigerator Quantum Chandelier!
    b.cyl(4.8, 12.6, x=0, y=0, z0=4.58, segs=20, mat="cryo_glass", grp="cryo_chamber")
    for tier_z, tr in [(6.2, 3.2), (8.6, 2.6), (11.0, 2.0), (13.2, 1.4)]:
        b.cyl(tr, 0.26, x=0, y=0, z0=tier_z, segs=16, mat="cryo_gold", grp="quantum_core")
        for c in range(6):
            ca = c * math.pi / 3.0
            b.tube([(math.cos(ca) * tr * 0.72, math.sin(ca) * tr * 0.72, tier_z),
                    (math.cos(ca) * tr * 0.56, math.sin(ca) * tr * 0.56, tier_z + 2.15)], r=0.07, mat="cryo_gold", grp="quantum_core")
    # Glowing cyan quantum processor core + floating holographic orbital rings (`quantum_nexus/holo_rings`)!
    b.sphere(1.05, x=0, y=0, z=10.2, segs=16, rings=12, mat="em_cyan", grp="holo_rings")
    b.torus_ring(3.65, 0.11, x=0, y=0, z=10.2, segs=24, plane="xy", mat="em_cyan", grp="holo_rings", tilt_x=22, tilt_y=-15)
    b.torus_ring(3.35, 0.09, x=0, y=0, z=10.2, segs=24, plane="xy", mat="em_violet", grp="holo_rings", tilt_x=-26, tilt_y=18)

    # 4 Sweeping Titanium-White Exoskeleton Arch Ribs crowning the Quantum Dome at Z=17.2..22.5m!
    for k in range(4):
        ang = k * math.pi * 0.5
        ux, uy = math.cos(ang), math.sin(ang)
        b.tube([(ux * 6.4, uy * 6.4, 4.58), (ux * 5.8, uy * 5.8, 17.5), (ux * 1.8, uy * 1.8, 21.6)],
               r=0.44, mat="ti_white", grp="arch_ribs")
    b.cyl(5.2, 0.85, x=0, y=0, z0=17.18, segs=16, mat="ti_white", grp="crown")
    b.pipe(5.35, 4.95, 0.22, x=0, y=0, z0=17.52, segs=16, mat="em_cyan", grp="crown")
    b.cone(2.2, 0.2, 3.8, x=0, y=0, z0=18.03, segs=12, mat="ti_pearl", grp="crown")

    # Standardized Maglev Input/Output Ports (Quantum Chips & Data Matrices!)
    b.port_maglev_rail(-8.8, 0, 0.38, face="-x", io="in")
    b.port_maglev_rail( 8.8, 0, 0.38, face="+x", io="out")
    return b.build()


def build_fut_maglev_transit_hub():
    """Era 4 Contactless Vacuum/Open Superconducting Maglev Transit Hub & Streamlined Maglev Capsule Train (~38m x 24m x 16.5m)."""
    b = FutureBuilder("maglev_hub", "Era 4 Superconducting Maglev Transit Hub & Contactless Maglev Train (~38m x 24m x 16.5m)")
    b.tech_pad(37.6, 23.6, 0.36, glow_mat="em_cyan")
    # Ground Glazed Passenger Departure Concourse with Titanium-White Ribbed Facade
    b.armor_hall(26.4, 16.8, 5.8, x=0, y=0, z0=0.36, shell_mat="ti_white", accent_mat="accent_cobalt", glow_mat="em_cyan", ribs_x=6, grp="concourse")

    # ELEVATED CONTACTLESS SUPERCONDUCTING MAGLEV GUIDEWAY DECK (Z = 7.4m, Dual East-West Guideways at y = +/-3.2m)!
    z_guide = 7.40
    for px in (-14.5, -5.0, 5.0, 14.5):
        for py in (-4.2, 4.2):
            b.tube([(px, py * 1.12, 0.36), (px, py * 0.88, z_guide - 0.5)], r=0.52, mat="ti_pearl", grp="piers")
    b.box(38.0, 16.4, 0.58, x=0, y=0, z0=z_guide - 0.58, mat="armor_slate", grp="deck")
    for ty in (-3.2, 3.2):
        # Contactless U-channel electromagnetic stator beam + twin glowing cyan Meissner levitation strips!
        b.box(38.0, 2.35, 0.28, x=0, y=ty, z0=z_guide, mat="carbon_frame", grp="guideway")
        for ry in (-0.82, 0.82):
            b.box(38.0, 0.14, 0.12, x=0, y=ty + ry, z0=z_guide + 0.28, mat="em_cyan", grp="guideway")
        b.box(38.0, 0.18, 0.08, x=0, y=ty, z0=z_guide + 0.28, mat="supercond_cu", grp="guideway")  # linear synchronous motor stator!
    # Passenger Boarding Island & Side Platforms
    for py in (-7.2, 0.0, 7.2):
        pw = 2.6 if abs(py) < 0.1 else 2.2
        b.box(34.0, pw, 0.72, x=0, y=py, z0=z_guide, mat="ti_white", grp="platforms")

    # HOVERING STREAMLINED MAGLEV CAPSULE TRAIN (`maglev_hub/maglev_train`, floating 0.24m CLEAR above the y=-3.2m guideway!)
    tz_f = z_guide + 0.54  # genuine contactless air gap!
    b.cyl(1.18, 16.8, x=-1.2, y=-3.2, z0=tz_f + 1.05, segs=18, axis="x", mat="ti_white", grp="maglev_train")
    b.sphere(1.18, x=-9.6, y=-3.2, z=tz_f + 1.05, segs=18, rings=12, scale=(2.45, 0.98, 0.88), mat="ti_white", grp="maglev_train")
    b.sphere(1.18, x=7.2,  y=-3.2, z=tz_f + 1.05, segs=18, rings=12, scale=(1.85, 0.98, 0.88), mat="ti_white", grp="maglev_train")
    b.sphere(0.88, x=-10.3, y=-3.2, z=tz_f + 1.35, segs=14, rings=10, scale=(1.65, 0.96, 0.52), mat="dome_glass", grp="maglev_train")
    for sy_w in (-4.38, -2.02):
        b.box(14.8, 0.06, 0.48, x=-1.2, y=sy_w, z0=tz_f + 1.02, mat="carbon_frame", grp="maglev_train")
        b.box(16.2, 0.07, 0.12, x=-1.2, y=sy_w, z0=tz_f + 0.72, mat="em_cyan", grp="maglev_train")

    # Sweeping Elliptical Titanium-Ribbed & Blue-Glass Aero-Canopy Shell over Elevated Hub (Z = 7.4 -> 16.2m)!
    for rx in (-15.0, -9.0, -3.0, 3.0, 9.0, 15.0):
        pts = [(rx, -8.4 + k * (16.8 / 10.0), z_guide + 0.6 + 8.1 * math.sin((k / 10.0) * math.pi)) for k in range(11)]
        b.tube(pts, r=0.32, mat="ti_white", grp="canopy_arches")
    for k in range(9):
        u = (k + 0.5) / 9.0
        ym = -8.2 + u * 16.4
        zm = z_guide + 0.65 + 7.95 * math.sin(u * math.pi)
        dz = (7.95 * math.pi / 16.4) * math.cos(u * math.pi)
        tilt = math.degrees(math.atan(dz))
        rmat = "dome_glass" if (2 <= k <= 6) else "ti_pearl"
        b.box(33.2, 2.35, 0.24, x=0, y=ym, z0=zm, mat=rmat, grp="canopy_glass", rot=(tilt, 0, 0))
    return b.build()


def build_fut_exo_geodesic_dome():
    """Extraterrestrial / Terraforming Geodesic Biosphere Dome (Surviving Mars / Aven Colony, ~32m dia x 16.8m)."""
    b = FutureBuilder("geodesic_dome", "Era 4 Planetary Geodesic Biosphere Habitat Dome (e4_terra_bio, ~32m Dia x 16.8m)")
    b.hex_pad(16.4, 0.40, glow_mat="em_emerald")
    # Pressurized Titanium-White Ring Wall + Interior Lush Terraformed Park, Pond & Mini White Spire Arcology Visible Inside!
    b.pipe(14.2, 13.1, 2.15, x=0, y=0, z0=0.40, segs=24, mat="ti_white", grp="ring_wall")
    b.pipe(14.32, 14.05, 0.24, x=0, y=0, z0=1.55, segs=24, mat="em_emerald", grp="ring_wall")
    b.cyl(13.1, 0.22, x=0, y=0, z0=0.40, segs=24, mat="bio_turf", grp="interior_biome")
    b.cyl(4.6, 0.08, x=2.8, y=-2.2, z0=0.62, segs=16, mat="water_eden", grp="interior_biome")
    # Interior miniature research spire + 6 lush trees visible right through the translucent geodesic glass dome!
    b.cone(2.1, 0.65, 8.6, x=-2.4, y=1.6, z0=0.62, segs=8, mat="ti_white", grp="interior_biome")
    b.pipe(2.2, 1.8, 0.22, x=-2.4, y=1.6, z0=4.5, segs=8, mat="em_cyan", grp="interior_biome")
    for ti in range(7):
        ta = ti * (2.0 * math.pi / 7.0)
        tx, ty = math.cos(ta) * 7.8, math.sin(ta) * 7.8
        b.cyl(0.22, 1.8, x=tx, y=ty, z0=0.62, segs=6, mat="base_dark", grp="interior_biome")
        b.sphere(1.65, x=tx, y=ty, z=2.95, segs=10, rings=8, scale=(1.1, 1.1, 0.85), mat="bio_canopy", grp="interior_biome")

    # Translucent Upper-Hemisphere Geodesic Shell (5 frustum tiers, zero geometry below z=0!) + Triangulated Titanium Lattice Struts!
    R = 13.6
    z_base = 2.45
    hemi_degs = [0.0, 18.0, 36.0, 54.0, 72.0, 86.0]
    for hi in range(len(hemi_degs) - 1):
        p0, p1 = math.radians(hemi_degs[hi]), math.radians(hemi_degs[hi + 1])
        r0_h, r1_h = (R - 0.14) * math.cos(p0), (R - 0.14) * math.cos(p1)
        z0_h = z_base + (R - 0.14) * 0.88 * math.sin(p0)
        z1_h = z_base + (R - 0.14) * 0.88 * math.sin(p1)
        b.cone(r0_h, max(0.4, r1_h), z1_h - z0_h, x=0, y=0, z0=z0_h, segs=24, mat="cryo_glass", grp="dome_glass")
    # Latitude geodesic rings + 12 meridian ribs + diagonal triangulated lattice struts!
    lat_angles = [0.0, 22.0, 44.0, 66.0, 84.0]
    ring_verts = []
    for li, deg in enumerate(lat_angles):
        phi = math.radians(deg)
        rl = R * math.cos(phi)
        zl = z_base + R * 0.88 * math.sin(phi)
        pts_lat = []
        v_row = []
        for si in range(13):
            th = (si / 12.0) * math.pi * 2.0 + (0.0 if li % 2 == 0 else math.pi / 12.0)
            vx, vy = math.cos(th) * rl, math.sin(th) * rl
            pts_lat.append((vx, vy, zl))
            if si < 12:
                v_row.append((vx, vy, zl))
        b.tube(pts_lat, r=0.14, mat="ti_white", grp="geodesic_lattice")
        ring_verts.append(v_row)
    for li in range(len(ring_verts) - 1):
        rA = ring_verts[li]
        rB = ring_verts[li + 1]
        for si in range(12):
            b.tube([rA[si], rB[si]], r=0.12, mat="ti_pearl", grp="geodesic_lattice")
            b.tube([rA[(si + 1) % 12], rB[si]], r=0.12, mat="ti_pearl", grp="geodesic_lattice")
    # Top Atmospheric Life-Support Ventilator Crown + Dual Pressurized Airlock Tunnels (-Y & +X)!
    b.cyl(2.2, 0.95, x=0, y=0, z0=z_base + R * 0.88 - 0.3, segs=12, mat="ti_white", grp="crown")
    b.pipe(2.3, 1.9, 0.18, x=0, y=0, z0=z_base + R * 0.88 + 0.45, segs=12, mat="em_cyan", grp="crown")
    b.armor_hall(4.6, 4.2, 3.6, x=0, y=-14.2, z0=0.40, shell_mat="ti_white", accent_mat="accent_cobalt", glow_mat="em_emerald", ribs_x=2, grp="airlock")
    b.port_plasma_socket(14.1, 0, 1.55, face="+x", plasma_mat="pl_he3", io="in")
    return b.build()


def build_fut_sf6_atmo_processor():
    """Planetary SF6 Greenhouse Gas & Atmospheric Terraforming Tower (e4_terra_atmo / Surviving Mars Carbonate Processor, ~24m x 22m x 29m)."""
    b = FutureBuilder("atmo_processor", "Era 4 Planetary SF6 Greenhouse & Atmospheric Terraforming Processor (e4_terra_atmo, ~24m x 22m x 29m)")
    b.tech_pad(23.6, 21.6, 0.36, glow_mat="em_amber")
    # Heavy Fluorination Chemical Synthesis Hall (-Y) + 3 Diagonal Intake Turbine Scrubbers!
    b.armor_hall(16.8, 8.2, 6.6, x=0, y=-4.6, z0=0.36, shell_mat="comp_grey", accent_mat="accent_amber", glow_mat="em_amber", ribs_x=4, grp="chem_hall")
    for ix in (-5.4, 0.0, 5.4):
        b.cyl(1.42, 2.2, x=ix, y=-9.2, z0=2.4, segs=16, axis="y", mat="carbon_frame", grp="intakes")
        b.pipe(1.52, 1.32, 0.32, x=ix, y=-10.3, z0=2.4, segs=16, mat="ti_white", grp="intakes", rot=(90, 0, 0))
        b.cyl(0.45, 0.25, x=ix, y=-10.2, z0=2.4, segs=10, axis="y", mat="em_amber", grp="intakes")

    # Giant Central Hyperbolic Thermal Plume Terraforming Stack (+Y = +2.6, Z = 0.36 -> 28.5m) with 4 Heavy Exoskeleton Struts!
    cy_t = 2.8
    b.cone(5.8, 3.3, 14.5, x=0, y=cy_t, z0=0.36, segs=20, mat="armor_slate", grp="stack")
    b.cone(3.3, 4.4, 12.2, x=0, y=cy_t, z0=14.86, segs=20, mat="ti_white", grp="stack")
    for rz, rr in [(8.5, 4.5), (15.0, 3.45), (21.5, 3.95)]:
        b.pipe(rr + 0.38, rr - 0.05, 0.45, x=0, y=cy_t, z0=rz, segs=20, mat="carbon_frame", grp="stack")
    # Glowing Warm-Amber SF6 Ionization Crown Ring at Top Throat (Z=27.0m)!
    b.pipe(4.55, 3.85, 0.65, x=0, y=cy_t, z0=27.05, segs=20, mat="pl_sf6", grp="plume_ring")
    for k in range(4):
        ang = k * math.pi * 0.5 + math.pi * 0.25
        ux, uy = math.cos(ang), math.sin(ang)
        b.tube([(ux * 8.6, cy_t + uy * 8.2, 0.36), (ux * 4.0, cy_t + uy * 4.0, 24.5)], r=0.42, mat="ti_pearl", grp="struts")
    # Twin Spherical Liquid SF6 Buffer Tanks + Standardized Plasma/Gas Pipe Sockets!
    for sx in (-8.2, 8.2):
        b.sphere(2.35, x=sx, y=3.2, z=3.4, segs=16, rings=12, mat="ti_white", grp="tanks")
        b.pipe(2.44, 2.28, 0.38, x=sx, y=3.2, z0=3.4, segs=16, mat="pl_sf6", grp="tanks")
    b.port_plasma_socket(-10.4, -4.6, 1.60, face="-x", plasma_mat="pl_sf6", io="in")
    b.port_plasma_socket( 10.4, -4.6, 1.60, face="+x", plasma_mat="pl_sf6", io="out")
    return b.build()


def build_fut_drone_swarm_spaceport():
    """Automated Sub-Orbital Drone Swarm & Shuttle VTOL Spaceport (e4_swarm, ~26m x 22m x 14.5m)."""
    b = FutureBuilder("drone_spaceport", "Era 4 Automated Drone Swarm & VTOL Shuttle Spaceport (e4_swarm, ~26m x 22m x 14.5m)")
    b.tech_pad(25.6, 21.6, 0.36, glow_mat="em_cyan")
    b.armor_hall(20.4, 15.6, 6.2, x=0, y=0.8, z0=0.36, shell_mat="ti_white", accent_mat="accent_cobalt", glow_mat="em_cyan", ribs_x=5, grp="hangar")
    # Twin Elevated Octagonal VTOL Magnetic Launch Pads on Roof (Z=6.85m) with Parked Tilt-Thruster Sci-Fi Cargo Shuttles!
    for px in (-5.6, 5.6):
        b.cyl(4.4, 0.36, x=px, y=0.8, z0=6.82, segs=8, mat="carbon_frame", grp="vtol_pads")
        b.pipe(3.95, 3.55, 0.10, x=px, y=0.8, z0=7.18, segs=16, mat="em_cyan", grp="vtol_pads")
        # Parked Autonomous Sci-Fi Tilt-Ducted-Fan Cargo Drone (`drone_spaceport/swarm_drones`)!
        b.sphere(1.25, x=px, y=0.8, z=7.95, segs=14, rings=10, scale=(0.85, 1.85, 0.52), mat="ti_white", grp="swarm_drones")
        b.sphere(0.65, x=px, y=-0.45, z=8.12, segs=12, rings=8, scale=(0.8, 1.2, 0.55), mat="cockpit_visor", grp="swarm_drones")
        for dx_f in (-1.75, 1.75):
            b.tube([(px, 0.8, 7.95), (px + dx_f, 0.8, 8.05)], r=0.14, mat="mech_dark", grp="swarm_drones")
            b.pipe(0.76, 0.58, 0.28, x=px + dx_f, y=0.8, z0=7.92, segs=14, mat="ti_pearl", grp="swarm_drones")
            b.pipe(0.58, 0.20, 0.08, x=px + dx_f, y=0.8, z0=8.02, segs=12, mat="em_cyan", grp="swarm_drones")
    # Rear Holographic Flight-Control Tower (+Y = +6.8) + Ground Maglev Logistics Ports!
    b.cyl(1.85, 5.4, x=0, y=6.6, z0=6.82, segs=12, mat="ti_white", grp="atc_spire")
    b.cyl(2.35, 1.45, x=0, y=6.6, z0=12.22, segs=12, mat="dome_glass", grp="atc_spire")
    b.cyl(2.55, 0.34, x=0, y=6.6, z0=13.67, segs=12, mat="ti_white", grp="atc_spire")
    b.port_maglev_rail(-10.2, 0.8, 0.36, face="-x", io="in")
    b.port_maglev_rail( 10.2, 0.8, 0.36, face="+x", io="out")
    return b.build()


def build_fut_gene_ascension_clinic():
    """Genetic Longevity & Bioprinting Ascension Medical Center (e4_gene_opt / e4_silicon_life, ~22m x 18m x 17.5m)."""
    b = FutureBuilder("gene_clinic", "Era 4 Genetic Optimization & Bioprinting Ascension Clinic (e4_gene_opt, ~22m x 18m x 17.5m)")
    b.tech_pad(21.6, 17.6, 0.34, glow_mat="em_emerald")
    b.armor_hall(16.6, 11.8, 6.8, x=0, y=0.8, z0=0.34, shell_mat="ti_white", accent_mat="ti_pearl", glow_mat="em_emerald", ribs_x=5, grp="clinic_hall")
    # Central Translucent Bio-Regeneration Atrium Cylinder containing a Sculpted Double-Helix DNA Sculpture!
    b.cyl(3.4, 9.6, x=0, y=-1.2, z0=7.14, segs=18, mat="cryo_glass", grp="dna_tower")
    pts_h1, pts_h2 = [], []
    for k in range(17):
        ang = k * 0.55
        hz = 7.5 + k * 0.54
        p1 = (math.cos(ang) * 1.65, -1.2 + math.sin(ang) * 1.65, hz)
        p2 = (-math.cos(ang) * 1.65, -1.2 - math.sin(ang) * 1.65, hz)
        pts_h1.append(p1)
        pts_h2.append(p2)
        if k % 2 == 0:
            b.tube([p1, p2], r=0.06, mat="em_cyan", grp="dna_helix")
    b.tube(pts_h1, r=0.14, mat="em_emerald", grp="dna_helix")
    b.tube(pts_h2, r=0.14, mat="ti_white", grp="dna_helix")
    b.cyl(3.75, 0.55, x=0, y=-1.2, z0=16.74, segs=18, mat="ti_white", grp="dna_tower")
    b.port_plasma_socket(-8.3, 0.8, 1.55, face="-x", plasma_mat="pl_nano", io="in")
    return b.build()


def build_fut_hydro_cycle_station():
    """Planetary Hydro-Cycle & Atmospheric Moisture Condenser Array (e4_terra_water, ~24m x 18m x 16.5m)."""
    b = FutureBuilder("hydro_station", "Era 4 Planetary Hydro-Cycle & Atmospheric Water Condenser (e4_terra_water, ~24m x 18m x 16.5m)")
    b.tech_pad(23.6, 17.6, 0.34, glow_mat="em_cyan")
    # Twin Open-Surface Blue Purification Basins (-Y) + 3 Electrostatic Cloud-Condenser Sail Spires (+Y)!
    for bx in (-5.2, 5.2):
        b.cyl(4.1, 1.35, x=bx, y=-3.2, z0=0.34, segs=18, mat="ti_white", grp="basins")
        b.cyl(3.7, 0.14, x=bx, y=-3.2, z0=1.62, segs=18, mat="water_eden", grp="basins")
        b.pipe(4.18, 3.92, 0.16, x=bx, y=-3.2, z0=1.55, segs=18, mat="em_cyan", grp="basins")
    for sx in (-6.8, 0.0, 6.8):
        b.cone(1.85, 0.55, 14.2, x=sx, y=3.8, z0=0.34, segs=12, mat="ti_pearl", grp="condensers")
        # Vertical electrostatic moisture-harvesting mesh wings
        b.box(3.8, 0.12, 9.6, x=sx, y=3.8, z0=3.4, mat="dome_glass", grp="condensers")
        b.pipe(1.45, 1.25, 0.24, x=sx, y=3.8, z0=11.8, segs=12, mat="em_cyan", grp="condensers")
    b.port_plasma_socket(-10.2, 3.8, 1.55, face="-x", plasma_mat="pl_he3", io="out")
    b.port_plasma_socket( 10.2, 3.8, 1.55, face="+x", plasma_mat="pl_he3", io="out")
    return b.build()


# ==============================================================================
# PART 2 — POST-SCARCITY FUSION, COLLIDER & DYSON SPACE INDUSTRY (10 ASSETS)
# ==============================================================================

def build_fut_tokamak_fusion_plant():
    """Controllable Helium-3 / D-T Tokamak Magnetic-Confinement Fusion Power Plant (e4_fusion_power, ~28m x 26m x 19m)."""
    b = FutureBuilder("tokamak", "Era 4 Controllable Tokamak Magnetic-Confinement Fusion Power Plant (e4_fusion_power, ~28m x 26m x 19m)")
    b.hex_pad(14.2, 0.40, glow_mat="em_cyan")
    # Outer Segmented Cryostat Pedestal Ring + 4 Graphene Thermal Radiator Wing Banks!
    b.cyl(10.4, 3.4, x=0, y=0, z0=0.40, segs=16, mat="carbon_frame", grp="cryostat_base")
    b.pipe(10.8, 9.8, 1.85, x=0, y=0, z0=1.05, segs=16, mat="ti_white", grp="cryostat_base")
    for k in range(4):
        ang = k * math.pi * 0.5 + math.pi * 0.25
        ux, uy = math.cos(ang), math.sin(ang)
        b.radiator_fin_bank(ux * 10.6, uy * 10.6, 0.45, count=6, spacing=0.48, fin_w=2.2, fin_h=4.2,
                            axis=("x" if k in (0, 2) else "y"), grp="radiators")

    # EXPOSED CUTAWAY / TRANSPARENT TOKAMAK TORUS CHAMBER + 12 D-SHAPED TOROIDAL SUPERCONDUCTING MAGNET COILS!
    z_torus = 7.4
    # Inner glowing 150-Million-Kelvin Fusion Plasma Torus (`tokamak/plasma_ring` — independent dynamic subnode!)
    b.torus_ring(6.2, 1.15, x=0, y=0, z=z_torus, segs=28, plane="xy", mat="pl_deut", grp="plasma_ring")
    b.torus_ring(6.2, 1.58, x=0, y=0, z=z_torus, segs=28, plane="xy", mat="cryo_glass", grp="vacuum_vessel")
    # 12 Giant D-Shaped Toroidal Field (TF) Superconducting Coils straddling the plasma torus!
    for c in range(12):
        ang = (c / 12.0) * math.pi * 2.0
        ux, uy = math.cos(ang), math.sin(ang)
        d_pts = [
            (ux * 2.8, uy * 2.8, z_torus - 3.6),
            (ux * 2.8, uy * 2.8, z_torus + 3.6),
            (ux * 6.2, uy * 6.2, z_torus + 3.8),
            (ux * 9.0, uy * 9.0, z_torus + 1.8),
            (ux * 9.0, uy * 9.0, z_torus - 1.8),
            (ux * 6.2, uy * 6.2, z_torus - 3.8),
            (ux * 2.8, uy * 2.8, z_torus - 3.6),
        ]
        b.tube(d_pts, r=0.38, mat=("ti_white" if c % 2 == 0 else "armor_slate"), grp="tf_coils")
    # Poloidal Field (PF) Horizontal Superconducting Ring Coils + Central Solenoid Spire rising to 18.8m!
    for pz, pr in [(z_torus - 3.4, 8.6), (z_torus + 3.4, 8.6), (z_torus + 4.8, 5.4)]:
        b.torus_ring(pr, 0.28, x=0, y=0, z=pz, segs=24, plane="xy", mat="supercond_cu", grp="pf_coils")
    b.cyl(2.35, 13.8, x=0, y=0, z0=3.8, segs=16, mat="ti_pearl", grp="central_solenoid")
    b.pipe(2.55, 2.25, 0.45, x=0, y=0, z0=15.6, segs=16, mat="em_amber", grp="central_solenoid")
    b.cone(2.4, 0.4, 1.6, x=0, y=0, z0=17.6, segs=16, mat="ti_white", grp="central_solenoid")

    # Standardized Cryo Helium-3 & Deuterium Input Sockets + QGP Power Plasma Output!
    b.port_plasma_socket(-11.2, -3.2, 1.65, face="-x", plasma_mat="pl_he3", io="in")
    b.port_plasma_socket(-11.2,  3.2, 1.65, face="-x", plasma_mat="pl_deut", io="in")
    b.port_plasma_socket( 11.2,  0.0, 1.65, face="+x", plasma_mat="pl_qgp", io="out")
    return b.build()


def build_fut_xray_cracker_cnt():
    """High-Energy X-Ray Catalytic Cracker & Carbon-Nanotube / Graphene CVD Plant (e3_x_crack / e4_graphene, ~24m x 18m x 17.5m)."""
    b = FutureBuilder("xray_cnt", "Era 4 X-Ray Catalytic Cracker & CNT/Graphene Synthesis Plant (e3_x_crack / e4_graphene, ~24m x 18m x 17.5m)")
    b.tech_pad(23.6, 17.6, 0.34, glow_mat="em_cyan")
    # Synchrotron X-Ray Beamline Source Hall (-X) + Twin Tall Plasma-CVD Carbon Nanotube Growth Towers (+X)
    b.armor_hall(12.2, 11.6, 6.8, x=-4.4, y=0.6, z0=0.34, shell_mat="ti_white", accent_mat="accent_cobalt", glow_mat="em_cyan", ribs_x=4, grp="xray_hall")
    for ty in (-3.2, 3.8):
        b.cyl(2.15, 13.8, x=5.6, y=ty, z0=0.34, segs=16, mat="carbon_frame", grp="cvd_towers")
        b.pipe(2.35, 2.05, 3.6, x=5.6, y=ty, z0=1.6, segs=16, mat="ti_white", grp="cvd_towers")
        b.pipe(2.35, 2.05, 4.2, x=5.6, y=ty, z0=8.8, segs=16, mat="ti_white", grp="cvd_towers")
        # Transparent quartz plasma-CVD growth zone mid-tower glowing violet-cyan!
        b.cyl(1.95, 2.9, x=5.6, y=ty, z0=5.4, segs=16, mat="cryo_glass", grp="cvd_towers")
        b.cyl(1.25, 2.8, x=5.6, y=ty, z0=5.45, segs=14, mat="em_violet", grp="cvd_towers")
        b.cone(2.3, 0.65, 2.6, x=5.6, y=ty, z0=14.14, segs=16, mat="ti_pearl", grp="cvd_towers")
        # Shielded X-ray beamline tube bridging hall into CVD growth zone
        b.tube([(-0.2, ty * 0.6, 4.8), (3.8, ty, 6.6)], r=0.38, mat="supercond_cu", grp="beamlines")
    b.port_plasma_socket(-10.5, 0.6, 1.60, face="-x", plasma_mat="pl_sf6", io="in")
    b.port_maglev_rail(9.2, 0.3, 0.34, face="+x", io="out")
    return b.build()


def build_fut_superheavy_foundry():
    """Island-of-Stability Superheavy Element & Room-Temp Superconductor Foundry (e4_superheavy / e4_rt_super, ~24m x 20m x 16m)."""
    b = FutureBuilder("superheavy_fab", "Era 4 Superheavy Element & Room-Temp Superconductor Foundry (e4_superheavy, ~24m x 20m x 16m)")
    b.tech_pad(23.6, 19.6, 0.36, glow_mat="em_amber")
    b.armor_hall(17.8, 13.6, 7.8, x=0, y=1.2, z0=0.36, shell_mat="comp_grey", accent_mat="accent_amber", glow_mat="em_amber", ribs_x=5, grp="foundry")
    # Heavy Ion-Beam Isotope Target Dome atop roof + 4 Copper Superconducting Levitation Coils!
    b.cyl(4.6, 2.8, x=0, y=1.2, z0=8.16, segs=16, mat="carbon_frame", grp="ion_dome")
    b.sphere(4.5, x=0, y=1.2, z=10.96, segs=18, rings=10, scale=(1.0, 1.0, 0.72), mat="ti_white", grp="ion_dome")
    b.torus_ring(4.8, 0.24, x=0, y=1.2, z=10.2, segs=24, plane="xy", mat="supercond_cu", grp="ion_dome")
    b.radiator_fin_bank(0, -7.2, 0.45, count=9, spacing=0.65, fin_w=1.9, fin_h=3.6, axis="x", grp="radiators")
    b.port_maglev_rail(-8.9, 1.2, 0.36, face="-x", io="in")
    b.port_maglev_rail( 8.9, 1.2, 0.36, face="+x", io="out")
    return b.build()


def build_fut_nano_universal_fab():
    """Nanobot Molecular Universal Replicator & Atomic Printer (e4_nanobot / Satisfactory Quantum Encoder aesthetic, ~24m x 18m x 14.5m)."""
    b = FutureBuilder("nano_fab", "Era 4 Nanobot Molecular Universal Printer & Replicator (e4_nanobot, ~24m x 18m x 14.5m)")
    b.tech_pad(23.6, 17.6, 0.36, glow_mat="em_emerald")
    # Twin Flank Cleanroom Control Bays framing an Open Central Glass Atomic-Printing Gantry Chamber!
    for sx in (-7.2, 7.2):
        b.armor_hall(5.6, 13.2, 7.6, x=sx, y=0.4, z0=0.36, shell_mat="ti_white", accent_mat="accent_cobalt", glow_mat="em_emerald", ribs_x=2, grp="bays")
    # Central Transparent Atomic Fabrication Chamber + 4-Axis Overhead Laser/Nanobot Deposition Arms (`nano_fab/printer_head`)!
    b.box(8.8, 12.2, 0.45, x=0, y=0.4, z0=0.36, mat="carbon_frame", grp="chamber")
    b.box(8.6, 11.8, 6.8, x=0, y=0.4, z0=0.81, mat="cryo_glass", grp="chamber")
    b.box(14.8, 12.6, 0.95, x=0, y=0.4, z0=7.61, mat="ti_white", grp="gantry")
    # Central Nanobot Print Bed + Emerald Laser Emitter Ring & Articulated Emitter Nozzles!
    b.cyl(2.85, 0.42, x=0, y=0.4, z0=0.82, segs=16, mat="mech_dark", grp="printer_head")
    b.pipe(2.65, 2.35, 0.14, x=0, y=0.4, z0=1.24, segs=16, mat="em_emerald", grp="printer_head")
    b.cyl(1.45, 1.35, x=0, y=0.4, z0=5.8, segs=12, mat="ti_pearl", grp="printer_head")
    for k in range(4):
        ang = k * math.pi * 0.5 + 0.4
        ux, uy = math.cos(ang), math.sin(ang)
        b.tube([(ux * 3.2, 0.4 + uy * 3.2, 6.8), (ux * 1.2, 0.4 + uy * 1.2, 3.6)], r=0.16, mat="mech_dark", grp="printer_head")
        b.tube([(ux * 1.2, 0.4 + uy * 1.2, 3.6), (0, 0.4, 1.8)], r=0.05, mat="em_emerald", grp="printer_head")
    b.port_plasma_socket(0, 7.2, 1.60, face="+y", plasma_mat="pl_nano", io="in")
    b.port_maglev_rail(-10.0, 0.4, 0.36, face="-x", io="in")
    b.port_maglev_rail( 10.0, 0.4, 0.36, face="+x", io="out")
    return b.build()


def build_fut_giant_hadron_ring():
    """Miniature / Industrial Giant Hadron Ring Collider for Strangelet & QGP Production (e4_giant_acc / DSP Miniature Particle Collider, ~30m x 30m x 12m)."""
    b = FutureBuilder("hadron_ring", "Era 4 Industrial Hadron Ring Collider & Strangelet Synthesizer (e4_giant_acc, ~30m x 30m x 12m)")
    b.hex_pad(15.2, 0.38, glow_mat="em_amber")
    # Elevated 22m-Diameter Superconducting Accelerator Ring on 8 Support Pylons (DSP Particle Collider silhouette!)
    R = 10.8
    z_ring = 3.6
    for k in range(8):
        ang = k * math.pi * 0.25
        ux, uy = math.cos(ang), math.sin(ang)
        b.box(2.1, 2.4, 3.2, x=ux * R, y=uy * R, z0=0.38, mat="carbon_frame", grp="pylons", rot=(0, 0, math.degrees(ang)))
    # Main Armored Cryo-Accelerator Torus + Inner Exposed Glowing Golden QGP Beam Windows + 16 Blue/Gold Dipole Magnet Collars!
    b.torus_ring(R, 1.28, x=0, y=0, z=z_ring, segs=32, plane="xy", mat="ti_white", grp="ring_body")
    b.torus_ring(R, 1.34, x=0, y=0, z=z_ring + 0.35, segs=32, plane="xy", mat="pl_qgp", grp="beam_glow")
    for c in range(16):
        ang = (c / 16.0) * math.pi * 2.0
        ca, sa = math.cos(ang), math.sin(ang)
        p0 = (ca * R - sa * 0.35, sa * R + ca * 0.35, z_ring)
        p1 = (ca * R + sa * 0.35, sa * R - ca * 0.35, z_ring)
        b.tube([p0, p1], r=1.56, mat=("accent_cobalt" if c % 2 == 0 else "supercond_cu"), grp="dipole_magnets")
    # Central Collision Detector Hub + Radial Vacuum Beam Injection Arms!
    b.cyl(3.8, 7.6, x=0, y=0, z0=0.38, segs=12, mat="armor_slate", grp="detector")
    b.pipe(4.1, 3.6, 2.2, x=0, y=0, z0=4.2, segs=12, mat="ti_white", grp="detector")
    b.sphere(2.4, x=0, y=0, z=8.8, segs=16, rings=10, mat="cryo_gold", grp="detector")
    for k in range(4):
        ang = k * math.pi * 0.5
        b.tube([(math.cos(ang) * 3.6, math.sin(ang) * 3.6, z_ring), (math.cos(ang) * (R - 1.1), math.sin(ang) * (R - 1.1), z_ring)],
               r=0.45, mat="mech_dark", grp="detector")
    b.port_plasma_socket(-12.6, 0, 1.60, face="-x", plasma_mat="pl_deut", io="in")
    b.port_maglev_rail(12.2, 0, 0.38, face="+x", io="out")
    return b.build()


def build_fut_mini_antimatter_collider():
    """High-Intensity Positron / Antimatter Magnetic Trap Synthesizer (e4_mini_acc / e4_antimatter, ~24m x 20m x 14.5m)."""
    b = FutureBuilder("antimatter_trap", "Era 4 Positron & Antimatter Penning-Trap Synthesizer (e4_mini_acc / e4_antimatter, ~24m x 20m x 14.5m)")
    b.tech_pad(23.6, 19.6, 0.36, glow_mat="em_violet")
    # Linear Wakefield Laser Accelerator Spine (-X -> Center) + Towering Vertical Penning Magnetic-Confinement Bottle (+X = +4.2)!
    b.armor_hall(11.6, 8.6, 5.4, x=-4.8, y=0, z0=0.36, shell_mat="ti_white", accent_mat="armor_slate", glow_mat="em_violet", ribs_x=3, grp="linac")
    b.tube([(-1.0, 0, 3.2), (4.2, 0, 3.2)], r=0.68, mat="supercond_cu", grp="linac")
    # Giant Vertical Transparent Penning Antimatter Trap with Suspended Glowing Violet Antimatter Sphere (`antimatter_trap/core`)!
    px = 4.6
    b.cyl(4.8, 2.2, x=px, y=0, z0=0.36, segs=16, mat="carbon_frame", grp="penning_trap")
    b.cyl(3.2, 7.8, x=px, y=0, z0=2.56, segs=18, mat="cryo_glass", grp="penning_trap")
    b.sphere(1.25, x=px, y=0, z=6.45, segs=16, rings=12, mat="pl_anti", grp="core")
    for cz in (3.2, 5.2, 7.7, 9.7):
        b.pipe(3.65, 3.05, 0.48, x=px, y=0, z0=cz, segs=18, mat="supercond_cu", grp="penning_trap")
    for k in range(4):
        ang = k * math.pi * 0.5 + math.pi * 0.25
        ux, uy = math.cos(ang), math.sin(ang)
        b.tube([(px + ux * 4.4, uy * 4.4, 2.56), (px + ux * 3.8, uy * 3.8, 11.2)], r=0.32, mat="ti_white", grp="penning_trap")
    b.cyl(4.0, 1.8, x=px, y=0, z0=10.36, segs=16, mat="ti_white", grp="penning_trap")
    b.cone(2.2, 0.3, 2.2, x=px, y=0, z0=12.16, segs=12, mat="ti_pearl", grp="penning_trap")
    b.port_plasma_socket(-10.6, 0, 1.60, face="-x", plasma_mat="pl_qgp", io="in")
    b.port_plasma_socket(9.4, -2.6, 1.60, face="+x", plasma_mat="pl_anti", io="out")
    b.port_maglev_rail(9.4, 2.6, 0.36, face="+x", io="out")
    return b.build()


def build_fut_em_rail_ejector():
    """Dyson Sphere Program Iconic EM-Rail Solar-Sail Ejector Cannon (e4_dyson_sail, ~20m x 22m x 20.5m)!"""
    b = FutureBuilder("em_ejector", "Dyson Sphere Program EM-Rail Solar-Sail Mass-Driver Ejector (e4_dyson_sail, ~20m x 22m x 20.5m)")
    b.hex_pad(10.8, 0.38, glow_mat="em_cyan")
    # Heavy Azimuth Turntable Base Ring (`em_ejector/turret_yoke`) + Twin Massive Elevation Trunnion Towers!
    b.cyl(7.6, 1.65, x=0, y=0, z0=0.38, segs=20, mat="carbon_frame", grp="base_ring")
    b.pipe(7.9, 7.1, 0.95, x=0, y=0, z0=1.08, segs=20, mat="ti_white", grp="turret_yoke")
    for sx in (-3.6, 3.6):
        b.box(1.55, 4.8, 6.2, x=sx, y=1.4, z0=2.03, mat="ti_white", grp="turret_yoke")
        b.cyl(1.35, 1.85, x=sx, y=1.4, z0=6.8, segs=16, axis="x", mat="armor_slate", grp="turret_yoke")
        b.pipe(1.15, 0.85, 1.92, x=sx, y=1.4, z0=6.8, segs=16, mat="em_amber", grp="turret_yoke", rot=(0, 90, 0))
    # Rear Counterweight Capacitor Bank & Graphene Radiator Fins
    b.radiator_fin_bank(0, 6.2, 2.2, count=7, spacing=0.55, fin_w=2.0, fin_h=3.2, axis="x", grp="turret_yoke")

    # INDEPENDENT DYNAMIC SUBNODE: `em_ejector/rail_barrel` (19m Twin-Rail Electromagnetic Mass-Driver Barrel Elevated at 42°!)
    elev = math.radians(42.0)
    uy, uz = -math.cos(elev), math.sin(elev)
    p_ax = lambda s, dx=0.0, dz_n=0.0: (dx, 4.2 + uy * s + uz * dz_n, 4.6 + uz * s + (-uy) * dz_n)
    # Main dark carbon breach block + twin parallel titanium-white accelerator rails + glowing cyan Lorentz plasma slot!
    b.tube([p_ax(-1.5, 0, 0), p_ax(3.2, 0, 0)], r=1.45, mat="carbon_frame", grp="rail_barrel")
    for sx_r in (-0.95, 0.95):
        b.tube([p_ax(0.0, sx_r, 0.15), p_ax(17.8, sx_r, 0.15)], r=0.46, mat="ti_white", grp="rail_barrel")
        b.tube([p_ax(0.5, sx_r * 0.52, 0.15), p_ax(17.5, sx_r * 0.52, 0.15)], r=0.14, mat="em_cyan", grp="rail_barrel")
    # 7 Superconducting Copper Pulse-Accelerator Yoke Rings clamping the twin rails along the 18m barrel!
    for s_ring in (2.5, 5.0, 7.5, 10.0, 12.5, 15.0, 17.2):
        pa = p_ax(s_ring - 0.18)
        pb = p_ax(s_ring + 0.18)
        b.tube([pa, pb], r=1.42, mat=("supercond_cu" if int(s_ring) % 2 == 0 else "armor_slate"), grp="rail_barrel")
    # Folded Hexagonal Gold Solar-Sail Sabot Packet visible poised inside the launch breach!
    ps = p_ax(4.0, 0, 0.35)
    b.sphere(0.65, x=ps[0], y=ps[1], z=ps[2], segs=10, rings=8, scale=(0.8, 1.4, 0.5), mat="cryo_gold", grp="rail_barrel")
    b.port_maglev_rail(-7.8, 0, 0.38, face="-x", io="in")
    return b.build()


def build_fut_vertical_launch_silo():
    """Dyson Sphere Program Vertical Launching Silo for Small Carrier Dyson Rockets (e4_dyson_swarm, ~22m x 22m x 28m)."""
    b = FutureBuilder("dyson_silo", "Dyson Sphere Program Vertical Launching Silo & Dyson Carrier Rocket (e4_dyson_swarm, ~22m x 22m x 28m)")
    b.hex_pad(11.4, 0.40, glow_mat="em_amber")
    # Massive Hexagonal Armored Launch Collar with 3 Flame-Deflector Exhaust Trenches & Open Petal Blast Doors!
    b.cyl(7.8, 5.6, x=0, y=0, z0=0.40, segs=6, mat="armor_slate", grp="silo_base")
    b.pipe(8.2, 5.2, 1.4, x=0, y=0, z0=4.60, segs=12, mat="ti_white", grp="silo_base")
    b.pipe(5.4, 4.4, 0.35, x=0, y=0, z0=6.00, segs=16, mat="em_amber", grp="silo_base")
    # 3 Heavy Lattice Umbilical Gantry Towers surrounding the rocket up to Z=24.5m!
    for k in range(3):
        ang = k * (2.0 * math.pi / 3.0) + math.pi / 6.0
        ux, uy = math.cos(ang), math.sin(ang)
        b.tube([(ux * 6.8, uy * 6.8, 5.8), (ux * 5.2, uy * 5.2, 24.2)], r=0.48, mat="ti_white", grp="gantry_arms")
        b.tube([(ux * 8.4, uy * 8.4, 0.40), (ux * 6.8, uy * 6.8, 5.8)], r=0.55, mat="carbon_frame", grp="gantry_arms")
        for az in (10.5, 16.5, 22.0):
            r_cur = 6.8 - (az - 5.8) / 18.4 * 1.6
            b.tube([(ux * r_cur, uy * r_cur, az), (ux * 2.3, uy * 2.3, az)], r=0.22, mat="accent_amber", grp="gantry_arms")

    # INDEPENDENT DYNAMIC SUBNODE: `dyson_silo/carrier_rocket` (Heavy Reusable Dyson Frame Carrier Rocket poised for liftoff!)
    b.cyl(2.05, 13.5, x=0, y=0, z0=4.2, segs=20, mat="ti_white", grp="carrier_rocket")
    for bz in (6.5, 11.5, 16.8):
        b.pipe(2.12, 2.02, 0.65, x=0, y=0, z0=bz, segs=20, mat="carbon_frame", grp="carrier_rocket")
    # 4 Reusable Grid-Fins & Booster Thruster Pods
    for k in range(4):
        ang = k * math.pi * 0.5
        ux, uy = math.cos(ang), math.sin(ang)
        b.cone(0.85, 0.45, 4.8, x=ux * 2.2, y=uy * 2.2, z0=4.0, segs=12, mat="ti_pearl", grp="carrier_rocket")
        b.box(0.85, 0.85, 0.14, x=ux * 2.35, y=uy * 2.35, z0=16.4, mat="mech_dark", grp="carrier_rocket")
    # Payload Fairing housing Dyson Sphere Structural Nodes (Z = 17.7 -> 27.8m)!
    b.cyl(2.25, 4.6, x=0, y=0, z0=17.7, segs=20, mat="ti_white", grp="carrier_rocket")
    b.pipe(2.30, 2.20, 0.35, x=0, y=0, z0=19.8, segs=20, mat="em_cyan", grp="carrier_rocket")
    b.cone(2.25, 0.16, 5.4, x=0, y=0, z0=22.3, segs=20, mat="ti_white", grp="carrier_rocket")
    b.sphere(0.22, x=0, y=0, z=27.7, segs=10, rings=8, mat="em_amber", grp="carrier_rocket")

    b.port_maglev_rail(-9.2, 0, 0.40, face="-x", io="in")
    b.port_plasma_socket(9.2, 0, 1.65, face="+x", plasma_mat="pl_anti", io="in")
    return b.build()


def build_fut_vacuum_radiator_array():
    """Deep-Space / Planetary Megawatt Graphene Droplet & Wing Thermal Radiator Array (~26m x 16m x 17.5m)."""
    b = FutureBuilder("radiator_array", "Era 4 Megawatt Graphene Thermal-Rejection Radiator Wing Array (~26m x 16m x 17.5m)")
    b.tech_pad(25.6, 15.6, 0.34, glow_mat="em_amber")
    # Central Cryo Heat-Exchanger Manifold Spine + 3 Pairs of Towering Deployed Graphene Thermal Wing Panels!
    b.armor_hall(20.6, 4.6, 3.8, x=0, y=0, z0=0.34, shell_mat="armor_slate", accent_mat="accent_amber", glow_mat="em_amber", ribs_x=5, grp="manifold")
    for wx in (-6.8, 0.0, 6.8):
        b.cyl(0.65, 13.8, x=wx, y=0, z0=4.14, segs=12, mat="ti_white", grp="masts")
        b.pipe(0.74, 0.60, 0.28, x=wx, y=0, z0=10.5, segs=12, mat="pl_qgp", grp="masts")
        for sy, sgn in [(-3.6, -1), (3.6, 1)]:
            # Graphene maroon-black thermal radiation sail framed by titanium truss & glowing orange heat-pipe header!
            b.box(3.8, 5.4, 0.14, x=wx, y=sy, z0=10.8, mat="rad_graphene", grp="wings", rot=(0, 18, 0))
            b.tube([(wx, 0, 6.2), (wx, sy + sgn * 2.5, 6.2)], r=0.14, mat="ti_pearl", grp="wings")
            b.tube([(wx, 0, 15.8), (wx, sy + sgn * 2.5, 15.8)], r=0.14, mat="ti_pearl", grp="wings")
            for hz in (7.8, 9.8, 11.8, 13.8):
                b.box(0.18, 5.2, 1.65, x=wx, y=sy, z0=hz, mat="rad_graphene", grp="wings")
            b.tube([(wx, 0.6 * sgn, 11.0), (wx, sy + sgn * 2.2, 11.0)], r=0.09, mat="em_amber", grp="wings")
    b.port_plasma_socket(-10.3, 0, 1.60, face="-x", plasma_mat="pl_qgp", io="in")
    b.port_plasma_socket( 10.3, 0, 1.60, face="+x", plasma_mat="pl_he3", io="out")
    return b.build()


def build_fut_interstellar_logistics_tower():
    """Dyson Sphere Program Iconic Interstellar Logistics Station (ILS Tower with Drone Docking Ring & Cargo Vessels, ~22m x 22m x 42m)!"""
    b = FutureBuilder("ils_tower", "Dyson Sphere Program Interstellar Logistics Station (ILS Tower, 6 Maglev Ports & Orbital Vessels, ~22m x 22m x 42m)")
    b.hex_pad(11.6, 0.42, glow_mat="em_cyan")
    # Ground 6-Port Automated Maglev Cargo Distribution Base (DSP signature multi-belt base!)
    b.cyl(8.4, 5.2, x=0, y=0, z0=0.42, segs=12, mat="carbon_frame", grp="cargo_base")
    b.pipe(8.8, 7.9, 3.6, x=0, y=0, z0=1.10, segs=12, mat="ti_white", grp="cargo_base")
    for face_x, io_t in [(-8.6, "in"), (8.6, "out")]:
        for py in (-2.8, 2.8):
            b.port_maglev_rail(face_x, py, 0.42, face=("-x" if face_x < 0 else "+x"), io=io_t)

    # Tall Tri-Pylon Tapered Superconducting Inductive Charging Spire (Z = 5.6 -> 36.5m)!
    b.cyl(2.4, 31.5, x=0, y=0, z0=5.62, segs=12, mat="armor_slate", grp="spire")
    for cz in (10.5, 15.5, 20.5, 25.5):
        b.pipe(2.75, 2.35, 0.42, x=0, y=0, z0=cz, segs=16, mat="em_cyan", grp="spire")
    for k in range(3):
        ang = k * (2.0 * math.pi / 3.0)
        ux, uy = math.cos(ang), math.sin(ang)
        b.tube([(ux * 6.8, uy * 6.8, 5.6), (ux * 4.2, uy * 4.2, 29.8)], r=0.58, mat="ti_white", grp="spire")

    # HIGH-ALTITUDE ORBITAL VESSEL & LOGISTICS DRONE DOCKING CROWN (Z = 29.8 -> 41.8m) WITH 3 DOCKED INTERSTELLAR CARGO VESSELS!
    b.pipe(7.4, 3.8, 1.45, x=0, y=0, z0=29.8, segs=18, mat="ti_white", grp="dock_ring")
    b.pipe(7.6, 7.2, 0.28, x=0, y=0, z0=30.4, segs=18, mat="em_cyan", grp="dock_ring")
    for k in range(3):
        ang = k * (2.0 * math.pi / 3.0) + math.pi / 3.0
        vx, vy = math.cos(ang) * 6.2, math.sin(ang) * 6.2
        deg = math.degrees(ang) + 90
        # Docked DSP Interstellar Logistics Vessel (`ils_tower/vessels` — independent dynamic subnode!)
        b.box(1.65, 4.2, 1.25, x=vx, y=vy, z0=31.4, mat="ti_pearl", grp="vessels", rot=(0, 0, deg))
        b.box(2.85, 1.4, 0.22, x=vx, y=vy, z0=31.9, mat="accent_cobalt", grp="vessels", rot=(0, 0, deg))
        b.sphere(0.45, x=vx, y=vy, z=32.0, segs=10, rings=8, mat="em_amber", grp="vessels")
    # Crown Super-Capacitor Beacon Dome
    b.cone(3.6, 0.35, 8.8, x=0, y=0, z0=31.25, segs=12, mat="ti_white", grp="crown")
    b.sphere(0.65, x=0, y=0, z=40.3, segs=12, rings=10, mat="em_cyan", grp="crown")
    return b.build()


# ==============================================================================
# PART 3 — SCI-FI CONTACTLESS MAGLEV RAILS & TRANSPARENT PLASMA PIPES (6 ASSETS)
# ==============================================================================

def build_fut_pipe_maglev_straight():
    """8m Contactless Superconducting Maglev Logistics Rail Module (glowing cyan levitation coils + floating pallet)."""
    b = FutureBuilder("maglev_rail", "Era 4 Contactless Superconducting Maglev Logistics Guideway (8m Straight)")
    for sx in (-3.0, 0.0, 3.0):
        b.box(0.46, 2.05, 0.14, x=sx, y=0, z0=0, mat="base_dark", grp="supports")
        for sy in (-0.72, 0.72):
            b.tube([(sx, sy * 1.15, 0.14), (sx, sy * 0.92, 1.08)], r=0.09, mat="ti_pearl", grp="supports")
        b.box(0.32, 1.85, 0.18, x=sx, y=0, z0=0.98, mat="carbon_frame", grp="supports")
    # Sleek Titanium-White Side Fairings + Dark Carbon Linear-Motor Bed + Twin Glowing Cyan Meissner Levitation Rails!
    b.box(8.0, 1.44, 0.16, x=0, y=0, z0=1.12, mat="carbon_frame", grp="stator")
    b.box(8.0, 0.22, 0.06, x=0, y=0, z0=1.28, mat="supercond_cu", grp="stator")
    for sy in (-0.82, 0.82):
        b.box(8.0, 0.18, 0.34, x=0, y=sy, z0=1.08, mat="ti_white", grp="fairing")
        b.box(8.0, 0.10, 0.08, x=0, y=sy * 0.78, z0=1.28, mat="em_cyan", grp="coils")
    # Floating Contactless Magnetic Carrier Sled hovering 0.16m in mid-air above the rail!
    b.box(1.35, 1.18, 0.12, x=0, y=0, z0=1.48, mat="ti_pearl", grp="hover_sled")
    b.box(1.25, 1.08, 0.05, x=0, y=0, z0=1.43, mat="em_cyan", grp="hover_sled")
    return b.build()


def build_fut_pipe_maglev_curve():
    """90-Degree Curved Contactless Superconducting Maglev Guideway."""
    b = FutureBuilder("maglev_curve", "Era 4 90-Degree Contactless Superconducting Maglev Curve")
    cx, cy, r_mid, segs = 2.5, -2.5, 3.2, 8
    pts_in, pts_out, pts_cu = [], [], []
    for i in range(segs + 1):
        ang = math.pi * 0.5 + (i / segs) * math.pi * 0.5
        ca, sa = math.cos(ang), math.sin(ang)
        pts_in.append((cx + ca * (r_mid - 0.62), cy + sa * (r_mid - 0.62), 1.30))
        pts_out.append((cx + ca * (r_mid + 0.62), cy + sa * (r_mid + 0.62), 1.30))
        pts_cu.append((cx + ca * r_mid, cy + sa * r_mid, 1.28))
    b.tube(pts_in, r=0.06, mat="em_cyan", grp="coils")
    b.tube(pts_out, r=0.06, mat="em_cyan", grp="coils")
    b.tube(pts_cu, r=0.10, mat="supercond_cu", grp="stator")
    for i in range(segs):
        a0 = math.pi * 0.5 + (i / segs) * math.pi * 0.5
        a1 = math.pi * 0.5 + ((i + 1) / segs) * math.pi * 0.5
        am = 0.5 * (a0 + a1)
        deg = math.degrees(am)
        slen = r_mid * (a1 - a0) + 0.16
        b.box(1.52, slen, 0.16, x=cx + math.cos(am) * r_mid, y=cy + math.sin(am) * r_mid, z0=1.12, mat="carbon_frame", grp="stator", rot=(0, 0, deg))
        for dr in (-0.82, 0.82):
            b.box(0.16, slen + 0.08, 0.34, x=cx + math.cos(am) * (r_mid + dr), y=cy + math.sin(am) * (r_mid + dr),
                  z0=1.08, mat="ti_white", grp="fairing", rot=(0, 0, deg))
        if i % 2 == 0:
            b.cyl(0.14, 1.12, x=cx + math.cos(am) * r_mid, y=cy + math.sin(am) * r_mid, z0=0, segs=10, mat="ti_pearl", grp="supports")
    return b.build()


def build_fut_pipe_maglev_splitter():
    """Quantum Telemetry 2-to-2 Contactless Maglev Splitter / Merger Gate (~4.6m x 4.6m x 3.5m)."""
    b = FutureBuilder("maglev_splitter", "Era 4 Quantum Maglev 2-to-2 Electromagnetic Diverter Gate (~4.6m x 4.6m x 3.5m)")
    b.tech_pad(4.5, 4.5, 0.24, glow_mat="em_cyan")
    for sy in (-1.12, 1.12):
        b.box(4.5, 1.44, 0.16, x=0, y=sy, z0=1.10, mat="carbon_frame", grp="rails")
        for dy_c in (-0.56, 0.56):
            b.box(4.5, 0.09, 0.07, x=0, y=sy + dy_c, z0=1.26, mat="em_cyan", grp="rails")
    # Sleek Titanium-White Portal Bridge with Transparent Top Window exposing Superconducting Vector Coils!
    for sy_p in (-2.05, 0.0, 2.05):
        b.box(2.1, 0.32, 2.55, x=0, y=sy_p, z0=0.24, mat="ti_white", grp="portal")
    b.box(2.25, 4.4, 0.38, x=0, y=0, z0=2.68, mat="ti_white", grp="portal")
    b.box(1.85, 3.8, 0.16, x=0, y=0, z0=3.06, mat="dome_glass", grp="portal")
    b.torus_ring(0.75, 0.09, x=0, y=-1.1, z=2.15, segs=16, plane="xy", mat="supercond_cu", grp="coils")
    b.torus_ring(0.75, 0.09, x=0, y= 1.1, z=2.15, segs=16, plane="xy", mat="supercond_cu", grp="coils")
    for sx in (-1.15, 1.15):
        b.box(0.08, 1.32, 0.16, x=sx, y=-1.12, z0=2.45, mat="em_cyan", grp="leds")
        b.box(0.08, 1.32, 0.16, x=sx, y= 1.12, z0=2.45, mat="em_amber", grp="leds")
    return b.build()


def build_fut_pipe_plasma_straight():
    """8m Magnetic-Confinement Transparent Energy/Plasma Pipe Module (with Helmholtz Pinch Coils & Glowing Core)."""
    b = FutureBuilder("plasma_pipe", "Era 4 Magnetic-Confinement Transparent Plasma Conduit (8m Straight)")
    for sx in (-2.8, 2.8):
        b.box(0.55, 1.15, 0.18, x=sx, y=0, z0=0, mat="base_dark", grp="supports")
        b.box(0.24, 0.72, 1.15, x=sx, y=0, z0=0.18, mat="ti_pearl", grp="supports")
    b.plasma_pipe_seg(-4.0, 0, 1.55, 4.0, 0, 1.55, r=0.38, plasma_mat="pl_anti", coils=5, grp="conduit")
    for sx in (-3.92, 3.92):
        b.tube([(sx - 0.07, 0, 1.55), (sx + 0.07, 0, 1.55)], r=0.56, mat="ti_white", grp="flanges")
    return b.build()


def build_fut_pipe_plasma_elbow():
    """90-Degree Magnetic-Confinement Transparent Plasma Elbow with Toroidal Bending Magnet."""
    b = FutureBuilder("plasma_elbow", "Era 4 90-Degree Magnetic-Confinement Plasma Elbow")
    b.box(0.85, 0.85, 0.22, x=0, y=0, z0=0, mat="base_dark", grp="supports")
    b.cyl(0.22, 1.15, x=0, y=0, z0=0.22, segs=12, mat="ti_pearl", grp="supports")
    b.plasma_pipe_seg(-2.6, 0, 1.55, -0.45, 0, 1.55, r=0.38, plasma_mat="pl_deut", coils=2, grp="conduit")
    b.plasma_pipe_seg(0, 0.45, 1.55, 0, 2.6, 1.55, r=0.38, plasma_mat="pl_deut", coils=2, grp="conduit")
    b.sphere(0.56, x=0, y=0, z=1.55, segs=16, rings=12, mat="ti_white", grp="knuckle")
    b.torus_ring(0.60, 0.08, x=0, y=0, z=1.55, segs=16, plane="xy", mat="em_cyan", grp="knuckle")
    return b.build()


def build_fut_pipe_manifold_rack():
    """Double-Deck Overhead 6-Plasma Magnetic-Confinement Pipe Bridge (showing all 6 glowing sci-fi media side-by-side!)."""
    b = FutureBuilder("plasma_rack", "Era 4 Overhead 6-Color Magnetic-Confinement Plasma Conduit Bridge (10m Span)")
    for sx in (-4.4, 4.4):
        for sy in (-2.5, 2.5):
            b.box(0.68, 0.68, 0.36, x=sx, y=sy, z0=0, mat="base_dark", grp="portal")
            b.tube([(sx, sy, 0.36), (sx, sy * 0.92, 6.8)], r=0.22, mat="ti_white", grp="portal")
        b.box(0.36, 5.2, 0.32, x=sx, y=0, z0=4.65, mat="carbon_frame", grp="portal")
        b.box(0.36, 5.2, 0.32, x=sx, y=0, z0=6.35, mat="carbon_frame", grp="portal")
    # ALL 6 ERA 4 GLOWING PLASMA / CRYO FLUID MEDIA RUNNING OVERHEAD IN TRANSPARENT MAGNETIC-CONFINEMENT TUBES!
    cfg = [
        (-1.45, 5.32, "pl_he3"),   # Helium-3 (Ice Blue)
        ( 0.00, 5.32, "pl_deut"),  # Deuterium-Tritium (Electric Cyan)
        ( 1.45, 5.32, "pl_anti"),  # Antimatter Stream (Luminous Violet-Pink)
        (-1.45, 7.02, "pl_qgp"),   # QGP / Dyson Energy Plasma (Golden Amber)
        ( 0.00, 7.02, "pl_nano"),  # Nanobot Colloid (Emerald-Silver)
        ( 1.45, 7.02, "pl_sf6"),   # SF6 Terraforming Gas (Warm Orange)
    ]
    for py, pz, pm in cfg:
        b.plasma_pipe_seg(-5.0, py, pz, 5.0, py, pz, r=0.33, plasma_mat=pm, coils=4, grp="conduits")
    return b.build()


FUTURE_CITY_INDUSTRY_SPECS = [
    # --- 8 Sci-Fi City, Biosphere & Terraforming Buildings ---
    {"id": "fut_arcology_lifetree", "name": "四代生命之树垂直生态城", "en": "4th-Gen Vertical Lifetree Arcology", "category": "fut_city", "techIds": ["e4_eden", "e4_terra_bio"], "techLabel": "未来都市 · 垂直生态巨构", "roleId": "r48_eden_citizen", "footprint": [30.4, 30.4], "dynamicHooks": ["lifetree/crown"], "desc": "参考《纪元2205》生态城：六根流线钛白外骨骼根系拱卫核心玻璃井，五层螺旋悬挑15座空中花园居住舱与量子集露塔冠。", "builder": build_fut_arcology_lifetree},
    {"id": "fut_holo_quantum_nexus", "name": "全息科研与量子超算中枢", "en": "Holographic Lab & Cryo-Quantum Nexus", "category": "fut_city", "techIds": ["e3_quantum", "e4_silicon_life"], "techLabel": "未来科研 · 极低温量子计算", "roleId": "r44_quantum_tech", "footprint": [24.4, 24.4], "dynamicHooks": ["quantum_nexus/holo_rings"], "desc": "中央透明极低温杜瓦腔内悬吊四层镀金稀释制冷量子吊灯与双轨全息光环，外围配四翼石墨烯散热阵列与磁悬浮接口。", "builder": build_fut_holo_quantum_nexus},
    {"id": "fut_maglev_transit_hub", "name": "超导磁悬浮无接触交通枢纽", "en": "Contactless Superconducting Maglev Hub", "category": "fut_city", "techIds": ["e4_rt_super", "e4_eden"], "techLabel": "未来交通 · 无接触超导磁浮", "roleId": "r48_eden_citizen", "footprint": [37.6, 23.6], "dynamicHooks": ["maglev_hub/maglev_train"], "desc": "椭圆钛白肋拱+蓝玻天幕覆盖二层无接触迈斯纳青光磁悬浮导轨，一列流线型钛白磁浮胶囊列车悬浮0.24m静谧停靠。", "builder": build_fut_maglev_transit_hub},
    {"id": "fut_exo_geodesic_dome", "name": "六边形测地线外星生态穹顶", "en": "Planetary Geodesic Biosphere Dome", "category": "fut_city", "techIds": ["e4_terra_bio", "e4_eden"], "techLabel": "行星改造 · 封闭生物圈穹顶", "roleId": "r45_terraformer", "footprint": [32.8, 32.8], "dynamicHooks": ["geodesic_dome/crown"], "desc": "参考《火星求生》《艾文殖民地》：三角测地线钛白刚架与高透玻璃球壳，内见微缩生态林地、湖泊、科研尖塔与双气闸舱。", "builder": build_fut_exo_geodesic_dome},
    {"id": "fut_sf6_atmo_processor", "name": "行星大气与温室气体调节塔", "en": "Planetary SF6 Atmosphere Processor", "category": "fut_city", "techIds": ["e4_terra_atmo"], "techLabel": "行星改造 · SF6 温室增温", "roleId": "r45_terraformer", "footprint": [23.6, 21.6], "dynamicHooks": ["atmo_processor/plume_ring"], "desc": "对应 e4_terra_atmo：三联涡轮吸气洗涤器、双液态SF6球罐与29m双曲热羽流电离排放巨塔（顶冠琥珀等离子环）。", "builder": build_fut_sf6_atmo_processor},
    {"id": "fut_drone_swarm_spaceport", "name": "无人蜂群亚轨道垂直起降港", "en": "Automated Drone Swarm VTOL Spaceport", "category": "fut_city", "techIds": ["e4_swarm"], "techLabel": "未来物流 · 亚轨道蜂群穿梭", "roleId": "r42_astronaut", "footprint": [25.6, 21.6], "dynamicHooks": ["drone_spaceport/swarm_drones"], "desc": "对应 e4_swarm：屋顶双八角形青光电磁起降台停靠两架倾转涵道重型科幻穿梭无人机，后立全息空管塔与地面磁浮接口。", "builder": build_fut_drone_swarm_spaceport},
    {"id": "fut_gene_ascension_clinic", "name": "基因飞升与生物打印医疗院", "en": "Genetic Ascension & Bioprinting Center", "category": "fut_city", "techIds": ["e4_gene_opt", "e4_silicon_life"], "techLabel": "未来民生 · 基因优化与长寿", "roleId": "r48_eden_citizen", "footprint": [21.6, 17.6], "dynamicHooks": ["gene_clinic/dna_helix"], "desc": "对应 e4_gene_opt：钛白复合洁净院区上方耸立透明生物再生中庭塔，内部悬浮双螺旋发光DNA基因链雕塑与纳米输入管口。", "builder": build_fut_gene_ascension_clinic},
    {"id": "fut_hydro_cycle_station", "name": "行星水循环与静电凝水阵列", "en": "Planetary Hydro-Cycle Condenser Array", "category": "fut_city", "techIds": ["e4_terra_water"], "techLabel": "行星改造 · 水汽循环净化", "roleId": "r45_terraformer", "footprint": [23.6, 17.6], "dynamicHooks": ["hydro_station/condensers"], "desc": "对应 e4_terra_water：三座15m静电云雾捕集翼塔搭配双圆形生态净水沉淀池与超导输水管口。", "builder": build_fut_hydro_cycle_station},

    # --- 10 Post-Scarcity Fusion, Collider & Deep-Space Industrial Facilities ---
    {"id": "fut_tokamak_fusion_plant", "name": "托卡马克可控核聚变发电站", "en": "Tokamak Magnetic-Confinement Fusion Plant", "category": "fut_industry", "techIds": ["e4_fusion_power", "e4_lunar_he3"], "techLabel": "终极能源 · 氦-3/氘氚可控聚变", "roleId": "r43_fusion_phys", "footprint": [28.4, 28.4], "dynamicHooks": ["tokamak/plasma_ring"], "desc": "对应 e4_fusion_power：半透真空环形室直显内部1.5亿度电光青聚变等离子体环，12组D型超导环向场磁体线圈与四翼石墨烯散热阵。", "builder": build_fut_tokamak_fusion_plant},
    {"id": "fut_xray_cracker_cnt", "name": "X射线裂解与碳纳米管合成厂", "en": "X-Ray Cracker & CNT/Graphene CVD Plant", "category": "fut_industry", "techIds": ["e3_x_crack", "e4_graphene"], "techLabel": "四代材料 · 碳纳米管与石墨烯", "roleId": "r40_nano_eng", "footprint": [23.6, 17.6], "dynamicHooks": ["xray_cnt/cvd_towers"], "desc": "对应 e3_x_crack / e4_graphene：同步辐射X射线束流室衔接双座透明紫青等离子体CVD碳纳米管垂直生长塔。", "builder": build_fut_xray_cracker_cnt},
    {"id": "fut_superheavy_foundry", "name": "稳定岛超重元素常温超导厂", "en": "Superheavy Element & RT-Superconductor Fab", "category": "fut_industry", "techIds": ["e4_superheavy", "e4_rt_super"], "techLabel": "四代材料 · 稳定岛常温超导", "roleId": "r43_fusion_phys", "footprint": [23.6, 19.6], "dynamicHooks": ["superheavy_fab/ion_dome"], "desc": "对应 e4_superheavy / e4_rt_super：重离子束轰击同位素靶穹顶、外露紫铜超导悬浮环与九联石墨烯散热翅片组。", "builder": build_fut_superheavy_foundry},
    {"id": "fut_nano_universal_fab", "name": "纳米机器人分子通用重构厂", "en": "Nanobot Molecular Universal Printer", "category": "fut_industry", "techIds": ["e4_nanobot"], "techLabel": "后稀缺工业 · 原子级通用打印", "roleId": "r40_nano_eng", "footprint": [23.6, 17.6], "dynamicHooks": ["nano_fab/printer_head"], "desc": "对应 e4_nanobot /《幸福工厂》T9：双翼洁净舱拱卫中央全透明原子重构室，内设四轴激光纳米沉积机械臂与翡翠光束。", "builder": build_fut_nano_universal_fab},
    {"id": "fut_giant_hadron_ring", "name": "强子环形加速器（奇异子工厂）", "en": "Industrial Hadron Ring Collider", "category": "fut_industry", "techIds": ["e4_giant_acc", "e4_qgp"], "techLabel": "高能物理 · 夸克胶子与奇异子", "roleId": "r43_fusion_phys", "footprint": [30.4, 30.4], "dynamicHooks": ["hadron_ring/beam_glow"], "desc": "参考《戴森球计划》微型粒子对撞机：22m直径架空超导加速环配16组蓝铜二极磁体箍环、金黄QGP束流视窗与中央金球探测器。", "builder": build_fut_giant_hadron_ring},
    {"id": "fut_mini_antimatter_collider", "name": "反物质潘宁磁阱合成器", "en": "Positron & Antimatter Penning-Trap Plant", "category": "fut_industry", "techIds": ["e4_mini_acc", "e4_antimatter"], "techLabel": "反物质工业 · 正电子磁约束捕获", "roleId": "r43_fusion_phys", "footprint": [23.6, 19.6], "dynamicHooks": ["antimatter_trap/core"], "desc": "对应 e4_mini_acc / e4_antimatter：尾波场激光直线加速器注入高耸透明潘宁超导磁阱塔，内部悬浮紫粉发光反物质球核。", "builder": build_fut_mini_antimatter_collider},
    {"id": "fut_em_rail_ejector", "name": "戴森云电磁轨道太阳帆弹射器", "en": "DSP EM-Rail Solar-Sail Mass-Driver Ejector", "category": "fut_industry", "techIds": ["e4_dyson_sail"], "techLabel": "戴森工程 · 电磁轨道弹射炮", "roleId": "r41_megastruct", "footprint": [21.6, 21.6], "dynamicHooks": ["em_ejector/turret_yoke", "em_ejector/rail_barrel"], "desc": "致敬《戴森球计划》核心地标：全向方位转台与双耳轴支座托举42°仰角19m双轨七磁轭电磁质量投射炮，膛内待发金箔太阳帆。", "builder": build_fut_em_rail_ejector},
    {"id": "fut_vertical_launch_silo", "name": "戴森球组件垂直火箭发射井", "en": "DSP Vertical Launching Silo & Carrier Rocket", "category": "fut_industry", "techIds": ["e4_dyson_swarm", "e4_dyson_sphere"], "techLabel": "戴森工程 · 运载火箭垂直发射", "roleId": "r41_megastruct", "footprint": [22.8, 22.8], "dynamicHooks": ["dyson_silo/carrier_rocket"], "desc": "致敬《戴森球计划》垂直发射井：六角装甲导流井座与三座脐带勤务塔环抱24m可回收栅格翼戴森框架重型运载火箭。", "builder": build_fut_vertical_launch_silo},
    {"id": "fut_vacuum_radiator_array", "name": "深空巨型石墨烯热辐射阵列", "en": "Megawatt Graphene Thermal Radiator Array", "category": "fut_industry", "techIds": ["e4_graphene", "e4_fusion_power"], "techLabel": "热控设施 · 兆瓦级真空散热翼", "roleId": "r41_megastruct", "footprint": [25.6, 15.6], "dynamicHooks": ["radiator_array/wings"], "desc": "参考《IXION》太空散热翼：中央换热母管耸立三对展开式暗红石墨烯高温辐射帆翼与橙光热管支路。", "builder": build_fut_vacuum_radiator_array},
    {"id": "fut_interstellar_logistics_tower", "name": "自动化星际物流塔（带运输船）", "en": "DSP Interstellar Logistics Station Tower", "category": "fut_industry", "techIds": ["e4_swarm", "e4_rt_super"], "techLabel": "星际物流 · 行星际货运中枢", "roleId": "r42_astronaut", "footprint": [23.2, 23.2], "dynamicHooks": ["ils_tower/vessels"], "desc": "致敬《戴森球计划》星际物流塔：底层四路磁悬浮货物收发港，42m三柱超导感应充电高塔顶部环泊3艘星际物流运输船。", "builder": build_fut_interstellar_logistics_tower},

    # --- 6 Contactless Maglev Rails & Transparent Plasma Conduit Modules ---
    {"id": "fut_pipe_maglev_straight", "name": "超导无接触磁悬浮物流轨(直段)", "en": "Contactless Superconducting Maglev Rail", "category": "fut_pipeline", "techIds": ["e4_rt_super"], "techLabel": "四代物流 · 迈斯纳悬浮导轨", "roleId": "r40_nano_eng", "footprint": [8.0, 2.1], "dynamicHooks": ["maglev_rail/hover_sled"], "desc": "钛白护边与碳黑直线电机定子床嵌双道青光超导悬浮线圈，磁浮载物托盘无接触悬空0.16m高速滑行。", "builder": build_fut_pipe_maglev_straight},
    {"id": "fut_pipe_maglev_curve", "name": "90°超导无接触磁悬浮弯轨", "en": "90-Degree Superconducting Maglev Curve", "category": "fut_pipeline", "techIds": ["e4_rt_super"], "techLabel": "四代物流 · 磁悬浮转向弯道", "roleId": "r40_nano_eng", "footprint": [5.2, 5.2], "dynamicHooks": ["maglev_curve/coils"], "desc": "90度弧形超导矢量导向磁悬浮轨道，内嵌紫铜同步定子母排与双侧青光磁约束导轨。", "builder": build_fut_pipe_maglev_curve},
    {"id": "fut_pipe_maglev_splitter", "name": "量子磁悬浮分流/合流门", "en": "Quantum Maglev 2-to-2 Diverter Gate", "category": "fut_pipeline", "techIds": ["e3_quantum", "e4_rt_super"], "techLabel": "四代物流 · 电磁矢量分流器", "roleId": "r44_quantum_tech", "footprint": [4.5, 4.5], "dynamicHooks": ["maglev_splitter/leds"], "desc": "双进双出无机械磨损电磁偏转分流门，顶部蓝玻天窗内露双超导矢量线圈，两侧配青/琥珀流向灯条。", "builder": build_fut_pipe_maglev_splitter},
    {"id": "fut_pipe_plasma_straight", "name": "磁约束透明等离子能量管(直段)", "en": "Magnetic-Confinement Transparent Plasma Pipe", "category": "fut_pipeline", "techIds": ["e4_fusion_power", "e4_antimatter"], "techLabel": "四代管网 · 磁约束发光导管", "roleId": "r43_fusion_phys", "footprint": [8.0, 1.4], "dynamicHooks": ["plasma_pipe/conduit"], "desc": "高硼硅真空透明外管内悬浮紫粉/电青发光等离子体束流，外箍五道暗色亥姆霍兹超导箍缩磁环。", "builder": build_fut_pipe_plasma_straight},
    {"id": "fut_pipe_plasma_elbow", "name": "90°磁偏转透明等离子弯管", "en": "90-Degree Magnetic-Confinement Plasma Elbow", "category": "fut_pipeline", "techIds": ["e4_fusion_power"], "techLabel": "四代管网 · 磁偏转弯头", "roleId": "r43_fusion_phys", "footprint": [3.6, 3.6], "dynamicHooks": ["plasma_elbow/knuckle"], "desc": "配备球形超导偏转磁节与发光环的90度透明磁约束等离子体/极低温流体转向管。", "builder": build_fut_pipe_plasma_elbow},
    {"id": "fut_pipe_manifold_rack", "name": "双层六色磁约束等离子架空管廊", "en": "Overhead 6-Color Plasma Conduit Bridge", "category": "fut_pipeline", "techIds": ["e4_fusion_power", "e4_antimatter"], "techLabel": "四代管网 · 六介质跨路管桥", "roleId": "r43_fusion_phys", "footprint": [10.0, 5.4], "dynamicHooks": ["plasma_rack/conduits"], "desc": "双层钛白龙门架空管桥并行承载氦-3(冰蓝)、氘氚(电青)、反物质(紫粉)、QGP等离子(金珀)、纳米胶体(翠银)、SF6(暖橙)六路发光导管。", "builder": build_fut_pipe_manifold_rack},
]
