# -*- coding: utf-8 -*-
"""
fut_assets_products.py — 14 High-Detail Era 4 Hard-Sci-Fi Quantum, Antimatter, Dyson & Terraforming Products
Used both on live Contactless Superconducting Maglev Logistics Rails and on the 360° Sci-Fi Product Turntable!
Strictly aligned with `科技树/data_era4_space.js` & `科技树/data_meta.js` Era 4 resources.
"""
import math
from sculta_fut_kit import FutureBuilder, f


def build_res_e4_cnt_graphene():
    """Carbon Nanotube Spools & Monocrystalline Graphene Hex-Lattice Cassette (`cnt` + `graphene`)."""
    b = FutureBuilder("res_cnt", "Era 4 Carbon Nanotube Spools & Monocrystalline Graphene Lattice Frame")
    b.tech_pad(1.85, 1.55, 0.12, glow_mat="em_cyan")
    # Twin Titanium-Flanged Braided Carbon-Nanotube Tether Spools (-Y)
    for sx in (-0.46, 0.46):
        b.cyl(0.32, 0.62, x=sx, y=-0.28, z0=0.44, segs=18, axis="y", mat="carbon_frame", grp="spools")
        for dy_f in (-0.31, 0.31):
            b.cyl(0.38, 0.05, x=sx, y=-0.28 + dy_f, z0=0.44, segs=18, axis="y", mat="ti_white", grp="spools")
        b.pipe(0.33, 0.30, 0.10, x=sx, y=-0.28, z0=0.44, segs=18, mat="em_cyan", grp="spools", rot=(90, 0, 0))
    # Upright Vacuum Cassette displaying a Iridescent Hexagonal Graphene Atomic Sheet (+Y)!
    b.box(1.52, 0.16, 1.12, x=0, y=0.44, z0=0.12, mat="ti_white", grp="cassette")
    b.box(1.32, 0.08, 0.92, x=0, y=0.44, z0=0.22, mat="cryo_glass", grp="cassette")
    for hx in (-0.36, 0.0, 0.36):
        for hz in (0.48, 0.84):
            b.pipe(0.18, 0.14, 0.10, x=hx, y=0.44, z0=hz, segs=6, mat="carbon_frame", grp="graphene_hex", rot=(90, 0, 0))
    return b.build()


def build_res_e4_polymer_composite():
    """Ultra-High-Molecular Metamaterial Armor Plates & Hex Honeycomb Core Case (`poly_mat`)."""
    b = FutureBuilder("res_polymat", "Era 4 Metamaterial Composite Armor Slabs & Honeycomb Core Rack")
    b.tech_pad(1.85, 1.50, 0.12, glow_mat="em_amber")
    # Sloped Titanium-White + Carbon-Weave Layered Ballistic Metamaterial Armor Panels on Transport Rack!
    b.box(1.55, 1.15, 0.14, x=0, y=0, z0=0.12, mat="carbon_frame", grp="rack")
    for i, ym in enumerate((-0.34, 0.0, 0.34)):
        sm = "ti_white" if i != 1 else "armor_slate"
        b.box(1.42, 0.16, 0.96, x=0, y=ym, z0=0.26, mat=sm, grp="plates", rot=(10, 0, 0))
        b.box(1.26, 0.18, 0.78, x=0, y=ym, z0=0.35, mat="cryo_gold", grp="plates", rot=(10, 0, 0))
        b.box(1.16, 0.20, 0.12, x=0, y=ym, z0=0.95, mat="em_cyan", grp="plates", rot=(10, 0, 0))
    return b.build()


