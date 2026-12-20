import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFootPlantYawCorrectionDeg,
  createInitialFootLockState,
  updateFootContactLockState,
} from './footIkMath';

const ankle = { x: 0.1, y: 0.088, z: -0.2 };
const hip = { x: 0, y: 0.96, z: 0 };

test('stance lock captures and preserves the boot world yaw through a full body pivot', () => {
  const planted = updateFootContactLockState({
    prev: createInitialFootLockState(),
    currentAnklePos: ankle,
    hipPos: hip,
    groundY: 0,
    soleOffsetM: 0.088,
    maxLegReachM: 1.8,
    dtSec: 1 / 60,
    actorSpeedMps: 0.4,
    plantYawDeg: 37,
    maxPinDriftM: 0.02,
  });

  assert.equal(planted.next.locked, true);
  assert.equal(planted.next.lockYawDeg, 37);

  let lock = planted.next;
  // Body rotates through 90°, 180°, then 360°, but the pinned foot's yaw anchor stays unchanged.
  for (const bodyYaw of [127, 217, 397]) {
    const next = updateFootContactLockState({
      prev: lock,
      currentAnklePos: ankle,
      hipPos: { x: 0.02, y: 0.96, z: -0.01 },
      groundY: 0,
      soleOffsetM: 0.088,
      maxLegReachM: 1.8,
      dtSec: 1 / 60,
      actorSpeedMps: 0.4,
      plantYawDeg: bodyYaw,
      maxPinDriftM: 0.02,
    });
    lock = next.next;
    assert.equal(lock.locked, true);
    assert.equal(lock.lockYawDeg, 37);
    assert.ok(Number.isFinite(lock.lockYawDeg));
  }
});

test('sharp-pivot stance pin releases after more than 2cm of horizontal foot drift', () => {
  const planted = updateFootContactLockState({
    prev: createInitialFootLockState(),
    currentAnklePos: ankle,
    hipPos: hip,
    groundY: 0,
    soleOffsetM: 0.088,
    maxLegReachM: 1.8,
    dtSec: 1 / 60,
    actorSpeedMps: 0.4,
    plantYawDeg: -25,
    maxPinDriftM: 0.02,
  });
  assert.equal(planted.next.locked, true);

  const stillPinned = updateFootContactLockState({
    prev: planted.next,
    currentAnklePos: { x: ankle.x + 0.019, y: ankle.y, z: ankle.z },
    hipPos: hip,
    groundY: 0,
    soleOffsetM: 0.088,
    maxLegReachM: 1.8,
    dtSec: 1 / 60,
    actorSpeedMps: 0.4,
    plantYawDeg: -25,
    maxPinDriftM: 0.02,
  });
  assert.equal(stillPinned.next.locked, true);

  const released = updateFootContactLockState({
    prev: stillPinned.next,
    currentAnklePos: { x: ankle.x + 0.021, y: ankle.y, z: ankle.z },
    hipPos: hip,
    groundY: 0,
    soleOffsetM: 0.088,
    maxLegReachM: 1.8,
    dtSec: 1 / 60,
    actorSpeedMps: 0.4,
    plantYawDeg: -25,
    maxPinDriftM: 0.02,
  });
  assert.equal(released.next.locked, false);
  assert.ok(released.next.lockWeight >= 0 && released.next.lockWeight <= 1);
});

test('world yaw correction uses the shortest angular path and never emits non-finite values', () => {
  assert.equal(computeFootPlantYawCorrectionDeg(359, 1), 2);
  assert.equal(computeFootPlantYawCorrectionDeg(1, 359), -2);
  assert.equal(computeFootPlantYawCorrectionDeg(37, 37), 0);
  assert.equal(computeFootPlantYawCorrectionDeg(Number.NaN, 30), 0);
  assert.equal(computeFootPlantYawCorrectionDeg(0, 90, 0.5), 45);
  assert.ok(Number.isFinite(computeFootPlantYawCorrectionDeg(0, 180)));
});
