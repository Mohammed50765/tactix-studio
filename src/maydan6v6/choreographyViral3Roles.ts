import {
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
  ViralExcuseLine,
  clamp01,
  easeInOutCubic,
  easeOutExpo,
  lerp,
} from './choreography';

export const VIRAL_3ROLES_SEED = 734219;
export const VIRAL_3ROLES_COLD_OPEN_SEC = 1.2;
export const VIRAL_3ROLES_TAIL_LOOP_SEC = 0.6;
export const VIRAL_3ROLES_FIXED_FPS = 60;
export const VIRAL_3ROLES_MIN_SEPARATION = 0.064;

export type ViralPitchFormat = '6v6' | '7v7';

export interface Viral3RolesEvalOptions {
  pitchFormat?: ViralPitchFormat;
  includeScene2?: boolean;
  tailDurationSec?: number;
}

export const VIRAL_3ROLES_PERSISTENT_BADGES = {
  topLeft: '⚽ قواعد الحجز',
  topRight: 'الحل في آخر 40 ثانية',
} as const;

export const VIRAL_3ROLES_CTA = {
  mainText: 'منشن حارس فريقك 😂👇',
  subText: '🔖 احفظه للسبت',
} as const;

interface SquadLayout {
  blueRoles: string[]; // ['GK', 'CB1', 'CB2', 'CM', 'W1', 'W2' / 'ST']
  redRoles: string[];  // ['RGK', 'RCB1', 'RCB2', 'RCM', 'R10', 'R9', ...]
}

function getSquadLayout(format: ViralPitchFormat): SquadLayout {
  if (format === '6v6') {
    // 6v6: GK (1) + 2 defenders (4 right, 5 left) + mid (6) + winger (11) + striker (9) = 6 per team (zero #10)
    return {
      blueRoles: ['GK', 'CB1', 'CB2', 'CM', 'LW', 'ST'],
      redRoles: ['RGK', 'RCB1', 'RCB2', 'RCM', 'R10', 'R9'],
    };
  }
  // 7v7: GK (1) + 6 field (2-2-2) = 7 per team
  return {
    blueRoles: ['GK', 'CB1', 'CB2', 'CM1', 'CM2', 'LW', 'ST'],
    redRoles: ['RGK', 'RCB1', 'RCB2', 'RCM', 'R10', 'RLW', 'R9'],
  };
}

function getViralBlueLabel(role: string, format: ViralPitchFormat): string {
  if (format === '6v6') {
    if (role === 'GK') return '1';
    if (role === 'CB2') return '4'; // Right defender (x ~ 0.68)
    if (role === 'CB1') return '5'; // Left defender (x ~ 0.32)
    if (role === 'CM') return '6';
    if (role === 'LW') return '11';
    if (role === 'ST') return '9';
  }
  return role === 'GK' ? 'GK#1' : role;
}

function getViralRedLabel(role: string, format: ViralPitchFormat): string {
  if (format === '6v6') {
    if (role === 'RGK') return '1';
    if (role === 'RCB1') return '4';
    if (role === 'RCB2') return '5';
    if (role === 'RCM') return '6';
    if (role === 'R10' || role === 'RLW') return '11';
    if (role === 'R9') return '9';
  }
  return role === 'R10' ? '#10' : role === 'R9' ? '#9' : role === 'RGK' ? 'GK' : '';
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

function subProgress(p: number, start: number, end: number): number {
  if (end <= start) return p >= end ? 1 : 0;
  return clamp01((p - start) / (end - start));
}

function buildBallTrail3D(
  evalPt: (u: number) => Coord3D,
  leg: number,
  steps = 8,
  stepDelta = 0.036
): Coord3D[] {
  if (leg <= 0.02 || leg >= 0.99) return [];
  const trail: Coord3D[] = [];
  for (let i = 1; i <= steps; i++) {
    trail.push(evalPt(Math.max(0, leg - i * stepDelta)));
  }
  return trail;
}

function buildSprintTrail(from: Coord, to: Coord, moveP: number, easeFn = easeInOutCubic): Coord[] {
  if (moveP <= 0.03 || moveP >= 0.98) return [];
  const trail: Coord[] = [];
  for (let i = 1; i <= 5; i++) {
    const u = Math.max(0, moveP - i * 0.045);
    trail.push(mixCoord(from, to, easeFn(u)));
  }
  return trail;
}

/**
 * Deterministic zero-overlap collision resolver for all player tokens.
 * Preserves aspect ratio scaling (WORLD_H = 1.56 * WORLD_W) and strictly enforces
 * >= minDist separation both within and between teams (no_overlap_between_teams=true).
 */
export function resolveZeroOverlapPositions<T extends { id: string; x: number; y: number }>(
  tokens: T[],
  minDist = VIRAL_3ROLES_MIN_SEPARATION,
  iterations = 8
): T[] {
  const out = tokens.map((t) => ({ ...t }));
  const yScale = 1.56;
  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i]!;
        const b = out[j]!;
        const dx = b.x - a.x;
        const dy = (b.y - a.y) * yScale;
        const dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          // Deterministic fallback direction from index order (seeded, zero Math.random)
          const angle = dist > 0.0001 ? Math.atan2(dy, dx) : ((i * 7 + j * 13) % 8) * (Math.PI / 4);
          const push = (minDist - dist) * 0.52;
          const px = Math.cos(angle) * push;
          const py = (Math.sin(angle) * push) / yScale;
          a.x = Math.max(0.05, Math.min(0.95, a.x - px));
          a.y = Math.max(0.03, Math.min(0.97, a.y - py));
          b.x = Math.max(0.05, Math.min(0.95, b.x + px));
          b.y = Math.max(0.03, Math.min(0.97, b.y + py));
        }
      }
    }
  }
  return out;
}

/**
 * Default deterministic schedule (38.0s with Scene 2; 30.0s fallback without Scene 2).
 */
export function buildDefaultViral3RolesSchedule(includeScene2 = true): SceneSchedule {
  if (includeScene2) {
    // 7 scenes: Scene 0 (1.2s) + Scene 1..Scene 6 (incl 0.6s tail at end) = 38.0s
    return {
      scenes: [
        { startSec: 0.0, endSec: 1.2 },   // Scene 0: Cold Open (no voice)
        { startSec: 1.2, endSec: 3.5 },   // Scene 1: Hook (VO_1)
        { startSec: 3.5, endSec: 8.0 },   // Scene 2: Excuses (VO_2)
        { startSec: 8.0, endSec: 18.0 },  // Scene 3: Magnet Chaos + GK Head (VO_3)
        { startSec: 18.0, endSec: 21.0 }, // Scene 4: Rewind (VO_4)
        { startSec: 21.0, endSec: 31.8 }, // Scene 5: 3-Role Solution (VO_5)
        { startSec: 31.8, endSec: 38.0 }, // Scene 6: Counter + CTA + 0.6s Loop Tail (VO_6)
      ],
      totalDurationSec: 38.0,
    };
  }
  // 30s fallback: Scene 2 deleted -> 6 scenes totaling 30.0s
  return {
    scenes: [
      { startSec: 0.0, endSec: 1.2 },   // Scene 0: Cold Open
      { startSec: 1.2, endSec: 3.3 },   // Scene 1: Hook (VO_1)
      { startSec: 3.3, endSec: 11.8 },  // Scene 3: Magnet Chaos + GK Head (VO_3)
      { startSec: 11.8, endSec: 14.3 }, // Scene 4: Rewind (VO_4)
      { startSec: 14.3, endSec: 24.4 }, // Scene 5: 3-Role Solution (VO_5)
      { startSec: 24.4, endSec: 30.0 }, // Scene 6: Counter + CTA + 0.6s Loop Tail (VO_6)
    ],
    totalDurationSec: 30.0,
  };
}

/**
 * Evaluates the Cold Open / Loop End state (shared identically between Scene 0 [0..0.3s]
 * and the final 0.6s loop tail for a seamless Instagram replay).
 */
