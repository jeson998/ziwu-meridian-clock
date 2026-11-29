import * as THREE from "three";

/**
 * Offscreen World Atmosphere Baker (v0.4.0 Three Distinct Worlds):
 * - bgStyle 0 (cyber):   Deep biometric abyssal obsidian-cyan horizon + crisp telemetry depth
 * - bgStyle 1 (bronze):  Museum warm-black velvet darkroom + overhead golden exhibition spotlight (0 stars!)
 * - bgStyle 2 (quantum): Deep cosmic obsidian + aurora violet-cyan silk nebula + rich twinkling starfield
 */
export class NebulaBaker {
  constructor(renderer, width, height, theme) {
    this.renderer = renderer;
    this.theme = theme;
    this.bakeW = 1024;
    this.bakeH = 576;

    this.target = new THREE.WebGLRenderTarget(this.bakeW, this.bakeH, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });

    this.bakeScene = new THREE.Scene();
    this.bakeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.bakeUniforms = {
      uRes: { value: new THREE.Vector2(width, height) },
      uBaseA: { value: new THREE.Color() },
      uBaseB: { value: new THREE.Color() },
      uCloudA: { value: new THREE.Color() },
      uCloudB: { value: new THREE.Color() },
      uAccent: { value: new THREE.Color() },
      uIntensity: { value: 1.0 },
      uBgStyle: { value: 0.0 },
      uStageCxNorm: { value: 0.44 },
    };

    const bakeMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: this.bakeUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        varying vec2 vUv;
        uniform vec2 uRes;
        uniform vec3 uBaseA, uBaseB, uCloudA, uCloudB, uAccent;
        uniform float uIntensity, uBgStyle, uStageCxNorm;

