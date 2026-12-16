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
  PRESET_8V8_331_BEAT_ENDS,
  PRESET_8V8_331_SCENE_META,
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
// CANONICAL 8v8 3-3-1 FORMATION — "خطة الثماني 3-3-1 (8v8)" (30.0s, 8 Scenes)
// EXACT 8v8: 1 GK + 7 Outfield per team (16 geometric 3D discs total).
// Embedded 3D anti-theft "MAYDAN" watermark inside the center circle (18% opacity).
// =========================================================================

// Structured 3-3-1 Home Gold Coordinates (GK + 3 DEF + 3 MID + 1 ST = 8)
const BASE_GK: Coord = { x: 0.50, y: 0.91 };
const BASE_LB: Coord = { x: 0.20, y: 0.74 };
const BASE_CB: Coord = { x: 0.50, y: 0.75 };
const BASE_RB: Coord = { x: 0.80, y: 0.74 };
const BASE_LM: Coord = { x: 0.22, y: 0.50 };
const BASE_CDM: Coord = { x: 0.50, y: 0.55 };
const BASE_RM: Coord = { x: 0.78, y: 0.50 };
const BASE_ST: Coord = { x: 0.50, y: 0.26 };

// Chaotic 3-2-2 Mistake Coordinates (Huge empty gap in central midfield!)
const CHAOS_LB: Coord = { x: 0.19, y: 0.79 };
const CHAOS_CB: Coord = { x: 0.50, y: 0.81 };
const CHAOS_RB: Coord = { x: 0.82, y: 0.78 };
const CHAOS_LM: Coord = { x: 0.14, y: 0.44 };
const CHAOS_RM: Coord = { x: 0.87, y: 0.41 };
const CHAOS_CDM_HIGH: Coord = { x: 0.37, y: 0.24 }; // Recklessly pushed high as 2nd striker
const CHAOS_ST_HIGH: Coord = { x: 0.64, y: 0.23 };

// Opponent 8v8 Base Coordinates (GK + 3 DEF + 2 MID + 2 FWD = 8)
const OPP_GK: Coord = { x: 0.50, y: 0.08 };
const OPP_2: Coord = { x: 0.22, y: 0.22 };
const OPP_3: Coord = { x: 0.43, y: 0.21 };
const OPP_4: Coord = { x: 0.59, y: 0.21 };
const OPP_5: Coord = { x: 0.79, y: 0.22 };
const OPP_6: Coord = { x: 0.34, y: 0.41 };
const OPP_7: Coord = { x: 0.52, y: 0.40 };
const OPP_8: Coord = { x: 0.70, y: 0.41 };

// Defensive Transition 5-1-1 Coordinates (Back 5 + CDM + ST = 8 with GK)
const DEF5_LM: Coord = { x: 0.14, y: 0.71 };
const DEF5_LB: Coord = { x: 0.32, y: 0.74 };
const DEF5_CB: Coord = { x: 0.50, y: 0.75 };
const DEF5_RB: Coord = { x: 0.68, y: 0.74 };
const DEF5_RM: Coord = { x: 0.86, y: 0.71 };
const DEF5_CDM: Coord = { x: 0.50, y: 0.58 };
const DEF5_ST: Coord = { x: 0.50, y: 0.39 };

const DEFAULT_SUBS = PRESET_8V8_331_SCENE_META.map((m) => m.defaultSubtitle);

/**
 * Evaluates a complete deterministic 3D broadcast frame for:
 * "خطة الثماني 3-3-1 (8v8)" (30.0s, 8 scenes, exact 8v8 = 16 discs)
 */
