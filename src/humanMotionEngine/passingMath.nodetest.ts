import assert from 'node:assert/strict';
import test from 'node:test';
import { computePassAccuracy, isHalfVolleyContactHeight, solveBackheelPass, solveBallisticPass, solveGoalShot } from './passingMath';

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


test('backheel pass remains low, short and behind the passer across world headings', () => {
  const facingPositiveZ = solveBackheelPass({
    fromX: 0,
    fromZ: 0,
    headingDeg: 0,
    targetX: 0.4,
    targetZ: -2.8,
  });
  assert.ok(facingPositiveZ.targetZ < -0.5);
  assert.ok(facingPositiveZ.powerMps >= 6.5 && facingPositiveZ.powerMps <= 11.5);
  assert.ok(facingPositiveZ.loftMps <= 0.2);
  assert.ok(facingPositiveZ.flightDurationSec > 0.2 && facingPositiveZ.flightDurationSec < 0.9);

  // Heading 90° faces +X, so the backheel must be placed toward -X.
  const facingPositiveX = solveBackheelPass({
    fromX: 0,
    fromZ: 0,
    headingDeg: 90,
    targetX: -2.2,
    targetZ: 0.25,
  });
  assert.ok(facingPositiveX.targetX < -0.5);
  assert.ok(facingPositiveX.loftMps <= 0.2);
});

test('backheel pass rejects an ahead target and deterministically falls back into the rear hemisphere', () => {
  const input = {
    fromX: 1.5,
    fromZ: -2,
    headingDeg: 0,
    targetX: 1.5,
    targetZ: 5,
  };
  const first = solveBackheelPass(input);
  const second = solveBackheelPass(input);

  assert.deepEqual(first, second);
  assert.ok(first.targetZ < input.fromZ);
  assert.ok(first.powerMps <= 11.5);
  assert.ok(Math.abs(first.curveSpin) <= 8);
});

test('half-volley eligibility accepts a bouncing ball at contact height and rejects ground/high balls', () => {
  assert.equal(isHalfVolleyContactHeight(0.115), false);
  assert.equal(isHalfVolleyContactHeight(0.16), true);
  assert.equal(isHalfVolleyContactHeight(0.42), true);
  assert.equal(isHalfVolleyContactHeight(0.82), true);
  assert.equal(isHalfVolleyContactHeight(0.9), false);
  assert.equal(isHalfVolleyContactHeight(Number.NaN), false);
  assert.equal(isHalfVolleyContactHeight(Number.POSITIVE_INFINITY), false);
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
  const halfVolley = solveGoalShot({ ...base, shotType: 'half-volley' });
  const dipping = solveGoalShot({ ...base, shotType: 'dipping' });
  const penalty = solveGoalShot({ ...base, shotType: 'penalty' });
  const freeKick = solveGoalShot({ ...base, shotType: 'free-kick' });
  const weakFoot = solveGoalShot({ ...base, weakFoot: true });
  const weakFootRepeat = solveGoalShot({ ...base, weakFoot: true });

  assert.ok(power.powerMps > standard.powerMps);
  assert.ok(finesse.powerMps < standard.powerMps);
  assert.ok(Math.abs(finesse.curveSpin) >= 2.5);
  assert.ok(chip.targetY > standard.targetY);
  assert.ok(volley.loftMps > 0);
  assert.notEqual(halfVolley.targetY, volley.targetY);
  assert.ok(dipping.loftMps > 0);
  assert.ok(penalty.powerMps < standard.powerMps);
  assert.ok(Math.abs(freeKick.curveSpin) >= 2.0);
  assert.ok(weakFoot.powerMps < standard.powerMps);
  assert.notEqual(weakFoot.targetX, standard.targetX);
  assert.deepEqual(weakFoot, weakFootRepeat);

  for (const shot of [power, finesse, chip, volley, halfVolley, dipping, penalty, freeKick, weakFoot]) {
    assert.ok(Number.isFinite(shot.powerMps));
    assert.ok(Number.isFinite(shot.loftMps));
    assert.ok(Number.isFinite(shot.curveSpin));
    assert.ok(shot.flightDurationSec > 0);
  }
});