        float h21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float n2(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
            mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float fbm(vec2 p) {
          float s = 0.0, a = 0.5;
          mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
          for (int i = 0; i < 6; i++) {
            s += a * n2(p);
            p = r * p * 2.03 + 11.7;
            a *= 0.5;
          }
          return s;
        }
        float ridge(vec2 p) {
          float s = 0.0, a = 0.5;
          mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
          for (int i = 0; i < 5; i++) {
            float v = 1.0 - abs(n2(p) * 2.0 - 1.0);
            s += a * v * v;
            p = r * p * 2.1 + 3.1;
            a *= 0.5;
          }
          return s;
        }

        void main() {
          float asp = max(0.5, uRes.x / max(1.0, uRes.y));
          vec2 p = vec2(vUv.x * asp, vUv.y);
          vec2 center = vec2(uStageCxNorm * asp, 0.50);

          if (uBgStyle > 0.5 && uBgStyle < 1.5) {
            // === WORLD 2: Imperial Bronze Museum Velvet Darkroom ===
            float rad = length((p - vec2(center.x, 0.58)) * vec2(0.92, 1.05));
            vec3 col = mix(uBaseB, uBaseA, smoothstep(0.06, 1.15, rad));

            // Overhead warm gallery spotlight cone (from top-left slightly)
            vec2 spotOrigin = vec2(center.x - 0.14 * asp, 1.12);
            vec2 toP = p - spotOrigin;
            float beamDist = length(toP);
            vec2 beamDir = normalize(vec2(0.14 * asp, -0.68));
            float coneAlign = max(0.0, dot(normalize(toP + 1e-4), beamDir));
            float cone = pow(coneAlign, 6.0) * exp(-beamDist * 1.15);

            // Soft golden halo directly behind bronze statue torso
            float halo = exp(-pow(length((p - vec2(center.x, 0.52)) * vec2(1.05, 0.82)), 2.0) / 0.18);
            // Subtle warm floor bounce
            float floorGlow = exp(-pow((vUv.y - 0.12) * 5.2, 2.0)) * exp(-pow((vUv.x - uStageCxNorm) * 2.8, 2.0));

            // Micro velvet fabric sheen (no sci-fi nebula or stars!)
            float velvet = (n2(p * vec2(85.0, 85.0)) - 0.5) * 0.008;
            col += uCloudB * cone * 0.34 * uIntensity;
            col += uCloudA * halo * 0.28 * uIntensity;
            col += uAccent * floorGlow * 0.08 * uIntensity;
            col += vec3(velvet);

            gl_FragColor = vec4(clamp(col, 0.0, 1.2), 1.0);
            return;
          }

          if (uBgStyle < 0.5) {
            // === WORLD 1: Cyber Holo-Core Biometric Abyssal Chamber ===
            float rad = length((p - center) * vec2(0.92, 1.0));
            vec3 col = mix(uBaseB, uBaseA, smoothstep(0.08, 1.15, rad));

            // Subtle atmospheric biometric mist + cool horizontal scan horizon
            float f = fbm(p * 1.55 + vec2(1.4, -0.6));
            float horizon = exp(-pow((vUv.y - 0.20) * 6.5, 2.0));
            float centerAura = exp(-pow(length((p - center) * vec2(1.1, 0.85)), 2.0) / 0.22);

            col += uCloudA * centerAura * (0.36 + 0.28 * f) * uIntensity;
            col += uCloudB * horizon * (0.20 + 0.22 * f) * uIntensity;
            col += uAccent * exp(-pow(rad * 2.2, 2.0)) * 0.14 * uIntensity;

            // Ultra-faint architectural blueprint crosshairs in deep background
            vec2 g = abs(fract(p * 8.0) - 0.5);
            float microGrid = (1.0 - smoothstep(0.0, 0.014, min(g.x, g.y))) * 0.018 * centerAura;
            col += uAccent * microGrid;

            gl_FragColor = vec4(clamp(col, 0.0, 1.3), 1.0);
            return;
          }

          // === WORLD 3: Quantum Star-Body Deep Cosmic Aurora Nebula ===
          float rad = length(p - vec2(center.x, 0.52));
          vec3 col = mix(uBaseB, uBaseA, smoothstep(0.12, 1.25, rad));

          vec2 q = vec2(fbm(p * 1.45 + 0.4), fbm(p * 1.45 - vec2(5.2, 1.3)));
          vec2 r = vec2(
            fbm(p * 2.05 + 2.6 * q + vec2(1.7, 9.2)),
            fbm(p * 2.05 + 2.6 * q + vec2(8.3, 2.8))
          );
          float f = fbm(p * 1.7 + 2.3 * r);

          vec2 a = vec2(0.04 * asp, 0.06);
          vec2 b = vec2(0.86 * asp, 0.94);
          vec2 ab = b - a;
          float hh = clamp(dot(p - a, ab) / max(1e-4, dot(ab, ab)), 0.0, 1.0);
          float dl = length(p - a - ab * hh) + (fbm(p * 2.8 + q) - 0.5) * 0.28;
          float band = exp(-dl * dl / 0.055) * (0.55 + 0.45 * smoothstep(0.0, 0.35, hh));
          float band2 = exp(-pow(length(p - vec2(0.88 * asp, 0.80)), 2.0) / 0.18) * 0.42;

          float dens = pow(smoothstep(0.34, 0.94, f), 1.9) * band;
          float fil = pow(ridge(p * 2.9 + 1.8 * r), 4.4) * band;

          vec3 neb = mix(uCloudA, uCloudB, smoothstep(0.20, 0.82, q.x));
          neb = mix(neb, uAccent, smoothstep(0.54, 0.90, r.y) * 0.52);

          col += (neb * dens * 1.18 + mix(uCloudB, uAccent, r.x) * fil * 0.86) * uIntensity;
          col += uCloudA * band2 * f * 0.36 * uIntensity;
          col *= 1.0 - smoothstep(0.52, 0.88, fbm(p * 3.6 + r * 1.8)) * band * 0.44;

          gl_FragColor = vec4(clamp(col, 0.0, 1.5), 1.0);
        }
      `,
    });

    this.bakeMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bakeMat);
    this.bakeScene.add(this.bakeMesh);

    this.displayUniforms = {
      uNebula: { value: this.target.texture },
      uT: { value: 0 },
      uRes: { value: new THREE.Vector2(width, height) },
      uParallax: { value: new THREE.Vector2(0, 0) },
      uStarTint: { value: new THREE.Color() },
      uStarStrength: { value: 0.42 },
    };

    this.displayMaterial = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: this.displayUniforms,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.9999, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D uNebula;
        uniform float uT;
        uniform vec2 uRes;
        uniform vec2 uParallax;
        uniform vec3 uStarTint;
        uniform float uStarStrength;

        float h21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float stars(vec2 p, float dens, float sz, float seed) {
          vec2 g = p * dens;
          vec2 id = floor(g);
          vec2 f = fract(g) - 0.5;
          float r = h21(id + seed);
          if (r < 0.89) return 0.0;
          vec2 o = vec2(h21(id + seed + 3.1), h21(id + seed + 7.7)) - 0.5;
          float d = length(f - o * 0.78);
          float tw = 0.65 + 0.35 * sin(uT * (0.9 + r * 2.4) + r * 42.0);
          return smoothstep(sz, 0.0, d) * ((r - 0.89) / 0.11) * tw;
        }

        void main() {
          vec2 drift = vec2(sin(uT * 0.035), cos(uT * 0.028)) * 0.006 + uParallax * 0.012;
          vec2 uv = clamp(vUv * 0.96 + 0.02 + drift, 0.001, 0.999);
          vec3 col = texture2D(uNebula, uv).rgb;

          if (uStarStrength > 0.02) {
            float asp = max(0.5, uRes.x / max(1.0, uRes.y));
            vec2 p = vec2(vUv.x * asp, vUv.y);
            vec2 d1 = vec2(uT * 0.0012, uT * 0.0003) + uParallax * 0.025;
            vec2 d2 = vec2(uT * 0.0024, uT * 0.0006) + uParallax * 0.045;
            float s = stars(p + d1, 78.0, 0.08, 1.0) * 0.55
                    + stars(p + d2, 36.0, 0.06, 7.0) * 0.90;
            vec3 sc = mix(uStarTint, vec3(1.0, 0.93, 0.82), h21(floor(p * 42.0)));
            col += sc * s * uStarStrength;
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.displayMaterial);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;

    this.applyTheme(theme);
  }

  applyTheme(theme) {
    this.theme = theme;
    this.bakeUniforms.uBaseA.value.setRGB(...theme.nebBaseA);
    this.bakeUniforms.uBaseB.value.setRGB(...theme.nebBaseB);
    this.bakeUniforms.uCloudA.value.setRGB(...theme.nebCloudA);
    this.bakeUniforms.uCloudB.value.setRGB(...theme.nebCloudB);
    this.bakeUniforms.uAccent.value.setRGB(...theme.nebAccent);
    this.bakeUniforms.uIntensity.value = theme.nebIntensity;
    this.bakeUniforms.uBgStyle.value = theme.bgStyle ?? 0;
    this.displayUniforms.uStarTint.value.setRGB(...theme.nebTint);
    this.displayUniforms.uStarStrength.value = theme.nebStarStrength ?? 0.5;
    this.rebake();
  }

  setStageCenterNorm(cxNorm) {
    const clamped = Math.max(0.25, Math.min(0.75, cxNorm || 0.5));
    if (Math.abs(this.bakeUniforms.uStageCxNorm.value - clamped) > 0.005) {
      this.bakeUniforms.uStageCxNorm.value = clamped;
      this.rebake();
    }
  }

  resize(width, height) {
    this.bakeUniforms.uRes.value.set(width, height);
    this.displayUniforms.uRes.value.set(width, height);
    this.rebake();
  }

  rebake() {
    const prevTarget = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.bakeScene, this.bakeCamera);
    this.renderer.setRenderTarget(prevTarget);
  }

  update(tsec, parallaxX = 0, parallaxY = 0) {
    this.displayUniforms.uT.value = tsec;
    this.displayUniforms.uParallax.value.set(parallaxX, parallaxY);
  }
}
