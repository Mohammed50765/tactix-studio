import {
  BeatEndsTuple,
  SceneSchedule,
  getTotalDuration,
  resolveActiveCaptionChunk,
  resolveSceneWindow,
} from './beats';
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
  TokenVisual,
  TurfBadgeVisual,
  TurfZoneBoxVisual,
  VisionConeVisual,
  clamp01,
  easeInOutCubic,
  easeOutExpo,
  lerp,
} from './choreography';
import {
  PRESET_BLINDSIDE_BEAT_ENDS,
  PRESET_BLINDSIDE_SCENE_META,
} from './presets';

function subProgress(p: number, start: number, end: number): number {
  if (end <= start) return p >= end ? 1 : 0;
  return clamp01((p - start) / (end - start));
}

function mixCoord(a: Coord, b: Coord, t: number): Coord {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

function quadBezierCoord(p0: Coord, p1: Coord, p2: Coord, t: number): Coord {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

function computePopScale(elapsedSec: number, durationSec = 0.15): number {
  if (elapsedSec < 0 || elapsedSec >= durationSec) return 1;
  const u = elapsedSec / durationSec;
  if (u < 0.56) {
    return lerp(0.86, 1.07, easeOutExpo(u / 0.56));
  }
  return lerp(1.07, 1.0, (u - 0.56) / 0.44);
}

function passHeightZ(leg: number, peakZ = 0.032): number {
  const u = clamp01(leg);
  if (u < 0.74) {
    return Math.sin((u / 0.74) * Math.PI) * peakZ;
  }
  const b = (u - 0.74) / 0.26;
  return Math.sin(b * Math.PI) * (peakZ * 0.24);
}

function buildBallTrail3D(
  evalPt: (u: number) => Coord3D,
  leg: number,
  steps = 7,
  stepDelta = 0.042
): Coord3D[] {
  if (leg <= 0.03 || leg >= 0.995) return [];
  const trail: Coord3D[] = [];
  for (let i = 1; i <= steps; i++) {
    trail.push(evalPt(Math.max(0, leg - i * stepDelta)));
  }
  return trail;
}

function buildBezierSprintTrail(
  p0: Coord,
  p1: Coord,
  p2: Coord,
  moveP: number,
  steps = 7
): Coord[] {
  if (moveP <= 0.04 || moveP >= 0.99) return [];
  const trail: Coord[] = [];
  for (let i = 1; i <= steps; i++) {
    const back = Math.max(0, moveP - i * 0.045);
    trail.push(quadBezierCoord(p0, p1, p2, easeInOutCubic(back)));
  }
  return trail;
}

/**
 * Computes normalized shortest angular interpolation between two angles in radians.
 */
function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * clamp01(t);
}

/**
 * Helper: angular difference in radians [0..PI] between two directions.
 */
export function angleDiffRad(a: number, b: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff);
}

// Canonical tactical coordinates on the attacking half (y=0 top opponent goal, y=1 bottom)
// Note: Opponent CB #5 holds the offside line at y=0.27 so #10 starting at y=0.355 is 100% ONSIDE
const BASE_ATT_10: Coord = { x: 0.74, y: 0.355 };
const DIAGONAL_CTRL_10: Coord = { x: 0.67, y: 0.255 };
const TARGET_SPACE_10: Coord = { x: 0.555, y: 0.175 };

const BASE_DEF_4: Coord = { x: 0.56, y: 0.375 };
const BASE_CB_5: Coord = { x: 0.33, y: 0.27 };
const BASE_GK_1: Coord = { x: 0.5, y: 0.068 };

const BASE_CARRIER_7_START: Coord = { x: 0.23, y: 0.585 };
const BASE_CARRIER_7_MID: Coord = { x: 0.34, y: 0.515 };
const BASE_MID_8: Coord = { x: 0.48, y: 0.68 };

const PASS_CTRL_7_TO_SPACE: Coord = { x: 0.43, y: 0.32 };

/**
 * Builds the blind-side sector polygon tucked behind Defender #4's opposite shoulder
 * (strictly outside #4's attention cone toward #7).
 */
function buildBlindSideSectorPoly(defPos: Coord, facingRad: number): PolygonOverlay {
  const blindCenter = facingRad + Math.PI * 0.92;
  const spread = Math.PI * 0.48;
  const rInner = 0.055;
  const rOuter = 0.26;
  const pts: Coord[] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const a = blindCenter - spread * 0.5 + (i / steps) * spread;
    pts.push({
      x: defPos.x + Math.cos(a) * rOuter,
      y: defPos.y + Math.sin(a) * (rOuter / 1.56),
    });
  }
  for (let i = steps; i >= 0; i--) {
    const a = blindCenter - spread * 0.5 + (i / steps) * spread;
    pts.push({
      x: defPos.x + Math.cos(a) * rInner,
      y: defPos.y + Math.sin(a) * (rInner / 1.56),
    });
  }
  return {
    points: pts,
    fill: 'rgba(245, 183, 0, 0.20)',
    stroke: 'rgba(245, 183, 0, 0.72)',
    opacity: 1,
  };
}

/**
 * MAYDAN — PROJECT 001: BLIND-SIDE MOVEMENT (34.0s, 6 Ordered Tactical Scenes)
 *
 * Strictly non-living geometric 3D prisms:
 * - Gold Team (#10 Attacker, #7 Ball Carrier, #8 Support): metallic gold hexagonal 3D prisms + geometric direction pointer
 * - Opponent Team (#4 Marker Defender, #5 Center Back, #1 GK): crisp white/silver hexagonal 3D prisms + dark numbers + attention pointer
 * - Realistic dark-green 3D stadium turf (`pitchTheme: 'tactical-turf'`)
 * - Zero MAYDAN watermark during Hook/Scenes 1–5; subtle small `MAYDAN` appears ONLY at the end of Scene 6
 */
