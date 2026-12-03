/* 方块人（Minecraft 风格）程序化建模
 *
 * 比例沿用 Minecraft 皮肤像素：头 8×8×8、躯干 8×12×4、四肢 4×12×4，
 * 整高一格 = 0.056m，总高 32px ≈ 1.79m。
 * 全部为顶点色盒子，单角色约 100 三角面，无贴图依赖（只有一张 32² 噪点做像素质感）。
 */
window.Blockman = (function () {
  'use strict';

  var P = 0.056; // 1 皮肤像素 = 0.056m

  /* ---------------- 角色方案 ---------------- */
  var VARIANTS = [
    {
      id: 'farmer', name: '农夫', tag: '草帽 · 麻布衣 · 束脚裤', weight: 3,
      skin: '#e2b184', hair: '#4a3324', shirt: '#c3a066', sleeve: '#b18c53',
      pants: '#6f5b41', shoes: '#3d3126', belt: '#4a3a28',
      hat: { brim: '#dcbb72', crown: '#cbab63', brimW: 10.8, crownW: 6.4, crownH: 2.6, brimY: 8.3 }
    },
    {
      id: 'guard', name: '卫兵', tag: '铁盔 · 蓝罩袍 · 护鼻', weight: 1,
      skin: '#dcab81', hair: '#38271b', shirt: '#3f5c7c', sleeve: '#8d99a5',
      pants: '#4b4139', shoes: '#2d2721', belt: '#6d5a3c',
      hat: { brim: '#8d97a0', crown: '#9aa5ae', brimW: 9.0, crownW: 8.4, crownH: 3.2, brimY: 5.05 },
      noseGuard: true
    },
    {
      id: 'housewife', name: '农妇', tag: '盘发 · 亚麻长裙', weight: 2,
      skin: '#e8bd92', hair: '#6a4527', shirt: '#b25a33', sleeve: '#93472a',
      skirt: '#8f4526', pants: '#6d5a41', shoes: '#43342a', belt: '#7a5a33',
      dress: true
    },
    {
      id: 'elder', name: '老者', tag: '白发 · 灰斗篷 · 长须', weight: 1,
      skin: '#d8ac8e', hair: '#e2ded4', shirt: '#6c6a5b', sleeve: '#605e50',
      pants: '#544f3f', shoes: '#393530', belt: '#4d4636',
      cloak: '#5a5a4c', beard: true
    },
    {
      id: 'child', name: '孩童', tag: '短打 · 小个子（0.7 倍）', weight: 2,
      skin: '#eec49b', hair: '#5b3a22', shirt: '#7fa06a', sleeve: '#71915d',
      pants: '#6d6250', shoes: '#3f352b', belt: '#5c5136',
      scale: 0.70
    },
    {
      id: 'smith', name: '工匠', tag: '皮围裙 · 布帽 · 粗手', weight: 2,
      skin: '#d8a67c', hair: '#2e2118', shirt: '#8a6a49', sleeve: '#7c5f41',
      pants: '#4d4335', shoes: '#332f29', belt: '#3f362a',
      hat: { brim: '#4c3d2e', crown: '#5b4a37', brimW: 8.8, crownW: 8.2, crownH: 1.8, brimY: 7.3 },
      apron: '#6d4f36'
    }
  ];

  var cache = {};

  /* ---------------- 建模 ---------------- */
  function build(v) {
    if (cache[v.id]) return cache[v.id];

    var parts = [];
    var px = function (n) { return n * P; };

    function add(key, pivotPx, geos, swing) {
      parts.push({
        key: key,
        geometry: Geom.merge(geos),
        pivot: [px(pivotPx[0]), px(pivotPx[1]), px(pivotPx[2])],
        swing: swing
      });
    }

    /* 腿：枢轴在胯部（y=12px），裤腿向下 9px，鞋 3px */
    ['L', 'R'].forEach(function (side) {
      var sx = side === 'L' ? -1 : 1;
      add('leg' + side, [sx * 2, 12, 0], [
        Geom.box(px(4), px(1.6), px(4), 0, px(0.8), 0, v.pants),           // 髋部补块，抬腿不露缝
        Geom.box(px(4), px(9), px(4), 0, px(-4.5), 0, v.pants),
        Geom.box(px(4.2), px(3), px(4.5), 0, px(-10.4), px(0.12), v.shoes)
      ], 'leg' + side);
    });

    /* 手臂：枢轴在肩（y=22px），上 5px 袖、下 7px 皮肤 */
    ['L', 'R'].forEach(function (side) {
      var sx = side === 'L' ? -1 : 1;
      // 枢轴放在肩内侧上角，甩臂时手臂内侧面始终贴着身体，不会裂开
      add('arm' + side, [sx * 4, 24, 0], [
        Geom.box(px(4), px(1.4), px(4), sx * px(2), px(-0.7), 0, v.sleeve),
        Geom.box(px(4), px(5), px(4), sx * px(2), px(-3.6), 0, v.sleeve),
        Geom.box(px(3.8), px(6.6), px(3.8), sx * px(2), px(-9.4), 0, v.skin)
      ], 'arm' + side);
    });

    /* 躯干：枢轴在腰（y=12px） */
    var torsoGeos = [];
    if (v.dress) {
      torsoGeos.push(Geom.box(px(8), px(10), px(4), 0, px(7), 0, v.shirt));
      torsoGeos.push(Geom.box(px(9.4), px(6), px(5.4), 0, px(-1), 0, v.skirt || v.shirt));
      torsoGeos.push(Geom.box(px(8.3), px(1.3), px(4.2), 0, px(1.2), 0, v.belt || v.shirt));
      torsoGeos.push(Geom.box(px(8.35), px(1.1), px(4.35), 0, px(11.3), 0, v.shirt, { shade: 0.76 })); // 领口
    } else {
      torsoGeos.push(Geom.box(px(8), px(12), px(4), 0, px(6), 0, v.shirt));
      torsoGeos.push(Geom.box(px(8.3), px(1.4), px(4.2), 0, px(1.4), 0, v.belt || v.shirt));
      torsoGeos.push(Geom.box(px(8.35), px(1.1), px(4.35), 0, px(11.2), 0, v.shirt, { shade: 0.76 })); // 领口
      // 衣摆一点点深色，避免上下身糊成一块
      torsoGeos.push(Geom.box(px(8.05), px(0.8), px(4.05), 0, px(0.4), 0, v.shirt, { shade: 0.86 }));
    }
    if (v.apron) {
      torsoGeos.push(Geom.box(px(6.4), px(9), px(0.5), 0, px(2.4), px(2.15), v.apron));
    }
    if (v.cloak) {
      torsoGeos.push(Geom.box(px(9.6), px(20), px(0.8), 0, px(0), px(-2.35), v.cloak, { shade: 0.92 }));
    }
    add('torso', [0, 12, 0], torsoGeos, 'torso');

    /* 头：枢轴在脖子（y=24px） */
    var headGeos = [Geom.box(px(8), px(8), px(8), 0, px(4), 0, v.skin)];

    if (v.hair) {
      headGeos.push(Geom.box(px(8.4), px(1.5), px(8.4), 0, px(7.35), px(-0.1), v.hair));
      headGeos.push(Geom.box(px(8.4), px(5.2), px(1.2), 0, px(4.6), px(-3.9), v.hair));
      if (v.dress) { // 女角色：后脑发髻
        headGeos.push(Geom.box(px(3.4), px(3.4), px(3.4), 0, px(6.6), px(-4.4), v.hair));
      }
    }

    // 眼睛：白底 + 深色瞳孔
    [-1, 1].forEach(function (sx) {
      headGeos.push(Geom.box(px(1.8), px(1.9), px(0.45), px(sx * 2), px(4.7), px(4.02), '#f4f1e7', { shade: 1.0 }));
      headGeos.push(Geom.box(px(0.95), px(1.25), px(0.5), px(sx * 2), px(4.62), px(4.16), '#2a2830'));
    });
    // 嘴
    headGeos.push(Geom.box(px(2.0), px(0.65), px(0.45), 0, px(2.35), px(4.04), '#8d5647'));

    if (v.beard) {
      headGeos.push(Geom.box(px(4.4), px(2.8), px(0.8), 0, px(1.3), px(4.1), v.hair, { shade: 0.88 }));
    }

    if (v.hat) {
      var h = v.hat;
      headGeos.push(Geom.box(px(h.brimW), px(0.85), px(h.brimW), 0, px(h.brimY), 0, h.brim));
      headGeos.push(Geom.box(px(h.crownW), px(h.crownH), px(h.crownW), 0, px(h.brimY + 0.42 + h.crownH / 2), 0, h.crown));
    }
    if (v.noseGuard) {
      headGeos.push(Geom.box(px(1.3), px(3.4), px(0.7), 0, px(3.4), px(4.15), '#9aa5ae', { shade: 0.9 }));
    }
    add('head', [0, 24, 0], headGeos, 'head');

    var tris = 0;
    parts.forEach(function (p) { tris += p.geometry.index.count / 3; });

    var result = { parts: parts, tris: tris, height: 32 * P * (v.scale || 1), variant: v };
    cache[v.id] = result;
    return result;
  }

  function totalTris() {
    var set = {};
    VARIANTS.forEach(function (v) { set[v.id] = build(v).tris; });
    return set;
  }

  return { VARIANTS: VARIANTS, build: build, totalTris: totalTris, P: P };
})();
