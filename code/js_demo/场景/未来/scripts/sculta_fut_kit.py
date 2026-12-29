# -*- coding: utf-8 -*-
"""
sculta_fut_kit.py — Era 4 Hard-Sci-Fi Composite Architecture, Maglev Logistics, Megastructure & Starfleet Macro Kit
Benchmarks:
  - Dyson Sphere Program (EM Rail Ejector, Vertical Launch Silo, Hadron Collider, Interstellar Logistics Tower, Matrix/Quantum Nexus)
  - Anno 2205 / 2070 (Streamlined Titanium-White Composite Arcologies, Tokamak Fusion, Orbital Spaceport)
  - Surviving Mars / Aven Colony (Hexagonal Geodesic Biosphere Dome, SF6 Atmosphere Processor, Hydro-Cycle)
  - IXION / Stellaris / X4: Foundations (Orbital Ringworld, Space Elevator, Vacuum Radiator Arrays, Alcubierre Warp Ship)
  - Satisfactory T7-T9 (Contactless Superconducting Maglev Rails & Magnetic-Confinement Transparent Plasma Pipes)

Aesthetic Rule (Strict):
  Streamlined Titanium-White / Satin Matte-Grey Composite Armor Shells
  + Dark Carbon / Radiator-Fin / Hydraulic Inner Skeletons
  + Restrained Cyan / Amber / Violet-Pink Energy Accents (zero cheap plastic white blocks, zero garish neon boxes!).
Convention: Sculta Z-up, z0=0 ground, -Y front / bow (exports to glTF Y-up, +Z front).
"""
import math

