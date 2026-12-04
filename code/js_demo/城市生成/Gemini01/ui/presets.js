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
    era_evolution: {
      name: '单地图中世纪→现代无缝演进（开局固定全部资源点 + 古城保护 + 城外旧郊有机融合）',
      noise: 0.28,
      bounds: { halfW: 7500, halfH: 7500 },
      roadParams: { majorSep: 92, arterialSep: 52, minorSep: 28 },
      modernRoadParams: { majorSep: 175, arterialSep: 92, minorSep: 50 },
      defaultZoom: 0.20,
      setup(field) {
        const rng = mulberry32(field.seed * 251 + 89);
        const terrainMode = field.eraTerrainMode || 'flat';
        field.clear();
        field.eraTerrainMode = terrainMode;
        field.isMedieval = true;
        field.isEraEvolution = true;

        // v8.5 地形演进分支（仅当用户选择「⚓ 海湾山脉」或「🏔 内陆山水(山+湖)」时激活；默认「🌾 纯平原」走下方100%原版代码！）
        if ((terrainMode === 'bay' || terrainMode === 'inland_hills') && field.terrain && field.terrain.bayField) {
          const isBay = terrainMode === 'bay';
          field.noiseAmount = 0.12;
          field._eraInitNoise = 0.12;
          field.highwayPull = 0;
          field.archetypeName = isBay ? '海湾山脉双时代演进' : '内陆山水(山脉+湖泊)演进';

          const bf = field.terrain.bayField;
          bf.generate(isBay ? 'csl_peninsula' : 'inland_hills', field.seed, isBay ? 30 : 24, { centerOnMain: true });

          // 1. 历史主城核（若玩家自选开局点，则仅移动主城核，底图/资源镇/沼泽湖泊 100% 固定不动！）
          const sp0 = (field.customStartSpot && !bf.isRoadBlocked(field.customStartSpot.x, field.customStartSpot.y, 45))
            ? field.customStartSpot : { x: 0, y: 0 };
          if (sp0.x !== 0 || sp0.y !== 0) bf.rebuildLandCorridorsFrom(sp0);
          field.addHub(sp0.x, sp0.y, 740, 1.0, {
            role: 'main',
            era: 'main',
            label: isBay ? '🏰 历史海湾古城核' : '🏰 历史内陆古城核',
            startT: 0,
          });

          // 2. 近郊 3~4 座中世纪资源小村（严格落在可建平原上，绝不掉进海里/湖里/山顶！）
          const medVillages = MEDIEVAL_POOL.slice();
          let medPlaced = 0;
          for (let attempt = 0; attempt < 48 && medPlaced < 4; attempt++) {
            const a = (attempt / 12) * Math.PI * 2 + (rng() - 0.5) * 0.45;
            const dist = 820 + rng() * 440;
            const hx = Math.round(sp0.x + Math.cos(a) * dist);
            const hy = Math.round(sp0.y + Math.sin(a) * dist);
            if (bf.isRoadBlocked(hx, hy, 45)) continue;
            let tooClose = false;
            for (let k = 1; k < field.hubs.length; k++) {
              if (Math.hypot(field.hubs[k].x - hx, field.hubs[k].y - hy) < 580) { tooClose = true; break; }
            }
            if (tooClose) continue;
            const tpl = medVillages[medPlaced % medVillages.length];
            field.addHub(hx, hy, 270 + Math.round(rng() * 50), 0.82, {
              role: tpl.role, era: 'medieval_near', label: tpl.label, startT: 0.24 + medPlaced * 0.04,
            });
            medPlaced++;
          }

          // 3. v9.27 按真实地图自然资源分布场（矿产山边 / 海洋或内陆石油 / 森林 / 肥沃平地农田）精准选址 4 座资源小镇！
          let resSpots = [];
          if (field.resourceMap) {
            field.resourceMap.generate(field);
            resSpots = field.resourceMap.pickResourceTownSpots(field, mainSpot);
          }
          if (resSpots.length >= 2) {
            for (let i = 0; i < resSpots.length; i++) {
              const rs = resSpots[i];
              field.addHub(rs.x, rs.y, 960, 0.92, {
                role: rs.role, era: 'modern_far', label: rs.label, resType: rs.resType, startT: 0.30 + i * 0.05,
              });
            }
            field.resourceCount = resSpots.length;
          } else {
            const satSpots = bf.satSpots || [];
            const inlandNames = ['⛏ 内陆矿业镇', '🛢 石油开采镇', '🌲 林业小镇', '🌾 农垦小镇'];
            const roles = ['mining', 'oil', 'forestry', 'agri'];
            for (let i = 0; i < satSpots.length; i++) {
              field.addHub(satSpots[i].x, satSpots[i].y, 960, 0.92, {
                role: roles[i % roles.length], era: 'modern_far', label: inlandNames[i % inlandNames.length], startT: 0.30 + i * 0.05,
              });
            }
            field.resourceCount = satSpots.length;
          }
          field._eraBaseElementCount = field.basisFields.length;
          field._modernExpansionPlan = {
            historicQuarterAngle: rng() * Math.PI * 2,
            outerGrids: [], // 现代阶段 100% 交由地形主导张量场驱动（海岸/湖岸 + 山麓等高线 + 拉普拉斯平滑）！
            modernNoise: 0.05,
            modernRoadParams: { majorSep: 158, arterialSep: 86, minorSep: 46 },
            modernMorphParams: {
              mainRadiusScale: 1.32,
              mainFalloff: 0.96,
              satRadiusScale: 1.04,
              satFalloff: 1.15,
              funnelStrength: 0.36,
              funnelNearW: 880,
              funnelFarW: 540,
              majorMinD: 0.12,
              arterialMinD: 0.47,
              minorMinD: 0.68,
              sparse3xScale: 2.8,
              sparse4xScale: 4.0,
            },
          };
          if (field.terrain && field.terrain.generateUrbanGreenFeatures) {
            field.terrain.generateUrbanGreenFeatures({ x: 0, y: 0 }, field.seed, bf, false, field.hubs.filter(h => h.era === 'modern_far'));
          }
          field.highwayNet.clear();
          field.highways = field.highwayNet.edges;
          field.interchanges = [];
          return;
        }
        field.noiseAmount = Number((0.24 + rng() * 0.10).toFixed(2));
        field._eraInitNoise = field.noiseAmount;
        field.highwayPull = 0;

        // 1. 主城核心（开局为中世纪古城规模 760m，进入现代后自然扩张，绝不换底图！）
        const spF = field.customStartSpot || { x: 0, y: 0 };
        field.addHub(spF.x, spF.y, 760, 1.0, { role: 'main', era: 'main', label: '🏰 历史主城核', startT: 0 });

        // 2. 近郊 4 个中世纪村庄资源点（1.28km ~ 1.62km，开局即存在，中世纪阶段率先连通）
        const medAngles = pickNonUniformAngles(rng, 4, 0.92);
        const medVillages = MEDIEVAL_POOL.slice();
        for (let i = 0; i < 4; i++) {
          const tpl = medVillages[i];
          const dist = 920 + rng() * 320;
          const hx = Math.round(spF.x + Math.cos(medAngles[i]) * dist);
          const hy = Math.round(spF.y + Math.sin(medAngles[i]) * dist);
          field.addHub(hx, hy, 280 + Math.round(rng() * 60), 0.82, {
            role: tpl.role, era: 'medieval_near', label: tpl.label, startT: 0.24 + i * 0.04,
          });
          field.addGrid(hx, hy, 310, 1.5, Math.round((rng() - 0.5) * 90));
        }

        // 3. 远郊 4~6 个现代大型工业/能源资源点（4.2km ~ 5.5km，开局第 1 天即固定在同一张地图上！绝不凭空刷出！）
        const ovCount = field.morphParams && field.morphParams.resourceCountOverride;
        const resCount = (ovCount && ovCount >= 3 && ovCount <= 6) ? ovCount : (4 + Math.floor(rng() * 3));
        const modAngles = pickNonUniformAngles(rng, resCount, 0.78);
        const townList = MODERN_REQUIRED.slice();
        const extraPool = MODERN_EXTRA_POOL.slice();
        while (townList.length < resCount && extraPool.length) {
          townList.push(extraPool.splice(Math.floor(rng() * extraPool.length), 1)[0]);
        }
        for (let i = 0; i < resCount; i++) {
          const tpl = townList[i];
          const dist = 4200 + rng() * 1400;
          const hx = Math.round(Math.cos(modAngles[i]) * dist);
          const hy = Math.round(Math.sin(modAngles[i]) * dist);
          const satDeg = Math.round((rng() - 0.5) * 90);
          field.addHub(hx, hy, 820 + Math.round(rng() * 140), 0.92, {
            role: tpl.role, era: 'modern_far', label: tpl.label, startT: 0.34 + i * 0.05,
          });
          field.addGrid(hx, hy, 780, 1.5, satDeg);
          field.addGrid(hx + 160, hy - 140, 680, 1.55, satDeg + 28);
        }

        // 4. 中世纪城心有机张量场
        const baseDeg = Math.round((rng() - 0.5) * 90);
        field.addGrid(spF.x, spF.y, 480, 1.38, baseDeg);
        field.addRadial(spF.x + 120 + (rng() - 0.5) * 60, spF.y - 90 + (rng() - 0.5) * 60, 560, 1.45);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + (rng() - 0.5) * 0.55;
          const r = 420 + rng() * 320;
          field.addGrid(Math.round(spF.x + Math.cos(a) * r), Math.round(spF.y + Math.sin(a) * r), 460, 1.45, baseDeg + Math.round((rng() - 0.5) * 75));
        }
        field._eraBaseElementCount = field.basisFields.length;

        // v7.2 双环 12 块全 360° 覆盖重叠张量网格（彻底消灭正东张量盲区 + 外围 2.8~4.2km 僵硬长毛刺！）
        const outerGrids = [];
        // 内郊环（8 扇区全覆盖，每 45° 必有一块有机旋转网格，含正东 0°！）
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + (rng() - 0.5) * 0.24;
          const r = 1580 + rng() * 680;
          outerGrids.push({
            x: Math.round(Math.cos(a) * r),
            y: Math.round(Math.sin(a) * r),
            radius: 1180 + Math.round(rng() * 260),
            decay: 1.35,
            deg: Math.round((i * 23 + (rng() - 0.5) * 35) % 90 - 45),
          });
        }
        // 外郊/廊道过渡环（4 块大半径倾斜网格覆盖 2.9~4.2km，让郊区疏路自然弯曲互联、绝不成笔直毛刺！）
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + 0.4 + (rng() - 0.5) * 0.35;
          const r = 3050 + rng() * 950;
          outerGrids.push({
            x: Math.round(Math.cos(a) * r),
            y: Math.round(Math.sin(a) * r),
            radius: 1550 + Math.round(rng() * 350),
            decay: 1.32,
            deg: Math.round((rng() - 0.5) * 85),
          });
        }
        field.resourceCount = resCount;
        field.archetypeName = '单地图双时代演进';
        field._modernExpansionPlan = {
          outerGrids,
          historicQuarterAngle: rng() * Math.PI * 2,
          modernNoise: Number((0.14 + rng() * 0.04).toFixed(2)),
        };
        if (field.terrain && field.terrain.generateUrbanGreenFeatures) {
          field.terrain.generateUrbanGreenFeatures({ x: 0, y: 0 }, field.seed, null, false, field.hubs.filter(h => h.era === 'modern_far'));
        }
      },
    },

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
        field.isEraEvolution = false;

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

        if (field.terrain && field.terrain.generateUrbanGreenFeatures) {
          field.terrain.generateUrbanGreenFeatures({ x: 0, y: 0 }, field.seed, null, false, field.hubs.filter(h => h.era === 'modern_far'));
        }
        // 5. v5.0 零预烘焙高速：不在 t=0 写死任何高速模板，交由演化中的真实交通需求与拆迁代价场动态涌现
        field.highwayNet.clear();
        field.highways = field.highwayNet.edges;
        field.interchanges = [];
      },
    },
    harbor_city: {
      name: '⚓ 海港城市（地形张量场疏密扩展 · 湾区高速）',
      defaultZoom: 0.135,
      noise: 0.05,
      bounds: { halfW: 6600, halfH: 6600 },
      roadParams: { majorSep: 158, arterialSep: 86, minorSep: 46 },
      setup(field) {
        field.clear();
        field.isMedieval = false;
        field.isEraEvolution = false;
        field.cityScale = 1.0;
        field.highwayPull = 0.0;
        field.archetypeName = '地形主导张量海湾';

        // v8.4 海港专属疏密比例参数（零影响平原模式！）：
        // - 核心区紧凑密集（minorMinD=0.68），外围/内陆/镇间走廊呈现大幅度 3x~4x 稀疏路网（majorMinD=0.14）！
        Object.assign(field.morphParams, {
          mainRadiusScale: 1.32,
          mainFalloff: 0.96,
          satRadiusScale: 1.04,
          satFalloff: 1.16,
          funnelStrength: 0.36,
          funnelNearW: 860,
          funnelFarW: 520,
          majorMinD: 0.12,
          arterialMinD: 0.47,
          minorMinD: 0.68,
          sparse3xScale: 2.8,
          sparse4xScale: 4.0,
        });

        let mainSpot = { x: 200, y: -600 };
        let satSpots = [
          { x: -2800, y: -1200, kind: 'inland' },
          { x: 200, y: -3200, kind: 'inland' },
          { x: 2800, y: -1800, kind: 'coastal' },
        ];
        if (field.terrain && field.terrain.bayField) {
          field.terrain.bayField.generate('san_francisco', field.seed, 28);
          mainSpot = field.terrain.bayField.mainCitySpot || mainSpot;
          if (field.terrain.bayField.satSpots && field.terrain.bayField.satSpots.length) {
            satSpots = field.terrain.bayField.satSpots;
          }
        }

        // 零码头、零火车站、零固定网格：100% 地形主导张量场 + 沿海与内陆均衡连通卫星镇
        const spH = (field.customStartSpot && !(field.terrain && field.terrain.bayField && field.terrain.bayField.isRoadBlocked(field.customStartSpot.x, field.customStartSpot.y, 45)))
          ? field.customStartSpot : mainSpot;
        if (field.customStartSpot && field.terrain && field.terrain.bayField) {
          field.terrain.bayField.rebuildLandCorridorsFrom(spH);
        }
        field.addHub(spH.x, spH.y, 2300, 1.0, {
          role: 'main',
          label: '⚓ 滨海主城核',
          startT: 0,
        });
        // v9.27 海港城市同样按真实资源分布选址（近海油田→滨海石油钻井镇、山边→矿业镇、林区→林业镇、沃土→农垦镇）
        let resSpotsH = [];
        if (field.resourceMap) {
          field.resourceMap.generate(field);
          resSpotsH = field.resourceMap.pickResourceTownSpots(field, spH);
        }
        if (resSpotsH.length >= 2) {
          for (let i = 0; i < resSpotsH.length; i++) {
            const rs = resSpotsH[i];
            field.addHub(rs.x, rs.y, 980, 0.92, {
              role: rs.role, label: rs.label, resType: rs.resType, startT: 0.28 + i * 0.05,
            });
          }
          field.resourceCount = resSpotsH.length;
        } else {
          const inlandNames = ['⛏ 内陆矿业镇', '🛢 石油开采镇', '🌲 滨海林木镇', '🌾 农垦小镇'];
          const roles = ['mining', 'oil', 'forestry', 'agri'];
          for (let i = 0; i < satSpots.length; i++) {
            field.addHub(satSpots[i].x, satSpots[i].y, 980, 0.92, {
              role: roles[i % roles.length], label: inlandNames[i % inlandNames.length], startT: 0.28 + i * 0.05,
            });
          }
          field.resourceCount = satSpots.length;
        }
        if (field.terrain && field.terrain.generateUrbanGreenFeatures) {
          field.terrain.generateUrbanGreenFeatures(mainSpot, field.seed, field.terrain.bayField, false, field.hubs.slice(1));
        }

        field.highwayNet.clear();
        field.highways = field.highwayNet.edges;
        field.interchanges = [];
      },
    },
  };
})();
