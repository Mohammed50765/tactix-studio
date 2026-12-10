import {
  BeatEndsTuple,
  SceneSchedule,
  getTotalDuration,
  resolveActiveCaptionChunk,
  resolveSceneWindow,
} from './beats';
import { Camera3D } from './camera3d';
import {
  BallVisual,
  Coord,
  Coord3D,
  CurvedArrowVisual,
  DashedLineVisual,
  MaydanFrameState,
  PassPreviewArcVisual,
  PolygonOverlay,
  SaveCardVisual,
  ShieldArcVisual,
  TokenVisual,
  TurfBadgeVisual,
  TurfZoneBoxVisual,
  VisionConeVisual,
} from './choreography';
import { PRESET_5V5_BEAT_ENDS, PRESET_5V5_SCENE_META } from './presets';

export type FiveVFiveRole = 'GK' | 'DEF' | 'RW' | 'LW' | 'ST';

export const GOLD_5V5_ROLES: readonly FiveVFiveRole[] = ['GK', 'DEF', 'RW', 'LW', 'ST'];

export const GOLD_5V5_ARABIC_LABELS: Record<FiveVFiveRole, string> = {
  GK: 'حارس',
  DEF: 'مدافع',
  RW: 'يمين',
  LW: 'يسار',
  ST: 'مهاجم',
};

const OPP_IDS: readonly string[] = ['O1', 'O2', 'O3', 'O4', 'O5'];
const CRIMSON_RIM_HEX = '#DC2626';

// Phase 5 (0.47–0.71 -> split at 0.63 -> localProgress = (0.63 - 0.47) / 0.24 = 0.6667)
const PHASE5_SPLIT_P = 0.667;
const PHASE5_PART_A_SUB = 'الجناحان يوسّعا الملعب، والمدافع يبني ويحمي الظهر';
const PHASE5_PART_B_SUB = 'المهاجم يسحب المدافع ليفتح العمق للجناح العكسي';

