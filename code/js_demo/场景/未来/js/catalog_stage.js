// js/catalog_stage.js
// Triple-Purpose 360° Showcase Turntable Stage for Era 4 Hard-Sci-Fi Future:
//   Mode 2 ('catalog')  : 29 Sci-Fi Buildings, 5 Ultimate Megastructure Wonders & 6 Maglev/Plasma Modules
//   Mode 3 ('wargame')  : 11 Interstellar Wargame Starfleet, Hover Tanks, Mirror-Chrome Droplet & Dyson Launchers
//   Mode 4 ('products') : 14 Era 4 Sci-Fi Quantum/Antimatter/Dyson Products + Live 6-Color Magnetic-Confinement Plasma Rack!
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

  function makePlasmaLabelSprite(text, hexColor) {
    const cvs = document.createElement('canvas');
    cvs.width = 272;
    cvs.height = 68;
    const ctx = cvs.getContext('2d');
    ctx.fillStyle = 'rgba(8, 13, 22, 0.90)';
    ctx.strokeStyle = hexColor || '#54e2ff';
    ctx.lineWidth = 4;
    drawRoundedRectPath(ctx, 4, 4, 264, 60, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hexColor || '#54e2ff';
    ctx.beginPath();
    ctx.arc(28, 34, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f2f9ff';
    ctx.font = 'bold 21px "Microsoft YaHei", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 48, 35);

    const tex = new THREE.CanvasTexture(cvs);
    tex.encoding = THREE.sRGBEncoding;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sp.scale.set(3.0, 0.75, 1);
    return sp;
  }

  class FutureCatalogStage {
    constructor(scene, controller, catalogAssets, wargameAssets, productAssets) {
      this.scene = scene;
      this.controller = controller;
      this.catalogAssets = catalogAssets;
      this.wargameAssets = wargameAssets;
      this.productAssets = productAssets;

      this.root = new THREE.Group();
      this.root.name = 'future_catalog_stage';
      this.root.visible = false;
      this.scene.add(this.root);

      const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();
      // Sleek orbital titanium-slate & cyan ring turntable plinth
      const plinthMat = new THREE.MeshStandardMaterial({
        color: lin(0x283240),
        roughness: 0.46,
        metalness: 0.34,
      });
      this.plinth = new THREE.Mesh(new THREE.CylinderGeometry(58, 60, 0.48, 64), plinthMat);
      this.plinth.position.y = -0.24;
      this.plinth.receiveShadow = true;
      this.root.add(this.plinth);

      this.grid = new THREE.GridHelper(110, 110, 0x54e2ff, 0x26364a);
      this.grid.position.y = 0.025;
      this.grid.material.transparent = true;
      this.grid.material.opacity = 0.32;
      this.root.add(this.grid);

      this.holder = new THREE.Group();
      this.root.add(this.holder);

      // Persistent 6-Color Magnetic-Confinement Transparent Plasma Conduit Rack (shown in 'products' mode!)
      this.plasmaRackGroup = new THREE.Group();
      this.plasmaRackGroup.visible = false;
      this.root.add(this.plasmaRackGroup);
      this.plasmaRackPulses = [];
      this._build6PlasmaShowcaseRack();

      this.scaleFigure = null;
      this.bboxHelper = null;
      this.stageMode = 'catalog'; // 'catalog' | 'wargame' | 'products'
      this.currentAsset = this.catalogAssets.find((a) => a.id === 'won_e4_dyson_hub') || this.catalogAssets[0];
      this.currentWargame = this.wargameAssets.find((a) => a.id === 'mil_e4_alcubierre_warp_ship') || this.wargameAssets[0];
      this.currentProduct = this.productAssets.find((a) => a.id === 'res_e4_antimatter_bottle') || this.productAssets[0];
      this.lodMode = 'lod0';
      this.showScaleHuman = true;
      this.showGrid = true;
      this.showWireframe = false;
      this._loadToken = 0;
    }

    _build6PlasmaShowcaseRack() {
      const media = window.ERA4_PLASMA_MEDIA || {};
      const keys = Object.keys(media);
      const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

      const carbonDark = new THREE.MeshStandardMaterial({ color: lin(0x1f2530), metalness: 0.62, roughness: 0.34 });
      const tiWhite = new THREE.MeshStandardMaterial({ color: lin(0xe2eaf2), metalness: 0.28, roughness: 0.26 });
      const copperBus = new THREE.MeshStandardMaterial({ color: lin(0xd67c38), metalness: 0.88, roughness: 0.22 });
      const cryoGlass = new THREE.MeshStandardMaterial({
        color: lin(0xc8efff), roughness: 0.05, metalness: 0.16, envMapIntensity: 2.0,
        transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide,
      });

      const rackLen = 10.6;
      const base = new THREE.Mesh(new THREE.BoxGeometry(rackLen + 1.2, 0.22, 2.2), carbonDark);
      base.position.set(0, 0.11, 0);
      this.plasmaRackGroup.add(base);

      [-rackLen * 0.46, rackLen * 0.46].forEach((rx) => {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.8, 1.8), tiWhite);
        frame.position.set(rx, 1.9, 0);
        this.plasmaRackGroup.add(frame);
      });

      const cols = 3;
      const spacingX = 3.25;
      keys.forEach((k, idx) => {
        const info = media[k];
        const row = Math.floor(idx / cols);
        const col = idx % cols;
        const px = (col - 1) * spacingX;
        const py = row === 0 ? 1.18 : 2.62;

        const coreMat = new THREE.MeshStandardMaterial({
          color: lin(info.hex),
          emissive: lin(info.glow),
          emissiveIntensity: 1.25,
          roughness: 0.14,
          metalness: k === 'nano' ? 0.42 : 0.10,
        });
        const pulseMat = new THREE.MeshStandardMaterial({
          color: lin(info.pulse),
          emissive: lin(info.pulse),
          emissiveIntensity: 1.80,
          roughness: 0.14,
        });

        const pipeLen = 2.65;
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, pipeLen, 12), coreMat);
        core.rotation.z = Math.PI / 2;
        core.position.set(px, py, 0);
        this.plasmaRackGroup.add(core);

        const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, pipeLen * 0.86, 14, 1, true), cryoGlass);
        glass.rotation.z = Math.PI / 2;
        glass.position.set(px, py, 0);
        this.plasmaRackGroup.add(glass);

        [-1.05, -0.35, 0.35, 1.05].forEach((dx, ci) => {
          const coil = new THREE.Mesh(
            new THREE.CylinderGeometry(0.44, 0.44, 0.16, 12),
            (ci === 0 || ci === 3) ? copperBus : carbonDark
          );
          coil.rotation.z = Math.PI / 2;
          coil.position.set(px + dx, py, 0);
          this.plasmaRackGroup.add(coil);
        });

        const pulse = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.55, 10), pulseMat);
        pulse.rotation.z = Math.PI / 2;
        pulse.position.set(px, py, 0);
        this.plasmaRackGroup.add(pulse);
        this.plasmaRackPulses.push({ mesh: pulse, cx: px, y: py, span: 1.8, phase: idx * 0.21 });

        const sp = makePlasmaLabelSprite(info.name, info.hex);
        sp.position.set(px, py + 0.68, 0.24);
        this.plasmaRackGroup.add(sp);
      });
    }

    _getActivePool() {
      if (this.stageMode === 'products') return this.productAssets;
      if (this.stageMode === 'wargame') return this.wargameAssets;
      return this.catalogAssets;
    }

    _getActiveItem() {
      if (this.stageMode === 'products') return this.currentProduct;
      if (this.stageMode === 'wargame') return this.currentWargame;
      return this.currentAsset;
    }

    _setActiveItem(item) {
      if (this.stageMode === 'products') this.currentProduct = item;
      else if (this.stageMode === 'wargame') this.currentWargame = item;
      else this.currentAsset = item;
    }

    setVisible(v, stageMode) {
      this.root.visible = v;
      if (stageMode) this.stageMode = stageMode;
      if (!v) return;
      const target = this._getActiveItem();
      this.showItem(target.id, true, this.stageMode);
    }

    clearHolder() {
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
      const L = window.FutureGLBLoader;
      let loadedObjs = [];

      if (item.source === 'plasma_rack') {
        this.clearHolder();
        this.plasmaRackGroup.visible = true;
        this.plasmaRackGroup.position.set(0, 0, 0);
        this.plinth.scale.set(0.28, 1, 0.28);
        this.grid.scale.setScalar(0.30);
        if (reframeCamera || changed) {
          this.controller.autoOrbit = false;
          this.controller.goalTarget.set(0, 1.9, 0);
          this.controller.goalDistance = 13.5;
          this.controller.goalYaw = 0.08;
          this.controller.goalPitch = 0.16;
        }
        return {
          asset: item,
          stats: { tris: 3420, nodes: 64 },
          dim: new THREE.Vector3(11.8, 3.8, 2.2),
        };
      }

      if (this.stageMode === 'products') {
        this.plasmaRackGroup.visible = true;
        this.plasmaRackGroup.position.set(0, 0, -5.2);
        this.plinth.scale.set(0.26, 1, 0.26);
        this.grid.scale.setScalar(0.26);
      } else {
        this.plasmaRackGroup.visible = false;
        this.plinth.scale.set(1, 1, 1);
        this.grid.scale.setScalar(1);
      }

      const isSmallProduct = item.category === 'fut_product';
      const scaleMult = isSmallProduct ? 1.75 : 1.0;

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
        const spacing = Math.max(sz.x, sz.z) + (isSmallProduct ? 1.6 : 5.0);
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
        this._attachHumanScale(model, item.roleId || 'r42_astronaut', scaleMult);
      }

      this.applyWireframe();

      const box = new THREE.Box3();
      loadedObjs.forEach((o) => box.expandByObject(o));
      this.bboxHelper = new THREE.Box3Helper(box, 0x54e2ff);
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
      if (scaleMult !== 1.0) dim.divideScalar(scaleMult);
      return { asset: item, stats: activeStats, dim };
    }

    _attachHumanScale(targetObj, roleId, scaleMult = 1.0) {
      const ch = window.FutureCharacterHelper;
      if (!ch) return;
      const box = new THREE.Box3().setFromObject(targetObj);
      const sz = box.getSize(new THREE.Vector3());
      const fig = ch.createFutureCitizenMesh(roleId, { mode: 'idle', phase: 0.4 });
      if (fig) {
        if (scaleMult !== 1.0) fig.scale.setScalar(scaleMult);
        fig.position.set(Math.min(3.6, sz.x * 0.35 + 1.0), 0, sz.z * 0.5 + 1.4);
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
      } else if (this.plasmaRackGroup.visible) {
        box.setFromObject(this.plasmaRackGroup);
      }
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const radius = Math.max(1.8, Math.hypot(size.x, size.y, size.z) * 0.54);

      this.controller.autoOrbit = false;
      this.controller.goalTarget.copy(center);
      // Space elevator is 116m tall — focus lower-middle so anchor fortress + climber + tether look epic!
      if (size.y > 75 && this.lodMode !== 'compare') {
        this.controller.goalTarget.y = 32;
        this.controller.goalDistance = 128;
      } else if (this.lodMode === 'compare') {
        this.controller.goalTarget.x += size.x * 0.10;
        this.controller.goalDistance = Math.max(this.stageMode === 'products' ? 6.8 : 16, radius * 2.5);
      } else {
        this.controller.goalDistance = Math.max(this.stageMode === 'products' ? 5.4 : 10, radius * 2.3);
      }

      if (anglePreset === 'roof72') {
        this.controller.goalYaw = 0.42;
        this.controller.goalPitch = 1.24;
      } else if (anglePreset === 'eye') {
        this.controller.goalYaw = 0.24;
        this.controller.goalPitch = 0.20;
      } else {
        this.controller.goalYaw = this.lodMode === 'compare' ? 0.14 : 0.56;
        this.controller.goalPitch = this.lodMode === 'compare' ? 0.36 : 0.40;
      }
    }

    update(timeSec) {
      if (!this.root.visible) return;
      if (this.scaleFigure && this.scaleFigure.visible && window.FutureCharacterHelper) {
        window.FutureCharacterHelper.updateWorkerPose(this.scaleFigure, timeSec);
      }
      if (this.plasmaRackGroup.visible) {
        for (const p of this.plasmaRackPulses) {
          const u = ((timeSec * 0.72 + p.phase) % 1) - 0.5;
          p.mesh.position.x = p.cx + u * p.span;
        }
      }
    }
  }

  window.FutureCatalogStage = FutureCatalogStage;
})();
