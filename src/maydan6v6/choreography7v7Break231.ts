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
  TurfZoneBoxVisual,
  clamp01,
  easeInOutCubic,
  easeOutExpo,
  lerp,
} from './choreography';
import {
  PRESET_7V7_BREAK_231_BEAT_ENDS,
  PRESET_7V7_BREAK_231_SCENE_META,
} from './presets';

function subProgress(p: number, start: number, end: number): number {
  if (end <= start) return p >= end ? 1 : 0;
  return clamp01((p - start) / (end - start));
}

function mixCoord(a: Coord, b: Coord, t: number): Coord {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function quadBezier(p0: Coord, ctrl: Coord, p2: Coord, t: number): Coord {
  const u = clamp01(t);
  const inv = 1 - u;
  return {
    x: inv * inv * p0.x + 2 * inv * u * ctrl.x + u * u * p2.x,
    y: inv * inv * p0.y + 2 * inv * u * ctrl.y + u * u * p2.y,
  };
}

function computePopScale(elapsedInScene: number): number {
  if (elapsedInScene < 0.22) {
    const k = clamp01(elapsedInScene / 0.22);
    return k < 0.62
      ? lerp(0.88, 1.08, easeOutExpo(k / 0.62))
      : lerp(1.08, 1.0, (k - 0.62) / 0.38);
  }
  return 1.0;
}

function passHeightZ(leg: number, peakZ = 0.028): number {
  const u = clamp01(leg);
  if (u < 0.8) {
    return Math.sin((u / 0.8) * Math.PI) * peakZ;
  }
  const b = (u - 0.8) / 0.2;
  return Math.sin(b * Math.PI) * (peakZ * 0.18);
}

function buildBallTrail3D(
  evalPt: (u: number) => Coord3D,
  leg: number,
  steps = 6,
  stepDelta = 0.04
): Coord3D[] {
  if (leg <= 0.02 || leg >= 0.995) return [];
  const trail: Coord3D[] = [];
  for (let i = 1; i <= steps; i++) {
    const back = Math.max(0, leg - i * stepDelta);
    trail.push(evalPt(back));
  }
  return trail;
}

function buildSprintTrail(from: Coord, to: Coord, moveP: number, steps = 5): Coord[] {
  if (moveP <= 0.03 || moveP >= 0.995) return [];
  const trail: Coord[] = [];
  for (let i = 1; i <= steps; i++) {
    const back = Math.max(0, moveP - i * 0.042);
    trail.push(mixCoord(from, to, easeInOutCubic(back)));
  }
  return trail;
}

/** Builds a smooth 3D turf circle polygon for the pulsing red danger zone */
function buildCirclePolygon(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  segments = 24
): Coord[] {
  const pts: Coord[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push({
      x: cx + Math.cos(a) * rx,
      y: cy + Math.sin(a) * ry,
    });
  }
  return pts;
}

// =========================================================================
// CANONICAL 7v7 HIGH-RETENTION 30s CONTINUOUS LOOP — "كيف تكسر الـ 2-3-1"
// Exact Duration: 30.0s | 5 Continuous Scenes | Exact 7v7 (7 Gold + 7 Opp = 14 discs)
// Embedded 3D anti-theft "MAYDAN" center-circle watermark (15–18% opacity)
// Seamless Loop: Scene 5 smoothly returns camera & all 14 discs to exact 0.0s state!
// =========================================================================

// Home Champagne-Gold 7v7 Starting Positions (GK + 2 DEF + 3 MID + 1 ST = 7)
const START_GK: Coord = { x: 0.50, y: 0.91 };
const START_LB: Coord = { x: 0.30, y: 0.74 };
const START_RB: Coord = { x: 0.70, y: 0.74 };
const START_LM: Coord = { x: 0.16, y: 0.49 };
const START_CM: Coord = { x: 0.50, y: 0.57 };
const START_RM: Coord = { x: 0.84, y: 0.48 };
const START_ST: Coord = { x: 0.47, y: 0.30 };

// Opponent Dark-Red/Slate 2-3-1 Starting Positions (GK + 2 CB + 3 MID + 1 ST = 7)
const OPP_GK: Coord = { x: 0.50, y: 0.095 };
const OPP_CB_R: Coord = { x: 0.36, y: 0.25 }; // Opponent right CB (#4)
const OPP_CB_L: Coord = { x: 0.64, y: 0.25 }; // Opponent left CB (#5)
const OPP_RM: Coord = { x: 0.21, y: 0.45 };   // Opponent right midfielder (#7)
const OPP_CM: Coord = { x: 0.50, y: 0.43 };   // Opponent central midfielder (#6)
const OPP_LM: Coord = { x: 0.79, y: 0.45 };   // Opponent left midfielder (#11)
const OPP_ST: Coord = { x: 0.51, y: 0.61 };   // Opponent striker (#9)

// Exact Loop Anchor Camera (shared at t=0.0s and t=30.0s for a 100% seamless loop)
const LOOP_START_CAM = {
  pitchDeg: 54,
  yawDeg: 0,
  zoom: 1.0,
  panX: 0.50,
  panY: 0.50,
};

// Scene 1 Freeze-Frame Anchor Pose (locked from t=1.2s to t=4.0s)
const S1_LB: Coord = { x: 0.31, y: 0.72 };
const S1_RB: Coord = { x: 0.69, y: 0.71 };
const S1_LM: Coord = { x: 0.16, y: 0.47 };
const S1_CM: Coord = { x: 0.51, y: 0.55 };
const S1_RM: Coord = { x: 0.85, y: 0.44 };
const S1_ST: Coord = { x: 0.46, y: 0.28 };
const S1_O_RM: Coord = { x: 0.22, y: 0.44 };
const S1_O_CM: Coord = { x: 0.51, y: 0.43 };
const S1_O_LM: Coord = { x: 0.78, y: 0.43 };
const S1_O_ST: Coord = { x: 0.53, y: 0.60 };

/**
 * Evaluates a complete deterministic 3D frame for the 30-second 5-scene
 * "كيف تكسر الـ 2-3-1 (How to Break 2-3-1)" 7v7 tactical blueprint.
 */
export function evaluateMaydan7v7Break231Frame(
  timeSec: number,
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = PRESET_7V7_BREAK_231_BEAT_ENDS,
  customSubtitles?: string[]
): MaydanFrameState {
  const totalDurationSec = getTotalDuration(beatEndsOrSchedule);
  const t = Math.max(0, Math.min(totalDurationSec, timeSec));
  const progress01 = totalDurationSec > 0 ? clamp01(t / totalDurationSec) : 0;
  const { sceneIndex, localProgress: p, startSec, endSec } = resolveSceneWindow(
    t,
    beatEndsOrSchedule
  );
  const elapsedInScene = Math.max(0, t - startSec);

  const meta =
    PRESET_7V7_BREAK_231_SCENE_META[sceneIndex] ?? PRESET_7V7_BREAK_231_SCENE_META[0]!;
  const subtitleFull =
    customSubtitles && customSubtitles[sceneIndex] !== undefined
      ? customSubtitles[sceneIndex]!
      : meta.defaultSubtitle;

  const topCalloutPopScale = computePopScale(elapsedInScene);

  // Live 7v7 home tokens (7)
  let gk = { ...START_GK };
  let lb = { ...START_LB };
  let rb = { ...START_RB };
  let lm = { ...START_LM };
  let cm = { ...START_CM };
  let rm = { ...START_RM };
  let st = { ...START_ST };

  // Live 7v7 opponent tokens in 2-3-1 (7)
  let oGk = { ...OPP_GK };
  let oCbR = { ...OPP_CB_R };
  let oCbL = { ...OPP_CB_L };
  let oRm = { ...OPP_RM };
  let oCm = { ...OPP_CM };
  let oLm = { ...OPP_LM };
  let oSt = { ...OPP_ST };

  // Halos, rings, sprint trails
  let haloLb = 0;
  let haloRb = 0;
  let haloCm = 0;
  let haloRm = 0;
  let haloSt = 0;
  let emeraldCm = 0;
  let emeraldRb = 0;
  let oppDangerCbR = 0;
  let oppDangerCbL = 0;
  let oppDangerLm = 0;
  let oppDangerRm = 0;

  let trailRb: Coord[] = [];
  let trailRm: Coord[] = [];
  let trailCm: Coord[] = [];
  let trailSt: Coord[] = [];

  // Overlays
  const polygons: PolygonOverlay[] = [];
  const lines: MaydanFrameState['lines'] = [];
  const arrows: CurvedArrowVisual[] = [];
  const passPreviews: PassPreviewArcVisual[] = [];
  const zoneBoxes: TurfZoneBoxVisual[] = [];
  const turfBadges: TurfBadgeVisual[] = [];
  const shieldArc: ShieldArcVisual | null = null;
  const saveCard: SaveCardVisual | null = null;

  let topCallout = meta.topCallout;
  let topCalloutTone: MaydanFrameState['topCalloutTone'] = 'gold';
  let captionTone: 'gold' | 'red' = 'gold';
  let freezeFrameStrength = 0;
  let netRippleStrength = 0;
  let goalFlashOpacity = 0;

  // Dynamic 3D Camera defaults
  let pitchDeg = LOOP_START_CAM.pitchDeg;
  let yawDeg = LOOP_START_CAM.yawDeg;
  let cameraZoom = LOOP_START_CAM.zoom;
  let panX = LOOP_START_CAM.panX;
  let panY = LOOP_START_CAM.panY;

  let ball: BallVisual = {
    x: START_LB.x + 0.02,
    y: START_LB.y - 0.015,
    z: 0,
    scale: 1.06,
    opacity: 1,
    isShot: false,
    trail: [],
  };

  // =========================================================================
  // SCENE 1 (0:00 – 0:04 | 4.0s) — الخطاف التكتيكي (Freeze-Frame Hook)
  // - 0.0s–1.2s (p=0.00..0.30): Instant fast short pass LB -> CM
  // - 1.2s–4.0s (p=0.30..1.00): FULL FREEZE-FRAME + rapid angled zoom onto 2 CBs
  //   with glowing RED highlighting of BOTH flank spaces behind opponent wingers!
  // =========================================================================
  if (sceneIndex === 0) {
    topCallout = 'ثغرة خطة الـ \u20662-3-1\u2069 ❌';
    topCalloutTone = 'red';
    captionTone = 'red';

    // Exact 1.2s freeze trigger inside 4.0s scene (1.2 / 4.0 = 0.30)
    const FREEZE_P = 0.30;

    if (p < FREEZE_P) {
      const moveP = easeInOutCubic(p / FREEZE_P);
      // Instant dynamic push-in right from 0.0s
      pitchDeg = lerp(LOOP_START_CAM.pitchDeg, 50, moveP);
      yawDeg = lerp(LOOP_START_CAM.yawDeg, -1.8, moveP);
      cameraZoom = lerp(LOOP_START_CAM.zoom, 1.07, moveP);
      panX = LOOP_START_CAM.panX;
      panY = lerp(LOOP_START_CAM.panY, 0.44, moveP);

      lb = mixCoord(START_LB, S1_LB, moveP);
      rb = mixCoord(START_RB, S1_RB, moveP);
      lm = mixCoord(START_LM, S1_LM, moveP);
      cm = mixCoord(START_CM, S1_CM, moveP);
      rm = mixCoord(START_RM, S1_RM, moveP);
      st = mixCoord(START_ST, S1_ST, moveP);

      oRm = mixCoord(OPP_RM, S1_O_RM, moveP);
      oCm = mixCoord(OPP_CM, S1_O_CM, moveP);
      oLm = mixCoord(OPP_LM, S1_O_LM, moveP);
      oSt = mixCoord(OPP_ST, S1_O_ST, moveP);

      haloLb = 0.65 * (1 - moveP);
      haloCm = 0.45 + 0.45 * moveP;

      const passFrom: Coord = { x: START_LB.x + 0.02, y: START_LB.y - 0.015 };
      const passTo: Coord = { x: S1_CM.x + 0.01, y: S1_CM.y + 0.01 };
      const bPt = mixCoord(passFrom, passTo, moveP);
      ball = {
        x: bPt.x,
        y: bPt.y,
        z: passHeightZ(p / FREEZE_P, 0.018),
        scale: 1.07,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(
          (u) => {
            const pt = mixCoord(passFrom, passTo, easeInOutCubic(u));
            return { x: pt.x, y: pt.y, z: passHeightZ(u, 0.018) };
          },
          p / FREEZE_P
        ),
      };

      arrows.push({
        points: [passFrom, mixCoord(passFrom, passTo, 0.5), passTo],
        color: 'gold',
        progress: moveP,
        opacity: 0.72,
        dashed: false,
      });
    } else {
      // HARD FREEZE-FRAME (1.2s–4.0s): every disc & ball stays 100% locked while camera dives in!
      const freezeP = subProgress(p, FREEZE_P, 1.0);
      const freezeEase = easeOutExpo(freezeP);
      freezeFrameStrength = 0.96;

      // Dynamic angled zoom directly onto opponent's 2 CBs & wide flank voids
      pitchDeg = lerp(50, 43, freezeEase);
      yawDeg = lerp(-1.8, -6.5, freezeEase);
      cameraZoom = lerp(1.07, 1.24, freezeEase);
      panX = lerp(0.50, 0.50, freezeEase);
      panY = lerp(0.44, 0.27, freezeEase);

      // Frozen player & ball coordinates
      lb = { ...S1_LB };
      rb = { ...S1_RB };
      lm = { ...S1_LM };
      cm = { ...S1_CM };
      rm = { ...S1_RM };
      st = { ...S1_ST };
      oRm = { ...S1_O_RM };
      oCm = { ...S1_O_CM };
      oLm = { ...S1_O_LM };
      oSt = { ...S1_O_ST };

      haloCm = 0.9;
      haloRm = 0.65;
      haloSt = 0.65;

      ball = {
        x: S1_CM.x + 0.01,
        y: S1_CM.y + 0.01,
        z: 0,
        scale: 1.08,
        opacity: 1,
        isShot: false,
        trail: [],
      };

      // Pulsing red halos around ONLY the 2 opponent CBs
      const redPulse = 0.72 + 0.28 * Math.sin(timeSec * 12);
      oppDangerCbR = 0.98;
      oppDangerCbL = 0.98;

      // Bold red line highlighting the 2-man backline vulnerability
      lines.push({
        from: { x: oCbR.x - 0.10, y: oCbR.y - 0.045 },
        to: { x: oCbL.x + 0.10, y: oCbL.y - 0.045 },
        color: 'red',
        dashed: false,
        width: 5.5,
        opacity: 0.95 * freezeEase,
        progress: 1,
      });
      lines.push({
        from: oCbR,
        to: oCbL,
        color: 'red',
        dashed: true,
        width: 3.0,
        opacity: 0.82 * freezeEase,
        progress: 1,
      });

      // TWO glowing crimson zones illuminating the flank voids on BOTH sides behind opponent wingers!
      zoneBoxes.push({
        xMin: 0.06,
        xMax: 0.28,
        yMin: 0.17,
        yMax: 0.36,
        tone: 'red',
        label: 'ثغرة الطرف ❌',
        pulse: redPulse,
        opacity: freezeEase * 0.88,
      });
      zoneBoxes.push({
        xMin: 0.72,
        xMax: 0.94,
        yMin: 0.17,
        yMax: 0.36,
        tone: 'red',
        label: 'ثغرة الطرف ❌',
        pulse: redPulse,
        opacity: freezeEase * 0.88,
      });

      // Red exposure strip behind the 2 defenders
      polygons.push({
        points: [
          { x: 0.30, y: 0.14 },
          { x: 0.70, y: 0.14 },
          { x: 0.70, y: 0.215 },
          { x: 0.30, y: 0.215 },
        ],
        fill: 'rgba(239, 68, 68, 0.22)',
        stroke: 'rgba(248, 113, 113, 0.88)',
        opacity: freezeEase * redPulse,
      });

      turfBadges.push({
        x: 0.50,
        y: 0.185,
        z: 0.042,
        text: 'مدافعين بس! ❌',
        tone: 'red',
        pulse: redPulse,
        opacity: easeOutExpo(subProgress(p, 0.38, 0.58)),
      });
    }
  }
  // =========================================================================
  // SCENE 2 (0:04 – 0:10 | 6.0s) — ليش هي الثغرة موجودة؟ (Why the Flaw Exists)
  // - Crisp unfreeze + camera lifts to high tactical overview angle
  // - Opponent wingers (#7 & #11) step high to press our midfield ->
  //   BOTH wide flanks behind them open completely in pulsing crimson!
  // - Opponent's 2 CBs (#4 & #5) stay isolated alone in the back!
  // =========================================================================
  else if (sceneIndex === 1) {
    topCallout = 'السبب: مدافعين بس بالخلف! ⚠️';
    topCalloutTone = 'red';
    captionTone = 'red';

    // Crisp unfreeze flash fade-out in first 0.25s
    freezeFrameStrength = lerp(0.55, 0, easeOutExpo(subProgress(p, 0.0, 0.05)));

    // Camera lifts smoothly from zoomed freeze into high tactical panorama, then subtly tracks wide
    const liftP = easeInOutCubic(subProgress(p, 0.0, 0.55));
    const driftP = easeInOutCubic(subProgress(p, 0.55, 1.0));
    pitchDeg = lerp(43, 59, liftP) - 2.0 * driftP;
    yawDeg = lerp(-6.5, 0.8, liftP) + 1.2 * driftP;
    cameraZoom = lerp(1.24, 0.96, liftP) + 0.03 * driftP;
    panX = lerp(0.50, 0.50, liftP) + 0.02 * driftP;
    panY = lerp(0.27, 0.44, liftP) - 0.02 * driftP;

    const pressRaw = subProgress(p, 0.10, 0.72);
    const pressP = easeInOutCubic(pressRaw);
    const bounceRaw = subProgress(p, 0.15, 0.85);

    // Home team circulates cleanly while stretching width on both touchlines
    lb = mixCoord(S1_LB, { x: 0.28, y: 0.71 }, pressP);
    rb = mixCoord(S1_RB, { x: 0.74, y: 0.69 }, pressP);
    lm = mixCoord(S1_LM, { x: 0.14, y: 0.44 }, pressP);
    cm = mixCoord(S1_CM, { x: 0.51, y: 0.54 }, pressP);
    rm = mixCoord(S1_RM, { x: 0.86, y: 0.42 }, pressP);
    st = mixCoord(S1_ST, { x: 0.48, y: 0.27 }, pressP);

    haloCm = 0.75;
    haloRm = 0.65;
    haloRb = 0.55;

    // Opponent wingers (#7 & #11) push HIGH forward to press -> leaving wide flanks completely empty!
    const oRmHigh: Coord = { x: 0.26, y: 0.60 };
    const oLmHigh: Coord = { x: 0.74, y: 0.59 };
    oRm = mixCoord(S1_O_RM, oRmHigh, pressP);
    oLm = mixCoord(S1_O_LM, oLmHigh, pressP);
    oCm = mixCoord(S1_O_CM, { x: 0.50, y: 0.48 }, pressP);
    oSt = mixCoord(S1_O_ST, { x: 0.52, y: 0.65 }, pressP);
    oCbR = { x: 0.36, y: 0.24 };
    oCbL = { x: 0.64, y: 0.24 };

    oppDangerCbR = 0.92;
    oppDangerCbL = 0.92;
    oppDangerRm = 0.68;
    oppDangerLm = 0.68;

    // Live ball circulation: CM -> RB -> back to CM ready to switch wide
    if (bounceRaw < 0.5) {
      const leg = subProgress(bounceRaw, 0.0, 0.5);
      const bPt = mixCoord(cm, rb, easeInOutCubic(leg));
      ball = {
        x: bPt.x,
        y: bPt.y,
        z: passHeightZ(leg, 0.016),
        scale: 1.06,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(
          (u) => {
            const pt = mixCoord(cm, rb, easeInOutCubic(u));
            return { x: pt.x, y: pt.y, z: passHeightZ(u, 0.016) };
          },
          leg
        ),
      };
    } else {
      const leg = subProgress(bounceRaw, 0.5, 1.0);
      const bPt = mixCoord(rb, cm, easeInOutCubic(leg));
      ball = {
        x: bPt.x,
        y: bPt.y,
        z: passHeightZ(leg, 0.016),
        scale: 1.06,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(
          (u) => {
            const pt = mixCoord(rb, cm, easeInOutCubic(u));
            return { x: pt.x, y: pt.y, z: passHeightZ(u, 0.016) };
          },
          leg
        ),
      };
    }

    // Red pressing arrows showing both opponent wingers stepping high forward
    if (pressRaw > 0.04) {
      arrows.push({
        points: [S1_O_RM, { x: 0.24, y: 0.52 }, oRmHigh],
        color: 'red',
        progress: easeOutExpo(pressRaw),
        opacity: 0.88,
        dashed: true,
      });
      arrows.push({
        points: [S1_O_LM, { x: 0.76, y: 0.51 }, oLmHigh],
        color: 'red',
        progress: easeOutExpo(pressRaw),
        opacity: 0.88,
        dashed: true,
      });
    }

    // Red isolation link highlighting the 2 lone CBs left behind
    const pulse = 0.6 + 0.4 * Math.sin(timeSec * 10);
    lines.push({
      from: oCbR,
      to: oCbL,
      color: 'red',
      dashed: true,
      width: 3.2,
      opacity: 0.92,
      progress: 1,
    });
    turfBadges.push({
      x: 0.50,
      y: 0.19,
      z: 0.045,
      text: 'مدافعين معزولين ⚠️',
      tone: 'red',
      pulse,
      opacity: easeOutExpo(subProgress(p, 0.16, 0.36)),
    });

    // BOTH wide flank spaces behind the high-pressing wingers light up in pulsing crimson!
    const flanksOp = easeOutExpo(subProgress(p, 0.26, 0.56));
    if (flanksOp > 0.02) {
      zoneBoxes.push({
        xMin: 0.06,
        xMax: 0.29,
        yMin: 0.22,
        yMax: 0.45,
        tone: 'red',
        label: 'مساحة مفتوحة ⚠️',
        pulse,
        opacity: flanksOp * 0.92,
      });
      zoneBoxes.push({
        xMin: 0.71,
        xMax: 0.94,
        yMin: 0.22,
        yMax: 0.45,
        tone: 'red',
        label: 'مساحة مفتوحة ⚠️',
        pulse,
        opacity: flanksOp * 0.92,
      });
    }
  }
  // =========================================================================
  // SCENE 3 (0:10 – 0:17 | 7.0s) — الخطوة 1: الزيادة العددية 2 ضد 1 وسحب المدافع
  // - Dynamic zoom onto the RIGHT FLANK
  // - Golden switch pass CM -> RM + explosive RB OVERLAP -> clear 2 ضد 1 vs oLm!
  // - Opponent left CB (oCbL #5) is forced wide (dashed RED arrow)
  // - Massive PULSING RED DANGER CIRCLE opens right in the vacated central gap!
  // =========================================================================
  else if (sceneIndex === 2) {
    topCallout = '1️⃣ اعمل 2 ضد 1 عالطرف واسحب المدافع';
    topCalloutTone = 'gold';
    captionTone = 'gold';

    // 2-stage dynamic zoom: swing onto Right Flank 2v1 -> tighten slightly toward vacated center
    const camStage1 = easeInOutCubic(subProgress(p, 0.0, 0.48));
    const camStage2 = easeInOutCubic(subProgress(p, 0.48, 1.0));
    pitchDeg = lerp(57, 48, camStage1) - 2.5 * camStage2;
    yawDeg = lerp(2.0, 6.2, camStage1) - 1.5 * camStage2;
    cameraZoom = lerp(0.99, 1.18, camStage1) + 0.03 * camStage2;
    panX = lerp(0.52, 0.64, camStage1) - 0.04 * camStage2;
    panY = lerp(0.42, 0.35, camStage1) - 0.03 * camStage2;

    const cmStart: Coord = { x: 0.51, y: 0.54 };
    const rmStart: Coord = { x: 0.86, y: 0.42 };
    const rmEnd: Coord = { x: 0.82, y: 0.35 };
    const rbStart: Coord = { x: 0.74, y: 0.69 };
    const rbOverlapEnd: Coord = { x: 0.91, y: 0.34 };

    const passRaw = subProgress(p, 0.04, 0.30);
    const overlapRaw = subProgress(p, 0.16, 0.64);
    const overlapP = easeInOutCubic(overlapRaw);
    const pullDefRaw = subProgress(p, 0.36, 0.84);
    const pullDefP = easeInOutCubic(pullDefRaw);

    lb = { x: 0.28, y: 0.70 };
    rb = quadBezier(rbStart, { x: 0.92, y: 0.54 }, rbOverlapEnd, overlapP);
    lm = mixCoord({ x: 0.14, y: 0.44 }, { x: 0.18, y: 0.39 }, pullDefP);
    cm = mixCoord(cmStart, { x: 0.52, y: 0.52 }, pullDefP);
    rm = mixCoord(rmStart, rmEnd, easeInOutCubic(subProgress(p, 0.05, 0.40)));
    st = mixCoord({ x: 0.48, y: 0.27 }, { x: 0.45, y: 0.25 }, pullDefP);

    trailRb = buildSprintTrail(rbStart, rbOverlapEnd, overlapRaw, 6);
    trailRm = buildSprintTrail(rmStart, rmEnd, subProgress(p, 0.05, 0.40), 4);
    haloRm = 0.96;
    haloRb = lerp(0.55, 0.98, overlapP);
    emeraldRb = 0.55 * overlapP;
    haloCm = 0.68;
    haloSt = 0.62;

    // Opponent left winger (oLm #11) scrambles back to face 2v1; opponent left CB (oCbL #5) is FORCED out wide!
    const oCbLStart: Coord = { x: 0.64, y: 0.24 };
    const oCbLPulled: Coord = { x: 0.78, y: 0.28 };
    const oLmStart: Coord = { x: 0.74, y: 0.59 };
    const oLmScramble: Coord = { x: 0.80, y: 0.42 };

    oCbR = { x: 0.36, y: 0.24 };
    oCbL = mixCoord(oCbLStart, oCbLPulled, pullDefP);
    oLm = mixCoord(oLmStart, oLmScramble, easeInOutCubic(subProgress(p, 0.08, 0.48)));
    oCm = mixCoord({ x: 0.50, y: 0.48 }, { x: 0.63, y: 0.42 }, pullDefP);
    oRm = mixCoord({ x: 0.26, y: 0.60 }, { x: 0.24, y: 0.46 }, pullDefP);
    oSt = { x: 0.52, y: 0.62 };

    oppDangerLm = 0.85;
    oppDangerCbL = 0.98;
    oppDangerCbR = 0.58;

    // Golden switch pass arrow CM -> RM
    arrows.push({
      points: [cmStart, { x: 0.72, y: 0.47 }, rmEnd],
      color: 'gold',
      progress: easeOutExpo(Math.max(0.14, passRaw)),
      opacity: 0.95,
      dashed: false,
    });

    // Golden curved OVERLAP arrow for RB creating the 2v1!
    if (overlapRaw > 0.02) {
      arrows.push({
        points: [rbStart, { x: 0.94, y: 0.54 }, rbOverlapEnd],
        color: 'gold',
        progress: easeOutExpo(overlapRaw),
        opacity: 0.92,
        dashed: false,
      });
    }

    // Ball flies sharply CM -> RM, then RM holds / baits on the 2v1 right flank
    if (p < 0.30) {
      const bPt = quadBezier(cmStart, { x: 0.72, y: 0.47 }, rmEnd, easeInOutCubic(passRaw));
      ball = {
        x: bPt.x,
        y: bPt.y,
        z: passHeightZ(passRaw, 0.025),
        scale: 1.07,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(
          (u) => {
            const pt = quadBezier(cmStart, { x: 0.72, y: 0.47 }, rmEnd, easeInOutCubic(u));
            return { x: pt.x, y: pt.y, z: passHeightZ(u, 0.025) };
          },
          passRaw
        ),
      };
    } else {
      ball = {
        x: rm.x - 0.022,
        y: rm.y - 0.014,
        z: 0,
        scale: 1.07,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    }

    // 2v1 Overload badge + subtle golden highlight box around RM + RB vs oLm
    const overloadBadgeOp = easeOutExpo(subProgress(p, 0.24, 0.46));
    if (overloadBadgeOp > 0.02) {
      const goldPulse = 0.65 + 0.35 * Math.sin(timeSec * 10);
      polygons.push({
        points: [
          { x: 0.77, y: 0.31 },
          { x: 0.94, y: 0.31 },
          { x: 0.94, y: 0.45 },
          { x: 0.77, y: 0.45 },
        ],
        fill: 'rgba(245, 183, 0, 0.16)',
        stroke: 'rgba(245, 183, 0, 0.82)',
        opacity: overloadBadgeOp * 0.9,
      });
      turfBadges.push({
        x: 0.86,
        y: 0.28,
        z: 0.055,
        text: '2 ضد 1 ⚡',
        tone: 'gold',
        pulse: goldPulse,
        opacity: overloadBadgeOp,
      });
    }

    // Dashed RED arrow clearly showing opponent's left CB (#5) being dragged out of the center!
    if (pullDefRaw > 0.02) {
      arrows.push({
        points: [oCbLStart, { x: 0.72, y: 0.24 }, oCbLPulled],
        color: 'red',
        progress: easeOutExpo(pullDefRaw),
        opacity: 0.96,
        dashed: true,
      });
    }

    // PULSING RED DANGER CIRCLE in the vacated central void left behind by oCbL!
    const voidOp = easeOutExpo(subProgress(p, 0.46, 0.72));
    if (voidOp > 0.02) {
      const pulse = 0.55 + 0.45 * Math.sin(timeSec * 12);
      const circleScale = 0.92 + 0.14 * pulse;
      polygons.push({
        points: buildCirclePolygon(0.56, 0.24, 0.118 * circleScale, 0.076 * circleScale, 28),
        fill: `rgba(239, 68, 68, ${(0.22 + 0.12 * pulse).toFixed(3)})`,
        stroke: 'rgba(248, 113, 113, 0.96)',
        opacity: voidOp,
      });
      polygons.push({
        points: buildCirclePolygon(0.56, 0.24, 0.068 * circleScale, 0.044 * circleScale, 24),
        fill: `rgba(239, 68, 68, ${(0.28 + 0.14 * pulse).toFixed(3)})`,
        stroke: 'rgba(252, 165, 165, 0.85)',
        opacity: voidOp * 0.9,
      });
      zoneBoxes.push({
        xMin: 0.46,
        xMax: 0.66,
        yMin: 0.18,
        yMax: 0.30,
        tone: 'red',
        label: 'فراغ العمق ⚠️',
        pulse,
        opacity: voidOp * 0.88,
      });
    }
  }
  // =========================================================================
  // SCENE 4 (0:17 – 0:25 | 8.0s) — الخطوة 2 و 3: تثبيت آخر مدافع + اختراق الرجل الثالث
  // - Smooth Tracking Shot into the central pocket
  // - STEP 2: ST runs diagonally opposite (dashed GOLD arrow + 🔒 pin icon/badge)
  //   pinning the last CB (oCbR #4) completely away from center!
  // - STEP 3: CM (Third Man!) explodes from deep along EMERALD GREEN arrow into
  //   the pulsing RED central void!
  // - Curved GOLDEN Passing Arc slices from RM -> CM 1v1 vs GK!
  // =========================================================================
  else if (sceneIndex === 3) {
    topCallout = '2️⃣ المهاجم يثبّت.. 3️⃣ والوسط يخترق! 🎯';
    topCalloutTone = 'emerald';
    captionTone = 'gold';

    // Smooth 2-stage tracking shot sweeping from right wing into central breakthrough
    const track1 = easeInOutCubic(subProgress(p, 0.0, 0.48));
    const track2 = easeInOutCubic(subProgress(p, 0.48, 1.0));
    pitchDeg = lerp(45.5, 42, track1) - 1.5 * track2;
    yawDeg = lerp(4.7, -3.5, track1) - 1.5 * track2;
    cameraZoom = lerp(1.21, 1.15, track1) + 0.09 * track2;
    panX = lerp(0.60, 0.50, track1) + 0.01 * track2;
    panY = lerp(0.32, 0.25, track1) - 0.03 * track2;

    const stStart: Coord = { x: 0.45, y: 0.25 };
    const stPinEnd: Coord = { x: 0.22, y: 0.185 };
    const cmStart: Coord = { x: 0.52, y: 0.52 };
    const cmBurstEnd: Coord = { x: 0.55, y: 0.21 };
    const rmPos: Coord = { x: 0.82, y: 0.35 };
    const rbPos: Coord = { x: 0.91, y: 0.34 };

    const oCbRStart: Coord = { x: 0.36, y: 0.24 };
    const oCbRPinned: Coord = { x: 0.255, y: 0.21 };

    const stPinRaw = subProgress(p, 0.04, 0.50);
    const stPinP = easeInOutCubic(stPinRaw);
    const cmBurstRaw = subProgress(p, 0.18, 0.82);
    const cmBurstP = easeInOutCubic(cmBurstRaw);
    const slicePassRaw = subProgress(p, 0.42, 0.84);
    const slicePassP = easeInOutCubic(slicePassRaw);

    lb = { x: 0.28, y: 0.70 };
    rb = mixCoord(rbPos, { x: 0.90, y: 0.31 }, stPinP);
    lm = mixCoord({ x: 0.18, y: 0.39 }, { x: 0.16, y: 0.32 }, stPinP);
    rm = { ...rmPos };
    st = mixCoord(stStart, stPinEnd, stPinP);
    cm = mixCoord(cmStart, cmBurstEnd, cmBurstP);

    trailSt = buildSprintTrail(stStart, stPinEnd, stPinRaw, 5);
    trailCm = buildSprintTrail(cmStart, cmBurstEnd, cmBurstRaw, 7);

    haloSt = 0.94;
    haloRm = 0.88;
    haloCm = 1.0;
    emeraldCm = lerp(0.35, 1.0, cmBurstP);

    // Opponent backline ripped completely apart: oCbR pinned far left, oCbL trapped wide right!
    oCbR = mixCoord(oCbRStart, oCbRPinned, easeInOutCubic(subProgress(p, 0.08, 0.54)));
    oCbL = mixCoord({ x: 0.78, y: 0.28 }, { x: 0.81, y: 0.31 }, stPinP);
    oLm = { x: 0.80, y: 0.42 };
    oCm = mixCoord({ x: 0.63, y: 0.42 }, { x: 0.67, y: 0.39 }, cmBurstP);
    oRm = { x: 0.24, y: 0.44 };
    oSt = { x: 0.52, y: 0.60 };

    oppDangerCbR = 0.98;
    oppDangerCbL = 0.88;

    // Persistent pulsing RED danger circle inside the massive central void
    const redPulse = 0.55 + 0.45 * Math.sin(timeSec * 13);
    const cScale = 0.95 + 0.13 * redPulse;
    polygons.push({
      points: buildCirclePolygon(0.55, 0.22, 0.125 * cScale, 0.082 * cScale, 28),
      fill: `rgba(239, 68, 68, ${(0.20 + 0.12 * redPulse).toFixed(3)})`,
      stroke: 'rgba(248, 113, 113, 0.94)',
      opacity: 0.92,
    });

    // STEP 2: Dashed yellow/gold diagonal decoy arrow for ST + dashed red drag + LOCK/PIN badge!
    arrows.push({
      points: [stStart, { x: 0.34, y: 0.21 }, stPinEnd],
      color: 'gold',
      progress: easeOutExpo(Math.max(0.10, stPinRaw)),
      opacity: 0.92,
      dashed: true,
    });
    arrows.push({
      points: [oCbRStart, { x: 0.30, y: 0.22 }, oCbRPinned],
      color: 'red',
      progress: easeOutExpo(subProgress(p, 0.08, 0.54)),
      opacity: 0.85,
      dashed: true,
    });

    // Pin / Lock turf badge right beside ST & pinned CB #4
    const pinBadgeOp = easeOutExpo(subProgress(p, 0.24, 0.46));
    if (pinBadgeOp > 0.02) {
      turfBadges.push({
        x: 0.24,
        y: 0.135,
        z: 0.055,
        text: '🔒 تثبيت آخر مدافع',
        tone: 'gold',
        pulse: 0.7 + 0.3 * Math.sin(timeSec * 10),
        opacity: pinBadgeOp,
      });
    }

    // STEP 3: Glowing EMERALD GREEN arrow for CM (Third-Man Run from deep into red central void!)
    if (cmBurstRaw > 0.01) {
      arrows.push({
        points: [cmStart, { x: 0.535, y: 0.365 }, cmBurstEnd],
        color: 'emerald',
        progress: easeOutExpo(cmBurstRaw),
        opacity: 0.98,
        dashed: false,
      });
    }

    const thirdManBadgeOp = easeOutExpo(subProgress(p, 0.30, 0.52));
    if (thirdManBadgeOp > 0.02 && p < 0.82) {
      turfBadges.push({
        x: 0.55,
        y: 0.34,
        z: 0.05,
        text: 'الرجل الثالث ⚡',
        tone: 'emerald',
        pulse: 0.72 + 0.28 * Math.sin(timeSec * 12),
        opacity: thirdManBadgeOp * (1 - subProgress(p, 0.74, 0.82)),
      });
    }

    // Curved GOLDEN PASSING ARC slicing between the split defenders from RM -> CM!
    const sliceFrom: Coord = { x: rmPos.x - 0.022, y: rmPos.y - 0.014 };
    const sliceCtrl: Coord = { x: 0.71, y: 0.205 };
    const sliceTo: Coord = { x: cmBurstEnd.x + 0.01, y: cmBurstEnd.y - 0.015 };

    if (p >= 0.32) {
      passPreviews.push({
        points: [sliceFrom, sliceCtrl, sliceTo],
        color: 'gold',
        opacity: 0.96 * easeOutExpo(subProgress(p, 0.32, 0.56)),
        pulsePhase: (timeSec * 1.8) % 1,
      });
    }

    if (p < 0.42) {
      ball = {
        x: sliceFrom.x,
        y: sliceFrom.y,
        z: 0,
        scale: 1.08,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    } else if (p < 0.84) {
      const bPt = quadBezier(sliceFrom, sliceCtrl, sliceTo, slicePassP);
      ball = {
        x: bPt.x,
        y: bPt.y,
        z: passHeightZ(slicePassRaw, 0.032),
        scale: 1.1,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(
          (u) => {
            const pt = quadBezier(sliceFrom, sliceCtrl, sliceTo, easeInOutCubic(u));
            return { x: pt.x, y: pt.y, z: passHeightZ(u, 0.032) };
          },
          slicePassRaw,
          7,
          0.038
        ),
      };
    } else {
      // CM traps cleanly 1v1 vs GK!
      ball = {
        x: cm.x - 0.014,
        y: cm.y - 0.022,
        z: 0,
        scale: 1.1,
        opacity: 1,
        isShot: false,
        trail: [],
      };
      turfBadges.push({
        x: 0.55,
        y: 0.145,
        z: 0.06,
        text: 'انفراد 1 ضد 1 ⚡',
        tone: 'emerald',
        pulse: 0.8 + 0.2 * Math.sin(timeSec * 14),
        opacity: easeOutExpo(subProgress(p, 0.84, 0.96)),
      });
    }
  }
  // =========================================================================
  // SCENE 5 (0:25 – 0:30 | 5.0s) — الإنهاء والـ Seamless Loop
  // - 0:25.0–0:26.7 (p=0.00..0.34): Lethal far-corner curled shot past diving GK
  // - 0:26.7–0:27.1 (p=0.34..0.42): EXACT 0.4s CINEMATIC SLOW-MOTION at net touch
  //   (0.08 * 5.0s = 0.40s!) with emerald net ripple & golden flash!
  // - 0:27.1–0:30.0 (p=0.42..1.00): Fast camera whip-back & smooth reset returning
  //   camera & all 14 discs to exact 0.0s Loop Start!
  // =========================================================================
  else {
    topCallout = 'الحلقة 2: كسر الـ \u20663-2-1\u2069 🔥 | تابع للمزيد';
    topCalloutTone = 'gold';
    captionTone = 'gold';

    const SHOT_END_P = 0.34;  // 25.0 + 1.7 = 26.7s
    const SLOMO_END_P = 0.42; // 26.7 + 0.4 = 27.1s (EXACT 0.4s slow-motion impact!)

    const cmFinishStart: Coord = { x: 0.55, y: 0.21 };
    const cmFinishStrike: Coord = { x: 0.52, y: 0.175 };
    const farCornerGoal: Coord = { x: 0.435, y: 0.015 };
    const farCornerNetDeep: Coord = { x: 0.43, y: 0.008 };

    if (p < SLOMO_END_P) {
      const strideP = easeInOutCubic(subProgress(p, 0.0, 0.16));
      const shotFlightP = subProgress(p, 0.10, SHOT_END_P);
      const slomoP = subProgress(p, SHOT_END_P, SLOMO_END_P);

      const impactZoomP = easeInOutCubic(subProgress(p, 0.0, SLOMO_END_P));
      pitchDeg = lerp(40.5, 38.5, impactZoomP);
      yawDeg = lerp(-5.0, -1.5, impactZoomP);
      cameraZoom = lerp(1.24, 1.30, impactZoomP);
      panX = lerp(0.51, 0.47, impactZoomP);
      panY = lerp(0.22, 0.15, impactZoomP);

      lb = { x: 0.28, y: 0.70 };
      rb = { x: 0.90, y: 0.31 };
      lm = { x: 0.16, y: 0.32 };
      rm = { x: 0.82, y: 0.35 };
      st = { x: 0.22, y: 0.185 };
      cm = mixCoord(cmFinishStart, cmFinishStrike, strideP);
      haloCm = 1.0;
      emeraldCm = 0.96;

      // GK dives toward wrong side while curled shot bends into far corner
      oGk = mixCoord(OPP_GK, { x: 0.545, y: 0.095 }, easeOutExpo(subProgress(p, 0.14, SLOMO_END_P)));
      oCbR = { x: 0.255, y: 0.21 };
      oCbL = { x: 0.81, y: 0.31 };
      oLm = { x: 0.80, y: 0.42 };
      oCm = { x: 0.67, y: 0.39 };
      oRm = { x: 0.24, y: 0.44 };
      oSt = { x: 0.52, y: 0.60 };

      if (p < 0.10) {
        ball = {
          x: cm.x - 0.015,
          y: cm.y - 0.022,
          z: 0,
          scale: 1.1,
          opacity: 1,
          isShot: false,
          trail: [],
        };
      } else if (p < SHOT_END_P) {
        const shotCtrl: Coord = { x: 0.47, y: 0.09 };
        const bPt = quadBezier(cmFinishStrike, shotCtrl, farCornerGoal, easeInOutCubic(shotFlightP));
        const bZ = Math.sin(clamp01(shotFlightP) * Math.PI) * 0.058;
        ball = {
          x: bPt.x,
          y: bPt.y,
          z: bZ,
          scale: 1.14,
          opacity: 1,
          isShot: true,
          trail: buildBallTrail3D(
            (u) => {
              const pt = quadBezier(cmFinishStrike, shotCtrl, farCornerGoal, easeInOutCubic(u));
              return { x: pt.x, y: pt.y, z: Math.sin(clamp01(u) * Math.PI) * 0.058 };
            },
            shotFlightP,
            7,
            0.036
          ),
        };
        if (shotFlightP > 0.82) {
          const touch = subProgress(shotFlightP, 0.82, 1.0);
          netRippleStrength = touch * 0.85;
          goalFlashOpacity = touch * 0.6;
        }
      } else {
        // EXACT 0.4s CINEMATIC SLOW-MOTION at net touch!
        const bPt = mixCoord(farCornerGoal, farCornerNetDeep, slomoP);
        ball = {
          x: bPt.x,
          y: bPt.y,
          z: lerp(0.028, 0.018, slomoP),
          scale: 1.15,
          opacity: 1,
          isShot: true,
          trail: [{ x: 0.45, y: 0.04, z: 0.036 }],
        };
        netRippleStrength = 1.0 - 0.12 * slomoP;
        goalFlashOpacity = 0.72 * (1 - 0.3 * slomoP);
      }
    } else {
      // Phase B (27.1s–30.0s): Fast cinematic whip-back & smooth reset to EXACT 0.0s Loop Start!
      const resetP = easeInOutCubic(subProgress(p, SLOMO_END_P, 1.0));

      pitchDeg = lerp(38.5, LOOP_START_CAM.pitchDeg, resetP);
      yawDeg = lerp(-1.5, LOOP_START_CAM.yawDeg, resetP);
      cameraZoom = lerp(1.30, LOOP_START_CAM.zoom, resetP);
      panX = lerp(0.47, LOOP_START_CAM.panX, resetP);
      panY = lerp(0.15, LOOP_START_CAM.panY, resetP);

      lb = mixCoord({ x: 0.28, y: 0.70 }, START_LB, resetP);
      rb = mixCoord({ x: 0.90, y: 0.31 }, START_RB, resetP);
      lm = mixCoord({ x: 0.16, y: 0.32 }, START_LM, resetP);
      cm = mixCoord(cmFinishStrike, START_CM, resetP);
      rm = mixCoord({ x: 0.82, y: 0.35 }, START_RM, resetP);
      st = mixCoord({ x: 0.22, y: 0.185 }, START_ST, resetP);

      oGk = mixCoord({ x: 0.545, y: 0.095 }, OPP_GK, resetP);
      oCbR = mixCoord({ x: 0.255, y: 0.21 }, OPP_CB_R, resetP);
      oCbL = mixCoord({ x: 0.81, y: 0.31 }, OPP_CB_L, resetP);
      oLm = mixCoord({ x: 0.80, y: 0.42 }, OPP_LM, resetP);
      oCm = mixCoord({ x: 0.67, y: 0.39 }, OPP_CM, resetP);
      oRm = mixCoord({ x: 0.24, y: 0.44 }, OPP_RM, resetP);
      oSt = mixCoord({ x: 0.52, y: 0.60 }, OPP_ST, resetP);

      haloCm = lerp(0.95, 0.5, resetP);
      haloLb = lerp(0.2, 0.7, resetP);
      netRippleStrength = lerp(0.8, 0, Math.min(1, resetP * 2.5));
      goalFlashOpacity = lerp(0.45, 0, Math.min(1, resetP * 2.5));

      const loopBallStart: Coord = { x: START_LB.x + 0.02, y: START_LB.y - 0.015 };
      const bPt = mixCoord(farCornerNetDeep, loopBallStart, resetP);
      ball = {
        x: bPt.x,
        y: bPt.y,
        z: Math.sin(resetP * Math.PI) * 0.03,
        scale: lerp(1.12, 1.06, resetP),
        opacity: 1,
        isShot: false,
        trail: [],
      };

      // Clean gold engagement pill floating gracefully during reset
      const ctaOp = easeOutExpo(subProgress(p, 0.52, 0.72)) * (1 - subProgress(p, 0.92, 1.0));
      if (ctaOp > 0.02) {
        turfBadges.push({
          x: 0.50,
          y: 0.34,
          z: 0.06,
          text: 'ابعتها لقروب الحجز وتابع للمزيد 🔥',
          tone: 'gold',
          pulse: 0.7 + 0.3 * Math.sin(timeSec * 8),
          opacity: ctaOp,
        });
      }
    }
  }

  // Build exact 7v7 = 14 tactical discs (7 Champagne-Gold + 7 Dark-Red/Slate Opponent 2-3-1)
  const tokens: TokenVisual[] = [
    // Opponent 2-3-1 (7 discs: GK + 2 CB + 3 MID + 1 ST)
    {
      id: 'O1',
      label: 'GK',
      team: 'opponent',
      x: oGk.x,
      y: oGk.y,
      facingRad: Math.PI / 2,
      opacity: 0.96,
      dangerLevel: 0.32,
      goldHalo: 0,
      dangerRing: 0,
      trail: [],
    },
    {
      id: 'O2',
      label: '4',
      team: 'opponent',
      x: oCbR.x,
      y: oCbR.y,
      facingRad: Math.PI / 2,
      opacity: 0.98,
      dangerLevel: Math.max(0.32, oppDangerCbR),
      goldHalo: 0,
      dangerRing: oppDangerCbR,
      trail: [],
    },
    {
      id: 'O3',
      label: '5',
      team: 'opponent',
      x: oCbL.x,
      y: oCbL.y,
      facingRad: Math.PI / 2,
      opacity: 0.98,
      dangerLevel: Math.max(0.32, oppDangerCbL),
      goldHalo: 0,
      dangerRing: oppDangerCbL,
      trail: [],
    },
    {
      id: 'O4',
      label: '7',
      team: 'opponent',
      x: oRm.x,
      y: oRm.y,
      facingRad: Math.PI / 2,
      opacity: 0.94,
      dangerLevel: Math.max(0.32, oppDangerRm),
      goldHalo: 0,
      dangerRing: oppDangerRm,
      trail: [],
    },
    {
      id: 'O5',
      label: '6',
      team: 'opponent',
      x: oCm.x,
      y: oCm.y,
      facingRad: Math.PI / 2,
      opacity: 0.94,
      dangerLevel: 0.32,
      goldHalo: 0,
      dangerRing: 0,
      trail: [],
    },
    {
      id: 'O6',
      label: '11',
      team: 'opponent',
      x: oLm.x,
      y: oLm.y,
      facingRad: Math.PI / 2,
      opacity: 0.95,
      dangerLevel: Math.max(0.32, oppDangerLm),
      goldHalo: 0,
      dangerRing: oppDangerLm,
      trail: [],
    },
    {
      id: 'O7',
      label: '9',
      team: 'opponent',
      x: oSt.x,
      y: oSt.y,
      facingRad: Math.PI / 2,
      opacity: 0.92,
      dangerLevel: 0.32,
      goldHalo: 0,
      dangerRing: 0,
      trail: [],
    },

    // Home Champagne-Gold 7v7 (7 discs: GK + 2 DEF + 3 MID + 1 ST)
    {
      id: 'GK',
      label: 'GK',
      team: 'gold',
      x: gk.x,
      y: gk.y,
      facingRad: -Math.PI / 2,
      opacity: 0.96,
      dangerLevel: 0,
      goldHalo: 0.18,
      emeraldHalo: 0,
      dangerRing: 0,
      trail: [],
    },
    {
      id: 'LB',
      label: 'LB',
      team: 'gold',
      x: lb.x,
      y: lb.y,
      facingRad: -Math.PI / 2,
      opacity: 1,
      dangerLevel: 0,
      goldHalo: haloLb,
      emeraldHalo: 0,
      dangerRing: 0,
      trail: [],
    },
    {
      id: 'RB',
      label: 'RB',
      team: 'gold',
      x: rb.x,
      y: rb.y,
      facingRad: -Math.PI / 2,
      opacity: 1,
      dangerLevel: 0,
      goldHalo: haloRb,
      emeraldHalo: emeraldRb,
      dangerRing: 0,
      trail: trailRb,
    },
    {
      id: 'LM',
      label: 'LM',
      team: 'gold',
      x: lm.x,
      y: lm.y,
      facingRad: -Math.PI / 2,
      opacity: 1,
      dangerLevel: 0,
      goldHalo: 0.25,
      emeraldHalo: 0,
      dangerRing: 0,
      trail: [],
    },
    {
      id: 'CM',
      label: 'CM',
      team: 'gold',
      x: cm.x,
      y: cm.y,
      facingRad: -Math.PI / 2,
      opacity: 1,
      dangerLevel: 0,
      goldHalo: haloCm,
      emeraldHalo: emeraldCm,
      dangerRing: 0,
      trail: trailCm,
    },
    {
      id: 'RM',
      label: 'RM',
      team: 'gold',
      x: rm.x,
      y: rm.y,
      facingRad: -Math.PI / 2,
      opacity: 1,
      dangerLevel: 0,
      goldHalo: haloRm,
      emeraldHalo: 0,
      dangerRing: 0,
      trail: trailRm,
    },
    {
      id: 'ST',
      label: 'ST',
      team: 'gold',
      x: st.x,
      y: st.y,
      facingRad: -Math.PI / 2,
      opacity: 1,
      dangerLevel: 0,
      goldHalo: haloSt,
      emeraldHalo: 0,
      dangerRing: 0,
      trail: trailSt,
    },
  ];

  const camera: Camera3D = {
    pitchDeg,
    yawDeg,
    zoom: cameraZoom,
    panX,
    panY,
  };

  const bidiSafeSub = subtitleFull.replace(/(\d+-\d+-\d+)/g, '\u2066$1\u2069');
  const activeCaptionChunk = resolveActiveCaptionChunk(
    bidiSafeSub,
    startSec,
    endSec,
    t,
    sceneIndex,
    p,
    captionTone
  );

  return {
    timeSec: t,
    totalDurationSec,
    progress01,
    sceneIndex,
    localProgress: p,
    topCallout,
    topCalloutTone,
    topCalloutPopScale,
    subtitleText: subtitleFull,
    activeCaptionChunk,
    // Anti-theft embedded 3D "MAYDAN" watermark right inside the center circle (15–18% opacity)
    showGrass231Watermark: 0.90,
    grassWatermarkText: 'MAYDAN',
    grassWatermarkStyle: 'center-circle-brand',
    camera,
    cameraZoom: camera.zoom,
    cameraFocus: { x: camera.panX, y: camera.panY },
    freezeFrameStrength,
    rewindEffectStrength: 0,
    goalFlashOpacity,
    netRippleStrength,
    energyWallStrength: 0,
    energyWallPoints: [],
    spotlightConeStrength: 0,
    passPreviews,
    turfBadges,
    zoneBoxes,
    tokens,
    ball,
    lines,
    polygons,
    corridor: null,
    arrows,
    shieldArc,
    saveCard,
    watermarkText: 'MAYDAN',
    watermarkOpacity: 0.52,
    reelsSafeBottom: true,
    cinematicBroadcastPolish: true,
  };
}

/**
 * Dedicated 9:16 Cover Art frame showcasing the Scene 1 freeze-frame hook
 * with dual crimson flank exposure zones and embedded 3D MAYDAN center-circle watermark.
 */
export function evaluate7v7Break231CoverFrame(): MaydanFrameState {
  const base = evaluateMaydan7v7Break231Frame(2.8, PRESET_7V7_BREAK_231_BEAT_ENDS);
  return {
    ...base,
    topCallout: 'ثغرة خطة الـ \u20662-3-1\u2069 — كسرها بـ 3 خطوات! ❌',
    topCalloutTone: 'red',
    topCalloutPopScale: 1.0,
    subtitleText: '',
    activeCaptionChunk: null,
    watermarkOpacity: 0.88,
    watermarkText: 'MAYDAN',
  };
}
