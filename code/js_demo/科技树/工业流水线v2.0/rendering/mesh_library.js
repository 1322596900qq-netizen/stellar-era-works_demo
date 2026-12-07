(function (global) {
  'use strict';
  const NS = (global.EraPCB = global.EraPCB || {});

  const C = {
    wood:       [0.56, 0.37, 0.19],
    woodDark:   [0.36, 0.23, 0.12],
    plank:      [0.78, 0.59, 0.33],
    stone:      [0.62, 0.64, 0.68],
    stoneDark:  [0.38, 0.41, 0.46],
    wallCream:  [0.90, 0.86, 0.76],
    brick:      [0.76, 0.30, 0.21],
    clay:       [0.64, 0.38, 0.24],
    clayDark:   [0.44, 0.25, 0.16],
    roofRed:    [0.72, 0.26, 0.19],
    roofBlue:   [0.24, 0.42, 0.66],
    roofSlate:  [0.34, 0.39, 0.46],
    roofThatch: [0.80, 0.67, 0.34],
    roofPurple: [0.56, 0.34, 0.76],
    iron:       [0.28, 0.32, 0.38],
    steel:      [0.74, 0.80, 0.88],
    copper:     [0.86, 0.52, 0.24],
    gold:       [0.98, 0.82, 0.18],
    sand:       [0.92, 0.84, 0.56],
    glass:      [0.38, 0.86, 0.98],
    cyan:       [0.14, 0.92, 0.96],
    uranium:    [0.26, 0.95, 0.38],
    ember:      [1.00, 0.46, 0.10],
    white:      [0.95, 0.96, 0.97],
    grass:      [0.32, 0.56, 0.26],
    pine:       [0.15, 0.38, 0.20],
    pineBright: [0.20, 0.46, 0.25],
    rubber:     [0.15, 0.17, 0.21],
    smoke:      [0.78, 0.80, 0.84],
    smokeDark:  [0.32, 0.34, 0.38]
  };

  const MeshLibrary = {
    addPineTree(batch, x, y, z, s) {
      batch.addCylinder(x, y, z, 0.18 * s, 0.12 * s, 1.0 * s, 5, C.woodDark, 0);
      batch.addCylinder(x, y + 0.75 * s, z, 1.05 * s, 0.0, 2.1 * s, 6, C.pine, 0);
      batch.addCylinder(x, y + 1.65 * s, z, 0.80 * s, 0.0, 1.7 * s, 6, C.pineBright, 0);
    },

    addSmoke(batch, x, y, z, time, count, col) {
      const n = count || 3;
      const sc = col || C.smoke;
      for (let i = 0; i < n; i++) {
        const p = (time * 0.55 + i / n) % 1.0;
        const py = y + p * 4.0;
        const px = x + Math.sin(time * 1.4 + i * 2.1) * p * 0.65;
        const pz = z + Math.cos(time * 1.2 + i * 1.8) * p * 0.5;
        const sz = (0.34 + p * 0.62) * (1 - p * 0.32);
        batch.addBox(px, py, pz, sz, sz, sz, p * 2.0, sc, 0.06);
      }
    },

    addStationPad(batch, node, selected, pcbTheme, era) {
      const x = node.x, z = node.z, w = node.padW, d = node.padD;
      const stMeta = NS.Recipes.STAGE_META[node.def.stage];
      const trimCol = selected ? [0.22, 0.90, 1.0] : stMeta.color;
      const baseCol = pcbTheme ? [0.10, 0.16, 0.24]
        : era === 3 ? [0.68, 0.72, 0.76]
        : era === 2 ? [0.60, 0.60, 0.62]
        : [0.76, 0.74, 0.68];
      const innerCol = pcbTheme ? [0.13, 0.21, 0.31] : [baseCol[0] * 0.9, baseCol[1] * 0.9, baseCol[2] * 0.9];
      const trimEm = selected ? 0.95 : (pcbTheme ? 0.58 : 0.24);

      batch.addBox(x, 0.14, z, w + 0.55, 0.28, d + 0.55, 0, trimCol, trimEm);
      batch.addBox(x, 0.20, z, w - 0.15, 0.26, d - 0.15, 0, baseCol, 0);
      batch.addBox(x, 0.33, z, w - 0.9, 0.04, d - 0.9, 0, innerCol, 0);

      // PCB Pin Ports
      const pinCol = era === 3 ? C.cyan : C.copper;
      const inN = node.inSlots.length;
      for (let i = 0; i < inN; i++) {
        const zOff = inN > 1 ? ((i / (inN - 1)) - 0.5) * 3.4 : 0;
        batch.addBox(node.inPortX - 0.15, 0.26, z + zOff, 0.75, 0.28, 0.95, 0, pinCol, pcbTheme || era === 3 ? 0.65 : 0.25);
      }
      const outN = node.outSlots.length;
      for (let i = 0; i < outN; i++) {
        const zOff = outN > 1 ? ((i / (outN - 1)) - 0.5) * 3.4 : 0;
        batch.addBox(node.outPortX + 0.15, 0.26, z + zOff, 0.75, 0.28, 0.95, 0, pinCol, pcbTheme || era === 3 ? 0.65 : 0.25);
      }
    },

    addStationModel(batch, node, state, time) {
      const x = node.x, y = 0.36, z = node.z;
      const working = state ? state.working : true;
      const fireEm = working ? 0.95 : 0.2;

      switch (node.def.model) {
        // ===== ERA 1 MEDIEVAL =====
        case 'forest_lumber': {
          batch.addBox(x, y + 0.04, z, node.padW - 0.8, 0.08, node.padD - 0.8, 0, C.grass, 0);
          const ts = [[-3.0,-2.1,1.05],[-3.2,0.2,1.2],[-2.8,2.1,0.95],[-1.3,-2.3,0.9],[-1.5,2.0,1.05],[-1.0,-0.3,1.1]];
          for (let i = 0; i < ts.length; i++) this.addPineTree(batch, x + ts[i][0], y + 0.08, z + ts[i][1], ts[i][2]);
          batch.addBox(x + 1.8, y + 1.0, z - 1.1, 2.5, 1.8, 2.2, 0, C.wood, 0);
          batch.addPitchedRoof(x + 1.8, y + 1.9, z - 1.1, 2.8, 1.1, 2.5, 0, C.woodDark, 0);
          batch.addBox(x + 2.0, y + 0.45, z + 1.4, 2.0, 0.65, 1.5, 0, C.wood, 0);
          break;
        }
        case 'clay_pit':
          batch.addBox(x - 0.8, y + 0.06, z, 5.6, 0.12, 5.4, 0, C.clay, 0);
          batch.addBox(x - 0.8, y + 0.16, z, 3.8, 0.12, 3.6, 0, C.clayDark, 0);
          batch.addCylinder(x - 1.2, y + 0.2, z + 0.6, 1.2, 0.3, 1.1, 7, C.clay, 0);
          batch.addBox(x + 2.7, y + 1.1, z - 1.3, 2.1, 1.6, 2.0, 0, C.plank, 0);
          batch.addPitchedRoof(x + 2.7, y + 1.9, z - 1.3, 2.4, 0.85, 2.3, 0, C.roofThatch, 0);
          batch.addBox(x + 2.8, y + 0.45, z + 1.3, 1.5, 0.75, 1.6, 0, C.clay, 0);
          break;
        case 'charcoal_kiln':
          batch.addCylinder(x - 1.5, y, z - 0.8, 1.65, 0.48, 2.6, 9, [0.28, 0.25, 0.24], 0);
          batch.addCylinder(x + 1.3, y, z + 0.9, 1.50, 0.45, 2.3, 9, [0.30, 0.27, 0.26], 0);
          batch.addBox(x - 1.5, y + 0.65, z + 0.72, 0.75, 0.8, 0.25, 0, C.ember, fireEm);
          batch.addBox(x + 1.3, y + 0.60, z + 2.25, 0.70, 0.75, 0.25, 0, C.ember, fireEm);
          if (working) this.addSmoke(batch, x - 1.5, y + 2.65, z - 0.8, time, 3, C.smokeDark);
          break;
        case 'brick_kiln':
          batch.addBox(x - 0.6, y + 1.25, z - 0.2, 4.8, 2.4, 3.8, 0, C.brick, 0);
          batch.addPitchedRoof(x - 0.6, y + 2.45, z - 0.2, 5.2, 1.2, 4.2, 0, C.stoneDark, 0);
          batch.addCylinder(x - 2.1, y + 2.2, z - 1.2, 0.65, 0.48, 3.6, 7, C.brick, 0);
          batch.addBox(x - 1.5, y + 0.75, z + 1.74, 1.1, 1.2, 0.16, 0, C.ember, fireEm);
          batch.addBox(x + 0.4, y + 0.75, z + 1.74, 1.1, 1.2, 0.16, 0, C.ember, fireEm);
          batch.addBox(x + 2.9, y + 0.55, z + 0.2, 1.6, 0.95, 2.2, 0, C.brick, 0.05);
          if (working) this.addSmoke(batch, x - 2.1, y + 5.85, z - 1.2, time, 4, C.smoke);
          break;
        case 'iron_mine':
          batch.addCylinder(x - 1.4, y, z - 0.4, 2.5, 1.4, 2.4, 7, C.stoneDark, 0);
          batch.addBox(x + 1.5, y + 1.8, z - 1.0, 0.26, 3.4, 0.26, 0, C.woodDark, 0);
          batch.addBox(x + 3.1, y + 1.8, z - 1.0, 0.26, 3.4, 0.26, 0, C.woodDark, 0);
          batch.addBox(x + 2.3, y + 3.45, z - 1.0, 2.1, 0.26, 0.3, 0, C.woodDark, 0);
          batch.addCylinder(x + 2.2, y, z + 1.3, 1.3, 0.35, 1.1, 6, [0.62, 0.31, 0.21], 0.08);
          break;
        case 'iron_smelter':
          batch.addBox(x - 0.3, y + 1.4, z, 4.2, 2.7, 3.6, 0, C.stone, 0);
          batch.addCylinder(x - 1.3, y + 0.2, z - 0.8, 1.05, 0.65, 5.4, 8, C.brick, 0);
          batch.addBox(x - 0.3, y + 0.85, z + 1.84, 1.6, 1.1, 0.18, 0, C.ember, fireEm);
          batch.addBox(x + 2.8, y + 0.35, z + 0.8, 1.4, 0.65, 1.8, 0, C.steel, 0.1);
          if (working) this.addSmoke(batch, x - 1.3, y + 5.7, z - 0.8, time, 4, C.smokeDark);
          break;
        case 'sawmill':
          batch.addBox(x - 0.4, y + 1.2, z - 0.3, 4.4, 2.2, 3.2, 0, C.plank, 0);
          batch.addPitchedRoof(x - 0.4, y + 2.3, z - 0.3, 4.8, 1.3, 3.6, 0, C.roofRed, 0);
          batch.addBox(x - 0.4, y + 1.1, z + 1.65, 2.0, 2.0, 0.32, working ? time * 2.4 : 0, C.woodDark, 0);
          batch.addBox(x + 2.8, y + 0.5, z + 0.6, 1.6, 0.8, 2.2, 0, C.plank, 0);
          break;
        case 'smithy':
          batch.addBox(x - 0.5, y + 1.2, z - 0.2, 4.0, 2.2, 3.4, 0, C.stone, 0);
          batch.addPitchedRoof(x - 0.5, y + 2.3, z - 0.2, 4.4, 1.3, 3.8, 0, C.roofSlate, 0);
          batch.addBox(x - 0.5, y + 0.85, z + 1.54, 1.2, 0.9, 0.16, 0, C.ember, fireEm);
          batch.addBox(x + 2.4, y + 0.5, z + 0.6, 1.1, 0.85, 0.7, 0, C.iron, 0);
          break;
        case 'sand_pit':
          batch.addBox(x, y + 0.08, z, node.padW - 0.8, 0.16, node.padD - 0.8, 0, C.sand, 0);
          batch.addCylinder(x - 1.4, y + 0.12, z - 0.5, 1.8, 0.35, 1.35, 8, C.sand, 0);
          batch.addBox(x + 2.2, y + 1.0, z - 1.3, 2.0, 1.5, 1.8, 0, C.plank, 0);
          break;
        case 'glass_kiln':
          batch.addBox(x - 0.4, y + 1.25, z, 4.2, 2.3, 3.6, 0, C.wallCream, 0);
          batch.addCylinder(x - 0.4, y + 2.4, z, 1.65, 0.55, 1.9, 9, C.glass, 0.45);
          batch.addBox(x - 0.4, y + 0.85, z + 1.84, 1.4, 1.0, 0.16, 0, C.ember, fireEm);
          break;
        case 'gold_mine':
          batch.addCylinder(x - 1.2, y, z - 0.4, 2.5, 1.4, 2.5, 7, C.stoneDark, 0);
          batch.addBox(x - 0.3, y + 1.2, z + 0.9, 0.8, 0.7, 0.8, 0.5, C.gold, 0.45);
          batch.addBox(x + 2.1, y + 0.65, z, 2.4, 0.55, 1.4, 0, C.wood, 0);
          break;
        case 'gold_smelter':
          batch.addBox(x - 0.4, y + 1.35, z, 4.2, 2.5, 3.6, 0, C.stone, 0);
          batch.addPitchedRoof(x - 0.4, y + 2.6, z, 4.6, 1.4, 4.0, 0, C.gold, 0.22);
          batch.addBox(x - 0.4, y + 0.9, z + 1.84, 1.4, 1.0, 0.16, 0, C.gold, fireEm);
          break;
        case 'pasture':
          batch.addBox(x, y + 0.06, z, node.padW - 0.8, 0.12, node.padD - 0.8, 0, C.grass, 0);
          batch.addBox(x - 2.3, y + 1.0, z - 1.5, 2.4, 1.7, 2.1, 0, C.wood, 0);
          batch.addPitchedRoof(x - 2.3, y + 1.85, z - 1.5, 2.7, 0.95, 2.4, 0, C.roofRed, 0);
          for (let i = 0; i < 4; i++) batch.addBox(x + Math.sin(time * 0.5 + i * 1.7) * 1.5 + 0.8, y + 0.45, z + Math.cos(time * 0.4 + i * 2.1) * 1.4 + 0.3, 0.7, 0.55, 0.9, i, C.white, 0);
          break;
        case 'weaving_mill':
          batch.addBox(x - 0.5, y + 1.25, z - 0.3, 4.4, 2.3, 3.2, 0, C.wallCream, 0);
          batch.addPitchedRoof(x - 0.5, y + 2.4, z - 0.3, 4.8, 1.4, 3.6, 0, C.roofPurple, 0);
          break;
        case 'shipyard':
          batch.addBox(x, y + 0.2, z, 7.6, 0.4, 5.6, 0, C.plank, 0);
          batch.addBox(x + 0.3, y + 1.15, z, 5.0, 1.3, 2.0, 0, C.woodDark, 0);
          batch.addCylinder(x + 0.3, y + 1.7, z, 0.15, 0.11, 4.4, 5, C.wood, 0);
          batch.addBox(x + 0.3, y + 4.1, z, 0.16, 2.6, 3.0, 0, C.white, 0.1);
          break;

        // ===== ERA 2 STEAM & STEEL =====
        case 'coal_mine':
          batch.addCylinder(x - 1.5, y, z, 2.4, 0.8, 2.2, 7, [0.16, 0.17, 0.20], 0);
          // Steel headframe hoist tower
          batch.addBox(x + 1.4, y + 2.5, z - 0.8, 0.35, 5.0, 0.35, 0, C.iron, 0);
          batch.addBox(x + 3.0, y + 2.5, z - 0.8, 0.35, 5.0, 0.35, 0, C.iron, 0);
          batch.addBox(x + 2.2, y + 4.9, z - 0.8, 2.2, 0.35, 0.4, 0, C.iron, 0);
          batch.addBox(x + 2.2, y + 4.2, z - 0.8, 1.2, 1.2, 0.25, working ? time * 3.0 : 0, C.copper, 0.1);
          break;
        case 'coke_oven':
          batch.addBox(x, y + 1.3, z, 6.2, 2.4, 3.4, 0, C.brick, 0);
          for (let i = -1; i <= 1; i++) {
            batch.addBox(x + i * 1.9, y + 0.9, z + 1.74, 1.1, 1.2, 0.15, 0, C.ember, fireEm);
            batch.addCylinder(x + i * 1.9, y + 2.5, z - 0.6, 0.42, 0.32, 2.8, 6, C.iron, 0);
          }
          if (working) this.addSmoke(batch, x, y + 5.4, z - 0.6, time, 4, C.smokeDark);
          break;
        case 'steel_mill':
          // Heavy Industrial Sawtooth Roof Steel Mill + Twin Tall Smokestacks
          batch.addBox(x - 0.3, y + 1.7, z, 5.6, 3.2, 4.4, 0, C.iron, 0);
          batch.addPitchedRoof(x - 1.6, y + 3.3, z, 2.6, 1.2, 4.5, 0, C.roofSlate, 0);
          batch.addPitchedRoof(x + 1.0, y + 3.3, z, 2.6, 1.2, 4.5, 0, C.roofSlate, 0);
          batch.addCylinder(x - 2.4, y + 0.4, z - 1.4, 0.72, 0.50, 6.8, 8, C.brick, 0);
          batch.addCylinder(x + 2.0, y + 0.4, z - 1.4, 0.72, 0.50, 6.8, 8, C.iron, 0);
          batch.addBox(x - 0.3, y + 1.0, z + 2.25, 2.4, 1.2, 0.16, 0, C.ember, fireEm);
          if (working) this.addSmoke(batch, x - 2.4, y + 7.3, z - 1.4, time, 4, C.smokeDark);
          break;
        case 'copper_mine':
          batch.addCylinder(x - 1.2, y, z - 0.3, 2.5, 1.3, 2.3, 7, C.stoneDark, 0);
          batch.addBox(x - 0.4, y + 1.1, z + 1.0, 1.1, 0.9, 1.0, 0.4, C.copper, 0.2);
          batch.addBox(x + 2.2, y + 1.4, z, 2.4, 2.4, 2.2, 0, C.iron, 0);
          break;
        case 'copper_smelter':
          batch.addBox(x - 0.2, y + 1.5, z, 4.8, 2.8, 3.8, 0, C.brick, 0);
          batch.addCylinder(x + 1.6, y + 0.4, z - 1.0, 0.65, 0.45, 5.6, 8, C.copper, 0.1);
          batch.addBox(x - 0.2, y + 0.9, z + 1.94, 1.8, 1.1, 0.16, 0, C.ember, fireEm);
          if (working) this.addSmoke(batch, x + 1.6, y + 6.1, z - 1.0, time, 3, C.smoke);
          break;
        case 'machine_shop':
        case 'steam_factory':
          batch.addBox(x, y + 1.7, z, 5.8, 3.2, 4.2, 0, C.brick, 0);
          batch.addPitchedRoof(x, y + 3.3, z, 6.2, 1.3, 4.6, 0, C.iron, 0);
          batch.addCylinder(x - 2.2, y + 0.4, z - 1.3, 0.6, 0.48, 6.2, 8, C.iron, 0);
          // Spinning external flywheel!
          batch.addBox(x + 3.05, y + 1.6, z, 0.35, 2.4, 2.4, working ? time * 3.5 : 0, C.copper, 0.15);
          if (working) this.addSmoke(batch, x - 2.2, y + 6.7, z - 1.3, time, 4, C.white);
          break;
        case 'loco_works':
          batch.addBox(x, y + 2.1, z, 6.8, 4.0, 4.8, 0, C.brick, 0);
          batch.addPitchedRoof(x, y + 4.1, z, 7.2, 1.5, 5.2, 0, C.roofSlate, 0);
          batch.addBox(x, y + 1.4, z + 2.44, 3.2, 2.4, 0.16, 0, C.iron, 0);
          batch.addCylinder(x - 2.6, y + 0.5, z - 1.5, 0.65, 0.5, 6.8, 8, C.iron, 0);
          if (working) this.addSmoke(batch, x - 2.6, y + 7.4, z - 1.5, time, 4, C.white);
          break;

        // ===== ERA 3 OIL, RUBBER, CHIPS, AUTO, NUCLEAR =====
        case 'oil_well':
          batch.addCylinder(x - 1.0, y, z, 1.4, 0.35, 6.8, 4, C.iron, 0);
          // Nodding oil pumpjack arm
          batch.addBox(x + 1.6, y + 1.8, z, 2.6, 0.36, 0.45, Math.sin(time * 3.2) * 0.28, C.ember, 0.2);
          batch.addCylinder(x + 2.4, y, z - 1.4, 1.1, 1.1, 2.4, 10, C.rubber, 0);
          break;
        case 'oil_refinery':
          batch.addCylinder(x - 2.0, y, z - 0.6, 0.95, 0.90, 6.8, 10, C.steel, 0.08);
          batch.addCylinder(x - 0.2, y, z - 0.6, 0.80, 0.76, 5.6, 10, C.steel, 0.08);
          batch.addCylinder(x + 1.8, y, z + 0.6, 1.55, 1.55, 2.6, 12, C.rubber, 0);
          batch.addBox(x - 2.0, y + 7.0, z - 0.6, 0.5, 0.7, 0.5, 0, C.ember, fireEm);
          break;
        case 'silicon_plant':
          batch.addBox(x, y + 1.5, z, 5.4, 2.8, 4.2, 0, C.white, 0);
          batch.addCylinder(x - 1.4, y + 2.9, z, 1.1, 1.1, 2.2, 10, C.cyan, 0.45);
          batch.addCylinder(x + 1.4, y + 2.9, z, 1.1, 1.1, 2.2, 10, C.cyan, 0.45);
          break;
        case 'chip_fab':
          // Cleanroom Semiconductor Fab with glowing cyan rooftop array!
          batch.addBox(x, y + 1.6, z, 6.6, 3.0, 4.8, 0, C.white, 0.05);
          batch.addBox(x, y + 1.6, z + 2.44, 5.6, 1.2, 0.14, 0, C.cyan, 0.78);
          batch.addBox(x, y + 3.25, z, 5.4, 0.35, 3.6, 0, [0.18, 0.28, 0.40], 0);
          batch.addBox(x, y + 3.48, z, 4.6, 0.12, 2.8, 0, C.cyan, 0.88);
          break;
        case 'auto_factory':
          batch.addBox(x, y + 1.7, z, 6.6, 3.2, 4.8, 0, [0.24, 0.32, 0.44], 0);
          batch.addBox(x, y + 1.8, z + 2.44, 5.2, 1.3, 0.14, 0, C.glass, 0.55);
          batch.addBox(x, y + 3.45, z, 6.8, 0.35, 5.0, 0, C.roofBlue, 0.2);
          break;
        case 'uranium_mine':
          batch.addCylinder(x - 1.2, y, z, 2.4, 1.2, 2.2, 7, C.stoneDark, 0);
          batch.addBox(x - 0.2, y + 1.2, z + 0.9, 0.9, 0.8, 0.9, 0.4, C.uranium, 0.85);
          batch.addBox(x + 2.0, y + 1.3, z, 2.4, 2.4, 2.2, 0, C.iron, 0);
          break;
        case 'centrifuge':
          batch.addBox(x, y + 1.2, z, 5.6, 2.2, 4.2, 0, C.steel, 0);
          for (let i = -1; i <= 1; i++) {
            batch.addCylinder(x + i * 1.7, y + 2.3, z, 0.55, 0.55, 2.6, 8, C.uranium, 0.75);
          }
          break;
        case 'nuclear_plant':
          // Iconic Twin Hyperboloid Cooling Towers + Containment Dome!
          batch.addCylinder(x - 1.6, y, z - 0.6, 1.55, 1.05, 5.6, 12, C.white, 0);
          batch.addCylinder(x + 1.8, y, z - 0.6, 1.55, 1.05, 5.6, 12, C.white, 0);
          batch.addCylinder(x + 0.1, y, z + 1.4, 1.6, 1.2, 2.8, 12, C.steel, 0);
          batch.addCylinder(x + 0.1, y + 2.8, z + 1.4, 1.2, 0.2, 1.0, 12, C.uranium, 0.75);
          if (working) {
            this.addSmoke(batch, x - 1.6, y + 5.7, z - 0.6, time, 4, C.white);
            this.addSmoke(batch, x + 1.8, y + 5.7, z - 0.6, time + 0.4, 4, C.white);
          }
          break;

        case 'wheat_field':
          batch.addBox(x, y + 0.08, z, node.padW - 0.8, 0.16, node.padD - 0.8, 0, [0.46, 0.35, 0.20], 0);
          for (let r = -2; r <= 2; r++) batch.addBox(x - 0.8, y + 0.42, z + r * 1.15, 5.4, 0.55, 0.72, 0, [0.90, 0.76, 0.26], 0);
          batch.addBox(x + 2.7, y + 1.0, z - 1.4, 2.1, 1.7, 2.2, 0, C.wood, 0);
          batch.addPitchedRoof(x + 2.7, y + 1.85, z - 1.4, 2.4, 0.95, 2.5, 0, C.roofThatch, 0);
          break;
        case 'flour_mill': {
          batch.addCylinder(x - 0.4, y, z, 1.65, 1.05, 5.0, 8, C.wallCream, 0);
          batch.addCylinder(x - 0.4, y + 5.0, z, 1.25, 0.0, 1.4, 8, C.roofRed, 0);
          const ang = working ? time * 2.1 : 0.4;
          for (let i = 0; i < 4; i++) {
            const a = ang + i * (Math.PI * 0.5);
            batch.addBox(x - 0.4 + Math.cos(a) * 1.6, y + 4.2 + Math.sin(a) * 1.6, z + 1.35, 0.44, 2.2, 0.09, 0, C.white, 0);
          }
          break;
        }
        case 'bakery':
          batch.addBox(x - 0.4, y + 1.25, z - 0.2, 4.4, 2.3, 3.4, 0, C.wallCream, 0);
          batch.addPitchedRoof(x - 0.4, y + 2.4, z - 0.2, 4.8, 1.35, 3.8, 0, C.roofRed, 0);
          batch.addBox(x - 0.4, y + 0.8, z + 1.54, 1.2, 0.95, 0.16, 0, C.ember, fireEm);
          break;
        case 'tailor':
          batch.addBox(x - 0.4, y + 1.3, z - 0.2, 4.2, 2.4, 3.4, 0, C.wallCream, 0);
          batch.addPitchedRoof(x - 0.4, y + 2.5, z - 0.2, 4.6, 1.45, 3.8, 0, C.roofBlue, 0);
          batch.addBox(x - 0.4, y + 1.2, z + 1.54, 1.8, 0.85, 0.16, 0, [0.96, 0.84, 0.42], 0.5);
          break;
        case 'cement_kiln':
          batch.addBox(x, y + 1.2, z, 6.4, 1.8, 2.2, 0, C.stone, 0);
          batch.addCylinder(x - 2.4, y + 1.6, z, 0.7, 0.5, 4.2, 8, C.stoneDark, 0);
          if (working) this.addSmoke(batch, x - 2.4, y + 5.9, z, time, 4, C.smoke);
          break;
        case 'concrete_plant':
          batch.addCylinder(x - 1.6, y, z, 1.2, 1.2, 5.2, 10, C.steel, 0);
          batch.addCylinder(x + 0.6, y, z, 1.2, 1.2, 4.4, 10, C.stone, 0);
          batch.addBox(x + 2.4, y + 1.1, z, 2.2, 2.0, 2.8, 0, C.iron, 0);
          break;
        case 'chemical_plant':
          batch.addCylinder(x - 1.8, y, z - 0.5, 1.1, 1.1, 4.4, 10, [0.85, 0.85, 0.72], 0);
          batch.addCylinder(x + 0.5, y, z - 0.5, 1.1, 1.1, 3.8, 10, [0.88, 0.78, 0.30], 0);
          batch.addBox(x + 2.2, y + 1.2, z + 0.6, 2.4, 2.2, 2.6, 0, C.brick, 0);
          break;
        case 'power_plant':
          batch.addBox(x - 0.5, y + 1.7, z, 5.4, 3.2, 4.4, 0, C.brick, 0);
          batch.addCylinder(x - 2.2, y + 0.4, z - 1.3, 0.8, 0.55, 7.2, 8, C.brick, 0);
          batch.addCylinder(x + 1.4, y + 0.4, z - 1.3, 0.8, 0.55, 7.2, 8, C.iron, 0);
          batch.addBox(x + 2.6, y + 1.6, z + 0.8, 1.6, 2.8, 1.6, 0, [0.98, 0.86, 0.22], 0.85);
          if (working) this.addSmoke(batch, x - 2.2, y + 7.7, z - 1.3, time, 4, C.smokeDark);
          break;
        case 'steel_shipyard':
          batch.addBox(x, y + 0.2, z, 8.2, 0.4, 5.8, 0, C.stoneDark, 0);
          batch.addBox(x + 0.2, y + 1.2, z, 5.8, 1.5, 2.2, 0, C.iron, 0);
          batch.addBox(x - 2.8, y + 2.8, z - 2.2, 0.4, 5.2, 0.4, 0, C.ember, 0.2);
          batch.addBox(x + 2.8, y + 2.8, z - 2.2, 0.4, 5.2, 0.4, 0, C.ember, 0.2);
          batch.addBox(x, y + 5.2, z - 2.2, 6.2, 0.45, 0.45, 0, C.ember, 0.25);
          break;
        case 'bulb_factory':
          // Iconic Lightbulb Factory with glowing warm-gold glass dome on roof!
          batch.addBox(x, y + 1.5, z, 5.8, 2.8, 4.4, 0, C.brick, 0);
          batch.addBox(x, y + 1.5, z + 2.24, 4.4, 1.1, 0.14, 0, [1.0, 0.92, 0.42], 0.92);
          batch.addCylinder(x, y + 2.9, z, 1.1, 1.1, 0.9, 10, C.copper, 0.2);
          batch.addCylinder(x, y + 3.8, z, 1.65, 0.85, 1.8, 12, [1.0, 0.94, 0.46], 0.98);
          break;
        case 'aircraft_hangar':
          // Wide arched aviation assembly hangar with wing doors
          batch.addBox(x, y + 1.9, z, 7.6, 3.6, 5.8, 0, C.steel, 0);
          batch.addPitchedRoof(x, y + 3.7, z, 7.8, 1.4, 6.0, 0, C.roofBlue, 0.12);
          batch.addBox(x, y + 1.4, z + 2.94, 5.8, 2.6, 0.14, 0, [0.16, 0.22, 0.30], 0);
          break;
        case 'rocket_vab':
          // Tall NASA-style Vehicle Assembly Building!
          batch.addBox(x, y + 3.8, z, 6.4, 7.4, 5.6, 0, C.white, 0.04);
          batch.addBox(x, y + 3.8, z + 2.84, 3.2, 6.4, 0.14, 0, [0.18, 0.24, 0.34], 0);
          batch.addBox(x, y + 7.6, z, 6.6, 0.3, 5.8, 0, C.roofBlue, 0.35);
          break;

        // ===== RIGHTMOST OUTPUT YARD (Adapts to Finished Product!) =====
        case 'output_yard': {
          const prodId = node.def.productItem || 'brick';
          const itemDef = NS.Recipes.ITEMS[prodId] || NS.Recipes.ITEMS.brick;
          const count = Math.min(12, 3 + (state ? state.producedCount : 3));

          batch.addBox(x - 1.4, y + 0.18, z, 5.4, 0.36, 6.2, 0, C.stone, 0);
          if (prodId === 'ship') {
            batch.addBox(x - 0.4, y + 0.1, z, 8.2, 0.2, 6.8, 0, [0.14, 0.46, 0.70], 0.15);
            const bob = Math.sin(time * 2.2) * 0.12;
            batch.addBox(x - 0.4, y + 0.95 + bob, z, 5.6, 1.35, 2.4, 0, C.woodDark, 0);
            batch.addCylinder(x - 0.4, y + 1.5 + bob, z, 0.16, 0.12, 5.2, 6, C.wood, 0);
            batch.addBox(x - 0.2, y + 4.3 + bob, z, 0.16, 3.0, 3.6, 0, C.white, 0.15);
          } else if (prodId === 'locomotive') {
            // Finished Steam Locomotive on display rails!
            batch.addBox(x, y + 0.95, z, 6.4, 1.6, 2.2, 0, C.iron, 0);
            batch.addBox(x - 1.8, y + 2.1, z, 2.4, 1.6, 2.3, 0, C.roofRed, 0);
            batch.addCylinder(x + 2.2, y + 1.7, z, 0.42, 0.52, 1.8, 8, C.iron, 0);
            this.addSmoke(batch, x + 2.2, y + 3.6, z, time, 3, C.white);
          } else if (prodId === 'lightbulb') {
            // Glowing 3D Lightbulb Showcase Array!
            for (let i = -1; i <= 1; i++) {
              const bx = x - 2.0 + (i + 1) * 2.0;
              batch.addCylinder(bx, y + 0.4, z, 0.65, 0.65, 0.85, 10, C.copper, 0.2);
              batch.addCylinder(bx, y + 1.25, z, 1.05, 0.55, 1.55, 12, [1.0, 0.95, 0.44], 0.98);
            }
          } else if (prodId === 'steel_ship') {
            batch.addBox(x - 0.3, y + 0.1, z, 8.6, 0.2, 6.8, 0, [0.14, 0.46, 0.70], 0.15);
            const bob = Math.sin(time * 2.0) * 0.1;
            batch.addBox(x - 0.3, y + 1.0 + bob, z, 6.4, 1.5, 2.5, 0, C.iron, 0);
            batch.addBox(x - 0.3, y + 2.0 + bob, z, 3.2, 1.0, 2.0, 0, C.white, 0);
            batch.addCylinder(x - 0.8, y + 2.4 + bob, z, 0.38, 0.35, 1.9, 8, C.roofRed, 0);
            batch.addCylinder(x + 0.5, y + 2.4 + bob, z, 0.38, 0.35, 1.9, 8, C.roofRed, 0);
            this.addSmoke(batch, x - 0.8, y + 4.4 + bob, z, time, 3, C.smokeDark);
          } else if (prodId === 'diesel_train') {
            batch.addBox(x, y + 1.0, z, 6.8, 1.7, 2.2, 0, [0.16, 0.52, 0.84], 0.15);
            batch.addBox(x, y + 1.4, z + 1.14, 5.6, 0.55, 0.12, 0, C.cyan, 0.75);
          } else if (prodId === 'solar_panel') {
            for (let i = -1; i <= 1; i++) {
              batch.addBox(x - 2.0 + (i + 1) * 2.1, y + 1.2, z, 1.8, 0.18, 4.8, 0, [0.14, 0.42, 0.92], 0.65);
            }
          } else if (prodId === 'airplane') {
            // Sleek 3D Modern Airplane on Tarmac!
            batch.addBox(x, y + 1.25, z, 6.8, 1.15, 1.25, 0, C.white, 0.1);
            batch.addBox(x + 0.2, y + 1.15, z, 1.7, 0.22, 7.2, 0, C.steel, 0.1); // swept main wings
            batch.addBox(x - 2.8, y + 1.85, z, 1.2, 1.4, 0.22, 0, C.roofBlue, 0.2); // tail fin
            batch.addBox(x - 2.8, y + 1.35, z, 0.9, 0.18, 2.8, 0, C.steel, 0.1); // tailplane
            batch.addBox(x + 2.5, y + 1.55, z, 1.1, 0.45, 0.95, 0, C.cyan, 0.75); // cockpit glass
          } else if (prodId === 'rocket') {
            // Tall Standing 3D Launch Rocket + Red Umbilical Launch Tower!
            batch.addBox(x - 2.2, y + 4.4, z, 1.1, 8.6, 1.1, 0, C.roofRed, 0.25); // launch gantry tower
            batch.addBox(x - 1.1, y + 6.6, z, 1.6, 0.28, 0.35, 0, C.roofRed, 0.25); // umbilical arm
            batch.addCylinder(x + 0.3, y + 0.5, z, 1.1, 1.0, 6.2, 12, C.white, 0.12); // main stage
            batch.addCylinder(x + 0.3, y + 6.7, z, 1.0, 0.0, 2.2, 12, C.roofRed, 0.2); // nosecone
            batch.addCylinder(x - 0.8, y + 0.4, z + 0.9, 0.42, 0.38, 3.8, 8, C.white, 0.1); // side booster 1
            batch.addCylinder(x + 1.4, y + 0.4, z - 0.9, 0.42, 0.38, 3.8, 8, C.white, 0.1); // side booster 2
            batch.addBox(x + 0.3, y + 0.35, z, 1.8, 0.5, 1.8, 0, C.ember, 0.95); // ignition glow
            this.addSmoke(batch, x + 0.3, y + 0.7, z, time, 4, C.white);
          } else if (prodId === 'car') {
            // 3 Finished Modern Cars parked neatly!
            for (let i = -1; i <= 1; i++) {
              const cz = z + i * 2.2;
              batch.addBox(x, y + 0.75, cz, 3.4, 0.8, 1.5, 0, i === 0 ? C.roofBlue : (i < 0 ? C.roofRed : C.white), 0.1);
              batch.addBox(x - 0.2, y + 1.35, cz, 1.8, 0.65, 1.35, 0, C.glass, 0.35);
            }
          } else {
            for (let i = 0; i < count; i++) {
              const col = i % 3, row = Math.floor(i / 3) % 2, layer = Math.floor(i / 6);
              batch.addBox(x - 2.6 + col * 1.25, y + 0.72 + layer * 0.85, z - 1.3 + row * 2.4, 0.95, 0.72, 1.45, 0, itemDef.color, (prodId === 'chip' || prodId === 'fuel_rod' || prodId === 'gold_bar' || prodId === 'glass') ? 0.5 : 0.08);
            }
          }
          break;
        }
      }
    },

    addPorter(batch, x, y, z, angle, phase, itemCol) {
      const swing = Math.sin(phase) * 0.24;
      batch.addBox(x - 0.14, y + 0.30, z + swing * 0.35, 0.19, 0.58, 0.19, angle, [0.22, 0.22, 0.25], 0);
      batch.addBox(x + 0.14, y + 0.30, z - swing * 0.35, 0.19, 0.58, 0.19, angle, [0.22, 0.22, 0.25], 0);
      batch.addBox(x, y + 0.90, z, 0.52, 0.66, 0.32, angle, [0.24, 0.52, 0.78], 0.1);
      batch.addBox(x, y + 1.46, z, 0.42, 0.42, 0.42, angle, [0.94, 0.78, 0.64], 0);
      batch.addBox(x + Math.sin(angle) * 0.46, y + 1.06, z + Math.cos(angle) * 0.46, 0.58, 0.50, 0.58, angle, itemCol, 0.18);
    },

    addWheelbarrow(batch, x, y, z, angle, phase, itemCol) {
      const fx = Math.sin(angle), fz = Math.cos(angle);
      this.addPorter(batch, x - fx * 0.75, y, z - fz * 0.75, angle, phase, itemCol);
      batch.addBox(x + fx * 0.35, y + 0.48, z + fz * 0.35, 0.85, 0.45, 1.15, angle, C.wood, 0);
      batch.addBox(x + fx * 0.35, y + 0.82, z + fz * 0.35, 0.72, 0.46, 0.85, angle, itemCol, 0.22);
    },

    addOxCart(batch, x, y, z, angle, itemCol) {
      const fx = Math.sin(angle), fz = Math.cos(angle);
      batch.addBox(x, y + 0.58, z, 1.25, 0.56, 2.0, angle, C.wood, 0);
      batch.addBox(x, y + 1.08, z, 1.02, 0.62, 1.45, angle, itemCol, 0.22);
      batch.addBox(x + fx * 1.55, y + 0.58, z + fz * 1.55, 0.72, 0.68, 1.15, angle, [0.46, 0.34, 0.24], 0);
    },

    // Era 2: Narrow-Gauge Steam Rail Cart
    addSteamRailCart(batch, x, y, z, angle, itemCol) {
      const fx = Math.sin(angle), fz = Math.cos(angle);
      batch.addBox(x, y + 0.62, z, 1.45, 0.78, 2.5, angle, C.iron, 0);
      batch.addBox(x, y + 1.18, z, 1.18, 0.65, 1.65, angle, itemCol, 0.24);
      batch.addCylinder(x + fx * 0.95, y + 1.0, z + fz * 0.95, 0.24, 0.28, 1.05, 6, C.copper, 0.1);
    },

    // Era 2: Heavy Steam Road Hauler
    addSteamTruck(batch, x, y, z, angle, itemCol) {
      const fx = Math.sin(angle), fz = Math.cos(angle);
      batch.addBox(x, y + 0.68, z, 1.50, 0.86, 2.6, angle, [0.36, 0.38, 0.44], 0);
      batch.addBox(x, y + 1.28, z, 1.22, 0.65, 1.55, angle, itemCol, 0.22);
      batch.addBox(x + fx * 0.95, y + 1.25, z + fz * 0.95, 1.2, 0.9, 0.9, angle, C.roofRed, 0);
    }
  };

  NS.MeshLibrary = MeshLibrary;
})(window);
