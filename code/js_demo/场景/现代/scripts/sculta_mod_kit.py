# -*- coding: utf-8 -*-
"""
sculta_mod_kit.py — High-Detail Modern Era 3 Industrial, Pipeline & Wonder Sculta Macro Library
Benchmark: Captain of Industry / Cities: Skylines 2 / Transport Fever 2 (Modern) / Satisfactory
Convention: Z-up, z0=0 ground, -Y front facade (auto-exports to glTF +Z front).
Scale: 1.79m human (Era 3 Blockman), standard flat belt height ~1.2m, pipe centerline ~1.4m or 4.8m rack.
"""
import math

MATS = {
    # Concrete, Asphalt & Ground
    "conc_pad":       'mat("conc_pad", color=(0.56, 0.58, 0.60), roughness=0.90)',
    "conc_light":     'mat("conc_light", color=(0.76, 0.78, 0.80), roughness=0.84)',
    "conc_mid":       'mat("conc_mid", color=(0.62, 0.64, 0.67), roughness=0.86)',
    "conc_dark":      'mat("conc_dark", color=(0.38, 0.40, 0.44), roughness=0.88)',
    "asphalt_dark":   'mat("asphalt_dark", color=(0.24, 0.26, 0.29), roughness=0.92)',
    "asphalt_line":   'mat("asphalt_line", color=(0.92, 0.88, 0.72), roughness=0.75)',

    # Modern Industrial Steel, Cladding & Cleanroom
    "steel_white":    'mat("steel_white", color=(0.86, 0.88, 0.90), metallic=0.22, roughness=0.46)',
    "steel_light":    'mat("steel_light", color=(0.72, 0.75, 0.79), metallic=0.42, roughness=0.42)',
    "steel_slate":    'mat("steel_slate", color=(0.40, 0.45, 0.52), metallic=0.48, roughness=0.44)',
    "steel_dark":     'mat("steel_dark", color=(0.24, 0.27, 0.32), metallic=0.62, roughness=0.42)',
    "steel_galv":     'mat("steel_galv", color=(0.66, 0.70, 0.74), metallic=0.68, roughness=0.34)',
    "alu_silver":     'mat("alu_silver", color=(0.82, 0.85, 0.89), metallic=0.78, roughness=0.26)',
    "copper_bus":     'mat("copper_bus", color=(0.84, 0.48, 0.24), metallic=0.82, roughness=0.28)',
    "clean_white":    'mat("clean_white", color=(0.92, 0.94, 0.97), metallic=0.14, roughness=0.32)',
    "clean_blue":     'mat("clean_blue", color=(0.24, 0.52, 0.78), metallic=0.26, roughness=0.38)',

    # Safety & Industrial Accent Coatings (Captain of Industry aesthetic!)
    "safety_yellow":  'mat("safety_yellow", color=(0.94, 0.74, 0.14), metallic=0.16, roughness=0.42)',
    "safety_orange":  'mat("safety_orange", color=(0.90, 0.42, 0.14), metallic=0.18, roughness=0.44)',
    "hazard_red":     'mat("hazard_red", color=(0.80, 0.20, 0.18), metallic=0.18, roughness=0.46)',
    "ind_blue":       'mat("ind_blue", color=(0.18, 0.44, 0.72), metallic=0.28, roughness=0.42)',
    "ind_teal":       'mat("ind_teal", color=(0.16, 0.56, 0.58), metallic=0.28, roughness=0.42)',
    "ind_green":      'mat("ind_green", color=(0.24, 0.58, 0.34), metallic=0.22, roughness=0.48)',
    "rubber_belt":    'mat("rubber_belt", color=(0.15, 0.17, 0.20), roughness=0.86)',

    # Glass, Solar, Greenery, Water & Glowing LEDs
    "glass_curtain":  'mat("glass_curtain", color=(0.44, 0.72, 0.88), metallic=0.28, roughness=0.12)',
    "glass_sight":    'mat("glass_sight", color=(0.76, 0.92, 0.98), metallic=0.12, roughness=0.06)',
    "glass_solar":    'mat("glass_solar", color=(0.14, 0.28, 0.56), metallic=0.42, roughness=0.18)',
    "led_cyan":       'mat("led_cyan", color=(0.22, 0.92, 0.98), emissive=(0.16, 0.82, 0.92), roughness=0.22)',
    "led_amber":      'mat("led_amber", color=(0.98, 0.72, 0.18), emissive=(0.90, 0.58, 0.10), roughness=0.22)',
    "led_green":      'mat("led_green", color=(0.24, 0.94, 0.46), emissive=(0.14, 0.82, 0.34), roughness=0.22)',
    "led_red":        'mat("led_red", color=(0.96, 0.24, 0.20), emissive=(0.88, 0.16, 0.12), roughness=0.22)',
    "window_warm":    'mat("window_warm", color=(0.95, 0.84, 0.54), emissive=(0.44, 0.32, 0.12), roughness=0.20)',
    "grass_turf":     'mat("grass_turf", color=(0.28, 0.62, 0.26), roughness=0.88)',
    "water_bay":      'mat("water_bay", color=(0.18, 0.44, 0.62), metallic=0.18, roughness=0.14)',

    # 10 Distinct Captain-of-Industry Fluid & Gas Media
    "fl_crude":       'mat("fl_crude", color=(0.12, 0.10, 0.09), metallic=0.24, roughness=0.16)',
    "fl_diesel":      'mat("fl_diesel", color=(0.90, 0.60, 0.10), emissive=(0.18, 0.11, 0.01), roughness=0.18)',
    "fl_heavy":       'mat("fl_heavy", color=(0.29, 0.18, 0.11), metallic=0.12, roughness=0.24)',
    "fl_naphtha":     'mat("fl_naphtha", color=(0.91, 0.83, 0.30), emissive=(0.16, 0.14, 0.02), roughness=0.18)',
    "fl_water":       'mat("fl_water", color=(0.14, 0.66, 0.94), emissive=(0.04, 0.18, 0.30), roughness=0.14)',
    "fl_brine":       'mat("fl_brine", color=(0.42, 0.77, 0.78), emissive=(0.06, 0.14, 0.16), roughness=0.18)',
    "fl_waste":       'mat("fl_waste", color=(0.36, 0.48, 0.16), roughness=0.34)',
    "fl_acid":        'mat("fl_acid", color=(0.71, 0.22, 0.91), emissive=(0.30, 0.08, 0.42), roughness=0.16)',
    "fl_steam":       'mat("fl_steam", color=(0.90, 0.96, 1.00), emissive=(0.22, 0.26, 0.32), roughness=0.24)',
    "fl_gas":         'mat("fl_gas", color=(0.18, 0.89, 0.77), emissive=(0.08, 0.32, 0.28), roughness=0.20)',
    "fl_chlorine":    'mat("fl_chlorine", color=(0.72, 0.87, 0.22), emissive=(0.22, 0.28, 0.04), roughness=0.20)',

    # Extra Resource & Product Materials (All 3 Eras!)
    "wood_bark":      'mat("wood_bark", color=(0.40, 0.26, 0.15), roughness=0.88)',
    "wood_cut":       'mat("wood_cut", color=(0.76, 0.58, 0.34), roughness=0.80)',
    "wood_plank":     'mat("wood_plank", color=(0.70, 0.52, 0.29), roughness=0.78)',
    "charcoal":       'mat("charcoal", color=(0.16, 0.17, 0.19), roughness=0.92)',
    "clay_red":       'mat("clay_red", color=(0.66, 0.38, 0.24), roughness=0.90)',
    "brick_red":      'mat("brick_red", color=(0.68, 0.28, 0.20), roughness=0.84)',
    "ore_iron":       'mat("ore_iron", color=(0.56, 0.27, 0.19), metallic=0.36, roughness=0.68)',
    "iron_ingot":     'mat("iron_ingot", color=(0.56, 0.60, 0.66), metallic=0.78, roughness=0.34)',
    "sand_white":     'mat("sand_white", color=(0.90, 0.84, 0.62), roughness=0.92)',
    "gold_bar":       'mat("gold_bar", color=(0.96, 0.78, 0.20), metallic=0.90, roughness=0.20)',
    "wheat_gold":     'mat("wheat_gold", color=(0.86, 0.72, 0.26), roughness=0.88)',
    "burlap_tan":     'mat("burlap_tan", color=(0.78, 0.68, 0.50), roughness=0.92)',
    "bread_crust":    'mat("bread_crust", color=(0.82, 0.52, 0.22), roughness=0.76)',
    "cloth_royal":    'mat("cloth_royal", color=(0.64, 0.22, 0.28), roughness=0.84)',
    "cloth_blue":     'mat("cloth_blue", color=(0.24, 0.44, 0.72), roughness=0.84)',
    "cloth_cream":    'mat("cloth_cream", color=(0.92, 0.89, 0.82), roughness=0.86)',
    "sulfur_yel":     'mat("sulfur_yel", color=(0.94, 0.86, 0.20), roughness=0.64)',
    "pcb_green":      'mat("pcb_green", color=(0.10, 0.48, 0.24), metallic=0.14, roughness=0.36)',
    "wafer_irid":     'mat("wafer_irid", color=(0.34, 0.48, 0.84), metallic=0.82, roughness=0.10)',
    "titanium_sheen": 'mat("titanium_sheen", color=(0.74, 0.76, 0.84), metallic=0.84, roughness=0.22)',
    "cardboard":      'mat("cardboard", color=(0.72, 0.56, 0.36), roughness=0.86)',
    "pcb_black":      'mat("pcb_black", color=(0.11, 0.13, 0.16), metallic=0.18, roughness=0.34)',
    "nickel_fin":     'mat("nickel_fin", color=(0.78, 0.81, 0.86), metallic=0.88, roughness=0.20)',
    "poly_foup":      'mat("poly_foup", color=(0.24, 0.28, 0.34), metallic=0.14, roughness=0.18)',
    "mli_gold":       'mat("mli_gold", color=(0.95, 0.72, 0.14), metallic=0.92, roughness=0.22)',

    # Modern Military, Aviation, Naval & High-Speed Rail (HSR) Calibrated PBR Swatches
    "mil_olive":      'mat("mil_olive", color=(0.27, 0.33, 0.22), metallic=0.14, roughness=0.68)',
    "mil_forest":     'mat("mil_forest", color=(0.19, 0.25, 0.17), metallic=0.12, roughness=0.72)',
    "mil_tan":        'mat("mil_tan", color=(0.64, 0.56, 0.42), metallic=0.10, roughness=0.72)',
    "mil_era":        'mat("mil_era", color=(0.22, 0.27, 0.20), metallic=0.24, roughness=0.58)',
    "mil_gunmetal":   'mat("mil_gunmetal", color=(0.20, 0.22, 0.25), metallic=0.76, roughness=0.34)',
    "brass_shell":    'mat("brass_shell", color=(0.88, 0.68, 0.24), metallic=0.88, roughness=0.22)',
    "stealth_ram":    'mat("stealth_ram", color=(0.26, 0.30, 0.36), metallic=0.46, roughness=0.32)',
    "stealth_edge":   'mat("stealth_edge", color=(0.42, 0.46, 0.52), metallic=0.42, roughness=0.36)',
    "canopy_gold":    'mat("canopy_gold", color=(0.76, 0.62, 0.26), metallic=0.62, roughness=0.08)',
    "navy_hull":      'mat("navy_hull", color=(0.54, 0.58, 0.63), metallic=0.26, roughness=0.48)',
    "navy_dark":      'mat("navy_dark", color=(0.32, 0.36, 0.41), metallic=0.30, roughness=0.54)',
    "navy_red_boot":  'mat("navy_red_boot", color=(0.56, 0.18, 0.16), metallic=0.14, roughness=0.62)',
    "flight_deck":    'mat("flight_deck", color=(0.23, 0.25, 0.28), roughness=0.86)',
    "hsr_white":      'mat("hsr_white", color=(0.93, 0.95, 0.97), metallic=0.24, roughness=0.22)',
    "hsr_crimson":    'mat("hsr_crimson", color=(0.80, 0.12, 0.15), metallic=0.32, roughness=0.26)',
    "hsr_window":     'mat("hsr_window", color=(0.10, 0.13, 0.18), metallic=0.45, roughness=0.10)',
    "hsr_barrier":    'mat("hsr_barrier", color=(0.36, 0.64, 0.82), metallic=0.18, roughness=0.14)',
}