def build_res_e4_supercond_coil():
    """Room-Temperature Superconductor Toroidal Coil Floating in Meissner Levitation (`rt_super` / `superheavy`)!"""
    b = FutureBuilder("res_supercond", "Era 4 Room-Temp Superconductor Coil Floating via Meissner Levitation")
    b.hex_pad(0.98, 0.14, glow_mat="em_cyan")
    b.cyl(0.72, 0.18, x=0, y=0, z0=0.14, segs=18, mat="carbon_frame", grp="cryo_pedestal")
    b.pipe(0.68, 0.42, 0.06, x=0, y=0, z0=0.32, segs=18, mat="em_cyan", grp="cryo_pedestal")
    # Contactless Floating Copper-Niobium & Titanium Toroidal Superconducting Solenoid hovering at Z = 0.78m!
    b.torus_ring(0.56, 0.16, x=0, y=0, z=0.82, segs=24, plane="xy", mat="supercond_cu", grp="floating_coil", tilt_x=16)
    b.torus_ring(0.56, 0.06, x=0, y=0, z=0.96, segs=24, plane="xy", mat="em_cyan", grp="floating_coil", tilt_x=16)
    for c in range(8):
        ang = c * math.pi * 0.25
        ca, sa = math.cos(ang), math.sin(ang)
        b.box(0.18, 0.24, 0.36, x=ca * 0.56, y=sa * 0.56, z0=0.64 + sa * 0.15, mat="ti_white", grp="floating_coil", rot=(16, 0, math.degrees(ang)))
    return b.build()


def build_res_e4_quantum_chip():
    """Topological Optical/Quantum Processor Core & Golden Josephson Qubit Die (`q_chip` / DSP Quantum Chip!)."""
    b = FutureBuilder("res_qchip", "Era 4 Topological Quantum Processor & Photonic Qubit Core")
    b.tech_pad(1.75, 1.75, 0.14, glow_mat="em_cyan")
    # Stepped Dark-Carbon & Gold-Interconnect Quantum Substrate + Transparent Sapphire Cryo Lid!
    b.box(1.48, 1.48, 0.16, x=0, y=0, z0=0.14, mat="carbon_frame", grp="substrate")
    pins = [(-0.62 + i * 0.248, sy * 0.76, 0.18) for i in range(6) for sy in (-1, 1)] + \
           [(sx * 0.76, -0.62 + i * 0.248, 0.18) for i in range(6) for sx in (-1, 1)]
    b.inst(f"box(0.10, 0.10, 0.08, z0=0) | {b.m('cryo_gold')}", pins, grp="pins", tag="qp")
    # 4 Photonic Waveguide Quadrant Dies + Central Glowing Cyan Topological Qubit Lattice!
    for qx in (-0.36, 0.36):
        for qy in (-0.36, 0.36):
            b.box(0.52, 0.52, 0.10, x=qx, y=qy, z0=0.30, mat="solar_quantum", grp="qubit_dies")
            b.tube([(0, 0, 0.38), (qx, qy, 0.38)], r=0.035, mat="cryo_gold", grp="waveguides")
    b.cyl(0.32, 0.18, x=0, y=0, z0=0.30, segs=8, mat="cryo_gold", grp="core")
    b.cyl(0.22, 0.08, x=0, y=0, z0=0.48, segs=8, mat="em_cyan", grp="core")
    b.box(1.36, 1.36, 0.28, x=0, y=0, z0=0.32, mat="cryo_glass", grp="sapphire_cover")
    return b.build()


def build_res_e4_nanobot_capsule():
    """Molecular Nanobot Swarm Containment Capsule with Silver-Emerald Colloid Core (`nanobot`)."""
    b = FutureBuilder("res_nanobot", "Era 4 Molecular Nanobot Swarm Containment Capsule")
    b.hex_pad(0.88, 0.12, glow_mat="em_emerald")
    # Bottom & Top Titanium End-Caps + 3 Armor Clamping Struts + Transparent Cylinder filled with Emerald-Silver Nanobot Swarm!
    b.cyl(0.58, 0.28, x=0, y=0, z0=0.12, segs=18, mat="ti_white", grp="caps")
    b.cyl(0.46, 1.15, x=0, y=0, z0=0.40, segs=18, mat="cryo_glass", grp="vessel")
    b.cyl(0.32, 1.02, x=0, y=0, z0=0.46, segs=16, mat="pl_nano", grp="swarm_core")
    # Helical nanobot vortex ribbon inside capsule!
    pts = [(math.cos(k * 0.7) * 0.36, math.sin(k * 0.7) * 0.36, 0.48 + k * 0.09) for k in range(11)]
    b.tube(pts, r=0.035, mat="em_emerald", grp="swarm_core")
    b.cyl(0.58, 0.28, x=0, y=0, z0=1.55, segs=18, mat="ti_white", grp="caps")
    for k in range(3):
        ang = k * (2.0 * math.pi / 3.0)
        b.tube([(math.cos(ang) * 0.54, math.sin(ang) * 0.54, 0.25),
                (math.cos(ang) * 0.54, math.sin(ang) * 0.54, 1.68)], r=0.055, mat="armor_slate", grp="caps")
    return b.build()


