/**
 * @file js/asset_library_v2.js
 * @description 《星纪工厂》上海现代建筑实验 V2.0 — 20 套精细化 3D 资产组件库
 *   对标 建设v7.1 中世纪精细度标准：
 *   - 现代建筑告别光板方块：每栋 45–110 个实体部件（基座门厅、雨棚、内凹玻璃窗格与窗框、凸出阳台栏杆、结构壁柱、女儿墙压顶、屋顶机房/HVAC/水箱/太阳能板）
 *   - 道路高架精细化：倒梯形箱梁 + T型花瓶墩 + 白色虚线车道标线 + 中央防撞带 + 两侧防撞护栏 + 路灯杆
 *   - 交通载具精细化：独立轮毂轮胎 + 前后挡风玻璃 + 车顶座舱 + 前大灯/红尾灯
 *   - 全量通过 mergeColoredParts 合批为单一 BufferGeometry，支持城市沙盘 InstancedMesh 与组件图鉴单品检视双模式复用
 */
(function () {
  window.Diorama3D = window.Diorama3D || {};

  function box(w, h, d, x, y, z, ry = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    return g;
  }

  function cyl(rt, rb, h, segs, x, y, z, rx = 0, rz = 0) {
    const g = new THREE.CylinderGeometry(rt, rb, h, segs);
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    return g;
  }

  function cone(r, h, segs, x, y, z, ry = 0) {
    const g = new THREE.ConeGeometry(r, h, segs);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    return g;
  }

  /**
   * 通用立面细节生成器：在建筑四周批量生成真实凸起窗框 + 深蓝灰玻璃窗 + 窗台线 + 层间腰线
   */
  function pushFacadeWindows(parts, cx, cz, w, d, yStart, floors, floorH, colsW, colsD, opts = {}) {
    const { srgb } = window.Diorama3D;
    const glassCol = srgb(opts.glassHex || 0x4b6a82);
    const warmGlass = srgb(opts.warmHex || 0xd6b87c);
    const frameCol = srgb(opts.frameHex || 0xf3eee3);
    const ledgeCol = srgb(opts.ledgeHex || 0xcfc7b8);
    const winH = floorH * (opts.winHRatio || 0.52);

    for (let f = 0; f < floors; f++) {
      const fy = yStart + f * floorH + floorH * 0.52;
      // 层间水平腰线
      if (opts.withLedge !== false) {
        parts.push({ geo: box(w + 0.14, 0.12, d + 0.14, cx, yStart + f * floorH, cz), color: ledgeCol });
      }
      // 前后立面窗格 (+Z / -Z)
      const stepW = (w * 0.84) / Math.max(1, colsW);
      const winW = stepW * 0.62;
      for (let c = 0; c < colsW; c++) {
        const wx = cx - w * 0.42 + (c + 0.5) * stepW;
        for (const sz of [-1, 1]) {
          const wz = cz + sz * (d * 0.5 + 0.04);
          const isWarm = ((f * 7 + c * 3 + (sz > 0 ? 1 : 0)) % 5 === 0);
          parts.push({ geo: box(winW, winH, 0.08, wx, fy, wz), color: isWarm ? warmGlass : glassCol });
          // 窗台板
          parts.push({ geo: box(winW + 0.10, 0.09, 0.16, wx, fy - winH * 0.54, wz + sz * 0.03), color: frameCol });
        }
      }
      // 左右立面窗格 (+X / -X)
      const stepD = (d * 0.84) / Math.max(1, colsD);
      const winD = stepD * 0.62;
      for (let c = 0; c < colsD; c++) {
        const wz = cz - d * 0.42 + (c + 0.5) * stepD;
        for (const sx of [-1, 1]) {
          const wx = cx + sx * (w * 0.5 + 0.04);
          const isWarm = ((f * 5 + c * 11 + (sx > 0 ? 2 : 0)) % 6 === 0);
          parts.push({ geo: box(0.08, winH, winD, wx, fy, wz), color: isWarm ? warmGlass : glassCol });
          parts.push({ geo: box(0.16, 0.09, winD + 0.10, wx + sx * 0.03, fy - winH * 0.54, wz), color: frameCol });
        }
      }
    }
  }

  /**
   * 通用屋顶设备生成器：女儿墙压顶 + 电梯机房 + HVAC 空调外机 + 水箱/管道
   */
  function pushRooftopDetails(parts, cx, cz, w, d, yTop, opts = {}) {
    const { srgb } = window.Diorama3D;
    const parapetCol = srgb(opts.parapetHex || 0xeae4d7);
    const roofSlabCol = srgb(0xb8b2a6);
    const mechCol = srgb(0xd5d0c6);
    const hvacCol = srgb(0x8c959e);
    const pipeCol = srgb(0x6c747c);

    // 深灰屋面底板
    parts.push({ geo: box(w - 0.24, 0.12, d - 0.24, cx, yTop + 0.06, cz), color: roofSlabCol });
    // 四周女儿墙
    const ph = opts.parapetH || 0.36;
    parts.push({ geo: box(w + 0.08, ph, 0.20, cx, yTop + ph * 0.5, cz + d * 0.5 - 0.06), color: parapetCol });
    parts.push({ geo: box(w + 0.08, ph, 0.20, cx, yTop + ph * 0.5, cz - d * 0.5 + 0.06), color: parapetCol });
    parts.push({ geo: box(0.20, ph, d - 0.24, cx + w * 0.5 - 0.06, yTop + ph * 0.5, cz), color: parapetCol });
    parts.push({ geo: box(0.20, ph, d - 0.24, cx - w * 0.5 + 0.06, yTop + ph * 0.5, cz), color: parapetCol });

    // 电梯机房
    const mw = w * 0.32, md = d * 0.30, mh = opts.mechH || 0.95;
    parts.push({ geo: box(mw, mh, md, cx - w * 0.16, yTop + mh * 0.5, cz - d * 0.12), color: mechCol });
    parts.push({ geo: box(mw + 0.12, 0.12, md + 0.12, cx - w * 0.16, yTop + mh + 0.06, cz - d * 0.12), color: parapetCol });

    // 两台 HVAC 空调冷机 + 顶部风扇口
    for (let i = 0; i < 2; i++) {
      const hx = cx + w * 0.22;
      const hz = cz - d * 0.16 + i * (d * 0.32);
      parts.push({ geo: box(w * 0.18, 0.42, d * 0.20, hx, yTop + 0.21, hz), color: hvacCol });
      parts.push({ geo: cyl(w * 0.06, w * 0.06, 0.10, 8, hx, yTop + 0.44, hz), color: pipeCol });
    }
    if (opts.withAntenna) {
      parts.push({ geo: cyl(0.03, 0.06, 1.8, 6, cx - w * 0.16, yTop + mh + 0.9, cz - d * 0.12), color: pipeCol });
    }
  }

  /**
   * 构造 20 套精细资产目录（归一化用于城市 InstancedMesh，同时也支持独立原比例展示）
   */
  function buildAssetCatalog() {
    const { srgb, mergeColoredParts } = window.Diorama3D;
    const catalog = [];

    const partMetric = (g) => {
      if (!g.boundingBox) g.computeBoundingBox();
      const s = new THREE.Vector3();
      g.boundingBox.getSize(s);
      return (s.x + 0.05) * (s.y + 0.05) * (s.z + 0.05);
    };
    const countTris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

    const register = (id, name, category, dims, details, parts, matKey = 'cityClay', cityScale = 1.0) => {
      const geoHigh = mergeColoredParts(parts);
      const ranked = parts.map((item, idx) => ({ item, idx, vol: partMetric(item.geo) }));
      const byVol = ranked.slice().sort((a, b) => b.vol - a.vol);
      const medKeep = new Set(byVol.slice(0, Math.max(3, Math.ceil(parts.length * 0.55))).map(x => x.idx));
      const lowKeep = new Set(byVol.slice(0, Math.max(2, Math.ceil(parts.length * 0.24))).map(x => x.idx));
      const medParts = parts.filter((_, idx) => medKeep.has(idx));
      const lowParts = parts.filter((_, idx) => lowKeep.has(idx));
      const geoMed = mergeColoredParts(medParts);
      const geoLow = mergeColoredParts(lowParts);

      catalog.push({
        id,
        name,
        category,
        dims,
        details,
        partCount: parts.length,
        geo: geoHigh,
        lods: {
          high: { geo: geoHigh, partCount: parts.length, triangles: Math.round(countTris(geoHigh)) },
          medium: { geo: geoMed, partCount: medParts.length, triangles: Math.round(countTris(geoMed)) },
          low: { geo: geoLow, partCount: lowParts.length, triangles: Math.round(countTris(geoLow)) },
        },
        matKey,
        cityScale,
      });
    };

    // ==================== 一、现代建筑群（6 套，对标中世纪细致等级） ====================

    // 1. 退台现代公寓楼
    {
      const p = [];
      const wallA = srgb(0xe8e1d3), wallB = srgb(0xdcd3c3), stone = srgb(0x9a958b), rail = srgb(0x5b6670), green = srgb(0x5c9c36);
      // 石材基座 + 入户门厅 + 挑檐雨棚 + 台阶
      p.push({ geo: box(6.2, 1.4, 5.4, 0, 0.7, 0), color: stone });
      p.push({ geo: box(1.8, 1.1, 0.25, 0, 0.58, 2.75), color: srgb(0x3a556a) }); // 大堂玻璃门
      p.push({ geo: box(2.4, 0.16, 0.9, 0, 1.28, 3.05), color: srgb(0x6b747d) }); // 入口雨棚
      p.push({ geo: box(2.2, 0.14, 0.6, 0, 0.07, 2.95), color: srgb(0xd4cec2) }); // 台阶
      // 底层主体 (4层)
      p.push({ geo: box(5.8, 4.8, 5.0, 0, 3.8, 0), color: wallA });
      pushFacadeWindows(p, 0, 0, 5.8, 5.0, 1.5, 4, 1.15, 4, 3);
      // 正面两列凸出阳台 + 栏杆
      for (const bx of [-1.45, 1.45]) {
        for (let f = 0; f < 4; f++) {
          const by = 1.55 + f * 1.15;
          p.push({ geo: box(1.5, 0.14, 0.65, bx, by, 2.82), color: wallB });
          p.push({ geo: box(1.5, 0.42, 0.08, bx, by + 0.26, 3.12), color: rail });
        }
      }
      // 上层退台体量 (2层) + 露台花槽绿植
      p.push({ geo: box(4.2, 2.4, 3.8, -0.5, 7.4, -0.3), color: wallB });
      pushFacadeWindows(p, -0.5, -0.3, 4.2, 3.8, 6.3, 2, 1.15, 3, 2);
      p.push({ geo: box(1.1, 0.35, 3.4, 2.1, 6.42, 0), color: stone });
      p.push({ geo: box(0.9, 0.36, 3.1, 2.1, 6.72, 0), color: green });
      // 屋顶女儿墙 + 电梯机房 + HVAC
      pushRooftopDetails(p, -0.5, -0.3, 4.2, 3.8, 8.6, { withAntenna: true });
      register('mod_stepped_apt', '01 退台现代公寓楼', '中高密现代', '6.2m × 5.4m × 10.2m',
        '石材门厅与入口雨棚、四面内凹双色玻璃窗与窗台线、8座凸出阳台栏杆、退台露台花槽及屋顶机房/HVAC冷机', p, 'cityClay');
    }

    // 2. 现代坡顶洋房/低密街区楼
    {
      const p = [];
      const wall = srgb(0xe6dfd0), trim = srgb(0xc8bfb0), stone = srgb(0x8e8a82), roofDark = srgb(0x4a525c), ridge = srgb(0x68727d);
      // 抬高石基 + 入口门廊立柱
      p.push({ geo: box(6.0, 0.9, 5.2, 0, 0.45, 0), color: stone });
      p.push({ geo: box(5.6, 3.6, 4.8, 0, 2.7, 0), color: wall });
      // 四角转角壁柱
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        p.push({ geo: box(0.42, 3.7, 0.42, sx * 2.75, 2.75, sz * 2.35), color: trim });
      }
      // 门廊与双柱
      p.push({ geo: box(1.9, 0.16, 1.0, 0, 2.25, 2.8), color: roofDark });
      p.push({ geo: cyl(0.10, 0.12, 1.4, 8, -0.78, 1.55, 3.1), color: trim });
      p.push({ geo: cyl(0.10, 0.12, 1.4, 8, 0.78, 1.55, 3.1), color: trim });
      p.push({ geo: box(1.1, 1.35, 0.14, 0, 1.58, 2.44), color: srgb(0x7c5c42) });
      // 3层精细窗户
      pushFacadeWindows(p, 0, 0, 5.6, 4.8, 1.0, 3, 1.15, 4, 3);
      // 挑檐檐口 + 四坡瓦顶 + 屋脊 + 2个老虎窗 + 砖砌烟囱
      p.push({ geo: box(6.3, 0.24, 5.5, 0, 4.62, 0), color: trim });
      const rf = cone(4.55, 2.2, 4, 0, 5.82, 0, Math.PI * 0.25);
      rf.scale(1.0, 1.0, 0.88);
      p.push({ geo: rf, color: roofDark });
      p.push({ geo: box(2.4, 0.22, 0.24, 0, 6.82, 0), color: ridge });
      for (const dx of [-1.2, 1.2]) {
        p.push({ geo: box(0.95, 0.85, 0.95, dx, 5.35, 1.55), color: wall });
        p.push({ geo: box(0.65, 0.50, 0.12, dx, 5.35, 2.05), color: srgb(0x4b6a82) });
        p.push({ geo: box(1.15, 0.16, 1.15, dx, 5.82, 1.55), color: roofDark });
      }
      p.push({ geo: box(0.58, 1.6, 0.58, 1.7, 6.2, -1.0), color: srgb(0x9a6554) });
      register('mod_pitched_villa', '02 现代坡顶洋房', '中高密现代', '6.3m × 5.5m × 7.0m',
        '石材台基与双柱门廊、四角壁柱、三层带窗台玻璃窗、挑檐深灰坡顶、双老虎窗与烟囱', p, 'cityClay');
    }

    // 3. L形现代合院商住楼
    {
      const p = [];
      const wallA = srgb(0xe5ded0), wallB = srgb(0xd8cfc0), shopCol = srgb(0x5a6570), awning = srgb(0xb85842);
      // 底层商业裙房 + 橱窗玻璃 + 遮阳篷
      p.push({ geo: box(6.6, 1.6, 6.2, 0, 0.8, 0), color: shopCol });
      for (let i = -2; i <= 2; i++) {
        p.push({ geo: box(1.0, 1.15, 0.12, i * 1.22, 0.78, 3.12), color: srgb(0x88b4cc) });
        p.push({ geo: box(1.08, 0.16, 0.55, i * 1.22, 1.42, 3.35), color: i % 2 === 0 ? awning : srgb(0xd8b468) });
      }
      // 主翼（后排 4层）+ 侧翼（左排 5层）形成 L 形合院
      p.push({ geo: box(6.2, 4.6, 2.6, 0, 3.9, -1.6), color: wallA });
      pushFacadeWindows(p, 0, -1.6, 6.2, 2.6, 1.7, 4, 1.1, 5, 2);
      p.push({ geo: box(2.8, 5.8, 5.8, -1.7, 4.5, 0), color: wallB });
      pushFacadeWindows(p, -1.7, 0, 2.8, 5.8, 1.7, 5, 1.1, 2, 4);
      // 二层内院露台花园
      p.push({ geo: box(3.0, 0.25, 3.0, 1.4, 1.72, 1.3), color: srgb(0x64a33b) });
      p.push({ geo: box(3.2, 0.32, 0.12, 1.4, 1.85, 2.85), color: srgb(0xd8d2c6) });
      // 屋顶设备
      pushRooftopDetails(p, -1.7, 0, 2.8, 5.8, 7.4, { mechH: 0.8 });
      pushRooftopDetails(p, 1.4, -1.6, 3.0, 2.6, 6.2, { mechH: 0.65 });
      register('mod_l_courtyard', '03 L形合院商住楼', '中高密现代', '6.6m × 6.2m × 8.4m',
        '沿街商业玻璃橱窗与彩色遮阳篷、双翼错层L形体量、二层内院花园露台、双屋顶女儿墙与设备间', p, 'cityClay');
    }

    // 4. 现代高密住宅塔楼
    {
      const p = [];
      const wall = srgb(0xded8cc), pier = srgb(0xc6beb0), darkBase = srgb(0x6e7680), crown = srgb(0xf0ebe0);
      // 挑高门厅基座 + 入口门廊
      p.push({ geo: box(5.4, 1.8, 5.2, 0, 0.9, 0), color: darkBase });
      p.push({ geo: box(2.2, 1.4, 0.18, 0, 0.72, 2.64), color: srgb(0x88b4cc) });
      p.push({ geo: box(2.8, 0.18, 0.95, 0, 1.52, 3.0), color: crown });
      // 10层高塔主体
      p.push({ geo: box(4.8, 10.6, 4.6, 0, 7.1, 0), color: wall });
      // 四角竖向结构大壁柱
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        p.push({ geo: box(0.65, 10.8, 0.65, sx * 2.25, 7.1, sz * 2.15), color: pier });
      }
      // 8层密集窗户与空调百叶凹槽
      pushFacadeWindows(p, 0, 0, 4.8, 4.6, 2.1, 8, 1.25, 3, 3);
      // 顶层镂空构架冠顶 + 屋顶冷却塔与避雷针
      pushRooftopDetails(p, 0, 0, 4.8, 4.6, 12.4, { parapetH: 0.45, mechH: 1.2, withAntenna: true });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        p.push({ geo: box(0.32, 1.4, 0.32, sx * 2.15, 13.1, sz * 2.05), color: crown });
      }
      p.push({ geo: box(4.7, 0.24, 0.28, 0, 13.85, 2.05), color: crown });
      p.push({ geo: box(4.7, 0.24, 0.28, 0, 13.85, -2.05), color: crown });
      p.push({ geo: box(0.28, 0.24, 4.4, 2.15, 13.85, 0), color: crown });
      p.push({ geo: box(0.28, 0.24, 4.4, -2.15, 13.85, 0), color: crown });
      register('mod_high_tower', '04 现代高密住宅塔楼', '中高密现代', '5.4m × 5.2m × 15.6m',
        '挑高门厅与雨棚、四角通高壁柱、8层四面规整窗格与层间腰线、顶层镂空构架冠顶及屋顶机房天线', p, 'cityClay');
    }

    // 5. 商业综合体裙房楼
    {
      const p = [];
      const wall = srgb(0xe2ddd2), glass = srgb(0x5c89a8), trim = srgb(0x3a6e9e), dark = srgb(0x555e68);
      // 宽体商业裙房 (2层) + 蓝色檐口灯带 + 竖向格栅
      p.push({ geo: box(7.2, 2.8, 6.4, 0, 1.4, 0), color: wall });
      p.push({ geo: box(7.5, 0.36, 6.7, 0, 2.9, 0), color: trim });
      pushFacadeWindows(p, 0, 0, 7.2, 6.4, 0.3, 2, 1.2, 5, 4, { glassHex: 0x6298ba });
      // 中庭玻璃塔体
      p.push({ geo: box(5.0, 4.2, 4.4, 0, 5.1, 0), color: glass });
      for (let i = -2; i <= 2; i++) {
        p.push({ geo: box(0.18, 4.3, 4.55, i * 1.05, 5.1, 0), color: wall });
      }
      for (let y = 3.6; y <= 6.8; y += 1.05) {
        p.push({ geo: box(5.15, 0.14, 4.55, 0, y, 0), color: wall });
      }
      // 屋顶采光玻璃顶棚 + HVAC 机组群
      p.push({ geo: box(3.2, 0.75, 2.6, 0, 7.55, 0), color: srgb(0x9bc4dc) });
      p.push({ geo: box(3.4, 0.16, 2.8, 0, 7.98, 0), color: dark });
      pushRooftopDetails(p, 0, 0, 5.0, 4.4, 7.2, { parapetH: 0.35, mechH: 0.65 });
      register('mod_comm_plaza', '05 商业综合体广场楼', '中高密现代', '7.5m × 6.7m × 8.6m',
        '双层宽体商业裙房与蓝色招牌檐口、竖向遮阳格栅幕墙中庭、屋顶采光玻璃顶棚与空调机组群', p, 'cityClay');
    }

    // 6. 双子连体板楼公寓
    {
      const p = [];
      const wallA = srgb(0xe8e2d5), wallB = srgb(0xd7cfc0), base = srgb(0x8c877d), solar = srgb(0x2d4d6e);
      p.push({ geo: box(6.8, 1.2, 4.6, 0, 0.6, 0), color: base });
      // 左楼 7层 + 右楼 5层 + 中间双层空中连廊
      p.push({ geo: box(2.8, 7.6, 4.2, -1.75, 5.0, 0), color: wallA });
      pushFacadeWindows(p, -1.75, 0, 2.8, 4.2, 1.4, 6, 1.18, 2, 3);
      p.push({ geo: box(2.8, 5.4, 4.2, 1.75, 3.9, 0), color: wallB });
      pushFacadeWindows(p, 1.75, 0, 2.8, 4.2, 1.4, 4, 1.18, 2, 3);
      // 空中连廊
      p.push({ geo: box(1.2, 1.4, 2.2, 0, 4.4, 0), color: srgb(0x5b829e) });
      p.push({ geo: box(1.2, 0.18, 2.4, 0, 5.15, 0), color: wallA });
      p.push({ geo: box(1.2, 0.18, 2.4, 0, 3.65, 0), color: wallA });
      // 左楼机房 + 右楼屋顶太阳能光伏板阵列
      pushRooftopDetails(p, -1.75, 0, 2.8, 4.2, 8.8, { parapetH: 0.34, mechH: 0.8 });
      pushRooftopDetails(p, 1.75, 0, 2.8, 4.2, 6.6, { parapetH: 0.34, mechH: 0.5 });
      for (let z = -1.1; z <= 1.1; z += 1.1) {
        const sp = new THREE.BoxGeometry(1.1, 0.08, 0.72);
        sp.rotateZ(-0.28);
        sp.translate(2.2, 6.92, z);
        p.push({ geo: sp, color: solar });
      }
      register('mod_twin_slab', '06 双子连体板楼', '中高密现代', '6.8m × 4.6m × 9.8m',
        '公共基座、高低错落双塔体量、中间玻璃空中连廊、六层规整窗带、屋顶机房与倾斜光伏板阵列', p, 'cityClay');
    }

    // ==================== 二、地标与风貌建筑（6 套） ====================

    // 7. 上海中心大厦
    {
      const p = [];
      const tiers = 18, totalH = 60.0, sh = totalH / tiers;
      const gA = srgb(0x7c97ab), gB = srgb(0x8ba5b8), rib = srgb(0x566f82);
      p.push({ geo: cyl(5.6, 5.9, 2.2, 12, 0, 1.1, 0), color: srgb(0x9fb2c0) });
      for (let i = 0; i < tiers; i++) {
        const t0 = i / tiers, t1 = (i + 1) / tiers;
        const r0 = 4.9 * (1 - t0 * 0.44), r1 = 4.9 * (1 - t1 * 0.44);
        const tw = t0 * Math.PI * 0.68;
        const seg = new THREE.CylinderGeometry(r1, r0, sh * 0.94, 9);
        seg.scale(1, 1, 0.86); seg.rotateY(tw); seg.translate(0, (i + 0.5) * sh, 0);
        p.push({ geo: seg, color: i % 2 === 0 ? gA : gB });
        if (i % 2 === 1 && i < tiers - 1) {
          const rg = new THREE.CylinderGeometry(r1 + 0.16, r1 + 0.16, 0.42, 9);
          rg.scale(1, 1, 0.86); rg.rotateY(tw); rg.translate(0, (i + 1) * sh, 0);
          p.push({ geo: rg, color: rib });
        }
      }
      const cr = new THREE.CylinderGeometry(2.1, 2.7, 3.4, 9);
      cr.scale(1, 1, 0.86); cr.rotateY(Math.PI * 0.68); cr.translate(0, totalH + 1.5, 0);
      p.push({ geo: cr, color: srgb(0xa8becf) });
      register('cbd_shanghai_tower', '07 上海中心大厦', '地标与设施', '11.8m × 11.8m × 63.4m',
        '18段渐收螺旋扭转幕墙、9道深蓝灰结构环带、圆形裙房基座与顶部斜切风洞皇冠', p, 'landmarkGlass');
    }

    // 8. 环球金融中心
    {
      const p = [];
      const mainC = srgb(0x88a1b5), sideC = srgb(0x748da1), capC = srgb(0xa2bad0), frameC = srgb(0x526a7d);
      p.push({ geo: box(8.6, 2.2, 8.6, 0, 1.1, 0), color: frameC });
      const baseH = 38.5, tiers = 10, sh = baseH / tiers;
      for (let i = 0; i < tiers; i++) {
        const t = i / tiers;
        const w = 7.4 - t * 1.1, d = 7.4 - t * 3.4;
        p.push({ geo: box(w, sh + 0.06, d, 0, (i + 0.5) * sh, 0), color: i % 2 === 0 ? mainC : sideC });
        p.push({ geo: box(w + 0.12, 0.24, d + 0.12, 0, (i + 1) * sh, 0), color: frameC });
      }
      // 真实穿透风洞左右翼 + 顶部观光天桥
      p.push({ geo: box(1.55, 7.8, 3.4, -2.35, baseH + 3.9, 0), color: mainC });
      p.push({ geo: box(1.55, 7.8, 3.4, 2.35, baseH + 3.9, 0), color: mainC });
      p.push({ geo: box(6.3, 2.8, 3.1, 0, baseH + 9.2, 0), color: capC });
      p.push({ geo: box(6.45, 0.35, 3.25, 0, baseH + 7.85, 0), color: frameC });
      register('cbd_swfc', '08 环球金融中心', '地标与设施', '8.6m × 8.6m × 49.1m',
        '10级斜切收分玻璃塔身、横向幕墙分格肋、真实镂空梯形观光风洞与顶部观光天桥', p, 'landmarkGlass');
    }

    // 9. 金茂大厦
    {
      const p = [];
      const colA = srgb(0x98aab8), colB = srgb(0x7b8f9f), trim = srgb(0xd4dde5);
      const tiers = [
        { w: 6.6, h: 10.0 }, { w: 5.8, h: 8.5 }, { w: 5.0, h: 7.2 },
        { w: 4.3, h: 6.0 }, { w: 3.6, h: 4.8 }, { w: 2.8, h: 3.8 }, { w: 2.0, h: 2.8 }
      ];
      let y = 0;
      tiers.forEach((t, i) => {
        p.push({ geo: box(t.w, t.h, t.w, 0, y + t.h * 0.5, 0), color: i % 2 === 0 ? colA : colB });
        p.push({ geo: box(t.w + 0.5, t.h * 0.96, t.w * 0.44, 0, y + t.h * 0.5, 0), color: trim });
        p.push({ geo: box(t.w * 0.44, t.h * 0.96, t.w + 0.5, 0, y + t.h * 0.5, 0), color: trim });
        p.push({ geo: box(t.w + 0.65, 0.32, t.w + 0.65, 0, y + t.h, 0), color: trim });
        y += t.h;
      });
      p.push({ geo: cone(1.15, 6.8, 4, 0, y + 3.4, 0, Math.PI * 0.25), color: trim });
      register('cbd_jinmao', '09 金茂大厦', '地标与设施', '7.2m × 7.2m × 49.9m',
        '7级宝塔式Art-Deco退台、十字外露银灰翼肋、逐层挑檐线条与四角攒尖塔尖', p, 'landmarkGlass');
    }

    // 10. 东方明珠广播电视塔
    {
      const p = [];
      const white = srgb(0xebe7df), silver = srgb(0xcbd3dc), coral = srgb(0xd94e52), coralL = srgb(0xea6d70);
      p.push({ geo: cyl(4.3, 4.9, 1.5, 18, 0, 0.75, 0), color: white });
      p.push({ geo: cyl(3.4, 3.6, 0.6, 18, 0, 1.8, 0), color: silver });
      for (let i = 0; i < 3; i++) {
        const ang = (i * Math.PI * 2) / 3 + 0.3;
        const leg = new THREE.CylinderGeometry(0.42, 0.58, 12.6, 8);
        leg.rotateZ(0.32); leg.rotateY(ang);
        leg.translate(Math.cos(ang) * 1.9, 6.2, Math.sin(ang) * 1.9);
        p.push({ geo: leg, color: silver });
        p.push({ geo: cyl(0.35, 0.37, 26.2, 8, Math.cos(ang) * 0.95, 16.5, Math.sin(ang) * 0.95), color: white });
        const sb = new THREE.SphereGeometry(0.95, 10, 8);
        sb.translate(Math.cos(ang) * 2.5, 8.2, Math.sin(ang) * 2.5);
        p.push({ geo: sb, color: coralL });
      }
      p.push({ geo: cyl(0.55, 0.72, 36.2, 10, 0, 18.1, 0), color: silver });
      const b1 = new THREE.SphereGeometry(3.4, 18, 14); b1.translate(0, 12.8, 0);
      p.push({ geo: b1, color: coral });
      p.push({ geo: cyl(3.62, 3.62, 0.55, 18, 0, 12.8, 0), color: white });
      const b2 = new THREE.SphereGeometry(2.45, 16, 12); b2.translate(0, 27.5, 0);
      p.push({ geo: b2, color: coral });
      p.push({ geo: cyl(2.65, 2.65, 0.45, 16, 0, 27.5, 0), color: white });
      const b3 = new THREE.SphereGeometry(1.12, 12, 10); b3.translate(0, 34.8, 0);
      p.push({ geo: b3, color: coralL });
      p.push({ geo: cyl(0.08, 0.38, 11.4, 8, 0, 41.2, 0), color: white });
      register('cbd_oriental_pearl', '10 东方明珠塔', '地标与设施', '9.8m × 9.8m × 46.9m',
        '双层圆环底座、三巨型斜撑腿、三联竖筒、双珊瑚红带白环主球体、三小挂球、太空舱与天线尖塔', p, 'landmarkMatte');
    }

    // 11. 外滩新古典穹顶大楼
    {
      const p = [];
      const stoneA = srgb(0xe8dfc8), stoneB = srgb(0xd4c8ae), base = srgb(0xa89f8e), domeC = srgb(0x74a38f);
      p.push({ geo: box(7.6, 1.5, 5.4, 0, 0.75, 0), color: base });
      p.push({ geo: box(7.2, 5.2, 5.0, 0, 4.1, 0), color: stoneA });
      // 正面 6 根古典壁柱
      for (let i = -2.5; i <= 2.5; i += 1.0) {
        p.push({ geo: cyl(0.18, 0.22, 4.8, 8, i * 1.25, 4.1, 2.55), color: stoneB });
      }
      pushFacadeWindows(p, 0, 0, 7.2, 5.0, 1.8, 3, 1.45, 5, 3, { glassHex: 0x3b4d5c });
      p.push({ geo: box(7.8, 0.45, 5.6, 0, 6.85, 0), color: stoneB });
      // 穹顶鼓座 + 浅绿铜穹顶 + 宝顶
      p.push({ geo: cyl(1.9, 2.05, 1.3, 14, 0, 7.65, 0), color: stoneA });
      const dm = new THREE.SphereGeometry(1.92, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
      dm.translate(0, 8.25, 0);
      p.push({ geo: dm, color: domeC });
      p.push({ geo: cyl(0.08, 0.22, 1.4, 8, 0, 10.6, 0), color: domeC });
      register('bund_classic', '11 外滩新古典穹顶楼', '地标与设施', '7.8m × 5.6m × 11.3m',
        '花岗岩基座、立面6根古典壁柱、三层深色拱窗与挑檐、八角鼓座与浅绿铜质穹顶尖塔', p, 'landmarkMatte');
    }

    // 12. 豫园双层飞檐湖心亭
    {
      const p = [];
      const stone = srgb(0xe2dcd0), wall = srgb(0xf2ede2), red = srgb(0xa3362e), darkRoof = srgb(0x2a313a), ridge = srgb(0x4b5563);
      // 汉白玉台基 + 四周石栏杆
      p.push({ geo: box(6.6, 0.85, 6.2, 0, 0.42, 0), color: stone });
      for (const sz of [-2.95, 2.95]) p.push({ geo: box(6.4, 0.42, 0.16, 0, 1.05, sz), color: stone });
      for (const sx of [-3.15, 3.15]) p.push({ geo: box(0.16, 0.42, 6.0, sx, 1.05, 0), color: stone });
      // 首层白墙 + 8根朱红廊柱 + 红色格栅窗
      p.push({ geo: box(4.8, 2.2, 4.4, 0, 1.95, 0), color: wall });
      p.push({ geo: box(4.92, 0.85, 4.52, 0, 2.05, 0), color: red });
      for (const sx of [-2.6, 0, 2.6]) for (const sz of [-2.4, 2.4]) {
        p.push({ geo: cyl(0.11, 0.12, 2.25, 6, sx, 1.95, sz), color: red });
      }
      // 首层重檐黑瓦顶
      const r1 = cone(4.7, 2.0, 4, 0, 3.95, 0, Math.PI * 0.25); r1.scale(1.05, 1, 0.96);
      p.push({ geo: r1, color: darkRoof });
      // 二层主体 + 红栏 + 飞檐二层顶 + 宝顶
      p.push({ geo: box(3.3, 1.65, 3.1, 0, 5.2, 0), color: wall });
      p.push({ geo: box(3.42, 0.65, 3.22, 0, 5.25, 0), color: red });
      const r2 = cone(3.5, 1.95, 4, 0, 6.9, 0, Math.PI * 0.25); r2.scale(1.05, 1, 0.96);
      p.push({ geo: r2, color: darkRoof });
      p.push({ geo: box(1.9, 0.24, 0.24, 0, 7.82, 0), color: ridge });
      p.push({ geo: cyl(0.06, 0.22, 0.65, 8, 0, 8.15, 0), color: srgb(0xd4a44a) });
      register('yuyuan_pavilion', '12 豫园双层湖心亭', '地标与设施', '6.6m × 6.2m × 8.5m',
        '汉白玉台基与石护栏、朱红回廊立柱与格栅窗、双层重檐黑瓦屋顶、屋脊脊兽与鎏金宝顶', p, 'landmarkMatte');
    }

    // ==================== 三、道路、桥梁与大型设施（4 套） ====================

    // 13. 城市双车道高架桥精细模块（含箱梁、T型桥墩、白色虚线、中央隔离带、路灯杆）
    {
      const p = [];
      const asphalt = srgb(0x525860), concrete = srgb(0xc8c4bc), pierC = srgb(0x9b968e), white = srgb(0xf4f2ec), yellow = srgb(0xe8b434), lampPole = srgb(0x707882), lampHead = srgb(0xfff4cc);
      const len = 18.0, w = 6.2, deckY = 4.6;
      // 倒梯形预应力混凝土箱梁腹板 + 沥青桥面
      p.push({ geo: box(w - 1.4, 0.85, len, 0, deckY - 0.52, 0), color: pierC });
      p.push({ geo: box(w, 0.35, len, 0, deckY, 0), color: asphalt });
      // 两侧混凝土防撞护栏
      for (const sx of [-1, 1]) {
        p.push({ geo: box(0.38, 0.72, len, sx * (w * 0.5 - 0.19), deckY + 0.45, 0), color: concrete });
      }
      // 中央隔离防撞墩 + 黄色双实线
      p.push({ geo: box(0.32, 0.56, len, 0, deckY + 0.38, 0), color: concrete });
      p.push({ geo: box(0.46, 0.05, len, 0, deckY + 0.19, 0), color: yellow });
      // 左右车道白色虚线
      for (let z = -7.0; z <= 7.0; z += 3.5) {
        p.push({ geo: box(0.14, 0.05, 1.6, -1.5, deckY + 0.19, z), color: white });
        p.push({ geo: box(0.14, 0.05, 1.6, 1.5, deckY + 0.19, z), color: white });
      }
      // 两座 T 型花瓶桥墩 + 承台基础
      for (const pz of [-5.2, 5.2]) {
        p.push({ geo: box(4.4, 0.65, 1.25, 0, deckY - 1.2, pz), color: concrete }); // 盖梁
        p.push({ geo: box(1.35, deckY - 1.5, 1.1, 0, (deckY - 1.5) * 0.5, pz), color: pierC }); // 墩柱
        p.push({ geo: box(2.4, 0.42, 1.9, 0, 0.21, pz), color: srgb(0x827d75) }); // 承台
      }
      // 中央双臂路灯杆 (2座)
      for (const lz of [-4.5, 4.5]) {
        p.push({ geo: cyl(0.06, 0.09, 3.2, 6, 0, deckY + 2.1, lz), color: lampPole });
        p.push({ geo: box(1.8, 0.08, 0.08, 0, deckY + 3.65, lz), color: lampPole });
        p.push({ geo: box(0.35, 0.10, 0.18, -0.85, deckY + 3.58, lz), color: lampHead });
        p.push({ geo: box(0.35, 0.10, 0.18, 0.85, deckY + 3.58, lz), color: lampHead });
      }
      register('viaduct_module', '13 城市双车道高架桥段', '道路系统', '6.2m × 18.0m × 8.3m',
        '预应力箱梁、T型盖梁花瓶桥墩与承台、深灰沥青路面、白虚线/黄中线标线、防撞护栏与双臂路灯', p, 'roadDeck');
    }

    // 14. 跨江双塔斜拉桥主塔段
    {
      const p = [];
      const white = srgb(0xebe7df), asphalt = srgb(0x525860), pier = srgb(0x9a958c);
      const deckY = 6.5, pyH = 26.0;
      p.push({ geo: box(7.8, 1.4, 3.6, 0, 0.7, 0), color: pier }); // 入水承台
      p.push({ geo: box(5.4, 0.85, 22.0, 0, deckY, 0), color: white });
      p.push({ geo: box(4.6, 0.12, 22.0, 0, deckY + 0.46, 0), color: asphalt });
      for (const s of [-1, 1]) {
        const leg = new THREE.BoxGeometry(0.95, pyH, 1.25);
        leg.rotateZ(s * 0.085);
        leg.translate(s * 2.25, pyH * 0.5 + 0.8, 0);
        p.push({ geo: leg, color: white });
      }
      p.push({ geo: box(5.4, 0.95, 1.2, 0, deckY - 0.8, 0), color: white });
      p.push({ geo: box(3.2, 1.0, 1.2, 0, pyH * 0.72, 0), color: white });
      p.push({ geo: box(1.7, 2.2, 1.2, 0, pyH, 0), color: white });
      // 12 对实体斜拉钢索
      for (let k = 1; k <= 4; k++) {
        const ay = pyH - 1.5 - k * 1.8, dz = k * 2.45;
        for (const dir of [-1, 1]) for (const side of [-1, 1]) {
          const v1 = new THREE.Vector3(side * 0.7, ay, 0);
          const v2 = new THREE.Vector3(side * 2.3, deckY + 0.4, dir * dz);
          const diff = v2.clone().sub(v1);
          const cg = new THREE.CylinderGeometry(0.06, 0.06, diff.length(), 4);
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.clone().normalize());
          cg.applyQuaternion(q);
          cg.translate((v1.x + v2.x) * 0.5, (v1.y + v2.y) * 0.5, (v1.z + v2.z) * 0.5);
          p.push({ geo: cg, color: srgb(0xf4f2ec) });
        }
      }
      register('cable_bridge_pylon', '14 跨江斜拉桥主塔', '地标与设施', '7.8m × 22.0m × 27.2m',
        '防撞承台、A字倾斜双塔柱、双层横梁、沥青桥面护栏与16根实体扇形斜拉钢索', p, 'landmarkMatte');
    }

    // 15. 红色岸桥龙门吊（含吊具与悬吊集装箱）
    {
      const p = [];
      const red = srgb(0xd83b28), white = srgb(0xf2efe8), dark = srgb(0x3a4048), cargo = srgb(0x2c6eb0);
      const legH = 12.5, sx = 5.4, sz = 5.2;
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        p.push({ geo: box(0.62, legH, 0.62, a * sx * 0.5, legH * 0.5 + 0.5, b * sz * 0.5), color: red });
        p.push({ geo: box(1.1, 0.55, 1.3, a * sx * 0.5, 0.28, b * sz * 0.5), color: dark }); // 走行台车
      }
      for (const a of [-1, 1]) p.push({ geo: box(0.58, 0.68, sz + 1.4, a * sx * 0.5, 1.4, 0), color: red });
      for (const b of [-1, 1]) {
        p.push({ geo: box(sx + 0.8, 0.72, 0.62, 0, legH - 0.8, b * sz * 0.5), color: red });
        p.push({ geo: box(0.55, 5.2, 0.55, 0.8, legH + 2.8, b * sz * 0.5), color: red });
        p.push({ geo: box(22.5, 0.72, 0.55, -3.0, legH, b * 1.45), color: red });
      }
      p.push({ geo: box(0.55, 0.55, sz + 0.6, 0.8, legH + 5.2, 0), color: red });
      // 斜拉杆
      const addStay = (x1, y1, z1, x2, y2, z2) => {
        const d = new THREE.Vector3(x2 - x1, y2 - y1, z2 - z1);
        const g = new THREE.CylinderGeometry(0.13, 0.13, d.length(), 5);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
        g.translate((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
        p.push({ geo: g, color: red });
      };
      for (const b of [-1, 1]) {
        addStay(0.8, legH + 5.1, b * 2.4, -13.0, legH + 0.2, b * 1.45);
        addStay(0.8, legH + 5.1, b * 2.4, -6.2, legH + 0.2, b * 1.45);
        addStay(0.8, legH + 5.1, b * 2.4, 7.6, legH + 0.2, b * 1.45);
      }
      // 白色司机室 + 吊索 + 悬吊集装箱
      p.push({ geo: box(2.4, 1.45, 2.2, -7.2, legH - 1.1, 0), color: white });
      p.push({ geo: box(2.5, 0.35, 1.9, -7.2, legH - 4.4, 0), color: srgb(0xeab832) }); // 黄色吊具
      for (const dx of [-0.9, 0.9]) for (const dz of [-0.7, 0.7]) {
        p.push({ geo: cyl(0.04, 0.04, 2.6, 4, -7.2 + dx, legH - 3.0, dz), color: dark });
      }
      p.push({ geo: box(2.2, 1.45, 4.2, -7.2, legH - 5.3, 0), color: cargo });
      register('port_crane', '15 红色岸桥龙门吊', '地标与设施', '22.5m × 6.6m × 17.8m',
        '轨道走行台车、四腿门框、梯形塔顶、双大梁与斜拉钢杆、白色司机室、黄色吊具与悬吊集装箱', p, 'landmarkMatte');
    }

    // 16. 大跨度拱形高铁站
    {
      const p = [];
      const base = srgb(0xd5d0c5), glass = srgb(0x6d93b0), roof = srgb(0xebe6dc), rib = srgb(0xf6f3ec), rail = srgb(0x525860);
      p.push({ geo: box(16.5, 1.1, 24.0, 0, 0.55, 0), color: base });
      p.push({ geo: box(13.5, 3.6, 20.5, 0, 2.8, 0), color: glass });
      const canopy = new THREE.CylinderGeometry(7.8, 7.8, 22.5, 14, 1, false, 0, Math.PI);
      canopy.rotateZ(Math.PI * 0.5); canopy.rotateY(Math.PI * 0.5); canopy.scale(1, 0.42, 1);
      canopy.translate(0, 4.5, 0);
      p.push({ geo: canopy, color: roof });
      for (let z = -9.6; z <= 9.6; z += 3.2) {
        p.push({ geo: box(16.0, 0.55, 0.72, 0, 6.8, z), color: rib });
        p.push({ geo: box(0.45, 3.6, 0.45, -7.0, 2.8, z), color: rib });
        p.push({ geo: box(0.45, 3.6, 0.45, 7.0, 2.8, z), color: rib });
      }
      // 站外延伸双股钢轨
      for (const rx of [-2.2, 2.2]) {
        p.push({ geo: box(0.28, 0.14, 28.0, rx - 0.55, 0.12, 0), color: rail });
        p.push({ geo: box(0.28, 0.14, 28.0, rx + 0.55, 0.12, 0), color: rail });
      }
      register('rail_station', '16 大跨度拱形高铁站', '地标与设施', '16.5m × 28.0m × 7.6m',
        '站前石台基、通透蓝灰玻璃幕墙、大跨度钢拱肋条穹顶、两侧结构立柱与双股钢轨', p, 'landmarkMatte');
    }

    // ==================== 四、精细交通载具与自然植被（4 套） ====================

    // 17. 精细现代小汽车（带4轮、轮拱、前后挡风、车灯）
    {
      const p = [];
      const body = srgb(0xd84638), cabin = srgb(0xe85648), glass = srgb(0x3a5266), tire = srgb(0x24282e), rim = srgb(0xd0d4d8), headL = srgb(0xfff4c2), tailL = srgb(0xe02820), bumper = srgb(0x3e444c);
      // 车身底盘 + 引擎盖 + 保险杠
      p.push({ geo: box(1.85, 0.56, 4.15, 0, 0.56, 0), color: body });
      p.push({ geo: box(1.90, 0.22, 0.24, 0, 0.36, 2.08), color: bumper });
      p.push({ geo: box(1.90, 0.22, 0.24, 0, 0.36, -2.08), color: bumper });
      // 座舱 + 玻璃窗带
      p.push({ geo: box(1.62, 0.58, 2.05, 0, 1.12, -0.18), color: cabin });
      p.push({ geo: box(1.66, 0.44, 1.82, 0, 1.10, -0.18), color: glass });
      p.push({ geo: box(1.50, 0.44, 2.12, 0, 1.08, -0.18), color: glass });
      // 4只独立车轮 + 银色轮毂
      for (const sx of [-0.88, 0.88]) for (const sz of [-1.25, 1.25]) {
        p.push({ geo: cyl(0.36, 0.36, 0.28, 10, sx, 0.36, sz, 0, Math.PI * 0.5), color: tire });
        p.push({ geo: cyl(0.20, 0.20, 0.31, 8, sx, 0.36, sz, 0, Math.PI * 0.5), color: rim });
      }
      // 白色前大灯 + 红色尾灯
      for (const sx of [-0.62, 0.62]) {
        p.push({ geo: box(0.36, 0.16, 0.08, sx, 0.64, 2.09), color: headL });
        p.push({ geo: box(0.38, 0.16, 0.08, sx, 0.64, -2.09), color: tailL });
      }
      register('veh_sedan', '17 现代精细小汽车', '载具与植被', '1.9m × 4.2m × 1.4m',
        '双保险杠底盘、座舱与环绕蓝灰车窗、4只独立橡胶轮胎与银色轮毂、前大灯与红尾灯', p, 'landmarkMatte');
    }

    // 18. 现代集装箱卡车
    {
      const p = [];
      const cab = srgb(0xe8832a), boxC = srgb(0x2c6eb0), chassis = srgb(0x3a4048), glass = srgb(0x3a5266), tire = srgb(0x22262c), rim = srgb(0xc8cdd2), headL = srgb(0xfff4c2);
      p.push({ geo: box(2.1, 0.35, 7.6, 0, 0.62, 0), color: chassis });
      // 车头驾驶室 + 挡风 + 进气格栅
      p.push({ geo: box(2.2, 2.05, 2.1, 0, 1.75, 2.65), color: cab });
      p.push({ geo: box(1.96, 0.78, 0.12, 0, 2.12, 3.72), color: glass });
      p.push({ geo: box(1.6, 0.45, 0.10, 0, 1.18, 3.72), color: chassis });
      for (const sx of [-0.72, 0.72]) p.push({ geo: box(0.34, 0.18, 0.10, sx, 0.95, 3.72), color: headL });
      // 瓦楞集装箱货厢
      p.push({ geo: box(2.35, 2.35, 5.1, 0, 1.98, -1.15), color: boxC });
      for (let z = -3.2; z <= 0.8; z += 0.8) {
        p.push({ geo: box(2.42, 2.25, 0.14, 0, 1.98, z), color: srgb(0x245a92) });
      }
      // 6 只大车轮
      for (const sx of [-1.02, 1.02]) for (const sz of [2.5, -1.4, -2.8]) {
        p.push({ geo: cyl(0.48, 0.48, 0.34, 10, sx, 0.48, sz, 0, Math.PI * 0.5), color: tire });
        p.push({ geo: cyl(0.24, 0.24, 0.37, 8, sx, 0.48, sz, 0, Math.PI * 0.5), color: rim });
      }
      register('veh_truck', '18 现代集装箱卡车', '载具与植被', '2.4m × 7.6m × 3.2m',
        '大梁底盘、橙色平头驾驶室与前挡风/格栅、6只重卡轮胎轮毂、带瓦楞筋条集装箱货厢', p, 'landmarkMatte');
    }

    // 19. 远洋集装箱货轮
    {
      const p = [];
      const hull = srgb(0x233445), red = srgb(0xb8382c), white = srgb(0xf2efe9), dark = srgb(0x2d3540), win = srgb(0x4b728e);
      p.push({ geo: box(8.6, 2.8, 28.0, 0, 1.6, 0), color: hull });
      p.push({ geo: box(8.8, 0.75, 28.2, 0, 0.38, 0), color: red });
      const bow = new THREE.ConeGeometry(5.9, 7.2, 4);
      bow.rotateY(Math.PI * 0.25); bow.rotateX(Math.PI * 0.5); bow.scale(0.95, 0.42, 1.0); bow.translate(0, 1.5, 17.5);
      p.push({ geo: bow, color: hull });
      // 船尾多层白色上层建筑 + 驾驶室窗带 + 烟囱
      p.push({ geo: box(7.6, 4.8, 5.2, 0, 5.2, -10.5), color: white });
      p.push({ geo: box(8.4, 1.1, 2.4, 0, 7.2, -9.8), color: white });
      p.push({ geo: box(8.5, 0.42, 2.5, 0, 7.25, -9.8), color: win });
      p.push({ geo: box(2.1, 2.4, 2.4, 0, 8.6, -11.5), color: dark });
      p.push({ geo: box(2.2, 0.55, 2.5, 0, 9.2, -11.5), color: red });
      // 甲板 18 个多彩集装箱
      const cols = [0xd94832, 0xe8832a, 0xeab832, 0x3b9652, 0x2c6eb0, 0x2f8f96];
      let ci = 0;
      for (const cx of [-2.4, 0, 2.4]) for (let r = 0; r < 4; r++) {
        const h = (r % 2 === 0) ? 2 : 1;
        for (let s = 0; s < h; s++) {
          p.push({ geo: box(2.1, 1.4, 4.2, cx, 3.7 + s * 1.45, -4.5 + r * 4.5), color: srgb(cols[(ci++) % cols.length]) });
        }
      }
      register('veh_container_ship', '19 远洋集装箱货轮', '载具与植被', '8.8m × 35.0m × 9.8m',
        '深蓝船壳与红水线尖艏、白色多层驾驶楼与驾驶窗带、红黑烟囱及甲板多层彩虹集装箱堆垛', p, 'landmarkMatte');
    }

    // 20. 多层次黏土景观树
    {
      const p = [];
      const trunk = srgb(0x5e4934), g1 = srgb(0x5da434), g2 = srgb(0x74ba42), g3 = srgb(0x468428), curb = srgb(0xc8c2b6);
      p.push({ geo: cyl(0.75, 0.85, 0.24, 8, 0, 0.12, 0), color: curb }); // 树池基座
      p.push({ geo: cyl(0.18, 0.28, 1.8, 7, 0, 1.0, 0), color: trunk });
      p.push({ geo: cyl(0.08, 0.14, 0.9, 5, 0.28, 1.75, 0.1, 0, -0.55), color: trunk });
      p.push({ geo: cyl(0.08, 0.14, 0.85, 5, -0.26, 1.7, -0.1, 0, 0.52), color: trunk });
      const c1 = new THREE.IcosahedronGeometry(1.18, 1); c1.translate(0, 2.65, 0);
      const c2 = new THREE.IcosahedronGeometry(0.84, 1); c2.translate(0.65, 2.35, 0.42);
      const c3 = new THREE.IcosahedronGeometry(0.78, 1); c3.translate(-0.58, 2.42, -0.38);
      const c4 = new THREE.IcosahedronGeometry(0.68, 1); c4.translate(0.12, 3.35, -0.15);
      p.push({ geo: c1, color: g1 }, { geo: c2, color: g2 }, { geo: c3, color: g3 }, { geo: c4, color: g2 });
      register('tree_cluster', '20 多层次黏土景观树', '载具与植被', '2.4m × 2.4m × 4.0m',
        '八角石树池、分叉树干与4簇深浅层次低多边形黏土树冠', p, 'foliage');
    }


    // ==================== 五、低密度现代建筑（5 套：1F / 2F / 3F 社区与郊区梯度） ====================

    // 21. 现代一层临街便利店 (1F)
    {
      const p = [];
      const wall = srgb(0xf0ece2), trim = srgb(0xd8d2c4), stone = srgb(0x8e8a80);
      const glass = srgb(0x416882), frame = srgb(0x4b535c), signBg = srgb(0x2d6da3), signStripe = srgb(0xe89430);
      const awningA = srgb(0xd45238), awningB = srgb(0xf4efe6), dark = srgb(0x525a62);
      // 台基与台阶
      p.push({ geo: box(6.6, 0.34, 5.4, 0, 0.17, 0), color: stone });
      p.push({ geo: box(2.8, 0.16, 0.7, 0, 0.08, 3.0), color: trim });
      // 一层主体墙体
      p.push({ geo: box(6.2, 3.1, 4.8, 0, 1.89, 0), color: wall });
      // 正面大落地玻璃橱窗 + 铝框 + 自动玻璃门
      p.push({ geo: box(5.4, 2.25, 0.16, 0, 1.56, 2.42), color: glass });
      for (const fx of [-2.7, -1.1, 0, 1.1, 2.7]) {
        p.push({ geo: box(0.11, 2.32, 0.22, fx, 1.56, 2.44), color: frame });
      }
      p.push({ geo: box(5.52, 0.12, 0.22, 0, 2.68, 2.44), color: frame });
      p.push({ geo: box(5.52, 0.12, 0.22, 0, 0.44, 2.44), color: frame });
      // 彩色条纹遮阳雨棚
      for (let i = 0; i < 6; i++) {
        const ax = -2.25 + i * 0.9;
        p.push({ geo: box(0.88, 0.14, 0.95, ax, 2.74, 2.88, 0, 0), color: i % 2 === 0 ? awningA : awningB });
      }
      // 顶部发光招牌门头 + 橙色色带
      p.push({ geo: box(6.48, 0.78, 0.36, 0, 3.44, 2.48), color: signBg });
      p.push({ geo: box(6.52, 0.14, 0.40, 0, 3.14, 2.50), color: signStripe });
      p.push({ geo: box(2.6, 0.24, 0.12, -0.6, 3.48, 2.68), color: awningB });
      // 侧窗与空调外机
      p.push({ geo: box(0.16, 1.3, 1.8, 3.12, 1.8, 0.2), color: glass });
      p.push({ geo: box(0.16, 1.3, 1.8, -3.12, 1.8, 0.2), color: glass });
      p.push({ geo: box(0.42, 0.65, 0.85, 3.30, 1.2, -1.3), color: trim });
      p.push({ geo: box(0.08, 0.42, 0.42, 3.52, 1.2, -1.3), color: dark });
      // 女儿墙与屋顶排风管道/冷机
      pushRooftopDetails(p, 0, 0, 6.2, 4.8, 3.44, 0.7);
      p.push({ geo: cyl(0.18, 0.18, 0.95, 8, -1.9, 3.92, -1.4), color: dark });
      register('low_1f_shop', '21 现代一层临街便利店', '低密现代', '6.6m × 5.4m × 4.4m',
        '1F低密临街商铺：石材台阶、通透落地橱窗铝框、6格条纹遮阳篷、蓝橙双色门头灯箱、外挂空调与屋顶排风设备', p, 'cityClay');
    }

    // 22. 现代一层独栋平房 (1F)
    {
      const p = [];
      const wall = srgb(0xeee8dc), wood = srgb(0xb48658), stone = srgb(0x9a9488);
      const roof = srgb(0x4b535c), glass = srgb(0x3f647d), hedge = srgb(0x559636);
      // 石砌基台与前廊木甲板
      p.push({ geo: box(7.4, 0.36, 6.2, 0, 0.18, 0), color: stone });
      p.push({ geo: box(4.2, 0.16, 1.4, -1.1, 0.44, 2.35), color: wood });
      // 主体 L 形平房体量
      p.push({ geo: box(4.6, 2.9, 4.2, -1.1, 1.81, -0.4), color: wall });
      p.push({ geo: box(2.4, 2.7, 3.2, 2.2, 1.71, -0.9), color: srgb(0xe3dccd) });
      // 落地玻璃推拉门 + 窗框 + 侧窗
      p.push({ geo: box(2.8, 2.1, 0.16, -1.1, 1.52, 1.72), color: glass });
      p.push({ geo: box(0.12, 2.18, 0.22, -1.1, 1.52, 1.74), color: roof });
      p.push({ geo: box(1.5, 1.35, 0.16, 2.2, 1.72, 0.72), color: glass });
      p.push({ geo: box(0.16, 1.35, 1.8, -3.42, 1.72, -0.4), color: glass });
      // 大出挑平屋顶 + 木质吊顶檐口
      p.push({ geo: box(5.4, 0.28, 5.4, -1.0, 3.38, 0.0), color: roof });
      p.push({ geo: box(5.2, 0.10, 5.2, -1.0, 3.20, 0.0), color: wood });
      p.push({ geo: box(2.9, 0.24, 3.8, 2.25, 3.16, -0.9), color: roof });
      // 侧边开放式车棚（双柱 + 顶棚）
      for (const px of [1.2, 3.2]) {
        p.push({ geo: box(0.18, 2.5, 0.18, px, 1.61, 2.55), color: roof });
      }
      p.push({ geo: box(2.4, 0.16, 2.3, 2.2, 2.88, 1.7), color: roof });
      // 前院绿篱矮墙 + 屋顶光伏板
      p.push({ geo: box(3.6, 0.55, 0.35, -1.4, 0.64, 2.9), color: hedge });
      for (let i = 0; i < 3; i++) {
        p.push({ geo: box(1.25, 0.08, 1.15, -2.4 + i * 1.4, 3.64, -0.5, 0, 0), color: srgb(0x284e72) });
      }
      register('low_1f_bungalow', '22 现代一层独栋平房', '低密现代', '7.4m × 6.2m × 4.2m',
        '1F现代郊区平房：石材基台、前廊木甲板、大挑檐双层屋顶、落地玻璃推拉门、开放式车棚、前院绿篱与屋顶光伏板', p, 'cityClay');
    }

    // 23. 现代二层联排住宅 (2F)
    {
      const p = [];
      const wallA = srgb(0xede6d8), wallB = srgb(0xdfd7c6), wood = srgb(0xb28252);
      const stone = srgb(0x969187), roof = srgb(0x47505a), glass = srgb(0x3f647d), rail = srgb(0x5b656e);
      // 公共石材基座
      p.push({ geo: box(7.0, 0.45, 5.8, 0, 0.225, 0), color: stone });
      // 二层主体
      p.push({ geo: box(6.6, 5.0, 5.2, 0, 2.95, 0), color: wallA });
      // 双户对称入口门廊 + 车库卷帘门
      for (const sx of [-1.65, 1.65]) {
        p.push({ geo: box(1.6, 1.9, 0.18, sx - 0.55, 1.4, 2.62), color: srgb(0xc8c3b8) }); // 车库门
        p.push({ geo: box(0.85, 1.9, 0.18, sx + 0.72, 1.4, 2.62), color: wood }); // 入户门
        p.push({ geo: box(1.3, 0.14, 0.75, sx + 0.72, 2.48, 2.92), color: roof }); // 门廊雨棚
        // 二层凸出阳台 + 玻璃栏杆
        p.push({ geo: box(2.4, 0.16, 0.85, sx, 3.0, 2.95), color: wallB });
        p.push({ geo: box(2.4, 0.62, 0.08, sx, 3.38, 3.34), color: rail });
        p.push({ geo: box(2.0, 1.45, 0.16, sx, 3.85, 2.62), color: glass });
      }
      // 中央木纹竖向格栅分隔带
      for (let k = -1; k <= 1; k++) {
        p.push({ geo: box(0.14, 4.8, 0.22, k * 0.22, 2.95, 2.64), color: wood });
      }
      // 背面与侧面规整窗带
      pushFacadeWindows(p, 0, 0, 6.6, 5.2, 0.8, 2, 2.3, 3, 2);
      // 现代双坡挑檐屋顶 + 两个屋顶采光天窗
      const gable = new THREE.CylinderGeometry(3.4, 3.4, 7.1, 3);
      gable.rotateZ(Math.PI / 2);
      gable.rotateX(Math.PI / 6);
      gable.scale(1.0, 0.42, 0.92);
      gable.translate(0, 6.15, 0);
      p.push({ geo: gable, color: roof });
      for (const sx of [-1.6, 1.6]) {
        p.push({ geo: box(1.1, 0.14, 0.85, sx, 6.45, 1.2), color: glass });
      }
      register('low_2f_townhouse', '23 现代二层联排住宅', '低密现代', '7.0m × 5.8m × 7.1m',
        '2F现代双拼联排：双户对称车库门与木质入户门廊、中央木格栅、二层悬挑阳台护栏、双坡灰瓦屋顶与双天窗', p, 'cityClay');
    }

    // 24. 现代二层社区商铺楼 (2F)
    {
      const p = [];
      const wall = srgb(0xeae2d2), podium = srgb(0xa29b8e), warm = srgb(0xd98a3c);
      const glass = srgb(0x3c6078), dark = srgb(0x4b535c), green = srgb(0x559836);
      // 底层骑楼石材台基 + 柱廊 + 退进玻璃商铺
      p.push({ geo: box(6.8, 0.35, 5.8, 0, 0.175, 0), color: podium });
      p.push({ geo: box(6.2, 2.8, 4.4, 0, 1.75, -0.45), color: wall });
      p.push({ geo: box(5.4, 2.1, 0.18, 0, 1.48, 1.78), color: glass });
      // 骑楼前廊 4 根石柱
      for (const cx of [-2.9, -1.0, 1.0, 2.9]) {
        p.push({ geo: box(0.38, 2.85, 0.38, cx, 1.77, 2.55), color: podium });
      }
      // 暖色商业招牌檐口带
      p.push({ geo: box(6.6, 0.56, 5.5, 0, 3.42, 0.05), color: warm });
      // 二层住宅/办公主体 + 窗台花箱 + 空调格栅罩
      p.push({ geo: box(6.4, 2.8, 5.0, 0, 5.1, -0.1), color: wall });
      pushFacadeWindows(p, 0, -0.1, 6.4, 5.0, 4.0, 1, 1.8, 4, 3);
      for (const bx of [-2.0, 0, 2.0]) {
        p.push({ geo: box(1.2, 0.28, 0.42, bx, 4.08, 2.58), color: podium });
        p.push({ geo: box(1.0, 0.26, 0.30, bx, 4.30, 2.58), color: green });
      }
      p.push({ geo: box(0.45, 0.9, 1.1, 3.35, 4.8, -0.5), color: dark });
      pushRooftopDetails(p, 0, -0.1, 6.4, 5.0, 6.5, 0.85);
      register('low_2f_clinic_cafe', '24 现代二层社区商铺楼', '低密现代', '6.8m × 5.8m × 7.6m',
        '2F底商社区楼：一层骑楼4柱廊与退进玻璃店面、暖橙商业招牌檐口、二层带绿植花箱窗带、空调格栅罩与屋顶机电', p, 'cityClay');
    }

    // 25. 现代三层低密多层楼 (3F)
    {
      const p = [];
      const wallA = srgb(0xebe5d8), wallB = srgb(0xded7c8), stone = srgb(0x969188);
      const glass = srgb(0x3f647d), rail = srgb(0x55606b), solar = srgb(0x2a5074);
      // 石材基座 + 入户单元门厅 + 挑檐雨棚
      p.push({ geo: box(8.0, 0.65, 5.6, 0, 0.325, 0), color: stone });
      p.push({ geo: box(1.8, 1.8, 0.22, 0, 1.55, 2.66), color: glass });
      p.push({ geo: box(2.5, 0.18, 0.95, 0, 2.55, 3.05), color: rail });
      // 三层板楼主体
      p.push({ geo: box(7.6, 7.6, 5.2, 0, 4.45, 0), color: wallA });
      // 中央楼梯间通高竖向采光长窗
      p.push({ geo: box(1.15, 5.4, 0.18, 0, 5.45, 2.64), color: glass });
      // 两侧三层规整窗带与层间腰线
      pushFacadeWindows(p, 0, 0, 7.6, 5.2, 0.95, 3, 2.45, 4, 3);
      // 两侧每层凸出生活阳台
      for (const sx of [-2.45, 2.45]) {
        for (let f = 0; f < 3; f++) {
          const by = 1.0 + f * 2.45;
          p.push({ geo: box(2.0, 0.15, 0.72, sx, by, 2.92), color: wallB });
          p.push({ geo: box(2.0, 0.56, 0.08, sx, by + 0.34, 3.26), color: rail });
        }
      }
      // 屋顶女儿墙 + 电梯/楼梯出屋面机房 + 太阳能阵列
      pushRooftopDetails(p, 0, 0, 7.6, 5.2, 8.25, 1.0);
      for (let i = 0; i < 4; i++) {
        p.push({ geo: box(1.25, 0.08, 1.1, -2.4 + i * 1.6, 8.65, 1.2), color: solar });
      }
      register('low_3f_apartment', '25 现代三层低密多层楼', '低密现代', '8.0m × 5.8m × 9.6m',
        '3F低密住宅多层：石材单元门厅与雨棚、中央楼梯间通高玻璃窗、6座凸出生活阳台栏杆、屋顶机房与4组光伏板', p, 'cityClay');
    }

    // ==================== 六、城市道路系统标准模块（5 套：水泥/沥青/主干道/高速/高架匝道） ====================

    // 26. 社区水泥支路模块 (水泥路)
    {
      const p = [];
      const concrete = srgb(0xbebbb2), joint = srgb(0x88857d), curb = srgb(0xd4d0c7);
      const walk = srgb(0xcbc4b5), manhole = srgb(0x4b5157), bollard = srgb(0xde7a2c), green = srgb(0x5c9e38);
      // 混凝土路基与水泥路面
      p.push({ geo: box(8.2, 0.36, 18.0, 0, 0.18, 0), color: curb });
      p.push({ geo: box(5.4, 0.08, 18.0, 0, 0.38, 0), color: concrete });
      // 水泥路典型纵横伸缩缝（核心辨识特征）
      p.push({ geo: box(0.06, 0.03, 18.0, 0, 0.43, 0), color: joint });
      for (let z = -7.5; z <= 7.5; z += 3.0) {
        p.push({ geo: box(5.4, 0.03, 0.06, 0, 0.43, z), color: joint });
      }
      // 两侧路缘石 + 砖砌人行道 + 雨水井盖 + 警示柱
      for (const s of [-1, 1]) {
        p.push({ geo: box(0.24, 0.22, 18.0, s * 2.82, 0.45, 0), color: curb });
        p.push({ geo: box(1.15, 0.18, 18.0, s * 3.52, 0.44, 0), color: walk });
        for (const z of [-6.0, 0.0, 6.0]) {
          p.push({ geo: cyl(0.10, 0.10, 0.68, 8, s * 2.95, 0.86, z), color: bollard });
        }
      }
      // 铸铁雨水井盖 + 路边树池绿植
      p.push({ geo: cyl(0.32, 0.32, 0.04, 12, -2.1, 0.43, -3.5), color: manhole });
      p.push({ geo: cyl(0.32, 0.32, 0.04, 12, 2.1, 0.43, 4.5), color: manhole });
      for (const z of [-4.5, 4.5]) {
        p.push({ geo: box(0.95, 0.22, 1.4, -3.55, 0.56, z), color: curb });
        p.push({ geo: box(0.75, 0.42, 1.15, -3.55, 0.78, z), color: green });
      }
      register('road_concrete_alley', '26 社区水泥支路模块', '道路系统', '8.2m × 18.0m × 1.3m',
        '社区低等级水泥路：浅灰混凝土板块、真实纵横伸缩缝、两侧路缘石与砖砌人行道、铸铁雨水井盖、防撞警示柱与树池', p, 'roadDeck');
    }

    // 27. 城市双向两车道沥青路 (沥青路)
    {
      const p = [];
      const asphalt = srgb(0x464d54), curb = srgb(0xcac6bd), walk = srgb(0xd8d2c6);
      const yellow = srgb(0xe8bd38), white = srgb(0xf2f0eb), pole = srgb(0x5b646d), lamp = srgb(0xfff0c2);
      // 路基与沥青路面
      p.push({ geo: box(12.2, 0.38, 18.0, 0, 0.19, 0), color: curb });
      p.push({ geo: box(7.6, 0.08, 18.0, 0, 0.40, 0), color: asphalt });
      // 中央双黄实线 + 两侧白色边线
      p.push({ geo: box(0.10, 0.03, 18.0, -0.10, 0.45, 0), color: yellow });
      p.push({ geo: box(0.10, 0.03, 18.0, 0.10, 0.45, 0), color: yellow });
      for (const s of [-1, 1]) {
        p.push({ geo: box(0.12, 0.03, 18.0, s * 3.55, 0.45, 0), color: white });
        p.push({ geo: box(0.28, 0.24, 18.0, s * 3.94, 0.48, 0), color: curb });
        p.push({ geo: box(2.0, 0.20, 18.0, s * 5.08, 0.46, 0), color: walk });
      }
      // 斑马线（端头人行横道）+ 车道直行箭头
      for (let x = -3.1; x <= 3.1; x += 0.78) {
        p.push({ geo: box(0.38, 0.03, 2.2, x, 0.45, 6.8), color: white });
      }
      for (const sx of [-1.85, 1.85]) {
        p.push({ geo: box(0.22, 0.03, 2.2, sx, 0.45, -2.0), color: white });
        p.push({ geo: box(0.65, 0.03, 0.45, sx, 0.45, sx > 0 ? -3.1 : -0.9), color: white });
      }
      // 单臂现代路灯（交错布设）+ 候车亭
      for (const [sx, lz] of [[-4.35, -5.0], [4.35, 3.0]]) {
        p.push({ geo: cyl(0.09, 0.13, 4.8, 8, sx, 2.95, lz), color: pole });
        p.push({ geo: box(1.6, 0.10, 0.10, sx - Math.sign(sx) * 0.75, 5.25, lz), color: pole });
        p.push({ geo: box(0.42, 0.12, 0.22, sx - Math.sign(sx) * 1.45, 5.18, lz), color: lamp });
      }
      // 迷你玻璃公交站候车亭
      p.push({ geo: box(0.12, 2.1, 3.4, 5.5, 1.6, -4.0), color: srgb(0x4b7492) });
      p.push({ geo: box(1.2, 0.14, 3.8, 5.0, 2.72, -4.0), color: pole });
      register('road_asphalt_2lane', '27 城市双向两车道沥青路', '道路系统', '12.2m × 18.0m × 5.4m',
        '标准城市沥青次干道：细粒深灰沥青、双黄实线、斑马线与直行箭头、花岗岩路缘石、人行道、单臂LED路灯与公交候车亭', p, 'roadDeck');
    }

    // 28. 城市四车道沥青主干道 (沥青主干道)
    {
      const p = [];
      const asphalt = srgb(0x434a52), curb = srgb(0xcac6bd), walk = srgb(0xd7d1c5);
      const white = srgb(0xf2f0eb), green = srgb(0x529234), shrub = srgb(0x69ac44);
      const pole = srgb(0x5a636c), lamp = srgb(0xfff1c4), fence = srgb(0xe8e4dc);
      // 路基与双幅四车道沥青面
      p.push({ geo: box(18.6, 0.40, 18.0, 0, 0.20, 0), color: curb });
      p.push({ geo: box(14.2, 0.08, 18.0, 0, 0.42, 0), color: asphalt });
      // 中央绿化隔离带（路缘石 + 绿篱灌木 + 景观小乔木）
      p.push({ geo: box(2.0, 0.26, 18.0, 0, 0.52, 0), color: curb });
      p.push({ geo: box(1.55, 0.45, 17.4, 0, 0.78, 0), color: green });
      for (const tz of [-5.5, 0.0, 5.5]) {
        p.push({ geo: cyl(0.14, 0.18, 1.4, 6, 0, 1.5, tz), color: srgb(0x5e4934) });
        const crown = new THREE.IcosahedronGeometry(0.82, 1);
        crown.translate(0, 2.5, tz);
        p.push({ geo: crown, color: shrub });
      }
      // 双幅白色虚线分道线 + 两侧机非隔离护栏 + 宽体人行道
      for (const s of [-1, 1]) {
        for (let z = -7.2; z <= 7.2; z += 3.6) {
          p.push({ geo: box(0.12, 0.03, 1.9, s * 4.05, 0.47, z), color: white });
        }
        p.push({ geo: box(0.12, 0.03, 18.0, s * 6.85, 0.47, 0), color: white });
        p.push({ geo: box(0.16, 0.65, 18.0, s * 7.15, 0.76, 0), color: fence }); // 机非护栏
        p.push({ geo: box(2.0, 0.22, 18.0, s * 8.25, 0.48, 0), color: walk });
      }
      // 中央双臂主干道路灯
      for (const lz of [-4.2, 4.2]) {
        p.push({ geo: cyl(0.11, 0.15, 5.6, 8, 0, 3.25, lz), color: pole });
        p.push({ geo: box(3.4, 0.11, 0.11, 0, 5.95, lz), color: pole });
        for (const s of [-1, 1]) {
          p.push({ geo: box(0.45, 0.13, 0.22, s * 1.6, 5.88, lz), color: lamp });
        }
      }
      register('road_asphalt_4lane', '28 城市四车道沥青主干道', '道路系统', '18.6m × 18.0m × 6.2m',
        '城市主干道标准段：双向四车道深灰沥青、中央绿篱与乔木隔离带、白虚分道线、机非隔离护栏、宽体人行道与中央双臂路灯', p, 'roadDeck');
    }

    // 29. 城际六车道高速公路 (高速路)
    {
      const p = [];
      const slope = srgb(0x7d9e62), base = srgb(0x9a968e), asphalt = srgb(0x3f454c);
      const white = srgb(0xf2f0eb), yellow = srgb(0xe8bd38), rail = srgb(0xbec4ca);
      const shield = srgb(0x7ca2bc), gantry = srgb(0x7d8690), signBlue = srgb(0x1f629e), signGreen = srgb(0x2a7d4a);
      // 路基草坡 + 混凝土路肩
      p.push({ geo: box(24.0, 0.7, 22.0, 0, 0.35, 0), color: slope });
      p.push({ geo: box(21.4, 0.28, 22.0, 0, 0.82, 0), color: base });
      p.push({ geo: box(19.8, 0.10, 22.0, 0, 1.0, 0), color: asphalt });
      // 中央波形钢护栏 + 绿色防眩板
      p.push({ geo: box(0.65, 0.72, 22.0, 0, 1.38, 0), color: rail });
      for (let z = -9.5; z <= 9.5; z += 1.6) {
        p.push({ geo: box(0.14, 0.48, 0.28, 0, 1.92, z), color: signGreen });
      }
      // 双向六车道分道虚线 + 应急车道黄实线 + 两侧声屏障
      for (const s of [-1, 1]) {
        p.push({ geo: box(0.14, 0.03, 22.0, s * 0.75, 1.06, 0), color: yellow });
        p.push({ geo: box(0.14, 0.03, 22.0, s * 8.15, 1.06, 0), color: white });
        for (const lx of [3.2, 5.65]) {
          for (let z = -9.0; z <= 9.0; z += 4.2) {
            p.push({ geo: box(0.12, 0.03, 2.2, s * lx, 1.06, z), color: white });
          }
        }
        // 外侧防撞护栏 + 隔音屏障（立柱 + 浅蓝灰声屏）
        p.push({ geo: box(0.28, 0.85, 22.0, s * 9.85, 1.44, 0), color: rail });
        p.push({ geo: box(0.14, 2.1, 22.0, s * 10.15, 2.65, 0), color: shield });
        for (let z = -9.0; z <= 9.0; z += 4.5) {
          p.push({ geo: box(0.24, 2.8, 0.24, s * 10.18, 2.4, z), color: gantry });
        }
      }
      // 跨高速钢桁架龙门架 + 绿底/蓝底高速指路牌
      for (const s of [-1, 1]) {
        p.push({ geo: box(0.55, 6.4, 0.55, s * 10.35, 4.2, -2.0), color: gantry });
      }
      p.push({ geo: box(21.2, 0.55, 0.55, 0, 7.15, -2.0), color: gantry });
      p.push({ geo: box(4.6, 1.85, 0.16, -4.6, 6.45, -1.65), color: signGreen });
      p.push({ geo: box(4.6, 1.85, 0.16, 4.6, 6.45, -1.65), color: signBlue });
      p.push({ geo: box(3.4, 0.28, 0.18, -4.6, 6.75, -1.55), color: white });
      p.push({ geo: box(3.4, 0.28, 0.18, 4.6, 6.75, -1.55), color: white });
      register('road_highway_6lane', '29 城际六车道高速公路', '道路系统', '24.0m × 22.0m × 7.6m',
        '高等级封闭高速：路基边坡、双向六车道+应急车道标线、中央波形护栏与防眩板、两侧隔音屏障及跨路龙门架高速指路牌', p, 'roadDeck');
    }

    // 30. 城市高架桥与匝道标准段 (高架桥)
    {
      const p = [];
      const pier = srgb(0xaba79e), girder = srgb(0xc6c2b8), asphalt = srgb(0x464d54);
      const rail = srgb(0xe0dcd4), yellow = srgb(0xe8bd38), white = srgb(0xf2f0eb);
      const pole = srgb(0x5e6770), lamp = srgb(0xfff1c4);
      // 地面辅道参考基准（含双柱基础承台）
      p.push({ geo: box(11.4, 0.24, 22.0, 0, 0.12, 0), color: srgb(0x7c8288) });
      p.push({ geo: box(7.6, 0.06, 22.0, 0, 0.26, 0), color: srgb(0x565d64) });
      for (const pz of [-6.5, 6.5]) {
        // 承台 + 双柱花瓶桥墩 + 预应力盖梁
        p.push({ geo: box(5.4, 0.6, 2.2, 0, 0.5, pz), color: pier });
        for (const sx of [-1.75, 1.75]) {
          p.push({ geo: box(1.05, 5.2, 1.25, sx, 3.25, pz), color: pier });
        }
        p.push({ geo: box(8.6, 0.95, 1.65, 0, 6.1, pz), color: girder });
      }
      // 主线双幅大跨度箱梁 + 挑臂翼板
      p.push({ geo: box(6.8, 1.1, 22.0, 0, 7.05, 0), color: girder });
      p.push({ geo: box(10.6, 0.34, 22.0, 0, 7.75, 0), color: rail });
      p.push({ geo: box(9.5, 0.10, 22.0, 0, 7.95, 0), color: asphalt });
      // 中央防撞墙 + 两侧混凝土护栏与顶部金属栏杆
      p.push({ geo: box(0.45, 0.65, 22.0, 0, 8.32, 0), color: rail });
      for (const s of [-1, 1]) {
        p.push({ geo: box(0.38, 0.78, 22.0, s * 5.05, 8.32, 0), color: rail });
        p.push({ geo: box(0.10, 0.14, 22.0, s * 5.05, 8.95, 0), color: pole });
        // 标线
        p.push({ geo: box(0.12, 0.03, 22.0, s * 0.42, 8.01, 0), color: yellow });
        for (let z = -9.0; z <= 9.0; z += 4.0) {
          p.push({ geo: box(0.12, 0.03, 2.0, s * 2.65, 8.01, z), color: white });
        }
      }
      // 中央双臂高架路灯
      for (const lz of [-5.0, 5.0]) {
        p.push({ geo: cyl(0.09, 0.12, 2.8, 8, 0, 9.75, lz), color: pole });
        p.push({ geo: box(2.4, 0.10, 0.10, 0, 11.1, lz), color: pole });
        for (const s of [-1, 1]) {
          p.push({ geo: box(0.40, 0.12, 0.20, s * 1.15, 11.02, lz), color: lamp });
        }
      }
      register('road_viaduct_ramp', '30 双幅四车道城市高架桥', '道路系统', '11.4m × 22.0m × 11.3m',
        '城市快速高架标准段：双柱盖梁桥墩与承台、大跨度箱梁挑臂、四车道沥青与标线、中央防撞墙、金属栏杆、双臂高架路灯及地面辅道基准', p, 'roadDeck');
    }

    const byId = {};
    catalog.forEach(item => { byId[item.id] = item; });
    return { catalog, byId };
  }

  window.Diorama3D.buildAssetCatalog = buildAssetCatalog;
})();
