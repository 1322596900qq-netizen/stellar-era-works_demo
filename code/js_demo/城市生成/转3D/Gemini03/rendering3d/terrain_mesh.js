/**
 * @file rendering3d/terrain_mesh.js
 * @description 3D 地形网格与水体渲染器 V2.1：
 * 严格复用 Gemini02 的 BayTerrainField (heightMap / waterMask / mountainMask) 与 TerrainManager.features
 * (urban_hill / mountain / urban_lake / lake / marsh / crater)。
 * 采用「260×260 3D 高程网格 + 1024×1024 高清程序化地貌贴图」方案（单 DrawCall），彻底消除海岸锯齿，
 * 清晰区分：海湾水体 -> 细腻沙滩岸线 -> 翠绿草地 -> 暖黄/赭褐土地 -> 岩壁山地 -> 高峰雪顶。
 */
(function () {
  window.City3D = window.City3D || {};

  function srgbHex(hex) {
    return new THREE.Color(hex).convertSRGBToLinear();
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(e0, e1, x) {
    const t = clamp((x - e0) / ((e1 - e0) || 1e-6), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function lerpRGB(c1, c2, t) {
    t = clamp(t, 0, 1);
    return [
      c1[0] + (c2[0] - c1[0]) * t,
      c1[1] + (c2[1] - c1[1]) * t,
      c1[2] + (c2[2] - c1[2]) * t,
    ];
  }

  // 轻量确定性 2D 连续噪声，用于草地与土地的自然斑块过渡
  function hash2(ix, iz) {
    let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  function valueNoise2D(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz);
    const b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1);
    const d = hash2(ix + 1, iz + 1);
    return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
  }

  function fbm2D(x, z) {
    return (
      valueNoise2D(x, z) * 0.56 +
      valueNoise2D(x * 2.07 + 17.3, z * 2.07 - 9.1) * 0.29 +
      valueNoise2D(x * 4.19 - 5.4, z * 4.19 + 23.8) * 0.15
    );
  }

  function pointInPoly(px, py, poly) {
    if (!poly || poly.length < 3) return false;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > py) !== (yj > py)) &&
        (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-6) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  // sRGB 0..255 多地貌调色板（草地 / 土地 / 山地 层次分明）
  const RGB = {
    deepWater:   [22, 58, 86],
    shallowBed:  [46, 112, 138],
    beach:       [216, 198, 152],
    lushGrass:   [102, 154, 72],  // 低地青翠草地
    meadowGrass: [128, 174, 86],  // 平原草地
    dryGrass:    [164, 176, 98],  // 草土过渡
    lightSoil:   [206, 180, 122], // 浅黄土地（呼应 Gemini02 CSL_BANDS）
    loamSoil:    [182, 144, 88],  // 暖褐土地/台地
    darkSoil:    [148, 114, 70],  // 山麓深褐土
    marshMoss:   [92, 124, 86],   // 沼泽湿地
    parkGreen:   [92, 166, 80],   // 城市公园绿地
    mtnEarth:    [138, 110, 74],  // 山地土坡
    cliffRock:   [114, 106, 96],  // 山地灰褐岩壁
    highRock:    [148, 142, 132], // 高山岩脊
    snowCap:     [232, 236, 240], // 极高峰雪顶
  };

  class TerrainSystem {
    constructor(scene, field) {
      this.scene = scene;
      this.field = field;
      this.group = new THREE.Group();
      this.group.name = 'TerrainGroup';
      this.scene.add(this.group);

      this.terrainMesh = null;
      this.terrainTex = null;
      this.waterMesh = null;
      this.seabedMesh = null;
      this._sig = '';
      this._waterTime = 0;

      this._createStaticWaterAndSeabed();
    }

    _createStaticWaterAndSeabed() {
      const bedGeo = new THREE.PlaneGeometry(36000, 36000);
      bedGeo.rotateX(-Math.PI / 2);
      const bedMat = new THREE.MeshBasicMaterial({
        color: srgbHex(0x10293e),
      });
      this.seabedMesh = new THREE.Mesh(bedGeo, bedMat);
      this.seabedMesh.position.y = -48;
      this.group.add(this.seabedMesh);

      const waterGeo = new THREE.PlaneGeometry(32000, 32000, 1, 1);
      waterGeo.rotateX(-Math.PI / 2);
      const waterMat = new THREE.MeshStandardMaterial({
        color: srgbHex(0x2d7ea3),
        roughness: 0.22,
        metalness: 0.10,
        transparent: true,
        opacity: 0.84,
      });
      this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
      this.waterMesh.position.y = 0.0;
      this.waterMesh.receiveShadow = true;
      this.group.add(this.waterMesh);
    }

    _getBayField() {
      return this.field && ((this.field.terrain && this.field.terrain.bayField) || this.field.bayField);
    }

    isWater(wx, wy) {
      const bf = this._getBayField();
      if (bf && bf.active) {
        const idx = bf._toIdx(wx, wy);
        if (idx >= 0 && bf.waterMask[idx] >= 1) return true;
      }
      const tm = this.field && this.field.terrain;
      if (tm && tm.features && tm.features.length) {
        for (let i = 0; i < tm.features.length; i++) {
          const f = tm.features[i];
          if ((f.type === 'lake' || f.type === 'urban_lake') && f.poly) {
            const dx = wx - f.cx, dy = wy - f.cy;
            const r = (f.radius || 260) * 1.35;
            if (dx * dx + dy * dy <= r * r && pointInPoly(wx, wy, f.poly)) return true;
          }
        }
      }
      return false;
    }

    isMountain(wx, wy) {
      const bf = this._getBayField();
      if (bf && bf.active) {
        const idx = bf._toIdx(wx, wy);
        if (idx >= 0 && bf.mountainMask[idx] === 1) return true;
      }
      const tm = this.field && this.field.terrain;
      if (tm && tm.features && tm.features.length) {
        for (let i = 0; i < tm.features.length; i++) {
          const f = tm.features[i];
          if ((f.type === 'mountain' || f.type === 'urban_hill') && f.poly) {
            const dx = wx - f.cx, dy = wy - f.cy;
            const r = (f.radius || 260) * 1.35;
            if (dx * dx + dy * dy <= r * r && pointInPoly(wx, wy, f.poly)) return true;
          }
        }
      }
      return false;
    }

    _sampleFeatureMod(wx, wy) {
      const tm = this.field && this.field.terrain;
      if (!tm || !tm.features || !tm.features.length) return null;

      let deltaH = 0;
      let kind = null;
      let isPark = false;

      for (let i = 0; i < tm.features.length; i++) {
        const f = tm.features[i];
        if (!f.poly || f.poly.length < 3) continue;
        const r = Math.max(80, f.radius || 220);
        const dx = wx - f.cx;
        const dy = wy - f.cy;
        const d2 = dx * dx + dy * dy;
        const bound = r * 1.55;
        if (d2 > bound * bound) continue;

        const dist = Math.sqrt(d2);
        const falloff = smoothstep(bound, 0, dist);
        const inPoly = pointInPoly(wx, wy, f.poly);

        if (f.type === 'mountain') {
          if (inPoly || falloff > 0.15) {
            const hAdd = (inPoly ? 1.0 : falloff * 0.7) * Math.pow(falloff, 0.85) * 145.0;
            if (hAdd > deltaH) { deltaH = hAdd; kind = 'mountain'; }
          }
        } else if (f.type === 'urban_hill') {
          if (inPoly || falloff > 0.25) {
            const hAdd = Math.pow(falloff, 1.15) * (inPoly ? 38.0 : 18.0);
            if (hAdd > deltaH) { deltaH = hAdd; kind = 'urban_hill'; isPark = Boolean(f.isPark); }
          }
        } else if (f.type === 'lake' || f.type === 'urban_lake') {
          if (inPoly) {
            deltaH = -9.5 * (0.45 + 0.55 * falloff);
            kind = 'lake';
          }
        } else if (f.type === 'marsh') {
          if (inPoly) {
            deltaH = -1.6 * falloff;
            kind = 'marsh';
            isPark = Boolean(f.isPark);
          }
        } else if (f.type === 'crater') {
          if (inPoly) {
            deltaH = -18.0 * falloff;
            kind = 'crater';
          }
        }
      }
      return kind ? { deltaH, kind, isPark } : null;
    }

    _sampleRawBay(wx, wy) {
      const bf = this._getBayField();
      if (!bf || !bf.active) return null;
      const dim = bf.dim;
      const fx = ((wx + bf.originX + bf.halfM) / bf.worldSizeM) * (dim - 1);
      const fy = ((wy + bf.originY + bf.halfM) / bf.worldSizeM) * (dim - 1);
      const x0 = Math.max(0, Math.min(dim - 2, Math.floor(fx)));
      const y0 = Math.max(0, Math.min(dim - 2, Math.floor(fy)));
      const tx = Math.max(0, Math.min(1, fx - x0));
      const ty = Math.max(0, Math.min(1, fy - y0));

      const i00 = y0 * dim + x0;
      const h =
        (bf.heightMap[i00] * (1 - tx) + bf.heightMap[i00 + 1] * tx) * (1 - ty) +
        (bf.heightMap[i00 + dim] * (1 - tx) + bf.heightMap[i00 + dim + 1] * tx) * ty;

      const rx = Math.max(0, Math.min(dim - 1, Math.round(fx)));
      const ry = Math.max(0, Math.min(dim - 1, Math.round(fy)));
      const wIdx = ry * dim + rx;
      const isW = bf.waterMask[wIdx] >= 1;
      const isM = bf.mountainMask[wIdx] === 1;
      return { h, isW, isM };
    }

    sampleElevation(wx, wy) {
      const raw = this._sampleRawBay(wx, wy);
      const feat = this._sampleFeatureMod(wx, wy);

      let elev = 4.2;
      if (raw) {
        const { h, isW, isM } = raw;
        if (isW || h < 0) {
          elev = Math.max(-48, Math.min(-1.4, h * 140 - 2.2));
        } else if (h <= 0.11 && !isM) {
          elev = 2.6 + h * 85.0;
        } else {
          const baseH = 2.6 + 0.11 * 85.0; // ~11.95m
          const mtnExcess = Math.max(0, h - 0.11);
          const norm = mtnExcess / 0.22;
          elev = baseH + Math.pow(norm, 1.32) * 320.0 + (isM ? 18.0 : 0);
        }
      } else {
        const gentle = (fbm2D(wx * 0.00055, wy * 0.00055) - 0.5) * 4.5;
        elev = 4.5 + gentle;
      }

      if (feat) {
        if (feat.kind === 'lake' || feat.kind === 'crater') {
          elev = Math.min(elev, feat.deltaH);
        } else {
          elev += feat.deltaH;
        }
      }
      return elev;
    }

    /**
     * 烘焙 512×512 高清地貌贴图（完美对齐世界坐标，彻底消除顶点着色锯齿，精准区分草地/土地/山地）
     */
    _bakeBiomeTexture(worldSize, ox, oz, hasBay) {
      const S = 512;
      const canvas = document.createElement('canvas');
      canvas.width = S;
      canvas.height = S;
      const ctx = canvas.getContext('2d');
      const img = ctx.createImageData(S, S);
      const data = img.data;

      const elevGrid = new Float32Array(S * S);
      const hGrid = new Float32Array(S * S);
      const mGrid = new Uint8Array(S * S);
      const wGrid = new Uint8Array(S * S);

      const half = worldSize * 0.5;
      const cellM = worldSize / (S - 1);

      for (let py = 0; py < S; py++) {
        const vz = (py / (S - 1)) * worldSize - half - oz;
        for (let px = 0; px < S; px++) {
          const vx = (px / (S - 1)) * worldSize - half - ox;
          const idx = py * S + px;
          const raw = this._sampleRawBay(vx, vz);
          if (raw) {
            hGrid[idx] = raw.h;
            mGrid[idx] = raw.isM ? 1 : 0;
            wGrid[idx] = raw.isW ? 1 : 0;
          }
          elevGrid[idx] = this.sampleElevation(vx, vz);
        }
      }

      for (let py = 0; py < S; py++) {
        const vz = (py / (S - 1)) * worldSize - half - oz;
        for (let px = 0; px < S; px++) {
          const vx = (px / (S - 1)) * worldSize - half - ox;
          const idx = py * S + px;
          const elev = elevGrid[idx];
          const h = hGrid[idx];
          const isM = mGrid[idx] === 1;
          const isW = wGrid[idx] === 1;
          const feat = this._sampleFeatureMod(vx, vz);

          // 像素级坡度计算（精确识别陡峭山地岩壁）
          const eL = elevGrid[py * S + Math.max(0, px - 1)];
          const eR = elevGrid[py * S + Math.min(S - 1, px + 1)];
          const eU = elevGrid[Math.max(0, py - 1) * S + px];
          const eD = elevGrid[Math.min(S - 1, py + 1) * S + px];
          const slope = Math.hypot((eR - eL) / (2 * cellM), (eD - eU) / (2 * cellM));

          // 多频自然斑块噪声（让草地与土地自然交错成片）
          const soilPatch = fbm2D(vx * 0.00078 + 3.1, vz * 0.00078 - 4.7);
          const detail = fbm2D(vx * 0.0036, vz * 0.0036);

          let c;
          if (isW || elev < 0.0) {
            if (elev < -6.0) {
              c = lerpRGB(RGB.shallowBed, RGB.deepWater, clamp((-elev - 6.0) / 30.0, 0, 1));
            } else {
              c = lerpRGB(RGB.shallowBed, RGB.beach, clamp((elev + 6.0) / 6.0, 0, 1) * 0.8);
            }
          } else if (feat && feat.kind === 'marsh') {
            c = feat.isPark ? RGB.parkGreen.slice() : RGB.marshMoss.slice();
          } else if (feat && feat.kind === 'urban_hill') {
            c = feat.isPark
              ? lerpRGB(RGB.parkGreen, RGB.meadowGrass, 0.35)
              : lerpRGB(RGB.lightSoil, RGB.mtnEarth, clamp((elev - 6.0) / 32.0, 0, 1));
          } else if (isM || elev >= 18.0 || (feat && feat.kind === 'mountain')) {
            // 山地：山麓褐土 -> 山体土石 -> 灰岩陡壁 -> 极高峰雪顶
            if (elev < 52.0) {
              c = lerpRGB(RGB.loamSoil, RGB.mtnEarth, clamp((elev - 14.0) / 38.0, 0, 1));
            } else if (elev < 155.0) {
              c = lerpRGB(RGB.mtnEarth, RGB.cliffRock, clamp((elev - 52.0) / 103.0, 0, 1));
            } else if (elev < 240.0) {
              c = lerpRGB(RGB.cliffRock, RGB.highRock, clamp((elev - 155.0) / 85.0, 0, 1));
            } else {
              c = lerpRGB(RGB.highRock, RGB.snowCap, clamp((elev - 240.0) / 80.0, 0, 1) * 0.85);
            }
            // 陡坡暴露岩壁质感 + 柔和等高线层次
            const cliffW = smoothstep(0.14, 0.45, slope);
            c = lerpRGB(c, RGB.cliffRock, cliffW * 0.55);
            if (Math.floor(elev / 26) !== Math.floor(eR / 26) || Math.floor(elev / 26) !== Math.floor(eD / 26)) {
              c = [c[0] * 0.92, c[1] * 0.92, c[2] * 0.92];
            }
          } else {
            // 可建陆地：严格按「细沙滩岸线 + 翠绿草地 + 暖黄/褐土土地」三层呈现
            // 1. 草地基底
            const grassC = lerpRGB(RGB.lushGrass, RGB.meadowGrass, detail);
            // 2. 土地基底（暖黄土 <-> 褐土，呼应 Gemini02 CSL_BANDS）
            const hBias = hasBay ? smoothstep(0.048, 0.11, h) : 0.32;
            const soilC = lerpRGB(RGB.lightSoil, RGB.loamSoil, clamp(hBias * 0.65 + detail * 0.55, 0, 1));
            // 3. 决定当前区域是草地还是土地（高地/干燥斑块为土地，低洼/近水谷地为草地）
            const soilW = clamp(
              Math.max(hBias * 0.88, smoothstep(0.45, 0.62, soilPatch + hBias * 0.25)),
              0,
              1
            );
            if (soilW < 0.35) {
              c = lerpRGB(grassC, RGB.dryGrass, soilW / 0.35);
            } else {
              c = lerpRGB(RGB.dryGrass, soilC, (soilW - 0.35) / 0.65);
            }
            // 山脚缓坡微微带褐土
            if (slope > 0.10) {
              c = lerpRGB(c, RGB.darkSoil, smoothstep(0.10, 0.28, slope) * 0.65);
            }
            // 窄沙滩岸线（严格仅限紧邻水域 1~2 格内的真实岸线，绝不侵占内陆草地与土地！）
            if (hasBay) {
              const nearW =
                wGrid[py * S + Math.max(0, px - 2)] || wGrid[py * S + Math.min(S - 1, px + 2)] ||
                wGrid[Math.max(0, py - 2) * S + px] || wGrid[Math.min(S - 1, py + 2) * S + px];
              if (nearW) {
                const beachW = 1.0 - smoothstep(2.4, 4.8, elev);
                c = lerpRGB(c, RGB.beach, clamp(beachW * 0.9, 0.35, 0.9));
              }
            }
          }

          const grain = (detail - 0.5) * 14;
          const p4 = idx * 4;
          data[p4]     = clamp(Math.round(c[0] + grain), 0, 255);
          data[p4 + 1] = clamp(Math.round(c[1] + grain), 0, 255);
          data[p4 + 2] = clamp(Math.round(c[2] + grain), 0, 255);
          data[p4 + 3] = 255;
        }
      }

      ctx.putImageData(img, 0, 0);
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      return tex;
    }

    _computeSignature() {
      const bf = this._getBayField();
      const tm = this.field && this.field.terrain;
      const tVer = (tm && tm.terrainVersion) || 0;
      const fLen = (tm && tm.features) ? tm.features.length : 0;
      if (!bf || !bf.active) return `flat_plain|${tVer}|${fLen}`;
      return `${bf.archetype}|${bf.seed}|${bf.originX.toFixed(1)}|${bf.originY.toFixed(1)}|${bf.worldSizeM}|${tVer}|${fLen}`;
    }

    syncIfNeeded() {
      const sig = this._computeSignature();
      if (sig === this._sig && this.terrainMesh) return false;
      this._sig = sig;
      this.rebuild();
      return true;
    }

    rebuild() {
      if (this.terrainMesh) {
        this.group.remove(this.terrainMesh);
        this.terrainMesh.geometry.dispose();
        this.terrainMesh.material.dispose();
        this.terrainMesh = null;
      }
      if (this.terrainTex) {
        this.terrainTex.dispose();
        this.terrainTex = null;
      }

      const bf = this._getBayField();
      const hasBay = Boolean(bf && bf.active);
      const worldSize = hasBay ? bf.worldSizeM : 14000;
      const segs = hasBay ? 240 : 120;
      const ox = hasBay ? bf.originX : 0;
      const oz = hasBay ? bf.originY : 0;

      const geo = new THREE.PlaneGeometry(worldSize, worldSize, segs, segs);
      geo.rotateX(-Math.PI / 2);

      const pos = geo.attributes.position;
      const count = pos.count;
      for (let i = 0; i < count; i++) {
        const vx = pos.getX(i) - ox;
        const vz = pos.getZ(i) - oz;
        pos.setX(i, vx);
        pos.setZ(i, vz);
        pos.setY(i, this.sampleElevation(vx, vz));
      }
      geo.computeVertexNormals();

      this.terrainTex = this._bakeBiomeTexture(worldSize, ox, oz, hasBay);
      const mat = new THREE.MeshStandardMaterial({
        map: this.terrainTex,
        roughness: 0.93,
        metalness: 0.02,
      });

      this.terrainMesh = new THREE.Mesh(geo, mat);
      this.terrainMesh.receiveShadow = true;
      this.terrainMesh.castShadow = false;
      this.group.add(this.terrainMesh);

      const tm = this.field && this.field.terrain;
      const hasLakes = Boolean(tm && tm.features && tm.features.some((f) => f.type === 'lake' || f.type === 'urban_lake'));
      if (this.waterMesh) {
        this.waterMesh.visible = hasBay || hasLakes;
      }
    }

    update(dt) {
      if (!this.waterMesh || !this.waterMesh.visible) return;
      this._waterTime += dt;
      this.waterMesh.position.y = Math.sin(this._waterTime * 1.1) * 0.18;
    }

    dispose() {
      if (this.terrainMesh) {
        this.terrainMesh.geometry.dispose();
        this.terrainMesh.material.dispose();
      }
      if (this.terrainTex) {
        this.terrainTex.dispose();
      }
      if (this.waterMesh) {
        this.waterMesh.geometry.dispose();
        this.waterMesh.material.dispose();
      }
      if (this.seabedMesh) {
        this.seabedMesh.geometry.dispose();
        this.seabedMesh.material.dispose();
      }
    }
  }

  window.City3D.TerrainSystem = TerrainSystem;
})();