def build_res_e4_he3_deuterium_tank():
    """Lunar Helium-3 & Cryogenic Deuterium-Tritium Twin Superconducting Dewar Skid (`he3` + `deuterium`)."""
    b = FutureBuilder("res_he3_tank", "Era 4 Lunar Helium-3 & Deuterium-Tritium Twin Cryo-Dewar Skid")
    b.tech_pad(1.90, 1.45, 0.14, glow_mat="em_cyan")
    # Twin High-Pressure Cryo Dewars (Left: Ice-Blue He-3, Right: Electric-Cyan D-T) with Sight-Glass Windows & Gold Valves!
    for sx, pm in [(-0.48, "pl_he3"), (0.48, "pl_deut")]:
        b.cyl(0.38, 0.24, x=sx, y=0, z0=0.14, segs=16, mat="ti_white", grp="dewars")
        b.cyl(0.36, 0.86, x=sx, y=0, z0=0.38, segs=16, mat="cryo_glass", grp="dewars")
        b.cyl(0.28, 0.82, x=sx, y=0, z0=0.40, segs=14, mat=pm, grp="dewars")
        b.pipe(0.40, 0.34, 0.18, x=sx, y=0, z0=0.72, segs=16, mat="ti_white", grp="dewars")
        b.sphere(0.38, x=sx, y=0, z=1.24, segs=16, rings=10, scale=(1, 1, 0.65), mat="ti_white", grp="dewars")
        b.cyl(0.10, 0.24, x=sx, y=0, z0=1.46, segs=10, mat="cryo_gold", grp="valves")
    b.tube([(-0.48, 0, 1.62), (0.48, 0, 1.62)], r=0.05, mat="supercond_cu", grp="valves")
    return b.build()


def build_res_e4_antimatter_bottle():
    """Magnetic-Confinement Penning Antimatter Bottle — Transparent Housing with Floating Glowing Violet Antimatter Core (`antimatter`)!"""
    b = FutureBuilder("res_antimatter", "Era 4 Magnetic-Confinement Antimatter Fuel Rod & Penning Bottle (Transparent Shell + Floating Glowing Core)")
    b.hex_pad(0.92, 0.14, glow_mat="em_violet")
    # Heavy Superconducting Bottom & Top Magnetic Pole Caps + 4 Titanium Armor Ribs
    b.cyl(0.64, 0.32, x=0, y=0, z0=0.14, segs=18, mat="carbon_frame", grp="pole_caps")
    b.pipe(0.68, 0.56, 0.14, x=0, y=0, z0=0.32, segs=18, mat="supercond_cu", grp="pole_caps")
    # Crystal-Clear Vacuum Confinement Cylinder (split upper/lower sleeves with open central observation band + transparent glass!)
    b.pipe(0.52, 0.47, 0.34, x=0, y=0, z0=0.46, segs=20, mat="cryo_glass", grp="vacuum_bottle")
    b.pipe(0.52, 0.47, 0.34, x=0, y=0, z0=1.32, segs=20, mat="cryo_glass", grp="vacuum_bottle")
    b.cyl(0.47, 1.20, x=0, y=0, z0=0.46, segs=20, mat="cryo_glass", grp="vacuum_bottle")
    # CONTACTLESS FLOATING LUMINOUS VIOLET-PINK ANTIMATTER DROPLET + EXTERNAL HELMHOLTZ PINCH RINGS!
    b.sphere(0.25, x=0, y=0, z=1.06, segs=16, rings=12, mat="pl_anti", grp="antimatter_core")
    b.torus_ring(0.35, 0.038, x=0, y=0, z=1.06, segs=18, plane="xy", mat="em_cyan", grp="antimatter_core", tilt_x=24)
    b.torus_ring(0.35, 0.038, x=0, y=0, z=1.06, segs=18, plane="xy", mat="em_violet", grp="antimatter_core", tilt_x=-24)
    b.torus_ring(0.54, 0.042, x=0, y=0, z=0.80, segs=20, plane="xy", mat="supercond_cu", grp="pole_caps")
    b.torus_ring(0.54, 0.042, x=0, y=0, z=1.32, segs=20, plane="xy", mat="supercond_cu", grp="pole_caps")
    # Top Superconducting Cap & Telemetry Handle
    b.pipe(0.68, 0.56, 0.14, x=0, y=0, z0=1.66, segs=18, mat="supercond_cu", grp="pole_caps")
    b.cyl(0.64, 0.26, x=0, y=0, z0=1.78, segs=18, mat="ti_white", grp="pole_caps")
    for k in range(4):
        ang = k * math.pi * 0.5 + math.pi * 0.25
        ux, uy = math.cos(ang) * 0.60, math.sin(ang) * 0.60
        b.tube([(ux, uy, 0.32), (ux, uy, 1.82)], r=0.055, mat="ti_white", grp="cage_struts")
    return b.build()


