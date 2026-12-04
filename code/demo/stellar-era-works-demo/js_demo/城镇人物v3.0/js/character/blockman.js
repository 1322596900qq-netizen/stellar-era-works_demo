/**
 * @file js/character/blockman.js
 * @description 沿用 blocky-villager-v1.0 的 Minecraft 像素方块人美术规范（P = 0.056m，烘焙六面 AO + 噪点质感 + 零缝隙肩/胯枢轴），
 *              并完整扩展支持全科技树 53 个角色的头饰、服装细节与背饰，支持「自然版(MC)」与「Q版」及「双眼/经典脸」切换。
 */
window.Blockman = (function () {
  'use strict';

  var P = 0.056; // 1 像素 = 0.056m，标准自然版总高 32px ≈ 1.79m
  var cache = {};

  function px(n) { return n * P; }

  /**
   * 为指定角色构建 6 部位刚体几何（5 关节：head / armL / armR / legL / legR + torso 根）
   * @param {Object} role 53 角色条目
   * @param {Object} opt  { bodyStyle: 'natural'|'chibi', faceStyle: 'classic'|'cute' }
   */
  function build(role, opt) {
    var bodyStyle = (opt && opt.bodyStyle) || 'natural';
    var faceStyle = (opt && opt.faceStyle) || 'classic';
    var cacheKey = role.id + '|' + bodyStyle + '|' + faceStyle;
    if (cache[cacheKey]) return cache[cacheKey];

    var c = role.colors;
    var isChibi = bodyStyle === 'chibi';
    var legH = isChibi ? 7.5 : 12;
    var torsoH = isChibi ? 9.0 : 12;
    var armH = isChibi ? 8.5 : 12;
    var headS = isChibi ? 10.2 : 8.0; // Q版放大头身比，自然版严格 8×8×8 MC 像素
    var waistY = legH;
    var neckY = legH + torsoH;
    var shoulderY = neckY;

    var parts = [];
    function add(key, pivotPx, geos, swing) {
      parts.push({
        key: key,
        geometry: Geom.merge(geos),
        pivot: [px(pivotPx[0]), px(pivotPx[1]), px(pivotPx[2])],
        swing: swing
      });
    }

    /* ---------------- 1. 双腿（枢轴在胯部 y=waistY，带髋部补块防露缝） ---------------- */
    var shoeH = isChibi ? 2.4 : 3.0;
    var pantH = legH - shoeH;
    ['L', 'R'].forEach(function (side) {
      var sx = side === 'L' ? -1 : 1;
      add('leg' + side, [sx * 2, waistY, 0], [
        Geom.box(px(4), px(1.6), px(4), 0, px(0.8), 0, c.pants),
        Geom.box(px(4), px(pantH), px(4), 0, px(-pantH * 0.5), 0, c.pants),
        Geom.box(px(4.2), px(shoeH), px(4.5), 0, px(-(pantH + shoeH * 0.5) + 0.1), px(0.14), c.shoes)
      ], 'leg' + side);
    });

    /* ---------------- 2. 双臂（枢轴在肩内侧上角 y=shoulderY，甩臂紧贴躯干不裂开） ---------------- */
    var isGloved = role.outfit === 'hazmat' || role.outfit === 'sci_suit' || role.outfit === 'fusion_suit';
    var handCol = isGloved ? c.accent : c.skin;
    var sleeveH = armH * 0.48;
    var skinH = armH - sleeveH;
    ['L', 'R'].forEach(function (side) {
      var sx = side === 'L' ? -1 : 1;
      add('arm' + side, [sx * 4, shoulderY, 0], [
        Geom.box(px(4), px(1.4), px(4), sx * px(2), px(-0.7), 0, c.shirt, { shade: 0.94 }),
        Geom.box(px(4), px(sleeveH), px(4), sx * px(2), px(-sleeveH * 0.5 - 0.5), 0, c.shirt, { shade: 0.94 }),
        Geom.box(px(3.8), px(skinH), px(3.8), sx * px(2), px(-(sleeveH + skinH * 0.5) - 0.3), 0, handCol)
      ], 'arm' + side);
    });

    /* ---------------- 3. 躯干 + 职业服装 + 背饰（枢轴在腰 y=waistY） ---------------- */
    var torsoGeos = [];
    torsoGeos.push(Geom.box(px(8), px(torsoH), px(4), 0, px(torsoH * 0.5), 0, c.shirt));
    // 沿用 blocky-villager 的领口与衣摆深色压边，层次极佳
    torsoGeos.push(Geom.box(px(8.35), px(1.1), px(4.35), 0, px(torsoH - 0.8), 0, c.shirt, { shade: 0.76 }));
    torsoGeos.push(Geom.box(px(8.08), px(0.8), px(4.08), 0, px(0.4), 0, c.shirt, { shade: 0.86 }));

    addOutfitDetails(torsoGeos, role.outfit, torsoH, c);
    addBackPropDetails(torsoGeos, role.backProp, torsoH, c);
    add('torso', [0, waistY, 0], torsoGeos, 'torso');

    /* ---------------- 4. 头部 + 像素面容 + 职业头饰（枢轴在脖子 y=neckY） ---------------- */
    var headGeos = [Geom.box(px(headS), px(headS), px(headS), 0, px(headS * 0.5), 0, c.skin)];
    var hz = headS * 0.5;
    var hs = headS / 8.0; // 相对标准 8px 头的缩放系数

    // 面部：支持 blocky-villager 经典像素眼+嘴，也可一键切纯可爱竖矩形眼
    if (faceStyle === 'classic') {
      [-1, 1].forEach(function (sx) {
        headGeos.push(Geom.box(px(1.8 * hs), px(1.9 * hs), px(0.45), px(sx * 2 * hs), px(4.7 * hs), px(hz + 0.02), '#f4f1e7', { shade: 1.0 }));
        headGeos.push(Geom.box(px(0.95 * hs), px(1.25 * hs), px(0.5), px(sx * 2 * hs), px(4.62 * hs), px(hz + 0.16), c.eye));
      });
      headGeos.push(Geom.box(px(2.0 * hs), px(0.65 * hs), px(0.45), 0, px(2.35 * hs), px(hz + 0.04), '#8d5647'));
    } else {
      // 纯可爱竖矩形眼（无鼻无嘴）
      [-1, 1].forEach(function (sx) {
        headGeos.push(Geom.box(px(1.15 * hs), px(2.25 * hs), px(0.42), px(sx * 1.95 * hs), px(4.05 * hs), px(hz + 0.06), c.eye));
        headGeos.push(Geom.box(px(0.38 * hs), px(0.50 * hs), px(0.16), px((sx * 1.95 - 0.22) * hs), px(4.60 * hs), px(hz + 0.24), '#faf6ee', { shade: 1.0 }));
      });
    }

    // 基础后脑短发（除全罩头盔外）
    if (role.headgear !== 'astro_helmet' && role.headgear !== 'helmet_frame' && role.headgear !== 'clean_hood' && role.headgear !== 'fur_hood') {
      headGeos.push(Geom.box(px(headS + 0.4), px(1.4 * hs), px(headS + 0.4), 0, px(headS - 0.65 * hs), px(-0.1), c.hair));
      headGeos.push(Geom.box(px(headS + 0.4), px(5.0 * hs), px(1.1 * hs), 0, px(4.5 * hs), px(-(hz - 0.1)), c.hair));
    }

    addHeadgearDetails(headGeos, role.headgear, headS, hs, c);
    add('head', [0, neckY, 0], headGeos, 'head');

    var tris = 0;
    parts.forEach(function (p) { tris += p.geometry.index.count / 3; });

    var res = {
      parts: parts,
      tris: tris,
      height: px(neckY + headS),
      role: role,
      bodyStyle: bodyStyle
    };
    cache[cacheKey] = res;
    return res;
  }

  function addOutfitDetails(geos, o, H, c) {
    if (o === 'belt' || o === 'tunic') {
      geos.push(Geom.box(px(8.35), px(1.4), px(4.3), 0, px(H * 0.16), 0, c.shoes));
      geos.push(Geom.box(px(1.6), px(1.6), px(0.5), 0, px(H * 0.16), px(2.15), c.accent));
    } else if (o === 'apron') {
      geos.push(Geom.box(px(8.35), px(1.2), px(4.3), 0, px(H * 0.22), 0, c.shoes));
      geos.push(Geom.box(px(6.2), px(H * 0.72), px(0.55), 0, px(H * 0.24), px(2.15), c.accent));
    } else if (o === 'vest') {
      geos.push(Geom.box(px(8.35), px(H * 0.68), px(4.35), 0, px(H * 0.56), 0, c.accent, { shade: 0.95 }));
      geos.push(Geom.box(px(1.8), px(H * 0.70), px(0.25), 0, px(H * 0.56), px(2.22), c.shirt));
    } else if (o === 'overalls') {
      geos.push(Geom.box(px(8.35), px(H * 0.52), px(4.3), 0, px(H * 0.26), 0, c.pants));
      geos.push(Geom.box(px(1.1), px(H * 0.44), px(0.4), px(-2.1), px(H * 0.72), px(2.1), c.pants));
      geos.push(Geom.box(px(1.1), px(H * 0.44), px(0.4), px(2.1), px(H * 0.72), px(2.1), c.pants));
    } else if (o === 'hi_vis') {
      geos.push(Geom.box(px(8.4), px(1.3), px(4.4), 0, px(H * 0.56), 0, c.accent, { shade: 1.0 }));
      geos.push(Geom.box(px(8.4), px(1.3), px(4.4), 0, px(H * 0.24), 0, c.accent, { shade: 1.0 }));
    } else if (o === 'stripe') {
      geos.push(Geom.box(px(8.2), px(1.2), px(4.2), 0, px(H * 0.68), 0, c.accent));
      geos.push(Geom.box(px(8.2), px(1.2), px(4.2), 0, px(H * 0.36), 0, c.accent));
    } else if (o === 'doctor_coat') {
      geos.push(Geom.box(px(1.6), px(H * 0.88), px(0.35), 0, px(H * 0.48), px(2.12), c.pants));
      geos.push(Geom.box(px(1.8), px(0.6), px(0.35), px(2.0), px(H * 0.72), px(2.18), c.accent));
      geos.push(Geom.box(px(0.6), px(1.8), px(0.35), px(2.0), px(H * 0.72), px(2.18), c.accent));
    } else if (o === 'hazmat') {
      geos.push(Geom.box(px(8.4), px(1.2), px(4.4), 0, px(H * 0.24), 0, c.accent));
      geos.push(Geom.box(px(2.4), px(2.0), px(0.45), 0, px(H * 0.66), px(2.15), c.accent));
    } else if (o === 'military' || o === 'coat') {
      geos.push(Geom.box(px(8.35), px(1.3), px(4.3), 0, px(H * 0.22), 0, c.shoes));
      geos.push(Geom.box(px(0.85), px(0.85), px(0.35), px(-1.4), px(H * 0.64), px(2.14), c.accent));
      geos.push(Geom.box(px(0.85), px(0.85), px(0.35), px(1.4), px(H * 0.64), px(2.14), c.accent));
    } else if (o === 'armor_plate') {
      geos.push(Geom.box(px(6.8), px(H * 0.58), px(0.75), 0, px(H * 0.58), px(2.2), c.accent));
    } else if (o === 'tech_jacket' || o === 'hoodie') {
      geos.push(Geom.box(px(0.75), px(H * 0.88), px(0.35), 0, px(H * 0.5), px(2.14), c.accent));
      geos.push(Geom.box(px(5.8), px(2.2), px(1.5), 0, px(H * 0.88), px(-2.6), c.shirt, { shade: 0.9 }));
    } else if (o === 'sci_suit' || o === 'fusion_suit') {
      geos.push(Geom.box(px(3.6), px(2.2), px(0.55), 0, px(H * 0.64), px(2.18), c.accent));
      geos.push(Geom.box(px(8.35), px(1.2), px(4.3), 0, px(H * 0.22), 0, c.pants));
    } else if (o === 'captain_cape' || o === 'eden_robe') {
      geos.push(Geom.box(px(9.2), px(H * 1.45), px(0.7), 0, px(H * 0.22), px(-2.35), c.accent, { shade: 0.92 }));
      geos.push(Geom.box(px(8.35), px(1.1), px(4.3), 0, px(H * 0.22), 0, c.accent));
    } else if (o === 'robe') {
      geos.push(Geom.box(px(9.2), px(5.4), px(5.2), 0, px(-0.6), 0, c.shirt, { shade: 0.92 }));
      geos.push(Geom.box(px(8.4), px(1.2), px(4.35), 0, px(H * 0.28), 0, c.accent));
    } else if (o === 'suit_tie') {
      geos.push(Geom.box(px(1.2), px(H * 0.66), px(0.35), 0, px(H * 0.56), px(2.14), c.accent));
    }
  }

  function addBackPropDetails(geos, prop, H, c) {
    if (!prop || prop === 'none') return;
    if (prop === 'basket' || prop === 'ore_basket') {
      geos.push(Geom.box(px(5.6), px(7.2), px(3.4), 0, px(H * 0.52), px(-3.7), c.shoes));
      if (prop === 'ore_basket') {
        geos.push(Geom.box(px(4.4), px(1.5), px(2.4), 0, px(H * 0.88), px(-3.7), c.accent));
      }
    } else if (prop === 'crate') {
      geos.push(Geom.box(px(6.4), px(7.8), px(4.2), 0, px(H * 0.54), px(-4.1), c.accent));
    } else if (prop === 'logs') {
      geos.push(Geom.box(px(8.4), px(2.2), px(2.2), 0, px(H * 0.64), px(-3.2), c.shoes));
      geos.push(Geom.box(px(8.4), px(2.2), px(2.2), 0, px(H * 0.40), px(-3.2), c.accent));
    } else if (prop === 'quiver') {
      geos.push(Geom.box(px(2.0), px(8.8), px(2.0), px(1.5), px(H * 0.58), px(-3.0), c.accent));
    } else if (prop === 'toolpack' || prop === 'ammo_pack') {
      geos.push(Geom.box(px(5.4), px(6.2), px(2.8), 0, px(H * 0.48), px(-3.4), c.shoes));
    } else if (prop === 'tank_small' || prop === 'oxygen_pack' || prop === 'bio_pack') {
      geos.push(Geom.box(px(2.2), px(7.6), px(2.4), px(-1.6), px(H * 0.54), px(-3.3), c.hat));
      geos.push(Geom.box(px(2.2), px(7.6), px(2.4), px(1.6), px(H * 0.54), px(-3.3), c.hat));
      if (prop === 'bio_pack') {
        geos.push(Geom.box(px(2.6), px(4.0), px(0.7), 0, px(H * 0.54), px(-4.6), c.accent));
      }
    } else if (prop === 'antenna_pack') {
      geos.push(Geom.box(px(5.2), px(6.2), px(2.4), 0, px(H * 0.52), px(-3.2), c.pants));
      geos.push(Geom.box(px(0.55), px(5.6), px(0.55), px(1.8), px(H * 1.02), px(-3.2), c.accent));
    } else if (prop === 'jetpack') {
      geos.push(Geom.box(px(2.5), px(7.8), px(3.0), px(-1.9), px(H * 0.54), px(-3.5), c.pants));
      geos.push(Geom.box(px(2.5), px(7.8), px(3.0), px(1.9), px(H * 0.54), px(-3.5), c.pants));
      geos.push(Geom.box(px(1.6), px(1.3), px(1.6), px(-1.9), px(H * 0.14), px(-3.5), c.accent));
      geos.push(Geom.box(px(1.6), px(1.3), px(1.6), px(1.9), px(H * 0.14), px(-3.5), c.accent));
    }
  }

  function addHeadgearDetails(geos, type, S, hs, c) {
    if (!type || type === 'none' || type === 'classic_hair') return;
    var hz = S * 0.5;
    if (type === 'headband_cloth') {
      geos.push(Geom.box(px(S + 0.65), px(1.4 * hs), px(S + 0.65), 0, px(S - 1.4 * hs), 0, c.hat));
    } else if (type === 'cap_cloth' || type === 'medieval_cap') {
      geos.push(Geom.box(px(S + 0.8), px(1.8 * hs), px(S + 0.8), 0, px(S + 0.3 * hs), 0, c.hat));
      geos.push(Geom.box(px(S * 0.72), px(1.4 * hs), px(S * 0.72), 0, px(S + 1.8 * hs), 0, c.hat, { shade: 0.94 }));
    } else if (type === 'straw_hat' || type === 'felt_hat') {
      geos.push(Geom.box(px(S + 3.2 * hs), px(0.85 * hs), px(S + 3.2 * hs), 0, px(S + 0.25 * hs), 0, c.hat));
      geos.push(Geom.box(px(S * 0.82), px(2.5 * hs), px(S * 0.82), 0, px(S + 1.9 * hs), 0, c.hat, { shade: 0.92 }));
    } else if (type === 'chef_hat') {
      geos.push(Geom.box(px(S + 0.4), px(1.5 * hs), px(S + 0.4), 0, px(S + 0.5 * hs), 0, c.hat));
      geos.push(Geom.box(px(S + 1.4 * hs), px(3.2 * hs), px(S + 1.4 * hs), 0, px(S + 2.8 * hs), 0, c.hat));
    } else if (type === 'fur_hood' || type === 'clean_hood') {
      var r = 1.25 * hs;
      geos.push(Geom.box(px(S + r * 2), px(r * 1.2), px(S + r * 1.6), 0, px(S + r * 0.45), px(-0.1), c.hat));
      geos.push(Geom.box(px(r), px(S + r * 0.3), px(S + r * 1.4), px(-(hz + r * 0.5)), px(hz), px(-0.1), c.hat));
      geos.push(Geom.box(px(r), px(S + r * 0.3), px(S + r * 1.4), px(hz + r * 0.5), px(hz), px(-0.1), c.hat));
      geos.push(Geom.box(px(S + r * 1.8), px(S + r * 0.3), px(r), 0, px(hz), px(-(hz + r * 0.5)), c.hat));
    } else if (type === 'goggle_band') {
      geos.push(Geom.box(px(2.4 * hs), px(1.6 * hs), px(0.9 * hs), px(-1.9 * hs), px(S - 0.5 * hs), px(hz + 0.45), c.hat));
      geos.push(Geom.box(px(2.4 * hs), px(1.6 * hs), px(0.9 * hs), px(1.9 * hs), px(S - 0.5 * hs), px(hz + 0.45), c.hat));
    } else if (type === 'braids_band') {
      geos.push(Geom.box(px(S + 0.7), px(1.9 * hs), px(S + 0.7), 0, px(S - 0.2 * hs), 0, c.hat));
      geos.push(Geom.box(px(1.4 * hs), px(5.4 * hs), px(1.4 * hs), px(-(hz + 0.7 * hs)), px(3.0 * hs), px(0.3), c.hair));
      geos.push(Geom.box(px(1.4 * hs), px(5.4 * hs), px(1.4 * hs), px(hz + 0.7 * hs), px(3.0 * hs), px(0.3), c.hair));
    } else if (type === 'sailor_cap') {
      geos.push(Geom.box(px(S + 1.2 * hs), px(1.9 * hs), px(S + 1.2 * hs), 0, px(S + 0.9 * hs), 0, c.hat));
      geos.push(Geom.box(px(S + 0.6), px(0.8 * hs), px(S + 0.6), 0, px(S + 0.1 * hs), 0, c.hair));
    } else if (type === 'hard_hat' || type === 'miner_lamp') {
      geos.push(Geom.box(px(S + 1.1 * hs), px(2.3 * hs), px(S + 1.1 * hs), 0, px(S + 0.5 * hs), 0, c.hat));
      geos.push(Geom.box(px(S + 0.5 * hs), px(0.65 * hs), px(1.8 * hs), 0, px(S - 0.4 * hs), px(hz + 0.85 * hs), c.hat));
      if (type === 'miner_lamp') {
        geos.push(Geom.box(px(2.0 * hs), px(1.4 * hs), px(1.0 * hs), 0, px(S + 0.8 * hs), px(hz + 0.85 * hs), c.accent, { shade: 1.0 }));
      }
    } else if (type === 'officer_cap' || type === 'baseball_cap') {
      geos.push(Geom.box(px(S + 0.9 * hs), px(1.9 * hs), px(S + 0.9 * hs), 0, px(S + 0.5 * hs), 0, c.hat));
      geos.push(Geom.box(px(S * 0.88), px(0.6 * hs), px(2.3 * hs), 0, px(S - 0.4 * hs), px(hz + 1.1 * hs), c.hat, { shade: 0.72 }));
      if (type === 'officer_cap') {
        geos.push(Geom.box(px(1.5 * hs), px(1.1 * hs), px(0.35), 0, px(S + 0.7 * hs), px(hz + 0.55 * hs), c.accent));
      }
    } else if (type === 'nurse_cap') {
      geos.push(Geom.box(px(S * 0.68), px(2.1 * hs), px(1.8 * hs), 0, px(S + 1.0 * hs), px(0.4), c.hat));
      geos.push(Geom.box(px(1.5 * hs), px(0.45 * hs), px(0.3), 0, px(S + 1.0 * hs), px(1.35 * hs), c.accent));
      geos.push(Geom.box(px(0.45 * hs), px(1.5 * hs), px(0.3), 0, px(S + 1.0 * hs), px(1.35 * hs), c.accent));
    } else if (type === 'headset') {
      geos.push(Geom.box(px(1.1 * hs), px(2.8 * hs), px(2.4 * hs), px(-(hz + 0.55 * hs)), px(hz), 0, c.accent));
      geos.push(Geom.box(px(1.1 * hs), px(2.8 * hs), px(2.4 * hs), px(hz + 0.55 * hs), px(hz), 0, c.accent));
    } else if (type === 'visor_band') {
      geos.push(Geom.box(px(S + 0.6), px(0.95 * hs), px(0.75 * hs), 0, px(S - 0.9 * hs), px(hz + 0.35), c.accent, { shade: 1.0 }));
    } else if (type === 'astro_helmet' || type === 'helmet_frame') {
      var ft = 1.15 * hs;
      geos.push(Geom.box(px(S + ft * 2), px(ft * 1.25), px(S + ft * 2), 0, px(S + ft * 0.5), 0, c.hat));
      geos.push(Geom.box(px(ft), px(S + ft), px(S + ft * 2), px(-(hz + ft * 0.5)), px(hz), 0, c.hat));
      geos.push(Geom.box(px(ft), px(S + ft), px(S + ft * 2), px(hz + ft * 0.5), px(hz), 0, c.hat));
      geos.push(Geom.box(px(S + ft * 2), px(S + ft), px(ft), 0, px(hz), px(-(hz + ft * 0.5)), c.hat));
      if (type === 'astro_helmet') {
        geos.push(Geom.box(px(0.6 * hs), px(3.2 * hs), px(0.6 * hs), px(hz * 0.85), px(S + 2.4 * hs), px(-0.6), c.accent));
      }
    } else if (type === 'cyber_crown' || type === 'halo_crown') {
      geos.push(Geom.box(px(S * 0.80), px(0.8 * hs), px(S * 0.80), 0, px(S + 1.8 * hs), 0, c.accent, { shade: 1.0 }));
    } else if (type === 'mortarboard') {
      geos.push(Geom.box(px(S * 0.88), px(1.3 * hs), px(S * 0.88), 0, px(S + 0.5 * hs), 0, c.hat));
      geos.push(Geom.box(px(S + 3.4 * hs), px(0.6 * hs), px(S + 3.4 * hs), 0, px(S + 1.45 * hs), 0, c.hat));
      geos.push(Geom.box(px(0.55 * hs), px(2.4 * hs), px(0.55 * hs), px(hz + 1.2 * hs), px(S + 0.2 * hs), px(0.9), c.accent));
    } else if (type === 'wizard_hat') {
      geos.push(Geom.box(px(S + 3.4 * hs), px(0.75 * hs), px(S + 3.4 * hs), 0, px(S + 0.25 * hs), 0, c.hat));
      geos.push(Geom.box(px(S * 0.72), px(2.5 * hs), px(S * 0.72), 0, px(S + 1.8 * hs), 0, c.hat));
      geos.push(Geom.box(px(S * 0.36), px(2.2 * hs), px(S * 0.36), 0, px(S + 4.0 * hs), 0, c.hat));
    }
  }

  return { build: build, P: P };
})();
