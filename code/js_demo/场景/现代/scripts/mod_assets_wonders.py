# -*- coding: utf-8 -*-
"""
mod_assets_wonders.py — 5 Monumental Modern Era 3 Wonders (Sculta 0.4.7)
1. won_mod_sky_needle        — Super Sky-Needle Megatall Tower (~30m x 30m x 120m scaled showcase)
2. won_mod_cable_bridge      — Grand Twin-Pylon Sea-Crossing Cable-Stayed Bridge (~56m x 16m x 38m)
3. won_mod_sail_opera        — Harbor Sails Modern Grand Opera House (~36m x 26m x 22m)
4. won_mod_olympic_stadium   — Grand Olympic ETFE Dome Stadium (~40m x 32m x 18m)
5. won_mod_particle_collider — International High-Energy Particle Accelerator & Science Complex (t_hep, ~38m x 32m x 20m)
"""
import math
from sculta_mod_kit import ModernBuilder, f


def build_won_mod_sky_needle():
    b = ModernBuilder("sky_needle", "WONDER: Stellar Cloud-Spire Super Megatall Tower (Burj / Shanghai Tower / Skytree, ~28m x 28m x 118m)")
    b.pad(27.6, 27.6, 0.36, mat="conc_light", curb="conc_dark", hazard_strip=False)
    # Reflecting Pool & Ceremonial Granite Plinth
    b.cyl(12.8, 0.24, x=0, y=0, z0=0.36, segs=24, mat="water_bay", grp="plaza")
    b.cyl(10.8, 1.45, x=0, y=0, z0=0.36, segs=18, mat="conc_light", grp="podium")
    b.cyl(9.6, 4.8, x=0, y=0, z0=1.81, segs=18, mat="glass_curtain", grp="podium")
    b.pipe(10.2, 9.4, 0.45, x=0, y=0, z0=6.61, segs=18, mat="alu_silver", grp="podium")

    # Iconic Y-Shaped 3-Wing Stepped Megatall Exoskeleton rising smoothly across 5 tiered setbacks to 96m!
    tiers = [
        (6.8,  20.0, 5.2, 4.2, 3.6, 0),
        (26.8, 18.0, 4.3, 3.5, 3.0, 12),
        (44.8, 17.0, 3.5, 2.8, 2.4, 24),
        (61.8, 16.0, 2.7, 2.1, 1.8, 36),
        (77.8, 14.0, 1.9, 1.4, 1.2, 48),
    ]
    for z0, h, r_core, wing_off, wing_r, rot_deg in tiers:
        b.cyl(r_core, h, x=0, y=0, z0=z0, segs=18, mat="glass_curtain", grp="shaft")
        # Glowing cyan sky-lobby observation ring crowning every tier!
        b.pipe(r_core + 0.45, r_core - 0.10, 0.65, x=0, y=0, z0=z0 + h - 0.55, segs=18, mat="alu_silver", grp="rings")
        b.pipe(r_core + 0.52, r_core + 0.15, 0.35, x=0, y=0, z0=z0 + h + 0.10, segs=18, mat="led_cyan", grp="rings")
        # 3 Spiral-Stepped Buttress Wings at 120-degree intervals
        for k in range(3):
            ang = math.radians(rot_deg + k * 120)
            wx = math.cos(ang) * wing_off
            wy = math.sin(ang) * wing_off
            b.cyl(wing_r, h * 0.94, x=wx, y=wy, z0=z0, segs=12, mat="glass_curtain", grp="wings")
            b.pipe(wing_r + 0.16, wing_r - 0.08, 0.35, x=wx, y=wy, z0=z0 + h * 0.94, segs=12, mat="alu_silver", grp="wings")
            # External silver vertical structural fin rib on wing tip
            fx = math.cos(ang) * (wing_off + wing_r + 0.12)
            fy = math.sin(ang) * (wing_off + wing_r + 0.12)
            b.box(0.38, 0.38, h * 0.96, x=fx, y=fy, z0=z0, mat="alu_silver", grp="ribs")

    # Iconic Cantilevered Cloud Observation Halo Pod (Z=92m) + Soaring 26m Telecommunications Needle Spire (118m)!
    b.cyl(4.6, 2.8, x=0, y=0, z0=91.8, segs=20, mat="glass_curtain", grp="obs_deck")
    b.pipe(4.95, 4.45, 0.55, x=0, y=0, z0=94.5, segs=20, mat="led_cyan", grp="obs_deck")
    b.cone(2.2, 0.18, 16.5, x=0, y=0, z0=94.8, segs=12, mat="alu_silver", grp="spire")
    b.cyl(0.16, 7.2, x=0, y=0, z0=111.0, segs=8, mat="clean_white", grp="spire")
    b.sphere(0.45, x=0, y=0, z=118.2, segs=10, rings=8, mat="led_red", grp="beacon")
    return b.build()


