/**
 * @file js/glb_exporter.js
 * @description Zero-dependency Binary glTF 2.0 (.glb) Exporter for Parametric Three.js Groups
 *   Exports any generated CBD skyscraper (with current Height/Footprint & LOD0/1/2 + vertex colors + PBR channels)
 *   directly into Unity / Blender / Gemini03 Cross-Era 3D engine!
 */
(function (global) {
  'use strict';

  const CBD = (global.CBDLab = global.CBDLab || {});

  function pad4(n) {
    return (n + 3) & ~3;
  }

  function exportGroupToGLB(group, assetName = 'cbd_tower') {
    const meshes = [];
    const nodes = [];
    const materials = [];
    const matMap = new Map();
    const bufferViews = [];
    const accessors = [];
    const binChunks = [];
    let binByteLen = 0;

    function pushBuffer(typedArray, target) {
      const byteOffset = binByteLen;
      const bytes = new Uint8Array(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
      const padded = pad4(bytes.byteLength);
      const chunk = new Uint8Array(padded);
      chunk.set(bytes);
      binChunks.push(chunk);
      binByteLen += padded;
      const bvIdx = bufferViews.length;
      const bv = { buffer: 0, byteOffset, byteLength: bytes.byteLength };
      if (target) bv.target = target;
      bufferViews.push(bv);
      return bvIdx;
    }

    function getMaterialIndex(threeMat) {
      if (matMap.has(threeMat)) return matMap.get(threeMat);
      const idx = materials.length;
      const isNeon = (threeMat.name || '').includes('neon');
      const matDef = {
        name: threeMat.name || `mat_${idx}`,
        pbrMetallicRoughness: {
          baseColorFactor: [1, 1, 1, 1],
          metallicFactor: Number((threeMat.metalness || 0).toFixed(3)),
          roughnessFactor: Number((threeMat.roughness !== undefined ? threeMat.roughness : 0.7).toFixed(3)),
        },
        doubleSided: true,
      };
      if (isNeon) {
        matDef.emissiveFactor = [0.65, 0.75, 0.85];
      }
      materials.push(matDef);
      matMap.set(threeMat, idx);
      return idx;
    }

    group.updateMatrixWorld(true);
    group.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      const geo = obj.geometry;
      const posAttr = geo.attributes.position;
      const normAttr = geo.attributes.normal;
      const colAttr = geo.attributes.color;
      if (!posAttr || posAttr.count === 0) return;

      const count = posAttr.count;
      const posArr = new Float32Array(count * 3);
      const normArr = new Float32Array(count * 3);
      const colArr = new Float32Array(count * 3);

      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let i = 0; i < count; i++) {
        const x = posAttr.getX(i), y = posAttr.getY(i), z = posAttr.getZ(i);
        posArr[i * 3] = x; posArr[i * 3 + 1] = y; posArr[i * 3 + 2] = z;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
        if (normAttr) {
          normArr[i * 3] = normAttr.getX(i);
          normArr[i * 3 + 1] = normAttr.getY(i);
          normArr[i * 3 + 2] = normAttr.getZ(i);
        } else {
          normArr[i * 3 + 1] = 1;
        }
        if (colAttr) {
          colArr[i * 3] = Math.max(0, Math.min(1, colAttr.getX(i)));
          colArr[i * 3 + 1] = Math.max(0, Math.min(1, colAttr.getY(i)));
          colArr[i * 3 + 2] = Math.max(0, Math.min(1, colAttr.getZ(i)));
        } else {
          colArr[i * 3] = 0.8; colArr[i * 3 + 1] = 0.8; colArr[i * 3 + 2] = 0.8;
        }
      }

      const posBv = pushBuffer(posArr, 34962);
      const posAcc = accessors.length;
      accessors.push({
        bufferView: posBv, componentType: 5126, count, type: 'VEC3',
        min: [minX, minY, minZ], max: [maxX, maxY, maxZ],
      });

      const normBv = pushBuffer(normArr, 34962);
      const normAcc = accessors.length;
      accessors.push({ bufferView: normBv, componentType: 5126, count, type: 'VEC3' });

      const colBv = pushBuffer(colArr, 34962);
      const colAcc = accessors.length;
      accessors.push({ bufferView: colBv, componentType: 5126, count, type: 'VEC3' });

      const meshIdx = meshes.length;
      meshes.push({
        name: obj.name || `part_${meshIdx}`,
        primitives: [{
          attributes: { POSITION: posAcc, NORMAL: normAcc, COLOR_0: colAcc },
          material: getMaterialIndex(obj.material),
          mode: 4,
        }],
      });
      nodes.push({ name: obj.name || `node_${meshIdx}`, mesh: meshIdx });
    });

    const gltf = {
      asset: { version: '2.0', generator: 'StellarEra CBD50 Parametric Lab v1.0' },
      scene: 0,
      scenes: [{ name: assetName, nodes: nodes.map((_, i) => i) }],
      nodes,
      meshes,
      materials,
      bufferViews,
      accessors,
      buffers: [{ byteLength: binByteLen }],
    };

    const jsonStr = JSON.stringify(gltf);
    const jsonRaw = new TextEncoder().encode(jsonStr);
    const jsonPaddedLen = pad4(jsonRaw.byteLength);
    const jsonChunk = new Uint8Array(jsonPaddedLen);
    jsonChunk.fill(0x20);
    jsonChunk.set(jsonRaw);

    const totalLen = 12 + 8 + jsonPaddedLen + 8 + binByteLen;
    const out = new ArrayBuffer(totalLen);
    const dv = new DataView(out);
    const u8 = new Uint8Array(out);

    dv.setUint32(0, 0x46546c67, true); // 'glTF'
    dv.setUint32(4, 2, true);
    dv.setUint32(8, totalLen, true);

    dv.setUint32(12, jsonPaddedLen, true);
    dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
    u8.set(jsonChunk, 20);

    const binHead = 20 + jsonPaddedLen;
    dv.setUint32(binHead, binByteLen, true);
    dv.setUint32(binHead + 4, 0x004e4942, true); // 'BIN\0'
    let cursor = binHead + 8;
    for (const ch of binChunks) {
      u8.set(ch, cursor);
      cursor += ch.byteLength;
    }
    return new Blob([out], { type: 'model/gltf-binary' });
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  CBD.exportGroupToGLB = exportGroupToGLB;
  CBD.downloadBlob = downloadBlob;
})(typeof window !== 'undefined' ? window : globalThis);
