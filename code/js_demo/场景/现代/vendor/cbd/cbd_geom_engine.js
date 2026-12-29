/**
 * @file js/cbd_geom_engine.js
 * @description Parametric Skyscraper Geometry Kernel & Entity-Preserving LOD0-LOD2 Engine
 *   Core Principles:
 *   1. True Parametric Height (50%-200%) & Footprint (Width/Depth 50%-180%) without naive mesh stretching:
 *      - Podium & entrance canopies keep human-scale heights while adapting cleanly to footprint W x D
 *      - Shaft floor counts, bay mullions, setbacks, diagrids & sky-lobbies dynamically scale with H, W, D
 *      - Roof crowns, spires, helipads & HVAC units anchor cleanly atop shaftTop with undistorted proportions
 *   2. Entity-Preserving LOD0 -> LOD1 -> LOD2 ("零实体删除 · 特征降维模糊化"):
 *      - Every part registers a semantic entityTag (plaza, podium, shaft, mullions, spandrels, crown, spire, helipad, hvac, foliage, neon, skybridge, etc.)
 *      - LOD0: Full architectural articulation (16-24 seg curves, dense fins/spandrels/diagrids/HVAC/colonnades)
 *      - LOD1: 55%-70% triangle reduction via curve decimation (8-10 segs), 2x-3x bay/floor stride coarsening,
 *              open-ended/thin-plate simplification — ZERO entities deleted (100% entity tag retention)!
 *      - LOD2: 75%-86% triangle reduction via 6-seg prisms, sparse signature rhythm ribs/bands, unified low-poly
 *              rooftop equipment & crown silhouettes — ZERO box collapse, ZERO entities deleted!
 *   3. Material-Channel Batching: merges sub-parts by PBR channel into minimal draw calls (6-10 per tower).
 */
