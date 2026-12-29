# -*- coding: utf-8 -*-
"""
sculta_ind_kit.py — High-Detail 19th-Century Victorian & Steam Industrial Sculta Macro Library
Reference Pillars: Anno 1800, Victoria 3, Transport Fever 2 (1850-1910), Railway Empire 2, Frostpunk.
Strict Rule: 100% authentic 1830-1905 brick, cast iron, wrought iron, sandstone, slate, glass & copper.
Convention: Z-up, z=0 ground, -Y front facade (exports to glTF +Z front). Human reference = 1.79m.
"""
import math

MATS = {
    # Ground & Industrial Yards
    "cobble_yard":     'mat("cobble_yard", color=(0.45, 0.44, 0.42), roughness=0.90)',
    "cobble_warm":     'mat("cobble_warm", color=(0.55, 0.51, 0.45), roughness=0.88)',
    "cinder_earth":    'mat("cinder_earth", color=(0.34, 0.31, 0.28), roughness=0.95)',
    "ballast_grey":    'mat("ballast_grey", color=(0.46, 0.44, 0.41), roughness=0.94)',
    "grass_park":      'mat("grass_park", color=(0.32, 0.50, 0.25), roughness=0.92)',
    "water_canal":     'mat("water_canal", color=(0.18, 0.38, 0.48), metallic=0.14, roughness=0.12)',

    # Authentic 19th-Century Masonry & Brickwork (rich weathered tones, never flat plastic)
    "brick_red":       'mat("brick_red", color=(0.58, 0.25, 0.18), roughness=0.86)',
    "brick_deep":      'mat("brick_deep", color=(0.46, 0.20, 0.16), roughness=0.88)',
    "brick_soot":      'mat("brick_soot", color=(0.30, 0.20, 0.18), roughness=0.90)',
    "brick_ochre":     'mat("brick_ochre", color=(0.68, 0.54, 0.36), roughness=0.84)',
    "stone_granite":   'mat("stone_granite", color=(0.48, 0.47, 0.45), roughness=0.86)',
    "stone_ashlar":    'mat("stone_ashlar", color=(0.66, 0.63, 0.57), roughness=0.82)',
    "stone_sand":      'mat("stone_sand", color=(0.76, 0.70, 0.59), roughness=0.80)',
    "stone_trim":      'mat("stone_trim", color=(0.82, 0.78, 0.70), roughness=0.76)',
    "stone_dark":      'mat("stone_dark", color=(0.33, 0.34, 0.36), roughness=0.86)',
    "plaster_cream":   'mat("plaster_cream", color=(0.84, 0.79, 0.69), roughness=0.82)',
    "plaster_sage":    'mat("plaster_sage", color=(0.68, 0.73, 0.65), roughness=0.82)',

    # Victorian Cast Iron, Riveted Steel, Copper & Brass
    "cast_iron":       'mat("cast_iron", color=(0.17, 0.19, 0.21), metallic=0.78, roughness=0.42)',
    "iron_rivet":      'mat("iron_rivet", color=(0.28, 0.31, 0.34), metallic=0.74, roughness=0.45)',
    "iron_rust":       'mat("iron_rust", color=(0.46, 0.24, 0.17), metallic=0.52, roughness=0.58)',
    "iron_vic_green":  'mat("iron_vic_green", color=(0.20, 0.36, 0.30), metallic=0.45, roughness=0.42)',
    "iron_cream":      'mat("iron_cream", color=(0.82, 0.80, 0.74), metallic=0.35, roughness=0.42)',
    "steel_rail":      'mat("steel_rail", color=(0.56, 0.59, 0.62), metallic=0.84, roughness=0.30)',
    "copper_pipe":     'mat("copper_pipe", color=(0.66, 0.36, 0.20), metallic=0.80, roughness=0.32)',
    "copper_patina":   'mat("copper_patina", color=(0.30, 0.58, 0.49), metallic=0.44, roughness=0.44)',
    "brass_bright":    'mat("brass_bright", color=(0.82, 0.62, 0.24), metallic=0.86, roughness=0.26)',
    "gold_leaf":       'mat("gold_leaf", color=(0.94, 0.76, 0.22), metallic=0.90, roughness=0.20)',

    # Roofs (Slate, Corrugated Iron, Industrial Terracotta)
    "roof_slate":      'mat("roof_slate", color=(0.26, 0.30, 0.36), roughness=0.76)',
    "roof_slate_lt":   'mat("roof_slate_lt", color=(0.35, 0.40, 0.46), roughness=0.76)',
    "roof_corrugated": 'mat("roof_corrugated", color=(0.42, 0.45, 0.48), metallic=0.50, roughness=0.50)',
    "roof_terra":      'mat("roof_terra", color=(0.64, 0.30, 0.19), roughness=0.80)',

    # Wood & Timber
    "wood_sleeper":    'mat("wood_sleeper", color=(0.26, 0.19, 0.13), roughness=0.88)',
    "wood_mahogany":   'mat("wood_mahogany", color=(0.36, 0.19, 0.12), roughness=0.72)',
    "wood_oak":        'mat("wood_oak", color=(0.48, 0.33, 0.20), roughness=0.78)',
    "wood_crate":      'mat("wood_crate", color=(0.64, 0.48, 0.30), roughness=0.80)',

    # Glass, Emissive Gas/Carbon-Filament Lamps & Molten Furnaces
    "glass_factory":   'mat("glass_factory", color=(0.24, 0.36, 0.45), metallic=0.22, roughness=0.10)',
    "glass_crystal":   'mat("glass_crystal", color=(0.58, 0.78, 0.86), metallic=0.18, roughness=0.08)',
    "window_warm":     'mat("window_warm", color=(0.95, 0.74, 0.36), emissive=(0.50, 0.32, 0.08), roughness=0.22)',
    "clock_face":      'mat("clock_face", color=(0.96, 0.92, 0.78), emissive=(0.42, 0.35, 0.18), roughness=0.28)',
    "fire_furnace":    'mat("fire_furnace", color=(1.00, 0.46, 0.10), emissive=(1.00, 0.42, 0.06), roughness=0.22)',
    "lamp_glow":       'mat("lamp_glow", color=(1.00, 0.84, 0.42), emissive=(0.95, 0.68, 0.20), roughness=0.20)',

    # Bulk Materials & Banners
    "coal_black":      'mat("coal_black", color=(0.13, 0.14, 0.16), roughness=0.94)',
    "ore_iron":        'mat("ore_iron", color=(0.52, 0.26, 0.18), metallic=0.28, roughness=0.74)',
    "ore_copper":      'mat("ore_copper", color=(0.34, 0.56, 0.42), metallic=0.30, roughness=0.70)',
    "lime_white":      'mat("lime_white", color=(0.82, 0.80, 0.74), roughness=0.90)',
    "sulfur_yellow":   'mat("sulfur_yellow", color=(0.86, 0.76, 0.24), roughness=0.86)',
    "niter_pale":      'mat("niter_pale", color=(0.88, 0.86, 0.74), roughness=0.86)',
    "flag_crimson":    'mat("flag_crimson", color=(0.72, 0.17, 0.16), roughness=0.82)',
    "flag_navy":       'mat("flag_navy", color=(0.18, 0.29, 0.50), roughness=0.82)',
    "flag_gold":       'mat("flag_gold", color=(0.86, 0.66, 0.20), roughness=0.80)',
    "canvas_cream":    'mat("canvas_cream", color=(0.86, 0.82, 0.72), roughness=0.88)',
    "foliage_green":   'mat("foliage_green", color=(0.24, 0.48, 0.22), roughness=0.86)',
}


