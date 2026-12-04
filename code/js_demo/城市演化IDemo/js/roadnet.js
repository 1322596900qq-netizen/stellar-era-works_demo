'use strict';
// ==================== 2. ROAD NETWORK ====================
    function createRoadNet() { return { nodes: [], segs: [], nextNodeId: 1, nextSegId: 1 }; }

    function getOrAddNode(net, x, y, snapDist = 10) {
      for (let i = 0; i < net.nodes.length; i++) {
        const n = net.nodes[i];
        if (Math.hypot(n.x - x, n.y - y) <= snapDist) return n;
      }
      const node = { id: net.nextNodeId++, x, y, segIds: [] };
      net.nodes.push(node);
      return node;
    }

    function getNode(net, id) { return net.nodes.find(n => n.id === id) || null; }

    function addSingleSegment(net, fromPt, toPt, kind, roleTag = 'urban') {
      const a = getOrAddNode(net, fromPt.x, fromPt.y, 9);
      const b = getOrAddNode(net, toPt.x, toPt.y, 9);
      if (a.id === b.id) return null;
      const dup = net.segs.find(s => (s.a === a.id && s.b === b.id) || (s.a === b.id && s.b === a.id));
      if (dup) return dup;
      const seg = {
        id: net.nextSegId++, a: a.id, b: b.id, kind, roleTag,
        width: kind === 'L1_stone' ? DemoCiv4Km.ROAD_L1_STONE_W : (kind === 'L2_dirt' ? DemoCiv4Km.ROAD_L2_W : DemoCiv4Km.ROAD_L1_DIRT_W),
        state: 'planned', progress: 0,
        upgradeState: 'none', upgradeProgress: 0,
        length: Math.hypot(b.x - a.x, b.y - a.y),
      };
      net.segs.push(seg);
      a.segIds.push(seg.id);
      b.segIds.push(seg.id);
      return seg;
    }

    function planRoadChain(net, fromPt, toPt, kind, roleTag = 'urban', stepLen = 48) {
      const total = dist(fromPt, toPt);
      if (total < 6) return [];
      const steps = Math.max(1, Math.round(total / stepLen));
      const added = [];
      let prev = fromPt;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const cur = { x: fromPt.x + (toPt.x - fromPt.x) * t, y: fromPt.y + (toPt.y - fromPt.y) * t };
        const seg = addSingleSegment(net, prev, cur, kind, roleTag);
        if (seg) added.push(seg);
        prev = cur;
      }
      return added;
    }

    function planL1ToTarget(net, anchor, target, roleTag = 'resource') {
      if (state.l1Style === 'grid') {
        const corner = Math.abs(target.x - anchor.x) > Math.abs(target.y - anchor.y)
          ? { x: target.x, y: anchor.y } : { x: anchor.x, y: target.y };
        planRoadChain(net, anchor, corner, 'L1_dirt', roleTag, 56);
        planRoadChain(net, corner, target, 'L1_dirt', roleTag, 56);
      } else {
        planRoadChain(net, anchor, target, 'L1_dirt', roleTag, 56);
      }
    }

    function segMid(net, seg) {
      const a = getNode(net, seg.a), b = getNode(net, seg.b);
      return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
    }

    function isSegConnectedToBuiltOrHub(net, seg) {
      const a = getNode(net, seg.a), b = getNode(net, seg.b);
      if (Math.hypot(a.x, a.y) < 26 || Math.hypot(b.x, b.y) < 26) return true;
      for (const sid of a.segIds) { const s = net.segs.find(x => x.id === sid); if (s && s.id !== seg.id && s.state === 'built') return true; }
      for (const sid of b.segIds) { const s = net.segs.find(x => x.id === sid); if (s && s.id !== seg.id && s.state === 'built') return true; }
      return false;
    }

    function projectPointToSeg(p, a, b) {
      const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
      if (l2 < 1e-4) return { x: a.x, y: a.y, d: dist(p, a) };
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
      const px = a.x + t * dx, py = a.y + t * dy;
      return { x: px, y: py, d: Math.hypot(p.x - px, p.y - py) };
    }

    function findNearestBuiltSeg(net, p, onlyL1 = false) {
      let best = null;
      for (let i = 0; i < net.segs.length; i++) {
        const s = net.segs[i];
        if (s.state !== 'built') continue;
        if (onlyL1 && s.kind === 'L2_dirt') continue;
        const a = getNode(net, s.a), b = getNode(net, s.b);
        const pr = projectPointToSeg(p, a, b);
        if (!best || pr.d < best.d) best = { seg: s, x: pr.x, y: pr.y, d: pr.d, a, b };
      }
      return best;
    }

    function dijkstraRoadNodes(net, startId, goalId) {
      if (startId === goalId) return [startId];
      const distMap = new Map([[startId, 0]]), prev = new Map(), visited = new Set(), open = [startId];
      while (open.length > 0) {
        let bi = 0, bd = distMap.get(open[0]);
        for (let i = 1; i < open.length; i++) { const d = distMap.get(open[i]); if (d < bd) { bd = d; bi = i; } }
        const u = open.splice(bi, 1)[0];
        if (visited.has(u)) continue;
        visited.add(u);
        if (u === goalId) break;
        const node = getNode(net, u);
        if (!node) continue;
        for (const sid of node.segIds) {
          const seg = net.segs.find(s => s.id === sid);
          if (!seg || seg.state !== 'built') continue;
          const v = seg.a === u ? seg.b : seg.a;
          if (visited.has(v)) continue;
          const w = seg.kind === 'L1_stone' ? seg.length * 0.70 : seg.length;
          const nd = bd + w;
          if (!distMap.has(v) || nd < distMap.get(v)) { distMap.set(v, nd); prev.set(v, u); open.push(v); }
        }
      }
      if (!distMap.has(goalId)) return null;
      const out = []; let cur = goalId;
      while (cur !== startId) { out.push(cur); cur = prev.get(cur); if (cur === undefined) return null; }
      out.push(startId); out.reverse(); return out;
    }

    function buildRoadFirstPath(net, start, end, forceRoad = false) {
      const direct = dist(start, end);
      if (direct < 14) return [start, end];
      const sNear = findNearestBuiltSeg(net, start), eNear = findNearestBuiltSeg(net, end);
      if (!sNear || !eNear) return [start, end];
      if (!forceRoad && (sNear.d > 130 || eNear.d > 130)) return [start, end];
      if (sNear.seg.id === eNear.seg.id) {
        const onRoad = dist(sNear, eNear);
        return (forceRoad || (sNear.d + eNear.d + onRoad * 0.58) < direct)
          ? [start, { x: sNear.x, y: sNear.y }, { x: eNear.x, y: eNear.y }, end] : [start, end];
      }
      const sNode = dist(sNear, sNear.a) <= dist(sNear, sNear.b) ? sNear.a.id : sNear.b.id;
      const eNode = dist(eNear, eNear.a) <= dist(eNear, eNear.b) ? eNear.a.id : eNear.b.id;
      const nodeIds = dijkstraRoadNodes(net, sNode, eNode);
      if (!nodeIds) return [start, end];
      const pts = [start, { x: sNear.x, y: sNear.y }];
      let roadLen = dist(sNear, getNode(net, nodeIds[0]));
      for (let i = 0; i < nodeIds.length; i++) {
        const np = getNode(net, nodeIds[i]);
        if (i > 0) roadLen += dist(getNode(net, nodeIds[i - 1]), np);
        pts.push({ x: np.x, y: np.y });
      }
      roadLen += dist(getNode(net, nodeIds[nodeIds.length - 1]), eNear);
      pts.push({ x: eNear.x, y: eNear.y }, end);
      if (!forceRoad && (sNear.d + eNear.d + roadLen * 0.58) > direct * 1.15) return [start, end];
      return pts;
    }
    // ==================== 3. ROAD-DRIVEN ZERO-WASTE URBAN FABRIC (No Silly Empty Rectangles!) ====================
    // Every single inch of land along L1 & L2 roads is utilized:
    // - L1 Arterial Frontage -> Commercial Ribbon (浅蓝->深蓝->靛蓝CBD) + Hub Crossroads CBD!
    // - Block Interior 2m L2 Alleys -> Tight Shoulder-to-Shoulder Residential (浅绿->深绿->墨绿高密)!
    // Multi-centric settlement check: Main City + every built Forestry/Mining Freight Station!
    function getSettlementCenters() {
      const list = [{ x: 0, y: 0, r: state.currentUrbanRadius + 30, isMain: true, label: '主城规划区' }];
      for (const ind of state.industries) {
        if (ind.built && ind.kind === 'freight') {
          list.push({ x: ind.x, y: ind.y, r: 78, isMain: false, label: ind.label.replace('货栈', '小镇') });
        }
      }
      return list;
    }

    function isRuralFreightHaulSeg(seg) {
      if (seg.roleTag !== 'resource') return false;
      const m = segMid(state.roadNet, seg);
      // Only the 75m neighborhood around the Freight Station itself is town area; the long highway between Hub and Station is pure freight corridor!
      for (const ind of state.industries) {
        if (ind.built && ind.kind === 'freight' && Math.hypot(m.x - ind.x, m.y - ind.y) < 72) return false;
      }
      return Math.hypot(m.x, m.y) > state.currentUrbanRadius + 15;
    }

    function isInsideAnySettlement(x, y, extra = 0) {
      const centers = getSettlementCenters();
      for (const c of centers) {
        if (Math.hypot(x - c.x, y - c.y) <= c.r + extra) return true;
      }
      return false;
    }

    function pointInQuad(px, py, pts) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
        const intersect = ((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-6) + xi);
        if (intersect) inside = !inside;
      }
      return inside;
    }

    function isInsideAnyFarm(x, y, pad = 6) {
      for (const fm of state.farms) {
        if (Math.hypot(x - fm.x, y - fm.y) > fm.boundR + pad) continue;
        if (fm.pts && pointInQuad(x, y, fm.pts)) return true;
        if (Math.abs(x - fm.x) < (fm.w || 30) * 0.5 + pad && Math.abs(y - fm.y) < (fm.h || 20) * 0.5 + pad) return true;
      }
      return false;
    }

    function polyArea(pts) {
      let a = 0;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        a += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y);
      }
      return Math.abs(a * 0.5);
    }

    function polyCentroid(pts) {
      let x = 0, y = 0;
      for (const p of pts) { x += p.x; y += p.y; }
      return { x: x / pts.length, y: y / pts.length };
    }

    function findZoneAt(x, y, allowedKinds) {
      if (!state || !state.zones) return null;
      for (const z of state.zones) {
        if (!z.confirmed) continue;
        if (allowedKinds && !allowedKinds.includes(z.kind)) continue;
        if (pointInQuad(x, y, z.pts)) return z;
      }
      return null;
    }

    function isInsideBuildableZone(x, y) {
      return !!findZoneAt(x, y, ['residential_mixed', 'resource_town']);
    }

    function isSpotClearForBuilding(x, y, minGap = DemoCiv4Km.BUILDING_MIN_GAP) {
      if (Math.hypot(x, y) < 18) return false;
      if (!isInsideBuildableZone(x, y)) return false;
      for (const f of state.forests) if (Math.hypot(x - f.x, y - f.y) < f.r + 6) return false;
      for (const q of state.quarries) if (Math.hypot(x - q.x, y - q.y) < q.r + 6) return false;
      if (isInsideAnyFarm(x, y, 7)) return false;
      // Don't sit directly on top of ANY built road centerline
      for (const s of state.roadNet.segs) {
        if (s.state !== 'built') continue;
        const a = getNode(state.roadNet, s.a), b = getNode(state.roadNet, s.b);
        const clearR = s.kind === 'L1_stone' ? 6.8 : (s.kind === 'L1_dirt' ? 4.8 : 3.6);
        if (projectPointToSeg({ x, y }, a, b).d < clearR) return false;
      }
      for (const h of state.houses) if (Math.hypot(h.x - x, h.y - y) < minGap) return false;
      for (const sh of state.shops) if (Math.hypot(sh.x - x, sh.y - y) < minGap) return false;
      for (const cr of state.crafts) if (Math.hypot(cr.x - x, cr.y - y) < minGap) return false;
      return true;
    }

    // Grow a dense 2m L2 infill alley directly off a built L1 road or existing L2 alley into empty interior land!
    function tryBranchInfillL2Alley() {
      const net = state.roadNet;
      if (net.segs.filter(s => s.kind === 'L2_dirt' && s.state !== 'built').length >= 4) return false;

      // Pick urban built nodes (prefer closer to city center so city fills outward densely without gaps!)
      const urbanNodes = net.nodes.filter(n => {
        if (!isInsideAnySettlement(n.x, n.y, 0)) return false;
        if (n.segIds.length >= 4) return false;
        return n.segIds.some(sid => {
          const s = net.segs.find(x => x.id === sid);
          return s && s.state === 'built' && !isRuralFreightHaulSeg(s);
        });
      }).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));

      if (urbanNodes.length === 0) return false;

      const style = state.alleyStyle;
      const len = style === 'grid' ? 28 : 26;

      for (let attempt = 0; attempt < 26; attempt++) {
        // Heavily bias toward inner unfilled nodes so NO holes are left behind!
        const idx = Math.floor(Math.pow(rand(), 1.8) * urbanNodes.length);
        const origin = urbanNodes[idx];

        // Determine candidate perpendicular/organic angles relative to existing road at origin
        const firstSeg = net.segs.find(s => s.id === origin.segIds[0]);
        let baseAng = 0;
        if (firstSeg) {
          const o2 = getNode(net, firstSeg.a === origin.id ? firstSeg.b : firstSeg.a);
          baseAng = Math.atan2(o2.y - origin.y, o2.x - origin.x);
        }
        const offsets = style === 'grid'
          ? [Math.PI * 0.5, -Math.PI * 0.5, Math.PI, 0]
          : [Math.PI * 0.5 + randRange(-0.22, 0.22), -Math.PI * 0.5 + randRange(-0.22, 0.22), Math.PI + randRange(-0.25, 0.25)];
        const ang = baseAng + offsets[Math.floor(rand() * offsets.length)];
        const tx = origin.x + Math.cos(ang) * len;
        const ty = origin.y + Math.sin(ang) * len;

        // Keep alleys inside the active urban envelope & clear of forests/quarries/farms
        if (!isInsideBuildableZone(tx, ty)) continue;
        if (state.forests.some(f => Math.hypot(tx - f.x, ty - f.y) < f.r + 12)) continue;
        if (state.quarries.some(q => Math.hypot(tx - q.x, ty - q.y) < q.r + 12)) continue;
        if (isInsideAnyFarm(tx, ty, 12)) continue;

        // Avoid duplicate/narrow-angle branch
        const narrow = origin.segIds.some(sid => {
          const s = net.segs.find(x => x.id === sid);
          if (!s) return false;
          const other = getNode(net, s.a === origin.id ? s.b : s.a);
          let diff = Math.abs(Math.atan2(other.y - origin.y, other.x - origin.x) - ang) % (Math.PI * 2);
          if (diff > Math.PI) diff = Math.PI * 2 - diff;
          return diff < 0.55;
        });
        if (narrow) continue;

        // Avoid crossing too close to an unrelated existing segment midpoint
        const seg = addSingleSegment(net, origin, { x: tx, y: ty }, 'L2_dirt', 'urban');
        if (seg) return true;
      }
      return false;
    }

    // Place a building tightly along a built road:
    // - Commercial ribbon along L1 roads & major hubs!
    // - Residential shoulder-to-shoulder along 2m L2 alleys (and secondary L1 frontage)!
    function tryPlaceBuildingAlongRoad(wantCommercial) {
      const net = state.roadNet;
      // Candidate segments sorted inner-first so the city fills densely from the center outward!
      const cands = net.segs.filter(s => {
        if (s.state !== 'built') return false;
        const m = segMid(net, s);
        if (isRuralFreightHaulSeg(s) || !isInsideAnySettlement(m.x, m.y, 4)) return false;
        if (wantCommercial) return s.kind !== 'L2_dirt'; // Commercial hugs L1 arterial roads & crossroads!
        return true; // Residential prefers L2 alleys inside blocks, and fills remaining L1 edges!
      }).sort((a, b) => {
        // For residential: prioritize L2 alleys inside blocks first, then inner distance!
        if (!wantCommercial) {
          const aL2 = a.kind === 'L2_dirt' ? 0 : 1, bL2 = b.kind === 'L2_dirt' ? 0 : 1;
          if (aL2 !== bL2) return aL2 - bL2;
        }
        const ma = segMid(net, a), mb = segMid(net, b);
        return Math.hypot(ma.x, ma.y) - Math.hypot(mb.x, mb.y);
      });

      if (cands.length === 0) return false;

      for (let attempt = 0; attempt < Math.min(28, cands.length * 2); attempt++) {
        const s = cands[Math.floor(Math.pow(rand(), 1.6) * cands.length)];
        const a = getNode(net, s.a), b = getNode(net, s.b);
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
        if (len < 10) continue;
        const nx = -dy / len, ny = dx / len;
        const ang = Math.atan2(dy, dx);

        // Scan discrete tight slots along BOTH sides of the road segment (zero wasted frontage!)
        const slotCount = Math.max(2, Math.floor(len / 9.2));
        const off = s.kind === 'L1_stone' ? 8.8 : (s.kind === 'L1_dirt' ? 7.0 : 5.6);

        for (let side of (rand() < 0.5 ? [1, -1] : [-1, 1])) {
          for (let k = 0; k < slotCount; k++) {
            const t = (k + 0.5) / slotCount;
            const bx = a.x + dx * t + nx * side * off;
            const by = a.y + dy * t + ny * side * off;
            if (!isSpotClearForBuilding(bx, by, DemoCiv4Km.BUILDING_MIN_GAP)) continue;

            // Varied compact footprint (medieval/Shibuya organic lot feel)
            const w = randRange(6.8, 8.6), h = randRange(5.8, 7.6);
            if (wantCommercial) {
              state.shops.push({ id: state.nextId++, x: bx, y: by, w, h, angle: ang, density: 'low', landValue: 45, workerCap: 6 });
            } else {
              state.houses.push({ id: state.nextId++, x: bx, y: by, w, h, angle: ang, density: 'low', landValue: 35, nearStoneRoad: false });
            }
            return true;
          }
        }
      }
      return false;
    }

    function demolishAlongRoadSeg(seg, maxD, reason) {
      const a = getNode(state.roadNet, seg.a), b = getNode(state.roadNet, seg.b);
      if (!a || !b) return 0;
      let removed = 0;
      for (let i = state.houses.length - 1; i >= 0; i--) {
        if (projectPointToSeg(state.houses[i], a, b).d < maxD) {
          state.demolishFlashes.push({ x: state.houses[i].x, y: state.houses[i].y, ttl: 2.2 });
          state.houses.splice(i, 1); removed++;
        }
      }
      for (let i = state.shops.length - 1; i >= 0; i--) {
        if (projectPointToSeg(state.shops[i], a, b).d < maxD) {
          state.demolishFlashes.push({ x: state.shops[i].x, y: state.shops[i].y, ttl: 2.2 });
          state.shops.splice(i, 1); removed++;
        }
      }
      if (removed > 0) {
        state.demolishedCount += removed;
        pushAiLog(`🚧 ${reason}：破拆沿途紧贴建筑 ${removed} 栋（居民自动迁入外延街块）`);
      }
      return removed;
    }