def build_won_mod_cable_bridge():
    b = ModernBuilder("cable_bridge", "WONDER: Grand Twin-Pylon Sea-Crossing Cable-Stayed Bridge (~56m x 16m x 38m)")
    # Subtle water base strip (hidden in sandbox over ocean, visible in catalog)
    b.box(56.0, 15.6, 0.24, x=0, y=0, z0=0, mat="water_bay", grp="water")
    # 6-Lane Modern Asphalt Box-Girder Deck + Central Freight Rail Track at Z=10.5m!
    b.box(56.0, 12.6, 1.35, x=0, y=0, z0=9.4, mat="steel_slate", grp="deck")
    b.box(56.0, 11.8, 0.24, x=0, y=0, z0=10.75, mat="asphalt_dark", grp="deck")
    # Concrete median & outer crash barriers + glowing LED bridge edge lighting!
    for sy in (-5.85, 5.85):
        b.box(56.0, 0.36, 0.95, x=0, y=sy, z0=10.85, mat="conc_light", grp="deck")
        b.box(56.0, 0.14, 0.18, x=0, y=sy * 1.04, z0=10.2, mat="led_cyan", grp="deck")
    for sy in (-2.9, 2.9):
        for lx in [-22 + i * 7.3 for i in range(7)]:
            b.box(3.4, 0.16, 0.04, x=lx, y=sy, z0=11.0, mat="asphalt_line", grp="deck")
    # Central high-speed rail tracks
    b.box(56.0, 2.1, 0.14, x=0, y=0, z0=10.95, mat="conc_dark", grp="deck")
    b.box(56.0, 0.12, 0.12, x=0, y=-0.65, z0=11.08, mat="alu_silver", grp="deck")
    b.box(56.0, 0.12, 0.12, x=0, y=0.65, z0=11.08, mat="alu_silver", grp="deck")

    # TWIN MONUMENTAL 38m INVERTED-Y / DIAMOND CABLE-STAYED BRIDGE PYLONS at X = -14.5 & +14.5!
    for px in (-14.5, 14.5):
        # Submerged reinforced concrete caisson pile cap pier
        b.box(5.6, 16.4, 2.2, x=px, y=0, z0=0.24, mat="conc_dark", grp="pylons")
        # Lower vertical pier legs up to deck (Z=10.5)
        for sy in (-6.8, 6.8):
            b.box(2.4, 2.2, 8.6, x=px, y=sy, z0=2.4, mat="conc_light", grp="pylons")
        b.box(2.0, 14.2, 1.35, x=px, y=0, z0=8.6, mat="conc_light", grp="pylons")
        # Iconic A-Frame Inclined Upper Concrete Pylon Legs converging cleanly from (y=+/-6.8, z=10.6) to Apex (y=0, z=36.5)!
        b.tube([(px, -6.8, 10.6), (px, -1.0, 34.5)], r=0.92, mat="clean_white", grp="pylons")
        b.tube([(px,  6.8, 10.6), (px,  1.0, 34.5)], r=0.92, mat="clean_white", grp="pylons")
        b.box(2.2, 2.8, 4.4, x=px, y=0, z0=33.8, mat="clean_white", grp="pylons")
        # Horizontal architectural cross-portal struts inside A-pylon
        b.box(1.5, 8.6, 1.15, x=px, y=0, z0=19.8, mat="clean_white", grp="pylons")
        b.box(1.4, 4.8, 1.05, x=px, y=0, z0=27.6, mat="clean_white", grp="pylons")
        b.sphere(0.38, x=px, y=0, z=38.4, segs=10, rings=8, mat="led_red", grp="beacon")

        # DENSE SEMI-FAN STAYED STEEL CABLES sweeping symmetrically down to both sides of the bridge deck!
        for k in range(6):
            z_top = 25.5 + k * 1.95
            dx = 3.2 + k * 2.15
            for sdir in (-1, 1):
                for sy in (-5.7, 5.7):
                    b.tube([(px, sy * 0.16, z_top), (px + sdir * dx, sy, 10.95)], r=0.075, mat="alu_silver", grp="cables")
    return b.build()


