/**
 * @file js/park_poly_editor.js
 * @description Interactive 2D Top-Down Arbitrary Polygon Editor (PC Mouse + Mobile Touch)
 *   - Drag vertices to reshape park boundary in real time
 *   - Click edge midpoints (+) to insert new vertices (make L-shapes, C-shapes, curved river strips)
 *   - Right-click or double-tap a vertex to remove it (min 3 vertices)
 *   - Visualizes LIC (Largest Inscribed Circle), secondary pockets, area ㎡, and self-intersection warnings
 */
(function (global) {
  'use strict';

  const ParkLab = (global.ParkLab = global.ParkLab || {});
  const P = ParkLab.Poly;

  class ParkPolyEditor {
    constructor(canvas, onChange) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.onChange = onChange;
      this.points = []; // [{x, z}] in 3D meters
      this.lic = null;
      this.invalid = false;
      this.viewHalfM = 58;
      this.dragIdx = -1;
      this.hoverIdx = -1;
      this.hoverMidIdx = -1;
      this.lastTapTime = 0;
      this.lastTapIdx = -1;

      this._resize();
      this._bindEvents();
      window.addEventListener('resize', () => this._resize());
      if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(() => this._resize()).observe(this.canvas);
      }
    }

    _resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
        this.canvas.width = w * dpr;
        this.canvas.height = h * dpr;
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      this.w = w;
      this.h = h;
      this.scale = Math.min(w, h) / (this.viewHalfM * 2);
      this.draw();
    }

    _autoFitView() {
      if (this.points.length < 3) return;
      const bb = P.polyBounds(this.points);
      const maxExtent = Math.max(Math.abs(bb.minX), Math.abs(bb.maxX), Math.abs(bb.minZ), Math.abs(bb.maxZ), 26);
      this.viewHalfM = Math.max(36, Math.ceil((maxExtent * 1.24) / 10) * 10);
      if (this.w && this.h) this.scale = Math.min(this.w, this.h) / (this.viewHalfM * 2);
    }

    worldToScreen(p) {
      return {
        x: this.w * 0.5 + p.x * this.scale,
        y: this.h * 0.5 + p.z * this.scale, // +Z down on top-down map
      };
    }

    screenToWorld(sx, sy) {
      const lim = this.viewHalfM - 2;
      const clamp = (v) => Math.max(-lim, Math.min(lim, v));
      const snap = (v) => Math.round(v);
      return {
        x: snap(clamp((sx - this.w * 0.5) / this.scale)),
        z: snap(clamp((sy - this.h * 0.5) / this.scale)),
      };
    }

    setPoints(pts, trigger) {
      this.points = pts.map((p) => ({ x: p.x, z: p.z }));
      this.invalid = P.isSelfIntersecting(this.points);
      this.lic = this.invalid ? null : P.findLIC(this.points);
      this._autoFitView();
      this._resize();
      this.draw();
      if (trigger && this.onChange) this.onChange(this.points, this.invalid);
    }

    _getPointerPos(ev) {
      const rect = this.canvas.getBoundingClientRect();
      const t = (ev.touches && ev.touches.length)
        ? ev.touches[0]
        : ((ev.changedTouches && ev.changedTouches.length) ? ev.changedTouches[0] : ev);
      return { x: t.clientX - rect.left, y: t.clientY - rect.top };
    }

    _hitTest(sx, sy, isTouch) {
      const vRadius = isTouch ? 24 : 13;
      const mRadius = isTouch ? 18 : 10;
      let vIdx = -1, bestVD = vRadius;
      for (let i = 0; i < this.points.length; i++) {
        const sp = this.worldToScreen(this.points[i]);
        const d = Math.hypot(sx - sp.x, sy - sp.y);
        if (d <= bestVD) { bestVD = d; vIdx = i; }
      }
      let mIdx = -1, bestMD = mRadius;
      if (vIdx === -1) {
        for (let i = 0; i < this.points.length; i++) {
          const a = this.points[i], b = this.points[(i + 1) % this.points.length];
          const sm = this.worldToScreen({ x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 });
          const d = Math.hypot(sx - sm.x, sy - sm.y);
          if (d <= bestMD) { bestMD = d; mIdx = i; }
        }
      }
      return { vIdx, mIdx };
    }

    _bindEvents() {
      const c = this.canvas;
      const onDown = (ev) => {
        const isTouch = ev.type.startsWith('touch');
        this._resize();
        const { x, y } = this._getPointerPos(ev);
        const { vIdx, mIdx } = this._hitTest(x, y, isTouch);
        if (vIdx !== -1) {
          ev.preventDefault();
          ev.stopPropagation();
          const now = Date.now();
          if (vIdx === this.lastTapIdx && now - this.lastTapTime < 340 && this.points.length > 3) {
            this.points.splice(vIdx, 1);
            this.lastTapIdx = -1;
            this._emit();
            return;
          }
          this.lastTapTime = now;
          this.lastTapIdx = vIdx;
          this.dragIdx = vIdx;
          this.draw();
        } else if (mIdx !== -1) {
          ev.preventDefault();
          ev.stopPropagation();
          const a = this.points[mIdx], b = this.points[(mIdx + 1) % this.points.length];
          const np = { x: Math.round((a.x + b.x) * 0.5), z: Math.round((a.z + b.z) * 0.5) };
          this.points.splice(mIdx + 1, 0, np);
          this.dragIdx = mIdx + 1;
          this._emit();
        }
      };

      const onMove = (ev) => {
        if (this.dragIdx !== -1) {
          ev.preventDefault();
          ev.stopPropagation();
          const { x, y } = this._getPointerPos(ev);
          this.points[this.dragIdx] = this.screenToWorld(x, y);
          this._emit();
        } else if (!ev.type.startsWith('touch')) {
          const { x, y } = this._getPointerPos(ev);
          const { vIdx, mIdx } = this._hitTest(x, y, false);
          if (vIdx !== this.hoverIdx || mIdx !== this.hoverMidIdx) {
            this.hoverIdx = vIdx;
            this.hoverMidIdx = mIdx;
            c.style.cursor = vIdx !== -1 ? 'grab' : (mIdx !== -1 ? 'copy' : 'default');
            this.draw();
          }
        }
      };

      const onUp = () => {
        if (this.dragIdx !== -1) {
          this.dragIdx = -1;
          this.draw();
        }
      };

      c.addEventListener('mousedown', onDown);
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      c.addEventListener('touchstart', onDown, { passive: false });
      window.addEventListener('touchmove', onMove, { passive: false });
      window.addEventListener('touchend', onUp);
      window.addEventListener('touchcancel', onUp);

      c.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        const { x, y } = this._getPointerPos(ev);
        const { vIdx } = this._hitTest(x, y, false);
        if (vIdx !== -1 && this.points.length > 3) {
          this.points.splice(vIdx, 1);
          this._emit();
        }
      });
    }

    _emit() {
      this.invalid = P.isSelfIntersecting(this.points);
      this.lic = this.invalid ? null : P.findLIC(this.points);
      this.draw();
      if (this.onChange) this.onChange(this.points, this.invalid);
    }

    draw() {
      const ctx = this.ctx;
      const w = this.w, h = this.h;
      if (!w || !h) return;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#0b141e';
      ctx.fillRect(0, 0, w, h);

      // 10m grid lines
      const step = 10;
      ctx.lineWidth = 1;
      for (let m = -60; m <= 60; m += step) {
        const sx = this.worldToScreen({ x: m, z: 0 }).x;
        const sy = this.worldToScreen({ x: 0, z: m }).y;
        ctx.strokeStyle = m === 0 ? 'rgba(148,163,184,0.32)' : 'rgba(148,163,184,0.09)';
        ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy); ctx.stroke();
      }

      if (this.points.length < 3) return;

      // Polygon fill & border
      ctx.beginPath();
      this.points.forEach((p, i) => {
        const sp = this.worldToScreen(p);
        if (i === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.closePath();
      ctx.fillStyle = this.invalid ? 'rgba(239, 68, 68, 0.25)' : 'rgba(52, 211, 153, 0.20)';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = this.invalid ? '#ef4444' : '#34d399';
      ctx.stroke();

      // LIC dashed circle (shows core lake/plaza/rockery adaptive anchor!)
      if (this.lic && !this.invalid) {
        const sc = this.worldToScreen({ x: this.lic.cx, z: this.lic.cz });
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, Math.max(2, this.lic.r * this.scale), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Edge midpoint (+) handles & lengths
      ctx.font = '9.5px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < this.points.length; i++) {
        const a = this.points[i], b = this.points[(i + 1) % this.points.length];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        const sm = this.worldToScreen({ x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5 });

        ctx.beginPath();
        ctx.arc(sm.x, sm.y, this.hoverMidIdx === i ? 6 : 4, 0, Math.PI * 2);
        ctx.fillStyle = this.hoverMidIdx === i ? '#f97316' : 'rgba(148, 163, 184, 0.45)';
        ctx.fill();

        const sa = this.worldToScreen(a), sb = this.worldToScreen(b);
        const edx = sb.x - sa.x, edy = sb.y - sa.y;
        const el = Math.hypot(edx, edy) || 1;
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`${len.toFixed(0)}m`, sm.x + (-edy / el) * 11, sm.y + (edx / el) * 11);
      }

      // Vertex drag handles
      this.points.forEach((p, i) => {
        const sp = this.worldToScreen(p);
        const active = (i === this.dragIdx || i === this.hoverIdx);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, active ? 8.5 : 6.2, 0, Math.PI * 2);
        ctx.fillStyle = active ? '#f97316' : '#34d399';
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = '#0f172a';
        ctx.stroke();
      });

      const area = Math.round(P.polyArea(this.points));
      ctx.textAlign = 'left';
      ctx.fillStyle = this.invalid ? '#f87171' : '#6ee7b7';
      ctx.fillText(
        this.invalid ? '⚠ 边线自交！请拖开交叉顶点' : `面积 ${area}㎡ · ${this.points.length}顶点 · 蓝虚圆=核心景观区`,
        8, h - 10
      );
    }
  }

  ParkLab.PolyEditor = ParkPolyEditor;
})(typeof window !== 'undefined' ? window : globalThis);
