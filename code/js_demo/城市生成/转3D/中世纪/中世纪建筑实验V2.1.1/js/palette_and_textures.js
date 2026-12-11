// palette_and_textures.js (V1.1)
// Stylized warm matte medieval diorama palette & procedural canvas textures + bump maps
// Calibrated for THREE.sRGBEncoding + ACESFilmicToneMapping (aligned with Gemini03 & Build v7.1)

window.MedievalAssets = window.MedievalAssets || {};
window.ConceptAssets = window.MedievalAssets; // Backward compatibility alias

(function () {
  const PALETTE = {
    roofOrange: 0xde6934,
    roofOrangeBright: 0xe87d43,
    roofOrangeDeep: 0xc25122,
    roofTerracotta: 0xb85232,
    roofThatch: 0xcfa95a,
    roofSlate: 0x526373,
    timberDark: 0x2a1a10,
    timberMid: 0x5c412c,
    palisadeWood: 0x674e38,
    plasterCream: 0xefe8d8,
    plasterWarm: 0xe5dcc8,
    castleStone: 0xdcd7cb,
    castleStoneMid: 0xc7c2b6,
    towerStone: 0xc6b392,
    foundationStone: 0xb2afa5,
    ironDark: 0x26292e,
    windowGlow: 0xffcb62,
    lanternGlow: 0xffc14d,
    flameOrange: 0xff7b22,
    grassBright: 0x7ac348,
    grassMid: 0x5aa034,
    treeDeep: 0x2f683a,
    treeMid: 0x57a33d,
    treeAutumn: 0xd19438,
    rockGrey: 0x858b90,
    wheatGold: 0xd9bc4b,
    flagRed: 0xc93b2b,
    awningCream: 0xf4ebd6,
    selectionCyan: 0x45c4f0,
  };

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function configureTex(canvas, repeatX, repeatY, isColor) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (repeatX && repeatY) tex.repeat.set(repeatX, repeatY);
    if (isColor !== false && THREE.sRGBEncoding) {
      tex.encoding = THREE.sRGBEncoding;
    }
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 1. Scalloped terracotta orange roof tiles + matching bump map
  function createTerracottaRoofTextures(baseRGB, seed) {
    const c = makeCanvas(512, 512);
    const ctx = c.getContext('2d');
    const b = makeCanvas(512, 512);
    const bctx = b.getContext('2d');
    const rand = mulberry32(seed || 101);
    const rgb = baseRGB || [224, 108, 52];

    ctx.fillStyle = `rgb(${Math.max(0, rgb[0] - 28)},${Math.max(0, rgb[1] - 24)},${Math.max(0, rgb[2] - 16)})`;
    ctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#303030';
    bctx.fillRect(0, 0, 512, 512);

    const rows = 10;
    const cols = 10;
    const rowH = 512 / rows;
    const colW = 512 / cols;

    for (let r = 0; r < rows + 1; r++) {
      const y = r * rowH;
      const offsetX = (r % 2) * (colW * 0.5);
      for (let col = -1; col <= cols + 1; col++) {
        const x = col * colW + offsetX;
        const v = (rand() - 0.5) * 24;
        const rr = Math.min(255, Math.max(0, Math.round(rgb[0] + v)));
        const gg = Math.min(255, Math.max(0, Math.round(rgb[1] + v * 0.65)));
        const bb = Math.min(255, Math.max(0, Math.round(rgb[2] + v * 0.4)));

        // Shadow under tile
        ctx.fillStyle = 'rgba(60, 20, 8, 0.36)';
        ctx.beginPath();
        ctx.moveTo(x + 2, y + 4);
        ctx.lineTo(x + colW - 2, y + 4);
        ctx.lineTo(x + colW - 2, y + rowH * 0.85);
        ctx.quadraticCurveTo(x + colW * 0.5, y + rowH * 1.18, x + 2, y + rowH * 0.85);
        ctx.closePath();
        ctx.fill();

        // Scalloped tile body
        const grad = ctx.createLinearGradient(x, y, x, y + rowH);
        grad.addColorStop(0, `rgb(${Math.min(255, rr + 14)}, ${Math.min(255, gg + 12)}, ${Math.min(255, bb + 8)})`);
        grad.addColorStop(0.7, `rgb(${rr}, ${gg}, ${bb})`);
        grad.addColorStop(1, `rgb(${Math.max(0, rr - 26)}, ${Math.max(0, gg - 22)}, ${Math.max(0, bb - 14)})`);

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(x + 1, y);
        ctx.lineTo(x + colW - 1, y);
        ctx.lineTo(x + colW - 1, y + rowH * 0.78);
        ctx.quadraticCurveTo(x + colW * 0.5, y + rowH * 1.1, x + 1, y + rowH * 0.78);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 208, 152, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Bump map tile elevation gradient
        const bgrad = bctx.createLinearGradient(x, y, x, y + rowH);
        bgrad.addColorStop(0, '#9a9a9a');
        bgrad.addColorStop(0.8, '#e8e8e8');
        bgrad.addColorStop(1, '#ffffff');
        bctx.fillStyle = bgrad;
        bctx.beginPath();
        bctx.moveTo(x + 2, y + 1);
        bctx.lineTo(x + colW - 2, y + 1);
        bctx.lineTo(x + colW - 2, y + rowH * 0.76);
        bctx.quadraticCurveTo(x + colW * 0.5, y + rowH * 1.06, x + 2, y + rowH * 0.76);
        bctx.closePath();
        bctx.fill();
      }
    }
    return {
      map: configureTex(c, 2, 2, true),
      bumpMap: configureTex(b, 2, 2, false),
    };
  }

  // 2. Coursed ashlar stone texture + matching bump map
  function createStoneTextures(baseRGB, mortarColor, seed, rows, cols) {
    const c = makeCanvas(512, 512);
    const ctx = c.getContext('2d');
    const b = makeCanvas(512, 512);
    const bctx = b.getContext('2d');
    const rand = mulberry32(seed);

    ctx.fillStyle = mortarColor;
    ctx.fillRect(0, 0, 512, 512);
    bctx.fillStyle = '#222222';
    bctx.fillRect(0, 0, 512, 512);

    const rowH = 512 / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      let x = -((r % 2) * (512 / cols) * 0.5);
      while (x < 512) {
        const w = (512 / cols) * (0.78 + rand() * 0.45);
        const shift = (rand() - 0.5) * 28;
        const warm = (rand() - 0.5) * 14;
        const rr = Math.min(255, Math.max(0, Math.round(baseRGB[0] + shift + warm)));
        const gg = Math.min(255, Math.max(0, Math.round(baseRGB[1] + shift + warm * 0.5)));
        const bb = Math.min(255, Math.max(0, Math.round(baseRGB[2] + shift - warm * 0.4)));

        const pad = 2.5;
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        ctx.fillRect(x + pad, y + pad, w - pad * 2, rowH - pad * 2);

        ctx.fillStyle = 'rgba(255,255,245,0.16)';
        ctx.fillRect(x + pad, y + pad, w - pad * 2, 3);
        ctx.fillStyle = 'rgba(30,28,24,0.16)';
        ctx.fillRect(x + pad, y + rowH - pad - 3, w - pad * 2, 3);

        const bl = Math.round(180 + (rand() - 0.5) * 45);
        bctx.fillStyle = `rgb(${bl},${bl},${bl})`;
        bctx.fillRect(x + pad + 1, y + pad + 1, Math.max(2, w - pad * 2 - 2), Math.max(2, rowH - pad * 2 - 2));

        x += w;
      }
    }
    return {
      map: configureTex(c, 1, 1, true),
      bumpMap: configureTex(b, 1, 1, false),
    };
  }

  // 3. Thatch straw texture for rural cottages
  function createThatchTexture() {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    const rand = mulberry32(414);
    ctx.fillStyle = '#c8a354';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const len = 14 + rand() * 26;
      const shade = Math.round(165 + rand() * 60);
      ctx.strokeStyle = `rgba(${shade}, ${Math.round(shade * 0.78)}, ${Math.round(shade * 0.36)}, 0.55)`;
      ctx.lineWidth = 1.5 + rand() * 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 4, y + len);
      ctx.stroke();
    }
    return configureTex(c, 2, 2, true);
  }

  // 4. Cream plaster wall texture with painterly warmth
  function createPlasterTexture() {
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    const rand = mulberry32(303);
    ctx.fillStyle = '#efe8d8';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 600; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const rad = 4 + rand() * 14;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,252,242,0.12)' : 'rgba(185,172,148,0.09)';
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    return configureTex(c, 1, 1, true);
  }

  // 5. Glowing paned medieval window texture
  function createWindowTexture() {
    const c = makeCanvas(128, 128);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#2d1e14';
    ctx.fillRect(0, 0, 128, 128);
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    grad.addColorStop(0, '#fff2b2');
    grad.addColorStop(0.55, '#ffcc58');
    grad.addColorStop(1, '#d9872b');
    ctx.fillStyle = grad;
    ctx.fillRect(10, 10, 108, 108);
    ctx.fillStyle = '#2e1f15';
    ctx.fillRect(59, 8, 10, 112);
    ctx.fillRect(8, 59, 112, 10);
    return configureTex(c, 1, 1, true);
  }

  // 6. Striped medieval market awning texture
  function createAwningTexture(stripeHex) {
    const c = makeCanvas(128, 128);
    const ctx = c.getContext('2d');
    const stripes = 6;
    const sw = 128 / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? (stripeHex || '#d15a2d') : '#f3ead6';
      ctx.fillRect(i * sw, 0, sw + 1, 128);
    }
    return configureTex(c, 1, 1, true);
  }

  // 7. High-resolution painted diorama ground texture
  function createDioramaGroundTexture() {
    const S = 1024;
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    const rand = mulberry32(777);

    const bg = ctx.createLinearGradient(0, 0, S, S);
    bg.addColorStop(0, '#88c55a');
    bg.addColorStop(0.45, '#78be47');
    bg.addColorStop(1, '#5ca334');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, S, S);

    for (let i = 0; i < 420; i++) {
      const x = rand() * S;
      const y = rand() * S;
      const r = 18 + rand() * 55;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(154, 214, 92, 0.14)' : 'rgba(62, 134, 42, 0.12)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const toPx = (wx, wz) => [((wx + 60) / 120) * S, ((wz + 60) / 120) * S];

    // Distant river strip at top-left
    ctx.save();
    ctx.strokeStyle = '#5e96a3';
    ctx.lineWidth = 34;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(...toPx(-62, -50));
    ctx.quadraticCurveTo(...toPx(-32, -52), ...toPx(-8, -62));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(130, 186, 198, 0.6)';
    ctx.lineWidth = 18;
    ctx.stroke();
    ctx.restore();

    function paintDirtStroke(pts, width, color) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      pts.forEach((p, i) => {
        const [px, py] = toPx(p[0], p[1]);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    }

    const mainStreet = [[-10, 8], [2, 2], [11, -7], [18, -16], [22, -24]];
    const eastLoop = [[2, 2], [14, 10], [22, 4], [24, -8], [18, -16]];
    const southGatePath = [[-10, 8], [-12, 22], [-12, 34]];

    paintDirtStroke(mainStreet, 92, 'rgba(182, 178, 126, 0.55)');
    paintDirtStroke(mainStreet, 64, 'rgba(204, 194, 152, 0.85)');
    paintDirtStroke(eastLoop, 76, 'rgba(182, 178, 126, 0.5)');
    paintDirtStroke(eastLoop, 52, 'rgba(202, 192, 150, 0.82)');
    paintDirtStroke(southGatePath, 62, 'rgba(196, 186, 146, 0.78)');

    const [cpx, cpy] = toPx(-14, 6);
    const castleDirt = ctx.createRadialGradient(cpx, cpy, 30, cpx, cpy, 210);
    castleDirt.addColorStop(0, 'rgba(202, 195, 168, 0.92)');
    castleDirt.addColorStop(0.7, 'rgba(188, 182, 146, 0.65)');
    castleDirt.addColorStop(1, 'rgba(188, 182, 146, 0)');
    ctx.fillStyle = castleDirt;
    ctx.beginPath();
    ctx.arc(cpx, cpy, 210, 0, Math.PI * 2);
    ctx.fill();

    const [plx, ply] = toPx(-2, 7);
    for (let i = 0; i < 420; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * 110;
      const sx = plx + Math.cos(ang) * dist * 1.15;
      const sy = ply + Math.sin(ang) * dist * 0.95;
      const rw = 5 + rand() * 7;
      const rh = 4 + rand() * 5;
      const lum = 186 + Math.floor(rand() * 34);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(rand() * Math.PI);
      ctx.fillStyle = 'rgba(92, 92, 86, 0.55)';
      ctx.beginPath();
      ctx.ellipse(1, 1.5, rw * 0.62, rh * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgb(${lum}, ${lum - 3}, ${lum - 10})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, rw * 0.58, rh * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const [wfx, wfy] = toPx(24, -36);
    ctx.fillStyle = '#5c4b2d';
    ctx.fillRect(wfx, wfy, 195, 118);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    return tex;
  }


  // 7. Pale limestone plaza grid paving texture (V1.3 walled town plazas)
  function createPlazaPavingTexture() {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const rand = mulberry32(411);

    ctx.fillStyle = '#ddd6c8';
    ctx.fillRect(0, 0, size, size);

    const grid = 8;
    const cell = size / grid;
    for (let gy = 0; gy < grid; gy++) {
      for (let gx = 0; gx < grid; gx++) {
        const shade = Math.floor((rand() - 0.5) * 18);
        const r = Math.max(0, Math.min(255, 224 + shade));
        const g = Math.max(0, Math.min(255, 217 + shade));
        const b = Math.max(0, Math.min(255, 203 + shade));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(gx * cell + 2, gy * cell + 2, cell - 4, cell - 4);
      }
    }
    // Subtle stone grout lines
    ctx.strokeStyle = 'rgba(130, 122, 108, 0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= grid; i++) {
      const p = i * cell;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
    }
    // Fine mineral speckles
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(95,88,76,0.10)';
      ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 2 + rand() * 3);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    return tex;
  }

  function createMaterials() {
    const roofOrangeSet = createTerracottaRoofTextures([226, 108, 52], 101);
    const roofDeepSet = createTerracottaRoofTextures([194, 82, 46], 107);
    const roofSlateSet = createTerracottaRoofTextures([88, 96, 110], 119);
    const plazaPavingTex = createPlazaPavingTexture();
    const castleStoneSet = createStoneTextures([220, 215, 204], '#8f8b80', 201, 10, 6);
    const towerStoneSet = createStoneTextures([198, 178, 144], '#7c6b52', 202, 12, 6);
    const foundationSet = createStoneTextures([178, 175, 165], '#6f6d65', 203, 5, 5);
    const plasterTex = createPlasterTexture();
    const thatchTex = createThatchTexture();
    const windowTex = createWindowTexture();
    const awningRedTex = createAwningTexture('#cc4e28');
    const awningBlueTex = createAwningTexture('#3e78a8');
    const groundTex = createDioramaGroundTexture();

    return {
      roofOrange: new THREE.MeshStandardMaterial({
        map: roofOrangeSet.map,
        bumpMap: roofOrangeSet.bumpMap,
        bumpScale: 0.08,
        color: 0xffffff,
        roughness: 0.76,
        metalness: 0.03,
      }),
      roofTerracotta: new THREE.MeshStandardMaterial({
        map: roofDeepSet.map,
        bumpMap: roofDeepSet.bumpMap,
        bumpScale: 0.08,
        color: 0xffffff,
        roughness: 0.78,
        metalness: 0.03,
      }),
      roofSlate: new THREE.MeshStandardMaterial({
        map: roofSlateSet.map,
        bumpMap: roofSlateSet.bumpMap,
        bumpScale: 0.07,
        color: 0xffffff,
        roughness: 0.80,
        metalness: 0.05,
      }),
      bannerBlue: new THREE.MeshStandardMaterial({
        color: 0x2b59a8,
        roughness: 0.82,
        metalness: 0.02,
        side: THREE.DoubleSide,
      }),
      plazaPaving: new THREE.MeshStandardMaterial({
        map: plazaPavingTex,
        color: 0xffffff,
        roughness: 0.90,
        metalness: 0.02,
      }),
      plazaTrim: new THREE.MeshStandardMaterial({
        color: 0xc2bbb0,
        roughness: 0.88,
        metalness: 0.02,
      }),
      fountainWaterDeep: new THREE.MeshStandardMaterial({
        color: 0x1a485e,
        roughness: 0.22,
        metalness: 0.14,
      }),
      roofThatch: new THREE.MeshStandardMaterial({
        map: thatchTex,
        color: 0xffffff,
        roughness: 0.94,
        metalness: 0.0,
      }),
      castleStone: new THREE.MeshStandardMaterial({
        map: castleStoneSet.map,
        bumpMap: castleStoneSet.bumpMap,
        bumpScale: 0.06,
        color: 0xf4f0e8,
        roughness: 0.88,
        metalness: 0.02,
      }),
      castleStoneTrim: new THREE.MeshStandardMaterial({
        color: 0xd4cfc2,
        roughness: 0.84,
        metalness: 0.02,
      }),
      towerStone: new THREE.MeshStandardMaterial({
        map: towerStoneSet.map,
        bumpMap: towerStoneSet.bumpMap,
        bumpScale: 0.07,
        color: 0xf2e6cc,
        roughness: 0.86,
        metalness: 0.02,
      }),
      foundationStone: new THREE.MeshStandardMaterial({
        map: foundationSet.map,
        bumpMap: foundationSet.bumpMap,
        bumpScale: 0.06,
        color: 0xeeece6,
        roughness: 0.9,
        metalness: 0.02,
      }),
      plaster: new THREE.MeshStandardMaterial({
        map: plasterTex,
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.0,
      }),
      plasterWarm: new THREE.MeshStandardMaterial({
        map: plasterTex,
        color: 0xf6ebd4,
        roughness: 0.88,
        metalness: 0.0,
      }),
      timberDark: new THREE.MeshStandardMaterial({
        color: PALETTE.timberDark,
        roughness: 0.86,
        metalness: 0.02,
      }),
      timberMid: new THREE.MeshStandardMaterial({
        color: PALETTE.timberMid,
        roughness: 0.86,
        metalness: 0.02,
      }),
      palisadeWood: new THREE.MeshStandardMaterial({
        color: PALETTE.palisadeWood,
        roughness: 0.9,
        metalness: 0.02,
      }),
      ironDark: new THREE.MeshStandardMaterial({
        color: PALETTE.ironDark,
        roughness: 0.52,
        metalness: 0.48,
      }),
      windowGlow: new THREE.MeshStandardMaterial({
        map: windowTex,
        emissive: new THREE.Color(0xffb43b),
        emissiveIntensity: 0.68,
        roughness: 0.35,
      }),
      lanternGlow: new THREE.MeshStandardMaterial({
        color: 0xffe494,
        emissive: new THREE.Color(0xffb733),
        emissiveIntensity: 1.4,
        roughness: 0.25,
      }),
      flame: new THREE.MeshBasicMaterial({
        color: 0xff8822,
      }),
      ground: new THREE.MeshStandardMaterial({
        map: groundTex,
        roughness: 0.95,
        metalness: 0.0,
      }),
      rock: new THREE.MeshStandardMaterial({
        color: PALETTE.rockGrey,
        roughness: 0.9,
        metalness: 0.02,
        flatShading: true,
      }),
      flagRed: new THREE.MeshStandardMaterial({
        color: PALETTE.flagRed,
        roughness: 0.7,
        side: THREE.DoubleSide,
      }),
      awningRed: new THREE.MeshStandardMaterial({
        map: awningRedTex,
        roughness: 0.82,
        side: THREE.DoubleSide,
      }),
      awningBlue: new THREE.MeshStandardMaterial({
        map: awningBlueTex,
        roughness: 0.82,
        side: THREE.DoubleSide,
      }),
      water: new THREE.MeshStandardMaterial({
        color: 0x56a3b8,
        roughness: 0.22,
        metalness: 0.1,
      }),
      flowerBoxGreen: new THREE.MeshStandardMaterial({
        color: 0x4f9136,
        roughness: 0.86,
        flatShading: true,
      }),
      flowerAccent: new THREE.MeshStandardMaterial({
        color: 0xe86c52,
        roughness: 0.78,
        flatShading: true,
      }),
    };
  }

  // Standard shadow & metadata helper for all asset builders
  function finalizeAsset(group, meta) {
    group.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    group.userData = Object.assign(group.userData || {}, meta || {});
    return group;
  }

  // Measure real world-space triangles, meshes & bounding box
  function inspectAssetStats(root) {
    let triangles = 0;
    let meshes = 0;
    const matSet = new Set();
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    box.getSize(size);

    root.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      meshes++;
      const count = obj.isInstancedMesh ? obj.count : 1;
      const g = obj.geometry;
      const tri = g.index ? g.index.count / 3 : (g.attributes.position ? g.attributes.position.count / 3 : 0);
      triangles += Math.round(tri * count);
      if (Array.isArray(obj.material)) obj.material.forEach((m) => matSet.add(m));
      else if (obj.material) matSet.add(obj.material);
    });

    return {
      triangles,
      meshes,
      materials: matSet.size,
      width: Number(size.x.toFixed(2)),
      height: Number(size.y.toFixed(2)),
      depth: Number(size.z.toFixed(2)),
      minY: Number(box.min.y.toFixed(2)),
      maxY: Number(box.max.y.toFixed(2)),
    };
  }

  window.MedievalAssets.PALETTE = PALETTE;
  window.MedievalAssets.createMaterials = createMaterials;
  window.MedievalAssets.mulberry32 = mulberry32;
  window.MedievalAssets.finalizeAsset = finalizeAsset;
  window.MedievalAssets.inspectAssetStats = inspectAssetStats;
})();