def build_won_mod_sail_opera():
    b = ModernBuilder("sail_opera", "WONDER: Harbor Sails Modern Grand Opera House (Sydney Opera Benchmark, ~36m x 26m x 22m)")
    b.pad(35.6, 25.6, 0.34, mat="conc_light", curb="conc_dark", hazard_strip=False)
    # Monumental Granite Waterfront Ceremonial Podium & Grand Wide Front Staircase (-Y)!
    b.box(31.2, 18.8, 3.2, x=0, y=1.4, z0=0.34, mat="conc_mid", grp="podium")
    for st in range(4):
        b.box(18.6, 1.4, 0.72, x=0, y=-8.6 - st * 1.15, z0=0.34 + (3 - st) * 0.72, mat="conc_light", grp="stairs")
    # Three Dramatic Overlapping Sculpted White Ceramic Shell Sail Clusters (Concert Hall, Opera Hall, Restaurant)!
    # Built with clean curved extrude2d sail-arch profiles + recessed warm glazed glass curtain fan-walls!
    sail_groups = [
        # (cx, cy, scale_w, scale_h, depth, yaw_deg)
        (-7.4,  1.2, 7.6, 16.5, 9.2, -10),
        (-7.4, -3.2, 6.2, 12.2, 7.4, -10),
        (-7.4,  6.2, 5.8, 11.4, 7.2, 170),
        ( 6.8,  0.4, 6.8, 14.2, 8.4, 12),
        ( 6.8, -3.6, 5.4, 10.2, 6.6, 12),
        ( 6.8,  5.0, 5.2,  9.6, 6.4, -168),
        ( 0.0, -5.2, 4.4,  7.6, 5.2, 0),
    ]
    for cx, cy, sw, sh, dp, yaw in sail_groups:
        # Swept pointed hyperbolic sail shell using smooth multi-segment arch polygon via extrude2d!
        segs = 10
        pts = []
        # Outer curve from (-sw, 0) curving up to pointed peak (0.18*sw, sh) and sweeping down to (+sw*0.75, 0)
        for i in range(segs + 1):
            t = i / segs
            px = -sw * (1.0 - t) ** 1.35 + (0.22 * sw) * t
            pz = sh * math.sin(t * math.pi * 0.5) ** 0.82
            pts.append((px, pz))
        pts.append((sw * 0.62, sh * 0.16))
        pts.append((sw * 0.42, 0.0))
        # Inner arch hollow rim returning back cleanly at z>=0
        for i in range(segs, -1, -1):
            t = i / segs
            px = -(sw - 1.15) * (1.0 - t) ** 1.35 + (0.10 * sw) * t
            pz = max(0.0, (sh - 1.35) * math.sin(t * math.pi * 0.5) ** 0.85)
            pts.append((px, pz))
        pstr = ", ".join(f"({f(p[0])}, {f(p[1])})" for p in pts)
        nm = b.uid("sail")
        b.raw(f"{nm} = extrude2d([{pstr}], {f(-dp*0.5)}, {f(dp*0.5)}) | rot(90, 0, {f(yaw + 90)}) | move({f(cx)}, {f(cy)}, 3.54) | {b.m('clean_white')} | {b.g('shells')}")
        # Warm glowing glass auditorium foyer wall tucked snugly beneath each sail!
        b.box(dp * 0.84, sw * 1.15, sh * 0.52, x=cx, y=cy, z0=3.54, mat="window_warm", grp="glass_foyer", rot=(0, 0, yaw))
        b.box(dp * 0.86, sw * 1.18, sh * 0.48, x=cx, y=cy, z0=3.54, mat="glass_curtain", grp="glass_foyer", rot=(0, 0, yaw))
    # Glowing waterfront promenade lamps
    for lx in (-12.5, -5.5, 5.5, 12.5):
        b.cyl(0.12, 3.4, x=lx, y=-11.6, z0=0.34, segs=8, mat="alu_silver", grp="lamps")
        b.sphere(0.28, x=lx, y=-11.6, z=3.85, segs=8, rings=6, mat="led_amber", grp="lamps")
    return b.build()


