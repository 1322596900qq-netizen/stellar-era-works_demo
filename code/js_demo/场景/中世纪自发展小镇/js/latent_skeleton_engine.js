/**
 * 星纪工厂 · 中世纪自发展小镇 V2.0
 * 「暗线骨架 (Latent Masterplan) + 原生分形地形边缘张量场 + 100%门向道路编译 + 玩家大型建筑有机局部重算」核心引擎
 *
 * 复用仓库现有模块（零复制）：
 *   - BayTerrainField (../../城市生成/Gemini06_CrossEra_Exp/src/vendor_g02/bay_terrain_field.js)
 *   - TownGeom        (../../城市生成/Gemini06_CrossEra_Exp/src/medieval/geometry.js)
 *   - TownGenerator   (../../城市生成/Gemini06_CrossEra_Exp/src/medieval/town_generator.js)
 *
 * 坐标约定（2D <-> 3D 严格一致，零镜像翻转）：
 *   - 2D (x, z) 直接映射 3D Three.js 世界水平面 (x, z)（+X=东, +Z=南）
 *   - 经全量 GLB 实测：Sculta 中世纪建筑资产正门/门廊/招牌/城门均朝向模型局部 +Z
 *   - Three.js rotation.y = rot 时，局部 +Z 指向世界方向 (sin(rot), cos(rot))
 *   - 因此朝向道路方向向量 doorDir = (dx, dz) 时，唯一精确偏航角为 rot = Math.atan2(dx, dz)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(root);
  } else {
    root.MedievalLatentSkeletonEngine = factory(root);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (globalObj) {
  'use strict';

  /**
   * 道路三级分级与路面材质硬规范（城内三层制，无四级路；一级保留城际高速）
   * - major    (二级主干道): 宽石板道路 (全宽 7.6m，显著宽于次干道)
   * - arterial (二级次干道): 窄石板道路 (全宽 4.4m)
   * - minor    (三级街巷):   土路       (全宽 2.1m，严禁铺石板)
   */
  const MEDIEVAL_ROAD_TIERS = {
    major: {
      tier: 'major',
      zhName: '二级主干道',
      surface: 'cobblestone_wide',
      surfaceZh: '宽石板道路',
      halfWidthM: 3.8,
      fullWidthM: 7.6,
      debugColor: '#ef7c1a',
      isStonePaved: true,
    },
    arterial: {
      tier: 'arterial',
      zhName: '二级次干道',
      surface: 'cobblestone_narrow',
      surfaceZh: '窄石板道路',
      halfWidthM: 2.2,
      fullWidthM: 4.4,
      debugColor: '#2f65b5',
      isStonePaved: true,
    },
    minor: {
      tier: 'minor',
      zhName: '三级街巷',
      surface: 'dirt_lane',
      surfaceZh: '土路',
      halfWidthM: 1.05,
      fullWidthM: 2.1,
      debugColor: '#d9ccb2',
      isStonePaved: false,
    },
  };

  function mulberry32(a) {
    let s = (a >>> 0) || 1;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  // Oriented box corner generator matching Three.js rotation.y = rot:
  // local +X (width along frontage) = (cos(rot), -sin(rot))
  // local +Z (depth toward front door) = (sin(rot), cos(rot))
  function makeObbPoly(cx, cz, w, d, rot) {
    const hw = w * 0.5;
    const hd = d * 0.5;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
    return corners.map(([lx, lz]) => [
      Number((cx + lx * c + lz * s).toFixed(2)),
      Number((cz - lx * s + lz * c).toFixed(2)),
    ]);
  }

  function worldToLocalObb(px, pz, obb) {
    const dx = px - obb.cx;
    const dz = pz - obb.cz;
    const c = Math.cos(obb.rot || 0);
    const s = Math.sin(obb.rot || 0);
    // Inverse of (lx*c + lz*s, -lx*s + lz*c)
    return {
      lx: dx * c - dz * s,
      lz: dx * s + dz * c,
    };
  }

  function pointInExpandedObb(px, pz, obb, pad) {
    const p = pad || 0;
    const loc = worldToLocalObb(px, pz, obb);
    return Math.abs(loc.lx) <= obb.w * 0.5 + p && Math.abs(loc.lz) <= obb.d * 0.5 + p;
  }

  function segCrossesObb(ax, az, bx, bz, obb, pad) {
    const samples = 10;
    for (let k = 0; k <= samples; k++) {
      const t = k / samples;
      if (pointInExpandedObb(ax + (bx - ax) * t, az + (bz - az) * t, obb, pad)) return true;
    }
    return false;
  }

  // Fast 2D SAT overlap check between two oriented boxes with optional margin (negative allows slight co-wall touch)
  function obbOverlap(a, b, margin) {
    const m = margin || 0;
    const maxR = Math.hypot(a.w, a.d) * 0.5 + Math.hypot(b.w, b.d) * 0.5 + Math.max(0, m);
    const dx = b.cx - a.cx;
    const dz = b.cz - a.cz;
    if (dx * dx + dz * dz > maxR * maxR) return false;

    const ca = Math.cos(a.rot), sa = Math.sin(a.rot);
    const cb = Math.cos(b.rot), sb = Math.sin(b.rot);
    const axes = [
      [ca, -sa],
      [sa, ca],
      [cb, -sb],
      [sb, cb],
    ];
    const ahw = Math.max(0.5, a.w * 0.5 + m * 0.5);
    const ahd = Math.max(0.5, a.d * 0.5 + m * 0.5);
    const bhw = Math.max(0.5, b.w * 0.5 + m * 0.5);
    const bhd = Math.max(0.5, b.d * 0.5 + m * 0.5);

    for (let i = 0; i < 4; i++) {
      const ax = axes[i][0], az = axes[i][1];
      const distProj = Math.abs(dx * ax + dz * az);
      const rA = Math.abs(ca * ax - sa * az) * ahw + Math.abs(sa * ax + ca * az) * ahd;
      const rB = Math.abs(cb * ax - sb * az) * bhw + Math.abs(sb * ax + cb * az) * bhd;
      if (distProj >= rA + rB) return false;
    }
    return true;
  }

  function closestPointOnSeg(px, pz, ax, az, bx, bz) {
    const vx = bx - ax;
    const vz = bz - az;
    const l2 = vx * vx + vz * vz;
    if (l2 < 1e-6) {
      return { x: ax, z: az, t: 0, dist: Math.hypot(px - ax, pz - az) };
    }
    const t = clamp(((px - ax) * vx + (pz - az) * vz) / l2, 0, 1);
    const cx = ax + vx * t;
    const cz = az + vz * t;
    return { x: cx, z: cz, t, dist: Math.hypot(px - cx, pz - cz) };
  }

  function distPtToSeg(px, pz, ax, az, bx, bz) {
    return closestPointOnSeg(px, pz, ax, az, bx, bz).dist;
  }

  function createSpatialHash(cellSize) {
    const inv = 1 / (cellSize || 36);
    const map = new Map();
    let stamp = 0;
    return {
      insert(item, minX, minZ, maxX, maxZ) {
        const x0 = Math.floor(minX * inv), x1 = Math.floor(maxX * inv);
        const z0 = Math.floor(minZ * inv), z1 = Math.floor(maxZ * inv);
        for (let gx = x0; gx <= x1; gx++) {
          for (let gz = z0; gz <= z1; gz++) {
            const k = `${gx},${gz}`;
            let bucket = map.get(k);
            if (!bucket) { bucket = []; map.set(k, bucket); }
            bucket.push(item);
          }
        }
      },
      query(minX, minZ, maxX, maxZ) {
        stamp++;
        const out = [];
        const x0 = Math.floor(minX * inv), x1 = Math.floor(maxX * inv);
        const z0 = Math.floor(minZ * inv), z1 = Math.floor(maxZ * inv);
        for (let gx = x0; gx <= x1; gx++) {
          for (let gz = z0; gz <= z1; gz++) {
            const bucket = map.get(`${gx},${gz}`);
            if (!bucket) continue;
            for (let i = 0; i < bucket.length; i++) {
              const it = bucket[i];
              if (it.__sh !== stamp) {
                it.__sh = stamp;
                out.push(it);
              }
            }
          }
        }
        return out;
      },
    };
  }

  function enrichRoadTier(seg) {
    const spec = MEDIEVAL_ROAD_TIERS[seg.tier] || MEDIEVAL_ROAD_TIERS.minor;
    const mx = (seg.ax + seg.bx) * 0.5;
    const mz = (seg.az + seg.bz) * 0.5;
    const len = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az);
    return Object.assign({}, seg, {
      ax: Number(seg.ax.toFixed(2)),
      az: Number(seg.az.toFixed(2)),
      bx: Number(seg.bx.toFixed(2)),
      bz: Number(seg.bz.toFixed(2)),
      // Backward compatibility alias for 2D tools
      ay: Number(seg.az.toFixed(2)),
      by: Number(seg.bz.toFixed(2)),
      mx: Number(mx.toFixed(2)),
      mz: Number(mz.toFixed(2)),
      my: Number(mz.toFixed(2)),
      len: Number(len.toFixed(2)),
      dist: Number(Math.hypot(mx, mz).toFixed(1)),
      halfW: spec.halfWidthM,
      fullW: spec.fullWidthM,
      surface: spec.surface,
      isStonePaved: spec.isStonePaved,
    });
  }

  /**
   * BFS connectivity filter from central town core (eliminates isolated floating road islands).
   * Also supports matching T-junctions where an endpoint touches the interior of another segment.
   */
  function bfsFilterRoads(roadList, snapDist, seedRadius) {
    if (!roadList.length) return [];
    const snap = snapDist || 5.5;
    const seedR = seedRadius || 95;
    const grid = createSpatialHash(24);
    for (let i = 0; i < roadList.length; i++) {
      const r = roadList[i];
      r.__idx = i;
      grid.insert(
        r,
        Math.min(r.ax, r.bx) - snap,
        Math.min(r.az, r.bz) - snap,
        Math.max(r.ax, r.bx) + snap,
        Math.max(r.az, r.bz) + snap
      );
    }
    const adj = Array.from({ length: roadList.length }, () => []);
    for (let i = 0; i < roadList.length; i++) {
      const r = roadList[i];
      const near = grid.query(
        Math.min(r.ax, r.bx) - snap,
        Math.min(r.az, r.bz) - snap,
        Math.max(r.ax, r.bx) + snap,
        Math.max(r.az, r.bz) + snap
      );
      for (let j = 0; j < near.length; j++) {
        const o = near[j];
        if (o.__idx <= i) continue;
        if (
          distPtToSeg(r.ax, r.az, o.ax, o.az, o.bx, o.bz) <= snap ||
          distPtToSeg(r.bx, r.bz, o.ax, o.az, o.bx, o.bz) <= snap ||
          distPtToSeg(o.ax, o.az, r.ax, r.az, r.bx, r.bz) <= snap ||
          distPtToSeg(o.bx, o.bz, r.ax, r.az, r.bx, r.bz) <= snap
        ) {
          adj[i].push(o.__idx);
          adj[o.__idx].push(i);
        }
      }
    }

    const vis = new Uint8Array(roadList.length);
    const q = [];
    for (let i = 0; i < roadList.length; i++) {
      const r = roadList[i];
      if (Math.hypot(r.mx, r.mz) < seedR) {
        vis[i] = 1;
        q.push(i);
      }
    }
    // Fallback: seed from nearest segment to origin if center was cleared
    if (q.length === 0) {
      let bestI = 0, bestD = Infinity;
      for (let i = 0; i < roadList.length; i++) {
        const d = Math.hypot(roadList[i].mx, roadList[i].mz);
        if (d < bestD) { bestD = d; bestI = i; }
      }
      vis[bestI] = 1;
      q.push(bestI);
    }

    for (let qi = 0; qi < q.length; qi++) {
      const nbs = adj[q[qi]];
      for (let k = 0; k < nbs.length; k++) {
        const nb = nbs[k];
        if (!vis[nb]) {
          vis[nb] = 1;
          q.push(nb);
        }
      }
    }

    // Keep connected roads, and prune tiny isolated degree-1 minor dead-end stubs (< 9m) outside core
    const out = [];
    for (let i = 0; i < roadList.length; i++) {
      if (vis[i]) out.push(roadList[i]);
    }
    return out;
  }

  /**
   * Build welded topological node/edge graph from road segments (for 3D road_network_builder + wagon pathfinding).
   */
  function buildWeldedRoadGraph(roads, weldDist) {
    const wd = weldDist || 2.2;
    const wd2 = wd * wd;
    const nodes = [];
    const cell = Math.max(4, wd * 2);
    const grid = new Map();

    function getOrCreateNode(x, z) {
      const gx = Math.floor(x / cell);
      const gz = Math.floor(z / cell);
      let best = -1;
      let bestD2 = wd2;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const arr = grid.get(`${gx + dx},${gz + dz}`);
          if (!arr) continue;
          for (let i = 0; i < arr.length; i++) {
            const ni = arr[i];
            const d2 = (nodes[ni].x - x) ** 2 + (nodes[ni].z - z) ** 2;
            if (d2 < bestD2) {
              bestD2 = d2;
              best = ni;
            }
          }
        }
      }
      if (best >= 0) return best;
      const idx = nodes.length;
      nodes.push({ x: Number(x.toFixed(2)), z: Number(z.toFixed(2)) });
      const key = `${gx},${gz}`;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(idx);
      return idx;
    }

    const edgeSet = new Set();
    const edges = [];
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      const a = getOrCreateNode(r.ax, r.az);
      const b = getOrCreateNode(r.bx, r.bz);
      if (a === b) continue;
      const ek = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (edgeSet.has(ek)) continue;
      edgeSet.add(ek);
      edges.push({
        id: r.id,
        a,
        b,
        tier: r.tier,
        width: r.fullW,
        halfW: r.halfW,
        isStonePaved: r.isStonePaved,
        dist: r.dist,
        tag: r.tag || 'base',
      });
    }
    return { nodes, edges };
  }

  /**
   * Weld road endpoints once and rebuild exact synchronized road segment objects from the welded graph
   * so 2D lot compilation, door orientation, 3D road_network_builder meshes, and pathfinding share identical coordinates.
   */
  function weldAndSyncRoads(roadList, weldDist) {
    const graph = buildWeldedRoadGraph(roadList, weldDist || 1.35);
    const byId = new Map();
    for (let i = 0; i < roadList.length; i++) byId.set(roadList[i].id, roadList[i]);
    const synced = [];
    for (let i = 0; i < graph.edges.length; i++) {
      const ge = graph.edges[i];
      const na = graph.nodes[ge.a];
      const nb = graph.nodes[ge.b];
      const orig = byId.get(ge.id);
      if (!na || !nb) continue;
      if (Math.hypot(nb.x - na.x, nb.z - na.z) < 1.2) continue;
      synced.push(enrichRoadTier({
        id: ge.id,
        ax: na.x,
        az: na.z,
        bx: nb.x,
        bz: nb.z,
        tier: ge.tier,
        isCountry: orig ? !!orig.isCountry : false,
        tag: ge.tag || (orig ? orig.tag : 'base'),
      }));
    }
    return { graph, roads: synced };
  }

  /**
   * 核心门向道路编译器：
   * 为每一块候选宅基地寻找真正紧邻的道路，精确计算：
   *   1) 门朝道路的唯一偏航角 rot = atan2(doorDir.x, doorDir.z)（模型局部 +Z 严格指向道路）
   *   2) 沿街面宽 lotW 与纵深 lotD
   *   3) 贴齐道路边缘的防穿模退线 (road.halfW + lotD*0.5 + setback)
   *   4) 严格 OBB 互不重叠校验 + 0 压路 + 0 压山压水校验
   */
  function compileRoadFacingLot(rawLot, roadGrid, existingGrid, isBlockedFn, existingLots, playerObbs) {
    const cx0 = rawLot.cx;
    const cz0 = rawLot.cz;
    if (isBlockedFn(cx0, cz0, 2.0)) return null;

    // 1. Query abutting road segments
    const nearRoads = roadGrid.query(cx0 - 26, cz0 - 26, cx0 + 26, cz0 + 26);
    if (!nearRoads.length) return null;

    let bestRoad = null;
    let bestProj = null;
    let bestScore = Infinity;

    for (let i = 0; i < nearRoads.length; i++) {
      const r = nearRoads[i];
      const proj = closestPointOnSeg(cx0, cz0, r.ax, r.az, r.bx, r.bz);
      const curbGap = proj.dist - r.halfW;
      if (curbGap < 1.2 || curbGap > 24.0) continue;

      const tierMatchBonus = rawLot.frontTier && r.tier === rawLot.frontTier ? -3.0 : 0;
      const tierPref = r.tier === 'major' ? -1.4 : (r.tier === 'arterial' ? -0.6 : 0);
      const interiorBonus = (proj.t >= 0.06 && proj.t <= 0.94) ? -2.2 : 1.5;
      const score = curbGap + tierMatchBonus + tierPref + interiorBonus;
      if (score < bestScore) {
        bestScore = score;
        bestRoad = r;
        bestProj = proj;
      }
    }
    if (!bestRoad || !bestProj) return null;

    // 2. Compute exact unit door-facing direction (from building center -> abutting road)
    const vx = bestProj.x - cx0;
    const vz = bestProj.z - cz0;
    const vLen = Math.hypot(vx, vz);
    if (vLen < 1.0) return null;
    const ux = vx / vLen;
    const uz = vz / vLen;

    const rdx = bestRoad.bx - bestRoad.ax;
    const rdz = bestRoad.bz - bestRoad.az;
    const rLen = Math.hypot(rdx, rdz) || 1;
    const tx = rdx / rLen;
    const tz = rdz / rLen;
    let nx = -tz;
    let nz = tx;
    if (nx * ux + nz * uz < 0) {
      nx = -nx;
      nz = -nz;
    }

    let doorX = nx;
    let doorZ = nz;
    // If near a sharp bend or cul-de-sac endpoint, face directly toward closest road point
    const alignDot = nx * ux + nz * uz;
    if (bestProj.t < 0.06 || bestProj.t > 0.94 || alignDot < 0.82) {
      doorX = ux;
      doorZ = uz;
    }

    // Three.js rotation.y where local +Z points to (doorX, doorZ)
    const rot = Math.atan2(doorX, doorZ);

    // 3. Measure frontage width (along local X) & depth (along local Z) from source quad if available
    let lotW = rawLot.w || 9.6;
    let lotD = rawLot.d || 8.4;
    if (rawLot.poly && rawLot.poly.length >= 3) {
      const cR = Math.cos(rot);
      const sR = Math.sin(rot);
      let minLX = Infinity, maxLX = -Infinity, minLZ = Infinity, maxLZ = -Infinity;
      for (let i = 0; i < rawLot.poly.length; i++) {
        const pt = rawLot.poly[i];
        const px = Array.isArray(pt) ? pt[0] : pt.x;
        const pz = Array.isArray(pt) ? pt[1] : (pt.z != null ? pt.z : pt.y);
        const dx = px - cx0;
        const dz = pz - cz0;
        const lx = dx * cR - dz * sR;
        const lz = dx * sR + dz * cR;
        if (lx < minLX) minLX = lx;
        if (lx > maxLX) maxLX = lx;
        if (lz < minLZ) minLZ = lz;
        if (lz > maxLZ) maxLZ = lz;
      }
      lotW = clamp((maxLX - minLX) * 0.92, 6.4, 14.2);
      lotD = clamp((maxLZ - minLZ) * 0.86, 5.8, 11.8);
    }

    // 4. Snap front wall cleanly to road curb (prevent road encroachment while keeping crisp street walls!)
    const setback = bestRoad.tier === 'minor' ? 0.26 : 0.38;
    const desiredCenterDist = bestRoad.halfW + lotD * 0.5 + setback;
    const curPerpDist = (cx0 - bestProj.x) * (-doorX) + (cz0 - bestProj.z) * (-doorZ);
    let cx = cx0;
    let cz = cz0;
    if (curPerpDist < desiredCenterDist) {
      const push = desiredCenterDist - curPerpDist;
      if (push > 6.8) return null;
      cx -= doorX * push;
      cz -= doorZ * push;
    } else if (curPerpDist > desiredCenterDist + 3.0 && curPerpDist < desiredCenterDist + 7.5) {
      // Pull slightly toward curb for tighter medieval street wall
      const pull = Math.min(2.2, curPerpDist - desiredCenterDist - 0.6);
      cx += doorX * pull;
      cz += doorZ * pull;
    }

    // Verify final center & corners against terrain / water / resources / player landmarks
    const obb = { cx, cz, w: lotW, d: lotD, rot };
    const poly = makeObbPoly(cx, cz, lotW, lotD, rot);
    if (isBlockedFn(cx, cz, 1.8)) return null;
    for (let k = 0; k < 4; k++) {
      if (isBlockedFn(poly[k][0], poly[k][1], 0.8)) return null;
    }
    if (playerObbs && playerObbs.length) {
      for (let pi = 0; pi < playerObbs.length; pi++) {
        const pb = playerObbs[pi];
        if (obbOverlap(obb, pb, 5.5)) return null;
      }
    }

    // 5. Strict ZERO road overlap against ALL nearby road segments (center + all 4 corners)
    const checkRoads = roadGrid.query(cx - 26, cz - 26, cx + 26, cz + 26);
    let nearestRoad = bestRoad;
    let nearestProj = closestPointOnSeg(cx, cz, bestRoad.ax, bestRoad.az, bestRoad.bx, bestRoad.bz);
    for (let i = 0; i < checkRoads.length; i++) {
      const r = checkRoads[i];
      const cp = closestPointOnSeg(cx, cz, r.ax, r.az, r.bx, r.bz);
      if (cp.dist < nearestProj.dist) {
        nearestRoad = r;
        nearestProj = cp;
      }
      if (cp.dist < r.halfW + Math.min(lotW, lotD) * 0.30 + 0.04) return null;
      for (let k = 0; k < 4; k++) {
        if (distPtToSeg(poly[k][0], poly[k][1], r.ax, r.az, r.bx, r.bz) < r.halfW + 0.02) {
          return null;
        }
      }
    }

    // 6. Final Door-to-Nearest-Road verification invariant (GUARANTEES 100% door faces its street!)
    const fdx = nearestProj.x - cx;
    const fdz = nearestProj.z - cz;
    const fLen = Math.hypot(fdx, fdz) || 1;
    let finalRot = rot;
    let finalDoorDot = (Math.sin(finalRot) * fdx + Math.cos(finalRot) * fdz) / fLen;
    if (finalDoorDot < 0.72) {
      // Corner lot is actually closer to an intersecting street -> re-align door strictly to nearest street!
      const nrdx = nearestRoad.bx - nearestRoad.ax;
      const nrdz = nearestRoad.bz - nearestRoad.az;
      const nrLen = Math.hypot(nrdx, nrdz) || 1;
      let nnx = -nrdz / nrLen;
      let nnz = nrdx / nrLen;
      if (nnx * fdx + nnz * fdz < 0) { nnx = -nnx; nnz = -nnz; }
      const nDot = (nnx * fdx + nnz * fdz) / fLen;
      finalRot = nDot >= 0.80 ? Math.atan2(nnx, nnz) : Math.atan2(fdx, fdz);
      finalDoorDot = (Math.sin(finalRot) * fdx + Math.cos(finalRot) * fdz) / fLen;
      obb.rot = finalRot;
    }
    if (finalDoorDot < 0.72) return null;

    const finalPoly = makeObbPoly(cx, cz, lotW, lotD, finalRot);
    // Re-check road clearance if corner rotation adjusted
    if (finalRot !== rot) {
      for (let i = 0; i < checkRoads.length; i++) {
        const r = checkRoads[i];
        for (let k = 0; k < 4; k++) {
          if (distPtToSeg(finalPoly[k][0], finalPoly[k][1], r.ax, r.az, r.bx, r.bz) < r.halfW + 0.02) {
            return null;
          }
        }
      }
    }

    // 7. Strict OBB non-overlap against already compiled lots (tiny -0.15m margin allows authentic rowhouse shoulder touch without mesh clash!)
    const padQuery = Math.max(lotW, lotD) + 4;
    const nearLots = existingGrid.query(cx - padQuery, cz - padQuery, cx + padQuery, cz + padQuery);
    for (let i = 0; i < nearLots.length; i++) {
      if (obbOverlap(obb, nearLots[i], -0.25)) return null;
    }

    const distCenter = Math.hypot(cx, cz);
    const doorPosX = cx + Math.sin(finalRot) * (lotD * 0.5 + 0.55);
    const doorPosZ = cz + Math.cos(finalRot) * (lotD * 0.5 + 0.55);

    const compiled = {
      id: rawLot.id,
      cx: Number(cx.toFixed(2)),
      cz: Number(cz.toFixed(2)),
      cy: Number(cz.toFixed(2)), // 2D alias
      w: Number(lotW.toFixed(2)),
      d: Number(lotD.toFixed(2)),
      rot: Number(finalRot.toFixed(4)),
      doorDirX: Number(Math.sin(finalRot).toFixed(4)),
      doorDirZ: Number(Math.cos(finalRot).toFixed(4)),
      doorPosX: Number(doorPosX.toFixed(2)),
      doorPosZ: Number(doorPosZ.toFixed(2)),
      doorRoadDot: Number(finalDoorDot.toFixed(3)),
      poly: finalPoly,
      roadId: nearestRoad.id,
      frontTier: nearestRoad.tier,
      dist: Number(distCenter.toFixed(1)),
      zone: rawLot.zone || (distCenter < 210 ? 'inner' : 'fringe'),
      isLandmark: !!rawLot.isLandmark,
      repacked: !!rawLot.repacked,
      growthScore: rawLot.growthScore != null ? rawLot.growthScore : distCenter,
      stage: 3, // assigned in morphology pass below
    };

    existingLots.push(compiled);
    const rBound = Math.hypot(lotW, lotD) * 0.5 + 1;
    existingGrid.insert(compiled, cx - rBound, cz - rBound, cx + rBound, cz + rBound);
    return compiled;
  }

  /**
   * Assign Conzen / Cesaretti 3-stage urban morphology labels to compiled lots:
   *   Stage 1 (Sparse Village): ~30 widely-spaced anchor lots (>= 22m apart) along core major roads
   *   Stage 2 (Semi-Dense Market Town): major + arterial street frontage infill within r < 290m
   *   Stage 3 (Ultra-Dense Medieval Old Town): minor dirt alleys + full burgage rowhouse infill
   */
  function assignMorphologyStages(lots, rng) {
    // Sort primarily by distance + tier bias (major frontages develop earliest, minor alleys last!)
    lots.sort((a, b) => {
      const ta = a.frontTier === 'major' ? -45 : (a.frontTier === 'arterial' ? -12 : 55);
      const tb = b.frontTier === 'major' ? -45 : (b.frontTier === 'arterial' ? -12 : 55);
      return (a.dist + ta + a.growthScore * 0.15) - (b.dist + tb + b.growthScore * 0.15);
    });

    const stage1Picked = [];
    for (let i = 0; i < lots.length; i++) {
      const lot = lots[i];
      if (stage1Picked.length < 30 && lot.dist >= 16 && lot.dist <= 165 && lot.frontTier !== 'minor') {
        let farEnough = true;
        for (let j = 0; j < stage1Picked.length; j++) {
          if (Math.hypot(stage1Picked[j].cx - lot.cx, stage1Picked[j].cz - lot.cz) < 22.5) {
            farEnough = false;
            break;
          }
        }
        if (farEnough) {
          lot.stage = 1;
          lot.morphOrder = stage1Picked.length;
          stage1Picked.push(lot);
          continue;
        }
      }
      if (lot.frontTier !== 'minor' && lot.dist <= 275) {
        lot.stage = 2;
      } else {
        lot.stage = 3;
      }
    }

    // Final deterministic growth order: Stage 1 (sparse) -> Stage 2 (frontage infill) -> Stage 3 (alley & dense mediation)
    const jitter = new Map();
    for (let i = 0; i < lots.length; i++) {
      jitter.set(lots[i].id, (rng() - 0.5) * 28);
    }
    lots.sort((a, b) => {
      if (a.stage !== b.stage) return a.stage - b.stage;
      const wa = a.dist + (a.frontTier === 'major' ? -24 : (a.frontTier === 'arterial' ? -6 : 24)) + (jitter.get(a.id) || 0);
      const wb = b.dist + (b.frontTier === 'major' ? -24 : (b.frontTier === 'arterial' ? -6 : 24)) + (jitter.get(b.id) || 0);
      return wa - wb;
    });
    for (let i = 0; i < lots.length; i++) {
      lots[i].morphOrder = i;
    }
    return lots;
  }

  /**
   * 1) 生成完整暗线蓝图（真实 BayTerrainField 分形山脉湖泊 + <=85m 边缘张量场 + 三级路网 + 100% 门向道路宅基地）
   */
  function generateLatentMasterplan(options) {
    const opts = options || {};
    const seed = opts.seed != null ? Number(opts.seed) : 1388;
    const mtnRatio = opts.mtnRatio != null ? opts.mtnRatio : 34;
    const edgeTensorBandM = opts.edgeTensorBandM != null ? opts.edgeTensorBandM : 85;
    const worldSizeM = opts.worldSizeM || 3600;
    const BayTerrainField = opts.BayTerrainField || globalObj.BayTerrainField;
    const TownGenerator = opts.TownGenerator || globalObj.TownGenerator;

    if (!BayTerrainField || !TownGenerator) {
      throw new Error('Missing BayTerrainField or TownGenerator dependency.');
    }

    const bf = opts.bayField || new BayTerrainField(512, worldSizeM);
    if (!opts.bayField) {
      bf.generate(opts.archetype || 'inland_hills', seed, mtnRatio);
    }
    const rng = mulberry32(seed * 31 + 17);

    // 8-direction padded mountain/water mask check (zero mountain/lake encroachment)
    const isBayBlocked = (x, z, pad) => {
      if (x * x + z * z < 76 * 76) return false;
      const idx0 = bf._toIdx(x, z);
      if (idx0 >= 0 && (bf.waterMask[idx0] >= 1 || bf.mountainMask[idx0] === 1)) return true;
      const p = pad || 0;
      if (p > 1.5) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const idx = bf._toIdx(x + Math.cos(a) * p, z + Math.sin(a) * p);
          if (idx >= 0 && (bf.waterMask[idx] >= 1 || bf.mountainMask[idx] === 1)) return true;
        }
      }
      return false;
    };

    const approxDistToTerrainEdge = (x, z) => {
      if (isBayBlocked(x, z, 0)) return 0;
      for (let r = 15; r <= edgeTensorBandM + 20; r += 15) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          if (isBayBlocked(x + Math.cos(a) * r, z + Math.sin(a) * r, 0)) return r;
        }
      }
      return edgeTensorBandM + 35;
    };

    // Foothill Stone Quarries (<= 45m from real fractal mountain ridge, flat buildable apron!)
    const quarries = [];
    for (let tries = 0; tries < 1200 && quarries.length < 2; tries++) {
      const a = rng() * Math.PI * 2;
      const d = 175 + rng() * 320;
      const qx = Math.cos(a) * d;
      const qz = Math.sin(a) * d;
      if (isBayBlocked(qx, qz, 10)) continue;
      let nearMtn = false;
      for (let k = 0; k < 8; k++) {
        const ka = (k / 8) * Math.PI * 2;
        const idx = bf._toIdx(qx + Math.cos(ka) * 44, qz + Math.sin(ka) * 44);
        if (idx >= 0 && bf.mountainMask[idx] === 1) { nearMtn = true; break; }
      }
      if (!nearMtn) continue;
      if (quarries.some((q) => Math.hypot(q.x - qx, q.z - qz) < 220)) continue;
      quarries.push({ x: Number(qx.toFixed(1)), z: Number(qz.toFixed(1)), y: Number(qz.toFixed(1)), r: 34 });
    }
    // Fallback if a rare seed has far mountains: place foothill quarry at closest safe spot
    if (quarries.length === 0) {
      for (let d = 140; d <= 520 && quarries.length === 0; d += 25) {
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2;
          const qx = Math.cos(a) * d, qz = Math.sin(a) * d;
          if (!isBayBlocked(qx, qz, 10)) {
            quarries.push({ x: Number(qx.toFixed(1)), z: Number(qz.toFixed(1)), y: Number(qz.toFixed(1)), r: 34 });
            break;
          }
        }
      }
    }
    quarries.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));

    // Meadow Wild Berry Groves (open buildable flat land, clear of mountains/lakes/quarries)
    const berries = [];
    for (let tries = 0; tries < 800 && berries.length < 2; tries++) {
      const a = rng() * Math.PI * 2;
      const d = 115 + rng() * 215;
      const bx = Math.cos(a) * d;
      const bz = Math.sin(a) * d;
      if (isBayBlocked(bx, bz, 26)) continue;
      if (quarries.some((q) => Math.hypot(q.x - bx, q.z - bz) < 135)) continue;
      if (berries.some((b) => Math.hypot(b.x - bx, b.z - bz) < 190)) continue;
      berries.push({ x: Number(bx.toFixed(1)), z: Number(bz.toFixed(1)), y: Number(bz.toFixed(1)), r: 28 });
    }
    berries.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));

    // Prime Interactive Forestry Groves (timber zones outside central plaza, clear of mountains/lakes/quarries/berries)
    const forestryGroves = [];
    for (let tries = 0; tries < 900 && forestryGroves.length < 3; tries++) {
      const a = rng() * Math.PI * 2;
      const d = 125 + rng() * 195;
      const fx = Math.cos(a) * d;
      const fz = Math.sin(a) * d;
      if (isBayBlocked(fx, fz, 22)) continue;
      if (quarries.some((q) => Math.hypot(q.x - fx, q.z - fz) < 90)) continue;
      if (berries.some((b) => Math.hypot(b.x - fx, b.z - fz) < 85)) continue;
      if (forestryGroves.some((g) => Math.hypot(g.x - fx, g.z - fz) < 125)) continue;
      forestryGroves.push({ x: Number(fx.toFixed(1)), z: Number(fz.toFixed(1)), r: 34 });
    }
    forestryGroves.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));

    const isResourceBlocked = (x, z, margin) => {
      const m = margin || 0;
      for (let i = 0; i < quarries.length; i++) {
        if (Math.hypot(x - quarries[i].x, z - quarries[i].z) < quarries[i].r * 0.85 + m) return true;
      }
      for (let i = 0; i < berries.length; i++) {
        if (Math.hypot(x - berries[i].x, z - berries[i].z) < berries[i].r * 0.72 + m) return true;
      }
      return false;
    };

    const terrainBlocked = (x, z, margin) => {
      if (x * x + z * z < 76 * 76) return false;
      return isBayBlocked(x, z, Math.max(margin || 8, 12)) || isResourceBlocked(x, z, (margin || 8) * 0.45);
    };

    const segCrossesBay = (ax, az, bx, bz, pad) => {
      const p = pad != null ? pad : 2.5;
      const steps = Math.max(6, Math.ceil(Math.hypot(bx - ax, bz - az) / 5.0));
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        if (isBayBlocked(ax + (bx - ax) * t, az + (bz - az) * t, p)) return true;
      }
      return false;
    };

    // Run native Gemini06 TownGenerator on real fractal terrain constraints
    const town = TownGenerator.generateTown({
      seed: String(seed),
      sizePreset: opts.sizePreset || 'metropolis',
      enableMinorRoads: true,
      minorDensity: 'normal',
      terrainBlocked,
    });

    // Edge-only boundary tensor deflection (<= 85m from mountains/lakes) + strict 0 mountain/lake crossing filter
    const rawRoads = [];
    for (let idx = 0; idx < town.roads.length; idx++) {
      const r = town.roads[idx];
      let ax = r.ax, az = r.ay, bx = r.bx, bz = r.by;
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      const edgeDist = approxDistToTerrainEdge(mx, mz);

      if (edgeDist <= edgeTensorBandM && segCrossesBay(ax, az, bx, bz, 2.5)) {
        // Only roads near terrain edges get tangential boundary-tensor deflection!
        const bt = bf.sampleBoundaryTensor(ax, az);
        if (bt && bt.weight > 0.05) {
          const len = Math.hypot(bx - ax, bz - az) || 1;
          const sign = ((bx - ax) / len) * bt.tx + ((bz - az) / len) * bt.ty >= 0 ? 1 : -1;
          const nbx = ax + sign * bt.tx * len;
          const nbz = az + sign * bt.ty * len;
          if (!segCrossesBay(ax, az, nbx, nbz, 2.5)) {
            bx = nbx;
            bz = nbz;
          }
        }
      }
      if (segCrossesBay(ax, az, bx, bz, 2.5)) continue;
      if (Math.hypot(bx - ax, bz - az) < 2.2) continue;

      rawRoads.push(enrichRoadTier({
        id: `base_${idx}`,
        ax,
        az,
        bx,
        bz,
        tier: r.tier === 'major' ? 'major' : (r.tier === 'arterial' ? 'arterial' : 'minor'),
        isCountry: !!r.isCountry,
        tag: 'base',
      }));
    }

    const connectedRawRoads = bfsFilterRoads(rawRoads, 5.2, 95);
    const weldedBase = weldAndSyncRoads(connectedRawRoads, 1.35);
    const roads = weldedBase.roads;
    const graph = weldedBase.graph;

    // Spatial grid of verified welded roads for strict 100% door-to-road lot compilation
    const roadGrid = createSpatialHash(36);
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      roadGrid.insert(
        r,
        Math.min(r.ax, r.bx) - r.halfW - 2,
        Math.min(r.az, r.bz) - r.halfW - 2,
        Math.max(r.ax, r.bx) + r.halfW + 2,
        Math.max(r.az, r.bz) + r.halfW + 2
      );
    }

    // Compile all TownGenerator building quads into exact road-facing 3D lots
    const rawLots = [];
    for (let idx = 0; idx < town.buildings.length; idx++) {
      const b = town.buildings[idx];
      if (!b.poly || b.poly.length < 3) continue;
      let cx = 0, cz = 0;
      for (let k = 0; k < b.poly.length; k++) {
        cx += b.poly[k].x;
        cz += b.poly[k].y;
      }
      cx /= b.poly.length;
      cz /= b.poly.length;
      // Keep central campfire / market plaza open (r >= 15m)
      if (Math.hypot(cx, cz) < 15.0) continue;
      rawLots.push({
        id: `lot_${idx}`,
        poly: b.poly,
        cx,
        cz,
        frontTier: b.frontTier,
        zone: b.zone,
        isLandmark: !!b.isLandmark,
        growthScore: Math.hypot(cx, cz) + (rng() - 0.5) * 32,
      });
    }
    // Compile core/major lots first so street walls win priority over irregular back-corners
    rawLots.sort((a, b) => {
      const ta = a.frontTier === 'major' ? -40 : (a.frontTier === 'arterial' ? -12 : 18);
      const tb = b.frontTier === 'major' ? -40 : (b.frontTier === 'arterial' ? -12 : 18);
      return (Math.hypot(a.cx, a.cz) + ta) - (Math.hypot(b.cx, b.cz) + tb);
    });

    const isLotBlocked = (x, z, pad) => isBayBlocked(x, z, pad) || isResourceBlocked(x, z, pad * 0.5);
    const compiledLots = [];
    const lotGrid = createSpatialHash(28);
    for (let i = 0; i < rawLots.length; i++) {
      compileRoadFacingLot(rawLots[i], roadGrid, lotGrid, isLotBlocked, compiledLots, null);
    }

    assignMorphologyStages(compiledLots, rng);

    return {
      seed,
      worldSizeM,
      bayField: bf,
      quarries,
      berries,
      forestryGroves,
      roads,
      graph,
      buildings: compiledLots,
      plazaBlock: town.plazaBlock || null,
      playerBuildings: [],
      isBayBlocked,
      isResourceBlocked,
      segCrossesBay,
      edgeTensorBandM,
    };
  }

  /**
   * Build an organic medieval detour ring around a player landmark (NOT a rigid chamfered CAD box!):
   * - Flat ceremonial forecourt right in front of the landmark's +Z main gate
   * - Smooth low-frequency organic medieval curvature on flanks & rear
   * - Automatic gentle repulsion from nearby mountains/lakes via boundary tensor
   */
  function buildOrganicLandmarkRing(pb, masterplan, radialPad) {
    const pad = radialPad || 15.5;
    const hw = pb.w * 0.5 + pad;
    const hd = pb.d * 0.5 + pad;
    const c = Math.cos(pb.rot || 0);
    const s = Math.sin(pb.rot || 0);
    const phase = ((pb.cx * 0.037 + pb.cz * 0.053) % (Math.PI * 2));

    // 16 perimeter vertices around superellipse-rounded organic contour, with crisp forecourt at +Z (theta = PI/2)
    const count = 16;
    const pts = [];
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2; // 0=+X, PI/2=+Z (front gate!), PI=-X, 3PI/2=-Z (rear)
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      // Superellipse exponent p=2.7 gives medieval rounded corners instead of sharp box corners
      const p = 2.7;
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / p);
      const sz = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / p);
      // Keep ceremonial front plaza (+Z side, sa > 0.55) dignified & straight; wobble flanks/rear organically!
      const frontMask = sa > 0.45 ? clamp(1 - (sa - 0.45) / 0.45, 0, 1) : 1.0;
      const organicWobble = (Math.sin(ang * 3 + phase) * 2.4 + Math.cos(ang * 2 - phase * 0.7) * 1.8) * frontMask;
      const frontPlazaBonus = sa > 0.5 ? (sa - 0.5) * 6.0 : 0;

      const lx = sx * (hw + organicWobble);
      const lz = sz * (hd + organicWobble + frontPlazaBonus);

      let wx = pb.cx + lx * c + lz * s;
      let wz = pb.cz - lx * s + lz * c;

      // Gentle terrain edge nudge if ring approaches mountain/lake
      if (masterplan.isBayBlocked(wx, wz, 3.0)) {
        const inwardX = pb.cx - wx;
        const inwardZ = pb.cz - wz;
        const il = Math.hypot(inwardX, inwardZ) || 1;
        for (let step = 3; step <= 12; step += 3) {
          const tx = wx + (inwardX / il) * step;
          const tz = wz + (inwardZ / il) * step;
          if (!masterplan.isBayBlocked(tx, tz, 2.5) && !pointInExpandedObb(tx, tz, pb, 5.5)) {
            wx = tx;
            wz = tz;
            break;
          }
        }
      }
      pts.push({
        x: Number(wx.toFixed(2)),
        z: Number(wz.toFixed(2)),
        isFrontGate: sa > 0.65,
      });
    }
    return pts;
  }

  /**
   * Local 2D grid A* router + Chaikin organic spline smoother for connecting severed portals
   * around ONE OR MULTIPLE player landmarks + mountains/lakes!
   */
  function routeOrganicDetourPath(startX, startZ, goalX, goalZ, masterplan, playerObbs, bounds) {
    // Fast direct check first if completely unobstructed and short
    const directDist = Math.hypot(goalX - startX, goalZ - startZ);
    const segBlocked = (ax, az, bx, bz) => {
      if (masterplan.segCrossesBay(ax, az, bx, bz, 2.5)) return true;
      for (let i = 0; i < playerObbs.length; i++) {
        if (segCrossesObb(ax, az, bx, bz, playerObbs[i], 5.5)) return true;
      }
      return false;
    };

    if (directDist < 42 && !segBlocked(startX, startZ, goalX, goalZ)) {
      // Gentle medieval organic bow on direct connector (when clear)
      const mx = (startX + goalX) * 0.5;
      const mz = (startZ + goalZ) * 0.5;
      const nx = -(goalZ - startZ) / (directDist || 1);
      const nz = (goalX - startX) / (directDist || 1);
      const bow = ((Math.sin(mx * 0.08 + mz * 0.05) >= 0 ? 1 : -1) * Math.min(4.2, directDist * 0.11));
      const bx = mx + nx * bow;
      const bz = mz + nz * bow;
      if (!segBlocked(startX, startZ, bx, bz) && !segBlocked(bx, bz, goalX, goalZ)) {
        return [{ x: startX, z: startZ }, { x: bx, z: bz }, { x: goalX, z: goalZ }];
      }
      return [{ x: startX, z: startZ }, { x: goalX, z: goalZ }];
    }

    // Local A* on 6m grid inside rebake bounds
    const cell = 6.0;
    const minX = bounds.minX;
    const minZ = bounds.minZ;
    const cols = Math.min(84, Math.max(12, Math.ceil((bounds.maxX - bounds.minX) / cell)));
    const rows = Math.min(84, Math.max(12, Math.ceil((bounds.maxZ - bounds.minZ) / cell)));

    const toG = (x, z) => ({
      gx: clamp(Math.round((x - minX) / cell), 0, cols - 1),
      gz: clamp(Math.round((z - minZ) / cell), 0, rows - 1),
    });
    const toW = (gx, gz) => ({ x: minX + gx * cell, z: minZ + gz * cell });

    const sG = toG(startX, startZ);
    const eG = toG(goalX, goalZ);
    const sIdx = sG.gz * cols + sG.gx;
    const eIdx = eG.gz * cols + eG.gx;
    const total = cols * rows;

    const blocked = new Uint8Array(total);
    for (let gz = 0; gz < rows; gz++) {
      for (let gx = 0; gx < cols; gx++) {
        const idx = gz * cols + gx;
        if (idx === sIdx || idx === eIdx) continue;
        const w = toW(gx, gz);
        if (masterplan.isBayBlocked(w.x, w.z, 3.0)) {
          blocked[idx] = 1;
          continue;
        }
        for (let pi = 0; pi < playerObbs.length; pi++) {
          if (pointInExpandedObb(w.x, w.z, playerObbs[pi], 6.5)) {
            blocked[idx] = 1;
            break;
          }
        }
      }
    }

    const gScore = new Float32Array(total);
    gScore.fill(1e9);
    const fScore = new Float32Array(total);
    fScore.fill(1e9);
    const cameFrom = new Int32Array(total);
    cameFrom.fill(-1);
    const closed = new Uint8Array(total);

    gScore[sIdx] = 0;
    fScore[sIdx] = Math.hypot(eG.gx - sG.gx, eG.gz - sG.gz);
    const open = [sIdx];

    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414],
    ];

    let found = false;
    let iters = 0;
    while (open.length > 0 && iters < 2400) {
      iters++;
      let bestK = 0;
      for (let k = 1; k < open.length; k++) {
        if (fScore[open[k]] < fScore[open[bestK]]) bestK = k;
      }
      const cur = open[bestK];
      open[bestK] = open[open.length - 1];
      open.pop();

      if (cur === eIdx) { found = true; break; }
      if (closed[cur]) continue;
      closed[cur] = 1;

      const cx = cur % cols;
      const cz = (cur / cols) | 0;
      for (let di = 0; di < 8; di++) {
        const nx = cx + dirs[di][0];
        const nz = cz + dirs[di][1];
        if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
        const ni = nz * cols + nx;
        if (closed[ni] || blocked[ni]) continue;

        const wPos = toW(nx, nz);
        // Subtle organic wobble cost so paths snake naturally like medieval streets instead of rigid 45° staircases
        const organicCost = 0.08 * (Math.sin(wPos.x * 0.045) * Math.cos(wPos.z * 0.045) + 1);
        const ng = gScore[cur] + dirs[di][2] + organicCost;
        if (ng < gScore[ni]) {
          cameFrom[ni] = cur;
          gScore[ni] = ng;
          fScore[ni] = ng + Math.hypot(eG.gx - nx, eG.gz - nz);
          open.push(ni);
        }
      }
    }

    if (!found) return null;

    // Reconstruct raw path
    const rawPts = [];
    let cur = eIdx;
    while (cur !== -1 && rawPts.length < 300) {
      rawPts.push(toW(cur % cols, (cur / cols) | 0));
      if (cur === sIdx) break;
      cur = cameFrom[cur];
    }
    rawPts.reverse();
    rawPts[0] = { x: startX, z: startZ };
    rawPts[rawPts.length - 1] = { x: goalX, z: goalZ };

    // Simplify collinear runs & apply 2 passes of Chaikin corner-cutting for smooth organic curves
    let pts = [rawPts[0]];
    for (let i = 1; i < rawPts.length - 1; i += 2) pts.push(rawPts[i]);
    pts.push(rawPts[rawPts.length - 1]);

    for (let pass = 0; pass < 2; pass++) {
      if (pts.length < 3) break;
      const sm = [pts[0]];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        sm.push({ x: a.x * 0.72 + b.x * 0.28, z: a.z * 0.72 + b.z * 0.28 });
        sm.push({ x: a.x * 0.28 + b.x * 0.72, z: a.z * 0.28 + b.z * 0.72 });
      }
      sm.push(pts[pts.length - 1]);
      // Subsample to ~12m clean segments
      const clean = [sm[0]];
      for (let i = 1; i < sm.length - 1; i++) {
        const prev = clean[clean.length - 1];
        if (Math.hypot(sm[i].x - prev.x, sm[i].z - prev.z) >= 11.5) {
          clean.push(sm[i]);
        }
      }
      clean.push(sm[sm.length - 1]);
      pts = clean;
    }

    // Validate every smoothed segment
    for (let i = 0; i < pts.length - 1; i++) {
      if (segBlocked(pts[i].x, pts[i].z, pts[i + 1].x, pts[i + 1].z)) return null;
    }
    return pts;
  }

  /**
   * 2) 玩家干预局部暗线重算（支持 1..N 座大型建筑叠加！圈外 100% 冻结，圈内有机弧形绕行环道 + A* 样条断口缝合 + 100% 门向新路重排）
   * @param {Object} baseMasterplan - generateLatentMasterplan() 返回的初始暗线底盘
   * @param {Array}  playerBuildings - [{ id, typeId, name, cx, cz, w, d, rot, rebakeRadius }]
   */
  function localRebakeForPlayerBuildings(baseMasterplan, playerBuildings) {
    const pbs = (playerBuildings || []).map((pb, idx) => {
      const cz = pb.cz != null ? pb.cz : (pb.cy || 0);
      const d = pb.d != null ? pb.d : (pb.h || 24);
      const rot = pb.rot != null ? pb.rot : (pb.angle || 0);
      return Object.assign({}, pb, {
        id: pb.id || `player_landmark_${idx}`,
        cx: Number(pb.cx.toFixed(2)),
        cz: Number(cz.toFixed(2)),
        cy: Number(cz.toFixed(2)),
        w: pb.w || 28,
        d,
        h: d,
        rot,
        angle: rot,
        rebakeRadius: pb.rebakeRadius || Math.max(150, Math.hypot(pb.w || 28, d) * 3.2 + 55),
        poly: makeObbPoly(pb.cx, cz, pb.w || 28, d, rot),
      });
    });

    if (pbs.length === 0) {
      return Object.assign({}, baseMasterplan, {
        playerBuildings: [],
        keptBuildings: baseMasterplan.buildings.slice(),
        repackedBuildings: [],
        diff: {
          unchangedRoads: baseMasterplan.roads.slice(),
          removedRoads: [],
          addedRoads: [],
          retentionPct: 100,
        },
      });
    }

    const keptRoads = [];
    const portalPointsBySite = pbs.map(() => []);

    // 1. Strictly freeze everything outside rebake circles; carve only roads colliding with landmark footprints/vicinity
    for (let i = 0; i < baseMasterplan.roads.length; i++) {
      const r = baseMasterplan.roads[i];
      let hitSite = -1;
      for (let si = 0; si < pbs.length; si++) {
        const pb = pbs[si];
        const hitPad = r.tier === 'minor' ? 18 : 13;
        if (segCrossesObb(r.ax, r.az, r.bx, r.bz, pb, hitPad)) {
          hitSite = si;
          break;
        }
      }
      if (hitSite >= 0) {
        const pb = pbs[hitSite];
        const ends = [[r.ax, r.az], [r.bx, r.bz]];
        for (let ei = 0; ei < 2; ei++) {
          const px = ends[ei][0], pz = ends[ei][1];
          if (!pointInExpandedObb(px, pz, pb, 12.5) && Math.hypot(px - pb.cx, pz - pb.cz) <= pb.rebakeRadius) {
            portalPointsBySite[hitSite].push({ x: px, z: pz, tier: r.tier });
          }
        }
      } else {
        keptRoads.push(r);
      }
    }

    const addedRoads = [];
    let newId = 0;
    const addSeg = (ax, az, bx, bz, tier, tag) => {
      if (Math.hypot(bx - ax, bz - az) < 3.0) return false;
      if (baseMasterplan.segCrossesBay(ax, az, bx, bz, 2.5)) return false;
      for (let pi = 0; pi < pbs.length; pi++) {
        if (segCrossesObb(ax, az, bx, bz, pbs[pi], 4.5)) return false;
      }
      addedRoads.push(enrichRoadTier({
        id: `rebake_${newId++}`,
        ax,
        az,
        bx,
        bz,
        tier: tier || 'arterial',
        tag: tag || 'detour',
      }));
      return true;
    };

    // Compute union bounding box for A* routing across overlapping multi-landmark zones
    let uMinX = Infinity, uMaxX = -Infinity, uMinZ = Infinity, uMaxZ = -Infinity;
    for (let si = 0; si < pbs.length; si++) {
      const pb = pbs[si];
      uMinX = Math.min(uMinX, pb.cx - pb.rebakeRadius - 20);
      uMaxX = Math.max(uMaxX, pb.cx + pb.rebakeRadius + 20);
      uMinZ = Math.min(uMinZ, pb.cz - pb.rebakeRadius - 20);
      uMaxZ = Math.max(uMaxZ, pb.cz + pb.rebakeRadius + 20);
    }

    // 2. For each player landmark: organic curved detour ring + A* smoothed portal stitches + organic outer minor alleys
    for (let si = 0; si < pbs.length; si++) {
      const pb = pbs[si];
      const ringPts = buildOrganicLandmarkRing(pb, baseMasterplan, 15.5);
      const outerPts = buildOrganicLandmarkRing(pb, baseMasterplan, 49.0);

      // Ring road around landmark (wide major cobblestone in front of gate & primary bypass, narrow arterial along tight rear)
      for (let k = 0; k < ringPts.length; k++) {
        const a = ringPts[k];
        const b = ringPts[(k + 1) % ringPts.length];
        const tier = (a.isFrontGate || b.isFrontGate || k % 4 < 3) ? 'major' : 'arterial';
        addSeg(a.x, a.z, b.x, b.z, tier, 'organic_ring');
      }

      // Deduplicate severed portal endpoints and stitch via A* organic curves
      const portals = [];
      for (let pi = 0; pi < portalPointsBySite[si].length; pi++) {
        const pt = portalPointsBySite[si][pi];
        if (!portals.some((d) => Math.hypot(d.x - pt.x, d.z - pt.z) < 15)) {
          portals.push(pt);
        }
      }

      // Guarantee at least 3 radial connections to surrounding kept roads even if landmark was placed on edge/meadow
      if (portals.length < 3) {
        const nearestKept = [];
        for (let ki = 0; ki < keptRoads.length; ki++) {
          const kr = keptRoads[ki];
          const d = Math.hypot(kr.mx - pb.cx, kr.mz - pb.cz);
          if (d <= pb.rebakeRadius - 10 && d >= Math.max(pb.w, pb.d) * 0.5 + 18) {
            nearestKept.push({ x: kr.ax, z: kr.az, tier: kr.tier, d });
          }
        }
        nearestKept.sort((a, b) => a.d - b.d);
        for (let nk = 0; nk < nearestKept.length && portals.length < 4; nk++) {
          const cand = nearestKept[nk];
          if (!portals.some((p) => Math.hypot(p.x - cand.x, p.z - cand.z) < 34)) {
            portals.push(cand);
          }
        }
      }

      const localBounds = {
        minX: pb.cx - pb.rebakeRadius - 12,
        maxX: pb.cx + pb.rebakeRadius + 12,
        minZ: pb.cz - pb.rebakeRadius - 12,
        maxZ: pb.cz + pb.rebakeRadius + 12,
      };

      for (let pi = 0; pi < portals.length; pi++) {
        const pt = portals[pi];
        let bestAnchor = null;
        let bestD = Infinity;
        for (let ri = 0; ri < ringPts.length; ri++) {
          const rp = ringPts[ri];
          const d = Math.hypot(rp.x - pt.x, rp.z - pt.z);
          if (d < bestD && !baseMasterplan.isBayBlocked(rp.x, rp.z, 2.5)) {
            bestD = d;
            bestAnchor = rp;
          }
        }
        if (!bestAnchor || bestD > 115) continue;

        const pathPts = routeOrganicDetourPath(
          pt.x, pt.z, bestAnchor.x, bestAnchor.z,
          baseMasterplan, pbs, localBounds
        );
        if (pathPts && pathPts.length >= 2) {
          const stitchTier = pt.tier === 'major' ? 'major' : 'arterial';
          for (let k = 0; k < pathPts.length - 1; k++) {
            addSeg(pathPts[k].x, pathPts[k].z, pathPts[k + 1].x, pathPts[k + 1].z, stitchTier, 'astar_portal');
          }
        }
      }

      // Secondary organic arterial spokes & tertiary dirt back-lanes inside rebake circle
      for (let k = 0; k < outerPts.length; k++) {
        const ox = outerPts[k].x, oz = outerPts[k].z;
        const nx = outerPts[(k + 1) % outerPts.length].x, nz = outerPts[(k + 1) % outerPts.length].z;
        const ix = ringPts[k].x, iz = ringPts[k].z;
        if (
          Math.hypot(ox - pb.cx, oz - pb.cz) <= pb.rebakeRadius - 14 &&
          Math.hypot(nx - pb.cx, nz - pb.cz) <= pb.rebakeRadius - 14
        ) {
          if (k % 4 === 1) addSeg(ix, iz, ox, oz, 'arterial', 'organic_spoke');
          if (k % 2 === 0) addSeg(ox, oz, nx, nz, 'minor', 'organic_alley');
        }
      }

      // Stitch outer alleys cleanly to nearby kept road nodes inside rebake circle
      for (let k = 0; k < outerPts.length; k += 2) {
        const ox = outerPts[k].x, oz = outerPts[k].z;
        if (Math.hypot(ox - pb.cx, oz - pb.cz) > pb.rebakeRadius - 12) continue;
        let bestPt = null, bestD = 40;
        for (let ki = 0; ki < keptRoads.length; ki++) {
          const kr = keptRoads[ki];
          const ends = [[kr.ax, kr.az], [kr.bx, kr.bz]];
          for (let ei = 0; ei < 2; ei++) {
            const kx = ends[ei][0], kz = ends[ei][1];
            if (Math.hypot(kx - pb.cx, kz - pb.cz) > pb.rebakeRadius) continue;
            const d = Math.hypot(kx - ox, kz - oz);
            if (d > 7 && d < bestD && !segCrossesObb(ox, oz, kx, kz, pb, 6.0) && !baseMasterplan.segCrossesBay(ox, oz, kx, kz, 2.5)) {
              bestD = d;
              bestPt = [kx, kz];
            }
          }
        }
        if (bestPt) addSeg(ox, oz, bestPt[0], bestPt[1], 'minor', 'outer_stitch');
      }
    }

    // 3. Global connectivity guarantee (0 orphaned stubs) + exact welded road-node sync
    const connectedFinalRoads = bfsFilterRoads([...keptRoads, ...addedRoads], 6.0, 95);
    const weldedFinal = weldAndSyncRoads(connectedFinalRoads, 1.35);
    const finalRoads = weldedFinal.roads;
    const graph = weldedFinal.graph;
    const finalIdSet = new Set(finalRoads.map((r) => r.id));
    const unchangedRoads = baseMasterplan.roads.filter((r) => finalIdSet.has(r.id));
    const removedRoads = baseMasterplan.roads.filter((r) => !finalIdSet.has(r.id));
    const actuallyAddedRoads = finalRoads.filter((r) => r.id.startsWith('rebake_'));
    const retentionPct = baseMasterplan.roads.length
      ? Number(((unchangedRoads.length / baseMasterplan.roads.length) * 100).toFixed(1))
      : 100;

    // 4. Build spatial index of final roads, freeze all buildings outside rebake circles,
    //    and re-orient/prune kept buildings inside rebake circles whose old road was removed!
    const finalRoadGrid = createSpatialHash(36);
    for (let i = 0; i < finalRoads.length; i++) {
      const r = finalRoads[i];
      finalRoadGrid.insert(
        r,
        Math.min(r.ax, r.bx) - r.halfW - 2,
        Math.min(r.az, r.bz) - r.halfW - 2,
        Math.max(r.ax, r.bx) + r.halfW + 2,
        Math.max(r.az, r.bz) + r.halfW + 2
      );
    }

    const keptBuildings = [];
    const lotGrid = createSpatialHash(28);
    for (let i = 0; i < baseMasterplan.buildings.length; i++) {
      const b = baseMasterplan.buildings[i];
      let inAnyRebake = false;
      let conflict = false;
      for (let pi = 0; pi < pbs.length; pi++) {
        const pb = pbs[pi];
        if (Math.hypot(b.cx - pb.cx, b.cz - pb.cz) <= pb.rebakeRadius) {
          inAnyRebake = true;
        }
        if (obbOverlap(b, pb, 6.5)) {
          conflict = true;
          break;
        }
      }
      if (!conflict && inAnyRebake) {
        for (let ri = 0; ri < actuallyAddedRoads.length; ri++) {
          const nr = actuallyAddedRoads[ri];
          if (distPtToSeg(b.cx, b.cz, nr.ax, nr.az, nr.bx, nr.bz) < nr.halfW + Math.min(b.w, b.d) * 0.45 + 0.5) {
            conflict = true;
            break;
          }
          for (let k = 0; k < b.poly.length; k++) {
            if (distPtToSeg(b.poly[k][0], b.poly[k][1], nr.ax, nr.az, nr.bx, nr.bz) < nr.halfW + 0.25) {
              conflict = true;
              break;
            }
          }
          if (conflict) break;
        }
      }
      if (conflict) continue;

      let outLot = b;
      // If inside rebake zone and its original abutting road was removed OR a new closer detour road now fronts it,
      // re-orient the door cleanly to face its new nearest road!
      if (inAnyRebake) {
        const nearR = finalRoadGrid.query(b.cx - 26, b.cz - 26, b.cx + 26, b.cz + 26);
        let bestR = null, bestP = null;
        for (let j = 0; j < nearR.length; j++) {
          const r = nearR[j];
          const p = closestPointOnSeg(b.cx, b.cz, r.ax, r.az, r.bx, r.bz);
          if (!bestP || p.dist < bestP.dist) { bestP = p; bestR = r; }
        }
        if (!bestR || !bestP || bestP.dist > 26 || bestP.dist < bestR.halfW + Math.min(b.w, b.d) * 0.45) {
          continue; // Let repacker place a fresh cleanly-aligned lot here!
        }
        const vx = bestP.x - b.cx, vz = bestP.z - b.cz;
        const vl = Math.hypot(vx, vz) || 1;
        const curDot = (Math.sin(b.rot) * vx + Math.cos(b.rot) * vz) / vl;
        if (!finalIdSet.has(b.roadId) || curDot < 0.75) {
          const rdx = bestR.bx - bestR.ax, rdz = bestR.bz - bestR.az;
          const rl = Math.hypot(rdx, rdz) || 1;
          let nx = -rdz / rl, nz = rdx / rl;
          if (nx * vx + nz * vz < 0) { nx = -nx; nz = -nz; }
          const nDot = (nx * vx + nz * vz) / vl;
          const newRot = nDot >= 0.80 ? Math.atan2(nx, nz) : Math.atan2(vx, vz);
          const newPoly = makeObbPoly(b.cx, b.cz, b.w, b.d, newRot);
          let rotOk = true;
          for (let j = 0; j < nearR.length && rotOk; j++) {
            const r = nearR[j];
            for (let k = 0; k < 4; k++) {
              if (distPtToSeg(newPoly[k][0], newPoly[k][1], r.ax, r.az, r.bx, r.bz) < r.halfW + 0.1) {
                rotOk = false;
                break;
              }
            }
          }
          if (!rotOk) continue;
          outLot = Object.assign({}, b, {
            rot: Number(newRot.toFixed(4)),
            doorDirX: Number(Math.sin(newRot).toFixed(4)),
            doorDirZ: Number(Math.cos(newRot).toFixed(4)),
            doorPosX: Number((b.cx + Math.sin(newRot) * (b.d * 0.5 + 0.55)).toFixed(2)),
            doorPosZ: Number((b.cz + Math.cos(newRot) * (b.d * 0.5 + 0.55)).toFixed(2)),
            poly: newPoly,
            roadId: bestR.id,
            frontTier: bestR.tier,
          });
        }
      }

      keptBuildings.push(outLot);
      const rB = Math.hypot(outLot.w, outLot.d) * 0.5 + 1;
      lotGrid.insert(outLot, outLot.cx - rB, outLot.cz - rB, outLot.cx + rB, outLot.cz + rB);
    }

    // 5. Repack dense road-facing lots along BOTH sides of newly added detour roads (100% doors facing new roads!)

    const repackedBuildings = [];
    const allCompiled = keptBuildings.slice();
    const packRng = mulberry32(baseMasterplan.seed * 97 + pbs.length * 41 + 5);
    const isLotBlocked = (x, z, pad) => baseMasterplan.isBayBlocked(x, z, pad) || baseMasterplan.isResourceBlocked(x, z, pad * 0.5);

    for (let ri = 0; ri < actuallyAddedRoads.length; ri++) {
      const nr = actuallyAddedRoads[ri];
      const dx = nr.bx - nr.ax;
      const dz = nr.bz - nr.az;
      const len = Math.hypot(dx, dz);
      if (len < 11) continue;
      const ux = dx / len, uz = dz / len;
      const nx = -uz, nz = ux;
      const steps = Math.max(1, Math.floor(len / 11.5));

      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const px = nr.ax + dx * t;
        const pz = nr.az + dz * t;
        for (const side of [-1, 1]) {
          const bw = 8.4 + packRng() * 3.4;
          const bd = 7.4 + packRng() * 2.8;
          const cx = px + side * nx * (nr.halfW + bd * 0.5 + 0.85);
          const cz = pz + side * nz * (nr.halfW + bd * 0.5 + 0.85);
          if (!pbs.some((pb) => Math.hypot(cx - pb.cx, cz - pb.cz) <= pb.rebakeRadius - 6)) continue;

          const compiled = compileRoadFacingLot(
            {
              id: `repack_${repackedBuildings.length}_${ri}_${s}`,
              cx,
              cz,
              w: bw,
              d: bd,
              frontTier: nr.tier,
              zone: 'inner',
              repacked: true,
              growthScore: Math.hypot(cx, cz),
            },
            finalRoadGrid,
            lotGrid,
            isLotBlocked,
            allCompiled,
            pbs
          );
          if (compiled) {
            compiled.stage = nr.tier === 'minor' ? 3 : 2;
            compiled.morphOrder = allCompiled.length;
            repackedBuildings.push(compiled);
          }
        }
      }
    }

    return Object.assign({}, baseMasterplan, {
      roads: finalRoads,
      graph,
      buildings: allCompiled,
      keptBuildings,
      repackedBuildings,
      playerBuildings: pbs,
      diff: {
        unchangedRoads,
        removedRoads,
        addedRoads: actuallyAddedRoads,
        retentionPct,
      },
    });
  }

  /**
   * 3) 按演化进度 progress ∈ [0, 1] 提取当前阶段应显化的道路与宅基地（支持阶段采样与分析）
   */
  function sampleGrowthStage(plan, progress) {
    const p = clamp(progress, 0, 1);
    const bCount = Math.floor(plan.buildings.length * p);
    const activeBuildings = plan.buildings.slice(0, bCount);
    const activeRoadIds = new Set();
    let maxDist = 75;
    for (let i = 0; i < activeBuildings.length; i++) {
      const b = activeBuildings[i];
      if (b.roadId) activeRoadIds.add(b.roadId);
      if (b.dist > maxDist) maxDist = b.dist;
    }
    const activeRoadsRaw = plan.roads.filter((r) => {
      if (activeRoadIds.has(r.id)) return true;
      if (r.tier === 'major') return r.dist <= maxDist + 35;
      if (r.tier === 'arterial') return p >= 0.08 && r.dist <= maxDist + 10;
      return p >= 0.28 && r.dist <= maxDist - 8;
    });
    return {
      progress: p,
      roads: bfsFilterRoads(activeRoadsRaw, 6.0, 95),
      buildings: activeBuildings,
    };
  }

  /**
   * 4) 全量几何与门向红线审计（验证 0 穿山、0 穿湖、0 压山压水建筑、100% 门朝道路！）
   */
  function auditMasterplan(plan) {
    const bf = plan.bayField;
    let mtnRoadCross = 0;
    let lakeRoadCross = 0;
    let totalRoadLenM = 0;
    const tierCounts = { major: 0, arterial: 0, minor: 0 };

    const roadGrid = createSpatialHash(36);
    for (let i = 0; i < plan.roads.length; i++) {
      const r = plan.roads[i];
      tierCounts[r.tier] = (tierCounts[r.tier] || 0) + 1;
      totalRoadLenM += r.len || Math.hypot(r.bx - r.ax, r.bz - r.az);
      roadGrid.insert(
        r,
        Math.min(r.ax, r.bx) - r.halfW - 2,
        Math.min(r.az, r.bz) - r.halfW - 2,
        Math.max(r.ax, r.bx) + r.halfW + 2,
        Math.max(r.az, r.bz) + r.halfW + 2
      );

      let hitM = false, hitW = false;
      for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        const x = r.ax + (r.bx - r.ax) * t;
        const z = r.az + (r.bz - r.az) * t;
        if (x * x + z * z < 76 * 76) continue;
        const idx = bf._toIdx(x, z);
        if (idx >= 0) {
          if (bf.mountainMask[idx] === 1) hitM = true;
          if (bf.waterMask[idx] >= 1) hitW = true;
        }
      }
      if (hitM) mtnRoadCross++;
      if (hitW) lakeRoadCross++;
    }

    let mtnLakeBldgs = 0;
    let roadOverlapBldgs = 0;
    let doorFacingOk = 0;
    let doorAngleSumDeg = 0;
    const stageCounts = { s1: 0, s2: 0, s3: 0 };

    for (let i = 0; i < plan.buildings.length; i++) {
      const b = plan.buildings[i];
      if (b.stage === 1) stageCounts.s1++;
      else if (b.stage === 2) stageCounts.s2++;
      else stageCounts.s3++;

      const idx = bf._toIdx(b.cx, b.cz);
      if (idx >= 0 && b.cx * b.cx + b.cz * b.cz >= 76 * 76) {
        if (bf.mountainMask[idx] === 1 || bf.waterMask[idx] >= 1) mtnLakeBldgs++;
      }

      const near = roadGrid.query(b.cx - 32, b.cz - 32, b.cx + 32, b.cz + 32);
      let bestP = null;
      let overlap = false;
      for (let j = 0; j < near.length; j++) {
        const r = near[j];
        const p = closestPointOnSeg(b.cx, b.cz, r.ax, r.az, r.bx, r.bz);
        if (!bestP || p.dist < bestP.dist) bestP = p;
        if (p.dist < r.halfW + 0.5) overlap = true;
      }
      if (overlap) roadOverlapBldgs++;

      if (bestP) {
        const vx = bestP.x - b.cx;
        const vz = bestP.z - b.cz;
        const vl = Math.hypot(vx, vz) || 1;
        const dot = clamp((Math.sin(b.rot) * vx + Math.cos(b.rot) * vz) / vl, -1, 1);
        const deg = Math.acos(dot) * (180 / Math.PI);
        doorAngleSumDeg += deg;
        if (dot >= 0.70) doorFacingOk++;
      }
    }

    const totalB = plan.buildings.length || 1;
    return {
      seed: plan.seed,
      roadCount: plan.roads.length,
      totalRoadKm: Number((totalRoadLenM / 1000).toFixed(2)),
      tierCounts,
      buildingCount: plan.buildings.length,
      stageCounts,
      mountainRoadCrossings: mtnRoadCross,
      lakeRoadCrossings: lakeRoadCross,
      mountainLakeBuildings: mtnLakeBldgs,
      roadOverlapBuildings: roadOverlapBldgs,
      doorFacingOkCount: doorFacingOk,
      doorFacingTotal: plan.buildings.length,
      doorFacingPct: Number(((doorFacingOk / totalB) * 100).toFixed(2)),
      meanDoorAngleErrDeg: Number((doorAngleSumDeg / totalB).toFixed(2)),
      minorStoneViolations: plan.roads.filter((r) => r.tier === 'minor' && r.isStonePaved).length,
    };
  }

  return {
    MEDIEVAL_ROAD_TIERS,
    makeObbPoly,
    pointInExpandedObb,
    segCrossesObb,
    obbOverlap,
    closestPointOnSeg,
    distPtToSeg,
    bfsFilterRoads,
    buildWeldedRoadGraph,
    generateLatentMasterplan,
    localRebakeForPlayerBuildings,
    sampleGrowthStage,
    auditMasterplan,
  };
});
