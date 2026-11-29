/**
 * v0.3.0 Meridian Anatomical Flow Verification, Global Arc-Length Topology Stitching,
 * Organ Qi-Sea Metadata, Smart Viewing Angles, and 12-Meridian Handoff Definitions.
 *
 * Strictly adheres to 《灵枢·经脉》 physiological circulation:
 * - Hand Yin  (LU, PC, HT): Chest -> Hand
 * - Hand Yang (LI, TE, SI): Hand  -> Head
 * - Foot Yang (ST, GB, BL): Head  -> Foot
 * - Foot Yin  (SP, LR, KI): Foot  -> Abdomen/Chest
 */

export const CYCLE_DURATION = 8.0; // seconds per full 4-beat guided qi cycle

// Beat boundaries within normalized cycle u ∈ [0, 1)
export const BEATS = {
  ORIGIN_END: 0.14,   // Beat 1: 0.00 -> 0.14 Organ Qi-Sea awakening & internal duct delivery
  FLOW_END: 0.78,     // Beat 2: 0.14 -> 0.78 Primary Qi Surge comet along global arc-length [0 -> 1]
  END_HOLD: 0.84,     // Beat 3: 0.78 -> 0.84 Terminal acupoint resonance
  // Beat 4: 0.84 -> 1.00 Handoff qi-bridge to next shichen meridian's start acupoint
};

export const MERIDIAN_META = {
  GB: {
    group: "foot-yang",
    shortDir: "头走足",
    organName: "胆腑",
    jiao: "中焦",
    organPos: [-0.45, 10.35, 0.24],
    startCode: "GB1",
    startName: "瞳子髎",
    endCode: "GB44",
    endName: "足窍阴",
    nextKey: "LR",
    handoffType: "surface",
    optimalYawDeg: -55,
  },
  LR: {
    group: "foot-yin",
    shortDir: "足走腹胸",
    organName: "肝脏",
    jiao: "中焦",
    organPos: [-0.55, 10.75, 0.18],
    startCode: "LR1",
    startName: "大敦",
    endCode: "LR14",
    endName: "期门",
    nextKey: "LU",
    handoffType: "internal",
    optimalYawDeg: -18,
  },
  LU: {
    group: "hand-yin",
    shortDir: "胸走手",
    organName: "肺脏",
    jiao: "上焦",
    organPos: [0.0, 12.45, 0.15],
    startCode: "LU1",
    startName: "中府",
    endCode: "LU11",
    endName: "少商",
    nextKey: "LI",
    handoffType: "surface",
    optimalYawDeg: -18,
  },
  LI: {
    group: "hand-yang",
    shortDir: "手走头",
    organName: "大肠",
    jiao: "下焦",
    organPos: [0.0, 9.25, 0.18],
    startCode: "LI1",
    startName: "商阳",
    endCode: "LI20",
    endName: "迎香",
    nextKey: "ST",
    handoffType: "surface",
    optimalYawDeg: -38,
  },
  ST: {
    group: "foot-yang",
    shortDir: "头走足",
    organName: "胃腑",
    jiao: "中焦",
    organPos: [0.18, 10.65, 0.26],
    startCode: "ST1",
    startName: "承泣",
    endCode: "ST45",
    endName: "厉兑",
    nextKey: "SP",
    handoffType: "surface",
    optimalYawDeg: -18,
  },
  SP: {
    group: "foot-yin",
    shortDir: "足走腹胸",
    organName: "脾脏",
    jiao: "中焦",
    organPos: [0.55, 10.55, 0.12],
    startCode: "SP1",
    startName: "隐白",
    endCode: "SP21",
    endName: "大包",
    nextKey: "HT",
    handoffType: "internal",
    optimalYawDeg: -18,
  },
  HT: {
    group: "hand-yin",
    shortDir: "胸走手",
    organName: "心君",
    jiao: "上焦",
    organPos: [0.14, 12.05, 0.22],
    startCode: "HT1",
    startName: "极泉",
    endCode: "HT9",
    endName: "少冲",
    nextKey: "SI",
    handoffType: "surface",
    optimalYawDeg: -18,
  },
  SI: {
    group: "hand-yang",
    shortDir: "手走头",
    organName: "小肠",
    jiao: "下焦",
    organPos: [0.0, 9.45, 0.22],
    startCode: "SI1",
    startName: "少泽",
    endCode: "SI19",
    endName: "听宫",
    nextKey: "BL",
    handoffType: "surface",
    optimalYawDeg: -38,
  },
  BL: {
    group: "foot-yang",
    shortDir: "头走足",
    organName: "膀胱",
    jiao: "下焦",
    organPos: [0.0, 8.75, 0.12],
    startCode: "BL1",
    startName: "睛明",
    endCode: "BL67",
    endName: "至阴",
    nextKey: "KI",
    handoffType: "surface",
    optimalYawDeg: 158,
  },
  KI: {
    group: "foot-yin",
    shortDir: "足走腹胸",
    organName: "命门肾府",
    jiao: "下焦",
    organPos: [0.0, 9.85, -0.32],
    startCode: "KI1",
    startName: "涌泉",
    endCode: "KI27",
    endName: "俞府",
    nextKey: "PC",
    handoffType: "internal",
    optimalYawDeg: -18,
  },
  PC: {
    group: "hand-yin",
    shortDir: "胸走手",
    organName: "心包络",
    jiao: "上焦",
    organPos: [0.0, 12.05, 0.28],
    startCode: "PC1",
    startName: "天池",
    endCode: "PC9",
    endName: "中冲",
    nextKey: "TE",
    handoffType: "surface",
    optimalYawDeg: -18,
  },
  TE: {
    group: "hand-yang",
    shortDir: "手走头",
    organName: "三焦",
    jiao: "三焦",
    organPos: [0.0, 10.95, 0.16],
    startCode: "TE1",
    startName: "关冲",
    endCode: "TE23",
    endName: "丝竹空",
    nextKey: "GB",
    handoffType: "surface",
    optimalYawDeg: -55,
  },
};