def build_won_mod_olympic_stadium():
    b = ModernBuilder("olympic_stadium", "WONDER: Grand Olympic ETFE Dome & Steel-Lattice Stadium (Bird's Nest / Allianz, ~40m x 32m x 18m)")
    b.pad(39.6, 31.6, 0.32, mat="conc_light", curb="conc_dark", hazard_strip=False)
    rx_o, ry_o = 17.8, 13.8
    rx_i, ry_i = 10.6, 7.2
    # Lush Illuminated Regulation Football/Athletics Green Turf Pitch in Center!
    nm_p = b.uid("pitch")
    b.raw(f"{nm_p} = cyl(1.0, 0.35, segs=24, z0=0.32) | scale({f(rx_i + 0.6)}, {f(ry_i + 0.6)}, 1.0) | {b.m('grass_turf')} | {b.g('pitch')}")
    b.box(13.2, 8.2, 0.08, x=0, y=0, z0=0.66, mat="grass_turf", grp="pitch")
    b.box(13.2, 0.16, 0.10, x=0, y=-4.1, z0=0.68, mat="clean_white", grp="pitch")
    b.box(13.2, 0.16, 0.10, x=0, y=4.1, z0=0.68, mat="clean_white", grp="pitch")
    b.box(0.16, 8.2, 0.10, x=0, y=0, z0=0.68, mat="clean_white", grp="pitch")

    # Multi-Tiered Concentric Stepped Stadium Seating Bowl (4 ascending blue/white tiers!)
    for tier in range(4):
        frac = tier / 3.0
        rxt = rx_i + (rx_o - 2.6 - rx_i) * frac + 1.2
        ryt = ry_i + (ry_o - 2.6 - ry_i) * frac + 1.2
        zt = 0.65 + tier * 2.15
        nm_t = b.uid("bowl")
        b.raw(f"{nm_t} = pipe(1.0, 0.88, 2.18, segs=24, z0={f(zt)}) | scale({f(rxt)}, {f(ryt)}, 1.0) | {b.m('ind_blue' if tier % 2 == 0 else 'conc_light')} | {b.g('seating')}")

    # Iconic Sculpted Elliptical Outer Exoskeleton Shell + Glowing Cyan LED Facade Bands + Sweeping Roof Canopy Ring!
    nm_sh = b.uid("shell")
    b.raw(f"{nm_sh} = pipe(1.0, 0.92, 11.4, segs=28, z0=0.32) | scale({f(rx_o)}, {f(ry_o)}, 1.0) | {b.m('steel_white')} | {b.g('shell')}")
    nm_led = b.uid("ledband")
    b.raw(f"{nm_led} = pipe(1.0, 0.96, 0.72, segs=28, z0=6.2) | scale({f(rx_o + 0.32)}, {f(ry_o + 0.32)}, 1.0) | {b.m('led_cyan')} | {b.g('shell')}")
    # 28 Inclined Structural Steel Diagrid Rib Fins cradling the outer bowl!
    for i in range(28):
        ang = 2.0 * math.pi * i / 28.0
        x0, y0 = math.cos(ang) * (rx_o + 0.2), math.sin(ang) * (ry_o + 0.2)
        x1, y1 = math.cos(ang + 0.18) * (rx_o - 0.8), math.sin(ang + 0.18) * (ry_o - 0.8)
        b.tube([(x0, y0, 0.32), (x1, y1, 13.8)], r=0.26, mat="steel_slate", grp="diagrid")
    # Sweeping Cantilevered Translucent ETFE Tensile Roof Ring Canopy (Z=12.4..15.2m) + Inner Floodlight Ring!
    nm_rf = b.uid("etfe_roof")
    b.raw(f"{nm_rf} = pipe(1.0, 0.62, 1.35, segs=28, z0=12.2) | scale({f(rx_o + 0.4)}, {f(ry_o + 0.4)}, 1.0) | {b.m('glass_sight')} | {b.g('roof')}")
    nm_fl = b.uid("flood_ring")
    b.raw(f"{nm_fl} = pipe(1.0, 0.94, 0.55, segs=28, z0=13.55) | scale({f((rx_o + 0.4) * 0.64)}, {f((ry_o + 0.4) * 0.64)}, 1.0) | {b.m('led_amber')} | {b.g('roof')}")
    # Twin Soaring Architectural Steel Stadium Suspension Arches spanning lengthwise over the canopy (18.5m)!
    for sy in (-7.2, 7.2):
        pts_arch = [(math.cos(math.pi * (1 - k / 10.0)) * 16.5, sy, 12.6 + math.sin(math.pi * (1 - k / 10.0)) * 6.2) for k in range(11)]
        b.tube(pts_arch, r=0.42, mat="clean_white", grp="arches")
    return b.build()


