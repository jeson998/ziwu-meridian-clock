import * as THREE from "three";
import { EffectComposer } from "../lib/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "../lib/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "../lib/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "../lib/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "../lib/jsm/postprocessing/OutputPass.js";
import { FXAAShader } from "../lib/jsm/shaders/FXAAShader.js";

import { getWorld, WORLD_ORDER, resolveWorldId } from "./themes.js";
import { NebulaBaker } from "./nebula-baker.js";
import { BodyRenderer } from "./body-renderer.js";
import { DialRenderer, DIAL_DESIGN_RADIUS } from "./dial-renderer.js";
import { CameraController } from "./camera-controller.js";
import { AcupointPicker } from "./acupoint-picker.js";
import { LandmarkOverlay } from "./landmark-overlay.js";
import { UIController } from "./ui-controller.js";
import { getBeatState } from "./meridian-topology.js";

async function bootstrap() {
  const q = new URLSearchParams(location.search);

  let fixedTime = null;
  if (q.get("t")) {
    const [h, m, s] = q.get("t").split(":").map(Number);
    fixedTime = { h: h || 0, m: m || 0, s: s || 0 };
  }
  const fixedDate = q.get("d") || "2026-11-29";
  const fixedAnimT = q.get("ft") !== null ? Number(q.get("ft")) : null;
  let explicitCycleU = q.get("cycle") !== null ? Number(q.get("cycle")) : null;
  if (q.get("preview")) document.body.classList.add("pv");
  if (q.get("debug") === "1") document.body.classList.add("show-debug");

  const SAFE = !!q.get("safe");
  // Support ?world=cyber|bronze|quantum (primary) and legacy ?theme= fallback
  const initialWorldId = resolveWorldId(q.get("world") || q.get("theme") || "cyber");
  const initialModeParam = q.get("mode");
  const initialBgMode = q.get("bg") || "hairline";
  const initialLabels = q.get("labels") !== "0";
  const perfParam = q.get("perf") || (q.get("q") === "high" ? "high" : q.get("q") === "low" ? "eco" : "balanced");
  const spinParam = q.get("spin") !== null ? Number(q.get("spin")) : 60;
  const forceAutoSpinParam = q.get("autospin") === "1";
  const fixedRotDeg = q.get("rot") !== null ? Number(q.get("rot")) : null;

  const PERF_TABLE = {
    high: { dpr: 1.5, pq: 1.0, activeFps: 60, idleFps: 60, msaa: 4 },
    balanced: { dpr: 1.25, pq: 0.75, activeFps: 60, idleFps: 60, msaa: 0 },
    eco: { dpr: 0.9, pq: 0.42, activeFps: 30, idleFps: 30, msaa: 0 },
  };
  let perfKey = PERF_TABLE[perfParam] ? perfParam : "balanced";
  let perf = PERF_TABLE[perfKey];
  let hostFpsCap = Number(q.get("fps")) || 0;

  const IN = {
    t: +q.get("it") || 0,
    b: q.get("ib") !== null ? +q.get("ib") : (initialModeParam === "wallpaper" ? 48 : 0),
    l: +q.get("il") || 0,
    r: +q.get("ir") || 0,
  };

  const [ziwuData, acupoints] = await Promise.all([
    fetch("data/ziwu-data.json").then((r) => r.json()),
    fetch("data/acupoints.json").then((r) => r.json()),
  ]);
  const acupointMap = new Map(acupoints.map((a) => [a.code, a]));

  const isDesktopHost = Boolean(window.ipc?.postMessage || window.chrome?.webview?.postMessage);
  let explicitMode = initialModeParam || "app";
  const resolveEffectiveMode = () => {
    if (explicitMode === "wallpaper") return "wallpaper";
    if (explicitMode === "widget" || (isDesktopHost && window.innerWidth <= 500)) return "widget";
    return "app";
  };
  let currentMode = resolveEffectiveMode();
  let currentWorld = getWorld(initialWorldId);

  // ===================== WebGL Renderer =====================
  const canvas = document.getElementById("gl");
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: false,
    antialias: false,
    powerPreference: "high-performance",
  });
  let dpr = Math.min(window.devicePixelRatio || 1, perf.dpr);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, window.innerWidth / Math.max(1, window.innerHeight), 0.5, 400);

  const nebula = new NebulaBaker(renderer, window.innerWidth, window.innerHeight, currentWorld);
  scene.add(nebula.mesh);

  const bodyRenderer = new BodyRenderer(scene, ziwuData, acupointMap, currentWorld, {
    safeMode: SAFE,
    dpr,
  });
  await bodyRenderer.init();
  bodyRenderer.setBackgroundMode(initialBgMode);

  function getBeijingNow() {
    if (fixedTime) {
      const d = new Date(fixedDate + "T00:00:00");
      const add = fixedAnimT || 0;
      const s = fixedTime.h * 3600 + fixedTime.m * 60 + fixedTime.s + add;
      return {
        h: Math.floor(s / 3600) % 24,
        m: Math.floor(s / 60) % 60,
        s: Math.floor(s) % 60,
        ms: (s % 1) * 1000,
        date: d,
      };
    }
    const d = new Date();
    const b = new Date(d.getTime() + (d.getTimezoneOffset() + 480) * 60000);
    return {
      h: b.getHours(),
      m: b.getMinutes(),
      s: b.getSeconds(),
      ms: b.getMilliseconds(),
      date: b,
    };
  }

  const initT = getBeijingNow();
  const initRealIdx = Math.floor(((initT.h + 1) % 24) / 2);
  const initKey = ziwuData.order[initRealIdx];
  const initOptimalYaw = bodyRenderer.getOptimalYawDeg(initKey);

  let manualShichenIdx = null;
  let lastRealIdx = initRealIdx;
  let paused = false;
  let rafId = 0;
  let hasInitializedMeridian = false;

  const calloutSvg = document.getElementById("callout");
  const picker = new AcupointPicker(bodyRenderer, camera, calloutSvg, ziwuData);

  const landmarkEl = document.getElementById("landmarks");
  const landmarkLinesSvg = document.getElementById("landmark-lines");
  const landmarks = new LandmarkOverlay(bodyRenderer, camera, landmarkEl, landmarkLinesSvg, (code) => {
    focusAcupointByCode(code, false);
  });
  landmarks.setEnabled(initialLabels);

  const camCtrl = new CameraController(camera, bodyRenderer.body, {
    fov: 32,
    elevDeg: 7,
    spin: spinParam,
    autoSpin: forceAutoSpinParam || (currentMode === "wallpaper" && spinParam > 0),
    initialYawDeg: initOptimalYaw,
    fixedRotDeg,
    onInteract: () => wakeRenderLoop(),
    onExitMacro: () => {
      // Auto-clear selected acupoint reticle, callout box, and quantum drawer when wheel zooms back to panorama!
      if (picker.selectedAnchor) {
        picker.setSelected(null);
        ui.showAcupointDetail(null);
      }
    },
  });

  const dialSvg = document.getElementById("dial");
  const dialRenderer = new DialRenderer(dialSvg, ziwuData, currentWorld, {
    dpr,
    particleScale: perf.pq,
    interactive: currentMode !== "wallpaper",
    onSelectIndex: (idx) => {
      manualShichenIdx = idx === lastRealIdx ? null : idx;
      picker.setSelected(null);
      ui.showAcupointDetail(null);
      if (camCtrl.isMacroFocused) camCtrl.resetView(false);
      wakeRenderLoop();
      forceFrameOnce();
    },
  });

  // Post-processing
  const msaaSamples = SAFE ? 0 : perf.msaa;
  const composer = new EffectComposer(
    renderer,
    new THREE.WebGLRenderTarget(
      Math.max(1, Math.round(window.innerWidth * dpr)),
      Math.max(1, Math.round(window.innerHeight * dpr)),
      { type: THREE.HalfFloatType, samples: msaaSamples }
    )
  );
  composer.setPixelRatio(dpr);
  composer.setSize(window.innerWidth, window.innerHeight);

  composer.addPass(new RenderPass(scene, camera));
  const dialPass = new RenderPass(dialRenderer.scene, dialRenderer.camera);
  dialPass.clear = false;
  dialPass.clearDepth = true;
  composer.addPass(dialPass);

  const scrubPass = new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      precision highp float;
      uniform sampler2D tDiffuse;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        bvec4 bad = bvec4(isnan(c.r)||isinf(c.r), isnan(c.g)||isinf(c.g), isnan(c.b)||isinf(c.b), isnan(c.a)||isinf(c.a));
        if (any(bad)) c = vec4(0.0, 0.0, 0.0, 1.0);
        gl_FragColor = vec4(clamp(c.rgb, vec3(0.0), vec3(2.2)), 1.0);
      }
    `,
  });
  composer.addPass(scrubPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    currentWorld.bloomStrength,
    currentWorld.bloomRadius,
    currentWorld.bloomThreshold
  );
  bloomPass.enabled = !SAFE;
  composer.addPass(bloomPass);

  composer.addPass(new OutputPass());

  const grainPass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uT: { value: 0 },
      uRes: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
      uVig: { value: currentWorld.vignetteStrength },
      uGrain: { value: currentWorld.grainAmount },
      uStageCxNorm: { value: 0.44 },
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      precision highp float;
      uniform sampler2D tDiffuse;
      uniform float uT, uVig, uGrain, uStageCxNorm;
      uniform vec2 uRes;
      varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        vec2 d = vUv - vec2(uStageCxNorm, 0.5);
        d.x *= uRes.x / max(1.0, uRes.y);
        float v = smoothstep(1.32, 0.34, length(d));
        c *= mix(1.0 - uVig, 1.0, v);
        c += (h(vUv * uRes + fract(uT * 7.3) * 100.0) - 0.5) * uGrain;
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  composer.addPass(grainPass);

  const fxaaPass = new ShaderPass(FXAAShader);
  fxaaPass.uniforms.resolution.value.set(1 / (window.innerWidth * dpr), 1 / (window.innerHeight * dpr));
  fxaaPass.enabled = !SAFE && msaaSamples === 0;
  composer.addPass(fxaaPass);

  // ===================== UI Controller & Interactions =====================
  const ui = new UIController(ziwuData, acupoints, {
    onSetWorld: (id, notifyHost) => applyWorld(id, notifyHost),
    onSetBgMode: (mode) => {
      bodyRenderer.setBackgroundMode(mode);
      ui.setBgModeUI(bodyRenderer.bgMode);
      wakeRenderLoop();
      forceFrameOnce();
    },
    onReplay: () => {
      explicitCycleU = null;
      picker.setSelected(null);
      ui.showAcupointDetail(null);
      bodyRenderer.replayCycle();
      camCtrl.setMeridianYaw(bodyRenderer.getOptimalYawDeg(), false, true);
      wakeRenderLoop();
      forceFrameOnce();
    },
    onToggleLabels: () => {
      const next = !landmarks.enabled;
      landmarks.setEnabled(next);
      wakeRenderLoop();
      forceFrameOnce();
      return next;
    },
    onSelectShichen: (idx) => {
      manualShichenIdx = idx === lastRealIdx ? null : idx;
      picker.setSelected(null);
      ui.showAcupointDetail(null);
      if (camCtrl.isMacroFocused) camCtrl.resetView(false);
      wakeRenderLoop();
      forceFrameOnce();
    },
    onReturnLive: () => {
      manualShichenIdx = null;
      picker.setSelected(null);
      ui.showAcupointDetail(null);
      wakeRenderLoop();
      forceFrameOnce();
    },
    onToggleSpin: () => camCtrl.toggleAutoSpin(),
    onResetView: () => {
      picker.setSelected(null);
      ui.showAcupointDetail(null);
      camCtrl.resetView(false);
      wakeRenderLoop();
      forceFrameOnce();
    },
    onFocusAcupoint: (code, instant = false) => focusAcupointByCode(code, instant),
    onSetMode: (mode) => {
      explicitMode = mode;
      applyLayout();
      wakeRenderLoop();
    },
    onLayoutChange: () => {
      applyLayout();
      forceFrameOnce();
    },
  });

  function focusAcupointByCode(code, instant = false) {
    const anchor = bodyRenderer.findBestAnchorForCode(code);
    if (!anchor) return false;
    const mIdx = ziwuData.order.indexOf(anchor.meridian);
    if (mIdx >= 0) {
      manualShichenIdx = mIdx === lastRealIdx ? null : mIdx;
      bodyRenderer.setActiveMeridian(anchor.meridian, false);
      ui.updateMeridianCard(mIdx, manualShichenIdx !== null);
    }
    picker.setSelected(anchor);
    ui.showAcupointDetail(anchor.info, anchor.meridian);
    camCtrl.focusAcupoint(anchor.localPos, anchor.normal, instant);
    ui.setSpinState(false);
    wakeRenderLoop();
    if (instant) forceFrameOnce();
    return true;
  }

  function applyWorld(id, notifyHost = false) {
    const w = getWorld(id);
    currentWorld = w;
    ui.setWorldUI(w.id);
    nebula.applyTheme(w);
    bodyRenderer.applyWorld(w);
    dialRenderer.applyTheme(w);
    bloomPass.strength = w.bloomStrength;
    bloomPass.radius = w.bloomRadius;
    bloomPass.threshold = w.bloomThreshold;
    grainPass.uniforms.uVig.value = w.vignetteStrength;
    grainPass.uniforms.uGrain.value = w.grainAmount;
    applyLayout();
    if (notifyHost) {
      ui.postHostIpc({ cmd: "set_world", world: w.id, theme: w.id });
    }
    wakeRenderLoop();
    forceFrameOnce();
  }

  camCtrl.attachDOM(canvas, (clientX, clientY) => {
    if (currentMode === "wallpaper") return;
    const hit = picker.pickAt(clientX, clientY, window.innerWidth, window.innerHeight, 18);
    if (hit) {
      focusAcupointByCode(hit.code, false);
    }
  });

  // ===================== World-Calibrated Responsive Stage Layout =====================
  const L = {
    W: window.innerWidth,
    H: window.innerHeight,
    cx: window.innerWidth * 0.5,
    cy: window.innerHeight * 0.5,
    Rr: 300,
    f: 0.7,
    panelLeft: window.innerWidth,
    isWidget: false,
  };

  function applyLayout() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    currentMode = resolveEffectiveMode();
    ui.setModeUI(currentMode);

    L.W = W;
    L.H = H;
    L.isWidget = currentMode === "widget";

    const panelEl = document.getElementById("panel");
    panelEl.style.transform = "";

    if (currentMode === "widget") {
      L.panelLeft = W;
      const availH = Math.max(200, H - 118);
      const availW = Math.max(200, W - 26);
      L.Rr = Math.max(94, Math.min(availH / 2.38, availW / 2.34));
      L.cx = W * 0.5;
      L.cy = 42 + availH * 0.485;
      L.f = L.Rr / DIAL_DESIGN_RADIUS;
    } else if (currentMode === "wallpaper") {
      const top = IN.t;
      const Hu = Math.max(200, H - IN.t - IN.b);
      const right = W - IN.r;
      const left = IN.l;
      const Wu = Math.max(300, right - left);
      const ph = panelEl.offsetHeight || 860;
      const pw = 344;
      const ps = Math.max(0.55, Math.min((Hu - 36) / ph, (Wu * 0.24) / pw, 2.2));
      panelEl.style.transform = `scale(${ps})`;
      panelEl.style.right = IN.r + 20 * ps + "px";
      panelEl.style.top = top + Math.max(12, (Hu - ph * ps) / 2) + "px";
      L.panelLeft = right - 20 * ps - pw * ps;

      const x0 = left + Wu * 0.28;
      const x1 = L.panelLeft - 18 * ps;
      const ext = 1 + 84 / DIAL_DESIGN_RADIUS;
      const extW = 1 + 72 / DIAL_DESIGN_RADIUS;
      L.Rr = Math.max(120, Math.min(Hu / 2 / ext, (x1 - x0) / 2 / extW));
      L.cx = (x0 + x1) / 2;
      L.cy = top + Hu / 2;
      L.f = L.Rr / DIAL_DESIGN_RADIUS;
    } else {
      const isMobile = W <= 768;
      panelEl.style.right = isMobile ? "" : "18px";
      panelEl.style.top = isMobile ? "" : "16px";
      const rightOpen = isMobile ? false : ui.isRightPanelVisible();

      if (currentWorld.id === "quantum") {
        // World 3: Default 90% borderless pure center (W * 0.50); top clearance for switcher + minimal clock
        const rightW = rightOpen ? 364 : 0;
        L.panelLeft = W - rightW;
        const topSafe = isMobile ? 116 : 122;
        const botSafe = isMobile ? 104 : 82;
        L.topSafe = topSafe;
        L.botSafe = botSafe;
        const availH = Math.max(260, H - topSafe - botSafe);
        const availW = Math.max(280, W - rightW);
        L.Rr = Math.max(124, Math.min(availH / 2.24, availW / (isMobile ? 1.86 : 2.30)));
        L.cx = availW * 0.50;
        L.cy = topSafe + availH * 0.50;
        L.f = L.Rr / DIAL_DESIGN_RADIUS;
      } else if (currentWorld.id === "bronze") {
        // World 2: Left vertical calligraphy + top world switcher + optional right scroll + raised 2-tier ruler
        const leftSafe = isMobile ? 54 : 104;
        const rightW = rightOpen ? 356 : (isMobile ? 10 : 16);
        L.panelLeft = W - rightW;
        const topSafe = isMobile ? 62 : 64;
        const botSafe = isMobile ? 132 : 112;
        L.topSafe = topSafe;
        L.botSafe = botSafe;
        const availH = Math.max(260, H - topSafe - botSafe);
        const availW = Math.max(240, W - rightW - leftSafe);
        L.Rr = Math.max(122, Math.min(availH / 2.26, availW / (isMobile ? 1.82 : 2.30)));
        L.cx = isMobile ? W * 0.54 : leftSafe + availW * 0.50;
        L.cy = topSafe + availH * 0.485;
        L.f = L.Rr / DIAL_DESIGN_RADIUS;
      } else {
        // World 1 (Cyber): Top-left chrono pod + top-center world switcher + right tactical wing + raised bottom console
        const rightW = rightOpen ? 354 : (isMobile ? 8 : 16);
        L.panelLeft = W - rightW;
        const topSafe = isMobile ? 148 : 64;
        const botSafe = isMobile ? 128 : 104;
        L.topSafe = topSafe;
        L.botSafe = botSafe;
        const availH = Math.max(260, H - topSafe - botSafe);
        const availW = Math.max(260, W - rightW - (isMobile ? 16 : 24));
        L.Rr = Math.max(124, Math.min(availH / 2.18, availW / (isMobile ? 1.84 : 2.24)));
        L.cx = isMobile ? W * 0.50 : 12 + availW * 0.50;
        L.cy = topSafe + availH * 0.495;
        L.f = L.Rr / DIAL_DESIGN_RADIUS;
      }
    }

    const cxNorm = L.cx / Math.max(1, W);
    document.documentElement.style.setProperty("--stage-cx", `${L.cx.toFixed(1)}px`);
    nebula.setStageCenterNorm(cxNorm);
    grainPass.uniforms.uStageCxNorm.value = cxNorm;

    renderer.setSize(W, H, false);
    composer.setSize(W, H);
    nebula.resize(W, H);
    grainPass.uniforms.uRes.value.set(W, H);
    fxaaPass.uniforms.resolution.value.set(1 / Math.max(1, W * dpr), 1 / Math.max(1, H * dpr));

    camCtrl.fitLayout(W, H, L.cx, L.cy, L.Rr);
    dialRenderer.interactive = currentMode !== "wallpaper";
    const ringScale = currentWorld.id === "quantum" && currentMode === "app" ? 0.93 : 1.0;
    dialRenderer.rebuildSVG(L, ringScale);
    bodyRenderer.updateScale(dpr, L.f);
  }

  // ===================== 60 FPS GPU-Driven Render Loop =====================
  const t0 = performance.now();
  let lastFrameMs = t0;
  let lastRenderMs = 0;
  let smoothFps = perf.idleFps;

  function renderFrame(nowMs, explicitAnimSec = null) {
    const dt = Math.min(0.1, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;
    const tsec = explicitAnimSec !== null ? explicitAnimSec : (nowMs - t0) / 1000;

    const T = getBeijingNow();
    const sf = T.s + T.ms / 1000;
    const hf = T.h + T.m / 60 + sf / 3600;
    const realIdx = Math.floor(((T.h + 1) % 24) / 2);
    lastRealIdx = realIdx;

    const displayIdx = manualShichenIdx !== null ? manualShichenIdx : realIdx;
    const activeKey = ziwuData.order[displayIdx];
    const switched = bodyRenderer.setActiveMeridian(activeKey, hasInitializedMeridian && explicitCycleU === null);
    if (switched) {
      const optYaw = bodyRenderer.getOptimalYawDeg(activeKey);
      camCtrl.setMeridianYaw(optYaw, !hasInitializedMeridian, false);
      hasInitializedMeridian = true;
    }

    ui.updateMeridianCard(displayIdx, manualShichenIdx !== null);
    ui.updateClock1Hz(T, hf, realIdx, smoothFps, displayIdx, manualShichenIdx !== null);

    camCtrl.update(dt, nowMs);

    // 2D flat dial visibility per world:
    // - Cyber & Bronze App Mode: 100% hidden (Cyber has 3D tilted gimbal astrolabe; Bronze has museum darkroom + gilded ruler!)
    // - Quantum App Mode: GPU cosmic particle ring visible softly around star-body, heavy 2D SVG hidden for 90% clean gallery!
    // - Widget Mode: compact 2D dial preserved cleanly
    const zoomDialFade = THREE.MathUtils.clamp((camCtrl.zoom - 0.44) / 0.34, 0.0, 1.0);
    let dialGpuAlpha = 0.0;
    let showDialSvg = false;
    if (currentMode === "widget") {
      dialGpuAlpha = zoomDialFade;
      showDialSvg = true;
    } else if (currentWorld.id === "quantum") {
      dialGpuAlpha = zoomDialFade * 0.92;
      showDialSvg = false;
    } else {
      dialGpuAlpha = 0.0;
      showDialSvg = false;
    }

    dialRenderer.setOpacity(dialGpuAlpha, showDialSvg, currentMode === "widget");
    if (dialGpuAlpha > 0.05) {
      dialRenderer.update(T, hf, sf, tsec, displayIdx, realIdx);
    }

    nebula.update(tsec, Math.sin(camCtrl.yaw) * 0.4, camCtrl.pitch * 0.5);
    bodyRenderer.update(tsec, camera, camCtrl.currentDist, explicitCycleU, hf);
    grainPass.uniforms.uT.value = tsec;

    if (q.get("nopost")) {
      renderer.render(scene, camera);
    } else {
      composer.render();
    }

    const cycleU = bodyRenderer.currentCycleU;
    ui.updateBeatBar(activeKey, cycleU);
    picker.updateOverlay(L.W, L.H, L.panelLeft);

    const macroSuppress = currentMode !== "app" || camCtrl.isMacroFocused || !!picker.selectedAnchor || camCtrl.zoom < 0.65;
    landmarks.update(L, cycleU, macroSuppress);

    if (currentWorld.id === "cyber") {
      const projected = bodyRenderer.getCyberBeaconsProjected(camera, L.W, L.H);
      ui.updateCyberBeacons(projected, displayIdx, macroSuppress, landmarks.getLastRects(), L);
    } else {
      ui.updateCyberBeacons([], displayIdx, true, [], L);
    }
  }

  function targetFpsNow(nowMs) {
    const highNeeded = camCtrl.isHighRefreshNeeded(nowMs);
    let target = highNeeded ? perf.activeFps : perf.idleFps;
    if (hostFpsCap > 0 && !highNeeded) target = Math.min(target, hostFpsCap);
    return target;
  }

  function loop(nowMs) {
    if (paused || document.hidden) {
      rafId = 0;
      return;
    }
    rafId = requestAnimationFrame(loop);

    const targetFps = targetFpsNow(nowMs);
    const minDelta = targetFps >= 60 ? 0 : 1000 / targetFps - 1.2;
    if (minDelta > 0 && nowMs - lastRenderMs < minDelta) return;

    const frameDelta = nowMs - lastRenderMs;
    lastRenderMs = nowMs;
    if (frameDelta > 0) {
      const inst = 1000 / frameDelta;
      smoothFps = smoothFps * 0.85 + Math.min(60, inst) * 0.15;
    }

    renderFrame(nowMs);
  }

  function wakeRenderLoop() {
    if (paused || document.hidden) return;
    if (!rafId && fixedAnimT === null) {
      lastFrameMs = performance.now();
      rafId = requestAnimationFrame(loop);
    }
  }

  function stopRenderLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function forceFrameOnce() {
    renderFrame(performance.now(), fixedAnimT !== null ? fixedAnimT : null);
  }

  // ===================== Host Messages (Rust wry & Lively Wallpaper) =====================
  function handleHostMessage(m) {
    if (!m) return;
    if (typeof m === "string") {
      try { m = JSON.parse(m); } catch { m = { type: m }; }
    }
    switch (m.type) {
      case "pause":
        paused = true;
        stopRenderLoop();
        break;
      case "resume":
        paused = false;
        wakeRenderLoop();
        break;
      case "fps":
        if (m.v > 0) hostFpsCap = Math.min(60, Number(m.v));
        break;
      case "world":
      case "theme":
        if (m.v) applyWorld(m.v, false);
        break;
      case "perf":
        if (m.v && PERF_TABLE[m.v]) {
          perfKey = m.v;
          perf = PERF_TABLE[perfKey];
          dpr = Math.min(window.devicePixelRatio || 1, perf.dpr);
          renderer.setPixelRatio(dpr);
          composer.setPixelRatio(dpr);
          applyLayout();
        }
        break;
      case "spin":
        camCtrl.setSpinPeriod(m.v, currentMode === "wallpaper" && m.v > 0);
        ui.setSpinState(camCtrl.autoSpin);
        break;
      case "insets":
        IN.t = +m.t || 0;
        IN.b = +m.b || 0;
        IN.l = +m.l || 0;
        IN.r = +m.r || 0;
        applyLayout();
        break;
      case "state":
        ui.syncHostState(m);
        if ((m.world || m.theme) && resolveWorldId(m.world || m.theme) !== currentWorld.id) {
          applyWorld(m.world || m.theme, false);
        }
        if (typeof m.spin === "number") {
          camCtrl.setSpinPeriod(m.spin, false);
          ui.setSpinState(camCtrl.autoSpin);
        }
        break;
    }
  }

  window.__ziwuHostMessage = handleHostMessage;
  try {
    if (window.chrome?.webview) {
      window.chrome.webview.addEventListener("message", (ev) => handleHostMessage(ev.data));
    }
  } catch (_) {}

  window.livelyPropertyListener = (name, val) => {
    if (name === "world" || name === "theme") {
      const id = WORLD_ORDER[Number(val)] || "cyber";
      applyWorld(id, false);
    } else if (name === "perf") {
      const keys = ["high", "balanced", "eco"];
      const k = keys[Number(val)] || "balanced";
      handleHostMessage({ type: "perf", v: k });
    } else if (name === "spin") {
      const speeds = [90, 60, 30, 0];
      handleHostMessage({ type: "spin", v: speeds[Number(val)] ?? 60 });
    }
  };

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopRenderLoop();
    else wakeRenderLoop();
  });

  window.addEventListener("resize", () => {
    applyLayout();
    forceFrameOnce();
  });

  ui.setWorldUI(currentWorld.id);
  ui.setBgModeUI(bodyRenderer.bgMode);
  ui.setLabelsState(landmarks.enabled);
  ui.setSpinState(camCtrl.autoSpin);
  applyLayout();

  if (q.get("focus")) {
    focusAcupointByCode(q.get("focus").toUpperCase(), true);
  }

  // Expose v0.4.0 diagnostic, regression & verification hook
  window.__ziwu = {
    version: "0.4.0",
    setWorld: (id) => applyWorld(id, false),
    setTheme: (id) => applyWorld(id, false),
    setMode: (mode) => { explicitMode = mode; applyLayout(); forceFrameOnce(); },
    setBgMode: (mode) => { bodyRenderer.setBackgroundMode(mode); ui.setBgModeUI(bodyRenderer.bgMode); forceFrameOnce(); },
    setLabelsVisible: (v) => { landmarks.setEnabled(!!v); ui.setLabelsState(!!v); forceFrameOnce(); },
    setDrawerOpen: (v) => { ui.setDrawerOpen(!!v, true); forceFrameOnce(); },
    setCycle: (u) => { explicitCycleU = u === null ? null : Number(u); forceFrameOnce(); },
    setYawDeg: (deg) => { camCtrl.setYawDeg(deg, true); forceFrameOnce(); },
    stepFrames: (count = 20, dtSec = 0.05) => {
      let now = performance.now();
      for (let i = 0; i < count; i++) {
        now += dtSec * 1000;
        camCtrl.update(dtSec, now);
      }
      forceFrameOnce();
    },
    replay: () => {
      explicitCycleU = null;
      picker.setSelected(null);
      ui.showAcupointDetail(null);
      bodyRenderer.replayCycle();
      camCtrl.setMeridianYaw(bodyRenderer.getOptimalYawDeg(), true, true);
      forceFrameOnce();
    },
    selectShichen: (idx, instantYaw = true) => {
      manualShichenIdx = idx === lastRealIdx ? null : idx;
      picker.setSelected(null);
      ui.showAcupointDetail(null);
      const key = ziwuData.order[idx];
      if (key) {
        bodyRenderer.setActiveMeridian(key, explicitCycleU === null);
        camCtrl.setMeridianYaw(bodyRenderer.getOptimalYawDeg(key), instantYaw, true);
      }
      forceFrameOnce();
    },
    focusAcupoint: (code, instant = true) => focusAcupointByCode(code, instant),
    resetView: (instant = true) => {
      picker.setSelected(null);
      ui.showAcupointDetail(null);
      camCtrl.resetView(instant);
      forceFrameOnce();
    },
    getCameraState: () => camCtrl.getState(),
    getFlowAudit: () => bodyRenderer.getFlowAudit(),
    getBeatState: () => getBeatState(bodyRenderer.activeKey, bodyRenderer.currentCycleU, ziwuData.meridians),
    getYawDeg: () => Math.round(THREE.MathUtils.radToDeg(camCtrl.yaw) * 10) / 10,
    getLandmarkRects: () => landmarks.getLastRects(),
    getStats: () => ({
      version: "0.4.0",
      isDesktopHost,
      world: currentWorld.id,
      theme: currentWorld.id,
      mode: currentMode,
      bgMode: bodyRenderer.bgMode,
      orbitMode: camCtrl.orbitMode,
      yawDeg: Math.round(THREE.MathUtils.radToDeg(camCtrl.yaw) * 10) / 10,
      camera: camCtrl.getState(),
      targetFps: perf.idleFps,
      activeMeridian: bodyRenderer.activeKey,
      cycleU: Number(bodyRenderer.currentCycleU.toFixed(4)),
      selectedAcupoint: bodyRenderer.selectedAcupointCode,
      drawerOpen: ui.isRightPanelVisible(),
      acupointCount: acupoints.length,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      programs: renderer.info.programs?.length || 0,
    }),
  };

  if (document.fonts) {
    document.fonts.ready.then(() => {
      applyLayout();
      forceFrameOnce();
    });
  }

  ui.postHostIpc({ cmd: "ready" });

  if (fixedAnimT !== null) {
    forceFrameOnce();
    window.__ready = true;
  } else {
    forceFrameOnce();
    window.__ready = true;
    wakeRenderLoop();
  }
}

bootstrap().catch((err) => {
  console.error("[Ziwu] Bootstrap failed:", err);
});