MATS = {
    # Ground, Regolith, Plazas & Base Foundations
    "base_dark":      'mat("base_dark", color=(0.18, 0.21, 0.26), metallic=0.36, roughness=0.68)',
    "base_mid":       'mat("base_mid", color=(0.34, 0.38, 0.44), metallic=0.28, roughness=0.62)',
    "plaza_tile":     'mat("plaza_tile", color=(0.74, 0.78, 0.83), metallic=0.18, roughness=0.46)',
    "asphalt_pad":    'mat("asphalt_pad", color=(0.15, 0.17, 0.21), metallic=0.16, roughness=0.80)',

    # Streamlined Titanium-White & Aerospace Matte-Grey Composite Armor Shells
    "ti_white":       'mat("ti_white", color=(0.89, 0.92, 0.95), metallic=0.24, roughness=0.28)',
    "ti_pearl":       'mat("ti_pearl", color=(0.80, 0.84, 0.89), metallic=0.34, roughness=0.24)',
    "comp_grey":      'mat("comp_grey", color=(0.55, 0.60, 0.67), metallic=0.38, roughness=0.36)',
    "armor_slate":    'mat("armor_slate", color=(0.31, 0.36, 0.43), metallic=0.54, roughness=0.36)',
    "naval_titanium": 'mat("naval_titanium", color=(0.64, 0.69, 0.76), metallic=0.48, roughness=0.30)',

    # Dark Precision Inner Skeletons, Hydraulics, Superconductors, Radiators & Strong-Interaction Chrome
    "carbon_frame":   'mat("carbon_frame", color=(0.13, 0.15, 0.19), metallic=0.58, roughness=0.36)',
    "mech_dark":      'mat("mech_dark", color=(0.21, 0.24, 0.29), metallic=0.78, roughness=0.28)',
    "rad_graphene":   'mat("rad_graphene", color=(0.22, 0.14, 0.16), metallic=0.52, roughness=0.32)',
    "supercond_cu":   'mat("supercond_cu", color=(0.84, 0.49, 0.22), metallic=0.88, roughness=0.22)',
    "cryo_gold":      'mat("cryo_gold", color=(0.93, 0.73, 0.22), metallic=0.92, roughness=0.18)',
    "alu_precision":  'mat("alu_precision", color=(0.82, 0.86, 0.91), metallic=0.86, roughness=0.18)',
    "chrome_mirror":  'mat("chrome_mirror", color=(0.93, 0.96, 1.00), metallic=0.99, roughness=0.04)',

    # Glass, Biosphere Greenery, Quantum PV & Holographic Surfaces
    "dome_glass":     'mat("dome_glass", color=(0.48, 0.80, 0.94), metallic=0.22, roughness=0.08)',
    "cryo_glass":     'mat("cryo_glass", color=(0.76, 0.93, 1.00), metallic=0.14, roughness=0.05)',
    "cockpit_visor":  'mat("cockpit_visor", color=(0.82, 0.64, 0.22), metallic=0.68, roughness=0.08)',
    "solar_quantum":  'mat("solar_quantum", color=(0.10, 0.24, 0.54), metallic=0.56, roughness=0.14)',
    "bio_turf":       'mat("bio_turf", color=(0.22, 0.62, 0.34), roughness=0.82)',
    "bio_canopy":     'mat("bio_canopy", color=(0.18, 0.54, 0.32), roughness=0.76)',
    "water_eden":     'mat("water_eden", color=(0.14, 0.56, 0.82), metallic=0.24, roughness=0.12)',

    # Restrained High-Tech Energy Strips & Warning Accents
    "em_cyan":        'mat("em_cyan", color=(0.22, 0.92, 1.00), emissive=(0.14, 0.82, 0.96), roughness=0.18)',
    "em_amber":       'mat("em_amber", color=(0.98, 0.72, 0.16), emissive=(0.92, 0.58, 0.08), roughness=0.18)',
    "em_violet":      'mat("em_violet", color=(0.84, 0.30, 0.98), emissive=(0.72, 0.18, 0.92), roughness=0.16)',
    "em_emerald":     'mat("em_emerald", color=(0.22, 0.96, 0.58), emissive=(0.12, 0.82, 0.44), roughness=0.18)',
    "em_crimson":     'mat("em_crimson", color=(0.98, 0.24, 0.26), emissive=(0.88, 0.14, 0.16), roughness=0.20)',
    "accent_cobalt":  'mat("accent_cobalt", color=(0.16, 0.44, 0.76), metallic=0.38, roughness=0.34)',
    "accent_amber":   'mat("accent_amber", color=(0.88, 0.54, 0.12), metallic=0.32, roughness=0.36)',

    # 6 Distinct Era 4 Magnetic-Confinement Plasma & Cryo Fluid Media
    "pl_he3":         'mat("pl_he3", color=(0.56, 0.88, 1.00), emissive=(0.22, 0.58, 0.86), roughness=0.12)',
    "pl_deut":        'mat("pl_deut", color=(0.12, 0.86, 0.96), emissive=(0.08, 0.68, 0.84), roughness=0.14)',
    "pl_anti":        'mat("pl_anti", color=(0.92, 0.26, 0.88), emissive=(0.84, 0.14, 0.78), roughness=0.12)',
    "pl_qgp":         'mat("pl_qgp", color=(1.00, 0.76, 0.18), emissive=(0.94, 0.58, 0.08), roughness=0.12)',
    "pl_nano":        'mat("pl_nano", color=(0.26, 0.92, 0.66), emissive=(0.12, 0.64, 0.44), metallic=0.45, roughness=0.16)',
    "pl_sf6":         'mat("pl_sf6", color=(0.96, 0.48, 0.18), emissive=(0.68, 0.26, 0.06), roughness=0.18)',
}


def f(v):
    if abs(v) < 1e-6:
        return "0"
    s = f"{v:.3f}".rstrip("0").rstrip(".")
    return s if s != "-0" else "0"


