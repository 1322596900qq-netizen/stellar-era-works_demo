/**
 * @file planning/maritime_network.js
 * @description 海港城市专属二维航运系统、海峡三中心布局与港铁联运集装箱码头（MaritimeNetworkManager · v9.14.0）。
 * 依据 Bird Anyport 模型、Notteboom & Rodrigue 港口区域化、中国《海港总体设计规范》JTS 165 与五大防坑红线设计：
 * 1) 严格门控：仅海港城市（bayField.active && archetype !== 'inland_hills'）激活，平原与内陆山水零海运；
 * 2) 海峡三中心格局：老城主城核（海峡一侧海岸）+ 高新区 CBD（海峡对岸海岸）+ 天河二级组装工业中心（内陆腹地）；
 * 3) 0% 穿陆地水路 A*：基于水体距岸净空距离场（Water Clearance SDF）走深水中轴线 + 大半径航道平滑 + 陆地碰撞复检；
 * 4) 参考 steam_train_port_airport_v2_1_web.zip（js/port.js）二维平面布局：
 *    混凝土码头坪 + 护岸警示线 + 红色集装箱岸桥俯视轨 + 进出口彩色集装箱堆场 + 港内双股铁道 + 海侧回旋水域；
 * 5) 双层航线网络：对外远洋贸易航线（经海峡直通外海门户）+ 港际跨海/沿海航线（老城港 ↔ 对岸CBD港 ↔ 深水主港 / 资源港）。
 * @version 9.15.3
 */
