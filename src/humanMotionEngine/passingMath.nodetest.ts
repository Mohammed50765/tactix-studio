import assert from 'node:assert/strict';
import test from 'node:test';
import { computePassAccuracy, solveBallisticPass, solveGoalShot } from './passingMath';

test('pass accuracy is deterministic and increases with pressure, angle error and weak foot', () => {
  const calm = computePassAccuracy({
    distanceM: 12,
    pressureDistanceM: 5,
    angleErrorDeg: 8,
    deterministicSeed: 7123,
  });
  const pressured = computePassAccuracy({
    distanceM: 12,
    pressureDistanceM: 1.1,
    angleErrorDeg: 8,
    deterministicSeed: 7123,
  });
  const weakFoot = computePassAccuracy({
    distanceM: 12,
    pressureDistanceM: 1.1,
    angleErrorDeg: 42,
    weakFoot: true,
    deterministicSeed: 7123,
  });

  assert.ok(pressured.errorMagnitudeM > calm.errorMagnitudeM);
  assert.ok(weakFoot.errorMagnitudeM > pressured.errorMagnitudeM);
  assert.deepEqual(weakFoot, computePassAccuracy({
    distanceM: 12,
    pressureDistanceM: 1.1,
    angleErrorDeg: 42,
    weakFoot: true,
    deterministicSeed: 7123,
  }));
});

test('scripted teaching passes remain perfectly accurate', () => {
  const accuracy = computePassAccuracy({
    distanceM: 30,
    pressureDistanceM: 0.4,
    angleErrorDeg: 110,
    weakFoot: true,
    deterministicSeed: 99,
    scripted: true,
  });
  assert.equal(accuracy.errorMagnitudeM, 0);
  assert.equal(accuracy.lateralErrorM, 0);
  assert.equal(accuracy.longitudinalErrorM, 0);
  assert.equal(accuracy.confidence, 1);
});

test('simulation accuracy changes the solved target deterministically without changing default scripted passes', () => {
  const base = {
    fromX: 0,
    fromZ: -4,
    targetX: 7,
    targetZ: 16,
    passLoftType: 'ground-medium' as const,
    explicitPowerMps: 16,
  };
  const scripted = solveBallisticPass(base);
  const simulated = solveBallisticPass({
    ...base,
    accuracy: {
      pressureDistanceM: 0.9,
      angleErrorDeg: 35,
      weakFoot: true,
      deterministicSeed: 1234,
      scripted: false,
    },
  });
  const repeated = solveBallisticPass({
    ...base,
    accuracy: {
      pressureDistanceM: 0.9,
      angleErrorDeg: 35,
      weakFoot: true,
      deterministicSeed: 1234,
      scripted: false,
    },
  });

  assert.equal(scripted.accuracyErrorM, 0);
  assert.ok(simulated.accuracyErrorM > 0);
  assert.deepEqual(simulated, repeated);
  assert.notDeepEqual(
    { x: simulated.targetX, z: simulated.targetZ },
    { x: scripted.targetX, z: scripted.targetZ }
  );
});


test('goal shot techniques produce deterministic power, placement, loft and curve profiles', () => {
  const base = {
    fromX: -4.2,
    fromZ: 8,
    shooterTeam: 'home' as const,
    targetX: 0.4,
  };
  const standard = solveGoalShot(base);
  const power = solveGoalShot({ ...base, shotType: 'power' });
  const finesse = solveGoalShot({ ...base, shotType: 'finesse' });
  const chip = solveGoalShot({ ...base, shotType: 'chip' });
  const volley = solveGoalShot({ ...base, shotType: 'volley' });
  const dipping = solveGoalShot({ ...base, shotType: 'dipping' });
  const penalty = solveGoalShot({ ...base, shotType: 'penalty' });
  const freeKick = solveGoalShot({ ...base, shotType: 'free-kick' });
  const weakFoot = solveGoalShot({ ...base, weakFoot: true });
  const weakFootRepeat = solveGoalShot({ ...base, weakFoot: true });

  assert.ok(power.powerMps > standard.powerMps);
  assert.ok(finesse.powerMps < standard.powerMps);
  assert.ok(Math.abs(finesse.curveSpin) >= 2.5);
  assert.ok(chip.loftMps > standard.loftMps);
  assert.ok(volley.loftMps > 0);
  assert.ok(dipping.loftMps > 0);
  assert.ok(penalty.powerMps < standard.powerMps);
  assert.ok(Math.abs(freeKick.curveSpin) >= 2.0);
  assert.ok(weakFoot.powerMps < standard.powerMps);
  assert.notEqual(weakFoot.targetX, standard.targetX);
  assert.deepEqual(weakFoot, weakFootRepeat);

  for (const shot of [power, finesse, chip, volley, dipping, penalty, freeKick, weakFoot]) {
    assert.ok(Number.isFinite(shot.powerMps));
    assert.ok(Number.isFinite(shot.loftMps));
    assert.ok(Number.isFinite(shot.curveSpin));
    assert.ok(shot.flightDurationSec > 0);
  }
});
