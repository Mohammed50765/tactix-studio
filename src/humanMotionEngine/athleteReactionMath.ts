import { shortestAngleDeltaDeg } from './locomotionMath';
import {
  AthleteReactionTag,
  BallStateSnapshot,
  DribbleStyle,
  HumanLocomotionState,
  PlayerRole,
  TeamSide,
} from './types';

export interface AwarenessActorInput {
  id: string;
  team: TeamSide;
  role: PlayerRole;
  x: number;
  z: number;
  vx: number;
  vz: number;
  speedMps: number;
  headingDeg: number;
  locomotionState: HumanLocomotionState;
  targetX: number | null;
  targetZ: number | null;
  isShielding: boolean;
  isIntercepting: boolean;
  hasBall: boolean;
  activeDribbleStyle?: DribbleStyle | null;
}

export interface AwarenessPeerSnapshot {
  id: string;
  team: TeamSide;
  role: PlayerRole;
  x: number;
  z: number;
  vx: number;
  vz: number;
  speedMps: number;
  headingDeg: number;
}

export interface AthleteAwarenessState {
  reactionTag: AthleteReactionTag;
  headYawDeg: number;
  headPitchDeg: number;
  neckYawDeg: number;
  neckPitchDeg: number;
  torsoLeanOffsetRad: number;
  torsoBankOffsetRad: number;
  torsoTwistOffsetRad: number;
  anticipationCrouchM: number;
  locomotionUrgencyScale: number;
  // Internal deterministic memory (for transition/deflection/feint detection)
  scanClockSec: number;
  turnoverTimerSec: number;
  turnoverKind: 'lost' | 'won' | null;
  deflectionTimerSec: number;
  feintTimerSec: number;
  feintDirSign: number;
  prevOwnerTeam: TeamSide | null;
  prevBallVx: number;
  prevBallVz: number;
  prevNearestOppId: string | null;
  prevNearestOppHeadingDeg: number | null;
  prevTargetX: number | null;
  prevTargetZ: number | null;
  instructionTimerSec: number;
  /** Deterministic short stumble/recovery triggered when a close defender is beaten by a feint. */
  stumbleTimerSec: number;
  stumbleCooldownSec: number;
  stumbleDirection: -1 | 1;
}

