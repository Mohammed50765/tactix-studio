import { DEFAULT_MAX_SIMULATION_DELTA_SEC, sanitizeSimulationDeltaSeconds } from './simulationTime';
import {
  DribbleStyle,
  FootballDrillId,
  HumanLocomotionState,
  LocomotionInputState,
  LocomotionSnapshot,
  MAYDAN_3D_PITCH_BOUNDS,
  PitchZoneBounds,
} from './types';

export const WALK_MAX_SPEED_MPS = 1.65;
export const BACKWARD_MAX_SPEED_MPS = 2.15;
export const JOG_MAX_SPEED_MPS = 4.6;
export const SPRINT_MAX_SPEED_MPS = 8.4;
export const JOCKEY_MAX_SPEED_MPS = 3.2;
export const STRAFE_MAX_SPEED_MPS = 2.9;
export const PLAYER_ACCEL_MPS2 = 10.2;
export const PLAYER_DECEL_MPS2 = 14.0;
export const PLAYER_LATERAL_GRIP_MPS2 = 19.5;
export const BALL_RADIUS_M = 0.115;

export interface DrillDescriptor {
  id: FootballDrillId;
  labelAr: string;
  labelEn: string;
  durationSec: number;
}

export const FOOTBALL_DRILLS: DrillDescriptor[] = [
  {
    id: 'free-roam',
    labelAr: 'تحكم حر + اختيار نقطة على الملعب',
    labelEn: 'Free Control + Pitch Click',
    durationSec: 0,
  },
  {
    id: 'audit-demo',
    labelAr: 'اختبار الحركة الكامل (9 مراحل: Idle→Walk→Accel→Jog→Sprint→Brake→Turns→Lateral)',
    labelEn: '9-Stage Validation Drill (Idle→Walk→Accel→Jog→Sprint→Brake→Turns→Lateral)',
    durationSec: 15.2,
  },
  {
    id: 'half-turn-receive',
    labelAr: 'استلام ونصف دورة تحت الضغط',
    labelEn: 'Half-Turn Receive Under Pressure',
    durationSec: 6.5,
  },
  {
    id: 'sprint-cutback',
    labelAr: 'انطلاق طرفي + عرضية قاطعة',
    labelEn: 'Wing Sprint + Cutback Delivery',
    durationSec: 7.0,
  },
  {
    id: 'box-strike',
    labelAr: 'اقتحام الصندوق + تسديدة مباشرة',
    labelEn: 'Late Box Surge + Direct Strike',
    durationSec: 6.0,
  },
];

/**
 * Production-facing exercises for the player workbench.
 * The audit drill remains in FOOTBALL_DRILLS for internal validation,
 * but is intentionally hidden from the production-facing exercise picker.
 */
export const PLAYER_WORKBENCH_DRILLS: DrillDescriptor[] = FOOTBALL_DRILLS.filter(
  (drill) => drill.id !== 'audit-demo'
);

export function createInitialLocomotionSnapshot(): LocomotionSnapshot {
  return {
    x: 0,
    z: -4,
    vx: 0,
    vz: 0,
    speedMps: 0,
    maxSpeedMps: JOG_MAX_SPEED_MPS,
    headingDeg: 0,
    turnRateDegPerSec: 0,
    locomotionState: 'idle',
    hasBallControl: true,
    ballX: 0,
    ballY: BALL_RADIUS_M,
    ballZ: -3.28,
    ballVx: 0,
    ballVy: 0,
    ballVz: 0,
    activeDrillId: 'free-roam',
    drillTimeSec: 0,
    drillStepLabelAr: 'جاهز للتحكم التفاعلي',
    drillStepLabelEn: 'Ready for interactive control',
  };
}

export function normalizeAngleDeg(deg: number): number {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a;
}

export function shortestAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  return normalizeAngleDeg(toDeg - fromDeg);
}

export function clampToPitchBounds(
  x: number,
  z: number,
  bounds: PitchZoneBounds = MAYDAN_3D_PITCH_BOUNDS
): { x: number; z: number } {
  return {
    x: Math.max(-bounds.halfWidthM, Math.min(bounds.halfWidthM, x)),
    z: Math.max(-bounds.halfLengthM, Math.min(bounds.halfLengthM, z)),
  };
}

export interface LocomotionStepResult {
  snapshot: LocomotionSnapshot;
  actionTriggered: 'kick' | 'receive' | null;
  reachedWaypoint: boolean;
}