def f(v):
    if abs(v) < 1e-6:
        return "0"
    s = f"{v:.3f}".rstrip("0").rstrip(".")
    return s if s != "-0" else "0"


class VictorianBuilder:
    """High-detail 19th-Century Victorian & Industrial Sculta-Pipe builder."""

    def __init__(self, prefix, header=""):
        self.prefix = prefix
        self.lines = []
        self._id = 0
        if header:
            for ln in header.strip().splitlines():
                self.lines.append(f"# {ln}")
            self.lines.append("")

    def uid(self, tag="p"):
        self._id += 1
        return f"{tag}_{self._id}"

    def m(self, key):
        return MATS[key]

    def g(self, sub):
        return f'group("{self.prefix}/{sub}")'

    def raw(self, line):
        self.lines.append(line)

    def box(self, sx, sy, sz, x=0, y=0, z0=0, mat="brick_red", grp="body", rot=None, name=None):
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

    def cyl(self, r, h, x=0, y=0, z0=0, segs=14, axis="z", mat="cast_iron", grp="body", rot=None, name=None):
        nm = name or self.uid("cy")
        if axis != "z":
            expr = f'cyl({f(r)}, {f(h)}, segs={segs}, axis="{axis}")'
            if rot:
                expr += f" | rot({f(rot[0])}, {f(rot[1])}, {f(rot[2])})"
            expr += f" | move({f(x)}, {f(y)}, {f(z0)})"
        elif rot:
            expr = f"cyl({f(r)}, {f(h)}, segs={segs}) | rot({f(rot[0])}, {f(rot[1])}, {f(rot[2])}) | move({f(x)}, {f(y)}, {f(z0 + h * 0.5)})"
        else:
            expr = f"cyl({f(r)}, {f(h)}, segs={segs}, z0={f(z0)})"
            if abs(x) > 1e-6 or abs(y) > 1e-6:
                expr += f" | move({f(x)}, {f(y)}, 0)"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def cone(self, r0, r1, h, x=0, y=0, z0=0, segs=14, mat="brick_red", grp="body", rotz=0, name=None):
        nm = name or self.uid("cn")
        expr = f"cone({f(r0)}, {f(r1)}, {f(h)}, segs={segs}, z0={f(z0)})"
        if abs(rotz) > 1e-6:
            expr += f" | rot(0, 0, {f(rotz)})"
        if abs(x) > 1e-6 or abs(y) > 1e-6:
            expr += f" | move({f(x)}, {f(y)}, 0)"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def pipe(self, ro, ri, h, x=0, y=0, z0=0, segs=14, mat="cast_iron", grp="body", rot=None, name=None):
        nm = name or self.uid("pp")
        if rot:
            expr = f"pipe({f(ro)}, {f(ri)}, {f(h)}, segs={segs}) | rot({f(rot[0])}, {f(rot[1])}, {f(rot[2])}) | move({f(x)}, {f(y)}, {f(z0)})"
        else:
            expr = f"pipe({f(ro)}, {f(ri)}, {f(h)}, segs={segs}, z0={f(z0)})"
            if abs(x) > 1e-6 or abs(y) > 1e-6:
                expr += f" | move({f(x)}, {f(y)}, 0)"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def tube(self, pts, r, mat="copper_pipe", grp="pipes", name=None):
        nm = name or self.uid("tb")
        pstr = ", ".join(f"({f(p[0])}, {f(p[1])}, {f(p[2])})" for p in pts)
        self.lines.append(f"{nm} = tube([{pstr}], r={f(r)}) | {self.m(mat)} | {self.g(grp)}")
        return nm

    def sphere(self, r, x=0, y=0, z=0, segs=14, rings=10, scale=None, mat="copper_patina", grp="roof", name=None):
        nm = name or self.uid("sp")
        expr = f"sphere({f(r)}, segs={segs}, rings={rings})"
        if scale:
            expr += f" | scale({f(scale[0])}, {f(scale[1])}, {f(scale[2])})"
        expr += f" | move({f(x)}, {f(y)}, {f(z)})"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def inst(self, proto_expr, positions, grp="details", rots=None, scales=None, tag=None):
        if not positions:
            return None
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
    # High-Detail Victorian Architectural Macros
    # ------------------------------------------------------------------

    def yard(self, w, d, h=0.22, mat="cobble_yard", curb="stone_granite", x=0, y=0):
        self.box(w, d, h, x=x, y=y, z0=0, mat=mat, grp="base")
        if curb:
            self.box(w + 0.42, d + 0.42, max(0.10, h - 0.05), x=x, y=y, z0=0, mat=curb, grp="base")

    def brick_hall(self, w, d, h, x=0, y=0, z0=0.22, wall_mat="brick_red", plinth_h=0.95,
                   bays_x=4, bays_y=3, floors=2, with_cornice=True, trim_mat="stone_sand",
                   pilaster_mat="brick_deep", grp="body"):
        """
        Detailed 19th-century Victorian red-brick & stone-dressed architectural block:
        - Rusticated granite/stone plinth skirt with beveled water-table cap
        - Brick wall massing with projecting vertical brick pilasters between bays
        - Stone belt stringcourses between floors
        - Corbelled stepped stone & brick projecting roof cornice + low parapet wall
        """
        # 1. Rusticated stone base plinth + cap molding
        self.box(w + 0.32, d + 0.32, plinth_h, x=x, y=y, z0=z0, mat="stone_granite", grp=grp)
        self.box(w + 0.42, d + 0.42, 0.16, x=x, y=y, z0=z0 + plinth_h, mat=trim_mat, grp=grp)
        body_z0 = z0 + plinth_h + 0.16
        body_h = max(1.2, h - plinth_h - 0.16)

        # 2. Main brick volume
        self.box(w, d, body_h, x=x, y=y, z0=body_z0, mat=wall_mat, grp=grp)

        # 3. Vertical brick pilasters framing every structural bay (gives real shadow relief!)
        pil_pts = []
        for i in range(bays_x + 1):
            px = x - w * 0.5 + (w * i / bays_x)
            pil_pts.append((px, y - d * 0.5 - 0.05, body_z0))
            pil_pts.append((px, y + d * 0.5 + 0.05, body_z0))
        for j in range(1, bays_y):
            py = y - d * 0.5 + (d * j / bays_y)
            pil_pts.append((x - w * 0.5 - 0.05, py, body_z0))
            pil_pts.append((x + w * 0.5 + 0.05, py, body_z0))
        self.inst(f"box(0.36, 0.36, {f(body_h)}, z0=0) | {self.m(pilaster_mat)}", pil_pts, grp=f"{grp}_trim", tag="pil")

        # 4. Horizontal stone stringcourses between floors
        if floors >= 2:
            for fl in range(1, floors):
                fz = body_z0 + body_h * (fl / floors)
                self.box(w + 0.28, d + 0.28, 0.18, x=x, y=y, z0=fz - 0.09, mat=trim_mat, grp=f"{grp}_trim")

        # 5. Stepped projecting Victorian cornice & roof parapet lip
        if with_cornice:
            top_z = z0 + h
            self.box(w + 0.36, d + 0.36, 0.18, x=x, y=y, z0=top_z - 0.32, mat=pilaster_mat, grp=f"{grp}_trim")
            self.box(w + 0.56, d + 0.56, 0.22, x=x, y=y, z0=top_z - 0.14, mat=trim_mat, grp=f"{grp}_trim")

    def factory_window_row(self, cx, wall_y_or_x, z0, count, span, w=1.25, h=1.85,
                           face="-y", warm=True, arched=True, grp="wins"):
        """
        True recessed-look 19th-century Victorian industrial/civic window row:
        - Projecting stone sill + stone lintel/arch keystone
        - Cast-iron surround frame
        - Multi-pane cast-iron mullion & transom grid
        - Warm amber lamp glow or reflective blue-slate factory glass
        """
        pane_mat = "window_warm" if warm else "glass_factory"
        positions = []
        for i in range(count):
            t = 0.0 if count == 1 else (i / (count - 1) - 0.5)
            positions.append(cx + t * span)

        if face in ("-y", "+y"):
            s = -1 if face == "-y" else 1
            pts = [(px, wall_y_or_x + s * 0.06, z0) for px in positions]
            # Outer iron surround frame
            self.inst(f"box({f(w + 0.18)}, 0.16, {f(h + 0.16)}, z0=0) | {self.m('cast_iron')}", pts, grp=grp, tag="wf")
            # Glass pane slightly proud of back of frame
            self.inst(f"box({f(w - 0.06)}, 0.20, {f(h - 0.08)}, z0=0.04) | {self.m(pane_mat)}",
                      [(px, wall_y_or_x + s * 0.07, z0) for px in positions], grp=grp, tag="wg")
            # Vertical & horizontal iron glazing bars (mullions/transoms)
            self.inst(f"box(0.06, 0.23, {f(h)}, z0=0.02) | {self.m('cast_iron')}",
                      [(px, wall_y_or_x + s * 0.08, z0) for px in positions], grp=grp, tag="wm")
            self.inst(f"box({f(w)}, 0.23, 0.06, z0={f(h * 0.48)}) | {self.m('cast_iron')}",
                      [(px, wall_y_or_x + s * 0.08, z0) for px in positions], grp=grp, tag="wt")
            # Stone projecting sill & lintel / arched brow
            self.inst(f"box({f(w + 0.34)}, 0.28, 0.14, z0=-0.12) | {self.m('stone_trim')}",
                      [(px, wall_y_or_x + s * 0.10, z0) for px in positions], grp=grp, tag="ws")
            lintel_h = 0.26 if arched else 0.18
            self.inst(f"box({f(w + 0.30)}, 0.26, {f(lintel_h)}, z0={f(h + 0.08)}) | {self.m('stone_sand')}",
                      [(px, wall_y_or_x + s * 0.09, z0) for px in positions], grp=grp, tag="wl")
            if arched:
                # Keystone accent at center top of lintel
                self.inst(f"box(0.24, 0.32, 0.34, z0={f(h + 0.06)}) | {self.m('stone_trim')}",
                          [(px, wall_y_or_x + s * 0.11, z0) for px in positions], grp=grp, tag="wk")
        else:
            s = -1 if face == "-x" else 1
            pts = [(wall_y_or_x + s * 0.06, py, z0) for py in positions]
            self.inst(f"box(0.16, {f(w + 0.18)}, {f(h + 0.16)}, z0=0) | {self.m('cast_iron')}", pts, grp=grp, tag="wf")
            self.inst(f"box(0.20, {f(w - 0.06)}, {f(h - 0.08)}, z0=0.04) | {self.m(pane_mat)}",
                      [(wall_y_or_x + s * 0.07, py, z0) for py in positions], grp=grp, tag="wg")
            self.inst(f"box(0.23, 0.06, {f(h)}, z0=0.02) | {self.m('cast_iron')}",
                      [(wall_y_or_x + s * 0.08, py, z0) for py in positions], grp=grp, tag="wm")
            self.inst(f"box(0.23, {f(w)}, 0.06, z0={f(h * 0.48)}) | {self.m('cast_iron')}",
                      [(wall_y_or_x + s * 0.08, py, z0) for py in positions], grp=grp, tag="wt")
            self.inst(f"box(0.28, {f(w + 0.34)}, 0.14, z0=-0.12) | {self.m('stone_trim')}",
                      [(wall_y_or_x + s * 0.10, py, z0) for py in positions], grp=grp, tag="ws")
            self.inst(f"box(0.26, {f(w + 0.30)}, 0.22, z0={f(h + 0.08)}) | {self.m('stone_sand')}",
                      [(wall_y_or_x + s * 0.09, py, z0) for py in positions], grp=grp, tag="wl")

    def sawtooth_roof(self, w, d, h=2.1, bays=3, x=0, y=0, z0=6.0, axis="x",
                      roof_mat="roof_slate", glass_mat="glass_crystal", grp="roof"):
        """
        Signature Anno 1800 / 19th-Century Industrial Sawtooth North-Light Roof!
        Creates crisp asymmetric triangular sawtooth ridges with glazed vertical clerestory faces.
        axis="x": bays repeat along X (glazing faces -X); axis="y": bays repeat along Y (glazing faces -Y).
        """
        if axis == "x":
            bw = w / bays
            for i in range(bays):
                bx0 = x - w * 0.5 + i * bw
                # Asymmetric triangle: vertical glass face at x=bx0, sloped slate back down to x=bx0+bw
                nm = self.uid("st")
                self.raw(
                    f"{nm} = extrude2d([(0, 0), ({f(bw)}, 0), (0.18, {f(h)})], {f(-d * 0.5)}, {f(d * 0.5)})"
                    f" | rot(90, 0, 0) | move({f(bx0)}, {f(y)}, {f(z0)}) | {self.m(roof_mat)} | {self.g(grp)}"
                )
                # Glazed skylight pane & iron mullions along the steep front face
                self.box(0.14, d - 0.5, h * 0.78, x=bx0 + 0.08, y=y, z0=z0 + 0.16, mat=glass_mat, grp=f"{grp}_glass")
                m_pts = [(bx0 + 0.04, y - d * 0.42 + (d * 0.84 * k / 4), z0 + 0.10) for k in range(5)]
                self.inst(f"box(0.16, 0.10, {f(h * 0.86)}, z0=0) | {self.m('cast_iron')}", m_pts, grp=f"{grp}_glass", tag="sm")
                # Ridge cap along sawtooth peak
                self.box(0.24, d + 0.16, 0.18, x=bx0 + 0.18, y=y, z0=z0 + h - 0.04, mat="cast_iron", grp=grp)
        else:
            bd = d / bays
            for i in range(bays):
                by0 = y - d * 0.5 + i * bd
                nm = self.uid("st")
                self.raw(
                    f"{nm} = extrude2d([(0, 0), ({f(bd)}, 0), (0.18, {f(h)})], {f(-w * 0.5)}, {f(w * 0.5)})"
                    f" | rot(90, 0, 90) | move({f(x)}, {f(by0)}, {f(z0)}) | {self.m(roof_mat)} | {self.g(grp)}"
                )
                self.box(w - 0.5, 0.14, h * 0.78, x=x, y=by0 + 0.08, z0=z0 + 0.16, mat=glass_mat, grp=f"{grp}_glass")
                m_pts = [(x - w * 0.42 + (w * 0.84 * k / 4), by0 + 0.04, z0 + 0.10) for k in range(5)]
                self.inst(f"box(0.10, 0.16, {f(h * 0.86)}, z0=0) | {self.m('cast_iron')}", m_pts, grp=f"{grp}_glass", tag="sm")
                self.box(w + 0.16, 0.24, 0.18, x=x, y=by0 + 0.18, z0=z0 + h - 0.04, mat="cast_iron", grp=grp)

    def gable_roof(self, w, d, h, x=0, y=0, z0=5.0, axis="x", overhang=0.42,
                   roof_mat="roof_slate", gable_mat="brick_red", ridge_mat="cast_iron",
                   thick=0.22, clerestory=False, grp="roof"):
        """Victorian pitched industrial roof with optional central monitor clerestory skylight."""
        if axis == "x":
            hs, hl = d * 0.5, w * 0.5
            nm = self.uid("gbl")
            self.raw(
                f"{nm} = extrude2d([({f(-hs)}, 0), ({f(hs)}, 0), (0, {f(h + thick * 0.35)})], {f(-hl)}, {f(hl)})"
                f" | rot(90, 0, 90) | move({f(x)}, {f(y)}, {f(z0)}) | {self.m(gable_mat)} | {self.g(grp)}"
            )
            slen = math.hypot(hs + overhang, h)
            ang = math.degrees(math.atan2(h, hs + overhang))
            my = (hs + overhang) * 0.5
            mz = z0 + h * 0.5 + thick * 0.14
            rlen = w + overhang * 2.0
            self.box(rlen, slen, thick, x=x, y=y - my, z0=mz - thick * 0.5, mat=roof_mat, grp=grp, rot=(ang, 0, 0))
            self.box(rlen, slen, thick, x=x, y=y + my, z0=mz - thick * 0.5, mat=roof_mat, grp=grp, rot=(-ang, 0, 0))
            self.box(rlen + 0.14, 0.28, 0.24, x=x, y=y, z0=z0 + h + 0.06, mat=ridge_mat, grp=grp)
            if clerestory and w >= 7.0:
                cw = w * 0.72
                cd = min(2.4, d * 0.34)
                cz = z0 + h - 0.35
                self.box(cw, cd, 1.15, x=x, y=y, z0=cz, mat="glass_factory", grp=f"{grp}_monitor")
                self.box(cw + 0.3, cd + 0.4, 0.20, x=x, y=y, z0=cz + 1.15, mat=roof_mat, grp=f"{grp}_monitor")
                m_pts = [(x - cw * 0.45 + cw * 0.9 * k / 5, y + sy * (cd * 0.5 + 0.03), cz) for k in range(6) for sy in (-1, 1)]
                self.inst(f"box(0.10, 0.10, 1.15, z0=0) | {self.m('cast_iron')}", m_pts, grp=f"{grp}_monitor", tag="cm")
        else:
            hs, hl = w * 0.5, d * 0.5
            nm = self.uid("gbl")
            self.raw(
                f"{nm} = extrude2d([({f(-hs)}, 0), ({f(hs)}, 0), (0, {f(h + thick * 0.35)})], {f(-hl)}, {f(hl)})"
                f" | rot(90, 0, 0) | move({f(x)}, {f(y)}, {f(z0)}) | {self.m(gable_mat)} | {self.g(grp)}"
            )
            slen = math.hypot(hs + overhang, h)
            ang = math.degrees(math.atan2(h, hs + overhang))
            mx = (hs + overhang) * 0.5
            mz = z0 + h * 0.5 + thick * 0.14
            rlen = d + overhang * 2.0
            self.box(slen, rlen, thick, x=x - mx, y=y, z0=mz - thick * 0.5, mat=roof_mat, grp=grp, rot=(0, -ang, 0))
            self.box(slen, rlen, thick, x=x + mx, y=y, z0=mz - thick * 0.5, mat=roof_mat, grp=grp, rot=(0, ang, 0))
            self.box(0.28, rlen + 0.14, 0.24, x=x, y=y, z0=z0 + h + 0.06, mat=ridge_mat, grp=grp)

    def mansard_roof(self, w, d, h=2.4, x=0, y=0, z0=6.0, roof_mat="roof_slate",
                     trim_mat="iron_rivet", dormers_x=3, grp="roof"):
        """Second-Empire / Victorian double-pitch Mansard slate roof with dormers & iron cresting."""
        hw, hd = w * 0.5 + 0.22, d * 0.5 + 0.22
        mw, md = w * 0.38, d * 0.38
        nm = self.uid("mns")
        self.raw(
            f"{nm} = loft(["
            f" ({f(z0)}, [({f(-hw)},{f(-hd)}),({f(hw)},{f(-hd)}),({f(hw)},{f(hd)}),({f(-hw)},{f(hd)})]),"
            f" ({f(z0 + h * 0.78)}, [({f(-mw)},{f(-md)}),({f(mw)},{f(-md)}),({f(mw)},{f(md)}),({f(-mw)},{f(md)})]),"
            f" ({f(z0 + h)}, [({f(-mw*0.65)},{f(-md*0.65)}),({f(mw*0.65)},{f(-md*0.65)}),({f(mw*0.65)},{f(md*0.65)}),({f(-mw*0.65)},{f(md*0.65)})])"
            f"]) | move({f(x)}, {f(y)}, 0) | {self.m(roof_mat)} | {self.g(grp)}"
        )
        # Cast-iron Victorian cresting rail around upper mansard crown
        self.box(mw * 2 + 0.18, md * 2 + 0.18, 0.18, x=x, y=y, z0=z0 + h * 0.78, mat=trim_mat, grp=grp)
        if dormers_x > 0:
            for i in range(dormers_x):
                t = 0.0 if dormers_x == 1 else (i / (dormers_x - 1) - 0.5)
                dx = x + t * (w * 0.68)
                self.box(1.15, 1.10, 1.25, x=dx, y=y - d * 0.44, z0=z0 + 0.22, mat="stone_sand", grp="dormers")
                self.box(0.75, 0.24, 0.85, x=dx, y=y - d * 0.44 - 0.52, z0=z0 + 0.40, mat="window_warm", grp="dormers")
                self.box(1.30, 1.25, 0.20, x=dx, y=y - d * 0.44, z0=z0 + 1.46, mat=roof_mat, grp="dormers")

    def brick_chimney_stack(self, x, y, z0=0.22, total_h=16.5, r_base=1.15, r_top=0.58,
                            segs=8, mat="brick_red", grp="chimney"):
        """
        Authentic 19th-Century Victorian Industrial Factory Smokestack:
        - Heavy dressed-stone square pedestal base
        - Tapered octagonal/round brick shaft with iron tension rings
        - Soot-darkened upper section + projecting corbelled brick crown cap!
        """
        ped_h = min(3.4, total_h * 0.24)
        pw = r_base * 2.25
        self.box(pw, pw, ped_h, x=x, y=y, z0=z0, mat="stone_granite", grp=grp)
        self.box(pw + 0.26, pw + 0.26, 0.24, x=x, y=y, z0=z0 + ped_h, mat="stone_trim", grp=grp)

        shaft_z0 = z0 + ped_h + 0.24
        shaft_h = total_h - ped_h - 0.24
        r_mid = r_base * 0.35 + r_top * 0.65
        # Lower brick shaft + upper soot-stained brick shaft
        self.cone(r_base, r_mid, shaft_h * 0.68, x=x, y=y, z0=shaft_z0, segs=segs, mat=mat, grp=grp)
        self.cone(r_mid, r_top, shaft_h * 0.32, x=x, y=y, z0=shaft_z0 + shaft_h * 0.68, segs=segs, mat="brick_soot", grp=grp)

        # Iron tension hoops wrapping chimney against thermal cracking
        for frac in (0.25, 0.52, 0.78):
            rz = shaft_z0 + shaft_h * frac
            rr = r_base + (r_top - r_base) * frac + 0.05
            self.pipe(rr, rr - 0.08, 0.14, x=x, y=y, z0=rz, segs=segs, mat="cast_iron", grp=grp)

        # Projecting Victorian corbelled brick crown & flue rim (grouped under chimney_top for future smoke!)
        top_z = z0 + total_h
        self.pipe(r_top + 0.24, r_top * 0.72, 0.32, x=x, y=y, z0=top_z - 0.48, segs=segs, mat="brick_deep", grp=f"{grp}_top")
        self.pipe(r_top + 0.34, r_top * 0.70, 0.28, x=x, y=y, z0=top_z - 0.18, segs=segs, mat="stone_trim", grp=f"{grp}_top")

    def cast_iron_arch_shed(self, w, d, wall_h=4.6, arch_h=3.6, x=0, y=0, z0=0.22,
                            ribs=5, axis="y", frame_mat="iron_vic_green", glass_mat="glass_crystal",
                            grp="train_shed"):
        """
        True 19th-Century Victorian Curved Glass & Cast-Iron Train Shed / Exhibition Vault!
        Extrudes a genuine thin-shell circular arc vault + external cast-iron arch ribs + side columns.
        axis="y": vault runs along Y (span across X); axis="x": vault runs along X (span across Y).
        """
        span = w if axis == "y" else d
        length = d if axis == "y" else w
        half_s = span * 0.5
        segs = 10
        outer_pts = []
        inner_pts = []
        t_shell = 0.18
        for i in range(segs + 1):
            ang = math.pi * (1.0 - i / segs)  # pi -> 0
            ox = math.cos(ang) * half_s
            oz = math.sin(ang) * arch_h
            outer_pts.append((ox, oz))
            inner_pts.append((math.cos(ang) * (half_s - t_shell), max(0.0, math.sin(ang) * (arch_h - t_shell))))
        poly = outer_pts + list(reversed(inner_pts))
        p_str = ", ".join(f"({f(p[0])}, {f(p[1])})" for p in poly)

        rot_expr = "rot(90, 0, 0)" if axis == "y" else "rot(90, 0, 90)"
        nm_v = self.uid("vlt")
        self.raw(
            f"{nm_v} = extrude2d([{p_str}], {f(-length * 0.5)}, {f(length * 0.5)})"
            f" | {rot_expr} | move({f(x)}, {f(y)}, {f(z0 + wall_h)}) | {self.m(glass_mat)} | {self.g(grp)}"
        )

        # Raised opaque iron arch ribs spaced evenly along vault length
        rib_outer = [(math.cos(math.pi * (1.0 - i / segs)) * (half_s + 0.14), math.sin(math.pi * (1.0 - i / segs)) * (arch_h + 0.14)) for i in range(segs + 1)]
        rib_inner = [(math.cos(math.pi * (1.0 - i / segs)) * (half_s - 0.24), max(0.0, math.sin(math.pi * (1.0 - i / segs)) * (arch_h - 0.24))) for i in range(segs + 1)]
        r_str = ", ".join(f"({f(p[0])}, {f(p[1])})" for p in (rib_outer + list(reversed(rib_inner))))
        proto_rib = f"extrude2d([{r_str}], -0.14, 0.14) | {rot_expr} | {self.m(frame_mat)}"
        rib_pos = []
        col_pos = []
        for k in range(ribs):
            off = -length * 0.48 + (length * 0.96 * k / max(1, ribs - 1))
            if axis == "y":
                rib_pos.append((x, y + off, z0 + wall_h))
                col_pos.append((x - half_s + 0.18, y + off, z0))
                col_pos.append((x + half_s - 0.18, y + off, z0))
            else:
                rib_pos.append((x + off, y, z0 + wall_h))
                col_pos.append((x + off, y - half_s + 0.18, z0))
                col_pos.append((x + off, y + half_s - 0.18, z0))
        self.inst(proto_rib, rib_pos, grp=f"{grp}_ribs", tag="rb")
        self.inst(f"cyl(0.20, {f(wall_h)}, segs=10, z0=0) | {self.m(frame_mat)}", col_pos, grp=f"{grp}_cols", tag="cl")

        # Longitudinal ridge lantern skylight running atop vault peak
        if axis == "y":
            self.box(1.4, length * 0.88, 0.65, x=x, y=y, z0=z0 + wall_h + arch_h - 0.10, mat=frame_mat, grp=f"{grp}_ribs")
        else:
            self.box(length * 0.88, 1.4, 0.65, x=x, y=y, z0=z0 + wall_h + arch_h - 0.10, mat=frame_mat, grp=f"{grp}_ribs")

    def rail_track(self, length, x=0, y=0, z0=0.22, axis="x", gauge=1.45, grp="rail"):
        """Authentic 19th-century standard-gauge timber-sleeper railway track with crushed stone ballast."""
        n_sleep = max(4, int(length / 0.72))
        if axis == "x":
            self.box(length, gauge + 1.35, 0.14, x=x, y=y, z0=z0, mat="ballast_grey", grp=grp)
            s_pts = [(x - length * 0.48 + length * 0.96 * i / (n_sleep - 1), y, z0 + 0.12) for i in range(n_sleep)]
            self.inst(f"box(0.22, {f(gauge + 0.72)}, 0.10, z0=0) | {self.m('wood_sleeper')}", s_pts, grp=grp, tag="sl")
            self.box(length, 0.10, 0.13, x=x, y=y - gauge * 0.5, z0=z0 + 0.22, mat="steel_rail", grp=grp)
            self.box(length, 0.10, 0.13, x=x, y=y + gauge * 0.5, z0=z0 + 0.22, mat="steel_rail", grp=grp)
        else:
            self.box(gauge + 1.35, length, 0.14, x=x, y=y, z0=z0, mat="ballast_grey", grp=grp)
            s_pts = [(x, y - length * 0.48 + length * 0.96 * i / (n_sleep - 1), z0 + 0.12) for i in range(n_sleep)]
            self.inst(f"box({f(gauge + 0.72)}, 0.22, 0.10, z0=0) | {self.m('wood_sleeper')}", s_pts, grp=grp, tag="sl")
            self.box(0.10, length, 0.13, x=x - gauge * 0.5, y=y, z0=z0 + 0.22, mat="steel_rail", grp=grp)
            self.box(0.10, length, 0.13, x=x + gauge * 0.5, y=y, z0=z0 + 0.22, mat="steel_rail", grp=grp)

    def industrial_door(self, x, y, z0, face="-y", w=2.2, h=2.9, mat="wood_mahogany", grp="entry"):
        """Tall Victorian arched/framed double factory or warehouse door."""
        if face in ("-y", "+y"):
            s = -1 if face == "-y" else 1
            self.box(w + 0.42, 0.28, h + 0.30, x=x, y=y + s * 0.08, z0=z0, mat="stone_trim", grp=grp)
            self.box(w, 0.20, h, x=x, y=y + s * 0.14, z0=z0, mat=mat, grp=grp)
            self.box(0.10, 0.24, h, x=x, y=y + s * 0.15, z0=z0, mat="cast_iron", grp=grp)
            self.box(w + 0.55, 0.24, 0.18, x=x, y=y + s * 0.12, z0=z0 + h + 0.22, mat="stone_sand", grp=grp)
        else:
            s = -1 if face == "-x" else 1
            self.box(0.28, w + 0.42, h + 0.30, x=x + s * 0.08, y=y, z0=z0, mat="stone_trim", grp=grp)
            self.box(0.20, w, h, x=x + s * 0.14, y=y, z0=z0, mat=mat, grp=grp)
            self.box(0.24, 0.10, h, x=x + s * 0.15, y=y, z0=z0, mat="cast_iron", grp=grp)
            self.box(0.24, w + 0.55, 0.18, x=x + s * 0.12, y=y, z0=z0 + h + 0.22, mat="stone_sand", grp=grp)

    def iron_fence_run(self, x0, y0, x1, y1, z0=0.22, h=1.25, grp="fence"):
        """Victorian wrought-iron spear railing atop a low stone dwarf wall."""
        dx, dy = x1 - x0, y1 - y0
        dist = math.hypot(dx, dy)
        if dist < 0.3:
            return
        ang = math.degrees(math.atan2(dy, dx))
        mx, my = (x0 + x1) * 0.5, (y0 + y1) * 0.5
        self.box(dist, 0.28, 0.36, x=mx, y=my, z0=z0, mat="stone_granite", grp=grp, rot=(0, 0, ang))
        self.box(dist, 0.08, 0.07, x=mx, y=my, z0=z0 + h - 0.12, mat="cast_iron", grp=grp, rot=(0, 0, ang))
        n = max(3, int(dist / 0.48))
        pts = [(x0 + dx * i / (n - 1), y0 + dy * i / (n - 1), z0 + 0.36) for i in range(n)]
        self.inst(f"box(0.055, 0.055, {f(h - 0.36)}, z0=0) | {self.m('cast_iron')}", pts, grp=grp, tag="fr")

    def gas_lamp(self, x, y, z0=0.22, h=3.4, grp="lamps"):
        """Classic 19th-century Victorian cast-iron gas/arc streetlamp."""
        self.cyl(0.14, 0.55, x=x, y=y, z0=z0, segs=8, mat="cast_iron", grp=grp)
        self.cyl(0.065, h - 0.85, x=x, y=y, z0=z0 + 0.55, segs=8, mat="cast_iron", grp=grp)
        self.box(0.32, 0.32, 0.44, x=x, y=y, z0=z0 + h - 0.38, mat="lamp_glow", grp=grp)
        self.cone(0.28, 0.04, 0.24, x=x, y=y, z0=z0 + h + 0.06, segs=6, mat="cast_iron", grp=grp)

    def cargo_crates(self, x, y, z0=0.22, grp="props"):
        self.box(1.05, 1.05, 0.95, x=x, y=y, z0=z0, mat="wood_crate", grp=grp)
        self.box(0.95, 0.95, 0.85, x=x + 1.12, y=y + 0.12, z0=z0, mat="wood_oak", grp=grp)
        self.box(0.85, 0.85, 0.78, x=x + 0.52, y=y + 0.06, z0=z0 + 0.95, mat="wood_crate", grp=grp)
        self.cyl(0.36, 0.96, x=x - 0.95, y=y - 0.15, z0=z0, segs=10, mat="iron_rust", grp=grp)

    def banner(self, x, y, z0=0.22, h=5.5, color="flag_crimson", grp="flags"):
        self.cyl(0.07, h, x=x, y=y, z0=z0, segs=8, mat="cast_iron", grp=grp)
        self.sphere(0.13, x=x, y=y, z=z0 + h + 0.06, segs=8, rings=6, mat="gold_leaf", grp=grp)
        self.box(0.08, 1.25, 0.08, x=x, y=y - 0.62, z0=z0 + h - 0.22, mat="cast_iron", grp=grp)
        self.box(0.06, 1.10, 1.85, x=x, y=y - 0.62, z0=z0 + h - 2.05, mat=color, grp=grp)

    def steam_locomotive_prop(self, x=0, y=0, z0=0.42, axis="x", grp="loco"):
        """Compact detailed 19th-century 4-4-0 steam locomotive + coal tender for stations/bridges/entities."""
        if axis == "x":
            # Main frame + boiler barrel + brass steam dome + flared smokestack + engineer cab
            self.box(5.8, 1.85, 0.45, x=x - 0.4, y=y, z0=z0 + 0.52, mat="cast_iron", grp=grp)
            self.cyl(0.76, 3.85, x=x - 1.2, y=y, z0=z0 + 1.65, segs=14, axis="x", mat="cast_iron", grp=grp)
            # Brass boiler bands
            for bx in (-2.5, -1.3, -0.1):
                self.pipe(0.79, 0.75, 0.12, x=x + bx, y=y, z0=z0 + 1.65, segs=14, mat="brass_bright", grp=grp, rot=(0, 90, 0))
            self.cyl(0.28, 1.35, x=x - 2.65, y=y, z0=z0 + 2.25, segs=12, mat="cast_iron", grp=grp)
            self.cone(0.28, 0.42, 0.42, x=x - 2.65, y=y, z0=z0 + 3.45, segs=12, mat="cast_iron", grp=grp)
            self.sphere(0.42, x=x - 1.2, y=y, z=z0 + 2.48, segs=10, rings=8, mat="brass_bright", grp=grp)
            # Red cowcatcher + glowing brass headlamp
            self.cone(0.88, 0.12, 0.95, x=x - 3.65, y=y, z0=z0 + 0.45, segs=4, mat="flag_crimson", grp=grp, rotz=45)
            self.cyl(0.20, 0.30, x=x - 3.18, y=y, z0=z0 + 2.15, segs=10, axis="x", mat="lamp_glow", grp=grp)
            # Victorian painted locomotive cab
            self.box(1.95, 2.05, 2.25, x=x + 1.45, y=y, z0=z0 + 0.95, mat="iron_vic_green", grp=grp)
            self.box(2.25, 2.25, 0.24, x=x + 1.45, y=y, z0=z0 + 3.18, mat="cast_iron", grp=grp)
            self.box(1.10, 2.14, 0.82, x=x + 1.45, y=y, z0=z0 + 2.02, mat="window_warm", grp=grp)
            # Driving wheels (grouped under wheels)
            for wx, wr in [(-2.6, 0.38), (-1.8, 0.38), (-0.4, 0.68), (0.95, 0.68)]:
                for sy in (-0.82, 0.82):
                    self.cyl(wr, 0.14, x=x + wx, y=y + sy, z0=z0 + wr, segs=12, axis="y", mat="flag_crimson", grp=f"{grp}_wheels")
            # Attached coal tender behind (+X)
            self.box(3.4, 1.92, 1.45, x=x + 4.45, y=y, z0=z0 + 0.72, mat="cast_iron", grp=f"{grp}_tender")
            self.box(3.0, 1.60, 0.55, x=x + 4.45, y=y, z0=z0 + 2.05, mat="coal_black", grp=f"{grp}_tender")
            for wx in (3.4, 4.45, 5.5):
                for sy in (-0.82, 0.82):
                    self.cyl(0.42, 0.14, x=x + wx, y=y + sy, z0=z0 + 0.42, segs=10, axis="y", mat="cast_iron", grp=f"{grp}_wheels")
        else:
            # Running along Y (front facing -Y)
            self.box(1.85, 5.8, 0.45, x=x, y=y - 0.4, z0=z0 + 0.52, mat="cast_iron", grp=grp)
            self.cyl(0.76, 3.85, x=x, y=y - 1.2, z0=z0 + 1.65, segs=14, axis="y", mat="cast_iron", grp=grp)
            self.cyl(0.28, 1.35, x=x, y=y - 2.65, z0=z0 + 2.25, segs=12, mat="cast_iron", grp=grp)
            self.cone(0.28, 0.42, 0.42, x=x, y=y - 2.65, z0=z0 + 3.45, segs=12, mat="cast_iron", grp=grp)
            self.sphere(0.42, x=x, y=y - 1.2, z=z0 + 2.48, segs=10, rings=8, mat="brass_bright", grp=grp)
            self.cyl(0.20, 0.30, x=x, y=y - 3.18, z0=z0 + 2.15, segs=10, axis="y", mat="lamp_glow", grp=grp)
            self.box(2.05, 1.95, 2.25, x=x, y=y + 1.45, z0=z0 + 0.95, mat="iron_vic_green", grp=grp)
            self.box(2.25, 2.25, 0.24, x=x, y=y + 1.45, z0=z0 + 3.18, mat="cast_iron", grp=grp)
            for wy, wr in [(-2.6, 0.38), (-1.8, 0.38), (-0.4, 0.68), (0.95, 0.68)]:
                for sx in (-0.82, 0.82):
                    self.cyl(wr, 0.14, x=x + sx, y=y + wy, z0=z0 + wr, segs=12, axis="x", mat="flag_crimson", grp=f"{grp}_wheels")
            self.box(1.92, 3.4, 1.45, x=x, y=y + 4.45, z0=z0 + 0.72, mat="cast_iron", grp=f"{grp}_tender")
            self.box(1.60, 3.0, 0.55, x=x, y=y + 4.45, z0=z0 + 2.05, mat="coal_black", grp=f"{grp}_tender")

    def build(self):
        return "\n".join(self.lines) + "\n"
