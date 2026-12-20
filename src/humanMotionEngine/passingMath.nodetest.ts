import assert from 'node:assert/strict';
import test from 'node:test';
import { computePassAccuracy, solveBallisticPass } from './passingMath';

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
