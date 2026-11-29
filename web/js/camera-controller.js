import * as THREE from "three";

const TAU = Math.PI * 2;
const ORIGIN_ZERO = new THREE.Vector3(0, 0, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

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
 * v0.4.0 Smart Meridian Yaw & Self-Recentering Cinematic 3D Camera Controller:
 * - Fixes macro-zoom drift: wheel zoom-out smoothly interpolates desiredLookTarget back to (0, 0, 0)
 *   across zoom ∈ [0.24, 0.72], and automatically exits macro focus + notifies main.js at zoom >= 0.72!
 * - Double-click canvas & resetView() cleanly recenter full body and fire onExitMacro().
 * - Dynamically aligns horizontal viewport center to each world's exact unobstructed stage center.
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
    this.macroFocusTarget = null;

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
    this.pinching = false;
    this.activePointers = new Map();
    this.lastPinchDist = 0;
    this._pinchUsed = false;
    this.pointerDownX = 0;
    this.pointerDownY = 0;
    this.lastX = 0;
    this.lastY = 0;
    this.dragTravel = 0;
    this.autoSpin = this.orbitMode === "spin";
    this.isMacroFocused = false;
    this.lastInteractMs = performance.now();
    this.lastWheelMs = 0;

    this.tween = null;
    this._onInteract = opts.onInteract || (() => {});
    this.onExitMacro = opts.onExitMacro || null;
  }

  notifyInteraction() {
    this.lastInteractMs = performance.now();
    this._onInteract();
  }

  isHighRefreshNeeded(nowMs = performance.now()) {
    if (this.dragging || this.pinching || this.tween) return true;
    if (Math.abs(this.yawVel) > 0.002 || Math.abs(this.pitchVel) > 0.002) return true;
    if (Math.abs(this.targetZoom - this.zoom) > 0.002) return true;
    if (this.targetZoom > 1.001) return true;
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

  setYawDeg(deg, instant = true) {
    const rad = THREE.MathUtils.degToRad(deg);
    this.yaw = rad;
    this.anchorYaw = rad;
    this.swayTime = 0;
    this.yawVel = 0;
    if (instant) {
      this.tween = null;
      this._applyCameraTransform();
    }
    this.notifyInteraction();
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
      if (force) {
        this.isMacroFocused = false;
        this.macroFocusTarget = null;
        this.zoom = 1.0;
        this.targetZoom = 1.0;
        this.lookTarget.set(0, 0, 0);
        this.desiredLookTarget.set(0, 0, 0);
      }
      this._applyCameraTransform();
      return;
    }

    const delta = shortestAngleDelta(this.yaw, target);
    if (Math.abs(delta) < 0.01 && Math.abs(this.zoom - 1.0) < 0.01 && !force) return;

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
      this.macroFocusTarget = null;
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
    const toZoom = 0.20;
    const toPitch = THREE.MathUtils.degToRad(clamp(worldY * 0.35 + 3.0, -5, 12));

    this.orbitMode = "smart";
    this.autoSpin = false;
    this.fixedRotDeg = null;
    this.isMacroFocused = true;
    this.macroFocusTarget = toLook.clone();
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
    const wasMacro = this.isMacroFocused;
    this.isMacroFocused = false;
    this.macroFocusTarget = null;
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
      if (wasMacro) this.onExitMacro?.();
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
    if (wasMacro) this.onExitMacro?.();
    this.notifyInteraction();
  }

  /**
   * Shared zoom factor handler for both mouse wheel and 2-finger pinch zoom.
   * Smoothly interpolates desiredLookTarget back to (0, 0, 0) across zoom ∈ [0.24, 0.72]
   * and automatically unlocks macro focus at zoom >= 0.72.
   */
  applyZoomFactor(factor) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    this.tween = null;
    this.lastWheelMs = performance.now();
    // Lock panorama zoom-out ceiling to 1.05 (elastic rebound settles to 1.00 golden framing!)
    this.targetZoom = clamp(this.targetZoom * factor, 0.18, 1.05);

    if (this.isMacroFocused && this.macroFocusTarget) {
      if (this.targetZoom > 0.24) {
        const t = smoothstep(0.24, 0.72, this.targetZoom);
        this.desiredLookTarget.lerpVectors(this.macroFocusTarget, ORIGIN_ZERO, t);
      } else {
        this.desiredLookTarget.copy(this.macroFocusTarget);
      }

      if (this.targetZoom >= 0.72) {
        this.isMacroFocused = false;
        this.macroFocusTarget = null;
        this.desiredLookTarget.set(0, 0, 0);
        this.onExitMacro?.();
      }
    } else if (this.targetZoom >= 0.72 && this.desiredLookTarget.lengthSq() > 1e-6) {
      this.desiredLookTarget.set(0, 0, 0);
    }

    this.notifyInteraction();
  }

  /**
   * Handles wheel zoom with smooth macro-to-panorama recentering.
   * Exposed as a method so both DOM wheel events and automated tests share identical logic.
   */
  applyWheelDelta(deltaY) {
    const factor = Math.exp(deltaY * 0.0011);
    this.applyZoomFactor(factor);
  }

  attachDOM(canvas, onTap) {
    canvas.style.cursor = "grab";

    const getPinchDistance = () => {
      if (this.activePointers.size < 2) return 0;
      const it = this.activePointers.values();
      const a = it.next().value;
      const b = it.next().value;
      return Math.hypot(b.x - a.x, b.y - a.y);
    };

    const onDown = (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        canvas.setPointerCapture?.(e.pointerId);
      } catch (_) {}
      this.tween = null;

      if (this.activePointers.size === 1) {
        this.dragging = true;
        this.pinching = false;
        this._pinchUsed = false;
        this.pointerDownX = this.lastX = e.clientX;
        this.pointerDownY = this.lastY = e.clientY;
        this.dragTravel = 0;
        canvas.style.cursor = "grabbing";
      } else if (this.activePointers.size >= 2) {
        // Enter 2-finger pinch zoom mode (pause single-finger orbit rotation)
        this.dragging = false;
        this.pinching = true;
        this._pinchUsed = true;
        this.yawVel = 0;
        this.pitchVel = 0;
        this.lastPinchDist = getPinchDistance();
      }

      this.notifyInteraction();
    };

    const onMove = (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activePointers.size >= 2) {
        const dist = getPinchDistance();
        if (this.lastPinchDist > 4 && dist > 4) {
          // Spreading fingers (dist > lastPinchDist) zooms in (factor < 1); pinching together zooms out (factor > 1)
          const ratio = clamp(this.lastPinchDist / dist, 0.72, 1.38);
          this.applyZoomFactor(ratio);
        }
        this.lastPinchDist = dist;
        return;
      }

      if (!this.dragging || this.pinching) return;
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
      if (!this.activePointers.has(e.pointerId)) return;
      this.activePointers.delete(e.pointerId);
      try {
        canvas.releasePointerCapture?.(e.pointerId);
      } catch (_) {}

      if (this.activePointers.size < 2) {
        this.pinching = false;
        this.lastPinchDist = 0;
      }

      if (this.activePointers.size === 1) {
        const remaining = this.activePointers.values().next().value;
        this.dragging = true;
        this.lastX = remaining.x;
        this.lastY = remaining.y;
        this.dragTravel = 999; // Suppress tap after a pinch gesture
      } else if (this.activePointers.size === 0) {
        const wasDragging = this.dragging;
        this.dragging = false;
        canvas.style.cursor = "grab";
        if (wasDragging && !this._pinchUsed && e.type === "pointerup" && this.dragTravel < 6 && onTap) {
          onTap(e.clientX, e.clientY);
        }
        this._pinchUsed = false;
      }
      this.notifyInteraction();
    };

    const onWheel = (e) => {
      e.preventDefault();
      this.applyWheelDelta(e.deltaY);
    };

    const onDblClick = (e) => {
      if (e.target === canvas) {
        this.resetView(false);
        this.onExitMacro?.();
      }
    };

    canvas.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("dblclick", onDblClick);
  }

  getState() {
    return {
      zoom: Number(this.zoom.toFixed(4)),
      targetZoom: Number(this.targetZoom.toFixed(4)),
      lookTarget: [
        Number(this.lookTarget.x.toFixed(4)),
        Number(this.lookTarget.y.toFixed(4)),
        Number(this.lookTarget.z.toFixed(4)),
      ],
      desiredLookTarget: [
        Number(this.desiredLookTarget.x.toFixed(4)),
        Number(this.desiredLookTarget.y.toFixed(4)),
        Number(this.desiredLookTarget.z.toFixed(4)),
      ],
      lookTargetLength: Number(this.lookTarget.length().toFixed(4)),
      isMacroFocused: this.isMacroFocused,
      yawDeg: Number(THREE.MathUtils.radToDeg(this.yaw).toFixed(1)),
      stageCenterX: Number(this.cx.toFixed(1)),
      stageCenterY: Number(this.cy.toFixed(1)),
    };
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
      if (!this.dragging && !this.pinching) {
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

      // Elastic rebound: if user wheeled/pinched slightly past 1.00 (up to 1.05), gently settle back to 1.00 golden framing
      if (!this.dragging && !this.pinching && this.targetZoom > 1.0 && nowMs - this.lastWheelMs > 160) {
        this.targetZoom += (1.0 - this.targetZoom) * (1 - Math.exp(-8.5 * safeDt));
        if (Math.abs(this.targetZoom - 1.0) < 0.002) this.targetZoom = 1.0;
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