function evaluateDrillCommand(
  drillId: FootballDrillId,
  t: number
): {
  target: { x: number; z: number } | null;
  walk: boolean;
  sprint: boolean;
  jockey: boolean;
  speedCapMps?: number;
  triggerAction: 'kick' | 'receive' | null;
  facingOverrideDeg: number | null;
  forceFacingOverride?: boolean;
  stepAr: string;
  stepEn: string;
} {
  if (drillId === 'audit-demo') {
    const cycle = t % 15.2;
    if (cycle < 1.5) {
      return {
        target: null,
        walk: false,
        sprint: false,
        jockey: false,
        speedCapMps: 0,
        triggerAction: null,
        facingOverrideDeg: 0,
        forceFacingOverride: true,
        stepAr: '1) وقوف (Idle)',
        stepEn: '1) Idle (0.0 m/s)',
      };
    }
    if (cycle < 3.3) {
      return {
        target: { x: 0, z: 22 },
        walk: true,
        sprint: false,
        jockey: false,
        speedCapMps: WALK_MAX_SPEED_MPS,
        triggerAction: null,
        facingOverrideDeg: null,
        stepAr: '2) مشي طبيعي (Walk ~1.65 m/s)',
        stepEn: '2) Walk (~1.65 m/s)',
      };
    }
    if (cycle < 4.8) {
      return {
        target: { x: 0, z: 24 },
        walk: false,
        sprint: false,
        jockey: false,
        speedCapMps: JOG_MAX_SPEED_MPS,
        triggerAction: null,
        facingOverrideDeg: null,
        stepAr: '3) تسارع تدريجي (Acceleration)',
        stepEn: '3) Acceleration (Walk -> Jog)',
      };
    }
    if (cycle < 6.6) {
      return {
        target: { x: 0, z: 26 },
        walk: false,
        sprint: false,
        jockey: false,
        speedCapMps: JOG_MAX_SPEED_MPS,
        triggerAction: null,
        facingOverrideDeg: null,
        stepAr: '4) هرولة متزنة (Jog 4.6 m/s)',
        stepEn: '4) Jog (4.6 m/s)',
      };
    }
    if (cycle < 8.4) {
      return {
        target: { x: 0, z: 28 },
        walk: false,
        sprint: true,
        jockey: false,
        speedCapMps: SPRINT_MAX_SPEED_MPS,
        triggerAction: null,
        facingOverrideDeg: null,
        stepAr: '5) انطلاق سريع (Sprint 8.4 m/s)',
        stepEn: '5) Sprint (8.4 m/s)',
      };
    }
    if (cycle < 9.8) {
      return {
        target: null,
        walk: false,
        sprint: false,
        jockey: false,
        speedCapMps: 0,
        triggerAction: null,
        facingOverrideDeg: null,
        stepAr: '6) كبح وتوقف (Braking -> 0)',
        stepEn: '6) Braking / Deceleration',
      };
    }
    if (cycle < 11.2) {
      return {
        target: null,
        walk: false,
        sprint: false,
        jockey: false,
        speedCapMps: 0,
        triggerAction: null,
        facingOverrideDeg: 90,
        forceFacingOverride: true,
        stepAr: '7) التفاف 90° (90° Turn)',
        stepEn: '7) 90° Turn',
      };
    }
    if (cycle < 12.8) {
      return {
        target: null,
        walk: false,
        sprint: false,
        jockey: false,
        speedCapMps: 0,
        triggerAction: null,
        facingOverrideDeg: -90,
        forceFacingOverride: true,
        stepAr: '8) التفاف 180° (180° Turn)',
        stepEn: '8) 180° Turn',
      };
    }
    const strafeTargetX = cycle < 14.0 ? -4.5 : 4.5;
    return {
      target: { x: strafeTargetX, z: 24 },
      walk: false,
      sprint: false,
      jockey: true,
      speedCapMps: STRAFE_MAX_SPEED_MPS,
      triggerAction: null,
      facingOverrideDeg: 0,
      forceFacingOverride: true,
      stepAr: '9) حركة جانبية دفاعية (Lateral Movement)',
      stepEn: '9) Lateral Movement (Strafe)',
    };
  }

  if (drillId === 'half-turn-receive') {
    const cycle = t % 6.5;
    if (cycle < 1.6) {
      return {
        target: { x: 0, z: -3.5 },
        walk: false,
        sprint: false,
        jockey: true,
        triggerAction: cycle > 1.25 && cycle < 1.4 ? 'receive' : null,
        facingOverrideDeg: 175,
        stepAr: 'فحص الظل واستقبال الكرة بزاوية مفتوحة',
        stepEn: 'Scan shoulder & cushion ball in open stance',
      };
    }
    if (cycle < 3.6) {
      return {
        target: { x: 4.5, z: 3.0 },
        walk: false,
        sprint: false,
        jockey: false,
        triggerAction: null,
        facingOverrideDeg: null,
        stepAr: 'نصف دورة بجسم اللاعب لكسر خط الضغط',
        stepEn: '45° half-turn escape past pressing line',
      };
    }
    if (cycle < 5.2) {
      return {
        target: { x: 5.5, z: 9.5 },
        walk: false,
        sprint: true,
        jockey: false,
        triggerAction: cycle > 4.65 && cycle < 4.82 ? 'kick' : null,
        facingOverrideDeg: null,
        stepAr: 'تقدّم متسارع وتمريرة كاسرة للعمق',
        stepEn: 'Accelerate & thread line-breaking pass',
      };
    }
    return {
      target: { x: 0, z: -3.5 },
      walk: false,
      sprint: false,
      jockey: false,
      triggerAction: null,
      facingOverrideDeg: null,
      stepAr: 'إعادة التمركز لبداية الهجمة',
      stepEn: 'Reset shape for next sequence',
    };
  }

  if (drillId === 'sprint-cutback') {
    const cycle = t % 7.0;
    if (cycle < 2.8) {
      return {
        target: { x: 13.5, z: 14.0 },
        walk: false,
        sprint: true,
        jockey: false,
        triggerAction: null,
        facingOverrideDeg: null,
        stepAr: 'انطلاق أقصى سرعة على الرواق الأيمن',
        stepEn: 'Full-speed touchline sprint down right flank',
      };
    }
    if (cycle < 4.5) {
      return {
        target: { x: 9.0, z: 18.5 },
        walk: false,
        sprint: false,
        jockey: false,
        triggerAction: cycle > 4.05 && cycle < 4.22 ? 'kick' : null,
        facingOverrideDeg: -105,
        stepAr: 'كبح سريع وعرضية أرضية لنقطة الجزاء',
        stepEn: 'Sharp deceleration + angled cutback cross',
      };
    }
    return {
      target: { x: 10.5, z: -6.0 },
      walk: false,
      sprint: false,
      jockey: false,
      triggerAction: null,
      facingOverrideDeg: null,
      stepAr: 'عودة سريعة للتغطية التكتيكية',
      stepEn: 'Recovery jog to starting flank channel',
    };
  }

  if (drillId === 'box-strike') {
    const cycle = t % 6.0;
    if (cycle < 1.6) {
      return {
        target: { x: -4.0, z: 4.0 },
        walk: false,
        sprint: false,
        jockey: true,
        triggerAction: null,
        facingOverrideDeg: 10,
        stepAr: 'انتظار هادئ خارج قوس الجزاء',
        stepEn: 'Patient pocket hover outside penalty arc',
      };
    }
    if (cycle < 3.4) {
      return {
        target: { x: -1.5, z: 17.5 },
        walk: false,
        sprint: true,
        jockey: false,
        triggerAction: cycle > 3.1 && cycle < 3.28 ? 'kick' : null,
        facingOverrideDeg: 5,
        stepAr: 'اقتحام متأخر داخل الصندوق + تسديدة مباشرة',
        stepEn: 'Late box surge + decisive strike on goal',
      };
    }
    return {
      target: { x: -4.0, z: 4.0 },
      walk: false,
      sprint: false,
      jockey: false,
      triggerAction: null,
      facingOverrideDeg: null,
      stepAr: 'تجهيز التكرار الهجومي التالي',
      stepEn: 'Resetting attacking box-timing run',
    };
  }

  return {
    target: null,
    walk: false,
    sprint: false,
    jockey: false,
    triggerAction: null,
    facingOverrideDeg: null,
    stepAr: 'تحكم حر كامل باللاعب والكرة',
    stepEn: 'Full manual locomotion & ball control',
  };
}

