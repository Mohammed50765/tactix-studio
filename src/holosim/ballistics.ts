import { PitchDimensions, Vec2, Vec3 } from './types';

export const BALL_RADIUS = 0.11;
export const GRAVITY = 9.81;
export const GRASS_DRAG_DECEL = 2.65;      // m/s² turf rolling deceleration
export const AIR_DRAG_COEFF = 0.028;       // aerodynamic quadratic drag
export const MAGNUS_COEFF = 0.0046;        // lateral aerodynamic curve coefficient
export const GK_REACTION_DELAY_SEC = 0.20; // strict 0.20s goalkeeper human reaction delay
export const DEF_REACTION_DELAY_SEC = 0.35;// strict 0.35s outfield defender feint reaction delay
export const WOODWORK_FRAME_TOLERANCE = 0.06; // ±6 cm frame intersection tolerance

export interface BallSimState {
  pos: Vec3;
  vel: Vec3;
  spin: Vec3; // rad/s
}

export interface LeadingPassSolution {
  target: Vec2;
  flightTime: number;
  initialVelocity: Vec2;
}

export interface WoodworkCollisionResult {
  hit: boolean;
  part: 'left_post' | 'right_post' | 'crossbar' | null;
  reboundVel: Vec3;
  impactPoint: Vec3;
}

export interface GoalkeeperInterceptResult {
  outcome: 'save' | 'goal' | 'woodwork';
  animation: 'dive' | 'k-block';
  goalPlaneHit: Vec3;     // x = goalLineX, y, z
  ballArrivalTime: number; // T_ball (seconds)
  gkReachTime: number;     // T_gk = 0.20 + d_dive / v_dive (seconds)
  diveDistance: number;
  diveDir: number;         // -1 or +1 along Z
  deflectionVel: Vec3;     // outward parry velocity when outcome === 'save'
  woodworkPart: WoodworkCollisionResult['part'];
}

/**
 * Evaluate cubic Bézier curve for continuous S-curve dribbling trajectories.
 */
export function evaluateCubicBezier(
  p0: Vec2,
  p1: Vec2,
  p2: Vec2,
  p3: Vec2,
  uRaw: number,
): Vec2 {
  const u = Math.max(0, Math.min(1, uRaw));
  const m = 1 - u;
  const m2 = m * m;
  const m3 = m2 * m;
  const u2 = u * u;
  const u3 = u2 * u;
  return {
    x: m3 * p0.x + 3 * m2 * u * p1.x + 3 * m * u2 * p2.x + u3 * p3.x,
    z: m3 * p0.z + 3 * m2 * u * p1.z + 3 * m * u2 * p2.z + u3 * p3.z,
  };
}

export function evaluateCubicBezierDerivative(
  p0: Vec2,
  p1: Vec2,
  p2: Vec2,
  p3: Vec2,
  uRaw: number,
): Vec2 {
  const u = Math.max(0, Math.min(1, uRaw));
  const m = 1 - u;
  return {
    x: 3 * m * m * (p1.x - p0.x) + 6 * m * u * (p2.x - p1.x) + 3 * u * u * (p3.x - p2.x),
    z: 3 * m * m * (p1.z - p0.z) + 6 * m * u * (p2.z - p1.z) + 3 * u * u * (p3.z - p2.z),
  };
}

/**
 * Decoupled touch-push dribble step:
 * Applies Grass Drag rolling friction and computes ball roll rotation angle = distance / radius.
 */
export function stepRollingBall(
  pos: Vec2,
  vel: Vec2,
  dt: number,
  grassDrag: number = GRASS_DRAG_DECEL,
): { pos: Vec2; vel: Vec2; distanceRolled: number; rollAngleRad: number } {
  const speed = Math.hypot(vel.x, vel.z);
  if (speed < 1e-4 || dt <= 0) {
    return { pos: { ...pos }, vel: { x: 0, z: 0 }, distanceRolled: 0, rollAngleRad: 0 };
  }
  const newSpeed = Math.max(0, speed - grassDrag * dt);
  const avgSpeed = (speed + newSpeed) * 0.5;
  const ux = vel.x / speed;
  const uz = vel.z / speed;
  const dist = avgSpeed * dt;

  return {
    pos: { x: pos.x + ux * dist, z: pos.z + uz * dist },
    vel: { x: ux * newSpeed, z: uz * newSpeed },
    distanceRolled: dist,
    rollAngleRad: dist / BALL_RADIUS,
  };
}

