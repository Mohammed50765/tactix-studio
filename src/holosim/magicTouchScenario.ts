import {
  BALL_RADIUS,
  GK_REACTION_DELAY_SEC,
  solveExtremeR2CurlerShot,
  solveGoalkeeperIntercept,
  stepAerodynamicShot,
} from './ballistics';
import { computeDynamicStrideLength } from './biomechanics';
import {
  CameraBeat,
  MagicTouchOverlayState,
  NetRippleEvent,
  PitchDimensions,
  PlayerFrameState,
  ScenarioFrame,
  StrikePoseInput,
  TelemetryFrame,
  Vec2,
  Vec3,
  WoodworkEvent,
} from './types';

export const MAGIC_TOUCH_DURATION_SEC = 30.0;
export const MAGIC_TOUCH_BALL_RADIUS_M = 0.14;

const NO_STRIKE: StrikePoseInput = { active: false, phase: 0, foot: 'right', power: 0 };

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

function smoothstep(u: number): number {
  const c = clamp(u, 0, 1);
  return c * c * (3 - 2 * c);
}

function lerpAngle(a: number, b: number, u: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * clamp(u, 0, 1);
}

interface Waypoint {
  t: number;
  x: number;
  z: number;
}

function samplePath(wps: Waypoint[], t: number): Vec2 {
  if (wps.length === 0) return { x: 0, z: 0 };
  if (t <= wps[0]!.t) return { x: wps[0]!.x, z: wps[0]!.z };
  for (let i = 0; i < wps.length - 1; i++) {
    const a = wps[i]!;
    const b = wps[i + 1]!;
    if (t <= b.t) {
      const span = Math.max(1e-5, b.t - a.t);
      const u = smoothstep((t - a.t) / span);
      return { x: lerp(a.x, b.x, u), z: lerp(a.z, b.z, u) };
    }
  }
  const last = wps[wps.length - 1]!;
  return { x: last.x, z: last.z };
}

interface KinematicsSample {
  pos: Vec3;
  vel: Vec3;
  accel: Vec3;
  speed: number;
  yaw: number;
  angularVelocity: number;
  stridePhase: number;
}

function buildKinematics(evalFn: (tp: number) => Vec2, t: number, defaultYaw: number): KinematicsSample {
  const eps = 0.04;
  const p = evalFn(t);
  const pPrev = evalFn(Math.max(0, t - eps));
  const pNext = evalFn(Math.min(MAGIC_TOUCH_DURATION_SEC, t + eps));
  const dtSpan = Math.max(1e-4, Math.min(MAGIC_TOUCH_DURATION_SEC, t + eps) - Math.max(0, t - eps));

  const vx = (pNext.x - pPrev.x) / dtSpan;
  const vz = (pNext.z - pPrev.z) / dtSpan;
  const speed = Math.hypot(vx, vz);

  const pPrev2 = evalFn(Math.max(0, t - eps * 2));
  const vPrevX = (p.x - pPrev2.x) / Math.max(1e-4, t - Math.max(0, t - eps * 2));
  const vPrevZ = (p.z - pPrev2.z) / Math.max(1e-4, t - Math.max(0, t - eps * 2));
  const ax = (vx - vPrevX) / eps;
  const az = (vz - vPrevZ) / eps;

  const yaw = speed > 0.25 ? Math.atan2(vz, vx) : defaultYaw;
  const prevSpeed = Math.hypot(vPrevX, vPrevZ);
  const prevYaw = prevSpeed > 0.25 ? Math.atan2(vPrevZ, vPrevX) : yaw;
  let dYaw = yaw - prevYaw;
  while (dYaw > Math.PI) dYaw -= Math.PI * 2;
  while (dYaw < -Math.PI) dYaw += Math.PI * 2;

  // Deterministic displacement-locked stride phase (zero foot sliding)
  const samples = Math.max(2, Math.min(60, Math.ceil(t / 0.12)));
  let stridePhase = 0;
  let last = evalFn(0);
  for (let i = 1; i <= samples; i++) {
    const ti = (t * i) / samples;
    const cur = evalFn(ti);
    const stepD = Math.hypot(cur.x - last.x, cur.z - last.z);
    const stepDt = Math.max(1e-4, t / samples);
    const stepSpd = stepD / stepDt;
    if (stepD > 1e-4) {
      stridePhase += (stepD / Math.max(0.5, computeDynamicStrideLength(stepSpd))) * Math.PI * 2;
    }
    last = cur;
  }

  return {
    pos: { x: p.x, y: 0, z: p.z },
    vel: { x: vx, y: 0, z: vz },
    accel: { x: ax, y: 0, z: az },
    speed,
    yaw,
    angularVelocity: clamp(dYaw / eps, -5, 5),
    stridePhase,
  };
}

function makeStrike(t: number, contactTime: number, foot: 'right' | 'left', power: number): StrikePoseInput {
  const dt = t - contactTime;
  if (dt < -0.28 || dt > 0.42) return NO_STRIKE;
  return {
    active: true,
    phase: clamp((dt + 0.28) / 0.7, 0, 1),
    foot,
    power,
  };
}

/**
 * Enforce strict minimum player-to-player horizontal separation (>= 0.85m)
 * while keeping all players grounded strictly at y = 0 (zero clipping!).
 */
