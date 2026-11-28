import * as THREE from "three";

const NS = "http://www.w3.org/2000/svg";

/**
 * 3D Acupoint Screen-Space Picker & Live Floating Callout Leader Line:
 * - Projects acupoint anchors from meridians3d.json into live screen coordinates
 * - Front-first hit test (<18px radius) prioritizing front-facing & active-meridian acupoints
 * - Renders an SVG animated leader line + concentric pulsing target ring + floating tag
 */
export class AcupointPicker {
  constructor(bodyRenderer, camera, calloutSvgEl, ziwuData) {
    this.bodyRenderer = bodyRenderer;
    this.camera = camera;
    this.svg = calloutSvgEl;
    this.ziwu = ziwuData;
    this.selectedAnchor = null;
    this.hoveredAnchor = null;

    this._vWorld = new THREE.Vector3();
    this._vProj = new THREE.Vector3();
    this._vCenter = new THREE.Vector3();
    this._vNormal = new THREE.Vector3();
    this._vToCam = new THREE.Vector3();
    this._buildCalloutSVG();
  }

  _buildCalloutSVG() {
    this.svg.innerHTML = "";
    const g = document.createElementNS(NS, "g");
    g.setAttribute("class", "acu-callout");
    g.style.display = "none";

    const pulseRing = document.createElementNS(NS, "circle");
    pulseRing.setAttribute("class", "acu-pulse");
    pulseRing.setAttribute("r", "14");

    const coreRing = document.createElementNS(NS, "circle");
    coreRing.setAttribute("class", "acu-ring");
    coreRing.setAttribute("r", "6.5");

    const coreDot = document.createElementNS(NS, "circle");
    coreDot.setAttribute("class", "acu-dot");
    coreDot.setAttribute("r", "2.8");

    const line = document.createElementNS(NS, "polyline");
    line.setAttribute("class", "acu-leader");

    const box = document.createElementNS(NS, "g");
    box.setAttribute("class", "acu-tag");

    const rect = document.createElementNS(NS, "rect");
    rect.setAttribute("class", "acu-tag-bg");
    rect.setAttribute("rx", "10");
    rect.setAttribute("height", "50");

    const nameEl = document.createElementNS(NS, "text");
    nameEl.setAttribute("class", "acu-tag-name serif");

    const subEl = document.createElementNS(NS, "text");
    subEl.setAttribute("class", "acu-tag-sub thin");

    box.append(rect, nameEl, subEl);
    g.append(pulseRing, coreRing, coreDot, line, box);
    this.svg.appendChild(g);

    this.els = { g, pulseRing, coreRing, coreDot, line, box, rect, nameEl, subEl };
  }

  projectAnchor(anchor, W, H) {
    this._vWorld.copy(anchor.localPos).applyMatrix4(this.bodyRenderer.body.matrixWorld);
    this._vProj.copy(this._vWorld).project(this.camera);
    if (this._vProj.z < -1 || this._vProj.z > 1) return null;

    const sx = (this._vProj.x * 0.5 + 0.5) * W;
    const sy = (-this._vProj.y * 0.5 + 0.5) * H;

    // Estimate outward normal from body centerline at same Y height (in world space)
    this._vCenter.set(0, anchor.localPos.y, 0).applyMatrix4(this.bodyRenderer.body.matrixWorld);
    this._vNormal.subVectors(this._vWorld, this._vCenter);
    if (this._vNormal.lengthSq() < 1e-4) this._vNormal.set(0, 0, 1);
    else this._vNormal.normalize();

    this._vToCam.subVectors(this.camera.position, this._vWorld).normalize();
    const frontDot = this._vNormal.dot(this._vToCam);

    return { sx, sy, ndcZ: this._vProj.z, frontDot };
  }

