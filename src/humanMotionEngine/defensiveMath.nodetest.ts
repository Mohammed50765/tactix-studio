import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveShoulderDuelImpact, resolveSlideTackleOutcome, resolveStandingTackleOutcome, ShoulderDuelActorInput } from './defensiveMath';

function athlete(
  id: string,
  team: 'home' | 'away',
  overrides: Partial<ShoulderDuelActorInput> = {}
): ShoulderDuelActorInput {
  return {
    id,
    team,
    x: team === 'home' ? 0 : 0.8,
    z: team === 'home' ? 0 : 0.3,
    vx: 0,
    vz: team === 'home' ? 5 : 4.2,
    speedMps: team === 'home' ? 5 : 4.2,
    ...overrides,
  };
}

test('parallel shoulder duel selects the lower-momentum runner and caps its nudge', () => {
  const result = resolveShoulderDuelImpact(
    athlete('carrier', 'home'),
    athlete('defender', 'away')
  );

  assert.equal(result.contact, true);
  assert.equal(result.loserId, 'defender');
  assert.ok(result.displacementM > 0 && result.displacementM <= 0.14);
  assert.ok(result.stumbleDurationSec >= 0.4 && result.stumbleDurationSec <= 0.7);
  assert.ok(Math.abs(Math.hypot(result.nudgeX, result.nudgeZ) - 1) < 1e-6);
  assert.ok(Number.isFinite(result.intensity));
});

test('shielding brace can change a close shoulder duel momentum winner', () => {
  const result = resolveShoulderDuelImpact(
    athlete('carrier', 'home', { speedMps: 4.2, vz: 4.2, isShielding: true }),
    athlete('defender', 'away', { speedMps: 4.23, vz: 4.23 })
  );

  assert.equal(result.contact, true);
  assert.equal(result.loserId, 'defender');
  assert.ok(result.intensity >= 0.15);
});

test('slide tackle connects with a committed forward slide inside extended reach', () => {
  const result = resolveSlideTackleOutcome({
    tacklerX: 0,
    tacklerZ: 0,
    tacklerVx: 0,
    tacklerVz: 3.8,
    tacklerHeadingDeg: 0,
    targetX: 0.15,
    targetZ: 1.3,
    targetVx: 0,
    targetVz: 0.2,
    targetHasBall: true,
    ballX: 0.15,
    ballZ: 1.3,
  });
  assert.equal(result.success, true);
  assert.equal(result.recoveryDurationSec, 0);
  assert.ok(result.distanceM <= 1.75);
  assert.ok(result.committedSpeedMps >= 2.8);
});

test('missed slide tackle enters longer 0.8–1.2s recovery instead of releasing ball contact', () => {
  const outOfReach = resolveSlideTackleOutcome({
    tacklerX: 0,
    tacklerZ: 0,
    tacklerVx: 0,
    tacklerVz: 3.6,
    tacklerHeadingDeg: 0,
    targetX: 0,
    targetZ: 2.4,
    targetVx: 0,
    targetVz: 0.3,
    targetHasBall: true,
    ballX: 0,
    ballZ: 2.4,
  });
  assert.equal(outOfReach.success, false);
  assert.ok(outOfReach.recoveryDurationSec >= 0.8 && outOfReach.recoveryDurationSec <= 1.2);

  const beaten = resolveSlideTackleOutcome({
    tacklerX: 0,
    tacklerZ: 0,
    tacklerVx: 0,
    tacklerVz: 3.2,
    tacklerHeadingDeg: 0,
    targetX: 0,
    targetZ: 1.0,
    targetVx: 0,
    targetVz: 4.5,
    targetHasBall: true,
    ballX: 0,
    ballZ: 1.0,
  });
  assert.equal(beaten.success, false);
  assert.ok(beaten.recoveryDurationSec >= 0.8 && beaten.recoveryDurationSec <= 1.2);
});

