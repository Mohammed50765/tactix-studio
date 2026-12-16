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
import { PRESET_SIDELINE_TRAP_BEAT_ENDS } from './presets';

const DEFAULT_CAPTIONS_AR: string[] = [
  'لا تهجم على المراوغ!',
  'مدافعين سوا = شارع للمرمى',
  'فخ الخط: زاوية + تغطية',
  'الخط = مدافع ثالث',
  'لا تمد رجلك!',
  'اسحب المساحة… لا تندفع',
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
    x: Math.max(0.05, Math.min(0.95, pt.x)),
    y: Math.max(0.05, Math.min(0.95, pt.y)),
  };
}

/**
 * Enforces minimum pairwise separation between all 12 pitch tokens so discs never clip/overlap.
 */
function enforceTokenSeparation(tokens: TokenVisual[], minDist = 0.072): void {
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
          a.x = Math.max(0.05, Math.min(0.95, a.x - nx * push));
          a.y = Math.max(0.05, Math.min(0.95, a.y - ny * push));
          b.x = Math.max(0.05, Math.min(0.95, b.x + nx * push));
          b.y = Math.max(0.05, Math.min(0.95, b.y + ny * push));
        }
      }
    }
  }
}

function buildBallTrail3D(
  evalPt: (u: number) => Coord3D,
  leg: number,
  steps = 8,
  stepDelta = 0.032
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
    goldHalo: opts.goldHalo ?? 0.25,
    dangerRing: opts.dangerRing ?? 0,
    emeraldHalo: opts.emeraldHalo ?? 0,
    facingRad: opts.facingRad ?? -Math.PI / 2,
    trail: opts.trail ?? [],
    opacity: opts.opacity ?? 1,
    geometricShape: 'cylinder',
    ...opts,
  };
}

function makeSilverOppToken(
  id: string,
  label: string,
  pos: Coord,
  opts: Partial<TokenVisual> = {}
): TokenVisual {
  const clamped = clampPitch(pos);
  return {
    id,
    team: 'opponent',
    label,
    x: clamped.x,
    y: clamped.y,
    dangerLevel: 0,
    goldHalo: 0,
    dangerRing: 0,
    metallicSlate: true,
    facingRad: opts.facingRad ?? Math.PI / 2,
    trail: opts.trail ?? [],
    opacity: opts.opacity ?? 1,
    geometricShape: 'cylinder',
    ...opts,
  };
}

