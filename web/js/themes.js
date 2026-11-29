// v0.4.0 Three Distinct Flagship Holographic Worlds:
// 1. cyber   (赛博医枢) — Default flagship: 3D tilted gimbal astrolabe + opaque obsidian contour scan shell + biometric laser sweep
// 2. bronze  (鎏金铜人) — Imperial Song-Dynasty bronze museum darkroom + 100% solid PBR patinated bronze + molten gold meridians
// 3. quantum (灵枢星脉) — Shell-less 13,380 resonant bio-stardust point-cloud lifeform + qi-wave particle resonance + 90% gallery canvas

export const WORLD_ORDER = ["cyber", "bronze", "quantum"];
export const THEME_ORDER = WORLD_ORDER;

const LEGACY_ALIAS = {
  jade: "cyber",
  ink: "bronze",
  aurora: "quantum",
};

export function resolveWorldId(id) {
  const key = String(id || "").toLowerCase().trim();
  if (WORLDS[key]) return key;
  if (LEGACY_ALIAS[key]) return LEGACY_ALIAS[key];
  return "cyber";
}

export const WORLDS = {
  cyber: {
    id: "cyber",
    label: "赛博医枢",
    shortLabel: "赛博",
    glyph: "◈",
    subtitle: "CYBER HOLO-CORE",
    bgHex: "#02070d",
    bgStyle: 0, // 0=cyber abyssal grid-sky, 1=bronze velvet darkroom, 2=quantum aurora cosmos
    // Background baker palette (deep biometric abyssal cyan-obsidian)
    nebBaseA: [0.005, 0.014, 0.025],
    nebBaseB: [0.011, 0.036, 0.056],
    nebCloudA: [0.02, 0.16, 0.24],
    nebCloudB: [0.04, 0.26, 0.34],
    nebAccent: [0.08, 0.44, 0.52],
    nebTint: [0.70, 0.96, 1.0],
    nebIntensity: 0.62,
    nebStarStrength: 0.42,
    // Body shader palette (CyberScanShell: obsidian core + cyan contour lines + laser sweep)
    bodyCoreA: [0.012, 0.032, 0.052],
    bodyCoreB: [0.022, 0.068, 0.096],
    bodyContour: [0.00, 0.88, 1.00],
    bodyRimA: [0.00, 0.94, 1.00],
    bodyRimB: [0.82, 0.97, 1.00],
    bodyScanCol: [0.42, 0.98, 1.00],
    bodySpec: [0.85, 0.98, 1.00],
    bodyWire: 0x00d8f0,
    bodyWireOpacity: 0.024,
    bodyPtColor: [0.45, 0.96, 1.00],
    // Active meridian & flow (superconducting electric cyan-gold contrast)
    activeMain: [0.08, 0.92, 1.00],
    activeHot: [0.92, 1.00, 1.00],
    activeGlow: [0.00, 0.72, 0.92],
    bridgeCol: [1.00, 0.80, 0.34],
    acuColor: [1.00, 0.84, 0.38],
    acuSelected: [0.88, 1.00, 1.00],
    // Floor radar / pedestal accents
    floorA: [0.00, 0.78, 0.92],
    floorB: [0.96, 0.78, 0.36],
    // 3D Gimbal & dial tokens (used by widget/fallback)
    dialGold: [0.06, 0.92, 1.00],
    dialSec: [0.96, 0.78, 0.36],
    dialRingTint: [0.16, 0.68, 0.82],
    dialOrbFill: ["#04121c", "#092131", "#1d5c78"],
    dialOrbActive: ["#062d38", "#0c566b", "#00f0ff"],
    dialStroke: "#48c9e0",
    dialStrokeActive: "#70f8ff",
    dialText: "#e6fbff",
    dialTextActive: "#ffffff",
    dialSub: "#79b8c8",
    dialSubActive: "#9ff8ff",
    dialTagBg: "rgba(4, 18, 28, 0.86)",
    dialTagStroke: "#00e5ff",
    // Post-processing
    bloomStrength: 0.44,
    bloomRadius: 0.34,
    bloomThreshold: 0.76,
    vignetteStrength: 0.34,
    grainAmount: 0.012,
  },

  bronze: {
    id: "bronze",
    label: "鎏金铜人",
    shortLabel: "铜人",
    glyph: "鼎",
    subtitle: "IMPERIAL BRONZE",
    bgHex: "#080604",
    bgStyle: 1, // Museum velvet spotlight darkroom (zero sci-fi stars!)
    // Warm museum obsidian-velvet backdrop
    nebBaseA: [0.014, 0.010, 0.008],
    nebBaseB: [0.048, 0.036, 0.022],
    nebCloudA: [0.18, 0.13, 0.07],
    nebCloudB: [0.28, 0.20, 0.10],
    nebAccent: [0.52, 0.36, 0.15],
    nebTint: [0.96, 0.86, 0.68],
    nebIntensity: 0.56,
    nebStarStrength: 0.0,
    // Solid PBR patinated obsidian-bronze sculpture palette (oily-rich museum bronze + molten gold contrast)
    bodyCoreA: [0.056, 0.042, 0.026],
    bodyCoreB: [0.132, 0.098, 0.058],
    bodyContour: [0.82, 0.62, 0.26],
    bodyRimA: [0.92, 0.70, 0.32],
    bodyRimB: [1.00, 0.88, 0.54],
    bodyScanCol: [0.98, 0.76, 0.30],
    bodySpec: [1.00, 0.90, 0.62],
    bodyWire: 0x9c7b42,
    bodyWireOpacity: 0.0,
    bodyPtColor: [0.96, 0.82, 0.48],
    // Molten imperial gold inlaid meridians
    activeMain: [1.00, 0.68, 0.12],
    activeHot: [1.00, 0.96, 0.76],
    activeGlow: [1.00, 0.52, 0.06],
    bridgeCol: [0.96, 0.40, 0.24],
    acuColor: [1.00, 0.84, 0.40],
    acuSelected: [1.00, 0.96, 0.84],
    // Bagua sundial bronze pedestal
    floorA: [0.56, 0.42, 0.20],
    floorB: [0.98, 0.76, 0.30],
    // Dial tokens (widget/fallback)
    dialGold: [0.98, 0.74, 0.26],
    dialSec: [0.84, 0.36, 0.24],
    dialRingTint: [0.64, 0.50, 0.28],
    dialOrbFill: ["#14100b", "#241c13", "#685130"],
    dialOrbActive: ["#3b2508", "#6d450e", "#f6c453"],
    dialStroke: "#b89658",
    dialStrokeActive: "#ffd97d",
    dialText: "#f6ecd8",
    dialTextActive: "#fff8e6",
    dialSub: "#bfa882",
    dialSubActive: "#ffe4a3",
    dialTagBg: "rgba(22, 16, 10, 0.90)",
    dialTagStroke: "#e4b655",
    // Restrained warm gallery bloom so solid bronze skin stays tactile and metallic
    bloomStrength: 0.34,
    bloomRadius: 0.30,
    bloomThreshold: 0.82,
    vignetteStrength: 0.42,
    grainAmount: 0.016,
  },

  quantum: {
    id: "quantum",
    label: "灵枢星脉",
    shortLabel: "星脉",
    glyph: "✦",
    subtitle: "QUANTUM STAR-BODY",
    bgHex: "#03040e",
    bgStyle: 2, // Deep cosmic aurora nebula + crisp starfield
    // Deep obsidian cosmos + aurora cyan-violet silk
    nebBaseA: [0.006, 0.008, 0.028],
    nebBaseB: [0.016, 0.022, 0.068],
    nebCloudA: [0.05, 0.26, 0.44],
    nebCloudB: [0.22, 0.12, 0.52],
    nebAccent: [0.12, 0.72, 0.76],
    nebTint: [0.82, 0.92, 1.00],
    nebIntensity: 1.05,
    nebStarStrength: 0.92,
    // Stardust particle body palette (cyan-violet ethereal lifeform)
    bodyCoreA: [0.10, 0.36, 0.68],
    bodyCoreB: [0.46, 0.32, 0.92],
    bodyContour: [0.28, 0.94, 0.92],
    bodyRimA: [0.30, 0.94, 0.96],
    bodyRimB: [0.74, 0.56, 1.00],
    bodyScanCol: [0.46, 1.00, 0.94],
    bodySpec: [0.92, 0.98, 1.00],
    bodyWire: 0x6288f0,
    bodyWireOpacity: 0.028,
    bodyPtColor: [0.56, 0.92, 1.00],
    // Ionized aurora meridian + golden-violet stardust resonance
    activeMain: [0.28, 0.96, 0.90],
    activeHot: [0.94, 1.00, 1.00],
    activeGlow: [0.48, 0.42, 1.00],
    bridgeCol: [0.82, 0.62, 1.00],
    acuColor: [0.64, 0.98, 1.00],
    acuSelected: [1.00, 0.96, 0.86],
    // Subtle cosmic floor ripple
    floorA: [0.24, 0.46, 0.92],
    floorB: [0.32, 0.96, 0.88],
    // Cosmic stardust dial ring (re-tuned aurora violet-cyan!)
    dialGold: [0.34, 0.96, 0.90],
    dialSec: [0.72, 0.56, 1.00],
    dialRingTint: [0.36, 0.58, 0.98],
    dialOrbFill: ["#081028", "#101c42", "#3a4c9c"],
    dialOrbActive: ["#0c2f3b", "#18586b", "#52f5e6"],
    dialStroke: "#86b4f8",
    dialStrokeActive: "#6efaf0",
    dialText: "#eef6ff",
    dialTextActive: "#ffffff",
    dialSub: "#94b4dc",
    dialSubActive: "#9bfcf4",
    dialTagBg: "rgba(10, 16, 38, 0.82)",
    dialTagStroke: "#58f2e4",
    // Luminous cosmic gallery bloom
    bloomStrength: 0.46,
    bloomRadius: 0.38,
    bloomThreshold: 0.74,
    vignetteStrength: 0.32,
    grainAmount: 0.012,
  },
};

export const THEMES = WORLDS;

export function getWorld(id) {
  return WORLDS[resolveWorldId(id)];
}

export function getTheme(id) {
  return getWorld(id);
}
