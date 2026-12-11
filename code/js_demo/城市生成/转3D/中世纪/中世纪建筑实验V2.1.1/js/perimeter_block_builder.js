// ============================================================================
// js/perimeter_block_builder.js (V1.6)
// Procedural European Non-Rectangular Perimeter-Block & Wedge Building Engine
// Inspired by Brussels & Cities: Skylines European Old-Town Urban Fabric:
//  1. extractPlanarBlocks(nodes, edges)
//     - Half-edge planar graph face traversal extracting every irregular polygon
//       city block (triangles, quads, pentagons, hexagons) directly from ANY
//       non-orthogonal winding street network.
//  2. insetPolygonWithEdgeWidths(pts, widths, margin)
//     - Exact road-width-aware miter insetting (with acute-angle bevel clamp) so
//       every perimeter block hugs every street and sharp corner with 0.0m gap.
//  3. buildTrapezoidTownhouse(bm, pOut0, pOut1, pIn1, pIn0, height, rand, lod)
//     - True non-rectangular trapezoid/mitered-corner building with:
//       * Proper UV-mapped non-rectangular walls (zero texture stretch)
//       * Continuous mitered pitched roof that locks seamlessly around corners
//       * Full V1.5.2 3D architectural detail (framed windows, mullions, shutters,
//         Juliette balconies, flower boxes, shopfronts, awnings, pitched dormers,
//         brick chimneys) with 3-tier LOD ('high' / 'medium' / 'low')!
//  4. buildPerimeterBlock(bm, outerPts, opts)
//     - Large blocks -> wall-to-wall perimeter ring + lush enclosed green courtyard
//       with inner trees & stone paths.
//     - Narrow/acute wedge blocks -> solid Brussels-style flatiron/wedge building!
// ============================================================================

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  // Signed area in XZ plane: > 0 means CCW in (x, z) where inward normal of (A->B) is (-dz, dx)
  function signedAreaXZ(pts) {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      a += p.x * q.z - q.x * p.z;
    }
    return a * 0.5;
  }

  function centroidXZ(pts) {
    let cx = 0, cz = 0;
    for (let i = 0; i < pts.length; i++) {
      cx += pts[i].x;
      cz += pts[i].z;
    }
    return { x: cx / pts.length, z: cz / pts.length };
  }

  function pointInPolyXZ(px, pz, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x, zi = pts[i].z;
      const xj = pts[j].x, zj = pts[j].z;
      if (((zi > pz) !== (zj > pz)) && (px < (xj - xi) * (pz - zi) / (zj - zi + 1e-12) + xi)) {
        inside = !inside;
      }
    }
    return inside;
  }

  // --------------------------------------------------------------------------
  // 1. Half-Edge Planar Graph Face Extractor
  // --------------------------------------------------------------------------
  function extractPlanarBlocks(nodes, edges) {
    const nodeMap = {};
    nodes.forEach((n) => { nodeMap[n.id] = n; });

    // Prune degree-1 rural/dead-end edges iteratively so only closed block cycles remain
    let activeEdges = edges.filter((e) => !e.rural && nodeMap[e.a] && nodeMap[e.b]);
    let changed = true;
    while (changed) {
      changed = false;
      const deg = {};
      activeEdges.forEach((e) => {
        deg[e.a] = (deg[e.a] || 0) + 1;
        deg[e.b] = (deg[e.b] || 0) + 1;
      });
      const next = activeEdges.filter((e) => deg[e.a] >= 2 && deg[e.b] >= 2);
      if (next.length !== activeEdges.length) {
        activeEdges = next;
        changed = true;
      }
    }

    // Build directed half-edges
    const adj = {};
    const halfEdges = [];
    function addHE(u, v, w) {
      const nu = nodeMap[u], nv = nodeMap[v];
      const ang = Math.atan2(nv.z - nu.z, nv.x - nu.x);
      const he = { id: halfEdges.length, u, v, width: w, ang, visited: false };
      halfEdges.push(he);
      if (!adj[u]) adj[u] = [];
      adj[u].push(he);
    }
    activeEdges.forEach((e) => {
      addHE(e.a, e.b, e.width || 5.2);
      addHE(e.b, e.a, e.width || 5.2);
    });

    Object.keys(adj).forEach((k) => {
      adj[k].sort((a, b) => a.ang - b.ang);
    });

    // Traverse minimal faces: from u->v, find reverse v->u in adj[v] and pick next CW (-1)
    const faces = [];
    for (let i = 0; i < halfEdges.length; i++) {
      const start = halfEdges[i];
      if (start.visited) continue;
      const cycle = [];
      let cur = start;
      let guard = 0;
      while (cur && !cur.visited && guard < 40) {
        cur.visited = true;
        cycle.push(cur);
        const list = adj[cur.v];
        if (!list || list.length === 0) break;
        const revIdx = list.findIndex((h) => h.v === cur.u);
        if (revIdx === -1) break;
        // Turn sharpest-left in (x, z) -> yields CCW bounded interior faces (signedAreaXZ > 0)
        cur = list[(revIdx - 1 + list.length) % list.length];
        guard++;
        if (cur === start) break;
      }
      if (cur === start && cycle.length >= 3) {
        const pts = cycle.map((h) => ({ x: nodeMap[h.u].x, z: nodeMap[h.u].z, id: h.u }));
        const widths = cycle.map((h) => h.width);
        const area = signedAreaXZ(pts);
        // Bounded interior faces have positive signed area; unbounded outer face has large negative area!
        if (area > 40 && area < 3500) {
          faces.push({
            pts,
            widths,
            area,
            centroid: centroidXZ(pts),
            nodeIds: pts.map((p) => p.id),
          });
        }
      }
    }
    return faces;
  }

  // --------------------------------------------------------------------------
  // 2. Road-Width-Aware Polygon Miter Insetting
  // --------------------------------------------------------------------------
  function insetPolygonWithEdgeWidths(pts, widths, extraMargin) {
    const n = pts.length;
    if (n < 3) return null;

    // Ensure CCW orientation (signedAreaXZ > 0) so inward normal of (A->B) is (-dz, dx)
    let P = pts.slice();
    let W = widths.slice();
    if (signedAreaXZ(P) < 0) {
      P.reverse();
      W.reverse();
      // Shift W by 1 because reversing edges shifts edge index mapping
      const last = W.pop();
      W.unshift(last);
    }

    // Build inward-offset lines for each edge i: p_i + d_i * n_i + t * dir_i
    const lines = [];
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n];
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) return null;
      const ux = dx / len, uz = dz / len;
      const nx = -uz, nz = ux; // inward normal for CCW in (x, z)
      const d = (W[i] || 0) * 0.5 + extraMargin;
      lines.push({
        px: a.x + nx * d,
        pz: a.z + nz * d,
        ux, uz, nx, nz, d,
        origA: a,
      });
    }

    const out = [];
    for (let i = 0; i < n; i++) {
      const l1 = lines[(i - 1 + n) % n];
      const l2 = lines[i];
      const det = l1.ux * l2.uz - l1.uz * l2.ux;
      let vx, vz;
      if (Math.abs(det) < 1e-3) {
        // Nearly collinear edges
        vx = l2.px;
        vz = l2.pz;
      } else {
        const rx = l2.px - l1.px;
        const rz = l2.pz - l1.pz;
        const t = (rx * l2.uz - rz * l2.ux) / det;
        vx = l1.px + t * l1.ux;
        vz = l1.pz + t * l1.uz;
        // Clamp extreme acute-angle miter spikes cleanly
        const orig = l2.origA;
        const dist = Math.hypot(vx - orig.x, vz - orig.z);
        const maxMiter = Math.max(l1.d, l2.d) * 2.55;
        if (dist > maxMiter) {
          const s = maxMiter / dist;
          vx = orig.x + (vx - orig.x) * s;
          vz = orig.z + (vz - orig.z) * s;
        }
      }
      out.push({ x: vx, z: vz });
    }

    // Verify valid positive area and no collapsed inversion
    const area = signedAreaXZ(out);
    if (area < 14) return null;
    // Check that inset centroid stays inside original polygon
    const c = centroidXZ(out);
    if (!pointInPolyXZ(c.x, c.z, P)) return null;
    return out;
  }

  // Helper: push triangle with guaranteed outward normal check!
  function pushTriOutward(verts, uvs, p0, p1, p2, uv0, uv1, uv2, outDir) {
    const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
    const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    const dot = nx * outDir[0] + ny * outDir[1] + nz * outDir[2];
    if (dot >= 0) {
      verts.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
      uvs.push(uv0[0], uv0[1], uv1[0], uv1[1], uv2[0], uv2[1]);
    } else {
      verts.push(p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p1[0], p1[1], p1[2]);
      uvs.push(uv0[0], uv0[1], uv2[0], uv2[1], uv1[0], uv1[1]);
    }
  }

  function pushQuadOutward(verts, uvs, p0, p1, p2, p3, uv0, uv1, uv2, uv3, outDir) {
    pushTriOutward(verts, uvs, p0, p1, p2, uv0, uv1, uv2, outDir);
    pushTriOutward(verts, uvs, p0, p2, p3, uv0, uv2, uv3, outDir);
  }

  // Helper: create a pitched mini-gable roof for dormers (outward normals verified)
  function makeDormerGableRoof(lenX, spanZ, hY, mat) {
    const hx = lenX * 0.5, hz = spanZ * 0.5;
    const v = [], uv = [];
    // +Z slope
    pushQuadOutward(v, uv,
      [-hx, 0, hz], [hx, 0, hz], [hx, hY, 0], [-hx, hY, 0],
      [0, 0], [lenX * 0.25, 0], [lenX * 0.25, hY * 0.3], [0, hY * 0.3],
      [0, 1, 1]
    );
    // -Z slope
    pushQuadOutward(v, uv,
      [hx, 0, -hz], [-hx, 0, -hz], [-hx, hY, 0], [hx, hY, 0],
      [0, 0], [lenX * 0.25, 0], [lenX * 0.25, hY * 0.3], [0, hY * 0.3],
      [0, 1, -1]
    );
    // Front & back gable caps
    pushTriOutward(v, uv, [hx, 0, -hz], [hx, 0, hz], [hx, hY, 0], [0, 0], [0.3, 0], [0.15, 0.25], [1, 0, 0]);
    pushTriOutward(v, uv, [-hx, 0, hz], [-hx, 0, -hz], [-hx, hY, 0], [0, 0], [0.3, 0], [0.15, 0.25], [-1, 0, 0]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, mat);
  }

  // --------------------------------------------------------------------------
  // 3. Non-Rectangular Trapezoid / Mitered-Corner Townhouse Builder (LOD0/1/2)
  // pOut0 -> pOut1 = street-facing facade edge (CCW in XZ, outward normal = (dz, -dx))
  // pIn0  -> pIn1  = inner courtyard facade edge
  // --------------------------------------------------------------------------
  function buildTrapezoidTownhouse(bm, pOut0, pOut1, pIn1, pIn0, height, rand, lodStr, orangeOnly) {
    const lod = lodStr === 'high' ? 0 : (lodStr === 'medium' ? 1 : 2);
    const orangePalette = [
      bm.roofOrange1 || bm.roofSienna,
      bm.roofOrange2 || bm.roofSienna,
      bm.roofOrange3 || bm.roofSienna,
    ];
    const roofPalette = orangeOnly
      ? orangePalette
      : [bm.roofSienna, bm.roofTerracotta, bm.roofBurgundy, bm.roofSienna, bm.roofCharcoal];
    const fMat = bm.facades[Math.floor(rand() * bm.facades.length)];
    let rMat = orangeOnly
      ? roofPalette[Math.floor(rand() * roofPalette.length)]
      : roofPalette[Math.floor(rand() * (rand() < 0.86 ? 4 : 5))];
    if (rMat && rMat.side !== THREE.DoubleSide) {
      rMat.side = THREE.DoubleSide;
    }
    const shutterMat = bm.shutterColors[Math.floor(rand() * bm.shutterColors.length)];
    const awningMat = bm.awningColors[Math.floor(rand() * bm.awningColors.length)];

    const g = new THREE.Group();
    const H = height;

    // Street edge geometry
    const sdx = pOut1.x - pOut0.x, sdz = pOut1.z - pOut0.z;
    const streetLen = Math.hypot(sdx, sdz);
    if (streetLen < 1.2) return g;
    const ux = sdx / streetLen, uz = sdz / streetLen;
    // Outward normal facing the street for CCW polygon in (x, z) is (uz, -ux)
    const outX = uz, outZ = -ux;
    const inX = -outX, inZ = -outZ;

    // Average building depth perpendicular to street
    const midOutX = (pOut0.x + pOut1.x) * 0.5, midOutZ = (pOut0.z + pOut1.z) * 0.5;
    const midInX = (pIn0.x + pIn1.x) * 0.5, midInZ = (pIn0.z + pIn1.z) * 0.5;
    const depth = Math.max(2.6, Math.hypot(midInX - midOutX, midInZ - midOutZ));
    const cx = (midOutX + midInX) * 0.5, cz = (midOutZ + midInZ) * 0.5;

    // A. Non-Rectangular 4-Wall Extruded Quad Prism (zero texture distortion!)
    const wVerts = [], wUvs = [];
    const quadPts = [pOut0, pOut1, pIn1, pIn0];
    for (let i = 0; i < 4; i++) {
      const a = quadPts[i], b = quadPts[(i + 1) % 4];
      const elen = Math.hypot(b.x - a.x, b.z - a.z);
      if (elen < 0.05) continue;
      // Outward normal from centroid
      const mx = (a.x + b.x) * 0.5 - cx;
      const mz = (a.z + b.z) * 0.5 - cz;
      const uRep = Math.max(0.5, Math.round(elen / 2.2) * 0.5);
      pushQuadOutward(
        wVerts, wUvs,
        [a.x, 0, a.z], [b.x, 0, b.z], [b.x, H, b.z], [a.x, H, a.z],
        [0, 0], [uRep, 0], [uRep, 1], [0, 1],
        [mx, 0, mz]
      );
    }
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wVerts, 3));
    wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUvs, 2));
    wallGeo.computeVertexNormals();
    const wallMesh = new THREE.Mesh(wallGeo, fMat);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    g.add(wallMesh);

    // B. Continuous Mitered Pitched Roof (ridges meet seamlessly at shared corners!)
    const roofH = Math.min(3.6, Math.max(1.9, depth * (0.46 + rand() * 0.14)));
    // Ridge endpoints are exact midpoints of the mitered left & right party walls!
    const r0 = { x: (pOut0.x + pIn0.x) * 0.5, z: (pOut0.z + pIn0.z) * 0.5 };
    const r1 = { x: (pOut1.x + pIn1.x) * 0.5, z: (pOut1.z + pIn1.z) * 0.5 };

    // Slight eave overhang toward street & courtyard (party walls stay flush at 0.0m!)
    const eaveO = 0.24;
    const eaveI = 0.18;
    const o0 = { x: pOut0.x + outX * eaveO, z: pOut0.z + outZ * eaveO };
    const o1 = { x: pOut1.x + outX * eaveO, z: pOut1.z + outZ * eaveO };
    const i0 = { x: pIn0.x + inX * eaveI, z: pIn0.z + inZ * eaveI };
    const i1 = { x: pIn1.x + inX * eaveI, z: pIn1.z + inZ * eaveI };

    const rVerts = [], rUvs = [];
    const uvS = 0.24;
    const slopeLen = Math.hypot(depth * 0.5 + eaveO, roofH);
    const inLen = Math.hypot(pIn1.x - pIn0.x, pIn1.z - pIn0.z);
    // Front street slope
    pushQuadOutward(
      rVerts, rUvs,
      [o0.x, H, o0.z], [o1.x, H, o1.z], [r1.x, H + roofH, r1.z], [r0.x, H + roofH, r0.z],
      [0, 0], [streetLen * uvS, 0], [streetLen * uvS, slopeLen * uvS], [0, slopeLen * uvS],
      [outX, 1.0, outZ]
    );
    // Back courtyard slope
    pushQuadOutward(
      rVerts, rUvs,
      [i1.x, H, i1.z], [i0.x, H, i0.z], [r0.x, H + roofH, r0.z], [r1.x, H + roofH, r1.z],
      [0, 0], [inLen * uvS, 0], [inLen * uvS, slopeLen * uvS], [0, slopeLen * uvS],
      [inX, 1.0, inZ]
    );
    // Left & right gable end triangles (closing height step differences cleanly!)
    const gVerts = [], gUvs = [];
    const lOut = { x: (pOut0.x + pIn0.x) * 0.5 - cx, z: (pOut0.z + pIn0.z) * 0.5 - cz };
    const rOut = { x: (pOut1.x + pIn1.x) * 0.5 - cx, z: (pOut1.z + pIn1.z) * 0.5 - cz };
    pushTriOutward(gVerts, gUvs, [pOut0.x, H, pOut0.z], [pIn0.x, H, pIn0.z], [r0.x, H + roofH, r0.z], [0, 0], [1, 0], [0.5, 0.5], [lOut.x, 0, lOut.z]);
    pushTriOutward(gVerts, gUvs, [pIn1.x, H, pIn1.z], [pOut1.x, H, pOut1.z], [r1.x, H + roofH, r1.z], [0, 0], [1, 0], [0.5, 0.5], [rOut.x, 0, rOut.z]);

    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(rVerts, 3));
    roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUvs, 2));
    roofGeo.computeVertexNormals();
    const roofMesh = new THREE.Mesh(roofGeo, rMat);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    g.add(roofMesh);

    const gableGeo = new THREE.BufferGeometry();
    gableGeo.setAttribute('position', new THREE.Float32BufferAttribute(gVerts, 3));
    gableGeo.setAttribute('uv', new THREE.Float32BufferAttribute(gUvs, 2));
    gableGeo.computeVertexNormals();
    g.add(new THREE.Mesh(gableGeo, bm.whiteLimestone));

    // Roof ridge beam along (r0 -> r1)
    const rLen = Math.hypot(r1.x - r0.x, r1.z - r0.z);
    if (rLen > 0.3) {
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, rLen + 0.14), bm.timberTrim);
      ridge.position.set((r0.x + r1.x) * 0.5, H + roofH + 0.04, (r0.z + r1.z) * 0.5);
      ridge.rotation.y = Math.atan2(r1.x - r0.x, r1.z - r0.z);
      g.add(ridge);
    }

    if (lod === 2) return g;

    // C. Local Street-Facade Coordinate Frame (origin at midpoint of street edge, +X = out toward street, +Z = along street)
    const facadeG = new THREE.Group();
    facadeG.position.set(midOutX, 0, midOutZ);
    facadeG.rotation.y = Math.atan2(ux, uz); // local +Z = (ux, uz), local +X = (uz, -ux) = outward!
    g.add(facadeG);

    const stories = Math.max(2, Math.min(4, Math.round(H / 2.35)));
    const groundH = Math.min(2.55, H * 0.34);
    const upperStories = Math.max(1, stories - 1);
    const upperStoryH = (H - groundH) / upperStories;
    const W = streetLen;

    // Plinth, ground-floor belt, top eaves cornice (LOD0 & LOD1)
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, W + 0.04), bm.plinthStone);
    plinth.position.set(0.03, 0.21, 0);
    facadeG.add(plinth);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, W + 0.04), bm.whiteTrim);
    belt.position.set(0.05, groundH, 0);
    facadeG.add(belt);

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, W + 0.06), bm.whiteTrim);
    cornice.position.set(0.07, H - 0.05, 0);
    facadeG.add(cornice);

    // Ground floor shopfront & entrance door
    if (W > 2.8) {
      const shopW = Math.min(W * 0.40, 2.05);
      const shopF = new THREE.Mesh(new THREE.BoxGeometry(0.14, groundH * 0.64, shopW + 0.16), bm.whiteTrim);
      shopF.position.set(0.04, groundH * 0.46, -W * 0.17);
      facadeG.add(shopF);
      const shopG = new THREE.Mesh(new THREE.BoxGeometry(0.16, groundH * 0.54, shopW), bm.shopRecess);
      shopG.position.set(0.05, groundH * 0.45, -W * 0.17);
      facadeG.add(shopG);

      const doorF = new THREE.Mesh(new THREE.BoxGeometry(0.14, groundH * 0.72, 0.98), bm.whiteTrim);
      doorF.position.set(0.04, groundH * 0.40, W * 0.25);
      facadeG.add(doorF);
      const doorP = new THREE.Mesh(new THREE.BoxGeometry(0.16, groundH * 0.65, 0.76), bm.timberTrim);
      doorP.position.set(0.05, groundH * 0.37, W * 0.25);
      facadeG.add(doorP);

      if (lod === 0 && rand() < 0.42) {
        const awning = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.08, shopW + 0.26), awningMat);
        awning.position.set(0.36, groundH - 0.24, -W * 0.17);
        awning.rotation.z = -0.34;
        facadeG.add(awning);
      }
    }

    // True 3D Pitched Gable Dormer(s) on the front roof slope!
    const dCount = (lod === 0 && W > 5.0) ? 2 : (W > 2.4 ? 1 : 0);
    for (let di = 0; di < dCount; di++) {
      const dz = dCount === 1 ? 0 : (di === 0 ? -W * 0.24 : W * 0.24);
      const dx = -depth * 0.22;
      const dy = H + roofH * 0.38;
      const dBody = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.94, 0.94), bm.whiteLimestone);
      dBody.position.set(dx, dy, dz);
      facadeG.add(dBody);
      const dWin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 0.54), rand() < 0.30 ? bm.winGlassWarm : bm.winGlassDark);
      dWin.position.set(dx + 0.52, dy, dz);
      facadeG.add(dWin);
      const dRoof = makeDormerGableRoof(1.22, 1.18, 0.58, rMat);
      dRoof.position.set(dx + 0.04, dy + 0.46, dz);
      facadeG.add(dRoof);
      if (lod === 0) {
        const dmV = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.56, 0.045), bm.winFrameLight);
        dmV.position.set(dx + 0.54, dy, dz);
        facadeG.add(dmV);
        const dmH = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.045, 0.54), bm.winFrameLight);
        dmH.position.set(dx + 0.54, dy, dz);
        facadeG.add(dmH);
      }
    }

    // Brick Chimney near ridge
    if (rand() > 0.35 && W > 2.6) {
      const czOff = (rand() - 0.5) * Math.min(rLen * 0.5, W * 0.35);
      const chY = H + roofH * 0.72;
      const chim = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1.4, 0.52), bm.redBrick);
      chim.position.set(-depth * 0.55, chY, czOff);
      facadeG.add(chim);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.12, 0.66), bm.whiteTrim);
      cap.position.set(-depth * 0.55, chY + 0.74, czOff);
      facadeG.add(cap);
    }

    // LOD0 3D Framed Windows, Shutters, Balconies, Flower Boxes & Pilasters
    if (lod === 0 && W > 2.2) {
      [-W * 0.5 + 0.11, W * 0.5 - 0.11].forEach((pz) => {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.10, H - 0.42, 0.20), bm.whiteTrim);
        pil.position.set(0.03, 0.42 + (H - 0.42) * 0.5, pz);
        facadeG.add(pil);
      });

      const bays = Math.max(1, Math.min(3, Math.round(W / 1.85)));
      const hasShutters = rand() < 0.55;
      const hasBalcony = rand() < 0.40;
      for (let s = 0; s < upperStories; s++) {
        const wy = groundH + s * upperStoryH + upperStoryH * 0.52;
        if (s > 0) {
          const band = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, W + 0.02), bm.timberTrim);
          band.position.set(0.03, groundH + s * upperStoryH, 0);
          facadeG.add(band);
        }
        for (let b = 0; b < bays; b++) {
          const wz = -W * 0.44 + ((b + 0.5) / bays) * (W * 0.88);
          const winW = Math.min(0.68, (W * 0.62) / bays);
          const winH = Math.min(1.06, upperStoryH * 0.54);

          const wFrame = new THREE.Mesh(new THREE.BoxGeometry(0.09, winH + 0.12, winW + 0.12), bm.winFrameLight);
          wFrame.position.set(0.03, wy, wz);
          facadeG.add(wFrame);

          const wPane = new THREE.Mesh(new THREE.BoxGeometry(0.11, winH, winW), rand() < 0.26 ? bm.winGlassWarm : bm.winGlassDark);
          wPane.position.set(0.04, wy, wz);
          facadeG.add(wPane);

          const mv = new THREE.Mesh(new THREE.BoxGeometry(0.125, winH, 0.04), bm.winFrameLight);
          mv.position.set(0.045, wy, wz);
          facadeG.add(mv);
          const mh = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.04, winW), bm.winFrameLight);
          mh.position.set(0.045, wy, wz);
          facadeG.add(mh);

          const sill = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, winW + 0.22), bm.whiteTrim);
          sill.position.set(0.07, wy - winH * 0.5 - 0.05, wz);
          facadeG.add(sill);

          if (hasShutters && bays <= 2) {
            const sw = winW * 0.40;
            [-1, 1].forEach((side) => {
              const sh = new THREE.Mesh(new THREE.BoxGeometry(0.06, winH + 0.04, sw), shutterMat);
              sh.position.set(0.06, wy, wz + side * (winW * 0.5 + sw * 0.5 + 0.05));
              facadeG.add(sh);
            });
          }

          if (s === 0 && b === Math.floor(bays / 2) && hasBalcony) {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, winW + 0.28), bm.ironRailing);
            rail.position.set(0.15, wy - winH * 0.26, wz);
            facadeG.add(rail);
          } else if (s === 0 && !hasBalcony && (b === 0 || b === bays - 1)) {
            const fbox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, winW * 0.86), bm.timberTrim);
            fbox.position.set(0.12, wy - winH * 0.5 + 0.03, wz);
            facadeG.add(fbox);
            const flf = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.12, winW * 0.80), bm.flowerLeaf);
            flf.position.set(0.13, wy - winH * 0.5 + 0.13, wz);
            facadeG.add(flf);
          }
        }
      }
    }
    return g;
  }

  // --------------------------------------------------------------------------
  // 4. Solid Flatiron / Wedge Building for Narrow / Acute Street Corners!
  // --------------------------------------------------------------------------
  function buildSolidWedgeBlock(bm, outerPts, height, rand, lodStr, orangeOnly) {
    const lod = lodStr === 'high' ? 0 : (lodStr === 'medium' ? 1 : 2);
    const orangePalette = [
      bm.roofOrange1 || bm.roofSienna,
      bm.roofOrange2 || bm.roofSienna,
      bm.roofOrange3 || bm.roofSienna,
    ];
    const roofPalette = orangeOnly
      ? orangePalette
      : [bm.roofSienna, bm.roofTerracotta, bm.roofBurgundy, bm.roofCharcoal];
    const fMat = bm.facades[Math.floor(rand() * bm.facades.length)];
    let rMat = orangeOnly
      ? roofPalette[Math.floor(rand() * roofPalette.length)]
      : roofPalette[Math.floor(rand() * (rand() < 0.82 ? 3 : 4))];
    if (rMat && rMat.side !== THREE.DoubleSide) {
      rMat.side = THREE.DoubleSide;
    }

    const g = new THREE.Group();
    const H = height;
    const c = centroidXZ(outerPts);
    const n = outerPts.length;

    // Extruded polygonal walls with clean UV scaling
    const wVerts = [], wUvs = [];
    for (let i = 0; i < n; i++) {
      const a = outerPts[i], b = outerPts[(i + 1) % n];
      const elen = Math.hypot(b.x - a.x, b.z - a.z);
      if (elen < 0.2) continue;
      const outX = (b.z - a.z) / elen, outZ = -(b.x - a.x) / elen;
      const uRep = Math.max(0.5, Math.round(elen / 2.2) * 0.5);
      pushQuadOutward(
        wVerts, wUvs,
        [a.x, 0, a.z], [b.x, 0, b.z], [b.x, H, b.z], [a.x, H, a.z],
        [0, 0], [uRep, 0], [uRep, 1], [0, 1],
        [outX, 0, outZ]
      );
    }
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wVerts, 3));
    wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUvs, 2));
    wallGeo.computeVertexNormals();
    const wallMesh = new THREE.Mesh(wallGeo, fMat);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    g.add(wallMesh);

    // Shared outward-mitered eave vertices so hipped roof edges meet with ZERO seam!
    const eavePts = outerPts.map((pt) => {
      const dx = pt.x - c.x, dz = pt.z - c.z;
      const d = Math.hypot(dx, dz) || 1;
      return { x: pt.x + (dx / d) * 0.26, z: pt.z + (dz / d) * 0.26 };
    });
    const roofH = Math.min(3.3, Math.max(2.1, Math.sqrt(Math.abs(signedAreaXZ(outerPts))) * 0.34));
    const rVerts = [], rUvs = [];
    for (let i = 0; i < n; i++) {
      const a = eavePts[i], b = eavePts[(i + 1) % n];
      const elen = Math.hypot(b.x - a.x, b.z - a.z);
      if (elen < 0.2) continue;
      const outX = (b.z - a.z) / elen, outZ = -(b.x - a.x) / elen;
      pushTriOutward(
        rVerts, rUvs,
        [a.x, H, a.z], [b.x, H, b.z], [c.x, H + roofH, c.z],
        [0, 0], [elen * 0.24, 0], [elen * 0.12, roofH * 0.34],
        [outX, 1.0, outZ]
      );
      // Add dormer on long street edges of wedge block (LOD0/1)
      if (lod < 2 && elen > 6.0) {
        const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
        const dx = mx + (c.x - mx) * 0.34, dz = mz + (c.z - mz) * 0.34;
        const dg = new THREE.Group();
        dg.position.set(dx, H + roofH * 0.34, dz);
        dg.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
        dg.add(new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.90, 0.92), bm.whiteLimestone));
        const dw = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.52, 0.50), bm.winGlassDark);
        dw.position.set(0.50, 0, 0);
        dg.add(dw);
        const dr = makeDormerGableRoof(1.18, 1.14, 0.54, rMat);
        dr.position.set(0.04, 0.44, 0);
        dg.add(dr);
        g.add(dg);
      }
    }
    const roofGeo = new THREE.BufferGeometry();
    roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(rVerts, 3));
    roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUvs, 2));
    roofGeo.computeVertexNormals();
    const roofMesh = new THREE.Mesh(roofGeo, rMat);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    g.add(roofMesh);

    // Top eaves cornice + brick chimney on LOD0/1
    if (lod < 2) {
      const chim = new THREE.Mesh(new THREE.BoxGeometry(0.54, 1.35, 0.54), bm.redBrick);
      chim.position.set(c.x, H + roofH * 0.72, c.z);
      g.add(chim);
    }
    return g;
  }

  // Helper: build flat polygonal ground slab (courtyard lawn or paved urban lot base)
  function makePolygonSlab(pts, yTop, mat) {
    const shape = new THREE.Shape();
    shape.moveTo(pts[0].x, -pts[0].z);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i].x, -pts[i].z);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI * 0.5);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = yTop;
    mesh.receiveShadow = true;
    return mesh;
  }

  // --------------------------------------------------------------------------
  // 5. Master Perimeter Block Builder (Irregular Polygon -> Wall-to-Wall Block)
  // --------------------------------------------------------------------------
  function buildPerimeterBlock(mats, bm, outerPts, opts) {
    const o = Object.assign({
      depth: 4.5,
      minStories: 3,
      maxStories: 4,
      detail: 'high',
      seed: 1601,
      addCourtyardTrees: true,
      orangeOnly: false,
      useCornerBuildings: true,
    }, opts || {});
    const A = window.MedievalAssets;
    const rand = A.mulberry32(o.seed);
    const group = new THREE.Group();
    let parcelCount = 0;

    // Ensure CCW
    let P = outerPts.slice();
    if (signedAreaXZ(P) < 0) P.reverse();

    // Subtle paved limestone urban lot base (eliminates green grass gaps along street edges!)
    group.add(makePolygonSlab(P, 0.025, bm.sidewalkStone));

    // Attempt inner courtyard inset with adaptive depth fallback (4.5m -> 3.6m -> 3.0m)
    const zeroWidths = P.map(() => 0);
    let innerPts = null;
    let validCourtyard = false;
    let blockDepth = o.depth;
    const tryDepths = [o.depth, Math.min(o.depth, 3.6), Math.min(o.depth, 3.0)];
    for (let ti = 0; ti < tryDepths.length; ti++) {
      const cand = insetPolygonWithEdgeWidths(P, zeroWidths, tryDepths[ti]);
      if (cand && cand.length === P.length && signedAreaXZ(cand) > 12) {
        let ok = true;
        for (let i = 0; i < P.length; i++) {
          const dIn = Math.hypot(cand[(i + 1) % P.length].x - cand[i].x, cand[(i + 1) % P.length].z - cand[i].z);
          if (dIn < 0.85) { ok = false; break; }
        }
        if (ok) {
          innerPts = cand;
          blockDepth = tryDepths[ti];
          validCourtyard = true;
          break;
        }
      }
    }

    if (!validCourtyard) {
      // Narrow / Acute-Angle Brussels Wedge / Flatiron Block!
      const h = (o.minStories * 2.35) + rand() * 2.0;
      group.add(buildSolidWedgeBlock(bm, P, h, rand, o.detail, o.orangeOnly));
      return { group, parcelCount: 1, isWedge: true };
    }

    // Lush green private inner courtyard tucked INSIDE the enclosed building ring!
    group.add(makePolygonSlab(innerPts, 0.045, bm.parkGreen));

    const n = P.length;
    const edgeLens = [];
    const edgeDirs = [];
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n];
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      edgeLens.push(len);
      edgeDirs.push({ x: dx / len, z: dz / len });
    }

    // Plan Arbitrary-Angle Corner Buildings at convex block corners!
    const corners = new Array(n).fill(null);
    if (o.useCornerBuildings && A.createCornerBuilding) {
      const orangeStyles = ['orange', 'orange_warm', 'orange_soft'];
      const cornerArchetypes = [
        'mansard', 'halftimber', 'long_courtyard', 'pastel_curve',
        'low_flattop', 'deep_hip_courtyard', 'jerkinhead_shed', 'eyebrow_blue_timber',
        'redbrick_flatiron', 'compact_wedge', 'standard'
      ];
      for (let i = 0; i < n; i++) {
        const iPrev = (i - 1 + n) % n;
        const iNext = (i + 1) % n;
        const dPrev = { x: -edgeDirs[iPrev].x, z: -edgeDirs[iPrev].z };
        const dNext = edgeDirs[i];
        const cross = dNext.x * dPrev.z - dNext.z * dPrev.x;
        if (cross <= 0.08) continue; // Only convex street corners

        const dot = Math.max(-1, Math.min(1, dPrev.x * dNext.x + dPrev.z * dNext.z));
        const angleDeg = (Math.acos(dot) * 180) / Math.PI;
        if (angleDeg < 48 || angleDeg > 152) continue;

        const alpha = (angleDeg * Math.PI / 180) * 0.5;
        const sinA = Math.sin(alpha), cosA = Math.cos(alpha);
        const minW = Math.max(4.4, (cosA > 0.05 ? (blockDepth * cosA / sinA) : 0) + 1.4);

        const prevOccupied = corners[iPrev] ? corners[iPrev].wingA : 0;
        const nextOccupied = corners[iNext] ? corners[iNext].wingB : 0;
        const availPrev = edgeLens[iPrev] - prevOccupied;
        const availNext = edgeLens[i] - nextOccupied;
        if (availPrev < minW + 0.1 || availNext < minW + 0.1) continue;

        const desiredA = Math.min(availNext - 0.05, Math.max(minW, Math.min(8.4, availNext * 0.44)));
        const desiredB = Math.min(availPrev - 0.05, Math.max(minW, Math.min(8.4, availPrev * 0.44)));

        let archetype = cornerArchetypes[Math.floor(rand() * cornerArchetypes.length)];
        if (angleDeg < 72) {
          archetype = rand() < 0.5 ? 'redbrick_flatiron' : 'compact_wedge';
        } else if (angleDeg > 125) {
          archetype = rand() < 0.5 ? 'pastel_curve' : 'mansard';
        }

        const bOutX = -(dPrev.x + dNext.x);
        const bOutZ = -(dPrev.z + dNext.z);
        const bLen = Math.hypot(bOutX, bOutZ) || 1;
        const rotY = Math.atan2(bOutX / bLen, bOutZ / bLen);

        corners[i] = {
          angleDeg,
          wingA: desiredA,
          wingB: desiredB,
          rotY,
          archetype,
          stories: o.minStories + (rand() < 0.38 ? 1 : 0),
          roofStyle: o.orangeOnly ? orangeStyles[Math.floor(rand() * orangeStyles.length)] : 'terracotta',
          cornerStyle: archetype === 'deep_hip_courtyard' ? 'sharp' : (rand() < 0.16 && o.detail === 'high' ? 'turret' : 'chamfer'),
          seed: o.seed + i * 37,
        };
      }

      // Snap tiny (<2.3m) gaps between adjacent corner buildings flush by extending wingA
      for (let i = 0; i < n; i++) {
        const cA = corners[i];
        const cB = corners[(i + 1) % n];
        if (cA && cB) {
          const gap = edgeLens[i] - (cA.wingA + cB.wingB);
          if (gap > 0.02 && gap < 2.3) {
            cA.wingA += gap;
          }
        }
      }

      // Instantiate planned Corner Buildings
      for (let i = 0; i < n; i++) {
        const c = corners[i];
        if (!c) continue;
        const cb = A.createCornerBuilding(mats, {
          angleDeg: c.angleDeg,
          wingA: c.wingA,
          wingB: c.wingB,
          depth: blockDepth,
          stories: c.stories,
          archetype: c.archetype,
          cornerStyle: c.cornerStyle,
          roofStyle: c.roofStyle,
          detail: o.detail,
          seed: c.seed,
          showStreetGuide: false,
          noCenterShift: true,
          allowShortWing: true,
        });
        cb.position.set(P[i].x, 0, P[i].z);
        cb.rotation.y = c.rotY;
        group.add(cb);
        parcelCount++;
      }
    }

    // Build wall-to-wall infill trapezoid townhouses & interlocking cross-wings along remaining edge spans!
    const courtyardArea = signedAreaXZ(innerPts);
    let crossWingPlacedOnBlock = false;
    for (let i = 0; i < n; i++) {
      const Aout = P[i], Bout = P[(i + 1) % n];
      const Ain = innerPts[i], Bin = innerPts[(i + 1) % n];
      const edgeLen = edgeLens[i];
      const dEdge = edgeDirs[i];
      const outN = { x: dEdge.z, z: -dEdge.x };

      const startOff = corners[i] ? corners[i].wingA : 0;
      const endOff = corners[(i + 1) % n] ? corners[(i + 1) % n].wingB : 0;
      const remLen = edgeLen - startOff - endOff;
      if (remLen < 1.6) continue;

      const pStartOut = startOff > 0
        ? { x: Aout.x + dEdge.x * startOff, z: Aout.z + dEdge.z * startOff }
        : Aout;
      const pEndOut = endOff > 0
        ? { x: Bout.x - dEdge.x * endOff, z: Bout.z - dEdge.z * endOff }
        : Bout;
      const pStartIn = startOff > 0
        ? { x: pStartOut.x - outN.x * blockDepth, z: pStartOut.z - outN.z * blockDepth }
        : Ain;
      const pEndIn = endOff > 0
        ? { x: pEndOut.x - outN.x * blockDepth, z: pEndOut.z - outN.z * blockDepth }
        : Bin;

      // Place an Interlocking Cross-Wing Building on large courtyard blocks with a long straight span!
      if (!crossWingPlacedOnBlock && A.createInterlockingWingBuilding && courtyardArea > 165 && remLen >= 13.6 && blockDepth >= 3.8 && o.detail !== 'low') {
        crossWingPlacedOnBlock = true;
        const cwLen = 12.6;
        const midFrac = 0.5;
        const halfSpan = (cwLen * 0.5) / remLen;
        const tL = Math.max(0, midFrac - halfSpan);
        const tR = Math.min(1, midFrac + halfSpan);

        // Left & Right trapezoid infill segments if any
        const spans = [];
        if (tL * remLen >= 1.8) spans.push([0, tL]);
        if ((1 - tR) * remLen >= 1.8) spans.push([tR, 1]);
        spans.forEach(([s0, s1]) => {
          const segL = (s1 - s0) * remLen;
          const cnt = Math.max(1, Math.round(segL / 5.4));
          for (let k = 0; k < cnt; k++) {
            const f0 = s0 + (s1 - s0) * (k / cnt);
            const f1 = s0 + (s1 - s0) * ((k + 1) / cnt);
            const pOut0 = { x: pStartOut.x + (pEndOut.x - pStartOut.x) * f0, z: pStartOut.z + (pEndOut.z - pStartOut.z) * f0 };
            const pOut1 = { x: pStartOut.x + (pEndOut.x - pStartOut.x) * f1, z: pStartOut.z + (pEndOut.z - pStartOut.z) * f1 };
            const pIn0  = { x: pStartIn.x  + (pEndIn.x  - pStartIn.x)  * f0, z: pStartIn.z  + (pEndIn.z  - pStartIn.z)  * f0 };
            const pIn1  = { x: pStartIn.x  + (pEndIn.x  - pStartIn.x)  * f1, z: pStartIn.z  + (pEndIn.z  - pStartIn.z)  * f1 };
            const stories = o.minStories + (rand() < 0.42 ? 1 : 0);
            const h = stories * 2.35 + (rand() - 0.5) * 0.85;
            group.add(buildTrapezoidTownhouse(bm, pOut0, pOut1, pIn1, pIn0, h, rand, o.detail, o.orangeOnly));
            parcelCount++;
          }
        });

        // Interlocking Cross-Wing centered on the edge, facing outward (street = -Z local, courtyard = +Z local)
        const cwMidX = (pStartOut.x + pEndOut.x) * 0.5;
        const cwMidZ = (pStartOut.z + pEndOut.z) * 0.5;
        const cw = A.createInterlockingWingBuilding(mats, {
          variant: rand() < 0.5 ? 'courtyard' : 'street',
          angleDeg: 75 + Math.floor(rand() * 35),
          roofStyle: o.orangeOnly ? 'orange_warm' : null,
          detail: o.detail,
          seed: o.seed + i * 53 + 9,
          showStreetGuide: false,
        });
        // Local -Z is street-facing; align local -Z with outN => local +Z = -outN
        const inNX = -outN.x, inNZ = -outN.z;
        const cwRotY = Math.atan2(inNX, inNZ);
        // Main wing front face is at local z = -2.4 - 2.6 = -5.0; shift inward by 5.0 along -outN so front aligns with street edge
        cw.position.set(cwMidX + inNX * 5.0, 0, cwMidZ + inNZ * 5.0);
        cw.rotation.y = cwRotY;
        group.add(cw);
        parcelCount++;
        continue;
      }

      const segCount = Math.max(1, Math.round(remLen / 5.4));
      for (let k = 0; k < segCount; k++) {
        const t0 = k / segCount;
        const t1 = (k + 1) / segCount;
        const pOut0 = { x: pStartOut.x + (pEndOut.x - pStartOut.x) * t0, z: pStartOut.z + (pEndOut.z - pStartOut.z) * t0 };
        const pOut1 = { x: pStartOut.x + (pEndOut.x - pStartOut.x) * t1, z: pStartOut.z + (pEndOut.z - pStartOut.z) * t1 };
        const pIn0  = { x: pStartIn.x  + (pEndIn.x  - pStartIn.x)  * t0, z: pStartIn.z  + (pEndIn.z  - pStartIn.z)  * t0 };
        const pIn1  = { x: pStartIn.x  + (pEndIn.x  - pStartIn.x)  * t1, z: pStartIn.z  + (pEndIn.z  - pStartIn.z)  * t1 };

        const stories = o.minStories + (rand() < 0.42 ? 1 : 0);
        const h = stories * 2.35 + (rand() - 0.5) * 0.85;
        const parcel = buildTrapezoidTownhouse(bm, pOut0, pOut1, pIn1, pIn0, h, rand, o.detail, o.orangeOnly);
        group.add(parcel);
        parcelCount++;
      }
    }

    // Scatter lush green trees INSIDE the enclosed courtyard!
    if (o.addCourtyardTrees && o.detail !== 'low') {
      const cArea = signedAreaXZ(innerPts);
      const treeTarget = Math.min(5, Math.max(1, Math.floor(cArea / 38)));
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      innerPts.forEach((p) => {
        if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
      });
      // Shrink slightly inward so canopies don't clip inner courtyard walls
      const treeZone = insetPolygonWithEdgeWidths(innerPts, zeroWidths, 1.5) || innerPts;
      let placed = 0;
      for (let attempt = 0; attempt < 30 && placed < treeTarget; attempt++) {
        const tx = minX + rand() * (maxX - minX);
        const tz = minZ + rand() * (maxZ - minZ);
        if (!pointInPolyXZ(tx, tz, treeZone)) continue;
        if (A.createTreeJS && o.detail === 'high' && placed < 2) {
          const t = A.createTreeJS({ species: placed % 2 === 0 ? 'oak' : 'birch', seed: o.seed + placed * 41, detail: 'low', scale: 0.72 });
          t.position.set(tx, 0.04, tz);
          group.add(t);
        } else {
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.20, 1.35, 6), mats.timberDark);
          trunk.position.set(tx, 0.70, tz);
          group.add(trunk);
          const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15 + rand() * 0.45, 0), bm.parkGreen);
          crown.position.set(tx, 1.95, tz);
          group.add(crown);
        }
        placed++;
      }
    }

    return { group, parcelCount, isWedge: false };
  }

  window.MedievalAssets.extractPlanarBlocks = extractPlanarBlocks;
  window.MedievalAssets.insetPolygonWithEdgeWidths = insetPolygonWithEdgeWidths;
  window.MedievalAssets.buildTrapezoidTownhouse = buildTrapezoidTownhouse;
  window.MedievalAssets.buildPerimeterBlock = buildPerimeterBlock;
})();
