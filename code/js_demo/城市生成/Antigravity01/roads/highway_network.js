/**
 * @file roads/highway_network.js
 * @description v5.0 真实交通需求与综合代价场驱动的高速公路与立交拓扑引擎（HighwayNetwork）。
 * 核心机制：
 * - 零写死模板、零美术随机预设、零完美圆环假曲率；
 * - 完全从当前城市真实生长出的主城核、真实副中心、高密度建成区聚类与已激活卫星镇提取 O-D 交通需求；
 * - 基于真实建成区道路密度构建 2D 拆迁/建设代价场 + 已有高速共线复用折扣 + 8向转弯惩罚 A* 寻路，
 *   自然决定某条走廊是“贴边绕行避让核心”还是“高架/下穿硬穿城区”，并在真实需求节点之间自然拐弯、共线汇入与分叉；
 * - 逐段自动分级为 地面高速(surface) / 城市高架(elevated) / 下穿隧道(tunnel)；
 * - 严格区分高速-高速系统枢纽立交（3向定向/喇叭 JCT、4向全互通 JCT）与高速-城市主干道出入口互通（菱形 IC 匝道）。
 * @version 5.0.0
 */
(function () {
  const DEFAULT_HW_PARAMS = {
    coreDemolitionCost: 2.6,     // 主城高密区拆迁/穿城阻力（越高越倾向绕行，越低越敢高架/隧道硬穿）
    corridorReuseDiscount: 0.24, // 已有高速共线复用成本系数（越低越倾向并入已有高速共线再分叉形成3/4向立交）
    maxCorridors: 13,             // 最大动态高速走廊数量
    bypassReliefWeight: 1.45,    // 跨城过境绕行分流权重（驱动非完美切线/外绕线涌现）
    icMinSpacing: 850,           // 城市出入口 IC 最小间距（米）
    turnRadiusSmooth: 300,       // 拐弯局部圆角半径（米，保留真实折线拐弯感，绝不画假圆环）
    viaductDensityTh: 0.24,      // 升级为城市高架的街区密度门槛
    tunnelDensityTh: 0.72,       // 转为下穿隧道的极高密度门槛
    ringDetourThreshold: 2.2,    // 主城环线合龙绕行比阈值（实际高速绕行/直线 >= 该值时自动补齐缺口）
  };

  function lerp(a, b, t) { return a + (b - a) * t; }

  function cubicBezier3(p0, p1, p2, p3, steps) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      const uu = u * u, tt = t * t;
      pts.push({
        x: uu * u * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + tt * t * p3.x,
        y: uu * u * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + tt * t * p3.y,
        z: uu * u * (p0.z || 0) + 3 * uu * t * (p1.z || 0) + 3 * u * tt * (p2.z || 0) + tt * t * (p3.z || 0),
      });
    }
    return pts;
  }

  function distToSeg(px, py, a, b) {
    const vx = b.x - a.x, vy = b.y - a.y;
    const l2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((px - a.x) * vx + (py - a.y) * vy) / l2));
    const x = a.x + t * vx, y = a.y + t * vy;
    return { dist: Math.hypot(px - x, py - y), x, y, t, angle: Math.atan2(vy, vx) };
  }

  function segIntersect(a, b, c, d) {
    const dx1 = b.x - a.x, dy1 = b.y - a.y;
    const dx2 = d.x - c.x, dy2 = d.y - c.y;
    const denom = dx1 * dy2 - dy1 * dx2;
    if (Math.abs(denom) < 1e-6) return null;
    const t = ((c.x - a.x) * dy2 - (c.y - a.y) * dx2) / denom;
    const u = ((c.x - a.x) * dy1 - (c.y - a.y) * dx1) / denom;
    if (t > 0.015 && t < 0.985 && u > 0.015 && u < 0.985) {
      return { x: a.x + t * dx1, y: a.y + t * dy1, t, u };
    }
    return null;
  }

  function pointInPoly(px, py, verts) {
    if (!verts || verts.length < 3) return false;
    let inside = false;
    for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
      const xi = verts[i].x, yi = verts[i].y;
      const xj = verts[j].x, yj = verts[j].y;
      if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi)) inside = !inside;
    }
    return inside;
  }

  function distToPolyEdges(px, py, verts) {
    if (!verts || verts.length < 3) return 1e9;
    let best = 1e9;
    for (let i = 0; i < verts.length; i++) {
      const d = distToSeg(px, py, verts[i], verts[(i + 1) % verts.length]).dist;
      if (d < best) best = d;
    }
    return best;
  }

  function douglasPeucker(pts, eps) {
    if (pts.length <= 2) return pts.slice();
    let maxD = 0, idx = 0;
    const a = pts[0], b = pts[pts.length - 1];
    for (let i = 1; i < pts.length - 1; i++) {
      const d = distToSeg(pts[i].x, pts[i].y, a, b).dist;
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > eps) {
      const left = douglasPeucker(pts.slice(0, idx + 1), eps);
      const right = douglasPeucker(pts.slice(idx), eps);
      return left.slice(0, -1).concat(right);
    }
    return [a, b];
  }

  /**
   * 工程化拐角局部倒圆（保留真实直段与自然拐点，拒绝假圆环完美曲率）。
   */
  /**
   * 公路工程平曲线平滑器（v6.1）：
   * 1. 先剔除导致 90° 肘弯的过短中间碎段；
   * 2. 迭代松弛任何内角 < 120° 的锐角折返/急弯（绝不允许图二发卡弯和图六硬直角！）；
   * 3. 最后按工程最小曲线半径 R >= 260m 做大半径切线圆角过渡。
   */
  function filletPolyline(pts, radius) {
    if (!pts || pts.length <= 2) return pts ? pts.slice() : [];
    // Step 1: 合并过近中间控制点，避免短臂压扁圆角半径
    let ctrl = [{ x: pts[0].x, y: pts[0].y }];
    for (let i = 1; i < pts.length - 1; i++) {
      const prev = ctrl[ctrl.length - 1];
      if (Math.hypot(pts[i].x - prev.x, pts[i].y - prev.y) >= 240) {
        ctrl.push({ x: pts[i].x, y: pts[i].y });
      }
    }
    const last = pts[pts.length - 1];
    if (ctrl.length > 1 && Math.hypot(last.x - ctrl[ctrl.length - 1].x, last.y - ctrl[ctrl.length - 1].y) < 180) {
      ctrl[ctrl.length - 1] = { x: last.x, y: last.y };
    } else {
      ctrl.push({ x: last.x, y: last.y });
    }
    if (ctrl.length <= 2) return ctrl;

    // Step 2: 迭代松弛锐角折返与生硬直角（固定两端点，将夹角 < 122° 的顶点向弦中点拉平）
    for (let iter = 0; iter < 6; iter++) {
      let relaxed = false;
      for (let i = 1; i < ctrl.length - 1; i++) {
        const a = ctrl[i - 1], b = ctrl[i], c = ctrl[i + 1];
        const v1x = a.x - b.x, v1y = a.y - b.y;
        const v2x = c.x - b.x, v2y = c.y - b.y;
        const l1 = Math.hypot(v1x, v1y) || 1, l2 = Math.hypot(v2x, v2y) || 1;
        const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
        const angDeg = Math.acos(dot) * (180 / Math.PI);
        if (angDeg < 122) {
          const pull = angDeg < 85 ? 0.52 : 0.34;
          const mx = (a.x + c.x) * 0.5, my = (a.y + c.y) * 0.5;
          ctrl[i] = { x: b.x + (mx - b.x) * pull, y: b.y + (my - b.y) * pull };
          relaxed = true;
        }
      }
      if (!relaxed) break;
    }

    // Step 3: 工程化大半径二次切线圆角过渡
    const effR = Math.max(240, radius || 320);
    const out = [{ x: ctrl[0].x, y: ctrl[0].y }];
    for (let i = 1; i < ctrl.length - 1; i++) {
      const prev = ctrl[i - 1], curr = ctrl[i], next = ctrl[i + 1];
      const v1x = prev.x - curr.x, v1y = prev.y - curr.y;
      const v2x = next.x - curr.x, v2y = next.y - curr.y;
      const l1 = Math.hypot(v1x, v1y) || 1;
      const l2 = Math.hypot(v2x, v2y) || 1;
      const u1x = v1x / l1, u1y = v1y / l1;
      const u2x = v2x / l2, u2y = v2y / l2;
      const dot = Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y));
      if (dot < -0.97) {
        out.push({ x: curr.x, y: curr.y });
        continue;
      }
      const cut = Math.min(effR, l1 * 0.44, l2 * 0.44);
      const pA = { x: curr.x + u1x * cut, y: curr.y + u1y * cut };
      const pB = { x: curr.x + u2x * cut, y: curr.y + u2y * cut };
      const steps = 8;
      for (let st = 0; st <= steps; st++) {
        const t = st / steps, u = 1 - t;
        out.push({
          x: u * u * pA.x + 2 * u * t * curr.x + t * t * pB.x,
          y: u * u * pA.y + 2 * u * t * curr.y + t * t * pB.y,
        });
      }
    }
    out.push({ x: ctrl[ctrl.length - 1].x, y: ctrl[ctrl.length - 1].y });
    return out;
  }

  function resamplePolyline(pts, stepDist = 110) {
    if (!pts || pts.length < 2) return pts || [];
    const out = [{ x: pts[0].x, y: pts[0].y, z: 0, elev: 'surface' }];
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (segLen < 1) continue;
      let d = stepDist - acc;
      while (d <= segLen) {
        const t = d / segLen;
        out.push({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: 0, elev: 'surface' });
        d += stepDist;
      }
      acc = segLen - (d - stepDist);
    }
    const last = pts[pts.length - 1];
    const tail = out[out.length - 1];
    if (Math.hypot(last.x - tail.x, last.y - tail.y) > 25) {
      out.push({ x: last.x, y: last.y, z: 0, elev: 'surface' });
    }
    return out;
  }

  class MinHeap {
    constructor() { this.a = []; }
    push(item) {
      const a = this.a;
      a.push(item);
      let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (a[p].f <= a[i].f) break;
        const t = a[p]; a[p] = a[i]; a[i] = t;
        i = p;
      }
    }
    pop() {
      const a = this.a;
      if (!a.length) return null;
      const top = a[0];
      const last = a.pop();
      if (a.length) {
        a[0] = last;
        let i = 0;
        while (true) {
          let l = i * 2 + 1, r = l + 1, s = i;
          if (l < a.length && a[l].f < a[s].f) s = l;
          if (r < a.length && a[r].f < a[s].f) s = r;
          if (s === i) break;
          const t = a[i]; a[i] = a[s]; a[s] = t;
          i = s;
        }
      }
      return top;
    }
    get size() { return this.a.length; }
  }

  class HighwayNetwork {
    constructor() {
      this.nodes = [];         // 高速拓扑节点（含 JCT 3向/4向/多向立交）
      this.edges = [];         // 已落地永久锁定高速边（locked=true，绝不抖动变形！）
      this.edgesVersion = 0;   // v9.12 空间哈希版本号：仅边拓扑变化时递增
      this.plannedCorridors = []; // 高速预先建设蓝图队列（蓝图阶段可改道/避禁建区，落地即锁定）
      this.serviceICs = [];    // 城市出入口互通 IC（高速 × major 主干道匝道）
      this.collectorRings = [];
      this.demandNodes = [];
      this.odFlows = [];
      this._builtPairKeys = new Set();
      this._corridorSeq = 0;
      this.hwParams = Object.assign({}, DEFAULT_HW_PARAMS);
      this.demandStats = {
        totalKm: 0,
        corridorsBuilt: 0,
        jct3Way: 0,
        jct4Way: 0,
        serviceICs: 0,
        elevatedPct: 0,
        tunnelPct: 0,
      };
    }

    clear() {
      this.nodes = [];
      this.edges = [];
      this.edgesVersion = (this.edgesVersion || 0) + 1;
      this.plannedCorridors = [];
      this.serviceICs = [];
      this.collectorRings = [];
      this.demandNodes = [];
      this.odFlows = [];
      this._builtPairKeys.clear();
      this._corridorSeq = 0;
      this.demandStats = {
        totalKm: 0, corridorsBuilt: 0, jct3Way: 0, jct4Way: 0, serviceICs: 0, elevatedPct: 0, tunnelPct: 0,
      };
    }

    /**
     * 兼容旧接口（v5 中不再在 t=0 预烘焙写死高速，仅清空等待真实交通演进）。
     */
    synthesizeFromDemand() {
      this.clear();
    }

    addNode(id, x, y, role = 'junction') {
      for (const n of this.nodes) {
        if (Math.hypot(n.x - x, n.y - y) < 165) return n;
      }
      const node = {
        id: id || `hn_${this.nodes.length}`,
        x, y, role,
        degree: 0,
        isInterchange: false,
        jctType: 'none', // '3way' | '4way' | 'multi'
        arms: [],
        ramps: [],
        exclusionRadius: 0,
      };
      this.nodes.push(node);
      return node;
    }

    /**
     * 将规划好的高速走廊加入蓝图队列（蓝图阶段可被禁建区打断重算，落地后永久锁定）。
     */
    /**
     * v6.4 真正 C¹ 连续三次 Hermite 向量样条生成器（起止向量 + 平滑延伸 + 平滑曲线）：
     * 1. 从代价场 A* 路径中抽取间距 >= 680m 的宏观避障控制点（彻底抛弃 220m 网格锯齿）；
     * 2. 为每个控制点显式计算连续切线向量：
     *    - 起点/终点若接驳已有高速，直接读取已有高速切线并计算 38°~62° 优雅定向汇入/分出向量；
     *    - 中间点采用 Catmull-Rom 弦向切线 T_i = normalize(P_{i+1} - P_{i-1})；
     * 3. 逐跨用三次 Hermite 曲线 H(t) 采样，从数学上保证 C¹ 连续，彻底消灭图一中的 75° 硬折角与发卡弯！
     */
    _shapeBlueprintWithTangents(rawPts, params) {
      if (!rawPts || rawPts.length < 2) return rawPts || [];

      // Step 1: 从原始 A* 路径抽取宏观控制点（相邻控制点间距 >= 680m，滤除所有 220m 网格阶梯！）
      const simp = douglasPeucker(rawPts, 210);
      const ctrl = [{ x: simp[0].x, y: simp[0].y }];
      const minCtrlGap = Math.max(520, (params.turnRadiusSmooth || 320) * 1.9);
      for (let i = 1; i < simp.length - 1; i++) {
        const prev = ctrl[ctrl.length - 1];
        const distPrev = Math.hypot(simp[i].x - prev.x, simp[i].y - prev.y);
        const distEnd = Math.hypot(simp[simp.length - 1].x - simp[i].x, simp[simp.length - 1].y - simp[i].y);
        if (distPrev >= minCtrlGap && distEnd >= minCtrlGap * 0.75) {
          ctrl.push({ x: simp[i].x, y: simp[i].y });
        }
      }
      ctrl.push({ x: simp[simp.length - 1].x, y: simp[simp.length - 1].y });

      // 若控制点之间仍有夹角 < 115° 的急转（极少见），先将控制点微调松弛，防止 Hermite 过冲打结
      for (let it = 0; it < 4; it++) {
        for (let i = 1; i < ctrl.length - 1; i++) {
          const a = ctrl[i - 1], b = ctrl[i], c = ctrl[i + 1];
          const v1x = a.x - b.x, v1y = a.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
          const l1 = Math.hypot(v1x, v1y) || 1, l2 = Math.hypot(v2x, v2y) || 1;
          const deg = Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)))) * 180 / Math.PI;
          if (deg < 115) {
            ctrl[i] = { x: b.x * 0.6 + (a.x + c.x) * 0.2, y: b.y * 0.6 + (a.y + c.y) * 0.2 };
          }
        }
      }

      // Step 2: 区分【道路与道路 2度末端顺接（必须 0° 共线延伸！）】与【道路接入已有高速中段（38°~62° Y形定向分叉）】
      const degMap = new Map();
      for (const e of this.edges) {
        degMap.set(e.fromId, (degMap.get(e.fromId) || 0) + 1);
        degMap.set(e.toId, (degMap.get(e.toId) || 0) + 1);
      }

      const findConnectionInfo = (pt) => {
        // 优先检测是否接在某条已有高速的 1 度开放末端（2度顺接延长，禁止产生图四钝角！）
        for (const e of this.edges) {
          if (!e.pts || e.pts.length < 2) continue;
          const p0 = e.pts[0], p1 = e.pts[1];
          const pn = e.pts[e.pts.length - 1], pn1 = e.pts[e.pts.length - 2];
          if ((degMap.get(e.fromId) || 0) === 1 && Math.hypot(pt.x - p0.x, pt.y - p0.y) < 190) {
            // 从已有高速起点向外延伸的方向向量 = p0 - p1
            return { kind: 'collinear_end', angle: Math.atan2(p0.y - p1.y, p0.x - p1.x) };
          }
          if ((degMap.get(e.toId) || 0) === 1 && Math.hypot(pt.x - pn.x, pt.y - pn.y) < 190) {
            // 从已有高速终点向外延伸的方向向量 = pn - pn1
            return { kind: 'collinear_end', angle: Math.atan2(pn.y - pn1.y, pn.x - pn1.x) };
          }
        }
        // 否则检测是否接在已有高速中段（形成 3向 Y/喇叭立交）
        let bestD = 180, bestAng = null;
        for (const e of this.edges) {
          for (let k = 0; k < e.pts.length - 1; k++) {
            const r = distToSeg(pt.x, pt.y, e.pts[k], e.pts[k + 1]);
            if (r.dist < bestD) { bestD = r.dist; bestAng = r.angle; }
          }
        }
        return bestAng !== null ? { kind: 'mid_branch', angle: bestAng } : null;
      };

      const computeEndTangent = (endPt, neighborPt, isStart) => {
        const vx = isStart ? (neighborPt.x - endPt.x) : (endPt.x - neighborPt.x);
        const vy = isStart ? (neighborPt.y - endPt.y) : (endPt.y - neighborPt.y);
        const vLen = Math.hypot(vx, vy) || 1;
        const chordAng = Math.atan2(vy, vx);
        const info = findConnectionInfo(endPt);
        if (!info) return { x: vx / vLen, y: vy / vLen };

        if (info.kind === 'collinear_end') {
          // 2 度道路顺接：起点顺着旧路向外延伸方向 (info.angle)，终点顺着旧路向内汇入方向 (info.angle + PI) —— 严格 0° 共线平滑衔接！
          const colAng = isStart ? info.angle : (info.angle + Math.PI);
          // 若弦向与共线方向夹角在 100° 以内，严格共线延出；否则混合平滑弯出避免打结
          const diff = Math.abs(Math.atan2(Math.sin(chordAng - colAng), Math.cos(chordAng - colAng)));
          // 即使目标方向偏折较大，也保持与旧路末端共线平滑延出（绝不回退成图四尖锐 V 形钩！）
          const useAng = diff < 2.25 ? colAng : (colAng + (Math.atan2(Math.sin(chordAng - colAng), Math.cos(chordAng - colAng)) >= 0 ? 0.55 : -0.55));
          return { x: Math.cos(useAng), y: Math.sin(useAng) };
        }

        // 中段接入（3向立交）：保持优雅 38°~65° 定向切线汇入
        const hwAng = info.angle;
        const d1 = Math.atan2(Math.sin(chordAng - hwAng), Math.cos(chordAng - hwAng));
        const d2 = Math.atan2(Math.sin(chordAng - (hwAng + Math.PI)), Math.cos(chordAng - (hwAng + Math.PI)));
        const baseT = Math.abs(d1) <= Math.abs(d2) ? hwAng : (hwAng + Math.PI);
        const rel = Math.atan2(Math.sin(chordAng - baseT), Math.cos(chordAng - baseT));
        const sign = rel >= 0 ? 1 : -1;
        const clampedRel = sign * Math.max(0.62, Math.min(1.15, Math.abs(rel)));
        const finalAng = baseT + clampedRel;
        return { x: Math.cos(finalAng), y: Math.sin(finalAng) };
      };

      const M = ctrl.length;
      const tangents = new Array(M);
      tangents[0] = computeEndTangent(ctrl[0], ctrl[1], true);
      tangents[M - 1] = computeEndTangent(ctrl[M - 1], ctrl[M - 2], false);
      for (let i = 1; i < M - 1; i++) {
        const dx = ctrl[i + 1].x - ctrl[i - 1].x;
        const dy = ctrl[i + 1].y - ctrl[i - 1].y;
        const l = Math.hypot(dx, dy) || 1;
        tangents[i] = { x: dx / l, y: dy / l };
      }

      // Step 3: 逐跨三次 Hermite C¹ 连续曲线精确采样
      const sampled = [];
      for (let i = 0; i < M - 1; i++) {
        const p0 = ctrl[i], p1 = ctrl[i + 1];
        const t0 = tangents[i], t1 = tangents[i + 1];
        const spanLen = Math.hypot(p1.x - p0.x, p1.y - p0.y);
        const scale = Math.min(spanLen * 0.44, 680);
        const m0x = t0.x * scale, m0y = t0.y * scale;
        const m1x = t1.x * scale, m1y = t1.y * scale;
        const steps = Math.max(6, Math.ceil(spanLen / 95));
        for (let st = (i === 0 ? 0 : 1); st <= steps; st++) {
          const t = st / steps;
          const t2 = t * t, t3 = t2 * t;
          const h00 = 2 * t3 - 3 * t2 + 1;
          const h10 = t3 - 2 * t2 + t;
          const h01 = -2 * t3 + 3 * t2;
          const h11 = t3 - t2;
          sampled.push({
            x: h00 * p0.x + h10 * m0x + h01 * p1.x + h11 * m1x,
            y: h00 * p0.y + h10 * m0y + h01 * p1.y + h11 * m1y,
            z: 0,
            elev: 'surface',
          });
        }
      }
      return sampled;
    }

    enqueueBlueprint(id, pts, kind = 'emergent', meta = {}) {
      if (!pts || pts.length < 2) return null;
      const shaped = this._shapeBlueprintWithTangents(pts, this.hwParams);
      const copy = shaped.map((p) => ({ x: p.x, y: p.y, z: p.z || 0, elev: p.elev || 'surface' }));
      const bp = {
        id, kind,
        purpose: meta.purpose || '规划高速走廊',
        flow: meta.flow || 900,
        pts: copy,
        builtIdx: 0, // 已落地推进到的点索引（逐月从起点向终点延伸建设）
        state: 'planned', // 'planned' | 'building' | 'completed'
        committedEdgeId: null,
      };
      this.plannedCorridors.push(bp);
      return bp;
    }

    /**
     * 玩家划禁建区后，仅重算/取消尚未落地的【高速蓝图】，已落地高速纹丝不动！
     */
    onPlayerZoneChanged(sim) {
      if (!sim || !sim.field) return 0;
      let cancelled = 0;
      const remain = [];
      for (const bp of this.plannedCorridors) {
        if (bp.state === 'completed') continue;
        // 检查尚未落地的蓝图段是否穿过禁建区
        let hitZone = false;
        for (let i = Math.max(0, bp.builtIdx); i < bp.pts.length; i++) {
          if (sim.field.inPlayerZone(bp.pts[i].x, bp.pts[i].y, 35)) { hitZone = true; break; }
        }
        if (hitZone) {
          cancelled++;
          // 若完全未动工，直接撤回蓝图等待下轮避让重算；若已动工一半，截断未建蓝图段并保留已落地部分
          continue;
        }
        remain.push(bp);
      }
      this.plannedCorridors = remain;
      return cancelled;
    }

    /**
     * 逐月推进高速蓝图落地施工（每次推进约 45% 长度，剩余前端继续以蓝图虚线延伸预览；
     * 一旦全部落地即永久锁定为 locked=true 的已建高速边，绝不再抖动或移动！）。
     */
    /**
     * v8.0 核打击/拆除摧毁落入 pred(x,y) 区域的高速公路、高架、立交与未建高速蓝图，
     * 并拆掉紧邻受损区的外侧短段以留出绕坑圆弧空间，返回幸存断口配对供灾后尝试绕坑改线！
     */
    destroyHighwaysInArea(sim, pred, blastCenter = null, retreatR = 0) {
      const hitPt = (p) => pred(p.x, p.y) || (blastCenter && retreatR > 0 && Math.hypot(p.x - blastCenter.x, p.y - blastCenter.y) <= retreatR);
      let removedEdges = 0;
      const survivors = [];
      const stubs = [];

      for (const e of this.edges) {
        const damaged = (e.pts || []).some(hitPt);
        if (!damaged) {
          survivors.push(e);
        } else {
          removedEdges++;
          // 记录该受损边位于安全区外侧的完好端点，作为后续平滑绕坑改线的起终点！
          const p0 = e.pts[0], p1 = e.pts[e.pts.length - 1];
          if (!hitPt(p0)) stubs.push({ x: p0.x, y: p0.y });
          if (!hitPt(p1)) stubs.push({ x: p1.x, y: p1.y });
        }
      }
      this.edges = survivors;

      // 同步销毁进入灾区的未建高速蓝图
      this.plannedCorridors = (this.plannedCorridors || []).filter((bp) => !(bp.pts || []).some(hitPt));

      // 去重幸存断口并配对最远两端作为绕坑改线目标
      const uniqStubs = [];
      for (const st of stubs) {
        if (!uniqStubs.some((o) => Math.hypot(o.x - st.x, o.y - st.y) < 180)) uniqStubs.push(st);
      }
      const severedPairs = [];
      if (uniqStubs.length >= 2) {
        // 挑出距离最远的一对主断口尝试绕坑重连（最多 2 对避免爆炸）
        const used = new Set();
        for (let pass = 0; pass < 2; pass++) {
          let bestD = 0, bi = -1, bj = -1;
          for (let i = 0; i < uniqStubs.length; i++) {
            if (used.has(i)) continue;
            for (let j = i + 1; j < uniqStubs.length; j++) {
              if (used.has(j)) continue;
              const d = Math.hypot(uniqStubs[i].x - uniqStubs[j].x, uniqStubs[i].y - uniqStubs[j].y);
              if (d > bestD && d > 380) { bestD = d; bi = i; bj = j; }
            }
          }
          if (bi >= 0 && bj >= 0) {
            used.add(bi); used.add(bj);
            severedPairs.push({ a: uniqStubs[bi], b: uniqStubs[bj] });
          }
        }
      }

      if (removedEdges > 0) {
        this.edgesVersion = (this.edgesVersion || 0) + 1;
        // 清理已孤立的高速节点并重算立交/IC拓扑
        const activeNodeIds = new Set();
        for (const e of this.edges) { activeNodeIds.add(e.fromId); activeNodeIds.add(e.toId); }
        this.nodes = this.nodes.filter((n) => activeNodeIds.has(n.id));
        this.buildTopology(sim, this.hwParams);
      }
      return { removedEdges, severedPairs };
    }

    /**
     * v8.0 尝试为被炸毁的高速断口 (ptA -> ptB) 寻找避开所有核弹坑的平滑绕行方案：
     * - 若存在平滑可行路径：作为新高速蓝图加入 plannedCorridors，随后按预算一节一节重建；
     * - 若无可行方案（如玩家把高速周围炸成一圈弹坑）或绕行比 > 3.2x：果断放弃重建！
     */
    tryRerouteSeveredHighway(sim, ptA, ptB) {
      const params = this.hwParams || DEFAULT_HW_PARAMS;
      const grid = this._buildCostGrid(sim, params);
      const directD = Math.hypot(ptB.x - ptA.x, ptB.y - ptA.y);
      if (directD < 250) return { ok: false, reason: '断口过近无需改线' };
      const routed = this._routeCorridorAStar(ptA, ptB, grid, params);
      if (!routed || routed.length < 2) return { ok: false, reason: '核弹坑封死全部路径，放弃重建' };

      let routeLen = 0;
      for (let i = 0; i < routed.length - 1; i++) {
        routeLen += Math.hypot(routed[i + 1].x - routed[i].x, routed[i + 1].y - routed[i].y);
      }
      if (routeLen > directD * 3.2) return { ok: false, reason: '绕行代价过高(>3.2x)，放弃重建' };

      const smoothR = Math.max(240, params.turnRadiusSmooth || 300);
      const smPts = resamplePolyline(filletPolyline(douglasPeucker(routed, 160), smoothR), 95);
      smPts[0].x = ptA.x; smPts[0].y = ptA.y;
      smPts[smPts.length - 1].x = ptB.x; smPts[smPts.length - 1].y = ptB.y;

      // 最终安全核查：平滑后若仍侵入任意核弹坑/湖泊，宁可放弃也绝不穿坑！
      if (sim && sim.field && sim.field.terrain) {
        for (const p of smPts) {
          if (sim.field.terrain.isRoadBlocked(p.x, p.y, 12)) {
            return { ok: false, reason: '绕行弧线无法避开弹坑群，放弃重建' };
          }
        }
      }
      this._classifyElevation(smPts, grid, params);
      this._corridorSeq++;
      this.plannedCorridors.push({
        id: `hw_reroute_${this._corridorSeq}`,
        kind: 'reroute',
        purpose: '灾后绕坑改线',
        flow: 0.9,
        pts: smPts,
        builtIdx: 0,
        state: 'planned',
      });
      return { ok: true, lengthM: Math.round(routeLen) };
    }

    advanceBlueprints(sim, stepFraction = 0.52) {
      let changed = false;
      const completedIds = new Set();
      for (const bp of this.plannedCorridors) {
        if (bp.state === 'completed') continue;
        const totalPts = bp.pts.length;
        const prevIdx = bp.builtIdx;
        const inc = Math.max(2, Math.ceil((totalPts - 1) * stepFraction));
        bp.builtIdx = Math.min(totalPts - 1, bp.builtIdx + inc);
        bp.state = bp.builtIdx >= totalPts - 1 ? 'completed' : 'building';
        if (bp.state === 'completed') completedIds.add(bp.id);

        // 将本次新落地的区段 [prevIdx .. bp.builtIdx] 永久固化为锁定高速边（带施工蓝图ID，严禁施工中途被剪枝误删！）
        if (bp.builtIdx > prevIdx) {
          const chunk = bp.pts.slice(prevIdx, bp.builtIdx + 1);
          if (sim) this._classifyElevation(chunk, this._buildCostGrid(sim, this.hwParams), this.hwParams);
          const edge = this.addPolylineCorridor(`${bp.id}_s${prevIdx}`, chunk, bp.kind, {
            purpose: bp.purpose, flow: bp.flow, birthT: 0, locked: true,
            inProgressBpId: bp.state === 'completed' ? null : bp.id,
          });
          if (edge) changed = true;
        }
      }
      if (completedIds.size > 0) {
        for (const e of this.edges) {
          if (e.inProgressBpId && completedIds.has(e.inProgressBpId)) e.inProgressBpId = null;
        }
      }
      this.plannedCorridors = this.plannedCorridors.filter((b) => b.state !== 'completed');
      if (changed) {
        // v9.2 关键修复：尚有高速在逐节施工中时，跳过 _pruneMicroCrossingStubs，彻底杜绝已建首节因 <340m 被误删回退！
        this.buildTopology(sim, this.hwParams, { activeBuilding: this.plannedCorridors.length > 0 });
      }
      return changed;
    }

    addPolylineCorridor(id, pts, kind = 'emergent', meta = {}) {
      if (!pts || pts.length < 2) return null;
      const nA = this.addNode(`${id}_a`, pts[0].x, pts[0].y);
      const nB = this.addNode(`${id}_b`, pts[pts.length - 1].x, pts[pts.length - 1].y);
      if (nA.id === nB.id) return null;
      const copy = pts.map((p) => ({ x: p.x, y: p.y, z: p.z || 0, elev: p.elev || 'surface' }));
      // 若端点吸附到邻近已有立交节点，先剔除被反折覆盖的近端碎点再做 2 点过渡，彻底杜绝 0° 反折发卡弯！
      if (Math.hypot(copy[0].x - nA.x, copy[0].y - nA.y) > 8) {
        while (copy.length > 2 && Math.hypot(copy[1].x - nA.x, copy[1].y - nA.y) < 130) copy.splice(1, 1);
      }
      if (Math.hypot(copy[copy.length - 1].x - nB.x, copy[copy.length - 1].y - nB.y) > 8) {
        while (copy.length > 2 && Math.hypot(copy[copy.length - 2].x - nB.x, copy[copy.length - 2].y - nB.y) < 130) copy.splice(copy.length - 2, 1);
      }
      copy[0].x = nA.x; copy[0].y = nA.y;
      copy[copy.length - 1].x = nB.x; copy[copy.length - 1].y = nB.y;
      const edge = {
        id,
        fromId: nA.id,
        toId: nB.id,
        kind,
        order: meta.order || this.edges.length + 1,
        purpose: meta.purpose || '交通拥堵疏解通道',
        flow: meta.flow || 800,
        birthT: meta.birthT !== undefined ? meta.birthT : 0,
        locked: meta.locked !== false,
        pts: copy,
      };
      this.edges.push(edge);
      this.edgesVersion = (this.edgesVersion || 0) + 1;
      return edge;
    }

    /**
     * 构建 2D 拆迁/建成区密度/已有高速复用代价场。
     */
    _buildCostGrid(sim, params) {
      const cellSize = 220;
      const halfSpan = 6380;
      const dim = Math.floor((halfSpan * 2) / cellSize) + 1; // 59
      const totalCells = dim * dim;
      // v9.11 持久化复用代价网格缓冲池，彻底消除高频 new Float32Array 造成的手机端 GC 抖动与 OOM！
      if (!this._costPool || this._costPool.len !== totalCells) {
        this._costPool = {
          len: totalCells,
          roadCount: new Float32Array(totalCells),
          majorCount: new Float32Array(totalCells),
          hwMask: new Uint8Array(totalCells),
          blocked: new Uint8Array(totalCells),
          densityNorm: new Float32Array(totalCells),
          cellCost: new Float32Array(totalCells),
        };
      }
      const roadCount = this._costPool.roadCount; roadCount.fill(0);
      const majorCount = this._costPool.majorCount; majorCount.fill(0);
      const hwMask = this._costPool.hwMask; hwMask.fill(0);
      const blocked = this._costPool.blocked; blocked.fill(0);

      const toCell = (wx, wy) => {
        const gx = Math.max(0, Math.min(dim - 1, Math.floor((wx + halfSpan) / cellSize)));
        const gy = Math.max(0, Math.min(dim - 1, Math.floor((wy + halfSpan) / cellSize)));
        return { gx, gy, idx: gy * dim + gx };
      };
      const toWorld = (gx, gy) => ({
        x: -halfSpan + (gx + 0.5) * cellSize,
        y: -halfSpan + (gy + 0.5) * cellSize,
      });

      // 1. 统计真实已建道路密度（v9.12 优先 O(1) 复用 sim 增量维护的 59×59 密度网格，避免扫描 6 万道路顶点！）
      if (sim && sim._incRoadCount && sim._incMajorCount && sim._incGridDim === dim) {
        roadCount.set(sim._incRoadCount);
        majorCount.set(sim._incMajorCount);
      } else {
        const roads = sim.timedRoads || [];
        for (let i = 0; i < roads.length; i++) {
          const r = roads[i];
          if (!r.pts || r.pts.length < 2) continue;
          const w = r.tier === 'major' ? 1.5 : r.tier === 'arterial' ? 1.0 : 0.7;
          for (let k = 0; k < r.pts.length; k++) {
            const p = r.pts[k];
            if (p.birthT > 0.5) continue;
            const c = toCell(p.x, p.y);
            roadCount[c.idx] += w;
            if (r.tier === 'major') majorCount[c.idx] += 1;
          }
        }
      }

      // 2. 标记已有高速走廊（共线复用折扣，鼓励新高速并入已有主线形成3/4向立交而非重复平行修路）
      for (const e of this.edges) {
        for (const p of e.pts) {
          const c = toCell(p.x, p.y);
          hwMask[c.idx] = 1;
        }
      }

      // 3. 玩家禁建区检查 + v9.12 静态地形阻塞/代价掩码缓存（仅地形/公园变更时重算一次，消灭每次 37ms 的 3,481 格地形扫描！）
      const field = sim.field;
      const tm = field && field.terrain;
      const bayObj = (tm && tm.bayField && tm.bayField.active) ? tm.bayField : null;
      const featLen = tm && tm.features ? tm.features.length : 0;
      const parkLen = tm && tm.parks ? tm.parks.length : 0;
      const tVer = (tm && tm.terrainVersion) || 0;
      if (!this._staticTerrCache || this._staticTerrCache.len !== totalCells ||
          this._staticTerrCache.bayObj !== bayObj || this._staticTerrCache.featLen !== featLen ||
          this._staticTerrCache.parkLen !== parkLen || this._staticTerrCache.tVer !== tVer ||
          this._staticTerrCache.tmRef !== tm) {
        const stBlk = (this._staticTerrCache && this._staticTerrCache.len === totalCells)
          ? this._staticTerrCache.blocked : new Uint8Array(totalCells);
        const stCost = (this._staticTerrCache && this._staticTerrCache.len === totalCells)
          ? this._staticTerrCache.cost : new Float32Array(totalCells);
        stBlk.fill(0);
        stCost.fill(0);
        for (let gy = 0; gy < dim; gy++) {
          for (let gx = 0; gx < dim; gx++) {
            const idx = gy * dim + gx;
            const wp = toWorld(gx, gy);
            if (tm && tm.isFeatureBlocked && tm.isFeatureBlocked(wp.x, wp.y, 95)) {
              stBlk[idx] = 1; continue;
            }
            if (bayObj) {
              const bhc = bayObj.getHighwayTerrainCost(wp.x, wp.y);
              if (bhc.blocked) { stBlk[idx] = 1; continue; }
              stCost[idx] = bhc.cost;
            }
          }
        }
        this._staticTerrCache = { len: totalCells, bayObj, featLen, parkLen, tVer, tmRef: tm, blocked: stBlk, cost: stCost };
      }
      const stBlk = this._staticTerrCache.blocked;
      const stCost = this._staticTerrCache.cost;

      const hasZones = field && field.playerPlan && field.playerPlan.zones && field.playerPlan.zones.length > 0;
      const densityNorm = this._costPool.densityNorm; densityNorm.fill(0);
      const cellCost = this._costPool.cellCost; cellCost.fill(0);

      const demoMul = params.coreDemolitionCost !== undefined ? params.coreDemolitionCost : DEFAULT_HW_PARAMS.coreDemolitionCost;
      const reuseDisc = params.corridorReuseDiscount !== undefined ? params.corridorReuseDiscount : DEFAULT_HW_PARAMS.corridorReuseDiscount;

      for (let gy = 0; gy < dim; gy++) {
        for (let gx = 0; gx < dim; gx++) {
          const idx = gy * dim + gx;
          if (stBlk[idx]) { blocked[idx] = 1; cellCost[idx] = 9999; continue; }
          const wp = toWorld(gx, gy);
          const bayHwCost = stCost[idx];
          if (hasZones && field.playerPlan && field.playerPlan.inPlayerZone(wp.x, wp.y, 45)) {
            blocked[idx] = 1; cellCost[idx] = 9999; continue;
          }
          // v6.3 古城绝对保护区：中世纪城墙内及外侧 160m 历史缓冲带严禁任何高速或隧道穿过！
          if (sim && sim.medievalWall && sim.medievalWall.verts && sim.medievalWall.verts.length >= 3) {
            if (pointInPoly(wp.x, wp.y, sim.medievalWall.verts) || distToPolyEdges(wp.x, wp.y, sim.medievalWall.verts) < 165) {
              blocked[idx] = 1;
              cellCost[idx] = 9999;
              continue;
            }
          }
          // v9.4 一级中心(340m)与二级中心(280m)核心绝对硬禁入，严禁任何高速或立交压中心！
          let subCorePen = 0;
          let hitSubCore = false;
          for (const sc of (sim && sim.subcenters ? sim.subcenters : [])) {
            const dsc = Math.hypot(wp.x - sc.x, wp.y - sc.y);
            const hardR = sc.level === 1 ? 340 : 280;
            const softR = sc.level === 1 ? 500 : 410;
            if (dsc < hardR) { hitSubCore = true; break; }
            if (dsc < softR) { subCorePen = Math.max(subCorePen, 30.0); }
          }
          if (hitSubCore) { blocked[idx] = 1; cellCost[idx] = 9999; continue; }
          // 3x3 平滑局部密度，避免单格噪点
          let sumD = 0, cnt = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = gy + dy;
            if (ny < 0 || ny >= dim) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = gx + dx;
              if (nx < 0 || nx >= dim) continue;
              const wt = (dx === 0 && dy === 0) ? 2.0 : 1.0;
              sumD += roadCount[ny * dim + nx] * wt;
              cnt += wt;
            }
          }
          const avgD = sumD / (cnt || 1);
          const dNorm = Math.min(1.0, avgD / 18.0);
          densityNorm[idx] = dNorm;

          if (hwMask[idx]) {
            cellCost[idx] = Math.max(0.10, reuseDisc);
          } else {
            const dCore = Math.hypot(wp.x, wp.y);
            // 老城核心高拆迁/历史核心阻力：若拆迁系数高则自然绕行，低则允许高架/下穿切过
            const heritageMul = (sim && sim.isEraEvolution && sim.medievalWall) ? 1.85 : 1.0;
            const coreHeartPen = Math.exp(-Math.pow(dCore / (sim && sim.medievalWall ? 1080 : 880), 2)) * demoMul * 0.78 * heritageMul;
            const urbanPen = demoMul * Math.pow(dNorm, 1.55);
            const majorAlignBonus = majorCount[idx] > 0 ? 0.86 : 1.0;
            cellCost[idx] = (1.0 + urbanPen + coreHeartPen + subCorePen + bayHwCost) * majorAlignBonus;
          }
        }
      }

      this._activeTerrainRef = (field && field.terrain) ? field.terrain : null;
      this._activeSubcentersRef = (sim && sim.subcenters) ? sim.subcenters : [];
      const bayField = (field && field.terrain && field.terrain.bayField && field.terrain.bayField.active) ? field.terrain.bayField : null;
      return { cellSize, halfSpan, dim, densityNorm, cellCost, hwMask, majorCount, blocked, toCell, toWorld, bayField };
    }

    /**
     * 基于真实代价场的 8 向带转弯惩罚 A* 走廊寻路。
     */
    _routeCorridorAStar(start, end, grid, params) {
      const { dim, cellCost, toCell, toWorld } = grid;
      const sc = toCell(start.x, start.y);
      const ec = toCell(end.x, end.y);
      if (sc.idx === ec.idx) return null;

      const dirs = [
        [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
        [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414],
      ];

      const aLen = dim * dim;
      if (!this._astarPool || this._astarPool.len !== aLen) {
        this._astarPool = {
          len: aLen,
          gScore: new Float32Array(aLen),
          parent: new Int32Array(aLen),
          cameDir: new Int8Array(aLen),
          closed: new Uint8Array(aLen),
        };
      }
      const gScore = this._astarPool.gScore; gScore.fill(1e12);
      const parent = this._astarPool.parent; parent.fill(-1);
      const cameDir = this._astarPool.cameDir; cameDir.fill(-1);
      const closed = this._astarPool.closed; closed.fill(0);

      const minStepCost = Math.max(0.10, params.corridorReuseDiscount || 0.24);
      const turnPen = 0.34;
      const heap = new MinHeap();

      gScore[sc.idx] = 0;
      const h0 = Math.hypot(ec.gx - sc.gx, ec.gy - sc.gy) * minStepCost;
      heap.push({ idx: sc.idx, gx: sc.gx, gy: sc.gy, f: h0 });

      let found = false;
      while (heap.size > 0) {
        const cur = heap.pop();
        if (window.PerfStats) window.PerfStats.astarPops++;
        if (closed[cur.idx]) continue;
        closed[cur.idx] = 1;
        if (cur.idx === ec.idx) { found = true; break; }

        const prevD = cameDir[cur.idx];
        for (let d = 0; d < 8; d++) {
          const nx = cur.gx + dirs[d][0];
          const ny = cur.gy + dirs[d][1];
          if (nx < 0 || nx >= dim || ny < 0 || ny >= dim) continue;
          const nIdx = ny * dim + nx;
          if (closed[nIdx]) continue;
          const cVal = cellCost[nIdx];
          if (cVal >= 900) continue;

          let tPenalty = 0;
          if (prevD >= 0 && prevD !== d) {
            const dot = dirs[prevD][0] * dirs[d][0] + dirs[prevD][1] * dirs[d][1];
            tPenalty = dot > 0 ? turnPen * 0.45 : turnPen * 1.4;
          }

          const stepCost = dirs[d][2] * cVal + tPenalty;
          const tentG = gScore[cur.idx] + stepCost;
          if (tentG < gScore[nIdx]) {
            gScore[nIdx] = tentG;
            parent[nIdx] = cur.idx;
            cameDir[nIdx] = d;
            const h = Math.hypot(ec.gx - nx, ec.gy - ny) * minStepCost;
            heap.push({ idx: nIdx, gx: nx, gy: ny, f: tentG + h });
          }
        }
      }

      if (!found) return null;

      // 回溯网格路径
      const raw = [];
      let cur = ec.idx;
      while (cur !== -1) {
        const gx = cur % dim, gy = (cur / dim) | 0;
        raw.push(toWorld(gx, gy));
        cur = parent[cur];
      }
      raw.reverse();
      raw[0] = { x: start.x, y: start.y };
      raw[raw.length - 1] = { x: end.x, y: end.y };

      // 简化 + 工程化局部拐角倒圆 + 温和张量场微弯松弛（合入 Gemini02：打破死直线，保持高速大半径特性）
      const simplified = douglasPeucker(raw, 92);
      const filleted = filletPolyline(simplified, params.turnRadiusSmooth || 300);
      const resampled = resamplePolyline(filleted, 105);
      const gField2 = grid && grid.field;
      if (gField2 && gField2.sample && resampled.length >= 6) {
        const bf = gField2.terrain && gField2.terrain.bayField && gField2.terrain.bayField.active ? gField2.terrain.bayField : null;
        for (let pass = 0; pass < 3; pass++) {
          const copy = resampled.map((pt) => ({ x: pt.x, y: pt.y }));
          for (let i = 2; i < resampled.length - 2; i++) {
            const prev = copy[i - 1], cur = copy[i], next = copy[i + 1];
            const vx = next.x - prev.x, vy = next.y - prev.y;
            const vl = Math.hypot(vx, vy) || 1;
            const ux = vx / vl, uy = vy / vl;
            const tS = gField2.sample(cur.x, cur.y);
            if (!tS || !tS.getMajor) continue;
            const maj = tS.getMajor();
            const cands = [maj, { x: -maj.x, y: -maj.y }, { x: -maj.y, y: maj.x }, { x: maj.y, y: -maj.x }];
            let bestV = cands[0], bestDot = -2;
            for (const v of cands) {
              const dot = v.x * ux + v.y * uy;
              if (dot > bestDot) { bestDot = dot; bestV = v; }
            }
            const nx = -uy, ny = ux;
            const crossErr = bestV.x * nx + bestV.y * ny;
            const shift = Math.max(-18, Math.min(18, crossErr * 34));
            const candX = cur.x + nx * shift, candY = cur.y + ny * shift;
            if (bf && bf._toIdx) {
              const bi = bf._toIdx(candX, candY);
              if (bi >= 0 && (bf.waterMask[bi] >= 1 || bf.mountainMask[bi] === 1)) continue;
            }
            resampled[i].x = candX;
            resampled[i].y = candY;
          }
          for (let i = 2; i < resampled.length - 2; i++) {
            resampled[i].x = resampled[i].x * 0.62 + (resampled[i - 1].x + resampled[i + 1].x) * 0.19;
            resampled[i].y = resampled[i].y * 0.62 + (resampled[i - 1].y + resampled[i + 1].y) * 0.19;
          }
        }
      }
      return resampled;
    }

    /**
     * 剥离与已有高速重合的共线段，只保留真正需要新建的分叉/新走廊段，
     * 并把接驳端点精确吸附到已有高速上以自然形成 3向/4向立交。
     */
    _extractNewBranchSegments(pts, minBranchLen = 650, reuseTol = 185) {
      if (!this.edges.length) return [pts];

      const nearestHw = (p) => {
        let bestD = 1e9, bestPt = null;
        for (const e of this.edges) {
          for (let k = 0; k < e.pts.length - 1; k++) {
            const r = distToSeg(p.x, p.y, e.pts[k], e.pts[k + 1]);
            if (r.dist < bestD) { bestD = r.dist; bestPt = { x: r.x, y: r.y }; }
          }
        }
        return { dist: bestD, pt: bestPt };
      };

      const REUSE_TOL = reuseTol;
      const branches = [];
      let cur = [];

      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const nh = nearestHw(p);
        const isReused = nh.dist < REUSE_TOL;
        if (!isReused) {
          if (cur.length === 0 && i > 0) {
            const prevNh = nearestHw(pts[i - 1]);
            cur.push(prevNh.pt ? { x: prevNh.pt.x, y: prevNh.pt.y, z: 0, elev: 'surface' } : pts[i - 1]);
          }
          cur.push(p);
        } else {
          if (cur.length > 0) {
            if (nh.pt) cur.push({ x: nh.pt.x, y: nh.pt.y, z: 0, elev: 'surface' });
            if (this._polylineLength(cur) >= minBranchLen) branches.push(cur);
            cur = [];
          }
        }
      }
      if (cur.length >= 2 && this._polylineLength(cur) >= minBranchLen) {
        branches.push(cur);
      }
      return branches;
    }

    _polylineLength(pts) {
      let s = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        s += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
      }
      return s;
    }

    /**
     * 逐点分类地面(surface) / 高架(elevated) / 下穿隧道(tunnel)，并消除碎片抖动。
     */
    _classifyElevation(pts, grid, params) {
      // v9.0 防圆角平滑擦边：若 Douglas-Peucker/圆角平滑导致个别点擦进沼泽/小湖/小山公园，沿径向外推至安全外缘！
      const tmPush = this._activeTerrainRef;
      if (tmPush && tmPush.features && tmPush.features.length) {
        for (let i = 1; i < pts.length - 1; i++) {
          const p = pts[i];
          if (tmPush.isFeatureBlocked(p.x, p.y, 12)) {
            for (const f of tmPush.features) {
              if (!f.poly) continue;
              const dx = p.x - f.cx, dy = p.y - f.cy;
              const d = Math.hypot(dx, dy) || 1;
              if (d < f.radius * 1.45 + 30) {
                const targetR = f.radius * 1.28 + 38;
                p.x = f.cx + (dx / d) * targetR;
                p.y = f.cy + (dy / d) * targetR;
                break;
              }
            }
          }
        }
      }
      // v9.4 防圆角平滑擦边：若折线平滑把高速拉进一级/二级中心核心圈，强制沿径向外推至安全环路外缘！
      const subsPush = this._activeSubcentersRef || [];
      if (subsPush.length) {
        for (let i = 1; i < pts.length - 1; i++) {
          const p = pts[i];
          for (const sc of subsPush) {
            const minR = sc.level === 1 ? 350 : 290;
            const dx = p.x - sc.x, dy = p.y - sc.y;
            const d = Math.hypot(dx, dy);
            if (d < minR) {
              const dl = d || 1;
              p.x = sc.x + (dx / dl) * (minR + 28);
              p.y = sc.y + (dy / dl) * (minR + 28);
              break;
            }
          }
        }
      }
      const vTh = params.viaductDensityTh !== undefined ? params.viaductDensityTh : DEFAULT_HW_PARAMS.viaductDensityTh;
      const tTh = params.tunnelDensityTh !== undefined ? params.tunnelDensityTh : DEFAULT_HW_PARAMS.tunnelDensityTh;
      const bay = grid && grid.bayField;
      const raw = pts.map((p) => {
        if (bay) {
          const bhc = bay.getHighwayTerrainCost(p.x, p.y);
          if (bhc && bhc.elevHint === 'tunnel') return 'tunnel';
          if (bhc && bhc.elevHint === 'elevated') return 'elevated';
        }
        const c = grid.toCell(p.x, p.y);
        const d = grid.densityNorm[c.idx];
        const dCore = Math.hypot(p.x, p.y);
        if ((d >= tTh && dCore < 1550) || (d >= tTh + 0.10)) return 'tunnel';
        if (d >= vTh || grid.majorCount[c.idx] >= 2) return 'elevated';
        return 'surface';
      });

      // 简单中值/多数滤波，防止单点高架/隧道闪烁
      const smoothed = raw.slice();
      for (let i = 1; i < raw.length - 1; i++) {
        if (raw[i - 1] === raw[i + 1] && raw[i] !== raw[i - 1]) {
          smoothed[i] = raw[i - 1];
        }
      }
      for (let i = 0; i < pts.length; i++) {
        pts[i].elev = smoothed[i];
        pts[i].z = smoothed[i] === 'elevated' ? 6.5 : smoothed[i] === 'tunnel' ? -5.5 : 0;
      }
    }

    /**
     * 从当前真实城市状态采集需求节点（主城核 + 真实涌现副中心 + 真实高密建成区聚类 + 已激活卫星镇）。
     */
    _collectRealDemandNodes(sim, grid) {
      const nodes = [];
      const hubs = sim.field.hubs || [];
      const mainHub = hubs.find((h) => h.role === 'main') || hubs[0];
      if (!mainHub) return nodes;

      // 1. 主城核门户（存在古城保护墙或拆迁阻力 >= 2.2 时绝不直插(0,0)红区心脏，始终在墙外设立门户！）
      const demoCost = this.hwParams.coreDemolitionCost !== undefined ? this.hwParams.coreDemolitionCost : DEFAULT_HW_PARAMS.coreDemolitionCost;
      const hasProtectedWall = Boolean(sim && sim.medievalWall && sim.medievalWall.verts && sim.medievalWall.verts.length >= 3);
      if (demoCost < 2.2 && !hasProtectedWall) {
        nodes.push({
          id: 'cbd', x: mainHub.x, y: mainHub.y,
          pop: 17000, jobs: 48000, kind: 'cbd', label: '主城核',
        });
      } else {
        // 根据已激活卫星镇的主轴方向，在核心外缘 850~1150m 处生成 2 个非对称主城边缘门户
        const activeHubs = [];
        const actSet = sim._activatedHubIndices || new Set();
        for (let i = 0; i < hubs.length; i++) {
          if (hubs[i] !== mainHub && actSet.has(i)) activeHubs.push(hubs[i]);
        }
        const baseAng = activeHubs.length
          ? Math.atan2(activeHubs[0].y - mainHub.y, activeHubs[0].x - mainHub.x)
          : 0.4;
        const medMinR = (sim && sim.historicCoreRadius) ? (sim.historicCoreRadius + 280) : 700;
        const gateR = Math.max(medMinR, Math.min(1320, 680 + demoCost * 70));
        nodes.push({
          id: 'cbd_gate_a',
          x: Math.round(mainHub.x + Math.cos(baseAng + 0.55) * gateR),
          y: Math.round(mainHub.y + Math.sin(baseAng + 0.55) * gateR),
          pop: 15000, jobs: 36000, kind: 'cbd', label: '主城内缘门户A',
        });
        nodes.push({
          id: 'cbd_gate_b',
          x: Math.round(mainHub.x + Math.cos(baseAng + Math.PI - 0.45) * gateR),
          y: Math.round(mainHub.y + Math.sin(baseAng + Math.PI - 0.45) * gateR),
          pop: 15000, jobs: 34000, kind: 'cbd', label: '主城内缘门户B',
        });
      }

      // 2. 真实涌现的副中心（不再写死坐标！）
      const subs = sim.subcenters || [];
      for (let i = 0; i < subs.length; i++) {
        const s = subs[i];
        if (sim.getNodeBuiltDiameter && sim.getNodeBuiltDiameter(s.x, s.y, s.level === 1 ? 1800 : 1200) < 1000) continue;
        if (s.level !== 1 && i >= 6) continue;
        const offDist = s.level === 1 ? 540 : 440;
        const sr = Math.hypot(s.x - mainHub.x, s.y - mainHub.y) || 1;
        const offX = Math.round(s.x + ((s.x - mainHub.x) / sr) * offDist);
        const offY = Math.round(s.y + ((s.y - mainHub.y) / sr) * offDist);
        nodes.push({
          id: `sub_${i}`, x: offX, y: offY,
          pop: s.level === 1 ? 24000 : 15000,
          jobs: s.level === 1 ? 42000 : 25000,
          kind: s.level === 1 ? 'primary' : 'sub',
          label: `${s.label || '副中心'}高速门户`,
        });
      }

      // 3. 若副中心尚未全部涌现，才从真实已建高密街区补 1 个片区热点（避免产生过多孤立短断头桩）
      if (subs.length < 2) {
        let bestC = null;
        for (let gy = 2; gy < grid.dim - 2; gy++) {
          for (let gx = 2; gx < grid.dim - 2; gx++) {
            const d = grid.densityNorm[gy * grid.dim + gx];
            if (d < 0.38) continue;
            const wp = grid.toWorld(gx, gy);
            const distCore = Math.hypot(wp.x - mainHub.x, wp.y - mainHub.y);
            if (distCore < 1250 || distCore > 2750) continue;
            if (nodes.some((n) => Math.hypot(n.x - wp.x, n.y - wp.y) < 1150)) continue;
            if (!bestC || d > bestC.d) bestC = { x: wp.x, y: wp.y, d };
          }
        }
        if (bestC) {
          nodes.push({
            id: 'cluster_1', x: bestC.x, y: bestC.y,
            pop: 18000, jobs: 12000, kind: 'cluster', label: '高密片区',
          });
        }
      }

      // 4. 已激活的卫星小镇（在小镇外缘略靠主城侧设接驳目标，避免死插镇中心）
      const activeSet = sim._activatedHubIndices || new Set();
      for (let i = 0; i < hubs.length; i++) {
        const h = hubs[i];
        if (h === mainHub || h.era === 'medieval_near') continue;
        if (!activeSet.has(i)) continue;
        const hChk = (sim.field && sim.field.hubs || [])[i];
        if (hChk && sim.getNodeBuiltDiameter && sim.getNodeBuiltDiameter(hChk.x, hChk.y, 1200) < 1000) continue;
        nodes.push({
          id: `town_${i}`, x: h.x, y: h.y,
          pop: 9500, jobs: 25000, kind: 'town', label: h.label || `卫星镇${i}`,
        });
      }

      this.demandNodes = nodes;
      return nodes;
    }

    /**
     * 计算需求节点间在【真实已建高速拓扑图 + 拥堵地面道路】上的真实最短通行时间矩阵。
     * 修复 v5.0 欧氏瞬移 Bug：不再假设两端靠近高速就能直线跨过缺口，而是沿已有高速边真实求最短路！
     */
    _estimateCurrentTravelMatrix(nodes) {
      const N = nodes.length;
      const HW_SPEED = 3.5;

      // 1. 构建真实已有高速图的节点全源最短路（节点数通常 <= 30，Floyd-Warshall < 0.05ms）
      const H = this.nodes.length;
      const hwIdxMap = new Map();
      for (let i = 0; i < H; i++) hwIdxMap.set(this.nodes[i].id, i);
      const hwDist = Array.from({ length: H }, (_, i) =>
        Array.from({ length: H }, (__, j) => (i === j ? 0 : 1e12))
      );
      for (const e of this.edges) {
        const u = hwIdxMap.get(e.fromId);
        const v = hwIdxMap.get(e.toId);
        if (u === undefined || v === undefined) continue;
        const len = this._polylineLength(e.pts);
        const t = len / HW_SPEED;
        if (t < hwDist[u][v]) hwDist[u][v] = hwDist[v][u] = t;
      }
      for (let k = 0; k < H; k++) {
        for (let i = 0; i < H; i++) {
          for (let j = 0; j < H; j++) {
            const via = hwDist[i][k] + hwDist[k][j];
            if (via < hwDist[i][j]) hwDist[i][j] = via;
          }
        }
      }

      // 2. 每个需求节点吸附到最近的已有高速拓扑节点
      const nearHw = nodes.map((nd) => {
        let bestD = 1e9, bestIdx = -1;
        for (let i = 0; i < H; i++) {
          const d = Math.hypot(this.nodes[i].x - nd.x, this.nodes[i].y - nd.y);
          if (d < bestD) { bestD = d; bestIdx = i; }
        }
        return { dist: bestD, idx: bestIdx };
      });

      // 3. 合成地面拥堵通行时间与真实高速绕行时间
      const adj = Array.from({ length: N }, (_, i) =>
        Array.from({ length: N }, (__, j) => {
          if (i === j) return 0;
          const a = nodes[i], b = nodes[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          const coreCross = distToSeg(0, 0, a, b).dist < 950 ? 1.60 : 1.10;
          let tBest = d * coreCross;
          if (H > 0 && nearHw[i].idx >= 0 && nearHw[j].idx >= 0) {
            const hTime = hwDist[nearHw[i].idx][nearHw[j].idx];
            if (hTime < 1e11) {
              const tViaHw = (nearHw[i].dist + nearHw[j].dist) * 1.12 + hTime;
              if (tViaHw < tBest) tBest = tViaHw;
            }
          }
          return tBest;
        })
      );

      for (let k = 0; k < N; k++) {
        for (let i = 0; i < N; i++) {
          for (let j = 0; j < N; j++) {
            const via = adj[i][k] + adj[k][j];
            if (via < adj[i][j]) adj[i][j] = via;
          }
        }
      }
      return adj;
    }

    /**
     * 核心闭环规划入口：根据当前真实城市生长与交通拥堵痛点，动态规划并修建下一条最有价值的高速走廊。
     * @param {PureRoadGrowthSim} sim
     * @param {object} [overrideParams]
     * @returns {boolean} 是否实际新建了高速走廊
     */
    planNextCorridor(sim, overrideParams) {
      const params = Object.assign({}, this.hwParams, overrideParams || {});
      const baseMaxC = params.maxCorridors || DEFAULT_HW_PARAMS.maxCorridors;

      const grid = this._buildCostGrid(sim, params);
      const nodes = this._collectRealDemandNodes(sim, grid);
      if (nodes.length < 2) return false;

      // v9.24 废除写死 13 条高速硬上限！按活跃需求节点动态扩容，且只要存在未通高速的成熟一级中心/副中心/卫星镇，绝不封顶拒建！
      const distNodeToHwPre = (nd) => {
        let best = 1e9;
        for (const e of this.edges) {
          for (let k = 0; k < e.pts.length - 1; k++) {
            const d = distToSeg(nd.x, nd.y, e.pts[k], e.pts[k + 1]).dist;
            if (d < best) best = d;
          }
        }
        return best;
      };
      const hasUnconnectedMajor = nodes.some((nd) => (nd.kind === 'primary' || nd.kind === 'sub' || nd.kind === 'town') && distNodeToHwPre(nd) > 700);
      const dynMaxC = Math.max(baseMaxC, 12 + nodes.length * 2);
      if (!hasUnconnectedMajor && this._corridorSeq >= dynMaxC + 4) return false;
      if (!hasUnconnectedMajor && this._corridorSeq >= dynMaxC) {
        return this._tryCloseUrbanRingOrStub(sim, grid, params);
      }

      const curT = this._estimateCurrentTravelMatrix(nodes);
      const HW_SPEED = 3.5;
      const bypassW = params.bypassReliefWeight !== undefined ? params.bypassReliefWeight : DEFAULT_HW_PARAMS.bypassReliefWeight;

      let bestPair = null;
      let bestScore = 0;
      const flowList = [];

      // 检查是否存在尚未接入任何高速（距已有高速 > 550m）的已激活卫星镇，优先保障小镇干线连通！
      const distNodeToHw = (nd) => {
        let best = 1e9;
        for (const e of this.edges) {
          for (let k = 0; k < e.pts.length - 1; k++) {
            const d = distToSeg(nd.x, nd.y, e.pts[k], e.pts[k + 1]).dist;
            if (d < best) best = d;
          }
        }
        return best;
      };
      const unconnectedTownIds = new Set();
      for (const nd of nodes) {
        if ((nd.kind === 'primary' || nd.kind === 'town') && distNodeToHw(nd) > 650) unconnectedTownIds.add(nd.id);
      }

      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i], b = nodes[j];
          const pairKey = a.id < b.id ? `${a.id}__${b.id}` : `${b.id}__${a.id}`;
          if (this._builtPairKeys.has(pairKey)) continue;

          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (dist < 1150) continue;

          // 若还有未接通高速的卫星镇，优先为该镇选一条接驳主城门户/副中心/已有高速网的动脉线
          const involvesUnconnTown = unconnectedTownIds.has(a.id) || unconnectedTownIds.has(b.id);
          if (unconnectedTownIds.size > 0) {
            if (!involvesUnconnTown) continue;
            if (a.kind === 'town' && b.kind === 'town') continue;
          }

          let flow = ((a.pop * b.jobs + b.pop * a.jobs) / 1e7) / Math.pow(dist / 500, 1.05);

          // 跨城过境车流 & 副中心/门户间 C 形大绕路缺口闭合激励（自然催生非完美闭环/外绕线！）
          const crossCore = distToSeg(0, 0, a, b).dist < 1100;
          if (a.kind === 'town' && b.kind === 'town') {
            const angA = Math.atan2(a.y, a.x), angB = Math.atan2(b.y, b.x);
            let dAng = Math.abs(angA - angB);
            if (dAng > Math.PI) dAng = Math.PI * 2 - dAng;
            flow *= (dAng > 0.85 && dAng < 2.65) ? (0.48 * bypassW) : 0.08;
          } else if (a.kind !== 'town' && b.kind !== 'town') {
            // 副中心/门户之间如果绕行比极高（如 C 形高速留了个缺口），放大其闭合收益！
            const detourRatio = curT[i][j] / Math.max(1, dist / HW_SPEED);
            if (detourRatio > 1.85) flow *= 1.45 * Math.max(0.85, bypassW * 0.85);
            else if (crossCore) flow *= 1.10;
          }

          const idealHwTime = dist / HW_SPEED;
          const timeSaved = Math.max(0, curT[i][j] - idealHwTime);
          const score = (flow * timeSaved) / Math.pow(dist, 0.76);

          flowList.push({ from: a, to: b, flow: Math.round(flow * 18), score });
          if (score > bestScore) {
            bestScore = score;
            bestPair = { a, b, pairKey, dist, flow, score };
          }
        }
      }

      this.odFlows = flowList.sort((x, y) => y.score - x.score).slice(0, 24);

      // v5.2：当所有已激活卫星镇均已接通高速时，优先检查主城是否存在“1度断头高架”或“C形大绕行缺口”，自然合龙成不规则有机环线！
      if (unconnectedTownIds.size === 0 && this.edges.length >= 3) {
        const closedGap = this._tryCloseUrbanRingOrStub(sim, grid, params);
        if (closedGap) return true;
      }

      if (!bestPair || bestScore < 1.35) return false;
      this._builtPairKeys.add(bestPair.pairKey);

      const isReliefChord = !unconnectedTownIds.size && bestPair.a.kind !== 'cbd' && bestPair.b.kind !== 'cbd';
      const routeGrid = isReliefChord
        ? this._buildCostGrid(sim, Object.assign({}, params, { corridorReuseDiscount: Math.max(0.75, params.corridorReuseDiscount || 0.24) }))
        : grid;
      const routed = this._routeCorridorAStar(bestPair.a, bestPair.b, routeGrid, params);
      if (!routed || routed.length < 2) return false;

      // 剥离共线复用的旧高速段，仅把新增分支加入拓扑网
      const branches = this._extractNewBranchSegments(routed);
      if (!branches.length) return false;

      this._corridorSeq++;
      let addedAny = false;
      const smoothR = Math.max(260, params.turnRadiusSmooth || 320);
      for (let bIdx = 0; bIdx < branches.length; bIdx++) {
        const rawSeg = branches[bIdx];
        const smPts = resamplePolyline(filletPolyline(douglasPeucker(rawSeg, 175), smoothR), 95);
        smPts[0].x = rawSeg[0].x; smPts[0].y = rawSeg[0].y;
        smPts[smPts.length - 1].x = rawSeg[rawSeg.length - 1].x; smPts[smPts.length - 1].y = rawSeg[rawSeg.length - 1].y;
        this._classifyElevation(smPts, grid, params);
        const isBypass = bestPair.a.kind !== 'cbd' && bestPair.b.kind !== 'cbd';
        const bp = this.enqueueBlueprint(
          `hw_v6_${this._corridorSeq}_${bIdx}`,
          smPts,
          isBypass ? 'bypass' : 'trunk',
          {
            order: this._corridorSeq,
            purpose: `${bestPair.a.label} ↔ ${bestPair.b.label}`,
            flow: Math.round(bestPair.flow * 18),
          }
        );
        if (bp) addedAny = true;
      }
      return addedAny;
    }

    /**
     * v5.2 主城环线自然合龙引擎（基于极角空缺扇区 + 真实高速图绕行比 + 拆迁代价场 A*）：
     * - 绝不画假圆环，也绝不在已修路段旁重复织毛线小圈；
     * - 检测主城外缘（750m ~ 3100m）高速节点按极角排序后的最大空缺扇区（如 C 形高速留下的 90°~170° 缺口），
     *   若跨越该空缺扇区的真实高速绕行比 >= ringDetourThreshold，则穿过该空缺扇区（走拆迁代价场 A* 自然避让核心与对接主干道）完成自然合龙！
     */
    _tryCloseUrbanRingOrStub(sim, grid, params) {
      const H = this.nodes.length;
      if (H < 3) return false;
      const detourTh = params.ringDetourThreshold !== undefined ? params.ringDetourThreshold : DEFAULT_HW_PARAMS.ringDetourThreshold;

      // 1. 真实高速图全源最短路径距离（米）
      const idToIdx = new Map();
      for (let i = 0; i < H; i++) idToIdx.set(this.nodes[i].id, i);
      const gDist = Array.from({ length: H }, (_, i) =>
        Array.from({ length: H }, (__, j) => (i === j ? 0 : 1e12))
      );
      for (const e of this.edges) {
        const u = idToIdx.get(e.fromId);
        const v = idToIdx.get(e.toId);
        if (u === undefined || v === undefined) continue;
        const len = this._polylineLength(e.pts);
        if (len < gDist[u][v]) gDist[u][v] = gDist[v][u] = len;
      }
      for (let k = 0; k < H; k++) {
        for (let i = 0; i < H; i++) {
          for (let j = 0; j < H; j++) {
            const via = gDist[i][k] + gDist[k][j];
            if (via < gDist[i][j]) gDist[i][j] = via;
          }
        }
      }

      // 2. 收集主城环带内（700m ~ 3200m）的所有高速节点，按极角排序
      const ringCandidates = [];
      for (let i = 0; i < H; i++) {
        const n = this.nodes[i];
        if (n.degree <= 0) continue;
        const r = Math.hypot(n.x, n.y);
        if (r >= 680 && r <= 3250) {
          ringCandidates.push({ idx: i, node: n, r, ang: Math.atan2(n.y, n.x) });
        }
      }
      if (ringCandidates.length < 2) return false;
      ringCandidates.sort((a, b) => a.ang - b.ang);

      // 3. 寻找主城外缘按极角相邻但高速图上绕行严重的最大空缺扇区（C形缺口！）
      let bestGap = null;
      let bestScore = 0;
      const M = ringCandidates.length;
      for (let i = 0; i < M; i++) {
        const A = ringCandidates[i];
        const B = ringCandidates[(i + 1) % M];
        if (A.idx === B.idx) continue;
        let dAng = B.ang - A.ang;
        if (dAng <= 0) dAng += Math.PI * 2;
        // 至少 38° 的真实空缺扇区才值得合龙，避免在已覆盖侧织 100m 小毛线结
        if (dAng < 0.66) continue;

        const d = Math.hypot(A.node.x - B.node.x, A.node.y - B.node.y);
        if (d < 650) continue;
        const pairKey = `sector_${A.node.id < B.node.id ? A.node.id + '_' + B.node.id : B.node.id + '_' + A.node.id}`;
        if (this._builtPairKeys.has(pairKey)) continue;

        const ratio = gDist[A.idx][B.idx] / Math.max(1, d);
        if (ratio < detourTh) continue;

        // 优先闭合极角缺口最大、绕行比最高、或两端包含断头的缺口
        const deadBonus = (A.node.degree === 1 ? 1.35 : 1.0) * (B.node.degree === 1 ? 1.35 : 1.0);
        const score = dAng * Math.min(8.0, ratio) * deadBonus;
        if (score > bestScore) {
          bestScore = score;
          let midAng = A.ang + dAng * 0.5;
          if (midAng > Math.PI) midAng -= Math.PI * 2;
          bestGap = { A, B, dAng, midAng, pairKey, d, ratio };
        }
      }

      if (!bestGap) return false;
      this._builtPairKeys.add(bestGap.pairKey);

      // 4. 在空缺扇区中部找一个真实引路锚点（优先借用空缺扇区内的真实副中心，否则取两节点平均半径处的建成区外缘）
      const midAng = bestGap.midAng;
      const avgR = Math.max(1250, Math.min(2450, (bestGap.A.r + bestGap.B.r) * 0.52));
      let midAnchor = {
        x: Math.round(Math.cos(midAng) * avgR),
        y: Math.round(Math.sin(midAng) * avgR),
      };
      // 如果空缺扇区内恰好有真实副中心，直接弯过去串起它（天然非完美曲率！）
      for (const sc of (sim.subcenters || [])) {
        const sAng = Math.atan2(sc.y, sc.x);
        let diff = Math.abs(sAng - midAng);
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        if (diff < bestGap.dAng * 0.42) {
          midAnchor = { x: sc.x, y: sc.y };
          break;
        }
      }

      // 5. 构建合龙专用代价场：不倒退复走旧高速（0.95），让 A* 经由空缺扇区锚点真实绕核寻路！
      const closeGrid = this._buildCostGrid(sim, Object.assign({}, params, {
        corridorReuseDiscount: 0.95,
      }));

      let routed = null;
      const isTerrainMode = Boolean(grid && grid.bayField);
      let useMidAnchor = bestGap.dAng > 1.35;
      if (isTerrainMode && useMidAnchor) {
        // v8.6 地形模式防空旷荒野大绕圈：若合成锚点落在无人荒野/水面/山体中且无真实副中心，禁止强拉出城外大弯，改由 A* 贴城缘直连！
        const mc = closeGrid.toCell(midAnchor.x, midAnchor.y);
        const hasUrbanNearAnchor = closeGrid.densityNorm[mc.idx] >= 0.08;
        const blockedAnchor = closeGrid.blocked[mc.idx] === 1 || closeGrid.cellCost[mc.idx] > 4.2;
        if (!hasUrbanNearAnchor || blockedAnchor) {
          useMidAnchor = false;
        }
      }
      if (useMidAnchor) {
        // 大缺口（> 77°，如 #28020 整个东半边）：分两段经由空缺扇区真实锚点 A -> midAnchor -> B 寻路，确保自然绕城不硬穿原点
        const leg1 = this._routeCorridorAStar(bestGap.A.node, midAnchor, closeGrid, params);
        const leg2 = this._routeCorridorAStar(midAnchor, bestGap.B.node, closeGrid, params);
        if (leg1 && leg2 && leg1.length >= 2 && leg2.length >= 2) {
          const mergedRaw = leg1.concat(leg2.slice(1));
          routed = resamplePolyline(filletPolyline(douglasPeucker(mergedRaw, 185), params.turnRadiusSmooth || 320), 100);
        }
      } else {
        routed = this._routeCorridorAStar(bestGap.A.node, bestGap.B.node, closeGrid, params);
      }
      if (!routed || routed.length < 2) return false;

      // v8.6 地形模式合龙经济性审计：若合龙线为了绕开空旷荒野/湖山导致实际长度 > 直线距离的 1.72 倍且大段处于无人荒野，直接放弃该无意义大绕圈！
      if (isTerrainMode) {
        const routeLen = this._polylineLength(routed);
        const straightD = Math.max(1, bestGap.d);
        let emptyPts = 0;
        for (let k = 0; k < routed.length; k++) {
          const rc = closeGrid.toCell(routed[k].x, routed[k].y);
          if (closeGrid.densityNorm[rc.idx] < 0.025) emptyPts++;
        }
        const emptyFrac = emptyPts / Math.max(1, routed.length);
        if (routeLen > straightD * 1.72 && emptyFrac > 0.50) return false;
      }

      // 严格防平行毛线结：仅保留距已有高速 >= 190m 且长度 >= 420m 的干净合龙段
      const branches = this._extractNewBranchSegments(routed, 420, 190);
      if (!branches.length) return false;

      this._corridorSeq++;
      let addedAny = false;
      const smoothR = Math.max(260, params.turnRadiusSmooth || 320);
      for (let bIdx = 0; bIdx < branches.length; bIdx++) {
        const rawSeg = branches[bIdx];
        const smPts = resamplePolyline(filletPolyline(douglasPeucker(rawSeg, 175), smoothR), 95);
        smPts[0].x = rawSeg[0].x; smPts[0].y = rawSeg[0].y;
        smPts[smPts.length - 1].x = rawSeg[rawSeg.length - 1].x; smPts[smPts.length - 1].y = rawSeg[rawSeg.length - 1].y;
        this._classifyElevation(smPts, grid, params);
        const bp = this.enqueueBlueprint(
          `hw_v6_ring_${this._corridorSeq}_${bIdx}`,
          smPts,
          'ring_closure',
          {
            order: this._corridorSeq,
            purpose: '主城空缺扇区有机环线合龙',
            flow: 1200,
          }
        );
        if (bp) addedAny = true;
      }
      return addedAny;
    }

    /**
     * 构建立体交通拓扑：
     * 1. 高速×高速相交切分 → 度数 >= 3 生成系统枢纽立交（3向定向/喇叭 JCT、4向全互通 JCT）；
     * 2. 高速×城市 major 主干道（非隧道段）按最小间距生成城市出入口互通（Diamond IC 匝道）。
     */
    buildTopology(sim, overrideParams, opts = {}) {
      const params = Object.assign({}, this.hwParams, overrideParams || {});

      // 1. 高速与高速求交切分
      let changed = true;
      let guard = 0;
      while (changed && guard < 48) {
        changed = false;
        guard++;
        // v9.12 预计算高速边 AABB，95% 以上不相交的高速对 O(1) 跳过
        const ec = this.edges.length;
        const eMinX = new Float32Array(ec), eMinY = new Float32Array(ec);
        const eMaxX = new Float32Array(ec), eMaxY = new Float32Array(ec);
        for (let i = 0; i < ec; i++) {
          const pts = this.edges[i].pts;
          let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
          for (let k = 0; k < pts.length; k++) {
            const px = pts[k].x, py = pts[k].y;
            if (px < x0) x0 = px; if (px > x1) x1 = px;
            if (py < y0) y0 = py; if (py > y1) y1 = py;
          }
          eMinX[i] = x0; eMinY[i] = y0; eMaxX[i] = x1; eMaxY[i] = y1;
        }
        outer: for (let i = 0; i < ec; i++) {
          for (let j = i + 1; j < ec; j++) {
            if (eMaxX[i] < eMinX[j] || eMaxX[j] < eMinX[i] || eMaxY[i] < eMinY[j] || eMaxY[j] < eMinY[i]) continue;
            const eA = this.edges[i], eB = this.edges[j];
            if (eA.fromId === eB.fromId || eA.fromId === eB.toId || eA.toId === eB.fromId || eA.toId === eB.toId) continue;
            for (let a = 0; a < eA.pts.length - 1; a++) {
              const a0 = eA.pts[a], a1 = eA.pts[a + 1];
              const ax0 = a0.x < a1.x ? a0.x : a1.x, ax1 = a0.x > a1.x ? a0.x : a1.x;
              const ay0 = a0.y < a1.y ? a0.y : a1.y, ay1 = a0.y > a1.y ? a0.y : a1.y;
              if (ax1 < eMinX[j] || ax0 > eMaxX[j] || ay1 < eMinY[j] || ay0 > eMaxY[j]) continue;
              for (let b = 0; b < eB.pts.length - 1; b++) {
                const b0 = eB.pts[b], b1 = eB.pts[b + 1];
                if ((b0.x < ax0 && b1.x < ax0) || (b0.x > ax1 && b1.x > ax1) ||
                    (b0.y < ay0 && b1.y < ay0) || (b0.y > ay1 && b1.y > ay1)) continue;
                const hit = segIntersect(a0, a1, b0, b1);
                if (hit) {
                  const jNode = this.addNode(`jct_${guard}`, hit.x, hit.y, 'interchange');
                  this._splitEdgeAt(j, b, jNode);
                  this._splitEdgeAt(i, a, jNode);
                  changed = true;
                  break outer;
                }
              }
            }
          }
        }
      }

      // 2. 高速端点如果贴近另一条高速中间段（T形汇入分叉），也切分焊接成真正的 3向 JCT！
      for (let nIdx = 0; nIdx < this.nodes.length; nIdx++) {
        const nd = this.nodes[nIdx];
        for (let i = 0; i < this.edges.length; i++) {
          const e = this.edges[i];
          if (e.fromId === nd.id || e.toId === nd.id) continue;
          for (let a = 0; a < e.pts.length - 1; a++) {
            const pr = distToSeg(nd.x, nd.y, e.pts[a], e.pts[a + 1]);
            if (pr.dist < 48 && a > 0 && a < e.pts.length - 2) {
              this._splitEdgeAt(i, a, nd);
              break;
            }
          }
        }
      }

      // 2.5 v6.2 已落地高速永久锁定（绝不抖动变形！）：仅对交叉点切分出的极短过冲毛刺（< 320m）做无位移清理，绝不重平滑或移动任何已建顶点！
      const isMidBuild = Boolean((opts && opts.activeBuilding) || (this.plannedCorridors && this.plannedCorridors.length > 0));
      if (!isMidBuild) this._pruneMicroCrossingStubs(sim);

      // 3. 统计度数并生成 3向/4向/多向系统立交（JCT）几何
      this.collectorRings = [];
      for (const n of this.nodes) {
        n.arms = []; n.ramps = []; n.isInterchange = false; n.jctType = 'none'; n.exclusionRadius = 0;
      }

      const nodeMap = new Map(this.nodes.map((n) => [n.id, n]));
      for (const e of this.edges) {
        const nA = nodeMap.get(e.fromId);
        const nB = nodeMap.get(e.toId);
        if (nA) nA.arms.push({ edge: e, fromStart: true, angle: this._edgeArmAngle(e, true) });
        if (nB) nB.arms.push({ edge: e, fromStart: false, angle: this._edgeArmAngle(e, false) });
      }

      let jct3 = 0, jct4 = 0;
      for (const n of this.nodes) {
        n.degree = n.arms.length;
        if (n.degree >= 3) {
          n.isInterchange = true;
          n.jctType = n.degree === 3 ? '3way' : n.degree === 4 ? '4way' : 'multi';
          if (n.degree === 3) jct3++; else jct4++;
          n.exclusionRadius = n.degree === 3 ? 110 : 145;
          n.arms.sort((a, b) => a.angle - b.angle);
          this._buildJctRamps(n);
        }
      }

      // 4. 生成城市出入口互通（Service IC：高速 × 城市 major 主干道）
      this._buildServiceICs(sim, params);

      // 5. 更新统计指标
      let totalLen = 0, elevLen = 0, tunLen = 0;
      for (const e of this.edges) {
        for (let k = 0; k < e.pts.length - 1; k++) {
          const d = Math.hypot(e.pts[k + 1].x - e.pts[k].x, e.pts[k + 1].y - e.pts[k].y);
          totalLen += d;
          if (e.pts[k].elev === 'elevated') elevLen += d;
          else if (e.pts[k].elev === 'tunnel') tunLen += d;
        }
      }
      this.demandStats = {
        totalKm: Number((totalLen / 1000).toFixed(1)),
        corridorsBuilt: this._corridorSeq,
        jct3Way: jct3,
        jct4Way: jct4,
        serviceICs: this.serviceICs.length,
        elevatedPct: totalLen > 1 ? Math.round((elevLen / totalLen) * 100) : 0,
        tunnelPct: totalLen > 1 ? Math.round((tunLen / totalLen) * 100) : 0,
      };
      this.edgesVersion = (this.edgesVersion || 0) + 1;
    }

    /**
     * v6.2 零抖动拓扑清理：仅清除交叉点切分遗留的极短死胡同过冲尾（< 320m 且非正在施工的蓝图衔接端），
     * 绝不移动、重平滑或删除任何已建成的长段高速顶点！
     */
    _pruneMicroCrossingStubs(sim) {
      const towns = (sim && sim.field && sim.field.hubs)
        ? sim.field.hubs.filter((h) => h.role !== 'main' && h.era !== 'medieval_near')
        : [];
      const nearTown = (nd) => towns.some((t) => Math.hypot(nd.x - t.x, nd.y - t.y) < 620);
      const activeBpTips = [];
      for (const bp of (this.plannedCorridors || [])) {
        if (bp.builtIdx > 0 && bp.builtIdx < bp.pts.length) activeBpTips.push(bp.pts[bp.builtIdx]);
      }
      const nearBpTip = (nd) => activeBpTips.some((p) => Math.hypot(nd.x - p.x, nd.y - p.y) < 220);

      const deg = new Map();
      for (const e of this.edges) {
        deg.set(e.fromId, (deg.get(e.fromId) || 0) + 1);
        deg.set(e.toId, (deg.get(e.toId) || 0) + 1);
      }
      const nodeMap = new Map(this.nodes.map((n) => [n.id, n]));
      this.edges = this.edges.filter((e) => {
        if (e.inProgressBpId) return true;
        const nA = nodeMap.get(e.fromId), nB = nodeMap.get(e.toId);
        if (!nA || !nB || e.fromId === e.toId) return false;
        const len = this._polylineLength(e.pts);
        const deadA = (deg.get(e.fromId) || 0) === 1 && !nearTown(nA) && !nearBpTip(nA);
        const deadB = (deg.get(e.toId) || 0) === 1 && !nearTown(nB) && !nearBpTip(nB);
        if ((deadA || deadB) && len < 340) return false;
        return true;
      });
      const used = new Set();
      for (const e of this.edges) { used.add(e.fromId); used.add(e.toId); }
      this.nodes = this.nodes.filter((n) => used.has(n.id));
    }

    /**
     * 迭代裁剪所有非卫星镇端点的短断头过冲枝（长度 < 1150m 且悬空 1 度末端不在任何卫星镇附近），
     * 彻底消灭伪 3向 / 伪 4向立交上的死胡同断腿。
     */
    _pruneDanglingStubs(sim) {
      const towns = (sim && sim.field && sim.field.hubs)
        ? sim.field.hubs.filter((h) => h.role !== 'main' && h.era !== 'medieval_near')
        : [];
      const nearTown = (nd) => towns.some((t) => Math.hypot(nd.x - t.x, nd.y - t.y) < 620);

      for (let pass = 0; pass < 8; pass++) {
        const deg = new Map();
        for (const e of this.edges) {
          deg.set(e.fromId, (deg.get(e.fromId) || 0) + 1);
          deg.set(e.toId, (deg.get(e.toId) || 0) + 1);
        }
        const nodeMap = new Map(this.nodes.map((n) => [n.id, n]));
        const keepEdges = [];
        let removed = 0;
        for (const e of this.edges) {
          const nA = nodeMap.get(e.fromId), nB = nodeMap.get(e.toId);
          if (!nA || !nB || e.fromId === e.toId) { removed++; continue; }
          const dA = deg.get(e.fromId) || 0, dB = deg.get(e.toId) || 0;
          const len = this._polylineLength(e.pts);
          const deadA = dA === 1 && !nearTown(nA);
          const deadB = dB === 1 && !nearTown(nB);
          // 凡是悬空在城内/立交旁、未抵达任何卫星镇的短过冲枝（< 1250m）全部裁剪！
          if ((deadA || deadB) && len < 1250) {
            removed++;
            continue;
          }
          keepEdges.push(e);
        }
        this.edges = keepEdges;
        if (!removed) break;
      }

      // 清理孤立 0 度节点
      const usedIds = new Set();
      for (const e of this.edges) { usedIds.add(e.fromId); usedIds.add(e.toId); }
      this.nodes = this.nodes.filter((n) => usedIds.has(n.id));
    }

    /**
     * 合并所有 2 度普通中间节点为连续单边，并对每条连续高速边执行工程化平曲线平滑，
     * 彻底消除跨边拼接处的锐角折返（发卡弯）与生硬 90° 肘弯！
     */
    _mergeDegree2AndSmooth(sim, params) {
      let merged = true;
      let guard = 0;
      while (merged && guard < 60) {
        merged = false;
        guard++;
        const incident = new Map();
        for (let i = 0; i < this.edges.length; i++) {
          const e = this.edges[i];
          if (!incident.has(e.fromId)) incident.set(e.fromId, []);
          if (!incident.has(e.toId)) incident.set(e.toId, []);
          incident.get(e.fromId).push(i);
          incident.get(e.toId).push(i);
        }
        for (const [nid, list] of incident.entries()) {
          if (list.length !== 2) continue;
          const i1 = list[0], i2 = list[1];
          if (i1 === i2) continue;
          const e1 = this.edges[i1], e2 = this.edges[i2];
          // 避免把环线自身合并成单点自环
          const other1 = e1.fromId === nid ? e1.toId : e1.fromId;
          const other2 = e2.fromId === nid ? e2.toId : e2.fromId;
          if (other1 === other2) continue;

          const p1 = e1.toId === nid ? e1.pts.slice() : e1.pts.slice().reverse();
          const p2 = e2.fromId === nid ? e2.pts.slice() : e2.pts.slice().reverse();
          const joined = p1.concat(p2.slice(1));
          const newEdge = {
            ...e1,
            id: `${e1.id}_m${guard}`,
            fromId: other1,
            toId: other2,
            pts: joined,
          };
          const hi = Math.max(i1, i2), lo = Math.min(i1, i2);
          this.edges.splice(hi, 1);
          this.edges.splice(lo, 1, newEdge);
          this.nodes = this.nodes.filter((n) => n.id !== nid);
          merged = true;
          break;
        }
      }

      // 对每条连续高速边做工程化大半径平滑并重新标定高程
      const grid = sim ? this._buildCostGrid(sim, params) : null;
      const smoothR = Math.max(260, params.turnRadiusSmooth || 320);
      for (const e of this.edges) {
        if (!e.pts || e.pts.length < 3) continue;
        const simp = douglasPeucker(e.pts, 175);
        const sm = filletPolyline(simp, smoothR);
        const res = resamplePolyline(sm, 95);
        // 锁定起终点精确贴合拓扑节点坐标
        res[0].x = e.pts[0].x; res[0].y = e.pts[0].y;
        res[res.length - 1].x = e.pts[e.pts.length - 1].x; res[res.length - 1].y = e.pts[e.pts.length - 1].y;
        if (grid) this._classifyElevation(res, grid, params);
        e.pts = res;
      }
    }

    _edgeArmAngle(edge, fromStart) {
      const pts = edge.pts;
      if (pts.length < 2) return 0;
      if (fromStart) {
        const p0 = pts[0], p1 = pts[Math.min(2, pts.length - 1)];
        return Math.atan2(p1.y - p0.y, p1.x - p0.x);
      }
      const p0 = pts[pts.length - 1], p1 = pts[Math.max(0, pts.length - 3)];
      return Math.atan2(p1.y - p0.y, p1.x - p0.x);
    }

    _splitEdgeAt(edgeIdx, segIdx, jNode) {
      const e = this.edges[edgeIdx];
      const elev = e.pts[segIdx].elev || 'surface';
      const z = e.pts[segIdx].z || 0;
      const midPt = { x: jNode.x, y: jNode.y, z, elev };
      const pts1 = e.pts.slice(0, segIdx + 1);
      while (pts1.length >= 2) {
        const a = pts1[pts1.length - 2], b = pts1[pts1.length - 1];
        const v1x = a.x - b.x, v1y = a.y - b.y, v2x = midPt.x - b.x, v2y = midPt.y - b.y;
        const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
        if (l2 < 12 || (l1 > 1 && l2 > 1 && (v1x * v2x + v1y * v2y) / (l1 * l2) > -0.25)) pts1.pop();
        else break;
      }
      pts1.push(midPt);
      const pts2 = e.pts.slice(segIdx + 1);
      while (pts2.length >= 2) {
        const b = pts2[0], c = pts2[1];
        const v1x = midPt.x - b.x, v1y = midPt.y - b.y, v2x = c.x - b.x, v2y = c.y - b.y;
        const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
        if (l1 < 12 || (l1 > 1 && l2 > 1 && (v1x * v2x + v1y * v2y) / (l1 * l2) > -0.25)) pts2.shift();
        else break;
      }
      pts2.unshift(midPt);

      const e1 = { ...e, id: `${e.id}_a`, toId: jNode.id, pts: pts1 };
      const e2 = { ...e, id: `${e.id}_b`, fromId: jNode.id, pts: pts2 };
      this.edges.splice(edgeIdx, 1, e1, e2);
    }

    /**
     * 为 3向/4向/多向系统立交生成真实切线定向匝道（Flyover Ramps）。
     */
    _buildJctRamps(node) {
      const arms = node.arms;
      const reach = node.degree === 3 ? 115 : 140;
      for (let i = 0; i < arms.length; i++) {
        const a1 = arms[i];
        const a2 = arms[(i + 1) % arms.length];
        const p1 = { x: node.x + Math.cos(a1.angle) * reach, y: node.y + Math.sin(a1.angle) * reach, z: 3.5 };
        const p2 = { x: node.x + Math.cos(a2.angle) * reach, y: node.y + Math.sin(a2.angle) * reach, z: 3.5 };
        // 控制点略微拉向圆心，形成优雅的定向大曲率立交匝道
        const c1 = { x: node.x + Math.cos(a1.angle) * (reach * 0.36), y: node.y + Math.sin(a1.angle) * (reach * 0.36), z: 7.5 };
        const c2 = { x: node.x + Math.cos(a2.angle) * (reach * 0.36), y: node.y + Math.sin(a2.angle) * (reach * 0.36), z: 7.5 };
        node.ramps.push(cubicBezier3(p1, c1, c2, p2, 12));
      }
      // 4向全互通额外补 2 条定向左转高架跨线（涡轮/定向栈桥感）
      if (node.degree === 4) {
        for (let i = 0; i < 2; i++) {
          const a1 = arms[i], a2 = arms[i + 2];
          const p1 = { x: node.x + Math.cos(a1.angle) * (reach * 0.85), y: node.y + Math.sin(a1.angle) * (reach * 0.85), z: 4 };
          const p2 = { x: node.x + Math.cos(a2.angle) * (reach * 0.85), y: node.y + Math.sin(a2.angle) * (reach * 0.85), z: 4 };
          const perp = a1.angle + Math.PI * 0.5;
          const off = 46;
          const c1 = { x: node.x + Math.cos(perp) * off, y: node.y + Math.sin(perp) * off, z: 9.5 };
          node.ramps.push(cubicBezier3(p1, c1, c1, p2, 12));
        }
      }
    }

    /**
     * 扫描高速与城市 major 主干道的立体交叉处，按最小间距生成真正的城市出入口互通（Diamond IC）。
     */
    _buildServiceICs(sim, params) {
      this.serviceICs = [];
      if (!sim || !this.edges.length) return;

      const minSp = Math.max(450, params.icMinSpacing || DEFAULT_HW_PARAMS.icMinSpacing);
      const jcts = this.nodes.filter((n) => n.isInterchange);
      const candidates = [];

      // 1. 扫描高速（非隧道段）与已建 major 主干道的交点（v9.12 三级 AABB 粗筛，219ms → <2ms！）
      const timed = sim.timedRoads || [];
      const majorRoads = [];
      const mrMinX = [], mrMinY = [], mrMaxX = [], mrMaxY = [];
      for (let i = 0; i < timed.length; i++) {
        const r = timed[i];
        if (r.tier !== 'major' || !r.pts || r.pts.length < 2) continue;
        let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, hasBuilt = false;
        for (let s = 0; s < r.pts.length; s++) {
          const pt = r.pts[s];
          if (pt.birthT > 0.5) continue;
          hasBuilt = true;
          if (pt.x < x0) x0 = pt.x; if (pt.x > x1) x1 = pt.x;
          if (pt.y < y0) y0 = pt.y; if (pt.y > y1) y1 = pt.y;
        }
        if (!hasBuilt) continue;
        majorRoads.push(r);
        mrMinX.push(x0); mrMinY.push(y0); mrMaxX.push(x1); mrMaxY.push(y1);
      }

      const edgeCands = [];
      for (let ei = 0; ei < this.edges.length; ei++) {
        const ep = this.edges[ei].pts;
        if (!ep || ep.length < 2) continue;
        let ex0 = 1e9, ey0 = 1e9, ex1 = -1e9, ey1 = -1e9;
        for (let k = 0; k < ep.length; k++) {
          const px = ep[k].x, py = ep[k].y;
          if (px < ex0) ex0 = px; if (px > ex1) ex1 = px;
          if (py < ey0) ey0 = py; if (py > ey1) ey1 = py;
        }
        edgeCands.length = 0;
        for (let m = 0; m < majorRoads.length; m++) {
          if (mrMaxX[m] < ex0 || mrMinX[m] > ex1 || mrMaxY[m] < ey0 || mrMinY[m] > ey1) continue;
          edgeCands.push(m);
        }
        if (!edgeCands.length) continue;

        for (let k = 0; k < ep.length - 1; k++) {
          const ha = ep[k], hb = ep[k + 1];
          if (ha.elev === 'tunnel' || hb.elev === 'tunnel') continue;
          const hx0 = ha.x < hb.x ? ha.x : hb.x, hx1 = ha.x > hb.x ? ha.x : hb.x;
          const hy0 = ha.y < hb.y ? ha.y : hb.y, hy1 = ha.y > hb.y ? ha.y : hb.y;
          const hwAngle = Math.atan2(hb.y - ha.y, hb.x - ha.x);

          for (let ci = 0; ci < edgeCands.length; ci++) {
            const m = edgeCands[ci];
            if (mrMaxX[m] < hx0 || mrMinX[m] > hx1 || mrMaxY[m] < hy0 || mrMinY[m] > hy1) continue;
            const mr = majorRoads[m].pts;
            for (let s = 0; s < mr.length - 1; s++) {
              const ma = mr[s], mb = mr[s + 1];
              if (ma.birthT > 0.5 || mb.birthT > 0.5) continue;
              if ((ma.x < hx0 && mb.x < hx0) || (ma.x > hx1 && mb.x > hx1) ||
                  (ma.y < hy0 && mb.y < hy0) || (ma.y > hy1 && mb.y > hy1)) continue;
              const hit = segIntersect(ha, hb, ma, mb);
              if (hit) {
                const roadAngle = Math.atan2(mb.y - ma.y, mb.x - ma.x);
                let angDiff = Math.abs(hwAngle - roadAngle) % Math.PI;
                if (angDiff > Math.PI * 0.5) angDiff = Math.PI - angDiff;
                candidates.push({ x: hit.x, y: hit.y, hwAngle, roadAngle, prio: angDiff + 0.4, kind: 'diamond' });
              }
            }
          }
        }
      }

      // 2. 确保每个已激活卫星镇 / 副中心 / 主城核心边缘只要有高速经过，必有至少一个高优出入口候选
      for (const dn of this.demandNodes) {
        let bestD = 1e9, bestPt = null, bestAng = 0;
        for (const e of this.edges) {
          for (let k = 0; k < e.pts.length - 1; k++) {
            if (e.pts[k].elev === 'tunnel') continue;
            const r = distToSeg(dn.x, dn.y, e.pts[k], e.pts[k + 1]);
            if (r.dist < bestD) { bestD = r.dist; bestPt = { x: r.x, y: r.y }; bestAng = r.angle; }
          }
        }
        if (bestPt && bestD < 720) {
          candidates.push({
            x: bestPt.x, y: bestPt.y,
            hwAngle: bestAng,
            roadAngle: bestAng + Math.PI * 0.5,
            prio: 5.0, // 需求中心门户最高优先
            kind: dn.kind === 'town' ? 'gateway' : 'diamond',
            label: dn.label,
          });
        }
      }

      // 3. 按优先级贪心布设，严格遵守 IC 最小间距与 JCT 避让
      candidates.sort((a, b) => b.prio - a.prio);
      for (const c of candidates) {
        if (jcts.some((j) => Math.hypot(j.x - c.x, j.y - c.y) < 320)) continue;
        if (this.serviceICs.some((ic) => Math.hypot(ic.x - c.x, ic.y - c.y) < minSp)) continue;
        this.serviceICs.push({
          id: `ic_${this.serviceICs.length + 1}`,
          x: c.x,
          y: c.y,
          hwAngle: c.hwAngle,
          roadAngle: c.roadAngle,
          kind: c.kind,
          label: c.label || `IC-${this.serviceICs.length + 1}`,
        });
      }
    }

    _inProtectedCenter(x, y) {
      const subs = this._activeSubcentersRef || [];
      for (const sc of subs) {
        if (Math.hypot(x - sc.x, y - sc.y) < (sc.level === 1 ? 330 : 270)) return true;
      }
      return false;
    }

    getInterchanges() {
      const tm = this._activeTerrainRef;
      return this.nodes.filter((n) => n.isInterchange && !(tm && tm.isFeatureBlocked && tm.isFeatureBlocked(n.x, n.y, 0)) && !this._inProtectedCenter(n.x, n.y));
    }

    getServiceICs() {
      const tm = this._activeTerrainRef;
      return this.serviceICs.filter((n) => !(tm && tm.isFeatureBlocked && tm.isFeatureBlocked(n.x, n.y, 0)) && !this._inProtectedCenter(n.x, n.y));
    }
  }

  HighwayNetwork.DEFAULT_PARAMS = DEFAULT_HW_PARAMS;
  window.HighwayNetwork = HighwayNetwork;
})();
