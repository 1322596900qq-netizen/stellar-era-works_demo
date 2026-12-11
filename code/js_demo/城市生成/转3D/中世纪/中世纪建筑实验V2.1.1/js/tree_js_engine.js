// tree_js_engine.js (V1.1)
// Offline Three.js r149 port of @casmo/tree.js low-poly procedural tree generator
// Features:
// - Golden-angle spiral recursive branching (137.5 deg), root flare, bend & gravity curves
// - Species presets directly modeled after @casmo/tree.js species/*.json & styles/low-poly.js:
//   oak (英国橡树), maple (金秋糖枫), birch (垂枝白桦), pine (欧洲赤松), spruce (挪威云杉)
// - Built-in 3-tier detail level (LOD0 high / LOD1 medium / LOD2 low)
// - Merged BufferGeometry (only 2 DrawCalls per tree: bark + foliage with vertex color variation)

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function evalProfile(profile, t) {
    if (!profile || profile.length === 0) return 1.0;
    if (t <= profile[0].t) return profile[0].value;
    for (let i = 0; i < profile.length - 1; i++) {
      const a = profile[i];
      const b = profile[i + 1];
      if (t >= a.t && t <= b.t) {
        const u = (t - a.t) / Math.max(1e-5, b.t - a.t);
        return a.value + (b.value - a.value) * u;
      }
    }
    return profile[profile.length - 1].value;
  }

  // Merge array of { geo, color } into one non-indexed flat-shaded BufferGeometry with vertex colors
  function mergeColoredGeos(items) {
    let totalVerts = 0;
    const expanded = [];
    for (let k = 0; k < items.length; k++) {
      let g = items[k].geo;
      if (g.index) g = g.toNonIndexed();
      g.computeVertexNormals();
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      expanded.push({ pos, norm, col: items[k].color, count: pos.count });
      totalVerts += pos.count;
    }

    const posArr = new Float32Array(totalVerts * 3);
    const normArr = new Float32Array(totalVerts * 3);
    const colArr = new Float32Array(totalVerts * 3);

    let offset = 0;
    for (let k = 0; k < expanded.length; k++) {
      const e = expanded[k];
      for (let i = 0; i < e.count; i++) {
        const idx = (offset + i) * 3;
        posArr[idx] = e.pos.getX(i);
        posArr[idx + 1] = e.pos.getY(i);
        posArr[idx + 2] = e.pos.getZ(i);
        normArr[idx] = e.norm.getX(i);
        normArr[idx + 1] = e.norm.getY(i);
        normArr[idx + 2] = e.norm.getZ(i);
        colArr[idx] = e.col.r;
        colArr[idx + 1] = e.col.g;
        colArr[idx + 2] = e.col.b;
      }
      offset += e.count;
    }

    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
    out.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    out.computeBoundingSphere();
    return out;
  }

  // Build tapered curved tube segment along spine points
  function buildBranchTube(points, radii, sides, barkColor, outList) {
    const rings = points.length;
    if (rings < 2) return;
    const segs = Math.max(3, sides);
    const upRef = new THREE.Vector3(0, 1, 0);
    const altRef = new THREE.Vector3(1, 0, 0);
    const ringVerts = [];

    for (let r = 0; r < rings; r++) {
      const p = points[r];
      const rad = Math.max(0.015, radii[r]);
      const tangent = new THREE.Vector3();
      if (r === 0) tangent.subVectors(points[1], points[0]).normalize();
      else if (r === rings - 1) tangent.subVectors(points[r], points[r - 1]).normalize();
      else tangent.subVectors(points[r + 1], points[r - 1]).normalize();

      const ref = Math.abs(tangent.dot(upRef)) > 0.94 ? altRef : upRef;
      const right = new THREE.Vector3().crossVectors(tangent, ref).normalize();
      const fwd = new THREE.Vector3().crossVectors(right, tangent).normalize();

      const verts = [];
      for (let s = 0; s < segs; s++) {
        const ang = (s / segs) * Math.PI * 2;
        const v = p.clone()
          .addScaledVector(right, Math.cos(ang) * rad)
          .addScaledVector(fwd, Math.sin(ang) * rad);
        verts.push(v);
      }
      ringVerts.push(verts);
    }

    const pos = [];
    for (let r = 0; r < rings - 1; r++) {
      const a = ringVerts[r];
      const b = ringVerts[r + 1];
      for (let s = 0; s < segs; s++) {
        const sn = (s + 1) % segs;
        const v00 = a[s], v01 = a[sn], v10 = b[s], v11 = b[sn];
        pos.push(
          v00.x, v00.y, v00.z, v01.x, v01.y, v01.z, v11.x, v11.y, v11.z,
          v00.x, v00.y, v00.z, v11.x, v11.y, v11.z, v10.x, v10.y, v10.z
        );
      }
    }

    // Cap tip
    const tipCenter = points[rings - 1];
    const lastRing = ringVerts[rings - 1];
    for (let s = 0; s < segs; s++) {
      const sn = (s + 1) % segs;
      pos.push(
        lastRing[s].x, lastRing[s].y, lastRing[s].z,
        lastRing[sn].x, lastRing[sn].y, lastRing[sn].z,
        tipCenter.x, tipCenter.y, tipCenter.z
      );
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    outList.push({ geo: g, color: barkColor });
  }

  // Species definitions adapted directly from @casmo/tree.js (low-poly style + species/*.json)
  const TREE_SPECIES = {
    oak: {
      name: '英国橡树 (Oak)',
      form: 'broadleaf',
      barkHex: 0x6b472c,
      leafPalette: [0x2e6b37, 0x3e8239, 0x529b3e, 0x66ae44],
      trunk: { length: 3.1, radius: 0.36, taper: 0.48, sides: 6, sections: 4, bend: 0.16, flare: 0.65 },
      branches: [
        { count: 5, start: 0.46, end: 0.94, angle: 48, angleVar: 0.22, spiral: 137.5, length: 0.68, radius: 0.56, taper: 0.45, sides: 5, sections: 3, bend: 0.18, gravity: 0.10 },
        { count: 3, start: 0.38, end: 1.0, angle: 42, angleVar: 0.25, spiral: 120, length: 0.56, radius: 0.58, taper: 0.4, sides: 4, sections: 2, bend: 0.12, gravity: 0.08 },
      ],
      leaves: { shape: 'clump', count: 3, size: 1.05, sizeVar: 0.26, start: 0.55 },
    },
    maple: {
      name: '金秋糖枫 (Maple)',
      form: 'broadleaf',
      barkHex: 0x5d4332,
      leafPalette: [0xc86428, 0xd9872e, 0xe4a536, 0xb84724],
      trunk: { length: 3.3, radius: 0.30, taper: 0.46, sides: 6, sections: 4, bend: 0.12, flare: 0.5 },
      branches: [
        { count: 6, start: 0.42, end: 0.95, angle: 44, angleVar: 0.2, spiral: 137.5, length: 0.62, radius: 0.52, taper: 0.45, sides: 5, sections: 3, bend: 0.14, gravity: 0.12 },
        { count: 3, start: 0.4, end: 1.0, angle: 38, angleVar: 0.22, spiral: 125, length: 0.52, radius: 0.55, taper: 0.4, sides: 4, sections: 2, bend: 0.1, gravity: 0.08 },
      ],
      leaves: { shape: 'clump', count: 3, size: 0.98, sizeVar: 0.24, start: 0.52 },
    },
    birch: {
      name: '垂枝白桦 (Birch)',
      form: 'broadleaf',
      barkHex: 0xd6cfc2,
      leafPalette: [0x6bb844, 0x82c94b, 0x5aa33c, 0x99d158],
      trunk: { length: 4.1, radius: 0.21, taper: 0.38, sides: 6, sections: 5, bend: 0.14, flare: 0.32 },
      branches: [
        { count: 6, start: 0.42, end: 0.96, angle: 36, angleVar: 0.2, spiral: 137.5, length: 0.46, radius: 0.45, taper: 0.4, sides: 4, sections: 2, bend: 0.14, gravity: 0.14 },
        { count: 2, start: 0.45, end: 1.0, angle: 35, angleVar: 0.22, spiral: 130, length: 0.48, radius: 0.52, taper: 0.4, sides: 3, sections: 1, bend: 0.1, gravity: 0.06 },
      ],
      leaves: { shape: 'clump', count: 2, size: 0.86, sizeVar: 0.25, start: 0.5 },
    },
    pine: {
      name: '欧洲赤松 (Pine)',
      form: 'conifer',
      barkHex: 0x7c4f35,
      leafPalette: [0x2c6438, 0x387841, 0x245530, 0x458646],
      trunk: { length: 5.2, radius: 0.26, taper: 0.32, sides: 6, sections: 5, bend: 0.10, flare: 0.30 },
      branches: [
        {
          count: 11, start: 0.54, end: 0.97, angle: 74, angleVar: 0.14, spiral: 137.5,
          length: 0.36, radius: 0.42, taper: 0.35, sides: 4, sections: 2, bend: 0.12, gravity: 0.06,
          lengthProfile: [{ t: 0.54, value: 0.78 }, { t: 0.80, value: 1.05 }, { t: 1.0, value: 0.72 }],
        },
      ],
      leaves: { shape: 'clump', count: 3, size: 0.74, sizeVar: 0.22, start: 0.45 },
    },
    spruce: {
      name: '挪威云杉 (Spruce)',
      form: 'conifer',
      barkHex: 0x563c2b,
      leafPalette: [0x245634, 0x2e683c, 0x3b7b44, 0x1e4a2d],
      trunk: { length: 5.8, radius: 0.24, taper: 0.14, sides: 6, sections: 5, bend: 0.03, flare: 0.35 },
      branches: [
        {
          count: 20, start: 0.18, end: 0.96, angle: 92, angleVar: 0.08, spiral: 137.5,
          length: 0.44, radius: 0.36, taper: 0.3, sides: 3, sections: 2, bend: 0.05, gravity: -0.09,
          lengthProfile: [{ t: 0.18, value: 1.08 }, { t: 0.55, value: 0.72 }, { t: 0.85, value: 0.36 }, { t: 1.0, value: 0.14 }],
        },
      ],
      leaves: { shape: 'needle', count: 5, size: 0.72, sizeVar: 0.20, start: 0.18 },
    },
    goldenBirch: {
      name: '金黄秋桦 (Golden Birch)',
      form: 'broadleaf',
      barkHex: 0xd4cdc0,
      leafPalette: [0xe6c83c, 0xf2da52, 0xd8b22e, 0xf4e26c],
      trunk: { length: 3.9, radius: 0.22, taper: 0.40, sides: 6, sections: 4, bend: 0.14, flare: 0.32 },
      branches: [
        { count: 6, start: 0.42, end: 0.96, angle: 38, angleVar: 0.2, spiral: 137.5, length: 0.48, radius: 0.46, taper: 0.4, sides: 4, sections: 2, bend: 0.14, gravity: 0.12 },
        { count: 2, start: 0.45, end: 1.0, angle: 36, angleVar: 0.22, spiral: 130, length: 0.48, radius: 0.50, taper: 0.4, sides: 3, sections: 1, bend: 0.1, gravity: 0.06 },
      ],
      leaves: { shape: 'clump', count: 2, size: 0.92, sizeVar: 0.24, start: 0.5 },
    },
    crimsonMaple: {
      name: '红叶秋枫 (Crimson Maple)',
      form: 'broadleaf',
      barkHex: 0x563d2d,
      leafPalette: [0xd64122, 0xe85a2a, 0xc22e1a, 0xee782c],
      trunk: { length: 3.2, radius: 0.29, taper: 0.45, sides: 6, sections: 4, bend: 0.14, flare: 0.48 },
      branches: [
        { count: 6, start: 0.42, end: 0.95, angle: 44, angleVar: 0.2, spiral: 137.5, length: 0.60, radius: 0.52, taper: 0.45, sides: 5, sections: 3, bend: 0.14, gravity: 0.12 },
        { count: 3, start: 0.4, end: 1.0, angle: 38, angleVar: 0.22, spiral: 125, length: 0.50, radius: 0.55, taper: 0.4, sides: 4, sections: 2, bend: 0.1, gravity: 0.08 },
      ],
      leaves: { shape: 'clump', count: 3, size: 0.98, sizeVar: 0.24, start: 0.52 },
    },
  };

  let sharedBarkMat = null;
  let sharedLeafMat = null;

  function getTreeMaterials() {
    if (!sharedBarkMat) {
      sharedBarkMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.94,
        metalness: 0.0,
        flatShading: true,
      });
    }
    if (!sharedLeafMat) {
      sharedLeafMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.0,
        flatShading: true,
      });
    }
    return { barkMat: sharedBarkMat, leafMat: sharedLeafMat };
  }

  /**
   * Generates a procedural tree using @casmo/tree.js low-poly branching & canopy architecture.
   * @param {Object} opts - { species: 'oak'|'maple'|'birch'|'pine'|'spruce', seed, scale, detail: 'high'|'medium'|'low' }
   * @returns {THREE.Group}
   */
  function createTreeJS(opts) {
    const o = Object.assign({ species: 'oak', seed: 101, scale: 1.0, detail: 'high' }, opts || {});
    const spec = TREE_SPECIES[o.species] || TREE_SPECIES.oak;
    const rand = mulberry32(o.seed);

    // Detail level scaling (LOD0 high / LOD1 medium / LOD2 low)
    const lod = o.detail === 'low' ? 2 : (o.detail === 'medium' ? 1 : 0);
    const branchCountFactor = lod === 2 ? 0.52 : (lod === 1 ? 0.76 : 1.0);
    const leafCountFactor = lod === 2 ? 0.5 : (lod === 1 ? 0.75 : 1.0);
    const leafSizeBoost = lod === 2 ? 1.28 : (lod === 1 ? 1.12 : 1.0);
    const leafIcoDetail = lod === 0 ? 1 : 0; // LOD0 uses 80-tri faceted icosahedron; LOD1/2 uses 20-tri low-poly icosahedron
    const sideDrop = lod === 2 ? 2 : (lod === 1 ? 1 : 0);

    const barkParts = [];
    const leafParts = [];

    const baseBarkCol = new THREE.Color(spec.barkHex).convertSRGBToLinear();
    const paletteCols = spec.leafPalette.map((hex) => new THREE.Color(hex).convertSRGBToLinear());

    function pickLeafColor() {
      const c = paletteCols[Math.floor(rand() * paletteCols.length)].clone();
      const shade = 0.90 + rand() * 0.22;
      c.multiplyScalar(shade);
      return c;
    }

    function addFoliageCluster(pos, dir, size, shape) {
      const s = size * (1 + (rand() - 0.5) * spec.leaves.sizeVar * 2) * leafSizeBoost;
      let g;
      if (shape === 'needle') {
        // Faceted conifer needle tuft (tapered low-poly bough cluster)
        g = new THREE.ConeGeometry(s * 0.68, s * 1.45, lod === 2 ? 5 : 6);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        g.applyQuaternion(q);
        g.scale(1.0, 0.85, 1.0);
        g.translate(pos.x, pos.y, pos.z);
      } else {
        // Faceted broadleaf foliage clump (slightly squashed organic puff)
        g = new THREE.IcosahedronGeometry(s * 0.66, leafIcoDetail);
        g.scale(1.0 + (rand() - 0.5) * 0.26, 0.82 + (rand() - 0.5) * 0.18, 1.0 + (rand() - 0.5) * 0.26);
        g.rotateY(rand() * Math.PI * 2);
        g.rotateX((rand() - 0.5) * 0.4);
        g.translate(pos.x, pos.y, pos.z);
      }
      leafParts.push({ geo: g, color: pickLeafColor() });
    }

    function growBranch(origin, dir, length, radius, levelIdx) {
      const isTrunk = levelIdx < 0;
      const cfg = isTrunk ? spec.trunk : spec.branches[levelIdx];
      const sections = Math.max(2, (cfg.sections || 2) - (lod === 2 ? 1 : 0));
      const sides = Math.max(3, (cfg.sides || 5) - sideDrop);
      const taper = cfg.taper !== undefined ? cfg.taper : 0.45;
      const bend = cfg.bend || 0.1;
      const gravity = cfg.gravity || 0;
      const flare = isTrunk ? (cfg.flare || 0.4) : 0;

      const pts = [];
      const rads = [];
      const curPos = origin.clone();
      const curDir = dir.clone().normalize();
      const stepLen = length / sections;

      // Start slightly below y=0 on trunk for slope anti-float skirt
      if (isTrunk) {
        pts.push(new THREE.Vector3(origin.x, -0.22, origin.z));
        rads.push(radius * (1 + flare * 0.55));
      }

      for (let i = 0; i <= sections; i++) {
        const t = i / sections;
        pts.push(curPos.clone());
        let r = radius * (1 - t * (1 - taper));
        if (isTrunk && t < 0.28) {
          const fl = 1 - t / 0.28;
          r *= 1 + flare * fl * fl * 0.65;
        }
        rads.push(r);

        if (i < sections) {
          curDir.x += (rand() - 0.5) * bend * 1.1;
          curDir.z += (rand() - 0.5) * bend * 1.1;
          curDir.y += gravity * 0.45;
          curDir.normalize();
          curPos.addScaledVector(curDir, stepLen);
        }
      }

      const barkShade = 0.92 + rand() * 0.16;
      buildBranchTube(pts, rads, sides, baseBarkCol.clone().multiplyScalar(barkShade), barkParts);

      const nextLevel = levelIdx + 1;
      const hasChildBranches = nextLevel < spec.branches.length && !(lod === 2 && nextLevel >= 1);

      if (hasChildBranches) {
        const childCfg = spec.branches[nextLevel];
        const count = Math.max(2, Math.round(childCfg.count * branchCountFactor));
        const spiralRad = ((childCfg.spiral || 137.5) * Math.PI) / 180;
        let azimuth = rand() * Math.PI * 2;

        for (let c = 0; c < count; c++) {
          const frac = count === 1 ? 0.75 : c / (count - 1);
          const t = childCfg.start + frac * (childCfg.end - childCfg.start);
          const idxF = t * (pts.length - 1);
          const i0 = Math.min(pts.length - 2, Math.floor(idxF));
          const f = idxF - i0;
          const spawnPos = new THREE.Vector3().lerpVectors(pts[i0], pts[i0 + 1], f);
          const parentR = rads[i0] + (rads[i0 + 1] - rads[i0]) * f;
          const parentDir = new THREE.Vector3().subVectors(pts[i0 + 1], pts[i0]).normalize();

          azimuth += spiralRad + (rand() - 0.5) * 0.25;
          const upRef = Math.abs(parentDir.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
          const right = new THREE.Vector3().crossVectors(parentDir, upRef).normalize();
          const fwd = new THREE.Vector3().crossVectors(right, parentDir).normalize();
          const radial = new THREE.Vector3()
            .addScaledVector(right, Math.cos(azimuth))
            .addScaledVector(fwd, Math.sin(azimuth))
            .normalize();

          const angleDeg = childCfg.angle * (1 + (rand() - 0.5) * (childCfg.angleVar || 0.2) * 2);
          const angleRad = (angleDeg * Math.PI) / 180;
          const childDir = new THREE.Vector3()
            .addScaledVector(parentDir, Math.cos(angleRad))
            .addScaledVector(radial, Math.sin(angleRad))
            .normalize();

          const profMul = evalProfile(childCfg.lengthProfile, t);
          const childLen = length * childCfg.length * profMul * (0.85 + rand() * 0.3);
          const childRad = Math.max(0.03, parentR * childCfg.radius);

          growBranch(spawnPos, childDir, childLen, childRad, nextLevel);
        }

        // Crown tip foliage on conifers & broadleaf tops
        if (isTrunk && spec.form === 'conifer') {
          const tip = pts[pts.length - 1];
          addFoliageCluster(tip.clone().add(new THREE.Vector3(0, 0.35, 0)), new THREE.Vector3(0, 1, 0), spec.leaves.size * 0.95, spec.leaves.shape);
        }
      } else {
        // Terminal branch: populate foliage clumps / needle tufts
        const lCount = Math.max(1, Math.round(spec.leaves.count * leafCountFactor));
        for (let l = 0; l < lCount; l++) {
          const frac = lCount === 1 ? 1.0 : (spec.leaves.start + (l / (lCount - 1)) * (1.0 - spec.leaves.start));
          const idxF = frac * (pts.length - 1);
          const i0 = Math.min(pts.length - 2, Math.floor(idxF));
          const f = idxF - i0;
          const lp = new THREE.Vector3().lerpVectors(pts[i0], pts[i0 + 1], f);
          const ld = new THREE.Vector3().subVectors(pts[i0 + 1], pts[i0]).normalize();
          const jitter = spec.leaves.shape === 'needle' ? 0.14 : 0.28;
          lp.x += (rand() - 0.5) * jitter;
          lp.y += (rand() - 0.5) * jitter * 0.7;
          lp.z += (rand() - 0.5) * jitter;
          addFoliageCluster(lp, ld, spec.leaves.size, spec.leaves.shape);
        }
      }
    }

    // Kick off trunk growth from (0,0,0)
    const trunkLen = spec.trunk.length * (0.9 + rand() * 0.2);
    growBranch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), trunkLen, spec.trunk.radius, -1);

    const group = new THREE.Group();
    const { barkMat, leafMat } = getTreeMaterials();

    if (barkParts.length > 0) {
      const barkGeo = mergeColoredGeos(barkParts);
      const barkMesh = new THREE.Mesh(barkGeo, barkMat);
      barkMesh.castShadow = true;
      barkMesh.receiveShadow = true;
      barkMesh.name = 'tree_bark';
      group.add(barkMesh);
    }

    if (leafParts.length > 0) {
      const leafGeo = mergeColoredGeos(leafParts);
      const leafMesh = new THREE.Mesh(leafGeo, leafMat);
      leafMesh.castShadow = true;
      leafMesh.receiveShadow = true;
      leafMesh.name = 'tree_foliage';
      leafMesh.userData.isTreeFoliage = true;
      group.add(leafMesh);
    }

    group.scale.setScalar(o.scale);
    group.userData = {
      assetId: `tree_${o.species}`,
      category: 'nature',
      species: o.species,
      engine: 'tree.js-port',
      detail: o.detail,
    };
    return group;
  }

  window.MedievalAssets.TREE_SPECIES = TREE_SPECIES;
  window.MedievalAssets.createTreeJS = createTreeJS;
})();