def build_res_e4_solar_sail_pack():
    """Dyson Swarm Photon Solar-Sail Hexagonal Deployment Module (`solar_sail` / DSP Solar Sail!)."""
    b = FutureBuilder("res_sail", "Dyson Sphere Program Hexagonal Photon Solar-Sail Module")
    b.hex_pad(1.05, 0.12, glow_mat="em_amber")
    # Tilted Deployed Hexagonal Quantum-Blue & Gold-Foil Photon Sail with Laser Retro-Reflector Hub!
    b.cyl(0.16, 0.48, x=0, y=0.25, z0=0.12, segs=10, mat="ti_pearl", grp="stand")
    b.cyl(0.96, 0.08, x=0, y=0, z0=0.78, segs=6, mat="cryo_gold", grp="sail", rot=(28, 0, 0))
    b.cyl(0.86, 0.10, x=0, y=0, z0=0.78, segs=6, mat="solar_quantum", grp="sail", rot=(28, 0, 0))
    b.sphere(0.20, x=0, y=-0.05, z=0.84, segs=12, rings=8, mat="em_amber", grp="sail")
    return b.build()


def build_res_e4_dyson_frame_node():
    """Dyson Sphere Carbon-Nanotube Geodesic Structural Frame Node (`dyson_part` / DSP Structure Matrix!)."""
    b = FutureBuilder("res_dyson_node", "Dyson Sphere Carbon-Nanotube Octahedral Structural Frame Node")
    b.hex_pad(1.02, 0.12, glow_mat="em_cyan")
    # 3D Octahedral / Cubic Geodesic Space-Frame Node with Golden Docking Knuckles & Glowing Energy Core!
    zc = 0.96
    verts = [(-0.56, -0.56, zc - 0.56), (0.56, -0.56, zc - 0.56), (0.56, 0.56, zc - 0.56), (-0.56, 0.56, zc - 0.56),
             (-0.56, -0.56, zc + 0.56), (0.56, -0.56, zc + 0.56), (0.56, 0.56, zc + 0.56), (-0.56, 0.56, zc + 0.56)]
    edges = [(0,1),(1,2),(2,3),(3,0),(4,5),(5,6),(6,7),(7,4),(0,4),(1,5),(2,6),(3,7)]
    for i, j in edges:
        b.tube([verts[i], verts[j]], r=0.065, mat="ti_white", grp="frame")
    for v in verts:
        b.sphere(0.13, x=v[0], y=v[1], z=v[2], segs=10, rings=8, mat="cryo_gold", grp="nodes")
        b.tube([(0, 0, zc), v], r=0.04, mat="carbon_frame", grp="frame")
    b.sphere(0.26, x=0, y=0, z=zc, segs=14, rings=10, mat="em_cyan", grp="core")
    return b.build()