/**
 * Compute touch-push impulse velocity required so ball travels targetPushDist
 * (0.4m tight control, 1.2m sprint knock-ahead) under Grass Drag.
 */
export function computeTouchPushSpeed(
  playerSpeed: number,
  pushDistanceM: number,
  grassDrag: number = GRASS_DRAG_DECEL,
): number {
  const extraVel = Math.sqrt(Math.max(0, 2 * grassDrag * pushDistanceM));
  return playerSpeed + extraVel * 0.62;
}

/**
 * Predictive Leading Pass solver:
 * Iteratively solves P_target = P_teammate + v_teammate * t_flight
 * accounting for Grass Drag deceleration so runners receive cleanly in full stride.
 */
export function computeLeadingPass(
  passerPos: Vec2,
  teammatePos: Vec2,
  teammateVel: Vec2,
  launchSpeed: number,
  grassDrag: number = GRASS_DRAG_DECEL,
): LeadingPassSolution {
  const v0 = Math.max(6, launchSpeed);
  let targetX = teammatePos.x;
  let targetZ = teammatePos.z;
  let flightTime = 0.4;

  for (let iter = 0; iter < 6; iter++) {
    const dx = targetX - passerPos.x;
    const dz = targetZ - passerPos.z;
    const dist = Math.hypot(dx, dz);
    // d = v0*t - 0.5*a*t^2 -> t = (v0 - sqrt(max(0, v0^2 - 2*a*d))) / a
    const disc = v0 * v0 - 2 * grassDrag * dist;
    if (disc > 0.25) {
      flightTime = (v0 - Math.sqrt(disc)) / grassDrag;
    } else {
      flightTime = dist / (v0 * 0.72);
    }
    targetX = teammatePos.x + teammateVel.x * flightTime;
    targetZ = teammatePos.z + teammateVel.z * flightTime;
  }

  const dx = targetX - passerPos.x;
  const dz = targetZ - passerPos.z;
  const dist = Math.max(0.01, Math.hypot(dx, dz));
  return {
    target: { x: targetX, z: targetZ },
    flightTime,
    initialVelocity: {
      x: (dx / dist) * v0,
      z: (dz / dist) * v0,
    },
  };
}

/**
 * Defender pursuit with 0.35s human reaction delay + mass/inertia (Momentum Lock).
 * Given a sample of the attacker's position 0.35s ago (delayed stimulus), integrates defender
 * velocity with capped acceleration so feints genuinely trap the defender 1-2 steps.
 */
export function stepDefenderWithInertia(
  defPos: Vec2,
  defVel: Vec2,
  perceivedTarget: Vec2,
  dt: number,
  maxSpeed: number = 6.8,
  maxAccel: number = 9.5,
): { pos: Vec2; vel: Vec2; accel: Vec2 } {
  const dx = perceivedTarget.x - defPos.x;
  const dz = perceivedTarget.z - defPos.z;
  const dist = Math.hypot(dx, dz);
  const desiredSpeed = dist > 0.4 ? Math.min(maxSpeed, dist * 3.2) : 0;
  const desiredVx = dist > 1e-4 ? (dx / dist) * desiredSpeed : 0;
  const desiredVz = dist > 1e-4 ? (dz / dist) * desiredSpeed : 0;

  let ax = (desiredVx - defVel.x) / Math.max(0.08, dt);
  let az = (desiredVz - defVel.z) / Math.max(0.08, dt);
  const aMag = Math.hypot(ax, az);
  if (aMag > maxAccel) {
    ax = (ax / aMag) * maxAccel;
    az = (az / aMag) * maxAccel;
  }

  let vx = defVel.x + ax * dt;
  let vz = defVel.z + az * dt;
  const vMag = Math.hypot(vx, vz);
  if (vMag > maxSpeed) {
    vx = (vx / vMag) * maxSpeed;
    vz = (vz / vMag) * maxSpeed;
  }

  return {
    pos: { x: defPos.x + vx * dt, z: defPos.z + vz * dt },
    vel: { x: vx, z: vz },
    accel: { x: ax, z: az },
  };
}

