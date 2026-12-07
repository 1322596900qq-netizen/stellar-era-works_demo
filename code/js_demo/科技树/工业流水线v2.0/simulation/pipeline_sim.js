(function (global) {
  'use strict';
  const NS = (global.EraPCB = global.EraPCB || {});

  class PipelineSim {
    constructor() {
      this.speed = 2;
      this.paused = false;
      this.layout = null;
      this.states = {};
      this.edgeStates = {};
      this.movers = [];
      this.totalProduced = 0;
      this.totalWorkers = 0;
      this.beltPhase = 0;
    }

    loadProduct(productId) {
      const def = NS.Recipes.PRODUCTS[productId] || NS.Recipes.PRODUCTS.e1_brick;
      this.layout = NS.PCBLayout.buildLayout(def);
      this.states = {};
      this.edgeStates = {};
      this.movers = [];
      this.totalProduced = 0;
      this.totalWorkers = 0;

      for (let i = 0; i < this.layout.nodes.length; i++) {
        const n = this.layout.nodes[i];
        this.totalWorkers += n.def.workers;
        const ins = {}, outs = {};
        Object.keys(n.def.inputs || {}).forEach((k) => { ins[k] = n.def.inputs[k] * 1.6; });
        Object.keys(n.def.outputs || {}).forEach((k) => { outs[k] = n.def.outputs[k] * 1.6; });
        this.states[n.id] = {
          progress: (i * 0.21) % 0.8,
          inputs: ins, outputs: outs,
          producedCount: 0,
          working: true,
          statusText: '正常作业'
        };
      }

      for (let i = 0; i < this.layout.edges.length; i++) {
        const e = this.layout.edges[i];
        this.edgeStates[e.id] = { timer: 0.2 + (i % 3) * 0.2, activeCount: 0 };
        if (e.transport !== 'rubber_belt' && e.transport !== 'pipe') {
          this.movers.push({
            edge: e, item: e.item, amount: 1.0, transport: e.transport,
            t: 0.2 + (i % 4) * 0.16, phase: i * 1.4
          });
        }
      }
    }

    boostNode(nodeId) {
      const n = this.layout && this.layout.nodeMap[nodeId];
      const st = this.states[nodeId];
      if (!n || !st) return;
      Object.keys(n.def.inputs || {}).forEach((k) => { st.inputs[k] = (st.inputs[k] || 0) + 6; });
      Object.keys(n.def.outputs || {}).forEach((k) => { st.outputs[k] = (st.outputs[k] || 0) + 4; });
    }

    update(dt) {
      if (this.paused || !this.layout) return;
      const simDt = dt * (this.speed * 0.75);
      this.beltPhase = (this.beltPhase + simDt * 0.55) % 1.0;

      // 1. Update node production
      const nodes = this.layout.nodes;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const st = this.states[n.id];
        const inKeys = Object.keys(n.def.inputs || {});
        const outKeys = Object.keys(n.def.outputs || {});

        let missing = null;
        for (let j = 0; j < inKeys.length; j++) {
          if ((st.inputs[inKeys[j]] || 0) < n.def.inputs[inKeys[j]]) { missing = inKeys[j]; break; }
        }
        let full = false;
        for (let j = 0; j < outKeys.length; j++) {
          if ((st.outputs[outKeys[j]] || 0) > 22) { full = true; break; }
        }

        if (missing) {
          st.working = false;
          const nm = NS.Recipes.ITEMS[missing] ? NS.Recipes.ITEMS[missing].name : missing;
          st.statusText = '等待来料: ' + nm;
          continue;
        }
        if (full && !n.def.isOutput) {
          st.working = false;
          st.statusText = '成品待运出';
          continue;
        }

        st.working = true;
        st.statusText = n.def.isOutput ? '成品码放打包中' : '正常加工运转';
        st.progress += simDt / n.def.cycle;

        if (st.progress >= 1.0) {
          st.progress -= 1.0;
          for (let j = 0; j < inKeys.length; j++) st.inputs[inKeys[j]] -= n.def.inputs[inKeys[j]];
          for (let j = 0; j < outKeys.length; j++) {
            const k = outKeys[j];
            st.outputs[k] = Math.min(26, (st.outputs[k] || 0) + n.def.outputs[k]);
          }
          st.producedCount += 1;
          if (n.def.isOutput) this.totalProduced += 1;
        }
      }

      // 2. Count discrete movers per edge
      const edges = this.layout.edges;
      for (let i = 0; i < edges.length; i++) this.edgeStates[edges[i].id].activeCount = 0;
      for (let i = 0; i < this.movers.length; i++) {
        const es = this.edgeStates[this.movers[i].edge.id];
        if (es) es.activeCount++;
      }

      // 3. Dispatch along edges
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const es = this.edgeStates[e.id];
        const fromSt = this.states[e.from];
        const toSt = this.states[e.to];
        es.timer -= simDt;

        if (e.transport === 'rubber_belt' || e.transport === 'pipe') {
          // Era 3 Continuous High-Speed Conveyor Belt / Pressurized Fluid Pipe!
          if (es.timer <= 0) {
            es.timer = 0.35;
            const avail = fromSt.outputs[e.item] || 0;
            if (avail >= 0.4) {
              const amt = Math.min(avail, 1.5);
              fromSt.outputs[e.item] -= amt;
              toSt.inputs[e.item] = Math.min(28, (toSt.inputs[e.item] || 0) + amt);
            }
          }
          continue;
        }

        // Era 1 & Era 2 Discrete Logistics Movers
        const maxOnEdge = e.length > 30 ? 4 : 3;
        const interval = e.transport === 'steam_rail' ? 0.85 : e.transport === 'steam_truck' ? 0.95 : e.transport === 'porter' ? 0.85 : 1.05;
        if (es.timer <= 0 && es.activeCount < maxOnEdge) {
          es.timer = interval;
          const avail = fromSt.outputs[e.item] || 0;
          const take = (e.transport === 'steam_rail' || e.transport === 'steam_truck') ? 2.4 : e.transport === 'oxcart' ? 1.8 : 1.2;
          if (avail >= 0.7) {
            const amt = Math.min(avail, take);
            fromSt.outputs[e.item] -= amt;
            this.movers.push({
              edge: e, item: e.item, amount: amt, transport: e.transport,
              t: 0, phase: Math.random() * 6.28
            });
          }
        }
      }

      // 4. Advance discrete movers
      for (let i = this.movers.length - 1; i >= 0; i--) {
        const m = this.movers[i];
        const spd = m.transport === 'steam_rail' ? 13.5 : m.transport === 'steam_truck' ? 11.8 : m.transport === 'oxcart' ? 9.5 : m.transport === 'wheelbarrow' ? 7.8 : 6.4;
        m.t += (spd * simDt) / Math.max(8, m.edge.length);
        m.phase += simDt * 9.0;
        if (m.t >= 1.0) {
          const toSt = this.states[m.edge.to];
          if (toSt) toSt.inputs[m.item] = Math.min(28, (toSt.inputs[m.item] || 0) + m.amount);
          this.movers.splice(i, 1);
        }
      }
    }
  }

  NS.PipelineSim = PipelineSim;
})(window);
