import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_FRAMING_PRESETS,
  CAMERA_ZOOM_MAX,
  CAMERA_ZOOM_MIN,
  DEFAULT_CAMERA_ZOOM,
  getCameraFramingPresetId,
  normalizeSceneCameraZoom,
} from './sceneDirectorControls';

test('camera zoom is clamped to the renderer-supported range', () => {
  assert.equal(normalizeSceneCameraZoom(-10), CAMERA_ZOOM_MIN);
  assert.equal(normalizeSceneCameraZoom(10), CAMERA_ZOOM_MAX);
  assert.equal(normalizeSceneCameraZoom(1.015), 1.02);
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
