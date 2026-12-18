import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FALLBACK_WAVEFORM,
  buildSceneTimeline,
  formatTimecode,
  getCueRatioFromKeyboard,
  getCueRatioFromPointer,
} from './timelineUtils';

test('buildSceneTimeline creates contiguous scene windows and start offsets', () => {
  const layout = buildSceneTimeline([
    { id: 'intro', durationMs: 1250 },
    { id: 'tactic', durationMs: 3000 },
    { id: 'outro', durationMs: 750 },
  ]);

  assert.deepEqual(layout.windows, [
    { id: 'intro', startMs: 0, endMs: 1250 },
    { id: 'tactic', startMs: 1250, endMs: 4250 },
    { id: 'outro', startMs: 4250, endMs: 5000 },
  ]);
  assert.equal(layout.startMsBySceneId.get('tactic'), 1250);
  assert.equal(layout.totalDurationMs, 5000);
});

test('buildSceneTimeline safely normalizes invalid durations', () => {
  const layout = buildSceneTimeline([
    { id: 'negative', durationMs: -500 },
    { id: 'invalid', durationMs: Number.NaN },
    { id: 'valid', durationMs: 800 },
  ]);

  assert.deepEqual(layout.windows, [
    { id: 'negative', startMs: 0, endMs: 0 },
    { id: 'invalid', startMs: 0, endMs: 0 },
    { id: 'valid', startMs: 0, endMs: 800 },
  ]);
  assert.equal(layout.totalDurationMs, 800);
});

test('formatTimecode rounds cleanly across minute boundaries', () => {
  assert.equal(formatTimecode(0), '00:00.0');
  assert.equal(formatTimecode(61_500), '01:01.5');
  assert.equal(formatTimecode(59_950), '01:00.0');
  assert.equal(formatTimecode(-1), '00:00.0');
  assert.equal(formatTimecode(Number.NaN), '00:00.0');
});

test('getCueRatioFromPointer maps RTL edges and clamps the drag range', () => {
  assert.equal(getCueRatioFromPointer(200, 200, 100), 0);
  assert.equal(getCueRatioFromPointer(100, 200, 100), 0.95);
  assert.equal(getCueRatioFromPointer(250, 200, 100), 0);
  assert.equal(getCueRatioFromPointer(50, 200, 100), 0.95);
  assert.equal(getCueRatioFromPointer(100, 200, 0), 0.95);
  assert.equal(getCueRatioFromPointer(Number.NaN, 200, 100), 0);
});

test('keyboard cue adjustments support RTL direction, coarse steps, and bounds', () => {
  assert.equal(getCueRatioFromKeyboard(0.5, 'ArrowLeft'), 0.51);
  assert.equal(getCueRatioFromKeyboard(0.5, 'ArrowRight'), 0.49);
  assert.equal(getCueRatioFromKeyboard(0.5, 'ArrowLeft', true), 0.6);
  assert.equal(getCueRatioFromKeyboard(0.95, 'ArrowLeft'), 0.95);
  assert.equal(getCueRatioFromKeyboard(0, 'ArrowRight'), 0);
  assert.equal(getCueRatioFromKeyboard(Number.NaN, 'ArrowLeft'), 0.01);
});

test('fallback waveform is immutable and contains 24 bounded peaks', () => {
  assert.equal(FALLBACK_WAVEFORM.length, 24);
  assert.equal(Object.isFrozen(FALLBACK_WAVEFORM), true);
  assert.ok(FALLBACK_WAVEFORM.every((peak) => peak >= 0 && peak <= 1));
});
