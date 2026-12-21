import { DribbleStyle, HumanLocomotionState, PlayerRole, FootballOneShotState, isShotTechniqueOneShotState } from './types';

export type FootballPoseBone =
  | 'Hips' | 'Spine' | 'Spine1' | 'Spine2' | 'Neck' | 'Head'
  | 'LeftShoulder' | 'RightShoulder'
  | 'LeftArm' | 'RightArm' | 'LeftForeArm' | 'RightForeArm'
  | 'LeftHand' | 'RightHand'
  | 'LeftUpLeg' | 'RightUpLeg' | 'LeftLeg' | 'RightLeg'
  | 'LeftFoot' | 'RightFoot' | 'LeftToeBase' | 'RightToeBase'
  | 'LeftHandThumb1' | 'LeftHandThumb2' | 'RightHandThumb1' | 'RightHandThumb2'
  | 'LeftHandIndex1' | 'LeftHandIndex2' | 'LeftHandIndex3'
  | 'RightHandIndex1' | 'RightHandIndex2' | 'RightHandIndex3'
  | 'LeftHandMiddle1' | 'LeftHandMiddle2' | 'LeftHandMiddle3'
  | 'RightHandMiddle1' | 'RightHandMiddle2' | 'RightHandMiddle3'
  | 'LeftHandRing1' | 'LeftHandRing2' | 'LeftHandRing3'
  | 'RightHandRing1' | 'RightHandRing2' | 'RightHandRing3'
  | 'LeftHandPinky1' | 'LeftHandPinky2' | 'LeftHandPinky3'
  | 'RightHandPinky1' | 'RightHandPinky2' | 'RightHandPinky3';

export interface FootballPoseEuler {
  pitchDeg: number;
  yawDeg: number;
  rollDeg: number;
}

export type FootballPoseOffsets = Partial<Record<FootballPoseBone, FootballPoseEuler>>;

export interface FootballMotionInput {
  phase: number;
  speedMps: number;
  /** Signed velocity projected onto the player's facing axis (negative while backpedalling). */
  forwardSpeedMps?: number;
  /** Signed velocity projected onto the player's right axis (negative while moving left). */
  lateralSpeedMps?: number;
  /** Signed change in scalar speed; positive accelerates, negative brakes. */
  accelMps2?: number;
  turnRateDegPerSec: number;
  locomotionState: HumanLocomotionState;
  role: PlayerRole;
  dribbleStyle: DribbleStyle | null;
  isShielding: boolean;
  isIntercepting: boolean;
  isBallCarrier: boolean;
  ballSide: -1 | 0 | 1;
  activeAction: FootballOneShotState | null;
  /** Always supplied for digit posing, even when the base rig has its own one-shot clip. */
  handAction?: FootballOneShotState | null;
  goalkeeperReady: boolean;
  actionProgress: number;
  strikeFoot: 'left' | 'right';
  /** Normalized deterministic stumble/recovery weight from opponent feint reaction. */
  stumbleWeight?: number;
  stumbleDirection?: -1 | 1;
}

