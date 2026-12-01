// 统一桌面端（严格匹配 Planet Demo 键位）与移动端触控相机控制器
// 桌面端：右键=平移世界 | 中键=旋转视角 | 滚轮=缩放 | 左键=铺轨/交互
// 移动端：单指拖拽=平移(浏览模式) | 双指捏合=缩放 | 双指拖动=旋转 | 单指轻点=铺轨/选择
window.SteamRail = window.SteamRail || {};

(function () {
  class CameraController {
    constructor(camera, domElement, builder, trainMgr) {
      this.camera = camera;
      this.dom = domElement;
      this.builder = builder;
      this.trainMgr = trainMgr;

      this.target = new THREE.Vector3(0, 2.4, 8);
      this.desiredTarget = this.target.clone();
      this.yaw = 0.0;           // 水平旋转角
      this.pitch = 0.86;        // 俯仰角 (弧度)
      this.distance = 225;      // 相机距离
      this.desiredDist = 225;
      this.desiredPitch = 0.86;
      this.isTopDown = false;

      // 鼠标状态
      this.mouseBtn = -1;
      this.lastX = 0;
      this.lastY = 0;
      this.downX = 0;
      this.downY = 0;

      // 触摸状态
      this.touches = new Map();
      this.touchMoved = false;
      this.lastPinchDist = 0;
      this.lastTwoCenter = null;

      this.bindEvents();
      this.updateCameraTransform(1);
    }

    getNDC(clientX, clientY) {
      const rect = this.dom.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / rect.width) * 2 - 1,
        y: -((clientY - rect.top) / rect.height) * 2 + 1
      };
    }

    bindEvents() {
      this.dom.addEventListener('contextmenu', (e) => e.preventDefault());

      // ===== 鼠标事件（桌面端 Planet Demo 键位）=====
      this.dom.addEventListener('mousedown', (e) => {
        this.mouseBtn = e.button;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.downX = e.clientX;
        this.downY = e.clientY;
      });

      window.addEventListener('mousemove', (e) => {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.lastX = e.clientX;
        this.lastY = e.clientY;

        if (this.mouseBtn === 2) {
          // 右键拖拽：平移世界
          this.trainMgr.followTrainId = null;
          this.panByScreenDelta(dx, dy);
        } else if (this.mouseBtn === 1) {
          // 中键拖拽：旋转视角 (0.22 deg/px 风格平滑手感)
          this.yaw -= dx * 0.0045;
          this.desiredPitch = Math.max(0.32, Math.min(1.48, this.desiredPitch + dy * 0.0042));
        } else if (this.mouseBtn === -1) {
          const ndc = this.getNDC(e.clientX, e.clientY);
          this.builder.onPointerHover(ndc.x, ndc.y);
        }
      });

      window.addEventListener('mouseup', (e) => {
        if (this.mouseBtn === 0) {
          const moveDist = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
          if (moveDist < 8) {
            const ndc = this.getNDC(e.clientX, e.clientY);
            this.builder.onPrimaryTap(ndc.x, ndc.y);
          }
        }
        this.mouseBtn = -1;
      });

      this.dom.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 1.1 : 0.91;
        this.desiredDist = Math.max(38, Math.min(390, this.desiredDist * factor));
      }, { passive: false });

      // ===== 触摸事件（移动端原生手感）=====
      this.dom.addEventListener('touchstart', (e) => {
        e.preventDefault();
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          this.touches.set(t.identifier, { x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY });
        }
        if (this.touches.size === 1) {
          this.touchMoved = false;
        } else if (this.touches.size === 2) {
          const arr = Array.from(this.touches.values());
          this.lastPinchDist = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
          this.lastTwoCenter = { x: (arr[0].x + arr[1].x) * 0.5, y: (arr[0].y + arr[1].y) * 0.5 };
        }
      }, { passive: false });

      this.dom.addEventListener('touchmove', (e) => {
        e.preventDefault();
        if (this.touches.size === 1) {
          const t = e.changedTouches[0];
          const prev = this.touches.get(t.identifier);
          if (!prev) return;
          const dx = t.clientX - prev.x;
          const dy = t.clientY - prev.y;
          prev.x = t.clientX;
          prev.y = t.clientY;
          if (Math.hypot(t.clientX - prev.sx, t.clientY - prev.sy) > 10) {
            this.touchMoved = true;
            this.trainMgr.followTrainId = null;
            this.panByScreenDelta(dx, dy);
          }
        } else if (this.touches.size >= 2) {
          this.touchMoved = true;
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (this.touches.has(t.identifier)) {
              const p = this.touches.get(t.identifier);
              p.x = t.clientX;
              p.y = t.clientY;
            }
          }
          const arr = Array.from(this.touches.values());
          const dist = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
          const center = { x: (arr[0].x + arr[1].x) * 0.5, y: (arr[0].y + arr[1].y) * 0.5 };

          if (this.lastPinchDist > 0) {
            const ratio = this.lastPinchDist / Math.max(10, dist);
            this.desiredDist = Math.max(38, Math.min(390, this.desiredDist * ratio));
          }
          if (this.lastTwoCenter) {
            const cx = center.x - this.lastTwoCenter.x;
            const cy = center.y - this.lastTwoCenter.y;
            this.yaw -= cx * 0.0055;
            this.desiredPitch = Math.max(0.32, Math.min(1.48, this.desiredPitch + cy * 0.0045));
          }
          this.lastPinchDist = dist;
          this.lastTwoCenter = center;
        }
      }, { passive: false });

      this.dom.addEventListener('touchend', (e) => {
        const wasSingle = this.touches.size === 1;
        let tapX = 0, tapY = 0;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          tapX = t.clientX;
          tapY = t.clientY;
          this.touches.delete(t.identifier);
        }
        if (wasSingle && !this.touchMoved) {
          const ndc = this.getNDC(tapX, tapY);
          this.builder.onPrimaryTap(ndc.x, ndc.y);
        }
        if (this.touches.size < 2) {
          this.lastPinchDist = 0;
          this.lastTwoCenter = null;
        }
      });
    }

    panByScreenDelta(dx, dy) {
      const scale = this.distance * 0.00145;
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      // 屏幕右向量 & 前向量映射到 XZ 平面
      this.desiredTarget.x -= (dx * cosY + dy * sinY) * scale;
      this.desiredTarget.z -= (-dx * sinY + dy * cosY) * scale;
      const limit = 215;
      this.desiredTarget.x = Math.max(-limit, Math.min(limit, this.desiredTarget.x));
      this.desiredTarget.z = Math.max(-limit, Math.min(limit, this.desiredTarget.z));
    }

    focusOn(x, z, dist = 105) {
      this.trainMgr.followTrainId = null;
      this.desiredTarget.set(x, 2.4, z);
      this.desiredDist = dist;
    }

    toggleTopDown() {
      this.isTopDown = !this.isTopDown;
      this.desiredPitch = this.isTopDown ? 1.44 : 0.84;
      return this.isTopDown;
    }

    update(dt) {
      if (this.trainMgr.followTrainId) {
        const tr = this.trainMgr.trains.find((t) => t.id === this.trainMgr.followTrainId);
        if (tr) {
          this.desiredTarget.lerp(tr.currentPos, Math.min(1, dt * 6));
          this.desiredDist = Math.min(this.desiredDist, 72);
        }
      }
      this.updateCameraTransform(Math.min(1, dt * 10));
    }

    updateCameraTransform(lerpFactor) {
      this.target.lerp(this.desiredTarget, lerpFactor);
      this.distance += (this.desiredDist - this.distance) * lerpFactor;
      this.pitch += (this.desiredPitch - this.pitch) * lerpFactor;

      const horiz = Math.cos(this.pitch) * this.distance;
      const vert = Math.sin(this.pitch) * this.distance;
      this.camera.position.set(
        this.target.x + Math.sin(this.yaw) * horiz,
        this.target.y + vert,
        this.target.z + Math.cos(this.yaw) * horiz
      );
      this.camera.lookAt(this.target);
    }
  }

  window.SteamRail.CameraController = CameraController;
})();
