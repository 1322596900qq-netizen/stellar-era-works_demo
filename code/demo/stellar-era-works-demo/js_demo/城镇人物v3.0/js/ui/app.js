/**
 * @file js/ui/app.js
 * @description 融合版主控：
 *              - 三大模式：👤 单人预览（5关节姿势与动作） / 👥 阵列预览（时代或全53人方阵） / 🏘️ 城镇自由移动（53~5000人漫游）
 *              - 保留全科技树 53 职业角色，采用 blocky-villager 明亮城镇场景与像素方块人美术风格。
 */
(function () {
  'use strict';

  var JOINT_SLIDERS = [
    { key: 'neckYaw',   label: '1.脖子 左右转', min: -75, max: 75, step: 1, unit: '°' },
    { key: 'neckPitch', label: '1.脖子 抬低头', min: -45, max: 45, step: 1, unit: '°' },
    { key: 'leftArmX',  label: '2.左臂 前后摆', min: -165, max: 90, step: 1, unit: '°' },
    { key: 'leftArmZ',  label: '2.左臂 外展',   min: -90, max: 10, step: 1, unit: '°' },
    { key: 'rightArmX', label: '3.右臂 前后摆', min: -165, max: 90, step: 1, unit: '°' },
    { key: 'rightArmZ', label: '3.右臂 外展',   min: -10, max: 90, step: 1, unit: '°' },
    { key: 'leftLegX',  label: '4.左腿 迈步',   min: -95, max: 85, step: 1, unit: '°' },
    { key: 'rightLegX', label: '5.右腿 迈步',   min: -95, max: 85, step: 1, unit: '°' }
  ];

  var state = {
    mode: 'town',        // 默认展示 'town' 还是 'single'？默认 'single' 进城镇广场看单个角色，一键切阵列或城镇漫游！
    eraFilter: 'all',
    activeRoleId: RoleCatalog.LIST[0].id,
    townCount: 300,
    bodyStyle: 'natural', // 'natural' (MC自然版) | 'chibi' (Q版)
    faceStyle: 'classic', // 'classic' (blocky-villager经典脸) | 'cute' (纯可爱竖矩形眼)
    animMode: 'idle',
    animSpeed: 1.0,
    spin: false,
    wireframe: false,
    searchKw: '',
    fps: 60,
    manualJoints: { neckYaw:0, neckPitch:0, leftArmX:0, leftArmZ:0, rightArmX:0, rightArmZ:0, leftLegX:0, rightLegX:0 }
  };
  state.mode = 'single';

  var stage, crowd;

  function showToast(msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () { el.classList.remove('show'); }, 2000);
  }

  function rebuildScene(resetCamera) {
    var roles;
    if (state.mode === 'single') {
      roles = [RoleCatalog.getById(state.activeRoleId)];
    } else {
      roles = RoleCatalog.getByEra(state.eraFilter);
    }

    crowd.animMode = state.animMode;
    crowd.animSpeed = state.animSpeed;
    crowd.spin = state.spin;
    crowd.configure({
      mode: state.mode,
      roles: roles,
      townCount: state.townCount,
      bodyStyle: state.bodyStyle,
      faceStyle: state.faceStyle
    });

    if (resetCamera) {
      stage.setCameraMode(state.mode, crowd.count, false);
    }
    syncUI();
  }

  function updateHUD() {
    var role = RoleCatalog.getById(state.activeRoleId);
    var hudRole = document.getElementById('hudRole');
    var hudStats = document.getElementById('hudStats');
    var styleTxt = state.bodyStyle === 'natural' ? 'MC自然版' : 'Q版';

    if (hudRole) {
      if (state.mode === 'single') {
        hudRole.textContent = '👤 #' + role.num + ' ' + role.name + '（' + styleTxt + '）· ' + role.techs;
      } else if (state.mode === 'lineup') {
        hudRole.textContent = '👥 阵列预览：' + RoleCatalog.ERA_META[state.eraFilter].label + '（' + crowd.count + ' 角色 · ' + styleTxt + '）';
      } else {
        hudRole.textContent = '🏘️ 城镇自由移动：' + RoleCatalog.ERA_META[state.eraFilter].short + ' · ' + crowd.count + ' 人漫游中';
      }
    }
    if (hudStats) {
      var calls = stage.renderer.info.render.calls;
      var lead = state.mode === 'single' ? '单角色 ' : '人均 ';
      hudStats.textContent = lead + crowd.singleTris + ' Tris · 总 ' + crowd.totalTris.toLocaleString()
        + ' Tris · ' + calls + ' DC · ' + Math.round(state.fps) + ' FPS · 逻辑 ' + crowd.logicMs.toFixed(1) + 'ms';
    }
  }

  function renderRoleBars() {
    var filtered = RoleCatalog.getByEra(state.eraFilter);
    var dockBar = document.getElementById('roleDockBar');
    if (dockBar) {
      dockBar.innerHTML = '';
      filtered.forEach(function (r) {
        var b = document.createElement('button');
        b.className = 'btn' + (r.id === state.activeRoleId && state.mode === 'single' ? ' active' : '');
        b.textContent = r.num + '.' + r.name;
        b.onclick = function () {
          state.activeRoleId = r.id;
          var modeChanged = state.mode !== 'single';
          state.mode = 'single';
          rebuildScene(modeChanged);
        };
        dockBar.appendChild(b);
      });
    }

    var grid = document.getElementById('roleCatalogGrid');
    if (grid) {
      grid.innerHTML = '';
      var kw = (state.searchKw || '').trim().toLowerCase();
      filtered.forEach(function (r) {
        if (kw && (r.name + ' ' + r.techs + ' ' + r.num).toLowerCase().indexOf(kw) === -1) return;
        var card = document.createElement('button');
        card.className = 'role-card' + (r.id === state.activeRoleId ? ' active' : '');
        card.innerHTML = '<div class="role-card-name">#' + r.num + ' ' + r.name + '</div><div class="role-card-tech">' + r.techs + '</div>';
        card.onclick = function () {
          state.activeRoleId = r.id;
          state.mode = 'single';
          rebuildScene(true);
          showToast('已切换：#' + r.num + ' ' + r.name);
        };
        grid.appendChild(card);
      });
    }
  }

  function syncUI() {
    document.querySelectorAll('[data-mode]').forEach(function (b) { b.classList.toggle('active', b.dataset.mode === state.mode); });
    document.querySelectorAll('[data-era]').forEach(function (b) { b.classList.toggle('active', b.dataset.era === state.eraFilter); });
    document.querySelectorAll('[data-anim]').forEach(function (b) { b.classList.toggle('active', b.dataset.anim === state.animMode); });
    document.querySelectorAll('[data-speed]').forEach(function (b) { b.classList.toggle('active', parseFloat(b.dataset.speed) === state.animSpeed); });
    document.querySelectorAll('[data-towncount]').forEach(function (b) { b.classList.toggle('active', parseInt(b.dataset.towncount, 10) === state.townCount); });

    // 城镇自由移动模式显示人数档位，单人/阵列模式显示角色横滑条与动作条
    var isTown = state.mode === 'town';
    document.getElementById('roleDockBar').classList.toggle('hidden', isTown);
    document.getElementById('townCountBar').classList.toggle('hidden', !isTown);
    document.getElementById('animGroup').classList.toggle('hidden', isTown);

    var btnBody = document.getElementById('btnBodyStyle');
    if (btnBody) btnBody.textContent = state.bodyStyle === 'natural' ? '🧱 自然版(MC)' : '🧸 Q版';
    var btnFace = document.getElementById('btnFaceStyle');
    if (btnFace) btnFace.textContent = state.faceStyle === 'classic' ? '🙂 经典像素脸' : '👀 可爱矩形眼';

    renderRoleBars();
    updateHUD();
  }

  function buildJointSliders() {
    var wrap = document.getElementById('jointSliders');
    if (!wrap) return;
    JOINT_SLIDERS.forEach(function (d) {
      var row = document.createElement('div');
      row.className = 'param-row';
      row.innerHTML = '<span>' + d.label + '</span><input type="range" min="' + d.min + '" max="' + d.max + '" step="' + d.step + '" value="0" /><span>0°</span>';
      var inp = row.querySelector('input');
      var valEl = row.querySelector('span:last-child');
      inp.addEventListener('input', function () {
        var v = parseFloat(inp.value);
        state.manualJoints[d.key] = v;
        valEl.textContent = Math.round(v) + '°';
        if (state.mode === 'town') {
          state.mode = 'single';
          state.animMode = 'pose';
          rebuildScene(true);
        } else if (state.animMode !== 'pose') {
          state.animMode = 'pose';
          crowd.animMode = 'pose';
          syncUI();
        }
      });
      wrap.appendChild(row);
    });
  }

  function init() {
    var canvas = document.getElementById('glCanvas');
    stage = new Stage(canvas);
    crowd = new TownCrowd(stage);

    buildJointSliders();

    window.addEventListener('resize', function () { stage.resize(); });

    // 折叠图鉴/参数面板
    var paramPanel = document.getElementById('paramPanel');
    var btnTogglePanel = document.getElementById('btnTogglePanel');
    btnTogglePanel.onclick = function () {
      var open = paramPanel.classList.toggle('open');
      btnTogglePanel.textContent = open ? '收起图鉴' : '图鉴/姿势';
      btnTogglePanel.classList.toggle('active', open);
    };

    document.getElementById('roleSearch').addEventListener('input', function (e) {
      state.searchKw = e.target.value;
      renderRoleBars();
    });

    // 三大模式切换：单人 / 阵列 / 城镇自由移动
    document.querySelectorAll('[data-mode]').forEach(function (b) {
      b.onclick = function () {
        state.mode = b.dataset.mode;
        rebuildScene(true);
        var tips = {
          single: '👤 单人预览（支持 6 动作与手动 5 关节姿势）',
          lineup: '👥 阵列预览（可切时代或全部 53 角色方阵）',
          town:   '🏘️ 城镇自由移动（多人实时漫游，可调 53~5000 人）'
        };
        showToast(tips[state.mode]);
      };
    });

    // 时代筛选
    document.querySelectorAll('[data-era]').forEach(function (b) {
      b.onclick = function () {
        state.eraFilter = b.dataset.era;
        var list = RoleCatalog.getByEra(state.eraFilter);
        if (list.length && !list.some(function (r) { return r.id === state.activeRoleId; })) {
          state.activeRoleId = list[0].id;
        }
        rebuildScene(state.mode === 'lineup');
      };
    });

    // 城镇漫游人数档位
    document.querySelectorAll('[data-towncount]').forEach(function (b) {
      b.onclick = function () {
        state.townCount = parseInt(b.dataset.towncount, 10);
        rebuildScene(true);
        showToast('城镇漫游人数：' + crowd.count + ' 人');
      };
    });

    // 动作与倍速
    document.querySelectorAll('[data-anim]').forEach(function (b) {
      b.onclick = function () {
        state.animMode = b.dataset.anim;
        crowd.animMode = state.animMode;
        syncUI();
        if (state.animMode === 'pose' && !paramPanel.classList.contains('open')) {
          paramPanel.classList.add('open');
          btnTogglePanel.textContent = '收起图鉴';
          btnTogglePanel.classList.add('active');
        }
      };
    });

    document.querySelectorAll('[data-speed]').forEach(function (b) {
      b.onclick = function () {
        state.animSpeed = parseFloat(b.dataset.speed);
        crowd.animSpeed = state.animSpeed;
        syncUI();
      };
    });

    // 体型、脸型、自转、线框、视角
    document.getElementById('btnBodyStyle').onclick = function () {
      state.bodyStyle = state.bodyStyle === 'natural' ? 'chibi' : 'natural';
      rebuildScene(false);
      showToast(state.bodyStyle === 'natural' ? '已切换：🧱 自然版（我的世界标准比例）' : '已切换：🧸 Q版（大头萌比例）');
    };

    document.getElementById('btnFaceStyle').onclick = function () {
      state.faceStyle = state.faceStyle === 'classic' ? 'cute' : 'classic';
      rebuildScene(false);
      showToast(state.faceStyle === 'classic' ? '已切换：🙂 经典像素眼+嘴' : '已切换：👀 纯可爱竖矩形眼');
    };

    document.getElementById('btnSpin').onclick = function () {
      state.spin = !state.spin;
      crowd.spin = state.spin;
      this.classList.toggle('active', state.spin);
    };

    document.getElementById('btnWire').onclick = function () {
      state.wireframe = !state.wireframe;
      crowd.setWireframe(state.wireframe);
      this.classList.toggle('active', state.wireframe);
    };

    document.querySelectorAll('[data-cam]').forEach(function (b) {
      b.onclick = function () { stage.setAnglePreset(b.dataset.cam); };
    });

    document.getElementById('btnResetJoints').onclick = function () {
      Object.keys(state.manualJoints).forEach(function (k) { state.manualJoints[k] = 0; });
      document.querySelectorAll('#jointSliders input[type="range"]').forEach(function (inp) {
        inp.value = 0;
        inp.nextElementSibling.textContent = '0°';
      });
      showToast('5 关节姿势已归零');
    };

    document.getElementById('btnExportJson').onclick = function () {
      var payload = {
        schema: 'stellar-town-53roles-v3.0',
        exportedAt: new Date().toISOString(),
        style: 'blocky-villager-voxel',
        bodyStyle: state.bodyStyle,
        faceStyle: state.faceStyle,
        pixelSizeMeters: Blockman.P,
        joints: ['head', 'armL', 'armR', 'legL', 'legR'],
        roles: RoleCatalog.LIST
      };
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = 'stellar_town_53roles_v3.0.json'; a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 500);
      showToast('已导出 53 角色城镇融合版 JSON');
    };

    // 启动初始化
    rebuildScene(true);

    var lastTs = performance.now(), fpsAcc = 0, fpsCnt = 0;
    function tick(now) {
      var dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      crowd.update(dt, state.manualJoints);
      stage.update(dt);
      stage.render();

      fpsAcc += dt; fpsCnt++;
      if (fpsAcc >= 0.45) {
        state.fps = fpsCnt / fpsAcc;
        fpsAcc = 0; fpsCnt = 0;
        updateHUD();
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  window.addEventListener('DOMContentLoaded', init);
})();