const TAU = Math.PI * 2;
const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, Number.isFinite(value) ? value : 0));
const smoothstep = (edge0: number, edge1: number, value: number): number => {
  const t = clamp((value - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
const pose = (pitchDeg = 0, yawDeg = 0, rollDeg = 0): FootballPoseEuler => ({
  pitchDeg: clamp(pitchDeg, -32, 32),
  yawDeg: clamp(yawDeg, -28, 28),
  rollDeg: clamp(rollDeg, -28, 28),
});
/** Expanded anatomically-safe limits for explicit full-body one-shot actions (dives, tackles, headers, GK overhead reach). */
const actionPose = (
  pitchDeg = 0,
  yawDeg = 0,
  rollDeg = 0,
  maxPitch = 95,
  maxYaw = 55,
  maxRoll = 80
): FootballPoseEuler => ({
  pitchDeg: clamp(pitchDeg, -maxPitch, maxPitch),
  yawDeg: clamp(yawDeg, -maxYaw, maxYaw),
  rollDeg: clamp(rollDeg, -maxRoll, maxRoll),
});

/**
 * Selects the receiving foot on the side from which the ball approaches.
 * The lateral test is performed in the player's local right-axis, so the result
 * remains correct for every heading and does not depend on world X/Z orientation.
 * Near-centre balls and invalid snapshots preserve the supplied deterministic fallback.
 */
export function resolveReceivingFoot(
  headingDeg: number,
  actorX: number,
  actorZ: number,
  ballX: number,
  ballZ: number,
  fallbackFoot: 'left' | 'right' = 'right'
): 'left' | 'right' {
  if (![headingDeg, actorX, actorZ, ballX, ballZ].every(Number.isFinite)) {
    return fallbackFoot;
  }

  const headingRad = (headingDeg * Math.PI) / 180;
  const rightX = Math.cos(headingRad);
  const rightZ = -Math.sin(headingRad);
  const lateralOffset = (ballX - actorX) * rightX + (ballZ - actorZ) * rightZ;

  if (Math.abs(lateralOffset) < 0.12) return fallbackFoot;
  return lateralOffset > 0 ? 'right' : 'left';
}

/**
 * Compact additive football-specific body language layered over retargeted locomotion.
 * Base optical/artist-authored clips remain authoritative; this layer supplies contextual
 * balance, arm counter-swing, close-control touches, feints, jockey posture and contact bracing.
 */
export function computeFootballMotionPose(input: FootballMotionInput): FootballPoseOffsets {
  const phase = clamp(input.phase, 0, 1);
  const phaseRad = phase * TAU;
  const stride = Math.sin(phaseRad);
  const counterStride = Math.sin(phaseRad + Math.PI);
  const speed = clamp(input.speedMps, 0, 9);
  const isLateralState =
    input.locomotionState === 'strafe_left' ||
    input.locomotionState === 'strafe_right' ||
    input.locomotionState === 'jockey';
  const fallbackForwardSpeed =
    input.locomotionState === 'backward' ? -speed : isLateralState ? 0 : speed;
  const fallbackLateralSpeed =
    input.locomotionState === 'strafe_left' ? -speed :
    input.locomotionState === 'strafe_right' ? speed : 0;
  const forwardSpeed = clamp(input.forwardSpeedMps ?? fallbackForwardSpeed, -9, 9);
  const lateralSpeed = clamp(input.lateralSpeedMps ?? fallbackLateralSpeed, -9, 9);
  const velocityDenominator = Math.max(0.65, speed);
  const forwardRatio = clamp(forwardSpeed / velocityDenominator, -1, 1);
  const lateralRatio = clamp(lateralSpeed / velocityDenominator, -1, 1);
  const acceleration = clamp(input.accelMps2 ?? 0, -12, 12);
  const accelerationLoad = smoothstep(0.8, 6.8, Math.max(0, acceleration));
  const brakingLoad = Math.max(
    smoothstep(1.0, 7.2, Math.max(0, -acceleration)),
    input.locomotionState === 'brake' ? 0.68 : 0
  );
  const run = smoothstep(0.35, 5.4, speed);
  const turn = clamp(input.turnRateDegPerSec / 240, -1, 1);
  const defending =
    input.isIntercepting ? 0.92 :
    input.locomotionState === 'jockey' ? 1 :
    input.isShielding ? 0.48 : 0;
  const carrier = input.isBallCarrier ? 1 : 0;
  const side = input.ballSide === 0 ? 1 : input.ballSide;
  const strikeSign = input.strikeFoot === 'right' ? 1 : -1;
  const actionProgress = clamp(input.actionProgress, 0, 1);
  const actionEnvelope = Math.sin(actionProgress * Math.PI);
  const offsets: FootballPoseOffsets = {};

  // Dynamic athletic running posture: pelvis/thoracic counter-rotation, sprint lean / brake lean-back, lively counter-arm drive.
  const isBrakingState = input.locomotionState === 'brake';
  const spinePitchBase = isBrakingState ? -5.8 : run * 5.6;
  const pelvisYawCounter = -run * 4.5 * stride + turn * -3.8;
  const spineYawCounter = run * 4.2 * stride + turn * -5.2;
  offsets.Hips = pose(isBrakingState ? -1.8 : run * 2.6, pelvisYawCounter, turn * -4.8);
  offsets.Spine = pose(spinePitchBase, spineYawCounter, turn * -2.2);
  offsets.Spine1 = pose(isBrakingState ? -2.2 : run * 2.4, run * 2.2 * stride + turn * 3.0, turn * 1.8);
  offsets.Spine2 = pose(run * 1.0, turn * 2.0, turn * 1.1);

  offsets.LeftArm = pose(-run * 13.5 * stride, 0, -run * 3.2);
  offsets.RightArm = pose(-run * 13.5 * counterStride, 0, run * 3.2);
  offsets.LeftForeArm = pose(-run * 9.5 - run * 4.0 * stride, 0, 0);
  offsets.RightForeArm = pose(-run * 9.5 - run * 4.0 * counterStride, 0, 0);
  offsets.LeftShoulder = pose(0, 0, -run * 2.8);
  offsets.RightShoulder = pose(0, 0, run * 2.8);
  offsets.LeftHand = pose(run * 4.5, 0, -run * 1.8);
  offsets.RightHand = pose(run * 4.5, 0, run * 1.8);

  // Athletic ready stance near zero speed (10-14° knee flexion, 6-8° forward torso lean, 20-28° elbow bend, subtle breathing)
  const readyWeight = (1 - smoothstep(0.08, 1.05, speed)) * (input.activeAction ? 0.15 : 1.0);
  if (readyWeight > 0.01 && input.role !== 'GK') {
    const breath = Math.sin(phaseRad * 1.5);
    const leanDeg = 6.8 + breath * 0.6;
    const kneeDeg = 12.0 + breath * 0.8;
    const elbowDeg = 24.0 + breath * 1.2;
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 2.4 * readyWeight, offsets.Hips?.yawDeg ?? 0, offsets.Hips?.rollDeg ?? 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + leanDeg * readyWeight, offsets.Spine?.yawDeg ?? 0, (offsets.Spine?.rollDeg ?? 0) + breath * 0.5 * readyWeight);
    offsets.LeftUpLeg = pose(5.5 * readyWeight, 0, -2.5 * readyWeight);
    offsets.RightUpLeg = pose(5.5 * readyWeight, 0, 2.5 * readyWeight);
    offsets.LeftLeg = pose(kneeDeg * readyWeight, 0, 0);
    offsets.RightLeg = pose(kneeDeg * readyWeight, 0, 0);
    offsets.LeftFoot = pose(-4.5 * readyWeight, 0, 0);
    offsets.RightFoot = pose(-4.5 * readyWeight, 0, 0);
    offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - 6.0 * readyWeight, 0, -5.5 * readyWeight);
    offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - 6.0 * readyWeight, 0, 5.5 * readyWeight);
    offsets.LeftForeArm = pose((offsets.LeftForeArm?.pitchDeg ?? 0) - elbowDeg * readyWeight, 0, -2.5 * readyWeight);
    offsets.RightForeArm = pose((offsets.RightForeArm?.pitchDeg ?? 0) - elbowDeg * readyWeight, 0, 2.5 * readyWeight);
  }

  // Role-aware football body language: every position keeps a distinct athletic intention.
  if (input.role === 'GK') {
    // Goalkeeper set is a deliberate command/idle reaction, not a permanent crouch while sprinting.
    const keeperActionActive = input.activeAction === 'goalkeeper_dive_left' ||
      input.activeAction === 'goalkeeper_dive_right' ||
      input.activeAction === 'goalkeeper_claim' ||
      input.activeAction === 'goalkeeper_punch';
    const ready = input.goalkeeperReady ? 1 : speed < 0.25 && !keeperActionActive ? 0.78 : 0.08;
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 7.5 * ready, 0, 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 8.5 * ready, 0, 0);
    offsets.LeftUpLeg = pose(9 * ready, 0, -11 * ready);
    offsets.RightUpLeg = pose(9 * ready, 0, 11 * ready);
    offsets.LeftLeg = pose(18 * ready, 0, 0);
    offsets.RightLeg = pose(18 * ready, 0, 0);
    offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - 24 * ready, 0, -18 * ready);
    offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - 24 * ready, 0, 18 * ready);
    offsets.LeftForeArm = pose(-28 * ready, 0, -8 * ready);
    offsets.RightForeArm = pose(-28 * ready, 0, 8 * ready);
    offsets.LeftHand = pose(6 * ready, 0, -5 * ready);
    offsets.RightHand = pose(6 * ready, 0, 5 * ready);
  } else if (input.role === 'CB' || input.role === 'RB' || input.role === 'LB' || input.role === 'CDM') {
    // Defensive roles stay compact and side-on to scan lanes and protect the central channel.
    const openSide = input.role === 'LB' ? -1 : input.role === 'RB' ? 1 : 0;
    offsets.Hips = pose(offsets.Hips?.pitchDeg ?? 0, openSide * 1.5, 0);
    offsets.Spine = pose(offsets.Spine?.pitchDeg ?? 0, -openSide * 1.2, 0);
    if (input.locomotionState === 'backward' || input.locomotionState === 'jockey') {
      offsets.LeftUpLeg = pose(2, 0, -4);
      offsets.RightUpLeg = pose(2, 0, 4);
    }
  } else if (input.role === 'CM') {
    // Central midfielders keep a balanced trunk and relaxed arms for frequent scanning and reorientation.
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 0.8, turn * 1.8, turn * -0.8);
    offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - 1.2, 0, -1.5);
    offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - 1.2, 0, 1.5);
  } else if (input.role === 'RW' || input.role === 'LW') {
    const flank = input.role === 'RW' ? 1 : -1;
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + run * 1.2, offsets.Hips?.yawDeg ?? 0, (offsets.Hips?.rollDeg ?? 0) + flank * run * 1.8);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + run * 2.2, offsets.Spine?.yawDeg ?? 0, (offsets.Spine?.rollDeg ?? 0) - flank * run * 2.4);
    offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - run * 1.2, 0, -flank * 2);
    offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - run * 1.2, 0, flank * 2);
  } else if (input.role === 'ST') {
    // Striker acceleration posture: forward intent with compact arms while preserving stride counter-twist.
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + run * 2.4, offsets.Hips?.yawDeg ?? 0, offsets.Hips?.rollDeg ?? 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + run * 3.2, offsets.Spine?.yawDeg ?? 0, offsets.Spine?.rollDeg ?? 0);
    offsets.LeftForeArm = pose((offsets.LeftForeArm?.pitchDeg ?? 0) - run * 1.5, 0, -1.5);
    offsets.RightForeArm = pose((offsets.RightForeArm?.pitchDeg ?? 0) - run * 1.5, 0, 1.5);
  }

  // Every hard change of heading uses crisp opposing trunk counter-rotation, banking roll, and planted-foot edge.
  if (Math.abs(turn) > 0.08) {
    offsets.Hips = pose(offsets.Hips?.pitchDeg ?? 0, -turn * 4.2, -turn * 4.6);
    offsets.Spine = pose(offsets.Spine?.pitchDeg ?? 0, turn * 6.5, turn * 4.0);
    offsets.Spine1 = pose(offsets.Spine1?.pitchDeg ?? 0, turn * 2.8, turn * 1.6);
    offsets.LeftFoot = pose(0, 0, turn > 0 ? -turn * 3.8 : -turn * 1.6);
    offsets.RightFoot = pose(0, 0, turn < 0 ? -turn * 3.8 : -turn * 1.6);
  }

  // Tactical defensive base: low centre of mass, open hips, soft knees and balanced arms.
  if (defending > 0) {
    const roleFactor = input.role === 'CB' || input.role === 'RB' || input.role === 'LB' || input.role === 'CDM' ? 1 : 0.82;
    const amount = defending * roleFactor;
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 2.5 * amount, 0, 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 4.5 * amount, 0, 0);
    offsets.LeftUpLeg = pose(3 * amount, 0, -10 * amount);
    offsets.RightUpLeg = pose(3 * amount, 0, 10 * amount);
    offsets.LeftLeg = pose(7.5 * amount, 0, 0);
    offsets.RightLeg = pose(7.5 * amount, 0, 0);
    offsets.LeftShoulder = pose(0, 0, -7 * amount);
    offsets.RightShoulder = pose(0, 0, 7 * amount);
    offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - 7 * amount, 0, -13 * amount);
    offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - 7 * amount, 0, 13 * amount);
    offsets.LeftForeArm = pose(-13 * amount, 0, -4 * amount);
    offsets.RightForeArm = pose(-13 * amount, 0, 4 * amount);

    // Interception adds a repeatable, controlled lead-foot jab and torso reach rather than a frozen squat.
    if (input.isIntercepting) {
      const interceptPulse = Math.pow(Math.max(0, Math.sin(phaseRad)), 1.35);
      const leadSign = side;
      const leadLeg = pose(11 * interceptPulse, leadSign * 3 * interceptPulse, -leadSign * 5 * interceptPulse);
      const trailingLeg = pose(2 * interceptPulse, -leadSign * 1.5 * interceptPulse, leadSign * 2 * interceptPulse);
      if (leadSign > 0) {
        offsets.RightUpLeg = leadLeg;
        offsets.RightLeg = pose(18 * interceptPulse, 0, 0);
        offsets.RightFoot = pose(-7 * interceptPulse, 0, 0);
        offsets.LeftUpLeg = trailingLeg;
      } else {
        offsets.LeftUpLeg = leadLeg;
        offsets.LeftLeg = pose(18 * interceptPulse, 0, 0);
        offsets.LeftFoot = pose(-7 * interceptPulse, 0, 0);
        offsets.RightUpLeg = trailingLeg;
      }
      offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 2.8 * interceptPulse, leadSign * 2 * interceptPulse, 0);
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 3.2 * interceptPulse, -leadSign * 2.5 * interceptPulse, 0);
      offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - 3 * interceptPulse, 0, -6 * interceptPulse);
      offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - 3 * interceptPulse, 0, 6 * interceptPulse);
    }
  }

  // Shielding turns hips/trunk away from the defender while widening elbows and arms for balance.
  if (input.isShielding || input.dribbleStyle === 'shield-carry') {
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 1.8, -side * 6.5, offsets.Hips?.rollDeg ?? 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 3.8, -side * 9.5, 0);
    offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - 7, -side * 2.5, -22);
    offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - 7, -side * 2.5, 22);
    offsets.LeftForeArm = pose(-24, 0, -7);
    offsets.RightForeArm = pose(-24, 0, 7);
  }

  // Close-control and skill moves add foot rhythm and full-body deception without teleporting joints.
  if (carrier && input.dribbleStyle) {
    const touch = Math.sin(phaseRad * 2);
    const sway = Math.sin(phaseRad);
    const style = input.dribbleStyle;
    if (style === 'close-control') {
      offsets.Hips = pose(offsets.Hips?.pitchDeg ?? 0, sway * 3.8, touch * 1.8);
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 2.5, -sway * 4.2, -touch * 1.5);
      offsets.LeftFoot = pose(touch * 4.5, 0, 0);
      offsets.RightFoot = pose(-touch * 4.5, 0, 0);
      offsets.LeftToeBase = pose(3.2 + touch * 2, 0, 0);
      offsets.RightToeBase = pose(3.2 - touch * 2, 0, 0);
    } else if (style === 'sprint-push') {
      const push = Math.sin(phaseRad);
      offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 4, 0, 0);
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 5.5, 0, 0);
      offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - 3, 0, -2);
      offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - 3, 0, 2);
      offsets.LeftUpLeg = pose(7 + Math.max(0, push) * 5, 0, 0);
      offsets.RightUpLeg = pose(7 + Math.max(0, -push) * 5, 0, 0);
      offsets.LeftFoot = pose(-5 * Math.max(0, push), 0, 0);
      offsets.RightFoot = pose(-5 * Math.max(0, -push), 0, 0);
      offsets.LeftToeBase = pose(5 + 3 * Math.max(0, push), 0, 0);
      offsets.RightToeBase = pose(5 + 3 * Math.max(0, -push), 0, 0);
    } else if (style === 'inside-cut' || style === 'cut-inside' || style === 'outside-cut' || style === 'cut-outside') {
      const cutDirection = style === 'inside-cut' || style === 'cut-inside' ? 1 : -1;
      const load = smoothstep(0.06, 0.52, (sway + 1) * 0.5) *
        (1 - smoothstep(0.68, 0.98, (sway + 1) * 0.5));
      const plantLeft = sway >= 0;
      offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 3 + 2 * load, cutDirection * (8.5 + 2 * load), -cutDirection * (5.5 + 3 * load));
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 5 + 2 * load, -cutDirection * 5, cutDirection * 8.5);
      offsets.Spine1 = pose(1.5 + load, -cutDirection * 2.5, cutDirection * 3);
      offsets.Spine2 = pose(1, -cutDirection * 1.5, cutDirection * 2);
      offsets.Neck = pose(-1.5, cutDirection * 3.5, 0);
      offsets.Head = pose(-1, -cutDirection * 5, 0);
      offsets.LeftUpLeg = pose(plantLeft ? 7 + 4 * load : 13 + 5 * load, 0, -cutDirection * (plantLeft ? 5 : 8));
      offsets.RightUpLeg = pose(plantLeft ? 13 + 5 * load : 7 + 4 * load, 0, cutDirection * (plantLeft ? 8 : 5));
      offsets.LeftLeg = pose(plantLeft ? 14 * load : 22 * load, 0, 0);
      offsets.RightLeg = pose(plantLeft ? 22 * load : 14 * load, 0, 0);
      offsets.LeftFoot = pose(plantLeft ? 3 : 9 * load, 0, -cutDirection * (plantLeft ? 10 : 3) * load);
      offsets.RightFoot = pose(plantLeft ? 9 * load : 3, 0, cutDirection * (plantLeft ? 3 : 10) * load);
      offsets.LeftToeBase = pose(
        plantLeft ? 2 : 9 * load,
        cutDirection * (plantLeft ? 1 : -1) * 3 * load,
        cutDirection * 2 * load
      );
      offsets.RightToeBase = pose(
        plantLeft ? 9 * load : 2,
        -cutDirection * (plantLeft ? 1 : -1) * 3 * load,
        -cutDirection * 2 * load
      );
    } else if (style === 'body-feint' || style === 'beat-defender') {
      const feintLoad = smoothstep(0.1, 0.78, (sway + 1) * 0.5);
      const release = 1 - smoothstep(0.52, 0.98, (sway + 1) * 0.5);
      const fakeSide = sway >= 0 ? 1 : -1;
      offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 2 + 2 * feintLoad, sway * 10, -sway * 5);
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 3, -sway * 8, sway * 7);
      offsets.Spine1 = pose(2 * feintLoad, -sway * 3, sway * 2);
      offsets.Neck = pose(-2 * feintLoad, sway * 5, 0);
      offsets.Head = pose(-1, -sway * 8, 0);
      offsets.LeftArm = pose(-5 - sway * 4, 0, -10 - sway * 5);
      offsets.RightArm = pose(-5 + sway * 4, 0, 10 - sway * 5);
      offsets.LeftForeArm = pose(-15, 0, -3);
      offsets.RightForeArm = pose(-15, 0, 3);
      offsets.LeftUpLeg = pose(fakeSide > 0 ? 11 * feintLoad : 5 * release, 0, fakeSide > 0 ? -8 * feintLoad : 0);
      offsets.RightUpLeg = pose(fakeSide < 0 ? 11 * feintLoad : 5 * release, 0, fakeSide < 0 ? 8 * feintLoad : 0);
      offsets.LeftFoot = pose(fakeSide > 0 ? -7 * feintLoad : 3 * release, 0, -fakeSide * 5 * feintLoad);
      offsets.RightFoot = pose(fakeSide < 0 ? -7 * feintLoad : 3 * release, 0, fakeSide * 5 * feintLoad);
      offsets.LeftToeBase = pose(3 + 4 * release, 0, 0);
      offsets.RightToeBase = pose(3 + 4 * release, 0, 0);
    } else if (style === 'stepover') {
      const step = Math.sin(phaseRad * 2);
      const lift = smoothstep(-0.25, 0.92, Math.abs(step));
      const leftLead = step >= 0;
      offsets.LeftUpLeg = pose(leftLead ? 15 + 7 * lift : 2, 0, leftLead ? -5 : 0);
      offsets.RightUpLeg = pose(leftLead ? 2 : 15 + 7 * lift, 0, leftLead ? 0 : 5);
      offsets.LeftLeg = pose(leftLead ? 19 * lift : 4, 0, 0);
      offsets.RightLeg = pose(leftLead ? 4 : 19 * lift, 0, 0);
      offsets.LeftFoot = pose(leftLead ? -8 * lift : 2, 0, 0);
      offsets.RightFoot = pose(leftLead ? 2 : -8 * lift, 0, 0);
      offsets.LeftToeBase = pose(leftLead ? 7 * lift : 2, 0, 0);
      offsets.RightToeBase = pose(leftLead ? 2 : 7 * lift, 0, 0);
      offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 2, sway * 3, -sway * 2);
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 2, sway * 3, 0);
      offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - 3, 0, -10);
      offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - 3, 0, 10);
    } else if (style === 'double-touch') {
      // Two quick inside/outside touches: the ball changes lane while the shoulders sell the opposite cue.
      const touchBeat = Math.sin(phaseRad * 2);
      const snap = Math.sin(phaseRad * 2);
      const leadLeft = snap >= 0;
      offsets.Hips = pose(
        (offsets.Hips?.pitchDeg ?? 0) + 2.2,
        -touchBeat * 5.5,
        touchBeat * 3.2
      );
      offsets.Spine = pose(
        (offsets.Spine?.pitchDeg ?? 0) + 3.2,
        touchBeat * 6.5,
        -touchBeat * 3.8
      );
      offsets.Spine1 = pose(1.5, touchBeat * 2.5, -touchBeat * 1.4);
      offsets.Head = pose(-1.5, -touchBeat * 6, 0);
      offsets.LeftUpLeg = pose(leadLeft ? 16 : 8, 0, leadLeft ? -7 : 2);
      offsets.RightUpLeg = pose(leadLeft ? 8 : 16, 0, leadLeft ? -2 : 7);
      offsets.LeftLeg = pose(leadLeft ? 18 : 8, 0, 0);
      offsets.RightLeg = pose(leadLeft ? 8 : 18, 0, 0);
      offsets.LeftFoot = pose(leadLeft ? -8 : 4, 0, leadLeft ? -7 : 3);
      offsets.RightFoot = pose(leadLeft ? 4 : -8, 0, leadLeft ? -3 : 7);
      offsets.LeftToeBase = pose(leadLeft ? 8 : 3, 0, 0);
      offsets.RightToeBase = pose(leadLeft ? 3 : 8, 0, 0);
      offsets.LeftArm = pose(-8 - touchBeat * 3, 0, -13 + touchBeat * 5);
      offsets.RightArm = pose(-8 + touchBeat * 3, 0, 13 + touchBeat * 5);
    } else if (style === 'ball-roll') {
      // Sole-drag across the body: low hips, relaxed planted support leg, rolling foot and counterbalance.
      const roll = Math.sin(phaseRad);
      const rollLoad = Math.abs(roll);
      const rollSide = Math.sign(roll) || 1;
      offsets.Hips = pose(
        (offsets.Hips?.pitchDeg ?? 0) + 3.5,
        -roll * 4,
        -roll * 3
      );
      offsets.Spine = pose(
        (offsets.Spine?.pitchDeg ?? 0) + 4.5,
        roll * 5.5,
        roll * 2.5
      );
      offsets.LeftUpLeg = pose(8 + 4 * rollLoad, 0, -rollSide * 4);
      offsets.RightUpLeg = pose(8 + 4 * rollLoad, 0, rollSide * 4);
      offsets.LeftLeg = pose(8 + 5 * rollLoad, 0, 0);
      offsets.RightLeg = pose(8 + 5 * rollLoad, 0, 0);
      offsets.LeftFoot = pose(-3 * rollLoad, rollSide * 8, -rollSide * 5);
      offsets.RightFoot = pose(-3 * rollLoad, -rollSide * 8, rollSide * 5);
      offsets.LeftToeBase = pose(4 + 3 * rollLoad, rollSide * 4, 0);
      offsets.RightToeBase = pose(4 + 3 * rollLoad, -rollSide * 4, 0);
      offsets.LeftArm = pose(-9, 0, -12 - rollSide * 3);
      offsets.RightArm = pose(-9, 0, 12 + rollSide * 3);
    } else if (style === 'stop-and-go') {
      const crouch = 1 - smoothstep(0.12, 0.84, (Math.sin(phaseRad) + 1) * 0.5);
      const brake = 1 - smoothstep(0.3, 0.82, (Math.sin(phaseRad) + 1) * 0.5);
      offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 5 * crouch, 0, sway * 2);
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 7 * crouch, 0, 0);
      offsets.LeftUpLeg = pose(5 + 5 * crouch, 0, 0);
      offsets.RightUpLeg = pose(5 + 5 * crouch, 0, 0);
      offsets.LeftLeg = pose(12 * brake, 0, 0);
      offsets.RightLeg = pose(12 * brake, 0, 0);
      offsets.LeftFoot = pose(-7 * brake, 0, 0);
      offsets.RightFoot = pose(-7 * brake, 0, 0);
      offsets.LeftToeBase = pose(5 * brake, 0, 0);
      offsets.RightToeBase = pose(5 * brake, 0, 0);
    } else if (style === 'turn-with-ball') {
      const pivotLeft = sway >= 0;
      const pivot = Math.abs(sway);
      offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 1.5, 11 * sway, -4 * sway);
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 3, -7 * sway, 5 * sway);
      offsets.Spine1 = pose(2 * sway, -4 * sway, 2.5 * sway);
      offsets.Spine2 = pose(1.2 * sway, -2.5 * sway, 1.2 * sway);
      offsets.Neck = pose(-2 * sway, -6 * sway, 0);
      offsets.Head = pose(-1 * sway, -9 * sway, 0);
      offsets.LeftUpLeg = pose(pivotLeft ? 10 : 16 * pivot, 0, pivotLeft ? -5 : -8 * pivot);
      offsets.RightUpLeg = pose(pivotLeft ? 16 * pivot : 10, 0, pivotLeft ? 8 * pivot : 5);
      offsets.LeftLeg = pose(pivotLeft ? 8 * pivot : 20 * pivot, 0, 0);
      offsets.RightLeg = pose(pivotLeft ? 20 * pivot : 8 * pivot, 0, 0);
      offsets.LeftFoot = pose(pivotLeft ? 3 : 8 * pivot, 0, pivotLeft ? -12 * pivot : -3 * pivot);
      offsets.RightFoot = pose(pivotLeft ? 8 * pivot : 3, 0, pivotLeft ? 3 * pivot : 12 * pivot);
      offsets.LeftToeBase = pose(pivotLeft ? 7 * pivot : 3, 0, 0);
      offsets.RightToeBase = pose(pivotLeft ? 3 : 7 * pivot, 0, 0);
    } else if (style === 'heavy-touch-recover') {
      const brace = smoothstep(0.12, 0.68, (sway + 1) * 0.5);
      offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 5, 2 * sway, 0);
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 8, -3 * sway, 0);
      offsets.Spine1 = pose(3 * brace, 0, 0);
      offsets.LeftArm = pose(-9, 0, -10 - 5 * brace);
      offsets.RightArm = pose(-9, 0, 10 + 5 * brace);
      offsets.LeftUpLeg = pose(7 + 3 * brace, 0, 0);
      offsets.RightUpLeg = pose(7 + 3 * brace, 0, 0);
      offsets.LeftFoot = pose(4 * brace, 0, 0);
      offsets.RightFoot = pose(4 * brace, 0, 0);
      offsets.LeftToeBase = pose(3 + 4 * brace, 0, 0);
      offsets.RightToeBase = pose(3 + 4 * brace, 0, 0);
    }
  }

  // Velocity-aware footwork layer. Unlike a generic run-cycle offset, this reacts to
  // signed travel direction and acceleration so backpedals, lateral shuffles, explosive
  // first steps, hard stops and planted turns each have a recognizably different silhouette.
  if (!input.activeAction && !input.handAction) {
    if (accelerationLoad > 0.01) {
      offsets.Hips = pose(
        (offsets.Hips?.pitchDeg ?? 0) + 1.8 * accelerationLoad,
        offsets.Hips?.yawDeg ?? 0,
        offsets.Hips?.rollDeg ?? 0
      );
      offsets.Spine = pose(
        (offsets.Spine?.pitchDeg ?? 0) + 5.2 * accelerationLoad,
        offsets.Spine?.yawDeg ?? 0,
        offsets.Spine?.rollDeg ?? 0
      );
      offsets.LeftArm = pose(
        (offsets.LeftArm?.pitchDeg ?? 0) - 3.5 * accelerationLoad,
        offsets.LeftArm?.yawDeg ?? 0,
        (offsets.LeftArm?.rollDeg ?? 0) - 2.5 * accelerationLoad
      );
      offsets.RightArm = pose(
        (offsets.RightArm?.pitchDeg ?? 0) - 3.5 * accelerationLoad,
        offsets.RightArm?.yawDeg ?? 0,
        (offsets.RightArm?.rollDeg ?? 0) + 2.5 * accelerationLoad
      );
    }

    if (brakingLoad > 0.01) {
      const brakePhase = (Math.sin(phaseRad) + 1) * 0.5;
      const lead = smoothstep(0.18, 0.82, brakePhase);
      offsets.Hips = pose(
        (offsets.Hips?.pitchDeg ?? 0) - 1.8 * brakingLoad,
        offsets.Hips?.yawDeg ?? 0,
        offsets.Hips?.rollDeg ?? 0
      );
      offsets.Spine = pose(
        (offsets.Spine?.pitchDeg ?? 0) - 5.0 * brakingLoad,
        offsets.Spine?.yawDeg ?? 0,
        offsets.Spine?.rollDeg ?? 0
      );
      offsets.LeftUpLeg = pose(
        (offsets.LeftUpLeg?.pitchDeg ?? 0) + (7 + 4 * lead) * brakingLoad,
        offsets.LeftUpLeg?.yawDeg ?? 0,
        offsets.LeftUpLeg?.rollDeg ?? 0
      );
      offsets.RightUpLeg = pose(
        (offsets.RightUpLeg?.pitchDeg ?? 0) + (11 - 4 * lead) * brakingLoad,
        offsets.RightUpLeg?.yawDeg ?? 0,
        offsets.RightUpLeg?.rollDeg ?? 0
      );
      offsets.LeftLeg = pose((offsets.LeftLeg?.pitchDeg ?? 0) + 13 * brakingLoad, 0, 0);
      offsets.RightLeg = pose((offsets.RightLeg?.pitchDeg ?? 0) + 13 * brakingLoad, 0, 0);
      offsets.LeftFoot = pose((offsets.LeftFoot?.pitchDeg ?? 0) - 5 * brakingLoad, 0, 0);
      offsets.RightFoot = pose((offsets.RightFoot?.pitchDeg ?? 0) - 5 * brakingLoad, 0, 0);
      offsets.LeftArm = pose(
        (offsets.LeftArm?.pitchDeg ?? 0) - 5 * brakingLoad,
        0,
        (offsets.LeftArm?.rollDeg ?? 0) - 4 * brakingLoad
      );
      offsets.RightArm = pose(
        (offsets.RightArm?.pitchDeg ?? 0) - 5 * brakingLoad,
        0,
        (offsets.RightArm?.rollDeg ?? 0) + 4 * brakingLoad
      );
    }

    const backpedalLoad =
      smoothstep(0.2, 0.72, Math.max(0, -forwardRatio)) *
      smoothstep(0.25, 1.0, speed);
    if (backpedalLoad > 0.01) {
      const step = Math.sin(phaseRad);
      offsets.Hips = pose(
        (offsets.Hips?.pitchDeg ?? 0) - 2.2 * backpedalLoad,
        (offsets.Hips?.yawDeg ?? 0) - turn * 2.5 * backpedalLoad,
        (offsets.Hips?.rollDeg ?? 0)
      );
      offsets.Spine = pose(
        (offsets.Spine?.pitchDeg ?? 0) - 3.8 * backpedalLoad,
        (offsets.Spine?.yawDeg ?? 0) + turn * 3 * backpedalLoad,
        (offsets.Spine?.rollDeg ?? 0)
      );
      offsets.LeftUpLeg = pose(
        (offsets.LeftUpLeg?.pitchDeg ?? 0) + 8 * backpedalLoad + Math.max(0, step) * 5 * backpedalLoad,
        0,
        (offsets.LeftUpLeg?.rollDeg ?? 0) - 3 * backpedalLoad
      );
      offsets.RightUpLeg = pose(
        (offsets.RightUpLeg?.pitchDeg ?? 0) + 8 * backpedalLoad + Math.max(0, -step) * 5 * backpedalLoad,
        0,
        (offsets.RightUpLeg?.rollDeg ?? 0) + 3 * backpedalLoad
      );
      offsets.LeftLeg = pose((offsets.LeftLeg?.pitchDeg ?? 0) + 12 * backpedalLoad, 0, 0);
      offsets.RightLeg = pose((offsets.RightLeg?.pitchDeg ?? 0) + 12 * backpedalLoad, 0, 0);
      offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - 5 * backpedalLoad, 0, -8 * backpedalLoad);
      offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - 5 * backpedalLoad, 0, 8 * backpedalLoad);
      offsets.LeftFoot = pose((offsets.LeftFoot?.pitchDeg ?? 0) + 4 * backpedalLoad, 0, 0);
      offsets.RightFoot = pose((offsets.RightFoot?.pitchDeg ?? 0) + 4 * backpedalLoad, 0, 0);
    }

    const lateralLoad =
      smoothstep(0.16, 0.55, Math.abs(lateralRatio)) *
      smoothstep(0.25, 1.0, speed);
    if (lateralLoad > 0.01) {
      const lateralSign = Math.sign(lateralRatio);
      const shuffle = Math.sin(phaseRad);
      const leftLead = (shuffle + 1) * 0.5;
      offsets.Hips = pose(
        (offsets.Hips?.pitchDeg ?? 0) + 1.2 * lateralLoad,
        (offsets.Hips?.yawDeg ?? 0) + lateralSign * 2.8 * lateralLoad,
        (offsets.Hips?.rollDeg ?? 0) - lateralSign * 5.2 * lateralLoad
      );
      offsets.Spine = pose(
        (offsets.Spine?.pitchDeg ?? 0) + 2.0 * lateralLoad,
        (offsets.Spine?.yawDeg ?? 0) - lateralSign * 2.0 * lateralLoad,
        (offsets.Spine?.rollDeg ?? 0) + lateralSign * 3.6 * lateralLoad
      );
      offsets.LeftUpLeg = pose(
        (offsets.LeftUpLeg?.pitchDeg ?? 0) + (5 + 6 * (1 - leftLead)) * lateralLoad,
        0,
        (offsets.LeftUpLeg?.rollDeg ?? 0) - lateralSign * 7 * lateralLoad
      );
      offsets.RightUpLeg = pose(
        (offsets.RightUpLeg?.pitchDeg ?? 0) + (5 + 6 * leftLead) * lateralLoad,
        0,
        (offsets.RightUpLeg?.rollDeg ?? 0) + lateralSign * 7 * lateralLoad
      );
      offsets.LeftLeg = pose((offsets.LeftLeg?.pitchDeg ?? 0) + 8 * lateralLoad, 0, 0);
      offsets.RightLeg = pose((offsets.RightLeg?.pitchDeg ?? 0) + 8 * lateralLoad, 0, 0);
      offsets.LeftFoot = pose(
        (offsets.LeftFoot?.pitchDeg ?? 0) + 2 * lateralLoad,
        -lateralSign * 4.5 * lateralLoad,
        -lateralSign * 2.5 * lateralLoad
      );
      offsets.RightFoot = pose(
        (offsets.RightFoot?.pitchDeg ?? 0) + 2 * lateralLoad,
        -lateralSign * 4.5 * lateralLoad,
        lateralSign * 2.5 * lateralLoad
      );
      offsets.LeftArm = pose(
        (offsets.LeftArm?.pitchDeg ?? 0) - 3 * lateralLoad,
        0,
        (offsets.LeftArm?.rollDeg ?? 0) - lateralSign * 7 * lateralLoad
      );
      offsets.RightArm = pose(
        (offsets.RightArm?.pitchDeg ?? 0) - 3 * lateralLoad,
        0,
        (offsets.RightArm?.rollDeg ?? 0) + lateralSign * 7 * lateralLoad
      );
    }

    const pivotLoad = smoothstep(0.08, 0.48, Math.abs(turn)) * smoothstep(0.25, 1.4, speed);
    if (pivotLoad > 0.01) {
      const pivotSign = Math.sign(turn);
      const pivotPhase = (Math.sin(phaseRad) + 1) * 0.5;
      offsets.Hips = pose(
        (offsets.Hips?.pitchDeg ?? 0) + 1.2 * pivotLoad,
        (offsets.Hips?.yawDeg ?? 0) - pivotSign * 3.5 * pivotLoad,
        (offsets.Hips?.rollDeg ?? 0) - pivotSign * 3.2 * pivotLoad
      );
      offsets.Spine = pose(
        (offsets.Spine?.pitchDeg ?? 0) + 1.5 * pivotLoad,
        (offsets.Spine?.yawDeg ?? 0) + pivotSign * 4.5 * pivotLoad,
        (offsets.Spine?.rollDeg ?? 0) + pivotSign * 2.4 * pivotLoad
      );
      // The outside support foot braces while the inside foot releases for the next step.
      offsets.LeftFoot = pose(
        (offsets.LeftFoot?.pitchDeg ?? 0) - 2 * pivotLoad,
        (offsets.LeftFoot?.yawDeg ?? 0) - pivotSign * (3 + 3 * pivotPhase) * pivotLoad,
        (offsets.LeftFoot?.rollDeg ?? 0)
      );
      offsets.RightFoot = pose(
        (offsets.RightFoot?.pitchDeg ?? 0) - 2 * pivotLoad,
        (offsets.RightFoot?.yawDeg ?? 0) + pivotSign * (3 + 3 * (1 - pivotPhase)) * pivotLoad,
        (offsets.RightFoot?.rollDeg ?? 0)
      );
      offsets.LeftUpLeg = pose(
        (offsets.LeftUpLeg?.pitchDeg ?? 0) + 3 * pivotLoad,
        (offsets.LeftUpLeg?.yawDeg ?? 0) - pivotSign * 2.5 * pivotLoad,
        (offsets.LeftUpLeg?.rollDeg ?? 0)
      );
      offsets.RightUpLeg = pose(
        (offsets.RightUpLeg?.pitchDeg ?? 0) + 3 * pivotLoad,
        (offsets.RightUpLeg?.yawDeg ?? 0) + pivotSign * 2.5 * pivotLoad,
        (offsets.RightUpLeg?.rollDeg ?? 0)
      );
    }
  }

  // Stumble recovery is a compact biomechanical balance loss layered over locomotion.
  // It never replaces authored one-shot tackles, strikes, headers or goalkeeper actions.
  const stumbleWeight = clamp(input.stumbleWeight ?? 0, 0, 1);
  if (stumbleWeight > 0.01 && !input.activeAction && !input.handAction) {
    const stumbleSide = input.stumbleDirection === -1 ? -1 : 1;
    offsets.Hips = pose(
      (offsets.Hips?.pitchDeg ?? 0) + 1.8 * stumbleWeight,
      (offsets.Hips?.yawDeg ?? 0) + stumbleSide * 3.5 * stumbleWeight,
      (offsets.Hips?.rollDeg ?? 0) + stumbleSide * 10 * stumbleWeight
    );
    offsets.Spine = pose(
      (offsets.Spine?.pitchDeg ?? 0) + 2.5 * stumbleWeight,
      (offsets.Spine?.yawDeg ?? 0) - stumbleSide * 5.5 * stumbleWeight,
      (offsets.Spine?.rollDeg ?? 0) - stumbleSide * 15 * stumbleWeight
    );
    offsets.Spine1 = pose(
      (offsets.Spine1?.pitchDeg ?? 0) + 1.5 * stumbleWeight,
      (offsets.Spine1?.yawDeg ?? 0) - stumbleSide * 2.5 * stumbleWeight,
      (offsets.Spine1?.rollDeg ?? 0) - stumbleSide * 5 * stumbleWeight
    );
    offsets.LeftArm = pose(
      (offsets.LeftArm?.pitchDeg ?? 0) - 10 * stumbleWeight,
      0,
      (offsets.LeftArm?.rollDeg ?? 0) - stumbleSide * 21 * stumbleWeight
    );
    offsets.RightArm = pose(
      (offsets.RightArm?.pitchDeg ?? 0) - 8 * stumbleWeight,
      0,
      (offsets.RightArm?.rollDeg ?? 0) + stumbleSide * 13 * stumbleWeight
    );
    offsets.LeftForeArm = pose(
      (offsets.LeftForeArm?.pitchDeg ?? 0) - 7 * stumbleWeight,
      0,
      -stumbleSide * 7 * stumbleWeight
    );
    offsets.RightForeArm = pose(
      (offsets.RightForeArm?.pitchDeg ?? 0) - 5 * stumbleWeight,
      0,
      stumbleSide * 5 * stumbleWeight
    );
    offsets.LeftUpLeg = pose(
      (offsets.LeftUpLeg?.pitchDeg ?? 0) + 6 * stumbleWeight,
      0,
      -stumbleSide * 4 * stumbleWeight
    );
    offsets.RightUpLeg = pose(
      (offsets.RightUpLeg?.pitchDeg ?? 0) + 10 * stumbleWeight,
      0,
      stumbleSide * 5 * stumbleWeight
    );
    offsets.LeftLeg = pose((offsets.LeftLeg?.pitchDeg ?? 0) + 14 * stumbleWeight, 0, 0);
    offsets.RightLeg = pose((offsets.RightLeg?.pitchDeg ?? 0) + 10 * stumbleWeight, 0, 0);
  }

  // Goalkeeper save variants share one normalized-time clock but retain different silhouettes.
  // Every state is procedural over the current clip, so existing rigs need no new asset to run.
  const gkAction = input.activeAction;
  const gkLeft = gkAction === 'goalkeeper_dive_left' ||
    gkAction === 'goalkeeper_dive_left_low' ||
    gkAction === 'goalkeeper_dive_left_high' ||
    gkAction === 'goalkeeper_parry_left' ||
    gkAction === 'goalkeeper_tip_over_left';
  const gkRight = gkAction === 'goalkeeper_dive_right' ||
    gkAction === 'goalkeeper_dive_right_low' ||
    gkAction === 'goalkeeper_dive_right_high' ||
    gkAction === 'goalkeeper_parry_right' ||
    gkAction === 'goalkeeper_tip_over_right';
  const isGkParryAction = gkAction === 'goalkeeper_parry_left' || gkAction === 'goalkeeper_parry_right';
  const isKeeperTipOver = gkAction === 'goalkeeper_tip_over' ||
    gkAction === 'goalkeeper_tip_over_left' ||
    gkAction === 'goalkeeper_tip_over_right';
  const isKeeperHighDive = gkAction === 'goalkeeper_dive_left_high' || gkAction === 'goalkeeper_dive_right_high';
  const isKeeperLowDive = gkAction === 'goalkeeper_dive_left_low' || gkAction === 'goalkeeper_dive_right_low';
  if (input.activeAction === 'celebration_goal') {
    // Readable, restrained goal payoff: arms rise, chest opens and the player settles
    // back into a balanced stance on the same deterministic one-shot clock.
    const celebrationLift = smoothstep(0.04, 0.34, actionProgress);
    const celebrationHold = 1 - smoothstep(0.68, 0.98, actionProgress);
    const armPump = Math.sin(actionProgress * Math.PI * 4) * celebrationHold;
    offsets.Hips = actionPose(
      (offsets.Hips?.pitchDeg ?? 0) - 4 * celebrationLift + 2 * celebrationHold,
      (offsets.Hips?.yawDeg ?? 0) + 2.5 * armPump,
      (offsets.Hips?.rollDeg ?? 0)
    );
    offsets.Spine = actionPose(
      (offsets.Spine?.pitchDeg ?? 0) - 7 * celebrationLift + 3 * celebrationHold,
      1.5 * armPump,
      0
    );
    offsets.Spine1 = actionPose(
      -5 * celebrationLift + 2 * celebrationHold,
      0,
      0
    );
    offsets.LeftArm = actionPose(
      -92 * celebrationLift + 6 * armPump,
      0,
      -24 * celebrationLift
    );
    offsets.RightArm = actionPose(
      -92 * celebrationLift - 6 * armPump,
      0,
      24 * celebrationLift
    );
    offsets.LeftForeArm = actionPose(-18 * celebrationLift, 0, -6 * celebrationLift);
    offsets.RightForeArm = actionPose(-18 * celebrationLift, 0, 6 * celebrationLift);
    offsets.LeftHand = actionPose(-7 * celebrationLift, 0, -3 * celebrationLift);
    offsets.RightHand = actionPose(-7 * celebrationLift, 0, 3 * celebrationLift);
    offsets.LeftUpLeg = actionPose(4 * celebrationHold, 0, -2 * armPump);
    offsets.RightUpLeg = actionPose(4 * celebrationHold, 0, 2 * armPump);
    offsets.Neck = actionPose(-3 * celebrationLift, 0, 0);
    offsets.Head = actionPose(-2 * celebrationLift, 0, 0);
  } else if (gkLeft || gkRight || isKeeperTipOver) {
    const diveSide = gkLeft ? -1 : 1;
    const highReach = isKeeperHighDive || isKeeperTipOver;
    const launch = smoothstep(0.0, highReach ? 0.18 : 0.22, actionProgress);
    const extension = isKeeperTipOver ? 1.18 : isKeeperHighDive ? 1.12 : isKeeperLowDive ? 0.92 : 1;
    const reach = launch * (1 - smoothstep(highReach ? 0.68 : 0.64, highReach ? 0.88 : 0.84, actionProgress)) * extension;
    const brace = smoothstep(0.58, 0.74, actionProgress) * (1 - smoothstep(0.92, 0.99, actionProgress));
    const recovery = smoothstep(0.7, 0.95, actionProgress) * (1 - smoothstep(0.97, 1, actionProgress));
    offsets.Hips = actionPose(
      (offsets.Hips?.pitchDeg ?? 0) + (10 + (highReach ? -5 : 0)) * reach + 8 * recovery,
      diveSide * 6 * reach,
      diveSide * (78 * reach + 18 * brace)
    );
    // Align Spine & Spine1 WITH the horizontal dive roll (do NOT cancel Hips roll!).
    offsets.Spine = actionPose(
      (offsets.Spine?.pitchDeg ?? 0) + (6 + (highReach ? 8 : 0)) * reach - 8 * brace + 6 * recovery,
      -diveSide * 10 * reach,
      diveSide * (12 * reach + 4 * brace)
    );
    offsets.Spine1 = actionPose(
      (3 + (isKeeperTipOver ? -8 : highReach ? -4 : 0)) * reach - 5 * brace + 3 * recovery,
      -diveSide * 6 * reach,
      diveSide * 6 * reach
    );
    offsets.LeftArm = actionPose(
      diveSide < 0 ? -(isGkParryAction ? 118 : 108) * reach + 16 * brace : -(isKeeperTipOver ? 108 : 82) * reach + 18 * brace,
      isKeeperTipOver ? -10 * reach : 0,
      diveSide < 0 ? -78 * reach - 8 * brace : -18 * reach
    );
    offsets.RightArm = actionPose(
      diveSide > 0 ? -(isGkParryAction ? 118 : 108) * reach + 16 * brace : -(isKeeperTipOver ? 108 : 82) * reach + 18 * brace,
      isKeeperTipOver ? 10 * reach : 0,
      diveSide > 0 ? 78 * reach + 8 * brace : 18 * reach
    );
    offsets.LeftForeArm = actionPose(-8 * reach + 30 * brace, 0, diveSide < 0 ? -10 * reach : -6 * brace);
    offsets.RightForeArm = actionPose(-8 * reach + 30 * brace, 0, diveSide > 0 ? 10 * reach : 6 * brace);
    offsets.LeftHand = actionPose(-(isKeeperTipOver ? 22 : 14) * reach + 14 * brace, 0, diveSide < 0 ? -16 * reach : -4 * brace);
    offsets.RightHand = actionPose(-(isKeeperTipOver ? 22 : 14) * reach + 14 * brace, 0, diveSide > 0 ? 16 * reach : 4 * brace);
    // Scissor leg extension: high saves reach farther upward; low saves keep the body closer to the turf.
    offsets.LeftUpLeg = actionPose((diveSide < 0 ? -22 : 28) * reach + 18 * recovery, 0, -diveSide * 14 * reach);
    offsets.RightUpLeg = actionPose((diveSide > 0 ? -22 : 28) * reach + 24 * recovery, 0, diveSide * 12 * reach);
    offsets.LeftLeg = actionPose((diveSide < 0 ? 8 : 48) * reach + 42 * recovery, 0, 0);
    offsets.RightLeg = actionPose((diveSide > 0 ? 8 : 48) * reach + 32 * recovery, 0, 0);
    offsets.LeftFoot = actionPose(-20 * reach + 6 * recovery, 0, 0);
    offsets.RightFoot = actionPose(-16 * reach + 6 * recovery, 0, 0);
    offsets.Neck = actionPose(-10 * reach - 5 * brace + 3 * recovery, diveSide * 10 * reach, -diveSide * 12 * reach);
    offsets.Head = actionPose(-12 * reach + 3 * recovery, -diveSide * 12 * reach, -diveSide * 18 * reach);
    if (isKeeperTipOver) {
      // Tip-over reaches high with open palms and a slight shoulder lift over the crossbar.
      offsets.LeftArm = actionPose(-116 * reach + 14 * brace, -8 * reach, -56 * reach);
      offsets.RightArm = actionPose(-116 * reach + 14 * brace, 8 * reach, 56 * reach);
      offsets.LeftForeArm = actionPose(-22 * reach + 22 * brace, 0, -8 * reach);
      offsets.RightForeArm = actionPose(-22 * reach + 22 * brace, 0, 8 * reach);
    }
  } else if (input.activeAction === 'goalkeeper_claim') {
    const reach = Math.sin(actionProgress * Math.PI);
    const lift = smoothstep(0.04, 0.44, actionProgress) * (1 - smoothstep(0.7, 1, actionProgress));
    offsets.Hips = actionPose((offsets.Hips?.pitchDeg ?? 0) + 4 * reach, 0, 0);
    offsets.Spine = actionPose((offsets.Spine?.pitchDeg ?? 0) - 16 * lift, 0, 0);
    offsets.Spine1 = actionPose(-8 * lift, 0, 0);
    offsets.LeftArm = actionPose(-76 * lift, 0, -18 * lift);
    offsets.RightArm = actionPose(-76 * lift, 0, 18 * lift);
    offsets.LeftForeArm = actionPose(-32 * lift, 0, -6 * lift);
    offsets.RightForeArm = actionPose(-32 * lift, 0, 6 * lift);
    offsets.LeftHand = actionPose(22 * lift, 0, 0);
    offsets.RightHand = actionPose(22 * lift, 0, 0);
    offsets.LeftUpLeg = actionPose(12 * reach, 0, -9 * reach);
    offsets.RightUpLeg = actionPose(12 * reach, 0, 9 * reach);
    offsets.LeftLeg = actionPose(22 * reach, 0, 0);
    offsets.RightLeg = actionPose(22 * reach, 0, 0);
  } else if (input.activeAction === 'goalkeeper_punch') {
    const punch = Math.sin(actionProgress * Math.PI);
    const lift = smoothstep(0.02, 0.4, actionProgress) * (1 - smoothstep(0.74, 1, actionProgress));
    offsets.Hips = actionPose((offsets.Hips?.pitchDeg ?? 0) - 8 * lift, 0, 0);
    offsets.Spine = actionPose((offsets.Spine?.pitchDeg ?? 0) - 20 * lift, 0, 0);
    offsets.Spine1 = actionPose(-10 * lift, 0, 0);
    offsets.LeftArm = actionPose(-88 * lift, 0, -16 * lift);
    offsets.RightArm = actionPose(-88 * lift, 0, 16 * lift);
    offsets.LeftForeArm = actionPose(-18 * lift, 0, -6 * lift);
    offsets.RightForeArm = actionPose(-18 * lift, 0, 6 * lift);
    offsets.LeftHand = actionPose(-14 * punch, 0, 0);
    offsets.RightHand = actionPose(-14 * punch, 0, 0);
    offsets.LeftUpLeg = actionPose(-8 * lift, 0, -6 * lift);
    offsets.RightUpLeg = actionPose(28 * lift, 0, 6 * lift);
    offsets.RightLeg = actionPose(42 * lift, 0, 0);
  } else if (input.activeAction === 'defender_block') {
    const block = Math.sin(actionProgress * Math.PI);
    offsets.Hips = actionPose((offsets.Hips?.pitchDeg ?? 0) + 6 * block, -side * 8 * block, 0);
    offsets.Spine = actionPose((offsets.Spine?.pitchDeg ?? 0) + 12 * block, side * 12 * block, -side * 8 * block);
    offsets.LeftArm = actionPose(-28 * block, 0, -side * 24 * block);
    offsets.RightArm = actionPose(-28 * block, 0, side * 24 * block);
    offsets.LeftForeArm = actionPose(-24 * block, 0, 0);
    offsets.RightForeArm = actionPose(-24 * block, 0, 0);
    offsets.LeftUpLeg = actionPose(side > 0 ? 32 * block : 8 * block, 0, -side * 12 * block);
    offsets.RightUpLeg = actionPose(side < 0 ? 32 * block : 8 * block, 0, side * 12 * block);
    offsets.LeftLeg = actionPose(28 * block, 0, 0);
    offsets.RightLeg = actionPose(28 * block, 0, 0);
    offsets.LeftFoot = actionPose(-14 * block, 0, 0);
    offsets.RightFoot = actionPose(-14 * block, 0, 0);
  } else if (input.activeAction === 'defender_tackle_left' || input.activeAction === 'defender_tackle_right') {
    const tackleSide = input.activeAction === 'defender_tackle_left' ? -1 : 1;
    const launch = smoothstep(0.02, 0.28, actionProgress);
    const sweep = launch * (1 - smoothstep(0.6, 0.76, actionProgress));
    const brace = smoothstep(0.54, 0.68, actionProgress) * (1 - smoothstep(0.9, 0.99, actionProgress));
    const recovery = smoothstep(0.64, 0.94, actionProgress) * (1 - smoothstep(0.97, 1, actionProgress));
    offsets.Hips = actionPose((offsets.Hips?.pitchDeg ?? 0) + 18 * sweep + 5 * recovery, tackleSide * (12 * sweep + 4 * brace), tackleSide * (42 * sweep + 12 * brace));
    offsets.Spine = actionPose((offsets.Spine?.pitchDeg ?? 0) + 12 * sweep - 12 * brace + 5 * recovery, -tackleSide * 8 * sweep, tackleSide * (20 * sweep + 6 * brace));
    offsets.Spine1 = actionPose(5 * sweep - 8 * brace + 3 * recovery, -tackleSide * 4 * sweep, tackleSide * 12 * sweep);
    offsets.LeftUpLeg = actionPose((tackleSide < 0 ? -58 : 26) * sweep + (tackleSide < 0 ? 22 : 36) * recovery, 0, -tackleSide * 16 * sweep);
    offsets.RightUpLeg = actionPose((tackleSide > 0 ? -58 : 26) * sweep + (tackleSide > 0 ? 22 : 36) * recovery, 0, tackleSide * 16 * sweep);
    offsets.LeftLeg = actionPose((tackleSide < 0 ? 8 : 52) * sweep + (tackleSide < 0 ? 28 : 58) * recovery, 0, 0);
    offsets.RightLeg = actionPose((tackleSide > 0 ? 8 : 52) * sweep + (tackleSide > 0 ? 28 : 58) * recovery, 0, 0);
    offsets.LeftFoot = actionPose((tackleSide < 0 ? -34 : 10) * sweep + 10 * recovery, 0, 0);
    offsets.RightFoot = actionPose((tackleSide > 0 ? -34 : 10) * sweep + 10 * recovery, 0, 0);
    offsets.LeftArm = actionPose(-24 * sweep + 26 * brace, 0, -tackleSide * (36 * sweep + 10 * brace));
    offsets.RightArm = actionPose(-24 * sweep + 26 * brace, 0, tackleSide * (36 * sweep + 10 * brace));
    offsets.LeftForeArm = actionPose(-18 * sweep + 34 * brace, 0, -6 * sweep);
    offsets.RightForeArm = actionPose(-18 * sweep + 34 * brace, 0, 6 * sweep);
    offsets.LeftHand = actionPose(16 * brace, 0, -tackleSide * 6 * brace);
    offsets.RightHand = actionPose(16 * brace, 0, tackleSide * 6 * brace);
    offsets.Neck = actionPose(-5 * sweep - 8 * brace + 3 * recovery, 0, 0);
    offsets.Head = actionPose(-8 * sweep + 3 * recovery, -tackleSide * 5 * sweep, 0);
  } else if (input.activeAction === 'defender_clear') {
    const load = 1 - smoothstep(0.12, 0.48, actionProgress);
    const strike = Math.sin(Math.PI * smoothstep(0.28, 0.76, actionProgress));
    const recovery = smoothstep(0.72, 1, actionProgress);
    offsets.Hips = actionPose(7 + 4 * load - 3 * recovery, -strikeSign * 8 * strike, -strikeSign * 6 * strike);
    offsets.Spine = actionPose(9 + 6 * load + 4 * strike - 6 * recovery, strikeSign * 12 * strike, -strikeSign * 8 * strike);
    offsets.Spine1 = actionPose(3 + 3 * strike, strikeSign * 5 * strike, -strikeSign * 3 * strike);
    offsets.LeftArm = actionPose(-18 + 12 * strike, 0, -24 * strike);
    offsets.RightArm = actionPose(-18 + 12 * strike, 0, 24 * strike);
    if (input.strikeFoot === 'left') {
      offsets.RightUpLeg = actionPose(-8 * load + 6 * recovery, 0, 0);
      offsets.LeftUpLeg = actionPose(-34 * load + 46 * strike + 10 * recovery, 0, -6 * strike);
      offsets.LeftLeg = actionPose(44 * load + 18 * strike + 14 * recovery, 0, 0);
      offsets.LeftFoot = actionPose(-20 * strike, 0, 0);
    } else {
      offsets.LeftUpLeg = actionPose(-8 * load + 6 * recovery, 0, 0);
      offsets.RightUpLeg = actionPose(-34 * load + 46 * strike + 10 * recovery, 0, 6 * strike);
      offsets.RightLeg = actionPose(44 * load + 18 * strike + 14 * recovery, 0, 0);
      offsets.RightFoot = actionPose(-20 * strike, 0, 0);
    }
  } else if (input.activeAction === 'header') {
    const crouch = 1 - smoothstep(0.12, 0.36, actionProgress);
    const jump = Math.sin(Math.PI * smoothstep(0.18, 0.82, actionProgress));
    const impact = Math.exp(-Math.pow((actionProgress - 0.56) / 0.12, 2));
    const land = smoothstep(0.7, 1, actionProgress);
    offsets.Hips = actionPose(8 * crouch - 4 * jump + 5 * land, 0, -side * 3 * jump);
    offsets.Spine = actionPose(-16 * jump + 18 * impact + 6 * land, side * 5 * jump, 0);
    offsets.Spine1 = actionPose(-9 * jump + 12 * impact + 3 * land, side * 3 * jump, 0);
    offsets.Spine2 = actionPose(-4 * jump + 8 * impact, side * 2 * jump, 0);
    offsets.Neck = actionPose(12 * jump - 26 * impact + 6 * land, -side * 4 * impact, 0);
    offsets.Head = actionPose(10 * jump - 34 * impact + 4 * land, -side * 6 * impact, 0);
    offsets.LeftUpLeg = actionPose(-24 * crouch + 24 * jump + 14 * land, 0, -6 * jump);
    offsets.RightUpLeg = actionPose(-24 * crouch + 24 * jump + 14 * land, 0, 6 * jump);
    offsets.LeftLeg = actionPose(36 * crouch - 16 * jump + 38 * land, 0, 0);
    offsets.RightLeg = actionPose(36 * crouch - 16 * jump + 38 * land, 0, 0);
    offsets.LeftArm = actionPose(-28 * jump, 0, -38 * jump);
    offsets.RightArm = actionPose(-28 * jump, 0, 38 * jump);
    offsets.LeftForeArm = actionPose(-18 * jump, 0, -10 * jump);
    offsets.RightForeArm = actionPose(-18 * jump, 0, 10 * jump);
  } else if (input.activeAction === 'defender_intercept') {
    const step = Math.sin(actionProgress * Math.PI);
    offsets.Hips = actionPose((offsets.Hips?.pitchDeg ?? 0) + 7 * step, side * 4 * step, 0);
    offsets.Spine = actionPose((offsets.Spine?.pitchDeg ?? 0) + 10 * step, -side * 5 * step, 0);
    offsets.LeftUpLeg = actionPose(22 * step, 0, -side * 6 * step);
    offsets.RightUpLeg = actionPose(22 * step, 0, side * 6 * step);
    offsets.LeftLeg = actionPose(26 * step, 0, 0);
    offsets.RightLeg = actionPose(26 * step, 0, 0);
    offsets.LeftArm = actionPose(-16 * step, 0, -16 * step);
    offsets.RightArm = actionPose(-16 * step, 0, 16 * step);
  }

  // One-shot actions complement the source mocap with hip-drop anticipation and opposite-arm counterbalance.
  if (input.activeAction === 'kick' || input.activeAction === 'pass' || isShotTechniqueOneShotState(input.activeAction)) {
    const preparation = 1 - smoothstep(0.16, 0.5, actionProgress);
    const followThrough = smoothstep(0.52, 0.92, actionProgress);
    const counter = strikeSign * actionEnvelope;
    const passScale = input.activeAction === 'pass' ? 0.72 : 1;
    // Plant-side opposite arm extends outward for crisp biomechanical counterbalance during driven strikes
    const leftIsBalanceArm = input.strikeFoot === 'right';
    const rightIsBalanceArm = input.strikeFoot === 'left';
    offsets.Hips = pose(
      (offsets.Hips?.pitchDeg ?? 0) + passScale * (2.2 * preparation + 1.4 * actionEnvelope),
      -counter * 4.2,
      -counter * 2.0 * preparation
    );
    offsets.Spine = pose(
      (offsets.Spine?.pitchDeg ?? 0) + passScale * 2.8 * actionEnvelope,
      counter * 5.2,
      -counter * 3.0
    );
    offsets.LeftArm = pose(
      (offsets.LeftArm?.pitchDeg ?? 0) - (leftIsBalanceArm ? 11.5 : 4.5) * passScale * preparation + 3 * followThrough,
      0,
      leftIsBalanceArm ? -16 * passScale * actionEnvelope : -6 * Math.abs(counter)
    );
    offsets.RightArm = pose(
      (offsets.RightArm?.pitchDeg ?? 0) - (rightIsBalanceArm ? 11.5 : 4.5) * passScale * preparation + 3 * followThrough,
      0,
      rightIsBalanceArm ? 16 * passScale * actionEnvelope : 6 * Math.abs(counter)
    );
    if (input.strikeFoot === 'left') {
      offsets.RightUpLeg = pose(-3.5 * preparation, 0, 0);
      offsets.RightFoot = pose(2.5 * passScale * followThrough, 0, 0);
      offsets.LeftToeBase = pose(4.5 * passScale * followThrough, 0, 0);
    } else {
      offsets.LeftUpLeg = pose(-3.5 * preparation, 0, 0);
      offsets.LeftFoot = pose(2.5 * passScale * followThrough, 0, 0);
      offsets.RightToeBase = pose(4.5 * passScale * followThrough, 0, 0);
    }

    if (isShotTechniqueOneShotState(input.activeAction)) {
      const technique = input.activeAction;
      const strikeBeat = Math.exp(-Math.pow((actionProgress - 0.34) / 0.13, 2));
      const lateSwing = smoothstep(0.36, 0.72, actionProgress);
      const crossBody = technique === 'power_shot' || technique === 'free_kick_shot';
      const finesse = technique === 'finesse_shot';
      const chip = technique === 'chip_shot';
      const volley = technique === 'volley_shot';
      const halfVolley = technique === 'half_volley_shot';
      const penalty = technique === 'penalty_shot';
      const dipping = technique === 'dipping_shot';
      const techniqueLean = chip ? -7 : volley ? -8 * strikeBeat : halfVolley ? -4 * strikeBeat : dipping ? 3 : 0;
      const torsoYaw = crossBody
        ? strikeSign * 8 * followThrough
        : finesse ? -strikeSign * 4 * strikeBeat : halfVolley ? strikeSign * 4.5 * followThrough : strikeSign * 2.5 * followThrough;
      const torsoRoll = crossBody
        ? -strikeSign * 5 * followThrough
        : finesse ? strikeSign * 5 * strikeBeat : 0;
      const footPitch = chip
        ? 12 * strikeBeat + 7 * followThrough
        : volley ? 6 * strikeBeat + 8 * followThrough
        : halfVolley ? 5 * strikeBeat + 9 * followThrough
        : dipping ? 7 * strikeBeat + 10 * followThrough
        : 3 * strikeBeat + 9 * followThrough;
      const insideFootYaw = finesse ? -strikeSign * 13 * strikeBeat : 0;
      const supportBrace = volley ? 12 : halfVolley ? 10 : penalty ? 7 : 4;

      offsets.Hips = pose(
        (offsets.Hips?.pitchDeg ?? 0) + (penalty ? 3.5 : 1.5) * preparation + 2.5 * lateSwing,
        (offsets.Hips?.yawDeg ?? 0) + torsoYaw * 0.65,
        (offsets.Hips?.rollDeg ?? 0) + torsoRoll * 0.55
      );
      offsets.Spine = pose(
        (offsets.Spine?.pitchDeg ?? 0) + techniqueLean * strikeBeat + (chip ? -2.5 : 0),
        (offsets.Spine?.yawDeg ?? 0) + torsoYaw,
        (offsets.Spine?.rollDeg ?? 0) + torsoRoll
      );
      offsets.Spine1 = pose(
        (offsets.Spine1?.pitchDeg ?? 0) + (chip ? -3.5 : 0) + (volley ? -2.5 * strikeBeat : halfVolley ? -1.5 * strikeBeat : 0),
        (offsets.Spine1?.yawDeg ?? 0) + torsoYaw * 0.45,
        (offsets.Spine1?.rollDeg ?? 0) + torsoRoll * 0.5
      );

      const kickingUpLeg = -5 * preparation + 8 * strikeBeat + 10 * followThrough;
      const kickingKnee = 10 * preparation + 19 * strikeBeat + 13 * followThrough;
      const plantKnee = supportBrace * (0.35 + 0.65 * strikeBeat);
      if (input.strikeFoot === 'left') {
        offsets.LeftUpLeg = pose(kickingUpLeg, 0, -strikeSign * 5 * lateSwing);
        offsets.LeftLeg = pose(kickingKnee, 0, 0);
        offsets.LeftFoot = pose(footPitch, insideFootYaw, finesse ? -4 * strikeBeat : 0);
        offsets.LeftToeBase = pose(6 * followThrough, insideFootYaw * 0.45, 0);
        offsets.RightUpLeg = pose(-3 * preparation + (volley || halfVolley ? 4 * strikeBeat : 0), 0, 0);
        offsets.RightLeg = pose(plantKnee, 0, 0);
        offsets.RightFoot = pose(-2 * strikeBeat + 2 * followThrough, 0, 0);
      } else {
        offsets.RightUpLeg = pose(kickingUpLeg, 0, strikeSign * 5 * lateSwing);
        offsets.RightLeg = pose(kickingKnee, 0, 0);
        offsets.RightFoot = pose(footPitch, insideFootYaw, finesse ? 4 * strikeBeat : 0);
        offsets.RightToeBase = pose(6 * followThrough, insideFootYaw * 0.45, 0);
        offsets.LeftUpLeg = pose(-3 * preparation + (volley ? 4 * strikeBeat : 0), 0, 0);
        offsets.LeftLeg = pose(plantKnee, 0, 0);
        offsets.LeftFoot = pose(-2 * strikeBeat + 2 * followThrough, 0, 0);
      }

      const balanceArmRoll = crossBody ? 22 : chip ? 18 : 13;
      offsets.LeftArm = pose(
        (offsets.LeftArm?.pitchDeg ?? 0) + (chip ? -4 : 2) * followThrough,
        (offsets.LeftArm?.yawDeg ?? 0) - torsoYaw * 0.25,
        (offsets.LeftArm?.rollDeg ?? 0) - balanceArmRoll * followThrough
      );
      offsets.RightArm = pose(
        (offsets.RightArm?.pitchDeg ?? 0) + (volley ? -4 : 2) * followThrough,
        (offsets.RightArm?.yawDeg ?? 0) + torsoYaw * 0.25,
        (offsets.RightArm?.rollDeg ?? 0) + balanceArmRoll * followThrough
      );
    }
  } else if (input.activeAction === 'receive') {
    const cushion = actionEnvelope;
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 3.2 * cushion, -side * 3.8 * cushion, 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 4.2 * cushion, side * 4.8 * cushion, 0);
    offsets.LeftArm = pose(-8 * cushion, 0, -12 * cushion);
    offsets.RightArm = pose(-8 * cushion, 0, 12 * cushion);
    if (input.strikeFoot === 'left') {
      offsets.LeftUpLeg = pose(9 * cushion, 0, 0);
      offsets.LeftLeg = pose(11 * cushion, 0, 0);
      offsets.LeftFoot = pose(-9 * cushion, 0, 0);
    } else {
      offsets.RightUpLeg = pose(9 * cushion, 0, 0);
      offsets.RightLeg = pose(11 * cushion, 0, 0);
      offsets.RightFoot = pose(-9 * cushion, 0, 0);
    }
  }

  // Hand pose is independent from the arm clip: keeper catch needs open fingers,
  // while a punch must close into a fist even when the procedural fallback clip is active.
  const handAction = input.handAction ?? input.activeAction;
  const isGoalCelebration = handAction === 'celebration_goal';
  const isKeeperClaim = handAction === 'goalkeeper_claim';
  const isKeeperDive =
    handAction === 'goalkeeper_dive_left' ||
    handAction === 'goalkeeper_dive_right' ||
    handAction === 'goalkeeper_dive_left_low' ||
    handAction === 'goalkeeper_dive_left_high' ||
    handAction === 'goalkeeper_dive_right_low' ||
    handAction === 'goalkeeper_dive_right_high' ||
    handAction === 'goalkeeper_parry_left' ||
    handAction === 'goalkeeper_parry_right' ||
    handAction === 'goalkeeper_tip_over' ||
    handAction === 'goalkeeper_tip_over_left' ||
    handAction === 'goalkeeper_tip_over_right';
  const isKeeperParry = handAction === 'goalkeeper_parry_left' || handAction === 'goalkeeper_parry_right';
  const isKeeperTip = handAction === 'goalkeeper_tip_over' ||
    handAction === 'goalkeeper_tip_over_left' ||
    handAction === 'goalkeeper_tip_over_right';
  const isKeeperPunch = handAction === 'goalkeeper_punch';
  const isDefenderBlock = handAction === 'defender_block';
  const isDefenderTackle = handAction === 'defender_tackle_left' || handAction === 'defender_tackle_right';
  const isDefensiveLunge = isDefenderTackle || handAction === 'defender_intercept';
  const tackleHandRecovery = isDefenderTackle ? smoothstep(0.58, 0.9, actionProgress) : 0;
  const claimClosure = smoothstep(0.46, 0.9, actionProgress);
  const punchClosure = smoothstep(0.2, 0.58, actionProgress);
  const handCurl = isGoalCelebration ? -4 : isKeeperPunch ? 8 + 15 * punchClosure :
    isKeeperClaim ? -7 + 16 * claimClosure :
    isKeeperTip ? -5 : isKeeperParry ? -2 : isKeeperDive ? 1 :
    isDefenderBlock ? 5 :
    isDefensiveLunge ? 14 - 11 * tackleHandRecovery : input.isShielding || input.isIntercepting ? 14 :
    run * 9;
  const handSpread = isGoalCelebration ? 5.5 : isKeeperClaim ? 5.2 * (1 - 0.45 * claimClosure) :
    isKeeperTip ? 6.4 : isKeeperParry ? 5.8 : isKeeperDive ? 3.8 : isDefenderBlock ? 2.8 : 0;
  const fingerLateral = [-1.35, -0.5, 0.5, 1.35] as const;

  for (const finger of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'] as const) {
    const segments = finger === 'Thumb' ? [1, 2] : [1, 2, 3];
    const fingerIndex = finger === 'Thumb' ? -2 : ['Index', 'Middle', 'Ring', 'Pinky'].indexOf(finger);
    const outward = finger === 'Thumb' ? 1 : fingerLateral[fingerIndex] ?? 0;
    for (const segment of segments) {
      const amount = handCurl * (segment === 1 ? 1 : segment === 2 ? 0.78 : 0.55);
      const spread = handSpread * outward * (segment === 1 ? 1 : 0.42);
      const thumbOpen = finger === 'Thumb' && ((isKeeperClaim && actionProgress < 0.7) || isKeeperDive);
      const leftFingerBone = `LeftHand${finger}${segment}` as FootballPoseBone;
      const rightFingerBone = `RightHand${finger}${segment}` as FootballPoseBone;
      offsets[leftFingerBone] = pose(
        amount - (thumbOpen ? (segment === 1 ? 8 : 4) : 0),
        spread + (thumbOpen ? -7 : 0),
        finger === 'Thumb' ? -spread * 0.6 : 0
      );
      offsets[rightFingerBone] = pose(
        amount - (thumbOpen ? (segment === 1 ? 8 : 4) : 0),
        -spread + (thumbOpen ? 7 : 0),
        finger === 'Thumb' ? spread * 0.6 : 0
      );
    }
  }

  return offsets;
}


