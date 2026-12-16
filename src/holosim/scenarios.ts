import {
  BALL_RADIUS,
  computeLeadingPass,
  evaluateCubicBezier,
  GK_REACTION_DELAY_SEC,
  solveExtremeR2CurlerShot,
  solveGoalkeeperIntercept,
  stepAerodynamicShot,
  stepRollingBall,
} from './ballistics';
import { clamp, computeDynamicStrideLength, normalizeAngle } from './biomechanics';
import { getPitchDimensions } from './pitchConfig';
import { evaluateMagicTouchAtTime, MAGIC_TOUCH_DURATION_SEC } from './magicTouchScenario';
import {
  BallFrameState,
  CameraBeat,
  DecisionCountdownState,
  HoloPitchFormat,
  HoloScenarioId,
  ImportedFormation,
  NetRippleEvent,
  PitchDimensions,
  PlayerFrameState,
  ScenarioFrame,
  StrikePoseInput,
  TeamSide,
  TelemetryFrame,
  Vec2,
  Vec3,
  WoodworkEvent,
} from './types';

export const SCENARIO_DURATIONS: Record<HoloScenarioId, number> = {
  s1_dribble_curl: 12.5,
  s2_shot_duel: 13.0,
  s3_press_escape: 15.5,
  s4_weak_side_7v7: 14.5,
  s5_messi_10_dna: 13.8,
  s6_magic_half_turn: MAGIC_TOUCH_DURATION_SEC,
  custom_import: 10.0,
};

export interface ScenarioEvalOptions {
  scenarioId: HoloScenarioId;
  pitchFormat: HoloPitchFormat;
  simTime: number;
  multiverseEnabled: boolean;
  decisionTimerEnabled: boolean;
  customFormation: ImportedFormation | null;
}

const NO_STRIKE: StrikePoseInput = { active: false, phase: 0, foot: 'right', power: 0 };

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

export function cubicEaseInOut(tRaw: number): number {
  const t = clamp(tRaw, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

interface Keyframe2D {
  t: number;
  x: number;
  z: number;
}

function samplePath(keys: Keyframe2D[], t: number): Vec2 {
  if (keys.length === 0) return { x: 0, z: 0 };
  const first = keys[0]!;
  if (t <= first.t) return { x: first.x, z: first.z };
  const last = keys[keys.length - 1]!;
  if (t >= last.t) return { x: last.x, z: last.z };

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i]!;
    const b = keys[i + 1]!;
    if (t >= a.t && t <= b.t) {
      const span = Math.max(1e-5, b.t - a.t);
      const u = cubicEaseInOut((t - a.t) / span);
      return { x: lerp(a.x, b.x, u), z: lerp(a.z, b.z, u) };
    }
  }
  return { x: last.x, z: last.z };
}

/**
 * Compute deterministic velocity, acceleration, yaw, angular velocity, and stride phase
 * from any parametric 2D path evaluator so foot placement stays locked with zero sliding
 * even when scrubbing or toggling Slow-Mo 0.25x.
 */
function buildKinematicsFromEval(
  evalPos: (time: number) => Vec2,
  t: number,
  fallbackYaw: number,
): {
  pos: Vec3;
  vel: Vec3;
  accel: Vec3;
  speed: number;
  yaw: number;
  angularVelocity: number;
  stridePhase: number;
} {
  const dt = 0.04;
  const pPrev = evalPos(Math.max(0, t - dt));
  const pNow = evalPos(t);
  const pNext = evalPos(t + dt);

  const vxPrev = t > dt * 0.5 ? (pNow.x - pPrev.x) / dt : 0;
  const vzPrev = t > dt * 0.5 ? (pNow.z - pPrev.z) / dt : 0;
  const vxNext = (pNext.x - pNow.x) / dt;
  const vzNext = (pNext.z - pNow.z) / dt;

  const vx = (vxPrev + vxNext) * 0.5;
  const vz = (vzPrev + vzNext) * 0.5;
  const speed = Math.hypot(vx, vz);

  const ax = (vxNext - vxPrev) / dt;
  const az = (vzNext - vzPrev) / dt;

  const yawPrev = Math.hypot(vxPrev, vzPrev) > 0.2 ? Math.atan2(vzPrev, vxPrev) : fallbackYaw;
  const yawNext = Math.hypot(vxNext, vzNext) > 0.2 ? Math.atan2(vzNext, vxNext) : fallbackYaw;
  const yaw = speed > 0.2 ? Math.atan2(vz, vx) : fallbackYaw;
  const angularVelocity = clamp(normalizeAngle(yawNext - yawPrev) / dt, -5.2, 5.2);

  // Deterministic integrated stride phase over [0, t] using Δd / dynamicStrideLength
  const steps = Math.max(1, Math.min(80, Math.ceil(t / 0.12)));
  const stepDt = t / steps;
  let phase = 0;
  let prev = evalPos(0);
  for (let i = 1; i <= steps; i++) {
    const cur = evalPos(i * stepDt);
    const dd = Math.hypot(cur.x - prev.x, cur.z - prev.z);
    const segSpeed = stepDt > 1e-4 ? dd / stepDt : 0;
    if (dd > 1e-4 && segSpeed > 0.08) {
      phase += (dd / computeDynamicStrideLength(segSpeed)) * Math.PI * 2;
    }
    prev = cur;
  }

  return {
    pos: { x: pNow.x, y: 0, z: pNow.z },
    vel: { x: vx, y: 0, z: vz },
    accel: { x: ax, y: 0, z: az },
    speed,
    yaw,
    angularVelocity,
    stridePhase: phase,
  };
}

function makeStrike(t: number, impactTime: number, foot: 'right' | 'left' = 'right', power = 0.9): StrikePoseInput {
  const windupStart = impactTime - 0.28;
  const followEnd = impactTime + 0.34;
  if (t < windupStart || t > followEnd) return NO_STRIKE;
  if (t < impactTime) {
    return { active: true, phase: (t - impactTime) / 0.28, foot, power };
  }
  return { active: true, phase: (t - impactTime) / 0.34, foot, power };
}

/**
 * Simulate an aerodynamic shot + dual-outcome goalkeeper interaction + net ripple/woodwork
 * cleanly from launchTime to current time t, returning ball state, trail points, GK state,
 * and net/woodwork events.
 */
function simulateShotSegment(
  origin: Vec3,
  vel: Vec3,
  spin: Vec3,
  gkOrigin: Vec3,
  launchTime: number,
  t: number,
  dims: PitchDimensions,
  gkDiveSpeed = 5.6,
): {
  ballPos: Vec3;
  ballVel: Vec3;
  trail: Vec3[];
  intercept: ReturnType<typeof solveGoalkeeperIntercept>;
  gkPos: Vec3;
  gkDiveProgress: number;
  gkDiveDir: number;
  gkIsKBlock: boolean;
  netRipple: NetRippleEvent | null;
  woodwork: WoodworkEvent | null;
} {
  const intercept = solveGoalkeeperIntercept(origin, vel, spin, gkOrigin, dims, gkDiveSpeed);
  const elapsed = Math.max(0, t - launchTime);
  const dt = 0.01;
  let sim = { pos: { ...origin }, vel: { ...vel }, spin: { ...spin } };
  const trail: Vec3[] = [{ ...origin }];
  const goalX = dims.length / 2;
  const netBackX = goalX + dims.goalDepth - 0.14;

  let hitTime: number | null = null;
  let hitType: 'save' | 'goal' | 'woodwork' | null = null;

  const totalSteps = Math.min(450, Math.floor(elapsed / dt));
  for (let i = 0; i < totalSteps; i++) {
    const curT = (i + 1) * dt;
    if (hitTime === null && curT >= intercept.ballArrivalTime) {
      hitTime = curT;
      hitType = intercept.outcome;
      if (intercept.outcome === 'save') {
        sim.pos = { x: goalX - 0.55, y: intercept.goalPlaneHit.y, z: intercept.goalPlaneHit.z };
        sim.vel = { ...intercept.deflectionVel };
        sim.spin = { x: 0, y: 0, z: 0 };
      } else if (intercept.outcome === 'woodwork') {
        sim.pos = { ...intercept.goalPlaneHit };
        sim.vel = { ...intercept.deflectionVel };
        sim.spin = { x: 0, y: 0, z: 0 };
      }
    }

    sim = stepAerodynamicShot(sim, dt);

    // Clamp ball inside back, side, and top net with heavy kinetic damping on goal (zero pass-through)
    if (hitType === 'goal') {
      const halfNetW = dims.goalWidth / 2 - BALL_RADIUS - 0.04;
      const maxNetH = dims.goalHeight - BALL_RADIUS - 0.04;
      if (sim.pos.x > netBackX) {
        sim.pos.x = netBackX;
        sim.vel.x = -Math.abs(sim.vel.x) * 0.12;
        sim.vel.y *= 0.25;
        sim.vel.z *= 0.22;
      }
      if (sim.pos.z > halfNetW) {
        sim.pos.z = halfNetW;
        sim.vel.z = -Math.abs(sim.vel.z) * 0.15;
      } else if (sim.pos.z < -halfNetW) {
        sim.pos.z = -halfNetW;
        sim.vel.z = Math.abs(sim.vel.z) * 0.15;
      }
      if (sim.pos.y > maxNetH) {
        sim.pos.y = maxNetH;
        sim.vel.y = -Math.abs(sim.vel.y) * 0.18;
      }
    }

    if (i % 3 === 0) {
      trail.push({ ...sim.pos });
    }
  }
  trail.push({ ...sim.pos });

  // Goalkeeper dive starts strictly after 0.20s human reaction delay
  const diveStart = launchTime + GK_REACTION_DELAY_SEC;
  const diveDuration = Math.max(0.32, intercept.gkReachTime - GK_REACTION_DELAY_SEC + 0.18);
  const gkDiveProgress = t > diveStart ? clamp((t - diveStart) / diveDuration, 0, 1) : 0;
  const slideDist = intercept.outcome === 'save'
    ? Math.min(intercept.diveDistance, dims.goalWidth * 0.44)
    : Math.min(intercept.diveDistance * 0.82, dims.goalWidth * 0.40);
  const gkZ = gkOrigin.z + intercept.diveDir * slideDist * Math.sin(gkDiveProgress * Math.PI * 0.5);
  const gkPos: Vec3 = { x: gkOrigin.x, y: 0, z: gkZ };

  let netRipple: NetRippleEvent | null = null;
  let woodwork: WoodworkEvent | null = null;
  if (hitTime !== null && hitType === 'goal') {
    const netImpactDelay = 0.07;
    const sinceNet = elapsed - (hitTime + netImpactDelay);
    if (sinceNet >= 0 && sinceNet <= 2.3) {
      netRipple = {
        active: true,
        goalSide: 'right',
        impactLocal: {
          x: 0,
          y: clamp(intercept.goalPlaneHit.y, 0.2, dims.goalHeight - 0.15),
          z: clamp(intercept.goalPlaneHit.z, -dims.goalWidth * 0.46, dims.goalWidth * 0.46),
        },
        strength: 0.95,
        timeSinceImpact: sinceNet,
      };
    }
  } else if (hitTime !== null && hitType === 'woodwork') {
    const sinceWood = elapsed - hitTime;
    if (sinceWood >= 0 && sinceWood <= 0.8) {
      woodwork = {
        active: true,
        goalSide: 'right',
        impactPoint: { ...intercept.goalPlaneHit },
        vibrationTime: sinceWood,
        strength: 1.0,
      };
    }
  }

  return {
    ballPos: sim.pos,
    ballVel: sim.vel,
    trail,
    intercept,
    gkPos,
    gkDiveProgress,
    gkDiveDir: intercept.diveDir,
    gkIsKBlock: intercept.animation === 'k-block',
    netRipple,
    woodwork,
  };
}

/**
 * Helper to scale base 44x24m coordinates parametrically to 5v5, 6v6, 7v7, 8v8, or 11v11.
 */
function makeScaler(dims: PitchDimensions) {
  const sx = dims.length / 44;
  const sz = dims.width / 24;
  return {
    sx,
    sz,
    pt: (x: number, z: number): Vec2 => ({ x: x * sx, z: z * sz }),
    goalX: dims.length / 2,
  };
}

function evaluateTouchPushDribble(
  carrierEval: (time: number) => Vec2,
  t: number,
  stridePhase: number,
  pushDistM: number,
): Vec3 {
  const p = carrierEval(t);
  const pAhead = carrierEval(t + 0.06);
  const dx = pAhead.x - p.x;
  const dz = pAhead.z - p.z;
  const mag = Math.hypot(dx, dz);
  const ux = mag > 1e-4 ? dx / mag : 1;
  const uz = mag > 1e-4 ? dz / mag : 0;
  // Decoupled push pulse synchronized to lead-foot stride
  const pulse = 0.5 + 0.5 * Math.sin(stridePhase);
  const leadDist = 0.32 + pushDistM * (0.45 + 0.55 * pulse);
  return { x: p.x + ux * leadDist, y: BALL_RADIUS, z: p.z + uz * leadDist };
}

/* ============================================================================
 * SCENARIO 1: 1v2 Dribble, Give-and-Go & Top-Corner Curl (12.5s)
 * ============================================================================ */