/**
 * Computes cornering speed factor in [0.22..1.0] so footballers decelerate naturally
 * into sharp 60°-180° turns instead of skating sideways at sprint velocity.
 */
export function computeCorneringSpeedFactor(angleErrorDeg: number): number {
  const absErr = Math.abs(angleErrorDeg);
  if (absErr <= 22) return 1.0;
  const clamped = Math.min(145, absErr - 22);
  const ratio = clamped / 123;
  return Math.max(0.22, 1.0 - 0.78 * Math.sin((ratio * Math.PI) * 0.5));
}

/**
 * Agility-scaled turn rate: nimble low-speed pivots (~410 deg/s) and realistic
 * wider turning radius at full sprint (~230 deg/s).
 */
export function computeMaxTurnRateDegPerSec(speedMps: number): number {
  const speedFrac = Math.max(0, Math.min(1, speedMps / SPRINT_MAX_SPEED_MPS));
  return 410 - 180 * speedFrac;
}

/**
 * Integrates athletic ground velocity with explosive first-step acceleration,
 * realistic braking deceleration, cornering speed modulation, and heading-aligned
 * lateral grip damping so stride direction matches travel velocity.
 */
function integrateAthleticLocomotion(params: {
  prevVx: number;
  prevVz: number;
  prevSpeedMps: number;
  prevHeadingDeg: number;
  prevWasBraking: boolean;
  dirX: number;
  dirZ: number;
  desiredSpeedMps: number;
  hasMove: boolean;
  facingOverrideDeg: number | null;
  forceFacingOverride: boolean;
  allowStrafeOrBackpedal: boolean;
  isBackwardPace: boolean;
  dt: number;
}): {
  vx: number;
  vz: number;
  speedMps: number;
  accelMps2: number;
  headingDeg: number;
  turnRateDegPerSec: number;
  isHardBraking: boolean;
} {
  const {
    prevVx,
    prevVz,
    prevSpeedMps,
    prevHeadingDeg,
    prevWasBraking,
    dirX,
    dirZ,
    desiredSpeedMps,
    hasMove,
    facingOverrideDeg,
    forceFacingOverride,
    allowStrafeOrBackpedal,
    isBackwardPace,
    dt,
  } = params;

  const moveHeadingDeg = hasMove ? (Math.atan2(dirX, dirZ) * 180) / Math.PI : prevHeadingDeg;
  const useForwardAlignedRun =
    !allowStrafeOrBackpedal && !isBackwardPace && facingOverrideDeg === null;

  // Determine desired body heading first so velocity can stay synchronized with stride direction
  let desiredHeadingDeg = prevHeadingDeg;
  if (facingOverrideDeg !== null && (forceFacingOverride || !hasMove || allowStrafeOrBackpedal || prevSpeedMps < 1.2)) {
    desiredHeadingDeg = facingOverrideDeg;
  } else if (hasMove && isBackwardPace) {
    desiredHeadingDeg = normalizeAngleDeg(moveHeadingDeg + 180);
  } else if (hasMove) {
    desiredHeadingDeg = moveHeadingDeg;
  } else if (prevSpeedMps > 0.35 && !isBackwardPace && !allowStrafeOrBackpedal) {
    desiredHeadingDeg = (Math.atan2(prevVx, prevVz) * 180) / Math.PI;
  }

  const deltaHeading = shortestAngleDeltaDeg(prevHeadingDeg, desiredHeadingDeg);
  const maxTurnStep = computeMaxTurnRateDegPerSec(prevSpeedMps) * dt;
  const appliedDelta = Math.max(-maxTurnStep, Math.min(maxTurnStep, deltaHeading));
  const headingDeg = normalizeAngleDeg(prevHeadingDeg + appliedDelta);
  const turnRateDegPerSec = appliedDelta / dt;

  const headingRad = (headingDeg * Math.PI) / 180;
  const fwdX = Math.sin(headingRad);
  const fwdZ = Math.cos(headingRad);
  const rightX = Math.cos(headingRad);
  const rightZ = -Math.sin(headingRad);

  let vx = prevVx;
  let vz = prevVz;
  let isCornerPlant = false;

  if (!hasMove || desiredSpeedMps <= 0.05) {
    // Decelerate smoothly to a complete stop along current velocity vector
    const decelStep = PLAYER_DECEL_MPS2 * dt;
    if (prevSpeedMps <= decelStep || prevSpeedMps < 0.01) {
      vx = 0;
      vz = 0;
    } else {
      const nextSpeed = prevSpeedMps - decelStep;
      const scale = nextSpeed / prevSpeedMps;
      vx = prevVx * scale;
      vz = prevVz * scale;
    }
  } else if (useForwardAlignedRun) {
    // Forward running: align thrust with body facing, bleed lateral slip, and slow into sharp turns
    const postTurnErrDeg = Math.abs(shortestAngleDeltaDeg(headingDeg, moveHeadingDeg));
    const cornerFactor = computeCorneringSpeedFactor(postTurnErrDeg);
    const cornerTargetSpeed = desiredSpeedMps * cornerFactor;

    // Decompose previous velocity into body-forward and body-lateral components
    const prevFwd = prevVx * fwdX + prevVz * fwdZ;
    const prevLat = prevVx * rightX + prevVz * rightZ;

    // If reversing strongly (body still rotating > 78° from desired direction), plant & brake first
    let nextFwd = prevFwd;
    if (postTurnErrDeg > 78) {
      isCornerPlant = prevSpeedMps > 1.35;
      const brakeTarget = Math.min(cornerTargetSpeed, 0.85);
      const brakeStep = (PLAYER_DECEL_MPS2 * 1.15) * dt;
      if (prevFwd > brakeTarget) {
        nextFwd = Math.max(brakeTarget, prevFwd - brakeStep);
      } else if (prevFwd < 0) {
        nextFwd = Math.min(0, prevFwd + brakeStep);
      } else {
        nextFwd = Math.min(brakeTarget, prevFwd + PLAYER_ACCEL_MPS2 * 0.55 * dt);
      }
    } else {
      const speedFrac = Math.min(1, Math.max(0, prevFwd) / SPRINT_MAX_SPEED_MPS);
      // Explosive start out of blocks tapering smoothly toward top sprint speed
      const effectiveAccel = PLAYER_ACCEL_MPS2 * (1.12 - 0.36 * speedFrac);
      const rate = cornerTargetSpeed >= prevFwd ? effectiveAccel : PLAYER_DECEL_MPS2;
      const deltaFwd = cornerTargetSpeed - prevFwd;
      const maxStep = rate * dt;
      nextFwd =
        Math.abs(deltaFwd) <= maxStep ? cornerTargetSpeed : prevFwd + Math.sign(deltaFwd) * maxStep;
    }

    // Lateral traction kills sideways skating rapidly while allowing slight organic arc momentum
    const latDamp = PLAYER_LATERAL_GRIP_MPS2 * dt;
    const nextLat = Math.abs(prevLat) <= latDamp ? 0 : prevLat - Math.sign(prevLat) * latDamp;

    vx = fwdX * nextFwd + rightX * nextLat;
    vz = fwdZ * nextFwd + rightZ * nextLat;
  } else {
    // Jockey, lateral strafe, backward drop, or explicit facingOverride tactical movement
    const targetVx = dirX * desiredSpeedMps;
    const targetVz = dirZ * desiredSpeedMps;
    const dvx = targetVx - prevVx;
    const dvz = targetVz - prevVz;
    const dvMag = Math.hypot(dvx, dvz);
    const slowingDown = desiredSpeedMps < prevSpeedMps - 0.15;
    const rate = slowingDown ? PLAYER_DECEL_MPS2 : PLAYER_ACCEL_MPS2 * 0.92;
    const maxStep = rate * dt;
    if (dvMag <= maxStep || dvMag < 0.0001) {
      vx = targetVx;
      vz = targetVz;
    } else {
      vx = prevVx + (dvx / dvMag) * maxStep;
      vz = prevVz + (dvz / dvMag) * maxStep;
    }
  }

  const speedMps = Math.hypot(vx, vz);
  const accelMps2 = (speedMps - prevSpeedMps) / dt;
  const isHardBraking =
    (prevWasBraking && speedMps > 0.16 && accelMps2 < -1.5) ||
    (!hasMove && speedMps > 0.35 && accelMps2 < -1.8) ||
    (isCornerPlant && speedMps > 1.0 && accelMps2 < -3.2) ||
    (hasMove &&
      !allowStrafeOrBackpedal &&
      !isBackwardPace &&
      speedMps > 1.1 &&
      accelMps2 < -4.4 &&
      prevSpeedMps > 2.2);

  return {
    vx,
    vz,
    speedMps,
    accelMps2,
    headingDeg,
    turnRateDegPerSec,
    isHardBraking,
  };
}