/** Root translation applied in local actor space for dives and sliding defensive actions. */
export function computeFootballRootOffset(input: FootballMotionInput): { x: number; y: number; z: number } {
  const progress = clamp(input.actionProgress, 0, 1);
  const reach = smoothstep(0.02, 0.28, progress) * (1 - smoothstep(0.74, 1, progress));
  const side = input.ballSide === 0 ? 1 : input.ballSide;

  if (input.activeAction === 'goalkeeper_dive_left' || input.activeAction === 'goalkeeper_dive_right') {
    const sign = input.activeAction === 'goalkeeper_dive_left' ? -1 : 1;
    const diveLaunch = smoothstep(0.0, 0.22, progress);
    const diveReach = diveLaunch * (1 - smoothstep(0.72, 0.96, progress));
    const pushUp = smoothstep(0.66, 0.84, progress) * (1 - smoothstep(0.92, 1, progress));
    return {
      x: sign * (1.42 * diveReach + 0.08 * pushUp),
      y: -0.56 * diveReach + 0.1 * pushUp,
      z: 0.28 * diveReach + 0.04 * pushUp,
    };
  }
  if (input.activeAction === 'defender_tackle_left' || input.activeAction === 'defender_tackle_right') {
    const sign = input.activeAction === 'defender_tackle_left' ? -1 : 1;
    const pushUp = smoothstep(0.58, 0.8, progress) * (1 - smoothstep(0.9, 1, progress));
    return {
      x: sign * (0.82 * reach + 0.06 * pushUp),
      y: -0.42 * reach + 0.1 * pushUp,
      z: 0.42 * reach + 0.05 * pushUp,
    };
  }
  if (input.activeAction === 'header') {
    const jump = Math.sin(Math.PI * smoothstep(0.18, 0.82, progress));
    const landing = smoothstep(0.72, 1, progress);
    return { x: 0, y: 0.56 * jump - 0.03 * landing, z: 0.08 * jump };
  }
  if (input.activeAction === 'goalkeeper_claim') {
    const arc = Math.sin(progress * Math.PI);
    return { x: side * 0.08 * arc, y: 0.18 * arc, z: 0.08 * arc };
  }
  if (input.activeAction === 'goalkeeper_punch') {
    const arc = Math.sin(progress * Math.PI);
    return { x: side * 0.06 * arc, y: 0.28 * arc, z: 0.08 * arc };
  }
  if (input.activeAction === 'defender_block') {
    return { x: side * 0.1 * reach, y: -0.11 * reach, z: 0.08 * reach };
  }
  return { x: 0, y: 0, z: 0 };
}
