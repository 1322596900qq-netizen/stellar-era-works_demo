// 统一科技树、社会体制与资源批注工作台 v10 核心逻辑
(function () {
  const STORAGE_KEY = "tech_tree_v16_state";
  const LEGACY_KEYS = ["tech_tree_v15_state", "tech_tree_v14_state", "tech_tree_v13_state"];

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
      customResources: []
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return Object.assign(defaultState(), JSON.parse(raw));
      // 尝试平滑继承 v9 / v8 的旧批注
      for (const k of LEGACY_KEYS) {
        const legacy = localStorage.getItem(k);
        if (legacy) {
          const parsed = JSON.parse(legacy);
          const merged = Object.assign(defaultState(), parsed);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
          return merged;
        }
      }
    } catch (e) {
      console.warn("State load fallback:", e);
    }
    return defaultState();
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
        : (n.isUpdated ? `<span class="node-new-badge" style="background:#0f766e">v16改</span>` : "");
      div.innerHTML = `
        ${badgeHtml}
        <div class="node-icon-box" style="color:${color}; background:${color}1f">${window.getIcon(n.icon)}</div>
        <div class="node-content">
          <div class="node-title" title="${n.title}">${n.title}</div>
          <div class="node-sub">${n.unlocks.slice(0, 2).join(" · ")}</div>
        </div>
        <div class="node-note-dot" title="已有批注">✎</div>
      `;
      div.onclick = (e) => {
        e.stopPropagation();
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

  viewport.addEventListener("mousedown", e => {
    dragging = true;
    sx = e.clientX - panX;
    sy = e.clientY - panY;
  });
  window.addEventListener("mousemove", e => {
    if (!dragging) return;
    panX = e.clientX - sx;
    panY = e.clientY - sy;
    applyTransform();
  });
  window.addEventListener("mouseup", () => { dragging = false; });

  viewport.addEventListener("click", e => {
    if (e.target === viewport || e.target === world) {
      selectedTechId = null;
      inspector.classList.remove("open");
      refreshTechVisuals();
    }
  });

  viewport.addEventListener("wheel", e => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const ns = Math.min(1.5, Math.max(0.28, scale * factor));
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
        <div class="regime-kv"><b>前置条件：</b>${r.prereq}</div>
        <div class="regime-kv"><b>核心规则：</b>${r.rules}</div>
        <div class="regime-kv"><b>AI 性格：</b>${r.aiBehavior}</div>
        <div class="regime-kv"><b>终局路径：</b>${r.endgame}</div>
        <textarea data-regnote="${r.id}" placeholder="填写对该社会体制的批注或调整建议...">${note}</textarea>
      `;
      grid.appendChild(card);
    });

    grid.querySelectorAll("[data-activate]").forEach(btn => {
      btn.onclick = () => {
        state.activeRegime = btn.dataset.activate;
        saveState();
        renderRegimes();
        showToast("已模拟切换至：" + window.REGIMES.find(x => x.id === state.activeRegime).name);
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
        : (r.isNew ? `<span class="res-new-tag">v16新</span>` : "");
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
    lines.push(`# 统一科技树、社会体制与资源批注（v16 ${mode === "delta" ? "增量导出" : "全量导出"}）`);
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
    a.download = "tech_tree_v16_backup.json";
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

  // ==================== 启动初始化 ====================
  document.getElementById("brandLogo").innerHTML = window.ICONS.brand;
  applyTheme();
  renderTechTree();
  applyTransform();
  renderRegimes();
  initResFilters();
  renderResources();
  updateDiffBadge();
})();
