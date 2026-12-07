(function (global) {
  'use strict';
  const NS = (global.EraPCB = global.EraPCB || {});

  const Math3D = {
    clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; },
    sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; },
    dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
    cross(a, b) {
      return [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0]
      ];
    },
    normalize(a) {
      const l = Math.hypot(a[0], a[1], a[2]) || 1;
      return [a[0] / l, a[1] / l, a[2] / l];
    },
    mat4Identity() {
      const m = new Float32Array(16);
      m[0] = m[5] = m[10] = m[15] = 1;
      return m;
    },
    mat4Multiply(a, b) {
      const out = new Float32Array(16);
      for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 4; r++) {
          out[c * 4 + r] =
            a[0 * 4 + r] * b[c * 4 + 0] +
            a[1 * 4 + r] * b[c * 4 + 1] +
            a[2 * 4 + r] * b[c * 4 + 2] +
            a[3 * 4 + r] * b[c * 4 + 3];
        }
      }
      return out;
    },
    mat4Perspective(fovRad, aspect, near, far) {
      const f = 1.0 / Math.tan(fovRad * 0.5);
      const nf = 1.0 / (near - far);
      const m = new Float32Array(16);
      m[0] = f / aspect; m[5] = f; m[10] = (far + near) * nf; m[11] = -1; m[14] = 2 * far * near * nf;
      return m;
    },
    mat4LookAt(eye, target, up) {
      const z = Math3D.normalize(Math3D.sub(eye, target));
      const x = Math3D.normalize(Math3D.cross(up, z));
      const y = Math3D.cross(z, x);
      const m = new Float32Array(16);
      m[0] = x[0]; m[4] = x[1]; m[8] = x[2];  m[12] = -Math3D.dot(x, eye);
      m[1] = y[0]; m[5] = y[1]; m[9] = y[2];  m[13] = -Math3D.dot(y, eye);
      m[2] = z[0]; m[6] = z[1]; m[10] = z[2]; m[14] = -Math3D.dot(z, eye);
      m[3] = 0;    m[7] = 0;    m[11] = 0;    m[15] = 1;
      return m;
    },
    mat4Invert(m) {
      const inv = new Float32Array(16);
      inv[0] = m[5]*m[10]*m[15] - m[5]*m[11]*m[14] - m[9]*m[6]*m[15] + m[9]*m[7]*m[14] + m[13]*m[6]*m[11] - m[13]*m[7]*m[10];
      inv[4] = -m[4]*m[10]*m[15] + m[4]*m[11]*m[14] + m[8]*m[6]*m[15] - m[8]*m[7]*m[14] - m[12]*m[6]*m[11] + m[12]*m[7]*m[10];
      inv[8] = m[4]*m[9]*m[15] - m[4]*m[11]*m[13] - m[8]*m[5]*m[15] + m[8]*m[7]*m[13] + m[12]*m[5]*m[11] - m[12]*m[7]*m[9];
      inv[12] = -m[4]*m[9]*m[14] + m[4]*m[10]*m[13] + m[8]*m[5]*m[14] - m[8]*m[6]*m[13] - m[12]*m[5]*m[10] + m[12]*m[6]*m[9];
      inv[1] = -m[1]*m[10]*m[15] + m[1]*m[11]*m[14] + m[9]*m[2]*m[15] - m[9]*m[3]*m[14] - m[13]*m[2]*m[11] + m[13]*m[3]*m[10];
      inv[5] = m[0]*m[10]*m[15] - m[0]*m[11]*m[14] - m[8]*m[2]*m[15] + m[8]*m[3]*m[14] + m[12]*m[2]*m[11] - m[12]*m[3]*m[10];
      inv[9] = -m[0]*m[9]*m[15] + m[0]*m[11]*m[13] + m[8]*m[1]*m[15] - m[8]*m[3]*m[13] - m[12]*m[1]*m[11] + m[12]*m[3]*m[9];
      inv[13] = m[0]*m[9]*m[14] - m[0]*m[10]*m[13] - m[8]*m[1]*m[14] + m[8]*m[2]*m[13] + m[12]*m[1]*m[10] - m[12]*m[2]*m[9];
      inv[2] = m[1]*m[6]*m[15] - m[1]*m[7]*m[14] - m[5]*m[2]*m[15] + m[5]*m[3]*m[14] + m[13]*m[2]*m[7] - m[13]*m[3]*m[6];
      inv[6] = -m[0]*m[6]*m[15] + m[0]*m[7]*m[14] + m[4]*m[2]*m[15] - m[4]*m[3]*m[14] - m[12]*m[2]*m[7] + m[12]*m[3]*m[6];
      inv[10] = m[0]*m[5]*m[15] - m[0]*m[7]*m[13] - m[4]*m[1]*m[15] + m[4]*m[3]*m[13] + m[12]*m[1]*m[7] - m[12]*m[3]*m[5];
      inv[14] = -m[0]*m[5]*m[14] + m[0]*m[6]*m[13] + m[4]*m[1]*m[14] - m[4]*m[2]*m[13] - m[12]*m[1]*m[6] + m[12]*m[2]*m[5];
      inv[3] = -m[1]*m[6]*m[11] + m[1]*m[7]*m[10] + m[5]*m[2]*m[11] - m[5]*m[3]*m[10] - m[9]*m[2]*m[7] + m[9]*m[3]*m[6];
      inv[7] = m[0]*m[6]*m[11] - m[0]*m[7]*m[10] - m[4]*m[2]*m[11] + m[4]*m[3]*m[10] + m[8]*m[2]*m[7] - m[8]*m[3]*m[6];
      inv[11] = -m[0]*m[5]*m[11] + m[0]*m[7]*m[9] + m[4]*m[1]*m[11] - m[4]*m[3]*m[9] - m[8]*m[1]*m[7] + m[8]*m[3]*m[5];
      inv[15] = m[0]*m[5]*m[10] - m[0]*m[6]*m[9] - m[4]*m[1]*m[10] + m[4]*m[2]*m[9] + m[8]*m[1]*m[6] - m[8]*m[2]*m[5];
      let det = m[0]*inv[0] + m[1]*inv[4] + m[2]*inv[8] + m[3]*inv[12];
      if (Math.abs(det) < 1e-8) return Math3D.mat4Identity();
      det = 1.0 / det;
      for (let i = 0; i < 16; i++) inv[i] *= det;
      return inv;
    },
    transformVec4(m, v) {
      return [
        m[0]*v[0] + m[4]*v[1] + m[8]*v[2] + m[12]*v[3],
        m[1]*v[0] + m[5]*v[1] + m[9]*v[2] + m[13]*v[3],
        m[2]*v[0] + m[6]*v[1] + m[10]*v[2] + m[14]*v[3],
        m[3]*v[0] + m[7]*v[1] + m[11]*v[2] + m[15]*v[3]
      ];
    },
    projectToScreen(pos, viewProj, width, height) {
      const clip = Math3D.transformVec4(viewProj, [pos[0], pos[1], pos[2], 1]);
      if (clip[3] <= 0.05) return null;
      const ndcX = clip[0] / clip[3], ndcY = clip[1] / clip[3], ndcZ = clip[2] / clip[3];
      if (ndcZ < -1 || ndcZ > 1.05) return null;
      return { x: (ndcX * 0.5 + 0.5) * width, y: (1 - (ndcY * 0.5 + 0.5)) * height, depth: ndcZ, w: clip[3] };
    },
    screenToRay(sx, sy, width, height, invViewProj) {
      const ndcX = (sx / width) * 2 - 1, ndcY = 1 - (sy / height) * 2;
      const nearP = Math3D.transformVec4(invViewProj, [ndcX, ndcY, -1, 1]);
      const farP = Math3D.transformVec4(invViewProj, [ndcX, ndcY, 1, 1]);
      const origin = [nearP[0]/nearP[3], nearP[1]/nearP[3], nearP[2]/nearP[3]];
      const far = [farP[0]/farP[3], farP[1]/farP[3], farP[2]/farP[3]];
      return { origin, dir: Math3D.normalize(Math3D.sub(far, origin)) };
    },
    samplePolyline(points, t) {
      if (!points || points.length === 0) return { x: 0, y: 0, z: 0, angle: 0 };
      if (points.length === 1) return { x: points[0].x, y: points[0].y, z: points[0].z, angle: 0 };
      const ct = Math3D.clamp(t, 0, 1);
      let total = 0;
      const segs = [];
      for (let i = 0; i < points.length - 1; i++) {
        const dx = points[i + 1].x - points[i].x, dy = points[i + 1].y - points[i].y, dz = points[i + 1].z - points[i].z;
        const d = Math.hypot(dx, dy, dz);
        segs.push({ d, dx, dy, dz });
        total += d;
      }
      let target = ct * total;
      for (let i = 0; i < segs.length; i++) {
        if (target <= segs[i].d || i === segs.length - 1) {
          const lt = segs[i].d > 1e-5 ? Math3D.clamp(target / segs[i].d, 0, 1) : 0;
          const p0 = points[i], p1 = points[i + 1];
          return {
            x: p0.x + (p1.x - p0.x) * lt,
            y: p0.y + (p1.y - p0.y) * lt,
            z: p0.z + (p1.z - p0.z) * lt,
            angle: Math.atan2(segs[i].dx, segs[i].dz)
          };
        }
        target -= segs[i].d;
      }
      const last = points[points.length - 1];
      return { x: last.x, y: last.y, z: last.z, angle: 0 };
    },
    polylineLength(points) {
      let total = 0;
      for (let i = 0; i < points.length - 1; i++) {
        total += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
      }
      return total;
    }
  };

  NS.Math3D = Math3D;
})(window);