function buildColdOpenSceneState(
  format: ViralPitchFormat,
  localSec: number,
  timeSec: number,
  totalDurationSec: number,
  subtitleText: string,
  activeCaptionChunk: KineticCaptionChunk | null,
  sceneIndex: number,
  localProgress: number
): MaydanFrameState {
  const layout = getSquadLayout(format);
  const cam: Camera3D = {
    pitchDeg: 57,
    yawDeg: -1.4,
    zoom: 0.96,
    panX: 0.5,
    panY: 0.52,
    shakeX: localSec < 0.12 ? Math.sin(localSec * 140) * 4 * (1 - localSec / 0.12) : 0,
    shakeY: localSec < 0.12 ? Math.cos(localSec * 120) * 3 * (1 - localSec / 0.12) : 0,
  };

  // Precomputed zero-overlap positions: GK stranded up pitch as "striker", ball inside empty bottom net
  const blueMap: Record<string, Coord> = {
    GK: { x: 0.64, y: 0.24 },
    CB1: { x: 0.64, y: 0.44 },
    CB2: { x: 0.74, y: 0.49 },
    CM: { x: 0.68, y: 0.38 },
    CM1: { x: 0.67, y: 0.38 },
    CM2: { x: 0.77, y: 0.42 },
    LW: { x: 0.58, y: 0.49 },
    ST: { x: 0.54, y: 0.36 },
  };
  const redMap: Record<string, Coord> = {
    RGK: { x: 0.50, y: 0.08 },
    RCB1: { x: 0.35, y: 0.24 },
    RCB2: { x: 0.62, y: 0.31 },
    RCM: { x: 0.48, y: 0.48 },
    R10: { x: 0.84, y: 0.45 },
    RLW: { x: 0.22, y: 0.55 },
    R9: { x: 0.50, y: 0.87 },
  };

  const rawTokens: TokenVisual[] = [
    ...layout.blueRoles.map((role) => {
      const pt = blueMap[role]!;
      const isGk = role === 'GK';
      return {
        id: `blue-${role}`,
        team: 'gold' as const,
        label: getViralBlueLabel(role, format),
        x: pt.x,
        y: pt.y,
        dangerLevel: 0,
        goldHalo: isGk ? 0.35 : 0.4,
        dangerRing: isGk ? 0.92 : 0,
        facingRad: Math.PI / 2,
        trail: [],
        opacity: 1,
        geometricShape: 'cylinder' as const,
      };
    }),
    ...layout.redRoles.map((role) => {
      const pt = redMap[role]!;
      return {
        id: `red-${role}`,
        team: 'opponent' as const,
        label: getViralRedLabel(role, format),
        x: pt.x,
        y: pt.y,
        dangerLevel: role === 'R9' ? 0.75 : 0.25,
        goldHalo: 0,
        dangerRing: role === 'R9' ? 0.7 : 0,
        facingRad: Math.PI / 2,
        trail: [],
        opacity: 1,
        geometricShape: 'cylinder' as const,
        metallicSlate: true,
      };
    }),
  ];
  const tokens = resolveZeroOverlapPositions(rawTokens);

  const flashOpacity = localSec < 0.08 ? 0.45 * (1 - localSec / 0.08) : 0;
  const popP = clamp01(localSec / 0.22);

  return {
    timeSec,
    totalDurationSec,
    progress01: clamp01(timeSec / Math.max(0.1, totalDurationSec)),
    sceneIndex,
    localProgress,
    topCallout: '',
    topCalloutTone: 'red',
    topCalloutPopScale: 1,
    subtitleText,
    activeCaptionChunk,
    textDirection: 'rtl',
    showGrass231Watermark: 0,
    camera: cam,
    cameraZoom: cam.zoom,
    cameraFocus: { x: cam.panX, y: cam.panY },
    freezeFrameStrength: 0.55,
    rewindEffectStrength: 0,
    goalFlashOpacity: 0,
    netRippleStrength: 0,
    netRippleBottomStrength: localSec < 0.6 ? 0.85 * (1 - localSec / 0.6) : 0.15,
    energyWallStrength: 0,
    energyWallPoints: [],
    spotlightConeStrength: 0,
    passPreviews: [],
    turfBadges: [
      {
        x: 0.64,
        y: 0.18,
        z: 0.06,
        text: 'GK?! 😂',
        tone: 'red',
        pulse: 0.7,
        opacity: 1,
      },
    ],
    tokens,
    ball: {
      x: 0.50,
      y: 0.992,
      z: 0.015,
      scale: 1.05,
      opacity: 1,
      isShot: false,
      trail: [],
    },
    lines: [],
    polygons: [],
    corridor: null,
    arrows: [],
    presetPitchType: '7v7',
    pitchTheme: 'tactical-turf',
    realisticSoccerBall: true,
    watermarkText: 'MAYDAN',
    watermarkOpacity: 0.72,
    reelsSafeBottom: true,
    cinematicBroadcastPolish: true,
    viralOverlay: {
      flashColor: 'red',
      flashOpacity,
      emptyGoalArrow: {
        from: { x: 0.30, y: 0.78 },
        to: { x: 0.48, y: 0.96 },
        opacity: 0.95,
      },
      kineticHeadline: {
        text: 'الحارس جا راس حربة 🤯',
        tone: 'white-red-shadow',
        animation: 'pop',
        animProgress: easeOutExpo(popP),
        microShake: localSec < 0.35 ? Math.sin(localSec * 68) * 3.5 : 0,
        yRatio: 0.24,
      },
      persistentBadges: VIRAL_3ROLES_PERSISTENT_BADGES,
    },
  };
}

/**
 * Evaluates a deterministic 60fps-ready frame for FC_AR_VIRAL_3ROLES_V1
 * supporting both 6v6 (2-1-2) and 7v7 (2-2-2) and 38s (all 7 scenes) or 30s fallback (no Scene 2).
 */