/**
 * Integrate 3D shooting ballistics for a single physics substep:
 * Gravity (g = -9.81 m/s²), aerodynamic air drag, and Magnus lateral curve force
 * F_M proportional to (spin x velocity).
 */
export function stepAerodynamicShot(state: BallSimState, dt: number): BallSimState {
  const { pos, vel, spin } = state;
  const speed = Math.hypot(vel.x, vel.y, vel.z);

  // Air drag: -k_d * |v| * v
  const dragScale = -AIR_DRAG_COEFF * speed;
  const dragX = dragScale * vel.x;
  const dragY = dragScale * vel.y;
  const dragZ = dragScale * vel.z;

  // Magnus acceleration: k_M * (spin x vel)
  const magX = MAGNUS_COEFF * (spin.y * vel.z - spin.z * vel.y);
  const magY = MAGNUS_COEFF * (spin.z * vel.x - spin.x * vel.z);
  const magZ = MAGNUS_COEFF * (spin.x * vel.y - spin.y * vel.x);

  const ax = dragX + magX;
  const ay = -GRAVITY + dragY + magY;
  const az = dragZ + magZ;

  let vx = vel.x + ax * dt;
  let vy = vel.y + ay * dt;
  let vz = vel.z + az * dt;

  let nx = pos.x + vx * dt;
  let ny = pos.y + vy * dt;
  let nz = pos.z + vz * dt;

  // Ground bounce with turf restitution
  if (ny < BALL_RADIUS) {
    ny = BALL_RADIUS;
    if (vy < -0.6) {
      vy = -vy * 0.56;
      vx *= 0.88;
      vz *= 0.88;
    } else {
      vy = 0;
      // Apply rolling drag on turf
      const hs = Math.hypot(vx, vz);
      if (hs > 0.01) {
        const nextHs = Math.max(0, hs - GRASS_DRAG_DECEL * dt);
        vx = (vx / hs) * nextHs;
        vz = (vz / hs) * nextHs;
      }
    }
  }

  return {
    pos: { x: nx, y: ny, z: nz },
    vel: { x: vx, y: vy, z: vz },
    spin: {
      x: spin.x * (1 - 0.15 * dt),
      y: spin.y * (1 - 0.15 * dt),
      z: spin.z * (1 - 0.15 * dt),
    },
  };
}

/**
 * Check if a ball trajectory intersects the goalpost or crossbar frame within ±6 cm.
 * Triggers rigid elastic rebound physics when hit.
 */