export function createInitialAthleteAwarenessState(): AthleteAwarenessState {
  return {
    reactionTag: 'idle-scan',
    headYawDeg: 0,
    headPitchDeg: 0,
    neckYawDeg: 0,
    neckPitchDeg: 0,
    torsoLeanOffsetRad: 0,
    torsoBankOffsetRad: 0,
    torsoTwistOffsetRad: 0,
    anticipationCrouchM: 0,
    locomotionUrgencyScale: 1.0,
    scanClockSec: 0,
    turnoverTimerSec: 0,
    turnoverKind: null,
    deflectionTimerSec: 0,
    feintTimerSec: 0,
    feintDirSign: 1,
    prevOwnerTeam: null,
    prevBallVx: 0,
    prevBallVz: 0,
    prevNearestOppId: null,
    prevNearestOppHeadingDeg: null,
    prevTargetX: null,
    prevTargetZ: null,
    instructionTimerSec: 0,
    stumbleTimerSec: 0,
    stumbleCooldownSec: 0,
    stumbleDirection: 1,
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function damp(current: number, target: number, lambda: number, dtSec: number): number {
  const alpha = 1 - Math.exp(-lambda * Math.max(0.001, dtSec));
  return current + (target - current) * alpha;
}

function getRoleProfile(role: PlayerRole): {
  scanRateHz: number;
  scanAmplitudeDeg: number;
  pressureSensitivity: number;
  attackBurstBonus: number;
  recoverBurstBonus: number;
  crouchBiasM: number;
} {
  switch (role) {
    case 'GK':
      return {
        scanRateHz: 0.25,
        scanAmplitudeDeg: 8,
        pressureSensitivity: 0.55,
        attackBurstBonus: 0.0,
        recoverBurstBonus: 0.03,
        crouchBiasM: 0.025,
      };
    case 'CB':
    case 'RB':
    case 'LB':
      return {
        scanRateHz: 0.48,
        scanAmplitudeDeg: 18,
        pressureSensitivity: 1.15,
        attackBurstBonus: 0.03,
        recoverBurstBonus: 0.09,
        crouchBiasM: 0.018,
      };
    case 'CDM':
    case 'CM':
      return {
        scanRateHz: 0.68,
        scanAmplitudeDeg: 24,
        pressureSensitivity: 1.0,
        attackBurstBonus: 0.06,
        recoverBurstBonus: 0.07,
        crouchBiasM: 0.012,
      };
    case 'RW':
    case 'LW':
    case 'ST':
      return {
        scanRateHz: 0.42,
        scanAmplitudeDeg: 15,
        pressureSensitivity: 0.9,
        attackBurstBonus: 0.09,
        recoverBurstBonus: 0.05,
        crouchBiasM: 0.01,
      };
  }
}

/**
 * Deterministic event-driven football intelligence & biomechanical awareness evaluator.
 * Computes head/neck scanning angles, anticipation crouch, body-feint bank, protective
 * shoulder twist, and first-step urgency bias purely from match state & role.
 */
export function stepAthleteAwareness(params: {
  prev: AthleteAwarenessState;
  actor: AwarenessActorInput;
  peers: AwarenessPeerSnapshot[];
  ball: BallStateSnapshot;
  dtSec: number;
}): AthleteAwarenessState {
  const dt = clamp(params.dtSec, 0.001, 0.05);
  const { prev, actor, peers, ball } = params;
  const roleProf = getRoleProfile(actor.role);

  const headingRad = (actor.headingDeg * Math.PI) / 180;
  const fwdX = Math.sin(headingRad);
  const fwdZ = Math.cos(headingRad);
  const rightX = Math.cos(headingRad);
  const rightZ = -Math.sin(headingRad);

  // 1) Nearest opponent & teammate analysis
  let nearestOpp: AwarenessPeerSnapshot | null = null;
  let nearestOppDist = Infinity;
  let nearestOppClosingMps = 0;

  let spaceBlockedAhead = false;
  let ownerPeer: AwarenessPeerSnapshot | null = null;

  for (const p of peers) {
    if (p.id === actor.id) continue;
    if (ball.ownerActorId === p.id) ownerPeer = p;
    const dx = p.x - actor.x;
    const dz = p.z - actor.z;
    const dist = Math.hypot(dx, dz);

    if (p.team !== actor.team) {
      if (dist < nearestOppDist) {
        nearestOppDist = dist;
        nearestOpp = p;
        if (dist > 0.05) {
          const ux = dx / dist;
          const uz = dz / dist;
          nearestOppClosingMps = (actor.vx - p.vx) * ux + (actor.vz - p.vz) * uz;
        }
      }
      if (dist < 6.5) {
        const fwdProj = dx * fwdX + dz * fwdZ;
        const latProj = Math.abs(dx * rightX + dz * rightZ);
        if (fwdProj > 0.4 && latProj < 2.2) {
          spaceBlockedAhead = true;
        }
      }
    }
  }

  // 2) Detect discrete match events
  const currentOwnerTeam: TeamSide | null = actor.hasBall
    ? actor.team
    : ownerPeer
      ? ownerPeer.team
      : null;

  let turnoverTimerSec = Math.max(0, prev.turnoverTimerSec - dt);
  let turnoverKind = turnoverTimerSec > 0 ? prev.turnoverKind : null;
  if (
    prev.prevOwnerTeam !== null &&
    currentOwnerTeam !== null &&
    prev.prevOwnerTeam !== currentOwnerTeam
  ) {
    turnoverTimerSec = 1.05;
    turnoverKind = currentOwnerTeam === actor.team ? 'won' : 'lost';
  }

  // Sudden ball direction change (deflection / rebound / crisp cut pass while in-flight/loose)
  let deflectionTimerSec = Math.max(0, prev.deflectionTimerSec - dt);
  const prevBallSpeed = Math.hypot(prev.prevBallVx, prev.prevBallVz);
  const currBallSpeed = Math.hypot(ball.vx, ball.vz);
  if (ball.possessionState !== 'controlled' && prevBallSpeed > 3.2 && currBallSpeed > 3.2) {
    const dot =
      (prev.prevBallVx * ball.vx + prev.prevBallVz * ball.vz) /
      (prevBallSpeed * currBallSpeed);
    if (dot < 0.72) {
      deflectionTimerSec = 0.55;
    }
  }

  // Opponent sharp cut detection within 7m
  let opponentChangedDir = false;
  let oppHeadingDelta = 0;
  if (nearestOpp && nearestOppDist < 7.0 && prev.prevNearestOppId === nearestOpp.id && prev.prevNearestOppHeadingDeg !== null) {
    oppHeadingDelta = shortestAngleDeltaDeg(prev.prevNearestOppHeadingDeg, nearestOpp.headingDeg);
    if (Math.abs(oppHeadingDelta) > 35 * dt * 15 && Math.abs(oppHeadingDelta) > 12) {
      opponentChangedDir = true;
    }
  }

  // Tactical instruction change detection
  let instructionTimerSec = Math.max(0, prev.instructionTimerSec - dt);
  if (
    actor.targetX !== null &&
    actor.targetZ !== null &&
    (prev.prevTargetX === null ||
      prev.prevTargetZ === null ||
      Math.hypot(actor.targetX - prev.prevTargetX, actor.targetZ - prev.prevTargetZ) > 2.4)
  ) {
    instructionTimerSec = 0.75;
  }

  // 3) Ball trajectory relative to actor
  const toBallX = ball.x - actor.x;
  const toBallZ = ball.z - actor.z;
  const ballDist = Math.hypot(toBallX, toBallZ);
  const ballHeadingDeg =
    ballDist > 0.15 ? (Math.atan2(toBallX, toBallZ) * 180) / Math.PI : actor.headingDeg;
  const ballRelYawDeg = shortestAngleDeltaDeg(actor.headingDeg, ballHeadingDeg);

  let ballClosingSpeed = 0;
  if (ballDist > 0.25 && currBallSpeed > 0.8) {
    ballClosingSpeed =
      (ball.vx * (-toBallX / ballDist) + ball.vz * (-toBallZ / ballDist));
  }
  const isBallApproaching =
    !actor.hasBall &&
    ball.possessionState === 'in-flight' &&
    ballDist < 17.5 &&
    ballClosingSpeed > 2.4;

  const isTeammatePassing =
    !actor.hasBall &&
    ((ownerPeer !== null && ownerPeer.team === actor.team) ||
      (ball.possessionState === 'in-flight' &&
        ball.lastTouchActorId !== null &&
        peers.some((p) => p.id === ball.lastTouchActorId && p.team === actor.team)));

  const isOpponentApproaching =
    nearestOpp !== null &&
    nearestOppDist < 5.2 &&
    (nearestOppClosingMps > 0.7 || nearestOppDist < 2.4);

  const isShotInFlight =
    ball.possessionState === 'in-flight' && (currBallSpeed > 15.5 || ball.y > 0.85);

  const isSpaceOpeningAhead =
    !spaceBlockedAhead &&
    actor.speedMps > 2.2 &&
    (actor.hasBall || actor.role === 'LW' || actor.role === 'RW' || actor.role === 'ST' || actor.role === 'CM');

  // 4) Trigger body feint pulse when ball-carrier executes feint/stepover OR evades close press at speed
  let feintTimerSec = Math.max(0, prev.feintTimerSec - dt);
  let feintDirSign = prev.feintDirSign;
  const wantsIntentionalFeint =
    actor.hasBall &&
    (actor.activeDribbleStyle === 'body-feint' ||
      actor.activeDribbleStyle === 'stepover' ||
      actor.activeDribbleStyle === 'beat-defender');
  if (
    actor.hasBall &&
    !actor.isShielding &&
    feintTimerSec <= 0 &&
    ((isOpponentApproaching && nearestOpp && nearestOppDist < 3.6 && actor.speedMps > 1.8) ||
      (wantsIntentionalFeint && actor.speedMps > 1.4))
  ) {
    const oppLat = nearestOpp
      ? (nearestOpp.x - actor.x) * rightX + (nearestOpp.z - actor.z) * rightZ
      : 1;
    // Dip weight briefly toward the defender before breaking opposite!
    feintDirSign = oppLat >= 0 ? 1 : -1;
    feintTimerSec = 0.46;
  }

  // A close defender can lose balance when the carrier's deterministic skill touch
  // crosses their body line. This is a timed stumble/recovery, not a ragdoll or teleport.
  let stumbleTimerSec = Math.max(0, prev.stumbleTimerSec - dt);
  let stumbleCooldownSec = Math.max(0, prev.stumbleCooldownSec - dt);
  let stumbleDirection = prev.stumbleDirection;
  const feintStyles: readonly DribbleStyle[] = [
    'body-feint', 'stepover', 'beat-defender', 'inside-cut',
    'outside-cut', 'cut-inside', 'cut-outside', 'turn-with-ball',
    'heavy-touch-recover',
  ];
  const carrierDistance = ownerPeer
    ? Math.hypot(ownerPeer.x - actor.x, ownerPeer.z - actor.z)
    : Infinity;
  const carrierIsBeatingDefender =
    !actor.hasBall &&
    currentOwnerTeam !== null &&
    currentOwnerTeam !== actor.team &&
    ownerPeer !== null &&
    ball.ownerActorId === ownerPeer.id &&
    carrierDistance < 1.65 &&
    ownerPeer.speedMps > 1.35 &&
    feintStyles.includes(ball.activeDribbleStyle ?? 'close-control');
  if (carrierIsBeatingDefender && ownerPeer !== null && stumbleCooldownSec <= 0) {
    const carrierLateralVelocity = ownerPeer.vx * rightX + ownerPeer.vz * rightZ;
    const carrierLateralPosition =
      (ownerPeer.x - actor.x) * rightX + (ownerPeer.z - actor.z) * rightZ;
    const lateralCue = Math.abs(carrierLateralVelocity) > 0.25
      ? carrierLateralVelocity
      : carrierLateralPosition;
    // The defender's body is pulled away from the carrier's exit lane.
    stumbleDirection = lateralCue >= 0 ? -1 : 1;
    stumbleTimerSec = 1.15;
    stumbleCooldownSec = 2.6;
  }

  // 5) Resolve primary semantic reaction & target posture adjustments
  const scanClockSec = prev.scanClockSec + dt;
  let reactionTag: AthleteReactionTag = 'idle-scan';
  let desiredHeadYawDeg = 0;
  let desiredHeadPitchDeg = 0;
  let desiredTorsoLeanRad = 0;
  let desiredTorsoBankRad = 0;
  let desiredTorsoTwistRad = 0;
  let desiredCrouchM = 0;
  let desiredUrgency = 1.0;

  if (actor.isShielding && actor.hasBall) {
    reactionTag = 'shield-protect';
    if (nearestOpp) {
      const oppAngle = (Math.atan2(nearestOpp.x - actor.x, nearestOpp.z - actor.z) * 180) / Math.PI;
      const oppRelYaw = shortestAngleDeltaDeg(actor.headingDeg, oppAngle);
      desiredHeadYawDeg = clamp(oppRelYaw * 0.55, -30, 30);
      // Turn opposite shoulder gently toward opponent while keeping ball protected
      desiredTorsoTwistRad = oppRelYaw >= 0 ? -0.14 : 0.14;
    }
    desiredTorsoLeanRad = 0.08;
    desiredCrouchM = 0.042;
    desiredUrgency = 0.98;
  } else if (feintTimerSec > 0) {
    reactionTag = 'feint-evade';
    const phase = 1 - feintTimerSec / 0.46;
    // Crisp S-curve hip/shoulder drop: dip first half, explode second half
    const wave = phase < 0.48 ? Math.sin((phase / 0.48) * Math.PI) : -Math.sin(((phase - 0.48) / 0.52) * Math.PI) * 0.75;
    desiredTorsoBankRad = feintDirSign * wave * 0.16;
    desiredTorsoTwistRad = -feintDirSign * wave * 0.12;
    desiredTorsoLeanRad = 0.06;
    desiredCrouchM = 0.032 * Math.abs(wave);
    desiredHeadYawDeg = clamp(ballRelYawDeg * 0.35 - feintDirSign * 14 * (1 - phase), -28, 28);
    desiredUrgency = 1.06;
  } else if (stumbleTimerSec > 0) {
    reactionTag = 'stumble-recover';
    const progress = clamp(1 - stumbleTimerSec / 1.15, 0, 1);
    const recoveryWave = Math.sin(Math.PI * progress) * (1 - 0.28 * progress);
    desiredHeadYawDeg = clamp(ballRelYawDeg * 0.4, -26, 26);
    desiredTorsoLeanRad = 0.12 * recoveryWave;
    desiredTorsoBankRad = stumbleDirection * 0.2 * recoveryWave;
    desiredTorsoTwistRad = -stumbleDirection * 0.13 * recoveryWave;
    desiredCrouchM = 0.028 + 0.022 * recoveryWave;
    desiredUrgency = 0.94 + 0.06 * progress;
  } else if (deflectionTimerSec > 0) {
    reactionTag = 'react-deflection';
    desiredHeadYawDeg = clamp(ballRelYawDeg * 0.85, -34, 34);
    desiredHeadPitchDeg = clamp((ball.y - 0.5) * 8, -10, 16);
    desiredCrouchM = 0.03 + roleProf.crouchBiasM;
    desiredUrgency = 1.07;
  } else if (isBallApproaching) {
    reactionTag = 'anticipate-pass';
    desiredHeadYawDeg = clamp(ballRelYawDeg * 0.78, -32, 32);
    desiredHeadPitchDeg = clamp(3 + (ball.y - 0.3) * 9, -8, 16);
    desiredTorsoLeanRad = 0.055;
    desiredCrouchM = 0.036 + roleProf.crouchBiasM;
    desiredUrgency = 1.04;
  } else if (turnoverTimerSec > 0 && turnoverKind === 'lost') {
    reactionTag = 'turnover-recover';
    desiredHeadYawDeg = clamp(ballRelYawDeg * 0.68, -32, 32);
    desiredTorsoLeanRad = 0.075;
    desiredCrouchM = 0.025 + roleProf.crouchBiasM;
    desiredUrgency = 1.0 + roleProf.recoverBurstBonus;
  } else if (turnoverTimerSec > 0 && turnoverKind === 'won') {
    reactionTag = 'turnover-attack';
    desiredHeadYawDeg = clamp(ballRelYawDeg * 0.35 + Math.sin(scanClockSec * 3.2) * 12, -28, 28);
    desiredTorsoLeanRad = 0.065;
    desiredUrgency = 1.0 + roleProf.attackBurstBonus;
  } else if (opponentChangedDir && actor.team !== currentOwnerTeam) {
    reactionTag = 'track-cut';
    if (nearestOpp) {
      const oppYaw = shortestAngleDeltaDeg(
        actor.headingDeg,
        (Math.atan2(nearestOpp.x - actor.x, nearestOpp.z - actor.z) * 180) / Math.PI
      );
      desiredHeadYawDeg = clamp(oppYaw * 0.75, -32, 32);
    }
    desiredTorsoBankRad = clamp((oppHeadingDelta / 90) * 0.1, -0.12, 0.12);
    desiredCrouchM = 0.038 + roleProf.crouchBiasM;
    desiredUrgency = 1.06;
  } else if (isOpponentApproaching) {
    reactionTag = 'brace-pressure';
    if (nearestOpp) {
      const oppYaw = shortestAngleDeltaDeg(
        actor.headingDeg,
        (Math.atan2(nearestOpp.x - actor.x, nearestOpp.z - actor.z) * 180) / Math.PI
      );
      // Defenders lock onto carrier + ball; attackers peek shoulder toward presser
      desiredHeadYawDeg =
        actor.team === currentOwnerTeam
          ? clamp(oppYaw * 0.52, -28, 28)
          : clamp(ballRelYawDeg * 0.65, -32, 32);
    }
    desiredTorsoLeanRad = actor.locomotionState === 'jockey' ? 0.07 : 0.04;
    desiredCrouchM = (0.028 + roleProf.crouchBiasM) * roleProf.pressureSensitivity;
    desiredUrgency = 1.03;
  } else if (isShotInFlight) {
    reactionTag = 'track-ball';
    desiredHeadYawDeg = clamp(ballRelYawDeg * 0.85, -34, 34);
    desiredHeadPitchDeg = clamp((ball.y - 0.5) * 10, -8, 18);
    desiredCrouchM = actor.role === 'GK' ? 0.055 : 0.015;
  } else if (isTeammatePassing) {
    reactionTag = 'anticipate-pass';
    // Check shoulder & ball line while opening hips slightly
    const scanWave = Math.sin(scanClockSec * Math.PI * 2 * roleProf.scanRateHz) * (roleProf.scanAmplitudeDeg * 0.45);
    desiredHeadYawDeg = clamp(ballRelYawDeg * 0.55 + scanWave, -32, 32);
    desiredHeadPitchDeg = 2.0;
    desiredCrouchM = 0.018 + roleProf.crouchBiasM;
  } else if (isSpaceOpeningAhead) {
    reactionTag = 'exploit-space';
    const scanWave = Math.sin(scanClockSec * Math.PI * 2 * roleProf.scanRateHz) * (roleProf.scanAmplitudeDeg * 0.4);
    desiredHeadYawDeg = clamp(scanWave + ballRelYawDeg * 0.25, -24, 24);
    desiredTorsoLeanRad = 0.045;
    desiredUrgency = 1.0 + roleProf.attackBurstBonus * 0.7;
  } else if (actor.speedMps > 0.35 || instructionTimerSec > 0) {
    reactionTag = 'track-ball';
    const scanWave =
      Math.sin(scanClockSec * Math.PI * 2 * roleProf.scanRateHz) *
      (roleProf.scanAmplitudeDeg * (actor.hasBall ? 0.35 : 0.55));
    desiredHeadYawDeg = clamp(ballRelYawDeg * 0.55 + scanWave, -30, 30);
    desiredHeadPitchDeg = actor.hasBall ? -5.0 : 1.0;
  } else {
    reactionTag = 'idle-scan';
    // Natural footballer spatial scanning even at rest (check left/right shoulder + ball)
    const scanWave = Math.sin(scanClockSec * Math.PI * 2 * roleProf.scanRateHz) * roleProf.scanAmplitudeDeg;
    desiredHeadYawDeg = clamp(ballRelYawDeg * 0.45 + scanWave, -30, 30);
    desiredHeadPitchDeg = clamp((ball.y - 0.4) * 4, -6, 10);
    desiredCrouchM = roleProf.crouchBiasM * 0.5;
  }

  // Split head/neck comfortably (60% Head, 40% Neck) and smooth-damp everything cleanly
  const totalHeadYaw = damp(prev.headYawDeg + prev.neckYawDeg, desiredHeadYawDeg, 10.5, dt);
  const totalHeadPitch = damp(prev.headPitchDeg + prev.neckPitchDeg, desiredHeadPitchDeg, 9.5, dt);

  return {
    reactionTag,
    headYawDeg: Number((totalHeadYaw * 0.6).toFixed(3)),
    neckYawDeg: Number((totalHeadYaw * 0.4).toFixed(3)),
    headPitchDeg: Number((totalHeadPitch * 0.62).toFixed(3)),
    neckPitchDeg: Number((totalHeadPitch * 0.38).toFixed(3)),
    torsoLeanOffsetRad: damp(prev.torsoLeanOffsetRad, desiredTorsoLeanRad, 9.0, dt),
    torsoBankOffsetRad: damp(prev.torsoBankOffsetRad, desiredTorsoBankRad, 11.0, dt),
    torsoTwistOffsetRad: damp(prev.torsoTwistOffsetRad, desiredTorsoTwistRad, 9.5, dt),
    anticipationCrouchM: clamp(damp(prev.anticipationCrouchM, desiredCrouchM, 10.0, dt), 0, 0.065),
    locomotionUrgencyScale: clamp(damp(prev.locomotionUrgencyScale, desiredUrgency, 8.0, dt), 0.94, 1.1),
    scanClockSec,
    turnoverTimerSec,
    turnoverKind,
    deflectionTimerSec,
    feintTimerSec,
    feintDirSign,
    prevOwnerTeam: currentOwnerTeam ?? prev.prevOwnerTeam,
    prevBallVx: ball.vx,
    prevBallVz: ball.vz,
    prevNearestOppId: nearestOpp?.id ?? null,
    prevNearestOppHeadingDeg: nearestOpp ? nearestOpp.headingDeg : null,
    prevTargetX: actor.targetX,
    prevTargetZ: actor.targetZ,
    instructionTimerSec,
    stumbleTimerSec,
    stumbleCooldownSec,
    stumbleDirection,
  };
}
