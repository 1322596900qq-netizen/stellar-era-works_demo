// UI 控制器：默认移动端布局 + 一键切换电脑端/移动端 + 双铺轨模式切换 + 站场参数化实时扩建 + 调度面板
window.SteamRail = window.SteamRail || {};

(function () {
  const CFG = window.SteamRail.CONFIG;

  class UIController {
    constructor(app) {
      this.app = app;
      this.speeds = [1, 3, 5, 10, 20, 0];
      this.speedIdx = 0;
      this.isMobile = true; // 网页默认移动端
      this.uiTickTimer = 0;

      this.el = {
        stats: document.getElementById('hud-stats'),
        btnSpeed: document.getElementById('btn-speed'),
        btnCamAngle: document.getElementById('btn-cam-angle'),
        btnDeviceMode: document.getElementById('btn-device-mode'),
        telemetryPill: document.getElementById('telemetry-pill'),
        telemetryIcon: document.getElementById('telemetry-icon'),
        telemetryText: document.getElementById('telemetry-text'),
        buildOptions: document.getElementById('build-options-bar'),
        btnLaneMode: document.getElementById('btn-lane-mode'),
        btnFlipDir: document.getElementById('btn-flip-dir'),
        btnCurveBend: document.getElementById('btn-curve-bend'),
        btnCancelBuild: document.getElementById('btn-cancel-build'),
        mobileConfirmBar: document.getElementById('mobile-confirm-bar'),
        btnConfirmRail: document.getElementById('btn-confirm-rail'),
        btnRedoRail: document.getElementById('btn-redo-rail'),
        drawer: document.getElementById('info-drawer'),
        drawerToggleHeader: document.getElementById('drawer-toggle-header'),
        btnDrawerToggle: document.getElementById('btn-drawer-toggle'),
        btnOpenDrawer: document.getElementById('btn-open-drawer'),
        btnModeFree: document.getElementById('btn-mode-free'),
        btnModeSketch: document.getElementById('btn-mode-sketch'),
        buildModeDesc: document.getElementById('build-mode-desc'),
        portStatusBox: document.getElementById('port-status-box'),
        airportStatusBox: document.getElementById('airport-status-box'),
        stationList: document.getElementById('station-list'),
        trainList: document.getElementById('train-list'),
        toastBox: document.getElementById('toast-box'),
        btnAuto34: document.getElementById('btn-auto-connect-34'),
        btnSpawnTrain: document.getElementById('btn-spawn-train'),
        btnToggleLights: document.getElementById('btn-toggle-lights'),
        btnClearCustom: document.getElementById('btn-clear-custom'),
        selFrom: document.getElementById('sel-from-station'),
        selTo: document.getElementById('sel-to-station'),
        btnDispatchCustom: document.getElementById('btn-dispatch-custom')
      };

      this.bindEvents();
      this.applyDeviceMode(true);
    }

    bindEvents() {
      // 1. 移动端 / 电脑端一键切换
      this.el.btnDeviceMode.addEventListener('click', () => {
        this.applyDeviceMode(!this.isMobile);
      });

      // 2. 倍速切换
      this.el.btnSpeed.addEventListener('click', () => {
        this.speedIdx = (this.speedIdx + 1) % this.speeds.length;
        const sp = this.speeds[this.speedIdx];
        this.app.simSpeed = sp;
        this.el.btnSpeed.textContent = sp === 0 ? '⏸' : sp + '×';
      });

      // 3. 3D / 俯视视角切换
      this.el.btnCamAngle.addEventListener('click', () => {
        const top = this.app.camCtrl.toggleTopDown();
        this.el.btnCamAngle.textContent = top ? '俯视' : '3D';
      });

      // 4. 车站与工程地标快速跳转栏
      document.querySelectorAll('.jump-chip').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.jump-chip').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          const target = btn.dataset.target;
          if (target === 'overview') {
            this.app.camCtrl.focusOn(0, 22, 265);
          } else if (target === 'PORT') {
            this.app.camCtrl.focusOn(0, 184, 112);
          } else if (target === 'AIRPORT') {
            this.app.camCtrl.focusOn(34, -26, 108);
          } else if (target === 'BRIDGE') {
            this.app.camCtrl.focusOn(-64, -22, 82);
          } else if (target === 'TUNNEL') {
            this.app.camCtrl.focusOn(84, -74, 76);
          } else {
            const st = this.app.stationMgr.stations.get(target);
            if (st) {
              const dist = st.def.tier === 'hub' ? 115 : 88;
              const focusZ = st.def.tier === 'hub' ? st.def.z - (st.def.trackCount - 6) * 2.2 : st.def.z;
              this.app.camCtrl.focusOn(st.def.x, focusZ, dist);
            }
          }
        });
      });

      // 5. 铺轨双模式切换（自由光轨 / RailSketch 桥隧体检）
      const applyBuildModeUI = (mode) => {
        this.app.builder.setBuildMode(mode);
        const isSketch = mode === 'railsketch';
        if (this.el.btnModeFree) this.el.btnModeFree.classList.toggle('active', !isSketch);
        if (this.el.btnModeSketch) this.el.btnModeSketch.classList.toggle('active', isSketch);
        if (this.el.buildModeDesc) {
          this.el.buildModeDesc.textContent = isSketch
            ? '当前：RailSketch 手绘拟合与桥隧体检（跨湖自动建混凝土高架桥，穿山自动建石砌拱门隧道，并实时测算工程造价）'
            : '当前：自由光轨（严格绕行湖泊与陡崖，标准单向双光轨）';
        }
        this.toast(isSketch ? '✏️ 已切换至 RailSketch 桥隧体检模式' : '⚡ 已切换至自由光轨模式');
      };
      if (this.el.btnModeFree) this.el.btnModeFree.addEventListener('click', () => applyBuildModeUI('free'));
      if (this.el.btnModeSketch) this.el.btnModeSketch.addEventListener('click', () => applyBuildModeUI('railsketch'));

      // 6. 站场参数化扩建按钮（S4 大城市枢纽 6/8/10/12 道，S2 小镇小站 2/3/4 道）
      document.querySelectorAll('.track-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          const stId = btn.dataset.st;
          const cnt = parseInt(btn.dataset.tracks, 10);
          const ok = this.app.stationMgr.resizeStation(stId, cnt, this.app.trainMgr);
          if (ok) {
            const parent = btn.parentElement;
            parent.querySelectorAll('.track-pill').forEach((p) => p.classList.remove('active'));
            btn.classList.add('active');
            const st = this.app.stationMgr.stations.get(stId);
            if (st) {
              const focusZ = st.def.tier === 'hub' ? st.def.z - (cnt - 6) * 2.4 : st.def.z;
              this.app.camCtrl.focusOn(st.def.x, focusZ, st.def.tier === 'hub' ? 120 : 88);
              this.toast(`🏗️ ${st.def.name}已参数化扩建至 ${cnt} 股道（雨棚/天桥/咽喉道岔已同步重编）`);
            }
            this.refreshDrawer();
          }
        });
      });

      // 7. 底部工具栏
      document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tool = btn.dataset.tool;
          document.querySelectorAll('.tool-btn[data-tool]').forEach((b) => b.classList.remove('active'));
          btn.classList.add('active');
          this.app.builder.setTool(tool);

          const isBuild = (tool === 'straight' || tool === 'curve');
          this.el.buildOptions.classList.toggle('hidden', !isBuild);
          this.el.btnCurveBend.classList.toggle('hidden', tool !== 'curve');
        });
      });

      // 8. 建造子选项
      this.el.btnLaneMode.addEventListener('click', () => {
        const b = this.app.builder;
        b.doubleLane = !b.doubleLane;
        this.el.btnLaneMode.textContent = b.doubleLane ? '⚡ 单向双光轨' : '➡️ 单向单轨';
        this.el.btnLaneMode.classList.toggle('active', b.doubleLane);
      });

      this.el.btnFlipDir.addEventListener('click', () => {
        const b = this.app.builder;
        b.flipDir = !b.flipDir;
        this.el.btnFlipDir.classList.toggle('active', b.flipDir);
        this.toast(b.flipDir ? '已切为反向单向光轨' : '已切为正向单向光轨');
      });

      const bendLabels = { 0: '↷ 弯向: 自动', 1: '↶ 弯向: 左弯', '-1': '↷ 弯向: 右弯' };
      this.el.btnCurveBend.addEventListener('click', () => {
        const b = this.app.builder;
        b.bendBias = b.bendBias === 0 ? 1 : (b.bendBias === 1 ? -1 : 0);
        this.el.btnCurveBend.textContent = bendLabels[b.bendBias];
        if (b.startAnchor && b.pendingEnd) b.updatePreview(b.startAnchor, b.pendingEnd);
      });

      this.el.btnCancelBuild.addEventListener('click', () => {
        this.app.builder.cancelStart();
        this.toast('已取消当前起点');
      });

      this.el.btnConfirmRail.addEventListener('click', () => {
        this.app.builder.confirmMobileBuild();
      });

      this.el.btnRedoRail.addEventListener('click', () => {
        this.app.builder.pendingEnd = null;
        this.app.builder.clearPreview();
        this.setMobileConfirmVisible(false);
        this.showTelemetry('请重新点击终点位置', 'neutral');
      });

      // 9. 抽屉开关
      const toggleDrawer = () => {
        this.el.drawer.classList.toggle('collapsed');
        const collapsed = this.el.drawer.classList.contains('collapsed');
        this.el.btnDrawerToggle.textContent = collapsed ? '▲' : '▼';
      };
      this.el.drawerToggleHeader.addEventListener('click', toggleDrawer);
      this.el.btnOpenDrawer.addEventListener('click', toggleDrawer);

      // 10. 快捷示范与调度按钮
      this.el.btnAuto34.addEventListener('click', () => {
        const ok = this.app.stationMgr.autoConnect34();
        if (ok) {
          this.app.trainMgr.spawnTrain('S3', 'S4', 0x7c4da8, '炭谷-总站 9号');
          this.app.trainMgr.spawnTrain('S4', 'S3', 0x2d8a8a, '总站-炭谷 10号');
          this.toast('✓ 已接通 3↔4 双光轨并增发列车，星纪总站多股道全向贯通！');
          this.el.btnAuto34.textContent = '✓ 3↔4 已接通';
          this.refreshStats();
        } else {
          this.toast('3↔4 示范线已经接通');
        }
      });

      this.el.btnSpawnTrain.addEventListener('click', () => {
        const pairs = [['S1', 'S4'], ['S2', 'S4'], ['S1', 'S2'], ['S1', 'S3'], ['S2', 'S6'], ['S1', 'S6'], ['S3', 'S4']];
        const pick = pairs[Math.floor(Math.random() * pairs.length)];
        const tr = this.app.trainMgr.spawnTrain(pick[0], pick[1]);
        if (tr) {
          this.toast(`🚂 已增发 ${tr.name} (${pick[0]}⇄${pick[1]})`);
          this.refreshDrawer();
        } else {
          this.toast(`线路 ${pick[0]}⇄${pick[1]} 尚未连通，请先铺设单向光轨`);
        }
      });

      this.el.btnDispatchCustom.addEventListener('click', () => {
        const f = this.el.selFrom.value;
        const t = this.el.selTo.value;
        if (f === t) {
          this.toast('出发站与终点站不能相同');
          return;
        }
        const tr = this.app.trainMgr.spawnTrain(f, t);
        if (tr) {
          this.toast(`🚂 已发车：${tr.name} (${f}⇄${t})`);
          this.refreshDrawer();
        } else {
          this.toast(`当前没有从 ${f} 到 ${t} 的完整单向光轨通路`);
        }
      });

      this.el.btnToggleLights.addEventListener('click', () => {
        const next = !this.app.railNet.showLightFlow;
        this.app.railNet.setShowLightFlow(next);
        this.el.btnToggleLights.textContent = next ? '💡 光轨流向: 开' : '💡 光轨流向: 关';
      });

      this.el.btnClearCustom.addEventListener('click', () => {
        const n = this.app.railNet.clearCustomEdges();
        this.app.stationMgr.link34Built = false;
        this.app.stationMgr.guide34Group.visible = true;
        this.el.btnAuto34.textContent = '✨ 一键接通 3↔4 干线';
        this.toast(`已清空 ${n} 段自建铁轨`);
        this.refreshStats();
      });

      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          this.app.builder.cancelStart();
        }
      });
    }

    applyDeviceMode(mobile) {
      this.isMobile = mobile;
      document.body.classList.toggle('mode-mobile', mobile);
      document.body.classList.toggle('mode-desktop', !mobile);
      this.el.btnDeviceMode.textContent = mobile ? '💻 切电脑模式' : '📱 切手机模式';
      if (this.app.builder) this.app.builder.isMobileMode = mobile;

      if (!mobile) {
        this.el.drawer.classList.remove('collapsed');
        this.el.btnDrawerToggle.textContent = '▼';
      } else {
        this.el.drawer.classList.add('collapsed');
        this.el.btnDrawerToggle.textContent = '▲';
      }
    }

    showTelemetry(text, kind) {
      this.el.telemetryPill.classList.remove('hidden', 'valid', 'invalid');
      if (kind === 'valid') {
        this.el.telemetryPill.classList.add('valid');
        this.el.telemetryIcon.textContent = '✓';
      } else if (kind === 'invalid') {
        this.el.telemetryPill.classList.add('invalid');
        this.el.telemetryIcon.textContent = '✕';
      } else {
        this.el.telemetryIcon.textContent = '🛤️';
      }
      this.el.telemetryText.textContent = text;
    }

    hideTelemetry() {
      this.el.telemetryPill.classList.add('hidden');
    }

    setMobileConfirmVisible(show) {
      this.el.mobileConfirmBar.classList.toggle('hidden', !show || !this.isMobile);
    }

    toast(msg) {
      const div = document.createElement('div');
      div.className = 'toast-msg';
      div.textContent = msg;
      this.el.toastBox.appendChild(div);
      setTimeout(() => div.remove(), 2700);
    }

    refreshStats() {
      const tCount = this.app.trainMgr.trains.length;
      const shipsOut = this.app.portMgr ? this.app.portMgr.shipsDispatched : 0;
      const flts = this.app.airportMgr ? this.app.airportMgr.flightsCompleted : 0;
      const s4 = this.app.stationMgr.stations.get('S4');
      const hubTracks = s4 ? s4.def.trackCount : 6;
      this.el.stats.textContent = `列车 ${tCount} · 总站 ${hubTracks}道 · 货轮 ${shipsOut}艘 · 航班 ${flts}架次`;
    }

    refreshDrawer() {
      this.refreshStats();
      if (this.el.portStatusBox && this.app.portMgr) {
        const pm = this.app.portMgr;
        this.el.portStatusBox.innerHTML = `
          <div class="info-card" id="card-focus-port">
            <div class="info-card-top">
              <span>🚢 1号泊位（进港卸货船）</span>
              <span class="badge">${pm.inboundShip.statusText}</span>
            </div>
            <div class="info-card-sub">西进口堆场：${Math.round(pm.importYardStock)}箱 · 累计卸船 ${pm.totalUnloadedFromShips}箱</div>
          </div>
          <div class="info-card" id="card-focus-port2">
            <div class="info-card-top">
              <span>🛳️ 2号泊位（空船装货远航）</span>
              <span class="badge green">${pm.outboundShip.statusText}</span>
            </div>
            <div class="info-card-sub">东出口堆场：${Math.round(pm.exportYardStock)}箱 · 已满载发往远方 ${pm.shipsDispatched} 艘（累计装船 ${pm.totalLoadedToShips}箱）</div>
          </div>`;
        const c1 = document.getElementById('card-focus-port');
        const c2 = document.getElementById('card-focus-port2');
        if (c1) c1.onclick = () => this.app.camCtrl.focusOn(-30, 196, 86);
        if (c2) c2.onclick = () => this.app.camCtrl.focusOn(30, 196, 86);
      }

      if (this.el.airportStatusBox && this.app.airportMgr) {
        const am = this.app.airportMgr;
        let aHtml = '';
        am.planes.forEach((pl) => {
          aHtml += `
            <div class="info-card" data-focus-air="1">
              <div class="info-card-top">
                <span>✈️ ${pl.name}</span>
                <span class="badge">${pl.statusText}</span>
              </div>
              <div class="info-card-sub">城际航线：星纪机场 ⇄ ${pl.dest} · 累计完成 ${am.flightsCompleted} 架次</div>
            </div>`;
        });
        this.el.airportStatusBox.innerHTML = aHtml;
        this.el.airportStatusBox.querySelectorAll('[data-focus-air]').forEach((el) => {
          el.onclick = () => this.app.camCtrl.focusOn(34, -28, 102);
        });
      }

      let stHtml = '';
      this.app.stationMgr.stations.forEach((st) => {
        const occ = new Set(st.platformEdges.filter((e) => e.reservedBy).map((e) => e.platformKey)).size;
        const invStr = st.def.produces.map((k) => {
          const c = CFG.CARGO_TYPES[k];
          return `${c.icon}${c.name} ${Math.floor(st.inventory[k] || 0)}t`;
        }).join(' · ');
        const tierLbl = st.def.tier === 'hub' ? '大枢纽' : (st.def.tier === 'town' ? '小镇站' : '联运站');
        const badgeCls = st.def.tier === 'hub' ? 'badge amber' : 'badge';
        stHtml += `
          <div class="info-card" data-focus-station="${st.id}">
            <div class="info-card-top">
              <span>${st.def.name}</span>
              <span class="${badgeCls}">${tierLbl} ${st.def.trackCount}/${st.def.maxTracks}道 (占${occ})</span>
            </div>
            <div class="info-card-sub">仓库库存：${invStr} · 累计装货 ${st.totalLoaded}t</div>
          </div>`;
      });
      this.el.stationList.innerHTML = stHtml;

      this.el.stationList.querySelectorAll('[data-focus-station]').forEach((card) => {
        card.addEventListener('click', () => {
          const st = this.app.stationMgr.stations.get(card.dataset.focusStation);
          if (st) this.app.camCtrl.focusOn(st.def.x, st.def.z, st.def.tier === 'hub' ? 115 : 88);
        });
      });

      let trHtml = '';
      this.app.trainMgr.trains.forEach((tr) => {
        const cargo = tr.cargoType ? CFG.CARGO_TYPES[tr.cargoType] : null;
        const followMark = this.app.trainMgr.followTrainId === tr.id ? ' [跟随中]' : '';
        const bCls = tr.state === 'loading' ? 'badge green' : (tr.state === 'waiting' ? 'badge amber' : 'badge');
        trHtml += `
          <div class="info-card" data-follow-train="${tr.id}">
            <div class="info-card-top">
              <span>🚂 ${tr.name}${followMark}</span>
              <span class="${bCls}">${tr.statusText}</span>
            </div>
            <div class="info-card-sub">线路 ${tr.routeA}⇄${tr.routeB} · 载货：${cargo ? cargo.icon + cargo.name + ' ' + tr.cargoAmount + 't' : '空车'}</div>
          </div>`;
      });
      this.el.trainList.innerHTML = trHtml;

      this.el.trainList.querySelectorAll('[data-follow-train]').forEach((card) => {
        card.addEventListener('click', () => {
          const id = card.dataset.followTrain;
          this.app.trainMgr.followTrainId = (this.app.trainMgr.followTrainId === id) ? null : id;
          this.refreshDrawer();
        });
      });
    }

    update(dt) {
      this.uiTickTimer += dt;
      if (this.uiTickTimer >= 0.45) {
        this.uiTickTimer = 0;
        this.refreshDrawer();
      }
    }
  }

  window.SteamRail.UIController = UIController;
})();
