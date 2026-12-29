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
      this.distance = 88;
      this.yaw = 0.52;
      this.pitch = 0.88;

      this.goalTarget = this.target.clone();
      this.goalDistance = this.distance;
      this.goalYaw = this.yaw;
      this.goalPitch = this.pitch;

      this.minDistance = 4.5;
      this.maxDistance = 420;
      this.panLimit = 45;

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

    setWorldScale(isMega) {
      if (isMega) {
        this.minDistance = 12;
        this.maxDistance = 16500;
        this.panLimit = 9000;
        this.camera.near = 3.0;
        this.camera.far = 48000;
      } else {
        this.minDistance = 4.5;
        this.maxDistance = 420;
        this.panLimit = 95;
        this.camera.near = 1.2;
        this.camera.far = 4000;
      }
      this.camera.updateProjectionMatrix();
    }

    setPreset(preset) {
      this.autoOrbit = false;
      // --- Scene 4: V4.2 20km Planet Forest 6-Tier Dual-Factor LOD Presets ---
      if (preset === 'lod0_view' || preset === 'grass_micro') {
        this.goalTarget.set(26.0, 2.0, 32.0);
        this.goalDistance = 58;
        this.goalYaw = 0.48;
        this.goalPitch = 0.46;
      } else if (preset === 'lod1_view' || preset === 'grass_close') {
        this.goalTarget.set(0, 2.0, 0);
        this.goalDistance = 195;
        this.goalYaw = 0.45;
        this.goalPitch = 0.62;
      } else if (preset === 'lod2_view' || preset === 'grass_city') {
        this.goalTarget.set(0, 0, 0);
        this.goalDistance = 390;
        this.goalYaw = 0.48;
        this.goalPitch = 0.68;
      } else if (preset === 'lod3_view') {
        this.goalTarget.set(0, 0, 0);
        this.goalDistance = 780;
        this.goalYaw = 0.50;
        this.goalPitch = 0.70;
      } else if (preset === 'lod4_view' || preset === 'grass_region') {
        this.goalTarget.set(0, 0, 0);
        this.goalDistance = 1650;
        this.goalYaw = 0.52;
        this.goalPitch = 0.72;
      } else if (preset === 'lod5_view') {
        this.goalTarget.set(0, 0, 0);
        this.goalDistance = 3600;
        this.goalYaw = 0.54;
        this.goalPitch = 0.74;
      } else if (preset === 'planet_view' || preset === 'grass_20km') {
        this.goalTarget.set(0, 0, 0);
        this.goalDistance = 12800;
        this.goalYaw = 0.55;
        this.goalPitch = 0.78;
      }
      // --- Scene 3: Barcelona Modern-Medieval City (V1.4) ---
      else if (preset === 'bcn_overview') {
        this.goalTarget.set(4.0, 2.0, 2.0);
        this.goalDistance = 152;
        this.goalYaw = -0.14;
        this.goalPitch = 0.98;
      } else if (preset === 'bcn_square') {
        this.goalTarget.set(-14.0, 3.0, 3.0);
        this.goalDistance = 64;
        this.goalYaw = -0.16;
        this.goalPitch = 0.86;
      } else if (preset === 'bcn_cathedral') {
        this.goalTarget.set(32.0, 6.5, -22.0);
        this.goalDistance = 62;
        this.goalYaw = 0.45;
        this.goalPitch = 0.62;
      } else if (preset === 'bcn_street') {
        this.goalTarget.set(10.0, 4.5, -6.0);
        this.goalDistance = 40;
        this.goalYaw = 0.32;
        this.goalPitch = 0.38;
      } else if (preset === 'bcn_canal') {
        this.goalTarget.set(6.0, 2.0, 62.0);
        this.goalDistance = 94;
        this.goalYaw = 0.22;
        this.goalPitch = 0.72;
      }
      // --- Scene 2: Walled Dual-Plaza Town (V1.3) ---
      else if (preset === 'gate') {
        this.goalTarget.set(-1.0, 1.5, 34.0);
        this.goalDistance = 86;
        this.goalYaw = 0.04;
        this.goalPitch = 0.94;
      } else if (preset === 'plaza') {
        this.goalTarget.set(4.5, 1.2, -3.5);
        this.goalDistance = 82;
        this.goalYaw = 0.02;
        this.goalPitch = 1.12;
      } else if (preset === 'overview') {
        this.goalTarget.set(0.0, 1.5, 4.0);
        this.goalDistance = 136;
        this.goalYaw = 0.16;
        this.goalPitch = 1.02;
      } else if (preset === 'gate_close') {
        this.goalTarget.set(0.0, 4.0, 47.0);
        this.goalDistance = 30;
        this.goalYaw = 0.22;
        this.goalPitch = 0.44;
      } else if (preset === 'street') {
        this.goalTarget.set(0.0, 3.0, 6.0);
        this.goalDistance = 30;
        this.goalYaw = 0.24;
        this.goalPitch = 0.36;
      }
      // --- Scene 1: Classic Medieval Village (V1.2) ---
      else if (preset === 'classic_overview') {
        this.goalTarget.set(-1.5, 1.5, 1.0);
        this.goalDistance = 78;
        this.goalYaw = 0.42;
        this.goalPitch = 0.86;
      } else if (preset === 'classic_castle') {
        this.goalTarget.set(-10.5, 4.5, 3.5);
        this.goalDistance = 26;
        this.goalYaw = 0.68;
        this.goalPitch = 0.62;
      } else if (preset === 'classic_road') {
        this.goalTarget.set(4.5, 0.8, 3.8);
        this.goalDistance = 22;
        this.goalYaw = 0.45;
        this.goalPitch = 0.78;
      } else if (preset === 'classic_forest') {
        this.goalTarget.set(5.5, 4.2, -35.0);
        this.goalDistance = 28;
        this.goalYaw = 0.25;
        this.goalPitch = 0.46;
      } else if (preset === 'classic_watchtower') {
        this.goalTarget.set(19.0, 6.2, -19.5);
        this.goalDistance = 25.5;
        this.goalYaw = -0.35;
        this.goalPitch = 0.62;
      }
      // --- Orbit ---
      else if (preset === 'orbit') {
        if (this.maxDistance > 1000) {
          this.goalDistance = Math.max(400, Math.min(8000, this.goalDistance));
        } else {
          this.goalDistance = Math.max(70, Math.min(140, this.goalDistance));
        }
        this.goalPitch = 0.76;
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
      if (maxDim > 1000) {
        this.goalTarget.set(0, 0, 0);
        this.goalDistance = 1650;
        this.goalYaw = 0.52;
        this.goalPitch = 0.68;
      } else {
        const dist = Math.max(6.5, Math.min(72, (maxDim / (2 * Math.tan(fovRad * 0.5))) * 1.55));
        this.goalTarget.set(center.x, Math.max(0.8, center.y), center.z);
        this.goalDistance = dist;
        this.goalYaw = 0.62;
        this.goalPitch = 0.44;
      }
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
      const groundY = (this.panLimit > 1000 && window.MedievalAssets && window.MedievalAssets.sampleMegaGrassHeight)
        ? window.MedievalAssets.sampleMegaGrassHeight(x, z)
        : 0;
      this.camera.position.set(x, Math.max(groundY + 1.2, y), z);
      this.camera.lookAt(this.target);
      if (window.MedievalAssets && window.MedievalAssets.updateMegaGrassFocus) {
        window.MedievalAssets.updateMegaGrassFocus(this.target.x, this.target.z);
      }
    }

    _panBy(dx, dy) {
      const panSpeed = this.distance * 0.0018;
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      this.goalTarget.addScaledVector(right, -dx * panSpeed);
      this.goalTarget.addScaledVector(forward, dy * panSpeed);
      this.goalTarget.x = Math.max(-this.panLimit, Math.min(this.panLimit, this.goalTarget.x));
      this.goalTarget.z = Math.max(-this.panLimit, Math.min(this.panLimit, this.goalTarget.z));
      if (this.panLimit > 1000 && window.MedievalAssets && window.MedievalAssets.sampleMegaGrassHeight) {
        this.goalTarget.y = window.MedievalAssets.sampleMegaGrassHeight(this.goalTarget.x, this.goalTarget.z);
      }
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