test('shoulder duel rejects stationary, non-parallel, same-team, distant and invalid pairs', () => {
  const carrier = athlete('carrier', 'home');
  assert.equal(resolveShoulderDuelImpact(
    carrier,
    athlete('slow', 'away', { vx: 0, vz: 0.5, speedMps: 0.5 })
  ).contact, false);
  assert.equal(resolveShoulderDuelImpact(
    carrier,
    athlete('crossing', 'away', { x: 0.8, z: 0.3, vx: 4.2, vz: 0, speedMps: 4.2 })
  ).contact, false);
  assert.equal(resolveShoulderDuelImpact(
    carrier,
    athlete('teammate', 'home')
  ).contact, false);
  assert.equal(resolveShoulderDuelImpact(
    carrier,
    athlete('distant', 'away', { x: 2, z: 0.3 })
  ).contact, false);
  assert.equal(resolveShoulderDuelImpact(
    carrier,
    athlete('invalid', 'away', { vx: Number.NaN })
  ).contact, false);
});

test('standing tackle succeeds only inside the reach and facing window with closing momentum', () => {
  const clean = resolveStandingTackleOutcome({
    tacklerX: 0,
    tacklerZ: 0,
    tacklerVx: 0,
    tacklerVz: 2.2,
    tacklerHeadingDeg: 0,
    targetX: 0.05,
    targetZ: 0.92,
    targetVx: 0,
    targetVz: 0.15,
    targetHasBall: true,
    ballX: 0.05,
    ballZ: 0.92,
  });
  assert.equal(clean.success, true);
  assert.equal(clean.recoveryDurationSec, 0);
  assert.ok(clean.distanceM <= 1.35);
  assert.ok(clean.facingErrorDeg < 68);

  const turnedAway = resolveStandingTackleOutcome({
    tacklerX: 0, tacklerZ: 0, tacklerVx: 0, tacklerVz: 2,
    tacklerHeadingDeg: 180,
    targetX: 0, targetZ: 0.8, targetVx: 0, targetVz: 0.2,
    targetHasBall: true, ballX: 0, ballZ: 0.8,
  });
  assert.equal(turnedAway.success, false);
  assert.equal(turnedAway.recoveryDurationSec, 0.42);

  const outOfReach = resolveStandingTackleOutcome({
    tacklerX: 0, tacklerZ: 0, tacklerVx: 0, tacklerVz: 1,
    tacklerHeadingDeg: 0,
    targetX: 0, targetZ: 2.2, targetVx: 0, targetVz: 0.2,
    targetHasBall: true, ballX: 0, ballZ: 2.2,
  });
  assert.equal(outOfReach.success, false);
  assert.equal(outOfReach.recoveryDurationSec, 0.42);
});

test('standing tackle misses when target is accelerating away and loose-ball tackle uses tighter reach', () => {
  const acceleratingAway = resolveStandingTackleOutcome({
    tacklerX: 0, tacklerZ: 0, tacklerVx: 0, tacklerVz: 1,
    tacklerHeadingDeg: 0,
    targetX: 0, targetZ: 1.1, targetVx: 0, targetVz: 4.0,
    targetHasBall: true, ballX: 0, ballZ: 1.1,
  });
  assert.equal(acceleratingAway.success, false);
  assert.ok(acceleratingAway.closingSpeedMps < -0.25);

  const looseBallOutsideReach = resolveStandingTackleOutcome({
    tacklerX: 0, tacklerZ: 0, tacklerVx: 0, tacklerVz: 2,
    tacklerHeadingDeg: 0,
    targetX: 0, targetZ: 1.1, targetVx: 0, targetVz: 0,
    targetHasBall: false, ballX: 0, ballZ: 1.1,
  });
  assert.equal(looseBallOutsideReach.success, false);
});

test('equal-momentum parallel contact does not assign an arbitrary loser', () => {
  const result = resolveShoulderDuelImpact(
    athlete('a', 'home', { vz: 4.2, speedMps: 4.2 }),
    athlete('b', 'away', { vz: 4.2, speedMps: 4.2 })
  );

  assert.equal(result.contact, true);
  assert.equal(result.loserId, null);
  assert.equal(result.displacementM, 0);
  assert.equal(result.stumbleDurationSec, 0);
});
