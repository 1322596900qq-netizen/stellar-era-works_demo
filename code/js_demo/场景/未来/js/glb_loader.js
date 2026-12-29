// js/glb_loader.js
// Self-contained glTF 2.0 (.glb) parser & cache calibrated for Era 4 Hard-Sci-Fi PBR:
//  - Crystal-clear vacuum confinement glass (`cryo_glass`) exposing floating Antimatter cores, Tokamak fusion rings,
//    Quantum dilution-refrigerator chandeliers, and Geodesic Biosphere Dome interior forests!
//  - Liquid-mirror Strong-Interaction Neutron-Sheath Chrome (`chrome_mirror`, metalness=0.99, roughness=0.03)
//  - Restrained Cherenkov Cyan / Fusion Amber / Antimatter Violet energy strips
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
      const bc = pbr.baseColorFactor || [0.85, 0.88, 0.92, 1.0];
      const em = m.emissiveFactor || [0, 0, 0];
      const nameLower = (m.name || '').toLowerCase();
      const roughness = pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.42;
      const metalness = pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.24;

      const isCryoGlass = nameLower.includes('cryo_glass');
      const isChromeMirror = nameLower.includes('chrome_mirror');
      const isDomeGlass = nameLower.includes('dome_glass') || nameLower.includes('cockpit_visor')
        || nameLower.includes('solar_quantum') || nameLower.includes('water_eden');
      const isEnergy = nameLower.startsWith('em_');
      const isPlasma = nameLower.startsWith('pl_');
      const isMetal = nameLower.includes('cryo_gold') || nameLower.includes('supercond') || nameLower.includes('alu')
        || nameLower.includes('mech_dark') || nameLower.includes('titanium') || metalness >= 0.42;

      let envIntensity = 0.85;
      let effRough = roughness;
      let effMetal = metalness;
      let emIntensity = (em[0] + em[1] + em[2]) > 0 ? 1.35 : 0.0;
      let transparent = m.alphaMode === 'BLEND' || bc[3] < 0.99;
      let opacity = bc[3];
      let depthWrite = true;
      let side = m.doubleSided ? THREE.DoubleSide : THREE.FrontSide;

      if (isCryoGlass) {
        // Crystal-clear magnetic-confinement & geodesic biosphere vacuum glass!
        envIntensity = 2.05;
        effRough = 0.05;
        effMetal = 0.16;
        transparent = true;
        opacity = 0.26;
        depthWrite = false;
        side = THREE.DoubleSide;
      } else if (isChromeMirror) {
        // Strong-Interaction Neutron-Sheath "Droplet" 99% liquid-mirror chrome!
        envIntensity = 2.45;
        effRough = 0.03;
        effMetal = 0.99;
      } else if (isDomeGlass) {
        envIntensity = 1.75;
        effRough = Math.min(roughness, 0.12);
        effMetal = Math.max(metalness, 0.28);
      } else if (isEnergy) {
        envIntensity = 0.5;
        emIntensity = 1.75;
      } else if (isPlasma) {
        envIntensity = 1.35;
        effRough = Math.min(roughness, 0.16);
        emIntensity = 1.55;
      } else if (isMetal) {
        envIntensity = 1.45;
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
      mat.userData.isEmissiveEnergy = isEnergy || isPlasma;
      mat.userData.baseEmissiveIntensity = emIntensity;
      return mat;
    });

    const fallbackMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xd8e0ea).convertSRGBToLinear(),
      roughness: 0.36,
      metalness: 0.26,
      envMapIntensity: 0.85,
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

  window.FutureGLBLoader = {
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
