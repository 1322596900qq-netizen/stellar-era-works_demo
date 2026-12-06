/**
 * FarmlandLabSim (v4.0) — Convex-Dominated Arable Region + Polymorphic BaseRoadNetwork
 * Key improvement over v3:
 *   inArableZone() uses a smooth, plump, convex-like organic boundary (low-amplitude
 *   elliptical/organic variation <= 10%) so the farmland region fills space cleanly
 *   without deep concave notches, and reports live Coverage % and Convex Hull Solidity %.
 */
(function () {
  const PRESET_CONFIG = {
    cityAndFarm:   { serviceRadius: 680, hasCity: true,  hasHills: false, baseYear: 1960, spanYears: 55 },
    medievalPlain: { serviceRadius: 460, hasCity: false, hasHills: false, baseYear: 1100, spanYears: 90 },
    modernPlain:   { serviceRadius: 720, hasCity: false, hasHills: false, baseYear: 1960, spanYears: 50 },
    valleyHills:   { serviceRadius: 380, hasCity: false, hasHills: true,  baseYear: 1200, spanYears: 85 },
  };

  class FarmlandLabSim {
    constructor(seed = 2026) {
      this.seed = seed;
      this.preset = 'medievalPlain';
      this.bounds = { halfW: 2400, halfH: 1950 };
      this.farmField = new window.FarmTensorField(seed);

      this.farmlandRoads = new window.FarmlandPolygonRoadNetwork();
      this.roadNetworks = [this.farmlandRoads];

      this.city = null;
      this.stream = [];
      this.hills = [];
      this.progress = 0.04;
      this.year = 1100;
      this.stats = {
        stageLabel: '',
        serviceRadiusM: 460,
        collectorCount: 0,
        servedPolygons: 0,
        unservedPolygons: 0,
        coveragePct: 0,
        solidityPct: 0,
        blueprintCount: 0,
        buildingCount: 0,
        builtCount: 0,
        retiredCount: 0,
      };

      this.buildPreset('medievalPlain');
    }

    getElevation(x, y) {
      const n1 = window.FarmNoise.fbm2D((x + 6000) * 0.00095, (y + 6000) * 0.00095, this.seed + 19, 3);
      let h = n1 * 0.32;
      for (const hl of this.hills) {
        h += Math.exp(-((x - hl.x) ** 2 + (y - hl.y) ** 2) / (hl.r * hl.r)) * hl.amp;
      }
      return Math.min(1, h);
    }

    getSlope(x, y) {
      const eps = 28;
      const gx = (this.getElevation(x + eps, y) - this.getElevation(x - eps, y)) / (2 * eps);
      const gy = (this.getElevation(x, y + eps) - this.getElevation(x, y - eps)) / (2 * eps);
      return Math.min(1, Math.hypot(gx, gy) * 260);
    }

    getSlopeGradient(x, y) {
      const eps = 34;
      const gx = (this.getElevation(x + eps, y) - this.getElevation(x - eps, y)) / (2 * eps);
      const gy = (this.getElevation(x, y + eps) - this.getElevation(x, y - eps)) / (2 * eps);
      return { x: gx * 220, y: gy * 220 };
    }

    getCurrentCityRadius(P = this.progress) {
      if (!this.city) return 0;
      const u = Math.max(0, Math.min(1, (P - 0.12) / 0.83));
      return this.city.baseR + (this.city.maxR - this.city.baseR) * (u * u * (3 - 2 * u));
    }

    getCityEdgeRadiusAt(angle, baseR) {
      if (baseR <= 0) return 0;
      const lobe =
        Math.sin(angle * 2 + this.seed * 0.5) * 0.10 +
        Math.cos(angle * 3 - this.seed * 0.8) * 0.07;
      return baseR * (1 + lobe);
    }

    isInsideCity(x, y, margin = 0, P = this.progress) {
      if (!this.city) return false;
      const dx = x - this.city.cx, dy = y - this.city.cy;
      const d = Math.hypot(dx, dy);
      const r = this.getCityEdgeRadiusAt(Math.atan2(dy, dx), this.getCurrentCityRadius(P));
      return d < r + margin;
    }

    // Smooth, plump, convex-dominated organic arable boundary (gentle <= 10% modulation, NO deep concave bays!)
    inArableZone(x, y, cx, cy, maxR) {
      const dx = x - cx, dy = y - cy;
      const ang = Math.atan2(dy, dx);
      // Slight elliptical aspect ratio (1.12 : 0.90) rotated by seed + gentle 7% organic contour
      const rot = (this.seed % 180) * (Math.PI / 180);
      const c = Math.cos(rot), s = Math.sin(rot);
      const rx = dx * c + dy * s;
      const ry = -dx * s + dy * c;
      const ellipD = Math.hypot(rx / 1.12, ry / 0.92);
      const gentle = Math.sin(ang * 2 + this.seed * 0.6) * (maxR * 0.06) + Math.cos(ang * 3 - this.seed * 0.4) * (maxR * 0.04);
      return ellipD < maxR + gentle;
    }

    buildPreset(key) {
      this.preset = PRESET_CONFIG[key] ? key : 'medievalPlain';
      const cfg = PRESET_CONFIG[this.preset];
      const seedOffset = this.preset === 'cityAndFarm' ? 17 : this.preset === 'medievalPlain' ? 31 : this.preset === 'modernPlain' ? 53 : 73;
      const rng = window.FarmNoise.mulberry32(this.seed + seedOffset);

      for (const net of this.roadNetworks) net.clear();
      this.farmField.clear();
      this.farmField.seed = this.seed;
      this.city = null;
      this.stream = [];
      this.hills = [];

      // Keep hills strictly near the outer perimeter in plain modes so interior space fills cleanly
      const hillCount = cfg.hasHills ? 4 : 2;
      for (let i = 0; i < hillCount; i++) {
        const a = (i / hillCount) * Math.PI * 2 + rng() * 1.0;
        const dist = (cfg.hasHills ? 1320 : 1780) + rng() * 420;
        this.hills.push({
          x: Math.cos(a) * dist,
          y: Math.sin(a) * dist,
          r: 250 + rng() * 150,
          amp: cfg.hasHills ? (0.44 + rng() * 0.22) : (0.24 + rng() * 0.12),
        });
      }

      if (cfg.hasCity) {
        const cAng = Math.PI + (rng() - 0.5) * 0.55;
        const cx = Math.cos(cAng) * 1020;
        const cy = Math.sin(cAng) * 620;
        const baseR = 320, maxR = 840;
        const streets = [];
        const gridAngle = (rng() - 0.5) * 0.42;
        const ux = Math.cos(gridAngle), uy = Math.sin(gridAngle);
        const nx = -uy, ny = ux;
        const step = 68;
        for (let k = -13; k <= 13; k++) {
          const isMajor = k % 3 === 0;
          for (let s = -13; s < 13; s++) {
            const p0 = { x: cx + ux * s * step + nx * k * step, y: cy + uy * s * step + ny * k * step };
            const p1 = { x: cx + ux * (s + 1) * step + nx * k * step, y: cy + uy * (s + 1) * step + ny * k * step };
            const mx = (p0.x + p1.x) * 0.5, my = (p0.y + p1.y) * 0.5;
            if (Math.hypot(mx - cx, my - cy) < maxR * 1.15) streets.push({ p0, p1, mx, my, isMajor });
          }
          for (let s = -13; s < 13; s++) {
            const p0 = { x: cx + ux * k * step + nx * s * step, y: cy + uy * k * step + ny * s * step };
            const p1 = { x: cx + ux * k * step + nx * (s + 1) * step, y: cy + uy * k * step + ny * (s + 1) * step };
            const mx = (p0.x + p1.x) * 0.5, my = (p0.y + p1.y) * 0.5;
            if (Math.hypot(mx - cx, my - cy) < maxR * 1.15) streets.push({ p0, p1, mx, my, isMajor });
          }
        }
        this.city = { cx, cy, baseR, maxR, streets };
      }

      this.farmField.noiseAmount = cfg.hasHills ? 0.22 : 0.16;
      this.farmField.curvePull = 0.88;
      const baseAngle = rng() * 180;
      const centerX = cfg.hasCity ? 360 + (rng() - 0.5) * 140 : (rng() - 0.5) * 140;
      const centerY = (rng() - 0.5) * 140;

      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + rng() * 0.7;
        const dist = 340 + rng() * 620;
        const deg = baseAngle + (i % 2 === 0 ? 0 : 40 + rng() * 40) + (rng() - 0.5) * 24;
        this.farmField.addGrid(
          centerX + Math.cos(a) * dist,
          centerY + Math.sin(a) * dist,
          580 + rng() * 260,
          1.12,
          deg,
          `农田场源#${i + 1}`
        );
      }

      if (cfg.hasHills || rng() < 0.45) {
        const sAng = rng() * Math.PI;
        const ux = Math.cos(sAng), uy = Math.sin(sAng);
        const nx = -uy, ny = ux;
        const offset = (rng() - 0.5) * 260;
        for (let k = -24; k <= 24; k++) {
          const dist = k * 105;
          const meander = Math.sin(k * 0.36 + this.seed) * 120 + Math.cos(k * 0.18) * 60;
          this.stream.push({
            x: centerX + ux * dist + nx * (offset + meander),
            y: centerY + uy * dist + ny * (offset + meander),
          });
        }
        this.farmField.addGuideCurve(this.stream, 0.55, 175);
      }

      this.farmlandRoads.generate({
        seed: this.seed,
        rng,
        farmField: this.farmField,
        bounds: this.bounds,
        centerX,
        centerY,
        stream: this.stream,
        city: this.city,
        serviceRadius: cfg.serviceRadius,
        maxArableR: cfg.hasCity ? 1560 : 1480,
        inArableZone: (x, y, cx, cy, r) => this.inArableZone(x, y, cx, cy, r),
        getSlope: (x, y) => this.getSlope(x, y),
        getSlopeGradient: (x, y) => this.getSlopeGradient(x, y),
        isInsideInitialCity: (x, y, m) => this.isInsideCity(x, y, m, 0.04),
      });

      this.resetTime();
    }

    resetTime() { this.progress = 0.04; this._updateState(); }
    setProgress(p) { this.progress = Math.max(0.02, Math.min(1.0, p)); this._updateState(); }
    step(dtSec, speed) {
      if (this.progress >= 1.0) return;
      this.progress = Math.min(1.0, this.progress + dtSec * 0.010 * speed);
      this._updateState();
    }

    _updateState() {
      const P = this.progress;
      const cfg = PRESET_CONFIG[this.preset];
      this.year = Math.floor(cfg.baseYear + P * cfg.spanYears);
      const exclusionFn = this.city ? (x, y) => this.isInsideCity(x, y, 16, P) : null;

      let bp = 0, bld = 0, done = 0, ret = 0;
      for (const net of this.roadNetworks) {
        const st = net.updateProgress(P, exclusionFn);
        bp += st.blueprint;
        bld += st.building;
        done += st.built;
        ret += st.retired;
      }

      const gs = this.farmlandRoads.graphStats;
      let stage = `阶段 I · 十字主干三级路放线（服务半径 ${gs.serviceRadiusM}m）`;
      if (P >= 0.78) {
        stage = this.city
          ? `阶段 IV · 凸域满铺成型 (充实度 ${gs.solidityPct}%) + 城市退耕`
          : `阶段 IV · 凸域满铺多边形农路成型 (充实度 ${gs.solidityPct}%)`;
      } else if (P >= 0.42) {
        stage = '阶段 III · 横向联络三级路桥接夹角盲区 → 填满凸域空间';
      } else if (P >= 0.16) {
        stage = '阶段 II · 主干三级路通车 → 辐射带内多边形田埂依次亮蓝图';
      }

      this.stats = {
        stageLabel: stage,
        serviceRadiusM: gs.serviceRadiusM,
        collectorCount: gs.collectorCount,
        servedPolygons: gs.servedPolygons,
        unservedPolygons: gs.unservedPolygons,
        coveragePct: gs.coveragePct,
        solidityPct: gs.solidityPct,
        blueprintCount: bp,
        buildingCount: bld,
        builtCount: done,
        retiredCount: ret,
      };
    }

    exportUnityJSON() {
      return {
        experiment: 'FarmlandPolygonRoadNetwork_v4_ConvexFill',
        preset: this.preset,
        seed: this.seed,
        serviceRadiusM: this.farmlandRoads.serviceRadius,
        solidityPct: this.farmlandRoads.graphStats.solidityPct,
        coveragePct: this.farmlandRoads.graphStats.coveragePct,
        year: this.year,
        networks: this.roadNetworks.map((n) => n.exportUnityJSON(this.progress)),
      };
    }
  }

  window.FarmlandLabSim = FarmlandLabSim;
})();
