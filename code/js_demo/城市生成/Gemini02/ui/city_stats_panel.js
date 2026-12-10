/**
 * 城市统计面板 (v9.71.0)
 * 实时采集并绘制：
 *  1) 人口变化曲线（总人口 + 较上月变化 + 历史峰值 + 时代里程碑标尺）
 *  2) 车辆变化曲线（细分三类：马车 / 小轿车 / 卡车，支持图例点击显隐切换）
 */
(function () {
  class CityStatsPanel {
    constructor() {
      this.open = false;
      this.history = [];      // { month, era, pop, carriages, cars, trucks, totalVeh }
      this.eraMarks = [];     // { month, era }
      this.lastSampleMonth = -1;
      this.lastSampleTime = 0;
      this.lastEraId = '';
      this.peakPop = 0;
      this.peakVeh = 0;
      this.visibleSeries = { carriages: true, cars: true, trucks: true, trains: true, ships: true };

      this.panelEl = document.getElementById('cityStatsPanel');
      this.btnEl = document.getElementById('btnCityStats');
      this.btnCloseEl = document.getElementById('btnCityStatsClose');
      this.kpiPopEl = document.getElementById('csKpiPop');
      this.kpiPopDeltaEl = document.getElementById('csKpiPopDelta');
      this.kpiVehEl = document.getElementById('csKpiVeh');
      this.kpiVehBreakEl = document.getElementById('csKpiVehBreak');
      this.popCanvas = document.getElementById('csPopCanvas');
      this.vehCanvas = document.getElementById('csVehCanvas');

      this._bindUI();
    }

    _bindUI() {
      if (this.btnEl) {
        this.btnEl.addEventListener('click', () => this.toggle());
      }
      if (this.btnCloseEl) {
        this.btnCloseEl.addEventListener('click', () => this.toggle(false));
      }
      if (this.panelEl) {
        this.panelEl.querySelectorAll('[data-cs-series]').forEach((chip) => {
          chip.addEventListener('click', () => {
            const key = chip.getAttribute('data-cs-series');
            if (!key || !(key in this.visibleSeries)) return;
            this.visibleSeries[key] = !this.visibleSeries[key];
            chip.style.opacity = this.visibleSeries[key] ? '1' : '0.35';
            this.render();
          });
        });
      }
    }

    toggle(forceState) {
      this.open = forceState !== undefined ? Boolean(forceState) : !this.open;
      if (this.panelEl) this.panelEl.style.display = this.open ? 'block' : 'none';
      if (this.btnEl) this.btnEl.classList.toggle('active', this.open);
      if (this.open) this.render();
    }

    reset() {
      this.history = [];
      this.eraMarks = [];
      this.lastSampleMonth = -1;
      this.lastSampleTime = 0;
      this.lastEraId = '';
      this.peakPop = 0;
      this.peakVeh = 0;
      if (this.open) this.render();
    }

    _readSnapshot(sim) {
      if (!sim) return null;
      const min10Total = Math.floor((sim.totalMinutes || 0) / 10) * 10;
      const day = sim.day || (Math.floor(min10Total / 1440) + 1);
      const hour = (sim.hour != null) ? sim.hour : Math.floor((min10Total % 1440) / 60);
      const minute10 = (sim.minute10 != null) ? sim.minute10 : (min10Total % 60);
      const hours = min10Total / 60;
      const month = min10Total;
      const era = (sim.timeline && sim.timeline.current && sim.timeline.current.id)
        ? sim.timeline.current.id
        : (sim.isMedieval ? 'T01' : 'T07');
      const tl = sim.traffic || sim.trafficLab;
      const pf = sim.playerFactory;

      // 1. 人口统计：优先取交通模块实算总人口，兜底按已建路段估算
      let pop = (tl && tl.stats && tl.stats.population) ? Math.round(tl.stats.population) : 0;
      if (pop <= 0 && sim.stats && sim.stats.builtSegs > 0) {
        pop = Math.round(sim.isMedieval ? (240 + sim.stats.builtSegs * 2.4) : (3200 + sim.stats.builtSegs * 1.1));
      }

      // 2. 车辆细分统计：马车 / 小轿车 / 卡车
      let carriages = 0;
      let cars = 0;
      let trucks = 0;

      if (pf && pf.active) {
        const countList = (list) => {
          if (!list) return;
          for (let i = 0; i < list.length; i++) {
            const h = list[i];
            if (!h) continue;
            // 早期徒步搬运工（porter）不是马车也不是卡车，严格等手搓马车后才计入马车！
            if (h.vehicleMode === 'porter') continue;
            if (h.vehicleMode === 'horse_cart' || (!h.vehicleMode && h.isMedieval)) carriages++;
            else trucks++;
          }
        };
        countList(pf.rawHaulers);
        countList(pf.buildHaulers);
        countList(pf.goodsDistHaulers);
      }

      if (tl && tl.tripAgents) {
        const agents = tl.tripAgents;
        for (let i = 0; i < agents.length; i++) {
          const ag = agents[i];
          if (!ag) continue;
          if (ag.mode === 'car') {
            cars++;
          } else if (ag.mode === 'truck') {
            if (ag.isMedievalCart) carriages++;
            else trucks++;
          }
        }
      }

      let trains = (tl && tl.stats && Number.isFinite(tl.stats.activeTrains)) ? Math.round(tl.stats.activeTrains) : 0;
      if (trains <= 0 && sim.railNet && Array.isArray(sim.railNet.trains)) trains = sim.railNet.trains.length;
      let ships = (tl && tl.stats && Number.isFinite(tl.stats.activeShips)) ? Math.round(tl.stats.activeShips) : 0;
      if (ships <= 0 && sim.maritime && Array.isArray(sim.maritime.ships)) ships = sim.maritime.ships.length;

      return {
        month,
        hours,
        day,
        hour,
        minute10,
        era,
        pop,
        carriages,
        cars,
        trucks,
        trains,
        ships,
        totalVeh: carriages + cars + trucks + trains + ships,
      };
    }

    sample(sim, force = false) {
      if (!sim) return;
      const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      const month = Math.floor((sim.totalMinutes || 0) / 10) * 10;
      if (!force && month === this.lastSampleMonth && (now - this.lastSampleTime) < 650) {
        return;
      }

      const snap = this._readSnapshot(sim);
      if (!snap) return;

      this.lastSampleMonth = month;
      this.lastSampleTime = now;

      if (snap.era && snap.era !== this.lastEraId) {
        this.lastEraId = snap.era;
        if (!this.eraMarks.length || this.eraMarks[this.eraMarks.length - 1].era !== snap.era) {
          this.eraMarks.push({ month: snap.month, era: snap.era });
        }
      }

      // 同一月份更新最后一条（避免静止月份重复堆点），新月份则追加
      if (this.history.length > 0 && this.history[this.history.length - 1].month === snap.month) {
        this.history[this.history.length - 1] = snap;
      } else {
        this.history.push(snap);
        if (this.history.length > 420) {
          // 轻量抽稀保留完整长期走势
          const compacted = [];
          for (let i = 0; i < this.history.length; i += 2) compacted.push(this.history[i]);
          if (compacted[compacted.length - 1] !== this.history[this.history.length - 1]) {
            compacted.push(this.history[this.history.length - 1]);
          }
          this.history = compacted;
        }
      }

      if (snap.pop > this.peakPop) this.peakPop = snap.pop;
      if (snap.totalVeh > this.peakVeh) this.peakVeh = snap.totalVeh;

      if (this.open) this.render();
    }

    _fmtNum(n) {
      if (n >= 10000) return `${(n / 1000).toFixed(1)}k`;
      if (n >= 1000) return n.toLocaleString();
      return String(n);
    }

    _setupCanvas(canvas, cssW, cssH) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(cssW * dpr);
      const h = Math.round(cssH * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return ctx;
    }

    _drawChart(canvas, seriesList, yUnit) {
      if (!canvas) return;
      const cssW = Math.max(260, canvas.clientWidth || 380);
      const cssH = canvas.clientHeight || 118;
      const ctx = this._setupCanvas(canvas, cssW, cssH);

      ctx.clearRect(0, 0, cssW, cssH);
      const padL = 40, padR = 12, padT = 12, padB = 22;
      const plotW = cssW - padL - padR;
      const plotH = cssH - padT - padB;

      // 背景底板
      ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
      ctx.fillRect(padL, padT, plotW, plotH);

      const data = this.history;
      if (!data.length) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('等待演进数据采集…', padL + plotW * 0.5, padT + plotH * 0.54);
        return;
      }

      // 计算 Y 轴最大值
      let maxVal = 1;
      for (const sr of seriesList) {
        if (!sr.visible) continue;
        for (let i = 0; i < data.length; i++) {
          const v = data[i][sr.key] || 0;
          if (v > maxVal) maxVal = v;
        }
      }
      // 向上取整至整洁刻度
      const niceStep = (v) => {
        if (v <= 10) return Math.max(4, Math.ceil(v / 2) * 2);
        const mag = Math.pow(10, Math.floor(Math.log10(v)));
        return Math.ceil(v / (mag * 0.25)) * (mag * 0.25);
      };
      const yMax = niceStep(maxVal * 1.12);

      // 水平网格线 & Y 轴刻度
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'right';
      for (let g = 0; g <= 3; g++) {
        const frac = g / 3;
        const y = padT + plotH * (1 - frac);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        const labelVal = Math.round(yMax * frac);
        const lbl = labelVal >= 1000 ? `${(labelVal / 1000).toFixed(labelVal % 1000 === 0 ? 0 : 1)}k` : `${labelVal}`;
        ctx.fillText(lbl, padL - 5, y + 3);
      }

      const n = data.length;
      const minM = data[0].month;
      const maxM = Math.max(minM + 1, data[n - 1].month);
      const xOf = (idx) => (n === 1 ? padL + plotW * 0.5 : padL + (idx / (n - 1)) * plotW);
      const yOf = (val) => padT + plotH * (1 - Math.max(0, Math.min(1, val / yMax)));

      // 时代跃迁竖直虚线标尺
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
      ctx.fillStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.font = '9px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      let lastLabelX = -999;
      for (const mk of this.eraMarks) {
        if (mk.month < minM || mk.month > maxM) continue;
        // 找到最接近该月的索引
        let bi = 0;
        for (let i = 0; i < n; i++) { if (data[i].month >= mk.month) { bi = i; break; } }
        const mx = xOf(bi);
        if (mx - lastLabelX < 28) continue;
        lastLabelX = mx;
        ctx.beginPath();
        ctx.moveTo(mx, padT);
        ctx.lineTo(mx, padT + plotH);
        ctx.stroke();
        ctx.fillText(mk.era, mx, padT + 9);
      }
      ctx.restore();

      // 绘制各数据系列
      for (const sr of seriesList) {
        if (!sr.visible) continue;
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const x = xOf(i), y = yOf(data[i][sr.key] || 0);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = sr.color;
        ctx.lineWidth = sr.lineWidth || 2;
        ctx.lineJoin = 'round';
        ctx.stroke();

        if (sr.fill) {
          ctx.lineTo(xOf(n - 1), padT + plotH);
          ctx.lineTo(xOf(0), padT + plotH);
          ctx.closePath();
          const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
          grad.addColorStop(0, sr.fill);
          grad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');
          ctx.fillStyle = grad;
          ctx.fill();
        }

        // 末端亮点
        const lx = xOf(n - 1), ly = yOf(data[n - 1][sr.key] || 0);
        ctx.beginPath();
        ctx.arc(lx, ly, 3, 0, Math.PI * 2);
        ctx.fillStyle = sr.color;
        ctx.fill();
        ctx.restore();
      }

      // X 轴起止时间
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'left';
      const fmtDH = (pt) => {
        const d = pt.day || 1;
        const h = String(pt.hour || 0).padStart(2, '0');
        const m = String(pt.minute10 || 0).padStart(2, '0');
        return `第${d}天 ${h}:${m}`;
      };
      ctx.fillText(fmtDH(data[0]), padL, cssH - 6);
      ctx.textAlign = 'right';
      ctx.fillText(`${fmtDH(data[n - 1])} (${data[n - 1].era})`, padL + plotW, cssH - 6);
    }

    render() {
      if (!this.open) return;
      const n = this.history.length;
      const cur = n > 0 ? this.history[n - 1] : { pop: 0, carriages: 0, cars: 0, trucks: 0, trains: 0, ships: 0, totalVeh: 0, era: 'T01', month: 0 };
      const prev = n > 1 ? this.history[n - 2] : cur;
      const popDiff = cur.pop - prev.pop;

      if (this.kpiPopEl) this.kpiPopEl.textContent = `${cur.pop.toLocaleString()} 人`;
      if (this.kpiPopDeltaEl) {
        const sign = popDiff > 0 ? '+' : '';
        const col = popDiff > 0 ? '#4ade80' : (popDiff < 0 ? '#f87171' : '#94a3b8');
        this.kpiPopDeltaEl.innerHTML = `<span style="color:${col}">${sign}${popDiff}</span> · 峰值 ${this._fmtNum(this.peakPop)}`;
      }
      if (this.kpiVehEl) this.kpiVehEl.textContent = `${cur.totalVeh} 辆`;
      if (this.kpiVehBreakEl) {
        this.kpiVehBreakEl.innerHTML =
          `<span style="color:#f59e0b">马车 ${cur.carriages}</span> · ` +
          `<span style="color:#22c55e">小轿车 ${cur.cars}</span> · ` +
          `<span style="color:#f97316">卡车 ${cur.trucks}</span> · ` +
          `<span style="color:#c084fc">火车 ${cur.trains || 0}</span> · ` +
          `<span style="color:#38bdf8">轮船 ${cur.ships || 0}</span>`;
      }

      this._drawChart(this.popCanvas, [
        { key: 'pop', color: '#38bdf8', fill: 'rgba(56, 189, 248, 0.28)', lineWidth: 2.2, visible: true },
      ], '人');

      this._drawChart(this.vehCanvas, [
        { key: 'carriages', color: '#f59e0b', fill: 'rgba(245, 158, 11, 0.14)', lineWidth: 2.0, visible: this.visibleSeries.carriages },
        { key: 'cars', color: '#22c55e', fill: 'rgba(34, 197, 94, 0.14)', lineWidth: 2.0, visible: this.visibleSeries.cars },
        { key: 'trucks', color: '#f97316', fill: 'rgba(249, 115, 22, 0.14)', lineWidth: 2.0, visible: this.visibleSeries.trucks },
        { key: 'trains', color: '#c084fc', fill: 'rgba(192, 132, 252, 0.12)', lineWidth: 1.8, visible: this.visibleSeries.trains },
        { key: 'ships', color: '#38bdf8', fill: 'rgba(56, 189, 248, 0.12)', lineWidth: 1.8, visible: this.visibleSeries.ships },
      ], '辆');
    }
  }

  window.CityStatsPanel = CityStatsPanel;
})();
