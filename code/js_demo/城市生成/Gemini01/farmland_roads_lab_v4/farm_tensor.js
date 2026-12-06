// Dedicated Agricultural Tensor Field (2D symmetric traceless tensor field)
// Drives crop strip orientation & parcel subdivision independently, smoothly bending around
// rivers/streams, country roads, manor estates, mini-villages, and city walls.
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

  function distToPolyline(px, py, pts) {
    let bestD = 1e9, bestAngle = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const ax = pts[i].x, ay = pts[i].y, bx = pts[i + 1].x, by = pts[i + 1].y;
      const vx = bx - ax, vy = by - ay;
      const l2 = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2));
      const d = Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
      if (d < bestD) { bestD = d; bestAngle = Math.atan2(vy, vx); }
    }
    return { dist: bestD, angle: bestAngle };
  }

  class FarmTensorField {
    constructor(seed = 1100) {
      this.seed = seed;
      this.basisFields = []; // { type: 'grid'|'radial', x, y, size, decay, angle, label }
      this.guideCurves = []; // Country roads / streams that gently pull nearby furrow orientation
      this.noiseAmount = 0.20;
      this.noiseScale = 0.0009;
      this.curvePull = 0.95;
    }

    clear() {
      this.basisFields = [];
      this.guideCurves = [];
    }

    addGrid(x, y, size, decay, angleDeg, label = '') {
      this.basisFields.push({
        type: 'grid', x, y, size, decay,
        angle: (angleDeg * Math.PI) / 180,
        label: label || `农田场源`,
      });
    }

    addRadial(x, y, size, decay, label = '') {
      this.basisFields.push({
        type: 'radial', x, y, size, decay, angle: 0,
        label: label || `地形径向场`,
      });
    }

    addGuideCurve(pts, weight = 1.0, radius = 190) {
      this.guideCurves.push({ pts, weight, radius });
    }

    sample(x, y) {
      const acc = Tensor.zero();
      for (let i = 0; i < this.basisFields.length; i++) {
        const bf = this.basisFields[i];
        const norm = Math.hypot(x - bf.x, y - bf.y) / Math.max(1, bf.size);
        const w = Math.exp(-bf.decay * norm * norm);
        if (w < 1e-4) continue;
        if (bf.type === 'grid') {
          acc.add(Tensor.fromAngle(bf.angle), w);
        } else {
          const dx = x - bf.x, dy = y - bf.y;
          const r2 = dx * dx + dy * dy;
          if (r2 > 1e-4) {
            const inv = 1 / r2;
            acc.add(new Tensor(1, (dx * dx - dy * dy) * inv, (2 * dx * dy) * inv), w);
          }
        }
      }
      if (acc.r < 1e-5) acc.add(Tensor.fromAngle(0.3), 0.5);

      // Roads & streams gently align adjacent crop strips!
      if (this.curvePull > 0.01) {
        for (let i = 0; i < this.guideCurves.length; i++) {
          const gc = this.guideCurves[i];
          const res = distToPolyline(x, y, gc.pts);
          if (res.dist < gc.radius * 1.8) {
            const w = this.curvePull * gc.weight * Math.exp(-Math.pow(res.dist / gc.radius, 2));
            acc.add(Tensor.fromAngle(res.angle), w);
          }
        }
      }

      if (this.noiseAmount > 0.001) {
        const n = window.FarmNoise.fbm2D((x + 9000) * this.noiseScale, (y + 9000) * this.noiseScale, this.seed + 71, 2);
        acc.rotate((n - 0.5) * 2 * this.noiseAmount);
      }
      return acc;
    }
  }

  window.FarmTensorField = FarmTensorField;
})();
