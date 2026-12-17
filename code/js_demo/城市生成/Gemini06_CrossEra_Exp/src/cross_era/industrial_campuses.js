/**
 * @file src/cross_era/industrial_campuses.js
 * @description 郊区职能型现代工业区（Specialized Suburban Industrial Zones）生成器 v3.5：
 * 1. 彻底摒弃“电路板封装式单一矩形盒”，参考真实现代工业区城市形态学（多街区不规则组团 + 贴合地形/张量场 + 多向路网融通）；
 * 2. 围绕外围郊区（距古城核心 1,080m ~ 1,980m）按地形亲和度布局 4 类不同产能与尺度的职能工业区：
 *    - 农田工业区 (agro_industrial)：超大广域占地，现代规模化机耕农田 + 玻璃温室大棚阵列 + 粮仓群 + 食品冷链加工厂；
 *    - 石油化工工业区 (petrochemical)：大型高产能组团，大面积防液堤圆形/球形储罐群 + 炼化装置区 + 管廊 + 冷却塔 + 重卡装卸区；
 *    - 矿业重工区 (mining)：优先选址郊区山麓，不规则阶梯状露天采矿坑 + 矿石堆场 + 选矿/冶炼长跨厂房 + 传送带连廊；
 *    - 林业工业区 (forestry)：优先选址丘陵/近水林缘，露天原木/板材堆场 + 锯木/烘干长棚 + 木屑料仓 + 外围林带缓冲；
 * 3. 多向路网接入（Multi-Road Connectivity）：每个工业区在多侧设置 5~8 个外向干道接口，自动与周边现代主干/次干/支路多点接通（每区 >= 3~6 条接驳路），
 *    同时仅对实际工业地块（parcel）做建筑排斥，不再挖出巨大封闭矩形空洞；
 * 4. 严格单调递增激活（Append-Only），0% 闪烁，完整兼容“只看路网”模式。
 */
