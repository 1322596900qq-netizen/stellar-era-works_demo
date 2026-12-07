(function (global) {
  'use strict';
  const NS = (global.EraPCB = global.EraPCB || {});

  const PCBLayout = {
    COL_SPACING: 19.0,
    ROW_SPACING: 14.5,

    buildLayout(productDef) {
      const nodes = productDef.nodes;
      const edges = productDef.edges;

      let minC = 99, maxC = -99, minR = 99, maxR = -99;
      for (let i = 0; i < nodes.length; i++) {
        if (nodes[i].col < minC) minC = nodes[i].col;
        if (nodes[i].col > maxC) maxC = nodes[i].col;
        if (nodes[i].row < minR) minR = nodes[i].row;
        if (nodes[i].row > maxR) maxR = nodes[i].row;
      }
      const midC = (minC + maxC) * 0.5;
      const midR = (minR + maxR) * 0.5;

      const placedNodes = [];
      const nodeMap = {};
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const x = (n.col - midC) * this.COL_SPACING;
        const z = (n.row - midR) * this.ROW_SPACING;
        const padW = n.isOutput ? 10.6 : 9.4;
        const padD = n.isOutput ? 8.8 : 7.8;
        const pNode = {
          id: n.id, def: n, col: n.col, row: n.row,
          x, y: 0.0, z, padW, padD,
          inPortX: x - padW * 0.5,
          outPortX: x + padW * 0.5,
          inSlots: [], outSlots: []
        };
        placedNodes.push(pNode);
        nodeMap[n.id] = pNode;
      }

      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        if (nodeMap[e.from]) nodeMap[e.from].outSlots.push(i);
        if (nodeMap[e.to]) nodeMap[e.to].inSlots.push(i);
      }
      for (let i = 0; i < placedNodes.length; i++) {
        const pn = placedNodes[i];
        pn.outSlots.sort((a, b) => nodeMap[edges[a].to].z - nodeMap[edges[b].to].z);
        pn.inSlots.sort((a, b) => nodeMap[edges[a].from].z - nodeMap[edges[b].from].z);
      }

      const placedEdges = [];
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const a = nodeMap[e.from], b = nodeMap[e.to];
        if (!a || !b) continue;

        const outIdx = a.outSlots.indexOf(i), outCount = a.outSlots.length;
        const outZOff = outCount > 1 ? ((outIdx / (outCount - 1)) - 0.5) * 3.4 : 0;
        const inIdx = b.inSlots.indexOf(i), inCount = b.inSlots.length;
        const inZOff = inCount > 1 ? ((inIdx / (inCount - 1)) - 0.5) * 3.4 : 0;

        const sx = a.outPortX, sz = a.z + outZOff;
        const ex = b.inPortX, ez = b.z + inZOff;
        const y = 0.08;

        let pts;
        if (Math.abs(sz - ez) < 0.25) {
          pts = [{ x: sx, y, z: sz }, { x: ex, y, z: ez }];
        } else {
          const bendRatio = e.bendMode === 'vh' ? 0.34 : 0.64;
          const midX = sx + (ex - sx) * bendRatio;
          pts = [
            { x: sx,   y, z: sz },
            { x: midX, y, z: sz },
            { x: midX, y, z: ez },
            { x: ex,   y, z: ez }
          ];
        }

        placedEdges.push({
          id: 'edge_' + i,
          from: e.from, to: e.to,
          item: e.item,
          transport: e.transport || 'porter',
          points: pts,
          length: NS.Math3D.polylineLength(pts)
        });
      }

      const spanW = (maxC - minC + 1) * this.COL_SPACING + 26;
      const spanD = (maxR - minR + 1) * this.ROW_SPACING + 24;

      return {
        product: productDef,
        nodes: placedNodes,
        nodeMap,
        edges: placedEdges,
        bounds: { halfW: Math.max(46, spanW * 0.5), halfD: Math.max(28, spanD * 0.5) }
      };
    }
  };

  NS.PCBLayout = PCBLayout;
})(window);
