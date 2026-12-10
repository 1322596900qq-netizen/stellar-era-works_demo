/**
 * @file rendering3d/road_mesh_builder.js
 * @description 顺应地形的 3D 分级道路、高架高速、跨水桥梁、货运铁路与中世纪古城墙网格生成器。
 *   - 严格只读仿真状态（sim.plannedSegments built、medievalRoadsArchive、timedHighways、railNet、medievalWall）
 *   - 每一路级合批为单个 BufferGeometry（极低 DrawCall），支持距离 LOD（远景隐藏三级细路）
 */
(function () {
  window.City3D = window.City3D || {};

  function srgbHex(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  /**
   * 轻量动态三角网格累加器（位置 + 法线 + 顶点色）
   */
  class MeshAccumulator {
    constructor(initVerts = 8192) {
      this.cap = initVerts;
      this.count = 0;
      this.pos = new Float32Array(this.cap * 3);
      this.norm = new Float32Array(this.cap * 3);
      this.col = new Float32Array(this.cap * 3);
    }

    _ensure(extra) {
      if (this.count + extra <= this.cap) return;
      while (this.cap < this.count + extra) this.cap *= 2;
      const nPos = new Float32Array(this.cap * 3);
      const nNorm = new Float32Array(this.cap * 3);
      const nCol = new Float32Array(this.cap * 3);
      nPos.set(this.pos.subarray(0, this.count * 3));
      nNorm.set(this.norm.subarray(0, this.count * 3));
      nCol.set(this.col.subarray(0, this.count * 3));
      this.pos = nPos;
      this.norm = nNorm;
      this.col = nCol;
    }

    pushQuad(p0, p1, p2, p3, nx, ny, nz, r, g, b) {
      this._ensure(6);
      const o = this.count * 3;
      const P = this.pos, N = this.norm, C = this.col;
      const verts = [p0, p1, p2, p0, p2, p3];
      for (let i = 0; i < 6; i++) {
        const k = o + i * 3;
        const v = verts[i];
        P[k] = v[0]; P[k + 1] = v[1]; P[k + 2] = v[2];
        N[k] = nx;   N[k + 1] = ny;   N[k + 2] = nz;
        C[k] = r;    C[k + 1] = g;    C[k + 2] = b;
      }
      this.count += 6;
    }

    pushBox(cx, cy, cz, sx, sy, sz, yaw, r, g, b) {
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const ca = Math.cos(yaw), sa = Math.sin(yaw);
      const pt = (lx, ly, lz) => [
        cx + lx * ca - lz * sa,
        cy + ly,
        cz + lx * sa + lz * ca,
      ];
      const p000 = pt(-hx, -hy, -hz), p100 = pt(hx, -hy, -hz);
      const p110 = pt(hx, hy, -hz),   p010 = pt(-hx, hy, -hz);
      const p001 = pt(-hx, -hy, hz),  p101 = pt(hx, -hy, hz);
      const p111 = pt(hx, hy, hz),    p011 = pt(-hx, hy, hz);
      // 顶面
      this.pushQuad(p010, p011, p111, p110, 0, 1, 0, r * 1.05, g * 1.05, b * 1.05);
      // 四侧面
      this.pushQuad(p001, p101, p111, p011, sa, 0, ca, r * 0.88, g * 0.88, b * 0.88);
      this.pushQuad(p100, p000, p010, p110, -sa, 0, -ca, r * 0.82, g * 0.82, b * 0.82);
      this.pushQuad(p101, p100, p110, p111, ca, 0, -sa, r * 0.92, g * 0.92, b * 0.92);
      this.pushQuad(p000, p001, p011, p010, -ca, 0, sa, r * 0.78, g * 0.78, b * 0.78);
    }

    toBufferGeometry() {
      if (this.count === 0) return null;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.count * 3), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(this.norm.slice(0, this.count * 3), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, this.count * 3), 3));
      geo.computeBoundingSphere();
      return geo;
    }
  }

  class RoadSystem {
    constructor(scene, field, sim, terrain) {
      this.scene = scene;
      this.field = field;
      this.sim = sim;
      this.terrain = terrain;

      this.group = new THREE.Group();
      this.group.name = 'RoadSystemGroup';
      this.scene.add(this.group);

      this.meshes = {};
      this.showBlueprints = false;
      this._sig = '';
      this._lastRebuildMs = 0;

      this.palette = {
        highwayDeck: srgbHex(0xe89c38),
        highwayEdge: srgbHex(0x524b44),
        major: srgbHex(0x6b7480),
        arterial: srgbHex(0x808994),
        minor: srgbHex(0x98a0a8),
        medievalMain: srgbHex(0xc2ad8a),
        medievalLane: srgbHex(0xd1be9d),
        railTrack: srgbHex(0x594a42),
        bridgePier: srgbHex(0x9b968e),
        bridgeDeck: srgbHex(0x7d7a74),
        wallStone: srgbHex(0xa89f91),
        wallCap: srgbHex(0x7d7468),
        blueprint: srgbHex(0x38bdf8),
      };

      this.sharedMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.05,
        side: THREE.DoubleSide,
      });

      this.blueprintMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      });
    }

    _computeSignature() {
      const sim = this.sim;
      if (!sim) return '';
      const built = sim._builtSegCount || 0;
      const arch = sim.medievalRoadsArchive ? sim.medievalRoadsArchive.length : 0;
      const hw = sim.timedHighways ? sim.timedHighways.length : 0;
      const rail = (sim.railNet && sim.railNet.lines) ? sim.railNet.lines.length : 0;
      const wall = sim.medievalWall ? (sim.medievalWall.builtSides || 0) : 0;
      const fl = sim.farmlandLanes ? sim.farmlandLanes.length : 0;
      const pr = sim.playerRoads ? sim.playerRoads.length : 0;
      const bp = this.showBlueprints ? (sim.activePlannedSegments ? sim.activePlannedSegments.length : 0) : 0;
      const bf = this.field && ((this.field.terrain && this.field.terrain.bayField) || ((this.field.terrain && this.field.terrain.bayField) || this.field.bayField));
      const ox = bf ? bf.originX.toFixed(0) : '0';
      const oy = bf ? bf.originY.toFixed(0) : '0';
      return `${built}|${arch}|${hw}|${rail}|${wall}|${fl}|${pr}|${bp}|${sim.isMedieval ? 1 : 0}|${ox}|${oy}`;
    }

    syncIfNeeded(force = false) {
      const sig = this._computeSignature();
      if (!force && sig === this._sig) return false;
      const now = performance.now();
      if (!force && now - this._lastRebuildMs < 240) return false;
      this._sig = sig;
      this._lastRebuildMs = now;
      this.rebuild();
      return true;
    }

    _pushRibbonSegment(acc, bridgeAcc, ax, az, bx, bz, halfW, yLift, col, opts = {}) {
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 1.5) return;
      const nx = -dz / len, nz = dx / len;

      const ea = this.terrain.sampleElevation(ax, az);
      const eb = this.terrain.sampleElevation(bx, bz);
      const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
      const em = this.terrain.sampleElevation(mx, mz);

      const overWater = this.terrain.isWater(ax, az) || this.terrain.isWater(bx, bz) || this.terrain.isWater(mx, mz) || em < 0.8;
      const isViaduct = Boolean(opts.elevated);

      let ya = ea + yLift;
      let yb = eb + yLift;
      if (overWater) {
        const bridgeH = opts.bridgeHeight || 10.5;
        ya = Math.max(ea + yLift, bridgeH);
        yb = Math.max(eb + yLift, bridgeH);
      } else if (isViaduct) {
        ya = ea + (opts.viaductLift || 8.5);
        yb = eb + (opts.viaductLift || 8.5);
      }

      const targetAcc = overWater ? bridgeAcc : acc;
      const c = overWater && opts.bridgeColor ? opts.bridgeColor : col;
      const p0 = [ax + nx * halfW, ya, az + nz * halfW];
      const p1 = [ax - nx * halfW, ya, az - nz * halfW];
      const p2 = [bx - nx * halfW, yb, bz - nz * halfW];
      const p3 = [bx + nx * halfW, yb, bz + nz * halfW];
      targetAcc.pushQuad(p0, p1, p2, p3, 0, 1, 0, c.r, c.g, c.b);

      // 桥梁护栏与桥墩
      if ((overWater || isViaduct) && bridgeAcc) {
        const pierC = this.palette.bridgePier;
        const railH = 1.6;
        // 两侧护栏
        const l0 = [p0[0], p0[1], p0[2]], l1 = [p3[0], p3[1], p3[2]];
        const l2 = [p3[0], p3[1] + railH, p3[2]], l3 = [p0[0], p0[1] + railH, p0[2]];
        bridgeAcc.pushQuad(l0, l1, l2, l3, nx, 0.2, nz, pierC.r, pierC.g, pierC.b);

        const r0 = [p1[0], p1[1], p1[2]], r1 = [p2[0], p2[1], p2[2]];
        const r2 = [p2[0], p2[1] + railH, p2[2]], r3 = [p1[0], p1[1] + railH, p1[2]];
        bridgeAcc.pushQuad(r1, r0, r3, r2, -nx, 0.2, -nz, pierC.r, pierC.g, pierC.b);

        // 桥墩（每隔 ~38m 落一根入水/入地桥墩）
        if (len >= 18) {
          const pierY = (ya + yb) * 0.5;
          const groundY = Math.min(em, -8);
          const pierH = Math.max(4, pierY - groundY);
          const yaw = Math.atan2(dx, dz);
          bridgeAcc.pushBox(mx, groundY + pierH * 0.5, mz, Math.max(2.6, halfW * 1.15), pierH, 3.2, yaw, pierC.r, pierC.g, pierC.b);
        }
      }
    }

    _pushPolyline(acc, bridgeAcc, pts, halfW, yLift, col, opts = {}) {
      if (!pts || pts.length < 2) return;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        if (!a || !b) continue;
        this._pushRibbonSegment(acc, bridgeAcc, a.x, a.y, b.x, b.y, halfW, yLift, col, opts);
      }
    }

    _setLayerMesh(key, acc, mat) {
      if (this.meshes[key]) {
        this.group.remove(this.meshes[key]);
        this.meshes[key].geometry.dispose();
        delete this.meshes[key];
      }
      const geo = acc.toBufferGeometry();
      if (!geo) return;
      const mesh = new THREE.Mesh(geo, mat || this.sharedMat);
      mesh.receiveShadow = true;
      mesh.castShadow = (key === 'bridges' || key === 'wall' || key === 'highways');
      this.group.add(mesh);
      this.meshes[key] = mesh;
    }

    rebuild() {
      const sim = this.sim;
      if (!sim) return;

      const majorAcc = new MeshAccumulator(8192);
      const arterialAcc = new MeshAccumulator(8192);
      const minorAcc = new MeshAccumulator(16384);
      const highwayAcc = new MeshAccumulator(4096);
      const railAcc = new MeshAccumulator(4096);
      const bridgeAcc = new MeshAccumulator(4096);
      const wallAcc = new MeshAccumulator(2048);
      const bpAcc = new MeshAccumulator(4096);

      const isMed = Boolean(sim.isMedieval);
      const pal = this.palette;

      // 1. 归档中世纪老路（跨时代保留）
      if (sim.medievalRoadsArchive && sim.medievalRoadsArchive.length) {
        for (const r of sim.medievalRoadsArchive) {
          const hw = r.tier === 'major' ? 5.2 : (r.tier === 'arterial' ? 3.8 : 2.6);
          const col = r.tier === 'major' ? pal.medievalMain : pal.medievalLane;
          const acc = r.tier === 'minor' ? minorAcc : (r.tier === 'arterial' ? arterialAcc : majorAcc);
          this._pushPolyline(acc, bridgeAcc, r.pts, hw, 0.52, col, { bridgeHeight: 8.5, bridgeColor: pal.bridgeDeck });
        }
      }

      // 2. 当前已建道路段（plannedSegments state === 'built'）
      const segs = sim.plannedSegments || [];
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (!s || !s.a || !s.b) continue;
        if (s.state === 'built') {
          if (s.tier === 'major') {
            this._pushRibbonSegment(
              majorAcc, bridgeAcc, s.a.x, s.a.y, s.b.x, s.b.y,
              isMed ? 5.6 : 7.8, 0.68,
              isMed ? pal.medievalMain : pal.major,
              { bridgeHeight: 10.0, bridgeColor: pal.bridgeDeck }
            );
          } else if (s.tier === 'arterial') {
            this._pushRibbonSegment(
              arterialAcc, bridgeAcc, s.a.x, s.a.y, s.b.x, s.b.y,
              isMed ? 4.0 : 5.4, 0.56,
              isMed ? pal.medievalLane : pal.arterial,
              { bridgeHeight: 9.0, bridgeColor: pal.bridgeDeck }
            );
          } else {
            this._pushRibbonSegment(
              minorAcc, bridgeAcc, s.a.x, s.a.y, s.b.x, s.b.y,
              isMed ? 2.6 : 3.2, 0.44,
              isMed ? pal.medievalLane : pal.minor,
              { bridgeHeight: 8.0, bridgeColor: pal.bridgeDeck }
            );
          }
        } else if (this.showBlueprints && s.state === 'planned') {
          this._pushRibbonSegment(bpAcc, null, s.a.x, s.a.y, s.b.x, s.b.y, 2.8, 1.15, pal.blueprint);
        }
      }

      // 3. 玩家自修道路
      if (sim.playerRoads && sim.playerRoads.length) {
        for (const r of sim.playerRoads) {
          const hw = r.tier === 'major' ? 7.5 : (r.tier === 'arterial' ? 5.2 : 3.2);
          this._pushPolyline(majorAcc, bridgeAcc, r.pts, hw, 0.72, pal.major, { bridgeHeight: 10.0, bridgeColor: pal.bridgeDeck });
        }
      }

      // 4. 农田小径与对外商道
      if (sim.tradeRoads && sim.tradeRoads.length) {
        for (const tr of sim.tradeRoads) {
          if (tr.state === 'built' || tr.builtIdx > 1) {
            const pts = tr.state === 'built' ? tr.pts : tr.pts.slice(0, tr.builtIdx + 1);
            this._pushPolyline(arterialAcc, bridgeAcc, pts, 4.4, 0.58, pal.medievalMain, { bridgeHeight: 8.5, bridgeColor: pal.bridgeDeck });
          }
        }
      }
      if (sim.farmlandLanes && sim.farmlandLanes.length) {
        for (const fl of sim.farmlandLanes) {
          if (fl.state === 'built' || fl.builtIdx > 1) {
            const pts = fl.state === 'built' ? fl.pts : fl.pts.slice(0, fl.builtIdx + 1);
            this._pushPolyline(minorAcc, bridgeAcc, pts, 2.2, 0.42, pal.medievalLane, { bridgeHeight: 7.5 });
          }
        }
      }

      // 5. 高速公路（立体高架 + 跨海大桥）
      if (sim.timedHighways && sim.timedHighways.length) {
        for (const hw of sim.timedHighways) {
          const isElevated = hw.kind === 'viaduct' || hw.kind === 'elevated';
          this._pushPolyline(highwayAcc, bridgeAcc, hw.pts, 11.0, 1.1, pal.highwayDeck, {
            elevated: isElevated,
            viaductLift: 9.5,
            bridgeHeight: 15.5,
            bridgeColor: pal.highwayDeck,
          });
        }
      }

      // 6. 货运铁路
      if (sim.railNet && sim.railNet.lines && sim.railNet.lines.length) {
        for (const ln of sim.railNet.lines) {
          if (ln.demolished || !ln.pts) continue;
          const endIdx = typeof ln.builtIdx === 'number' ? Math.min(ln.pts.length, ln.builtIdx + 1) : ln.pts.length;
          if (endIdx < 2) continue;
          this._pushPolyline(railAcc, bridgeAcc, ln.pts.slice(0, endIdx), 4.2, 0.85, pal.railTrack, {
            bridgeHeight: 12.0,
            bridgeColor: pal.railTrack,
          });
        }
      }

      // 7. 中世纪闭合古城墙与城门塔楼
      if (sim.medievalWall && sim.medievalWall.verts && sim.medievalWall.verts.length >= 3) {
        const verts = sim.medievalWall.verts;
        const sides = Math.min(verts.length, sim.medievalWall.builtSides || verts.length);
        const wc = pal.wallStone;
        const wcap = pal.wallCap;
        for (let i = 0; i < sides; i++) {
          const a = verts[i];
          const b = verts[(i + 1) % verts.length];
          const dx = b.x - a.x, dz = b.y - a.y;
          const len = Math.hypot(dx, dz);
          if (len < 4) continue;
          const mx = (a.x + b.x) * 0.5, mz = (a.y + b.y) * 0.5;
          if (this.terrain.isWater(mx, mz)) continue;
          const elev = this.terrain.sampleElevation(mx, mz);
          const yaw = Math.atan2(dx, dz);
          // 城墙主体
          wallAcc.pushBox(mx, elev + 5.0, mz, 5.2, 10.5, len + 2.0, yaw, wc.r, wc.g, wc.b);
          // 转角箭楼
          const ea = this.terrain.sampleElevation(a.x, a.y);
          wallAcc.pushBox(a.x, ea + 7.5, a.y, 10.5, 15.5, 10.5, yaw, wc.r * 0.96, wc.g * 0.96, wc.b * 0.96);
          wallAcc.pushBox(a.x, ea + 16.0, a.y, 11.8, 2.2, 11.8, yaw, wcap.r, wcap.g, wcap.b);
        }
      }

      this._setLayerMesh('major', majorAcc);
      this._setLayerMesh('arterial', arterialAcc);
      this._setLayerMesh('minor', minorAcc);
      this._setLayerMesh('highways', highwayAcc);
      this._setLayerMesh('rail', railAcc);
      this._setLayerMesh('bridges', bridgeAcc);
      this._setLayerMesh('wall', wallAcc);
      this._setLayerMesh('blueprints', bpAcc, this.blueprintMat);
    }

    /**
     * 距离 LOD 控制（对齐 RL17 防糊原则：远景隐藏三级细路）
     */
    updateLOD(cameraDist) {
      if (this.meshes.minor) {
        this.meshes.minor.visible = cameraDist < 3800;
      }
      if (this.meshes.arterial) {
        this.meshes.arterial.visible = cameraDist < 6800;
      }
    }

    dispose() {
      for (const k of Object.keys(this.meshes)) {
        this.group.remove(this.meshes[k]);
        this.meshes[k].geometry.dispose();
      }
      this.meshes = {};
      this.sharedMat.dispose();
      this.blueprintMat.dispose();
    }
  }

  window.City3D.RoadSystem = RoadSystem;
})();
