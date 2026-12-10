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
  MaydanFrameState,
  PassPreviewArcVisual,
  PolygonOverlay,
  SaveCardVisual,
  ShieldArcVisual,
  TokenVisual,
  TurfBadgeVisual,
  clamp01,
  easeInOutCubic,
  easeOutExpo,
  lerp,
} from './choreography';
import {
  PRESET_7V7_321_BEAT_ENDS,
  PRESET_7V7_321_SCENE_META,
} from './presets';

function subProgress(p: number, start: number, end: number): number {
  if (end <= start) return p >= end ? 1 : 0;
  return clamp01((p - start) / (end - start));
}

function mixCoord(a: Coord, b: Coord, t: number): Coord {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function computePopScale(elapsedInScene: number): number {
  if (elapsedInScene < 0.24) {
    const k = clamp01(elapsedInScene / 0.24);
    return k < 0.65
      ? lerp(0.9, 1.06, easeOutExpo(k / 0.65))
      : lerp(1.06, 1.0, (k - 0.65) / 0.35);
  }
  return 1.0;
}

function passHeightZ(leg: number, peakZ = 0.026): number {
  const u = clamp01(leg);
  if (u < 0.78) {
    return Math.sin((u / 0.78) * Math.PI) * peakZ;
  }
  const b = (u - 0.78) / 0.22;
  return Math.sin(b * Math.PI) * (peakZ * 0.2);
}

function buildBallTrail3D(
  evalPt: (u: number) => Coord3D,
  leg: number,
  steps = 5,
  stepDelta = 0.042
): Coord3D[] {
  if (leg <= 0.03 || leg >= 0.99) return [];
  const trail: Coord3D[] = [];
  for (let i = 1; i <= steps; i++) {
    const back = Math.max(0, leg - i * stepDelta);
    trail.push(evalPt(back));
  }
  return trail;
}

function buildSprintTrail(from: Coord, to: Coord, moveP: number, steps = 5): Coord[] {
  if (moveP <= 0.04 || moveP >= 0.99) return [];
  const trail: Coord[] = [];
  for (let i = 1; i <= steps; i++) {
    const back = Math.max(0, moveP - i * 0.045);
    trail.push(mixCoord(from, to, easeInOutCubic(back)));
  }
  return trail;
}

// =========================================================================
// CANONICAL 7v7 3-2-1 FORMATION — "سر خطة 3-2-1 — تكتيك السباعي" (42.0s)
// Exact 7v7 (7 Gold geometric discs vs 7 Opponent slate geometric discs)
// on the exact existing Dark Obsidian pitch — ZERO human figures or avatars.
// =========================================================================

// Home 3-2-1 Base Coordinates (flat back 3: LB, CB, RB)
const BASE_GK: Coord = { x: 0.50, y: 0.90 };
const BASE_LB: Coord = { x: 0.21, y: 0.74 };
const BASE_CB: Coord = { x: 0.50, y: 0.74 };
const BASE_RB: Coord = { x: 0.79, y: 0.74 };
const BASE_LM: Coord = { x: 0.36, y: 0.51 };
const BASE_RM: Coord = { x: 0.64, y: 0.51 };
const BASE_ST: Coord = { x: 0.50, y: 0.25 };

// Scene 3 Right-Side Attack Morph (3-2-1 -> 2-3-1)
const MORPH_R_RB: Coord = { x: 0.85, y: 0.36 }; // RB sprints forward along right touchline -> Winger (2v1)
const MORPH_R_LB: Coord = { x: 0.37, y: 0.74 }; // LB slides inward next to CB (2-man rest defense)
const MORPH_R_CB: Coord = { x: 0.60, y: 0.74 }; // CB balances right side of 2-man shield
const MORPH_R_RM: Coord = { x: 0.63, y: 0.26 }; // RM surges forward into box alongside ST (second striker)
const MORPH_R_LM: Coord = { x: 0.49, y: 0.52 }; // LM holds central anchor in front of 2 defenders
const MORPH_R_ST: Coord = { x: 0.39, y: 0.23 }; // ST shifts slightly left to open right half-space for RM

// Scene 4 Left-Side Mirror Morph (exact left-right symmetry: "قاعدة الميزان")
const MORPH_L_LB: Coord = { x: 0.15, y: 0.36 }; // LB pushes up as Left Winger
const MORPH_L_RB: Coord = { x: 0.63, y: 0.74 }; // RB tucks inward next to CB
const MORPH_L_CB: Coord = { x: 0.40, y: 0.74 }; // CB balances left side of 2-man shield
const MORPH_L_LM: Coord = { x: 0.37, y: 0.26 }; // LM enters box alongside ST
const MORPH_L_RM: Coord = { x: 0.51, y: 0.52 }; // RM holds central anchor
const MORPH_L_ST: Coord = { x: 0.61, y: 0.23 }; // ST shifts slightly right to open left half-space for LM

// Opponent 7v7 Base Coordinates (1 GK + 3 DEF + 2 MID + 1 ST)
const OPP_GK: Coord = { x: 0.50, y: 0.09 };
const OPP_4: Coord = { x: 0.32, y: 0.22 };
const OPP_5: Coord = { x: 0.50, y: 0.20 };
const OPP_6: Coord = { x: 0.68, y: 0.22 };
const OPP_7: Coord = { x: 0.26, y: 0.44 };
const OPP_8: Coord = { x: 0.50, y: 0.45 };
const OPP_9: Coord = { x: 0.74, y: 0.44 };

const DEFAULT_SUBS = PRESET_7V7_321_SCENE_META.map((m) => m.defaultSubtitle);

/**
 * Evaluates a complete deterministic 3D broadcast frame for:
 * "سر خطة 3-2-1 — تكتيك السباعي" (42.0s, 5 scenes, 7v7)
 */
export function evaluateMaydan7v7_321Frame(
  timeSec: number,
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = PRESET_7V7_321_BEAT_ENDS,
  subtitleLines: string[] = DEFAULT_SUBS
): MaydanFrameState {
  const totalDurationSec = getTotalDuration(beatEndsOrSchedule);
  const progress01 = clamp01(timeSec / Math.max(0.1, totalDurationSec));
  const win = resolveSceneWindow(timeSec, beatEndsOrSchedule);
  const { sceneIndex, startSec, endSec, localProgress: p } = win;
  const elapsedInScene = Math.max(0, timeSec - startSec);
  const meta = PRESET_7V7_321_SCENE_META[sceneIndex] ?? PRESET_7V7_321_SCENE_META[0]!;

  // Home 7 discs
  let gk: Coord = { ...BASE_GK };
  let lb: Coord = { ...BASE_LB };
  let cb: Coord = { ...BASE_CB };
  let rb: Coord = { ...BASE_RB };
  let lm: Coord = { ...BASE_LM };
  let rm: Coord = { ...BASE_RM };
  let st: Coord = { ...BASE_ST };

  // Opponent 7 discs
  let oGk: Coord = { ...OPP_GK };
  let o4: Coord = { ...OPP_4 };
  let o5: Coord = { ...OPP_5 };
  let o6: Coord = { ...OPP_6 };
  let o7: Coord = { ...OPP_7 };
  let o8: Coord = { ...OPP_8 };
  let o9: Coord = { ...OPP_9 };

  // Facing angles
  let fGk = -Math.PI / 2;
  let fLb = -Math.PI / 2;
  let fCb = -Math.PI / 2;
  let fRb = -Math.PI / 2;
  let fLm = -Math.PI / 2;
  let fRm = -Math.PI / 2;
  let fSt = -Math.PI / 2;

  // Halos & warning rings
  let haloLb = 0.24;
  let haloCb = 0.26;
  let haloRb = 0.24;
  let haloLm = 0.26;
  let haloRm = 0.26;
  let haloSt = 0.28;

  let emeraldLm = 0;
  let emeraldRm = 0;
  let emeraldLb = 0;
  let emeraldCb = 0;
  let emeraldRb = 0;

  let dangerLb = 0;
  let dangerCb = 0;
  let dangerRb = 0;
  let dangerSt = 0;
  let dangerLm = 0;
  let dangerRm = 0;

  let oppDanger4 = 0.08;
  let oppDanger5 = 0.08;
  let oppDanger6 = 0.08;
  let oppDanger7 = 0.1;
  let oppDanger8 = 0.12;
  let oppDanger9 = 0.1;

  // Sprint trails
  let trailLb: Coord[] = [];
  let trailRb: Coord[] = [];
  let trailLm: Coord[] = [];
  let trailRm: Coord[] = [];

  // Visual overlays
  const lines: MaydanFrameState['lines'] = [];
  const polygons: PolygonOverlay[] = [];
  const arrows: CurvedArrowVisual[] = [];
  const passPreviews: PassPreviewArcVisual[] = [];
  const turfBadges: TurfBadgeVisual[] = [];
  let shieldArc: ShieldArcVisual | null = null;
  let saveCard: SaveCardVisual | null = null;

  let topCallout = meta.topCallout;
  let topCalloutTone: 'gold' | 'red' | 'emerald' | 'white' = 'gold';
  let topCalloutPopScale = computePopScale(elapsedInScene);
  let captionTone: 'gold' | 'red' = 'gold';

  // Watermark stays clean/hidden until Scene 5 closing MAYDAN outro
  let watermarkText = 'MAYDAN';
  let watermarkOpacity = 0;

  // Camera defaults — steady smooth 7v7 broadcast angle
  let pitchDeg = 55;
  let yawDeg = 0;
  let cameraZoom = 0.98;
  let panX = 0.50;
  let panY = 0.51;

  let ball: BallVisual = {
    x: cb.x + 0.032,
    y: cb.y - 0.03,
    z: 0,
    scale: 1.05,
    opacity: 1,
    isShot: false,
    trail: [],
  };

  // =========================================================================
  // SCENE 1 (00:00 – 00:03 | 3.0s) — ANTI-SKIP HOOK (ZERO STATIC FRAME)
  // Immediate motion at 0.0s: 7v7 3-2-1 vs 7v7 opponents + crisp red lock-line
  // drawing across the 3 flat defenders (LB–CB–RB) + pulsing red "❌".
  // =========================================================================
  if (sceneIndex === 0) {
    topCallout = '3-2-1 غلط ❌';
    topCalloutTone = 'red';
    captionTone = 'red';

    const moveP = easeInOutCubic(p);
    pitchDeg = lerp(52, 56, moveP);
    yawDeg = lerp(-2.8, 2.2, moveP);
    cameraZoom = lerp(1.03, 0.98, moveP);
    panX = 0.50;
    panY = lerp(0.54, 0.51, moveP);

    // Subtle immediate pressure shift at 0.0s so frame 0 is alive, while back 3 stay stuck flat
    o7 = mixCoord(OPP_7, { x: 0.28, y: 0.47 }, moveP);
    o8 = mixCoord(OPP_8, { x: 0.50, y: 0.48 }, moveP);
    o9 = mixCoord(OPP_9, { x: 0.72, y: 0.47 }, moveP);
    lm = mixCoord(BASE_LM, { x: 0.35, y: 0.53 }, moveP);
    rm = mixCoord(BASE_RM, { x: 0.65, y: 0.53 }, moveP);

    // Immediate red warning lock-line across the 3 flat defenders (starts drawing at t = 0.0s)
    const lockDraw = easeOutExpo(subProgress(p, 0.0, 0.32));
    const pulse = 0.68 + 0.32 * Math.sin(timeSec * 12);
    dangerLb = pulse * lockDraw;
    dangerCb = pulse * lockDraw;
    dangerRb = pulse * lockDraw;

    lines.push({
      from: { x: lb.x - 0.03, y: lb.y },
      to: { x: rb.x + 0.03, y: rb.y },
      color: 'red',
      dashed: false,
      width: 4.2,
      opacity: 0.92,
      progress: Math.max(0.28, lockDraw),
    });

    // Crisp pulsing red "❌" directly over the 3 flat defenders from the very first second
    turfBadges.push({
      x: cb.x,
      y: cb.y - 0.068,
      z: 0.05,
      text: '❌',
      tone: 'red',
      pulse: 0.5 + 0.5 * Math.sin(timeSec * 11),
      opacity: easeOutExpo(subProgress(p, 0.02, 0.22)),
    });

    // Ball rolls subtly between CB and RB so there is zero static freeze
    const bPos = mixCoord({ x: cb.x - 0.04, y: cb.y - 0.03 }, { x: cb.x + 0.06, y: cb.y - 0.03 }, moveP);
    ball = {
      x: bPos.x,
      y: bPos.y,
      z: 0,
      scale: 1.05,
      opacity: 1,
      isShot: false,
      trail: [],
    };
  }
  // =========================================================================
  // SCENE 2 (00:03 – 00:11 | 8.0s) — THE PAIN / DIAGNOSIS
  // 3 defenders stay frozen on the flat back line.
  // - 00:05 (p ≈ 0.25): Lone ST surrounded by 3 opponents + red ring + "مهاجم معزول"
  // - 00:08 (p ≈ 0.625): Long back-and-forth double-headed exhaustion arrows under LM & RM
  //   covering huge vertical distance + "إرهاق الوسط"
  // =========================================================================
  else if (sceneIndex === 1) {
    const isExhaustBeat = p >= 0.54; // ~00:07.3
    topCallout = isExhaustBeat ? 'إرهاق الوسط وعزل الهجوم ⚠️' : '3 مدافعين على خط واحد ❌';
    topCalloutTone = 'red';
    captionTone = 'red';
    if (isExhaustBeat) {
      topCalloutPopScale = computePopScale(Math.max(0, (p - 0.54) * (endSec - startSec)));
    }

    pitchDeg = 56;
    yawDeg = lerp(2.0, -1.8, easeInOutCubic(p));
    cameraZoom = 0.96;
    panX = 0.50;
    panY = 0.50;

    // 3 defenders stay frozen/locked on back line (y = 0.74)
    const lockPulse = 0.55 + 0.25 * Math.sin(timeSec * 7);
    dangerLb = lockPulse;
    dangerCb = lockPulse;
    dangerRb = lockPulse;
    lines.push({
      from: { x: lb.x - 0.03, y: lb.y },
      to: { x: rb.x + 0.03, y: rb.y },
      color: 'red',
      dashed: true,
      width: 3.4,
      opacity: 0.78,
      progress: 1,
    });

    // Surround lone striker ST (0.50, 0.25) with 3 opponent defender tokens (O4, O5, O6)
    const trapP = easeInOutCubic(subProgress(p, 0.04, 0.30));
    o4 = mixCoord(OPP_4, { x: 0.40, y: 0.26 }, trapP);
    o5 = mixCoord(OPP_5, { x: 0.50, y: 0.17 }, trapP);
    o6 = mixCoord(OPP_6, { x: 0.60, y: 0.26 }, trapP);
    oppDanger4 = lerp(0.15, 0.82, trapP);
    oppDanger5 = lerp(0.15, 0.85, trapP);
    oppDanger6 = lerp(0.15, 0.82, trapP);
    dangerSt = trapP * (0.72 + 0.28 * Math.sin(timeSec * 10));

    // Red containment polygon around lone striker
    if (trapP > 0.1) {
      polygons.push({
        points: [
          { x: o4.x - 0.02, y: o4.y + 0.03 },
          { x: o5.x, y: o5.y - 0.02 },
          { x: o6.x + 0.02, y: o6.y + 0.03 },
        ],
        fill: 'rgba(239, 68, 68, 0.20)',
        stroke: 'rgba(248, 113, 113, 0.82)',
        opacity: trapP * 0.9,
      });
    }

    // At ~00:05 (p >= 0.20): small clean tag "مهاجم معزول" near striker
    const strikerTagP = easeOutExpo(subProgress(p, 0.18, 0.32));
    if (strikerTagP > 0.02) {
      turfBadges.push({
        x: st.x,
        y: st.y + 0.075,
        z: 0.04,
        text: 'مهاجم معزول',
        tone: 'red',
        pulse: 0.5 + 0.4 * Math.sin(timeSec * 8),
        opacity: strikerTagP,
      });
    }

    // Midfielders shuttle back-and-forth covering huge vertical distance while back 3 do nothing
    const exhaustPhase = subProgress(p, 0.34, 1.0);
    const shuttleWave = Math.sin(exhaustPhase * Math.PI * 3.2);
    const shuttleSpan = 0.12 * easeOutExpo(subProgress(p, 0.34, 0.54));
    lm = { x: 0.33, y: 0.52 + shuttleWave * shuttleSpan };
    rm = { x: 0.67, y: 0.52 - shuttleWave * shuttleSpan };
    fLm = shuttleWave > 0 ? Math.PI / 2 : -Math.PI / 2;
    fRm = shuttleWave > 0 ? -Math.PI / 2 : Math.PI / 2;

    const exhaustVisualP = easeOutExpo(subProgress(p, 0.44, 0.68));
    if (exhaustVisualP > 0.02) {
      dangerLm = exhaustVisualP * (0.55 + 0.35 * Math.sin(timeSec * 9));
      dangerRm = exhaustVisualP * (0.55 + 0.35 * Math.sin(timeSec * 9 + 1.2));

      // Long back-and-forth double-headed exhaustion arrows under both midfielders (LM & RM)
      const lmTop: Coord = { x: 0.33, y: 0.36 };
      const lmMid: Coord = { x: 0.33, y: 0.52 };
      const lmBot: Coord = { x: 0.33, y: 0.66 };
      const rmTop: Coord = { x: 0.67, y: 0.36 };
      const rmMid: Coord = { x: 0.67, y: 0.52 };
      const rmBot: Coord = { x: 0.67, y: 0.66 };

      // LM double-headed vertical exhaustion arrows (up + down)
      arrows.push({
        points: [lmMid, lmTop],
        color: 'red',
        progress: exhaustVisualP,
        opacity: 0.86,
        dashed: true,
      });
      arrows.push({
        points: [lmMid, lmBot],
        color: 'red',
        progress: exhaustVisualP,
        opacity: 0.86,
        dashed: true,
      });

      // RM double-headed vertical exhaustion arrows (up + down)
      arrows.push({
        points: [rmMid, rmTop],
        color: 'red',
        progress: exhaustVisualP,
        opacity: 0.86,
        dashed: true,
      });
      arrows.push({
        points: [rmMid, rmBot],
        color: 'red',
        progress: exhaustVisualP,
        opacity: 0.86,
        dashed: true,
      });
    }

    // At ~00:08 (p >= 0.56): small clean tag "إرهاق الوسط" near midfielders
    const midTagP = easeOutExpo(subProgress(p, 0.56, 0.70));
    if (midTagP > 0.02) {
      turfBadges.push({
        x: 0.50,
        y: 0.52,
        z: 0.045,
        text: 'إرهاق الوسط',
        tone: 'red',
        pulse: 0.5 + 0.4 * Math.sin(timeSec * 8 + 0.8),
        opacity: midTagP,
      });
    }

    ball = {
      x: cb.x + 0.036,
      y: cb.y - 0.028,
      z: 0,
      scale: 1.05,
      opacity: 1,
      isShot: false,
      trail: [],
    };
  }
  // =========================================================================
  // SCENE 3 (00:11 – 00:28 | 17.0s) — THE GENIUS TWIST: LIVE SHAPE MORPH (3-2-1 -> 2-3-1)
  // Exact timeline locks (p = (t - 11) / 17):
  // - 00:12 (p ≈ 0.06): Header morphs cleanly "3-2-1" -> "3-2-1 ← 2-3-1" -> "2-3-1" (gold)
  // - 00:12–00:15: Ball moves to right side of defense (CB -> RB)
  // - 00:15 (p ≈ 0.235..0.41): RB sprints up right touchline with gold curved arrow -> Winger (2v1)
  // - 00:18 (p ≈ 0.41..0.58): LB slides inward next to CB -> 2-man rest-defense shield + gold link line
  // - 00:22 (p ≈ 0.64..0.80): RM surges forward with gold arrow into box alongside ST (second striker)
  // - 00:25 (p ≈ 0.81..0.95): LM holds central anchor in front of 2 defenders + protective anchor ring
  // - 00:27.5–00:28.0 (p = 0.97..1.00): Brief 0.5s clean pause holding the final 2-3-1 shape
  // =========================================================================
  else if (sceneIndex === 2) {
    // Top header morph at 00:12 (p = 0.059) -> locks into bold brand gold "2-3-1"
    if (p < 0.059) {
      topCallout = '3-2-1';
      topCalloutTone = 'white';
    } else if (p < 0.22) {
      topCallout = '3-2-1  ←  2-3-1';
      topCalloutTone = 'gold';
      topCalloutPopScale = computePopScale(Math.max(0, (p - 0.059) * (endSec - startSec)));
    } else {
      topCallout = '2-3-1';
      topCalloutTone = 'gold';
      topCalloutPopScale = computePopScale(Math.max(0, (p - 0.22) * (endSec - startSec)));
    }
    captionTone = 'gold';

    // Smooth steady framing showing the entire 7v7 pitch clearly with zero stutter
    pitchDeg = 56;
    yawDeg = lerp(-1.5, 1.5, easeInOutCubic(subProgress(p, 0.0, 0.94)));
    cameraZoom = 0.96;
    panX = 0.50;
    panY = 0.50;

    // Exact phased movement timelines (all finish by p = 0.96 so 0.5s pause holds cleanly at end)
    const ballRightRaw = subProgress(p, 0.06, 0.22); // 00:12.0–00:14.7
    const rbSprintRaw = subProgress(p, 0.235, 0.43); // 00:15.0–00:18.3
    const lbTuckRaw = subProgress(p, 0.41, 0.59); // 00:18.0–00:21.0
    const rmSurgeRaw = subProgress(p, 0.645, 0.81); // 00:22.0–00:24.8
    const lmAnchorRaw = subProgress(p, 0.81, 0.94); // 00:24.8–00:27.0

    const rbSprintP = easeInOutCubic(rbSprintRaw);
    const lbTuckP = easeInOutCubic(lbTuckRaw);
    const rmSurgeP = easeInOutCubic(rmSurgeRaw);
    const lmAnchorP = easeInOutCubic(lmAnchorRaw);

    // 1. RB sprints forward along right touchline -> becomes Winger creating 2v1 on right flank
    rb = mixCoord(BASE_RB, MORPH_R_RB, rbSprintP);
    trailRb = buildSprintTrail(BASE_RB, MORPH_R_RB, rbSprintRaw, 5);
    haloRb = lerp(0.32, 0.92, rbSprintP);

    // 2. LB slides inward next to CB -> 2-man rest-defense shield
    lb = mixCoord(BASE_LB, MORPH_R_LB, lbTuckP);
    cb = mixCoord(BASE_CB, MORPH_R_CB, lbTuckP);
    trailLb = buildSprintTrail(BASE_LB, MORPH_R_LB, lbTuckRaw, 4);
    haloLb = lerp(0.24, 0.72, lbTuckP);
    haloCb = lerp(0.28, 0.72, lbTuckP);
    emeraldLb = lbTuckP * 0.45;
    emeraldCb = lbTuckP * 0.45;

    // 3. RM surges forward into the box alongside ST -> second striker
    rm = mixCoord(BASE_RM, MORPH_R_RM, rmSurgeP);
    st = mixCoord(BASE_ST, MORPH_R_ST, rmSurgeP);
    trailRm = buildSprintTrail(BASE_RM, MORPH_R_RM, rmSurgeRaw, 5);
    haloRm = lerp(0.3, 0.90, rmSurgeP);
    haloSt = lerp(0.32, 0.68, rmSurgeP);

    // 4. LM shifts slightly to hold central anchor directly in front of the 2 defenders
    lm = mixCoord(BASE_LM, MORPH_R_LM, lmAnchorP);
    haloLm = lerp(0.28, 0.76, lmAnchorP);
    emeraldLm = lmAnchorP * 0.92;

    // Opponent tokens react realistically to the right-side overload
    o9 = mixCoord(OPP_9, { x: 0.76, y: 0.40 }, rbSprintP);
    o6 = mixCoord(OPP_6, { x: 0.72, y: 0.27 }, rbSprintP * 0.7 + rmSurgeP * 0.3);
    o5 = mixCoord(OPP_5, { x: 0.54, y: 0.21 }, rmSurgeP);
    o4 = mixCoord(OPP_4, { x: 0.38, y: 0.22 }, rmSurgeP * 0.6);
    o8 = mixCoord(OPP_8, { x: 0.56, y: 0.46 }, rbSprintP * 0.6);

    // Gold curved sprint arrow for RB becoming Winger (00:15+)
    if (rbSprintRaw > 0.01) {
      arrows.push({
        points: [
          BASE_RB,
          { x: 0.87, y: 0.55 },
          MORPH_R_RB,
        ],
        color: 'gold',
        progress: easeOutExpo(rbSprintRaw),
        opacity: 0.94,
        dashed: false,
      });
    }

    // Subtle 2v1 highlight tag on right flank once RB arrives
    const overloadP = easeOutExpo(subProgress(p, 0.34, 0.48)) * (1 - subProgress(p, 0.62, 0.72));
    if (overloadP > 0.02) {
      turfBadges.push({
        x: 0.81,
        y: 0.29,
        z: 0.04,
        text: '2 ضد 1 ⚡',
        tone: 'gold',
        pulse: 0.5 + 0.4 * Math.sin(timeSec * 8),
        opacity: overloadP,
      });
    }

    // Gold defensive link line connecting LB & CB rest-defense shield (00:18+)
    if (lbTuckRaw > 0.05) {
      lines.push({
        from: lb,
        to: cb,
        color: 'gold',
        dashed: false,
        width: 3.6,
        opacity: 0.88 * easeOutExpo(lbTuckRaw),
        progress: easeOutExpo(lbTuckRaw),
      });
      // Subtle curved tuck-in arrow for LB while moving
      const lbArrowFade = 1 - subProgress(p, 0.60, 0.70);
      if (lbArrowFade > 0.02) {
        arrows.push({
          points: [BASE_LB, { x: 0.29, y: 0.76 }, MORPH_R_LB],
          color: 'gold',
          progress: easeOutExpo(lbTuckRaw),
          opacity: 0.72 * lbArrowFade,
          dashed: true,
        });
      }
    }

    // Gold surge arrow for RM entering box alongside ST (00:22+)
    if (rmSurgeRaw > 0.01) {
      arrows.push({
        points: [
          BASE_RM,
          { x: 0.66, y: 0.39 },
          MORPH_R_RM,
        ],
        color: 'gold',
        progress: easeOutExpo(rmSurgeRaw),
        opacity: 0.94,
        dashed: false,
      });
    }

    // Protective anchor shield ring on LM in front of the 2 defenders (00:25+)
    if (lmAnchorRaw > 0.02) {
      shieldArc = {
        x: lm.x,
        y: lm.y,
        facingRad: -Math.PI / 2,
        radius: 0.11,
        opacity: 0.90 * easeOutExpo(lmAnchorRaw),
        color: 'emerald',
      };
      // Subtle pass/cover tether from anchor LM to 2-man shield
      lines.push({
        from: lm,
        to: lb,
        color: 'emerald',
        dashed: true,
        width: 2.0,
        opacity: 0.42 * lmAnchorP,
        progress: lmAnchorP,
      });
      lines.push({
        from: lm,
        to: cb,
        color: 'emerald',
        dashed: true,
        width: 2.0,
        opacity: 0.42 * lmAnchorP,
        progress: lmAnchorP,
      });
    }

    // Ball motion: CB -> RB on right side (00:12–00:15) -> carried up right wing by RB -> clipped across to RM
    if (p < 0.22) {
      const bStart = { x: BASE_CB.x + 0.03, y: BASE_CB.y - 0.025 };
      const bEnd = { x: BASE_RB.x - 0.025, y: BASE_RB.y - 0.02 };
      const bPos = mixCoord(bStart, bEnd, easeInOutCubic(ballRightRaw));
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: passHeightZ(ballRightRaw, 0.02),
        scale: 1.05,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(
          (u) => {
            const pt = mixCoord(bStart, bEnd, easeInOutCubic(u));
            return { x: pt.x, y: pt.y, z: passHeightZ(u, 0.02) };
          },
          ballRightRaw
        ),
      };
    } else if (p < 0.72) {
      // Ball stays crisply at RB's feet as RB surges up the right wing
      ball = {
        x: rb.x - 0.026,
        y: rb.y - 0.028,
        z: 0,
        scale: 1.06,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    } else {
      // Subtle pass preview arc from winger RB toward surging RM in box
      passPreviews.push({
        points: [rb, { x: 0.76, y: 0.29 }, rm],
        color: 'gold',
        opacity: 0.80 * easeOutExpo(subProgress(p, 0.72, 0.84)),
        pulsePhase: (timeSec * 1.4) % 1,
      });
      ball = {
        x: rb.x - 0.026,
        y: rb.y - 0.028,
        z: 0,
        scale: 1.06,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    }
  }
  // =========================================================================
  // SCENE 4 (00:28 – 00:37 | 9.0s) — THE MIRROR RULE (SAVE TRIGGER)
  // Smooth 0.4s reset to 3-2-1, then mirrors exact balance movement to LEFT side:
  // Ball goes left -> LB pushes up as winger, RB tucks next to CB, LM enters box,
  // RM holds center anchor ("قاعدة الميزان").
  // Lower-middle safe-zone clean 2-line golden rule:
  //   "ظهير يطلع ← الثاني يقفل"
  //   "وسط يدخل ← الثاني يثبت"
  // =========================================================================
  else if (sceneIndex === 3) {
    topCallout = 'قاعدة الميزان ⚖️';
    topCalloutTone = 'gold';
    captionTone = 'gold';

    // Frame pitch cleanly above the lower-middle golden rule banner with crisp air gap
    pitchDeg = 58;
    yawDeg = lerp(1.5, -1.5, easeInOutCubic(p));
    cameraZoom = 0.84;
    panX = 0.50;
    panY = 0.71;

    // 0.00..0.05 (~0.45s): Smooth reset from Right 2-3-1 back to base 3-2-1
    // 0.08..0.88: Mirror balanced morph to LEFT side
    const resetP = easeInOutCubic(subProgress(p, 0.0, 0.055));
    const mirrorBallRaw = subProgress(p, 0.07, 0.19);
    const mirrorLbRaw = subProgress(p, 0.17, 0.46);
    const mirrorRbTuckRaw = subProgress(p, 0.24, 0.54);
    const mirrorLmSurgeRaw = subProgress(p, 0.48, 0.74);
    const mirrorRmAnchorRaw = subProgress(p, 0.60, 0.86);

    if (p < 0.06) {
      rb = mixCoord(MORPH_R_RB, BASE_RB, resetP);
      lb = mixCoord(MORPH_R_LB, BASE_LB, resetP);
      cb = mixCoord(MORPH_R_CB, BASE_CB, resetP);
      rm = mixCoord(MORPH_R_RM, BASE_RM, resetP);
      lm = mixCoord(MORPH_R_LM, BASE_LM, resetP);
      st = mixCoord(MORPH_R_ST, BASE_ST, resetP);
    } else {
      const mLbP = easeInOutCubic(mirrorLbRaw);
      const mRbP = easeInOutCubic(mirrorRbTuckRaw);
      const mLmP = easeInOutCubic(mirrorLmSurgeRaw);
      const mRmP = easeInOutCubic(mirrorRmAnchorRaw);

      lb = mixCoord(BASE_LB, MORPH_L_LB, mLbP);
      rb = mixCoord(BASE_RB, MORPH_L_RB, mRbP);
      cb = mixCoord(BASE_CB, MORPH_L_CB, mRbP);
      lm = mixCoord(BASE_LM, MORPH_L_LM, mLmP);
      rm = mixCoord(BASE_RM, MORPH_L_RM, mRmP);
      st = mixCoord(BASE_ST, MORPH_L_ST, mLmP);

      trailLb = buildSprintTrail(BASE_LB, MORPH_L_LB, mirrorLbRaw, 5);
      trailLm = buildSprintTrail(BASE_LM, MORPH_L_LM, mirrorLmSurgeRaw, 5);

      haloLb = lerp(0.28, 0.92, mLbP);
      haloRb = lerp(0.26, 0.72, mRbP);
      haloCb = lerp(0.28, 0.72, mRbP);
      haloLm = lerp(0.28, 0.88, mLmP);
      haloRm = lerp(0.28, 0.78, mRmP);
      emeraldRb = mRbP * 0.45;
      emeraldCb = mRbP * 0.45;
      emeraldRm = mRmP * 0.92;

      // Mirror opponent reactions to left flank
      o7 = mixCoord(OPP_7, { x: 0.24, y: 0.40 }, mLbP);
      o4 = mixCoord(OPP_4, { x: 0.28, y: 0.27 }, mLbP * 0.7 + mLmP * 0.3);
      o5 = mixCoord(OPP_5, { x: 0.46, y: 0.21 }, mLmP);
      o8 = mixCoord(OPP_8, { x: 0.44, y: 0.46 }, mLbP * 0.6);

      // Gold left-touchline sprint arrow for LB
      if (mirrorLbRaw > 0.01) {
        arrows.push({
          points: [BASE_LB, { x: 0.13, y: 0.55 }, MORPH_L_LB],
          color: 'gold',
          progress: easeOutExpo(mirrorLbRaw),
          opacity: 0.94,
          dashed: false,
        });
      }

      // Gold rest-defense link line between CB & RB
      if (mirrorRbTuckRaw > 0.05) {
        lines.push({
          from: cb,
          to: rb,
          color: 'gold',
          dashed: false,
          width: 3.6,
          opacity: 0.88 * easeOutExpo(mirrorRbTuckRaw),
          progress: easeOutExpo(mirrorRbTuckRaw),
        });
      }

      // Gold box surge arrow for LM
      if (mirrorLmSurgeRaw > 0.01) {
        arrows.push({
          points: [BASE_LM, { x: 0.34, y: 0.39 }, MORPH_L_LM],
          color: 'gold',
          progress: easeOutExpo(mirrorLmSurgeRaw),
          opacity: 0.94,
          dashed: false,
        });
      }

      // Protective anchor shield on RM
      if (mirrorRmAnchorRaw > 0.02) {
        shieldArc = {
          x: rm.x,
          y: rm.y,
          facingRad: -Math.PI / 2,
          radius: 0.11,
          opacity: 0.90 * easeOutExpo(mirrorRmAnchorRaw),
          color: 'emerald',
        };
      }
    }

    // Ball shifts left CB -> LB then glides up left wing with LB
    if (p < 0.07) {
      ball = { x: cb.x - 0.03, y: cb.y - 0.025, z: 0, scale: 1.05, opacity: 1, isShot: false, trail: [] };
    } else if (p < 0.19) {
      const bStart = { x: BASE_CB.x - 0.03, y: BASE_CB.y - 0.025 };
      const bEnd = { x: BASE_LB.x + 0.025, y: BASE_LB.y - 0.02 };
      const bPos = mixCoord(bStart, bEnd, easeInOutCubic(mirrorBallRaw));
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: passHeightZ(mirrorBallRaw, 0.02),
        scale: 1.05,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(
          (u) => {
            const pt = mixCoord(bStart, bEnd, easeInOutCubic(u));
            return { x: pt.x, y: pt.y, z: passHeightZ(u, 0.02) };
          },
          mirrorBallRaw
        ),
      };
    } else {
      ball = {
        x: lb.x + 0.026,
        y: lb.y - 0.028,
        z: 0,
        scale: 1.05,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    }

    // Clean two-line golden rule in lower-middle Instagram Reels safe zone
    saveCard = {
      opacity: easeOutExpo(subProgress(p, 0.08, 0.22)),
      dimStrength: 0,
      title: '',
      items: ['ظهير يطلع ← الثاني يقفل', 'وسط يدخل ← الثاني يثبت'],
      placement: 'lower-rule-banner',
      ruleLines: [
        { text: 'ظهير يطلع ← الثاني يقفل', tone: 'gold' },
        { text: 'وسط يدخل ← الثاني يثبت', tone: 'emerald' },
      ],
    };
  }
  // =========================================================================
  // SCENE 5 (00:37 – 00:42 | 5.0s) — VIRAL SHARE & COMMENT ENDING
  // Clean closing prompt: "3-2-1  أم  2-3-1 ؟"
  // Highlight pushed-up fullback token with golden pulse, then transition cleanly
  // to the MAYDAN closing mark using existing outro style.
  // =========================================================================
  else {
    topCallout = '\u20663-2-1\u2069  أم  \u20662-3-1\u2069 ؟';
    topCalloutTone = 'gold';
    captionTone = 'gold';

    const endP = easeInOutCubic(p);
    pitchDeg = lerp(58, 62, endP);
    yawDeg = lerp(-1.5, 1.5, endP);
    cameraZoom = lerp(0.94, 0.91, endP);
    panX = 0.50;
    panY = 0.54;

    // Hold the balanced left-side attacking 2-3-1 shape with pushed-up fullback LB spotlighted
    lb = { ...MORPH_L_LB };
    rb = { ...MORPH_L_RB };
    cb = { ...MORPH_L_CB };
    lm = { ...MORPH_L_LM };
    rm = { ...MORPH_L_RM };
    st = { ...MORPH_L_ST };

    o7 = { x: 0.24, y: 0.40 };
    o4 = { x: 0.28, y: 0.27 };
    o5 = { x: 0.46, y: 0.21 };
    o8 = { x: 0.44, y: 0.46 };

    // Prominent golden pulse on pushed-up fullback LB
    const lbPulse = 0.80 + 0.20 * Math.sin(timeSec * 8);
    haloLb = lbPulse;
    haloCb = 0.45;
    haloRb = 0.45;
    haloRm = 0.48;
    emeraldRm = 0.55;

    // Keep subtle gold defensive link & anchor shield for visual clarity
    lines.push({
      from: cb,
      to: rb,
      color: 'gold',
      dashed: false,
      width: 3.0,
      opacity: 0.65,
      progress: 1,
    });
    shieldArc = {
      x: rm.x,
      y: rm.y,
      facingRad: -Math.PI / 2,
      radius: 0.10,
      opacity: 0.62,
      color: 'emerald',
    };

    // Subtle golden pulse badge above the pushed-up fullback during the share callout
    const fbTagOp = easeOutExpo(subProgress(p, 0.04, 0.20)) * (1 - subProgress(p, 0.62, 0.80));
    if (fbTagOp > 0.02) {
      turfBadges.push({
        x: lb.x + 0.08,
        y: lb.y - 0.06,
        z: 0.045,
        text: 'الظهير الطائر ⚡',
        tone: 'gold',
        pulse: 0.5 + 0.5 * Math.sin(timeSec * 8),
        opacity: fbTagOp,
      });
    }

    // Smooth transition to the MAYDAN closing mark using existing outro style
    watermarkText = 'MAYDAN';
    watermarkOpacity = easeOutExpo(subProgress(p, 0.52, 0.88));

    ball = {
      x: lb.x + 0.026,
      y: lb.y - 0.028,
      z: 0,
      scale: 1.05,
      opacity: 1,
      isShot: false,
      trail: [],
    };
  }

  const camera: Camera3D = {
    pitchDeg,
    yawDeg,
    zoom: cameraZoom,
    panX,
    panY,
  };

  // Assemble exact 7v7 discs (7 Gold + 7 Opponent) reusing the exact existing geometric circular 3D pucks
  const tokens: TokenVisual[] = [
    // Home Gold Team (7 players)
    {
      id: 'GK',
      team: 'gold',
      label: 'GK',
      x: gk.x,
      y: gk.y,
      dangerLevel: 0,
      goldHalo: 0.14,
      dangerRing: 0,
      facingRad: fGk,
      trail: [],
      opacity: 0.94,
    },
    {
      id: 'LB',
      team: 'gold',
      label: 'LB',
      x: lb.x,
      y: lb.y,
      dangerLevel: 0,
      goldHalo: haloLb,
      emeraldHalo: emeraldLb,
      dangerRing: dangerLb,
      facingRad: fLb,
      trail: trailLb,
      opacity: 1,
    },
    {
      id: 'CB',
      team: 'gold',
      label: 'CB',
      x: cb.x,
      y: cb.y,
      dangerLevel: 0,
      goldHalo: haloCb,
      emeraldHalo: emeraldCb,
      dangerRing: dangerCb,
      facingRad: fCb,
      trail: [],
      opacity: 1,
    },
    {
      id: 'RB',
      team: 'gold',
      label: 'RB',
      x: rb.x,
      y: rb.y,
      dangerLevel: 0,
      goldHalo: haloRb,
      emeraldHalo: emeraldRb,
      dangerRing: dangerRb,
      facingRad: fRb,
      trail: trailRb,
      opacity: 1,
    },
    {
      id: 'LM',
      team: 'gold',
      label: 'LM',
      x: lm.x,
      y: lm.y,
      dangerLevel: 0,
      goldHalo: haloLm,
      emeraldHalo: emeraldLm,
      dangerRing: dangerLm,
      facingRad: fLm,
      trail: trailLm,
      opacity: 1,
    },
    {
      id: 'RM',
      team: 'gold',
      label: 'RM',
      x: rm.x,
      y: rm.y,
      dangerLevel: 0,
      goldHalo: haloRm,
      emeraldHalo: emeraldRm,
      dangerRing: dangerRm,
      facingRad: fRm,
      trail: trailRm,
      opacity: 1,
    },
    {
      id: 'ST',
      team: 'gold',
      label: 'ST',
      x: st.x,
      y: st.y,
      dangerLevel: 0,
      goldHalo: haloSt,
      dangerRing: dangerSt,
      facingRad: fSt,
      trail: [],
      opacity: 1,
    },
    // Opponent Slate Team (7 players)
    {
      id: 'OGK',
      team: 'opponent',
      label: 'GK',
      x: oGk.x,
      y: oGk.y,
      dangerLevel: 0,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: Math.PI / 2,
      trail: [],
      opacity: 0.88,
    },
    {
      id: 'O4',
      team: 'opponent',
      label: '4',
      x: o4.x,
      y: o4.y,
      dangerLevel: oppDanger4,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: Math.PI / 2,
      trail: [],
      opacity: 0.94,
    },
    {
      id: 'O5',
      team: 'opponent',
      label: '5',
      x: o5.x,
      y: o5.y,
      dangerLevel: oppDanger5,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: Math.PI / 2,
      trail: [],
      opacity: 0.94,
    },
    {
      id: 'O6',
      team: 'opponent',
      label: '6',
      x: o6.x,
      y: o6.y,
      dangerLevel: oppDanger6,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: Math.PI / 2,
      trail: [],
      opacity: 0.94,
    },
    {
      id: 'O7',
      team: 'opponent',
      label: '7',
      x: o7.x,
      y: o7.y,
      dangerLevel: oppDanger7,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: Math.PI / 2,
      trail: [],
      opacity: 0.92,
    },
    {
      id: 'O8',
      team: 'opponent',
      label: '8',
      x: o8.x,
      y: o8.y,
      dangerLevel: oppDanger8,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: Math.PI / 2,
      trail: [],
      opacity: 0.94,
    },
    {
      id: 'O9',
      team: 'opponent',
      label: '9',
      x: o9.x,
      y: o9.y,
      dangerLevel: oppDanger9,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: Math.PI / 2,
      trail: [],
      opacity: 0.92,
    },
  ];

  // Resolve synced kinetic RTL Arabic subtitle chunk
  const rawSub = (subtitleLines[sceneIndex] ?? meta.defaultSubtitle).trim() || meta.defaultSubtitle;
  const activeCaptionChunk = resolveActiveCaptionChunk(
    rawSub,
    startSec,
    endSec,
    timeSec,
    sceneIndex,
    p,
    captionTone
  );

  return {
    timeSec,
    totalDurationSec,
    progress01,
    sceneIndex,
    localProgress: p,
    topCallout,
    topCalloutTone,
    topCalloutPopScale,
    subtitleText: rawSub,
    activeCaptionChunk,
    showGrass231Watermark: 0,
    camera,
    cameraZoom: camera.zoom,
    cameraFocus: { x: camera.panX, y: camera.panY },
    freezeFrameStrength: 0,
    rewindEffectStrength: 0,
    goalFlashOpacity: 0,
    netRippleStrength: 0,
    energyWallStrength: 0,
    energyWallPoints: [],
    spotlightConeStrength: 0,
    passPreviews,
    turfBadges,
    tokens,
    ball,
    lines,
    polygons,
    corridor: null,
    arrows,
    presetPitchType: '7v7',
    grassWatermarkText: '',
    shieldArc,
    saveCard,
    watermarkText,
    watermarkOpacity,
    reelsSafeBottom: true,
  };
}

/**
 * Dedicated 9:16 Cover Art frame for "سر خطة 3-2-1 — تكتيك السباعي":
 * Instant high-contrast frame from Scene 1 showing the 3 flat defenders locked
 * in crimson on the existing obsidian pitch with bold headline "3-2-1 غلط ❌".
 */
export function evaluate7v7_321CoverFrame(): MaydanFrameState {
  const base = evaluateMaydan7v7_321Frame(1.4, PRESET_7V7_321_BEAT_ENDS, DEFAULT_SUBS);
  return {
    ...base,
    topCallout: '3-2-1 غلط ❌ — سر السباعي',
    topCalloutTone: 'red',
    topCalloutPopScale: 1.0,
    activeCaptionChunk: null,
    subtitleText: '',
    watermarkText: 'MAYDAN',
    watermarkOpacity: 0.92,
  };
}
