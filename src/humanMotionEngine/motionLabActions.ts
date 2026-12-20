import { FootballActionType, FootballOneShotState, MAYDAN_3D_PITCH_BOUNDS, PitchZoneBounds } from './types';

export type MotionLabActionGroup = 'attack' | 'aerial' | 'defense' | 'goalkeeper';
export type MotionLabProvenance = 'mocap' | 'hybrid' | 'procedural';
export type IncomingBallKind = 'ground' | 'high' | 'shot-left' | 'shot-right' | 'low-center';

export interface MotionLabActionSpec {
  id: FootballOneShotState;
  group: MotionLabActionGroup;
  labelAr: string;
  labelEn: string;
  provenance: MotionLabProvenance;
  ballActionType: FootballActionType;
  powerMps: number;
  loftMps: number;
  curveSpin: number;
  incomingBall: IncomingBallKind | null;
  releasesBothFeet: boolean;
}

/**
 * Single authoritative descriptor list for interactive Motion Lab actions.
 * Provenance labels are strictly honest: CMU/UAL optical/authored clips vs procedural overlays.
 */
export const MOTION_LAB_ACTIONS: readonly MotionLabActionSpec[] = [
  {
    id: 'pass',
    group: 'attack',
    labelAr: 'تمريرة',
    labelEn: 'Pass',
    provenance: 'mocap',
    ballActionType: 'pass',
    powerMps: 13.5,
    loftMps: 0.35,
    curveSpin: 0,
    incomingBall: null,
    releasesBothFeet: false,
  },
  {
    id: 'kick',
    group: 'attack',
    labelAr: 'تسديد',
    labelEn: 'Shoot',
    provenance: 'mocap',
    ballActionType: 'shoot',
    powerMps: 21.5,
    loftMps: 3.5,
    curveSpin: 1.8,
    incomingBall: null,
    releasesBothFeet: false,
  },
  {
    id: 'receive',
    group: 'attack',
    labelAr: 'استلام',
    labelEn: 'Receive / Trap',
    provenance: 'hybrid',
    ballActionType: 'receive',
    powerMps: 0,
    loftMps: 0,
    curveSpin: 0,
    incomingBall: 'ground',
    releasesBothFeet: false,
  },
  {
    id: 'header',
    group: 'aerial',
    labelAr: 'ضربة رأسية',
    labelEn: 'Header',
    provenance: 'procedural',
    ballActionType: 'header',
    powerMps: 12.2,
    loftMps: 3.8,
    curveSpin: 0,
    incomingBall: 'high',
    releasesBothFeet: true,
  },
  {
    id: 'defender_block',
    group: 'defense',
    labelAr: 'صد دفاعي',
    labelEn: 'Block',
    provenance: 'procedural',
    ballActionType: 'deflect',
    powerMps: 6.0,
    loftMps: 1.4,
    curveSpin: 0,
    incomingBall: 'low-center',
    releasesBothFeet: false,
  },
  {
    id: 'defender_intercept',
    group: 'defense',
    labelAr: 'اعتراض',
    labelEn: 'Intercept',
    provenance: 'procedural',
    ballActionType: 'intercept',
    powerMps: 0,
    loftMps: 0,
    curveSpin: 0,
    incomingBall: 'ground',
    releasesBothFeet: false,
  },
  {
    id: 'defender_clear',
    group: 'defense',
    labelAr: 'تشتيت',
    labelEn: 'Clearance',
    provenance: 'procedural',
    ballActionType: 'clear',
    powerMps: 18.0,
    loftMps: 6.2,
    curveSpin: 0,
    incomingBall: null,
    releasesBothFeet: false,
  },
  {
    id: 'defender_tackle_left',
    group: 'defense',
    labelAr: 'تدخل يسار',
    labelEn: 'Tackle L',
    provenance: 'procedural',
    ballActionType: 'intercept',
    powerMps: 0,
    loftMps: 0,
    curveSpin: 0,
    incomingBall: 'shot-left',
    releasesBothFeet: true,
  },
  {
    id: 'defender_tackle_right',
    group: 'defense',
    labelAr: 'تدخل يمين',
    labelEn: 'Tackle R',
    provenance: 'procedural',
    ballActionType: 'intercept',
    powerMps: 0,
    loftMps: 0,
    curveSpin: 0,
    incomingBall: 'shot-right',
    releasesBothFeet: true,
  },
  {
    id: 'goalkeeper_dive_left',
    group: 'goalkeeper',
    labelAr: 'ارتماء يسار',
    labelEn: 'GK Dive L',
    provenance: 'procedural',
    ballActionType: 'deflect',
    powerMps: 6.8,
    loftMps: 1.6,
    curveSpin: 0,
    incomingBall: 'shot-left',
    releasesBothFeet: true,
  },
  {
    id: 'goalkeeper_dive_right',
    group: 'goalkeeper',
    labelAr: 'ارتماء يمين',
    labelEn: 'GK Dive R',
    provenance: 'procedural',
    ballActionType: 'deflect',
    powerMps: 6.8,
    loftMps: 1.6,
    curveSpin: 0,
    incomingBall: 'shot-right',
    releasesBothFeet: true,
  },
  {
    id: 'goalkeeper_claim',
    group: 'goalkeeper',
    labelAr: 'إمساك كرة',
    labelEn: 'GK Claim',
    provenance: 'procedural',
    ballActionType: 'receive',
    powerMps: 0,
    loftMps: 0,
    curveSpin: 0,
    incomingBall: 'high',
    releasesBothFeet: true,
  },
  {
    id: 'goalkeeper_punch',
    group: 'goalkeeper',
    labelAr: 'لكم كرة',
    labelEn: 'GK Punch',
    provenance: 'procedural',
    ballActionType: 'deflect',
    powerMps: 10.5,
    loftMps: 3.4,
    curveSpin: 0,
    incomingBall: 'high',
    releasesBothFeet: true,
  },
];

