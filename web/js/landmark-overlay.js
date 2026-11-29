import * as THREE from "three";
import { BEATS } from "./meridian-topology.js";

const NS = "http://www.w3.org/2000/svg";

/**
 * Lightweight 3D-Projected Landmark Guidance Tags (起 / ★要穴 / 止)
 * - Strictly recycles 3 HTML buttons + 3 SVG leader lines (zero per-frame DOM creation!)
 * - Positions tags via GPU-composited `transform: translate3d(x, y, 0)` (zero layout reflow!)
 * - Automatic bilateral camera-facing selection + column collision solver (zero overlap!)
 * - Dynamically illuminates the active landmark as the Primary Qi Surge reaches it
 */
export class LandmarkOverlay {
  constructor(bodyRenderer, camera, containerEl, linesSvgEl, onClickAcupoint) {
    this.bodyRenderer = bodyRenderer;
    this.camera = camera;
    this.container = containerEl;
    this.svg = linesSvgEl;
    this.onClickAcupoint = onClickAcupoint;

    this.enabled = true;
    this.lastKey = null;
    this._vWorld = new THREE.Vector3();
    this._vProj = new THREE.Vector3();
    this._vCenter = new THREE.Vector3();
    this._vNormal = new THREE.Vector3();
    this._vToCam = new THREE.Vector3();
    this._preferredSide = { start: 1, featured: 1, end: 1 };
    this._lastRects = [];

    this._buildElements();
  }

