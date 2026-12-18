import assert from 'node:assert/strict';
import test from 'node:test';
import { computeFrameDeadlineMs, computeFrameDelayMs } from './frameCadence';

test('frame deadlines land on exact one-second boundaries at 30fps and 60fps', () => {
  assert.equal(computeFrameDeadlineMs(29, 30), 1_000);
  assert.equal(computeFrameDeadlineMs(59, 60), 1_000);
  assert.equal(computeFrameDeadlineMs(119, 60), 2_000);
  assert.equal(computeFrameDeadlineMs(-1, 30), 1_000 / 30);
  assert.equal(computeFrameDeadlineMs(Number.NaN, 60), 1_000 / 60);
});

test('frame delay is calculated from absolute deadlines and catches up without accumulating drift', () => {
  assert.ok(Math.abs(computeFrameDelayMs(500, 0, 60, 512.5) - (1_000 / 60 - 12.5)) < 1e-9);
  assert.equal(computeFrameDelayMs(500, 1, 60, 535), 0);
  assert.equal(computeFrameDelayMs(0, 29, 30, 975), 25);
});
