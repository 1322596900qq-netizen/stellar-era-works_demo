// ============================================================================
// js/classic_town_builder.js
// Scene 1: Classic Medieval Village Diorama (Preserved V1.0 - V1.2 Concept Scene)
// Keeps 100% of the original castle, palisade, watchtower, houses, market & tree.js forest!
// ============================================================================

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  function createClassicMedievalTown(mats, opts) {
    const A = window.MedievalAssets;
    const root = new THREE.Group();
    root.name = 'classic_medieval_town_v12';

    const { envGroup, figuresGroup, treeJSGroup, legacyTreesGroup } = A.createEnvironment(mats, { detail: 'high' });
    root.add(envGroup);

    const castle = A.createCastleComplex(mats, { detail: 'high' });
    castle.position.set(-14.5, 0, 5.5);
    castle.rotation.y = 0.12;
    root.add(castle);

    const trebuchet = A.createTrebuchet(mats, { detail: 'high' });
    trebuchet.position.set(1.8, 0, 12.2);
    trebuchet.rotation.y = -0.75;
    root.add(trebuchet);

    const fountain = A.createStoneFountain(mats, { detail: 'high' });
    fountain.position.set(-3.2, 0, 18.2);
    root.add(fountain);

    const well = A.createStoneWell(mats, { detail: 'high' });
    well.position.set(4.5, 0, 5.2);
    root.add(well);

    const stall1 = A.createMarketStall(mats, { color: 'red', detail: 'high' });
    stall1.position.set(2.2, 0, -2.5);
    stall1.rotation.y = 0.65;
    root.add(stall1);

    const stall2 = A.createMarketStall(mats, { color: 'blue', detail: 'high' });
    stall2.position.set(6.5, 0, 1.5);
    stall2.rotation.y = -0.45;
    root.add(stall2);

    const northGate = A.createPalisadeGatehouse(mats, { towerScale: 0.92, detail: 'high' });
    northGate.position.set(22.5, 0, -23.5);
    northGate.rotation.y = -0.18;
    root.add(northGate);

    const heroHouse = A.createHalfTimberHouse(mats, {
      width: 4.5, length: 7.4, dormers: 2, dormerSide: 1, chimneys: 2, hasAwning: true, hasBarrels: true, scale: 0.96, detail: 'high',
    });
    heroHouse.position.set(15.2, 0, -18.2);
    heroHouse.rotation.y = 0.16;
    root.add(heroHouse);

    const nwHouses = [
      { x: -1.8, z: -8.5, rot: 0.72, w: 4.1, l: 5.8, dormers: 1, ch: 1 },
      { x: 2.8, z: -12.6, rot: 0.72, w: 4.2, l: 6.0, dormers: 1, ch: 1 },
      { x: 7.4, z: -16.8, rot: 0.72, w: 4.3, l: 6.2, dormers: 2, ch: 1 },
    ];
    nwHouses.forEach((h) => {
      const mesh = A.createHalfTimberHouse(mats, {
        width: h.w, length: h.l, dormers: h.dormers, chimneys: h.ch, hasBarrels: true, scale: 0.92, detail: 'high',
      });
      mesh.position.set(h.x, 0, h.z);
      mesh.rotation.y = h.rot;
      root.add(mesh);
    });

    const nwCottage = A.createCottage(mats, { roofStyle: 'thatch', scale: 0.96, detail: 'high' });
    nwCottage.position.set(-17.5, 0, -20.5);
    nwCottage.rotation.y = 0.35;
    root.add(nwCottage);

    const merchantHouse = A.createMerchantTownhouse(mats, { scale: 0.92, detail: 'high' });
    merchantHouse.position.set(-9.6, 0, -11.0);
    merchantHouse.rotation.y = 0.18;
    root.add(merchantHouse);

    const eastHouses = [
      { x: 22.8, z: -12.0, rot: -0.25, w: 4.4, l: 6.6, dormers: 2, ch: 1, awning: true, yard: false },
      { x: 25.5, z: -3.2, rot: -0.35, w: 4.2, l: 5.8, dormers: 1, ch: 1, awning: false, yard: true },
      { x: 18.8, z: 4.5, rot: -0.45, w: 4.3, l: 6.4, dormers: 2, ch: 1, awning: true, yard: true },
      { x: 14.5, z: 12.2, rot: -0.52, w: 4.2, l: 6.0, dormers: 1, ch: 1, awning: false, yard: true },
      { x: 10.8, z: 19.5, rot: -0.55, w: 4.4, l: 6.2, dormers: 2, ch: 1, awning: false, yard: true },
    ];
    eastHouses.forEach((h) => {
      const mesh = A.createHalfTimberHouse(mats, {
        width: h.w, length: h.l, dormers: h.dormers, chimneys: h.ch,
        hasAwning: h.awning, hasCourtyard: h.yard, hasBarrels: true, scale: 0.94, detail: 'high',
      });
      mesh.position.set(h.x, 0, h.z);
      mesh.rotation.y = h.rot;
      root.add(mesh);
    });

    const swGate = A.createPalisadeGatehouse(mats, { towerScale: 0.85, detail: 'high' });
    swGate.position.set(-14.5, 0, 20.5);
    swGate.rotation.y = 0.25;
    root.add(swGate);

    const palisadeLines = [
      [-26.5, 16.5, -26.5, -24.5],
      [-26.5, -24.5, 18.2, -24.5],
      [26.8, -23.0, 38.5, -20.0],
      [-26.5, 16.5, -18.5, 19.5],
      [-10.2, 21.5, -5.5, 22.8],
      [12.0, 34.0, 32.0, 38.0],
    ];
    palisadeLines.forEach(([x1, z1, x2, z2], idx) => {
      root.add(A.createPalisadeSegment(mats, x1, z1, x2, z2, 600 + idx * 17, 'high'));
    });

    return {
      group: root,
      figuresGroup,
      treeJSGroup,
      legacyTreesGroup,
      stats: { scene: 'classic', houseCount: 11 },
    };
  }

  window.MedievalAssets.createClassicMedievalTown = createClassicMedievalTown;
})();