  _buildElements() {
    this.container.innerHTML = "";
    this.svg.innerHTML = "";

    this.items = {};
    const defs = [
      { id: "start", badge: "起", cls: "lm-start" },
      { id: "featured", badge: "★", cls: "lm-feat" },
      { id: "end", badge: "止", cls: "lm-end" },
    ];

    for (const d of defs) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `lm-tag ${d.cls}`;
      btn.style.display = "none";
      btn.innerHTML = `<em class="lm-badge">${d.badge}</em><span class="lm-name serif">—</span>`;
      btn.addEventListener("click", () => {
        const code = btn.dataset.code;
        if (code && this.onClickAcupoint) this.onClickAcupoint(code);
      });
      this.container.appendChild(btn);

      const line = document.createElementNS(NS, "polyline");
      line.setAttribute("class", `lm-line ${d.cls}`);
      line.style.display = "none";
      const dot = document.createElementNS(NS, "circle");
      dot.setAttribute("class", `lm-dot ${d.cls}`);
      dot.setAttribute("r", "2.6");
      dot.style.display = "none";
      this.svg.append(line, dot);

      this.items[d.id] = {
        btn,
        nameEl: btn.querySelector(".lm-name"),
        line,
        dot,
        estW: 92,
      };
    }
  }

  setEnabled(flag) {
    this.enabled = !!flag;
    if (!this.enabled) this.hideAll();
  }

  hideAll() {
    this._lastRects = [];
    for (const it of Object.values(this.items)) {
      it.btn.style.display = "none";
      it.line.style.display = "none";
      it.dot.style.display = "none";
    }
  }

  _project(anchor, W, H) {
    this._vWorld.copy(anchor.localPos).applyMatrix4(this.bodyRenderer.body.matrixWorld);
    this._vProj.copy(this._vWorld).project(this.camera);
    if (this._vProj.z < -1 || this._vProj.z > 1) return null;

    const sx = (this._vProj.x * 0.5 + 0.5) * W;
    const sy = (-this._vProj.y * 0.5 + 0.5) * H;

    this._vCenter.set(0, anchor.localPos.y, 0).applyMatrix4(this.bodyRenderer.body.matrixWorld);
    this._vNormal.subVectors(this._vWorld, this._vCenter);
    if (this._vNormal.lengthSq() < 1e-4) this._vNormal.set(0, 0, 1);
    else this._vNormal.normalize();
    this._vToCam.subVectors(this.camera.position, this._vWorld).normalize();
    const frontDot = this._vNormal.dot(this._vToCam);

    return { sx, sy, frontDot, anchor };
  }

  _pickBestInstance(id, list, W, H) {
    if (!list || !list.length) return null;
    const projected = list.map((a) => this._project(a, W, H)).filter(Boolean);
    if (!projected.length) return null;
    if (projected.length === 1) return projected[0];

    // Hysteresis prevents side-flip jitter during gentle ±5° breathing sway
    const pref = this._preferredSide[id] || 1;
    let best = projected[0];
    let bestScore = -Infinity;
    for (const p of projected) {
      const score = p.frontDot + (p.anchor.side === pref ? 0.16 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    this._preferredSide[id] = best.anchor.side;
    return best;
  }

  update(layout, cycleU, suppressed = false) {
    if (!this.enabled || suppressed || layout.isWidget) {
      this.hideAll();
      return;
    }

    const lm = this.bodyRenderer.getActiveLandmarks();
    if (!lm) {
      this.hideAll();
      return;
    }

    // Update label text ONLY when active meridian changes
    if (lm.key !== this.lastKey) {
      this.lastKey = lm.key;
      const texts = {
        start: { code: lm.meta.startCode, text: lm.meta.startName },
        featured: { code: lm.featuredCode, text: lm.featuredName },
        end: { code: lm.meta.endCode, text: lm.meta.endName },
      };
      for (const [id, info] of Object.entries(texts)) {
        const it = this.items[id];
        it.btn.dataset.code = info.code || "";
        it.nameEl.textContent = info.text || info.code || "—";
        it.estW = Math.max(76, 36 + (info.text || "").length * 13);
      }
    }

    const W = layout.W;
    const H = layout.H;
    this.svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    Object.assign(this.svg.style, { width: W + "px", height: H + "px" });
    this.bodyRenderer.body.updateMatrixWorld();

    const picks = [
      { id: "start", proj: this._pickBestInstance("start", lm.start, W, H) },
      { id: "featured", proj: this._pickBestInstance("featured", lm.featured, W, H) },
      { id: "end", proj: this._pickBestInstance("end", lm.end, W, H) },
    ];

    const cometU =
      cycleU < BEATS.ORIGIN_END
        ? 0.0
        : cycleU > BEATS.FLOW_END
        ? 1.0
        : (cycleU - BEATS.ORIGIN_END) / (BEATS.FLOW_END - BEATS.ORIGIN_END);

    // Safe inner stage boundaries (keeps tags away from top world switcher, preview banner, footer, right panel, and dial orbs)
    const minY = Math.max(94, layout.topSafe || 94);
    const maxY = Math.max(minY + 120, H - Math.max(114, (layout.botSafe || 104) + 10));
    const stageLeft = Math.max(18, layout.cx - layout.Rr * 0.78);
    const stageRight = Math.min((layout.panelLeft || W) - 18, layout.cx + layout.Rr * 0.78);
    const tagH = 27;

    const placed = [];
    for (const item of picks) {
      const it = this.items[item.id];
      if (!item.proj) {
        it.btn.style.display = "none";
        it.line.style.display = "none";
        it.dot.style.display = "none";
        continue;
      }

      const { sx, sy, anchor } = item.proj;
      const bw = it.estW;
      // Place tag on the outward side from the body centerline (cx)
      const goRight = sx >= layout.cx - 4;
      const dir = goRight ? 1 : -1;
      const lead = Math.max(36, Math.min(62, layout.Rr * 0.16));

      let tx = goRight ? sx + lead : sx - lead - bw;
      tx = Math.max(stageLeft, Math.min(stageRight - bw, tx));
      let ty = Math.max(minY, Math.min(maxY - tagH, sy - tagH * 0.5));

      // Determine live resonance highlight state for this landmark
      let lit = false;
      if (item.id === "start") {
        lit = cycleU < 0.24;
      } else if (item.id === "featured") {
        const hitU = anchor.hitU ?? 0.5;
        lit = cycleU >= BEATS.ORIGIN_END && cycleU <= BEATS.END_HOLD && Math.abs(cometU - hitU) < 0.16;
      } else if (item.id === "end") {
        lit = cycleU >= 0.72;
      }

      placed.push({ id: item.id, it, sx, sy, tx, ty, bw, tagH, goRight, dir, lit });
    }

    // Separate left-side & right-side columns to eliminate any vertical overlap
    const resolveColumn = (group) => {
      if (group.length < 2) return;
      group.sort((a, b) => a.ty - b.ty);
      const minGap = 36;
      for (let pass = 0; pass < 4; pass++) {
        for (let i = 1; i < group.length; i++) {
          const prev = group[i - 1];
          const cur = group[i];
          const overlap = prev.ty + minGap - cur.ty;
          if (overlap > 0) {
            prev.ty = Math.max(minY, prev.ty - overlap * 0.45);
            cur.ty = Math.min(maxY - tagH, prev.ty + minGap);
          }
        }
        // Reverse clamp if pushed past bottom bound
        for (let i = group.length - 1; i >= 1; i--) {
          const cur = group[i];
          const prev = group[i - 1];
          if (cur.ty > maxY - tagH) cur.ty = maxY - tagH;
          if (prev.ty > cur.ty - minGap) prev.ty = Math.max(minY, cur.ty - minGap);
        }
      }
    };

    resolveColumn(placed.filter((p) => !p.goRight));
    resolveColumn(placed.filter((p) => p.goRight));

    this._lastRects = [];
    for (const p of placed) {
      const { it, sx, sy, tx, ty, bw, tagH, goRight, lit } = p;
      it.btn.style.display = "inline-flex";
      it.btn.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
      it.btn.classList.toggle("lit", lit);

      const attachX = goRight ? tx : tx + bw;
      const attachY = ty + tagH * 0.5;
      const elbowX = goRight
        ? Math.max(sx + 10, attachX - 14)
        : Math.min(sx - 10, attachX + 14);

      it.line.style.display = "block";
      it.line.setAttribute(
        "points",
        `${sx.toFixed(1)},${sy.toFixed(1)} ${elbowX.toFixed(1)},${attachY.toFixed(1)} ${attachX.toFixed(1)},${attachY.toFixed(1)}`
      );
      it.line.classList.toggle("lit", lit);

      it.dot.style.display = "block";
      it.dot.setAttribute("cx", sx.toFixed(1));
      it.dot.setAttribute("cy", sy.toFixed(1));
      it.dot.classList.toggle("lit", lit);

      this._lastRects.push({
        id: p.id,
        x: Math.round(tx),
        y: Math.round(ty),
        w: Math.round(bw),
        h: tagH,
        lit,
      });
    }
  }

  getLastRects() {
    return this._lastRects;
  }
}