function makeRedDribblerToken(
  pos: Coord,
  timeSec: number,
  opts: Partial<TokenVisual> = {}
): TokenVisual {
  const clamped = clampPitch(pos);
  const pulseRing = 0.72 + 0.28 * Math.sin(timeSec * 10);
  return {
    id: 'o5',
    team: 'opponent',
    label: '11',
    x: clamped.x,
    y: clamped.y,
    dangerLevel: 1.0,
    goldHalo: 0,
    dangerRing: opts.dangerRing ?? pulseRing,
    metallicSlate: false,
    facingRad: opts.facingRad ?? Math.PI / 2,
    trail: opts.trail ?? [],
    opacity: opts.opacity ?? 1,
    geometricShape: 'cylinder',
    showDirectionPointer: true,
    directionPointerColor: 'red',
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
 * Evaluates a single frame of «فخ الخط — إيقاف المراوغ» (6v6 Tactical Episode)
 * on the original obsidian/gold 3D pitch engine.
 * - Gold team (6 discs): 1 (GK), 4 (Right Defender), 5 (Left Defender), 6 (Midfielder), 11 (Winger), 9 (Striker)
 * - Opponent team (6 discs): 5 standard silver/grey discs + 1 star glowing RED dribbler (o5 / #11)
 */
export function evaluateMaydanSidelineTrapFrame(
  timeSec: number,
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = PRESET_SIDELINE_TRAP_BEAT_ENDS,
  subtitleLines?: string[]
): MaydanFrameState {
  const totalDurationSec = getTotalDuration(beatEndsOrSchedule);
  const clampedTime = Math.max(0, Math.min(totalDurationSec, timeSec));
  const win = resolveSceneWindow(clampedTime, beatEndsOrSchedule);
  const sceneIndex = Math.min(5, win.sceneIndex);
  const p = clamp01(win.localProgress);
  const progress01 = totalDurationSec > 0 ? clampedTime / totalDurationSec : 0;

  const { subtitleText, activeCaptionChunk } = resolveCaption(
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
  let energyWallStrength = 0;
  let energyWallPoints: Coord[] = [];
  let freezeFrameStrength = 0;
  let flashColor: 'red' | 'green' | undefined;
  let flashOpacity = 0;
  let forbiddenPassXs: Array<{ x: number; y: number; size?: number; opacity: number }> | undefined;
  let goldFrameOpacity = 0;

  let topCallout = DEFAULT_CAPTIONS_AR[sceneIndex] || 'لا تهجم على المراوغ!';
  let topCalloutTone: 'gold' | 'red' | 'emerald' | 'white' = 'gold';
  let topCalloutPopScale = 1;

  let ball: BallVisual = {
    x: 0.78,
    y: 0.46,
    z: 0,
    scale: 1,
    opacity: 1,
    isShot: false,
    trail: [],
  };

  let camera: Camera3D = {
    pitchDeg: 54,
    yawDeg: -4,
    zoom: 1.06,
    panX: 0.66,
    panY: 0.50,
  };

  // Canonical Scene 1 starting positions (used both in Scene 1 p=0 and Scene 6 loop tail)
  const s1Pos = {
    gk: { x: 0.50, y: 0.91 },
    rcb: { x: 0.74, y: 0.66 },
    lcb: { x: 0.30, y: 0.72 },
    cm: { x: 0.60, y: 0.60 },
    lw: { x: 0.18, y: 0.44 },
    st: { x: 0.48, y: 0.30 },
    o1: { x: 0.50, y: 0.10 },
    o2: { x: 0.69, y: 0.24 },
    o3: { x: 0.31, y: 0.24 },
    o4: { x: 0.56, y: 0.36 },
    o5: { x: 0.78, y: 0.44 },
    o6: { x: 0.48, y: 0.45 },
  };

  // =========================================================================
  // SCENE 1 (0.00s - 2.50s): 1. لا تهجم على المراوغ
  // Frame 1 already in motion: red dribbler receives pass while 4 & 6 rush straight together.
  // =========================================================================
  if (sceneIndex === 0) {
    topCallout = DEFAULT_CAPTIONS_AR[0]!;
    topCalloutTone = 'red';
    topCalloutPopScale = lerp(0.92, 1.02, easeOutExpo(subProgress(p, 0, 0.35)));

    const zoomP = easeOutExpo(p);
    camera = {
      pitchDeg: lerp(54, 49, zoomP),
      yawDeg: lerp(-4, -9, zoomP),
      zoom: lerp(1.06, 1.24, zoomP),
      panX: lerp(0.66, 0.73, zoomP),
      panY: lerp(0.50, 0.54, zoomP),
    };

    const moveP = easeOutExpo(p);
    const o5Pos = mixCoord(s1Pos.o5, { x: 0.78, y: 0.50 }, moveP);
    const rcbPos = mixCoord(s1Pos.rcb, { x: 0.77, y: 0.57 }, moveP);
    const cmPos = mixCoord(s1Pos.cm, { x: 0.67, y: 0.55 }, moveP);
    const lcbPos = mixCoord(s1Pos.lcb, { x: 0.28, y: 0.72 }, moveP);
    const lwPos = mixCoord(s1Pos.lw, { x: 0.19, y: 0.45 }, moveP);
    const stPos = mixCoord(s1Pos.st, { x: 0.47, y: 0.31 }, moveP);
    const o4Pos = mixCoord(s1Pos.o4, { x: 0.57, y: 0.38 }, moveP);
    const o6Pos = mixCoord(s1Pos.o6, { x: 0.49, y: 0.47 }, moveP);

    freezeFrameStrength = 0.42 + 0.25 * Math.sin(clampedTime * 7);

    tokens.push(
      makeGoldToken('gk', '1', s1Pos.gk, { facingRad: angleBetween(s1Pos.gk, o5Pos) }),
      makeGoldToken('rcb', '4', rcbPos, {
        facingRad: angleBetween(rcbPos, o5Pos),
        dangerRing: 0.35 + 0.25 * Math.sin(clampedTime * 12),
        trail: buildSprintTrail(s1Pos.rcb, { x: 0.77, y: 0.57 }, moveP),
        showDirectionPointer: true,
        directionPointerColor: 'red',
      }),
      makeGoldToken('lcb', '5', lcbPos, { facingRad: angleBetween(lcbPos, o5Pos) }),
      makeGoldToken('cm', '6', cmPos, {
        facingRad: angleBetween(cmPos, o5Pos),
        dangerRing: 0.35 + 0.25 * Math.sin(clampedTime * 12),
        trail: buildSprintTrail(s1Pos.cm, { x: 0.67, y: 0.55 }, moveP),
        showDirectionPointer: true,
        directionPointerColor: 'red',
      }),
      makeGoldToken('lw', '11', lwPos, { facingRad: angleBetween(lwPos, o5Pos) }),
      makeGoldToken('st', '9', stPos, { facingRad: angleBetween(stPos, o4Pos) }),
      makeSilverOppToken('o1', '1', s1Pos.o1),
      makeSilverOppToken('o2', '4', s1Pos.o2),
      makeSilverOppToken('o3', '5', s1Pos.o3),
      makeSilverOppToken('o4', '6', o4Pos, { facingRad: angleBetween(o4Pos, o5Pos) }),
      makeRedDribblerToken(o5Pos, clampedTime, {
        facingRad: angleBetween(o5Pos, { x: 0.64, y: 0.76 }),
      }),
      makeSilverOppToken('o6', '9', o6Pos, { facingRad: angleBetween(o6Pos, o5Pos) })
    );

    // Entry pass 0.00 -> 0.42 snaps cleanly onto o5 foot, then held closely in motion
    const passP = easeOutExpo(subProgress(p, 0, 0.42));
    if (p < 0.42) {
      const bPt = mixCoord(o4Pos, { x: o5Pos.x - 0.015, y: o5Pos.y + 0.015 }, passP);
      ball = {
        x: bPt.x,
        y: bPt.y,
        z: Math.sin(passP * Math.PI) * 0.025,
        scale: 1,
        opacity: 1,
        isShot: false,
        trailColor: 'white',
        trail: buildBallTrail3D(
          (u) => ({
            ...mixCoord(o4Pos, { x: o5Pos.x - 0.015, y: o5Pos.y + 0.015 }, u),
            z: Math.sin(u * Math.PI) * 0.025,
          }),
          passP,
          6
        ),
      };
    } else {
      ball = {
        x: o5Pos.x - 0.018,
        y: o5Pos.y + 0.022,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    }

    // Both 4 & 6 rushing straight together with red rush arrows
    arrows.push(
      { points: [rcbPos, mixCoord(rcbPos, o5Pos, 0.7)], color: 'red', progress: clamp01(0.4 + p * 0.6), opacity: 0.88, dashed: true },
      { points: [cmPos, mixCoord(cmPos, o5Pos, 0.7)], color: 'red', progress: clamp01(0.4 + p * 0.6), opacity: 0.88, dashed: true }
    );

    zoneBoxes.push({
      xMin: 0.63,
      xMax: 0.90,
      yMin: 0.42,
      yMax: 0.67,
      tone: 'red',
      pulse: 0.5 + 0.5 * Math.sin(clampedTime * 9),
      opacity: 0.48,
    });
  }

  // =========================================================================
  // SCENE 2 (2.50s - 8.00s): 2. الغلطة
  // 4 & 6 charge straight in a flat line -> o5 skips past both in one touch ->
  // bold red arrow straight toward GK 1 while 5 is caught too far away.
  // =========================================================================
  else if (sceneIndex === 1) {
    topCallout = DEFAULT_CAPTIONS_AR[1]!;
    topCalloutTone = 'red';

    const chargeP = easeOutExpo(subProgress(p, 0, 0.34));
    const beatP = easeOutExpo(subProgress(p, 0.30, 0.72));
    const highwayP = easeOutExpo(subProgress(p, 0.48, 0.92));

    const shake = p > 0.32 && p < 0.46 ? Math.sin(clampedTime * 48) * 0.008 : 0;
    camera = {
      pitchDeg: lerp(49, 53, easeInOutCubic(p)),
      yawDeg: lerp(-9, -4, easeInOutCubic(p)),
      zoom: lerp(1.22, 1.12, easeOutExpo(p)),
      panX: lerp(0.73, 0.60, easeInOutCubic(p)) + shake,
      panY: lerp(0.54, 0.65, easeInOutCubic(p)),
    };

    // 4 & 6 charge straight in a flat line and get bypassed
    const rcbCharge = mixCoord({ x: 0.77, y: 0.57 }, { x: 0.80, y: 0.53 }, chargeP);
    const cmCharge = mixCoord({ x: 0.67, y: 0.55 }, { x: 0.69, y: 0.53 }, chargeP);
    const rcbPos = mixCoord(rcbCharge, { x: 0.83, y: 0.48 }, beatP * 0.7);
    const cmPos = mixCoord(cmCharge, { x: 0.71, y: 0.48 }, beatP * 0.7);

    // 5 caught far on the left, sprints across desperately but too late
    const lcbPos = mixCoord({ x: 0.24, y: 0.72 }, { x: 0.35, y: 0.74 }, easeInOutCubic(subProgress(p, 0.25, 0.95)));

    // Red dribbler skips past both 4 & 6 with a razor-sharp touch into the center highway
    const o5Start = { x: 0.78, y: 0.50 };
    const o5Ctrl = { x: 0.73, y: 0.61 };
    const o5End = { x: 0.60, y: 0.71 };
    const o5Pos = p < 0.30
      ? mixCoord(o5Start, { x: 0.77, y: 0.51 }, chargeP)
      : quadBezierCoord({ x: 0.77, y: 0.51 }, o5Ctrl, o5End, beatP);

    freezeFrameStrength = 0.25 + 0.35 * highwayP;
    if (p >= 0.34 && p <= 0.46) {
      flashColor = 'red';
      flashOpacity = 0.16 * (1 - subProgress(p, 0.34, 0.46));
    }

    tokens.push(
      makeGoldToken('gk', '1', s1Pos.gk, {
        facingRad: angleBetween(s1Pos.gk, o5Pos),
        dangerRing: highwayP * 0.55,
      }),
      makeGoldToken('rcb', '4', rcbPos, {
        facingRad: angleBetween(rcbPos, o5Pos),
        dangerRing: 0.5,
      }),
      makeGoldToken('lcb', '5', lcbPos, {
        facingRad: angleBetween(lcbPos, o5Pos),
        trail: buildSprintTrail({ x: 0.24, y: 0.72 }, { x: 0.35, y: 0.74 }, subProgress(p, 0.25, 0.95)),
      }),
      makeGoldToken('cm', '6', cmPos, {
        facingRad: angleBetween(cmPos, o5Pos),
        dangerRing: 0.5,
      }),
      makeGoldToken('lw', '11', { x: 0.20, y: 0.48 }),
      makeGoldToken('st', '9', { x: 0.47, y: 0.33 }),
      makeSilverOppToken('o1', '1', s1Pos.o1),
      makeSilverOppToken('o2', '4', s1Pos.o2),
      makeSilverOppToken('o3', '5', s1Pos.o3),
      makeSilverOppToken('o4', '6', { x: 0.57, y: 0.39 }),
      makeRedDribblerToken(o5Pos, clampedTime, {
        facingRad: angleBetween(o5Pos, s1Pos.gk),
        trail: buildSprintTrail({ x: 0.77, y: 0.51 }, o5End, beatP),
      }),
      makeSilverOppToken('o6', '9', { x: 0.49, y: 0.49 })
    );

    // Sharp touch ball snap right ahead of o5's stride
    const touchOffset = p < 0.30
      ? { x: -0.015, y: 0.02 }
      : { x: -0.024, y: 0.028 };
    ball = {
      x: o5Pos.x + touchOffset.x,
      y: o5Pos.y + touchOffset.y,
      z: 0,
      scale: 1,
      opacity: 1,
      isShot: false,
      trailColor: 'white',
      trail: beatP > 0.05 && beatP < 0.92
        ? buildBallTrail3D(
            (u) => {
              const pt = quadBezierCoord({ x: 0.77, y: 0.51 }, o5Ctrl, o5End, u);
              return { x: pt.x - 0.02, y: pt.y + 0.024, z: 0 };
            },
            beatP,
            7
          )
        : [],
    };

    // Flat line connector showing 4 & 6 got caught flat together
    lines.push({
      from: rcbPos,
      to: cmPos,
      color: 'red',
      dashed: true,
      width: 4.5,
      opacity: 0.85,
      progress: 1,
    });

    // Bold glowing red arrow opening straight toward GK 1 + open street zone
    if (highwayP > 0.04) {
      arrows.push({
        points: [o5Pos, { x: 0.55, y: 0.78 }, { x: 0.51, y: 0.87 }],
        color: 'red',
        progress: highwayP,
        opacity: 0.96,
        dashed: false,
      });
      polygons.push({
        points: [
          { x: 0.58, y: 0.64 },
          { x: 0.70, y: 0.67 },
          { x: 0.57, y: 0.89 },
          { x: 0.43, y: 0.89 },
        ],
        fill: 'rgba(239, 68, 68, 0.22)',
        stroke: '#EF4444',
        opacity: highwayP * 0.9,
      });
    }
  }

  // =========================================================================
  // SCENE 3 (8.00s - 17.00s): 3. فخ الخط
  // Smooth slow-mo: 4 holds angled stance + bright gold blocking line sealing interior,
  // 6 steps back two diagonal steps to cover inside behind 4, 5 stays balanced protecting box.
  // =========================================================================
  else if (sceneIndex === 2) {
    topCallout = DEFAULT_CAPTIONS_AR[2]!;
    topCalloutTone = 'gold';

    const slowP = easeInOutCubic(p);
    camera = {
      pitchDeg: lerp(51, 56, slowP),
      yawDeg: lerp(-7, -11, slowP),
      zoom: lerp(1.12, 1.24, slowP),
      panX: lerp(0.66, 0.74, slowP),
      panY: lerp(0.55, 0.58, slowP),
    };

    // o5 enters right wing and gets steered wider toward the sideline
    const o5Pos = quadBezierCoord(
      { x: 0.77, y: 0.44 },
      { x: 0.83, y: 0.50 },
      { x: 0.87, y: 0.55 },
      slowP
    );

    // 4 holds angled stance (does NOT dive in) sealing interior lane
    const rcbPos = mixCoord({ x: 0.74, y: 0.62 }, { x: 0.78, y: 0.61 }, easeOutExpo(subProgress(p, 0, 0.55)));
    const rcbFacing = angleBetween(rcbPos, { x: 0.94, y: 0.49 }); // Angled diagonally outward to push dribbler to sideline

    // 6 steps back two diagonal steps covering inside behind 4 without diving in
    const cmStart = { x: 0.58, y: 0.54 };
    const cmEnd = { x: 0.66, y: 0.67 };
    const cmMoveP = easeInOutCubic(subProgress(p, 0.18, 0.82));
    const cmPos = mixCoord(cmStart, cmEnd, cmMoveP);

    // 5 stays balanced protecting the box
    const lcbPos = mixCoord({ x: 0.36, y: 0.72 }, { x: 0.40, y: 0.73 }, slowP);

    tokens.push(
      makeGoldToken('gk', '1', s1Pos.gk, { facingRad: angleBetween(s1Pos.gk, o5Pos) }),
      makeGoldToken('rcb', '4', rcbPos, {
        facingRad: rcbFacing,
        goldHalo: 0.95,
        showDirectionPointer: true,
        directionPointerColor: 'gold',
      }),
      makeGoldToken('lcb', '5', lcbPos, {
        facingRad: angleBetween(lcbPos, o5Pos),
        emeraldHalo: 0.65,
      }),
      makeGoldToken('cm', '6', cmPos, {
        facingRad: angleBetween(cmPos, o5Pos),
        goldHalo: 0.75,
        emeraldHalo: 0.6,
        trail: buildSprintTrail(cmStart, cmEnd, cmMoveP, easeInOutCubic),
        showDirectionPointer: true,
        directionPointerColor: 'gold',
      }),
      makeGoldToken('lw', '11', { x: 0.19, y: 0.46 }),
      makeGoldToken('st', '9', { x: 0.46, y: 0.32 }),
      makeSilverOppToken('o1', '1', s1Pos.o1),
      makeSilverOppToken('o2', '4', s1Pos.o2),
      makeSilverOppToken('o3', '5', s1Pos.o3),
      makeSilverOppToken('o4', '6', { x: 0.59, y: 0.41 }),
      makeRedDribblerToken(o5Pos, clampedTime, {
        facingRad: angleBetween(o5Pos, { x: 0.91, y: 0.62 }),
      }),
      makeSilverOppToken('o6', '9', { x: 0.52, y: 0.50 })
    );

    ball = {
      x: o5Pos.x + 0.015,
      y: o5Pos.y + 0.02,
      z: 0,
      scale: 1,
      opacity: 1,
      isShot: false,
      trail: [],
    };

    // Bright glowing gold angled blocking line from 4 sealing the central lane
    const sealP = easeOutExpo(subProgress(p, 0.10, 0.55));
    const lineStart = { x: 0.67, y: 0.52 };
    const lineEnd = { x: 0.83, y: 0.65 };
    lines.push({
      from: lineStart,
      to: mixCoord(lineStart, lineEnd, sealP),
      color: 'gold',
      dashed: false,
      width: 6.5,
      opacity: 0.96,
      progress: sealP,
    });

    // Cover tether between 4 and 6 showing angled depth + interior cover
    lines.push({
      from: rcbPos,
      to: cmPos,
      color: 'emerald',
      dashed: true,
      width: 3.6,
      opacity: 0.82 * cmMoveP + 0.15,
      progress: 1,
    });

    // Shield arc in front of 4's inside shoulder blocking interior cut
    shieldArc = {
      x: rcbPos.x - 0.015,
      y: rcbPos.y - 0.015,
      facingRad: angleBetween(rcbPos, { x: 0.68, y: 0.48 }),
      radius: 0.085,
      opacity: sealP * 0.92,
      color: 'gold',
    };

    // Diagonal step arrow for 6 + funnel arrow steering o5 toward sideline
    arrows.push(
      { points: [cmStart, cmEnd], color: 'emerald', progress: cmMoveP, opacity: 0.88, dashed: true },
      { points: [o5Pos, { x: 0.91, y: 0.57 }], color: 'gold', progress: sealP, opacity: 0.85, dashed: true }
    );
  }

  // =========================================================================
  // SCENE 4 (17.00s - 24.00s): 4. الخط مدافع ثالث
  // Sideline illuminates in glowing gold; tight gold triangle closes around o5
  // (4, 6, and gold sideline); red X marks on blocked central passing lanes;
  // dribbler forced to pass backwards or loses possession.
  // =========================================================================
  else if (sceneIndex === 3) {
    topCallout = DEFAULT_CAPTIONS_AR[3]!;
    topCalloutTone = 'gold';

    camera = {
      pitchDeg: 55,
      yawDeg: -12,
      zoom: lerp(1.24, 1.28, easeOutExpo(subProgress(p, 0, 0.45))),
      panX: 0.77,
      panY: 0.58,
    };

    // o5 gets squeezed tight onto the right sideline
    const squeezeP = easeOutExpo(subProgress(p, 0, 0.45));
    const o5Pos = mixCoord({ x: 0.87, y: 0.55 }, { x: 0.905, y: 0.56 }, squeezeP);
    const rcbPos = mixCoord({ x: 0.78, y: 0.61 }, { x: 0.80, y: 0.615 }, squeezeP);
    const cmPos = mixCoord({ x: 0.66, y: 0.67 }, { x: 0.69, y: 0.69 }, squeezeP);
    const lcbPos = { x: 0.41, y: 0.73 };
    const o4Pos = { x: 0.61, y: 0.40 };
    const o6Pos = { x: 0.54, y: 0.56 };

    tokens.push(
      makeGoldToken('gk', '1', s1Pos.gk, { facingRad: angleBetween(s1Pos.gk, o5Pos) }),
      makeGoldToken('rcb', '4', rcbPos, {
        facingRad: angleBetween(rcbPos, o5Pos),
        goldHalo: 1.0,
        showDirectionPointer: true,
        directionPointerColor: 'gold',
      }),
      makeGoldToken('lcb', '5', lcbPos, {
        facingRad: angleBetween(lcbPos, o5Pos),
        emeraldHalo: 0.5,
      }),
      makeGoldToken('cm', '6', cmPos, {
        facingRad: angleBetween(cmPos, o5Pos),
        goldHalo: 0.95,
        showDirectionPointer: true,
        directionPointerColor: 'gold',
      }),
      makeGoldToken('lw', '11', { x: 0.19, y: 0.45 }),
      makeGoldToken('st', '9', { x: 0.46, y: 0.31 }),
      makeSilverOppToken('o1', '1', s1Pos.o1),
      makeSilverOppToken('o2', '4', { x: 0.72, y: 0.25 }),
      makeSilverOppToken('o3', '5', s1Pos.o3),
      makeSilverOppToken('o4', '6', o4Pos, { facingRad: angleBetween(o4Pos, o5Pos) }),
      makeRedDribblerToken(o5Pos, clampedTime, {
        facingRad: p > 0.55 ? angleBetween(o5Pos, { x: 0.72, y: 0.28 }) : angleBetween(o5Pos, rcbPos),
      }),
      makeSilverOppToken('o6', '9', o6Pos)
    );

    // Illuminated glowing gold sideline (acting as the 3rd defender!)
    energyWallStrength = 0.92;
    energyWallPoints = [
      { x: 0.992, y: 0.34 },
      { x: 0.992, y: 0.78 },
    ];
    lines.push({
      from: { x: 0.992, y: 0.24 },
      to: { x: 0.992, y: 0.86 },
      color: 'gold',
      dashed: false,
      width: 10,
      opacity: 0.98,
      progress: 1,
    });
    zoneBoxes.push({
      xMin: 0.925,
      xMax: 0.994,
      yMin: 0.36,
      yMax: 0.78,
      tone: 'gold',
      pulse: 0.65 + 0.35 * Math.sin(clampedTime * 6),
      opacity: 0.88,
    });

    // Tight gold triangle closing around o5 between 4, 6, and the gold sideline
    const triP = easeOutExpo(subProgress(p, 0.08, 0.50));
    const sidelineTop = { x: 0.99, y: 0.41 };
    const sidelineBot = { x: 0.99, y: 0.69 };
    polygons.push({
      points: [rcbPos, cmPos, sidelineBot, sidelineTop],
      fill: 'rgba(245, 183, 0, 0.18)',
      stroke: '#F5B700',
      opacity: 0.92 * triP,
    });
    lines.push(
      { from: rcbPos, to: cmPos, color: 'gold', dashed: false, width: 4.5, opacity: 0.95 * triP, progress: 1 },
      { from: rcbPos, to: sidelineTop, color: 'gold', dashed: false, width: 4.5, opacity: 0.95 * triP, progress: 1 },
      { from: cmPos, to: sidelineBot, color: 'gold', dashed: false, width: 4.5, opacity: 0.95 * triP, progress: 1 }
    );

    // Blocked central passing lanes + multiple glowing Red X marks
    const xOp = easeOutExpo(subProgress(p, 0.22, 0.52));
    lines.push(
      { from: o5Pos, to: o6Pos, color: 'red', dashed: true, width: 3.4, opacity: 0.88 * xOp, progress: 1 },
      { from: o5Pos, to: o4Pos, color: 'red', dashed: true, width: 3.4, opacity: 0.88 * xOp, progress: 1 }
    );
    forbiddenPassXs = [
      { x: lerp(o5Pos.x, o6Pos.x, 0.52), y: lerp(o5Pos.y, o6Pos.y, 0.52), size: 28, opacity: xOp },
      { x: lerp(o5Pos.x, o4Pos.x, 0.48), y: lerp(o5Pos.y, o4Pos.y, 0.48), size: 26, opacity: xOp },
    ];

    // Trapped dribbler is forced to pass backward (p >= 0.60 -> o2)
    if (p < 0.60) {
      ball = {
        x: o5Pos.x - 0.015,
        y: o5Pos.y + 0.014,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    } else {
      const backP = easeOutExpo(subProgress(p, 0.60, 0.96));
      const backEnd = { x: 0.72, y: 0.27 };
      const bPt = mixCoord(o5Pos, backEnd, backP);
      arrows.push({
        points: [o5Pos, backEnd],
        color: 'white',
        progress: backP,
        opacity: 0.75,
        dashed: true,
      });
      ball = {
        x: bPt.x,
        y: bPt.y,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trailColor: 'white',
        trail: buildBallTrail3D((u) => ({ ...mixCoord(o5Pos, backEnd, u), z: 0 }), backP, 6),
      };
    }
  }

  // =========================================================================
  // SCENE 5 (24.00s - 32.00s): 5. الانهيار
  // Fast cut + sharp warning SFX: 4 lunges forward recklessly with pulsing red warning ring;
  // red dribbler cuts inside immediately behind him before 6 can block, breaking 1v1 onto GK 1.
  // =========================================================================
  else if (sceneIndex === 4) {
    topCallout = DEFAULT_CAPTIONS_AR[4]!;
    topCalloutTone = 'red';
    topCalloutPopScale = lerp(0.88, 1.04, easeOutExpo(subProgress(p, 0, 0.28)));

    const lungeP = easeOutExpo(subProgress(p, 0.06, 0.34));
    const cutP = easeOutExpo(subProgress(p, 0.28, 0.62));
    const breakP = easeInOutCubic(subProgress(p, 0.56, 0.96));

    const lungeShake = p >= 0.10 && p <= 0.36 ? Math.sin(clampedTime * 54) * 0.012 : 0;
    camera = {
      pitchDeg: lerp(54, 48, cutP),
      yawDeg: lerp(-10, -3, breakP),
      zoom: lerp(1.18, 1.26, easeOutExpo(subProgress(p, 0.08, 0.55))),
      panX: lerp(0.75, 0.54, breakP) + lungeShake,
      panY: lerp(0.56, 0.72, breakP),
    };

    // 4 lunges forward recklessly toward the sideline with pulsing red warning ring
    const rcbStart = { x: 0.79, y: 0.61 };
    const rcbLunged = { x: 0.84, y: 0.505 };
    const rcbPos = mixCoord(rcbStart, rcbLunged, lungeP);

    // Red dribbler baits the lunge, then immediately cuts inside behind 4 and drives 1v1 on GK 1
    const o5Start = { x: 0.89, y: 0.55 };
    const o5Mid = { x: 0.75, y: 0.65 };
    const o5Final = { x: 0.56, y: 0.80 };
    const o5Pos = p < 0.28
      ? mixCoord(o5Start, { x: 0.88, y: 0.56 }, subProgress(p, 0, 0.28))
      : p < 0.58
        ? quadBezierCoord({ x: 0.88, y: 0.56 }, { x: 0.81, y: 0.64 }, o5Mid, cutP)
        : mixCoord(o5Mid, o5Final, breakP);

    // 6 tries desperately to step across and block, but arrives a fraction too late behind the cut
    const cmPos = mixCoord({ x: 0.64, y: 0.71 }, { x: 0.59, y: 0.68 }, subProgress(p, 0.30, 0.88));
    const lcbPos = mixCoord({ x: 0.36, y: 0.73 }, { x: 0.40, y: 0.77 }, subProgress(p, 0.36, 0.95));

    freezeFrameStrength = p >= 0.08 && p <= 0.42 ? 0.55 : 0.25;
    if (p >= 0.12 && p <= 0.28) {
      flashColor = 'red';
      flashOpacity = 0.22 * (1 - subProgress(p, 0.12, 0.28));
    }

    tokens.push(
      makeGoldToken('gk', '1', s1Pos.gk, {
        facingRad: angleBetween(s1Pos.gk, o5Pos),
        dangerRing: 0.4 + 0.5 * breakP,
      }),
      makeGoldToken('rcb', '4', rcbPos, {
        facingRad: angleBetween(rcbPos, { x: 0.92, y: 0.50 }),
        dangerRing: 0.75 + 0.25 * Math.sin(clampedTime * 14),
        trail: buildSprintTrail(rcbStart, rcbLunged, lungeP),
        showDirectionPointer: true,
        directionPointerColor: 'red',
      }),
      makeGoldToken('lcb', '5', lcbPos, { facingRad: angleBetween(lcbPos, o5Pos) }),
      makeGoldToken('cm', '6', cmPos, {
        facingRad: angleBetween(cmPos, o5Pos),
        dangerRing: 0.45 * cutP,
      }),
      makeGoldToken('lw', '11', { x: 0.18, y: 0.45 }),
      makeGoldToken('st', '9', { x: 0.46, y: 0.31 }),
      makeSilverOppToken('o1', '1', s1Pos.o1),
      makeSilverOppToken('o2', '4', { x: 0.71, y: 0.25 }),
      makeSilverOppToken('o3', '5', s1Pos.o3),
      makeSilverOppToken('o4', '6', { x: 0.60, y: 0.40 }),
      makeRedDribblerToken(o5Pos, clampedTime, {
        facingRad: angleBetween(o5Pos, s1Pos.gk),
        trail:
          p >= 0.28
            ? buildSprintTrail(p < 0.58 ? { x: 0.88, y: 0.56 } : o5Mid, p < 0.58 ? o5Mid : o5Final, p < 0.58 ? cutP : breakP)
            : [],
      }),
      makeSilverOppToken('o6', '9', { x: 0.46, y: 0.48 })
    );

    ball = {
      x: o5Pos.x - 0.016,
      y: o5Pos.y + 0.022,
      z: 0,
      scale: 1,
      opacity: 1,
      isShot: false,
      trail: [],
    };

    // Reckless lunge arrow for 4 + inside cut & 1v1 breakaway red arrow
    arrows.push({
      points: [rcbStart, rcbLunged],
      color: 'red',
      progress: lungeP,
      opacity: 0.85,
      dashed: true,
    });
    if (p >= 0.28) {
      arrows.push({
        points: [{ x: 0.88, y: 0.56 }, { x: 0.75, y: 0.65 }, { x: 0.53, y: 0.87 }],
        color: 'red',
        progress: clamp01((p - 0.28) / 0.58),
        opacity: 0.96,
        dashed: false,
      });
    }
  }

  // =========================================================================
  // SCENE 6 (32.00s - 38.00s): 6. القاعدة الذهبية
  // Clean replay of the trap working -> clean ball recovery -> fast gold counterattack
  // pass up to 11 & 9 -> final beat ("لا تندفع") snaps back toward Scene 1 framing!
  // =========================================================================
  else {
    topCallout = DEFAULT_CAPTIONS_AR[5]!;
    topCalloutTone = 'gold';

    const trapP = easeOutExpo(subProgress(p, 0, 0.38));
    const counterP = easeOutExpo(subProgress(p, 0.40, 0.84));
    const loopResetP = easeInOutCubic(subProgress(p, 0.84, 1.0));

    // Loop back camera seamlessly to Scene 1 starting camera
    const activeCam: Camera3D = p < 0.40
      ? {
          pitchDeg: 55,
          yawDeg: lerp(-11, -8, trapP),
          zoom: lerp(1.22, 1.18, trapP),
          panX: lerp(0.76, 0.68, trapP),
          panY: lerp(0.58, 0.54, trapP),
        }
      : {
          pitchDeg: lerp(55, 53, counterP),
          yawDeg: lerp(-8, 2, counterP),
          zoom: lerp(1.18, 1.06, counterP),
          panX: lerp(0.68, 0.46, counterP),
          panY: lerp(0.54, 0.40, counterP),
        };

    camera = {
      pitchDeg: lerp(activeCam.pitchDeg, 54, loopResetP),
      yawDeg: lerp(activeCam.yawDeg, -4, loopResetP),
      zoom: lerp(activeCam.zoom, 1.06, loopResetP),
      panX: lerp(activeCam.panX, 0.66, loopResetP),
      panY: lerp(activeCam.panY, 0.50, loopResetP),
    };

    // Replay trap -> win ball -> release counter up to 11 & 9 -> snap toward Scene 1
    const trapRcb = { x: 0.79, y: 0.61 };
    const trapCm = { x: 0.67, y: 0.66 };
    const trapO5 = { x: 0.90, y: 0.55 };

    const winStealP = easeOutExpo(subProgress(p, 0.24, 0.40));
    const pass1P = easeOutExpo(subProgress(p, 0.40, 0.62));
    const pass2P = easeOutExpo(subProgress(p, 0.62, 0.84));

    const midRcb = mixCoord(trapRcb, { x: 0.74, y: 0.63 }, counterP);
    const midCm = mixCoord(trapCm, { x: 0.58, y: 0.57 }, counterP);
    const midLcb = mixCoord({ x: 0.40, y: 0.72 }, { x: 0.34, y: 0.69 }, counterP);
    const midLw = mixCoord({ x: 0.22, y: 0.48 }, { x: 0.19, y: 0.32 }, counterP);
    const midSt = mixCoord({ x: 0.48, y: 0.33 }, { x: 0.50, y: 0.19 }, counterP);
    const midO5 = mixCoord(trapO5, { x: 0.84, y: 0.48 }, counterP);

    const rcbPos = mixCoord(midRcb, s1Pos.rcb, loopResetP);
    const cmPos = mixCoord(midCm, s1Pos.cm, loopResetP);
    const lcbPos = mixCoord(midLcb, s1Pos.lcb, loopResetP);
    const lwPos = mixCoord(midLw, s1Pos.lw, loopResetP);
    const stPos = mixCoord(midSt, s1Pos.st, loopResetP);
    const o5Pos = mixCoord(midO5, s1Pos.o5, loopResetP);
    const o4Pos = mixCoord({ x: 0.60, y: 0.40 }, s1Pos.o4, loopResetP);
    const o6Pos = mixCoord({ x: 0.51, y: 0.48 }, s1Pos.o6, loopResetP);

    if (p >= 0.36 && p <= 0.48) {
      flashColor = 'green';
      flashOpacity = 0.15 * (1 - subProgress(p, 0.36, 0.48));
    }

    tokens.push(
      makeGoldToken('gk', '1', s1Pos.gk),
      makeGoldToken('rcb', '4', rcbPos, {
        facingRad: angleBetween(rcbPos, p < 0.40 ? o5Pos : cmPos),
        goldHalo: 0.9,
      }),
      makeGoldToken('lcb', '5', lcbPos, { emeraldHalo: 0.5 }),
      makeGoldToken('cm', '6', cmPos, {
        facingRad: angleBetween(cmPos, p < 0.42 ? o5Pos : lwPos),
        goldHalo: 0.95,
      }),
      makeGoldToken('lw', '11', lwPos, {
        facingRad: angleBetween(lwPos, stPos),
        goldHalo: p >= 0.42 ? 0.9 : 0.35,
        trail: p >= 0.35 && p < 0.85 ? buildSprintTrail({ x: 0.22, y: 0.48 }, { x: 0.19, y: 0.32 }, counterP) : [],
      }),
      makeGoldToken('st', '9', stPos, {
        facingRad: angleBetween(stPos, { x: 0.50, y: 0.05 }),
        goldHalo: p >= 0.55 ? 0.95 : 0.4,
        trail: p >= 0.45 && p < 0.85 ? buildSprintTrail({ x: 0.48, y: 0.33 }, { x: 0.50, y: 0.19 }, counterP) : [],
      }),
      makeSilverOppToken('o1', '1', s1Pos.o1),
      makeSilverOppToken('o2', '4', s1Pos.o2),
      makeSilverOppToken('o3', '5', s1Pos.o3),
      makeSilverOppToken('o4', '6', o4Pos),
      makeRedDribblerToken(o5Pos, clampedTime, {
        dangerRing: p < 0.42 ? 0.8 : 0.55,
      }),
      makeSilverOppToken('o6', '9', o6Pos)
    );

    // Gold sideline + trap triangle active during replay phase (0 -> 0.42), fading out cleanly on counter & loop reset
    if (p < 0.44) {
      const fade = p < 0.34 ? 1 : 1 - subProgress(p, 0.34, 0.44);
      lines.push({
        from: { x: 0.992, y: 0.28 },
        to: { x: 0.992, y: 0.82 },
        color: 'gold',
        dashed: false,
        width: 9,
        opacity: 0.92 * fade,
        progress: 1,
      });
      polygons.push({
        points: [rcbPos, cmPos, { x: 0.99, y: 0.68 }, { x: 0.99, y: 0.42 }],
        fill: 'rgba(245, 183, 0, 0.16)',
        stroke: '#F5B700',
        opacity: 0.88 * fade,
      });
    }

    // Gold counterattack arrows (6 -> 11 -> 9)
    if (p >= 0.40 && p < 0.90) {
      const aFade = p > 0.82 ? 1 - subProgress(p, 0.82, 0.90) : 1;
      arrows.push(
        { points: [cmPos, lwPos], color: 'gold', progress: pass1P, opacity: 0.92 * aFade, dashed: false },
        { points: [lwPos, stPos], color: 'gold', progress: pass2P, opacity: 0.94 * aFade, dashed: false }
      );
    }

    // Ball trajectory across Scene 6
    if (p < 0.24) {
      ball = { x: o5Pos.x - 0.015, y: o5Pos.y + 0.015, z: 0, scale: 1, opacity: 1, isShot: false, trail: [] };
    } else if (p < 0.40) {
      const b = mixCoord(o5Pos, cmPos, winStealP);
      ball = {
        x: b.x,
        y: b.y,
        z: 0,
        scale: 1,
        opacity: 1,
        isShot: false,
        trailColor: 'gold',
        trail: buildBallTrail3D((u) => ({ ...mixCoord(o5Pos, cmPos, u), z: 0 }), winStealP, 6),
      };
    } else if (p < 0.62) {
      const b = mixCoord(cmPos, lwPos, pass1P);
      ball = {
        x: b.x,
        y: b.y,
        z: Math.sin(pass1P * Math.PI) * 0.03,
        scale: 1,
        opacity: 1,
        isShot: false,
        trailColor: 'gold',
        trail: buildBallTrail3D(
          (u) => ({ ...mixCoord(cmPos, lwPos, u), z: Math.sin(u * Math.PI) * 0.03 }),
          pass1P,
          7
        ),
      };
    } else if (p < 0.84) {
      const b = mixCoord(lwPos, stPos, pass2P);
      ball = {
        x: b.x,
        y: b.y,
        z: Math.sin(pass2P * Math.PI) * 0.035,
        scale: 1,
        opacity: 1,
        isShot: false,
        trailColor: 'gold',
        trail: buildBallTrail3D(
          (u) => ({ ...mixCoord(lwPos, stPos, u), z: Math.sin(u * Math.PI) * 0.035 }),
          pass2P,
          7
        ),
      };
    } else {
      // Loop snap back to Scene 1 entry pass start
      const b = mixCoord(stPos, s1Pos.o4, loopResetP);
      ball = { x: b.x, y: b.y, z: 0, scale: 1, opacity: 1, isShot: false, trail: [] };
    }

    goldFrameOpacity = p >= 0.84 ? 0.55 * loopResetP : 0;
  }

  enforceTokenSeparation(tokens, 0.080);

  return {
    timeSec: clampedTime,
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
    camera,
    cameraZoom: camera.zoom,
    cameraFocus: { x: camera.panX, y: camera.panY },
    freezeFrameStrength,
    rewindEffectStrength: 0,
    goalFlashOpacity: 0,
    netRippleStrength: 0,
    energyWallStrength,
    energyWallPoints,
    energyWallColor: 'emerald-gold',
    spotlightConeStrength: 0,
    passPreviews: [],
    turfBadges,
    tokens,
    ball,
    lines,
    polygons,
    corridor: null,
    arrows,
    presetPitchType: '7v7',
    realisticSoccerBall: true,
    cinematicBroadcastPolish: true,
    reelsSafeBottom: true,
    zoneBoxes,
    shieldArc,
    viralOverlay: {
      flashColor,
      flashOpacity,
      forbiddenPassXs,
      goldFrameOpacity,
    },
  };
}

/**
 * PNG Cover Art Frame for «فخ الخط — إيقاف المراوغ»:
 * High-contrast bold white & gold Arabic text ("كيف تطفّي أخطر لاعب بالحجز!")
 * over glowing red opponent disc trapped against the glowing gold sideline by gold discs 4 & 6.
 */
export function evaluateSidelineTrapCoverFrame(): MaydanFrameState {
  const base = evaluateMaydanSidelineTrapFrame(19.8, PRESET_SIDELINE_TRAP_BEAT_ENDS);
  return {
    ...base,
    topCallout: 'كيف تطفّي أخطر لاعب\nبالحجز!',
    topCalloutTone: 'gold',
    topCalloutPopScale: 1,
    activeCaptionChunk: null,
    subtitleText: '',
  };
}
