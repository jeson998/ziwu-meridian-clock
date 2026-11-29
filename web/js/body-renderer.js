import * as THREE from "three";
import {
  BEATS,
  CYCLE_DURATION,
  MERIDIAN_META,
  buildMeridianTopology,
  anatomicalRadiusAt,
  regionAttenAt,
} from "./meridian-topology.js";

const TAU = Math.PI * 2;
const D2R = Math.PI / 180;

// Shared exact torso breathing displacement GLSL used in lockstep by body shells,
// meridians, glow sheaths, and acupoints — guarantees ZERO depth-mismatch holes or clipping!
const BREATH_FN_GLSL = `
  vec3 applyBreath(vec3 p, vec3 n, float t) {
    float torsoMask = smoothstep(7.2, 11.4, p.y) * smoothstep(14.5, 11.8, p.y);
    float breath = (0.5 + 0.5 * sin(t * 1.15)) * 0.012 * torsoMask;
    return p + n * breath;
  }
`;

function createSeededRand(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

function makeHaloTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, "rgba(120,210,230,0.08)");
  g.addColorStop(0.55, "rgba(60,120,160,0.03)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function cleanPts(arr) {
  const o = [];
  for (const p of arr) {
    if (!o.length || p.distanceTo(o[o.length - 1]) > 0.025) o.push(p);
  }
  if (o.length < 2) o.push(o[0].clone().add(new THREE.Vector3(0, 0.01, 0)));
  return o;
}

function buildVariableTubeGeometry(
  curve,
  tubularSegs,
  radialSegs,
  uStart,
  uEnd,
  arcOffset,
  radiusMultiplier = 1.0,
  fixedRadius = null,
  normalFn = null,
  surfaceLift = 0.0,
  meridianKey = ""
) {
  const nRings = tubularSegs + 1;
  const ringVerts = radialSegs + 1;
  const vertCount = nRings * ringVerts;

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const globalU = new Float32Array(vertCount);
  const arcLen = new Float32Array(vertCount);
  const tangents = new Float32Array(vertCount * 3);
  const baseRadii = new Float32Array(vertCount);
  const regAttens = new Float32Array(vertCount);
  const bodyNormals = new Float32Array(vertCount * 3);
  const indices = [];

  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const pts = [];
  for (let i = 0; i <= tubularSegs; i++) {
    pts.push(curve.getPoint(i / tubularSegs));
  }

  const cumLen = new Float32Array(nRings);
  cumLen[0] = 0;
  for (let i = 1; i <= tubularSegs; i++) {
    cumLen[i] = cumLen[i - 1] + pts[i].distanceTo(pts[i - 1]);
  }
  const totalLen = Math.max(1e-4, cumLen[tubularSegs]);

  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const cLift = new THREE.Vector3();
  const bNorm = new THREE.Vector3(0, 0, 1);

  for (let i = 0; i <= tubularSegs; i++) {
    const frac = cumLen[i] / totalLen;
    const gU = uStart + frac * (uEnd - uStart);
    const aLen = arcOffset + cumLen[i];

    const center = pts[i];
    const T = frames.tangents[i];
    const N = frames.normals[i];
    const B = frames.binormals[i];

    if (normalFn) {
      bNorm.copy(normalFn(center));
    } else {
      bNorm.set(0, 0, 1);
    }

    cLift.copy(center);
    if (normalFn && surfaceLift !== 0) {
      cLift.addScaledVector(bNorm, surfaceLift);
    }

    const rBase =
      fixedRadius !== null ? fixedRadius : anatomicalRadiusAt(center) * radiusMultiplier;
    const atten = fixedRadius !== null ? 1.0 : regionAttenAt(center, meridianKey);

    for (let j = 0; j <= radialSegs; j++) {
      const idx = i * ringVerts + j;
      const theta = (j / radialSegs) * TAU;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      n.set(
        cosT * N.x + sinT * B.x,
        cosT * N.y + sinT * B.y,
        cosT * N.z + sinT * B.z
      ).normalize();

      v.copy(cLift).addScaledVector(n, rBase);

      positions[idx * 3] = v.x;
      positions[idx * 3 + 1] = v.y;
      positions[idx * 3 + 2] = v.z;

      normals[idx * 3] = n.x;
      normals[idx * 3 + 1] = n.y;
      normals[idx * 3 + 2] = n.z;

      bodyNormals[idx * 3] = bNorm.x;
      bodyNormals[idx * 3 + 1] = bNorm.y;
      bodyNormals[idx * 3 + 2] = bNorm.z;

      tangents[idx * 3] = T.x;
      tangents[idx * 3 + 1] = T.y;
      tangents[idx * 3 + 2] = T.z;

      globalU[idx] = gU;
      arcLen[idx] = aLen;
      baseRadii[idx] = rBase;
      regAttens[idx] = atten;
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * ringVerts + j;
      const b = (i + 1) * ringVerts + j;
      const c = (i + 1) * ringVerts + (j + 1);
      const d = i * ringVerts + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("aBodyNormal", new THREE.BufferAttribute(bodyNormals, 3));
  geo.setAttribute("aGlobalU", new THREE.BufferAttribute(globalU, 1));
  geo.setAttribute("aArcLen", new THREE.BufferAttribute(arcLen, 1));
  geo.setAttribute("aTangent", new THREE.BufferAttribute(tangents, 3));
  geo.setAttribute("aBaseR", new THREE.BufferAttribute(baseRadii, 1));
  geo.setAttribute("aRegionAtten", new THREE.BufferAttribute(regAttens, 1));
  geo.setIndex(indices);
  return geo;
}

function closestArcFractionOnCurve(curve, target, samples = 96) {
  let bestT = 0;
  let bestD2 = Infinity;
  const p = new THREE.Vector3();
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    curve.getPoint(t, p);
    const d2 = p.distanceToSquared(target);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestT = t;
    }
  }
  return bestT;
}

/**
 * v0.4.0 Three-World 3D Human Body, Spatial Architecture & Pure-GPU Meridian Engine:
 * - World 1 (cyber):   3D tilted holographic gimbal astrolabe + opaque obsidian contour shell + 6s laser sweep + perspective radar grid
 * - World 2 (bronze):  100% solid opaque PBR obsidian-bronze statue + 2-tier Bagua sundial plinth + inlaid molten gold meridians (no X-ray)
 * - World 3 (quantum): Shell-less 13,380 resonant bio-stardust lifeform + live Qi-Wave Particle Resonance + cosmic aura
 * Zero depth-mismatch back holes, zero per-frame allocations, zero geometry leaks on world/meridian switch!
 */
export class BodyRenderer {
  constructor(scene, ziwuData, acupointMap, world, opts = {}) {
    this.scene = scene;
    this.ziwu = ziwuData;
    this.acupointMap = acupointMap;
    this.world = world;
    this.theme = world;
    this.worldId = world.id || "cyber";
    this.safeMode = !!opts.safeMode;
    this.dpr = opts.dpr || 1.5;
    this.rand = createSeededRand(20261129);

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.body = new THREE.Group();
    this.body.position.y = -8.24;
    this.root.add(this.body);

    this.bgMode = "hairline";
    this.cycleResetSec = 0;
    this.lastTsec = 0;
    this.currentCycleU = 0;
    this.activeBranchIdx = 0;

    this._wavePosL = new THREE.Vector3(0, 8.2, 0);
    this._wavePosR = new THREE.Vector3(0, 8.2, 0);
    this._tmpV1 = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();

    this.sharedUniforms = {
      uT: { value: 0 },
      uCycle: { value: 0 },
      uCamD: { value: 60 },
      uS: { value: this.dpr },
      uScanY: { value: 12.0 },
      uBgOpacity: { value: 0.085 },
      uBgRadiusScale: { value: 0.44 },
      uBronzeEngrave: { value: 0.0 },
      uQuantumGlow: { value: 0.0 },
      uActiveBranchIdx: { value: 0.0 },
      uTimeAngle: { value: 0.0 },
      // World body shader uniforms
      uCoreA: { value: new THREE.Color() },
      uCoreB: { value: new THREE.Color() },
      uContour: { value: new THREE.Color() },
      uRimA: { value: new THREE.Color() },
      uRimB: { value: new THREE.Color() },
      uScanCol: { value: new THREE.Color() },
      uSpec: { value: new THREE.Color() },
      uPtCol: { value: new THREE.Color() },
      // Quantum live Qi-Wave Particle Resonance uniforms
      uWavePosL: { value: this._wavePosL },
      uWavePosR: { value: this._wavePosR },
      uWaveStrength: { value: 0.0 },
      // Active meridian & 4-beat guided flow uniforms
      uActiveMain: { value: new THREE.Color() },
      uActiveHot: { value: new THREE.Color() },
      uActiveGlow: { value: new THREE.Color() },
      uBridgeCol: { value: new THREE.Color() },
      uAcuCol: { value: new THREE.Color() },
      uAcuSel: { value: new THREE.Color() },
      // Floor / pedestal accents
      uFloorA: { value: new THREE.Color() },
      uFloorB: { value: new THREE.Color() },
    };

    this.haloTex = makeHaloTexture();

    this.meridianPools = {};
    this.allGlowMaterials = [];
    this.allAnchors = [];
    this.flowAudit = {};
    this.activeKey = null;
    this.selectedAcupointCode = null;
    this.feetY = -8.24;
    this.cyberBeaconMeshes = [];
  }

  async init() {
    const [meta, buf, md] = await Promise.all([
      fetch("models/body.json").then((r) => r.json()),
      fetch("models/body.bin").then((r) => r.arrayBuffer()),
      fetch("models/meridians3d.json").then((r) => r.json()),
    ]);

    this._buildBodyPipelines(meta, buf);
    this._buildCyberSpace();
    this._buildBronzeSpace();
    this._buildQuantumSpace();
    this._buildHalo();
    this._buildPooledMeridians(md);
    this._buildSelectedReticle3D();
    this.applyWorld(this.world);
    this.setBackgroundMode(this.bgMode);
  }

  _buildBodyPipelines(meta, buf) {
    const bp = new Float32Array(buf, 0, meta.nv * 3);
    const bi = new Uint32Array(buf, meta.nv * 12, meta.nt * 3);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(bp, 3));
    geo.setIndex(new THREE.BufferAttribute(bi, 1));
    geo.computeVertexNormals();
    this.bodyPositions = bp;
    this.bodyNormals = geo.attributes.normal.array;

