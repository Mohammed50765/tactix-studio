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
  BroadcastHudState,
  Coord,
  Coord3D,
  CurvedArrowVisual,
  DashedLineVisual,
  DualCutoutOverlayState,
  MaydanFrameState,
  PolygonOverlay,
  TokenVisual,
  TurfBadgeVisual,
  TurfZoneBoxVisual,
  VisionConeVisual,
  clamp01,
  easeInOutCubic,
  easeOutExpo,
  lerp,
} from './choreography';

export const PEDRI_BELLINGHAM_BEAT_ENDS: BeatEndsTuple = [
  3.5,  // Scene 1 (0.00–3.50s): Hook — Pedri VS Bellingham
  9.0,  // Scene 2 (3.50–9.00s): Control Zone vs Box Finish Zone
  16.5, // Scene 3 (9.00–16.50s): Pedri — Half-Turn Press Escape & Line Break
  24.0, // Scene 4 (16.50–24.00s): Bellingham — Ghosting Shadow -> Killer Box Timing Goal
  31.0, // Scene 5 (24.00–31.00s): Pedri Brain + Bellingham Finish Combo
  36.5, // Scene 6 (31.00–36.50s): Coach Debate Loop & Dual VS Return
];

const DEFAULT_CAPTIONS_AR: string[] = [
  'نفس الملعب… أدوار مختلفة تماماً',
  'بيدري للتحكم • بيلينغهام للحسم',
  'نص دورة ← كسر الخط',
  'توقيت قاتل بالصندوق ← هدف',
  'بيدري يبني ← بيلينغهام ينهي',
  'اختيارك بالتعليقات: بيدري ولا بيلينغهام؟',
];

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

function angleBetween(from: Coord, to: Coord): number {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

function clampPitch(pt: Coord): Coord {
  return {
    x: Math.max(0.06, Math.min(0.94, pt.x)),
    y: Math.max(0.06, Math.min(0.94, pt.y)),
  };
}

function enforceTokenSeparation(tokens: TokenVisual[], minDist = 0.066): void {
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < tokens.length; i++) {
      for (let j = i + 1; j < tokens.length; j++) {
        const a = tokens[i]!;
        const b = tokens[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.0001 && dist < minDist) {
          const push = (minDist - dist) * 0.5;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x = Math.max(0.06, Math.min(0.94, a.x - nx * push));
          a.y = Math.max(0.06, Math.min(0.94, a.y - ny * push));
          b.x = Math.max(0.06, Math.min(0.94, b.x + nx * push));
          b.y = Math.max(0.06, Math.min(0.94, b.y + ny * push));
        }
      }
    }
  }
}

function buildBallTrail3D(
  evalPt: (u: number) => Coord3D,
  leg: number,
  steps = 8,
  stepDelta = 0.03
): Coord3D[] {
  if (leg <= 0.02 || leg >= 0.995) return [];
  const trail: Coord3D[] = [];
  for (let i = 1; i <= steps; i++) {
    trail.push(evalPt(Math.max(0, leg - i * stepDelta)));
  }
  return trail;
}