def build_res_e4_strangelet_core():
    """Quark-Gluon Plasma & Strangelet Heavy-Matter Magnetic Sphere (`qgp` / `strange` / DSP Strange Matter!)."""
    b = FutureBuilder("res_strangelet", "Era 4 Quark-Gluon Plasma & Strangelet Magnetic Containment Sphere")
    b.hex_pad(0.95, 0.12, glow_mat="em_amber")
    b.cyl(0.62, 0.22, x=0, y=0, z0=0.12, segs=16, mat="carbon_frame", grp="pedestal")
    zc = 0.96
    b.sphere(0.36, x=0, y=0, z=zc, segs=18, rings=12, mat="pl_qgp", grp="strange_core")
    b.torus_ring(0.62, 0.08, x=0, y=0, z=zc, segs=22, plane="xy", mat="armor_slate", grp="gimbals", tilt_x=20)
    b.torus_ring(0.62, 0.08, x=0, y=0, z=zc, segs=22, plane="xz", mat="supercond_cu", grp="gimbals", tilt_y=-22)
    b.torus_ring(0.74, 0.07, x=0, y=0, z=zc, segs=24, plane="yz", mat="ti_white", grp="gimbals")
    return b.build()


def build_res_e4_warp_engine_core():
    """Miniature Twin-Ring Alcubierre Negative-Energy Warp Field Core (`warp_core` / DSP Space Warper!)."""
    b = FutureBuilder("res_warp_core", "Era 4 Alcubierre Negative-Energy Warp Drive Core")
    b.tech_pad(1.75, 1.95, 0.14, glow_mat="em_violet")
    zc = 0.88
    b.cyl(0.24, 1.45, x=0, y=0, z0=zc, segs=14, axis="y", mat="cryo_gold", grp="core_shaft")
    b.sphere(0.32, x=0, y=0, z=zc, segs=14, rings=10, mat="em_violet", grp="core_shaft")
    for wy in (-0.46, 0.46):
        b.torus_ring(0.62, 0.09, x=0, y=wy, z=zc, segs=22, plane="xz", mat="ti_white", grp="rings")
        b.torus_ring(0.50, 0.045, x=0, y=wy, z=zc, segs=22, plane="xz", mat="em_cyan", grp="rings")
        b.tube([(0, wy, 0.14), (0, wy, zc - 0.58)], r=0.08, mat="carbon_frame", grp="cradle")
    return b.build()


def build_res_e4_info_wormhole_beacon():
    """Traversable Information Wormhole Entanglement Beacon & Gravitational Lens (`wormhole_node` / DSP Graviton Lens!)."""
    b = FutureBuilder("res_wormhole", "Era 4 Quantum Entanglement Information Wormhole Beacon & Graviton Lens")
    b.hex_pad(0.95, 0.12, glow_mat="em_violet")
    b.cone(0.58, 0.28, 0.36, x=0, y=0, z0=0.12, segs=12, mat="ti_white", grp="base")
    # Biconvex Translucent Graviton Lens Ring + Floating Violet Wormhole Singularity!
    b.torus_ring(0.56, 0.11, x=0, y=0, z=1.05, segs=24, plane="xz", mat="ti_white", grp="lens")
    b.sphere(0.50, x=0, y=0, z=1.05, segs=18, rings=12, scale=(1.0, 0.28, 1.0), mat="cryo_glass", grp="lens")
    b.sphere(0.22, x=0, y=0, z=1.05, segs=14, rings=10, mat="em_violet", grp="singularity")
    for sx in (-0.56, 0.56):
        b.tube([(sx * 0.65, 0, 0.42), (sx, 0, 1.05)], r=0.06, mat="cryo_gold", grp="lens")
    return b.build()


