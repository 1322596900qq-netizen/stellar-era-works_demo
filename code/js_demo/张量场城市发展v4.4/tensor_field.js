// Tensor Field v4.1: Unified Urban Attraction / Repulsion Potential Field A(x,y) ∈ [-1, +1]
// Directly drives BOTH road/city morphology (corridor-first conurbation merging Main City + Resource Towns!)
// AND chronological growth order (high-attraction highway spines grow FIRST; repulsion wedges stay green!).
(function () {
  class Tensor {
    constructor(r, m0, m1) { this.r = r; this.m0 = m0; this.m1 = m1; }
    static zero() { return new Tensor(0, 0, 0); }
    static fromAngle(angle) { return new Tensor(1, Math.cos(2 * angle), Math.sin(2 * angle)); }
    add(other, weight = 1) {
      this.m0 += other.m0 * weight;
      this.m1 += other.m1 * weight;
      this.r = Math.hypot(this.m0, this.m1);
      return this;
    }
    getTheta() { return this.r < 1e-8 ? 0 : Math.atan2(this.m1, this.m0) * 0.5; }
    getMajor() { const th = this.getTheta(); return { x: Math.cos(th), y: Math.sin(th) }; }
    getMinor() { const th = this.getTheta() + Math.PI * 0.5; return { x: Math.cos(th), y: Math.sin(th) }; }
    rotate(da) {
      if (da === 0) return this;
      const th = this.getTheta() + da;
      const r = this.r || 1;
      this.m0 = r * Math.cos(2 * th);
      this.m1 = r * Math.sin(2 * th);
      return this;
    }
  }

  class BasisField {
    constructor(type, x, y, size, decay, angle = 0) {
      this.id = `f_${Math.random().toString(36).slice(2, 8)}`;
      this.type = type;
      this.x = x; this.y = y;
      this.size = size; this.decay = decay; this.angle = angle;
    }
    getWeight(px, py) {
      const norm = Math.hypot(px - this.x, py - this.y) / Math.max(1, this.size);
      return Math.exp(-this.decay * norm * norm);
    }
    getTensor(px, py) {
      if (this.type === 'grid') return Tensor.fromAngle(this.angle);
      const dx = px - this.x, dy = py - this.y;
      const r2 = dx * dx + dy * dy;
      if (r2 < 1e-4) return Tensor.zero();
      const inv = 1 / r2;
      return new Tensor(1, (dx * dx - dy * dy) * inv, (2 * dx * dy) * inv);
    }
  }

  function distToSegment(px, py, ax, ay, bx, by) {
    const vx = bx - ax, vy = by - ay;
    const l2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2));
    const projX = ax + t * vx, projY = ay + t * vy;
    return { dist: Math.hypot(px - projX, py - projY), angle: Math.atan2(vy, vx) };
  }

  class TensorField {
    constructor(seed = 2026) {
      this.seed = seed;
      this.basisFields = [];
      this.highwayNet = new window.HighwayNetwork();
      this.highways = this.highwayNet.edges;
      this.interchanges = [];
      this.hubs = [];
      this.repulsionZones = []; // Ecological green wedges / pollution buffers
      this.noiseAmount = 0.12;
      this.noiseScale = 0.0012;
      this.cityScale = 1.0;
      this.highwayPull = 1.75;
    }

    clear() {
      this.basisFields = [];
      this.highwayNet.clear();
      this.highways = this.highwayNet.edges;
      this.interchanges = [];
      this.hubs = [];
      this.repulsionZones = [];
    }

    addGrid(x, y, size, decay, angleDeg) {
      const f = new BasisField('grid', x, y, size, decay, (angleDeg * Math.PI) / 180);
      this.basisFields.push(f);
      return f;
    }

    addRadial(x, y, size, decay) {
      const f = new BasisField('radial', x, y, size, decay, 0);
      this.basisFields.push(f);
      return f;
    }

    addHub(x, y, radius, weight = 1.0, extra = {}) {
      this.hubs.push({
        x, y, radius, weight,
        role: extra.role || 'main',
        label: extra.label || '',
        startT: extra.startT || 0,
        color: extra.color || '#8f6b56',
        accent: extra.accent || '#d99b66',
      });
    }

    synthesizeHighways(opts = {}) {
      this.highwayNet.synthesizeFromDemand(this.hubs, opts);
      this.highways = this.highwayNet.edges;
      this.interchanges = this.highwayNet.getInterchanges();
      this._initRepulsionZones();
    }

    detectInterchanges() {
      this.highwayNet.buildTopology();
      this.highways = this.highwayNet.edges;
      this.interchanges = this.highwayNet.getInterchanges();
    }

    // Create natural ecological green-wedge repulsion pockets & industrial pollution buffers
    _initRepulsionZones() {
      // Infinite flat plain: NO artificial terrain/wetland repulsion circles (those belong to future mountain/water stage!).
      // Only Highway Interchange Hard Exclusion Zones act as repulsion on a flat plain.
      this.repulsionZones = [];
    }

    inInterchangeExclusion(px, py, extraMargin = 0) {
      for (let i = 0; i < this.interchanges.length; i++) {
        const ic = this.interchanges[i];
        const r = ic.exclusionRadius + extraMargin;
        const dx = px - ic.x, dy = py - ic.y;
        if (dx * dx + dy * dy < r * r) return true;
      }
      return false;
    }

    nearestHighway(px, py) {
      let bestDist = 1e9, bestAngle = 0;
      for (let h = 0; h < this.highways.length; h++) {
        const pts = this.highways[h].pts;
        for (let i = 0; i < pts.length - 1; i++) {
          const r = distToSegment(px, py, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
          if (r.dist < bestDist) { bestDist = r.dist; bestAngle = r.angle; }
        }
      }
      return { dist: bestDist, angle: bestAngle };
    }

    nearestHubInfo(px, py) {
      let bestHub = this.hubs[0] || { x: 0, y: 0, radius: 1150, weight: 1, role: 'main', startT: 0 };
      let bestNorm = 1e9;
      for (let i = 0; i < this.hubs.length; i++) {
        const hb = this.hubs[i];
        const norm = Math.hypot(px - hb.x, py - hb.y) / Math.max(1, hb.radius * this.cityScale);
        if (norm < bestNorm) { bestNorm = norm; bestHub = hb; }
      }
      return { hub: bestHub, normDist: bestNorm };
    }

    // Unified Urban Attraction / Repulsion Potential A(x, y) ∈ [-1.0, +1.0]
    // Positive (+): Highway Corridor Spines (enables Main City + Resource Towns to merge along highways!), CBD, Interchanges, Demand Nodes
    // Negative (-): Interchange Hard No-Build, Ecological Green Wedges, Industrial Pollution Flanks
    getAttraction(px, py) {
      // 1. Hard Interchange Exclusion = maximum repulsion (-1.0)
      if (this.inInterchangeExclusion(px, py, 0)) return -1.0;

      // 2. Positive Attraction from Highway Corridors (CONTINUOUS along the whole highway — drives ribbon sprawl & conurbation!)
      const nh = this.nearestHighway(px, py);
      const hwAttract = 0.64 * Math.exp(-Math.pow(nh.dist / 290, 2));

      // 3. Positive Attraction from Real Demand Nodes (CBD + Urban Sub-districts + Resource Towns!)
      let nodeAttract = 0;
      const dNodes = this.highwayNet.demandNodes || [];
      for (let i = 0; i < dNodes.length; i++) {
        const dn = dNodes[i];
        const rad = dn.kind === 'cbd' ? 680 : dn.kind === 'town' ? 540 : 520;
        const w = dn.kind === 'cbd' ? 0.92 : dn.kind === 'town' ? 0.72 : 0.56;
        const d = Math.hypot(px - dn.x, py - dn.y) / rad;
        const v = w * Math.exp(-1.35 * d * d);
        if (v > nodeAttract) nodeAttract = v;
      }

      // 4. Negative Repulsion from Ecological Green Wedges & FBM Natural Terrain Pockets!
      let repulse = 0;
      for (let i = 0; i < this.repulsionZones.length; i++) {
        const rz = this.repulsionZones[i];
        const d = Math.hypot(px - rz.x, py - rz.y) / rz.r;
        const v = rz.strength * Math.exp(-1.5 * d * d);
        if (v > repulse) repulse = v;
      }
      // Subtle FBM organic land-suitability noise (carves natural irregular coves & peninsulas)
      const fn = window.TensorNoise.fbm2D((px + 9000) * 0.0014, (py + 9000) * 0.0014, this.seed + 53, 3);
      const fn2 = window.TensorNoise.fbm2D((px + 3000) * 0.0034, (py + 3000) * 0.0034, this.seed + 137, 2);
      const noiseDelta = (fn - 0.50) * 0.44 + (fn2 - 0.50) * 0.22;

      // Combine: Highway corridor attraction overrides mild natural repulsion so corridors punch through cleanly!
      const raw = Math.min(1.0, nodeAttract * 0.85 + hwAttract) - repulse * (1.0 - hwAttract * 0.65) + noiseDelta;
      return Math.max(-1.0, Math.min(1.0, raw));
    }

    // urbanDensity maps Attraction A ∈ [-1, 1] -> [0, 1] for streamline cutoff
    urbanDensity(px, py) {
      const a = this.getAttraction(px, py);
      return Math.max(0, Math.min(1, (a + 0.15) / 1.15));
    }

    sample(x, y) {
      const acc = Tensor.zero();
      for (let i = 0; i < this.basisFields.length; i++) {
        const bf = this.basisFields[i];
        const w = bf.getWeight(x, y);
        if (w > 1e-4) acc.add(bf.getTensor(x, y), w);
      }
      if (acc.r < 1e-5) acc.add(Tensor.fromAngle(0), 0.5);

      if (this.highways.length && this.highwayPull > 0.01) {
        const nh = this.nearestHighway(x, y);
        if (nh.dist < 320) {
          const hwWeight = this.highwayPull * Math.exp(-Math.pow(nh.dist / 150, 2));
          acc.add(Tensor.fromAngle(nh.angle), hwWeight);
        }
      }

      if (this.noiseAmount > 0.001) {
        const n = window.TensorNoise.fbm2D((x + 9000) * this.noiseScale, (y + 9000) * this.noiseScale, this.seed, 3);
        acc.rotate((n - 0.5) * 2 * this.noiseAmount);
      }
      return acc;
    }
  }

  window.Tensor = Tensor;
  window.BasisField = BasisField;
  window.TensorField = TensorField;
})();
