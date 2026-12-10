// camera_controller.js (V1.1)
// Standard camera controls (aligned with Steam Train v2.1 / Planet Demo):
// - PC: Right-Drag Pan, Left/Middle-Drag Orbit, Scroll Zoom
// - Mobile: 1-Finger Pan, 2-Finger Pinch Zoom & Rotate
// - Supports both Town Diorama presets and Compendium auto-framing!

window.MedievalAssets = window.MedievalAssets || {};

(function () {
  class DioramaCameraController {
    constructor(camera, domElement) {
      this.camera = camera;
      this.domElement = domElement;

      this.target = new THREE.Vector3(2, 1.5, 2);
      this.distance = 52;
      this.yaw = 0.52;
      this.pitch = 0.88;

      this.goalTarget = this.target.clone();
      this.goalDistance = this.distance;
      this.goalYaw = this.yaw;
      this.goalPitch = this.pitch;

      this.minDistance = 4.5;
      this.maxDistance = 105;

      this.autoOrbit = false;
      this._dragging = false;
      this._dragMode = 'orbit';
      this._lastX = 0;
      this._lastY = 0;
      this._touches = new Map();
      this._prevPinchDist = 0;
      this._prevPinchAngle = 0;

      this._bindEvents();
      this.applyImmediate();
    }

    setPreset(preset) {
      this.autoOrbit = false;
      if (preset === 'overview') {
        this.goalTarget.set(-1.5, 1.5, 1.0);
        this.goalDistance = 82;
        this.goalYaw = 0.42;
        this.goalPitch = 0.86;
      } else if (preset === 'watchtower') {
        this.goalTarget.set(19.0, 6.2, -19.5);
        this.goalDistance = 25.5;
        this.goalYaw = -0.35;
        this.goalPitch = 0.62;
      } else if (preset === 'forest') {
        // Close-up on the new tree.js broadleaf & autumn forest behind north palisade
        this.goalTarget.set(5.5, 4.2, -35.0);
        this.goalDistance = 26.0;
        this.goalYaw = 0.25;
        this.goalPitch = 0.44;
      } else if (preset === 'castle') {
        this.goalTarget.set(-10.5, 4.5, 3.5);
        this.goalDistance = 26;
        this.goalYaw = 0.68;
        this.goalPitch = 0.62;
      } else if (preset === 'road') {
        // Close-up on upgraded noisy grass, feathered dirt road, flagstone junction & lantern
        this.goalTarget.set(4.5, 0.8, 3.8);
        this.goalDistance = 20.5;
        this.goalYaw = 0.45;
        this.goalPitch = 0.78;
      } else if (preset === 'street') {
        this.goalTarget.set(11.5, 2.5, 5.5);
        this.goalDistance = 18;
        this.goalYaw = -0.58;
        this.goalPitch = 0.45;
      } else if (preset === 'orbit') {
        this.goalTarget.set(1.5, 2.0, 0.5);
        this.goalDistance = 48;
        this.goalPitch = 0.72;
        this.autoOrbit = true;
      }
    }

    frameBox(box) {
      this.autoOrbit = false;
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      box.getCenter(center);
      box.getSize(size);
      const maxDim = Math.max(size.x, size.y, size.z, 2.5);
      const fovRad = (this.camera.fov * Math.PI) / 180;
      const dist = Math.max(6.5, Math.min(34, (maxDim / (2 * Math.tan(fovRad * 0.5))) * 1.55));
      this.goalTarget.set(center.x, Math.max(0.8, center.y), center.z);
      this.goalDistance = dist;
      this.goalYaw = 0.62;
      this.goalPitch = 0.44;
    }

    applyImmediate() {
      this.target.copy(this.goalTarget);
      this.distance = this.goalDistance;
      this.yaw = this.goalYaw;
      this.pitch = this.goalPitch;
      this._updateCameraTransform();
    }

    update(dt) {
      if (this.autoOrbit) {
        this.goalYaw += dt * 0.32;
      }
      const k = Math.min(1, dt * 8.5);
      this.target.lerp(this.goalTarget, k);
      this.distance += (this.goalDistance - this.distance) * k;
      this.yaw += (this.goalYaw - this.yaw) * k;
      this.pitch += (this.goalPitch - this.pitch) * k;
      this._updateCameraTransform();
    }

    _updateCameraTransform() {
      const cosP = Math.cos(this.pitch);
      const sinP = Math.sin(this.pitch);
      const x = this.target.x + this.distance * cosP * Math.sin(this.yaw);
      const y = this.target.y + this.distance * sinP;
      const z = this.target.z + this.distance * cosP * Math.cos(this.yaw);
      this.camera.position.set(x, Math.max(1.2, y), z);
      this.camera.lookAt(this.target);
    }

    _panBy(dx, dy) {
      const panSpeed = this.distance * 0.0018;
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      this.goalTarget.addScaledVector(right, -dx * panSpeed);
      this.goalTarget.addScaledVector(forward, dy * panSpeed);
      this.goalTarget.x = Math.max(-45, Math.min(45, this.goalTarget.x));
      this.goalTarget.z = Math.max(-45, Math.min(45, this.goalTarget.z));
    }

    _bindEvents() {
      const el = this.domElement;
      el.addEventListener('contextmenu', (e) => e.preventDefault());

      el.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') {
          this._touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (this._touches.size === 2) {
            const pts = Array.from(this._touches.values());
            this._prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
            this._prevPinchAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
          }
          return;
        }
        this._dragging = true;
        this.autoOrbit = false;
        this._dragMode = e.button === 2 ? 'pan' : 'orbit';
        this._lastX = e.clientX;
        this._lastY = e.clientY;
      });

      window.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') {
          if (!this._touches.has(e.pointerId)) return;
          const prev = this._touches.get(e.pointerId);
          const dx = e.clientX - prev.x;
          const dy = e.clientY - prev.y;
          this._touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
          this.autoOrbit = false;
          if (this._touches.size === 1) {
            this._panBy(dx, dy);
          } else if (this._touches.size === 2) {
            const pts = Array.from(this._touches.values());
            const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
            const ang = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
            if (this._prevPinchDist > 0) {
              const scale = this._prevPinchDist / Math.max(10, dist);
              this.goalDistance = Math.max(this.minDistance, Math.min(this.maxDistance, this.goalDistance * scale));
              let dAng = ang - this._prevPinchAngle;
              if (dAng > Math.PI) dAng -= Math.PI * 2;
              if (dAng < -Math.PI) dAng += Math.PI * 2;
              this.goalYaw -= dAng * 0.85;
            }
            this._prevPinchDist = dist;
            this._prevPinchAngle = ang;
          }
          return;
        }

        if (!this._dragging) return;
        const dx = e.clientX - this._lastX;
        const dy = e.clientY - this._lastY;
        this._lastX = e.clientX;
        this._lastY = e.clientY;

        if (this._dragMode === 'pan') {
          this._panBy(dx, dy);
        } else {
          this.goalYaw -= dx * 0.0065;
          this.goalPitch = Math.max(0.16, Math.min(1.42, this.goalPitch + dy * 0.0055));
        }
      });

      const endPointer = (e) => {
        if (e.pointerType === 'touch') {
          this._touches.delete(e.pointerId);
          this._prevPinchDist = 0;
        } else {
          this._dragging = false;
        }
      };
      window.addEventListener('pointerup', endPointer);
      window.addEventListener('pointercancel', endPointer);

      el.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          const factor = e.deltaY > 0 ? 1.1 : 0.91;
          this.goalDistance = Math.max(this.minDistance, Math.min(this.maxDistance, this.goalDistance * factor));
        },
        { passive: false }
      );
    }
  }

  window.MedievalAssets.DioramaCameraController = DioramaCameraController;
})();
