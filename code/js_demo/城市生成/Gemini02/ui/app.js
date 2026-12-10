/**
 * @file ui/app.js
 * @description 纯道路张量地图实验室 v3 主控制器：双时代切换、真按月渐进播放、蓝图模式、禁建区绘制、场源拖拽与参数实时调节。
 */
(function () {
  const PRESETS = window.ROAD_LAB_PRESETS;

  function initApp() {
    const canvas = document.getElementById('roadCanvas');
    const field = new window.TensorField(2026);
    const playerPlan = new window.PlayerZoneManager();
    field.playerPlan = playerPlan;
    const gen = new window.StreamlineRoadGenerator(field, { halfW: 2150, halfH: 1800 });
    const sim = new window.PureRoadGrowthSim(field, gen);
    const renderer = new window.PureRoadRenderer(canvas, field, sim);
    const cityStatsPanel = window.CityStatsPanel ? new window.CityStatsPanel() : null;
    window.__roadLab = {
      field, sim, renderer, cityStats: cityStatsPanel,
      tech: sim.tech || null,
      economy: sim.economy || null,
    };
    const hwLab = new window.HighwayLabController(field);
    renderer.hwLab = hwLab;
    const streetLab = new window.StreetTypologyLabController(field);
    renderer.streetLab = streetLab;
    const playerBuild = { active: false, tool: 'line', tier: 'major', angleDeg: 0, lineStart: null };
    renderer.playerBuild = playerBuild;
    const disasterMode = { active: false, tool: 'demolish', p1: null, p2: null };
    renderer.disasterMode = disasterMode;
    const pickStartMode = { active: false };
    renderer.pickStartMode = pickStartMode;

    /**
     * v9.3 全局互斥浮窗管理器：手机端任意时刻最多只显示 1 个浮窗，点击哪个工具按钮就隐藏其他全部浮窗与交互模式，彻底杜绝遮挡！
     */
    const ALL_OVERLAY_BARS = ['eraTerrainBar', 'pathBar', 'hwLabBar', 'playerBuildBar', 'disasterBar', 'pickStartBar'];
    function setActiveOverlayBar(barId) {
      for (const id of ALL_OVERLAY_BARS) {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('open', id === barId);
      }
      if (barId !== 'playerBuildBar') {
        playerBuild.active = false; playerBuild.lineStart = null;
        const b = document.getElementById('btnPlayerBuild'); if (b) b.classList.remove('active');
      }
      if (barId !== 'disasterBar') {
        disasterMode.active = false; disasterMode.p1 = null; disasterMode.p2 = null;
        const b = document.getElementById('btnDisaster'); if (b) b.classList.remove('active');
      }
      if (barId !== 'pathBar') {
        if (renderer.pathTest) renderer.pathTest.active = false;
        const b = document.getElementById('btnPathTest');
        if (b) { b.classList.remove('active'); b.textContent = '🧭 测试寻路通路'; }
      }
      if (barId !== 'pickStartBar') {
        pickStartMode.active = false;
        const b = document.getElementById('btnPickStart'); if (b) b.classList.remove('active');
      }
      if (barId !== 'eraTerrainBar') {
        const b = document.getElementById('btnEraTerrain'); if (b) b.classList.remove('active');
      }
      if (barId) {
        renderer.zoneEditMode = false;
        const bz = document.getElementById('btnZone'); if (bz) bz.classList.remove('active');
      }
    }

    let currentPreset = 'era_evolution';
    let roadParams = { majorSep: 96, arterialSep: 54, minorSep: 28 };
    let paused = true;
    let speed = 5;
    let planDirty = false;

    const btnPause = document.getElementById('btnPause');

    function showToast(msg) {
      const el = document.getElementById('toast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('show'), 2200);
    }

    let _lastHudSig = '';
    let _lastTlSig = '';
    let perfPanelOpen = false;
    const perfPanelEl = document.getElementById('perfPanel');
    const perfBodyEl = document.getElementById('perfBody');
    const btnPerfEl = document.getElementById('btnPerf');
    const btnPerfCloseEl = document.getElementById('btnPerfClose');

    function renderPerfPanel() {
      if (!perfPanelOpen || !perfBodyEl || !window.PerfStats) return;
      const ps = window.PerfStats;
      const fpsColor = ps.fps >= 45 ? '#4ade80' : (ps.fps >= 25 ? '#facc15' : '#f87171');
      const clampBadge = ps.clampsPerSec > 0.1
        ? `<span style="color:#fbbf24;">⚡8ms熔断保护(${ps.clampsPerSec.toFixed(1)}/s)</span>`
        : `<span style="color:#4ade80;">✓ 充裕(&lt;8ms)</span>`;
      const hitRate = ps.fieldLookups > 0 ? ((ps.lutHits / ps.fieldLookups) * 100).toFixed(1) : '100.0';
      const actLen = sim.activePlannedSegments ? sim.activePlannedSegments.length : 0;
      const totLen = sim.plannedSegments ? sim.plannedSegments.length : 0;
      const builtSegs = (sim.stats && sim.stats.builtSegs) || sim._builtSegCount || 0;
      const memInfo = (performance && performance.memory && performance.memory.usedJSHeapSize)
        ? `${(performance.memory.usedJSHeapSize / 1048576).toFixed(1)} / ${(performance.memory.jsHeapSizeLimit / 1048576).toFixed(0)} MB`
        : '浏览器未开放';
      const cacheMode = renderer.cam.zoom <= 0.42
        ? `全局增量离屏缓存(${ps.builtCacheHits})`
        : `LOD2视口高清快照(${renderer._vpRoadCacheHits || 0})`;
      const zmInfo = sim.zoningMap
        ? `DCEL ${(sim.zoningMap.polygons ? sim.zoningMap.polygons.length : 0)}面 · 重算 ${(sim.zoningMap._lastBuildMs || 0).toFixed(1)}ms`
        : '';
      perfBodyEl.innerHTML =
        `<div>帧率 FPS: <b style="color:${fpsColor};">${ps.fps.toFixed(1)}</b> <span style="color:#94a3b8;">(${ps.lastFrameMs.toFixed(1)} ms/帧)</span></div>` +
        `<div>每秒计算量: <b style="color:#38bdf8;">${ps.formatSci(ps.opsPerSec)} ops/s</b></div>` +
        `<div style="color:#94a3b8;font-size:10.5px;padding-left:6px;">` +
          `场查表 ${ps.formatSci(ps.fieldOpsPerSec)} · 流线 ${ps.formatSci(ps.streamOpsPerSec)}<br/>` +
          `调度 ${ps.formatSci(ps.schedOpsPerSec)} · 高速A* ${ps.formatSci(ps.astarOpsPerSec)}` +
        `</div>` +
        `<div>逻辑/渲染: <b>${ps.lastLogicMs.toFixed(2)}ms</b> / <b>${ps.lastRenderMs.toFixed(2)}ms</b></div>` +
        `<div>帧预算状态: ${clampBadge}</div>` +
        `<div>活跃蓝图: <b>${actLen}</b> <span style="color:#94a3b8;">/ 历史总段 ${totLen} (已建 ${builtSegs})</span></div>` +
        `<div>场 LUT(256²): <b>${hitRate}%</b> <span style="color:#94a3b8;">(烘焙 ${ps.lutBakes} 次)</span></div>` +
        `<div>道路缓存: <span style="color:#a7f3d0;">${cacheMode}</span> <span style="color:#94a3b8;">(增量+${ps.builtCacheIncDraws})</span></div>` +
        (zmInfo ? `<div>区划缓存: <span style="color:#c4b5fd;">${zmInfo}</span></div>` : '') +
        `<div>运行态/事件: <b style="color:${sim.worldState === 'WARTIME' ? '#f87171' : (sim.worldState === 'RECONSTRUCTION' ? '#fbbf24' : '#4ade80')};">${sim.worldState || 'PEACE'}</b> <span style="color:#94a3b8;">(事件 ${sim.eventBus ? sim.eventBus.eventCount : 0} · 疏密图v${sim.targetDensityMap ? sim.targetDensityMap.version : 0})</span></div>` +
        `<div>局部饱和度: <span style="color:#93c5fd;">${(sim.regionModels || []).slice(0, 3).map(r => `${r.id}:${Math.round((r.ui || 0) * 100)}%`).join(' · ') || '初始化'}</span></div>` +
        `<div>JS 堆内存: <span style="color:#cbd5e1;">${memInfo}</span></div>`;
    }

    if (btnPerfEl) {
      btnPerfEl.addEventListener('click', () => {
        perfPanelOpen = !perfPanelOpen;
        btnPerfEl.classList.toggle('active', perfPanelOpen);
        if (perfPanelEl) perfPanelEl.style.display = perfPanelOpen ? 'block' : 'none';
        if (perfPanelOpen) renderPerfPanel();
      });
    }
    const btnWarToggleEl = document.getElementById('btnWarToggle');
    if (btnWarToggleEl) {
      btnWarToggleEl.addEventListener('click', () => {
        const nextWar = sim.worldState !== 'WARTIME';
        if (sim.setWartime) sim.setWartime(nextWar);
        btnWarToggleEl.classList.toggle('active', nextWar);
        btnWarToggleEl.textContent = nextWar ? '🕊 停战并启动重建' : '⚔ 进入战时冻结';
        updateHUD(true);
        if (perfPanelOpen) renderPerfPanel();
        renderer.render();
      });
    }

    const btnHeatmapEl = document.getElementById('btnHeatmap');
    const btnFuncHeatEl = document.getElementById('btnFuncHeatmap');
    const funcHeatBarEl = document.getElementById('funcHeatBar');
    if (btnHeatmapEl) {
      btnHeatmapEl.addEventListener('click', () => {
        renderer.showHeatmap = !renderer.showHeatmap;
        btnHeatmapEl.classList.toggle('active', renderer.showHeatmap);
        renderer.render();
      });
    }
    if (btnFuncHeatEl) {
      btnFuncHeatEl.addEventListener('click', () => {
        renderer.showFuncHeatmap = !renderer.showFuncHeatmap;
        btnFuncHeatEl.classList.toggle('active', renderer.showFuncHeatmap);
        if (funcHeatBarEl) funcHeatBarEl.classList.toggle('open', renderer.showFuncHeatmap);
        renderer.render();
      });
    }
    const bindFuncChk = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', () => {
        if (!renderer.funcHeatLayers) renderer.funcHeatLayers = { pop: true, ind: true, cbd: true, comm: true };
        renderer.funcHeatLayers[key] = el.checked;
        renderer._funcHeatCacheSig = '';
        renderer.render();
      });
    };
    bindFuncChk('chkHeatPop', 'pop');
    bindFuncChk('chkHeatInd', 'ind');
    bindFuncChk('chkHeatCbd', 'cbd');
    bindFuncChk('chkHeatComm', 'comm');

    // [Gemini01 回归] 自然资源视图（矿产/石油/森林/农业沃土）与独立农田实验室入口
    const btnResourceViewEl = document.getElementById('btnResourceView');
    const resourceViewBarEl = document.getElementById('resourceViewBar');
    if (btnResourceViewEl) {
      btnResourceViewEl.addEventListener('click', () => {
        renderer.showResourceView = !renderer.showResourceView;
        btnResourceViewEl.classList.toggle('active', renderer.showResourceView);
        if (resourceViewBarEl) resourceViewBarEl.classList.toggle('open', renderer.showResourceView);
        renderer.render();
      });
    }
    const bindResChk = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', () => {
        if (!renderer.resourceViewLayers) renderer.resourceViewLayers = { ore: true, oil: true, forest: true, agri: true };
        renderer.resourceViewLayers[key] = el.checked;
        if (field && field.resourceMap) field.resourceMap._cacheSig = '';
        renderer.render();
      });
    };
    bindResChk('chkResOre', 'ore');
    bindResChk('chkResOil', 'oil');
    bindResChk('chkResForest', 'forest');
    bindResChk('chkResAgri', 'agri');

    const btnFarmlandLabEl = document.getElementById('btnFarmlandLab');
    if (btnFarmlandLabEl) {
      btnFarmlandLabEl.addEventListener('click', () => {
        const isStandalone = String(window.location.pathname || '').includes('standalone');
        const targetUrl = isStandalone
          ? 'farmland_roads_lab_v4/index_standalone.html'
          : 'farmland_roads_lab_v4/index.html';
        window.open(targetUrl, '_blank', 'noopener');
        showToast('🌾 已在新标签页打开农田多边形边界道路实验室 v4');
      });
    }

    if (btnPerfCloseEl) {
      btnPerfCloseEl.addEventListener('click', () => {
        perfPanelOpen = false;
        if (btnPerfEl) btnPerfEl.classList.remove('active');
        if (perfPanelEl) perfPanelEl.style.display = 'none';
      });
    }

    function updateHUD(force = false) {
      if (sim.warfare && sim.warfare.active && sim.warfare.drawBattlePlanMode && pointers.size === 1) {
        const wPos = renderer.screenToWorld(pos.x, pos.y);
        sim.warfare._dragArrowDraft = {
          side: sim.warfare.playerControlSide || 'def',
          startX: wPos.x, startY: wPos.y,
          endX: wPos.x, endY: wPos.y,
        };
        dragging = false;
        tapCandidate = false;
        renderer.render();
        return;
      }

      if (hwLab.active) {
        const a = hwLab.audit || {};
        const sig = `hw|${field.seed}|${a.totalKm}|${a.edges}|${a.blueprints}|${a.jct3}|${a.jct4}|${a.ics}|${a.minDeg}|${a.sharpCount}`;
        if (!force && sig === _lastHudSig) return;
        _lastHudSig = sig;
        document.getElementById('hudPreset').textContent = '🛣 高速路实验室 · 独立解耦沙盒（拖动副中心/小镇或调第5组参数实时重算）';
        document.getElementById('hudStats').textContent =
          `#${field.seed} · 总长${a.totalKm || 0}km · 已建${a.edges || 0}段/蓝图${a.blueprints || 0} · 3向${a.jct3 || 0}/4向${a.jct4 || 0} · IC${a.ics || 0} · 最小弯角${a.minDeg ?? 180}° · 锐角${a.sharpCount || 0}`;
        return;
      }
      const s = sim.stats;
      const tSnap = sim.tech ? sim.tech.getSnapshot() : null;
      const techSig = tSnap ? `${tSnap.unlockedCount}|${tSnap.activeTechId}|${tSnap.activePct}` : '';
      const eSec = Math.floor((sim.traffic && sim.traffic._simClock) || 0);
      const spCur = sim._speedMultiplier || 1;
      const hudSig = `${field.seed}|${sim.calYear}|${sim.calMonth}|${sim.day}|${sim.hour}|${sim.minute10}|${eSec}|${spCur}|${s.stageLabel}|${s.diameterM}|${s.highways}|${sim._activeBuildingStreets}|${field.archetypeName || ''}|${techSig}`;
      if (force || hudSig !== _lastHudSig) {
        _lastHudSig = hudSig;
        const km = s.diameterM >= 1000 ? `${(s.diameterM / 1000).toFixed(2)}km` : `${s.diameterM}m`;
        const techBadge = tSnap
          ? ` · 🔬科技 ${tSnap.unlockedCount}/${tSnap.totalCount}${tSnap.activeTechId ? `（研发:${tSnap.activeTitle} ${tSnap.activePct}%）` : '（已全满）'}`
          : '';
        document.getElementById('hudPreset').textContent = `${s.stageLabel}${techBadge}`;
        const arch = field.archetypeName ? ` · ${field.archetypeName}` : '';
        const hwInfo = (!sim.isMedieval && s.highways > 0)
          ? ` · 高速${s.highways}段(3向${s.jct3Way}/4向${s.jct4Way} · IC${s.serviceICs} · 高架${s.elevatedPct}%${s.tunnelPct > 0 ? '/隧道' + s.tunnelPct + '%' : ''})`
          : '';
        const bInfo = sim._activeBuildingStreets > 0 ? ` · 施工${sim._activeBuildingStreets}街` : '';
        const pfMode = (sim.playerFactory && sim.playerFactory.getTransportModeInfo) ? sim.playerFactory.getTransportModeInfo(sim) : null;
        const modeInfo = pfMode ? ` · 物流:${pfMode.label}` : '';
        const hh = String(sim.hour || 0).padStart(2, '0');
        const mm = String(sim.minute10 || 0).padStart(2, '0');
        const eH = Math.floor(eSec / 3600);
        const eM = String(Math.floor((eSec % 3600) / 60)).padStart(2, '0');
        const eS = String(eSec % 60).padStart(2, '0');
        const eClockStr = eH > 0 ? `${eH}:${eM}:${eS}` : `${eM}:${eS}`;
        document.getElementById('hudStats').textContent =
          `#${field.seed}${arch} · ${field.resourceCount || 0}资源点 · 日历 第${sim.calYear || 1}年${sim.calMonth || 1}月(年增${Math.round((sim.annualPopGrowthRate || 0.25) * 100)}%) · 昼夜${sim.day || 1} ${hh}:${mm}(1:120) · 速度钟 ${eClockStr}(1:20×${spCur}) · 直径${km}${modeInfo}${bInfo}${hwInfo}`;
      }
      renderTimelinePanel(force);
      renderActiveTechStrip();
      if (typeof updateBpDebugLegend === 'function') updateBpDebugLegend();
      renderTechEconomyPanel(force);
    }

    let _teActiveTab = 'tech';
    let _teTechFilter = 'all'; // 'all' | 'unlocked' | 'available' | 'locked'
    let _lastStripSig = '';

    function renderActiveTechStrip() {
      const strip = document.getElementById('activeTechStripList');
      if (!strip || !sim || !sim.tech) return;
      const tSnap = sim.tech.getSnapshot();
      const sig = `${tSnap.unlockedCount}|${tSnap.activeTechId}|${tSnap.activePct}`;
      if (sig === _lastStripSig) return;
      _lastStripSig = sig;

      const unlockedNodes = tSnap.nodes.filter((n) => n.unlocked);
      const chips = [];
      chips.push(`<span style="color:#34d399;font-weight:700;">已点 ${tSnap.unlockedCount}/${tSnap.totalCount}：</span>`);
      for (const nd of unlockedNodes) {
        chips.push(`<span style="background:rgba(6,78,59,0.75);border:1px solid rgba(16,185,129,0.6);color:#a7f3d0;border-radius:5px;padding:1px 6px;font-size:10.5px;">✅ ${nd.title}</span>`);
      }
      if (tSnap.activeTechId) {
        chips.push(`<span style="background:rgba(120,53,15,0.8);border:1px solid #fbbf24;color:#fde68a;border-radius:5px;padding:1px 6px;font-size:10.5px;font-weight:700;">⚡ 研发中: ${tSnap.activeTitle} ${tSnap.activePct}%</span>`);
      }
      strip.innerHTML = chips.join('');
    }
    let _lastTeTs = 0;
    function renderTechEconomyPanel(force = false) {
      const panelEl = document.getElementById('techEconomyPanel');
      if (!panelEl || !panelEl.classList.contains('open')) return;
      const now = performance.now();
      if (!force && now - _lastTeTs < 360) return;
      _lastTeTs = now;
      const tSnap = sim.tech ? sim.tech.getSnapshot() : null;
      const eco = sim.economy ? sim.economy.getSummary() : null;
      const cfg = window.STELLAR_ECONOMY_CONFIG || {};
      if (!tSnap || !eco) return;

      const actTxt = document.getElementById('teActiveTechTxt');
      const rpTxt = document.getElementById('teRpRateTxt');
      const rBar = document.getElementById('teResearchBar');
      const btnAuto = document.getElementById('btnAutoResearch');
      if (actTxt) {
        actTxt.textContent = tSnap.activeTechId
          ? `⚡ 研发中：${tSnap.activeTitle} (${tSnap.progressRP}/${tSnap.costRP} RP · ${tSnap.activePct}%)`
          : (tSnap.unlockedCount >= tSnap.totalCount ? '✅ 全部 26 项科技已研发完成' : '⏸ 请在下方点击一项【可研发】科技');
      }
      if (rpTxt) rpTxt.textContent = `+${tSnap.rpPerMonth} RP/月 · ${tSnap.unlockedCount}/${tSnap.totalCount}`;
      if (rBar) rBar.style.width = `${tSnap.activePct}%`;
      if (btnAuto) {
        btnAuto.classList.toggle('active', tSnap.autoResearch);
        btnAuto.textContent = tSnap.autoResearch ? '🤖 自动研发:开' : '🖐 手动点选';
      }

      const kPop = document.getElementById('teKpiPop');
      const kFleet = document.getElementById('teKpiFleet');
      const kJobs = document.getElementById('teKpiJobs');
      if (kPop) {
        const cap = Math.round(eco.foodCapPop || 0);
        const pop = Math.round(eco.population || 0);
        kPop.textContent = `${pop.toLocaleString()} / ${cap.toLocaleString()}`;
        kPop.style.color = eco.needsMoreFarmland ? '#fbbf24' : '#4ade80';
      }
      if (kFleet) {
        const mode = (sim.playerFactory && sim.playerFactory.getTransportModeInfo) ? sim.playerFactory.getTransportModeInfo(sim) : { label: '徒步搬运工' };
        kFleet.textContent = `${mode.label} (马${Math.floor(eco.fleet.horse_cart || 0)}·卡${Math.floor(eco.fleet.truck || 0)})`;
      }
      if (kJobs) {
        kJobs.textContent = `${eco.stats.workshopJobs || 0} 岗 (${eco.stats.builtWorkshops || 0}/${eco.stats.totalWorkshops || 0}坊)`;
      }

      const body = document.getElementById('teBody');
      if (!body) return;

      if (_teActiveTab === 'tech') {
        const eraTitles = { era1: '🌱 第一时代 · 农耕、基础加工与手工工坊', era2: '⚙ 第二时代 · 蒸汽钢铁、铁路与电气化', era3: '🏙 第三时代 · 石油化工、高速路与大都市' };
        const cntAll = tSnap.nodes.length;
        const cntUnl = tSnap.nodes.filter((n) => n.unlocked).length;
        const cntAvail = tSnap.nodes.filter((n) => n.available || n.isActive).length;
        const cntLock = cntAll - cntUnl - cntAvail;
        let html = `<div style="display:flex;gap:4px;margin-bottom:6px;flex-wrap:wrap;">` +
          `<button class="btn ${_teTechFilter === 'all' ? 'active' : ''}" data-techfilter="all" style="padding:2px 7px;font-size:10.5px;">全部 (${cntAll})</button>` +
          `<button class="btn ${_teTechFilter === 'unlocked' ? 'active' : ''}" data-techfilter="unlocked" style="padding:2px 7px;font-size:10.5px;">✅ 已点亮 (${cntUnl})</button>` +
          `<button class="btn ${_teTechFilter === 'available' ? 'active' : ''}" data-techfilter="available" style="padding:2px 7px;font-size:10.5px;">🟢 可研发 (${cntAvail})</button>` +
          `<button class="btn ${_teTechFilter === 'locked' ? 'active' : ''}" data-techfilter="locked" style="padding:2px 7px;font-size:10.5px;">🔒 未解锁 (${cntLock})</button>` +
        `</div>`;
        for (const eraKey of ['era1', 'era2', 'era3']) {
          const list = tSnap.nodes.filter((n) => {
            if (n.era !== eraKey) return false;
            if (_teTechFilter === 'unlocked') return n.unlocked;
            if (_teTechFilter === 'available') return n.available || n.isActive;
            if (_teTechFilter === 'locked') return !n.unlocked && !n.available && !n.isActive;
            return true;
          });
          if (!list.length) continue;
          html += `<div class="te-era-hdr">${eraTitles[eraKey]}</div><div class="te-tech-grid">`;
          for (const nd of list) {
            const cls = nd.unlocked ? 'done' : (nd.isActive ? 'active' : (nd.available ? 'avail' : 'locked'));
            const badge = nd.unlocked ? '✅ 已点亮' : (nd.isActive ? `⚡ ${tSnap.activePct}%` : (nd.available ? '🟢 点击研发' : '🔒 未解锁'));
            const preHtml = (nd.prereqTitles && nd.prereqTitles.length)
              ? `<div style="font-size:9.5px;margin-top:2px;color:#94a3b8;">前置：${nd.prereqTitles.map((p) => `<span style="color:${p.done ? '#34d399' : '#f87171'};">${p.done ? '✓' : '✗'}${p.title}</span>`).join(' · ')}</div>`
              : '';
            const fastBtn = (nd.available || nd.isActive)
              ? `<button data-techinstant="${nd.id}" title="Debug立即点亮该科技" style="margin-top:3px;background:rgba(251,191,36,0.2);border:1px solid rgba(251,191,36,0.55);color:#fde68a;border-radius:4px;font-size:9.5px;padding:1px 5px;cursor:pointer;">⚡ 立即点亮</button>`
              : '';
            html += `<div class="te-tech-card ${cls}" data-techid="${nd.id}">` +
              `<div style="display:flex;justify-content:space-between;gap:4px;font-weight:700;color:#f8fafc;"><span>${nd.title}</span><span style="font-size:10px;color:${nd.unlocked ? '#34d399' : (nd.isActive ? '#fbbf24' : '#7dd3fc')};">${badge}</span></div>` +
              `<div style="font-size:10px;color:#cbd5e1;margin-top:2px;">需 ${nd.costRP} RP · ${nd.desc || ''}</div>` +
              `${preHtml}${fastBtn}` +
            `</div>`;
          }
          html += '</div>';
        }
        body.innerHTML = html;
      } else if (_teActiveTab === 'stock') {
        const resDefs = cfg.RESOURCES || {};
        const fleet = eco.fleet || {};
        let html = `<div class="te-card">` +
          `<div style="font-weight:700;color:#fde047;margin-bottom:4px;">🌾 粮仓与人口供粮耦合</div>` +
          `<div style="color:#cbd5e1;line-height:1.5;">农田单元：<b>${(eco.farmUnits || 0).toFixed(1)}</b> · 粮仓上限：<b>${Math.round(eco.stats.granaryCap || 0)}</b> · 存粮可支撑 <b>${(eco.foodReserveMonths || 0).toFixed(1)}</b> 月` +
          `${eco.needsMoreFarmland ? ' <span style="color:#fbbf24;font-weight:700;">⚠ 接近供粮上限，需扩农田/粮仓</span>' : ' <span style="color:#4ade80;">✓ 供粮充裕</span>'}</div>` +
        `</div>`;
        html += `<div class="te-card">` +
          `<div style="font-weight:700;color:#fb923c;margin-bottom:4px;">🛞 手搓载具存量（零凭空刷出 · 必须先点科技再建工坊手搓）</div>` +
          `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px;font-size:11px;color:#e2e8f0;">` +
            `<div>🚶 搬运工: <b>初始可用</b></div>` +
            `<div>🐎 马车: <b>${Math.floor(fleet.horse_cart || 0)}</b></div>` +
            `<div>🚚 卡车: <b>${Math.floor(fleet.truck || 0)}</b></div>` +
            `<div>🚗 私家车: <b>${Math.floor(fleet.car || 0)}</b></div>` +
            `<div>🚂 机车: <b>${Math.floor(fleet.locomotive || 0)}</b></div>` +
            `<div>🚢 货轮: <b>${Math.floor(fleet.ship || 0)}</b></div>` +
          `</div>` +
        `</div>`;
        const renderGroup = (title, tierFilter) => {
          let g = `<div class="te-era-hdr">${title}</div>`;
          for (const [rid, def] of Object.entries(resDefs)) {
            if (def.tier !== tierFilter) continue;
            const cur = eco.stock[rid] || 0;
            const cap = (sim.economy && sim.economy.getStockCap) ? sim.economy.getStockCap(rid, sim.tech) : 500;
            const pct = Math.min(100, Math.round((cur / Math.max(1, cap)) * 100));
            const net = (eco.monthlyProd[rid] || 0) - (eco.monthlyCons[rid] || 0);
            const netStr = net >= 0 ? `<span style="color:#4ade80;">+${net.toFixed(0)}</span>` : `<span style="color:#f87171;">${net.toFixed(0)}</span>`;
            g += `<div class="te-res-row">` +
              `<span style="min-width:86px;color:#f1f5f9;">${def.icon || ''} ${def.name}</span>` +
              `<span style="font-variant-numeric:tabular-nums;color:#cbd5e1;">${Math.round(cur)}/${Math.round(cap)} (${netStr}/月)</span>` +
              `<div class="te-bar-bg"><div class="te-bar-fill" style="width:${pct}%;background:${pct > 85 ? '#f59e0b' : '#38bdf8'};"></div></div>` +
            `</div>`;
          }
          return g;
        };
        html += renderGroup('📦 一级资源（市级二级仓库存量 · 靠小镇采集与物流车运入）', 1);
        html += renderGroup('🧱 二级加工品与建材（由实体工坊消耗原料生产）', 2);
        body.innerHTML = html;
      } else {
        let html = `<div class="te-era-hdr">🏘 一级资源小镇（发展规模提升采集倍率 + 本地一级仓库）</div>`;
        for (const t of (eco.towns || [])) {
          const pct = Math.min(100, Math.round((t.warehouseStored / Math.max(1, t.warehouseCap)) * 100));
          const stBadge = t.unlocked
            ? `<span style="color:#4ade80;font-weight:700;">${t.levelName} (×${t.rateMult.toFixed(2)})</span>`
            : `<span style="color:#94a3b8;">🔒 待对应科技解锁</span>`;
          html += `<div class="te-card">` +
            `<div style="display:flex;justify-content:space-between;"><b>${t.label}</b>${stBadge}</div>` +
            `<div style="display:flex;justify-content:space-between;align-items:center;margin-top:3px;font-size:10.5px;color:#94a3b8;">` +
              `<span>镇路 ${t.builtRoadSegs}段 · 工人 ${t.workersAssigned} · 紧缺权重 ${(t.demandWeight * 100).toFixed(0)}%</span>` +
              `<span>仓 ${t.warehouseStored}/${t.warehouseCap}</span>` +
            `</div>` +
            `<div class="te-bar-bg" style="width:100%;margin-top:3px;"><div class="te-bar-fill" style="width:${pct}%;background:${pct > 85 ? '#f59e0b' : '#22c55e'};"></div></div>` +
          `</div>`;
        }
        html += `<div class="te-era-hdr">⚒ 城内实体工坊、手工产线、粮仓与二级仓库</div>`;
        if (!eco.workshops || !eco.workshops.length) {
          html += `<div style="color:#94a3b8;padding:4px;">暂无已解锁工坊（研发科技后自动出施工蓝图，由施工队到场建造）</div>`;
        } else {
          for (const w of eco.workshops) {
            const badge = w.state === 'built'
              ? `<span style="color:#4ade80;">✅ 已建成 (${w.activeEfficiency}%)</span>`
              : (w.state === 'constructing'
                ? `<span style="color:#fbbf24;">🚧 施工中 ${w.progress}%</span>`
                : `<span style="color:#38bdf8;">📐 待开工蓝图</span>`);
            html += `<div class="te-card">` +
              `<div style="display:flex;justify-content:space-between;"><b>${w.icon || '⚒'} ${w.name}</b>${badge}</div>` +
              `<div style="font-size:10.5px;color:#94a3b8;margin-top:2px;">提供就业：<b>${w.jobs}</b> 岗位${w.isManual ? '（手工产线）' : ''} · 累计产出：${w.totalProduced}</div>` +
            `</div>`;
          }
        }
        body.innerHTML = html;
      }
    }

    function renderTimelinePanel(force = false) {
      // v9.11 面板收起或阶段/月份未变时彻底跳过 innerHTML 重建，杜绝 60Hz DOM 抖动与 GC！
      const tlPanel = document.getElementById('timelinePanel');
      if (!tlPanel || !tlPanel.classList.contains('open')) return;
      const listEl = document.getElementById('timelineList');
      if (!listEl || !sim.timeline) return;
      const curId = sim.timeline.current ? sim.timeline.current.id : '';
      const tlSig = `${sim.totalMonths}|${curId}|${sim.stats.builtSegs}|${sim.subcenters.length}|${sim.timedHighways.length}`;
      if (!force && tlSig === _lastTlSig) return;
      _lastTlSig = tlSig;
      const snap = sim.timeline.getSnapshot(sim);
      listEl.innerHTML = snap.map((st) => {
        const cls = st.status === 'done' ? 'done' : st.isCurrent ? 'active' : 'pending';
        const badge = st.status === 'done' ? `✅ ${st.triggerLabel}` : st.isCurrent ? `▶ 进行中 (${st.triggerLabel})` : '⏳ 待触发';
        const prog = st.progress ? `<div class="tl-prog">▸ ${st.progress}</div>` : '';
        return `<div class="tl-item ${cls}"><div class="tl-title"><span>${st.id} · ${st.name}</span><span class="tl-badge">${badge}</span></div><div class="tl-desc">${st.desc}</div>${prog}</div>`;
      }).join('');
    }

    const DEFAULT_MORPH = {
      mainRadiusScale: 1.04,
      mainFalloff: 1.28,
      satRadiusScale: 0.85,
      satFalloff: 1.40,
      funnelStrength: 0.30,
      funnelNearW: 640,
      funnelFarW: 320,
      funnelDirBias: 0.11,
      barrenPenalty: 0.10,
      majorMinD: 0.22,
      arterialMinD: 0.45,
      minorMinD: 0.66,
      sparse3xScale: 2.6,
      sparse4xScale: 3.6,
      tierLagArt: 0.095,
      tierLagMinor: 0.195,
      subcenterMax: 3,
      resourceCountOverride: 0,
    };

    function syncSliders() {
      const mp = field.morphParams;
      const setS = (id, vid, val, txt) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
        const vel = document.getElementById(vid);
        if (vel) vel.textContent = txt;
      };
      setS('rngMajor', 'valMajor', roadParams.majorSep, `${roadParams.majorSep}m`);
      setS('rngArt', 'valArt', roadParams.arterialSep, `${roadParams.arterialSep}m`);
      setS('rngMinor', 'valMinor', roadParams.minorSep, `${roadParams.minorSep}m`);
      setS('rngNoise', 'valNoise', Math.round(field.noiseAmount * 100), `${Math.round(field.noiseAmount * 100)}%`);
      setS('rngHwPull', 'valHwPull', Math.round((field.highwayPull || 0) * 100), `${Math.round((field.highwayPull || 0) * 100)}%`);

      setS('rngMainRad', 'valMainRad', Math.round(mp.mainRadiusScale * 100), `${mp.mainRadiusScale.toFixed(2)}x`);
      setS('rngMainFall', 'valMainFall', Math.round(mp.mainFalloff * 100), `${mp.mainFalloff.toFixed(2)}`);
      setS('rngSatRad', 'valSatRad', Math.round(mp.satRadiusScale * 100), `${mp.satRadiusScale.toFixed(2)}x`);
      setS('rngSatFall', 'valSatFall', Math.round(mp.satFalloff * 100), `${mp.satFalloff.toFixed(2)}`);
      setS('rngResCount', 'valResCount', mp.resourceCountOverride, mp.resourceCountOverride >= 3 ? `${mp.resourceCountOverride}个` : '自动');
      setS('rngSubMax', 'valSubMax', mp.subcenterMax, `${mp.subcenterMax}个`);

      setS('rngFunnelStr', 'valFunnelStr', Math.round(mp.funnelStrength * 100), `${mp.funnelStrength.toFixed(2)}`);
      setS('rngFunnelNear', 'valFunnelNear', mp.funnelNearW, `${mp.funnelNearW}m`);
      setS('rngFunnelFar', 'valFunnelFar', mp.funnelFarW, `${mp.funnelFarW}m`);
      setS('rngFunnelBias', 'valFunnelBias', Math.round(mp.funnelDirBias * 100), `${mp.funnelDirBias.toFixed(2)}`);
      setS('rngBarrenPen', 'valBarrenPen', Math.round(mp.barrenPenalty * 100), `${mp.barrenPenalty.toFixed(2)}`);

      setS('rngMajMinD', 'valMajMinD', Math.round(mp.majorMinD * 100), `${mp.majorMinD.toFixed(2)}`);
      setS('rngArtMinD', 'valArtMinD', Math.round(mp.arterialMinD * 100), `${mp.arterialMinD.toFixed(2)}`);
      setS('rngMinMinD', 'valMinMinD', Math.round(mp.minorMinD * 100), `${mp.minorMinD.toFixed(2)}`);
      setS('rngSp3', 'valSp3', Math.round(mp.sparse3xScale * 10), `${mp.sparse3xScale.toFixed(1)}x`);
      setS('rngSp4', 'valSp4', Math.round(mp.sparse4xScale * 10), `${mp.sparse4xScale.toFixed(1)}x`);
      setS('rngLagArt', 'valLagArt', Math.round(mp.tierLagArt * 100), `${mp.tierLagArt.toFixed(2)}`);
      setS('rngLagMin', 'valLagMin', Math.round(mp.tierLagMinor * 100), `${mp.tierLagMinor.toFixed(2)}`);

      const hp = field.highwayNet.hwParams;
      setS('rngHwDemo', 'valHwDemo', Math.round(hp.coreDemolitionCost * 10), `${hp.coreDemolitionCost.toFixed(1)}`);
      setS('rngHwReuse', 'valHwReuse', Math.round(hp.corridorReuseDiscount * 100), `${hp.corridorReuseDiscount.toFixed(2)}`);
      setS('rngHwMax', 'valHwMax', hp.maxCorridors, `${hp.maxCorridors}条`);
      setS('rngHwBypass', 'valHwBypass', Math.round(hp.bypassReliefWeight * 100), `${hp.bypassReliefWeight.toFixed(2)}`);
      setS('rngHwIcSp', 'valHwIcSp', hp.icMinSpacing, `${hp.icMinSpacing}m`);
      setS('rngHwTurnR', 'valHwTurnR', hp.turnRadiusSmooth, `${hp.turnRadiusSmooth}m`);
      setS('rngHwViad', 'valHwViad', Math.round(hp.viaductDensityTh * 100), `${hp.viaductDensityTh.toFixed(2)}`);
      setS('rngHwTun', 'valHwTun', Math.round(hp.tunnelDensityTh * 100), `${hp.tunnelDensityTh.toFixed(2)}`);
      setS('rngHwDetour', 'valHwDetour', Math.round(hp.ringDetourThreshold * 10), `${hp.ringDetourThreshold.toFixed(1)}x`);
      const ep = field.eraParams || { eraTransitionMonth: 30, historicPreserveRatio: 0.65, wallRetention: 0.55, coreUpgradeRate: 1.0 };
      setS('rngEraTrans', 'valEraTrans', ep.eraTransitionMonth, `第${ep.eraTransitionMonth}月`);
      setS('rngEraPres', 'valEraPres', Math.round(ep.historicPreserveRatio * 100), `${Math.round(ep.historicPreserveRatio * 100)}%`);
      setS('rngEraWall', 'valEraWall', Math.round(ep.wallRetention * 100), `${Math.round(ep.wallRetention * 100)}%`);
      setS('rngEraRate', 'valEraRate', Math.round(ep.coreUpgradeRate * 10), `${ep.coreUpgradeRate.toFixed(1)}x`);
      const selO = document.getElementById('selOuterMode'); if (selO) selO.value = ep.outerSuburbMode || 'inherit_arterial';
    }

    function applyPreset(key) {
      currentPreset = key;
      const hwLabBar = document.getElementById('hwLabBar');
      if (key === 'highway_lab') {
        hwLab.active = true;
        paused = true;
        btnPause.textContent = '▶ 开始生长';
        btnPause.classList.add('active');
        renderer.zoneEditMode = false;
        if (renderer.pathTest) renderer.pathTest.active = false;
        const pb = document.getElementById('pathBar'); if (pb) pb.classList.remove('open');
        if (hwLabBar) hwLabBar.classList.add('open');
        const etb = document.getElementById('eraTerrainBar'); if (etb) etb.classList.remove('open');
        hwLab.initScenario(field.seed);
        hwLab.runFullHighwayNetwork();
        renderer.cam.x = 0;
        renderer.cam.y = 0;
        renderer.cam.zoom = window.innerWidth < 680 ? 0.082 : 0.115;
        syncSliders();
        updateHUD();
        renderer.render();
        showToast('已进入【高速路实验室】：可拖拽节点、单步规划蓝图或开启代价热力图');
        return;
      }
      hwLab.active = false;
      if (hwLabBar) hwLabBar.classList.remove('open');
      const p = PRESETS[key];
      field.noiseAmount = p.noise;
      gen.bounds = p.bounds;
      roadParams = { ...p.roadParams };
      playerPlan.clear();
      planDirty = false;
      p.setup(field);
      sim.rebuildFromTensorField(roadParams);
      if (cityStatsPanel) cityStatsPanel.reset();
      paused = true;
      btnPause.textContent = '▶ 开始生长';
      btnPause.classList.add('active');
      const btnET = document.getElementById('btnEraTerrain');
      if (btnET) btnET.style.display = (key === 'era_evolution') ? '' : 'none';
      if (key !== 'era_evolution') {
        const etb0 = document.getElementById('eraTerrainBar'); if (etb0) etb0.classList.remove('open');
        if (btnET) btnET.classList.remove('active');
      }
      const isHarbor = (key === 'harbor_city');
      const hasTerrainField = Boolean(field.terrain && field.terrain.bayField && field.terrain.bayField.active);
      const mainBay = isHarbor && hasTerrainField && field.terrain.bayField.mainCitySpot;
      const hbStart = (field.hubs && field.hubs[0]) || (mainBay || { x: 0, y: 0 });
      renderer.cam.x = hbStart.x;
      renderer.cam.y = hbStart.y;
      renderer.cam.zoom = window.innerWidth < 680 ? p.defaultZoom * 0.72 : p.defaultZoom;
      renderer.showCrossField = hasTerrainField;
      const btnCrossEl = document.getElementById('btnCross');
      if (btnCrossEl) btnCrossEl.classList.toggle('active', hasTerrainField);
      if (hasTerrainField) {
        const isInland = field.terrain.bayField.archetype === 'inland_hills';
        showToast(isInland
          ? '已进入【内陆山水演进】：蓝=滨湖切向 / 橙=山麓等高线，可点击「张量十字」开关'
          : '已开启【地形张量场】（蓝=顺海岸 / 橙=顺山麓 / 灰蓝=平缓内陆），可点击「张量十字」开关');
      }
      if (renderer.pathTest) { renderer.pathTest.start = null; renderer.pathTest.end = null; renderer.pathTest.result = null; }
      if (document.getElementById('pathHint')) { document.getElementById('pathHint').textContent = '1️⃣ 点击地图选择【起点】'; document.getElementById('btnPathConfirm').disabled = true; }
      syncSliders();
      updateHUD();
      renderer.render();
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      renderer.render();
    }
    window.addEventListener('resize', resize);
    resize();
    const qp = new URLSearchParams(window.location.search);
    if (qp.get('seed')) field.seed = Number(qp.get('seed')) || 2026;
    const qpPreset = qp.get('preset');
    const initPreset = (qpPreset === 'highway_lab' || (qpPreset && PRESETS[qpPreset])) ? qpPreset : 'era_evolution';
    applyPreset(initPreset);
    if (qp.get('oneshot') === '1') {
      sim.runOneShotFullMap();
      updateHUD();
      renderer.render();
    }

    // 主动画循环
    let last = performance.now();
    function loop(now) {
      const dt = Math.min(0.25, Math.max(0, (now - last) / 1000)); // OPEN-37 / RL42: 放宽至 0.25s，杜绝低帧率/手机端 50× 被截断丢弃 70% 墙钟时间
      last = now;
      let logicMs = 0, renderMs = 0;
      try {
        if (!paused && !hwLab.active && !streetLab.active) {
          const tL0 = performance.now();
          // v9.34.1 手机端安全预算：攻防激活时单帧仅允许 1 步（5ms 预算），切倍速绝不卡死 UI 按钮！
          const budgetMs = (sim.warfare && sim.warfare.active) ? 4 : 6;
          // 把当前倍速暴露给模拟层：50× 时用于施工/物流吞吐补偿，避免“时间跑得比工地快”。
          sim._speedMultiplier = speed;
          // OPEN-29 / RL37: 戴森球级统一时钟（1× = 1 现实秒 = 2 游戏分钟 = 120 游戏秒，5秒跳10分，12分=1天）
          sim.stepGameMinutes(dt * speed * 2, budgetMs);
          updateHUD();
          if (sim.traffic) sim.traffic.step(sim, dt, speed);
          if (cityStatsPanel) cityStatsPanel.sample(sim);
          if (sim.traffic && sim.traffic.followSelected && sim.traffic.selectedAgent) {
            const ag = sim.traffic.selectedAgent;
            renderer.cam.x += (ag.x - renderer.cam.x) * Math.min(1, dt * 8);
            renderer.cam.y += (ag.y - renderer.cam.y) * Math.min(1, dt * 8);
          }
          if (typeof refreshWarfareTxt === 'function') refreshWarfareTxt();
          if (typeof refreshTrafficTxt === 'function') refreshTrafficTxt();
          if (typeof refreshAgentInspector === 'function') refreshAgentInspector();
          logicMs = performance.now() - tL0;
          const tR0 = performance.now();
          renderer.render();
          renderMs = performance.now() - tR0;
        }
        else if (paused && !hwLab.active && !streetLab.active && sim.traffic && sim.traffic.enabled) {
          // v9.46.0 严格全局暂停：暂停状态下所有车辆、行人、火车、轮船 100% 定格（dtMove=0），仅允许冷启动建图与点选交互
          sim.traffic.step(sim, dt, 0, true);
          if (typeof refreshTrafficTxt === 'function') refreshTrafficTxt();
          if (typeof refreshAgentInspector === 'function') refreshAgentInspector();
          if (sim.traffic._shadow || sim.traffic.selectedAgent) renderer.render();
        }
        if (window.PerfStats && window.PerfStats.recordFrame(now, logicMs, renderMs)) {
          if (perfPanelOpen) renderPerfPanel();
        }
      } catch (err) {
        console.error('[MainLoop] caught error, keeping rAF alive:', err);
      } finally {
        requestAnimationFrame(loop);
      }
    }
    requestAnimationFrame(loop);

    // 相机拖拽、缩放、场源拖拽与禁建区点绘
    let dragging = false, dragHandle = null, hwLabDragNode = null, lastX = 0, lastY = 0;
    let pointers = new Map(), pinchDist = 0;
    let tapDownX = 0, tapDownY = 0, tapMaxMove = 0, tapWasMulti = false, tapCandidate = false;

    function getCanvasPos(ev) {
      const rect = canvas.getBoundingClientRect();
      const dpr = canvas.width / rect.width;
      return { x: (ev.clientX - rect.left) * dpr, y: (ev.clientY - rect.top) * dpr };
    }

    canvas.addEventListener('pointerdown', (ev) => {
      canvas.setPointerCapture(ev.pointerId);
      const pos = getCanvasPos(ev);
      pointers.set(ev.pointerId, pos);
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        dragging = false; dragHandle = null;
        tapWasMulti = true; tapCandidate = false;
        return;
      }

      if (hwLab.active) {
        const wpt = renderer.screenToWorld(pos.x, pos.y);
        const hit = hwLab.pickDraggableNode(wpt.x, wpt.y, Math.max(280, 32 / Math.max(0.05, renderer.cam.zoom)));
        if (hit) {
          hwLabDragNode = hit;
          renderer.render();
          return;
        }
        dragging = true;
        lastX = pos.x; lastY = pos.y;
        return;
      }

      if (pickStartMode.active) {
        const wpt = renderer.screenToWorld(pos.x, pos.y);
        if (field.terrain && field.terrain.isRoadBlocked(wpt.x, wpt.y, 90)) {
          showToast('⚠ 该处为水域、高山或沼泽湖泊，请点击干净的绿色可建平地作为开局点！');
          return;
        }
        // v9.4 地图、资源镇、沼泽湖泊 100% 固定不动，仅把玩家主城开局点落在此处！
        field.customStartSpot = { x: Math.round(wpt.x), y: Math.round(wpt.y) };
        setActiveOverlayBar(null);
        applyPreset(currentPreset);
        renderer.cam.x = field.customStartSpot.x;
        renderer.cam.y = field.customStartSpot.y;
        renderer.render();
        showToast('📍 开局点已锚定！地图、资源点与沼泽湖泊完全固定不动，点击「▶ 开始生长」开始建城');
        return;
      }

      if (disasterMode.active) {
        const wpt = renderer.screenToWorld(pos.x, pos.y);
        if (disasterMode.tool === 'demolish') {
          if (!disasterMode.p1 || (disasterMode.p1 && disasterMode.p2)) {
            disasterMode.p1 = wpt;
            disasterMode.p2 = null;
            const bc = document.getElementById('btnDemolishConfirm'); if (bc) bc.disabled = true;
            showToast('已定拆除框【左上/第一角】，请再点一次地图定【对角】');
          } else {
            disasterMode.p2 = wpt;
            const bc = document.getElementById('btnDemolishConfirm'); if (bc) bc.disabled = false;
            showToast('拆除区域已框选好，点击【✅ 确认拆除】执行（3波蓝图后自动重建）');
          }
          renderer.render();
        } else if (disasterMode.tool === 'war') {
          const res = sim.recon.applyWarDamage(sim, wpt.x, wpt.y, sim.isMedieval ? 180 : 270);
          updateHUD(); renderer.render();
          showToast(`⚔ 战乱损毁 ${res.removedSegs} 段道路（保留 ${res.stubCount} 个断头）：延迟 3 波蓝图后自动重建！`);
        } else if (disasterMode.tool === 'nuke') {
          const cR = sim.isMedieval ? 143 : 210;
          const bR = sim.isMedieval ? 330 : 510;
          const res = sim.recon.applyTacticalNuke(sim, wpt.x, wpt.y, cR, bR);
          updateHUD(); renderer.render();
          showToast(`☢ 战术核打击！弹坑(r=${cR}m)/冲击波(r=${bR}m)抹平 ${res.removedSegs} 段路，当地吸引度降级，4 波后按新吸引度重建！`);
        }
        return;
      }

      if (playerBuild.active) {
        const wpt = renderer.screenToWorld(pos.x, pos.y);
        const S = window.BlueprintSectorScheduler;
        const tierNames = { major: '主干道', arterial: '次干道', minor: '支路' };
        const toolNames = { line: '自由拉线', hash: '# 井字路网', grid_tian: '⊞ 田字路网', cross: '✚ 十字干道', roundabout: '⭕ 环岛放射' };
        if (playerBuild.tool === 'line') {
          if (!playerBuild.lineStart) {
            playerBuild.lineStart = wpt;
            showToast('已定起点，请点击地图选择【终点】完成修路');
            renderer.render();
          } else {
            const dist = Math.hypot(wpt.x - playerBuild.lineStart.x, wpt.y - playerBuild.lineStart.y);
            if (dist < 25) { showToast('道路太短，请点远一点作为终点'); return; }
            const roads = S.buildLineRoad(playerBuild.lineStart.x, playerBuild.lineStart.y, wpt.x, wpt.y, playerBuild.tier);
            playerBuild.lineStart = null;
            const res = sim.addPlayerRoads(roads);
            updateHUD(); renderer.render();
            showToast(`已修建【${tierNames[playerBuild.tier]}】：局部清理 ${res.cancelledCount} 段冲突蓝图，从 ${res.portalCount} 个端点重算 ${res.newBlueprintSegs} 段新蓝图！`);
          }
        } else {
          const scale = sim.isMedieval ? 170 : 280;
          const roads = S.buildStampTemplate(playerBuild.tool, wpt.x, wpt.y, playerBuild.angleDeg, scale, playerBuild.tier);
          const res = sim.addPlayerRoads(roads);
          updateHUD(); renderer.render();
          showToast(`已一键放置【${toolNames[playerBuild.tool]}·${tierNames[playerBuild.tier]}】：局部清理 ${res.cancelledCount} 段冲突蓝图，重算 ${res.newBlueprintSegs} 段新蓝图！`);
        }
        return;
      }

      if (renderer.pathTest.active) {
        const wpt = renderer.screenToWorld(pos.x, pos.y);
        if (!renderer.pathTest.start || (renderer.pathTest.start && renderer.pathTest.end && renderer.pathTest.result)) {
          renderer.pathTest.start = wpt;
          renderer.pathTest.end = null;
          renderer.pathTest.result = null;
          document.getElementById('pathHint').textContent = '2️⃣ 已选起点，请点击地图选择【终点】';
          document.getElementById('btnPathConfirm').disabled = true;
        } else {
          renderer.pathTest.end = wpt;
          renderer.pathTest.result = null;
          document.getElementById('pathHint').textContent = '✅ 起终点已选好，点击【确定寻路】开始连通测试';
          document.getElementById('btnPathConfirm').disabled = false;
        }
        renderer.render();
        return;
      }

      if (renderer.zoneEditMode) {
        const wpt = renderer.screenToWorld(pos.x, pos.y);
        playerPlan.addZoneVertex(wpt.x, wpt.y);
        planDirty = true;
        const c = sim.onPlayerPlanChanged();
        updateHUD(); renderer.render();
        if (c > 0) showToast(`禁建区已取消 ${c} 段重叠蓝图并实时绕开`);
        return;
      }

      if (renderer.showHandles) {
        const hit = renderer.hitTestHandle(pos.x, pos.y);
        if (hit) {
          dragHandle = hit;
          renderer.selectedFieldId = hit.id;
          renderer.render();
          return;
        }
      }
      dragging = true;
      lastX = pos.x; lastY = pos.y;
      tapDownX = pos.x; tapDownY = pos.y;
      tapMaxMove = 0;
      tapWasMulti = false;
      tapCandidate = true;
    });

    canvas.addEventListener('pointermove', (ev) => {
      const pos = getCanvasPos(ev);
      if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, pos);
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinchDist > 0) {
          renderer.cam.zoom = Math.max(0.05, Math.min(12.0, renderer.cam.zoom * (d / pinchDist)));
          renderer.render();
        }
        pinchDist = d;
        return;
      }
      if (hwLabDragNode) {
        const wpt = renderer.screenToWorld(pos.x, pos.y);
        hwLabDragNode.x = Math.round(wpt.x);
        hwLabDragNode.y = Math.round(wpt.y);
        renderer.render();
        return;
      }
      if (dragHandle) {
        const wpt = renderer.screenToWorld(pos.x, pos.y);
        dragHandle.x = wpt.x;
        dragHandle.y = wpt.y;
        sim.rebuildFromTensorField(roadParams);
        if (cityStatsPanel) cityStatsPanel.reset();
        updateHUD(); renderer.render();
        return;
      }
      if (sim.warfare && sim.warfare._dragArrowDraft && pointers.size === 1) {
        const wPos = renderer.screenToWorld(pos.x, pos.y);
        sim.warfare._dragArrowDraft.endX = wPos.x;
        sim.warfare._dragArrowDraft.endY = wPos.y;
        renderer.render();
        return;
      }
      if (dragging) {
        const moveD = Math.hypot(pos.x - tapDownX, pos.y - tapDownY);
        if (moveD > tapMaxMove) tapMaxMove = moveD;
        if (moveD > 12 && sim.traffic && sim.traffic.followSelected) {
          sim.traffic.followSelected = false;
          if (typeof refreshAgentInspector === 'function') refreshAgentInspector(true);
        }
        renderer.cam.x -= (pos.x - lastX) / renderer.cam.zoom;
        renderer.cam.y -= (pos.y - lastY) / renderer.cam.zoom;
        lastX = pos.x; lastY = pos.y;
        renderer.render();
      }
    });

    const endPtr = (ev) => {
      const pos = getCanvasPos(ev);
      const rect = canvas.getBoundingClientRect();
      const dpr = rect.width > 0 ? (canvas.width / rect.width) : 1;
      const isCleanTap = (ev.type === 'pointerup' && tapCandidate && !tapWasMulti && tapMaxMove <= 11 * dpr && !dragHandle && !hwLabDragNode);
      pointers.delete(ev.pointerId);
      if (pointers.size < 2) pinchDist = 0;
      if (hwLabDragNode) {
        hwLabDragNode = null;
        hwLab.runFullHighwayNetwork();
        updateHUD();
        renderer.render();
        showToast('节点已移动，高速连通网已按新拓扑实时重算');
      }
      if (sim.warfare && sim.warfare._dragArrowDraft) {
        const dr = sim.warfare._dragArrowDraft;
        sim.warfare._dragArrowDraft = null;
        const arr = sim.warfare.setPlayerOffensiveArrow(dr.side, dr.startX, dr.startY, dr.endX, dr.endY);
        sim.warfare.drawBattlePlanMode = false;
        const bDraw = document.getElementById('btnWarDrawArrow');
        const bBp = document.getElementById('btnWarBattlePlan');
        const bRel = document.getElementById('btnWarReleaseAI');
        if (bDraw) bDraw.classList.remove('active');
        if (bBp) bBp.classList.toggle('active', Boolean(sim.warfare.showBattlePlan));
        if (bRel && arr) bRel.style.display = 'inline-block';
        renderer.render();
        if (arr) showToast(`⭐ 玩家将军已下达主攻方向：${arr.label}`);
        else showToast('拖拽距离过短，请拉长箭头以下达主攻方向');
        dragging = false; dragHandle = null; tapCandidate = false;
        return;
      }
      dragging = false; dragHandle = null; tapCandidate = false;

      if (isCleanTap && sim.warfare && sim.warfare.active && !hwLab.active && !streetLab.active && !pickStartMode.active && !disasterMode.active && !playerBuild.active && !renderer.pathTest.active && !renderer.zoneEditMode) {
        const hadWarSel = Boolean(sim.warfare.selectedSquadId);
        const pickedSq = sim.warfare.pickSquadAtScreen ? sim.warfare.pickSquadAtScreen(renderer, pos.x, pos.y, 36) : null;
        if (pickedSq || hadWarSel) {
          renderer.render();
          return;
        }
      }

      if (isCleanTap && sim.traffic && sim.traffic.enabled && !hwLab.active && !streetLab.active && !pickStartMode.active && !disasterMode.active && !playerBuild.active && !renderer.pathTest.active && !renderer.zoneEditMode) {
        const hadSel = Boolean(sim.traffic.selectedAgent);
        const picked = sim.traffic.pickAgentAtScreen(renderer, pos.x, pos.y, 32);
        if (picked && picked.lodTooFar) {
          showToast('🔍 请先双指放大至中近景（LOD1/LOD2），再点击任意车辆或行人查看完整路线');
        } else if (picked) {
          if (typeof refreshAgentInspector === 'function') refreshAgentInspector(true);
          renderer.render();
        } else if (hadSel) {
          if (typeof refreshAgentInspector === 'function') refreshAgentInspector(true);
          renderer.render();
        }
      }
    };
    canvas.addEventListener('pointerup', endPtr);
    canvas.addEventListener('pointercancel', endPtr);

    canvas.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      const f = ev.deltaY < 0 ? 1.12 : 0.89;
      renderer.cam.zoom = Math.max(0.05, Math.min(12.0, renderer.cam.zoom * f));
      renderer.render();
    }, { passive: false });

    // 时代切换
    document.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-preset]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        applyPreset(btn.dataset.preset);
      });
    });

    // 播放 / 重演 / 步进 / 变速
    btnPause.addEventListener('click', () => {
      if (paused && planDirty) {
        sim.onPlayerPlanChanged();
        planDirty = false;
      }
      paused = !paused;
      btnPause.textContent = paused ? '▶ 继续' : '⏸ 暂停';
      btnPause.classList.toggle('active', paused);
    });

    document.getElementById('btnReset').addEventListener('click', () => {
      if (hwLab.active) {
        hwLab.initScenario(field.seed);
        hwLab.runFullHighwayNetwork();
        updateHUD(); renderer.render();
        showToast('已重置高速路实验室场景');
        return;
      }
      // v6.2 修复重演跳过中世纪阶段 Bug：同一种子重新执行当前预设的完整 setup
      PRESETS[currentPreset].setup(field);
      sim.resetTime();
      paused = false;
      btnPause.textContent = '⏸ 暂停';
      btnPause.classList.remove('active');
      updateHUD(); renderer.render();
    });

    document.getElementById('btnStepMonth').addEventListener('click', () => {
      sim.stepGameMinutes(10, 0); updateHUD(); renderer.render();
    });
    document.getElementById('btnStepYear').addEventListener('click', () => {
      sim.stepGameMinutes(60, 0); updateHUD(); renderer.render();
    });

    document.querySelectorAll('[data-speed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-speed]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        speed = Number(btn.dataset.speed) || 1;
        if (sim && typeof sim._dayAccum === 'number' && sim._dayAccum > 29) sim._dayAccum = 29;
        last = performance.now();
      });
    });

    // 蓝图与禁建区
    const btnBlueprint = document.getElementById('btnBlueprint');
    btnBlueprint.addEventListener('click', () => {
      renderer.showBlueprint = !renderer.showBlueprint;
      btnBlueprint.classList.toggle('active', renderer.showBlueprint);
      renderer.render();
    });

    // v7.8 玩家暂停自修道路 & 井字/田字/十字/环岛一键放置工具栏
    const btnPlayerBuild = document.getElementById('btnPlayerBuild');
    const playerBuildBar = document.getElementById('playerBuildBar');
    if (btnPlayerBuild && playerBuildBar) {
      btnPlayerBuild.addEventListener('click', () => {
        if (hwLab.active) { showToast('请先切回主城演进模式再使用玩家修路'); return; }
        playerBuild.active = !playerBuild.active;
        playerBuild.lineStart = null;
        btnPlayerBuild.classList.toggle('active', playerBuild.active);
        playerBuildBar.classList.toggle('open', playerBuild.active);
        if (playerBuild.active) {
          renderer.zoneEditMode = false;
          const bz = document.getElementById('btnZone'); if (bz) bz.classList.remove('active');
          if (renderer.pathTest) renderer.pathTest.active = false;
          const pb = document.getElementById('pathBar'); if (pb) pb.classList.remove('open');
          paused = true;
          btnPause.textContent = '▶ 继续';
          btnPause.classList.add('active');
          showToast('已暂停并开启【玩家修路】：可直接拉线或一键放置井/田/十字/环岛，观察局部蓝图重算！');
        }
        renderer.render();
      });
      document.querySelectorAll('[data-pbtool]').forEach((b) => {
        b.addEventListener('click', () => {
          document.querySelectorAll('[data-pbtool]').forEach((x) => x.classList.remove('active'));
          b.classList.add('active');
          playerBuild.tool = b.dataset.pbtool;
          playerBuild.lineStart = null;
          renderer.render();
        });
      });
      const selTier = document.getElementById('selPlayerRoadTier');
      if (selTier) selTier.addEventListener('change', () => { playerBuild.tier = selTier.value; });
      const btnRot = document.getElementById('btnPbRotate');
      if (btnRot) btnRot.addEventListener('click', () => {
        playerBuild.angleDeg = (playerBuild.angleDeg + 15) % 90;
        btnRot.textContent = `🔄 ${playerBuild.angleDeg}°`;
      });
      const btnClrPb = document.getElementById('btnPbClear');
      if (btnClrPb) btnClrPb.addEventListener('click', () => {
        sim.clearPlayerRoads();
        playerBuild.lineStart = null;
        updateHUD(); renderer.render();
        showToast('已清空玩家自修道路');
      });
    }

    // v7.9 拆除/战乱/战术核打击工具栏绑定
    const btnDisaster = document.getElementById('btnDisaster');
    const disasterBar = document.getElementById('disasterBar');
    const btnDemolishConfirm = document.getElementById('btnDemolishConfirm');
    const btnDemolishReset = document.getElementById('btnDemolishReset');
    if (btnDisaster && disasterBar) {
      btnDisaster.addEventListener('click', () => {
        if (hwLab.active) { showToast('请先切回主城演进模式再使用拆除/灾损工具'); return; }
        disasterMode.active = !disasterMode.active;
        disasterMode.p1 = null; disasterMode.p2 = null;
        if (btnDemolishConfirm) btnDemolishConfirm.disabled = true;
        btnDisaster.classList.toggle('active', disasterMode.active);
        disasterBar.classList.toggle('open', disasterMode.active);
        if (disasterMode.active) {
          playerBuild.active = false;
          const bpb = document.getElementById('btnPlayerBuild'); if (bpb) bpb.classList.remove('active');
          const pbb = document.getElementById('playerBuildBar'); if (pbb) pbb.classList.remove('open');
          renderer.zoneEditMode = false;
          paused = true;
          btnPause.textContent = '▶ 继续';
          btnPause.classList.add('active');
          showToast('已暂停并开启【拆除/灾损】：支持框选拆除、战乱废墟与战术核打击（均延迟3波蓝图重建）');
        }
        renderer.render();
      });
      document.querySelectorAll('[data-distool]').forEach((b) => {
        b.addEventListener('click', () => {
          document.querySelectorAll('[data-distool]').forEach((x) => x.classList.remove('active'));
          b.classList.add('active');
          disasterMode.tool = b.dataset.distool;
          disasterMode.p1 = null; disasterMode.p2 = null;
          if (btnDemolishConfirm) btnDemolishConfirm.disabled = true;
          renderer.render();
        });
      });
      if (btnDemolishConfirm) btnDemolishConfirm.addEventListener('click', () => {
        if (!disasterMode.p1 || !disasterMode.p2) return;
        const res = sim.recon.demolishRect(sim, disasterMode.p1.x, disasterMode.p1.y, disasterMode.p2.x, disasterMode.p2.y);
        disasterMode.p1 = null; disasterMode.p2 = null;
        btnDemolishConfirm.disabled = true;
        updateHUD(); renderer.render();
        showToast(`✅ 已拆除 ${res.removedSegs} 段路（记录 ${res.stubCount} 个接驳断头）：冷却 3 波蓝图期间你可自由自修新路，到期后自动缝合重建！`);
      });
      if (btnDemolishReset) btnDemolishReset.addEventListener('click', () => {
        disasterMode.p1 = null; disasterMode.p2 = null;
        if (btnDemolishConfirm) btnDemolishConfirm.disabled = true;
        renderer.render();
      });
    }

    const btnZone = document.getElementById('btnZone');
    btnZone.addEventListener('click', () => {
      renderer.zoneEditMode = !renderer.zoneEditMode;
      btnZone.classList.toggle('active', renderer.zoneEditMode);
      if (renderer.zoneEditMode) {
        paused = true;
        btnPause.textContent = '▶ 继续';
        btnPause.classList.add('active');
        showToast('点绘禁建区顶点：重叠的蓝色规划蓝图将实时取消并绕开');
      }
    });

    document.getElementById('btnClearZone').addEventListener('click', () => {
      playerPlan.clear();
      renderer.zoneEditMode = false;
      btnZone.classList.remove('active');
      sim.onPlayerPlanChanged();
      updateHUD(); renderer.render();
      showToast('已清空禁建区');
    });

    // 测试寻路通路按钮（点击开启 -> 变为关闭，再次点击关闭）
    const btnPathTest = document.getElementById('btnPathTest');
    const pathBar = document.getElementById('pathBar');
    const pathHint = document.getElementById('pathHint');
    const btnPathConfirm = document.getElementById('btnPathConfirm');
    const btnPathReset = document.getElementById('btnPathReset');

    function resetPathSelection() {
      renderer.pathTest.start = null;
      renderer.pathTest.end = null;
      renderer.pathTest.result = null;
      pathHint.textContent = '1️⃣ 点击地图选择【起点】';
      btnPathConfirm.disabled = true;
    }

    btnPathTest.addEventListener('click', () => {
      const next = !renderer.pathTest.active;
      setActiveOverlayBar(next ? 'pathBar' : null);
      renderer.pathTest.active = next;
      btnPathTest.classList.toggle('active', next);
      btnPathTest.textContent = next ? '✖ 关闭寻路通路' : '🧭 测试寻路通路';
      pathBar.classList.toggle('open', next);
      if (next) {
        renderer.zoneEditMode = false;
        btnZone.classList.remove('active');
        paused = true;
        btnPause.textContent = '▶ 继续';
        btnPause.classList.add('active');
        resetPathSelection();
        showToast('寻路测试已开启：先点起点，再点终点，最后点【确定寻路】');
      } else {
        resetPathSelection();
      }
      renderer.render();
    });

    btnPathReset.addEventListener('click', () => {
      resetPathSelection();
      renderer.render();
    });

    btnPathConfirm.addEventListener('click', () => {
      if (!renderer.pathTest.start || !renderer.pathTest.end) return;
      const res = sim.findPath(renderer.pathTest.start, renderer.pathTest.end);
      renderer.pathTest.result = res;
      const tierNames = { highway: '高速', ramp: '匝道', trade: '商道', major: '主干', arterial: '次干', minor: '支路' };
      if (res.found) {
        const km = res.totalDist >= 1000 ? `${(res.totalDist / 1000).toFixed(2)}km` : `${Math.round(res.totalDist)}m`;
        const parts = Object.entries(res.tierDist)
          .filter(([, d]) => d > 1)
          .map(([k, d]) => `${tierNames[k] || k}${d >= 1000 ? (d / 1000).toFixed(1) + 'km' : Math.round(d) + 'm'}`);
        pathHint.textContent = `✅ 寻路连通！总长 ${km}（${parts.join(' + ')}）`;
        showToast(`通路验证成功：${km} · 跨 ${parts.length} 类道路`);
      } else {
        pathHint.textContent = `❌ 无法连通：${res.reason || '两点未接入同一路网'}`;
        showToast(res.reason || '未找到连通路径');
      }
      renderer.render();
    });

    // 道路层级过滤（高速+主干 / +次干 / 全三级路网）
    document.querySelectorAll('[data-stage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-stage]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        renderer.viewStage = Number(btn.dataset.stage);
        renderer.render();
      });
    });

    // 辅助视图开关
    const bindToggle = (id, prop) => {
      const el = document.getElementById(id);
      el.addEventListener('click', () => {
        renderer[prop] = !renderer[prop];
        el.classList.toggle('active', renderer[prop]);
        renderer.render();
      });
    };
    bindToggle('btnEnvelope', 'showEnvelope');
    bindToggle('btnCross', 'showCrossField');
    bindToggle('btnHandles', 'showHandles');

    // v9.59.0 一键快速逐步推演跳转任意时期（阻塞进度条弹窗 0%→100%，真实计算道路+划区+工业区+人口车辆全量落地）
    let eraJumping = false;
    function runFastForwardToEra(targetEraId) {
      if (eraJumping || !sim || !sim.timeline) return Promise.resolve(false);
      eraJumping = true;
      paused = true;
      if (btnPause) { btnPause.textContent = '▶ 开始生长'; btnPause.classList.add('active'); }

      const modal = document.getElementById('eraJumpModal');
      const titleEl = document.getElementById('eraJumpTitle');
      const pctEl = document.getElementById('eraJumpPct');
      const barEl = document.getElementById('eraJumpBar');
      const statusEl = document.getElementById('eraJumpStatus');

      const stages = sim.timeline.stages || [];
      const targetIdx = Math.max(1, stages.findIndex((s) => s.id === targetEraId));
      const targetStage = stages[targetIdx] || { id: targetEraId, name: targetEraId };

      const setProgress = (pct, msg) => {
        const p = Math.max(0, Math.min(100, Math.round(pct)));
        if (pctEl) pctEl.textContent = `${p}%`;
        if (barEl) barEl.style.width = `${p}%`;
        if (statusEl && msg) statusEl.textContent = msg;
      };

      if (modal) modal.style.display = 'flex';
      if (titleEl) titleEl.textContent = `🚀 正在逐步推演至 ${targetStage.id} ${targetStage.name || ''}`;
      setProgress(2, '正在准备快速推演状态...');

      // 若当前已超过目标时期，先重置重演以保证从头真实逐步推演到目标时期
      const curIdx0 = stages.findIndex((s) => s.id === (sim.timeline.current && sim.timeline.current.id));
      if (curIdx0 > targetIdx || (sim.timeline.hasReached && sim.timeline.hasReached(targetEraId) && curIdx0 === targetIdx)) {
        sim.rebuildFromTensorField(roadParams);
        if (cityStatsPanel) cityStatsPanel.reset();
      }

      sim._fastOneShot = true;
      if (sim.playerFactory && sim.playerFactory.activeBuildSites) {
        if (sim.playerFactory.cancelAllBuildSites) {
          sim.playerFactory.cancelAllBuildSites('era-jump', sim);
        } else {
          for (const st of sim.playerFactory.activeBuildSites) if (st.seg) st.seg._buildSiteQueued = false;
          sim.playerFactory.activeBuildSites.length = 0;
        }
      }

      // Antigravity01 科技驱动快捷跳转：按 T01→targetEraId 逐个里程碑解锁对应科技并推演真实建城月数，
      // 确保中世纪城墙/商道 → 现代转型 → 卫星镇 → 一二级副中心 → 铁路/海港/高速 → 手搓载具全量真实落地！
      const monthsPerStage = {
        T01: 4, T02: 7, T03: 8, T04: 8, T05: 8,
        T06: 16, T07: 18, T08: 22, T09: 26, T10: 32, T11: 42,
      };
      const curIdxStart = Math.max(0, stages.findIndex((s) => s.id === (sim.timeline.current && sim.timeline.current.id)));
      const milestoneQueue = [];
      for (let i = curIdxStart; i <= targetIdx; i++) {
        const sid = stages[i] ? stages[i].id : targetEraId;
        milestoneQueue.push({ id: sid, monthsLeft: monthsPerStage[sid] || 10, unlocked: false });
      }
      if (!milestoneQueue.length) {
        milestoneQueue.push({ id: targetEraId, monthsLeft: 6, unlocked: false });
      }
      const totalPlannedMonths = milestoneQueue.reduce((acc, m) => acc + m.monthsLeft, 0);
      let stepCount = 0;
      let qIdx = 0;

      return new Promise((resolve) => {
        const finalizeLanding = () => {
          if (sim.pruneTownDanglingSpikes) sim.pruneTownDanglingSpikes(480, 6);
          sim._fastOneShot = false;
          if (sim.tech) sim.tech.unlockForMilestone(targetEraId, sim);
          if (sim.economy && sim.economy.bootstrapForFastJump) sim.economy.bootstrapForFastJump(sim);
          if (sim.timeline && sim.timeline.observe) sim.timeline.observe(sim);
          setProgress(92, '正在落地 DCEL 城市功能区划...');
          setTimeout(() => {
            if (sim.zoningMap && sim.zoningMap.updateFromSim) sim.zoningMap.updateFromSim(sim, true);
            setProgress(95, '正在落地资源小镇、粮仓工坊与手搓物流车队...');
            setTimeout(() => {
              if (sim.playerFactory && sim.playerFactory.syncFromSim) {
                sim.playerFactory.syncFromSim(sim);
                for (let k = 0; k < 10; k++) sim.playerFactory.stepLogistics(sim, 0.2, false);
              }
              setProgress(98, '正在构建路网拓扑并落地人口与车辆...');
              setTimeout(() => {
                const tl = sim.traffic || sim.trafficLab;
                if (tl) {
                  // 若精准跳转至 T06，保留中世纪旧路处于待沥青升级态（待解锁 e3_asphalt 后真施工翻修）
                  if (targetEraId === 'T06' && sim.medievalRoadsArchive && sim.medievalRoadsArchive.length) {
                    for (const r of sim.medievalRoadsArchive) {
                      if (r && r.asphaltUpgraded && !r.preservedHistoric) {
                        r.upgraded = false;
                        r.asphaltUpgraded.fill(0);
                      }
                    }
                  }
                  if (sim.playerFactory) sim.playerFactory._connectedCacheTick = -1;
                  for (let f = 0; f < 240; f++) {
                    if (tl.step) tl.step(sim, 0.10, 1);
                    if (!tl._shadow && tl.citizens && tl.citizens.length > 0 && tl.tripAgents && tl.tripAgents.length > 0 && f >= 18) break;
                  }
                  if (tl._syncContinuousTripAgents && tl.tripRoutes && tl.tripRoutes.length) {
                    try {
                      tl._syncContinuousTripAgents(tl.tripRoutes, !!(tl.stats && tl.stats.hasHighways), !!sim.isMedieval, sim);
                    } catch (e) { /* 暖启动兜底失败不阻断落地 */ }
                  }
                  sim._trafficWarmTimedOut = !(tl.tripAgents && tl.tripAgents.length > 0);
                }
                if (cityStatsPanel) cityStatsPanel.sample(sim, true);
                updateHUD(true);
                renderer.render();
                const pop = (tl && tl.stats) ? tl.stats.population : 0;
                const built = (sim.stats && sim.stats.builtSegs) || 0;
                const techCnt = sim.tech ? sim.tech.unlocked.size : 0;
                setProgress(100, `推演完成！已落地 ${sim.timeline.current.id} · 科技 ${techCnt} 项 · 已建道路 ${built} 段 · 人口 ${pop} 人`);
                setTimeout(() => {
                  if (modal) modal.style.display = 'none';
                  eraJumping = false;
                  paused = false;
                  if (btnPause) { btnPause.textContent = '⏸ 暂停'; btnPause.classList.remove('active'); }
                  showToast(`✅ 已跳转并落地至 ${sim.timeline.current.id}（科技 ${techCnt}项 · 道路 ${built}段 · 人口 ${pop}人）`);
                  resolve(true);
                }, 160);
              }, 20);
            }, 20);
          }, 20);
        };

        const runSlice = () => {
          const sliceSize = 3;
          for (let k = 0; k < sliceSize; k++) {
            if (qIdx >= milestoneQueue.length) break;
            const curM = milestoneQueue[qIdx];
            if (!curM.unlocked) {
              curM.unlocked = true;
              if (sim.tech) sim.tech.unlockForMilestone(curM.id, sim);
              if (sim.economy && sim.economy.bootstrapForFastJump) sim.economy.bootstrapForFastJump(sim);
            }
            sim.stepMonth();
            if (cityStatsPanel) cityStatsPanel.sample(sim, true);
            stepCount++;
            curM.monthsLeft--;
            if (curM.monthsLeft <= 0) qIdx++;
          }
          const curId = (sim.timeline.current && sim.timeline.current.id) || 'T01';
          const pct = Math.min(90, Math.max(5, Math.round((stepCount / Math.max(1, totalPlannedMonths)) * 90)));
          const built = (sim.stats && sim.stats.builtSegs) || 0;
          const techCnt = sim.tech ? sim.tech.unlocked.size : 0;
          setProgress(pct, `观测阶段 ${curId} · 科技 ${techCnt}项 · 第${sim.day || 1}天 ${String(sim.hour || 0).padStart(2, '0')}:${String(sim.minute10 || 0).padStart(2, '0')} · 已建道路 ${built} 段`);

          if (qIdx >= milestoneQueue.length) {
            finalizeLanding();
          } else {
            setTimeout(runSlice, 12);
          }
        };
        setTimeout(runSlice, 20);
      });
    }

    const btnJumpEraEl = document.getElementById('btnJumpEra');
    const selJumpEraEl = document.getElementById('selJumpEra');
    if (btnJumpEraEl) {
      btnJumpEraEl.addEventListener('click', () => {
        const targetId = selJumpEraEl ? selJumpEraEl.value : 'T06';
        runFastForwardToEra(targetId);
      });
    }
    if (window.__roadLab) { window.__roadLab.jumpToEra = runFastForwardToEra; window.__roadLab.updateHUD = updateHUD; }

    const btnTechEco = document.getElementById('btnTechEconomy');
    const tePanel = document.getElementById('techEconomyPanel');
    const btnCloseTe = document.getElementById('btnCloseTechEconomy');
    const btnAutoRes = document.getElementById('btnAutoResearch');
    const teBodyEl = document.getElementById('teBody');
    const toggleTe = (forceState) => {
      if (!tePanel) return;
      const open = forceState !== undefined ? forceState : !tePanel.classList.contains('open');
      tePanel.classList.toggle('open', open);
      if (btnTechEco) btnTechEco.classList.toggle('active', open);
      if (open) renderTechEconomyPanel(true);
    };
    if (btnTechEco) btnTechEco.addEventListener('click', () => toggleTe());
    const btnQuickTechTree = document.getElementById('btnQuickTechTree');
    if (btnQuickTechTree) btnQuickTechTree.addEventListener('click', () => toggleTe());
    // v10.3.0 蓝图算法 Debug 视图（灰色=未规划潜路，蓝色=已规划蓝图，直接透视算法全量生成情况）
    const btnDiagLogger = document.getElementById('btnDiagLogger');
    if (btnDiagLogger) {
      btnDiagLogger.addEventListener('click', () => {
        if (!sim.diagLogger) return;
        const on = sim.diagLogger.setEnabled(!sim.diagLogger.enabled);
        btnDiagLogger.classList.toggle('active', on);
        btnDiagLogger.textContent = on ? '📋 诊断日志: 开' : '📋 诊断日志: 关';
        if (on) sim.diagLogger.audit(sim, 'manual-enable');
        showToast(on ? '📋 诊断日志已开启（控制台 window.__roadLab.sim.diagLogger.exportJSON() 可导出）' : '📋 诊断日志已关闭（零性能开销）');
      });
    }
    const btnBpDbg = document.getElementById('btnBlueprintDebug');
    const btnQuickBpDbg = document.getElementById('btnQuickBpDebug');
    const bpDbgLegend = document.getElementById('bpDebugLegend');
    const btnCloseBpDbg = document.getElementById('btnCloseBpDebug');
    let _lastBpDbgDrawAt = 0;
    function updateBpDebugLegend(force = false) {
      if (!renderer.blueprintDebugMode || !bpDbgLegend) return;
      const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      // [OPEN-15] 限流至 <= 4 Hz 且使用 O(activePlanned) 统计，杜绝 60Hz 扫 4 万段与重绘趋势画布！
      if (!force && now - _lastBpDbgDrawAt < 250) return;
      _lastBpDbgDrawAt = now;
      const glob = sim.getGlobalBuiltRatio ? sim.getGlobalBuiltRatio() : { builtPlan: 0, blue: 0, purple: 0 };
      const rel = glob.blue || 0;
      const unrel = glob.purple || 0;
      const built = glob.builtPlan || 0;
      const elR = document.getElementById('dbgBpReleased');
      const elU = document.getElementById('dbgBpUnrel');
      const elM = document.getElementById('dbgBpMeta');
      if (elR) elR.textContent = String(rel);
      if (elU) elU.textContent = String(unrel);
      if (elM) {
        const eraId = (sim.timeline && sim.timeline.current) ? sim.timeline.current.id : 'T01';
        const stall = (sim.scheduler && sim.scheduler._stallMonths) || 0;
        elM.textContent = `时代 ${eraId} · 已建 ${built} · 波前 ${(sim.builtR || 0).toFixed(2)}/${(sim.horizonR || 0).toFixed(2)} · 停滞 ${stall}月`;
      }
      // v10.9.0 绘制已建(绿) / 蓝色待建蓝图(蓝) / 紫色未规划潜路(紫) 趋势统计折线图
      const cv = document.getElementById('bpTrendChart');
      const hist = (sim && sim._bpTrendHistory) ? sim._bpTrendHistory : [];
      if (cv && cv.getContext) {
        const c2 = cv.getContext('2d');
        const cw = cv.width, ch = cv.height;
        c2.clearRect(0, 0, cw, ch);
        c2.fillStyle = 'rgba(2,6,23,0.85)';
        c2.fillRect(0, 0, cw, ch);
        const padL = 6, padR = 6, padT = 14, padB = 12;
        const pw = cw - padL - padR, ph = ch - padT - padB;
        let maxV = 100;
        for (let i = 0; i < hist.length; i++) {
          if (hist[i].built > maxV) maxV = hist[i].built;
          if (hist[i].purple > maxV) maxV = hist[i].purple;
          if (hist[i].blue > maxV) maxV = hist[i].blue;
        }
        // Grid lines
        c2.strokeStyle = 'rgba(148,163,184,0.16)';
        c2.lineWidth = 1;
        for (let g = 0; g <= 2; g++) {
          const gy = padT + (ph * g) / 2;
          c2.beginPath(); c2.moveTo(padL, gy); c2.lineTo(cw - padR, gy); c2.stroke();
        }
        const drawLine = (key, color) => {
          if (hist.length < 2) return;
          c2.beginPath();
          for (let i = 0; i < hist.length; i++) {
            const x = padL + (pw * i) / (hist.length - 1);
            const y = padT + ph - (ph * (hist[i][key] || 0)) / maxV;
            if (i === 0) c2.moveTo(x, y); else c2.lineTo(x, y);
          }
          c2.strokeStyle = color;
          c2.lineWidth = 1.6;
          c2.stroke();
        };
        drawLine('purple', '#c084fc');
        drawLine('built', '#34d399');
        drawLine('blue', '#38bdf8');
        c2.font = '9.5px sans-serif';
        c2.fillStyle = '#34d399'; c2.fillText('●已建', 6, 10);
        c2.fillStyle = '#38bdf8'; c2.fillText('●蓝图', 46, 10);
        c2.fillStyle = '#c084fc'; c2.fillText('●紫图', 86, 10);
        c2.fillStyle = '#94a3b8'; c2.fillText(`峰值:${maxV}`, cw - 66, 10);
        c2.fillText(`${sim.day || 1}天${String(sim.hour || 0).padStart(2, '0')}时`, cw - 56, ch - 2);
      }
    }
    function toggleBpDebug(forceState) {
      renderer.blueprintDebugMode = forceState !== undefined ? Boolean(forceState) : !renderer.blueprintDebugMode;
      if (renderer.blueprintDebugMode) renderer.showBlueprint = true;
      if (btnBpDbg) btnBpDbg.classList.toggle('active', renderer.blueprintDebugMode);
      if (btnQuickBpDbg) btnQuickBpDbg.style.borderColor = renderer.blueprintDebugMode ? '#38bdf8' : '#94a3b8';
      if (bpDbgLegend) bpDbgLegend.style.display = renderer.blueprintDebugMode ? 'block' : 'none';
      updateBpDebugLegend(true);
      renderer.render();
      showToast(renderer.blueprintDebugMode ? '🔬 已开启【蓝图算法Debug视图】：紫=未规划潜路，蓝=已规划蓝图' : '已关闭蓝图Debug视图');
    }
    if (btnBpDbg) btnBpDbg.addEventListener('click', () => toggleBpDebug());
    if (btnQuickBpDbg) btnQuickBpDbg.addEventListener('click', () => toggleBpDebug());
    if (btnCloseBpDbg) btnCloseBpDbg.addEventListener('click', () => toggleBpDebug(false));
    const btnBpFocus = document.getElementById('btnBlueprintFocus');
    function toggleBpFocus(forceState) {
      renderer.blueprintFocusMode = forceState !== undefined ? Boolean(forceState) : !renderer.blueprintFocusMode;
      if (renderer.blueprintFocusMode) renderer.showBlueprint = true;
      if (btnBpFocus) btnBpFocus.classList.toggle('active', renderer.blueprintFocusMode);
      renderer.render();
      showToast(renderer.blueprintFocusMode ? '🔍 已开启【去饱和蓝图聚焦视图】：灰阶底图，高亮蓝图与紫图' : '已关闭蓝图聚焦视图');
    }
    if (btnBpFocus) btnBpFocus.addEventListener('click', () => toggleBpFocus());

    // v10.1.2 全UI面板独立收起/展开 + 一键隐藏全部UI纯净视野
    const btnZenUI = document.getElementById('btnZenUI');
    if (btnZenUI) {
      btnZenUI.addEventListener('click', () => {
        const hidden = document.body.classList.toggle('zen-ui-hidden');
        btnZenUI.classList.toggle('active', hidden);
        btnZenUI.textContent = hidden ? '👁 显示UI' : '👁 隐藏UI';
      });
    }
    const btnCollapseMainPanel = document.getElementById('btnCollapseMainPanel');
    const mainHudEl = document.querySelector('.panel');
    if (btnCollapseMainPanel && mainHudEl) {
      btnCollapseMainPanel.addEventListener('click', () => {
        const col = mainHudEl.classList.toggle('ui-collapsed');
        btnCollapseMainPanel.textContent = col ? '▸ 展开' : '▾ 收起';
      });
    }
    const btnCollapseDock = document.getElementById('btnCollapseDock');
    const mainDockEl = document.getElementById('mainDock');
    if (btnCollapseDock && mainDockEl) {
      btnCollapseDock.addEventListener('click', () => {
        const col = mainDockEl.classList.toggle('ui-collapsed');
        btnCollapseDock.textContent = col ? '🔼 展开工具栏' : '🔽 收起工具栏';
      });
    }
    const btnCollapseTrafficBar = document.getElementById('btnCollapseTrafficBar');
    const trafficTxtEl = document.getElementById('trafficStatusTxt');
    if (btnCollapseTrafficBar && trafficTxtEl) {
      let tbCol = false;
      btnCollapseTrafficBar.addEventListener('click', () => {
        tbCol = !tbCol;
        trafficTxtEl.style.display = tbCol ? 'none' : '';
        btnCollapseTrafficBar.textContent = tbCol ? '🚦 展开' : '▾';
      });
    }
    const btnCollapseTechStrip = document.getElementById('btnCollapseTechStrip');
    const activeTechStripListEl = document.getElementById('activeTechStripList');
    if (btnCollapseTechStrip && activeTechStripListEl) {
      let tsCol = false;
      btnCollapseTechStrip.addEventListener('click', () => {
        tsCol = !tsCol;
        activeTechStripListEl.style.display = tsCol ? 'none' : 'inline-flex';
        btnCollapseTechStrip.textContent = tsCol ? '▸' : '▾';
      });
    }

    const teBodyFilterEl = document.getElementById('teBody');
    if (teBodyFilterEl) {
      teBodyFilterEl.addEventListener('click', (ev) => {
        const fBtn = ev.target.closest('[data-techfilter]');
        if (fBtn) {
          _teTechFilter = fBtn.getAttribute('data-techfilter') || 'all';
          renderTechEconomyPanel(true);
          return;
        }
        const iBtn = ev.target.closest('[data-techinstant]');
        if (iBtn && sim && sim.tech) {
          ev.stopPropagation();
          const tid = iBtn.getAttribute('data-techinstant');
          sim.tech.unlockWithPrereqs(tid, sim);
          renderActiveTechStrip();
          renderTechEconomyPanel(true);
          updateHUD(true);
          showToast(`⚡ 已立即点亮科技：${tid}`);
        }
      });
    }
    if (btnCloseTe) btnCloseTe.addEventListener('click', () => toggleTe(false));
    if (btnAutoRes) {
      btnAutoRes.addEventListener('click', () => {
        if (!sim.tech) return;
        sim.tech.setAutoResearch(!sim.tech.autoResearch);
        renderTechEconomyPanel(true);
        showToast(sim.tech.autoResearch ? '🤖 已开启科技自动研发（按拓荒顺序推进）' : '🖐 已切为手动点选科研（点击科技卡片自由选择研发）');
      });
    }
    document.querySelectorAll('[data-tetab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        _teActiveTab = btn.dataset.tetab || 'tech';
        document.querySelectorAll('[data-tetab]').forEach((b) => b.classList.toggle('active', b === btn));
        renderTechEconomyPanel(true);
      });
    });
    if (teBodyEl) {
      teBodyEl.addEventListener('click', (ev) => {
        const card = ev.target && ev.target.closest ? ev.target.closest('[data-techid]') : null;
        if (!card || !sim.tech) return;
        const tid = card.dataset.techid;
        if (!tid) return;
        if (sim.tech.selectResearch(tid)) {
          const nd = sim.tech.nodeMap.get(tid);
          showToast(`🔬 已选定研发：${nd ? nd.title : tid}`);
          updateHUD(true);
        }
      });
    }

    const btnTimeline = document.getElementById('btnTimeline');
    const tlPanel = document.getElementById('timelinePanel');
    const btnCloseTl = document.getElementById('btnCloseTimeline');
    const toggleTl = (forceState) => {
      if (!tlPanel) return;
      const open = forceState !== undefined ? forceState : !tlPanel.classList.contains('open');
      tlPanel.classList.toggle('open', open);
      if (btnTimeline) btnTimeline.classList.toggle('active', open);
      if (open) renderTimelinePanel();
    };
    if (btnTimeline) btnTimeline.addEventListener('click', () => toggleTl());
    if (btnCloseTl) btnCloseTl.addEventListener('click', () => toggleTl(false));

    const btnHwFocus = document.getElementById('btnHwFocus');
    const hwLegend = document.getElementById('hwLegend');
    if (btnHwFocus) {
      btnHwFocus.addEventListener('click', () => {
        renderer.highwayFocusMode = !renderer.highwayFocusMode;
        btnHwFocus.classList.toggle('active', renderer.highwayFocusMode);
        if (hwLegend) hwLegend.classList.toggle('open', renderer.highwayFocusMode);
        showToast(renderer.highwayFocusMode ? '已开启【高速专项透视】：聚焦高速线形、JCT立交与IC上下口' : '已恢复全路网视图');
        renderer.render();
      });
    }

    // 参数面板展开/折叠 & 实时调参
    const btnPanel = document.getElementById('btnTogglePanel');
    const panel = document.getElementById('paramPanel');
    btnPanel.addEventListener('click', () => {
      const open = panel.classList.toggle('open');
      btnPanel.textContent = open ? '收起参数' : '展开参数';
    });

    let rebuildTimer = null;
    const scheduleRebuild = (reSetupPreset = false) => {
      clearTimeout(rebuildTimer);
      rebuildTimer = setTimeout(() => {
        if (hwLab.active) {
          hwLab.runFullHighwayNetwork();
          updateHUD(); renderer.render();
          return;
        }
        if (reSetupPreset) {
          applyPreset(currentPreset);
        } else {
          sim.rebuildFromTensorField(roadParams);
          if (cityStatsPanel) cityStatsPanel.reset();
          updateHUD(); renderer.render();
        }
      }, 90);
    };
    const bindSlider = (id, valId, fmt, onChange, reSetup = false) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const v = Number(el.value);
        document.getElementById(valId).textContent = fmt(v);
        onChange(v);
        scheduleRebuild(reSetup);
      });
    };
    bindSlider('rngMajor', 'valMajor', (v) => `${v}m`, (v) => { roadParams.majorSep = v; });
    bindSlider('rngArt', 'valArt', (v) => `${v}m`, (v) => { roadParams.arterialSep = v; });
    bindSlider('rngMinor', 'valMinor', (v) => `${v}m`, (v) => { roadParams.minorSep = v; });
    bindSlider('rngNoise', 'valNoise', (v) => `${v}%`, (v) => { field.noiseAmount = v / 100; });
    bindSlider('rngHwPull', 'valHwPull', (v) => `${v}%`, (v) => { field.highwayPull = v / 100; });

    bindSlider('rngMainRad', 'valMainRad', (v) => `${(v / 100).toFixed(2)}x`, (v) => { field.morphParams.mainRadiusScale = v / 100; });
    bindSlider('rngMainFall', 'valMainFall', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.mainFalloff = v / 100; });
    bindSlider('rngSatRad', 'valSatRad', (v) => `${(v / 100).toFixed(2)}x`, (v) => { field.morphParams.satRadiusScale = v / 100; });
    bindSlider('rngSatFall', 'valSatFall', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.satFalloff = v / 100; });
    bindSlider('rngResCount', 'valResCount', (v) => v >= 3 ? `${v}个` : '自动', (v) => { field.morphParams.resourceCountOverride = v >= 3 ? v : 0; }, true);
    bindSlider('rngSubMax', 'valSubMax', (v) => `${v}个`, (v) => { field.morphParams.subcenterMax = v; });

    bindSlider('rngFunnelStr', 'valFunnelStr', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.funnelStrength = v / 100; });
    bindSlider('rngFunnelNear', 'valFunnelNear', (v) => `${v}m`, (v) => { field.morphParams.funnelNearW = v; });
    bindSlider('rngFunnelFar', 'valFunnelFar', (v) => `${v}m`, (v) => { field.morphParams.funnelFarW = v; });
    bindSlider('rngFunnelBias', 'valFunnelBias', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.funnelDirBias = v / 100; });
    bindSlider('rngBarrenPen', 'valBarrenPen', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.barrenPenalty = v / 100; });

    bindSlider('rngMajMinD', 'valMajMinD', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.majorMinD = v / 100; });
    bindSlider('rngArtMinD', 'valArtMinD', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.arterialMinD = v / 100; });
    bindSlider('rngMinMinD', 'valMinMinD', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.minorMinD = v / 100; });
    bindSlider('rngSp3', 'valSp3', (v) => `${(v / 10).toFixed(1)}x`, (v) => { field.morphParams.sparse3xScale = v / 10; });
    bindSlider('rngSp4', 'valSp4', (v) => `${(v / 10).toFixed(1)}x`, (v) => { field.morphParams.sparse4xScale = v / 10; });
    bindSlider('rngLagArt', 'valLagArt', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.tierLagArt = v / 100; });
    bindSlider('rngLagMin', 'valLagMin', (v) => `${(v / 100).toFixed(2)}`, (v) => { field.morphParams.tierLagMinor = v / 100; });

    const hp = field.highwayNet.hwParams;
    bindSlider('rngHwDemo', 'valHwDemo', (v) => `${(v / 10).toFixed(1)}`, (v) => { hp.coreDemolitionCost = v / 10; });
    bindSlider('rngHwReuse', 'valHwReuse', (v) => `${(v / 100).toFixed(2)}`, (v) => { hp.corridorReuseDiscount = v / 100; });
    bindSlider('rngHwMax', 'valHwMax', (v) => `${v}条`, (v) => { hp.maxCorridors = v; });
    bindSlider('rngHwBypass', 'valHwBypass', (v) => `${(v / 100).toFixed(2)}`, (v) => { hp.bypassReliefWeight = v / 100; });
    bindSlider('rngHwIcSp', 'valHwIcSp', (v) => `${v}m`, (v) => { hp.icMinSpacing = v; });
    bindSlider('rngHwTurnR', 'valHwTurnR', (v) => `${v}m`, (v) => { hp.turnRadiusSmooth = v; });
    bindSlider('rngHwViad', 'valHwViad', (v) => `${(v / 100).toFixed(2)}`, (v) => { hp.viaductDensityTh = v / 100; });
    bindSlider('rngHwTun', 'valHwTun', (v) => `${(v / 100).toFixed(2)}`, (v) => { hp.tunnelDensityTh = v / 100; });
    bindSlider('rngHwDetour', 'valHwDetour', (v) => `${(v / 10).toFixed(1)}x`, (v) => { hp.ringDetourThreshold = v / 10; });
    if (!field.eraParams) field.eraParams = { eraTransitionMonth: 30, historicPreserveRatio: 0.65, wallRetention: 0.55, coreUpgradeRate: 1.0 };
    bindSlider('rngEraTrans', 'valEraTrans', (v) => `第${v}月`, (v) => { field.eraParams.eraTransitionMonth = v; });
    bindSlider('rngEraPres', 'valEraPres', (v) => `${v}%`, (v) => { field.eraParams.historicPreserveRatio = v / 100; });
    bindSlider('rngEraWall', 'valEraWall', (v) => `${v}%`, (v) => { field.eraParams.wallRetention = v / 100; });
    bindSlider('rngEraRate', 'valEraRate', (v) => `${(v / 10).toFixed(1)}x`, (v) => { field.eraParams.coreUpgradeRate = v / 10; });
    const selOuter = document.getElementById('selOuterMode');
    if (selOuter) {
      selOuter.addEventListener('change', () => {
        field.eraParams.outerSuburbMode = selOuter.value;
        scheduleRebuild(false);
      });
    }

    document.getElementById('btnResetParams').addEventListener('click', () => {
      Object.assign(field.morphParams, DEFAULT_MORPH);
      Object.assign(field.highwayNet.hwParams, window.HighwayNetwork.DEFAULT_PARAMS);
      applyPreset(currentPreset);
      showToast('已恢复全部默认形态、稀疏与高速立交参数');
    });

    document.getElementById('btnCopyParams').addEventListener('click', () => {
      const payload = JSON.stringify({
        preset: currentPreset, seed: field.seed, roadParams,
        noiseAmount: field.noiseAmount, highwayPull: field.highwayPull,
        morphParams: field.morphParams, hwParams: field.highwayNet.hwParams,
      }, null, 2);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(payload).then(() => showToast('已复制全部参数 JSON，可直接粘贴发给我')).catch(() => showToast('参数已输出到控制台'));
      } else {
        showToast('参数已准备，可点「导出 JSON」保存');
      }
    });

    document.getElementById('btnTheme').addEventListener('click', (ev) => {
      renderer.styleKey = renderer.styleKey === 'isometric' ? 'blueprint' : 'isometric';
      ev.target.textContent = renderer.styleKey === 'isometric' ? '🌙 深蓝工程风' : '🌿 草地俯视风';
      renderer.render();
    });

    document.getElementById('btnOneShot').addEventListener('click', () => {
      if (hwLab.active) {
        hwLab.runFullHighwayNetwork();
        updateHUD(); renderer.render();
        showToast('已一键推演完整高速连通网');
        return;
      }
      sim.runOneShotFullMap();
      paused = true;
      btnPause.textContent = '▶ 继续';
      btnPause.classList.add('active');
      updateHUD(); renderer.render();
      showToast('已快速推演完成完整路网骨架');
    });

    const doRandomize = () => {
      field.seed = Math.floor(Math.random() * 90000) + 1000;
      applyPreset(currentPreset);
      if (hwLab.active) {
        showToast(`已刷新高速路实验室随机场景 #${field.seed}`);
      } else {
        showToast(`已刷新随机城市 #${field.seed}（${field.resourceCount}个资源点 · ${field.archetypeName}）`);
      }
    };
    document.getElementById('btnSeed').addEventListener('click', doRandomize);
    const btnRandDock = document.getElementById('btnRandomizeDock');
    if (btnRandDock) btnRandDock.addEventListener('click', doRandomize);

    // 高速路实验室专用工具栏绑定
    const btnHwLabStep = document.getElementById('btnHwLabStep');
    if (btnHwLabStep) btnHwLabStep.addEventListener('click', () => {
      const ok = hwLab.stepPlanOne();
      updateHUD(); renderer.render();
      showToast(ok ? '已规划 1 条新高速蓝图（青蓝虚线），点击【落地施工】锁定' : '当前拓扑全部高速走廊已规划完毕');
    });
    const btnHwLabCommit = document.getElementById('btnHwLabCommit');
    if (btnHwLabCommit) btnHwLabCommit.addEventListener('click', () => {
      const ok = hwLab.commitBlueprints();
      updateHUD(); renderer.render();
      showToast(ok ? '高速蓝图已落地施工并永久锁定' : '当前无待落地蓝图，请先点【规划1条蓝图】');
    });
    const btnHwLabFull = document.getElementById('btnHwLabFull');
    if (btnHwLabFull) btnHwLabFull.addEventListener('click', () => {
      hwLab.runFullHighwayNetwork();
      updateHUD(); renderer.render();
      showToast('已一键推演完整高速连通网');
    });
    const btnHwLabHeat = document.getElementById('btnHwLabHeat');
    if (btnHwLabHeat) btnHwLabHeat.addEventListener('click', () => {
      hwLab.showCostHeatmap = !hwLab.showCostHeatmap;
      btnHwLabHeat.classList.toggle('active', hwLab.showCostHeatmap);
      renderer.render();
      showToast(hwLab.showCostHeatmap ? '已开启 2D 拆迁代价场热力透视（红=古城禁穿 / 橙=高密拆迁 / 绿=共线复用）' : '已关闭代价热力图');
    });
    const btnHwLabClear = document.getElementById('btnHwLabClear');
    if (btnHwLabClear) btnHwLabClear.addEventListener('click', () => {
      hwLab.clearHighways();
      updateHUD(); renderer.render();
      showToast('已清空高速网，可点【规划1条蓝图】单步观察');
    });

    document.getElementById('btnExport').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(sim.exportRoadJSON(), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `tensor_roads_${currentPreset}_v7.json`;
      a.click();
    });
    const btnZoneView = document.getElementById('btnZoneView');
    if (btnZoneView) {
      btnZoneView.addEventListener('click', () => {
        renderer.showZoneView = !renderer.showZoneView;
        btnZoneView.classList.toggle('active', renderer.showZoneView);
        renderer.render();
        showToast(renderer.showZoneView ? '🗺 已开启【区域视图】（蓝=主城区 / 金=一级中心 / 青=二级郊区及归属线）' : '已关闭【区域视图】');
      });
    }
    const btnRefreshGreen = document.getElementById('btnRefreshGreen');
    if (btnRefreshGreen) {
      btnRefreshGreen.addEventListener('click', () => {
        if (!field.terrain) return;
        field.terrain.urbanGreenEnabled = true;
        field.terrain.urbanGreenSeedOffset = (field.terrain.urbanGreenSeedOffset || 0) + 1;
        const bt = document.getElementById('btnToggleGreen');
        if (bt) { bt.classList.add('active'); bt.textContent = '🌿 绿化:开'; }
        applyPreset(currentPreset);
        const cnt = field.terrain.features.filter((f) => f.urbanGreen).length;
        showToast(`🌳 已随机刷新 ${cnt} 处城市沼泽/小湖/小山（随城市包围自动升级为公园！）`);
      });
    }
    const btnToggleGreen = document.getElementById('btnToggleGreen');
    if (btnToggleGreen) {
      btnToggleGreen.addEventListener('click', () => {
        if (!field.terrain) return;
        field.terrain.urbanGreenEnabled = !field.terrain.urbanGreenEnabled;
        btnToggleGreen.classList.toggle('active', field.terrain.urbanGreenEnabled);
        btnToggleGreen.textContent = field.terrain.urbanGreenEnabled ? '🌿 绿化:开' : '🌿 绿化:关';
        applyPreset(currentPreset);
        showToast(field.terrain.urbanGreenEnabled ? '🌿 已开启城市绿化微地形与公园演进' : '已关闭城市绿化微地形（纯原版地形）');
      });
    }
    document.querySelectorAll('[data-randkey]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const key = chk.getAttribute('data-randkey');
        if (field.randConfig && key) {
          field.randConfig[key] = chk.checked;
          const lbl = chk.nextElementSibling;
          if (lbl) lbl.textContent = chk.checked ? '开' : '关';
          showToast(`🎲 已${chk.checked ? '开启' : '关闭'}该随机项，点击「↺ 重演」立即生效`);
        }
      });
    });
    const setAllRand = (val) => {
      document.querySelectorAll('[data-randkey]').forEach((chk) => {
        chk.checked = val;
        const key = chk.getAttribute('data-randkey');
        if (field.randConfig && key) field.randConfig[key] = val;
        const lbl = chk.nextElementSibling;
        if (lbl) lbl.textContent = val ? '开' : '关';
      });
      showToast(val ? '🎲 已全开 8 项随机演化（点击「↺ 重演」体验一图千城）' : '已全关随机项（恢复 100% 确定性复现）');
    };
    const btnRandAllOn = document.getElementById('btnRandAllOn');
    if (btnRandAllOn) btnRandAllOn.addEventListener('click', () => setAllRand(true));
    const btnRandAllOff = document.getElementById('btnRandAllOff');
    if (btnRandAllOff) btnRandAllOff.addEventListener('click', () => setAllRand(false));
    const btnEraTerrain = document.getElementById('btnEraTerrain');
    if (btnEraTerrain) {
      btnEraTerrain.addEventListener('click', () => {
        const etb = document.getElementById('eraTerrainBar');
        const next = !(etb && etb.classList.contains('open'));
        setActiveOverlayBar(next ? 'eraTerrainBar' : null);
        btnEraTerrain.classList.toggle('active', next);
      });
    }
    const btnPickStart = document.getElementById('btnPickStart');
    if (btnPickStart) {
      btnPickStart.addEventListener('click', () => {
        const next = !pickStartMode.active;
        setActiveOverlayBar(next ? 'pickStartBar' : null);
        pickStartMode.active = next;
        btnPickStart.classList.toggle('active', next);
        if (next) showToast('📍 请在地图上点击任意绿色可建平地作为主城开局点');
      });
    }
    const btnPickStartReset = document.getElementById('btnPickStartReset');
    if (btnPickStartReset) {
      btnPickStartReset.addEventListener('click', () => {
        field.customStartSpot = null;
        setActiveOverlayBar(null);
        applyPreset(currentPreset);
        showToast('↺ 已恢复默认推荐开局点');
      });
    }
    const btnPickStartDone = document.getElementById('btnPickStartDone');
    if (btnPickStartDone) {
      btnPickStartDone.addEventListener('click', () => setActiveOverlayBar(null));
    }
    document.querySelectorAll('[data-eraterrain]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-eraterrain') || 'flat';
        field.eraTerrainMode = mode;
        document.querySelectorAll('[data-eraterrain]').forEach((b) => b.classList.toggle('active', b === btn));
        if (currentPreset === 'era_evolution') applyPreset('era_evolution');
      });
    });

    // === 街道分类与一二三级道路疏密实验室交互绑定 ===
    const btnMaritimeToggle = document.getElementById('btnMaritimeToggle');
  if (btnMaritimeToggle) {
    btnMaritimeToggle.addEventListener('click', () => {
      if (!sim.maritimeNet) return;
      sim.maritimeNet.showMaritime = !sim.maritimeNet.showMaritime;
      btnMaritimeToggle.classList.toggle('active', sim.maritimeNet.showMaritime);
      renderer.render();
    });
  }
  const btnWarfareToggle = document.getElementById('btnWarfareToggle');


  const btnZoningMap = document.getElementById('btnZoningMap');
  if (btnZoningMap) {
    btnZoningMap.addEventListener('click', () => {
      renderer.showZoningMap = !renderer.showZoningMap;
      btnZoningMap.classList.toggle('active', renderer.showZoningMap);
      if (renderer.showZoningMap && sim.zoningMap && sim.zoningMap.updateFromSim) {
        sim.zoningMap.updateFromSim(sim, true);
        if (sim.traffic) sim.traffic.markDirty();
      }
      renderer.render();
    });
  }

  const btnTrafficToggle = document.getElementById('btnTrafficToggle');

  const btnTrafficBlueprint = document.getElementById('btnTrafficBlueprint');
  if (btnTrafficBlueprint) {
    btnTrafficBlueprint.addEventListener('click', () => {
      renderer.trafficBlueprintMode = !renderer.trafficBlueprintMode;
      btnTrafficBlueprint.classList.toggle('active', renderer.trafficBlueprintMode);
      if (renderer.trafficBlueprintMode && sim.traffic && !sim.traffic.enabled) {
        sim.traffic.enabled = true;
        if (btnTrafficToggle) btnTrafficToggle.classList.add('active');
        sim.traffic.markDirty();
      }
      showToast(renderer.trafficBlueprintMode ? '🛣 已切换【交通道路视图】：高对比度预览五类车流、铁海干线与拥堵热力' : '已恢复常规地形底图');
      refreshTrafficTxt();
      renderer.render();
    });
  }

  const btnCongestionMap = document.getElementById('btnCongestionMap');
  const trafficBar = document.getElementById('trafficMiniBar');
  const trafficTxt = document.getElementById('trafficStatusTxt');
  let _logicalCache = null, _logicalCacheTs = 0;
  function refreshTrafficTxt() {
    if (!trafficTxt || !sim.traffic) return;
    if (!sim.traffic.enabled) { if (trafficBar) trafficBar.style.display = 'none'; return; }
    if (trafficBar) trafficBar.style.display = 'flex';
    const st = sim.traffic.stats || {};
    const truckName = st.isMedieval ? '马车' : '工业车';
    const rosterPop = st.rosterCount || st.population || 0;
    const onRoadTot = (st.onRoadCount !== undefined) ? st.onRoadCount : ((st.activePeds||0)+(st.activeCars||0)+(st.activeTrucks||0));
    // P1-2：逻辑统计与渲染抽稀分离（LOD1 不画行人也不会把真实在途人数显示成 0）。
    const now = performance.now();
    if (!_logicalCache || now - _logicalCacheTs > 500) {
      let lp = 0, lc = 0, lt = 0;
      const ags = sim.traffic.tripAgents || [];
      for (let i = 0; i < ags.length; i++) {
        const a = ags[i];
        if (!a || (a.state !== 'going' && a.state !== 'returning')) continue;
        if (a.mode === 'ped') lp++;
        else if (a.mode === 'car') lc++;
        else lt++;
      }
      _logicalCache = { lp, lc, lt };
      const pf = sim.playerFactory;
      const eco = sim.economy;
      const modeLbl = (pf && pf.getTransportModeInfo) ? pf.getTransportModeInfo(sim).label : '徒步搬运工';
      const capStr = eco ? ` · 🌾供粮上限 ${Math.round(eco.foodCapPop || 0).toLocaleString()}` : '';
      const flStr = eco ? ` · 🐎马车${Math.floor(eco.craftedFleet.horse_cart || 0)} 🚂机车${Math.floor(eco.craftedFleet.locomotive || 0)} 🚢轮船${Math.floor(eco.craftedFleet.ship || 0)} 🚚卡车${Math.floor(eco.craftedFleet.truck || 0)} 🚗私家车${Math.floor(eco.craftedFleet.car || 0)}` : '';
      _logicalCache.pInfo = ` · 🚚${modeLbl}${flStr}${capStr} · 🟧玩家工业区(空地预留)`;
      _logicalCacheTs = now;
    }
    const L = _logicalCache;
    trafficTxt.innerHTML = `<span style="color:#38bdf8;font-weight:700">[${st.lodLabel||"LOD1"}]</span> 👥 ${rosterPop.toLocaleString()}市民(🏠${(st.atHomeCount||0).toLocaleString()}·🏢${(st.atWorkCount||0).toLocaleString()}·🛣在途${onRoadTot}) · <span style="color:#f472b6">●行人${st.activePeds||0}</span> · <span style="color:#22c55e">●小车${st.activeCars||0}</span>${!(sim.tech && sim.tech.hasUnlocked('e3_mine2')) ? '<span style="color:#94a3b8">(待解锁手搓)</span>' : ''} · <span style="color:#f97316">●${truckName}${st.activeTrucks||0}</span> · <span style="color:#f97316">▬火车${st.activeTrains||0}</span> · <span style="color:#facc15">■轮船${st.activeShips||0}</span> · V/C ${st.avgVC||0}<span style="display:block;margin-top:2px;color:#cbd5e1">🧮 总人口 ${(st.population||0).toLocaleString()} · 在途行人 ${L.lp} · 在途小车 ${L.lc} · 在途工业车 ${L.lt} · 在途合计 ${L.lp+L.lc+L.lt}${L.pInfo}</span>`;
  }
  if (btnTrafficToggle) {
    btnTrafficToggle.addEventListener('click', () => {
      if (!sim.traffic) return;
      sim.traffic.enabled = !sim.traffic.enabled;
      btnTrafficToggle.classList.toggle('active', sim.traffic.enabled);
      if (!sim.traffic.enabled) {
        sim.traffic.showCongestionMap = false;
        if (btnCongestionMap) btnCongestionMap.classList.remove('active');
      } else {
        sim.traffic.markDirty();
      }
      refreshTrafficTxt();
      renderer.render();
    });
  }
  if (btnCongestionMap) {
    btnCongestionMap.addEventListener('click', () => {
      if (!sim.traffic) return;
      if (!sim.traffic.enabled) {
        sim.traffic.enabled = true;
        if (btnTrafficToggle) btnTrafficToggle.classList.add('active');
      }
      sim.traffic.showCongestionMap = !sim.traffic.showCongestionMap;
      btnCongestionMap.classList.toggle('active', sim.traffic.showCongestionMap);
      showToast(sim.traffic.showCongestionMap ? '🌡 已开启 BPR 流体拥堵热力图（绿畅通 → 红拥堵）' : '已关闭拥堵热力图');
      renderer.render();
    });
  }

  // v9.44.0 冻结车流按钮 + 天际线风格车辆/行人路线检视卡逻辑
  const btnTrafficFreeze = document.getElementById('btnTrafficFreeze');
  const agInspCard = document.getElementById('agentInspectorCard');
  const agInspTitle = document.getElementById('agInspTitle');
  const agInspState = document.getElementById('agInspState');
  const agInspOrigin = document.getElementById('agInspOrigin');
  const agInspOriginMeta = document.getElementById('agInspOriginMeta');
  const agInspDest = document.getElementById('agInspDest');
  const agInspDestMeta = document.getElementById('agInspDestMeta');
  const agInspDist = document.getElementById('agInspDist');
  const agInspPct = document.getElementById('agInspPct');
  const agInspBar = document.getElementById('agInspBar');
  const agInspTelemetry = document.getElementById('agInspTelemetry');
  const agInspNearbyGroup = document.getElementById('agInspNearbyGroup');
  const agInspNearbyTxt = document.getElementById('agInspNearbyTxt');
  const btnAgPrev = document.getElementById('btnAgPrev');
  const btnAgNext = document.getElementById('btnAgNext');
  const btnAgFollow = document.getElementById('btnAgFollow');
  const btnAgFreeze = document.getElementById('btnAgFreeze');
  const btnAgInspClose = document.getElementById('btnAgInspClose');
  let _lastInspTs = 0;

  function syncFreezeUI() {
    const fz = Boolean(sim.traffic && sim.traffic.frozen);
    if (btnTrafficFreeze) {
      btnTrafficFreeze.classList.toggle('active', fz);
      btnTrafficFreeze.textContent = fz ? '▶ 恢复车流' : '🧊 冻结车流';
    }
    if (btnAgFreeze) {
      btnAgFreeze.classList.toggle('active', fz);
      btnAgFreeze.textContent = fz ? '▶ 恢复' : '🧊 冻车';
    }
  }

  function refreshAgentInspector(force = false) {
    if (!agInspCard || !sim.traffic) return;
    const now = performance.now();
    if (!force && now - _lastInspTs < 140) return;
    _lastInspTs = now;
    const info = sim.traffic.getSelectedAgentInfo();
    if (!info) {
      agInspCard.style.display = 'none';
      return;
    }
    agInspCard.style.display = 'block';
    agInspCard.style.borderColor = info.color;
    if (agInspTitle) {
      agInspTitle.textContent = `${info.modeIcon} ${info.modeLabel} #${info.id}`;
      agInspTitle.style.color = info.color;
    }
    if (agInspState) agInspState.textContent = info.stateLabel;
    if (agInspOrigin) agInspOrigin.textContent = info.originName;
    if (agInspOriginMeta) agInspOriginMeta.textContent = info.originMeta;
    if (agInspDest) agInspDest.textContent = info.destName;
    if (agInspDestMeta) agInspDestMeta.textContent = info.destMeta;
    if (agInspDist) {
      if (info.state === 'at_work' || info.state === 'staying') {
        agInspDist.textContent = `🏢 已进入 ${info.workName} 上班（已释放，待 O(1) 随机抽调下班）`;
      } else if (info.state === 'at_home' || info.state === 'resting') {
        agInspDist.textContent = `🏠 已回到 ${info.homeName} 休息（已释放，待 O(1) 随机抽调通勤）`;
      } else {
        agInspDist.textContent = `剩余 ${info.remainingM.toLocaleString()}m / 总长 ${info.totalM.toLocaleString()}m`;
      }
    }
    if (agInspPct) agInspPct.textContent = `${info.progressPct}%`;
    if (agInspBar) {
      agInspBar.style.width = `${info.progressPct}%`;
      agInspBar.style.background = info.color;
    }
    if (agInspTelemetry) {
      const _spMul = Math.max(1, Number(sim._speedMultiplier || 1));
      const _mps = info.speedMps != null ? info.speedMps : +(info.speedKmh / 3.6).toFixed(2);
      const _grassTag = info.onRoad === false ? '·草地÷2' : '';
      const _effMps = (_mps * 20 * _spMul).toFixed(1);
      agInspTelemetry.innerHTML = `路况：<span style="color:${info.congColor};font-weight:700">${info.congLabel}</span> (V/C ${info.curRoadVC}) · 基速 ${info.speedKmh} km/h (${_mps}m/s${_grassTag} · ×${_spMul}实效 ${_effMps}m/s) · 余 ${info.remainingEdges} 段`;
    }
    if (agInspNearbyGroup && agInspNearbyTxt) {
      if (info.nearbyCount > 1) {
        agInspNearbyGroup.style.display = 'flex';
        agInspNearbyTxt.textContent = `附近 ${info.nearbyIdx + 1}/${info.nearbyCount}`;
      } else {
        agInspNearbyGroup.style.display = 'none';
      }
    }
    if (btnAgFollow) {
      btnAgFollow.classList.toggle('active', Boolean(info.followSelected));
      btnAgFollow.textContent = info.followSelected ? '🔒 跟随中' : '📍 跟随';
    }
    syncFreezeUI();
  }

  if (btnTrafficFreeze) {
    btnTrafficFreeze.addEventListener('click', () => {
      if (!sim.traffic) return;
      sim.traffic.setFrozen(!sim.traffic.frozen);
      syncFreezeUI();
      showToast(sim.traffic.frozen ? '🧊 车流与行人已冻结，现在可放大轻松点选任意圆点查看目的地与完整路线' : '▶ 已恢复车辆与行人正常行驶');
      renderer.render();
    });
  }
  if (btnAgFreeze) {
    btnAgFreeze.addEventListener('click', () => {
      if (!sim.traffic) return;
      sim.traffic.setFrozen(!sim.traffic.frozen);
      refreshAgentInspector(true);
      renderer.render();
    });
  }
  if (btnAgFollow) {
    btnAgFollow.addEventListener('click', () => {
      if (!sim.traffic || !sim.traffic.selectedAgent) return;
      sim.traffic.followSelected = !sim.traffic.followSelected;
      if (sim.traffic.followSelected) {
        renderer.cam.x = sim.traffic.selectedAgent.x;
        renderer.cam.y = sim.traffic.selectedAgent.y;
      }
      refreshAgentInspector(true);
      renderer.render();
    });
  }
  if (btnAgPrev) {
    btnAgPrev.addEventListener('click', () => {
      if (!sim.traffic) return;
      sim.traffic.cycleNearbyCandidate(-1);
      refreshAgentInspector(true);
      renderer.render();
    });
  }
  if (btnAgNext) {
    btnAgNext.addEventListener('click', () => {
      if (!sim.traffic) return;
      sim.traffic.cycleNearbyCandidate(1);
      refreshAgentInspector(true);
      renderer.render();
    });
  }
  if (btnAgInspClose) {
    btnAgInspClose.addEventListener('click', () => {
      if (!sim.traffic) return;
      sim.traffic.clearSelection();
      refreshAgentInspector(true);
      renderer.render();
    });
  }

  const warfareBar = document.getElementById('warfareMiniBar');
  const warfareTxt = document.getElementById('warfareStatusTxt');
  const warfareChartPanel = document.getElementById('warfareChartPanel');
  const btnWarMirror = document.getElementById('btnWarMirror');
  const btnWarTechMode = document.getElementById('btnWarTechMode');
  const btnWarCharts = document.getElementById('btnWarCharts');
  const btnCloseWarCharts = document.getElementById('btnCloseWarCharts');
  const btnWarFastFinalCity = document.getElementById('btnWarFastFinalCity');
  const warChartMeta = document.getElementById('warChartMeta');
  const warRatioBadge = document.getElementById('warRatioBadge');
  const warRemainBadge = document.getElementById('warRemainBadge');
  const cvWarLossRatio = document.getElementById('cvWarLossRatio');
  const cvWarStrengthPct = document.getElementById('cvWarStrengthPct');
  let warChartsOpen = false;
  let _lastWarChartTick = -1;
  let _lastWarTxtSig = '';

  const setWarChartsOpen = (open) => {
    warChartsOpen = Boolean(open);
    if (warfareChartPanel) warfareChartPanel.style.display = warChartsOpen ? 'block' : 'none';
    if (btnWarCharts) btnWarCharts.classList.toggle('active', warChartsOpen);
    if (warChartsOpen) _lastWarChartTick = -1;
  };

  const renderWarfareCharts = (force = false) => {
    if (!warChartsOpen || !sim.warfare) return;
    const tickNow = sim.warfare.tickCount || 0;
    const histLen = (sim.warfare.telemetryHistory && sim.warfare.telemetryHistory.length) || 0;
    const sigTick = tickNow * 10000 + histLen;
    if (!force && sigTick === _lastWarChartTick) return;
    _lastWarChartTick = sigTick;
    const hist = sim.warfare.telemetryHistory || [];
    const st = sim.warfare.stats || {};
    if (warChartMeta) {
      const navalTxt = (st.defNaval || st.atkNaval || st.amphibInTransit)
        ? ` · ⚓海战(守${st.defNaval||0}/攻${st.atkNaval||0}/抢滩${st.amphibInTransit||0})`
        : '';
      warChartMeta.textContent = `攻损 ${st.atkLosses||0}人 / 守损 ${st.defLosses||0}人${navalTxt}`;
    }
    if (warRatioBadge) warRatioBadge.textContent = `${(st.lossRatio || 1).toFixed(2)} : 1`;
    if (warRemainBadge) warRemainBadge.textContent = `${(st.defRemainPct ?? 100).toFixed(0)}% / ${(st.atkRemainPct ?? 100).toFixed(0)}%`;

    const drawChart = (cv, seriesList, yMin, yMax, refLineY, yFmt) => {
      if (!cv) return;
      const ctx = cv.getContext('2d');
      const W = cv.width, H = cv.height;
      const padL = 32, padR = 8, padT = 8, padB = 16;
      const cw = W - padL - padR, ch = H - padT - padB;
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(148,163,184,0.18)';
      ctx.lineWidth = 1;
      ctx.font = '10px monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let g = 0; g <= 2; g++) {
        const frac = g / 2;
        const y = padT + ch * (1 - frac);
        const val = yMin + (yMax - yMin) * frac;
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
        ctx.fillText(yFmt(val), padL - 4, y);
      }
      if (refLineY !== null && refLineY >= yMin && refLineY <= yMax) {
        const ry = padT + ch * (1 - (refLineY - yMin) / Math.max(1e-6, yMax - yMin));
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = 'rgba(250,204,21,0.45)';
        ctx.beginPath(); ctx.moveTo(padL, ry); ctx.lineTo(W - padR, ry); ctx.stroke();
        ctx.restore();
      }
      if (hist.length < 1) return;
      const maxIdx = Math.max(1, hist.length - 1);
      for (const s of seriesList) {
        ctx.beginPath();
        for (let i = 0; i < hist.length; i++) {
          const x = padL + (i / maxIdx) * cw;
          const v = Math.max(yMin, Math.min(yMax, s.get(hist[i])));
          const y = padT + ch * (1 - (v - yMin) / Math.max(1e-6, yMax - yMin));
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
      ctx.fillStyle = '#64748b';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`T${hist[hist.length - 1].tick}`, W - padR, H - 2);
    };

    const maxRatio = Math.max(2.0, ...hist.map((h) => h.lossRatio || 1)) * 1.15;
    drawChart(
      cvWarLossRatio,
      [{ color: '#fbbf24', get: (h) => h.lossRatio || 1 }],
      0, Math.min(10, Math.ceil(maxRatio * 2) / 2), 1.0,
      (v) => v.toFixed(1)
    );
    drawChart(
      cvWarStrengthPct,
      [
        { color: '#60a5fa', get: (h) => h.defRemainPct },
        { color: '#f87171', get: (h) => h.atkRemainPct },
      ],
      0, 100, 50,
      (v) => `${Math.round(v)}%`
    );
  };

  if (btnWarMirror) {
    btnWarMirror.addEventListener('click', () => {
      if (!sim.warfare) return;
      sim.warfare.mirrorMode = !sim.warfare.mirrorMode;
      btnWarMirror.classList.toggle('active', sim.warfare.mirrorMode);
      sim.warfare.startSiegeExperiment(sim);
      setWarChartsOpen(true);
      if (sim.warfare.mirrorMode) {
        renderer.cam.x = 0;
        renderer.cam.y = 0;
        renderer.cam.zoom = window.innerWidth < 680 ? 0.035 : 0.052;
        showToast('🪞 已开启「镜像对战模式」：双城隔海相望，蓝红双方对等出兵渡海征战！');
      } else {
        renderer.cam.x = 0;
        renderer.cam.y = 0;
        renderer.cam.zoom = window.innerWidth < 680 ? 0.082 : 0.115;
        showToast('已切回单城攻防模式');
      }
      refreshWarfareTxt(true);
      renderer.render();
    });
  }
  const TECH_MODE_LABELS = {
    def_armor_vs_atk_wagon: '⚡ 蓝装甲vs红马车',
    atk_armor_vs_def_wagon: '⚡ 红装甲vs蓝马车',
    balanced: '⚖ 双方现代均衡',
  };
  const btnWarCoupling = document.getElementById('btnWarCoupling');
  if (btnWarCoupling) {
    btnWarCoupling.addEventListener('click', () => {
      if (!sim.warfare) return;
      const next = sim.warfare.couplingMode === 'campaign' ? 'sandbox' : 'campaign';
      sim.warfare.couplingMode = next;
      btnWarCoupling.textContent = next === 'campaign' ? '🔗 战役联动' : '🔗 沙盒模式';
      btnWarCoupling.classList.toggle('active', next === 'campaign');
      if (sim.warfare.active) {
        sim.warfare.startSiegeExperiment(sim);
        refreshWarfareTxt(true);
        renderer.render();
      }
      showToast(next === 'campaign' ? '🔗 已开启【战役联动】：兵力按人口25%动员、科技定装备、真耗仓库粮油钢！' : '🔗 已切回【沙盒模式】：独立兵推演习');
    });
  }
  if (btnWarTechMode) {
    btnWarTechMode.addEventListener('click', () => {
      if (!sim.warfare) return;
      const order = ['def_armor_vs_atk_wagon', 'atk_armor_vs_def_wagon', 'balanced'];
      const cur = order.indexOf(sim.warfare.techAsymmetry);
      const next = order[(cur + 1) % order.length];
      sim.warfare.techAsymmetry = next;
      btnWarTechMode.textContent = TECH_MODE_LABELS[next];
      if (sim.warfare.active) {
        sim.warfare.startSiegeExperiment(sim);
        refreshWarfareTxt(true);
        renderer.render();
      }
      showToast(`已切换兵推代差：${TECH_MODE_LABELS[next]}`);
    });
  }
  if (btnWarCharts) btnWarCharts.addEventListener('click', () => { setWarChartsOpen(!warChartsOpen); renderWarfareCharts(true); });
  const btnWarBattlePlan = document.getElementById('btnWarBattlePlan');
  const btnWarDrawArrow = document.getElementById('btnWarDrawArrow');
  const btnWarReleaseAI = document.getElementById('btnWarReleaseAI');
  if (btnWarBattlePlan) {
    btnWarBattlePlan.addEventListener('click', () => {
      if (!sim.warfare) return;
      sim.warfare.showBattlePlan = !sim.warfare.showBattlePlan;
      if (sim.warfare.showBattlePlan && sim.warfare.updateTheaterCommanders) {
        sim.warfare.updateTheaterCommanders(true);
      }
      btnWarBattlePlan.classList.toggle('active', sim.warfare.showBattlePlan);
      renderer.render();
      showToast(sim.warfare.showBattlePlan ? '🎯 已开启【将军主攻方向】视图：显示双方将军主攻箭头与活跃包围圈' : '已隐藏主攻方向视图');
    });
  }
  if (btnWarDrawArrow) {
    btnWarDrawArrow.addEventListener('click', () => {
      if (!sim.warfare || !sim.warfare.active) { showToast('请先点击「开战演习」再下达主攻方向'); return; }
      sim.warfare.drawBattlePlanMode = !sim.warfare.drawBattlePlanMode;
      if (sim.warfare.drawBattlePlanMode) {
        sim.warfare.showBattlePlan = true;
        if (btnWarBattlePlan) btnWarBattlePlan.classList.add('active');
      }
      btnWarDrawArrow.classList.toggle('active', sim.warfare.drawBattlePlanMode);
      renderer.render();
      showToast(sim.warfare.drawBattlePlanMode ? '✏️ 请在地图上按住拖拽画出你的主攻箭头（松手即生效）' : '已退出手绘主攻模式');
    });
  }
  if (btnWarReleaseAI) {
    btnWarReleaseAI.addEventListener('click', () => {
      if (!sim.warfare) return;
      sim.warfare.releaseToAICommander(sim.warfare.playerControlSide || 'def');
      btnWarReleaseAI.style.display = 'none';
      renderer.render();
      showToast('🤖 已将主攻指挥权交还 AI 将军自动推演');
    });
  }
  if (btnCloseWarCharts) btnCloseWarCharts.addEventListener('click', () => setWarChartsOpen(false));
  if (btnWarFastFinalCity) {
    btnWarFastFinalCity.addEventListener('click', async () => {
      if (sim.warfare && sim.warfare.active) sim.warfare.stopSiegeExperiment(sim);
      await runFastForwardToEra('T11');
      if (sim.warfare && sim.warfare.syncPeacetimeTerritory) sim.warfare.syncPeacetimeTerritory(sim);
      refreshWarfareTxt(true);
      renderer.render();
      const st = sim.stats || {};
      showToast(`⚡ 已一键生成最终城（T11 · 建成 ${st.builtSegs || 0} 段路 / ${(sim.timedHighways || []).length} 条高速 / ${(sim.warfare && sim.warfare.strongpoints.length) || 0} 座据点），可直接开战！`);
    });
  }

  const refreshWarfareTxt = (force = false) => {
    if (!warfareTxt || !sim.warfare) return;
    if (!sim.warfare.active) {
      if (force || _lastWarTxtSig !== 'idle') {
        _lastWarTxtSig = 'idle';
        warfareTxt.textContent = '⚔ 城市攻防实验（未开战）';
        renderWarfareCharts(force);
      }
      return;
    }
    const st = sim.warfare.stats || {};
    const sig = `${sim.warfare.tickCount}|${st.defSquads}|${st.atkSquads}|${st.defMen}|${st.atkMen}|${st.lossRatio}`;
    if (!force && sig === _lastWarTxtSig) return;
    _lastWarTxtSig = sig;
    const mopTag = (st.doctrineAtk === 'mop_up' || st.doctrineDef === 'mop_up') ? ' · ⚡清剿破僵' : '';
    const consTotal = (st.conscriptedDef || 0) + (st.conscriptedAtk || 0);
    const consTag = consTotal > 0 ? ` · 征召+${consTotal}` : '';
    const oosTot = (st.outOfSupplyDef || 0) + (st.outOfSupplyAtk || 0);
    const armorTag = (st.armorDef || st.armorAtk) ? ` · 🛡甲${st.armorDef||0}/${st.armorAtk||0}` : '';
    const oosTag = oosTot > 0 ? ` · 🍞断粮${oosTot}` : '';
    const supAir = st.airCount ? ` · ✈空${st.airSupDef??50}%` : '';
    const supSea = (st.defNaval || st.atkNaval) ? ` · ⚓海${st.navalSupDef??50}%` : '';
    warfareTxt.textContent = `⚔ T${sim.warfare.tickCount} · 蓝${st.defSquads||0}班(${st.defMen||0}人)/红${st.atkSquads||0}班(${st.atkMen||0}人) · 填线${st.lineSquads||0}/穿插${st.spearheadSquads||0}${armorTag}${supSea}${supAir}${consTag}${oosTag}${mopTag} · 战损比 ${(st.lossRatio||1).toFixed(2)}:1`;
    renderWarfareCharts(force);
  };
  if (btnWarfareToggle && warfareBar) {
    btnWarfareToggle.addEventListener('click', () => {
      const show = warfareBar.style.display === 'none';
      warfareBar.style.display = show ? 'flex' : 'none';
      btnWarfareToggle.classList.toggle('active', show);
      if (show && sim.warfare && !sim.warfare.active) {
        sim.warfare.startSiegeExperiment(sim);
        setWarChartsOpen(true);
      } else if (!show) {
        setWarChartsOpen(false);
      }
      refreshWarfareTxt(true);
      renderer.render();
    });
  }
  const btnWarStart = document.getElementById('btnWarStart');
  if (btnWarStart) btnWarStart.addEventListener('click', () => { if (sim.warfare) { sim.warfare.startSiegeExperiment(sim); setWarChartsOpen(true); refreshWarfareTxt(true); renderer.render(); } });
  const btnWarStep = document.getElementById('btnWarStep');
  if (btnWarStep) btnWarStep.addEventListener('click', () => { if (sim.warfare && sim.warfare.active) { for (let k = 0; k < 5; k++) sim.warfare.stepCombatTick(sim); refreshWarfareTxt(true); renderer.render(); } });
  const btnWarReinfDef = document.getElementById('btnWarReinfDef');
  const btnWarCounterDef = document.getElementById('btnWarCounterDef');
  if (btnWarReinfDef) btnWarReinfDef.addEventListener('click', () => { if (sim.warfare) { sim.warfare.reinforceSide('def'); refreshWarfareTxt(true); renderer.render(); } });
  if (btnWarCounterDef) btnWarCounterDef.addEventListener('click', () => { if (sim.warfare) { sim.warfare.counterAttackDef(sim); refreshWarfareTxt(true); renderer.render(); } });
  const btnWarReinfAtk = document.getElementById('btnWarReinfAtk');
  if (btnWarReinfAtk) btnWarReinfAtk.addEventListener('click', () => { if (sim.warfare) { sim.warfare.reinforceSide('atk'); refreshWarfareTxt(true); renderer.render(); } });
  const btnWarStop = document.getElementById('btnWarStop');
  const btnDamageMap = document.getElementById('btnDamageMap');
  const btnTerritoryView = document.getElementById('btnTerritoryView');
  if (btnTerritoryView) {
    btnTerritoryView.addEventListener('click', () => {
      if (!sim.warfare) return;
      sim.warfare.showTerritoryView = !sim.warfare.showTerritoryView;
      btnTerritoryView.classList.toggle('active', sim.warfare.showTerritoryView);
      if (sim.warfare.showTerritoryView && !sim.warfare.active) {
        sim.warfare.syncPeacetimeTerritory(sim);
        showToast(`🗺 已开启城市势力范围视图（共 ${sim.warfare.strongpoints.length} 座据点，平时默认隐藏、开战自动显示）`);
      }
      renderer.render();
    });
  }
  if (btnDamageMap) {
    btnDamageMap.addEventListener('click', () => {
      if (!sim.recon) return;
      sim.recon.showDamageMap = !sim.recon.showDamageMap;
      btnDamageMap.classList.toggle('active', sim.recon.showDamageMap);
      const st = sim.recon.getDamageStats ? sim.recon.getDamageStats(sim) : null;
      if (sim.recon.showDamageMap && st) {
        showToast(`🏚 已开启城市损毁地图：完好率 ${st.integrityPct.toFixed(1)}%（完好${st.intactSegs}段 / 损毁${st.damagedPendingSegs}段 / 重建中${st.rebuildingSegs}段）`);
      }
      renderer.render();
    });
  }
  if (btnWarStop) btnWarStop.addEventListener('click', () => { if (sim.warfare) { sim.warfare.stopSiegeExperiment(sim); refreshWarfareTxt(true); renderer.render(); } });

  const btnRailToggle = document.getElementById('btnRailToggle');
    if (btnRailToggle) {
      btnRailToggle.addEventListener('click', () => {
        if (!sim.railNet) return;
        sim.railNet.showRail = !sim.railNet.showRail;
        btnRailToggle.classList.toggle('active', sim.railNet.showRail);
        renderer.render();
      });
    }

    const btnStreetLab = document.getElementById('btnStreetLab');
    const streetLabBar = document.getElementById('streetLabBar');
    const btnCloseStreetLab = document.getElementById('btnCloseStreetLab');
    const slMajor = document.getElementById('slMajorSep');
    const slArt = document.getElementById('slArtSep');
    const slMin = document.getElementById('slMinSep');
    const slNoise = document.getElementById('slNoise');
    const elSlMetrics = document.getElementById('streetLabMetrics');

    function syncStreetLabUI() {
      if (!elSlMetrics) return;
      if (streetLab.presetKey === 'allCompare' || streetLab.presetKey === 'exurbanCompare' || streetLab.presetKey === 'industrialCompare') {
        elSlMetrics.innerHTML = '<strong>6大核心功能区同屏对比</strong>：CBD（超高密正交）、商业区（高密+步行连廊）、大型步行街（360m Superblock 外环+内部48m步行网）、居住区（310m框+T字防穿行）、工业园（380m超大街区无细支路）、小镇（开放渐隐触手）。点击上方单个分区按钮可实时调一二三级间距滑块！';
      } else {
        const meta = streetLab.getPresetMeta(streetLab.presetKey);
        const m = streetLab.metrics;
        if (slMajor) { slMajor.value = streetLab.params.majorSep; document.getElementById('valSlMajor').textContent = `${streetLab.params.majorSep}m`; }
        if (slArt) { slArt.value = streetLab.params.arterialSep; document.getElementById('valSlArt').textContent = `${streetLab.params.arterialSep}m`; }
        if (slMin) { slMin.value = streetLab.params.minorSep; document.getElementById('valSlMin').textContent = `${streetLab.params.minorSep}m`; }
        if (slNoise) { slNoise.value = streetLab.params.noise; document.getElementById('valSlNoise').textContent = `${Math.round(streetLab.params.noise * 100)}%`; }
        elSlMetrics.innerHTML =
          `<div><strong style="color:#7dd3fc;">${meta.name}</strong> · 目标：${meta.densityTarget}</div>` +
          `<div>实测总密度：<strong>${m.totalDensity} km/km²</strong>（机动 ${m.motorDensity}）· 等效街区 ≈ <strong>${m.avgBlockM}m</strong></div>` +
          `<div>里程：一级 ${m.majorLenKm}km · 二级 ${m.arterialLenKm}km · 三级 ${m.minorLenKm}km${m.pedLenKm > 0 ? ' · 步行 ' + m.pedLenKm + 'km' : ''}</div>` +
          `<div>拓扑（Boeing 2019）：四向路口 ${m.fourWayPct}% · T字/尽端 ${m.tOrDeadPct}%</div>` +
          `<div style="color:#94a3b8;margin-top:4px;">${meta.note}</div>`;
      }
      renderer.render();
    }

    const streetLabBody = document.getElementById('streetLabBody');
    const btnToggleStreetLabBody = document.getElementById('btnToggleStreetLabBody');
    let streetLabCollapsed = false;
    function setStreetLabCollapsed(col) {
      streetLabCollapsed = Boolean(col);
      if (streetLabBody) streetLabBody.style.display = streetLabCollapsed ? 'none' : 'block';
      if (btnToggleStreetLabBody) btnToggleStreetLabBody.textContent = streetLabCollapsed ? '展开参数' : '收起';
      if (streetLabBar) streetLabBar.style.width = streetLabCollapsed ? 'auto' : 'min(360px,calc(100vw - 20px))';
    }
    if (btnToggleStreetLabBody) {
      btnToggleStreetLabBody.addEventListener('click', () => setStreetLabCollapsed(!streetLabCollapsed));
    }

    function openStreetLab(open) {
      streetLab.active = open;
      const mainInfoPanel = document.getElementById('infoPanel');
      if (open) {
        hwLab.active = false;
        const hwB = document.getElementById('hwLabBar');
        if (hwB) hwB.classList.remove('open');
        paused = true;
        if (mainInfoPanel) mainInfoPanel.style.display = 'none';
        if (streetLabBar) streetLabBar.style.display = 'block';
        if (btnStreetLab) btnStreetLab.classList.add('active');
        streetLab.selectPreset(streetLab.presetKey || 'allCompare');
        // 窄屏手机进入时默认收起面板，直接全屏看地图！
        setStreetLabCollapsed(window.innerWidth < 680);
        syncStreetLabUI();
      } else {
        if (mainInfoPanel) mainInfoPanel.style.display = '';
        if (streetLabBar) streetLabBar.style.display = 'none';
        if (btnStreetLab) btnStreetLab.classList.remove('active');
        renderer.render();
      }
    }

    if (btnStreetLab) btnStreetLab.addEventListener('click', () => openStreetLab(!streetLab.active));
    if (btnCloseStreetLab) btnCloseStreetLab.addEventListener('click', () => openStreetLab(false));

    document.querySelectorAll('[data-stterrain]').forEach((b) => {
      b.addEventListener('click', () => {
        document.querySelectorAll('[data-stterrain]').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        streetLab.setTerrainMode(b.dataset.stterrain);
        if (window.innerWidth < 680) setStreetLabCollapsed(true);
        syncStreetLabUI();
      });
    });

    document.querySelectorAll('[data-stpreset]').forEach((b) => {
      b.addEventListener('click', () => {
        document.querySelectorAll('[data-stpreset]').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        streetLab.selectPreset(b.dataset.stpreset);
        if (window.innerWidth < 680) setStreetLabCollapsed(true);
        syncStreetLabUI();
      });
    });

    document.querySelectorAll('[data-ststage]').forEach((b) => {
      b.addEventListener('click', () => {
        document.querySelectorAll('[data-ststage]').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        streetLab.stage = Number(b.dataset.ststage);
        renderer.render();
      });
    });

    const onSliderChange = () => {
      if (streetLab.presetKey === 'allCompare' || streetLab.presetKey === 'exurbanCompare' || streetLab.presetKey === 'industrialCompare') {
        streetLab.presetKey = 'cbd';
        document.querySelectorAll('[data-stpreset]').forEach((x) => x.classList.toggle('active', x.dataset.stpreset === 'cbd'));
      }
      streetLab.params.majorSep = Number(slMajor.value);
      streetLab.params.arterialSep = Number(slArt.value);
      streetLab.params.minorSep = Number(slMin.value);
      streetLab.params.noise = Number(slNoise.value);
      streetLab.rebuild();
      syncStreetLabUI();
    };
    [slMajor, slArt, slMin, slNoise].forEach((el) => el && el.addEventListener('input', onSliderChange));

    const btnSlPed = document.getElementById('btnSlPed');
    if (btnSlPed) btnSlPed.addEventListener('click', () => {
      streetLab.showPedestrian = !streetLab.showPedestrian;
      btnSlPed.classList.toggle('active', streetLab.showPedestrian);
      renderer.render();
    });
    const btnSlCross = document.getElementById('btnSlCross');
    if (btnSlCross) btnSlCross.addEventListener('click', () => {
      streetLab.showCrossField = !streetLab.showCrossField;
      btnSlCross.classList.toggle('active', streetLab.showCrossField);
      renderer.render();
    });
    const btnSlSeed = document.getElementById('btnSlSeed');
    if (btnSlSeed) btnSlSeed.addEventListener('click', () => {
      streetLab.seed = Math.floor(1000 + Math.random() * 9000);
      streetLab.rebuild();
      syncStreetLabUI();
    });



    // === [OPEN-19 / RL31] 区域规划三层 Debug 面板、统计图（对齐道路蓝图）与全悬浮 UI 自由拖拽引擎 ===
    const btnZoningDebug = document.getElementById('btnZoningDebug');
    const btnQuickZoningDebug = document.getElementById('btnQuickZoningDebug');
    const zoningDebugPanel = document.getElementById('zoningDebugPanel');
    const btnZoningDebugClose = document.getElementById('btnZoningDebugClose');
    const btnZDModeBuilt = document.getElementById('btnZDModeBuilt');
    const btnZDModePlanned = document.getElementById('btnZDModePlanned');
    const btnZDModeTotal = document.getElementById('btnZDModeTotal');
    let zdRefreshTimer = null;

    function drawZDTrendChart(history) {
      const cvs = document.getElementById('zdTrendCanvas');
      if (!cvs || !cvs.getContext) return;
      const c2 = cvs.getContext('2d');
      const cw = cvs.width, ch = cvs.height;
      c2.clearRect(0, 0, cw, ch);
      c2.fillStyle = 'rgba(2,6,23,0.88)';
      c2.fillRect(0, 0, cw, ch);

      const hist = (history && history.length) ? history : [];
      const padL = 6, padR = 6, padT = 15, padB = 13;
      const pw = cw - padL - padR, ph = ch - padT - padB;
      let maxV = 20;
      for (let i = 0; i < hist.length; i++) {
        maxV = Math.max(maxV, hist[i].built || 0, hist[i].planned || 0, hist[i].total || 0);
      }
      // 水平参考网格线（对齐道路蓝图统计图）
      c2.strokeStyle = 'rgba(148,163,184,0.18)';
      c2.lineWidth = 1;
      for (let g = 0; g <= 2; g++) {
        const gy = padT + (ph * g) / 2;
        c2.beginPath(); c2.moveTo(padL, gy); c2.lineTo(cw - padR, gy); c2.stroke();
      }
      const plotLine = (key, color, dash) => {
        if (!hist.length) return;
        c2.save();
        c2.beginPath();
        c2.setLineDash(dash || []);
        if (hist.length === 1) {
          const y = padT + ph - (ph * (hist[0][key] || 0)) / maxV;
          c2.moveTo(padL, y); c2.lineTo(cw - padR, y);
        } else {
          for (let i = 0; i < hist.length; i++) {
            const x = padL + (pw * i) / (hist.length - 1);
            const y = padT + ph - (ph * (hist[i][key] || 0)) / maxV;
            if (i === 0) c2.moveTo(x, y); else c2.lineTo(x, y);
          }
        }
        c2.strokeStyle = color;
        c2.lineWidth = 1.8;
        c2.stroke();
        c2.restore();
      };
      plotLine('total', '#c084fc', []);
      plotLine('planned', '#38bdf8', [4, 2]);
      plotLine('built', '#4ade80', []);

      c2.font = '10px system-ui, sans-serif';
      c2.fillStyle = '#4ade80'; c2.fillText('●已规划', 6, 11);
      c2.fillStyle = '#38bdf8'; c2.fillText('●计划规划', 56, 11);
      c2.fillStyle = '#c084fc'; c2.fillText('●总规划', 116, 11);
      c2.fillStyle = '#94a3b8';
      c2.fillText(`峰值:${maxV}`, cw - 68, 11);
      c2.fillText(`${sim ? (sim.day || 1) : 1}天${sim ? String(sim.hour || 0).padStart(2, '0') : '00'}时`, cw - 58, ch - 2);
    }

    function refreshZoningDebugUI() {
      if (!zoningDebugPanel || zoningDebugPanel.style.display === 'none') return;
      if (!sim || !sim.zoningMap || !sim.zoningMap.getZoningDebugStats) return;
      const st = sim.zoningMap.getZoningDebugStats(sim, true);
      const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
      setTxt('zdBuiltCnt', `${st.built.quarters} / ${st.built.strips}`);
      setTxt('zdBuiltArea', `${st.built.areaKm2.toFixed(2)} km²`);
      const fs = st.farmStats;
      setTxt('zdBuiltMeta', fs ? `农田 ${fs.arableAreaKm2.toFixed(1)}km²(${fs.farmToUrbanRatio}x)` : '-');

      setTxt('zdPlannedCnt', `${st.planned.quarters} (+${st.planned.newQuarters})`);
      setTxt('zdPlannedArea', `${st.planned.areaKm2.toFixed(2)} km²`);
      setTxt('zdPlannedMeta', `蓝骨 ${st.blueSkelCount}段`);

      setTxt('zdTotalCnt', `${st.total.quarters} (+${st.total.newQuarters})`);
      setTxt('zdTotalArea', `${st.total.areaKm2.toFixed(2)} km²`);
      setTxt('zdTotalMeta', `紫骨 ${st.purpleSkelCount}段`);

      // 将最新真实 DCEL 数据同步回历史末点，确保曲线实时紧贴真实值
      if (sim._zoningTrendHistory && sim._zoningTrendHistory.length) {
        const tail = sim._zoningTrendHistory[sim._zoningTrendHistory.length - 1];
        tail.built = st.built.quarters;
        tail.planned = st.planned.quarters;
        tail.total = st.total.quarters;
      }
      drawZDTrendChart(st.history);
    }

    function setZoningDebugMode(mode) {
      const m = (mode === 'built' || mode === 'planned' || mode === 'total') ? mode : 'off';
      renderer.zoningDebugMode = m;
      const open = m !== 'off';
      if (zoningDebugPanel) zoningDebugPanel.style.display = open ? 'block' : 'none';
      if (btnZoningDebug) btnZoningDebug.classList.toggle('active', open);
      if (btnQuickZoningDebug) {
        btnQuickZoningDebug.style.background = open ? 'rgba(168,85,247,0.92)' : 'rgba(88,28,135,0.72)';
        btnQuickZoningDebug.style.borderColor = open ? '#f3e8ff' : '#c084fc';
      }
      if (btnZDModeBuilt) btnZDModeBuilt.classList.toggle('active', m === 'built');
      if (btnZDModePlanned) btnZDModePlanned.classList.toggle('active', m === 'planned');
      if (btnZDModeTotal) btnZDModeTotal.classList.toggle('active', m === 'total');
      if (open) {
        refreshZoningDebugUI();
        if (!zdRefreshTimer) zdRefreshTimer = setInterval(refreshZoningDebugUI, 600);
      } else if (zdRefreshTimer) {
        clearInterval(zdRefreshTimer);
        zdRefreshTimer = null;
      }
      renderer.render();
    }

    const toggleZD = () => setZoningDebugMode(renderer.zoningDebugMode === 'off' ? 'total' : 'off');
    if (btnZoningDebug) btnZoningDebug.addEventListener('click', toggleZD);
    if (btnQuickZoningDebug) btnQuickZoningDebug.addEventListener('click', toggleZD);
    if (btnZoningDebugClose) btnZoningDebugClose.addEventListener('click', () => setZoningDebugMode('off'));
    if (btnZDModeBuilt) btnZDModeBuilt.addEventListener('click', () => setZoningDebugMode('built'));
    if (btnZDModePlanned) btnZDModePlanned.addEventListener('click', () => setZoningDebugMode('planned'));
    if (btnZDModeTotal) btnZDModeTotal.addEventListener('click', () => setZoningDebugMode('total'));

    // === 全悬浮 UI 自由拖拽引擎（PC 鼠标 + 手机触控通用）+ 顶部 HUD 动态防重叠排布 ===
    let _topDragZ = 60;
    function makePanelDraggable(el) {
      if (!el || el.dataset.dragBound === '1') return;
      el.dataset.dragBound = '1';
      el.style.touchAction = 'none';
      let dragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0, pid = null;

      el.addEventListener('pointerdown', (e) => {
        // 允许点击内部按钮、输入框、滑块、链接正常交互，不抢事件
        if (e.target && e.target.closest('button, input, select, textarea, a, label')) return;
        dragging = true;
        pid = e.pointerId;
        const rect = el.getBoundingClientRect();
        origLeft = rect.left;
        origTop = rect.top;
        startX = e.clientX;
        startY = e.clientY;
        // 切换为 left/top 绝对坐标，清除 right/bottom 冲突
        el.style.left = `${origLeft}px`;
        el.style.top = `${origTop}px`;
        el.style.right = 'auto';
        el.style.bottom = 'auto';
        el.style.zIndex = String(++_topDragZ);
        el.dataset.userDragged = '1';
        try { el.setPointerCapture(pid); } catch (_) {}
        e.stopPropagation();
      });

      el.addEventListener('pointermove', (e) => {
        if (!dragging || e.pointerId !== pid) return;
        const nx = Math.max(4, Math.min(window.innerWidth - 48, origLeft + (e.clientX - startX)));
        const ny = Math.max(4, Math.min(window.innerHeight - 36, origTop + (e.clientY - startY)));
        el.style.left = `${Math.round(nx)}px`;
        el.style.top = `${Math.round(ny)}px`;
        e.stopPropagation();
      });

      const endDrag = (e) => {
        if (!dragging || e.pointerId !== pid) return;
        dragging = false;
        try { el.releasePointerCapture(pid); } catch (_) {}
        pid = null;
      };
      el.addEventListener('pointerup', endDrag);
      el.addEventListener('pointercancel', endDrag);
    }

    function reflowTopHudStack() {
      const ids = ['.panel', '#trafficMiniBar', '#activeTechStrip', '#warfareMiniBar'];
      let curY = 10;
      for (const sel of ids) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const st = window.getComputedStyle(el);
        if (st.display === 'none') continue;
        if (el.dataset.userDragged === '1') continue; // 用户手动拖走后完全尊重用户位置
        el.style.top = `${Math.round(curY)}px`;
        const h = el.getBoundingClientRect().height || el.offsetHeight || 0;
        curY += h + 6;
      }
    }

    // 绑定全部主要悬浮 UI 卡片可自由拖拽
    for (const sel of ['.panel', '#trafficMiniBar', '#activeTechStrip', '#warfareMiniBar', '#bpDebugLegend', '#zoningDebugPanel', '#perfPanel', '#cityStatsPanel', '#warfareChartPanel']) {
      const el = document.querySelector(sel);
      if (el) makePanelDraggable(el);
    }
    reflowTopHudStack();
    window.addEventListener('resize', reflowTopHudStack);
    setInterval(reflowTopHudStack, 800);

    if (window.__roadLab) {
      window.__roadLab.setZoningDebugMode = setZoningDebugMode;
      window.__roadLab.refreshZoningDebugUI = refreshZoningDebugUI;
      window.__roadLab.reflowTopHudStack = reflowTopHudStack;
    }
  }

  window.addEventListener('DOMContentLoaded', initApp);
})();