function evalScenario1(opts: ScenarioEvalOptions, dims: PitchDimensions): ScenarioFrame {
  const t = clamp(opts.simTime, 0, SCENARIO_DURATIONS.s1_dribble_curl);
  const S = makeScaler(dims);

  // #10 (YOU) path: approaches -> plays leading pass to #7 at t=1.6 -> sprints into half-space ->
  // receives return cutback at t=4.2 -> 0.25s body feint (5.2..5.45) -> S-curve Bézier weave past Def #4 & #5 (5.45..8.4) ->
  // 26 m/s Magnus top-corner curl at t=8.65
  const u10Eval = (time: number): Vec2 => {
    if (time < 5.45) {
      return samplePath(
        [
          { t: 0.0, ...S.pt(-8.0, 2.2) },
          { t: 1.6, ...S.pt(-3.5, 1.8) },
          { t: 3.1, ...S.pt(1.2, 0.5) },
          { t: 4.2, ...S.pt(4.6, -0.4) },
          { t: 5.2, ...S.pt(6.6, -0.8) },
          { t: 5.45, ...S.pt(7.0, -0.35) }, // body feint dip right
        ],
        time,
      );
    }
    if (time <= 8.65) {
      // Continuous cubic Bézier S-curve beating Def #4 then Def #5
      const u = clamp((time - 5.45) / 3.2, 0, 1);
      return evaluateCubicBezier(
        S.pt(7.0, -0.35),
        S.pt(9.6, -4.6),
        S.pt(11.4, 3.8),
        S.pt(13.6, -1.6),
        u,
      );
    }
    return samplePath(
      [
        { t: 8.65, ...S.pt(13.6, -1.6) },
        { t: 10.2, ...S.pt(14.8, -1.2) },
        { t: 12.5, ...S.pt(15.2, -1.0) },
      ],
      time,
    );
  };

  // Winger #7 path: overlapping sprint down right wing, receives leading pass at t=2.75, cuts back at t=3.25
  const u7Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-2.5, 7.6) },
        { t: 1.6, ...S.pt(1.5, 7.8) },
        { t: 2.75, ...S.pt(6.2, 7.4) },
        { t: 3.3, ...S.pt(7.2, 6.6) },
        { t: 5.5, ...S.pt(10.5, 7.2) },
        { t: 12.5, ...S.pt(13.8, 6.2) },
      ],
      time,
    );

  // Support teammate #9 pinning far-side defender
  const u9Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(5.5, -5.8) },
        { t: 4.5, ...S.pt(10.0, -5.6) },
        { t: 9.0, ...S.pt(14.8, -5.2) },
        { t: 12.5, ...S.pt(16.0, -4.4) },
      ],
      time,
    );

  // Defender #4: reacts with 0.35s human delay to body feint at 5.2s -> overcommits right (Momentum Lock!)
  const d4Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(6.0, 0.5) },
        { t: 3.8, ...S.pt(8.2, 0.2) },
        { t: 5.55, ...S.pt(8.4, 0.8) }, // 0.35s delayed commitment into feint direction
        { t: 6.4, ...S.pt(8.8, 2.7) },  // Momentum Lock overcommit 1-2 steps!
        { t: 8.6, ...S.pt(9.8, 1.1) },
        { t: 12.5, ...S.pt(11.4, 0.4) },
      ],
      time,
    );

  // Defender #5: closes out on S-curve exit, beaten by second bend
  const d5Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(12.2, -1.8) },
        { t: 5.5, ...S.pt(13.4, -2.1) },
        { t: 7.4, ...S.pt(13.0, 1.4) }, // pulled toward inside curve
        { t: 8.7, ...S.pt(14.0, 0.6) }, // late recovery as #10 shoots
        { t: 12.5, ...S.pt(15.0, -0.5) },
      ],
      time,
    );

  const d2Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(6.2, 6.2) },
        { t: 3.3, ...S.pt(8.8, 6.4) },
        { t: 12.5, ...S.pt(14.0, 5.4) },
      ],
      time,
    );

  const k10 = buildKinematicsFromEval(u10Eval, t, 0);
  const k7 = buildKinematicsFromEval(u7Eval, t, 0);
  const k9 = buildKinematicsFromEval(u9Eval, t, 0);
  const kd4 = buildKinematicsFromEval(d4Eval, t, Math.PI);
  const kd5 = buildKinematicsFromEval(d5Eval, t, Math.PI);
  const kd2 = buildKinematicsFromEval(d2Eval, t, Math.PI);

  // Predictive leading pass calculation at t=1.6 from #10 to #7
  const pass1Origin = u10Eval(1.6);
  const pass1Target = computeLeadingPass(pass1Origin, u7Eval(1.6), { x: 4.1 * S.sx, z: -0.3 * S.sz }, 11.5);
  const cutbackOrigin = u7Eval(3.25);
  const cutbackTarget = u10Eval(4.2);

  // Shot parameters at t = 8.65: 26 m/s Magnus top-right corner curl (T_ball ~0.38s vs T_gk ~0.58s)
  const shotOrigin2D = u10Eval(8.65);
  const shotOrigin: Vec3 = { x: shotOrigin2D.x + 0.35, y: BALL_RADIUS, z: shotOrigin2D.z };
  const targetCornerZ = dims.goalWidth * 0.42;
  const distToGoal = S.goalX - shotOrigin.x;
  const flightEst = distToGoal / 26.0;
  const shotVel: Vec3 = {
    x: 26.0,
    y: (dims.goalHeight * 0.78 + 0.5 * 9.81 * flightEst * flightEst) / flightEst,
    z: (targetCornerZ - shotOrigin.z) / flightEst - 1.15, // launches outward, Magnus curves sharply into top-right corner
  };
  const shotSpin: Vec3 = { x: 0, y: -48, z: 0 }; // strong curling spin curving +Z toward top-right corner
  const gkOrigin: Vec3 = { x: S.goalX - 0.85, y: 0, z: -0.45 };

  let ballPos: Vec3;
  let ballVel: Vec3 = { x: 0, y: 0, z: 0 };
  let auraMode: BallFrameState['auraMode'] = 'cyan';
  let trailPoints: Vec3[] = [];
  let netRipple: NetRippleEvent | null = null;
  let woodwork: WoodworkEvent | null = null;
  let gkPos: Vec3 = { ...gkOrigin };
  let gkDiveDir = 0;
  let gkDiveProgress = 0;
  let gkIsKBlock = false;
  let soundCue: ScenarioFrame['soundCue'] = 'none';
  let calloutBadge: ScenarioFrame['calloutBadge'] = null;

  if (t < 1.6) {
    ballPos = evaluateTouchPushDribble(u10Eval, t, k10.stridePhase, 0.45);
    ballVel = k10.vel;
  } else if (t < 2.75) {
    const u = clamp((t - 1.6) / 1.15, 0, 1);
    const r = stepRollingBall(pass1Origin, pass1Target.initialVelocity, t - 1.6);
    ballPos = {
      x: lerp(pass1Origin.x, u7Eval(2.75).x, u),
      y: BALL_RADIUS,
      z: lerp(pass1Origin.z, u7Eval(2.75).z, u),
    };
    ballVel = { x: r.vel.x, y: 0, z: r.vel.z };
    auraMode = 'gold';
    if (Math.abs(t - 1.62) < 0.04) soundCue = 'strike';
  } else if (t < 3.25) {
    ballPos = evaluateTouchPushDribble(u7Eval, t, k7.stridePhase, 0.4);
    ballVel = k7.vel;
  } else if (t < 4.2) {
    const u = clamp((t - 3.25) / 0.95, 0, 1);
    ballPos = {
      x: lerp(cutbackOrigin.x, cutbackTarget.x, u),
      y: BALL_RADIUS,
      z: lerp(cutbackOrigin.z, cutbackTarget.z, u),
    };
    ballVel = {
      x: (cutbackTarget.x - cutbackOrigin.x) / 0.95,
      y: 0,
      z: (cutbackTarget.z - cutbackOrigin.z) / 0.95,
    };
    auraMode = 'green';
    if (Math.abs(t - 3.27) < 0.04) soundCue = 'strike';
  } else if (t < 8.65) {
    const pushDist = t > 5.45 ? 0.95 : 0.4;
    ballPos = evaluateTouchPushDribble(u10Eval, t, k10.stridePhase, pushDist);
    ballVel = k10.vel;
    auraMode = t > 8.2 ? 'gold' : 'green';
  } else {
    const shot = simulateShotSegment(shotOrigin, shotVel, shotSpin, gkOrigin, 8.65, t, dims, 5.2);
    ballPos = shot.ballPos;
    ballVel = shot.ballVel;
    trailPoints = shot.trail;
    gkPos = shot.gkPos;
    gkDiveDir = shot.gkDiveDir;
    gkDiveProgress = shot.gkDiveProgress;
    gkIsKBlock = shot.gkIsKBlock;
    netRipple = shot.netRipple;
    woodwork = shot.woodwork;
    auraMode = 'gold';
    if (Math.abs(t - 8.67) < 0.04) soundCue = 'strike';
    if (netRipple && netRipple.timeSinceImpact < 0.06) soundCue = 'net';
    if (netRipple) calloutBadge = 'goal';
  }

  // Body feint 0.25s dip between 5.2 and 5.45s
  const feintRoll = t >= 5.15 && t <= 5.55
    ? Math.sin(((t - 5.15) / 0.4) * Math.PI) * 0.42
    : 0;

  const players: PlayerFrameState[] = [
    {
      id: 'u10',
      number: 10,
      team: 'user',
      isFocalYou: true,
      position: k10.pos,
      velocity: k10.vel,
      acceleration: k10.accel,
      yaw: t > 8.4 ? Math.atan2(targetCornerZ - k10.pos.z, S.goalX - k10.pos.x) : k10.yaw,
      angularVelocity: k10.angularVelocity,
      speed: k10.speed,
      stridePhase: k10.stridePhase,
      scanYawOffset: t > 3.6 && t < 4.1 ? 0.65 * Math.sin(((t - 3.6) / 0.5) * Math.PI) : 0,
      lookAtTarget: ballPos,
      strike: t < 2.2 ? makeStrike(t, 1.6, 'right', 0.72) : makeStrike(t, 8.65, 'right', 1.0),
      bodyFeintRoll: feintRoll,
      highlightGold: t >= 8.4,
      badgeKey: 'you',
    },
    {
      id: 'u7',
      number: 7,
      team: 'user',
      position: k7.pos,
      velocity: k7.vel,
      acceleration: k7.accel,
      yaw: k7.yaw,
      angularVelocity: k7.angularVelocity,
      speed: k7.speed,
      stridePhase: k7.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: makeStrike(t, 3.25, 'left', 0.68),
      bodyFeintRoll: 0,
      isOpenTarget: t >= 0.8 && t <= 3.1,
    },
    {
      id: 'u9',
      number: 9,
      team: 'user',
      position: k9.pos,
      velocity: k9.vel,
      acceleration: k9.accel,
      yaw: k9.yaw,
      angularVelocity: k9.angularVelocity,
      speed: k9.speed,
      stridePhase: k9.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
      isOpenTarget: t > 3.1 && t <= 5.2,
    },
    {
      id: 'd4',
      number: 4,
      team: 'opponent',
      position: kd4.pos,
      velocity: kd4.vel,
      acceleration: kd4.accel,
      yaw: Math.atan2(k10.pos.z - kd4.pos.z, k10.pos.x - kd4.pos.x),
      angularVelocity: kd4.angularVelocity,
      speed: kd4.speed,
      stridePhase: kd4.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: k10.pos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'd5',
      number: 5,
      team: 'opponent',
      position: kd5.pos,
      velocity: kd5.vel,
      acceleration: kd5.accel,
      yaw: Math.atan2(k10.pos.z - kd5.pos.z, k10.pos.x - kd5.pos.x),
      angularVelocity: kd5.angularVelocity,
      speed: kd5.speed,
      stridePhase: kd5.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: k10.pos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'd2',
      number: 2,
      team: 'opponent',
      position: kd2.pos,
      velocity: kd2.vel,
      acceleration: kd2.accel,
      yaw: Math.atan2(k7.pos.z - kd2.pos.z, k7.pos.x - kd2.pos.x),
      angularVelocity: kd2.angularVelocity,
      speed: kd2.speed,
      stridePhase: kd2.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: k7.pos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'gk_opp',
      number: 1,
      team: 'gk_opponent',
      position: gkPos,
      velocity: { x: 0, y: 0, z: 0 },
      acceleration: { x: 0, y: 0, z: 0 },
      yaw: Math.PI,
      angularVelocity: 0,
      speed: 0,
      stridePhase: 0,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
      gkDiveDir,
      gkDiveProgress,
      gkIsKBlock,
    },
  ];

  // Staged telemetry (strictly max 1-2 active layers per beat)
  const telemetry: TelemetryFrame = {
    visionCones: [],
    blindSpots: [],
    momentumVectors: [],
    tacticalArcs: [],
    passingTriangles: [],
  };

  if (t >= 0.9 && t <= 3.5) {
    telemetry.passingTriangles!.push([
      { x: k10.pos.x, z: k10.pos.z },
      { x: k7.pos.x, z: k7.pos.z },
      { x: k9.pos.x, z: k9.pos.z },
    ]);
  } else if (t >= 5.2 && t <= 7.8) {
    telemetry.momentumVectors.push({
      origin: { x: kd4.pos.x, z: kd4.pos.z },
      velocity: { x: kd4.vel.x, z: kd4.vel.z },
      color: 'red',
      opacity: 0.85,
    });
    const curveArc: Vec3[] = [];
    for (let i = 0; i <= 18; i++) {
      const p = evaluateCubicBezier(S.pt(7.0, -0.35), S.pt(9.6, -4.6), S.pt(11.4, 3.8), S.pt(13.6, -1.6), i / 18);
      curveArc.push({ x: p.x, y: 0.08, z: p.z });
    }
    telemetry.tacticalArcs.push({ points: curveArc, color: 'green', opacity: 0.72 });
  } else if (t >= 8.55 && trailPoints.length > 2) {
    telemetry.tacticalArcs.push({ points: trailPoints, color: 'gold', opacity: 0.92 });
  }

  let autoCamera: CameraBeat;
  if (t < 4.5) {
    autoCamera = { mode: 'broadcast', focalPlayerId: 'u10' };
  } else if (t < 8.4) {
    autoCamera = { mode: 'closeup', focalPlayerId: 'u10' };
  } else {
    autoCamera = {
      mode: 'broadcast',
      focalPlayerId: 'u10',
      customPos: { x: k10.pos.x - 6.5 * S.sx, y: 3.4, z: k10.pos.z - 4.2 * S.sz },
      customLookAt: { x: S.goalX - 1.2, y: 1.35, z: targetCornerZ * 0.45 },
    };
  }

  const phaseLabelKey = t < 4.2
    ? 's1_pass'
    : t < 6.3
      ? 's1_feint'
      : t < 8.5
        ? 's1_scurve'
        : 's1_curl';

  return {
    simTime: t,
    duration: SCENARIO_DURATIONS.s1_dribble_curl,
    timeScaleOverride: null,
    players,
    ball: {
      position: ballPos,
      velocity: ballVel,
      spin: t >= 8.65 ? shotSpin : { x: 0, y: 0, z: 0 },
      rollQuatAxis: { x: 0, y: 0, z: -1 },
      rollAngleDelta: Math.hypot(ballVel.x, ballVel.z) * 0.016 / BALL_RADIUS,
      auraMode,
      inFlight: t >= 8.65,
      trailPoints,
    },
    telemetry,
    autoCamera,
    countdown: null,
    tunnelVisionIntensity: 0,
    netRipple,
    woodwork,
    calloutBadge,
    soundCue,
    phaseLabelKey,
  };
}

/* ============================================================================
 * SCENARIO 2: Shot Quality Duel — Save vs. Goal (13.0s)
 * Beat 1 (0..6.0s): Central rushed 16 m/s shot -> GK dives full stretch & parries wide!
 * Beat 2 (6.0..13.0s): Setup touch opening angle + 25.5 m/s clinical corner finish -> Net Ripple!
 * ============================================================================ */