def build_won_mod_particle_collider():
    b = ModernBuilder("particle_collider", "WONDER: CERN-Style Large Hadron Particle Accelerator & Science Globe (t_hep, ~38m x 32m x 21m)")
    b.pad(37.6, 31.6, 0.32, mat="grass_turf", curb="conc_mid", hazard_strip=False)
    b.box(34.6, 28.6, 0.16, x=0, y=0, z0=0.32, mat="conc_pad", grp="plaza")

    # ICONIC GIANT EXPOSED SUPERCONDUCTING PARTICLE ACCELERATOR RING TUNNEL (26m diameter ring!)
    b.pipe(13.2, 10.6, 3.6, x=0, y=1.0, z0=0.48, segs=28, mat="clean_white", grp="ring_tunnel")
    b.pipe(13.4, 13.05, 0.42, x=0, y=1.0, z0=2.3, segs=28, mat="led_cyan", grp="ring_tunnel")
    # 12 Cryogenic Magnet Access Nodes radiating symmetrically around the accelerator ring!
    for i in range(12):
        ang = 2.0 * math.pi * i / 12.0
        mx = math.cos(ang) * 11.9
        my = 1.0 + math.sin(ang) * 11.9
        b.box(2.4, 2.4, 4.4, x=mx, y=my, z0=0.48, mat="steel_slate", grp="ring_nodes", rot=(0, 0, math.degrees(ang)))

    # SIGNATURE CERN GLOBE OF SCIENCE & INNOVATION (16m diameter geodesic wooden/copper-ribbed dome at center!)
    b.cyl(6.2, 1.4, x=0, y=1.0, z0=0.48, segs=20, mat="conc_dark", grp="globe")
    b.sphere(6.6, x=0, y=1.0, z=7.4, segs=20, rings=12, mat="glass_curtain", grp="globe")
    for k in range(6):
        ang = k * 30.0
        b.pipe(6.82, 6.52, 0.28, x=0, y=1.0, z0=7.4, segs=24, mat="alu_silver", grp="globe", rot=(90, 0, ang))
    b.pipe(6.88, 6.54, 0.34, x=0, y=1.0, z0=7.4, segs=24, mat="led_cyan", grp="globe")

    # Twin Experimental Detector Cavern Halls (ATLAS / CMS style) intersecting the ring at -X & +X!
    b.steel_hall(8.2, 11.6, 8.4, x=-13.2, y=1.0, z0=0.48, wall_mat="clean_white", accent_mat="ind_blue", bays_x=3, bays_y=3, grp="detector_west")
    b.steel_hall(8.2, 11.6, 8.4, x=13.2, y=1.0, z0=0.48, wall_mat="clean_white", accent_mat="ind_teal", bays_x=3, bays_y=3, grp="detector_east")
    # Liquid Helium Cryogenic Cooling Spheres & Sight-Glass Cryo Pipes (+Y rear)!
    for cx in (-4.8, 0.0, 4.8):
        b.sphere(2.15, x=cx, y=12.4, z=3.4, segs=14, rings=10, mat="clean_white", grp="cryo")
        b.pipe(2.22, 2.12, 0.32, x=cx, y=12.4, z0=3.25, segs=14, mat="fl_steam", grp="cryo")
        b.cyl(0.55, 1.6, x=cx, y=12.4, z0=0.48, segs=10, mat="steel_slate", grp="cryo")
    b.port_pipe_socket(-17.4, 1.0, 1.65, face="-x", fluid_mat="fl_water", io="in")
    b.port_pipe_socket(17.4, 1.0, 1.65, face="+x", fluid_mat="fl_steam", io="out")
    return b.build()


