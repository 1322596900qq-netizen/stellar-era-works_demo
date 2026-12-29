// js/lod_panel.js
// Unified Live LOD Telemetry, Decimation Percentage & Altitude-Jump Panel
// Shared across Era 1 (Medieval) and Era 2 (Industrial) 3D Scenes!
// Features:
//  1. Lists EVERY tier of Buildings (LOD0/LOD1/LOD2) and Trees (LOD0~LOD5) with:
//     - Exact live triangle count (Triangles)
//     - Retention % & Decimation % relative to LOD0 (e.g., 100% / 40.5% (-59.5%) / 26.7% (-73.3%))
//     - Trigger start altitude in meters (0m / 80m / 180m / 360m / 750m / 1800m)
//  2. Highlights currently active Building LOD & Tree LOD in real time as camera altitude changes.
//  3. Provides clickable one-click Jump buttons for EVERY tier to fly smoothly to its trigger altitude.
(function () {
  'use strict';

  const TREE_TIERS = [
    { lod: 0, label: 'LOD0', startAlt: 0,    jumpAlt: 46,   range: '0–80m' },
    { lod: 1, label: 'LOD1', startAlt: 80,   jumpAlt: 92,   range: '80–180m' },
    { lod: 2, label: 'LOD2', startAlt: 180,  jumpAlt: 196,  range: '180–360m' },
    { lod: 3, label: 'LOD3', startAlt: 360,  jumpAlt: 388,  range: '360–750m' },
    { lod: 4, label: 'LOD4', startAlt: 750,  jumpAlt: 790,  range: '750–1800m' },
    { lod: 5, label: 'LOD5', startAlt: 1800, jumpAlt: 1875, range: '≥1800m' },
  ];

  // Strictly aligned with commit a357fe7: Tree LOD0-1 -> Bldg LOD0, LOD2-3 -> Bldg LOD1, LOD4-5 -> Bldg LOD2
  const BLDG_TIERS = [
    { lod: 0, key: 'lod0', label: 'LOD0', startAlt: 0,   jumpAlt: 54,  mapWorldLod: 0, range: '0–180m' },
    { lod: 1, key: 'lod1', label: 'LOD1', startAlt: 180, jumpAlt: 196, mapWorldLod: 2, range: '180–750m' },
    { lod: 2, key: 'lod2', label: 'LOD2', startAlt: 750, jumpAlt: 790, mapWorldLod: 4, range: '≥750m' },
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

  function fmtNum(n) {
    return Math.round(n || 0).toLocaleString('en-US');
  }

  function fmtPct(val, base) {
    if (!base || base <= 0) return '100%';
    const ret = (val / base) * 100;
    const red = Math.max(0, 100 - ret);
    if (ret >= 99.95) return '100%';
    return `${ret.toFixed(1)}% (-${red.toFixed(0)}%)`;
  }

  class UnifiedLodPanel {
    constructor(opts) {
      this.container = opts.container;
      this.onJumpAltitude = opts.onJumpAltitude; // (altM, info) => void
      this.onManualWorldLod = opts.onManualWorldLod; // (wLod) => void
      this.onToggleAutoMode = opts.onToggleAutoMode; // (isAuto) => void

      this.autoMode = true;
      this.currentAltM = 60;
      this.activeWorldLod = 0;
      this.activeBldgIdx = 0;
      this.bldgTotals = [0, 0, 0];
      this.treeTotals = [0, 0, 0, 0, 0, 0];

      this._buildDOM();
    }

    _buildDOM() {
      if (!this.container) return;
      this.container.innerHTML = `
        <div class="lod-panel-head">
          <div class="lod-alt-readout">
            相机高度: <b id="lod-alt-val">-- m</b>
            <span class="lod-active-badge" id="lod-active-badge">建筑LOD0 · 树LOD0</span>
          </div>
          <button id="btn-lod-auto" class="btn-ghost green active" title="开启后随相机高度自动触发每层LOD抽稀">⚡ 自动高度联动</button>
        </div>

        <div class="lod-subhead">
          <span>🏛️ 建筑与奇观 LOD0–LOD2（100% 特征零损保留）</span>
          <span class="lod-hint">点击跳转直达抽稀高度</span>
        </div>
        <table class="lod-table" id="lod-bldg-table">
          <thead>
            <tr><th>层级</th><th>三角形面数</th><th>占比 / 抽稀</th><th>起始高度</th><th>定位</th></tr>
          </thead>
          <tbody>
            ${BLDG_TIERS.map((t) => `
              <tr data-blod-row="${t.lod}">
                <td class="col-tier" data-lock-wlod="${t.mapWorldLod}" title="点击手动锁定该层">${t.label}</td>
                <td class="col-tris" data-blod-tris="${t.lod}">--</td>
                <td class="col-pct" data-blod-pct="${t.lod}">--</td>
                <td class="col-alt">${t.startAlt}m</td>
                <td class="col-act">
                  <button class="lod-jump-btn" data-jump-alt="${t.jumpAlt}" data-jump-label="建筑 ${t.label} (${t.startAlt}m起)" title="平滑跳转到 ${t.jumpAlt}m 观察 ${t.label} 抽稀效果">↗ ${t.jumpAlt}m</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div class="lod-subhead" style="margin-top:7px;">
          <span>🌲 tree.js 森林 LOD0–LOD5（六层抽稀）</span>
          <span class="lod-hint" id="lod-tree-count">-- 棵</span>
        </div>
        <table class="lod-table" id="lod-tree-table">
          <thead>
            <tr><th>层级</th><th>三角形面数</th><th>占比 / 抽稀</th><th>起始高度</th><th>定位</th></tr>
          </thead>
          <tbody>
            ${TREE_TIERS.map((t) => `
              <tr data-tlod-row="${t.lod}">
                <td class="col-tier" data-lock-wlod="${t.lod}" title="点击手动锁定树 LOD${t.lod}">${t.label}</td>
                <td class="col-tris" data-tlod-tris="${t.lod}">--</td>
                <td class="col-pct" data-tlod-pct="${t.lod}">--</td>
                <td class="col-alt">${t.startAlt}m</td>
                <td class="col-act">
                  <button class="lod-jump-btn" data-jump-alt="${t.jumpAlt}" data-jump-label="树木 ${t.label} (${t.startAlt}m起)" title="平滑跳转到 ${t.jumpAlt}m 观察树木 ${t.label}">↗ ${t.jumpAlt}m</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;

      this.altValEl = this.container.querySelector('#lod-alt-val');
      this.badgeEl = this.container.querySelector('#lod-active-badge');
      this.autoBtn = this.container.querySelector('#btn-lod-auto');
      this.treeCountEl = this.container.querySelector('#lod-tree-count');

      this.autoBtn.addEventListener('click', () => {
        this.setAutoMode(!this.autoMode);
        if (this.onToggleAutoMode) this.onToggleAutoMode(this.autoMode);
      });

      this.container.querySelectorAll('[data-jump-alt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const jumpAlt = parseFloat(btn.dataset.jumpAlt);
          const label = btn.dataset.jumpLabel || '';
          this.setAutoMode(true);
          if (this.onToggleAutoMode) this.onToggleAutoMode(true);
          if (this.onJumpAltitude) this.onJumpAltitude(jumpAlt, label);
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

    setStats(bldgTotals, treeTotals, treeCount) {
      this.bldgTotals = bldgTotals || [0, 0, 0];
      this.treeTotals = treeTotals || [0, 0, 0, 0, 0, 0];
      if (this.treeCountEl && treeCount !== undefined) {
        this.treeCountEl.textContent = `${treeCount} 棵实测`;
      }

      const b0 = this.bldgTotals[0] || 1;
      BLDG_TIERS.forEach((t, i) => {
        const triEl = this.container.querySelector(`[data-blod-tris="${t.lod}"]`);
        const pctEl = this.container.querySelector(`[data-blod-pct="${t.lod}"]`);
        if (triEl) triEl.textContent = fmtNum(this.bldgTotals[i]);
        if (pctEl) pctEl.textContent = fmtPct(this.bldgTotals[i], b0);
      });

      const t0 = this.treeTotals[0] || 1;
      TREE_TIERS.forEach((t, i) => {
        const triEl = this.container.querySelector(`[data-tlod-tris="${t.lod}"]`);
        const pctEl = this.container.querySelector(`[data-tlod-pct="${t.lod}"]`);
        if (triEl) triEl.textContent = fmtNum(this.treeTotals[i]);
        if (pctEl) pctEl.textContent = fmtPct(this.treeTotals[i], t0);
      });
    }

    updateActiveState(altM, worldLod) {
      this.currentAltM = altM;
      this.activeWorldLod = worldLod;
      this.activeBldgIdx = worldLodToBldgIdx(worldLod);

      if (this.altValEl) {
        this.altValEl.textContent = altM >= 1000 ? `${altM.toFixed(0)} m` : `${altM.toFixed(1)} m`;
      }
      if (this.badgeEl) {
        this.badgeEl.textContent = `建筑LOD${this.activeBldgIdx} · 树LOD${worldLod}`;
      }

      this.container.querySelectorAll('[data-blod-row]').forEach((tr) => {
        tr.classList.toggle('active-lod', parseInt(tr.dataset.blodRow, 10) === this.activeBldgIdx);
      });
      this.container.querySelectorAll('[data-tlod-row]').forEach((tr) => {
        tr.classList.toggle('active-lod', parseInt(tr.dataset.tlodRow, 10) === worldLod);
      });
    }
  }

  window.UnifiedLodPanel = UnifiedLodPanel;
  window.LOD_ALTITUDE_UTILS = {
    TREE_TIERS,
    BLDG_TIERS,
    altitudeToWorldLod,
    worldLodToBldgIdx,
  };
})();
