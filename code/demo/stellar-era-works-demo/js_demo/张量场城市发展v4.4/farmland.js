// Unified Open-Field Tensor Farmland System (v3.1 Signed-Off Engine integrated into tensor_city_v2!)
// Reuses PolyClip (Voronoi irregular macro-fields + obstacle clipping + interlocking batch-parallel furlongs
// + 4–7 substantial strips per batch + Demesne wide plots + un-sliced Common Pastures + dynamic urban retireT!)
// Works seamlessly in BOTH Medieval (outside stone city wall & wrapping outer tensor hamlets!) AND Modern eras!
(function () {
  function mulberry32(a) {
    return function () {
      let t = (a += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class TensorFarmlandSystem {
    constructor(field) {
      this.field = field;
      // Dedicated standalone Agricultural Tensor Field (independent from urban street grids!)
      this.farmField = new window.TensorField(field.seed + 777);
      this.macroFields = []; // Obstacle-clipped irregular Voronoi macro-polygons
      this.parcels = [];     // Individual batch-parallel tensor-sliced strips (non-rectangular polygons!)
      this.pastures = [];    // Un-sliced Common Pastures
      this.estates = [];     // Agricultural tensor field basis centers (for 🧭 农田张量 visualization)
      this.barns = [];
      this.agriTowns = [];
      this.agriRoads = [];       // Timber barns (medieval) / grain silos & farmhouses (modern)
      this.agriTowns = [];   // Modern Agricultural Center Towns (low-rise farmhouses + silos + greenhouses!)
      this.agriRoads = [];   // Modern 2-lane Agricultural Freight Roads connecting Agri Towns to the Highway Network!
      this._spatialMap = new Map();
      this._cellSize = 200;
    }

    clear() {
      this.macroFields = [];
      this.parcels = [];
      this.pastures = [];
      this.estates = [];
      this.barns = [];
      this._spatialMap.clear();
    }

    _indexParcel(p) {
      const cs = this._cellSize;
      const gx = Math.floor(p.cx / cs), gy = Math.floor(p.cy / cs);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const k = `${gx + dx},${gy + dy}`;
          let arr = this._spatialMap.get(k);
          if (!arr) { arr = []; this._spatialMap.set(k, arr); }
          arr.push(p);
        }
      }
    }

    hitsParcel(x, y, pad = 6) {
      const cs = this._cellSize;
      const k = `${Math.floor(x / cs)},${Math.floor(y / cs)}`;
      const arr = this._spatialMap.get(k);
      if (!arr) return false;
      for (let i = 0; i < arr.length; i++) {
        const p = arr[i];
        const dx = x - p.cx, dy = y - p.cy;
        if (dx * dx + dy * dy < (p.radius + pad) * (p.radius + pad)) return true;
      }
      return false;
    }

    sampleFarmTensor(x, y) {
      const t = this.farmField.sample(x, y);
      const theta = t.getTheta();
      return {
        theta,
        major: { x: Math.cos(theta), y: Math.sin(theta) },
        minor: { x: -Math.sin(theta), y: Math.cos(theta) },
      };
    }

    _inOrganicFrontier(x, y, maxR, isMedieval) {
      const fn = (window.TensorNoise.fbm2D((x + 8000) * 0.0012, (y + 8000) * 0.0012, this.field.seed + 311, 3) - 0.5) * (isMedieval ? 480 : 540);
      if (!isMedieval) {
        // Modern Era: Farmland grows STRICTLY around Modern Agricultural Center Towns (🚜 农垦中心镇), NEVER around Mining/Oil/Forestry towns!
        for (let i = 0; i < this.agriTowns.length; i++) {
          const at = this.agriTowns[i];
          const dx = x - at.x, dy = y - at.y;
          const ang = Math.atan2(dy, dx);
          const lobe = Math.sin(ang * 2 + i * 1.7) * 180 + Math.cos(ang * 3 - i) * 120;
          if (Math.hypot(dx, dy) < 1020 + lobe + fn) return true;
        }
        return false;
      }
      const d = Math.hypot(x, y);
      const ang = Math.atan2(y, x);
      const lobe = Math.sin(ang * 2 + this.field.seed * 0.7) * 220 + Math.cos(ang * 3 - this.field.seed * 0.4) * 160;
      if (d < (maxR + lobe + fn)) return true;
      for (let i = 1; i < this.field.hubs.length; i++) {
        const hb = this.field.hubs[i];
        if (Math.hypot(x - hb.x, y - hb.y) < 560 + fn * 0.4) return true;
      }
      return false;
    }

    // Build unified Open-Field Voronoi + Obstacle-Clipped + Batch-Parallel Tensor Farmland!
    build({ bounds, buildings, medievalWall, suburbLobes = [], tradeRoads, isMedieval }) {
      // Ensure PolyClip's noise helper resolves cleanly in tensor_city_v2
      window.FarmNoise = window.FarmNoise || window.TensorNoise;
      this.clear();
      const rng = mulberry32(this.field.seed + (isMedieval ? 409 : 821));

      // 1. Initialize dedicated independent Agricultural Tensor Field (5 regional patches)
      this.farmField.clear();
      this.farmField.seed = this.field.seed + 777;
      this.farmField.highwayPull = 0;
      this.farmField.noiseScale = isMedieval ? 0.00085 : 0.00045;
      this.farmField.noiseAmount = isMedieval ? 0.22 : 0.11;
      const baseDeg = rng() * 180;
      const spreadR = isMedieval ? 780 : 1450;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + rng() * 0.7;
        const r = spreadR * (0.45 + rng() * 0.65);
        const ex = Math.cos(a) * r, ey = Math.sin(a) * r;
        const deg = baseDeg + (i % 2 === 0 ? 0 : 48 + rng() * 32) + (rng() - 0.5) * 26;
        this.farmField.addGrid(ex, ey, spreadR * 0.95, 1.2, deg);
        this.estates.push({ x: ex, y: ey, angle: (deg * Math.PI) / 180 });
      }

      // 1b. In Modern mode: spawn 2–3 Low-Rise Modern Agricultural Center Towns (🚜 现代农垦中心小镇)
      //     in the open fertile countryside (away from metropolis, resource towns, highways & interchanges!)
      if (!isMedieval) {
        const isLarge = bounds.halfW > 2600;
        const candSpots = isLarge ? [
          { x: -1520, y: 1040, label: '🚜 西南农垦中心镇' },
          { x: 1660, y: 1020, label: '🚜 东南农垦中心镇' },
          { x: 520, y: -1820, label: '🚜 北郊农垦中心镇' },
        ] : [
          { x: -1460, y: 860, label: '🚜 西南农垦中心镇' },
          { x: 1460, y: -820, label: '🚜 东北农垦中心镇' },
        ];
        const makeRect = (cx, cy, a, w, d) => {
          const c = Math.cos(a), s = Math.sin(a), hw = w * 0.5, hd = d * 0.5;
          return [
            { x: cx - hw * c + hd * s, y: cy - hw * s - hd * c },
            { x: cx + hw * c + hd * s, y: cy + hw * s - hd * c },
            { x: cx + hw * c - hd * s, y: cy + hw * s + hd * c },
            { x: cx - hw * c - hd * s, y: cy - hw * s + hd * c },
          ];
        };
        for (let ci = 0; ci < candSpots.length; ci++) {
          const sp = candSpots[ci];
          if (Math.abs(sp.x) > bounds.halfW - 350 || Math.abs(sp.y) > bounds.halfH - 350) continue;
          if (this.field.inInterchangeExclusion(sp.x, sp.y, 120)) continue;
          // Push slightly away from any highway if too close
          let tx = sp.x, ty = sp.y;
          if (this.field.highways.length) {
            const nh = this.field.nearestHighway(tx, ty);
            if (nh.dist < 140) { tx += 150 * (ci % 2 === 0 ? -1 : 1); ty += 120; }
          }
          const ang = this.farmField.sample(tx, ty).getTheta();
          const ux = Math.cos(ang), uy = Math.sin(ang);
          const nx = -uy, ny = ux;
          // Compact 2x2 modern rural town streets (NOT a skyscraper city!)
          const streets = [
            [{ x: tx - ux * 155, y: ty - uy * 155 }, { x: tx + ux * 155, y: ty + uy * 155 }],
            [{ x: tx - nx * 125, y: ty - ny * 125 }, { x: tx + nx * 125, y: ty + ny * 125 }],
            [{ x: tx - ux * 115 + nx * 62, y: ty - uy * 115 + ny * 62 }, { x: tx + ux * 115 + nx * 62, y: ty + uy * 115 + ny * 62 }],
          ];
          // Low-rise modern rural houses (h = 6..9.5m, ZERO skyscrapers!) + machinery hangar + glass greenhouse + silos!
          const houses = [];
          const slots = [
            [-0.78, -0.58], [-0.28, -0.58], [0.28, -0.58], [0.78, -0.58],
            [-0.82, 0.28], [0.82, 0.28], [-0.45, 0.85], [0.15, 0.85], [0.68, 0.85],
            [-1.12, -0.18], [-1.12, 0.25], [1.12, -0.18], [1.12, 0.25],
          ];
          for (let si = 0; si < slots.length; si++) {
            const [su, sv] = slots[si];
            const hx = tx + ux * su * 105 + nx * sv * 82 + (rng() - 0.5) * 8;
            const hy = ty + uy * su * 105 + ny * sv * 82 + (rng() - 0.5) * 8;
            const hw = 17 + rng() * 8, hd = 11 + rng() * 5;
            houses.push({
              x: hx, y: hy, h: 6.5 + rng() * 3.0,
              poly: makeRect(hx, hy, ang, hw, hd),
              kind: si < 2 ? 'greenhouse' : si < 4 ? 'hangar' : 'farmhouse',
              birthT: 0.16 + ci * 0.06 + (si / slots.length) * 0.14,
            });
          }
          this.agriTowns.push({
            x: tx, y: ty, angle: ang, label: sp.label, radius: 155,
            streets, houses,
            silos: [
              { x: tx + ux * 28 - nx * 24, y: ty + uy * 28 - ny * 24 },
              { x: tx + ux * 46 - nx * 24, y: ty + uy * 46 - ny * 24 },
            ],
            birthT: 0.14 + ci * 0.06,
          });

          // Build a 2-lane Modern Agricultural Freight Road connecting this Agri Town directly to the nearest Highway point!
          let bestPt = { x: 0, y: 0 }, bestD = 1e9;
          for (const hw of this.field.highways) {
            if ((hw.birthT || 0) > 0.35) continue; // Snap ONLY to Phase-1 core highways so freight road NEVER dangles at 45%!
            for (const p of hw.pts) {
              const d = Math.hypot(p.x - tx, p.y - ty);
              if (d < bestD) { bestD = d; bestPt = p; }
            }
          }
          const mx = (tx + bestPt.x) * 0.5, my = (ty + bestPt.y) * 0.5;
          const rdx = bestPt.x - tx, rdy = bestPt.y - ty;
          const rlen = Math.hypot(rdx, rdy) || 1;
          const bend = (ci % 2 === 0 ? 1 : -1) * Math.min(140, rlen * 0.12);
          const ctrl = { x: mx - (rdy / rlen) * bend, y: my + (rdx / rlen) * bend };
          const rPts = [];
          for (let k = 0; k <= 24; k++) {
            const t = k / 24, u = 1 - t;
            rPts.push({
              x: u * u * tx + 2 * u * t * ctrl.x + t * t * bestPt.x,
              y: u * u * ty + 2 * u * t * ctrl.y + t * t * bestPt.y,
            });
          }
          this.agriRoads.push({ id: `ar_${ci}`, birthT: 0.15 + ci * 0.06, pts: rPts, from: sp.label });
        }
      }

      // 2. Build spatial index of buildings (earliest birthT per 65m cell) for obstacle exclusion & urban retireT
      const bldCell = isMedieval ? 60 : 85;
      const bldEarlyMap = new Map();
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        const gx = Math.floor(b.cx / bldCell), gy = Math.floor(b.cy / bldCell);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const k = `${gx + dx},${gy + dy}`;
            const prev = bldEarlyMap.get(k);
            if (prev === undefined || b.birthT < prev) bldEarlyMap.set(k, b.birthT);
          }
        }
      }
      const getEarliestBldT = (x, y) => bldEarlyMap.get(`${Math.floor(x / bldCell)},${Math.floor(y / bldCell)}`);

      // 3. Voronoi Macro-Field sites across the open organic countryside (ZERO rectangular box!)
      const spacing = isMedieval ? 275 : 370;
      const maxFarmR = isMedieval ? 1460 : Math.min(bounds.halfW * 0.86, 2650);
      const sites = [];
      for (let gx = -bounds.halfW + 120; gx <= bounds.halfW - 120; gx += spacing) {
        for (let gy = -bounds.halfH + 120; gy <= bounds.halfH - 120; gy += spacing) {
          const sx = gx + (rng() - 0.5) * spacing * 0.72;
          const sy = gy + (rng() - 0.5) * spacing * 0.72;
          sites.push({ x: sx, y: sy, inside: this._inOrganicFrontier(sx, sy, maxFarmR, isMedieval) });
        }
      }

      // 4. Clip EVERY Voronoi Macro-Field against ALL obstacles:
      //    - Medieval Stone City Wall (strictly outside the wall!)
      //    - Outer Mini-Towns / Resource Hubs
      //    - Winding Dirt Trade Roads (Medieval) OR Highways & Interchanges (Modern)
      const wallR = medievalWall ? (medievalWall.avgRadius || 385) + 26 : 0;
      const rawMacros = [];

      for (let i = 0; i < sites.length; i++) {
        if (!sites[i].inside) continue;
        let poly = window.PolyClip.computeVoronoiCell(sites, i, bounds);
        if (poly.length < 3) continue;

        // Carve cleanly around Medieval Stone City Wall!
        if (isMedieval && medievalWall) {
          poly = window.PolyClip.clipAwayFromCircle(poly, 0, 0, wallR);
          if (poly.length < 3) continue;
        }
        // Carve around non-circular medieval suburb & outer town lobes (or modern hub cores)
        if (isMedieval && suburbLobes && suburbLobes.length) {
          for (let li = 0; li < suburbLobes.length; li++) {
            const lb = suburbLobes[li];
            const rEff = (lb.rx + lb.ry) * 0.44;
            poly = window.PolyClip.clipAwayFromCircle(poly, lb.x, lb.y, rEff);
            if (poly.length < 3) break;
          }
        } else {
          for (let hi = 0; hi < this.field.hubs.length; hi++) {
            const hb = this.field.hubs[hi];
            if (isMedieval && hb.role === 'main') continue;
            const coreR = hb.role === 'main' ? 520 : Math.max(260, hb.radius * 0.62);
            poly = window.PolyClip.clipAwayFromCircle(poly, hb.x, hb.y, coreR);
            if (poly.length < 3) break;
          }
        }
        if (poly.length < 3) continue;

        // Carve around modern interchanges & Modern Agricultural Center Towns!
        if (!isMedieval) {
          for (let ai = 0; ai < this.agriTowns.length; ai++) {
            const at = this.agriTowns[ai];
            poly = window.PolyClip.clipAwayFromCircle(poly, at.x, at.y, at.radius);
            if (poly.length < 3) break;
          }
          if (poly.length < 3) continue;
          for (let icI = 0; icI < this.field.interchanges.length; icI++) {
            const ic = this.field.interchanges[icI];
            poly = window.PolyClip.clipAwayFromCircle(poly, ic.x, ic.y, ic.exclusionRadius + 24);
            if (poly.length < 3) break;
          }
          if (poly.length < 3) continue;
        }

        // Slice macro-field by Trade Roads (Medieval) OR Highways (Modern)!
        let pieces = [poly];
        if (isMedieval && tradeRoads && tradeRoads.length) {
          for (const tr of tradeRoads) {
            const next = [];
            for (const p of pieces) next.push(...window.PolyClip.slicePolyByCurve(p, tr.pts, 14));
            pieces = next;
          }
        } else if (!isMedieval) {
          for (const hw of this.field.highways) {
            const next = [];
            for (const p of pieces) next.push(...window.PolyClip.slicePolyByCurve(p, hw.pts, 36));
            pieces = next;
          }
          for (const ar of this.agriRoads) {
            const next = [];
            for (const p of pieces) next.push(...window.PolyClip.slicePolyByCurve(p, ar.pts, 20));
            pieces = next;
          }
        }

        const minArea = isMedieval ? 6200 : 11000;
        for (const pc of pieces) {
          if (pc.length < 3 || window.PolyClip.polyArea(pc) < minArea) continue;
          const c = window.PolyClip.polyCentroid(pc);
          if (!this._inOrganicFrontier(c.x, c.y, maxFarmR, isMedieval)) continue;
          if (isMedieval && medievalWall && Math.hypot(c.x, c.y) < wallR - 6) continue;
          if (!isMedieval && this.field.inInterchangeExclusion(c.x, c.y, 18)) continue;
          // Exclude deep woodland pockets
          const woodN = window.TensorNoise.fbm2D((c.x + 4000) * 0.0014, (c.y + 4000) * 0.0014, this.field.seed + 91, 3);
          if (woodN > 0.72) continue;
          rawMacros.push({ poly: pc, cx: c.x, cy: c.y, area: window.PolyClip.polyArea(pc) });
        }
      }

      // 5. Subdivide each Irregular Macro-Field into Interlocking Batch-Parallel Furlongs & 4–7 Substantial Selions!
      const rotPalettes = isMedieval
        ? [['wheat', 'rye'], ['barley', 'oats'], ['fallow', 'oats']]
        : [['wheat', 'canola'], ['corn', 'soy'], ['tilled', 'wheat']];

      let demesneCount = 0;
      for (let mi = 0; mi < rawMacros.length; mi++) {
        const m = rawMacros[mi];
        let bestAnchorDist = 1e9;
        let anchorBaseT = 0.16;
        const anchors = (!isMedieval && this.agriTowns.length) ? this.agriTowns : this.field.hubs;
        for (const an of anchors) {
          const d = Math.hypot(m.cx - an.x, m.cy - an.y);
          if (d < bestAnchorDist) { bestAnchorDist = d; anchorBaseT = an.birthT || 0.16; }
        }
        const distCore = Math.hypot(m.cx, m.cy);
        const earlyBldT = getEarliestBldT(m.cx, m.cy);
        if (earlyBldT !== undefined && earlyBldT < 0.36) continue;

        const nPatch = (window.TensorNoise.fbm2D((m.cx + 3000) * 0.0020, (m.cy + 3000) * 0.0020, this.field.seed + 211, 2) - 0.5) * 0.18;
        const macroBirthT = Math.max(0.16, Math.min(0.86, anchorBaseT + 0.03 + (bestAnchorDist / (isMedieval ? 1350 : 1200)) * 0.52 + nPatch));

        let retireT = 2.0;
        if (earlyBldT !== undefined) {
          if (earlyBldT <= macroBirthT + 0.12) continue;
          retireT = earlyBldT - 0.015;
        }

        let baseTheta = this.farmField.sample(m.cx, m.cy).getTheta();
        if (rng() < 0.35) baseTheta += Math.PI * 0.5; // Batch-parallel direction switch!

        const insetMacro = window.PolyClip.insetConvexPoly(m.poly, isMedieval ? 3.5 : 5.5);
        if (insetMacro.length < 3) continue;

        // Land Tenure: Common Pasture (un-sliced) vs Lord's Demesne (2–3 wide plots near gates) vs Peasant Selions (4–7 strips)!
        const isPasture = isMedieval && distCore > (wallR + 180) && rng() < 0.22;
        const isDemesne = isMedieval && !isPasture && distCore < (wallR + 240) && demesneCount < 5;
        if (isDemesne) demesneCount++;
        const tenure = isPasture ? 'pasture' : isDemesne ? 'demesne' : 'selion';

        const curvedOuter = window.PolyClip.bendPolyEdgesByTerrain(m.poly, this.field.seed + mi * 17, isMedieval ? 7.0 : 5.0);
        const macroObj = {
          id: `mf_${mi}`, cx: m.cx, cy: m.cy,
          poly: insetMacro, outerPoly: curvedOuter,
          theta: baseTheta, tenure, isPasture, birthT: macroBirthT, retireT,
        };
        this.macroFields.push(macroObj);

        if (isPasture) {
          const radius = Math.sqrt(m.area / Math.PI) * 0.82;
          const pObj = {
            id: `ps_${mi}`, cx: m.cx, cy: m.cy, poly: insetMacro, angle: baseTheta,
            radius, crop: 'pasture', tenure: 'pasture', birthT: macroBirthT, retireT, isMedieval,
          };
          this.pastures.push(pObj);
          this._indexParcel(pObj);
          continue;
        }

        const furlongs = (tenure === 'demesne' || !isMedieval)
          ? [{ poly: insetMacro, theta: baseTheta, isCorner: false }]
          : window.PolyClip.splitMacroIntoInterlockingFurlongs(insetMacro, baseTheta, 320, rng);

        const rotGroup = rotPalettes[mi % rotPalettes.length];
        for (let fi = 0; fi < furlongs.length; fi++) {
          const fg = furlongs[fi];
          const sliced = window.PolyClip.sliceFurlongIntoSelions(
            fg.poly, fg.theta,
            { tenure, slope: 0, isCorner: fg.isCorner, isModern: !isMedieval },
            rng
          );
          for (let si = 0; si < sliced.length; si++) {
            const st = sliced[si];
            const sc = window.PolyClip.polyCentroid(st.poly);
            const area = window.PolyClip.polyArea(st.poly);
            const radius = Math.sqrt(area / Math.PI) * 0.78;
            const stripLag = (si / Math.max(1, sliced.length)) * 0.08 + fi * 0.04 + rng() * 0.03;
            const crop = tenure === 'demesne'
              ? (si % 2 === 0 ? 'wheat' : 'barley')
              : rotGroup[Math.floor(rng() * rotGroup.length)];
            const parcel = {
              id: `fp_${this.parcels.length}`,
              cx: sc.x, cy: sc.y,
              poly: st.poly,
              angle: st.theta,
              radius, area, crop, tenure,
              birthT: Math.min(0.92, macroBirthT + stripLag),
              retireT,
              isMedieval,
            };
            this.parcels.push(parcel);
            this._indexParcel(parcel);
          }
        }

        // Occasional timber barn (medieval) or grain silo (modern) at macro-field corner
        if (rng() < 0.24) {
          const cp = insetMacro[0];
          this.barns.push({
            x: cp.x, y: cp.y, angle: baseTheta,
            birthT: macroBirthT + 0.05, retireT,
            kind: isMedieval ? 'barn' : (rng() < 0.5 ? 'silo' : 'farmhouse'),
          });
        }
      }
    }

    getActiveCount(P) {
      let c = 0;
      for (let i = 0; i < this.parcels.length; i++) {
        const p = this.parcels[i];
        if (p.birthT <= P && P < p.retireT) c++;
      }
      for (let i = 0; i < this.pastures.length; i++) {
        const p = this.pastures[i];
        if (p.birthT <= P && P < p.retireT) c++;
      }
      return c;
    }
  }

  window.TensorFarmlandSystem = TensorFarmlandSystem;
})();