export function evaluateMaydanViral3RolesFrame(
  timeSec: number,
  beatEndsOrSchedule?: number[] | SceneSchedule,
  subtitleLines?: string[],
  options?: Viral3RolesEvalOptions
): MaydanFrameState {
  const format: ViralPitchFormat = options?.pitchFormat ?? '7v7';
  const includeScene2 = options?.includeScene2 ?? true;
  const tailDurationSec = options?.tailDurationSec ?? VIRAL_3ROLES_TAIL_LOOP_SEC;
  const defaultSched = buildDefaultViral3RolesSchedule(includeScene2);
  const schedule = beatEndsOrSchedule ?? defaultSched;
  const totalDurationSec = getTotalDuration(schedule);
  const t = Math.max(0, Math.min(totalDurationSec, timeSec));
  const win = resolveSceneWindow(t, schedule);

  // Map active window index onto logical scene key:
  // When includeScene2=true: [0:ColdOpen, 1:Hook, 2:Excuses, 3:Magnet+GK, 4:Rewind, 5:3Roles, 6:Counter+CTA]
  // When includeScene2=false: [0:ColdOpen, 1:Hook, 2:Magnet+GK, 3:Rewind, 4:3Roles, 5:Counter+CTA]
  const logicalScene =
    !includeScene2 && win.sceneIndex >= 2 ? win.sceneIndex + 1 : win.sceneIndex;

  const sceneSub = subtitleLines?.[win.sceneIndex] ?? '';
  // Scene 0 cold open has intentional voice silence (no kinetic caption chunk)
  const isInLoopTail = t >= Math.max(0, totalDurationSec - tailDurationSec) && win.sceneIndex === (includeScene2 ? 6 : 5);
  const activeCaptionChunk: KineticCaptionChunk | null =
    logicalScene === 0 || isInLoopTail || !sceneSub
      ? null
      : resolveActiveCaptionChunk(
          sceneSub,
          win.startSec,
          win.endSec,
          t,
          win.sceneIndex,
          win.localProgress,
          logicalScene === 1 || logicalScene === 2 || logicalScene === 3 ? 'red' : 'gold'
        );

  const layout = getSquadLayout(format);
  const p = win.localProgress;
  const sceneDur = Math.max(0.1, win.endSec - win.startSec);
  const localSec = p * sceneDur;

  // =========================================================================
  // SCENE 0 — Cold Open (0.0 -> 1.2s)
  // =========================================================================
  if (logicalScene === 0) {
    return buildColdOpenSceneState(
      format,
      localSec,
      t,
      totalDurationSec,
      sceneSub,
      null,
      win.sceneIndex,
      p
    );
  }

  // =========================================================================
  // SCENE 1 — The Hook (~2.3s): Smooth broadcast zoom toward GK#1 inside opponent box
  // =========================================================================
  if (logicalScene === 1) {
    const zEase = easeInOutCubic(p);
    const shakeDecay = localSec >= 0.08 && localSec <= 0.22 ? 1 - (localSec - 0.08) / 0.14 : 0;
    const cam: Camera3D = {
      pitchDeg: 57,
      yawDeg: lerp(-1.2, 1.5, zEase),
      zoom: lerp(0.96, 1.12, zEase),
      panX: 0.52,
      panY: lerp(0.48, 0.34, zEase),
      shakeX: shakeDecay > 0 ? Math.sin(localSec * 165) * 6 * shakeDecay : 0,
      shakeY: shakeDecay > 0 ? Math.cos(localSec * 145) * 5 * shakeDecay : 0,
    };

    const blueMap: Record<string, Coord> = {
      GK: { x: 0.53, y: 0.15 },
      CB1: { x: 0.34, y: 0.45 },
      CB2: { x: 0.68, y: 0.46 },
      CM: { x: 0.50, y: 0.36 },
      CM1: { x: 0.44, y: 0.36 },
      CM2: { x: 0.62, y: 0.37 },
      LW: { x: 0.20, y: 0.29 },
      ST: { x: 0.42, y: 0.19 },
    };
    const redMap: Record<string, Coord> = {
      RGK: { x: 0.50, y: 0.06 },
      RCB1: { x: 0.38, y: 0.16 },
      RCB2: { x: 0.66, y: 0.18 },
      RCM: { x: 0.52, y: 0.31 },
      R10: { x: 0.78, y: 0.35 },
      RLW: { x: 0.24, y: 0.42 },
      R9: { x: 0.50, y: 0.64 },
    };

    const pulseRing = 0.55 + 0.45 * Math.abs(Math.sin(p * Math.PI * 2.5));
    const rawTokens: TokenVisual[] = [
      ...layout.blueRoles.map((role) => {
        const pt = blueMap[role]!;
        const isGk = role === 'GK';
        return {
          id: `blue-${role}`,
          team: 'gold' as const,
          label: getViralBlueLabel(role, format),
          x: pt.x,
          y: pt.y,
          dangerLevel: 0,
          goldHalo: isGk ? 0.5 : 0.25,
          dangerRing: isGk ? pulseRing : 0,
          facingRad: -Math.PI / 2,
          trail: [],
          opacity: 1,
          geometricShape: 'cylinder' as const,
        };
      }),
      ...layout.redRoles.map((role) => {
        const pt = redMap[role]!;
        return {
          id: `red-${role}`,
          team: 'opponent' as const,
          label: getViralRedLabel(role, format),
          x: pt.x,
          y: pt.y,
          dangerLevel: 0.25,
          goldHalo: 0,
          dangerRing: 0,
          facingRad: Math.PI / 2,
          trail: [],
          opacity: 1,
          geometricShape: 'cylinder' as const,
          metallicSlate: true,
        };
      }),
    ];

    return {
      timeSec: t,
      totalDurationSec,
      progress01: clamp01(t / Math.max(0.1, totalDurationSec)),
      sceneIndex: win.sceneIndex,
      localProgress: p,
      topCallout: '',
      topCalloutTone: 'red',
      topCalloutPopScale: 1,
      subtitleText: sceneSub,
      activeCaptionChunk,
      textDirection: 'rtl',
      showGrass231Watermark: 0,
      camera: cam,
      cameraZoom: cam.zoom,
      cameraFocus: { x: cam.panX, y: cam.panY },
      freezeFrameStrength: 0.45,
      rewindEffectStrength: 0,
      goalFlashOpacity: 0,
      netRippleStrength: 0,
      energyWallStrength: 0,
      energyWallPoints: [],
      spotlightConeStrength: 0,
      passPreviews: [],
      turfBadges: [
        {
          x: 0.53,
          y: 0.085,
          z: 0.075,
          text: 'GK#1 داخل الصندوق! 🤯',
          tone: 'red',
          pulse: pulseRing,
          opacity: 1,
        },
      ],
      tokens: resolveZeroOverlapPositions(rawTokens),
      ball: { x: 0.51, y: 0.22, z: 0.014, scale: 1, opacity: 1, isShot: false, trail: [] },
      lines: [],
      polygons: [],
      corridor: null,
      arrows: [],
      presetPitchType: '7v7',
      pitchTheme: 'tactical-turf',
      realisticSoccerBall: true,
      watermarkText: 'MAYDAN',
      watermarkOpacity: 0.72,
      reelsSafeBottom: true,
      cinematicBroadcastPolish: true,
      viralOverlay: {
        kineticHeadline: {
          text: 'ليش دايماً بتخسروا بالحجز؟ 🤔',
          tone: 'white-red-shadow',
          animation: 'typewriter',
          animProgress: clamp01(p * 1.45),
          yRatio: 0.73,
        },
        persistentBadges: VIRAL_3ROLES_PERSISTENT_BADGES,
      },
    };
  }

  // =========================================================================
  // SCENE 2 — The Excuses (~4.5s, 3 quick hard cuts ~1.5s each)
  // =========================================================================
  if (logicalScene === 2) {
    const cutIdx = p < 0.333 ? 0 : p < 0.667 ? 1 : 2;
    const cutLocalP = cutIdx === 0 ? p / 0.333 : cutIdx === 1 ? (p - 0.333) / 0.334 : (p - 0.667) / 0.333;
    const shakeK = cutLocalP < 0.14 ? 1 - cutLocalP / 0.14 : 0;

    // 3 authentic broadcast stadium camera angles matching 3D engine framing
    const cam: Camera3D =
      cutIdx === 0
        ? {
            pitchDeg: 57,
            yawDeg: lerp(-1.8, 0.8, cutLocalP),
            zoom: lerp(0.94, 0.99, cutLocalP),
            panX: 0.5,
            panY: 0.52,
            shakeX: Math.sin(cutLocalP * 90) * 4 * shakeK,
            shakeY: Math.cos(cutLocalP * 85) * 3 * shakeK,
          }
        : cutIdx === 1
          ? {
              pitchDeg: 55,
              yawDeg: lerp(1.5, 3.0, cutLocalP),
              zoom: lerp(0.98, 1.04, cutLocalP),
              panX: 0.45,
              panY: 0.56,
              shakeX: Math.sin(cutLocalP * 95) * 4 * shakeK,
              shakeY: Math.cos(cutLocalP * 90) * 3 * shakeK,
            }
          : {
              pitchDeg: 57,
              yawDeg: lerp(-2.5, -1.0, cutLocalP),
              zoom: lerp(0.96, 1.02, cutLocalP),
              panX: 0.54,
              panY: 0.48,
              shakeX: Math.sin(cutLocalP * 92) * 4 * shakeK,
              shakeY: Math.cos(cutLocalP * 88) * 3 * shakeK,
            };

    // Animated warm-up / kick-off setup
    const blueStart: Record<string, Coord> = {
      GK: { x: 0.50, y: 0.90 },
      CB1: { x: 0.32, y: 0.72 },
      CB2: { x: 0.68, y: 0.72 },
      CM: { x: 0.50, y: 0.58 },
      CM1: { x: 0.40, y: 0.58 },
      CM2: { x: 0.60, y: 0.58 },
      LW: { x: 0.20, y: 0.46 },
      ST: { x: 0.52, y: 0.40 },
    };
    const blueEnd: Record<string, Coord> = {
      GK: { x: 0.50, y: 0.89 },
      CB1: { x: 0.36, y: 0.68 },
      CB2: { x: 0.66, y: 0.67 },
      CM: { x: 0.54, y: 0.54 },
      CM1: { x: 0.44, y: 0.54 },
      CM2: { x: 0.62, y: 0.52 },
      LW: { x: 0.25, y: 0.48 },
      ST: { x: 0.56, y: 0.42 },
    };
    const redBase: Record<string, Coord> = {
      RGK: { x: 0.50, y: 0.08 },
      RCB1: { x: 0.33, y: 0.24 },
      RCB2: { x: 0.67, y: 0.24 },
      RCM: { x: 0.50, y: 0.36 },
      R10: { x: 0.77, y: 0.40 },
      RLW: { x: 0.23, y: 0.40 },
      R9: { x: 0.50, y: 0.48 },
    };

    const rawTokens: TokenVisual[] = [
      ...layout.blueRoles.map((role) => {
        const pt = mixCoord(blueStart[role]!, blueEnd[role]!, easeInOutCubic(p));
        return {
          id: `blue-${role}`,
          team: 'gold' as const,
          label: getViralBlueLabel(role, format),
          x: pt.x,
          y: pt.y,
          dangerLevel: 0,
          goldHalo: 0.35,
          dangerRing: 0,
          facingRad: -Math.PI / 2,
          trail: [],
          opacity: 1,
          geometricShape: 'cylinder' as const,
        };
      }),
      ...layout.redRoles.map((role) => {
        const pt = {
          x: redBase[role]!.x + Math.sin(p * Math.PI * 2 + (role.length % 3)) * 0.015,
          y: redBase[role]!.y + Math.cos(p * Math.PI * 2) * 0.012,
        };
        return {
          id: `red-${role}`,
          team: 'opponent' as const,
          label: getViralRedLabel(role, format),
          x: pt.x,
          y: pt.y,
          dangerLevel: 0.2,
          goldHalo: 0,
          dangerRing: 0,
          facingRad: Math.PI / 2,
          trail: [],
          opacity: 1,
          geometricShape: 'cylinder' as const,
          metallicSlate: true,
        };
      }),
    ];

    const excuseTexts = [
      'العشب تعبان ❌',
      'البوط بيزحلق ❌',
      'الخصم كبار وألعب مننا ❌',
    ];
    const excuseLines: ViralExcuseLine[] = excuseTexts.map((txt, idx) => {
      const slotStart = idx / 3;
      const slotEnd = (idx + 1) / 3;
      const slotP = subProgress(p, slotStart, slotEnd);
      if (p < slotStart) {
        return { text: txt, appearProgress: 0, strikeProgress: 0 };
      }
      if (idx < cutIdx) {
        return { text: txt, appearProgress: 1, strikeProgress: 1 };
      }
      return {
        text: txt,
        appearProgress: clamp01(slotP / 0.25),
        strikeProgress: clamp01((slotP - 0.32) / 0.38),
      };
    });

    const ballPt = mixCoord({ x: 0.50, y: 0.48 }, { x: 0.74, y: 0.41 }, easeInOutCubic(p));

    return {
      timeSec: t,
      totalDurationSec,
      progress01: clamp01(t / Math.max(0.1, totalDurationSec)),
      sceneIndex: win.sceneIndex,
      localProgress: p,
      topCallout: '',
      topCalloutTone: 'red',
      topCalloutPopScale: 1,
      subtitleText: sceneSub,
      activeCaptionChunk,
      textDirection: 'rtl',
      showGrass231Watermark: 0,
      camera: cam,
      cameraZoom: cam.zoom,
      cameraFocus: { x: cam.panX, y: cam.panY },
      freezeFrameStrength: 0,
      rewindEffectStrength: 0,
      goalFlashOpacity: 0,
      netRippleStrength: 0,
      energyWallStrength: 0,
      energyWallPoints: [],
      spotlightConeStrength: 0,
      passPreviews: [],
      turfBadges: [],
      tokens: resolveZeroOverlapPositions(rawTokens),
      ball: { x: ballPt.x, y: ballPt.y, z: 0.01, scale: 1, opacity: 1, isShot: false, trail: [] },
      lines: [],
      polygons: [],
      corridor: null,
      arrows: [],
      presetPitchType: '7v7',
      pitchTheme: 'tactical-turf',
      realisticSoccerBall: true,
      watermarkText: 'MAYDAN',
      watermarkOpacity: 0.72,
      reelsSafeBottom: true,
      cinematicBroadcastPolish: true,
      viralOverlay: {
        excuseLines,
        persistentBadges: VIRAL_3ROLES_PERSISTENT_BADGES,
      },
    };
  }

  // =========================================================================
  // SCENE 3 — Magnet Chaos + GK Head + Lofted Long Ball + Open-Goal Tap-In
  // Sub-beats:
  //   3A (0.00..0.30): Magnet clump around Red #10 + crimson space void
  //   3B (0.30..0.78): Zoom Out + GK#1 sprints past halfway + RGB glitch + speed_ramp + lofted long ball
  //   3C (0.78..1.00): Red #9 finishes into empty goal + red flash + «المرمى فاضي ❌»
  // =========================================================================
  if (logicalScene === 3) {
    const is3A = p < 0.30;
    const is3B = p >= 0.30 && p < 0.78;
    const subP3A = clamp01(p / 0.30);
    const subP3B = clamp01((p - 0.30) / 0.48);
    const subP3C = clamp01((p - 0.78) / 0.22);

    // Speed ramp curve (0.4x slow-mo start ramping to 1.6x acceleration over 0.8s in 3B)
    const speedRampT =
      subP3B < 0.25
        ? subP3B * 0.45
        : 0.1125 + Math.pow((subP3B - 0.25) / 0.75, 1.35) * 0.8875;

    const red10Pos = is3A
      ? { x: 0.82, y: 0.46 }
      : is3B
        ? mixCoord({ x: 0.82, y: 0.46 }, { x: 0.76, y: 0.42 }, subP3B)
        : { x: 0.76, y: 0.42 };

    const red9Start: Coord = { x: 0.50, y: 0.54 };
    const red9Mid: Coord = { x: 0.52, y: 0.79 };
    const red9Goal: Coord = { x: 0.50, y: 0.87 };
    const red9Pos = is3A
      ? mixCoord({ x: 0.48, y: 0.48 }, red9Start, easeInOutCubic(subP3A))
      : is3B
        ? mixCoord(red9Start, red9Mid, easeInOutCubic(clamp01(speedRampT)))
        : mixCoord(red9Mid, red9Goal, easeOutExpo(subP3C));

    const gkStart: Coord = { x: 0.50, y: 0.90 };
    const gkStranded: Coord = { x: 0.64, y: 0.24 };
    const gkPos = is3A
      ? mixCoord(gkStart, { x: 0.52, y: 0.76 }, easeInOutCubic(subP3A))
      : is3B
        ? mixCoord({ x: 0.52, y: 0.76 }, gkStranded, easeInOutCubic(clamp01(speedRampT * 1.1)))
        : gkStranded;

    // All Blue outfielders clump tightly toward Red #10 like a magnet
    const blueOutStart: Record<string, Coord> = {
      CB1: { x: 0.36, y: 0.68 },
      CB2: { x: 0.66, y: 0.67 },
      CM: { x: 0.54, y: 0.54 },
      CM1: { x: 0.44, y: 0.54 },
      CM2: { x: 0.62, y: 0.52 },
      LW: { x: 0.25, y: 0.48 },
      ST: { x: 0.56, y: 0.42 },
    };
    const blueClumpTarget: Record<string, Coord> = {
      CB1: { x: 0.68, y: 0.53 },
      CB2: { x: 0.75, y: 0.52 },
      CM: { x: 0.71, y: 0.46 },
      CM1: { x: 0.70, y: 0.47 },
      CM2: { x: 0.76, y: 0.44 },
      LW: { x: 0.64, y: 0.48 },
      ST: { x: 0.74, y: 0.39 },
    };

    const redOthers: Record<string, Coord> = {
      RGK: { x: 0.50, y: 0.08 },
      RCB1: { x: 0.35, y: 0.24 },
      RCB2: { x: 0.62, y: 0.31 },
      RCM: { x: 0.48, y: 0.48 },
      RLW: { x: 0.22, y: 0.55 },
    };

    const magnetProgress = is3A ? easeInOutCubic(subP3A) : 1.0;
    const pulseMagnet = 0.5 + 0.5 * Math.sin(p * Math.PI * 10);

    const rawTokens: TokenVisual[] = [
      ...layout.blueRoles.map((role) => {
        if (role === 'GK') {
          return {
            id: 'blue-GK',
            team: 'gold' as const,
            label: getViralBlueLabel('GK', format),
            x: gkPos.x,
            y: gkPos.y,
            dangerLevel: 0,
            goldHalo: 0.25,
            dangerRing: is3B || !is3A ? 0.95 : 0,
            facingRad: -Math.PI / 2,
            trail: is3B ? buildSprintTrail({ x: 0.52, y: 0.76 }, gkStranded, speedRampT) : [],
            opacity: 1,
            geometricShape: 'cylinder' as const,
          };
        }
        const from = blueOutStart[role]!;
        const to = blueClumpTarget[role]!;
        const pt = mixCoord(from, to, magnetProgress);
        return {
          id: `blue-${role}`,
          team: 'gold' as const,
          label: getViralBlueLabel(role, format),
          x: pt.x,
          y: pt.y,
          dangerLevel: 0,
          goldHalo: 0.25,
          dangerRing: is3A ? 0.55 + 0.35 * pulseMagnet : 0,
          facingRad: Math.atan2(red10Pos.y - pt.y, red10Pos.x - pt.x),
          trail: is3A ? buildSprintTrail(from, to, subP3A) : [],
          opacity: 1,
          geometricShape: 'cylinder' as const,
        };
      }),
      ...layout.redRoles.map((role) => {
        const pt =
          role === 'R10' ? red10Pos : role === 'R9' ? red9Pos : redOthers[role]!;
        return {
          id: `red-${role}`,
          team: 'opponent' as const,
          label: getViralRedLabel(role, format),
          x: pt.x,
          y: pt.y,
          dangerLevel: role === 'R10' || role === 'R9' ? 0.75 : 0.25,
          goldHalo: 0,
          dangerRing: role === 'R10' && is3A ? 0.8 + 0.2 * pulseMagnet : role === 'R9' && !is3A ? 0.75 : 0,
          facingRad: role === 'R10' ? Math.PI * 0.75 : Math.PI / 2,
          trail: role === 'R9' && is3B ? buildSprintTrail(red9Start, red9Mid, speedRampT) : [],
          opacity: 1,
          geometricShape: 'cylinder' as const,
          metallicSlate: true,
        };
      }),
    ];

    // Lofted curved long ball in 3B (subP3B 0.34 -> 0.96) + tap-in in 3C
    const evalLoftBall = (u: number): Coord3D => {
      const xy = quadBezierCoord(red10Pos, { x: 0.34, y: 0.66 }, red9Mid, clamp01(u));
      const z = Math.sin(clamp01(u) * Math.PI) * 0.22; // Parabolic loft peak Z=0.22
      return { ...xy, z };
    };

    let ball: BallVisual;
    if (is3A) {
      ball = {
        x: red10Pos.x - 0.02,
        y: red10Pos.y + 0.015,
        z: 0.01,
        scale: 1,
        opacity: 1,
        isShot: false,
        trail: [],
      };
    } else if (is3B) {
      if (subP3B < 0.34) {
        ball = {
          x: red10Pos.x - 0.02,
          y: red10Pos.y + 0.015,
          z: 0.01,
          scale: 1,
          opacity: 1,
          isShot: false,
          trail: [],
        };
      } else {
        const leg = clamp01((subP3B - 0.34) / 0.62);
        const cur = evalLoftBall(leg);
        ball = {
          x: cur.x,
          y: cur.y,
          z: cur.z,
          scale: 1.06,
          opacity: 1,
          isShot: true,
          trail: buildBallTrail3D(evalLoftBall, leg, 9, 0.032),
        };
      }
    } else {
      const tapLeg = clamp01(subP3C / 0.45);
      const tapPt = mixCoord(red9Mid, { x: 0.5, y: 0.992 }, easeOutExpo(tapLeg));
      ball = {
        x: tapPt.x,
        y: tapPt.y,
        z: Math.sin(tapLeg * Math.PI) * 0.03,
        scale: 1.05,
        opacity: 1,
        isShot: tapLeg < 0.9,
        trail: tapLeg < 0.95 ? [ { ...red9Mid, z: 0.01 } ] : [],
      };
    }

    const cam: Camera3D = is3A
      ? {
          pitchDeg: 57,
          yawDeg: lerp(-0.8, 1.8, subP3A),
          zoom: lerp(0.95, 1.04, subP3A),
          panX: 0.55,
          panY: 0.50,
        }
      : is3B
        ? {
            pitchDeg: 57,
            yawDeg: lerp(1.5, -1.5, subP3B),
            zoom: lerp(1.04, 0.92, easeOutExpo(clamp01(subP3B * 1.4))),
            panX: lerp(0.54, 0.50, subP3B),
            panY: lerp(0.48, 0.52, subP3B),
          }
        : {
            pitchDeg: 56,
            yawDeg: -1.2,
            zoom: lerp(0.96, 1.06, subP3C),
            panX: 0.50,
            panY: 0.64,
          };

    // 1-frame RGB split glitch right at 3B transition (first ~80ms)
    const rgbGlitchStrength = is3B && subP3B < 0.08 ? 1 - subP3B / 0.08 : 0;
    // Motion blur streaks during the 0.8s speed ramp in 3B
    const motionBlurStrength = is3B && subP3B >= 0.15 && subP3B <= 0.65 ? 0.72 : 0;
    // Red flash at 3C open goal finish
    const redGoalFlash = !is3A && !is3B && subP3C >= 0.35 && subP3C <= 0.58
      ? 0.45 * (1 - (subP3C - 0.35) / 0.23)
      : 0;

    const zoneBoxes: TurfZoneBoxVisual[] = is3A
      ? [
          {
            xMin: 0.16,
            xMax: 0.56,
            yMin: 0.62,
            yMax: 0.88,
            tone: 'red',
            label: 'فراغ قاتل ⚠️',
            pulse: pulseMagnet,
            opacity: clamp01(subP3A * 1.6),
          },
        ]
      : [];

    const badges: TurfBadgeVisual[] = [];
    if (is3B || (!is3A && subP3C < 0.5)) {
      badges.push({
        x: gkPos.x,
        y: Math.max(0.06, gkPos.y - 0.055),
        z: 0.07,
        text: 'GK?! راس حربة؟ 😂',
        tone: 'red',
        pulse: 0.85,
        opacity: 1,
      });
    }

    const arrows: CurvedArrowVisual[] =
      is3B && subP3B >= 0.26
        ? [
            {
              points: [red10Pos, { x: 0.34, y: 0.66 }, red9Mid],
              color: 'red',
              progress: clamp01((subP3B - 0.26) / 0.4),
              opacity: 0.78,
              dashed: true,
            },
          ]
        : [];

    return {
      timeSec: t,
      totalDurationSec,
      progress01: clamp01(t / Math.max(0.1, totalDurationSec)),
      sceneIndex: win.sceneIndex,
      localProgress: p,
      topCallout: '',
      topCalloutTone: 'red',
      topCalloutPopScale: 1,
      subtitleText: sceneSub,
      activeCaptionChunk,
      textDirection: 'rtl',
      showGrass231Watermark: 0,
      camera: cam,
      cameraZoom: cam.zoom,
      cameraFocus: { x: cam.panX, y: cam.panY },
      freezeFrameStrength: !is3A && !is3B ? 0.45 : 0,
      rewindEffectStrength: 0,
      goalFlashOpacity: 0,
      netRippleStrength: 0,
      netRippleBottomStrength: !is3A && !is3B && subP3C > 0.35 ? 0.9 * (1 - (subP3C - 0.35) / 0.65) : 0,
      energyWallStrength: 0,
      energyWallPoints: [],
      spotlightConeStrength: 0,
      passPreviews: [],
      turfBadges: badges,
      zoneBoxes,
      tokens: resolveZeroOverlapPositions(rawTokens),
      ball,
      lines: [],
      polygons: [],
      corridor: null,
      arrows,
      presetPitchType: '7v7',
      pitchTheme: 'tactical-turf',
      realisticSoccerBall: true,
      watermarkText: 'MAYDAN',
      watermarkOpacity: 0.72,
      reelsSafeBottom: true,
      cinematicBroadcastPolish: true,
      viralOverlay: {
        rgbGlitchStrength,
        motionBlurStrength,
        flashColor: 'red',
        flashOpacity: redGoalFlash,
        kineticHeadline: is3A
          ? {
              text: 'فوضى المغناطيس 🧲',
              tone: 'red',
              animation: 'pop',
              animProgress: clamp01(subP3A / 0.28),
              yRatio: 0.19,
            }
          : is3B
            ? {
                text: 'الحارس طلع راس حربة! 🤯',
                tone: 'white-red-shadow',
                animation: 'pop',
                animProgress: clamp01(subP3B / 0.25),
                yRatio: 0.19,
              }
            : {
                text: 'المرمى فاضي ❌',
                tone: 'red',
                animation: 'slide_up',
                animProgress: clamp01(subP3C / 0.3),
                microShake: subP3C < 0.45 ? Math.sin(subP3C * 70) * 4 : 0,
                yRatio: 0.22,
              },
        persistentBadges: VIRAL_3ROLES_PERSISTENT_BADGES,
      },
    };
  }

  // =========================================================================
  // SCENE 4 — The Rewind (~3.0s): Smooth rewind to pre-chaos + color restore
  // =========================================================================
  if (logicalScene === 4) {
    const rev = easeInOutCubic(p);
    // Color restores cleanly over the final 22% of Scene 4
    const desaturateBlueShift = p < 0.78 ? 0.92 : Math.max(0, 0.92 * (1 - (p - 0.78) / 0.22));

    const cam: Camera3D = {
      pitchDeg: 57,
      yawDeg: lerp(-1.5, 0, rev),
      zoom: lerp(1.04, 0.94, rev),
      panX: 0.5,
      panY: lerp(0.60, 0.52, rev),
    };

    const chaosBlue: Record<string, Coord> = {
      GK: { x: 0.64, y: 0.24 },
      CB1: { x: 0.68, y: 0.53 },
      CB2: { x: 0.75, y: 0.52 },
      CM: { x: 0.71, y: 0.46 },
      CM1: { x: 0.70, y: 0.47 },
      CM2: { x: 0.76, y: 0.44 },
      LW: { x: 0.64, y: 0.48 },
      ST: { x: 0.74, y: 0.39 },
    };
    const neutralBlue: Record<string, Coord> = {
      GK: { x: 0.50, y: 0.91 },
      CB1: { x: 0.46, y: 0.68 },
      CB2: { x: 0.62, y: 0.64 },
      CM: { x: 0.56, y: 0.54 },
      CM1: { x: 0.54, y: 0.55 },
      CM2: { x: 0.66, y: 0.50 },
      LW: { x: 0.36, y: 0.56 },
      ST: { x: 0.52, y: 0.42 },
    };

    const chaosRed: Record<string, Coord> = {
      RGK: { x: 0.50, y: 0.08 },
      RCB1: { x: 0.35, y: 0.24 },
      RCB2: { x: 0.62, y: 0.31 },
      RCM: { x: 0.48, y: 0.48 },
      R10: { x: 0.76, y: 0.42 },
      RLW: { x: 0.22, y: 0.55 },
      R9: { x: 0.50, y: 0.87 },
    };
    const neutralRed: Record<string, Coord> = {
      RGK: { x: 0.50, y: 0.08 },
      RCB1: { x: 0.34, y: 0.22 },
      RCB2: { x: 0.66, y: 0.22 },
      RCM: { x: 0.50, y: 0.34 },
      R10: { x: 0.80, y: 0.46 },
      RLW: { x: 0.22, y: 0.44 },
      R9: { x: 0.50, y: 0.58 },
    };

    const rawTokens: TokenVisual[] = [
      ...layout.blueRoles.map((role) => {
        const pt = mixCoord(chaosBlue[role]!, neutralBlue[role]!, rev);
        return {
          id: `blue-${role}`,
          team: 'gold' as const,
          label: getViralBlueLabel(role, format),
          x: pt.x,
          y: pt.y,
          dangerLevel: 0,
          goldHalo: 0.3,
          dangerRing: 0,
          facingRad: -Math.PI / 2,
          trail: buildSprintTrail(chaosBlue[role]!, neutralBlue[role]!, rev),
          opacity: 1,
          geometricShape: 'cylinder' as const,
        };
      }),
      ...layout.redRoles.map((role) => {
        const pt = mixCoord(chaosRed[role]!, neutralRed[role]!, rev);
        return {
          id: `red-${role}`,
          team: 'opponent' as const,
          label: getViralRedLabel(role, format),
          x: pt.x,
          y: pt.y,
          dangerLevel: 0.2,
          goldHalo: 0,
          dangerRing: 0,
          facingRad: Math.PI / 2,
          trail: [],
          opacity: 1,
          geometricShape: 'cylinder' as const,
          metallicSlate: true,
        };
      }),
    ];

    const ballPt = mixCoord({ x: 0.50, y: 0.98 }, { x: 0.78, y: 0.46 }, rev);
    const revSecs = Math.max(0, Math.round((1 - rev) * 9.5 * 10) / 10);
    const revInt = Math.floor(revSecs);
    const revFrames = Math.floor((revSecs - revInt) * 60);
    const rewindTimecode = `⏪ 00:${String(revInt).padStart(2, '0')}:${String(revFrames).padStart(2, '0')}`;

    return {
      timeSec: t,
      totalDurationSec,
      progress01: clamp01(t / Math.max(0.1, totalDurationSec)),
      sceneIndex: win.sceneIndex,
      localProgress: p,
      topCallout: '',
      topCalloutTone: 'gold',
      topCalloutPopScale: 1,
      subtitleText: sceneSub,
      activeCaptionChunk,
      textDirection: 'rtl',
      showGrass231Watermark: 0,
      camera: cam,
      cameraZoom: cam.zoom,
      cameraFocus: { x: cam.panX, y: cam.panY },
      freezeFrameStrength: 0,
      rewindEffectStrength: p < 0.82 ? 0.9 : 0.9 * (1 - (p - 0.82) / 0.18),
      goalFlashOpacity: 0,
      netRippleStrength: 0,
      energyWallStrength: 0,
      energyWallPoints: [],
      spotlightConeStrength: 0,
      passPreviews: [],
      turfBadges: [],
      tokens: resolveZeroOverlapPositions(rawTokens),
      ball: { x: ballPt.x, y: ballPt.y, z: 0.014, scale: 1, opacity: 1, isShot: false, trail: [] },
      lines: [],
      polygons: [],
      corridor: null,
      arrows: [],
      presetPitchType: '7v7',
      pitchTheme: 'tactical-turf',
      realisticSoccerBall: true,
      watermarkText: 'MAYDAN',
      watermarkOpacity: 0.72,
      reelsSafeBottom: true,
      cinematicBroadcastPolish: true,
      viralOverlay: {
        desaturateBlueShift,
        rewindTimecode,
        kineticHeadline: {
          text: '⏪ ارجع بالزمن',
          tone: 'gold',
          animation: 'slide_up',
          animProgress: clamp01(p / 0.25),
          yRatio: 0.19,
        },
        persistentBadges: VIRAL_3ROLES_PERSISTENT_BADGES,
      },
    };
  }

  // =========================================================================
  // SCENE 5 — Solution: 3-Role Rule (~10.8s, 4 beats + clean interception end)
  //   Beat 1 (0.00..0.27): 1. ضغط — 1 Blue presses Red #10
  //   Beat 2 (0.27..0.53): 2. تغطية — 2nd Blue at 45 deg cover + cover-shadow triangle
  //   Beat 3 (0.53..0.77): 3. إغلاق الزوايا — compact block + green passing lane cut lines
  //   Beat 4 (0.77..0.89): ✅ الحارس بمرماه — GK anchored in box w/ glowing green shield
  //   Evidence (0.89..1.00): Red #10 forced pass intercepted cleanly + freeze frame + «انقطعت بنظافة ✅»
  // =========================================================================
  if (logicalScene === 5) {
    const isB1 = p < 0.27;
    const isB2 = p >= 0.27 && p < 0.53;
    const isB3 = p >= 0.53 && p < 0.77;
    const isB4 = p >= 0.77 && p < 0.89;
    const isEv = p >= 0.89;

    const pB1 = subProgress(p, 0, 0.27);
    const pB2 = subProgress(p, 0.27, 0.53);
    const pB3 = subProgress(p, 0.53, 0.77);
    const pB4 = subProgress(p, 0.77, 0.89);
    const pEv = subProgress(p, 0.89, 1.0);

    // Target disciplined positions
    const red10Pt: Coord = { x: 0.80, y: 0.46 };
    const presserTarget: Coord = { x: 0.72, y: 0.49 }; // CB2 (Role 1: Press)
    const coverTarget: Coord = { x: 0.59, y: 0.62 };   // CM (Role 2: 45 deg cover behind presser)
    const laneCloser1: Coord = { x: 0.46, y: 0.67 };   // CB1 (Role 3: Compact lane cut)
    const laneCloser2: Coord = { x: 0.42, y: 0.54 };   // LW (Role 3: Mid lane cut)
    const laneCloser3: Coord = { x: 0.56, y: 0.45 };   // ST (Role 3: Cut back pass)
    const laneCloserCM1: Coord = { x: 0.49, y: 0.56 }; // CM1 in 7v7

    const blueCurr: Record<string, Coord> = {
      GK: { x: 0.50, y: 0.91 },
      CB2: mixCoord({ x: 0.62, y: 0.64 }, presserTarget, easeInOutCubic(isB1 ? pB1 : 1)),
      CM: mixCoord({ x: 0.56, y: 0.54 }, coverTarget, easeInOutCubic(isB1 ? 0 : isB2 ? pB2 : 1)),
      CM2: mixCoord({ x: 0.66, y: 0.50 }, coverTarget, easeInOutCubic(isB1 ? 0 : isB2 ? pB2 : 1)),
      CB1: mixCoord({ x: 0.46, y: 0.68 }, laneCloser1, easeInOutCubic(p < 0.53 ? 0 : isB3 ? pB3 : 1)),
      LW: mixCoord({ x: 0.36, y: 0.56 }, laneCloser2, easeInOutCubic(p < 0.53 ? 0 : isB3 ? pB3 : 1)),
      ST: mixCoord({ x: 0.52, y: 0.42 }, laneCloser3, easeInOutCubic(p < 0.53 ? 0 : isB3 ? pB3 : 1)),
      CM1: mixCoord({ x: 0.54, y: 0.55 }, laneCloserCM1, easeInOutCubic(p < 0.53 ? 0 : isB3 ? pB3 : 1)),
    };
    // Note: For 7v7 avoid double-mapping coverTarget on both CM and CM2; keep CM2 slightly offset for zero overlap
    if (format === '7v7') {
      blueCurr.CM2 = mixCoord({ x: 0.64, y: 0.52 }, { x: 0.58, y: 0.63 }, easeInOutCubic(isB1 ? 0 : isB2 ? pB2 : 1));
    }

    const redCurr: Record<string, Coord> = {
      RGK: { x: 0.50, y: 0.08 },
      RCB1: { x: 0.34, y: 0.22 },
      RCB2: { x: 0.66, y: 0.22 },
      RCM: { x: 0.50, y: 0.36 },
      R10: red10Pt,
      RLW: { x: 0.24, y: 0.44 },
      R9: { x: 0.50, y: 0.60 },
    };

    const rawTokens: TokenVisual[] = [
      ...layout.blueRoles.map((role) => {
        const pt = blueCurr[role]!;
        const isPresser = role === 'CB2';
        const isCover = format === '7v7' ? role === 'CM2' : role === 'CM';
        const isGk = role === 'GK';
        return {
          id: `blue-${role}`,
          team: 'gold' as const,
          label: getViralBlueLabel(role, format),
          x: pt.x,
          y: pt.y,
          dangerLevel: 0,
          goldHalo: isPresser || isCover ? 0.75 : 0.35,
          dangerRing: isPresser && isB1 ? 0.85 : 0,
          emeraldHalo:
            (isGk && (isB4 || isEv)) || (!isB1 && !isGk && !isPresser && p >= 0.53) ? 0.92 : 0,
          facingRad: Math.atan2(red10Pt.y - pt.y, red10Pt.x - pt.x),
          trail: [],
          opacity: 1,
          geometricShape: 'cylinder' as const,
        };
      }),
      ...layout.redRoles.map((role) => {
        const pt = redCurr[role]!;
        return {
          id: `red-${role}`,
          team: 'opponent' as const,
          label: getViralRedLabel(role, format),
          x: pt.x,
          y: pt.y,
          dangerLevel: role === 'R10' ? 0.55 : 0.2,
          goldHalo: 0,
          dangerRing: 0,
          facingRad: Math.PI / 2,
          trail: [],
          opacity: 1,
          geometricShape: 'cylinder' as const,
          metallicSlate: true,
        };
      }),
    ];

    // Cover-shadow triangle in Beat 2+
    const polygons: PolygonOverlay[] =
      p >= 0.27
        ? [
            {
              points: [
                blueCurr.CB2!,
                coverTarget,
                { x: 0.50, y: 0.61 },
              ],
              fill: 'rgba(245, 183, 0, 0.20)',
              stroke: 'rgba(245, 183, 0, 0.85)',
              opacity: isB2 ? clamp01(pB2 * 1.8) : 0.78,
            },
          ]
        : [];

    // Green dashed passing-lane cut lines in Beat 3+
    const lines: DashedLineVisual[] =
      p >= 0.53
        ? [
            {
              from: red10Pt,
              to: { x: 0.54, y: 0.58 },
              color: 'emerald',
              dashed: true,
              width: 3.4,
              opacity: 0.9,
              progress: isB3 ? clamp01(pB3 * 1.6) : 1,
            },
            {
              from: laneCloser1,
              to: laneCloser2,
              color: 'emerald',
              dashed: true,
              width: 3.0,
              opacity: 0.85,
              progress: isB3 ? clamp01(pB3 * 1.6) : 1,
            },
          ]
        : [];

    // Shield arc on Blue GK#1 in Beat 4+
    const shieldArc: ShieldArcVisual | null =
      p >= 0.77
        ? {
            x: blueCurr.GK!.x,
            y: blueCurr.GK!.y,
            facingRad: -Math.PI / 2,
            radius: 0.095,
            opacity: isB4 ? clamp01(pB4 * 2) : 1,
            color: 'emerald',
          }
        : null;

    // Interception ball path in Evidence sub-beat
    const interceptTarget = format === '7v7' ? blueCurr.CM1! : blueCurr.CM!;
    const evBall = isEv
      ? mixCoord(red10Pt, interceptTarget, clamp01(pEv * 1.5))
      : { x: red10Pt.x - 0.02, y: red10Pt.y + 0.01 };

    const cam: Camera3D = isB1
      ? { pitchDeg: 57, yawDeg: lerp(-1.5, 0.5, pB1), zoom: lerp(0.94, 1.01, pB1), panX: 0.54, panY: 0.52 }
      : isB2
        ? { pitchDeg: 57, yawDeg: 1.2, zoom: 1.02, panX: 0.53, panY: 0.53 }
        : isB3
          ? { pitchDeg: 57, yawDeg: 0, zoom: 0.94, panX: 0.51, panY: 0.52 }
          : isB4
            ? { pitchDeg: 57, yawDeg: -1.0, zoom: 1.0, panX: 0.50, panY: 0.62 }
            : { pitchDeg: 57, yawDeg: 1.2, zoom: 1.02, panX: 0.52, panY: 0.52 };

    const badges: TurfBadgeVisual[] = [];
    if (isB1) {
      badges.push({ x: blueCurr.CB2!.x, y: blueCurr.CB2!.y - 0.055, z: 0.06, text: '1. ضغط 🔥', tone: 'gold', pulse: 0.8, opacity: 1 });
    } else if (isB2) {
      badges.push({ x: coverTarget.x, y: coverTarget.y - 0.055, z: 0.06, text: '2. تغطية 45°', tone: 'gold', pulse: 0.75, opacity: 1 });
    } else if (isB3) {
      badges.push({ x: laneCloser2.x, y: laneCloser2.y - 0.055, z: 0.06, text: '3. إغلاق الزوايا 🔒', tone: 'emerald', pulse: 0.8, opacity: 1 });
    } else if (isB4) {
      badges.push({ x: blueCurr.GK!.x, y: blueCurr.GK!.y - 0.07, z: 0.06, text: '✅ الحارس بمرماه', tone: 'emerald', pulse: 0.9, opacity: 1 });
    } else {
      badges.push({ x: interceptTarget.x, y: interceptTarget.y - 0.06, z: 0.065, text: 'انقطعت بنظافة ✅', tone: 'emerald', pulse: 1, opacity: 1 });
    }

    const headlineText = isB1
      ? '1. ضغط واحد بس 🔥'
      : isB2
        ? '2. تغطية بزاوية 45° 🛡️'
        : isB3
          ? '3. إغلاق زوايا التمرير 🔒'
          : isB4
            ? '✅ الحارس يثبت بمرماه'
            : 'انقطعت بنظافة ✅';

    return {
      timeSec: t,
      totalDurationSec,
      progress01: clamp01(t / Math.max(0.1, totalDurationSec)),
      sceneIndex: win.sceneIndex,
      localProgress: p,
      topCallout: '',
      topCalloutTone: isB1 || isB2 ? 'gold' : 'emerald',
      topCalloutPopScale: 1,
      subtitleText: sceneSub,
      activeCaptionChunk,
      textDirection: 'rtl',
      showGrass231Watermark: 0,
      camera: cam,
      cameraZoom: cam.zoom,
      cameraFocus: { x: cam.panX, y: cam.panY },
      freezeFrameStrength: isEv && pEv > 0.55 ? 0.65 : 0,
      rewindEffectStrength: 0,
      goalFlashOpacity: isEv && pEv > 0.6 ? 0.38 : 0,
      netRippleStrength: 0,
      energyWallStrength: 0,
      energyWallPoints: [],
      spotlightConeStrength: 0,
      passPreviews: [],
      turfBadges: badges,
      tokens: resolveZeroOverlapPositions(rawTokens),
      ball: { x: evBall.x, y: evBall.y, z: 0.014, scale: 1, opacity: 1, isShot: false, trail: [] },
      lines,
      polygons,
      corridor: null,
      arrows: [],
      shieldArc,
      presetPitchType: '7v7',
      pitchTheme: 'tactical-turf',
      realisticSoccerBall: true,
      watermarkText: 'MAYDAN',
      watermarkOpacity: 0.72,
      reelsSafeBottom: true,
      cinematicBroadcastPolish: true,
      viralOverlay: {
        kineticHeadline: {
          text: headlineText,
          tone: isB1 || isB2 ? 'gold' : 'emerald',
          animation: 'pop',
          animProgress: 1,
          yRatio: 0.19,
        },
        persistentBadges: VIRAL_3ROLES_PERSISTENT_BADGES,
      },
    };
  }

  // =========================================================================
  // SCENE 6 — Counter-Attack + Closing CTA + 0.6s Loop Tail
  // =========================================================================
  // If we entered the final tailDurationSec (0.6s loop point), hard-cut to exact SCENE 0
  // freeze-frame visual composition so IG loop replay matches first 0.3s seamlessly!
  if (isInLoopTail) {
    const tailLocalSec = t - (totalDurationSec - tailDurationSec);
    return buildColdOpenSceneState(
      format,
      tailLocalSec,
      t,
      totalDurationSec,
      '',
      null,
      win.sceneIndex,
      p
    );
  }

  // Action counter-attack (first 48% of Scene 6) -> CTA celebration lock
  const actionSpanEnd = Math.max(0.55, (sceneDur - tailDurationSec) / sceneDur);
  const atkP = clamp01(p / 0.46);
  const shotP = subProgress(p, 0.36, 0.50);
  const ctaP = subProgress(p, 0.44, actionSpanEnd);

  const blueStart6: Record<string, Coord> = {
    GK: { x: 0.50, y: 0.91 },
    CB1: { x: 0.46, y: 0.67 },
    CB2: { x: 0.72, y: 0.49 },
    CM: { x: 0.59, y: 0.62 },
    CM1: { x: 0.49, y: 0.56 },
    CM2: { x: 0.58, y: 0.63 },
    LW: { x: 0.42, y: 0.54 },
    ST: { x: 0.56, y: 0.45 },
  };
  const blueEnd6: Record<string, Coord> = {
    GK: { x: 0.50, y: 0.89 },
    CB1: { x: 0.46, y: 0.55 },
    CB2: { x: 0.70, y: 0.38 },
    CM: { x: 0.58, y: 0.35 },
    CM1: { x: 0.47, y: 0.36 },
    CM2: { x: 0.60, y: 0.39 },
    LW: { x: 0.28, y: 0.22 },
    ST: { x: 0.52, y: 0.14 },
  };
  const redCounter: Record<string, Coord> = {
    RGK: { x: 0.50, y: 0.05 },
    RCB1: { x: 0.34, y: 0.24 },
    RCB2: { x: 0.66, y: 0.24 },
    RCM: { x: 0.52, y: 0.39 },
    R10: { x: 0.78, y: 0.48 },
    RLW: { x: 0.24, y: 0.46 },
    R9: { x: 0.52, y: 0.62 },
  };

  const rawTokens6: TokenVisual[] = [
    ...layout.blueRoles.map((role) => {
      const pt = mixCoord(blueStart6[role]!, blueEnd6[role]!, easeInOutCubic(atkP));
      return {
        id: `blue-${role}`,
        team: 'gold' as const,
        label: getViralBlueLabel(role, format),
        x: pt.x,
        y: pt.y,
        dangerLevel: 0,
        goldHalo: role === 'ST' ? 0.9 : 0.45,
        dangerRing: 0,
        emeraldHalo: role === 'GK' ? 0.85 : 0,
        facingRad: -Math.PI / 2,
        trail: role === 'ST' || role === 'LW' ? buildSprintTrail(blueStart6[role]!, blueEnd6[role]!, atkP) : [],
        opacity: 1,
        geometricShape: 'cylinder' as const,
      };
    }),
    ...layout.redRoles.map((role) => {
      const pt = redCounter[role]!;
      return {
        id: `red-${role}`,
        team: 'opponent' as const,
        label: getViralRedLabel(role, format),
        x: pt.x,
        y: pt.y,
        dangerLevel: 0.2,
        goldHalo: 0,
        dangerRing: 0,
        facingRad: Math.PI / 2,
        trail: [],
        opacity: 1,
        geometricShape: 'cylinder' as const,
        metallicSlate: true,
      };
    }),
  ];

  // Quick counter-attack pass -> striker curved finish into top goal net
  const cmAnchor = format === '7v7' ? mixCoord(blueStart6.CM1!, blueEnd6.CM1!, easeInOutCubic(atkP)) : mixCoord(blueStart6.CM!, blueEnd6.CM!, easeInOutCubic(atkP));
  const stPos = mixCoord(blueStart6.ST!, blueEnd6.ST!, easeInOutCubic(atkP));
  let ball6: BallVisual;
  if (p < 0.36) {
    const passLeg = clamp01(p / 0.36);
    const pt = mixCoord(cmAnchor, stPos, easeInOutCubic(passLeg));
    ball6 = { x: pt.x, y: pt.y, z: Math.sin(passLeg * Math.PI) * 0.03, scale: 1, opacity: 1, isShot: false, trail: [] };
  } else {
    const evalShot = (u: number): Coord3D => {
      const xy = quadBezierCoord(stPos, { x: 0.44, y: 0.08 }, { x: 0.49, y: 0.008 }, clamp01(u));
      return { ...xy, z: Math.sin(clamp01(u) * Math.PI) * 0.055 };
    };
    const pt = evalShot(shotP);
    ball6 = {
      x: pt.x,
      y: pt.y,
      z: pt.z,
      scale: 1.05,
      opacity: 1,
      isShot: shotP < 0.95,
      trail: buildBallTrail3D(evalShot, shotP, 7, 0.04),
    };
  }

  const cam6: Camera3D = {
    pitchDeg: 57,
    yawDeg: lerp(1.2, -1.2, easeInOutCubic(atkP)),
    zoom: lerp(0.94, 1.04, easeInOutCubic(atkP)),
    panX: 0.50,
    panY: lerp(0.54, 0.44, easeInOutCubic(atkP)),
  };

  const greenGoalFlash = p >= 0.47 && p <= 0.62 ? 0.42 * (1 - (p - 0.47) / 0.15) : 0;

  return {
    timeSec: t,
    totalDurationSec,
    progress01: clamp01(t / Math.max(0.1, totalDurationSec)),
    sceneIndex: win.sceneIndex,
    localProgress: p,
    topCallout: '',
    topCalloutTone: 'emerald',
    topCalloutPopScale: 1,
    subtitleText: sceneSub,
    activeCaptionChunk,
    textDirection: 'rtl',
    showGrass231Watermark: 0,
    camera: cam6,
    cameraZoom: cam6.zoom,
    cameraFocus: { x: cam6.panX, y: cam6.panY },
    freezeFrameStrength: 0,
    rewindEffectStrength: 0,
    goalFlashOpacity: p >= 0.47 ? Math.max(0, 0.72 * (1 - (p - 0.47) * 2)) : 0,
    netRippleStrength: p >= 0.47 ? Math.max(0, 0.95 * (1 - (p - 0.47) * 1.4)) : 0,
    energyWallStrength: 0,
    energyWallPoints: [],
    spotlightConeStrength: 0,
    passPreviews: [],
    turfBadges: [],
    tokens: resolveZeroOverlapPositions(rawTokens6),
    ball: ball6,
    lines: [],
    polygons: [],
    corridor: null,
    arrows: [
      {
        points: [cmAnchor, stPos, { x: 0.49, y: 0.02 }],
        color: 'emerald',
        progress: clamp01(atkP * 1.3),
        opacity: 0.78,
        dashed: false,
      },
    ],
    presetPitchType: '7v7',
    pitchTheme: 'tactical-turf',
    realisticSoccerBall: true,
    watermarkText: 'MAYDAN',
    watermarkOpacity: 0.75,
    reelsSafeBottom: true,
    cinematicBroadcastPolish: true,
    viralOverlay: {
      flashColor: 'green',
      flashOpacity: greenGoalFlash,
      persistentBadges: VIRAL_3ROLES_PERSISTENT_BADGES,
      ctaStack:
        ctaP > 0.02
          ? {
              opacity: clamp01(ctaP * 2.5),
              mainText: VIRAL_3ROLES_CTA.mainText,
              subText: VIRAL_3ROLES_CTA.subText,
            }
          : undefined,
    },
  };
}

/**
 * Thumbnail / Cover Frame (1080x1920): exact Cold Open Scene 0 freeze-frame
 * with empty goal arrow, GK stranded as striker, and «الحارس جا راس حربة 🤯».
 */
export function evaluateViral3RolesCoverFrame(
  pitchFormat: ViralPitchFormat = '7v7'
): MaydanFrameState {
  return buildColdOpenSceneState(pitchFormat, 0.16, 0.16, 38.0, '', null, 0, 0.13);
}
