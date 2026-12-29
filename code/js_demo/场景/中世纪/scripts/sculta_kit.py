# -*- coding: utf-8 -*-
"""
sculta_kit.py — Modular Sculta-Pipe Medieval Architecture & Prop Macro Library
Calibrated for Manor Lords / Foundation / Farthest Frontier aesthetics.
Convention: Z-up, z=0 ground, -Y front facade (exports to glTF +Z front).
Scale: 1.79m human (Blockman natural), door ~2.15m, ground story ~2.8-3.1m.
"""
import math


# Authentic Medieval Stylized Warm Matte Palette (sRGB 0..1; Sculta auto-linearizes into glTF)
MATS = {
    "grass_yard":      'mat("grass_yard", color=(0.36, 0.56, 0.25), roughness=0.92)',
    "earth_path":      'mat("earth_path", color=(0.56, 0.47, 0.35), roughness=0.93)',
    "earth_mud":       'mat("earth_mud", color=(0.42, 0.33, 0.24), roughness=0.94)',
    "clay_earth":      'mat("clay_earth", color=(0.66, 0.43, 0.29), roughness=0.90)',
    "sand_gold":       'mat("sand_gold", color=(0.82, 0.72, 0.48), roughness=0.92)',
    "stone_cobble":    'mat("stone_cobble", color=(0.62, 0.60, 0.56), roughness=0.86)',
    "stone_ashlar":    'mat("stone_ashlar", color=(0.74, 0.71, 0.65), roughness=0.84)',
    "stone_dark":      'mat("stone_dark", color=(0.48, 0.47, 0.45), roughness=0.86)',
    "stone_trim":      'mat("stone_trim", color=(0.83, 0.80, 0.74), roughness=0.78)',
    "brick_red":       'mat("brick_red", color=(0.65, 0.31, 0.22), roughness=0.85)',
    "brick_soot":      'mat("brick_soot", color=(0.34, 0.24, 0.21), roughness=0.88)',
    "plaster_cream":   'mat("plaster_cream", color=(0.90, 0.86, 0.77), roughness=0.82)',
    "plaster_warm":    'mat("plaster_warm", color=(0.85, 0.79, 0.67), roughness=0.82)',
    "plaster_ochre":   'mat("plaster_ochre", color=(0.84, 0.72, 0.52), roughness=0.82)',
    "plaster_sage":    'mat("plaster_sage", color=(0.78, 0.82, 0.74), roughness=0.82)',
    "timber_dark":     'mat("timber_dark", color=(0.24, 0.16, 0.10), roughness=0.82)',
    "wood_oak":        'mat("wood_oak", color=(0.47, 0.32, 0.19), roughness=0.78)',
    "wood_plank":      'mat("wood_plank", color=(0.60, 0.43, 0.26), roughness=0.78)',
    "wood_log":        'mat("wood_log", color=(0.38, 0.25, 0.15), roughness=0.86)',
    "wood_light":      'mat("wood_light", color=(0.74, 0.58, 0.37), roughness=0.76)',
    "roof_terracotta": 'mat("roof_terracotta", color=(0.79, 0.38, 0.21), roughness=0.78)',
    "roof_terra_deep": 'mat("roof_terra_deep", color=(0.66, 0.29, 0.18), roughness=0.80)',
    "roof_thatch":     'mat("roof_thatch", color=(0.76, 0.63, 0.34), roughness=0.92)',
    "roof_slate":      'mat("roof_slate", color=(0.34, 0.39, 0.45), roughness=0.76)',
    "roof_shingle":    'mat("roof_shingle", color=(0.43, 0.31, 0.21), roughness=0.84)',
    "iron_forged":     'mat("iron_forged", color=(0.22, 0.24, 0.27), metallic=0.78, roughness=0.42)',
    "copper_aged":     'mat("copper_aged", color=(0.66, 0.40, 0.23), metallic=0.72, roughness=0.38)',
    "copper_patina":   'mat("copper_patina", color=(0.34, 0.62, 0.52), metallic=0.45, roughness=0.48)',
    "gold_ingot":      'mat("gold_ingot", color=(0.94, 0.76, 0.22), metallic=0.88, roughness=0.22)',
    "window_warm":     'mat("window_warm", color=(0.95, 0.78, 0.42), emissive=(0.42, 0.28, 0.08), roughness=0.24)',
    "glass_lead":      'mat("glass_lead", color=(0.48, 0.68, 0.78), metallic=0.18, roughness=0.12)',
    "fire_ember":      'mat("fire_ember", color=(0.98, 0.46, 0.12), emissive=(0.95, 0.38, 0.06), roughness=0.25)',
    "charcoal_black":  'mat("charcoal_black", color=(0.16, 0.16, 0.18), roughness=0.94)',
    "ore_iron":        'mat("ore_iron", color=(0.54, 0.28, 0.20), metallic=0.32, roughness=0.72)',
    "canvas_cream":    'mat("canvas_cream", color=(0.90, 0.86, 0.76), roughness=0.88)',
    "burlap_tan":      'mat("burlap_tan", color=(0.75, 0.64, 0.46), roughness=0.92)',
    "cloth_red":       'mat("cloth_red", color=(0.76, 0.22, 0.18), roughness=0.84)',
    "cloth_blue":      'mat("cloth_blue", color=(0.22, 0.40, 0.68), roughness=0.84)',
    "cloth_green":     'mat("cloth_green", color=(0.24, 0.52, 0.30), roughness=0.84)',
    "cloth_gold":      'mat("cloth_gold", color=(0.86, 0.66, 0.20), roughness=0.82)',
    "foliage_bush":    'mat("foliage_bush", color=(0.26, 0.52, 0.24), roughness=0.86)',
    "foliage_dark":    'mat("foliage_dark", color=(0.18, 0.39, 0.20), roughness=0.88)',
    "wheat_gold":      'mat("wheat_gold", color=(0.84, 0.70, 0.28), roughness=0.88)',
    "berry_red":       'mat("berry_red", color=(0.78, 0.16, 0.24), roughness=0.45)',
    "water_pond":      'mat("water_pond", color=(0.24, 0.50, 0.62), metallic=0.12, roughness=0.12)',
    "wool_white":      'mat("wool_white", color=(0.92, 0.90, 0.85), roughness=0.92)',
    "hide_brown":      'mat("hide_brown", color=(0.55, 0.36, 0.22), roughness=0.86)',
    "hide_dark":       'mat("hide_dark", color=(0.30, 0.22, 0.17), roughness=0.86)',
    "meat_red":        'mat("meat_red", color=(0.68, 0.24, 0.20), roughness=0.65)',
}


