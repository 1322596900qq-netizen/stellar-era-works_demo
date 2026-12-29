// js/lod_panel.js
// Unified 3-Table Live LOD Telemetry, Decimation % & One-Click Altitude Jump Panel (Era 4 Hard-Sci-Fi Future)
// Displays exact measured Triangles & Retention/Decimation % for:
//   1. Sci-Fi Buildings, 5 Megastructure Wonders & Starfleet Units (LOD0 / LOD1 / LOD2)
//   2. Contactless Maglev Rails, Plasma Conduits & Era 4 Quantum/Antimatter Products (LOD0 / LOD1 / LOD2)
//   3. tree.js Terraformed Biosphere Forest (LOD0 ~ LOD5)
(function () {
  'use strict';

  const TREE_TIERS = [
    { lod: 0, label: 'LOD0', startAlt: 0,    jumpAlt: 48 },
    { lod: 1, label: 'LOD1', startAlt: 80,   jumpAlt: 94 },
    { lod: 2, label: 'LOD2', startAlt: 180,  jumpAlt: 198 },
    { lod: 3, label: 'LOD3', startAlt: 360,  jumpAlt: 392 },
    { lod: 4, label: 'LOD4', startAlt: 750,  jumpAlt: 795 },
    { lod: 5, label: 'LOD5', startAlt: 1800, jumpAlt: 1880 },
  ];

  const BLDG_TIERS = [
    { lod: 0, key: 'lod0', label: 'LOD0', startAlt: 0,   jumpAlt: 56,  mapWorldLod: 0 },
    { lod: 1, key: 'lod1', label: 'LOD1', startAlt: 180, jumpAlt: 198, mapWorldLod: 2 },
    { lod: 2, key: 'lod2', label: 'LOD2', startAlt: 750, jumpAlt: 795, mapWorldLod: 4 },
  ];

  function altitudeToWorldLod(altM) {
    if (altM < 80) return 0;
    if (altM < 180) return 1;
    if (altM < 360) return 2;
    if (altM < 750) return 3;
    if (altM < 1800) return 4;
    return 5;
  }

  function worldLodToBldgIdx(wLod) {
    if (wLod <= 1) return 0;
    if (wLod <= 3) return 1;
    return 2;
  }

  function fmtNum(n) { return Math.round(n || 0).toLocaleString('en-US'); }
  function fmtPct(val, base) {
    if (!base || base <= 0) return '100%';
    const ret = (val / base) * 100;
    const red = Math.max(0, 100 - ret);
    if (ret >= 99.95) return '100%';
    return `${ret.toFixed(1)}% (-${red.toFixed(0)}%)`;
  }

  class FutureUnifiedLodPanel {
    constructor(opts) {
      this.container = opts.container;
      this.onJumpAltitude = opts.onJumpAltitude;
      this.onManualWorldLod = opts.onManualWorldLod;
      this.onToggleAutoMode = opts.onToggleAutoMode;

      this.autoMode = true;
      this.bldgTotals = [0, 0, 0];
      this.pipeResTotals = [0, 0, 0];
      this.treeTotals = [0, 0, 0, 0, 0, 0];
      this._buildDOM();
    }

    _buildDOM() {
      if (!this.container) return;
      this.container.innerHTML = `
        <div class="lod-panel-head">
          <div class="lod-alt-readout">
            相机高度: <b id="lod-alt-val">-- m</b>
            <span class="lod-active-badge" id="lod-active-badge">巨构LOD0 · 树LOD0</span>
          </div>
          <button id="btn-lod-auto" class="btn-ghost green active">⚡ 自动高度联动</button>
        </div>

        <div class="lod-subhead">
          <span>🌌 科幻建筑 / 五大奇观 / 星际舰队 LOD0–2（100%零损）</span>
          <span class="lod-hint">点击一键跳转</span>
        </div>
        <table class="lod-table" id="lod-bldg-table">
          <thead><tr><th>层级</th><th>三角形面数</th><th>占比 / 抽稀</th><th>起始高度</th><th>定位</th></tr></thead>
          <tbody>
            ${BLDG_TIERS.map((t) => `
              <tr data-blod-row="${t.lod}">
                <td class="col-tier" data-lock-wlod="${t.mapWorldLod}">${t.label}</td>
                <td class="col-tris" data-blod-tris="${t.lod}">--</td>
                <td class="col-pct" data-blod-pct="${t.lod}">--</td>
                <td class="col-alt">${t.startAlt}m</td>
                <td class="col-act"><button class="lod-jump-btn" data-jump-alt="${t.jumpAlt}">↗ ${t.jumpAlt}m</button></td>
              </tr>`).join('')}
          </tbody>
        </table>

        <div class="lod-subhead">
          <span>➰ 磁悬浮导轨 / 等离子管与四代产物 LOD0–2</span>
          <span class="lod-hint" id="lod-res-count">-- 件悬浮在运</span>
        </div>
        <table class="lod-table" id="lod-pipe-table">
          <thead><tr><th>层级</th><th>三角形面数</th><th>占比 / 抽稀</th><th>起始高度</th><th>定位</th></tr></thead>
          <tbody>
            ${BLDG_TIERS.map((t) => `
              <tr data-plod-row="${t.lod}">
                <td class="col-tier" data-lock-wlod="${t.mapWorldLod}">${t.label}</td>
                <td class="col-tris" data-plod-tris="${t.lod}">--</td>
                <td class="col-pct" data-plod-pct="${t.lod}">--</td>
                <td class="col-alt">${t.startAlt}m</td>
                <td class="col-act"><button class="lod-jump-btn" data-jump-alt="${t.jumpAlt}">↗ ${t.jumpAlt}m</button></td>
              </tr>`).join('')}
          </tbody>
        </table>

        <div class="lod-subhead">
          <span>🌲 tree.js 行星生态改造林地 LOD0–5（六层抽稀）</span>
          <span class="lod-hint" id="lod-tree-count">-- 棵</span>
        </div>
        <table class="lod-table" id="lod-tree-table">
          <thead><tr><th>层级</th><th>三角形面数</th><th>占比 / 抽稀</th><th>起始高度</th><th>定位</th></tr></thead>
          <tbody>
            ${TREE_TIERS.map((t) => `
              <tr data-tlod-row="${t.lod}">
                <td class="col-tier" data-lock-wlod="${t.lod}">${t.label}</td>
                <td class="col-tris" data-tlod-tris="${t.lod}">--</td>
                <td class="col-pct" data-tlod-pct="${t.lod}">--</td>
                <td class="col-alt">${t.startAlt}m</td>
                <td class="col-act"><button class="lod-jump-btn" data-jump-alt="${t.jumpAlt}">↗ ${t.jumpAlt}m</button></td>
              </tr>`).join('')}
          </tbody>
        </table>
      `;

      this.altValEl = this.container.querySelector('#lod-alt-val');
      this.badgeEl = this.container.querySelector('#lod-active-badge');
      this.autoBtn = this.container.querySelector('#btn-lod-auto');
      this.treeCountEl = this.container.querySelector('#lod-tree-count');
      this.resCountEl = this.container.querySelector('#lod-res-count');

      this.autoBtn.addEventListener('click', () => {
        this.setAutoMode(!this.autoMode);
        if (this.onToggleAutoMode) this.onToggleAutoMode(this.autoMode);
      });

      this.container.querySelectorAll('[data-jump-alt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const alt = parseFloat(btn.dataset.jumpAlt);
          this.setAutoMode(true);
          if (this.onToggleAutoMode) this.onToggleAutoMode(true);
          if (this.onJumpAltitude) this.onJumpAltitude(alt);
        });
      });

      this.container.querySelectorAll('[data-lock-wlod]').forEach((cell) => {
        cell.addEventListener('click', () => {
          const wl = parseInt(cell.dataset.lockWlod, 10);
          this.setAutoMode(false);
          if (this.onToggleAutoMode) this.onToggleAutoMode(false);
          if (this.onManualWorldLod) this.onManualWorldLod(wl);
        });
      });
    }

    setAutoMode(flag) {
      this.autoMode = !!flag;
      if (this.autoBtn) {
        this.autoBtn.classList.toggle('active', this.autoMode);
        this.autoBtn.textContent = this.autoMode ? '⚡ 自动高度联动' : '🔒 手动锁定中';
      }
    }

    setStats(bldgTotals, pipeResTotals, treeTotals, treeCount, activeItemCount) {
      this.bldgTotals = bldgTotals || [0, 0, 0];
      this.pipeResTotals = pipeResTotals || [0, 0, 0];
      this.treeTotals = treeTotals || [0, 0, 0, 0, 0, 0];
      if (this.treeCountEl && treeCount !== undefined) this.treeCountEl.textContent = `${treeCount} 棵实测`;
      if (this.resCountEl && activeItemCount !== undefined) this.resCountEl.textContent = `${activeItemCount} 件悬浮在运`;

      const b0 = this.bldgTotals[0] || 1;
      const p0 = this.pipeResTotals[0] || 1;
      BLDG_TIERS.forEach((t, i) => {
        const bt = this.container.querySelector(`[data-blod-tris="${t.lod}"]`);
        const bp = this.container.querySelector(`[data-blod-pct="${t.lod}"]`);
        if (bt) bt.textContent = fmtNum(this.bldgTotals[i]);
        if (bp) bp.textContent = fmtPct(this.bldgTotals[i], b0);

        const pt = this.container.querySelector(`[data-plod-tris="${t.lod}"]`);
        const pp = this.container.querySelector(`[data-plod-pct="${t.lod}"]`);
        if (pt) pt.textContent = fmtNum(this.pipeResTotals[i]);
        if (pp) pp.textContent = fmtPct(this.pipeResTotals[i], p0);
      });

      const t0 = this.treeTotals[0] || 1;
      TREE_TIERS.forEach((t, i) => {
        const tt = this.container.querySelector(`[data-tlod-tris="${t.lod}"]`);
        const tp = this.container.querySelector(`[data-tlod-pct="${t.lod}"]`);
        if (tt) tt.textContent = fmtNum(this.treeTotals[i]);
        if (tp) tp.textContent = fmtPct(this.treeTotals[i], t0);
      });
    }

    updateActiveState(altM, worldLod) {
      const bIdx = worldLodToBldgIdx(worldLod);
      if (this.altValEl) this.altValEl.textContent = altM >= 1000 ? `${altM.toFixed(0)} m` : `${altM.toFixed(1)} m`;
      if (this.badgeEl) this.badgeEl.textContent = `巨构/产物LOD${bIdx} · 树LOD${worldLod}`;

      this.container.querySelectorAll('[data-blod-row]').forEach((tr) => {
        tr.classList.toggle('active-lod', parseInt(tr.dataset.blodRow, 10) === bIdx);
      });
      this.container.querySelectorAll('[data-plod-row]').forEach((tr) => {
        tr.classList.toggle('active-lod', parseInt(tr.dataset.plodRow, 10) === bIdx);
      });
      this.container.querySelectorAll('[data-tlod-row]').forEach((tr) => {
        tr.classList.toggle('active-lod', parseInt(tr.dataset.tlodRow, 10) === worldLod);
      });
    }
  }

  window.UnifiedLodPanel = FutureUnifiedLodPanel;
  window.LOD_ALTITUDE_UTILS = { TREE_TIERS, BLDG_TIERS, altitudeToWorldLod, worldLodToBldgIdx };
})();