(function (global) {
  'use strict';

  function spatialHash(seed, x, y, salt = 0) {
    let h = (seed ^ 0x9e3779b9) >>> 0;
    h = Math.imul(h ^ (Math.round(x * 2) | 0), 0x85ebca6b) >>> 0;
    h = Math.imul(h ^ (Math.round(y * 2) | 0), 0xc2b2ae35) >>> 0;
    h = Math.imul(h ^ (salt | 0), 0x27d4eb2d) >>> 0;
    h ^= h >>> 15;
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > py) !== (yj > py)) &&
        (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  // 4 类职能工业区的差异化尺寸、多地块不规则组团蓝图（非单一对称矩形！）
  // 每个 parcel 定义 { u0, v0, u1, v1, role }，坐标为局部张量场坐标系（单位：米），
  // 地块之间天然留出 14~18m 宽幅重卡干道廊道，组团外缘呈错落 L 型 / 阶梯多翼形态。
  const ARCHETYPE_SPECS = [
    {
      type: 'agro_industrial',
      name: '农田工业区',
      subtitle: '现代农场 · 温室 · 粮仓加工',
      // 超大广域占地（约 400m × 290m 错落 5 地块，实际工业+农产用地 ~105,000 m²）
      scaleCandidates: [1.0, 0.86, 0.74],
      parcels: [
        { u0: -195, v0: -135, u1: -42, v1: -8, role: 'crop_field' },
        { u0: -26,  v0: -145, u1: 148, v1: -8, role: 'crop_field' },
        { u0: -180, v0: 8,    u1: -42, v1: 122, role: 'greenhouse' },
        { u0: -26,  v0: 8,    u1: 112, v1: 132, role: 'agro_hub' },
        { u0: 128,  v0: -20,  u1: 215, v1: 112, role: 'crop_field' },
      ],
      roads: [
        // 东西向主干贯穿全区并向两侧延伸出接驳口
        { a: [-215, 0], b: [228, 0], tier: 'arterial' },
        // 南北向主干贯穿中轴并向南北延伸
        { a: [-34, -155], b: [-34, 142], tier: 'arterial' },
        // 东侧次干贯穿加工中心与东侧农田
        { a: [120, -150], b: [120, 142], tier: 'arterial' },
        // 北侧与南侧收集路（错落贴合各翼外缘）
        { a: [-198, -142], b: [152, -142], tier: 'minor' },
        { a: [-184, 130], b: [120, 130], tier: 'minor' },
      ],
      stubs: [
        { pt: [-215, 0], dir: [-1, 0], tier: 'arterial' },
        { pt: [228, 0], dir: [1, 0], tier: 'arterial' },
        { pt: [-34, -155], dir: [0, -1], tier: 'arterial' },
        { pt: [-34, 142], dir: [0, 1], tier: 'arterial' },
        { pt: [120, -150], dir: [0, -1], tier: 'arterial' },
        { pt: [120, 142], dir: [0, 1], tier: 'arterial' },
        { pt: [-198, -142], dir: [-1, 0], tier: 'minor' },
        { pt: [-184, 130], dir: [-1, 0], tier: 'minor' },
      ],
    },
    {
      type: 'petrochemical',
      name: '石油化工工业区',
      subtitle: '炼化装置 · 大型储罐群 · 管廊',
      // 大型高产能组团（约 360m × 250m 阶梯 5 地块，用地 ~76,000 m²）
      scaleCandidates: [1.0, 0.88, 0.76],
      parcels: [
        { u0: -175, v0: -118, u1: -28, v1: -9, role: 'tank_farm_large' },
        { u0: -10,  v0: -124, u1: 145, v1: -9, role: 'refinery_core' },
        { u0: -158, v0: 9,    u1: -28, v1: 118, role: 'tank_farm_sphere' },
        { u0: -10,  v0: 9,    u1: 115, v1: 114, role: 'process_cooling' },
        { u0: 132,  v0: -48,  u1: 196, v1: 96,  role: 'petro_logistics' },
      ],
      roads: [
        { a: [-192, 0], b: [208, 0], tier: 'arterial' },
        { a: [-19, -134], b: [-19, 130], tier: 'arterial' },
        { a: [123, -130], b: [123, 126], tier: 'arterial' },
        { a: [-178, -124], b: [148, -124], tier: 'minor' },
        { a: [-162, 122], b: [123, 122], tier: 'minor' },
      ],
      stubs: [
        { pt: [-192, 0], dir: [-1, 0], tier: 'arterial' },
        { pt: [208, 0], dir: [1, 0], tier: 'arterial' },
        { pt: [-19, -134], dir: [0, -1], tier: 'arterial' },
        { pt: [-19, 130], dir: [0, 1], tier: 'arterial' },
        { pt: [123, -130], dir: [0, -1], tier: 'arterial' },
        { pt: [123, 126], dir: [0, 1], tier: 'arterial' },
        { pt: [-178, -124], dir: [-1, 0], tier: 'minor' },
      ],
    },
    {
      type: 'mining',
      name: '矿业重工区',
      subtitle: '阶梯采矿坑 · 矿石堆场 · 选矿冶炼',
      // 中大型山麓不规则 L 型 4 地块（约 310m × 230m，用地 ~56,000 m²）
      scaleCandidates: [1.0, 0.88, 0.76],
      parcels: [
        { u0: -156, v0: -112, u1: 18,  v1: 18,  role: 'quarry_pit' },
        { u0: 34,   v0: -102, u1: 152, v1: -8,  role: 'crusher_smelter' },
        { u0: -132, v0: 34,   u1: 18,  v1: 118, role: 'ore_stockpile' },
        { u0: 34,   v0: 8,    u1: 146, v1: 108, role: 'mining_hall' },
      ],
      roads: [
        { a: [26, -122], b: [26, 128], tier: 'arterial' },
        { a: [26, 0], b: [168, 0], tier: 'arterial' },
        { a: [-168, 26], b: [26, 26], tier: 'arterial' },
        { a: [-140, 122], b: [154, 122], tier: 'minor' },
        { a: [26, -110], b: [158, -110], tier: 'minor' },
      ],
      stubs: [
        { pt: [26, -122], dir: [0, -1], tier: 'arterial' },
        { pt: [26, 128], dir: [0, 1], tier: 'arterial' },
        { pt: [168, 0], dir: [1, 0], tier: 'arterial' },
        { pt: [-168, 26], dir: [-1, 0], tier: 'arterial' },
        { pt: [154, 122], dir: [1, 0], tier: 'minor' },
        { pt: [158, -110], dir: [1, 0], tier: 'minor' },
        { pt: [-140, 122], dir: [-1, 0], tier: 'minor' },
        { pt: [-140, 122], dir: [0, 1], tier: 'minor' },
      ],
    },
    {
      type: 'forestry',
      name: '林业工业区',
      subtitle: '原木堆场 · 锯木烘干棚 · 林缘缓冲',
      // 中型错落 4 地块（约 260m × 195m，用地 ~38,000 m²）
      scaleCandidates: [1.0, 0.88, 0.78],
      parcels: [
        { u0: -128, v0: -92, u1: -8,  v1: -7, role: 'lumber_yard' },
        { u0: 8,    v0: -96, u1: 122, v1: -7, role: 'sawmill_hall' },
        { u0: -112, v0: 7,   u1: -8,  v1: 92, role: 'kiln_silos' },
        { u0: 8,    v0: 7,   u1: 112, v1: 86, role: 'lumber_yard' },
      ],
      roads: [
        { a: [-144, 0], b: [138, 0], tier: 'arterial' },
        { a: [0, -110], b: [0, 108], tier: 'arterial' },
        { a: [-120, 96], b: [118, 96], tier: 'minor' },
        { a: [-134, -98], b: [128, -98], tier: 'minor' },
      ],
      stubs: [
        { pt: [-144, 0], dir: [-1, 0], tier: 'arterial' },
        { pt: [138, 0], dir: [1, 0], tier: 'arterial' },
        { pt: [0, -110], dir: [0, -1], tier: 'arterial' },
        { pt: [0, 108], dir: [0, 1], tier: 'arterial' },
        { pt: [-134, -98], dir: [-1, 0], tier: 'minor' },
        { pt: [118, 96], dir: [1, 0], tier: 'minor' },
      ],
    },
  ];

  class IndustrialCampusGenerator {
    constructor(seed = 2026) {
      this.seed = seed;
      this.reset();
    }

    reset() {
      this.plannedCampuses = [];
      this.activeCampuses = [];
      this._activatedIds = new Set();
    }

    /**
     * 评估候选点对指定工业区职能的地形亲和度（矿业偏爱山麓、林业偏爱丘陵/近水、农田/石化偏爱宽阔平坦郊区）
     */
    _scoreTerrainAffinity(bayField, type, cx, cy) {
      if (!bayField || !bayField.heightMap) return 0;
      const sampleAt = (wx, wy) => {
        const idx = bayField._toIdx ? bayField._toIdx(wx, wy) : -1;
        if (idx < 0) return { h: 0, w: 1, m: 0 };
        return {
          h: bayField.heightMap[idx] || 0,
          w: bayField.waterMask ? bayField.waterMask[idx] : 0,
          m: bayField.mountainMask ? bayField.mountainMask[idx] : 0,
        };
      };

      let nearMountain = 0;
      let nearWater = 0;
      let flatCount = 0;
      let hSum = 0;
      let nSamples = 0;

      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        for (const r of [180, 300]) {
          const s = sampleAt(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
          if (s.m === 1 || s.h > 0.20) nearMountain++;
          if (s.w >= 1) nearWater++;
          if (s.w === 0 && s.m === 0 && s.h < 0.14) flatCount++;
          hSum += Math.max(0, s.h);
          nSamples++;
        }
      }

      const avgH = hSum / Math.max(1, nSamples);
      const dCore = Math.hypot(cx, cy);

      if (type === 'mining') {
        // 矿业区高度偏爱贴近山麓但自身可建
        return nearMountain * 2.8 + avgH * 14 - nearWater * 1.2;
      }
      if (type === 'forestry') {
        // 林业区偏爱中低丘陵或湖岸近水边缘
        return nearMountain * 1.1 + nearWater * 1.5 + avgH * 8;
      }
      if (type === 'agro_industrial') {
        // 农田工业区偏爱最外围宽阔平坦郊区平原
        return flatCount * 1.4 + (dCore - 1200) * 0.008 - nearMountain * 1.2;
      }
      // petrochemical：偏爱平坦且交通开阔的郊区重工带
      return flatCount * 1.1 + (nearWater > 0 ? 2.5 : 0) - nearMountain * 0.9;
    }

    /**
     * 在郊区规划 4 座不同职能与不同尺度的专业工业区
     */
    planCampuses({ bayField, tensorField, hubs = [] }) {
      this.reset();
      if (!bayField || !tensorField) return this.plannedCampuses;

      const isSpecClear = (spec, scale, cx, cy, ux, uy, vx, vy) => {
        const dCore = Math.hypot(cx, cy);
        if (dCore < 1060 || dCore > 1980) return false;

        // 与已规划的其他职能工业区保持分散间距
        for (let i = 0; i < this.plannedCampuses.length; i++) {
          const other = this.plannedCampuses[i];
          if (Math.hypot(cx - other.cx, cy - other.cy) < 540) return false;
        }

        const toW = (u, v) => ({ x: cx + ux * (u * scale) + vx * (v * scale), y: cy + uy * (u * scale) + vy * (v * scale) });

        // 逐地块 5x4 精细校验：每块工业用地绝不触水、不压山、不侵入中世纪老城核心（>= 920m）
        for (let pi = 0; pi < spec.parcels.length; pi++) {
          const pr = spec.parcels[pi];
          for (let iu = 0; iu <= 4; iu++) {
            const u = pr.u0 + (pr.u1 - pr.u0) * (iu / 4);
            for (let iv = 0; iv <= 3; iv++) {
              const v = pr.v0 + (pr.v1 - pr.v0) * (iv / 3);
              const wp = toW(u, v);
              if (bayField.isRoadBlocked(wp.x, wp.y, 8)) return false;
              if (Math.hypot(wp.x, wp.y) < 920) return false;
            }
          }
        }
        // 校验区内道路端点同样可通达
        for (let ri = 0; ri < spec.roads.length; ri++) {
          const rd = spec.roads[ri];
          const p0 = toW(rd.a[0], rd.a[1]);
          const p1 = toW(rd.b[0], rd.b[1]);
          const pm = toW((rd.a[0] + rd.b[0]) * 0.5, (rd.a[1] + rd.b[1]) * 0.5);
          if (bayField.isRoadBlocked(p0.x, p0.y, 4) || bayField.isRoadBlocked(p1.x, p1.y, 4) || bayField.isRoadBlocked(pm.x, pm.y, 4)) {
            return false;
          }
        }
        return true;
      };

      const buildZone = (id, spec, scale, cx, cy, ux, uy, vx, vy, hub) => {
        const toW = (u, v) => ({ x: cx + ux * (u * scale) + vx * (v * scale), y: cy + uy * (u * scale) + vy * (v * scale) });
        const rng = mulberry32(spatialHash(this.seed, cx, cy, 701 + id * 31));
        const baseWaveT = hub ? Math.max(0.24, Math.min(0.84, hub.startT + 0.08)) : (0.28 + id * 0.16);

        const parcels = [];
        const buildings = [];
        const silos = [];
        const quarries = [];
        const yards = [];
        const cropFields = [];
        const greenhouses = [];
        const linearFeatures = []; // pipe_rack / conveyor
        const trees = [];

        let totalParcelArea = 0;
        let bIdx = 0;

        const addRectBldg = (u0, v0, u1, v1, kind, ridgeCount, ridgeDir = 'auto') => {
          const bPoly = [toW(u0, v0), toW(u1, v0), toW(u1, v1), toW(u0, v1)];
          const bw = (u1 - u0) * scale;
          const bh = (v1 - v0) * scale;
          const roofLines = [];
          if (ridgeCount > 0) {
            const horiz = ridgeDir === 'u' ? true : (ridgeDir === 'v' ? false : bw >= bh);
            if (horiz) {
              for (let k = 1; k <= ridgeCount; k++) {
                const vf = v0 + ((v1 - v0) * k) / (ridgeCount + 1);
                roofLines.push([toW(u0 + 2.5, vf), toW(u1 - 2.5, vf)]);
              }
            } else {
              for (let k = 1; k <= ridgeCount; k++) {
                const uf = u0 + ((u1 - u0) * k) / (ridgeCount + 1);
                roofLines.push([toW(uf, v0 + 2.5), toW(uf, v1 - 2.5)]);
              }
            }
          }
          const c = toW((u0 + u1) * 0.5, (v0 + v1) * 0.5);
          buildings.push({
            poly: bPoly,
            cx: c.x,
            cy: c.y,
            area: Math.abs(bw * bh),
            kind,
            zoneType: spec.type,
            roofLines,
            shade: rng(),
            birthWaveT: Math.min(0.97, baseWaveT + 0.02 + (bIdx++) * 0.009),
          });
        };

        // 逐地块生成专属 2D 工业形态（绝不千篇一律！）
        for (let pi = 0; pi < spec.parcels.length; pi++) {
          const pr = spec.parcels[pi];
          const pPoly = [toW(pr.u0, pr.v0), toW(pr.u1, pr.v0), toW(pr.u1, pr.v1), toW(pr.u0, pr.v1)];
          const pw = (pr.u1 - pr.u0) * scale;
          const ph = (pr.v1 - pr.v0) * scale;
          totalParcelArea += Math.abs(pw * ph);
          parcels.push({
            u0: pr.u0 * scale,
            v0: pr.v0 * scale,
            u1: pr.u1 * scale,
            v1: pr.v1 * scale,
            role: pr.role,
            poly: pPoly,
            birthWaveT: Math.min(0.96, baseWaveT + pi * 0.014),
          });

          const pad = 6;
          const u0 = pr.u0 + pad, u1 = pr.u1 - pad;
          const v0 = pr.v0 + pad, v1 = pr.v1 - pad;
          const du = u1 - u0, dv = v1 - v0;

          if (pr.role === 'tank_farm_large') {
            // 石油化工大型圆柱储罐群（3x2 ~ 4x2 防液堤罐区）
            const cols = du >= 120 ? 4 : 3;
            const rows = dv >= 76 ? 2 : 1;
            const cu = du / cols, cv = dv / rows;
            const rad = Math.max(8, Math.min(14.5, Math.min(cu, cv) * 0.37)) * scale;
            for (let c = 0; c < cols; c++) {
              for (let r = 0; r < rows; r++) {
                const wp = toW(u0 + (c + 0.5) * cu, v0 + (r + 0.5) * cv);
                silos.push({
                  x: wp.x, y: wp.y, r: rad,
                  kind: 'oil_tank',
                  shade: rng(),
                  birthWaveT: Math.min(0.97, baseWaveT + 0.02 + (bIdx++) * 0.007),
                });
              }
            }
          } else if (pr.role === 'tank_farm_sphere') {
            // 球形液化气储罐群 + 泵站车间
            const splitU = u0 + du * 0.66;
            const cols = 3, rows = 2;
            const cu = (splitU - u0) / cols, cv = dv / rows;
            const rad = Math.max(6.5, Math.min(11.0, Math.min(cu, cv) * 0.34)) * scale;
            for (let c = 0; c < cols; c++) {
              for (let r = 0; r < rows; r++) {
                const wp = toW(u0 + (c + 0.5) * cu, v0 + (r + 0.5) * cv);
                silos.push({
                  x: wp.x, y: wp.y, r: rad,
                  kind: 'sphere_tank',
                  shade: rng(),
                  birthWaveT: Math.min(0.97, baseWaveT + 0.03 + (bIdx++) * 0.007),
                });
              }
            }
            addRectBldg(splitU + 5, v0 + 2, u1 - 1, v1 - 2, 'pump_house', 1);
          } else if (pr.role === 'refinery_core') {
            // 炼油裂解装置区：双排装置厂房 + 中央长管廊（Pipe Rack）
            const midV = (v0 + v1) * 0.5;
            addRectBldg(u0 + 2, v0 + 2, u0 + du * 0.46, midV - 8, 'refinery_unit', 3);
            addRectBldg(u0 + du * 0.52, v0 + 2, u1 - 2, midV - 8, 'refinery_unit', 2);
            addRectBldg(u0 + 4, midV + 8, u0 + du * 0.54, v1 - 2, 'refinery_unit', 3);
            addRectBldg(u0 + du * 0.60, midV + 8, u1 - 2, v1 - 2, 'control_room', 1);
            // 中央炼化主管道廊道（横跨连接储罐区与装置区）
            linearFeatures.push({
              kind: 'pipe_rack',
              pts: [toW(u0 - 24, midV), toW(u1 + 16, midV)],
              birthWaveT: Math.min(0.97, baseWaveT + 0.04),
            });
            linearFeatures.push({
              kind: 'pipe_rack',
              pts: [toW(u0 - 24, midV - 3.5), toW(u1 + 16, midV - 3.5)],
              birthWaveT: Math.min(0.97, baseWaveT + 0.04),
            });
          } else if (pr.role === 'process_cooling') {
            // 冷却塔双圆塔 + 精炼装置厂房
            const ct1 = toW(u0 + du * 0.25, v0 + dv * 0.34);
            const ct2 = toW(u0 + du * 0.25, v0 + dv * 0.72);
            silos.push({ x: ct1.x, y: ct1.y, r: 14.5 * scale, kind: 'cooling_tower', shade: 0.4, birthWaveT: baseWaveT + 0.04 });
            silos.push({ x: ct2.x, y: ct2.y, r: 14.5 * scale, kind: 'cooling_tower', shade: 0.5, birthWaveT: baseWaveT + 0.05 });
            addRectBldg(u0 + du * 0.50, v0 + 3, u1 - 2, v0 + dv * 0.46, 'refinery_unit', 2);
            addRectBldg(u0 + du * 0.50, v0 + dv * 0.54, u1 - 2, v1 - 3, 'warehouse', 2);
          } else if (pr.role === 'petro_logistics') {
            // 化工重卡装卸区（长条装卸站台）
            addRectBldg(u0 + 2, v0 + 2, u1 - 2, v0 + dv * 0.44, 'warehouse', 2);
            addRectBldg(u0 + 2, v0 + dv * 0.56, u1 - 2, v1 - 2, 'warehouse', 2);
          } else if (pr.role === 'quarry_pit') {
            // 矿业区：有机多边形阶梯状露天采矿坑（3 层向内收缩等高台阶）
            const qcu = (u0 + u1) * 0.5;
            const qcv = (v0 + v1) * 0.5;
            const rx = du * 0.47;
            const ry = dv * 0.46;
            const nVerts = 11;
            const baseRads = [];
            for (let k = 0; k < nVerts; k++) {
              baseRads.push(0.84 + rng() * 0.24);
            }
            const tiers = [];
            for (let t = 0; t < 4; t++) {
              const frac = 1.0 - t * 0.22;
              const ring = [];
              for (let k = 0; k < nVerts; k++) {
                const ang = (k / nVerts) * Math.PI * 2 + t * 0.08;
                const pu = qcu + Math.cos(ang) * rx * baseRads[k] * frac;
                const pv = qcv + Math.sin(ang) * ry * baseRads[k] * frac;
                ring.push(toW(pu, pv));
              }
              tiers.push(ring);
            }
            quarries.push({
              tiers,
              cx: toW(qcu, qcv).x,
              cy: toW(qcu, qcv).y,
              birthWaveT: Math.min(0.96, baseWaveT + 0.02),
            });
            // 从矿坑延伸到东侧破碎/选矿厂房的皮带输送廊道
            linearFeatures.push({
              kind: 'conveyor',
              pts: [toW(qcu + rx * 0.45, qcv - ry * 0.15), toW(u1 + 38, qcv - ry * 0.15)],
              birthWaveT: Math.min(0.97, baseWaveT + 0.05),
            });
          } else if (pr.role === 'ore_stockpile') {
            // 矿石与尾矿露天堆场（2~3 座不规则矿堆 + 称重房）
            const mounds = [
              { cu: u0 + du * 0.30, cv: v0 + dv * 0.46, ru: du * 0.24, rv: dv * 0.36 },
              { cu: u0 + du * 0.72, cv: v0 + dv * 0.42, ru: du * 0.22, rv: dv * 0.32 },
            ];
            for (const m of mounds) {
              const poly = [];
              for (let k = 0; k < 9; k++) {
                const ang = (k / 9) * Math.PI * 2;
                const jr = 0.82 + rng() * 0.28;
                poly.push(toW(m.cu + Math.cos(ang) * m.ru * jr, m.cv + Math.sin(ang) * m.rv * jr));
              }
              yards.push({
                kind: 'ore_pile',
                poly,
                hatchLines: [],
                birthWaveT: Math.min(0.97, baseWaveT + 0.04 + (bIdx++) * 0.008),
              });
            }
          } else if (pr.role === 'crusher_smelter' || pr.role === 'mining_hall') {
            // 重型破碎车间、冶炼主厂房与矿粉料仓
            addRectBldg(u0 + 2, v0 + 2, u1 - 2, v0 + dv * 0.54, 'smelter_hall', 3);
            addRectBldg(u0 + 2, v0 + dv * 0.62, u0 + du * 0.56, v1 - 2, 'warehouse', 2);
            const s1 = toW(u0 + du * 0.72, v0 + dv * 0.80);
            const s2 = toW(u0 + du * 0.89, v0 + dv * 0.80);
            silos.push({ x: s1.x, y: s1.y, r: 8.5 * scale, kind: 'ore_silo', shade: 0.4, birthWaveT: baseWaveT + 0.05 });
            silos.push({ x: s2.x, y: s2.y, r: 8.5 * scale, kind: 'ore_silo', shade: 0.6, birthWaveT: baseWaveT + 0.06 });
          } else if (pr.role === 'lumber_yard') {
            // 林业露天原木与板材堆场（带清晰 2D 平行木垛排布线）
            const yPoly = [toW(u0, v0), toW(u1, v0), toW(u1, v1), toW(u0, v1)];
            const hatchLines = [];
            const cols = 3;
            const colW = (du - 10) / cols;
            for (let c = 0; c < cols; c++) {
              const lu0 = u0 + 3 + c * (colW + 3);
              const lu1 = lu0 + colW - 2;
              const nStacks = Math.max(4, Math.floor(dv / 9));
              for (let s = 0; s < nStacks; s++) {
                const lv = v0 + 4 + (s + 0.5) * ((dv - 8) / nStacks);
                hatchLines.push([toW(lu0, lv), toW(lu1, lv)]);
              }
            }
            yards.push({
              kind: 'lumber_yard',
              poly: yPoly,
              hatchLines,
              birthWaveT: Math.min(0.96, baseWaveT + 0.03),
            });
            // 林业区外缘点缀针叶林带缓冲树丛
            for (let t = 0; t < 7; t++) {
              const tu = pr.u0 - 3 + rng() * (pr.u1 - pr.u0 + 6);
              const tv = (t % 2 === 0 ? pr.v0 - 4 : pr.v1 + 4) + (rng() - 0.5) * 4;
              const wp = toW(tu, tv);
              if (!bayField.isRoadBlocked(wp.x, wp.y, 2)) {
                trees.push({ x: wp.x, y: wp.y, r: (4.5 + rng() * 3.0) * scale, birthWaveT: baseWaveT + 0.02 });
              }
            }
          } else if (pr.role === 'sawmill_hall') {
            // 锯木主车间（细长型双排带屋脊线）
            addRectBldg(u0 + 2, v0 + 2, u1 - 2, v0 + dv * 0.44, 'sawmill', 2);
            addRectBldg(u0 + 2, v0 + dv * 0.54, u1 - 10, v1 - 2, 'sawmill', 2);
          } else if (pr.role === 'kiln_silos') {
            // 木材烘干窑长棚 + 木屑料仓群
            addRectBldg(u0 + 2, v0 + 2, u0 + du * 0.58, v1 - 2, 'kiln', 2);
            for (let k = 0; k < 3; k++) {
              const wp = toW(u0 + du * 0.80, v0 + dv * (0.20 + k * 0.30));
              silos.push({ x: wp.x, y: wp.y, r: 8.0 * scale, kind: 'woodchip_silo', shade: rng(), birthWaveT: baseWaveT + 0.05 });
            }
          } else if (pr.role === 'crop_field') {
            // 农田工业区：现代规模化机耕农田大格（2D 清晰垄沟平行线）
            const subCols = du >= 130 ? 2 : 1;
            const subW = (du - (subCols - 1) * 5) / subCols;
            for (let sc = 0; sc < subCols; sc++) {
              const fu0 = u0 + sc * (subW + 5);
              const fu1 = fu0 + subW;
              const fPoly = [toW(fu0, v0), toW(fu1, v0), toW(fu1, v1), toW(fu0, v1)];
              const furrows = [];
              const alongU = (pi + sc) % 2 === 0;
              if (alongU) {
                const nLines = Math.max(6, Math.floor(dv / 7.5));
                for (let k = 1; k < nLines; k++) {
                  const fv = v0 + (dv * k) / nLines;
                  furrows.push([toW(fu0 + 2, fv), toW(fu1 - 2, fv)]);
                }
              } else {
                const nLines = Math.max(6, Math.floor(subW / 7.5));
                for (let k = 1; k < nLines; k++) {
                  const fu = fu0 + (subW * k) / nLines;
                  furrows.push([toW(fu, v0 + 2), toW(fu, v1 - 2)]);
                }
              }
              cropFields.push({
                poly: fPoly,
                furrows,
                tone: (pi + sc) % 3,
                birthWaveT: Math.min(0.96, baseWaveT + 0.015 + sc * 0.01),
              });
            }
          } else if (pr.role === 'greenhouse') {
            // 现代连栋玻璃温室阵列（4~5 排平行温室棚）
            const nBays = 4;
            const bayH = (dv - (nBays - 1) * 4.5) / nBays;
            for (let b = 0; b < nBays; b++) {
              const gv0 = v0 + b * (bayH + 4.5);
              const gv1 = gv0 + bayH;
              const gPoly = [toW(u0, gv0), toW(u1, gv0), toW(u1, gv1), toW(u0, gv1)];
              const mullions = [];
              const nM = Math.max(4, Math.floor(du / 18));
              for (let m = 1; m < nM; m++) {
                const gu = u0 + (du * m) / nM;
                mullions.push([toW(gu, gv0), toW(gu, gv1)]);
              }
              greenhouses.push({
                poly: gPoly,
                mullions,
                birthWaveT: Math.min(0.97, baseWaveT + 0.03 + b * 0.008),
              });
            }
          } else if (pr.role === 'agro_hub') {
            // 农产品加工与冷链中心 + 6~8 座大型谷物筒仓阵列
            const splitU = u0 + du * 0.44;
            const colsS = 2, rowsS = 4;
            const cu = (splitU - u0) / colsS, cv = dv / rowsS;
            const rad = Math.max(6.2, Math.min(9.5, Math.min(cu, cv) * 0.39)) * scale;
            for (let c = 0; c < colsS; c++) {
              for (let r = 0; r < rowsS; r++) {
                const wp = toW(u0 + (c + 0.5) * cu, v0 + (r + 0.5) * cv);
                silos.push({
                  x: wp.x, y: wp.y, r: rad,
                  kind: 'grain_silo',
                  shade: rng(),
                  birthWaveT: Math.min(0.97, baseWaveT + 0.03 + (bIdx++) * 0.006),
                });
              }
            }
            addRectBldg(splitU + 6, v0 + 2, u1 - 2, v0 + dv * 0.48, 'agro_plant', 2);
            addRectBldg(splitU + 6, v0 + dv * 0.56, u1 - 2, v1 - 2, 'cold_storage', 2);
          }
        }

        // 区内贯穿道路（动脉干道 + 收集支路）
        const internalRoads = spec.roads.map(rd => ({
          pts: [toW(rd.a[0], rd.a[1]), toW(rd.b[0], rd.b[1])],
          tier: rd.tier,
          isCampusRoad: true,
        }));

        // 多向外部路网接口（5~8 个方向，供多点接入周边现代路网）
        const gateStubs = spec.stubs.map((st, idx) => {
          const dirX = ux * st.dir[0] + vx * st.dir[1];
          const dirY = uy * st.dir[0] + vy * st.dir[1];
          const dl = Math.hypot(dirX, dirY) || 1;
          return {
            id: idx,
            pt: toW(st.pt[0], st.pt[1]),
            dir: { x: dirX / dl, y: dirY / dl },
            tier: st.tier,
            connected: false,
          };
        });

        // 计算包围盒尺寸用于统计展示
        let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
        for (const p of parcels) {
          if (p.u0 < minU) minU = p.u0;
          if (p.u1 > maxU) maxU = p.u1;
          if (p.v0 < minV) minV = p.v0;
          if (p.v1 > maxV) maxV = p.v1;
        }

        return {
          id,
          type: spec.type,
          name: spec.name,
          subtitle: spec.subtitle,
          cx, cy, ux, uy, vx, vy,
          w: Math.round(maxU - minU),
          h: Math.round(maxV - minV),
          area: Math.round(totalParcelArea),
          parcels,
          internalRoads,
          gateStubs,
          gateConnectors: [],
          buildings,
          silos,
          quarries,
          yards,
          cropFields,
          greenhouses,
          linearFeatures,
          trees,
          birthWaveT: baseWaveT,
          activated: false,
        };
      };

      // 为 4 类职能工业区在郊区全域（1100m ~ 1920m）寻址并按地形亲和度择优落位
      for (let si = 0; si < ARCHETYPE_SPECS.length; si++) {
        const spec = ARCHETYPE_SPECS[si];
        let bestCandidate = null;

        // 候选搜索点：各工业枢纽外围 + 全郊区 24 方位角环带
        const probePts = [];
        for (let hi = 0; hi < hubs.length; hi++) {
          const hb = hubs[hi];
          const baseAng = Math.atan2(hb.y, hb.x);
          for (const rad of [210, 340, 120, 460]) {
            for (const da of [0, 0.35, -0.35, 0.75, -0.75]) {
              probePts.push({
                x: hb.x + Math.cos(baseAng + da) * rad,
                y: hb.y + Math.sin(baseAng + da) * rad,
                hub: hb,
              });
            }
          }
        }
        for (let aDeg = 0; aDeg < 360; aDeg += 15) {
          const ang = (aDeg * Math.PI) / 180;
          for (const dist of [1320, 1520, 1720, 1180]) {
            const x = Math.cos(ang) * dist;
            const y = Math.sin(ang) * dist;
            let nearestHub = hubs[0] || null;
            let minD = Infinity;
            for (const hb of hubs) {
              const d = Math.hypot(x - hb.x, y - hb.y);
              if (d < minD) { minD = d; nearestHub = hb; }
            }
            probePts.push({ x, y, hub: nearestHub });
          }
        }

        for (let sci = 0; sci < spec.scaleCandidates.length && !bestCandidate; sci++) {
          const scale = spec.scaleCandidates[sci];
          for (let pi = 0; pi < probePts.length; pi++) {
            const pt = probePts[pi];
            const t = tensorField.sample(pt.x, pt.y);
            const mj = t.getMajor();
            const len = Math.hypot(mj.x, mj.y) || 1;
            const ux = mj.x / len, uy = mj.y / len;
            const vx = -uy, vy = ux;
            if (!isSpecClear(spec, scale, pt.x, pt.y, ux, uy, vx, vy)) continue;
            const score = this._scoreTerrainAffinity(bayField, spec.type, pt.x, pt.y);
            if (!bestCandidate || score > bestCandidate.score) {
              bestCandidate = { x: pt.x, y: pt.y, ux, uy, vx, vy, scale, hub: pt.hub, score };
            }
          }
        }

        if (bestCandidate) {
          this.plannedCampuses.push(buildZone(
            this.plannedCampuses.length,
            spec,
            bestCandidate.scale,
            bestCandidate.x,
            bestCandidate.y,
            bestCandidate.ux,
            bestCandidate.uy,
            bestCandidate.vx,
            bestCandidate.vy,
            bestCandidate.hub
          ));
        }
      }

      return this.plannedCampuses;
    }

    /**
     * 仅检测点是否落在任一工业区的实际功能地块（parcel）内部（而非巨大封闭外框），
     * 让周边现代路网能够顺着阶梯外缘自然贴近、穿插并多点融通！
     */
    isPointInCampus(wx, wy, pad = 6) {
      for (let i = 0; i < this.plannedCampuses.length; i++) {
        const c = this.plannedCampuses[i];
        const dx = wx - c.cx, dy = wy - c.cy;
        const u = dx * c.ux + dy * c.uy;
        const v = dx * c.vx + dy * c.vy;
        for (let pi = 0; pi < c.parcels.length; pi++) {
          const p = c.parcels[pi];
          if (u >= p.u0 - pad && u <= p.u1 + pad && v >= p.v0 - pad && v <= p.v1 + pad) {
            return true;
          }
        }
      }
      return false;
    }

    /**
     * 随现代工业化波前单调激活各郊区职能工业区，并将多侧干道接口与周边现代路网多点接通（每区 3~6+ 条接驳路）
     */
    syncActiveCampuses({ modernWaveT, streamlines, bayField, isFinalPass = false }) {
      if (!streamlines) return this.activeCampuses;
      const isConn = (r) => r && !r.isCampusRoad && r.pts && r.pts.length >= 2 && r._connectedToMain !== false;
      const majorArterial = [...(streamlines.majorRoads || []), ...(streamlines.arterialRoads || [])].filter(isConn);
      const allExternal = [...majorArterial, ...(streamlines.minorRoads || []).filter(isConn)];

      const linkAllStubs = (c, allowMinor) => {
        const pool = allowMinor ? allExternal : majorArterial;
        for (let si = 0; si < c.gateStubs.length; si++) {
          const st = c.gateStubs[si];
          if (st.connected) continue;

          // 在该接口外向半平面内寻找最近外部现代路网节点
          let bestPt = null;
          const needFallback = isFinalPass && c.gateConnectors.length < 3;
          let bestScore = needFallback ? 360 : (allowMinor ? 240 : 210);

          for (let ri = 0; ri < pool.length; ri++) {
            const rd = pool[ri];
            if (rd.isCampusRoad) continue;
            const pts = rd.pts;
            if (!pts || pts.length < 2) continue;
            for (let k = 0; k < pts.length; k++) {
              const p = pts[k];
              if (this.isPointInCampus(p.x, p.y, -1)) continue;
              const dx = p.x - st.pt.x;
              const dy = p.y - st.pt.y;
              const d = Math.hypot(dx, dy);
              if (d < 8 || d > bestScore) continue;
              // 优先接向接口外向扇面（dot >= -0.25），避免折返穿过自身地块
              const dot = (dx * st.dir.x + dy * st.dir.y) / d;
              if (dot < -0.22) continue;
              // 角度顺滑加权
              const score = d * (1.18 - 0.18 * Math.max(0, dot));
              if (score < bestScore) {
                bestScore = score;
                bestPt = p;
              }
            }
          }

          if (!bestPt) continue;

          // 校验连线不触水、不压山、不横穿本工业区的其他地块
          const midPt = {
            x: st.pt.x + st.dir.x * 16,
            y: st.pt.y + st.dir.y * 16,
          };
          const checkSeg = (a, b) => {
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            const steps = Math.max(3, Math.ceil(len / 14));
            for (let k = 1; k < steps; k++) {
              const t = k / steps;
              const sx = a.x + (b.x - a.x) * t;
              const sy = a.y + (b.y - a.y) * t;
              if (bayField && bayField.isRoadBlocked(sx, sy, 2)) return false;
              if (this.isPointInCampus(sx, sy, -1)) return false;
            }
            return true;
          };

          if (checkSeg(st.pt, midPt) && checkSeg(midPt, bestPt)) {
            const connRoad = {
              pts: [st.pt, midPt, { x: bestPt.x, y: bestPt.y }],
              tier: st.tier === 'arterial' ? 'arterial' : 'minor',
              isCampusRoad: true,
              isGateConnector: true,
            };
            st.connected = true;
            c.gateConnectors.push(connRoad);
            if (connRoad.tier === 'arterial') streamlines.arterialRoads.push(connRoad);
            else streamlines.minorRoads.push(connRoad);
          }
        }
      };

      for (let i = 0; i < this.plannedCampuses.length; i++) {
        const c = this.plannedCampuses[i];
        if (this._activatedIds.has(c.id)) {
          // 随周边道路不断生长，持续补接尚未连通的多侧接口（单调只增不减）
          linkAllStubs(c, isFinalPass || modernWaveT >= 0.68);
          continue;
        }
        if (!isFinalPass && modernWaveT < c.birthWaveT) continue;

        // v3.10 路到了再建厂：仅当外部已生长出的现代路网抵达该工业区附近时才激活建厂，绝不在无路空地凭空空降！
        const reachDist = isFinalPass ? 380 : 250;
        let hasNearbyRoad = false;
        for (let ri = 0; ri < allExternal.length && !hasNearbyRoad; ri++) {
          const rd = allExternal[ri];
          if (rd.isCampusRoad || !rd.pts || rd.pts.length < 2) continue;
          const pts = rd.pts;
          for (let k = 0; k < pts.length && !hasNearbyRoad; k += 2) {
            const p = pts[k];
            for (let si = 0; si < c.gateStubs.length; si++) {
              const sp = c.gateStubs[si].pt;
              if (Math.hypot(p.x - sp.x, p.y - sp.y) <= reachDist) {
                hasNearbyRoad = true;
                break;
              }
            }
          }
        }
        if (!hasNearbyRoad) continue;

        linkAllStubs(c, true);
        if (c.gateConnectors.length === 0) continue;

        this._activatedIds.add(c.id);
        c.activated = true;

        for (let ri = 0; ri < c.internalRoads.length; ri++) {
          const ir = c.internalRoads[ri];
          if (ir.tier === 'arterial') streamlines.arterialRoads.push(ir);
          else streamlines.minorRoads.push(ir);
        }

        this.activeCampuses.push(c);
      }

      return this.activeCampuses;
    }

    /**
     * 获取当前波前下已建成的工业区视图（严格单调只增不减，0% 闪烁）
     */
    getVisibleCampuses(modernWaveT) {
      const out = [];
      for (let i = 0; i < this.activeCampuses.length; i++) {
        const c = this.activeCampuses[i];
        out.push({
          id: c.id,
          type: c.type,
          name: c.name,
          subtitle: c.subtitle,
          cx: c.cx,
          cy: c.cy,
          w: c.w,
          h: c.h,
          area: c.area,
          roadConnections: c.gateConnectors.length,
          parcels: c.parcels.filter(p => p.birthWaveT <= modernWaveT + 0.02),
          buildings: c.buildings.filter(b => b.birthWaveT <= modernWaveT + 0.02),
          silos: c.silos.filter(s => s.birthWaveT <= modernWaveT + 0.02),
          quarries: c.quarries.filter(q => q.birthWaveT <= modernWaveT + 0.02),
          yards: c.yards.filter(y => y.birthWaveT <= modernWaveT + 0.02),
          cropFields: c.cropFields.filter(f => f.birthWaveT <= modernWaveT + 0.02),
          greenhouses: c.greenhouses.filter(g => g.birthWaveT <= modernWaveT + 0.02),
          linearFeatures: c.linearFeatures.filter(lf => lf.birthWaveT <= modernWaveT + 0.02),
          trees: c.trees.filter(t => t.birthWaveT <= modernWaveT + 0.02),
        });
      }
      return out;
    }
  }

  global.IndustrialCampusGenerator = IndustrialCampusGenerator;
})(window);
