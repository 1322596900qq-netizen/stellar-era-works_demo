// ============================================================================
// Gemini03 V7.3 — Arbitrary-Polygon Adaptive Modern Building Engine
// Inspired by Gemini04 (MetroForge Mode 2) Polygon-Adaptive Procedural Studio:
// Builds true-footprint arbitrary convex/concave polygon buildings (L-corner,
// trapezoid, flatiron, elongated slab/row strips) directly into 4x4 spatial
// chunks with lossless 3-tier Building LOD (LOD0-LOD2) mapped to World LOD0-5.
// ============================================================================
(function () {
  'use strict';

  const THREE = window.THREE;
  if (!THREE) throw new Error('Three.js not loaded before polygon_building_engine.js');

  window.City3D = window.City3D || {};

  function srgbToLin(c) {
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function hexToLinRGB(hex) {
    const r = ((hex >> 16) & 255) / 255;
    const g = ((hex >> 8) & 255) / 255;
    const b = (hex & 255) / 255;
    return [srgbToLin(r), srgbToLin(g), srgbToLin(b)];
  }

  function polySignedArea(pts) {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      a += p.x * q.y - q.x * p.y;
    }
    return a * 0.5;
  }

  function cleanPolygon(rawPoly) {
    if (!rawPoly || rawPoly.length < 3) return null;
    const pts = [];
    for (let i = 0; i < rawPoly.length; i++) {
      const p = rawPoly[i];
      const prev = pts.length ? pts[pts.length - 1] : null;
      if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.25) {
        pts.push({ x: p.x, y: p.y });
      }
    }
    if (pts.length >= 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 0.25) {
      pts.pop();
    }
    if (pts.length < 3) return null;
    // Ensure consistent winding so outward normals face away from building interior
    if (polySignedArea(pts) < 0) pts.reverse();
    return pts;
  }

  function triangulateXZ(pts) {
    if (pts.length === 3) return [[0, 1, 2]];
    if (pts.length === 4) {
      // Check convexity; if convex, fast split
      let allPos = true;
      for (let i = 0; i < 4; i++) {
        const a = pts[i], b = pts[(i + 1) % 4], c = pts[(i + 2) % 4];
        const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
        if (cr < -1e-6) { allPos = false; break; }
      }
      if (allPos) return [[0, 1, 2], [0, 2, 3]];
    }
    const contour = pts.map((p) => new THREE.Vector2(p.x, p.y));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    return tris && tris.length ? tris : [];
  }

  function makeBucket() {
    return { pos: [], norm: [], col: [], idx: [], vCount: 0 };
  }

  function pushQuad(b, x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3, nx, ny, nz, rgb) {
    const v = b.vCount;
    b.pos.push(
      x0, y0, z0,
      x1, y1, z1,
      x2, y2, z2,
      x3, y3, z3
    );
    b.norm.push(
      nx, ny, nz,
      nx, ny, nz,
      nx, ny, nz,
      nx, ny, nz
    );
    b.col.push(
      rgb[0], rgb[1], rgb[2],
      rgb[0], rgb[1], rgb[2],
      rgb[0], rgb[1], rgb[2],
      rgb[0], rgb[1], rgb[2]
    );
    b.idx.push(v, v + 2, v + 1, v, v + 3, v + 2);
    b.vCount += 4;
  }

  function pushCap(b, pts, tris, yTop, rgb) {
    const baseV = b.vCount;
    for (let i = 0; i < pts.length; i++) {
      b.pos.push(pts[i].x, yTop, pts[i].y);
      b.norm.push(0, 1, 0);
      b.col.push(rgb[0], rgb[1], rgb[2]);
    }
    for (let t = 0; t < tris.length; t++) {
      const tri = tris[t];
      // CCW in (x, y=z) viewed from +Y requires reversed index order (0, 2, 1)
      b.idx.push(baseV + tri[0], baseV + tri[2], baseV + tri[1]);
    }
    b.vCount += pts.length;
  }

  function scalePolyAroundCentroid(pts, cx, cz, factor) {
    const out = new Array(pts.length);
    for (let i = 0; i < pts.length; i++) {
      out[i] = {
        x: cx + (pts[i].x - cx) * factor,
        y: cz + (pts[i].y - cz) * factor,
      };
    }
    return out;
  }

  // V7.3.2: Parisian Zinc-Slate Harmonized Palettes (matches Old Town #606c7a-#88929e luminance)
  const PALETTES = {
    seam_london: {
      walls: [0xcfc7b8, 0xc4b9a8, 0xd5cec0, 0xbdb2a0, 0xc9beae],
      plinths: [0x8e867a, 0x827b70, 0x999184],
      windows: [0x3b4d5e, 0x465a6d, 0x344454],
      roofs: [0x606c7a, 0x6e7b8a, 0x7c8794, 0x556270, 0x7a6c61, 0x866857, 0x67727e],
      parapets: [0x979084, 0x8a8377],
      pentRoofs: [0x4d5866, 0x586370],
    },
    slab_moscow: {
      walls: [0xc2c7cd, 0xb8bec6, 0xcac5bc, 0xb3bac2, 0xc4bcb0, 0xaeb6bf],
      plinths: [0x828992, 0x8d949d, 0x777e87],
      windows: [0x3b5064, 0x485e73, 0x344759],
      roofs: [0x64707d, 0x737e8a, 0x596572, 0x808994, 0x6e6b66, 0x7a6d62, 0x525e6b, 0x687482],
      parapets: [0x89919b, 0x7e8690],
      pentRoofs: [0x4b5663, 0x56616e],
    },
    cbd_paris: {
      walls: [0xb4bec9, 0xa6b4c2, 0xc0c8d0, 0x9cabb9],
      plinths: [0x626c77, 0x6f7985],
      windows: [0x263f57, 0x2f4d69, 0x20354a],
      roofs: [0x4e5966, 0x5c6876, 0x45505c, 0x667280],
      parapets: [0x85919e, 0x798592],
      pentRoofs: [0x3f4954, 0x4a5562],
    },
  };

  function bucketToGeometry(b) {
    if (!b || b.vCount === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    g.setIndex(b.idx);
    g.computeBoundingSphere();
    return g;
  }

  /**
   * Builds a 4x4 spatially chunked, 3-tier LOD (LOD0-LOD2) modern arbitrary-polygon
   * building system from Gemini06 footprints, mapped to World LOD0-LOD5.
   *
   * @param {THREE.Group} parentGroup
   * @param {Array} records - [{ poly, baseY, height, ring, seed }]
   * @param {number} worldHalf
   */
  function createPolyModernLOD6System(parentGroup, records, worldHalf) {
    const GRID = 4;
    const half = worldHalf || 2400;
    const cellSize = (half * 2) / GRID;

    const chunks = [];
    for (let gz = 0; gz < GRID; gz++) {
      for (let gx = 0; gx < GRID; gx++) {
        chunks.push({
          gx, gz,
          cx: -half + (gx + 0.5) * cellSize,
          cz: -half + (gz + 0.5) * cellSize,
          lod0: makeBucket(),
          lod2: makeBucket(),
          count: 0,
        });
      }
    }

    let builtCount = 0;

    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      const pts = cleanPolygon(rec.poly);
      if (!pts) continue;
      const tris = triangulateXZ(pts);
      if (!tris.length) continue;

      let cx = 0, cz = 0;
      for (let k = 0; k < pts.length; k++) { cx += pts[k].x; cz += pts[k].y; }
      cx /= pts.length; cz /= pts.length;

      const gx = Math.max(0, Math.min(GRID - 1, Math.floor((cx + half) / cellSize)));
      const gz = Math.max(0, Math.min(GRID - 1, Math.floor((cz + half) / cellSize)));
      const ch = chunks[gz * GRID + gx];

      const pal = PALETTES[rec.ring] || PALETTES.slab_moscow;
      const s = rec.seed || 0.5;
      const h1 = Math.abs(Math.sin((i + 1) * 12.9898 + s * 78.233) * 43758.5453) % 1;
      const h2 = Math.abs(Math.sin((i + 1) * 39.3468 + s * 11.135) * 24634.6345) % 1;
      const h3 = Math.abs(Math.sin((i + 1) * 73.1560 + s * 52.719) * 18392.4127) % 1;
      const wallRGB = hexToLinRGB(pal.walls[Math.floor(h1 * pal.walls.length) % pal.walls.length]);
      const plinthRGB = hexToLinRGB(pal.plinths[Math.floor(h2 * pal.plinths.length) % pal.plinths.length]);
      const winRGB = hexToLinRGB(pal.windows[Math.floor(h3 * pal.windows.length) % pal.windows.length]);
      const roofRGB = hexToLinRGB(pal.roofs[Math.floor(h2 * pal.roofs.length) % pal.roofs.length]);
      const paraRGB = hexToLinRGB(pal.parapets[Math.floor(h1 * pal.parapets.length) % pal.parapets.length]);
      const pentRoofRGB = hexToLinRGB(pal.pentRoofs[Math.floor(h3 * pal.pentRoofs.length) % pal.pentRoofs.length]);

      const yBot = rec.baseY - 2.6; // Foundation extends below slope so zero floating
      const H = Math.max(7.5, rec.height || 16);
      const yTop = rec.baseY + H;
      const yPlinth = Math.min(yTop - 2.0, rec.baseY + 3.4);

      // --- LOD2 (Far / Planet): True-polygon solid massing + distinct roof color ---
      const b2 = ch.lod2;
      for (let k = 0; k < pts.length; k++) {
        const a = pts[k], b = pts[(k + 1) % pts.length];
        const dx = b.x - a.x, dz = b.y - a.y;
        const len = Math.hypot(dx, dz) || 1;
        // Outward normal for CCW polygon in (x, z)
        const nx = dz / len, nz = -dx / len;
        pushQuad(b2, a.x, yBot, a.y, b.x, yBot, b.y, b.x, yTop, b.y, a.x, yTop, a.y, nx, 0, nz, wallRGB);
      }
      pushCap(b2, pts, tris, yTop, roofRGB);

      // --- LOD0 / LOD1 (Near & Mid): Detailed multi-band facade + parapet + setback penthouse ---
      const b0 = ch.lod0;
      const floorH = 3.2;
      const upperH = Math.max(0, yTop - yPlinth);
      const numFloors = Math.max(1, Math.min(10, Math.round(upperH / floorH)));
      const bandStep = upperH / numFloors;

      for (let k = 0; k < pts.length; k++) {
        const a = pts[k], b = pts[(k + 1) % pts.length];
        const dx = b.x - a.x, dz = b.y - a.y;
        const len = Math.hypot(dx, dz) || 1;
        const nx = dz / len, nz = -dx / len;

        // Ground plinth (foundation to 1st floor top)
        pushQuad(b0, a.x, yBot, a.y, b.x, yBot, b.y, b.x, yPlinth, b.y, a.x, yPlinth, a.y, nx, 0, nz, plinthRGB);

        // Horizontal architectural floor / window-strip bands (crisp modern facade)
        if (len >= 4.2) {
          for (let fl = 0; fl < numFloors; fl++) {
            const fy0 = yPlinth + fl * bandStep;
            const fyMid1 = fy0 + bandStep * 0.28;
            const fyMid2 = fy0 + bandStep * 0.80;
            const fy1 = fy0 + bandStep;
            // Spandrel wall
            pushQuad(b0, a.x, fy0, a.y, b.x, fy0, b.y, b.x, fyMid1, b.y, a.x, fyMid1, a.y, nx, 0, nz, wallRGB);
            // Window ribbon (inset slightly in shade via darker slate-blue glass tone)
            pushQuad(b0, a.x, fyMid1, a.y, b.x, fyMid1, b.y, b.x, fyMid2, b.y, a.x, fyMid2, a.y, nx, 0, nz, winRGB);
            // Upper lintel
            pushQuad(b0, a.x, fyMid2, a.y, b.x, fyMid2, b.y, b.x, fy1, b.y, a.x, fy1, a.y, nx, 0, nz, wallRGB);
          }
        } else {
          pushQuad(b0, a.x, yPlinth, a.y, b.x, yPlinth, b.y, b.x, yTop, b.y, a.x, yTop, a.y, nx, 0, nz, wallRGB);
        }

        // Parapet rim
        pushQuad(b0, a.x, yTop, a.y, b.x, yTop, b.y, b.x, yTop + 0.65, b.y, a.x, yTop + 0.65, a.y, nx, 0, nz, paraRGB);
      }
      pushCap(b0, pts, tris, yTop + 0.55, roofRGB);

      // Rooftop setback penthouse / mechanical core for larger buildings
      const area = Math.abs(polySignedArea(pts));
      if (area > 180 && H > 12) {
        const pScale = rec.ring === 'cbd_paris' ? 0.68 : 0.52;
        const pPts = scalePolyAroundCentroid(pts, cx, cz, pScale);
        const pH = Math.min(4.2, H * 0.18);
        const pTop = yTop + 0.55 + pH;
        for (let k = 0; k < pPts.length; k++) {
          const a = pPts[k], b = pPts[(k + 1) % pPts.length];
          const dx = b.x - a.x, dz = b.y - a.y;
          const len = Math.hypot(dx, dz) || 1;
          const nx = dz / len, nz = -dx / len;
          pushQuad(b0, a.x, yTop + 0.55, a.y, b.x, yTop + 0.55, b.y, b.x, pTop, b.y, a.x, pTop, a.y, nx, 0, nz, paraRGB);
        }
        pushCap(b0, pPts, tris, pTop, pentRoofRGB);
      }

      ch.count++;
      builtCount++;
    }

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.14,
      side: THREE.FrontSide,
    });
    mat._v63Owned = true;

    const root = new THREE.Group();
    const runtimeChunks = [];

    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      if (ch.count === 0) continue;
      const g0 = bucketToGeometry(ch.lod0);
      const g2 = bucketToGeometry(ch.lod2);
      if (!g0 || !g2) continue;

      const m0 = new THREE.Mesh(g0, mat);
      m0.castShadow = true;
      m0.receiveShadow = true;

      const m2 = new THREE.Mesh(g2, mat);
      m2.castShadow = false;
      m2.receiveShadow = true;
      m2.visible = false;

      root.add(m0);
      root.add(m2);
      runtimeChunks.push({
        cx: ch.cx,
        cz: ch.cz,
        count: ch.count,
        m0,
        m2,
      });
    }

    parentGroup.add(root);

    return {
      totalBuildings: builtCount,
      chunkCount: runtimeChunks.length,
      update(camPos, camY, cfg, forceWorldLod) {
        const LOD6 = window.City3D.CrossEraLOD6;
        const counts = [0, 0, 0];
        for (let i = 0; i < runtimeChunks.length; i++) {
          const rc = runtimeChunks[i];
          const dist = Math.hypot(camPos.x - rc.cx, camPos.z - rc.cz);
          let bLod = 0;
          if (typeof forceWorldLod === 'number' && forceWorldLod >= 0) {
            bLod = (LOD6 && LOD6.worldLodToBuildingLod) ? LOD6.worldLodToBuildingLod(forceWorldLod) : Math.min(2, Math.floor(forceWorldLod / 2));
          } else {
            const wLod = (LOD6 && LOD6.computeDualFactorLod) ? LOD6.computeDualFactorLod(camY, dist, cfg) : (camY > 750 || dist > 1400 ? 4 : (camY > 260 ? 2 : 0));
            bLod = (LOD6 && LOD6.worldLodToBuildingLod) ? LOD6.worldLodToBuildingLod(wLod) : Math.min(2, Math.floor(wLod / 2));
          }
          const useFar = bLod >= 2;
          rc.m0.visible = !useFar;
          rc.m2.visible = useFar;
          counts[bLod] += rc.count;
        }
        return counts;
      },
    };
  }

  window.City3D.PolygonBuildingEngine = {
    createPolyModernLOD6System,
  };
})();
