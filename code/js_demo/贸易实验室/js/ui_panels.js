/**
 * @file js/ui_panels.js
 * @description 可拖拽浮动统计面板体系（支持鼠标与触屏自由拖拽、折叠、置顶）：
 * 1. GDP与区域统计面板（国家GDP、人均GDP、14城排行榜、任意框选/套索结果）
 * 2. 资源产能与工业流水线配比面板（精确展示上游→仓库→下游数量关系、仓库水位与净产销）
 * 3. 维多利亚3市场物价与禁止出口政策面板（±60%价格波动、一键禁运）
 * 4. 独立科技树与实体运载面板（小人/马车/货车/火车/轮船演进）
 */
(function () {
  let topZ = 210;

  function makeDraggable(panelEl) {
    const handle = panelEl.querySelector('.panel-header');
    if (!handle) return;

    panelEl.addEventListener('pointerdown', () => {
      topZ += 1;
      panelEl.style.zIndex = topZ;
    });

    let dragging = false, startX = 0, startY = 0, origL = 0, origT = 0;

    handle.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      dragging = true;
      handle.setPointerCapture(e.pointerId);
      const rect = panelEl.getBoundingClientRect();
      origL = rect.left;
      origT = rect.top;
      startX = e.clientX;
      startY = e.clientY;
      panelEl.style.right = 'auto';
      panelEl.style.bottom = 'auto';
      panelEl.style.left = origL + 'px';
      panelEl.style.top = origT + 'px';
      e.preventDefault();
    });

    handle.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const nx = Math.max(4, Math.min(window.innerWidth - 120, origL + (e.clientX - startX)));
      const ny = Math.max(48, Math.min(window.innerHeight - 40, origT + (e.clientY - startY)));
      panelEl.style.left = nx + 'px';
      panelEl.style.top = ny + 'px';
    });

    const endDrag = () => { dragging = false; };
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);

    // 折叠与关闭按钮
    const colBtn = panelEl.querySelector('[data-action="collapse"]');
    if (colBtn) {
      colBtn.addEventListener('click', () => {
        panelEl.classList.toggle('collapsed');
        colBtn.textContent = panelEl.classList.contains('collapsed') ? '+' : '−';
      });
    }
    const closeBtn = panelEl.querySelector('[data-action="close"]');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        panelEl.classList.add('hidden');
        const toggleBtn = document.querySelector(`[data-panel-toggle="${panelEl.id}"]`);
        if (toggleBtn) toggleBtn.classList.remove('active');
      });
    }
  }

  class TradeLabUI {
    constructor(engine, renderer) {
      this.engine = engine;
      this.renderer = renderer;
      this.selectedNationId = 'D'; // 默认展示高科领视角
      this.gdpTab = 'nations';     // 'nations' | 'cities'
      this.resTab = 'pipelines';   // 'pipelines' | 'capacity'

      document.querySelectorAll('.float-panel').forEach(makeDraggable);
      this._bindPanelToggles();
      this._bindPriceModal();
      this.update();
    }

    _bindPanelToggles() {
      document.querySelectorAll('[data-panel-toggle]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-panel-toggle');
          const el = document.getElementById(id);
          if (!el) return;
          const willShow = el.classList.contains('hidden');
          el.classList.toggle('hidden', !willShow);
          btn.classList.toggle('active', willShow);
          if (willShow) {
            topZ += 1;
            el.style.zIndex = topZ;
          }
        });
      });
    }

    _bindPriceModal() {
      const modal = document.getElementById('priceModal');
      const closeBtn = document.getElementById('closePriceModal');
      if (closeBtn && modal) {
        closeBtn.addEventListener('click', () => modal.classList.remove('open'));
        modal.addEventListener('click', (e) => {
          if (e.target === modal) modal.classList.remove('open');
        });
      }
      const openModalBtn = document.getElementById('btnOpenPriceModal');
      if (openModalBtn && modal) {
        openModalBtn.addEventListener('click', () => {
          this.renderBasePriceTableModal();
          modal.classList.add('open');
        });
      }
    }

    renderBasePriceTableModal() {
      const body = document.getElementById('priceModalBody');
      if (!body) return;
      const GOODS = window.TradeAssets.GOODS;
      const GOODS_MAP = window.TradeAssets.GOODS_MAP;

      let rows = GOODS.map(g => {
        const inputsTxt = Object.keys(g.inputs).length
          ? Object.entries(g.inputs).map(([k, q]) => `${q}×${GOODS_MAP[k].name}`).join(' + ')
          : '自然资源采集';
        return `
          <tr>
            <td><span class="good-ico">${window.TradeAssets.getInlineSvg(g.icon, g.color)}</span> <b>${g.name}</b></td>
            <td><span style="color:${g.tier==='t2'?'#38bdf8':(g.tier==='t1'?'#fbbf24':'#94a3b8')}">${g.tierLabel}</span></td>
            <td class="num">Era ${g.era}</td>
            <td class="num" style="color:#6ee7b7">¥${g.minPrice}</td>
            <td class="num"><b>¥${g.basePrice}</b></td>
            <td class="num" style="color:#fca5a5">¥${g.maxPrice}</td>
            <td>${inputsTxt} → ${g.outputRate}/s</td>
            <td class="num" style="color:#fde68a">+¥${g.baseValueAdded}/s</td>
          </tr>`;
      }).join('');

      body.innerHTML = `
        <div style="margin-bottom:10px;color:#cbd5e1;line-height:1.6;">
          参考《维多利亚 3》有界供需定价模型：每种商品围绕基础价格在 <b>-60%（0.40×）至 +60%（1.60×）</b> 区间内随各岛本地供需动态浮动：
          <code>P = P_base × (1 + 0.60 × clamp((D - S) / max(D, S), -1, 1))</code>
        </div>
        <table class="stat-table" style="font-size:12px;">
          <thead>
            <tr>
              <th>商品</th><th>层级</th><th class="num">时代</th>
              <th class="num">下限(-60%)</th><th class="num">基础价</th><th class="num">上限(+60%)</th>
              <th>标准产线配方与速率</th><th class="num">基准增加值</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    }

    update() {
      const clockEl = document.getElementById('simClock');
      if (clockEl) {
        clockEl.textContent = `第 ${this.engine.dayCount} 天 · 航运 ${this.engine.ships.length} 艘`;
      }
      this._renderGdpPanel();
      this._renderResourcePipelinePanel();
      this._renderMarketPolicyPanel();
      this._renderTechTransportPanel();
    }

    _renderGdpPanel() {
      const body = document.getElementById('panelGdpBody');
      if (!body || document.getElementById('panelGdp').classList.contains('hidden')) return;

      const totalGdp = this.engine.nations.reduce((s, n) => s + n.gdp, 0);
      const totalPop = this.engine.nations.reduce((s, n) => s + n.totalPop, 0);
      const worldPerCapita = totalPop > 0 ? totalGdp / (totalPop / 1000) : 0;

      let contentHtml = '';
      if (this.gdpTab === 'nations') {
        const sorted = [...this.engine.nations].sort((a, b) => b.gdp - a.gdp);
        const rows = sorted.map(n => {
          const net = Math.round(n.goldTradeNet || 0);
          const netColor = net >= 0 ? '#34d399' : '#f87171';
          return `
          <tr style="cursor:pointer" data-focus-nation="${n.id}">
            <td><span class="civ-dot" style="background:${n.color}"></span><b>${n.shortName}</b></td>
            <td class="num">¥${Math.round(n.gdp).toLocaleString()}</td>
            <td class="num" style="color:#38bdf8">¥${Math.round(n.perCapitaGdp)}</td>
            <td class="num" style="color:#facc15">${Math.round(n.gold).toLocaleString()}金</td>
            <td class="num" style="color:${netColor}">${net >= 0 ? '+' : ''}${net}</td>
          </tr>`;
        }).join('');
        contentHtml = `
          <table class="stat-table">
            <thead><tr><th>文明(定位)</th><th class="num">总GDP</th><th class="num">人均</th><th class="num">黄金国库</th><th class="num">贸易差</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>`;
      } else {
        const sortedCities = [...this.engine.allCities].sort((a, b) => b.gdp - a.gdp);
        const rows = sortedCities.map(c => {
          const n = this.engine.nations.find(x => x.id === c.nationId);
          const sat = Math.round((c.satisfaction || 0) * 100);
          const satColor = sat >= 75 ? '#34d399' : (sat >= 45 ? '#fbbf24' : '#f87171');
          const shortTxt = (c.shortages && c.shortages.length) ? `缺:${c.shortages.slice(0,2).join('/')}` : '充足';
          return `
            <tr>
              <td><span class="civ-dot" style="background:${n.color}"></span>${c.name} <span style="color:#64748b;font-size:10px">${shortTxt}</span></td>
              <td class="num">¥${Math.round(c.gdp).toLocaleString()}</td>
              <td class="num" style="color:#38bdf8">¥${Math.round(c.perCapita)}</td>
              <td class="num" style="color:${satColor}">${sat}%</td>
            </tr>`;
        }).join('');
        contentHtml = `
          <table class="stat-table">
            <thead><tr><th>14城与紧缺品</th><th class="num">城市GDP</th><th class="num">人均</th><th class="num">满足度</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>`;
      }

      body.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">四岛世界总 GDP</div><div class="kpi-val">¥${Math.round(totalGdp).toLocaleString()}</div></div>
          <div class="kpi-card"><div class="kpi-label">世界平均人均 GDP</div><div class="kpi-val" style="color:#38bdf8">¥${Math.round(worldPerCapita)}</div></div>
        </div>
        <div class="sub-tabs">
          <button class="sub-tab ${this.gdpTab==='nations'?'active':''}" data-gdp-tab="nations">国家 GDP</button>
          <button class="sub-tab ${this.gdpTab==='cities'?'active':''}" data-gdp-tab="cities">14 城市排行</button>
        </div>
        ${contentHtml}
      `;

      body.querySelectorAll('[data-gdp-tab]').forEach(b => {
        b.onclick = () => { this.gdpTab = b.getAttribute('data-gdp-tab'); this._renderGdpPanel(); };
      });
      body.querySelectorAll('[data-focus-nation]').forEach(tr => {
        tr.onclick = () => {
          const id = tr.getAttribute('data-focus-nation');
          this.selectedNationId = id;
          this.renderer.focusNation(id);
          this.update();
        };
      });
    }

    _renderResourcePipelinePanel() {
      const body = document.getElementById('panelResBody');
      if (!body || document.getElementById('panelRes').classList.contains('hidden')) return;

      const n = this.engine.nations.find(x => x.id === this.selectedNationId) || this.engine.nations[0];
      const nationTabs = this.engine.nations.map(x =>
        `<button class="sub-tab ${x.id===n.id?'active':''}" data-sel-nat="${x.id}" style="border-color:${x.id===n.id?x.color:''}">${x.id}·${x.shortName.slice(3)}</button>`
      ).join('');

      let inner = '';
      if (this.resTab === 'pipelines') {
        const cards = n.blueprints.map(bp => {
          const wh1 = bp.whIn;
          const wh2 = bp.whOut;
          const fill1 = wh1 ? Math.round((wh1.totalStock / wh1.capacity) * 100) : 0;
          const fill2 = wh2 ? Math.round((wh2.totalStock / wh2.capacity) * 100) : 0;
          const badges = (bp.goodsList || []).slice(0, 6).map(gid => {
            const g = window.TradeAssets.GOODS_MAP[gid];
            return `<span class="pipe-node"><span class="good-ico">${window.TradeAssets.getInlineSvg(g.icon, g.color)}</span>${g.name}</span>`;
          }).join(' ');

          return `
            <div class="pipe-card">
              <div class="pipe-header">
                <span>${bp.title}</span>
                <span style="color:#38bdf8">PCB集群 ${bp.rawCount}+${bp.procCount}台</span>
              </div>
              <div style="font-size:10.5px;color:#fde68a;margin-bottom:5px;">${bp.ratioText}</div>
              <div class="pipe-flow">
                ${badges}
                <span class="pipe-arrow">→</span>
                <span class="pipe-node">中继仓 ${fill1}% <span class="wh-bar-wrap"><span class="wh-bar-fill" style="width:${fill1}%;background:#38bdf8"></span></span></span>
                <span class="pipe-arrow">→</span>
                <span class="pipe-node">成品仓 ${fill2}%</span>
              </div>
            </div>`;
        }).join('');
        inner = cards;
      } else {
        const rows = window.TradeAssets.GOODS.map(g => {
          const m = n.market[g.id];
          const net = m.prodRate - m.consRate;
          const netColor = net > 0.05 ? '#34d399' : (net < -0.05 ? '#f87171' : '#94a3b8');
          const resMult = g.tier === 'raw' ? `${(n.resources[g.id] || 0).toFixed(1)}×` : '—';
          return `
            <tr>
              <td><span class="good-ico">${window.TradeAssets.getInlineSvg(g.icon, g.color)}</span> ${g.name}</td>
              <td class="num" style="color:#94a3b8">${resMult}</td>
              <td class="num">${m.prodRate.toFixed(1)}</td>
              <td class="num">${m.consRate.toFixed(1)}</td>
              <td class="num" style="color:${netColor}">${net >= 0 ? '+' : ''}${net.toFixed(1)}</td>
              <td class="num">${Math.round(m.stock)}</td>
            </tr>`;
        }).join('');
        inner = `
          <table class="stat-table">
            <thead><tr><th>商品</th><th class="num">矿丰度</th><th class="num">产/s</th><th class="num">耗/s</th><th class="num">净值</th><th class="num">库存</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>`;
      }

      body.innerHTML = `
        <div class="sub-tabs">${nationTabs}</div>
        <div class="sub-tabs">
          <button class="sub-tab ${this.resTab==='pipelines'?'active':''}" data-res-tab="pipelines">流水线与仓库配比</button>
          <button class="sub-tab ${this.resTab==='capacity'?'active':''}" data-res-tab="capacity">资源与产能总表</button>
        </div>
        ${inner}
      `;

      body.querySelectorAll('[data-sel-nat]').forEach(b => {
        b.onclick = () => { this.selectedNationId = b.getAttribute('data-sel-nat'); this.update(); };
      });
      body.querySelectorAll('[data-res-tab]').forEach(b => {
        b.onclick = () => { this.resTab = b.getAttribute('data-res-tab'); this._renderResourcePipelinePanel(); };
      });
    }

    _renderMarketPolicyPanel() {
      const body = document.getElementById('panelMarketBody');
      if (!body || document.getElementById('panelMarket').classList.contains('hidden')) return;

      const n = this.engine.nations.find(x => x.id === this.selectedNationId) || this.engine.nations[0];
      const nationTabs = this.engine.nations.map(x =>
        `<button class="sub-tab ${x.id===n.id?'active':''}" data-mkt-nat="${x.id}" style="border-color:${x.id===n.id?x.color:''}">${x.id}·${x.shortName.slice(3)}</button>`
      ).join('');

      const polLabels = {
        free: { text: '自由', cls: 'pol-free' },
        tariff_low: { text: '10%税', cls: 'pol-tariff' },
        tariff_high: { text: '25%高税', cls: 'pol-tariff' },
        ban_export: { text: '🚫禁运', cls: 'pol-ban' }
      };

      const rows = window.TradeAssets.GOODS.map(g => {
        const m = n.market[g.id];
        const pct = Math.round(m.pctDelta * 100);
        const cls = pct > 12 ? 'price-high' : (pct < -12 ? 'price-low' : 'price-mid');
        const pol = polLabels[m.policy] || polLabels.free;
        return `
          <tr>
            <td><span class="good-ico">${window.TradeAssets.getInlineSvg(g.icon, g.color)}</span> ${g.name}</td>
            <td class="num">¥${m.price.toFixed(0)}</td>
            <td class="num"><span class="price-pill ${cls}">${pct >= 0 ? '+' : ''}${pct}%</span></td>
            <td class="num"><button class="policy-btn ${pol.cls}" data-pol-nat="${n.id}" data-pol-good="${g.id}" title="点击切换：自由 → 10%税 → 25%高税 → 禁止出口">${pol.text}</button></td>
          </tr>`;
      }).join('');

      body.innerHTML = `
        <div class="sub-tabs">${nationTabs}</div>
        <div style="font-size:10.5px;color:#94a3b8;margin-bottom:6px;">
          点击政策按钮可即时切换 <b>自由 / 关税 / 🚫禁止出口</b>（例如对岛D芯片或岛C原油禁运）。
        </div>
        <table class="stat-table">
          <thead><tr><th>商品</th><th class="num">现价</th><th class="num">波动(±60%)</th><th class="num">出口政策</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      `;

      body.querySelectorAll('[data-mkt-nat]').forEach(b => {
        b.onclick = () => { this.selectedNationId = b.getAttribute('data-mkt-nat'); this.update(); };
      });
      body.querySelectorAll('[data-pol-good]').forEach(b => {
        b.onclick = () => {
          this.engine.cyclePolicy(b.getAttribute('data-pol-nat'), b.getAttribute('data-pol-good'));
          this._renderMarketPolicyPanel();
        };
      });
    }

    _renderTechTransportPanel() {
      const body = document.getElementById('panelTechBody');
      if (!body || document.getElementById('panelTech').classList.contains('hidden')) return;

      const cards = this.engine.nations.map(n => {
        const landKey = this.engine.getBestLandTier(n);
        const seaKey = this.engine.getBestSeaTier(n);
        const railTxt = this.engine.hasRail(n) ? ' + 蒸汽火车' : '';
        const curNode = n.currentTechId ? this.engine.techNodes.find(t => t.id === n.currentTechId) : null;
        const pct = curNode ? Math.min(100, Math.round(n.researchPoints / curNode.cost * 100)) : 100;
        const unlockedCount = Object.keys(n.unlockedTechs).length;

        return `
          <div class="pipe-card">
            <div class="pipe-header">
              <span><span class="civ-dot" style="background:${n.color}"></span>${n.name}</span>
              <span style="color:#38bdf8">Era ${n.era} (${unlockedCount}/${this.engine.techNodes.length})</span>
            </div>
            <div style="font-size:10.5px;color:#cbd5e1;margin-bottom:4px;">
              运载：${window.TRANSPORT_TIERS[landKey].name}${railTxt} / ${window.TRANSPORT_TIERS[seaKey].name}
            </div>
            <div style="display:flex;align-items:center;gap:6px;font-size:10.5px;color:#94a3b8;">
              <span style="flex:1">${curNode ? `研发中：${curNode.name}` : '✅ 全部核心科技已解锁'}</span>
              <span class="wh-bar-wrap" style="width:74px"><span class="wh-bar-fill" style="width:${pct}%;background:${n.color}"></span></span>
              <span>${pct}%</span>
            </div>
          </div>`;
      }).join('');

      body.innerHTML = cards;
    }

    showRegionResult(res, modeLabel) {
      const card = document.getElementById('regionCard');
      if (!card) return;
      if (!res || res.cells <= 0) {
        card.classList.remove('visible');
        return;
      }
      const total = Math.max(1, res.primaryGdp + res.secondaryGdp + res.serviceGdp);
      const pPct = Math.round(res.primaryGdp / total * 100);
      const sPct = Math.round(res.secondaryGdp / total * 100);
      const vPct = Math.max(0, 100 - pPct - sPct);

      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <b style="color:#38bdf8">📐 ${modeLabel}实时统计（耗时 ${res.queryMs.toFixed(2)} ms）</b>
          <button class="btn btn-xs" id="btnClearSel">清除选区</button>
        </div>
        <div style="display:flex;gap:14px;flex-wrap:wrap;font-variant-numeric:tabular-nums;">
          <span>区域 GDP：<b style="color:#fde68a">¥${Math.round(res.gdp).toLocaleString()}</b></span>
          <span>区域人口：<b>${Math.round(res.pop).toLocaleString()}</b></span>
          <span>人均 GDP：<b style="color:#34d399">¥${Math.round(res.perCapita)}</b></span>
          <span style="color:#94a3b8">结构：农矿 ${pPct}% / 制造 ${sPct}% / 城市服务 ${vPct}%</span>
        </div>
      `;
      card.classList.add('visible');
      const clearBtn = document.getElementById('btnClearSel');
      if (clearBtn) {
        clearBtn.onclick = () => {
          this.renderer.selectionShape = null;
          card.classList.remove('visible');
        };
      }
    }
  }

  window.TradeLabUI = TradeLabUI;
})();
