import { DribbleStyle, HumanLocomotionState, PlayerRole, FootballOneShotState } from './types';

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

  // Running posture is deliberately additive and restrained so it does not fight the source clip.
  offsets.Hips = pose(run * 1.5, turn * -2.2, turn * -2.5);
  offsets.Spine = pose(run * 3.0, turn * -3.2, turn * -1.4);
  offsets.Spine1 = pose(run * 1.5, turn * 2.0, turn * 1.2);
  offsets.Spine2 = pose(run * 0.7, turn * 1.4, turn * 0.7);

  offsets.LeftArm = pose(-run * 5.5 * stride, 0, -run * 1.5);
  offsets.RightArm = pose(-run * 5.5 * counterStride, 0, run * 1.5);
  offsets.LeftForeArm = pose(-run * 2.5, 0, 0);
  offsets.RightForeArm = pose(-run * 2.5, 0, 0);
  offsets.LeftShoulder = pose(0, 0, -run * 1.8);
  offsets.RightShoulder = pose(0, 0, run * 1.8);
  offsets.LeftHand = pose(run * 3, 0, -run * 1.5);
  offsets.RightHand = pose(run * 3, 0, run * 1.5);

  // Role-aware football body language: every position keeps a distinct athletic intention.
  if (input.role === 'GK') {
    // Goalkeeper set is a deliberate command/idle reaction, not a permanent crouch while sprinting.
    const keeperActionActive = input.activeAction === 'goalkeeper_dive_left' ||
      input.activeAction === 'goalkeeper_dive_right' ||
      input.activeAction === 'goalkeeper_claim' ||
      input.activeAction === 'goalkeeper_punch';
    const ready = input.goalkeeperReady ? 1 : speed < 0.25 && !keeperActionActive ? 0.72 : 0.08;
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 4.5 * ready, 0, 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 5.5 * ready, 0, 0);
    offsets.LeftUpLeg = pose(5 * ready, 0, -8 * ready);
    offsets.RightUpLeg = pose(5 * ready, 0, 8 * ready);
    offsets.LeftLeg = pose(13 * ready, 0, 0);
    offsets.RightLeg = pose(13 * ready, 0, 0);
    offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - 18 * ready, 0, -14 * ready);
    offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - 18 * ready, 0, 14 * ready);
    offsets.LeftForeArm = pose(-22 * ready, 0, -5 * ready);
    offsets.RightForeArm = pose(-22 * ready, 0, 5 * ready);
    offsets.LeftHand = pose(5 * ready, 0, -4 * ready);
    offsets.RightHand = pose(5 * ready, 0, 4 * ready);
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
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + run * 1.2, 0, flank * run * 1.8);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + run * 2.2, 0, -flank * run * 2.4);
    offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - run * 1.2, 0, -flank * 2);
    offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - run * 1.2, 0, flank * 2);
  } else if (input.role === 'ST') {
    // Striker acceleration posture: forward intent with compact arms and a stable pelvis.
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + run * 2.4, 0, 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + run * 3.2, 0, 0);
    offsets.LeftForeArm = pose((offsets.LeftForeArm?.pitchDeg ?? 0) - run * 1.5, 0, -1.5);
    offsets.RightForeArm = pose((offsets.RightForeArm?.pitchDeg ?? 0) - run * 1.5, 0, 1.5);
  }

  // Every hard change of heading uses a small opposing trunk counter-rotation and planted-foot roll.
  if (Math.abs(turn) > 0.08) {
    offsets.Hips = pose(offsets.Hips?.pitchDeg ?? 0, -turn * 2.8, -turn * 1.6);
    offsets.Spine = pose(offsets.Spine?.pitchDeg ?? 0, turn * 4.2, turn * 2.1);
    offsets.Spine1 = pose(offsets.Spine1?.pitchDeg ?? 0, turn * 1.8, turn * 0.8);
    offsets.LeftFoot = pose(0, 0, turn > 0 ? -turn * 2.8 : -turn * 1.2);
    offsets.RightFoot = pose(0, 0, turn < 0 ? -turn * 2.8 : -turn * 1.2);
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

  // Shielding turns the trunk away from the ball while keeping both arms available for balance.
  if (input.isShielding || input.dribbleStyle === 'shield-carry') {
    offsets.Hips = pose(offsets.Hips?.pitchDeg ?? 0, -side * 4.5, offsets.Hips?.rollDeg ?? 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 3, -side * 7.5, 0);
    offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - 5, -side * 2, -18);
    offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - 5, -side * 2, 18);
    offsets.LeftForeArm = pose(-18, 0, -5);
    offsets.RightForeArm = pose(-18, 0, 5);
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

  // Goalkeeper actions are explicit script commands with one shared normalized-time clock.
  // They are additive on full mocap rigs and a full procedural fallback when no authored clip exists.
  if (input.activeAction === 'goalkeeper_dive_left' || input.activeAction === 'goalkeeper_dive_right') {
    const diveSide = input.activeAction === 'goalkeeper_dive_left' ? -1 : 1;
    const launch = smoothstep(0.02, 0.28, actionProgress);
    const reach = launch * (1 - smoothstep(0.62, 0.8, actionProgress));
    const brace = smoothstep(0.56, 0.7, actionProgress) * (1 - smoothstep(0.9, 0.99, actionProgress));
    const recovery = smoothstep(0.66, 0.94, actionProgress) * (1 - smoothstep(0.97, 1, actionProgress));
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 8 * reach + 4 * recovery, 0, diveSide * (23 * reach + 5 * brace));
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 5 * reach - 7 * brace + 3 * recovery, -diveSide * 4 * reach, -diveSide * (17 * reach + 4 * brace));
    offsets.Spine1 = pose(2 * reach - 4 * brace + 2 * recovery, -diveSide * 3 * reach, -diveSide * 9 * reach);
    offsets.LeftArm = pose(-24 * reach + 15 * brace, 0, diveSide < 0 ? -42 * reach - 5 * brace : -14 * reach);
    offsets.RightArm = pose(-24 * reach + 15 * brace, 0, diveSide > 0 ? 42 * reach + 5 * brace : 14 * reach);
    offsets.LeftForeArm = pose(-28 * reach + 24 * brace, 0, diveSide < 0 ? -14 * reach : -4 * brace);
    offsets.RightForeArm = pose(-28 * reach + 24 * brace, 0, diveSide > 0 ? 14 * reach : 4 * brace);
    offsets.LeftHand = pose(-8 * reach + 12 * brace, 0, diveSide < 0 ? -12 * reach : -3 * brace);
    offsets.RightHand = pose(-8 * reach + 12 * brace, 0, diveSide > 0 ? 12 * reach : 3 * brace);
    offsets.LeftUpLeg = pose(8 * reach + 12 * recovery, 0, -diveSide * 10 * reach);
    offsets.RightUpLeg = pose(-6 * reach + 18 * recovery, 0, diveSide * 7 * reach);
    offsets.LeftLeg = pose(15 * reach + 32 * recovery, 0, 0);
    offsets.RightLeg = pose(8 * reach + 24 * recovery, 0, 0);
    offsets.LeftFoot = pose(-12 * reach + 5 * recovery, 0, 0);
    offsets.RightFoot = pose(-8 * reach + 5 * recovery, 0, 0);
    offsets.Neck = pose(-3 * reach - 4 * brace + 2 * recovery, diveSide * 2 * reach, 0);
    offsets.Head = pose(-5 * reach + 2 * recovery, -diveSide * 3 * reach, 0);
  } else if (input.activeAction === 'goalkeeper_claim') {
    const reach = Math.sin(actionProgress * Math.PI);
    const lift = smoothstep(0.04, 0.46, actionProgress) * (1 - smoothstep(0.7, 1, actionProgress));
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 3 * reach, 0, 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) - 10 * lift, 0, 0);
    offsets.LeftArm = pose(-42 * lift, 0, -17 * lift);
    offsets.RightArm = pose(-42 * lift, 0, 17 * lift);
    offsets.LeftForeArm = pose(-42 * lift, 0, -4 * lift);
    offsets.RightForeArm = pose(-42 * lift, 0, 4 * lift);
    offsets.LeftHand = pose(18 * lift, 0, 0);
    offsets.RightHand = pose(18 * lift, 0, 0);
    offsets.LeftUpLeg = pose(4 * reach, 0, -7 * reach);
    offsets.RightUpLeg = pose(4 * reach, 0, 7 * reach);
    offsets.LeftLeg = pose(10 * reach, 0, 0);
    offsets.RightLeg = pose(10 * reach, 0, 0);
  } else if (input.activeAction === 'goalkeeper_punch') {
    const punch = Math.sin(actionProgress * Math.PI);
    const lift = smoothstep(0.02, 0.42, actionProgress) * (1 - smoothstep(0.74, 1, actionProgress));
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) - 5 * lift, 0, 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) - 14 * lift, 0, 0);
    offsets.LeftArm = pose(-52 * lift, 0, -20 * lift);
    offsets.RightArm = pose(-52 * lift, 0, 20 * lift);
    offsets.LeftForeArm = pose(-20 * lift, 0, -6 * lift);
    offsets.RightForeArm = pose(-20 * lift, 0, 6 * lift);
    offsets.LeftHand = pose(-10 * punch, 0, 0);
    offsets.RightHand = pose(-10 * punch, 0, 0);
    offsets.LeftUpLeg = pose(-5 * lift, 0, -4 * lift);
    offsets.RightUpLeg = pose(-5 * lift, 0, 4 * lift);
  } else if (input.activeAction === 'defender_block') {
    const block = Math.sin(actionProgress * Math.PI);
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 4 * block, -side * 5 * block, 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 7 * block, side * 8 * block, -side * 5 * block);
    offsets.LeftArm = pose(-22 * block, 0, -side * 18 * block);
    offsets.RightArm = pose(-22 * block, 0, side * 18 * block);
    offsets.LeftForeArm = pose(-18 * block, 0, 0);
    offsets.RightForeArm = pose(-18 * block, 0, 0);
    offsets.LeftUpLeg = pose(side > 0 ? 18 * block : 5 * block, 0, -side * 8 * block);
    offsets.RightUpLeg = pose(side < 0 ? 18 * block : 5 * block, 0, side * 8 * block);
    offsets.LeftLeg = pose(18 * block, 0, 0);
    offsets.RightLeg = pose(18 * block, 0, 0);
    offsets.LeftFoot = pose(-10 * block, 0, 0);
    offsets.RightFoot = pose(-10 * block, 0, 0);
  } else if (input.activeAction === 'defender_tackle_left' || input.activeAction === 'defender_tackle_right') {
    const tackleSide = input.activeAction === 'defender_tackle_left' ? -1 : 1;
    const launch = smoothstep(0.02, 0.3, actionProgress);
    const sweep = launch * (1 - smoothstep(0.6, 0.74, actionProgress));
    const brace = smoothstep(0.54, 0.68, actionProgress) * (1 - smoothstep(0.9, 0.99, actionProgress));
    const recovery = smoothstep(0.64, 0.94, actionProgress) * (1 - smoothstep(0.97, 1, actionProgress));
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 11 * sweep + 3 * recovery, tackleSide * (5 * sweep + 2 * brace), tackleSide * (20 * sweep + 5 * brace));
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 8 * sweep - 8 * brace + 3 * recovery, -tackleSide * 4 * sweep, tackleSide * (14 * sweep + 4 * brace));
    offsets.Spine1 = pose(3 * sweep - 5 * brace + 2 * recovery, -tackleSide * 2 * sweep, tackleSide * 8 * sweep);
    offsets.LeftUpLeg = pose((tackleSide < 0 ? -35 : 14) * sweep + (tackleSide < 0 ? 18 : 32) * recovery, 0, -tackleSide * 10 * sweep);
    offsets.RightUpLeg = pose((tackleSide > 0 ? -35 : 14) * sweep + (tackleSide > 0 ? 18 : 32) * recovery, 0, tackleSide * 10 * sweep);
    offsets.LeftLeg = pose((tackleSide < 0 ? 8 : 30) * sweep + (tackleSide < 0 ? 24 : 52) * recovery, 0, 0);
    offsets.RightLeg = pose((tackleSide > 0 ? 8 : 30) * sweep + (tackleSide > 0 ? 24 : 52) * recovery, 0, 0);
    offsets.LeftFoot = pose((tackleSide < 0 ? -24 : 6) * sweep + 8 * recovery, 0, 0);
    offsets.RightFoot = pose((tackleSide > 0 ? -24 : 6) * sweep + 8 * recovery, 0, 0);
    offsets.LeftArm = pose(-18 * sweep + 18 * brace, 0, -tackleSide * (24 * sweep + 5 * brace));
    offsets.RightArm = pose(-18 * sweep + 18 * brace, 0, tackleSide * (24 * sweep + 5 * brace));
    offsets.LeftForeArm = pose(-12 * sweep + 26 * brace, 0, -4 * sweep);
    offsets.RightForeArm = pose(-12 * sweep + 26 * brace, 0, 4 * sweep);
    offsets.LeftHand = pose(12 * brace, 0, -tackleSide * 4 * brace);
    offsets.RightHand = pose(12 * brace, 0, tackleSide * 4 * brace);
    offsets.Neck = pose(-3 * sweep - 5 * brace + 2 * recovery, 0, 0);
    offsets.Head = pose(-5 * sweep + 2 * recovery, -tackleSide * 3 * sweep, 0);
  } else if (input.activeAction === 'defender_clear') {
    const load = 1 - smoothstep(0.12, 0.48, actionProgress);
    const strike = Math.sin(Math.PI * smoothstep(0.28, 0.76, actionProgress));
    const recovery = smoothstep(0.72, 1, actionProgress);
    offsets.Hips = pose(5 + 3 * load - 2 * recovery, -strikeSign * 4 * strike, -strikeSign * 3 * strike);
    offsets.Spine = pose(7 + 4 * load + 3 * strike - 5 * recovery, strikeSign * 7 * strike, -strikeSign * 5 * strike);
    offsets.Spine1 = pose(2 + 2 * strike, strikeSign * 3 * strike, -strikeSign * 2 * strike);
    offsets.LeftArm = pose(-12 + 8 * strike, 0, -16 * strike);
    offsets.RightArm = pose(-12 + 8 * strike, 0, 16 * strike);
    if (input.strikeFoot === 'left') {
      offsets.RightUpLeg = pose(-5 * load + 4 * recovery, 0, 0);
      offsets.LeftUpLeg = pose(17 * strike + 8 * recovery, 0, -4 * strike);
      offsets.LeftLeg = pose(24 * strike + 12 * recovery, 0, 0);
      offsets.LeftFoot = pose(-13 * strike, 0, 0);
    } else {
      offsets.LeftUpLeg = pose(-5 * load + 4 * recovery, 0, 0);
      offsets.RightUpLeg = pose(17 * strike + 8 * recovery, 0, 4 * strike);
      offsets.RightLeg = pose(24 * strike + 12 * recovery, 0, 0);
      offsets.RightFoot = pose(-13 * strike, 0, 0);
    }
  } else if (input.activeAction === 'header') {
    const crouch = 1 - smoothstep(0.12, 0.38, actionProgress);
    const jump = Math.sin(Math.PI * smoothstep(0.18, 0.82, actionProgress));
    const impact = Math.exp(-Math.pow((actionProgress - 0.56) / 0.13, 2));
    const land = smoothstep(0.7, 1, actionProgress);
    offsets.Hips = pose(5 * crouch - 2 * jump + 3 * land, 0, -side * 2 * jump);
    offsets.Spine = pose(-8 * jump + 10 * impact + 4 * land, side * 3 * jump, 0);
    offsets.Spine1 = pose(-4 * jump + 7 * impact + 2 * land, side * 2 * jump, 0);
    offsets.Spine2 = pose(-2 * jump + 4 * impact, side * jump, 0);
    offsets.Neck = pose(8 * jump - 18 * impact + 4 * land, -side * 2 * impact, 0);
    offsets.Head = pose(5 * jump - 24 * impact + 3 * land, -side * 3 * impact, 0);
    offsets.LeftUpLeg = pose(-12 * crouch + 18 * jump + 8 * land, 0, -4 * jump);
    offsets.RightUpLeg = pose(-12 * crouch + 18 * jump + 8 * land, 0, 4 * jump);
    offsets.LeftLeg = pose(22 * crouch - 18 * jump + 26 * land, 0, 0);
    offsets.RightLeg = pose(22 * crouch - 18 * jump + 26 * land, 0, 0);
    offsets.LeftArm = pose(-18 * jump, 0, -24 * jump);
    offsets.RightArm = pose(-18 * jump, 0, 24 * jump);
    offsets.LeftForeArm = pose(-12 * jump, 0, -8 * jump);
    offsets.RightForeArm = pose(-12 * jump, 0, 8 * jump);
  } else if (input.activeAction === 'defender_intercept') {
    const step = Math.sin(actionProgress * Math.PI);
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 5 * step, side * 2 * step, 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 7 * step, -side * 3 * step, 0);
    offsets.LeftUpLeg = pose(14 * step, 0, -side * 4 * step);
    offsets.RightUpLeg = pose(14 * step, 0, side * 4 * step);
    offsets.LeftLeg = pose(18 * step, 0, 0);
    offsets.RightLeg = pose(18 * step, 0, 0);
    offsets.LeftArm = pose(-12 * step, 0, -10 * step);
    offsets.RightArm = pose(-12 * step, 0, 10 * step);
  }

  // One-shot actions complement the source mocap with controlled counter-balance only.
  if (input.activeAction === 'kick' || input.activeAction === 'pass') {
    const preparation = 1 - smoothstep(0.16, 0.5, actionProgress);
    const followThrough = smoothstep(0.58, 0.94, actionProgress);
    const counter = strikeSign * actionEnvelope;
    offsets.Hips = pose(offsets.Hips?.pitchDeg ?? 0, -counter * 3.2, 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 2.2 * actionEnvelope, counter * 4.2, -counter * 2.2);
    offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - 4 * preparation + 3 * followThrough, 0, -7 * counter);
    offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - 4 * preparation + 3 * followThrough, 0, 7 * counter);
    const passScale = input.activeAction === 'pass' ? 0.72 : 1;
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + passScale * 1.4 * actionEnvelope, -counter * 3.2, 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + passScale * 2.2 * actionEnvelope, counter * 4.2, -counter * 2.2);
    if (input.strikeFoot === 'left') {
      offsets.RightUpLeg = pose(-3.5 * preparation, 0, 0);
      offsets.RightFoot = pose(2.5 * passScale * followThrough, 0, 0);
      offsets.LeftToeBase = pose(4 * passScale * followThrough, 0, 0);
    } else {
      offsets.LeftUpLeg = pose(-3.5 * preparation, 0, 0);
      offsets.LeftFoot = pose(2.5 * passScale * followThrough, 0, 0);
      offsets.RightToeBase = pose(4 * passScale * followThrough, 0, 0);
    }
  } else if (input.activeAction === 'receive') {
    const cushion = actionEnvelope;
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 2.5 * cushion, -side * 3 * cushion, 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 3.5 * cushion, side * 4 * cushion, 0);
    offsets.LeftArm = pose(-7 * cushion, 0, -10 * cushion);
    offsets.RightArm = pose(-7 * cushion, 0, 10 * cushion);
    if (input.strikeFoot === 'left') {
      offsets.LeftUpLeg = pose(8 * cushion, 0, 0);
      offsets.LeftFoot = pose(-6 * cushion, 0, 0);
    } else {
      offsets.RightUpLeg = pose(8 * cushion, 0, 0);
      offsets.RightFoot = pose(-6 * cushion, 0, 0);
    }
  }

  // Hand pose is independent from the arm clip: keeper catch needs open fingers,
  // while a punch must close into a fist even when the procedural fallback clip is active.
  const handAction = input.handAction ?? input.activeAction;
  const isKeeperClaim = handAction === 'goalkeeper_claim';
  const isKeeperDive = handAction === 'goalkeeper_dive_left' || handAction === 'goalkeeper_dive_right';
  const isKeeperPunch = handAction === 'goalkeeper_punch';
  const isDefenderBlock = handAction === 'defender_block';
  const isDefenderTackle = handAction === 'defender_tackle_left' || handAction === 'defender_tackle_right';
  const isDefensiveLunge = isDefenderTackle || handAction === 'defender_intercept';
  const tackleHandRecovery = isDefenderTackle ? smoothstep(0.58, 0.9, actionProgress) : 0;
  const claimClosure = smoothstep(0.46, 0.9, actionProgress);
  const punchClosure = smoothstep(0.2, 0.58, actionProgress);
  const handCurl = isKeeperPunch ? 8 + 15 * punchClosure :
    isKeeperClaim ? -7 + 16 * claimClosure :
    isKeeperDive ? 1 :
    isDefenderBlock ? 5 :
    isDefensiveLunge ? 14 - 11 * tackleHandRecovery : input.isShielding || input.isIntercepting ? 14 :
    run * 9;
  const handSpread = isKeeperClaim ? 5.2 * (1 - 0.45 * claimClosure) :
    isKeeperDive ? 3.8 : isDefenderBlock ? 2.8 : 0;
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
    const pushUp = smoothstep(0.62, 0.82, progress) * (1 - smoothstep(0.9, 1, progress));
    return {
      x: sign * (0.78 * reach + 0.06 * pushUp),
      y: -0.34 * reach + 0.065 * pushUp,
      z: 0.18 * reach + 0.035 * pushUp,
    };
  }
  if (input.activeAction === 'defender_tackle_left' || input.activeAction === 'defender_tackle_right') {
    const sign = input.activeAction === 'defender_tackle_left' ? -1 : 1;
    const pushUp = smoothstep(0.58, 0.8, progress) * (1 - smoothstep(0.9, 1, progress));
    return {
      x: sign * (0.62 * reach + 0.055 * pushUp),
      y: -0.28 * reach + 0.085 * pushUp,
      z: 0.25 * reach + 0.04 * pushUp,
    };
  }
  if (input.activeAction === 'header') {
    const jump = Math.sin(Math.PI * smoothstep(0.18, 0.82, progress));
    const landing = smoothstep(0.72, 1, progress);
    return { x: 0, y: 0.38 * jump - 0.025 * landing, z: 0.045 * jump };
  }
  if (input.activeAction === 'goalkeeper_claim') {
    const arc = Math.sin(progress * Math.PI);
    return { x: side * 0.08 * arc, y: 0.12 * arc, z: 0.08 * arc };
  }
  if (input.activeAction === 'goalkeeper_punch') {
    const arc = Math.sin(progress * Math.PI);
    return { x: side * 0.06 * arc, y: 0.2 * arc, z: 0.06 * arc };
  }
  if (input.activeAction === 'defender_block') {
    return { x: side * 0.08 * reach, y: -0.08 * reach, z: 0.06 * reach };
  }
  return { x: 0, y: 0, z: 0 };
}