    // Smooth vertex crease AO for rich anatomical sculpting (clavicles, ribs, scapulae, spine, face)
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
    const ao = new Float32Array(nv);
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
      const v = 1 - Math.max(0, ao[i] || 0) * 4.2;
      A[i] = this.safeMode ? 1 : Math.min(1, Math.max(0.46, isFinite(v) ? v : 1));
    }
    geo.setAttribute("aAO", new THREE.BufferAttribute(A, 1));

    const bb = new THREE.Box3().setFromBufferAttribute(geo.attributes.position);
    this.feetY = bb.min.y + this.body.position.y;
    this.bodyGeo = geo;

    // =========================================================================
    // PIPELINE 1 (WORLD: cyber): CyberScanShell
    // Single-pass opaque-core obsidian shell (depthWrite: true, NormalBlending, alpha=0.95)
    // -> 100% IMPOSSIBLE to suffer depth-prepass back holes!
    // Crisp anti-aliased fwidth(vL.y * 13.5) topographic anatomical contour lines
    // + dual cyan/ice-white Fresnel shield + 6s Biometric Laser Sweep!
    // =========================================================================
    this.cyberShellMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      blending: THREE.NormalBlending,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
      uniforms: this.sharedUniforms,
      vertexShader: `
        attribute float aAO;
        uniform float uT;
        varying vec3 vN;
        varying vec3 vW;
        varying vec3 vL;
        varying float vAO;
        ${BREATH_FN_GLSL}
        void main() {
          vec3 displaced = applyBreath(position, normal, uT);
          vec4 w = modelMatrix * vec4(displaced, 1.0);
          vW = w.xyz;
          vL = displaced;
          vAO = clamp(aAO, 0.0, 1.0);
          vec3 n = mat3(modelMatrix) * normal;
          float ln = length(n);
          vN = ln > 1e-5 ? n / ln : vec3(0.0, 0.0, 1.0);
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uT, uScanY;
        uniform vec3 uCoreA, uCoreB, uContour, uRimA, uRimB, uScanCol, uSpec;
        varying vec3 vN;
        varying vec3 vW;
        varying vec3 vL;
        varying float vAO;

        vec3 safeN(vec3 v) {
          float l = length(v);
          return l > 1e-5 ? v / l : vec3(0.0, 0.0, 1.0);
        }

        void main() {
          vec3 V = safeN(cameraPosition - vW);
          vec3 N = safeN(vN);
          float nv = clamp(abs(dot(N, V)), 0.0, 1.0);
          float e = max(1.0 - nv, 1e-4);

          // Solid deep obsidian biometric core with balanced front + back sculptural lighting
          vec3 L1 = normalize(vec3(-0.46, 0.68, 0.58));
          vec3 L2 = normalize(vec3(0.50, 0.35, -0.78));
          float d1 = clamp((dot(N, L1) + 0.55) / 1.55, 0.0, 1.0);
          float d2 = clamp((dot(N, L2) + 0.45) / 1.45, 0.0, 1.0);
          float yNorm = clamp(vL.y / 16.3, 0.0, 1.0);

          vec3 obsidian = mix(uCoreA, uCoreB, yNorm * 0.65 + 0.35 * max(d1, d2 * 0.85));
          obsidian *= mix(0.68, 1.08, vAO);
          // Subtle cool specular gleam on anatomical ridges
          vec3 H1 = normalize(L1 + V);
          vec3 H2 = normalize(L2 + V);
          float spec = pow(max(dot(N, H1), 0.0), 34.0) * 0.24 + pow(max(dot(N, H2), 0.0), 28.0) * 0.18;

          // Razor-sharp anti-aliased horizontal anatomical topographic contour lines
          float cy = vL.y * 13.5;
          float fwY = max(fwidth(cy), 0.018);
          float distLineY = abs(fract(cy) - 0.5);
          float contour = 1.0 - smoothstep(0.0, fwY * 1.35, distLineY);
          // Major every-5th anatomical elevation ring
          float cyMaj = vL.y * 2.7;
          float fwMaj = max(fwidth(cyMaj), 0.014);
          float majorContour = 1.0 - smoothstep(0.0, fwMaj * 1.45, abs(fract(cyMaj) - 0.5));

          // Fine oblique biometric micro-mesh grid
          float diagCoord = (vL.x + vL.z * 0.7 + vL.y * 0.55) * 9.5;
          float fwD = max(fwidth(diagCoord), 0.02);
          float microGrid = (1.0 - smoothstep(0.0, fwD * 1.25, abs(fract(diagCoord) - 0.5))) * 0.24;

          // Biometric Laser Sweep (sweeps head -> toe over 6s, excites contours & edges!)
          float scanDelta = vL.y - uScanY;
          float scanLaser = exp(-pow(scanDelta * 6.5, 2.0));
          float scanWake = smoothstep(2.2, 0.0, scanDelta) * smoothstep(-0.08, 0.04, scanDelta);

          // Dual cyan + cold-white Fresnel optical shield rim
          float frSharp = pow(e, 2.35);
          float frSoft = pow(e, 1.20);
          vec3 rimCol = mix(uRimA, uRimB, smoothstep(0.45, 0.92, frSharp));

          vec3 col = obsidian * (0.82 + 0.30 * d1 + 0.18 * d2);
          col += uContour * contour * (0.11 + 0.21 * frSoft + scanWake * 0.34 + scanLaser * 0.52);
          col += uRimB * majorContour * (0.095 + 0.16 * frSoft + scanWake * 0.22);
          col += uContour * microGrid * (0.095 + 0.18 * frSoft + scanWake * 0.28);
          col += rimCol * (frSharp * 0.58 + frSoft * 0.16);
          col += uScanCol * (scanLaser * (0.30 + 0.20 * frSoft) + scanWake * 0.068);
          col += uSpec * spec * 0.82 * vAO;

          // Calm deep cyan-obsidian core (0.95) makes complementary molten-gold meridian jump off screen!
          col = clamp(col, vec3(0.0), vec3(0.92));
          gl_FragColor = vec4(col, 0.95);
        }
      `,
    });
    this.cyberShellMesh = new THREE.Mesh(geo, this.cyberShellMat);
    this.cyberShellMesh.renderOrder = 2;
    this.body.add(this.cyberShellMesh);

    // Physical 3D luminous Biometric Laser Scan Ring gliding around the body in cyber world (glow tuned -28%)
    this.cyberScanRingGroup = new THREE.Group();
    const scanTorusMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uScanCol: this.sharedUniforms.uScanCol,
        uT: this.sharedUniforms.uT,
      },
      vertexShader: `
        varying vec3 vP;
        void main() {
          vP = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform vec3 uScanCol;
        uniform float uT;
        varying vec3 vP;
        void main() {
          float a = atan(vP.y, vP.x);
          float pulse = 0.65 + 0.35 * sin(a * 6.0 - uT * 5.0);
          gl_FragColor = vec4(uScanCol * (0.48 + 0.22 * pulse), 1.0);
        }
      `,
    });
    const scanTorus = new THREE.Mesh(new THREE.TorusGeometry(2.85, 0.020, 12, 96), scanTorusMat);
    scanTorus.rotation.x = Math.PI / 2;
    const scanPlaneMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uScanCol: this.sharedUniforms.uScanCol,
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
        uniform vec3 uScanCol;
        varying vec2 vP;
        void main() {
          float r = length(vP) / 2.85;
          float edge = exp(-pow((r - 0.96) * 18.0, 2.0)) * 0.25;
          float veil = smoothstep(1.0, 0.25, r) * 0.022;
          gl_FragColor = vec4(uScanCol * (edge + veil), 1.0);
        }
      `,
    });
    const scanPlane = new THREE.Mesh(new THREE.CircleGeometry(2.85, 72), scanPlaneMat);
    scanPlane.rotation.x = -Math.PI / 2;
    this.cyberScanRingGroup.add(scanTorus, scanPlane);
    this.cyberScanRingGroup.renderOrder = 7.8;
    this.body.add(this.cyberScanRingGroup);

    // =========================================================================
    // PIPELINE 2 (WORLD: bronze): BronzeStatueMat
    // 100% OPAQUE solid PBR patinated obsidian-bronze museum sculpture!
    // No polygonOffset on statue so feet 100% occlude sundial pedestal lines beneath them!
    // Enhanced 45° front-upper warm museum gallery key light & burnished metallic GGX specular!
    // =========================================================================
    this.bronzeStatueMat = new THREE.ShaderMaterial({
      transparent: false,
      depthTest: true,
      depthWrite: true,
      blending: THREE.NormalBlending,
      side: THREE.FrontSide,
      uniforms: this.sharedUniforms,
      vertexShader: `
        attribute float aAO;
        uniform float uT;
        varying vec3 vN;
        varying vec3 vW;
        varying vec3 vL;
        varying float vAO;
        ${BREATH_FN_GLSL}
        void main() {
          vec3 displaced = applyBreath(position, normal, uT);
          vec4 w = modelMatrix * vec4(displaced, 1.0);
          vW = w.xyz;
          vL = displaced;
          vAO = clamp(aAO, 0.0, 1.0);
          vec3 n = mat3(modelMatrix) * normal;
          float ln = length(n);
          vN = ln > 1e-5 ? n / ln : vec3(0.0, 0.0, 1.0);
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform vec3 uCoreA, uCoreB, uRimA, uRimB, uSpec;
        varying vec3 vN;
        varying vec3 vW;
        varying vec3 vL;
        varying float vAO;

        vec3 safeN(vec3 v) {
          float l = length(v);
          return l > 1e-5 ? v / l : vec3(0.0, 0.0, 1.0);
        }

        float D_GGX(float ndh, float rough) {
          float a = rough * rough;
          float a2 = a * a;
          float d = (ndh * ndh) * (a2 - 1.0) + 1.0;
          return a2 / max(3.14159265 * d * d, 1e-4);
        }

        float hash31(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.yzx + 33.33);
          return fract((p.x + p.y) * p.z);
        }

        void main() {
          vec3 V = safeN(cameraPosition - vW);
          vec3 N = safeN(vN);
          float nv = max(dot(N, V), 0.001);

          float yNorm = clamp(vL.y / 16.3, 0.0, 1.0);
          float castGrain = (hash31(floor(vL * 42.0)) - 0.5) * 0.008;
          vec3 baseBronze = mix(uCoreA, uCoreB, 0.28 + 0.48 * yNorm + 0.24 * vAO) + castGrain;
          float ridgeBurnish = smoothstep(0.62, 0.98, vAO);
          // Deep calm antique dark-patinated bronze (specular & champagne rim toned down ~35% so cinnabar-gold dominates!)
          vec3 albedo = mix(baseBronze * 0.52, baseBronze * 1.18, ridgeBurnish);
          float rough = mix(0.50, 0.25, ridgeBurnish);
          vec3 F0 = vec3(0.44, 0.38, 0.26);

          vec3 Lkey = normalize(vec3(-0.34, 0.68, 0.72));
          vec3 Ckey = vec3(0.92, 0.80, 0.62);
          vec3 Lfill = normalize(vec3(0.72, 0.28, 0.56));
          vec3 Cfill = vec3(0.36, 0.31, 0.25);
          vec3 Lrim = normalize(vec3(0.32, 0.64, -0.78));
          vec3 Crim = vec3(0.72, 0.62, 0.44);

          vec3 col = albedo * vec3(0.16, 0.15, 0.13) * (0.48 + 0.52 * vAO);

          vec3 dirs[3];
          vec3 cols[3];
          dirs[0] = Lkey;  cols[0] = Ckey;
          dirs[1] = Lfill; cols[1] = Cfill;
          dirs[2] = Lrim;  cols[2] = Crim;

          for (int i = 0; i < 3; i++) {
            vec3 L = dirs[i];
            float ndl = max(dot(N, L), 0.0);
            float wrap = clamp((dot(N, L) + 0.26) / 1.26, 0.0, 1.0);
            vec3 H = safeN(L + V);
            float ndh = max(dot(N, H), 0.0);
            float vdh = max(dot(V, H), 0.0);
            vec3 F = F0 + (1.0 - F0) * pow(1.0 - vdh, 5.0);
            float D = D_GGX(ndh, rough);
            float vis = 0.25 / max(nv * max(ndl, 0.12), 0.08);
            vec3 specTerm = F * D * vis * 0.17 * ndl;
            vec3 diffTerm = albedo * wrap * 0.72;
            col += (diffTerm + specTerm) * cols[i] * mix(0.50, 1.0, vAO);
          }

          vec3 Hkey = safeN(Lkey + V);
          float satinSheen = pow(max(dot(N, Hkey), 0.0), 18.0) * max(dot(N, Lkey), 0.0);
          col += vec3(0.56, 0.46, 0.30) * satinSheen * 0.09 * (0.4 + 0.6 * vAO);

          float fresnel = pow(1.0 - nv, 2.8);
          col += mix(uRimA, uRimB, ridgeBurnish) * fresnel * (0.20 + 0.14 * vAO);

          col *= mix(0.86, 1.0, smoothstep(0.0, 2.0, vL.y));
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.54)), 1.0);
        }
      `,
    });
    this.bronzeStatueMesh = new THREE.Mesh(geo, this.bronzeStatueMat);
    this.bronzeStatueMesh.renderOrder = 2;
    this.body.add(this.bronzeStatueMesh);

    // =========================================================================
    // PIPELINE 3 (WORLD: quantum): Four-Layer Galactic Astral Spirit Architecture
    // 1) quantumAstralVeilMesh: Synchronized-breath deep royal-blue sculptural nebula interior
    //    (suppresses backdrop clutter + gives solid 3D anatomical form) + crisp ice-cyan rim aura
    // 2) wireMesh: Clean eyeball/mouth-filtered constellation micro-filament mesh
    // 3) quantumPointBody: Dense 3D voxel-deduplicated galactic diamond starfield + Qi-Wave resonance
    // 4) Molten phoenix-gold + ember-orange active meridians on top (180° fire-vs-ice contrast!)
    // =========================================================================
    this.quantumAstralVeilMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
      uniforms: this.sharedUniforms,
      vertexShader: `
        attribute float aAO;
        uniform float uT;
        varying vec3 vN;
        varying vec3 vW;
        varying vec3 vL;
        varying float vAO;
        ${BREATH_FN_GLSL}
        void main() {
          vec3 displaced = applyBreath(position, normal, uT);
          vec4 w = modelMatrix * vec4(displaced, 1.0);
          vW = w.xyz;
          vL = displaced;
          vAO = clamp(aAO, 0.0, 1.0);
          vec3 n = mat3(modelMatrix) * normal;
          float ln = length(n);
          vN = ln > 1e-5 ? n / ln : vec3(0.0, 0.0, 1.0);
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uT;
        uniform vec3 uRimA, uRimB;
        varying vec3 vN;
        varying vec3 vW;
        varying vec3 vL;
        varying float vAO;

        vec3 safeN(vec3 v) {
          float l = length(v);
          return l > 1e-5 ? v / l : vec3(0.0, 0.0, 1.0);
        }

        void main() {
          vec3 V = safeN(cameraPosition - vW);
          vec3 N = safeN(vN);
          float nv = clamp(abs(dot(N, V)), 0.0, 1.0);
          float e = max(1.0 - nv, 1e-4);

          // Balanced front + back sculptural astral lighting so chest, abs, face & back read clearly
          vec3 L1 = normalize(vec3(-0.42, 0.72, 0.56));
          vec3 L2 = normalize(vec3(0.48, 0.36, -0.78));
          float d1 = clamp((dot(N, L1) + 0.52) / 1.52, 0.0, 1.0);
          float d2 = clamp((dot(N, L2) + 0.45) / 1.45, 0.0, 1.0);
          float diff = max(d1, d2 * 0.85);

          // Gentle internal drifting cosmic nebula veil inside the silhouette
          float flowA = 0.5 + 0.5 * sin(vL.y * 0.62 - uT * 0.55 + sin(vL.x * 1.12 + vL.z * 0.92) * 1.35);
          float flowB = 0.5 + 0.5 * cos(vL.y * 1.18 + uT * 0.38 - vL.x * 0.85 + vL.z * 0.65);
          float mist = flowA * 0.62 + flowB * 0.38;

          // Keep facial AO smooth and serene (zero harsh dark orbital creases)
          float headMask = smoothstep(13.6, 14.4, vL.y);
          float aoSculpt = mix(mix(0.62, 1.16, vAO), mix(0.80, 1.12, vAO), headMask);

          // Deep royal-blue cosmic interior silhouette (#061636 -> #0d2b60) gives solid 3D form & suppresses backdrop noise
          vec3 deepSapphire = vec3(0.024, 0.082, 0.205);
          vec3 royalBlue = vec3(0.052, 0.165, 0.375);
          vec3 astralTint = vec3(0.09, 0.36, 0.64);
          vec3 col = mix(deepSapphire, royalBlue, diff * 0.72 + mist * 0.28) * aoSculpt;
          col += astralTint * mist * (0.14 + 0.12 * diff) * aoSculpt;

          // Subtle sculpted anatomical specular sheen (clavicles, brow, chest, limbs)
          vec3 H1 = safeN(L1 + V);
          vec3 H2 = safeN(L2 + V);
          float spec = pow(max(dot(N, H1), 0.0), 28.0) * 0.18 + pow(max(dot(N, H2), 0.0), 24.0) * 0.12;
          col += mix(uRimA, uRimB, 0.5) * spec * aoSculpt;

          // Crisp luminous ice-cyan -> silver-white Astral Rim Aura (#64EEFF -> #DDF9FF), calibrated below bloom blowout!
          // Gently suppress grazing Fresnel inside recessed central eye-socket/mouth folds so the face stays serene & sculptural (ZERO eye rings!)
          float faceFeatureMask = smoothstep(0.66, 0.22, abs(vL.x))
            * smoothstep(14.05, 14.35, vL.y)
            * smoothstep(15.65, 15.32, vL.y)
            * smoothstep(0.32, 0.72, vL.z);
          float rim = pow(e, 1.85) * (1.0 - faceFeatureMask * 0.84);
          float edgeCore = pow(e, 3.8) * (1.0 - faceFeatureMask * 0.90);
          vec3 rimCyan = vec3(0.392, 0.933, 1.000);
          vec3 rimWhite = vec3(0.867, 0.976, 1.000);
          col += mix(rimCyan, rimWhite, edgeCore) * (rim * 0.66 + edgeCore * 0.28) * mix(0.84, 1.04, vAO);

          // Rich interior silhouette opacity (0.64~0.74) ramping cleanly to crisp luminous rim (0.92)
          float baseAlpha = mix(0.64, 0.74, clamp(diff * 0.55 + mist * 0.45, 0.0, 1.0));
          float alpha = clamp(baseAlpha + rim * 0.24, 0.62, 0.92);
          gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(0.86)), alpha);
        }
      `,
    });
    this.quantumAstralVeilMesh = new THREE.Mesh(geo, this.quantumAstralVeilMat);
    this.quantumAstralVeilMesh.renderOrder = 2.0;
    this.body.add(this.quantumAstralVeilMesh);

    const voxelMap = new Map();
    for (let i = 0; i < nv; i++) {
      const px = bp[i * 3];
      const py = bp[i * 3 + 1];
      const pz = bp[i * 3 + 2];
      // Reject recessed inner eyeball / oral cavity vertices inside the head (ZERO owl eyes!)
      if (py > 14.15 && py < 15.65 && Math.abs(px) < 0.58 && pz > 0.40 && pz < 1.12) {
        const radSq = px * px + (pz - 0.35) * (pz - 0.35);
        if (radSq < 0.55) continue;
      }
      const isHead = py > 13.75;
      const isHandFoot = py < 1.30 || (Math.abs(px) > 2.05 && py < 9.0);
      const cell = isHead ? 0.118 : isHandFoot ? 0.108 : 0.068;
      const ix = Math.floor(px / cell);
      const iy = Math.floor(py / cell);
      const iz = Math.floor(pz / cell);
      const key = `${isHead ? "H" : isHandFoot ? "E" : "B"}:${ix},${iy},${iz}`;
      const radialOut = px * px + pz * pz + (isHead ? pz * 1.4 : 0);
      const prev = voxelMap.get(key);
      if (!prev || radialOut > prev.radialOut) {
        voxelMap.set(key, { i, px, py, pz, radialOut });
      }
    }

    const kept = Array.from(voxelMap.values());
    const qCount = kept.length;
    const dCell = 0.24;
    const densityBuckets = new Map();
    for (let k = 0; k < qCount; k++) {
      const v = kept[k];
      const bx = Math.floor(v.px / dCell);
      const by = Math.floor(v.py / dCell);
      const bz = Math.floor(v.pz / dCell);
      const bk = `${bx},${by},${bz}`;
      let arr = densityBuckets.get(bk);
      if (!arr) {
        arr = [];
        densityBuckets.set(bk, arr);
      }
      arr.push(k);
    }

    const qPos = new Float32Array(qCount * 3);
    const qNorm = new Float32Array(qCount * 3);
    const qAO = new Float32Array(qCount);
    const qRnd = new Float32Array(qCount);
    const qDens = new Float32Array(qCount);

    for (let k = 0; k < qCount; k++) {
      const v = kept[k];
      const src = v.i;
      qPos[k * 3] = v.px;
      qPos[k * 3 + 1] = v.py;
      qPos[k * 3 + 2] = v.pz;
      qNorm[k * 3] = N[src * 3];
      qNorm[k * 3 + 1] = N[src * 3 + 1];
      qNorm[k * 3 + 2] = N[src * 3 + 2];
      qAO[k] = A[src];
      qRnd[k] = this.rand();

      const bx = Math.floor(v.px / dCell);
      const by = Math.floor(v.py / dCell);
      const bz = Math.floor(v.pz / dCell);
      let closeNeighbors = 0;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            const list = densityBuckets.get(`${bx + dx},${by + dy},${bz + dz}`);
            if (!list) continue;
            for (const j of list) {
              if (j === k) continue;
              const o = kept[j];
              const ddx = o.px - v.px;
              const ddy = o.py - v.py;
              const ddz = o.pz - v.pz;
              if (ddx * ddx + ddy * ddy + ddz * ddz < 0.052) closeNeighbors++;
            }
          }
        }
      }
      let dens = 1.0 / (1.0 + closeNeighbors * 0.30);
      if (v.py > 13.9) dens *= 0.72;
      if (v.py < 1.35) dens *= 0.66;
      qDens[k] = Math.max(0.42, Math.min(1.0, dens));
    }

    const pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.BufferAttribute(qPos, 3));
    pg.setAttribute("normal", new THREE.BufferAttribute(qNorm, 3));
    pg.setAttribute("aAO", new THREE.BufferAttribute(qAO, 1));
    pg.setAttribute("aR", new THREE.BufferAttribute(qRnd, 1));
    pg.setAttribute("aDens", new THREE.BufferAttribute(qDens, 1));
    this.quantumPointCount = qCount;

    this.quantumPtMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.sharedUniforms,
      vertexShader: `
        attribute float aR;
        attribute float aAO;
        attribute float aDens;
        uniform float uT, uS, uCamD, uWaveStrength;
        uniform vec3 uWavePosL, uWavePosR;
        varying float vRim;
        varying float vWave;
        varying float vTwinkle;
        varying float vR;
        varying float vY;
        varying float vDensAtten;
        ${BREATH_FN_GLSL}
        void main() {
          vec3 p = applyBreath(position, normal, uT);
          vDensAtten = aDens;

          float dL = length(p - uWavePosL);
          float dR = length(p - uWavePosR);
          float dMin = min(dL, dR);
          float waveEnv = smoothstep(1.95, 0.08, dMin) * uWaveStrength;
          float ripple = sin(dMin * 7.8 - uT * 11.5) * exp(-dMin * 1.15) * waveEnv;
          p += normal * (ripple * 0.14 + waveEnv * 0.045);

          vec4 w = modelMatrix * vec4(p, 1.0);
          vec3 nW = normalize(mat3(modelMatrix) * normal);
          vec3 V = normalize(cameraPosition - w.xyz);
          float nv = clamp(abs(dot(nW, V)), 0.0, 1.0);
          float rim = pow(max(1.0 - nv, 0.0), 1.40);

          float tw = 0.58 + 0.42 * sin(uT * (1.2 + aR * 2.4) + aR * 62.83);
          vRim = rim;
          vWave = waveEnv;
          vTwinkle = tw;
          vR = aR;
          vY = clamp(position.y / 16.3, 0.0, 1.0);

          vec4 mv = viewMatrix * w;
          gl_Position = projectionMatrix * mv;

          float distScale = clamp(42.0 / max(12.0, -mv.z), 0.76, 1.55);
          float sz = (1.85 + rim * 1.20 + waveEnv * 1.95 + step(0.84, aR) * 0.95) * distScale * uS * mix(0.82, 1.06, aDens);
          gl_PointSize = clamp(sz, 1.7, 6.8);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform vec3 uRimA, uRimB, uActiveMain, uActiveHot;
        varying float vRim;
        varying float vWave;
        varying float vTwinkle;
        varying float vR;
        varying float vY;
        varying float vDensAtten;

        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;

          // Crisp sparkling galactic star-diamond nucleus (well-separated stars, zero white smear!)
          float core = exp(-d * d * 18.5);
          float halo = exp(-d * d * 6.2) * 0.32;
          float sparkle = (exp(-abs(uv.x) * 20.0 - abs(uv.y) * 5.5) + exp(-abs(uv.y) * 20.0 - abs(uv.x) * 5.5)) * 0.24 * step(0.84, vR);

          vec3 baseCol = mix(uRimA, uRimB, clamp(vY * 0.52 + vR * 0.48, 0.0, 1.0));
          // Resonating stardust ignites in rich molten amber-gold (never washed-out white!)
          vec3 waveCol = mix(vec3(1.00, 0.48, 0.02), uActiveMain, clamp(vWave * 0.55, 0.0, 1.0));
          vec3 col = mix(baseCol, waveCol, clamp(vWave * 0.96, 0.0, 1.0));

          float alpha = ((0.28 + vRim * 0.34) * (0.76 + 0.24 * vTwinkle) * vDensAtten) + vWave * 0.36;
          gl_FragColor = vec4(col * (core + halo + sparkle) * alpha, 1.0);
        }
      `,
    });
    this.quantumPointBody = new THREE.Points(pg, this.quantumPtMat);
    this.quantumPointBody.renderOrder = 3;
    this.body.add(this.quantumPointBody);

    // Gossamer constellation micro-filament wireframe (filtered to skip dense micro-triangles in eyeballs/lips/toes -> ZERO owl-eye rings!)
    const filteredWirePts = [];
    const edgeSeen = new Set();
    const pushCleanEdge = (a, b) => {
      const lo = a < b ? a : b;
      const hi = a < b ? b : a;
      const ek = lo * 20000 + hi;
      if (edgeSeen.has(ek)) return;
      edgeSeen.add(ek);
      const ax = bp[a * 3], ay = bp[a * 3 + 1], az = bp[a * 3 + 2];
      const bx = bp[b * 3], by = bp[b * 3 + 1], bz = bp[b * 3 + 2];
      const my = (ay + by) * 0.5;
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      const len = Math.hypot(bx - ax, by - ay, bz - az);
      // Skip micro-triangles in eyeballs, eyelids, mouth, nostrils & dense toes!
      if (my > 13.85 && len < 0.115) return;
      if (my > 14.1 && my < 15.65 && Math.abs(mx) < 0.65 && mz > 0.55) return;
      if (my < 1.25 && len < 0.095) return;
      if (len < 0.055) return;
      filteredWirePts.push(ax, ay, az, bx, by, bz);
    };
    for (let t = 0; t < bi.length; t += 3) {
      const a = bi[t], b = bi[t + 1], c = bi[t + 2];
      pushCleanEdge(a, b);
      pushCleanEdge(b, c);
      pushCleanEdge(c, a);
    }
    const cleanWireGeo = new THREE.BufferGeometry();
    cleanWireGeo.setAttribute("position", new THREE.Float32BufferAttribute(filteredWirePts, 3));

    this.wireMat = new THREE.LineBasicMaterial({
      color: 0x6288f0,
      transparent: true,
      opacity: 0.024,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.wireMesh = new THREE.LineSegments(cleanWireGeo, this.wireMat);
    this.wireMesh.renderOrder = 2.5;
    this.body.add(this.wireMesh);
  }

  // ===========================================================================
  // WORLD 1 3D SPACE: 3D Tilted Holographic Gimbal Astrolabe + Perspective Radar Grid
  // ===========================================================================
  _buildCyberSpace() {
    this.cyberSpaceGroup = new THREE.Group();
    this.root.add(this.cyberSpaceGroup);

    // 1) 3D Tilted Gimbal Astrolabe centered around torso/waist (front passes over body, rear occludes behind!)
    this.cyberGimbalGroup = new THREE.Group();
    this.cyberGimbalGroup.position.set(0, 0.55, 0);
    this.cyberSpaceGroup.add(this.cyberGimbalGroup);

    // Primary Equatorial Shichen Orbit Ring (rotX=18°, rotZ=-7°)
    this.cyberEqGroup = new THREE.Group();
    this.cyberEqGroup.rotation.set(18 * D2R, 0, -7 * D2R);
    this.cyberGimbalGroup.add(this.cyberEqGroup);

    const eqRadius = 6.75;
    const eqTrackMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uT: this.sharedUniforms.uT,
        uFloorA: this.sharedUniforms.uFloorA,
        uFloorB: this.sharedUniforms.uFloorB,
        uTimeAngle: this.sharedUniforms.uTimeAngle,
        uActiveBranchIdx: this.sharedUniforms.uActiveBranchIdx,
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
        uniform float uT, uTimeAngle, uActiveBranchIdx;
        uniform vec3 uFloorA, uFloorB;
        varying vec2 vP;
        void main() {
          float r = length(vP);
          // Angle 0 at +Z (front), clockwise around ring
          float a = atan(vP.x, vP.y);
          float aNorm = mod(a + 6.2831853, 6.2831853);

          // Dual energy rail rings + precision tick graduations
          float railInner = exp(-pow((r - 6.46) * 26.0, 2.0));
          float railOuter = exp(-pow((r - 7.02) * 28.0, 2.0));
          float midGlow = exp(-pow((r - 6.74) * 5.2, 2.0)) * 0.16;

          float tick72 = step(0.84, fract(aNorm * 72.0 / 6.2831853))
                       * smoothstep(6.48, 6.54, r) * smoothstep(6.70, 6.64, r) * 0.42;
          float tick12 = step(0.92, fract(aNorm * 12.0 / 6.2831853 + 0.04))
                       * smoothstep(6.42, 6.50, r) * smoothstep(7.08, 6.96, r) * 0.65;

          // Active shichen 30° arc illumination
          float actAngle = mod(uActiveBranchIdx * 0.52359877, 6.2831853);
          float dAct = abs(mod(aNorm - actAngle + 3.14159265, 6.2831853) - 3.14159265);
          float actArc = exp(-pow(dAct / 0.24, 2.0)) * exp(-pow((r - 6.74) * 5.5, 2.0));

          // Fast high-energy sweeping telemetry pulse cursor
          float sweepAngle = mod(uT * 0.85, 6.2831853);
          float dSweep = mod(sweepAngle - aNorm + 6.2831853, 6.2831853);
          float sweep = exp(-dSweep * 5.2) * step(dSweep, 1.4) * (railInner + railOuter * 0.8 + midGlow * 2.0);

          // Real-time Beijing time cursor glow
          float dTime = abs(mod(aNorm - uTimeAngle + 3.14159265, 6.2831853) - 3.14159265);
          float timePulse = exp(-pow(dTime / 0.07, 2.0)) * exp(-pow((r - 6.74) * 4.5, 2.0));

          vec3 col = uFloorA * (railInner * 0.55 + railOuter * 0.42 + midGlow + tick72 + sweep * 0.65)
                   + uFloorB * (tick12 * 0.45 + actArc * 0.72 + timePulse * 0.92);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const eqRingMesh = new THREE.Mesh(new THREE.RingGeometry(6.32, 7.18, 128), eqTrackMat);
    eqRingMesh.rotation.x = Math.PI / 2;
    eqRingMesh.renderOrder = 3.2;
    this.cyberEqGroup.add(eqRingMesh);

    // 12 3D Holographic Earthly Branch Beacons positioned evenly on the equatorial 3D orbit
    const beaconGeo = new THREE.OctahedronGeometry(0.16, 0);
    this.cyberBeaconMeshes = [];
    for (let i = 0; i < 12; i++) {
      const a = i * 30 * D2R;
      const mat = new THREE.MeshBasicMaterial({
        color: 0x00e8ff,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(beaconGeo, mat);
      // Place evenly on X-Z equatorial ring; i=0 (子) at front-top-ish (+sin, +cos)
      mesh.position.set(Math.sin(a) * eqRadius, 0, Math.cos(a) * eqRadius);
      mesh.renderOrder = 4.2;
      this.cyberEqGroup.add(mesh);
      this.cyberBeaconMeshes.push(mesh);
    }

    // Counter-Rotating Oblique Telemetry Gyro Ring (rotX=-48°, rotZ=26°)
    this.cyberGyroGroup = new THREE.Group();
    this.cyberGyroGroup.rotation.set(-48 * D2R, 0, 26 * D2R);
    this.cyberGimbalGroup.add(this.cyberGyroGroup);

    const gyroMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uT: this.sharedUniforms.uT,
        uFloorA: this.sharedUniforms.uFloorA,
        uFloorB: this.sharedUniforms.uFloorB,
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
        uniform vec3 uFloorA, uFloorB;
        varying vec2 vP;
        void main() {
          float r = length(vP);
          float a = atan(vP.y, vP.x);
          float dash = step(0.32, fract(a * 48.0 / 6.2831853));
          float fineLine = exp(-pow((r - 7.36) * 34.0, 2.0)) * dash;
          float outerTick = exp(-pow((r - 7.52) * 28.0, 2.0)) * step(0.86, fract(a * 24.0 / 6.2831853));
          float accentArc = exp(-pow((r - 7.36) * 18.0, 2.0)) * smoothstep(0.55, 0.98, sin(a * 2.0 + uT * 0.5));
          vec3 col = uFloorA * (fineLine * 0.42 + outerTick * 0.36) + uFloorB * accentArc * 0.38;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.cyberGyroRing = new THREE.Mesh(new THREE.RingGeometry(7.24, 7.62, 128), gyroMat);
    this.cyberGyroRing.rotation.x = Math.PI / 2;
    this.cyberGyroRing.renderOrder = 3.0;
    this.cyberGyroGroup.add(this.cyberGyroRing);

    // Subtle Polar Outer Calibration Ring (rotX=72°, rotZ=-18°)
    this.cyberPolarGroup = new THREE.Group();
    this.cyberPolarGroup.rotation.set(72 * D2R, 0, -18 * D2R);
    this.cyberGimbalGroup.add(this.cyberPolarGroup);
    const polarMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uFloorA: this.sharedUniforms.uFloorA },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        precision highp float;
        uniform vec3 uFloorA;
        varying vec2 vP;
        void main() {
          float r = length(vP);
          float a = atan(vP.y, vP.x);
          float seg = step(0.58, fract(a * 16.0 / 6.2831853));
          float ring = exp(-pow((r - 8.10) * 38.0, 2.0)) * seg;
          gl_FragColor = vec4(uFloorA * ring * 0.24, 1.0);
        }
      `,
    });
    this.cyberPolarRing = new THREE.Mesh(new THREE.RingGeometry(8.02, 8.18, 96), polarMat);
    this.cyberPolarRing.rotation.x = Math.PI / 2;
    this.cyberPolarRing.renderOrder = 2.9;
    this.cyberPolarGroup.add(this.cyberPolarRing);

    // 2) Holographic Perspective Radar Floor + Infinite Perspective Coordinate Grid
    const gridMat = new THREE.ShaderMaterial({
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
        void main() {
          vP = position.xy;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform float uT;
        uniform vec3 uFloorA, uFloorB;
        varying vec2 vP;
        void main() {
          float r = length(vP);
          float a = atan(vP.y, vP.x);

          // Perspective coordinate grid fading gently into horizon void
          vec2 g = abs(fract(vP * 0.45 - 0.5) - 0.5) / max(fwidth(vP * 0.45), vec2(0.015));
          float line = 1.0 - min(min(g.x, g.y), 1.0);
          float gridFade = smoothstep(20.0, 3.2, r) * smoothstep(1.2, 4.2, r);

          // Central biometric radar rings under feet
          float rOuter = exp(-pow((r - 4.55) * 14.0, 2.0)) * 0.28;
          float rMid   = exp(-pow((r - 3.30) * 12.0, 2.0)) * 0.34;
          float rInner = exp(-pow((r - 2.10) * 16.0, 2.0)) * 0.22;
          float tick24 = step(0.86, fract(a * 24.0 / 6.2831853 + uT * 0.015))
                       * exp(-pow((r - 3.92) * 9.0, 2.0)) * 0.30;
          float sweepAngle = mod(-uT * 0.55, 6.2831853);
          float dSw = mod(atan(vP.y, vP.x) - sweepAngle + 6.2831853, 6.2831853);
          float radarSweep = exp(-dSw * 4.0) * smoothstep(4.6, 1.6, r) * 0.14;
          float centerGlow = exp(-r * r * 0.22) * 0.12;

          vec3 col = uFloorA * (line * gridFade * 0.17 + rInner + rOuter + tick24 + radarSweep + centerGlow)
                   + uFloorB * (rMid * 0.85);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const cyberGrid = new THREE.Mesh(new THREE.PlaneGeometry(42, 42), gridMat);
    cyberGrid.rotation.x = -Math.PI / 2;
    cyberGrid.position.y = this.feetY;
    cyberGrid.renderOrder = 0.6;
    this.cyberSpaceGroup.add(cyberGrid);
  }

  // ===========================================================================
  // WORLD 2 3D SPACE: Monumental 2-Tier Obsidian-Bronze Engraved Bagua Sundial Plinth
  // ===========================================================================
  _buildBronzeSpace() {
    this.bronzeSpaceGroup = new THREE.Group();
    this.root.add(this.bronzeSpaceGroup);

    // Grounded museum contact shadow beneath pedestal
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(5.6, 64),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          precision highp float;
          varying vec2 vP;
          void main() {
            float r = length(vP) / 5.6;
            gl_FragColor = vec4(0.0, 0.0, 0.0, exp(-r * r * 3.8) * 0.82);
          }
        `,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = this.feetY - 0.62;
    shadow.renderOrder = 0.4;
    this.bronzeSpaceGroup.add(shadow);

    // Monumental 2-tier dark patinated bronze cylinder plinths (strictly below feetY & depthTest: true!)
    const plinthSideMat = new THREE.ShaderMaterial({
      transparent: false,
      depthTest: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
      uniforms: {
        uCoreA: this.sharedUniforms.uCoreA,
        uCoreB: this.sharedUniforms.uCoreB,
        uFloorB: this.sharedUniforms.uFloorB,
      },
      vertexShader: `
        varying vec3 vN;
        varying vec3 vW;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vN = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform vec3 uCoreA, uCoreB, uFloorB;
        varying vec3 vN;
        varying vec3 vW;
        void main() {
          vec3 N = normalize(vN);
          vec3 V = normalize(cameraPosition - vW);
          vec3 L = normalize(vec3(-0.45, 0.78, 0.55));
          float diff = clamp((dot(N, L) + 0.35) / 1.35, 0.0, 1.0);
          float spec = pow(max(dot(reflect(-L, N), V), 0.0), 28.0);
          vec3 base = mix(uCoreA * 0.55, uCoreB * 0.92, diff);
          vec3 col = base + uFloorB * spec * 0.28;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const tierLower = new THREE.Mesh(new THREE.CylinderGeometry(4.30, 4.58, 0.36, 96), plinthSideMat);
    tierLower.position.y = this.feetY - 0.48;
    tierLower.renderOrder = 1.0;

    const tierUpper = new THREE.Mesh(new THREE.CylinderGeometry(3.48, 3.66, 0.26, 96), plinthSideMat);
    tierUpper.position.y = this.feetY - 0.17;
    tierUpper.renderOrder = 1.1;

    // Gilded bronze trim rings around both plinth tiers (strictly below feet soles)
    const trimMat = new THREE.MeshBasicMaterial({ color: 0xb88b3e, depthTest: true, depthWrite: true });
    const trim1 = new THREE.Mesh(new THREE.TorusGeometry(3.49, 0.028, 12, 96), trimMat);
    trim1.rotation.x = Math.PI / 2;
    trim1.position.y = this.feetY - 0.044;
    const trim2 = new THREE.Mesh(new THREE.TorusGeometry(4.32, 0.026, 12, 96), trimMat);
    trim2.rotation.x = Math.PI / 2;
    trim2.position.y = this.feetY - 0.30;

    // Engraved Bagua / 24-Mountain / 12-Shichen Obsidian-Gold Sundial Top Plate
    // Strictly below feet soles + depthTest: true + polygonOffset so solid bronze feet 100% occlude engraved lines!
    const sundialMat = new THREE.ShaderMaterial({
      transparent: false,
      depthTest: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
      uniforms: {
        uT: this.sharedUniforms.uT,
        uFloorA: this.sharedUniforms.uFloorA,
        uFloorB: this.sharedUniforms.uFloorB,
        uActiveBranchIdx: this.sharedUniforms.uActiveBranchIdx,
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
        uniform float uT, uActiveBranchIdx;
        uniform vec3 uFloorA, uFloorB;
        varying vec2 vP;
        void main() {
          float r = length(vP);
          float a = mod(atan(vP.x, vP.y) + 6.2831853, 6.2831853);

          vec3 col = mix(vec3(0.055, 0.043, 0.028), vec3(0.024, 0.018, 0.012), smoothstep(0.2, 3.45, r));

          float c1 = exp(-pow((r - 3.32) * 32.0, 2.0));
          float c2 = exp(-pow((r - 2.68) * 34.0, 2.0));
          float c3 = exp(-pow((r - 1.98) * 32.0, 2.0));
          float c4 = exp(-pow((r - 1.24) * 30.0, 2.0));

          float div12 = step(0.962, fract(a * 12.0 / 6.2831853 + 0.5)) * smoothstep(1.24, 1.32, r) * smoothstep(3.34, 3.26, r);
          float div24 = step(0.955, fract(a * 24.0 / 6.2831853)) * smoothstep(2.68, 2.74, r) * smoothstep(3.30, 3.22, r);

          float octIdx = floor(a * 8.0 / 6.2831853);
          float octF = fract(a * 8.0 / 6.2831853);
          float barSpan = smoothstep(0.18, 0.22, octF) * smoothstep(0.82, 0.78, octF);
          float barBreak = 1.0 - smoothstep(0.44, 0.47, octF) * smoothstep(0.56, 0.53, octF) * step(0.5, mod(octIdx, 2.0));
          float triBars = (
              exp(-pow((r - 1.48) * 28.0, 2.0)) +
              exp(-pow((r - 1.64) * 28.0, 2.0)) * barBreak +
              exp(-pow((r - 1.80) * 28.0, 2.0))
          ) * barSpan;

          float actAngle = mod(uActiveBranchIdx * 0.52359877, 6.2831853);
          float dAct = abs(mod(a - actAngle + 3.14159265, 6.2831853) - 3.14159265);
          float actSector = smoothstep(0.28, 0.22, dAct) * smoothstep(1.98, 2.06, r) * smoothstep(3.32, 3.24, r);
          float pulse = 0.80 + 0.20 * sin(uT * 2.2);

          float footShad = 1.0 - exp(-r * r * 0.95) * 0.55;

          col += uFloorA * ((c1 + c2 + c3 + c4) * 0.42 + div12 * 0.44 + div24 * 0.34 + triBars * 0.48);
          col += uFloorB * actSector * (0.28 + 0.14 * pulse);
          col *= footShad;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sundialTop = new THREE.Mesh(new THREE.CircleGeometry(3.47, 96), sundialMat);
    sundialTop.rotation.x = -Math.PI / 2;
    sundialTop.position.y = this.feetY - 0.036;
    sundialTop.renderOrder = 1.2;

    this.bronzeSpaceGroup.add(tierLower, tierUpper, trim1, trim2, sundialTop);
  }

  // ===========================================================================
  // WORLD 3 3D SPACE: Cosmic Aurora Stardust Ripple Floor + Ambient Starfield Motes
  // ===========================================================================
  _buildQuantumSpace() {
    this.quantumSpaceGroup = new THREE.Group();
    this.root.add(this.quantumSpaceGroup);

    const floorMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uT: this.sharedUniforms.uT,
        uFloorA: this.sharedUniforms.uFloorA,
        uFloorB: this.sharedUniforms.uFloorB,
      },
      vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        precision highp float;
        uniform float uT;
        uniform vec3 uFloorA, uFloorB;
        varying vec2 vP;
        void main() {
          float r = length(vP);
          float ripple = sin(r * 2.6 - uT * 1.4) * 0.5 + 0.5;
          float aura = exp(-r * r * 0.26) * 0.18;
          float ring1 = exp(-pow((r - 2.6) * 8.0, 2.0)) * (0.14 + 0.08 * ripple);
          float ring2 = exp(-pow((r - 4.1) * 10.0, 2.0)) * 0.10;
          float fade = smoothstep(5.4, 4.2, r);
          vec3 col = mix(uFloorA, uFloorB, ripple * 0.65) * (aura + ring1 + ring2) * fade;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const qFloor = new THREE.Mesh(new THREE.CircleGeometry(5.4, 96), floorMat);
    qFloor.rotation.x = -Math.PI / 2;
    qFloor.position.y = this.feetY;
    qFloor.renderOrder = 0.6;
    this.quantumSpaceGroup.add(qFloor);

    // Ambient floating cosmic dust motes orbiting gently around the particle body
    const moteCount = 260;
    const mPos = new Float32Array(moteCount * 3);
    const mSeed = new Float32Array(moteCount);
    for (let i = 0; i < moteCount; i++) {
      const a = this.rand() * TAU;
      const rad = 3.2 + this.rand() * 5.6;
      const y = (this.rand() - 0.5) * 16.5;
      mPos[i * 3] = Math.cos(a) * rad;
      mPos[i * 3 + 1] = y;
      mPos[i * 3 + 2] = Math.sin(a) * rad;
      mSeed[i] = this.rand();
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute("position", new THREE.BufferAttribute(mPos, 3));
    mg.setAttribute("aSeed", new THREE.BufferAttribute(mSeed, 1));
    const moteMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uT: this.sharedUniforms.uT,
        uS: this.sharedUniforms.uS,
        uRimA: this.sharedUniforms.uRimA,
        uRimB: this.sharedUniforms.uRimB,
      },
      vertexShader: `
        attribute float aSeed;
        uniform float uT, uS;
        varying float vA;
        varying float vSeed;
        void main() {
          float ang = uT * (0.04 + aSeed * 0.05) * (aSeed > 0.5 ? 1.0 : -1.0);
          float c = cos(ang), s = sin(ang);
          vec3 p = vec3(position.x * c - position.z * s, position.y + sin(uT * 0.6 + aSeed * 25.0) * 0.25, position.x * s + position.z * c);
          vA = 0.28 + 0.52 * pow(0.5 + 0.5 * sin(uT * (1.2 + aSeed * 2.0) + aSeed * 40.0), 2.0);
          vSeed = aSeed;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (1.6 + aSeed * 1.8) * uS;
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform vec3 uRimA, uRimB;
        varying float vA;
        varying float vSeed;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          vec3 col = mix(uRimA, uRimB, vSeed);
          gl_FragColor = vec4(col * exp(-d * d * 18.0) * vA * 0.72, 1.0);
        }
      `,
    });
    this.quantumMotes = new THREE.Points(mg, moteMat);
    this.quantumMotes.renderOrder = 1.5;
    this.quantumSpaceGroup.add(this.quantumMotes);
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
      attribute vec3 aBodyNormal;
      uniform float uT;
      uniform float uCycle;
      uniform float uS;
      varying float vHitAge;
      varying float vFlash;
      varying float vRipple;
      varying float vRole;
      varying float vDens;
      ${BREATH_FN_GLSL}
      void main() {
        vec3 p = applyBreath(position, aBodyNormal, uT);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;

        float hitTime = ${BEATS.ORIGIN_END.toFixed(3)} + aHitU * ${(BEATS.FLOW_END - BEATS.ORIGIN_END).toFixed(3)};
        float age = uCycle - hitTime;

        float triggered = step(0.0, age) * step(age, 0.55);
        float flash = triggered * exp(-max(age, 0.0) * 14.0);
        float afterglow = triggered * exp(-max(age, 0.0) * 4.2) * 0.45;

        float startGlow = step(0.5, aRole) * step(aRole, 1.5)
          * smoothstep(0.06, 0.14, uCycle) * exp(-max(uCycle - 0.14, 0.0) * 7.0) * 0.85;

        float endRes = step(2.5, aRole)
          * smoothstep(0.75, 0.80, uCycle) * (1.0 - smoothstep(0.92, 1.0, uCycle))
          * (0.72 + 0.28 * sin(uT * 9.0));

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

        float core = exp(-d * d * 46.0);
        float halo = exp(-d * d * 11.5) * 0.42;
        float crossStar = exp(-abs(uv.x) * 28.0) * exp(-abs(uv.y) * 9.0)
                        + exp(-abs(uv.y) * 28.0) * exp(-abs(uv.x) * 9.0);
        float starMask = smoothstep(0.25, 0.95, vFlash + step(1.5, vRole) * 0.45);

        float ringR = mix(0.10, 0.45, vHitAge);
        float ring = exp(-pow((d - ringR) * 26.0, 2.0)) * vRipple;

        vec3 col = mix(uAcuCol, uActiveHot, clamp(vFlash * 0.75, 0.0, 1.0));
        float energy = (0.20 + vFlash * 0.82) * (core + halo)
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
      fragmentShader: acuFS(0.46),
    });

    // 2) Core Subcutaneous / Inlaid Meridian Shader (1.42x prominent active core + razor-bright centerline + lush HDR glow)
    const coreVS = `
      attribute float aGlobalU;
      attribute float aArcLen;
      attribute vec3 aTangent;
      attribute vec3 aBodyNormal;
      attribute float aBaseR;
      attribute float aRegionAtten;

      uniform float uT;
      uniform float uCycle;
      uniform float uActive;
      uniform float uBgRadiusScale;

      varying float vGlobalU;
      varying float vArcLen;
      varying float vRegAtten;
      varying float vLocalY;
      varying vec3 vN;
      varying vec3 vV;
      ${BREATH_FN_GLSL}

      void main() {
        vGlobalU = aGlobalU;
        vArcLen = aArcLen;
        vRegAtten = aRegionAtten;

        float cometU = clamp((uCycle - ${BEATS.ORIGIN_END.toFixed(3)}) / ${(BEATS.FLOW_END - BEATS.ORIGIN_END).toFixed(3)}, 0.0, 1.0);
        float inFlow = smoothstep(0.11, 0.15, uCycle) * (1.0 - smoothstep(0.79, 0.85, uCycle));
        float distBehind = cometU - aGlobalU;
        float cometHead = inFlow * exp(-pow(distBehind / 0.036, 2.0));

        // Active meridian swells to 1.42x anatomical radius (up to ~2.0x at comet head) for instant visual authority!
        float radiusDelta = mix(
          -aBaseR * (1.0 - uBgRadiusScale),
          aBaseR * (0.42 + cometHead * 0.65),
          uActive
        );
        vec3 baseP = applyBreath(position, aBodyNormal, uT);
        vec3 displaced = baseP + normal * radiusDelta;
        vLocalY = displaced.y;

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
          uScanY: this.sharedUniforms.uScanY,
          uBgOpacity: this.sharedUniforms.uBgOpacity,
          uBgRadiusScale: this.sharedUniforms.uBgRadiusScale,
          uBronzeEngrave: this.sharedUniforms.uBronzeEngrave,
          uBaseCol: { value: new THREE.Color(baseColorHex).multiplyScalar(0.86) },
          uActiveMain: this.sharedUniforms.uActiveMain,
          uActiveHot: this.sharedUniforms.uActiveHot,
          uScanCol: this.sharedUniforms.uScanCol,
          uActive: { value: 0.0 },
          uFar: { value: isFar ? 1.0 : 0.0 },
        },
        vertexShader: coreVS,
        fragmentShader: `
          precision highp float;
          uniform float uT, uCycle, uCamD, uScanY, uBgOpacity, uBronzeEngrave, uActive, uFar;
          uniform vec3 uBaseCol, uActiveMain, uActiveHot, uScanCol;
          varying float vGlobalU;
          varying float vArcLen;
          varying float vRegAtten;
          varying float vLocalY;
          varying vec3 vN;
          varying vec3 vV;

          void main() {
            vec3 N = length(vN) > 1e-5 ? normalize(vN) : vec3(0.0, 0.0, 1.0);
            float f = clamp(abs(dot(N, vV)), 0.0, 1.0);
            float dLight = clamp(dot(N, normalize(vec3(-0.35, 0.62, 0.70))) * 0.5 + 0.5, 0.0, 1.0);

            // Inactive Hairline / Bronze Engraved Antique-Gold Groove
            float farDim = uFar > 0.5 ? 0.24 : 1.0;
            vec3 inactiveTint = mix(uBaseCol, vec3(0.68, 0.50, 0.20), uBronzeEngrave);
            float bgBoost = mix(1.0, 2.2, uBronzeEngrave);
            vec3 dimCol = inactiveTint * uBgOpacity * bgBoost * farDim * (0.48 + 0.72 * dLight * dLight) * (0.55 + 0.45 * f) * vRegAtten;

            // Distance-adaptive directional micro-chevrons (› › ›)
            float radialEdge = sqrt(max(0.0, 1.0 - f * f));
            float macroMix = smoothstep(32.0, 14.0, uCamD);

            float phFine = fract((vArcLen - uT * 0.90 + radialEdge * 0.13) / 0.20);
            float chevFine = pow(max(smoothstep(0.16, 0.86, phFine), 1e-4), 2.6) * (1.0 - smoothstep(0.86, 0.97, phFine));

            float phPano = fract((vArcLen - uT * 0.90 + radialEdge * 0.32) / 0.60);
            float chevPano = pow(max(smoothstep(0.28, 0.84, phPano), 1e-4), 2.4) * (1.0 - smoothstep(0.84, 0.95, phPano));

            float chevron = mix(chevPano, chevFine, macroMix);

            // Primary Qi Surge Comet ("锋矢游龙")
            float cometU = clamp((uCycle - ${BEATS.ORIGIN_END.toFixed(3)}) / ${(BEATS.FLOW_END - BEATS.ORIGIN_END).toFixed(3)}, 0.0, 1.0);
            float flowWindow = smoothstep(0.11, 0.145, uCycle) * (1.0 - smoothstep(0.79, 0.87, uCycle));
            float distBehind = cometU - vGlobalU;

            float tipMask = smoothstep(-0.022, 0.004, distBehind);
            float tailDecay = exp(-max(distBehind, 0.0) * 10.2) * smoothstep(0.28, 0.0, distBehind);
            float comet = flowWindow * tipMask * tailDecay;
            float cometTip = flowWindow * exp(-pow((distBehind - 0.006) / 0.018, 2.0));

            // Cyber laser-sweep meridian excitation (only when not bronze)
            float scanBoost = (1.0 - uBronzeEngrave) * exp(-pow((vLocalY - uScanY) * 3.8, 2.0)) * 0.24;

            // High-prominence full-length constant baseline + razor-bright centerline filament pow(f, 2.2)
            float cylCore = 0.50 + 0.50 * f;
            float centerFilament = pow(max(f, 1e-4), 2.2);
            float baseMod = mix(0.78 + 0.22 * chevPano, 1.0, macroMix);
            // In Bronze world ("朱砂衬底、金丝走脉"): outer core edges glow deep cinnabar red while centerline & chevrons blaze 24K gold!
            vec3 bronzeRimTone = mix(vec3(0.98, 0.12, 0.06), uActiveMain, smoothstep(0.28, 0.76, f));
            vec3 activeBaseTone = mix(uActiveMain, bronzeRimTone, uBronzeEngrave);
            vec3 baseStream = activeBaseTone * (0.62 + 0.24 * dLight) * cylCore * baseMod;
            vec3 filamentLight = mix(uActiveMain, uActiveHot, 0.64) * centerFilament * (0.48 + 0.30 * chevron);
            vec3 chevLight = mix(uActiveMain, uActiveHot, mix(0.84, 0.74, macroMix)) * chevron * (mix(0.70, 0.54, macroMix) + comet * 0.54);
            vec3 cometLight = mix(uActiveMain, uActiveHot, 0.44 + 0.48 * cometTip) * (comet * 0.64 + cometTip * 0.54);
            vec3 scanLight = uScanCol * scanBoost;

            // Calibrated HDR ceiling (1.48) hits bloom sweet-spot while vRegAtten protects facial/sacral detail
            vec3 actCol = clamp((baseStream + filamentLight + chevLight + cometLight + scanLight) * vRegAtten, vec3(0.0), vec3(1.48));
            if (uFar > 0.5) actCol *= 0.52;

            gl_FragColor = vec4(mix(dimCol, actCol, uActive), 1.0);
          }
        `,
      });
      if (isFar) mat.depthFunc = THREE.GreaterDepth;
      return mat;
    };

    // 3) Directional Silk Glow Ribbon Envelope (switches to NormalBlending Cinnabar Vermilion Lacquer Bed in Bronze world!)
    const makeGlowMat = (isFar) => {
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uT: this.sharedUniforms.uT,
          uCycle: this.sharedUniforms.uCycle,
          uCamD: this.sharedUniforms.uCamD,
          uBronzeEngrave: this.sharedUniforms.uBronzeEngrave,
          uQuantumGlow: this.sharedUniforms.uQuantumGlow,
          uActiveGlow: this.sharedUniforms.uActiveGlow,
          uActiveHot: this.sharedUniforms.uActiveHot,
          uFar: { value: isFar ? 1.0 : 0.0 },
        },
        vertexShader: `
          attribute float aGlobalU;
          attribute float aArcLen;
          attribute vec3 aBodyNormal;
          attribute float aBaseR;
          attribute float aRegionAtten;
          uniform float uT, uCycle;
          varying float vGlobalU;
          varying float vArcLen;
          varying float vRegAtten;
          varying vec3 vN;
          varying vec3 vV;
          ${BREATH_FN_GLSL}

          void main() {
            vGlobalU = aGlobalU;
            vArcLen = aArcLen;
            vRegAtten = aRegionAtten;

            float cometU = clamp((uCycle - ${BEATS.ORIGIN_END.toFixed(3)}) / ${(BEATS.FLOW_END - BEATS.ORIGIN_END).toFixed(3)}, 0.0, 1.0);
            float flowWindow = smoothstep(0.11, 0.15, uCycle) * (1.0 - smoothstep(0.79, 0.86, uCycle));
            float distBehind = cometU - aGlobalU;
            float swell = flowWindow * exp(-pow(distBehind / 0.045, 2.0)) * aBaseR * 0.52 * aRegionAtten;

            vec3 p = applyBreath(position, aBodyNormal, uT) + normal * swell;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vec3 n = normalMatrix * normal;
            vN = length(n) > 1e-5 ? n / length(n) : vec3(0.0, 0.0, 1.0);
            vV = length(mv.xyz) > 1e-5 ? normalize(-mv.xyz) : vec3(0.0, 0.0, 1.0);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          precision highp float;
          uniform float uT, uCycle, uCamD, uBronzeEngrave, uQuantumGlow, uFar;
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

            if (uBronzeEngrave > 0.5) {
              // NormalBlending Pure Cinnabar Vermilion Lacquer Sheath (#F5221D) -> masks bronze green underneath!
              // 24K molten gold core renders cleanly on top (renderOrder 6.2 > 5.8) for unmistakable red-gold contrast!
              float lacquerEdge = pow(max(f, 1e-4), 0.95);
              vec3 cinnabar = mix(uActiveGlow, vec3(1.00, 0.26, 0.08), clamp(comet * 0.65 + chevron * 0.30, 0.0, 1.0));
              cinnabar = mix(cinnabar, uActiveHot, clamp(cometTip * 0.42, 0.0, 1.0));
              float lacAlpha = clamp((0.68 + chevron * 0.18 + comet * 0.20) * lacquerEdge * vRegAtten, 0.0, 0.94);
              gl_FragColor = vec4(cinnabar, lacAlpha);
              return;
            }
            if (uQuantumGlow > 0.5) {
              // NormalBlending molten ember-orange -> amber-gold aura sheath masks ice-cyan underneath so gold meridian NEVER washes to white!
              float auraEdge = pow(max(f, 1e-4), 1.08);
              vec3 ember = mix(uActiveGlow, vec3(1.00, 0.56, 0.05), clamp(f * 0.62 + comet * 0.45 + chevron * 0.25, 0.0, 1.0));
              ember = mix(ember, uActiveHot, clamp(cometTip * 0.40, 0.0, 1.0));
              float qAlpha = clamp((0.72 + chevron * 0.16 + comet * 0.20) * auraEdge * vRegAtten, 0.0, 0.94);
              if (uFar > 0.5) qAlpha *= 0.45;
              gl_FragColor = vec4(ember, qAlpha);
              return;
            }

            vec3 col = mix(uActiveGlow, uActiveHot, clamp(cometTip * 0.44 + chevron * 0.24, 0.0, 1.0));
            float envAtten = vRegAtten * vRegAtten;
            // 1.6x boosted full-length saturated outer aura (amber / rose-gold) wrapping the gold core!
            float alpha = (0.22 + chevron * mix(0.42, 0.30, macroMix) + comet * 0.34 + cometTip * 0.24) * softEdge * envAtten;
            if (uFar > 0.5) alpha *= 0.48;

            gl_FragColor = vec4(clamp(col * alpha, vec3(0.0), vec3(0.96)), 1.0);
          }
        `,
      });
      if (isFar) mat.depthFunc = THREE.GreaterDepth;
      this.allGlowMaterials.push(mat);
      return mat;
    };

    // 4) Beat 1 Internal Organ Qi-Sea Core + Spinning Cyber Holographic Octahedron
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
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        precision highp float;
        uniform float uT, uCycle;
        uniform vec3 uMain, uHot, uGlow;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float beat1 = smoothstep(0.0, 0.05, uCycle) * (1.0 - smoothstep(0.11, 0.24, uCycle));
          float breath = 0.22 + 0.06 * sin(uT * 2.2) + beat1 * 0.48;
          float core = exp(-r * r * 12.5);
          float aura = exp(-r * r * 3.4) * 0.42;
          float ringR = mix(0.16, 0.84, clamp(uCycle / 0.16, 0.0, 1.0));
          float ring = exp(-pow((r - ringR) * 14.0, 2.0)) * beat1 * 0.44;
          vec3 col = mix(uGlow, uMain, core) * aura + mix(uMain, uHot, 0.45) * core * 0.52 + uHot * ring;
          gl_FragColor = vec4(clamp(col * breath * smoothstep(1.0, 0.65, r), vec3(0.0), vec3(0.95)), 1.0);
        }
      `,
    });

    this.organOctaMat = new THREE.LineBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.68,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });
    const octaEdgesGeo = new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.46, 0));

    // 5) Beat 1 Internal Duct Shader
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
          float dash = smoothstep(0.25, 0.55, fract(vArc * 3.4 - uT * 1.45))
                     * (1.0 - smoothstep(0.75, 0.95, fract(vArc * 3.4 - uT * 1.45)));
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

    // 6) Beat 4 Handoff Qi-Bridge Shader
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

    // Pass 1: Build topologies & pooled meshes for all 12 meridians
    const normalFn = (p) => this._nearestBodyNormal(p);
    const startPointsByKey = {};
    const endPointsByKey = {};

    for (const k of order) {
      const mInfo = meridians[k];
      const topo = buildMeridianTopology(k, md[k].segs);
      this.flowAudit[k] = {
        totalSegs: topo.totalSegs,
        reversedFixed: topo.reversedCount,
        dir: mInfo.dir,
      };

      const coreMaterials = [];
      const coreFrontMeshes = [];
      const coreFarMeshes = [];
      const glowFarMeshes = [];
      const activeOnlyGroup = new THREE.Group();
      activeOnlyGroup.visible = false;
      merRoot.add(activeOnlyGroup);

      const leftCurves = [];
      const rightCurves = [];
      const anchors = [];

      for (const s of topo.segs) {
        const v = cleanPts(s.pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
        const curve = new THREE.CatmullRomCurve3(v, false, "centripetal");
        const segCount = Math.max(22, Math.round(v.length * 2.1));

        // Store curve per body side for live Quantum Qi-Wave Particle Resonance sampling
        let avgX = 0;
        for (const pt of v) avgX += pt.x;
        avgX /= Math.max(1, v.length);
        const curveRec = { uStart: s.uStart, uEnd: s.uEnd, curve };
        if (avgX >= 0) leftCurves.push(curveRec);
        else rightCurves.push(curveRec);

        const coreGeo = buildVariableTubeGeometry(
          curve, segCount, 8, s.uStart, s.uEnd, s.arcOffset, 1.0, null, normalFn, 0.012, k
        );
        const matFront = makeCoreMat(mInfo.color, false);
        const matFar = makeCoreMat(mInfo.color, true);
        coreMaterials.push(matFront, matFar);

        const mFront = new THREE.Mesh(coreGeo, matFront);
        const mFar = new THREE.Mesh(coreGeo, matFar);
        mFront.renderOrder = 6.2;
        mFar.renderOrder = 5;
        coreFrontMeshes.push(mFront);
        coreFarMeshes.push(mFar);
        merRoot.add(mFar, mFront);

        const glowGeo = buildVariableTubeGeometry(
          curve, segCount, 8, s.uStart, s.uEnd, s.arcOffset, 3.25, null, normalFn, 0.012, k
        );
        const gFront = new THREE.Mesh(glowGeo, makeGlowMat(false));
        const gFar = new THREE.Mesh(glowGeo, makeGlowMat(true));
        // gFront draws right BEFORE mFront (5.8 < 6.2) so Bronze's NormalBlending cinnabar lacquer sits cleanly UNDER the 24K gold filament!
        gFront.renderOrder = 5.8;
        gFar.renderOrder = 5.2;
        glowFarMeshes.push(gFar);
        activeOnlyGroup.add(gFar, gFront);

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
        }
      }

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

      const posArr = [];
      const bNormArr = [];
      const hitUArr = [];
      const roleArr = [];
      const densArr = [];
      const featuredCode = mInfo.featuredAcupoint;

      anchors.forEach((a, idx) => {
        posArr.push(
          a.localPos.x + a.normal.x * 0.012,
          a.localPos.y + a.normal.y * 0.012,
          a.localPos.z + a.normal.z * 0.012
        );
        bNormArr.push(a.normal.x, a.normal.y, a.normal.z);
        hitUArr.push(a.hitU);

        let role = 0.0;
        if (a.code === meta.startCode) role = 1.0;
        else if (a.code === featuredCode) role = 2.0;
        else if (a.code === meta.endCode) role = 3.0;
        roleArr.push(role);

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
          closeCount >= 6 ? 0.16 :
          closeCount >= 4 ? 0.21 :
          closeCount === 3 ? 0.30 :
          closeCount === 2 ? 0.44 :
          closeCount === 1 ? 0.66 : 0.90;
        if (isDenseZone) dens = Math.min(dens, 0.54);
        if (k === "BL" && a.localPos.y >= 7.1 && a.localPos.y <= 9.9 && Math.abs(a.localPos.x) < 1.35) {
          dens = Math.min(dens, 0.18);
        }
        if (role > 0.5) dens = Math.max(dens, 0.92);
        densArr.push(dens);
      });

      const ag = new THREE.BufferGeometry();
      ag.setAttribute("position", new THREE.Float32BufferAttribute(posArr, 3));
      ag.setAttribute("aBodyNormal", new THREE.Float32BufferAttribute(bNormArr, 3));
      ag.setAttribute("aHitU", new THREE.Float32BufferAttribute(hitUArr, 1));
      ag.setAttribute("aRole", new THREE.Float32BufferAttribute(roleArr, 1));
      ag.setAttribute("aDens", new THREE.Float32BufferAttribute(densArr, 1));
      const acuFront = new THREE.Points(ag, this.acuMat);
      acuFront.renderOrder = 9;
      const acuFar = new THREE.Points(ag, this.acuMatX);
      acuFar.renderOrder = 5.6;
      activeOnlyGroup.add(acuFar, acuFront);

      // Beat 1 Internal Organ Group (hidden in solid Bronze mode!)
      const internalGroup = new THREE.Group();
      activeOnlyGroup.add(internalGroup);

      const organPos = new THREE.Vector3(...meta.organPos);
      const organCore = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 2.15), this.organCoreMat);
      organCore.position.copy(organPos);
      organCore.renderOrder = 7.2;
      internalGroup.add(organCore);

      const organOcta = new THREE.LineSegments(octaEdgesGeo, this.organOctaMat);
      organOcta.position.copy(organPos);
      organOcta.renderOrder = 7.5;
      internalGroup.add(organOcta);

      for (const sp of [startPair.posL, startPair.posR]) {
        if (!sp) continue;
        const mid = organPos.clone().lerp(sp, 0.52);
        mid.x *= 0.42;
        mid.z = (organPos.z + sp.z) * 0.35;
        const ductCurve = new THREE.QuadraticBezierCurve3(organPos.clone(), mid, sp.clone());
        const ductSegs = Math.max(18, Math.round(ductCurve.getLength() * 6));
        const ductGeo = buildVariableTubeGeometry(ductCurve, ductSegs, 5, 0.0, 1.0, 0.0, 1.0, 0.011);
        const ductMesh = new THREE.Mesh(ductGeo, this.organDuctMat);
        ductMesh.renderOrder = 7.4;
        internalGroup.add(ductMesh);
      }

      const landmarkSet = {
        start: anchors.filter((a) => a.code === meta.startCode),
        featured: anchors.filter((a) => a.code === featuredCode),
        end: anchors.filter((a) => a.code === meta.endCode),
      };

      this.meridianPools[k] = {
        coreMaterials,
        coreFrontMeshes,
        coreFarMeshes,
        glowFarMeshes,
        acuFar,
        internalGroup,
        activeOnlyGroup,
        organCore,
        organOcta,
        leftCurves,
        rightCurves,
        anchors,
        landmarkSet,
        meta,
      };
    }

    // 7) Beat 4 Handoff Endpoint Breathing Rings & Qi-Bridges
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
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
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
          mid.x *= 0.45;
          mid.z = Math.min(mid.z, 0.15);
        } else {
          const nA = this._nearestBodyNormal(pA);
          const nB = this._nearestBodyNormal(pB);
          const avgN = nA.add(nB).normalize();
          const lift = Math.min(0.88, Math.max(0.48, dist * 0.78));
          mid.addScaledVector(avgN, lift);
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

  _syncMeridianVisibility() {
    const allowXray = this.worldId === "cyber";
    const allowInternal = this.worldId !== "bronze";
    for (const [k, pool] of Object.entries(this.meridianPools)) {
      const showCore = k === this.activeKey || this.bgMode !== "solo";
      for (const m of pool.coreFrontMeshes) m.visible = showCore;
      for (const m of pool.coreFarMeshes) m.visible = showCore && allowXray;
      for (const m of pool.glowFarMeshes) m.visible = allowXray;
      pool.acuFar.visible = allowXray;
      pool.internalGroup.visible = allowInternal;
      if (pool.organOcta) pool.organOcta.visible = this.worldId === "cyber";
    }
  }

  setBackgroundMode(mode) {
    if (!["hairline", "solo", "all"].includes(mode)) mode = "hairline";
    this.bgMode = mode;

    if (mode === "hairline") {
      this.sharedUniforms.uBgOpacity.value = 0.045;
      this.sharedUniforms.uBgRadiusScale.value = 0.38;
    } else if (mode === "solo") {
      this.sharedUniforms.uBgOpacity.value = 0.0;
      this.sharedUniforms.uBgRadiusScale.value = 0.36;
    } else {
      this.sharedUniforms.uBgOpacity.value = 0.34;
      this.sharedUniforms.uBgRadiusScale.value = 0.86;
    }

    this._syncMeridianVisibility();
  }

  replayCycle(tsec = this.lastTsec) {
    this.cycleResetSec = tsec;
    this.currentCycleU = 0;
    this.sharedUniforms.uCycle.value = 0;
  }

  setActiveMeridian(key, resetCycle = false) {
    if (!this.meridianPools[key]) return false;
    const changed = key !== this.activeKey;
    const idx = this.ziwu.order.indexOf(key);
    if (idx >= 0) {
      this.activeBranchIdx = idx;
      this.sharedUniforms.uActiveBranchIdx.value = idx;
    }

    if (!changed) {
      if (resetCycle) this.replayCycle(this.lastTsec);
      return false;
    }

    if (this.activeKey && this.meridianPools[this.activeKey]) {
      const prev = this.meridianPools[this.activeKey];
      prev.activeOnlyGroup.visible = false;
      for (const mat of prev.coreMaterials) mat.uniforms.uActive.value = 0.0;
    }

    this.activeKey = key;
    const cur = this.meridianPools[key];
    cur.activeOnlyGroup.visible = true;
    for (const mat of cur.coreMaterials) mat.uniforms.uActive.value = 1.0;

    this._syncMeridianVisibility();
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

  /**
   * Projects the 12 3D Cyber Equatorial Gimbal Beacons to screen space for interactive HUD badges.
   */
  getCyberBeaconsProjected(camera, W, H) {
    if (this.worldId !== "cyber" || !this.cyberBeaconMeshes.length) return [];
    this.cyberEqGroup.updateMatrixWorld(true);
    const bodyCenterDist = camera.position.length();
    const out = [];
    for (let i = 0; i < this.cyberBeaconMeshes.length; i++) {
      const m = this.cyberBeaconMeshes[i];
      m.getWorldPosition(this._tmpV1);
      const worldZ = this._tmpV1.z;
      const distToCam = this._tmpV1.distanceTo(camera.position);
      const isBehindBody = distToCam > bodyCenterDist + 0.45;
      this._tmpV2.copy(this._tmpV1).project(camera);
      if (this._tmpV2.z < -1 || this._tmpV2.z > 1) {
        out.push({ idx: i, visible: false });
        continue;
      }
      const sx = (this._tmpV2.x * 0.5 + 0.5) * W;
      const sy = (-this._tmpV2.y * 0.5 + 0.5) * H;
      const depthFactor = THREE.MathUtils.clamp((worldZ + 6.8) / 13.6, 0.0, 1.0);
      out.push({ idx: i, visible: true, sx, sy, depthFactor, isBehindBody });
    }
    return out;
  }

  applyWorld(world) {
    this.world = world;
    this.theme = world;
    this.worldId = world.id;

    const u = this.sharedUniforms;
    u.uCoreA.value.setRGB(...world.bodyCoreA);
    u.uCoreB.value.setRGB(...world.bodyCoreB);
    u.uContour.value.setRGB(...world.bodyContour);
    u.uRimA.value.setRGB(...world.bodyRimA);
    u.uRimB.value.setRGB(...world.bodyRimB);
    u.uScanCol.value.setRGB(...world.bodyScanCol);
    u.uSpec.value.setRGB(...world.bodySpec);
    u.uPtCol.value.setRGB(...world.bodyPtColor);
    u.uActiveMain.value.setRGB(...world.activeMain);
    u.uActiveHot.value.setRGB(...world.activeHot);
    u.uActiveGlow.value.setRGB(...world.activeGlow);
    u.uBridgeCol.value.setRGB(...world.bridgeCol);
    u.uAcuCol.value.setRGB(...world.acuColor);
    u.uAcuSel.value.setRGB(...world.acuSelected);
    u.uFloorA.value.setRGB(...world.floorA);
    u.uFloorB.value.setRGB(...world.floorB);
    u.uBronzeEngrave.value = world.id === "bronze" ? 1.0 : 0.0;
    u.uQuantumGlow.value = world.id === "quantum" ? 1.0 : 0.0;

    // Switch outer glow envelope blending: NormalBlending in Bronze (cinnabar lacquer) & Quantum (ember-gold fire-vs-ice); AdditiveBlending in Cyber!
    const targetGlowBlend = (world.id === "bronze" || world.id === "quantum") ? THREE.NormalBlending : THREE.AdditiveBlending;
    for (const gm of this.allGlowMaterials) {
      if (gm.blending !== targetGlowBlend) {
        gm.blending = targetGlowBlend;
        gm.needsUpdate = true;
      }
    }

    // Switch body rendering pipelines (0 allocations!)
    this.cyberShellMesh.visible = world.id === "cyber";
    this.cyberScanRingGroup.visible = world.id === "cyber";
    this.bronzeStatueMesh.visible = world.id === "bronze";
    this.quantumAstralVeilMesh.visible = world.id === "quantum";
    this.quantumPointBody.visible = world.id === "quantum";

    if (this.organOctaMat) {
      this.organOctaMat.color.setRGB(...world.activeMain);
    }
    this.wireMat.color.setHex(world.bodyWire);
    this.wireMat.opacity = world.bodyWireOpacity;
    this.wireMesh.visible = world.bodyWireOpacity > 0.001 && world.id !== "bronze";

    // Switch 3D spatial environments
    this.cyberSpaceGroup.visible = world.id === "cyber";
    this.bronzeSpaceGroup.visible = world.id === "bronze";
    this.quantumSpaceGroup.visible = world.id === "quantum";
    if (this.halo) this.halo.visible = world.id !== "bronze";

    this._syncMeridianVisibility();
  }

  applyTheme(world) {
    this.applyWorld(world);
  }

  updateScale(dpr, layoutFactor) {
    this.sharedUniforms.uS.value = dpr * Math.max(0.7, layoutFactor);
  }

  _sampleCurveSide(curves, targetU, outVec) {
    if (!curves || !curves.length) return false;
    let best = curves[0];
    let bestErr = Infinity;
    for (const c of curves) {
      if (targetU >= c.uStart && targetU <= c.uEnd) {
        best = c;
        bestErr = 0;
        break;
      }
      const err = Math.min(Math.abs(targetU - c.uStart), Math.abs(targetU - c.uEnd));
      if (err < bestErr) {
        bestErr = err;
        best = c;
      }
    }
    const span = Math.max(1e-4, best.uEnd - best.uStart);
    const localT = THREE.MathUtils.clamp((targetU - best.uStart) / span, 0, 1);
    best.curve.getPoint(localT, outVec);
    return true;
  }

  update(tsec, camera, camDist, explicitCycleU = null, hf = 0) {
    this.lastTsec = tsec;
    this.sharedUniforms.uT.value = tsec;
    this.sharedUniforms.uCamD.value = camDist;
    this.sharedUniforms.uTimeAngle.value = (hf * 15 * D2R) % TAU;

    let cycleU;
    if (explicitCycleU !== null && Number.isFinite(explicitCycleU)) {
      cycleU = ((explicitCycleU % 1) + 1) % 1;
    } else {
      const elapsed = Math.max(0, tsec - this.cycleResetSec);
      cycleU = (elapsed / CYCLE_DURATION) % 1.0;
    }
    this.currentCycleU = cycleU;
    this.sharedUniforms.uCycle.value = cycleU;

    // World 1 (cyber): 6-second Biometric Laser Sweep + 3D Gimbal rotation
    if (this.worldId === "cyber") {
      const scanPhase = (tsec / 6.0) % 1.0;
      const scanY = 16.65 - scanPhase * 16.95; // Crown -> Soles
      this.sharedUniforms.uScanY.value = scanY;

      if (this.cyberScanRingGroup) {
        this.cyberScanRingGroup.position.y = scanY;
        // Subtle anatomical taper so laser ring hugs head & ankles gracefully
        const midFactor = Math.sin(THREE.MathUtils.clamp(scanY / 16.3, 0, 1) * Math.PI);
        const s = 0.72 + 0.34 * midFactor;
        this.cyberScanRingGroup.scale.set(s, 1, s);
      }

      if (this.cyberGyroRing) {
        this.cyberGyroRing.rotation.z = -tsec * 0.065;
      }
      if (this.cyberPolarRing) {
        this.cyberPolarRing.rotation.z = tsec * 0.032;
      }
      for (let i = 0; i < this.cyberBeaconMeshes.length; i++) {
        const bm = this.cyberBeaconMeshes[i];
        const isAct = i === this.activeBranchIdx;
        bm.rotation.y = tsec * (isAct ? 2.4 : 0.9) + i * 0.5;
        bm.rotation.x = tsec * 0.6;
        const sc = isAct ? 1.55 + 0.22 * Math.sin(tsec * 4.5) : 0.86;
        bm.scale.setScalar(sc);
        bm.material.color.setHex(isAct ? 0xffd56b : 0x00e8ff);
      }
    }

    // World 3 (quantum): Live Qi-Wave Particle Resonance position update (0 allocations!)
    const pool = this.activeKey ? this.meridianPools[this.activeKey] : null;
    if (this.worldId === "quantum" && pool) {
      const cometU = THREE.MathUtils.clamp(
        (cycleU - BEATS.ORIGIN_END) / (BEATS.FLOW_END - BEATS.ORIGIN_END),
        0,
        1
      );
      const inFlow =
        THREE.MathUtils.smoothstep(cycleU, 0.10, 0.15) *
        (1.0 - THREE.MathUtils.smoothstep(cycleU, 0.79, 0.87));
      const hasL = this._sampleCurveSide(pool.leftCurves, cometU, this._wavePosL);
      const hasR = this._sampleCurveSide(pool.rightCurves, cometU, this._wavePosR);
      if (!hasR && hasL) this._wavePosR.copy(this._wavePosL);
      if (!hasL && hasR) this._wavePosL.copy(this._wavePosR);
      this.sharedUniforms.uWaveStrength.value = (hasL || hasR) ? (0.28 + 0.72 * inFlow) : 0.0;
    } else {
      this.sharedUniforms.uWaveStrength.value = 0.0;
    }

    this.body.updateMatrixWorld();
    if (pool && pool.organCore) {
      pool.organCore.lookAt(camera.position);
    }
    if (pool && pool.organOcta && pool.organOcta.visible) {
      pool.organOcta.rotation.y = tsec * 1.15;
      pool.organOcta.rotation.x = tsec * 0.68;
      const pulse = 0.85 + 0.20 * Math.sin(tsec * 3.0);
      pool.organOcta.scale.setScalar(pulse);
    }
    if (pool && pool.handoffRings && cycleU >= 0.80) {
      for (const rm of pool.handoffRings) rm.lookAt(camera.position);
    }

    if (this.halo && this.halo.visible) {
      const dir = this._tmpV1.copy(camera.position).normalize();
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