export function checkWoodworkCollision(
  ballPos: Vec3,
  ballVel: Vec3,
  dims: PitchDimensions,
  goalSide: 'right' | 'left' = 'right',
): WoodworkCollisionResult {
  const goalX = goalSide === 'right' ? dims.length / 2 : -dims.length / 2;
  const halfW = dims.goalWidth / 2;
  const height = dims.goalHeight;
  const tol = WOODWORK_FRAME_TOLERANCE + BALL_RADIUS * 0.65;

  const dx = Math.abs(ballPos.x - goalX);
  if (dx > tol) {
    return { hit: false, part: null, reboundVel: { ...ballVel }, impactPoint: { ...ballPos } };
  }

  // Left post (-halfW) or Right post (+halfW)
  const hitLeftPost = Math.abs(ballPos.z + halfW) <= tol && ballPos.y <= height + tol;
  const hitRightPost = Math.abs(ballPos.z - halfW) <= tol && ballPos.y <= height + tol;
  const hitCrossbar = Math.abs(ballPos.y - height) <= tol && Math.abs(ballPos.z) <= halfW + tol;

  if (!hitLeftPost && !hitRightPost && !hitCrossbar) {
    return { hit: false, part: null, reboundVel: { ...ballVel }, impactPoint: { ...ballPos } };
  }

  const restitution = 0.78;
  const part: WoodworkCollisionResult['part'] = hitCrossbar
    ? 'crossbar'
    : hitLeftPost
      ? 'left_post'
      : 'right_post';

  const reboundVel: Vec3 = {
    x: -ballVel.x * restitution,
    y: hitCrossbar ? -Math.abs(ballVel.y) * 0.65 - 1.5 : ballVel.y * 0.82 + 0.8,
    z: hitLeftPost
      ? Math.abs(ballVel.z) * 0.65 + 2.4
      : hitRightPost
        ? -Math.abs(ballVel.z) * 0.65 - 2.4
        : ballVel.z * 0.88,
  };

  return {
    hit: true,
    part,
    reboundVel,
    impactPoint: { x: goalX, y: Math.min(height, ballPos.y), z: ballPos.z },
  };
}

/**
 * Dual-Outcome Goalkeeper Intercept Solver:
 * Simulates the exact aerodynamic shot to the goal-line plane x = goalX to determine
 * (y_goal, z_goal) and ball arrival time T_ball.
 * Computes T_gk = 0.20s + d_dive / v_dive.
 *  - Close-range (< 4m): triggers Split / K-Block smother animation.
 *  - T_gk <= T_ball: Saveable shot -> full-stretch dive + outward parry deflection.
 *  - T_gk > T_ball: Clinical shot -> fingertip dive miss + procedural net ripple trigger.
 */
export function solveGoalkeeperIntercept(
  shotOrigin: Vec3,
  shotVel: Vec3,
  spin: Vec3,
  gkPos: Vec3,
  dims: PitchDimensions,
  gkDiveSpeedMps: number = 4.9,
  gkArmReachM: number = 0.32,
): GoalkeeperInterceptResult {
  const goalX = dims.length / 2;
  const dt = 0.005;
  let sim: BallSimState = {
    pos: { ...shotOrigin },
    vel: { ...shotVel },
    spin: { ...spin },
  };

  let t = 0;
  let hitPlane = false;
  let prevPos = { ...sim.pos };

  for (let i = 0; i < 600; i++) {
    prevPos = { ...sim.pos };
    sim = stepAerodynamicShot(sim, dt);
    t += dt;
    if (sim.pos.x >= goalX) {
      hitPlane = true;
      break;
    }
  }

  // Interpolate exact crossing at x = goalX
  const spanX = Math.max(1e-5, sim.pos.x - prevPos.x);
  const alpha = hitPlane ? Math.max(0, Math.min(1, (goalX - prevPos.x) / spanX)) : 1;
  const hitY = prevPos.y + (sim.pos.y - prevPos.y) * alpha;
  const hitZ = prevPos.z + (sim.pos.z - prevPos.z) * alpha;
  const ballArrivalTime = Math.max(0.05, t - dt * (1 - alpha));

  const goalPlaneHit: Vec3 = { x: goalX, y: Math.max(BALL_RADIUS, hitY), z: hitZ };
  const shotDist = Math.hypot(goalX - shotOrigin.x, shotOrigin.z - gkPos.z);
  const animation: 'dive' | 'k-block' = shotDist < 4.0 ? 'k-block' : 'dive';

  // Check woodwork collision (±6 cm tolerance) first
  const woodwork = checkWoodworkCollision(goalPlaneHit, sim.vel, dims, 'right');
  const diveDeltaZ = hitZ - gkPos.z;
  const diveDeltaY = Math.max(0, hitY - 0.95);
  const rawDiveDist = Math.hypot(diveDeltaZ, diveDeltaY * 0.92);
  const effectiveDiveDist = Math.max(0, rawDiveDist - gkArmReachM);
  const gkReachTime = GK_REACTION_DELAY_SEC + effectiveDiveDist / gkDiveSpeedMps;
  const diveDir = diveDeltaZ >= 0 ? 1 : -1;

  if (woodwork.hit) {
    return {
      outcome: 'woodwork',
      animation,
      goalPlaneHit,
      ballArrivalTime,
      gkReachTime,
      diveDistance: rawDiveDist,
      diveDir,
      deflectionVel: woodwork.reboundVel,
      woodworkPart: woodwork.part,
    };
  }

  if (gkReachTime <= ballArrivalTime) {
    // Saveable shot: parry cleanly outward / wide for a corner
    const parrySign = diveDir;
    return {
      outcome: 'save',
      animation,
      goalPlaneHit,
      ballArrivalTime,
      gkReachTime,
      diveDistance: rawDiveDist,
      diveDir,
      deflectionVel: {
        x: -Math.max(4.5, Math.abs(sim.vel.x) * 0.36),
        y: 2.8 + Math.min(2.2, hitY * 0.9),
        z: parrySign * (5.2 + Math.abs(sim.vel.z) * 0.55),
      },
      woodworkPart: null,
    };
  }

  // Clinical shot: keeper dives full stretch missing by centimeters, ball hits net
  return {
    outcome: 'goal',
    animation,
    goalPlaneHit,
    ballArrivalTime,
    gkReachTime,
    diveDistance: rawDiveDist,
    diveDir,
    deflectionVel: { ...sim.vel },
    woodworkPart: null,
  };
}