/**
 * Classifies semantic locomotion state with Schmitt-trigger speed hysteresis so clips
 * never flicker at threshold boundaries and high-speed curves stay in jog/sprint rather
 * than dropping into slow pivot turns.
 */
function resolveHysteresisLocomotionState(params: {
  prevState: HumanLocomotionState;
  speedMps: number;
  forwardSpeed: number;
  lateralSpeed: number;
  turnRateDegPerSec: number;
  isHardBraking: boolean;
  isJockey: boolean;
  isShielding?: boolean;
}): HumanLocomotionState {
  const {
    prevState,
    speedMps,
    forwardSpeed,
    lateralSpeed,
    turnRateDegPerSec,
    isHardBraking,
    isJockey,
    isShielding,
  } = params;

  if (isHardBraking) {
    return 'brake';
  }
  if (isShielding && speedMps <= 2.3) {
    return 'shield';
  }
  if (speedMps > 0.24 && forwardSpeed < -speedMps * 0.48) {
    return 'backward';
  }
  if (isJockey && speedMps > 0.24) {
    if (Math.abs(lateralSpeed) > speedMps * 0.55) {
      return lateralSpeed > 0 ? 'strafe_right' : 'strafe_left';
    }
    return 'jockey';
  }
  if (speedMps > 0.25 && Math.abs(lateralSpeed) > speedMps * 0.62) {
    return lateralSpeed > 0 ? 'strafe_right' : 'strafe_left';
  }

  const sprintThreshold = prevState === 'sprint' ? 4.85 : 5.35;
  const jogThreshold = prevState === 'jog' || prevState === 'sprint' ? 1.95 : 2.35;
  const walkThreshold =
    prevState === 'walk' || prevState === 'jog' || prevState === 'sprint' ? 0.14 : 0.24;

  if (speedMps > sprintThreshold) {
    return 'sprint';
  }
  if (speedMps > jogThreshold) {
    return 'jog';
  }
  if (speedMps > walkThreshold) {
    // Low-speed sharp pivot turn uses CMU_Turn_Left/Right; smooth walking stays in walk
    if (Math.abs(turnRateDegPerSec) > 135 && speedMps < 1.85) {
      return turnRateDegPerSec > 0 ? 'turn_right' : 'turn_left';
    }
    return 'walk';
  }
  if (Math.abs(turnRateDegPerSec) > 72) {
    return turnRateDegPerSec > 0 ? 'turn_right' : 'turn_left';
  }
  return 'idle';
}

