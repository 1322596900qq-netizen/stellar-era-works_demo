// js/catalog_stage.js
// Dual-Purpose Showcase Turntable Stage for Era 3 Modern:
//   Mode 2 ('catalog')   : 164 Modern Assets (31 New Sculta + 50 Parametric CBD50 + 83 Reused M83)
//   Mode 3 ('resources') : 46 3-Era Resources & Products (Medieval 15 / Industrial 14 / Modern 17)
//                          + Live 10-Color Transparent Sight-Glass Fluid Pipe Showcase Rack!
(function () {
  'use strict';

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function makeFluidLabelSprite(text, hexColor) {
    const cvs = document.createElement('canvas');
    cvs.width = 256;
    cvs.height = 68;
    const ctx = cvs.getContext('2d');
    ctx.fillStyle = 'rgba(10, 15, 22, 0.88)';
    ctx.strokeStyle = hexColor || '#5ce1ff';
    ctx.lineWidth = 4;
    drawRoundedRectPath(ctx, 4, 4, 248, 60, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hexColor || '#5ce1ff';
    ctx.beginPath();
    ctx.arc(28, 34, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f2f8ff';
    ctx.font = 'bold 22px "Microsoft YaHei", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 48, 35);

    const tex = new THREE.CanvasTexture(cvs);
    tex.encoding = THREE.sRGBEncoding;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.scale.set(2.8, 0.74, 1);
    return sp;
  }

  class ModernCatalogStage {
    constructor(scene, controller, allCatalogAssets, allResourceAssets, cbdMats) {
      this.scene = scene;
      this.controller = controller;
      this.catalogAssets = allCatalogAssets;
      this.resourceAssets = allResourceAssets;
      this.cbdMats = cbdMats;

      this.root = new THREE.Group();
      this.root.name = 'modern_catalog_stage';
      this.root.visible = false;
      this.scene.add(this.root);

      // Modern brushed-concrete & cyan-ring turntable plinth
      const plinthMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x4b535e).convertSRGBToLinear(),
        roughness: 0.78,
        metalness: 0.16,
      });
      this.plinth = new THREE.Mesh(new THREE.CylinderGeometry(58, 60, 0.48, 64), plinthMat);
      this.plinth.position.y = -0.24;
      this.plinth.receiveShadow = true;
      this.root.add(this.plinth);

      this.grid = new THREE.GridHelper(110, 110, 0x5ce1ff, 0x344050);
      this.grid.position.y = 0.025;
      this.grid.material.transparent = true;
      this.grid.material.opacity = 0.30;
      this.root.add(this.grid);

      this.holder = new THREE.Group();
      this.root.add(this.holder);

      // Persistent 10-Fluid Transparent Sight-Glass Pipe Rack (shown in 'resources' mode!)
      this.fluidRackGroup = new THREE.Group();
      this.fluidRackGroup.visible = false;
      this.root.add(this.fluidRackGroup);
      this.fluidRackPulses = [];
      this._build10FluidShowcaseRack();

      this.scaleFigure = null;
      this.bboxHelper = null;
      this._activeCbdBuilt = null;
      this.stageMode = 'catalog'; // 'catalog' | 'wargame' | 'resources'
      this.wargameAssets = [];
      this.currentAsset = this.catalogAssets.find((a) => a.id === 'mod_coi_distillation_tower') || this.catalogAssets[0];
      this.currentWargame = this.catalogAssets.find((a) => a.id === 'mil_e3_mbt_tank') || this.catalogAssets[0];
      this.currentResource = this.resourceAssets.find((a) => a.id === 'res_e3_pcb_board') || this.resourceAssets[0];
      this.lodMode = 'lod0';
      this.showScaleHuman = true;
      this.showGrid = true;
      this.showWireframe = false;
      this._loadToken = 0;
    }

    setWargamePool(list) {
      this.wargameAssets = list || [];
      if (this.wargameAssets.length > 0) {
        this.currentWargame = this.wargameAssets.find((a) => a.id === 'mil_e3_mbt_tank') || this.wargameAssets[0];
      }
    }

    _getActivePool() {
      if (this.stageMode === 'resources') return this.resourceAssets;
      if (this.stageMode === 'wargame') return this.wargameAssets.length ? this.wargameAssets : this.catalogAssets;
      return this.catalogAssets;
    }

    _getActiveItem() {
      if (this.stageMode === 'resources') return this.currentResource;
      if (this.stageMode === 'wargame') return this.currentWargame;
      return this.currentAsset;
    }

    _setActiveItem(item) {
      if (this.stageMode === 'resources') this.currentResource = item;
      else if (this.stageMode === 'wargame') this.currentWargame = item;
      else this.currentAsset = item;
    }

    _build10FluidShowcaseRack() {
      const media = window.COI_FLUID_MEDIA || {};
      const keys = Object.keys(media);
      const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

      const steelDark = new THREE.MeshStandardMaterial({ color: lin(0x2d333d), metalness: 0.62, roughness: 0.40 });
      const steelGalv = new THREE.MeshStandardMaterial({ color: lin(0x98a4b2), metalness: 0.72, roughness: 0.32 });
      const sightGlass = new THREE.MeshStandardMaterial({
        color: lin(0xc8ecfa), roughness: 0.06, metalness: 0.16, envMapIntensity: 1.9,
        transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide,
      });

      const rackLen = 14.5;
      const base = new THREE.Mesh(new THREE.BoxGeometry(rackLen + 1.2, 0.22, 2.2), steelDark);
      base.position.set(0, 0.11, 0);
      this.fluidRackGroup.add(base);

      // Twin support frames
      [-rackLen * 0.44, rackLen * 0.44].forEach((rx) => {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.6, 1.8), steelDark);
        frame.position.set(rx, 1.8, 0);
        this.fluidRackGroup.add(frame);
      });

      const cols = 5;
      const spacingX = 2.65;
      keys.forEach((k, idx) => {
        const info = media[k];
        const row = Math.floor(idx / cols); // 0 = bottom, 1 = top
        const col = idx % cols;
        const px = (col - 2) * spacingX;
        const py = row === 0 ? 1.15 : 2.55;

        const coreMat = new THREE.MeshStandardMaterial({
          color: lin(info.hex),
          emissive: lin(info.glow),
          emissiveIntensity: 0.65,
          roughness: 0.18,
          metalness: k === 'crude' ? 0.24 : 0.08,
        });
        const pulseMat = new THREE.MeshStandardMaterial({
          color: lin(info.pulse),
          emissive: lin(info.pulse),
          emissiveIntensity: 1.25,
          roughness: 0.18,
        });

        // Vertical sight-glass display pipe column + horizontal manifold section
        const pipeLen = 2.15;
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, pipeLen, 12), coreMat);
        core.rotation.z = Math.PI / 2;
        core.position.set(px, py, 0);
        this.fluidRackGroup.add(core);

        const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, pipeLen * 0.72, 14, 1, true), sightGlass);
        glass.rotation.z = Math.PI / 2;
        glass.position.set(px, py, 0);
        this.fluidRackGroup.add(glass);

        [-0.85, 0.85].forEach((dx) => {
          const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 12), coreMat);
          fl.rotation.z = Math.PI / 2;
          fl.position.set(px + dx, py, 0);
          this.fluidRackGroup.add(fl);

          const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.30, 10), steelGalv);
          sl.rotation.z = Math.PI / 2;
          sl.position.set(px + dx * 1.14, py, 0);
          this.fluidRackGroup.add(sl);
        });

        // Animated flow pulse inside the transparent sight-glass
        const pulse = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.45, 10), pulseMat);
        pulse.rotation.z = Math.PI / 2;
        pulse.position.set(px, py, 0);
        this.fluidRackGroup.add(pulse);
        this.fluidRackPulses.push({ mesh: pulse, cx: px, y: py, span: 1.4, phase: idx * 0.23 });

        // Crisp bilingual label sprite above each pipe!
        const sp = makeFluidLabelSprite(info.name, info.hex === '#1f1b18' ? '#a8927c' : info.hex);
        sp.position.set(px, py + 0.64, 0.22);
        this.fluidRackGroup.add(sp);
      });
    }

    setVisible(v, stageMode) {
      this.root.visible = v;
      if (stageMode) this.stageMode = stageMode;
      if (!v) return;
      const target = this._getActiveItem();
      this.showItem(target.id, true, this.stageMode);
    }

    clearHolder() {
      if (this._activeCbdBuilt && window.CBDLab && window.CBDLab.Geom) {
        window.CBDLab.Geom.disposeBuiltTower(this._activeCbdBuilt);
        this._activeCbdBuilt = null;
      }
      while (this.holder.children.length > 0) {
        this.holder.remove(this.holder.children[0]);
      }
      if (this.bboxHelper) {
        this.root.remove(this.bboxHelper);
        this.bboxHelper = null;
      }
      this.scaleFigure = null;
    }

    applyWireframe() {
      this.holder.traverse((c) => {
        if (c.isMesh && c.material) {
          const ms = Array.isArray(c.material) ? c.material : [c.material];
          ms.forEach((m) => { m.wireframe = this.showWireframe; });
        }
      });
    }

    setWireframe(flag) {
      this.showWireframe = !!flag;
      this.applyWireframe();
    }

    setShowGrid(flag) {
      this.showGrid = !!flag;
      this.grid.visible = this.showGrid;
      if (this.bboxHelper) this.bboxHelper.visible = this.showGrid;
    }

    setShowScaleHuman(flag) {
      this.showScaleHuman = !!flag;
      if (this.scaleFigure) this.scaleFigure.visible = this.showScaleHuman;
    }

    async setLodMode(mode) {
      this.lodMode = mode;
      const cur = this._getActiveItem();
      return this.showItem(cur.id, mode === 'compare', this.stageMode);
    }

    async showItem(itemId, reframeCamera, forceStageMode) {
      if (forceStageMode) this.stageMode = forceStageMode;
      const pool = this._getActivePool();
      const item = pool.find((a) => a.id === itemId) || pool[0];
      const prev = this._getActiveItem();
      const changed = !prev || prev.id !== item.id;
      this._setActiveItem(item);

      const token = ++this._loadToken;
      const L = window.ModernGLBLoader;
      let loadedObjs = [];

      // Special interactive 10-Fluid Sight-Glass Pipe Rack focus item!
      if (item.source === 'fluid_rack') {
        this.clearHolder();
        this.fluidRackGroup.visible = true;
        this.fluidRackGroup.position.set(0, 0, 0);
        this.plinth.scale.set(0.32, 1, 0.32);
        this.grid.scale.setScalar(0.35);
        if (reframeCamera || changed) {
          this.controller.autoOrbit = false;
          this.controller.goalTarget.set(0, 1.9, 0);
          this.controller.goalDistance = 15.5;
          this.controller.goalYaw = 0.08;
          this.controller.goalPitch = 0.16;
        }
        return {
          asset: item,
          stats: { tris: 4680, nodes: 82 },
          dim: new THREE.Vector3(15.7, 3.6, 2.2),
        };
      }

      // Position fluid rack neatly behind resources (or hidden in building catalog)
      if (this.stageMode === 'resources') {
        this.fluidRackGroup.visible = true;
        this.fluidRackGroup.position.set(0, 0, -5.8);
        this.plinth.scale.set(0.28, 1, 0.28);
        this.grid.scale.setScalar(0.28);
      } else {
        this.fluidRackGroup.visible = false;
        this.plinth.scale.set(1, 1, 1);
        this.grid.scale.setScalar(1);
      }

      if (item.source === 'cbd50') {
        // Parametric CBD50 Skyscraper generated live with real LOD0-LOD2!
        this.clearHolder();
        const built = window.CBDLab.Geom.buildTowerAllLods(item.cbdDef, this.cbdMats, {
          hScale: 1.0, wScale: 1.0, dScale: 1.0, theme: 'default',
        });
        this._activeCbdBuilt = built;
        if (this.lodMode === 'compare') {
          const g0 = built.lods[0].group;
          const g1 = built.lods[1].group;
          const g2 = built.lods[2].group;
          const sz = built.stats.bounds || { width: 28, depth: 28, height: 64 };
          const spacing = Math.max(sz.width || sz.w || 28, sz.depth || sz.d || 28) + 6.0;
          g0.position.x = -spacing;
          g1.position.x = 0;
          g2.position.x = spacing;
          this.holder.add(g0, g1, g2);
          loadedObjs = [g0, g1, g2];
        } else {
          const idx = this.lodMode === 'lod1' ? 1 : this.lodMode === 'lod2' ? 2 : 0;
          const g = built.lods[idx].group;
          this.holder.add(g);
          loadedObjs = [g];
          this._attachHumanScale(g, item.roleId || 'r28_data_eng');
        }
      } else {
        // Sculta GLB (New 31, Reused M83, or 46 3-Era Resources)
        const scaleMult = this.stageMode === 'resources' ? 1.85 : 1.0;
        if (this.lodMode === 'compare') {
          const [m0, m1, m2] = await Promise.all([
            L.load(item.files.lod0),
            L.load(item.files.lod1),
            L.load(item.files.lod2),
          ]);
          if (token !== this._loadToken) return null;
          this.clearHolder();
          [m0, m1, m2].forEach((m) => m.scale.setScalar(scaleMult));
          const sz = (m0.userData.boundsSize || new THREE.Vector3(2, 2, 2)).clone().multiplyScalar(scaleMult);
          const spacing = Math.max(sz.x, sz.z) + (this.stageMode === 'resources' ? 1.4 : 4.5);
          m0.position.x = -spacing;
          m1.position.x = 0;
          m2.position.x = spacing;
          this.holder.add(m0, m1, m2);
          loadedObjs = [m0, m1, m2];
        } else {
          const url = item.files[this.lodMode] || item.files.lod0;
          const model = await L.load(url);
          if (token !== this._loadToken) return null;
          this.clearHolder();
          model.scale.setScalar(scaleMult);
          this.holder.add(model);
          loadedObjs = [model];
          this._attachHumanScale(model, item.roleId || 'r25_oil_worker', scaleMult);
        }
      }

      this.applyWireframe();

      const box = new THREE.Box3();
      loadedObjs.forEach((o) => box.expandByObject(o));
      this.bboxHelper = new THREE.Box3Helper(box, 0x5ce1ff);
      this.bboxHelper.visible = this.showGrid;
      this.root.add(this.bboxHelper);

      if ((reframeCamera || changed) && this.controller) {
        this.frameCurrent('iso');
      }

      const activeStats = this.lodMode === 'compare'
        ? {
            tris: `${item.lod.lod0Tris} / ${item.lod.lod1Tris} / ${item.lod.lod2Tris}`,
            nodes: item.lod.entityNodes,
          }
        : L.countTriangles(loadedObjs[0]);

      const dim = box.getSize(new THREE.Vector3());
      if (this.stageMode === 'resources') dim.divideScalar(1.85);
      return { asset: item, stats: activeStats, dim };
    }

    _attachHumanScale(targetObj, roleId, scaleMult = 1.0) {
      const wh = window.ModernWorkerHelper;
      if (!wh) return;
      const box = new THREE.Box3().setFromObject(targetObj);
      const sz = box.getSize(new THREE.Vector3());
      const fig = wh.createModernWorkerMesh(roleId, { mode: 'idle', phase: 0.4 });
      if (fig) {
        if (scaleMult !== 1.0) fig.scale.setScalar(scaleMult);
        fig.position.set(Math.min(3.5, sz.x * 0.35 + 1.0), 0, sz.z * 0.5 + 1.4);
        fig.visible = this.showScaleHuman;
        this.holder.add(fig);
        this.scaleFigure = fig;
      }
    }

    frameCurrent(anglePreset) {
      if (!this.controller) return;
      const box = new THREE.Box3();
      if (this.holder.children.length > 0) {
        box.setFromObject(this.holder);
      } else if (this.fluidRackGroup.visible) {
        box.setFromObject(this.fluidRackGroup);
      }
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const radius = Math.max(1.8, Math.hypot(size.x, size.y, size.z) * 0.56);

      this.controller.autoOrbit = false;
      this.controller.goalTarget.copy(center);
      if (this.lodMode === 'compare') {
        this.controller.goalTarget.x += size.x * 0.12;
        this.controller.goalDistance = Math.max(this.stageMode === 'resources' ? 6.8 : 16, radius * 2.55);
      } else {
        this.controller.goalDistance = Math.max(this.stageMode === 'resources' ? 5.2 : 10, radius * 2.35);
      }

      if (anglePreset === 'roof72') {
        this.controller.goalYaw = 0.42;
        this.controller.goalPitch = 1.24;
      } else if (anglePreset === 'eye') {
        this.controller.goalYaw = 0.25;
        this.controller.goalPitch = 0.20;
      } else {
        this.controller.goalYaw = this.lodMode === 'compare' ? 0.14 : 0.56;
        this.controller.goalPitch = this.lodMode === 'compare' ? 0.36 : 0.42;
      }
    }

    update(timeSec) {
      if (!this.root.visible) return;
      if (this.scaleFigure && this.scaleFigure.visible && window.ModernWorkerHelper) {
        window.ModernWorkerHelper.updateWorkerPose(this.scaleFigure, timeSec);
      }
      if (this.fluidRackGroup.visible) {
        for (const p of this.fluidRackPulses) {
          const u = ((timeSec * 0.65 + p.phase) % 1) - 0.5;
          p.mesh.position.x = p.cx + u * p.span;
        }
      }
    }
  }

  window.ModernCatalogStage = ModernCatalogStage;
})();