/**
 * Procedural Net Ripple vertex displacement:
 * Localized radial wave around impact coordinate with elastic rebound and heavy kinetic damping
 * so high-velocity shots bulge the net vividly with zero pass-through.
 */
export function computeNetVertexDisplacement(
  vertexLocalY: number,
  vertexLocalZ: number,
  vertexDepthRatio: number, // 0 at goal frame (pinned), 1 at back net
  impactLocalY: number,
  impactLocalZ: number,
  strength: number,
  timeSinceImpact: number,
): number {
  if (timeSinceImpact < 0 || timeSinceImpact > 2.4 || strength <= 0) return 0;
  // Frame boundary vertices stay pinned to posts/crossbar
  const pinMask = Math.min(1, vertexDepthRatio * 2.2);
  const dy = vertexLocalY - impactLocalY;
  const dz = vertexLocalZ - impactLocalZ;
  const dist = Math.hypot(dy, dz);

  // Localized Gaussian impact pocket + outward traveling elastic ripple
  const pocket = Math.exp(-(dist * dist) / 0.85);
  const waveSpeed = 5.2;
  const ring = Math.exp(-Math.pow(dist - timeSinceImpact * waveSpeed, 2) / 0.45) * 0.42;

  // Heavy kinetic damping prevents clipping and settles quickly
  const damping = Math.exp(-3.4 * timeSinceImpact);
  const oscillation = Math.sin(timeSinceImpact * 16.0 + 0.35);
  const initialBulge = Math.exp(-6.5 * timeSinceImpact) * 0.85;

  const disp = pinMask * strength * (pocket * (initialBulge + oscillation * damping * 0.48) + ring * damping);
  return Math.max(-0.22, Math.min(0.68, disp));
}

export interface ExtremeR2ShotSolution {
  initialVelocity: Vec3;
  spin: Vec3;
  initialAimZAtGoal: number;
  predictedHit: Vec3;
  flightTime: number;
}

/**
 * Deterministic extreme Magnus R2 / Arto finesse solver (Messi #10 DNA):
 * Launches aimed `outsidePostMarginM` (default 1.2m) OUTSIDE the far post and solves the exact
 * high-RPM lateral Magnus spin (+50% extreme curve) + loft velocity so aerodynamic flight bends
 * violently inward into the far top-90 corner (`top_left` or `top_right`) on any pitch format.
 */