class FutureBuilder:
    """High-precision Sculta 0.4.7 builder for Era 4 Sci-Fi Architecture, Wonders, Starfleet & Quantum Products."""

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

    def box(self, sx, sy, sz, x=0, y=0, z0=0, mat="ti_white", grp="body", rot=None):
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

    def cyl(self, r, h, x=0, y=0, z0=0, segs=16, axis="z", mat="comp_grey", grp="body", rot=None):
        nm = self.uid("cy")
        if axis != "z":
            expr = f'cyl({f(r)}, {f(h)}, segs={segs}, axis="{axis}")'
            if rot:
                expr += f" | rot({f(rot[0])}, {f(rot[1])}, {f(rot[2])})"
            expr += f" | move({f(x)}, {f(y)}, {f(z0)})"
        else:
            if rot:
                expr = f"cyl({f(r)}, {f(h)}, segs={segs}, z0={f(-h * 0.5)}) | rot({f(rot[0])}, {f(rot[1])}, {f(rot[2])}) | move({f(x)}, {f(y)}, {f(z0 + h * 0.5)})"
            else:
                expr = f"cyl({f(r)}, {f(h)}, segs={segs}, z0={f(z0)})"
                if abs(x) > 1e-6 or abs(y) > 1e-6:
                    expr += f" | move({f(x)}, {f(y)}, 0)"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def cone(self, r0, r1, h, x=0, y=0, z0=0, segs=16, mat="ti_white", grp="body", rotz=0):
        nm = self.uid("cn")
        expr = f"cone({f(r0)}, {f(r1)}, {f(h)}, segs={segs}, z0={f(z0)})"
        if abs(rotz) > 1e-4:
            expr += f" | rot(0, 0, {f(rotz)})"
        if abs(x) > 1e-6 or abs(y) > 1e-6:
            expr += f" | move({f(x)}, {f(y)}, 0)"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def sphere(self, r, x=0, y=0, z=0, segs=18, rings=12, scale=None, mat="ti_white", grp="body"):
        nm = self.uid("sp")
        expr = f"sphere({f(r)}, segs={segs}, rings={rings})"
        if scale:
            expr += f" | scale({f(scale[0])}, {f(scale[1])}, {f(scale[2])})"
        expr += f" | move({f(x)}, {f(y)}, {f(z)})"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def pipe(self, ro, ri, h, x=0, y=0, z0=0, segs=18, mat="mech_dark", grp="body", rot=None):
        nm = self.uid("pp")
        if rot:
            expr = f"pipe({f(ro)}, {f(ri)}, {f(h)}, segs={segs}, z0={f(-h * 0.5)}) | rot({f(rot[0])}, {f(rot[1])}, {f(rot[2])}) | move({f(x)}, {f(y)}, {f(z0)})"
        else:
            expr = f"pipe({f(ro)}, {f(ri)}, {f(h)}, segs={segs}, z0={f(z0)})"
            if abs(x) > 1e-6 or abs(y) > 1e-6:
                expr += f" | move({f(x)}, {f(y)}, 0)"
        self.lines.append(f"{nm} = {expr} | {self.m(mat)} | {self.g(grp)}")
        return nm

    def tube(self, pts, r, mat="mech_dark", grp="frame"):
        nm = self.uid("tb")
        pstr = ", ".join(f"({f(p[0])}, {f(p[1])}, {f(p[2])})" for p in pts)
        self.lines.append(f"{nm} = tube([{pstr}], r={f(r)}) | {self.m(mat)} | {self.g(grp)}")
        return nm

    def torus_ring(self, r_major, r_minor, x=0, y=0, z=0, segs=24, plane="xy", mat="ti_pearl", grp="ring", tilt_x=0, tilt_y=0):
        """Builds a crisp closed polygonal torus ring via `tube(...)` in xy, xz, or yz plane with optional tilt!"""
        pts = []
        rx_r = math.radians(tilt_x)
        ry_r = math.radians(tilt_y)
        cx_c, sx_c = math.cos(rx_r), math.sin(rx_r)
        cy_c, sy_c = math.cos(ry_r), math.sin(ry_r)
        for i in range(segs + 1):
            ang = (i / segs) * math.pi * 2.0
            ca, sa = math.cos(ang) * r_major, math.sin(ang) * r_major
            if plane == "xy":
                px, py, pz = ca, sa, 0.0
            elif plane == "xz":
                px, py, pz = ca, 0.0, sa
            else:
                px, py, pz = 0.0, ca, sa
            # Tilt around X then Y
            py1, pz1 = py * cx_c - pz * sx_c, py * sx_c + pz * cx_c
            px2, pz2 = px * cy_c + pz1 * sy_c, -px * sy_c + pz1 * cy_c
            pts.append((x + px2, y + py1, z + pz2))
        return self.tube(pts, r=r_minor, mat=mat, grp=grp)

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
    # Hard-Sci-Fi Architectural, Radiator & Maglev/Plasma Port Macros
    # ------------------------------------------------------------------

    def tech_pad(self, w, d, h=0.34, glow_mat="em_cyan"):
        """Multi-layered dark carbon + titanium-beveled foundation deck with corner docking beacons."""
        self.box(w + 0.45, d + 0.45, h * 0.55, x=0, y=0, z0=0, mat="base_dark", grp="base")
        self.box(w, d, h, x=0, y=0, z0=0, mat="base_mid", grp="base")
        self.box(w - 0.8, d - 0.8, 0.05, x=0, y=0, z0=h, mat="plaza_tile", grp="base")
        for sx in (-1, 1):
            for sy in (-1, 1):
                cx, cy = sx * (w * 0.5 - 0.45), sy * (d * 0.5 - 0.45)
                self.box(0.85, 0.85, h + 0.08, x=cx, y=cy, z0=0, mat="carbon_frame", grp="base")
                if glow_mat:
                    self.box(0.32, 0.32, 0.05, x=cx, y=cy, z0=h + 0.08, mat=glow_mat, grp="base")

    def hex_pad(self, r_outer, h=0.38, glow_mat="em_cyan"):
        """Hexagonal hard-sci-fi foundation platform (Anno 2205 / Surviving Mars signature base!)."""
        self.cyl(r_outer + 0.35, h * 0.55, x=0, y=0, z0=0, segs=6, mat="base_dark", grp="base")
        self.cyl(r_outer, h, x=0, y=0, z0=0, segs=6, mat="base_mid", grp="base")
        self.cyl(r_outer - 0.65, 0.05, x=0, y=0, z0=h, segs=6, mat="plaza_tile", grp="base")
        if glow_mat:
            self.pipe(r_outer - 0.35, r_outer - 0.50, 0.06, x=0, y=0, z0=h, segs=6, mat=glow_mat, grp="base")

    def armor_hall(self, w, d, h, x=0, y=0, z0=0.34, shell_mat="ti_white", accent_mat="accent_cobalt",
                   glow_mat="em_cyan", ribs_x=4, grp="hall"):
        """
        Layered Hard-Sci-Fi Composite Building Module:
        - Recessed dark carbon mechanical skeleton plinth & mid-waist service trench
        - Split upper & lower beveled titanium-white armor cladding shells (clear armor seam lines!)
        - External dark carbon structural exoskeleton ribs & hydraulic struts
        - Restrained hairline energy strip & tinted panoramic observation slit
        """
        # Inner dark carbon mechanical core (slightly recessed so armor plates float with crisp shadow seams!)
        self.box(w - 0.24, d - 0.24, h - 0.12, x=x, y=y, z0=z0, mat="carbon_frame", grp=grp)
        # Lower & upper composite armor shells separated by a 0.38m dark mechanical waist groove!
        z_waist = z0 + h * 0.44
        self.box(w, d, h * 0.38, x=x, y=y, z0=z0 + 0.32, mat=shell_mat, grp=grp)
        self.box(w, d, h * 0.44, x=x, y=y, z0=z_waist + 0.34, mat=shell_mat, grp=grp)
        # Chamfered top armor crown + accent fascia collar
        self.box(w - 0.6, d - 0.6, 0.42, x=x, y=y, z0=z0 + h - 0.18, mat=accent_mat, grp=grp)
        self.box(w - 1.4, d - 1.4, 0.28, x=x, y=y, z0=z0 + h + 0.24, mat="armor_slate", grp=grp)
        # Restrained hairline energy strip inside the recessed mechanical waist
        if glow_mat:
            for sy in (-1, 1):
                self.box(w * 0.82, 0.08, 0.10, x=x, y=y + sy * (d * 0.5 - 0.06), z0=z_waist + 0.12, mat=glow_mat, grp=grp)
        # External carbon exoskeleton ribs & upper observation windows
        if ribs_x >= 2:
            pts = [(x - w * 0.42 + i * (w * 0.84) / ribs_x, y + sy * (d * 0.5 + 0.05), z0)
                   for i in range(ribs_x + 1) for sy in (-1, 1)]
            self.inst(f"box(0.26, 0.22, {f(h - 0.1)}, z0=0) | {self.m('armor_slate')}", pts, grp=grp, tag="rb")
        if h >= 4.5:
            for sy in (-1, 1):
                self.box(w * 0.78, 0.12, min(1.35, h * 0.18), x=x, y=y + sy * (d * 0.5 + 0.01),
                         z0=z0 + h * 0.62, mat="dome_glass", grp="windows")

    def radiator_fin_bank(self, x, y, z0, count=7, spacing=0.55, fin_w=2.4, fin_h=3.6, axis="x", grp="radiators"):
        """Authentic Graphene Thermal-Rejection Radiator Fin Array with Superconducting Coolant Spine."""
        span = (count - 1) * spacing
        if axis == "x":
            self.tube([(x - span * 0.5 - 0.3, y, z0 + 0.35), (x + span * 0.5 + 0.3, y, z0 + 0.35)],
                      r=0.16, mat="mech_dark", grp=grp)
            pts = [(x - span * 0.5 + i * spacing, y, z0) for i in range(count)]
            self.inst(f"box(0.10, {f(fin_w)}, {f(fin_h)}, z0=0) | {self.m('rad_graphene')}", pts, grp=grp, tag="rf")
        else:
            self.tube([(x, y - span * 0.5 - 0.3, z0 + 0.35), (x, y + span * 0.5 + 0.3, z0 + 0.35)],
                      r=0.16, mat="mech_dark", grp=grp)
            pts = [(x, y - span * 0.5 + i * spacing, z0) for i in range(count)]
            self.inst(f"box({f(fin_w)}, 0.10, {f(fin_h)}, z0=0) | {self.m('rad_graphene')}", pts, grp=grp, tag="rf")

    def port_maglev_rail(self, x, y, z0=0.34, face="-x", io="in", grp="maglev_ports"):
        """
        Era 4 Standardized Contactless Superconducting Maglev Logistics Port:
        - Beveled titanium-white portal arch, dark carbon stator bed, twin glowing cyan levitation coils & I/O indicator!
        """
        io_m = "em_cyan" if io == "in" else "em_amber"
        if face in ("-x", "+x"):
            s = -1 if face == "-x" else 1
            self.box(1.35, 2.35, 2.25, x=x + s * 0.45, y=y, z0=z0, mat="carbon_frame", grp=grp)
            self.box(0.32, 2.55, 2.40, x=x + s * 1.08, y=y, z0=z0, mat="ti_white", grp=grp)
            self.box(1.45, 1.56, 0.18, x=x + s * 1.08, y=y, z0=z0 + 0.88, mat="mech_dark", grp=grp)
            for sy in (-0.56, 0.56):
                self.box(1.52, 0.12, 0.08, x=x + s * 1.12, y=y + sy, z0=z0 + 1.06, mat="em_cyan", grp=grp)
            self.box(0.16, 1.85, 0.18, x=x + s * 1.25, y=y, z0=z0 + 2.12, mat=io_m, grp=grp)
        else:
            s = -1 if face == "-y" else 1
            self.box(2.35, 1.35, 2.25, x=x, y=y + s * 0.45, z0=z0, mat="carbon_frame", grp=grp)
            self.box(2.55, 0.32, 2.40, x=x, y=y + s * 1.08, z0=z0, mat="ti_white", grp=grp)
            self.box(1.56, 1.45, 0.18, x=x, y=y + s * 1.08, z0=z0 + 0.88, mat="mech_dark", grp=grp)
            for sx in (-0.56, 0.56):
                self.box(0.12, 1.52, 0.08, x=x + sx, y=y + s * 1.12, z0=z0 + 1.06, mat="em_cyan", grp=grp)
            self.box(1.85, 0.16, 0.18, x=x, y=y + s * 1.25, z0=z0 + 2.12, mat=io_m, grp=grp)

    def port_plasma_socket(self, x, y, z_center=1.60, face="-x", plasma_mat="pl_deut", io="in", grp="plasma_ports"):
        """
        Era 4 Standardized Magnetic-Confinement Transparent Plasma / Cryo Pipe Docking Socket:
        - Superconducting Helmholtz pinch-coil flange, transparent vacuum jacket revealing glowing plasma core & I/O LED!
        """
        io_m = "em_cyan" if io == "in" else "em_amber"
        if face in ("-x", "+x"):
            s = -1 if face == "-x" else 1
            self.box(0.28, 1.48, 1.48, x=x + s * 0.14, y=y, z0=z_center - 0.74, mat="carbon_frame", grp=grp)
            self.tube([(x + s * 0.2, y, z_center), (x + s * 1.48, y, z_center)], r=0.26, mat=plasma_mat, grp=grp)
            self.tube([(x + s * 0.35, y, z_center), (x + s * 1.28, y, z_center)], r=0.38, mat="cryo_glass", grp=grp)
            for dx_c in (0.36, 0.84, 1.36):
                self.tube([(x + s * (dx_c - 0.06), y, z_center), (x + s * (dx_c + 0.06), y, z_center)],
                          r=0.48, mat="mech_dark", grp=grp)
            self.tube([(x + s * 1.40, y, z_center), (x + s * 1.50, y, z_center)], r=0.52, mat="supercond_cu", grp=grp)
            self.box(0.14, 0.62, 0.14, x=x + s * 0.28, y=y, z0=z_center + 0.60, mat=io_m, grp=grp)
        else:
            s = -1 if face == "-y" else 1
            self.box(1.48, 0.28, 1.48, x=x, y=y + s * 0.14, z0=z_center - 0.74, mat="carbon_frame", grp=grp)
            self.tube([(x, y + s * 0.2, z_center), (x, y + s * 1.48, z_center)], r=0.26, mat=plasma_mat, grp=grp)
            self.tube([(x, y + s * 0.35, z_center), (x, y + s * 1.28, z_center)], r=0.38, mat="cryo_glass", grp=grp)
            for dy_c in (0.36, 0.84, 1.36):
                self.tube([(x, y + s * (dy_c - 0.06), z_center), (x, y + s * (dy_c + 0.06), z_center)],
                          r=0.48, mat="mech_dark", grp=grp)
            self.tube([(x, y + s * 1.40, z_center), (x, y + s * 1.50, z_center)], r=0.52, mat="supercond_cu", grp=grp)
            self.box(0.62, 0.14, 0.14, x=x, y=y + s * 0.28, z0=z_center + 0.60, mat=io_m, grp=grp)

    def plasma_pipe_seg(self, x0, y0, z0, x1, y1, z1, r=0.36, plasma_mat="pl_deut", coils=4, grp="plasma_pipes"):
        """Transparent magnetic-confinement energy pipe exposing glowing plasma core + dark Helmholtz pinch coils!"""
        dx, dy, dz = x1 - x0, y1 - y0, z1 - z0
        dist = math.hypot(dx, dy, dz)
        if dist < 0.1:
            return
        self.tube([(x0, y0, z0), (x1, y1, z1)], r=r * 0.64, mat=plasma_mat, grp=grp)
        self.tube([(x0, y0, z0), (x1, y1, z1)], r=r, mat="cryo_glass", grp=grp)
        for k in range(coils):
            u = (k + 0.5) / coils
            ua = max(0.0, u - 0.03)
            ub = min(1.0, u + 0.03)
            pa = (x0 + dx * ua, y0 + dy * ua, z0 + dz * ua)
            pb = (x0 + dx * ub, y0 + dy * ub, z0 + dz * ub)
            self.tube([pa, pb], r=r * 1.26, mat="mech_dark", grp=grp)
            if k in (0, coils - 1):
                self.tube([pa, pb], r=r * 1.32, mat="supercond_cu", grp=grp)

    def build(self):
        return "\n".join(self.lines) + "\n"
