import {
  BeatEndsTuple,
  KineticCaptionChunk,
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
  PolygonOverlay,
  ShieldArcVisual,
  TokenVisual,
  TurfBadgeVisual,
  TurfZoneBoxVisual,
  clamp01,
  easeInOutCubic,
  easeOutExpo,
  lerp,
} from './choreography';

export type BuildOut331PitchFormat = '8v8' | '7v7';

export interface BuildOut331EvalOptions {
  pitchFormat?: BuildOut331PitchFormat;
}

export const BUILD_OUT_331_BEAT_ENDS: BeatEndsTuple = [
  3.0,  // Scene 1 (0:00–0:03.0): Shock Hook — high press error + slow-mo tap-in
  11.0, // Scene 2 (0:03.0–0:11.0): Step 1 — Stretch pitch into 3-3-1 (8v8 ready / 7v7 GK steps up)
  18.5, // Scene 3 (0:11.0–0:18.5): Step 2 — Twin green triangles & 2-touch wall-pass -> 4v2 break
  25.5, // Scene 4 (0:18.5–0:25.5): Step 3 — Safety Valve GK + forbidden red X + lofted green switch
  29.5, // Scene 5 (0:25.5–0:29.5): Loop Hold — Top-down 3-3-1 + 3 animated tactical arrows + gold frame
];

export const BUILD_OUT_331_DEFAULT_SPEED = 1.08;
export const BUILD_OUT_331_LOOP_TAIL_SEC = 0.3;

export const BUILD_OUT_331_COLORS = {
  danger: '#FF3B30',
  solution: '#34C759',
  reward: '#FFD60A',
} as const;

const DEFAULT_SUBTITLES_AR: string[] = [
  'أول ما الخصم يضغط عليك عالي… إما بتشّتت، أو بتاكل جول هدية.',
  'الحل مو تمرير أسرع. تباعد. الحارس مدافعك الثالث — 8 ضد 8 جاهزة، و7 ضد 7 بتتحول لها بس يطلع.',
  'مثلثين… لمسة ولمسة. بلمستين، نص فريق الخصم صار ورا الكرة — مرتدة 4 ضد 2.',
  'ولو قفلوا كل شي؟ ولا عرضية قدام مرماك. الحارس صمام الأمان — اقلب للجهة العكسية.',
  'احفظها، وابعتها لمدافعين فريقك قبل الحجز الجاي.',
];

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

function subProgress(p: number, start: number, end: number): number {
  if (end <= start) return p >= end ? 1 : 0;
  return clamp01((p - start) / (end - start));
}

function buildBallTrail3D(
  evalPt: (u: number) => Coord3D,
  leg: number,
  steps = 9,
  stepDelta = 0.032
): Coord3D[] {
  if (leg <= 0.02 || leg >= 0.995) return [];
  const trail: Coord3D[] = [];
  for (let i = 1; i <= steps; i++) {
    trail.push(evalPt(Math.max(0, leg - i * stepDelta)));
  }
  return trail;
}

function buildSprintTrail(from: Coord, to: Coord, moveP: number, easeFn = easeInOutCubic): Coord[] {
  if (moveP <= 0.04 || moveP >= 0.97) return [];
  const trail: Coord[] = [];
  for (let i = 1; i <= 5; i++) {
    const u = Math.max(0, moveP - i * 0.045);
    trail.push(mixCoord(from, to, easeFn(u)));
  }
  return trail;
}

function makeGoldToken(
  id: string,
  label: string,
  pos: Coord,
  opts: Partial<TokenVisual> = {}
): TokenVisual {
  return {
    id,
    team: 'gold',
    label,
    x: pos.x,
    y: pos.y,
    dangerLevel: 0,
    goldHalo: opts.goldHalo ?? 0,
    dangerRing: opts.dangerRing ?? 0,
    emeraldHalo: opts.emeraldHalo ?? 0,
    facingRad: opts.facingRad ?? -Math.PI / 2,
    trail: opts.trail ?? [],
    opacity: opts.opacity ?? 1,
    geometricShape: 'cylinder',
    ...opts,
  };
}

function makeOppToken(
  id: string,
  label: string,
  pos: Coord,
  opts: Partial<TokenVisual> = {}
): TokenVisual {
  return {
    id,
    team: 'opponent',
    label,
    x: pos.x,
    y: pos.y,
    dangerLevel: opts.dangerLevel ?? 1,
    goldHalo: 0,
    dangerRing: opts.dangerRing ?? 0,
    facingRad: opts.facingRad ?? Math.PI / 2,
    trail: opts.trail ?? [],
    opacity: opts.opacity ?? 1,
    geometricShape: 'cylinder',
    ...opts,
  };
}

function withCaption(
  lines: string[] | undefined,
  sceneIndex: number,
  sceneStart: number,
  sceneEnd: number,
  timeSec: number,
  p: number
): { subtitleText: string; activeCaptionChunk: KineticCaptionChunk | null } {
  const subtitleText =
    lines?.[sceneIndex]?.trim() || DEFAULT_SUBTITLES_AR[sceneIndex] || '';
  const activeCaptionChunk = subtitleText
    ? resolveActiveCaptionChunk(
        subtitleText,
        sceneStart,
        sceneEnd,
        timeSec,
        Math.min(5, sceneIndex),
        p
      )
    : null;
  return { subtitleText, activeCaptionChunk };
}

/**
 * Evaluates a single frame of «كسر الضغط العالي 3-3-1 (البناء من الخلف — 30 ثانية)»
 * directly on the original MAYDAN 3D obsidian pitch engine (`pitchTheme === undefined`).
 * Supports dynamic switching between '8v8' (16 tokens) and '7v7' (14 tokens, GK steps up into 3-3-1).
 */