export function evaluateMaydanBlindSideFrame(
  timeSec: number,
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = PRESET_BLINDSIDE_BEAT_ENDS,
  subtitleLines: string[] = PRESET_BLINDSIDE_SCENE_META.map((m) => m.defaultSubtitle)
): MaydanFrameState {
  const totalDurationSec = Math.max(0.5, getTotalDuration(beatEndsOrSchedule));
  const progress01 = clamp01(timeSec / totalDurationSec);
  const win = resolveSceneWindow(timeSec, beatEndsOrSchedule);
  const { sceneIndex, localProgress: p, startSec, endSec } = win;
  const sceneSpanSec = Math.max(0.5, endSec - startSec);
  const sceneElapsedSec = Math.max(0, timeSec - startSec);
  const meta = PRESET_BLINDSIDE_SCENE_META[sceneIndex] ?? PRESET_BLINDSIDE_SCENE_META[0]!;

  // Positions & states initialized to baseline
  let p10: Coord = { ...BASE_ATT_10 };
  let p7: Coord = { ...BASE_CARRIER_7_START };
  let p8: Coord = { ...BASE_MID_8 };

  let p4: Coord = { ...BASE_DEF_4 };
  let p5: Coord = { ...BASE_CB_5 };
  let p1: Coord = { ...BASE_GK_1 };

  let f10 = Math.atan2(p7.y - p10.y, p7.x - p10.x);
  let f7 = Math.atan2(p10.y - p7.y, p10.x - p7.x);
  const f8 = -Math.PI / 2;

  let f4 = Math.atan2(p7.y - p4.y, p7.x - p4.x);
  let f5 = Math.atan2(p7.y - p5.y, p7.x - p5.x);
  const f1 = Math.PI / 2;

  let halo10 = 0.55;
  let halo7 = 0.35;
  let emerald10 = 0;
  let danger4 = 0;
  let dangerRing4 = 0;
  let trail10: Coord[] = [];

  let ball: BallVisual = {
    x: p7.x + 0.024,
    y: p7.y - 0.014,
    z: 0,
    scale: 1.05,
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
  let saveCard: SaveCardVisual | null = null;

  let topCallout = meta.topCallout;
  let topCalloutTone: 'gold' | 'red' | 'emerald' | 'white' = 'gold';
  let topCalloutPopScale = computePopScale(sceneElapsedSec, 0.16);
  let freezeFrameStrength = 0;
  let watermarkOpacity = 0; // PART 06 & PART 08: NEVER show MAYDAN before final payoff!

  // 3D Broadcast Camera defaults
  let pitchDeg = 46;
  let yawDeg = -6;
  let cameraZoom = 1.2;
  let panX = 0.52;
  let panY = 0.39;

  // =========================================================================
  // SCENE 01 (00:00–00:03) — THE HOOK
  // Immediate mid-action curiosity: #10 close to #4 yet outside #4's attention,
  // ball moving into #7, #10 starts explosive burst into space. Do NOT reveal full pass yet!
  // =========================================================================
  if (sceneIndex === 0) {
    topCallout = 'قريب منك… بس مو منتبه إلك!';
    topCalloutTone = 'gold';

    const eP = easeInOutCubic(p);
    // Angled push-in camera revealing the proximity & separation immediately
    pitchDeg = lerp(43, 39, eP);
    yawDeg = lerp(-11, -3.5, eP);
    cameraZoom = lerp(1.18, 1.32, eP);
    panX = lerp(0.55, 0.58, eP);
    panY = lerp(0.41, 0.34, eP);

    // Ball glides crisply from #8 into #7's feet (0.00 -> 0.52), then #7 controls forward
    const passInP = easeOutExpo(subProgress(p, 0.0, 0.52));
    const carryP = easeInOutCubic(subProgress(p, 0.45, 1.0));
    p7 = mixCoord({ x: 0.21, y: 0.60 }, { x: 0.28, y: 0.55 }, carryP);
    p4 = mixCoord({ x: 0.57, y: 0.375 }, { x: 0.555, y: 0.385 }, eP);
    p5 = mixCoord({ x: 0.34, y: 0.275 }, { x: 0.33, y: 0.27 }, eP);

    // Defender #4 locked strictly toward ball carrier #7
    f4 = Math.atan2(p7.y - p4.y, p7.x - p4.x);
    f5 = Math.atan2(p7.y - p5.y, p7.x - p5.x);

    // Subtle attention sector teaser on #4 so viewer instantly sees why #4 isn't looking at #10
    visionCones.push({
      x: p4.x,
      y: p4.y,
      facingRad: f4,
      spreadRad: 1.0,
      range: 0.38,
      color: 'white',
      opacity: 0.55 + 0.15 * eP,
      strokeBorder: true,
    });

    // #10 sits close behind #4's blind shoulder, then begins breaking into space (0.48 -> 1.0)
    const burstRaw = subProgress(p, 0.48, 1.0);
    const burstP = easeInOutCubic(burstRaw);
    const hookTarget: Coord = { x: 0.665, y: 0.25 };
    p10 = mixCoord(BASE_ATT_10, hookTarget, burstP);
    f10 = lerpAngle(
      Math.atan2(p7.y - BASE_ATT_10.y, p7.x - BASE_ATT_10.x),
      Math.atan2(hookTarget.y - BASE_ATT_10.y, hookTarget.x - BASE_ATT_10.x),
      clamp01(burstRaw * 1.8)
    );
    f7 = Math.atan2(p10.y - p7.y, p10.x - p7.x);
    halo10 = 0.68 + 0.25 * burstP;
    trail10 = burstRaw > 0.05
      ? buildBezierSprintTrail(BASE_ATT_10, mixCoord(BASE_ATT_10, hookTarget, 0.5), hookTarget, burstRaw, 5)
      : [];

    // Teaser glowing diagonal start arrow (stops short — full solution saved for Scene 4/5!)
    if (burstRaw > 0.1) {
      arrows.push({
        points: [BASE_ATT_10, { x: 0.65, y: 0.235 }],
        color: 'gold',
        progress: easeOutExpo(burstRaw),
        opacity: 0.85,
        dashed: true,
      });
    }

    // Subtle proximity dotted arc between #4 and #10 in first half to highlight "قريب منك"
    const proxFade = 1 - subProgress(p, 0.55, 0.9);
    if (proxFade > 0.04) {
      lines.push({
        from: p4,
        to: p10,
        color: 'gold',
        dashed: true,
        width: 2.2,
        opacity: 0.42 * proxFade,
        progress: 1,
      });
    }

    if (p < 0.52) {
      const evalIn = (u: number): Coord3D => ({
        ...mixCoord({ x: 0.45, y: 0.67 }, { x: p7.x + 0.045, y: p7.y - 0.025 }, u),
        z: passHeightZ(u, 0.022),
      });
      const pt = evalIn(passInP);
      ball = {
        ...pt,
        scale: 1.05,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(evalIn, passInP, 5, 0.05),
      };
    } else {
      ball = {
        x: p7.x + 0.045,
        y: p7.y - 0.026,
        z: Math.abs(Math.sin(carryP * Math.PI * 2)) * 0.008,
        scale: 1.05,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    }
  }
  // =========================================================================
  // SCENE 02 (00:03–00:08) — THE POSITION
  // Brief tactical freeze -> oblique high-angle camera revealing:
  // - Defender #4 translucent attention sector toward Ball Carrier #7
  // - Attacker #10 clearly positioned OUTSIDE attention sector in golden Blind-Side zone
  // =========================================================================
  else if (sceneIndex === 1) {
    topCallout = 'الموقع يصنع الفرق';
    topCalloutTone = 'gold';

    const liftP = easeInOutCubic(subProgress(p, 0.0, 0.42));
    const orbitP = easeInOutCubic(subProgress(p, 0.35, 1.0));
    freezeFrameStrength = Math.sin(clamp01(subProgress(p, 0.0, 0.32)) * Math.PI) * 0.32;

    pitchDeg = lerp(41, 59, liftP);
    yawDeg = lerp(-6, 7.5, orbitP);
    cameraZoom = lerp(1.24, 1.15, liftP);
    panX = lerp(0.54, 0.51, liftP);
    panY = lerp(0.39, 0.41, liftP);

    p7 = mixCoord({ x: 0.25, y: 0.57 }, { x: 0.265, y: 0.56 }, orbitP);
    p4 = { ...BASE_DEF_4 };
    p5 = { ...BASE_CB_5 };
    // Subtle tactical adjustment by #10 sliding slightly deeper into the exact blind-side pocket
    p10 = mixCoord({ x: 0.71, y: 0.365 }, BASE_ATT_10, easeOutExpo(subProgress(p, 0.12, 0.58)));

    f4 = Math.atan2(p7.y - p4.y, p7.x - p4.x);
    f5 = Math.atan2(p7.y - p5.y, p7.x - p5.x);
    f10 = Math.atan2(p7.y - p10.y, p7.x - p10.x); // #10 monitors ball movement!
    f7 = Math.atan2(p10.y - p7.y, p10.x - p7.x);
    halo10 = 0.78 + 0.18 * Math.sin(timeSec * 4.5);

    // 1. Translucent Attention Sector Cone from Defender #4 toward Ball Carrier #7
    const coneReveal = easeOutExpo(subProgress(p, 0.08, 0.36));
    visionCones.push({
      x: p4.x,
      y: p4.y,
      facingRad: f4,
      spreadRad: 1.06,
      range: 0.44 * lerp(0.65, 1.0, coneReveal),
      color: 'white',
      opacity: 0.88 * coneReveal,
      strokeBorder: true,
    });

    // 2. Translucent Golden Blind-Side Sector behind #4's opposite shoulder
    const blindReveal = easeOutExpo(subProgress(p, 0.28, 0.62));
    if (blindReveal > 0.02) {
      const blindPoly = buildBlindSideSectorPoly(p4, f4);
      blindPoly.opacity = 0.92 * blindReveal;
      polygons.push(blindPoly);
    }

    // Subtle gaze line from #10 tracking the ball (#7)
    const watchReveal = easeOutExpo(subProgress(p, 0.52, 0.84));
    if (watchReveal > 0.02) {
      lines.push({
        from: p10,
        to: { x: p7.x + 0.04, y: p7.y - 0.02 },
        color: 'gold',
        dashed: true,
        width: 2.2,
        opacity: 0.5 * watchReveal,
        progress: watchReveal,
      });
    }

    // Crisp non-overlapping 3D turf badges naming the two zones cleanly
    if (coneReveal > 0.5) {
      turfBadges.push({
        x: 0.37,
        y: 0.475,
        z: 0.05,
        text: 'اتجاه الانتباه',
        tone: 'gold',
        pulse: 0.25,
        opacity: clamp01((coneReveal - 0.5) * 2) * 0.9,
      });
    }
    if (blindReveal > 0.45) {
      turfBadges.push({
        x: 0.77,
        y: 0.275,
        z: 0.06,
        text: 'المنطقة العمياء',
        tone: 'gold',
        pulse: 0.5 + 0.35 * Math.sin(timeSec * 5),
        opacity: clamp01((blindReveal - 0.45) * 1.9),
      });
    }

    ball = {
      x: p7.x + 0.044,
      y: p7.y - 0.024,
      z: 0,
      scale: 1.05,
      opacity: 1,
      isShot: false,
      trail: [],
    };
  }
  // =========================================================================
  // SCENE 03 (00:08–00:14) — THE TIMING
  // Close-up geometric shot: ball continues moving with #7; Defender #4 rotates
  // his orientation & attention cone to follow the ball; #10 stays coiled & patient
  // (NEVER starts early — strictly waits for the ball-watching trigger!).
  // =========================================================================
  else if (sceneIndex === 2) {
    topCallout = 'لا تتحرك مبكراً';
    topCalloutTone = 'white';

    const dribbleP = easeInOutCubic(subProgress(p, 0.05, 0.92));
    const camP = easeInOutCubic(p);

    pitchDeg = lerp(52, 44, camP);
    yawDeg = lerp(7.5, -5.5, camP);
    cameraZoom = lerp(1.20, 1.30, camP);
    panX = lerp(0.51, 0.50, camP);
    panY = lerp(0.42, 0.40, camP);

    // Ball Carrier #7 carries smoothly from wide-left across to inside-left half-space
    const carryFrom: Coord = { x: 0.22, y: 0.585 };
    const carryCtrl: Coord = { x: 0.26, y: 0.525 };
    const carryTo: Coord = { x: 0.37, y: 0.505 };
    p7 = quadBezierCoord(carryFrom, carryCtrl, carryTo, dribbleP);

    // Defender #4 shifts 1 step toward the ball and visibly rotates his attention cone!
    p4 = mixCoord(BASE_DEF_4, { x: 0.535, y: 0.39 }, dribbleP * 0.85);
    p5 = mixCoord(BASE_CB_5, { x: 0.34, y: 0.28 }, dribbleP * 0.6);

    // #4 stays glued to ball movement — attention angle rotates cleanly with #7
    f4 = Math.atan2(p7.y - p4.y, p7.x - p4.x);
    f5 = Math.atan2(p7.y - p5.y, p7.x - p5.x);

    // #10 holds patience cleanly onside (micro coiled check-step only, ZERO early burst!)
    const coil = Math.sin(p * Math.PI * 2) * 0.008;
    p10 = {
      x: BASE_ATT_10.x + coil * 0.5,
      y: BASE_ATT_10.y + Math.max(0, coil),
    };
    f10 = lerpAngle(
      Math.atan2(p7.y - p10.y, p7.x - p10.x),
      Math.atan2(TARGET_SPACE_10.y - p10.y, TARGET_SPACE_10.x - p10.x),
      subProgress(p, 0.78, 1.0) * 0.55
    );
    f7 = Math.atan2(p10.y - p7.y, p10.x - p7.x);

    // Ready pulse builds as trigger moment approaches
    const triggerReady = subProgress(p, 0.68, 1.0);
    halo10 = 0.62 + 0.34 * triggerReady;
    halo7 = 0.55 + 0.2 * dribbleP;

    // Show clean ball-carry trace along the turf
    lines.push({
      from: carryFrom,
      to: p7,
      color: 'gold',
      dashed: true,
      width: 3.0,
      opacity: 0.65,
      progress: 1,
    });

    // Defender #4's rotating attention cone — intensifies when #4 fully fixates on ball
    visionCones.push({
      x: p4.x,
      y: p4.y,
      facingRad: f4,
      spreadRad: lerp(1.06, 0.92, triggerReady),
      range: 0.42,
      color: triggerReady > 0.4 ? 'red' : 'white',
      opacity: 0.86,
      strokeBorder: true,
    });

    // Faint golden blind-side hold zone keeping #10 grounded & patient
    const holdPoly = buildBlindSideSectorPoly(p4, f4);
    holdPoly.opacity = 0.52;
    polygons.push(holdPoly);

    // Trigger lock badge right when Defender #4 is completely occupied by the ball
    if (triggerReady > 0.2) {
      turfBadges.push({
        x: p4.x - 0.03,
        y: p4.y - 0.065,
        z: 0.06,
        text: 'منشغل بالكرة!',
        tone: 'red',
        pulse: 0.5 + 0.5 * Math.sin(timeSec * 8),
        opacity: clamp01((triggerReady - 0.2) * 1.6),
      });
    }

    // Ball dribbles smoothly right in front of #7
    const ballDir = Math.atan2(carryTo.y - carryFrom.y, carryTo.x - carryFrom.x);
    ball = {
      x: p7.x + Math.cos(ballDir) * 0.025,
      y: p7.y + Math.sin(ballDir) * 0.022,
      z: Math.abs(Math.sin(dribbleP * Math.PI * 5)) * 0.009,
      scale: 1.05,
      opacity: 1,
      isShot: false,
      trail: [],
    };
  }
  // =========================================================================
  // SCENE 04 (00:14–00:21) — THE DIAGONAL MOVEMENT
  // Dynamic Orbit -> high tactical angle:
  // - #10 changes direction and explodes diagonally behind #4's blind shoulder
  // - Glowing golden trajectory draws progressively on the turf
  // - Open target space blooms in luminous EMERALD GREEN
  // - Defender #4 reacts late and must spin >120° to chase!
  // =========================================================================
  else if (sceneIndex === 3) {
    topCallout = 'الانطلاق القطري';
    topCalloutTone = 'emerald';

    // Dynamic 3D Orbit sweeping smoothly to overhead tactical angle
    const orbitP = easeInOutCubic(subProgress(p, 0.0, 0.65));
    const settleP = easeInOutCubic(subProgress(p, 0.65, 1.0));
    pitchDeg = lerp(44, 57, orbitP) + settleP * 3;
    yawDeg = lerp(-8, 10.5, orbitP) - settleP * 2.5;
    cameraZoom = lerp(1.26, 1.15, orbitP);
    panX = lerp(0.53, 0.52, orbitP);
    panY = lerp(0.36, 0.30, orbitP);

    // #7 holds poise on the ball, opening hips to thread the through-ball
    p7 = mixCoord({ x: 0.37, y: 0.505 }, { x: 0.39, y: 0.485 }, easeInOutCubic(p));
    p5 = mixCoord({ x: 0.34, y: 0.28 }, { x: 0.37, y: 0.255 }, easeInOutCubic(subProgress(p, 0.35, 1.0)));

    // #10 bursts diagonally along curved blind-side run (0.08 -> 0.84)
    const runRaw = subProgress(p, 0.08, 0.84);
    const runP = easeInOutCubic(runRaw);
    p10 = quadBezierCoord(BASE_ATT_10, DIAGONAL_CTRL_10, TARGET_SPACE_10, runP);
    // Tangent along Bezier for exact geometric heading pointer
    const nextPt10 = quadBezierCoord(BASE_ATT_10, DIAGONAL_CTRL_10, TARGET_SPACE_10, Math.min(1, runP + 0.03));
    f10 = Math.atan2(nextPt10.y - p10.y, nextPt10.x - p10.x);
    f7 = Math.atan2(TARGET_SPACE_10.y - p7.y, TARGET_SPACE_10.x - p7.x);

    halo10 = 0.88;
    emerald10 = clamp01(subProgress(p, 0.55, 0.92)) * 0.72;
    trail10 = buildBezierSprintTrail(BASE_ATT_10, DIAGONAL_CTRL_10, TARGET_SPACE_10, runRaw, 7);

    // Defender #4 is caught ball-watching until p=0.40, then scrambles to turn 120° and chase too late!
    const reactRaw = subProgress(p, 0.40, 1.0);
    const reactP = easeInOutCubic(reactRaw);
    p4 = mixCoord({ x: 0.535, y: 0.39 }, { x: 0.565, y: 0.295 }, reactP);
    const ballAngle = Math.atan2(p7.y - p4.y, p7.x - p4.x);
    const chaseAngle = Math.atan2(p10.y - p4.y, p10.x - p4.x);
    f4 = lerpAngle(ballAngle, chaseAngle, reactP);
    f5 = Math.atan2(p10.y - p5.y, p10.x - p5.x);

    // Brief subtle red wrong-footed danger indicator on #4 as he loses #10
    const redPulse = Math.sin(clamp01(subProgress(p, 0.30, 0.85)) * Math.PI);
    danger4 = 0.45 * redPulse;
    dangerRing4 = 0.78 * redPulse;

    // Fading attention cone showing #4's blind spot getting exploited
    const coneFade = 1 - subProgress(p, 0.42, 0.76);
    if (coneFade > 0.02) {
      visionCones.push({
        x: p4.x,
        y: p4.y,
        facingRad: f4,
        spreadRad: 0.92,
        range: 0.38,
        color: 'white',
        opacity: 0.62 * coneFade,
        strokeBorder: true,
      });
    }

    // Progressive diagonal gold path drawn cleanly on the grass
    arrows.push({
      points: [BASE_ATT_10, DIAGONAL_CTRL_10, TARGET_SPACE_10],
      color: 'gold',
      progress: easeOutExpo(subProgress(p, 0.06, 0.80)),
      opacity: 0.96,
      dashed: false,
    });

    // Luminous EMERALD GREEN target space blooming ahead of #10
    const spaceBloom = easeOutExpo(subProgress(p, 0.22, 0.72));
    if (spaceBloom > 0.02) {
      zoneBoxes.push({
        xMin: 0.465,
        xMax: 0.665,
        yMin: 0.115,
        yMax: 0.245,
        tone: 'emerald',
        pulse: 0.45 + 0.45 * Math.sin(timeSec * 5.5),
        opacity: 0.94 * spaceBloom,
      });
      if (spaceBloom > 0.35) {
        turfBadges.push({
          x: 0.77,
          y: 0.175,
          z: 0.055,
          text: 'مساحة مفتوحة',
          tone: 'emerald',
          pulse: 0.45 + 0.35 * Math.sin(timeSec * 5.2),
          opacity: clamp01((spaceBloom - 0.35) * 1.6),
        });
      }
    }

    // Ball ready clearly beside #7's feet, primed for the through-ball
    ball = {
      x: p7.x + 0.044,
      y: p7.y - 0.026,
      z: 0,
      scale: 1.05,
      opacity: 1,
      isShot: false,
      trail: [],
    };
  }
  // =========================================================================
  // SCENE 05 (00:21–00:27) — PASS INTO SPACE
  // Camera tracks ball from #7 into the open emerald space ahead of #10:
  // - Brief contrast showing pass goes AHEAD of #10, NOT to old stationary spot
  // - Weighted curving 3D through-ball with natural loft/bounce
  // - #10 arrives in perfect sync with the ball inside the emerald pocket!
  // =========================================================================
  else if (sceneIndex === 4) {
    topCallout = 'مرّر للمساحة';
    topCalloutTone = 'emerald';

    const passStart = 0.20;
    const passEnd = 0.74;
    const passRaw = subProgress(p, passStart, passEnd);
    const passP = easeOutExpo(passRaw);
    const receiveP = easeInOutCubic(subProgress(p, passEnd, 1.0));

    // #7 steps into the weighted pass
    p7 = mixCoord({ x: 0.38, y: 0.49 }, { x: 0.40, y: 0.465 }, easeOutExpo(subProgress(p, 0.0, 0.28)));
    p5 = mixCoord({ x: 0.35, y: 0.27 }, { x: 0.41, y: 0.22 }, easeInOutCubic(p));

    // #10 times final stride so arrival at TARGET_SPACE_10 synchronizes with pass arrival!
    const runStartPt: Coord = quadBezierCoord(BASE_ATT_10, DIAGONAL_CTRL_10, TARGET_SPACE_10, 0.42);
    const runSyncP = easeInOutCubic(subProgress(p, 0.0, passEnd));
    const strideEnd: Coord = { x: 0.535, y: 0.145 };
    if (p < passEnd) {
      p10 = mixCoord(runStartPt, TARGET_SPACE_10, runSyncP);
      f10 = Math.atan2(TARGET_SPACE_10.y - runStartPt.y, TARGET_SPACE_10.x - runStartPt.x);
      trail10 = buildBezierSprintTrail(
        runStartPt,
        mixCoord(runStartPt, TARGET_SPACE_10, 0.5),
        TARGET_SPACE_10,
        subProgress(p, 0.0, passEnd),
        5
      );
    } else {
      p10 = mixCoord(TARGET_SPACE_10, strideEnd, receiveP);
      f10 = Math.atan2(0.05 - p10.y, 0.50 - p10.x); // Turns immediately toward goal!
    }

    // Defender #4 chases in vain, 2 full steps behind!
    p4 = mixCoord({ x: 0.555, y: 0.36 }, { x: 0.59, y: 0.245 }, easeInOutCubic(p));
    f4 = Math.atan2(p10.y - p4.y, p10.x - p4.x);
    f5 = Math.atan2(p10.y - p5.y, p10.x - p5.x);
    f7 = Math.atan2(TARGET_SPACE_10.y - p7.y, TARGET_SPACE_10.x - p7.x);
    dangerRing4 = 0.45 * (1 - receiveP * 0.5);

    halo10 = 0.85 + 0.15 * receiveP;
    emerald10 = 0.65 + 0.35 * receiveP;
    halo7 = 0.72 * (1 - passRaw * 0.5);

    // Emerald receiving zone stays luminous ahead of #10 (badge placed on clear right turf)
    zoneBoxes.push({
      xMin: 0.465,
      xMax: 0.665,
      yMin: 0.105,
      yMax: 0.235,
      tone: 'emerald',
      pulse: 0.5 + 0.45 * Math.sin(timeSec * 6),
      opacity: 0.92,
    });
    turfBadges.push({
      x: 0.775,
      y: 0.17,
      z: 0.055,
      text: receiveP > 0.15 ? 'استلام بالمساحة ✓' : 'المساحة المفتوحة',
      tone: 'emerald',
      pulse: 0.45 + 0.35 * Math.sin(timeSec * 5.5),
      opacity: 0.95,
    });

    // Subtle faint red dashed line to #10's OLD stationary spot (fades out cleanly once pass launches)
    // illustrating "مو لمكانك الحالي" without arrow clutter
    const wrongLaneFade = 1 - subProgress(p, 0.38, 0.65);
    if (wrongLaneFade > 0.03) {
      lines.push({
        from: p7,
        to: BASE_ATT_10,
        color: 'red',
        dashed: true,
        width: 2.2,
        opacity: 0.36 * wrongLaneFade,
        progress: 1,
      });
    }

    // Dotted pass-preview corridor right before #7 strikes the through-ball
    if (p < passStart + 0.10) {
      const ant = clamp01(p / Math.max(0.05, passStart));
      passPreviews.push({
        points: [p7, PASS_CTRL_7_TO_SPACE, TARGET_SPACE_10],
        color: 'emerald',
        opacity: 0.92 * (1 - subProgress(p, passStart, passStart + 0.10)),
        pulsePhase: ant,
      });
    }

    // Subtle golden diagonal run arc still visible for spatial clarity
    lines.push({
      from: runStartPt,
      to: TARGET_SPACE_10,
      color: 'gold',
      dashed: true,
      width: 2.6,
      opacity: 0.52 * (1 - receiveP * 0.4),
      progress: 1,
    });

    // Weighted curving 3D through-ball with natural flight & turf bounce
    const passFrom: Coord = { x: p7.x + 0.042, y: p7.y - 0.024 };
    const evalPass = (u: number): Coord3D => {
      const xy = quadBezierCoord(passFrom, PASS_CTRL_7_TO_SPACE, TARGET_SPACE_10, u);
      return { ...xy, z: passHeightZ(u, 0.034) };
    };

    if (p < passStart) {
      ball = { ...passFrom, z: 0, scale: 1.05, opacity: 1, isShot: false, trail: [] };
    } else if (p < passEnd) {
      const cur = evalPass(passP);
      ball = {
        ...cur,
        scale: 1.06,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(evalPass, passP, 7, 0.042),
      };
    } else {
      // Controlled cleanly in stride ahead of #10 so #10's badge stays 100% readable!
      ball = {
        x: p10.x - 0.036,
        y: p10.y - 0.030,
        z: Math.abs(Math.sin(receiveP * Math.PI * 2)) * 0.008,
        scale: 1.06,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    }

    // Camera tracks the ball smoothly into the receiving pocket
    const camTrackX = lerp(0.46, 0.54, easeInOutCubic(subProgress(p, 0.12, 0.88)));
    const camTrackY = lerp(0.41, 0.25, easeInOutCubic(subProgress(p, 0.12, 0.88)));
    pitchDeg = lerp(52, 44, easeInOutCubic(p));
    yawDeg = lerp(7.0, -4.5, easeInOutCubic(p));
    cameraZoom = lerp(1.18, 1.30, easeInOutCubic(subProgress(p, 0.15, 0.92)));
    panX = camTrackX;
    panY = camTrackY;
  }
  // =========================================================================
  // SCENE 06 (00:27–00:34) — PAYOFF
  // Seamless continuous full-sequence replay:
  //   Position (0.00-0.14) -> Timing (0.14-0.30) -> Diagonal Burst (0.30-0.54)
  //   -> Through-Ball into Space (0.44-0.68) -> Clean Reception & Formula Banner (0.68-1.00)
  // Small refined `MAYDAN` fades in ONLY at the end!
  // =========================================================================
  else {
    topCallout = 'المكان + التوقيت = مساحة';
    topCalloutTone = 'gold';

    const timingP = easeInOutCubic(subProgress(p, 0.08, 0.34));
    const burstRaw = subProgress(p, 0.26, 0.64);
    const burstP = easeInOutCubic(burstRaw);
    const passRaw = subProgress(p, 0.38, 0.66);
    const passP = easeOutExpo(passRaw);
    const holdP = easeInOutCubic(subProgress(p, 0.66, 1.0));

    // Smooth continuous broadcast crane camera across the entire unbroken sequence
    pitchDeg = lerp(49, 60, easeInOutCubic(p));
    yawDeg = lerp(-6, 5.5, easeInOutCubic(p));
    cameraZoom = lerp(1.16, 1.08, easeInOutCubic(subProgress(p, 0.55, 1.0)));
    panX = 0.51;
    panY = lerp(0.39, 0.35, easeInOutCubic(p));

    // 1. Carrier #7 shifts ball laterally to pull Defender #4's attention
    p7 = mixCoord(BASE_CARRIER_7_START, BASE_CARRIER_7_MID, timingP);

    // 2. Attacker #10 holds blind side -> bursts diagonally -> arrives in emerald space
    const finalStride: Coord = { x: 0.535, y: 0.155 };
    if (p < 0.66) {
      p10 = quadBezierCoord(BASE_ATT_10, DIAGONAL_CTRL_10, TARGET_SPACE_10, burstP);
      const ahead = quadBezierCoord(BASE_ATT_10, DIAGONAL_CTRL_10, TARGET_SPACE_10, Math.min(1, burstP + 0.04));
      f10 = burstRaw > 0.04
        ? Math.atan2(ahead.y - p10.y, ahead.x - p10.x)
        : Math.atan2(p7.y - p10.y, p7.x - p10.x);
      trail10 = buildBezierSprintTrail(BASE_ATT_10, DIAGONAL_CTRL_10, TARGET_SPACE_10, burstRaw, 6);
    } else {
      p10 = mixCoord(TARGET_SPACE_10, finalStride, holdP * 0.65);
      f10 = Math.atan2(0.05 - p10.y, 0.50 - p10.x);
    }

    // 3. Defender #4 watches #7, then turns too late as #10 breaks free
    const defReact = easeInOutCubic(subProgress(p, 0.42, 0.80));
    p4 = mixCoord(BASE_DEF_4, { x: 0.585, y: 0.275 }, defReact);
    p5 = mixCoord(BASE_CB_5, { x: 0.39, y: 0.23 }, defReact);
    f4 = lerpAngle(
      Math.atan2(p7.y - p4.y, p7.x - p4.x),
      Math.atan2(p10.y - p4.y, p10.x - p4.x),
      defReact
    );
    f5 = Math.atan2(p10.y - p5.y, p10.x - p5.x);
    f7 = Math.atan2(TARGET_SPACE_10.y - p7.y, TARGET_SPACE_10.x - p7.x);

    halo10 = 0.82;
    emerald10 = clamp01(subProgress(p, 0.54, 0.78)) * 0.85;

    // Attention cone visible during Position + Timing, fading cleanly once beat
    const coneVis = 1 - subProgress(p, 0.42, 0.60);
    if (coneVis > 0.02) {
      visionCones.push({
        x: p4.x,
        y: p4.y,
        facingRad: f4,
        spreadRad: 1.0,
        range: 0.40,
        color: 'white',
        opacity: 0.72 * coneVis,
        strokeBorder: true,
      });
    }

    // Complete sequence path & luminous emerald payoff space
    if (burstRaw > 0.02) {
      arrows.push({
        points: [BASE_ATT_10, DIAGONAL_CTRL_10, TARGET_SPACE_10],
        color: 'gold',
        progress: easeOutExpo(subProgress(p, 0.24, 0.62)),
        opacity: 0.92,
        dashed: false,
      });
    }

    const spaceVis = easeOutExpo(subProgress(p, 0.32, 0.60));
    if (spaceVis > 0.02) {
      zoneBoxes.push({
        xMin: 0.465,
        xMax: 0.665,
        yMin: 0.11,
        yMax: 0.235,
        tone: 'emerald',
        pulse: 0.45 + 0.45 * Math.sin(timeSec * 5.2),
        opacity: 0.88 * spaceVis,
      });
    }

    // Ball motion synchronized across the continuous replay
    const passFrom: Coord = { x: p7.x + 0.02, y: p7.y - 0.015 };
    const evalReplayPass = (u: number): Coord3D => {
      const xy = quadBezierCoord(passFrom, PASS_CTRL_7_TO_SPACE, TARGET_SPACE_10, u);
      return { ...xy, z: passHeightZ(u, 0.032) };
    };
    if (p < 0.38) {
      ball = { ...passFrom, z: 0, scale: 1.05, opacity: 1, isShot: false, trail: [] };
    } else if (p < 0.66) {
      const cur = evalReplayPass(passP);
      ball = {
        ...cur,
        scale: 1.06,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(evalReplayPass, passP, 7, 0.042),
      };
    } else {
      ball = {
        x: p10.x - 0.036,
        y: p10.y - 0.028,
        z: 0,
        scale: 1.06,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    }

    // Clean High-Save Formula Card at upper-safe band during final payoff hold (0.64 -> 1.00)
    const cardReveal = easeOutExpo(subProgress(p, 0.64, 0.84));
    if (cardReveal > 0.02) {
      saveCard = {
        opacity: cardReveal,
        dimStrength: 0.14 * cardReveal,
        title: 'قاعدة التحرر من الرقابة',
        items: [],
        placement: 'upper-rule-banner',
        ruleLines: [
          { text: 'موقع خارج الانتباه + توقيت مثالي', tone: 'gold' },
          { text: 'انطلاق قطري + تمريرة للمساحة ⚽', tone: 'emerald' },
        ],
      };
    }

    // PART 08 & PART 11: Small refined MAYDAN appears ONLY at the end of Scene 6!
    watermarkOpacity = easeInOutCubic(subProgress(p, 0.62, 0.84));
  }

  // Subtle continuous camera breathing (guarantees zero dead/static frames)
  const breathYaw = Math.sin(timeSec * 0.58) * 0.55;
  const breathPitch = Math.cos(timeSec * 0.44) * 0.35;

  // Assemble strictly non-living geometric 3D hexagonal tokens (ZERO human/animal shapes)
  const tokens: TokenVisual[] = [
    // Opponent Team: crisp white/silver hexagonal geometric prisms with dark jersey numbers
    {
      id: 'bs-opp-gk',
      team: 'opponent',
      label: '1',
      x: p1.x,
      y: p1.y,
      dangerLevel: 0,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: f1,
      trail: [],
      opacity: 0.82,
      geometricShape: 'hex-prism',
      whiteSilverStyle: true,
      showDirectionPointer: false,
    },
    {
      id: 'bs-opp-cb5',
      team: 'opponent',
      label: '5',
      x: p5.x,
      y: p5.y,
      dangerLevel: 0,
      goldHalo: 0,
      dangerRing: 0,
      facingRad: f5,
      trail: [],
      opacity: 0.88,
      geometricShape: 'hex-prism',
      whiteSilverStyle: true,
      showDirectionPointer: true,
      directionPointerColor: 'white',
    },
    {
      id: 'bs-opp-def4',
      team: 'opponent',
      label: '4',
      x: p4.x,
      y: p4.y,
      dangerLevel: danger4,
      goldHalo: 0,
      dangerRing: dangerRing4,
      facingRad: f4,
      trail: [],
      opacity: 1,
      geometricShape: 'hex-prism',
      whiteSilverStyle: true,
      showDirectionPointer: true,
      directionPointerColor: dangerRing4 > 0.35 ? 'red' : 'white',
    },
    // Gold Team: metallic gold hexagonal 3D prisms with clear numbers & geometric heading pointer
    {
      id: 'bs-gold-8',
      team: 'gold',
      label: '8',
      x: p8.x,
      y: p8.y,
      dangerLevel: 0,
      goldHalo: 0.18,
      dangerRing: 0,
      facingRad: f8,
      trail: [],
      opacity: 0.72,
      geometricShape: 'hex-prism',
      showDirectionPointer: false,
    },
    {
      id: 'bs-gold-7',
      team: 'gold',
      label: '7',
      x: p7.x,
      y: p7.y,
      dangerLevel: 0,
      goldHalo: halo7,
      dangerRing: 0,
      facingRad: f7,
      trail: [],
      opacity: 1,
      geometricShape: 'hex-prism',
      showDirectionPointer: true,
      directionPointerColor: 'gold',
    },
    {
      id: 'bs-gold-10',
      team: 'gold',
      label: '10',
      x: p10.x,
      y: p10.y,
      dangerLevel: 0,
      goldHalo: halo10,
      dangerRing: 0,
      emeraldHalo: emerald10,
      facingRad: f10,
      trail: trail10,
      opacity: 1,
      geometricShape: 'hex-prism',
      showDirectionPointer: true,
      directionPointerColor: 'gold',
    },
  ];

  const subtitleText = subtitleLines[sceneIndex] ?? meta.defaultSubtitle;
  const activeCaptionChunk = resolveActiveCaptionChunk(
    subtitleText,
    startSec,
    endSec,
    timeSec,
    sceneIndex,
    p,
    'gold'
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
    subtitleText,
    activeCaptionChunk,
    showGrass231Watermark: 0,
    camera: {
      pitchDeg: pitchDeg + breathPitch,
      yawDeg: yawDeg + breathYaw,
      zoom: cameraZoom,
      panX,
      panY,
      shakeX: 0,
      shakeY: 0,
    },
    cameraZoom,
    cameraFocus: { x: panX, y: panY },
    freezeFrameStrength,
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
    pitchTheme: 'tactical-turf',
    realisticSoccerBall: true,
    visionCones,
    zoneBoxes,
    saveCard,
    watermarkText: 'MAYDAN',
    watermarkOpacity,
    reelsSafeBottom: true,
  };
}

/**
 * PART 13 — Dedicated 9:16 Reels Cover Frame (100% non-living geometric 3D composition):
 * - Dark green realistic 3D stadium turf
 * - Gold geometric #10 attacker & White geometric #4 defender
 * - Translucent attention sector cone + glowing golden diagonal path + crisp 3D football
 * - Cover headline: "فلت من الرقابة بدون مراوغة!"
 * - Small refined MAYDAN mark at bottom
 */
export function evaluateBlindSideCoverFrame(): MaydanFrameState {
  const p7: Coord = { x: 0.28, y: 0.56 };
  const p4: Coord = { x: 0.56, y: 0.38 };
  const p10: Coord = { x: 0.74, y: 0.35 };
  const f4 = Math.atan2(p7.y - p4.y, p7.x - p4.x);
  const f10 = Math.atan2(TARGET_SPACE_10.y - p10.y, TARGET_SPACE_10.x - p10.x);
  const f7 = Math.atan2(TARGET_SPACE_10.y - p7.y, TARGET_SPACE_10.x - p7.x);

  return {
    timeSec: 0,
    totalDurationSec: 34.0,
    progress01: 0,
    sceneIndex: 0,
    localProgress: 0,
    topCallout: 'فلت من الرقابة بدون مراوغة!',
    topCalloutTone: 'gold',
    topCalloutPopScale: 1,
    subtitleText: '',
    activeCaptionChunk: null,
    showGrass231Watermark: 0,
    camera: {
      pitchDeg: 45,
      yawDeg: -7,
      zoom: 1.24,
      panX: 0.53,
      panY: 0.36,
      shakeX: 0,
      shakeY: 0,
    },
    cameraZoom: 1.24,
    cameraFocus: { x: 0.53, y: 0.36 },
    freezeFrameStrength: 0,
    rewindEffectStrength: 0,
    goalFlashOpacity: 0,
    netRippleStrength: 0,
    energyWallStrength: 0,
    energyWallPoints: [],
    spotlightConeStrength: 0,
    passPreviews: [],
    turfBadges: [],
    tokens: [
      {
        id: 'cover-opp-5',
        team: 'opponent',
        label: '5',
        x: BASE_CB_5.x,
        y: BASE_CB_5.y,
        dangerLevel: 0,
        goldHalo: 0,
        dangerRing: 0,
        facingRad: Math.atan2(p7.y - BASE_CB_5.y, p7.x - BASE_CB_5.x),
        trail: [],
        opacity: 0.8,
        geometricShape: 'hex-prism',
        whiteSilverStyle: true,
        showDirectionPointer: true,
        directionPointerColor: 'white',
      },
      {
        id: 'cover-opp-4',
        team: 'opponent',
        label: '4',
        x: p4.x,
        y: p4.y,
        dangerLevel: 0,
        goldHalo: 0,
        dangerRing: 0,
        facingRad: f4,
        trail: [],
        opacity: 1,
        geometricShape: 'hex-prism',
        whiteSilverStyle: true,
        showDirectionPointer: true,
        directionPointerColor: 'white',
      },
      {
        id: 'cover-gold-7',
        team: 'gold',
        label: '7',
        x: p7.x,
        y: p7.y,
        dangerLevel: 0,
        goldHalo: 0.55,
        dangerRing: 0,
        facingRad: f7,
        trail: [],
        opacity: 1,
        geometricShape: 'hex-prism',
        showDirectionPointer: true,
        directionPointerColor: 'gold',
      },
      {
        id: 'cover-gold-10',
        team: 'gold',
        label: '10',
        x: p10.x,
        y: p10.y,
        dangerLevel: 0,
        goldHalo: 0.95,
        dangerRing: 0,
        facingRad: f10,
        trail: [],
        opacity: 1,
        geometricShape: 'hex-prism',
        showDirectionPointer: true,
        directionPointerColor: 'gold',
      },
    ],
    ball: {
      x: p7.x + 0.04,
      y: p7.y - 0.035,
      z: 0.012,
      scale: 1.15,
      opacity: 1,
      isShot: false,
      trail: [],
    },
    lines: [],
    polygons: [buildBlindSideSectorPoly(p4, f4)],
    corridor: null,
    arrows: [
      {
        points: [p10, DIAGONAL_CTRL_10, TARGET_SPACE_10],
        color: 'gold',
        progress: 1,
        opacity: 0.96,
        dashed: false,
      },
    ],
    presetPitchType: '7v7',
    pitchTheme: 'tactical-turf',
    realisticSoccerBall: true,
    visionCones: [
      {
        x: p4.x,
        y: p4.y,
        facingRad: f4,
        spreadRad: 1.04,
        range: 0.42,
        color: 'white',
        opacity: 0.85,
        strokeBorder: true,
      },
    ],
    zoneBoxes: [
      {
        xMin: 0.47,
        xMax: 0.66,
        yMin: 0.115,
        yMax: 0.24,
        tone: 'emerald',
        pulse: 0.65,
        opacity: 0.82,
      },
    ],
    saveCard: null,
    watermarkText: 'MAYDAN',
    watermarkOpacity: 0.92,
    reelsSafeBottom: true,
  };
}
