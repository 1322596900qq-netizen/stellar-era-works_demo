// js/pipeline_renderer.js
// Captain-of-Industry Live Automated Conveyor Belt & Transparent Sight-Glass Fluid Pipe Engine!
// Features:
//  1. Builds physical multi-waypoint Flat Rubber Conveyor Belts & Elevated Trestles directly linking factory ports
//  2. Moves REAL detailed 3D Resource GLBs (Silicon Wafers, Gold-Finger PCBs, Microchips, Lithium Packs, Steel Coils,
//     Tires, Plastic Pellets, Oil Drums, IBC Totes, Copper Reels, Containers) smoothly along every belt with LOD0-LOD2 switching!
//  3. Builds Transparent Sight-Glass Fluid Pipes across all 10 distinct fluid/gas media (Crude Oil, Diesel, Heavy Oil,
//     Naphtha, Clean Water, Brine, Sour Waste Water, Purple Acid, White Steam, Cyan Fuel Gas / Chlorine) with
//     internal animated flow pulses, ISO color flange collars, and directional chevron arrows!
(function () {
  'use strict';

  const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

  const FLUID_MEDIA = {
    crude:    { name: '原油 Crude',    hex: '#1f1b18', glow: '#3a2c22', pulse: '#634d3d' },
    diesel:   { name: '柴油 Diesel',   hex: '#e59a1a', glow: '#9a5d05', pulse: '#ffd266' },
    heavy:    { name: '重油 Heavy',    hex: '#4a2e1b', glow: '#2e190d', pulse: '#8c5a3c' },
    naphtha:  { name: '石脑油 Naphtha',hex: '#e8d44d', glow: '#8c7e14', pulse: '#fff59c' },
    water:    { name: '净水 Water',    hex: '#22a7f0', glow: '#0c5280', pulse: '#8ee2ff' },
    brine:    { name: '浓盐水 Brine',  hex: '#6bc5c8', glow: '#2c686b', pulse: '#b8f2f5' },
    waste:    { name: '废水 Waste',    hex: '#5c7a29', glow: '#2d3f10', pulse: '#9ec44e' },
    acid:     { name: '强酸 Acid',     hex: '#b538e8', glow: '#64168c', pulse: '#e59eff' },
    steam:    { name: '蒸汽 Steam',    hex: '#e6f4ff', glow: '#6b869e', pulse: '#ffffff' },
    gas:      { name: '燃料气 Gas',    hex: '#2de2c5', glow: '#0f7363', pulse: '#9cfff0' },
  };

  class CoIPipelineSystem {
    constructor(parentGroup, resourceManifest) {
      this.root = new THREE.Group();
      this.root.name = 'coi_automated_pipelines';
      parentGroup.add(this.root);

      this.resMap = new Map(resourceManifest.assets.map((a) => [a.id, a]));
      this.flowEnabled = true;
      this.activeLod = 'lod0';

      this.beltTracks = [];  // { waypoints, totalLen, segLens, items: [{ group, t, speed, resId, lodCache }] }
      this.pipeLines = [];   // { waypoints, totalLen, segLens, pulses: [{ mesh, t, speed }] }
      this.infraTris = [0, 0, 0];
      this.itemTris = [0, 0, 0];

      // Shared industrial PBR materials
      this.mats = {
        steelDark:    new THREE.MeshStandardMaterial({ color: lin(0x303640), metalness: 0.58, roughness: 0.44 }),
        steelSlate:   new THREE.MeshStandardMaterial({ color: lin(0x5a6573), metalness: 0.48, roughness: 0.42 }),
        steelGalv:    new THREE.MeshStandardMaterial({ color: lin(0x9aa4b0), metalness: 0.68, roughness: 0.34 }),
        safetyYellow: new THREE.MeshStandardMaterial({ color: lin(0xf0bd24), metalness: 0.16, roughness: 0.42 }),
        safetyOrange: new THREE.MeshStandardMaterial({ color: lin(0xe66b22), metalness: 0.18, roughness: 0.44 }),
        rubberBelt:   new THREE.MeshStandardMaterial({ color: lin(0x22262c), roughness: 0.86 }),
        sightGlass:   new THREE.MeshStandardMaterial({
          color: lin(0xc8ecfa), roughness: 0.06, metalness: 0.16, envMapIntensity: 1.8,
          transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide,
        }),
        fluidCore: {},
        fluidPulse: {},
      };

      Object.entries(FLUID_MEDIA).forEach(([k, info]) => {
        this.mats.fluidCore[k] = new THREE.MeshStandardMaterial({
          color: lin(info.hex),
          emissive: lin(info.glow),
          emissiveIntensity: k === 'acid' || k === 'gas' || k === 'water' || k === 'diesel' ? 0.65 : 0.35,
          roughness: 0.18,
          metalness: k === 'crude' ? 0.25 : 0.08,
        });
        this.mats.fluidPulse[k] = new THREE.MeshStandardMaterial({
          color: lin(info.pulse),
          emissive: lin(info.pulse),
          emissiveIntensity: 1.15,
          roughness: 0.2,
        });
      });
    }

    _polyLen(pts) {
      const segs = [];
      let total = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const d = pts[i].distanceTo(pts[i + 1]);
        segs.push(d);
        total += d;
      }
      return { segs, total };
    }

    _samplePolyline(pts, segs, total, tNorm, outPos, outDir) {
      let dist = ((tNorm % 1) + 1) % 1 * total;
      for (let i = 0; i < segs.length; i++) {
        if (dist <= segs[i] || i === segs.length - 1) {
          const u = segs[i] > 1e-5 ? Math.min(1, dist / segs[i]) : 0;
          outPos.lerpVectors(pts[i], pts[i + 1], u);
          outDir.subVectors(pts[i + 1], pts[i]).normalize();
          return;
        }
        dist -= segs[i];
      }
    }

    /**
     * Add a complete physical 3D Conveyor Belt run with moving real 3D Resource GLBs!
     * @param {Array<[number,number,number]>} rawPts - World [x, y, z] waypoints (belt height y ~ 1.25 or 4.5 elevated)
     * @param {string} resId - Resource asset id from manifest_resources_3eras.json (e.g., 'res_e3_pcb_board')
     * @param {object} opts - { bulkU?: boolean, spacing?: number, speed?: number, itemScale?: number }
     */
    async addConveyorLine(rawPts, resId, opts = {}) {
      const pts = rawPts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      const { segs, total } = this._polyLen(pts);
      if (total < 0.5) return;

      const isBulk = !!opts.bulkU;
      const spacing = opts.spacing || 4.2;
      const speed = opts.speed || 2.8;
      const itemScale = opts.itemScale || 0.92;
      const guardMat = isBulk ? this.mats.safetyOrange : this.mats.safetyYellow;
      const beltGrp = new THREE.Group();
      this.root.add(beltGrp);

      // Build physical conveyor track bed, guardrails & steel trestle supports per segment
      const up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const len = segs[i];
        if (len < 0.05) continue;
        const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
        const dir = new THREE.Vector3().subVectors(b, a).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);

        const segGrp = new THREE.Group();
        segGrp.position.copy(mid);
        segGrp.quaternion.copy(q);

        // Dark rubber belt bed + steel chassis
        const bed = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.16, len + 0.12), this.mats.rubberBelt);
        bed.receiveShadow = true;
        segGrp.add(bed);

        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.22, len + 0.10), this.mats.steelSlate);
        frame.position.y = -0.14;
        segGrp.add(frame);

        // Twin yellow (Flat) or orange (U-Bulk) safety side guards
        [-0.84, 0.84].forEach((sx) => {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, isBulk ? 0.52 : 0.24, len + 0.10), guardMat);
          rail.position.set(sx, isBulk ? 0.18 : 0.12, 0);
          segGrp.add(rail);
        });

        // Directional flow chevron marker every 4.5m on belt side
        const nChev = Math.max(1, Math.floor(len / 4.8));
        for (let k = 0; k < nChev; k++) {
          const zOff = -len * 0.5 + (k + 0.5) * (len / nChev);
          const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 4), this.mats.fluidPulse.water);
          arrow.rotation.x = Math.PI / 2;
          arrow.position.set(0.94, 0.12, zOff);
          segGrp.add(arrow);
        }
        beltGrp.add(segGrp);

        // Ground trestle support legs every 5.5m
        const nLegs = Math.max(2, Math.ceil(len / 5.8) + 1);
        for (let k = 0; k < nLegs; k++) {
          const u = k / (nLegs - 1);
          const lp = new THREE.Vector3().lerpVectors(a, b, u);
          if (lp.y > 0.3) {
            const legH = lp.y - 0.18;
            const leg = new THREE.Mesh(new THREE.BoxGeometry(1.62, legH, 0.20), this.mats.steelDark);
            leg.position.set(lp.x, legH * 0.5, lp.z);
            leg.rotation.y = Math.atan2(dir.x, dir.z);
            beltGrp.add(leg);
          }
        }
      }

      // Count conveyor hardware triangles cleanly (approx 100% -> 58% -> 38% via shared structural count)
      const hwTris = window.ModernGLBLoader.countTriangles(beltGrp).tris;
      this.infraTris[0] += hwTris;
      this.infraTris[1] += Math.round(hwTris * 0.58);
      this.infraTris[2] += Math.round(hwTris * 0.38);

      // Instantiate real 3D Resource GLBs spaced neatly along the belt!
      const asset = this.resMap.get(resId);
      const items = [];
      if (asset) {
        const count = Math.max(2, Math.min(18, Math.floor(total / spacing)));
        const proto = await window.ModernGLBLoader.load(asset.files[this.activeLod]);
        for (let i = 0; i < count; i++) {
          const holder = new THREE.Group();
          const meshCopy = proto.clone(true);
          meshCopy.scale.setScalar(itemScale);
          holder.add(meshCopy);
          this.root.add(holder);
          items.push({
            group: holder,
            asset,
            t: i / count,
            speed: speed / total,
            itemScale,
            lodCache: { [this.activeLod]: meshCopy },
            activeLod: this.activeLod,
          });
          this.itemTris[0] += asset.lod.lod0Tris;
          this.itemTris[1] += asset.lod.lod1Tris;
          this.itemTris[2] += asset.lod.lod2Tris;
        }
      }

      const track = { pts, segs, total, items };
      this.beltTracks.push(track);
      this._placeBeltItems(track);
    }

    /**
     * Add a Captain-of-Industry Transparent Sight-Glass Color-Coded Fluid Pipe Run!
     * Exposes internal vivid fluid core + animated glowing flow-pulses + ISO color flange collars + direction cones!
     */
    addFluidPipeLine(rawPts, fluidKey, opts = {}) {
      const fm = FLUID_MEDIA[fluidKey] || FLUID_MEDIA.water;
      const coreMat = this.mats.fluidCore[fluidKey] || this.mats.fluidCore.water;
      const pulseMat = this.mats.fluidPulse[fluidKey] || this.mats.fluidPulse.water;
      const radius = opts.radius || 0.36;
      const speed = opts.speed || 4.2;

      const pts = rawPts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      const { segs, total } = this._polyLen(pts);
      if (total < 0.4) return;

      const pipeGrp = new THREE.Group();
      this.root.add(pipeGrp);
      const yAxis = new THREE.Vector3(0, 1, 0);

      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const len = segs[i];
        if (len < 0.05) continue;
        const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
        const dir = new THREE.Vector3().subVectors(b, a).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(yAxis, dir);

        const segGrp = new THREE.Group();
        segGrp.position.copy(mid);
        segGrp.quaternion.copy(q);

        // 1. Inner vivid colored liquid/gas core cylinder (clearly visible right through the glass windows!)
        const core = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, len, 10), coreMat);
        segGrp.add(core);

        // 2. Alternating opaque galvanized steel sleeves & long transparent sight-glass windows!
        const nWins = Math.max(1, Math.round(len / 5.5));
        const unitLen = len / nWins;
        for (let w = 0; w < nWins; w++) {
          const y0 = -len * 0.5 + (w + 0.5) * unitLen;
          // Sight-glass clear window (62% of each span!)
          const glass = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, unitLen * 0.62, 12, 1, true), this.mats.sightGlass);
          glass.position.y = y0;
          segGrp.add(glass);

          // Steel end collars + ISO color-coded flange rings at both sides of window!
          [-0.38, 0.38].forEach((frac) => {
            const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.04, radius * 1.04, unitLen * 0.22, 10), this.mats.steelGalv);
            sleeve.position.y = y0 + frac * unitLen;
            segGrp.add(sleeve);

            const ring = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.28, radius * 1.28, 0.16, 12), coreMat);
            ring.position.y = y0 + (frac > 0 ? 0.30 : -0.30) * unitLen;
            segGrp.add(ring);
          });

          // Crisp directional flow arrow cone mounted atop each sight window!
          const arrow = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.55, 0.55, 4), pulseMat);
          arrow.position.set(0, y0, radius * 1.15);
          segGrp.add(arrow);
        }
        pipeGrp.add(segGrp);

        // Corner elbow sphere joint + vertical steel stanchion supports
        const joint = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.16, 10, 8), this.mats.steelGalv);
        joint.position.copy(b);
        pipeGrp.add(joint);

        if (a.y > 0.6 && Math.abs(dir.y) < 0.5) {
          const legH = a.y - radius;
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, legH, 6), this.mats.steelDark);
          post.position.set(a.x, legH * 0.5, a.z);
          pipeGrp.add(post);
        }
      }

      // Animated bright flow-pulse beads gliding inside the transparent sight-glass windows!
      const nPulses = Math.max(2, Math.min(20, Math.floor(total / 3.4)));
      const pulses = [];
      const pulseGeo = new THREE.CylinderGeometry(radius * 0.78, radius * 0.78, 0.92, 8);
      for (let i = 0; i < nPulses; i++) {
        const pm = new THREE.Mesh(pulseGeo, pulseMat);
        this.root.add(pm);
        pulses.push({ mesh: pm, t: i / nPulses, speed: speed / total });
      }

      const pTris = window.ModernGLBLoader.countTriangles(pipeGrp).tris + nPulses * 32;
      this.infraTris[0] += pTris;
      this.infraTris[1] += Math.round(pTris * 0.54);
      this.infraTris[2] += Math.round(pTris * 0.32);

      const line = { pts, segs, total, pulses, fluidKey, name: fm.name };
      this.pipeLines.push(line);
      this._placePipePulses(line);
    }

    _placeBeltItems(track) {
      const pos = new THREE.Vector3();
      const dir = new THREE.Vector3();
      for (const it of track.items) {
        this._samplePolyline(track.pts, track.segs, track.total, it.t, pos, dir);
        it.group.position.set(pos.x, pos.y + 0.08, pos.z);
        it.group.rotation.y = Math.atan2(dir.x, dir.z);
      }
    }

    _placePipePulses(line) {
      const pos = new THREE.Vector3();
      const dir = new THREE.Vector3();
      const yAxis = new THREE.Vector3(0, 1, 0);
      for (const p of line.pulses) {
        this._samplePolyline(line.pts, line.segs, line.total, p.t, pos, dir);
        p.mesh.position.copy(pos);
        p.mesh.quaternion.setFromUnitVectors(yAxis, dir);
      }
    }

    async setBuildingLod(lodKey) {
      if (this.activeLod === lodKey) return;
      this.activeLod = lodKey;
      const tasks = [];
      for (const track of this.beltTracks) {
        for (const it of track.items) {
          if (it.activeLod === lodKey) continue;
          tasks.push((async () => {
            const oldM = it.lodCache[it.activeLod];
            if (oldM) oldM.visible = false;
            let nextM = it.lodCache[lodKey];
            if (!nextM) {
              nextM = await window.ModernGLBLoader.load(it.asset.files[lodKey]);
              nextM.scale.setScalar(it.itemScale);
              it.group.add(nextM);
              it.lodCache[lodKey] = nextM;
            }
            nextM.visible = true;
            it.activeLod = lodKey;
          })());
        }
      }
      await Promise.all(tasks);
    }

    setFlowEnabled(flag) {
      this.flowEnabled = !!flag;
    }

    getTotalItemCount() {
      let c = 0;
      for (const tr of this.beltTracks) c += tr.items.length;
      return c;
    }

    getLodTotals() {
      return [
        this.infraTris[0] + this.itemTris[0],
        this.infraTris[1] + this.itemTris[1],
        this.infraTris[2] + this.itemTris[2],
      ];
    }

    update(dt) {
      if (!this.flowEnabled) return;
      for (const track of this.beltTracks) {
        for (const it of track.items) {
          it.t = (it.t + dt * it.speed) % 1;
        }
        this._placeBeltItems(track);
      }
      for (const line of this.pipeLines) {
        for (const p of line.pulses) {
          p.t = (p.t + dt * p.speed) % 1;
        }
        this._placePipePulses(line);
      }
    }
  }

  window.CoIPipelineSystem = CoIPipelineSystem;
  window.COI_FLUID_MEDIA = FLUID_MEDIA;
})();
