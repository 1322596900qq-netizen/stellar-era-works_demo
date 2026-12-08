// 统一科技树、社会体制与资源批注工作台 v10 核心逻辑
(function () {
  const STORAGE_KEY = "tech_tree_v21_state";
  const DELTA_FILE_STORAGE_KEY = "tech_tree_v21_persistent_delta_data";
  const DEMO_FILE_STORAGE_KEY = "tech_tree_v21_demo_queue_data";
  const LEGACY_KEYS = ["tech_tree_v20_state", "tech_tree_v19_state", "tech_tree_v18_state"];

  const ERA_COLORS = {
    theory: "#a78bfa",
    era1: "#d99b66",
    era2: "#f59e0b",
    era3: "#38bdf8",
    era4: "#10b981"
  };

  const ERA_NAMES = {
    theory: "理论科学轨",
    era1: "时代一：中世纪拓荒",
    era2: "时代二：蒸汽与电气化",
    era3: "时代三：现代重工、石化、信息与核能",
    era4: "时代四：星际殖民、行星改造与伊甸园"
  };

  const STATUS_TEXT = { keep: "保留", pending: "待定", drop: "删减" };

  // ==================== 状态初始化与自动继承 ====================
  function defaultState() {
    return {
      theme: "dark",
      activeRegime: "conservative",
      eraNotes: { theory: "", era1: "", era2: "", era3: "", era4: "" },
      regimeGlobalNote: "",
      techNotes: {},     // id -> { status: "keep"|"pending"|"drop", note: "" }
      regimeNotes: {},   // id -> { note: "" }
      resNotes: {},      // id -> { status: "keep"|"pending"|"drop", note: "" }
      customResources: [],
      demoMode: false,
      demoQueueCollapsed: false,
      mobileMode: null
    };
  }

  function mergeSeedPersistent(target) {
    const seed = window.PERSISTENT_DATA;
    if (!seed) return target;
    if (seed.eraNotes) target.eraNotes = Object.assign({}, seed.eraNotes, target.eraNotes || {});
    if (seed.regimeGlobalNote && !target.regimeGlobalNote) target.regimeGlobalNote = seed.regimeGlobalNote;
    if (seed.techNotes) target.techNotes = Object.assign({}, seed.techNotes, target.techNotes || {});
    if (seed.regimeNotes) target.regimeNotes = Object.assign({}, seed.regimeNotes, target.regimeNotes || {});
    if (seed.resNotes) target.resNotes = Object.assign({}, seed.resNotes, target.resNotes || {});
    if (Array.isArray(seed.customResources) && seed.customResources.length) {
      const ids = new Set((target.customResources || []).map(x => x.id));
      seed.customResources.forEach(cr => { if (cr && cr.id && !ids.has(cr.id)) target.customResources.push(cr); });
    }
    return target;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return Object.assign(defaultState(), JSON.parse(raw));
      for (const k of LEGACY_KEYS) {
        const legacy = localStorage.getItem(k);
        if (legacy) {
          const parsed = JSON.parse(legacy);
          const merged = mergeSeedPersistent(Object.assign(defaultState(), parsed));
          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
          return merged;
        }
      }
    } catch (e) {
      console.warn("State load fallback:", e);
    }
    return mergeSeedPersistent(defaultState());
  }

  let state = loadState();
  let selectedTechId = null;
  let exportMode = "delta"; // "delta" | "full"
  let clearConfirmPending = false;

  const techMap = new Map(window.TECH_NODES.map(n => [n.id, n]));
  const nextMap = new Map(window.TECH_NODES.map(n => [n.id, []]));
  window.TECH_NODES.forEach(n => {
    n.prereq.forEach(pid => {
      if (nextMap.has(pid)) nextMap.get(pid).push(n.id);
    });
  });

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
    updateDiffBadge();
  }

  
  function openStarlightModal(cfg) {
    const modal = document.getElementById("starlightModal");
    if (!modal || !cfg) return;
    const card = document.getElementById("starlightCard");
    const ring = document.getElementById("starlightIconRing");
    const eraTag = document.getElementById("starlightEraTag");
    const titleEl = document.getElementById("starlightTitle");
    const quoteEl = document.getElementById("starlightQuote");
    const replyBtn = document.getElementById("btnStarlightReply");

    const accent = cfg.color || "#fbbf24";
    if (card) card.style.borderColor = accent;
    if (ring) {
      ring.innerHTML = window.getIcon(cfg.icon);
      ring.style.color = accent;
      ring.style.background = accent + "24";
      ring.style.borderColor = accent;
    }
    if (eraTag) {
      eraTag.textContent = cfg.eraLabel || "文明里程碑";
      eraTag.style.color = accent;
    }
    if (titleEl) titleEl.textContent = cfg.title || "";
    if (quoteEl) quoteEl.textContent = "“" + (cfg.story || "").trim() + "”";
    if (replyBtn) {
      replyBtn.textContent = "「" + (cfg.response || "我们已听见群星的回响。") + "」";
      replyBtn.onclick = () => {
        modal.classList.add("hidden");
      };
    }
    modal.classList.remove("hidden");
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add("hidden"), 2200);
  }

  // ==================== 主题切换 ====================
  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    const btn = document.getElementById("btnTheme");
    btn.textContent = state.theme === "dark" ? "☀️ 日间" : "🌙 夜间";
  }

  document.getElementById("btnTheme").onclick = () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    applyTheme();
    saveState();
  };

  // ==================== 主标签切换 ====================
  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById("view-" + btn.dataset.tab).classList.add("active");
    };
  });

  // ==================== 科技树渲染与交互 ====================
  const world = document.getElementById("world");
  const svg = document.getElementById("connections");
  const eraZonesEl = document.getElementById("eraZones");
  const nodesLayer = document.getElementById("nodesLayer");
  const nodeEls = new Map();
  const edgeEls = [];

  function renderTechTree() {
    // 时代区块背景
    eraZonesEl.innerHTML = "";
    window.ERA_ZONES.forEach(z => {
      const div = document.createElement("div");
      div.className = "era-zone";
      div.style.left = z.x + "px";
      div.style.top = z.y + "px";
      div.style.width = z.w + "px";
      div.style.height = z.h + "px";
      div.style.borderColor = z.color + "66";
      div.innerHTML = `<div class="era-zone-label" style="color:${z.color}">${z.label}</div>`;
      eraZonesEl.appendChild(div);
    });

    // 节点卡片
    nodesLayer.innerHTML = "";
    nodeEls.clear();
    window.TECH_NODES.forEach(n => {
      const color = ERA_COLORS[n.era];
      const div = document.createElement("div");
      div.className = "tech-node";
      div.dataset.id = n.id;
      div.style.left = n.x + "px";
      div.style.top = n.y + "px";
      const badgeHtml = n.isNew
        ? `<span class="node-new-badge">NEW</span>`
        : (n.isUpdated ? `<span class="node-new-badge" style="background:#0f766e">v21改</span>` : "");
      const starBadge = (n.story && n.story.trim())
        ? `<span class="node-star-badge" title="含「人类群星闪耀时」解锁彩蛋弹窗">✦ 群星彩蛋</span>`
        : "";
      div.innerHTML = `
        ${badgeHtml}
        ${starBadge}
        <div class="node-icon-box" style="color:${color}; background:${color}1f">${window.getIcon(n.icon)}</div>
        <div class="node-content">
          <div class="node-title" title="${n.title}">${n.title}</div>
          <div class="node-sub">${n.unlocks.slice(0, 2).join(" · ")}</div>
        </div>
        <div class="node-note-dot" title="已有批注">✎</div>
      `;
      div.onclick = (e) => {
        e.stopPropagation();
        if (dragMoved) { dragMoved = false; return; }
        selectTech(n.id);
      };
      nodesLayer.appendChild(div);
      nodeEls.set(n.id, div);
    });

    // SVG 连线
    svg.innerHTML = "";
    edgeEls.length = 0;
    window.TECH_NODES.forEach(n => {
      n.prereq.forEach(pid => {
        const p = techMap.get(pid);
        if (!p) return;
        const x1 = p.x + 226;
        const y1 = p.y + 38;
        const x2 = n.x;
        const y2 = n.y + 38;
        const dx = Math.max(40, Math.abs(x2 - x1) * 0.45);
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`);
        path.classList.add("conn-path");
        svg.appendChild(path);
        edgeEls.push({ from: pid, to: n.id, el: path });
      });
    });

    document.getElementById("techCountBadge").textContent = window.TECH_NODES.length;
    refreshTechVisuals();
  }

  function getAncestors(id) {
    const res = new Set();
    const stack = [id];
    while (stack.length) {
      const curr = techMap.get(stack.pop());
      if (!curr) continue;
      curr.prereq.forEach(pid => {
        if (!res.has(pid)) { res.add(pid); stack.push(pid); }
      });
    }
    return res;
  }

  function getDescendants(id) {
    const res = new Set();
    const stack = [id];
    while (stack.length) {
      const cid = stack.pop();
      (nextMap.get(cid) || []).forEach(nid => {
        if (!res.has(nid)) { res.add(nid); stack.push(nid); }
      });
    }
    return res;
  }

  function refreshTechVisuals() {
    const keyword = (document.getElementById("techSearch").value || "").trim().toLowerCase();
    const upSet = selectedTechId ? getAncestors(selectedTechId) : null;
    const downSet = selectedTechId ? getDescendants(selectedTechId) : null;

    window.TECH_NODES.forEach(n => {
      const el = nodeEls.get(n.id);
      if (!el) return;
      const info = state.techNotes[n.id] || { status: n.defaultStatus || "keep", note: "" };
      el.classList.remove("selected", "rel-up", "rel-down", "dim", "st-drop", "st-pending", "has-note");

      if (info.status === "drop") el.classList.add("st-drop");
      if (info.status === "pending") el.classList.add("st-pending");
      if (info.note && info.note.trim()) el.classList.add("has-note");

      if (selectedTechId) {
        if (n.id === selectedTechId) el.classList.add("selected");
        else if (upSet.has(n.id)) el.classList.add("rel-up");
        else if (downSet.has(n.id)) el.classList.add("rel-down");
        else el.classList.add("dim");
      } else if (keyword) {
        const hay = (n.title + " " + n.desc + " " + n.unlocks.join(" ")).toLowerCase();
        if (!hay.includes(keyword)) el.classList.add("dim");
      }
    });

    edgeEls.forEach(e => {
      e.el.classList.remove("up", "down", "dim");
      if (selectedTechId) {
        const isUp = (e.to === selectedTechId || upSet.has(e.to)) && upSet.has(e.from);
        const isDown = (e.from === selectedTechId || downSet.has(e.from)) && downSet.has(e.to);
        if (isUp) e.el.classList.add("up");
        else if (isDown) e.el.classList.add("down");
        else e.el.classList.add("dim");
      } else if (keyword) {
        e.el.classList.add("dim");
      }
    });
  }

  // ==================== 右侧抽屉交互 ====================
  const inspector = document.getElementById("inspector");
  const inspNote = document.getElementById("inspNote");

  function selectTech(id) {
    selectedTechId = id;
    const n = techMap.get(id);
    if (!n) return;
    const color = ERA_COLORS[n.era];
    const info = state.techNotes[id] || { status: n.defaultStatus || "keep", note: "" };

    const iconEl = document.getElementById("inspIcon");
    iconEl.innerHTML = window.getIcon(n.icon);
    iconEl.style.color = color;
    iconEl.style.background = color + "22";

    const eraEl = document.getElementById("inspEra");
    eraEl.textContent = ERA_NAMES[n.era];
    eraEl.style.color = color;

    document.getElementById("inspTitle").textContent = n.title;
    document.getElementById("inspDesc").textContent = n.desc;
    const storyEl = document.getElementById("inspStory");
    const storyBtn = document.getElementById("btnInspStarlightModal");
    if (storyEl) {
      if (n.story && n.story.trim()) {
        storyEl.textContent = "“" + n.story.trim() + "”";
        storyEl.classList.remove("hidden");
        if (storyBtn) {
          storyBtn.classList.remove("hidden");
          storyBtn.onclick = () => openStarlightModal({
            title: n.title,
            eraLabel: ERA_NAMES[n.era] || n.era,
            color,
            icon: n.icon,
            story: n.story,
            response: n.storyResponse || "铭记这一刻，继续前行。"
          });
        }
      } else {
        storyEl.textContent = "";
        storyEl.classList.add("hidden");
        if (storyBtn) {
          storyBtn.classList.add("hidden");
          storyBtn.onclick = null;
        }
      }
    }
    document.getElementById("inspUnlocks").innerHTML = n.unlocks.map(u => `<span class="tag">${u}</span>`).join("");

    document.getElementById("inspPrereq").textContent = n.prereq.length
      ? n.prereq.map(pid => techMap.get(pid)?.title || pid).join(" + ")
      : "无（初始起点）";
    const nexts = nextMap.get(id) || [];
    document.getElementById("inspNext").textContent = nexts.length
      ? nexts.map(nid => techMap.get(nid)?.title || nid).join("、")
      : "当前阶段终点";

    document.querySelectorAll("#inspStatusGroup .st-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.st === info.status);
    });
    inspNote.value = info.note || "";

    inspector.classList.add("open");
    refreshTechVisuals();
  }

  document.getElementById("btnCloseInsp").onclick = () => {
    selectedTechId = null;
    inspector.classList.remove("open");
    refreshTechVisuals();
  };

  document.querySelectorAll("#inspStatusGroup .st-btn").forEach(btn => {
    btn.onclick = () => {
      if (!selectedTechId) return;
      if (!state.techNotes[selectedTechId]) state.techNotes[selectedTechId] = { status: "keep", note: "" };
      state.techNotes[selectedTechId].status = btn.dataset.st;
      document.querySelectorAll("#inspStatusGroup .st-btn").forEach(b => b.classList.toggle("active", b === btn));
      saveState();
      refreshTechVisuals();
    };
  });

  inspNote.addEventListener("input", () => {
    if (!selectedTechId) return;
    if (!state.techNotes[selectedTechId]) state.techNotes[selectedTechId] = { status: "keep", note: "" };
    state.techNotes[selectedTechId].note = inspNote.value;
    saveState();
    refreshTechVisuals();
  });

  document.querySelectorAll(".qtag").forEach(q => {
    q.onclick = () => {
      if (!selectedTechId) return;
      const cur = inspNote.value.trim();
      inspNote.value = cur ? cur + "\n" + q.dataset.text : q.dataset.text;
      inspNote.dispatchEvent(new Event("input"));
      inspNote.focus();
    };
  });

  document.getElementById("techSearch").addEventListener("input", refreshTechVisuals);

  // 时代总批注
  document.getElementById("btnEraNotes").onclick = () => {
    document.getElementById("eraNotesDrawer").classList.toggle("hidden");
  };
  document.querySelectorAll("[data-eranote]").forEach(ta => {
    const key = ta.dataset.eranote;
    ta.value = state.eraNotes[key] || "";
    ta.addEventListener("input", () => {
      state.eraNotes[key] = ta.value;
      saveState();
    });
  });

  // ==================== 画布拖拽与缩放 ====================
  const viewport = document.getElementById("viewport");
  let scale = 0.72, panX = 24, panY = 18;
  let dragging = false, sx = 0, sy = 0;

  function applyTransform() {
    world.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
  }

  let dragMoved = false;

  viewport.addEventListener("mousedown", e => {
    if (e.button !== 0) return;
    dragging = true;
    dragMoved = false;
    sx = e.clientX - panX;
    sy = e.clientY - panY;
  });
  window.addEventListener("mousemove", e => {
    if (!dragging) return;
    const nx = e.clientX - sx;
    const ny = e.clientY - sy;
    if (Math.abs(nx - panX) > 4 || Math.abs(ny - panY) > 4) dragMoved = true;
    panX = nx;
    panY = ny;
    applyTransform();
  });
  window.addEventListener("mouseup", () => { dragging = false; });

  // 移动端双指捏合缩放 + 单指顺滑平移
  let touchMode = null; // "pan" | "pinch"
  let tStartX = 0, tStartY = 0;
  let pinchStartDist = 0, pinchStartScale = 1;
  let pinchCenterX = 0, pinchCenterY = 0;

  function getTouchDist(t1, t2) {
    return Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
  }

  viewport.addEventListener("touchstart", e => {
    if (e.touches.length === 1) {
      touchMode = "pan";
      dragMoved = false;
      tStartX = e.touches[0].clientX - panX;
      tStartY = e.touches[0].clientY - panY;
    } else if (e.touches.length === 2) {
      e.preventDefault();
      touchMode = "pinch";
      dragMoved = true;
      pinchStartDist = getTouchDist(e.touches[0], e.touches[1]);
      pinchStartScale = scale;
      const rect = viewport.getBoundingClientRect();
      pinchCenterX = (e.touches[0].clientX + e.touches[1].clientX) * 0.5 - rect.left;
      pinchCenterY = (e.touches[0].clientY + e.touches[1].clientY) * 0.5 - rect.top;
    }
  }, { passive: false });

  viewport.addEventListener("touchmove", e => {
    if (touchMode === "pan" && e.touches.length === 1) {
      e.preventDefault();
      const nx = e.touches[0].clientX - tStartX;
      const ny = e.touches[0].clientY - tStartY;
      if (Math.abs(nx - panX) > 6 || Math.abs(ny - panY) > 6) dragMoved = true;
      panX = nx;
      panY = ny;
      applyTransform();
    } else if (touchMode === "pinch" && e.touches.length === 2) {
      e.preventDefault();
      const dist = getTouchDist(e.touches[0], e.touches[1]);
      if (pinchStartDist <= 0) return;
      const ns = Math.min(1.6, Math.max(0.24, pinchStartScale * (dist / pinchStartDist)));
      const rect = viewport.getBoundingClientRect();
      const cx = (e.touches[0].clientX + e.touches[1].clientX) * 0.5 - rect.left;
      const cy = (e.touches[0].clientY + e.touches[1].clientY) * 0.5 - rect.top;
      panX = cx - (pinchCenterX - panX) * (ns / scale);
      panY = cy - (pinchCenterY - panY) * (ns / scale);
      pinchCenterX = cx;
      pinchCenterY = cy;
      scale = ns;
      applyTransform();
    }
  }, { passive: false });

  viewport.addEventListener("touchend", e => {
    if (e.touches.length === 0) {
      touchMode = null;
    } else if (e.touches.length === 1) {
      touchMode = "pan";
      tStartX = e.touches[0].clientX - panX;
      tStartY = e.touches[0].clientY - panY;
    }
  });

  viewport.addEventListener("click", e => {
    if (dragMoved) { dragMoved = false; return; }
    if (e.target === viewport || e.target === world || e.target === svg || e.target === eraZonesEl || e.target === nodesLayer) {
      selectedTechId = null;
      inspector.classList.remove("open");
      refreshTechVisuals();
    }
  });

  viewport.addEventListener("wheel", e => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const ns = Math.min(1.6, Math.max(0.24, scale * factor));
    const rect = viewport.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    panX = mx - (mx - panX) * (ns / scale);
    panY = my - (my - panY) * (ns / scale);
    scale = ns;
    applyTransform();
  }, { passive: false });

  document.querySelectorAll(".jump-btn").forEach(btn => {
    btn.onclick = () => {
      const z = window.ERA_ZONES.find(x => x.id === btn.dataset.jump);
      if (!z) return;
      scale = z.id === "theory" ? 0.68 : 0.78;
      panX = -(z.x - 20) * scale;
      panY = -(z.y - 16) * scale;
      applyTransform();
    };
  });

  document.getElementById("btnResetView").onclick = () => {
    scale = 0.72; panX = 24; panY = 18;
    applyTransform();
  };

  // ==================== 社会体制视图 ====================
  function renderRegimes() {
    const active = window.REGIMES.find(r => r.id === state.activeRegime) || window.REGIMES[0];
    const iconEl = document.getElementById("activeRegimeIcon");
    iconEl.innerHTML = window.getIcon(active.icon);
    iconEl.style.color = active.color;
    document.getElementById("activeRegimeName").textContent = active.name;
    document.getElementById("activeRegimeRule").textContent = active.rules;

    const gNote = document.getElementById("regimeGlobalNote");
    gNote.value = state.regimeGlobalNote || "";
    gNote.oninput = () => {
      state.regimeGlobalNote = gNote.value;
      saveState();
    };

    const grid = document.getElementById("regimeGrid");
    grid.innerHTML = "";
    window.REGIMES.forEach(r => {
      const isAct = r.id === state.activeRegime;
      const note = (state.regimeNotes[r.id] && state.regimeNotes[r.id].note) || "";
      const card = document.createElement("div");
      card.className = "regime-card" + (isAct ? " is-active" : "");
      card.innerHTML = `
        <div class="regime-card-head">
          <div class="regime-badge-icon" style="color:${r.color}; background:${r.color}22">${window.getIcon(r.icon)}</div>
          <div class="regime-meta">
            <div class="regime-name">${r.name}</div>
            <div class="regime-tag">${r.tag}</div>
          </div>
          <button class="action-btn small ${isAct ? "primary" : ""}" data-activate="${r.id}">
            ${isAct ? "✓ 已激活" : "模拟切换"}
          </button>
        </div>
        ${r.meaning ? `<div class="regime-meaning"><b>存在意义：</b>${r.meaning}</div>` : ""}
        <div class="regime-kv"><b>前置条件：</b>${r.prereq}</div>
        <div class="regime-kv"><b>核心规则：</b>${r.rules}</div>
        <div class="regime-kv"><b>AI 性格：</b>${r.aiBehavior}</div>
        <div class="regime-kv"><b>终局路径：</b>${r.endgame}</div>
        ${r.story ? `<blockquote class="insp-story-box">“${r.story}”</blockquote>
        <button class="action-btn small insp-story-trigger" data-regstory="${r.id}">✦ 触发「${r.name.replace(/^\d+\.\s*/, "")}」群星闪耀弹窗</button>` : ""}
        <textarea data-regnote="${r.id}" placeholder="填写对该社会体制的批注或调整建议...">${note}</textarea>
      `;
      grid.appendChild(card);
    });

    grid.querySelectorAll("[data-activate]").forEach(btn => {
      btn.onclick = () => {
        state.activeRegime = btn.dataset.activate;
        saveState();
        renderRegimes();
        const picked = window.REGIMES.find(x => x.id === state.activeRegime);
        showToast("已模拟切换至：" + picked.name);
        if (picked && picked.story) {
          openStarlightModal({
            title: picked.name,
            eraLabel: "社会学 · 意识形态抉择",
            color: picked.color,
            icon: picked.icon,
            story: picked.story,
            response: picked.storyResponse || "以此信念，引领文明。"
          });
        }
      };
    });

    grid.querySelectorAll("[data-regstory]").forEach(btn => {
      btn.onclick = () => {
        const r = window.REGIMES.find(x => x.id === btn.dataset.regstory);
        if (!r || !r.story) return;
        openStarlightModal({
          title: r.name,
          eraLabel: "社会学 · 意识形态宣言",
          color: r.color,
          icon: r.icon,
          story: r.story,
          response: r.storyResponse || "以此信念，引领文明。"
        });
      };
    });

    grid.querySelectorAll("[data-regnote]").forEach(ta => {
      ta.addEventListener("input", () => {
        state.regimeNotes[ta.dataset.regnote] = { note: ta.value };
        saveState();
      });
    });
  }

  // ==================== 全局资源表视图 ====================
  function getAllResources() {
    return [...window.RESOURCES, ...(state.customResources || [])];
  }

  function initResFilters() {
    const sel = document.getElementById("resCatFilter");
    const cats = [...new Set(getAllResources().map(r => r.cat))];
    sel.innerHTML = `<option value="all">全部分类</option>` + cats.map(c => `<option value="${c}">${c}</option>`).join("");
  }

  function renderResources() {
    const kw = (document.getElementById("resSearch").value || "").trim().toLowerCase();
    const cat = document.getElementById("resCatFilter").value;
    const era = document.getElementById("resEraFilter").value;
    const all = getAllResources();
    document.getElementById("resCountBadge").textContent = all.length;

    const tbody = document.getElementById("resTableBody");
    tbody.innerHTML = "";

    all.filter(r => {
      if (cat !== "all" && r.cat !== cat) return false;
      if (era !== "all" && r.era !== era) return false;
      if (kw && !(r.name + " " + r.src + " " + r.use + " " + r.cat).toLowerCase().includes(kw)) return false;
      return true;
    }).forEach(r => {
      const info = state.resNotes[r.id] || { status: "keep", note: r.initialNote || "" };
      const tr = document.createElement("tr");
      const tag = r.isCustom
        ? `<span class="res-new-tag">自定义</span>`
        : (r.isNew ? `<span class="res-new-tag">v21新</span>` : "");
      tr.innerHTML = `
        <td class="res-name">${r.name}${tag}</td>
        <td>${r.era}</td>
        <td>${r.cat}</td>
        <td>${r.src}</td>
        <td>${r.use}</td>
        <td>
          <select class="select-input" data-resst="${r.id}">
            <option value="keep" ${info.status === "keep" ? "selected" : ""}>保留</option>
            <option value="pending" ${info.status === "pending" ? "selected" : ""}>待定</option>
            <option value="drop" ${info.status === "drop" ? "selected" : ""}>删减</option>
          </select>
        </td>
        <td><input class="res-note-input" data-resnote="${r.id}" type="text" value="${(info.note || "").replace(/"/g, "&quot;")}" placeholder="填写该资源的用途或修改意见..." /></td>
      `;
      tbody.appendChild(tr);
    });

    tbody.querySelectorAll("[data-resst]").forEach(sel => {
      sel.onchange = () => {
        const id = sel.dataset.resst;
        if (!state.resNotes[id]) state.resNotes[id] = { status: "keep", note: "" };
        state.resNotes[id].status = sel.value;
        saveState();
      };
    });

    tbody.querySelectorAll("[data-resnote]").forEach(inp => {
      inp.oninput = () => {
        const id = inp.dataset.resnote;
        if (!state.resNotes[id]) state.resNotes[id] = { status: "keep", note: "" };
        state.resNotes[id].note = inp.value;
        saveState();
      };
    });
  }

  document.getElementById("resSearch").oninput = renderResources;
  document.getElementById("resCatFilter").onchange = renderResources;
  document.getElementById("resEraFilter").onchange = renderResources;

  // 新增自定义资源
  document.getElementById("btnAddRes").onclick = () => {
    document.getElementById("addResModal").classList.remove("hidden");
  };
  document.getElementById("btnConfirmAddRes").onclick = () => {
    const name = document.getElementById("newResName").value.trim();
    if (!name) return showToast("请填写资源名称");
    const id = "custom_" + Date.now();
    const note = document.getElementById("newResNote").value.trim();
    state.customResources.push({
      id,
      name,
      era: document.getElementById("newResEra").value,
      cat: document.getElementById("newResCat").value.trim() || "其他",
      src: document.getElementById("newResSrc").value.trim() || "待定",
      use: document.getElementById("newResUse").value.trim() || "待定",
      isCustom: true
    });
    if (note) state.resNotes[id] = { status: "keep", note };
    saveState();
    initResFilters();
    renderResources();
    document.getElementById("newResName").value = "";
    document.getElementById("newResSrc").value = "";
    document.getElementById("newResUse").value = "";
    document.getElementById("newResNote").value = "";
    document.getElementById("addResModal").classList.add("hidden");
    showToast("已新增自定义资源：" + name);
  };

  // ==================== 增量 / 全量导出 ====================
  function countDiffs() {
    let c = 0;
    Object.values(state.eraNotes).forEach(v => { if (v && v.trim()) c++; });
    if (state.regimeGlobalNote && state.regimeGlobalNote.trim()) c++;
    Object.values(state.techNotes).forEach(v => { if (v.status !== "keep" || (v.note && v.note.trim())) c++; });
    Object.values(state.regimeNotes).forEach(v => { if (v.note && v.note.trim()) c++; });
    Object.values(state.resNotes).forEach(v => { if (v.status !== "keep" || (v.note && v.note.trim())) c++; });
    c += (state.customResources || []).length;
    return c;
  }

  function updateDiffBadge() {
    document.getElementById("diffBadge").textContent = countDiffs();
  }

  function buildExportMarkdown(mode) {
    const lines = [];
    lines.push(`# 统一科技树、社会体制与资源批注（v21 ${mode === "delta" ? "增量导出" : "全量导出"}）`);
    lines.push("");

    // 1. 科技树
    const techSections = [];
    ["theory", "era1", "era2", "era3", "era4"].forEach(ek => {
      const eNote = (state.eraNotes[ek] || "").trim();
      const rows = [];
      window.TECH_NODES.filter(n => n.era === ek).forEach(n => {
        const info = state.techNotes[n.id] || { status: n.defaultStatus || "keep", note: "" };
        const changed = info.status !== "keep" || (info.note && info.note.trim());
        if (mode === "full" || changed) {
          const cleanNote = (info.note || "—").replace(/\n/g, " / ");
          rows.push(`| ${n.title} | ${STATUS_TEXT[info.status]} | ${cleanNote} |`);
        }
      });
      if (eNote || rows.length) {
        let sec = `### ${ERA_NAMES[ek]}\n`;
        if (eNote) sec += `> **时代总批注**：${eNote.replace(/\n/g, " / ")}\n\n`;
        if (rows.length) {
          sec += `| 节点名 | 状态 | 批注内容 |\n| :--- | :---: | :--- |\n` + rows.join("\n") + "\n";
        }
        techSections.push(sec);
      }
    });
    if (techSections.length) {
      lines.push("## 一、统一科技树\n");
      lines.push(techSections.join("\n"));
    }

    // 2. 社会体制
    const regRows = [];
    window.REGIMES.forEach(r => {
      const note = ((state.regimeNotes[r.id] && state.regimeNotes[r.id].note) || "").trim();
      if (mode === "full" || note) {
        regRows.push(`| ${r.name} | ${note ? note.replace(/\n/g, " / ") : "—"} |`);
      }
    });
    const rgNote = (state.regimeGlobalNote || "").trim();
    if (rgNote || regRows.length) {
      lines.push("## 二、社会体制\n");
      if (rgNote) lines.push(`> **社会体制总批注**：${rgNote.replace(/\n/g, " / ")}\n`);
      if (regRows.length) {
        lines.push(`| 体制名称 | 批注内容 |\n| :--- | :--- |`);
        lines.push(regRows.join("\n") + "\n");
      }
    }

    // 3. 全局资源表
    const resRows = [];
    getAllResources().forEach(r => {
      const info = state.resNotes[r.id] || { status: "keep", note: "" };
      const changed = r.isCustom || info.status !== "keep" || (info.note && info.note.trim());
      if (mode === "full" || changed) {
        const tag = r.isCustom ? "（新增）" : "";
        const cleanNote = (info.note || "—").replace(/\n/g, " / ");
        resRows.push(`| ${r.name}${tag} | ${r.era} | ${STATUS_TEXT[info.status]} | ${cleanNote} |`);
      }
    });
    if (resRows.length) {
      lines.push("## 三、全局资源表\n");
      lines.push(`| 资源名称 | 时代 | 状态 | 批注内容 |\n| :--- | :---: | :---: | :--- |`);
      lines.push(resRows.join("\n") + "\n");
    }

    if (lines.length <= 2) {
      lines.push("（当前暂无新增批注或状态变更）");
    }
    return lines.join("\n");
  }

  function refreshExportModal() {
    const md = buildExportMarkdown(exportMode);
    document.getElementById("exportOutput").value = md;
    document.getElementById("exportSummary").textContent =
      exportMode === "delta"
        ? `当前为【增量导出】模式：仅包含 ${countDiffs()} 处改动（极省 Token）`
        : `当前为【全量导出】模式：包含全部科技、体制与资源`;
  }

  document.getElementById("btnExport").onclick = () => {
    refreshExportModal();
    document.getElementById("exportModal").classList.remove("hidden");
  };
  document.getElementById("btnModeDelta").onclick = () => {
    exportMode = "delta";
    document.getElementById("btnModeDelta").classList.add("active");
    document.getElementById("btnModeFull").classList.remove("active");
    refreshExportModal();
  };
  document.getElementById("btnModeFull").onclick = () => {
    exportMode = "full";
    document.getElementById("btnModeFull").classList.add("active");
    document.getElementById("btnModeDelta").classList.remove("active");
    refreshExportModal();
  };
  document.getElementById("btnCopyExport").onclick = () => {
    const ta = document.getElementById("exportOutput");
    ta.select();
    navigator.clipboard.writeText(ta.value).then(() => showToast("已复制到剪贴板，可直接粘贴发给 AI！"));
  };

  // ==================== JSON 备份与清空 ====================
  document.getElementById("btnBackup").onclick = () => {
    document.getElementById("backupJsonArea").value = JSON.stringify(state, null, 2);
    document.getElementById("backupModal").classList.remove("hidden");
  };
  document.getElementById("btnDownloadJson").onclick = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "tech_tree_v21_backup.json";
    a.click();
    showToast("已下载 JSON 备份文件");
  };
  document.getElementById("btnImportJson").onclick = () => {
    try {
      const parsed = JSON.parse(document.getElementById("backupJsonArea").value);
      state = Object.assign(defaultState(), parsed);
      saveState();
      location.reload();
    } catch (e) {
      showToast("JSON 格式错误，导入失败");
    }
  };

  document.getElementById("btnClear").onclick = () => {
    const btn = document.getElementById("btnClear");
    if (!clearConfirmPending) {
      clearConfirmPending = true;
      btn.textContent = "⚠️ 再次点击确认清空";
      setTimeout(() => {
        clearConfirmPending = false;
        btn.textContent = "🗑️ 清空批注";
      }, 3500);
      return;
    }
    const keepTheme = state.theme;
    state = defaultState();
    state.theme = keepTheme;
    saveState();
    location.reload();
  };

  // 关闭弹窗通用
  document.querySelectorAll("[data-close]").forEach(btn => {
    btn.onclick = () => document.getElementById(btn.dataset.close).classList.add("hidden");
  });



  // ==================== 独立持久化文件：增量修改文件 & Demo 队列文件 ====================
  const DEV_STATUS_LABEL = {
    none: "未标记",
    queued: "待开发（队列中）",
    developed: "已开发",
    no_need: "不需要开发"
  };

  function loadDemoQueueData() {
    const seed = window.DEMO_QUEUE_DATA || {};
    const base = {
      fileName: "demo_queue_data.json",
      version: "v21",
      updatedAt: seed.updatedAt || new Date().toISOString(),
      queue: Array.isArray(seed.queue) ? JSON.parse(JSON.stringify(seed.queue)) : [],
      itemNotes: seed.itemNotes ? JSON.parse(JSON.stringify(seed.itemNotes)) : {}
    };
    try {
      const raw = localStorage.getItem(DEMO_FILE_STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (Array.isArray(p.queue) && p.queue.length > 0) {
          base.queue = p.queue;
          base.itemNotes = p.itemNotes || {};
          base.updatedAt = p.updatedAt || base.updatedAt;
        }
      }
    } catch (e) {}
    return base;
  }

  let demoData = loadDemoQueueData();

  function buildDeltaFilePayload() {
    const changedTech = {};
    Object.entries(state.techNotes || {}).forEach(([k, v]) => {
      if (v && (v.status !== "keep" || (v.note && v.note.trim()))) {
        changedTech[k] = v;
      }
    });
    const changedRes = {};
    Object.entries(state.resNotes || {}).forEach(([k, v]) => {
      if (v && (v.status !== "keep" || (v.note && v.note.trim()))) {
        changedRes[k] = v;
      }
    });
    const changedReg = {};
    Object.entries(state.regimeNotes || {}).forEach(([k, v]) => {
      if (v && v.note && v.note.trim()) {
        changedReg[k] = v;
      }
    });
    const changedEras = {};
    Object.entries(state.eraNotes || {}).forEach(([k, v]) => {
      if (v && v.trim()) changedEras[k] = v;
    });

    return {
      fileName: "persistent_delta_data.json",
      version: "v21",
      updatedAt: new Date().toISOString(),
      eraNotes: changedEras,
      regimeGlobalNote: (state.regimeGlobalNote || "").trim(),
      techNotes: changedTech,
      regimeNotes: changedReg,
      resNotes: changedRes,
      customResources: state.customResources || []
    };
  }

  // ==================== 手机/电脑端布局切换 ====================
  function detectIsMobile() {
    if (typeof state.mobileMode === "boolean") return state.mobileMode;
    return window.innerWidth <= 820 || ("ontouchstart" in window && window.innerWidth <= 1024);
  }

  function applyDeviceMode() {
    const isMob = detectIsMobile();
    document.body.classList.toggle("mobile-mode", isMob);
    const btn = document.getElementById("btnDeviceMode");
    if (btn) {
      btn.classList.toggle("active", isMob);
      btn.textContent = isMob ? "📱 手机端" : "💻 电脑端";
    }
  }

  document.getElementById("btnDeviceMode")?.addEventListener("click", () => {
    const next = !detectIsMobile();
    state.mobileMode = next;
    saveState();
    applyDeviceMode();
    showToast(next ? "已切换为【手机触控友好模式】（底部抽屉 + 双指缩放）" : "已切换为【电脑桌面模式】");
  });

  // ==================== 同目录本地 JSON 文件直写（File System Access API） ====================
  let localDeltaFileHandle = null;
  let localDemoFileHandle = null;

  async function writeHandleIfBound(handle, jsonStr) {
    if (!handle) return false;
    try {
      const writable = await handle.createWritable();
      await writable.write(jsonStr);
      await writable.close();
      return true;
    } catch (e) {
      console.warn("Local file write skipped:", e);
      return false;
    }
  }

  function persistSeparateFiles() {
    try {
      const deltaPayload = buildDeltaFilePayload();
      const deltaStr = JSON.stringify(deltaPayload, null, 2);
      window.PERSISTENT_DATA = deltaPayload;
      localStorage.setItem(DELTA_FILE_STORAGE_KEY, deltaStr);
      if (localDeltaFileHandle) writeHandleIfBound(localDeltaFileHandle, deltaStr);

      demoData.updatedAt = new Date().toISOString();
      const demoStr = JSON.stringify(demoData, null, 2);
      window.DEMO_QUEUE_DATA = demoData;
      localStorage.setItem(DEMO_FILE_STORAGE_KEY, demoStr);
      if (localDemoFileHandle) writeHandleIfBound(localDemoFileHandle, demoStr);
    } catch (e) {}
  }

  // 每次保存主状态时同步写入两个独立持久化文件
  const _origSaveState = saveState;
  saveState = function () {
    _origSaveState();
    persistSeparateFiles();
  };

  // ==================== Demo 视角开关（关闭后隐藏所有 Demo 标记与队列） ====================
  function applyDemoMode() {
    const active = !!state.demoMode;
    document.body.classList.toggle("demo-mode-active", active);
    const btn = document.getElementById("btnDemoView");
    if (btn) {
      btn.classList.toggle("active", active);
      btn.textContent = active ? "🛠️ Demo 视角: 开" : "🛠️ Demo 视角: 关";
    }
    const drawer = document.getElementById("demoQueueDrawer");
    if (drawer) {
      drawer.classList.toggle("collapsed", !!state.demoQueueCollapsed);
      const colBtn = document.getElementById("btnToggleQueueCollapse");
      if (colBtn) colBtn.textContent = state.demoQueueCollapsed ? "展开" : "收起";
    }
    if (!active) {
      const dNoteEl = document.getElementById("inspDemoNote");
      if (dNoteEl) dNoteEl.value = "";
    } else if (selectedTechId) {
      syncInspectorDemoFields(selectedTechId);
    }
    refreshTechVisuals();
    renderDemoQueue();
  }

  document.getElementById("btnDemoView").onclick = () => {
    state.demoMode = !state.demoMode;
    saveState();
    applyDemoMode();
    showToast(state.demoMode ? "已开启 Demo 开发视角" : "已关闭 Demo 开发视角，Demo 标记与队列已隐藏");
  };

  document.getElementById("btnToggleQueueCollapse").onclick = () => {
    state.demoQueueCollapsed = !state.demoQueueCollapsed;
    saveState();
    applyDemoMode();
  };

  // ==================== Demo 队列操作、筛选与拖拽排序 ====================
  function ensureItemNote(targetType, targetId) {
    const key = `${targetType}:${targetId}`;
    if (!demoData.itemNotes[key]) {
      demoData.itemNotes[key] = { devStatus: "none", nodeDemoNote: "" };
    }
    return demoData.itemNotes[key];
  }

  function upsertDemoQueueItem(targetType, targetId, patch = {}) {
    const n = targetType === "tech" ? techMap.get(targetId) : null;
    const title = patch.targetTitle || (n ? n.title : targetId);
    const era = patch.era || (n ? n.era : "era4");
    const noteObj = ensureItemNote(targetType, targetId);

    let existing = demoData.queue.find(x => x.targetType === targetType && x.targetId === targetId);
    if (!existing) {
      existing = {
        id: `dq_${targetType}_${targetId}_${Date.now()}`,
        targetType,
        targetId,
        targetTitle: title,
        era,
        devStatus: patch.devStatus || (noteObj.devStatus !== "none" ? noteObj.devStatus : "queued"),
        queueNote: patch.queueNote !== undefined ? patch.queueNote : "",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      // 新入列默认加在队列末尾（按优先级顺序排）
      demoData.queue.push(existing);
    } else {
      if (patch.devStatus) existing.devStatus = patch.devStatus;
      if (patch.queueNote !== undefined) existing.queueNote = patch.queueNote;
      existing.updatedAt = new Date().toISOString();
    }

    noteObj.devStatus = existing.devStatus;
    saveState();
    refreshTechVisuals();
    renderDemoQueue();
    if (selectedTechId === targetId && targetType === "tech") {
      syncInspectorDemoFields(targetId);
    }
  }

  function setItemDevStatus(targetType, targetId, devStatus, title = "", era = "era4") {
    const noteObj = ensureItemNote(targetType, targetId);
    noteObj.devStatus = devStatus;
    const existing = demoData.queue.find(x => x.targetType === targetType && x.targetId === targetId);
    if (existing) {
      existing.devStatus = devStatus;
      existing.updatedAt = new Date().toISOString();
    } else if (devStatus === "queued" || devStatus === "developed" || devStatus === "no_need") {
      const n = targetType === "tech" ? techMap.get(targetId) : null;
      demoData.queue.push({
        id: `dq_${targetType}_${targetId}_${Date.now()}`,
        targetType,
        targetId,
        targetTitle: title || (n ? n.title : targetId),
        era: era || (n ? n.era : "era4"),
        devStatus,
        queueNote: "",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
    }
    saveState();
    refreshTechVisuals();
    renderDemoQueue();
    if (selectedTechId === targetId && targetType === "tech") {
      syncInspectorDemoFields(targetId);
    }
  }

  function removeFromDemoQueue(targetType, targetId) {
    demoData.queue = demoData.queue.filter(x => !(x.targetType === targetType && x.targetId === targetId));
    const noteObj = ensureItemNote(targetType, targetId);
    noteObj.devStatus = "none";
    saveState();
    refreshTechVisuals();
    renderDemoQueue();
    if (selectedTechId === targetId && targetType === "tech") {
      syncInspectorDemoFields(targetId);
    }
    showToast("已从 Demo 队列移除");
  }

  function moveQueueItemById(fromId, toId, insertAfter = false) {
    if (!fromId || !toId || fromId === toId) return;
    const fromIdx = demoData.queue.findIndex(x => x.id === fromId);
    if (fromIdx === -1) return;
    const [moved] = demoData.queue.splice(fromIdx, 1);
    let toIdx = demoData.queue.findIndex(x => x.id === toId);
    if (toIdx === -1) {
      demoData.queue.push(moved);
    } else {
      if (insertAfter) toIdx += 1;
      demoData.queue.splice(toIdx, 0, moved);
    }
    moved.updatedAt = new Date().toISOString();
    saveState();
    renderDemoQueue();
  }

  function stepMoveVisibleItem(itemId, dir) {
    const filter = document.getElementById("demoQueueFilter")?.value || "queued";
    const visibleIds = demoData.queue
      .filter(x => filter === "all" || x.devStatus === filter)
      .map(x => x.id);
    const vIdx = visibleIds.indexOf(itemId);
    if (vIdx === -1) return;
    const targetVIdx = vIdx + dir;
    if (targetVIdx < 0 || targetVIdx >= visibleIds.length) return;
    moveQueueItemById(itemId, visibleIds[targetVIdx], dir > 0);
  }

  function syncInspectorDemoFields(techId) {
    if (!state.demoMode || !techId) return;
    const noteObj = ensureItemNote("tech", techId);
    const inQueue = demoData.queue.find(x => x.targetType === "tech" && x.targetId === techId);
    const curStatus = inQueue ? inQueue.devStatus : noteObj.devStatus;

    const dNoteEl = document.getElementById("inspDemoNote");
    if (dNoteEl) dNoteEl.value = noteObj.nodeDemoNote || "";

    document.getElementById("btnInspAddQueue")?.classList.toggle("active", !!inQueue && curStatus === "queued");
    document.getElementById("btnInspMarkDev")?.classList.toggle("active", curStatus === "developed");
    document.getElementById("btnInspMarkSkip")?.classList.toggle("active", curStatus === "no_need");
  }

  document.getElementById("btnInspAddQueue")?.addEventListener("click", () => {
    if (!selectedTechId) return;
    upsertDemoQueueItem("tech", selectedTechId, { devStatus: "queued" });
    showToast("已添加到 Demo 队列");
  });
  document.getElementById("btnInspMarkDev")?.addEventListener("click", () => {
    if (!selectedTechId) return;
    setItemDevStatus("tech", selectedTechId, "developed");
    showToast("已标记为：已开发");
  });
  document.getElementById("btnInspMarkSkip")?.addEventListener("click", () => {
    if (!selectedTechId) return;
    setItemDevStatus("tech", selectedTechId, "no_need");
    showToast("已标记为：不需要开发");
  });
  document.getElementById("btnInspRemQueue")?.addEventListener("click", () => {
    if (!selectedTechId) return;
    removeFromDemoQueue("tech", selectedTechId);
  });
  document.getElementById("inspDemoNote")?.addEventListener("input", (e) => {
    if (!selectedTechId || !state.demoMode) return;
    const noteObj = ensureItemNote("tech", selectedTechId);
    noteObj.nodeDemoNote = e.target.value;
    saveState();
  });

  document.getElementById("btnAddCurrentToQueue")?.addEventListener("click", () => {
    if (!selectedTechId) return showToast("请先在画布点击选择一个科技节点");
    upsertDemoQueueItem("tech", selectedTechId, { devStatus: "queued" });
    showToast("已将当前选定节点加入 Demo 队列");
  });

  document.getElementById("btnClearNoNeed")?.addEventListener("click", () => {
    const before = demoData.queue.length;
    demoData.queue = demoData.queue.filter(x => x.devStatus !== "no_need");
    saveState();
    renderDemoQueue();
    refreshTechVisuals();
    showToast(`已清理 ${before - demoData.queue.length} 条“不需要开发”项`);
  });

  document.getElementById("demoQueueFilter")?.addEventListener("change", renderDemoQueue);

  let draggingQueueId = null;

  function renderDemoQueue() {
    const badge = document.getElementById("demoQueueBadge");
    const listEl = document.getElementById("demoQueueList");
    if (!badge || !listEl) return;

    const filter = document.getElementById("demoQueueFilter")?.value || "queued";
    const queuedCount = demoData.queue.filter(x => x.devStatus === "queued").length;
    badge.textContent = filter === "queued" ? `${queuedCount}/${demoData.queue.length}` : demoData.queue.length;

    if (!state.demoMode) {
      listEl.innerHTML = "";
      return;
    }

    const items = demoData.queue.filter(x => filter === "all" || x.devStatus === filter);

    if (!items.length) {
      const emptyHint = filter === "queued"
        ? "当前【待开发队列】为空（已开发与无需开发项已自动隐藏，可在上方筛选框切换查看）。"
        : "当前筛选条件下暂无记录。";
      listEl.innerHTML = `<div class="demo-empty-tip">${emptyHint}<br/>点击科技节点即可加入队列、拖拽调整优先级并写批注。</div>`;
      return;
    }

    listEl.innerHTML = items.map((item, idx) => {
      const stClass = `st-${item.devStatus || "queued"}`;
      const stText = DEV_STATUS_LABEL[item.devStatus] || "待开发（队列中）";
      const escapedNote = (item.queueNote || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const prioTag = item.devStatus === "queued" ? `<span class="demo-prio-badge" title="当前开发优先级顺位">#${idx + 1}</span>` : "";
      return `
        <div class="demo-q-item" data-qid="${item.id}" draggable="true">
          <div class="demo-q-item-top">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;flex:1;">
              <span class="demo-drag-handle" title="按住上下拖拽调整开发优先级">☰</span>
              ${prioTag}
              <span class="demo-q-name" data-locate-type="${item.targetType}" data-locate-id="${item.targetId}" title="点击在科技树定位" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${item.targetTitle}</span>
            </div>
            <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
              <div class="demo-order-btns" title="微调优先级顺位">
                <button class="demo-order-btn" data-move-up="${item.id}">↑</button>
                <button class="demo-order-btn" data-move-down="${item.id}">↓</button>
              </div>
              <span class="demo-q-status-tag ${stClass}">${stText}</span>
            </div>
          </div>
          <div class="demo-q-btns">
            <button class="action-btn small ${item.devStatus === "queued" ? "primary" : ""}" data-qst="${item.id}" data-val="queued">队列中</button>
            <button class="action-btn small ${item.devStatus === "developed" ? "primary" : ""}" data-qst="${item.id}" data-val="developed">✅ 已开发</button>
            <button class="action-btn small ${item.devStatus === "no_need" ? "primary" : ""}" data-qst="${item.id}" data-val="no_need">🚫 不需要开发</button>
            <button class="action-btn small danger" data-qdel="${item.id}">移除</button>
          </div>
          <textarea class="demo-q-note-input" data-qnote="${item.id}" placeholder="在 Demo 队列中对该项进行批注（如：优先做网格原型 / 暂缓）...">${escapedNote}</textarea>
        </div>
      `;
    }).join("");

    // 绑定桌面端 HTML5 Drag & Drop 排序
    listEl.querySelectorAll(".demo-q-item").forEach(card => {
      const qid = card.dataset.qid;

      card.addEventListener("dragstart", e => {
        if (e.target && (e.target.tagName === "TEXTAREA" || e.target.tagName === "BUTTON")) {
          e.preventDefault();
          return;
        }
        draggingQueueId = qid;
        card.classList.add("dragging-item");
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", qid);
        }
      });

      card.addEventListener("dragend", () => {
        draggingQueueId = null;
        listEl.querySelectorAll(".demo-q-item").forEach(c => {
          c.classList.remove("dragging-item", "drag-over-top", "drag-over-bottom");
        });
      });

      card.addEventListener("dragover", e => {
        e.preventDefault();
        if (!draggingQueueId || draggingQueueId === qid) return;
        const rect = card.getBoundingClientRect();
        const isAfter = (e.clientY - rect.top) > rect.height * 0.5;
        card.classList.toggle("drag-over-top", !isAfter);
        card.classList.toggle("drag-over-bottom", isAfter);
      });

      card.addEventListener("dragleave", () => {
        card.classList.remove("drag-over-top", "drag-over-bottom");
      });

      card.addEventListener("drop", e => {
        e.preventDefault();
        const fromId = draggingQueueId || (e.dataTransfer && e.dataTransfer.getData("text/plain"));
        const rect = card.getBoundingClientRect();
        const isAfter = (e.clientY - rect.top) > rect.height * 0.5;
        card.classList.remove("drag-over-top", "drag-over-bottom");
        if (fromId && fromId !== qid) {
          moveQueueItemById(fromId, qid, isAfter);
          showToast("已调整 Demo 开发优先级");
        }
      });

      // 移动端手柄触摸上下拖拽排序
      const handle = card.querySelector(".demo-drag-handle");
      if (handle) {
        let touchDragActive = false;
        let lastTargetId = null;
        let lastAfter = false;

        handle.addEventListener("touchstart", e => {
          e.stopPropagation();
          touchDragActive = true;
          draggingQueueId = qid;
          card.classList.add("dragging-item");
        }, { passive: true });

        handle.addEventListener("touchmove", e => {
          if (!touchDragActive) return;
          e.preventDefault();
          e.stopPropagation();
          const touch = e.touches[0];
          const elUnder = document.elementFromPoint(touch.clientX, touch.clientY);
          const targetCard = elUnder && elUnder.closest(".demo-q-item");
          listEl.querySelectorAll(".demo-q-item").forEach(c => c.classList.remove("drag-over-top", "drag-over-bottom"));
          if (targetCard && targetCard.dataset.qid !== qid) {
            const rect = targetCard.getBoundingClientRect();
            lastTargetId = targetCard.dataset.qid;
            lastAfter = (touch.clientY - rect.top) > rect.height * 0.5;
            targetCard.classList.toggle("drag-over-top", !lastAfter);
            targetCard.classList.toggle("drag-over-bottom", lastAfter);
          }
        }, { passive: false });

        handle.addEventListener("touchend", e => {
          if (!touchDragActive) return;
          e.stopPropagation();
          touchDragActive = false;
          card.classList.remove("dragging-item");
          listEl.querySelectorAll(".demo-q-item").forEach(c => c.classList.remove("drag-over-top", "drag-over-bottom"));
          if (lastTargetId && lastTargetId !== qid) {
            moveQueueItemById(qid, lastTargetId, lastAfter);
            showToast("已调整 Demo 开发优先级");
          }
          lastTargetId = null;
          draggingQueueId = null;
        });
      }
    });

    listEl.querySelectorAll("[data-move-up]").forEach(btn => {
      btn.onclick = () => stepMoveVisibleItem(btn.dataset.moveUp, -1);
    });
    listEl.querySelectorAll("[data-move-down]").forEach(btn => {
      btn.onclick = () => stepMoveVisibleItem(btn.dataset.moveDown, 1);
    });

    listEl.querySelectorAll("[data-locate-id]").forEach(el => {
      el.onclick = () => {
        if (el.dataset.locateType === "tech" && techMap.has(el.dataset.locateId)) {
          selectTech(el.dataset.locateId);
          const n = techMap.get(el.dataset.locateId);
          const rect = viewport.getBoundingClientRect();
          panX = rect.width * 0.42 - (n.x + 113) * scale;
          panY = rect.height * 0.42 - (n.y + 38) * scale;
          applyTransform();
        }
      };
    });

    listEl.querySelectorAll("[data-qst]").forEach(btn => {
      btn.onclick = () => {
        const it = demoData.queue.find(x => x.id === btn.dataset.qst);
        if (!it) return;
        it.devStatus = btn.dataset.val;
        it.updatedAt = new Date().toISOString();
        ensureItemNote(it.targetType, it.targetId).devStatus = it.devStatus;
        saveState();
        refreshTechVisuals();
        renderDemoQueue();
        if (selectedTechId === it.targetId) syncInspectorDemoFields(it.targetId);
      };
    });

    listEl.querySelectorAll("[data-qdel]").forEach(btn => {
      btn.onclick = () => {
        const idx = demoData.queue.findIndex(x => x.id === btn.dataset.qdel);
        if (idx === -1) return;
        const removed = demoData.queue.splice(idx, 1)[0];
        ensureItemNote(removed.targetType, removed.targetId).devStatus = "none";
        saveState();
        refreshTechVisuals();
        renderDemoQueue();
        if (selectedTechId === removed.targetId) syncInspectorDemoFields(removed.targetId);
      };
    });

    listEl.querySelectorAll("[data-qnote]").forEach(ta => {
      ta.oninput = () => {
        const it = demoData.queue.find(x => x.id === ta.dataset.qnote);
        if (!it) return;
        it.queueNote = ta.value;
        it.updatedAt = new Date().toISOString();
        saveState();
      };
    });
  }

  // 增强科技节点渲染与视觉刷新，使其在 Demo 视角下显示队列状态角标
  const _origRenderTechTree = renderTechTree;
  renderTechTree = function () {
    _origRenderTechTree();
    window.TECH_NODES.forEach(n => {
      const el = nodeEls.get(n.id);
      if (el && !el.querySelector(".demo-node-pill")) {
        const pill = document.createElement("div");
        pill.className = "demo-node-pill demo-only";
        el.appendChild(pill);
      }
    });
    refreshTechVisuals();
  };

  const _origRefreshTechVisuals = refreshTechVisuals;
  refreshTechVisuals = function () {
    _origRefreshTechVisuals();
    const isDemo = !!state.demoMode;
    const qMap = new Map(demoData.queue.filter(x => x.targetType === "tech").map(x => [x.targetId, x]));

    window.TECH_NODES.forEach(n => {
      const el = nodeEls.get(n.id);
      if (!el) return;
      el.classList.remove("demo-queued", "demo-developed", "demo-no-need");
      const pill = el.querySelector(".demo-node-pill");
      if (!isDemo) {
        if (pill) pill.textContent = "";
        return;
      }
      const qItem = qMap.get(n.id);
      const nNote = demoData.itemNotes[`tech:${n.id}`];
      const st = qItem ? qItem.devStatus : (nNote && nNote.devStatus !== "none" ? nNote.devStatus : null);
      if (st === "queued") {
        el.classList.add("demo-queued");
        if (pill) { pill.className = "demo-node-pill demo-only st-queued"; pill.textContent = "队列中"; }
      } else if (st === "developed") {
        el.classList.add("demo-developed");
        if (pill) { pill.className = "demo-node-pill demo-only st-developed"; pill.textContent = "已开发"; }
      } else if (st === "no_need") {
        el.classList.add("demo-no-need");
        if (pill) { pill.className = "demo-node-pill demo-only st-no_need"; pill.textContent = "无需开发"; }
      } else if (pill) {
        pill.textContent = "";
      }
    });
  };

  const _origSelectTech = selectTech;
  selectTech = function (id) {
    _origSelectTech(id);
    if (state.demoMode) {
      syncInspectorDemoFields(id);
    }
  };

  // ==================== 独立持久化文件预览 / 授权直写 / 下载 / 导入弹窗 ====================
  let activePersistTab = "delta"; // "delta" | "demo"

  function refreshPersistModal() {
    persistSeparateFiles();
    const preview = document.getElementById("persistFilePreview");
    const summary = document.getElementById("persistFileSummary");
    const btnDelta = document.getElementById("btnTabDeltaFile");
    const btnDemo = document.getElementById("btnTabDemoFile");
    if (!preview || !summary) return;

    btnDelta?.classList.toggle("active", activePersistTab === "delta");
    btnDemo?.classList.toggle("active", activePersistTab === "demo");

    if (activePersistTab === "delta") {
      const payload = buildDeltaFilePayload();
      const cnt =
        Object.keys(payload.eraNotes).length +
        (payload.regimeGlobalNote ? 1 : 0) +
        Object.keys(payload.techNotes).length +
        Object.keys(payload.regimeNotes).length +
        Object.keys(payload.resNotes).length +
        payload.customResources.length;
      const boundTip = localDeltaFileHandle ? "【已绑定本地文件自动直写】" : "【浏览器持久化中 · 可点击下方关联同目录 JSON】";
      summary.textContent = `文件：persistent_delta_data.json ${boundTip}（共 ${cnt} 项增量改动）`;
      preview.value = JSON.stringify(payload, null, 2);
    } else {
      const boundTip = localDemoFileHandle ? "【已绑定本地文件自动直写】" : "【浏览器持久化中 · 可点击下方关联同目录 JSON】";
      summary.textContent = `文件：demo_queue_data.json ${boundTip}（共 ${demoData.queue.length} 项队列记录）`;
      preview.value = JSON.stringify(demoData, null, 2);
    }
  }

  document.getElementById("btnBindLocalJson")?.addEventListener("click", async () => {
    if (!window.showOpenFilePicker) {
      showToast("当前浏览器不支持直接覆写硬盘文件，已自动为你下载 JSON 文件");
      document.getElementById("btnDownloadPersistFile")?.click();
      return;
    }
    try {
      const isDemo = activePersistTab === "demo";
      const [handle] = await window.showOpenFilePicker({
        multiple: false,
        types: [{
          description: "JSON 数据文件",
          accept: { "application/json": [".json"] }
        }]
      });
      if (!handle) return;
      if (isDemo) {
        localDemoFileHandle = handle;
      } else {
        localDeltaFileHandle = handle;
      }
      persistSeparateFiles();
      refreshPersistModal();
      showToast(`已成功关联本地文件「${handle.name}」，后续修改将自动覆写该文件！`);
    } catch (e) {
      if (e && e.name !== "AbortError") {
        showToast("关联本地文件取消或未授权");
      }
    }
  });

  document.getElementById("btnPersistFiles")?.addEventListener("click", () => {
    refreshPersistModal();
    document.getElementById("persistFilesModal").classList.remove("hidden");
  });
  document.getElementById("btnExportDemoFile")?.addEventListener("click", () => {
    activePersistTab = "demo";
    refreshPersistModal();
    document.getElementById("persistFilesModal").classList.remove("hidden");
  });
  document.getElementById("btnTabDeltaFile")?.addEventListener("click", () => {
    activePersistTab = "delta";
    refreshPersistModal();
  });
  document.getElementById("btnTabDemoFile")?.addEventListener("click", () => {
    activePersistTab = "demo";
    refreshPersistModal();
  });

  document.getElementById("btnDownloadPersistFile")?.addEventListener("click", () => {
    persistSeparateFiles();
    const isDemo = activePersistTab === "demo";
    const content = isDemo
      ? JSON.stringify(demoData, null, 2)
      : JSON.stringify(buildDeltaFilePayload(), null, 2);
    const fname = isDemo ? "demo_queue_data.json" : "persistent_delta_data.json";
    const blob = new Blob([content], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = fname;
    a.click();
    showToast("已保存导出独立文件：" + fname);
  });

  document.getElementById("btnApplyPersistText")?.addEventListener("click", () => {
    try {
      const parsed = JSON.parse(document.getElementById("persistFilePreview").value);
      if (activePersistTab === "delta") {
        if (parsed.eraNotes) state.eraNotes = Object.assign({ theory: "", era1: "", era2: "", era3: "", era4: "" }, parsed.eraNotes);
        if (parsed.regimeGlobalNote !== undefined) state.regimeGlobalNote = parsed.regimeGlobalNote;
        if (parsed.techNotes) state.techNotes = parsed.techNotes;
        if (parsed.regimeNotes) state.regimeNotes = parsed.regimeNotes;
        if (parsed.resNotes) state.resNotes = parsed.resNotes;
        if (Array.isArray(parsed.customResources)) state.customResources = parsed.customResources;
        saveState();
        refreshTechVisuals();
        renderRegimes();
        initResFilters();
        renderResources();
        refreshPersistModal();
        showToast("已更新并持久化增量修改文件 (persistent_delta_data.json)");
      } else {
        demoData.queue = Array.isArray(parsed.queue) ? parsed.queue : [];
        demoData.itemNotes = parsed.itemNotes || {};
        saveState();
        renderDemoQueue();
        refreshTechVisuals();
        refreshPersistModal();
        showToast("已更新并持久化 Demo 队列文件 (demo_queue_data.json)");
      }
    } catch (e) {
      showToast("JSON 格式错误，无法保存");
    }
  });


  // ==================== v19: 调用 Android/系统本地文件管理器多选恢复 & 手机端一键导出最新 JSON ====================
  function applyDeltaObject(parsed) {
    if (parsed.eraNotes) {
      state.eraNotes = Object.assign({ theory: "", era1: "", era2: "", era3: "", era4: "" }, parsed.eraNotes);
    }
    if (parsed.regimeGlobalNote !== undefined) state.regimeGlobalNote = parsed.regimeGlobalNote;
    if (parsed.techNotes) state.techNotes = Object.assign({}, state.techNotes, parsed.techNotes);
    if (parsed.regimeNotes) state.regimeNotes = Object.assign({}, state.regimeNotes, parsed.regimeNotes);
    if (parsed.resNotes) state.resNotes = Object.assign({}, state.resNotes, parsed.resNotes);
    if (Array.isArray(parsed.customResources)) {
      const existingIds = new Set((state.customResources || []).map(x => x.id));
      parsed.customResources.forEach(cr => {
        if (cr && cr.id && !existingIds.has(cr.id)) {
          state.customResources.push(cr);
        }
      });
    }
    if (parsed.activeRegime) state.activeRegime = parsed.activeRegime;
  }

  function applyDemoObject(parsed) {
    if (Array.isArray(parsed.queue)) {
      demoData.queue = parsed.queue;
    }
    if (parsed.itemNotes && typeof parsed.itemNotes === "object") {
      demoData.itemNotes = Object.assign({}, demoData.itemNotes, parsed.itemNotes);
    }
  }

  async function handleMultiJsonFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    let restoredDelta = 0;
    let restoredDemo = 0;
    let restoredFull = 0;
    let failedCount = 0;

    for (const file of files) {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== "object") {
          failedCount++;
          continue;
        }

        const fname = (file.name || "").toLowerCase();
        const declaredName = (parsed.fileName || "").toLowerCase();

        // 自动识别文件类型：Demo 队列文件 / 增量修改文件 / 全量备份文件
        if (
          declaredName.includes("demo_queue") ||
          fname.includes("demo_queue") ||
          (Array.isArray(parsed.queue) && !parsed.techNotes && !parsed.resNotes)
        ) {
          applyDemoObject(parsed);
          restoredDemo++;
        } else if (
          declaredName.includes("persistent_delta") ||
          fname.includes("persistent_delta") ||
          parsed.techNotes ||
          parsed.resNotes ||
          parsed.eraNotes ||
          parsed.regimeNotes
        ) {
          applyDeltaObject(parsed);
          // 如果全量备份里同时带了 demoData，也一并恢复
          if (parsed.demoData) applyDemoObject(parsed.demoData);
          restoredDelta++;
          if (parsed.theme) restoredFull++;
        } else {
          failedCount++;
        }
      } catch (err) {
        console.warn("Failed to parse JSON file:", file.name, err);
        failedCount++;
      }
    }

    if (restoredDelta > 0 || restoredDemo > 0) {
      // 同步界面输入框
      document.querySelectorAll("[data-eranote]").forEach(ta => {
        ta.value = state.eraNotes[ta.dataset.eranote] || "";
      });
      saveState();
      refreshTechVisuals();
      renderRegimes();
      initResFilters();
      renderResources();
      if (restoredDemo > 0 && !state.demoMode) {
        state.demoMode = true;
        saveState();
      }
      applyDemoMode();
      if (!document.getElementById("persistFilesModal").classList.contains("hidden")) {
        refreshPersistModal();
      }

      const parts = [];
      if (restoredDelta > 0) parts.push(`增量批注数据(${restoredDelta}份)`);
      if (restoredDemo > 0) parts.push(`Demo队列数据(${restoredDemo}份)`);
      showToast(`✅ 成功导入并恢复：${parts.join(" + ")}`);
    } else if (failedCount > 0) {
      showToast("⚠️ 未识别到有效的科技树或 Demo 队列 JSON 文件");
    }
  }

  function triggerDownloadJson(filename, payloadObj) {
    const content = JSON.stringify(payloadObj, null, 2);
    const blob = new Blob([content], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 200);
  }

  function exportLatestBothJsonFiles() {
    persistSeparateFiles();
    const deltaPayload = buildDeltaFilePayload();
    triggerDownloadJson("persistent_delta_data.json", deltaPayload);

    // 手机浏览器连续下载两个文件时，稍作 350ms 间隔防止第二个下载被拦截
    setTimeout(() => {
      triggerDownloadJson("demo_queue_data.json", demoData);
    }, 350);

    showToast("⬇️ 已导出最新 persistent_delta_data.json 与 demo_queue_data.json");
  }

  const multiFileInput = document.getElementById("multiJsonFileInput");
  if (multiFileInput) {
    multiFileInput.addEventListener("change", async (e) => {
      if (e.target.files && e.target.files.length > 0) {
        await handleMultiJsonFiles(e.target.files);
        e.target.value = "";
      }
    });
  }

  function openSystemFilePicker() {
    if (multiFileInput) {
      multiFileInput.value = "";
      multiFileInput.click();
    }
  }

  document.getElementById("btnQuickImportJson")?.addEventListener("click", openSystemFilePicker);
  document.getElementById("btnModalPickMultiJson")?.addEventListener("click", openSystemFilePicker);
  document.getElementById("btnQuickExportLatestJson")?.addEventListener("click", exportLatestBothJsonFiles);
  document.getElementById("btnModalExportBothJson")?.addEventListener("click", exportLatestBothJsonFiles);


  // ==================== 启动初始化 ====================
  document.getElementById("brandLogo").innerHTML = window.ICONS.brand;
  applyTheme();
  applyDeviceMode();
  renderTechTree();
  applyTransform();
  renderRegimes();
  initResFilters();
  renderResources();
  updateDiffBadge();
  persistSeparateFiles();
  applyDemoMode();
})();