def f(v):
    """Format float compactly and deterministically."""
    if abs(v) < 1e-6:
        return "0"
    s = f"{v:.3f}".rstrip("0").rstrip(".")
    return s if s != "-0" else "0"


class ScultaBuilder:
    """Ergonomic builder that emits clean, strictly watertight Sculta-Pipe code."""

    def __init__(self, prefix, header_comment=""):
        self.prefix = prefix
        self.lines = []
        self._id = 0
        if header_comment:
            for ln in header_comment.strip().splitlines():
                self.lines.append(f"# {ln}")
            self.lines.append("")

    def uid(self, tag="p"):
        self._id += 1
        return f"{tag}_{self._id}"

    def comment(self, text):
        self.lines.append(f"\n# === {text} ===")

    def raw(self, line):
        self.lines.append(line)

    def m(self, mat_key):
        return MATS[mat_key]

    def g(self, sub):
        return f'group("{self.prefix}/{sub}")'

    def add_box(self, sx, sy, sz, x=0, y=0, z0=0, mat="plaster_cream", grp="body", rot=None, name=None):
        nm = name or self.uid("bx")
        if rot:
            rx, ry, rz = rot
            expr = f"box({f(sx)}, {f(sy)}, {f(sz)}) | rot({f(rx)}, {f(ry)}, {f(rz)}) | move({f(x)}, {f(y)}, {f(z0 + sz * 0.5)})"
        else:
            expr = f"box({f(sx)}, {f(sy)}, {f(sz)}, z0={f(z0)})"
            if abs(x) > 1e-6 or abs(y) > 1e-6:
                expr += f" | move({f(x)}, {f(y)}, 0)"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def add_cyl(self, r, h, x=0, y=0, z0=0, segs=12, axis="z", mat="wood_oak", grp="body", rot=None, name=None):
        nm = name or self.uid("cy")
        if axis != "z":
            expr = f'cyl({f(r)}, {f(h)}, segs={segs}, axis="{axis}")'
            if rot:
                expr += f" | rot({f(rot[0])}, {f(rot[1])}, {f(rot[2])})"
            expr += f" | move({f(x)}, {f(y)}, {f(z0)})"
        else:
            if rot:
                expr = f"cyl({f(r)}, {f(h)}, segs={segs}) | rot({f(rot[0])}, {f(rot[1])}, {f(rot[2])}) | move({f(x)}, {f(y)}, {f(z0 + h * 0.5)})"
            else:
                expr = f"cyl({f(r)}, {f(h)}, segs={segs}, z0={f(z0)})"
                if abs(x) > 1e-6 or abs(y) > 1e-6:
                    expr += f" | move({f(x)}, {f(y)}, 0)"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def add_cone(self, r0, r1, h, x=0, y=0, z0=0, segs=12, mat="roof_terracotta", grp="roof", name=None):
        nm = name or self.uid("cn")
        expr = f"cone({f(r0)}, {f(r1)}, {f(h)}, segs={segs}, z0={f(z0)})"
        if abs(x) > 1e-6 or abs(y) > 1e-6:
            expr += f" | move({f(x)}, {f(y)}, 0)"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def add_pipe(self, ro, ri, h, x=0, y=0, z0=0, segs=14, mat="stone_ashlar", grp="body", rot=None, name=None):
        nm = name or self.uid("pp")
        if rot:
            expr = f"pipe({f(ro)}, {f(ri)}, {f(h)}, segs={segs}) | rot({f(rot[0])}, {f(rot[1])}, {f(rot[2])}) | move({f(x)}, {f(y)}, {f(z0)})"
        else:
            expr = f"pipe({f(ro)}, {f(ri)}, {f(h)}, segs={segs}, z0={f(z0)})"
            if abs(x) > 1e-6 or abs(y) > 1e-6:
                expr += f" | move({f(x)}, {f(y)}, 0)"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def add_tube(self, pts, r, mat="timber_dark", grp="frame", name=None):
        nm = name or self.uid("tb")
        pstr = ", ".join(f"({f(p[0])}, {f(p[1])}, {f(p[2])})" for p in pts)
        self.lines.append(f"{nm} = tube([{pstr}], r={f(r)}) | {self.m(mat)} | {self.g(grp)}")
        return nm

    def add_inst(self, proto_expr, positions, grp="props", rots=None, scales=None, tag=None):
        nm = self.uid(tag or "in")
        p_nm = f"_{nm}"
        self.lines.append(f"{p_nm} = {proto_expr}")
        at_str = "[" + ", ".join(f"({f(p[0])}, {f(p[1])}, {f(p[2])})" for p in positions) + "]"
        extra = ""
        if rots:
            r_str = "[" + ", ".join(f"({f(r[0])}, {f(r[1])}, {f(r[2])})" for r in rots) + "]"
            extra += f", rot={r_str}"
        if scales:
            s_str = "[" + ", ".join(f"({f(s[0])}, {f(s[1])}, {f(s[2])})" for s in scales) + "]"
            extra += f", scale={s_str}"
        self.lines.append(f'{nm} = inst({p_nm}, at={at_str}{extra}, group="{self.prefix}/{grp}", name="{nm}")')
        return nm

    # ------------------------------------------------------------------
    # High-level Medieval Architectural Macros
    # ------------------------------------------------------------------

    def ground_pad(self, w, d, h=0.16, mat="earth_path", curb_mat=None, x=0, y=0):
        """Low organic/stone ground foundation pad sitting flush at z=0."""
        self.add_box(w, d, h, x=x, y=y, z0=0, mat=mat, grp="base")
        if curb_mat:
            self.add_box(w + 0.35, d + 0.35, max(0.08, h - 0.04), x=x, y=y, z0=0, mat=curb_mat, grp="base")

    def gable_roof(self, w, d, h, x=0, y=0, z0=3.0, axis="x", overhang=0.45,
                   roof_mat="roof_terracotta", gable_mat="plaster_cream",
                   ridge_mat="timber_dark", thick=0.22, grp="roof", with_gable_wall=True,
                   with_timber_barge=True):
        """
        Authentic medieval steep pitched gable roof:
        - Inner gable triangular end walls (plaster/wood)
        - Overhanging pitched roof slopes (slightly wider and thicker)
        - Heavy ridge beam & dark timber bargeboards
        axis="x": ridge runs along X (span across Y, length along X)
        axis="y": ridge runs along Y (span across X, length along Y)
        """
        if axis == "x":
            span = d
            length = w
            half_s = span * 0.5
            half_l = length * 0.5
            # Inner gable triangle filling attic flush into roof slab
            if with_gable_wall:
                nm_g = self.uid("gbl")
                self.lines.append(
                    f"{nm_g} = extrude2d([({f(-half_s)}, 0), ({f(half_s)}, 0), (0, {f(h + thick * 0.35)})], {f(-half_l)}, {f(half_l)})"
                    f" | rot(90, 0, 90) | move({f(x)}, {f(y)}, {f(z0)}) | {self.m(gable_mat)} | {self.g(grp)}"
                )
            # Two overhanging roof slope slabs
            slope_len = math.hypot(half_s + overhang, h)
            ang = math.degrees(math.atan2(h, half_s + overhang))
            mid_y = (half_s + overhang) * 0.5
            mid_z = z0 + h * 0.5 + thick * 0.16
            r_len = length + overhang * 2.0
            # Front (-Y) slope and Rear (+Y) slope
            self.add_box(r_len, slope_len, thick, x=x, y=y - mid_y, z0=mid_z - thick * 0.5,
                         mat=roof_mat, grp=grp, rot=(ang, 0, 0))
            self.add_box(r_len, slope_len, thick, x=x, y=y + mid_y, z0=mid_z - thick * 0.5,
                         mat=roof_mat, grp=grp, rot=(-ang, 0, 0))
            # Ridge cap
            self.add_box(r_len + 0.16, 0.28, 0.26, x=x, y=y, z0=z0 + h + thick * 0.08, mat=ridge_mat, grp=grp)
            # Timber gable bargeboards on both ends
            if with_timber_barge:
                for sx in (-1, 1):
                    gx = x + sx * (half_l + overhang - 0.08)
                    self.add_box(0.14, slope_len + 0.08, 0.20, x=gx, y=y - mid_y, z0=mid_z - 0.14,
                                 mat="timber_dark", grp=grp, rot=(ang, 0, 0))
                    self.add_box(0.14, slope_len + 0.08, 0.20, x=gx, y=y + mid_y, z0=mid_z - 0.14,
                                 mat="timber_dark", grp=grp, rot=(-ang, 0, 0))
        else:
            # Ridge runs along Y (span across X, length along Y)
            span = w
            length = d
            half_s = span * 0.5
            half_l = length * 0.5
            if with_gable_wall:
                nm_g = self.uid("gbl")
                self.lines.append(
                    f"{nm_g} = extrude2d([({f(-half_s)}, 0), ({f(half_s)}, 0), (0, {f(h + thick * 0.35)})], {f(-half_l)}, {f(half_l)})"
                    f" | rot(90, 0, 0) | move({f(x)}, {f(y)}, {f(z0)}) | {self.m(gable_mat)} | {self.g(grp)}"
                )
            slope_len = math.hypot(half_s + overhang, h)
            ang = math.degrees(math.atan2(h, half_s + overhang))
            mid_x = (half_s + overhang) * 0.5
            mid_z = z0 + h * 0.5 + thick * 0.16
            r_len = length + overhang * 2.0
            self.add_box(slope_len, r_len, thick, x=x - mid_x, y=y, z0=mid_z - thick * 0.5,
                         mat=roof_mat, grp=grp, rot=(0, -ang, 0))
            self.add_box(slope_len, r_len, thick, x=x + mid_x, y=y, z0=mid_z - thick * 0.5,
                         mat=roof_mat, grp=grp, rot=(0, ang, 0))
            self.add_box(0.28, r_len + 0.16, 0.26, x=x, y=y, z0=z0 + h + thick * 0.08, mat=ridge_mat, grp=grp)
            if with_timber_barge:
                for sy in (-1, 1):
                    gy = y + sy * (half_l + overhang - 0.08)
                    self.add_box(slope_len + 0.08, 0.14, 0.20, x=x - mid_x, y=gy, z0=mid_z - 0.14,
                                 mat="timber_dark", grp=grp, rot=(0, -ang, 0))
                    self.add_box(slope_len + 0.08, 0.14, 0.20, x=x + mid_x, y=gy, z0=mid_z - 0.14,
                                 mat="timber_dark", grp=grp, rot=(0, ang, 0))

    def hip_roof(self, w, d, h, x=0, y=0, z0=3.0, overhang=0.42, roof_mat="roof_terracotta",
                 ridge_mat="timber_dark", grp="roof"):
        """4-sided hipped medieval roof using loft."""
        hw = w * 0.5 + overhang
        hd = d * 0.5 + overhang
        rw = max(0.20, hw - hd * 0.68) if hw >= hd else 0.18
        rd = max(0.20, hd - hw * 0.68) if hd > hw else 0.18
        nm = self.uid("hip")
        self.lines.append(
            f"{nm} = loft([({f(z0)}, [({f(-hw)},{f(-hd)}),({f(hw)},{f(-hd)}),({f(hw)},{f(hd)}),({f(-hw)},{f(hd)})]),"
            f" ({f(z0+h)}, [({f(-rw)},{f(-rd)}),({f(rw)},{f(-rd)}),({f(rw)},{f(rd)}),({f(-rw)},{f(rd)})])])"
            f" | move({f(x)}, {f(y)}, 0) | {self.m(roof_mat)} | {self.g(grp)}"
        )
        self.add_box(rw * 2 + 0.25, rd * 2 + 0.25, 0.22, x=x, y=y, z0=z0 + h - 0.04, mat=ridge_mat, grp=grp)

    def shed_roof(self, w, d, h_drop, x=0, y=0, z_low=2.2, slope_dir="-y", overhang=0.30,
                  roof_mat="roof_shingle", grp="roof", thick=0.18):
        """Single-slope lean-to roof for workshops, porches, stalls."""
        if slope_dir in ("-y", "+y"):
            span = d + overhang * 2
            length = w + overhang * 2
            s_len = math.hypot(span, h_drop)
            ang = math.degrees(math.atan2(h_drop, span))
            rx = ang if slope_dir == "-y" else -ang
            self.add_box(length, s_len, thick, x=x, y=y, z0=z_low + h_drop * 0.5 - thick * 0.5,
                         mat=roof_mat, grp=grp, rot=(rx, 0, 0))
        else:
            span = w + overhang * 2
            length = d + overhang * 2
            s_len = math.hypot(span, h_drop)
            ang = math.degrees(math.atan2(h_drop, span))
            ry = -ang if slope_dir == "-x" else ang
            self.add_box(s_len, length, thick, x=x, y=y, z0=z_low + h_drop * 0.5 - thick * 0.5,
                         mat=roof_mat, grp=grp, rot=(0, ry, 0))

    def half_timber_story(self, w, d, h, x=0, y=0, z0=0.4, wall_mat="plaster_cream",
                          timber_mat="timber_dark", bays_x=3, bays_y=2,
                          with_braces=True, with_mid_rail=True, grp="body"):
        """
        Authentic Manor Lords Fachwerk (half-timber) story:
        - Main plaster box core
        - Corner & bay vertical posts slightly proud of plaster
        - Top plate, sill plate & optional mid rail
        - Diagonal timber corner braces on front/back faces
        """
        self.add_box(w, d, h, x=x, y=y, z0=z0, mat=wall_mat, grp=grp)
        p = 0.16  # timber beam thickness
        out = 0.04  # proud protrusion
        # Sill & top beams wrapping perimeter
        self.add_box(w + out * 2, d + out * 2, p, x=x, y=y, z0=z0, mat=timber_mat, grp=f"{grp}_timber")
        self.add_box(w + out * 2, d + out * 2, p, x=x, y=y, z0=z0 + h - p, mat=timber_mat, grp=f"{grp}_timber")
        if with_mid_rail and h >= 2.2:
            self.add_box(w + out * 2, d + out * 2, 0.12, x=x, y=y, z0=z0 + h * 0.45, mat=timber_mat, grp=f"{grp}_timber")

        # Vertical posts along X (front & back) and Y (left & right)
        posts = []
        for i in range(bays_x + 1):
            px = x - w * 0.5 + (w * i / bays_x)
            posts.append((px, y - d * 0.5, z0))
            posts.append((px, y + d * 0.5, z0))
        for j in range(1, bays_y):
            py = y - d * 0.5 + (d * j / bays_y)
            posts.append((x - w * 0.5, py, z0))
            posts.append((x + w * 0.5, py, z0))
        self.add_inst(f"box({f(p)}, {f(p)}, {f(h)}, z0=0) | {self.m(timber_mat)}", posts, grp=f"{grp}_timber", tag="fp")

        # Diagonal corner knee braces on front (-Y) and back (+Y) using exact endpoints via tube/box
        if with_braces and bays_x >= 2:
            bw = min(w / bays_x, 1.85)
            bh = h * 0.44 if with_mid_rail else h * 0.52
            dx = bw * 0.62
            dz = bh * 0.78
            b_len = math.hypot(dx, dz)
            ang = math.degrees(math.atan2(dx, dz))
            cz = z0 + h - 0.12 - dz * 0.5
            for sy in (-1, 1):
                by = y + sy * (d * 0.5 + 0.02)
                # Left upper corner brace connecting corner post to top plate
                self.add_box(0.11, 0.11, b_len, x=x - w * 0.5 + dx * 0.5, y=by,
                             z0=cz - b_len * 0.5, mat=timber_mat, grp=f"{grp}_timber", rot=(0, ang, 0))
                # Right upper corner brace connecting corner post to top plate
                self.add_box(0.11, 0.11, b_len, x=x + w * 0.5 - dx * 0.5, y=by,
                             z0=cz - b_len * 0.5, mat=timber_mat, grp=f"{grp}_timber", rot=(0, -ang, 0))

    def jetty_corbels(self, w, d, x=0, y=0, z_top=2.9, count_x=5, mat="timber_dark", grp="body_timber"):
        """Medieval overhanging upper-story wooden brackets (corbels) under jetty."""
        pts = []
        for i in range(count_x):
            px = x - w * 0.44 + (w * 0.88 * i / max(1, count_x - 1))
            pts.append((px, y - d * 0.5 - 0.10, z_top - 0.34))
            pts.append((px, y + d * 0.5 + 0.10, z_top - 0.34))
        self.add_inst(f"box(0.16, 0.38, 0.32, z0=0) | {self.m(mat)}", pts, grp=grp, tag="cb")

    def medieval_window(self, x, y, z0, face="-y", w=0.90, h=1.05, warm=True, shutters=False,
                        shutter_mat="wood_oak", grp="wins"):
        """3D recessed-feel timber framed window with sill, mullion cross & warm glow/glass."""
        pane_mat = "window_warm" if warm else "glass_lead"
        if face in ("-y", "+y"):
            s = -1 if face == "-y" else 1
            self.add_box(w + 0.16, 0.14, h + 0.16, x=x, y=y + s * 0.04, z0=z0 - 0.08, mat="timber_dark", grp=grp)
            self.add_box(w - 0.06, 0.18, h - 0.06, x=x, y=y + s * 0.05, z0=z0 + 0.03, mat=pane_mat, grp=grp)
            self.add_box(w + 0.24, 0.22, 0.10, x=x, y=y + s * 0.08, z0=z0 - 0.12, mat="stone_trim", grp=grp)
            # Vertical mullion bar
            self.add_box(0.06, 0.20, h, x=x, y=y + s * 0.06, z0=z0, mat="timber_dark", grp=grp)
            if shutters:
                self.add_box(w * 0.42, 0.07, h, x=x - w * 0.72, y=y + s * 0.08, z0=z0, mat=shutter_mat, grp=grp)
                self.add_box(w * 0.42, 0.07, h, x=x + w * 0.72, y=y + s * 0.08, z0=z0, mat=shutter_mat, grp=grp)
        else:
            s = -1 if face == "-x" else 1
            self.add_box(0.14, w + 0.16, h + 0.16, x=x + s * 0.04, y=y, z0=z0 - 0.08, mat="timber_dark", grp=grp)
            self.add_box(0.18, w - 0.06, h - 0.06, x=x + s * 0.05, y=y, z0=z0 + 0.03, mat=pane_mat, grp=grp)
            self.add_box(0.22, w + 0.24, 0.10, x=x + s * 0.08, y=y, z0=z0 - 0.12, mat="stone_trim", grp=grp)
            self.add_box(0.20, 0.06, h, x=x + s * 0.06, y=y, z0=z0, mat="timber_dark", grp=grp)

    def medieval_door(self, x, y, z0, face="-y", w=1.18, h=2.15, with_canopy=True,
                      roof_mat="roof_shingle", grp="entry"):
        """Heavy oak plank door with timber lintel frame, threshold step & optional small wood canopy."""
        if face in ("-y", "+y"):
            s = -1 if face == "-y" else 1
            self.add_box(w + 0.28, 0.24, h + 0.16, x=x, y=y + s * 0.06, z0=z0, mat="timber_dark", grp=grp)
            self.add_box(w, 0.18, h, x=x, y=y + s * 0.11, z0=z0, mat="wood_oak", grp=grp)
            self.add_box(w + 0.40, 0.55, 0.18, x=x, y=y + s * 0.34, z0=max(0, z0 - 0.18), mat="stone_ashlar", grp=grp)
            if with_canopy:
                self.shed_roof(w + 0.55, 0.90, 0.38, x=x, y=y + s * 0.48, z_low=z0 + h + 0.05,
                               slope_dir=face, overhang=0.06, roof_mat=roof_mat, grp=grp, thick=0.12)
        else:
            s = -1 if face == "-x" else 1
            self.add_box(0.24, w + 0.28, h + 0.16, x=x + s * 0.06, y=y, z0=z0, mat="timber_dark", grp=grp)
            self.add_box(0.18, w, h, x=x + s * 0.11, y=y, z0=z0, mat="wood_oak", grp=grp)
            self.add_box(0.55, w + 0.40, 0.18, x=x + s * 0.34, y=y, z0=max(0, z0 - 0.18), mat="stone_ashlar", grp=grp)
            if with_canopy:
                self.shed_roof(0.90, w + 0.55, 0.38, x=x + s * 0.48, y=y, z_low=z0 + h + 0.05,
                               slope_dir=face, overhang=0.06, roof_mat=roof_mat, grp=grp, thick=0.12)

    def dormer(self, x, y, z0, face="-y", w=1.45, d=1.55, h=1.10, roof_h=0.80,
               roof_mat="roof_terracotta", wall_mat="plaster_cream", grp="roof"):
        """Gabled attic dormer window projecting cleanly out of roof slope."""
        self.add_box(w, d, h, x=x, y=y, z0=z0, mat=wall_mat, grp=grp)
        if face in ("-y", "+y"):
            s = -1 if face == "-y" else 1
            self.gable_roof(w, d, roof_h, x=x, y=y, z0=z0 + h, axis="y", overhang=0.20,
                            roof_mat=roof_mat, gable_mat=wall_mat, thick=0.14, grp=grp, with_timber_barge=False)
            self.medieval_window(x, y + s * (d * 0.5), z0 + 0.16, face=face, w=w * 0.58, h=h * 0.68, grp="wins")
        else:
            s = -1 if face == "-x" else 1
            self.gable_roof(w, d, roof_h, x=x, y=y, z0=z0 + h, axis="x", overhang=0.20,
                            roof_mat=roof_mat, gable_mat=wall_mat, thick=0.14, grp=grp, with_timber_barge=False)
            self.medieval_window(x + s * (w * 0.5), y, z0 + 0.16, face=face, w=d * 0.58, h=h * 0.68, grp="wins")

    def stone_chimney(self, x, y, z0, h=4.5, w=0.95, d=0.85, mat="stone_ashlar", pot=True, grp="chimney"):
        """Stepped medieval stone/brick chimney stack with cap rim and clay pot."""
        self.add_box(w * 1.15, d * 1.15, h * 0.45, x=x, y=y, z0=z0, mat=mat, grp=grp)
        self.add_box(w, d, h * 0.55, x=x, y=y, z0=z0 + h * 0.45, mat=mat, grp=grp)
        self.add_box(w + 0.22, d + 0.22, 0.18, x=x, y=y, z0=z0 + h, mat="stone_trim", grp=grp)
        if pot:
            self.add_cyl(0.16, 0.46, x=x, y=y, z0=z0 + h + 0.18, segs=8, mat="roof_terracotta", grp=f"{grp}_top")

    def barrel(self, x, y, z0, r=0.34, h=0.88, grp="props"):
        nm = self.uid("brl")
        rm = r * 1.16
        self.lines.append(
            f"{nm} = revolve([(0,0),({f(r)},0),({f(rm)},{f(h*0.5)}),({f(r)},{f(h)}),(0,{f(h)})], segs=10)"
            f" | move({f(x)}, {f(y)}, {f(z0)}) | {self.m('wood_oak')} | {self.g(grp)}"
        )
        # Iron hoops
        self.add_pipe(rm * 0.99, rm * 0.93, 0.06, x=x, y=y, z0=z0 + h * 0.22, segs=10, mat="iron_forged", grp=grp)
        self.add_pipe(rm * 0.99, rm * 0.93, 0.06, x=x, y=y, z0=z0 + h * 0.72, segs=10, mat="iron_forged", grp=grp)

    def crate_stack(self, x, y, z0, grp="props"):
        self.add_box(0.85, 0.85, 0.78, x=x, y=y, z0=z0, mat="wood_plank", grp=grp)
        self.add_box(0.75, 0.75, 0.68, x=x + 0.88, y=y + 0.08, z0=z0, mat="wood_light", grp=grp)
        self.add_box(0.68, 0.68, 0.62, x=x + 0.42, y=y + 0.04, z0=z0 + 0.78, mat="wood_oak", grp=grp)

    def log_pile(self, x, y, z0, length=2.4, r=0.18, axis="x", grp="props"):
        """3-2-1 triangular stack of cut logs."""
        pts = []
        d = r * 2.02
        for row, cnt in [(0, 3), (1, 2), (2, 1)]:
            rz = z0 + r + row * r * 1.72
            for i in range(cnt):
                off = (i - (cnt - 1) * 0.5) * d
                if axis == "x":
                    pts.append((x, y + off, rz))
                else:
                    pts.append((x + off, y, rz))
        self.add_inst(f'cyl({f(r)}, {f(length)}, segs=8, axis="{axis}") | {self.m("wood_log")}', pts, grp=grp, tag="lg")

    def fence_run(self, x0, y0, x1, y1, z0=0.14, h=0.95, step=1.25, mat="wood_log", grp="fence"):
        """Wooden post-and-rail medieval fence segment."""
        dx, dy = x1 - x0, y1 - y0
        dist = math.hypot(dx, dy)
        if dist < 0.2:
            return
        ang = math.degrees(math.atan2(dy, dx))
        n = max(2, int(round(dist / step)) + 1)
        pts = [(x0 + dx * i / (n - 1), y0 + dy * i / (n - 1), z0) for i in range(n)]
        self.add_inst(f"cyl(0.075, {f(h)}, segs=6, z0=0) | {self.m(mat)}", pts, grp=grp, tag="fp")
        mx, my = (x0 + x1) * 0.5, (y0 + y1) * 0.5
        self.add_box(dist, 0.08, 0.09, x=mx, y=my, z0=z0 + h * 0.35, mat="wood_oak", grp=grp, rot=(0, 0, ang))
        self.add_box(dist, 0.08, 0.09, x=mx, y=my, z0=z0 + h * 0.74, mat="wood_oak", grp=grp, rot=(0, 0, ang))

    def wooden_wheel(self, x, y, z_center, r=0.85, thick=0.14, axis="x", spokes=8, grp="wheel"):
        """Multi-spoke medieval wooden cart/water wheel."""
        if axis == "x":
            self.add_pipe(r, r - 0.14, thick, x=x, y=y, z0=z_center, segs=16, mat="wood_oak", grp=grp, rot=(0, 90, 0))
            self.add_cyl(0.18, thick + 0.12, x=x, y=y, z0=z_center, segs=10, axis="x", mat="timber_dark", grp=grp)
            for i in range(spokes // 2):
                a = i * 180.0 / (spokes // 2)
                self.add_box(0.08, r * 1.90, 0.09, x=x, y=y, z0=z_center - 0.045, mat="timber_dark", grp=grp, rot=(a, 0, 0))
        else:
            self.add_pipe(r, r - 0.14, thick, x=x, y=y, z0=z_center, segs=16, mat="wood_oak", grp=grp, rot=(90, 0, 0))
            self.add_cyl(0.18, thick + 0.12, x=x, y=y, z0=z_center, segs=10, axis="y", mat="timber_dark", grp=grp)
            for i in range(spokes // 2):
                a = i * 180.0 / (spokes // 2)
                self.add_box(r * 1.90, 0.08, 0.09, x=x, y=y, z0=z_center - 0.045, mat="timber_dark", grp=grp, rot=(0, a, 0))

    def banner_pole(self, x, y, z0, h=4.2, color_mat="cloth_red", grp="flags"):
        self.add_cyl(0.06, h, x=x, y=y, z0=z0, segs=8, mat="timber_dark", grp=grp)
        self.add_box(0.08, 1.05, 0.07, x=x, y=y - 0.52, z0=z0 + h - 0.18, mat="timber_dark", grp=grp)
        self.add_box(0.06, 0.92, 1.45, x=x, y=y - 0.52, z0=z0 + h - 1.62, mat=color_mat, grp=grp)
        self.add_box(0.07, 0.35, 0.35, x=x, y=y - 0.52, z0=z0 + h - 1.08, mat="cloth_gold", grp=grp)

    def campfire(self, x, y, z0, grp="fire"):
        """Ring of hearth stones + charred logs + glowing ember flame."""
        pts = [(x + 0.52 * math.cos(i * math.pi / 4), y + 0.52 * math.sin(i * math.pi / 4), z0) for i in range(8)]
        self.add_inst(f"icosphere(0.16, subdiv=1) | scale(1.1, 0.9, 0.7) | {self.m('stone_dark')}", pts, grp=grp, tag="cs")
        self.add_box(0.75, 0.14, 0.14, x=x, y=y, z0=z0 + 0.04, mat="charcoal_black", grp=grp, rot=(0, 0, 28))
        self.add_box(0.75, 0.14, 0.14, x=x, y=y, z0=z0 + 0.08, mat="charcoal_black", grp=grp, rot=(0, 0, -40))
        self.add_cone(0.28, 0.04, 0.55, x=x, y=y, z0=z0 + 0.10, segs=8, mat="fire_ember", grp=f"{grp}_flame")

    def haystack(self, x, y, z0, r=1.15, h=1.85, grp="props"):
        self.add_cyl(r, h * 0.45, x=x, y=y, z0=z0, segs=10, mat="wheat_gold", grp=grp)
        self.add_cone(r * 1.04, 0.12, h * 0.65, x=x, y=y, z0=z0 + h * 0.42, segs=10, mat="wheat_gold", grp=grp)

    def sack_pile(self, x, y, z0, grp="props"):
        pts = [(x, y, z0 + 0.36), (x + 0.58, y + 0.14, z0 + 0.36), (x + 0.28, y - 0.12, z0 + 0.88)]
        self.add_inst(f"icosphere(0.36, subdiv=1) | scale(0.95, 0.78, 1.25) | {self.m('burlap_tan')}", pts, grp=grp, tag="sk")

    def market_awning(self, x, y, z0, w=2.6, d=1.5, mat_a="cloth_red", mat_b="canvas_cream",
                      face="-y", grp="awning"):
        """Striped fabric shop awning with timber support poles."""
        stripes = 5
        sw = w / stripes
        s = -1 if face == "-y" else 1
        ang = 18 if face == "-y" else -18
        for i in range(stripes):
            sx = x - w * 0.5 + sw * (i + 0.5)
            self.add_box(sw - 0.01, d, 0.07, x=sx, y=y + s * d * 0.5, z0=z0 + 0.18,
                         mat=(mat_a if i % 2 == 0 else mat_b), grp=grp, rot=(ang, 0, 0))
        # Two timber posts at front corners
        self.add_cyl(0.06, z0 + 0.02, x=x - w * 0.46, y=y + s * (d - 0.08), z0=0.14, segs=6, mat="timber_dark", grp=grp)
        self.add_cyl(0.06, z0 + 0.02, x=x + w * 0.46, y=y + s * (d - 0.08), z0=0.14, segs=6, mat="timber_dark", grp=grp)

    def build(self):
        return "\n".join(self.lines) + "\n"
