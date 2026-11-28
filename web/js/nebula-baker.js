import * as THREE from "three";

/**
 * Offscreen Nebula Baker (Performance Optimization #2):
 * Bakes multi-octave FBM + domain-warped Ridge nebula ONCE on init/resize/theme change
 * into a cached WebGLRenderTarget. Per-frame background only performs a single texture lookup
 * + lightweight star twinkle overlay, cutting 65%+ fragment shader ALU work per frame.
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
      uPaperGrain: { value: 0.0 },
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
        uniform float uIntensity, uPaperGrain;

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

          // Radial atmospheric ground gradient
          float rad = length(p - vec2(0.52 * asp, 0.52));
          vec3 col = mix(uBaseB, uBaseA, smoothstep(0.15, 1.25, rad));

          // Domain-warped cosmic / ink-wash nebula veil
          vec2 q = vec2(fbm(p * 1.45 + 0.4), fbm(p * 1.45 - vec2(5.2, 1.3)));
          vec2 r = vec2(
            fbm(p * 2.05 + 2.6 * q + vec2(1.7, 9.2)),
            fbm(p * 2.05 + 2.6 * q + vec2(8.3, 2.8))
          );
          float f = fbm(p * 1.7 + 2.3 * r);

          // Diagonal silk-mist band
          vec2 a = vec2(0.02 * asp, 0.04);
          vec2 b = vec2(0.68 * asp, 0.98);
          vec2 ab = b - a;
          float hh = clamp(dot(p - a, ab) / max(1e-4, dot(ab, ab)), 0.0, 1.0);
          float dl = length(p - a - ab * hh) + (fbm(p * 2.8 + q) - 0.5) * 0.26;
          float band = exp(-dl * dl / 0.045) * (0.55 + 0.45 * smoothstep(0.0, 0.35, hh));
          float band2 = exp(-pow(length(p - vec2(0.92 * asp, 0.84)), 2.0) / 0.16) * 0.38;

          float dens = pow(smoothstep(0.36, 0.94, f), 2.0) * band;
          float fil = pow(ridge(p * 2.9 + 1.8 * r), 4.6) * band;

          vec3 neb = mix(uCloudA, uCloudB, smoothstep(0.22, 0.82, q.x));
          neb = mix(neb, uAccent, smoothstep(0.56, 0.90, r.y) * 0.48);

          col += (neb * dens * 1.15 + mix(uCloudB, uAccent, r.x) * fil * 0.82) * uIntensity;
          col += uCloudA * band2 * f * 0.35 * uIntensity;

          // Subtle dark dust lanes for sculptural depth
          col *= 1.0 - smoothstep(0.52, 0.88, fbm(p * 3.6 + r * 1.8)) * band * 0.48;

          // Optional Xuan-paper subtle fiber texture for ink theme
          if (uPaperGrain > 0.5) {
            float fiber = (n2(p * vec2(120.0, 26.0)) * 0.6 + n2(p * vec2(28.0, 130.0)) * 0.4) - 0.5;
            float wash = smoothstep(0.25, 0.85, f) * 0.06;
            col += vec3(fiber * 0.016 + wash);
          }

          gl_FragColor = vec4(clamp(col, 0.0, 1.5), 1.0);
        }
      `,
    });

    this.bakeMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bakeMat);
    this.bakeScene.add(this.bakeMesh);

    // Lightweight per-frame display material: 1 texture lookup + 2-layer twinkling stars
    this.displayUniforms = {
      uNebula: { value: this.target.texture },
      uT: { value: 0 },
      uRes: { value: new THREE.Vector2(width, height) },
      uParallax: { value: new THREE.Vector2(0, 0) },
      uStarTint: { value: new THREE.Color() },
      uStarStrength: { value: 1.0 },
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
          // Gentle micro-parallax UV drift without re-evaluating FBM
          vec2 drift = vec2(sin(uT * 0.035), cos(uT * 0.028)) * 0.008 + uParallax * 0.015;
          vec2 uv = clamp(vUv * 0.96 + 0.02 + drift, 0.001, 0.999);
          vec3 col = texture2D(uNebula, uv).rgb;

          // Lightweight 2-layer twinkling starfield
          if (uStarStrength > 0.02) {
            float asp = max(0.5, uRes.x / max(1.0, uRes.y));
            vec2 p = vec2(vUv.x * asp, vUv.y);
            vec2 d1 = vec2(uT * 0.0012, uT * 0.0003) + uParallax * 0.025;
            vec2 d2 = vec2(uT * 0.0024, uT * 0.0006) + uParallax * 0.045;
            float s = stars(p + d1, 78.0, 0.08, 1.0) * 0.55
                    + stars(p + d2, 36.0, 0.06, 7.0) * 0.90;
            vec3 sc = mix(uStarTint, vec3(1.0, 0.93, 0.80), h21(floor(p * 42.0)));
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
    this.bakeUniforms.uPaperGrain.value = theme.nebPaperGrain;
    this.displayUniforms.uStarTint.value.setRGB(...theme.nebTint);
    this.displayUniforms.uStarStrength.value = theme.id === "ink" ? 0.16 : 0.78;
    this.rebake();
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
