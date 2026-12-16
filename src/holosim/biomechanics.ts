import { BiomechanicsPose, LegIKSolution, PlayerFrameState } from './types';

export const ATHLETE_DIMS = {
  thighLen: 0.45,
  shinLen: 0.44,
  footHeight: 0.07,
  hipWidth: 0.24,
  shoulderWidth: 0.42, // 1.35:1+ athletic V-taper relative to waist ~0.31m
  waistWidth: 0.31,
  basePelvisY: 0.94,
  eyeHeight: 1.75,     // strict 1.75m FPV human eye height
  maxKneeRad: (135 * Math.PI) / 180,
  maxElbowRad: (140 * Math.PI) / 180,
  maxForwardLeanRad: (24 * Math.PI) / 180,
  brakeBackwardLeanRad: (-10 * Math.PI) / 180,
  brakePelvisDropM: 0.12,
  spineCounterRotMaxRad: (12 * Math.PI) / 180,
  idleKneeRad: (13.5 * Math.PI) / 180, // 12-15 deg athletic stance
  idleForwardLeanRad: (8 * Math.PI) / 180,
} as const;

const DEG = Math.PI / 180;

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Dynamic stride length widens smoothly with linear velocity so stride-to-velocity
 * synchronization locks planted feet firmly onto the turf at any pace.
 */
export function computeDynamicStrideLength(speedMps: number): number {
  const s = Math.max(0, speedMps);
  // 0.95m at light jog -> 2.10m at 8.5 m/s sprint
  return clamp(0.95 + s * 0.135, 0.95, 2.25);
}

/**
 * Advance stride phase strictly by true ground displacement Δd / dynamicStrideLength.
 * Zero decoupled Math.sin time drift.
 */
export function advanceStridePhase(
  prevPhase: number,
  deltaDistanceM: number,
  speedMps: number,
): number {
  if (deltaDistanceM <= 1e-6 || speedMps <= 0.05) return prevPhase;
  const strideLen = computeDynamicStrideLength(speedMps);
  return prevPhase + (deltaDistanceM / strideLen) * Math.PI * 2;
}

/**
 * Analytical 2-Bone Inverse Kinematics solver (Law of Cosines) in the sagittal plane.
 * - targetForwardZ: foot offset ahead (+) or behind (-) hip along facing direction
 * - targetFootY: desired foot sole height above ground (0 during stance)
 * - hipHeightY: current hip height above ground
 * Enforces posterior knee flexion strictly within [0°, 135°] and computes exact Pelvis Drop
 * so stance feet lock firmly at y = 0 with zero slip or floating.
 */
export function solveTwoBoneLegIK(
  targetForward: number,
  targetFootY: number,
  hipHeightY: number,
  isStance: boolean,
  thighLen: number = ATHLETE_DIMS.thighLen,
  shinLen: number = ATHLETE_DIMS.shinLen,
  footHeight: number = ATHLETE_DIMS.footHeight,
): LegIKSolution {
  const maxReach = (thighLen + shinLen) * 0.996;
  const minReach = Math.abs(thighLen - shinLen) + 0.08;

  const ankleTargetY = Math.max(footHeight, targetFootY + footHeight);
  let dy = hipHeightY - ankleTargetY; // vertical distance from hip down to ankle
  let dx = targetForward;
  let dist = Math.hypot(dx, dy);

  let pelvisDrop = 0;
  if (dist > maxReach) {
    // Lower pelvis (Pelvis Drop) so the foot stays planted on y = 0 instead of hovering
    const clampedDx = clamp(dx, -maxReach * 0.85, maxReach * 0.85);
    const neededDy = Math.sqrt(Math.max(0.04, maxReach * maxReach - clampedDx * clampedDx));
    pelvisDrop = Math.max(0, dy - neededDy);
    dy = neededDy;
    dx = clampedDx;
    dist = Math.hypot(dx, dy);
  }

  dist = clamp(dist, minReach, maxReach);

  // Law of Cosines for internal knee angle (between thigh and shin)
  const cosKneeInternal = clamp(
    (thighLen * thighLen + shinLen * shinLen - dist * dist) / (2 * thighLen * shinLen),
    -1,
    1,
  );
  const kneeInternal = Math.acos(cosKneeInternal);
  // Posterior knee flexion: 0 = straight leg, positive = bent backward (0..135 deg)
  const kneeFlexion = clamp(Math.PI - kneeInternal, 0, ATHLETE_DIMS.maxKneeRad);

  // Angle from straight down (-Y) to the hip->ankle vector
  const baseAngle = Math.atan2(dx, Math.max(0.05, dy));

  // Angle between hip->ankle line and thigh via Law of Cosines
  const cosAlpha = clamp(
    (thighLen * thighLen + dist * dist - shinLen * shinLen) / (2 * thighLen * dist),
    -1,
    1,
  );
  const alpha = Math.acos(cosAlpha);

  // Knee bends posteriorly, so thigh pitches forward (+alpha) relative to hip->ankle
  const hipPitch = baseAngle + alpha;
  // Ankle compensates to stay flat on turf during stance
  const anklePitch = isStance ? -(hipPitch - kneeFlexion) : -(hipPitch - kneeFlexion) * 0.45;

  // Verify resulting foot vertical contact
  const actualHipY = hipHeightY - pelvisDrop;
  const ankleY =
    actualHipY -
    thighLen * Math.cos(hipPitch) -
    shinLen * Math.cos(hipPitch - kneeFlexion);
  const footWorldY = isStance ? 0 : Math.max(0, ankleY - footHeight);

  return {
    hipPitch,
    kneeFlexion,
    anklePitch,
    pelvisDrop,
    footWorldY,
    isStance,
  };
}

