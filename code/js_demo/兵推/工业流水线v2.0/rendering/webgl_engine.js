(function (global) {
  'use strict';
  const NS = (global.EraPCB = global.EraPCB || {});
  const STRIDE_FLOATS = 10;

  class MeshBatch {
    constructor(initialVerts) {
      this.capVerts = initialVerts || 24576;
      this.data = new Float32Array(this.capVerts * STRIDE_FLOATS);
      this.vertCount = 0;
    }

    reset() { this.vertCount = 0; }

    _ensure(extra) {
      if (this.vertCount + extra <= this.capVerts) return;
      while (this.capVerts < this.vertCount + extra) this.capVerts *= 2;
      const next = new Float32Array(this.capVerts * STRIDE_FLOATS);
      next.set(this.data.subarray(0, this.vertCount * STRIDE_FLOATS));
      this.data = next;
    }

    pushVert(x, y, z, nx, ny, nz, r, g, b, em) {
      const o = this.vertCount * STRIDE_FLOATS;
      const d = this.data;
      d[o] = x; d[o + 1] = y; d[o + 2] = z;
      d[o + 3] = nx; d[o + 4] = ny; d[o + 5] = nz;
      d[o + 6] = r; d[o + 7] = g; d[o + 8] = b;
      d[o + 9] = em || 0;
      this.vertCount++;
    }

    addTri(a, b, c, col, em) {
      this._ensure(3);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const r = col[0], g = col[1], bl = col[2], e = em || 0;
      this.pushVert(a[0], a[1], a[2], nx, ny, nz, r, g, bl, e);
      this.pushVert(b[0], b[1], b[2], nx, ny, nz, r, g, bl, e);
      this.pushVert(c[0], c[1], c[2], nx, ny, nz, r, g, bl, e);
    }

    addQuad(a, b, c, d, col, em) {
      this._ensure(6);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const r = col[0], g = col[1], bl = col[2], e = em || 0;
      this.pushVert(a[0], a[1], a[2], nx, ny, nz, r, g, bl, e);
      this.pushVert(b[0], b[1], b[2], nx, ny, nz, r, g, bl, e);
      this.pushVert(c[0], c[1], c[2], nx, ny, nz, r, g, bl, e);
      this.pushVert(a[0], a[1], a[2], nx, ny, nz, r, g, bl, e);
      this.pushVert(c[0], c[1], c[2], nx, ny, nz, r, g, bl, e);
      this.pushVert(d[0], d[1], d[2], nx, ny, nz, r, g, bl, e);
    }

    addBox(cx, cy, cz, sx, sy, sz, rotY, col, em) {
      const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
      const cs = Math.cos(rotY || 0), sn = Math.sin(rotY || 0);
      const tx = (lx, ly, lz) => [cx + lx * cs + lz * sn, cy + ly, cz - lx * sn + lz * cs];
      const p000 = tx(-hx, -hy, -hz), p100 = tx(hx, -hy, -hz);
      const p110 = tx(hx,  hy, -hz),  p010 = tx(-hx,  hy, -hz);
      const p001 = tx(-hx, -hy,  hz), p101 = tx(hx, -hy,  hz);
      const p111 = tx(hx,  hy,  hz),  p011 = tx(-hx,  hy,  hz);
      this.addQuad(p011, p111, p110, p010, col, em);
      this.addQuad(p001, p101, p111, p011, col, em);
      this.addQuad(p100, p000, p010, p110, col, em);
      this.addQuad(p101, p100, p110, p111, col, em);
      this.addQuad(p000, p001, p011, p010, col, em);
    }

    addPitchedRoof(cx, baseY, cz, sx, h, sz, rotY, col, em) {
      const hx = sx * 0.5, hz = sz * 0.5;
      const cs = Math.cos(rotY || 0), sn = Math.sin(rotY || 0);
      const tx = (lx, ly, lz) => [cx + lx * cs + lz * sn, baseY + ly, cz - lx * sn + lz * cs];
      const bl = tx(-hx, 0, -hz), br = tx(hx, 0, -hz);
      const fl = tx(-hx, 0,  hz), fr = tx(hx, 0,  hz);
      const tb = tx(0, h, -hz),   tf = tx(0, h,  hz);
      this.addQuad(fl, tf, tb, bl, col, em);
      this.addQuad(br, tb, tf, fr, col, em);
      this.addTri(fl, fr, tf, col, em);
      this.addTri(br, bl, tb, col, em);
    }

    addCylinder(cx, baseY, cz, rBottom, rTop, h, segs, col, em) {
      const n = segs || 7;
      const topY = baseY + h;
      const topCenter = [cx, topY, cz];
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const b0 = [cx + c0 * rBottom, baseY, cz + s0 * rBottom];
        const b1 = [cx + c1 * rBottom, baseY, cz + s1 * rBottom];
        const t1 = [cx + c1 * rTop, topY, cz + s1 * rTop];
        const t0 = [cx + c0 * rTop, topY, cz + s0 * rTop];
        if (rTop > 0.01) {
          this.addQuad(b1, b0, t0, t1, col, em);
          this.addTri(topCenter, t1, t0, col, em);
        } else {
          this.addTri(b1, b0, topCenter, col, em);
        }
      }
    }

    addOrthoTrace(points, halfWidth, col, em, yLift) {
      if (!points || points.length < 2) return;
      const y = (points[0].y || 0) + (yLift || 0);
      for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[i], p1 = points[i + 1];
        const dx = p1.x - p0.x, dz = p1.z - p0.z;
        const l = Math.hypot(dx, dz);
        if (l < 1e-4) continue;
        const ux = dx / l, uz = dz / l;
        const px = -uz * halfWidth, pz = ux * halfWidth;
        const sx = p0.x - ux * (i > 0 ? halfWidth : 0);
        const sz = p0.z - uz * (i > 0 ? halfWidth : 0);
        const ex = p1.x + ux * (i < points.length - 2 ? halfWidth : 0);
        const ez = p1.z + uz * (i < points.length - 2 ? halfWidth : 0);
        this.addQuad([sx - px, y, sz - pz], [sx + px, y, sz + pz], [ex + px, y, ez + pz], [ex - px, y, ez - pz], col, em);
      }
    }

    // 3D Extruded Orthogonal Box Beam (for Era 3 Elevated Rubber Conveyor Belts & Fluid Pipes!)
    addOrthoBeam(points, halfWidth, height, yCenter, col, em) {
      if (!points || points.length < 2) return;
      for (let i = 0; i < points.length - 1; i++) {
        const p0 = points[i], p1 = points[i + 1];
        const dx = p1.x - p0.x, dz = p1.z - p0.z;
        const l = Math.hypot(dx, dz);
        if (l < 1e-4) continue;
        const cx = (p0.x + p1.x) * 0.5;
        const cz = (p0.z + p1.z) * 0.5;
        const rot = Math.atan2(dx, dz);
        this.addBox(cx, yCenter, cz, halfWidth * 2, height, l + halfWidth * 1.6, rot, col, em);
      }
    }
  }

  class WebGLEngine {
    constructor(canvas) {
      this.canvas = canvas;
      this.gl = null;
      this.ctx2d = null;
      this.isWebGL = false;
      this._initGL();
    }

    _initGL() {
      const opts = { antialias: true, alpha: false, powerPreference: 'high-performance' };
      const gl = this.canvas.getContext('webgl', opts) || this.canvas.getContext('experimental-webgl', opts);
      if (!gl) {
        this.ctx2d = this.canvas.getContext('2d');
        this.isWebGL = false;
        return;
      }
      this.gl = gl;
      this.isWebGL = true;

      const vsSrc = `
        attribute vec3 aPos;
        attribute vec3 aNorm;
        attribute vec3 aCol;
        attribute float aEmissive;
        uniform mat4 uViewProj;
        varying vec3 vNorm;
        varying vec3 vCol;
        varying float vEmissive;
        varying float vDist;
        void main() {
          vec4 clip = uViewProj * vec4(aPos, 1.0);
          gl_Position = clip;
          vNorm = aNorm;
          vCol = aCol;
          vEmissive = aEmissive;
          vDist = clip.w;
        }
      `;
      const fsSrc = `
        precision mediump float;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform vec3 uGroundColor;
        uniform vec3 uFogColor;
        uniform float uFogStart;
        uniform float uFogEnd;
        varying vec3 vNorm;
        varying vec3 vCol;
        varying float vEmissive;
        varying float vDist;
        void main() {
          vec3 n = normalize(vNorm);
          float ndl = max(dot(n, normalize(uSunDir)), 0.0);
          float hemi = n.y * 0.5 + 0.5;
          vec3 ambient = mix(uGroundColor, uSkyColor, hemi);
          vec3 lit = vCol * (ambient + uSunColor * ndl * 0.88);
          vec3 finalCol = mix(lit, vCol * 1.16, clamp(vEmissive, 0.0, 1.0));
          float fogFactor = clamp((vDist - uFogStart) / max(1.0, uFogEnd - uFogStart), 0.0, 0.78);
          finalCol = mix(finalCol, uFogColor, fogFactor);
          gl_FragColor = vec4(finalCol, 1.0);
        }
      `;

      const compile = (type, src) => {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        return sh;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
      gl.linkProgram(prog);
      gl.useProgram(prog);

      this.prog = prog;
      this.loc = {
        aPos: gl.getAttribLocation(prog, 'aPos'),
        aNorm: gl.getAttribLocation(prog, 'aNorm'),
        aCol: gl.getAttribLocation(prog, 'aCol'),
        aEmissive: gl.getAttribLocation(prog, 'aEmissive'),
        uViewProj: gl.getUniformLocation(prog, 'uViewProj'),
        uSunDir: gl.getUniformLocation(prog, 'uSunDir'),
        uSunColor: gl.getUniformLocation(prog, 'uSunColor'),
        uSkyColor: gl.getUniformLocation(prog, 'uSkyColor'),
        uGroundColor: gl.getUniformLocation(prog, 'uGroundColor'),
        uFogColor: gl.getUniformLocation(prog, 'uFogColor'),
        uFogStart: gl.getUniformLocation(prog, 'uFogStart'),
        uFogEnd: gl.getUniformLocation(prog, 'uFogEnd')
      };

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.CULL_FACE);
      this.dynBuf = gl.createBuffer();
    }

    _bindAttribs() {
      const gl = this.gl;
      const stride = STRIDE_FLOATS * 4;
      gl.enableVertexAttribArray(this.loc.aPos);
      gl.vertexAttribPointer(this.loc.aPos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(this.loc.aNorm);
      gl.vertexAttribPointer(this.loc.aNorm, 3, gl.FLOAT, false, stride, 12);
      gl.enableVertexAttribArray(this.loc.aCol);
      gl.vertexAttribPointer(this.loc.aCol, 3, gl.FLOAT, false, stride, 24);
      gl.enableVertexAttribArray(this.loc.aEmissive);
      gl.vertexAttribPointer(this.loc.aEmissive, 1, gl.FLOAT, false, stride, 36);
    }

    renderFrame(viewProj, light, batch) {
      if (!this.isWebGL) { this._renderFallback2D(viewProj, light, batch); return; }
      const gl = this.gl;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(light.fog[0], light.fog[1], light.fog[2], 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(this.loc.uViewProj, false, viewProj);
      gl.uniform3fv(this.loc.uSunDir, light.sunDir);
      gl.uniform3fv(this.loc.uSunColor, light.sunColor);
      gl.uniform3fv(this.loc.uSkyColor, light.skyColor);
      gl.uniform3fv(this.loc.uGroundColor, light.groundColor);
      gl.uniform3fv(this.loc.uFogColor, light.fog);
      gl.uniform1f(this.loc.uFogStart, 145.0);
      gl.uniform1f(this.loc.uFogEnd, 350.0);

      if (batch && batch.vertCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBuf);
        gl.bufferData(gl.ARRAY_BUFFER, batch.data.subarray(0, batch.vertCount * STRIDE_FLOATS), gl.DYNAMIC_DRAW);
        this._bindAttribs();
        gl.drawArrays(gl.TRIANGLES, 0, batch.vertCount);
      }
    }

    _renderFallback2D(viewProj, light, batch) {
      const ctx = this.ctx2d;
      if (!ctx || !batch) return;
      const w = this.canvas.width, h = this.canvas.height;
      ctx.fillStyle = `rgb(${Math.round(light.fog[0]*255)},${Math.round(light.fog[1]*255)},${Math.round(light.fog[2]*255)})`;
      ctx.fillRect(0, 0, w, h);
      const Math3D = NS.Math3D;
      const d = batch.data;
      const tris = [];
      for (let i = 0; i < batch.vertCount; i += 3) {
        const o0 = i * STRIDE_FLOATS, o1 = (i + 1) * STRIDE_FLOATS, o2 = (i + 2) * STRIDE_FLOATS;
        const p0 = Math3D.projectToScreen([d[o0], d[o0+1], d[o0+2]], viewProj, w, h);
        const p1 = Math3D.projectToScreen([d[o1], d[o1+1], d[o1+2]], viewProj, w, h);
        const p2 = Math3D.projectToScreen([d[o2], d[o2+1], d[o2+2]], viewProj, w, h);
        if (!p0 || !p1 || !p2) continue;
        const shade = Math.max(0.4, 0.58 + d[o0+4] * 0.42);
        tris.push({
          p0, p1, p2, z: (p0.w + p1.w + p2.w) * 0.333,
          col: `rgb(${Math.min(255, Math.round(d[o0+6]*255*shade))},${Math.min(255, Math.round(d[o0+7]*255*shade))},${Math.min(255, Math.round(d[o0+8]*255*shade))})`
        });
      }
      tris.sort((a, b) => b.z - a.z);
      for (let i = 0; i < tris.length; i++) {
        const t = tris[i];
        ctx.fillStyle = t.col;
        ctx.beginPath();
        ctx.moveTo(t.p0.x, t.p0.y); ctx.lineTo(t.p1.x, t.p1.y); ctx.lineTo(t.p2.x, t.p2.y);
        ctx.closePath(); ctx.fill();
      }
    }
  }

  NS.MeshBatch = MeshBatch;
  NS.WebGLEngine = WebGLEngine;
})(window);