function dist3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function polylineLength(pts) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += dist3(pts[i - 1], pts[i]);
  return len;
}

function closestFractionOnPolyline(pts, p) {
  if (!pts.length) return 0;
  let bestI = 0;
  let bestD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = dist3(pts[i], p);
    if (d < bestD) {
      bestD = d;
      bestI = i;
    }
  }
  const total = polylineLength(pts) || 1;
  let acc = 0;
  for (let i = 1; i <= bestI; i++) acc += dist3(pts[i - 1], pts[i]);
  return Math.max(0, Math.min(1, acc / total));
}

/**
 * Verifies a segment's vertex order against classical physiological flow direction.
 * Checks own-meridian acupoint ordinal progression first; falls back to anatomical axis rule.
 * Reverses pts if inverted so 100% of segments across all 12 meridians flow strictly forward.
 */
export function verifyAndNormalizeSegment(key, rawSeg) {
  const meta = MERIDIAN_META[key];
  let pts = (rawSeg.pts || []).map((p) => [p[0], p[1], p[2]]);
  const anchors = (rawSeg.anchors || []).map((a) => ({ code: a.code, p: [a.p[0], a.p[1], a.p[2]] }));
  let reversed = false;

  if (pts.length >= 2) {
    // 1) Primary test: linear correlation between arc-length fraction and own-meridian acupoint number
    const own = [];
    for (const a of anchors) {
      if (a.code && a.code.startsWith(key)) {
        const num = parseInt(a.code.slice(key.length), 10);
        if (Number.isFinite(num)) {
          own.push({ num, t: closestFractionOnPolyline(pts, a.p) });
        }
      }
    }

    if (own.length >= 2) {
      // Compare first vs last own acupoint ordinal along polyline
      const meanT = own.reduce((s, x) => s + x.t, 0) / own.length;
      const meanN = own.reduce((s, x) => s + x.num, 0) / own.length;
      let cov = 0;
      for (const x of own) cov += (x.t - meanT) * (x.num - meanN);
      if (cov < -1e-4) {
        pts = pts.reverse();
        reversed = true;
      }
    } else if (meta) {
      // 2) Fallback anatomical axis test
      const s0 = pts[0];
      const s1 = pts[pts.length - 1];
      let wrong = false;
      if (meta.group === "hand-yin") {
        // Chest -> Hand: radial distance from midline increases & Y drops
        wrong = Math.abs(s1[0]) < Math.abs(s0[0]) && s1[1] > s0[1];
      } else if (meta.group === "hand-yang") {
        // Hand -> Head: Y increases
        wrong = s1[1] < s0[1] - 0.5;
      } else if (meta.group === "foot-yang") {
        // Head -> Foot: Y decreases
        wrong = s1[1] > s0[1] + 0.5;
      } else if (meta.group === "foot-yin") {
        // Foot -> Abdomen/Chest: Y increases
        wrong = s1[1] < s0[1] - 0.5;
      }
      if (wrong) {
        pts = pts.reverse();
        reversed = true;
      }
    }
  }

  return { pts, anchors, reversed, len: polylineLength(pts) };
}

