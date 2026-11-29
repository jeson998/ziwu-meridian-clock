import * as THREE from "three";

const NS = "http://www.w3.org/2000/svg";
const TAU = Math.PI * 2;
const D2R = Math.PI / 180;
export const DIAL_DESIGN_RADIUS = 427;

function createSeededRand(seed = 20261128) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/**
 * Constellation Star-Ring Dial (GPU Particle Scene + Clickable 12-Branch SVG Overlay)
 * Supports all 3 themes (jade / ink / aurora) and responsive compact widget sizing.
 */
export class DialRenderer {
  constructor(svgEl, ziwuData, theme, opts = {}) {
    this.svg = svgEl;
    this.ziwu = ziwuData;
    this.theme = theme;
    this.dpr = opts.dpr || 1.5;
    this.pq = opts.particleScale ?? 0.72;
    this.interactive = opts.interactive ?? true;
    this.onSelectIndex = opts.onSelectIndex || (() => {});

    this.rand = createSeededRand(20261019);
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);

    const order = ziwuData.order;
    const meridians = ziwuData.meridians;
    this.uniforms = {
      uT: { value: 0 },
      uRr: { value: DIAL_DESIGN_RADIUS },
      uS: { value: this.dpr },
      uAct: { value: 0 },
      uHead: { value: 0 },
      uStart: { value: 0 },
      uSec: { value: 0 },
      uCometAlpha: { value: 1.0 },
      uGold: { value: new THREE.Color() },
      uSecCol: { value: new THREE.Color() },
      uRingTint: { value: new THREE.Color() },
      uCols: {
        value: order.map((k) => new THREE.Color(meridians[k].color)),
      },
    };