function evalScenario2(opts: ScenarioEvalOptions, dims: PitchDimensions): ScenarioFrame {
  const t = clamp(opts.simTime, 0, SCENARIO_DURATIONS.s2_shot_duel);
  const S = makeScaler(dims);
  const isBeat1 = t < 6.0;
  const bt = isBeat1 ? t : t - 6.0;

  // Striker #10 path for Beat 1 (central rushed) vs Beat 2 (angled setup touch)
  const strikerEval = (time: number): Vec2 => {
    if (time < 6.0) {
      return samplePath(
        [
          { t: 0.0, ...S.pt(7.2, 0.2) },
          { t: 1.5, ...S.pt(11.4, 0.3) },
          { t: 2.1, ...S.pt(12.2, 0.35) },
          { t: 6.0, ...S.pt(12.8, 0.35) },
        ],
        time,
      );
    }
    return samplePath(
      [
        { t: 6.0, ...S.pt(7.2, 0.2) },
        { t: 7.3, ...S.pt(10.8, 0.4) },
        { t: 8.3, ...S.pt(12.8, -2.2) }, // crisp diagonal setup touch creating corner angle
        { t: 8.9, ...S.pt(13.6, -2.5) },
        { t: 13.0, ...S.pt(14.5, -2.2) },
      ],
      time,
    );
  };

  const defEval = (time: number): Vec2 => {
    if (time < 6.0) {
      return samplePath(
        [
          { t: 0.0, ...S.pt(13.8, -2.6) },
          { t: 2.2, ...S.pt(13.2, -1.2) },
          { t: 6.0, ...S.pt(13.6, -1.0) },
        ],
        time,
      );
    }
    return samplePath(
      [
        { t: 6.0, ...S.pt(13.8, -2.6) },
        { t: 7.5, ...S.pt(13.4, -0.4) }, // drawn inside before setup touch
        { t: 9.0, ...S.pt(14.2, -0.8) },
        { t: 13.0, ...S.pt(15.2, -1.4) },
      ],
      time,
    );
  };

  const k10 = buildKinematicsFromEval(strikerEval, t, 0);
  const kd = buildKinematicsFromEval(defEval, t, Math.PI);
  const gkOrigin: Vec3 = { x: S.goalX - 0.85, y: 0, z: 0.1 };

  let ballPos: Vec3;
  let ballVel: Vec3 = { x: 0, y: 0, z: 0 };
  let auraMode: BallFrameState['auraMode'] = isBeat1 ? 'red' : 'gold';
  let trailPoints: Vec3[] = [];
  let gkPos: Vec3 = { ...gkOrigin };
  let gkDiveDir = 0;
  let gkDiveProgress = 0;
  let gkIsKBlock = false;
  let netRipple: NetRippleEvent | null = null;
  let woodwork: WoodworkEvent | null = null;
  let calloutBadge: ScenarioFrame['calloutBadge'] = null;
  let soundCue: ScenarioFrame['soundCue'] = 'none';

  if (isBeat1) {
    const launch = 2.05;
    if (t < launch) {
      ballPos = evaluateTouchPushDribble(strikerEval, t, k10.stridePhase, 0.45);
      ballVel = k10.vel;
      auraMode = 'cyan';
    } else {
      const origin2D = strikerEval(launch);
      const shotOrigin: Vec3 = { x: origin2D.x + 0.3, y: BALL_RADIUS, z: origin2D.z };
      const dist = S.goalX - shotOrigin.x;
      // Rushed 15.5 m/s central-ish shot: T_ball ~0.65s vs T_gk ~0.35s => GUARANTEED SAVE!
      const shotVel: Vec3 = { x: Math.max(14.5, dist / 0.64), y: 4.1, z: 0.95 };
      const shot = simulateShotSegment(shotOrigin, shotVel, { x: 0, y: 0, z: 0 }, gkOrigin, launch, t, dims, 6.2);
      ballPos = shot.ballPos;
      ballVel = shot.ballVel;
      trailPoints = shot.trail;
      gkPos = shot.gkPos;
      gkDiveDir = shot.gkDiveDir;
      gkDiveProgress = shot.gkDiveProgress;
      gkIsKBlock = shot.gkIsKBlock;
      auraMode = 'red';
      if (Math.abs(t - launch) < 0.04) soundCue = 'strike';
      if (t >= launch + shot.intercept.ballArrivalTime) {
        calloutBadge = 'save';
        if (Math.abs(t - (launch + shot.intercept.ballArrivalTime)) < 0.04) soundCue = 'strike';
      }
    }
  } else {
    const launch = 8.85;
    if (t < launch) {
      ballPos = evaluateTouchPushDribble(strikerEval, t, k10.stridePhase, 0.55);
      ballVel = k10.vel;
      auraMode = t > 8.1 ? 'gold' : 'green';
    } else {
      const origin2D = strikerEval(launch);
      const shotOrigin: Vec3 = { x: origin2D.x + 0.35, y: BALL_RADIUS, z: origin2D.z };
      const dist = S.goalX - shotOrigin.x;
      const targetZ = dims.goalWidth * 0.43; // clinical far corner
      const flight = dist / 25.5;
      // Clinical 25.5 m/s corner finish: T_ball ~0.35s vs T_gk ~0.58s => FINGERTIP MISS + NET RIPPLE!
      const shotVel: Vec3 = {
        x: dist / flight,
        y: (0.62 + 0.5 * 9.81 * flight * flight) / flight,
        z: (targetZ - shotOrigin.z) / flight - 2.6,
      };
      const spin: Vec3 = { x: 0, y: -34, z: 0 };
      const shot = simulateShotSegment(shotOrigin, shotVel, spin, gkOrigin, launch, t, dims, 5.2);
      ballPos = shot.ballPos;
      ballVel = shot.ballVel;
      trailPoints = shot.trail;
      gkPos = shot.gkPos;
      gkDiveDir = shot.gkDiveDir;
      gkDiveProgress = shot.gkDiveProgress;
      gkIsKBlock = shot.gkIsKBlock;
      netRipple = shot.netRipple;
      woodwork = shot.woodwork;
      auraMode = 'gold';
      if (Math.abs(t - launch) < 0.04) soundCue = 'strike';
      if (netRipple && netRipple.timeSinceImpact < 0.06) soundCue = 'net';
      if (netRipple) calloutBadge = 'goal';
    }
  }

  const players: PlayerFrameState[] = [
    {
      id: 'u10',
      number: 10,
      team: 'user',
      isFocalYou: true,
      position: k10.pos,
      velocity: k10.vel,
      acceleration: k10.accel,
      yaw: Math.atan2((isBeat1 ? 0.8 : dims.goalWidth * 0.4) - k10.pos.z, S.goalX - k10.pos.x),
      angularVelocity: k10.angularVelocity,
      speed: k10.speed,
      stridePhase: k10.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: isBeat1 ? makeStrike(t, 2.05, 'right', 0.78) : makeStrike(t, 8.85, 'right', 1.0),
      bodyFeintRoll: !isBeat1 && t > 7.4 && t < 8.1 ? -0.25 : 0,
      highlightGold: !isBeat1 && t > 8.4,
      badgeKey: 'you',
    },
    {
      id: 'd4',
      number: 4,
      team: 'opponent',
      position: kd.pos,
      velocity: kd.vel,
      acceleration: kd.accel,
      yaw: Math.atan2(k10.pos.z - kd.pos.z, k10.pos.x - kd.pos.x),
      angularVelocity: kd.angularVelocity,
      speed: kd.speed,
      stridePhase: kd.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: k10.pos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'gk_opp',
      number: 1,
      team: 'gk_opponent',
      position: gkPos,
      velocity: { x: 0, y: 0, z: 0 },
      acceleration: { x: 0, y: 0, z: 0 },
      yaw: Math.PI,
      angularVelocity: 0,
      speed: 0,
      stridePhase: 0,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
      gkDiveDir,
      gkDiveProgress,
      gkIsKBlock,
    },
  ];

  const telemetry: TelemetryFrame = {
    visionCones: [],
    blindSpots: [],
    momentumVectors: [],
    tacticalArcs: trailPoints.length > 2
      ? [{ points: trailPoints, color: isBeat1 ? 'red' : 'gold', opacity: 0.9 }]
      : [],
  };

  if (!isBeat1 && t >= 7.2 && t <= 8.8) {
    telemetry.blindSpots.push({
      center: { x: S.goalX - 1.5, z: dims.goalWidth * 0.38 },
      radiusX: 1.6,
      radiusZ: 1.4,
      yaw: 0,
      opacity: 0.72,
      labelKey: 'blindSpot',
    });
  }

  const autoCamera: CameraBeat = {
    mode: 'broadcast',
    focalPlayerId: 'u10',
    customPos: {
      x: isBeat1 ? S.pt(6.2, -7.8).x : S.pt(6.8, -8.8).x,
      y: 3.6,
      z: isBeat1 ? S.pt(6.2, -7.8).z : S.pt(6.8, -8.8).z,
    },
    customLookAt: { x: S.goalX - 2.8, y: 1.15, z: 0.4 },
  };

  const phaseLabelKey = isBeat1
    ? bt < 2.5 ? 's2_poor' : 's2_save'
    : bt < 2.8 ? 's2_setup' : 's2_goal';

  return {
    simTime: t,
    duration: SCENARIO_DURATIONS.s2_shot_duel,
    timeScaleOverride: null,
    players,
    ball: {
      position: ballPos,
      velocity: ballVel,
      spin: !isBeat1 && t >= 8.85 ? { x: 0, y: -34, z: 0 } : { x: 0, y: 0, z: 0 },
      rollQuatAxis: { x: 0, y: 0, z: -1 },
      rollAngleDelta: Math.hypot(ballVel.x, ballVel.z) * 0.016 / BALL_RADIUS,
      auraMode,
      inFlight: (isBeat1 && t >= 2.05) || (!isBeat1 && t >= 8.85),
      trailPoints,
    },
    telemetry,
    autoCamera,
    countdown: null,
    tunnelVisionIntensity: 0,
    netRipple,
    woodwork,
    calloutBadge,
    soundCue,
    phaseLabelKey,
  };
}

/* ============================================================================
 * SCENARIO 3: 6v6 High-Press Escape (15.5s)
 * 0.0..2.4s: FPV 1.75m approach + 0.4s 55° Shoulder Check + Tunnel Vision + Decision Countdown
 * 2.4..4.2s: Bullet-Time Freeze (timeScale=0) + 1.1s Crane Lift to X-Ray Top-Down 85° (preserving goal orientation)
 * 4.2..8.6s: Multiverse Ghost Split (0.65x) — Red Mistake Clone intercepted vs Green/Gold Blind-Spot Clone scores
 * 8.6..15.5s: FPV 125° Half-Turn Reveal -> through-ball to #9 -> clinical top-corner finish
 * ============================================================================ */
