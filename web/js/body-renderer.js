import * as THREE from "three";
import {
  BEATS,
  CYCLE_DURATION,
  MERIDIAN_META,
  anatomicalRadiusAt,
  buildMeridianTopology,
  regionAttenAt,
} from "./meridian-topology.js";

function createSeededRand(seed = 20261019) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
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
    if (o.length && p.distanceTo(o[o.length - 1]) < 0.025) continue;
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

/**
 * Builds an anatomically variable-radius subcutaneous meridian TubeGeometry with baked:
 * - aGlobalU: continuous global arc-length phase ∈ [0, 1]
 * - aArcLen: physical cumulative arc distance (uniform chevron pitch!)
 * - aTangent: forward physiological flow tangent (for view-independent › › › micro-chevrons!)
 * - aBaseR: local tube radius (enables GPU-side hairline shrinking without extra geometry!)
 * - aRegionAtten: smooth bloom attenuation in dense head/hand/foot regions
 */
function buildVariableTubeGeometry(
  curve,
  tubularSegments,
  radialSegments,
  uStart,
  uEnd,
  arcOffset,
  radiusScale = 1.0,
  fixedRadius = null,
  bodyNormalFn = null,
  surfaceOffset = 0.004,
  meridianKey = null
) {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const ringPts = [];
  const cumLen = [0];
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const p = curve.getPointAt(t);
    if (bodyNormalFn && surfaceOffset !== 0) {
      const bn = bodyNormalFn(p);
      p.addScaledVector(bn, surfaceOffset);
    }
    ringPts.push(p);
    if (i > 0) {
      cumLen.push(cumLen[i - 1] + p.distanceTo(ringPts[i - 1]));
    }
  }
  const totalLen = cumLen[tubularSegments] || 1e-4;

  const vertCount = (tubularSegments + 1) * (radialSegments + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const tangents = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const globalUs = new Float32Array(vertCount);
  const arcLens = new Float32Array(vertCount);
  const baseRs = new Float32Array(vertCount);
  const regAttens = new Float32Array(vertCount);

  const P = new THREE.Vector3();
  const Nv = new THREE.Vector3();
  const vertex = new THREE.Vector3();

  let vi = 0;
  for (let i = 0; i <= tubularSegments; i++) {
    P.copy(ringPts[i]);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const T = frames.tangents[i];
    const frac = cumLen[i] / totalLen;
    const gU = uStart + frac * (uEnd - uStart);
    const aLen = arcOffset + cumLen[i];
    const localR = (fixedRadius !== null ? fixedRadius : anatomicalRadiusAt(P)) * radiusScale;
    const atten = fixedRadius !== null ? 1.0 : regionAttenAt(P, meridianKey);

    for (let j = 0; j <= radialSegments; j++) {
      const vFrac = j / radialSegments;
      const theta = vFrac * Math.PI * 2;
      const sin = Math.sin(theta);
      const cos = -Math.cos(theta);

      Nv.set(
        cos * N.x + sin * B.x,
        cos * N.y + sin * B.y,
        cos * N.z + sin * B.z
      );
      if (Nv.lengthSq() > 1e-8) Nv.normalize();
      else Nv.set(0, 0, 1);

      vertex.copy(P).addScaledVector(Nv, localR);

      positions[vi * 3] = isFinite(vertex.x) ? vertex.x : 0;
      positions[vi * 3 + 1] = isFinite(vertex.y) ? vertex.y : 0;
      positions[vi * 3 + 2] = isFinite(vertex.z) ? vertex.z : 0;

      normals[vi * 3] = isFinite(Nv.x) ? Nv.x : 0;
      normals[vi * 3 + 1] = isFinite(Nv.y) ? Nv.y : 0;
      normals[vi * 3 + 2] = isFinite(Nv.z) ? Nv.z : 1;

      tangents[vi * 3] = isFinite(T.x) ? T.x : 0;
      tangents[vi * 3 + 1] = isFinite(T.y) ? T.y : 1;
      tangents[vi * 3 + 2] = isFinite(T.z) ? T.z : 0;

      uvs[vi * 2] = frac;
      uvs[vi * 2 + 1] = vFrac;

      globalUs[vi] = gU;
      arcLens[vi] = aLen;
      baseRs[vi] = localR;
      regAttens[vi] = atten;
      vi++;
    }
  }

  const indices = [];
  for (let i = 1; i <= tubularSegments; i++) {
    for (let j = 1; j <= radialSegments; j++) {
      const a = (radialSegments + 1) * (i - 1) + (j - 1);
      const b = (radialSegments + 1) * i + (j - 1);
      const c = (radialSegments + 1) * i + j;
      const d = (radialSegments + 1) * (i - 1) + j;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("aTangent", new THREE.BufferAttribute(tangents, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("aGlobalU", new THREE.BufferAttribute(globalUs, 1));
  geo.setAttribute("aArcLen", new THREE.BufferAttribute(arcLens, 1));
  geo.setAttribute("aBaseR", new THREE.BufferAttribute(baseRs, 1));
  geo.setAttribute("aRegionAtten", new THREE.BufferAttribute(regAttens, 1));
  geo.setIndex(indices);
  return geo;
}

function closestArcFractionOnCurve(curve, targetPos, samples = 96) {
  let bestT = 0;
  let bestD2 = Infinity;
  const tmp = new THREE.Vector3();
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    curve.getPointAt(t, tmp);
    const d2 = tmp.distanceToSquared(targetPos);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestT = t;
    }
  }
  return bestT;
}

/**
 * v0.3.0 Oriental Jade Holographic Body & 100% Pure-GPU Guided Qi-Flow Meridian Renderer
 * - Zero CPU particle loops, zero per-frame BufferAttribute uploads, zero geometry leaks!
 * - Global arc-length continuity across all 12 meridians & branches
 * - Anatomically variable-radius subcutaneous jade vessels
 * - View-independent directional micro-chevrons (› › ›) + 8.0s 4-beat Primary Qi Surge comet
 * - Domino ripple acupoint illumination synchronized to exact comet arrival phase aHitU
 * - Internal Organ Qi-Sea core + Beat 1 internal duct + Beat 4 handoff qi-bridge to next shichen
 * - Default "Hairline Void" (微丝净空) background mode with 3-state switching (hairline / solo / all)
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

    this.bgMode = "hairline"; // "hairline" (default 微丝净空) | "solo" (独显本经) | "all" (十二经全览)
    this.cycleResetSec = 0;
    this.lastTsec = 0;
    this.currentCycleU = 0;

    this.sharedUniforms = {
      uT: { value: 0 },
      uCycle: { value: 0 }, // fract((uT - uCycleReset) / 8.0) ∈ [0, 1)
      uCamD: { value: 60 },
      uS: { value: this.dpr },
      // Background layer mode uniforms (updated instantly on toggle)
      uBgOpacity: { value: 0.075 },
      uBgRadiusScale: { value: 0.44 },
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
      // Active meridian & 4-beat guided flow uniforms
      uActiveMain: { value: new THREE.Color() },
      uActiveHot: { value: new THREE.Color() },
      uActiveGlow: { value: new THREE.Color() },
      uBridgeCol: { value: new THREE.Color() },
      uAcuCol: { value: new THREE.Color() },
      uAcuSel: { value: new THREE.Color() },
      // Floor astrolabe
      uFloorA: { value: new THREE.Color() },
      uFloorB: { value: new THREE.Color() },
    };

    this.haloTex = makeHaloTexture();

    this.meridianPools = {};
    this.allAnchors = [];
    this.flowAudit = {};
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
    this.setBackgroundMode(this.bgMode);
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

    // 1) Depth pre-pass with polygonOffset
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
          float torsoMask = smoothstep(7.2, 11.4, position.y) * smoothstep(14.5, 11.8, position.y);
          // Strictly non-negative outward breathing [0..+0.022] so holo mesh never sinks behind static depthMesh
          float breath = (0.5 + 0.5 * sin(uT * 1.15)) * 0.022 * torsoMask;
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

          float fr = smoothstep(0.04, 1.0, pow(e, 1.75));
          float fr2 = pow(e, 1.15);
          float iriShift = clamp(0.20 + 0.55 * sin(nv * 3.14159 + vL.y * 0.22 + uT * 0.25) * 0.5 + 0.25, 0.0, 1.0);
          vec3 rimCol = mix(uRimA, uRimB, iriShift * 0.55);

          float scan = pow(0.5 + 0.5 * sin(vL.y * 38.0 - uT * 0.65), 4.0) * 0.04;
          float auraBand = exp(-pow((fract(vL.y * 0.052 - uT * 0.028) - 0.5) * 11.0, 2.0));

          float y = clamp(vL.y / 16.3, 0.0, 1.0);
          vec3 deep = mix(uDeepA, uDeepB, y);

          vec3 c = deep * (0.12 + fr2 * 0.34)
                 + rimCol * fr * 0.56
                 + rimCol * auraBand * 0.06 * (0.35 + fr2)
                 + rimCol * scan * (0.28 + fr2);

          vec3 Lg = normalize(vec3(-0.42, 0.62, 0.66));
          vec3 Lback = normalize(vec3(0.45, -0.25, -0.82));
          float nl = dot(N, Lg);
          float wrapDif = clamp((nl + 0.65) / 1.65, 0.0, 1.0);
          wrapDif *= wrapDif;
          float sss = pow(clamp(dot(V, -Lback + N * 0.35), 0.0, 1.0), 2.4) * (0.45 + 0.55 * fr2);
          float spec = pow(max(dot(reflect(-Lg, N), V), 1e-4), 26.0);

          c += uJade * wrapDif * 0.26 * vAO
             + uJade * sss * 0.20
             + uSpec * spec * 0.11 * vAO
             + uInner * pow(max(nv, 1e-4), 2.2) * 0.60;

          float dz = clamp((uCamD - vZ) / max(2.2, uCamD * 0.055), -1.0, 1.0);
          c *= (0.82 + 0.24 * dz) * mix(0.72, 1.0, vAO);
          c = clamp(c, vec3(0.0), vec3(uMaxBright * 0.84));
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
      opacity: 0.012,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const wire = new THREE.LineSegments(new THREE.WireframeGeometry(geo), this.wireMat);
    wire.renderOrder = 3;
    this.body.add(wire);

    // 4) Subtle micro-stardust vertices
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
          vA = 0.014 + tw * 0.14 * step(0.68, aR);
          gl_PointSize = (1.0 + tw * 0.65) * uS;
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
          float rOuter = exp(-pow((r - 4.35) * 14.0, 2.0)) * 0.16;
          float rMid   = exp(-pow((r - 3.25) * 10.0, 2.0)) * 0.24;
          float rInner = exp(-pow((r - 2.05) * 15.0, 2.0)) * 0.14;
          float tick12 = step(0.90, fract(a * 12.0 / 6.2831853 + uT * 0.008)) * exp(-pow((r - 3.78) * 9.0, 2.0)) * 0.20;
          float tick36 = step(0.91, fract(a * 36.0 / 6.2831853 - uT * 0.012)) * exp(-pow((r - 2.65) * 11.0, 2.0)) * 0.12;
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
    const g = new THREE.RingGeometry(0.085, 0.165, 36);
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
          float ring = exp(-pow((r - 0.125) * 56.0, 2.0));
          gl_FragColor = vec4(uCol * ring * (0.48 + pulse * 0.34), 1.0);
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

    // 1) Shared pure-GPU Domino Ripple Acupoint Shaders (front + X-ray far)
    const acuVS = `
      attribute float aHitU;
      attribute float aRole;
      attribute float aDens;
      uniform float uT;
      uniform float uCycle;
      uniform float uS;
      varying float vHitAge;
      varying float vFlash;
      varying float vRipple;
      varying float vRole;
      varying float vDens;

      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;

        // Exact arrival time of the Primary Qi Surge comet along [0.14 -> 0.78]
        float hitTime = ${BEATS.ORIGIN_END.toFixed(3)} + aHitU * ${(BEATS.FLOW_END - BEATS.ORIGIN_END).toFixed(3)};
        float age = uCycle - hitTime;

        // Domino ignition & smooth residual afterglow
        float triggered = step(0.0, age) * step(age, 0.55);
        float flash = triggered * exp(-max(age, 0.0) * 14.0);
        float afterglow = triggered * exp(-max(age, 0.0) * 4.2) * 0.45;

        // Start acupoint (role=1) also ignites cleanly when Beat 1 organ duct arrives
        float startGlow = step(0.5, aRole) * step(aRole, 1.5)
          * smoothstep(0.06, 0.14, uCycle) * exp(-max(uCycle - 0.14, 0.0) * 7.0) * 0.85;

        // Terminal acupoint (role=3) resonates warmly during Beat 3 & Beat 4 handoff
        float endRes = step(2.5, aRole)
          * smoothstep(0.75, 0.80, uCycle) * (1.0 - smoothstep(0.92, 1.0, uCycle))
          * (0.72 + 0.28 * sin(uT * 9.0));

        // Featured acupoint (role=2) holds gentle signature poise
        float featBase = step(1.5, aRole) * step(aRole, 2.5) * (0.28 + 0.14 * sin(uT * 2.2));

        float totalFlash = clamp(flash + afterglow + startGlow + endRes + featBase, 0.0, 1.35);
        float rippleT = triggered * clamp(age / 0.15, 0.0, 1.0);
        float rippleActive = triggered * step(age, 0.15) * (1.0 - smoothstep(0.09, 0.15, age));
        if (aRole > 2.5 && uCycle >= 0.77 && uCycle <= 0.90) {
          rippleT = fract((uCycle - 0.77) * 11.0);
          rippleActive = max(rippleActive, 0.85 * (1.0 - rippleT));
        }

        vHitAge = rippleT;
        vFlash = totalFlash;
        vRipple = rippleActive;
        vRole = aRole;
        vDens = aDens;

        float roleBoost = aRole > 1.5 ? 4.2 : (aRole > 0.5 ? 2.8 : 0.0);
        float sz = (4.6 + roleBoost + totalFlash * 7.0 + rippleActive * 7.2) * mix(0.42, 1.0, aDens);
        gl_PointSize = sz * uS;
      }
    `;

    const acuFS = (farMul) => `
      precision highp float;
      uniform vec3 uAcuCol, uActiveHot;
      varying float vHitAge;
      varying float vFlash;
      varying float vRipple;
      varying float vRole;
      varying float vDens;

      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;

        // Crisp star pinpoint core
        float core = exp(-d * d * 46.0);
        float halo = exp(-d * d * 11.5) * 0.42;

        // Subtle 4-point celestial cross gleam on landmark/featured/flashing points
        float crossStar = exp(-abs(uv.x) * 28.0) * exp(-abs(uv.y) * 9.0)
                        + exp(-abs(uv.y) * 28.0) * exp(-abs(uv.x) * 9.0);
        float starMask = smoothstep(0.25, 0.95, vFlash + step(1.5, vRole) * 0.45);

        // Expanding domino water-ripple ring
        float ringR = mix(0.10, 0.45, vHitAge);
        float ring = exp(-pow((d - ringR) * 26.0, 2.0)) * vRipple;

        vec3 col = mix(uAcuCol, uActiveHot, clamp(vFlash * 0.75, 0.0, 1.0));
        float energy = (0.18 + vFlash * 0.82) * (core + halo)
                     + crossStar * 0.22 * starMask
                     + ring * 0.95;

        gl_FragColor = vec4(col * energy * vDens * ${farMul.toFixed(2)}, 1.0);
      }
    `;

    this.acuMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uT: this.sharedUniforms.uT,
        uCycle: this.sharedUniforms.uCycle,
        uS: this.sharedUniforms.uS,
        uAcuCol: this.sharedUniforms.uAcuCol,
        uActiveHot: this.sharedUniforms.uActiveHot,
      },
      vertexShader: acuVS,
      fragmentShader: acuFS(1.0),
    });

    this.acuMatX = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthFunc: THREE.GreaterDepth,
      blending: THREE.AdditiveBlending,
      uniforms: this.acuMat.uniforms,
      vertexShader: acuVS,
      fragmentShader: acuFS(0.32),
    });

    // 2) Core Subcutaneous Jade Vessel Shader (handles both inactive Hairline Void & active Directional Flow)
    const coreVS = `
      attribute float aGlobalU;
      attribute float aArcLen;
      attribute vec3 aTangent;
      attribute float aBaseR;
      attribute float aRegionAtten;

      uniform float uCycle;
      uniform float uActive;
      uniform float uBgRadiusScale;

      varying float vGlobalU;
      varying float vArcLen;
      varying float vRegAtten;
      varying vec3 vN;
      varying vec3 vV;

      void main() {
        vGlobalU = aGlobalU;
        vArcLen = aArcLen;
        vRegAtten = aRegionAtten;

        // Primary Qi Surge comet head position along globalU ∈ [0, 1] during Beat 2 (0.14 -> 0.78)
        float cometU = clamp((uCycle - ${BEATS.ORIGIN_END.toFixed(3)}) / ${(BEATS.FLOW_END - BEATS.ORIGIN_END).toFixed(3)}, 0.0, 1.0);
        float inFlow = smoothstep(0.11, 0.15, uCycle) * (1.0 - smoothstep(0.79, 0.85, uCycle));
        float distBehind = cometU - aGlobalU;
        float cometHead = inFlow * exp(-pow(distBehind / 0.032, 2.0));

        // Inactive meridians shrink smoothly to gossamer hairlines; active swells gently as comet passes!
        float radiusDelta = mix(
          -aBaseR * (1.0 - uBgRadiusScale),
          aBaseR * (0.12 + cometHead * 0.55),
          uActive
        );
        vec3 displaced = position + normal * radiusDelta;

        vec4 mv = modelViewMatrix * vec4(displaced, 1.0);
        vec3 n = normalMatrix * normal;
        float ln = length(n);
        vN = ln > 1e-5 ? n / ln : vec3(0.0, 0.0, 1.0);
        vV = length(mv.xyz) > 1e-5 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `;

    const makeCoreMat = (baseColorHex, isFar) => {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uT: this.sharedUniforms.uT,
          uCycle: this.sharedUniforms.uCycle,
          uCamD: this.sharedUniforms.uCamD,
          uBgOpacity: this.sharedUniforms.uBgOpacity,
          uBgRadiusScale: this.sharedUniforms.uBgRadiusScale,
          uBaseCol: { value: new THREE.Color(baseColorHex).multiplyScalar(0.86) },
          uActiveMain: this.sharedUniforms.uActiveMain,
          uActiveHot: this.sharedUniforms.uActiveHot,
          uActive: { value: 0.0 },
          uFar: { value: isFar ? 1.0 : 0.0 },
        },
        vertexShader: coreVS,
        fragmentShader: `
          precision highp float;
          uniform float uT, uCycle, uCamD, uBgOpacity, uActive, uFar;
          uniform vec3 uBaseCol, uActiveMain, uActiveHot;
          varying float vGlobalU;
          varying float vArcLen;
          varying float vRegAtten;
          varying vec3 vN;
          varying vec3 vV;

          void main() {
            vec3 N = length(vN) > 1e-5 ? normalize(vN) : vec3(0.0, 0.0, 1.0);
            float f = clamp(abs(dot(N, vV)), 0.0, 1.0);
            float dLight = clamp(dot(N, normalize(vec3(-0.35, 0.62, 0.70))) * 0.5 + 0.5, 0.0, 1.0);

            // Inactive Hairline Void / Overview vessel
            float farDim = uFar > 0.5 ? 0.30 : 1.0;
            vec3 dimCol = uBaseCol * uBgOpacity * farDim * (0.48 + 0.72 * dLight * dLight) * (0.55 + 0.45 * f) * vRegAtten;

            // Distance-adaptive 3x harmonic Directional Micro-Chevrons (› › ›):
            // Panorama (large uCamD): crisp macro-readable 0.60-pitch arrowheads
            // Macro close-up (small uCamD): ultra-fine 0.20-pitch filigree chevrons (zero zoom swim!)
            float radialEdge = sqrt(max(0.0, 1.0 - f * f));
            float macroMix = smoothstep(32.0, 14.0, uCamD);

            float phFine = fract((vArcLen - uT * 0.90 + radialEdge * 0.13) / 0.20);
            float chevFine = pow(max(smoothstep(0.16, 0.86, phFine), 1e-4), 2.6) * (1.0 - smoothstep(0.86, 0.97, phFine));

            float phPano = fract((vArcLen - uT * 0.90 + radialEdge * 0.32) / 0.60);
            float chevPano = pow(max(smoothstep(0.28, 0.84, phPano), 1e-4), 2.4) * (1.0 - smoothstep(0.84, 0.95, phPano));

            float chevron = mix(chevPano, chevFine, macroMix);

            // Primary Qi Surge Comet ("锋矢游龙") along global arc-length [0 -> 1]
            float cometU = clamp((uCycle - ${BEATS.ORIGIN_END.toFixed(3)}) / ${(BEATS.FLOW_END - BEATS.ORIGIN_END).toFixed(3)}, 0.0, 1.0);
            float flowWindow = smoothstep(0.11, 0.145, uCycle) * (1.0 - smoothstep(0.79, 0.87, uCycle));
            float distBehind = cometU - vGlobalU;

            // Arrowhead spear tip + 0.26-length silk exponential decay tail (calibrated against whiteout)
            float tipMask = smoothstep(-0.022, 0.004, distBehind);
            float tailDecay = exp(-max(distBehind, 0.0) * 10.2) * smoothstep(0.28, 0.0, distBehind);
            float comet = flowWindow * tipMask * tailDecay;
            float cometTip = flowWindow * exp(-pow((distBehind - 0.006) / 0.018, 2.0));

            // Sculptural subcutaneous jade conduit + high-contrast directional chevrons + controlled molten comet
            float cylCore = 0.36 + 0.64 * f;
            float baseMod = mix(0.64 + 0.36 * chevPano, 1.0, macroMix);
            vec3 baseStream = uActiveMain * (0.20 + 0.16 * dLight) * cylCore * baseMod;
            vec3 chevLight = mix(uActiveMain, uActiveHot, mix(0.82, 0.72, macroMix)) * chevron * (mix(0.64, 0.48, macroMix) + comet * 0.50);
            vec3 cometLight = mix(uActiveMain, uActiveHot, 0.32 + 0.46 * cometTip) * (comet * 0.48 + cometTip * 0.38);

            vec3 actCol = clamp((baseStream + chevLight + cometLight) * vRegAtten, vec3(0.0), vec3(1.05));
            if (uFar > 0.5) actCol *= 0.28;

            gl_FragColor = vec4(mix(dimCol, actCol, uActive), 1.0);
          }
        `,
      });
      if (isFar) mat.depthFunc = THREE.GreaterDepth;
      return mat;
    };

    // 3) Directional Silk Glow Ribbon Envelope (amplifies › › › chevrons & comet silhouette at panorama scale)
    const makeGlowMat = (isFar) => {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uT: this.sharedUniforms.uT,
          uCycle: this.sharedUniforms.uCycle,
          uCamD: this.sharedUniforms.uCamD,
          uActiveGlow: this.sharedUniforms.uActiveGlow,
          uActiveHot: this.sharedUniforms.uActiveHot,
          uFar: { value: isFar ? 1.0 : 0.0 },
        },
        vertexShader: `
          attribute float aGlobalU;
          attribute float aArcLen;
          attribute float aBaseR;
          attribute float aRegionAtten;
          uniform float uCycle;
          varying float vGlobalU;
          varying float vArcLen;
          varying float vRegAtten;
          varying vec3 vN;
          varying vec3 vV;

          void main() {
            vGlobalU = aGlobalU;
            vArcLen = aArcLen;
            vRegAtten = aRegionAtten;

            float cometU = clamp((uCycle - ${BEATS.ORIGIN_END.toFixed(3)}) / ${(BEATS.FLOW_END - BEATS.ORIGIN_END).toFixed(3)}, 0.0, 1.0);
            float flowWindow = smoothstep(0.11, 0.15, uCycle) * (1.0 - smoothstep(0.79, 0.86, uCycle));
            float distBehind = cometU - aGlobalU;
            float swell = flowWindow * exp(-pow(distBehind / 0.045, 2.0)) * aBaseR * 0.52 * aRegionAtten;

            vec3 p = position + normal * swell;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vec3 n = normalMatrix * normal;
            vN = length(n) > 1e-5 ? n / length(n) : vec3(0.0, 0.0, 1.0);
            vV = length(mv.xyz) > 1e-5 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          precision highp float;
          uniform float uT, uCycle, uCamD, uFar;
          uniform vec3 uActiveGlow, uActiveHot;
          varying float vGlobalU;
          varying float vArcLen;
          varying float vRegAtten;
          varying vec3 vN;
          varying vec3 vV;

          void main() {
            vec3 N = length(vN) > 1e-5 ? normalize(vN) : vec3(0.0, 0.0, 1.0);
            float f = clamp(abs(dot(N, vV)), 0.0, 1.0);
            float softEdge = pow(max(f, 1e-4), 1.85);
            float radialEdge = sqrt(max(0.0, 1.0 - f * f));
            float macroMix = smoothstep(32.0, 14.0, uCamD);

            // Distance-adaptive directional feather chevrons along the outer glow sheath
            float phFine = fract((vArcLen - uT * 0.90 + radialEdge * 0.16) / 0.20);
            float chevFine = pow(max(smoothstep(0.14, 0.85, phFine), 1e-4), 2.5) * (1.0 - smoothstep(0.85, 0.97, phFine));

            float phPano = fract((vArcLen - uT * 0.90 + radialEdge * 0.36) / 0.60);
            float chevPano = pow(max(smoothstep(0.24, 0.82, phPano), 1e-4), 2.2) * (1.0 - smoothstep(0.82, 0.95, phPano));

            float chevron = mix(chevPano, chevFine, macroMix);

            float cometU = clamp((uCycle - ${BEATS.ORIGIN_END.toFixed(3)}) / ${(BEATS.FLOW_END - BEATS.ORIGIN_END).toFixed(3)}, 0.0, 1.0);
            float flowWindow = smoothstep(0.11, 0.145, uCycle) * (1.0 - smoothstep(0.79, 0.87, uCycle));
            float distBehind = cometU - vGlobalU;
            float tipMask = smoothstep(-0.025, 0.004, distBehind);
            float tailDecay = exp(-max(distBehind, 0.0) * 9.0) * smoothstep(0.28, 0.0, distBehind);
            float comet = flowWindow * tipMask * tailDecay;
            float cometTip = flowWindow * exp(-pow((distBehind - 0.008) / 0.022, 2.0));

            vec3 col = mix(uActiveGlow, uActiveHot, clamp(cometTip * 0.52 + chevron * 0.42, 0.0, 1.0));
            // Quadratic vRegAtten on outer glow prevents sacral 4-line additive blowout
            float envAtten = vRegAtten * vRegAtten;
            float alpha = (0.045 + chevron * mix(0.32, 0.22, macroMix) + comet * 0.22 + cometTip * 0.18) * softEdge * envAtten;
            if (uFar > 0.5) alpha *= 0.26;

            gl_FragColor = vec4(clamp(col * alpha, vec3(0.0), vec3(0.68)), 1.0);
          }
        `,
      });
      if (isFar) mat.depthFunc = THREE.GreaterDepth;
      return mat;
    };

    // 4) Shared Beat 1 Internal Organ Qi-Sea Volumetric Core Shader
    this.organCoreMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uT: this.sharedUniforms.uT,
        uCycle: this.sharedUniforms.uCycle,
        uMain: this.sharedUniforms.uActiveMain,
        uHot: this.sharedUniforms.uActiveHot,
        uGlow: this.sharedUniforms.uActiveGlow,
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uT, uCycle;
        uniform vec3 uMain, uHot, uGlow;
        varying vec2 vUv;

        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;

          // Strong awakening swell during Beat 1 (0.00 -> 0.14), warm breathing ember afterwards
          float beat1 = smoothstep(0.0, 0.05, uCycle) * (1.0 - smoothstep(0.11, 0.24, uCycle));
          float breath = 0.22 + 0.06 * sin(uT * 2.2) + beat1 * 0.48;

          float core = exp(-r * r * 12.5);
          float aura = exp(-r * r * 3.4) * 0.42;
          // Delicate expanding pulse ring during Beat 1
          float ringR = mix(0.16, 0.84, clamp(uCycle / 0.16, 0.0, 1.0));
          float ring = exp(-pow((r - ringR) * 14.0, 2.0)) * beat1 * 0.44;

          vec3 col = mix(uGlow, uMain, core) * aura
                   + mix(uMain, uHot, 0.45) * core * 0.52
                   + uHot * ring;

          gl_FragColor = vec4(clamp(col * breath * smoothstep(1.0, 0.65, r), vec3(0.0), vec3(0.95)), 1.0);
        }
      `,
    });

    // 5) Shared Beat 1 Internal Duct Shader (Organ Qi-Sea -> Bilateral Start Acupoints)
    this.organDuctMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uT: this.sharedUniforms.uT,
        uCycle: this.sharedUniforms.uCycle,
        uMain: this.sharedUniforms.uActiveMain,
        uHot: this.sharedUniforms.uActiveHot,
      },
      vertexShader: `
        attribute float aGlobalU;
        attribute float aArcLen;
        varying float vU;
        varying float vArc;
        void main() {
          vU = aGlobalU;
          vArc = aArcLen;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uT, uCycle;
        uniform vec3 uMain, uHot;
        varying float vU;
        varying float vArc;
        void main() {
          // Animated flowing dashes from organ (vU=0) to Start Acupoint (vU=1)
          float dash = smoothstep(0.25, 0.55, fract(vArc * 3.4 - uT * 1.45))
                     * (1.0 - smoothstep(0.75, 0.95, fract(vArc * 3.4 - uT * 1.45)));

          // Beat 1 delivery pulse sweeps 0 -> 1 between cycle 0.02 and 0.145
          float head = clamp((uCycle - 0.015) / 0.125, 0.0, 1.0);
          float win = smoothstep(0.0, 0.02, uCycle) * (1.0 - smoothstep(0.15, 0.24, uCycle));
          float d = head - vU;
          float surge = win * smoothstep(-0.08, 0.02, d) * exp(-max(d, 0.0) * 5.2);

          float endFade = smoothstep(0.0, 0.06, vU) * smoothstep(1.0, 0.94, vU);
          float energy = (0.06 + dash * 0.14) * (0.28 + 0.72 * win) + surge * (0.55 + dash * 0.45);
          vec3 col = mix(uMain, uHot, clamp(surge * 0.8, 0.0, 1.0));
          gl_FragColor = vec4(col * energy * endFade, 1.0);
        }
      `,
    });

    // 6) Shared Beat 4 Handoff Qi-Bridge Shader (End Acupoint -> Next Shichen Start Acupoint)
    this.handoffBridgeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uT: this.sharedUniforms.uT,
        uCycle: this.sharedUniforms.uCycle,
        uBridgeCol: this.sharedUniforms.uBridgeCol,
        uHot: this.sharedUniforms.uActiveHot,
      },
      vertexShader: `
        attribute float aGlobalU;
        attribute float aArcLen;
        varying float vU;
        varying float vArc;
        void main() {
          vU = aGlobalU;
          vArc = aArcLen;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uT, uCycle;
        uniform vec3 uBridgeCol, uHot;
        varying float vU;
        varying float vArc;
        void main() {
          // Active prominently during Beat 4 (0.83 -> 1.00)
          float win = smoothstep(0.81, 0.85, uCycle) * (1.0 - smoothstep(0.96, 1.0, uCycle));
          if (win < 0.005) discard;

          float prog = clamp((uCycle - 0.83) / 0.15, 0.0, 1.0);
          float dash = smoothstep(0.14, 0.42, fract(vArc * 3.8 - uT * 2.2))
                     * (1.0 - smoothstep(0.68, 0.92, fract(vArc * 3.8 - uT * 2.2)));

          float d = prog - vU;
          float headPulse = smoothstep(-0.10, 0.01, d) * exp(-max(d, 0.0) * 4.5);
          float reveal = smoothstep(prog + 0.08, prog - 0.02, vU);

          vec3 col = mix(uBridgeCol, uHot, clamp(headPulse * 0.72, 0.0, 1.0));
          float alpha = win * ((0.30 + dash * 0.62) * reveal + headPulse * 0.95);
          gl_FragColor = vec4(col * alpha, 1.0);
        }
      `,
    });

    // Pass 1: Build topologies and core/glow/acupoint pools for all 12 meridians
    const normalFn = (p) => this._nearestBodyNormal(p);
    const startPointsByKey = {}; // key -> { posL, posR }
    const endPointsByKey = {};   // key -> { posL, posR }

    for (const k of order) {
      const mInfo = meridians[k];
      const topo = buildMeridianTopology(k, md[k].segs);
      this.flowAudit[k] = {
        totalSegs: topo.totalSegs,
        reversedFixed: topo.reversedCount,
        dir: mInfo.dir,
      };

      const coreMaterials = [];
      const coreMeshes = [];
      const activeOnlyGroup = new THREE.Group();
      activeOnlyGroup.visible = false;
      merRoot.add(activeOnlyGroup);

      const anchors = [];
      const seenCodes = new Set();

      for (const s of topo.segs) {
        const v = cleanPts(s.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
        const curve = new THREE.CatmullRomCurve3(v, false, "centripetal");
        const segCount = Math.max(22, Math.round(v.length * 2.1));

        // Anatomically variable-radius subcutaneous core tube
        const coreGeo = buildVariableTubeGeometry(
          curve,
          segCount,
          8,
          s.uStart,
          s.uEnd,
          s.arcOffset,
          1.0,
          null,
          normalFn,
          0.005,
          k
        );
        const matFront = makeCoreMat(mInfo.color, false);
        const matFar = makeCoreMat(mInfo.color, true);
        coreMaterials.push(matFront, matFar);

        const mFront = new THREE.Mesh(coreGeo, matFront);
        const mFar = new THREE.Mesh(coreGeo, matFar);
        mFront.renderOrder = 6;
        mFar.renderOrder = 5;
        coreMeshes.push(mFront, mFar);
        merRoot.add(mFar, mFront);

        // Pre-built active directional silk glow envelope
        const glowGeo = buildVariableTubeGeometry(
          curve,
          segCount,
          8,
          s.uStart,
          s.uEnd,
          s.arcOffset,
          2.65,
          null,
          normalFn,
          0.005,
          k
        );
        const gFront = new THREE.Mesh(glowGeo, makeGlowMat(false));
        const gFar = new THREE.Mesh(glowGeo, makeGlowMat(true));
        gFront.renderOrder = 6.5;
        gFar.renderOrder = 5.2;
        activeOnlyGroup.add(gFar, gFront);

        // Collect acupoint anchors with exact global arc-length arrival phase hitU
        for (const a of s.anchors) {
          const pos = new THREE.Vector3(a.p[0], a.p[1], a.p[2]);
          const normal = this._nearestBodyNormal(pos);
          const localFrac = closestArcFractionOnCurve(curve, pos, 96);
          const hitU = THREE.MathUtils.clamp(s.uStart + localFrac * (s.uEnd - s.uStart), 0, 1);
          const side = pos.x >= 0 ? 1 : -1;
          const rec = {
            code: a.code,
            meridian: k,
            side,
            hitU,
            localPos: pos,
            normal,
            info: this.acupointMap.get(a.code) || null,
          };
          anchors.push(rec);
          this.allAnchors.push(rec);
          seenCodes.add(a.code);
        }
      }

      // Locate bilateral Start & End acupoints (for Organ Ducts, Handoff Bridges & Landmark Tags)
      const meta = MERIDIAN_META[k];
      const findBilateral = (targetCode, fallbackExtreme) => {
        const matches = anchors.filter((a) => a.code === targetCode);
        let posL = matches.find((a) => a.side > 0)?.localPos || null;
        let posR = matches.find((a) => a.side < 0)?.localPos || null;
        if (!posL || !posR) {
          const leftSide = anchors.filter((a) => a.side > 0).sort((a, b) => a.hitU - b.hitU);
          const rightSide = anchors.filter((a) => a.side < 0).sort((a, b) => a.hitU - b.hitU);
          if (!posL && leftSide.length) {
            posL = (fallbackExtreme === "start" ? leftSide[0] : leftSide[leftSide.length - 1]).localPos;
          }
          if (!posR && rightSide.length) {
            posR = (fallbackExtreme === "start" ? rightSide[0] : rightSide[rightSide.length - 1]).localPos;
          }
        }
        return { posL, posR };
      };

      const startPair = findBilateral(meta.startCode, "start");
      const endPair = findBilateral(meta.endCode, "end");
      startPointsByKey[k] = startPair;
      endPointsByKey[k] = endPair;

      // Build Domino Acupoint Points buffer with exact aHitU & aRole
      const posArr = [];
      const hitUArr = [];
      const roleArr = [];
      const densArr = [];
      const featuredCode = mInfo.featuredAcupoint;

      anchors.forEach((a, idx) => {
        posArr.push(a.localPos.x, a.localPos.y, a.localPos.z);
        hitUArr.push(a.hitU);

        let role = 0.0;
        if (a.code === meta.startCode) role = 1.0;
        else if (a.code === featuredCode) role = 2.0;
        else if (a.code === meta.endCode) role = 3.0;
        roleArr.push(role);

        // Count bilateral neighbors across ALL anchors of this meridian (left + right + inner/outer branches) within 1.15 units
        let closeCount = 0;
        for (let j = 0; j < anchors.length; j++) {
          if (j === idx) continue;
          if (a.localPos.distanceTo(anchors[j].localPos) < 1.15) closeCount++;
        }
        const isDenseZone =
          a.localPos.y > 13.7 ||
          (Math.abs(a.localPos.x) > 2.2 && a.localPos.y < 8.8) ||
          a.localPos.y < 1.1;
        let dens =
          closeCount >= 6
            ? 0.16
            : closeCount >= 4
            ? 0.21
            : closeCount === 3
            ? 0.30
            : closeCount === 2
            ? 0.44
            : closeCount === 1
            ? 0.66
            : 0.90;
        if (isDenseZone) dens = Math.min(dens, 0.54);
        // Bladder sacral Eight-Liao region (BL27–BL35): clamp tightly so bilateral 4-line convergence never blooms white
        if (k === "BL" && a.localPos.y >= 7.1 && a.localPos.y <= 9.9 && Math.abs(a.localPos.x) < 1.35) {
          dens = Math.min(dens, 0.18);
        }
        if (role > 0.5) dens = Math.max(dens, 0.92);
        densArr.push(dens);
      });

      const ag = new THREE.BufferGeometry();
      ag.setAttribute("position", new THREE.Float32BufferAttribute(posArr, 3));
      ag.setAttribute("aHitU", new THREE.Float32BufferAttribute(hitUArr, 1));
      ag.setAttribute("aRole", new THREE.Float32BufferAttribute(roleArr, 1));
      ag.setAttribute("aDens", new THREE.Float32BufferAttribute(densArr, 1));
      const acuFront = new THREE.Points(ag, this.acuMat);
      acuFront.renderOrder = 9;
      const acuFar = new THREE.Points(ag, this.acuMatX);
      acuFar.renderOrder = 5.6;
      activeOnlyGroup.add(acuFar, acuFront);

      // Build Beat 1 Internal Organ Qi-Sea billboard core + internal ducts to Start Acupoints
      const organPos = new THREE.Vector3(...meta.organPos);
      const organCore = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 2.15), this.organCoreMat);
      organCore.position.copy(organPos);
      organCore.renderOrder = 7.2;
      activeOnlyGroup.add(organCore);

      for (const sp of [startPair.posL, startPair.posR]) {
        if (!sp) continue;
        // Graceful curved internal duct from organ qi-sea -> surface Start Acupoint
        const mid = organPos.clone().lerp(sp, 0.52);
        // Curve gently through body midline/interior for distant limb/foot/head start acupoints
        mid.x *= 0.42;
        mid.z = (organPos.z + sp.z) * 0.35;
        const ductCurve = new THREE.QuadraticBezierCurve3(organPos.clone(), mid, sp.clone());
        const ductSegs = Math.max(18, Math.round(ductCurve.getLength() * 6));
        const ductGeo = buildVariableTubeGeometry(ductCurve, ductSegs, 5, 0.0, 1.0, 0.0, 1.0, 0.011);
        const ductMesh = new THREE.Mesh(ductGeo, this.organDuctMat);
        ductMesh.renderOrder = 7.4;
        activeOnlyGroup.add(ductMesh);
      }

      // Landmark records for 3D floating guidance tags (起 / ★要穴 / 止)
      const landmarkSet = {
        start: anchors.filter((a) => a.code === meta.startCode),
        featured: anchors.filter((a) => a.code === featuredCode),
        end: anchors.filter((a) => a.code === meta.endCode),
      };

      this.meridianPools[k] = {
        coreMaterials,
        coreMeshes,
        activeOnlyGroup,
        organCore,
        anchors,
        landmarkSet,
        meta,
      };
    }

    // 7) Shared Beat 4 Handoff Endpoint Breathing Ring Shader (panorama visibility for fingertip/toe handoff!)
    this.handoffRingMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uT: this.sharedUniforms.uT,
        uCycle: this.sharedUniforms.uCycle,
        uBridgeCol: this.sharedUniforms.uBridgeCol,
        uHot: this.sharedUniforms.uActiveHot,
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uT, uCycle;
        uniform vec3 uBridgeCol, uHot;
        varying vec2 vUv;
        void main() {
          float win = smoothstep(0.81, 0.85, uCycle) * (1.0 - smoothstep(0.96, 1.0, uCycle));
          if (win < 0.005) discard;
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;

          float phase = fract((uCycle - 0.82) * 5.5);
          float ringR = mix(0.18, 0.88, phase);
          float ring = exp(-pow((r - ringR) * 14.0, 2.0)) * (1.0 - phase);
          float core = exp(-r * r * 14.0) * 0.55;
          vec3 col = mix(uBridgeCol, uHot, core);
          gl_FragColor = vec4(col * (ring * 0.92 + core) * win * smoothstep(1.0, 0.72, r), 1.0);
        }
      `,
    });
    const handoffRingGeo = new THREE.PlaneGeometry(0.92, 0.92);

    // Pass 2: Build Beat 4 Handoff Qi-Bridges (Current End Acupoint -> Next Shichen Start Acupoint)
    for (const k of order) {
      const pool = this.meridianPools[k];
      pool.handoffRings = [];
      const meta = pool.meta;
      const curEnd = endPointsByKey[k];
      const nextStart = startPointsByKey[meta.nextKey];
      if (!curEnd || !nextStart) continue;

      const pairs = [
        [curEnd.posL, nextStart.posL],
        [curEnd.posR, nextStart.posR],
      ];

      for (const [pA, pB] of pairs) {
        if (!pA || !pB) continue;
        const dist = pA.distanceTo(pB);
        const mid = pA.clone().lerp(pB, 0.5);
        if (meta.handoffType === "internal" || dist > 3.2) {
          // Smooth interior chest/organ handoff arc
          mid.x *= 0.45;
          mid.z = Math.min(mid.z, 0.15);
        } else {
          // Pronounced arched luminous qi-bridge clearly visible even at full-body panorama distance
          const nA = this._nearestBodyNormal(pA);
          const nB = this._nearestBodyNormal(pB);
          const avgN = nA.add(nB).normalize();
          const lift = Math.min(0.88, Math.max(0.48, dist * 0.78));
          mid.addScaledVector(avgN, lift);
          // Graceful outward/downward flourish for fingertip & toe bridges so arc reads unmistakably
          if (Math.abs(pA.x) > 2.4 && pA.y < 8.5) {
            mid.y -= 0.42;
            mid.x += Math.sign(pA.x) * 0.30;
          } else if (pA.y < 1.2) {
            mid.y += 0.26;
          }
        }
        const bridgeCurve = new THREE.QuadraticBezierCurve3(pA.clone(), mid, pB.clone());
        const bSegs = Math.max(24, Math.round(bridgeCurve.getLength() * 16));
        const bGeo = buildVariableTubeGeometry(bridgeCurve, bSegs, 6, 0.0, 1.0, 0.0, 1.0, 0.028);
        const bMesh = new THREE.Mesh(bGeo, this.handoffBridgeMat);
        bMesh.renderOrder = 8.2;
        pool.activeOnlyGroup.add(bMesh);

        // Breathing handoff ripple rings at both current End & next Start acupoints
        for (const ep of [pA, pB]) {
          const ringMesh = new THREE.Mesh(handoffRingGeo, this.handoffRingMat);
          ringMesh.position.copy(ep);
          ringMesh.renderOrder = 8.6;
          pool.activeOnlyGroup.add(ringMesh);
          pool.handoffRings.push(ringMesh);
        }
      }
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
   * 3-state background meridian layer control:
   * - "hairline" (default 微丝净空): non-active 11 meridians shrink to fine 7.5% gossamer threads
   * - "solo"     (独显本经): non-active 11 meridians hidden completely
   * - "all"      (十二经全览): all 12 meridians displayed at classic 38% visibility
   */
  setBackgroundMode(mode) {
    if (!["hairline", "solo", "all"].includes(mode)) mode = "hairline";
    this.bgMode = mode;

    if (mode === "hairline") {
      this.sharedUniforms.uBgOpacity.value = 0.075;
      this.sharedUniforms.uBgRadiusScale.value = 0.44;
    } else if (mode === "solo") {
      this.sharedUniforms.uBgOpacity.value = 0.0;
      this.sharedUniforms.uBgRadiusScale.value = 0.40;
    } else {
      this.sharedUniforms.uBgOpacity.value = 0.38;
      this.sharedUniforms.uBgRadiusScale.value = 0.88;
    }

    for (const [k, pool] of Object.entries(this.meridianPools)) {
      const show = k === this.activeKey || mode !== "solo";
      for (const m of pool.coreMeshes) m.visible = show;
    }
  }

  replayCycle(tsec = this.lastTsec) {
    this.cycleResetSec = tsec;
    this.currentCycleU = 0;
    this.sharedUniforms.uCycle.value = 0;
  }

  /**
   * Switches active meridian using ONLY pooled uniforms & visibility flags (0 allocations!).
   */
  setActiveMeridian(key, resetCycle = false) {
    if (!this.meridianPools[key]) return false;
    const changed = key !== this.activeKey;
    if (!changed) {
      if (resetCycle) this.replayCycle(this.lastTsec);
      return false;
    }

    if (this.activeKey && this.meridianPools[this.activeKey]) {
      const prev = this.meridianPools[this.activeKey];
      prev.activeOnlyGroup.visible = false;
      for (const mat of prev.coreMaterials) mat.uniforms.uActive.value = 0.0;
      if (this.bgMode === "solo") {
        for (const m of prev.coreMeshes) m.visible = false;
      }
    }

    this.activeKey = key;
    const cur = this.meridianPools[key];
    cur.activeOnlyGroup.visible = true;
    for (const mat of cur.coreMaterials) mat.uniforms.uActive.value = 1.0;
    for (const m of cur.coreMeshes) m.visible = true;

    if (resetCycle) this.replayCycle(this.lastTsec);
    return true;
  }

  getActiveLandmarks() {
    if (!this.activeKey || !this.meridianPools[this.activeKey]) return null;
    const pool = this.meridianPools[this.activeKey];
    const mInfo = this.ziwu.meridians[this.activeKey];
    return {
      key: this.activeKey,
      meta: pool.meta,
      featuredName: mInfo?.xue?.name?.split("（")[0] || mInfo?.featuredAcupoint || "",
      featuredCode: mInfo?.featuredAcupoint || "",
      start: pool.landmarkSet.start,
      featured: pool.landmarkSet.featured,
      end: pool.landmarkSet.end,
    };
  }

  getOptimalYawDeg(key = this.activeKey) {
    return MERIDIAN_META[key]?.optimalYawDeg ?? -18;
  }

  getFlowAudit() {
    return this.flowAudit;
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
    // Handoff bridge hue: cyan-gold harmony tuned per Oriental theme
    if (theme.id === "ink") {
      u.uBridgeCol.value.setRGB(0.95, 0.44, 0.30);
    } else if (theme.id === "aurora") {
      u.uBridgeCol.value.setRGB(0.48, 0.84, 1.0);
    } else {
      u.uBridgeCol.value.setRGB(0.42, 0.90, 0.80);
    }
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

  /**
   * 100% Pure GPU frame update: ZERO CPU vertex loops, ZERO BufferAttribute uploads!
   */
  update(tsec, camera, camDist, explicitCycleU = null) {
    this.lastTsec = tsec;
    this.sharedUniforms.uT.value = tsec;
    this.sharedUniforms.uCamD.value = camDist;

    let cycleU;
    if (explicitCycleU !== null && Number.isFinite(explicitCycleU)) {
      cycleU = ((explicitCycleU % 1) + 1) % 1;
    } else {
      const elapsed = Math.max(0, tsec - this.cycleResetSec);
      cycleU = (elapsed / CYCLE_DURATION) % 1.0;
    }
    this.currentCycleU = cycleU;
    this.sharedUniforms.uCycle.value = cycleU;

    // Billboard internal organ qi-sea core & Beat 4 handoff rings toward camera
    this.body.updateMatrixWorld();
    const pool = this.activeKey ? this.meridianPools[this.activeKey] : null;
    if (pool && pool.organCore) {
      pool.organCore.lookAt(camera.position);
    }
    if (pool && pool.handoffRings && cycleU >= 0.80) {
      for (const rm of pool.handoffRings) rm.lookAt(camera.position);
    }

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
