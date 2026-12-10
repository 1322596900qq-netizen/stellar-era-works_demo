/**
 * @file rendering3d/camera_3d_controller.js
 * @description 自由视角 3D 相机控制器，严格对齐《星纪工厂》Planet Demo 键位规范：
 *   PC 端：右键拖拽=平移世界 | 中键拖拽=旋转/俯仰 | 滚轮=缩放 | WASD/QE=辅助移动旋转 | 左键点击=地面射线拾取
 *   移动端：单指拖拽=平移 | 双指捏合=缩放 | 双指拖动=旋转/俯仰 | 单指轻点=拾取交互
 */
(function () {
  window.City3D = window.City3D || {};

  class CameraController {
    constructor(camera, domElement, terrain, onGroundClick) {
      this.camera = camera;
      this.dom = domElement;
      this.terrain = terrain;
      this.onGroundClick = onGroundClick || null;

      this.target = new THREE.Vector3(0, 8, 0);
      this.desiredTarget = this.target.clone();
      this.yaw = 0.58;
      this.desiredYaw = 0.58;
      this.pitch = 0.72;        // 弧度：0.18（贴地）~ 1.48（俯瞰）
      this.desiredPitch = 0.72;
      this.distance = 1650;
      this.desiredDist = 1650;

      this.minDist = 160;
      this.maxDist = 8500;
      this.minPitch = 0.22;
      this.maxPitch = 1.48;

      this.enabled = false;
      this.mouseBtn = -1;
      this.lastX = 0;
      this.lastY = 0;
      this.downX = 0;
      this.downY = 0;
      this.keys = new Set();

      this.touches = new Map();
      this.touchMoved = false;
      this.lastPinchDist = 0;
      this.lastTwoCenter = null;

      this._raycaster = new THREE.Raycaster();
      this._groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -5);

      this._bindEvents();
      this.update(1.0);
    }

    setPreset(name) {
      if (name === 'macro') {
        this.desiredDist = 4600;
        this.desiredPitch = 1.18;
      } else if (name === 'iso') {
        this.desiredDist = 1550;
        this.desiredPitch = 0.72;
      } else if (name === 'street') {
        this.desiredDist = 580;
        this.desiredPitch = 0.44;
      } else if (name === 'top') {
        this.desiredDist = 3400;
        this.desiredPitch = 1.46;
      }
    }

    focusWorld(wx, wz, dist) {
      const y = this.terrain ? Math.max(2, this.terrain.sampleElevation(wx, wz)) : 6;
      this.desiredTarget.set(wx, y, wz);
      if (typeof dist === 'number') {
        this.desiredDist = Math.max(this.minDist, Math.min(this.maxDist, dist));
      }
    }

    raycastGround(clientX, clientY) {
      const rect = this.dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      this._raycaster.setFromCamera(ndc, this.camera);

      // 优先与真实 3D 地形网格求交，若无则回退水平面
      if (this.terrain && this.terrain.terrainMesh) {
        const hits = this._raycaster.intersectObject(this.terrain.terrainMesh, false);
        if (hits && hits.length > 0) {
          return hits[0].point;
        }
      }
      const pt = new THREE.Vector3();
      if (this._raycaster.ray.intersectPlane(this._groundPlane, pt)) {
        return pt;
      }
      return null;
    }

    _panByScreenDelta(dx, dy) {
      const scale = Math.max(0.4, this.distance * 0.00135);
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      // 右向量: (cosY, 0, -sinY)，前向量: (-sinY, 0, -cosY)
      const moveX = (-dx * cosY - dy * sinY) * scale;
      const moveZ = (dx * sinY - dy * cosY) * scale;
      this.desiredTarget.x = Math.max(-7200, Math.min(7200, this.desiredTarget.x + moveX));
      this.desiredTarget.z = Math.max(-7200, Math.min(7200, this.desiredTarget.z + moveZ));
    }

    _bindEvents() {
      this._onContextMenu = (e) => {
        if (this.enabled) e.preventDefault();
      };
      this._onMouseDown = (e) => {
        if (!this.enabled) return;
        this.mouseBtn = e.button;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.downX = e.clientX;
        this.downY = e.clientY;
        if (e.button === 1 || e.button === 2) e.preventDefault();
      };
      this._onMouseMove = (e) => {
        if (!this.enabled || this.mouseBtn === -1) return;
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        if (this.mouseBtn === 2) {
          // 右键平移世界
          this._panByScreenDelta(dx, dy);
        } else if (this.mouseBtn === 1) {
          // 中键旋转/俯仰
          this.desiredYaw -= dx * 0.0055;
          this.desiredPitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.desiredPitch + dy * 0.005));
        } else if (this.mouseBtn === 0 && e.shiftKey) {
          // Shift+左键也支持旋转，方便触控板/笔记本用户
          this.desiredYaw -= dx * 0.0055;
          this.desiredPitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.desiredPitch + dy * 0.005));
        }
      };
      this._onMouseUp = (e) => {
        if (!this.enabled) return;
        const distMoved = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
        if (this.mouseBtn === 0 && distMoved < 6 && this.onGroundClick) {
          const hit = this.raycastGround(e.clientX, e.clientY);
          if (hit) this.onGroundClick(hit.x, hit.z, hit.y, e);
        }
        this.mouseBtn = -1;
      };
      this._onWheel = (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        const factor = e.deltaY > 0 ? 1.12 : 0.89;
        this.desiredDist = Math.max(this.minDist, Math.min(this.maxDist, this.desiredDist * factor));
      };
      this._onKeyDown = (e) => {
        if (!this.enabled) return;
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
        this.keys.add(e.code);
      };
      this._onKeyUp = (e) => {
        this.keys.delete(e.code);
      };

      // 移动端触控
      this._onTouchStart = (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        for (const t of e.changedTouches) {
          this.touches.set(t.identifier, { x: t.clientX, y: t.clientY });
        }
        if (this.touches.size === 1) {
          const t = e.touches[0];
          this.downX = t.clientX;
          this.downY = t.clientY;
          this.lastX = t.clientX;
          this.lastY = t.clientY;
          this.touchMoved = false;
        } else if (this.touches.size === 2) {
          const pts = Array.from(this.touches.values());
          this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          this.lastTwoCenter = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
          this.touchMoved = true;
        }
      };
      this._onTouchMove = (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (this.touches.has(t.identifier)) {
            this.touches.set(t.identifier, { x: t.clientX, y: t.clientY });
          }
        }
        if (this.touches.size === 1) {
          const t = e.touches[0];
          const dx = t.clientX - this.lastX;
          const dy = t.clientY - this.lastY;
          this.lastX = t.clientX;
          this.lastY = t.clientY;
          if (Math.hypot(t.clientX - this.downX, t.clientY - this.downY) > 6) this.touchMoved = true;
          this._panByScreenDelta(dx, dy);
        } else if (this.touches.size >= 2) {
          const pts = Array.from(this.touches.values());
          const d = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const center = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
          if (this.lastPinchDist > 10 && d > 10) {
            const ratio = this.lastPinchDist / d;
            this.desiredDist = Math.max(this.minDist, Math.min(this.maxDist, this.desiredDist * ratio));
          }
          if (this.lastTwoCenter) {
            const dx = center.x - this.lastTwoCenter.x;
            const dy = center.y - this.lastTwoCenter.y;
            this.desiredYaw -= dx * 0.006;
            this.desiredPitch = Math.max(this.minPitch, Math.min(this.maxPitch, this.desiredPitch + dy * 0.005));
          }
          this.lastPinchDist = d;
          this.lastTwoCenter = center;
        }
      };
      this._onTouchEnd = (e) => {
        if (!this.enabled) return;
        for (const t of e.changedTouches) {
          this.touches.delete(t.identifier);
        }
        if (this.touches.size === 0 && !this.touchMoved && this.onGroundClick) {
          const hit = this.raycastGround(this.downX, this.downY);
          if (hit) this.onGroundClick(hit.x, hit.z, hit.y, e);
        }
        if (this.touches.size < 2) {
          this.lastPinchDist = 0;
          this.lastTwoCenter = null;
        }
      };

      this.dom.addEventListener('contextmenu', this._onContextMenu);
      this.dom.addEventListener('mousedown', this._onMouseDown);
      window.addEventListener('mousemove', this._onMouseMove);
      window.addEventListener('mouseup', this._onMouseUp);
      this.dom.addEventListener('wheel', this._onWheel, { passive: false });
      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      this.dom.addEventListener('touchstart', this._onTouchStart, { passive: false });
      this.dom.addEventListener('touchmove', this._onTouchMove, { passive: false });
      this.dom.addEventListener('touchend', this._onTouchEnd);
      this.dom.addEventListener('touchcancel', this._onTouchEnd);
    }

    update(dt) {
      // WASD / QE 辅助操控
      if (this.enabled && this.keys.size > 0) {
        const panSpeed = Math.max(180, this.distance * 0.95) * dt;
        const sinY = Math.sin(this.yaw);
        const cosY = Math.cos(this.yaw);
        let fwd = 0, right = 0;
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;
        if (fwd !== 0 || right !== 0) {
          this.desiredTarget.x += (-sinY * fwd + cosY * right) * panSpeed;
          this.desiredTarget.z += (-cosY * fwd - sinY * right) * panSpeed;
          this.desiredTarget.x = Math.max(-7200, Math.min(7200, this.desiredTarget.x));
          this.desiredTarget.z = Math.max(-7200, Math.min(7200, this.desiredTarget.z));
        }
        if (this.keys.has('KeyQ')) this.desiredYaw += 1.4 * dt;
        if (this.keys.has('KeyE')) this.desiredYaw -= 1.4 * dt;
      }

      // 焦点贴合地面高程（水面上保持 y >= 2）
      if (this.terrain) {
        const gY = Math.max(2.0, this.terrain.sampleElevation(this.desiredTarget.x, this.desiredTarget.z));
        this.desiredTarget.y = gY;
      }

      const alpha = Math.min(1, 1 - Math.exp(-10.5 * Math.max(0.001, dt)));
      this.target.lerp(this.desiredTarget, alpha);
      this.yaw += (this.desiredYaw - this.yaw) * alpha;
      this.pitch += (this.desiredPitch - this.pitch) * alpha;
      this.distance += (this.desiredDist - this.distance) * alpha;

      const cosP = Math.cos(this.pitch);
      const sinP = Math.sin(this.pitch);
      const camX = this.target.x + Math.sin(this.yaw) * cosP * this.distance;
      const camZ = this.target.z + Math.cos(this.yaw) * cosP * this.distance;
      let camY = this.target.y + sinP * this.distance;

      // 防止相机穿入地形
      if (this.terrain) {
        const minCamY = Math.max(12, this.terrain.sampleElevation(camX, camZ) + 18);
        if (camY < minCamY) camY = minCamY;
      }

      this.camera.position.set(camX, camY, camZ);
      this.camera.lookAt(this.target);
    }

    dispose() {
      this.dom.removeEventListener('contextmenu', this._onContextMenu);
      this.dom.removeEventListener('mousedown', this._onMouseDown);
      window.removeEventListener('mousemove', this._onMouseMove);
      window.removeEventListener('mouseup', this._onMouseUp);
      this.dom.removeEventListener('wheel', this._onWheel);
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      this.dom.removeEventListener('touchstart', this._onTouchStart);
      this.dom.removeEventListener('touchmove', this._onTouchMove);
      this.dom.removeEventListener('touchend', this._onTouchEnd);
      this.dom.removeEventListener('touchcancel', this._onTouchEnd);
    }
  }

  window.City3D.CameraController = CameraController;
})();