function enforceCleanSeparation(players: PlayerFrameState[], minDist = 0.86): void {
  for (let iter = 0; iter < 3; iter++) {
    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const a = players[i]!;
        const b = players[j]!;
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const d = Math.hypot(dx, dz);
        if (d < minDist) {
          const nx = d > 1e-4 ? dx / d : 1;
          const nz = d > 1e-4 ? dz / d : 0;
          const push = (minDist - d) * 0.52;
          // Keep focal #10 anchored when separating against opponent so choreography stays razor exact
          if (a.id === 'u10') {
            b.position.x += nx * push * 1.95;
            b.position.z += nz * push * 1.95;
          } else if (b.id === 'u10') {
            a.position.x -= nx * push * 1.95;
            a.position.z -= nz * push * 1.95;
          } else {
            a.position.x -= nx * push;
            a.position.z -= nz * push;
            b.position.x += nx * push;
            b.position.z += nz * push;
          }
        }
      }
    }
  }
  for (const p of players) {
    p.position.y = 0;
  }
}

/**
 * Pure deterministic 30.0-second timeline evaluator for:
 * "اللمسة السحرية: الاستلام بنصف دوران (30 ثانية)" / "The Magic Half-Turn: 1-Touch Escape (30s)"
 *
 * Strictly deterministic for every t ∈ [0.0, 30.0] so live playback AND 9:16 video export
 * NEVER freeze, stall, or cut off early.
 *
 * 5-Beat Architecture:
 *  - Beat 1 (0.0s – 3.0s):  THE HOOK — tight pressure on #10 (0.9m), crimson flash, "غلط فادح! ⚠️"
 *  - Beat 2 (3.0s – 8.0s):  THE MISTAKE — zoom-in flat reception, #4 steals at 5.2s, Red X + danger ring, Error Buzzer
 *  - Beat 3 (8.0s – 18.0s): THE SOLUTION — 0.4s golden rewind → 130° half-turn 1-touch escape → #4 frozen statue + 2 emerald-gold lanes
 *  - Beat 4 (18.0s – 24.0s): THE RESULT — #10 drives & curls top-corner goal (impact at 22.0s + net ripple), "احترف اللعبة 👑"
 *  - Beat 5 (24.0s – 30.0s): CALL TO ACTION — celebratory orbit + golden halo + 0.55 vignette + pulsing Bookmark/Save CTA
 */
