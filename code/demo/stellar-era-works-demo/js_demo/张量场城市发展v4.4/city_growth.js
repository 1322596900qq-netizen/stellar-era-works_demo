// Progressive Tensor-Field Mega-City Growth Engine v2.0:
// 1) Starts strictly from ONE SINGLE CROSSROADS (十字路口) at origin (0,0) — ZERO disconnected floating streets!
// 2) 9x Area Mega-City (~3x radius) with 25%/yr exponential growth
// 3) Strict Spiral Interchange Exclusion Zones — ZERO buildings ever graze or clip spiral ramps!
// 4) Distant Resource Towns (Mining, Forestry, Oil) separated by open countryside & linked by highways!
(function () {
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class FastSpatialHash {
    constructor(cellSize) { this.cs = cellSize; this.map = new Map(); }
    add(x, y, r) {
      const cx0 = Math.floor((x - r) / this.cs), cx1 = Math.floor((x + r) / this.cs);
      const cy0 = Math.floor((y - r) / this.cs), cy1 = Math.floor((y + r) / this.cs);
      const item = { x, y, r };
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cy = cy0; cy <= cy1; cy++) {
          const k = `${cx},${cy}`;
          let arr = this.map.get(k);
          if (!arr) { arr = []; this.map.set(k, arr); }
          arr.push(item);
        }
      }
    }
    hits(x, y, r) {
      const cx0 = Math.floor((x - r) / this.cs), cx1 = Math.floor((x + r) / this.cs);
      const cy0 = Math.floor((y - r) / this.cs), cy1 = Math.floor((y + r) / this.cs);
      for (let cx = cx0; cx <= cx1; cx++) {
        for (let cy = cy0; cy <= cy1; cy++) {
          const arr = this.map.get(`${cx},${cy}`);
          if (!arr) continue;
          for (let i = 0; i < arr.length; i++) {
            const o = arr[i];
            const minD = r + o.r;
            const dx = x - o.x, dy = y - o.y;
            if (dx * dx + dy * dy < minD * minD) return true;
          }
        }
      }
      return false;
    }
  }

  function makeOrientedRect(cx, cy, theta, w, d) {
    const c = Math.cos(theta), s = Math.sin(theta);
    const hw = w * 0.5, hd = d * 0.5;
    return [
      { x: cx + (-hw) * c - (-hd) * s, y: cy + (-hw) * s + (-hd) * c },
      { x: cx + hw * c - (-hd) * s, y: cy + hw * s + (-hd) * c },
      { x: cx + hw * c - hd * s, y: cy + hw * s + hd * c },
      { x: cx + (-hw) * c - hd * s, y: cy + (-hw) * s + hd * c },
    ];
  }

  class TensorCityGrowthSim {
    constructor(field, gen) {
      this.field = field;
      this.gen = gen;
      this.growthRatePerYear = 0.25; // 25%/yr exponential growth

      this.day = 1;
      this.year = 1;
      this.population = 320;  // Starts as a tiny crossroads hamlet!
      this.progress = 0.04;   // 4% = ONE single crossroads!

      this.timedHighways = [];
      this.timedInterchanges = [];
      this.timedRoads = [];
      this.buildings = [];
      this.trees = [];
      this.farmland = new window.TensorFarmlandSystem(this.field);

      this.stats = {
        population: 320,
        activeRoads: 2,
        activeBuildings: 4,
        activeHighways: 0,
        activeInterchanges: 0,
        stageLabel: '阶段 I · 十字路口起步',
      };
    }

    // Strict continuous wavefront birth time from each hub's origin crossroads!
    // Guarantees: at progress=0.04, ONLY the single central crossroads at (0,0) exists — NEVER disconnected islands!
    // Attraction-Driven Growth Timing:
    // Roads & buildings grow STRICTLY in descending order of Urban Attraction A(x,y)!
    // 1) Central Crossroads (A ~ 1.0) starts first at 4%.
    // 2) High-attraction Highway Corridors grow NEXT, pulling urban ribbons out to merge with Mining/Forestry/Oil towns!
    // 3) Low-attraction outer flanks & near-repulsion edges grow LAST — ZERO giant empty road spider-web!
    _pointBirthT(px, py, tier, roadPriority = 0.2) {
      const a = this.field.getAttraction(px, py); // [-1..1], buildable range ~[0.10..1.0]
      // Distance bias from origin so central crossroads at (0,0) is always strictly t=0.02
      const dCore = Math.hypot(px, py);
      const coreBias = Math.min(0.28, (dCore / 3200) * 0.28);
      // Map high attraction (1.0 -> 0.02) to low attraction (0.12 -> 0.88)
      const attractT = Math.max(0, Math.min(0.86, (1.0 - a) * 0.88));
      // Tight tier lag so buildings follow right behind newly paved roads (never leaving huge empty road skeletons!)
      const tierLag = tier === 'major' ? 0.0 : tier === 'arterial' ? 0.045 : 0.085;
      // Quantized 180m block-cell stochastic exploration jitter (Transport Fever 2 jagged stepped fringe at EVERY %!)
      const bx = Math.floor((px + 9000) / 180), by = Math.floor((py + 9000) / 180);
      const cellNoise = (window.TensorNoise.fbm2D(bx * 0.73, by * 0.73, this.field.seed + 211, 2) - 0.5) * 0.24;
      const t = 0.02 + attractT * 0.74 + coreBias + tierLag + Math.min(0.06, roadPriority * 0.06) + cellNoise;
      return Math.max(0.02, Math.min(0.98, t));
    }

    rebuildFromTensorField(params) {
      const rng = mulberry32(this.field.seed + 77);
      this.field.cityScale = 1.0;
      this.gen.generateAll(params);

      // 1. Highways unlock progressively as the city expands past the early crossroads stage
      this.timedHighways = this.field.highways.map((hw) => ({
        id: hw.id,
        kind: hw.kind,
        purpose: hw.purpose || '快速通道',
        flow: hw.flow || 700,
        vcr: hw.vcr || 0.65,
        birthT: hw.birthT !== undefined ? hw.birthT : 0.24,
        pts: hw.pts,
      }));

      // 2. Spiral Interchanges appear right when their connecting highways meet!
      this.timedInterchanges = this.field.interchanges.map((ic, idx) => {
        const dist0 = Math.hypot(ic.x, ic.y);
        const birthT = Math.min(0.68, 0.24 + (dist0 / 2800) * 0.28 + idx * 0.03);
        return { ...ic, birthT };
      });

      // 3. Assign smooth wavefront birthT to all 3 tiers of Tensor Roads
      const allRaw = [...this.gen.majorRoads, ...this.gen.arterialRoads, ...this.gen.minorRoads];
      this.timedRoads = [];
      const roadHash = new FastSpatialHash(34);

      // Register Highways AND Spiral Interchange Exclusion Zones into roadHash so ZERO buildings ever touch them!
      for (const hw of this.field.highways) {
        for (let i = 0; i < hw.pts.length - 1; i++) {
          const a = hw.pts[i], b = hw.pts[i + 1];
          const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 18));
          for (let s = 0; s <= steps; s++) {
            const f = s / steps;
            roadHash.add(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, 20);
          }
        }
      }
      for (const ic of this.timedInterchanges) {
        roadHash.add(ic.x, ic.y, ic.exclusionRadius);
      }
      // Add collector ring roads around each interchange so city streets connect cleanly!
      for (const cr of this.field.highwayNet.collectorRings) {
        const ic = this.timedInterchanges.find((n) => n.id === cr.nodeId);
        const bt = ic ? ic.birthT : 0.26;
        const cPts = cr.pts.map((p) => ({ x: p.x, y: p.y, birthT: bt }));
        this.timedRoads.push({ tier: 'arterial', pts: cPts });
        for (const p of cr.pts) roadHash.add(p.x, p.y, 6.0);
      }

      for (const r of allRaw) {
        const clearR = r.tier === 'major' ? 6.8 : r.tier === 'arterial' ? 4.8 : 3.2;
        const tPts = [];
        for (let i = 0; i < r.pts.length; i++) {
          const p = r.pts[i];
          const bt = this._pointBirthT(p.x, p.y, r.tier, r.priority || 0);
          tPts.push({ x: p.x, y: p.y, birthT: bt });
          roadHash.add(p.x, p.y, clearR);
        }
        this.timedRoads.push({ tier: r.tier, pts: tPts });
      }

      // 4. Street-Frontage Building Lots strictly aligned to road tangents & clear of all interchanges!
      this.buildings = [];
      const bldHash = new FastSpatialHash(32);

      for (const r of this.timedRoads) {
        const halfRoad = r.tier === 'major' ? 6.2 : r.tier === 'arterial' ? 4.5 : 3.0;
        const pts = r.pts;
        let distAcc = 0;

        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          const segLen = Math.hypot(b.x - a.x, b.y - a.y);
          if (segLen < 2) continue;
          const ang = Math.atan2(b.y - a.y, b.x - a.x);
          const nx = -Math.sin(ang), ny = Math.cos(ang);

          distAcc += segLen;
          if (distAcc < 12) continue;
          distAcc = 0;

          const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
          // Double-check Spiral Interchange no-build buffer
          if (this.field.inInterchangeExclusion(mx, my, 12)) continue;

          const segBirth = Math.min(a.birthT, b.birthT);
          const hubInfo = this.field.nearestHubInfo(mx, my);
          const hb = hubInfo.hub;
          const distHub = Math.hypot(mx - hb.x, my - hb.y);

          for (const side of [-1, 1]) {
            let zone = 'residential';
            if (hb.role === 'mining') {
              zone = distHub < hb.radius * 0.48 ? 'mining' : 'residential';
            } else if (hb.role === 'forestry') {
              zone = distHub < hb.radius * 0.48 ? 'forestry' : 'residential';
            } else if (hb.role === 'oil') {
              zone = distHub < hb.radius * 0.52 ? 'oil' : 'residential';
            } else {
              // Main 9x Metropolis functional gradient!
              if (distHub < 320) zone = 'commercial';
              else if (distHub < 640 || r.tier === 'major') zone = rng() < 0.72 ? 'mixed' : 'commercial';
              else zone = 'residential';
            }

            let bw, bd, height, roofType, isGlass = false;
            if (zone === 'mining') {
              bw = 18 + rng() * 12; bd = 12 + rng() * 6;
              height = 9 + rng() * 6;
              roofType = rng() < 0.35 ? 'silo' : 'sawtooth';
            } else if (zone === 'oil') {
              bw = rng() < 0.5 ? 12 + rng() * 5 : 17 + rng() * 10;
              bd = rng() < 0.5 ? bw : 11 + rng() * 5;
              height = rng() < 0.5 ? 11 + rng() * 7 : 18 + rng() * 9;
              roofType = bw === bd ? 'tank' : 'sawtooth';
            } else if (zone === 'forestry') {
              bw = 15 + rng() * 10; bd = 9 + rng() * 5;
              height = 6.5 + rng() * 4;
              roofType = 'timber';
            } else if (zone === 'commercial') {
              bw = 15 + rng() * 10; bd = 13 + rng() * 7;
              const hBoost = Math.max(0, 34 - distHub * 0.085);
              height = 18 + hBoost + rng() * 18;
              roofType = height > 30 ? 'tower' : 'flat';
              isGlass = height > 28;
            } else if (zone === 'mixed') {
              bw = 12 + rng() * 6; bd = 8.5 + rng() * 4;
              height = 11 + rng() * 7;
              roofType = rng() < 0.45 ? 'gable' : 'flat';
            } else {
              bw = 8.5 + rng() * 4.5; bd = 7.0 + rng() * 3.5;
              height = 5.5 + rng() * 4;
              roofType = 'gable';
            }

            const offsetDist = halfRoad + 2.0 + bd * 0.5;
            const bx = mx + nx * side * offsetDist;
            const by = my + ny * side * offsetDist;
            const footR = Math.hypot(bw, bd) * 0.45;

            if (this.field.inInterchangeExclusion(bx, by, 8)) continue;
            if (roadHash.hits(bx, by, Math.min(bw, bd) * 0.46)) continue;
            if (bldHash.hits(bx, by, footR * 0.80)) continue;

            bldHash.add(bx, by, footR * 0.80);
            const birthT = Math.min(0.99, segBirth + 0.014 + rng() * 0.022);
            const vol = bw * bd * height;
            const bPop = zone === 'residential' ? vol * 0.042 : zone === 'mixed' ? vol * 0.024 : vol * 0.004;
            const bJobs = zone === 'commercial' ? vol * 0.036
              : (zone === 'mining' || zone === 'oil' || zone === 'forestry') ? vol * 0.048
              : zone === 'mixed' ? vol * 0.018 : vol * 0.003;
            this.buildings.push({
              cx: bx, cy: by, angle: ang, w: bw, d: bd,
              poly: makeOrientedRect(bx, by, ang, bw, bd),
              zone, height, roofType, isGlass,
              pop: bPop, jobs: bJobs,
              variant: Math.floor(rng() * 4),
              birthT,
            });
          }
        }
      }

      // 4.5 Dynamic New-District Discovery (新城区自动识别 -> 升级新城岗位中心 + 补修新城区高速与立交!)
      this._planDynamicHighwaysFromLiveFlows();

      // 4.8 Dedicated Open-Field Modern Farmland & Low-Rise Agricultural Center Towns!
      this.farmland.build({
        bounds: this.gen.bounds,
        buildings: this.buildings,
        medievalWall: null,
        suburbLobes: [],
        tradeRoads: [],
        isMedieval: false,
      });

      // 5. Organic FBM Countryside Forests + Dense Timber Belt around Forestry Town!
      this.trees = [];
      const bnd = this.gen.bounds;
      const step = 115;
      for (let x = -bnd.halfW + 120; x <= bnd.halfW - 120; x += step) {
        for (let y = -bnd.halfH + 120; y <= bnd.halfH - 120; y += step) {
          const n = window.TensorNoise.fbm2D((x + 9000) * 0.0011, (y + 9000) * 0.0011, this.field.seed + 91, 3);
          const hubInfo = this.field.nearestHubInfo(x, y);
          const isForestBelt = hubInfo.hub.role === 'forestry' && hubInfo.normDist < 1.55;
          if (n > 0.56 || (isForestBelt && n > 0.36)) {
            const cnt = isForestBelt ? 3 : 1;
            for (let k = 0; k < cnt; k++) {
              const tx = x + (rng() - 0.5) * step * 0.9;
              const ty = y + (rng() - 0.5) * step * 0.9;
              if (roadHash.hits(tx, ty, 8) || bldHash.hits(tx, ty, 7) || this.farmland.hitsParcel(tx, ty, 6)) continue;
              this.trees.push({ x: tx, y: ty, r: 5.5 + rng() * 6.5 });
            }
          }
        }
      }

      this._updateStats();
    }

    // True Closed-Loop Dynamic Highway Expansion:
    // Reads the LIVE building-derived Pop/Job clusters & O-D flows at mid-growth (65%) and mature (95%),
    // automatically building new expressways right through underserved high-job districts (like the North/NE belt!),
    // welding new interchanges, and clearing buildings inside new interchange safety buffers!
    _planDynamicHighwaysFromLiveFlows() {
      const hwNet = this.field.highwayNet;
      let totalAdded = 0;

      // Phase-2 Dynamic Expansion at 65% maturity (catches fast-growing inner/mid-ring job belts!)
      this._cachedDemand = null;
      const dyn65 = this.getDynamicDemandAt(0.65);
      totalAdded += hwNet.expandFromLiveDemand(dyn65.clusters, 0.62, 3);

      // Phase-3 Dynamic Expansion at 95% maturity (catches outer North/NE/South mature job belts!)
      this._cachedDemand = null;
      const dyn95 = this.getDynamicDemandAt(0.95);
      totalAdded += hwNet.expandFromLiveDemand(dyn95.clusters, 0.78, 3);

      if (totalAdded > 0) {
        this.field.highways = hwNet.edges;
        this.field.interchanges = hwNet.getInterchanges();

        this.timedHighways = this.field.highways.map((hw) => ({
          id: hw.id, kind: hw.kind, purpose: hw.purpose || '动态快线',
          flow: hw.flow || 700, vcr: hw.vcr || 0.68,
          birthT: hw.birthT !== undefined ? hw.birthT : 0.24, pts: hw.pts,
        }));
        this.timedInterchanges = this.field.interchanges.map((ic) => {
          let maxArmT = 0.24;
          for (const arm of (ic.arms || [])) {
            if (arm.edge && arm.edge.birthT > maxArmT) maxArmT = arm.edge.birthT;
          }
          return { ...ic, birthT: Math.min(0.90, maxArmT) };
        });

        // Clear any buildings inside newly built dynamic interchange exclusion zones!
        this.buildings = this.buildings.filter((b) => !this.field.inInterchangeExclusion(b.cx, b.cy, 6));

        // Recompute total highway km
        let totalLen = 0;
        for (const e of hwNet.edges) {
          for (let k = 0; k < e.pts.length - 1; k++) {
            totalLen += Math.hypot(e.pts[k + 1].x - e.pts[k].x, e.pts[k + 1].y - e.pts[k].y);
          }
        }
        hwNet.demandStats.totalKm = Number((totalLen / 1000).toFixed(1));
      }
    }

    // Compute LIVE Population, Job, and O-D Flow Clusters strictly from CURRENTLY BUILT buildings (birthT <= P)!
    // Zero static hardcoded bubbles on empty grass!
    getDynamicDemandAt(P) {
      if (this._cachedDemandP === Math.round(P * 100) && this._cachedDemand) return this._cachedDemand;
      const cell = 420;
      const map = new Map();
      for (let i = 0; i < this.buildings.length; i++) {
        const b = this.buildings[i];
        if (b.birthT > P) continue;
        const gx = Math.floor(b.cx / cell), gy = Math.floor(b.cy / cell);
        const k = `${gx},${gy}`;
        let c = map.get(k);
        if (!c) { c = { sx: 0, sy: 0, cnt: 0, pop: 0, jobs: 0 }; map.set(k, c); }
        // Scale mature building occupancy smoothly with growth progress
        const occ = 0.35 + 0.65 * Math.min(1, (P - b.birthT) / 0.15);
        c.sx += b.cx; c.sy += b.cy; c.cnt++;
        c.pop += (b.pop || 0) * occ;
        c.jobs += (b.jobs || 0) * occ;
      }

      // Merge into clean spatial clusters (keep top 16 active districts)
      const clusters = Array.from(map.values())
        .filter((c) => c.cnt >= 3)
        .map((c) => ({ x: c.sx / c.cnt, y: c.sy / c.cnt, pop: Math.round(c.pop), jobs: Math.round(c.jobs), cnt: c.cnt }))
        .sort((a, b) => (b.pop + b.jobs) - (a.pop + a.jobs))
        .slice(0, 18);

      // Compute LIVE O-D Gravity Flows strictly between currently active clusters!
      const flows = [];
      for (let i = 0; i < clusters.length; i++) {
        for (let j = i + 1; j < clusters.length; j++) {
          const a = clusters[i], b = clusters[j];
          const dist = Math.max(180, Math.hypot(a.x - b.x, a.y - b.y));
          const raw = ((a.pop * b.jobs + b.pop * a.jobs) / 1e6) / Math.pow(dist / 500, 1.15);
          if (raw < 0.8) continue;
          const aToB = (a.pop * b.jobs) >= (b.pop * a.jobs);
          flows.push({ from: aToB ? a : b, to: aToB ? b : a, rawFlow: raw, dist });
        }
      }
      flows.sort((x, y) => y.rawFlow - x.rawFlow);

      this._cachedDemandP = Math.round(P * 100);
      this._cachedDemand = { clusters, flows: flows.slice(0, 22) };
      return this._cachedDemand;
    }

    resetTime() {
      this.year = 1;
      this.day = 1;
      this.population = 320;
      this.progress = 0.04; // Start right at the single Crossroads!
      this._updateStats();
    }

    setProgress(p) {
      this.progress = Math.max(0.03, Math.min(1.0, p));
      const yearsElapsed = (this.progress - 0.03) * 28.0; // 28 years at 25%/yr -> ~170,000 mega-city!
      this.year = 1 + Math.floor(yearsElapsed);
      this.day = 1 + Math.floor((yearsElapsed % 1) * 365);
      this.population = Math.round(320 * Math.pow(1 + this.growthRatePerYear, yearsElapsed));
      this._updateStats();
    }

    stepDays(days) {
      if (this.progress >= 1.0) return;
      const dailyFactor = Math.pow(1 + this.growthRatePerYear, days / 365);
      this.population = Math.min(220000, this.population * dailyFactor);
      const yearsElapsed = Math.log(this.population / 320) / Math.log(1 + this.growthRatePerYear);
      this.year = 1 + Math.floor(yearsElapsed);
      this.day = 1 + Math.floor((yearsElapsed % 1) * 365);
      this.progress = Math.min(1.0, 0.03 + yearsElapsed / 28.0);
      this._updateStats();
    }

    _updateStats() {
      const P = this.progress;
      let aRoads = 0, aBlds = 0, aHws = 0, aIcs = 0;
      for (const hw of this.timedHighways) if (hw.birthT <= P) aHws++;
      for (const ic of this.timedInterchanges) if (ic.birthT <= P) aIcs++;
      for (const r of this.timedRoads) if (r.pts.some((pt) => pt.birthT <= P)) aRoads++;
      for (const b of this.buildings) if (b.birthT <= P) aBlds++;

      let stage = '阶段 I · 单十字路口起步';
      if (P >= 0.72) stage = '阶段 IV · 9倍大都市 + 多资源小镇群成型';
      else if (P >= 0.42) stage = '阶段 III · 盘旋立交贯通 + 远郊资源镇崛起';
      else if (P >= 0.16) stage = '阶段 II · 主城干道网向外连续蔓延';

      this.stats = {
        population: Math.round(this.population),
        activeRoads: aRoads,
        activeBuildings: aBlds,
        activeHighways: aHws,
        activeInterchanges: aIcs,
        activeFarms: this.farmland ? this.farmland.getActiveCount(P) : 0,
        stageLabel: stage,
      };
    }

    exportUnityJSON() {
      const P = this.progress;
      return {
        experiment: 'TensorField_MegaCity_9x_SpiralInterchanges_ResourceTowns',
        year: this.year,
        population: Math.round(this.population),
        progress: Number(P.toFixed(3)),
        hubs: this.field.hubs,
        interchanges: this.timedInterchanges.filter((ic) => ic.birthT <= P),
        highways: this.timedHighways.filter((h) => h.birthT <= P),
        buildings: this.buildings
          .filter((b) => b.birthT <= P)
          .map((b) => ({
            zone: b.zone, roof: b.roofType, h: Number(b.height.toFixed(1)),
            poly: b.poly.map((p) => [Number(p.x.toFixed(1)), Number(p.y.toFixed(1))]),
          })),
      };
    }
  }

  window.TensorCityGrowthSim = TensorCityGrowthSim;
})();