function buildSprintTrail(from: Coord, to: Coord, moveP: number, easeFn = easeOutExpo): Coord[] {
  if (moveP <= 0.04 || moveP >= 0.96) return [];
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
  const clamped = clampPitch(pos);
  return {
    id,
    team: 'gold',
    label,
    x: clamped.x,
    y: clamped.y,
    dangerLevel: 0,
    goldHalo: opts.goldHalo ?? 0.28,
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
  const clamped = clampPitch(pos);
  const danger = opts.dangerLevel ?? 0;
  return {
    id,
    team: 'opponent',
    label,
    x: clamped.x,
    y: clamped.y,
    dangerLevel: danger,
    goldHalo: 0,
    dangerRing: opts.dangerRing ?? 0,
    metallicSlate: danger < 0.5,
    facingRad: opts.facingRad ?? Math.PI / 2,
    trail: opts.trail ?? [],
    opacity: opts.opacity ?? 1,
    geometricShape: 'cylinder',
    ...opts,
  };
}

function resolveCaption(
  lines: string[] | undefined,
  sceneIndex: number,
  sceneStart: number,
  sceneEnd: number,
  timeSec: number,
  p: number
): { subtitleText: string; activeCaptionChunk: KineticCaptionChunk | null } {
  const subtitleText =
    lines?.[sceneIndex]?.trim() || DEFAULT_CAPTIONS_AR[sceneIndex] || '';
  const activeCaptionChunk = subtitleText
    ? resolveActiveCaptionChunk(subtitleText, sceneStart, sceneEnd, timeSec, Math.min(5, sceneIndex), p)
    : null;
  return { subtitleText, activeCaptionChunk };
}

/**
 * Evaluates a single frame of «بيدري VS بيلينغهام — شو الفرق الحقيقي؟»
 * - Full-bleed 3D stadium + dynamic broadcast camera (punch-ins, ball tracking, goal shake, pull-back)
 * - Featured #8 (Pedri) & #5 (Bellingham) + teammates (1, 4, 6, 9, 11) -> 7 gold tokens (keeps #8 & #5 exact)
 * - Glassmorphism Broadcast HUD + optional Staggered Dual VS cutout PNG overlays
 */
export function evaluateMaydanPedriBellinghamFrame(
  timeSec: number,
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = PEDRI_BELLINGHAM_BEAT_ENDS,
  subtitleLines?: string[]
): MaydanFrameState {
  const totalDurationSec = getTotalDuration(beatEndsOrSchedule);
  const t = Math.max(0, Math.min(totalDurationSec, timeSec));
  const win = resolveSceneWindow(t, beatEndsOrSchedule);
  const sceneIdx = Math.min(5, win.sceneIndex) as 0 | 1 | 2 | 3 | 4 | 5;
  const p = win.localProgress;
  const sceneDur = Math.max(0.4, win.endSec - win.startSec);
  const localT = t - win.startSec;

  const { subtitleText, activeCaptionChunk } = resolveCaption(
    subtitleLines,
    sceneIdx,
    win.startSec,
    win.endSec,
    t,
    p
  );

  // Camera & VFX defaults
  let camera: Camera3D = {
    panX: 0.5,
    panY: 0.5,
    zoom: 1.04,
    pitchDeg: 52,
    yawDeg: 0,
  };
  let goalFlashOpacity = 0;
  let netRippleStrength = 0;
  const lines: DashedLineVisual[] = [];
  const polygons: PolygonOverlay[] = [];
  const arrows: CurvedArrowVisual[] = [];
  const turfBadges: TurfBadgeVisual[] = [];
  const zoneBoxes: TurfZoneBoxVisual[] = [];
  const visionCones: VisionConeVisual[] = [];
  let debatePillText: string | null = null;
  let dualCutoutOverlay: DualCutoutOverlayState | null = null;

  const sceneTag = `السيناريو ${sceneIdx + 1}/6`;
  let broadcastHud: BroadcastHudState = {
    sceneTag,
    headline: 'بيدري VS بيلينغهام',
    badgeType: 'vs',
    slideProgress: clamp01(localT / 0.42),
    topLeftBrand: 'MAYDAN',
  };

  let topCallout = 'بيدري VS بيلينغهام';
  let topCalloutTone: 'gold' | 'red' | 'emerald' | 'white' = 'gold';
  const topCalloutPopScale = p < 0.14 ? lerp(0.88, 1.0, easeOutExpo(p / 0.14)) : 1.0;

  let ball: BallVisual = {
    x: 0.5,
    y: 0.54,
    z: 0,
    scale: 1,
    opacity: 1,
    isShot: false,
    trail: [],
    trailColor: 'gold',
  };

  let tokens: TokenVisual[] = [];

  if (sceneIdx === 0) {
    // =========================================================================
    // SCENE 1 (0.00s - 3.50s): Hook — Pedri VS Bellingham (Staggered Dual VS + Spotlight)
    // =========================================================================
    topCallout = 'بيدري VS بيلينغهام';
    topCalloutTone = 'gold';
    broadcastHud = {
      sceneTag,
      headline: 'بيدري VS بيلينغهام',
      badgeType: 'vs',
      slideProgress: clamp01(localT / 0.38),
      topLeftBrand: 'MAYDAN',
    };

    const rScale = Math.min(1, sceneDur / 3.5);
    dualCutoutOverlay = {
      active: localT < 3.25 * rScale,
      rightProgress: clamp01(localT / (0.42 * rScale)),
      leftProgress: clamp01((localT - 0.95 * rScale) / (0.42 * rScale)),
      vsSnapProgress: clamp01((localT - 1.85 * rScale) / (0.32 * rScale)),
      exitProgress: clamp01((localT - 2.65 * rScale) / (0.55 * rScale)),
      simultaneous: false,
      rightLabel: 'بيدري',
      leftLabel: 'بيلينغهام',
    };

    // Subtle broadcast punch-in (~1.12x) -> smooth pull-back ready for Scene 2
    const zoomArc = p < 0.65 ? lerp(1.06, 1.13, easeInOutCubic(p / 0.65)) : lerp(1.13, 1.05, (p - 0.65) / 0.35);
    camera = {
      panX: 0.5,
      panY: 0.5,
      zoom: zoomArc,
      pitchDeg: 50,
      yawDeg: Math.sin(p * Math.PI) * 2.5,
    };

    // Spotlight #8 (right-center) & #5 (left-center) side-by-side in midfield duel frame
    const pedriPos = mixCoord({ x: 0.64, y: 0.55 }, { x: 0.60, y: 0.56 }, easeOutExpo(p));
    const bellPos = mixCoord({ x: 0.36, y: 0.55 }, { x: 0.40, y: 0.43 }, easeOutExpo(subProgress(p, 0.4, 1.0)));

    tokens = [
      makeGoldToken('gk', '1', { x: 0.50, y: 0.90 }),
      makeGoldToken('rb', '4', { x: 0.78, y: 0.75 }),
      makeGoldToken('dm', '6', { x: 0.44, y: 0.72 }),
      makeGoldToken('pedri', '8', pedriPos, {
        goldHalo: 0.95,
        facingRad: angleBetween(pedriPos, { x: 0.5, y: 0.3 }),
        showDirectionPointer: true,
        directionPointerColor: 'gold',
      }),
      makeGoldToken('bell', '5', bellPos, {
        goldHalo: 0.95,
        emeraldHalo: 0.45,
        facingRad: -Math.PI / 2,
        showDirectionPointer: true,
        directionPointerColor: 'gold',
      }),
      makeGoldToken('lw', '11', { x: 0.16, y: 0.34 }),
      makeGoldToken('st', '9', { x: 0.52, y: 0.22 }),

      makeOppToken('o1', '1', { x: 0.50, y: 0.10 }),
      makeOppToken('o2', '4', { x: 0.63, y: 0.26 }),
      makeOppToken('o3', '5', { x: 0.37, y: 0.26 }),
      makeOppToken('o4', '6', { x: 0.50, y: 0.41 }),
      makeOppToken('o5', '8', { x: 0.66, y: 0.42 }),
      makeOppToken('o6', '7', { x: 0.22, y: 0.44 }),
      makeOppToken('o7', '9', { x: 0.54, y: 0.66 }),
    ];

    // Progressive connecting comparison beam between #8 & #5
    const beamP = easeOutExpo(subProgress(p, 0.2, 0.75));
    lines.push({
      from: pedriPos,
      to: bellPos,
      color: 'gold',
      dashed: true,
      width: 3.4,
      opacity: 0.85,
      progress: beamP,
    });

    ball = {
      x: lerp(0.50, pedriPos.x - 0.03, easeInOutCubic(p)),
      y: lerp(0.54, pedriPos.y - 0.02, easeInOutCubic(p)),
      z: 0,
      scale: 1,
      opacity: 1,
      isShot: false,
      trail: [],
      trailColor: 'gold',
    };
  } else if (sceneIdx === 1) {
    // =========================================================================
    // SCENE 2 (3.50s - 9.00s): Control Zone (#8) vs Box Finish Zone (#5)
    // =========================================================================
    topCallout = 'التحكم vs الحسم';
    topCalloutTone = 'gold';
    broadcastHud = {
      sceneTag,
      headline: 'التحكم vs الحسم',
      badgeType: 'vs',
      slideProgress: clamp01(localT / 0.38),
      topLeftBrand: 'MAYDAN',
    };

    // Camera glides smoothly from Pedri's middle-third build-up zone up toward Bellingham's box-edge zone
    const panPhase = easeInOutCubic(subProgress(p, 0.35, 0.85));
    camera = {
      panX: lerp(0.54, 0.48, panPhase),
      panY: lerp(0.58, 0.38, panPhase),
      zoom: lerp(1.04, 1.09, Math.sin(p * Math.PI)),
      pitchDeg: 52,
      yawDeg: lerp(-3, 2, panPhase),
    };

    const zPedriProg = easeOutExpo(subProgress(p, 0.08, 0.42));
    const zBellProg = easeOutExpo(subProgress(p, 0.40, 0.76));

    // Middle-third Control Zone (emerald/gold) + Final-third Decisive Zone (red/gold)
    zoneBoxes.push({
      xMin: 0.22,
      xMax: 0.78,
      yMin: 0.46,
      yMax: 0.68,
      tone: 'emerald',
      label: 'منطقة التحكم',
      pulse: 0.5 + 0.5 * Math.sin(t * 5),
      opacity: 0.78,
      progress: zPedriProg,
    });
    zoneBoxes.push({
      xMin: 0.26,
      xMax: 0.74,
      yMin: 0.14,
      yMax: 0.36,
      tone: 'red',
      label: 'منطقة الحسم',
      pulse: 0.5 + 0.5 * Math.sin(t * 6 + 1.1),
      opacity: 0.82,
      progress: zBellProg,
    });

    const pedriP = mixCoord({ x: 0.62, y: 0.59 }, { x: 0.54, y: 0.56 }, easeInOutCubic(subProgress(p, 0.05, 0.45)));
    const bellP = mixCoord({ x: 0.42, y: 0.41 }, { x: 0.48, y: 0.25 }, easeOutExpo(subProgress(p, 0.45, 0.90)));

    tokens = [
      makeGoldToken('gk', '1', { x: 0.50, y: 0.91 }),
      makeGoldToken('rb', '4', { x: 0.77, y: 0.74 }),
      makeGoldToken('dm', '6', { x: 0.36, y: 0.72 }),
      makeGoldToken('pedri', '8', pedriP, {
        goldHalo: 0.9,
        emeraldHalo: 0.75,
        facingRad: -Math.PI / 2 - 0.25,
        showDirectionPointer: true,
        directionPointerColor: 'gold',
      }),
      makeGoldToken('bell', '5', bellP, {
        goldHalo: 0.95,
        facingRad: -Math.PI / 2,
        trail: buildSprintTrail({ x: 0.42, y: 0.41 }, { x: 0.48, y: 0.25 }, subProgress(p, 0.45, 0.90)),
        showDirectionPointer: true,
        directionPointerColor: 'gold',
      }),
      makeGoldToken('lw', '11', { x: 0.14, y: 0.30 }),
      makeGoldToken('st', '9', { x: 0.64, y: 0.21 }),

      makeOppToken('o1', '1', { x: 0.50, y: 0.09 }),
      makeOppToken('o2', '4', { x: 0.62, y: 0.27 }),
      makeOppToken('o3', '5', { x: 0.34, y: 0.28 }),
      makeOppToken('o4', '6', { x: 0.51, y: 0.41 }),
      makeOppToken('o5', '8', { x: 0.70, y: 0.43 }),
      makeOppToken('o6', '7', { x: 0.26, y: 0.46 }),
      makeOppToken('o7', '9', { x: 0.52, y: 0.68 }),
    ];

    // Curved tempo arrow from #8 forward + attack surge arrow from #5
    if (p > 0.18) {
      arrows.push({
        points: [pedriP, { x: 0.45, y: 0.50 }, { x: 0.34, y: 0.41 }],
        color: 'emerald',
        progress: easeOutExpo(subProgress(p, 0.18, 0.55)),
        opacity: 0.9,
        dashed: true,
      });
    }
    if (p > 0.45) {
      arrows.push({
        points: [{ x: 0.42, y: 0.41 }, { x: 0.46, y: 0.32 }, bellP],
        color: 'gold',
        progress: easeOutExpo(subProgress(p, 0.45, 0.88)),
        opacity: 0.95,
        dashed: false,
      });
    }

    // Ball starts with #8 orchestrating, then clips to #11 wide toward #5's decisive zone
    const passLeg = subProgress(p, 0.42, 0.72);
    const evalBall = (u: number): Coord3D => {
      if (u <= 0) return { x: pedriP.x - 0.02, y: pedriP.y - 0.02, z: 0 };
      const pt = quadBezierCoord(pedriP, { x: 0.30, y: 0.46 }, { x: 0.16, y: 0.31 }, u);
      return { x: pt.x, y: pt.y, z: Math.sin(u * Math.PI) * 0.05 };
    };
    const bPos = passLeg > 0 ? evalBall(easeInOutCubic(passLeg)) : { x: pedriP.x - 0.02, y: pedriP.y - 0.02, z: 0 };
    ball = {
      x: bPos.x,
      y: bPos.y,
      z: bPos.z,
      scale: 1,
      opacity: 1,
      isShot: false,
      trail: buildBallTrail3D(evalBall, passLeg),
      trailColor: 'gold',
    };
  } else if (sceneIdx === 2) {
    // =========================================================================
    // SCENE 3 (9.00s - 16.50s): Pedri (#8) — Press Trap -> 45° Half-Turn -> Line-Breaking Pass
    // =========================================================================
    const trapSolved = p >= 0.36;
    topCallout = 'قوة بيدري: فتح اللعب تحت الضغط';
    topCalloutTone = trapSolved ? 'emerald' : 'red';
    broadcastHud = {
      sceneTag,
      headline: 'قوة بيدري: فتح اللعب تحت الضغط',
      badgeType: trapSolved ? 'check' : 'x',
      slideProgress: clamp01(localT / 0.38),
      topLeftBrand: 'MAYDAN',
    };

    // Camera zooms cleanly (~1.14x) onto Pedri surrounded by 3 pressing opponents
    const zoomIn = easeInOutCubic(subProgress(p, 0.04, 0.32));
    const zoomOut = easeInOutCubic(subProgress(p, 0.64, 0.95));
    camera = {
      panX: lerp(0.50, 0.54, zoomIn - 0.5 * zoomOut),
      panY: lerp(0.52, 0.55, zoomIn - 0.6 * zoomOut),
      zoom: lerp(1.06, 1.15, zoomIn) - 0.08 * zoomOut,
      pitchDeg: lerp(52, 49, zoomIn),
      yawDeg: lerp(0, 4, subProgress(p, 0.35, 0.65)),
    };

    const pedriStart: Coord = { x: 0.56, y: 0.59 };
    const halfTurnP = easeInOutCubic(subProgress(p, 0.34, 0.58));
    const pedriNow = mixCoord(pedriStart, { x: 0.52, y: 0.57 }, halfTurnP);

    // Pedri rotates shoulders cleanly from backward facing (+PI/2) to forward diagonal (-1.15 rad)
    const pedriFacing = lerp(Math.PI * 0.72, -1.22, halfTurnP);

    // 3 opponents squeeze in a tight pressing triangle around #8, get sucked inward on half-turn!
    const squeeze = easeOutExpo(subProgress(p, 0.05, 0.45));
    const o4 = mixCoord({ x: 0.47, y: 0.43 }, { x: 0.41, y: 0.48 }, squeeze);
    const o5 = mixCoord({ x: 0.68, y: 0.48 }, { x: 0.66, y: 0.52 }, squeeze);
    const o7 = mixCoord({ x: 0.58, y: 0.72 }, { x: 0.59, y: 0.67 }, squeeze);

    // Progressive red pressing triangle polygon
    const triFade = p < 0.65 ? 1 : 1 - (p - 0.65) / 0.35;
    polygons.push({
      points: [o4, o5, o7],
      fill: 'rgba(239, 68, 68, 0.20)',
      stroke: '#EF4444',
      opacity: clamp01(0.85 * triFade),
      progress: easeOutExpo(subProgress(p, 0.05, 0.35)),
    });

    // Wide receiver #11 darts inside off-ball channel as Pedri breaks line
    const lwStart: Coord = { x: 0.18, y: 0.35 };
    const lwEnd: Coord = { x: 0.32, y: 0.24 };
    const lwMove = subProgress(p, 0.45, 0.92);
    const lwPos = mixCoord(lwStart, lwEnd, easeOutExpo(lwMove));

    const bellPos = mixCoord({ x: 0.46, y: 0.39 }, { x: 0.58, y: 0.29 }, easeOutExpo(subProgress(p, 0.50, 0.95)));

    tokens = [
      makeGoldToken('gk', '1', { x: 0.50, y: 0.91 }),
      makeGoldToken('rb', '4', { x: 0.78, y: 0.76 }),
      makeGoldToken('dm', '6', { x: 0.34, y: 0.73 }),
      makeGoldToken('pedri', '8', pedriNow, {
        goldHalo: 1.0,
        emeraldHalo: trapSolved ? 0.85 : 0,
        dangerRing: !trapSolved ? 0.78 : 0,
        facingRad: pedriFacing,
        showDirectionPointer: true,
        directionPointerColor: trapSolved ? 'gold' : 'red',
      }),
      makeGoldToken('bell', '5', bellPos, { goldHalo: 0.45, facingRad: -Math.PI / 2 }),
      makeGoldToken('lw', '11', lwPos, {
        goldHalo: 0.75,
        facingRad: -Math.PI / 2,
        trail: buildSprintTrail(lwStart, lwEnd, lwMove),
      }),
      makeGoldToken('st', '9', { x: 0.66, y: 0.21 }),

      makeOppToken('o1', '1', { x: 0.50, y: 0.09 }),
      makeOppToken('o2', '4', { x: 0.62, y: 0.24 }),
      makeOppToken('o3', '5', { x: 0.35, y: 0.28 }),
      makeOppToken('o4', '6', o4, { dangerLevel: 1, dangerRing: !trapSolved ? 0.85 : 0.25 }),
      makeOppToken('o5', '8', o5, { dangerLevel: 1, dangerRing: !trapSolved ? 0.85 : 0.25 }),
      makeOppToken('o6', '7', { x: 0.21, y: 0.44 }),
      makeOppToken('o7', '9', o7, { dangerLevel: 1, dangerRing: !trapSolved ? 0.85 : 0.25 }),
    ];

    if (halfTurnP > 0.15) {
      visionCones.push({
        x: pedriNow.x,
        y: pedriNow.y,
        facingRad: pedriFacing,
        spreadRad: 0.82,
        range: 0.24,
        color: 'gold',
        opacity: clamp01(halfTurnP * 0.75),
        strokeBorder: true,
      });
    }

    // Progressive golden through-pass splitting the midfield line
    const passP = subProgress(p, 0.58, 0.90);
    if (p > 0.48) {
      arrows.push({
        points: [pedriNow, { x: 0.40, y: 0.41 }, lwEnd],
        color: 'gold',
        progress: easeOutExpo(subProgress(p, 0.48, 0.85)),
        opacity: 0.95,
        dashed: false,
      });
      zoneBoxes.push({
        xMin: 0.24,
        xMax: 0.43,
        yMin: 0.19,
        yMax: 0.33,
        tone: 'emerald',
        label: 'كسر الخط',
        pulse: 0.6 + 0.4 * Math.sin(t * 7),
        opacity: 0.72,
        progress: easeOutExpo(subProgress(p, 0.52, 0.88)),
      });
    }

    const evalPass = (u: number): Coord3D => {
      if (u <= 0) {
        return { x: pedriNow.x + Math.cos(pedriFacing) * 0.025, y: pedriNow.y + Math.sin(pedriFacing) * 0.025, z: 0 };
      }
      const pt = quadBezierCoord(pedriNow, { x: 0.40, y: 0.41 }, lwEnd, u);
      return { x: pt.x, y: pt.y, z: Math.sin(u * Math.PI) * 0.035 };
    };
    const bPos = passP > 0 ? evalPass(easeInOutCubic(passP)) : evalPass(0);
    ball = {
      x: bPos.x,
      y: bPos.y,
      z: bPos.z,
      scale: 1,
      opacity: 1,
      isShot: false,
      trail: buildBallTrail3D(evalPass, passP),
      trailColor: 'gold',
    };
  } else if (sceneIdx === 3) {
    // =========================================================================
    // SCENE 4 (16.50s - 24.00s): Bellingham (#5) — Quiet 6/10 -> Late Box Surge 10/10 -> Goal!
    // =========================================================================
    const surging = p >= 0.40;
    const scored = p >= 0.72;
    topCallout = 'قوة بيلينغهام: التوقيت جوا الصندوق';
    topCalloutTone = surging ? 'emerald' : 'red';
    broadcastHud = {
      sceneTag,
      headline: 'قوة بيلينغهام: التوقيت جوا الصندوق',
      badgeType: surging ? 'check' : 'x',
      slideProgress: clamp01(localT / 0.38),
      topLeftBrand: 'MAYDAN',
    };

    // Shot camera shake + dynamic punch-in on box arrival
    const shotShakeP = scored ? clamp01(1 - (p - 0.72) / 0.14) : 0;
    const shakeX = shotShakeP > 0 ? Math.sin(t * 78) * 0.008 * shotShakeP : 0;
    const shakeY = shotShakeP > 0 ? Math.cos(t * 64) * 0.006 * shotShakeP : 0;

    camera = {
      panX: lerp(0.45, 0.50, easeInOutCubic(subProgress(p, 0.38, 0.75))) + shakeX,
      panY: lerp(0.32, 0.22, easeInOutCubic(subProgress(p, 0.38, 0.75))) + shakeY,
      zoom: lerp(1.06, 1.14, easeOutExpo(subProgress(p, 0.35, 0.78))),
      pitchDeg: lerp(51, 47, subProgress(p, 0.4, 0.8)),
      yawDeg: lerp(-3, 0, subProgress(p, 0.4, 0.8)),
    };

    // #5 waits calmly at edge of box (quiet 6/10 shadow) -> darts late into penalty pocket -> first-time finish!
    const bellStart: Coord = { x: 0.61, y: 0.35 };
    const bellEnd: Coord = { x: 0.49, y: 0.19 };
    const bellSurge = subProgress(p, 0.48, 0.72);
    const bellPos = mixCoord(bellStart, bellEnd, easeOutExpo(bellSurge));

    const lwCrossStart: Coord = { x: 0.15, y: 0.29 };
    const lwCrossEnd: Coord = { x: 0.14, y: 0.19 };
    const lwMove = subProgress(p, 0.08, 0.46);
    const lwPos = mixCoord(lwCrossStart, lwCrossEnd, easeInOutCubic(lwMove));

    // Rating badge shifts from red "6/10" (quiet) to gold/emerald "10/10" (killer arrival)
    turfBadges.push({
      x: bellPos.x + (surging ? 0.135 : 0.095),
      y: bellPos.y + (surging ? 0.065 : 0.03),
      z: 0.10,
      text: surging ? '10/10 ⚡' : '6/10',
      tone: surging ? 'gold' : 'red',
      pulse: surging ? 0.8 + 0.2 * Math.sin(t * 10) : 0.45,
      opacity: 0.95,
    });

    // Defender back line dragged toward #9 at near post, leaving central pocket wide open
    const o2 = mixCoord({ x: 0.58, y: 0.20 }, { x: 0.65, y: 0.18 }, easeInOutCubic(subProgress(p, 0.20, 0.58)));
    const o3 = mixCoord({ x: 0.35, y: 0.21 }, { x: 0.28, y: 0.19 }, easeInOutCubic(subProgress(p, 0.15, 0.52)));

    tokens = [
      makeGoldToken('gk', '1', { x: 0.50, y: 0.91 }),
      makeGoldToken('rb', '4', { x: 0.77, y: 0.68 }),
      makeGoldToken('dm', '6', { x: 0.42, y: 0.64 }),
      makeGoldToken('pedri', '8', { x: 0.52, y: 0.50 }, { goldHalo: 0.35 }),
      makeGoldToken('bell', '5', bellPos, {
        goldHalo: surging ? 1.0 : 0.25,
        emeraldHalo: surging ? 0.9 : 0,
        dangerRing: !surging ? 0.75 + 0.25 * Math.sin(t * 7) : 0,
        facingRad: -Math.PI / 2,
        trail: buildSprintTrail(bellStart, bellEnd, bellSurge),
        showDirectionPointer: true,
        directionPointerColor: surging ? 'gold' : 'red',
      }),
      makeGoldToken('lw', '11', lwPos, {
        goldHalo: 0.65,
        facingRad: 0.12,
        trail: buildSprintTrail(lwCrossStart, lwCrossEnd, lwMove),
      }),
      makeGoldToken('st', '9', { x: 0.66, y: 0.17 }, { goldHalo: 0.4 }),

      makeOppToken('o1', '1', { x: 0.48, y: 0.08 }),
      makeOppToken('o2', '4', o2),
      makeOppToken('o3', '5', o3),
      makeOppToken('o4', '6', { x: 0.50, y: 0.34 }),
      makeOppToken('o5', '8', { x: 0.72, y: 0.34 }),
      makeOppToken('o6', '7', { x: 0.22, y: 0.33 }),
      makeOppToken('o7', '9', { x: 0.54, y: 0.59 }),
    ];

    if (p > 0.35) {
      zoneBoxes.push({
        xMin: 0.41,
        xMax: 0.57,
        yMin: 0.14,
        yMax: 0.25,
        tone: 'gold',
        label: 'وقت قاتل',
        pulse: 0.6 + 0.4 * Math.sin(t * 9),
        opacity: 0.78,
        progress: easeOutExpo(subProgress(p, 0.35, 0.68)),
      });
      arrows.push({
        points: [bellStart, { x: 0.55, y: 0.27 }, bellEnd],
        color: 'gold',
        progress: easeOutExpo(subProgress(p, 0.42, 0.72)),
        opacity: 0.95,
        dashed: false,
      });
    }

    // Ball leg 1: cross from #11 to arriving #5; Leg 2: crisp shot into top corner!
    const crossLeg = subProgress(p, 0.42, 0.70);
    const shotLeg = subProgress(p, 0.71, 0.88);
    const evalCross = (u: number): Coord3D => {
      const pt = quadBezierCoord(lwPos, { x: 0.31, y: 0.23 }, bellEnd, u);
      return { x: pt.x, y: pt.y, z: Math.sin(u * Math.PI) * 0.08 };
    };
    const evalShot = (u: number): Coord3D => {
      const pt = mixCoord(bellEnd, { x: 0.54, y: 0.035 }, u);
      return { x: pt.x, y: pt.y, z: Math.sin(u * Math.PI) * 0.09 + u * 0.04 };
    };

    if (shotLeg > 0) {
      const sU = easeOutExpo(shotLeg);
      const bPos = evalShot(sU);
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: bPos.z,
        scale: 1.05,
        opacity: 1,
        isShot: true,
        trail: buildBallTrail3D(evalShot, sU, 10, 0.035),
        trailColor: 'gold',
      };
      arrows.push({
        points: [bellEnd, { x: 0.52, y: 0.11 }, { x: 0.54, y: 0.035 }],
        color: 'gold',
        progress: sU,
        opacity: 0.95,
        dashed: false,
      });
      if (p > 0.79) {
        netRippleStrength = Math.sin(clamp01((p - 0.79) / 0.18) * Math.PI) * 0.95;
        goalFlashOpacity = clamp01(1 - (p - 0.79) / 0.12) * 0.38;
      }
    } else if (crossLeg > 0) {
      const cU = easeInOutCubic(crossLeg);
      const bPos = evalCross(cU);
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: bPos.z,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(evalCross, cU),
        trailColor: 'gold',
      };
    } else {
      ball = {
        x: lwPos.x + 0.02,
        y: lwPos.y,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
        trailColor: 'gold',
      };
    }
  } else if (sceneIdx === 4) {
    // =========================================================================
    // SCENE 5 (24.00s - 31.00s): Pedri (#8) Brain + Bellingham (#5) Finish Combo
    // =========================================================================
    topCallout = 'عقل بيدري VS حسم بيلينغهام';
    topCalloutTone = 'gold';
    broadcastHud = {
      sceneTag,
      headline: 'عقل بيدري VS حسم بيلينغهام',
      badgeType: 'vs',
      slideProgress: clamp01(localT / 0.38),
      topLeftBrand: 'MAYDAN',
    };

    // Camera tracks ball smoothly from #8's deep build zone up to #5's finish
    const comboTrack = easeInOutCubic(subProgress(p, 0.25, 0.85));
    camera = {
      panX: lerp(0.54, 0.49, comboTrack),
      panY: lerp(0.58, 0.27, comboTrack),
      zoom: lerp(1.09, 1.13, Math.sin(p * Math.PI)),
      pitchDeg: lerp(51, 48, comboTrack),
      yawDeg: lerp(3, -1, comboTrack),
    };

    const pedriP = mixCoord({ x: 0.58, y: 0.63 }, { x: 0.55, y: 0.56 }, easeOutExpo(subProgress(p, 0.04, 0.32)));
    const bellStart: Coord = { x: 0.44, y: 0.40 };
    const bellEnd: Coord = { x: 0.48, y: 0.22 };
    const bellMove = subProgress(p, 0.32, 0.72);
    const bellP = mixCoord(bellStart, bellEnd, easeOutExpo(bellMove));

    // Golden synergy connection line between Pedri & Bellingham
    lines.push({
      from: pedriP,
      to: bellP,
      color: 'gold',
      dashed: false,
      width: 3.6,
      opacity: 0.9,
      progress: easeOutExpo(subProgress(p, 0.12, 0.58)),
    });

    tokens = [
      makeGoldToken('gk', '1', { x: 0.50, y: 0.91 }),
      makeGoldToken('rb', '4', { x: 0.78, y: 0.74 }),
      makeGoldToken('dm', '6', { x: 0.36, y: 0.72 }),
      makeGoldToken('pedri', '8', pedriP, {
        goldHalo: 0.95,
        emeraldHalo: 0.65,
        facingRad: angleBetween(pedriP, bellP),
        showDirectionPointer: true,
        directionPointerColor: 'gold',
      }),
      makeGoldToken('bell', '5', bellP, {
        goldHalo: 1.0,
        facingRad: -Math.PI / 2,
        trail: buildSprintTrail(bellStart, bellEnd, bellMove),
        showDirectionPointer: true,
        directionPointerColor: 'gold',
      }),
      makeGoldToken('lw', '11', { x: 0.18, y: 0.31 }),
      makeGoldToken('st', '9', { x: 0.68, y: 0.22 }),

      makeOppToken('o1', '1', { x: 0.49, y: 0.08 }),
      makeOppToken('o2', '4', { x: 0.63, y: 0.25 }),
      makeOppToken('o3', '5', { x: 0.32, y: 0.25 }),
      makeOppToken('o4', '6', { x: 0.59, y: 0.44 }),
      makeOppToken('o5', '8', { x: 0.40, y: 0.48 }),
      makeOppToken('o6', '7', { x: 0.22, y: 0.43 }),
      makeOppToken('o7', '9', { x: 0.54, y: 0.70 }),
    ];

    const passLeg = subProgress(p, 0.24, 0.58);
    const finishLeg = subProgress(p, 0.64, 0.88);

    arrows.push({
      points: [pedriP, { x: 0.50, y: 0.41 }, bellEnd],
      color: 'gold',
      progress: easeOutExpo(subProgress(p, 0.18, 0.56)),
      opacity: 0.92,
      dashed: false,
    });

    const evalComboPass = (u: number): Coord3D => {
      const pt = quadBezierCoord(pedriP, { x: 0.50, y: 0.41 }, bellP, u);
      return { x: pt.x, y: pt.y, z: Math.sin(u * Math.PI) * 0.045 };
    };
    const evalComboShot = (u: number): Coord3D => {
      const pt = mixCoord(bellP, { x: 0.45, y: 0.035 }, u);
      return { x: pt.x, y: pt.y, z: Math.sin(u * Math.PI) * 0.08 + u * 0.03 };
    };

    if (finishLeg > 0) {
      const fU = easeOutExpo(finishLeg);
      const bPos = evalComboShot(fU);
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: bPos.z,
        scale: 1.04,
        opacity: 1,
        isShot: true,
        trail: buildBallTrail3D(evalComboShot, fU, 9, 0.035),
        trailColor: 'gold',
      };
      if (p > 0.78) {
        netRippleStrength = Math.sin(clamp01((p - 0.78) / 0.18) * Math.PI) * 0.8;
      }
    } else if (passLeg > 0) {
      const cU = easeInOutCubic(passLeg);
      const bPos = evalComboPass(cU);
      ball = {
        x: bPos.x,
        y: bPos.y,
        z: bPos.z,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: buildBallTrail3D(evalComboPass, cU),
        trailColor: 'gold',
      };
    } else {
      ball = {
        x: pedriP.x - 0.02,
        y: pedriP.y - 0.02,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
        trailColor: 'gold',
      };
    }
  } else {
    // =========================================================================
    // SCENE 6 (31.00s - 36.50s): Coach Debate + Dual VS Cutouts Simultaneous Return + Clean Loop
    // =========================================================================
    topCallout = 'لو مدرب: بيدري ولا بيلينغهام؟';
    topCalloutTone = 'gold';
    broadcastHud = {
      sceneTag,
      headline: 'لو مدرب: بيدري ولا بيلينغهام؟',
      badgeType: 'vs',
      slideProgress: clamp01(localT / 0.38),
      topLeftBrand: 'MAYDAN',
    };
    debatePillText = 'عقل بيدري  🆚  حسم بيلينغهام';

    // Simultaneous Dual VS return (fades cleanly at 0.92+ for seamless loop to Scene 1)
    const loopFadeOut = p > 0.90 ? (p - 0.90) / 0.10 : 0;
    dualCutoutOverlay = {
      active: p >= 0.04,
      rightProgress: easeOutExpo(subProgress(p, 0.04, 0.28)),
      leftProgress: easeOutExpo(subProgress(p, 0.04, 0.28)),
      vsSnapProgress: easeOutExpo(subProgress(p, 0.14, 0.38)),
      exitProgress: loopFadeOut,
      simultaneous: true,
      rightLabel: 'بيدري',
      leftLabel: 'بيلينغهام',
    };

    // Pull back cleanly -> snap smoothly near Scene 1 start framing at loop tail
    const snapLoop = easeInOutCubic(subProgress(p, 0.85, 1.0));
    camera = {
      panX: 0.5,
      panY: 0.5,
      zoom: lerp(1.02, 1.06, snapLoop),
      pitchDeg: lerp(54, 50, snapLoop),
      yawDeg: 0,
    };

    const pedriEnd = mixCoord({ x: 0.62, y: 0.56 }, { x: 0.64, y: 0.55 }, snapLoop);
    const bellEnd = mixCoord({ x: 0.38, y: 0.56 }, { x: 0.36, y: 0.55 }, snapLoop);

    tokens = [
      makeGoldToken('gk', '1', { x: 0.50, y: 0.90 }),
      makeGoldToken('rb', '4', { x: 0.78, y: 0.75 }),
      makeGoldToken('dm', '6', { x: 0.44, y: 0.72 }),
      makeGoldToken('pedri', '8', pedriEnd, {
        goldHalo: 1.0,
        emeraldHalo: 0.6,
        facingRad: -Math.PI / 2,
        showDirectionPointer: true,
        directionPointerColor: 'gold',
      }),
      makeGoldToken('bell', '5', bellEnd, {
        goldHalo: 1.0,
        facingRad: -Math.PI / 2,
        showDirectionPointer: true,
        directionPointerColor: 'gold',
      }),
      makeGoldToken('lw', '11', { x: 0.16, y: 0.34 }),
      makeGoldToken('st', '9', { x: 0.52, y: 0.22 }),

      makeOppToken('o1', '1', { x: 0.50, y: 0.10 }),
      makeOppToken('o2', '4', { x: 0.63, y: 0.26 }),
      makeOppToken('o3', '5', { x: 0.37, y: 0.26 }),
      makeOppToken('o4', '6', { x: 0.50, y: 0.41 }),
      makeOppToken('o5', '8', { x: 0.66, y: 0.42 }),
      makeOppToken('o6', '7', { x: 0.22, y: 0.44 }),
      makeOppToken('o7', '9', { x: 0.54, y: 0.66 }),
    ];

    lines.push({
      from: pedriEnd,
      to: bellEnd,
      color: 'gold',
      dashed: true,
      width: 3.4,
      opacity: 0.9,
      progress: easeOutExpo(subProgress(p, 0.08, 0.42)),
    });

    ball = {
      x: 0.50,
      y: 0.54,
      z: 0,
      scale: 1,
      opacity: 1,
      isShot: false,
      trail: [],
      trailColor: 'gold',
    };
  }

  enforceTokenSeparation(tokens, 0.066);

  return {
    timeSec: t,
    totalDurationSec,
    progress01: totalDurationSec > 0 ? clamp01(t / totalDurationSec) : 0,
    sceneIndex: sceneIdx,
    localProgress: p,
    topCallout,
    topCalloutTone,
    topCalloutPopScale,
    subtitleText,
    activeCaptionChunk,
    textDirection: 'rtl',
    showGrass231Watermark: 0,
    camera,
    cameraZoom: camera.zoom,
    cameraFocus: { x: camera.panX, y: camera.panY },
    freezeFrameStrength: 0,
    rewindEffectStrength: 0,
    goalFlashOpacity,
    netRippleStrength,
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
    visionCones,
    zoneBoxes,
    debatePillText,
    realisticSoccerBall: true,
    reelsSafeBottom: true,
    cinematicBroadcastPolish: true,
    stadiumFullBleed: true,
    broadcastHud,
    dualCutoutOverlay,
    watermarkText: 'MAYDAN',
    watermarkOpacity: 0.85,
  };
}

/**
 * Dedicated 9:16 Cover Art frame for «بيدري VS بيلينغهام — شو الفرق الحقيقي؟».
 */
export function evaluatePedriBellinghamCoverFrame(): MaydanFrameState {
  const base = evaluateMaydanPedriBellinghamFrame(1.95, PEDRI_BELLINGHAM_BEAT_ENDS);
  return {
    ...base,
    topCallout: 'بيدري VS بيلينغهام: شو الفرق الحقيقي؟',
    subtitleText: '',
    activeCaptionChunk: null,
    broadcastHud: {
      sceneTag: 'حلقة خاصة',
      headline: 'بيدري VS بيلينغهام: شو الفرق الحقيقي؟',
      badgeType: 'vs',
      slideProgress: 1.0,
      topLeftBrand: 'MAYDAN',
    },
    dualCutoutOverlay: {
      active: true,
      rightProgress: 1.0,
      leftProgress: 1.0,
      vsSnapProgress: 1.0,
      exitProgress: 0,
      simultaneous: true,
      rightLabel: 'بيدري',
      leftLabel: 'بيلينغهام',
    },
    watermarkText: 'MAYDAN',
    watermarkOpacity: 0.92,
  };
}
