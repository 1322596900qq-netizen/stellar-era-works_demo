// js/character_helper.js
// Reuses the official js_demo/人物 Blockman (1.79m natural height) + RoleCatalog Era 2 (9 Industrial Era roles)
// + CharAnimator 5-joint pose engine for both Catalog Scale Reference & Industrial Metropolis Workers!
(function () {
  'use strict';

  let sharedMat = null;
  function getBlockmanMat() {
    if (!sharedMat) {
      sharedMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: window.Pixel ? window.Pixel.get('noise') : null,
        roughness: 0.84,
        metalness: 0.04,
      });
    }
    return sharedMat;
  }

  function getEra2Roles() {
    if (!window.RoleCatalog || !window.RoleCatalog.LIST) return [];
    return window.RoleCatalog.LIST.filter((r) => r.era === 'era2');
  }

  function getRoleById(roleId) {
    if (!window.RoleCatalog || !window.RoleCatalog.LIST) return null;
    const era2 = getEra2Roles();
    return era2.find((r) => r.id === roleId)
      || window.RoleCatalog.LIST.find((r) => r.id === roleId)
      || era2[0]
      || null;
  }

  function createWorkerMesh(roleId, opts) {
    const o = Object.assign({ bodyStyle: 'natural', faceStyle: 'classic', mode: 'idle', phase: 0 }, opts || {});
    const role = getRoleById(roleId);
    if (!role || !window.Blockman) return null;

    const built = window.Blockman.build(role, { bodyStyle: o.bodyStyle, faceStyle: o.faceStyle });
    const mat = getBlockmanMat();

    const root = new THREE.Group();
    root.name = `worker_${role.id}`;

    const bodyRoot = new THREE.Group();
    root.add(bodyRoot);

    const joints = {};
    built.parts.forEach((p) => {
      const j = new THREE.Group();
      j.position.set(p.pivot[0], p.pivot[1], p.pivot[2]);
      const mesh = new THREE.Mesh(p.geometry, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      j.add(mesh);
      bodyRoot.add(j);
      joints[p.key] = j;
    });

    if (window.Pixel) {
      const sh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.95, 0.95),
        new THREE.MeshBasicMaterial({ map: window.Pixel.get('blob'), transparent: true, depthWrite: false, opacity: 0.65 })
      );
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.02;
      root.add(sh);
    }

    root.userData.worker = {
      role,
      bodyRoot,
      joints,
      height: built.height,
      mode: o.mode,
      phase: o.phase || 0,
    };
    return root;
  }

  function updateWorkerPose(root, timeSec) {
    if (!root || !root.userData.worker || !window.CharAnimator) return;
    const v = root.userData.worker;
    const pose = window.CharAnimator.evaluate(v.mode, timeSec, null, v.phase);
    v.bodyRoot.position.y = pose.bob || 0;
    v.bodyRoot.rotation.x = pose.rootPitch || 0;
    if (v.joints.head) {
      v.joints.head.rotation.y = pose.neckYaw || 0;
      v.joints.head.rotation.x = pose.neckPitch || 0;
    }
    if (v.joints.armL) {
      v.joints.armL.rotation.x = pose.armLX || 0;
      v.joints.armL.rotation.z = pose.armLZ || 0;
    }
    if (v.joints.armR) {
      v.joints.armR.rotation.x = pose.armRX || 0;
      v.joints.armR.rotation.z = pose.armRZ || 0;
    }
    if (v.joints.legL) v.joints.legL.rotation.x = pose.legLX || 0;
    if (v.joints.legR) v.joints.legR.rotation.x = pose.legRX || 0;
  }

  window.IndustrialWorkerHelper = {
    getEra2Roles,
    getRoleById,
    createWorkerMesh,
    updateWorkerPose,
  };
})();
