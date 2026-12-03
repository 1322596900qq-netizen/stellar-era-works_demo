/* 主应用：模式切换 / 控件绑定 / 帧率统计 / A/B 压测 */
(function () {
  'use strict';

  var LAYOUT = document.body.dataset.layout || 'pc';
  var $ = function (id) { return document.getElementById(id); };

  var S = {
    mode: 'showcase',
    model: 'block',
    count: LAYOUT === 'mobile' ? 800 : 1500,
    animate: true,
    wireframe: false,
    shadow: true,
    spin: true,
    speed: 1,
    focus: -1
  };

  var stage, crowd;
  var fps = 60, frameMs = 16.7, updateMs = 0;
  var frameWindow = [];
  var lastT = 0, hudAt = 0, rebuildTimer = null;
  var bench = { running: false, rows: [], token: 0 };

  var MIN_COUNT = 100;
  var MAX_COUNT = LAYOUT === 'mobile' ? 4000 : 10000;

  /* ---------------- 启动 ---------------- */
  function init() {
    stage = new Stage($('view'), LAYOUT);
    crowd = new Crowd(stage);

    buildLegend();
    bindUI();
    updateStaticStats();
    applyMode('showcase');

    window.addEventListener('resize', function () {
      stage.resize();
      labelSize = null;
    });
    document.addEventListener('keydown', onKey);

    window.__dbg = {
      get crowd() { return crowd; },
      get stage() { return stage; },
      get S() { return S; }
    };

    lastT = performance.now();
    requestAnimationFrame(loop);
  }

  function buildLegend() {
    var wrap = $('legend');
    if (!wrap) return;
    wrap.innerHTML = '';
    Blockman.VARIANTS.forEach(function (v, i) {
      var card = document.createElement('button');
      card.className = 'legend-card';
      card.dataset.index = i;
      card.innerHTML =
        '<span class="dot" style="background:' + v.shirt + '"></span>' +
        '<span class="name">' + v.name + '</span>' +
        '<span class="tag">' + v.tag + '</span>' +
        '<span class="tri">' + Blockman.build(v).tris + ' tri</span>';
      card.addEventListener('click', function () {
        if (S.focus === i) {
          S.focus = -1;
          crowd.setSolo(-1);
          stage.setView('stage');
          markFocus(-1);
        } else {
          var p = crowd.people[i];
          if (!p) return;
          S.focus = i;
          crowd.setSolo(i);
          stage.focus(p.x, LAYOUT === 'mobile' ? 4.3 : 4.2, p.z);
          markFocus(i);
        }
      });
      wrap.appendChild(card);
    });
  }

  function markFocus(i) {
    document.querySelectorAll('.legend-card').forEach(function (el) {
      el.classList.toggle('active', Number(el.dataset.index) === i);
    });
  }

  function bindUI() {
    document.querySelectorAll('.tabs button[data-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () { applyMode(btn.dataset.mode); });
    });

    var rng = $('rngCount');
    if (rng) {
      rng.min = MIN_COUNT;
      rng.max = MAX_COUNT;
      rng.value = S.count;
      rng.addEventListener('input', function () {
        S.count = Number(rng.value);
        updateCountLabels();
        if (S.mode !== 'showcase') scheduleRebuild();
      });
    }

    var speed = $('rngSpeed');
    if (speed) {
      speed.addEventListener('input', function () {
        S.speed = Number(speed.value) / 100;
        $('lblSpeed').textContent = '×' + S.speed.toFixed(1);
      });
    }

    bindToggle('btnAnim', 'animate', function (on) {
      $('btnAnim').classList.toggle('on', on);
    });
    bindToggle('btnWire', 'wireframe', function (on) {
      crowd.setWireframe(on);
      $('btnWire').classList.toggle('on', on);
    });
    bindToggle('btnShadow', 'shadow', function (on) {
      crowd.setShadow(on);
      stage.setShadow(on && S.mode === 'showcase');
      $('btnShadow').classList.toggle('on', on);
    });
    bindToggle('btnSpin', 'spin', function (on) {
      crowd.setSpin(on);
      $('btnSpin').classList.toggle('on', on);
    });

    ['block', 'sphere'].forEach(function (m) {
      var b = $('btnModel' + (m === 'block' ? 'Block' : 'Sphere'));
      if (!b) return;
      b.addEventListener('click', function () {
        setModel(m);
      });
    });

    var benchBtn = $('btnBench');
    if (benchBtn) benchBtn.addEventListener('click', runBench);

    var resetBtn = $('btnResetCam');
    if (resetBtn) resetBtn.addEventListener('click', function () {
      S.focus = -1;
      markFocus(-1);
      if (crowd) crowd.setSolo(-1);
      stage.setView(S.mode === 'showcase' ? 'stage' : 'plaza');
    });

    document.querySelectorAll('[data-count]').forEach(function (b) {
      b.addEventListener('click', function () {
        S.count = Number(b.dataset.count);
        if ($('rngCount')) $('rngCount').value = Math.min(S.count, MAX_COUNT);
        updateCountLabels();
        if (S.mode !== 'showcase') scheduleRebuild();
        setModel(S.model, true);
      });
    });

    var sheet = $('sheetToggle');
    if (sheet) {
      sheet.addEventListener('click', function () {
        document.body.classList.toggle('sheet-open');
      });
    }
  }

  function bindToggle(id, key, cb) {
    var el = $(id);
    if (!el) return;
    el.addEventListener('click', function () {
      S[key] = !S[key];
      cb(S[key]);
    });
    el.classList.toggle('on', !!S[key]);
  }

  function updateCountLabels() {
    var lbl = $('lblCount');
    if (lbl) lbl.textContent = S.count.toLocaleString('en-US');
    var cl = $('crowdCount');
    if (cl) cl.textContent = S.count.toLocaleString('en-US');
  }

  function updateStaticStats() {
    var tb = Blockman.totalTris();
    var avg = 0, n = 0;
    for (var k in tb) { avg += tb[k]; n++; }
    avg = Math.round(avg / n);
    var sp = Sphereman.build(Blockman.VARIANTS[0]).tris;
    if ($('trisBlock')) $('trisBlock').textContent = avg + ' 三角面 / 人';
    if ($('trisSphere')) $('trisSphere').textContent = sp + ' 三角面 / 人';
    if ($('ratioLine')) {
      $('ratioLine').textContent = '方块人 ' + avg + ' tri，圆球人 ' + sp + ' tri，约 1/' + Math.round(sp / avg) + ' 几何量。';
    }
    if ($('trisChip')) $('trisChip').textContent = avg + ' tri/人';
  }

  /* ---------------- 模式 ---------------- */
  function applyMode(mode) {
    if (mode === S.mode && mode !== 'showcase') {
      // 允许重复点击刷新
    }
    S.mode = mode;
    document.body.dataset.mode = mode;
    document.querySelectorAll('.tabs button[data-mode]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
    document.querySelectorAll('.panel-section').forEach(function (p) {
      p.hidden = p.dataset.mode !== mode;
    });

    if (mode === 'showcase') {
      S.focus = -1;
      markFocus(-1);
      if (crowd) crowd.setSolo(-1);
      crowd.configure({ model: 'block', count: Blockman.VARIANTS.length, pose: 'lineup', compact: LAYOUT === 'mobile' });
      crowd.setRealShadow(true);
      stage.setShadow(true);
      stage.setView('stage');
    } else {
      crowd.configure({ model: S.model, count: S.count, pose: 'wander' });
      crowd.setRealShadow(false);
      stage.setShadow(false);
      stage.setView('plaza');
      fitPlaza();
    }
    crowd.setWireframe(S.wireframe);
    crowd.setShadow(S.shadow);
    crowd.setSpin(S.spin);
    if (mode === 'showcase') buildLabels(); else clearLabels();
    updateCountLabels();
    syncModelButtons();
    if (LAYOUT === 'mobile') document.body.classList.remove('sheet-open');
  }

  function setModel(model, silent) {
    if (S.model === model && !silent) return;
    S.model = model;
    syncModelButtons();
    if (S.mode === 'showcase') return;
    crowd.configure({ model: model, count: S.count, pose: 'wander' });
    crowd.setWireframe(S.wireframe);
    crowd.setShadow(S.shadow);
    if (!silent) stage.setView('plaza');
    fitPlaza();
  }

  function syncModelButtons() {
    var b = $('btnModelBlock'), s = $('btnModelSphere'), label = $('modelLabel');
    if (b) b.classList.toggle('active', S.model === 'block');
    if (s) s.classList.toggle('active', S.model === 'sphere');
    if (label) label.textContent = S.model === 'block' ? '方块人' : '圆球人';
  }

  function fitPlaza() {
    if (!crowd || !crowd.radius) return;
    if (S.mode === 'showcase') return;
    stage.setPlazaRadius(crowd.radius);
    stage.goal.radius = Math.max(stage.goal.radius, crowd.radius * 2.1);
    stage.goal.radius = Math.min(96, stage.goal.radius);
  }

  function scheduleRebuild() {
    if (rebuildTimer) clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(function () {
      rebuildTimer = null;
      crowd.configure({ model: S.model, count: S.count, pose: 'wander' });
      crowd.setWireframe(S.wireframe);
      crowd.setShadow(S.shadow);
      fitPlaza();
    }, 220);
  }


  /* ---------------- 角色名浮标 ---------------- */
  var _proj = new THREE.Vector3();
  var labelSize = null;

  function buildLabels() {
    var wrap = $('labels');
    if (!wrap) return;
    wrap.innerHTML = '';
    crowd.people.forEach(function (p) {
      var el = document.createElement('div');
      el.className = 'char-label';
      el.textContent = p.group.variant.name;
      wrap.appendChild(el);
      p._label = el;
    });
  }

  function clearLabels() {
    var wrap = $('labels');
    if (wrap) wrap.innerHTML = '';
    labelSize = null;
    if (!crowd) return;
    crowd.people.forEach(function (p) { p._label = null; });
  }

  function updateLabels() {
    if (S.mode !== 'showcase' || !crowd || !crowd.people.length) return;
    var wrap = $('labels');
    if (!wrap) return;
    if (!labelSize || labelSize.w !== wrap.clientWidth) {
      labelSize = { w: wrap.clientWidth, h: wrap.clientHeight };
    }
    var w = labelSize.w, h = labelSize.h;
    for (var i = 0; i < crowd.people.length; i++) {
      var p = crowd.people[i];
      if (!p._label) continue;
      _proj.set(p.x, 1.95 * p.scale + 0.1, p.z);
      _proj.project(stage.camera);
      p._label.style.left = ((_proj.x * 0.5 + 0.5) * w).toFixed(1) + 'px';
      p._label.style.top = ((-_proj.y * 0.5 + 0.5) * h).toFixed(1) + 'px';
      p._label.style.display = (_proj.z > 1 || (crowd.solo >= 0 && crowd.solo !== i)) ? 'none' : '';
    }
  }

  /* ---------------- 主循环 ---------------- */
  function loop(now) {
    requestAnimationFrame(loop);
    var raw = now - lastT;
    lastT = now;
    if (raw <= 0) raw = 16.7;
    // 滚动窗口算帧率，避免启动时的长帧把数字拖住
    frameWindow.push(raw);
    if (frameWindow.length > 60) frameWindow.shift();
    var sum = 0, cnt = 0;
    for (var fi = 0; fi < frameWindow.length; fi++) {
      if (frameWindow[fi] < 160) { sum += frameWindow[fi]; cnt++; }
    }
    frameMs = cnt ? sum / cnt : 16.7;
    fps = 1000 / frameMs;

    var dt = Math.min(raw / 1000, 0.05);
    stage.update(dt);

    if (crowd) {
      var t0 = performance.now();
      crowd.update(dt * S.speed, S.animate);
      updateMs = updateMs * 0.86 + (performance.now() - t0) * 0.14;
    }

    stage.render();
    updateLabels();

    if (now - hudAt > 200) {
      hudAt = now;
      updateHUD();
    }
  }

  function updateHUD() {
    var info = stage.renderer.info.render;
    setText('sFps', Math.round(fps));
    setText('sMs', frameMs.toFixed(1));
    setText('sUpd', updateMs.toFixed(2));
    setText('sTris', fmt(info.triangles));
    setText('sCalls', info.calls);
    setText('sChars', crowd ? crowd.count : 0);
    setText('perfMini', Math.round(fps) + ' FPS · ' + (crowd ? crowd.count : 0) + ' 人 · ' + fmt(info.triangles) + ' tri');

    var chip = $('sFps');
    if (chip) {
      chip.className = fps > 50 ? 'good' : fps > 28 ? 'mid' : 'bad';
    }
  }

  function setText(id, v) {
    var el = $(id);
    if (el) el.textContent = v;
  }

  function fmt(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(2) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
    return String(n);
  }

  /* ---------------- 压测 ---------------- */
  function sleep(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  function sampleFPS(ms) {
    return new Promise(function (resolve) {
      var t0 = performance.now();
      var deltas = [];
      var prev = t0;
      function tick(now) {
        deltas.push(now - prev);
        prev = now;
        if (now - t0 < ms) requestAnimationFrame(tick);
        else {
          var total = now - t0;
          var sorted = deltas.slice(6).sort(function (a, b) { return a - b; });
          var p99 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))] || 16.7;
          resolve({
            fps: deltas.length / (total / 1000),
            low: 1000 / p99
          });
        }
      }
      requestAnimationFrame(tick);
    });
  }

  async function runBench() {
    if (bench.running) return;
    var token = ++bench.token;
    bench.running = true;
    bench.rows = [];
    renderBench('准备中…');

    if (S.mode !== 'compare') applyMode('compare');

    // 故意压到会掉帧的档位：垂直同步下低人数两边都会被锁在刷新率上限，看不出差别
    var counts = LAYOUT === 'mobile' ? [1500, 4000] : [2000, 6000, 10000];

    var models = ['sphere', 'block'];

    for (var i = 0; i < counts.length; i++) {
      for (var j = 0; j < models.length; j++) {
        if (token !== bench.token) { bench.running = false; return; }
        var m = models[j], c = counts[i];
        S.model = m;
        S.count = c;
        if ($('rngCount')) $('rngCount').value = Math.min(c, MAX_COUNT);
        updateCountLabels();
        syncModelButtons();
        crowd.configure({ model: m, count: c, pose: 'wander' });
        crowd.setWireframe(false);
        crowd.setShadow(true);
        fitPlaza();
        renderBench('测试中：' + (m === 'block' ? '方块人' : '圆球人') + ' · ' + c + ' 人 …');
        await sleep(650);
        var s = await sampleFPS(1800);
        if (token !== bench.token) { bench.running = false; return; }
        bench.rows.push({
          model: m,
          count: c,
          fps: s.fps,
          low: s.low,
          tris: crowd.trisTotal,
          calls: stage.renderer.info.render.calls
        });
        renderBench();
      }
    }

    bench.running = false;
    renderBench();
  }

  function renderBench(status) {
    var body = $('benchBody');
    if (!body) return;
    var html = '';
    bench.rows.forEach(function (r) {
      html += '<tr><td>' + (r.model === 'block' ? '<b class="c-block">方块人</b>' : '<span class="c-sphere">圆球人</span>') +
        '</td><td>' + r.count.toLocaleString('en-US') + '</td><td class="num">' + r.fps.toFixed(1) +
        '</td><td class="num">' + Math.round(r.low) + '</td><td class="num">' + fmt(r.tris) +
        '</td></tr>';
    });
    body.innerHTML = html;

    if (status) {
      setText('benchStatus', status);
    } else if (bench.running) {
      setText('benchStatus', '测试中…');
    } else if (bench.rows.length) {
      var best = null;
      // 同人数的对比结论
      var byCount = {};
      bench.rows.forEach(function (r) {
        byCount[r.count] = byCount[r.count] || {};
        byCount[r.count][r.model] = r;
      });
      var parts = [];
      Object.keys(byCount).forEach(function (c) {
        var g = byCount[c];
        if (g.block && g.sphere) {
          parts.push(c + ' 人：方块 ' + g.block.fps.toFixed(0) + ' / 圆球 ' + g.sphere.fps.toFixed(0));
        }
      });
      var base = bench.rows[bench.rows.length - 1];
      setText('benchStatus', '完成 · ' + parts.join(' · '));
      best = base;
      if ($('benchSummary')) {
        var blk = bench.rows.filter(function (r) { return r.model === 'block'; }).pop();
        var sph = bench.rows.filter(function (r) { return r.model === 'sphere'; }).pop();
        if (blk && sph) {
          $('benchSummary').hidden = false;
          $('benchSummary').textContent =
            '同 ' + blk.count.toLocaleString('en-US') + ' 人：方块人 ' + blk.fps.toFixed(0) + ' FPS / ' +
            fmt(blk.tris) + ' tri，圆球人 ' + sph.fps.toFixed(0) + ' FPS / ' + fmt(sph.tris) + ' tri。';
        }
      }
      if (best) { /* noop */ }
    }
  }

  /* ---------------- 快捷键 ---------------- */
  function onKey(e) {
    if (e.key === '1') applyMode('showcase');
    else if (e.key === '2') applyMode('crowd');
    else if (e.key === '3') applyMode('compare');
    else if (e.key === 'w' || e.key === 'W') { S.wireframe = !S.wireframe; crowd.setWireframe(S.wireframe); $('btnWire').classList.toggle('on', S.wireframe); }
    else if (e.code === 'Space') {
      e.preventDefault();
      S.animate = !S.animate;
      $('btnAnim').classList.toggle('on', S.animate);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