/**
 * Evaluate full articulated biomechanical pose from player kinematic state.
 * Pure, deterministic, zero DOM/Three.js allocation dependencies.
 */
export function evaluateAthleteBiomechanics(
  player: PlayerFrameState,
  simTime: number,
  cameraAltitudeM: number,
): BiomechanicsPose {
  const speed = player.speed;
  const lodSimplified = cameraAltitudeM > 35;

  // Forward acceleration component along facing direction
  const fx = Math.cos(player.yaw);
  const fz = Math.sin(player.yaw);
  const forwardAccel = player.acceleration.x * fx + player.acceleration.z * fz;

  // Centrifugal lateral acceleration a_c = v * omega = v^2 / r
  const lateralAccel = speed * player.angularVelocity;
  const centrifugalBank = clamp(
    Math.atan2(lateralAccel, 9.81) * 0.92,
    -26 * DEG,
    26 * DEG,
  );

  // Braking detection (negative forward acceleration while moving)
  const brakeFactor = speed > 0.6 && forwardAccel < -0.8
    ? clamp((-forwardAccel - 0.8) / 5.0, 0, 1)
    : 0;
  const accelFactor = forwardAccel > 0.4
    ? clamp((forwardAccel - 0.4) / 5.5, 0, 1)
    : 0;

  // Torso pitch: idle 8° forward -> up to 24° forward when accelerating -> -10° backward when braking
  // Messi #10 DNA modifiers: calm walk stays upright (~4°); low-CG burst drives 22° forward lean
  const runForwardLean = clamp((speed / 8.5) * 14 * DEG, 0, 16 * DEG);
  let torsoPitch = player.walkCalmMode
    ? 4.2 * DEG
    : ATHLETE_DIMS.idleForwardLeanRad + runForwardLean + accelFactor * 10 * DEG;
  if (player.burstAccel && !player.walkCalmMode) {
    torsoPitch = Math.max(torsoPitch, 22 * DEG);
  }
  torsoPitch = clamp(torsoPitch, -12 * DEG, ATHLETE_DIMS.maxForwardLeanRad);
  if (brakeFactor > 0) {
    torsoPitch = torsoPitch * (1 - brakeFactor) + ATHLETE_DIMS.brakeBackwardLeanRad * brakeFactor;
  }

  // Body feint lateral roll + centrifugal turn banking (+ R2 finesse counter-balance lean)
  let torsoBank = clamp(centrifugalBank + player.bodyFeintRoll, -30 * DEG, 30 * DEG);
  if (player.strike.active && player.strike.style === 'r2_curler') {
    const leanSign = player.strike.foot === 'left' ? 1 : -1;
    const strikeEase = 1 - Math.min(1, Math.abs(player.strike.phase));
    torsoBank = clamp(torsoBank + leanSign * (16 * DEG) * (0.55 + 0.45 * strikeEase), -30 * DEG, 30 * DEG);
  }

  // Rhythmic chest breathing when stationary or jogging
  const chestBreath = Math.sin(simTime * 2.2 + player.number * 0.7) * 0.014 * (1 - clamp(speed / 9, 0, 0.5));

  // Stride locomotion & 2-Bone IK
  const moveBlend = clamp((speed - 0.15) / 1.2, 0, 1);
  // Low-CG burst increases stride cadence 1.4x with short rapid steps glued to the ball
  const effectiveStridePhase = player.burstAccel ? player.stridePhase * 1.4 : player.stridePhase;
  const reachScale = player.burstAccel ? 0.82 : player.walkCalmMode ? 0.78 : 1.0;
  // Athletic running crouch lowers center of mass smoothly (~9cm) into a true sprint posture,
  // and keeps stance foot sweep within the leg's natural sagittal reach (<=0.41m) so IK NEVER
  // triggers artificial 30cm pelvis plunges (zero pogo / kangaroo hopping!).
  const halfStrideReach = clamp(0.16 + (speed / 8.5) * 0.25, 0.16, 0.41) * moveBlend * reachScale;
  const swingLift = clamp(0.08 + (speed / 8.0) * 0.22, 0.08, 0.30) * moveBlend * (player.walkCalmMode ? 0.55 : 1.0);

  // Braking drops pelvis by up to 12 cm; athletic sprint crouch lowers pelvis ~8.5 cm
  // Low-CG Burst drops pelvis an additional -7 cm smoothly while staying strictly grounded (y >= 0.62)
  const brakeDrop = brakeFactor * ATHLETE_DIMS.brakePelvisDropM;
  const runCrouchDrop = player.walkCalmMode ? 0.012 : moveBlend * (1 - brakeFactor) * 0.085;
  const burstPelvisDrop = player.burstAccel ? 0.07 : 0;
  // Athletic stance baseline lowers pelvis slightly so idle knees hold 12-15 deg flexion
  const idleCrouchDrop = (1 - moveBlend) * 0.032;
  const nominalHipY = ATHLETE_DIMS.basePelvisY - brakeDrop - runCrouchDrop - burstPelvisDrop - idleCrouchDrop;

  // Realistic Pelvis Micro-Bob: strictly downward 0.030m (3.0cm) impact-absorption dip on foot-strike.
  // NEVER lifts pelvis UP into the air (eliminates kangaroo hopping completely).
  const impactDip =
    moveBlend * (1 - brakeFactor) * (player.walkCalmMode ? 0.014 : 0.030) * Math.pow(Math.cos(effectiveStridePhase), 2);
  const groundedHipY = Math.max(0.62, nominalHipY - impactDip);

  const evalLegForPhase = (phase: number, isRight: boolean): LegIKSolution => {
    // 3-Phase Strike Mechanics override for kicking leg
    if (player.strike.active) {
      const isKickingLeg =
        (player.strike.foot === 'right' && isRight) ||
        (player.strike.foot === 'left' && !isRight);
      const p = player.strike.phase; // -1..0 wind-up, 0 impact, 0..1 follow-through
      const pwr = clamp(player.strike.power, 0.35, 1.0);

      if (!isKickingLeg) {
        // Support foot planted firmly beside ball at y = 0
        return solveTwoBoneLegIK(0.14, 0, groundedHipY - 0.04, true);
      }
      if (p < 0) {
        // Phase 1: Wind-up — cock kicking leg backward with high posterior knee flexion
        const w = clamp(-p, 0, 1);
        const footBack = -0.46 * w * pwr;
        const footLift = 0.28 * w * pwr;
        const ik = solveTwoBoneLegIK(footBack, footLift, groundedHipY - 0.03, false);
        return {
          ...ik,
          kneeFlexion: clamp(ik.kneeFlexion + 32 * DEG * w, 0, ATHLETE_DIMS.maxKneeRad),
        };
      }
      if (p <= 0.12) {
        // Phase 2: Impact — whip lower leg into exact ball contact frame
        return solveTwoBoneLegIK(0.32 * pwr, 0.11, groundedHipY - 0.03, false);
      }
      // Phase 3: Follow-through — carry kicking leg forward and upward
      const f = clamp((p - 0.12) / 0.88, 0, 1);
      const easeOut = Math.sin(f * Math.PI * 0.65);
      return solveTwoBoneLegIK(0.55 * easeOut * pwr, 0.32 * easeOut * pwr, groundedHipY - 0.02, false);
    }

    if (moveBlend < 0.02) {
      // Stationary athletic stance: 12-15° knee flexion, shoulder-width planted feet at y = 0
      const ik = solveTwoBoneLegIK(0.03, 0, groundedHipY, true);
      return {
        ...ik,
        kneeFlexion: clamp(Math.max(ik.kneeFlexion, ATHLETE_DIMS.idleKneeRad), 12 * DEG, 15 * DEG),
      };
    }

    // Running / sprinting gait locked strictly to stridePhase:
    // sin(phase) <= 0 => Stance phase (foot locked flat on y=0 moving backward relative to pelvis at exact ground speed)
    // sin(phase) > 0 => Swing phase (foot lifted smoothly forward, strictly footWorldY >= 0)
    const s = Math.sin(phase);
    const c = Math.cos(phase);

    if (brakeFactor > 0.35 && isRight) {
      // Plant lead braking foot ahead of center of mass
      return solveTwoBoneLegIK(0.34 * brakeFactor, 0, groundedHipY, true);
    }

    if (s <= 0) {
      // Stance phase: linear foot travel from +halfStrideReach to -halfStrideReach at y=0
      const stanceU = clamp((c + 1) * 0.5, 0, 1); // 1 at heel strike -> 0 at toe-off
      const footForward = (stanceU * 2 - 1) * halfStrideReach;
      return solveTwoBoneLegIK(footForward, 0, groundedHipY, true);
    } else {
      // Swing phase: lift foot clear of turf and drive knee forward
      const swingU = clamp((1 - c) * 0.5, 0, 1);
      const footForward = (swingU * 2 - 1) * halfStrideReach;
      const footY = Math.max(0, Math.sin(swingU * Math.PI) * swingLift);
      return solveTwoBoneLegIK(footForward, footY, groundedHipY, false);
    }
  };

  const leftLeg = evalLegForPhase(effectiveStridePhase, false);
  const rightLeg = evalLegForPhase(effectiveStridePhase + Math.PI, true);

  // Sync pelvis height strictly DOWN to deepest required pelvis drop so stance cleats stay planted flat on y = 0
  const requiredDrop = Math.max(leftLeg.pelvisDrop, rightLeg.pelvisDrop);
  const pelvisY = Math.max(0.62, Math.min(nominalHipY, groundedHipY - requiredDrop));

  // Spine counter-rotation (±12° opposing pelvis-to-shoulder twist during sprints)
  const sprintIntensity = clamp(speed / 7.5, 0, 1);
  const twistWave = Math.cos(effectiveStridePhase) * sprintIntensity;
  let pelvisYaw = twistWave * ATHLETE_DIMS.spineCounterRotMaxRad * 0.65;
  let shoulderYaw = -twistWave * ATHLETE_DIMS.spineCounterRotMaxRad + (player.deceptionTorsoYawRad ?? 0);

  // Opposite arm-to-leg swing with 85°-105° elbow flexion (strictly anterior 0..140°)
  const armSwingAmp =
    clamp(0.18 + sprintIntensity * 0.72, 0.15, 0.92) * moveBlend * (player.walkCalmMode ? 0.45 : 1.0);
  let leftShoulderPitch = -Math.cos(effectiveStridePhase) * armSwingAmp;
  let rightShoulderPitch = Math.cos(effectiveStridePhase) * armSwingAmp;
  let leftShoulderRoll = 0.08 + brakeFactor * 0.25;
  let rightShoulderRoll = -0.08 - brakeFactor * 0.25;
  let leftElbowFlexion = lodSimplified
    ? 88 * DEG
    : clamp((88 + sprintIntensity * 14 + Math.max(0, leftShoulderPitch) * 10) * DEG, 0, ATHLETE_DIMS.maxElbowRad);
  let rightElbowFlexion = lodSimplified
    ? 88 * DEG
    : clamp((88 + sprintIntensity * 14 + Math.max(0, rightShoulderPitch) * 10) * DEG, 0, ATHLETE_DIMS.maxElbowRad);

  // Strike balance arm extension & 3-phase finesse open-hip posture for left-foot R2 curler
  if (player.strike.active) {
    const oppIsLeft = player.strike.foot === 'right';
    const isR2Curler = player.strike.style === 'r2_curler';
    if (isR2Curler) {
      // Open hips 35° on support foot while whipping inside of left instep around ball
      const hipOpenSign = player.strike.foot === 'left' ? -1 : 1;
      pelvisYaw = hipOpenSign * 35 * DEG;
      shoulderYaw = -hipOpenSign * 18 * DEG;
    } else {
      const strikeTwist = (player.strike.phase < 0 ? -1 : 1) * 11 * DEG;
      shoulderYaw = oppIsLeft ? strikeTwist : -strikeTwist;
    }
    if (oppIsLeft) {
      leftShoulderRoll = isR2Curler ? 0.88 : 0.72;
      leftShoulderPitch = 0.25;
      leftElbowFlexion = 32 * DEG;
    } else {
      rightShoulderRoll = isR2Curler ? -0.88 : -0.72;
      rightShoulderPitch = 0.25;
      rightElbowFlexion = 32 * DEG;
    }
  }

  // Goalkeeper Dive or Close-Range Split / K-Block
  let gkDiveAngle = 0;
  let gkDiveReach = 0;
  let gkKBlock = 0;
  if (player.gkIsKBlock && (player.gkDiveProgress ?? 0) > 0.01) {
    gkKBlock = clamp(player.gkDiveProgress ?? 0, 0, 1);
    leftShoulderRoll = 0.95 * gkKBlock;
    rightShoulderRoll = -0.95 * gkKBlock;
    leftElbowFlexion = 22 * DEG;
    rightElbowFlexion = 22 * DEG;
  } else if (player.gkDiveDir && (player.gkDiveProgress ?? 0) > 0.01) {
    const prog = clamp(player.gkDiveProgress ?? 0, 0, 1);
    // Quick explosive launch, full stretch, then grounded slide
    const diveEase = Math.sin(Math.min(1, prog * 1.25) * (Math.PI / 2));
    gkDiveAngle = player.gkDiveDir * diveEase * 1.38;
    gkDiveReach = diveEase;
    leftShoulderPitch = 2.65 * diveEase;
    rightShoulderPitch = 2.65 * diveEase;
    leftShoulderRoll = 0.22;
    rightShoulderRoll = -0.22;
    leftElbowFlexion = 12 * DEG;
    rightElbowFlexion = 12 * DEG;
  }

  // Automated neck scanning tracking ball or pass target + explicit shoulder check offset
  const dxLook = player.lookAtTarget.x - player.position.x;
  const dzLook = player.lookAtTarget.z - player.position.z;
  const targetWorldYaw = Math.atan2(dzLook, dxLook);
  const rawHeadYaw = normalizeAngle(targetWorldYaw - player.yaw);
  const headYaw = clamp(rawHeadYaw * 0.75 + player.scanYawOffset, -65 * DEG, 65 * DEG);
  const lookDist = Math.hypot(dxLook, dzLook);
  const headPitch = clamp(
    Math.atan2(player.lookAtTarget.y - ATHLETE_DIMS.eyeHeight, Math.max(1.2, lookDist)),
    -24 * DEG,
    20 * DEG,
  );

  return {
    pelvisY: gkKBlock > 0.1 ? pelvisY - 0.34 * gkKBlock : pelvisY,
    pelvisYaw,
    torsoPitch,
    torsoBank,
    shoulderYaw,
    chestBreath,
    headYaw,
    headPitch,
    leftLeg,
    rightLeg,
    leftShoulderPitch,
    leftShoulderRoll,
    leftElbowFlexion,
    rightShoulderPitch,
    rightShoulderRoll,
    rightElbowFlexion,
    stridePhase: player.stridePhase,
    lodSimplified,
    gkDiveAngle,
    gkDiveReach,
    gkKBlock,
  };
}

/**
 * Compute capped FPV Micro Head Bob strictly <= 2.5 cm (0.025m).
 */
export function computeFpvHeadBob(stridePhase: number, speedMps: number): number {
  const amp = clamp((speedMps / 7.5) * 0.024, 0, 0.025);
  return Math.sin(stridePhase * 2) * amp;
}

/**
 * Compute dynamic FPV FOV expansion from 65° (idle/jog) up to 75° during sprints.
 */
export function computeFpvSprintFov(speedMps: number): number {
  const t = clamp((speedMps - 2.0) / 5.5, 0, 1);
  return 65 + t * 10;
}