export function evaluateMagicTouchAtTime(rawTime: number, dims: PitchDimensions): ScenarioFrame {
  const t = clamp(rawTime, 0, MAGIC_TOUCH_DURATION_SEC);
  const sx = dims.length / 44;
  const sz = dims.width / 24;
  const goalX = dims.length / 2;
  const pt = (x: number, z: number): Vec2 => ({ x: x * sx, z: z * sz });

  // Key spatial anchors (6v6 44×24m scaled cleanly)
  const p8PassSpot = pt(-6.5, 2.6);
  const p10PinSpot = pt(2.0, 1.2);
  const p4PinSpot = pt(2.9, 1.2); // Exact 0.90m behind #10!
  const p10PocketSpot = pt(4.9, -1.65);
  const p10DriveMid = pt(10.6, -1.05);
  const p10ShotSpot = pt(13.8, -1.35);

  // Beat flags
  const inHook = t < 3.0;
  const inMistake = t >= 3.0 && t < 8.0;
  const inRewind = t >= 8.0 && t < 8.4;
  const inHalfTurn = t >= 8.4 && t < 11.5;
  const inFastSolution = t >= 11.5 && t < 18.0;
  const inResult = t >= 18.0 && t < 24.0;
  const inCta = t >= 24.0;

  // Player #10 path across all 30 seconds
  const u10Eval = (tp: number): Vec2 => {
    if (tp < 8.0) {
      // Beats 1 & 2: Pinned tightly, standing flat with back to goal, slight recoil after steal at 5.2s
      return samplePath(
        [
          { t: 0.0, ...p10PinSpot },
          { t: 5.2, ...p10PinSpot },
          { t: 6.4, ...pt(2.35, 1.45) },
          { t: 8.0, ...pt(2.55, 1.55) },
        ],
        tp,
      );
    }
    if (tp < 8.4) {
      // Rewind back to exact pin spot
      const u = smoothstep((tp - 8.0) / 0.4);
      return {
        x: lerp(pt(2.55, 1.55).x, p10PinSpot.x, u),
        z: lerp(pt(2.55, 1.55).z, p10PinSpot.z, u),
      };
    }
    // Beats 3, 4 & 5: Half-turn reception into open emerald pocket -> dynamic drive -> top-corner shot -> celebratory stance
    return samplePath(
      [
        { t: 8.4, ...p10PinSpot },
        { t: 9.3, ...pt(2.3, 0.85) }, // Checks shoulder & opens body
        { t: 10.6, ...p10PocketSpot }, // 1-touch back-foot escape into emerald pocket
        { t: 11.5, ...pt(5.8, -1.65) },
        { t: 14.8, ...pt(8.8, -1.35) },
        { t: 18.0, ...p10DriveMid },
        { t: 21.15, ...p10ShotSpot }, // Strike spot!
        { t: 22.4, ...pt(14.8, -1.1) }, // Follow-through stride
        { t: 24.0, ...pt(15.1, -0.95) },
        { t: 30.0, ...pt(15.1, -0.95) },
      ],
      tp,
    );
  };

  // Crimson Defender #4 path:
  // Beat 1: 0.90m tight pressure behind #10
  // Beat 2: Steps cleanly around #10's side (0.95m clearance) -> steals at 5.2s -> drives away
  // Beat 3: Rewinds -> gets beaten by half-turn -> FREEZES like a statue from 11.5s to 18.0s+!
  const d4Eval = (tp: number): Vec2 => {
    if (tp < 8.0) {
      return samplePath(
        [
          { t: 0.0, ...p4PinSpot },
          { t: 3.2, ...p4PinSpot },
          { t: 4.4, ...pt(2.45, 0.25) }, // Clean step around #10's side (0.95m lateral clearance)
          { t: 5.2, ...pt(1.35, 0.45) }, // Clean interception right in front of #10!
          { t: 6.5, ...pt(-1.8, -0.4) }, // Dribbles away cleanly after steal
          { t: 8.0, ...pt(-4.6, -0.9) },
        ],
        tp,
      );
    }
    if (tp < 8.4) {
      const u = smoothstep((tp - 8.0) / 0.4);
      return {
        x: lerp(pt(-4.6, -0.9).x, p4PinSpot.x, u),
        z: lerp(pt(-4.6, -0.9).z, p4PinSpot.z, u),
      };
    }
    // Lunges at 9.5s -> completely frozen like a statue from 11.5s to 18.0s!
    return samplePath(
      [
        { t: 8.4, ...p4PinSpot },
        { t: 9.6, ...pt(2.65, 1.55) }, // Bites toward #10's old hip
        { t: 10.8, ...pt(2.85, 2.25) }, // Overcommitted wrong way!
        { t: 11.5, ...pt(2.95, 2.45) }, // FROZEN STATUE LOCK!
        { t: 18.0, ...pt(2.95, 2.45) }, // Strictly immobile statue 11.5s..18.0s
        { t: 21.5, ...pt(5.8, 2.2) }, // Late despair jog
        { t: 30.0, ...pt(6.2, 2.1) },
      ],
      tp,
    );
  };

  // Teammates (6v6: #8 passer, #9 striker, #7 weak-side winger, #2 trailing defender, GK #1)
  const u8Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...p8PassSpot },
        { t: 8.0, ...pt(-5.2, 2.4) },
        { t: 8.4, ...p8PassSpot },
        { t: 18.0, ...pt(-1.5, 2.2) },
        { t: 30.0, ...pt(1.5, 2.0) },
      ],
      tp,
    );

  const u9Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...pt(11.4, 3.8) },
        { t: 8.0, ...pt(11.4, 3.8) },
        { t: 11.5, ...pt(11.8, 3.6) },
        { t: 15.0, ...pt(14.8, 3.2) }, // Dynamic diagonal run opening Lane 1!
        { t: 18.0, ...pt(16.4, 3.1) },
        { t: 24.0, ...pt(17.2, 3.4) },
        { t: 30.0, ...pt(17.2, 3.4) },
      ],
      tp,
    );

  const u7Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...pt(6.2, -7.8) },
        { t: 11.5, ...pt(7.2, -7.6) },
        { t: 18.0, ...pt(13.2, -6.9) },
        { t: 24.0, ...pt(15.4, -5.8) },
        { t: 30.0, ...pt(15.4, -5.8) },
      ],
      tp,
    );

  const u2Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...pt(-11.5, -2.5) },
        { t: 18.0, ...pt(-8.2, -1.8) },
        { t: 30.0, ...pt(-7.0, -1.6) },
      ],
      tp,
    );

  // Opponents (6v6: #4 primary presser, #5 CB covering #9, #6 midfield trailer, #2 LB on #7, #9 high forward, GK #1)
  const d5Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...pt(12.2, 1.8) },
        { t: 11.5, ...pt(12.6, 2.2) },
        { t: 16.0, ...pt(15.2, 4.4) }, // Drawn wide by #9's run -> opens Shooting Corridor (Lane 2)!
        { t: 21.0, ...pt(16.6, 4.8) },
        { t: 30.0, ...pt(16.8, 4.8) },
      ],
      tp,
    );

  const d6Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...pt(1.5, -5.6) },
        { t: 8.4, ...pt(1.8, -5.2) },
        { t: 14.5, ...pt(5.5, -5.0) },
        { t: 21.0, ...pt(9.2, -4.6) },
        { t: 30.0, ...pt(10.0, -4.4) },
      ],
      tp,
    );

  const d2Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...pt(9.6, -6.4) },
        { t: 14.5, ...pt(12.8, -6.2) },
        { t: 21.0, ...pt(15.2, -5.4) },
        { t: 30.0, ...pt(15.5, -5.2) },
      ],
      tp,
    );

  const d9Eval = (tp: number): Vec2 =>
    samplePath(
      [
        { t: 0.0, ...pt(-7.2, -3.6) },
        { t: 18.0, ...pt(-4.8, -3.2) },
        { t: 30.0, ...pt(-4.2, -3.0) },
      ],
      tp,
    );

  const k10 = buildKinematics(u10Eval, t, Math.PI);
  const k8 = buildKinematics(u8Eval, t, 0);
  const k9 = buildKinematics(u9Eval, t, 0);
  const k7 = buildKinematics(u7Eval, t, 0);
  const k2 = buildKinematics(u2Eval, t, 0);
  const kd4 = buildKinematics(d4Eval, t, Math.PI);
  const kd5 = buildKinematics(d5Eval, t, Math.PI);
  const kd6 = buildKinematics(d6Eval, t, Math.PI);
  const kd2 = buildKinematics(d2Eval, t, Math.PI);
  const kd9 = buildKinematics(d9Eval, t, 0);

  // #10 body orientation (yaw):
  // Beats 1 & 2 (0..8s): Strictly back-to-goal (Math.PI)!
  // Beat 3 (8.4..11.5s): 130° half-turn opening smoothly into attacking goal direction!
  let u10Yaw = Math.PI;
  if (t < 8.4) {
    u10Yaw = Math.PI;
  } else if (t < 9.4) {
    // Opens hip ~55° while scanning over shoulder
    u10Yaw = lerpAngle(Math.PI, Math.PI - (58 * Math.PI) / 180, smoothstep((t - 8.4) / 1.0));
  } else if (t < 10.6) {
    // Full 130° Magic Half-Turn completing into open emerald pocket!
    u10Yaw = lerpAngle(
      Math.PI - (58 * Math.PI) / 180,
      Math.PI - (155 * Math.PI) / 180,
      smoothstep((t - 9.4) / 1.2),
    );
  } else if (t < 11.6) {
    u10Yaw = lerpAngle(Math.PI - (155 * Math.PI) / 180, -0.08, smoothstep((t - 10.6) / 1.0));
  } else if (t < 21.15) {
    u10Yaw = Math.atan2(0.4 - k10.pos.z, Math.max(1.0, goalX - k10.pos.x));
  } else {
    u10Yaw = Math.atan2(dims.goalWidth * 0.38 - k10.pos.z, Math.max(1.0, goalX - k10.pos.x));
  }

  // Shoulder scan right before half-turn (8.4..9.4s)
  const u10ScanYaw =
    t >= 8.4 && t <= 9.5
      ? Math.sin(((t - 8.4) / 1.1) * Math.PI) * (-(62 * Math.PI) / 180)
      : 0;

  // Far-shoulder shielding roll during half-turn reception (8.9..10.4s)
  const u10FeintRoll =
    t >= 8.9 && t <= 10.5
      ? Math.sin(((t - 8.9) / 1.6) * Math.PI) * ((20 * Math.PI) / 180)
      : 0;

  // Ball physics, GK state, net ripple & sound cues across all 5 beats
  let ballPos: Vec3 = { x: p8PassSpot.x, y: MAGIC_TOUCH_BALL_RADIUS_M, z: p8PassSpot.z };
  let ballVel: Vec3 = { x: 0, y: 0, z: 0 };
  let ballSpin: Vec3 = { x: 0, y: 0, z: 0 };
  let ballInFlight = false;
  let ballAura: 'cyan' | 'green' | 'gold' | 'red' = 'gold';
  let trailPoints: Vec3[] = [];
  let u8Strike = NO_STRIKE;
  let u10Strike = NO_STRIKE;
  let gkPos: Vec3 = { x: goalX - 0.9, y: 0, z: -0.28 };
  let gkDiveDir = 0;
  let gkDiveProgress = 0;
  let gkIsKBlock = false;
  let netRipple: NetRippleEvent | null = null;
  const woodwork: WoodworkEvent | null = null;
  let calloutBadge: ScenarioFrame['calloutBadge'] = null;
  let soundCue: ScenarioFrame['soundCue'] = 'none';

  // Exact SFX sync windows
  if (t >= 0.08 && t <= 0.22) soundCue = 'alert_hit';
  else if (t >= 5.18 && t <= 5.32) soundCue = 'error_buzzer';
  else if (t >= 7.98 && t <= 8.15) soundCue = 'rewind_zip';
  else if (t >= 9.48 && t <= 9.64) soundCue = 'swoosh';
  else if (t >= 11.98 && t <= 12.14) soundCue = 'swoosh';
  else if (t >= 14.48 && t <= 14.64) soundCue = 'swoosh';
  else if (t >= 21.14 && t <= 21.28) soundCue = 'strike';
  else if (t >= 21.98 && t <= 22.14) soundCue = 'net';
  else if (t >= 24.18 && t <= 24.34) soundCue = 'cta_chime';

  // Beat 1 & Beat 2 Ball: Pass from #8 -> arrives at #10's heels at 4.35s -> stolen by #4 at 5.2s
  if (t < 4.35) {
    // Pass leaves #8 at t = 0.6s and travels steadily toward #10's heels
    u8Strike = makeStrike(t, 0.6, 'right', 0.72);
    const u = clamp((t - 0.6) / 3.75, 0, 1);
    const eased = 1 - Math.pow(1 - u, 1.25);
    const startX = p8PassSpot.x + 0.35;
    const startZ = p8PassSpot.z - 0.12;
    const endX = p10PinSpot.x - 0.32;
    const endZ = p10PinSpot.z;
    ballPos = {
      x: lerp(startX, endX, eased),
      y: MAGIC_TOUCH_BALL_RADIUS_M,
      z: lerp(startZ, endZ, eased),
    };
    ballVel = t >= 0.6 ? { x: (endX - startX) / 3.75, y: 0, z: (endZ - startZ) / 3.75 } : { x: 0, y: 0, z: 0 };
    ballAura = t >= 3.0 ? 'red' : 'gold';
  } else if (t < 5.2) {
    // Ball hits #10's flat back-to-goal foot and pops slightly loose in front of #10
    const u = (t - 4.35) / 0.85;
    ballPos = {
      x: lerp(p10PinSpot.x - 0.32, pt(1.45, 0.72).x, smoothstep(u)),
      y: MAGIC_TOUCH_BALL_RADIUS_M,
      z: lerp(p10PinSpot.z, pt(1.45, 0.72).z, smoothstep(u)),
    };
    ballVel = { x: -0.65, y: 0, z: -0.55 };
    ballAura = 'red';
  } else if (t < 8.0) {
    // Stolen cleanly by crimson #4! Ball glued to #4's feet as he breaks away
    ballPos = {
      x: kd4.pos.x - 0.34,
      y: MAGIC_TOUCH_BALL_RADIUS_M,
      z: kd4.pos.z - 0.1,
    };
    ballVel = { x: kd4.vel.x, y: 0, z: kd4.vel.z };
    ballAura = 'red';
  } else if (t < 8.4) {
    // Quick 0.4s golden rewind resetting the ball back to #8
    const u = smoothstep((t - 8.0) / 0.4);
    ballPos = {
      x: lerp(pt(-4.9, -1.0).x, p8PassSpot.x + 0.35, u),
      y: MAGIC_TOUCH_BALL_RADIUS_M,
      z: lerp(pt(-4.9, -1.0).z, p8PassSpot.z - 0.12, u),
    };
    ballVel = { x: 0, y: 0, z: 0 };
    ballAura = 'gold';
  } else if (t < 9.5) {
    // Beat 3 Pass: crisp pass from #8 arriving right onto #10's open back foot at t = 9.5s!
    u8Strike = makeStrike(t, 8.45, 'right', 0.82);
    const u = clamp((t - 8.45) / 1.05, 0, 1);
    const startX = p8PassSpot.x + 0.35;
    const startZ = p8PassSpot.z - 0.12;
    const endX = pt(2.25, 0.65).x;
    const endZ = pt(2.25, 0.65).z;
    ballPos = {
      x: lerp(startX, endX, u),
      y: MAGIC_TOUCH_BALL_RADIUS_M,
      z: lerp(startZ, endZ, u),
    };
    ballVel = { x: (endX - startX) / 1.05, y: 0, z: (endZ - startZ) / 1.05 };
    ballAura = 'green';
  } else if (t < 10.6) {
    // 1-Touch Back-Foot Magic Half-Turn Reception gliding cleanly into the emerald pocket!
    u10Strike = makeStrike(t, 9.5, 'right', 0.45);
    const u = smoothstep((t - 9.5) / 1.1);
    ballPos = {
      x: lerp(pt(2.25, 0.65).x, p10PocketSpot.x + 0.28, u),
      y: MAGIC_TOUCH_BALL_RADIUS_M,
      z: lerp(pt(2.25, 0.65).z, p10PocketSpot.z - 0.08, u),
    };
    ballVel = { x: 3.1, y: 0, z: -2.1 };
    ballAura = 'green';
    for (let i = 0; i <= 10; i++) {
      const su = (i / 10) * u;
      trailPoints.push({
        x: lerp(pt(2.25, 0.65).x, p10PocketSpot.x + 0.28, su),
        y: 0.05,
        z: lerp(pt(2.25, 0.65).z, p10PocketSpot.z - 0.08, su),
      });
    }
  } else if (t < 21.15) {
    // Confident grounded drive forward from pocket -> attacking box edge
    const touchWave = 0.26 + Math.sin(k10.stridePhase * 1.1) * 0.05;
    ballPos = {
      x: k10.pos.x + Math.cos(u10Yaw) * touchWave,
      y: MAGIC_TOUCH_BALL_RADIUS_M,
      z: k10.pos.z + Math.sin(u10Yaw) * touchWave,
    };
    ballVel = { x: k10.vel.x, y: 0, z: k10.vel.z };
    ballAura = t >= 18.0 ? 'gold' : 'green';
    if (t >= 20.85) {
      u10Strike = { ...makeStrike(t, 21.15, 'right', 0.96), style: 'r2_curler' };
    }
  } else {
    // Beat 4 & 5: Curling clinical top-right corner finish (impact + net ripple at 22.0s!)
    const shotTime = 21.15;
    u10Strike = { ...makeStrike(t, shotTime, 'right', 0.96), style: 'r2_curler' };
    const shotOrigin: Vec3 = { x: p10ShotSpot.x + 0.34, y: MAGIC_TOUCH_BALL_RADIUS_M, z: p10ShotSpot.z + 0.08 };
    const r2 = solveExtremeR2CurlerShot(shotOrigin, dims, {
      targetCorner: 'top_right',
      speedMps: 19.6, // Calibrated so flight time across ~8.2m hits top-right corner right at t = 22.0s!
      outsidePostMarginM: 0.85,
    });
    const gkStart: Vec3 = { x: goalX - 0.9, y: 0, z: -0.35 };
    const intercept = solveGoalkeeperIntercept(
      shotOrigin,
      r2.initialVelocity,
      r2.spin,
      gkStart,
      dims,
      4.3,
    );

    const elapsed = Math.min(3.5, t - shotTime);
    let sim = { pos: { ...shotOrigin }, vel: { ...r2.initialVelocity }, spin: { ...r2.spin } };
    const arc: Vec3[] = [{ ...shotOrigin }];
    const steps = Math.min(320, Math.floor(elapsed / 0.01));
    const netBackX = goalX + dims.goalDepth - 0.14;
    const halfNetW = dims.goalWidth / 2 - BALL_RADIUS - 0.04;
    const maxNetH = dims.goalHeight - BALL_RADIUS - 0.04;
    let trailFrozen = false;

    for (let i = 0; i < steps; i++) {
      const ct = (i + 1) * 0.01;
      sim = stepAerodynamicShot(sim, 0.01);
      if (ct >= intercept.ballArrivalTime) {
        if (sim.pos.x > netBackX) {
          sim.pos.x = netBackX;
          sim.vel.x = -Math.abs(sim.vel.x) * 0.12;
          sim.vel.y *= 0.24;
          sim.vel.z *= 0.22;
        }
        sim.pos.z = clamp(sim.pos.z, -halfNetW, halfNetW);
        sim.pos.y = clamp(sim.pos.y, MAGIC_TOUCH_BALL_RADIUS_M, maxNetH);
        if (!trailFrozen && sim.pos.x >= goalX + 0.45) {
          arc.push({ ...sim.pos });
          trailFrozen = true;
        }
      }
      if (!trailFrozen && i % 2 === 0) arc.push({ ...sim.pos });
    }
    if (!trailFrozen) arc.push({ ...sim.pos });

    ballPos = sim.pos;
    ballVel = sim.vel;
    ballSpin = r2.spin;
    ballInFlight = t < 23.2;
    ballAura = 'gold';
    trailPoints = t < 24.4 ? arc : [];

    // Full-stretch diving GK
    const diveStart = shotTime + GK_REACTION_DELAY_SEC;
    const diveDur = Math.max(0.32, intercept.gkReachTime - GK_REACTION_DELAY_SEC + 0.15);
    gkDiveDir = intercept.diveDir;
    gkDiveProgress = t > diveStart ? clamp((t - diveStart) / diveDur, 0, 1) : 0;
    gkIsKBlock = false;
    const slideDist = Math.min(Math.max(0.45, intercept.diveDistance - 0.18), dims.goalWidth * 0.4);
    gkPos = {
      x: gkStart.x,
      y: 0,
      z: gkStart.z + intercept.diveDir * slideDist * Math.sin(gkDiveProgress * Math.PI * 0.5),
    };

    // Goal impact & localized kinetic net ripple at ~22.0s!
    const impactTime = shotTime + intercept.ballArrivalTime;
    if (t >= impactTime) {
      calloutBadge = t < 24.0 ? 'goal' : null;
      const sinceNet = t - impactTime;
      if (sinceNet >= 0 && sinceNet <= 2.4) {
        netRipple = {
          active: true,
          goalSide: 'right',
          impactLocal: {
            x: 0,
            y: clamp(intercept.goalPlaneHit.y, 0.35, dims.goalHeight - 0.15),
            z: clamp(intercept.goalPlaneHit.z, -dims.goalWidth * 0.46, dims.goalWidth * 0.46),
          },
          strength: 1.0,
          timeSinceImpact: sinceNet,
        };
      }
    }
  }

  // Build tactical telemetry for Beat 3 (open emerald pocket + TWO glowing emerald-gold lanes!)
  const telemetry: TelemetryFrame = {
    visionCones: [],
    blindSpots: [],
    momentumVectors: [],
    tacticalArcs: [],
    impossibleLanes: [],
  };

  if (inHook || inMistake) {
    // Crimson defender #4 vision & pressure cone locked onto #10's back
    telemetry.visionCones.push({
      origin: { x: kd4.pos.x, z: kd4.pos.z },
      yaw: Math.atan2(k10.pos.z - kd4.pos.z, k10.pos.x - kd4.pos.x),
      fovRad: 0.92,
      range: 4.5 * sx,
      color: 'red',
      opacity: 0.25,
    });
  }

  if (t >= 8.6 && t <= 12.2) {
    // Open emerald pocket behind #4 illuminated for 1-touch back-foot reception
    telemetry.blindSpots.push({
      center: p10PocketSpot,
      radiusX: 2.35 * sx,
      radiusZ: 1.75 * sz,
      yaw: -0.25,
      opacity: 0.76,
      labelKey: 'blindSpot',
    });
  }

  if (inFastSolution) {
    // TWO glowing emerald-gold tactical lanes light up instantly ahead of #10!
    // Lane 1: Glowing emerald-gold passing lane to striker #9
    const passLanePts: Vec3[] = [];
    const laneProgress = smoothstep((t - 11.5) / 0.85);
    for (let i = 0; i <= 18; i++) {
      const u = (i / 18) * laneProgress;
      const mx = lerp(k10.pos.x + 0.4, k9.pos.x - 0.35, u);
      const mz = lerp(k10.pos.z + 0.15, k9.pos.z - 0.15, u) + Math.sin(u * Math.PI) * 0.65 * sz;
      passLanePts.push({ x: mx, y: 0.068, z: mz });
    }

    // Lane 2: Clear glowing emerald-gold shooting corridor straight toward goal
    const shootLanePts: Vec3[] = [];
    const goalTargetZ = dims.goalWidth * 0.34;
    for (let i = 0; i <= 18; i++) {
      const u = (i / 18) * laneProgress;
      const mx = lerp(k10.pos.x + 0.45, goalX - 0.3, u);
      const mz = lerp(k10.pos.z, goalTargetZ, u) - Math.sin(u * Math.PI) * 0.45 * sz;
      shootLanePts.push({ x: mx, y: 0.072, z: mz });
    }

    if (laneProgress > 0.08) {
      telemetry.impossibleLanes!.push(
        { points: passLanePts, widthM: 0.38, opacity: 0.90, pulsePhase: t * 4.2 },
        { points: shootLanePts, widthM: 0.44, opacity: 0.95, pulsePhase: t * 4.2 + 1.4 },
      );
    }
  }

  if (trailPoints.length > 2) {
    telemetry.tacticalArcs.push({
      points: trailPoints,
      color: t >= 21.0 ? 'gold' : 'green',
      opacity: 0.92,
      tapered: true,
    });
  }

  // Assemble 6v6 players (strictly grounded at y = 0)
  const isRedXActive = t >= 5.2 && t < 8.0;
  const isDefenderFrozen = t >= 11.5 && t <= 18.0;

  const players: PlayerFrameState[] = [
    {
      id: 'u10',
      number: 10,
      team: 'user',
      isFocalYou: true,
      position: { ...k10.pos },
      velocity: inRewind ? { x: 0, y: 0, z: 0 } : k10.vel,
      acceleration: k10.accel,
      yaw: u10Yaw,
      angularVelocity: k10.angularVelocity,
      speed: inRewind || inCta ? 0 : k10.speed,
      stridePhase: k10.stridePhase,
      scanYawOffset: u10ScanYaw,
      lookAtTarget: ballPos,
      strike: u10Strike,
      bodyFeintRoll: u10FeintRoll,
      highlightGold: inCta || (t >= 20.8 && t < 24.0),
      dangerRing: isRedXActive,
      badgeKey: isRedXActive ? 'red_x' : null,
      kineticTurnActive: (t >= 9.1 && t <= 11.2) || inCta,
      burstAccel: t >= 10.2 && t <= 20.8,
    },
    {
      id: 'u8',
      number: 8,
      team: 'user',
      position: { ...k8.pos },
      velocity: k8.vel,
      acceleration: k8.accel,
      yaw: 0,
      angularVelocity: 0,
      speed: inRewind ? 0 : k8.speed,
      stridePhase: k8.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: u8Strike,
      bodyFeintRoll: 0,
    },
    {
      id: 'u9',
      number: 9,
      team: 'user',
      position: { ...k9.pos },
      velocity: k9.vel,
      acceleration: k9.accel,
      yaw: -0.25,
      angularVelocity: 0,
      speed: inRewind ? 0 : k9.speed,
      stridePhase: k9.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
      isOpenTarget: inFastSolution,
    },
    {
      id: 'u7',
      number: 7,
      team: 'user',
      position: { ...k7.pos },
      velocity: k7.vel,
      acceleration: k7.accel,
      yaw: 0.15,
      angularVelocity: 0,
      speed: inRewind ? 0 : k7.speed,
      stridePhase: k7.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'u2',
      number: 2,
      team: 'user',
      position: { ...k2.pos },
      velocity: k2.vel,
      acceleration: k2.accel,
      yaw: 0,
      angularVelocity: 0,
      speed: inRewind ? 0 : k2.speed,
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
      position: { x: -goalX + 1.1, y: 0, z: 0 },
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
    // Crimson Defender #4 (0.9m behind -> steals at 5.2s -> frozen statue at 11.5..18.0s!)
    {
      id: 'd4',
      number: 4,
      team: 'opponent',
      position: { ...kd4.pos },
      velocity: isDefenderFrozen || inRewind ? { x: 0, y: 0, z: 0 } : kd4.vel,
      acceleration: isDefenderFrozen ? { x: 0, y: 0, z: 0 } : kd4.accel,
      yaw: isDefenderFrozen
        ? Math.PI * 0.72
        : Math.atan2(k10.pos.z - kd4.pos.z, k10.pos.x - kd4.pos.x),
      angularVelocity: isDefenderFrozen ? 0 : kd4.angularVelocity,
      speed: isDefenderFrozen || inRewind ? 0 : kd4.speed,
      stridePhase: kd4.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
      badgeKey: isDefenderFrozen ? 'statue' : inHook ? 'press' : null,
    },
    {
      id: 'd5',
      number: 5,
      team: 'opponent',
      position: { ...kd5.pos },
      velocity: kd5.vel,
      acceleration: kd5.accel,
      yaw: Math.PI,
      angularVelocity: 0,
      speed: inRewind ? 0 : kd5.speed,
      stridePhase: kd5.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: k9.pos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'd6',
      number: 6,
      team: 'opponent',
      position: { ...kd6.pos },
      velocity: kd6.vel,
      acceleration: kd6.accel,
      yaw: Math.PI * 0.65,
      angularVelocity: 0,
      speed: inRewind ? 0 : kd6.speed,
      stridePhase: kd6.stridePhase,
      scanYawOffset: 0,
      lookAtTarget: ballPos,
      strike: NO_STRIKE,
      bodyFeintRoll: 0,
    },
    {
      id: 'd2',
      number: 2,
      team: 'opponent',
      position: { ...kd2.pos },
      velocity: kd2.vel,
      acceleration: kd2.accel,
      yaw: Math.PI,
      angularVelocity: 0,
      speed: inRewind ? 0 : kd2.speed,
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
      position: { ...kd9.pos },
      velocity: kd9.vel,
      acceleration: kd9.accel,
      yaw: 0,
      angularVelocity: 0,
      speed: inRewind ? 0 : kd9.speed,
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

  // Guarantee zero player-inside-player clipping everywhere on the 30.0s timeline
  enforceCleanSeparation(players, 0.86);

  // Cinematic 5-Beat Camera Choreography (vertical Reels 9:16 + 16:9 friendly!)
  let autoCamera: CameraBeat;
  if (inHook) {
    // Tight dramatic angle on #10 pinned from behind by #4
    const u = smoothstep(t / 3.0);
    autoCamera = {
      mode: 'closeup',
      focalPlayerId: 'u10',
      customPos: {
        x: k10.pos.x - lerp(4.8, 3.8, u),
        y: lerp(2.8, 2.35, u),
        z: k10.pos.z + lerp(4.2, 3.3, u),
      },
      customLookAt: { x: k10.pos.x + 0.4, y: 1.05, z: k10.pos.z },
      customFovDeg: 48,
    };
  } else if (inMistake) {
    // Smooth Camera Zoom-In on #10 flat with back to goal -> cleanly frames #10 danger ring, Red X, and #4 steal above dock
    const u = smoothstep((t - 3.0) / 3.0);
    autoCamera = {
      mode: 'closeup',
      focalPlayerId: 'u10',
      customPos: {
        x: k10.pos.x - lerp(4.9, 4.4, u),
        y: lerp(2.75, 2.55, u),
        z: k10.pos.z + lerp(4.8, 4.6, u),
      },
      customLookAt: { x: k10.pos.x - 0.55, y: 0.92, z: k10.pos.z - 0.1 },
      customFovDeg: lerp(48, 45, u),
    };
  } else if (inRewind || inHalfTurn) {
    // Smooth zoom onto 1-touch back-foot reception & 130° half-turn into emerald pocket
    const u = smoothstep((t - 8.4) / 3.1);
    autoCamera = {
      mode: 'closeup',
      focalPlayerId: 'u10',
      customPos: {
        x: k10.pos.x - lerp(4.0, 4.6, u),
        y: lerp(3.2, 2.7, u),
        z: k10.pos.z + lerp(4.4, 3.8, u),
      },
      customLookAt: { x: k10.pos.x + 1.0, y: 0.72, z: k10.pos.z - 0.35 },
      customFovDeg: 46,
    };
  } else if (inFastSolution) {
    // Elevated dynamic tactical angle framing frozen #4 statue (🧊) AND #10 AND both glowing emerald-gold lanes + goal!
    const u = smoothstep((t - 11.5) / 6.5);
    autoCamera = {
      mode: 'broadcast',
      focalPlayerId: 'u10',
      customPos: {
        x: lerp(kd4.pos.x - 8.4, kd4.pos.x - 7.4, u),
        y: lerp(9.2, 8.2, u),
        z: lerp(9.6, 8.4, u),
      },
      customLookAt: { x: lerp(k10.pos.x + 2.6, k10.pos.x + 4.0, u), y: 0.65, z: 0.6 },
      customFovDeg: 50,
    };
  } else if (inResult) {
    // Smooth tracking behind #10 -> dramatic curling finish into the top-right corner!
    const u = smoothstep((t - 18.0) / 6.0);
    const camX = t < 21.15 ? k10.pos.x - 5.2 : lerp(p10ShotSpot.x - 4.4, p10ShotSpot.x - 1.2, smoothstep((t - 21.15) / 2.4));
    const camZ = t < 21.15 ? k10.pos.z - 2.2 : lerp(p10ShotSpot.z - 2.4, p10ShotSpot.z - 1.5, smoothstep((t - 21.15) / 2.4));
    const lookX = t < 21.15 ? k10.pos.x + 6.5 : lerp(goalX - 1.2, goalX + 0.2, smoothstep((t - 21.15) / 1.2));
    const lookY = t < 21.15 ? 0.95 : lerp(1.15, 1.45, smoothstep((t - 21.15) / 1.2));
    const lookZ = t < 21.15 ? 0.35 : lerp(ballPos.z * 0.7, dims.goalWidth * 0.32, smoothstep((t - 21.15) / 1.2));
    autoCamera = {
      mode: 'closeup',
      focalPlayerId: 'u10',
      customPos: { x: camX, y: lerp(2.6, 2.05, u), z: camZ },
      customLookAt: { x: lookX, y: lookY, z: lookZ },
      customFovDeg: 47,
    };
  } else {
    // Beat 5 (24.0s – 30.0s): Smooth celebratory slow-orbit around #10 highlighted with golden halo
    const u = (t - 24.0) / 6.0;
    autoCamera = {
      mode: 'closeup',
      focalPlayerId: 'u10',
      orbit: {
        targetPlayerId: 'u10',
        degrees: 65,
        progress: u,
        radius: lerp(5.4, 4.4, smoothstep(u)),
        height: 2.35,
      },
      customFovDeg: 46,
    };
  }

  // Exact 5-Beat Cinematic Overlays (shared identically by live viewport AND 9:16 video exporter!)
  const magicOverlay: MagicTouchOverlayState = {
    edgeFlashRedOpacity: inHook ? 0.20 + 0.15 * (0.5 + 0.5 * Math.sin(t * 7.5)) : 0,
    rewindFlashGoldOpacity: inRewind ? Math.sin(((t - 8.0) / 0.4) * Math.PI) * 0.58 : 0,
    vignetteDarkOpacity: inCta ? smoothstep((t - 24.0) / 0.75) * 0.55 : 0,
    topBadgeTextAr: inHook
      ? 'غلط فادح! ⚠️'
      : inResult
        ? 'احترف اللعبة 👑'
        : undefined,
    topBadgeTextEn: inHook
      ? 'CRITICAL MISTAKE! ⚠️'
      : inResult
        ? 'MASTER THE GAME 👑'
        : undefined,
    topBadgeVariant: inHook ? 'danger' : inResult ? 'gold' : undefined,
    bottomCaptionAr: inMistake
      ? 'لا توقف بظهرك للخصم ❌'
      : t >= 8.4 && t < 13.5
        ? 'نص لفة + استلام بالمساحة الفاضية ⚡'
        : t >= 13.5 && t < 18.0
          ? 'المدافع صار تمثال... والمساحة مفتوحة!'
          : undefined,
    bottomCaptionEn: inMistake
      ? "DON'T STOP WITH YOUR BACK TO GOAL ❌"
      : t >= 8.4 && t < 13.5
        ? 'HALF-TURN + 1-TOUCH INTO OPEN SPACE ⚡'
        : t >= 13.5 && t < 18.0
          ? 'DEFENDER FROZEN LIKE A STATUE... WIDE OPEN!'
          : undefined,
    showRedXStamp: isRedXActive,
    showCtaSaveCard: inCta,
    ctaPulse: inCta ? 0.5 + 0.5 * Math.sin((t - 24.0) * 5.2) : 0,
  };

  const phaseLabelKey = inHook
    ? 's6_hook'
    : inMistake
      ? 's6_mistake'
      : t < 13.5
        ? 's6_halfturn'
        : t < 18.0
          ? 's6_statue'
          : inResult
            ? 's6_result'
            : 's6_cta';

  return {
    simTime: t,
    duration: MAGIC_TOUCH_DURATION_SEC,
    timeScaleOverride: null, // Strictly NEVER freezes timeline -> 0.0s -> 30.0s continuous deterministic playback!
    players,
    ball: {
      position: ballPos,
      velocity: ballVel,
      spin: ballSpin,
      rollQuatAxis: { x: 0, y: 0, z: -1 },
      rollAngleDelta: (Math.hypot(ballVel.x, ballVel.z) * 0.016) / MAGIC_TOUCH_BALL_RADIUS_M,
      auraMode: ballAura,
      inFlight: ballInFlight,
      trailPoints,
    },
    telemetry,
    autoCamera,
    countdown: null, // Strictly NO top circular timer!
    tunnelVisionIntensity: 0,
    netRipple,
    woodwork,
    calloutBadge,
    soundCue,
    phaseLabelKey,
    ballRadiusOverrideM: MAGIC_TOUCH_BALL_RADIUS_M,
    magicOverlay,
  };
}
