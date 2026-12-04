/**
 * @file ui/presets.js
 * @description 纯道路实验室 v4.0 全随机双时代预设：
 * - 同一 seed 100% 确定性复现；每次点击「🎲 刷新随机城市」均重新随机：
 *   1. 外围资源点数量（3~6个）、非均匀方位角（告别固定三角形！）、错落距离与资源类型；
 *   2. 张量场骨架流派（多轴斜交网格 / 放射混合 / 走廊轴带）、场源数量、位置与旋转角；
 *   3. 噪声曲率、早期优先扩张走廊顺序、城墙非圆长轴倾角与现代高速环线椭率；
 * - 同时严守不变约束：中世纪中心密外围疏；现代主中心永远最大、后期涌现 2~4 个随机副中心。
 * @version 4.0.0
 */
(function () {
  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * 生成非均匀、非等边三角形的随机方位角列表（保证任意两点夹角 >= minGapRad）。
   */
  function pickNonUniformAngles(rng, count, minGapRad) {
    const angles = [];
    let guard = 0;
    while (angles.length < count && guard < 400) {
      guard++;
      const a = rng() * Math.PI * 2 - Math.PI;
      let ok = true;
      for (const prev of angles) {
        let diff = Math.abs(a - prev);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        if (diff < minGapRad) { ok = false; break; }
      }
      if (ok) angles.push(a);
    }
    // 若极端情况下未凑齐，均匀补齐并加随机抖动
    while (angles.length < count) {
      angles.push(-Math.PI + (angles.length / count) * Math.PI * 2 + (rng() - 0.5) * 0.25);
    }
    return angles;
  }

  const MEDIEVAL_POOL = [
    { role: 'mining', label: '⛏ 采石工坊小村' },
    { role: 'forestry', label: '🌲 伐木林村' },
    { role: 'mixed', label: '🏘 农贸集市小村' },
    { role: 'mixed', label: '🌾 河谷磨坊村' },
    { role: 'mining', label: '⚒ 铁匠矿村' },
    { role: 'forestry', label: '🐑 牧场庄园村' },
  ];

  const MODERN_REQUIRED = [
    { role: 'mining', label: '⛏ 矿业小镇' },
    { role: 'forestry', label: '🌲 林业小镇' },
    { role: 'oil', label: '🛢 石油小镇' },
  ];

  const MODERN_EXTRA_POOL = [
    { role: 'mixed', label: '📦 物流枢纽镇' },
    { role: 'mining', label: '⚙ 重工冶炼镇' },
    { role: 'forestry', label: '🌿 农垦加工镇' },
  ];

  window.ROAD_LAB_PRESETS = {
    medieval: {
      name: '中世纪古城路网（全随机资源与张量场 + 中心密外围疏）',
      noise: 0.44,
      bounds: { halfW: 2150, halfH: 1800 },
      roadParams: { majorSep: 96, arterialSep: 54, minorSep: 28 },
      defaultZoom: 0.50,
      setup(field) {
        const rng = mulberry32(field.seed * 131 + 17);
        field.clear();
        field.isMedieval = true;
        field.highwayPull = 0;

        // 1. 随机噪声曲率（0.36 ~ 0.50）与城墙长轴倾角
        field.noiseAmount = Number((0.36 + rng() * 0.14).toFixed(2));
        field.wallAxisAngle = rng() * Math.PI;
        field.wallSidesCount = 8 + Math.floor(rng() * 5); // 8~12 边随机非圆城墙

        // 2. 主城核心（不变：永远为最大中心）
        field.addHub(0, 0, 580, 1.0, { role: 'main', label: '🏰 古城核心', startT: 0 });

        // 3. 随机 3~6 个外围资源小村（非均匀角度 + 错落距离，彻底告别固定布局）
        const ovCount = field.morphParams && field.morphParams.resourceCountOverride;
        const resCount = (ovCount && ovCount >= 3 && ovCount <= 6) ? ovCount : (3 + Math.floor(rng() * 4));
        const angles = pickNonUniformAngles(rng, resCount, 0.76); // >= 43.5°
        const pool = MEDIEVAL_POOL.slice();
        for (let i = 0; i < resCount; i++) {
          const pickIdx = Math.floor(rng() * pool.length);
          const tpl = pool.splice(pickIdx, 1)[0] || MEDIEVAL_POOL[i % MEDIEVAL_POOL.length];
          const dist = 740 + rng() * 440; // 740m ~ 1180m 错落分布
          const hx = Math.round(Math.cos(angles[i]) * dist);
          const hy = Math.round(Math.sin(angles[i]) * dist);
          const rad = 225 + Math.round(rng() * 45);
          field.addHub(hx, hy, rad, 0.86, { role: tpl.role, label: tpl.label, startT: 0.28 + i * 0.05 });
          // 为每个随机小村配置独立倾角的本地张量网格
          field.addGrid(hx, hy, 310 + rng() * 60, 1.55, (rng() - 0.5) * 90);
        }
        field.resourceCount = resCount;

        // 4. 随机张量场骨架流派（有机多角拼贴 vs 偏心放射广场混合）
        const useRadialCore = rng() < 0.42;
        field.archetypeName = useRadialCore ? '偏心放射广场 + 有机窄巷' : '多朝向有机古街拼贴';
        if (useRadialCore) {
          const rx = (rng() - 0.5) * 140, ry = (rng() - 0.5) * 140;
          field.addRadial(rx, ry, 280 + rng() * 80, 1.8);
        }
        const coreGrids = 4 + Math.floor(rng() * 3); // 4~6 个城内斜交网格场源
        for (let i = 0; i < coreGrids; i++) {
          const a = (i / coreGrids) * Math.PI * 2 + (rng() - 0.5) * 0.55;
          const r = 130 + rng() * 220;
          field.addGrid(
            Math.round(Math.cos(a) * r),
            Math.round(Math.sin(a) * r),
            300 + Math.round(rng() * 110),
            1.5 + rng() * 0.25,
            Math.round((rng() - 0.5) * 90)
          );
        }
      },
    },

    modern: {
      name: '现代 15km 多中心路网（全随机资源/张量场 + 主中心最大与副中心涌现）',
      noise: 0.12,
      bounds: { halfW: 7500, halfH: 7500 },
      roadParams: { majorSep: 175, arterialSep: 92, minorSep: 50 },
      defaultZoom: 0.14,
      setup(field) {
        const rng = mulberry32(field.seed * 197 + 53);
        field.clear();
        field.isMedieval = false;

        // 1. 随机噪声曲率（0.08 ~ 0.18）
        field.noiseAmount = Number((0.08 + rng() * 0.10).toFixed(2));

        // 2. 主城核心（不变：永远为最大主中心！）
        field.addHub(0, 0, 1950, 1.0, { role: 'main', label: '🏙 主城核心（最大中心）', startT: 0 });

        // 3. 随机 3~6 个远郊资源小镇（非均匀方位角 + 3.4km~5.4km 错落距离，彻底告别固定三角形！）
        const ovCount = field.morphParams && field.morphParams.resourceCountOverride;
        const resCount = (ovCount && ovCount >= 3 && ovCount <= 6) ? ovCount : (3 + Math.floor(rng() * 4));
        const angles = pickNonUniformAngles(rng, resCount, 0.78); // >= 44.7°
        const townList = MODERN_REQUIRED.slice();
        const extraPool = MODERN_EXTRA_POOL.slice();
        while (townList.length < resCount && extraPool.length) {
          const idx = Math.floor(rng() * extraPool.length);
          townList.push(extraPool.splice(idx, 1)[0]);
        }
        // 打乱顺序，让哪类资源在哪个方位完全随机
        for (let i = townList.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          const tmp = townList[i]; townList[i] = townList[j]; townList[j] = tmp;
        }

        for (let i = 0; i < resCount; i++) {
          const tpl = townList[i];
          const dist = 4150 + rng() * 1550; // 3.45km ~ 5.40km 错落分布
          const hx = Math.round(Math.cos(angles[i]) * dist);
          const hy = Math.round(Math.sin(angles[i]) * dist);
          const rad = 820 + Math.round(rng() * 140);
          field.addHub(hx, hy, rad, 0.92, { role: tpl.role, label: tpl.label, startT: 0.34 + i * 0.05 });
          const satDeg = Math.round((rng() - 0.5) * 90);
          field.addGrid(hx, hy, 780 + Math.round(rng() * 180), 1.5, satDeg);
          field.addGrid(hx + Math.round((rng() - 0.5) * 320), hy + Math.round((rng() - 0.5) * 320), 680, 1.55, satDeg + Math.round((rng() < 0.5 ? 1 : -1) * (18 + rng() * 24)));
        }
        field.resourceCount = resCount;

        // 4. 随机现代张量场流派（3 大流派：多轴拼贴 / 环城放射混合 / 走廊轴带扩张）
        const archRoll = rng();
        const baseDeg = Math.round((rng() - 0.5) * 90);
        if (archRoll < 0.36) {
          field.archetypeName = '狂热运输2多轴斜交拼贴';
          field.addGrid(0, 0, 1450, 1.35, baseDeg);
          const ringGrids = 5 + Math.floor(rng() * 3);
          for (let i = 0; i < ringGrids; i++) {
            const a = (i / ringGrids) * Math.PI * 2 + (rng() - 0.5) * 0.48;
            const r = 1350 + rng() * 1150;
            field.addGrid(
              Math.round(Math.cos(a) * r),
              Math.round(Math.sin(a) * r),
              1150 + Math.round(rng() * 350),
              1.35 + rng() * 0.18,
              Math.round((rng() - 0.5) * 90)
            );
          }
        } else if (archRoll < 0.68) {
          field.archetypeName = '放射环城 + 外围多向网格';
          field.addRadial((rng() - 0.5) * 280, (rng() - 0.5) * 280, 1250 + Math.round(rng() * 300), 1.55);
          const ringGrids = 5 + Math.floor(rng() * 3);
          for (let i = 0; i < ringGrids; i++) {
            const a = (i / ringGrids) * Math.PI * 2 + (rng() - 0.5) * 0.45;
            const r = 1550 + rng() * 1100;
            field.addGrid(
              Math.round(Math.cos(a) * r),
              Math.round(Math.sin(a) * r),
              1200 + Math.round(rng() * 320),
              1.4,
              Math.round((rng() - 0.5) * 90)
            );
          }
        } else {
          field.archetypeName = '资源走廊轴带 + 拼贴网格';
          const axisDeg = Math.round((angles[0] * 180) / Math.PI);
          field.addGrid(0, 0, 1550, 1.32, axisDeg);
          for (let i = 0; i < Math.min(4, resCount); i++) {
            const a = angles[i];
            const r = 1500 + rng() * 850;
            field.addGrid(
              Math.round(Math.cos(a) * r),
              Math.round(Math.sin(a) * r),
              1280 + Math.round(rng() * 260),
              1.38,
              Math.round((a * 180) / Math.PI + (rng() - 0.5) * 30)
            );
          }
          // 补 2 个侧翼有机网格防止单侧断层
          for (let k = 0; k < 2; k++) {
            const a = angles[0] + Math.PI * 0.5 + k * Math.PI + (rng() - 0.5) * 0.4;
            const r = 1600 + rng() * 650;
            field.addGrid(Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r), 1250, 1.4, Math.round((rng() - 0.5) * 90));
          }
        }

        // 5. 随机化高速环线比例与穿城弦线
        field.synthesizeHighways({
          ringRatioX: Number((0.48 + rng() * 0.16).toFixed(2)),
          ringRatioY: Number((0.42 + rng() * 0.16).toFixed(2)),
          extraCoreChord: rng() < 0.65,
        });
      },
    },
  };
})();