def f(v):
    if abs(v) < 1e-6:
        return "0"
    s = f"{v:.3f}".rstrip("0").rstrip(".")
    return s if s != "-0" else "0"


class ModernBuilder:
    """High-precision Sculta 0.4.7 builder for Era 3 Industrial Facilities, CoI Pipelines, Wonders & 3-Era Resources."""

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

    def box(self, sx, sy, sz, x=0, y=0, z0=0, mat="steel_light", grp="body", rot=None):
        nm = self.uid("bx")
        if rot:
            rx, ry, rz = rot
            expr = f"box({f(sx)}, {f(sy)}, {f(sz)}) | rot({f(rx)}, {f(ry)}, {f(rz)}) | move({f(x)}, {f(y)}, {f(z0 + sz * 0.5)})"
        else:
            expr = f"box({f(sx)}, {f(sy)}, {f(sz)}, z0={f(z0)})"
            if abs(x) > 1e-6 or abs(y) > 1e-6:
                expr += f" | move({f(x)}, {f(y)}, 0)"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def cyl(self, r, h, x=0, y=0, z0=0, segs=14, axis="z", mat="steel_galv", grp="body", rot=None):
        nm = self.uid("cy")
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

    def cone(self, r0, r1, h, x=0, y=0, z0=0, segs=12, mat="steel_slate", grp="body", rotz=0):
        nm = self.uid("cn")
        expr = f"cone({f(r0)}, {f(r1)}, {f(h)}, segs={segs}, z0={f(z0)})"
        if abs(rotz) > 1e-4:
            expr += f" | rot(0, 0, {f(rotz)})"
        if abs(x) > 1e-6 or abs(y) > 1e-6:
            expr += f" | move({f(x)}, {f(y)}, 0)"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def sphere(self, r, x=0, y=0, z=0, segs=16, rings=10, scale=None, mat="steel_white", grp="body"):
        nm = self.uid("sp")
        expr = f"sphere({f(r)}, segs={segs}, rings={rings})"
        if scale:
            expr += f" | scale({f(scale[0])}, {f(scale[1])}, {f(scale[2])})"
        expr += f" | move({f(x)}, {f(y)}, {f(z)})"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def pipe(self, ro, ri, h, x=0, y=0, z0=0, segs=16, mat="steel_galv", grp="body", rot=None):
        nm = self.uid("pp")
        if rot:
            expr = f"pipe({f(ro)}, {f(ri)}, {f(h)}, segs={segs}) | rot({f(rot[0])}, {f(rot[1])}, {f(rot[2])}) | move({f(x)}, {f(y)}, {f(z0)})"
        else:
            expr = f"pipe({f(ro)}, {f(ri)}, {f(h)}, segs={segs}, z0={f(z0)})"
            if abs(x) > 1e-6 or abs(y) > 1e-6:
                expr += f" | move({f(x)}, {f(y)}, 0)"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def tube(self, pts, r, mat="steel_galv", grp="pipes"):
        nm = self.uid("tb")
        pstr = ", ".join(f"({f(p[0])}, {f(p[1])}, {f(p[2])})" for p in pts)
        self.lines.append(f"{nm} = tube([{pstr}], r={f(r)}) | {self.m(mat)} | {self.g(grp)}")
        return nm

    def inst(self, proto_expr, positions, grp="details", rots=None, scales=None, tag="in"):
        nm = self.uid(tag)
        pnm = f"_{nm}"
        self.lines.append(f"{pnm} = {proto_expr}")
        at_s = "[" + ", ".join(f"({f(p[0])}, {f(p[1])}, {f(p[2])})" for p in positions) + "]"
        ex = ""
        if rots:
            ex += ", rot=[" + ", ".join(f"({f(r[0])}, {f(r[1])}, {f(r[2])})" for r in rots) + "]"
        if scales:
            ex += ", scale=[" + ", ".join(f"({f(s[0])}, {f(s[1])}, {f(s[2])})" for s in scales) + "]"
        self.lines.append(f'{nm} = inst({pnm}, at={at_s}{ex}, group="{self.prefix}/{grp}", name="{nm}")')
        return nm

    # ------------------------------------------------------------------
    # Modern Industrial & Captain-of-Industry Architectural Macros
    # ------------------------------------------------------------------

    def pad(self, w, d, h=0.28, mat="conc_pad", curb="conc_dark", hazard_strip=True):
        """Concrete industrial foundation slab with chamfer curb & optional safety perimeter lines."""
        self.box(w, d, h, x=0, y=0, z0=0, mat=mat, grp="base")
        if curb:
            self.box(w + 0.36, d + 0.36, max(0.10, h - 0.08), x=0, y=0, z0=0, mat=curb, grp="base")
        if hazard_strip:
            for sy in (-d * 0.47, d * 0.47):
                self.box(w * 0.84, 0.18, 0.03, x=0, y=sy, z0=h, mat="safety_yellow", grp="base")

    def steel_hall(self, w, d, h, x=0, y=0, z0=0.28, wall_mat="steel_light", accent_mat="ind_blue",
                   bays_x=5, bays_y=3, grp="hall", hvac=True, clerestory=True):
        """Detailed modern industrial corrugated-steel factory hall with H-columns, concrete plinth, clerestory & HVAC."""
        plinth_h = min(1.6, h * 0.22)
        self.box(w + 0.12, d + 0.12, plinth_h, x=x, y=y, z0=z0, mat="conc_mid", grp=grp)
        self.box(w, d, h - plinth_h, x=x, y=y, z0=z0 + plinth_h, mat=wall_mat, grp=grp)
        # Signature upper horizontal company accent fascia band + roof parapet
        self.box(w + 0.24, d + 0.24, 0.55, x=x, y=y, z0=z0 + h - 0.65, mat=accent_mat, grp=grp)
        self.box(w + 0.30, d + 0.30, 0.24, x=x, y=y, z0=z0 + h, mat="steel_dark", grp=grp)
        # External structural H-beam wall ribs along X and Y
        cols_x = [(x - w * 0.5 + i * w / bays_x, y + sy * (d * 0.5 + 0.06), z0)
                  for i in range(bays_x + 1) for sy in (-1, 1)]
        self.inst(f"box(0.24, 0.22, {f(h)}, z0=0) | {self.m('steel_slate')}", cols_x, grp=grp, tag="hc")
        if bays_y >= 2:
            cols_y = [(x + sx * (w * 0.5 + 0.06), y - d * 0.5 + j * d / bays_y, z0)
                      for j in range(1, bays_y) for sx in (-1, 1)]
            self.inst(f"box(0.22, 0.24, {f(h)}, z0=0) | {self.m('steel_slate')}", cols_y, grp=grp, tag="hy")
        # Continuous modern industrial clerestory ribbon windows along front & back
        if clerestory and h >= 4.5:
            wz = z0 + h * 0.62
            wh = min(1.55, h * 0.22)
            for sy in (-1, 1):
                self.box(w * 0.88, 0.14, wh, x=x, y=y + sy * (d * 0.5 + 0.02), z0=wz, mat="glass_curtain", grp="windows")
                self.box(w * 0.90, 0.22, 0.12, x=x, y=y + sy * (d * 0.5 + 0.05), z0=wz + wh, mat="steel_dark", grp="windows")
        # Rooftop HVAC chiller banks & safety skylight monitor
        if hvac and w >= 7.0:
            n_ac = max(2, min(4, int(w / 4.2)))
            ac_pts = [(x - (n_ac - 1) * 1.4 + k * 2.8, y, z0 + h + 0.24) for k in range(n_ac)]
            self.inst(f"box(1.9, 1.5, 1.05, z0=0) | {self.m('steel_galv')}", ac_pts, grp="rooftop", tag="ac")
            fan_pts = [(p[0], p[1], p[2] + 1.05) for p in ac_pts]
            self.inst(f"cyl(0.55, 0.16, segs=10, z0=0) | {self.m('steel_dark')}", fan_pts, grp="rooftop", tag="fn")

    def port_flat_belt(self, x, y, z0=0.28, face="-x", io="in", grp="ports"):
        """
        Captain of Industry Standard Flat Conveyor Belt Port Socket:
        - Yellow steel portal hood, protruding rollers, dark rubber chute, cyan (IN) / amber (OUT) LED indicator!
        """
        led_m = "led_cyan" if io == "in" else "led_amber"
        if face in ("-x", "+x"):
            s = -1 if face == "-x" else 1
            self.box(1.45, 2.25, 2.15, x=x + s * 0.45, y=y, z0=z0, mat="steel_dark", grp=grp)
            self.box(0.28, 2.45, 2.30, x=x + s * 1.10, y=y, z0=z0, mat="safety_yellow", grp=grp)
            self.box(1.35, 1.55, 0.22, x=x + s * 1.05, y=y, z0=z0 + 0.85, mat="rubber_belt", grp=grp)
            self.box(0.18, 1.85, 0.22, x=x + s * 1.24, y=y, z0=z0 + 2.02, mat=led_m, grp=grp)
            # Support legs down to slab
            for sy in (-0.82, 0.82):
                self.box(0.16, 0.16, 0.85, x=x + s * 1.50, y=y + sy, z0=z0, mat="steel_slate", grp=grp)
        else:
            s = -1 if face == "-y" else 1
            self.box(2.25, 1.45, 2.15, x=x, y=y + s * 0.45, z0=z0, mat="steel_dark", grp=grp)
            self.box(2.45, 0.28, 2.30, x=x, y=y + s * 1.10, z0=z0, mat="safety_yellow", grp=grp)
            self.box(1.55, 1.35, 0.22, x=x, y=y + s * 1.05, z0=z0 + 0.85, mat="rubber_belt", grp=grp)
            self.box(1.85, 0.18, 0.22, x=x, y=y + s * 1.24, z0=z0 + 2.02, mat=led_m, grp=grp)
            for sx in (-0.82, 0.82):
                self.box(0.16, 0.16, 0.85, x=x + sx, y=y + s * 1.50, z0=z0, mat="steel_slate", grp=grp)

    def port_bulk_u(self, x, y, z0=0.28, face="-x", io="in", grp="ports"):
        """Captain of Industry U-Bulk Loose Material Chute Port (distinct orange-framed hopper & U-trough!)."""
        led_m = "led_cyan" if io == "in" else "led_amber"
        if face in ("-x", "+x"):
            s = -1 if face == "-x" else 1
            self.box(1.5, 2.3, 2.5, x=x + s * 0.5, y=y, z0=z0, mat="steel_slate", grp=grp)
            self.box(0.32, 2.55, 2.65, x=x + s * 1.15, y=y, z0=z0, mat="safety_orange", grp=grp)
            self.box(1.5, 1.45, 0.55, x=x + s * 1.15, y=y, z0=z0 + 0.88, mat="steel_dark", grp=grp)
            self.box(0.20, 1.9, 0.24, x=x + s * 1.32, y=y, z0=z0 + 2.38, mat=led_m, grp=grp)
        else:
            s = -1 if face == "-y" else 1
            self.box(2.3, 1.5, 2.5, x=x, y=y + s * 0.5, z0=z0, mat="steel_slate", grp=grp)
            self.box(2.55, 0.32, 2.65, x=x, y=y + s * 1.15, z0=z0, mat="safety_orange", grp=grp)
            self.box(1.45, 1.5, 0.55, x=x, y=y + s * 1.15, z0=z0 + 0.88, mat="steel_dark", grp=grp)
            self.box(1.9, 0.20, 0.24, x=x, y=y + s * 1.32, z0=z0 + 2.38, mat=led_m, grp=grp)

    def port_pipe_socket(self, x, y, z_center=1.55, face="-x", fluid_mat="fl_crude", io="in", grp="pipe_ports"):
        """
        Captain of Industry Flanged Fluid/Gas Pipe Port Socket:
        - Heavy bolted steel mounting plate, transparent sight-glass stub exposing fluid color, ISO color band & flow LED!
        """
        led_m = "led_cyan" if io == "in" else "led_amber"
        if face in ("-x", "+x"):
            s = -1 if face == "-x" else 1
            self.box(0.26, 1.45, 1.45, x=x + s * 0.12, y=y, z0=z_center - 0.72, mat="steel_dark", grp=grp)
            self.cyl(0.32, 1.35, x=x + s * 0.78, y=y, z0=z_center, segs=12, axis="x", mat=fluid_mat, grp=grp)
            self.pipe(0.42, 0.34, 0.65, x=x + s * 0.72, y=y, z0=z_center, segs=12, mat="glass_sight", grp=grp, rot=(0, 90, 0))
            self.cyl(0.52, 0.16, x=x + s * 1.38, y=y, z0=z_center, segs=12, axis="x", mat=fluid_mat, grp=grp)
            self.cyl(0.56, 0.12, x=x + s * 1.46, y=y, z0=z_center, segs=12, axis="x", mat="steel_galv", grp=grp)
            self.box(0.16, 0.55, 0.16, x=x + s * 0.26, y=y, z0=z_center + 0.62, mat=led_m, grp=grp)
        else:
            s = -1 if face == "-y" else 1
            self.box(1.45, 0.26, 1.45, x=x, y=y + s * 0.12, z0=z_center - 0.72, mat="steel_dark", grp=grp)
            self.cyl(0.32, 1.35, x=x, y=y + s * 0.78, z0=z_center, segs=12, axis="y", mat=fluid_mat, grp=grp)
            self.pipe(0.42, 0.34, 0.65, x=x, y=y + s * 0.72, z0=z_center, segs=12, mat="glass_sight", grp=grp, rot=(90, 0, 0))
            self.cyl(0.52, 0.16, x=x, y=y + s * 1.38, z0=z_center, segs=12, axis="y", mat=fluid_mat, grp=grp)
            self.cyl(0.56, 0.12, x=x, y=y + s * 1.46, z0=z_center, segs=12, axis="y", mat="steel_galv", grp=grp)
            self.box(0.55, 0.16, 0.16, x=x, y=y + s * 0.26, z0=z_center + 0.62, mat=led_m, grp=grp)

    def process_column(self, x, y, z0, r=1.55, h=14.5, mat="steel_galv", band_mat="safety_orange", decks=3, grp="column"):
        """Detailed petrochemical/refinery distillation column with catwalk rings, safety yellow handrails & top dome."""
        self.cyl(r * 1.15, 1.4, x=x, y=y, z0=z0, segs=14, mat="conc_dark", grp=grp)
        self.cyl(r, h, x=x, y=y, z0=z0 + 1.4, segs=16, mat=mat, grp=grp)
        self.sphere(r, x=x, y=y, z=z0 + 1.4 + h, segs=16, rings=8, scale=(1.0, 1.0, 0.65), mat=mat, grp=grp)
        # Signature high-visibility banding
        self.pipe(r + 0.06, r - 0.02, 0.65, x=x, y=y, z0=z0 + 1.4 + h * 0.78, segs=16, mat=band_mat, grp=grp)
        # Elevated steel grating inspection decks + yellow safety handrails
        for i in range(1, decks + 1):
            dz = z0 + 1.4 + h * (i / (decks + 0.45))
            self.pipe(r + 0.85, r - 0.05, 0.14, x=x, y=y, z0=dz, segs=16, mat="steel_dark", grp=grp)
            self.pipe(r + 0.86, r + 0.78, 0.10, x=x, y=y, z0=dz + 0.95, segs=16, mat="safety_yellow", grp=grp)
            for k in range(8):
                ang = k * math.pi / 4.0
                self.box(0.08, 0.08, 0.95, x=x + math.cos(ang) * (r + 0.82), y=y + math.sin(ang) * (r + 0.82),
                         z0=dz + 0.10, mat="safety_yellow", grp=grp)
        # External vertical caged steel ladder running up -Y side
        lx, ly = x, y - (r + 0.32)
        self.box(0.08, 0.08, h + 0.6, x=lx - 0.24, y=ly, z0=z0 + 1.0, mat="steel_dark", grp=grp)
        self.box(0.08, 0.08, h + 0.6, x=lx + 0.24, y=ly, z0=z0 + 1.0, mat="steel_dark", grp=grp)

    def sight_pipe_seg(self, x0, y0, z0, x1, y1, z1, r=0.34, fluid_mat="fl_water", grp="pipes"):
        """Straight steel pipe segment with central transparent sight-glass window & ISO color collar bands!"""
        dx, dy, dz = x1 - x0, y1 - y0, z1 - z0
        dist = math.hypot(dx, dy, dz)
        if dist < 0.1:
            return
        # Inner solid fluid core visible through the transparent sight-glass middle section
        self.tube([(x0, y0, z0), (x1, y1, z1)], r=r * 0.78, mat=fluid_mat, grp=grp)
        # Outer opaque steel sleeves at both ends (each 24% of length) leaving center 52% as transparent sight glass!
        p_a = (x0 + dx * 0.24, y0 + dy * 0.24, z0 + dz * 0.24)
        p_b = (x0 + dx * 0.76, y0 + dy * 0.76, z0 + dz * 0.76)
        self.tube([(x0, y0, z0), p_a], r=r, mat="steel_galv", grp=grp)
        self.tube([p_b, (x1, y1, z1)], r=r, mat="steel_galv", grp=grp)
        # Transparent borosilicate glass sleeve in center
        self.tube([p_a, p_b], r=r * 0.98, mat="glass_sight", grp=grp)
        # Color-coded flange rings at both transitions
        p_r1 = (x0 + dx * 0.22, y0 + dy * 0.22, z0 + dz * 0.22)
        p_r2 = (x0 + dx * 0.26, y0 + dy * 0.26, z0 + dz * 0.26)
        p_r3 = (x0 + dx * 0.74, y0 + dy * 0.74, z0 + dz * 0.74)
        p_r4 = (x0 + dx * 0.78, y0 + dy * 0.78, z0 + dz * 0.78)
        self.tube([p_r1, p_r2], r=r * 1.24, mat=fluid_mat, grp=grp)
        self.tube([p_r3, p_r4], r=r * 1.24, mat=fluid_mat, grp=grp)

    def build(self):
        return "\n".join(self.lines) + "\n"
