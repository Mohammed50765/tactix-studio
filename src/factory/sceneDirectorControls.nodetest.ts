import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_FRAMING_PRESETS,
  CAMERA_ZOOM_MAX,
  CAMERA_ZOOM_MIN,
  DEFAULT_CAMERA_ZOOM,
  CAMERA_PITCH_MAX,
  CAMERA_PITCH_MIN,
  CAMERA_YAW_MAX,
  CAMERA_YAW_MIN,
  CAMERA_ROLL_MAX,
  CAMERA_ROLL_MIN,
  CAMERA_FOCUS_MIN,
  CAMERA_FOCUS_MAX,
  getCameraFramingPresetId,
  getSceneCameraFramingPresetId,
  getSceneCameraDefaults,
  normalizeSceneCameraPitch,
  normalizeSceneCameraYaw,
  normalizeSceneCameraRoll,
  normalizeSceneCameraFocus,
  normalizeSceneCameraZoom,
} from './sceneDirectorControls';

test('camera zoom is clamped to the renderer-supported range', () => {
  assert.equal(normalizeSceneCameraZoom(-10), CAMERA_ZOOM_MIN);
  assert.equal(normalizeSceneCameraZoom(10), CAMERA_ZOOM_MAX);
  assert.equal(normalizeSceneCameraZoom(1.017), 1.02);
});

test('invalid camera zoom values fall back to the broadcast default', () => {
  assert.equal(normalizeSceneCameraZoom(Number.NaN), DEFAULT_CAMERA_ZOOM);
  assert.equal(normalizeSceneCameraZoom(Number.POSITIVE_INFINITY), DEFAULT_CAMERA_ZOOM);
});

test('each one-click framing preset resolves to its own preset ID', () => {
  for (const preset of CAMERA_FRAMING_PRESETS) {
    assert.equal(getCameraFramingPresetId(preset.zoom), preset.id);
  }
});

test('custom zoom values remain unclassified instead of pretending to be a preset', () => {
  assert.equal(getCameraFramingPresetId(1.0), null);
  assert.equal(getCameraFramingPresetId(0.94), 'broadcast');
});

test('a camera preset is active only when zoom and all three camera angles match', () => {
  const defaults = getSceneCameraDefaults(0, 5);
  const wide = CAMERA_FRAMING_PRESETS.find((preset) => preset.id === 'wide')!;

  assert.equal(getSceneCameraFramingPresetId({
    zoom: wide.zoom,
    pitchDeg: wide.pitchDeg,
    yawDeg: wide.yawDeg,
    rollDeg: wide.rollDeg,
  }, defaults), 'wide');

  assert.equal(getSceneCameraFramingPresetId({
    zoom: wide.zoom,
    pitchDeg: wide.pitchDeg - 3,
    yawDeg: wide.yawDeg,
    rollDeg: wide.rollDeg,
  }, defaults), null);

  assert.equal(getSceneCameraFramingPresetId({ zoom: wide.zoom }, defaults), null);
});

test('camera angle values clamp to the exact limits supported by the 3D director', () => {
  assert.equal(normalizeSceneCameraPitch(-100), CAMERA_PITCH_MIN);
  assert.equal(normalizeSceneCameraPitch(100), CAMERA_PITCH_MAX);
  assert.equal(normalizeSceneCameraYaw(-100), CAMERA_YAW_MIN);
  assert.equal(normalizeSceneCameraYaw(100), CAMERA_YAW_MAX);
  assert.equal(normalizeSceneCameraRoll(-100), CAMERA_ROLL_MIN);
  assert.equal(normalizeSceneCameraRoll(100), CAMERA_ROLL_MAX);
});

test('invalid camera angles return safe neutral values', () => {
  assert.equal(normalizeSceneCameraPitch(Number.NaN), 55);
  assert.equal(normalizeSceneCameraYaw(Number.POSITIVE_INFINITY), 0);
  assert.equal(normalizeSceneCameraRoll(Number.NaN), 0);
});

test('scene camera defaults mirror the renderer shot sequence, including zoom', () => {
  assert.deepEqual(getSceneCameraDefaults(0, 5), { zoom: 1.03, pitchDeg: 54, yawDeg: -2.2, rollDeg: -1.1, focusX: 0.5, focusY: 0.52 });
  assert.deepEqual(getSceneCameraDefaults(1, 5), { zoom: 0.91, pitchDeg: 61, yawDeg: 0.5, rollDeg: 0, focusX: 0.5, focusY: 0.52 });
  assert.deepEqual(getSceneCameraDefaults(2, 5), { zoom: 1.02, pitchDeg: 52, yawDeg: 4.2, rollDeg: 2.1, focusX: 0.5, focusY: 0.52 });
  assert.deepEqual(getSceneCameraDefaults(3, 5), { zoom: 0.9, pitchDeg: 55, yawDeg: -2.6, rollDeg: -1.2, focusX: 0.5, focusY: 0.58 });
  assert.deepEqual(getSceneCameraDefaults(3, 5, true), { zoom: 0.98, pitchDeg: 55, yawDeg: -2.6, rollDeg: -1.2, focusX: 0.5, focusY: 0.52 });
  assert.deepEqual(getSceneCameraDefaults(4, 5), { zoom: 0.92, pitchDeg: 62, yawDeg: 0, rollDeg: 0, focusX: 0.5, focusY: 0.52 });
});

test('camera focus is clamped inside the safe projection window', () => {
  assert.equal(normalizeSceneCameraFocus(-1), CAMERA_FOCUS_MIN);
  assert.equal(normalizeSceneCameraFocus(1), CAMERA_FOCUS_MAX);
  assert.equal(normalizeSceneCameraFocus(0.537), 0.54);
  assert.equal(normalizeSceneCameraFocus(Number.NaN), 0.5);
});
