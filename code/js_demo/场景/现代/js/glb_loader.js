// js/glb_loader.js
// Self-contained glTF 2.0 (.glb) parser & cache calibrated for Modern Era 3 PBR:
//  - True crystal-clear transparent sight-glass sleeves (`glass_sight`) exposing colored fluid cores inside pipes & IBC totes!
//  - Anti-black-glass architectural curtain glass (`glass_curtain`) with HDR PMREM reflections
//  - Supports both HTTP fetch() and Embedded Gzip+Base64 Standalone Offline HTML
(function () {
  'use strict';

  const COMP_ARRAYS = {
    5120: Int8Array, 5121: Uint8Array, 5122: Int16Array,
    5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array,
  };
  const COMP_SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const protoCache = new Map();

  function readAccessor(gltf, binBuf, accIdx) {
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const Ctor = COMP_ARRAYS[acc.componentType];
    const itemSize = COMP_SIZES[acc.type];
    const count = acc.count * itemSize;
    const arr = new Ctor(binBuf.slice(byteOffset, byteOffset + count * Ctor.BYTES_PER_ELEMENT));
    return { arr, itemSize };
  }

  function parseGLB(arrayBuffer) {
    const dv = new DataView(arrayBuffer);
    if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('Invalid GLB header');
    const jsonLen = dv.getUint32(12, true);
    const gltf = JSON.parse(new TextDecoder('utf-8').decode(new Uint8Array(arrayBuffer, 20, jsonLen)));
    const binOffset = 20 + jsonLen;
    const binLen = dv.getUint32(binOffset, true);
    const binBuf = arrayBuffer.slice(binOffset + 8, binOffset + 8 + binLen);

    const materials = (gltf.materials || []).map((m) => {
      const pbr = m.pbrMetallicRoughness || {};
      const bc = pbr.baseColorFactor || [0.8, 0.8, 0.8, 1.0];
      const em = m.emissiveFactor || [0, 0, 0];
      const nameLower = (m.name || '').toLowerCase();
      const roughness = pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.78;
      const metalness = pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.08;

      const isSightGlass = nameLower.includes('glass_sight');
      const isCurtainGlass = nameLower.includes('glass_curtain') || nameLower.includes('glass_solar')
        || nameLower.includes('glass') || nameLower.includes('water');
      const isLed = nameLower.includes('led_') || nameLower.includes('neon') || nameLower.includes('beacon');
      const isWarmWin = nameLower.includes('window_warm') || nameLower.includes('glow') || nameLower.includes('emissive');
      const isFluid = nameLower.startsWith('fl_');
      const isMetal = nameLower.includes('steel') || nameLower.includes('alu') || nameLower.includes('copper')
        || nameLower.includes('gold') || nameLower.includes('titanium') || nameLower.includes('wafer') || metalness >= 0.45;

      let envIntensity = 0.55;
      let effRough = roughness;
      let effMetal = metalness;
      let emIntensity = (em[0] + em[1] + em[2]) > 0 ? 1.25 : 0.0;
      let transparent = m.alphaMode === 'BLEND' || bc[3] < 0.99;
      let opacity = bc[3];
      let depthWrite = true;
      let side = m.doubleSided ? THREE.DoubleSide : THREE.FrontSide;

      if (isSightGlass) {
        // Crystal-clear transparent borosilicate pipe/IBC sight glass exposing inner colored fluid!
        envIntensity = 1.85;
        effRough = 0.06;
        effMetal = 0.14;
        transparent = true;
        opacity = 0.28;
        depthWrite = false;
        side = THREE.DoubleSide;
      } else if (isCurtainGlass) {
        envIntensity = 1.55;
        effRough = Math.min(roughness, 0.14);
        effMetal = Math.max(metalness, 0.26);
      } else if (isLed) {
        envIntensity = 0.4;
        emIntensity = 1.85;
      } else if (isFluid) {
        envIntensity = 1.25;
        effRough = Math.min(roughness, 0.20);
        if ((em[0] + em[1] + em[2]) > 0) emIntensity = 1.2;
      } else if (isWarmWin) {
        envIntensity = 0.7;
        emIntensity = 1.25;
      } else if (isMetal) {
        envIntensity = 1.25;
      }

      const mat = new THREE.MeshStandardMaterial({
        name: m.name || '',
        color: new THREE.Color(bc[0], bc[1], bc[2]),
        roughness: effRough,
        metalness: effMetal,
        envMapIntensity: envIntensity,
        emissive: new THREE.Color(em[0], em[1], em[2]),
        emissiveIntensity: emIntensity,
        transparent,
        opacity,
        depthWrite,
        side,
      });
      mat.userData.isEmissiveWindow = isWarmWin || isLed;
      mat.userData.baseEmissiveIntensity = emIntensity;
      return mat;
    });

    const fallbackMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xc4cbd4).convertSRGBToLinear(),
      roughness: 0.76,
      envMapIntensity: 0.5,
    });

    const meshProtos = (gltf.meshes || []).map((meshDef) => {
      const prims = meshDef.primitives.map((p) => {
        const geo = new THREE.BufferGeometry();
        const pos = readAccessor(gltf, binBuf, p.attributes.POSITION);
        geo.setAttribute('position', new THREE.BufferAttribute(pos.arr, 3));
        if (p.attributes.NORMAL !== undefined) {
          const nrm = readAccessor(gltf, binBuf, p.attributes.NORMAL);
          geo.setAttribute('normal', new THREE.BufferAttribute(nrm.arr, 3));
        } else {
          geo.computeVertexNormals();
        }
        if (p.indices !== undefined) {
          const idx = readAccessor(gltf, binBuf, p.indices);
          geo.setIndex(new THREE.BufferAttribute(idx.arr, 1));
        }
        const mat = p.material !== undefined ? materials[p.material] : fallbackMat;
        return { geo, mat };
      });
      return { name: meshDef.name || '', prims };
    });

    function buildNode(nodeIdx) {
      const nd = gltf.nodes[nodeIdx];
      const grp = new THREE.Group();
      grp.name = nd.name || `node_${nodeIdx}`;
      if (nd.matrix) {
        const m4 = new THREE.Matrix4().fromArray(nd.matrix);
        m4.decompose(grp.position, grp.quaternion, grp.scale);
      } else {
        if (nd.translation) grp.position.fromArray(nd.translation);
        if (nd.rotation) grp.quaternion.fromArray(nd.rotation);
        if (nd.scale) grp.scale.fromArray(nd.scale);
      }
      if (nd.mesh !== undefined) {
        const proto = meshProtos[nd.mesh];
        for (const pr of proto.prims) {
          const mesh = new THREE.Mesh(pr.geo, pr.mat);
          mesh.name = proto.name;
          mesh.castShadow = !pr.mat.transparent;
          mesh.receiveShadow = true;
          grp.add(mesh);
        }
      }
      if (nd.children) {
        for (const ch of nd.children) grp.add(buildNode(ch));
      }
      return grp;
    }

    const root = new THREE.Group();
    const sceneIdx = gltf.scene !== undefined ? gltf.scene : 0;
    const sceneDef = (gltf.scenes && gltf.scenes[sceneIdx]) || { nodes: [] };
    for (const ni of sceneDef.nodes || []) root.add(buildNode(ni));

    const box = new THREE.Box3().setFromObject(root);
    if (Number.isFinite(box.min.y)) {
      const cx = (box.min.x + box.max.x) * 0.5;
      const cz = (box.min.z + box.max.z) * 0.5;
      root.position.set(-cx, -box.min.y, -cz);
    }
    const wrapper = new THREE.Group();
    wrapper.add(root);
    wrapper.userData.boundsSize = box.getSize(new THREE.Vector3());
    return wrapper;
  }

  function countTriangles(obj) {
    let tris = 0;
    let nodes = 0;
    obj.traverse((c) => {
      if (c.isMesh && c.geometry) {
        nodes++;
        const g = c.geometry;
        tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      }
    });
    return { tris: Math.round(tris), nodes };
  }

  function decodeBase64ToBytes(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  async function resolveGLBBuffer(url) {
    const key = url.replace(/^\.\//, '');
    if (window.__EMBEDDED_GLB_GZIP_B64__ && window.__EMBEDDED_GLB_GZIP_B64__[key]) {
      const gzBytes = decodeBase64ToBytes(window.__EMBEDDED_GLB_GZIP_B64__[key]);
      if (typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('gzip');
        const stream = new Blob([gzBytes]).stream().pipeThrough(ds);
        return await new Response(stream).arrayBuffer();
      }
      throw new Error('当前浏览器不支持 DecompressionStream(gzip)。');
    }
    if (window.__EMBEDDED_GLB_B64__ && window.__EMBEDDED_GLB_B64__[key]) {
      return decodeBase64ToBytes(window.__EMBEDDED_GLB_B64__[key]).buffer;
    }
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} loading ${url}`);
    return await resp.arrayBuffer();
  }

  window.ModernGLBLoader = {
    async load(url) {
      if (!protoCache.has(url)) {
        const p = resolveGLBBuffer(url).then((buf) => parseGLB(buf));
        protoCache.set(url, p);
      }
      const proto = await protoCache.get(url);
      return proto.clone(true);
    },
    countTriangles,
  };
})();