export function solveExtremeR2CurlerShot(
  origin: Vec3,
  dims: PitchDimensions,
  opts?: {
    targetCorner?: 'top_left' | 'top_right';
    speedMps?: number;
    outsidePostMarginM?: number;
  },
): ExtremeR2ShotSolution {
  const corner = opts?.targetCorner ?? 'top_left';
  const speed = Math.max(18, Math.min(32, opts?.speedMps ?? 25.5));
  const outsideMargin = opts?.outsidePostMarginM ?? 1.2;
  const goalX = dims.length / 2;
  const halfGoalW = dims.goalWidth / 2;
  const isLeft = corner === 'top_left';

  // Exact top-90 inside corner target (grazing inside side-netting below crossbar)
  const targetZ = isLeft ? -dims.goalWidth * 0.435 : dims.goalWidth * 0.435;
  const targetY = dims.goalHeight * 0.84;

  // Initial aim vector points `outsideMargin` (1.2m) OUTSIDE the far post!
  const initialAimZAtGoal = isLeft ? -(halfGoalW + outsideMargin) : halfGoalW + outsideMargin;

  const dx = Math.max(4.5, goalX - origin.x);
  const dzAim = initialAimZAtGoal - origin.z;
  const horizLen = Math.hypot(dx, dzAim);

  // Maintain horizontal launch direction strictly toward `initialAimZAtGoal`
  let vy = 4.6;
  // Negative spin.y creates +Z inward Magnus acceleration (curving inward from left outside post into top-left 90)
  let spinY = isLeft ? -86 : 86;

  const evalRollout = (testVy: number, testSpinY: number) => {
    const horizSpeed = Math.sqrt(Math.max(100, speed * speed - testVy * testVy));
    const vx = (dx / horizLen) * horizSpeed;
    const vz = (dzAim / horizLen) * horizSpeed;
    let sim: BallSimState = {
      pos: { ...origin },
      vel: { x: vx, y: testVy, z: vz },
      spin: { x: 0, y: testSpinY, z: 0 },
    };
    const dt = 0.005;
    let t = 0;
    let prev = { ...sim.pos };
    for (let i = 0; i < 400; i++) {
      prev = { ...sim.pos };
      sim = stepAerodynamicShot(sim, dt);
      t += dt;
      if (sim.pos.x >= goalX) {
        const span = Math.max(1e-5, sim.pos.x - prev.x);
        const alpha = Math.max(0, Math.min(1, (goalX - prev.x) / span));
        return {
          hit: {
            x: goalX,
            y: prev.y + (sim.pos.y - prev.y) * alpha,
            z: prev.z + (sim.pos.z - prev.z) * alpha,
          },
          vel: { x: vx, y: testVy, z: vz },
          flightTime: Math.max(0.05, t - dt * (1 - alpha)),
        };
      }
    }
    return { hit: { ...sim.pos }, vel: { x: vx, y: testVy, z: vz }, flightTime: t };
  };

  // 8 fast deterministic iterations to lock exact top-90 corner placement while preserving the 1.2m outside initial aim
  let last = evalRollout(vy, spinY);
  for (let iter = 0; iter < 8; iter++) {
    const errY = targetY - last.hit.y;
    const errZ = targetZ - last.hit.z;
    vy = Math.max(1.5, Math.min(11.5, vy + errY / Math.max(0.18, last.flightTime)));
    // Increasing -spinY increases +Z inward bend (and vice versa)
    const dZperSpin = Math.max(0.004, 0.5 * MAGNUS_COEFF * last.vel.x * last.flightTime * last.flightTime);
    spinY = Math.max(-185, Math.min(185, spinY - (errZ / dZperSpin) * 0.9));
    last = evalRollout(vy, spinY);
  }

  return {
    initialVelocity: last.vel,
    spin: { x: 0, y: spinY, z: 0 },
    initialAimZAtGoal,
    predictedHit: last.hit,
    flightTime: last.flightTime,
  };
}
