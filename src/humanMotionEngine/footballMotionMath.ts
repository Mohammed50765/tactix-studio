import { DribbleStyle, HumanLocomotionState, PlayerRole } from './types';

export type FootballPoseBone =
  | 'Hips' | 'Spine' | 'Spine1' | 'Spine2'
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
  activeAction: 'kick' | 'pass' | 'receive' | null;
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
    // Goalkeeper ready set: broad base, hands forward, elbows soft and weight over the toes.
    offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 4.5, 0, 0);
    offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 5.5, 0, 0);
    offsets.LeftUpLeg = pose(5, 0, -8);
    offsets.RightUpLeg = pose(5, 0, 8);
    offsets.LeftLeg = pose(13, 0, 0);
    offsets.RightLeg = pose(13, 0, 0);
    offsets.LeftArm = pose(-18, 0, -14);
    offsets.RightArm = pose(-18, 0, 14);
    offsets.LeftForeArm = pose(-22, 0, -5);
    offsets.RightForeArm = pose(-22, 0, 5);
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
      offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 4, 0, 0);
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 5.5, 0, 0);
      offsets.LeftArm = pose((offsets.LeftArm?.pitchDeg ?? 0) - 3, 0, -2);
      offsets.RightArm = pose((offsets.RightArm?.pitchDeg ?? 0) - 3, 0, 2);
    } else if (style === 'inside-cut' || style === 'cut-inside' || style === 'outside-cut' || style === 'cut-outside') {
      const cutDirection = style === 'inside-cut' || style === 'cut-inside' ? 1 : -1;
      offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 3, cutDirection * 8.5, -cutDirection * 5.5);
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 5, -cutDirection * 5, cutDirection * 8.5);
      offsets.Spine1 = pose(1.5, -cutDirection * 2.5, cutDirection * 3);
      offsets.LeftUpLeg = pose(7, 0, -cutDirection * 5);
      offsets.RightUpLeg = pose(7, 0, cutDirection * 5);
      offsets.LeftFoot = pose(5, 0, -cutDirection * 3);
      offsets.RightFoot = pose(5, 0, cutDirection * 3);
    } else if (style === 'body-feint' || style === 'beat-defender') {
      offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 2, sway * 10, -sway * 5);
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 3, -sway * 8, sway * 7);
      offsets.LeftArm = pose(-5 - sway * 4, 0, -10 - sway * 5);
      offsets.RightArm = pose(-5 + sway * 4, 0, 10 - sway * 5);
      offsets.LeftForeArm = pose(-15, 0, -3);
      offsets.RightForeArm = pose(-15, 0, 3);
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
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 2, sway * 3, 0);
    } else if (style === 'stop-and-go') {
      const crouch = 1 - smoothstep(0.12, 0.84, (Math.sin(phaseRad) + 1) * 0.5);
      offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 5 * crouch, 0, sway * 2);
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 7 * crouch, 0, 0);
      offsets.LeftUpLeg = pose(5 + 5 * crouch, 0, 0);
      offsets.RightUpLeg = pose(5 + 5 * crouch, 0, 0);
    } else if (style === 'turn-with-ball') {
      offsets.Hips = pose(offsets.Hips?.pitchDeg ?? 0, 11 * sway, -4 * sway);
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 3, -7 * sway, 5 * sway);
    } else if (style === 'heavy-touch-recover') {
      offsets.Hips = pose((offsets.Hips?.pitchDeg ?? 0) + 5, 2 * sway, 0);
      offsets.Spine = pose((offsets.Spine?.pitchDeg ?? 0) + 8, -3 * sway, 0);
      offsets.LeftArm = pose(-9, 0, -10);
      offsets.RightArm = pose(-9, 0, 10);
    }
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

  // Small wrist/finger articulation gives the faceless athlete convincing relaxed or braced hands.
  const handCurl = input.isShielding || input.isIntercepting ? 16 : run * 9;
  for (const finger of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'] as const) {
    const segments = finger === 'Thumb' ? [1, 2] : [1, 2, 3];
    for (const segment of segments) {
      const amount = handCurl * (segment === 1 ? 1 : segment === 2 ? 0.78 : 0.55);
      const leftFingerBone = `LeftHand${finger}${segment}` as FootballPoseBone;
      const rightFingerBone = `RightHand${finger}${segment}` as FootballPoseBone;
      offsets[leftFingerBone] = pose(amount, 0, 0);
      offsets[rightFingerBone] = pose(amount, 0, 0);
    }
  }

  return offsets;
}
