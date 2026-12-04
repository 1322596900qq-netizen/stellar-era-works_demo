'use strict';
// ==================== 9. CANVAS RENDERER (Byzantium / Shibuya Dense Streetfront Fabric!) ====================
    const canvas = document.getElementById('sim-canvas');
    const ctx = canvas.getContext('2d');
    function resizeCanvas() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function render() {
      const W = window.innerWidth, H = window.innerHeight;
      ctx.clearRect(0, 0, W, H);
      // Dark architectural canvas in Shibuya RCI / LandValue / Plan views; warm medieval grass in Street View!
      ctx.fillStyle = (viewMode === 'category' || viewMode === 'landvalue' || viewMode === 'logistics') ? '#0d1522' : (viewMode === 'plan' ? '#122019' : '#4f7d3e');
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.translate(W * 0.5, H * 0.5);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);

      // Forests
      for (const f of state.forests) {
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(34,84,38,0.52)'; ctx.fill();
        ctx.strokeStyle = 'rgba(74,222,128,0.35)'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]); ctx.stroke(); ctx.setLineDash([]);
        if (viewMode !== 'logistics') {
          for (const t of f.trees) {
            ctx.beginPath(); ctx.arc(t.x, t.y, t.sz, 0, Math.PI * 2); ctx.fillStyle = '#1e5628'; ctx.fill();
            ctx.beginPath(); ctx.arc(t.x - 2, t.y - 2, t.sz * 0.55, 0, Math.PI * 2); ctx.fillStyle = '#2d7a3a'; ctx.fill();
          }
        }
        drawLabel(f.x, f.y - f.r - 12, `🌲 ${f.name}`, '#bbf7d0');
      }

      // Stone Quarries
      for (const q of state.quarries) {
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(100,116,139,0.45)'; ctx.fill();
        ctx.strokeStyle = 'rgba(203,213,225,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]); ctx.stroke(); ctx.setLineDash([]);
        for (const r of q.rocks) { ctx.fillStyle = '#94a3b8'; ctx.fillRect(r.x - r.sz * 0.5, r.y - r.sz * 0.4, r.sz, r.sz * 0.8); }
        drawLabel(q.x, q.y - q.r - 12, `🪨 ${q.name}`, '#e2e8f0');
      }

      // Land Value & Nuisance Overlay
      if (viewMode === 'landvalue') {
        for (const ind of state.industries) {
          if (ind.kind === 'freight') continue;
          ctx.beginPath(); ctx.arc(ind.x, ind.y, 175, 0, Math.PI * 2); ctx.fillStyle = 'rgba(239,68,68,0.20)'; ctx.fill();
        }
        for (const h of state.houses) {
          ctx.beginPath(); ctx.arc(h.x, h.y, 18, 0, Math.PI * 2);
          ctx.fillStyle = h.landValue >= 72 ? 'rgba(250,204,21,0.34)' : (h.landValue >= 56 ? 'rgba(16,185,129,0.28)' : 'rgba(56,189,248,0.14)');
          ctx.fill();
        }
      }

      // Zero-Waste Organic Polygon Farmland Mosaic (Manor Lords / Ostriv style)
      for (const f of state.farms) {
        if (f.pts && f.pts.length >= 3) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(f.pts[0].x, f.pts[0].y);
          for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i].x, f.pts[i].y);
          ctx.closePath();
          const prog = f.plowProgress === undefined ? 100 : f.plowProgress;
          if (prog <= 0) {
            // Planned agricultural parcel waiting to be plowed (visible in plan & normal as subtle outline!)
            ctx.fillStyle = 'rgba(132, 169, 60, 0.14)';
            ctx.fill();
            ctx.restore();
            ctx.beginPath();
            ctx.moveTo(f.pts[0].x, f.pts[0].y);
            for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i].x, f.pts[i].y);
            ctx.closePath();
            ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
            continue;
          }
          const scaleGrow = f.migrating ? Math.max(0.3, Math.min(1, (f.harvestLeft || 50) / 100)) : Math.max(0.28, prog / 100);
          ctx.translate(f.x, f.y);
          ctx.scale(scaleGrow, scaleGrow);
          ctx.translate(-f.x, -f.y);
          ctx.fillStyle = prog < 45 ? '#6e5235' : (prog < 75 ? '#7c9a3d' : (f.fill || '#b89436'));
          ctx.fill();
          ctx.clip();
          // Oriented plowed furrows clipped neatly inside polygon!
          ctx.translate(f.x, f.y);
          ctx.rotate(f.furrowAng || 0);
          ctx.strokeStyle = f.furrowCol || 'rgba(254,240,138,0.42)';
          ctx.lineWidth = 1.1;
          const span = (f.boundR || 35) + 8;
          for (let ly = -span; ly <= span; ly += 5.2) {
            ctx.beginPath(); ctx.moveTo(-span, ly); ctx.lineTo(span, ly); ctx.stroke();
          }
          ctx.restore();
          // Hairline hedgerow / earth ridge border
          ctx.beginPath();
          ctx.moveTo(f.pts[0].x, f.pts[0].y);
          for (let i = 1; i < f.pts.length; i++) ctx.lineTo(f.pts[i].x, f.pts[i].y);
          ctx.closePath();
          ctx.strokeStyle = f.kind === 'commercial' ? 'rgba(63, 74, 34, 0.85)' : '#a3e635';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }

      // REAL Closed ZonePolygon Rendering (matching Unity CityZoneView.cs & 01_city_builder_3d_zoning_sim.html!)
      const zonePalette = {
        residential_mixed: { fill: 'rgba(74, 222, 128, 0.22)', stroke: '#4ade80', text: '#86efac' },
        resource_town:     { fill: 'rgba(163, 230, 53, 0.20)', stroke: '#a3e635', text: '#d9f99d' },
        farmland:          { fill: 'rgba(250, 204, 21, 0.16)', stroke: '#facc15', text: '#fef08a' },
        forestry:          { fill: 'rgba(21, 128, 61, 0.28)',  stroke: '#22c55e', text: '#bbf7d0' },
        quarry:            { fill: 'rgba(148, 163, 184, 0.26)',stroke: '#cbd5e1', text: '#e2e8f0' },
      };
      for (const z of state.zones) {
        if (!z.pts || z.pts.length < 3) continue;
        const pal = zonePalette[z.kind] || zonePalette.residential_mixed;
        const isPlan = viewMode === 'plan';
        if (!isPlan && z.kind === 'residential_mixed') continue;

        ctx.beginPath();
        ctx.moveTo(z.pts[0].x, z.pts[0].y);
        for (let i = 1; i < z.pts.length; i++) ctx.lineTo(z.pts[i].x, z.pts[i].y);
        ctx.closePath();
        if (isPlan) { ctx.fillStyle = pal.fill; ctx.fill(); }
        ctx.strokeStyle = pal.stroke;
        ctx.lineWidth = isPlan ? 2.2 : 1.3;
        ctx.setLineDash(isPlan ? [] : [6, 5]);
        ctx.stroke();
        ctx.setLineDash([]);

        if (isPlan) {
          ctx.fillStyle = '#fef08a';
          for (const p of z.pts) { ctx.beginPath(); ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2); ctx.fill(); }
          const c = polyCentroid(z.pts);
          drawLabel(c.x, c.y, z.label + (z.migrating ? ' [迁出中]' : ''), pal.text);
        }
      }

      // Farm Granaries (粮仓)
      for (const g of state.granaries) {
        ctx.fillStyle = '#9a3412';
        ctx.fillRect(g.x - g.w * 0.5, g.y - g.h * 0.5, g.w, g.h);
        ctx.strokeStyle = '#fde047'; ctx.lineWidth = 1.6;
        ctx.strokeRect(g.x - g.w * 0.5, g.y - g.h * 0.5, g.w, g.h);
        if (cam.zoom > 0.55) drawLabel(g.x, g.y - 12, '🏚️粮仓', '#fde047');
      }

      // SEAMLESS 3-PASS ROAD RENDERER (Zero segmental joints — continuous smooth roads!)
      const roadW = s => s.kind === 'L1_stone' ? Math.max(7.2, 7.6 / Math.max(0.45, cam.zoom))
                       : (s.kind === 'L2_dirt' ? Math.max(2.0, 2.3 / Math.max(0.55, cam.zoom)) : Math.max(3.5, 3.8 / Math.max(0.5, cam.zoom)));
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';

      // Pass 1: Planned & Building roads + ALL Built road dark curbs/edges first!
      for (const s of state.roadNet.segs) {
        const a = getNode(state.roadNet, s.a), b = getNode(state.roadNet, s.b);
        if (!a || !b) continue;
        const w = roadW(s);
        if (s.state === 'planned') {
          ctx.strokeStyle = s.kind === 'L2_dirt' ? 'rgba(163,230,53,0.85)' : 'rgba(125,211,252,0.82)';
          ctx.lineWidth = Math.max(1.8, w * 0.78); ctx.setLineDash([5, 5]);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
        } else if (s.state === 'building') {
          ctx.strokeStyle = 'rgba(148,163,184,0.45)'; ctx.lineWidth = w; ctx.setLineDash([5, 5]);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
          const p = s.progress / 100;
          ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = w + 0.8;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + (b.x - a.x) * p, a.y + (b.y - a.y) * p); ctx.stroke();
        } else {
          ctx.strokeStyle = s.kind === 'L1_stone' ? '#1e293b' : (s.kind === 'L2_dirt' ? '#5c4b32' : '#6b5539');
          ctx.lineWidth = w + (s.kind === 'L1_stone' ? 2.6 : 1.4);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      // Pass 2: ALL Built road inner surfaces (merges seamlessly at every junction with ZERO seams!)
      for (const s of state.roadNet.segs) {
        if (s.state !== 'built') continue;
        const a = getNode(state.roadNet, s.a), b = getNode(state.roadNet, s.b);
        if (!a || !b) continue;
        ctx.strokeStyle = s.kind === 'L1_stone' ? '#cbd5e1' : (s.kind === 'L2_dirt' ? '#e7d6ad' : '#c8b082');
        ctx.lineWidth = roadW(s);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      // Pass 3: Stone Road centerlines & active upgrade previews
      for (const s of state.roadNet.segs) {
        if (s.state !== 'built') continue;
        const a = getNode(state.roadNet, s.a), b = getNode(state.roadNet, s.b);
        if (!a || !b) continue;
        if (s.kind === 'L1_stone') {
          ctx.strokeStyle = '#334155'; ctx.lineWidth = 1.0; ctx.setLineDash([6, 5]);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
        } else if (s.upgradeState === 'planned' || s.upgradeState === 'building') {
          ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = Math.max(7.2, 7.6 / Math.max(0.45, cam.zoom)); ctx.setLineDash([6, 5]);
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
        }
      }

      // Central Warehouse
      ctx.fillStyle = '#d97706'; ctx.fillRect(-13, -10, 26, 20);
      ctx.strokeStyle = '#fef3c7'; ctx.lineWidth = 2; ctx.strokeRect(-13, -10, 26, 20);
      drawLabel(0, -17, '🏛️ 中心仓库', '#fef08a');

      // Urban Crafts
      for (const cr of state.crafts) {
        ctx.fillStyle = cr.col; ctx.fillRect(cr.x - cr.w * 0.5, cr.y - cr.h * 0.5, cr.w, cr.h);
        ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 1.4; ctx.strokeRect(cr.x - cr.w * 0.5, cr.y - cr.h * 0.5, cr.w, cr.h);
      }

      // Houses (Street View: Terracotta/Byzantium roofs for Low, Dark-Green/Stone for Mid/High; RCI View: Shibuya-crisp 浅绿/深绿/墨绿!)
      for (const h of state.houses) {
        const isHigh = h.density === 'high', isMid = h.density === 'mid';
        const scale = isHigh ? 1.48 : (isMid ? 1.24 : 1.0);
        const bw = h.w * scale, bh = h.h * scale;
        ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(h.angle);
        // Subtle 2.5D shadow for tight Byzantium / Shibuya depth
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.fillRect(-bw * 0.5 + 1.8, -bh * 0.5 + 1.8, bw, bh);

        if (viewMode === 'normal') {
          ctx.fillStyle = isHigh ? '#064e3b' : (isMid ? '#15803d' : '#c96f43'); // Byzantium terracotta for low-density houses; Deep Green/Emerald for Mid/High!
          ctx.strokeStyle = isHigh ? '#fde047' : (isMid ? '#bbf7d0' : '#5e2c18');
        } else {
          ctx.fillStyle = isHigh ? '#064e3b' : (isMid ? '#15803d' : '#4ade80');
          ctx.strokeStyle = isHigh ? '#fde047' : (isMid ? '#bbf7d0' : '#052e16');
        }
        ctx.lineWidth = isHigh ? 2.2 : (isMid ? 1.6 : 0.9);
        ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
        ctx.strokeRect(-bw * 0.5, -bh * 0.5, bw, bh);
        if (isHigh) { ctx.fillStyle = '#34d399'; ctx.fillRect(-bw * 0.22, -bh * 0.22, bw * 0.44, bh * 0.44); }
        else if (state.isNight && state.speed <= 20) { ctx.fillStyle = '#fde047'; ctx.fillRect(-1.4, -1.2, 2.8, 2.4); }
        ctx.restore();
      }

      // Commercial Ribbon & Crossroads CBD (Shallow Blue -> Deep Blue -> Indigo CBD!)
      for (const sh of state.shops) {
        const isHigh = sh.density === 'high', isMid = sh.density === 'mid';
        const scale = isHigh ? 1.52 : (isMid ? 1.26 : 1.04);
        const bw = sh.w * scale, bh = sh.h * scale;
        ctx.save(); ctx.translate(sh.x, sh.y); ctx.rotate(sh.angle || 0);
        ctx.fillStyle = 'rgba(0,0,0,0.36)';
        ctx.fillRect(-bw * 0.5 + 2.0, -bh * 0.5 + 2.0, bw, bh);
        ctx.fillStyle = isHigh ? '#1e1b4b' : (isMid ? '#1d4ed8' : '#38bdf8');
        ctx.strokeStyle = isHigh ? '#93c5fd' : '#e0f2fe';
        ctx.lineWidth = isHigh ? 2.4 : (isMid ? 1.8 : 1.1);
        ctx.fillRect(-bw * 0.5, -bh * 0.5, bw, bh);
        ctx.strokeRect(-bw * 0.5, -bh * 0.5, bw, bh);
        ctx.restore();
      }

      // Demolition Flash Rings
      for (const fl of state.demolishFlashes) {
        ctx.beginPath(); ctx.arc(fl.x, fl.y, 13, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(244, 63, 94, ${Math.min(1, fl.ttl)})`; ctx.lineWidth = 2.8; ctx.stroke();
      }

      // Outer Industries
      for (const ind of state.industries) {
        const col = ind.kind === 'freight' ? '#f97316' : (ind.kind === 'quarry' ? '#64748b' : (ind.kind === 'kiln' ? '#dc2626' : '#ea580c'));
        ctx.fillStyle = ind.built ? col : 'rgba(245,158,11,0.35)';
        ctx.strokeStyle = ind.built ? '#fff7ed' : '#fbbf24'; ctx.lineWidth = 1.5;
        ctx.fillRect(ind.x - ind.w * 0.5, ind.y - ind.h * 0.5, ind.w, ind.h);
        ctx.strokeRect(ind.x - ind.w * 0.5, ind.y - ind.h * 0.5, ind.w, ind.h);
      }

      // Tents
      for (const t of state.tents) {
        ctx.beginPath(); ctx.moveTo(t.x, t.y - 5); ctx.lineTo(t.x + 5, t.y + 4); ctx.lineTo(t.x - 5, t.y + 4); ctx.closePath();
        ctx.fillStyle = '#f43f5e'; ctx.fill();
      }

      // Logistics Polylines
      if (viewMode === 'logistics') {
        for (const c of state.carts) {
          if (!c.path || c.path.length < 2) continue;
          ctx.strokeStyle = c.cargo === 'cutStone' ? '#38bdf8' : (c.cargo === 'food' ? '#facc15' : '#fb923c'); ctx.lineWidth = 3.0;
          ctx.beginPath(); ctx.moveTo(c.path[0].x, c.path[0].y);
          for (let i = 1; i < c.path.length; i++) ctx.lineTo(c.path[i].x, c.path[i].y);
          ctx.stroke();
        }
      }

      // Carts & Awake Citizens
      for (const c of state.carts) {
        ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(Math.atan2(c.dirY, c.dirX));
        ctx.fillStyle = c.cargo === 'cutStone' ? '#e2e8f0' : (c.cargo === 'food' ? '#eab308' : '#92400e');
        ctx.fillRect(-5, -3, 9, 6); ctx.strokeStyle = '#fef3c7'; ctx.lineWidth = 1.1; ctx.strokeRect(-5, -3, 9, 6);
        ctx.fillStyle = '#451a03'; ctx.fillRect(4, -2, 3.5, 4);
        ctx.restore();
      }
      ctx.fillStyle = '#fefce8';
      for (const w of state.walkers) { if (!w.sleeping) { ctx.beginPath(); ctx.arc(w.x, w.y, 1.8, 0, Math.PI * 2); ctx.fill(); } }

      ctx.restore();

      if (state.isNight && state.speed <= 20 && viewMode === 'normal') {
        ctx.fillStyle = 'rgba(7, 15, 36, 0.36)'; ctx.fillRect(0, 0, W, H);
      }
    }

    function drawLabel(x, y, text, color) {
      ctx.font = 'bold 11px Inter, sans-serif';
      const tw = ctx.measureText(text).width + 10;
      ctx.fillStyle = 'rgba(9,16,28,0.78)'; ctx.fillRect(x - tw * 0.5, y - 9, tw, 17);
      ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y - 0.5);
    }