export function stepHumanLocomotion(
  prev: LocomotionSnapshot,
  input: LocomotionInputState,
  dtSec: number,
  opts?: {
    manualAction?: 'kick' | 'receive' | null;
    actionCooldownSec?: number;
    lastActionType?: 'kick' | 'receive';
    bounds?: PitchZoneBounds;
  }
): LocomotionStepResult {
  const dt = sanitizeSimulationDeltaSeconds(dtSec, DEFAULT_MAX_SIMULATION_DELTA_SEC, 0.001);
  if (dt === 0) return { snapshot: prev, actionTriggered: null, reachedWaypoint: false };
  const bounds = opts?.bounds ?? MAYDAN_3D_PITCH_BOUNDS;
  const isDrill = prev.activeDrillId !== 'free-roam';
  const nextDrillTime = isDrill ? prev.drillTimeSec + dt : 0;

  let dirX = 0;
  let dirZ = 0;
  let wantWalk = Boolean(input.walk);
  let wantSprint = input.sprint;
  let wantJockey = input.jockey;
  let reachedWaypoint = false;
  let actionTriggered: 'kick' | 'receive' | null = opts?.manualAction ?? null;
  let facingOverrideDeg: number | null = null;
  let forceFacingOverride = false;
  let drillStepLabelAr = prev.drillStepLabelAr;
  let drillStepLabelEn = prev.drillStepLabelEn;
  let drillSpeedCapMps: number | undefined;
  let waypointDist: number | null = null;

  if (isDrill) {
    const cmd = evaluateDrillCommand(prev.activeDrillId, nextDrillTime);
    drillStepLabelAr = cmd.stepAr;
    drillStepLabelEn = cmd.stepEn;
    wantWalk = cmd.walk;
    wantSprint = cmd.sprint;
    wantJockey = cmd.jockey;
    facingOverrideDeg = cmd.facingOverrideDeg;
    forceFacingOverride = Boolean(cmd.forceFacingOverride);
    drillSpeedCapMps = cmd.speedCapMps;
    if (!actionTriggered && cmd.triggerAction) {
      actionTriggered = cmd.triggerAction;
    }
    if (cmd.target) {
      const dx = cmd.target.x - prev.x;
      const dz = cmd.target.z - prev.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.35) {
        dirX = dx / dist;
        dirZ = dz / dist;
        waypointDist = dist;
      } else {
        reachedWaypoint = true;
      }
    }
  } else {
    drillStepLabelAr = 'تحكم حر (WASD / النقر على الملعب)';
    drillStepLabelEn = 'Free Control (WASD / Click Pitch)';
    const rawX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const rawZ = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    if (rawX !== 0 || rawZ !== 0) {
      const len = Math.hypot(rawX, rawZ);
      dirX = rawX / len;
      dirZ = rawZ / len;
    } else if (input.targetWaypoint) {
      const dx = input.targetWaypoint.x - prev.x;
      const dz = input.targetWaypoint.z - prev.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.35) {
        dirX = dx / dist;
        dirZ = dz / dist;
        waypointDist = dist;
      } else {
        reachedWaypoint = true;
      }
    }
  }

  const baseMaxSpeedMps = wantJockey
    ? JOCKEY_MAX_SPEED_MPS
    : wantSprint
      ? SPRINT_MAX_SPEED_MPS
      : wantWalk
        ? WALK_MAX_SPEED_MPS
        : JOG_MAX_SPEED_MPS;
  const maxSpeedMps =
    drillSpeedCapMps !== undefined ? Math.min(baseMaxSpeedMps, drillSpeedCapMps) : baseMaxSpeedMps;

  // Smooth physical arrival deceleration for click-to-move / drill waypoints
  let desiredSpeedMps = maxSpeedMps;
  if (waypointDist !== null && maxSpeedMps > 0.05) {
    const stopDist = Math.max(1.25, Math.min(3.8, (prev.speedMps * prev.speedMps) / 18.5 + 0.45));
    if (waypointDist < stopDist) {
      desiredSpeedMps = Math.min(
        maxSpeedMps,
        Math.max(0.32, Math.sqrt(18.0 * Math.max(0, waypointDist - 0.18)))
      );
    }
  }

  const hasMoveInput = Math.hypot(dirX, dirZ) > 0.01 && maxSpeedMps > 0.05;
  const motion = integrateAthleticLocomotion({
    prevVx: prev.vx,
    prevVz: prev.vz,
    prevSpeedMps: prev.speedMps,
    prevHeadingDeg: prev.headingDeg,
    prevWasBraking: prev.locomotionState === 'brake',
    dirX,
    dirZ,
    desiredSpeedMps,
    hasMove: hasMoveInput,
    facingOverrideDeg,
    forceFacingOverride,
    allowStrafeOrBackpedal: wantJockey || forceFacingOverride,
    isBackwardPace: false,
    dt,
  });

  const { vx, vz, speedMps, headingDeg, turnRateDegPerSec, isHardBraking } = motion;
  const rawPos = clampToPitchBounds(prev.x + vx * dt, prev.z + vz * dt, bounds);

  // Determine forward & lateral movement relative to player facing
  const headingRad = (headingDeg * Math.PI) / 180;
  const fwdAxisX = Math.sin(headingRad);
  const fwdAxisZ = Math.cos(headingRad);
  const rightAxisX = Math.cos(headingRad);
  const rightAxisZ = -Math.sin(headingRad);
  const forwardSpeed = vx * fwdAxisX + vz * fwdAxisZ;
  const lateralSpeed = vx * rightAxisX + vz * rightAxisZ;

  // Determine semantic locomotion state with hysteresis
  let locomotionState: HumanLocomotionState = 'idle';
  if (actionTriggered === 'kick' || actionTriggered === 'receive') {
    locomotionState = actionTriggered;
  } else if ((opts?.actionCooldownSec ?? 0) > 0.15) {
    locomotionState = opts?.lastActionType === 'receive' ? 'receive' : 'kick';
  } else {
    locomotionState = resolveHysteresisLocomotionState({
      prevState: prev.locomotionState,
      speedMps,
      forwardSpeed,
      lateralSpeed,
      turnRateDegPerSec,
      isHardBraking,
      isJockey: wantJockey,
    });
  }

  // Ball physics: dribble snap when close or strike impulse on kick
  const footOffset = 0.72;
  const footX = rawPos.x + Math.sin(headingRad) * footOffset;
  const footZ = rawPos.z + Math.cos(headingRad) * footOffset;

  let ballX = prev.ballX;
  let ballY = prev.ballY;
  let ballZ = prev.ballZ;
  let ballVx = prev.ballVx;
  let ballVy = prev.ballVy;
  let ballVz = prev.ballVz;
  let hasBallControl = prev.hasBallControl;

  if (actionTriggered === 'kick') {
    hasBallControl = false;
    ballX = footX;
    ballZ = footZ;
    ballY = BALL_RADIUS_M + 0.04;
    const kickPower = 18.5;
    ballVx = Math.sin(headingRad) * kickPower + vx * 0.35;
    ballVz = Math.cos(headingRad) * kickPower + vz * 0.35;
    ballVy = 3.4;
  } else if (actionTriggered === 'receive') {
    hasBallControl = true;
    ballVx = 0;
    ballVy = 0;
    ballVz = 0;
    ballX = footX;
    ballY = BALL_RADIUS_M;
    ballZ = footZ;
  } else {
    const distToPlayer = Math.hypot(ballX - rawPos.x, ballZ - rawPos.z);
    if (hasBallControl || (distToPlayer < 1.25 && Math.hypot(ballVx, ballVz) < 6.0 && ballY < 0.45)) {
      hasBallControl = true;
      const snapLerp = 1 - Math.exp(-16 * dt);
      ballX = ballX + (footX - ballX) * snapLerp;
      ballZ = ballZ + (footZ - ballZ) * snapLerp;
      ballY = BALL_RADIUS_M;
      ballVx = vx;
      ballVy = 0;
      ballVz = vz;
    } else {
      ballX += ballVx * dt;
      ballZ += ballVz * dt;
      ballY += ballVy * dt;
      ballVy -= 9.81 * dt;
      if (ballY <= BALL_RADIUS_M) {
        ballY = BALL_RADIUS_M;
        ballVy = Math.abs(ballVy) > 0.8 ? -ballVy * 0.48 : 0;
        const turfDrag = Math.exp(-1.55 * dt);
        ballVx *= turfDrag;
        ballVz *= turfDrag;
      }
      if (ballX > bounds.halfWidthM) {
        ballX = bounds.halfWidthM;
        ballVx = -Math.abs(ballVx) * 0.65;
      } else if (ballX < -bounds.halfWidthM) {
        ballX = -bounds.halfWidthM;
        ballVx = Math.abs(ballVx) * 0.65;
      }
      if (ballZ > bounds.halfLengthM) {
        ballZ = bounds.halfLengthM;
        ballVz = -Math.abs(ballVz) * 0.65;
      } else if (ballZ < -bounds.halfLengthM) {
        ballZ = -bounds.halfLengthM;
        ballVz = Math.abs(ballVz) * 0.65;
      }
    }
  }

  return {
    snapshot: {
      x: rawPos.x,
      z: rawPos.z,
      vx,
      vz,
      speedMps,
      maxSpeedMps,
      headingDeg,
      turnRateDegPerSec,
      locomotionState,
      hasBallControl,
      ballX,
      ballY,
      ballZ,
      ballVx,
      ballVy,
      ballVz,
      activeDrillId: prev.activeDrillId,
      drillTimeSec: nextDrillTime,
      drillStepLabelAr,
      drillStepLabelEn,
    },
    actionTriggered,
    reachedWaypoint,
  };
}

