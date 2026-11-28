// Three calibrated Oriental aesthetics:
// 1. jade   (玄金琉璃) — Default flagship: celadon nephrite jade SSS body + molten imperial gold
// 2. ink    (宣纸水墨) — Dark xuan-paper charcoal + porcelain ink-wash body + cinnabar vermilion
// 3. aurora (极光星枢) — Deep cosmic obsidian + glacial crystal body + ionized cyan-teal

export const THEME_ORDER = ["jade", "ink", "aurora"];

export const THEMES = {
  jade: {
    id: "jade",
    label: "玄金琉璃",
    shortLabel: "琉璃",
    bgHex: "#04080e",
    // Nebula baker palette (restrained nocturnal teal + gilded dust)
    nebBaseA: [0.008, 0.018, 0.028],
    nebBaseB: [0.014, 0.042, 0.056],
    nebCloudA: [0.04, 0.24, 0.28],
    nebCloudB: [0.10, 0.36, 0.34],
    nebAccent: [0.68, 0.48, 0.18],
    nebTint: [0.85, 0.94, 0.92],
    nebIntensity: 0.92,
    nebPaperGrain: 0.0,
    // Body SSS jade material
    bodyDeepA: [0.015, 0.085, 0.105],
    bodyDeepB: [0.035, 0.145, 0.155],
    bodyJade: [0.16, 0.48, 0.44],
    bodyRimA: [0.46, 0.84, 0.78],
    bodyRimB: [0.96, 0.84, 0.56],
    bodySpec: [0.96, 0.94, 0.82],
    bodyInner: [0.08, 0.26, 0.24],
    bodyWire: 0x54bda8,
    bodyWireOpacity: 0.014,
    bodyPtColor: [0.76, 0.94, 0.86],
    bodyMaxBright: 0.62,
    // Active meridian & flow
    activeMain: [0.96, 0.72, 0.28],
    activeHot: [1.0, 0.94, 0.74],
    activeGlow: [0.95, 0.66, 0.22],
    acuColor: [1.0, 0.86, 0.52],
    acuSelected: [1.0, 0.96, 0.82],
    // Floor astrolabe
    floorA: [0.18, 0.58, 0.54],
    floorB: [0.94, 0.76, 0.40],
    // Dial colors
    dialGold: [0.98, 0.76, 0.34],
    dialSec: [0.45, 0.90, 0.82],
    dialRingTint: [0.36, 0.70, 0.68],
    dialOrbFill: ["#08161d", "#0c2229", "#28585a"],
    dialOrbActive: ["#36240a", "#5c3d10", "#f0c869"],
    dialStroke: "#8cd4c8",
    dialStrokeActive: "#f5d482",
    dialText: "#ecf6f2",
    dialTextActive: "#fff4d4",
    dialSub: "#9ec4bc",
    dialSubActive: "#f5dc9b",
    dialTagBg: "rgba(18, 22, 16, 0.76)",
    dialTagStroke: "#e8c26b",
    // Post-processing (restrained bloom threshold prevents face/hand blowouts)
    bloomStrength: 0.42,
    bloomRadius: 0.34,
    bloomThreshold: 0.78,
    vignetteStrength: 0.34,
    grainAmount: 0.015,
  },

  ink: {
    id: "ink",
    label: "宣纸水墨",
    shortLabel: "水墨",
    bgHex: "#0b0d11",
    // Deep Huizhou-ink / black-gold Xuan paper ground (museum-grade contrast)
    nebBaseA: [0.016, 0.020, 0.028],
    nebBaseB: [0.042, 0.046, 0.056],
    nebCloudA: [0.09, 0.10, 0.12],
    nebCloudB: [0.15, 0.15, 0.16],
    nebAccent: [0.36, 0.11, 0.10],
    nebTint: [0.92, 0.89, 0.84],
    nebIntensity: 0.42,
    nebPaperGrain: 1.0,
    // Luminous white porcelain & sumi-e translucent body
    bodyDeepA: [0.07, 0.075, 0.082],
    bodyDeepB: [0.16, 0.165, 0.170],
    bodyJade: [0.46, 0.47, 0.45],
    bodyRimA: [0.88, 0.86, 0.80],
    bodyRimB: [0.94, 0.56, 0.48],
    bodySpec: [1.0, 0.98, 0.94],
    bodyInner: [0.18, 0.18, 0.17],
    bodyWire: 0xaab0b6,
    bodyWireOpacity: 0.011,
    bodyPtColor: [0.88, 0.86, 0.80],
    bodyMaxBright: 0.56,
    // Pure cinnabar vermilion active meridian (纯正朱砂红 #e03c31)
    activeMain: [0.92, 0.24, 0.19],
    activeHot: [1.0, 0.64, 0.48],
    activeGlow: [0.84, 0.20, 0.15],
    acuColor: [0.96, 0.34, 0.26],
    acuSelected: [1.0, 0.86, 0.74],
    // Floor astrolabe
    floorA: [0.56, 0.54, 0.50],
    floorB: [0.88, 0.26, 0.20],
    // Dial colors
    dialGold: [0.92, 0.28, 0.22],
    dialSec: [0.84, 0.80, 0.72],
    dialRingTint: [0.64, 0.62, 0.58],
    dialOrbFill: ["#121419", "#1b1e25", "#4c4f56"],
    dialOrbActive: ["#380e0c", "#641914", "#e44b3d"],
    dialStroke: "#aaa498",
    dialStrokeActive: "#f26452",
    dialText: "#f0eadc",
    dialTextActive: "#fff3e8",
    dialSub: "#aba598",
    dialSubActive: "#f5b1a6",
    dialTagBg: "rgba(24, 13, 13, 0.86)",
    dialTagStroke: "#e0483a",
    // Post-processing (restrained for ink elegance)
    bloomStrength: 0.36,
    bloomRadius: 0.32,
    bloomThreshold: 0.80,
    vignetteStrength: 0.38,
    grainAmount: 0.020,
  },

  aurora: {
    id: "aurora",
    label: "极光星枢",
    shortLabel: "极光",
    bgHex: "#040610",
    // Deep abyssal starfield with subtle arctic aurora veil
    nebBaseA: [0.006, 0.010, 0.032],
    nebBaseB: [0.014, 0.028, 0.072],
    nebCloudA: [0.04, 0.26, 0.44],
    nebCloudB: [0.16, 0.14, 0.48],
    nebAccent: [0.08, 0.62, 0.64],
    nebTint: [0.80, 0.92, 1.0],
    nebIntensity: 1.0,
    nebPaperGrain: 0.0,
    // Glacial crystal holographic body
    bodyDeepA: [0.01, 0.06, 0.18],
    bodyDeepB: [0.03, 0.14, 0.30],
    bodyJade: [0.12, 0.46, 0.62],
    bodyRimA: [0.32, 0.84, 0.96],
    bodyRimB: [0.68, 0.88, 1.0],
    bodySpec: [0.88, 0.98, 1.0],
    bodyInner: [0.04, 0.18, 0.30],
    bodyWire: 0x3ec6f0,
    bodyWireOpacity: 0.020,
    bodyPtColor: [0.62, 0.94, 1.0],
    bodyMaxBright: 0.60,
    // Ionized cyan-teal active meridian
    activeMain: [0.22, 0.92, 0.84],
    activeHot: [0.84, 1.0, 0.98],
    activeGlow: [0.16, 0.82, 0.88],
    acuColor: [0.46, 0.98, 0.92],
    acuSelected: [0.92, 1.0, 1.0],
    // Floor astrolabe
    floorA: [0.16, 0.56, 0.86],
    floorB: [0.30, 0.92, 0.84],
    // Dial colors
    dialGold: [0.28, 0.94, 0.86],
    dialSec: [0.62, 0.82, 1.0],
    dialRingTint: [0.34, 0.66, 0.96],
    dialOrbFill: ["#09122b", "#0e1d40", "#2d5594"],
    dialOrbActive: ["#082c34", "#0e4d58", "#48ecd8"],
    dialStroke: "#8cc8f5",
    dialStrokeActive: "#5ef2e2",
    dialText: "#ebf6ff",
    dialTextActive: "#e8fffe",
    dialSub: "#94bad8",
    dialSubActive: "#98f7ec",
    dialTagBg: "rgba(8, 26, 36, 0.78)",
    dialTagStroke: "#48e6d6",
    // Post-processing (crisp glacial highlights, zero face/palm whiteout)
    bloomStrength: 0.40,
    bloomRadius: 0.34,
    bloomThreshold: 0.80,
    vignetteStrength: 0.36,
    grainAmount: 0.015,
  },
};

export function getTheme(id) {
  return THEMES[id] || THEMES.jade;
}
