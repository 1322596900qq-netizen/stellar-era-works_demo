/**
 * @file js/cbd_catalog_a.js
 * @description Parametric CBD Skyscraper Archetypes #01 - #25 (v1.2 Calibrated Heights & Strict WxD Lot Envelope)
 *   - Base heights calibrated to ~55% of original megatall scale (100% = 48m..80m, 50% = 24m..40m, 200% = 96m..160m)
 *   - STRICT footprint envelope: EVERY part from plaza to crown stays 100% inside [-W/2, +W/2] x [-D/2, +D/2]
 *   - cbd_06_shard_prism rebuilt cleanly with slope-aligned diagonal crystal ribs (ZERO sticking-out vertical rods!)
 */
(function (global) {
  'use strict';

  const CBD = (global.CBDLab = global.CBDLab || {});
  const G = CBD.Geom;
  const S = CBD.SWATCH;

  CBD.CATEGORIES = [
    { id: 'all',       label: '全部 50 栋' },
    { id: 'supertall', label: '超高地标' },
    { id: 'diagrid',   label: '斜网参数' },
    { id: 'twin',      label: '双塔连廊' },
    { id: 'curtain',   label: '现代幕墙' },
    { id: 'artdeco',   label: '装饰退台' },
    { id: 'biophilic', label: '生态花园' },
    { id: 'tech',      label: '科技赛博' },
    { id: 'landmark',  label: '商务地标' },
  ];

  // Shared helper: emit slope-aligned rib beams along any lofted ring sequence (exact 3D direction!)
  function addLoftRibs(ctx, rings, ribIndices, hex, matKey, thick0 = 0.45) {
    const t = ctx.lod === 0 ? thick0 : ctx.lod === 1 ? thick0 * 1.12 : thick0 * 1.25;
    for (let r = 0; r < rings.length - 1; r++) {
      const r0 = rings[r], r1 = rings[r + 1];
      const dy = r1.y - r0.y;
      for (const idx of ribIndices) {
        const p0 = r0.pts[idx % r0.pts.length];
        const p1 = r1.pts[idx % r1.pts.length];
        const mx = (p0[0] + p1[0]) * 0.5;
        const my = (r0.y + r1.y) * 0.5;
        const mz = (p0[1] + p1[1]) * 0.5;
        const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
        const len = Math.hypot(dx, dy, dz);
        const yaw = Math.atan2(dx, dz);
        const horiz = Math.hypot(dx, dz);
        const pitch = Math.atan2(horiz, dy);
        ctx.box('mullions', matKey, hex, t, len, t, mx, my, mz, yaw, pitch, 0, false);
      }
    }
  }

  const CATALOG_A = [
    // ==================== FAMILY 1: 超高地标 Supertalls (8) ====================

    // 01. Shanghai Tower style Spiral Spire
    {
      id: 'cbd_01_spiral_spire',
      nameZh: '螺旋双层幕墙超塔',
      refZh: '参考：上海中心大厦 / 陆家嘴核心',
      category: 'supertall',
      baseW: 28, baseD: 28, baseH: 74,
      tags: ['双层螺旋幕墙', '空中中庭光环', '超高塔尖'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.8, Math.max(4.2, H * 0.10)), chamfer: 0.24, glassHex: S.glassSkyLobby });
        const spireH = Math.min(16, Math.max(7, H * 0.18));
        const crownTop = H - spireH;
        const shaftH = Math.max(12, crownTop - ph);
        const levels = ctx.lod === 0 ? Math.max(7, Math.round(shaftH / 6.5)) : ctx.lod === 1 ? 5 : 3;
        const segPerCorner = ctx.segs(5, 3, 2);
        // Safe inscribed rounded-triangle radius so rotation stays strictly inside W x D
        const baseR = Math.min(W, D) * 0.37;
        const basePoly = G.polyRoundedTri(baseR, baseR, segPerCorner);

        const rings = [];
        for (let i = 0; i <= levels; i++) {
          const t = i / levels;
          const sc = 1.0 - t * 0.42;
          const rot = t * 1.85;
          rings.push({ y: ph + t * shaftH, pts: G.transformPoly(basePoly, sc, sc, rot) });
        }
        ctx.loft('shaft', 'glass', S.glassSky, rings, true, false);

        const nBands = ctx.lod === 0 ? Math.max(4, Math.round(shaftH / 10.5)) : ctx.lod === 1 ? 3 : 2;
        for (let b = 1; b <= nBands; b++) {
          const t = b / (nBands + 0.4);
          const sc = (1.0 - t * 0.42) * 1.025;
          const rot = t * 1.85;
          const y0 = ph + t * shaftH;
          const rPts = G.transformPoly(basePoly, sc, sc, rot);
          ctx.loft('spandrels', 'metal_bright', S.silverBright, [{ y: y0, pts: rPts }, { y: y0 + 0.62, pts: rPts }], true, false);
          ctx.loft('neon', 'neon', b % 2 === 0 ? S.neonAmber : S.neonCyan, [{ y: y0 + 0.62, pts: rPts }, { y: y0 + 0.92, pts: rPts }], false, false);
        }

        const nPts = basePoly.length;
        const ribIdx = ctx.lod === 0
          ? [0, Math.floor(nPts / 3), Math.floor(nPts * 2 / 3), Math.floor(nPts / 6), Math.floor(nPts / 2), Math.floor(nPts * 5 / 6)]
          : [0, Math.floor(nPts / 3), Math.floor(nPts * 2 / 3)];
        addLoftRibs(ctx, rings, ribIdx, S.silverBright, 'metal_bright', 0.42);

        const topR = Math.min(W, D) * 0.21;
        const cH1 = Math.min(3.4, spireH * 0.28);
        const cH2 = Math.min(3.0, spireH * 0.24);
        ctx.cyl('crown', 'glass_clear', S.glassSkyLobby, topR * 0.82, topR, cH1, 16, 0, crownTop + cH1 * 0.5, 0);
        ctx.cyl('crown', 'metal_bright', S.silverBright, topR * 0.22, topR * 0.90, cH2, 16, 0, crownTop + cH1 + cH2 * 0.5, 0);
        ctx.addRoofFeatures({ w: topR * 1.6, d: topR * 1.6, yTop: crownTop + cH1 + cH2, spire: true, spireH: Math.max(4.5, spireH - cH1 - cH2) });
      },
    },

    // 02. Shanghai World Financial Center style Aperture Monolith
    {
      id: 'cbd_02_aperture_monolith',
      nameZh: '云端风洞方碑塔',
      refZh: '参考：上海环球金融中心',
      category: 'supertall',
      baseW: 26, baseD: 26, baseH: 70,
      tags: ['双面斜削', '梯形风洞观景桥', '银蓝幕墙'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.6, Math.max(4.0, H * 0.10)), glassHex: S.glassSky });
        const portalH = Math.min(15, Math.max(6.8, H * 0.20));
        const portalBot = H - portalH;
        const lowerH = Math.max(11, portalBot - ph);

        const steps = ctx.lod === 0 ? 6 : ctx.lod === 1 ? 3 : 2;
        const rings = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const cw = W * (0.86 - t * 0.08);
          const cd = D * (0.80 - t * 0.42);
          rings.push({ y: ph + t * lowerH, pts: G.polyChamferRect(cw, cd, 0.14) });
        }
        ctx.loft('shaft', 'glass', S.glassBlue, rings, true, false);

        const nSp = ctx.lod === 0 ? Math.max(6, Math.round(lowerH / 5.2)) : ctx.lod === 1 ? 4 : 2;
        for (let i = 1; i <= nSp; i++) {
          const t = i / (nSp + 0.2);
          const cw = W * (0.86 - t * 0.08) + 0.30;
          const cd = D * (0.80 - t * 0.42) + 0.30;
          const fy = ph + t * lowerH;
          const spPts = G.polyChamferRect(cw, cd, 0.14);
          ctx.loft('spandrels', 'metal_bright', S.silver, [{ y: fy, pts: spPts }, { y: fy + 0.40, pts: spPts }], false, false);
        }

        const bladeRibs = ctx.lod === 0 ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 4, 6];
        addLoftRibs(ctx, rings, bladeRibs, S.silverBright, 'metal_bright', 0.46);

        const topW = W * 0.78;
        const topD = Math.max(4.2, D * 0.38);
        const pierW = topW * 0.24;
        const bridgeH = portalH * 0.28;
        const legH = portalH - bridgeH;
        for (const sx of [-1, 1]) {
          ctx.box('crown', 'glass', S.glassSky, pierW, legH, topD, sx * (topW * 0.5 - pierW * 0.5), portalBot + legH * 0.5, 0, 0, 0, sx * 0.08);
          ctx.box('mullions', 'metal_bright', S.silverBright, 0.46, legH, topD + 0.25, sx * (topW * 0.5 - pierW), portalBot + legH * 0.5, 0, 0, 0, sx * 0.08);
        }
        ctx.box('crown', 'metal_bright', S.silverBright, topW * 0.94, bridgeH, topD * 1.02, 0, H - bridgeH * 0.5, 0);
        ctx.box('skylobby', 'glass_clear', S.glassSkyLobby, topW * 0.54, bridgeH * 0.45, topD * 1.08, 0, H - bridgeH * 0.52, 0);
        ctx.box('neon', 'neon', S.neonCyan, topW * 0.50, 0.38, topD + 0.25, 0, portalBot + 0.35, 0);
        ctx.addRoofFeatures({ w: topW * 0.84, d: topD * 0.92, yTop: H, masts: 2, parapetHex: S.silverBright });
      },
    },

    // 03. Taipei 101 / Jin Mao style Pagoda Tiers
    {
      id: 'cbd_03_pagoda_tiers',
      nameZh: '八叠宝塔摩天楼',
      refZh: '参考：金茂大厦 / 台北101',
      category: 'supertall',
      baseW: 26, baseD: 26, baseH: 70,
      tags: ['中式叠塔韵律', '反倾斗拱幕墙', '逐级收分尖顶'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(7.2, Math.max(4.2, H * 0.11)), stoneHex: S.graniteWarm, glassHex: S.glassEmerald });
        const spireH = Math.min(13, Math.max(6, H * 0.17));
        const bodyH = Math.max(14, H - ph - spireH);
        const segCount = Math.max(4, Math.min(7, Math.round(bodyH / 8.0)));
        const segH = bodyH / segCount;

        for (let i = 0; i < segCount; i++) {
          const y0 = ph + i * segH;
          const y1 = y0 + segH;
          const shrink = 1.0 - (i / segCount) * 0.25;
          const botW = W * 0.72 * shrink, botD = D * 0.72 * shrink;
          const topW = botW * 1.10, topD = botD * 1.10; // Outward flare stays strictly <= 0.80 * W!
          const polyFn = ctx.lod === 0 ? (w, d) => G.polyChamferRect(w, d, 0.18) : (w, d) => G.polyRect(w, d);
          ctx.loft('shaft', 'glass', S.glassEmerald, [
            { y: y0, pts: polyFn(botW, botD) },
            { y: y1 - 0.52, pts: polyFn(topW, topD) },
          ], true, false);
          ctx.loft('spandrels', 'metal_bright', S.silverBright, [
            { y: y1 - 0.52, pts: polyFn(topW * 1.04, topD * 1.04) },
            { y: y1, pts: polyFn(topW * 1.04, topD * 1.04) },
          ], true, false);
          if (i % 2 === 1 || ctx.lod === 0) {
            ctx.box('neon', 'neon', S.neonAmber, topW * 0.90, 0.28, topD * 0.90, 0, y1 - 0.65, 0, 0, 0, 0, true);
          }
          const midW = (botW + topW) * 0.5, midD = (botD + topD) * 0.5;
          if (ctx.lod === 0) {
            ctx.addFacadeGrid({ w: midW, d: midD, y0, y1: y1 - 0.52, floorH: segH * 0.5, finHex: S.champagne, finMat: 'metal_bronze', bayStep: 3.0, withSpandrels: false });
          } else if (ctx.lod === 1 && i % 2 === 0) {
            ctx.addFacadeGrid({ w: midW, d: midD, y0, y1: y1 - 0.52, floorH: segH, finHex: S.champagne, finMat: 'metal_bronze', bayStep: 4.2, withSpandrels: false });
          }
          const cw = ctx.lod === 0 ? 0.95 : 1.1;
          for (const sx of [-1, 1]) {
            for (const sz of [-1, 1]) {
              if (ctx.lod === 2 && i % 2 === 1) continue;
              ctx.box('mullions', 'metal_bronze', S.champagne, cw, segH * 0.70, cw, sx * topW * 0.44, y0 + segH * 0.55, sz * topD * 0.44, 0, 0, 0, true);
            }
          }
        }
        const cw = W * 0.42, cd = D * 0.42;
        ctx.box('crown', 'glass_clear', S.glassSkyLobby, cw, spireH * 0.34, cd, 0, ph + bodyH + spireH * 0.17, 0);
        ctx.box('crown', 'metal_bright', S.silverBright, cw * 0.60, spireH * 0.24, cd * 0.60, 0, ph + bodyH + spireH * 0.44, 0);
        ctx.addRoofFeatures({ w: cw * 0.58, d: cd * 0.58, yTop: ph + bodyH + spireH * 0.56, spire: true, spireH: spireH * 0.46 });
      },
    },

    // 04. Burj Khalifa style Y-Buttress Megatall
    {
      id: 'cbd_04_y_buttress',
      nameZh: '三翼Y形阶梯巨塔',
      refZh: '参考：哈利法塔 (Burj Khalifa)',
      category: 'supertall',
      baseW: 32, baseD: 32, baseH: 82,
      tags: ['三翼Y字平面', '螺旋逐级退台', '银白金属立柱'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.4, Math.max(4.0, H * 0.09)), chamfer: 0.28, glassHex: S.glassGlacier });
        const spireH = Math.min(16, Math.max(7, H * 0.19));
        const usableH = Math.max(16, H - ph - spireH);
        const minR = Math.min(W, D) * 0.46;

        ctx.cyl('shaft', 'glass', S.glassGlacier, minR * 0.22, minR * 0.30, usableH, 12, 0, ph + usableH * 0.5, 0);

        const wingFracs = [
          [0.26, 0.50, 0.74],
          [0.34, 0.58, 0.82],
          [0.42, 0.66, 0.92],
        ];
        const tiersPerWing = ctx.lod === 2 ? 2 : 3;
        for (let wIdx = 0; wIdx < 3; wIdx++) {
          const ang = (wIdx * Math.PI * 2) / 3;
          const ca = Math.cos(ang), sa = Math.sin(ang);
          for (let t = 0; t < tiersPerWing; t++) {
            const hFrac = wingFracs[wIdx][tiersPerWing === 2 ? t * 2 : t];
            const tierH = usableH * hFrac;
            const dist = minR * (0.62 - t * 0.18);
            const lobeR = minR * (0.24 - t * 0.03);
            const lx = ca * dist, lz = sa * dist;
            ctx.cyl('shaft', 'glass', S.glassSky, lobeR * 0.94, lobeR, tierH, 14, lx, ph + tierH * 0.5, lz);
            ctx.cyl('spandrels', 'metal_bright', S.silverBright, lobeR * 1.03, lobeR * 1.03, 0.60, 12, lx, ph + tierH, lz);
            if (ctx.lod < 2 || t === 0) {
              ctx.box('mullions', 'metal_bright', S.silverBright, 0.45, tierH, 0.45, ca * (dist + lobeR * 0.95), ph + tierH * 0.5, sa * (dist + lobeR * 0.95), 0, 0, 0, true);
            }
          }
        }
        const cTop = ph + usableH;
        const cR = minR * 0.21;
        ctx.cyl('crown', 'metal_bright', S.silverBright, cR * 0.45, cR, spireH * 0.38, 12, 0, cTop + spireH * 0.19, 0);
        ctx.cyl('neon', 'neon', S.neonWhite, cR * 0.98, cR * 0.98, 0.55, 12, 0, cTop + 0.35, 0);
        ctx.addRoofFeatures({ w: cR * 1.5, d: cR * 1.5, yTop: cTop + spireH * 0.38, spire: true, spireH: spireH * 0.62 });
      },
    },

    // 05. One World Trade Center style Faceted Obelisk
    {
      id: 'cbd_05_facet_obelisk',
      nameZh: '八面切棱水晶方尖碑',
      refZh: '参考：纽约世贸中心一号楼 (1WTC)',
      category: 'supertall',
      baseW: 26, baseD: 26, baseH: 74,
      tags: ['方转八角三角折面', '发光通信环冠', '冰蓝幕墙'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(8.2, Math.max(4.5, H * 0.12)), stoneHex: S.concreteLight, glassHex: S.glassGlacier, colonnade: true });
        const spireH = Math.min(15, Math.max(7, H * 0.20));
        const crownY = H - spireH;
        const shaftH = Math.max(13, crownY - ph);

        const hw = W * 0.41, hd = D * 0.38;
        const ringAt = (t) => {
          const y = ph + t * shaftH;
          const sc = 1.0 - t * 0.20;
          const ch = Math.max(0.02, Math.min(0.96, t * 0.94));
          const w0 = hw * sc, d0 = hd * sc;
          return {
            y,
            pts: [
              [-w0 + w0 * ch, -d0],
              [w0 - w0 * ch, -d0],
              [w0, -d0 + d0 * ch],
              [w0, d0 - d0 * ch],
              [w0 - w0 * ch, d0],
              [-w0 + w0 * ch, d0],
              [-w0, d0 - d0 * ch],
              [-w0, -d0 + d0 * ch],
            ],
          };
        };

        const steps = ctx.lod === 0 ? 5 : ctx.lod === 1 ? 3 : 2;
        const rings = [];
        for (let i = 0; i <= steps; i++) rings.push(ringAt(i / steps));
        ctx.loft('shaft', 'glass', S.glassSky, rings, true, false);
        addLoftRibs(ctx, rings, [0, 1, 2, 3, 4, 5, 6, 7], S.silverBright, 'metal_bright', 0.40);

        const nSp = ctx.lod === 0 ? 7 : ctx.lod === 1 ? 4 : 2;
        for (let i = 1; i < nSp; i++) {
          const r = ringAt(i / nSp);
          const ptsOut = G.transformPoly(r.pts, 1.02, 1.02);
          ctx.loft('spandrels', 'metal_bright', S.silver, [{ y: r.y, pts: ptsOut }, { y: r.y + 0.38, pts: ptsOut }], false, false);
        }

        const rRing = Math.min(W, D) * 0.22;
        ctx.cyl('crown', 'metal_bright', S.silverBright, rRing, rRing * 1.04, 2.4, 20, 0, crownY + 1.2, 0);
        ctx.cyl('neon', 'neon', S.neonWhite, rRing * 1.03, rRing * 1.03, 0.55, 16, 0, crownY + 2.4, 0);
        ctx.addRoofFeatures({ w: rRing * 1.6, d: rRing * 1.6, yTop: crownY + 2.4, spire: true, spireH: Math.max(5, spireH - 2.4) });
      },
    },

    // 06. The Shard (London) style Clean Faceted Crystal Pyramid — COMPLETELY REBUILT (ZERO sticking-out rods!)
    {
      id: 'cbd_06_shard_prism',
      nameZh: '裂面水晶尖塔',
      refZh: '参考：伦敦碎片大厦 (The Shard)',
      category: 'supertall',
      baseW: 28, baseD: 28, baseH: 76,
      tags: ['八面斜切玻璃晶体', '错落锯齿水晶冠', '斜向贴面银肋'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.4, Math.max(4.0, H * 0.09)), chamfer: 0.25, glassHex: S.glassGlacier, colonnade: true });
        const spireZone = Math.max(16, H - ph);
        const rx = W * 0.41, rz = D * 0.39;

        // Clean octagonal tapered glass crystal core (solid, unified Shard pyramid!)
        const nSides = ctx.segs(8, 8, 6);
        const baseRing = G.polyEllipse(rx, rz, nSides, Math.PI / nSides);
        const midRing = G.polyEllipse(rx * 0.54, rz * 0.54, nSides, Math.PI / nSides);
        const topRing = G.polyEllipse(rx * 0.14, rz * 0.14, nSides, Math.PI / nSides);
        const coreRings = [
          { y: ph, pts: baseRing },
          { y: ph + spireZone * 0.52, pts: midRing },
          { y: ph + spireZone * 0.88, pts: topRing },
        ];
        ctx.loft('shaft', 'glass', S.glassSky, coreRings, true, false);

        // Clean staggered faceted shard crown fins rising flush along the pyramid slope (no gaps, no protruding sticks!)
        const peakOffsets = [0.92, 0.98, 0.89, 1.00, 0.94, 0.97, 0.90, 0.96];
        for (let i = 0; i < nSides; i++) {
          const j = (i + 1) % nSides;
          const p0a = baseRing[i], p0b = baseRing[j];
          const peakFrac = peakOffsets[i % peakOffsets.length];
          const peakY = ph + spireZone * peakFrac;
          // Slightly inset outer shard facet panel lying strictly flush on the pyramid slope
          const scaleAtPeak = Math.max(0.08, 1.0 - peakFrac * 0.90);
          const inset0 = 1.025, inset1 = scaleAtPeak * 1.04;
          const p1a = [p0a[0] * inset1, p0a[1] * inset1];
          const p1b = [p0b[0] * inset1, p0b[1] * inset1];
          // Give each shard blade thin architectural depth inward toward core
          const back0a = [p0a[0] * 0.96, p0a[1] * 0.96];
          const back0b = [p0b[0] * 0.96, p0b[1] * 0.96];
          const back1a = [p0a[0] * scaleAtPeak * 0.92, p0a[1] * scaleAtPeak * 0.92];
          const back1b = [p0b[0] * scaleAtPeak * 0.92, p0b[1] * scaleAtPeak * 0.92];
          ctx.loft('crown', 'glass', i % 2 === 0 ? S.glassSky : S.glassBlue, [
            { y: ph, pts: [[p0a[0] * inset0, p0a[1] * inset0], [p0b[0] * inset0, p0b[1] * inset0], back0b, back0a] },
            { y: peakY, pts: [p1a, p1b, back1b, back1a] },
          ], true, false);
        }

        // Slope-aligned silver structural edge ribs hugging the exact pyramid edges (NEVER vertical sticks!)
        const ribIndices = ctx.lod === 0 ? [0, 1, 2, 3, 4, 5, 6, 7] : ctx.lod === 1 ? [0, 2, 4, 6] : [0, 2, 4];
        addLoftRibs(ctx, coreRings, ribIndices, S.silverBright, 'metal_bright', 0.34);

        // Taper-matched horizontal metallic floor bands
        const nSp = ctx.lod === 0 ? Math.max(6, Math.round(spireZone / 6.5)) : ctx.lod === 1 ? 4 : 2;
        for (let k = 1; k < nSp; k++) {
          const t = k / nSp;
          const sc = 1.0 - t * 0.84;
          const ry = ph + t * spireZone * 0.88;
          const rPts = G.polyEllipse(rx * sc * 1.03, rz * sc * 1.03, nSides, Math.PI / nSides);
          ctx.loft('spandrels', 'metal_bright', S.silver, [{ y: ry, pts: rPts }, { y: ry + 0.34, pts: rPts }], false, false);
        }

        // Illuminated crystal lantern core inside the open shard apex + beacon
        ctx.cyl('neon', 'neon', S.neonCyan, rx * 0.04, rx * 0.13, spireZone * 0.16, 8, 0, ph + spireZone * 0.88, 0);
        ctx.box('beacon', 'neon', S.beaconRed, 0.44, 0.44, 0.44, 0, H + 0.25, 0);
      },
    },

    // 07. Beijing CITIC Tower (China Zun) style Flared Waist Vase
    {
      id: 'cbd_07_citic_zun',
      nameZh: '尊形收腰地标塔',
      refZh: '参考：北京中信大厦 (中国尊)',
      category: 'supertall',
      baseW: 28, baseD: 28, baseH: 72,
      tags: ['礼器尊形曲线', '收腰外扩冠顶', '斜交银构框架'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.4, Math.max(4.0, H * 0.09)), chamfer: 0.24, stoneHex: S.graniteWarm, glassHex: S.glassSky });
        const shaftH = Math.max(14, H - ph - 2.6);
        const steps = ctx.lod === 0 ? 10 : ctx.lod === 1 ? 6 : 4;
        const rings = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const pinch = 0.66 + 0.34 * Math.pow((t - 0.68) / 0.68, 2);
          const sc = Math.min(1.0, pinch);
          rings.push({ y: ph + t * shaftH, pts: G.polyChamferRect(W * 0.84 * sc, D * 0.80 * sc, 0.24) });
        }
        ctx.loft('shaft', 'glass', S.glassSapphire, rings, true, false);
        addLoftRibs(ctx, rings, ctx.lod === 0 ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 4, 6], S.silverBright, 'metal_bright', 0.46);

        const nSp = ctx.lod === 0 ? 8 : ctx.lod === 1 ? 4 : 2;
        for (let i = 1; i <= nSp; i++) {
          const t = i / (nSp + 0.3);
          const sc = Math.min(1.0, 0.66 + 0.34 * Math.pow((t - 0.68) / 0.68, 2));
          const pts = G.polyChamferRect(W * 0.87 * sc, D * 0.83 * sc, 0.24);
          const y0 = ph + t * shaftH;
          ctx.loft('spandrels', 'metal_bright', S.silver, [{ y: y0, pts }, { y: y0 + 0.45, pts }], false, false);
        }

        const topSc = 0.66 + 0.34 * Math.pow((1.0 - 0.68) / 0.68, 2);
        const cw = W * 0.84 * topSc, cd = D * 0.80 * topSc;
        const crownPts = G.polyChamferRect(cw * 1.02, cd * 1.02, 0.24);
        ctx.loft('crown', 'metal_bronze', S.champagne, [{ y: ph + shaftH, pts: crownPts }, { y: H, pts: crownPts }], true, false);
        ctx.loft('neon', 'neon', S.neonAmber, [{ y: H - 0.48, pts: G.transformPoly(crownPts, 1.02, 1.02) }, { y: H, pts: G.transformPoly(crownPts, 1.02, 1.02) }], false, false);
        ctx.addRoofFeatures({ w: cw * 0.82, d: cd * 0.82, yTop: H, helipad: true });
      },
    },

    // 08. Shenzhen Ping An Finance Center style Chevron Mega-Buttress Tower
    {
      id: 'cbd_08_pingan_chevron',
      nameZh: '八角折棱金融巨塔',
      refZh: '参考：深圳平安金融中心',
      category: 'supertall',
      baseW: 26, baseD: 26, baseH: 76,
      tags: ['八柱石钢巨型角柱', '收尖菱形冠顶', '超高层商务'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.6, Math.max(4.0, H * 0.09)), chamfer: 0.20, stoneHex: S.graniteLight, glassHex: S.glassSky });
        const crownH = Math.min(15, Math.max(7, H * 0.19));
        const shaftH = Math.max(14, H - ph - crownH);

        const r0 = G.polyChamferRect(W * 0.84, D * 0.78, 0.22);
        const r1 = G.polyChamferRect(W * 0.60, D * 0.56, 0.22);
        ctx.loft('shaft', 'glass', S.glassBlue, [{ y: ph, pts: r0 }, { y: ph + shaftH, pts: r1 }], true, false);

        const steps = ctx.lod === 0 ? 4 : 2;
        const bRings = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const sc = 1.0 - t * 0.28;
          bRings.push({ y: ph + t * shaftH, pts: G.polyChamferRect(W * 0.87 * sc, D * 0.81 * sc, 0.22) });
        }
        addLoftRibs(ctx, bRings, [0, 1, 2, 3, 4, 5, 6, 7], S.silverBright, 'metal_bright', 0.74);

        const nBands = ctx.lod === 0 ? 6 : ctx.lod === 1 ? 3 : 2;
        for (let b = 1; b <= nBands; b++) {
          const t = b / (nBands + 0.5);
          const sc = 1.0 - t * 0.28;
          const pts = G.polyChamferRect(W * 0.86 * sc, D * 0.80 * sc, 0.22);
          ctx.loft('spandrels', 'metal_frame', S.steelMid, [{ y: ph + t * shaftH, pts }, { y: ph + t * shaftH + 0.70, pts }], false, false);
        }

        const cBot = ph + shaftH;
        ctx.loft('crown', 'metal_bright', S.silverBright, [
          { y: cBot, pts: G.polyChamferRect(W * 0.62, D * 0.58, 0.22) },
          { y: cBot + crownH * 0.65, pts: G.polyChamferRect(W * 0.32, D * 0.30, 0.22) },
          { y: H, pts: G.polyChamferRect(W * 0.08, D * 0.08, 0.22) },
        ], true, false);
        ctx.loft('neon', 'neon', S.neonCyan, [
          { y: cBot + crownH * 0.60, pts: G.polyChamferRect(W * 0.35, D * 0.33, 0.22) },
          { y: cBot + crownH * 0.66, pts: G.polyChamferRect(W * 0.33, D * 0.31, 0.22) },
        ], false, false);
        ctx.box('beacon', 'neon', S.beaconRed, 0.45, 0.45, 0.45, 0, H + 0.25, 0);
      },
    },

    // ==================== FAMILY 2: 斜网参数 Diagrid & Parametric Organic (7) ====================

    // 09. The Gherkin (30 St Mary Axe) style Aerodynamic Diagrid Dome
    {
      id: 'cbd_09_gherkin_dome',
      nameZh: '子弹头斜网格穹塔',
      refZh: '参考：伦敦小黄瓜 (30 St Mary Axe)',
      category: 'diagrid',
      baseW: 24, baseD: 24, baseH: 56,
      tags: ['空气动力流线', '螺旋斜交钢网', '穹顶天窗'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ w: W * 0.82, d: D * 0.82, h: Math.min(5.6, Math.max(3.8, H * 0.10)), glassHex: S.glassSky, colonnade: true });
        const bodyH = Math.max(14, H - ph);
        const segs = ctx.segs(18, 10, 6);
        const levels = ctx.lod === 0 ? 10 : ctx.lod === 1 ? 6 : 4;
        const rings = [];

        for (let i = 0; i <= levels; i++) {
          const t = i / levels;
          let rScale;
          if (t < 0.42) rScale = 0.72 + 0.28 * Math.sin((t / 0.42) * Math.PI * 0.5);
          else rScale = Math.max(0.10, Math.cos(((t - 0.42) / 0.58) * Math.PI * 0.47));
          rings.push({ y: ph + t * bodyH, pts: G.polyEllipse(W * 0.44 * rScale, D * 0.44 * rScale, segs) });
        }
        ctx.loft('shaft', 'glass', S.glassSlate, rings, true, false);

        for (const dir of [-1, 1]) {
          for (let start = 0; start < segs; start += 2) {
            for (let r = 0; r < levels; r++) {
              const p0 = rings[r].pts[(start + dir * r + segs * 4) % segs];
              const p1 = rings[r + 1].pts[(start + dir * (r + 1) + segs * 4) % segs];
              const dy = rings[r + 1].y - rings[r].y;
              const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
              ctx.box('diagrid', 'metal_bright', S.silverBright, 0.34, Math.hypot(dx, dy, dz), 0.34,
                (p0[0] + p1[0]) * 0.505, (rings[r].y + rings[r + 1].y) * 0.5, (p0[1] + p1[1]) * 0.505,
                Math.atan2(dx, dz), Math.atan2(Math.hypot(dx, dz), dy), 0, false);
            }
          }
        }
        const topR = Math.min(W, D) * 0.13;
        ctx.cyl('crown', 'glass_clear', S.glassSkyLobby, topR * 0.2, topR, 2.8, 12, 0, H - 0.8, 0);
        ctx.box('beacon', 'neon', S.neonWhite, 0.44, 0.44, 0.44, 0, H + 0.7, 0);
      },
    },

    // 10. Hearst Tower (NYC) style Heritage Podium + Triangular Diagrid
    {
      id: 'cbd_10_hearst_diagrid',
      nameZh: '历史基座斜交三角塔',
      refZh: '参考：纽约赫斯特大厦 (Hearst Tower)',
      category: 'diagrid',
      baseW: 24, baseD: 22, baseH: 54,
      tags: ['古典石材裙楼', '三角形钢构斜网', '折角退进'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = Math.min(10.5, Math.max(5.5, H * 0.19));
        ctx.box('plaza', 'stone', S.graniteLight, W * 0.99, 0.48, D * 0.99, 0, 0.24, 0, 0, 0, 0, true);
        ctx.box('podium', 'stone', S.limestone, W * 0.94, ph - 0.48, D * 0.94, 0, 0.48 + (ph - 0.48) * 0.5, 0, 0, 0, 0, true);
        ctx.box('podium', 'glass', S.glassSlate, W * 0.82, ph * 0.62, D * 0.955, 0, ph * 0.54, 0, 0, 0, 0, true);
        ctx.box('podium', 'glass', S.glassSlate, W * 0.955, ph * 0.62, D * 0.82, 0, ph * 0.54, 0, 0, 0, 0, true);
        ctx.box('podium', 'stone', S.graniteWarm, W * 0.98, 0.65, D * 0.98, 0, ph, 0, 0, 0, 0, true);
        ctx.addFacadeGrid({ w: W * 0.94, d: D * 0.94, y0: 1.0, y1: ph - 0.8, floorH: 3.4, spandrelHex: S.limestone, spandrelMat: 'stone', finHex: S.graniteWarm, finMat: 'stone', bayStep: 3.0, withSpandrels: false });

        const transH = 2.6;
        ctx.addSkyLobby(W * 0.84, D * 0.84, ph, transH, 0, 0, S.neonWhite);

        const shaftY0 = ph + transH;
        const shaftH = Math.max(12, H - shaftY0 - 1.6);
        const tw = W * 0.82, td = D * 0.82;
        ctx.box('shaft', 'glass', S.glassBlue, tw, shaftH, td, 0, shaftY0 + shaftH * 0.5, 0, 0, 0, 0, true);
        ctx.addRectDiagrid(tw, td, shaftY0, shaftY0 + shaftH, 0, 0, S.silverBright, 'metal_bright');
        ctx.addFacadeGrid({ w: tw, d: td, y0: shaftY0, y1: shaftY0 + shaftH, floorH: 6.5, spandrelHex: S.silver, withFins: false });
        ctx.addRoofFeatures({ w: tw, d: td, yTop: shaftY0 + shaftH, parapetHex: S.silverBright, neonRing: true, neonHex: S.neonWhite });
      },
    },

    // 11. Canton Tower / West Tower style Hyperboloid Waist
    {
      id: 'cbd_11_waist_hyperboloid',
      nameZh: '双曲收腰斜网观光塔',
      refZh: '参考：广州塔 / 西塔双曲结构',
      category: 'diagrid',
      baseW: 24, baseD: 22, baseH: 68,
      tags: ['椭圆双曲收腰', '镂空斜交网壳', '观光环廊'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.0, Math.max(3.8, H * 0.09)), chamfer: 0.26, glassHex: S.glassAqua });
        const mastH = Math.min(14, Math.max(6, H * 0.20));
        const bodyH = Math.max(14, H - ph - mastH);
        const segs = ctx.segs(16, 10, 6);
        const levels = ctx.lod === 0 ? 9 : ctx.lod === 1 ? 5 : 3;
        const rBase = Math.min(W, D) * 0.40;
        const rings = [];
        for (let i = 0; i <= levels; i++) {
          const t = i / levels;
          const waist = 0.54 + 0.46 * Math.pow((t - 0.58) / 0.58, 2);
          const sc = Math.min(1.0, waist);
          rings.push({ y: ph + t * bodyH, pts: G.polyEllipse(rBase * sc, rBase * sc * 0.90, segs, t * 0.72) });
        }
        ctx.loft('shaft', 'glass', S.glassAqua, rings, true, false);
        for (const dir of [-1, 1]) {
          for (let s = 0; s < segs; s += 2) {
            for (let r = 0; r < levels; r++) {
              const p0 = rings[r].pts[(s + dir * r + segs * 4) % segs];
              const p1 = rings[r + 1].pts[(s + dir * (r + 1) + segs * 4) % segs];
              const dx = p1[0] - p0[0], dy = rings[r + 1].y - rings[r].y, dz = p1[1] - p0[1];
              ctx.box('diagrid', 'metal_bright', S.silverBright, 0.34, Math.hypot(dx, dy, dz), 0.34,
                (p0[0] + p1[0]) * 0.505, (rings[r].y + rings[r + 1].y) * 0.5, (p0[1] + p1[1]) * 0.505,
                Math.atan2(dx, dz), Math.atan2(Math.hypot(dx, dz), dy), 0, false);
            }
          }
        }
        const topY = ph + bodyH;
        const oR = Math.min(W, D) * 0.30;
        ctx.cyl('crown', 'glass_clear', S.glassSkyLobby, oR, oR * 0.92, 2.8, 16, 0, topY + 1.4, 0);
        ctx.cyl('neon', 'neon', S.neonMagenta, oR * 1.03, oR * 1.03, 0.45, 16, 0, topY + 2.8, 0);
        ctx.addRoofFeatures({ w: oR * 1.5, d: oR * 1.5, yTop: topY + 2.8, spire: true, spireH: Math.max(5, mastH - 2.8) });
      },
    },

    // 12. Tokyo Mode Gakuen Cocoon Tower style Elliptical Webbing Shell
    {
      id: 'cbd_12_cocoon_ellipse',
      nameZh: '蚕茧编织椭圆塔',
      refZh: '参考：东京模式学园蚕茧大厦',
      category: 'diagrid',
      baseW: 24, baseD: 24, baseH: 58,
      tags: ['三瓣蚕茧曲面', '白色交叉网纹', '斜切芽冠'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(5.6, Math.max(3.8, H * 0.10)), glassHex: S.glassGlacier });
        const bodyH = Math.max(14, H - ph);
        const segs = ctx.segs(15, 9, 6);
        const levels = ctx.lod === 0 ? 9 : ctx.lod === 1 ? 5 : 3;
        const rMax = Math.min(W, D) * 0.37; // 0.37 * 1.02 * 1.16 = 0.438 <= 0.50!
        const rings = [];
        for (let i = 0; i <= levels; i++) {
          const t = i / levels;
          const bulge = 0.76 + 0.24 * Math.sin(t * Math.PI);
          rings.push({ y: ph + t * bodyH, pts: G.polyRoundedTri(rMax * bulge, rMax * bulge, Math.max(2, Math.round(segs / 3))) });
        }
        ctx.loft('shaft', 'glass', S.glassSky, rings, true, false);

        const nPts = rings[0].pts.length;
        const stride = ctx.lod === 0 ? 2 : 3;
        for (const dir of [-1, 1]) {
          for (let s = 0; s < nPts; s += stride) {
            for (let r = 0; r < levels; r++) {
              const p0 = rings[r].pts[(s + dir * r + nPts * 4) % nPts];
              const p1 = rings[r + 1].pts[(s + dir * (r + 1) + nPts * 4) % nPts];
              const dx = p1[0] - p0[0], dy = rings[r + 1].y - rings[r].y, dz = p1[1] - p0[1];
              ctx.box('diagrid', 'stone', S.plasterWhite, 0.38, Math.hypot(dx, dy, dz), 0.38,
                (p0[0] + p1[0]) * 0.51, (rings[r].y + rings[r + 1].y) * 0.5, (p0[1] + p1[1]) * 0.51,
                Math.atan2(dx, dz), Math.atan2(Math.hypot(dx, dz), dy), 0, false);
            }
          }
        }
        ctx.cyl('crown', 'metal_bright', S.whiteMetal, Math.min(W, D) * 0.14, Math.min(W, D) * 0.28, 3.2, 12, 0, H - 0.2, 0);
        ctx.cyl('neon', 'neon', S.neonCyan, Math.min(W, D) * 0.29, Math.min(W, D) * 0.29, 0.45, 12, 0, H - 1.8, 0);
        ctx.addRoofFeatures({ w: W * 0.42, d: D * 0.42, yTop: H + 1.2, masts: 1 });
      },
    },

    // 13. Cayan Tower / Turning Torso style 90-deg Twisted Prism (strictly inscribed inside min(W,D)!)
    {
      id: 'cbd_13_cayan_helix',
      nameZh: '90°扭转棱柱大厦',
      refZh: '参考：迪拜卡延塔 / 马尔默旋转中心',
      category: 'diagrid',
      baseW: 24, baseD: 24, baseH: 62,
      tags: ['90度平滑扭转', '螺旋金属飘带', '斜顶冠檐'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.0, Math.max(3.8, H * 0.10)), glassHex: S.glassChampagne });
        const shaftH = Math.max(14, H - ph - 2.6);
        const levels = ctx.lod === 0 ? 12 : ctx.lod === 1 ? 6 : 4;
        // Inscribed strictly inside min(W,D) so even 45-deg twist + W!=D NEVER exceeds lot boundary!
        const sq = Math.min(W, D) * 0.66;
        const baseRect = G.polyChamferRect(sq, sq * 0.84, 0.12);
        const rings = [];
        for (let i = 0; i <= levels; i++) {
          const t = i / levels;
          rings.push({ y: ph + t * shaftH, pts: G.transformPoly(baseRect, 1.0 - t * 0.08, 1.0 - t * 0.08, t * Math.PI * 0.5) });
        }
        ctx.loft('shaft', 'glass', S.glassChampagne, rings, true, false);
        addLoftRibs(ctx, rings, [0, 2, 4, 6], S.champagne, 'metal_bronze', 0.48);

        const step = ctx.lod === 0 ? 1 : 2;
        for (let i = step; i < levels; i += step) {
          const r = rings[i];
          const outPts = G.transformPoly(r.pts, 1.035, 1.035);
          ctx.loft('spandrels', 'metal_bright', S.silverBright, [{ y: r.y, pts: outPts }, { y: r.y + 0.42, pts: outPts }], true, false);
        }
        const topRing = rings[levels];
        ctx.loft('crown', 'metal_bronze', S.champagne, [
          { y: ph + shaftH, pts: G.transformPoly(topRing.pts, 1.02, 1.02) },
          { y: H, pts: G.transformPoly(topRing.pts, 0.90, 0.90) },
        ], true, false);
        ctx.addRoofFeatures({ w: sq * 0.82, d: sq * 0.82, yTop: H, helipad: true });
      },
    },

    // 14. Sail Fin Waterfront Tower (strictly inside W x D including upper helipad!)
    {
      id: 'cbd_14_sail_fin',
      nameZh: '海湾风帆流线塔',
      refZh: '参考：帆船酒店 / 滨海风帆地标',
      category: 'diagrid',
      baseW: 26, baseD: 26, baseH: 66,
      tags: ['曲面风帆轮廓', '白色外骨骼脊柱', '内嵌悬挑停机坪'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.0, Math.max(3.8, H * 0.09)), glassHex: S.glassAqua, stoneHex: S.plasterWhite });
        const spireH = Math.min(12, Math.max(5.5, H * 0.17));
        const bodyH = Math.max(14, H - ph - spireH);
        const levels = ctx.lod === 0 ? 9 : ctx.lod === 1 ? 5 : 3;

        const rings = [];
        for (let i = 0; i <= levels; i++) {
          const t = i / levels;
          const sailBulge = 0.42 + 0.58 * Math.sin(Math.pow(t, 0.8) * Math.PI * 0.86 + 0.2);
          const halfW = W * 0.40 * (1.0 - t * 0.42);
          const backZ = -D * 0.40 * (1.0 - t * 0.12);
          const frontZ = D * 0.28 * sailBulge;
          const midZ = (backZ + frontZ) * 0.5;
          rings.push({
            y: ph + t * bodyH,
            pts: [
              [-halfW, backZ],
              [halfW, backZ],
              [halfW * 0.68, midZ],
              [0, frontZ],
              [-halfW * 0.68, midZ],
            ],
          });
        }
        ctx.loft('shaft', 'glass', S.glassSky, rings, true, false);
        addLoftRibs(ctx, rings, [0, 1, 3], S.whiteMetal, 'metal_bright', 0.56);

        const nBands = ctx.lod === 0 ? 7 : ctx.lod === 1 ? 4 : 2;
        for (let b = 1; b <= nBands; b++) {
          const r = rings[Math.min(levels - 1, Math.floor((b / (nBands + 0.5)) * levels))];
          const outPts = G.transformPoly(r.pts, 1.025, 1.025);
          ctx.loft('spandrels', 'stone', S.plasterWhite, [{ y: r.y, pts: outPts }, { y: r.y + 0.42, pts: outPts }], false, false);
        }

        // Cantilevered upper sky-helipad strictly inside +D * 0.46 even at 50% footprint!
        const heliY = ph + bodyH * 0.78;
        const heliR = Math.min(3.4, Math.min(W, D) * 0.15);
        const heliZ = Math.min(D * 0.46 - heliR * 1.12, D * 0.22);
        ctx.box('crown', 'metal_bright', S.whiteMetal, 1.6, 0.85, Math.max(1.6, heliZ * 0.9), 0, heliY - 0.45, heliZ * 0.55);
        ctx.addRoofFeatures({ w: heliR * 2.6, d: heliR * 2.6, yTop: heliY - 0.35, ox: 0, oz: heliZ, helipad: true });
        ctx.addRoofFeatures({ w: W * 0.34, d: D * 0.30, yTop: ph + bodyH, oz: -D * 0.16, spire: true, spireH });
      },
    },

    // 15. Aqua Tower (Chicago) style Undulating Wave Balconies (strictly inside W x D!)
    {
      id: 'cbd_15_wave_undulate',
      nameZh: '波浪立面参数化塔',
      refZh: '参考：芝加哥水景大厦 (Aqua Tower)',
      category: 'diagrid',
      baseW: 26, baseD: 20, baseH: 54,
      tags: ['波浪混凝土挑板', '流动态立面', '通透绿蓝幕墙'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.0, Math.max(3.8, H * 0.11)), stoneHex: S.concreteLight, glassHex: S.glassAqua });
        const shaftH = Math.max(13, H - ph - 1.5);
        const tw = W * 0.72, td = D * 0.66;
        ctx.box('shaft', 'glass', S.glassAqua, tw, shaftH, td, 0, ph + shaftH * 0.5, 0, 0, 0, 0, true);

        const floors0 = Math.max(7, Math.round(shaftH / 3.0));
        const stride = ctx.lod === 0 ? 1 : ctx.lod === 1 ? 2 : 3;
        const slabH = ctx.lod === 0 ? 0.30 : ctx.lod === 1 ? 0.46 : 0.68;
        for (let f = 0; f <= floors0; f += stride) {
          const t = f / floors0;
          const fy = ph + t * shaftH;
          const sw = Math.min(W * 0.92, tw * (1.0 + 0.14 * Math.sin(t * Math.PI * 3.5)) + 0.8);
          const sd = Math.min(D * 0.90, td * (1.0 + 0.18 * Math.cos(t * Math.PI * 4.0 + 0.8)) + 0.8);
          const maxShiftX = Math.max(0, (W * 0.96 - sw) * 0.5);
          const maxShiftZ = Math.max(0, (D * 0.96 - sd) * 0.5);
          const shiftX = Math.sin(t * Math.PI * 2.5) * maxShiftX;
          const shiftZ = Math.cos(t * Math.PI * 3.0) * maxShiftZ;
          ctx.box('terrace', 'stone', S.plasterWhite, sw, slabH, sd, shiftX, fy, shiftZ, 0, 0, 0, true);
        }
        ctx.addRoofFeatures({ w: tw, d: td, yTop: ph + shaftH, garden: true, parapetHex: S.plasterWhite });
      },
    },

    // ==================== FAMILY 3: 双塔连廊 Twin Towers, Skybridges & Portals (6) ====================

    // 16. Petronas Twin Towers style Skybridge Duo
    {
      id: 'cbd_16_twin_skybridge',
      nameZh: '双子星云桥摩天楼',
      refZh: '参考：吉隆坡双子塔 (Petronas Towers)',
      category: 'twin',
      baseW: 36, baseD: 22, baseH: 72,
      tags: ['双子星对称塔', '双层斜撑云桥', '八瓣几何平面'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.4, Math.max(4.0, H * 0.09)), glassHex: S.glassGlacier, stoneHex: S.graniteLight });
        const spireH = Math.min(14, Math.max(6.5, H * 0.19));
        const bodyH = Math.max(14, H - ph - spireH);
        const towerR = Math.min(W * 0.185, D * 0.36);
        const gapX = W * 0.24; // gapX + towerR * 1.1 <= 0.444 * W!
        const segs = ctx.segs(16, 10, 8);
        const tierCount = 3;

        for (const sx of [-1, 1]) {
          const ox = sx * gapX;
          for (let t = 0; t < tierCount; t++) {
            const y0 = ph + (t / tierCount) * bodyH;
            const y1 = ph + ((t + 1) / tierCount) * bodyH;
            const sc = 1.0 - t * 0.16;
            const pts = G.polyScallopedOct(towerR * sc, towerR * sc, segs);
            const ptsOff = pts.map(([px, pz]) => [px + ox, pz]);
            ctx.loft('shaft', 'glass', S.glassGlacier, [{ y: y0, pts: ptsOff }, { y: y1, pts: ptsOff }], true, false);
            const rim = pts.map(([px, pz]) => [px * 1.04 + ox, pz * 1.04]);
            ctx.loft('spandrels', 'metal_bright', S.silverBright, [{ y: y1 - 0.48, pts: rim }, { y: y1, pts: rim }], true, false);
          }
          const nRings = ctx.lod === 0 ? 6 : ctx.lod === 1 ? 3 : 2;
          for (let k = 1; k < nRings; k++) {
            const ry = ph + (k / nRings) * bodyH * 0.65;
            ctx.cyl('spandrels', 'metal_bright', S.silver, towerR * 1.03, towerR * 1.03, 0.36, 12, ox, ry, 0);
          }
          const topY = ph + bodyH;
          ctx.cyl('crown', 'metal_bright', S.silverBright, towerR * 0.14, towerR * 0.64, spireH * 0.46, 12, ox, topY + spireH * 0.23, 0);
          ctx.addRoofFeatures({ w: towerR * 1.1, d: towerR * 1.1, yTop: topY + spireH * 0.45, ox, spire: true, spireH: spireH * 0.56 });
        }

        const brY = ph + bodyH * 0.46;
        const brSpan = gapX * 2 - towerR * 1.05;
        ctx.box('skybridge', 'glass_clear', S.glassSkyLobby, brSpan, 3.2, towerR * 0.52, 0, brY, 0);
        ctx.box('skybridge', 'metal_bright', S.silverBright, brSpan, 0.44, towerR * 0.58, 0, brY + 1.65, 0);
        ctx.box('skybridge', 'metal_bright', S.silverBright, brSpan, 0.44, towerR * 0.58, 0, brY - 1.65, 0);
        ctx.box('neon', 'neon', S.neonCyan, brSpan * 0.94, 0.28, towerR * 0.60, 0, brY, 0);
        const strutLen = Math.hypot(brSpan * 0.46, bodyH * 0.16);
        const strutAng = Math.atan2(brSpan * 0.46, bodyH * 0.16);
        for (const sx of [-1, 1]) {
          ctx.box('skybridge', 'metal_bright', S.silverBright, 0.48, strutLen, 0.48, sx * brSpan * 0.23, brY - bodyH * 0.085, 0, 0, 0, sx * strutAng, false);
        }
      },
    },

    // 17. Gate Arch Portal Tower (Grande Arche / Gate of the Orient)
    {
      id: 'cbd_17_gate_arch',
      nameZh: '凯旋巨门连体塔',
      refZh: '参考：巴黎新凯旋门 / 东方之门',
      category: 'twin',
      baseW: 36, baseD: 20, baseH: 58,
      tags: ['纪念碑式巨门', '双腿连体拱顶', '城市轴线地标'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(5.5, Math.max(3.6, H * 0.09)), stoneHex: S.graniteLight, glassHex: S.glassSky });
        const bridgeH = Math.max(7.5, (H - ph) * 0.25);
        const legH = Math.max(12, H - ph - bridgeH);
        const legW = W * 0.27;
        const legX = W * 0.45 - legW * 0.5;

        for (const sx of [-1, 1]) {
          const ox = sx * legX;
          ctx.box('shaft', 'glass', S.glassBlue, legW, legH, D * 0.78, ox, ph + legH * 0.5, 0, 0, 0, 0, true);
          ctx.addFacadeGrid({ w: legW, d: D * 0.78, y0: ph, y1: ph + legH, ox, floorH: 3.4, spandrelHex: S.silver, finHex: S.titanium, bayStep: 3.0 });
        }
        const topY = ph + legH;
        ctx.box('skybridge', 'glass', S.glassSky, W * 0.90, bridgeH, D * 0.80, 0, topY + bridgeH * 0.5, 0);
        ctx.addFacadeGrid({ w: W * 0.90, d: D * 0.80, y0: topY, y1: H, floorH: 3.4, spandrelHex: S.silverBright, finHex: S.silver, bayStep: 3.2 });
        const innerW = W * 0.90 - legW * 2;
        ctx.box('crown', 'metal_bright', S.silverBright, innerW + 1.8, 1.1, D * 0.84, 0, topY + 0.25, 0);
        ctx.box('neon', 'neon', S.neonAmber, innerW * 0.94, 0.45, D * 0.86, 0, topY - 0.18, 0);
        ctx.addRoofFeatures({ w: W * 0.86, d: D * 0.76, yTop: H, helipad: true, parapetHex: S.silverBright });
      },
    },

    // 18. One Za'abeel style Asymmetric Cantilevered Sky-Link (100% INSIDE W x D lot envelope!)
    {
      id: 'cbd_18_asymmetric_link',
      nameZh: '悬臂天桥不对称双塔',
      refZh: '参考：迪拜 One Za’abeel',
      category: 'twin',
      baseW: 40, baseD: 20, baseH: 62,
      tags: ['内嵌悬臂天桥', '高低双塔组合', '无柱观景廊'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(5.8, Math.max(3.8, H * 0.09)), glassHex: S.glassGlacier });
        const h1 = Math.max(14, H - ph);
        const h2 = Math.max(11, h1 * 0.74);
        // Tuck both towers left-of-center so dramatic cantilevered Sky-Link ends cleanly at +0.47 * W!
        const w1 = W * 0.24, w2 = W * 0.22;
        const x1 = -W * 0.30, x2 = W * 0.06;

        ctx.box('shaft', 'glass', S.glassGlacier, w1, h1, D * 0.76, x1, ph + h1 * 0.5, 0, 0, 0, 0, true);
        ctx.addFacadeGrid({ w: w1, d: D * 0.76, y0: ph, y1: ph + h1, ox: x1, floorH: 3.4, spandrelHex: S.silverBright, finHex: S.steelMid, bayStep: 2.6 });
        ctx.box('shaft', 'glass', S.glassSky, w2, h2, D * 0.72, x2, ph + h2 * 0.5, 0, 0, 0, 0, true);
        ctx.addFacadeGrid({ w: w2, d: D * 0.72, y0: ph, y1: ph + h2, ox: x2, floorH: 3.4, spandrelHex: S.silverBright, finHex: S.steelMid, bayStep: 2.6 });

        // Dramatic horizontal sky-concourse cantilevered past tower 2 over open right plaza, strictly <= +0.48 * W!
        const linkY = ph + h2 * 0.58;
        const linkH = Math.min(6.2, Math.max(3.8, H * 0.09));
        const linkX0 = -W * 0.44, linkX1 = W * 0.47;
        const linkW = linkX1 - linkX0;
        const linkCx = (linkX0 + linkX1) * 0.5;
        ctx.box('skybridge', 'glass_clear', S.glassSkyLobby, linkW, linkH, D * 0.54, linkCx, linkY, 0);
        ctx.addRectDiagrid(linkW, D * 0.54, linkY - linkH * 0.5, linkY + linkH * 0.5, linkCx, 0, S.silverBright, 'metal_bright');
        ctx.box('neon', 'neon', S.neonCyan, linkW * 0.98, 0.36, D * 0.58, linkCx, linkY - linkH * 0.5, 0);

        ctx.addRoofFeatures({ w: w1, d: D * 0.76, yTop: H, ox: x1, helipad: true });
        ctx.addRoofFeatures({ w: w2, d: D * 0.72, yTop: ph + h2, ox: x2, garden: true });
      },
    },

    // 19. Marina Bay Sands style Trio SkyPark Ark (100% INSIDE W x D lot envelope!)
    {
      id: 'cbd_19_trio_skypark',
      nameZh: '三塔空中花园方舟',
      refZh: '参考：新加坡滨海湾金沙',
      category: 'twin',
      baseW: 44, baseD: 20, baseH: 52,
      tags: ['三联斜立板塔', '游轮空中花园', '屋顶无边泳池'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(5.6, Math.max(3.8, H * 0.10)), stoneHex: S.graniteLight, glassHex: S.glassSky });
        const deckH = 2.6;
        const towerH = Math.max(13, H - ph - deckH);
        const tw = W * 0.175;
        const td = D * 0.68;

        // 3 leaning towers shifted slightly left so dramatic boat bow cantilevers boldly to +0.48 * W (inside lot!)
        for (const tx of [-W * 0.32, -W * 0.06, W * 0.20]) {
          const r0 = G.polyRect(tw, td, tx, 0);
          const r1 = G.polyRect(tw * 0.88, td * 0.66, tx, 0);
          ctx.loft('shaft', 'glass', S.glassBlue, [{ y: ph, pts: r0 }, { y: ph + towerH, pts: r1 }], true, false);
          ctx.addFacadeGrid({ w: tw * 0.92, d: td * 0.74, y0: ph, y1: ph + towerH, ox: tx, floorH: 3.4, spandrelHex: S.silverBright, finHex: S.silver, bayStep: 2.5, withFins: true });
          ctx.box('mullions', 'metal_bright', S.silverBright, 0.45, towerH, 0.45, tx - tw * 0.44, ph + towerH * 0.5, 0, 0, 0, 0, true);
          ctx.box('mullions', 'metal_bright', S.silverBright, 0.45, towerH, 0.45, tx + tw * 0.44, ph + towerH * 0.5, 0, 0, 0, 0, true);
        }

        const deckY = ph + towerH;
        const arkPts = [
          [-W * 0.46, -D * 0.36],
          [W * 0.32, -D * 0.34],
          [W * 0.48, 0], // bold cantilevered observation bow strictly inside +0.48 * W!
          [W * 0.32, D * 0.34],
          [-W * 0.46, D * 0.36],
        ];
        ctx.loft('skybridge', 'metal_bright', S.silverBright, [
          { y: deckY, pts: G.transformPoly(arkPts, 0.94, 0.88) },
          { y: deckY + deckH, pts: arkPts },
        ], true, true);
        ctx.box('crown', 'glass_clear', S.waterPool, W * 0.44, 0.32, D * 0.22, -W * 0.08, deckY + deckH + 0.16, D * 0.12);
        ctx.box('foliage', 'foliage', S.foliageLush, W * 0.42, 0.55, D * 0.20, -W * 0.06, deckY + deckH + 0.30, -D * 0.12);
        if (ctx.lod < 2) {
          for (let i = -3; i <= 2; i++) {
            ctx.cyl('foliage', 'foliage', S.foliageBright, 0.95, 0.45, 1.8, 7, i * (W * 0.11), deckY + deckH + 1.2, -D * 0.12);
          }
        }
        ctx.loft('neon', 'neon', S.neonCyan, [{ y: deckY + deckH - 0.36, pts: G.transformPoly(arkPts, 1.01, 1.01) }, { y: deckY + deckH, pts: G.transformPoly(arkPts, 1.01, 1.01) }], false, false);
      },
    },

    // 20. Deutsche Bank Frankfurt Twin Monolith
    {
      id: 'cbd_20_twin_monolith',
      nameZh: '双峰极简金融双塔',
      refZh: '参考：法兰克福德意志银行双塔',
      category: 'twin',
      baseW: 34, baseD: 20, baseH: 56,
      tags: ['对称镜面双塔', '共享玻璃裙楼', '对向斜切屋顶'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.2, Math.max(4.0, H * 0.11)), glassHex: S.glassSkyLobby });
        const tw = W * 0.36, td = D * 0.76;
        const gap = W * 0.24;
        const hA = Math.max(14, H - ph);
        const hB = Math.max(12, hA * 0.88);

        for (const [ox, th, slopeDir] of [[-gap, hA, 1], [gap, hB, -1]]) {
          const slopeH = Math.min(6.8, th * 0.14);
          const rectH = th - slopeH;
          ctx.box('shaft', 'glass', S.glassGlacier, tw, rectH, td, ox, ph + rectH * 0.5, 0, 0, 0, 0, true);
          ctx.addFacadeGrid({ w: tw, d: td, y0: ph, y1: ph + rectH, ox, floorH: 3.4, spandrelHex: S.silverBright, finHex: S.steelMid, bayStep: 2.6, cornerColumns: true });
          const y0 = ph + rectH;
          const pts0 = G.polyRect(tw, td, ox, 0);
          const topX = ox + slopeDir * tw * 0.32;
          const ridgePts = G.polyRect(tw * 0.32, td * 0.92, topX, 0);
          ctx.loft('crown', 'glass_clear', S.glassSky, [{ y: y0, pts: pts0 }, { y: y0 + slopeH, pts: ridgePts }], true, false);
          ctx.box('neon', 'neon', S.neonCyan, 0.45, 0.45, td * 0.90, topX, y0 + slopeH + 0.22, 0);
        }
        ctx.box('skybridge', 'glass_clear', S.glassSkyLobby, gap * 2 - tw, 3.8, td * 0.50, 0, ph + hB * 0.36, 0);
        ctx.addRoofFeatures({ w: tw * 0.34, d: td * 0.75, yTop: H, ox: -gap + tw * 0.32, masts: 1 });
      },
    },

    // 21. Tencent Binhai HQ style Multi-Bridge Tech Duo
    {
      id: 'cbd_21_stacked_bridge_hq',
      nameZh: '叠层错位连廊总部',
      refZh: '参考：深圳腾讯滨海大厦',
      category: 'twin',
      baseW: 38, baseD: 22, baseH: 58,
      tags: ['三层立体连廊', '高低错位双塔', '科技生态总部'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(5.8, Math.max(3.8, H * 0.10)), glassHex: S.glassSky });
        const h1 = Math.max(14, H - ph);
        const h2 = Math.max(11, h1 * 0.78);
        const w1 = W * 0.28, w2 = W * 0.26;
        const x1 = -W * 0.27, x2 = W * 0.27;

        ctx.box('shaft', 'glass', S.glassBlue, w1, h1, D * 0.76, x1, ph + h1 * 0.5, 0, 0, 0, 0, true);
        ctx.addFacadeGrid({ w: w1, d: D * 0.76, y0: ph, y1: ph + h1, ox: x1, floorH: 3.4, spandrelHex: S.silverBright, finHex: S.steelCharcoal, bayStep: 2.6 });
        ctx.box('shaft', 'glass', S.glassSky, w2, h2, D * 0.72, x2, ph + h2 * 0.5, 0, 0, 0, 0, true);
        ctx.addFacadeGrid({ w: w2, d: D * 0.72, y0: ph, y1: ph + h2, ox: x2, floorH: 3.4, spandrelHex: S.silverBright, finHex: S.steelCharcoal, bayStep: 2.6 });

        const brSpan = (x2 - x1) - (w1 + w2) * 0.44;
        const bridges = [
          { f: 0.22, bh: 3.4, zOff: D * 0.08, glow: S.neonCyan },
          { f: 0.54, bh: 3.8, zOff: -D * 0.06, glow: S.neonAmber },
          { f: 0.84, bh: 3.2, zOff: D * 0.05, glow: S.neonCyan },
        ];
        for (const br of bridges) {
          const by = ph + h2 * br.f;
          ctx.box('skybridge', 'glass_clear', S.glassSkyLobby, brSpan, br.bh, D * 0.44, 0, by, br.zOff);
          ctx.box('skybridge', 'metal_bright', S.silverBright, brSpan, 0.42, D * 0.48, 0, by + br.bh * 0.5, br.zOff);
          ctx.box('skybridge', 'metal_bright', S.silverBright, brSpan, 0.42, D * 0.48, 0, by - br.bh * 0.5, br.zOff);
          ctx.box('neon', 'neon', br.glow, brSpan * 0.94, 0.28, D * 0.50, 0, by - br.bh * 0.5 - 0.14, br.zOff);
        }
        ctx.addRoofFeatures({ w: w1, d: D * 0.76, yTop: H, ox: x1, helipad: true });
        ctx.addRoofFeatures({ w: w2, d: D * 0.72, yTop: ph + h2, ox: x2, garden: true });
      },
    },

    // ==================== FAMILY 4: 现代幕墙 Modern Curtain-Wall Core (4 of 8) ====================

    // 22. Upgraded Chamfered Curtain-Wall Tower (cbd_high_curtain parametric)
    {
      id: 'cbd_22_chamfer_curtain',
      nameZh: '切角八边幕墙摩天楼',
      refZh: '升级自：cbd_high_curtain 全参数化版',
      category: 'curtain',
      baseW: 24, baseD: 24, baseH: 54,
      tags: ['八角切角幕墙', '空中发光避难层', '青铜上段肋片'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.2, Math.max(4.0, H * 0.11)), chamfer: 0.22, glassHex: S.glassWarmLobby });
        const crownH = Math.min(4.0, Math.max(2.4, H * 0.075));
        const slH = Math.min(3.2, Math.max(2.2, H * 0.06));
        const usableH = Math.max(12, H - ph - crownH - slH - 5.5);
        const loH = usableH * 0.56;
        const hiH = usableH - loH;

        const loPts = G.polyChamferRect(W * 0.82, D * 0.78, 0.24);
        ctx.loft('shaft', 'glass', S.glassBlue, [{ y: ph, pts: loPts }, { y: ph + loH, pts: loPts }], true, false);
        ctx.addFacadeGrid({ w: W * 0.82, d: D * 0.78, y0: ph, y1: ph + loH, floorH: 3.4, spandrelHex: S.silver, finHex: S.steelCharcoal, bayStep: 2.5, cornerColumns: true });

        ctx.addSkyLobby(W * 0.80, D * 0.76, ph + loH, slH, 0, 0, S.neonCyan, 0.24);

        const hiY0 = ph + loH + slH;
        const hiPts = G.polyChamferRect(W * 0.70, D * 0.68, 0.24);
        ctx.loft('shaft', 'glass', S.glassSky, [{ y: hiY0, pts: hiPts }, { y: hiY0 + hiH, pts: hiPts }], true, false);
        ctx.addFacadeGrid({ w: W * 0.70, d: D * 0.68, y0: hiY0, y1: hiY0 + hiH, floorH: 3.4, spandrelHex: S.silverBright, finHex: S.bronze, finMat: 'metal_bronze', bayStep: 2.4 });

        const cY0 = hiY0 + hiH;
        ctx.loft('crown', 'metal_frame', S.steelCharcoal, [
          { y: cY0, pts: G.polyChamferRect(W * 0.72, D * 0.70, 0.24) },
          { y: cY0 + crownH, pts: G.polyChamferRect(W * 0.58, D * 0.56, 0.24) },
        ], true, false);
        ctx.loft('neon', 'neon', S.neonCyan, [
          { y: cY0 + crownH - 0.45, pts: G.polyChamferRect(W * 0.60, D * 0.58, 0.24) },
          { y: cY0 + crownH + 0.05, pts: G.polyChamferRect(W * 0.59, D * 0.57, 0.24) },
        ], false, false);
        ctx.addRoofFeatures({ w: W * 0.56, d: D * 0.54, yTop: cY0 + crownH, helipad: true, masts: 2 });
      },
    },

    // 23. 30 Hudson Yards style Angled Slice + Cantilevered Observation Deck (100% INSIDE W x D!)
    {
      id: 'cbd_23_angled_slice_edge',
      nameZh: '斜切观景刃摩天楼',
      refZh: '参考：纽约哈德逊广场30号 (The Edge)',
      category: 'curtain',
      baseW: 26, baseD: 26, baseH: 66,
      tags: ['斜切锐角冠顶', '内嵌悬挑观景台', '冷灰钢构'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.2, Math.max(4.0, H * 0.095)), glassHex: S.glassSky });
        const crownH = Math.min(12, Math.max(6, H * 0.17));
        const shaftH = Math.max(13, H - ph - crownH);
        // Set shaft cleanly in rear 62% of lot so triangular observation deck juts dramatically over front plaza inside +D*0.48!
        const tw = W * 0.78, td = D * 0.58;
        const oz = -D * 0.14;

        ctx.loft('shaft', 'glass', S.glassSlate, [
          { y: ph, pts: G.polyChamferRect(tw, td, 0.14, 0, oz) },
          { y: ph + shaftH, pts: G.polyChamferRect(tw * 0.92, td * 0.92, 0.14, 0, oz - D * 0.02) },
        ], true, false);
        ctx.addFacadeGrid({ w: tw * 0.94, d: td * 0.94, y0: ph, y1: ph + shaftH, oz: oz - D * 0.01, floorH: 3.4, spandrelHex: S.silver, finHex: S.steelCharcoal, bayStep: 2.6 });

        const edgeY = ph + shaftH * 0.80;
        const edgePts = [
          [-tw * 0.34, oz + td * 0.42],
          [tw * 0.34, oz + td * 0.42],
          [0, D * 0.47], // dramatic triangular cantilever strictly inside +0.47 * D!
        ];
        ctx.loft('skybridge', 'metal_bright', S.silverBright, [{ y: edgeY - 1.1, pts: edgePts }, { y: edgeY, pts: edgePts }], true, true);
        ctx.loft('skybridge', 'glass_clear', S.glassSkyLobby, [{ y: edgeY, pts: edgePts }, { y: edgeY + 1.4, pts: edgePts }], false, false);
        ctx.loft('neon', 'neon', S.neonCyan, [{ y: edgeY - 1.2, pts: edgePts }, { y: edgeY - 0.90, pts: edgePts }], false, false);

        const cBot = ph + shaftH;
        const cOz = oz - D * 0.02;
        const cPtsBot = G.polyRect(tw * 0.92, td * 0.92, 0, cOz);
        const cPtsTop = [
          [-tw * 0.46, cOz - td * 0.46],
          [tw * 0.46, cOz - td * 0.46],
          [tw * 0.46, cOz - td * 0.24],
          [-tw * 0.46, cOz - td * 0.24],
        ];
        ctx.loft('crown', 'glass', S.glassSky, [{ y: cBot, pts: cPtsBot }, { y: H, pts: cPtsTop }], true, false);
        ctx.box('neon', 'neon', S.neonWhite, tw * 0.92, 0.45, 0.45, 0, H + 0.18, cOz - td * 0.35);
      },
    },

    // 24. The Cheesegrater (122 Leadenhall) style Sloped Wedge Exoskeleton
    {
      id: 'cbd_24_cheesegrater_wedge',
      nameZh: '楔形斜背钢构大厦',
      refZh: '参考：伦敦利德贺大厦 (Cheesegrater)',
      category: 'curtain',
      baseW: 26, baseD: 24, baseH: 60,
      tags: ['直角楔形立面', '外露巨型斜钢撑', '后置交通核'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.4, Math.max(4.0, H * 0.10)), glassHex: S.glassSkyLobby, colonnade: true });
        const bodyH = Math.max(14, H - ph);
        const tw = W * 0.84;
        const backZ = -D * 0.36; // leaves room behind for rear service core strictly >= -D * 0.48!
        const frontZ0 = D * 0.38;
        const frontZ1 = backZ + D * 0.28;

        const r0 = [[-tw * 0.5, backZ], [tw * 0.5, backZ], [tw * 0.5, frontZ0], [-tw * 0.5, frontZ0]];
        const r1 = [[-tw * 0.5, backZ], [tw * 0.5, backZ], [tw * 0.5, frontZ1], [-tw * 0.5, frontZ1]];
        ctx.loft('shaft', 'glass', S.glassSky, [{ y: ph, pts: r0 }, { y: H, pts: r1 }], true, false);

        const tiers = ctx.lod === 0 ? 5 : ctx.lod === 1 ? 3 : 2;
        const th = bodyH / tiers;
        for (let t = 0; t < tiers; t++) {
          const f0 = t / tiers, f1 = (t + 1) / tiers;
          const y0 = ph + t * th, y1 = y0 + th;
          const zf0 = frontZ0 * (1 - f0) + frontZ1 * f0;
          const zf1 = frontZ0 * (1 - f1) + frontZ1 * f1;
          ctx.box('spandrels', 'metal_frame', S.steelCharcoal, tw + 0.4, 0.58, Math.max(1.8, zf0 - backZ) + 0.3, 0, y0 + 0.29, (backZ + zf0) * 0.5, 0, 0, 0, true);
          const dz = (zf0 + zf1) * 0.5 - backZ;
          const dLen = Math.hypot(dz, th);
          const ang = Math.atan2(dz, th);
          for (const sx of [-1, 1]) {
            ctx.box('diagrid', 'metal_bright', S.silverBright, 0.45, dLen, 0.45, sx * (tw * 0.5 + 0.22), (y0 + y1) * 0.5, (backZ + (zf0 + zf1) * 0.5) * 0.5, 0, ang, 0);
            ctx.box('diagrid', 'metal_bright', S.silverBright, 0.45, dLen, 0.45, sx * (tw * 0.5 + 0.22), (y0 + y1) * 0.5, (backZ + (zf0 + zf1) * 0.5) * 0.5, 0, -ang, 0);
          }
        }
        ctx.box('crown', 'metal_frame', S.steelMid, tw * 0.52, bodyH * 0.96, 1.8, 0, ph + bodyH * 0.48, backZ - 0.9);
        ctx.box('neon', 'roof_pad', S.helipadYellow, tw * 0.14, bodyH * 0.92, 0.36, 0, ph + bodyH * 0.48, backZ - 1.85);
        ctx.addRoofFeatures({ w: tw * 0.82, d: D * 0.24, yTop: H, oz: backZ + D * 0.14, masts: 2 });
      },
    },

    // 25. 20 Fenchurch (Walkie-Talkie) style Top-Heavy Inverted Flare — 100% INSIDE W x D!
    {
      id: 'cbd_25_walkie_flare',
      nameZh: '上阔倒梯云顶大厦',
      refZh: '参考：伦敦对讲机大厦 (20 Fenchurch)',
      category: 'curtain',
      baseW: 26, baseD: 22, baseH: 56,
      tags: ['倒梯形外扩立面', '顶层穹顶空中花园', '竖向金属格栅'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ w: W * 0.80, d: D * 0.78, h: Math.min(5.8, Math.max(3.8, H * 0.10)), glassHex: S.glassSkyLobby });
        const crownH = Math.min(8.5, Math.max(4.5, H * 0.15));
        const shaftH = Math.max(13, H - ph - crownH);
        const steps = ctx.lod === 0 ? 7 : ctx.lod === 1 ? 4 : 3;
        const rings = [];
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          // Slim base (0.64) flaring dramatically to 0.92 (strictly <= 0.96 * W/D, zero overhang past lot!)
          const sx = 0.64 + 0.28 * Math.pow(t, 1.25);
          const sz = 0.62 + 0.28 * Math.pow(t, 1.35);
          rings.push({ y: ph + t * shaftH, pts: G.polyChamferRect(W * sx, D * sz, 0.16) });
        }
        ctx.loft('shaft', 'glass', S.glassBlue, rings, true, false);
        addLoftRibs(ctx, rings, ctx.lod === 0 ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 4, 6], S.silverBright, 'metal_bright', 0.42);

        const nSp = ctx.lod === 0 ? 7 : ctx.lod === 1 ? 4 : 2;
        for (let i = 1; i <= nSp; i++) {
          const t = i / (nSp + 0.3);
          const sx = 0.64 + 0.28 * Math.pow(t, 1.25);
          const sz = 0.62 + 0.28 * Math.pow(t, 1.35);
          const pts = G.polyChamferRect(W * sx * 1.015, D * sz * 1.015, 0.16);
          ctx.loft('spandrels', 'metal_bright', S.silver, [{ y: ph + t * shaftH, pts }, { y: ph + t * shaftH + 0.38, pts }], false, false);
        }

        const cBot = ph + shaftH;
        const cw = W * 0.93, cd = D * 0.91;
        ctx.loft('crown', 'glass_clear', S.glassSkyLobby, [
          { y: cBot, pts: G.polyChamferRect(cw, cd, 0.18) },
          { y: cBot + crownH * 0.65, pts: G.polyChamferRect(cw * 0.94, cd * 0.88, 0.20) },
          { y: H, pts: G.polyChamferRect(cw * 0.70, cd * 0.56, 0.22) },
        ], true, false);
        ctx.box('foliage', 'foliage', S.foliageLush, cw * 0.72, 1.8, cd * 0.66, 0, cBot + 1.0, 0);
        ctx.box('neon', 'neon', S.neonAmber, cw * 0.96, 0.38, cd * 0.90, 0, cBot + 0.20, 0);
      },
    },
  ];

  CBD.CATALOG = (CBD.CATALOG || []).concat(CATALOG_A);
})(typeof window !== 'undefined' ? window : globalThis);
