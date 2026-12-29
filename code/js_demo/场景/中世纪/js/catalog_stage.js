// js/catalog_stage.js
// Tech-Tree Era 1 48-Asset Sculta Compendium Stage:
// - Inspect any of the 48 Medieval buildings & entities across LOD0 / LOD1 / LOD2
// - Side-by-side 3-tier LOD comparison (Left LOD0 | Center LOD1 | Right LOD2)
// - Live 1.79m Era 1 matching profession Blockman scale reference beside doorway
// - Metric 1m grid, bounding box, wireframe toggle, and 72° roof / 3/4 / eye-level presets
(function () {
  'use strict';

  class MedievalCatalogStage {
    constructor(scene, controller, manifest) {
      this.scene = scene;
      this.controller = controller;
      this.manifest = manifest;

      this.root = new THREE.Group();
      this.root.name = 'medieval_catalog_stage';
      this.root.visible = false;
      this.scene.add(this.root);

      // Warm grass-trimmed circular inspection plinth + 1m grid
      const A = window.MedievalAssets;
      const grassTex = A && A.createNoisyGrassTexture ? A.createNoisyGrassTexture({ size: 512, seed: 509, repeatX: 5, repeatY: 5 }) : null;
      const plinthMat = new THREE.MeshStandardMaterial({
        color: grassTex ? 0xffffff : 0x6ea848,
        map: grassTex || null,
        roughness: 0.94,
        metalness: 0.0,
      });
      this.plinth = new THREE.Mesh(new THREE.CylinderGeometry(42, 43.5, 0.40, 64), plinthMat);
      this.plinth.position.y = -0.20;
      this.plinth.receiveShadow = true;
      this.root.add(this.plinth);

      this.grid = new THREE.GridHelper(76, 76, 0xfff3d4, 0x3b5c2f);
      this.grid.position.y = 0.025;
      this.grid.material.transparent = true;
      this.grid.material.opacity = 0.32;
      this.root.add(this.grid);

      this.holder = new THREE.Group();
      this.root.add(this.holder);

      this.scaleFigure = null;
      this.bboxHelper = null;
      this.currentAsset = manifest.assets[0];
      this.lodMode = 'lod0'; // 'lod0' | 'lod1' | 'lod2' | 'compare'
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

      const L = window.MedievalGLBLoader;
      let loadedObjs = [];

      if (this.lodMode === 'compare') {
        const [m0, m1, m2] = await Promise.all([
          L.load(asset.files.lod0),
          L.load(asset.files.lod1),
          L.load(asset.files.lod2),
        ]);
        if (token !== this._loadToken) return null;
        this.clearHolder();
        const sz = m0.userData.boundsSize || new THREE.Vector3(10, 6, 10);
        const spacing = Math.max(sz.x, sz.z) + 3.2;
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

        // Place matching Era 1 1.79m Blockman worker right in front (+Z) of doorway for instant scale calibration!
        const sz = model.userData.boundsSize || new THREE.Vector3(8, 5, 8);
        const vh = window.MedievalVillagerHelper;
        if (vh) {
          const fig = vh.createVillagerMesh(asset.roleId, { mode: 'idle', phase: 0.4 });
          if (fig) {
            fig.position.set(Math.min(2.2, sz.x * 0.28), 0, sz.z * 0.5 + 1.35);
            fig.visible = this.showScaleHuman;
            this.holder.add(fig);
            this.scaleFigure = fig;
          }
        }
      }

      this.applyWireframe();

      // Compute clean bounding box of the main building(s)
      const box = new THREE.Box3();
      loadedObjs.forEach((o) => box.expandByObject(o));
      this.bboxHelper = new THREE.Box3Helper(box, 0x67d4f6);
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
      const radius = Math.max(2.2, Math.hypot(size.x, size.y, size.z) * 0.55);

      this.controller.autoOrbit = false;
      this.controller.goalTarget.copy(center);
      if (this.lodMode === 'compare') {
        // Offset target right so all 3 LOD models sit cleanly centered in the viewport left of the drawer
        this.controller.goalTarget.x += size.x * 0.16;
        this.controller.goalDistance = Math.max(12, radius * 2.65);
      } else {
        this.controller.goalDistance = Math.max(6.5, radius * 2.35);
      }

      if (anglePreset === 'roof72') {
        this.controller.goalYaw = 0.42;
        this.controller.goalPitch = 1.25; // ~72 deg steep bird's-eye roof QA
      } else if (anglePreset === 'eye') {
        this.controller.goalYaw = 0.28;
        this.controller.goalPitch = 0.24; // low human eye-level facade view
      } else {
        this.controller.goalYaw = this.lodMode === 'compare' ? 0.14 : 0.58;
        this.controller.goalPitch = this.lodMode === 'compare' ? 0.40 : 0.46;
      }
    }

    update(timeSec) {
      if (!this.root.visible) return;
      if (this.scaleFigure && this.scaleFigure.visible && window.MedievalVillagerHelper) {
        window.MedievalVillagerHelper.updateVillagerPose(this.scaleFigure, timeSec);
      }
    }
  }

  window.MedievalCatalogStage = MedievalCatalogStage;
})();
