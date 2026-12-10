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
  TokenVisual,
  TurfBadgeVisual,
  VisionConeVisual,
  clamp01,
  easeInOutCubic,
  easeOutExpo,
  lerp,
} from './choreography';
import {
  PRESET_POSITION001_BEAT_ENDS,
  PRESET_POSITION001_SCENE_META,
} from './presets';

function subProgress(p: number, start: number, end: number): number {
  if (end <= start) return p >= end ? 1 : 0;
  return clamp01((p - start) / (end - start));
}

function mixCoord(a: Coord, b: Coord, t: number): Coord {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function quadBezierCoord(p0: Coord, p1: Coord, p2: Coord, t: number): Coord {
  const k = clamp01(t);
  const mt = 1 - k;
  return {
    x: mt * mt * p0.x + 2 * mt * k * p1.x + k * k * p2.x,
    y: mt * mt * p0.y + 2 * mt * k * p1.y + k * k * p2.y,
  };
}

function computePopScale(elapsedInScene: number): number {
  if (elapsedInScene < 0.22) {
    const k = clamp01(elapsedInScene / 0.22);
    return k < 0.65
      ? lerp(0.9, 1.05, easeOutExpo(k / 0.65))
      : lerp(1.05, 1.0, (k - 0.65) / 0.35);
  }
  return 1.0;
}

function passHeightZ(leg: number, peakZ = 0.032): number {
  const u = clamp01(leg);
  if (u < 0.76) {
    return Math.sin((u / 0.76) * Math.PI) * peakZ;
  }
  const b = (u - 0.76) / 0.24;
  return Math.sin(b * Math.PI) * (peakZ * 0.22);
}

function buildBallTrail3D(
  evalPt: (u: number) => Coord3D,
  leg: number,
  steps = 6,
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

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * clamp01(t);
}

/**
 * Builds a clean glowing emerald passing corridor polygon between two pitch coordinates.
 */
function buildCorridorPolygon(
  from: Coord,
  to: Coord,
  halfWidth: number,
  opacity: number
): PolygonOverlay {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.max(0.001, Math.hypot(dx, dy));
  const nx = (-dy / len) * halfWidth;
  const ny = (dx / len) * halfWidth;
  return {
    points: [
      { x: from.x + nx, y: from.y + ny },
      { x: to.x + nx, y: to.y + ny },
      { x: to.x - nx, y: to.y - ny },
      { x: from.x - nx, y: from.y - ny },
    ],
    fill: 'rgba(16, 185, 129, 0.22)',
    stroke: 'rgba(52, 211, 153, 0.84)',
    opacity,
  };
}

// =========================================================================
// CANONICAL 6v6 TACTICAL SETUP — MAYDAN POSITION INTELLIGENCE EPISODE 001
// Topic: Defensive Midfielder / Pivot (#6) — Cover Shadow Escape & 45° Half-Turn
// Format: Full 6v6 (6 Home Gold Discs vs 6 Opponent Slate Discs — REUSING EXACT
// EXISTING APP OBSIDIAN PITCH, EXISTING CIRCULAR 3D DISCS & 3D FOOTBALL).
// STRICTLY ZERO HUMANS, FACES, LIMBS, SILHOUETTES, OR LIVING CREATURES.
// =========================================================================

// Home Team (2-1-2 + GK = 6 discs)
const HOME_GK_1: Coord = { x: 0.50, y: 0.89 };
const HOME_DEF_4: Coord = { x: 0.58, y: 0.75 }; // Right-Back / Defender (starts with ball)
const HOME_DEF_5: Coord = { x: 0.25, y: 0.76 }; // Left-Back / Defender (back-line support)
const HOME_PIVOT_6_TRAPPED: Coord = { x: 0.50, y: 0.49 }; // Trapped inside Opp #9 cover shadow
const HOME_PIVOT_6_OPEN: Coord = { x: 0.71, y: 0.48 }; // 2 tactical paces right, outside shadow
const HOME_RW_7: Coord = { x: 0.83, y: 0.30 }; // Right Forward / Winger (forward target)
const HOME_ST_9: Coord = { x: 0.34, y: 0.27 }; // Left Forward / Striker (forward target)

// Opponent Team (2-2-1 / 2-1-2 + GK = 6 discs)
const OPP_GK_1: Coord = { x: 0.50, y: 0.10 };
const OPP_DEF_4: Coord = { x: 0.38, y: 0.22 }; // Marking Home #9
const OPP_DEF_5: Coord = { x: 0.67, y: 0.23 }; // Marking Home #7 (slightly tucked inside)
const OPP_MID_8: Coord = { x: 0.37, y: 0.46 }; // Midfielder ready to jump & intercept #6
const OPP_W_7: Coord = { x: 0.23, y: 0.60 }; // Pressing Winger tracking Home #5
const OPP_ST_9: Coord = { x: 0.54, y: 0.62 }; // Pressing Striker casting red cover shadow over #6

const DEFAULT_SUBS = PRESET_POSITION001_SCENE_META.map((m) => m.defaultSubtitle);

/**
 * Evaluates a complete deterministic 3D broadcast frame for:
 * MAYDAN — POSITION INTELLIGENCE — EPISODE 001 (30.0s, 6 scenes, full 6v6 setup)
 */
export function evaluateMaydanPosition001Frame(
  timeSec: number,
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = PRESET_POSITION001_BEAT_ENDS,
  subtitleLines: string[] = DEFAULT_SUBS
): MaydanFrameState {
  const totalDurationSec = getTotalDuration(beatEndsOrSchedule);
  const progress01 = clamp01(timeSec / Math.max(0.1, totalDurationSec));
  const win = resolveSceneWindow(timeSec, beatEndsOrSchedule);
  const { sceneIndex, startSec, endSec, localProgress: p } = win;
  const elapsedInScene = Math.max(0, timeSec - startSec);
  const meta = PRESET_POSITION001_SCENE_META[sceneIndex] ?? PRESET_POSITION001_SCENE_META[0]!;

  // Home 6 discs positions & states
  let h1: Coord = { ...HOME_GK_1 };
  let h4: Coord = { ...HOME_DEF_4 };
  let h5: Coord = { ...HOME_DEF_5 };
  let h6: Coord = { ...HOME_PIVOT_6_TRAPPED };
  let h7: Coord = { ...HOME_RW_7 };
  let h9: Coord = { ...HOME_ST_9 };

  // Opponent 6 discs positions & states
  let o1: Coord = { ...OPP_GK_1 };
  let o4: Coord = { ...OPP_DEF_4 };
  let o5: Coord = { ...OPP_DEF_5 };
  let o8: Coord = { ...OPP_MID_8 };
  let o7: Coord = { ...OPP_W_7 };
  let o9: Coord = { ...OPP_ST_9 };

  // Opacities (all 12 discs active across the full 6v6 match; dimmed gracefully in Scene 5 save card)
  let opH1 = 0.92;
  let opH4 = 1;
  let opH5 = 0.94;
  let opH6 = 1;
  let opH7 = 0.95;
  let opH9 = 0.95;

  let opO1 = 0.88;
  let opO4 = 0.92;
  let opO5 = 0.92;
  let opO8 = 0.96;
  let opO7 = 0.92;
  let opO9 = 0.98;

  // Facing angles
  let fH1 = -Math.PI / 2;
  let fH4 = Math.atan2(h6.y - h4.y, h6.x - h4.x);
  let fH5 = -Math.PI / 2 + 0.18;
  let fH6 = Math.atan2(h4.y - h6.y, h4.x - h6.x);
  let fH7 = Math.PI / 2 + 0.25;
  let fH9 = Math.PI / 2 - 0.15;

  let fO1 = Math.PI / 2;
  let fO4 = Math.PI / 2;
  let fO5 = Math.PI / 2;
  let fO8 = 0.2;
  let fO7 = Math.PI / 2;
  let fO9 = Math.atan2(h4.y - o9.y, h4.x - o9.x);

  // Subtle gold focus highlight on #6 so viewer always tracks the pivot inside the full 6v6 shape
  let haloH4 = 0.28;
  let haloH5 = 0.18;
  let haloH6 = 0.72;
  let haloH7 = 0.16;
  let haloH9 = 0.16;
  let emeraldH6 = 0;
  let emeraldH7 = 0;
  let dangerRingH6 = 0;
  let dangerRingO9 = 0;
  let dangerRingO8 = 0;
  let dangerLvlO9 = 0.25;
  let dangerLvlO8 = 0.18;

  let trailH6: Coord[] = [];
  let trailH7: Coord[] = [];
  let trailH9: Coord[] = [];
  let trailO9: Coord[] = [];
  let trailO8: Coord[] = [];

  // Visual overlays (strictly clean & uncluttered — one primary tactical graphic per beat)
  const lines: MaydanFrameState['lines'] = [];
  const polygons: PolygonOverlay[] = [];
  const arrows: CurvedArrowVisual[] = [];
  const passPreviews: PassPreviewArcVisual[] = [];
  const turfBadges: TurfBadgeVisual[] = [];
  const visionCones: VisionConeVisual[] = [];
  let saveCard: SaveCardVisual | null = null;

  let topCallout = meta.topCallout;
  let topCalloutTone: 'gold' | 'red' | 'emerald' | 'white' = 'gold';
  let topCalloutPopScale = computePopScale(elapsedInScene);
  let captionTone: 'gold' | 'red' = 'gold';
  let seriesBadgeText: string | null = null;

  // Watermark stays hidden during Scenes 1–5 and shows ONLY the font-safe series bar in Scene 6
  let watermarkText = 'MAYDAN  •  EP 01 / 11  •  NEXT: EP 02';
  let watermarkOpacity = 0;

  let rewindEffectStrength = 0;
  let freezeFrameStrength = 0;

  // Camera defaults
  let pitchDeg = 52;
  let yawDeg = 0;
  let cameraZoom = 1.06;
  let panX = 0.50;
  let panY = 0.52;
  let shakeX = 0;
  let shakeY = 0;

  let ball: BallVisual = {
    x: h4.x - 0.032,
    y: h4.y - 0.032,
    z: 0,
    scale: 1.06,
    opacity: 1,
    isShot: false,
    trail: [],
  };

  // =========================================================================
  // SCENE 1 (0:00.0 – 0:02.5 | 2.5s) — SCROLL-STOP HOOK
  // Low-angle tactical sightline behind #4 looking toward #6 across the full
  // 6v6 pitch. Opp #9 presses #4 casting a sharp translucent red cover-shadow
  // cone over #6. #6 pulses a gold call ring that shatters into a red X at 0:00.8.
  // =========================================================================
  if (sceneIndex === 0) {
    topCallout = 'يطلب الكرة.. لكنه ميت تكتيكياً ❌';
    topCalloutTone = 'red';
    captionTone = 'red';

    const camP = easeInOutCubic(p);
    // Shatter moment locked to 0:00.8s (p = 0.8 / 2.5 = 0.32)
    const shatterRaw = subProgress(p, 0.30, 0.50);
    const shatterP = easeOutExpo(shatterRaw);

    pitchDeg = lerp(37, 42, camP);
    yawDeg = lerp(-4.0, 2.0, camP);
    cameraZoom = lerp(1.16, 1.11, camP);
    panX = lerp(0.55, 0.52, camP);
    panY = lerp(0.58, 0.54, camP);

    if (p >= 0.30 && p <= 0.46) {
      const amp = 0.003 * Math.sin(((p - 0.30) / 0.16) * Math.PI);
      shakeX = Math.sin(timeSec * 68) * amp;
      shakeY = Math.cos(timeSec * 56) * amp * 0.5;
    }

    // Opp #9 steps slightly up to press #4, casting the red shadow directly over #6
    o9 = {
      x: lerp(OPP_ST_9.x - 0.008, OPP_ST_9.x + 0.004, camP),
      y: lerp(OPP_ST_9.y - 0.015, OPP_ST_9.y + 0.008, camP),
    };
    fH4 = Math.atan2(h6.y - h4.y, h6.x - h4.x);
    fH6 = Math.atan2(h4.y - h6.y, h4.x - h6.x);
    fO9 = Math.atan2(h4.y - o9.y, h4.x - o9.x);
    fO8 = Math.atan2(h6.y - o8.y, h6.x - o8.x);

    // #6 gold demand pulse ring -> shatters into red danger ring + red X at 0:00.8
    haloH6 = lerp(0.98, 0.14, shatterP);
    dangerRingH6 = shatterP * (0.85 + 0.15 * Math.sin(timeSec * 14));
    dangerLvlO9 = 0.52 + 0.25 * shatterP;
    dangerRingO9 = 0.35 + 0.22 * shatterP;
    haloH4 = 0.52;

    // Sharp translucent glowing red cover-shadow cone cast backward by Opp #9 over Home #6
    const shadowAngle = Math.atan2(o9.y - h4.y, o9.x - h4.x);
    visionCones.push({
      x: o9.x,
      y: o9.y,
      facingRad: shadowAngle,
      spreadRad: 0.62,
      range: 0.27,
      color: 'red',
      opacity: 0.90,
      strokeBorder: true,
    });

    if (shatterP > 0.22) {
      turfBadges.push({
        x: h6.x,
        y: h6.y - 0.055,
        z: 0.06,
        text: '❌ ميت تكتيكياً',
        tone: 'red',
        pulse: 0.55 + 0.45 * Math.sin(timeSec * 10),
        opacity: clamp01((shatterP - 0.22) * 2.2),
      });
    }

    ball = {
      x: h4.x - 0.032,
      y: h4.y - 0.032,
      z: 0,
      scale: 1.08,
      opacity: 1,
      isShot: false,
      trail: [],
    };
  }
  // =========================================================================
  // SCENE 2 (0:02.5 – 0:09.0 | 6.5s) — CONSEQUENCE + SHARE MIRROR
  // Smooth crane-up showing full 6v6 collapse. #4 forces pass into red shadow
  // -> Opp #9 & #8 snap inward, intercept at ~0:05.0, launch red counter arrow
  // toward Home #1 -> crisp 0.3s rewind at 0:08.7 resetting all 12 discs.
  // =========================================================================
  else if (sceneIndex === 1) {
    const isSecondBeat = p >= 0.46; // 0:02.5 + 0.46*6.5 = 0:05.5s
    topCallout = isSecondBeat ? 'مرتدة فورية.. أو صراخ عالفاضي!' : 'فخّ ظل التغطية ❌';
    topCalloutTone = 'red';
    captionTone = 'red';
    if (isSecondBeat) {
      const subElapsed = Math.max(0, (p - 0.46) * (endSec - startSec));
      topCalloutPopScale = computePopScale(subElapsed);
    }

    const craneP = easeInOutCubic(subProgress(p, 0.0, 0.34));
    const passRaw = subProgress(p, 0.14, 0.39); // Intercepted cleanly at ~0:05.0s
    const interceptP = easeOutExpo(subProgress(p, 0.38, 0.72));
    const rewindRaw = subProgress(p, 0.945, 1.0); // Crisp 0.35s rewind at 0:08.7–0:09.0
    const rewindP = easeInOutCubic(rewindRaw);
    rewindEffectStrength = Math.sin(rewindRaw * Math.PI);

    pitchDeg = lerp(42, 56, craneP);
    yawDeg = lerp(2.0, -4.5, craneP) * (1 - rewindP * 0.75);
    cameraZoom = lerp(1.10, 1.03, craneP);
    panX = 0.50;
    panY = lerp(0.54, 0.52, craneP);

    if (p >= 0.37 && p <= 0.48) {
      const amp = 0.004 * Math.sin(((p - 0.37) / 0.11) * Math.PI);
      shakeX = Math.sin(timeSec * 72) * amp;
      shakeY = Math.cos(timeSec * 60) * amp * 0.5;
    }

    const interceptPt: Coord = { x: 0.535, y: 0.59 };
    const snapIn = easeInOutCubic(subProgress(p, 0.22, 0.42));
    const counterRun = easeInOutCubic(subProgress(p, 0.42, 0.84));
    const activeFactor = 1 - rewindP;

    // #4 and #5 caught out of shape; #7 & #9 stranded high ahead
    h4 = mixCoord(HOME_DEF_4, { x: 0.64, y: 0.70 }, counterRun * 0.65 * activeFactor);
    h5 = mixCoord(HOME_DEF_5, { x: 0.21, y: 0.68 }, counterRun * 0.55 * activeFactor);
    h6 = { ...HOME_PIVOT_6_TRAPPED };
    h7 = mixCoord(HOME_RW_7, { x: 0.85, y: 0.24 }, counterRun * 0.5 * activeFactor);
    h9 = mixCoord(HOME_ST_9, { x: 0.32, y: 0.22 }, counterRun * 0.5 * activeFactor);

    // Opp #9 and #8 snap inward on the pass, then Opp #9 surges toward Home #1
    const o9AtIntercept = mixCoord(OPP_ST_9, interceptPt, snapIn);
    const o9CounterPos = mixCoord(o9AtIntercept, { x: 0.52, y: 0.78 }, counterRun);
    o9 = mixCoord(o9CounterPos, OPP_ST_9, rewindP);

    const o8SnapPos = mixCoord(OPP_MID_8, { x: 0.43, y: 0.56 }, snapIn);
    const o8SupportPos = mixCoord(o8SnapPos, { x: 0.40, y: 0.70 }, counterRun);
    o8 = mixCoord(o8SupportPos, OPP_MID_8, rewindP);

    // Opp #7 joins the counter-attack left wing
    o7 = mixCoord(OPP_W_7, { x: 0.30, y: 0.73 }, counterRun * 0.75 * activeFactor);

    trailO9 = rewindRaw < 0.05 ? buildSprintTrail(interceptPt, { x: 0.52, y: 0.78 }, subProgress(p, 0.42, 0.84), 5) : [];
    trailO8 = rewindRaw < 0.05 ? buildSprintTrail(OPP_MID_8, { x: 0.40, y: 0.70 }, subProgress(p, 0.24, 0.78), 4) : [];

    fH4 = Math.atan2(o9.y - h4.y, o9.x - h4.x);
    fH6 = Math.atan2(o9.y - h6.y, o9.x - h6.x);
    fO9 = Math.PI / 2;
    fO8 = Math.PI / 2 - 0.15;

    dangerLvlO9 = (0.65 + 0.35 * interceptP) * activeFactor;
    dangerLvlO8 = (0.45 + 0.45 * interceptP) * activeFactor;
    dangerRingO9 = (0.5 + 0.5 * interceptP) * activeFactor;
    dangerRingO8 = (0.35 + 0.55 * interceptP) * activeFactor;
    dangerRingH6 = (0.55 + 0.35 * Math.sin(timeSec * 9)) * activeFactor;
    haloH6 = 0.22 + 0.55 * rewindP;

    // Cover shadow visible before interception
    if (p < 0.48) {
      const shadowAngle = Math.atan2(o9.y - h4.y, o9.x - h4.x);
      visionCones.push({
        x: o9.x,
        y: o9.y,
        facingRad: shadowAngle,
        spreadRad: 0.62,
        range: 0.27,
        color: 'red',
        opacity: 0.88 * (1 - subProgress(p, 0.36, 0.48)),
        strokeBorder: true,
      });
    }

    // Blazing red counter-attack arrow straight toward Home #1 after interception
    if (interceptP > 0.04 && rewindRaw < 0.5) {
      const arrowFade = 1 - subProgress(rewindRaw, 0.0, 0.5);
      arrows.push({
        points: [
          interceptPt,
          { x: 0.53, y: 0.73 },
          { x: 0.50, y: 0.85 },
        ],
        color: 'red',
        progress: clamp01(interceptP * 1.15),
        opacity: 0.96 * arrowFade,
        dashed: false,
      });

      turfBadges.push({
        x: interceptPt.x,
        y: interceptPt.y - 0.055,
        z: 0.06,
        text: 'مرتدة فورية ❌',
        tone: 'red',
        pulse: 0.5 + 0.5 * Math.sin(timeSec * 12),
        opacity: clamp01(interceptP * 1.5) * arrowFade,
      });
    }

    // Ball forced into shadow -> intercepted by Opp #9 -> driven toward Home #1 -> rewound
    if (p < 0.14) {
      ball = { x: h4.x - 0.032, y: h4.y - 0.032, z: 0, scale: 1.06, opacity: 1, isShot: false, trail: [] };
    } else if (p < 0.39) {
      const bStart = { x: h4.x - 0.02, y: h4.y - 0.02 };
      const bPos = mixCoord(bStart, interceptPt, easeInOutCubic(passRaw));
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: passHeightZ(passRaw, 0.022),
        scale: 1.06,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(
          (u) => {
            const pt = mixCoord(bStart, interceptPt, easeInOutCubic(u));
            return { x: pt.x, y: pt.y, z: passHeightZ(u, 0.022) };
          },
          passRaw
        ),
      };
    } else {
      const cPos = mixCoord({ x: o9.x, y: o9.y + 0.032 }, { x: h4.x - 0.032, y: h4.y - 0.032 }, rewindP);
      ball = {
        x: cPos.x,
        y: cPos.y,
        z: rewindRaw > 0 ? Math.sin(rewindRaw * Math.PI) * 0.03 : 0,
        scale: 1.06,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    }
  }
  // =========================================================================
  // SCENE 3 (0:09.0 – 0:15.5 | 6.5s) — REVEAL #1: WHERE TO STAND & MOVE
  // High diagonal 60° view showing full 6v6 spacing cleanly reset.
  // Beat 1 (0:09.0–0:12.0): Thin gold 180° radar scan arc sweeps behind #6.
  // Beat 2 (0:12.0–0:15.5): #6 slides 2 paces right outside Opp #9's red
  // cover shadow -> bright glowing green passing corridor opens #4 -> #6!
  // =========================================================================
  else if (sceneIndex === 2) {
    const isSecondBeat = p >= 0.46; // 0:09.0 + 0.46*6.5 = 0:12.0s
    topCallout = isSecondBeat ? '2. خطوتان خارج الظل ✅' : '1. امسح الملعب قبل التمريرة';
    topCalloutTone = isSecondBeat ? 'emerald' : 'gold';
    captionTone = 'gold';
    if (isSecondBeat) {
      const subElapsed = Math.max(0, (p - 0.46) * (endSec - startSec));
      topCalloutPopScale = computePopScale(subElapsed);
    }

    const scanP = subProgress(p, 0.06, 0.42);
    const slideRaw = subProgress(p, 0.40, 0.74);
    const slideP = easeInOutCubic(slideRaw);
    const laneBloom = easeOutExpo(subProgress(p, 0.64, 0.94));

    pitchDeg = 60;
    yawDeg = lerp(-4.5, 4.5, easeInOutCubic(p));
    cameraZoom = lerp(1.06, 1.10, easeInOutCubic(p));
    panX = lerp(0.50, 0.55, slideP);
    panY = 0.52;

    // #6 glides smoothly 2 tactical paces right into the open pocket outside the red cover shadow
    h6 = mixCoord(HOME_PIVOT_6_TRAPPED, HOME_PIVOT_6_OPEN, slideP);
    trailH6 = buildSprintTrail(HOME_PIVOT_6_TRAPPED, HOME_PIVOT_6_OPEN, slideRaw, 5);
    // #7 holds wide right channel; #9 pins Opp #4/#5
    h7 = mixCoord(HOME_RW_7, { x: 0.85, y: 0.29 }, easeInOutCubic(p));
    h9 = mixCoord(HOME_ST_9, { x: 0.36, y: 0.26 }, easeInOutCubic(p));

    fH4 = Math.atan2(h6.y - h4.y, h6.x - h4.x);
    fO9 = Math.atan2(h4.y - o9.y, h4.x - o9.x);
    fO8 = Math.atan2(h6.y - o8.y, h6.x - o8.x);
    const scanSweep = Math.sin(scanP * Math.PI * 2) * 0.85;
    fH6 = slideRaw > 0.12
      ? Math.atan2(h4.y - h6.y, h4.x - h6.x)
      : -Math.PI / 2 + scanSweep;

    haloH4 = 0.44;
    haloH6 = 0.82 + 0.16 * laneBloom;
    emeraldH6 = laneBloom * 0.88;
    dangerLvlO9 = 0.45 * (1 - laneBloom * 0.5);

    // Crimson cover-shadow cone stays fixed behind Opp #9 so #6's clean exit is unmistakable
    const shadowAngle = Math.atan2(o9.y - h4.y, o9.x - h4.x);
    visionCones.push({
      x: o9.x,
      y: o9.y,
      facingRad: shadowAngle,
      spreadRad: 0.60,
      range: 0.26,
      color: 'red',
      opacity: lerp(0.84, 0.48, laneBloom),
      strokeBorder: true,
    });

    // Beat 1: Thin gold 180° radar scan arc behind #6
    if (scanP > 0.01 && scanP < 0.99) {
      const scanFade = Math.sin(scanP * Math.PI);
      visionCones.push({
        x: h6.x,
        y: h6.y,
        facingRad: -Math.PI / 2 + Math.sin(scanP * Math.PI * 2) * 0.5,
        spreadRad: Math.PI * 0.90,
        range: 0.19,
        color: 'gold',
        opacity: 0.78 * scanFade,
        strokeBorder: true,
      });
    }

    // Beat 2: Clean green step arrow -> Bright glowing green passing corridor #4 -> #6
    if (slideRaw > 0.04 && slideRaw < 0.94) {
      arrows.push({
        points: [HOME_PIVOT_6_TRAPPED, HOME_PIVOT_6_OPEN],
        color: 'emerald',
        progress: easeOutExpo(slideRaw),
        opacity: 0.90 * (1 - subProgress(p, 0.78, 0.94)),
        dashed: false,
      });
    }

    if (laneBloom > 0.04) {
      polygons.push(buildCorridorPolygon(h4, h6, 0.036, 0.92 * laneBloom));
      passPreviews.push({
        points: [h4, h6],
        color: 'emerald',
        opacity: 0.92 * laneBloom,
        pulsePhase: (timeSec * 1.45) % 1,
      });
      turfBadges.push({
        x: (h4.x + h6.x) * 0.5 + 0.095,
        y: (h4.y + h6.y) * 0.5,
        z: 0.035,
        text: 'ممر تمرير مفتوح ✓',
        tone: 'emerald',
        pulse: 0.45 + 0.4 * Math.sin(timeSec * 6.5),
        opacity: laneBloom,
      });
    }

    ball = {
      x: h4.x + 0.028,
      y: h4.y - 0.032,
      z: 0,
      scale: 1.06,
      opacity: 1,
      isShot: false,
      trail: [],
    };
  }
  // =========================================================================
  // SCENE 4 (0:15.5 – 0:22.5 | 7.0s) — REVEAL #2: 45° HALF-TURN & FORWARD PASS
  // Dynamic zoom-in toward #6 on the 45° touch -> 1 smooth touch bypasses
  // Opp #9 & #8 -> smooth pull-back as #6 threads a clean forward pass into
  // open space for #7 (with #9 making a supporting diagonal run into the box)!
  // Persistent small corner badge: '01 / 11'
  // =========================================================================
  else if (sceneIndex === 3) {
    const isSecondBeat = p >= 0.47; // 0:15.5 + 0.47*7.0 = 0:18.8s
    topCallout = isSecondBeat ? 'كسر خطّين + تمريرة حاسمة للأمام ⚡' : '3. استلام بزاوية 45°';
    topCalloutTone = isSecondBeat ? 'gold' : 'emerald';
    captionTone = 'gold';
    seriesBadgeText = '01 / 11';
    if (isSecondBeat) {
      const subElapsed = Math.max(0, (p - 0.47) * (endSec - startSec));
      topCalloutPopScale = computePopScale(subElapsed);
    }

    // Pass #4 -> #6 arrives at ~0:16.8s (p = 1.3 / 7.0 = 0.186)
    const passInRaw = subProgress(p, 0.03, 0.21);
    const halfTurnP = easeInOutCubic(subProgress(p, 0.06, 0.25));
    const touchBreakRaw = subProgress(p, 0.22, 0.52);
    const touchBreakP = easeOutExpo(touchBreakRaw);
    const forwardPassRaw = subProgress(p, 0.52, 0.88);
    const forwardPassP = easeInOutCubic(forwardPassRaw);

    // Steady 1.00x broadcast framing throughout Scene 4 (no real-time zoom/scale stutter)
    pitchDeg = 56;
    yawDeg = 0;
    cameraZoom = 1.0;
    panX = 0.50;
    panY = 0.47;

    // #6 receives in open pocket, takes 1 silky touch forward past Opp #9 & #8
    const p6BreakEnd: Coord = { x: 0.67, y: 0.39 };
    h6 = mixCoord(HOME_PIVOT_6_OPEN, p6BreakEnd, touchBreakP);
    trailH6 = buildSprintTrail(HOME_PIVOT_6_OPEN, p6BreakEnd, touchBreakRaw, 5);

    // #7 darts into open right-channel space to receive #6's forward pass; #9 runs diagonally into the box!
    const h7Start: Coord = { x: 0.85, y: 0.29 };
    const h7Target: Coord = { x: 0.80, y: 0.17 };
    h7 = mixCoord(h7Start, h7Target, easeInOutCubic(subProgress(p, 0.36, 0.88)));
    trailH7 = buildSprintTrail(h7Start, h7Target, subProgress(p, 0.36, 0.88), 5);

    const h9Start: Coord = { x: 0.36, y: 0.26 };
    const h9Target: Coord = { x: 0.49, y: 0.18 };
    h9 = mixCoord(h9Start, h9Target, easeInOutCubic(subProgress(p, 0.42, 0.92)));
    trailH9 = buildSprintTrail(h9Start, h9Target, subProgress(p, 0.42, 0.92), 5);

    // Pressing opponents #9 and #8 lunge late and get beaten cleanly behind the ball
    const chaseP = easeInOutCubic(subProgress(p, 0.16, 0.60));
    o9 = mixCoord(OPP_ST_9, { x: 0.63, y: 0.56 }, chaseP);
    o8 = mixCoord(OPP_MID_8, { x: 0.55, y: 0.47 }, chaseP);
    // Opponent defenders #4 and #5 get stretched by the 2v1/3v2 attack
    o5 = mixCoord(OPP_DEF_5, { x: 0.64, y: 0.24 }, chaseP * 0.6);
    o4 = mixCoord(OPP_DEF_4, { x: 0.41, y: 0.23 }, chaseP * 0.6);

    // #6 opens body orientation to exact 45° half-turn before contact, then faces forward toward #7
    const backFacing = Math.atan2(h4.y - h6.y, h4.x - h6.x);
    const halfTurnFacing = -Math.PI * 0.34; // Crisp 45° open angle upfield-right toward #7 & #9
    fH6 = lerpAngle(backFacing, halfTurnFacing, halfTurnP);
    fH4 = Math.atan2(h6.y - h4.y, h6.x - h4.x);
    fH7 = Math.atan2(h6.y - h7.y, h6.x - h7.x);
    fH9 = -Math.PI / 2 + 0.3;
    fO9 = Math.atan2(h6.y - o9.y, h6.x - o9.x);
    fO8 = Math.atan2(h6.y - o8.y, h6.x - o8.x);

    const pressureDissolve = 1 - easeOutExpo(subProgress(p, 0.24, 0.50));
    dangerLvlO9 = 0.68 * pressureDissolve;
    dangerLvlO8 = 0.68 * pressureDissolve;
    dangerRingO9 = 0.55 * pressureDissolve;
    dangerRingO8 = 0.55 * pressureDissolve;
    haloH6 = 0.92;
    emeraldH6 = 0.85 * (1 - subProgress(p, 0.58, 0.82));
    haloH7 = 0.35 + 0.65 * forwardPassP;
    emeraldH7 = 0.85 * subProgress(p, 0.65, 0.95);
    haloH9 = 0.25 + 0.45 * forwardPassP;

    // Green corridor from #4 -> #6 fades cleanly once received
    const corridorFade = 1 - subProgress(p, 0.22, 0.38);
    if (corridorFade > 0.02) {
      polygons.push(buildCorridorPolygon(h4, HOME_PIVOT_6_OPEN, 0.034, 0.78 * corridorFade));
    }

    // Glowing green 45° half-turn arc on #6
    const arcOpacity = easeOutExpo(subProgress(p, 0.08, 0.22)) * (1 - subProgress(p, 0.58, 0.74));
    if (arcOpacity > 0.02) {
      visionCones.push({
        x: h6.x,
        y: h6.y,
        facingRad: halfTurnFacing,
        spreadRad: Math.PI / 4, // Exact 45° arc
        range: 0.16,
        color: 'emerald',
        opacity: 0.92 * arcOpacity,
        strokeBorder: true,
      });
      turfBadges.push({
        x: h6.x + 0.105,
        y: h6.y - 0.03,
        z: 0.045,
        text: '45°',
        tone: 'emerald',
        pulse: 0.55 + 0.45 * Math.sin(timeSec * 8),
        opacity: arcOpacity,
      });
    }

    // Beat 2: Clean glowing green forward pass line #6 -> #7 + subtle gold diagonal run arrow for #9
    const forwardVisualP = easeOutExpo(subProgress(p, 0.46, 0.86));
    if (forwardVisualP > 0.02) {
      arrows.push({
        points: [p6BreakEnd, { x: 0.76, y: 0.27 }, h7Target],
        color: 'emerald',
        progress: forwardVisualP,
        opacity: 0.96,
        dashed: false,
      });
      arrows.push({
        points: [h9Start, { x: 0.42, y: 0.21 }, h9Target],
        color: 'gold',
        progress: easeOutExpo(subProgress(p, 0.50, 0.90)),
        opacity: 0.82,
        dashed: true,
      });
    }

    // Ball motion: #4 -> #6 (0:15.5–0:16.8) -> 1-touch forward break -> forward pass into #7's stride!
    if (p < 0.21) {
      const bFrom = { x: h4.x + 0.022, y: h4.y - 0.028 };
      const bTo = { x: HOME_PIVOT_6_OPEN.x - 0.015, y: HOME_PIVOT_6_OPEN.y + 0.012 };
      const bPos = mixCoord(bFrom, bTo, easeInOutCubic(passInRaw));
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: passHeightZ(passInRaw, 0.028),
        scale: 1.08,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(
          (u) => {
            const pt = mixCoord(bFrom, bTo, easeInOutCubic(u));
            return { x: pt.x, y: pt.y, z: passHeightZ(u, 0.028) };
          },
          passInRaw
        ),
      };
    } else if (p < 0.52) {
      const bFrom = { x: HOME_PIVOT_6_OPEN.x - 0.015, y: HOME_PIVOT_6_OPEN.y + 0.012 };
      const bTo = { x: p6BreakEnd.x + 0.012, y: p6BreakEnd.y - 0.032 };
      const bPos = mixCoord(bFrom, bTo, touchBreakP);
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: Math.sin(touchBreakP * Math.PI) * 0.014,
        scale: 1.08,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(
          (u) => {
            const pt = mixCoord(bFrom, bTo, easeOutExpo(u));
            return { x: pt.x, y: pt.y, z: Math.sin(easeOutExpo(u) * Math.PI) * 0.014 };
          },
          touchBreakRaw,
          4
        ),
      };
    } else {
      const bFrom = { x: p6BreakEnd.x + 0.012, y: p6BreakEnd.y - 0.032 };
      const bCtrl = { x: 0.76, y: 0.27 };
      const bTo = { x: h7Target.x - 0.02, y: h7Target.y + 0.025 };
      const bPos = quadBezierCoord(bFrom, bCtrl, bTo, forwardPassP);
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: passHeightZ(forwardPassRaw, 0.032),
        scale: 1.08,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(
          (u) => {
            const pt = quadBezierCoord(bFrom, bCtrl, bTo, easeInOutCubic(u));
            return { x: pt.x, y: pt.y, z: passHeightZ(u, 0.032) };
          },
          forwardPassRaw,
          6
        ),
      };
    }
  }
  // =========================================================================
  // SCENE 5 (0:22.5 – 0:26.0 | 3.5s) — RAPID SAVE CARD (PAUSE + SAVE TRIGGER)
  // Clean 90° top-down overhead view of the existing 6v6 pitch softly dimmed,
  // spotlighting #6 at the center of the 2-1-2 shape below the stacked save
  // card with 3 sequential tactical symbols around #6:
  //   (1) Gold radar scan arc
  //   (2) Green lateral step arrow out of shadow
  //   (3) Green 45° forward pass arrow toward #7/#9
  // =========================================================================
  else if (sceneIndex === 4) {
    topCallout = '';
    topCalloutTone = 'gold';
    captionTone = 'gold';

    pitchDeg = 86;
    yawDeg = 0;
    cameraZoom = 1.06;
    panX = 0.50;
    panY = 0.54;

    // Spotlighting #6 cleanly in the lower-middle of the 2-1-2 shape below the stacked save card
    h6 = { x: 0.50, y: 0.64 };
    fH6 = -Math.PI * 0.34;
    haloH6 = 0.96;
    emeraldH6 = 0.72;

    // Surrounding 2-1-2 + GK and opponent discs softly dimmed so #6 + 3 symbols read cleanly
    h1 = { x: 0.50, y: 0.91 };
    h4 = { x: 0.70, y: 0.80 };
    h5 = { x: 0.30, y: 0.80 };
    h7 = { x: 0.76, y: 0.45 };
    h9 = { x: 0.28, y: 0.45 };

    o1 = { x: 0.50, y: 0.12 };
    o4 = { x: 0.34, y: 0.34 };
    o5 = { x: 0.66, y: 0.34 };
    o8 = { x: 0.34, y: 0.60 };
    o7 = { x: 0.22, y: 0.72 };
    o9 = { x: 0.46, y: 0.73 };

    opH1 = 0.22;
    opH4 = 0.30;
    opH5 = 0.28;
    opH7 = 0.46;
    opH9 = 0.42;
    opO1 = 0.14;
    opO4 = 0.18;
    opO5 = 0.18;
    opO8 = 0.20;
    opO7 = 0.16;
    opO9 = 0.22;
    dangerLvlO9 = 0;
    dangerLvlO8 = 0;

    // Sequential 3-step illumination synced with the 3 UI clicks (22.5s, 23.3s, 24.1s)
    const step1P = easeOutExpo(subProgress(p, 0.02, 0.24));
    const step2P = easeOutExpo(subProgress(p, 0.24, 0.48));
    const step3P = easeOutExpo(subProgress(p, 0.48, 0.74));

    // Symbol 1: Gold 180° radar scan arc behind #6
    if (step1P > 0.02) {
      visionCones.push({
        x: h6.x,
        y: h6.y,
        facingRad: Math.PI / 2,
        spreadRad: Math.PI * 0.88,
        range: 0.15,
        color: 'gold',
        opacity: 0.74 * step1P,
        strokeBorder: true,
      });
    }

    // Symbol 2: Green lateral step arrow out of shadow
    if (step2P > 0.02) {
      arrows.push({
        points: [{ x: h6.x + 0.065, y: h6.y }, { x: h6.x + 0.22, y: h6.y }],
        color: 'emerald',
        progress: step2P,
        opacity: 0.94 * step2P,
        dashed: false,
      });
    }

    // Symbol 3: Green 45° forward pass arrow toward #7/#9 + 45° arc
    if (step3P > 0.02) {
      visionCones.push({
        x: h6.x,
        y: h6.y,
        facingRad: -Math.PI * 0.34,
        spreadRad: Math.PI / 4,
        range: 0.14,
        color: 'emerald',
        opacity: 0.85 * step3P,
        strokeBorder: true,
      });
      arrows.push({
        points: [
          { x: h6.x + 0.03, y: h6.y - 0.04 },
          { x: h7.x - 0.03, y: h7.y + 0.04 },
        ],
        color: 'emerald',
        progress: step3P,
        opacity: 0.94 * step3P,
        dashed: false,
      });
      turfBadges.push({
        x: h6.x - 0.12,
        y: h6.y - 0.08,
        z: 0.04,
        text: '45°',
        tone: 'emerald',
        pulse: 0.5 + 0.35 * Math.sin(timeSec * 7),
        opacity: step3P,
      });
    }

    const visibleItems: string[] = [];
    if (step1P > 0.05) visibleItems.push('• امسح قبل التمريرة');
    if (step2P > 0.05) visibleItems.push('• اخرج من الظل');
    if (step3P > 0.05) visibleItems.push('• استلم 45° ومرّر للأمام');

    saveCard = {
      opacity: easeOutExpo(subProgress(p, 0.0, 0.16)),
      dimStrength: 0.42,
      title: 'قاعدة رقم 6 (احفظها):',
      items: visibleItems,
      placement: 'center-minimal',
    };

    ball = {
      x: h6.x + 0.038,
      y: h6.y - 0.032,
      z: 0,
      scale: 1.04,
      opacity: 0.95,
      isShot: false,
      trail: [],
    };
  }
  // =========================================================================
  // SCENE 6 (0:26.0 – 0:30.0 | 4.0s) — POLARIZED 6v6 DEBATE + FOLLOW ANCHOR
  // Wide cinematic hold on the full 6v6 pitch under opponent high press.
  // Path A (gold arrow holding/shifting inside central midfield pocket) vs
  // Path B (white-silver arrow dropping back between defenders #4 and #5).
  // Safe-Zone Series Bar (24% above bottom): "MAYDAN  •  EP 01 / 11  •  NEXT: EP 02"
  // =========================================================================
  else {
    topCallout = 'تحت الضغط العالي:\nيثبت بالنص 🆚 ينزل بين المدافعين؟';
    topCalloutTone = 'gold';
    captionTone = 'gold';
    watermarkText = 'MAYDAN  •  EP 01 / 11  •  NEXT: EP 02';
    watermarkOpacity = easeOutExpo(subProgress(p, 0.08, 0.32));

    const holdP = easeInOutCubic(p);
    pitchDeg = lerp(57, 60, holdP);
    yawDeg = lerp(-2.2, 2.2, holdP);
    cameraZoom = lerp(0.91, 0.89, holdP);
    panX = 0.50;
    panY = 0.64;

    // Full 6v6 under high press
    h1 = { ...HOME_GK_1 };
    h4 = { x: 0.64, y: 0.74 };
    h5 = { x: 0.34, y: 0.75 };
    h6 = { x: 0.50, y: 0.51 };
    h7 = { x: 0.80, y: 0.28 };
    h9 = { x: 0.28, y: 0.27 };

    o1 = { ...OPP_GK_1 };
    o4 = { x: 0.34, y: 0.22 };
    o5 = { x: 0.68, y: 0.23 };
    o9 = { x: 0.60, y: 0.61 };
    o8 = { x: 0.38, y: 0.52 };
    o7 = { x: 0.26, y: 0.63 };

    fH6 = -Math.PI / 2;
    fH4 = Math.atan2(h6.y - h4.y, h6.x - h4.x);
    fH5 = Math.atan2(h6.y - h5.y, h6.x - h5.x);
    fO9 = Math.atan2(h4.y - o9.y, h4.x - o9.x);
    fO8 = Math.atan2(h6.y - o8.y, h6.x - o8.x);
    haloH6 = 0.92;
    haloH4 = 0.35;
    haloH5 = 0.28;
    dangerLvlO9 = 0.42;
    dangerLvlO8 = 0.38;

    const pathAP = easeOutExpo(subProgress(p, 0.06, 0.46));
    const pathBP = easeOutExpo(subProgress(p, 0.18, 0.58));

    // Path A: Glowing gold lateral shift staying strictly inside the central midfield pocket (NOT pointing at #7)
    if (pathAP > 0.02) {
      arrows.push({
        points: [
          h6,
          { x: 0.57, y: 0.50 },
          { x: 0.63, y: 0.51 },
        ],
        color: 'gold',
        progress: pathAP,
        opacity: 0.96,
        dashed: false,
      });
      turfBadges.push({
        x: 0.59,
        y: 0.43,
        z: 0.045,
        text: 'يثبت بالنص',
        tone: 'gold',
        pulse: 0.5 + 0.4 * Math.sin(timeSec * 5),
        opacity: clamp01(pathAP * 1.4),
      });
    }

    // Path B: Glowing white-silver arrow dropping straight back between defenders #4 and #5
    if (pathBP > 0.02) {
      arrows.push({
        points: [
          h6,
          { x: 0.49, y: 0.63 },
          { x: 0.49, y: 0.74 },
        ],
        color: 'white',
        progress: pathBP,
        opacity: 0.95,
        dashed: false,
      });
      turfBadges.push({
        x: 0.49,
        y: 0.795,
        z: 0.045,
        text: 'ينزل بين المدافعين',
        tone: 'emerald',
        pulse: 0.5 + 0.4 * Math.sin(timeSec * 5 + 1.4),
        opacity: clamp01(pathBP * 1.4),
      });
    }

    ball = {
      x: h4.x - 0.036,
      y: h4.y - 0.025,
      z: 0,
      scale: 1.06,
      opacity: 1,
      isShot: false,
      trail: [],
    };
  }

  const camera: Camera3D = {
    pitchDeg,
    yawDeg,
    zoom: cameraZoom,
    panX: panX + shakeX,
    panY: panY + shakeY,
  };

  // Assemble exact 6v6 discs (12 tokens total) reusing the app's EXACT existing circular 3D puck style
  const tokens: TokenVisual[] = [
    // Home Team (2-1-2 + GK = 6 Gold Discs)
    {
      id: 'H1',
      team: 'gold',
      label: '1',
      x: h1.x,
      y: h1.y,
      dangerLevel: 0,
      goldHalo: 0.14,
      dangerRing: 0,
      facingRad: fH1,
      trail: [],
      opacity: opH1,
    },
    {
      id: 'H4',
      team: 'gold',
      label: '4',
      x: h4.x,
      y: h4.y,
      dangerLevel: 0,
      goldHalo: haloH4,
      dangerRing: 0,
      facingRad: fH4,
      trail: [],
      opacity: opH4,
    },
    {
      id: 'H5',
      team: 'gold',
      label: '5',
      x: h5.x,
      y: h5.y,
      dangerLevel: 0,
      goldHalo: haloH5,
      dangerRing: 0,
      facingRad: fH5,
      trail: [],
      opacity: opH5,
    },
    {
      id: 'H6',
      team: 'gold',
      label: '6',
      x: h6.x,
      y: h6.y,
      dangerLevel: 0,
      goldHalo: haloH6,
      emeraldHalo: emeraldH6,
      dangerRing: dangerRingH6,
      facingRad: fH6,
      trail: trailH6,
      opacity: opH6,
    },
    {
      id: 'H7',
      team: 'gold',
      label: '7',
      x: h7.x,
      y: h7.y,
      dangerLevel: 0,
      goldHalo: haloH7,
      emeraldHalo: emeraldH7,
      dangerRing: 0,
      facingRad: fH7,
      trail: trailH7,
      opacity: opH7,
    },
    {
      id: 'H9',
      team: 'gold',
      label: '9',
      x: h9.x,
      y: h9.y,
      dangerLevel: 0,
      goldHalo: haloH9,
      dangerRing: 0,
      facingRad: fH9,
      trail: trailH9,
      opacity: opH9,
    },
    // Opponent Team (2-2-1 / 2-1-2 + GK = 6 Opponent Discs)
    {
      id: 'O1',
      team: 'opponent',
      label: '1',
      x: o1.x,
      y: o1.y,
      dangerLevel: 0,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: fO1,
      trail: [],
      opacity: opO1,
    },
    {
      id: 'O4',
      team: 'opponent',
      label: '4',
      x: o4.x,
      y: o4.y,
      dangerLevel: 0.08,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: fO4,
      trail: [],
      opacity: opO4,
    },
    {
      id: 'O5',
      team: 'opponent',
      label: '5',
      x: o5.x,
      y: o5.y,
      dangerLevel: 0.08,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: fO5,
      trail: [],
      opacity: opO5,
    },
    {
      id: 'O7',
      team: 'opponent',
      label: '7',
      x: o7.x,
      y: o7.y,
      dangerLevel: 0.16,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: fO7,
      trail: [],
      opacity: opO7,
    },
    {
      id: 'O8',
      team: 'opponent',
      label: '8',
      x: o8.x,
      y: o8.y,
      dangerLevel: dangerLvlO8,
      goldHalo: 0,
      dangerRing: dangerRingO8,
      facingRad: fO8,
      trail: trailO8,
      opacity: opO8,
    },
    {
      id: 'O9',
      team: 'opponent',
      label: '9',
      x: o9.x,
      y: o9.y,
      dangerLevel: dangerLvlO9,
      goldHalo: 0,
      dangerRing: dangerRingO9,
      facingRad: fO9,
      trail: trailO9,
      opacity: opO9,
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
    freezeFrameStrength,
    rewindEffectStrength,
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
    visionCones,
    saveCard,
    watermarkText,
    watermarkOpacity,
    reelsSafeBottom: true,
    seriesBadgeText,
  };
}

/**
 * Dedicated 9:16 Cover Art frame for MAYDAN — POSITION INTELLIGENCE — EPISODE 001:
 * Frame from Scene 1 using the EXACT existing obsidian pitch and 6v6 discs
 * (showing #6 trapped inside Opp #9's red cover-shadow cone) with bold centered Arabic title:
 * "ميت تكتيكياً ❌ — ذكاء رقم 6"
 */
export function evaluatePosition001CoverFrame(): MaydanFrameState {
  const base = evaluateMaydanPosition001Frame(1.4, PRESET_POSITION001_BEAT_ENDS, DEFAULT_SUBS);
  return {
    ...base,
    topCallout: 'ميت تكتيكياً ❌ — ذكاء رقم 6',
    topCalloutTone: 'red',
    topCalloutPopScale: 1.0,
    activeCaptionChunk: null,
    subtitleText: '',
    seriesBadgeText: '01 / 11',
    watermarkText: 'MAYDAN  •  EP 01 / 11',
    watermarkOpacity: 0.92,
  };
}
