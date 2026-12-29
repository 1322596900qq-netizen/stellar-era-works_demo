// js/maglev_pipeline_renderer.js
// Era 4 Hard-Sci-Fi Contactless Superconducting Maglev Guideway & Magnetic-Confinement Transparent Plasma Conduit Engine!
// Features:
//  1. Builds sleek Titanium-White + Dark-Carbon Contactless Maglev Logistics Rails with twin glowing Electric-Cyan
//     Meissner levitation strips connecting Era 4 fusion/collider/Dyson facilities!
//  2. Glides REAL 3D Era 4 Sci-Fi Product GLBs (Antimatter Penning Bottles, Quantum Chips, Superconducting Coils,
//     Photon Solar Sails, Dyson Frame Nodes, Strangelet Cores, Warp Cores, Nanobot Capsules, Antimatter Warheads)
//     FLOATING CONTACTLESSLY 0.24m in mid-air above glowing magnetic carrier sleds, with LOD0-LOD2 switching!
//  3. Builds Transparent Magnetic-Confinement Energy/Plasma Pipes across all 6 glowing sci-fi media (Helium-3,
//     Deuterium-Tritium, Antimatter Positron Stream, QGP Dyson Energy Plasma, Nanobot Colloid, SF6 Greenhouse Gas)
//     clamped by dark superconducting Helmholtz pinch-coil collars and animated plasma energy pulses!
(function () {
  'use strict';

  const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear();

  const PLASMA_MEDIA = {
    he3:  { name: '氦-3 Helium-3',     hex: '#8fe1ff', glow: '#3894db', pulse: '#d9f6ff' },
    deut: { name: '氘氚 D-T Fuel',     hex: '#1fdbef', glow: '#14adc4', pulse: '#a3fbff' },
    anti: { name: '反物质 Antimatter', hex: '#eb42e0', glow: '#c922bd', pulse: '#ffb8fa' },
    qgp:  { name: '夸克等离子 QGP',    hex: '#ffc22e', glow: '#e08b12', pulse: '#fff09e' },
    nano: { name: '纳米胶体 Nanobot',  hex: '#42eba8', glow: '#1e9e6c', pulse: '#b3ffe0' },
    sf6:  { name: '六氟化硫 SF6',      hex: '#f57a2e', glow: '#ad4210', pulse: '#ffc496' },
  };

  class SciFiMaglevPipelineSystem {
    constructor(parentGroup, futureManifest) {
      this.root = new THREE.Group();
      this.root.name = 'era4_maglev_plasma_pipelines';
      parentGroup.add(this.root);

      this.resMap = new Map(futureManifest.assets.map((a) => [a.id, a]));
      this.flowEnabled = true;
      this.activeLod = 'lod0';
      this._time = 0;

      this.maglevTracks = []; // { pts, segs, total, items: [{ group, sled, t, speed, phase, asset, itemScale, lodCache, activeLod }] }
      this.plasmaLines = [];  // { pts, segs, total, pulses: [{ mesh, t, speed }] }
      this.infraTris = [0, 0, 0];
      this.itemTris = [0, 0, 0];

      this.mats = {
        tiWhite:     new THREE.MeshStandardMaterial({ color: lin(0xe2eaf2), metalness: 0.26, roughness: 0.28 }),
        carbonFrame: new THREE.MeshStandardMaterial({ color: lin(0x1f2530), metalness: 0.58, roughness: 0.36 }),
        mechDark:    new THREE.MeshStandardMaterial({ color: lin(0x313845), metalness: 0.78, roughness: 0.28 }),
        copperBus:   new THREE.MeshStandardMaterial({ color: lin(0xd67c38), metalness: 0.88, roughness: 0.22 }),
        emCyan:      new THREE.MeshStandardMaterial({ color: lin(0x38ebff), emissive: lin(0x1ec8e8), emissiveIntensity: 1.45, roughness: 0.18 }),
        cryoGlass:   new THREE.MeshStandardMaterial({
          color: lin(0xc8efff), roughness: 0.05, metalness: 0.16, envMapIntensity: 2.0,
          transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide,
        }),
        plasmaCore: {},
        plasmaPulse: {},
      };

      Object.entries(PLASMA_MEDIA).forEach(([k, info]) => {
        this.mats.plasmaCore[k] = new THREE.MeshStandardMaterial({
          color: lin(info.hex),
          emissive: lin(info.glow),
          emissiveIntensity: 1.15,
          roughness: 0.14,
          metalness: k === 'nano' ? 0.42 : 0.10,
        });
        this.mats.plasmaPulse[k] = new THREE.MeshStandardMaterial({
          color: lin(info.pulse),
          emissive: lin(info.pulse),
          emissiveIntensity: 1.75,
          roughness: 0.14,
        });
      });

      this._sledGeo = new THREE.CylinderGeometry(0.68, 0.56, 0.10, 8);
      this._sledRingGeo = new THREE.CylinderGeometry(0.72, 0.72, 0.05, 8);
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

    async addMaglevLine(rawPts, resId, opts = {}) {
      const pts = rawPts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      const { segs, total } = this._polyLen(pts);
      if (total < 0.5) return;

      const spacing = opts.spacing || 4.8;
      const speed = opts.speed || 3.6;
      const itemScale = opts.itemScale || 0.90;
      const railGrp = new THREE.Group();
      this.root.add(railGrp);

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

        // Dark carbon linear-motor stator bed + central superconducting copper bus
        const stator = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.14, len + 0.10), this.mats.carbonFrame);
        stator.receiveShadow = true;
        segGrp.add(stator);

        const bus = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.05, len + 0.08), this.mats.copperBus);
        bus.position.y = 0.09;
        segGrp.add(bus);

        // Twin Titanium-White Composite Side Fairings + Glowing Cyan Meissner Levitation Strips!
        [-0.80, 0.80].forEach((sx) => {
          const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, len + 0.12), this.mats.tiWhite);
          fairing.position.set(sx, 0.04, 0);
          segGrp.add(fairing);

          const coil = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, len + 0.08), this.mats.emCyan);
          coil.position.set(sx * 0.72, 0.09, 0);
          segGrp.add(coil);
        });
        railGrp.add(segGrp);

        // Sleek tapered titanium support pylons every 6.5m
        const nLegs = Math.max(2, Math.ceil(len / 6.5) + 1);
        for (let k = 0; k < nLegs; k++) {
          const u = k / (nLegs - 1);
          const lp = new THREE.Vector3().lerpVectors(a, b, u);
          if (lp.y > 0.32) {
            const legH = lp.y - 0.12;
            const pylon = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, legH, 8), this.mats.tiWhite);
            pylon.position.set(lp.x, legH * 0.5, lp.z);
            railGrp.add(pylon);
          }
        }
      }

      const hwTris = window.FutureGLBLoader.countTriangles(railGrp).tris;
      this.infraTris[0] += hwTris;
      this.infraTris[1] += Math.round(hwTris * 0.56);
      this.infraTris[2] += Math.round(hwTris * 0.35);

      // Spawn real 3D Era 4 Sci-Fi Products hovering contactlessly 0.24m above the maglev rail!
      const asset = this.resMap.get(resId);
      const items = [];
      if (asset) {
        const count = Math.max(2, Math.min(18, Math.floor(total / spacing)));
        const proto = await window.FutureGLBLoader.load(asset.files[this.activeLod]);
        for (let i = 0; i < count; i++) {
          const holder = new THREE.Group();
          const sled = new THREE.Mesh(this._sledGeo, this.mats.mechDark);
          const sledGlow = new THREE.Mesh(this._sledRingGeo, this.mats.emCyan);
          sledGlow.position.y = -0.04;
          sled.add(sledGlow);
          holder.add(sled);

          const meshCopy = proto.clone(true);
          meshCopy.scale.setScalar(itemScale);
          meshCopy.position.y = 0.06;
          holder.add(meshCopy);
          this.root.add(holder);

          items.push({
            group: holder,
            asset,
            t: i / count,
            phase: i * 0.9,
            speed: speed / total,
            itemScale,
            lodCache: { [this.activeLod]: meshCopy },
            activeLod: this.activeLod,
          });
          this.itemTris[0] += asset.lod.lod0Tris + 32;
          this.itemTris[1] += asset.lod.lod1Tris + 32;
          this.itemTris[2] += asset.lod.lod2Tris + 32;
        }
      }

      const track = { pts, segs, total, items };
      this.maglevTracks.push(track);
      this._placeMaglevItems(track);
    }

    addPlasmaPipeLine(rawPts, plasmaKey, opts = {}) {
      const pm = PLASMA_MEDIA[plasmaKey] || PLASMA_MEDIA.deut;
      const coreMat = this.mats.plasmaCore[plasmaKey] || this.mats.plasmaCore.deut;
      const pulseMat = this.mats.plasmaPulse[plasmaKey] || this.mats.plasmaPulse.deut;
      const radius = opts.radius || 0.36;
      const speed = opts.speed || 5.2;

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

        // 1. Glowing magnetically-pinched inner plasma core beam!
        const core = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, len, 10), coreMat);
        segGrp.add(core);

        // 2. Full-length crystal-clear vacuum confinement jacket!
        const glass = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 12, 1, true), this.mats.cryoGlass);
        segGrp.add(glass);

        // 3. Periodic Dark Superconducting Helmholtz Pinch-Coil Collars + Copper End Flanges!
        const nCoils = Math.max(2, Math.round(len / 2.8));
        for (let c = 0; c < nCoils; c++) {
          const y0 = -len * 0.5 + (c + 0.5) * (len / nCoils);
          const coil = new THREE.Mesh(
            new THREE.CylinderGeometry(radius * 1.28, radius * 1.28, 0.22, 12),
            (c === 0 || c === nCoils - 1) ? this.mats.copperBus : this.mats.mechDark
          );
          coil.position.y = y0;
          segGrp.add(coil);
        }
        pipeGrp.add(segGrp);

        // Superconducting deflection sphere at bend vertex + titanium stanchion post
        const joint = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.24, 12, 10), this.mats.tiWhite);
        joint.position.copy(b);
        pipeGrp.add(joint);

        if (a.y > 0.65 && Math.abs(dir.y) < 0.5) {
          const legH = a.y - radius;
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, legH, 8), this.mats.carbonFrame);
          post.position.set(a.x, legH * 0.5, a.z);
          pipeGrp.add(post);
        }
      }

      // High-velocity glowing plasma wave-packet pulses inside the transparent confinement tube!
      const nPulses = Math.max(2, Math.min(22, Math.floor(total / 3.2)));
      const pulses = [];
      const pulseGeo = new THREE.CylinderGeometry(radius * 0.72, radius * 0.72, 1.05, 8);
      for (let i = 0; i < nPulses; i++) {
        const pMesh = new THREE.Mesh(pulseGeo, pulseMat);
        this.root.add(pMesh);
        pulses.push({ mesh: pMesh, t: i / nPulses, speed: speed / total });
      }

      const pTris = window.FutureGLBLoader.countTriangles(pipeGrp).tris + nPulses * 32;
      this.infraTris[0] += pTris;
      this.infraTris[1] += Math.round(pTris * 0.54);
      this.infraTris[2] += Math.round(pTris * 0.32);

      const line = { pts, segs, total, pulses, plasmaKey, name: pm.name };
      this.plasmaLines.push(line);
      this._placePlasmaPulses(line);
    }

    _placeMaglevItems(track) {
      const pos = new THREE.Vector3();
      const dir = new THREE.Vector3();
      for (const it of track.items) {
        this._samplePolyline(track.pts, track.segs, track.total, it.t, pos, dir);
        const hoverBob = Math.sin(this._time * 2.8 + it.phase) * 0.035;
        it.group.position.set(pos.x, pos.y + 0.26 + hoverBob, pos.z);
        it.group.rotation.y = Math.atan2(dir.x, dir.z);
      }
    }

    _placePlasmaPulses(line) {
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
      for (const track of this.maglevTracks) {
        for (const it of track.items) {
          if (it.activeLod === lodKey) continue;
          tasks.push((async () => {
            const oldM = it.lodCache[it.activeLod];
            if (oldM) oldM.visible = false;
            let nextM = it.lodCache[lodKey];
            if (!nextM) {
              nextM = await window.FutureGLBLoader.load(it.asset.files[lodKey]);
              nextM.scale.setScalar(it.itemScale);
              nextM.position.y = 0.06;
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
      for (const tr of this.maglevTracks) c += tr.items.length;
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
      this._time += dt;
      for (const track of this.maglevTracks) {
        for (const it of track.items) {
          it.t = (it.t + dt * it.speed) % 1;
        }
        this._placeMaglevItems(track);
      }
      for (const line of this.plasmaLines) {
        for (const p of line.pulses) {
          p.t = (p.t + dt * p.speed) % 1;
        }
        this._placePlasmaPulses(line);
      }
    }
  }

  window.SciFiMaglevPipelineSystem = SciFiMaglevPipelineSystem;
  window.ERA4_PLASMA_MEDIA = PLASMA_MEDIA;
})();