/**
 * Computes unified Global Arc-Length intervals [uStart, uEnd] ⊂ [0, 1] for every segment of a meridian.
 * Bilateral pairs (even = +X left body, odd = -X right body) receive identical intervals so both
 * sides surge in mirror synchrony. Branches (BL double dorsal line, ST temporal branch, GB hip loop)
 * split smoothly at their true anatomical bifurcation phase uBranch.
 */
export function buildMeridianTopology(key, rawSegs) {
  const normalized = rawSegs.map((s) => verifyAndNormalizeSegment(key, s));
  const pairCount = Math.ceil(normalized.length / 2);
  const pairLens = [];
  for (let p = 0; p < pairCount; p++) {
    const a = normalized[p * 2];
    const b = normalized[p * 2 + 1];
    pairLens.push(b ? (a.len + b.len) * 0.5 : a.len);
  }

  // Pair intervals: { uStart, uEnd, arcOffset, isBranch }
  const pairIntervals = [];

  if (pairCount === 1) {
    pairIntervals.push({ uStart: 0.0, uEnd: 1.0, arcOffset: 0.0, isBranch: false });
  } else if (key === "ST" && pairCount === 2) {
    // ST: pair 0 is ST1 -> ST5 (jaw) -> ST8 (temporal branch); pair 1 branches at ST5 down to ST45
    const seg0 = normalized[0];
    const st5Anchor = seg0.anchors.find((a) => a.code === "ST5");
    const tBranch0 = st5Anchor ? closestFractionOnPolyline(seg0.pts, st5Anchor.p) : 0.37;
    const dToBranch = pairLens[0] * tBranch0;
    const totalMain = dToBranch + pairLens[1];
    const uBranch = dToBranch / totalMain;
    pairIntervals.push({
      uStart: 0.0,
      uEnd: Math.min(0.45, pairLens[0] / totalMain),
      arcOffset: 0.0,
      isBranch: false,
    });
    pairIntervals.push({
      uStart: uBranch,
      uEnd: 1.0,
      arcOffset: dToBranch,
      isBranch: false,
    });
  } else if (key === "BL" && pairCount === 4) {
    // BL: pair 0 (BL1->BL6), pair 1 (BL6->BL40 inner back), pair 2 (BL41->BL40 outer back parallel!), pair 3 (BL40->BL67)
    const seg1 = normalized[2];
    const bl11 = seg1.anchors.find((a) => a.code === "BL11");
    const tBl11 = bl11 ? closestFractionOnPolyline(seg1.pts, bl11.p) : 0.23;
    const totalMain = pairLens[0] + pairLens[1] + pairLens[3];
    const u0End = pairLens[0] / totalMain;
    const u1End = (pairLens[0] + pairLens[1]) / totalMain;
    const uOuterStart = u0End + tBl11 * (u1End - u0End);

    pairIntervals.push({ uStart: 0.0, uEnd: u0End, arcOffset: 0.0, isBranch: false });
    pairIntervals.push({ uStart: u0End, uEnd: u1End, arcOffset: pairLens[0], isBranch: false });
    // Outer dorsal paraspinal line flows synchronously alongside inner dorsal line and reunites at BL40!
    pairIntervals.push({
      uStart: uOuterStart,
      uEnd: u1End,
      arcOffset: pairLens[0] + tBl11 * pairLens[1],
      isBranch: true,
    });
    pairIntervals.push({ uStart: u1End, uEnd: 1.0, arcOffset: pairLens[0] + pairLens[1], isBranch: false });
  } else if (key === "GB" && pairCount === 7) {
    // GB: main chain is pairs 0,1,2,3,4,6; pair 5 (GB29->GB30->GB31) is parallel hip loop merging at GB31 on pair 6
    const mainOrder = [0, 1, 2, 3, 4, 6];
    const totalMain = mainOrder.reduce((s, p) => s + pairLens[p], 0);
    let accLen = 0;
    for (let i = 0; i < pairCount; i++) pairIntervals.push(null);
    for (const p of mainOrder) {
      const uStart = accLen / totalMain;
      const uEnd = (accLen + pairLens[p]) / totalMain;
      pairIntervals[p] = { uStart, uEnd, arcOffset: accLen, isBranch: false };
      accLen += pairLens[p];
    }
    const seg6 = normalized[12];
    const gb31 = seg6.anchors.find((a) => a.code === "GB31");
    const tGb31 = gb31 ? closestFractionOnPolyline(seg6.pts, gb31.p) : 0.26;
    const p6 = pairIntervals[6];
    pairIntervals[5] = {
      uStart: p6.uStart,
      uEnd: p6.uStart + tGb31 * (p6.uEnd - p6.uStart),
      arcOffset: p6.arcOffset,
      isBranch: true,
    };
  } else {
    // Sequential multi-pair chain (LI, SI, TE, etc.)
    const total = pairLens.reduce((s, l) => s + l, 0) || 1;
    let acc = 0;
    for (let p = 0; p < pairCount; p++) {
      const uStart = acc / total;
      const uEnd = (acc + pairLens[p]) / total;
      pairIntervals.push({ uStart, uEnd, arcOffset: acc, isBranch: false });
      acc += pairLens[p];
    }
  }

  let reversedCount = 0;
  const segs = normalized.map((s, idx) => {
    if (s.reversed) reversedCount++;
    const pairIdx = Math.floor(idx / 2);
    const iv = pairIntervals[pairIdx] || { uStart: 0, uEnd: 1, arcOffset: 0, isBranch: false };
    const avgX = s.pts.reduce((acc, p) => acc + p[0], 0) / Math.max(1, s.pts.length);
    return {
      pts: s.pts,
      anchors: s.anchors,
      len: s.len,
      side: avgX >= 0 ? 1 : -1, // +1 = body left (+X), -1 = body right (-X)
      uStart: iv.uStart,
      uEnd: iv.uEnd,
      arcOffset: iv.arcOffset,
      isBranch: iv.isBranch,
      reversed: s.reversed,
    };
  });

  return {
    key,
    meta: MERIDIAN_META[key],
    segs,
    reversedCount,
    totalSegs: segs.length,
  };
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Anatomical variable radius for subcutaneous jade meridian vessels:
 * - Torso / abdomen / upper thigh main trunk: warm & substantial (~0.016)
 * - Forearms / calves: gracefully tapered (~0.0115)
 * - Wrists / hands / fingers, ankles / feet / toes, head / face: delicate gossamer filament (~0.0062)
 */
export function anatomicalRadiusAt(pos) {
  const ax = Math.abs(pos.x);
  const y = pos.y;

  // Head & face taper (y > 13.6)
  const headMask = smoothstep(13.3, 14.5, y);
  // Distal hand / wrist / finger taper (|x| > 2.45 and y < 9.2)
  const handMask = smoothstep(2.35, 3.25, ax) * (1.0 - smoothstep(8.2, 10.4, y));
  // Forearm / elbow mid-taper (|x| > 1.85 and y in [8.0, 12.2])
  const armMask = smoothstep(1.75, 2.55, ax) * smoothstep(7.2, 8.6, y) * (1.0 - smoothstep(11.6, 13.0, y));
  // Lower leg / shin taper (y < 4.8) & foot / toe extreme taper (y < 1.35)
  const calfMask = 1.0 - smoothstep(2.4, 5.2, y);
  const footMask = 1.0 - smoothstep(0.55, 1.65, y);

  let r = 0.0162; // Trunk & thigh baseline
  r = r * (1.0 - armMask * 0.24);
  r = r * (1.0 - calfMask * 0.25);
  r = r * (1.0 - handMask * 0.54);
  r = r * (1.0 - footMask * 0.56);
  r = r * (1.0 - headMask * 0.58);

  return Math.max(0.0060, Math.min(0.0168, r));
}

/**
 * Per-vertex bloom attenuation for dense small-scale & multi-branch convergence regions
 * (face, fingers, toes, and Bladder sacral 4-line Eight-Liao zone) to prevent whiteout clipping.
 */
export function regionAttenAt(pos, meridianKey = null) {
  const ax = Math.abs(pos.x);
  const y = pos.y;
  const head = smoothstep(13.6, 14.8, y);
  const hand = smoothstep(2.65, 3.45, ax) * (1.0 - smoothstep(8.1, 9.6, y));
  const foot = 1.0 - smoothstep(0.45, 1.35, y);
  let dense = Math.max(head * 0.42, hand * 0.30, foot * 0.28);

  // Bladder (BL) lumbar-sacral Eight-Liao convergence: 4 parallel dorsal trunks pack tightly at y ∈ [7.0, 10.6]
  if (meridianKey === "BL") {
    const sacralY = smoothstep(6.8, 7.8, y) * (1.0 - smoothstep(9.4, 10.8, y));
    const sacralX = 1.0 - smoothstep(0.9, 1.65, ax);
    dense = Math.max(dense, sacralY * sacralX * 0.56);
  }
  return 1.0 - dense;
}

/**
 * Returns the 4-beat guided narrative state for the current normalized cycle u ∈ [0, 1).
 */
export function getBeatState(key, cycleU, ziwuMeridians) {
  const meta = MERIDIAN_META[key];
  const m = ziwuMeridians?.[key];
  const nextMeta = MERIDIAN_META[meta.nextKey];
  const nextM = ziwuMeridians?.[meta.nextKey];

  let beatIdx = 0;
  if (cycleU < BEATS.ORIGIN_END) beatIdx = 0;
  else if (cycleU < BEATS.FLOW_END) beatIdx = 1;
  else if (cycleU < BEATS.END_HOLD) beatIdx = 2;
  else beatIdx = 3;

  const cometU =
    cycleU < BEATS.ORIGIN_END
      ? 0.0
      : cycleU > BEATS.FLOW_END
      ? 1.0
      : (cycleU - BEATS.ORIGIN_END) / (BEATS.FLOW_END - BEATS.ORIGIN_END);

  return {
    beatIdx,
    cometU,
    steps: [
      `① 脏腑生发 · ${meta.organName}`,
      `② 循经流注 · ${meta.shortDir}`,
      `③ 气归止穴 · ${meta.endName}`,
      `④ 交经接气 ⇢ ${nextM ? nextM.short : meta.nextKey}${nextMeta.startName}`,
    ],
  };
}