    this.sv = { nodes: [], act: -1, root: null, tag: null, tagT: null };
    this._buildGPURings();
    this.applyTheme(theme);
  }

  _gauss() {
    let u = 0, v = 0;
    while (!u) u = this.rand();
    while (!v) v = this.rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  }

  _pool(n, fill) {
    const g = new THREE.BufferGeometry();
    const A = {};
    for (let i = 0; i < n; i++) {
      const o = fill(i);
      for (const k in o) {
        (A[k] || (A[k] = [])).push(o[k]);
      }
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    for (const k in A) g.setAttribute(k, new THREE.Float32BufferAttribute(A[k], 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    return g;
  }

  _pointsMat(vsBody) {
    const common = `
      uniform float uT, uRr, uS, uAct, uHead, uStart, uSec, uCometAlpha;
      uniform vec3 uGold, uSecCol, uRingTint;
      uniform vec3 uCols[12];
      varying vec3 vC;
      const float TAU = 6.2831853;
      vec2 polar(float a, float r) { return vec2(sin(a), cos(a)) * r; }
    `;
    const frag = `
      precision highp float;
      varying vec3 vC;
      void main() {
        vec2 d = gl_PointCoord - 0.5;
        float r2 = dot(d, d) * 4.0;
        if (r2 > 1.0) discard;
        float a = exp(-r2 * 5.0) + exp(-r2 * 40.0) * 0.78;
        gl_FragColor = vec4(vC * a, 1.0);
      }
    `;
    return new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: common + vsBody,
      fragmentShader: frag,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }

  _buildGPURings() {
    const pq = this.pq;

    // 1) Main stardust ring + interwoven energy filaments
    const nr = Math.round(28000 * pq);
    const ringGeo = this._pool(nr, (i) => {
      const fr = i / nr;
      const L = fr < 0.281 ? 0 : fr < 0.594 ? 4 : fr < 0.8125 ? 1 : fr < 0.922 ? 2 : 3;
      return {
        aA: this.rand() * TAU,
        aR: this._gauss(),
        aS: this.rand(),
        aZ: L === 1 ? 1.2 + this.rand() * 2.0 : this.rand() < 0.05 ? 3.8 + this.rand() * 2.8 : 1.1 + this.rand() * 1.9,
        aK: this.rand(),
        aL: L,
        aF: Math.floor(this.rand() * 7),
      };
    });
    this.scene.add(
      new THREE.Points(
        ringGeo,
        this._pointsMat(`
          attribute float aA, aR, aS, aZ, aK, aL, aF;
          void main() {
            float spd = aL < 0.5 ? 0.018 : aL < 1.5 ? 0.009 : aL < 2.5 ? -0.013 : aL < 3.5 ? 0.006 : 0.015;
            float ang = aA + uT * spd * (aL > 3.5 ? 1.0 : (0.7 + 0.6 * aS));
            float w = aL < 0.5 ? 6.5 : aL < 1.5 ? 28.0 : aL < 2.5 ? 3.4 : aL < 3.5 ? 2.1 : 1.1;
            float base = aL < 2.5 || aL > 3.5 ? (aL < 1.5 || aL > 3.5 ? uRr : uRr * 0.86) : uRr + 44.0;
            float r;
            if (aL > 3.5) {
              float k = 4.0 + aF, ph = aF * 1.7;
              r = base + sin(ang * k + ph + uT * (0.24 + aF * 0.05)) * (4.8 + aF * 1.5)
                       + sin(ang * (k * 2.3) + ph * 2.0 + uT * 0.36) * 2.2 + aR * w;
            } else {
              r = base + aR * w + sin(uT * (0.4 + aK) + aK * 50.0) * w * 0.24 + sin(ang * 9.0 + uT * 0.25 + aK * 6.0) * w * 0.32;
            }
            float sec = floor(mod(ang + TAU / 24.0, TAU) / (TAU / 12.0));
            float loc = fract((ang + TAU / 24.0) / (TAU / 12.0));
            float gap = smoothstep(0.0, 0.05, loc) * smoothstep(1.0, 0.95, loc);
            bool act = abs(sec - uAct) < 0.5 && (aL < 1.5 || aL > 3.5);
            vec3 c = uCols[int(sec)];
            if (aL > 3.5) c = mod(aF, 2.0) < 0.5 ? mix(c, uGold, 0.52) : mix(c, uRingTint, 0.52);
            float tw = 0.58 + 0.42 * sin(uT * (1.2 + aK * 2.8) + aK * 90.0);
            float b = aL < 0.5 ? 0.95 : aL < 1.5 ? 0.20 : aL < 2.5 ? 0.26 : aL < 3.5 ? 0.30 : 1.35;
            if (aL > 2.5 && aL < 3.5) c = uRingTint;
            if (act) { c = uGold; b *= 1.08; }
            if (aL < 1.5 || aL > 3.5) b *= mix(0.15, 1.0, gap);
            vC = c * b * tw;
            gl_PointSize = aZ * uS * (act ? 1.18 : 1.0);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(polar(ang, r), 0.0, 1.0);
          }
        `)
      )
    );

    // 2) Active shichen dense golden/theme particle stream
    const actGeo = this._pool(Math.round(5200 * pq), () => ({
      aU: this.rand(),
      aR: this._gauss(),
      aK: this.rand(),
      aZ: this.rand() < 0.08 ? 4.2 + this.rand() * 2.8 : 1.3 + this.rand() * 2.2,
    }));
    this.scene.add(
      new THREE.Points(
        actGeo,
        this._pointsMat(`
          attribute float aU, aR, aK, aZ;
          void main() {
            float u = fract(aU + uT * (0.035 + 0.048 * aK));
            float span = TAU / 12.0;
            float ang = uAct * span - span * 0.5 + u * span;
            float w = 5.0 + 8.5 * aK * aK;
            float r = uRr + aR * w + sin(uT * 2.0 + aK * 40.0) * 2.3 + sin(ang * 24.0 - uT * 2.8) * 2.8 * aK;
            float edge = smoothstep(0.0, 0.05, u) * smoothstep(1.0, 0.95, u);
            float tw = 0.62 + 0.38 * sin(uT * (2.8 + aK * 3.8) + aK * 70.0);
            vC = mix(uGold, vec3(1.0, 0.96, 0.86), pow(aK, 3.0)) * edge * tw * 0.28;
            gl_PointSize = aZ * uS;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(polar(ang, r), 0.0, 1.0);
          }
        `)
      )
    );

    // 3) Comet tail
    const tailGeo = this._pool(Math.round(2600 * pq), () => ({
      aU: Math.pow(this.rand(), 0.6),
      aR: this._gauss(),
      aK: this.rand(),
      aZ: 1.4 + this.rand() * 2.8,
    }));
    this.scene.add(
      new THREE.Points(
        tailGeo,
        this._pointsMat(`
          attribute float aU, aR, aK, aZ;
          void main() {
            float len = max(uHead - uStart, 0.22);
            float ang = uHead - len * (1.0 - aU);
            float w = 2.0 + 9.5 * (1.0 - aU);
            float r = uRr + aR * w * 0.58 + sin(uT * 2.8 + aK * 30.0) * 1.4 * (1.0 - aU);
            float sh = 0.65 + 0.35 * sin(aU * 76.0 - uT * 6.5);
            vC = mix(uGold * 0.88, vec3(1.0, 0.96, 0.84), aU * aU) * pow(aU, 1.6) * sh * 1.08 * uCometAlpha;
            gl_PointSize = aZ * uS * (0.6 + aU * 0.88);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(polar(ang, r), 0.0, 1.0);
          }
        `)
      )
    );

    // 4) Seconds spark on outer ring
    const secGeo = this._pool(Math.round(450 * pq), () => ({
      aU: this.rand(),
      aR: this._gauss(),
      aK: this.rand(),
    }));
    this.scene.add(
      new THREE.Points(
        secGeo,
        this._pointsMat(`
          attribute float aU, aR, aK;
          void main() {
            float ang = uSec - aU * 0.42;
            float r = uRr + 44.0 + aR * (1.0 + aU * 2.8);
            vC = uSecCol * pow(1.0 - aU, 2.2) * 1.05;
            gl_PointSize = (1.4 + (1.0 - aU) * 2.6) * uS;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(polar(ang, r), 0.0, 1.0);
          }
        `)
      )
    );

    // 5) Gentle energy stream from active node toward body
    const streamGeo = this._pool(Math.round(750 * pq), () => ({
      aU: this.rand(),
      aR: this._gauss(),
      aK: this.rand(),
    }));
    this.scene.add(
      new THREE.Points(
        streamGeo,
        this._pointsMat(`
          attribute float aU, aR, aK;
          void main() {
            float u = fract(aU + uT * (0.09 + 0.075 * aK));
            float a0 = uAct * TAU / 12.0;
            vec2 p0 = polar(a0, uRr - 28.0), p2 = polar(a0 + 0.10, uRr * 0.42), p1 = polar(a0 - 0.22, uRr * 0.78);
            vec2 p = mix(mix(p0, p1, u), mix(p1, p2, u), u);
            vec2 n = normalize(vec2(-(p2 - p0).y, (p2 - p0).x));
            p += n * aR * (2.8 + u * 13.0) + n * sin(u * 12.0 - uT * 2.0 + aK * 6.0) * 4.5;
            vC = uGold * u * (1.0 - u) * 2.2 * (1.0 - u * 0.5);
            gl_PointSize = (1.1 + aK * 2.0) * uS;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.0, 1.0);
          }
        `)
      )
    );

    // 6) Node & tick halo points
    const nmax = 12 + 3 + 24 + 12;
    this.ng = new THREE.BufferGeometry();
    this.ng.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(nmax * 3), 3));
    this.ng.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(nmax * 3), 3));
    this.ng.setAttribute("size", new THREE.Float32BufferAttribute(new Float32Array(nmax), 1));
    this.ng.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.scene.add(
      new THREE.Points(
        this.ng,
        new THREE.ShaderMaterial({
          uniforms: { uS: this.uniforms.uS },
          transparent: true,
          depthTest: false,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader: `
            attribute vec3 color;
            attribute float size;
            uniform float uS;
            varying vec3 vC;
            void main() {
              vC = color;
              gl_PointSize = size * uS;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            precision highp float;
            varying vec3 vC;
            void main() {
              vec2 d = gl_PointCoord - 0.5;
              float r = length(d) * 2.0;
              if (r > 1.0) discard;
              float a = exp(-r * r * 7.0) * 0.85 + exp(-r * r * 58.0) * 1.15;
              float ring = exp(-pow((r - 0.42) * 18.0, 2.0)) * 0.32;
              gl_FragColor = vec4(vC * (a + ring), 1.0);
            }
          `,
        })
      )
    );

    // 7) Subtle center-to-comet ray
    this.beam = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        uniforms: { uT: this.uniforms.uT, uGold: this.uniforms.uGold, uCometAlpha: this.uniforms.uCometAlpha },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          precision highp float;
          uniform float uT, uCometAlpha;
          uniform vec3 uGold;
          varying vec2 vUv;
          void main() {
            float x = abs(vUv.x - 0.5) * 2.0;
            float core = exp(-x * x * 60.0), glow = exp(-x * x * 5.0) * 0.20;
            float a = smoothstep(0.05, 0.95, vUv.y);
            a *= a;
            float fl = 0.86 + 0.14 * sin(vUv.y * 36.0 - uT * 5.5);
            gl_FragColor = vec4(uGold * (core * 0.44 + glow) * a * fl * uCometAlpha, 1.0);
          }
        `,
      })
    );
    this.scene.add(this.beam);

    // 8) Ring soft ambient glow quad
    this.glowQ = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        uniforms: {
          uRr: this.uniforms.uRr,
          uAct: this.uniforms.uAct,
          uGold: this.uniforms.uGold,
          uRingTint: this.uniforms.uRingTint,
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          precision highp float;
          uniform float uRr, uAct;
          uniform vec3 uGold, uRingTint;
          varying vec2 vP;
          void main() {
            float r = length(vP);
            float a = atan(vP.x, vP.y);
            if (a < 0.0) a += 6.2831853;
            float d = (r - uRr) / uRr;
            float g = exp(-d * d * 1400.0) * 0.14 + exp(-d * d * 120.0) * 0.045;
            float ac = a / (6.2831853 / 12.0);
            float da = abs(ac - uAct);
            da = min(da, 12.0 - da);
            float act = exp(-da * da * 2.2) * 0.42;
            vec3 c = mix(uRingTint * 0.72, uGold, act) * (g * (1.0 + act * 2.1));
            gl_FragColor = vec4(c, 1.0);
          }
        `,
      })
    );
    this.glowQ.renderOrder = -1;
    this.scene.add(this.glowQ);
  }

  applyTheme(theme) {
    this.theme = theme;
    this.uniforms.uGold.value.setRGB(...theme.dialGold);
    this.uniforms.uSecCol.value.setRGB(...theme.dialSec);
    this.uniforms.uRingTint.value.setRGB(...theme.dialRingTint);

    const tint = new THREE.Color(...theme.dialRingTint);
    const order = this.ziwu.order;
    const meridians = this.ziwu.meridians;
    this.uniforms.uCols.value = order.map((k) =>
      new THREE.Color(meridians[k].color).lerp(tint, theme.id === "ink" ? 0.65 : 0.48)
    );

    if (this._lastLayout) {
      this.rebuildSVG(this._lastLayout, this._lastRingScale || 1.0);
    }
  }

  _el(tag, attrs, parent, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    (parent || this.sv.root || this.svg).appendChild(e);
    return e;
  }

  rebuildSVG(layout, ringScale = 1.0) {
    this._lastLayout = layout;
    this._lastRingScale = ringScale;
    const { W, H, cx, cy, Rr, f: baseF, isWidget } = layout;
    const f = baseF * ringScale;
    const rd = DIAL_DESIGN_RADIUS;
    const th = this.theme;

    this.uniforms.uRr.value = rd;
    this.uniforms.uS.value = this.dpr * f;
    this.camera.left = -cx / f;
    this.camera.right = (W - cx) / f;
    this.camera.top = cy / f;
    this.camera.bottom = (cy - H) / f;
    this.camera.updateProjectionMatrix();
    this.glowQ.scale.set(rd * 3, rd * 3, 1);

    const d = this.svg;
    Object.assign(d.style, { left: "0px", top: "0px", width: W + "px", height: H + "px" });
    d.setAttribute("viewBox", `0 0 ${W} ${H}`);
    d.innerHTML = `
      <defs>
        <filter id="tg" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.8" result="b"/>
          <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <filter id="tg2" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="5.5" result="b"/>
          <feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <radialGradient id="orb">
          <stop offset="0" stop-color="${th.dialOrbFill[0]}" stop-opacity=".86"/>
          <stop offset=".75" stop-color="${th.dialOrbFill[1]}" stop-opacity=".68"/>
          <stop offset="1" stop-color="${th.dialOrbFill[2]}" stop-opacity=".30"/>
        </radialGradient>
        <radialGradient id="orbA">
          <stop offset="0" stop-color="${th.dialOrbActive[0]}" stop-opacity=".86"/>
          <stop offset=".7" stop-color="${th.dialOrbActive[1]}" stop-opacity=".66"/>
          <stop offset="1" stop-color="${th.dialOrbActive[2]}" stop-opacity=".40"/>
        </radialGradient>
      </defs>
    `;

    this.sv.root = this._el("g", { transform: `translate(${cx} ${cy}) scale(${f})` }, d);
    const P = (r, deg) => [r * Math.sin(deg * D2R), -r * Math.cos(deg * D2R)];

    // 24h outer graduation ticks (hidden in ultra-compact widget mode for cleanliness)
    const rt = rd + 44;
    if (!isWidget) {
      for (let i = 0; i < 96; i++) {
        const a = i * 3.75;
        const h = i % 4 === 0;
        const [x0, y0] = P(rt - (h ? 6 : 2.5), a);
        const [x1, y1] = P(rt + (h ? 6 : 2.5), a);
        this._el("line", {
          x1: x0, y1: y0, x2: x1, y2: y1,
          stroke: h ? th.dialText : th.dialStroke,
          "stroke-opacity": h ? 0.65 : 0.24,
          "stroke-width": h ? 1.2 : 0.75,
        });
      }
      for (let h = 0; h < 24; h++) {
        const [x, y] = P(rt + 19, h * 15);
        this._el(
          "text",
          {
            x, y: y + 5.5,
            "text-anchor": "middle",
            "font-size": h % 6 === 0 ? 16.5 : 13.5,
            "font-weight": h % 6 === 0 ? 500 : 300,
            fill: h % 6 === 0 ? th.dialText : th.dialSub,
            "fill-opacity": h % 6 === 0 ? 0.92 : 0.68,
            class: "thin",
          },
          null,
          String(h)
        );
      }
    }

    // 12 sector hairline dividers
    for (let i = 0; i < 12; i++) {
      const a = i * 30 + 15;
      const [x0, y0] = P(rd - 15, a);
      const [x1, y1] = P(rd + 15, a);
      this._el("line", {
        x1: x0, y1: y0, x2: x1, y2: y1,
        stroke: th.dialStroke,
        "stroke-opacity": 0.45,
        "stroke-width": 0.9,
      });
    }

    // 12 clickable shichen nodes
    this.sv.nodes = [];
    const branches = this.ziwu.branches;
    const ranges = this.ziwu.ranges;

    for (let i = 0; i < 12; i++) {
      const a = i * 30;
      const [x, y] = P(rd, a);
      const g = this._el("g", {
        class: this.interactive ? "dial-node interactive" : "dial-node",
        "data-idx": String(i),
      });
      const ring2 = this._el(
        "circle",
        {
          cx: x, cy: y, r: 31,
          fill: "none",
          stroke: th.dialStroke,
          "stroke-opacity": 0.22,
          "stroke-width": 1,
          "stroke-dasharray": "2 4",
        },
        g
      );
      const orb = this._el(
        "circle",
        {
          cx: x, cy: y, r: 24,
          fill: "url(#orb)",
          stroke: th.dialStroke,
          "stroke-opacity": 0.72,
          "stroke-width": 1.2,
        },
        g
      );
      const ch = this._el(
        "text",
        {
          x, y: y + 10,
          "text-anchor": "middle",
          "font-size": 28,
          "font-weight": 600,
          fill: th.dialText,
          class: "serif",
          filter: "url(#tg)",
        },
        g,
        branches[i]
      );

      // Inner time-range strings removed intentionally to keep the constellation ring ultra-clean
      // and prevent any text collisions with ankles or the live HH:MM comet badge (ranges live in right panel).
      if (this.interactive) {
        g.addEventListener("click", (ev) => {
          ev.stopPropagation();
          this.onSelectIndex(i);
        });
      }

      this.sv.nodes.push({ g, ring2, orb, ch, tm: null, x, y });
    }

    // Live HH:MM comet badge (placed on safe clear orbit inside the ring, zero overlaps)
    this.sv.tag = this._el("g", { style: isWidget ? "display:none" : "" });
    this._el(
      "rect",
      {
        x: -35, y: -13, width: 70, height: 26, rx: 13,
        fill: th.dialTagBg,
        stroke: th.dialTagStroke,
        "stroke-width": 1.15,
        "stroke-opacity": 0.85,
      },
      this.sv.tag
    );
    this.sv.tagT = this._el(
      "text",
      {
        x: 0, y: 6,
        "text-anchor": "middle",
        "font-size": 16.5,
        "font-weight": 500,
        fill: th.dialTextActive,
        class: "thin",
        style: "letter-spacing:0.8px",
      },
      this.sv.tag,
      ""
    );

    const prevAct = this.sv.act;
    this.sv.act = -1;
    if (prevAct >= 0) this.setActiveIndex(prevAct);
  }

  setActiveIndex(idx) {
    this.sv.act = idx;
    this.uniforms.uAct.value = idx;
    const th = this.theme;
    this.sv.nodes.forEach((n, i) => {
      const on = i === idx;
      n.orb.setAttribute("r", on ? 33 : 24);
      n.orb.setAttribute("fill", on ? "url(#orbA)" : "url(#orb)");
      n.orb.setAttribute("stroke", on ? th.dialStrokeActive : th.dialStroke);
      n.orb.setAttribute("stroke-width", on ? 1.8 : 1.2);
      n.ring2.setAttribute("r", on ? 44 : 31);
      n.ring2.setAttribute("stroke", on ? th.dialStrokeActive : th.dialStroke);
      n.ring2.setAttribute("stroke-opacity", on ? 0.58 : 0.22);
      n.ch.setAttribute("font-size", on ? 38 : 28);
      n.ch.setAttribute("y", n.y + (on ? 13 : 10));
      n.ch.setAttribute("fill", on ? th.dialTextActive : th.dialText);
      n.ch.setAttribute("filter", on ? "url(#tg2)" : "url(#tg)");
      if (n.tm) {
        n.tm.setAttribute("fill", on ? th.dialSubActive : th.dialSub);
        n.tm.setAttribute("font-size", on ? 15.5 : 14);
        n.tm.setAttribute("font-weight", on ? 500 : 400);
      }
    });
  }

  setOpacity(opacity, showSvg = true, showBeam = true) {
    this.svg.style.opacity = showSvg ? String(opacity) : "0";
    this.svg.style.pointerEvents = showSvg && opacity > 0.2 ? "" : "none";
    this.scene.visible = opacity > 0.08;
    if (this.beam) this.beam.visible = showBeam;
  }

  update(timeInfo, hf, sf, tsec, displayIdx, realIdx) {
    if (this.sv.act !== displayIdx) this.setActiveIndex(displayIdx);
    const rd = DIAL_DESIGN_RADIUS;
    const th = this.theme;
    const isPreview = displayIdx !== realIdx;
    const cometAlpha = isPreview ? 0.25 : 1.0;
    this.uniforms.uT.value = tsec;
    this.uniforms.uCometAlpha.value = cometAlpha;

    const head = hf * 15 * D2R;
    let st = ((23 + 2 * realIdx) % 24) * 15 * D2R;
    let hd = head;
    if (hd < st) hd += TAU;
    this.uniforms.uHead.value = hd;
    this.uniforms.uStart.value = st;
    this.uniforms.uSec.value = (sf / 60) * TAU;

    // Update node / comet / seconds halo points
    const pa = this.ng.attributes.position.array;
    const ca = this.ng.attributes.color.array;
    const sa = this.ng.attributes.size.array;
    let n = 0;
    const put = (x, y, c, s) => {
      pa[n * 3] = x; pa[n * 3 + 1] = y; pa[n * 3 + 2] = 0;
      ca[n * 3] = c[0]; ca[n * 3 + 1] = c[1]; ca[n * 3 + 2] = c[2];
      sa[n] = s;
      n++;
    };

    const pul = 0.5 + 0.5 * Math.sin(tsec * 2.4);
    const gCol = th.dialGold;
    const rCol = th.dialRingTint;
    const sCol = th.dialSec;

    for (let i = 0; i < 12; i++) {
      const a = i * 30 * D2R;
      const on = i === displayIdx;
      put(
        Math.sin(a) * rd,
        Math.cos(a) * rd,
        on ? gCol.map((v) => v * (0.42 + pul * 0.16)) : rCol.map((v) => v * 0.65),
        on ? 80 + pul * 14 : 72
      );
    }
    put(Math.sin(head) * rd, Math.cos(head) * rd, gCol.map((v) => Math.min(1, v * 1.05) * cometAlpha), 62);
    put(Math.sin(head) * rd, Math.cos(head) * rd, [cometAlpha, 0.96 * cometAlpha, 0.88 * cometAlpha], 18);
    const sA = (sf / 60) * TAU;
    put(Math.sin(sA) * (rd + 44), Math.cos(sA) * (rd + 44), sCol, 14);

    for (let h = 0; h < 24; h++) {
      const a = h * 15 * D2R;
      const tw = 0.5 + 0.5 * Math.sin(tsec * 1.7 + h * 2.3);
      put(
        Math.sin(a) * (rd + 44),
        Math.cos(a) * (rd + 44),
        rCol.map((v) => v * (0.38 + tw * 0.36)),
        h % 6 === 0 ? 11.5 : 7.5
      );
    }
    for (let i = 0; i < 12; i++) {
      const a = (i * 30 + 15) * D2R;
      put(Math.sin(a) * rd, Math.cos(a) * rd, rCol.map((v) => v * 0.55), 8.5);
    }

    this.ng.setDrawRange(0, n);
    this.ng.attributes.position.needsUpdate = true;
    this.ng.attributes.color.needsUpdate = true;
    this.ng.attributes.size.needsUpdate = true;

    // Beam
    const len = rd - 30;
    this.beam.scale.set(16, len, 1);
    this.beam.rotation.z = -head;
    this.beam.position.set((Math.sin(head) * len) / 2, (Math.cos(head) * len) / 2, 0);

    // Comet HH:MM tag placed cleanly on safe inner orbit (rd - 84), dimmed during manual preview
    if (this.sv.tagT) {
      const tr = rd - 84;
      this.sv.tag.setAttribute(
        "transform",
        `translate(${Math.sin(head) * tr} ${-Math.cos(head) * tr})`
      );
      this.sv.tag.setAttribute("opacity", isPreview ? "0.28" : "1");
      const hh = String(timeInfo.h).padStart(2, "0");
      const mm = String(timeInfo.m).padStart(2, "0");
      const txt = `${hh}:${mm}`;
      if (this.sv.tagT.textContent !== txt) this.sv.tagT.textContent = txt;
    }
  }
}
