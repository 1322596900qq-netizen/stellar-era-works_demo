// Abstract Parent Class: BaseRoadNetwork
// Shared contract & lifecycle for ALL decoupled road network types:
//   - UrbanStreamlineRoadNetwork (RK4 streamlines + sparsity tiers)
//   - HighwayRoadNetwork (OD traffic + interchanges)
//   - FarmlandPolygonRoadNetwork (Planar Graph Dual polygon-boundary tracks)
// Enables polymorphic updateProgress(), retireInZone(), render(), clear(), and Unity JSON export
// without any cross-contamination between urban and rural road algorithms.
(function () {
  class BaseRoadNetwork {
    constructor(name = 'road_network') {
      this.name = name;
      this.segments = [];
      this.stats = {
        total: 0,
        blueprint: 0,
        building: 0,
        built: 0,
        retired: 0,
      };
    }

    clear() {
      this.segments = [];
      this.stats = { total: 0, blueprint: 0, building: 0, built: 0, retired: 0 };
    }

    addSegment(seg) {
      const pts = seg.pts || [];
      if (pts.length < 2) return null;
      const mid = pts[Math.floor(pts.length * 0.5)];
      const normalized = {
        id: seg.id || `${this.name}_seg_${this.segments.length}`,
        tier: seg.tier || 'minor',
        pts,
        width: seg.width || 3.0,
        blueprintT: seg.blueprintT ?? 0.05,
        buildStartT: seg.buildStartT ?? 0.10,
        buildEndT: seg.buildEndT ?? 0.16,
        midX: seg.midX ?? mid.x,
        midY: seg.midY ?? mid.y,
        retired: false,
        meta: seg.meta || null,
      };
      this.segments.push(normalized);
      return normalized;
    }

    // Abstract generation hook implemented by subclasses
    generate(_ctx) {
      throw new Error(`BaseRoadNetwork.generate() must be implemented by subclass (${this.name})`);
    }

    // Retire any segment whose vertices or midpoint enter an exclusion zone (e.g. expanding city)
    retireInZone(exclusionFn) {
      if (typeof exclusionFn !== 'function') {
        for (const seg of this.segments) seg.retired = false;
        return;
      }
      for (const seg of this.segments) {
        let excluded = false;
        for (let i = 0; i < seg.pts.length; i++) {
          if (exclusionFn(seg.pts[i].x, seg.pts[i].y)) {
            excluded = true;
            break;
          }
        }
        if (!excluded && exclusionFn(seg.midX, seg.midY)) excluded = true;
        seg.retired = excluded;
      }
    }

    // Update progressive blueprint -> building -> built -> retired counters at progress P in [0, 1]
    updateProgress(P, exclusionFn = null) {
      this.retireInZone(exclusionFn);
      let blueprint = 0, building = 0, built = 0, retired = 0;
      for (const seg of this.segments) {
        if (seg.retired) {
          if (seg.blueprintT <= P) retired++;
          continue;
        }
        if (P < seg.blueprintT) continue;
        if (P < seg.buildStartT) blueprint++;
        else if (P < seg.buildEndT) building++;
        else built++;
      }
      this.stats = {
        total: this.segments.length,
        blueprint,
        building,
        built,
        retired,
      };
      return this.stats;
    }

    getVisibleSegments(P) {
      const out = [];
      for (const seg of this.segments) {
        if (seg.retired || P < seg.blueprintT) continue;
        out.push(seg);
      }
      return out;
    }

    exportUnityJSON(P) {
      return {
        networkName: this.name,
        progress: Number(P.toFixed(3)),
        stats: { ...this.stats },
        segments: this.segments
          .filter((s) => !s.retired && s.blueprintT <= P)
          .map((s) => ({
            id: s.id,
            tier: s.tier,
            width: s.width,
            state: P < s.buildStartT ? 'blueprint' : P < s.buildEndT ? 'building' : 'built',
            pts: s.pts.map((p) => ({ x: Number(p.x.toFixed(1)), y: Number(p.y.toFixed(1)) })),
          })),
      };
    }
  }

  window.BaseRoadNetwork = BaseRoadNetwork;
})();
