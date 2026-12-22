/**
 * Zero-dependency Binary GLB 2.0 Parser & Official Entity-Preserving 3-Tier Building LOD (LOD0-LOD2) Loader
 * for Gemini03 V7.4 (Gemini04 84 Modern & Industrial Buildings × 3 Real GLBs = 252 GLB Assets)
 * - ZERO box collapse on LOD2: directly parses models/lod0, models/lod1, models/lod2
 * - Preserves all glass/window/neon accents across LOD0, LOD1, AND LOD2
 * - Honors glTF material doubleSided:true by emitting reversed-winding backface triangles with negated normals
 */
(function (global) {
  'use strict';

  const City3D = (global.City3D = global.City3D || {});

  const COMP_SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
  const TYPE_COUNTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

  function readAccessor(gltf, binBuf, accIdx) {
    const acc = gltf.accessors[accIdx];
    if (!acc) return null;
    const bv = gltf.bufferViews[acc.bufferView];
    if (!bv) return null;
    const compType = acc.componentType;
    const compSize = COMP_SIZES[compType] || 4;
    const nComp = TYPE_COUNTS[acc.type] || 1;
    const count = acc.count;
    const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const stride = bv.byteStride || (compSize * nComp);
    const dv = new DataView(binBuf.buffer, binBuf.byteOffset, binBuf.byteLength);
    const out = (compType === 5126) ? new Float32Array(count * nComp) : new Uint32Array(count * nComp);

    for (let i = 0; i < count; i++) {
      const base = byteOffset + i * stride;
      for (let c = 0; c < nComp; c++) {
        const off = base + c * compSize;
        if (compType === 5126) out[i * nComp + c] = dv.getFloat32(off, true);
        else if (compType === 5123) out[i * nComp + c] = dv.getUint16(off, true);
        else if (compType === 5125) out[i * nComp + c] = dv.getUint32(off, true);
        else if (compType === 5121) out[i * nComp + c] = dv.getUint8(off);
        else if (compType === 5122) out[i * nComp + c] = dv.getInt16(off, true);
        else out[i * nComp + c] = dv.getInt8(off);
      }
    }
    return out;
  }

  function buildGeoFromBuckets(posArr, normArr, colArr) {
    if (!posArr.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
    geo.computeBoundingSphere();
    return geo;
  }

  /**
   * Parse a single GLB 2.0 ArrayBuffer into { solid, accent, bounds, triCount }.
   * If sharedOrigin = { cx, minY, cz } is provided (from LOD0), aligns vertices to that exact origin.
   */
  function parseSingleGlb(arrayBuffer, sharedOrigin) {
    const dv = new DataView(arrayBuffer);
    if (dv.getUint32(0, true) !== 0x46546C67) {
      throw new Error('Invalid GLB magic header');
    }
    const totalLen = dv.getUint32(8, true);
    let offset = 12;
    let gltf = null;
    let binBuf = null;

    while (offset < totalLen) {
      const chunkLen = dv.getUint32(offset, true);
      const chunkType = dv.getUint32(offset + 4, true);
      offset += 8;
      if (chunkType === 0x4E4F534A) {
        const str = new TextDecoder('utf-8').decode(new Uint8Array(arrayBuffer, offset, chunkLen));
        gltf = JSON.parse(str);
      } else if (chunkType === 0x004E4942) {
        binBuf = new Uint8Array(arrayBuffer, offset, chunkLen);
      }
      offset += chunkLen;
    }
    if (!gltf || !binBuf) throw new Error('Incomplete GLB chunks');

    const parts = [];
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let totalTris = 0;

    const tmpMat = new THREE.Matrix4();
    const tmpPos = new THREE.Vector3();
    const tmpQuat = new THREE.Quaternion();
    const tmpScale = new THREE.Vector3();
    const tmpNormMat = new THREE.Matrix3();
    const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
    const n0 = new THREE.Vector3(), n1 = new THREE.Vector3(), n2 = new THREE.Vector3();
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();

    function visitNode(nodeIdx, parentWorld) {
      const node = gltf.nodes[nodeIdx];
      if (!node) return;
      const localMat = new THREE.Matrix4();
      if (node.matrix) {
        localMat.fromArray(node.matrix);
      } else {
        tmpPos.set(
          node.translation ? node.translation[0] : 0,
          node.translation ? node.translation[1] : 0,
          node.translation ? node.translation[2] : 0
        );
        tmpQuat.set(
          node.rotation ? node.rotation[0] : 0,
          node.rotation ? node.rotation[1] : 0,
          node.rotation ? node.rotation[2] : 0,
          node.rotation ? node.rotation[3] : 1
        );
        tmpScale.set(
          node.scale ? node.scale[0] : 1,
          node.scale ? node.scale[1] : 1,
          node.scale ? node.scale[2] : 1
        );
        localMat.compose(tmpPos, tmpQuat, tmpScale);
      }
      const worldMat = tmpMat.clone().multiplyMatrices(parentWorld, localMat);
      tmpNormMat.getNormalMatrix(worldMat);

      if (node.mesh !== undefined && gltf.meshes && gltf.meshes[node.mesh]) {
        const mesh = gltf.meshes[node.mesh];
        for (let pi = 0; pi < mesh.primitives.length; pi++) {
          const prim = mesh.primitives[pi];
          if (!prim.attributes || prim.attributes.POSITION === undefined) continue;
          const posRaw = readAccessor(gltf, binBuf, prim.attributes.POSITION);
          const normRaw = prim.attributes.NORMAL !== undefined ? readAccessor(gltf, binBuf, prim.attributes.NORMAL) : null;
          const idxRaw = prim.indices !== undefined ? readAccessor(gltf, binBuf, prim.indices) : null;
          if (!posRaw) continue;

          const mat = (prim.material !== undefined && gltf.materials) ? gltf.materials[prim.material] : null;
          const pbr = (mat && mat.pbrMetallicRoughness) || {};
          const bcf = pbr.baseColorFactor || [0.72, 0.72, 0.72, 1.0];
          const ef = (mat && mat.emissiveFactor) || [0, 0, 0];
          const metal = pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.1;
          const rough = pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.7;
          const matName = ((mat && mat.name) || '').toLowerCase();
          const isDoubleSided = !!(mat && mat.doubleSided);

          const emSum = ef[0] + ef[1] + ef[2];
          const isAccent = emSum > 0.12 || (rough < 0.28 && metal > 0.4) || matName.includes('glass') || matName.includes('neon') || matName.includes('screen') || matName.includes('glow') || matName.includes('window');

          let cr = bcf[0], cg = bcf[1], cb = bcf[2];
          if (emSum > 0.08) {
            cr = Math.min(1.0, cr * 0.45 + ef[0] * 0.95);
            cg = Math.min(1.0, cg * 0.45 + ef[1] * 0.95);
            cb = Math.min(1.0, cb * 0.45 + ef[2] * 0.95);
          }

          const triCount = idxRaw ? Math.floor(idxRaw.length / 3) : Math.floor(posRaw.length / 9);
          totalTris += triCount;
          const emitFactor = isDoubleSided ? 2 : 1;
          const pPos = new Float32Array(triCount * 9 * emitFactor);
          const pNorm = new Float32Array(triCount * 9 * emitFactor);

          let outCursor = 0;
          for (let t = 0; t < triCount; t++) {
            const i0 = idxRaw ? idxRaw[t * 3] : t * 3;
            const i1 = idxRaw ? idxRaw[t * 3 + 1] : t * 3 + 1;
            const i2 = idxRaw ? idxRaw[t * 3 + 2] : t * 3 + 2;

            v0.set(posRaw[i0 * 3], posRaw[i0 * 3 + 1], posRaw[i0 * 3 + 2]).applyMatrix4(worldMat);
            v1.set(posRaw[i1 * 3], posRaw[i1 * 3 + 1], posRaw[i1 * 3 + 2]).applyMatrix4(worldMat);
            v2.set(posRaw[i2 * 3], posRaw[i2 * 3 + 1], posRaw[i2 * 3 + 2]).applyMatrix4(worldMat);

            if (normRaw) {
              n0.set(normRaw[i0 * 3], normRaw[i0 * 3 + 1], normRaw[i0 * 3 + 2]).applyMatrix3(tmpNormMat).normalize();
              n1.set(normRaw[i1 * 3], normRaw[i1 * 3 + 1], normRaw[i1 * 3 + 2]).applyMatrix3(tmpNormMat).normalize();
              n2.set(normRaw[i2 * 3], normRaw[i2 * 3 + 1], normRaw[i2 * 3 + 2]).applyMatrix3(tmpNormMat).normalize();
            } else {
              e1.subVectors(v1, v0);
              e2.subVectors(v2, v0);
              fn.crossVectors(e1, e2).normalize();
              n0.copy(fn); n1.copy(fn); n2.copy(fn);
            }

            // Front face
            pPos[outCursor] = v0.x; pPos[outCursor + 1] = v0.y; pPos[outCursor + 2] = v0.z;
            pPos[outCursor + 3] = v1.x; pPos[outCursor + 4] = v1.y; pPos[outCursor + 5] = v1.z;
            pPos[outCursor + 6] = v2.x; pPos[outCursor + 7] = v2.y; pPos[outCursor + 8] = v2.z;

            pNorm[outCursor] = n0.x; pNorm[outCursor + 1] = n0.y; pNorm[outCursor + 2] = n0.z;
            pNorm[outCursor + 3] = n1.x; pNorm[outCursor + 4] = n1.y; pNorm[outCursor + 5] = n1.z;
            pNorm[outCursor + 6] = n2.x; pNorm[outCursor + 7] = n2.y; pNorm[outCursor + 8] = n2.z;
            outCursor += 9;

            // Back face for doubleSided flat window / thin sheet materials
            if (isDoubleSided) {
              pPos[outCursor] = v0.x; pPos[outCursor + 1] = v0.y; pPos[outCursor + 2] = v0.z;
              pPos[outCursor + 3] = v2.x; pPos[outCursor + 4] = v2.y; pPos[outCursor + 5] = v2.z;
              pPos[outCursor + 6] = v1.x; pPos[outCursor + 7] = v1.y; pPos[outCursor + 8] = v1.z;

              pNorm[outCursor] = -n0.x; pNorm[outCursor + 1] = -n0.y; pNorm[outCursor + 2] = -n0.z;
              pNorm[outCursor + 3] = -n2.x; pNorm[outCursor + 4] = -n2.y; pNorm[outCursor + 5] = -n2.z;
              pNorm[outCursor + 6] = -n1.x; pNorm[outCursor + 7] = -n1.y; pNorm[outCursor + 8] = -n1.z;
              outCursor += 9;
            }

            if (v0.x < minX) minX = v0.x; if (v0.x > maxX) maxX = v0.x;
            if (v0.y < minY) minY = v0.y; if (v0.y > maxY) maxY = v0.y;
            if (v0.z < minZ) minZ = v0.z; if (v0.z > maxZ) maxZ = v0.z;
            if (v1.x < minX) minX = v1.x; if (v1.x > maxX) maxX = v1.x;
            if (v1.y < minY) minY = v1.y; if (v1.y > maxY) maxY = v1.y;
            if (v1.z < minZ) minZ = v1.z; if (v1.z > maxZ) maxZ = v1.z;
            if (v2.x < minX) minX = v2.x; if (v2.x > maxX) maxX = v2.x;
            if (v2.y < minY) minY = v2.y; if (v2.y > maxY) maxY = v2.y;
            if (v2.z < minZ) minZ = v2.z; if (v2.z > maxZ) maxZ = v2.z;
          }

          parts.push({ pos: pPos, norm: pNorm, rgb: [cr, cg, cb], isAccent });
        }
      }

      if (node.children) {
        for (let c = 0; c < node.children.length; c++) {
          visitNode(node.children[c], worldMat);
        }
      }
    }

    const sceneDef = (gltf.scenes && gltf.scenes[gltf.scene || 0]) || { nodes: [0] };
    const rootNodes = sceneDef.nodes || [0];
    const identity = new THREE.Matrix4();
    for (let r = 0; r < rootNodes.length; r++) {
      visitNode(rootNodes[r], identity);
    }

    const cx = sharedOrigin ? sharedOrigin.cx : (minX + maxX) * 0.5;
    const baseMinY = sharedOrigin ? sharedOrigin.minY : minY;
    const cz = sharedOrigin ? sharedOrigin.cz : (minZ + maxZ) * 0.5;
    const baseW = Math.max(1.0, maxX - minX);
    const baseH = Math.max(1.0, maxY - minY);
    const baseD = Math.max(1.0, maxZ - minZ);

    const solidP = [], solidN = [], solidC = [];
    const accP = [], accN = [], accC = [];

    for (let pi = 0; pi < parts.length; pi++) {
      const pt = parts[pi];
      const [cr, cg, cb] = pt.rgb;
      const dstP = pt.isAccent ? accP : solidP;
      const dstN = pt.isAccent ? accN : solidN;
      const dstC = pt.isAccent ? accC : solidC;
      const pArr = pt.pos, nArr = pt.norm;
      for (let i = 0; i < pArr.length; i += 3) {
        dstP.push(pArr[i] - cx, pArr[i + 1] - baseMinY, pArr[i + 2] - cz);
        dstN.push(nArr[i], nArr[i + 1], nArr[i + 2]);
        dstC.push(cr, cg, cb);
      }
    }

    return {
      solid: buildGeoFromBuckets(solidP, solidN, solidC),
      accent: buildGeoFromBuckets(accP, accN, accC),
      bounds: { cx, minY: baseMinY, cz, baseW, baseH, baseD },
      triCount: totalTris,
    };
  }

  function parseGlbTiersToLod3(buf0, buf1, buf2) {
    const l0 = parseSingleGlb(buf0, null);
    const origin = { cx: l0.bounds.cx, minY: l0.bounds.minY, cz: l0.bounds.cz };
    const l1 = buf1 ? parseSingleGlb(buf1, origin) : l0;
    const l2 = buf2 ? parseSingleGlb(buf2, origin) : l1;
    return {
      baseW: l0.bounds.baseW,
      baseH: l0.bounds.baseH,
      baseD: l0.bounds.baseD,
      triCounts: [l0.triCount, l1.triCount, l2.triCount],
      lods: [
        { solid: l0.solid, accent: l0.accent },
        { solid: l1.solid, accent: l1.accent },
        { solid: l2.solid, accent: l2.accent },
      ],
    };
  }

  function b64ToArrayBuffer(b64) {
    const bin = atob(b64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  async function fetchTierBuffer(baseUrl, relPath, b64Str, isFileProto) {
    if (isFileProto && b64Str) return b64ToArrayBuffer(b64Str);
    if (relPath) {
      try {
        const resp = await fetch(`${baseUrl}/${relPath}`);
        if (resp.ok) return await resp.arrayBuffer();
      } catch (_) {}
    }
    if (b64Str) return b64ToArrayBuffer(b64Str);
    return null;
  }

  async function loadScultaCatalog(baseUrl, assetIdsOrManifest, onProgress) {
    const catalog = {};
    const b64Store = global.__SCULTA_GLB_B64__ || null;
    const manifestObj = global.__SCULTA_MANIFEST_LOD02__ || null;
    const filesById = {};

    if (manifestObj && Array.isArray(manifestObj.assets)) {
      manifestObj.assets.forEach((a) => { filesById[a.id] = a.files; });
    }
    let ids = [];
    if (Array.isArray(assetIdsOrManifest) && assetIdsOrManifest.length) {
      if (typeof assetIdsOrManifest[0] === 'object' && assetIdsOrManifest[0].id) {
        assetIdsOrManifest.forEach((a) => {
          ids.push(a.id);
          if (a.files) filesById[a.id] = a.files;
        });
      } else {
        ids = assetIdsOrManifest.slice();
      }
    } else if (b64Store) {
      ids = Object.keys(b64Store);
    }

    let loaded = 0;
    const total = ids.length;
    const concurrency = 8;
    let cursor = 0;
    const isFileProto = (typeof location !== 'undefined' && location.protocol === 'file:');

    async function worker() {
      while (cursor < total) {
        const id = ids[cursor++];
        try {
          const fdef = filesById[id] || {
            lod0: `models/lod0/${id}.glb`,
            lod1: `models/lod1/${id}_lod1.glb`,
            lod2: `models/lod2/${id}_lod2.glb`,
          };
          const bEntry = (b64Store && b64Store[id]) || null;
          const b0Str = typeof bEntry === 'string' ? bEntry : (bEntry && bEntry.lod0);
          const b1Str = bEntry && typeof bEntry === 'object' ? bEntry.lod1 : null;
          const b2Str = bEntry && typeof bEntry === 'object' ? bEntry.lod2 : null;

          const [buf0, buf1, buf2] = await Promise.all([
            fetchTierBuffer(baseUrl, fdef.lod0, b0Str, isFileProto),
            fetchTierBuffer(baseUrl, fdef.lod1, b1Str, isFileProto),
            fetchTierBuffer(baseUrl, fdef.lod2, b2Str, isFileProto),
          ]);
          if (!buf0) throw new Error('No LOD0 GLB buffer for ' + id);
          catalog[id] = parseGlbTiersToLod3(buf0, buf1, buf2);
        } catch (err) {
          console.warn('[ScultaGLB] Failed to load', id, err);
        }
        loaded++;
        if (onProgress) onProgress(loaded, total, id);
      }
    }

    const workers = [];
    for (let i = 0; i < concurrency; i++) workers.push(worker());
    await Promise.all(workers);
    return catalog;
  }

  City3D.ScultaGlbLoader = {
    parseSingleGlb,
    parseGlbTiersToLod3,
    loadScultaCatalog,
  };
})(window);