export function evaluateMaydanBuildOut331Frame(
  timeSec: number,
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = BUILD_OUT_331_BEAT_ENDS,
  subtitleLines?: string[],
  options: BuildOut331EvalOptions = {}
): MaydanFrameState {
  const pitchFormat: BuildOut331PitchFormat = options.pitchFormat ?? '8v8';
  const is8v8 = pitchFormat === '8v8';
  const totalDurationSec = getTotalDuration(beatEndsOrSchedule);
  const clampedTime = Math.max(0, Math.min(totalDurationSec, timeSec));
  const win = resolveSceneWindow(clampedTime, beatEndsOrSchedule);
  const sceneIndex = Math.min(4, win.sceneIndex);
  const p = clamp01(win.localProgress);
  const progress01 = totalDurationSec > 0 ? clampedTime / totalDurationSec : 0;

  const { subtitleText, activeCaptionChunk } = withCaption(
    subtitleLines,
    sceneIndex,
    win.startSec,
    win.endSec,
    clampedTime,
    p
  );

  const tokens: TokenVisual[] = [];
  const lines: DashedLineVisual[] = [];
  const polygons: PolygonOverlay[] = [];
  const arrows: CurvedArrowVisual[] = [];
  const turfBadges: TurfBadgeVisual[] = [];
  const zoneBoxes: TurfZoneBoxVisual[] = [];
  let shieldArc: ShieldArcVisual | null = null;

  let ball: BallVisual = {
    x: 0.5,
    y: 0.85,
    z: 0,
    scale: 1,
    opacity: 1,
    isShot: false,
    trail: [],
  };

  let camera: Camera3D = {
    pitchDeg: 55,
    yawDeg: 0,
    zoom: 1.0,
    panX: 0.5,
    panY: 0.52,
  };

  let topCallout = '';
  let topCalloutTone: 'gold' | 'red' | 'emerald' | 'white' = 'gold';
  let freezeFrameStrength = 0;
  let netRippleBottomStrength = 0;
  let flashColor: 'red' | 'green' | undefined;
  let flashOpacity = 0;
  let forbiddenPassX: { x: number; y: number; size?: number; opacity: number } | undefined;
  let subBanner: { text: string; tone?: 'emerald' | 'gold' | 'red'; opacity: number } | undefined;
  let goldFrameOpacity = 0;
  let headlineText = '';
  let headlineTone: 'white-red-shadow' | 'gold' | 'red' | 'emerald' | 'white' = 'gold';
  let headlineAnim: 'pop' | 'slide_up' | 'typewriter' = 'pop';
  let headlineAnimP = 1;
  let headlineShake = 0;

  // =========================================================================
  // SCENE 1 (0:00–0:03.0): SHOCK HOOK — High Press Trap + Slow-Mo Tap-in Goal
  // =========================================================================
  if (sceneIndex === 0) {
    // 0:00–0:01.8 (p 0..0.60): Full speed high press & bad lateral pass
    // 0:01.8–0:02.0 (p 0.60..0.67): Interception burst
    // 0:02.0–0:03.0 (p 0.67..1.00): Cinematic Slow-mo ONLY on the tap-in shot!
    const pressP = easeInOutCubic(subProgress(p, 0, 0.55));
    const badPassP = subProgress(p, 0.24, 0.56);
    const slowMoPhase = subProgress(p, 0.67, 1.0);
    const isSlowMo = p >= 0.67;

    // High camera behind our goal (bottom = our goal at y=1.0)
    const camBeat2 = easeInOutCubic(subProgress(p, 0.60, 1.0));
    camera = {
      pitchDeg: lerp(45, 51, camBeat2) + Math.sin(clampedTime * 2.2) * 0.6,
      yawDeg: lerp(-3, 5, camBeat2),
      zoom: lerp(1.06, 1.22, camBeat2),
      panX: lerp(0.5, 0.52, camBeat2),
      panY: lerp(0.70, 0.78, camBeat2),
      shakeX: p >= 0.76 && p <= 0.88 ? Math.sin(clampedTime * 75) * 4.5 * (1 - subProgress(p, 0.76, 0.88)) : 0,
      shakeY: p >= 0.76 && p <= 0.88 ? Math.cos(clampedTime * 68) * 3.5 * (1 - subProgress(p, 0.76, 0.88)) : 0,
    };

    const gkPos = mixCoord({ x: 0.50, y: 0.93 }, { x: 0.43, y: 0.93 }, easeOutExpo(subProgress(p, 0.52, 0.95)));
    const lcbPos = mixCoord({ x: 0.28, y: 0.84 }, { x: 0.26, y: 0.85 }, pressP);
    const rcbPos = mixCoord({ x: 0.72, y: 0.84 }, { x: 0.74, y: 0.85 }, pressP);
    const cbPos = mixCoord({ x: 0.50, y: 0.87 }, { x: 0.52, y: 0.88 }, pressP);
    const lmPos = { x: 0.22, y: 0.64 };
    const cmPos = { x: 0.48, y: 0.66 };
    const rmPos = { x: 0.78, y: 0.64 };
    const stPos = { x: 0.52, y: 0.42 };

    tokens.push(
      makeGoldToken('gk', '1', gkPos, { dangerRing: isSlowMo ? 0.65 : 0 }),
      makeGoldToken('lcb', '4', lcbPos, { dangerRing: p < 0.6 ? 0.75 : 0.3 }),
      makeGoldToken('rcb', '5', rcbPos),
      makeGoldToken('lm', '11', lmPos),
      makeGoldToken('cm', '6', cmPos),
      makeGoldToken('rm', '7', rmPos),
      makeGoldToken('st', '9', stPos)
    );
    if (is8v8) {
      tokens.push(makeGoldToken('cb', '3', cbPos));
    }

    // 3 aggressive high-pressing opponents with pulsing #FF3B30 pressure rings
    const ostStart = { x: 0.47, y: 0.68 };
    const ostIntercept = { x: 0.51, y: 0.83 };
    const ostTapIn = { x: 0.52, y: 0.88 };
    const ostPos =
      p < 0.56
        ? mixCoord(ostStart, ostIntercept, easeInOutCubic(subProgress(p, 0.0, 0.56)))
        : mixCoord(ostIntercept, ostTapIn, easeOutExpo(subProgress(p, 0.56, 0.85)));

    const olmPos = mixCoord({ x: 0.23, y: 0.68 }, { x: 0.30, y: 0.80 }, pressP);
    const ormPos = mixCoord({ x: 0.75, y: 0.68 }, { x: 0.69, y: 0.80 }, pressP);

    const ringPulse = 0.7 + 0.3 * Math.sin(clampedTime * 16);
    tokens.push(
      makeOppToken('ogk', '1', { x: 0.50, y: 0.09 }, { dangerLevel: 0.65 }),
      makeOppToken('olb', '3', { x: 0.24, y: 0.27 }, { dangerLevel: 0.75 }),
      makeOppToken('orb', '2', { x: 0.76, y: 0.27 }, { dangerLevel: 0.75 }),
      makeOppToken('ocm', '8', { x: 0.50, y: 0.48 }, { dangerLevel: 0.85 }),
      makeOppToken('olm', '11', olmPos, {
        dangerLevel: 1,
        dangerRing: ringPulse,
        trail: buildSprintTrail({ x: 0.23, y: 0.68 }, { x: 0.30, y: 0.80 }, pressP),
      }),
      makeOppToken('orm', '7', ormPos, {
        dangerLevel: 1,
        dangerRing: ringPulse,
        trail: buildSprintTrail({ x: 0.75, y: 0.68 }, { x: 0.69, y: 0.80 }, pressP),
      }),
      makeOppToken('ost', '9', ostPos, {
        dangerLevel: 1,
        dangerRing: 1.0,
        trail: p < 0.67 ? buildSprintTrail(ostStart, ostIntercept, subProgress(p, 0, 0.56)) : [],
      })
    );
    if (is8v8) {
      tokens.push(makeOppToken('ocb', '5', { x: 0.50, y: 0.24 }, { dangerLevel: 0.75 }));
    }

    // Dangerous red lateral pass arrow across our goalmouth
    if (p >= 0.16 && p <= 0.72) {
      arrows.push({
        points: [lcbPos, { x: 0.50, y: 0.83 }, rcbPos],
        color: 'red',
        progress: easeOutExpo(subProgress(p, 0.16, 0.50)),
        opacity: p < 0.58 ? 0.9 : 1 - subProgress(p, 0.58, 0.72),
        dashed: true,
      });
    }

    // Ball motion: LCB panicked lateral pass -> intercepted by OST -> Slow-mo Tap-in shot!
    if (p < 0.24) {
      ball = { x: lcbPos.x + 0.02, y: lcbPos.y - 0.01, z: 0, scale: 1, opacity: 1, isShot: false, trail: [] };
    } else if (p < 0.56) {
      const bPos = mixCoord(lcbPos, ostIntercept, badPassP);
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D((u) => ({ ...mixCoord(lcbPos, ostIntercept, u), z: 0 }), badPassP, 6),
      };
    } else if (p < 0.67) {
      // Quick touch to set up tap-in
      const prepP = subProgress(p, 0.56, 0.67);
      const bPos = mixCoord(ostIntercept, ostTapIn, prepP);
      ball = { x: bPos.x, y: bPos.y + 0.02, z: 0, scale: 1, opacity: 1, isShot: false, trail: [] };
    } else {
      // Cinematic slow-mo tap-in finish (0:02.0–0:03.0)
      const shotEase = easeOutExpo(slowMoPhase * 0.92);
      const shotTarget = { x: 0.55, y: 0.995 };
      const bPos = mixCoord({ x: ostTapIn.x, y: ostTapIn.y + 0.02 }, shotTarget, shotEase);
      const zLift = Math.sin(shotEase * Math.PI) * 0.035;
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: zLift,
        scale: 1.08,
        opacity: 1,
        isShot: true,
        trail: buildBallTrail3D(
          (u) => ({
            ...mixCoord({ x: ostTapIn.x, y: ostTapIn.y + 0.02 }, shotTarget, u),
            z: Math.sin(u * Math.PI) * 0.035,
          }),
          shotEase,
          8
        ),
      };
      freezeFrameStrength = 0.34 * Math.sin(slowMoPhase * Math.PI);
      netRippleBottomStrength = subProgress(slowMoPhase, 0.38, 0.92);
      flashColor = 'red';
      flashOpacity = 0.24 * (1 - subProgress(slowMoPhase, 0.35, 0.95)) * subProgress(slowMoPhase, 0.2, 0.38);
    }

    // Highlight red danger zone in front of our goal
    zoneBoxes.push({
      xMin: 0.28,
      xMax: 0.72,
      yMin: 0.78,
      yMax: 0.95,
      tone: 'red',
      pulse: ringPulse,
      opacity: isSlowMo ? 0.55 : 0.32,
    });

    headlineText = '❌ التمريرة العرضية = جول هدية';
    headlineTone = 'red';
    headlineAnim = 'pop';
    headlineAnimP = subProgress(p, 0, 0.22);
    headlineShake = isSlowMo ? 0.45 * (1 - slowMoPhase) : 0;
    topCallout = '';
    topCalloutTone = 'red';
  }

  // =========================================================================
  // SCENE 2 (0:03.0–0:11.0): STEP 1 — STRETCH PITCH INTO 3-3-1 (8v8 & 7v7)
  // =========================================================================
  else if (sceneIndex === 1) {
    // Quick cut to Top-down angle with smooth periodic zoom-in pulses every ~2s
    const spreadP = easeInOutCubic(subProgress(p, 0.08, 0.48));
    const gkStepP = easeInOutCubic(subProgress(p, 0.32, 0.66));
    const lineDrawP = easeOutExpo(subProgress(p, 0.48, 0.82));
    const zoomStep =
      p < 0.25
        ? lerp(0.92, 0.97, subProgress(p, 0, 0.25))
        : p < 0.5
          ? lerp(0.97, 1.03, subProgress(p, 0.25, 0.5))
          : p < 0.75
            ? lerp(1.03, 1.09, subProgress(p, 0.5, 0.75))
            : lerp(1.09, 1.13, subProgress(p, 0.75, 1.0));

    camera = {
      pitchDeg: lerp(65, 59, p),
      yawDeg: Math.sin(p * Math.PI) * 3.5,
      zoom: zoomStep,
      panX: 0.5,
      panY: lerp(0.56, 0.62, p),
    };

    // Starting compressed -> stretching wide into clean 3-3-1
    const lcbPos = mixCoord({ x: 0.31, y: 0.80 }, { x: 0.15, y: 0.80 }, spreadP);
    const rcbPos = mixCoord({ x: 0.69, y: 0.80 }, { x: 0.85, y: 0.80 }, spreadP);
    // 7v7: GK steps up confidently between LCB & RCB to act as 3rd defender!
    // 8v8: Back 3 (LCB, CB, RCB) spreads wide right away; GK supports calmly behind.
    const gkPos = is8v8
      ? mixCoord({ x: 0.50, y: 0.93 }, { x: 0.50, y: 0.91 }, gkStepP)
      : mixCoord({ x: 0.50, y: 0.93 }, { x: 0.50, y: 0.82 }, gkStepP);
    const cbPos = mixCoord({ x: 0.50, y: 0.81 }, { x: 0.50, y: 0.82 }, spreadP);

    const lmPos = mixCoord({ x: 0.26, y: 0.60 }, { x: 0.09, y: 0.56 }, spreadP);
    const cmPos = mixCoord({ x: 0.50, y: 0.62 }, { x: 0.50, y: 0.57 }, spreadP);
    const rmPos = mixCoord({ x: 0.74, y: 0.60 }, { x: 0.91, y: 0.56 }, spreadP);
    const stPos = mixCoord({ x: 0.50, y: 0.40 }, { x: 0.50, y: 0.33 }, spreadP);

    const backCenterNode = is8v8 ? cbPos : gkPos;

    tokens.push(
      makeGoldToken('gk', '1', gkPos, {
        emeraldHalo: !is8v8 ? gkStepP * 0.95 : 0.45 * gkStepP,
        goldHalo: !is8v8 ? gkStepP * 0.7 : 0.3,
        trail: !is8v8 ? buildSprintTrail({ x: 0.50, y: 0.93 }, { x: 0.50, y: 0.82 }, gkStepP) : [],
      }),
      makeGoldToken('lcb', '4', lcbPos, {
        emeraldHalo: spreadP * 0.75,
        trail: buildSprintTrail({ x: 0.31, y: 0.80 }, { x: 0.15, y: 0.80 }, spreadP),
      }),
      makeGoldToken('rcb', '5', rcbPos, {
        emeraldHalo: spreadP * 0.75,
        trail: buildSprintTrail({ x: 0.69, y: 0.80 }, { x: 0.85, y: 0.80 }, spreadP),
      }),
      makeGoldToken('lm', '11', lmPos, {
        emeraldHalo: spreadP * 0.65,
        trail: buildSprintTrail({ x: 0.26, y: 0.60 }, { x: 0.09, y: 0.56 }, spreadP),
      }),
      makeGoldToken('cm', '6', cmPos, { emeraldHalo: spreadP * 0.45 }),
      makeGoldToken('rm', '7', rmPos, {
        emeraldHalo: spreadP * 0.65,
        trail: buildSprintTrail({ x: 0.74, y: 0.60 }, { x: 0.91, y: 0.56 }, spreadP),
      }),
      makeGoldToken('st', '9', stPos)
    );
    if (is8v8) {
      tokens.push(makeGoldToken('cb', '3', cbPos, { emeraldHalo: spreadP * 0.85 }));
    }

    // Opponents pressing narrower central channel -> outnumbered by wide back 3!
    tokens.push(
      makeOppToken('ogk', '1', { x: 0.50, y: 0.09 }, { dangerLevel: 0.65 }),
      makeOppToken('olb', '3', { x: 0.28, y: 0.27 }, { dangerLevel: 0.75 }),
      makeOppToken('orb', '2', { x: 0.72, y: 0.27 }, { dangerLevel: 0.75 }),
      makeOppToken('ocm', '8', { x: 0.50, y: 0.48 }, { dangerLevel: 0.85 }),
      makeOppToken('olm', '11', mixCoord({ x: 0.31, y: 0.66 }, { x: 0.30, y: 0.69 }, spreadP), { dangerLevel: 1, dangerRing: 0.55 }),
      makeOppToken('orm', '7', mixCoord({ x: 0.69, y: 0.66 }, { x: 0.70, y: 0.69 }, spreadP), { dangerLevel: 1, dangerRing: 0.55 }),
      makeOppToken('ost', '9', mixCoord({ x: 0.50, y: 0.68 }, { x: 0.50, y: 0.71 }, spreadP), { dangerLevel: 1, dangerRing: 0.65 })
    );
    if (is8v8) {
      tokens.push(makeOppToken('ocb', '5', { x: 0.50, y: 0.24 }, { dangerLevel: 0.75 }));
    }

    // Glowing green dashed line (#34C759) linking the back 3 (LCB -- GK/CB -- RCB)
    lines.push(
      {
        from: lcbPos,
        to: backCenterNode,
        color: 'emerald',
        dashed: true,
        width: 5.2,
        opacity: 0.95,
        progress: lineDrawP,
      },
      {
        from: backCenterNode,
        to: rcbPos,
        color: 'emerald',
        dashed: true,
        width: 5.2,
        opacity: 0.95,
        progress: lineDrawP,
      },
      // Midfield 3 subtle horizontal structure link
      {
        from: lmPos,
        to: cmPos,
        color: 'emerald',
        dashed: true,
        width: 2.6,
        opacity: 0.55 * lineDrawP,
        progress: lineDrawP,
      },
      {
        from: cmPos,
        to: rmPos,
        color: 'emerald',
        dashed: true,
        width: 2.6,
        opacity: 0.55 * lineDrawP,
        progress: lineDrawP,
      }
    );

    // Wide opening movement arrows on touchlines
    if (p < 0.65) {
      const aOp = p < 0.45 ? 0.85 : 0.85 * (1 - subProgress(p, 0.45, 0.65));
      arrows.push(
        { points: [{ x: 0.26, y: 0.60 }, { x: 0.09, y: 0.56 }], color: 'emerald', progress: spreadP, opacity: aOp, dashed: false },
        { points: [{ x: 0.74, y: 0.60 }, { x: 0.91, y: 0.56 }], color: 'emerald', progress: spreadP, opacity: aOp, dashed: false }
      );
    }

    // Ball rests calmly at back-3 central ball-carrier (GK in 7v7 or CB in 8v8)
    ball = { x: backCenterNode.x + 0.025, y: backCenterNode.y - 0.02, z: 0, scale: 1, opacity: 1, isShot: false, trail: [] };

    if (p >= 0.45) {
      turfBadges.push({
        x: backCenterNode.x,
        y: backCenterNode.y + 0.075,
        z: 0.03,
        text: is8v8 ? '3-3-1 جاهزة ✅' : 'الحارس = مدافع 3 🧠',
        tone: 'emerald',
        pulse: 0.5 + 0.5 * Math.sin(clampedTime * 7),
        opacity: easeOutExpo(subProgress(p, 0.45, 0.62)),
      });
    }

    headlineText = '3-3-1 = لاعب زيادة بالخلف 🧠';
    headlineTone = 'emerald';
    headlineAnim = 'slide_up';
    headlineAnimP = subProgress(p, 0, 0.16);
    subBanner = {
      text: '8 ضد 8 ✅ | 7 ضد 7 ✅',
      tone: 'emerald',
      opacity: easeOutExpo(subProgress(p, 0.20, 0.36)),
    };
  }

  // =========================================================================
  // SCENE 3 (0:11.0–0:18.5): STEP 2 — TWIN TRIANGLES & 2-TOUCH WALL PASS -> 4v2
  // =========================================================================
  else if (sceneIndex === 2) {
    // Dynamic Broadcast Side Angle cutting cleanly every ~2s
    const phaseA = subProgress(p, 0.0, 0.30); // Triangles light up + opponent presses right
    const pass1P = easeInOutCubic(subProgress(p, 0.24, 0.46)); // RCB/RM -> Pivot/ST
    const pass2P = easeInOutCubic(subProgress(p, 0.46, 0.66)); // One-touch wall-pass to opposite wing (LM)
    const break4v2P = easeInOutCubic(subProgress(p, 0.62, 1.0)); // 4v2 overload surge

    camera = {
      pitchDeg: lerp(52, 47, break4v2P),
      yawDeg: lerp(-12, 7, easeInOutCubic(p)),
      zoom: p < 0.5 ? lerp(1.02, 1.09, p * 2) : lerp(1.09, 1.15, (p - 0.5) * 2),
      panX: lerp(0.56, 0.44, easeInOutCubic(subProgress(p, 0.35, 0.85))),
      panY: lerp(0.58, 0.38, break4v2P),
    };

    const gkPos = is8v8 ? { x: 0.50, y: 0.90 } : { x: 0.50, y: 0.82 };
    const lcbPos = { x: 0.16, y: 0.78 };
    const cbPos = { x: 0.50, y: 0.80 };
    const rcbPos = { x: 0.84, y: 0.76 };

    const rmStart = { x: 0.90, y: 0.56 };
    const rmEnd = { x: 0.82, y: 0.32 };
    const rmPos = mixCoord(rmStart, rmEnd, break4v2P);

    const cmStart = { x: 0.52, y: 0.57 };
    const cmEnd = { x: 0.54, y: 0.35 };
    const cmPos = mixCoord(cmStart, cmEnd, break4v2P);

    const lmStart = { x: 0.11, y: 0.54 };
    const lmEnd = { x: 0.18, y: 0.26 };
    const lmPos = mixCoord(lmStart, lmEnd, break4v2P);

    const stStart = { x: 0.52, y: 0.38 };
    const stMid = { x: 0.55, y: 0.45 }; // Checks toward ball as wall-pass station
    const stEnd = { x: 0.48, y: 0.22 };
    const stPos =
      p < 0.55
        ? mixCoord(stStart, stMid, easeInOutCubic(subProgress(p, 0.18, 0.48)))
        : mixCoord(stMid, stEnd, easeInOutCubic(subProgress(p, 0.55, 0.95)));

    tokens.push(
      makeGoldToken('gk', '1', gkPos),
      makeGoldToken('lcb', '4', lcbPos),
      makeGoldToken('rcb', '5', rcbPos, { emeraldHalo: p < 0.4 ? 0.7 : 0 }),
      makeGoldToken('rm', '7', rmPos, {
        emeraldHalo: p < 0.5 ? 0.8 : 0.4,
        goldHalo: break4v2P * 0.85,
        trail: buildSprintTrail(rmStart, rmEnd, break4v2P),
      }),
      makeGoldToken('cm', '6', cmPos, {
        emeraldHalo: p >= 0.2 && p <= 0.65 ? 0.9 : 0.3,
        goldHalo: break4v2P * 0.9,
        trail: buildSprintTrail(cmStart, cmEnd, break4v2P),
      }),
      makeGoldToken('lm', '11', lmPos, {
        emeraldHalo: p >= 0.45 ? 0.95 : 0.4,
        goldHalo: break4v2P * 1.0,
        trail: buildSprintTrail(lmStart, lmEnd, break4v2P),
      }),
      makeGoldToken('st', '9', stPos, {
        emeraldHalo: p >= 0.25 && p <= 0.65 ? 0.95 : 0.3,
        goldHalo: break4v2P * 0.95,
        trail: p >= 0.55 ? buildSprintTrail(stMid, stEnd, subProgress(p, 0.55, 0.95)) : [],
      })
    );
    if (is8v8) {
      tokens.push(makeGoldToken('cb', '3', cbPos));
    }

    // Half of the opponent team commits to press right -> gets bypassed behind the ball!
    const pressCommit = easeInOutCubic(subProgress(p, 0.0, 0.45));
    const ostPos = mixCoord({ x: 0.64, y: 0.67 }, { x: 0.78, y: 0.71 }, pressCommit);
    const ormPos = mixCoord({ x: 0.78, y: 0.58 }, { x: 0.84, y: 0.62 }, pressCommit);
    const ocmPos = mixCoord({ x: 0.58, y: 0.54 }, { x: 0.69, y: 0.56 }, pressCommit);
    const olmPos = mixCoord({ x: 0.34, y: 0.56 }, { x: 0.44, y: 0.58 }, pressCommit);
    // Only 2 defenders left back facing 4 attackers!
    const olbPos = mixCoord({ x: 0.34, y: 0.28 }, { x: 0.36, y: 0.26 }, break4v2P);
    const orbPos = mixCoord({ x: 0.66, y: 0.28 }, { x: 0.64, y: 0.26 }, break4v2P);

    const pressOpacity = 1 - break4v2P * 0.4;
    tokens.push(
      makeOppToken('ogk', '1', { x: 0.50, y: 0.09 }, { dangerLevel: 0.7 }),
      makeOppToken('olb', '3', olbPos, { dangerLevel: 1, dangerRing: break4v2P * 0.7 }),
      makeOppToken('orb', '2', orbPos, { dangerLevel: 1, dangerRing: break4v2P * 0.7 }),
      makeOppToken('ost', '9', ostPos, { dangerLevel: 1, dangerRing: pressOpacity * 0.9 }),
      makeOppToken('orm', '7', ormPos, { dangerLevel: 1, dangerRing: pressOpacity * 0.85 }),
      makeOppToken('ocm', '8', ocmPos, { dangerLevel: 1, dangerRing: pressOpacity * 0.7 }),
      makeOppToken('olm', '11', olmPos, { dangerLevel: 0.9 })
    );
    if (is8v8) {
      tokens.push(makeOppToken('ocb', '5', { x: 0.56, y: 0.52 }, { dangerLevel: 0.9 }));
    }

    // Twin glowing green tactical triangles (#34C759) right & left linking midfield 3 + ST
    const triOp = p < 0.65 ? easeOutExpo(subProgress(p, 0.02, 0.24)) * 0.92 : 0.92 * (1 - subProgress(p, 0.65, 0.82));
    if (triOp > 0.02) {
      polygons.push(
        {
          points: [rmPos, cmPos, stPos],
          fill: 'rgba(52, 199, 89, 0.22)',
          stroke: '#34C759',
          opacity: triOp,
        },
        {
          points: [lmPos, cmPos, stPos],
          fill: 'rgba(52, 199, 89, 0.22)',
          stroke: '#34C759',
          opacity: triOp,
        }
      );
    }

    // Ball: RCB -> RM (0..0.24) -> Wall-pass to ST/CM (0.24..0.46) -> 1-touch laser to opposite LM (0.46..0.66) -> LM attacks 4v2
    if (p < 0.24) {
      const u = easeInOutCubic(subProgress(p, 0.0, 0.24));
      const bPos = mixCoord(rcbPos, rmPos, u);
      ball = { x: bPos.x, y: bPos.y, z: 0, scale: 1, opacity: 1, isShot: false, trail: buildBallTrail3D((s) => ({ ...mixCoord(rcbPos, rmPos, s), z: 0 }), u, 6) };
    } else if (p < 0.46) {
      const bPos = mixCoord(rmPos, stPos, pass1P);
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trailColor: 'emerald',
        trail: buildBallTrail3D((s) => ({ ...mixCoord(rmPos, stPos, s), z: 0 }), pass1P, 7),
      };
    } else if (p < 0.66) {
      const bPos = mixCoord(stPos, lmPos, pass2P);
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trailColor: 'emerald',
        trail: buildBallTrail3D((s) => ({ ...mixCoord(stPos, lmPos, s), z: 0 }), pass2P, 8),
      };
    } else {
      const carry = subProgress(p, 0.66, 1.0);
      ball = {
        x: lmPos.x + 0.025,
        y: lmPos.y - 0.025,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: carry > 0.05 ? [{ x: lmPos.x + 0.01, y: lmPos.y + 0.02, z: 0 }] : [],
      };
    }

    // Animated green attacking surge arrows revealing 4v2 numerical superiority
    if (p >= 0.56) {
      const surgeP = easeOutExpo(subProgress(p, 0.56, 0.88));
      arrows.push(
        { points: [lmPos, { x: 0.24, y: 0.14 }], color: 'emerald', progress: surgeP, opacity: 0.95, dashed: false },
        { points: [stPos, { x: 0.46, y: 0.14 }], color: 'emerald', progress: surgeP, opacity: 0.92, dashed: false },
        { points: [cmPos, { x: 0.58, y: 0.19 }], color: 'emerald', progress: surgeP, opacity: 0.9, dashed: false },
        { points: [rmPos, { x: 0.76, y: 0.16 }], color: 'emerald', progress: surgeP, opacity: 0.92, dashed: false }
      );

      // Golden reward zone (#FFD60A) illuminating the open 4v2 scoring opportunity
      zoneBoxes.push({
        xMin: 0.15,
        xMax: 0.85,
        yMin: 0.06,
        yMax: 0.34,
        tone: 'gold',
        label: 'مرتدة 4 ضد 2 ⚡',
        pulse: 0.5 + 0.5 * Math.sin(clampedTime * 9),
        opacity: surgeP * 0.82,
      });

      turfBadges.push({
        x: 0.50,
        y: 0.20,
        z: 0.04,
        text: '4 ضد 2 ⚡',
        tone: 'gold',
        pulse: 0.5 + 0.5 * Math.sin(clampedTime * 10),
        opacity: surgeP,
      });
    }

    headlineText = 'بلمستين = 4 ضد 2 ⚡';
    headlineTone = 'gold';
    headlineAnim = phaseA < 0.8 ? 'slide_up' : 'pop';
    headlineAnimP = subProgress(p, 0, 0.16);
  }

  // =========================================================================
  // SCENE 4 (0:18.5–0:25.5): STEP 3 — SAFETY VALVE GK + RED X + LOFTED SWITCH
  // =========================================================================
  else if (sceneIndex === 3) {
    const backPassP = easeInOutCubic(subProgress(p, 0.05, 0.26));
    const dangerPhase = p < 0.52;
    const xPulse = subProgress(p, 0.24, 0.52);
    const loftP = easeInOutCubic(subProgress(p, 0.54, 0.90));
    const openSpaceP = easeOutExpo(subProgress(p, 0.52, 0.76));

    // Camera rotates dynamically from locked left-side press to wide open opposite flank
    camera = {
      pitchDeg: lerp(54, 60, easeInOutCubic(subProgress(p, 0.48, 0.90))),
      yawDeg: lerp(8, -8, easeInOutCubic(subProgress(p, 0.45, 0.95))),
      zoom: lerp(1.06, 0.96, easeInOutCubic(subProgress(p, 0.45, 0.92))),
      panX: lerp(0.36, 0.62, easeInOutCubic(subProgress(p, 0.50, 0.92))),
      panY: lerp(0.68, 0.54, easeInOutCubic(subProgress(p, 0.50, 0.92))),
    };

    const gkPos = is8v8 ? { x: 0.50, y: 0.90 } : { x: 0.50, y: 0.84 };
    const lcbPos = { x: 0.18, y: 0.79 };
    const cbPos = { x: 0.50, y: 0.81 };
    const rcbPos = { x: 0.85, y: 0.77 };
    const lmPos = { x: 0.14, y: 0.56 };
    const cmPos = { x: 0.40, y: 0.58 };
    const rmStart = { x: 0.87, y: 0.52 };
    const rmReceive = { x: 0.88, y: 0.44 };
    const rmPos = mixCoord(rmStart, rmReceive, loftP);
    const stPos = { x: 0.56, y: 0.33 };

    tokens.push(
      makeGoldToken('gk', '1', gkPos, {
        emeraldHalo: !dangerPhase ? 1.0 : 0.45,
        goldHalo: !dangerPhase ? 0.65 : 0,
      }),
      makeGoldToken('lcb', '4', lcbPos),
      makeGoldToken('rcb', '5', rcbPos),
      makeGoldToken('lm', '11', lmPos),
      makeGoldToken('cm', '6', cmPos),
      makeGoldToken('rm', '7', rmPos, {
        emeraldHalo: openSpaceP * 1.0,
        trail: buildSprintTrail(rmStart, rmReceive, loftP),
      }),
      makeGoldToken('st', '9', stPos)
    );
    if (is8v8) {
      tokens.push(makeGoldToken('cb', '3', cbPos));
    }

    // Opponents overload the left & central lanes leaving opposite right wing wide open!
    tokens.push(
      makeOppToken('ogk', '1', { x: 0.50, y: 0.09 }, { dangerLevel: 0.65 }),
      makeOppToken('olb', '3', { x: 0.28, y: 0.30 }, { dangerLevel: 0.8 }),
      makeOppToken('orb', '2', { x: 0.60, y: 0.30 }, { dangerLevel: 0.8 }),
      makeOppToken('ost', '9', { x: 0.36, y: 0.70 }, { dangerLevel: 1, dangerRing: dangerPhase ? 0.9 : 0.2 }),
      makeOppToken('olm', '11', { x: 0.19, y: 0.65 }, { dangerLevel: 1, dangerRing: dangerPhase ? 0.9 : 0.2 }),
      makeOppToken('ocm', '8', { x: 0.38, y: 0.56 }, { dangerLevel: 1, dangerRing: dangerPhase ? 0.85 : 0.2 }),
      makeOppToken('orm', '7', { x: 0.54, y: 0.54 }, { dangerLevel: 0.95 })
    );
    if (is8v8) {
      tokens.push(makeOppToken('ocb', '5', { x: 0.42, y: 0.40 }, { dangerLevel: 0.85 }));
    }

    // Closed red passing zones on the left/center when opponent locks everything down
    const redZoneOp = dangerPhase ? 0.62 : Math.max(0, 0.62 * (1 - subProgress(p, 0.52, 0.68)));
    if (redZoneOp > 0.02) {
      zoneBoxes.push({
        xMin: 0.08,
        xMax: 0.48,
        yMin: 0.50,
        yMax: 0.74,
        tone: 'red',
        label: 'مقفل ❌',
        pulse: 0.5 + 0.5 * Math.sin(clampedTime * 11),
        opacity: redZoneOp,
      });
    }

    // Glowing Red X (#FF3B30) forbidding the lateral pass across our own goal
    if (p >= 0.22 && p <= 0.56) {
      const xOp =
        p < 0.48
          ? easeOutExpo(subProgress(p, 0.22, 0.32))
          : 1 - subProgress(p, 0.48, 0.56);
      lines.push({
        from: lcbPos,
        to: rcbPos,
        color: 'red',
        dashed: true,
        width: 4.5,
        opacity: xOp * 0.88,
        progress: easeOutExpo(subProgress(p, 0.22, 0.36)),
      });
      forbiddenPassX = {
        x: 0.50,
        y: 0.78,
        size: 46,
        opacity: xOp * (0.82 + 0.18 * Math.sin(clampedTime * 22)),
      };
    }

    // Safety Valve emerald shield arc around GK once the solution reveals
    if (!dangerPhase) {
      shieldArc = {
        x: gkPos.x,
        y: gkPos.y,
        facingRad: -Math.PI / 2,
        radius: 0.085,
        opacity: openSpaceP * 0.95,
        color: 'emerald',
      };

      // Open green opposite flank zone (#34C759)
      zoneBoxes.push({
        xMin: 0.74,
        xMax: 0.96,
        yMin: 0.34,
        yMax: 0.58,
        tone: 'emerald',
        label: 'مساحة مفتوحة ✅',
        pulse: 0.5 + 0.5 * Math.sin(clampedTime * 7),
        opacity: openSpaceP * 0.82,
      });

      // Curved green tactical pass arc preview on turf
      arrows.push({
        points: [gkPos, { x: 0.76, y: 0.72 }, rmReceive],
        color: 'emerald',
        progress: easeOutExpo(subProgress(p, 0.54, 0.86)),
        opacity: 0.9,
        dashed: true,
      });
    }

    // Ball: calm drop-back LCB -> GK (0.05..0.26) -> GK holds calmly -> TRUE 3D LOFTED CURVED LONG BALL (isLofted: true, z-arc + grounded shadow!)
    const loftCtrl = { x: 0.76, y: 0.72 };
    const evalLoft3D = (u: number): Coord3D => {
      const xy = quadBezierCoord(gkPos, loftCtrl, rmReceive, u);
      const z = Math.sin(u * Math.PI) * 0.24; // High realistic 3D parabolic arc
      return { x: xy.x, y: xy.y, z };
    };

    if (p < 0.05) {
      ball = { x: lcbPos.x + 0.02, y: lcbPos.y - 0.01, z: 0, scale: 1, opacity: 1, isShot: false, trail: [] };
    } else if (p < 0.26) {
      const bPos = mixCoord(lcbPos, gkPos, backPassP);
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trailColor: 'emerald',
        trail: buildBallTrail3D((u) => ({ ...mixCoord(lcbPos, gkPos, u), z: 0 }), backPassP, 6),
      };
    } else if (p < 0.54) {
      ball = { x: gkPos.x, y: gkPos.y - 0.03, z: 0, scale: 1, opacity: 1, isShot: false, trail: [] };
    } else if (p < 0.90) {
      const airPt = evalLoft3D(loftP);
      ball = {
        x: airPt.x,
        y: airPt.y,
        z: airPt.z,
        scale: 1.0 + airPt.z * 0.45,
        opacity: 1,
        isShot: false,
        trailColor: 'emerald',
        trail: buildBallTrail3D(evalLoft3D, loftP, 11, 0.03),
      };
    } else {
      ball = {
        x: rmReceive.x - 0.02,
        y: rmReceive.y - 0.01,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    }

    if (dangerPhase) {
      headlineText = '⛔ ممنوع العرضي قدام مرماك';
      headlineTone = 'red';
      headlineAnim = 'pop';
      headlineAnimP = subProgress(p, 0, 0.16);
      headlineShake = xPulse > 0.05 && xPulse < 0.45 ? 0.35 : 0;
    } else {
      headlineText = '✅ الحارس = صمام الأمان';
      headlineTone = 'emerald';
      headlineAnim = 'pop';
      headlineAnimP = subProgress(p, 0.52, 0.66);
      flashColor = 'green';
      flashOpacity = 0.12 * (1 - subProgress(p, 0.52, 0.66));
    }
  }

  // =========================================================================
  // SCENE 5 (0:25.5–0:29.5): LOOP HOLD — 3-3-1 + 3 ANIMATED ARROWS + GOLD FRAME
  // =========================================================================
  else {
    camera = {
      pitchDeg: lerp(66, 61, p),
      yawDeg: Math.sin(p * Math.PI * 2) * 2.5,
      zoom: lerp(0.95, 1.01, easeInOutCubic(p)),
      panX: 0.5,
      panY: 0.54,
    };

    const gkPos = is8v8 ? { x: 0.50, y: 0.91 } : { x: 0.50, y: 0.82 };
    const lcbPos = { x: 0.16, y: 0.80 };
    const cbPos = { x: 0.50, y: 0.81 };
    const rcbPos = { x: 0.84, y: 0.80 };
    const lmPos = { x: 0.11, y: 0.55 };
    const cmPos = { x: 0.50, y: 0.56 };
    const rmPos = { x: 0.89, y: 0.55 };
    const stPos = { x: 0.50, y: 0.30 };
    const backMid = is8v8 ? cbPos : gkPos;

    const pulseGold = 0.6 + 0.4 * Math.sin(clampedTime * 6);
    tokens.push(
      makeGoldToken('gk', '1', gkPos, { goldHalo: 0.85, emeraldHalo: !is8v8 ? 0.8 : 0.4 }),
      makeGoldToken('lcb', '4', lcbPos, { emeraldHalo: 0.65 }),
      makeGoldToken('rcb', '5', rcbPos, { emeraldHalo: 0.65 }),
      makeGoldToken('lm', '11', lmPos, { emeraldHalo: 0.75 }),
      makeGoldToken('cm', '6', cmPos, { goldHalo: pulseGold * 0.75 }),
      makeGoldToken('rm', '7', rmPos, { emeraldHalo: 0.75 }),
      makeGoldToken('st', '9', stPos, { goldHalo: pulseGold * 0.8 })
    );
    if (is8v8) {
      tokens.push(makeGoldToken('cb', '3', cbPos, { emeraldHalo: 0.7 }));
    }

    // Subtle shadowed opponents in background so 3-3-1 clarity dominates
    tokens.push(
      makeOppToken('ogk', '1', { x: 0.50, y: 0.09 }, { dangerLevel: 0.55, opacity: 0.65 }),
      makeOppToken('olb', '3', { x: 0.30, y: 0.25 }, { dangerLevel: 0.6, opacity: 0.65 }),
      makeOppToken('orb', '2', { x: 0.70, y: 0.25 }, { dangerLevel: 0.6, opacity: 0.65 }),
      makeOppToken('ocm', '8', { x: 0.50, y: 0.45 }, { dangerLevel: 0.65, opacity: 0.65 }),
      makeOppToken('olm', '11', { x: 0.28, y: 0.63 }, { dangerLevel: 0.7, opacity: 0.65 }),
      makeOppToken('orm', '7', { x: 0.72, y: 0.63 }, { dangerLevel: 0.7, opacity: 0.65 }),
      makeOppToken('ost', '9', { x: 0.50, y: 0.67 }, { dangerLevel: 0.7, opacity: 0.65 })
    );
    if (is8v8) {
      tokens.push(makeOppToken('ocb', '5', { x: 0.50, y: 0.22 }, { dangerLevel: 0.6, opacity: 0.65 }));
    }

    // Back 3 glowing emerald foundation line
    lines.push(
      { from: lcbPos, to: backMid, color: 'emerald', dashed: true, width: 4.0, opacity: 0.85, progress: 1 },
      { from: backMid, to: rcbPos, color: 'emerald', dashed: true, width: 4.0, opacity: 0.85, progress: 1 }
    );

    // 3 Sequential Animated Tactical Arrows filling the full 4 seconds dynamically:
    // Arrow 1: Stretch / Spread (0.04 -> 0.38)
    const arrow1P = easeOutExpo(subProgress(p, 0.04, 0.38));
    // Arrow 2: Midfield Triangle Wall-Pass (0.28 -> 0.66)
    const arrow2P = easeOutExpo(subProgress(p, 0.28, 0.66));
    // Arrow 3: Safety-Valve Switch to Opposite Flank (0.52 -> 0.92)
    const arrow3P = easeOutExpo(subProgress(p, 0.52, 0.92));

    arrows.push(
      // 1. Spread wide
      { points: [backMid, lcbPos], color: 'emerald', progress: arrow1P, opacity: 0.92, dashed: false },
      { points: [backMid, rcbPos], color: 'emerald', progress: arrow1P, opacity: 0.92, dashed: false },
      // 2. Triangle combination up to ST & opposite wing
      { points: [rmPos, stPos], color: 'emerald', progress: arrow2P, opacity: 0.92, dashed: false },
      { points: [stPos, lmPos], color: 'emerald', progress: arrow2P, opacity: 0.92, dashed: false },
      // 3. GK Safety-valve curved long switch
      { points: [gkPos, { x: 0.75, y: 0.72 }, rmPos], color: 'gold', progress: arrow3P, opacity: 0.95, dashed: true }
    );

    if (arrow2P > 0.2) {
      polygons.push({
        points: [rmPos, cmPos, stPos],
        fill: 'rgba(52, 199, 89, 0.15)',
        stroke: '#34C759',
        opacity: arrow2P * 0.75,
      });
    }

    // Ball glides along the active switch arrow for continuous living energy
    const ballU = easeInOutCubic(subProgress(p, 0.52, 0.94));
    const ballXy =
      p < 0.52
        ? { x: gkPos.x + 0.02, y: gkPos.y - 0.02 }
        : quadBezierCoord(gkPos, { x: 0.75, y: 0.72 }, rmPos, ballU);
    const ballZ = p >= 0.52 ? Math.sin(ballU * Math.PI) * 0.16 : 0;
    ball = {
      x: ballXy.x,
      y: ballXy.y,
      z: ballZ,
      scale: 1 + ballZ * 0.35,
      opacity: 1,
      isShot: false,
      trailColor: 'gold',
      trail:
        p >= 0.52
          ? buildBallTrail3D(
              (u) => ({
                ...quadBezierCoord(gkPos, { x: 0.75, y: 0.72 }, rmPos, u),
                z: Math.sin(u * Math.PI) * 0.16,
              }),
              ballU,
              7
            )
          : [],
    };

    goldFrameOpacity = 0.68 + 0.14 * Math.sin(clampedTime * 5);
    headlineText = '💾 احفظ | 📤 شارك';
    headlineTone = 'gold';
    headlineAnim = 'pop';
    headlineAnimP = subProgress(p, 0, 0.18);
    subBanner = {
      text: 'توسيع 3-3-1 · مثلثات · صمام الأمان',
      tone: 'gold',
      opacity: easeOutExpo(subProgress(p, 0.18, 0.38)),
    };
  }

  return {
    timeSec: clampedTime,
    totalDurationSec,
    progress01,
    sceneIndex,
    localProgress: p,
    topCallout,
    topCalloutTone,
    topCalloutPopScale: 1,
    subtitleText,
    activeCaptionChunk,
    showGrass231Watermark: 0,
    camera,
    cameraZoom: camera.zoom,
    cameraFocus: { x: camera.panX, y: camera.panY },
    freezeFrameStrength,
    rewindEffectStrength: 0,
    goalFlashOpacity: 0,
    netRippleStrength: 0,
    netRippleBottomStrength,
    energyWallStrength: 0,
    energyWallPoints: [],
    spotlightConeStrength: 0,
    passPreviews: [],
    turfBadges,
    tokens,
    ball,
    lines,
    polygons,
    corridor: null,
    arrows,
    presetPitchType: is8v8 ? '8v8' : '7v7',
    realisticSoccerBall: true,
    cinematicBroadcastPolish: true,
    reelsSafeBottom: true,
    zoneBoxes,
    shieldArc,
    viralOverlay: {
      flashColor,
      flashOpacity,
      forbiddenPassX,
      subBanner,
      goldFrameOpacity,
      kineticHeadline: headlineText
        ? {
            text: headlineText,
            tone: headlineTone,
            animation: headlineAnim,
            animProgress: headlineAnimP,
            microShake: headlineShake,
            yRatio: 0.145,
          }
        : undefined,
    },
  };
}

/**
 * High-contrast Cover Art Frame for «كسر الضغط العالي 3-3-1 (البناء من الخلف — 30 ثانية)».
 */
export function evaluateBuildOut331CoverFrame(
  pitchFormat: BuildOut331PitchFormat = '8v8'
): MaydanFrameState {
  const base = evaluateMaydanBuildOut331Frame(15.2, BUILD_OUT_331_BEAT_ENDS, undefined, {
    pitchFormat,
  });
  return {
    ...base,
    activeCaptionChunk: null,
    subtitleText: '',
    viralOverlay: {
      ...base.viralOverlay,
      kineticHeadline: {
        text: 'كسر الضغط العالي 3-3-1 ⚡',
        tone: 'gold',
        animation: 'pop',
        animProgress: 1,
        yRatio: 0.145,
      },
      subBanner: {
        text: '8 ضد 8 ✅ | 7 ضد 7 ✅',
        tone: 'emerald',
        opacity: 1,
      },
    },
  };
}
