/**
 * poly_editor.js — 左侧 2D 顶视占地多边形交互画布（已全面适配 PC 鼠标 + Android/iOS 触控）
 * 修复：严格与真实 CSS 尺寸 1:1 同步（绝不拉伸错位）、手指触控命中半径 26px、阻止事件冒泡防误触 3D 旋转。
 */
(function () {
  'use strict';

  window.PolyGen = window.PolyGen || {};

  class PolyEditor {
    constructor(canvas, onChange) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.onChange = onChange;
      this.points = [];
      this.mir = null;
      this.invalid = false;
      this.viewHalfM = 28; // 画布半宽对应 28m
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

    worldToScreen(p) {
      return {
        x: this.w * 0.5 + p.x * this.scale,
        y: this.h * 0.5 - p.y * this.scale,
      };
    }

    screenToWorld(sx, sy) {
      const clamp = (v) => Math.max(-this.viewHalfM + 1.5, Math.min(this.viewHalfM - 1.5, v));
      const snap = (v) => Math.round(v * 2) / 2;
      return {
        x: snap(clamp((sx - this.w * 0.5) / this.scale)),
        y: snap(clamp((this.h * 0.5 - sy) / this.scale)),
      };
    }

    setPoints(pts, trigger = false) {
      this.points = pts.map(p => ({ x: p.x, y: p.y }));
      this.invalid = window.PolyGen.Math.isSelfIntersecting(this.points);
      this._resize();
      this.draw();
      if (trigger && this.onChange) this.onChange(this.points, this.invalid);
    }

    setMIR(mir) {
      this.mir = mir;
      this.draw();
    }

    _getPointerPos(ev) {
      const rect = this.canvas.getBoundingClientRect();
      const t = (ev.touches && ev.touches.length) ? ev.touches[0]
        : ((ev.changedTouches && ev.changedTouches.length) ? ev.changedTouches[0] : ev);
      return { x: t.clientX - rect.left, y: t.clientY - rect.top };
    }

    _hitTest(sx, sy, isTouch = false) {
      const vRadius = isTouch ? 26 : 15;
      const mRadius = isTouch ? 20 : 11;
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
          const sm = this.worldToScreen({ x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 });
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
          const np = { x: Math.round(a.x + b.x) / 2, y: Math.round(a.y + b.y) / 2 };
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
      this.invalid = window.PolyGen.Math.isSelfIntersecting(this.points);
      this.draw();
      if (this.onChange) this.onChange(this.points, this.invalid);
    }

    draw() {
      const ctx = this.ctx;
      const w = this.w, h = this.h;
      if (!w || !h) return;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#0c131d';
      ctx.fillRect(0, 0, w, h);

      // 1. 5m 网格 + 坐标轴
      const step = 5;
      ctx.lineWidth = 1;
      for (let m = -25; m <= 25; m += step) {
        const sx = this.worldToScreen({ x: m, y: 0 }).x;
        const sy = this.worldToScreen({ x: 0, y: m }).y;
        ctx.strokeStyle = m === 0 ? 'rgba(148,163,184,0.32)' : 'rgba(148,163,184,0.10)';
        ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy); ctx.stroke();
      }

      if (this.points.length < 3) return;
      const M = window.PolyGen.Math;

      // 2. 多边形填充
      ctx.beginPath();
      this.points.forEach((p, i) => {
        const sp = this.worldToScreen(p);
        if (i === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.closePath();
      ctx.fillStyle = this.invalid ? 'rgba(239, 68, 68, 0.25)' : 'rgba(56, 189, 248, 0.18)';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = this.invalid ? '#ef4444' : '#38bdf8';
      ctx.stroke();

      // 3. 最大内切矩形 (MIR) 虚线框
      if (this.mir && !this.invalid) {
        const { cx, cy, w: mw, d: md, ux, uy, vx, vy } = this.mir;
        const hw = mw * 0.5, hd = md * 0.5;
        const corners = [
          { x: cx - ux * hw - vx * hd, y: cy - uy * hw - vy * hd },
          { x: cx + ux * hw - vx * hd, y: cy + uy * hw - vy * hd },
          { x: cx + ux * hw + vx * hd, y: cy + uy * hw + vy * hd },
          { x: cx - ux * hw + vx * hd, y: cy - uy * hw + vy * hd },
        ];
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        corners.forEach((p, i) => {
          const sp = this.worldToScreen(p);
          if (i === 0) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      // 4. 边长标签 + 中点加点手柄
      ctx.font = '10px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < this.points.length; i++) {
        const a = this.points[i], b = this.points[(i + 1) % this.points.length];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        const sm = this.worldToScreen({ x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 });

        ctx.beginPath();
        ctx.arc(sm.x, sm.y, this.hoverMidIdx === i ? 6.5 : 4.5, 0, Math.PI * 2);
        ctx.fillStyle = this.hoverMidIdx === i ? '#f97316' : 'rgba(148, 163, 184, 0.48)';
        ctx.fill();

        const sa = this.worldToScreen(a), sb = this.worldToScreen(b);
        const edx = sb.x - sa.x, edy = sb.y - sa.y;
        const el = Math.hypot(edx, edy) || 1;
        const ox = (-edy / el) * 12, oy = (edx / el) * 12;
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`${len.toFixed(1)}m`, sm.x + ox, sm.y + oy);
      }

      // 5. 顶点手柄（更醒目更易拖拽）+ 内角标注
      const ccw = M.ensureCCW(this.points);
      const { innerAngles } = M.analyzePolygonEdges(ccw);
      this.points.forEach((p, i) => {
        const sp = this.worldToScreen(p);
        const isActive = (i === this.dragIdx || i === this.hoverIdx);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, isActive ? 9.5 : 7.0, 0, Math.PI * 2);
        ctx.fillStyle = isActive ? '#f97316' : '#38bdf8';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#0f172a';
        ctx.stroke();

        const deg = Math.round(((innerAngles[i] || 1.57) * 180) / Math.PI);
        ctx.fillStyle = 'rgba(226, 232, 240, 0.80)';
        ctx.fillText(`${deg}°`, sp.x, sp.y - 14);
      });

      const area = Math.round(M.polyArea(this.points));
      ctx.textAlign = 'left';
      ctx.fillStyle = this.invalid ? '#f87171' : '#7dd3fc';
      ctx.fillText(
        this.invalid ? '⚠ 边线自交！请拖开交叉顶点' : `占地: ${area}㎡ · 顶点: ${this.points.length} · 虚线=MIR主塔区`,
        8, h - 10
      );
    }
  }

  window.PolyGen.PolyEditor = PolyEditor;
})();