def build_res_e4_terra_bio_seed():
    """Planetary Terraforming Genesis Bio-Pod & Atmospheric Seed Terrarium (`bio_seed` / `sf6`)."""
    b = FutureBuilder("res_bio_seed", "Era 4 Planetary Terraforming Genesis Bio-Seed Terrarium Pod")
    b.hex_pad(0.92, 0.14, glow_mat="em_emerald")
    b.cyl(0.62, 0.26, x=0, y=0, z0=0.14, segs=16, mat="ti_white", grp="pod")
    b.cyl(0.52, 0.14, x=0, y=0, z0=0.40, segs=16, mat="bio_turf", grp="biome")
    # Living miniature sapling tree growing inside pressurized glass dome capsule!
    b.cyl(0.08, 0.48, x=0, y=0, z0=0.52, segs=8, mat="base_dark", grp="biome")
    b.sphere(0.34, x=0, y=0, z=1.08, segs=12, rings=10, scale=(1.0, 1.0, 0.82), mat="bio_canopy", grp="biome")
    b.sphere(0.58, x=0, y=0, z=0.92, segs=18, rings=12, scale=(1.0, 1.0, 1.25), mat="cryo_glass", grp="pod")
    b.pipe(0.64, 0.56, 0.12, x=0, y=0, z0=0.40, segs=18, mat="em_emerald", grp="pod")
    return b.build()


def build_res_e4_antimatter_warhead():
    """Strategic Antimatter & Neutron-Sheath Torpedo Warhead on Armored Transport Cradle (`anti_warhead`)."""
    b = FutureBuilder("res_warhead", "Era 4 Strategic Antimatter & Neutron-Sheath Torpedo Warhead")
    b.tech_pad(1.45, 2.35, 0.14, glow_mat="em_crimson")
    for sy in (-0.65, 0.65):
        b.box(0.95, 0.18, 0.34, x=0, y=sy, z0=0.14, mat="carbon_frame", grp="cradle")
    zw = 0.72
    # Mirror-chrome nosecone + transparent magnetic antimatter core window + titanium aft guidance fin unit!
    b.raw(f'wh_nose = cone(0.36, 0.02, 0.95, segs=18, z0=0) | rot(90, 0, 0) | move(0, -0.25, {f(zw)}) | {b.m("chrome_mirror")} | {b.g("warhead")}')
    b.cyl(0.36, 0.58, x=0, y=0.04, z0=zw, segs=18, axis="y", mat="cryo_glass", grp="warhead")
    b.sphere(0.20, x=0, y=0.04, z=zw, segs=12, rings=10, mat="pl_anti", grp="warhead")
    b.cyl(0.36, 0.68, x=0, y=0.67, z0=zw, segs=18, axis="y", mat="armor_slate", grp="warhead")
    b.pipe(0.38, 0.34, 0.10, x=0, y=0.38, z0=zw, segs=18, mat="em_crimson", grp="warhead", rot=(90, 0, 0))
    for k in range(4):
        ang = k * 90 + 45
        b.box(0.05, 0.42, 0.92, x=0, y=0.80, z0=zw - 0.46, mat="ti_white", grp="fins", rot=(0, ang, 0))
    return b.build()


