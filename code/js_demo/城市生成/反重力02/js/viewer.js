/**
 * @file js/viewer.js
 * @description Interactive 2D Cartographic & Urban Audit Viewer for TGBD-V5.7 Cross-Era City.
 *   Supports:
 *     - Mode 1: Full Cross-Era Functional City (all 9 zones + height shading + facilities)
 *     - Mode 2: Pure Road Network Audit (Buildings OFF, ZERO industrial overlays!)
 *     - Mode 3: Building Height Heatmap (Skyline Taper Inspector)
 *     - Mode 4: Tensor Cross-Field + Localized Rail Reverse Band (d <= 175m)
 *     - Mode 5: Baseline V2.13 Pure Road Network (Same Camera for Instant Comparison!)
 *     - Mode 6: Baseline V4.7.17 Pure Road Network (Same Camera for Instant Comparison!)
 *     - Mode 7: Stage A 8 Independent Small Functional Modules Showcase!
 *   Zero external dependencies, works offline via file:/// or local HTTP server.
 */
(function () {
  'use strict';

  const ZONE_STYLE = {
    cbd:           { fill: '#2563eb', edge: '#1e3a8a', wash: '#dbeafe', label: 'CBD 商务核心' },
    urban_village: { fill: '#d97757', edge: '#7c2d12', wash: '#f3e5d8', label: '城中村/高密过渡' },
    community_mid: { fill: '#d9a54c', edge: '#854d0e', wash: '#f4ebd9', label: '现代中密小区' },
    suburb_low:    { fill: '#b5b36b', edge: '#5c5a27', wash: '#ebeade', label: '低密郊区院落' },
    school_k12:    { fill: '#0284c7', edge: '#0c4a6e', wash: '#d6ecfa', label: '中小学校园' },
    hospital:      { fill: '#e11d48', edge: '#881337', wash: '#fce4ec', label: '综合医院院区' },
    university:    { fill: '#6366f1', edge: '#312e81', wash: '#e0e7ff', label: '大学城超街区' },
    industrial:    { fill: '#6b667a', edge: '#373042', wash: '#e4e0eb', label: '外围工业小镇' },
    park:          { fill: '#22c55e', edge: '#14532d', wash: '#c7e8c0', label: '任意多边形公园' },
  };

  let DATA = null;
  let canvas, ctx, terrCanvas;
  let viewMode = 'full'; // 'full' | 'pure_v5' | 'height' | 'tensor' | 'pure_v213' | 'pure_v4717' | 'modules'
  let cam = { cx: 0, cy: 120, scale: 0.145 }; // pixels per meter
  let dragging = false, lastX = 0, lastY = 0;
  let hoveredBldg = null;

  function shadeHex(hex, mult) {
    const h = hex.replace('#', '');
    const r = Math.max(0, Math.min(255, Math.round(parseInt(h.slice(0, 2), 16) * mult)));
    const g = Math.max(0, Math.min(255, Math.round(parseInt(h.slice(2, 4), 16) * mult)));
    const b = Math.max(0, Math.min(255, Math.round(parseInt(h.slice(4, 6), 16) * mult)));
    return `rgb(${r},${g},${b})`;
  }

  function heightColor(h) {
    const t = Math.max(0, Math.min(1, (h - 7) / 115));
    if (t < 0.25) return shadeLerp([180, 212, 130], [238, 198, 86], t / 0.25);
    if (t < 0.55) return shadeLerp([238, 198, 86], [234, 88, 12], (t - 0.25) / 0.30);
    return shadeLerp([234, 88, 12], [126, 34, 206], (t - 0.55) / 0.45);
  }
  function shadeLerp(c1, c2, t) {
    return `rgb(${Math.round(c1[0] + (c2[0] - c1[0]) * t)},${Math.round(c1[1] + (c2[1] - c1[1]) * t)},${Math.round(c1[2] + (c2[2] - c1[2]) * t)})`;
  }

  function bakeTerrainCanvas() {
    const terr = DATA.terr;
    const N = terr.length;
    const tc = document.createElement('canvas');
    tc.width = N; tc.height = N;
    const tctx = tc.getContext('2d');
    const img = tctx.createImageData(N, N);
    const d = img.data;
    for (let iy = 0; iy < N; iy++) {
      const ty = N - 1 - iy;
      const row = terr[ty];
      for (let ix = 0; ix < N; ix++) {
        const v = row[ix];
        const o = (iy * N + ix) * 4;
        if (v < 0.0) {
          d[o] = 171; d[o + 1] = 202; d[o + 2] = 217; d[o + 3] = 255;
        } else {
          const e = Math.min(1, Math.max(0, v));
          let r, g, b;
          if (e < 0.18) {
            const t = e / 0.18;
            r = 236 - t * 6; g = 233 - t * 6; b = 221 - t * 11;
          } else if (e < 0.42) {
            const t = (e - 0.18) / 0.24;
            r = 230 - t * 18; g = 227 - t * 16; b = 210 - t * 22;
          } else {
            const t = Math.min(1, (e - 0.42) / 0.30);
            r = 212 - t * 34; g = 211 - t * 36; b = 188 - t * 32;
          }
          d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
        }
      }
    }
    tctx.putImageData(img, 0, 0);
    terrCanvas = tc;
  }

  function w2s(x, y) {
    const w = canvas.width, h = canvas.height;
    return [w * 0.5 + (x - cam.cx) * cam.scale, h * 0.5 - (y - cam.cy) * cam.scale];
  }
  function s2w(sx, sy) {
    const w = canvas.width, h = canvas.height;
    return { x: cam.cx + (sx - w * 0.5) / cam.scale, y: cam.cy - (sy - h * 0.5) / cam.scale };
  }

  function drawPoly(pts, fill, stroke, lw) {
    if (!pts || pts.length < 3) return;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const [sx, sy] = w2s(Array.isArray(p) ? p[0] : p.x, Array.isArray(p) ? p[1] : p.y);
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 1; ctx.stroke(); }
  }

  function drawLine(pts, stroke, lw, dash) {
    if (!pts || pts.length < 2) return;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const [sx, sy] = w2s(Array.isArray(p) ? p[0] : p.x, Array.isArray(p) ? p[1] : p.y);
      if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (dash) ctx.setLineDash(dash); else ctx.setLineDash([]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawRailwaysAndStations() {
    const rw = Math.max(2.5, 8.4 * cam.scale);
    for (const rl of DATA.city.railways) {
      drawLine(rl.pts, '#0f172a', rw * 1.4);
      drawLine(rl.pts, '#f8fafc', rw * 0.78);
      drawLine(rl.pts, '#0f172a', rw * 0.75, [rw * 2.1, rw * 2.1]);
    }
    for (const st of DATA.city.stations) {
      drawPoly(st.rect, '#7c2d12', '#fef08a', Math.max(1.2, 2.0 * cam.scale));
    }
  }

  function drawMedieval(showBldgs) {
    for (const r of DATA.medRTyped) {
      const lw = r.tier === 'major' ? Math.max(1.4, 5.2 * cam.scale) :
        (r.tier === 'arterial' ? Math.max(0.9, 3.0 * cam.scale) : Math.max(0.5, 1.5 * cam.scale));
      if (r.tier === 'minor' && cam.scale < 0.22) continue;
      drawLine(r.pts, r.tier === 'major' ? '#c26a27' : (r.tier === 'arterial' ? '#d98a4e' : '#d6b492'), lw);
    }
    if (showBldgs) {
      const stroke = cam.scale > 0.55 ? '#9a5b2c' : null;
      for (const b of DATA.medB) drawPoly(b, '#d89c6a', stroke, 0.7);
    }
  }

  function drawRoadSet(majR, secR, artR, hwCorridors, isPure) {
    const artW = Math.max(0.8, 3.8 * cam.scale);
    for (const r of artR) drawLine(r.pts || r, isPure ? '#78889b' : '#94a3b8', artW);

    const secW = Math.max(1.8, 7.2 * cam.scale);
    for (const r of secR) {
      const pts = r.pts || r;
      drawLine(pts, isPure ? '#334155' : '#475569', secW + 1.4);
      drawLine(pts, '#f8fafc', Math.max(1.0, secW - 1.0));
    }

    const majW = Math.max(3.2, 13.0 * cam.scale);
    for (const r of majR) {
      const pts = r.pts || r;
      drawLine(pts, '#1e293b', majW + 2.2);
      drawLine(pts, isPure ? '#f59e0b' : '#fbbf24', Math.max(2.0, majW - 1.0));
    }

    if (hwCorridors && hwCorridors.length) {
      for (const hw of hwCorridors) drawLine(hw.pts || hw, '#dc2626', majW + 3.2);
    }
  }

  function renderModulesGallery() {
    const mods = DATA.smallModules;
    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, H);

    const cols = W > 900 ? 4 : 2;
    const rows = Math.ceil(mods.length / cols);
    const padX = 18, padY = 64, gap = 14;
    const cw = (W - padX * 2 - gap * (cols - 1)) / cols;
    const ch = (H - padY - 22 - gap * (rows - 1)) / rows;

    mods.forEach((item, idx) => {
      const r = Math.floor(idx / cols), c = idx % cols;
      const x0 = padX + c * (cw + gap), y0 = padY + r * (ch + gap);
      ctx.fillStyle = '#ebe7dc';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(x0, y0, cw, ch, 10); ctx.fill(); ctx.stroke();

      const hh = 42;
      ctx.fillStyle = '#1e293b';
      ctx.beginPath(); ctx.roundRect(x0, y0, cw, hh, [10, 10, 0, 0]); ctx.fill();

      ctx.fillStyle = '#f8fafc'; ctx.font = '700 12px "Microsoft YaHei", sans-serif';
      ctx.fillText(item.title, x0 + 10, y0 + 17);
      const st = item.stats;
      ctx.fillStyle = '#6ee7b7'; ctx.font = '10.5px "Microsoft YaHei", sans-serif';
      ctx.fillText(`${st.areaHa}ha | ${st.bldgCount}栋 | H:${st.hRange} | 越界:${st.bleed} 重叠:${st.overlap} 无路:${st.noRoad}`, x0 + 10, y0 + 34);

      const mod = item.mod;
      const xs = mod.boundary.map(p => p.x), ys = mod.boundary.map(p => p.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const span = Math.max(maxX - minX, maxY - minY, 1);
      const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5;
      const sc = Math.min(cw - 24, ch - hh - 24) / (span * 1.15);
      const ox = x0 + cw * 0.5, oy = y0 + hh + (ch - hh) * 0.5;
      const mpx = p => [ox + (p.x - cx) * sc, oy - (p.y - cy) * sc];
      const mPoly = (pts, fl, str, lw) => {
        if (!pts || pts.length < 3) return;
        ctx.beginPath();
        pts.forEach((p, i) => { const [px, py] = mpx(p); if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
        ctx.closePath();
        if (fl) { ctx.fillStyle = fl; ctx.fill(); }
        if (str) { ctx.strokeStyle = str; ctx.lineWidth = lw || 1; ctx.stroke(); }
      };

      mPoly(mod.boundary, item.key === 'university' || item.key === 'school_k12' ? '#dbe8d0' : '#e7e2d5', '#334155', 2);
      for (const pk of (mod.parks || [])) mPoly(pk.poly, '#88cc7e', '#4c9446', 1);
      for (const ft of (mod.features || [])) {
        if (ft.kind === 'athletic_track' || ft.kind === 'university_stadium_400m') {
          mPoly(ft.poly, '#c85a3b', '#ffffff', 1.2);
          if (ft.innerPoly) mPoly(ft.innerPoly, '#4ea845', '#ffffff', 1);
        } else if (ft.kind === 'park_lake') mPoly(ft.poly, '#6cc2e8', '#3b8ab0', 1);
        else if (ft.kind === 'storage_tank' || ft.kind === 'grain_silo') {
          const [px, py] = mpx({ x: ft.cx, y: ft.cy });
          ctx.beginPath(); ctx.arc(px, py, Math.max(2, ft.r * sc), 0, Math.PI * 2);
          ctx.fillStyle = '#cbd5e1'; ctx.fill(); ctx.strokeStyle = '#334155'; ctx.lineWidth = 1; ctx.stroke();
        } else if (ft.kind === 'park_tree') {
          const [px, py] = mpx({ x: ft.cx, y: ft.cy });
          ctx.beginPath(); ctx.arc(px, py, Math.max(2, ft.r * sc), 0, Math.PI * 2);
          ctx.fillStyle = '#3f8f3b'; ctx.fill();
        } else if (ft.kind === 'helipad_medical') {
          const [px, py] = mpx({ x: ft.cx, y: ft.cy });
          ctx.beginPath(); ctx.arc(px, py, Math.max(4, ft.r * sc), 0, Math.PI * 2);
          ctx.fillStyle = '#1e293b'; ctx.fill(); ctx.strokeStyle = '#facc15'; ctx.lineWidth = 1.5; ctx.stroke();
        }
      }
      for (const rd of (mod.internalRoads || [])) {
        ctx.beginPath();
        rd.pts.forEach((p, i) => { const [px, py] = mpx(p); if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
        ctx.strokeStyle = '#64748b'; ctx.lineWidth = 4; ctx.stroke();
        ctx.strokeStyle = '#f8fafc'; ctx.lineWidth = 2; ctx.stroke();
      }
      const zs = ZONE_STYLE[item.key] || ZONE_STYLE.community_mid;
      for (const b of (mod.buildings || [])) {
        mPoly(b.poly, b.zone === 'park' ? '#22c55e' : zs.fill, zs.edge, 1);
      }
    });
  }

  function render() {
    if (!DATA) return;
    if (viewMode === 'modules') { renderModulesGallery(); return; }

    const W = canvas.width, H = canvas.height;
    ctx.fillStyle = '#d8d4c5';
    ctx.fillRect(0, 0, W, H);

    // 1. Draw Terrain Raster
    const half = DATA.city.half;
    const [tx0, ty0] = w2s(-half, half);
    const [tx1, ty1] = w2s(half, -half);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(terrCanvas, tx0, ty0, tx1 - tx0, ty1 - ty0);

    // Baseline Pure-Road Comparisons (Same Camera!)
    if (viewMode === 'pure_v213' || viewMode === 'pure_v4717') {
      const bset = viewMode === 'pure_v213' ? DATA.v213 : DATA.v4717;
      drawMedieval(false);
      drawRoadSet(bset.majR, bset.secR, bset.artR, bset.hwCorridors, true);
      drawRailwaysAndStations();
      updateScaleHud();
      return;
    }

    const city = DATA.city;
    const showBldgs = (viewMode === 'full' || viewMode === 'height' || viewMode === 'tensor');
    const isPure = (viewMode === 'pure_v5');

    // 2. Parcel washes & Parks & Features (strictly hidden on Pure Road view!)
    if (showBldgs) {
      for (const pc of city.parcels) {
        const zs = ZONE_STYLE[pc.zone] || ZONE_STYLE.community_mid;
        drawPoly(pc.poly, viewMode === 'height' ? '#edeae0' : zs.wash, null);
      }
      for (const pk of city.parks) drawPoly(pk.poly, '#88cc7e', cam.scale > 0.45 ? '#4c9446' : null, 0.8);
      for (const ft of city.features) {
        if (ft.kind === 'athletic_track' || ft.kind === 'university_stadium_400m') {
          drawPoly(ft.poly, '#c85a3b', '#ffffff', 1.2);
          if (ft.innerPoly) drawPoly(ft.innerPoly, '#4ea845', '#ffffff', 0.9);
        } else if (ft.kind === 'park_lake') {
          drawPoly(ft.poly, '#6cc2e8', '#3b8ab0', 0.9);
        } else if (ft.kind === 'storage_tank' || ft.kind === 'grain_silo') {
          const [px, py] = w2s(ft.cx, ft.cy);
          ctx.beginPath(); ctx.arc(px, py, Math.max(2, ft.r * cam.scale), 0, Math.PI * 2);
          ctx.fillStyle = '#cbd5e1'; ctx.fill(); ctx.strokeStyle = '#334155'; ctx.lineWidth = 1; ctx.stroke();
        } else if (ft.kind === 'park_tree' && cam.scale > 0.38) {
          const [px, py] = w2s(ft.cx, ft.cy);
          ctx.beginPath(); ctx.arc(px, py, Math.max(1.8, ft.r * cam.scale), 0, Math.PI * 2);
          ctx.fillStyle = '#3f8f3b'; ctx.fill();
        } else if (ft.kind === 'helipad_medical' && cam.scale > 0.35) {
          const [px, py] = w2s(ft.cx, ft.cy);
          ctx.beginPath(); ctx.arc(px, py, Math.max(3, ft.r * cam.scale), 0, Math.PI * 2);
          ctx.fillStyle = '#1e293b'; ctx.fill(); ctx.strokeStyle = '#facc15'; ctx.lineWidth = 1.4; ctx.stroke();
        }
      }
    }

    // 3. Locked Medieval Old Town
    drawMedieval(showBldgs);

    // 4. Tier-4 & Tier-3 Roads
    const artW = Math.max(0.9, 4.0 * cam.scale);
    for (const r of city.artR) drawLine(r.pts, isPure ? '#78889b' : '#94a3b8', artW);
    const secW = Math.max(1.8, 7.6 * cam.scale);
    for (const r of city.secR) {
      drawLine(r.pts, isPure ? '#334155' : '#475569', secW + 1.4);
      drawLine(r.pts, '#f8fafc', Math.max(1.0, secW - 1.0));
    }

    // 5. Modern Buildings
    if (showBldgs) {
      const showEdge = cam.scale > 0.35;
      for (const b of city.buildings) {
        const zs = ZONE_STYLE[b.zone] || ZONE_STYLE.community_mid;
        const fill = viewMode === 'height'
          ? heightColor(b.h || 15)
          : shadeHex(zs.fill, 1.12 - Math.min(1, (b.h || 15) / 115) * 0.34);
        const isHov = hoveredBldg === b;
        drawPoly(b.poly, isHov ? '#facc15' : fill, isHov ? '#0f172a' : (showEdge ? zs.edge : null), isHov ? 2.2 : 0.8);
        if (cam.scale > 1.1 && b.h >= 20) {
          const [px, py] = w2s(b.cx, b.cy);
          ctx.fillStyle = '#ffffff'; ctx.font = '700 9px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(Math.round(b.h) + 'm', px, py);
        }
      }
    }

    // 6. Tier-2 Grade-2 Arterials (`majR`)
    const majW = Math.max(3.4, 13.5 * cam.scale);
    for (const r of city.majR) {
      drawLine(r.pts, '#1e293b', majW + 2.4);
      drawLine(r.pts, isPure ? '#f59e0b' : '#fbbf24', Math.max(2.0, majW - 1.0));
    }

    // 7. Railways, Stations & Orthogonal Rail Bridge Decks!
    drawRailwaysAndStations();
    for (const br of city.bridges) {
      drawLine([br.pL, br.pR], '#0f172a', majW + 3.6);
      drawLine([br.pL, br.pR], '#fcd34d', Math.max(2.0, majW - 0.5));
    }

    // 8. Optional Tensor Cross-Field + Localized Rail Reverse Band (d <= 175m) Overlay!
    if (viewMode === 'tensor' && DATA.tensorGrid) {
      // Highlight rail reverse tensor band (175m corridor) in translucent cyan
      ctx.save();
      ctx.globalAlpha = 0.16;
      for (const rl of city.railways) drawLine(rl.pts, '#06b6d4', Math.max(8, 350 * cam.scale));
      ctx.restore();

      const glen = Math.max(6, 52 * cam.scale);
      ctx.lineWidth = Math.max(1.0, 1.4 * Math.min(1.5, cam.scale * 4));
      for (const g of DATA.tensorGrid) {
        const [sx, sy] = w2s(g[0], g[1]);
        if (sx < -20 || sy < -20 || sx > W + 20 || sy > H + 20) continue;
        const ang = g[2], rw = g[3];
        const dx = Math.cos(ang) * glen * 0.5, dy = -Math.sin(ang) * glen * 0.5;
        ctx.strokeStyle = rw > 0.15 ? '#0891b2' : 'rgba(15, 23, 42, 0.55)';
        ctx.beginPath();
        ctx.moveTo(sx - dx, sy - dy); ctx.lineTo(sx + dx, sy + dy);
        ctx.moveTo(sx + dy, sy - dx); ctx.lineTo(sx - dy, sy + dx);
        ctx.stroke();
      }
    }

    // 9. Macro Anchor Labels when zoomed out
    if (showBldgs && cam.scale < 0.35) {
      const drawBadge = (x, y, text, bg) => {
        const [px, py] = w2s(x, y);
        ctx.font = '700 11px "Microsoft YaHei", sans-serif';
        const tw = ctx.measureText(text).width + 14;
        ctx.fillStyle = bg; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.roundRect(px - tw * 0.5, py - 10, tw, 20, 5); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(text, px, py);
      };
      drawBadge(0, 0, '中世纪老城 (锁定)', '#9a3412');
      if (city.anchors.cbd) drawBadge(city.anchors.cbd.x, city.anchors.cbd.y, 'CBD 商务核心', '#1d4ed8');
      if (city.anchors.university) drawBadge(city.anchors.university.x, city.anchors.university.y, '大学城超街区', '#4338ca');
      city.anchors.hospitals.forEach((h, i) => drawBadge(h.x, h.y, `综合医院${i + 1}`, '#be123c'));
      city.anchors.industrialTowns.forEach(ind => drawBadge(ind.x, ind.y, ind.name, '#475569'));
    }

    updateScaleHud();
  }

  function updateScaleHud() {
    const el = document.getElementById('scaleHud');
    if (!el) return;
    const targetPx = 120;
    const rawM = targetPx / cam.scale;
    const nice = [50, 100, 200, 500, 1000, 2000].find(v => v >= rawM * 0.7) || 1000;
    const px = Math.round(nice * cam.scale);
    el.innerHTML = `<div>比例尺: 0 — ${nice >= 1000 ? (nice / 1000) + 'km' : nice + 'm'}</div><div class="scale-bar-line" style="width:${px}px"></div>`;
  }

  function pickBuildingAt(wx, wy) {
    if (!DATA || (viewMode !== 'full' && viewMode !== 'height' && viewMode !== 'tensor')) return null;
    for (let i = DATA.city.buildings.length - 1; i >= 0; i--) {
      const b = DATA.city.buildings[i];
      if (Math.hypot(wx - b.cx, wy - b.cy) > Math.max(b.w, b.d) * 0.75) continue;
      // Point in convex rect check
      const pts = b.poly;
      let inside = false;
      for (let k = 0, j = pts.length - 1; k < pts.length; j = k++) {
        const xi = pts[k].x, yi = pts[k].y, xj = pts[j].x, yj = pts[j].y;
        if (((yi > wy) !== (yj > wy)) && (wx < (xj - xi) * (wy - yi) / (yj - yi) + xi)) inside = !inside;
      }
      if (inside) return b;
    }
    return null;
  }

  function fitFullCity() {
    const sz = Math.min(canvas.width, canvas.height);
    cam.cx = 0; cam.cy = 80;
    cam.scale = (sz * 0.90) / (DATA.city.half * 2);
    render();
  }

  function jumpTo(x, y, spanM) {
    if (viewMode === 'modules') setMode('full');
    cam.cx = x; cam.cy = y;
    cam.scale = Math.min(canvas.width, canvas.height) / spanM;
    render();
  }

  function setMode(m) {
    viewMode = m;
    document.querySelectorAll('[data-mode]').forEach(el => {
      el.classList.toggle('active', el.getAttribute('data-mode') === m);
    });
    const modeNames = {
      full: '全城功能总图（9大功能区 + 真实建筑高度）',
      pure_v5: '去建筑纯路网审图 — TGBD-V5.7（严禁叠加工业区色块）',
      height: '建筑高度与天际线梯度热力图（7m → 132m）',
      tensor: '连续张量场 + 铁路175m局部反转带叠加',
      pure_v213: '历史基线对比 — V2.13 铁路张量场纯路网（同视角对比）',
      pure_v4717: '历史基线对比 — V4.7.17 主线纯路网（同视角对比）',
      modules: '阶段A：8 大功能小模块独立不规则地块验收总览',
    };
    const pill = document.getElementById('modeLabel');
    if (pill) pill.textContent = modeNames[m] || m;
    render();
  }

  function populateKpiAndJumps() {
    const au = DATA.city.audit;
    const b4 = DATA.baselineAudit.audit4717;
    const b2 = DATA.baselineAudit.audit213;
    const tb = document.getElementById('kpiBody');
    const rows = [
      ['孤立路网孤岛', b4.isolatedIslands, b2.isolatedIslands, au.roads.isolatedIslands, true],
      ['主干平行重叠<55m', b4.parallelCloseMajUnder55m, b2.parallelCloseMajUnder55m, au.roads.parallelCloseMajUnder55m, true],
      ['次干断头率', b4.secDeadEndPct + '%', b2.secDeadEndPct + '%', au.roads.secDeadEndPct + '%', true],
      ['主干急弯(>62°)', b4.sharpBendsMaj, b2.sharpBendsMaj, au.roads.sharpBendsMaj, true],
      ['斜交铁 / 次干穿铁', `${b4.railCrossings.obliqueMajUnder55deg}/${b4.railCrossings.sec}`, `${b2.railCrossings.obliqueMajUnder55deg}/${b2.railCrossings.sec}`, `${au.roads.railCrossings.obliqueMajUnder55deg}/${au.roads.railCrossings.sec}`, true],
      ['工业小镇主干直达', '-', '0%', au.industrialAccess.allConnectedPct + '%', false],
      ['现代建筑 / 高度', '无高度', '0栋', `${au.buildings.totalModernBuildings}栋`, false],
      ['涉水 / 建筑重叠', '-', '-', `${au.buildings.waterOverlap}/${au.buildings.bldgOverlaps}`, true],
    ];
    tb.innerHTML = rows.map(r => `
      <tr>
        <td>${r[0]}</td>
        <td class="kpi-warn">${r[1]}</td>
        <td class="kpi-bad">${r[2]}</td>
        <td class="kpi-good">${r[3]}</td>
      </tr>
    `).join('');

    const anc = DATA.city.anchors;
    const jEl = document.getElementById('jumpGrid');
    const jumps = [
      ['全城总览', () => fitFullCity()],
      ['CBD + 西站', () => jumpTo(anc.cbd.x, anc.cbd.y, 1050)],
      ['大学城超街区', () => jumpTo(anc.university.x, anc.university.y, 760)],
      ['正交跨铁桥', () => jumpTo(DATA.city.bridges[0].x, DATA.city.bridges[0].y, 820)],
      ['矿业小镇', () => jumpTo(anc.industrialTowns[0].x, anc.industrialTowns[0].y, 900)],
      ['林业小镇', () => jumpTo(anc.industrialTowns[1].x, anc.industrialTowns[1].y, 900)],
      ['石化小镇', () => jumpTo(anc.industrialTowns[2].x, anc.industrialTowns[2].y, 900)],
      ['农产小镇', () => jumpTo(anc.industrialTowns[3].x, anc.industrialTowns[3].y, 900)],
    ];
    jEl.innerHTML = '';
    jumps.forEach(([label, fn]) => {
      const b = document.createElement('button');
      b.className = 'jump-btn'; b.textContent = label;
      b.onclick = fn;
      jEl.appendChild(b);
    });
  }

  function resize() {
    const wrap = document.getElementById('canvasWrap');
    canvas.width = wrap.clientWidth;
    canvas.height = wrap.clientHeight;
    render();
  }

  function initWithData(bundle) {
    DATA = bundle;
    canvas = document.getElementById('cityCanvas');
    ctx = canvas.getContext('2d');
    bakeTerrainCanvas();
    populateKpiAndJumps();

    window.addEventListener('resize', resize);
    resize();
    fitFullCity();
    setMode('full');

    document.querySelectorAll('[data-mode]').forEach(btn => {
      btn.addEventListener('click', () => setMode(btn.getAttribute('data-mode')));
    });
    document.getElementById('toggleSideBtn').addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('collapsed');
      setTimeout(resize, 20);
    });

    const wrap = document.getElementById('canvasWrap');
    const tip = document.getElementById('tooltip');

    canvas.addEventListener('mousedown', e => {
      if (viewMode === 'modules') return;
      dragging = true; lastX = e.clientX; lastY = e.clientY;
      wrap.classList.add('dragging');
    });
    window.addEventListener('mouseup', () => { dragging = false; wrap.classList.remove('dragging'); });
    window.addEventListener('mousemove', e => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
      if (dragging) {
        cam.cx -= (e.clientX - lastX) / cam.scale;
        cam.cy += (e.clientY - lastY) / cam.scale;
        lastX = e.clientX; lastY = e.clientY;
        render();
        return;
      }
      if (sx >= 0 && sy >= 0 && sx <= rect.width && sy <= rect.height && viewMode !== 'modules') {
        const w = s2w(sx, sy);
        const hit = pickBuildingAt(w.x, w.y);
        if (hit !== hoveredBldg) { hoveredBldg = hit; render(); }
        if (hit) {
          const zs = ZONE_STYLE[hit.zone] || { label: hit.zone };
          tip.style.display = 'block';
          tip.style.left = Math.min(rect.width - 240, sx + 14) + 'px';
          tip.style.top = Math.min(rect.height - 110, sy + 14) + 'px';
          tip.innerHTML = `<strong>${zs.label}</strong> (${hit.kind})<br>尺码: ${hit.w}m × ${hit.d}m | 高度: <b>${hit.h}m</b> (${hit.floors}层)<br>3D资产映射: <code>${hit.assetRef}</code><br>临路状态: ${hit.hasRoadFrontage ? '100% 合法临路' : '否'}`;
        } else {
          tip.style.display = 'none';
        }
      }
    });

    canvas.addEventListener('wheel', e => {
      if (viewMode === 'modules') return;
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
      const before = s2w(sx, sy);
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      cam.scale = Math.max(0.06, Math.min(4.5, cam.scale * factor));
      const after = s2w(sx, sy);
      cam.cx += before.x - after.x;
      cam.cy += before.y - after.y;
      render();
    }, { passive: false });
  }

  window.addEventListener('DOMContentLoaded', () => {
    if (window.__TGBD_BUNDLE__) {
      initWithData(window.__TGBD_BUNDLE__);
    } else {
      fetch('./data/viewer_bundle_v57.json')
        .then(r => r.json())
        .then(initWithData)
        .catch(err => {
          document.getElementById('modeLabel').textContent = '请使用本地 HTTP 服务打开 index.html，或直接双击 index_standalone.html（零依赖离线版）';
          console.error(err);
        });
    }
  });
})();