export interface ActorAgentState {
  id: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  speedMps: number;
  accelMps2?: number;
  headingDeg: number;
  turnRateDegPerSec: number;
  locomotionState: HumanLocomotionState;
  targetX: number | null;
  targetZ: number | null;
  pace: 'walk' | 'jog' | 'sprint' | 'jockey' | 'backward';
  facingOverrideDeg: number | null;
  isShielding: boolean;
  isIntercepting: boolean;
  dribbleStyle?: DribbleStyle | null;
}

/**
 * Pure locomotion step for any autonomous or scenario-commanded CharacterActor.
 * Enforces realistic sports acceleration, cornering slowdown, arrival braking,
 * stride-aligned turning, lateral shuffle, and backward recovery.
 */
export function stepActorAgentLocomotion(
  prev: ActorAgentState,
  dtSec: number,
  bounds: PitchZoneBounds = MAYDAN_3D_PITCH_BOUNDS,
  urgencyScale = 1.0
): ActorAgentState {
  const dt = sanitizeSimulationDeltaSeconds(dtSec, DEFAULT_MAX_SIMULATION_DELTA_SEC, 0.001);
  if (dt === 0) return prev;
  const safeUrgency = Math.max(0.92, Math.min(1.12, urgencyScale));

  let dirX = 0;
  let dirZ = 0;
  let targetX = prev.targetX;
  let targetZ = prev.targetZ;
  let distToTarget = 0;

  if (targetX !== null && targetZ !== null) {
    const dx = targetX - prev.x;
    const dz = targetZ - prev.z;
    distToTarget = Math.hypot(dx, dz);
    if (distToTarget > 0.26) {
      dirX = dx / distToTarget;
      dirZ = dz / distToTarget;
    } else {
      targetX = null;
      targetZ = null;
      distToTarget = 0;
    }
  }

  const basePaceMaxSpeed =
    prev.pace === 'sprint'
      ? SPRINT_MAX_SPEED_MPS
      : prev.pace === 'jockey'
        ? JOCKEY_MAX_SPEED_MPS
        : prev.pace === 'backward'
          ? BACKWARD_MAX_SPEED_MPS
          : prev.pace === 'walk'
            ? WALK_MAX_SPEED_MPS
            : JOG_MAX_SPEED_MPS;
  const maxSpeedMps = basePaceMaxSpeed * safeUrgency;

  // Smooth physics-based arrival deceleration so fast runs brake naturally into waypoints
  let arrivalCap = maxSpeedMps;
  if (targetX !== null && targetZ !== null) {
    const stopDist = Math.max(1.3, Math.min(4.0, (prev.speedMps * prev.speedMps) / 18.0 + 0.45));
    if (distToTarget < stopDist) {
      arrivalCap = Math.min(
        maxSpeedMps,
        Math.max(0.28, Math.sqrt(17.5 * Math.max(0, distToTarget - 0.14)))
      );
    }
  }

  const hasMove = Math.hypot(dirX, dirZ) > 0.01;
  const allowStrafeOrBackpedal =
    prev.pace === 'jockey' || prev.pace === 'backward' || prev.facingOverrideDeg !== null;

  const motion = integrateAthleticLocomotion({
    prevVx: prev.vx,
    prevVz: prev.vz,
    prevSpeedMps: prev.speedMps,
    prevHeadingDeg: prev.headingDeg,
    prevWasBraking: prev.locomotionState === 'brake',
    dirX,
    dirZ,
    desiredSpeedMps: arrivalCap,
    hasMove,
    facingOverrideDeg: prev.facingOverrideDeg,
    forceFacingOverride: prev.facingOverrideDeg !== null,
    allowStrafeOrBackpedal,
    isBackwardPace: prev.pace === 'backward',
    dt,
  });

  const { vx, vz, speedMps, accelMps2, headingDeg, turnRateDegPerSec, isHardBraking } = motion;
  const clampedPos = clampToPitchBounds(prev.x + vx * dt, prev.z + vz * dt, bounds);

  const headingRad = (headingDeg * Math.PI) / 180;
  const fwdX = Math.sin(headingRad);
  const fwdZ = Math.cos(headingRad);
  const rightX = Math.cos(headingRad);
  const rightZ = -Math.sin(headingRad);

  const forwardSpeed = vx * fwdX + vz * fwdZ;
  const lateralSpeed = vx * rightX + vz * rightZ;

  const locomotionState = resolveHysteresisLocomotionState({
    prevState: prev.locomotionState,
    speedMps,
    forwardSpeed,
    lateralSpeed,
    turnRateDegPerSec,
    isHardBraking,
    isJockey: prev.pace === 'jockey',
    isShielding: prev.isShielding,
  });

  return {
    ...prev,
    x: clampedPos.x,
    z: clampedPos.z,
    vx,
    vz,
    speedMps,
    accelMps2,
    headingDeg,
    turnRateDegPerSec,
    locomotionState,
    targetX,
    targetZ,
  };
}

