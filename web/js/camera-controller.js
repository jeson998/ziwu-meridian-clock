import * as THREE from "three";

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function easeOutCubic(t) {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

function shortestAngleDelta(from, to) {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

/**
 * v0.3.0 Smart Meridian Yaw & Cinematic 3D Camera Controller:
 * - Smart Meridian Viewing Angle (optimalYaw per meridian, e.g. 158° rear-3/4 for Bladder BL)
 * - Default App Mode: Smart Fixed Angle + ±5° gentle breathing sway (never hides meridian behind back!)
 * - Optional 360° Continuous Orbit Spin toggle (preserved for toolbar & wallpaper mode)
 * - Smooth cubic-damped acupoint macro focus & panorama reset to current meridian's optimalYaw
 */
export class CameraController {
  constructor(camera, bodyGroup, opts = {}) {
    this.camera = camera;
    this.body = bodyGroup;
    this.fov = opts.fov || 32;
    this.baseElevDeg = opts.elevDeg || 7;
    this.spinPeriod = opts.spin ?? 60;
    this.fixedRotDeg = opts.fixedRotDeg ?? null;

    // Default orbit mode: "smart" (Smart Meridian Yaw + ±5° breathing sway) or "spin" (360° continuous)
    this.orbitMode = opts.autoSpin ? "spin" : "smart";
    this.meridianYaw = THREE.MathUtils.degToRad(opts.initialYawDeg ?? -18);
    this.anchorYaw = this.meridianYaw;
    this.swayTime = 0;

    // Orbit state
    this.yaw = this.meridianYaw;
    this.yawVel = 0;
    this.pitch = THREE.MathUtils.degToRad(this.baseElevDeg);
    this.pitchVel = 0;
    this.zoom = 1.0;
    this.targetZoom = 1.0;
    this.lookTarget = new THREE.Vector3(0, 0, 0);
    this.desiredLookTarget = new THREE.Vector3(0, 0, 0);

    // Base layout distance computed by fitLayout()
    this.baseDist = 60;
    this.viewW = innerWidth;
    this.viewH = innerHeight;
    this.cx = innerWidth / 2;
    this.cy = innerHeight / 2;
    this.layoutR = 320;
    this.currentDist = 60;

    // Interaction / macro animation state
    this.dragging = false;
    this.pointerDownX = 0;
    this.pointerDownY = 0;
    this.lastX = 0;
    this.lastY = 0;
    this.dragTravel = 0;
    this.autoSpin = this.orbitMode === "spin";
    this.isMacroFocused = false;
    this.lastInteractMs = performance.now();

    this.tween = null;
    this._onInteract = opts.onInteract || (() => {});
  }

  notifyInteraction() {
    this.lastInteractMs = performance.now();
    this._onInteract();
  }

  isHighRefreshNeeded(nowMs = performance.now()) {
    if (this.dragging || this.tween) return true;
    if (Math.abs(this.yawVel) > 0.002 || Math.abs(this.pitchVel) > 0.002) return true;
    if (Math.abs(this.targetZoom - this.zoom) > 0.002) return true;
    if (this.lookTarget.distanceToSquared(this.desiredLookTarget) > 1e-4) return true;
    return nowMs - this.lastInteractMs < 2000;
  }

  fitLayout(W, H, cx, cy, Rr) {
    this.viewW = W;
    this.viewH = H;
    this.cx = cx;
    this.cy = cy;
    this.layoutR = Rr;
    const k = 16.28 / (Rr * 1.60);
    const vis = H * k;
    this.baseDist = (vis / 2) / Math.tan(THREE.MathUtils.degToRad(this.fov / 2));
    this.camera.aspect = W / Math.max(1, H);
    this._applyCameraTransform();
  }

  setSpinPeriod(seconds, forceAutoSpin = false) {
    this.spinPeriod = Math.max(0, Number(seconds) || 0);
    if (this.spinPeriod === 0) {
      this.orbitMode = "smart";
      this.autoSpin = false;
    } else if (forceAutoSpin) {
      this.orbitMode = "spin";
      this.autoSpin = true;
    }
    this.notifyInteraction();
  }

  toggleAutoSpin() {
    if (this.orbitMode === "spin") {
      this.orbitMode = "smart";
      this.autoSpin = false;
      this.anchorYaw = this.yaw;
      this.swayTime = 0;
    } else {
      if (this.spinPeriod <= 0) this.spinPeriod = 60;
      this.orbitMode = "spin";
      this.autoSpin = true;
    }
    this.notifyInteraction();
    return this.autoSpin;
  }

  /**
   * Smoothly turns the 3D body to the optimal viewing orientation for the active meridian.
   * Respects fixedRotDeg, macro close-up, and continuous 360° spin unless force=true (e.g. Replay).
   */
  setMeridianYaw(deg, instant = false, force = false) {
    const target = THREE.MathUtils.degToRad(deg);
    this.meridianYaw = target;
    if (this.fixedRotDeg !== null) return;
    if (!force && (this.isMacroFocused || this.orbitMode === "spin")) return;

    this.anchorYaw = target;
    this.swayTime = 0;
    this.yawVel = 0;

    if (instant) {
      this.tween = null;
      this.yaw = target;
      this._applyCameraTransform();
      return;
    }

    const delta = shortestAngleDelta(this.yaw, target);
    if (Math.abs(delta) < 0.01 && Math.abs(this.zoom - 1.0) < 0.01) return;

    this.tween = {
      startMs: performance.now(),
      durationMs: 760,
      fromYaw: this.yaw,
      deltaYaw: delta,
      fromPitch: this.pitch,
      toPitch: THREE.MathUtils.degToRad(this.baseElevDeg),
      fromZoom: this.zoom,
      toZoom: force ? 1.0 : this.targetZoom,
      fromLook: this.lookTarget.clone(),
      toLook: force ? new THREE.Vector3(0, 0, 0) : this.desiredLookTarget.clone(),
    };
    if (force) {
      this.isMacroFocused = false;
      this.targetZoom = 1.0;
      this.desiredLookTarget.set(0, 0, 0);
    }
    this.notifyInteraction();
  }

  focusAcupoint(localPos, surfaceNormal = null, instant = false) {
    const worldY = localPos.y + this.body.position.y;
    const worldX = localPos.x;
    const worldZ = localPos.z;

    const nx = surfaceNormal ? surfaceNormal.x : 0;
    const nz = surfaceNormal ? surfaceNormal.z : (worldZ >= -0.02 ? 1 : -1);

    let targetYaw = 0;
    if (nz >= 0.25) {
      targetYaw = worldX >= 0 ? -0.30 : 0.30;
    } else if (nz <= -0.25) {
      targetYaw = Math.PI + (worldX >= 0 ? 0.32 : -0.32);
    } else {
      const raw = -Math.atan2(nx, nz);
      targetYaw = clamp(raw, -1.20, 1.20);
    }

    const cosY = Math.cos(targetYaw);
    const sinY = Math.sin(targetYaw);
    const wx = worldX * cosY + worldZ * sinY;
    const wz = -worldX * sinY + worldZ * cosY;

    const isArm = Math.abs(worldX) > 1.7 && worldY < 2.5 && worldY > -4.5;
    const toLook = new THREE.Vector3(
      wx * (isArm ? 1.06 : 1.02),
      clamp(worldY - (isArm ? 0.28 : 0.05), -8.2, 8.2),
      wz
    );
    const toZoom = 0.18;
    const toPitch = THREE.MathUtils.degToRad(clamp(worldY * 0.35 + 3.0, -5, 12));

    this.orbitMode = "smart";
    this.autoSpin = false;
    this.fixedRotDeg = null;
    this.isMacroFocused = true;
    this.yawVel = 0;
    this.pitchVel = 0;

    if (instant) {
      this.tween = null;
      this.yaw = targetYaw;
      this.anchorYaw = targetYaw;
      this.pitch = toPitch;
      this.zoom = toZoom;
      this.targetZoom = toZoom;
      this.lookTarget.copy(toLook);
      this.desiredLookTarget.copy(toLook);
      this._applyCameraTransform();
      return;
    }

    this.tween = {
      startMs: performance.now(),
      durationMs: 860,
      fromYaw: this.yaw,
      deltaYaw: shortestAngleDelta(this.yaw, targetYaw),
      fromPitch: this.pitch,
      toPitch,
      fromZoom: this.zoom,
      toZoom,
      fromLook: this.lookTarget.clone(),
      toLook,
    };
    this.anchorYaw = targetYaw;
    this.targetZoom = toZoom;
    this.desiredLookTarget.copy(toLook);
    this.notifyInteraction();
  }

  resetView(instant = false) {
    this.isMacroFocused = false;
    const toYaw = this.fixedRotDeg !== null ? THREE.MathUtils.degToRad(this.fixedRotDeg) : this.meridianYaw;
    const toPitch = THREE.MathUtils.degToRad(this.baseElevDeg);
    const toZoom = 1.0;
    const toLook = new THREE.Vector3(0, 0, 0);

    this.anchorYaw = toYaw;
    this.swayTime = 0;
    this.yawVel = 0;
    this.pitchVel = 0;

    if (instant) {
      this.tween = null;
      this.yaw = toYaw;
      this.pitch = toPitch;
      this.zoom = toZoom;
      this.targetZoom = toZoom;
      this.lookTarget.copy(toLook);
      this.desiredLookTarget.copy(toLook);
      this._applyCameraTransform();
      return;
    }

    this.tween = {
      startMs: performance.now(),
      durationMs: 720,
      fromYaw: this.yaw,
      deltaYaw: shortestAngleDelta(this.yaw, toYaw),
      fromPitch: this.pitch,
      toPitch,
      fromZoom: this.zoom,
      toZoom,
      fromLook: this.lookTarget.clone(),
      toLook,
    };
    this.targetZoom = toZoom;
    this.desiredLookTarget.copy(toLook);
    this.notifyInteraction();
  }

  attachDOM(canvas, onTap) {
    canvas.style.cursor = "grab";

    const onDown = (e) => {
      if (e.button !== 0) return;
      this.dragging = true;
      this.pointerDownX = this.lastX = e.clientX;
      this.pointerDownY = this.lastY = e.clientY;
      this.dragTravel = 0;
      this.tween = null;
      canvas.style.cursor = "grabbing";
      canvas.setPointerCapture?.(e.pointerId);
      this.notifyInteraction();
    };

    const onMove = (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.dragTravel += Math.hypot(dx, dy);

      if (this.dragTravel > 4) {
        if (this.orbitMode === "spin") {
          this.orbitMode = "smart";
          this.autoSpin = false;
        }
        const speed = 0.0068 * Math.sqrt(this.zoom);
        this.yaw += dx * speed;
        this.anchorYaw = this.yaw;
        this.swayTime = 0;
        this.yawVel = dx * speed * 0.85;
        this.pitch = clamp(this.pitch + dy * 0.0042, -0.34, 0.50);
        this.pitchVel = dy * 0.0042 * 0.45;
        this.notifyInteraction();
      }
    };

    const onUp = (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      canvas.style.cursor = "grab";
      try {
        canvas.releasePointerCapture?.(e.pointerId);
      } catch (_) {}
      if (this.dragTravel < 6 && onTap) {
        onTap(e.clientX, e.clientY);
      }
      this.notifyInteraction();
    };

    const onWheel = (e) => {
      e.preventDefault();
      this.tween = null;
      const factor = Math.exp(e.deltaY * 0.0011);
      this.targetZoom = clamp(this.targetZoom * factor, 0.24, 1.38);
      this.notifyInteraction();
    };

    const onDblClick = (e) => {
      if (e.target === canvas) {
        this.resetView(false);
      }
    };

    canvas.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("dblclick", onDblClick);
  }

  update(dt, nowMs = performance.now()) {
    const safeDt = Math.min(0.1, Math.max(0.001, dt));

    if (this.fixedRotDeg !== null) {
      this.yaw = THREE.MathUtils.degToRad(this.fixedRotDeg);
    } else if (this.tween) {
      const p = clamp((nowMs - this.tween.startMs) / this.tween.durationMs, 0, 1);
      const e = easeOutCubic(p);
      this.yaw = this.tween.fromYaw + this.tween.deltaYaw * e;
      this.pitch = THREE.MathUtils.lerp(this.tween.fromPitch, this.tween.toPitch, e);
      this.zoom = THREE.MathUtils.lerp(this.tween.fromZoom, this.tween.toZoom, e);
      this.lookTarget.lerpVectors(this.tween.fromLook, this.tween.toLook, e);
      if (p >= 1) {
        this.tween = null;
        this.anchorYaw = this.yaw;
        this.swayTime = 0;
      }
    } else {
      if (!this.dragging) {
        const damp = Math.pow(0.06, safeDt);
        if (Math.abs(this.yawVel) > 0.0006) {
          this.yaw += this.yawVel;
          this.anchorYaw = this.yaw;
          this.swayTime = 0;
        }
        this.yawVel *= damp;
        this.pitch = clamp(this.pitch + this.pitchVel, -0.34, 0.50);
        this.pitchVel *= damp;

        if (this.orbitMode === "spin" && this.spinPeriod > 0 && Math.abs(this.yawVel) < 0.001) {
          const frontSlow = 1.0 - 0.22 * Math.cos(this.yaw);
          this.yaw += (TAU / this.spinPeriod) * frontSlow * safeDt;
          this.anchorYaw = this.yaw;
        } else if (this.orbitMode === "smart" && !this.isMacroFocused && Math.abs(this.yawVel) < 0.001) {
          // Gentle ±5° breathing sway around the optimal viewing yaw (14s meditative cycle)
          this.swayTime += safeDt;
          const sway = Math.sin(this.swayTime * (TAU / 14.0)) * THREE.MathUtils.degToRad(5.0);
          const target = this.anchorYaw + sway;
          this.yaw += shortestAngleDelta(this.yaw, target) * (1 - Math.exp(-3.2 * safeDt));
        }
      }

      const lerpAlpha = 1 - Math.exp(-10 * safeDt);
      this.zoom += (this.targetZoom - this.zoom) * lerpAlpha;
      this.lookTarget.lerp(this.desiredLookTarget, lerpAlpha);
    }

    this._applyCameraTransform();
  }

  _applyCameraTransform() {
    this.body.rotation.y = this.yaw;

    const dist = this.baseDist * this.zoom;
    this.currentDist = dist;

    const cy = Math.cos(this.pitch);
    const sy = Math.sin(this.pitch);
    this.camera.position.set(
      this.lookTarget.x,
      this.lookTarget.y + dist * sy,
      this.lookTarget.z + dist * cy
    );
    this.camera.lookAt(this.lookTarget);

    this.camera.near = Math.max(0.2, dist - 22);
    this.camera.far = dist + 68;

    const ox = this.viewW / 2 - this.cx;
    const oy = this.viewH / 2 - this.cy;
    this.camera.setViewOffset(this.viewW, this.viewH, ox, oy, this.viewW, this.viewH);
    this.camera.updateProjectionMatrix();
  }
}