function evalScenario3(opts: ScenarioEvalOptions, dims: PitchDimensions): ScenarioFrame {
  const t = clamp(opts.simTime, 0, SCENARIO_DURATIONS.s3_press_escape);
  const S = makeScaler(dims);

  // During Bullet-Time Freeze (2.4..4.2s), physical player positions hold steady at tPhys = 2.4s
  const inBulletFreeze = t >= 2.4 && t < 4.2;
  const inMultiverse = t >= 4.2 && t < 8.6 && opts.multiverseEnabled;
  const inExecution = t >= 8.6;

  // Map timeline t to physical clock for main players
  const tPhys = inBulletFreeze
    ? 2.4
    : t < 2.4
      ? t
      : t < 8.6
        ? 2.4 // Main player holds at decision point while clones diverge in Multiverse Split
        : 2.4 + (t - 8.6);

  // Focal #10 (YOU): checks toward ball under high press, then half-turns 125° into blind spot at t=8.6+
  const u10Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-4.8, 1.4) },
        { t: 1.5, ...S.pt(-3.2, 1.2) },
        { t: 2.4, ...S.pt(-2.5, 1.0) },
        { t: 3.4, ...S.pt(-0.4, -2.2) }, // Half-turn bursting into blind-spot pocket!
        { t: 4.8, ...S.pt(3.8, -3.2) },
        { t: 6.2, ...S.pt(6.2, -2.5) },
        { t: 9.5, ...S.pt(9.0, -1.8) },
      ],
      tp,
    );

  // Teammate CB #4 passing into #10 during build-up
  const u4Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-12.5, 1.8) },
        { t: 2.4, ...S.pt(-11.2, 1.4) },
        { t: 9.5, ...S.pt(-8.0, 0.8) },
      ],
      tp,
    );

  // Striker #9 darting from blind-spot channel toward right goal
  const u9Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(3.5, -5.2) },
        { t: 2.4, ...S.pt(5.4, -5.8) },
        { t: 4.4, ...S.pt(10.8, -4.6) },
        { t: 6.2, ...S.pt(14.8, -2.6) },
        { t: 9.5, ...S.pt(16.6, -1.4) },
      ],
      tp,
    );

  // Right Winger #7 pinning opponent fullback
  const u7Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(2.0, 7.6) },
        { t: 2.4, ...S.pt(4.2, 8.2) },
        { t: 9.5, ...S.pt(11.5, 7.2) },
      ],
      tp,
    );

  // Teammate #6 deep cover
  const u6Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-8.2, -5.6) },
        { t: 2.4, ...S.pt(-6.4, -6.4) },
        { t: 9.5, ...S.pt(-1.5, -5.2) },
      ],
      tp,
    );

  // Pressing Opponent #8 closing rapidly within < 2.2m of #10 (triggers Tunnel Vision!)
  const d8Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(1.6, 2.0) },
        { t: 1.4, ...S.pt(-0.85, 1.5) },  // < 2.3m -> activates Tunnel Vision during Decision Countdown
        { t: 2.4, ...S.pt(-1.35, 1.32) }, // 1.20m intense close press at freeze beat
        { t: 3.4, ...S.pt(-3.1, 1.6) },   // Momentum Lock flies past #10's old spot!
        { t: 9.5, ...S.pt(-1.0, 0.2) },
      ],
      tp,
    );

  // Opponent #10 trapping forward right passing lane
  const d10Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-1.5, 6.2) },
        { t: 2.4, ...S.pt(0.5, 5.2) },
        { t: 9.5, ...S.pt(3.5, 4.4) },
      ],
      tp,
    );

  // Opponent #5 & #4 center backs
  const d5Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(7.8, 1.2) },
        { t: 2.4, ...S.pt(8.2, 1.4) },
        { t: 5.0, ...S.pt(11.4, -0.4) },
        { t: 9.5, ...S.pt(14.0, -1.2) },
      ],
      tp,
    );

  const d4Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(8.4, -4.4) },
        { t: 2.4, ...S.pt(9.0, -3.2) },
        { t: 5.5, ...S.pt(12.2, -2.4) },
        { t: 9.5, ...S.pt(14.5, -2.0) },
      ],
      tp,
    );

  const d7Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-6.2, 5.4) },
        { t: 2.4, ...S.pt(-5.6, 3.8) },
        { t: 9.5, ...S.pt(-2.5, 2.2) },
      ],
      tp,
    );

  const k10 = buildKinematicsFromEval(u10Eval, tPhys, Math.PI);
  const k4 = buildKinematicsFromEval(u4Eval, tPhys, 0);
  const k9 = buildKinematicsFromEval(u9Eval, tPhys, 0);
  const k7 = buildKinematicsFromEval(u7Eval, tPhys, 0);
  const k6 = buildKinematicsFromEval(u6Eval, tPhys, 0);
  const kd8 = buildKinematicsFromEval(d8Eval, tPhys, Math.PI);
  const kd10 = buildKinematicsFromEval(d10Eval, tPhys, Math.PI);
  const kd5 = buildKinematicsFromEval(d5Eval, tPhys, Math.PI);
  const kd4 = buildKinematicsFromEval(d4Eval, tPhys, Math.PI);
  const kd7 = buildKinematicsFromEval(d7Eval, tPhys, Math.PI);

  // Pre-reception 0.4s 55° Shoulder Check (Scanning) from t=1.2 to t=1.8s
  const scanPulse = t >= 1.15 && t <= 1.75
    ? Math.sin(((t - 1.15) / 0.6) * Math.PI) * ((55 * Math.PI) / 180)
    : 0;

  // Half-Turn Reveal (125° pivot) smoothly sweeping open space & goal into view on reception (8.6..9.7s)
  const halfTurnProgress = inExecution ? cubicEaseInOut((t - 8.6) / 1.05) : 0;
  const u10FacingYaw = t < 8.6
    ? Math.PI * 0.88 // initially facing back toward CB #4 receiving ball
    : normalizeAngle(Math.PI * 0.88 - halfTurnProgress * ((128 * Math.PI) / 180));

  // Pressing defender proximity (< 2.5m) drives Tunnel Vision vignette in FPV
  const pressDist = Math.hypot(kd8.pos.x - k10.pos.x, kd8.pos.z - k10.pos.z);
  const tunnelVisionIntensity = t < 2.6 && pressDist < 2.6
    ? clamp((2.6 - pressDist) / 1.4, 0, 0.88)
    : 0;

  // Circular Decision Countdown (1.8s) inside FPV from t=0.6 to t=2.4s
  let countdown: DecisionCountdownState | null = null;
  if (opts.decisionTimerEnabled && t >= 0.6 && t <= 2.45) {
    countdown = {
      active: true,
      remainingSec: Math.max(0, 2.4 - t),
      totalSec: 1.8,
      promptKey: 'whereDoYouPass',
    };
  }

  // Ball & Shot execution
  const gkOrigin: Vec3 = { x: S.goalX - 0.85, y: 0, z: -0.4 };
  let ballPos: Vec3 = { x: k10.pos.x - 0.4, y: BALL_RADIUS, z: k10.pos.z };
  let ballVel: Vec3 = { x: 0, y: 0, z: 0 };
  let auraMode: BallFrameState['auraMode'] = 'cyan';
  let trailPoints: Vec3[] = [];
  let gkPos: Vec3 = { ...gkOrigin };
  let gkDiveDir = 0;
  let gkDiveProgress = 0;
  let gkIsKBlock = false;
  let netRipple: NetRippleEvent | null = null;
  let woodwork: WoodworkEvent | null = null;
  let calloutBadge: ScenarioFrame['calloutBadge'] = null;
  let soundCue: ScenarioFrame['soundCue'] = 'none';

  const passReleaseT = 10.6; // #10 plays killer through-ball to #9
  const shotReleaseT = 12.6; // #9 fires clinical top-corner finish

  if (t < 2.35) {
    const u = clamp(t / 2.2, 0, 1);
    const pStart = u4Eval(0.2);
    const pEnd = u10Eval(2.4);
    ballPos = { x: lerp(pStart.x, pEnd.x - 0.35, u), y: BALL_RADIUS, z: lerp(pStart.z, pEnd.z, u) };
    ballVel = { x: (pEnd.x - pStart.x) / 2.2, y: 0, z: (pEnd.z - pStart.z) / 2.2 };
    if (countdown && Math.abs((t - 0.6) % 0.6) < 0.03) soundCue = 'tick';
  } else if (t < 8.6) {
    ballPos = { x: k10.pos.x - 0.35, y: BALL_RADIUS, z: k10.pos.z };
    auraMode = inBulletFreeze ? 'gold' : 'green';
    if (inBulletFreeze) calloutBadge = 'bulletTime';
    if (inMultiverse) calloutBadge = 'multiverse';
  } else if (t < passReleaseT) {
    ballPos = evaluateTouchPushDribble(u10Eval, tPhys, k10.stridePhase, 0.55);
    ballVel = k10.vel;
    auraMode = 'green';
  } else if (t < shotReleaseT) {
    const u = clamp((t - passReleaseT) / (shotReleaseT - passReleaseT), 0, 1);
    const p0 = u10Eval(2.4 + (passReleaseT - 8.6));
    const p1 = u9Eval(2.4 + (shotReleaseT - 8.6));
    ballPos = { x: lerp(p0.x, p1.x, u), y: BALL_RADIUS, z: lerp(p0.z, p1.z, u) };
    ballVel = { x: (p1.x - p0.x) / (shotReleaseT - passReleaseT), y: 0, z: (p1.z - p0.z) / (shotReleaseT - passReleaseT) };
    auraMode = 'gold';
    if (Math.abs(t - passReleaseT) < 0.04) soundCue = 'strike';
  } else {
    const pOrigin2D = u9Eval(2.4 + (shotReleaseT - 8.6));
    const shotOrigin: Vec3 = { x: pOrigin2D.x + 0.35, y: BALL_RADIUS, z: pOrigin2D.z };
    const dist = S.goalX - shotOrigin.x;
    const targetZ = dims.goalWidth * 0.38;
    const flight = dist / 24.0;
    const shotVel: Vec3 = {
      x: dist / flight,
      y: (dims.goalHeight * 0.72 + 0.5 * 9.81 * flight * flight) / flight,
      z: (targetZ - shotOrigin.z) / flight - 2.4,
    };
    const spin: Vec3 = { x: 0, y: -30, z: 0 };
    const shot = simulateShotSegment(shotOrigin, shotVel, spin, gkOrigin, shotReleaseT, t, dims, 5.2);
    ballPos = shot.ballPos;
    ballVel = shot.ballVel;
    trailPoints = shot.trail;
    gkPos = shot.gkPos;
    gkDiveDir = shot.gkDiveDir;
    gkDiveProgress = shot.gkDiveProgress;
    gkIsKBlock = shot.gkIsKBlock;
    netRipple = shot.netRipple;
    woodwork = shot.woodwork;
    auraMode = 'gold';
    if (Math.abs(t - shotReleaseT) < 0.04) soundCue = 'strike';
    if (netRipple && netRipple.timeSinceImpact < 0.06) soundCue = 'net';
    if (netRipple) calloutBadge = 'goal';
  }

  const players: PlayerFrameState[] = [
    {
      id: 'u10',
      number: 10,
      team: 'user',
      isFocalYou: true,
      position: k10.pos,
      velocity: k10.vel,
      acceleration: k10.accel,
      yaw: inExecution && t > 9.7 ? k10.yaw : u10FacingYaw,
      angularVelocity: k10.angularVelocity,
      speed: inBulletFreeze || inMultiverse ? 0 : k10.speed,
      stridePhase: k10.stridePhase,
      scanYawOffset: scanPulse,
      lookAtTarget: inExecution ? u9Eval(tPhys) ? { x: k9.pos.x, y: 1.2, z: k9.pos.z } : ballPos : ballPos,
      strike: makeStrike(t, passReleaseT, 'right', 0.85),
      bodyFeintRoll: 0,
      highlightGold: t >= passReleaseT - 0.3 && t <= passReleaseT + 0.4,
      badgeKey: 'you',
      opacityScale: inMultiverse ? 0.5 : 1.0,
    },
    {
      id: 'u4',
      number: 4,
      team: 'user',
      position: k4.pos,
      velocity: k4.vel,
      acceleration: k4.accel,
      yaw: 0,
      angularVelocity: 0,
      speed: k4.speed,
      stridePhase: k4.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: makeStrike(t, 0.25, 'right', 0.65),
      bodyFeintRoll: 0,
    },
    {
      id: 'u9',
      number: 9,
      team: 'user',
      position: k9.pos,
      velocity: k9.vel,
      acceleration: k9.accel,
      yaw: k9.yaw,
      angularVelocity: k9.angularVelocity,
      speed: inBulletFreeze || inMultiverse ? 0 : k9.speed,
      stridePhase: k9.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: makeStrike(t, shotReleaseT, 'right', 1.0),
      bodyFeintRoll: 0,
      highlightGold: t >= shotReleaseT - 0.3,
      isOpenTarget: t >= 2.4 && t < shotReleaseT,
    },
    {
      id: 'u7',
      number: 7,
      team: 'user',
      position: k7.pos,
      velocity: k7.vel,
      acceleration: k7.accel,
      yaw: k7.yaw,
      angularVelocity: k7.angularVelocity,
      speed: inBulletFreeze || inMultiverse ? 0 : k7.speed,
      stridePhase: k7.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'u6',
      number: 6,
      team: 'user',
      position: k6.pos,
      velocity: k6.vel,
      acceleration: k6.accel,
      yaw: k6.yaw,
      angularVelocity: k6.angularVelocity,
      speed: inBulletFreeze || inMultiverse ? 0 : k6.speed,
      stridePhase: k6.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'gk_user',
      number: 1,
      team: 'gk_user',
      position: { x: -S.goalX + 1.2, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      acceleration: { x: 0, y: 0, z: 0 },
      yaw: 0,
      angularVelocity: 0,
      speed: 0,
      stridePhase: 0,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'd8',
      number: 8,
      team: 'opponent',
      position: kd8.pos,
      velocity: kd8.vel,
      acceleration: kd8.accel,
      yaw: Math.atan2(k10.pos.z - kd8.pos.z, k10.pos.x - kd8.pos.x),
      angularVelocity: kd8.angularVelocity,
      speed: inBulletFreeze || inMultiverse ? 0 : kd8.speed,
      stridePhase: kd8.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: k10.pos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
      badgeKey: t < 4.2 ? 'press' : null,
    },
    {
      id: 'd10',
      number: 10,
      team: 'opponent',
      position: kd10.pos,
      velocity: kd10.vel,
      acceleration: kd10.accel,
      yaw: Math.atan2(k10.pos.z - kd10.pos.z, k10.pos.x - kd10.pos.x),
      angularVelocity: kd10.angularVelocity,
      speed: inBulletFreeze || inMultiverse ? 0 : kd10.speed,
      stridePhase: kd10.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: k10.pos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'd5',
      number: 5,
      team: 'opponent',
      position: kd5.pos,
      velocity: kd5.vel,
      acceleration: kd5.accel,
      yaw: Math.PI,
      angularVelocity: 0,
      speed: inBulletFreeze || inMultiverse ? 0 : kd5.speed,
      stridePhase: kd5.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'd4',
      number: 4,
      team: 'opponent',
      position: kd4.pos,
      velocity: kd4.vel,
      acceleration: kd4.accel,
      yaw: Math.PI,
      angularVelocity: 0,
      speed: inBulletFreeze || inMultiverse ? 0 : kd4.speed,
      stridePhase: kd4.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'd7',
      number: 7,
      team: 'opponent',
      position: kd7.pos,
      velocity: kd7.vel,
      acceleration: kd7.accel,
      yaw: Math.atan2(k10.pos.z - kd7.pos.z, k10.pos.x - kd7.pos.x),
      angularVelocity: 0,
      speed: inBulletFreeze || inMultiverse ? 0 : kd7.speed,
      stridePhase: kd7.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: k10.pos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'gk_opp',
      number: 1,
      team: 'gk_opponent',
      position: gkPos,
      velocity: { x: 0, y: 0, z: 0 },
      acceleration: { x: 0, y: 0, z: 0 },
      yaw: Math.PI,
      angularVelocity: 0,
      speed: 0,
      stridePhase: 0,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
      gkDiveDir,
      gkDiveProgress,
      gkIsKBlock,
    },
  ];

  // Multiverse Ghost Split clones (4.2..8.6s at 0.65x speed)
  if (inMultiverse) {
    const mvU = clamp((t - 4.2) / 4.4, 0, 1);
    const wrongEval = (u: number): Vec2 =>
      evaluateCubicBezier(S.pt(-2.5, 1.0), S.pt(-1.0, 2.6), S.pt(0.2, 4.4), S.pt(0.6, 5.0), u);
    const optEval = (u: number): Vec2 =>
      evaluateCubicBezier(S.pt(-2.5, 1.0), S.pt(-0.4, -2.5), S.pt(4.5, -4.4), S.pt(11.5, -2.2), u);

    const kw = buildKinematicsFromEval((x) => wrongEval(x / 4.4), mvU * 4.4, 0.7);
    const ko = buildKinematicsFromEval((x) => optEval(x / 4.4), mvU * 4.4, -0.4);

    players.push(
      {
        id: 'clone_wrong',
        number: 10,
        team: 'opponent',
        cloneKind: 'wrong_red',
        position: kw.pos,
        velocity: kw.vel,
        acceleration: kw.accel,
        yaw: kw.yaw,
        angularVelocity: kw.angularVelocity,
        speed: kw.speed,
        stridePhase: kw.stridePhase,
        scanYawOffset: 0,
        lookAtTarget: kd10.pos,
        strike: NO_STRIKE,
        bodyFeintRoll: 0,
        badgeKey: 'wrong',
        opacityScale: 0.78,
      },
      {
        id: 'clone_optimal',
        number: 10,
        team: 'user',
        cloneKind: 'optimal_green',
        position: ko.pos,
        velocity: ko.vel,
        acceleration: ko.accel,
        yaw: ko.yaw,
        angularVelocity: ko.angularVelocity,
        speed: ko.speed,
        stridePhase: ko.stridePhase,
        scanYawOffset: 0,
        lookAtTarget: { x: S.goalX, y: 1.2, z: 0 },
        strike: NO_STRIKE,
        bodyFeintRoll: 0,
        highlightGold: mvU > 0.7,
        badgeKey: 'optimal',
        opacityScale: 0.92,
      },
    );
  }

  // Staged neuro-tactical telemetry (strictly max 1-2 active layers per beat, never cluttered)
  const telemetry: TelemetryFrame = {
    visionCones: [],
    blindSpots: [],
    momentumVectors: [],
    tacticalArcs: [],
    passingTriangles: [],
  };

  if (inBulletFreeze) {
    // Beat A (2.4..3.3s): Pressing Defender Vision Cones + Momentum Vector + Active Passing Triangle
    telemetry.visionCones.push(
      { origin: { x: kd8.pos.x, z: kd8.pos.z }, yaw: Math.atan2(k10.pos.z - kd8.pos.z, k10.pos.x - kd8.pos.x), fovRad: 1.05, range: 6.8 * S.sx, color: 'red', opacity: 0.25 },
      { origin: { x: kd10.pos.x, z: kd10.pos.z }, yaw: Math.atan2(k10.pos.z - kd10.pos.z, k10.pos.x - kd10.pos.x), fovRad: 0.95, range: 6.5 * S.sx, color: 'red', opacity: 0.25 },
    );
    telemetry.momentumVectors.push({
      origin: { x: kd8.pos.x, z: kd8.pos.z },
      velocity: { x: -4.2 * S.sx, z: 0.45 * S.sz },
      color: 'red',
      opacity: 0.9,
    });
    telemetry.passingTriangles!.push([
      { x: k10.pos.x, z: k10.pos.z },
      { x: k6.pos.x, z: k6.pos.z },
      { x: k9.pos.x, z: k9.pos.z },
    ]);
    // Beat B (3.2..4.2s): Blind-Spot Pocket reveal behind #8's shoulder
    if (t >= 3.15) {
      telemetry.blindSpots.push({
        center: S.pt(2.4, -3.4),
        radiusX: 3.4 * S.sx,
        radiusZ: 2.2 * S.sz,
        yaw: -0.22,
        opacity: smoothstep(3.15, 3.6, t) * 0.78,
        labelKey: 'blindSpot',
      });
    }
  } else if (inMultiverse) {
    // Show clean counterfactual arcs for Red Wrong vs Green/Gold Optimal + Passing Triangle
    telemetry.passingTriangles!.push([
      { x: k10.pos.x, z: k10.pos.z },
      { x: k6.pos.x, z: k6.pos.z },
      { x: k9.pos.x, z: k9.pos.z },
    ]);
    const wrongArc: Vec3[] = [];
    const optArc: Vec3[] = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      const pw = evaluateCubicBezier(S.pt(-2.5, 1.0), S.pt(-1.0, 2.6), S.pt(0.2, 4.4), S.pt(0.6, 5.0), u);
      const po = evaluateCubicBezier(S.pt(-2.5, 1.0), S.pt(-0.4, -2.5), S.pt(4.5, -4.4), S.pt(11.5, -2.2), u);
      wrongArc.push({ x: pw.x, y: 0.08, z: pw.z });
      optArc.push({ x: po.x, y: 0.08, z: po.z });
    }
    telemetry.tacticalArcs.push(
      { points: wrongArc, color: 'red', opacity: 0.85 },
      { points: optArc, color: 'green', opacity: 0.9 },
    );
  } else if (t >= shotReleaseT && trailPoints.length > 2) {
    telemetry.tacticalArcs.push({ points: trailPoints, color: 'gold', opacity: 0.92 });
  }

  // Camera Director beats for Scenario 3:
  // 0..2.4s: FPV with 55° shoulder scan
  // 2.4..4.2s: Bullet-Time Freeze with 1.1s smooth crane lift from FPV -> Top-Down 85° (preserving goal orientation!)
  // 4.2..8.6s: X-Ray Top-Down 85° watching Multiverse Split
  // 8.6..11.2s: FPV Half-Turn Reveal (128° sweep)
  // 11.2..15.5s: Broadcast Side 35° for clinical finish
  let autoCamera: CameraBeat;
  if (t < 2.4) {
    autoCamera = {
      mode: 'fpv',
      focalPlayerId: 'u10',
      fpvShoulderScanOffset: scanPulse,
    };
  } else if (t < 4.2) {
    autoCamera = {
      mode: 'xray',
      focalPlayerId: 'u10',
      isBulletTime: true,
      craneProgress: cubicEaseInOut((t - 2.4) / 1.1),
    };
  } else if (t < 8.6) {
    autoCamera = {
      mode: 'xray',
      focalPlayerId: 'u10',
      craneProgress: 1,
    };
  } else if (t < 11.4) {
    autoCamera = {
      mode: 'fpv',
      focalPlayerId: 'u10',
      fpvHalfTurnOffset: halfTurnProgress,
    };
  } else {
    autoCamera = {
      mode: 'broadcast',
      focalPlayerId: 'u9',
      customPos: { x: S.pt(6.5, -10.5).x, y: 5.2, z: S.pt(6.5, -10.5).z },
      customLookAt: { x: S.goalX - 3.0, y: 1.1, z: -0.6 },
    };
  }

  const phaseLabelKey = t < 2.4
    ? 's3_scan'
    : t < 4.2
      ? 's3_freeze'
      : t < 8.6
        ? 's3_split'
        : 's3_halfturn';

  return {
    simTime: t,
    duration: SCENARIO_DURATIONS.s3_press_escape,
    timeScaleOverride: inBulletFreeze ? 0.0 : inMultiverse ? 0.65 : null,
    players,
    ball: {
      position: ballPos,
      velocity: ballVel,
      spin: t >= shotReleaseT ? { x: 0, y: -30, z: 0 } : { x: 0, y: 0, z: 0 },
      rollQuatAxis: { x: 0, y: 0, z: -1 },
      rollAngleDelta: Math.hypot(ballVel.x, ballVel.z) * 0.016 / BALL_RADIUS,
      auraMode,
      inFlight: t >= shotReleaseT,
      trailPoints,
    },
    telemetry,
    autoCamera,
    countdown,
    tunnelVisionIntensity,
    netRipple,
    woodwork,
    calloutBadge,
    soundCue,
    phaseLabelKey,
  };
}