(function () {
  const CONTAINER_COLORS = ['#e8743b', '#2fa39c', '#ebb949', '#3b7bc4', '#5ca856', '#ebe6d8', '#c94747'];

  const DIRS = [
    { dx: 1, dy: 0, len: 1.0, ux: 1, uy: 0 },
    { dx: 1, dy: 1, len: Math.SQRT2, ux: Math.SQRT1_2, uy: Math.SQRT1_2 },
    { dx: 0, dy: 1, len: 1.0, ux: 0, uy: 1 },
    { dx: -1, dy: 1, len: Math.SQRT2, ux: -Math.SQRT1_2, uy: Math.SQRT1_2 },
    { dx: -1, dy: 0, len: 1.0, ux: -1, uy: 0 },
    { dx: -1, dy: -1, len: Math.SQRT2, ux: -Math.SQRT1_2, uy: -Math.SQRT1_2 },
    { dx: 0, dy: -1, len: 1.0, ux: 0, uy: -1 },
    { dx: 1, dy: -1, len: Math.SQRT2, ux: Math.SQRT1_2, uy: -Math.SQRT1_2 },
  ];

  class MinHeap {
    constructor() { this.arr = []; }
    get size() { return this.arr.length; }
    push(item) {
      const a = this.arr; a.push(item);
      let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (a[p].f <= a[i].f) break;
        const tmp = a[p]; a[p] = a[i]; a[i] = tmp; i = p;
      }
    }
    pop() {
      const a = this.arr;
      if (!a.length) return null;
      const top = a[0], last = a.pop();
      if (a.length) {
        a[0] = last;
        let i = 0, n = a.length;
        while (true) {
          let l = i * 2 + 1, r = l + 1, b = i;
          if (l < n && a[l].f < a[b].f) b = l;
          if (r < n && a[r].f < a[b].f) b = r;
          if (b === i) break;
          const tmp = a[i]; a[i] = a[b]; a[b] = tmp; i = b;
        }
      }
      return top;
    }
  }

  function evalCubicBezier(p0, p1, p2, p3, t) {
    const u = 1 - t, uu = u * u, tt = t * t;
    return {
      x: uu * u * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + tt * t * p3.x,
      y: uu * u * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + tt * t * p3.y,
    };
  }

  function distPtToSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    if (l2 < 1e-6) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
    return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
  }

  function douglasPeucker(pts, eps) {
    if (pts.length <= 2) return pts.slice();
    let maxD = 0, idx = 0;
    const a = pts[0], b = pts[pts.length - 1];
    for (let i = 1; i < pts.length - 1; i++) {
      const d = distPtToSeg(pts[i].x, pts[i].y, a.x, a.y, b.x, b.y);
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > eps) {
      return douglasPeucker(pts.slice(0, idx + 1), eps).slice(0, -1).concat(douglasPeucker(pts.slice(idx), eps));
    }
    return [a, b];
  }

  class MaritimeNetworkManager {
    constructor(field) {
      this.field = field;
      this.ports = [];         // { id, key, kind, label, x, y, angle, nx, ny, lengthM, depthM, cranes, hasRailDock, railDockPos, turningBasin }
      this.lanes = [];         // { id, kind: 'external_sea'|'inter_port', fromLabel, toLabel, pts, lengthKm, landHits, minRadiusM }
      this.openSeaGate = null; // { x, y, label }
      this.showMaritime = true;
      this._portByKey = new Map();
      this._destroyedPortKeys = new Set();
      this._laneByPair = new Set();
      this._nextId = 950000;
      this._lastSyncMonth = -1;
      this._straitCentersAssigned = false;

      // 140×140 水体距岸净空场（Water Clearance Distance Transform）
      this._gridDim = 140;
      this._gridHalf = 6500;
      this._cellM = (this._gridHalf * 2) / this._gridDim;
      this._waterDist = null; // Float32Array (米，0 = 陆地，>0 = 距最近岸线距离)
      this._landDist = null;  // Float32Array (米，0 = 水域，>0 = 距最近海岸内陆纵深)
      this._fieldReady = false;
    }

    clear() {
      this.ports = [];
      this.lanes = [];
      this.openSeaGate = null;
      this._portByKey.clear();
      if (this._destroyedPortKeys) this._destroyedPortKeys.clear();
      this._laneByPair.clear();
      this._lastSyncMonth = -1;
      this._straitCentersAssigned = false;
      this._waterDist = null;
      this._landDist = null;
      this._fieldReady = false;
    }

    /**
     * 硬门控（防坑 1）：仅海港城市激活，平原与内陆山水绝对不启用海运。
     */
    isHarborCity() {
      const bf = this.field && this.field.terrain && this.field.terrain.bayField;
      return Boolean(bf && bf.active && bf.archetype !== 'inland_hills');
    }

    _worldToCell(x, y) {
      const dim = this._gridDim, half = this._gridHalf;
      const gx = Math.max(0, Math.min(dim - 1, Math.floor(((x + half) / (half * 2)) * dim)));
      const gy = Math.max(0, Math.min(dim - 1, Math.floor(((y + half) / (half * 2)) * dim)));
      return { gx, gy, idx: gy * dim + gx };
    }

    _cellToWorld(gx, gy) {
      const dim = this._gridDim, half = this._gridHalf;
      return {
        x: -half + (gx + 0.5) * ((half * 2) / dim),
        y: -half + (gy + 0.5) * ((half * 2) / dim),
      };
    }

    _isWaterWorld(x, y) {
      const bf = this.field.terrain.bayField;
      if (!bf || !bf._toIdx) return false;
      const bi = bf._toIdx(x, y);
      return bi >= 0 && bf.waterMask && bf.waterMask[bi] >= 1;
    }

    _isDryFlatLand(x, y) {
      const bf = this.field.terrain.bayField;
      if (!bf || !bf._toIdx) return false;
      const bi = bf._toIdx(x, y);
      if (bi < 0) return false;
      return bf.waterMask[bi] === 0 && bf.mountainMask[bi] === 0;
    }

    /**
     * 两遍 Chamfer 距离变换：
     * - _waterDist[idx]: 每个水域格距最近陆地的安全净空（米），引导航线走海峡/海湾深水中轴线
     * - _landDist[idx]:  每个陆地格距最近海岸的内陆纵深（米），用于天河新区内陆腹地选址
     */
    _ensureWaterFields() {
      if (this._fieldReady) return;
      const dim = this._gridDim, n = dim * dim, cm = this._cellM;
      const wD = new Float32Array(n);
      const lD = new Float32Array(n);
      const INF = 1e6;

      for (let gy = 0; gy < dim; gy++) {
        for (let gx = 0; gx < dim; gx++) {
          const idx = gy * dim + gx;
          const wp = this._cellToWorld(gx, gy);
          const isW = this._isWaterWorld(wp.x, wp.y);
          wD[idx] = isW ? INF : 0;
          lD[idx] = isW ? 0 : INF;
        }
      }

      const chamfer = (arr) => {
        const d1 = cm, d2 = cm * Math.SQRT2;
        for (let gy = 0; gy < dim; gy++) {
          for (let gx = 0; gx < dim; gx++) {
            const idx = gy * dim + gx;
            let v = arr[idx];
            if (v === 0) continue;
            if (gx > 0) v = Math.min(v, arr[idx - 1] + d1);
            if (gy > 0) v = Math.min(v, arr[idx - dim] + d1);
            if (gx > 0 && gy > 0) v = Math.min(v, arr[idx - dim - 1] + d2);
            if (gx < dim - 1 && gy > 0) v = Math.min(v, arr[idx - dim + 1] + d2);
            arr[idx] = v;
          }
        }
        for (let gy = dim - 1; gy >= 0; gy--) {
          for (let gx = dim - 1; gx >= 0; gx--) {
            const idx = gy * dim + gx;
            let v = arr[idx];
            if (v === 0) continue;
            if (gx < dim - 1) v = Math.min(v, arr[idx + 1] + d1);
            if (gy < dim - 1) v = Math.min(v, arr[idx + dim] + d1);
            if (gx < dim - 1 && gy < dim - 1) v = Math.min(v, arr[idx + dim + 1] + d2);
            if (gx > 0 && gy < dim - 1) v = Math.min(v, arr[idx + dim - 1] + d2);
            arr[idx] = v;
          }
        }
      };

      chamfer(wD);
      chamfer(lD);
      this._waterDist = wD;
      this._landDist = lD;
      this._fieldReady = true;
    }

    /**
     * 精确定位海港城市「海峡三中心」锚点：
     * - 老城区（主城核）：海峡一侧海岸（已有 mainHub）
     * - 高新区（CBD）：自动搜索海峡/海湾对岸的平坦滨水干地（跨海相望）
     * - 天河新区（二级组装工业中心）：自动搜索内陆纵深平坦腹地（距海岸 >= 1200m）
     */
    _ensureStraitThreeCenters(sim) {
      if (this._straitCentersAssigned) return;
      this._straitCentersAssigned = true;
      this._ensureWaterFields();

      const mainHub = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const dim = this._gridDim;
      const subs = sim.subcenters || [];

      // 1. 寻找海峡对岸的「高新区（CBD）」最优滨水干地（两点连线中段必须跨过开阔水域！）
      let cbdSc = subs.find((s) => s.level === 1 && String(s.label || '').includes('高新'));
      if (!cbdSc) {
        let bestCbd = null, bestScore = -1e9;
        for (let gy = 10; gy < dim - 10; gy += 2) {
          for (let gx = 10; gx < dim - 10; gx += 2) {
            const idx = gy * dim + gx;
            const ld = this._landDist[idx];
            // 靠近对岸海岸线（距水 220m~950m），保证是真正的滨海 CBD
            if (ld < 220 || ld > 950) continue;
            const wp = this._cellToWorld(gx, gy);
            if (!this._isDryFlatLand(wp.x, wp.y)) continue;
            const dist = Math.hypot(wp.x - mainHub.x, wp.y - mainHub.y);
            if (dist < 2200 || dist > 4800) continue;

            // 验证连线中段确实跨越海峡水域（证明位于海峡另一侧！）
            let waterSamples = 0;
            for (let k = 2; k <= 8; k++) {
              const t = k / 10;
              if (this._isWaterWorld(mainHub.x + (wp.x - mainHub.x) * t, mainHub.y + (wp.y - mainHub.y) * t)) {
                waterSamples++;
              }
            }
            if (waterSamples < 2) continue;

            // 优选开阔平坦且距主城约 3.1km 的对岸良地
            const score = waterSamples * 180 - Math.abs(dist - 3100) * 0.25 - Math.abs(ld - 480) * 0.35;
            if (score > bestScore) { bestScore = score; bestCbd = wp; }
          }
        }
        if (bestCbd) {
          cbdSc = {
            id: 'gaoxin_cbd_strait',
            level: 1,
            x: bestCbd.x, y: bestCbd.y,
            radius: 1400,
            weight: 0.95,
            label: '🏢 高新区（对岸CBD）',
            role: 'cbd_strait',
          };
          sim.subcenters.push(cbdSc);
          if (this.field.addHub) {
            this.field.addHub(bestCbd.x, bestCbd.y, 1250, 0.95, { role: 'cbd', era: 'modern_far', label: '' });
            if (this.field.invalidateFieldCache) this.field.invalidateFieldCache();
          }
          if (sim.gen && sim.gen.activateHubHorizon) {
            sim.gen.activateHubHorizon({ x: bestCbd.x, y: bestCbd.y, role: 'cbd' });
          }
        }
      }

      // 2. 寻找内陆腹地的「天河新区（二级组装工业中心）」（距海岸 >= 1100m 的平坦内陆）
      let tianheSc = subs.find((s) => s.level === 1 && (String(s.label || '').includes('天河') || String(s.label || '').includes('天府')));
      if (!tianheSc) {
        let bestInland = null, bestScore = -1e9;
        for (let gy = 10; gy < dim - 10; gy += 2) {
          for (let gx = 10; gx < dim - 10; gx += 2) {
            const idx = gy * dim + gx;
            const ld = this._landDist[idx];
            if (ld < 950) continue; // 必须位于内陆腹地，绝不占海岸线！
            const wp = this._cellToWorld(gx, gy);
            if (!this._isDryFlatLand(wp.x, wp.y)) continue;
            const dMain = Math.hypot(wp.x - mainHub.x, wp.y - mainHub.y);
            if (dMain < 2400 || dMain > 4900) continue;
            const dCbd = cbdSc ? Math.hypot(wp.x - cbdSc.x, wp.y - cbdSc.y) : 3000;
            if (dCbd < 2200) continue;

            // 要求与主城之间陆地连通优先（方便铁路进城）
            const score = Math.min(ld, 2400) * 0.45 - Math.abs(dMain - 3200) * 0.28 - Math.abs(dCbd - 3400) * 0.12;
            if (score > bestScore) { bestScore = score; bestInland = wp; }
          }
        }
        if (bestInland) {
          tianheSc = {
            id: 'tianhe_assembly_inland',
            level: 1,
            x: bestInland.x, y: bestInland.y,
            radius: 1380,
            weight: 0.94,
            label: '🏭 天河新区（内陆二级组装工业中心）',
            role: 'assembly_center',
          };
          sim.subcenters.push(tianheSc);
          if (this.field.addGrid) {
            this.field.addGrid(bestInland.x, bestInland.y, 1280, 1.35, 10);
            this.field.addHub(bestInland.x, bestInland.y, 1220, 0.94, { role: 'industrial_zone', industrialKind: 'heavy', era: 'modern_far', label: '' });
            if (this.field.invalidateFieldCache) this.field.invalidateFieldCache();
          }
          if (sim.gen && sim.gen.activateHubHorizon) {
            sim.gen.activateHubHorizon({ x: bestInland.x, y: bestInland.y, role: 'industrial_zone', industrialKind: 'heavy' });
          }
          if (sim.industrialZones && !sim.industrialZones.zones.some((z) => z.isAssemblyMega)) {
            sim.industrialZones.zones.push({
              id: this._nextId++,
              kind: 'heavy',
              isAssemblyMega: true,
              label: '🏭 天河大型组装工业园',
              fullLabel: '🏭 天河新区大型二级组装工业中心',
              accent: '#f59e0b',
              cx: bestInland.x, cy: bestInland.y,
              angle: 0.18, cosA: Math.cos(0.18), sinA: Math.sin(0.18),
              radius: 1080,
              parentHub: mainHub,
            });
          }
        }
      }
    }

    /**
     * 防坑 4：精确搜索目标点附近的深水岸线落位，确保岸壁严格平行海岸切向、海侧开阔深水、陆侧平坦干地。
     */
    _findBestCoastPort(nearX, nearY, maxSearchR, minSepFromExisting = 650) {
      const dim = this._gridDim, cm = this._cellM;
      let best = null, bestScore = -1e9;

      for (let gy = 6; gy < dim - 6; gy++) {
        for (let gx = 6; gx < dim - 6; gx++) {
          const idx = gy * dim + gx;
          // 寻找紧邻水域的陆地岸线格（_landDist 在 1~2 格之间）
          if (this._landDist[idx] <= 0 || this._landDist[idx] > cm * 1.65) continue;
          const wp = this._cellToWorld(gx, gy);
          const dNear = Math.hypot(wp.x - nearX, wp.y - nearY);
          if (dNear > maxSearchR) continue;
          if (!this._isDryFlatLand(wp.x, wp.y)) continue;

          // 与已有港口保持安全间距
          let tooClose = false;
          for (const p of this.ports) {
            if (Math.hypot(p.x - wp.x, p.y - wp.y) < minSepFromExisting) { tooClose = true; break; }
          }
          if (tooClose) continue;

          // 用 _waterDist 梯度算指向深海的精确法向 (nx, ny)
          const gxW = this._waterDist[idx + 1] - this._waterDist[idx - 1];
          const gyW = this._waterDist[idx + dim] - this._waterDist[idx - dim];
          const gl = Math.hypot(gxW, gyW);
          if (gl < 1e-3) continue;
          const nx = gxW / gl, ny = gyW / gl;

          // 校验海侧 100m..460m 必须连续深水、陆侧 -60m..-180m 必须平坦干地
          let seaClear = true, landClear = true, deepVal = 0;
          for (const d of [110, 220, 340, 460]) {
            const sx = wp.x + nx * d, sy = wp.y + ny * d;
            if (!this._isWaterWorld(sx, sy)) { seaClear = false; break; }
            deepVal += this._waterDist[this._worldToCell(sx, sy).idx];
          }
          if (!seaClear) continue;
          for (const d of [70, 150]) {
            if (!this._isDryFlatLand(wp.x - nx * d, wp.y - ny * d)) { landClear = false; break; }
          }
          if (!landClear) continue;

          const score = deepVal * 0.45 - dNear * 1.15;
          if (score > bestScore) {
            bestScore = score;
            // 沿外海法向 (nx, ny) 以 8m 步长精确贴合真实水陆交界线（确保后续 3/4 陆地 + 1/4 入水 精准无偏移）
            let sx = wp.x, sy = wp.y;
            for (let stepM = 8; stepM <= 180; stepM += 8) {
              const tx = wp.x + nx * stepM, ty = wp.y + ny * stepM;
              if (this._isWaterWorld(tx, ty)) {
                sx = wp.x + nx * (stepM - 4);
                sy = wp.y + ny * (stepM - 4);
                break;
              }
            }
            const angle = Math.atan2(-nx, ny);
            best = { x: sx, y: sy, nx, ny, angle };
          }
        }
      }
      return best;
    }

    /**
     * 查找地图外海深水门户点（用于对外远洋贸易航线出入海峡）。
     */
    _findOpenSeaGateway() {
      if (this.openSeaGate) return this.openSeaGate;
      const dim = this._gridDim;
      let best = null, bestClear = -1;
      // 扫描地图四边外海边界，优先选取净空最大的深海出口
      const candidates = [];
      for (let i = 6; i < dim - 6; i += 2) {
        candidates.push([4, i], [dim - 5, i], [i, 4], [i, dim - 5]);
      }
      for (const [gx, gy] of candidates) {
        const idx = gy * dim + gx;
        const c = this._waterDist[idx];
        if (c > bestClear) {
          bestClear = c;
          const wp = this._cellToWorld(gx, gy);
          best = { x: wp.x, y: wp.y, clearance: c, label: '🌊 远洋国际航道门户（进/出口）' };
        }
      }
      this.openSeaGate = best;
      return best;
    }

    /**
     * 创建二维港口对象（参考 steam_train_port_airport_v2_1_web.zip 的双泊位集装箱码头结构）。
     */
    _ensurePort(key, cfg) {
      if (this._destroyedPortKeys && this._destroyedPortKeys.has(key)) return null;
      if (this._portByKey.has(key)) return this._portByKey.get(key);
      const lengthM = cfg.lengthM || 260;
      const depthM = cfg.depthM || 96;
      const nx = cfg.nx, ny = cfg.ny;
      // 海侧航道停泊与回旋水域入口点（距护岸海侧 260m）
      const berthApproach = { x: cfg.x + nx * 260, y: cfg.y + ny * 260 };
      const turningBasin = { x: cfg.x + nx * 310, y: cfg.y + ny * 310, r: cfg.kind === 'container_hub' ? 160 : 115 };
      // 陆侧港铁联运装卸站位置（距护岸陆侧 95m）
      const railDockPos = { x: cfg.x - nx * (depthM * 0.86), y: cfg.y - ny * (depthM * 0.86) };

      const port = {
        id: this._nextId++,
        key,
        kind: cfg.kind, // 'container_hub' | 'old_city_port' | 'cbd_ferry_port' | 'resource_port'
        label: cfg.label,
        x: cfg.x,
        y: cfg.y,
        nx, ny,
        angle: cfg.angle,
        lengthM,
        depthM,
        cranes: cfg.cranes || (cfg.kind === 'container_hub' ? 4 : 2),
        accent: cfg.accent || '#0ea5e9',
        hasRailDock: Boolean(cfg.hasRailDock),
        railDockPos,
        berthApproach,
        turningBasin,
      };
      this.ports.push(port);
      this._portByKey.set(key, port);
      return port;
    }

    /**
     * 防坑 2 & 3：0% 穿陆地深水中轴线水路 A* + PIANC 大半径平滑 + 陆地碰撞复检。
     */
    _findSeawayPath(startPt, endPt) {
      const dim = this._gridDim;
      const sc = this._worldToCell(startPt.x, startPt.y);
      const ec = this._worldToCell(endPt.x, endPt.y);
      if (this._waterDist[sc.idx] <= 0 || this._waterDist[ec.idx] <= 0) return null;

      const totalStates = dim * dim * 8;
      const gScore = new Float32Array(totalStates);
      gScore.fill(1e12);
      const parentState = new Int32Array(totalStates);
      parentState.fill(-1);
      const closed = new Uint8Array(totalStates);

      const heap = new MinHeap();
      const ux = endPt.x - startPt.x, uy = endPt.y - startPt.y;
      let initDir = 0, bestDot = -2;
      for (let d = 0; d < 8; d++) {
        const dot = DIRS[d].ux * ux + DIRS[d].uy * uy;
        if (dot > bestDot) { bestDot = dot; initDir = d; }
      }
      const h0 = Math.hypot(ec.gx - sc.gx, ec.gy - sc.gy);
      const s0 = sc.idx * 8 + initDir;
      gScore[s0] = 0;
      heap.push({ state: s0, f: h0 });

      let goalState = -1, expanded = 0;
      while (heap.size > 0 && expanded < 34000) {
        const cur = heap.pop();
        const st = cur.state;
        if (closed[st]) continue;
        closed[st] = 1;
        expanded++;

        const cIdx = st >> 3, cDir = st & 7;
        if (cIdx === ec.idx) { goalState = st; break; }
        const cgx = cIdx % dim, cgy = (cIdx / dim) | 0;
        const curG = gScore[st];

        // 仅允许 ±45° 平缓转向，严格禁止直角折弯
        for (let turn = -1; turn <= 1; turn++) {
          const nDir = (cDir + turn + 8) & 7;
          const dInfo = DIRS[nDir];
          const ngx = cgx + dInfo.dx, ngy = cgy + dInfo.dy;
          if (ngx < 1 || ngx >= dim - 1 || ngy < 1 || ngy >= dim - 1) continue;
          const nIdx = ngy * dim + ngx;
          const clr = this._waterDist[nIdx];
          if (clr <= 0) continue; // 硬禁入陆地！

          // 深水中轴线引导：距岸 < 280m 施加强惩罚，自然贴合海峡/海湾深水中轴线
          const shallowPen = clr < 280 ? Math.pow(1 - clr / 280, 2) * 14.0 : 0;
          const turnPen = turn === 0 ? 0 : 0.65;
          const ng = curG + dInfo.len * (1.0 + shallowPen) + turnPen;
          const nState = nIdx * 8 + nDir;
          if (!closed[nState] && ng < gScore[nState]) {
            gScore[nState] = ng;
            parentState[nState] = st;
            heap.push({ state: nState, f: ng + Math.hypot(ec.gx - ngx, ec.gy - ngy) });
          }
        }
      }

      if (goalState === -1) return null;
      const raw = [];
      let curS = goalState;
      while (curS !== -1) {
        const cIdx = curS >> 3;
        raw.push(this._cellToWorld(cIdx % dim, (cIdx / dim) | 0));
        curS = parentState[curS];
      }
      raw.reverse();
      raw[0] = { x: startPt.x, y: startPt.y };
      raw[raw.length - 1] = { x: endPt.x, y: endPt.y };
      return this._smoothSeawaySafe(raw, 480);
    }

    /**
     * 大半径航道平滑 + 逐点陆地碰撞复检（若圆角靠近岸线则自动推向深水梯度，保证 0% 穿陆）。
     */
    _smoothSeawaySafe(raw, minRadiusM) {
      if (raw.length <= 2) return raw;
      const simp = douglasPeucker(raw, 85);
      const dense = [simp[0]];
      for (let i = 1; i < simp.length - 1; i++) {
        const a = simp[i - 1], b = simp[i], c = simp[i + 1];
        const v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
        const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
        if (l1 < 30 || l2 < 30) { dense.push(b); continue; }
        const u1x = v1x / l1, u1y = v1y / l1, u2x = v2x / l2, u2y = v2y / l2;
        const ang = Math.acos(Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y)));
        if (ang > Math.PI * 0.95) { dense.push(b); continue; }
        const cut = Math.min(minRadiusM * Math.tan(Math.min(1.1, (Math.PI - ang) * 0.5)), l1 * 0.45, l2 * 0.45, 560);
        const pS = { x: b.x + u1x * cut, y: b.y + u1y * cut };
        const pE = { x: b.x + u2x * cut, y: b.y + u2y * cut };
        const pC1 = { x: pS.x - u1x * cut * 0.6, y: pS.y - u1y * cut * 0.6 };
        const pC2 = { x: pE.x - u2x * cut * 0.6, y: pE.y - u2y * cut * 0.6 };
        for (let s = 0; s <= 12; s++) dense.push(evalCubicBezier(pS, pC1, pC2, pE, s / 12));
      }
      dense.push(simp[simp.length - 1]);

      // 逐点陆地安全复检：若圆角擦边则沿 _waterDist 梯度推回深水
      const dim = this._gridDim;
      for (let i = 1; i < dense.length - 1; i++) {
        let p = dense[i];
        for (let step = 0; step < 5; step++) {
          const c = this._worldToCell(p.x, p.y);
          if (this._waterDist[c.idx] >= 95 && this._isWaterWorld(p.x, p.y)) break;
          const gxW = (c.gx < dim - 1 ? this._waterDist[c.idx + 1] : 0) - (c.gx > 0 ? this._waterDist[c.idx - 1] : 0);
          const gyW = (c.gy < dim - 1 ? this._waterDist[c.idx + dim] : 0) - (c.gy > 0 ? this._waterDist[c.idx - dim] : 0);
          const gl = Math.hypot(gxW, gyW) || 1;
          p.x += (gxW / gl) * 55;
          p.y += (gyW / gl) * 55;
        }
      }
      return dense;
    }

    _ensureLane(fromKey, fromPt, fromLabel, toKey, toPt, toLabel, kind) {
      const pk = `${fromKey}->${toKey}`;
      if (this._laneByPair.has(pk)) return null;
      this._laneByPair.add(pk);

      const pts = this._findSeawayPath(fromPt, toPt);
      if (!pts || pts.length < 2) return null;

      let lenM = 0, landHits = 0;
      for (let i = 0; i < pts.length; i++) {
        if (!this._isWaterWorld(pts[i].x, pts[i].y)) landHits++;
        if (i > 0) lenM += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      }
      const lane = {
        id: this._nextId++,
        kind, // 'external_sea' | 'inter_port'
        fromKey, toKey,
        fromLabel, toLabel,
        pts,
        lengthKm: +(lenM / 1000).toFixed(2),
        landHits,
      };
      this.lanes.push(lane);
      return lane;
    }

    /**
     * 提供给 RailNetworkManager 的深水集装箱主港港铁联运站信息（防坑 5：港铁真联通）。
     */
    getIntermodalPortStation() {
      const hubPort = this.ports.find((p) => p.hasRailDock);
      if (!hubPort) return null;
      return {
        key: 'port_intermodal_rail',
        label: '🏗 深水港铁路装卸站(港铁联运)',
        x: hubPort.railDockPos.x,
        y: hubPort.railDockPos.y,
        angle: hubPort.angle,
        tracks: 2,
        lengthM: 185,
        widthM: 40,
        accent: '#0ea5e9',
      };
    }

    /**
     * 核打击 / 战乱 / 框选拆除：彻底摧毁命中区域内的船坞、集装箱主港与受影响航线，
     * 并登记已摧毁港口键防止在核弹坑内幽灵复活。
     */
    destroyInArea(pred) {
      let removedPorts = 0;
      let removedLanes = 0;
      const deadKeys = new Set();

      const keptPorts = [];
      for (const pt of this.ports) {
        const hit = pred(pt.x, pt.y)
          || (pt.railDockPos && pred(pt.railDockPos.x, pt.railDockPos.y));
        if (hit) {
          deadKeys.add(pt.key);
          this._portByKey.delete(pt.key);
          this._destroyedPortKeys.add(pt.key);
          removedPorts++;
        } else {
          keptPorts.push(pt);
        }
      }
      this.ports = keptPorts;

      const keptLanes = [];
      for (const ln of this.lanes) {
        const deadEnd = deadKeys.has(ln.fromKey) || deadKeys.has(ln.toKey);
        const hitPath = (ln.pts || []).some((pt) => pred(pt.x, pt.y));
        if (deadEnd || hitPath) {
          removedLanes++;
        } else {
          keptLanes.push(ln);
        }
      }
      this.lanes = keptLanes;
      return { removedPorts, removedLanes };
    }

    syncFromCityState(sim) {
      if (!sim || !this.isHarborCity()) return;
      if (this._lastSyncMonth >= 0 && sim.totalMonths - this._lastSyncMonth < 8) return;
      this._lastSyncMonth = sim.totalMonths;

      const tech = sim.tech;
      const hasPortTech = Boolean(!tech || tech.hasUnlocked('e1_port'));
      const hasSteelShipTech = Boolean(!tech || tech.hasUnlocked('e2_steelship'));
      if (!hasPortTech) return;

      this._ensureWaterFields();
      // 1. 现代电气化/混凝土之后锚定海峡三中心格局
      const matReady = !sim.getMainCityMaturity || sim._fastOneShot || sim.getMainCityMaturity().readyForSubcenters;
      if (!sim.isMedieval && matReady && (!tech || tech.hasUnlocked('e2_build3'))) {
        this._ensureStraitThreeCenters(sim);
      }

      // 早期解锁 e1_port 先建老城商港；解锁 e2_steelship 后升级深水集装箱主港与现代跨海航线！
      if (!hasPortTech) return;
      // v10.3.1 严格科技门控：未点亮 e2_steelship（钢制货轮与深水港）前，严禁生成深水集装箱主港与任何现代海上货运航线！
      const portStageReady = hasSteelShipTech;
      if (!portStageReady) {
        // 仅允许保留老城中世纪木船码头的静态地标（不建深水集装箱港、不生成货轮航线！）
        const mainHub0 = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
        if (!this._portByKey.has('old_city_port')) {
          const spot0 = this._findBestCoastPort(mainHub0.x, mainHub0.y, 1800, 600);
          if (spot0) {
            this._ensurePort('old_city_port', Object.assign(spot0, {
              kind: 'old_city_port',
              label: '⚓ 老城木船码头',
              lengthM: 160, depthM: 64, cranes: 0, accent: '#38bdf8', hasRailDock: false,
            }));
          }
        }
        this.lanes = [];
        this._laneByPair.clear();
        this.ports = this.ports.filter((p) => p && p.key === 'old_city_port');
        for (const k of Array.from(this._portByKey.keys())) {
          if (k !== 'old_city_port') this._portByKey.delete(k);
        }
        return;
      }

      const mainHub = (this.field.hubs && this.field.hubs[0]) || { x: 0, y: 0 };
      const subs = sim.subcenters || [];
      const cbdSc = subs.find((s) => s.level === 1 && String(s.label || '').includes('高新')) || null;
      const tianheSc = subs.find((s) => s.level === 1 && (String(s.label || '').includes('天河') || String(s.label || '').includes('天府'))) || null;

      // 2. 建设「老城客货商港」（海峡一侧老城区岸线）
      let pOld = this._portByKey.get('old_city_port');
      if (!pOld) {
        const spot = this._findBestCoastPort(mainHub.x, mainHub.y, 1800, 600);
        if (spot) {
          pOld = this._ensurePort('old_city_port', Object.assign(spot, {
            kind: 'old_city_port',
            label: '⚓ 老城客货商港',
            lengthM: 220, depthM: 82, cranes: 2, accent: '#38bdf8', hasRailDock: false,
          }));
        }
      }

      // 3. 建设「高新CBD滨水港」（海峡对岸 CBD 岸线）
      let pCbd = this._portByKey.get('cbd_ferry_port');
      if (!pCbd && cbdSc) {
        const spot = this._findBestCoastPort(cbdSc.x, cbdSc.y, 1800, 600);
        if (spot) {
          pCbd = this._ensurePort('cbd_ferry_port', Object.assign(spot, {
            kind: 'cbd_ferry_port',
            label: '⚓ 高新CBD滨水港',
            lengthM: 210, depthM: 76, cranes: 2, accent: '#a855f7', hasRailDock: false,
          }));
        }
      }

      // 4. 建设「深水集装箱主港（港铁联运）」（面向天河内陆工业中心最近的深水海岸，参考 steam_train_port_airport_v2_1_web.zip）
      const hasModernContainer = Boolean(sim && sim.tech && (sim.tech.hasUnlocked('e3_mine2') || sim.tech.hasUnlocked('e3_asphalt')));
      const megaLabel = hasModernContainer ? '🏗 深水集装箱主港(港铁联运)' : '⚓ 工业深水港(港铁联运)';
      let pMega = this._portByKey.get('container_hub');
      if (!pMega) {
        const targetX = tianheSc ? (tianheSc.x * 0.65 + mainHub.x * 0.35) : (mainHub.x + 1200);
        const targetY = tianheSc ? (tianheSc.y * 0.65 + mainHub.y * 0.35) : (mainHub.y + 800);
        const spot = this._findBestCoastPort(targetX, targetY, 3400, 900);
        if (spot) {
          pMega = this._ensurePort('container_hub', Object.assign(spot, {
            kind: 'container_hub',
            label: megaLabel,
            lengthM: 320, depthM: 112, cranes: 4, accent: '#f97316', hasRailDock: true,
          }));
        }
      } else if (pMega.label !== megaLabel) {
        pMega.label = megaLabel;
      }

      // 5. 为沿海卫星镇（如滨海林木镇）补建沿海资源港
      const hubs = this.field.hubs || [];
      for (let i = 1; i < hubs.length; i++) {
        const h = hubs[i];
        if (!String(h.label || '').includes('滨海')) continue;
        const rk = `res_port_${i}`;
        if (!this._portByKey.has(rk)) {
          const spot = this._findBestCoastPort(h.x, h.y, 1500, 750);
          if (spot) {
            this._ensurePort(rk, Object.assign(spot, {
              kind: 'resource_port',
              label: `⚓ ${String(h.label).replace(/镇.*/, '')}散货港`,
              lengthM: 175, depthM: 68, cranes: 2, accent: '#10b981', hasRailDock: false,
            }));
          }
        }
      }

      // 6. 规划双层航线：对外远洋国际航线 + 港际跨海峡/沿海航线
      const seaGate = this._findOpenSeaGateway();
      if (seaGate && pMega) {
        this._ensureLane(pMega.key, pMega.berthApproach, pMega.label, 'open_sea', seaGate, seaGate.label, 'external_sea');
      }
      if (seaGate && pOld) {
        this._ensureLane(pOld.key, pOld.berthApproach, pOld.label, 'open_sea', seaGate, seaGate.label, 'external_sea');
      }
      if (pOld && pCbd) {
        this._ensureLane(pOld.key, pOld.berthApproach, pOld.label, pCbd.key, pCbd.berthApproach, pCbd.label, 'inter_port');
      }
      if (pOld && pMega) {
        this._ensureLane(pOld.key, pOld.berthApproach, pOld.label, pMega.key, pMega.berthApproach, pMega.label, 'inter_port');
      }
      if (pCbd && pMega) {
        this._ensureLane(pCbd.key, pCbd.berthApproach, pCbd.label, pMega.key, pMega.berthApproach, pMega.label, 'inter_port');
      }
      for (const rp of this.ports) {
        if (rp.kind === 'resource_port' && pMega) {
          this._ensureLane(rp.key, rp.berthApproach, rp.label, pMega.key, pMega.berthApproach, pMega.label, 'inter_port');
        }
      }
    }

    /**
     * 渲染二维航运系统：
     * - 航道：对外远洋深海航道（亮青蓝双虚线 + 货轮俯视剪影）与港际跨海航线（翠绿短途航标线）；
     * - 港口：精确贴合岸线的混凝土码头坪、护岸黄色警示线、红色岸桥俯视大梁、彩色集装箱堆场阵列、港内双股铁道与海侧回旋水域圆标。
     */
    render(renderer) {
      if (!this.showMaritime || !this.isHarborCity()) return;
      if (!this.ports.length && !this.lanes.length) return;
      const ctx = renderer.ctx;
      const z = renderer.cam.zoom;

      // 1. 渲染航运航线
      let _staticShipBudget = (renderer && renderer.sim && renderer.sim.economy && renderer.sim.economy.craftedFleet)
        ? Math.floor(renderer.sim.economy.craftedFleet.ship || 0) : 0;
      for (const lane of this.lanes) {
        const pts = lane.pts;
        if (!pts || pts.length < 2) continue;
        const isExt = lane.kind === 'external_sea';

        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // 航道柔和荧光底带
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const sp = renderer.worldToScreen(pts[i].x, pts[i].y);
          if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        }
        ctx.strokeStyle = isExt ? 'rgba(14, 165, 233, 0.24)' : 'rgba(16, 185, 129, 0.22)';
        ctx.lineWidth = Math.max(4.5, (isExt ? 24 : 15) * z);
        ctx.stroke();

        // 航道中轴虚线
        ctx.setLineDash(isExt ? [Math.max(8, 18 * z), Math.max(5, 11 * z)] : [Math.max(5, 10 * z), Math.max(4, 8 * z)]);
        ctx.strokeStyle = isExt ? '#e0f2fe' : '#a7f3d0';
        ctx.lineWidth = Math.max(1.6, (isExt ? 3.8 : 2.6) * z);
        ctx.stroke();
        ctx.setLineDash([]);

        // 在航线中段绘制俯视货轮/渡轮图标（含尖船首、白色驾驶楼与集装箱甲板）
        const suppressStaticShips = Boolean(renderer && renderer.sim && renderer.sim.traffic && renderer.sim.traffic.enabled);
        const rawIdxs = (suppressStaticShips || _staticShipBudget <= 0) ? [] : (isExt ? [Math.floor(pts.length * 0.38), Math.floor(pts.length * 0.72)] : [Math.floor(pts.length * 0.5)]);
        const shipIdxs = rawIdxs.slice(0, _staticShipBudget);
        _staticShipBudget = Math.max(0, _staticShipBudget - shipIdxs.length);
        for (const idx of shipIdxs) {
          if (idx <= 0 || idx >= pts.length - 1) continue;
          const a = renderer.worldToScreen(pts[idx].x, pts[idx].y);
          const b = renderer.worldToScreen(pts[idx + 1].x, pts[idx + 1].y);
          const ang = Math.atan2(b.y - a.y, b.x - a.x);
          const sl = Math.max(13, (isExt ? 46 : 30) * z);
          const sw = Math.max(5.5, (isExt ? 15 : 10) * z);

          ctx.save();
          ctx.translate(a.x, a.y);
          ctx.rotate(ang);
          // 船尾白色尾流
          ctx.beginPath();
          ctx.moveTo(-sl * 0.45, -sw * 0.35);
          ctx.lineTo(-sl * 1.05, -sw * 0.7);
          ctx.lineTo(-sl * 1.05, sw * 0.7);
          ctx.lineTo(-sl * 0.45, sw * 0.35);
          ctx.closePath();
          ctx.fillStyle = 'rgba(224, 242, 254, 0.38)';
          ctx.fill();

          // 船体 + 尖船首
          ctx.beginPath();
          ctx.moveTo(-sl * 0.5, -sw * 0.5);
          ctx.lineTo(sl * 0.25, -sw * 0.5);
          ctx.lineTo(sl * 0.58, 0);
          ctx.lineTo(sl * 0.25, sw * 0.5);
          ctx.lineTo(-sl * 0.5, sw * 0.5);
          ctx.closePath();
          ctx.fillStyle = '#1e293b';
          ctx.fill();
          ctx.strokeStyle = isExt ? '#38bdf8' : '#34d399';
          ctx.lineWidth = 1.2;
          ctx.stroke();

          // 甲板彩色集装箱色块 + 船尾白色驾驶楼
          ctx.fillStyle = isExt ? '#e8743b' : '#ebb949';
          ctx.fillRect(-sl * 0.18, -sw * 0.32, sl * 0.36, sw * 0.64);
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(-sl * 0.44, -sw * 0.36, sl * 0.18, sw * 0.72);
          ctx.restore();
        }
        ctx.restore();
      }

      // 2. 渲染外海国际航道门户标牌
      if (this.openSeaGate) {
        const gp = renderer.worldToScreen(this.openSeaGate.x, this.openSeaGate.y);
        ctx.save();
        ctx.beginPath();
        ctx.arc(gp.x, gp.y, Math.max(8, 22 * z), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(14, 165, 233, 0.32)';
        ctx.fill();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 2;
        ctx.stroke();
        const tw = 164, th = 22;
        const bx = Math.max(tw * 0.5 + 8, Math.min(renderer.canvas.width - tw * 0.5 - 8, gp.x));
        const by = Math.max(82, Math.min(renderer.canvas.height - 20, gp.y - 24));
        ctx.fillStyle = 'rgba(12, 74, 110, 0.92)';
        ctx.fillRect(bx - tw * 0.5, by - th * 0.5, tw, th);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(bx - tw * 0.5, by - th * 0.5, tw, th);
        ctx.fillStyle = '#f0f9ff';
        ctx.font = 'bold 11px "DejaVu Sans", "Droid Sans Fallback", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (renderer._mirrorFlipX) { ctx.save(); ctx.translate(bx, by); ctx.scale(-1, 1); ctx.fillText(this.openSeaGate.label, 0, 0); ctx.restore(); }
        else ctx.fillText(this.openSeaGate.label, bx, by);
        ctx.restore();
      }

      // 3. 渲染二维港口码头（混凝土坪 + 黄色护岸线 + 红色岸桥 + 彩色集装箱堆场 + 回旋水域）
      for (const port of this.ports) {
        // 3a. 海侧回旋水域虚线圆（PIANC Turning Basin）
        const tb = renderer.worldToScreen(port.turningBasin.x, port.turningBasin.y);
        ctx.save();
        ctx.beginPath();
        ctx.arc(tb.x, tb.y, Math.max(9, port.turningBasin.r * z), 0, Math.PI * 2);
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.52)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        // 3b. 码头主体（+Y 指向海侧 nx,ny；-Y 指向陆侧）
        const cp = renderer.worldToScreen(port.x, port.y);
        const wPx = Math.max(30, port.lengthM * z);
        const dPx = Math.max(14, port.depthM * z);
        ctx.save();
        ctx.translate(cp.x, cp.y);
        ctx.rotate(port.angle);

        // 混凝土码头坪：严格遵循 3/4 在陆地 (-0.75*dPx..0) + 1/4 探入深水 (0..+0.25*dPx)
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-wPx * 0.5, -dPx * 0.75, wPx, dPx);
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(-wPx * 0.5, -dPx * 0.75, wPx, dPx);

        // 深水护岸墙 + 黄色安全警示线（沿探入水中的前端泊位岸壁 y = +0.16..+0.25*dPx）
        ctx.fillStyle = '#64748b';
        ctx.fillRect(-wPx * 0.5, dPx * 0.17, wPx, dPx * 0.09);
        ctx.fillStyle = '#ebb949';
        ctx.fillRect(-wPx * 0.48, dPx * 0.11, wPx * 0.96, Math.max(1.5, dPx * 0.055));

        // 彩色集装箱堆场（坐落在陆地侧 3/4 区间内）
        const cols = port.kind === 'container_hub' ? 8 : 5;
        const rows = 2;
        const cw = (wPx * 0.84) / cols;
        const ch = dPx * 0.15;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            ctx.fillStyle = CONTAINER_COLORS[(r * 5 + c * 3) % CONTAINER_COLORS.length];
            ctx.fillRect(-wPx * 0.42 + c * cw + 1, -dPx * 0.52 + r * (ch + 1.5), Math.max(2, cw - 2.2), Math.max(2, ch));
          }
        }

        // 标志性红色集装箱岸桥俯视大梁（架设在探入水中的 1/4 前沿泊位上，悬臂伸向海面船位）
        const crCnt = port.cranes || 2;
        for (let i = 0; i < crCnt; i++) {
          const cx = crCnt === 1 ? 0 : (-wPx * 0.36 + (wPx * 0.72) * (i / (crCnt - 1)));
          ctx.fillStyle = '#d13f31';
          ctx.fillRect(cx - Math.max(1.6, 4.5 * z), -dPx * 0.12, Math.max(3.2, 9 * z), dPx * 0.72);
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(cx - Math.max(1.0, 2.6 * z), dPx * 0.14, Math.max(2.0, 5.2 * z), Math.max(2.0, 6 * z));
        }

        // 若支持港铁联运，在陆地后方绘制港内双股铁道
        if (port.hasRailDock) {
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = Math.max(2.0, 4.5 * z);
          ctx.beginPath();
          ctx.moveTo(-wPx * 0.5, -dPx * 0.65);
          ctx.lineTo(wPx * 0.5, -dPx * 0.65);
          ctx.stroke();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = Math.max(0.8, 1.4 * z);
          ctx.beginPath();
          ctx.moveTo(-wPx * 0.5, -dPx * 0.68);
          ctx.lineTo(wPx * 0.5, -dPx * 0.68);
          ctx.moveTo(-wPx * 0.5, -dPx * 0.62);
          ctx.lineTo(wPx * 0.5, -dPx * 0.62);
          ctx.stroke();
        }
        ctx.restore();

        // 3c. 水平清晰港口标牌
        ctx.save();
        const tagW = Math.max(122, port.label.length * 10.5);
        const tagH = 22;
        const ty = port.hasRailDock ? (cp.y + Math.max(24, dPx * 0.65) + 12) : (cp.y - Math.max(22, dPx * 0.85) - 10);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(cp.x - tagW * 0.5, ty - tagH * 0.5, tagW, tagH);
        ctx.strokeStyle = port.accent;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(cp.x - tagW * 0.5, ty - tagH * 0.5, tagW, tagH);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 11px "DejaVu Sans", "Droid Sans Fallback", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (renderer._mirrorFlipX) { ctx.save(); ctx.translate(cp.x, ty); ctx.scale(-1, 1); ctx.fillText(port.label, 0, 0); ctx.restore(); }
        else ctx.fillText(port.label, cp.x, ty);
        ctx.restore();
      }
    }
  }

  window.MaritimeNetworkManager = MaritimeNetworkManager;
})();
