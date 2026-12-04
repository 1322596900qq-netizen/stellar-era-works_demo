'use strict';
// ==================== 4. INITIAL WORLD (ONLY 1 Warehouse + 4 Short Spokes, ZERO Empty Rings!) ====================
    function initSimulation() {
      rngSeed = 20261130;
      const net = createRoadNet();
      const l1Style = document.getElementById('sel-l1-style')?.value || 'radial';
      const alleyStyle = document.getElementById('sel-zone-style')?.value || 'organic';

      const forests = [
        { id: 1, name: '东北冷杉林', x: 560, y: -400, r: 125, trees: [], tapped: false },
        { id: 2, name: '西北橡木林', x: -580, y: -330, r: 120, trees: [], tapped: false },
        { id: 3, name: '东南松木林', x: 510, y: 460, r: 125, trees: [], tapped: false },
      ];
      for (const f of forests) {
        for (let i = 0; i < 34; i++) {
          const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * (f.r - 14);
          f.trees.push({ x: f.x + Math.cos(a) * r, y: f.y + Math.sin(a) * r, sz: randRange(7, 13) });
        }
      }

      const quarries = [
        { id: 1, name: '北麓玄武石矿', x: 30, y: -560, r: 95, rocks: [], tapped: false },
        { id: 2, name: '西坡石灰石矿', x: -560, y: 210, r: 95, rocks: [], tapped: false },
        { id: 3, name: '南原花岗石矿', x: -50, y: 580, r: 95, rocks: [], tapped: false },
      ];
      for (const q of quarries) {
        for (let i = 0; i < 20; i++) {
          const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * (q.r - 14);
          q.rocks.push({ x: q.x + Math.cos(a) * r, y: q.y + Math.sin(a) * r, sz: randRange(7, 14) });
        }
      }

      const walkers = [];
      for (let i = 0; i < 55; i++) walkers.push({ id: i + 1, x: randRange(-16, 16), y: randRange(-16, 16), homeIdx: i, path: [], pathIdx: 0, pause: randRange(0, 1), sleeping: false });

      // 4 Initial Short Radiating Spokes (NO empty rings!)
      const spokeAngles = l1Style === 'radial'
        ? [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5, Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]
        : [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];

      const spokes = spokeAngles.map((ang, i) => ({
        ang,
        len: i < 4 ? 85 : 0, // Only the main N/S/E/W 4 short spokes exist at Day 1!
        active: i < 4,
      }));

      state = {
        day: 1 + 8 / 24,
        speed: 10,
        paused: false,
        l1Style,
        alleyStyle,
        roadNet: net,
        spokes,
        currentUrbanRadius: 90,
        ringsCompleted: 0, // 0 = 发散期; Ring 1 ONLY builds after >=42 dense buildings; Ring 2 after >=130; Ring 3 after >=260!
        forests,
        quarries,
        hub: { x: 0, y: 0 },
        zones: [],       // Real closed ZonePolygons (residential_mixed / resource_town / farmland / forestry / quarry)
        granaries: [],   // Farm Granaries (粮仓) scaling with farmland area
        houses: [],
        shops: [],
        crafts: [],
        farms: [],
        industries: [],
        carts: [],
        tents: [],
        demolishFlashes: [],
        demolishedCount: 0,
        walkers,
        pop: { babies: 0, adults: 100, elders: 0, annualRate: 0.50, stageLabel: '拓荒 +50%/年' },
        resources: { food: 140, wood: 90, rawStone: 0, cutStone: 0, goods: 25 },
        rates: { foodNet: 0 },
        employment: { employed: 0, unemployed: 100, builders: 0, commFarmers: 0, subFarmers: 0, craftWorkers: 0, loggers: 0, miners: 0, kilnWorkers: 0, commerce: 0, logistics: 0 },
        shockFreezeDays: 0,
        shockFactor: 1.0,
        aiTimer: 0,
        growthTimer: 0,
        nextId: 100,
        maxLandValue: 35,
        isNight: false,
        logs: [],
      };

      // Plan ONLY the 4 short 85m center spokes on Day 1!
      for (let i = 0; i < 4; i++) {
        const sp = state.spokes[i];
        planRoadChain(net, { x: 0, y: 0 }, { x: Math.cos(sp.ang) * sp.len, y: Math.sin(sp.ang) * sp.len }, 'L1_dirt', 'urban', 42);
      }

      // First small commercial farm patch just outside the south spoke
      carveUrbanWedgeZones(18, 95, '核心');
      planFarmlandZone(175, 195);

      pushAiLog('🏛️ v8 文明起家：中心仓库 + 4 条 85m 短干道（零预设空环，先沿路填满发散，再切向成环！）');
      cam.x = 0; cam.y = 0; cam.zoom = 1.35; cam.targetZoom = 1.35;
      updateHud();
    }

    // Zero-Waste Organic Polygon Farmland Mosaic (inspired by Manor Lords / Ostriv BSP subdivision!)
    function spawnCommercialFarmCluster(cx, cy) {
      const ang = Math.atan2(cy, cx) + randRange(-0.25, 0.25);
      const cos = Math.cos(ang), sin = Math.sin(ang);
      const toW = (lx, ly) => ({ x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos });

      // Start with one contiguous 156m x 116m parcel and recursively BSP-subdivide into 5~7 abutting irregular quads!
      const rects = [{ x0: -78, y0: -58, x1: 78, y1: 58, depth: 0 }];
      const leaves = [];
      while (rects.length > 0) {
        const r = rects.shift();
        const w = r.x1 - r.x0, h = r.y1 - r.y0;
        if (r.depth >= 2 || (w < 46 && h < 42) || (r.depth >= 1 && leaves.length + rects.length >= 6)) {
          leaves.push(r); continue;
        }
        const splitVert = w > h * 1.15 ? true : (h > w * 1.15 ? false : rand() < 0.5);
        const ratio = randRange(0.36, 0.64);
        if (splitVert) {
          const mx = r.x0 + w * ratio;
          rects.push({ x0: r.x0, y0: r.y0, x1: mx, y1: r.y1, depth: r.depth + 1 });
          rects.push({ x0: mx, y0: r.y0, x1: r.x1, y1: r.y1, depth: r.depth + 1 });
        } else {
          const my = r.y0 + h * ratio;
          rects.push({ x0: r.x0, y0: r.y0, x1: r.x1, y1: my, depth: r.depth + 1 });
          rects.push({ x0: r.x0, y0: my, x1: r.x1, y1: r.y1, depth: r.depth + 1 });
        }
      }

      const cropPalettes = [
        { fill: '#c49a38', furrow: 'rgba(254,240,138,0.45)', name: '小麦' },
        { fill: '#889e3c', furrow: 'rgba(217,249,157,0.40)', name: '大麦' },
        { fill: '#b57f32', furrow: 'rgba(253,230,138,0.40)', name: '亚麻' },
        { fill: '#7a5d3b', furrow: 'rgba(180,150,110,0.38)', name: '休耕翻土' },
      ];
      const clusterId = state.nextId++;

      for (let i = 0; i < leaves.length; i++) {
        const lf = leaves[i];
        // Slight organic polygon edge shear (zero gap, hairline 1.5m hedgerow!)
        const pad = 1.2;
        const jitter = (lf.depth > 0 ? randRange(-2.5, 2.5) : 0);
        const pts = [
          toW(lf.x0 + pad, lf.y0 + pad),
          toW(lf.x1 - pad, lf.y0 + pad + jitter),
          toW(lf.x1 - pad, lf.y1 - pad),
          toW(lf.x0 + pad, lf.y1 - pad - jitter),
        ];
        const mx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25;
        const my = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25;
        const boundR = Math.max(...pts.map(p => Math.hypot(p.x - mx, p.y - my)));
        const pal = cropPalettes[(i + clusterId) % cropPalettes.length];
        // Skip any plot that overlaps an existing road!
        let hitsRoad = false;
        for (const s of state.roadNet.segs) {
          const a = getNode(state.roadNet, s.a), b = getNode(state.roadNet, s.b);
          if (projectPointToSeg({ x: mx, y: my }, a, b).d < boundR + 8) { hitsRoad = true; break; }
        }
        if (hitsRoad) continue;
        state.farms.push({
          id: state.nextId++, clusterId, kind: 'commercial',
          x: mx, y: my, w: lf.x1 - lf.x0, h: lf.y1 - lf.y0, boundR,
          pts, furrowAng: ang + (i % 2 === 0 ? 0 : Math.PI * 0.5),
          fill: pal.fill, furrowCol: pal.furrow, workerCap: 6,
          // Gradual plowing & growth (NOT instant sticker!): staggered 0% -> 100%
          plowProgress: i === 0 ? 35 : -i * 28,
          migrating: false,
          harvestLeft: 100,
        });
      }
    }

    // Von Thunen Farmland Displacement: Roads NEVER overwrite farmland!
    // If urban roads encroach on inner farmland (r < 340m), relocate that farm mosaic outward to peri-urban belt!
    function relocateEncroachedFarms() {
      const net = state.roadNet;
      const toRelocateClusters = new Set();
      for (const fm of state.farms) {
        if (fm.kind !== 'commercial') continue;
        const dHub = Math.hypot(fm.x, fm.y);
        if (dHub > 350) continue; // Outer protected farmland belt: city routes around it!
        for (const s of net.segs) {
          if (s.kind === 'L2_dirt') continue;
          const a = getNode(net, s.a), b = getNode(net, s.b);
          if (projectPointToSeg(fm, a, b).d < fm.boundR + 10) {
            toRelocateClusters.add(fm.clusterId);
            break;
          }
        }
      }
      if (toRelocateClusters.size === 0) return;

      for (const cid of toRelocateClusters) {
        const oldFarms = state.farms.filter(f => f.clusterId === cid && !f.migrating);
        if (oldFarms.length === 0) continue;
        oldFarms.forEach((fm, idx) => { fm.migrating = true; fm.harvestLeft = 100 + idx * 55; });
        const fz = state.zones.find(z => z.id === cid);
        if (fz) fz.migrating = true;
        const avgAng = Math.atan2(oldFarms[0].y, oldFarms[0].x);
        // Simultaneously plan a new outer agricultural parcel for farmers to gradually plow!
        for (let k = 0; k < 28; k++) {
          const ang = avgAng + randRange(-0.7, 0.7);
          const r = Math.max(state.currentUrbanRadius + 125, 395) + randRange(0, 85);
          const nx = Math.cos(ang) * r, ny = Math.sin(ang) * r;
          if (state.forests.some(f => Math.hypot(nx - f.x, ny - f.y) < f.r + 100)) continue;
          if (state.quarries.some(q => Math.hypot(nx - q.x, ny - q.y) < q.r + 100)) continue;
          if (!planFarmlandZone(nx, ny)) continue;
          pushAiLog('🌾 农田有序外迁：近郊农田进入末季抢收进仓，同步在远郊开垦新田（绝不瞬移/不压路）');
          break;
        }
      }
    }

    function makeRegularPoly(cx, cy, r, sides, rot = 0) {
      const pts = [];
      for (let i = 0; i < sides; i++) {
        const a = rot + (i / sides) * Math.PI * 2;
        pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
      }
      return pts;
    }

    // Carve road-conforming wedge/trapezoid ZonePolygons right between radiating spokes (ZERO wasted gaps!)
    function carveUrbanWedgeZones(rInner, rOuter, ringLabel) {
      const n = state.l1Style === 'radial' ? 8 : 4;
      const step = (Math.PI * 2) / n;
      for (let i = 0; i < n; i++) {
        const a0 = i * step + 0.04, a1 = (i + 1) * step - 0.04;
        const midA = (a0 + a1) * 0.5;
        const cx = Math.cos(midA) * ((rInner + rOuter) * 0.5);
        const cy = Math.sin(midA) * ((rInner + rOuter) * 0.5);
        if (state.zones.some(z => z.kind === 'residential_mixed' && pointInQuad(cx, cy, z.pts))) continue;
        if (state.forests.some(f => Math.hypot(cx - f.x, cy - f.y) < f.r + 30)) continue;
        if (state.quarries.some(q => Math.hypot(cx - q.x, cy - q.y) < q.r + 30)) continue;

        let pts;
        if (state.l1Style === 'radial') {
          pts = [
            { x: Math.cos(a0) * rInner, y: Math.sin(a0) * rInner },
            { x: Math.cos(a0) * rOuter, y: Math.sin(a0) * rOuter },
            { x: Math.cos(midA) * rOuter, y: Math.sin(midA) * rOuter },
            { x: Math.cos(a1) * rOuter, y: Math.sin(a1) * rOuter },
            { x: Math.cos(a1) * rInner, y: Math.sin(a1) * rInner },
          ];
        } else {
          const sx = Math.cos(midA) >= 0 ? 1 : -1;
          const sy = Math.sin(midA) >= 0 ? 1 : -1;
          const b0 = Math.max(8, rInner * 0.72), b1 = rOuter * 0.92;
          pts = [
            { x: sx * b0, y: sy * b0 }, { x: sx * b1, y: sy * b0 },
            { x: sx * b1, y: sy * b1 }, { x: sx * b0, y: sy * b1 },
          ];
        }
        state.zones.push({
          id: state.nextId++, kind: 'residential_mixed',
          label: `${ringLabel}商住区#${i + 1}`,
          pts, area: Math.round(polyArea(pts)), confirmed: true, style: state.alleyStyle,
        });
      }
    }

    // Plan a closed polygonal Farmland Zone + initial Granary + Grain Cart (plots are plowed GRADUALLY one by one!)
    function planFarmlandZone(cx, cy) {
      for (const s of state.roadNet.segs) {
        const a = getNode(state.roadNet, s.a), b = getNode(state.roadNet, s.b);
        if (projectPointToSeg({ x: cx, y: cy }, a, b).d < 92) return false;
      }
      if (state.zones.some(z => z.kind === 'farmland' && Math.hypot(polyCentroid(z.pts).x - cx, polyCentroid(z.pts).y - cy) < 155)) return false;

      const ang = Math.atan2(cy, cx) + randRange(-0.22, 0.22);
      const cos = Math.cos(ang), sin = Math.sin(ang);
      const toW = (lx, ly) => ({ x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos });
      const hw = randRange(72, 92), hh = randRange(54, 70);
      const pts = [
        toW(-hw, -hh), toW(hw, -hh + randRange(-10, 10)),
        toW(hw + randRange(-8, 8), hh), toW(-hw, hh + randRange(-8, 8)),
      ];

      const rects = [{ x0: -hw + 4, y0: -hh + 4, x1: hw - 4, y1: hh - 4, depth: 0 }];
      const leaves = [];
      while (rects.length > 0) {
        const r = rects.shift();
        const w = r.x1 - r.x0, h = r.y1 - r.y0;
        if (r.depth >= 3 || (w < 40 && h < 36) || leaves.length + rects.length >= 9) { leaves.push(r); continue; }
        const splitV = w > h * 1.1 ? true : (h > w * 1.1 ? false : rand() < 0.5);
        const ratio = randRange(0.32, 0.68);
        if (splitV) {
          const mx = r.x0 + w * ratio;
          rects.push({ x0: r.x0, y0: r.y0, x1: mx, y1: r.y1, depth: r.depth + 1 });
          rects.push({ x0: mx, y0: r.y0, x1: r.x1, y1: r.y1, depth: r.depth + 1 });
        } else {
          const my = r.y0 + h * ratio;
          rects.push({ x0: r.x0, y0: r.y0, x1: r.x1, y1: my, depth: r.depth + 1 });
          rects.push({ x0: r.x0, y0: my, x1: r.x1, y1: r.y1, depth: r.depth + 1 });
        }
      }

      const zid = state.nextId++;
      const zone = {
        id: zid, kind: 'farmland', label: `农田规划区 #${state.zones.filter(z => z.kind === 'farmland').length + 1}`,
        pts, area: Math.round(polyArea(pts)), confirmed: true,
        ang, cx, cy, leaves, nextLeafIdx: 0, migrating: false,
      };
      state.zones.push(zone);

      const edgePt = toW(-hw - 10, 0);
      const anchor = findNearestRoadAnchor(edgePt);
      planL1ToTarget(state.roadNet, anchor, edgePt, 'farm_access');

      const gran = { id: state.nextId++, zoneId: zid, x: edgePt.x, y: edgePt.y, w: 14, h: 11, stock: 0, built: true };
      state.granaries.push(gran);
      state.carts.push({ id: state.nextId++, granaryId: gran.id, cargo: 'food', toHub: true, x: gran.x, y: gran.y, dirX: 1, dirY: 0, path: [], pathIdx: 0 });

      plowNextPlotInFarmZone(zone);
      return true;
    }

    function plowNextPlotInFarmZone(zone) {
      if (!zone || zone.migrating || zone.nextLeafIdx >= zone.leaves.length) return false;
      const lf = zone.leaves[zone.nextLeafIdx++];
      const cos = Math.cos(zone.ang), sin = Math.sin(zone.ang);
      const toW = (lx, ly) => ({ x: zone.cx + lx * cos - ly * sin, y: zone.cy + lx * sin + ly * cos });
      const pad = 1.2, jit = randRange(-2.5, 2.5);
      const pts = [
        toW(lf.x0 + pad, lf.y0 + pad),
        toW(lf.x1 - pad, lf.y0 + pad + jit),
        toW(lf.x1 - pad, lf.y1 - pad),
        toW(lf.x0 + pad, lf.y1 - pad - jit),
      ];
      const mx = (pts[0].x + pts[1].x + pts[2].x + pts[3].x) * 0.25;
      const my = (pts[0].y + pts[1].y + pts[2].y + pts[3].y) * 0.25;
      const boundR = Math.max(...pts.map(p => Math.hypot(p.x - mx, p.y - my)));
      for (const s of state.roadNet.segs) {
        const a = getNode(state.roadNet, s.a), b = getNode(state.roadNet, s.b);
        if (projectPointToSeg({ x: mx, y: my }, a, b).d < boundR + 5) return false;
      }
      const areaM2 = Math.round(polyArea(pts));
      const cropPalettes = [
        { fill: '#c49a38', furrow: 'rgba(254,240,138,0.45)' },
        { fill: '#889e3c', furrow: 'rgba(217,249,157,0.40)' },
        { fill: '#b57f32', furrow: 'rgba(253,230,138,0.40)' },
        { fill: '#7a5d3b', furrow: 'rgba(180,150,110,0.38)' },
      ];
      const pal = cropPalettes[(zone.nextLeafIdx + zone.id) % cropPalettes.length];
      state.farms.push({
        id: state.nextId++, clusterId: zone.id, kind: 'commercial',
        x: mx, y: my, w: lf.x1 - lf.x0, h: lf.y1 - lf.y0, boundR, areaM2,
        pts, furrowAng: zone.ang + (zone.nextLeafIdx % 2 === 0 ? 0 : Math.PI * 0.5),
        fill: pal.fill, furrowCol: pal.furrow,
        workerCap: Math.max(3, Math.round(areaM2 / 260)),
        yieldWeight: areaM2 / 1200,
        plowProgress: 8,
        migrating: false, harvestLeft: 100,
      });

      const zoneFarms = state.farms.filter(f => f.clusterId === zone.id);
      const zoneArea = zoneFarms.reduce((s, f) => s + (f.areaM2 || 1000), 0);
      const curGrans = state.granaries.filter(g => g.zoneId === zone.id).length;
      const needGrans = Math.max(1, Math.floor(zoneArea / 3600) + 1);
      if (curGrans < needGrans) {
        const refG = state.granaries.find(g => g.zoneId === zone.id) || { x: zone.cx, y: zone.cy };
        const ng = { id: state.nextId++, zoneId: zone.id, x: refG.x + randRange(-16, 16), y: refG.y + randRange(-16, 16), w: 14, h: 11, stock: 0, built: true };
        state.granaries.push(ng);
        state.carts.push({ id: state.nextId++, granaryId: ng.id, cargo: 'food', toHub: true, x: ng.x, y: ng.y, dirX: 1, dirY: 0, path: [], pathIdx: 0 });
        pushAiLog(`🏚️ 农田扩大(${Math.round(zoneArea)}㎡)：增建第 ${needGrans} 座粮仓并增派运粮马车！`);
      }
      return true;
    }

    function pushAiLog(msg) {
      if (!state) return;
      const yr = Math.floor((state.day - 1) / DemoCiv4Km.DAYS_PER_YEAR) + 1;
      const dy = Math.floor((state.day - 1) % DemoCiv4Km.DAYS_PER_YEAR) + 1;
      state.logs.unshift(`[Y${yr}D${dy}] ${msg}`);
      if (state.logs.length > 20) state.logs.pop();
      const el = document.getElementById('ai-log');
      if (el) el.innerHTML = state.logs.map(l => `<div class="border-l-2 border-indigo-400/60 pl-1.5">${l}</div>`).join('');
    }

    let toastTimer = null;
    function showToast(msg) {
      const box = document.getElementById('toast-box'), txt = document.getElementById('toast-text');
      if (!box || !txt) return;
      txt.textContent = msg; box.style.opacity = '1';
      clearTimeout(toastTimer); toastTimer = setTimeout(() => { box.style.opacity = '0'; }, 3400);
    }
    // ==================== 5. TRUE ON-DEMAND AI (Spoke-First -> Fill -> Ring-Chord Later!) ====================
    function findNearestRoadAnchor(pt) {
      let best = { x: 0, y: 0, d: Math.hypot(pt.x, pt.y) };
      for (const n of state.roadNet.nodes) { const d = dist(n, pt); if (d < best.d) best = { x: n.x, y: n.y, d }; }
      return best;
    }

    function extendOneUrbanSpoke() {
      const net = state.roadNet;
      // Pick the shortest spoke (or activate diagonal spokes once urban radius > 120m in radial mode)
      const activeSpokes = state.spokes.filter(s => s.active);
      if (state.l1Style === 'radial' && state.currentUrbanRadius >= 120) {
        const inactive = state.spokes.find(s => !s.active);
        if (inactive) {
          inactive.active = true;
          inactive.len = 95;
          planRoadChain(net, { x: 0, y: 0 }, { x: Math.cos(inactive.ang) * inactive.len, y: Math.sin(inactive.ang) * inactive.len }, 'L1_dirt', 'urban', 46);
          pushAiLog('🛣️ 发散延伸：内城渐满，从中心新拉出一条斜向放射主干道');
          return true;
        }
      }

      const sp = activeSpokes.sort((a, b) => a.len - b.len)[0];
      if (!sp || sp.len >= 460) return false;
      const prevPt = { x: Math.cos(sp.ang) * sp.len, y: Math.sin(sp.ang) * sp.len };
      sp.len += 70;
      const nextPt = { x: Math.cos(sp.ang) * sp.len, y: Math.sin(sp.ang) * sp.len };
      planRoadChain(net, prevPt, nextPt, 'L1_dirt', 'urban', 48);
      const prevR = state.currentUrbanRadius;
      state.currentUrbanRadius = Math.max(state.currentUrbanRadius, sp.len);
      if (state.currentUrbanRadius > prevR + 30) carveUrbanWedgeZones(Math.max(18, prevR - 8), state.currentUrbanRadius + 6, `外延${Math.round(state.currentUrbanRadius)}m`);
      pushAiLog(`🛣️ 按需发散：内城临街饱和，主干道向外延伸至 ${Math.round(sp.len)}m`);
      return true;
    }

    function buildRingChordWithDemolition(radius, ringNum) {
      const net = state.roadNet;
      const addedSegs = [];
      if (state.l1Style === 'radial') {
        const n = ringNum === 1 ? 8 : 12;
        const pts = [];
        for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius }); }
        for (let i = 0; i < n; i++) addedSegs.push(...planRoadChain(net, pts[i], pts[(i + 1) % n], 'L1_dirt', 'urban', 52));
      } else {
        const c = [{ x: -radius, y: -radius }, { x: radius, y: -radius }, { x: radius, y: radius }, { x: -radius, y: radius }];
        for (let i = 0; i < 4; i++) addedSegs.push(...planRoadChain(net, c[i], c[(i + 1) % 4], 'L1_dirt', 'urban', 54));
      }
      // Demolish any existing buildings directly in the new ring road's right-of-way!
      let totalDem = 0;
      for (const s of addedSegs) totalDem += demolishAlongRoadSeg(s, DemoCiv4Km.RING_CUT_DEMOLISH_DIST, `第${ringNum}环成环拆迁`);
      state.ringsCompleted = ringNum;
      pushAiLog(`⭕ 先发散后成环：内城建筑已致密，拉通【第 ${ringNum} 环联络干道】（半径 ${radius}m${totalDem > 0 ? `，拆迁 ${totalDem} 栋` : ''}）`);
    }

    function planForestOrQuarry(list, isQuarry) {
      const target = list.find(x => !x.tapped);
      if (!target) return false;
      target.tapped = true;
      const anchor = findNearestRoadAnchor(target);
      const stPt = { x: target.x + (anchor.x - target.x) * 0.26, y: target.y + (anchor.y - target.y) * 0.26 };
      planL1ToTarget(state.roadNet, anchor, stPt, 'resource');
      planRoadChain(state.roadNet, stPt, { x: target.x, y: target.y }, 'L1_dirt', 'resource', 54);
      const station = { id: state.nextId++, kind: 'freight', label: `${target.name}货栈`, x: stPt.x, y: stPt.y, w: 18, h: 13, built: false, progress: 0, workerCap: 4, cargoKind: isQuarry ? 'cutStone' : 'wood' };
      if (isQuarry) {
        state.industries.push(station,
          { id: state.nextId++, kind: 'quarry', label: `${target.name}采石场`, x: target.x - 16, y: target.y - 10, w: 16, h: 13, built: false, progress: 0, workerCap: 12 },
          { id: state.nextId++, kind: 'kiln', label: `${target.name}煅烧窑`, x: target.x + 22, y: target.y + 12, w: 15, h: 13, built: false, progress: 0, workerCap: 10 });
        state.zones.push(
          { id: state.nextId++, kind: 'quarry', label: `${target.name}采矿区`, pts: makeRegularPoly(target.x, target.y, target.r, 7, 0.3), area: Math.round(Math.PI * target.r * target.r), confirmed: true },
          { id: state.nextId++, kind: 'resource_town', label: `${target.name}矿石小镇区`, pts: makeRegularPoly(stPt.x, stPt.y, 76, 6, 0.2), area: 15000, confirmed: true, style: 'organic' }
        );
        pushAiLog(`🪨 按需开矿：划定【${target.name}采矿区】与【矿石小镇多边形规划区】`);
      } else {
        state.industries.push(station,
          { id: state.nextId++, kind: 'logging', label: `${target.name}伐木营`, x: target.x - 18, y: target.y - 12, w: 14, h: 11, built: false, progress: 0, workerCap: 10 },
          { id: state.nextId++, kind: 'logging', label: `${target.name}护林站`, x: target.x + 20, y: target.y + 14, w: 13, h: 11, built: false, progress: 0, workerCap: 8 });
        state.zones.push(
          { id: state.nextId++, kind: 'forestry', label: `${target.name}伐木区`, pts: makeRegularPoly(target.x, target.y, target.r, 7, 0.4), area: Math.round(Math.PI * target.r * target.r), confirmed: true },
          { id: state.nextId++, kind: 'resource_town', label: `${target.name}伐木小镇区`, pts: makeRegularPoly(stPt.x, stPt.y, 76, 6, 0.2), area: 15000, confirmed: true, style: 'organic' }
        );
        pushAiLog(`🌲 按需伐木：划定【${target.name}伐木区】与【伐木小镇多边形规划区】`);
      }
      return true;
    }

    // Compute ONLY MAIN CITY built urban extent (strictly excluding distant Forestry/Mining Towns!)
    // AND verify ALL 4 quadrants (NE/NW/SE/SW) have already built PAST radius R before ANY Ring Road is allowed!
    function getBuiltUrbanStats() {
      const maxMainR = state.currentUrbanRadius + 60;
      const mainBldgs = [...state.houses, ...state.shops].filter(b => Math.hypot(b.x, b.y) <= maxMainR);
      if (mainBldgs.length === 0) return { p90: 0, minQuadP85: 0, countInBand: () => 0, countBeyond: () => 0, allQuadsBeyond: () => false };
      const dists = mainBldgs.map(b => Math.hypot(b.x, b.y)).sort((a, b) => a - b);
      const p90 = dists[Math.min(dists.length - 1, Math.floor(dists.length * 0.90))];
      return {
        p90,
        countInBand: (r, half) => dists.filter(d => d >= r - half && d <= r + half).length,
        countBeyond: (r) => dists.filter(d => d >= r).length,
        allQuadsBeyond: (r, minPerQuad) => {
          const q = [0, 0, 0, 0];
          for (const b of mainBldgs) {
            if (Math.hypot(b.x, b.y) < r) continue;
            const idx = (b.x >= 0 ? 0 : 1) + (b.y >= 0 ? 0 : 2);
            q[idx]++;
          }
          return q[0] >= minPerQuad && q[1] >= minPerQuad && q[2] >= minPerQuad && q[3] >= minPerQuad;
        },
      };
    }

    function runCivilizationAI(dtDays) {
      state.aiTimer += dtDays;
      if (state.aiTimer < 0.28) return;
      state.aiTimer = 0;

      const totalPop = Math.round(state.pop.babies + state.pop.adults + state.pop.elders);
      const housingCap = state.houses.reduce((s, h) => s + DemoCiv4Km.HOUSE_CAP[h.density], 0);
      const totalBuildings = state.houses.length + state.shops.length;
      const pendingUrbanL1 = state.roadNet.segs.filter(s => s.roleTag === 'urban' && s.kind !== 'L2_dirt' && s.state !== 'built').length;

      // 1. Center Urban Craft Workshops (Woodwork / Masonry / Mill)
      const desiredCrafts = Math.min(10, Math.max(2, Math.floor(totalPop / 85)));
      if (state.crafts.length < desiredCrafts && state.day >= 1.5) {
        const specs = [
          { kind: 'carpenter', label: '木工坊', col: '#d97706' },
          { kind: 'mason', label: '石匠坊', col: '#64748b' },
          { kind: 'mill', label: '磨坊', col: '#eab308' },
        ];
        const sp = specs[state.crafts.length % specs.length];
        for (let k = 0; k < 20; k++) {
          const a = rand() * Math.PI * 2, r = randRange(24, 72);
          const cx = Math.cos(a) * r, cy = Math.sin(a) * r;
          if (isSpotClearForBuilding(cx, cy, 10)) {
            state.crafts.push({ id: state.nextId++, kind: sp.kind, label: sp.label, col: sp.col, x: cx, y: cy, w: 11, h: 9, workerCap: 8 });
            break;
          }
        }
      }

      relocateEncroachedFarms();
      const urbanStats = getBuiltUrbanStats();
      const shortestSpokeLen = Math.min(...state.spokes.filter(sp => sp.active).map(sp => sp.len));

      // 2. STRICT ON-DEMAND SPOKE EXTENSION:
      //    Spokes ONLY extend when actual built buildings have reached close to the spoke tip AND housing is needed!
      if (pendingUrbanL1 === 0 && housingCap < totalPop * 1.08 && urbanStats.p90 >= shortestSpokeLen - 32) {
        if (extendOneUrbanSpoke()) return;
      }

      // 3. GOLDEN LAW OF RING ROADS ("永远城市建设跑在前面，最外层绝不被环上！"):
      //    A ring at radius R is ONLY allowed AFTER actual buildings have already grown WELL PAST R (p90 >= R + 48m)
      //    with dense buildings on BOTH sides of the ring corridor (countBeyond(R + 15) >= 14)!
      if (pendingUrbanL1 === 0) {
        if (state.ringsCompleted === 0 && urbanStats.allQuadsBeyond(118, 5) && urbanStats.countInBand(96, 32) >= 28) {
          buildRingChordWithDemolition(96, 1); return;
        }
        if (state.ringsCompleted === 1 && urbanStats.allQuadsBeyond(215, 7) && urbanStats.countInBand(185, 36) >= 36) {
          buildRingChordWithDemolition(185, 2); return;
        }
        if (state.ringsCompleted === 2 && urbanStats.allQuadsBeyond(315, 9) && urbanStats.countInBand(280, 40) >= 44) {
          buildRingChordWithDemolition(280, 3); return;
        }
      }

      // 4. STRICT ON-DEMAND RESOURCES (ZERO resource spam!)
      const tappedF = state.forests.filter(f => f.tapped).length;
      const tappedQ = state.quarries.filter(q => q.tapped).length;
      if ((tappedF === 0 && state.resources.wood < 110) || (tappedF < 3 && state.resources.wood < 180 && totalPop >= 260)) {
        planForestOrQuarry(state.forests, false); return;
      }
      if ((tappedQ === 0 && totalPop >= 120) || (tappedQ < 3 && state.resources.cutStone < 90 && state.resources.rawStone < 120 && totalPop >= 320)) {
        planForestOrQuarry(state.quarries, true); return;
      }
      // Gradual On-Demand Farmland Expansion: plow 1 more plot in existing farm zone first; plan new zone only when full!
      const needMoreFood = (state.resources.food < Math.max(240, totalPop * 0.72) || state.rates.foodNet < 2);
      if (needMoreFood) {
        const expandable = state.zones.find(z => z.kind === 'farmland' && !z.migrating && z.nextLeafIdx < z.leaves.length);
        if (expandable) {
          if (plowNextPlotInFarmZone(expandable)) return;
        } else if (state.zones.filter(z => z.kind === 'farmland' && !z.migrating).length < 6) {
          for (let k = 0; k < 16; k++) {
            const ang = rand() * Math.PI * 2, r = Math.max(state.currentUrbanRadius + 145, 265) + randRange(0, 90);
            const fx = Math.cos(ang) * r, fy = Math.sin(ang) * r;
            if (state.forests.some(f => Math.hypot(fx - f.x, fy - f.y) < f.r + 100)) continue;
            if (state.quarries.some(q => Math.hypot(fx - q.x, fy - q.y) < q.r + 100)) continue;
            if (planFarmlandZone(fx, fy)) {
              pushAiLog(`🌾 农田规划：划定新农田多边形区 + 配套粮仓与运粮马车，农民开始逐块开垦`);
              return;
            }
          }
        }
      }

      // 5. Prosperous L1 Dirt Road -> 7.0m Stone Road Upgrade (starting from City Center Crossroads!)
      if (state.resources.cutStone >= 6) {
        const cands = state.roadNet.segs
          .filter(s => s.kind === 'L1_dirt' && s.roleTag === 'urban' && s.state === 'built' && s.upgradeState === 'none')
          .map(s => {
            const m = segMid(state.roadNet, s);
            return { s, lv: computeLandValueAt(m.x, m.y), d: Math.hypot(m.x, m.y), score: computeLandValueAt(m.x, m.y) * 2.5 - Math.hypot(m.x, m.y) * 0.25 };
          })
          .filter(x => x.d <= urbanStats.p90 + 15)
          .sort((a, b) => b.score - a.score);
        if (cands.length > 0) {
          cands[0].s.upgradeState = 'planned';
          state.resources.cutStone -= 6;
          const cnt = state.roadNet.segs.filter(s => s.kind === 'L1_stone' || s.upgradeState !== 'none').length;
          if (cnt === 1 || cnt % 6 === 0) pushAiLog(`🪨 繁荣主干道升级：中心十字路段拓宽为 7m 双车道石路（第 ${cnt} 段）`);
        }
      }
    }
    // ==================== 6. CONSTRUCTION & DENSE INFILL GROWTH ====================
    function stepConstructionAndDenseGrowth(dtDays, workActive) {
      if (!workActive) return;
      const net = state.roadNet;
      const builders = Math.max(10, Math.min(60, Math.round(state.pop.adults * 0.28)));
      let roadBudget = builders * dtDays * 40;

      for (let i = 0; i < net.segs.length && roadBudget > 0; i++) {
        const s = net.segs[i];
        if (s.state === 'built') continue;
        if (!isSegConnectedToBuiltOrHub(net, s)) continue;
        s.state = 'building';
        const step = Math.min(roadBudget, 100 - s.progress);
        s.progress += step;
        roadBudget -= step * 0.32;
        if (s.progress >= 100) { s.progress = 100; s.state = 'built'; }
      }

      // 7m Stone Road Upgrade Completion -> Roadside Building Demolition!
      let upgBudget = builders * dtDays * 30;
      for (let i = 0; i < net.segs.length && upgBudget > 0; i++) {
        const s = net.segs[i];
        if (s.upgradeState === 'planned' || s.upgradeState === 'building') {
          s.upgradeState = 'building';
          const step = Math.min(upgBudget, 100 - s.upgradeProgress);
          s.upgradeProgress += step;
          upgBudget -= step * 0.40;
          if (s.upgradeProgress >= 100) {
            s.upgradeProgress = 100; s.upgradeState = 'done';
            s.kind = 'L1_stone'; s.width = DemoCiv4Km.ROAD_L1_STONE_W;
            demolishAlongRoadSeg(s, DemoCiv4Km.UPGRADE_DEMOLISH_DIST, '7m石路拓宽拆迁');
          }
        }
      }

      for (const ind of state.industries) {
        if (ind.built) continue;
        const near = findNearestBuiltSeg(net, ind, true);
        if (!near || near.d > 95) continue;
        ind.progress += dtDays * 82;
        if (ind.progress >= 100) {
          ind.progress = 100; ind.built = true;
          if (ind.kind === 'freight') state.carts.push({ id: state.nextId++, stationId: ind.id, cargo: ind.cargoKind, toHub: true, x: ind.x, y: ind.y, dirX: 1, dirY: 0, path: [], pathIdx: 0 });
        }
      }

      // Dense Zero-Waste Infill Growth Loop:
      // 1) Commercial Ribbon along L1 arteries & crossroads;
      // 2) 2m L2 alleys branching tightly inside blocks + Residential packing shoulder-to-shoulder!
      // Gradual farmland plowing (fields grow plot-by-plot!) & harvest-before-removal migration
      for (let i = state.farms.length - 1; i >= 0; i--) {
        const fm = state.farms[i];
        if (fm.migrating) {
          fm.harvestLeft -= dtDays * 28;
          state.resources.food = Math.min(2500, state.resources.food + dtDays * 3.5);
          if (fm.harvestLeft <= 0) state.farms.splice(i, 1);
        } else if (fm.plowProgress !== undefined && fm.plowProgress < 100) {
          fm.plowProgress = Math.min(100, fm.plowProgress + dtDays * 26);
        }
      }
      state.growthTimer += dtDays;
      const steps = Math.min(10, Math.floor(state.growthTimer / 0.10));
      if (steps > 0) {
        state.growthTimer -= steps * 0.10;
        const totalPop = state.pop.babies + state.pop.adults + state.pop.elders;

        for (let k = 0; k < steps; k++) {
          const housingCap = state.houses.reduce((s, h) => s + DemoCiv4Km.HOUSE_CAP[h.density], 0);
          const desiredShops = Math.max(4, Math.floor(state.houses.length / 3.2));

          // Grow Commercial Ribbon along L1 Roads
          if (state.shops.length < desiredShops) {
            tryPlaceBuildingAlongRoad(true);
          }

          // Grow Residential tightly along L2 Alleys & remaining frontage; if full, branch a new 2m L2 alley inside block!
          if (housingCap < totalPop * 1.14 && state.resources.wood >= 1.5) {
            const placed = tryPlaceBuildingAlongRoad(false);
            if (placed) {
              state.resources.wood = Math.max(0, state.resources.wood - 1.5);
            } else {
              tryBranchInfillL2Alley();
            }
          } else if (net.segs.filter(s => s.kind === 'L2_dirt').length < Math.floor(state.houses.length * 0.45) + 4) {
            tryBranchInfillL2Alley();
          }
        }
      }
    }
    // ==================== 7. LAND VALUE & 50/30/20 DENSITY EVOLUTION ====================
    function computeLandValueAt(x, y) {
      const dHub = Math.hypot(x, y);
      let commBoost = 0;
      for (const sh of state.shops) {
        const d = Math.hypot(x - sh.x, y - sh.y);
        if (d < 140) commBoost += (1 - d / 140) * (sh.density === 'high' ? 24 : (sh.density === 'mid' ? 16 : 10));
      }
      commBoost = Math.min(42, commBoost);
      const hubConv = Math.max(0, 26 * (1 - dHub / 380));
      const supplyScore = (state.resources.food > 30 ? 12 : 3) + (state.resources.goods > 15 ? 10 : 2);
      let nuisance = 0;
      for (const ind of state.industries) {
        if (ind.kind === 'freight') continue;
        const d = Math.hypot(x - ind.x, y - ind.y);
        if (d < 210) nuisance += (1 - d / 210) * 35;
      }
      let stoneBonus = 0;
      for (const s of state.roadNet.segs) {
        if (s.kind !== 'L1_stone' || s.state !== 'built') continue;
        if (projectPointToSeg({ x, y }, getNode(state.roadNet, s.a), getNode(state.roadNet, s.b)).d < 145) { stoneBonus = 18; break; }
      }
      return Math.max(5, Math.min(100, Math.round(hubConv + commBoost + supplyScore + stoneBonus - nuisance)));
    }

    function stepLandValueAndDensityCaps(dtDays) {
      const stoneSegs = state.roadNet.segs.filter(s => s.kind === 'L1_stone' && s.state === 'built');
      let maxLV = 0;
      for (const h of state.houses) {
        h.landValue += (computeLandValueAt(h.x, h.y) - h.landValue) * Math.min(1, dtDays * 0.85);
        h.nearStoneRoad = stoneSegs.some(s => projectPointToSeg(h, getNode(state.roadNet, s.a), getNode(state.roadNet, s.b)).d < 145);
        if (h.landValue > maxLV) maxLV = h.landValue;
      }
      state.maxLandValue = Math.round(maxLV);

      const totalH = state.houses.length;
      if (totalH >= 6 && stoneSegs.length > 0) {
        const curMid = state.houses.filter(h => h.density === 'mid').length;
        const curHigh = state.houses.filter(h => h.density === 'high').length;
        if (curMid < Math.floor(totalH * DemoCiv4Km.MAX_MID_RATIO) && state.resources.cutStone >= 4 && rand() < dtDays * 1.5) {
          const best = state.houses.filter(h => h.density === 'low' && h.nearStoneRoad && h.landValue >= 56).sort((a, b) => b.landValue - a.landValue)[0];
          if (best) { best.density = 'mid'; state.resources.cutStone -= 4; if (curMid === 0) pushAiLog('🏢 商业沿街背后率先演化出【深绿中密度住宅】（上限30%）'); }
        }
        if (curHigh < Math.floor(totalH * DemoCiv4Km.MAX_HIGH_RATIO) && curMid >= 2 && state.resources.cutStone >= 6 && rand() < dtDays * 1.0) {
          const best = state.houses.filter(h => h.density === 'mid' && h.nearStoneRoad && h.landValue >= 72).sort((a, b) => b.landValue - a.landValue)[0];
          if (best) { best.density = 'high'; state.resources.cutStone -= 6; if (curHigh === 0) pushAiLog('🏙️ 市中心枢纽核心演化出【墨绿高密度住宅】（上限20%）'); }
        }
      }

      const totalS = state.shops.length;
      if (totalS >= 3 && stoneSegs.length > 0) {
        const curMidS = state.shops.filter(s => s.density === 'mid').length;
        const curHighS = state.shops.filter(s => s.density === 'high').length;
        for (const sh of state.shops) {
          sh.landValue = computeLandValueAt(sh.x, sh.y);
          sh.nearStoneRoad = stoneSegs.some(s => projectPointToSeg(sh, getNode(state.roadNet, s.a), getNode(state.roadNet, s.b)).d < 145);
        }
        if (curMidS < Math.max(1, Math.floor(totalS * 0.30)) && state.resources.cutStone >= 4 && rand() < dtDays * 1.2) {
          const best = state.shops.filter(s => s.density === 'low' && s.nearStoneRoad && s.landValue >= 58).sort((a, b) => b.landValue - a.landValue)[0];
          if (best) { best.density = 'mid'; best.workerCap = 12; state.resources.cutStone -= 4; }
        }
        if (curHighS < Math.floor(totalS * 0.20) && curMidS >= 1 && state.resources.cutStone >= 6 && rand() < dtDays * 0.8) {
          const best = state.shops.filter(s => s.density === 'mid' && s.nearStoneRoad && s.landValue >= 74).sort((a, b) => b.landValue - a.landValue)[0];
          if (best) { best.density = 'high'; best.workerCap = 20; state.resources.cutStone -= 6; pushAiLog('🏬 十字枢纽形成【高密度商业CBD（银座/春熙路效应）】！'); }
        }
      }
    }
    // ==================== 8. ECONOMY, DEMOGRAPHICS & MOVEMENT ====================
    function stepEconomyAndPopulation(dtDays, workActive) {
      if (state.shockFreezeDays > 0) {
        state.shockFreezeDays = Math.max(0, state.shockFreezeDays - dtDays);
        if (state.shockFreezeDays === 0) { state.shockFactor = 1.0; pushAiLog('📈 市场恢复：正式岗位重新开放'); }
      }
      const adults = Math.max(1, Math.round(state.pop.adults));
      const totalPop = Math.max(1, Math.round(state.pop.babies + state.pop.adults + state.pop.elders));
      const eff = state.shockFreezeDays > 0 ? state.shockFactor : 1.0;

      const shopCap = Math.floor(state.shops.reduce((s, sh) => s + sh.workerCap, 0) * eff);
      const craftCap = Math.floor(state.crafts.reduce((s, c) => s + c.workerCap, 0) * eff);
      const commFarmCap = Math.floor(state.farms.filter(f => f.kind === 'commercial').reduce((s, f) => s + f.workerCap, 0) * eff);
      const logCap = Math.floor(state.industries.filter(i => i.built && i.kind === 'logging').reduce((s, i) => s + i.workerCap, 0) * eff);
      const mineCap = Math.floor(state.industries.filter(i => i.built && i.kind === 'quarry').reduce((s, i) => s + i.workerCap, 0) * eff);
      const kilnCap = Math.floor(state.industries.filter(i => i.built && i.kind === 'kiln').reduce((s, i) => s + i.workerCap, 0) * eff);
      const freightCap = Math.floor(state.industries.filter(i => i.built && i.kind === 'freight').reduce((s, i) => s + i.workerCap, 0) * eff);
      const builderCap = Math.floor(Math.min(48, Math.max(12, adults * 0.20)) * eff);

      let rem = adults;
      const take = cap => { const n = Math.min(rem, Math.max(0, cap)); rem -= n; return n; };
      const commFarmers = take(commFarmCap), loggers = take(logCap), miners = take(mineCap), kilnWorkers = take(kilnCap);
      const commerce = take(shopCap), craftWorkers = take(craftCap), builders = take(builderCap), logistics = take(freightCap);

      let subFarmers = 0;
      const subCap = state.farms.filter(f => f.kind === 'subsistence').length * 4;
      if (rem > 0) {
        if (rem > subCap && state.farms.filter(f => f.kind === 'subsistence').length < 30 && rand() < dtDays * 2.0) {
          const a = rand() * Math.PI * 2, r = state.currentUrbanRadius + randRange(50, 120);
          const fx = Math.cos(a) * r, fy = Math.sin(a) * r;
          if (!state.farms.some(f => Math.hypot(f.x - fx, f.y - fy) < 28)) state.farms.push({ id: state.nextId++, kind: 'subsistence', x: fx, y: fy, w: 26, h: 18, boundR: 18, pts: [{x:fx-13,y:fy-9},{x:fx+13,y:fy-8},{x:fx+12,y:fy+9},{x:fx-13,y:fy+8}], furrowAng: 0, fill: '#756339', furrowCol: 'rgba(163,230,53,0.40)', workerCap: 4 });
        }
        subFarmers = take(state.farms.filter(f => f.kind === 'subsistence').length * 4);
      } else {
        const subs = state.farms.filter(f => f.kind === 'subsistence');
        if (subs.length > 0 && rand() < dtDays * 0.25) state.farms.splice(state.farms.indexOf(subs[subs.length - 1]), 1);
      }

      const employed = commerce + craftWorkers + commFarmers + builders + loggers + miners + kilnWorkers + logistics + subFarmers;
      const unemployed = Math.max(0, adults - employed);
      state.employment = { employed, unemployed, builders, commFarmers, subFarmers, craftWorkers, loggers, miners, kilnWorkers, commerce, logistics };

      const prodMul = workActive ? 1.5 : 0;
      const totalYieldW = state.farms.filter(f => f.kind === 'commercial' && (f.plowProgress === undefined || f.plowProgress > 40)).reduce((s, f) => s + (f.yieldWeight || 1), 0);
      state.rates.foodNet = (Math.min(commFarmers * 2.1, totalYieldW * 8.5 + 10) + subFarmers * 0.85 + craftWorkers * 0.3) * prodMul - totalPop * 0.095;
      state.resources.food = Math.max(0, Math.min(2500, state.resources.food + state.rates.foodNet * dtDays));
      state.resources.wood = Math.max(0, Math.min(2500, state.resources.wood + (loggers * 1.45 + builders * 0.14) * dtDays * prodMul));
      state.resources.rawStone = Math.max(0, Math.min(2500, state.resources.rawStone + miners * 1.65 * dtDays * prodMul));
      const kilnIn = Math.min(state.resources.rawStone, kilnWorkers * 1.45 * dtDays * prodMul);
      if (kilnIn > 0 && state.resources.wood >= kilnIn * 0.25) {
        state.resources.rawStone -= kilnIn; state.resources.wood -= kilnIn * 0.25;
        state.resources.cutStone = Math.min(2500, state.resources.cutStone + kilnIn * 1.0);
      }
      state.resources.goods = Math.max(0, Math.min(2500, state.resources.goods + (craftWorkers * 0.8 + commerce * 0.25) * dtDays * prodMul - totalPop * 0.025 * dtDays));

      const housingCap = state.houses.reduce((s, h) => s + DemoCiv4Km.HOUSE_CAP[h.density], 0);
      const homeless = Math.max(0, totalPop - housingCap - (state.day < 5 ? 100 : 0));
      const targetTents = Math.min(18, Math.floor(homeless / 10));
      while (state.tents.length < targetTents) { const a = rand() * Math.PI * 2; state.tents.push({ id: state.nextId++, x: Math.cos(a) * randRange(25, 55), y: Math.sin(a) * randRange(25, 55) }); }
      while (state.tents.length > targetTents) state.tents.pop();

      const dtYears = dtDays / DemoCiv4Km.DAYS_PER_YEAR;
      const empRatio = adults > 0 ? employed / adults : 1;
      const foodFactor = state.resources.food > 10 ? 1.0 : 0.45;
      let annualRate = 0.50, stageLabel = '拓荒 +50%/年';
      if (totalPop < 500) { annualRate = 0.50 * foodFactor; stageLabel = `拓荒 +${(annualRate * 100).toFixed(0)}%/年`; }
      else if (totalPop < 1500) { annualRate = 0.25 * foodFactor; stageLabel = `成长 +${(annualRate * 100).toFixed(0)}%/年`; }
      else { annualRate = Math.max(-0.10, Math.min(0.10, (empRatio - 0.55) * 0.32 + (foodFactor - 0.8) * 0.20)); stageLabel = `成熟 ${annualRate >= 0 ? '+' : ''}${(annualRate * 100).toFixed(1)}%/年`; }
      state.pop.annualRate = annualRate; state.pop.stageLabel = stageLabel;

      const deltaPop = totalPop * annualRate * dtYears;
      if (deltaPop >= 0) state.pop.babies += deltaPop;
      else { const loss = -deltaPop; const el = Math.min(state.pop.elders, loss * 0.5); state.pop.elders -= el; state.pop.adults = Math.max(20, state.pop.adults - (loss - el)); }
      const growUp = state.pop.babies * (dtYears / 8.0);
      state.pop.babies = Math.max(0, state.pop.babies - growUp); state.pop.adults += growUp;
      const retire = state.pop.adults * (dtYears / 42.0);
      state.pop.adults = Math.max(20, state.pop.adults - retire); state.pop.elders += retire;
      state.pop.elders = Math.max(0, state.pop.elders - state.pop.elders * (dtYears / 12.0));

      const targetVisual = Math.min(DemoCiv4Km.MAX_VISUAL_WALKERS, Math.max(45, Math.round(totalPop * 0.14)));
      while (state.walkers.length < targetVisual) {
        const ref = state.houses.length > 0 ? state.houses[Math.floor(rand() * state.houses.length)] : { x: 0, y: 0 };
        state.walkers.push({ id: state.nextId++, x: ref.x + randRange(-5, 5), y: ref.y + randRange(-5, 5), homeIdx: state.walkers.length, path: [], pathIdx: 0, pause: randRange(0, 1), sleeping: false });
      }
      while (state.walkers.length > targetVisual) state.walkers.pop();
    }

    function stepMovement(simSec, isNight) {
      const net = state.roadNet;
      if (!isNight) {
        const cartStep = DemoCiv4Km.CART_SPEED * simSec;
        for (const c of state.carts) {
          const st = c.granaryId ? state.granaries.find(g => g.id === c.granaryId) : state.industries.find(i => i.id === c.stationId);
          if (!st) continue;
          if (!c.path || c.path.length < 2 || c.pathIdx >= c.path.length - 1) {
            c.path = buildRoadFirstPath(net, c.toHub ? { x: st.x, y: st.y } : { x: 0, y: 0 }, c.toHub ? { x: 0, y: 0 } : { x: st.x, y: st.y }, true);
            c.pathIdx = 0; c.x = c.path[0].x; c.y = c.path[0].y;
          }
          const target = c.path[c.pathIdx + 1], dx = target.x - c.x, dy = target.y - c.y, d = Math.hypot(dx, dy);
          if (d <= cartStep + 0.5) { c.x = target.x; c.y = target.y; c.pathIdx++; if (c.pathIdx >= c.path.length - 1) { c.toHub = !c.toHub; c.path = []; } }
          else { c.dirX = dx / d; c.dirY = dy / d; c.x += c.dirX * cartStep; c.y += c.dirY * cartStep; }
        }
      }

      for (const w of state.walkers) {
        if (isNight) {
          const home = state.houses.length > 0 ? state.houses[w.homeIdx % state.houses.length] : { x: 0, y: 0 };
          const dHome = Math.hypot(home.x - w.x, home.y - w.y);
          if (dHome < 5) { w.sleeping = true; continue; }
          const step = DemoCiv4Km.ROAD_WALK_SPEED * simSec;
          w.x += ((home.x - w.x) / dHome) * Math.min(step, dHome);
          w.y += ((home.y - w.y) / dHome) * Math.min(step, dHome);
          continue;
        }
        w.sleeping = false;
        if (w.pause > 0) { w.pause -= simSec; continue; }
        if (!w.path || w.path.length < 2 || w.pathIdx >= w.path.length - 1) {
          const buildingSegs = net.segs.filter(s => s.state === 'building' || s.upgradeState === 'building');
          let dest = { x: randRange(-14, 14), y: randRange(-14, 14) };
          if (buildingSegs.length > 0 && rand() < 0.34) dest = segMid(net, buildingSegs[Math.floor(rand() * buildingSegs.length)]);
          else {
            const pool = [...state.crafts, ...state.shops];
            if (state.houses.length > 0) pool.push(state.houses[Math.floor(rand() * state.houses.length)]);
            if (pool.length > 0) dest = pool[Math.floor(rand() * pool.length)];
          }
          w.path = buildRoadFirstPath(net, { x: w.x, y: w.y }, dest, false);
          w.pathIdx = 0; w.pause = randRange(0.15, 0.7); continue;
        }
        const onRoad = w.path.length >= 4 && w.pathIdx >= 1 && w.pathIdx <= w.path.length - 3;
        const step = (onRoad ? DemoCiv4Km.ROAD_WALK_SPEED : DemoCiv4Km.GRASS_WALK_SPEED) * simSec;
        const target = w.path[w.pathIdx + 1], dx = target.x - w.x, dy = target.y - w.y, d = Math.hypot(dx, dy);
        if (d <= step + 0.5) { w.x = target.x; w.y = target.y; w.pathIdx++; }
        else { w.x += (dx / d) * step; w.y += (dy / d) * step; }
      }

      for (let i = state.demolishFlashes.length - 1; i >= 0; i--) {
        state.demolishFlashes[i].ttl -= simSec;
        if (state.demolishFlashes[i].ttl <= 0) state.demolishFlashes.splice(i, 1);
      }
    }

    function trigger50PercentUnemployment() {
      state.shockFreezeDays = 15; state.shockFactor = 0.5;
      pushAiLog('⚡ 压力测试：触发 50% 人口失业冲击（持续 15 天）');
      showToast('⚡ 已触发 50% 人口失业测试！');
    }