/* ============================================================================
 * SCENARIO 4: 7v7 (3-2-1) Weak-Side Blind-Spot & Cutback (14.5s)
 * Brief 1.5s FPV pressure cue -> Broadcast Side 35° & X-Ray Top-Down 85° (per §6.7 Exception)
 * Strong-side overload drags opponent block -> golden diagonal switch to weak-side #11 ->
 * hard cutback brake (12cm pelvis drop + banked turn) -> first-time finish by #10!
 * ============================================================================ */
function evalScenario4(opts: ScenarioEvalOptions, dims: PitchDimensions): ScenarioFrame {
  const t = clamp(opts.simTime, 0, SCENARIO_DURATIONS.s4_weak_side_7v7);
  const S = makeScaler(dims);

  // 7v7 (3-2-1) User Team: GK #1, Back 3 (#4 CB, #2 RB, #3 LB), Mid 2 (#8 RCM, #10 LCM/YOU), FWD #11 Weak-side winger / #9
  const u8Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-3.0, 5.2) },
        { t: 2.8, ...S.pt(1.2, 7.6) },
        { t: 5.0, ...S.pt(2.6, 8.2) }, // launches diagonal switch at t=4.9
        { t: 14.5, ...S.pt(5.5, 5.8) },
      ],
      time,
    );

  const u10Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-4.5, 1.5) },
        { t: 3.0, ...S.pt(0.8, 3.4) }, // helps overload strong side
        { t: 6.5, ...S.pt(5.2, 0.5) },
        { t: 9.8, ...S.pt(11.6, -0.8) },
        { t: 11.2, ...S.pt(13.8, -0.4) }, // arrives late for cutback strike at t=11.1
        { t: 14.5, ...S.pt(15.0, -0.2) },
      ],
      time,
    );

  const u11Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(1.5, -7.8) },
        { t: 4.5, ...S.pt(4.8, -8.8) }, // stays hidden in weak-side blind spot
        { t: 6.7, ...S.pt(10.8, -8.4) }, // receives diagonal switch in stride
        { t: 8.8, ...S.pt(16.8, -7.8) }, // full sprint to byline
        { t: 9.5, ...S.pt(17.5, -6.9) }, // HARD CUTBACK BRAKE (12cm pelvis drop + banked turn!)
        { t: 10.2, ...S.pt(16.4, -5.8) }, // plays cutback pass at t=9.8
        { t: 14.5, ...S.pt(15.6, -5.0) },
      ],
      time,
    );

  const u2Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-6.8, 8.2) },
        { t: 4.5, ...S.pt(-0.5, 9.2) },
        { t: 14.5, ...S.pt(2.4, 7.8) },
      ],
      time,
    );

  const u4Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-11.0, 0.4) },
        { t: 6.0, ...S.pt(-7.5, 1.4) },
        { t: 14.5, ...S.pt(-4.0, 0.2) },
      ],
      time,
    );

  const u3Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-7.5, -7.2) },
        { t: 6.5, ...S.pt(-3.0, -7.8) },
        { t: 14.5, ...S.pt(2.0, -7.4) },
      ],
      time,
    );

  // Opponent 7v7 defensive block shifting aggressively to strong side (+Z), leaving huge weak-side blind spot (-Z)
  const d4Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(7.2, 2.2) },
        { t: 4.9, ...S.pt(7.8, 5.4) }, // dragged across to strong side
        { t: 9.2, ...S.pt(13.0, 1.0) },
        { t: 14.5, ...S.pt(15.2, 0.2) },
      ],
      time,
    );

  const d5Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(8.2, -2.6) },
        { t: 4.9, ...S.pt(8.5, 1.2) }, // pulled out of weak-side lane!
        { t: 9.5, ...S.pt(14.5, -4.2) }, // frantic chase after switch
        { t: 14.5, ...S.pt(16.0, -3.5) },
      ],
      time,
    );

  const d2Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(3.5, 6.8) },
        { t: 4.9, ...S.pt(4.6, 8.8) },
        { t: 14.5, ...S.pt(8.8, 6.0) },
      ],
      time,
    );

  const d6Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(2.4, 1.4) },
        { t: 4.9, ...S.pt(4.0, 5.2) },
        { t: 14.5, ...S.pt(10.0, 1.5) },
      ],
      time,
    );

  const d8Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(1.0, -3.4) },
        { t: 4.9, ...S.pt(2.8, 1.6) }, // sucked ball-side
        { t: 14.5, ...S.pt(8.5, -2.0) },
      ],
      time,
    );

  const d9Eval = (time: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-3.5, 2.2) },
        { t: 4.9, ...S.pt(-1.0, 5.0) },
        { t: 14.5, ...S.pt(2.0, 3.2) },
      ],
      time,
    );

  const k8 = buildKinematicsFromEval(u8Eval, t, 0);
  const k10 = buildKinematicsFromEval(u10Eval, t, 0);
  const k11 = buildKinematicsFromEval(u11Eval, t, 0);
  const k2 = buildKinematicsFromEval(u2Eval, t, 0);
  const k4 = buildKinematicsFromEval(u4Eval, t, 0);
  const k3 = buildKinematicsFromEval(u3Eval, t, 0);

  const kd4 = buildKinematicsFromEval(d4Eval, t, Math.PI);
  const kd5 = buildKinematicsFromEval(d5Eval, t, Math.PI);
  const kd2 = buildKinematicsFromEval(d2Eval, t, Math.PI);
  const kd6 = buildKinematicsFromEval(d6Eval, t, Math.PI);
  const kd8 = buildKinematicsFromEval(d8Eval, t, Math.PI);
  const kd9 = buildKinematicsFromEval(d9Eval, t, Math.PI);

  const gkOrigin: Vec3 = { x: S.goalX - 0.85, y: 0, z: -0.9 };
  const switchStartT = 4.9;
  const switchEndT = 6.7;
  const cutbackStartT = 9.8;
  const cutbackEndT = 11.1;
  const shotStartT = 11.15;

  let ballPos: Vec3;
  let ballVel: Vec3 = { x: 0, y: 0, z: 0 };
  let auraMode: BallFrameState['auraMode'] = 'cyan';
  let trailPoints: Vec3[] = [];
  let gkPos: Vec3 = { ...gkOrigin };
  let gkDiveDir = 0;
  let gkDiveProgress = 0;
  let gkIsKBlock = false;
  let netRipple: NetRippleEvent | null = null;
  let woodwork: WoodworkEvent | null = null;
  let calloutBadge: ScenarioFrame['calloutBadge'] = null;
  let soundCue: ScenarioFrame['soundCue'] = 'none';

  const switchArcPts: Vec3[] = [];
  const pSw0 = u8Eval(switchStartT);
  const pSw1 = u11Eval(switchEndT);
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    switchArcPts.push({
      x: lerp(pSw0.x, pSw1.x, u),
      y: BALL_RADIUS + Math.sin(u * Math.PI) * 3.8,
      z: lerp(pSw0.z, pSw1.z, u),
    });
  }

  if (t < switchStartT) {
    ballPos = evaluateTouchPushDribble(u8Eval, t, k8.stridePhase, 0.45);
    ballVel = k8.vel;
  } else if (t < switchEndT) {
    const u = clamp((t - switchStartT) / (switchEndT - switchStartT), 0, 1);
    ballPos = {
      x: lerp(pSw0.x, pSw1.x, u),
      y: BALL_RADIUS + Math.sin(u * Math.PI) * 3.8,
      z: lerp(pSw0.z, pSw1.z, u),
    };
    ballVel = { x: (pSw1.x - pSw0.x) / 1.8, y: 0, z: (pSw1.z - pSw0.z) / 1.8 };
    auraMode = 'gold';
    if (Math.abs(t - switchStartT) < 0.04) soundCue = 'strike';
  } else if (t < cutbackStartT) {
    ballPos = evaluateTouchPushDribble(u11Eval, t, k11.stridePhase, 0.8);
    ballVel = k11.vel;
    auraMode = 'green';
  } else if (t < cutbackEndT) {
    const u = clamp((t - cutbackStartT) / (cutbackEndT - cutbackStartT), 0, 1);
    const pC0 = u11Eval(cutbackStartT);
    const pC1 = u10Eval(cutbackEndT);
    ballPos = { x: lerp(pC0.x, pC1.x, u), y: BALL_RADIUS, z: lerp(pC0.z, pC1.z, u) };
    ballVel = { x: (pC1.x - pC0.x) / 1.3, y: 0, z: (pC1.z - pC0.z) / 1.3 };
    auraMode = 'gold';
    if (Math.abs(t - cutbackStartT) < 0.04) soundCue = 'strike';
  } else {
    const pOrigin2D = u10Eval(shotStartT);
    const shotOrigin: Vec3 = { x: pOrigin2D.x + 0.3, y: BALL_RADIUS, z: pOrigin2D.z };
    const dist = S.goalX - shotOrigin.x;
    const targetZ = dims.goalWidth * 0.36;
    const flight = dist / 24.5;
    const shotVel: Vec3 = {
      x: dist / flight,
      y: (0.85 + 0.5 * 9.81 * flight * flight) / flight,
      z: (targetZ - shotOrigin.z) / flight,
    };
    const shot = simulateShotSegment(shotOrigin, shotVel, { x: 0, y: -22, z: 0 }, gkOrigin, shotStartT, t, dims, 5.1);
    ballPos = shot.ballPos;
    ballVel = shot.ballVel;
    trailPoints = shot.trail;
    gkPos = shot.gkPos;
    gkDiveDir = shot.gkDiveDir;
    gkDiveProgress = shot.gkDiveProgress;
    gkIsKBlock = shot.gkIsKBlock;
    netRipple = shot.netRipple;
    woodwork = shot.woodwork;
    auraMode = 'gold';
    if (Math.abs(t - shotStartT) < 0.04) soundCue = 'strike';
    if (netRipple && netRipple.timeSinceImpact < 0.06) soundCue = 'net';
    if (netRipple) calloutBadge = 'goal';
  }

  const players: PlayerFrameState[] = [
    {
      id: 'u10',
      number: 10,
      team: 'user',
      isFocalYou: true,
      position: k10.pos,
      velocity: k10.vel,
      acceleration: k10.accel,
      yaw: t > 10.6 ? Math.atan2(dims.goalWidth * 0.35 - k10.pos.z, S.goalX - k10.pos.x) : k10.yaw,
      angularVelocity: k10.angularVelocity,
      speed: k10.speed,
      stridePhase: k10.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: makeStrike(t, shotStartT, 'right', 1.0),
      bodyFeintRoll: 0,
      highlightGold: t >= shotStartT - 0.3,
      badgeKey: 'you',
    },
    { id: 'u8', number: 8, team: 'user', position: k8.pos, velocity: k8.vel, acceleration: k8.accel, yaw: k8.yaw, angularVelocity: k8.angularVelocity, speed: k8.speed, stridePhase: k8.stridePhase, scanYawOffset: 0, lookAtTarget: ballPos, strike: makeStrike(t, switchStartT, 'right', 0.92), bodyFeintRoll: 0 },
    { id: 'u11', number: 11, team: 'user', position: k11.pos, velocity: k11.vel, acceleration: k11.accel, yaw: k11.yaw, angularVelocity: k11.angularVelocity, speed: k11.speed, stridePhase: k11.stridePhase, scanYawOffset: 0, lookAtTarget: ballPos, strike: makeStrike(t, cutbackStartT, 'left', 0.8), bodyFeintRoll: 0, highlightGold: t >= switchEndT && t <= cutbackStartT + 0.3, isOpenTarget: t >= 1.8 && t < switchEndT },
    { id: 'u2', number: 2, team: 'user', position: k2.pos, velocity: k2.vel, acceleration: k2.accel, yaw: k2.yaw, angularVelocity: k2.angularVelocity, speed: k2.speed, stridePhase: k2.stridePhase, scanYawOffset: 0, lookAtTarget: ballPos, strike: NO_STRIKE, bodyFeintRoll: 0 },
    { id: 'u4', number: 4, team: 'user', position: k4.pos, velocity: k4.vel, acceleration: k4.accel, yaw: k4.yaw, angularVelocity: k4.angularVelocity, speed: k4.speed, stridePhase: k4.stridePhase, scanYawOffset: 0, lookAtTarget: ballPos, strike: NO_STRIKE, bodyFeintRoll: 0 },
    { id: 'u3', number: 3, team: 'user', position: k3.pos, velocity: k3.vel, acceleration: k3.accel, yaw: k3.yaw, angularVelocity: k3.angularVelocity, speed: k3.speed, stridePhase: k3.stridePhase, scanYawOffset: 0, lookAtTarget: ballPos, strike: NO_STRIKE, bodyFeintRoll: 0 },
    { id: 'gk_user', number: 1, team: 'gk_user', position: { x: -S.goalX + 1.2, y: 0, z: 0 }, velocity: { x: 0, y: 0, z: 0 }, acceleration: { x: 0, y: 0, z: 0 }, yaw: 0, angularVelocity: 0, speed: 0, stridePhase: 0, scanYawOffset: 0, lookAtTarget: ballPos, strike: NO_STRIKE, bodyFeintRoll: 0 },
    { id: 'd4', number: 4, team: 'opponent', position: kd4.pos, velocity: kd4.vel, acceleration: kd4.accel, yaw: Math.atan2(ballPos.z - kd4.pos.z, ballPos.x - kd4.pos.x), angularVelocity: kd4.angularVelocity, speed: kd4.speed, stridePhase: kd4.stridePhase, scanYawOffset: 0, lookAtTarget: ballPos, strike: NO_STRIKE, bodyFeintRoll: 0 },
    { id: 'd5', number: 5, team: 'opponent', position: kd5.pos, velocity: kd5.vel, acceleration: kd5.accel, yaw: Math.atan2(ballPos.z - kd5.pos.z, ballPos.x - kd5.pos.x), angularVelocity: kd5.angularVelocity, speed: kd5.speed, stridePhase: kd5.stridePhase, scanYawOffset: 0, lookAtTarget: ballPos, strike: NO_STRIKE, bodyFeintRoll: 0 },
    { id: 'd2', number: 2, team: 'opponent', position: kd2.pos, velocity: kd2.vel, acceleration: kd2.accel, yaw: Math.atan2(ballPos.z - kd2.pos.z, ballPos.x - kd2.pos.x), angularVelocity: kd2.angularVelocity, speed: kd2.speed, stridePhase: kd2.stridePhase, scanYawOffset: 0, lookAtTarget: ballPos, strike: NO_STRIKE, bodyFeintRoll: 0 },
    { id: 'd6', number: 6, team: 'opponent', position: kd6.pos, velocity: kd6.vel, acceleration: kd6.accel, yaw: Math.atan2(ballPos.z - kd6.pos.z, ballPos.x - kd6.pos.x), angularVelocity: kd6.angularVelocity, speed: kd6.speed, stridePhase: kd6.stridePhase, scanYawOffset: 0, lookAtTarget: ballPos, strike: NO_STRIKE, bodyFeintRoll: 0 },
    { id: 'd8', number: 8, team: 'opponent', position: kd8.pos, velocity: kd8.vel, acceleration: kd8.accel, yaw: Math.atan2(ballPos.z - kd8.pos.z, ballPos.x - kd8.pos.x), angularVelocity: kd8.angularVelocity, speed: kd8.speed, stridePhase: kd8.stridePhase, scanYawOffset: 0, lookAtTarget: ballPos, strike: NO_STRIKE, bodyFeintRoll: 0 },
    { id: 'd9', number: 9, team: 'opponent', position: kd9.pos, velocity: kd9.vel, acceleration: kd9.accel, yaw: Math.atan2(ballPos.z - kd9.pos.z, ballPos.x - kd9.pos.x), angularVelocity: kd9.angularVelocity, speed: kd9.speed, stridePhase: kd9.stridePhase, scanYawOffset: 0, lookAtTarget: ballPos, strike: NO_STRIKE, bodyFeintRoll: 0 },
    { id: 'gk_opp', number: 1, team: 'gk_opponent', position: gkPos, velocity: { x: 0, y: 0, z: 0 }, acceleration: { x: 0, y: 0, z: 0 }, yaw: Math.PI, angularVelocity: 0, speed: 0, stridePhase: 0, scanYawOffset: 0, lookAtTarget: ballPos, strike: NO_STRIKE, bodyFeintRoll: 0, gkDiveDir, gkDiveProgress, gkIsKBlock },
  ];

  // Staged telemetry (max 1-2 active layers per beat)
  const telemetry: TelemetryFrame = {
    visionCones: [],
    blindSpots: [],
    momentumVectors: [],
    tacticalArcs: [],
    passingTriangles: [],
  };

  if (t >= 1.8 && t < 4.9) {
    // Beat 1: Defensive shift momentum vectors + weak-side blind spot opening + active 7v7 passing triangle
    telemetry.passingTriangles!.push([
      { x: k8.pos.x, z: k8.pos.z },
      { x: k10.pos.x, z: k10.pos.z },
      { x: k11.pos.x, z: k11.pos.z },
    ]);
    telemetry.momentumVectors.push(
      { origin: { x: kd5.pos.x, z: kd5.pos.z }, velocity: { x: kd5.vel.x, z: kd5.vel.z + 2.4 }, color: 'red', opacity: 0.85 },
      { origin: { x: kd8.pos.x, z: kd8.pos.z }, velocity: { x: kd8.vel.x, z: kd8.vel.z + 2.8 }, color: 'red', opacity: 0.85 },
    );
    telemetry.blindSpots.push({
      center: S.pt(11.2, -7.8),
      radiusX: 4.8 * S.sx,
      radiusZ: 2.8 * S.sz,
      yaw: 0,
      opacity: 0.72,
      labelKey: 'blindSpot',
    });
  } else if (t >= 4.9 && t < 7.5) {
    // Beat 2: Golden diagonal switch arc + passing triangle
    telemetry.passingTriangles!.push([
      { x: k8.pos.x, z: k8.pos.z },
      { x: k10.pos.x, z: k10.pos.z },
      { x: k11.pos.x, z: k11.pos.z },
    ]);
    telemetry.tacticalArcs.push({ points: switchArcPts, color: 'gold', opacity: 0.9 });
  } else if (t >= shotStartT && trailPoints.length > 2) {
    telemetry.tacticalArcs.push({ points: trailPoints, color: 'gold', opacity: 0.92 });
  }

  // Per §6.7 Exception: brief 1.5s FPV pressure cue -> permanent Broadcast Side 35° & X-Ray Top-Down 85°
  let autoCamera: CameraBeat;
  if (t < 1.5) {
    autoCamera = { mode: 'fpv', focalPlayerId: 'u8' };
  } else if (t < 6.8) {
    autoCamera = { mode: 'xray', focalPlayerId: 'u10', craneProgress: 1 };
  } else {
    autoCamera = {
      mode: 'broadcast',
      focalPlayerId: 'u11',
      customPos: { x: S.pt(6.0, -14.0).x, y: 7.4, z: S.pt(6.0, -14.0).z },
      customLookAt: { x: S.pt(14.0, -2.5).x, y: 1.0, z: S.pt(14.0, -2.5).z },
    };
  }

  const phaseLabelKey = t < 1.5
    ? 's4_cue'
    : t < 4.9
      ? 's4_shift'
      : t < 8.6
        ? 's4_switch'
        : 's4_cutback';

  return {
    simTime: t,
    duration: SCENARIO_DURATIONS.s4_weak_side_7v7,
    timeScaleOverride: null,
    players,
    ball: {
      position: ballPos,
      velocity: ballVel,
      spin: t >= shotStartT ? { x: 0, y: -22, z: 0 } : { x: 0, y: 0, z: 0 },
      rollQuatAxis: { x: 0, y: 0, z: -1 },
      rollAngleDelta: Math.hypot(ballVel.x, ballVel.z) * 0.016 / BALL_RADIUS,
      auraMode,
      inFlight: (t >= switchStartT && t < switchEndT) || t >= shotStartT,
      trailPoints,
    },
    telemetry,
    autoCamera,
    countdown: null,
    tunnelVisionIntensity: 0,
    netRipple,
    woodwork,
    calloutBadge,
    soundCue,
    phaseLabelKey,
  };
}