// Phase 6 (0.71–0.89 -> split at 0.76 -> localProgress = (0.76 - 0.71) / 0.18 = 0.2778)
const PHASE6_SPLIT_P = 0.278;
const PHASE6_PART_A_SUB = 'انقطعت والوسط بعيد؟ المدافع صار وحده!';
const PHASE6_PART_B_SUB = 'الأقرب يضغط، العكسي يغطّي العمق، والمدافع يؤخّر';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function lerpCoord(a: Coord, b: Coord, t: number): Coord {
  const k = clamp01(t);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function seg(p: number, start: number, end: number): number {
  if (end <= start) return p >= end ? 1 : 0;
  return clamp01((p - start) / (end - start));
}

function quadBezier(p0: Coord, p1: Coord, p2: Coord, t: number): Coord {
  const k = clamp01(t);
  const mt = 1 - k;
  return {
    x: mt * mt * p0.x + 2 * mt * k * p1.x + k * k * p2.x,
    y: mt * mt * p0.y + 2 * mt * k * p1.y + k * k * p2.y,
  };
}

function angleTo(from: Coord, to: Coord): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

function computeTrail(from: Coord, to: Coord, t: number, count = 4): Coord[] {
  const out: Coord[] = [];
  for (let i = 1; i <= count; i++) {
    const pt = clamp01(t - i * 0.045);
    if (pt < t) out.push(lerpCoord(from, to, pt));
  }
  return out;
}

function computeBallArcTrail(
  p0: Coord,
  p1: Coord,
  p2: Coord,
  t: number,
  maxZ: number,
  steps = 7
): Coord3D[] {
  const out: Coord3D[] = [];
  for (let i = 1; i <= steps; i++) {
    const bt = clamp01(t - i * 0.036);
    if (bt < t) {
      const pt = quadBezier(p0, p1, p2, bt);
      out.push({ x: pt.x, y: pt.y, z: Math.sin(bt * Math.PI) * maxZ });
    }
  }
  return out;
}

/**
 * 5v5 (1-2-1) "THE MOVING DIAMOND" 38s MASTERPIECE (Preset #0)
 *
 * Strictly percentage-synced across 7 phases (0.00–1.00):
 *  - Phase 1 [0.00–0.08]: Contrast Hook (Gold 1-2-1 control -> instant 2v1 counter chaos on isolated مدافع)
 *  - Phase 2 [0.08–0.21]: Base 1-2-1 Structure (حارس, مدافع, يمين, يسار, مهاجم + sequential highlight + gold tethers)
 *  - Phase 3 [0.21–0.34]: Fatal Error — Static Freezing (3 red blocked lanes 'مقفول' -> forced pass intercept -> red gap)
 *  - Phase 4 [0.34–0.47]: The Secret — Moving Diamond (GK -> DEF -> RW, entire gold diamond shifts 2 steps right with emerald balance glow)
 *  - Phase 5 [0.47–0.71]: Organized Attack (0.47–0.63 width + gold triangle + emerald rear-protection arc | 0.63–0.71 pivot pull + open center + layoff finish)
 *  - Phase 6 [0.71–0.89]: Defensive Danger & Transition Solution (0.71–0.76 isolated مدافع red corridor | 0.76–0.89 press + far-side central tuck turning corridor emerald + dead-gray cut lane)
 *  - Phase 7 [0.89–1.00]: High-Save Final Rule (slow orbit over balanced diamond + sleek 2-line upper dark-glass Golden Rule Banner)
 */
export function evaluateMaydan5v5Frame(
  timeSec: number,
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = PRESET_5V5_BEAT_ENDS,
  subtitleLines: string[] = PRESET_5V5_SCENE_META.map((m) => m.defaultSubtitle)
): MaydanFrameState {
  const totalDur = getTotalDuration(beatEndsOrSchedule);
  const clampedTime = Math.max(0, Math.min(totalDur, timeSec));
  const win = resolveSceneWindow(clampedTime, beatEndsOrSchedule);
  const sceneIndex = Math.min(6, Math.max(0, win.sceneIndex));
  const p = win.localProgress;
  const meta = PRESET_5V5_SCENE_META[sceneIndex] ?? PRESET_5V5_SCENE_META[0]!;

  const fastPulse = 0.5 + 0.5 * Math.sin(clampedTime * Math.PI * 5.2);
  const softPulse = 0.5 + 0.5 * Math.sin(clampedTime * Math.PI * 2.4);

  const breathe = (phase: number, amp = 0.0022): Coord => ({
    x: Math.sin(clampedTime * 1.65 + phase) * amp,
    y: Math.cos(clampedTime * 1.25 + phase * 1.2) * amp * 0.75,
  });

  // Base authentic 5v5 1-2-1 spacing
  const BASE_OUR: Record<FiveVFiveRole, Coord> = {
    GK: { x: 0.5, y: 0.87 },
    DEF: { x: 0.5, y: 0.72 },
    RW: { x: 0.81, y: 0.51 },
    LW: { x: 0.19, y: 0.51 },
    ST: { x: 0.5, y: 0.30 },
  };

  const ourPos: Record<FiveVFiveRole, Coord> = {
    GK: { ...BASE_OUR.GK },
    DEF: { ...BASE_OUR.DEF },
    RW: { ...BASE_OUR.RW },
    LW: { ...BASE_OUR.LW },
    ST: { ...BASE_OUR.ST },
  };

  const ourGoldHalo: Record<FiveVFiveRole, number> = {
    GK: 0.28,
    DEF: 0.42,
    RW: 0.42,
    LW: 0.42,
    ST: 0.42,
  };

  const ourEmeraldHalo: Record<FiveVFiveRole, number> = {
    GK: 0,
    DEF: 0,
    RW: 0,
    LW: 0,
    ST: 0,
  };

  const ourDangerRing: Record<FiveVFiveRole, number> = {
    GK: 0,
    DEF: 0,
    RW: 0,
    LW: 0,
    ST: 0,
  };

  const ourTrails: Partial<Record<FiveVFiveRole, Coord[]>> = {};

  // 5 Opponents: [0]=GK, [1]=Anchor/CB, [2]=Left Mid, [3]=Right Mid, [4]=Striker
  let oppPos: Coord[] = [
    { x: 0.5, y: 0.09 },
    { x: 0.5, y: 0.22 },
    { x: 0.31, y: 0.43 },
    { x: 0.69, y: 0.43 },
    { x: 0.5, y: 0.56 },
  ];
  let oppDanger: number[] = [0.2, 0.45, 0.5, 0.5, 0.55];
  let oppRing: number[] = [0, 0, 0, 0, 0];
  const oppTrails: Coord[][] = [[], [], [], [], []];

  let ball: BallVisual = {
    x: 0.5,
    y: 0.69,
    z: 0,
    scale: 1,
    opacity: 1,
    isShot: false,
    trail: [],
  };

  const lines: DashedLineVisual[] = [];
  const polygons: PolygonOverlay[] = [];
  const arrows: CurvedArrowVisual[] = [];
  const passPreviews: PassPreviewArcVisual[] = [];
  const turfBadges: TurfBadgeVisual[] = [];
  const visionCones: VisionConeVisual[] = [];
  const zoneBoxes: TurfZoneBoxVisual[] = [];
  let shieldArc: ShieldArcVisual | null = null;

  let topCallout = meta.topCallout;
  let topCalloutTone: 'gold' | 'red' | 'emerald' | 'white' = 'gold';
  let topCalloutPopScale = 1.0;
  let captionTone: 'gold' | 'red' = 'gold';
  let showGrassWatermark = 0.24;

  let freezeFrameStrength = 0;
  let rewindEffectStrength = 0;
  let goalFlashOpacity = 0;
  let netRippleStrength = 0;
  const netRippleBottomStrength = 0;
  let energyWallStrength = 0;
  let energyWallPoints: Coord[] = [];
  const energyWallColor: 'emerald-gold' | 'red' = 'emerald-gold';
  let spotlightConeStrength = 0;
  let saveCard: SaveCardVisual | null = null;

  let camera: Camera3D = {
    pitchDeg: 56,
    yawDeg: 0,
    zoom: 1.04,
    panX: 0.5,
    panY: 0.5,
    shakeX: 0,
    shakeY: 0,
  };

  const popT = seg(p, 0, 0.14);
  if (popT < 1) {
    topCalloutPopScale = lerp(0.86, 1.0, easeOutBack(popT));
  }

  // =========================================================================
  // PHASE 1 [0.00 – 0.08]: CONTRAST HOOK
  //   0.00–0.04 (p < 0.50): Crisp glowing gold 1-2-1 diamond exchanging two smooth passes cleanly
  //   0.04–0.08 (p >= 0.50): Instant contrast cut to chaos — يمين & يسار stranded high,
  //     opponent 2v1 counter surging at isolated مدافع with pulsing red halo + crimson counter arrow
  // =========================================================================
  if (sceneIndex === 0) {
    topCallout = 'سيطرة أو مرتدة! ❌';
    showGrassWatermark = 0.18;

    if (p < 0.5) {
      // Crisp Gold 1-2-1 Control — punchy low-angle close push-in (NO distant static frame 1!)
      topCalloutTone = 'gold';
      captionTone = 'gold';
      const pCtrl = seg(p, 0.0, 0.5);

      camera = {
        pitchDeg: lerp(44, 42, easeInOutCubic(pCtrl)),
        yawDeg: lerp(-5, 3, easeInOutCubic(pCtrl)),
        zoom: lerp(1.16, 1.22, easeOutCubic(pCtrl)),
        panX: lerp(0.5, 0.55, easeInOutCubic(pCtrl)),
        panY: lerp(0.56, 0.5, easeInOutCubic(pCtrl)),
        shakeX: 0,
        shakeY: 0,
      };

      const shift = easeInOutCubic(pCtrl) * 0.04;
      ourPos.GK = { x: 0.5, y: 0.87 };
      ourPos.DEF = { x: 0.5 + shift * 0.7, y: 0.70 };
      ourPos.RW = { x: 0.80 + shift * 0.4, y: 0.50 - pCtrl * 0.03 };
      ourPos.LW = { x: 0.22 + shift, y: 0.52 - pCtrl * 0.02 };
      ourPos.ST = { x: 0.54 + shift, y: 0.31 };

      oppPos = [
        { x: 0.5, y: 0.09 },
        { x: 0.52, y: 0.23 },
        { x: 0.34, y: 0.44 },
        { x: 0.67, y: 0.43 },
        { x: 0.51, y: 0.57 },
      ];
      oppDanger = [0.15, 0.25, 0.3, 0.3, 0.3];

      ourGoldHalo.DEF = 0.88;
      ourGoldHalo.RW = 0.94;
      ourGoldHalo.ST = 0.92;
      ourGoldHalo.LW = 0.68;

      // Glowing gold 1-2-1 diamond tether
      polygons.push({
        points: [ourPos.DEF, ourPos.LW, ourPos.ST, ourPos.RW],
        fill: 'rgba(245, 183, 0, 0.11)',
        stroke: 'rgba(245, 183, 0, 0.82)',
        opacity: 0.95,
      });
      lines.push(
        { from: ourPos.DEF, to: ourPos.RW, color: 'gold', dashed: false, width: 2.6, opacity: 0.9, progress: 1 },
        { from: ourPos.RW, to: ourPos.ST, color: 'gold', dashed: false, width: 2.6, opacity: 0.9, progress: 1 },
        { from: ourPos.ST, to: ourPos.LW, color: 'gold', dashed: false, width: 2.2, opacity: 0.75, progress: 1 },
        { from: ourPos.LW, to: ourPos.DEF, color: 'gold', dashed: false, width: 2.2, opacity: 0.75, progress: 1 }
      );

      // Two crisp passes: DEF -> RW (0.00–0.48), RW -> ST (0.50–0.96)
      if (pCtrl < 0.5) {
        const t1 = easeOutCubic(seg(pCtrl, 0.04, 0.48));
        const ctrl1 = { x: 0.68, y: 0.62 };
        const bPt = quadBezier(ourPos.DEF, ctrl1, ourPos.RW, t1);
        ball = {
          x: bPt.x,
          y: bPt.y,
          z: Math.sin(t1 * Math.PI) * 0.014,
          scale: 1,
          opacity: 1,
          isShot: false,
          trail: computeBallArcTrail(ourPos.DEF, ctrl1, ourPos.RW, t1, 0.014, 6),
        };
      } else {
        const t2 = easeOutCubic(seg(pCtrl, 0.52, 0.96));
        const ctrl2 = { x: 0.71, y: 0.39 };
        const bPt = quadBezier(ourPos.RW, ctrl2, ourPos.ST, t2);
        ball = {
          x: bPt.x,
          y: bPt.y,
          z: Math.sin(t2 * Math.PI) * 0.015,
          scale: 1,
          opacity: 1,
          isShot: false,
          trail: computeBallArcTrail(ourPos.RW, ctrl2, ourPos.ST, t2, 0.015, 6),
        };
      }
    } else {
      // Instant Contrast Cut to Chaos (0.04–0.08): يمين & يسار stranded high -> 2v1 crimson counter on isolated مدافع
      topCalloutTone = 'red';
      captionTone = 'red';
      const pChaos = seg(p, 0.5, 1.0);
      const cutPop = seg(pChaos, 0.0, 0.22);
      topCalloutPopScale = cutPop < 1 ? lerp(1.1, 1.0, easeOutCubic(cutPop)) : 1.0;

      camera = {
        pitchDeg: lerp(40, 42, easeOutCubic(pChaos)),
        yawDeg: lerp(6, 2, easeOutCubic(pChaos)),
        zoom: lerp(1.24, 1.18, easeOutCubic(pChaos)),
        panX: 0.5,
        panY: lerp(0.64, 0.61, easeOutCubic(pChaos)),
        shakeX: pChaos < 0.25 ? Math.sin(clampedTime * 55) * 4 * (1 - pChaos * 4) : 0,
        shakeY: pChaos < 0.25 ? Math.cos(clampedTime * 48) * 3 * (1 - pChaos * 4) : 0,
      };

      // Stranded high wingers exposing isolated مدافع
      ourPos.GK = { x: 0.5, y: 0.87 };
      ourPos.DEF = { x: 0.5, y: lerp(0.69, 0.73, easeOutCubic(pChaos)) };
      ourPos.RW = { x: 0.84, y: 0.29 };
      ourPos.LW = { x: 0.16, y: 0.29 };
      ourPos.ST = { x: 0.52, y: 0.22 };

      // 2v1 Opponent counter surging directly at isolated مدافع
      const surge = easeOutCubic(pChaos);
      oppPos = [
        { x: 0.5, y: 0.09 },
        { x: 0.5, y: 0.26 },
        lerpCoord({ x: 0.34, y: 0.44 }, { x: 0.36, y: 0.63 }, surge),
        lerpCoord({ x: 0.67, y: 0.46 }, { x: 0.66, y: 0.65 }, surge),
        { x: 0.5, y: 0.36 },
      ];
      oppDanger = [0.2, 0.35, 1.0, 1.0, 0.55];
      oppRing = [0, 0, 0.72, 0.72, 0];

      // Pulsing bright red danger halo on isolated مدافع
      ourGoldHalo.DEF = 0.2;
      ourDangerRing.DEF = 0.92 + 0.08 * fastPulse;
      ourDangerRing.RW = 0.62;
      ourDangerRing.LW = 0.62;
      freezeFrameStrength = pChaos > 0.72 ? lerp(0, 0.32, seg(pChaos, 0.72, 0.92)) : 0.14;

      // Ball intercepted & carried rapidly in 2v1
      ball = {
        x: oppPos[2]!.x + 0.022,
        y: oppPos[2]!.y + 0.026,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: computeTrail({ x: 0.36, y: 0.45 }, { x: 0.382, y: 0.656 }, surge, 5).map((pt) => ({
          ...pt,
          z: 0,
        })),
      };

      // ONE crisp crimson counter arrow slicing toward goal around isolated مدافع
      arrows.push({
        points: [
          { x: oppPos[2]!.x + 0.02, y: oppPos[2]!.y + 0.02 },
          { x: 0.62, y: 0.69 },
          { x: 0.58, y: 0.81 },
        ],
        color: 'red',
        progress: easeOutCubic(seg(pChaos, 0.12, 0.78)),
        opacity: 0.94,
        dashed: false,
      });

      zoneBoxes.push({
        xMin: 0.24,
        xMax: 0.76,
        yMin: 0.54,
        yMax: 0.80,
        tone: 'red',
        pulse: fastPulse,
        opacity: 0.76 + 0.2 * fastPulse,
      });
    }
  }

  // =========================================================================
  // PHASE 2 [0.08 – 0.21]: BASE 1-2-1 STRUCTURE
  //   High oblique broadcast showing full pitch symmetry
  //   Sequential gold highlights: حارس -> مدافع -> يمين & يسار -> مهاجم
  //   Then thin glowing gold diamond tether lines link the 4 outfield players cleanly
  // =========================================================================
  else if (sceneIndex === 1) {
    topCallout = 'التمركز الأساسي 1-2-1 💎';
    topCalloutTone = 'gold';
    captionTone = 'gold';
    showGrassWatermark = 0.28;

    const pSet = easeOutCubic(seg(p, 0.0, 0.22));
    const pTether = easeOutCubic(seg(p, 0.68, 0.92));

    camera = {
      pitchDeg: lerp(52, 60, easeInOutCubic(seg(p, 0.0, 0.55))),
      yawDeg: lerp(3, 0, easeOutCubic(seg(p, 0.0, 0.4))),
      zoom: lerp(1.06, 1.01, easeInOutCubic(seg(p, 0.0, 0.55))),
      panX: 0.5,
      panY: lerp(0.54, 0.5, easeOutCubic(seg(p, 0.0, 0.4))),
      shakeX: 0,
      shakeY: 0,
    };

    // Clean reset to authentic 5v5 1-2-1 spacing
    ourPos.GK = { ...BASE_OUR.GK };
    ourPos.DEF = lerpCoord({ x: 0.5, y: 0.74 }, BASE_OUR.DEF, pSet);
    ourPos.RW = lerpCoord({ x: 0.84, y: 0.34 }, BASE_OUR.RW, pSet);
    ourPos.LW = lerpCoord({ x: 0.16, y: 0.34 }, BASE_OUR.LW, pSet);
    ourPos.ST = lerpCoord({ x: 0.52, y: 0.24 }, BASE_OUR.ST, pSet);

    oppPos = [
      { x: 0.5, y: 0.09 },
      { x: 0.5, y: 0.20 },
      { x: 0.33, y: 0.42 },
      { x: 0.67, y: 0.42 },
      { x: 0.5, y: 0.55 },
    ];
    oppDanger = [0.15, 0.25, 0.25, 0.25, 0.25];

    ball = {
      x: ourPos.DEF.x + 0.016,
      y: ourPos.DEF.y - 0.022,
      z: 0,
      scale: 1,
      opacity: 1,
      isShot: false,
      trail: [],
    };

    // Sequential quick golden highlight pulses: حارس -> مدافع -> يمين & يسار -> مهاجم
    const hGK = p >= 0.08 && p < 0.26 ? 1.0 : 0.32;
    const hDEF = p >= 0.22 && p < 0.42 ? 1.0 : 0.45;
    const hW = p >= 0.38 && p < 0.60 ? 1.0 : 0.45;
    const hST = p >= 0.55 && p < 0.74 ? 1.0 : 0.45;

    ourGoldHalo.GK = Math.max(hGK, pTether * 0.55);
    ourGoldHalo.DEF = Math.max(hDEF, pTether * 0.9);
    ourGoldHalo.RW = Math.max(hW, pTether * 0.9);
    ourGoldHalo.LW = Math.max(hW, pTether * 0.9);
    ourGoldHalo.ST = Math.max(hST, pTether * 0.92);

    // Thin glowing gold diamond tether lines linking the 4 outfield players cleanly
    if (pTether > 0.02) {
      polygons.push({
        points: [ourPos.DEF, ourPos.LW, ourPos.ST, ourPos.RW],
        fill: 'rgba(245, 183, 0, 0.11)',
        stroke: 'rgba(245, 183, 0, 0.85)',
        opacity: pTether,
      });
      lines.push(
        { from: ourPos.DEF, to: ourPos.RW, color: 'gold', dashed: false, width: 2.6, opacity: 0.92, progress: pTether },
        { from: ourPos.RW, to: ourPos.ST, color: 'gold', dashed: false, width: 2.6, opacity: 0.92, progress: pTether },
        { from: ourPos.ST, to: ourPos.LW, color: 'gold', dashed: false, width: 2.6, opacity: 0.92, progress: pTether },
        { from: ourPos.LW, to: ourPos.DEF, color: 'gold', dashed: false, width: 2.6, opacity: 0.92, progress: pTether },
        { from: ourPos.GK, to: ourPos.DEF, color: 'gold', dashed: true, width: 2.0, opacity: 0.62 * pTether, progress: pTether }
      );
    }
  }

  // =========================================================================
  // PHASE 3 [0.21 – 0.34]: THE FATAL ERROR — STATIC FREEZING
  //   Gold players frozen like statues; Opponent block shifts tightly shutting every angle
  //   3 dashed RED blocked pass lines from مدافع ('مقفول')
  //   مدافع forces a predictable pass right -> opponent intercepts -> pulsing RED exposed gap behind frozen wingers
  // =========================================================================
  else if (sceneIndex === 2) {
    topCallout = 'الغلط القاتل: التجمّد ❌';
    topCalloutTone = 'red';
    captionTone = 'red';
    showGrassWatermark = 0.16;

    const pTighten = easeInOutCubic(seg(p, 0.0, 0.45));
    const pPass = seg(p, 0.56, 0.72);
    const pAfter = seg(p, 0.72, 1.0);

    camera = {
      pitchDeg: lerp(58, 54, easeInOutCubic(p)),
      yawDeg: lerp(0, -4, easeInOutCubic(p)),
      zoom: lerp(1.03, 1.12, easeInOutCubic(p)),
      panX: lerp(0.5, 0.54, easeInOutCubic(seg(p, 0.45, 0.9))),
      panY: lerp(0.5, 0.55, easeInOutCubic(seg(p, 0.45, 0.9))),
      shakeX: p >= 0.72 && p < 0.80 ? Math.sin(clampedTime * 55) * 3.5 : 0,
      shakeY: 0,
    };

    // Gold players FROZEN like statues (no movement off the ball!)
    ourPos.GK = { ...BASE_OUR.GK };
    ourPos.DEF = { ...BASE_OUR.DEF };
    ourPos.RW = { x: 0.82, y: 0.48 };
    ourPos.LW = { x: 0.18, y: 0.48 };
    ourPos.ST = { x: 0.5, y: 0.29 };

    // Realistic Opponent block shifts tightly shutting EVERY passing angle from مدافع
    const oppInterceptTarget: Coord = { x: 0.67, y: 0.59 };
    oppPos = [
      { x: 0.5, y: 0.09 },
      lerpCoord({ x: 0.5, y: 0.20 }, { x: 0.5, y: 0.34 }, pTighten), // screens ST
      lerpCoord({ x: 0.33, y: 0.42 }, { x: 0.33, y: 0.58 }, pTighten), // screens LW
      p < 0.58
        ? lerpCoord({ x: 0.67, y: 0.42 }, { x: 0.67, y: 0.57 }, pTighten)
        : lerpCoord({ x: 0.67, y: 0.57 }, oppInterceptTarget, easeOutCubic(seg(p, 0.58, 0.72))), // jumps right lane!
      lerpCoord({ x: 0.5, y: 0.55 }, { x: 0.5, y: 0.52 }, pTighten), // screens central lane to ST
    ];
    oppDanger = [0.2, 0.78, 0.82, p >= 0.56 ? 1.0 : 0.85, 0.82];

    ourGoldHalo.DEF = 0.35;
    ourGoldHalo.RW = 0.22;
    ourGoldHalo.LW = 0.22;
    ourGoldHalo.ST = 0.22;

    if (p < 0.72) {
      // Three dashed RED blocked pass lines from مدافع + 'مقفول' badge
      const laneProg = easeOutCubic(seg(p, 0.08, 0.36));
      lines.push(
        { from: ourPos.DEF, to: { x: 0.33, y: 0.58 }, color: 'red', dashed: true, width: 2.5, opacity: 0.86, progress: laneProg },
        { from: ourPos.DEF, to: { x: 0.5, y: 0.52 }, color: 'red', dashed: true, width: 2.5, opacity: 0.86, progress: laneProg },
        { from: ourPos.DEF, to: { x: 0.67, y: 0.57 }, color: 'red', dashed: true, width: 2.5, opacity: 0.86, progress: laneProg }
      );
      turfBadges.push({
        text: 'مقفول ❌',
        x: 0.5,
        y: 0.59,
        z: 0.052,
        tone: 'red',
        opacity: easeOutCubic(seg(p, 0.16, 0.32)),
        pulse: fastPulse,
      });
    }

    if (p < 0.56) {
      ball = {
        x: ourPos.DEF.x + 0.015,
        y: ourPos.DEF.y - 0.022,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    } else if (p < 0.72) {
      // Predictable forced pass right -> intercepted by opponent!
      const tp = easeOutCubic(pPass);
      const bPt = lerpCoord(ourPos.DEF, oppInterceptTarget, tp);
      ball = {
        x: bPt.x,
        y: bPt.y,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: computeTrail(ourPos.DEF, oppInterceptTarget, tp, 5).map((pt) => ({ ...pt, z: 0 })),
      };
    } else {
      // Intercepted! Pulsing red exposed gap zone flashes behind the frozen wingers
      const surge = easeOutCubic(pAfter);
      oppPos[3] = lerpCoord(oppInterceptTarget, { x: 0.65, y: 0.69 }, surge);
      oppPos[2] = lerpCoord({ x: 0.33, y: 0.58 }, { x: 0.36, y: 0.67 }, surge);
      oppRing[3] = 0.88;
      ourDangerRing.DEF = 0.92 + 0.08 * fastPulse;
      freezeFrameStrength = 0.24;

      ball = {
        x: oppPos[3]!.x - 0.015,
        y: oppPos[3]!.y + 0.022,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
      };

      zoneBoxes.push({
        xMin: 0.24,
        xMax: 0.76,
        yMin: 0.53,
        yMax: 0.78,
        tone: 'red',
        label: 'انكشاف فوري ❌',
        pulse: fastPulse,
        opacity: 0.78 + 0.2 * fastPulse,
      });
    }
  }

  // =========================================================================
  // PHASE 4 [0.34 – 0.47]: THE SECRET — THE MOVING DIAMOND
  //   Instant reset; red clears into radiant gold
  //   Ball: حارس -> مدافع -> يمين
  //   ENTIRE gold diamond shifts smoothly 2 steps right together keeping exact distances intact
  //   with a subtle emerald balance glow!
  // =========================================================================
  else if (sceneIndex === 3) {
    topCallout = 'السر: المعيّن المتحرّك 🎯';
    topCalloutTone = 'gold';
    captionTone = 'gold';
    showGrassWatermark = 0.28;

    const pPassGK = seg(p, 0.08, 0.30);
    const pPassRW = seg(p, 0.38, 0.64);
    const pShift = easeInOutCubic(seg(p, 0.34, 0.92));

    // Smooth lateral pan gliding along with the synchronized team unit
    camera = {
      pitchDeg: 58,
      yawDeg: lerp(-3, 4, pShift),
      zoom: 1.05,
      panX: lerp(0.5, 0.57, pShift),
      panY: 0.52,
      shakeX: 0,
      shakeY: 0,
    };

    // Entire gold diamond shifts smoothly 2 steps right together keeping exact distances intact!
    const startDEF: Coord = { x: 0.48, y: 0.72 };
    const startRW: Coord = { x: 0.76, y: 0.51 };
    const startLW: Coord = { x: 0.20, y: 0.51 };
    const startST: Coord = { x: 0.48, y: 0.31 };

    const endDEF: Coord = { x: 0.63, y: 0.68 }; // 45° back-support
    const endRW: Coord = { x: 0.87, y: 0.46 };  // wide touchline
    const endLW: Coord = { x: 0.36, y: 0.50 };  // balanced midfield
    const endST: Coord = { x: 0.65, y: 0.28 };  // right half-space

    ourPos.GK = lerpCoord({ x: 0.5, y: 0.87 }, { x: 0.54, y: 0.85 }, pShift);
    ourPos.DEF = lerpCoord(startDEF, endDEF, pShift);
    ourPos.RW = lerpCoord(startRW, endRW, pShift);
    ourPos.LW = lerpCoord(startLW, endLW, pShift);
    ourPos.ST = lerpCoord(startST, endST, pShift);

    if (pShift > 0.05 && pShift < 0.94) {
      ourTrails.DEF = computeTrail(startDEF, endDEF, pShift, 3);
      ourTrails.RW = computeTrail(startRW, endRW, pShift, 3);
      ourTrails.LW = computeTrail(startLW, endLW, pShift, 3);
      ourTrails.ST = computeTrail(startST, endST, pShift, 3);
    }

    // Opponents try to chase the shifting diamond (lagging behind!)
    const oppLag = easeInOutCubic(seg(p, 0.44, 0.96));
    oppPos = [
      { x: 0.5, y: 0.09 },
      lerpCoord({ x: 0.5, y: 0.21 }, { x: 0.60, y: 0.22 }, oppLag),
      lerpCoord({ x: 0.33, y: 0.43 }, { x: 0.44, y: 0.45 }, oppLag),
      lerpCoord({ x: 0.66, y: 0.43 }, { x: 0.76, y: 0.44 }, oppLag),
      lerpCoord({ x: 0.49, y: 0.56 }, { x: 0.59, y: 0.54 }, oppLag),
    ];
    oppDanger = [0.15, 0.3, 0.35, 0.4, 0.35];

    // Radiant Gold diamond + subtle Emerald balance glow as the whole unit moves together!
    const emGlow = easeOutCubic(seg(p, 0.42, 0.82)) * (0.68 + 0.18 * softPulse);
    ourGoldHalo.GK = 0.55;
    ourGoldHalo.DEF = 0.9;
    ourGoldHalo.RW = 0.96;
    ourGoldHalo.LW = 0.88;
    ourGoldHalo.ST = 0.88;
    ourEmeraldHalo.DEF = emGlow;
    ourEmeraldHalo.LW = emGlow;

    polygons.push({
      points: [ourPos.DEF, ourPos.LW, ourPos.ST, ourPos.RW],
      fill: `rgba(245, 183, 0, ${0.11 + 0.04 * softPulse})`,
      stroke: 'rgba(245, 183, 0, 0.92)',
      opacity: 0.96,
    });
    lines.push(
      { from: ourPos.DEF, to: ourPos.RW, color: 'gold', dashed: false, width: 2.8, opacity: 0.95, progress: 1 },
      { from: ourPos.RW, to: ourPos.ST, color: 'gold', dashed: false, width: 2.8, opacity: 0.95, progress: 1 },
      { from: ourPos.ST, to: ourPos.LW, color: 'gold', dashed: false, width: 2.6, opacity: 0.9, progress: 1 },
      { from: ourPos.LW, to: ourPos.DEF, color: 'emerald', dashed: false, width: 2.6, opacity: 0.78 * Math.max(0.25, emGlow), progress: 1 },
      { from: ourPos.GK, to: ourPos.DEF, color: 'gold', dashed: true, width: 2.0, opacity: 0.64, progress: 1 }
    );

    // Ball travels: حارس -> مدافع -> يمين
    if (p < 0.32) {
      const t1 = easeOutCubic(pPassGK);
      const bPt = lerpCoord(ourPos.GK, ourPos.DEF, t1);
      ball = {
        x: bPt.x,
        y: bPt.y,
        z: Math.sin(t1 * Math.PI) * 0.012,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: computeTrail(ourPos.GK, ourPos.DEF, t1, 5).map((pt) => ({ ...pt, z: 0.004 })),
      };
    } else if (p < 0.66) {
      const t2 = easeOutCubic(pPassRW);
      const ctrl = { x: 0.74, y: 0.63 };
      const bPt = quadBezier(ourPos.DEF, ctrl, ourPos.RW, t2);
      ball = {
        x: bPt.x,
        y: bPt.y,
        z: Math.sin(t2 * Math.PI) * 0.015,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: computeBallArcTrail(ourPos.DEF, ctrl, ourPos.RW, t2, 0.015, 6),
      };
    } else {
      ball = {
        x: ourPos.RW.x - 0.018,
        y: ourPos.RW.y - 0.014,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    }
  }

  // =========================================================================
  // PHASE 5 [0.47 – 0.71]: ORGANIZED ATTACK — WIDTH, TRIANGLES & DEPTH
  //   Part A [0.47–0.63] (p < 0.667): auto zoom-in on right passing triangle (مدافع–يمين–مهاجم),
  //     يمين & يسار stretch wide, مدافع passes to يمين & holds with emerald rear-protection arc
  //   Part B [0.63–0.71] (p >= 0.667): lens widen revealing far-side diagonal run;
  //     مهاجم pulls toward right touchline dragging last defender -> radiant gold space blooms in center ->
  //     يمين passes down line to مهاجم -> يسار explodes diagonally into open center ->
  //     مهاجم one-touch layoff (soft emerald pass arrow) -> يسار finishes cleanly!
  // =========================================================================
  else if (sceneIndex === 4) {
    const isPartB = p >= PHASE5_SPLIT_P;
    showGrassWatermark = 0.16;

    if (!isPartB) {
      const pA = seg(p, 0.0, PHASE5_SPLIT_P);
      topCallout = 'الهجوم: عرض + مثلثات ⚽';
      topCalloutTone = 'gold';
      captionTone = 'gold';

      const pStretch = easeInOutCubic(seg(pA, 0.0, 0.42));
      const pPassRW = seg(pA, 0.34, 0.68);

      // Smooth auto zoom-in onto the right-side passing triangle
      camera = {
        pitchDeg: lerp(56, 48, easeInOutCubic(pA)),
        yawDeg: lerp(4, 10, easeInOutCubic(pA)),
        zoom: lerp(1.06, 1.19, easeInOutCubic(pA)),
        panX: lerp(0.55, 0.60, easeInOutCubic(pA)),
        panY: lerp(0.52, 0.47, easeInOutCubic(pA)),
        shakeX: 0,
        shakeY: 0,
      };

      ourPos.GK = { x: 0.52, y: 0.86 };
      ourPos.DEF = lerpCoord({ x: 0.56, y: 0.68 }, { x: 0.57, y: 0.65 }, pStretch);
      ourPos.RW = lerpCoord({ x: 0.83, y: 0.48 }, { x: 0.90, y: 0.44 }, pStretch);
      ourPos.LW = lerpCoord({ x: 0.24, y: 0.50 }, { x: 0.11, y: 0.46 }, pStretch);
      ourPos.ST = lerpCoord({ x: 0.56, y: 0.30 }, { x: 0.62, y: 0.28 }, pStretch);

      if (pStretch > 0.05 && pStretch < 0.92) {
        ourTrails.RW = computeTrail({ x: 0.83, y: 0.48 }, { x: 0.90, y: 0.44 }, pStretch, 3);
        ourTrails.LW = computeTrail({ x: 0.24, y: 0.50 }, { x: 0.11, y: 0.46 }, pStretch, 3);
      }

      oppPos = [
        { x: 0.5, y: 0.09 },
        lerpCoord({ x: 0.54, y: 0.21 }, { x: 0.59, y: 0.21 }, pStretch),
        lerpCoord({ x: 0.35, y: 0.43 }, { x: 0.29, y: 0.45 }, pStretch),
        lerpCoord({ x: 0.72, y: 0.43 }, { x: 0.77, y: 0.45 }, pStretch),
        lerpCoord({ x: 0.56, y: 0.54 }, { x: 0.59, y: 0.52 }, pStretch),
      ];
      oppDanger = [0.18, 0.42, 0.35, 0.52, 0.42];

      ourGoldHalo.DEF = 0.92;
      ourGoldHalo.RW = 0.98;
      ourGoldHalo.ST = 0.92;
      ourGoldHalo.LW = 0.65;
      ourEmeraldHalo.DEF = easeOutCubic(seg(pA, 0.55, 0.85)) * 0.72;

      // Clean translucent glowing gold passing triangle: مدافع – يمين – مهاجم
      const triAlpha = easeOutCubic(seg(pA, 0.16, 0.45));
      polygons.push({
        points: [ourPos.DEF, ourPos.RW, ourPos.ST],
        fill: `rgba(245, 183, 0, ${0.15 + 0.04 * softPulse})`,
        stroke: 'rgba(245, 183, 0, 0.94)',
        opacity: triAlpha,
      });

      // Subtle emerald rear-protection arc behind مدافع showing rear security
      shieldArc = {
        x: ourPos.DEF.x,
        y: ourPos.DEF.y,
        facingRad: Math.PI * 0.5, // protects rear toward our goal
        radius: 0.088,
        opacity: easeOutCubic(seg(pA, 0.52, 0.78)) * 0.92,
        color: 'emerald',
      };

      // مدافع passes cleanly to يمين
      if (pA < 0.34) {
        ball = {
          x: ourPos.DEF.x + 0.015,
          y: ourPos.DEF.y - 0.02,
          z: 0,
          scale: 1,
          opacity: 1,
          isShot: false,
          trail: [],
        };
      } else if (pA < 0.68) {
        const tp = easeOutCubic(pPassRW);
        const ctrl = { x: 0.77, y: 0.58 };
        const bPt = quadBezier(ourPos.DEF, ctrl, ourPos.RW, tp);
        ball = {
          x: bPt.x,
          y: bPt.y,
          z: Math.sin(tp * Math.PI) * 0.015,
          scale: 1,
          opacity: 1,
          isShot: false,
          trail: computeBallArcTrail(ourPos.DEF, ctrl, ourPos.RW, tp, 0.015, 6),
        };
      } else {
        ball = {
          x: ourPos.RW.x - 0.018,
          y: ourPos.RW.y - 0.016,
          z: 0,
          scale: 1,
          opacity: 1,
          isShot: false,
          trail: [],
        };
      }
    } else {
      // Part B [0.63–0.71]: Lens widen -> مهاجم pulls wide dragging last defender ->
      // radiant gold space blooms in center -> يمين passes to مهاجم -> يسار slashes inside -> layoff -> finish!
      const pB = seg(p, PHASE5_SPLIT_P, 1.0);
      topCallout = 'فتح العمق والمساحة البعيدة ✅';
      topCalloutTone = 'emerald';
      captionTone = 'gold';
      const popB = seg(pB, 0.0, 0.22);
      topCalloutPopScale = popB < 1 ? lerp(0.88, 1.0, easeOutBack(popB)) : 1.0;

      const pPull = easeInOutCubic(seg(pB, 0.0, 0.36));
      const pPassLine = seg(pB, 0.16, 0.44);
      const pSlash = easeInOutCubic(seg(pB, 0.24, 0.72));
      const pLayoff = seg(pB, 0.48, 0.72);
      const pShot = seg(pB, 0.74, 0.96);

      // Smooth lens widen revealing the far-side diagonal run into the center
      camera = {
        pitchDeg: lerp(48, 53, easeInOutCubic(seg(pB, 0.0, 0.55))),
        yawDeg: lerp(10, 0, easeInOutCubic(seg(pB, 0.0, 0.55))),
        zoom: lerp(1.19, 1.04, easeInOutCubic(seg(pB, 0.0, 0.55))),
        panX: lerp(0.60, 0.50, easeInOutCubic(seg(pB, 0.0, 0.55))),
        panY: lerp(0.47, 0.36, easeInOutCubic(pB)),
        shakeX: 0,
        shakeY: 0,
      };

      ourPos.GK = { x: 0.5, y: 0.86 };
      ourPos.DEF = { x: 0.54, y: 0.66 }; // stays anchored protecting rear!
      ourPos.RW = { x: 0.89, y: 0.43 };
      ourPos.ST = lerpCoord({ x: 0.62, y: 0.28 }, { x: 0.84, y: 0.26 }, pPull); // pulls sharply to right touchline!
      ourPos.LW = lerpCoord({ x: 0.11, y: 0.46 }, { x: 0.49, y: 0.25 }, pSlash); // explodes diagonally into open center!

      if (pPull > 0.04 && pPull < 0.95) {
        ourTrails.ST = computeTrail({ x: 0.62, y: 0.28 }, { x: 0.84, y: 0.26 }, pPull, 4);
      }
      if (pSlash > 0.04) {
        ourTrails.LW = computeTrail({ x: 0.11, y: 0.46 }, { x: 0.49, y: 0.25 }, pSlash, 5);
      }

      // Last opponent defender gets dragged wide by مهاجم!
      oppPos = [
        { x: 0.5, y: 0.09 },
        lerpCoord({ x: 0.59, y: 0.21 }, { x: 0.78, y: 0.22 }, pPull),
        { x: 0.31, y: 0.45 },
        { x: 0.79, y: 0.44 },
        { x: 0.60, y: 0.52 },
      ];
      oppDanger = [0.22, 0.65, 0.35, 0.55, 0.42];

      ourGoldHalo.ST = 0.96;
      ourGoldHalo.LW = 1.0;
      ourGoldHalo.RW = 0.76;
      ourEmeraldHalo.DEF = 0.68;

      // Radiant GOLD space zone blooms in the vacated center!
      const spaceAlpha = easeOutCubic(seg(pB, 0.14, 0.42)) * (1 - seg(pB, 0.85, 1.0) * 0.4);
      if (spaceAlpha > 0.02) {
        zoneBoxes.push({
          xMin: 0.36,
          xMax: 0.64,
          yMin: 0.18,
          yMax: 0.36,
          tone: 'gold',
          label: 'عمق مفتوح ✨',
          pulse: softPulse,
          opacity: 0.78 * spaceAlpha,
        });
      }

      // Soft EMERALD one-touch layoff pass arrow from مهاجم inside to يسار
      if (pB >= 0.42) {
        arrows.push({
          points: [
            { x: ourPos.ST.x - 0.02, y: ourPos.ST.y },
            { x: 0.68, y: 0.23 },
            { x: 0.52, y: 0.25 },
          ],
          color: 'emerald',
          progress: easeOutCubic(seg(pB, 0.42, 0.74)),
          opacity: 0.92,
          dashed: false,
        });
      }

      if (pB < 0.44) {
        // يمين fires crisp pass down the line to مهاجم
        const tp = easeOutCubic(pPassLine);
        const ctrl = { x: 0.89, y: 0.34 };
        const bPt = quadBezier(ourPos.RW, ctrl, ourPos.ST, tp);
        ball = {
          x: bPt.x,
          y: bPt.y,
          z: Math.sin(tp * Math.PI) * 0.012,
          scale: 1,
          opacity: 1,
          isShot: false,
          trail: computeBallArcTrail(ourPos.RW, ctrl, ourPos.ST, tp, 0.012, 6),
        };
      } else if (pB < 0.74) {
        // مهاجم plays crisp one-touch layoff inside to يسار
        const tp = easeOutCubic(pLayoff);
        const ctrl = { x: 0.68, y: 0.23 };
        const bPt = quadBezier(ourPos.ST, ctrl, { x: 0.50, y: 0.25 }, tp);
        ball = {
          x: bPt.x,
          y: bPt.y,
          z: Math.sin(tp * Math.PI) * 0.012,
          scale: 1,
          opacity: 1,
          isShot: false,
          trail: computeBallArcTrail(ourPos.ST, ctrl, { x: 0.50, y: 0.25 }, tp, 0.012, 6),
        };
      } else {
        // يسار finishes cleanly into the top corner!
        const tp = easeOutCubic(pShot);
        const pFrom = { x: 0.49, y: 0.24 };
        const pCtrl = { x: 0.46, y: 0.14 };
        const pGoal = { x: 0.45, y: 0.045 };
        const bPt = quadBezier(pFrom, pCtrl, pGoal, tp);
        ball = {
          x: bPt.x,
          y: bPt.y,
          z: Math.sin(tp * Math.PI) * 0.055,
          scale: 1.06,
          opacity: 1,
          isShot: true,
          trail: computeBallArcTrail(pFrom, pCtrl, pGoal, tp, 0.055, 8),
        };
        if (tp > 0.72) {
          goalFlashOpacity = (1 - seg(tp, 0.72, 1.0)) * 0.52;
          netRippleStrength = easeOutCubic(seg(tp, 0.72, 0.96));
        }
      }
    }
  }

  // =========================================================================
  // PHASE 6 [0.71 – 0.89]: DEFENSIVE DANGER & TRANSITION SOLUTION
  //   Crisp top-diagonal tactical view
  //   Part A [0.71–0.76] (p < 0.278): Danger — turnover while يمين & يسار too high ->
  //     pulsing red danger halo around isolated مدافع + wide RED open central corridor
  //   Part B [0.76–0.89] (p >= 0.278): Corrective replay:
  //     1. Nearest يمين presses opponent carrier on right touchline without diving in
  //     2. Far-side يسار sprints diagonally inward into center -> red corridor turns EMERALD GREEN
  //     3. مدافع drops back centrally protecting depth and delaying attack
  //     4. مهاجم tracks back centrally shutting opponent backward/inside pass -> pass line turns DEAD GRAY
  //     -> compact EMERALD-linked 1-2-1 defensive block restored!
  // =========================================================================
  else if (sceneIndex === 5) {
    const isSolution = p >= PHASE6_SPLIT_P;
    showGrassWatermark = 0.18;

    camera = {
      pitchDeg: 62,
      yawDeg: lerp(-8, -3, easeInOutCubic(p)),
      zoom: 1.04,
      panX: 0.5,
      panY: 0.53,
      shakeX: 0,
      shakeY: 0,
    };

    if (!isSolution) {
      const pD = seg(p, 0.0, PHASE6_SPLIT_P);
      topCallout = 'خطر التحول: عزل المدافع ⚠️';
      topCalloutTone = 'red';
      captionTone = 'red';

      // Turnover in attacking third while يمين & يسار are stranded too high!
      ourPos.GK = { x: 0.5, y: 0.87 };
      ourPos.DEF = { x: 0.5, y: 0.71 };
      ourPos.RW = { x: 0.84, y: 0.29 };
      ourPos.LW = { x: 0.16, y: 0.29 };
      ourPos.ST = { x: 0.52, y: 0.21 };

      const surge = easeOutCubic(pD);
      oppPos = [
        { x: 0.5, y: 0.09 },
        { x: 0.5, y: 0.27 },
        lerpCoord({ x: 0.34, y: 0.42 }, { x: 0.41, y: 0.56 }, surge),
        lerpCoord({ x: 0.74, y: 0.38 }, { x: 0.77, y: 0.48 }, surge),
        lerpCoord({ x: 0.53, y: 0.46 }, { x: 0.52, y: 0.59 }, surge),
      ];
      oppDanger = [0.2, 0.45, 0.92, 1.0, 0.95];
      oppRing = [0, 0, 0.65, 0.75, 0.75];

      // Pulsing RED danger halo around isolated مدافع
      ourGoldHalo.DEF = 0.2;
      ourDangerRing.DEF = 0.94 + 0.06 * fastPulse;
      ourDangerRing.RW = 0.6;
      ourDangerRing.LW = 0.6;
      freezeFrameStrength = 0.22;

      ball = {
        x: oppPos[3]!.x - 0.02,
        y: oppPos[3]!.y + 0.022,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
      };

      // Wide RED open central corridor directly ahead of isolated مدافع
      zoneBoxes.push({
        xMin: 0.31,
        xMax: 0.69,
        yMin: 0.45,
        yMax: 0.74,
        tone: 'red',
        label: 'عمق مكشوف ❌',
        pulse: fastPulse,
        opacity: 0.8 + 0.18 * fastPulse,
      });
    } else {
      const pS = seg(p, PHASE6_SPLIT_P, 1.0);
      topCallout = 'الحل الدفاعي السريع 🛡️';
      topCalloutTone = 'emerald';
      captionTone = 'gold';
      const popS = seg(pS, 0.0, 0.18);
      topCalloutPopScale = popS < 1 ? lerp(0.86, 1.0, easeOutBack(popS)) : 1.0;

      // Brief corrective rewind flash at start of solution
      rewindEffectStrength = pS < 0.12 ? (1 - pS / 0.12) * 0.48 : 0;

      const pShift = easeInOutCubic(seg(pS, 0.08, 0.72));
      const pLock = easeOutCubic(seg(pS, 0.56, 0.88));

      // 1. Nearest يمين presses opponent carrier on right touchline without diving in
      const rwStart: Coord = { x: 0.84, y: 0.34 };
      const rwEnd: Coord = { x: 0.75, y: 0.52 };
      // 2. Far-side يسار sprints diagonally INWARD into the center locking the corridor!
      const lwStart: Coord = { x: 0.16, y: 0.32 };
      const lwEnd: Coord = { x: 0.44, y: 0.58 };
      // 3. مدافع drops back centrally protecting depth & delaying
      const defStart: Coord = { x: 0.5, y: 0.70 };
      const defEnd: Coord = { x: 0.52, y: 0.76 };
      // 4. مهاجم tracks back centrally shutting opponent backward/inside pass lane!
      const stStart: Coord = { x: 0.52, y: 0.25 };
      const stEnd: Coord = { x: 0.59, y: 0.42 };

      ourPos.GK = { x: 0.5, y: 0.87 };
      ourPos.RW = lerpCoord(rwStart, rwEnd, pShift);
      ourPos.LW = lerpCoord(lwStart, lwEnd, pShift);
      ourPos.DEF = lerpCoord(defStart, defEnd, pShift);
      ourPos.ST = lerpCoord(stStart, stEnd, pShift);

      if (pShift > 0.06 && pShift < 0.90) {
        ourTrails.LW = computeTrail(lwStart, lwEnd, pShift, 5);
        ourTrails.RW = computeTrail(rwStart, rwEnd, pShift, 3);
        ourTrails.ST = computeTrail(stStart, stEnd, pShift, 4);
      }

      // Opponent carrier pinned to touchline; inside target & back pass cut off!
      oppPos = [
        { x: 0.5, y: 0.09 },
        { x: 0.5, y: 0.31 },
        { x: 0.34, y: 0.50 },
        lerpCoord({ x: 0.77, y: 0.48 }, { x: 0.85, y: 0.53 }, pShift), // carrier forced wide
        lerpCoord({ x: 0.52, y: 0.58 }, { x: 0.48, y: 0.64 }, pShift), // central runner covered by يسار & مدافع
      ];
      oppDanger = [0.18, 0.35, 0.4, 0.72, 0.5];

      ball = {
        x: oppPos[3]!.x - 0.02,
        y: oppPos[3]!.y + 0.015,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
      };

      // Emerald coverage halos
      ourGoldHalo.RW = 0.52;
      ourGoldHalo.LW = 0.62;
      ourGoldHalo.DEF = 0.58;
      ourGoldHalo.ST = 0.58;
      ourEmeraldHalo.RW = 0.78 * pShift;
      ourEmeraldHalo.LW = 0.96 * pShift;
      ourEmeraldHalo.DEF = 0.86 * pShift;
      ourEmeraldHalo.ST = 0.84 * pShift;

      // Central corridor turns from RED -> EMERALD GREEN as يسار locks it shut!
      const isTurnedEmerald = pS >= 0.42;
      zoneBoxes.push({
        xMin: 0.34,
        xMax: 0.64,
        yMin: 0.53,
        yMax: 0.75,
        tone: isTurnedEmerald ? 'emerald' : 'red',
        pulse: softPulse,
        opacity: isTurnedEmerald ? 0.74 : lerp(0.75, 0.42, seg(pS, 0.1, 0.42)),
      });

      // Opponent backward/inside pass line turns DEAD GRAY as مهاجم shuts the lane!
      lines.push({
        from: oppPos[3]!,
        to: oppPos[1]!,
        color: pS >= 0.36 ? 'gray' : 'red',
        dashed: true,
        width: 2.2,
        opacity: pS >= 0.36 ? 0.58 : 0.76,
        progress: 1,
      });

      // Compact EMERALD-linked 1-2-1 defensive block restored!
      if (pLock > 0.02) {
        energyWallStrength = pLock * 0.72;
        energyWallPoints = [ourPos.LW, ourPos.DEF, ourPos.RW];
        polygons.push({
          points: [ourPos.DEF, ourPos.LW, ourPos.ST, ourPos.RW],
          fill: 'rgba(16, 185, 129, 0.12)',
          stroke: 'rgba(16, 185, 129, 0.92)',
          opacity: pLock,
        });
        lines.push(
          { from: ourPos.DEF, to: ourPos.LW, color: 'emerald', dashed: false, width: 2.8, opacity: 0.94 * pLock, progress: 1 },
          { from: ourPos.LW, to: ourPos.ST, color: 'emerald', dashed: false, width: 2.6, opacity: 0.9 * pLock, progress: 1 },
          { from: ourPos.ST, to: ourPos.RW, color: 'emerald', dashed: false, width: 2.6, opacity: 0.9 * pLock, progress: 1 },
          { from: ourPos.RW, to: ourPos.DEF, color: 'emerald', dashed: false, width: 2.8, opacity: 0.94 * pLock, progress: 1 }
        );
      }
    }
  }

  // =========================================================================
  // PHASE 7 [0.89 – 1.00]: HIGH-SAVE FINAL RULE
  //   Smooth slow orbit over the glowing balanced gold diamond
  //   Quick clean pulse showing wide attacking triangle -> compact central defensive lock -> balanced gold diamond
  //   Sleek ultra-clean 2-line dark-glass Golden Rule Banner fades into upper-middle safe zone:
  //     Line 1 (Gold):    وسّع المثلث بالهجوم ⚽
  //     Line 2 (Emerald): ضمّ العمق بأول ثانية تحوّل 🛡️
  // =========================================================================
  else {
    topCallout = 'قاعدة 1-2-1 الذهبية 📌';
    topCalloutTone = 'gold';
    captionTone = 'gold';
    showGrassWatermark = 0.24;

    const pBanner = easeOutCubic(seg(p, 0.36, 0.62));
    // Smooth slow orbit over the balanced diamond (positioned cleanly below the upper Golden Rule Banner!)
    camera = {
      pitchDeg: 64,
      yawDeg: lerp(-9, 9, easeInOutCubic(p)),
      zoom: 0.94,
      panX: 0.5,
      panY: 0.46,
      shakeX: 0,
      shakeY: 0,
    };

    // Quick clean visual morph: wide attacking triangle (0.00–0.24) -> compact defensive lock (0.24–0.44) -> balanced gold diamond (0.44–1.00)
    const wideAtt: Record<FiveVFiveRole, Coord> = {
      GK: { x: 0.5, y: 0.88 },
      DEF: { x: 0.5, y: 0.76 },
      RW: { x: 0.87, y: 0.56 },
      LW: { x: 0.13, y: 0.56 },
      ST: { x: 0.5, y: 0.41 },
    };
    const compactDef: Record<FiveVFiveRole, Coord> = {
      GK: { x: 0.5, y: 0.88 },
      DEF: { x: 0.5, y: 0.77 },
      RW: { x: 0.67, y: 0.62 },
      LW: { x: 0.33, y: 0.62 },
      ST: { x: 0.5, y: 0.47 },
    };
    const balanced: Record<FiveVFiveRole, Coord> = {
      GK: { x: 0.5, y: 0.88 },
      DEF: { x: 0.5, y: 0.75 },
      RW: { x: 0.80, y: 0.59 },
      LW: { x: 0.20, y: 0.59 },
      ST: { x: 0.5, y: 0.43 },
    };

    if (p < 0.25) {
      const k = easeOutCubic(seg(p, 0.0, 0.2));
      for (const r of GOLD_5V5_ROLES) {
        ourPos[r] = lerpCoord(balanced[r], wideAtt[r], k);
      }
    } else if (p < 0.48) {
      const k = easeInOutCubic(seg(p, 0.25, 0.46));
      for (const r of GOLD_5V5_ROLES) {
        ourPos[r] = lerpCoord(wideAtt[r], compactDef[r], k);
      }
    } else {
      const k = easeInOutCubic(seg(p, 0.48, 0.72));
      for (const r of GOLD_5V5_ROLES) {
        ourPos[r] = lerpCoord(compactDef[r], balanced[r], k);
      }
    }

    oppPos = [
      { x: 0.5, y: 0.09 },
      { x: 0.5, y: 0.26 },
      { x: 0.34, y: 0.47 },
      { x: 0.66, y: 0.47 },
      { x: 0.5, y: 0.60 },
    ];
    oppDanger = [0.15, 0.2, 0.2, 0.2, 0.2];

    ball = {
      x: ourPos.DEF.x + 0.015,
      y: ourPos.DEF.y - 0.022,
      z: 0,
      scale: 1,
      opacity: 1,
      isShot: false,
      trail: [],
    };

    const isDefPulse = p >= 0.25 && p < 0.48;
    const glow = 0.84 + 0.16 * softPulse;
    ourGoldHalo.GK = 0.55 * glow;
    ourGoldHalo.DEF = 0.94 * glow;
    ourGoldHalo.RW = 0.94 * glow;
    ourGoldHalo.LW = 0.94 * glow;
    ourGoldHalo.ST = 0.92 * glow;
    if (isDefPulse) {
      ourEmeraldHalo.DEF = 0.78;
      ourEmeraldHalo.RW = 0.78;
      ourEmeraldHalo.LW = 0.78;
      ourEmeraldHalo.ST = 0.72;
    }

    polygons.push({
      points: [ourPos.DEF, ourPos.LW, ourPos.ST, ourPos.RW],
      fill: isDefPulse ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 183, 0, 0.14)',
      stroke: isDefPulse ? 'rgba(16, 185, 129, 0.92)' : 'rgba(245, 183, 0, 0.94)',
      opacity: 0.96,
    });

    const lnColor: 'gold' | 'emerald' = isDefPulse ? 'emerald' : 'gold';
    lines.push(
      { from: ourPos.DEF, to: ourPos.RW, color: lnColor, dashed: false, width: 2.9, opacity: 0.95, progress: 1 },
      { from: ourPos.RW, to: ourPos.ST, color: lnColor, dashed: false, width: 2.9, opacity: 0.95, progress: 1 },
      { from: ourPos.ST, to: ourPos.LW, color: lnColor, dashed: false, width: 2.9, opacity: 0.95, progress: 1 },
      { from: ourPos.LW, to: ourPos.DEF, color: lnColor, dashed: false, width: 2.9, opacity: 0.95, progress: 1 },
      { from: ourPos.GK, to: ourPos.DEF, color: 'gold', dashed: true, width: 2.0, opacity: 0.68, progress: 1 }
    );

    if (pBanner > 0.02) {
      saveCard = {
        opacity: pBanner,
        dimStrength: 0.06 * pBanner,
        placement: 'upper-rule-banner',
        title: 'قاعدة 1-2-1 الذهبية 📌',
        items: ['وسّع المثلث بالهجوم ⚽', 'ضمّ العمق بأول ثانية تحوّل 🛡️'],
        ruleLines: [
          { text: 'وسّع المثلث بالهجوم ⚽', tone: 'gold' },
          { text: 'ضمّ العمق بأول ثانية تحوّل 🛡️', tone: 'emerald' },
        ],
      };
    }
  }

  // Subtle ambient breathing on non-frozen frames (except Phase 3 static freeze!)
  if (sceneIndex !== 2 && freezeFrameStrength < 0.3 && rewindEffectStrength < 0.15) {
    GOLD_5V5_ROLES.forEach((role, idx) => {
      if (role === 'GK') return;
      const b = breathe(idx * 1.9, 0.002);
      ourPos[role] = { x: ourPos[role].x + b.x, y: ourPos[role].y + b.y };
    });
  }

  // Build exact 5v5 tokens matching the 7v7 solid 3D puck style:
  // - 5 Gold Team solid dark-gold 3D pucks with crisp glowing gold rim, floor glow & center label (GK, DEF, RW, LW, ST)
  // - 5 Opponent Team solid matte metallic slate-gray/silver 3D pucks (#6B7280 / #9CA3AF) — no hollow circles or red rims
  const tokens: TokenVisual[] = [];
  for (const role of GOLD_5V5_ROLES) {
    const pos = ourPos[role];
    const facingRad =
      role === 'GK' ? -Math.PI / 2 : angleTo(pos, { x: ball.x, y: ball.y });
    tokens.push({
      id: `G-${role}`,
      team: 'gold',
      label: role,
      x: pos.x,
      y: pos.y,
      dangerLevel: 0,
      goldHalo: ourGoldHalo[role],
      emeraldHalo: ourEmeraldHalo[role],
      dangerRing: ourDangerRing[role],
      facingRad,
      trail: ourTrails[role] ?? [],
      opacity: 1,
    });
  }

  const oppOpacity = sceneIndex === 6 ? 0.36 : 0.96;
  oppPos.forEach((pos, idx) => {
    const id = OPP_IDS[idx] ?? `O${idx + 1}`;
    const facingRad = idx === 0 ? Math.PI / 2 : angleTo(pos, { x: ball.x, y: ball.y });
    tokens.push({
      id,
      team: 'opponent',
      label: '',
      metallicSlate: true,
      x: pos.x,
      y: pos.y,
      dangerLevel: 0,
      goldHalo: 0,
      dangerRing: 0,
      facingRad,
      trail: oppTrails[idx] ?? [],
      opacity: oppOpacity,
    });
  });

  // Resolve synced kinetic RTL Arabic subtitle chunk (with exact Phase 5 @ 0.63 & Phase 6 @ 0.76 splits!)
  const rawSceneSub =
    (subtitleLines[sceneIndex] ?? meta.defaultSubtitle).trim() || meta.defaultSubtitle;
  let subtitleText = rawSceneSub;
  let subStartSec = win.startSec;
  let subEndSec = win.endSec;

  if (sceneIndex === 4 && rawSceneSub === meta.defaultSubtitle) {
    const splitSec = lerp(win.startSec, win.endSec, PHASE5_SPLIT_P);
    if (p < PHASE5_SPLIT_P) {
      subtitleText = PHASE5_PART_A_SUB;
      subEndSec = splitSec;
    } else {
      subtitleText = PHASE5_PART_B_SUB;
      subStartSec = splitSec;
    }
  } else if (sceneIndex === 5 && rawSceneSub === meta.defaultSubtitle) {
    const splitSec = lerp(win.startSec, win.endSec, PHASE6_SPLIT_P);
    if (p < PHASE6_SPLIT_P) {
      subtitleText = PHASE6_PART_A_SUB;
      subEndSec = splitSec;
    } else {
      subtitleText = PHASE6_PART_B_SUB;
      subStartSec = splitSec;
    }
  }

  const activeCaptionChunk = resolveActiveCaptionChunk(
    subtitleText,
    subStartSec,
    subEndSec,
    clampedTime,
    sceneIndex,
    p,
    captionTone
  );

  return {
    timeSec: clampedTime,
    totalDurationSec: totalDur,
    progress01: totalDur > 0 ? clamp01(clampedTime / totalDur) : 0,
    sceneIndex,
    localProgress: p,
    topCallout,
    topCalloutTone,
    topCalloutPopScale,
    subtitleText,
    activeCaptionChunk,
    showGrass231Watermark: showGrassWatermark,
    camera,
    cameraZoom: camera.zoom,
    cameraFocus: { x: camera.panX, y: camera.panY },
    freezeFrameStrength,
    rewindEffectStrength,
    goalFlashOpacity,
    netRippleStrength,
    energyWallStrength,
    energyWallPoints,
    spotlightConeStrength,
    passPreviews,
    turfBadges,
    tokens,
    ball,
    lines,
    polygons,
    corridor: null,
    arrows,
    presetPitchType: '5v5',
    grassWatermarkText: '1-2-1',
    opponentColorHex: '#6B7280',
    visionCones,
    zoneBoxes,
    shieldArc,
    energyWallColor,
    netRippleBottomStrength,
    debatePillText: null,
    saveCard,
  };
}
