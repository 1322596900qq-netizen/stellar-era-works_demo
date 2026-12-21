// 交互式铁路铺设器：支持「自由光轨」与「RailSketch 手绘拟合与桥隧体检」双模式切换
// 包含现实曲率坡度校验、跨水自动高架桥/穿山自动隧道预览、3D彩色工程虚影与移动端确认流
window.SteamRail = window.SteamRail || {};

(function () {
  const CFG = window.SteamRail.CONFIG;

  // Ramer-Douglas-Peucker 折线抽稀（用于 RailSketch 手绘轨迹拟合）
  function rdpSimplify(pts, eps) {
    if (pts.length <= 2) return pts.slice();
    const first = pts[0];
    const last = pts[pts.length - 1];
    const dx = last.x - first.x;
    const dz = last.z - first.z;
    const lenSq = dx * dx + dz * dz;
    let maxD = -1;
    let idx = -1;
    for (let i = 1; i < pts.length - 1; i++) {
      let d;
      if (lenSq < 1e-6) {
        d = Math.hypot(pts[i].x - first.x, pts[i].z - first.z);
      } else {
        const t = Math.max(0, Math.min(1, ((pts[i].x - first.x) * dx + (pts[i].z - first.z) * dz) / lenSq));
        const px = first.x + t * dx;
        const pz = first.z + t * dz;
        d = Math.hypot(pts[i].x - px, pts[i].z - pz);
      }
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > eps && idx > 0) {
      const left = rdpSimplify(pts.slice(0, idx + 1), eps);
      const right = rdpSimplify(pts.slice(idx), eps);
      return left.slice(0, -1).concat(right);
    }
    return [first, last];
  }

  class TrackBuilder {
    constructor(scene, camera, terrain, railNet, uiCallbacks) {
      this.scene = scene;
      this.camera = camera;
      this.terrain = terrain;
      this.railNet = railNet;
      this.ui = uiCallbacks;

      this.buildMode = 'free';   // 'free' (自由光轨) | 'railsketch' (RailSketch 手绘拟合与桥隧体检)
      this.tool = 'view';        // 'view' | 'straight' | 'curve' | 'demolish'
      this.doubleLane = true;    // 默认单向双光轨（一进一出并行）
      this.flipDir = false;      // 是否反转单向方向
      this.bendBias = 0;         // 0=自动, 1=左弯, -1=右弯
      this.isMobileMode = true;  // 默认移动端模式（更大吸附半径）

      this.startAnchor = null;   // { x, z, node, tangent }
      this.pendingEnd = null;    // 移动端第二点待确认预览
      this.sketchPoints = [];    // RailSketch 多点拟合草图点列
      this.lastValidation = null;

      this.raycaster = new THREE.Raycaster();
      this.previewGroup = new THREE.Group();
      this.previewGroup.name = 'BuilderPreview';
      this.scene.add(this.previewGroup);

      const ringGeo = new THREE.RingGeometry(1.4, 2.2, 24);
      ringGeo.rotateX(-Math.PI / 2);
      this.cursorRing = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color: 0x38e8ff, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
      );
      this.cursorRing.visible = false;
      this.scene.add(this.cursorRing);

      this.startRing = new THREE.Mesh(
        new THREE.RingGeometry(1.6, 2.5, 24).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x5be38b, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
      );
      this.startRing.visible = false;
      this.scene.add(this.startRing);
    }

    setBuildMode(mode) {
      this.buildMode = mode === 'railsketch' ? 'railsketch' : 'free';
      this.cancelStart();
      if (this.tool === 'straight' || this.tool === 'curve') {
        this.setTool(this.tool);
      }
    }

    isSketchMode() {
      return this.buildMode === 'railsketch';
    }

    setTool(tool) {
      this.tool = tool;
      this.cancelStart();
      this.cursorRing.visible = (tool === 'straight' || tool === 'curve');
      if (tool === 'view') {
        this.ui.hideTelemetry();
      } else if (tool === 'demolish') {
        this.ui.showTelemetry('点击任意「自建铁轨」即可拆除', 'neutral');
      } else if (this.isSketchMode()) {
        this.ui.showTelemetry('✏️ RailSketch 桥隧体检模式：可直跨湖泊自动建高架桥、直穿山岭建隧道！点击起点开始', 'neutral');
      } else {
        const modeTxt = tool === 'straight' ? '直轨' : '弯轨';
        this.ui.showTelemetry(`自由光轨 · ${modeTxt}：点击车站喉区节点或平地设置起点`, 'neutral');
      }
    }

    cancelStart() {
      this.startAnchor = null;
      this.pendingEnd = null;
      this.sketchPoints = [];
      this.lastValidation = null;
      this.startRing.visible = false;
      this.clearPreview();
      this.ui.setMobileConfirmVisible(false);
    }

    clearPreview() {
      while (this.previewGroup.children.length > 0) {
        const c = this.previewGroup.children.pop();
        if (c.geometry) c.geometry.dispose();
        if (c.material) c.material.dispose();
      }
    }

    raycastGround(ndcX, ndcY) {
      this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
      const hits = this.raycaster.intersectObject(this.terrain.terrainMesh, false);
      if (hits.length > 0) return hits[0].point;
      return null;
    }

    resolveAnchor(worldPt) {
      const snapR = this.isMobileMode ? 11.0 : 6.5;
      const near = this.railNet.findNodeNear(worldPt.x, worldPt.z, snapR);
      if (near) {
        return {
          x: near.x,
          z: near.z,
          y: near.y,
          node: near,
          tangent: near.hasDir ? new THREE.Vector3(near.dirX, 0, near.dirZ) : null
        };
      }
      const y = this.terrain.getHeight(worldPt.x, worldPt.z) + CFG.RAIL_Y_OFFSET;
      return { x: worldPt.x, z: worldPt.z, y, node: null, tangent: null };
    }

    onPointerHover(ndcX, ndcY) {
      if (this.tool !== 'straight' && this.tool !== 'curve') return;
      const hit = this.raycastGround(ndcX, ndcY);
      if (!hit) return;
      const anchor = this.resolveAnchor(hit);
      this.cursorRing.position.set(anchor.x, Math.max(anchor.y, CFG.WATER_LEVEL + 0.5) + 0.3, anchor.z);
      this.cursorRing.material.color.setHex(anchor.node ? 0xffcc4d : (this.isSketchMode() ? 0xc084fc : 0x38e8ff));
      this.cursorRing.visible = true;

      if (this.startAnchor && !this.pendingEnd) {
        this.updatePreview(this.startAnchor, anchor);
      }
    }

    onPrimaryTap(ndcX, ndcY) {
      if (this.tool === 'view') return;

      if (this.tool === 'demolish') {
        const hit = this.raycastGround(ndcX, ndcY);
        if (!hit) return;
        const removed = this.tryDemolishNear(hit.x, hit.z);
        if (removed) {
          this.ui.toast('已拆除自建铁轨');
          this.ui.refreshStats();
        } else {
          this.ui.toast('附近没有可拆除的自建铁轨（车站基础站台受保护）');
        }
        return;
      }

      const hit = this.raycastGround(ndcX, ndcY);
      if (!hit) return;
      const anchor = this.resolveAnchor(hit);

      // 第一步：设定起点
      if (!this.startAnchor) {
        if (!anchor.node && this.terrain.isWater(anchor.x, anchor.z)) {
          this.ui.showTelemetry('✗ 起点不能位于湖泊水域中，请选岸边或车站节点', 'invalid');
          return;
        }
        this.startAnchor = anchor;
        this.sketchPoints = [anchor];
        this.startRing.position.set(anchor.x, anchor.y + 0.35, anchor.z);
        this.startRing.visible = true;
        const snapHint = anchor.node ? '（已吸附道岔节点）' : '';
        const modeHint = this.isSketchMode() ? 'RailSketch 起点已定，点击对岸或山脉另一侧自动拟合桥隧' : `起点已定${snapHint}：请点击终点位置`;
        this.ui.showTelemetry(modeHint, 'neutral');
        return;
      }

      // 第二步：设定终点（支持自由光轨与 RailSketch 自动桥隧拟合）
      const result = this.updatePreview(this.startAnchor, anchor);
      if (this.isMobileMode) {
        this.pendingEnd = anchor;
        this.ui.setMobileConfirmVisible(result.valid);
      } else {
        if (result.valid) {
          this.commitCurrentBuild(anchor);
        } else {
          this.ui.toast(result.reasons[0] || '当前位置不符合现实铁路约束');
        }
      }
    }

    confirmMobileBuild() {
      if (!this.startAnchor || !this.pendingEnd) return;
      const res = this.updatePreview(this.startAnchor, this.pendingEnd);
      if (!res.valid) {
        this.ui.toast(res.reasons[0] || '不符合铺设条件');
        return;
      }
      this.commitCurrentBuild(this.pendingEnd);
      this.ui.setMobileConfirmVisible(false);
    }

    // 计算预览曲线与工程体检结果（在 RailSketch 模式下按 陆地绿 / 桥梁青 / 隧道紫 分色预览）
    updatePreview(aStart, aEnd) {
      this.clearPreview();
      const allowStructures = this.isSketchMode();
      const p0 = new THREE.Vector3(aStart.x, 0, aStart.z);
      const p3 = new THREE.Vector3(aEnd.x, 0, aEnd.z);
      const mode = this.tool === 'straight' ? 'straight' : 'curve';

      const ctrl = this.railNet.computeControlPoints(
        p0, p3, aStart.tangent, aEnd.tangent, mode, this.bendBias
      );
      const val = this.railNet.validateBezier(ctrl.p0, ctrl.p1, ctrl.p2, ctrl.p3, {
        mode,
        startTangent: aStart.tangent,
        allowStructures
      });

      this.lastValidation = { ctrl, val, aStart, aEnd, allowStructures };

      // 主轨道分色虚影（桥隧分色更直观）
      if (val.valid && allowStructures) {
        this.drawStructuredPreviewRibbon(val.points);
      } else {
        this.drawPreviewRibbon(val.points, val.valid ? 0x38ff8c : 0xff465a);
      }

      if (this.doubleLane) {
        const offsetPts = this.offsetPointChain(val.points, CFG.DOUBLE_TRACK_SPACING, allowStructures);
        this.drawPreviewRibbon(offsetPts, val.valid ? 0xffc84d : 0xff465a);
      }

      if (val.valid) {
        const rText = val.minRadius === Infinity ? '直线' : `R=${val.minRadius.toFixed(0)}m`;
        if (allowStructures) {
          const bTxt = val.bridgeLen > 3 ? ` · 🌉桥${val.bridgeLen.toFixed(0)}m` : '';
          const tTxt = val.tunnelLen > 3 ? ` · 🏔️隧${val.tunnelLen.toFixed(0)}m` : '';
          this.ui.showTelemetry(
            `✓ RailSketch 体检通过 · 长${val.length.toFixed(0)}m${bTxt}${tTxt} · ${rText} · 坡${(val.maxGrade * 100).toFixed(1)}% · 造价${val.costK}k`,
            'valid'
          );
        } else {
          const laneTxt = this.doubleLane ? '双光轨' : (this.flipDir ? '反向单轨' : '正向单轨');
          this.ui.showTelemetry(
            `✓ 可铺设 · ${laneTxt} · 长 ${val.length.toFixed(0)}m · ${rText} · 坡度 ${(val.maxGrade * 100).toFixed(1)}%`,
            'valid'
          );
        }
      } else {
        this.ui.showTelemetry(`✗ ${val.reasons[0]}`, 'invalid');
      }
      return val;
    }

    // RailSketch 分段工程着色虚影（地面=翠绿、高架桥=亮青、隧道=浅紫）
    drawStructuredPreviewRibbon(pts) {
      const colorMap = { ground: 0x38ff8c, bridge: 0x2be0ff, tunnel: 0xc084fc };
      let i = 0;
      while (i < pts.length - 1) {
        const st = pts[i].structType || 'ground';
        let j = i + 1;
        while (j < pts.length - 1 && (pts[j].structType || 'ground') === st) j++;
        this.drawPreviewRibbon(pts.slice(i, j + 1), colorMap[st] || 0x38ff8c);
        i = j;
      }
    }

    offsetPointChain(pts, dist, keepElev) {
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const dx = next.x - prev.x;
        const dz = next.z - prev.z;
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len;
        const nz = dx / len;
        const ox = pts[i].x + nx * dist;
        const oz = pts[i].z + nz * dist;
        const oy = keepElev ? pts[i].y : (this.terrain.getHeight(ox, oz) + CFG.RAIL_Y_OFFSET);
        out.push(new THREE.Vector3(ox, oy, oz));
      }
      return out;
    }

    drawPreviewRibbon(pts, colorHex) {
      if (pts.length < 2) return;
      const verts = [];
      const indices = [];
      const hw = 1.3;
      for (let i = 0; i < pts.length; i++) {
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(pts.length - 1, i + 1)];
        const dx = next.x - prev.x;
        const dz = next.z - prev.z;
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len;
        const nz = dx / len;
        const y = pts[i].y + 0.36;
        verts.push(pts[i].x - nx * hw, y, pts[i].z - nz * hw);
        verts.push(pts[i].x + nx * hw, y, pts[i].z + nz * hw);
        if (i < pts.length - 1) {
          const b = i * 2;
          indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      geo.setIndex(indices);
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide
      });
      this.previewGroup.add(new THREE.Mesh(geo, mat));
    }

    // 正式提交铺设（支持自由光轨与 RailSketch 自动生成跨水高架桥 & 穿山隧道）
    commitCurrentBuild(endAnchor) {
      if (!this.lastValidation || !this.lastValidation.val.valid) return;
      const { ctrl, val, aStart, allowStructures } = this.lastValidation;

      const nA = aStart.node || this.railNet.addNode(aStart.x, aStart.z, { isCustom: true });
      const nB = endAnchor.node || this.railNet.addNode(endAnchor.x, endAnchor.z, { isCustom: true });

      const forwardCtrl = {
        p0: ctrl.p0.clone(), p1: ctrl.p1.clone(), p2: ctrl.p2.clone(), p3: ctrl.p3.clone()
      };
      const reverseCtrl = {
        p0: ctrl.p3.clone(), p1: ctrl.p2.clone(), p2: ctrl.p1.clone(), p3: ctrl.p0.clone()
      };

      if (!this.flipDir) {
        this.railNet.addEdge(nA, nB, forwardCtrl, { isCustom: true, lightColor: 'cyan', allowStructures });
      } else {
        this.railNet.addEdge(nB, nA, reverseCtrl, { isCustom: true, lightColor: 'amber', allowStructures });
      }

      if (this.doubleLane) {
        const offPts = this.offsetPointChain(val.points, CFG.DOUBLE_TRACK_SPACING, allowStructures);
        const sPt = offPts[0];
        const ePt = offPts[offPts.length - 1];
        const nA2 = this.railNet.addNode(sPt.x, sPt.z, { isCustom: true });
        const nB2 = this.railNet.addNode(ePt.x, ePt.z, { isCustom: true });
        const mode = this.tool === 'straight' ? 'straight' : 'curve';
        const c2 = this.railNet.computeControlPoints(
          new THREE.Vector3(nB2.x, 0, nB2.z),
          new THREE.Vector3(nA2.x, 0, nA2.z),
          null, null, mode, -this.bendBias
        );
        if (!this.flipDir) {
          this.railNet.addEdge(nB2, nA2, c2, { isCustom: true, lightColor: 'amber', allowStructures });
        } else {
          const c2Fwd = { p0: c2.p3, p1: c2.p2, p2: c2.p1, p3: c2.p0 };
          this.railNet.addEdge(nA2, nB2, c2Fwd, { isCustom: true, lightColor: 'cyan', allowStructures });
        }
      }

      const structTags = [];
      if (val.bridgeLen > 3) structTags.push(`跨水高架桥 ${val.bridgeLen.toFixed(0)}m`);
      if (val.tunnelLen > 3) structTags.push(`穿山隧道 ${val.tunnelLen.toFixed(0)}m`);
      const extra = structTags.length ? `（含 ${structTags.join(' + ')}）` : '';
      this.ui.toast(`✓ 已铺设${this.doubleLane ? '单向双光轨' : '单向光轨'}${extra}`);
      this.ui.refreshStats();

      this.pendingEnd = null;
      this.clearPreview();
      this.startAnchor = {
        x: nB.x,
        z: nB.z,
        y: nB.y,
        node: nB,
        tangent: nB.hasDir ? new THREE.Vector3(nB.dirX, 0, nB.dirZ) : null
      };
      this.startRing.position.set(nB.x, nB.y + 0.35, nB.z);
    }

    tryDemolishNear(x, z) {
      let bestId = null;
      let bestD = 7.0;
      this.railNet.edges.forEach((e) => {
        if (!e.isCustom) return;
        for (let i = 0; i < e.samples.length; i += 2) {
          const p = e.samples[i].pos;
          const d = Math.hypot(p.x - x, p.z - z);
          if (d < bestD) {
            bestD = d;
            bestId = e.id;
          }
        }
      });
      if (bestId) {
        return this.railNet.removeEdge(bestId);
      }
      return false;
    }
  }

  window.SteamRail.TrackBuilder = TrackBuilder;
  window.SteamRail.rdpSimplify = rdpSimplify;
})();