/* ============================================================================
 * CUSTOM IMPORTED FORMATION SCENARIO (One-way from MAYDAN HQ JSON)
 * ============================================================================ */
function evalCustomFormation(opts: ScenarioEvalOptions, dims: PitchDimensions): ScenarioFrame {
  const t = clamp(opts.simTime, 0, SCENARIO_DURATIONS.custom_import);
  const formation = opts.customFormation;
  const players: PlayerFrameState[] = [];
  const ballPos: Vec3 = { x: 0, y: BALL_RADIUS, z: 0 };

  if (formation && formation.players.length > 0) {
    let assignedYou = false;
    for (const p of formation.players) {
      const worldX = (p.xNorm - 0.5) * dims.length;
      const worldZ = (p.zNorm - 0.5) * dims.width;
      // Gentle live breathing / subtle tactical shuffle along pitch so biomechanics stay alive
      const swayX = Math.sin(t * 0.8 + p.number) * 0.35;
      const swayZ = Math.cos(t * 0.7 + p.number * 0.5) * 0.25;
      const isYou = !assignedYou && p.team === 'user' && (p.number === 10 || p.number >= 7);
      if (isYou) assignedYou = true;
      players.push({
        id: p.id,
        number: p.number,
        team: p.team,
        isFocalYou: isYou,
        position: { x: worldX + swayX, y: 0, z: worldZ + swayZ },
        velocity: { x: Math.cos(t * 0.8 + p.number) * 0.28, y: 0, z: -Math.sin(t * 0.7 + p.number * 0.5) * 0.17 },
        acceleration: { x: 0, y: 0, z: 0 },
        yaw: p.team === 'opponent' || p.team === 'gk_opponent' ? Math.PI : 0,
        angularVelocity: 0,
        speed: 0.32,
        stridePhase: t * 0.5 + p.number,
        scanYawOffset: Math.sin(t * 1.1 + p.number) * 0.25,
        lookAtTarget: ballPos,
        strike: NO_STRIKE,
        bodyFeintRoll: 0,
        badgeKey: isYou ? 'you' : null,
      });
    }
  }

  const focalId = players.find((p) => p.isFocalYou)?.id ?? players[0]?.id ?? 'u10';

  return {
    simTime: t,
    duration: SCENARIO_DURATIONS.custom_import,
    timeScaleOverride: null,
    players,
    ball: {
      position: ballPos,
      velocity: { x: 0, y: 0, z: 0 },
      spin: { x: 0, y: 0, z: 0 },
      rollQuatAxis: { x: 0, y: 0, z: -1 },
      rollAngleDelta: 0,
      auraMode: 'cyan',
      inFlight: false,
      trailPoints: [],
    },
    telemetry: { visionCones: [], blindSpots: [], momentumVectors: [], tacticalArcs: [] },
    autoCamera: { mode: 'broadcast', focalPlayerId: focalId },
    countdown: null,
    tunnelVisionIntensity: 0,
    netRipple: null,
    woodwork: null,
    calloutBadge: null,
    soundCue: 'none',
    phaseLabelKey: 'custom_idle',
  };
}

/* ============================================================================
 * SCENARIO 5: MESSI #10 DNA — The Walk, Impossible Pass & R2 Curler (6v6, 13.8s)
 * 0.0..2.4s: Calm Walk Scan (1.3 m/s, ±40° head scan) in right half-space surrounded by #4/#5/#6
 * 2.4..4.3s: Bullet-Time Freeze + X-Ray 85° revealing narrow 1.1m gap + pulsing emerald-gold laser lane
 * 4.6..6.4s: No-Look Curve Pass (35° head/torso bait toward #7, 1.5m lateral bend through 1.1m gap to #9) + Low-CG Burst
 * 6.4..7.8s: Return leading wall-pass #9 -> #10 glued to left foot (<=0.35m)
 * 7.8..9.6s: 0.22s right-shoulder S-feint + 0.35s defender reaction delay momentum lock (#4 slides past)
 * 9.6..12.2s: 3-Phase Left-Foot R2/Arto Curler aimed 1.2m outside far left post -> extreme Magnus bend into top-left 90
 * 12.2..13.8s: Celebratory freeze on rippling top-left net ("TOP-90 R2 CURLER" / "آرتو بالزاوية 90")
 * ============================================================================ */