/**
 * Enforces minimum pairwise separation between human players so characters NEVER overlap or clip,
 * damping inward closing velocity cleanly when provided to prevent oscillatory jitter.
 */
export function resolveActorSeparations<T extends { x: number; z: number; vx?: number; vz?: number }>(
  actors: T[],
  minSeparationM = 0.92,
  bounds: PitchZoneBounds = MAYDAN_3D_PITCH_BOUNDS
): void {
  for (let i = 0; i < actors.length; i++) {
    for (let j = i + 1; j < actors.length; j++) {
      const a = actors[i]!;
      const b = actors[j]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);
      if (dist < minSeparationM) {
        const nx = dist > 0.001 ? dx / dist : 1;
        const nz = dist > 0.001 ? dz / dist : 0;
        const push = Math.min(0.14, (minSeparationM - dist) * 0.45);
        const posA = clampToPitchBounds(a.x - nx * push, a.z - nz * push, bounds);
        const posB = clampToPitchBounds(b.x + nx * push, b.z + nz * push, bounds);
        a.x = posA.x;
        a.z = posA.z;
        b.x = posB.x;
        b.z = posB.z;

        // Damp closing normal velocity if velocity fields are attached so players glide around each other
        if (
          a.vx !== undefined &&
          a.vz !== undefined &&
          b.vx !== undefined &&
          b.vz !== undefined
        ) {
          const relVn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
          if (relVn < 0) {
            const impulse = relVn * 0.5;
            a.vx += nx * impulse;
            a.vz += nz * impulse;
            b.vx -= nx * impulse;
            b.vz -= nz * impulse;
          }
        }
      }
    }
  }
}