MODERN_WONDER_SPECS = [
    {"id": "won_mod_sky_needle", "name": "奇观：星纪云巅超级摩天塔", "en": "Wonder: Stellar Cloud-Spire Megatall", "category": "mod_wonder", "techIds": ["e3_titanium", "e3_ai_llm"], "techLabel": "现代奇观 · 超级摩天巨塔", "roleId": "r35_net_eng", "footprint": [27.6, 27.6], "dynamicHooks": ["sky_needle/beacon", "sky_needle/rings"], "desc": "118m标杆超高层奇观：Y形三翼五级螺旋退台玻璃幕墙、银色外骨骼翼肋、青色空中光环、悬挑云端观景舱与针尖塔顶。", "builder": build_won_mod_sky_needle},
    {"id": "won_mod_cable_bridge", "name": "奇观：跨海双塔斜拉大桥", "en": "Wonder: Grand Sea-Crossing Cable-Stayed Bridge", "category": "mod_wonder", "techIds": ["e3_asphalt", "e3_titanium", "e3_dtrain"], "techLabel": "现代奇观 · 跨海交通工程", "roleId": "r29_road_tbm", "footprint": [56.0, 16.0], "dynamicHooks": ["cable_bridge/beacon"], "desc": "双座38m倒Y钻石形白色混凝土索塔、双索面密集扇形斜拉钢索、双向六车道沥青高速 + 中央货运铁路桥面。", "builder": build_won_mod_cable_bridge},
    {"id": "won_mod_sail_opera", "name": "奇观：海湾风帆现代大歌剧院", "en": "Wonder: Harbor Sails Grand Opera House", "category": "mod_wonder", "techIds": ["e2_build3", "e3_asphalt"], "techLabel": "现代奇观 · 滨海艺术地标", "roleId": "r36_ai_dev", "footprint": [35.6, 25.6], "dynamicHooks": ["sail_opera/lamps"], "desc": "参考悉尼歌剧院：七组层叠双曲白瓷风帆贝壳穹顶、暖光落地斜幕墙音乐厅与花岗岩滨海台阶广场。", "builder": build_won_mod_sail_opera},
    {"id": "won_mod_olympic_stadium", "name": "奇观：都会穹顶奥林匹克体育场", "en": "Wonder: Grand Olympic ETFE Dome Stadium", "category": "mod_wonder", "techIds": ["e3_plastic", "e3_titanium"], "techLabel": "现代奇观 · 都会体育殿堂", "roleId": "r29_road_tbm", "footprint": [39.6, 31.6], "dynamicHooks": ["olympic_stadium/roof"], "desc": "参考鸟巢与安联球场：28斜肋钢构外罩、青色LED腰带、半透明ETFE悬挑膜结构顶棚、双跨巨拱与标准绿茵赛场。", "builder": build_won_mod_olympic_stadium},
    {"id": "won_mod_particle_collider", "name": "奇观：国际高能粒子科研中心", "en": "Wonder: CERN-Style Large Particle Accelerator", "category": "mod_wonder", "techIds": ["t_hep", "t_quantum", "e3_ai_llm"], "techLabel": "现代奇观 · 高能粒子物理", "roleId": "r38_nuclear_eng", "footprint": [37.6, 31.6], "dynamicHooks": ["particle_collider/globe", "particle_collider/ring_tunnel"], "desc": "对应科技树 t_hep：26m环形超导加速管廊露头、中央球形科学博览穹顶、东西大型探测器大厅与液氦低温球罐群。", "builder": build_won_mod_particle_collider},
]
