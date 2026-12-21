(function () {
  const COMP_ARRAYS = {
    5120: Int8Array,
    5121: Uint8Array,
    5122: Int16Array,
    5123: Uint16Array,
    5125: Uint32Array,
    5126: Float32Array,
  };
  const COMP_SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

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
    const magic = dv.getUint32(0, true);
    if (magic !== 0x46546c67) throw new Error('Invalid GLB header');

    const jsonLen = dv.getUint32(12, true);
    const jsonBytes = new Uint8Array(arrayBuffer, 20, jsonLen);
    const gltf = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes));

    const binOffset = 20 + jsonLen;
    const binLen = dv.getUint32(binOffset, true);
    const binBuf = arrayBuffer.slice(binOffset + 8, binOffset + 8 + binLen);

    const materials = (gltf.materials || []).map((m) => {
      const pbr = m.pbrMetallicRoughness || {};
      const bc = pbr.baseColorFactor || [0.8, 0.8, 0.8, 1.0];
      const em = m.emissiveFactor || [0, 0, 0];
      const nameLower = (m.name || '').toLowerCase();
      const roughness = pbr.roughnessFactor !== undefined ? pbr.roughnessFactor : 0.72;
      const metalness = pbr.metallicFactor !== undefined ? pbr.metallicFactor : 0.15;

      const isGlass = nameLower.includes('glass') || nameLower.includes('water') || nameLower.includes('solar');
      const isMetal = nameLower.includes('steel') || nameLower.includes('metal') || nameLower.includes('bronze') || nameLower.includes('chrome') || metalness >= 0.55;
      const isNeon = nameLower.includes('neon') || (em[0] + em[1] + em[2]) > 0.35;

      // glTF 2.0 baseColorFactor & emissiveFactor are ALREADY Linear RGB.
      // With renderer.outputEncoding = sRGBEncoding + procedural HDR sky PMREM scene.environment,
      // glass reflects bright daylight sky and silver/bronze metals gleam naturally instead of turning black.
      let envIntensity = 0.48;
      let effMetalness = metalness;
      let effRoughness = roughness;
      const col = new THREE.Color(bc[0], bc[1], bc[2]);

      if (isGlass) {
        envIntensity = 1.55;
        // Architectural curtain-wall & window glass needs subtle sky-reflection boost
        // so low-luminance linear blue tint reads as crisp daylight glass instead of dark navy.
        effMetalness = Math.max(metalness, 0.32);
        effRoughness = Math.min(roughness, 0.14);
      } else if (isMetal) {
        envIntensity = 1.18;
      } else if (isNeon) {
        envIntensity = 0.35;
      }

      const mat = new THREE.MeshStandardMaterial({
        name: m.name || '',
        color: col,
        roughness: effRoughness,
        metalness: effMetalness,
        envMapIntensity: envIntensity,
        emissive: new THREE.Color(em[0], em[1], em[2]),
        emissiveIntensity: (em[0] + em[1] + em[2]) > 0 ? 1.15 : 0.0,
        transparent: m.alphaMode === 'BLEND' || bc[3] < 0.99,
        opacity: bc[3],
        side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
      });
      return mat;
    });
    const fallbackMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0xcbd5e1).convertSRGBToLinear(),
      roughness: 0.75,
      envMapIntensity: 0.45,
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
          mesh.castShadow = true;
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

    // Ground the building cleanly at y = 0
    const box = new THREE.Box3().setFromObject(root);
    if (Number.isFinite(box.min.y)) {
      const cx = (box.min.x + box.max.x) * 0.5;
      const cz = (box.min.z + box.max.z) * 0.5;
      root.position.set(-cx, -box.min.y, -cz);
    }
    const wrapper = new THREE.Group();
    wrapper.add(root);
    return wrapper;
  }

  window.SimpleGLBLoader = {
    async load(url) {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status} loading ${url}`);
      const buf = await resp.arrayBuffer();
      return parseGLB(buf);
    },
  };
})();
