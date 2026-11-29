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
    // Body shader palette (CyberScanShell: calm deep-sea cyan-obsidian stage ~18% subdued so gold meridian pops!)
    bodyCoreA: [0.010, 0.026, 0.044],
    bodyCoreB: [0.018, 0.056, 0.082],
    bodyContour: [0.00, 0.72, 0.86],
    bodyRimA: [0.00, 0.78, 0.90],
    bodyRimB: [0.68, 0.88, 0.96],
    bodyScanCol: [0.34, 0.84, 0.94],
    bodySpec: [0.74, 0.90, 0.96],
    bodyWire: 0x00b8d4,
    bodyWireOpacity: 0.018,
    bodyPtColor: [0.38, 0.86, 0.96],
    // Active meridian: 180° complementary blazing molten amber / plasma gold (10x contrast on cyan shell!)
    activeMain: [1.00, 0.72, 0.06],
    activeHot: [1.00, 0.97, 0.80],
    activeGlow: [1.00, 0.42, 0.02],
    bridgeCol: [1.00, 0.58, 0.14],
    acuColor: [1.00, 0.84, 0.28],
    acuSelected: [1.00, 0.98, 0.82],
    // Floor radar / pedestal accents
    floorA: [0.00, 0.72, 0.88],
    floorB: [1.00, 0.74, 0.16],
    // 3D Gimbal & dial tokens
    dialGold: [1.00, 0.76, 0.14],
    dialSec: [0.06, 0.88, 0.98],
    dialRingTint: [0.16, 0.64, 0.80],
    dialOrbFill: ["#04121c", "#092131", "#1d5c78"],
    dialOrbActive: ["#362204", "#6e4608", "#ffb81c"],
    dialStroke: "#48c9e0",
    dialStrokeActive: "#ffd452",
    dialText: "#e6fbff",
    dialTextActive: "#fff9e6",
    dialSub: "#79b8c8",
    dialSubActive: "#ffe28a",
    dialTagBg: "rgba(4, 18, 28, 0.86)",
    dialTagStroke: "#ffb81c",
    // Post-processing (sweet spot: gold meridian blooms luxuriously while calm cyan contours stay razor-crisp)
    bloomStrength: 0.48,
    bloomRadius: 0.36,
    bloomThreshold: 0.72,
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
    // Solid PBR patinated obsidian-bronze sculpture palette (deep restrained cool-antique dark bronze -> 0 competition with cinnabar-gold!)
    bodyCoreA: [0.024, 0.022, 0.019],
    bodyCoreB: [0.062, 0.054, 0.043],
    bodyContour: [0.62, 0.48, 0.24],
    bodyRimA: [0.56, 0.44, 0.24],
    bodyRimB: [0.72, 0.58, 0.34],
    bodyScanCol: [0.96, 0.74, 0.28],
    bodySpec: [0.78, 0.68, 0.50],
    bodyWire: 0x9c7b42,
    bodyWireOpacity: 0.0,
    bodyPtColor: [0.96, 0.82, 0.48],
    // Active meridian: Pure Forbidden-City Cinnabar Vermilion lacquer bed (#F5221D) + blazing 24K molten gold core!
    activeMain: [1.00, 0.82, 0.16],
    activeHot: [1.00, 0.99, 0.90],
    activeGlow: [0.97, 0.13, 0.07],
    bridgeCol: [0.98, 0.20, 0.10],
    acuColor: [1.00, 0.86, 0.26],
    acuSelected: [1.00, 0.99, 0.88],
    // Bagua sundial bronze pedestal
    floorA: [0.54, 0.40, 0.19],
    floorB: [0.96, 0.74, 0.28],
    // Dial tokens (widget/fallback)
    dialGold: [1.00, 0.78, 0.20],
    dialSec: [0.96, 0.16, 0.10],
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
    // Warm museum bloom calibrated so dark bronze stays crisp while cinnabar-red + 24K gold meridian blazes!
    bloomStrength: 0.40,
    bloomRadius: 0.32,
    bloomThreshold: 0.76,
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
    // Deep obsidian cosmos (subdued backdrop so the luminous ice-cyan astral body pops 100%!)
    nebBaseA: [0.005, 0.007, 0.022],
    nebBaseB: [0.012, 0.018, 0.052],
    nebCloudA: [0.04, 0.22, 0.38],
    nebCloudB: [0.18, 0.10, 0.44],
    nebAccent: [0.10, 0.62, 0.68],
    nebTint: [0.78, 0.90, 1.00],
    nebIntensity: 0.56,
    nebStarStrength: 0.72,
    // Four-layer Galactic Astral Spirit palette (bright high-luminance ice-cyan & silver-blue star-diamonds)
    bodyCoreA: [0.027, 0.094, 0.220],
    bodyCoreB: [0.059, 0.180, 0.400],
    bodyContour: [0.39, 0.93, 1.00],
    bodyRimA: [0.46, 0.88, 1.00],
    bodyRimB: [0.78, 0.94, 1.00],
    bodyScanCol: [1.00, 0.78, 0.22],
    bodySpec: [0.88, 0.96, 1.00],
    bodyWire: 0x4cbfff,
    bodyWireOpacity: 0.055,
    bodyPtColor: [0.62, 0.92, 1.00],
    // Active meridian: 180° fire-vs-ice blazing phoenix-gold core + ember-orange warm halo!
    activeMain: [1.00, 0.72, 0.05],
    activeHot: [1.00, 0.95, 0.72],
    activeGlow: [1.00, 0.30, 0.02],
    bridgeCol: [1.00, 0.56, 0.14],
    acuColor: [1.00, 0.84, 0.28],
    acuSelected: [1.00, 0.98, 0.86],
    // Subtle cosmic floor ripple
    floorA: [0.24, 0.42, 0.90],
    floorB: [1.00, 0.72, 0.24],
    // Cosmic stardust dial ring (harmonized sapphire-violet ring + golden active shichen highlight!)
    dialGold: [1.00, 0.76, 0.18],
    dialSec: [0.74, 0.54, 1.00],
    dialRingTint: [0.34, 0.54, 0.96],
    dialOrbFill: ["#081028", "#101c42", "#3a4c9c"],
    dialOrbActive: ["#3a2408", "#6d4610", "#ffbf36"],
    dialStroke: "#86b4f8",
    dialStrokeActive: "#ffd66b",
    dialText: "#eef6ff",
    dialTextActive: "#fff9e8",
    dialSub: "#94b4dc",
    dialSubActive: "#ffe296",
    dialTagBg: "rgba(10, 16, 38, 0.84)",
    dialTagStroke: "#ffbf36",
    // Luminous cosmic gallery bloom (calibrated so sapphire star-body stays crisp while golden meridian blazes!)
    bloomStrength: 0.40,
    bloomRadius: 0.34,
    bloomThreshold: 0.80,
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