export function evaluateMaydan8v8_331Frame(
  timeSec: number,
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = PRESET_8V8_331_BEAT_ENDS,
  subtitleLines: string[] = DEFAULT_SUBS
): MaydanFrameState {
  const totalDurationSec = getTotalDuration(beatEndsOrSchedule);
  const progress01 = clamp01(timeSec / Math.max(0.1, totalDurationSec));
  const win = resolveSceneWindow(timeSec, beatEndsOrSchedule);
  const { sceneIndex, startSec, endSec, localProgress: p } = win;
  const elapsedInScene = Math.max(0, timeSec - startSec);
  const meta = PRESET_8V8_331_SCENE_META[sceneIndex] ?? PRESET_8V8_331_SCENE_META[0]!;

  // Home 8 discs (1 GK + 7 Outfield)
  let gk: Coord = { ...BASE_GK };
  let lb: Coord = { ...BASE_LB };
  let cb: Coord = { ...BASE_CB };
  let rb: Coord = { ...BASE_RB };
  let lm: Coord = { ...BASE_LM };
  let cdm: Coord = { ...BASE_CDM };
  let rm: Coord = { ...BASE_RM };
  let st: Coord = { ...BASE_ST };

  // Opponent 8 discs (1 GK + 7 Outfield)
  let oGk: Coord = { ...OPP_GK };
  let o2: Coord = { ...OPP_2 };
  let o3: Coord = { ...OPP_3 };
  let o4: Coord = { ...OPP_4 };
  let o5: Coord = { ...OPP_5 };
  let o6: Coord = { ...OPP_6 };
  let o7: Coord = { ...OPP_7 };
  let o8: Coord = { ...OPP_8 };

  // Facing angles
  let fGk = -Math.PI / 2;
  let fLb = -Math.PI / 2;
  let fCb = -Math.PI / 2;
  let fRb = -Math.PI / 2;
  let fLm = -Math.PI / 2;
  let fCdm = -Math.PI / 2;
  let fRm = -Math.PI / 2;
  let fSt = -Math.PI / 2;

  // Glow halos & alert rings
  let haloLb = 0.28;
  let haloCb = 0.30;
  let haloRb = 0.28;
  let haloLm = 0.28;
  let haloCdm = 0.32;
  let haloRm = 0.28;
  let haloSt = 0.30;

  let emeraldLb = 0;
  let emeraldCb = 0;
  let emeraldRb = 0;
  let emeraldLm = 0;
  let emeraldCdm = 0;
  let emeraldRm = 0;

  let dangerLb = 0;
  let dangerCb = 0;
  let dangerRb = 0;
  let dangerLm = 0;
  let dangerCdm = 0;
  let dangerRm = 0;

  let oppDanger2 = 0.08;
  let oppDanger3 = 0.08;
  let oppDanger4 = 0.08;
  let oppDanger5 = 0.08;
  let oppDanger6 = 0.12;
  let oppDanger7 = 0.12;
  let oppDanger8 = 0.12;

  // Sprint trails
  let trailLb: Coord[] = [];
  let trailRb: Coord[] = [];
  let trailLm: Coord[] = [];
  let trailRm: Coord[] = [];
  let trailSt: Coord[] = [];

  // Visual overlays
  const lines: MaydanFrameState['lines'] = [];
  const polygons: PolygonOverlay[] = [];
  const arrows: CurvedArrowVisual[] = [];
  const passPreviews: PassPreviewArcVisual[] = [];
  const turfBadges: TurfBadgeVisual[] = [];
  const zoneBoxes: TurfZoneBoxVisual[] = [];
  let shieldArc: ShieldArcVisual | null = null;
  let saveCard: SaveCardVisual | null = null;
  let energyWallStrength = 0;
  let energyWallPoints: Coord[] = [];
  let goalFlashOpacity = 0;
  let netRippleStrength = 0;

  let topCallout = meta.topCallout;
  let topCalloutTone: 'gold' | 'red' | 'emerald' | 'white' = 'gold';
  let topCalloutPopScale = computePopScale(elapsedInScene);
  let captionTone: 'gold' | 'red' = 'gold';

  // Anti-theft 3D MAYDAN watermark embedded flat inside the center circle across every scene
  const showGrass231Watermark = sceneIndex === 7 ? 1.0 : 0.92;
  let watermarkText = 'MAYDAN';
  let watermarkOpacity = sceneIndex === 7 ? easeOutExpo(subProgress(p, 0.35, 0.75)) : 0;

  // Smooth 3D broadcast camera defaults
  let pitchDeg = 55;
  let yawDeg = 0;
  let cameraZoom = 0.96;
  let panX = 0.50;
  let panY = 0.51;

  let ball: BallVisual = {
    x: cdm.x + 0.03,
    y: cdm.y - 0.025,
    z: 0,
    scale: 1.05,
    opacity: 1,
    isShot: false,
    trail: [],
  };

  // =========================================================================
  // SCENE 1 (0:00–0:03 | 3.0s) — الهوك (Hook)
  // Dynamic 3D angled shot of 8v8 pitch; pulsing Red Danger Zone in empty
  // midfield while 2 opponent attackers slice rapidly through center toward goal.
  // =========================================================================
  if (sceneIndex === 0) {
    topCallout = 'أقوى خطة بالثماني 8 ضد 8 ⚡';
    topCalloutTone = 'red';
    captionTone = 'red';

    const moveP = easeInOutCubic(p);
    pitchDeg = lerp(50, 56, moveP);
    yawDeg = lerp(-4.5, 2.5, moveP);
    cameraZoom = lerp(1.02, 0.96, moveP);
    panX = 0.50;
    panY = lerp(0.55, 0.50, moveP);

    // Home team scattered out of midfield leaving center wide open
    lb = { ...CHAOS_LB };
    cb = { ...CHAOS_CB };
    rb = { ...CHAOS_RB };
    lm = { ...CHAOS_LM };
    rm = { ...CHAOS_RM };
    cdm = { ...CHAOS_CDM_HIGH };
    st = { ...CHAOS_ST_HIGH };

    // Pulsing Red Danger Zone right in the empty midfield
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 10);
    const zoneOp = easeOutExpo(subProgress(p, 0.0, 0.24));
    zoneBoxes.push({
      xMin: 0.24,
      xMax: 0.76,
      yMin: 0.36,
      yMax: 0.65,
      tone: 'red',
      pulse,
      opacity: zoneOp * 0.92,
    });
    if (zoneOp > 0.05) {
      turfBadges.push({
        x: 0.50,
        y: 0.31,
        z: 0.055,
        text: 'وسط فاضي ❌',
        tone: 'red',
        pulse,
        opacity: zoneOp,
      });
    }

    // 2 opponent attackers (O7 & O8) slice rapidly straight through empty center toward our goal
    const sliceP = easeInOutCubic(subProgress(p, 0.06, 0.94));
    const o7Start: Coord = { x: 0.42, y: 0.36 };
    const o7End: Coord = { x: 0.43, y: 0.68 };
    const o8Start: Coord = { x: 0.59, y: 0.38 };
    const o8End: Coord = { x: 0.58, y: 0.70 };
    o7 = mixCoord(o7Start, o7End, sliceP);
    o8 = mixCoord(o8Start, o8End, sliceP);
    oppDanger7 = 0.92;
    oppDanger8 = 0.92;

    dangerCb = 0.6 + 0.35 * pulse;
    dangerLb = 0.45 * pulse;
    dangerRb = 0.45 * pulse;

    arrows.push({
      points: [o7Start, { x: 0.41, y: 0.52 }, o7End],
      color: 'red',
      progress: Math.max(0.25, easeOutExpo(subProgress(p, 0.05, 0.85))),
      opacity: 0.92,
      dashed: false,
    });
    arrows.push({
      points: [o8Start, { x: 0.60, y: 0.54 }, o8End],
      color: 'red',
      progress: Math.max(0.25, easeOutExpo(subProgress(p, 0.12, 0.90))),
      opacity: 0.92,
      dashed: false,
    });

    ball = {
      x: o7.x + 0.025,
      y: o7.y + 0.028,
      z: 0,
      scale: 1.06,
      opacity: 1,
      isShot: false,
      trail: [],
    };
  }
  // =========================================================================
  // SCENE 2 (0:03–0:07 | 4.0s) — الغلط الشائع (3-2-2)
  // Chaotic 3-2-2 with huge gap between defense & attack; dashed red arrows
  // show turnover in midfield and fast 3-vs-2 counter-attack against our defense.
  // =========================================================================
  else if (sceneIndex === 1) {
    topCallout = 'فوضى \u20663-2-2\u2069 ❌';
    topCalloutTone = 'red';
    captionTone = 'red';

    const moveP = easeInOutCubic(p);
    pitchDeg = 56;
    yawDeg = lerp(2.5, -2.2, moveP);
    cameraZoom = lerp(0.96, 0.98, moveP);
    panX = 0.50;
    panY = lerp(0.50, 0.55, moveP);

    // Chaotic 3-2-2 alignment: huge vertical disconnection between defenders & high attackers
    lb = mixCoord(CHAOS_LB, { x: 0.28, y: 0.78 }, moveP * 0.4);
    cb = { ...CHAOS_CB };
    rb = mixCoord(CHAOS_RB, { x: 0.86, y: 0.64 }, moveP * 0.55); // Caught high/out of position
    lm = mixCoord(CHAOS_LM, { x: 0.14, y: 0.39 }, moveP);
    rm = mixCoord(CHAOS_RM, { x: 0.86, y: 0.38 }, moveP);
    cdm = { ...CHAOS_CDM_HIGH };
    st = { ...CHAOS_ST_HIGH };

    // Red gap box highlighting massive empty midfield
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 9);
    zoneBoxes.push({
      xMin: 0.25,
      xMax: 0.75,
      yMin: 0.42,
      yMax: 0.68,
      tone: 'red',
      label: 'فجوة \u20663-2-2\u2069',
      pulse,
      opacity: 0.72,
    });

    // Midfield turnover (0..0.38) -> rapid 3v2 counter (O6, O7, O8 vs LB, CB)
    const interceptRaw = subProgress(p, 0.0, 0.32);
    const counterRaw = subProgress(p, 0.28, 0.96);
    const counterP = easeInOutCubic(counterRaw);

    const o6S: Coord = { x: 0.30, y: 0.44 };
    const o6E: Coord = { x: 0.24, y: 0.69 };
    const o7S: Coord = { x: 0.50, y: 0.43 };
    const o7E: Coord = { x: 0.49, y: 0.67 };
    const o8S: Coord = { x: 0.70, y: 0.44 };
    const o8E: Coord = { x: 0.73, y: 0.69 };

    o6 = mixCoord(o6S, o6E, counterP);
    o7 = mixCoord(o7S, o7E, counterP);
    o8 = mixCoord(o8S, o8E, counterP);
    oppDanger6 = 0.92;
    oppDanger7 = 0.95;
    oppDanger8 = 0.92;

    dangerLb = 0.75 + 0.25 * pulse;
    dangerCb = 0.85 + 0.15 * pulse;

    // Dashed red arrows showing turnover + 3-vs-2 counter routes
    arrows.push({
      points: [{ x: 0.38, y: 0.56 }, o7S],
      color: 'red',
      progress: easeOutExpo(Math.max(0.25, interceptRaw)),
      opacity: 0.86,
      dashed: true,
    });
    if (counterRaw > 0.02) {
      arrows.push({
        points: [o6S, { x: 0.26, y: 0.56 }, o6E],
        color: 'red',
        progress: easeOutExpo(counterRaw),
        opacity: 0.92,
        dashed: true,
      });
      arrows.push({
        points: [o7S, o7E],
        color: 'red',
        progress: easeOutExpo(counterRaw),
        opacity: 0.95,
        dashed: true,
      });
      arrows.push({
        points: [o8S, { x: 0.73, y: 0.56 }, o8E],
        color: 'red',
        progress: easeOutExpo(counterRaw),
        opacity: 0.92,
        dashed: true,
      });
    }

    // Crisp pulsing 3v2 badge
    const badgeOp = easeOutExpo(subProgress(p, 0.36, 0.56));
    if (badgeOp > 0.02) {
      turfBadges.push({
        x: 0.50,
        y: 0.72,
        z: 0.05,
        text: 'مرتدة 3 ضد 2 ⚠️',
        tone: 'red',
        pulse,
        opacity: badgeOp,
      });
    }

    if (p < 0.30) {
      const bPt = mixCoord({ x: 0.36, y: 0.58 }, o7S, easeInOutCubic(interceptRaw));
      ball = {
        x: bPt.x,
        y: bPt.y,
        z: passHeightZ(interceptRaw, 0.02),
        scale: 1.05,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    } else {
      ball = {
        x: o7.x + 0.022,
        y: o7.y + 0.028,
        z: 0,
        scale: 1.05,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    }
  }
  // =========================================================================
  // SCENE 3 (0:07–0:10 | 3.0s) — الانتقال إلى الحل (3-3-1)
  // Clean rapid removal of red danger; all 7 outfield players glide smoothly
  // into structured champagne-gold 3-3-1 with thin spacing connection lines.
  // =========================================================================
  else if (sceneIndex === 2) {
    topCallout = 'الحل: \u20663-3-1\u2069 المنظّمة ✦';
    topCalloutTone = 'gold';
    captionTone = 'gold';

    const morphP = easeInOutCubic(subProgress(p, 0.05, 0.78));
    pitchDeg = lerp(56, 54, morphP);
    yawDeg = lerp(-2.2, 0.8, morphP);
    cameraZoom = lerp(0.98, 0.95, morphP);
    panX = 0.50;
    panY = lerp(0.55, 0.51, morphP);

    // Smooth morph from chaotic 3-2-2 -> structured 3-3-1
    lb = mixCoord(CHAOS_LB, BASE_LB, morphP);
    cb = mixCoord(CHAOS_CB, BASE_CB, morphP);
    rb = mixCoord({ x: 0.85, y: 0.68 }, BASE_RB, morphP);
    lm = mixCoord(CHAOS_LM, BASE_LM, morphP);
    cdm = mixCoord(CHAOS_CDM_HIGH, BASE_CDM, morphP);
    rm = mixCoord(CHAOS_RM, BASE_RM, morphP);
    st = mixCoord(CHAOS_ST_HIGH, BASE_ST, morphP);

    // Sprint trails during morph
    const morphRaw = subProgress(p, 0.05, 0.78);
    trailLm = buildSprintTrail(CHAOS_LM, BASE_LM, morphRaw, 4);
    trailRm = buildSprintTrail(CHAOS_RM, BASE_RM, morphRaw, 4);
    trailRb = buildSprintTrail({ x: 0.85, y: 0.68 }, BASE_RB, morphRaw, 4);

    // Cleanly reset opponents into balanced 8v8 defensive shape
    o6 = mixCoord({ x: 0.28, y: 0.60 }, OPP_6, morphP);
    o7 = mixCoord({ x: 0.50, y: 0.58 }, OPP_7, morphP);
    o8 = mixCoord({ x: 0.72, y: 0.60 }, OPP_8, morphP);

    // Champagne-gold glow ramps up as 3-3-1 snaps into place
    const goldGlow = lerp(0.28, 0.78, morphP);
    haloLb = goldGlow;
    haloCb = goldGlow;
    haloRb = goldGlow;
    haloLm = goldGlow;
    haloCdm = lerp(0.32, 0.90, morphP);
    haloRm = goldGlow;
    haloSt = goldGlow;

    // Thin golden structural spacing lines connecting all 3 lines (3 - 3 - 1)
    const lineDraw = easeOutExpo(subProgress(p, 0.38, 0.92));
    if (lineDraw > 0.02) {
      const pairs: Array<[Coord, Coord]> = [
        [lb, cb],
        [cb, rb],
        [lm, cdm],
        [cdm, rm],
        [lb, lm],
        [cb, cdm],
        [rb, rm],
        [lm, st],
        [cdm, st],
        [rm, st],
      ];
      for (const [a, b] of pairs) {
        lines.push({
          from: a,
          to: b,
          color: 'gold',
          dashed: false,
          width: 2.2,
          opacity: 0.56 * lineDraw,
          progress: lineDraw,
        });
      }
    }

    const badgeP = easeOutExpo(subProgress(p, 0.55, 0.80));
    if (badgeP > 0.02) {
      turfBadges.push({
        x: 0.50,
        y: 0.42,
        z: 0.045,
        text: 'توازن \u20663-3-1\u2069 ✦',
        tone: 'gold',
        pulse: 0.5 + 0.35 * Math.sin(timeSec * 7),
        opacity: badgeP,
      });
    }

    ball = {
      x: cb.x + 0.032,
      y: cb.y - 0.028,
      z: 0,
      scale: 1.05,
      opacity: 1,
      isShot: false,
      trail: [],
    };
  }
  // =========================================================================
  // SCENE 4 (0:10–0:14 | 4.0s) — قاعدة الدفاع (3 لاعبين)
  // Localized 3D zoom on Back 3:
  // - Golden anchor lock ring under CB (stays fixed)
  // - RB pushes forward along emerald arrow to support attack
  // - LB tucks inward along dashed gold cover arrow to guard depth
  // - Quick red ❌ warning if both fullbacks attempt to push up together
  // =========================================================================
  else if (sceneIndex === 3) {
    topCallout = 'الدفاع: قاعدة التوازن 🛡️';
    topCalloutTone = 'gold';
    captionTone = 'gold';

    // Smooth localized zoom onto defensive line
    const zoomIn = easeInOutCubic(subProgress(p, 0.0, 0.25));
    pitchDeg = lerp(54, 50, zoomIn);
    yawDeg = lerp(0.8, 3.0, easeInOutCubic(p));
    cameraZoom = lerp(0.95, 1.15, zoomIn);
    panX = 0.50;
    panY = lerp(0.51, 0.66, zoomIn);

    // CB stays anchored with golden lock ring & shield
    cb = { ...BASE_CB };
    haloCb = 0.92;
    shieldArc = {
      x: cb.x,
      y: cb.y,
      facingRad: -Math.PI / 2,
      radius: 0.105,
      opacity: 0.92 * easeOutExpo(subProgress(p, 0.06, 0.26)),
      color: 'gold',
    };

    // Quick warning window (p = 0.22..0.52): shows brief red ❌ if LB tries to push up with RB!
    const warnRaw = subProgress(p, 0.20, 0.48);
    const rbPushRaw = subProgress(p, 0.14, 0.78);
    const lbCoverRaw = subProgress(p, 0.44, 0.88);
    const rbPushP = easeInOutCubic(rbPushRaw);
    const lbCoverP = easeInOutCubic(lbCoverRaw);

    // RB advances along right flank with emerald attacking arrow
    const rbTarget: Coord = { x: 0.84, y: 0.48 };
    rb = mixCoord(BASE_RB, rbTarget, rbPushP);
    trailRb = buildSprintTrail(BASE_RB, rbTarget, rbPushRaw, 5);
    haloRb = lerp(0.35, 0.88, rbPushP);
    emeraldRb = rbPushP * 0.72;

    if (rbPushRaw > 0.02) {
      arrows.push({
        points: [BASE_RB, { x: 0.86, y: 0.61 }, rbTarget],
        color: 'emerald',
        progress: easeOutExpo(rbPushRaw),
        opacity: 0.94,
        dashed: false,
      });
    }

    // Brief bad-habit ghost push on LB (0.20..0.44) -> immediate red ❌ -> LB tucks inside to cover CB
    const lbTuckTarget: Coord = { x: 0.34, y: 0.74 };
    if (p < 0.44) {
      const badPush = Math.sin(clamp01(warnRaw) * Math.PI);
      lb = mixCoord(BASE_LB, { x: 0.17, y: 0.56 }, badPush * 0.65);
      dangerLb = badPush * 0.95;
      if (badPush > 0.12) {
        arrows.push({
          points: [BASE_LB, { x: 0.16, y: 0.54 }],
          color: 'red',
          progress: clamp01(warnRaw * 1.4),
          opacity: 0.88 * badPush,
          dashed: true,
        });
        turfBadges.push({
          x: 0.20,
          y: 0.58,
          z: 0.05,
          text: 'لا يطلعوا سوا ❌',
          tone: 'red',
          pulse: 0.5 + 0.5 * Math.sin(timeSec * 12),
          opacity: badPush,
        });
      }
    } else {
      lb = mixCoord(BASE_LB, lbTuckTarget, lbCoverP);
      trailLb = buildSprintTrail(BASE_LB, lbTuckTarget, lbCoverRaw, 4);
      haloLb = lerp(0.35, 0.82, lbCoverP);
      emeraldLb = lbCoverP * 0.45;
      arrows.push({
        points: [BASE_LB, { x: 0.27, y: 0.77 }, lbTuckTarget],
        color: 'gold',
        progress: easeOutExpo(lbCoverRaw),
        opacity: 0.92,
        dashed: true,
      });
      lines.push({
        from: lb,
        to: cb,
        color: 'gold',
        dashed: false,
        width: 3.4,
        opacity: 0.85 * lbCoverP,
        progress: lbCoverP,
      });
    }

    // RM tucks slightly inward to leave touchline lane for overlapping RB
    rm = mixCoord(BASE_RM, { x: 0.68, y: 0.46 }, rbPushP);

    // Ball passes cleanly from anchored CB out to advancing RB
    const passRaw = subProgress(p, 0.24, 0.56);
    if (p < 0.24) {
      ball = { x: cb.x + 0.03, y: cb.y - 0.025, z: 0, scale: 1.05, opacity: 1, isShot: false, trail: [] };
    } else if (p < 0.56) {
      const bStart = { x: cb.x + 0.03, y: cb.y - 0.025 };
      const bEnd = { x: rb.x - 0.025, y: rb.y - 0.02 };
      const bPt = mixCoord(bStart, bEnd, easeInOutCubic(passRaw));
      ball = {
        x: bPt.x,
        y: bPt.y,
        z: passHeightZ(passRaw, 0.022),
        scale: 1.05,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(
          (u) => {
            const pt = mixCoord(bStart, bEnd, easeInOutCubic(u));
            return { x: pt.x, y: pt.y, z: passHeightZ(u, 0.022) };
          },
          passRaw
        ),
      };
    } else {
      ball = { x: rb.x - 0.025, y: rb.y - 0.022, z: 0, scale: 1.05, opacity: 1, isShot: false, trail: [] };
    }
  }
  // =========================================================================
  // SCENE 5 (0:14–0:18 | 4.0s) — سر الخطة بالوسط (3 لاعبين)
  // Smooth localized zoom on Midfield 3:
  // - Control halo & shield arc around CDM locking central axis
  // - Glowing emerald/gold passing triangles (CDM–RM–RB and CDM–LM–LB)
  // - Crisp rapid triangle passing beating opponent press
  // =========================================================================
  else if (sceneIndex === 4) {
    topCallout = 'الوسط: مثلثات التمرير 🔺';
    topCalloutTone = 'emerald';
    captionTone = 'gold';

    // Smooth camera pan & zoom onto midfield engine room
    const camP = easeInOutCubic(subProgress(p, 0.0, 0.30));
    pitchDeg = lerp(50, 53, camP);
    yawDeg = lerp(3.0, -2.5, easeInOutCubic(p));
    cameraZoom = lerp(1.15, 1.13, camP);
    panX = 0.50;
    panY = lerp(0.66, 0.51, camP);

    // Midfielders & fullbacks form tight, balanced passing triangles
    lb = { x: 0.22, y: 0.70 };
    cb = { ...BASE_CB };
    rb = { x: 0.78, y: 0.70 };
    lm = { x: 0.21, y: 0.47 };
    cdm = { x: 0.50, y: 0.54 };
    rm = { x: 0.79, y: 0.47 };
    st = { x: 0.50, y: 0.26 };

    // Opponent midfield tries to press CDM & RM
    const pressP = easeInOutCubic(p);
    o6 = mixCoord(OPP_6, { x: 0.36, y: 0.47 }, pressP);
    o7 = mixCoord(OPP_7, { x: 0.55, y: 0.47 }, pressP);
    o8 = mixCoord(OPP_8, { x: 0.70, y: 0.46 }, pressP);

    // Control halo + protective emerald/gold shield around CDM
    const cdmPulse = 0.85 + 0.15 * Math.sin(timeSec * 8);
    haloCdm = cdmPulse;
    emeraldCdm = 0.92;
    haloLm = 0.72;
    haloRm = 0.72;
    emeraldLm = 0.55;
    emeraldRm = 0.55;

    shieldArc = {
      x: cdm.x,
      y: cdm.y,
      facingRad: -Math.PI / 2,
      radius: 0.115,
      opacity: 0.90,
      color: 'emerald',
    };

    // Luminous Emerald/Gold Passing Triangles on both sides of CDM
    const triRightOp = easeOutExpo(subProgress(p, 0.05, 0.30));
    const triLeftOp = easeOutExpo(subProgress(p, 0.38, 0.65));

    if (triRightOp > 0.02) {
      polygons.push({
        points: [cdm, rm, rb],
        fill: 'rgba(16, 185, 129, 0.20)',
        stroke: 'rgba(212, 175, 55, 0.86)',
        opacity: triRightOp,
      });
    }
    if (triLeftOp > 0.02) {
      polygons.push({
        points: [cdm, lm, lb],
        fill: 'rgba(16, 185, 129, 0.20)',
        stroke: 'rgba(212, 175, 55, 0.86)',
        opacity: triLeftOp,
      });
    }

    // Crisp pass preview arc along triangle edges
    passPreviews.push({
      points: [rb, cdm, lm],
      color: 'emerald',
      opacity: 0.72,
      pulsePhase: (timeSec * 1.6) % 1,
    });

    // Rapid 3-leg ball circulation: RB -> CDM -> RM -> CDM -> LM
    const leg1 = subProgress(p, 0.05, 0.28);
    const leg2 = subProgress(p, 0.28, 0.52);
    const leg3 = subProgress(p, 0.52, 0.74);
    const leg4 = subProgress(p, 0.74, 0.96);

    const evalPass = (from: Coord, to: Coord, leg: number): BallVisual => {
      const pt = mixCoord(from, to, easeInOutCubic(leg));
      return {
        x: pt.x,
        y: pt.y,
        z: passHeightZ(leg, 0.022),
        scale: 1.05,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(
          (u) => {
            const p0 = mixCoord(from, to, easeInOutCubic(u));
            return { x: p0.x, y: p0.y, z: passHeightZ(u, 0.022) };
          },
          leg
        ),
      };
    };

    if (p < 0.28) {
      ball = evalPass(rb, cdm, leg1);
    } else if (p < 0.52) {
      ball = evalPass(cdm, rm, leg2);
    } else if (p < 0.74) {
      ball = evalPass(rm, cdm, leg3);
    } else {
      ball = evalPass(cdm, lm, leg4);
    }
  }
  // =========================================================================
  // SCENE 6 (0:18–0:22 | 4.0s) — الهجوم واستغلال المساحة (مهاجم 1)
  // Smooth zoom to attacking third:
  // - Lone ST makes diagonal run toward right flank pulling 2 opponent CBs
  // - Luminous golden gap opens in the center
  // - Midfielder (RM/LM) bursts into golden gap, receives through-ball & shoots!
  // =========================================================================
  else if (sceneIndex === 5) {
    topCallout = 'سحب الدفاع ← اختراق العمق ⚽';
    topCalloutTone = 'gold';
    captionTone = 'gold';

    const camP = easeInOutCubic(subProgress(p, 0.0, 0.28));
    pitchDeg = lerp(53, 51, camP);
    yawDeg = lerp(-2.5, 2.0, easeInOutCubic(p));
    cameraZoom = lerp(1.13, 1.12, camP);
    panX = 0.50;
    panY = lerp(0.51, 0.34, camP);

    const pullRaw = subProgress(p, 0.04, 0.52);
    const pullP = easeInOutCubic(pullRaw);
    const burstRaw = subProgress(p, 0.26, 0.72);
    const burstP = easeInOutCubic(burstRaw);

    // Lone ST drags diagonally to the right channel
    const stStart: Coord = { x: 0.50, y: 0.27 };
    const stEnd: Coord = { x: 0.76, y: 0.20 };
    st = mixCoord(stStart, stEnd, pullP);
    trailSt = buildSprintTrail(stStart, stEnd, pullRaw, 5);
    haloSt = 0.88;

    // 2 opponent CBs (O3 & O4) get pulled right by ST's diagonal movement!
    const o3End: Coord = { x: 0.62, y: 0.21 };
    const o4End: Coord = { x: 0.71, y: 0.23 };
    o3 = mixCoord(OPP_3, o3End, pullP);
    o4 = mixCoord(OPP_4, o4End, pullP);
    oppDanger3 = 0.55;
    oppDanger4 = 0.55;

    // Diagonal pull arrow for ST + tracking arrows on opponent CBs
    arrows.push({
      points: [stStart, { x: 0.64, y: 0.22 }, stEnd],
      color: 'gold',
      progress: easeOutExpo(Math.max(0.15, pullRaw)),
      opacity: 0.92,
      dashed: false,
    });
    if (pullRaw > 0.1) {
      arrows.push({
        points: [OPP_3, o3End],
        color: 'white',
        progress: easeOutExpo(pullRaw),
        opacity: 0.58,
        dashed: true,
      });
      arrows.push({
        points: [OPP_4, o4End],
        color: 'white',
        progress: easeOutExpo(pullRaw),
        opacity: 0.58,
        dashed: true,
      });
    }

    // Golden vacated central space lights up right where CBs left!
    const gapOp = easeOutExpo(subProgress(p, 0.22, 0.45));
    if (gapOp > 0.02) {
      zoneBoxes.push({
        xMin: 0.36,
        xMax: 0.57,
        yMin: 0.15,
        yMax: 0.33,
        tone: 'gold',
        label: 'عمق مفتوح ⚡',
        pulse: 0.5 + 0.5 * Math.sin(timeSec * 9),
        opacity: gapOp * 0.92,
      });
    }

    // Midfielder LM bursts diagonally into the golden central pocket to finish!
    const lmStart: Coord = { x: 0.25, y: 0.47 };
    const lmTarget: Coord = { x: 0.46, y: 0.23 };
    lm = mixCoord(lmStart, lmTarget, burstP);
    trailLm = buildSprintTrail(lmStart, lmTarget, burstRaw, 5);
    haloLm = lerp(0.45, 0.96, burstP);
    emeraldLm = burstP * 0.85;

    cdm = { x: 0.48, y: 0.51 };
    rm = { x: 0.77, y: 0.45 };
    haloCdm = 0.75;

    if (burstRaw > 0.02) {
      arrows.push({
        points: [lmStart, { x: 0.34, y: 0.35 }, lmTarget],
        color: 'emerald',
        progress: easeOutExpo(burstRaw),
        opacity: 0.95,
        dashed: false,
      });
    }

    // Through-ball from CDM -> LM (0.42..0.70) -> rising 3D finish into top goal (0.72..0.96)!
    const passThroughRaw = subProgress(p, 0.42, 0.70);
    const shotRaw = subProgress(p, 0.72, 0.96);

    if (p < 0.42) {
      passPreviews.push({
        points: [cdm, lmTarget],
        color: 'gold',
        opacity: 0.8 * easeOutExpo(subProgress(p, 0.22, 0.40)),
        pulsePhase: (timeSec * 1.8) % 1,
      });
      ball = { x: cdm.x, y: cdm.y - 0.025, z: 0, scale: 1.05, opacity: 1, isShot: false, trail: [] };
    } else if (p < 0.72) {
      const pt = mixCoord(cdm, lmTarget, easeInOutCubic(passThroughRaw));
      ball = {
        x: pt.x,
        y: pt.y,
        z: passHeightZ(passThroughRaw, 0.02),
        scale: 1.06,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(
          (u) => {
            const p0 = mixCoord(cdm, lmTarget, easeInOutCubic(u));
            return { x: p0.x, y: p0.y, z: passHeightZ(u, 0.02) };
          },
          passThroughRaw
        ),
      };
    } else {
      const goalTarget: Coord = { x: 0.46, y: 0.01 };
      const pt = mixCoord(lmTarget, goalTarget, easeInOutCubic(shotRaw));
      const shotZ = Math.sin(clamp01(shotRaw) * Math.PI) * 0.055;
      ball = {
        x: pt.x,
        y: pt.y,
        z: shotZ,
        scale: 1.12,
        opacity: 1,
        isShot: true,
        trail: buildBallTrail3D(
          (u) => {
            const p0 = mixCoord(lmTarget, goalTarget, easeInOutCubic(u));
            return { x: p0.x, y: p0.y, z: Math.sin(clamp01(u) * Math.PI) * 0.055 };
          },
          shotRaw,
          6,
          0.04
        ),
      };
      if (shotRaw > 0.76) {
        const hit = subProgress(shotRaw, 0.76, 1.0);
        netRippleStrength = Math.sin(hit * Math.PI);
        goalFlashOpacity = Math.sin(hit * Math.PI) * 0.85;
      }
    }
  }
  // =========================================================================
  // SCENE 7 (0:22–0:26 | 4.0s) — التحوّل الدفاعي (5-1-1)
  // Opponent gains possession; LM & RM sprint back along glowing blue/gold
  // defensive arrows to form a 5-man defensive wall (LM-LB-CB-RB-RM) with
  // CDM (1) shielding in front and ST (1) upfield -> impenetrable 5-1-1!
  // =========================================================================
  else if (sceneIndex === 6) {
    topCallout = 'التحوّل الدفاعي: جدار \u20665-1-1\u2069 🧱';
    topCalloutTone = 'emerald';
    captionTone = 'gold';

    const camP = easeInOutCubic(subProgress(p, 0.0, 0.30));
    pitchDeg = lerp(51, 56, camP);
    yawDeg = lerp(2.0, -1.2, easeInOutCubic(p));
    cameraZoom = lerp(1.12, 0.97, camP);
    panX = 0.50;
    panY = lerp(0.34, 0.57, camP);

    const trackRaw = subProgress(p, 0.06, 0.66);
    const trackP = easeInOutCubic(trackRaw);

    // Home team snaps swiftly into compact 5-1-1 defensive wall
    lm = mixCoord(BASE_LM, DEF5_LM, trackP);
    lb = mixCoord(BASE_LB, DEF5_LB, trackP);
    cb = mixCoord(BASE_CB, DEF5_CB, trackP);
    rb = mixCoord(BASE_RB, DEF5_RB, trackP);
    rm = mixCoord(BASE_RM, DEF5_RM, trackP);
    cdm = mixCoord(BASE_CDM, DEF5_CDM, trackP);
    st = mixCoord(BASE_ST, DEF5_ST, trackP);

    trailLm = buildSprintTrail(BASE_LM, DEF5_LM, trackRaw, 5);
    trailRm = buildSprintTrail(BASE_RM, DEF5_RM, trackRaw, 5);

    // Blue/gold high-speed recovery arrows on both wide midfielders
    if (trackRaw > 0.02) {
      arrows.push({
        points: [BASE_LM, { x: 0.13, y: 0.61 }, DEF5_LM],
        color: 'blue',
        progress: easeOutExpo(trackRaw),
        opacity: 0.94,
        dashed: false,
      });
      arrows.push({
        points: [BASE_RM, { x: 0.87, y: 0.61 }, DEF5_RM],
        color: 'blue',
        progress: easeOutExpo(trackRaw),
        opacity: 0.94,
        dashed: false,
      });
      // Golden structural reinforcement cues on outer fullbacks shifting tight
      arrows.push({
        points: [BASE_LB, DEF5_LB],
        color: 'gold',
        progress: easeOutExpo(trackRaw),
        opacity: 0.78,
        dashed: true,
      });
      arrows.push({
        points: [BASE_RB, DEF5_RB],
        color: 'gold',
        progress: easeOutExpo(trackRaw),
        opacity: 0.78,
        dashed: true,
      });
    }

    // 5-Man 3D Energy Wall locks across LM - LB - CB - RB - RM once they arrive!
    const wallP = easeOutExpo(subProgress(p, 0.52, 0.82));
    if (wallP > 0.02) {
      energyWallStrength = wallP * 0.95;
      energyWallPoints = [lm, lb, cb, rb, rm];
      emeraldLm = wallP * 0.75;
      emeraldLb = wallP * 0.75;
      emeraldCb = wallP * 0.75;
      emeraldRb = wallP * 0.75;
      emeraldRm = wallP * 0.75;
      emeraldCdm = wallP * 0.88;
      shieldArc = {
        x: cdm.x,
        y: cdm.y,
        facingRad: -Math.PI / 2,
        radius: 0.11,
        opacity: wallP * 0.88,
        color: 'emerald',
      };
      turfBadges.push({
        x: 0.50,
        y: 0.67,
        z: 0.055,
        text: 'جدار \u20665-1-1\u2069 🛡️',
        tone: 'emerald',
        pulse: 0.5 + 0.35 * Math.sin(timeSec * 8),
        opacity: wallP,
      });
    }

    // Opponent attacks toward the wall and hits a dead end (ball stays outside block)
    const oppDrive = easeInOutCubic(subProgress(p, 0.0, 0.72));
    o6 = mixCoord(OPP_6, { x: 0.28, y: 0.52 }, oppDrive);
    o7 = mixCoord(OPP_7, { x: 0.50, y: 0.49 }, oppDrive);
    o8 = mixCoord(OPP_8, { x: 0.72, y: 0.52 }, oppDrive);
    oppDanger6 = 0.65;
    oppDanger7 = 0.72;
    oppDanger8 = 0.65;

    ball = {
      x: o7.x + 0.02,
      y: o7.y + 0.026,
      z: 0,
      scale: 1.05,
      opacity: 1,
      isShot: false,
      trail: [],
    };
  }
  // =========================================================================
  // SCENE 8 (0:26–0:30 | 4.0s) — الخاتمة (CTA)
  // Smooth panoramic pull-out showing balanced 8v8 3-3-1 shape + clear 3D
  // MAYDAN center-circle watermark + crystal-clear comment choices below.
  // =========================================================================
  else {
    topCallout = 'ابعتها لقروب الحجز! 👇';
    topCalloutTone = 'gold';
    captionTone = 'gold';

    const endP = easeInOutCubic(p);
    pitchDeg = lerp(56, 62, endP);
    yawDeg = lerp(-1.2, 1.8, endP);
    cameraZoom = lerp(0.95, 0.86, endP);
    panX = 0.50;
    panY = lerp(0.57, 0.64, endP);

    // Smooth return into showcase balanced 3-3-1 formation (CDM slightly deeper to frame 3D center-circle MAYDAN)
    const settleP = easeInOutCubic(subProgress(p, 0.0, 0.35));
    const showcaseCdm: Coord = { x: 0.50, y: 0.61 };
    lb = mixCoord(DEF5_LB, BASE_LB, settleP);
    cb = { ...BASE_CB };
    rb = mixCoord(DEF5_RB, BASE_RB, settleP);
    lm = mixCoord(DEF5_LM, BASE_LM, settleP);
    cdm = mixCoord(DEF5_CDM, showcaseCdm, settleP);
    rm = mixCoord(DEF5_RM, BASE_RM, settleP);
    st = mixCoord(DEF5_ST, BASE_ST, settleP);

    // Radiant champagne-gold balanced halos
    const pulse = 0.68 + 0.18 * Math.sin(timeSec * 6);
    haloLb = pulse;
    haloCb = pulse;
    haloRb = pulse;
    haloLm = pulse;
    haloCdm = 0.88;
    haloRm = pulse;
    haloSt = pulse;
    emeraldCdm = 0.52;

    // Clean golden structural geometry connecting 3-3-1
    const linkPairs: Array<[Coord, Coord]> = [
      [lb, cb],
      [cb, rb],
      [lm, cdm],
      [cdm, rm],
      [lb, lm],
      [cb, cdm],
      [rb, rm],
      [lm, st],
      [rm, st],
    ];
    for (const [a, b] of linkPairs) {
      lines.push({
        from: a,
        to: b,
        color: 'gold',
        dashed: false,
        width: 2.0,
        opacity: 0.45 * settleP,
        progress: 1,
      });
    }

    // Clear CTA comment choices card in the Reels lower safe zone
    saveCard = {
      opacity: easeOutExpo(subProgress(p, 0.08, 0.28)),
      dimStrength: 0,
      title: '',
      items: ['1- كيف تكسر الـ \u20663-3-1\u2069 ؟', '2- خطة فريقكم؟ اكتبوا بالتعليقات 👇'],
      placement: 'lower-rule-banner',
      ruleLines: [
        { text: '1- كيف تكسر الـ \u20663-3-1\u2069 ؟', tone: 'gold' },
        { text: '2- خطة فريقكم؟ اكتبوا بالتعليقات 👇', tone: 'emerald' },
      ],
    };

    ball = {
      x: cdm.x + 0.032,
      y: cdm.y - 0.015,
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

  // Assemble EXACT 8v8 = 16 geometric 3D discs (1 GK + 7 outfield per side)
  const tokens: TokenVisual[] = [
    // Home Champagne-Gold Team (8 players: GK + 3 DEF + 3 MID + 1 ST)
    {
      id: 'GK',
      team: 'gold',
      label: 'GK',
      x: gk.x,
      y: gk.y,
      dangerLevel: 0,
      goldHalo: 0.16,
      dangerRing: 0,
      facingRad: fGk,
      trail: [],
      opacity: 0.95,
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
      id: 'CDM',
      team: 'gold',
      label: '6',
      x: cdm.x,
      y: cdm.y,
      dangerLevel: 0,
      goldHalo: haloCdm,
      emeraldHalo: emeraldCdm,
      dangerRing: dangerCdm,
      facingRad: fCdm,
      trail: [],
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
      dangerRing: 0,
      facingRad: fSt,
      trail: trailSt,
      opacity: 1,
    },
    // Opponent Slate Team (8 players: GK + 7 Outfield)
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
      id: 'O2',
      team: 'opponent',
      label: '2',
      x: o2.x,
      y: o2.y,
      dangerLevel: oppDanger2,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: Math.PI / 2,
      trail: [],
      opacity: 0.92,
    },
    {
      id: 'O3',
      team: 'opponent',
      label: '3',
      x: o3.x,
      y: o3.y,
      dangerLevel: oppDanger3,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: Math.PI / 2,
      trail: [],
      opacity: 0.94,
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
      opacity: 0.92,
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
      opacity: 0.94,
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
  ];

  // Synced kinetic Arabic caption chunk (isolate hyphenated formations LTR on RTL canvas)
  const rawSub = (subtitleLines[sceneIndex] ?? meta.defaultSubtitle).trim() || meta.defaultSubtitle;
  const bidiSafeSub = rawSub.replace(/(\d+-\d+-\d+)/g, '\u2066$1\u2069');
  const activeCaptionChunk = resolveActiveCaptionChunk(
    bidiSafeSub,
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
    showGrass231Watermark,
    grassWatermarkText: 'MAYDAN',
    grassWatermarkStyle: 'center-circle-brand',
    camera,
    cameraZoom: camera.zoom,
    cameraFocus: { x: camera.panX, y: camera.panY },
    freezeFrameStrength: 0,
    rewindEffectStrength: 0,
    goalFlashOpacity,
    netRippleStrength,
    energyWallStrength,
    energyWallPoints,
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
    presetPitchType: '8v8',
    shieldArc,
    saveCard,
    watermarkText,
    watermarkOpacity,
    reelsSafeBottom: true,
    cinematicBroadcastPolish: true,
  };
}

/**
 * Dedicated 9:16 Cover Art frame for "خطة الثماني 3-3-1 (8v8)":
 * Crisp showcase of the balanced 3-3-1 structure with embedded 3D MAYDAN center-circle mark.
 */
export function evaluate8v8_331CoverFrame(): MaydanFrameState {
  const base = evaluateMaydan8v8_331Frame(9.2, PRESET_8V8_331_BEAT_ENDS, DEFAULT_SUBS);
  return {
    ...base,
    topCallout: 'أقوى خطة بالثماني \u20663-3-1\u2069 (\u20668v8\u2069)',
    topCalloutTone: 'gold',
    topCalloutPopScale: 1.0,
    activeCaptionChunk: null,
    subtitleText: '',
    watermarkText: 'MAYDAN',
    watermarkOpacity: 0.92,
  };
}
