// js/catalog_stage.js
// Tech-Tree Era 2 49-Asset Sculta Compendium Stage (44 Victorian Industrial Assets + 5 Industrial Wonders)
// - Inspect any building or wonder across LOD0 / LOD1 / LOD2 or side-by-side 3-tier comparison
// - Live 1.79m Era 2 matching profession Blockman worker scale reference
(function () {
  'use strict';

  class IndustrialCatalogStage {
    constructor(scene, controller, manifest) {
      this.scene = scene;
      this.controller = controller;
      this.manifest = manifest;

      this.root = new THREE.Group();
      this.root.name = 'industrial_catalog_stage';
      this.root.visible = false;
      this.scene.add(this.root);

      // Victorian cobble & granite turntable plinth (wide enough for 36m Wonders!)
      const plinthMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(0x7c7468).convertSRGBToLinear(),
        roughness: 0.90,
        metalness: 0.04,
      });
      this.plinth = new THREE.Mesh(new THREE.CylinderGeometry(42, 43.5, 0.44, 64), plinthMat);
      this.plinth.position.y = -0.22;
      this.plinth.receiveShadow = true;
      this.root.add(this.plinth);

      this.grid = new THREE.GridHelper(76, 76, 0xf2c688, 0x4b4640);
      this.grid.position.y = 0.025;
      this.grid.material.transparent = true;
      this.grid.material.opacity = 0.34;
      this.root.add(this.grid);

      this.holder = new THREE.Group();
      this.root.add(this.holder);

      this.scaleFigure = null;
      this.bboxHelper = null;
      this.currentAsset = manifest.assets.find((a) => a.id === 'won_crystal_palace') || manifest.assets[0];
      this.lodMode = 'lod0';
      this.showScaleHuman = true;
      this.showGrid = true;
      this.showWireframe = false;
      this._loadToken = 0;
    }

    setVisible(v) {
      this.root.visible = v;
      if (v && this.holder.children.length === 0) {
        this.showAsset(this.currentAsset.id, true);
      }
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
      return this.showAsset(this.currentAsset.id, mode === 'compare');
    }

    async showAsset(assetId, reframeCamera) {
      const asset = this.manifest.assets.find((a) => a.id === assetId) || this.manifest.assets[0];
      const changed = !this.currentAsset || this.currentAsset.id !== asset.id;
      this.currentAsset = asset;
      const token = ++this._loadToken;

      const L = window.IndustrialGLBLoader;
      let loadedObjs = [];

      if (this.lodMode === 'compare') {
        const [m0, m1, m2] = await Promise.all([
          L.load(asset.files.lod0),
          L.load(asset.files.lod1),
          L.load(asset.files.lod2),
        ]);
        if (token !== this._loadToken) return null;
        this.clearHolder();
        const sz = m0.userData.boundsSize || new THREE.Vector3(16, 12, 16);
        const spacing = Math.max(sz.x, sz.z) + 4.0;
        m0.position.x = -spacing;
        m1.position.x = 0;
        m2.position.x = spacing;
        this.holder.add(m0, m1, m2);
        loadedObjs = [m0, m1, m2];
      } else {
        const url = asset.files[this.lodMode] || asset.files.lod0;
        const model = await L.load(url);
        if (token !== this._loadToken) return null;
        this.clearHolder();
        this.holder.add(model);
        loadedObjs = [model];

        const sz = model.userData.boundsSize || new THREE.Vector3(12, 8, 12);
        const wh = window.IndustrialWorkerHelper;
        if (wh) {
          const fig = wh.createWorkerMesh(asset.roleId, { mode: 'idle', phase: 0.4 });
          if (fig) {
            fig.position.set(Math.min(3.0, sz.x * 0.25), 0, sz.z * 0.5 + 1.6);
            fig.visible = this.showScaleHuman;
            this.holder.add(fig);
            this.scaleFigure = fig;
          }
        }
      }

      this.applyWireframe();

      const box = new THREE.Box3();
      loadedObjs.forEach((o) => box.expandByObject(o));
      this.bboxHelper = new THREE.Box3Helper(box, 0x6ed4f2);
      this.bboxHelper.visible = this.showGrid;
      this.root.add(this.bboxHelper);

      if ((reframeCamera || changed) && this.controller) {
        this.frameCurrent('iso');
      }

      const activeStats = this.lodMode === 'compare'
        ? {
            tris: `${asset.lod.lod0Tris} / ${asset.lod.lod1Tris} / ${asset.lod.lod2Tris}`,
            nodes: asset.lod.entityNodes,
          }
        : L.countTriangles(loadedObjs[0]);

      const dim = box.getSize(new THREE.Vector3());
      return { asset, stats: activeStats, dim };
    }

    frameCurrent(anglePreset) {
      if (!this.controller) return;
      const box = new THREE.Box3().setFromObject(this.holder);
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const radius = Math.max(3.0, Math.hypot(size.x, size.y, size.z) * 0.55);

      this.controller.autoOrbit = false;
      this.controller.goalTarget.copy(center);
      if (this.lodMode === 'compare') {
        this.controller.goalTarget.x += size.x * 0.14;
        this.controller.goalDistance = Math.max(16, radius * 2.55);
      } else {
        this.controller.goalDistance = Math.max(8.5, radius * 2.30);
      }

      if (anglePreset === 'roof72') {
        this.controller.goalYaw = 0.42;
        this.controller.goalPitch = 1.25;
      } else if (anglePreset === 'eye') {
        this.controller.goalYaw = 0.26;
        this.controller.goalPitch = 0.20;
      } else {
        this.controller.goalYaw = this.lodMode === 'compare' ? 0.14 : 0.56;
        this.controller.goalPitch = this.lodMode === 'compare' ? 0.38 : 0.44;
      }
    }

    update(timeSec) {
      if (!this.root.visible) return;
      if (this.scaleFigure && this.scaleFigure.visible && window.IndustrialWorkerHelper) {
        window.IndustrialWorkerHelper.updateWorkerPose(this.scaleFigure, timeSec);
      }
    }
  }

  window.IndustrialCatalogStage = IndustrialCatalogStage;
})();