function evalScenario5(opts: ScenarioEvalOptions, dims: PitchDimensions): ScenarioFrame {
  const t = clamp(opts.simTime, 0, SCENARIO_DURATIONS.s5_messi_10_dna);
  const S = makeScaler(dims);

  // Freeze physical motion cleanly during the 2.4..4.3s Bullet-Time X-Ray inspection window
  const inXrayFreeze = t >= 2.4 && t < 4.3;
  const inFinalFreeze = t >= 12.2;
  const tPhys = inXrayFreeze
    ? 2.4
    : t < 2.4
      ? t
      : inFinalFreeze
        ? 10.3 // Hold right at top-left net ripple peak during final celebratory freeze
        : 2.4 + (t - 4.3);

  // Key scaled anchor positions for #10's right half-space choreography
  const p10Start = S.pt(-1.6, 4.9);
  const p10WalkEnd = S.pt(1.5, 4.4); // 3.14m in 2.4s => ~1.31 m/s calm walk!
  const p10Receive = S.pt(7.2, 3.6);
  const p10ShotSpot = S.pt(10.2, 1.85);

  // #10 path: Calm walk (0..2.4) -> hold for no-look pass (2.4..2.9) -> Low-CG Burst (2.9..5.5) -> S-Feint cut inside (5.5..7.7)
  const u10Eval = (tp: number): Vec2 => {
    if (tp <= 2.4) {
      const u = clamp(tp / 2.4, 0, 1);
      return { x: lerp(p10Start.x, p10WalkEnd.x, u), z: lerp(p10Start.z, p10WalkEnd.z, u) };
    }
    if (tp <= 2.95) {
      return p10WalkEnd;
    }
    if (tp <= 5.4) {
      // Low-Center-of-Gravity Burst into right half-space pocket to receive return wall pass
      const u = cubicEaseInOut((tp - 2.95) / 2.45);
      return evaluateCubicBezier(
        p10WalkEnd,
        S.pt(3.3, 4.6),
        S.pt(5.5, 4.1),
        p10Receive,
        u,
      );
    }
    if (tp <= 7.7) {
      // Sharp 0.22s right-shoulder feint + tight left-foot S-curve cut inside beating #4 and #5
      const u = cubicEaseInOut((tp - 5.4) / 2.3);
      return evaluateCubicBezier(
        p10Receive,
        S.pt(8.0, 4.35), // subtle outward feint bait pulling #4 wide
        S.pt(8.9, 2.35), // tight inside left-foot cut past #4 & #5
        p10ShotSpot,
        u,
      );
    }
    // Brief follow-through balance step after left-foot R2 curler
    const u = clamp((tp - 7.7) / 1.4, 0, 1);
    return { x: lerp(p10ShotSpot.x, p10ShotSpot.x + 0.55 * S.sx, u), z: lerp(p10ShotSpot.z, p10ShotSpot.z - 0.35 * S.sz, u) };
  };

  // Striker #9 pinned near edge of box, checks 0.6m toward pass then lays off first-time leading pass
  const u9Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(11.8, -0.3) },
        { t: 2.4, ...S.pt(12.2, -0.4) },
        { t: 4.1, ...S.pt(11.7, -0.1) },
        { t: 5.8, ...S.pt(13.6, -1.6) },
        { t: 10.5, ...S.pt(16.2, -2.4) },
      ],
      tp,
    );

  // Weak-side Winger #7 stretching opposite flank (-Z) — bait target for #10's 35° no-look deception!
  const u7Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(8.8, -8.4) },
        { t: 2.4, ...S.pt(10.2, -8.2) },
        { t: 5.5, ...S.pt(13.2, -7.8) },
        { t: 10.5, ...S.pt(16.5, -6.8) },
      ],
      tp,
    );

  // Deep CM #8 & Right Cover #2 (full 6v6 balance)
  const u8Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-7.4, 0.2) },
        { t: 2.4, ...S.pt(-5.6, 0.4) },
        { t: 7.5, ...S.pt(0.5, -0.8) },
        { t: 10.5, ...S.pt(3.2, -1.0) },
      ],
      tp,
    );

  const u2Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-10.8, 6.2) },
        { t: 2.4, ...S.pt(-9.2, 6.0) },
        { t: 10.5, ...S.pt(-3.5, 5.4) },
      ],
      tp,
    );

  // 3 Crimson Defenders (#4, #5, #6) jogging nervously around #10:
  // #4 (5.1, 3.45) & #5 (5.4, 2.35) create an EXACT 1.14m impossible passing gap at t=2.4s!
  const d4Eval = (tp: number): Vec2 => {
    if (tp <= 2.4) {
      // Nervous small lateral-stepping jog reading #10
      const jitter = Math.sin(tp * 5.2) * 0.18;
      return {
        x: lerp(S.pt(5.5, 3.65).x, S.pt(5.1, 3.45).x, tp / 2.4),
        z: lerp(S.pt(5.5, 3.65).z, S.pt(5.1, 3.45).z, tp / 2.4) + jitter * S.sz,
      };
    }
    return samplePath(
      [
        { t: 2.4, ...S.pt(5.1, 3.45) },
        { t: 3.1, ...S.pt(5.2, 2.95) }, // Baited slightly inward by #10's 35° look toward #7!
        { t: 5.2, ...S.pt(7.8, 4.15) }, // Closes onto #10 receiving return wall pass
        { t: 5.75, ...S.pt(8.2, 4.65) }, // 0.35s human reaction delay — bites on #10's right-shoulder feint!
        { t: 6.8, ...S.pt(8.6, 6.25) }, // Visibly slides/overcommits past #10 (Momentum Lock!)
        { t: 10.5, ...S.pt(10.8, 4.8) },
      ],
      tp,
    );
  };

  const d5Eval = (tp: number): Vec2 => {
    if (tp <= 2.4) {
      const jitter = Math.cos(tp * 4.8) * 0.16;
      return {
        x: lerp(S.pt(5.9, 2.15).x, S.pt(5.4, 2.35).x, tp / 2.4),
        z: lerp(S.pt(5.9, 2.15).z, S.pt(5.4, 2.35).z, tp / 2.4) + jitter * S.sz,
      };
    }
    return samplePath(
      [
        { t: 2.4, ...S.pt(5.4, 2.35) },
        { t: 4.5, ...S.pt(9.2, 1.45) },
        { t: 6.4, ...S.pt(10.4, 2.85) }, // Steps late toward #10's inside cut
        { t: 7.7, ...S.pt(11.3, 3.35) }, // Beaten wide-right as #10 cuts inside for left-foot R2!
        { t: 10.5, ...S.pt(12.8, 4.45) },
      ],
      tp,
    );
  };

  const d6Eval = (tp: number): Vec2 => {
    if (tp <= 2.4) {
      const jitter = Math.sin(tp * 5.6 + 1.1) * 0.2;
      return {
        x: lerp(S.pt(-0.8, 7.2).x, S.pt(0.6, 6.4).x, tp / 2.4) + jitter * S.sx,
        z: lerp(S.pt(-0.8, 7.2).z, S.pt(0.6, 6.4).z, tp / 2.4),
      };
    }
    return samplePath(
      [
        { t: 2.4, ...S.pt(0.6, 6.4) },
        { t: 5.4, ...S.pt(4.6, 5.4) },
        { t: 7.7, ...S.pt(7.2, 3.8) },
        { t: 10.5, ...S.pt(9.4, 2.9) },
      ],
      tp,
    );
  };

  const d2Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(10.4, -5.8) },
        { t: 2.4, ...S.pt(11.2, -5.6) },
        { t: 7.7, ...S.pt(13.8, -4.8) },
        { t: 10.5, ...S.pt(15.2, -4.2) },
      ],
      tp,
    );

  const d9Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...S.pt(-4.8, -2.8) },
        { t: 2.4, ...S.pt(-3.2, -2.4) },
        { t: 10.5, ...S.pt(1.2, -2.0) },
      ],
      tp,
    );

  const k10 = buildKinematicsFromEval(u10Eval, tPhys, -0.15);
  const k9 = buildKinematicsFromEval(u9Eval, tPhys, Math.PI);
  const k7 = buildKinematicsFromEval(u7Eval, tPhys, 0);
  const k8 = buildKinematicsFromEval(u8Eval, tPhys, 0);
  const k2 = buildKinematicsFromEval(u2Eval, tPhys, 0);
  const kd4 = buildKinematicsFromEval(d4Eval, tPhys, Math.PI);
  const kd5 = buildKinematicsFromEval(d5Eval, tPhys, Math.PI);
  const kd6 = buildKinematicsFromEval(d6Eval, tPhys, -0.4);
  const kd2 = buildKinematicsFromEval(d2Eval, tPhys, Math.PI);
  const kd9 = buildKinematicsFromEval(d9Eval, tPhys, 0);

  // Facing yaw: #10 stays oriented smoothly toward attacking half / goal so FPV & left-foot curl align cleanly
  const u10Yaw = t < 4.5
    ? -0.22
    : t < 7.8
      ? Math.atan2(k9.pos.z - k10.pos.z, Math.max(0.5, k9.pos.x - k10.pos.x)) * 0.45
      : t < 9.3
        ? k10.yaw
        : Math.atan2(-dims.goalWidth * 0.42 - k10.pos.z, Math.max(2.0, S.goalX - k10.pos.x));

  // Signature Biomechanics States
  const isWalkingCalm = t < 2.4;
  const isBursting = t >= 4.85 && t < 9.55;
  const walkScanOffset = isWalkingCalm ? Math.sin(t * 2.55) * ((40 * Math.PI) / 180) : 0;

  // No-look deception (t=4.4..5.25s): #10 angles head & torso 35° toward winger #7 (-Z) while whipping left-foot curve pass
  const noLookBlend =
    t >= 4.35 && t <= 5.25
      ? t < 4.6
        ? clamp((t - 4.35) / 0.25, 0, 1)
        : clamp(1 - (t - 4.6) / 0.65, 0, 1)
      : 0;
  const deceptionYaw = -((35 * Math.PI) / 180) * noLookBlend;

  // Sharp 0.22s right-shoulder body feint at t=7.8s before tight inside cut
  let u10FeintRoll = 0;
  if (t >= 7.8 && t <= 8.22) {
    const dtF = t - 7.8;
    u10FeintRoll =
      dtF <= 0.22
        ? Math.sin((dtF / 0.22) * Math.PI) * ((24 * Math.PI) / 180)
        : -Math.sin(((dtF - 0.22) / 0.20) * Math.PI) * ((17 * Math.PI) / 180);
  }

  // Exact curved Bézier path for the impossible 1.1m gap pass (1.5m lateral bend!)
  const gapMid = { x: (kd4.pos.x + kd5.pos.x) * 0.5, z: (kd4.pos.z + kd5.pos.z) * 0.5 };
  const passP0: Vec2 = { x: p10WalkEnd.x + 0.3 * S.sx, z: p10WalkEnd.z - 0.1 * S.sz };
  const passP1: Vec2 = { x: gapMid.x - 1.15 * S.sx, z: gapMid.z + 1.5 * S.sz }; // 1.5m outward lateral bend
  const passP2: Vec2 = { x: gapMid.x + 1.65 * S.sx, z: gapMid.z - 0.55 * S.sz }; // threads right through 1.1m gap!
  const passP3: Vec2 = { x: S.pt(11.7, -0.1).x, z: S.pt(11.7, -0.1).z };

  // Ball Choreography & Extreme R2 Curler Physics
  const gkOrigin: Vec3 = { x: S.goalX - 0.85, y: 0, z: 0.35 };
  let ballPos: Vec3 = { x: k10.pos.x + 0.28 * Math.cos(u10Yaw), y: BALL_RADIUS, z: k10.pos.z + 0.28 * Math.sin(u10Yaw) };
  let ballVel: Vec3 = { x: k10.vel.x, y: 0, z: k10.vel.z };
  let ballSpin: Vec3 = { x: 0, y: 0, z: 0 };
  let auraMode: BallFrameState['auraMode'] = 'gold';
  let trailPoints: Vec3[] = [];
  let gkPos: Vec3 = { ...gkOrigin };
  let gkDiveDir = 0;
  let gkDiveProgress = 0;
  let gkIsKBlock = false;
  let netRipple: NetRippleEvent | null = null;
  let woodwork: WoodworkEvent | null = null;
  let calloutBadge: ScenarioFrame['calloutBadge'] = null;
  let soundCue: ScenarioFrame['soundCue'] = 'none';
  let u10Strike: StrikePoseInput = NO_STRIKE;
  let u9Strike: StrikePoseInput = NO_STRIKE;

  if (t < 4.6) {
    // Ball glued tightly within 0.32m of #10's left foot during calm walk & freeze
    const leftOffsetX = Math.cos(u10Yaw) * 0.28 + Math.sin(u10Yaw) * 0.12;
    const leftOffsetZ = Math.sin(u10Yaw) * 0.28 - Math.cos(u10Yaw) * 0.12;
    ballPos = { x: k10.pos.x + leftOffsetX, y: BALL_RADIUS, z: k10.pos.z + leftOffsetZ };
    ballVel = inXrayFreeze ? { x: 0, y: 0, z: 0 } : { x: k10.vel.x, y: 0, z: k10.vel.z };
    if (t >= 4.38) {
      u10Strike = makeStrike(t, 4.6, 'left', 0.82);
    }
  } else if (t < 5.75) {
    // Impossible No-Look Curve Pass (1.5m lateral Bézier bend cleanly through 1.1m gap between #4 and #5)
    u10Strike = makeStrike(t, 4.6, 'left', 0.82);
    const u = clamp((t - 4.6) / 1.15, 0, 1);
    const easedU = Math.pow(u, 0.88); // fast initial whip decelerating gently on turf
    const pt = evaluateCubicBezier(passP0, passP1, passP2, passP3, easedU);
    const ptNext = evaluateCubicBezier(passP0, passP1, passP2, passP3, Math.min(1, easedU + 0.02));
    ballPos = { x: pt.x, y: BALL_RADIUS, z: pt.z };
    ballVel = { x: (ptNext.x - pt.x) / 0.023, y: 0, z: (ptNext.z - pt.z) / 0.023 };
    ballSpin = { x: 0, y: -38, z: 0 };
    auraMode = 'green';
    for (let i = 0; i <= 18; i++) {
      const su = (i / 18) * easedU;
      const sp = evaluateCubicBezier(passP0, passP1, passP2, passP3, su);
      trailPoints.push({ x: sp.x, y: 0.06, z: sp.z });
    }
    if (t >= 4.6 && t <= 4.72) soundCue = 'strike';
  } else if (t < 6.4) {
    // #9 cushions pass at edge of box and prepares first-time return layoff
    ballPos = { x: k9.pos.x - 0.32, y: BALL_RADIUS, z: k9.pos.z + 0.14 };
    ballVel = { x: 0, y: 0, z: 0 };
    u9Strike = makeStrike(t, 6.4, 'right', 0.72);
  } else if (t < 7.35) {
    // Crisp leading return pass from #9 back into #10's stride
    u9Strike = makeStrike(t, 6.4, 'right', 0.72);
    const startP = { x: S.pt(11.7, -0.1).x - 0.25, z: S.pt(11.7, -0.1).z + 0.1 };
    const endP = { x: p10Receive.x + 0.22, z: p10Receive.z };
    const u = clamp((t - 6.4) / 0.95, 0, 1);
    const eased = 1 - Math.pow(1 - u, 1.35);
    ballPos = { x: lerp(startP.x, endP.x, eased), y: BALL_RADIUS, z: lerp(startP.z, endP.z, eased) };
    ballVel = { x: (endP.x - startP.x) / 0.95, y: 0, z: (endP.z - startP.z) / 0.95 };
    auraMode = 'green';
    if (t >= 6.4 && t <= 6.52) soundCue = 'strike';
  } else if (t < 9.6) {
    // Tight left-foot control (strictly <= 0.35m from #10's left foot!) through S-feint into R2 strike zone
    const touchWave = 0.24 + Math.sin(k10.stridePhase * 1.4) * 0.06;
    const leftX = k10.pos.x + Math.cos(u10Yaw) * touchWave + Math.sin(u10Yaw) * 0.11;
    const leftZ = k10.pos.z + Math.sin(u10Yaw) * touchWave - Math.cos(u10Yaw) * 0.11;
    ballPos = { x: leftX, y: BALL_RADIUS, z: leftZ };
    ballVel = { x: k10.vel.x, y: 0, z: k10.vel.z };
    auraMode = 'gold';
    if (t >= 9.32) {
      u10Strike = { ...makeStrike(t, 9.6, 'left', 0.98), style: 'r2_curler' };
    }
  } else {
    // 9.6s+: LEGENDARY LEFT-FOOT R2 / ARTO CURLER (aimed 1.2m outside far left post -> extreme Magnus top-left 90!)
    u10Strike = { ...makeStrike(t, 9.6, 'left', 0.98), style: 'r2_curler' };
    const shotOrigin: Vec3 = { x: p10ShotSpot.x + 0.35, y: BALL_RADIUS, z: p10ShotSpot.z };
    const r2 = solveExtremeR2CurlerShot(shotOrigin, dims, {
      targetCorner: 'top_left',
      speedMps: 25.5,
      outsidePostMarginM: 1.2,
    });
    const shotClock = inFinalFreeze ? 12.2 : t;
    const shot = simulateShotSegment(
      shotOrigin,
      r2.initialVelocity,
      r2.spin,
      gkOrigin,
      9.6,
      shotClock,
      dims,
      4.4,
    );
    ballPos = shot.ballPos;
    ballVel = shot.ballVel;
    ballSpin = r2.spin;
    // Keep golden R2 Magnus arc pristine straight into the top-90 corner (stop before post-goal drop)
    const cutIdx = shot.trail.findIndex((pt) => pt.x >= S.goalX + 0.5);
    trailPoints = cutIdx > 2 ? shot.trail.slice(0, cutIdx + 1) : shot.trail;
    gkPos = shot.gkPos;
    gkDiveDir = shot.gkDiveDir;
    gkDiveProgress = shot.gkDiveProgress;
    gkIsKBlock = shot.gkIsKBlock;
    netRipple = shot.netRipple;
    woodwork = shot.woodwork;
    auraMode = 'gold';

    if (t >= 9.6 && t <= 9.75) soundCue = 'strike';
    if (shot.netRipple && shot.netRipple.timeSinceImpact <= 0.18) soundCue = 'net';
    if (shotClock >= 9.6 + shot.intercept.ballArrivalTime) {
      calloutBadge = 'goal';
    }
  }

  // Build pulsing emerald-gold impossible passing corridor during X-Ray Freeze & pre-pass window (3.0..5.4s)
  const telemetry: TelemetryFrame = {
    visionCones: [],
    blindSpots: [],
    momentumVectors: [],
    tacticalArcs: [],
    impossibleLanes: [],
  };

  if (t >= 2.8 && t <= 5.4) {
    telemetry.visionCones.push(
      {
        origin: { x: kd4.pos.x, z: kd4.pos.z },
        yaw: Math.atan2(k10.pos.z - kd4.pos.z, k10.pos.x - kd4.pos.x),
        fovRad: 0.96,
        range: 6.2 * S.sx,
        color: 'red',
        opacity: 0.25,
      },
      {
        origin: { x: kd5.pos.x, z: kd5.pos.z },
        yaw: Math.atan2(k10.pos.z - kd5.pos.z, k10.pos.x - kd5.pos.x),
        fovRad: 0.96,
        range: 6.2 * S.sx,
        color: 'red',
        opacity: 0.25,
      },
    );
    telemetry.blindSpots.push({
      center: S.pt(8.8, 0.9),
      radiusX: 3.1 * S.sx,
      radiusZ: 2.1 * S.sz,
      yaw: -0.22,
      opacity: 0.72,
      labelKey: 'blindSpot',
    });
    const lanePts: Vec3[] = [];
    for (let i = 0; i <= 24; i++) {
      const pt = evaluateCubicBezier(passP0, passP1, passP2, passP3, i / 24);
      lanePts.push({ x: pt.x, y: 0.068, z: pt.z });
    }
    telemetry.impossibleLanes!.push({
      points: lanePts,
      widthM: 0.36,
      opacity: 0.92,
      pulsePhase: t * 3.8,
    });
  }

  // Momentum-Lock red arrow on overcommitted defender #4 during S-Feint (7.8..9.6s)
  if (t >= 7.8 && t <= 9.6) {
    telemetry.momentumVectors.push({
      origin: { x: kd4.pos.x, z: kd4.pos.z },
      velocity: {
        x: Math.abs(kd4.vel.x) > 0.35 ? kd4.vel.x : 1.4,
        z: Math.abs(kd4.vel.z) > 0.35 ? kd4.vel.z : 4.2,
      },
      color: 'red',
      opacity: 0.92,
    });
  }

  if (trailPoints.length > 2) {
    telemetry.tacticalArcs.push({
      points: trailPoints,
      color: t >= 9.6 ? 'gold' : 'green',
      opacity: 0.92,
      tapered: true,
    });
  }

  const players: PlayerFrameState[] = [
    {
      id: 'u10',
      number: 10,
      team: 'user',
      isFocalYou: true,
      position: k10.pos,
      velocity: inXrayFreeze || inFinalFreeze ? { x: 0, y: 0, z: 0 } : k10.vel,
      acceleration: inXrayFreeze || inFinalFreeze ? { x: 0, y: 0, z: 0 } : k10.accel,
      yaw: u10Yaw,
      angularVelocity: k10.angularVelocity,
      speed: inXrayFreeze || inFinalFreeze ? 0 : k10.speed,
      stridePhase: k10.stridePhase,
      scanYawOffset: walkScanOffset + deceptionYaw,
      lookAtTarget: noLookBlend > 0.1 ? k7.pos : ballPos,
      strike: u10Strike,
      bodyFeintRoll: u10FeintRoll,
      highlightGold: t >= 9.35,
      badgeKey: t < 9.6 ? 'you' : null,
      kineticTurnActive: t >= 7.8 && t <= 9.2,
      walkCalmMode: isWalkingCalm,
      burstAccel: isBursting,
      deceptionTorsoYawRad: deceptionYaw,
    },
    {
      id: 'u9',
      number: 9,
      team: 'user',
      position: k9.pos,
      velocity: inXrayFreeze ? { x: 0, y: 0, z: 0 } : k9.vel,
      acceleration: k9.accel,
      yaw: t < 6.7 ? Math.PI : 0,
      angularVelocity: 0,
      speed: inXrayFreeze ? 0 : k9.speed,
      stridePhase: k9.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: u9Strike,
      bodyFeintRoll: 0,
      isOpenTarget: t >= 2.8 && t <= 5.8,
    },
    {
      id: 'u7',
      number: 7,
      team: 'user',
      position: k7.pos,
      velocity: inXrayFreeze ? { x: 0, y: 0, z: 0 } : k7.vel,
      acceleration: k7.accel,
      yaw: 0.15,
      angularVelocity: 0,
      speed: inXrayFreeze ? 0 : k7.speed,
      stridePhase: k7.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'u8',
      number: 8,
      team: 'user',
      position: k8.pos,
      velocity: inXrayFreeze ? { x: 0, y: 0, z: 0 } : k8.vel,
      acceleration: k8.accel,
      yaw: 0,
      angularVelocity: 0,
      speed: inXrayFreeze ? 0 : k8.speed,
      stridePhase: k8.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'u2',
      number: 2,
      team: 'user',
      position: k2.pos,
      velocity: inXrayFreeze ? { x: 0, y: 0, z: 0 } : k2.vel,
      acceleration: k2.accel,
      yaw: 0,
      angularVelocity: 0,
      speed: inXrayFreeze ? 0 : k2.speed,
      stridePhase: k2.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'gk_user',
      number: 1,
      team: 'gk_user',
      position: { x: -S.goalX + 1.1, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      acceleration: { x: 0, y: 0, z: 0 },
      yaw: 0,
      angularVelocity: 0,
      speed: 0,
      stridePhase: 0,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    // Crimson Defenders (#4, #5, #6 surround #10 + #2 weak-side + #9 high + GK #1)
    {
      id: 'd4',
      number: 4,
      team: 'opponent',
      position: kd4.pos,
      velocity: inXrayFreeze ? { x: 0, y: 0, z: 0 } : kd4.vel,
      acceleration: kd4.accel,
      yaw: Math.atan2(k10.pos.z - kd4.pos.z, k10.pos.x - kd4.pos.x),
      angularVelocity: kd4.angularVelocity,
      speed: inXrayFreeze ? 0 : Math.max(isWalkingCalm ? 1.85 : 0, kd4.speed),
      stridePhase: kd4.stridePhase + (isWalkingCalm ? t * 4.2 : 0),
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: t >= 8.0 && t <= 9.1 ? -0.34 : 0,
      badgeKey: t < 9.2 ? 'press' : null,
    },
    {
      id: 'd5',
      number: 5,
      team: 'opponent',
      position: kd5.pos,
      velocity: inXrayFreeze ? { x: 0, y: 0, z: 0 } : kd5.vel,
      acceleration: kd5.accel,
      yaw: Math.atan2(k10.pos.z - kd5.pos.z, k10.pos.x - kd5.pos.x),
      angularVelocity: kd5.angularVelocity,
      speed: inXrayFreeze ? 0 : Math.max(isWalkingCalm ? 1.75 : 0, kd5.speed),
      stridePhase: kd5.stridePhase + (isWalkingCalm ? t * 3.9 : 0),
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'd6',
      number: 6,
      team: 'opponent',
      position: kd6.pos,
      velocity: inXrayFreeze ? { x: 0, y: 0, z: 0 } : kd6.vel,
      acceleration: kd6.accel,
      yaw: Math.atan2(k10.pos.z - kd6.pos.z, k10.pos.x - kd6.pos.x),
      angularVelocity: kd6.angularVelocity,
      speed: inXrayFreeze ? 0 : Math.max(isWalkingCalm ? 1.9 : 0, kd6.speed),
      stridePhase: kd6.stridePhase + (isWalkingCalm ? t * 4.5 : 0),
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'd2',
      number: 2,
      team: 'opponent',
      position: kd2.pos,
      velocity: inXrayFreeze ? { x: 0, y: 0, z: 0 } : kd2.vel,
      acceleration: kd2.accel,
      yaw: Math.PI,
      angularVelocity: 0,
      speed: inXrayFreeze ? 0 : kd2.speed,
      stridePhase: kd2.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: k7.pos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'd9',
      number: 9,
      team: 'opponent',
      position: kd9.pos,
      velocity: inXrayFreeze ? { x: 0, y: 0, z: 0 } : kd9.vel,
      acceleration: kd9.accel,
      yaw: 0,
      angularVelocity: 0,
      speed: inXrayFreeze ? 0 : kd9.speed,
      stridePhase: kd9.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'gk_opp',
      number: 1,
      team: 'gk_opponent',
      position: gkPos,
      velocity: { x: 0, y: 0, z: 0 },
      acceleration: { x: 0, y: 0, z: 0 },
      yaw: Math.PI,
      angularVelocity: 0,
      speed: 0,
      stridePhase: 0,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
      gkDiveDir,
      gkDiveProgress,
      gkIsKBlock,
    },
  ];

  // Subtle tension pulse during calm WALK_SCAN (0.4..2.35s) hooks cleanly into existing Audio SFX heartbeat
  const tunnelVisionIntensity = t >= 0.4 && t < 2.4 ? 0.24 : 0;

  const autoCamera: CameraBeat =
    t < 2.4
      ? { mode: 'fpv', focalPlayerId: 'u10', customFovDeg: 72 }
      : t < 4.6
        ? {
            mode: 'xray',
            focalPlayerId: 'u10',
            craneProgress: cubicEaseInOut((t - 2.4) / 1.0),
            customPos: { x: k10.pos.x - 4.0 * S.sx, y: 24 * S.sx, z: k10.pos.z },
            customLookAt: { x: k10.pos.x + 3.0 * S.sx, y: 0, z: k10.pos.z },
          }
        : {
            mode: 'broadcast',
            focalPlayerId: 'u10',
          };

  const phaseLabelKey =
    t < 2.4
      ? 's5_walk'
      : t < 4.6
        ? 's5_xray'
        : t < 7.8
          ? 's5_nolook'
          : t < 9.6
            ? 's5_feint'
            : 's5_curler';

  return {
    simTime: t,
    duration: SCENARIO_DURATIONS.s5_messi_10_dna,
    timeScaleOverride: inXrayFreeze || inFinalFreeze ? 0.0 : null,
    players,
    ball: {
      position: ballPos,
      velocity: ballVel,
      spin: ballSpin,
      rollQuatAxis: { x: 0, y: 0, z: -1 },
      rollAngleDelta: (Math.hypot(ballVel.x, ballVel.z) * 0.016) / BALL_RADIUS,
      auraMode,
      inFlight: t >= 9.6,
      trailPoints,
    },
    telemetry,
    autoCamera,
    countdown: null,
    tunnelVisionIntensity,
    netRipple,
    woodwork,
    calloutBadge: inXrayFreeze ? 'bulletTime' : calloutBadge,
    soundCue,
    phaseLabelKey,
  };
}

export function evaluateScenarioFrame(opts: ScenarioEvalOptions): ScenarioFrame {
  const dims = getPitchDimensions(opts.pitchFormat);
  switch (opts.scenarioId) {
    case 's1_dribble_curl':
      return evalScenario1(opts, dims);
    case 's2_shot_duel':
      return evalScenario2(opts, dims);
    case 's3_press_escape':
      return evalScenario3(opts, dims);
    case 's4_weak_side_7v7':
      return evalScenario4(opts, dims);
    case 's5_messi_10_dna':
      return evalScenario5(opts, dims);
    case 's6_magic_half_turn':
      return evaluateMagicTouchAtTime(opts.simTime, dims);
    case 'custom_import':
      return evalCustomFormation(opts, dims);
  }
}