FUTURE_PRODUCT_SPECS = [
    {"id": "res_e4_cnt_graphene", "name": "碳纳米管卷材与单晶石墨烯", "en": "CNT Spools & Graphene Lattice", "category": "fut_product", "techIds": ["e4_graphene"], "techLabel": "四代材料 · 纳米碳材", "roleId": "r40_nano_eng", "footprint": [1.85, 1.55], "dynamicHooks": ["res_cnt/spools"], "desc": "对应 cnt / graphene：双钛白法兰碳纳米管缆索线轴搭配透明真空夹具内的六方石墨烯晶格薄片。", "builder": build_res_e4_cnt_graphene},
    {"id": "res_e4_polymer_composite", "name": "超材料复合装甲板与蜂窝芯", "en": "Metamaterial Composite Armor Rack", "category": "fut_product", "techIds": ["e4_poly_mat"], "techLabel": "四代材料 · 超分子装甲", "roleId": "r40_nano_eng", "footprint": [1.85, 1.50], "dynamicHooks": ["res_polymat/plates"], "desc": "对应 poly_mat：运输托架上斜列三层钛白复合外壳、金箔超材料蜂窝吸能芯与青光传感器边条。", "builder": build_res_e4_polymer_composite},
    {"id": "res_e4_supercond_coil", "name": "常温超导磁悬浮环形线圈", "en": "Room-Temp Superconducting Floating Coil", "category": "fut_product", "techIds": ["e4_rt_super", "e4_superheavy"], "techLabel": "四代超导 · 迈斯纳自悬浮", "roleId": "r43_fusion_phys", "footprint": [1.96, 1.96], "dynamicHooks": ["res_supercond/floating_coil"], "desc": "对应 rt_super / superheavy：紫铜铌钛超导环形螺线管凭借迈斯纳效应无接触悬浮于底座青光磁环上方。", "builder": build_res_e4_supercond_coil},
    {"id": "res_e4_quantum_chip", "name": "极低温拓扑量子芯片核心", "en": "Topological Quantum & Photonic Chip", "category": "fut_product", "techIds": ["e3_quantum"], "techLabel": "四代算力 · 光子量子核心", "roleId": "r44_quantum_tech", "footprint": [1.75, 1.75], "dynamicHooks": ["res_qchip/core"], "desc": "对应 q_chip /《戴森球计划》量子芯片：镀金约瑟夫森引脚基板、四象限蓝宝石光波导阵列、青光量子阱与透明封装盖。", "builder": build_res_e4_quantum_chip},
    {"id": "res_e4_nanobot_capsule", "name": "分子纳米机器人蜂群胶囊", "en": "Molecular Nanobot Swarm Capsule", "category": "fut_product", "techIds": ["e4_nanobot"], "techLabel": "后稀缺 · 纳米重构蜂群", "roleId": "r40_nano_eng", "footprint": [1.76, 1.76], "dynamicHooks": ["res_nanobot/swarm_core"], "desc": "对应 nanobot：三联装甲拉杆锁固的高透密封舱，内部可见银翠色发光纳米机器人胶体螺旋涡流。", "builder": build_res_e4_nanobot_capsule},
    {"id": "res_e4_he3_deuterium_tank", "name": "氦-3与氘氚极低温超导储罐", "en": "Lunar He-3 & D-T Twin Cryo-Dewars", "category": "fut_product", "techIds": ["e4_lunar_he3", "e4_fusion_power"], "techLabel": "聚变燃料 · 氦-3与重氢", "roleId": "r43_fusion_phys", "footprint": [1.90, 1.45], "dynamicHooks": ["res_he3_tank/dewars"], "desc": "对应 he3 / deuterium：并排双极低温透明视窗杜瓦罐，左盛冰蓝液态氦-3、右盛电光青氘氚聚变燃料，顶配镀金超导阀桥。", "builder": build_res_e4_he3_deuterium_tank},
    {"id": "res_e4_antimatter_bottle", "name": "反物质潘宁磁约束透明容器", "en": "Penning Magnetic Antimatter Bottle", "category": "fut_product", "techIds": ["e4_antimatter", "e4_mini_acc"], "techLabel": "反物质 · 真空悬浮约束瓶", "roleId": "r43_fusion_phys", "footprint": [1.84, 1.84], "dynamicHooks": ["res_antimatter/antimatter_core"], "desc": "对应 antimatter /《戴森球计划》反物质燃料棒：上下紫铜超导磁极与高透真空腔内，无接触悬浮一颗紫粉发光反物质核与双磁环！", "builder": build_res_e4_antimatter_bottle},
    {"id": "res_e4_solar_sail_pack", "name": "戴森云金箔光子太阳帆模块", "en": "Dyson Swarm Hexagonal Photon Sail", "category": "fut_product", "techIds": ["e4_dyson_sail"], "techLabel": "戴森工程 · 光子太阳帆", "roleId": "r41_megastruct", "footprint": [2.10, 2.10], "dynamicHooks": ["res_sail/sail"], "desc": "对应 solar_sail：金箔边框镶嵌深蓝量子点吸光帆面与中央琥珀激光回射核的六角形太阳帆单元。", "builder": build_res_e4_solar_sail_pack},
    {"id": "res_e4_dyson_frame_node", "name": "戴森球二十面体碳纳米框架节", "en": "Dyson Sphere Structural Frame Node", "category": "fut_product", "techIds": ["e4_dyson_swarm", "e4_dyson_sphere"], "techLabel": "戴森工程 · 巨构骨架节点", "roleId": "r41_megastruct", "footprint": [2.04, 2.04], "dynamicHooks": ["res_dyson_node/core"], "desc": "对应 dyson_part：八顶点镀金对接球节、钛白碳纳米管三维空间桁架与中央青光能量中继核。", "builder": build_res_e4_dyson_frame_node},
    {"id": "res_e4_strangelet_core", "name": "夸克胶子与奇异子磁约束球", "en": "Strangelet & QGP Containment Sphere", "category": "fut_product", "techIds": ["e4_qgp", "e4_giant_acc"], "techLabel": "高能物质 · 奇异物质核", "roleId": "r43_fusion_phys", "footprint": [1.90, 1.90], "dynamicHooks": ["res_strangelet/gimbals"], "desc": "对应 qgp / strange /《戴森球计划》奇异物质：三轴正交超导磁环精密锁固高能金珀色夸克胶子奇异物质球。", "builder": build_res_e4_strangelet_core},
    {"id": "res_e4_warp_engine_core", "name": "阿库别瑞负能量曲率泡核心", "en": "Alcubierre Negative-Energy Warp Core", "category": "fut_product", "techIds": ["e4_warp"], "techLabel": "超光速 · 空间翘曲器", "roleId": "r46_warp_captain", "footprint": [1.75, 1.95], "dynamicHooks": ["res_warp_core/rings"], "desc": "对应 warp_core /《戴森球计划》空间翘曲器：镀金中轴串联紫光奇异物质奇点与前后双道青光卡西米尔负能量环。", "builder": build_res_e4_warp_engine_core},
    {"id": "res_e4_info_wormhole_beacon", "name": "信息虫洞量子纠缠引力透镜", "en": "Info-Wormhole Beacon & Graviton Lens", "category": "fut_product", "techIds": ["e4_info_wormhole"], "techLabel": "超距通信 · 引力透镜信标", "roleId": "r47_silicon_asc", "footprint": [1.90, 1.90], "dynamicHooks": ["res_wormhole/lens"], "desc": "对应 wormhole_node /《戴森球计划》引力透镜：双凸高透引力晶体透镜环内嵌紫光微观可穿越信息虫洞奇点。", "builder": build_res_e4_info_wormhole_beacon},
    {"id": "res_e4_terra_bio_seed", "name": "行星生态改造基因种子培养舱", "en": "Terraforming Genesis Bio-Seed Pod", "category": "fut_product", "techIds": ["e4_terra_bio", "e4_gene_opt"], "techLabel": "行星改造 · 创世生物圈舱", "roleId": "r45_terraformer", "footprint": [1.84, 1.84], "dynamicHooks": ["res_bio_seed/biome"], "desc": "对应行星生态改造工程：翡翠能量箍环密封的高透生态球罩内培育鲜活创世树苗与基因工程土壤。", "builder": build_res_e4_terra_bio_seed},
    {"id": "res_e4_antimatter_warhead", "name": "反物质与中子护套战略战斗部", "en": "Strategic Antimatter & Chrome Warhead", "category": "fut_product", "techIds": ["e4_antimatter", "e4_droplet"], "techLabel": "星际兵推 · 反物质鱼雷弹头", "roleId": "r46_warp_captain", "footprint": [1.45, 2.35], "dynamicHooks": ["res_warhead/warhead"], "desc": "星际兵推核心弹药：液态铬镜面中子护套锥头、中段透明潘宁紫光反物质视窗、绯红警戒环与十字钛白尾翼。", "builder": build_res_e4_antimatter_warhead},
]
