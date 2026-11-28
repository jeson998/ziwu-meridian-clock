import * as THREE from "three";

function createSeededRand(seed = 20261019) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function makeDiscTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.20, "rgba(255,255,255,0.88)");
  r.addColorStop(0.48, "rgba(255,255,255,0.22)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function makeHaloTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, "rgba(180,225,220,0.14)");
  r.addColorStop(0.5, "rgba(120,175,180,0.045)");
  r.addColorStop(1, "rgba(60,80,100,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function cleanPts(v) {
  let o = [];
  for (const p of v) {
    if (!isFinite(p.x + p.y + p.z)) continue;
    if (o.length && p.distanceTo(o[o.length - 1]) < 0.03) continue;
    o.push(p);
  }
  for (let pass = 0; pass < 3; pass++) {
    const r = [o[0]];
    for (let i = 1; i < o.length - 1; i++) {
      const a = o[i].clone().sub(r[r.length - 1]);
      const b = o[i + 1].clone().sub(o[i]);
      const c = a.dot(b) / (a.length() * b.length() || 1);
      if (c < -0.87) continue;
      r.push(o[i]);
    }
    if (o.length > 1) r.push(o[o.length - 1]);
    o = r;
  }
  return o.length >= 2 ? o : v.slice(0, 2);
}

function fixGeo(g) {
  const n = g.attributes.normal;
  const p = g.attributes.position;
  if (n) {
    const a = n.array;
    for (let i = 0; i < a.length; i += 3) {
      const l = Math.hypot(a[i], a[i + 1], a[i + 2]);
      if (!(l > 1e-6) || !isFinite(l)) {
        a[i] = 0;
        a[i + 1] = 0;
        a[i + 2] = 1;
      }
    }
  }
  if (p) {
    const a = p.array;
    for (let i = 0; i < a.length; i++) {
      if (!isFinite(a[i])) a[i] = 0;
    }
  }
  return g;
}

/**
 * Oriental Jade / Porcelain / Crystal Holographic Body + Pooled 12 Meridians Renderer
 * - Zero GPU memory leaks: ALL 12 meridians' TubeGeometries, GlowTubes, Flow Particle Pools,
 *   and Acupoint Anchor Pools are pre-built ONCE on initialization.
 *   Switching shichen/meridian updates uniforms & visibility only (0 allocations!).
 */
export class BodyRenderer {
  constructor(scene, ziwuData, acupointMap, theme, opts = {}) {
    this.scene = scene;
    this.ziwu = ziwuData;
    this.acupointMap = acupointMap;
    this.theme = theme;
    this.safeMode = !!opts.safeMode;
    this.dpr = opts.dpr || 1.5;
    this.rand = createSeededRand(20261128);

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.body = new THREE.Group();
    this.body.position.y = -8.24;
    this.root.add(this.body);

    this.sharedUniforms = {
      uT: { value: 0 },
      uCamD: { value: 60 },
      uS: { value: this.dpr },
      // Theme-driven body shader uniforms
      uDeepA: { value: new THREE.Color() },
      uDeepB: { value: new THREE.Color() },
      uJade: { value: new THREE.Color() },
      uRimA: { value: new THREE.Color() },
      uRimB: { value: new THREE.Color() },
      uSpec: { value: new THREE.Color() },
      uInner: { value: new THREE.Color() },
      uPtCol: { value: new THREE.Color() },
      uMaxBright: { value: 0.62 },
      // Active meridian theme uniforms
      uActiveMain: { value: new THREE.Color() },
      uActiveHot: { value: new THREE.Color() },
      uActiveGlow: { value: new THREE.Color() },
      uAcuCol: { value: new THREE.Color() },
      uAcuSel: { value: new THREE.Color() },
      // Floor astrolabe
      uFloorA: { value: new THREE.Color() },
      uFloorB: { value: new THREE.Color() },
    };

    this.discTex = makeDiscTexture();
    this.haloTex = makeHaloTexture();

    this.meridianPools = {}; // key -> { group, segs, dimMeshes, activeMeshes, flowObjs, acuGroup, anchors }
    this.allAnchors = []; // flat list of unique/bilateral anchors for picking
    this.activeKey = null;
    this.selectedAcupointCode = null;
    this.feetY = -8.24;
  }

  async init() {
    const [meta, buf, md] = await Promise.all([
      fetch("models/body.json").then((r) => r.json()),
      fetch("models/body.bin").then((r) => r.arrayBuffer()),
      fetch("models/meridians3d.json").then((r) => r.json()),
    ]);

    this._buildBodyMesh(meta, buf);
    this._buildFloorAstrolabe();
    this._buildHalo();
    this._buildPooledMeridians(md);
    this._buildSelectedReticle3D();
    this.applyTheme(this.theme);
  }

  _buildBodyMesh(meta, buf) {
    const bp = new Float32Array(buf, 0, meta.nv * 3);
    const bi = new Uint32Array(buf, meta.nv * 12, meta.nt * 3);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(bp, 3));
    geo.setIndex(new THREE.BufferAttribute(bi, 1));
    geo.computeVertexNormals();
    this.bodyPositions = bp;
    this.bodyNormals = geo.attributes.normal.array;

    // Smooth vertex crease AO
    const nv = meta.nv;
    const N = geo.attributes.normal.array;
    const acc = new Float32Array(nv);
    const cnt = new Float32Array(nv);
    const ed = (a, b) => {
      const dx = bp[b * 3] - bp[a * 3];
      const dy = bp[b * 3 + 1] - bp[a * 3 + 1];
      const dz = bp[b * 3 + 2] - bp[a * 3 + 2];
      const l = Math.hypot(dx, dy, dz) || 1;
      acc[a] += (dx * N[a * 3] + dy * N[a * 3 + 1] + dz * N[a * 3 + 2]) / l;
      cnt[a]++;
    };
    for (let t = 0; t < bi.length; t += 3) {
      const a = bi[t], b = bi[t + 1], c = bi[t + 2];
      ed(a, b); ed(b, a); ed(b, c); ed(c, b); ed(a, c); ed(c, a);
    }
    let ao = new Float32Array(nv);
    for (let i = 0; i < nv; i++) ao[i] = cnt[i] ? acc[i] / cnt[i] : 0;
    for (let it = 0; it < 2; it++) {
      const s2 = new Float32Array(nv);
      const c2 = new Float32Array(nv);
      for (let t = 0; t < bi.length; t += 3) {
        const v = [bi[t], bi[t + 1], bi[t + 2]];
        for (const a of v) for (const b of v) { s2[a] += ao[b]; c2[a]++; }
      }
      for (let i = 0; i < nv; i++) ao[i] = c2[i] ? s2[i] / c2[i] : 0;
    }
    const A = new Float32Array(nv);
    for (let i = 0; i < nv; i++) {
      const v = 1 - Math.max(0, ao[i] || 0) * 3.8;
      A[i] = this.safeMode ? 1 : Math.min(1, Math.max(0.64, isFinite(v) ? v : 1));
    }
    geo.setAttribute("aAO", new THREE.BufferAttribute(A, 1));

    const bb = new THREE.Box3().setFromBufferAttribute(geo.attributes.position);
    this.feetY = bb.min.y + this.body.position.y;

    // 1) Depth pre-pass with polygonOffset (prevents z-fighting with holo layer under MSAA)
    const depthMesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        colorWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      })
    );
    depthMesh.renderOrder = 1;
    this.body.add(depthMesh);

    // 2) SSS Celadon Jade / Porcelain / Crystal Holographic Body Shader
    this.holoMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.sharedUniforms,
      vertexShader: `
        attribute float aAO;
        uniform float uT;
        varying vec3 vN;
        varying vec3 vW;
        varying vec3 vL;
        varying float vAO;
        varying float vZ;
        void main() {
          // Subtle living micro-breath focused gently on upper torso
          float torsoMask = smoothstep(7.2, 11.4, position.y) * smoothstep(14.5, 11.8, position.y);
          float breath = sin(uT * 1.15) * 0.022 * torsoMask;
          vec3 displaced = position + normal * breath;

          vec4 w = modelMatrix * vec4(displaced, 1.0);
          vW = w.xyz;
          vL = displaced;
          vAO = clamp(aAO, 0.0, 1.0);

          vec3 n = mat3(modelMatrix) * normal;
          float ln = length(n);
          vN = ln > 1e-5 ? n / ln : vec3(0.0, 0.0, 1.0);

          vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
          vZ = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uT;
        uniform float uCamD;
        uniform vec3 uDeepA, uDeepB, uJade, uRimA, uRimB, uSpec, uInner;
        uniform float uMaxBright;
        varying vec3 vN;
        varying vec3 vW;
        varying vec3 vL;
        varying float vAO;
        varying float vZ;

        vec3 safeN(vec3 v) {
          float l = length(v);
          return l > 1e-5 ? v / l : vec3(0.0, 0.0, 1.0);
        }

        void main() {
          vec3 V = safeN(cameraPosition - vW);
          vec3 N = safeN(vN);
          float nv = clamp(abs(dot(N, V)), 0.0, 1.0);
          float e = max(1.0 - nv, 1e-4);

          // Pre-integrated iridescent Fresnel rim (smoothly blends jade -> champagne gold)
          float fr = smoothstep(0.04, 1.0, pow(e, 1.75));
          float fr2 = pow(e, 1.15);
          float iriShift = clamp(0.20 + 0.55 * sin(nv * 3.14159 + vL.y * 0.22 + uT * 0.25) * 0.5 + 0.25, 0.0, 1.0);
          vec3 rimCol = mix(uRimA, uRimB, iriShift * 0.55);

          // Gentle meridian-energy breathing scan shimmer
          float scan = pow(0.5 + 0.5 * sin(vL.y * 38.0 - uT * 0.65), 4.0) * 0.045;
          float auraBand = exp(-pow((fract(vL.y * 0.052 - uT * 0.028) - 0.5) * 11.0, 2.0));

          float y = clamp(vL.y / 16.3, 0.0, 1.0);
          vec3 deep = mix(uDeepA, uDeepB, y);

          vec3 c = deep * (0.12 + fr2 * 0.34)
                 + rimCol * fr * 0.58
                 + rimCol * auraBand * 0.065 * (0.35 + fr2)
                 + rimCol * scan * (0.30 + fr2);

          // Sculptural wrap-diffuse + Subsurface Scattering (SSS) jade translucency
          vec3 Lg = normalize(vec3(-0.42, 0.62, 0.66));
          vec3 Lback = normalize(vec3(0.45, -0.25, -0.82));
          float nl = dot(N, Lg);
          float wrapDif = clamp((nl + 0.65) / 1.65, 0.0, 1.0);
          wrapDif *= wrapDif;
          // Back-lit SSS glow through translucent jade thickness
          float sss = pow(clamp(dot(V, -Lback + N * 0.35), 0.0, 1.0), 2.4) * (0.45 + 0.55 * fr2);
          float spec = pow(max(dot(reflect(-Lg, N), V), 1e-4), 26.0);

          c += uJade * wrapDif * 0.28 * vAO
             + uJade * sss * 0.22
             + uSpec * spec * 0.12 * vAO
             + uInner * pow(max(nv, 1e-4), 2.2) * 0.65;

          // Distance depth cue (stays optically stable during macro zoom via synced uCamD)
          float dz = clamp((uCamD - vZ) / max(2.2, uCamD * 0.055), -1.0, 1.0);
          c *= (0.82 + 0.24 * dz) * mix(0.72, 1.0, vAO);
          c = clamp(c, vec3(0.0), vec3(uMaxBright * 0.88));
          gl_FragColor = vec4(c, 1.0);
        }
      `,
    });
    const holo = new THREE.Mesh(geo, this.holoMat);
    holo.renderOrder = 2;
    this.body.add(holo);

    // 3) Hairline sculptural wireframe
    this.wireMat = new THREE.LineBasicMaterial({
      color: 0x54bda8,
      transparent: true,
      opacity: 0.014,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const wire = new THREE.LineSegments(new THREE.WireframeGeometry(geo), this.wireMat);
    wire.renderOrder = 3;
    this.body.add(wire);

    // 4) Gentle micro-stardust vertices
    const rnd = new Float32Array(nv);
    for (let i = 0; i < nv; i++) rnd[i] = this.rand();
    const pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.BufferAttribute(bp, 3));
    pg.setAttribute("aR", new THREE.BufferAttribute(rnd, 1));
    this.ptMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uT: this.sharedUniforms.uT,
        uS: this.sharedUniforms.uS,
        uPtCol: this.sharedUniforms.uPtCol,
      },
      vertexShader: `
        attribute float aR;
        uniform float uT;
        uniform float uS;
        varying float vA;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = pow(0.5 + 0.5 * sin(uT * (0.35 + aR * 0.55) + aR * 60.0), 3.0);
          vA = 0.018 + tw * 0.18 * step(0.65, aR);
          gl_PointSize = (1.0 + tw * 0.7) * uS;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform vec3 uPtCol;
        varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          gl_FragColor = vec4(uPtCol * vA * smoothstep(0.5, 0.0, d), 1.0);
        }
      `,
    });
    const pts = new THREE.Points(pg, this.ptMat);
    pts.renderOrder = 4;
    this.body.add(pts);
  }

  _buildFloorAstrolabe() {
    // Contact grounding shadow
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(2.7, 48),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: `
          varying vec2 vP;
          void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: `
          precision highp float;
          varying vec2 vP;
          void main() {
            float r = length(vP * vec2(1.0, 1.55)) / 2.7;
            gl_FragColor = vec4(0.0, 0.0, 0.0, exp(-r * r * 5.8) * 0.62);
          }
        `,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = this.feetY + 0.012;
    shadow.renderOrder = 0.5;
    this.root.add(shadow);

    // Dual-layer concentric Oriental Astrolabe Energy Array (双层星盘能量法阵)
    const floorMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uT: this.sharedUniforms.uT,
        uFloorA: this.sharedUniforms.uFloorA,
        uFloorB: this.sharedUniforms.uFloorB,
      },
      vertexShader: `
        varying vec2 vP;
        void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uT;
        uniform vec3 uFloorA, uFloorB;
        varying vec2 vP;
        void main() {
          float r = length(vP);
          float a = atan(vP.y, vP.x);
          float glow = exp(-r * r * 0.30) * 0.10;
          // Outer & inner precision astrolabe rings
          float rOuter = exp(-pow((r - 4.35) * 14.0, 2.0)) * 0.16;
          float rMid   = exp(-pow((r - 3.25) * 10.0, 2.0)) * 0.24;
          float rInner = exp(-pow((r - 2.05) * 15.0, 2.0)) * 0.14;
          // Counter-rotating 12-branch outer ticks & 24-solar-term inner ticks
          float tick12 = step(0.90, fract(a * 12.0 / 6.2831853 + uT * 0.008)) * exp(-pow((r - 3.78) * 9.0, 2.0)) * 0.20;
          float tick36 = step(0.91, fract(a * 36.0 / 6.2831853 - uT * 0.012)) * exp(-pow((r - 2.65) * 11.0, 2.0)) * 0.12;
          // Subtle 8-trigram radial dividers
          float spoke = step(0.96, fract(a * 8.0 / 6.2831853 + uT * 0.005)) * smoothstep(2.0, 2.2, r) * smoothstep(3.25, 3.05, r) * 0.08;
          float fade = smoothstep(4.8, 4.1, r);

          vec3 col = uFloorA * (glow + rInner + tick36 + spoke) + uFloorB * (rMid + rOuter * 0.8 + tick12);
          gl_FragColor = vec4(col * fade, 1.0);
        }
      `,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(4.8, 96), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.scale.setScalar(0.82);
    floor.position.y = this.feetY;
    floor.renderOrder = 0.6;
    this.root.add(floor);
  }

  _buildHalo() {
    this.halo = new THREE.Mesh(
      new THREE.PlaneGeometry(13, 19),
      new THREE.MeshBasicMaterial({
        map: this.haloTex,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.halo.position.set(0, 0, -4);
    this.halo.renderOrder = 0;
    this.root.add(this.halo);
  }

  _buildSelectedReticle3D() {
    // 3D pulsing concentric ring rendered around the currently picked acupoint
    const g = new THREE.RingGeometry(0.11, 0.22, 32);
    this.reticleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uT: this.sharedUniforms.uT,
        uCol: this.sharedUniforms.uAcuSel,
      },
      vertexShader: `
        varying vec2 vP;
        void main() {
          vP = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uT;
        uniform vec3 uCol;
        varying vec2 vP;
        void main() {
          float r = length(vP);
          float pulse = 0.55 + 0.45 * sin(uT * 4.5);
          float ring = exp(-pow((r - 0.165) * 42.0, 2.0));
          gl_FragColor = vec4(uCol * ring * (0.85 + pulse * 0.65), 1.0);
        }
      `,
    });
    this.reticleMesh = new THREE.Mesh(g, this.reticleMat);
    this.reticleMesh.visible = false;
    this.reticleMesh.renderOrder = 12;
    this.body.add(this.reticleMesh);
  }

  _buildPooledMeridians(md) {
    const order = this.ziwu.order;
    const meridians = this.ziwu.meridians;
    const merRoot = new THREE.Group();
    this.body.add(merRoot);

    const tubeVS = `
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalMatrix * normal;
        float ln = length(n);
        vN = ln > 1e-5 ? n / ln : vec3(0.0, 0.0, 1.0);
        vV = length(mv.xyz) > 1e-5 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `;

    // Shared flow particle materials (front & X-ray) — refined energy beads without whiteout stacking
    this.flowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uS: this.sharedUniforms.uS,
        uMap: { value: this.discTex },
        uMain: this.sharedUniforms.uActiveMain,
        uHot: this.sharedUniforms.uActiveHot,
      },
      vertexShader: `
        attribute float aSize;
        attribute float aB;
        varying float vB;
        uniform float uS;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          vB = aB;
          gl_PointSize = aSize * uS;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform sampler2D uMap;
        uniform vec3 uMain, uHot;
        varying float vB;
        void main() {
          float a = texture2D(uMap, gl_PointCoord).a;
          gl_FragColor = vec4(mix(uMain, uHot, vB) * a * (0.28 + vB * 0.48), 1.0);
        }
      `,
    });

    this.flowMatX = this.flowMat.clone();
    this.flowMatX.depthFunc = THREE.GreaterDepth;
    this.flowMatX.uniforms = this.flowMat.uniforms;
    this.flowMatX.fragmentShader = this.flowMat.fragmentShader.replace(
      "*(0.28 + vB * 0.48)",
      "*(0.28 + vB * 0.48)*0.38"
    );

    // Shared acupoint starlight pinpoint materials with per-point density attenuation (prevents face/wrist/palm Bloom blowouts)
    this.acuMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uT: this.sharedUniforms.uT,
        uS: this.sharedUniforms.uS,
        uMap: { value: this.discTex },
        uAcuCol: this.sharedUniforms.uAcuCol,
      },
      vertexShader: `
        attribute float aP;
        attribute float aBig;
        attribute float aDens;
        uniform float uT;
        uniform float uS;
        varying float vP;
        varying float vD;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          vP = 0.5 + 0.5 * sin(uT * 2.4 - aP * 0.85);
          vD = aDens;
          gl_PointSize = (4.2 + vP * 2.4 + aBig * 4.4) * mix(0.62, 1.0, aDens) * uS;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform sampler2D uMap;
        uniform vec3 uAcuCol;
        varying float vP;
        varying float vD;
        void main() {
          float a = texture2D(uMap, gl_PointCoord).a;
          gl_FragColor = vec4(uAcuCol * a * (0.28 + vP * 0.34) * vD, 1.0);
        }
      `,
    });

    this.acuMatX = this.acuMat.clone();
    this.acuMatX.depthFunc = THREE.GreaterDepth;
    this.acuMatX.uniforms = this.acuMat.uniforms;
    this.acuMatX.fragmentShader = this.acuMat.fragmentShader.replace(
      "* vD, 1.0)",
      "* vD * 0.36, 1.0)"
    );

    const makeCoreMat = (baseColorHex, opacity, segLen, isFar, isHead) => {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uT: this.sharedUniforms.uT,
          uBaseCol: { value: new THREE.Color(baseColorHex).multiplyScalar(0.88) },
          uActiveMain: this.sharedUniforms.uActiveMain,
          uActiveHot: this.sharedUniforms.uActiveHot,
          uO: { value: opacity * (isFar ? 0.28 : 1.0) },
          uL: { value: segLen },
          uActive: { value: 0.0 },
          uFar: { value: isFar ? 1.0 : 0.0 },
          uHeadAtten: { value: isHead ? 0.52 : 1.0 },
        },
        vertexShader: tubeVS,
        fragmentShader: `
          precision highp float;
          uniform float uT, uO, uL, uActive, uFar, uHeadAtten;
          uniform vec3 uBaseCol, uActiveMain, uActiveHot;
          varying vec2 vUv;
          varying vec3 vN;
          varying vec3 vV;
          void main() {
            vec3 N = length(vN) > 1e-5 ? normalize(vN) : vec3(0.0, 0.0, 1.0);
            float d = clamp(dot(N, normalize(vec3(-0.4, 0.6, 0.7))) * 0.5 + 0.5, 0.0, 1.0);
            float f = clamp(abs(dot(N, vV)), 0.0, 1.0);

            vec3 dimCol = uBaseCol * uO * (0.45 + 0.85 * d * d) * (0.55 + 0.45 * f);

            float x = vUv.x * uL;
            float ph = fract(x / 1.65 - uT * 0.56);
            float pulse = pow(smoothstep(0.68, 1.0, ph), 3.0) * (1.0 - smoothstep(0.985, 1.0, ph));
            float fine = 0.5 + 0.5 * sin(x * 13.0 - uT * 8.5);
            vec3 actCol = (uActiveMain * (0.52 + fine * 0.08) * (0.58 + 0.44 * d) + uActiveHot * pulse * 0.76) * uHeadAtten;
            if (uFar > 0.5) actCol *= 0.42;

            gl_FragColor = vec4(mix(dimCol, actCol, uActive), 1.0);
          }
        `,
      });
      if (isFar) mat.depthFunc = THREE.GreaterDepth;
      return mat;
    };

    const makeGlowMat = (segLen, isFar, isHead) => {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uT: this.sharedUniforms.uT,
          uActiveGlow: this.sharedUniforms.uActiveGlow,
          uL: { value: segLen },
          uFar: { value: isFar ? 1.0 : 0.0 },
          uHeadAtten: { value: isHead ? 0.36 : 1.0 },
        },
        vertexShader: `
          uniform float uT;
          uniform float uL;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            // Subtle variable-radius pulsing surge along active meridian
            float ph = fract(uv.x * uL / 1.65 - uT * 0.56);
            float swell = pow(smoothstep(0.66, 0.96, ph), 2.5) * 0.016;
            vec3 p = position + normal * swell;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: `
          precision highp float;
          uniform float uT, uL, uFar, uHeadAtten;
          uniform vec3 uActiveGlow;
          varying vec2 vUv;
          void main() {
            float x = vUv.x * uL;
            float ph = fract(x / 1.65 - uT * 0.56);
            float pulse = pow(smoothstep(0.68, 1.0, ph), 3.0) * (1.0 - smoothstep(0.985, 1.0, ph));
            float fine = 0.5 + 0.5 * sin(x * 13.0 - uT * 8.5);
            float edge = 1.0 - abs(vUv.y * 2.0 - 1.0);
            vec3 c = uActiveGlow * (0.11 + pulse * 0.36 + fine * 0.025) * edge * edge * uHeadAtten;
            if (uFar > 0.5) c *= 0.42;
            gl_FragColor = vec4(c, 1.0);
          }
        `,
      });
      if (isFar) mat.depthFunc = THREE.GreaterDepth;
      return mat;
    };

    // Build ALL 12 meridians ONCE and pool them permanently (zero GC / GPU leak on switch!)
    for (const k of order) {
      const mInfo = meridians[k];
      const coreMaterials = [];
      const activeOnlyGroup = new THREE.Group();
      activeOnlyGroup.visible = false;
      merRoot.add(activeOnlyGroup);

      const flows = [];
      const anchors = [];

      const segList = md[k].segs.map((s) => {
        const v = cleanPts(s.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
        const curve = new THREE.CatmullRomCurve3(v, false, "centripetal");
        const len = curve.getLength();
        const headY = v.reduce((a, p) => a + p.y, 0) / v.length;
        return { curve, len, n: v.length, head: headY > 13.9, anchors: s.anchors || [] };
      });

      for (const s of segList) {
        const segCount = Math.max(18, Math.round(s.n * 1.8));
        const op = s.head ? 0.18 : 0.42;

        // Permanent core tube geometry (shared by front + X-ray far pass)
        const coreGeo = fixGeo(new THREE.TubeGeometry(s.curve, segCount, s.head ? 0.011 : 0.022, 7, false));
        const matFront = makeCoreMat(mInfo.color, op, s.len, false, s.head);
        const matFar = makeCoreMat(mInfo.color, op, s.len, true, s.head);
        coreMaterials.push(matFront, matFar);

        const mFront = new THREE.Mesh(coreGeo, matFront);
        const mFar = new THREE.Mesh(coreGeo, matFar);
        mFront.renderOrder = 6;
        mFar.renderOrder = 5;
        merRoot.add(mFar, mFront);

        // Pre-built active glow envelope (toggled via group.visible, 0 allocations!)
        const glowGeo = fixGeo(new THREE.TubeGeometry(s.curve, segCount, s.head ? 0.030 : 0.068, 7, false));
        const gFront = new THREE.Mesh(glowGeo, makeGlowMat(s.len, false, s.head));
        const gFar = new THREE.Mesh(glowGeo, makeGlowMat(s.len, true, s.head));
        gFront.renderOrder = 6.5;
        gFar.renderOrder = 5.2;
        activeOnlyGroup.add(gFar, gFront);

        // Pre-built active qi flow particle buffer (attenuated on head/face to avoid whiteouts)
        const N = Math.max(5, Math.round(s.len / (s.head ? 0.24 : 0.14)));
        const fg = new THREE.BufferGeometry();
        const sz = new Float32Array(N);
        const br = new Float32Array(N);
        const headScale = s.head ? 0.52 : 1.0;
        for (let i = 0; i < N; i++) {
          const r = this.rand();
          sz[i] = (r < 0.08 ? 5.6 + this.rand() * 2.4 : 2.4 + this.rand() * 2.4) * headScale;
          br[i] = (r < 0.08 ? 0.85 : this.rand() * 0.45) * headScale;
        }
        fg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
        fg.setAttribute("aSize", new THREE.BufferAttribute(sz, 1));
        fg.setAttribute("aB", new THREE.BufferAttribute(br, 1));
        const pFront = new THREE.Points(fg, this.flowMat);
        pFront.renderOrder = 8;
        pFront.frustumCulled = false;
        const pFar = new THREE.Points(fg, this.flowMatX);
        pFar.renderOrder = 5.5;
        pFar.frustumCulled = false;
        activeOnlyGroup.add(pFar, pFront);

        const LUT = s.curve.getSpacedPoints(Math.max(48, Math.round(s.len * 26)));
        const off = new Float32Array(N);
        const jit = new Float32Array(N * 3);
        for (let i = 0; i < N; i++) {
          off[i] = (i + this.rand() * 0.6) / N;
          jit[i * 3] = (this.rand() - 0.5) * 0.045;
          jit[i * 3 + 1] = (this.rand() - 0.5) * 0.045;
          jit[i * 3 + 2] = (this.rand() - 0.5) * 0.045;
        }
        flows.push({ g: fg, N, LUT, len: s.len, off, jit });

        // Collect anchors with exact nearest body-mesh surface normal for true macro framing
        for (const a of s.anchors) {
          const pos = new THREE.Vector3(a.p[0], a.p[1], a.p[2]);
          const normal = this._nearestBodyNormal(pos);
          const rec = {
            code: a.code,
            meridian: k,
            localPos: pos,
            normal,
            info: this.acupointMap.get(a.code) || null,
          };
          anchors.push(rec);
          this.allAnchors.push(rec);
        }
      }

      // Pre-built acupoint starlight points with spatial density attenuation
      const posArr = [];
      const phaseArr = [];
      const bigArr = [];
      const densArr = [];
      const firstCode = k + "1";
      const lastN = Math.max(
        0,
        ...anchors.map((a) => parseInt(a.code.replace(/^\D+/, ""), 10) || 0)
      );
      const featuredCode = mInfo.featuredAcupoint;
      anchors.forEach((a, idx) => {
        posArr.push(a.localPos.x, a.localPos.y, a.localPos.z);
        phaseArr.push(idx + 1);
        const isFeatured = a.code === featuredCode;
        const isEnd = a.code === firstCode || a.code === k + lastN;
        const isHeadOrHand = a.localPos.y > 13.7 || (Math.abs(a.localPos.x) > 1.85 && a.localPos.y < 9.5) || a.localPos.y < 1.2;

        // Count close neighbors (< 0.95 units in body space ≈ 0.06 normalized body height)
        let closeCount = 0;
        for (let j = 0; j < anchors.length; j++) {
          if (j === idx) continue;
          if (a.localPos.distanceTo(anchors[j].localPos) < 0.95) closeCount++;
        }

        let dens = closeCount >= 3 ? 0.25 : closeCount === 2 ? 0.34 : closeCount === 1 ? 0.52 : 0.80;
        if (isHeadOrHand) dens = Math.min(dens, 0.32);
        if (isFeatured) dens = Math.max(dens, 0.92);

        bigArr.push(isFeatured ? 1.0 : isEnd && !isHeadOrHand ? 0.55 : 0.0);
        densArr.push(dens);
      });
      const ag = new THREE.BufferGeometry();
      ag.setAttribute("position", new THREE.Float32BufferAttribute(posArr, 3));
      ag.setAttribute("aP", new THREE.Float32BufferAttribute(phaseArr, 1));
      ag.setAttribute("aBig", new THREE.Float32BufferAttribute(bigArr, 1));
      ag.setAttribute("aDens", new THREE.Float32BufferAttribute(densArr, 1));
      const acuFront = new THREE.Points(ag, this.acuMat);
      acuFront.renderOrder = 9;
      const acuFar = new THREE.Points(ag, this.acuMatX);
      acuFar.renderOrder = 5.6;
      activeOnlyGroup.add(acuFar, acuFront);

      this.meridianPools[k] = {
        coreMaterials,
        activeOnlyGroup,
        flows,
        anchors,
      };
    }
  }

  _nearestBodyNormal(pos) {
    const bp = this.bodyPositions;
    const bn = this.bodyNormals;
    if (!bp || !bn) return new THREE.Vector3(0, 0, 1);
    let bestD2 = Infinity;
    let bestIdx = 0;
    const px = pos.x, py = pos.y, pz = pos.z;
    for (let i = 0; i < bp.length; i += 3) {
      const dx = bp[i] - px;
      const dy = bp[i + 1] - py;
      const dz = bp[i + 2] - pz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    return new THREE.Vector3(bn[bestIdx], bn[bestIdx + 1], bn[bestIdx + 2]).normalize();
  }

  /**
   * Switches active meridian using ONLY pooled uniforms & visibility flags.
   * Zero TubeGeometry or ShaderMaterial allocations!
   */
  setActiveMeridian(key) {
    if (key === this.activeKey || !this.meridianPools[key]) return;
    if (this.activeKey && this.meridianPools[this.activeKey]) {
      const prev = this.meridianPools[this.activeKey];
      prev.activeOnlyGroup.visible = false;
      for (const mat of prev.coreMaterials) mat.uniforms.uActive.value = 0.0;
    }
    this.activeKey = key;
    const cur = this.meridianPools[key];
    cur.activeOnlyGroup.visible = true;
    for (const mat of cur.coreMaterials) mat.uniforms.uActive.value = 1.0;
  }

  setSelectedAcupoint(anchorRecord) {
    if (!anchorRecord) {
      this.selectedAcupointCode = null;
      this.reticleMesh.visible = false;
      return;
    }
    this.selectedAcupointCode = anchorRecord.code;
    this.reticleMesh.position.copy(anchorRecord.localPos);
    this.reticleMesh.visible = true;
  }

  findBestAnchorForCode(code) {
    // Prefer right/positive-X or front-facing bilateral instance for consistent framing
    const matches = this.allAnchors.filter((a) => a.code === code);
    if (!matches.length) return null;
    matches.sort((a, b) => {
      const scoreA = (a.localPos.z >= 0 ? 10 : 0) + (a.localPos.x >= 0 ? 2 : 0);
      const scoreB = (b.localPos.z >= 0 ? 10 : 0) + (b.localPos.x >= 0 ? 2 : 0);
      return scoreB - scoreA;
    });
    return matches[0];
  }

  getPickableAnchors() {
    // Active meridian anchors first, plus all cataloged acupoints across other meridians
    const activeSet = this.activeKey ? this.meridianPools[this.activeKey]?.anchors || [] : [];
    const seen = new Set(activeSet);
    const out = [...activeSet];
    for (const a of this.allAnchors) {
      if (!seen.has(a) && a.info) out.push(a);
    }
    return out;
  }

  applyTheme(theme) {
    this.theme = theme;
    const u = this.sharedUniforms;
    u.uDeepA.value.setRGB(...theme.bodyDeepA);
    u.uDeepB.value.setRGB(...theme.bodyDeepB);
    u.uJade.value.setRGB(...theme.bodyJade);
    u.uRimA.value.setRGB(...theme.bodyRimA);
    u.uRimB.value.setRGB(...theme.bodyRimB);
    u.uSpec.value.setRGB(...theme.bodySpec);
    u.uInner.value.setRGB(...theme.bodyInner);
    u.uPtCol.value.setRGB(...theme.bodyPtColor);
    u.uMaxBright.value = theme.bodyMaxBright;
    u.uActiveMain.value.setRGB(...theme.activeMain);
    u.uActiveHot.value.setRGB(...theme.activeHot);
    u.uActiveGlow.value.setRGB(...theme.activeGlow);
    u.uAcuCol.value.setRGB(...theme.acuColor);
    u.uAcuSel.value.setRGB(...theme.acuSelected);
    u.uFloorA.value.setRGB(...theme.floorA);
    u.uFloorB.value.setRGB(...theme.floorB);

    if (this.wireMat) {
      this.wireMat.color.setHex(theme.bodyWire);
      this.wireMat.opacity = theme.bodyWireOpacity;
    }
  }

  updateScale(dpr, layoutFactor) {
    this.sharedUniforms.uS.value = dpr * Math.max(0.7, layoutFactor);
  }

  update(tsec, camera, camDist) {
    this.sharedUniforms.uT.value = tsec;
    this.sharedUniforms.uCamD.value = camDist;

    // Update active meridian's pooled flow particles only
    const pool = this.activeKey ? this.meridianPools[this.activeKey] : null;
    if (pool) {
      for (const f of pool.flows) {
        const a = f.g.attributes.position.array;
        const n = f.LUT.length - 1;
        const sp = 0.55 / Math.max(0.1, f.len);
        for (let i = 0; i < f.N; i++) {
          const u = (f.off[i] + tsec * sp) % 1;
          const x = u * n;
          const j = Math.floor(x);
          const fr = x - j;
          const p0 = f.LUT[j];
          const p1 = f.LUT[Math.min(j + 1, n)];
          a[i * 3] = p0.x + (p1.x - p0.x) * fr + f.jit[i * 3];
          a[i * 3 + 1] = p0.y + (p1.y - p0.y) * fr + f.jit[i * 3 + 1];
          a[i * 3 + 2] = p0.z + (p1.z - p0.z) * fr + f.jit[i * 3 + 2];
        }
        f.g.attributes.position.needsUpdate = true;
      }
    }

    // Billboard halo & selected 3D reticle toward camera
    if (this.halo) {
      const dir = camera.position.clone().normalize();
      this.halo.position.copy(dir).multiplyScalar(-4);
      this.halo.lookAt(camera.position);
      const hs = (camDist + 4) / Math.max(1, camDist);
      this.halo.scale.set(hs * 1.25, hs * 1.25, 1);
    }
    if (this.reticleMesh && this.reticleMesh.visible) {
      this.reticleMesh.lookAt(camera.position);
      const s = 0.85 + 0.18 * Math.sin(tsec * 4.2);
      this.reticleMesh.scale.setScalar(s);
    }
  }
}
