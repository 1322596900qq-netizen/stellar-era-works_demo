/**
 * @file js/cbd_catalog_b.js
 * @description Parametric CBD Skyscraper Archetypes #26 - #50 (v1.2 Calibrated Heights & Strict WxD Lot Envelope)
 *   - Base heights calibrated to ~55% of original megatall scale (100% = 36m..76m, 50% = 18m..38m, 200% = 72m..152m)
 *   - STRICT footprint envelope: EVERY part from plaza to crown stays 100% inside [-W/2, +W/2] x [-D/2, +D/2]
 *   - cbd_38_oasia_living_mesh rebuilt with full luminous glass curtain walls + terracotta structural frame + sky verandas!
 *   - cbd_49_slanted_trapezoid DELETED and replaced with cbd_49_canary_pyramid_hq (strictly vertical Canary Wharf style!)
 */
(function (global) {
  'use strict';

  const CBD = (global.CBDLab = global.CBDLab || {});
  const G = CBD.Geom;
  const S = CBD.SWATCH;

  const CATALOG_B = [
    // ==================== FAMILY 4 (CONT.): 现代幕墙 (4) ====================

    // 26. Salesforce Tower / Tour First style Tapered Knife Blade
    {
      id: 'cbd_26_knife_blade',
      nameZh: '刀锋双曲玻璃大厦',
      refZh: '参考：旧金山 Salesforce 大厦 / 巴黎 Tour First',
      category: 'curtain',
      baseW: 24, baseD: 20, baseH: 64,
      tags: ['柔美收尖椭圆', '银白水平翼片', '顶层发光灯笼冠'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.0, Math.max(3.8, H * 0.095)), glassHex: S.glassGlacier });
        const crownH = Math.min(9.5, Math.max(4.8, H * 0.14));
        const shaftH = Math.max(14, H - ph - crownH);
        const segs = ctx.segs(20, 10, 6);
        const levels = ctx.lod === 0 ? 8 : ctx.lod === 1 ? 5 : 3;
        const rings = [];
        for (let i = 0; i <= levels; i++) {
          const t = i / levels;
          const sc = 1.0 - 0.34 * Math.pow(t, 1.55);
          rings.push({ y: ph + t * shaftH, pts: G.polyEllipse(W * 0.42 * sc, D * 0.39 * sc, segs) });
        }
        ctx.loft('shaft', 'glass', S.glassGlacier, rings, true, false);

        const nFins = ctx.lod === 0 ? Math.max(7, Math.round(shaftH / 4.8)) : ctx.lod === 1 ? 4 : 2;
        for (let i = 1; i <= nFins; i++) {
          const t = i / (nFins + 0.5);
          const sc = 1.0 - 0.34 * Math.pow(t, 1.55);
          const pts = G.polyEllipse(W * 0.44 * sc, D * 0.41 * sc, segs);
          const fy = ph + t * shaftH;
          ctx.loft('spandrels', 'metal_bright', S.whiteMetal, [{ y: fy, pts }, { y: fy + 0.38, pts }], false, false);
        }

        const cBot = ph + shaftH;
        const scBot = 0.66;
        ctx.loft('crown', 'glass_clear', S.glassSkyLobby, [
          { y: cBot, pts: G.polyEllipse(W * 0.42 * scBot, D * 0.39 * scBot, segs) },
          { y: H, pts: G.polyEllipse(W * 0.22, D * 0.20, segs) },
        ], true, false);
        ctx.loft('neon', 'neon', S.neonCyan, [
          { y: cBot + crownH * 0.45, pts: G.polyEllipse(W * 0.34, D * 0.32, segs) },
          { y: cBot + crownH * 0.65, pts: G.polyEllipse(W * 0.30, D * 0.28, segs) },
        ], false, false);
        ctx.box('beacon', 'neon', S.beaconRed, 0.44, 0.44, 0.44, 0, H + 0.25, 0);
      },
    },

    // 27. 56 Leonard / MahaNakhon style Cantilevered Jenga Blocks (strictly inside W x D!)
    {
      id: 'cbd_27_cantilever_jenga',
      nameZh: '错落悬挑积木金融塔',
      refZh: '参考：纽约56 Leonard / 曼谷像素大厦',
      category: 'curtain',
      baseW: 24, baseD: 24, baseH: 56,
      tags: ['悬挑错落体块', '空中露台阴影', '像素立面'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(5.8, Math.max(3.8, H * 0.10)), glassHex: S.glassSky });
        const bodyH = Math.max(14, H - ph - 1.5);
        const nBlocks = Math.max(5, Math.min(8, Math.round(bodyH / 6.8)));
        const bh = bodyH / nBlocks;

        // Every (|oxf| + wf*0.5 <= 0.46) -> strictly inside [-W/2, +W/2] x [-D/2, +D/2]!
        const offsets = [
          [ 0.00,  0.00, 0.80, 0.78],
          [ 0.07, -0.05, 0.76, 0.72],
          [-0.07,  0.06, 0.78, 0.74],
          [ 0.08,  0.05, 0.72, 0.76],
          [-0.08, -0.05, 0.74, 0.70],
          [ 0.05, -0.07, 0.70, 0.72],
          [-0.06,  0.05, 0.68, 0.68],
          [ 0.00,  0.00, 0.64, 0.64],
        ];
        for (let i = 0; i < nBlocks; i++) {
          const [oxf, ozf, wf, df] = offsets[i % offsets.length];
          const bw = W * wf, bd = D * df;
          const ox = W * oxf, oz = D * ozf;
          const y0 = ph + i * bh;
          ctx.box('shaft', 'glass', i % 2 === 0 ? S.glassBlue : S.glassSky, bw, bh - 0.45, bd, ox, y0 + (bh - 0.45) * 0.5, oz, 0, 0, 0, false);
          ctx.box('spandrels', 'stone', S.plasterWhite, bw + 0.42, 0.45, bd + 0.42, ox, y0 + bh - 0.22, oz, 0, 0, 0, false);
          if (ctx.lod < 2 || i % 2 === 0) {
            ctx.addFacadeGrid({ w: bw, d: bd, y0, y1: y0 + bh - 0.45, ox, oz, floorH: 3.2, spandrelHex: S.silver, finHex: S.steelCharcoal, bayStep: 3.0, withSpandrels: false });
          }
          if (i % 2 === 1) {
            const gx = Math.max(-W * 0.34, Math.min(W * 0.34, ox - oxf * W * 1.1));
            const gz = Math.max(-D * 0.34, Math.min(D * 0.34, oz - ozf * D * 1.1));
            ctx.box('foliage', 'foliage', S.foliageLush, bw * 0.32, 0.48, bd * 0.24, gx, y0 + 0.25, gz, 0, 0, 0, true);
          }
        }
        const last = offsets[(nBlocks - 1) % offsets.length];
        ctx.addRoofFeatures({ w: W * last[2], d: D * last[3], yTop: ph + bodyH, ox: W * last[0], oz: D * last[1], helipad: true });
      },
    },

    // 28. Bank of China Tower (Hong Kong) style Clustered Triangular Prisms
    {
      id: 'cbd_28_diamond_crown',
      nameZh: '钻石折面冠顶商厦',
      refZh: '参考：香港中银大厦 (贝聿铭)',
      category: 'curtain',
      baseW: 26, baseD: 26, baseH: 66,
      tags: ['四组三角棱柱', '斜切钻石顶面', '银白交叉巨桁架'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.2, Math.max(4.0, H * 0.095)), stoneHex: S.graniteLight, glassHex: S.glassGlacier });
        const spireH = Math.min(11, Math.max(5.5, H * 0.16));
        const usableH = Math.max(14, H - ph - spireH);
        const hw = W * 0.40, hd = D * 0.38;

        const quads = [
          { pts: [[0, 0], [hw, -hd], [hw, hd]],   hFrac: 0.38 },
          { pts: [[0, 0], [-hw, hd], [-hw, -hd]], hFrac: 0.60 },
          { pts: [[0, 0], [hw, hd], [-hw, hd]],   hFrac: 0.80 },
          { pts: [[0, 0], [-hw, -hd], [hw, -hd]], hFrac: 1.00 },
        ];
        for (let q = 0; q < 4; q++) {
          const { pts, hFrac } = quads[q];
          const qh = usableH * hFrac;
          const capH = Math.min(6.5, qh * 0.18);
          const topY = ph + qh;
          ctx.loft('shaft', 'glass', q % 2 === 0 ? S.glassGlacier : S.glassSky, [
            { y: ph, pts },
            { y: topY - capH, pts },
          ], false, false);
          const ridgePts = [
            pts[0],
            [pts[0][0] + (pts[1][0] - pts[0][0]) * 0.15, pts[0][1] + (pts[1][1] - pts[0][1]) * 0.15],
            [pts[0][0] + (pts[2][0] - pts[0][0]) * 0.15, pts[0][1] + (pts[2][1] - pts[0][1]) * 0.15],
          ];
          ctx.loft('crown', 'glass_clear', S.glassSkyLobby, [{ y: topY - capH, pts }, { y: topY, pts: ridgePts }], true, false);

          const tiers = ctx.lod === 0 ? 4 : ctx.lod === 1 ? 2 : 1;
          for (let t = 0; t < tiers; t++) {
            const y0 = ph + (t / tiers) * (qh - capH);
            const y1 = ph + ((t + 1) / tiers) * (qh - capH);
            const pA = pts[1], pB = pts[2];
            const mx = (pA[0] + pB[0]) * 0.5, mz = (pA[1] + pB[1]) * 0.5;
            const span = Math.hypot(pB[0] - pA[0], pB[1] - pA[1]);
            const angY = Math.atan2(pB[0] - pA[0], pB[1] - pA[1]);
            ctx.box('diagrid', 'metal_bright', S.silverBright, 0.40, 0.48, span, mx, y1, mz, angY, 0, 0);
            const diagL = Math.hypot(span, y1 - y0);
            const tilt = Math.atan2(span, y1 - y0);
            ctx.box('diagrid', 'metal_bright', S.silverBright, 0.38, diagL, 0.38, mx, (y0 + y1) * 0.5, mz, angY, tilt, 0);
            if (ctx.lod < 2) {
              ctx.box('diagrid', 'metal_bright', S.silverBright, 0.38, diagL, 0.38, mx, (y0 + y1) * 0.5, mz, angY, -tilt, 0);
            }
          }
        }
        ctx.addRoofFeatures({ w: hw * 1.2, d: hd * 1.2, yTop: ph + usableH - 1.2, oz: -hd * 0.28, masts: 2 });
      },
    },

    // 29. One Vanderbilt / Toranomon Hills style Vertical Fin Stepped Prism
    {
      id: 'cbd_29_vertical_fin_prism',
      nameZh: '竖向金属翼片金融塔',
      refZh: '参考：纽约范德比尔特一号 / 东京虎之门',
      category: 'curtain',
      baseW: 26, baseD: 24, baseH: 66,
      tags: ['四阶斜切塔体', '香槟金竖翼格栅', '晶透塔冠针尖'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.4, Math.max(4.0, H * 0.10)), stoneHex: S.limestone, glassHex: S.glassSky });
        const spireH = Math.min(12, Math.max(6, H * 0.18));
        const bodyH = Math.max(14, H - ph - spireH);
        const tiers = [
          { w: 0.84, d: 0.80, ox: 0, oz: 0, f0: 0, f1: 0.34 },
          { w: 0.72, d: 0.70, ox: -0.05, oz: -0.04, f0: 0.34, f1: 0.64 },
          { w: 0.58, d: 0.58, ox: -0.09, oz: -0.08, f0: 0.64, f1: 0.86 },
          { w: 0.44, d: 0.46, ox: -0.12, oz: -0.10, f0: 0.86, f1: 1.0 },
        ];
        for (const tr of tiers) {
          const y0 = ph + tr.f0 * bodyH, y1 = ph + tr.f1 * bodyH;
          const tw = W * tr.w, td = D * tr.d, ox = W * tr.ox, oz = D * tr.oz;
          ctx.box('shaft', 'glass', S.glassBlue, tw, y1 - y0, td, ox, (y0 + y1) * 0.5, oz, 0, 0, 0, true);
          ctx.addFacadeGrid({ w: tw, d: td, y0, y1, ox, oz, floorH: 3.4, spandrelHex: S.champagne, spandrelMat: 'metal_bronze', finHex: S.champagne, finMat: 'metal_bronze', bayStep: 2.2 });
          ctx.box('crown', 'metal_bronze', S.champagne, tw + 0.4, 0.58, td + 0.4, ox, y1, oz, 0, 0, 0, true);
        }
        const top = tiers[3];
        const ox = W * top.ox, oz = D * top.oz;
        ctx.box('crown', 'glass_clear', S.glassSkyLobby, W * top.w * 0.84, spireH * 0.32, D * top.d * 0.84, ox, ph + bodyH + spireH * 0.16, oz);
        ctx.box('neon', 'neon', S.neonAmber, W * top.w * 0.88, 0.38, D * top.d * 0.88, ox, ph + bodyH + 0.24, oz);
        ctx.addRoofFeatures({ w: W * top.w, d: D * top.d, yTop: ph + bodyH + spireH * 0.32, ox, oz, spire: true, spireH: spireH * 0.68 });
      },
    },

    // ==================== FAMILY 5: 装饰退台 Art Deco & Historic Stepped CBD (6) ====================

    // 30. Empire State Building style Classic Stepped Setback
    {
      id: 'cbd_30_empire_setback',
      nameZh: '帝国经典退台尖塔',
      refZh: '参考：纽约帝国大厦 (Art Deco)',
      category: 'artdeco',
      baseW: 30, baseD: 24, baseH: 72,
      tags: ['经典四重对称退台', '石灰岩竖向壁柱', '银色飞艇桅尖'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(7.0, Math.max(4.2, H * 0.10)), stoneHex: S.limestone, capHex: S.graniteWarm, glassHex: S.glassSlate });
        const spireH = Math.min(15, Math.max(7, H * 0.20));
        const bodyH = Math.max(15, H - ph - spireH);
        const tiers = [
          { wf: 0.84, df: 0.78, f0: 0.00, f1: 0.20 },
          { wf: 0.64, df: 0.64, f0: 0.20, f1: 0.68 },
          { wf: 0.46, df: 0.48, f0: 0.68, f1: 0.86 },
          { wf: 0.34, df: 0.36, f0: 0.86, f1: 1.00 },
        ];
        for (const tr of tiers) {
          const tw = W * tr.wf, td = D * tr.df;
          const y0 = ph + tr.f0 * bodyH, y1 = ph + tr.f1 * bodyH;
          ctx.box('shaft', 'stone', S.limestone, tw, y1 - y0, td, 0, (y0 + y1) * 0.5, 0, 0, 0, 0, true);
          ctx.box('shaft', 'glass', S.glassSlate, tw * 0.86, (y1 - y0) * 0.94, td + 0.14, 0, (y0 + y1) * 0.5, 0, 0, 0, 0, true);
          ctx.box('shaft', 'glass', S.glassSlate, tw + 0.14, (y1 - y0) * 0.94, td * 0.86, 0, (y0 + y1) * 0.5, 0, 0, 0, 0, true);
          ctx.addFacadeGrid({ w: tw + 0.12, d: td + 0.12, y0, y1, floorH: 3.6, spandrelHex: S.limestone, spandrelMat: 'stone', finHex: S.limestone, finMat: 'stone', bayStep: 2.2, finDepth: 0.36 });
          ctx.box('spandrels', 'stone', S.graniteWarm, tw + 0.45, 0.58, td + 0.45, 0, y1, 0, 0, 0, 0, true);
        }
        const cTop = ph + bodyH;
        const rM = Math.min(W, D) * 0.15;
        ctx.cyl('crown', 'metal_bright', S.silverBright, rM * 0.75, rM, spireH * 0.42, 16, 0, cTop + spireH * 0.21, 0);
        ctx.cyl('neon', 'neon', S.neonAmber, rM * 1.04, rM * 1.04, 0.65, 14, 0, cTop + spireH * 0.40, 0);
        ctx.addRoofFeatures({ w: rM * 1.5, d: rM * 1.5, yTop: cTop + spireH * 0.42, spire: true, spireH: spireH * 0.58 });
      },
    },

    // 31. Chrysler Building style Sunburst Stainless Crown
    {
      id: 'cbd_31_sunburst_deco',
      nameZh: '太阳光芒不锈钢穹塔',
      refZh: '参考：纽约克莱斯勒大厦 (Art Deco)',
      category: 'artdeco',
      baseW: 24, baseD: 24, baseH: 66,
      tags: ['七层太阳光芒钢穹', '暖砖石饰面', '针形不锈钢尖顶'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.4, Math.max(4.0, H * 0.10)), stoneHex: S.graniteWarm, glassHex: S.glassWarmLobby });
        const crownH = Math.min(16, Math.max(8, H * 0.23));
        const bodyH = Math.max(14, H - ph - crownH);
        const tw1 = W * 0.78, td1 = D * 0.76;
        const tw2 = W * 0.62, td2 = D * 0.62;

        ctx.box('shaft', 'stone', S.limestone, tw1, bodyH * 0.45, td1, 0, ph + bodyH * 0.225, 0, 0, 0, 0, true);
        ctx.box('shaft', 'glass', S.glassSlate, tw1 * 0.84, bodyH * 0.41, td1 + 0.14, 0, ph + bodyH * 0.225, 0, 0, 0, 0, true);
        ctx.box('shaft', 'glass', S.glassSlate, tw1 + 0.14, bodyH * 0.41, td1 * 0.84, 0, ph + bodyH * 0.225, 0, 0, 0, 0, true);
        ctx.addFacadeGrid({ w: tw1 + 0.12, d: td1 + 0.12, y0: ph, y1: ph + bodyH * 0.45, floorH: 3.4, spandrelHex: S.graniteWarm, spandrelMat: 'stone', finHex: S.limestone, finMat: 'stone', bayStep: 2.5 });
        const yMid = ph + bodyH * 0.45;
        ctx.box('shaft', 'stone', S.plasterWhite, tw2, bodyH * 0.55, td2, 0, yMid + bodyH * 0.275, 0, 0, 0, 0, true);
        ctx.box('shaft', 'glass', S.glassSlate, tw2 * 0.82, bodyH * 0.52, td2 + 0.14, 0, yMid + bodyH * 0.275, 0, 0, 0, 0, true);
        ctx.box('shaft', 'glass', S.glassSlate, tw2 + 0.14, bodyH * 0.52, td2 * 0.82, 0, yMid + bodyH * 0.275, 0, 0, 0, 0, true);
        ctx.addFacadeGrid({ w: tw2 + 0.12, d: td2 + 0.12, y0: yMid, y1: ph + bodyH, floorH: 3.4, spandrelHex: S.plasterWhite, spandrelMat: 'stone', finHex: S.plasterWhite, finMat: 'stone', bayStep: 2.3 });

        const cBot = ph + bodyH;
        const nArches = ctx.lod === 0 ? 5 : ctx.lod === 1 ? 4 : 3;
        const archZone = crownH * 0.58;
        for (let a = 0; a < nArches; a++) {
          const t0 = a / nArches, t1 = (a + 1) / nArches;
          const sc0 = 1.0 - t0 * 0.68, sc1 = 1.0 - t1 * 0.72;
          ctx.cyl('crown', 'metal_bright', S.silverBright, Math.min(tw2, td2) * 0.50 * sc1, Math.min(tw2, td2) * 0.54 * sc0, archZone / nArches + 0.30, 16, 0, cBot + (t0 + t1) * 0.5 * archZone, 0);
          ctx.cyl('neon', 'neon', S.neonWhite, Math.min(tw2, td2) * 0.52 * sc0, Math.min(tw2, td2) * 0.52 * sc0, 0.28, 12, 0, cBot + t0 * archZone + 0.30, 0);
        }
        ctx.addRoofFeatures({ w: tw2 * 0.28, d: td2 * 0.28, yTop: cBot + archZone, spire: true, spireH: crownH * 0.44 });
      },
    },

    // 32. 30 Rockefeller Plaza style Streamlined Stepped Slab
    {
      id: 'cbd_32_rockefeller_slab',
      nameZh: '洛克菲勒阶梯板楼',
      refZh: '参考：纽约洛克菲勒中心 30号',
      category: 'artdeco',
      baseW: 34, baseD: 18, baseH: 56,
      tags: ['流线型扁长板楼', '双翼对称阶梯退台', '石材竖肋'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.2, Math.max(4.0, H * 0.11)), stoneHex: S.limestone, glassHex: S.glassWarmLobby });
        const bodyH = Math.max(14, H - ph - 1.6);
        const slices = [
          { wf: 0.88, df: 0.78, hf: 0.40 },
          { wf: 0.68, df: 0.76, hf: 0.66 },
          { wf: 0.50, df: 0.74, hf: 0.86 },
          { wf: 0.36, df: 0.72, hf: 1.00 },
        ];
        for (let i = 0; i < slices.length; i++) {
          const sl = slices[i];
          const prevH = i === 0 ? 0 : slices[i - 1].hf * bodyH;
          const topH = sl.hf * bodyH;
          const tw = W * sl.wf, td = D * sl.df;
          ctx.box('shaft', 'stone', S.limestone, tw, topH - prevH, td, 0, ph + (prevH + topH) * 0.5, 0, 0, 0, 0, true);
          ctx.box('shaft', 'glass', S.glassSlate, tw * 0.92, (topH - prevH) * 0.92, td + 0.14, 0, ph + (prevH + topH) * 0.5, 0, 0, 0, 0, true);
          ctx.addFacadeGrid({ w: tw + 0.12, d: td + 0.12, y0: ph + prevH, y1: ph + topH, floorH: 3.5, spandrelHex: S.graniteWarm, spandrelMat: 'stone', finHex: S.limestone, finMat: 'stone', bayStep: 2.2 });
          ctx.box('crown', 'stone', S.plasterWhite, tw + 0.38, 0.55, td + 0.38, 0, ph + topH, 0, 0, 0, 0, true);
        }
        ctx.addRoofFeatures({ w: W * 0.36, d: D * 0.72, yTop: ph + bodyH, neonRing: true, neonHex: S.neonAmber });
      },
    },

    // 33. Frankfurt Messeturm ("The Pencil") style Pyramid Crown
    {
      id: 'cbd_33_pyramid_pencil',
      nameZh: '金字塔冠铅笔金融塔',
      refZh: '参考：法兰克福会展塔 (Messeturm)',
      category: 'artdeco',
      baseW: 24, baseD: 24, baseH: 64,
      tags: ['红褐花岗岩幕墙', '四角凹槽立面', '发光玻璃金字塔顶'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.2, Math.max(4.0, H * 0.10)), stoneHex: S.brickWarm, glassHex: S.glassWarmLobby });
        const pyrH = Math.min(13, Math.max(6.5, H * 0.20));
        const bodyH = Math.max(14, H - ph - pyrH);
        const tw = W * 0.76, td = D * 0.76;

        ctx.box('shaft', 'stone', S.brickWarm, tw, bodyH, td, 0, ph + bodyH * 0.5, 0, 0, 0, 0, true);
        ctx.box('shaft', 'glass', S.glassBlue, tw * 0.74, bodyH * 0.95, td + 0.16, 0, ph + bodyH * 0.5, 0, 0, 0, 0, true);
        ctx.box('shaft', 'glass', S.glassBlue, tw + 0.16, bodyH * 0.95, td * 0.74, 0, ph + bodyH * 0.5, 0, 0, 0, 0, true);
        ctx.addFacadeGrid({ w: tw + 0.16, d: td + 0.16, y0: ph, y1: ph + bodyH, floorH: 3.5, spandrelHex: S.brickWarm, spandrelMat: 'stone', finHex: S.graniteWarm, finMat: 'stone', bayStep: 2.5, cornerColumns: true, cornerHex: S.graniteWarm });

        const cBot = ph + bodyH;
        ctx.loft('crown', 'glass_clear', S.glassSkyLobby, [{ y: cBot, pts: G.polyRect(tw * 0.96, td * 0.96) }, { y: H, pts: G.polyRect(0.5, 0.5) }], true, false);
        const diag = Math.hypot(tw * 0.48, td * 0.48, pyrH);
        for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          ctx.box('crown', 'metal_bright', S.silverBright, 0.36, diag, 0.36, sx * tw * 0.24, cBot + pyrH * 0.5, sz * td * 0.24,
            Math.atan2(-sx * tw, -sz * td), Math.atan2(Math.hypot(tw * 0.48, td * 0.48), pyrH), 0);
        }
        ctx.box('neon', 'neon', S.neonAmber, tw * 1.0, 0.46, td * 1.0, 0, cBot + 0.23, 0);
        ctx.box('beacon', 'neon', S.beaconRed, 0.44, 0.44, 0.44, 0, H + 0.25, 0);
      },
    },

    // 34. Beaux-Arts Clock Tower HQ
    {
      id: 'cbd_34_beaux_clock_tower',
      nameZh: '新古典钟楼金融大厦',
      refZh: '参考：纽约大都会人寿钟楼 / 芝加哥箭牌大厦',
      category: 'artdeco',
      baseW: 24, baseD: 24, baseH: 58,
      tags: ['四面发光大时钟', '洞石经典柱式', '青铜尖顶塔冠'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.6, Math.max(4.0, H * 0.11)), stoneHex: S.plasterWhite, capHex: S.limestone, glassHex: S.glassWarmLobby });
        const crownH = Math.min(12.5, Math.max(6.5, H * 0.21));
        const clockH = Math.min(6.2, Math.max(3.8, H * 0.10));
        const shaftH = Math.max(12, H - ph - crownH - clockH);
        const tw = W * 0.74, td = D * 0.74;

        ctx.box('shaft', 'stone', S.plasterWhite, tw, shaftH, td, 0, ph + shaftH * 0.5, 0, 0, 0, 0, true);
        ctx.box('shaft', 'glass', S.glassBronzeTint, tw * 0.80, shaftH * 0.94, td + 0.14, 0, ph + shaftH * 0.5, 0, 0, 0, 0, true);
        ctx.box('shaft', 'glass', S.glassBronzeTint, tw + 0.14, shaftH * 0.94, td * 0.80, 0, ph + shaftH * 0.5, 0, 0, 0, 0, true);
        ctx.addFacadeGrid({ w: tw + 0.14, d: td + 0.14, y0: ph, y1: ph + shaftH, floorH: 3.4, spandrelHex: S.plasterWhite, spandrelMat: 'stone', finHex: S.limestone, finMat: 'stone', bayStep: 2.4 });

        const cY0 = ph + shaftH;
        ctx.box('crown', 'stone', S.limestone, tw * 1.04, clockH, td * 1.04, 0, cY0 + clockH * 0.5, 0, 0, 0, 0, true);
        const clockR = Math.min(tw, td, clockH) * 0.36;
        const cy = cY0 + clockH * 0.5;
        for (const sz of [-1, 1]) {
          ctx.cyl('neon', 'neon', S.neonWhite, clockR, clockR, 0.30, 16, 0, cy, sz * (td * 0.52 + 0.08), 0, Math.PI * 0.5, 0);
          ctx.box('crown', 'metal_bronze', S.bronze, 0.22, clockR * 0.72, 0.14, 0, cy + clockR * 0.20, sz * (td * 0.52 + 0.26));
        }
        for (const sx of [-1, 1]) {
          ctx.cyl('neon', 'neon', S.neonWhite, clockR, clockR, 0.30, 16, sx * (tw * 0.52 + 0.08), cy, 0, 0, 0, Math.PI * 0.5);
          ctx.box('crown', 'metal_bronze', S.bronze, 0.14, clockR * 0.72, 0.22, sx * (tw * 0.52 + 0.26), cy + clockR * 0.20, 0);
        }

        const roofY = cY0 + clockH;
        ctx.loft('crown', 'metal_bronze', S.copperPatina, [
          { y: roofY, pts: G.polyRect(tw * 0.94, td * 0.94) },
          { y: roofY + crownH * 0.55, pts: G.polyRect(tw * 0.26, td * 0.26) },
        ], true, false);
        ctx.addRoofFeatures({ w: tw * 0.26, d: td * 0.26, yTop: roofY + crownH * 0.55, spire: true, spireH: crownH * 0.45 });
      },
    },

    // 35. Willis (Sears) Tower style 3x3 Bundled Tube Supertall
    {
      id: 'cbd_35_chicago_bundle',
      nameZh: '九宫束筒摩天巨塔',
      refZh: '参考：芝加哥威利斯大厦 (Willis Tower)',
      category: 'artdeco',
      baseW: 30, baseD: 30, baseH: 74,
      tags: ['3×3束筒结构', '错落四阶退台', '双高广播天线'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.0, Math.max(3.8, H * 0.085)), stoneHex: S.concreteMid, glassHex: S.glassSlate });
        const spireH = Math.min(14, Math.max(7, H * 0.19));
        const maxBodyH = Math.max(15, H - ph - spireH);
        const cellW = (W * 0.84) / 3;
        const cellD = (D * 0.80) / 3;

        const hGrid = [
          [0.46, 0.62, 0.46],
          [0.62, 1.00, 0.82],
          [0.82, 1.00, 0.62],
        ];
        for (let gx = 0; gx < 3; gx++) {
          for (let gz = 0; gz < 3; gz++) {
            const th = maxBodyH * hGrid[gx][gz];
            const ox = (gx - 1) * cellW;
            const oz = (gz - 1) * cellD;
            ctx.box('shaft', 'glass', S.glassSlate, cellW - 0.16, th, cellD - 0.16, ox, ph + th * 0.5, oz, 0, 0, 0, true);
            ctx.box('spandrels', 'metal_frame', S.steelCharcoal, cellW, 0.55, cellD, ox, ph + th, oz, 0, 0, 0, true);
            const isTallest = hGrid[gx][gz] >= 0.82;
            if (ctx.lod === 0 || (ctx.lod === 1 && isTallest) || (ctx.lod === 2 && gx === 1 && gz === 1)) {
              ctx.addFacadeGrid({ w: cellW - 0.12, d: cellD - 0.12, y0: ph, y1: ph + th, ox, oz, floorH: 4.2, spandrelHex: S.steelCharcoal, spandrelMat: 'metal_frame', finHex: S.steelMid, bayStep: 2.8, withFins: true });
            }
          }
        }
        for (const f of [0.30, 0.56, 0.78]) {
          ctx.box('spandrels', 'metal_frame', S.steelCharcoal, W * 0.86, 1.0, D * 0.82, 0, ph + maxBodyH * f, 0, 0, 0, 0, true);
        }
        const topY = ph + maxBodyH;
        ctx.addRoofFeatures({ w: cellW * 0.9, d: cellD * 0.9, yTop: topY, ox: 0, oz: 0, spire: true, spireH });
        ctx.addRoofFeatures({ w: cellW * 0.9, d: cellD * 0.9, yTop: topY, ox: cellW, oz: 0, spire: true, spireH: spireH * 0.90 });
      },
    },

    // ==================== FAMILY 6: 生态花园 Biophilic & Green Terraced CBD (5) ====================

    // 36. BIG's The Spiral (Hudson Yards) style Cascading Green Ribbon (strictly inside W x D!)
    {
      id: 'cbd_36_spiral_gardens',
      nameZh: '螺旋叠翠空中花园塔',
      refZh: '参考：纽约 The Spiral (BIG建筑事务所)',
      category: 'biophilic',
      baseW: 26, baseD: 26, baseH: 62,
      tags: ['螺旋盘升绿植露台', '通透低铁幕墙', '生态办公标杆'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.0, Math.max(3.8, H * 0.10)), stoneHex: S.graniteLight, glassHex: S.glassSky });
        const bodyH = Math.max(14, H - ph - 1.5);
        const nSteps = ctx.lod === 0 ? 11 : ctx.lod === 1 ? 7 : 5;
        const sh = bodyH / nSteps;

        for (let i = 0; i < nSteps; i++) {
          const t = i / nSteps;
          const sc = 1.0 - t * 0.34;
          const tw = W * 0.74 * sc, td = D * 0.72 * sc;
          const y0 = ph + i * sh;
          ctx.box('shaft', 'glass', S.glassSky, tw, sh, td, 0, y0 + sh * 0.5, 0, 0, 0, 0, true);
          ctx.box('spandrels', 'metal_bright', S.silverBright, tw + 0.36, 0.38, td + 0.36, 0, y0 + sh, 0, 0, 0, 0, true);

          const side = i % 4;
          const terraceD = Math.min(2.2, Math.min(W, D) * 0.10);
          let gx = 0, gz = 0, gw = tw * 0.65, gd = terraceD;
          if (side === 0) { gz = td * 0.5 + terraceD * 0.40; }
          else if (side === 1) { gx = tw * 0.5 + terraceD * 0.40; gw = terraceD; gd = td * 0.65; }
          else if (side === 2) { gz = -td * 0.5 - terraceD * 0.40; }
          else { gx = -tw * 0.5 - terraceD * 0.40; gw = terraceD; gd = td * 0.65; }

          ctx.box('terrace', 'concrete', S.concreteLight, gw, 0.38, gd, gx, y0 + 0.19, gz);
          ctx.box('foliage', 'foliage', i % 2 === 0 ? S.foliageLush : S.foliageBright, gw * 0.88, 1.15, gd * 0.88, gx, y0 + 0.92, gz, 0, 0, 0, true);
        }
        ctx.addRoofFeatures({ w: W * 0.48, d: D * 0.48, yTop: ph + bodyH, garden: true, masts: 1 });
      },
    },

    // 37. Commerzbank Frankfurt style Triangular Sky-Atrium Tower (strictly inside W x D!)
    {
      id: 'cbd_37_commerz_atria',
      nameZh: '三角螺旋中庭生态塔',
      refZh: '参考：法兰克福商业银行大厦 (Foster)',
      category: 'biophilic',
      baseW: 26, baseD: 26, baseH: 64,
      tags: ['圆角正三角形平面', '螺旋空中生态中庭', '高耸通信桅杆'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.0, Math.max(3.8, H * 0.095)), glassHex: S.glassGlacier });
        const spireH = Math.min(13, Math.max(6, H * 0.19));
        const bodyH = Math.max(14, H - ph - spireH);
        const segsC = ctx.segs(5, 2, 2);
        const rTri = Math.min(W, D) * 0.37; // 0.37 * 1.16 = 0.429 <= 0.48!
        const pts = G.polyRoundedTri(rTri, rTri, segsC);
        const nZones = ctx.lod === 0 ? 6 : ctx.lod === 1 ? 4 : 3;
        const zh = bodyH / nZones;

        for (let z = 0; z < nZones; z++) {
          const y0 = ph + z * zh, y1 = y0 + zh;
          ctx.loft('shaft', 'glass', S.glassGlacier, [{ y: y0, pts }, { y: y1, pts }], true, false);
          ctx.loft('spandrels', 'metal_bright', S.silverBright, [{ y: y1 - 0.45, pts: G.transformPoly(pts, 1.02, 1.02) }, { y: y1, pts: G.transformPoly(pts, 1.02, 1.02) }], false, false);
          const a = ((z % 3) * Math.PI * 2) / 3 + Math.PI / 3;
          const dist = rTri * 0.82;
          const gx = Math.cos(a) * dist, gz = Math.sin(a) * dist;
          ctx.box('terrace', 'glass_clear', S.glassSkyLobby, rTri * 0.85, zh * 0.62, 1.8, gx, y0 + zh * 0.45, gz, -a + Math.PI * 0.5);
          ctx.box('foliage', 'foliage', S.foliageLush, rTri * 0.78, 1.35, 2.0, gx * 1.04, y0 + 0.90, gz * 1.04, -a + Math.PI * 0.5, 0, 0, true);
          if (ctx.lod === 0) {
            for (const s of [-1, 0, 1]) {
              const ox = gx + Math.cos(a + Math.PI * 0.5) * s * 2.0;
              const oz = gz + Math.sin(a + Math.PI * 0.5) * s * 2.0;
              ctx.cyl('foliage', 'foliage', S.foliageBright, 0.90, 0.45, 2.0, 8, ox, y0 + 2.0, oz);
            }
          }
        }
        const nSideFins = ctx.lod === 0 ? 9 : ctx.lod === 1 ? 6 : 3;
        for (let k = 0; k < nSideFins; k++) {
          const p = pts[Math.floor((k / nSideFins) * pts.length)];
          ctx.box('mullions', 'metal_bright', S.silver, 0.34, bodyH, 0.34, p[0] * 1.01, ph + bodyH * 0.5, p[1] * 1.01, 0, 0, 0, true);
        }
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI * 2) / 3;
          ctx.box('mega_cols', 'metal_bright', S.silverBright, 1.1, bodyH, 1.1, Math.cos(a) * rTri * 1.12, ph + bodyH * 0.5, Math.sin(a) * rTri * 1.12, 0, 0, 0, true);
        }
        ctx.addRoofFeatures({ w: W * 0.48, d: D * 0.48, yTop: ph + bodyH, spire: true, spireH });
      },
    },

    // 38. Oasia Hotel Downtown (Singapore) — REBUILT WITH FULL LUMINOUS GLASS WINDOWS + TERRACOTTA STRUCTURAL FRAME!
    {
      id: 'cbd_38_oasia_living_mesh',
      nameZh: '赤陶绿植网格生态塔',
      refZh: '参考：新加坡豪亚酒店 (Oasia Downtown)',
      category: 'biophilic',
      baseW: 24, baseD: 24, baseH: 54,
      tags: ['赤陶框架+通透玻璃幕墙', '三层绿植天空廊', '热带生态摩天楼'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(5.8, Math.max(3.8, H * 0.11)), stoneHex: S.terracotta, glassHex: S.glassSkyLobby });
        const bodyH = Math.max(14, H - ph - 2.6);
        const tw = W * 0.80, td = D * 0.78;

        const bandSpecs = [
          { f0: 0.00, f1: 0.25, void: false },
          { f0: 0.25, f1: 0.35, void: true  },
          { f0: 0.35, f1: 0.60, void: false },
          { f0: 0.60, f1: 0.70, void: true  },
          { f0: 0.70, f1: 0.91, void: false },
          { f0: 0.91, f1: 1.00, void: true  },
        ];
        for (const b of bandSpecs) {
          const y0 = ph + b.f0 * bodyH, y1 = ph + b.f1 * bodyH;
          const bh = y1 - y0;
          if (!b.void) {
            // FULL LUMINOUS ARCHITECTURAL GLASS CURTAIN WALL core so real windows gleam on every floor!
            ctx.box('shaft', 'glass', S.glassEmerald, tw * 0.96, bh, td * 0.96, 0, (y0 + y1) * 0.5, 0, 0, 0, 0, true);
            // Iconic Coral-Terracotta structural corner piers + open brise-soleil facade grid framing the glass!
            ctx.addFacadeGrid({
              w: tw, d: td, y0, y1, floorH: 3.4,
              spandrelHex: S.terracotta, spandrelMat: 'stone',
              finHex: S.terracotta, finMat: 'stone',
              bayStep: 2.8, finDepth: 0.42,
              cornerColumns: true, cornerHex: S.terracotta,
            });
            // Vertical climbing green vine strips along terracotta grid
            if (ctx.lod < 2) {
              for (const sx of [-1, 1]) {
                ctx.box('foliage', 'foliage', S.foliageBright, 0.38, bh * 0.85, 0.38, sx * (tw * 0.32), (y0 + y1) * 0.5, td * 0.5 + 0.16, 0, 0, 0, true);
                ctx.box('foliage', 'foliage', S.foliageBright, 0.38, bh * 0.85, 0.38, sx * (tw * 0.32), (y0 + y1) * 0.5, -td * 0.5 - 0.16, 0, 0, 0, true);
              }
            }
          } else {
            // Open-air sky veranda: bright glazed atrium + lush tropical terrace + 4 terracotta corner mega-columns
            ctx.box('skylobby', 'glass_clear', S.glassSkyLobby, tw * 0.62, bh, td * 0.62, 0, (y0 + y1) * 0.5, 0, 0, 0, 0, true);
            ctx.box('foliage', 'foliage', S.foliageLush, tw * 0.92, 1.25, td * 0.92, 0, y0 + 0.65, 0, 0, 0, 0, true);
            for (const sx of [-1, 1]) {
              for (const sz of [-1, 1]) {
                ctx.box('mega_cols', 'stone', S.terracotta, 1.7, bh, 1.7, sx * (tw * 0.44), (y0 + y1) * 0.5, sz * (td * 0.44), 0, 0, 0, true);
              }
            }
          }
        }
        // Signature terracotta open pergola crown + rooftop glass skylight & greenery
        const rY = ph + bodyH;
        ctx.box('crown', 'stone', S.terracotta, tw + 0.5, 0.65, td + 0.5, 0, rY + 2.2, 0, 0, 0, 0, false);
        ctx.box('crown', 'glass_clear', S.glassSkyLobby, tw * 0.52, 1.6, td * 0.52, 0, rY + 0.85, 0, 0, 0, 0, true);
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            ctx.box('crown', 'stone', S.terracotta, 1.4, 2.2, 1.4, sx * (tw * 0.44), rY + 1.1, sz * (td * 0.44), 0, 0, 0, true);
          }
        }
        ctx.box('foliage', 'foliage', S.foliageBright, tw * 0.80, 0.72, td * 0.80, 0, rY + 2.75, 0, 0, 0, 0, true);
      },
    },

    // 39. Upgraded Stepped Terrace Office Complex (cbd_mid_terrace parametric)
    {
      id: 'cbd_39_stepped_valley',
      nameZh: '退台露台商务综合楼',
      refZh: '升级自：cbd_mid_terrace 全参数化版',
      category: 'biophilic',
      baseW: 26, baseD: 22, baseH: 38,
      tags: ['不对称退台露台', '原木格栅遮阳', '屋顶花园花箱'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(5.6, Math.max(3.6, H * 0.14)), stoneHex: S.graniteWarm, glassHex: S.glassWarmLobby });
        const bodyH = Math.max(10, H - ph - 1.4);
        const tiers = [
          { wf: 0.86, df: 0.78, ox: 0.00, oz: 0.00, f0: 0.00, f1: 0.36 },
          { wf: 0.68, df: 0.70, ox: -0.08, oz: -0.04, f0: 0.36, f1: 0.70 },
          { wf: 0.48, df: 0.58, ox: -0.16, oz: -0.08, f0: 0.70, f1: 1.00 },
        ];
        for (let i = 0; i < tiers.length; i++) {
          const tr = tiers[i];
          const y0 = ph + tr.f0 * bodyH, y1 = ph + tr.f1 * bodyH;
          const tw = W * tr.wf, td = D * tr.df, ox = W * tr.ox, oz = D * tr.oz;
          ctx.box('shaft', 'glass', S.glassTeal, tw, y1 - y0, td, ox, (y0 + y1) * 0.5, oz, 0, 0, 0, true);
          ctx.addFacadeGrid({ w: tw, d: td, y0, y1, ox, oz, floorH: 3.4, spandrelHex: S.plasterWhite, spandrelMat: 'stone', finHex: S.woodCedar, finMat: 'stone', bayStep: 2.5 });
          if (i < tiers.length - 1) {
            ctx.box('terrace', 'concrete', S.concreteLight, tw * 0.96, 0.38, td * 0.96, ox, y1 + 0.19, oz, 0, 0, 0, true);
            ctx.box('foliage', 'foliage', S.foliageLush, tw * 0.24, 1.05, td * 0.80, ox + tw * 0.34, y1 + 0.80, oz, 0, 0, 0, true);
          }
        }
        const top = tiers[2];
        ctx.addRoofFeatures({ w: W * top.wf, d: D * top.df, yTop: ph + bodyH, ox: W * top.ox, oz: D * top.oz, garden: true, parapetHex: S.woodCedar });
      },
    },

    // 40. Vertical Forest HQ (strictly inside W x D!)
    {
      id: 'cbd_40_vertical_forest_hq',
      nameZh: '垂直森林双幕总部',
      refZh: '参考：米兰垂直森林 / 新加坡金凯源中心',
      category: 'biophilic',
      baseW: 24, baseD: 22, baseH: 52,
      tags: ['交错悬挑绿植阳台', '多层次林冠剪影', '暖白石材'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(5.8, Math.max(3.8, H * 0.11)), stoneHex: S.limestone, glassHex: S.glassEmerald });
        const bodyH = Math.max(13, H - ph - 1.5);
        const tw = W * 0.72, td = D * 0.68;
        ctx.box('shaft', 'glass', S.glassEmerald, tw, bodyH, td, 0, ph + bodyH * 0.5, 0, 0, 0, 0, true);

        const floors = Math.max(5, Math.round(bodyH / 3.8));
        const stride = ctx.lod === 0 ? 1 : ctx.lod === 1 ? 2 : 3;
        for (let f = 0; f < floors; f += stride) {
          const fy = ph + (f / floors) * bodyH;
          const alt = (f % 2 === 0) ? 1 : -1;
          const sw = Math.min(W * 0.90, tw + 2.0);
          const sd = Math.min(D * 0.86, td + 2.0);
          ctx.box('terrace', 'stone', S.plasterWhite, sw, 0.36, sd, alt * 0.35, fy + 0.18, -alt * 0.30, 0, 0, 0, true);
          const greenHex = f % 2 === 0 ? S.foliageLush : S.foliageBright;
          ctx.box('foliage', 'foliage', greenHex, tw * 0.56, 1.30, 1.05, alt * tw * 0.14, fy + 0.95, td * 0.5 + 0.48, 0, 0, 0, true);
          ctx.box('foliage', 'foliage', greenHex, tw * 0.56, 1.30, 1.05, -alt * tw * 0.14, fy + 0.95, -td * 0.5 - 0.48, 0, 0, 0, true);
          if (ctx.lod < 2) {
            ctx.box('foliage', 'foliage', S.foliageBright, 1.05, 1.30, td * 0.50, tw * 0.5 + 0.48, fy + 0.95, alt * td * 0.14, 0, 0, 0, true);
            ctx.box('foliage', 'foliage', S.foliageLush, 1.05, 1.30, td * 0.50, -tw * 0.5 - 0.48, fy + 0.95, -alt * td * 0.14, 0, 0, 0, true);
          }
        }
        ctx.addRoofFeatures({ w: tw, d: td, yTop: ph + bodyH, garden: true, parapetHex: S.plasterWhite });
      },
    },

    // ==================== FAMILY 7: 科技赛博 Tech HQ, IT Cluster & Media (5) ====================

    // 41. HSBC Main Building (Hong Kong) style High-Tech Exoskeleton
    {
      id: 'cbd_41_exoskeleton_tech',
      nameZh: '高技派外挂钢构总部',
      refZh: '参考：香港汇丰总行大厦 (High-Tech)',
      category: 'tech',
      baseW: 30, baseD: 22, baseH: 54,
      tags: ['外露衣架式巨型钢桁架', '无柱架空大堂', '屋顶维护吊臂'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(5.8, Math.max(3.8, H * 0.11)), glassHex: S.glassSkyLobby, colonnade: true });
        const bodyH = Math.max(13, H - ph - 2.2);
        const zones = [
          { wf: 0.84, df: 0.74, f0: 0.00, f1: 0.56 },
          { wf: 0.64, df: 0.70, f0: 0.56, f1: 0.80 },
          { wf: 0.46, df: 0.66, f0: 0.80, f1: 1.00 },
        ];
        for (const z of zones) {
          const y0 = ph + z.f0 * bodyH, y1 = ph + z.f1 * bodyH;
          ctx.box('shaft', 'glass', S.glassGlacier, W * z.wf, y1 - y0, D * z.df, 0, (y0 + y1) * 0.5, 0, 0, 0, 0, true);
          ctx.addFacadeGrid({ w: W * z.wf, d: D * z.df, y0, y1, floorH: 3.4, spandrelHex: S.silver, finHex: S.steelMid, bayStep: 3.0, withFins: true });
        }

        const nTruss = ctx.lod === 2 ? 2 : 4;
        const mastXs = [-W * 0.42, -W * 0.15, W * 0.15, W * 0.42];
        for (let m = 0; m < mastXs.length; m++) {
          const mh = m === 0 || m === 3 ? bodyH * 0.62 : bodyH * 1.02;
          for (const sz of [-1, 1]) {
            ctx.box('mega_cols', 'metal_bright', S.silverBright, 0.95, mh, 0.95, mastXs[m], ph + mh * 0.5, sz * (D * 0.40), 0, 0, 0, true);
          }
        }
        for (let t = 1; t <= nTruss; t++) {
          const ty = ph + (t / (nTruss + 0.3)) * bodyH * 0.92;
          const tw = t <= 2 ? W * 0.88 : W * 0.52;
          for (const sz of [-1, 1]) {
            ctx.box('diagrid', 'metal_bright', S.silverBright, tw, 1.0, 0.75, 0, ty, sz * (D * 0.40));
            if (ctx.lod < 2) {
              ctx.box('diagrid', 'metal_frame', S.steelMid, tw * 0.40, 0.55, 0.60, -tw * 0.21, ty - 2.0, sz * (D * 0.40), 0, 0, 0.46);
              ctx.box('diagrid', 'metal_frame', S.steelMid, tw * 0.40, 0.55, 0.60, tw * 0.21, ty - 2.0, sz * (D * 0.40), 0, 0, -0.46);
            }
          }
        }
        ctx.addRoofFeatures({ w: W * 0.46, d: D * 0.66, yTop: ph + bodyH, parapetHex: S.silverBright });
        ctx.box('crown', 'metal_bright', S.silverBright, 1.0, 3.8, 1.0, 0, ph + bodyH + 1.9, 0);
        ctx.box('crown', 'metal_bright', S.silverBright, Math.min(7.5, W * 0.32), 0.70, 0.70, W * 0.08, ph + bodyH + 3.8, 0, 0, 0, 0.20);
      },
    },

    // 42. Cities: Skylines IT Cluster style Holographic Data Tower
    {
      id: 'cbd_42_it_cluster_monolith',
      nameZh: 'IT集群全息LED塔',
      refZh: '参考：城市天际线 IT集群 / 深圳湾科技核',
      category: 'tech',
      baseW: 24, baseD: 24, baseH: 60,
      tags: ['垂直数据流光带', '切角钛灰钢骨', '卫星天线顶冠'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(5.8, Math.max(3.8, H * 0.10)), capHex: S.steelCharcoal, glassHex: S.glassSkyLobby, glowHex: S.neonCyan });
        const crownH = Math.min(5.5, Math.max(3.2, H * 0.09));
        const bodyH = Math.max(14, H - ph - crownH);
        const tw = W * 0.78, td = D * 0.74;

        ctx.box('shaft', 'glass', S.glassSapphire, tw, bodyH, td, 0, ph + bodyH * 0.5, 0, 0, 0, 0, true);
        ctx.box('mullions', 'metal_frame', S.titanium, tw * 0.54, bodyH + 2.2, 1.1, -tw * 0.23, ph + bodyH * 0.5 + 1.1, td * 0.5 + 0.35, 0, 0, 0, true);
        ctx.box('mullions', 'metal_frame', S.titanium, tw * 0.54, bodyH + 2.2, 1.1, tw * 0.23, ph + bodyH * 0.5 + 1.1, -td * 0.5 - 0.35, 0, 0, 0, true);
        ctx.addFacadeGrid({ w: tw, d: td, y0: ph, y1: ph + bodyH, floorH: 3.4, spandrelHex: S.steelMid, spandrelMat: 'metal_frame', finHex: S.titanium, bayStep: 2.8 });

        for (const [nx, nz, col] of [[tw * 0.26, td * 0.51, S.neonCyan], [-tw * 0.26, -td * 0.51, S.neonCyan], [tw * 0.51, 0, S.neonLime], [-tw * 0.51, 0, S.neonCyan]]) {
          ctx.box('neon', 'neon', col, 0.44, bodyH * 0.92, 0.44, nx, ph + bodyH * 0.5, nz);
        }
        ctx.loft('crown', 'metal_frame', S.titanium, [
          { y: ph + bodyH, pts: G.polyChamferRect(tw, td, 0.2) },
          { y: H, pts: G.polyChamferRect(tw * 0.54, td * 0.54, 0.2) },
        ], true, false);
        ctx.addRoofFeatures({ w: tw * 0.54, d: td * 0.54, yTop: H, masts: 2, neonRing: true, neonHex: S.neonCyan });
      },
    },

    // 43. Times Square / Shinjuku style Media Billboard Skyscraper (strictly inside W x D!)
    {
      id: 'cbd_43_media_cube_tower',
      nameZh: '时代广场巨幕传媒大厦',
      refZh: '参考：时代广场 / 新宿传媒总部',
      category: 'tech',
      baseW: 26, baseD: 24, baseH: 56,
      tags: ['转角L形裸眼3D巨幕', '青铜玻璃传媒塔', '广播桁架塔尖'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ w: W * 0.92, d: D * 0.92, h: Math.min(9.2, Math.max(5.2, H * 0.17)), glassHex: S.glassSkyLobby, glowHex: S.neonMagenta });
        const spireH = Math.min(11, Math.max(5.5, H * 0.19));
        const bodyH = Math.max(12, H - ph - spireH);

        // Wrap-around glowing L-shaped mega-LED billboards mounted flush inside W x D!
        const scrH = Math.min(7.5, ph * 0.78);
        ctx.box('neon', 'neon', S.neonCyan, W * 0.80, scrH, 0.48, 0, ph - scrH * 0.45, D * 0.42);
        ctx.box('neon', 'neon', S.neonMagenta, 0.48, scrH * 0.82, D * 0.72, W * 0.45, ph - scrH * 0.45, 0);
        ctx.box('neon', 'neon', S.neonAmber, W * 0.58, scrH * 0.30, 0.52, 0, ph + 1.4, D * 0.40);

        const tw = W * 0.72, td = D * 0.70;
        ctx.box('shaft', 'glass', S.glassBlue, tw, bodyH, td, 0, ph + bodyH * 0.5, 0, 0, 0, 0, true);
        ctx.addFacadeGrid({ w: tw, d: td, y0: ph, y1: ph + bodyH, floorH: 3.4, spandrelHex: S.bronze, spandrelMat: 'metal_bronze', finHex: S.steelCharcoal, bayStep: 2.5, cornerColumns: true, cornerHex: S.bronze });

        ctx.box('crown', 'metal_bronze', S.bronze, tw * 0.78, 2.8, td * 0.78, 0, ph + bodyH + 1.4, 0);
        ctx.box('neon', 'neon', S.neonAmber, tw * 0.82, 1.1, 0.40, 0, ph + bodyH + 1.6, td * 0.40);
        ctx.addRoofFeatures({ w: tw * 0.68, d: td * 0.68, yTop: ph + bodyH + 2.8, spire: true, spireH: Math.max(4.5, spireH - 2.8) });
      },
    },

    // 44. Cyber Hex Core (Singapore DUO / CS2 Signature Tech Tower)
    {
      id: 'cbd_44_cyber_hex_core',
      nameZh: '六棱科技核心大厦',
      refZh: '参考：新加坡 DUO 双景坊 / CS2 科技地标',
      category: 'tech',
      baseW: 26, baseD: 26, baseH: 58,
      tags: ['六边形蜂巢立面', '错层发光缝隙', '斜顶停机坪'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(5.8, Math.max(3.8, H * 0.10)), chamfer: 0.26, glassHex: S.glassAqua });
        const crownH = Math.min(5.2, Math.max(3.0, H * 0.09));
        const bodyH = Math.max(14, H - ph - crownH);
        const rHex = Math.min(W, D) * 0.42;
        const hexPts = G.polyEllipse(rHex, rHex, 6, Math.PI / 6);

        const nSeg = 3;
        const sh = bodyH / nSeg;
        for (let i = 0; i < nSeg; i++) {
          const sc = 1.0 - i * 0.08;
          const y0 = ph + i * sh, y1 = y0 + sh - 0.72;
          const pts = G.transformPoly(hexPts, sc, sc, i * 0.12);
          ctx.loft('shaft', 'glass', S.glassTeal, [{ y: y0, pts }, { y: y1, pts }], true, false);
          const nR = ctx.lod === 0 ? 6 : ctx.lod === 1 ? 2 : 1;
          for (let r = 1; r <= nR; r++) {
            const ry = y0 + (r / (nR + 0.5)) * (y1 - y0);
            ctx.loft('spandrels', 'metal_bronze', S.champagne, [{ y: ry, pts: G.transformPoly(pts, 1.025, 1.025) }, { y: ry + 0.36, pts: G.transformPoly(pts, 1.025, 1.025) }], false, false);
          }
          // Vertical hexagonal corner fins (6 in LOD0 -> 3 in LOD1/2)
          const finStep = ctx.lod === 0 ? 1 : 2;
          for (let k = 0; k < 6; k += finStep) {
            const fp = pts[k];
            ctx.box('mullions', 'metal_bronze', S.champagne, 0.36, y1 - y0, 0.36, fp[0] * 1.01, (y0 + y1) * 0.5, fp[1] * 1.01, 0, 0, 0, true);
          }
          ctx.loft('neon', 'neon', i % 2 === 0 ? S.neonAmber : S.neonCyan, [{ y: y1, pts: G.transformPoly(pts, 0.92, 0.92) }, { y: y1 + 0.72, pts: G.transformPoly(pts, 0.92, 0.92) }], false, false);
        }
        const topPts = G.transformPoly(hexPts, 0.84, 0.84, 0.24);
        ctx.loft('crown', 'metal_frame', S.titanium, [{ y: ph + bodyH, pts: topPts }, { y: H, pts: G.transformPoly(topPts, 0.65, 0.65) }], true, false);
        ctx.addRoofFeatures({ w: rHex * 1.1, d: rHex * 1.1, yTop: H, helipad: true });
      },
    },

    // 45. Lippo Centre (Hong Kong) style Cantilevered Koala Bay Pods (strictly inside W x D!)
    {
      id: 'cbd_45_koala_bay_tower',
      nameZh: '悬挑窗盒集群科技楼',
      refZh: '参考：香港力宝中心 (Lippo Centre)',
      category: 'tech',
      baseW: 26, baseD: 24, baseH: 56,
      tags: ['树袋熊式悬挑窗盒', '八角深蓝玻璃核', '机械集群剪影'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.0, Math.max(3.8, H * 0.11)), glassHex: S.glassSkyLobby });
        const bodyH = Math.max(14, H - ph - 2.0);
        const corePts = G.polyChamferRect(W * 0.56, D * 0.54, 0.26);
        ctx.loft('shaft', 'glass', S.glassSapphire, [{ y: ph, pts: corePts }, { y: ph + bodyH, pts: corePts }], true, false);

        const podRows = ctx.lod === 0 ? Math.max(4, Math.round(bodyH / 9.5)) : ctx.lod === 1 ? 3 : 2;
        const podH = (bodyH * 0.84) / podRows;
        for (let r = 0; r < podRows; r++) {
          const py = ph + bodyH * 0.08 + r * podH + podH * 0.42;
          const phAct = podH * 0.68;
          const alt = r % 2 === 0;
          for (const sz of [-1, 1]) {
            const pw = W * (alt ? 0.50 : 0.38);
            const pd = D * 0.19;
            const pz = sz * (D * 0.27 + pd * 0.42);
            ctx.box('terrace', 'glass', S.glassSky, pw, phAct, pd, 0, py, pz, 0, 0, 0, false);
            ctx.box('spandrels', 'metal_bright', S.silverBright, pw + 0.30, 0.45, pd + 0.30, 0, py + phAct * 0.5, pz);
            ctx.box('spandrels', 'metal_frame', S.steelCharcoal, pw * 0.82, 0.45, pd * 0.82, 0, py - phAct * 0.5, pz);
          }
          for (const sx of [-1, 1]) {
            const pd = D * (alt ? 0.36 : 0.46);
            const pw = W * 0.18;
            const px = sx * (W * 0.28 + pw * 0.42);
            ctx.box('terrace', 'glass', S.glassGlacier, pw, phAct * 0.88, pd, px, py + podH * 0.14, 0, 0, 0, 0, false);
            ctx.box('spandrels', 'metal_bright', S.silverBright, pw + 0.30, 0.42, pd + 0.30, px, py + podH * 0.14 + phAct * 0.44, 0);
          }
        }
        ctx.addRoofFeatures({ w: W * 0.56, d: D * 0.54, yTop: ph + bodyH, helipad: true, masts: 1 });
      },
    },

    // ==================== FAMILY 8: 商务地标 Exchange, Plazas & Landmarks (5) ====================

    // 46. Financial Exchange Rotunda + Executive Tower
    {
      id: 'cbd_46_exchange_rotunda',
      nameZh: '证券交易所穹顶总部',
      refZh: '参考：金融交易所大厅 + 行政塔楼',
      category: 'landmark',
      baseW: 34, baseD: 24, baseH: 44,
      tags: ['玻璃穹顶交易大厅', '环形行情灯带', '偏置行政塔楼'],
      build(ctx) {
        const { W, D, H } = ctx;
        const hallH = Math.min(9.5, Math.max(5.5, H * 0.22));
        ctx.box('plaza', 'stone', S.graniteLight, W * 0.99, 0.50, D * 0.99, 0, 0.25, 0, 0, 0, 0, true);
        ctx.box('podium', 'stone', S.limestone, W * 0.92, hallH, D * 0.86, 0, 0.50 + hallH * 0.5, 0, 0, 0, 0, true);
        ctx.box('podium', 'glass_clear', S.glassSkyLobby, W * 0.78, hallH * 0.62, D * 0.88, 0, 0.50 + hallH * 0.52, 0, 0, 0, 0, true);
        const domR = Math.min(W * 0.22, D * 0.34);
        const domX = W * 0.19;
        ctx.cyl('crown', 'glass_clear', S.glassSkyLobby, domR * 0.85, domR, 3.0, 20, domX, hallH + 2.0, 0);
        ctx.cyl('crown', 'metal_bronze', S.champagne, domR * 0.20, domR * 0.86, 2.6, 20, domX, hallH + 4.8, 0);
        ctx.box('neon', 'neon', S.neonAmber, W * 0.94, 0.85, D * 0.88, 0, hallH - 0.45, 0);

        const tw = W * 0.40, td = D * 0.68, tx = -W * 0.22;
        const towerH = Math.max(12, H - hallH - 1.2);
        ctx.box('shaft', 'glass', S.glassBlue, tw, towerH, td, tx, hallH + towerH * 0.5, 0, 0, 0, 0, true);
        ctx.addFacadeGrid({ w: tw, d: td, y0: hallH, y1: hallH + towerH, ox: tx, floorH: 3.4, spandrelHex: S.champagne, spandrelMat: 'metal_bronze', finHex: S.silverBright, bayStep: 2.6, cornerColumns: true });
        ctx.addRoofFeatures({ w: tw, d: td, yTop: hallH + towerH, ox: tx, helipad: true });
      },
    },

    // 47. Cylindrical Twin-Drum Bank HQ (strictly inside W x D!)
    {
      id: 'cbd_47_cylindrical_bank',
      nameZh: '圆柱形双筒金融银行',
      refZh: '参考：亚特兰大桃树中心 / 现代双圆筒塔',
      category: 'landmark',
      baseW: 26, baseD: 26, baseH: 58,
      tags: ['双圆筒咬合平面', '全环绕玻璃幕墙', '圆形屋顶停机坪'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(5.8, Math.max(3.8, H * 0.10)), chamfer: 0.30, glassHex: S.glassSky });
        const bodyH = Math.max(14, H - ph - 1.2);
        const rMain = Math.min(W, D) * 0.33;
        const rSub = rMain * 0.44;
        const mainX = -rMain * 0.18;
        const subX = mainX + rMain * 0.92; // subX + rSub = 1.18 * rMain = 0.39 * W <= 0.48 * W!

        ctx.cyl('shaft', 'glass', S.glassSky, rMain, rMain, bodyH, 24, mainX, ph + bodyH * 0.5, 0);
        ctx.cyl('shaft', 'glass_clear', S.glassSkyLobby, rSub, rSub, bodyH * 0.92, 16, subX, ph + bodyH * 0.46, 0);

        const nRings = ctx.lod === 0 ? Math.max(7, Math.round(bodyH / 4.8)) : ctx.lod === 1 ? 4 : 2;
        for (let i = 1; i <= nRings; i++) {
          const ry = ph + (i / (nRings + 0.4)) * bodyH;
          ctx.cyl('spandrels', 'metal_bright', S.silverBright, rMain * 1.03, rMain * 1.03, 0.40, 20, mainX, ry, 0);
        }
        const nFins = ctx.lod === 0 ? 12 : ctx.lod === 1 ? 6 : 4;
        for (let k = 0; k < nFins; k++) {
          const a = (k / nFins) * Math.PI * 2;
          ctx.box('mullions', 'metal_bright', S.silver, 0.30, bodyH, 0.46, mainX + Math.cos(a) * rMain, ph + bodyH * 0.5, Math.sin(a) * rMain, -a + Math.PI * 0.5, 0, 0, true);
        }
        ctx.cyl('neon', 'neon', S.neonCyan, rMain * 1.02, rMain * 1.02, 0.45, 20, mainX, ph + bodyH - 0.45, 0);
        ctx.addRoofFeatures({ w: rMain * 1.7, d: rMain * 1.7, yTop: ph + bodyH, ox: mainX, helipad: true });
      },
    },

    // 48. Central Plaza (Hong Kong) style Chamfered Triangle & Neon Pyramid
    {
      id: 'cbd_48_triangular_plaza',
      nameZh: '三角霓虹冠广场大厦',
      refZh: '参考：香港中环广场 (Central Plaza)',
      category: 'landmark',
      baseW: 26, baseD: 26, baseH: 68,
      tags: ['切角三角形塔体', '金蓝交错幕墙', '三角金字塔霓虹尖顶'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.6, Math.max(4.0, H * 0.10)), stoneHex: S.graniteWarm, glassHex: S.glassWarmLobby, colonnade: true });
        const crownH = Math.min(15, Math.max(7.5, H * 0.21));
        const bodyH = Math.max(14, H - ph - crownH);

        const makeTri6 = (sc) => {
          const rx = W * 0.44 * sc, rz = D * 0.40 * sc;
          const pts = [];
          for (let k = 0; k < 3; k++) {
            const a0 = (k * Math.PI * 2) / 3 - Math.PI * 0.5;
            const dA = 0.20;
            pts.push([Math.cos(a0 - dA) * rx, Math.sin(a0 - dA) * rz]);
            pts.push([Math.cos(a0 + dA) * rx, Math.sin(a0 + dA) * rz]);
          }
          return pts;
        };

        const pts0 = makeTri6(1.0);
        ctx.loft('shaft', 'glass', S.glassChampagne, [{ y: ph, pts: pts0 }, { y: ph + bodyH, pts: pts0 }], true, false);
        const nBands = ctx.lod === 0 ? 7 : ctx.lod === 1 ? 4 : 2;
        for (let b = 1; b <= nBands; b++) {
          const by = ph + (b / (nBands + 0.4)) * bodyH;
          const bPts = makeTri6(1.03);
          ctx.loft('spandrels', b % 2 === 0 ? 'metal_bronze' : 'glass_clear', b % 2 === 0 ? S.champagne : S.glassSky, [{ y: by, pts: bPts }, { y: by + 0.65, pts: bPts }], false, false);
        }

        const cBot = ph + bodyH;
        const pyrH = crownH * 0.55;
        ctx.loft('crown', 'metal_bronze', S.champagne, [{ y: cBot, pts: makeTri6(0.94) }, { y: cBot + pyrH, pts: makeTri6(0.18) }], true, false);
        ctx.loft('neon', 'neon', S.neonAmber, [{ y: cBot + pyrH * 0.30, pts: makeTri6(0.72) }, { y: cBot + pyrH * 0.38, pts: makeTri6(0.66) }], false, false);
        ctx.loft('neon', 'neon', S.neonCyan, [{ y: cBot + pyrH * 0.65, pts: makeTri6(0.45) }, { y: cBot + pyrH * 0.73, pts: makeTri6(0.39) }], false, false);
        ctx.addRoofFeatures({ w: W * 0.28, d: D * 0.28, yTop: cBot + pyrH, spire: true, spireH: crownH * 0.46 });
      },
    },

    // 49. REPLACEMENT FOR DELETED SLANTED TOWER -> One Canada Square (Canary Wharf) / Tokyo Midtown Vertical Pyramid HQ!
    // Strictly 100% vertical ground-lot footprint envelope, zero tilt, unmistakable financial-district icon!
    {
      id: 'cbd_49_canary_pyramid_hq',
      nameZh: '金丝雀钢冠金融塔',
      refZh: '参考：伦敦金丝雀码头一号 (One Canada Square)',
      category: 'landmark',
      baseW: 26, baseD: 26, baseH: 64,
      tags: ['不锈钢凹角塔身', '通透规整玻璃窗带', '银白阶梯金字塔冠'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(6.4, Math.max(4.0, H * 0.10)), stoneHex: S.graniteLight, glassHex: S.glassSkyLobby, colonnade: true });
        const pyrH = Math.min(11, Math.max(5.5, H * 0.17));
        const bodyH = Math.max(15, H - ph - pyrH);
        const tw = W * 0.80, td = D * 0.76;

        // Crisp recessed-corner stainless-steel & luminous sapphire glass shaft
        ctx.box('shaft', 'glass', S.glassSapphire, tw, bodyH, td, 0, ph + bodyH * 0.5, 0, 0, 0, 0, true);
        // Classic Canary Wharf crisp horizontal silver steel spandrel bands + corner recessed notch piers
        ctx.addFacadeGrid({ w: tw, d: td, y0: ph, y1: ph + bodyH, floorH: 3.4, spandrelHex: S.silverBright, finHex: S.silver, bayStep: 2.6, cornerColumns: true, cornerHex: S.silverBright });

        // Mid-height recessed sky-lobby feature band
        const slY = ph + bodyH * 0.52;
        ctx.box('skylobby', 'glass_clear', S.glassSkyLobby, tw * 0.90, 2.8, td * 0.90, 0, slY, 0, 0, 0, 0, true);
        ctx.box('neon', 'neon', S.neonWhite, tw + 0.36, 0.36, td + 0.36, 0, slY - 1.4, 0, 0, 0, 0, true);

        // Iconic tiered louvered stainless-steel pyramidal crown + glowing rooftop aviation light!
        const cBot = ph + bodyH;
        const nSteps = ctx.lod === 0 ? 4 : ctx.lod === 1 ? 3 : 2;
        for (let s = 0; s < nSteps; s++) {
          const t0 = s / nSteps, t1 = (s + 1) / nSteps;
          const sc0 = 1.0 - t0 * 0.86, sc1 = 1.0 - t1 * 0.88;
          ctx.loft('crown', 'metal_bright', S.silverBright, [
            { y: cBot + t0 * pyrH, pts: G.polyRect(tw * sc0, td * sc0) },
            { y: cBot + t1 * pyrH, pts: G.polyRect(tw * sc1, td * sc1) },
          ], true, false);
        }
        ctx.box('neon', 'neon', S.neonCyan, tw * 1.02, 0.42, td * 1.02, 0, cBot + 0.22, 0);
        ctx.box('beacon', 'neon', S.beaconRed, 0.52, 0.52, 0.52, 0, H + 0.32, 0);
      },
    },

    // 50. Curved Crescent Twin-Wing Corporate HQ
    {
      id: 'cbd_50_curved_crescent_hq',
      nameZh: '新月弧面双翼商办塔',
      refZh: '参考：新月弧幕总部 / 狂热运输现代商办',
      category: 'landmark',
      baseW: 34, baseD: 24, baseH: 52,
      tags: ['新月弧形玻璃幕墙', '环抱式圆形议事厅', '屋顶弧光灯带'],
      build(ctx) {
        const { W, D, H } = ctx;
        const ph = ctx.addPodium({ h: Math.min(5.6, Math.max(3.6, H * 0.11)), stoneHex: S.graniteLight, glassHex: S.glassSkyLobby });
        const bodyH = Math.max(13, H - ph - 1.5);
        const segs = ctx.segs(12, 7, 5);
        const cresPts = G.polyCrescent(W * 0.86, D * 0.66, segs);

        ctx.loft('shaft', 'glass', S.glassSky, [{ y: ph, pts: cresPts }, { y: ph + bodyH, pts: cresPts }], true, false);

        const nSp = ctx.lod === 0 ? 7 : ctx.lod === 1 ? 4 : 2;
        for (let i = 1; i <= nSp; i++) {
          const ry = ph + (i / (nSp + 0.3)) * bodyH;
          const outPts = G.transformPoly(cresPts, 1.02, 1.03);
          ctx.loft('spandrels', 'metal_bright', S.silverBright, [{ y: ry, pts: outPts }, { y: ry + 0.42, pts: outPts }], false, false);
        }
        ctx.loft('crown', 'metal_bright', S.silverBright, [{ y: ph + bodyH, pts: cresPts }, { y: ph + bodyH + 1.1, pts: cresPts }], true, false);
        ctx.loft('neon', 'neon', S.neonCyan, [{ y: ph + bodyH + 0.78, pts: G.transformPoly(cresPts, 1.015, 1.025) }, { y: ph + bodyH + 1.15, pts: G.transformPoly(cresPts, 1.015, 1.025) }], false, false);

        const pavR = Math.min(W * 0.19, D * 0.22);
        const pavZ = Math.min(D * 0.46 - pavR, D * 0.20);
        ctx.cyl('terrace', 'concrete', S.concreteLight, pavR * 0.55, pavR * 0.65, 3.0, 12, 0, ph + 1.5, pavZ);
        ctx.cyl('terrace', 'glass_clear', S.glassSkyLobby, pavR, pavR * 0.92, 3.4, 18, 0, ph + 4.7, pavZ);
        ctx.cyl('terrace', 'metal_bright', S.whiteMetal, pavR * 1.04, pavR * 1.04, 0.52, 18, 0, ph + 6.6, pavZ);
        ctx.cyl('foliage', 'foliage', S.foliageLush, pavR * 0.78, pavR * 0.78, 0.45, 12, 0, ph + 7.0, pavZ);
        ctx.addRoofFeatures({ w: W * 0.32, d: D * 0.22, yTop: ph + bodyH + 1.1, oz: -D * 0.12, masts: 2 });
      },
    },
  ];

  CBD.CATALOG = (CBD.CATALOG || []).concat(CATALOG_B);
})(typeof window !== 'undefined' ? window : globalThis);