export const MOTION_LAB_ACTION_BY_ID: Readonly<Record<FootballOneShotState, MotionLabActionSpec>> =
  Object.fromEntries(MOTION_LAB_ACTIONS.map((spec) => [spec.id, spec])) as Record<
    FootballOneShotState,
    MotionLabActionSpec
  >;

const GOALKEEPER_AERIAL_SAVE_ACTIONS: ReadonlySet<FootballOneShotState> = new Set([
  'goalkeeper_dive_left_low',
  'goalkeeper_dive_left_high',
  'goalkeeper_dive_right_low',
  'goalkeeper_dive_right_high',
  'goalkeeper_parry_left',
  'goalkeeper_parry_right',
  'goalkeeper_tip_over',
  'goalkeeper_tip_over_left',
  'goalkeeper_tip_over_right',
]);

export function shouldReleaseBothFeetForAction(action: FootballOneShotState | null): boolean {
  if (!action) return false;
  return GOALKEEPER_AERIAL_SAVE_ACTIONS.has(action) ||
    (MOTION_LAB_ACTION_BY_ID[action]?.releasesBothFeet ?? false);
}

export interface IncomingBallLaunch {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  label: string;
}

/**
 * Computes a physically realistic incoming ball trajectory arriving near the athlete's
 * reach pocket so interactive Motion Lab drills (receive, header, tackle, GK dive/claim/punch)
 * interact with a real moving ball rather than swinging at empty air.
 */
export function computeIncomingBallLaunch(params: {
  actorX: number;
  actorZ: number;
  actorHeadingDeg: number;
  kind: IncomingBallKind;
  flightTimeSec?: number;
  bounds?: PitchZoneBounds;
}): IncomingBallLaunch {
  const bounds = params.bounds ?? MAYDAN_3D_PITCH_BOUNDS;
  const rad = (params.actorHeadingDeg * Math.PI) / 180;
  const fwdX = Math.sin(rad);
  const fwdZ = Math.cos(rad);
  const rightX = Math.cos(rad);
  const rightZ = -Math.sin(rad);

  const clampX = (v: number) => Math.max(-bounds.halfWidthM + 0.6, Math.min(bounds.halfWidthM - 0.6, v));
  const clampZ = (v: number) => Math.max(-bounds.halfLengthM + 0.6, Math.min(bounds.halfLengthM - 0.6, v));

  const t = Math.max(0.28, Math.min(0.85, params.flightTimeSec ?? (params.kind === 'high' ? 0.56 : 0.44)));
  const gravity = 9.81;

  let startDist = 5.4;
  let lateralOffset = 0;
  let targetLateral = 0;
  let startY = 0.14;
  let targetY = 0.14;
  let label = 'Incoming ground pass';

  if (params.kind === 'high') {
    startDist = 6.0;
    startY = 2.05;
    targetY = 1.92;
    label = 'Incoming aerial cross';
  } else if (params.kind === 'shot-left') {
    startDist = 5.8;
    lateralOffset = -0.35;
    targetLateral = -0.82;
    startY = 0.35;
    targetY = 0.62;
    label = 'Incoming shot (left)';
  } else if (params.kind === 'shot-right') {
    startDist = 5.8;
    lateralOffset = 0.35;
    targetLateral = 0.82;
    startY = 0.35;
    targetY = 0.62;
    label = 'Incoming shot (right)';
  } else if (params.kind === 'low-center') {
    startDist = 5.2;
    startY = 0.2;
    targetY = 0.28;
    label = 'Incoming low shot';
  }

  const startX = clampX(params.actorX + fwdX * startDist + rightX * lateralOffset);
  const startZ = clampZ(params.actorZ + fwdZ * startDist + rightZ * lateralOffset);
  const targetX = clampX(params.actorX + fwdX * 0.46 + rightX * targetLateral);
  const targetZ = clampZ(params.actorZ + fwdZ * 0.46 + rightZ * targetLateral);

  const vx = (targetX - startX) / t;
  const vz = (targetZ - startZ) / t;
  const vy = params.kind === 'ground'
    ? 0
    : (targetY - startY + 0.5 * gravity * t * t) / t;

  return {
    x: startX,
    y: startY,
    z: startZ,
    vx,
    vy,
    vz,
    label,
  };
}