  /**
   * Pick the nearest acupoint within 18px screen distance (front-facing prioritized).
   */
  pickAt(clientX, clientY, W, H, maxDistPx = 18) {
    this.bodyRenderer.body.updateMatrixWorld(true);
    const candidates = this.bodyRenderer.getPickableAnchors();
    const activeMeridian = this.bodyRenderer.activeKey;

    let best = null;
    let bestScore = Infinity;

    for (const anchor of candidates) {
      const p = this.projectAnchor(anchor, W, H);
      if (!p) continue;
      const d = Math.hypot(p.sx - clientX, p.sy - clientY);
      if (d > maxDistPx) continue;

      // Front-first & active-meridian-first scoring
      const isFront = p.frontDot >= -0.15;
      const isActive = anchor.meridian === activeMeridian;
      const hasRichInfo = !!anchor.info;
      const score =
        d +
        (isFront ? 0 : 28) +
        (isActive ? 0 : 8) +
        (hasRichInfo ? 0 : 6) +
        p.ndcZ * 4;

      if (score < bestScore) {
        bestScore = score;
        best = anchor;
      }
    }
    return best;
  }

  setSelected(anchor) {
    this.selectedAnchor = anchor || null;
    this.bodyRenderer.setSelectedAcupoint(this.selectedAnchor);
    if (!this.selectedAnchor) {
      this.els.g.style.display = "none";
      return;
    }
    const info = this.selectedAnchor.info;
    const mInfo = this.ziwu.meridians[this.selectedAnchor.meridian];
    const title = info ? `${info.name}  ${info.code}` : this.selectedAnchor.code;
    const sub = info
      ? `${mInfo ? mInfo.short : this.selectedAnchor.meridian} · ${info.category}`
      : mInfo
      ? mInfo.name
      : this.selectedAnchor.meridian;

    this.els.nameEl.textContent = title;
    this.els.subEl.textContent = sub;

    const estW = Math.max(152, Math.max(title.length * 14, sub.length * 9.5) + 34);
    this.els.rect.setAttribute("width", String(Math.round(estW)));
    this._boxW = Math.round(estW);
    this.els.g.style.display = "block";
  }

  updateOverlay(W, H, panelLeftX) {
    if (!this.selectedAnchor) return;
    this.svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    Object.assign(this.svg.style, { width: W + "px", height: H + "px" });

    this.bodyRenderer.body.updateMatrixWorld(true);
    const p = this.projectAnchor(this.selectedAnchor, W, H);
    if (!p) {
      this.els.g.style.display = "none";
      return;
    }
    this.els.g.style.display = "block";

    const sx = p.sx;
    const sy = p.sy;
    this.els.pulseRing.setAttribute("cx", sx.toFixed(1));
    this.els.pulseRing.setAttribute("cy", sy.toFixed(1));
    this.els.coreRing.setAttribute("cx", sx.toFixed(1));
    this.els.coreRing.setAttribute("cy", sy.toFixed(1));
    this.els.coreDot.setAttribute("cx", sx.toFixed(1));
    this.els.coreDot.setAttribute("cy", sy.toFixed(1));

    const bw = this._boxW || 168;
    const bh = 50;
    const maxRight = (panelLeftX || W) - 18;
    const goRight = sx + 52 + bw < maxRight;
    const dir = goRight ? 1 : -1;
    const elbowX = sx + dir * 34;
    const elbowY = Math.max(82, Math.min(H - 68, sy - 28));
    const endX = elbowX + dir * 26;

    this.els.line.setAttribute(
      "points",
      `${sx.toFixed(1)},${sy.toFixed(1)} ${elbowX.toFixed(1)},${elbowY.toFixed(1)} ${endX.toFixed(1)},${elbowY.toFixed(1)}`
    );

    const bx = goRight ? endX : endX - bw;
    const by = elbowY - bh / 2;
    this.els.box.setAttribute("transform", `translate(${bx.toFixed(1)} ${by.toFixed(1)})`);
    this.els.nameEl.setAttribute("x", "14");
    this.els.nameEl.setAttribute("y", "22");
    this.els.subEl.setAttribute("x", "14");
    this.els.subEl.setAttribute("y", "40");
  }
}