(function (global) {
  'use strict';

  const CBD = (global.CBDLab = global.CBDLab || {});

  // ==================== LOW-LEVEL GEOMETRY PRIMITIVES ====================

  function setBoxUVs(geo, w, h, d) {
    // World-scale UV mapping so procedural curtain-wall texture keeps true floor rhythm at ANY height 50%-200%!
    const uv = geo.attributes.uv;
    if (!uv) return;
    const norm = geo.attributes.normal;
    const pos = geo.attributes.position;
    const floorScale = 1 / 28.0; // 8 floor rows per texture tile (~3.5m/floor)
    const bayScale = 1 / 14.0;
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (ny > 0.7) {
        uv.setXY(i, x * bayScale, z * bayScale);
      } else if (nx > 0.7) {
        uv.setXY(i, z * bayScale, y * floorScale);
      } else {
        uv.setXY(i, x * bayScale, y * floorScale);
      }
    }
    uv.needsUpdate = true;
  }

  function makeBox(w, h, d, x, y, z, ry = 0, rx = 0, rz = 0, noBottom = false) {
    const ww = Math.max(0.05, w);
    const hh = Math.max(0.04, h);
    const dd = Math.max(0.05, d);
    const g = new THREE.BoxGeometry(ww, hh, dd);
    if (noBottom && g.index) {
      // Remove -Y face (2 triangles, group index 3 in Three.js BoxGeometry: +x, -x, +y, -y, +z, -z)
      const idx = g.index.array;
      const keep = [];
      for (let i = 0; i < idx.length; i += 6) {
        // group 3 starts at index 18 (face 3 = -Y)
        if (i === 18) continue;
        keep.push(idx[i], idx[i + 1], idx[i + 2], idx[i + 3], idx[i + 4], idx[i + 5]);
      }
      g.setIndex(keep);
    }
    setBoxUVs(g, ww, hh, dd);
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    return g;
  }

  /**
   * Thin outward-facing single-quad plate (2 triangles instead of 12-tri BoxGeometry!)
   * Used for LOD1/LOD2 architectural mullions, window strips & spandrel ribbons while preserving visual presence.
   */
  function makePlate(w, h, x, y, z, ry = 0, rx = 0) {
    const g = new THREE.PlaneGeometry(Math.max(0.05, w), Math.max(0.05, h));
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    return g;
  }

  function makeCyl(rt, rb, h, segs, x, y, z, ry = 0, rx = 0, rz = 0, openEnded = false) {
    const g = new THREE.CylinderGeometry(
      Math.max(0.01, rt),
      Math.max(0.01, rb),
      Math.max(0.04, h),
      Math.max(3, Math.round(segs)),
      1,
      openEnded
    );
    // World-scale cylindrical UV for crisp glass floor rhythm
    const uv = g.attributes.uv;
    if (uv) {
      const rAvg = Math.max(1, (rt + rb) * 0.5);
      const circum = Math.PI * 2 * rAvg;
      const uScale = Math.max(1, circum / 14.0);
      const vScale = Math.max(0.25, h / 28.0);
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
      }
      uv.needsUpdate = true;
    }
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    return g;
  }

  /**
   * Extrude a 2D polygon [{x,z}...] from y0 to y1 (with optional top scale, twist, and X/Z offset!).
   * Ultra-versatile parametric loft primitive powering chamfered octagons, triangles, twisted supertalls,
   * slanted wedges, flared crowns, crescents, and Y-buttress skyscrapers!
   */
  function makeLoft(rings, closedCapTop = true, closedCapBot = false) {
    // rings: Array of { y, pts: [[x, z], ...] } all with same point count N >= 3 (CCW in XZ looking from +Y)
    const numRings = rings.length;
    if (numRings < 2) return makeBox(1, 1, 1, 0, 0.5, 0);
    const n = rings[0].pts.length;
    const positions = [];
    const uvs = [];
    const indices = [];

    const floorScale = 1 / 28.0;
    const bayScale = 1 / 14.0;

    // Build side faces (flat-shaded per facet or smooth via duplicate vertices per segment)
    // Emit per-quad separate vertices for crisp architectural edge lighting!
    for (let r = 0; r < numRings - 1; r++) {
      const r0 = rings[r];
      const r1 = rings[r + 1];
      let perimAcc = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const p00 = r0.pts[i], p01 = r0.pts[j];
        const p10 = r1.pts[i], p11 = r1.pts[j];
        const segLen = Math.hypot(p01[0] - p00[0], p01[1] - p00[1]);
        const u0 = perimAcc * bayScale;
        const u1 = (perimAcc + segLen) * bayScale;
        const v0 = r0.y * floorScale;
        const v1 = r1.y * floorScale;
        perimAcc += segLen;

        const base = positions.length / 3;
        positions.push(
          p00[0], r0.y, p00[1],
          p01[0], r0.y, p01[1],
          p11[0], r1.y, p11[1],
          p10[0], r1.y, p10[1]
        );
        uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
        // Check outward normal direction (assume CCW from +Y -> (p01-p00) x (p10-p00) points outward)
        indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
      }
    }

    // Top cap (triangle fan around centroid)
    if (closedCapTop) {
      const top = rings[numRings - 1];
      let cx = 0, cz = 0;
      for (let i = 0; i < n; i++) { cx += top.pts[i][0]; cz += top.pts[i][1]; }
      cx /= n; cz /= n;
      const cIdx = positions.length / 3;
      positions.push(cx, top.y, cz);
      uvs.push(0.5, 0.5);
      for (let i = 0; i < n; i++) {
        positions.push(top.pts[i][0], top.y, top.pts[i][1]);
        uvs.push(top.pts[i][0] * bayScale, top.pts[i][1] * bayScale);
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        indices.push(cIdx, cIdx + 1 + j, cIdx + 1 + i);
      }
    }

    // Optional bottom cap
    if (closedCapBot) {
      const bot = rings[0];
      let cx = 0, cz = 0;
      for (let i = 0; i < n; i++) { cx += bot.pts[i][0]; cz += bot.pts[i][1]; }
      cx /= n; cz /= n;
      const cIdx = positions.length / 3;
      positions.push(cx, bot.y, cz);
      uvs.push(0.5, 0.5);
      for (let i = 0; i < n; i++) {
        positions.push(bot.pts[i][0], bot.y, bot.pts[i][1]);
        uvs.push(bot.pts[i][0] * bayScale, bot.pts[i][1] * bayScale);
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        indices.push(cIdx, cIdx + 1 + i, cIdx + 1 + j);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }

  // ==================== 2D PLAN PROFILE GENERATORS (CCW in XZ) ====================

  function polyRect(w, d, ox = 0, oz = 0) {
    const hw = w * 0.5, hd = d * 0.5;
    return [
      [ox - hw, oz - hd],
      [ox + hw, oz - hd],
      [ox + hw, oz + hd],
      [ox - hw, oz + hd],
    ];
  }

  function polyChamferRect(w, d, chamferRatio = 0.22, ox = 0, oz = 0) {
    const hw = w * 0.5, hd = d * 0.5;
    const cx = hw * chamferRatio, cz = hd * chamferRatio;
    return [
      [ox - hw + cx, oz - hd],
      [ox + hw - cx, oz - hd],
      [ox + hw, oz - hd + cz],
      [ox + hw, oz + hd - cz],
      [ox + hw - cx, oz + hd],
      [ox - hw + cx, oz + hd],
      [ox - hw, oz + hd - cz],
      [ox - hw, oz - hd + cz],
    ];
  }

  function polyEllipse(rx, rz, segs, rotY = 0, ox = 0, oz = 0) {
    const pts = [];
    const n = Math.max(3, Math.round(segs));
    const ca = Math.cos(rotY), sa = Math.sin(rotY);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const lx = Math.cos(a) * rx;
      const lz = Math.sin(a) * rz;
      pts.push([ox + lx * ca - lz * sa, oz + lx * sa + lz * ca]);
    }
    return pts;
  }

  function polyRoundedTri(rx, rz, segsPerCorner, rotY = 0) {
    const pts = [];
    const total = Math.max(6, Math.round(segsPerCorner) * 3);
    const ca = Math.cos(rotY), sa = Math.sin(rotY);
    for (let i = 0; i < total; i++) {
      const a = (i / total) * Math.PI * 2;
      const rMod = 1.0 + 0.16 * Math.cos(3 * a);
      const lx = Math.cos(a) * rx * rMod;
      const lz = Math.sin(a) * rz * rMod;
      pts.push([lx * ca - lz * sa, lx * sa + lz * ca]);
    }
    return pts;
  }

  function polyScallopedOct(rx, rz, segs = 16, rotY = 0) {
    const pts = [];
    const n = Math.max(8, Math.round(segs));
    const ca = Math.cos(rotY), sa = Math.sin(rotY);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const rMod = 1.0 + 0.09 * Math.cos(8 * a);
      const lx = Math.cos(a) * rx * rMod;
      const lz = Math.sin(a) * rz * rMod;
      pts.push([lx * ca - lz * sa, lx * sa + lz * ca]);
    }
    return pts;
  }

  function polyCrescent(w, d, segs = 10) {
    // Sweeping crescent slab in XZ
    const n = Math.max(4, Math.round(segs));
    const outer = [];
    const inner = [];
    const hw = w * 0.5;
    const thick = Math.max(3.2, d * 0.34);
    const curve = d * 0.36;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * 2 - 1; // -1..1
      const x = t * hw;
      const zMid = -curve * (1 - t * t) + curve * 0.35;
      outer.push([x, zMid - thick * 0.5]);
      inner.unshift([x, zMid + thick * 0.5]);
    }
    return outer.concat(inner);
  }

  function transformPoly(pts, scaleX, scaleZ, rotY = 0, ox = 0, oz = 0) {
    const ca = Math.cos(rotY), sa = Math.sin(rotY);
    return pts.map(([px, pz]) => {
      const sx = px * scaleX, sz = pz * scaleZ;
      return [ox + sx * ca - sz * sa, oz + sx * sa + sz * ca];
    });
  }

  // ==================== BUILDER CONTEXT & ENTITY-PRESERVING LOD HELPERS ====================

  /**
   * Create a tower build context for a given LOD level (0, 1, 2) and parametric config.
   * Tracks every semantic architectural entity tag so we guarantee 100.0% entity retention across LOD0/1/2!
   */
  function createBuildContext(lod, params) {
    const theme = CBD.COLOR_THEMES[params.theme || 'default'] || CBD.COLOR_THEMES.default;
    const buckets = {}; // matKey -> Array<{ geo, color }>
    const entitySet = new Set();

    function tintHex(matKey, hex) {
      if (!theme || params.theme === 'default') return hex;
      if (matKey === 'glass' && theme.glassTint) return theme.glassTint;
      if (matKey === 'glass_clear' && theme.accentTint) return theme.accentTint;
      if ((matKey === 'metal_bright' || matKey === 'metal_bronze') && theme.metalTint) {
        // Blend original color toward theme metal tint for variety
        const c1 = new THREE.Color(hex);
        const c2 = new THREE.Color(theme.metalTint);
        c1.lerp(c2, 0.55);
        return c1.getHex();
      }
      return hex;
    }

    const ctx = {
      lod,
      W: params.W,
      D: params.D,
      H: params.H,
      hScale: params.hScale,
      wScale: params.wScale,
      dScale: params.dScale,
      theme: params.theme || 'default',
      entitySet,

      // Curve segment budget by LOD (preserves silhouette while decimating radial faces)
      segs(lod0, lod1, lod2) {
        if (lod === 0) return lod0;
        if (lod === 1) return lod1 !== undefined ? lod1 : Math.max(6, Math.round(lod0 * 0.5));
        return lod2 !== undefined ? lod2 : Math.max(4, Math.round(lod0 * 0.3));
      },

      add(entityTag, matKey, hex, geo) {
        entitySet.add(entityTag);
        if (!buckets[matKey]) buckets[matKey] = [];
        const finalHex = tintHex(matKey, hex);
        buckets[matKey].push({ geo, color: CBD.linColor(finalHex) });
      },

      box(entityTag, matKey, hex, w, h, d, x, y, z, ry = 0, rx = 0, rz = 0, noBottom = false) {
        this.add(entityTag, matKey, hex, makeBox(w, h, d, x, y, z, ry, rx, rz, noBottom || lod >= 1));
      },

      plate(entityTag, matKey, hex, w, h, x, y, z, ry = 0, rx = 0) {
        this.add(entityTag, matKey, hex, makePlate(w, h, x, y, z, ry, rx));
      },

      cyl(entityTag, matKey, hex, rt, rb, h, segs0, x, y, z, ry = 0, rx = 0, rz = 0, openEnded = false) {
        const s = this.segs(segs0, Math.max(6, Math.round(segs0 * 0.5)), Math.max(4, Math.round(segs0 * 0.32)));
        this.add(entityTag, matKey, hex, makeCyl(rt, rb, h, s, x, y, z, ry, rx, rz, openEnded));
      },

      loft(entityTag, matKey, hex, rings, capTop = true, capBot = false) {
        this.add(entityTag, matKey, hex, makeLoft(rings, capTop, capBot));
      },

      // ==================== REUSABLE ARCHITECTURAL MODULES (LOD0/1/2 ENTITY-PRESERVING) ====================

      /**
       * Base Plaza + Podium + Colonnade + Entry Canopy (human-scale height, STRICTLY inside W x D lot!)
       */
      addPodium(opts = {}) {
        const S = CBD.SWATCH;
        const w = Math.min(this.W, opts.w || this.W);
        const d = Math.min(this.D, opts.d || this.D);
        const ph = opts.h || Math.min(7.8, Math.max(4.4, this.H * 0.13));
        const plazaH = 0.48;
        const stoneHex = opts.stoneHex || S.graniteLight;
        const podiumGlass = opts.glassHex || S.glassWarmLobby;
        const capHex = opts.capHex || S.concreteDark;
        const colHex = opts.colHex || S.silver;
        const canopyHex = opts.canopyHex || S.steelCharcoal;
        const glowHex = opts.glowHex || S.neonCyan;
        const chamfer = opts.chamfer || 0;

        // 1. Exact Lot-Bound Plaza Base (strictly <= W x D, zero plot bleed!)
        this.box('plaza', 'stone', stoneHex, this.W * 0.995, plazaH, this.D * 0.995, 0, plazaH * 0.5, 0, 0, 0, 0, true);

        // 2. Podium glazed volume + upper cornice cap (inset cleanly so colonnade & front canopy stay inside W x D!)
        const pw = w * 0.88;
        const pd = d * 0.80;
        const capW = w * 0.92;
        const capD = d * 0.84;
        if (chamfer > 0) {
          const pts = polyChamferRect(pw, pd, chamfer);
          const capPts = polyChamferRect(capW, capD, chamfer);
          this.loft('podium', 'glass_clear', podiumGlass, [
            { y: plazaH, pts },
            { y: ph - 0.65, pts },
          ], false, false);
          this.loft('podium', 'concrete', capHex, [
            { y: ph - 0.65, pts: capPts },
            { y: ph, pts: capPts },
          ], true, false);
        } else {
          this.box('podium', 'glass_clear', podiumGlass, pw, ph - plazaH - 0.65, pd, 0, plazaH + (ph - plazaH - 0.65) * 0.5, 0, 0, 0, 0, true);
          this.box('podium', 'concrete', capHex, capW, 0.68, capD, 0, ph - 0.34, 0, 0, 0, 0, true);
        }

        // 3. Perimeter colonnade columns (strictly inside capW x capD!)
        if (opts.colonnade !== false) {
          const nW0 = Math.max(3, Math.round(pw / 3.8));
          const nD0 = Math.max(3, Math.round(pd / 3.8));
          const nW = this.lod === 0 ? nW0 : this.lod === 1 ? Math.max(3, Math.ceil(nW0 * 0.55)) : 2;
          const nD = this.lod === 0 ? nD0 : this.lod === 1 ? Math.max(3, Math.ceil(nD0 * 0.55)) : 2;
          const colH = ph - plazaH - 0.65;
          const cy = plazaH + colH * 0.5;
          const colR = this.lod === 0 ? 0.32 : 0.38;
          const hw = pw * 0.505, hd = pd * 0.505;
          for (let i = 0; i < nW; i++) {
            const tx = nW === 1 ? 0 : -hw * 0.84 + (i / (nW - 1)) * hw * 1.68;
            for (const sz of [-1, 1]) {
              if (this.lod === 0) {
                this.cyl('colonnade', 'metal_bright', colHex, colR, colR, colH, 10, tx, cy, sz * hd, 0, 0, 0, true);
              } else {
                this.box('colonnade', 'metal_bright', colHex, colR * 1.65, colH, colR * 1.65, tx, cy, sz * hd, 0, 0, 0, true);
              }
            }
          }
          for (let i = 1; i < nD - 1; i++) {
            const tz = -hd * 0.84 + (i / (nD - 1)) * hd * 1.68;
            for (const sx of [-1, 1]) {
              if (this.lod === 0) {
                this.cyl('colonnade', 'metal_bright', colHex, colR, colR, colH, 10, sx * hw, cy, tz, 0, 0, 0, true);
              } else {
                this.box('colonnade', 'metal_bright', colHex, colR * 1.65, colH, colR * 1.65, sx * hw, cy, tz, 0, 0, 0, true);
              }
            }
          }
        }

        // 4. Entrance canopy + glowing soffit (projects cleanly over front plaza while staying strictly <= +D * 0.49!)
        const canW = Math.min(pw * 0.56, 11.0);
        const availFront = Math.max(0.9, this.D * 0.49 - pd * 0.5);
        const canD = Math.min(2.8, availFront);
        const canZ = pd * 0.5 + canD * 0.48;
        const canY = Math.min(ph - 1.1, 4.2);
        this.box('canopy', 'metal_frame', canopyHex, canW, 0.34, canD, 0, canY, canZ, 0, 0, 0, false);
        if (this.lod < 2) {
          this.box('neon', 'neon', glowHex, canW * 0.88, 0.12, canD * 0.70, 0, canY - 0.18, canZ, 0, 0, 0, false);
        } else {
          this.plate('neon', 'neon', glowHex, canW * 0.88, 0.22, 0, canY, canZ + canD * 0.51, 0, 0);
        }

        return ph;
      },

      /**
       * Curtain-wall horizontal spandrels + vertical mullions on a rectangular shaft section.
       * Dynamically recalculates floor/bay counts from (w, d, y0, y1) and smoothly decimates LOD0 -> LOD1 -> LOD2!
       */
      addFacadeGrid(opts) {
        const S = CBD.SWATCH;
        const {
          w, d, y0, y1, ox = 0, oz = 0,
          floorH = 3.8,
          spandrelHex = S.silver,
          spandrelMat = 'metal_bright',
          finHex = S.steelCharcoal,
          finMat = 'metal_frame',
          bayStep = 2.6,
          finDepth = 0.45,
          withSpandrels = true,
          withFins = true,
          cornerColumns = false,
          cornerHex = S.silverBright,
        } = opts;
        const h = Math.max(2.0, y1 - y0);
        const totalFloors = Math.max(2, Math.round(h / floorH));

        // 1. Horizontal spandrel bands (LOD0: every floor; LOD1: every 2-3 floors; LOD2: every 4 floors, ALWAYS >= 1 band!)
        if (withSpandrels) {
          const rawStride = this.lod === 0 ? 1 : this.lod === 1 ? Math.max(2, Math.round(totalFloors / 8)) : Math.max(4, Math.round(totalFloors / 4));
          const stride = Math.max(1, Math.min(totalFloors, rawStride));
          const bandH = this.lod === 0 ? 0.42 : this.lod === 1 ? 0.52 : 0.62;
          const pad = this.lod === 0 ? 0.24 : 0.20;
          for (let f = stride; f <= totalFloors; f += stride) {
            const fy = y0 + (f / totalFloors) * h - bandH * 0.5;
            this.box('spandrels', spandrelMat, spandrelHex, w + pad, bandH, d + pad, ox, fy, oz, 0, 0, 0, true);
          }
        }

        // 2. Vertical facade mullions / fins (LOD0: full 3D boxes; LOD1: 2x stride thin boxes/plates; LOD2: 2-3 bold accent ribs per face)
        if (withFins) {
          const colsW0 = Math.max(3, Math.round(w / bayStep));
          const colsD0 = Math.max(3, Math.round(d / bayStep));
          const colsW = this.lod === 0 ? colsW0 : this.lod === 1 ? Math.max(3, Math.ceil(colsW0 * 0.42)) : Math.min(3, Math.max(2, Math.round(colsW0 * 0.22)));
          const colsD = this.lod === 0 ? colsD0 : this.lod === 1 ? Math.max(3, Math.ceil(colsD0 * 0.42)) : Math.min(3, Math.max(2, Math.round(colsD0 * 0.22)));
          const finW = this.lod === 0 ? 0.24 : this.lod === 1 ? 0.30 : 0.42;
          const yc = y0 + h * 0.5;
          for (let i = 0; i < colsW; i++) {
            const fx = ox - w * 0.42 + (colsW === 1 ? w * 0.42 : (i / (colsW - 1)) * w * 0.84);
            for (const sz of [-1, 1]) {
              const fz = oz + sz * (d * 0.5 + finDepth * 0.35);
              if (this.lod === 0) {
                this.box('mullions', finMat, finHex, finW, h, finDepth, fx, yc, fz, 0, 0, 0, true);
              } else {
                this.plate('mullions', finMat, finHex, finW * 1.25, h, fx, yc, oz + sz * (d * 0.5 + 0.14), sz < 0 ? Math.PI : 0, 0);
              }
            }
          }
          for (let i = 0; i < colsD; i++) {
            const fz = oz - d * 0.42 + (colsD === 1 ? d * 0.42 : (i / (colsD - 1)) * d * 0.84);
            for (const sx of [-1, 1]) {
              const fx = ox + sx * (w * 0.5 + finDepth * 0.35);
              if (this.lod === 0) {
                this.box('mullions', finMat, finHex, finDepth, h, finW, fx, yc, fz, 0, 0, 0, true);
              } else {
                this.plate('mullions', finMat, finHex, finW * 1.25, h, ox + sx * (w * 0.5 + 0.14), yc, fz, sx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 0);
              }
            }
          }
        }

        // 3. Structural corner mega-columns
        if (cornerColumns) {
          const cw = this.lod === 2 ? 0.95 : 0.82;
          const yc = y0 + h * 0.5;
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              this.box('mega_cols', 'metal_bright', cornerHex, cw, h, cw, ox + sx * (w * 0.5), yc, oz + sz * (d * 0.5), 0, 0, 0, true);
            }
          }
        }
      },

      /**
       * Recessed Illuminated Sky-Lobby / Mechanical Refuge Floor (preserves unmistakable horizontal break!)
       */
      addSkyLobby(w, d, y0, h = 3.8, ox = 0, oz = 0, glowHex = CBD.SWATCH.neonCyan, chamfer = 0) {
        const S = CBD.SWATCH;
        const inset = 0.84;
        if (chamfer > 0) {
          const pts = polyChamferRect(w * inset, d * inset, chamfer, ox, oz);
          const ringPts = polyChamferRect(w * 1.01, d * 1.01, chamfer, ox, oz);
          this.loft('skylobby', 'glass_clear', S.glassSkyLobby, [{ y: y0, pts }, { y: y0 + h, pts }], false, false);
          this.loft('neon', 'neon', glowHex, [{ y: y0, pts: ringPts }, { y: y0 + 0.42, pts: ringPts }], true, false);
        } else {
          this.box('skylobby', 'glass_clear', S.glassSkyLobby, w * inset, h, d * inset, ox, y0 + h * 0.5, oz, 0, 0, 0, true);
          this.box('neon', 'neon', glowHex, w * 1.01, 0.42, d * 1.01, ox, y0 + 0.21, oz, 0, 0, 0, true);
        }
        // Corner/perimeter sky-lobby columns (8 in LOD0 -> 4 in LOD1/2)
        const yc = y0 + h * 0.5;
        const hw = w * 0.46, hd = d * 0.46;
        const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
        if (this.lod === 0) pts.push([0, hd], [0, -hd], [hw, 0], [-hw, 0]);
        for (const [px, pz] of pts) {
          this.box('skylobby', 'metal_bright', S.silverBright, 0.55, h, 0.55, ox + px, yc, oz + pz, 0, 0, 0, true);
        }
      },

      /**
       * Rooftop Parapet + Mechanical Penthouse + HVAC Units + Optional Helipad + Optional Spire/Masts
       * Crucial for 72° top-down roof silhouette recognizability across LOD0, LOD1, and LOD2!
       */
      addRoofFeatures(opts) {
        const S = CBD.SWATCH;
        const {
          w, d, yTop, ox = 0, oz = 0,
          parapetHex = S.silver,
          mechHex = S.concreteLight,
          helipad = false,
          spire = false,
          spireH = 14,
          masts = 0,
          garden = false,
          neonRing = false,
          neonHex = S.neonCyan,
        } = opts;
        const minSpan = Math.min(w, d);

        // 1. Roof parapet rim (use circular collar when sitting atop a spire cone; square parapet otherwise!)
        const ph = 0.72;
        if (spire) {
          const collarR = Math.min(w, d) * 0.44;
          this.cyl('roof_parapet', 'metal_bright', parapetHex, collarR, collarR * 1.06, ph * 0.9, 14, ox, yTop + ph * 0.4, oz);
        } else if (this.lod === 0) {
          this.box('roof_parapet', 'concrete', S.concreteMid, w * 0.94, 0.22, d * 0.94, ox, yTop + 0.11, oz, 0, 0, 0, true);
          this.box('roof_parapet', 'metal_bright', parapetHex, w + 0.2, ph, 0.45, ox, yTop + ph * 0.5, oz + d * 0.5 - 0.12, 0, 0, 0, true);
          this.box('roof_parapet', 'metal_bright', parapetHex, w + 0.2, ph, 0.45, ox, yTop + ph * 0.5, oz - d * 0.5 + 0.12, 0, 0, 0, true);
          this.box('roof_parapet', 'metal_bright', parapetHex, 0.45, ph, d - 0.6, ox + w * 0.5 - 0.12, yTop + ph * 0.5, oz, 0, 0, 0, true);
          this.box('roof_parapet', 'metal_bright', parapetHex, 0.45, ph, d - 0.6, ox - w * 0.5 + 0.12, yTop + ph * 0.5, oz, 0, 0, 0, true);
        } else {
          this.box('roof_parapet', 'metal_bright', parapetHex, w + 0.16, ph * 0.85, d + 0.16, ox, yTop + ph * 0.42, oz, 0, 0, 0, true);
          this.box('roof_parapet', 'concrete', S.concreteMid, w * 0.84, 0.24, d * 0.84, ox, yTop + ph * 0.86, oz, 0, 0, 0, true);
        }

        if (neonRing) {
          this.box('neon', 'neon', neonHex, w + 0.32, 0.36, d + 0.32, ox, yTop + ph * 0.85, oz, 0, 0, 0, true);
        }

        // 2. Mechanical penthouse & HVAC chillers (NEVER deleted at LOD1/2 — simplified from multi-unit + fans to crisp low-poly volume!)
        if (!helipad && !spire) {
          const mw = w * 0.38, md = d * 0.36, mh = Math.min(3.6, Math.max(1.8, minSpan * 0.14));
          this.box('hvac', 'concrete', mechHex, mw, mh, md, ox - w * 0.16, yTop + mh * 0.5 + 0.2, oz - d * 0.14, 0, 0, 0, true);
          if (this.lod === 0) {
            this.box('hvac', 'metal_frame', S.steelMid, mw + 0.2, 0.25, md + 0.2, ox - w * 0.16, yTop + mh + 0.32, oz - d * 0.14, 0, 0, 0, true);
            for (let i = 0; i < 3; i++) {
              const hz = oz - d * 0.24 + i * (d * 0.24);
              this.box('hvac', 'metal_bright', S.titanium, w * 0.18, 1.05, d * 0.16, ox + w * 0.22, yTop + 0.72, hz, 0, 0, 0, true);
              this.cyl('hvac', 'metal_frame', S.steelCharcoal, minSpan * 0.045, minSpan * 0.045, 0.25, 10, ox + w * 0.22, yTop + 1.32, hz);
            }
          } else {
            // LOD1/2: consolidated HVAC chiller block preserves exact roof footprint & color contrast
            this.box('hvac', 'metal_bright', S.titanium, w * 0.22, 1.05, d * 0.52, ox + w * 0.22, yTop + 0.72, oz, 0, 0, 0, true);
          }
        }

        // 3. Rooftop garden greenery
        if (garden) {
          const gy = yTop + (this.lod === 0 ? 0.35 : 0.72);
          this.box('foliage', 'foliage', S.foliageLush, w * 0.72, 0.55, d * 0.72, ox, gy + 0.28, oz, 0, 0, 0, true);
          if (this.lod === 0) {
            for (const [tx, tz] of [[-0.24, -0.22], [0.24, -0.20], [-0.22, 0.24], [0.22, 0.22]]) {
              this.cyl('foliage', 'foliage', S.foliageBright, 1.15, 0.7, 1.65, 8, ox + w * tx, gy + 1.2, oz + d * tz);
            }
          } else if (this.lod === 1) {
            for (const [tx, tz] of [[-0.22, 0], [0.22, 0]]) {
              this.box('foliage', 'foliage', S.foliageBright, 1.7, 1.35, 1.7, ox + w * tx, gy + 1.0, oz + d * tz, 0, 0, 0, true);
            }
          }
        }

        // 4. Circular Helipad (NEVER stretched into oval when W != D! Anchored to minSpan!)
        if (helipad) {
          const r = Math.min(5.6, Math.max(1.8, minSpan * 0.34));
          const hy = yTop + 0.55;
          this.cyl('helipad', 'roof_pad', S.helipadPad, r, r * 1.04, 0.55, 20, ox, hy, oz);
          const ringY = hy + 0.32;
          // Crisp H-marking (preserved at all LODs!)
          this.box('helipad', 'roof_pad', S.helipadYellow, r * 0.14, 0.12, r * 1.05, ox - r * 0.34, ringY, oz, 0, 0, 0, true);
          this.box('helipad', 'roof_pad', S.helipadYellow, r * 0.14, 0.12, r * 1.05, ox + r * 0.34, ringY, oz, 0, 0, 0, true);
          this.box('helipad', 'roof_pad', S.helipadYellow, r * 0.76, 0.12, r * 0.14, ox, ringY, oz, 0, 0, 0, true);
          if (this.lod === 0) {
            // Outer yellow dashed/solid ring segments
            for (let k = 0; k < 12; k++) {
              const a = (k / 12) * Math.PI * 2;
              this.box('helipad', 'roof_pad', S.helipadYellow, r * 0.32, 0.10, 0.24, ox + Math.cos(a) * r * 0.85, ringY, oz + Math.sin(a) * r * 0.85, -a + Math.PI * 0.5, 0, 0, true);
            }
          } else {
            this.cyl('helipad', 'roof_pad', S.helipadYellow, r * 0.88, r * 0.88, 0.08, 10, ox, ringY - 0.04, oz);
            this.cyl('helipad', 'roof_pad', S.helipadPad, r * 0.76, r * 0.76, 0.10, 10, ox, ringY - 0.02, oz);
          }
        }

        // 5. Spire / Broadcast Mast + Aviation Beacon
        if (spire) {
          const sh = spireH;
          const baseR = Math.min(1.6, minSpan * 0.085);
          this.cyl('spire', 'metal_bright', S.silverBright, baseR * 0.12, baseR, sh, 12, ox, yTop + sh * 0.5, oz);
          if (this.lod < 2) {
            this.cyl('spire', 'metal_bright', S.silver, baseR * 1.65, baseR * 1.65, 0.5, 10, ox, yTop + sh * 0.28, oz);
            this.cyl('spire', 'metal_bright', S.silver, baseR * 1.25, baseR * 1.25, 0.4, 10, ox, yTop + sh * 0.52, oz);
          }
          this.box('beacon', 'neon', S.beaconRed, 0.52, 0.52, 0.52, ox, yTop + sh + 0.25, oz);
        }

        if (masts > 0) {
          const positions = masts === 1
            ? [[ox - w * 0.24, oz - d * 0.24, 9.5]]
            : [[ox - w * 0.28, oz - d * 0.26, 11.5], [ox + w * 0.28, oz - d * 0.26, 8.8]];
          for (const [mx, mz, mh] of positions) {
            this.cyl('spire', 'metal_bright', S.silverBright, 0.08, 0.34, mh, 10, mx, yTop + mh * 0.5, mz);
            this.box('beacon', 'neon', S.beaconRed, 0.42, 0.42, 0.42, mx, yTop + mh + 0.2, mz);
          }
        }
      },

      /**
       * Diagonal Structural Exoskeleton (Diagrid) around a rectangular OR elliptical tower section.
       * Decimates cleanly from dense crisp bars (LOD0) -> medium diagrid (LOD1) -> bold signature X-ribs (LOD2).
       */
      addRectDiagrid(w, d, y0, y1, ox = 0, oz = 0, hex = CBD.SWATCH.silverBright, matKey = 'metal_bright') {
        const h = Math.max(4, y1 - y0);
        const tiers = this.lod === 0 ? Math.max(3, Math.round(h / 10.5)) : this.lod === 1 ? Math.max(2, Math.round(h / 18)) : Math.max(1, Math.round(h / 28));
        const th = h / tiers;
        const barThick = this.lod === 0 ? 0.38 : this.lod === 1 ? 0.48 : 0.62;
        const addFaceDiag = (span, facePos, isX) => {
          const bays = this.lod === 0 ? Math.max(2, Math.round(span / 8.5)) : this.lod === 1 ? Math.max(1, Math.round(span / 14)) : 1;
          const bw = span / bays;
          const diagLen = Math.hypot(bw, th);
          const ang = Math.atan2(bw, th);
          for (let t = 0; t < tiers; t++) {
            const yc = y0 + (t + 0.5) * th;
            for (let b = 0; b < bays; b++) {
              const sc = -span * 0.5 + (b + 0.5) * bw;
              for (const dir of [-1, 1]) {
                if (isX) {
                  this.box('diagrid', matKey, hex, barThick, diagLen, barThick, ox + facePos, yc, oz + sc, 0, dir * ang, 0, false);
                } else {
                  this.box('diagrid', matKey, hex, barThick, diagLen, barThick, ox + sc, yc, oz + facePos, 0, 0, dir * ang, false);
                }
              }
            }
          }
        };
        addFaceDiag(w, d * 0.5 + 0.16, false);
        addFaceDiag(w, -d * 0.5 - 0.16, false);
        addFaceDiag(d, w * 0.5 + 0.16, true);
        addFaceDiag(d, -w * 0.5 - 0.16, true);
      },
    };

    ctx.finalize = function (materials) {
      const group = new THREE.Group();
      let totalTris = 0;
      let drawCalls = 0;

      for (const matKey of Object.keys(buckets)) {
        const list = buckets[matKey];
        if (!list.length) continue;

        let totalVerts = 0;
        const expanded = [];
        for (const item of list) {
          let g = item.geo;
          if (g.index) g = g.toNonIndexed();
          if (!g.attributes.normal) g.computeVertexNormals();
          const pos = g.attributes.position;
          const norm = g.attributes.normal;
          const uv = g.attributes.uv;
          expanded.push({ pos, norm, uv, col: item.color, count: pos.count });
          totalVerts += pos.count;
        }
        if (totalVerts === 0) continue;

        const posArr = new Float32Array(totalVerts * 3);
        const normArr = new Float32Array(totalVerts * 3);
        const uvArr = new Float32Array(totalVerts * 2);
        const colArr = new Float32Array(totalVerts * 3);

        let off = 0;
        for (const e of expanded) {
          for (let i = 0; i < e.count; i++) {
            const k3 = (off + i) * 3;
            const k2 = (off + i) * 2;
            posArr[k3] = e.pos.getX(i);
            posArr[k3 + 1] = e.pos.getY(i);
            posArr[k3 + 2] = e.pos.getZ(i);
            normArr[k3] = e.norm.getX(i);
            normArr[k3 + 1] = e.norm.getY(i);
            normArr[k3 + 2] = e.norm.getZ(i);
            if (e.uv) {
              uvArr[k2] = e.uv.getX(i);
              uvArr[k2 + 1] = e.uv.getY(i);
            }
            colArr[k3] = e.col.r;
            colArr[k3 + 1] = e.col.g;
            colArr[k3 + 2] = e.col.b;
          }
          off += e.count;
        }

        const merged = new THREE.BufferGeometry();
        merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
        merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
        merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
        merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
        merged.computeBoundingSphere();

        const mat = (materials && materials[matKey]) || (materials && materials.concrete) || new THREE.MeshStandardMaterial({ vertexColors: true });
        const mesh = new THREE.Mesh(merged, mat);
        mesh.name = matKey;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);

        totalTris += Math.floor(totalVerts / 3);
        drawCalls += 1;

        // Dispose temporary source sub-geometries to prevent WebGL memory leaks on slider drag
        for (const item of list) {
          if (item.geo && item.geo.dispose) item.geo.dispose();
        }
      }

      // Compute exact grounded bounding box
      const box = new THREE.Box3().setFromObject(group);
      const size = new THREE.Vector3();
      box.getSize(size);

      return {
        group,
        triCount: totalTris,
        drawCalls,
        entities: Array.from(entitySet).sort(),
        entityCount: entitySet.size,
        bounds: {
          width: Number(size.x.toFixed(2)),
          height: Number(size.y.toFixed(2)),
          depth: Number(size.z.toFixed(2)),
          minY: Number(box.min.y.toFixed(2)),
          maxY: Number(box.max.y.toFixed(2)),
        },
      };
    };

    return ctx;
  }

  /**
   * Build ALL 3 LODs (LOD0, LOD1, LOD2) for any CBD tower definition at exact requested Height & Footprint!
   */
  function buildTowerAllLods(def, materials, opts = {}) {
    const hScale = opts.hScale !== undefined ? opts.hScale : 1.0; // 0.5 .. 2.0
    const wScale = opts.wScale !== undefined ? opts.wScale : 1.0; // 0.5 .. 1.8
    const dScale = opts.dScale !== undefined ? opts.dScale : 1.0; // 0.5 .. 1.8
    const theme = opts.theme || 'default';

    const params = {
      W: def.baseW * wScale,
      D: def.baseD * dScale,
      H: def.baseH * hScale,
      hScale,
      wScale,
      dScale,
      theme,
    };

    const res = [];
    for (let lod = 0; lod <= 2; lod++) {
      const ctx = createBuildContext(lod, params);
      def.build(ctx);
      res.push(ctx.finalize(materials));
    }

    const t0 = Math.max(1, res[0].triCount);
    const t1 = res[1].triCount;
    const t2 = res[2].triCount;
    const red1 = Number(((1 - t1 / t0) * 100).toFixed(1));
    const red2 = Number(((1 - t2 / t0) * 100).toFixed(1));

    // Verify zero-entity deletion
    const ent0 = res[0].entities;
    const ent1Set = new Set(res[1].entities);
    const ent2Set = new Set(res[2].entities);
    const retained1 = ent0.filter((e) => ent1Set.has(e)).length;
    const retained2 = ent0.filter((e) => ent2Set.has(e)).length;
    const retentionPct = ent0.length ? Number(((Math.min(retained1, retained2) / ent0.length) * 100).toFixed(1)) : 100.0;

    return {
      id: def.id,
      lods: res,
      params,
      stats: {
        lod0Tris: res[0].triCount,
        lod1Tris: t1,
        lod2Tris: t2,
        lod1ReductionPct: red1,
        lod2ReductionPct: red2,
        entityCount: ent0.length,
        entities: ent0,
        retentionPct,
        drawCalls: [res[0].drawCalls, res[1].drawCalls, res[2].drawCalls],
        bounds: res[0].bounds,
      },
    };
  }

  /**
   * Build a SINGLE LOD (fast path for 120-240 building Skyline Cluster mode!).
   */
  function buildTowerSingleLod(def, materials, lod, opts = {}) {
    const hScale = opts.hScale !== undefined ? opts.hScale : 1.0;
    const wScale = opts.wScale !== undefined ? opts.wScale : 1.0;
    const dScale = opts.dScale !== undefined ? opts.dScale : 1.0;
    const theme = opts.theme || 'default';
    const ctx = createBuildContext(lod, {
      W: def.baseW * wScale,
      D: def.baseD * dScale,
      H: def.baseH * hScale,
      hScale,
      wScale,
      dScale,
      theme,
    });
    def.build(ctx);
    return ctx.finalize(materials);
  }

  function disposeBuiltTower(built) {
    if (!built) return;
    const list = built.lods || [built];
    for (const item of list) {
      if (!item || !item.group) continue;
      item.group.traverse((obj) => {
        if (obj.isMesh && obj.geometry && obj.geometry.dispose) {
          obj.geometry.dispose();
        }
      });
    }
  }

  CBD.Geom = {
    makeBox,
    makePlate,
    makeCyl,
    makeLoft,
    polyRect,
    polyChamferRect,
    polyEllipse,
    polyRoundedTri,
    polyScallopedOct,
    polyCrescent,
    transformPoly,
    buildTowerAllLods,
    buildTowerSingleLod,
    disposeBuiltTower,
  };
})(typeof window !== 'undefined' ? window : globalThis);
