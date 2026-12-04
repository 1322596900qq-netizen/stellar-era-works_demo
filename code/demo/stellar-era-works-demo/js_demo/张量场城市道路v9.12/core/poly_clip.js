/**
 * @file core/poly_clip.js
 * @description 2D 计算几何与敞田制不规则多边形剖分库：
 * 提供 Sutherland-Hodgman 半平面裁剪、Voronoi 单元剖分、障碍物切线避让、曲线道路/河流切分、
 * 耕作主地块（Furlong）纵横交错拆分、敞田条田（Selion）长宽比控制切片与地形微弯轮廓生成。
 * @version 4.5.0
 */
(function () {
  /**
   * 使用鞋带公式（Shoelace Formula）计算简单多边形的面积。
   * @param {Array<{x: number, y: number}>} pts - 多边形顶点列表
   * @returns {number} 非负多边形面积（平方世界单位）
   */
  function polyArea(pts) {
    if (!pts || pts.length < 3) return 0;
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      a += p.x * q.y - q.x * p.y;
    }
    return Math.abs(a) * 0.5;
  }

  /**
   * 计算多边形顶点的算术质心（几何中心近似）。
   * @param {Array<{x: number, y: number}>} pts - 多边形顶点列表
   * @returns {{x: number, y: number}} 质心坐标
   */
  function polyCentroid(pts) {
    if (!pts || !pts.length) return { x: 0, y: 0 };
    let x = 0, y = 0;
    for (let i = 0; i < pts.length; i++) { x += pts[i].x; y += pts[i].y; }
    return { x: x / pts.length, y: y / pts.length };
  }

  /**
   * Sutherland-Hodgman 半平面多边形裁剪，保留满足 (p - origin) · normal >= 0 一侧的多边形区域。
   * @param {Array<{x: number, y: number}>} poly - 待裁剪凸/简单多边形
   * @param {number} ox - 裁剪直线经过的基准点 X 坐标
   * @param {number} oy - 裁剪直线经过的基准点 Y 坐标
   * @param {number} nx - 保留侧单位法向量 X 分量
   * @param {number} ny - 保留侧单位法向量 Y 分量
   * @returns {Array<{x: number, y: number}>} 裁剪后的新多边形顶点列表
   */
  function clipPolyByHalfPlane(poly, ox, oy, nx, ny) {
    if (!poly || poly.length < 3) return [];
    const out = [];
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % n];
      const da = (a.x - ox) * nx + (a.y - oy) * ny;
      const db = (b.x - ox) * nx + (b.y - oy) * ny;
      if (da >= 0) {
        out.push(a);
        if (db < 0) {
          const t = da / (da - db);
          out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
        }
      } else if (db >= 0) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    return out;
  }

  /**
   * 将凸多边形每条边沿内法线均匀内缩指定边距（用于生成田埂、草埂或石墙内界）。
   * @param {Array<{x: number, y: number}>} poly - 输入凸多边形
   * @param {number} margin - 内缩距离（正数内缩，负数外扩）
   * @returns {Array<{x: number, y: number}>} 内缩后的多边形，若退化为空则返回 []
   */
  function insetConvexPoly(poly, margin) {
    if (!poly || poly.length < 3) return poly || [];
    const c = polyCentroid(poly);
    let cur = poly.slice();
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      let nx = -dy / len, ny = dx / len;
      if ((c.x - a.x) * nx + (c.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
      cur = clipPolyByHalfPlane(cur, a.x + nx * margin, a.y + ny * margin, nx, ny);
      if (cur.length < 3) return [];
    }
    return cur;
  }

  /**
   * 通过半平面交集精确计算给定站点集合中第 idx 个站点的 Voronoi 凸多边形单元。
   * @param {Array<{x: number, y: number}>} sites - 全部 Voronoi 站点列表
   * @param {number} idx - 目标站点索引
   * @param {{halfW: number, halfH: number}} bounds - 世界矩形外包围盒半宽与半高
   * @returns {Array<{x: number, y: number}>} 该站点的 Voronoi 单元多边形
   */
  function computeVoronoiCell(sites, idx, bounds) {
    const s = sites[idx];
    let poly = [
      { x: -bounds.halfW, y: -bounds.halfH },
      { x: bounds.halfW, y: -bounds.halfH },
      { x: bounds.halfW, y: bounds.halfH },
      { x: -bounds.halfW, y: bounds.halfH },
    ];
    const others = [];
    for (let i = 0; i < sites.length; i++) {
      if (i === idx) continue;
      const o = sites[i];
      others.push({ o, d2: (o.x - s.x) ** 2 + (o.y - s.y) ** 2 });
    }
    others.sort((a, b) => a.d2 - b.d2);
    for (let i = 0; i < others.length; i++) {
      const o = others[i].o;
      const mx = (s.x + o.x) * 0.5, my = (s.y + o.y) * 0.5;
      const dx = s.x - o.x, dy = s.y - o.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      poly = clipPolyByHalfPlane(poly, mx, my, dx / len, dy / len);
      if (poly.length < 3) return [];
    }
    return poly;
  }

  /**
   * 沿障碍圆（如城镇核心、立交缓冲区、池塘、石墙）的切线半平面裁去多边形重叠部分。
   * @param {Array<{x: number, y: number}>} poly - 输入多边形
   * @param {number} ox - 障碍圆心 X 坐标
   * @param {number} oy - 障碍圆心 Y 坐标
   * @param {number} radius - 障碍退让半径
   * @returns {Array<{x: number, y: number}>} 避开障碍后的剩余多边形
   */
  function clipAwayFromCircle(poly, ox, oy, radius) {
    if (!poly || poly.length < 3) return [];
    const c = polyCentroid(poly);
    const dx = c.x - ox, dy = c.y - oy;
    const dist = Math.hypot(dx, dy);
    if (dist < radius * 0.75) return [];
    const nx = dx / (dist || 1), ny = dy / (dist || 1);
    return clipPolyByHalfPlane(poly, ox + nx * radius, oy + ny * radius, nx, ny);
  }

  /**
   * 用曲线（高速公路、货运公路、乡道或河流）将多边形切分为左右两块，并扣出道路半宽净空。
   * @param {Array<{x: number, y: number}>} poly - 输入大田多边形
   * @param {Array<{x: number, y: number}>} pts - 曲线折线点数组
   * @param {number} halfWidth - 道路/河流半宽净空
   * @returns {Array<Array<{x: number, y: number}>>} 切分后的 0~2 块有效多边形列表
   */
  function slicePolyByCurve(poly, pts, halfWidth) {
    if (!poly || poly.length < 3 || !pts || pts.length < 2) return [poly];
    const c = polyCentroid(poly);
    let bestD = 1e9, bestSeg = 0, bestProj = null;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const vx = b.x - a.x, vy = b.y - a.y;
      const l2 = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((c.x - a.x) * vx + (c.y - a.y) * vy) / l2));
      const px = a.x + t * vx, py = a.y + t * vy;
      const d = Math.hypot(c.x - px, c.y - py);
      if (d < bestD) { bestD = d; bestSeg = i; bestProj = { x: px, y: py }; }
    }
    let maxR = 0;
    for (let i = 0; i < poly.length; i++) {
      const d = Math.hypot(poly[i].x - c.x, poly[i].y - c.y);
      if (d > maxR) maxR = d;
    }
    if (bestD > maxR + halfWidth + 14) return [poly];

    const a = pts[bestSeg], b = pts[bestSeg + 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;

    const sideA = clipPolyByHalfPlane(poly, bestProj.x + nx * halfWidth, bestProj.y + ny * halfWidth, nx, ny);
    const sideB = clipPolyByHalfPlane(poly, bestProj.x - nx * halfWidth, bestProj.y - ny * halfWidth, -nx, -ny);
    const res = [];
    if (sideA.length >= 3 && polyArea(sideA) > 2200) res.push(sideA);
    if (sideB.length >= 3 && polyArea(sideB) > 2200) res.push(sideB);
    return res;
  }

  /**
   * 沿指定方向角 theta 测量多边形的局部包围盒跨度（长度、宽度与投影极值）。
   * @param {Array<{x: number, y: number}>} poly - 输入多边形
   * @param {number} theta - 主轴方向角（弧度）
   * @returns {{length: number, width: number, minU: number, maxU: number, minV: number, maxV: number}} 投影尺寸信息
   */
  function measurePolyAlongAxis(poly, theta) {
    const ux = Math.cos(theta), uy = Math.sin(theta);
    const vx = -uy, vy = ux;
    let minU = 1e9, maxU = -1e9, minV = 1e9, maxV = -1e9;
    for (let i = 0; i < poly.length; i++) {
      const pu = poly[i].x * ux + poly[i].y * uy;
      const pv = poly[i].x * vx + poly[i].y * vy;
      if (pu < minU) minU = pu; if (pu > maxU) maxU = pu;
      if (pv < minV) minV = pv; if (pv > maxV) maxV = pv;
    }
    return { length: maxU - minU, width: maxV - minV, minU, maxU, minV, maxV };
  }

  /**
   * 将超大主地块拆分为 1~2 块纵横/斜向交错的耕作主地块（Furlong），避免单向过度拉伸。
   * @param {Array<{x: number, y: number}>} poly - 原始大田凸多边形
   * @param {number} baseTheta - 基准农业张量方向角（弧度）
   * @param {number} maxFurlongLen - 单块主地块允许的最大长度阈值
   * @param {function(): number} rng - 确定性随机数函数
   * @returns {Array<{poly: Array<{x: number, y: number}>, theta: number, isCorner: boolean}>} 拆分后的主地块列表
   */
  function splitMacroIntoInterlockingFurlongs(poly, baseTheta, maxFurlongLen, rng) {
    const m = measurePolyAlongAxis(poly, baseTheta);
    const area = polyArea(poly);
    if (area < 34000 && m.length <= maxFurlongLen && m.width <= maxFurlongLen) {
      return [{ poly, theta: baseTheta, isCorner: area < 15000 }];
    }

    const splitAlongU = m.length >= m.width;
    const axisAngle = splitAlongU ? baseTheta : baseTheta + Math.PI * 0.5;
    const ax = Math.cos(axisAngle), ay = Math.sin(axisAngle);
    const minA = splitAlongU ? m.minU : m.minV;
    const maxA = splitAlongU ? m.maxU : m.maxV;
    const midA = minA + (maxA - minA) * (0.43 + rng() * 0.14);
    const gap = 3.2;

    const p1 = clipPolyByHalfPlane(poly, ax * (midA - gap * 0.5), ay * (midA - gap * 0.5), -ax, -ay);
    const p2 = clipPolyByHalfPlane(poly, ax * (midA + gap * 0.5), ay * (midA + gap * 0.5), ax, ay);

    const out = [];
    if (p1.length >= 3 && polyArea(p1) > 4500) {
      out.push({ poly: p1, theta: baseTheta, isCorner: polyArea(p1) < 14000 });
    }
    if (p2.length >= 3 && polyArea(p2) > 4500) {
      const rot = rng() < 0.65 ? (Math.PI * 0.5) : ((rng() < 0.5 ? 1 : -1) * (0.65 + rng() * 0.45));
      out.push({ poly: p2, theta: baseTheta + rot, isCorner: polyArea(p2) < 14000 });
    }
    return out.length ? out : [{ poly, theta: baseTheta, isCorner: false }];
  }

  /**
   * 在单块耕作主地块（Furlong）内部按长宽比规范切分批量平行条田（Selions）。
   * - 现代机械化农田：2~4 块宽大规整条块
   * - 领主自营地：2~3 块宽大田块
   * - 中世纪佃农份地：4~7 条平行条田（平地 6:1~15:1，坡地/边角自动缩短加宽）
   * @param {Array<{x: number, y: number}>} poly - 耕作主地块多边形
   * @param {number} theta - 犁沟主方向角（弧度）
   * @param {{tenure: string, slope?: number, isCorner?: boolean, isModern?: boolean}} opts - 权属、坡度与时代参数
   * @param {function(): number} rng - 确定性随机数函数
   * @returns {Array<{poly: Array<{x: number, y: number}>, theta: number, length: number, width: number, aspectRatio: number}>} 条田列表
   */
  function sliceFurlongIntoSelions(poly, theta, opts, rng) {
    if (!poly || poly.length < 3) return [];
    const { tenure, slope = 0, isCorner = false, isModern = false } = opts;

    let useTheta = theta;
    let m = measurePolyAlongAxis(poly, useTheta);
    if (m.length < m.width * 0.68) {
      useTheta = theta + Math.PI * 0.5;
      m = measurePolyAlongAxis(poly, useTheta);
    }

    const vx = -Math.sin(useTheta), vy = Math.cos(useTheta);
    const effLen = Math.max(60, m.length * 0.90);
    const spanV = m.maxV - m.minV;

    let count;
    let balkGap;
    if (tenure === 'demesne') {
      count = Math.max(2, Math.min(3, Math.round(spanV / 75)));
      balkGap = 2.0;
    } else if (isModern) {
      count = Math.max(2, Math.min(4, Math.round(spanV / 82)));
      balkGap = 2.6;
    } else {
      const isSlopeOrCorner = slope > 0.28 || isCorner || effLen < 145;
      const targetRatio = isSlopeOrCorner ? (4.5 + rng() * 2.0) : (7.8 + rng() * 3.2);
      const idealW = Math.max(24, effLen / targetRatio);
      const rawCnt = Math.round(spanV / idealW);
      count = isSlopeOrCorner
        ? Math.max(2, Math.min(4, rawCnt))
        : Math.max(4, Math.min(7, rawCnt));
      balkGap = 1.6;
    }

    const exactW = spanV / count;
    const rawStrips = [];
    for (let i = 0; i < count; i++) {
      const v0 = m.minV + i * exactW + balkGap * 0.5;
      const v1 = m.minV + (i + 1) * exactW - balkGap * 0.5;
      if (v1 - v0 < 10) continue;
      let sp = clipPolyByHalfPlane(poly, vx * v0, vy * v0, vx, vy);
      sp = clipPolyByHalfPlane(sp, vx * v1, vy * v1, -vx, -vy);
      if (sp.length < 3) continue;
      const sm = measurePolyAlongAxis(sp, useTheta);
      const ar = sm.length / Math.max(1, sm.width);
      if (polyArea(sp) < 420 || ar > 15.0) continue;
      rawStrips.push({ poly: sp, theta: useTheta, length: sm.length, width: sm.width, aspectRatio: ar });
    }
    return rawStrips;
  }

  /**
   * 利用低频 FBM 噪声对多边形外边界做细分与微弯扰动，模拟跟随自然地形起伏的田界轮廓。
   * @param {Array<{x: number, y: number}>} poly - 原始直线边多边形
   * @param {number} seed - 噪声随机种子
   * @param {number} [amp=7.5] - 边缘最大法向弯曲振幅
   * @returns {Array<{x: number, y: number}>} 细分弯曲后的新多边形顶点列表
   */
  function bendPolyEdgesByTerrain(poly, seed, amp = 7.5) {
    if (!poly || poly.length < 3) return poly || [];
    const out = [];
    const noiseApi = window.FarmNoise || window.TensorNoise;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const segs = Math.max(1, Math.min(5, Math.floor(len / 60)));
      const nx = -(b.y - a.y) / (len || 1), ny = (b.x - a.x) / (len || 1);
      for (let s = 0; s < segs; s++) {
        const t = s / segs;
        let px = a.x + (b.x - a.x) * t;
        let py = a.y + (b.y - a.y) * t;
        if (s > 0 && noiseApi) {
          const n = noiseApi.fbm2D((px + 5000) * 0.007, (py + 5000) * 0.007, seed + 401, 2) - 0.5;
          const fade = Math.sin(t * Math.PI);
          px += nx * n * amp * 2 * fade;
          py += ny * n * amp * 2 * fade;
        }
        out.push({ x: px, y: py });
      }
    }
    return out;
  }

  /**
   * 判定点 (px, py) 是否位于凸多边形内部（基于边叉积同号测试）。
   * @param {number} px - 待测点 X 坐标
   * @param {number} py - 待测点 Y 坐标
   * @param {Array<{x: number, y: number}>} poly - 凸多边形顶点列表
   * @returns {boolean} 点在多边形内部或边上时返回 true
   */
  function pointInConvexPoly(px, py, poly) {
    if (!poly || poly.length < 3) return false;
    let sign = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const cross = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
      if (Math.abs(cross) < 1e-6) continue;
      const s = cross > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (sign !== s) return false;
    }
    return true;
  }

  window.PolyClip = {
    polyArea,
    polyCentroid,
    clipPolyByHalfPlane,
    insetConvexPoly,
    computeVoronoiCell,
    clipAwayFromCircle,
    slicePolyByCurve,
    measurePolyAlongAxis,
    splitMacroIntoInterlockingFurlongs,
    sliceFurlongIntoSelions,
    bendPolyEdgesByTerrain,
    pointInConvexPoly,
  };
})();
