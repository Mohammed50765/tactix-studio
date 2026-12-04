import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSceneAudioTimeline } from './offlineMixer';
import {
  audioBufferToWavBlob,
  createAudioBufferFromChannels,
  sliceAudioBufferWithDiagnostics,
  trimAudioBlobSilence,
  trimAudioBufferSilence,
} from './silenceSlicer';
import { DEFAULT_TTS_PLAYBACK_RATE } from './syncEngine';
import { VoicePlaybackController } from './voicePlaybackController';
import { resolveSceneAtTime } from '../engine/renderer';
import { resolveCaptionSyncState } from '../engine/vfx/kineticCaptions';
import { getDefaultTemplate } from '../library/index';

function makePaddedSpeechBuffer(
  sampleRate: number,
  leadingSilenceSec: number,
  speechSec: number,
  trailingSilenceSec: number
): AudioBuffer {
  const leadSamples = Math.round(sampleRate * leadingSilenceSec);
  const speechSamples = Math.round(sampleRate * speechSec);
  const trailSamples = Math.round(sampleRate * trailingSilenceSec);
  const total = leadSamples + speechSamples + trailSamples;
  const ch = new Float32Array(total);
  for (let i = 0; i < speechSamples; i++) {
    ch[leadSamples + i] = Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 0.4;
  }
  return createAudioBufferFromChannels([ch], sampleRate);
}

test('trimAudioBufferSilence strips leading and trailing silence while preserving speech and safety cushions', async () => {
  const sr = 24000;
  const raw = makePaddedSpeechBuffer(sr, 0.45, 1.2, 0.55); // total 2.2s
  const res = trimAudioBufferSilence(raw);

  assert.equal(res.wasSilent, false);
  assert.ok(res.trimmedLeadingMs >= 400, `Expected >=400ms leading trimmed, got ${res.trimmedLeadingMs}`);
  assert.ok(res.trimmedTrailingMs >= 480, `Expected >=480ms trailing trimmed, got ${res.trimmedTrailingMs}`);
  // Trimmed duration should be ~1.2s + 15ms lead pad + 25ms trail pad (~1.24s)
  assert.ok(res.buffer.duration >= 1.18 && res.buffer.duration <= 1.32, `Unexpected trimmed duration: ${res.buffer.duration}`);

  // Speech should begin within the first 35ms of the trimmed buffer (no dead air)
  const ch = res.buffer.getChannelData(0);
  const onsetCheckEnd = Math.min(ch.length, Math.round(sr * 0.04));
  let maxOnsetAmp = 0;
  for (let i = 0; i < onsetCheckEnd; i++) {
    maxOnsetAmp = Math.max(maxOnsetAmp, Math.abs(ch[i]!));
  }
  assert.ok(maxOnsetAmp > 0.1, `Expected speech onset within first 40ms, got peak ${maxOnsetAmp}`);

  // All-silent buffer is handled safely without crashing or collapsing to 0 samples
  const allSilent = createAudioBufferFromChannels([new Float32Array(sr)], sr);
  const silentRes = trimAudioBufferSilence(allSilent);
  assert.equal(silentRes.wasSilent, true);
  assert.equal(silentRes.buffer.length, sr);

  // Blob-level helper trims WAV cleanly
  const rawBlob = audioBufferToWavBlob(raw);
  const trimmedBlob = await trimAudioBlobSilence(rawBlob);
  assert.ok(trimmedBlob.size < rawBlob.size, 'Trimmed WAV blob must be smaller than silence-padded WAV');
});

test('sliceAudioBufferWithDiagnostics trims leading/trailing silence from every sliced scene', () => {
  const sr = 24000;
  const lead = Math.round(sr * 0.35);
  const speech = Math.round(sr * 1.1);
  const valley = Math.round(sr * 0.5);
  const trail = Math.round(sr * 0.4);
  const ch = new Float32Array(lead + speech + valley + speech + trail);

  for (let i = 0; i < speech; i++) {
    ch[lead + i] = Math.sin((2 * Math.PI * 240 * i) / sr) * 0.35;
    ch[lead + speech + valley + i] = Math.sin((2 * Math.PI * 260 * i) / sr) * 0.35;
  }

  const master = createAudioBufferFromChannels([ch], sr);
  const { slices, diagnostics } = sliceAudioBufferWithDiagnostics(master, ['مشهد أول قصير.', 'مشهد ثاني قصير.']);

  assert.equal(diagnostics.usedFallback, false);
  assert.equal(slices.length, 2);
  for (const s of slices) {
    assert.ok(s.duration >= 1.05 && s.duration <= 1.25, `Expected tight ~1.14s slice, got ${s.duration}`);
  }
});

test('resolveCaptionSyncState locks progress strictly to audioDurationMs and freezes when paused, silent, or without audio', () => {
  // 1. Export mode: speech is 2400ms inside a 3200ms padded scene
  const midSpeech = resolveCaptionSyncState({
    localTimeMs: 1200,
    sceneDurationMs: 3200,
    audioDurationMs: 2400,
    isExporting: true,
    isPlaying: true,
  });
  assert.equal(midSpeech.mode, 'speaking');
  assert.equal(midSpeech.isSpeaking, true);
  assert.equal(midSpeech.progress, 0.5); // 1200 / 2400 (NOT 1200 / 3200 = 0.375!)

  // 2. Export mode past audioDurationMs (inside silent padding tail): freezes cleanly!
  const silentTail = resolveCaptionSyncState({
    localTimeMs: 2700,
    sceneDurationMs: 3200,
    audioDurationMs: 2400,
    isExporting: true,
    isPlaying: true,
  });
  assert.equal(silentTail.mode, 'silent_tail');
  assert.equal(silentTail.isSpeaking, false);
  assert.equal(silentTail.isFrozen, true);
  assert.equal(silentTail.progress, 1);

  // 3. Live preview playing: follows liveAudioElapsedMs strictly (not wall-clock localTimeMs)
  const liveSynced = resolveCaptionSyncState({
    localTimeMs: 1500,
    sceneDurationMs: 3200,
    audioDurationMs: 2400,
    isPlaying: true,
    isExporting: false,
    liveAudioElapsedMs: 600,
  });
  assert.equal(liveSynced.mode, 'speaking');
  assert.equal(liveSynced.isSpeaking, true);
  assert.equal(liveSynced.progress, 0.25);

  // 4. Live preview playing when audio stops/is silent (liveAudioElapsedMs === null): freezes!
  const liveSilent = resolveCaptionSyncState({
    localTimeMs: 1200,
    sceneDurationMs: 3200,
    audioDurationMs: 2400,
    isPlaying: true,
    isExporting: false,
    liveAudioElapsedMs: null,
  });
  assert.equal(liveSilent.isSpeaking, false);
  assert.equal(liveSilent.isFrozen, true);

  // 5. Paused preview: frozen statically (isSpeaking = false)
  const paused = resolveCaptionSyncState({
    localTimeMs: 1200,
    sceneDurationMs: 3200,
    audioDurationMs: 2400,
    isPlaying: false,
  });
  assert.equal(paused.mode, 'paused');
  assert.equal(paused.isSpeaking, false);
  assert.equal(paused.isFrozen, true);

  // 6. Scene with NO audio: never advances words forward across silence
  const noAudio = resolveCaptionSyncState({
    localTimeMs: 1800,
    sceneDurationMs: 3200,
    audioDurationMs: undefined,
    isPlaying: true,
  });
  assert.equal(noAudio.mode, 'no_audio');
  assert.equal(noAudio.isSpeaking, false);
  assert.equal(noAudio.isFrozen, true);
  assert.equal(noAudio.progress, 0);
});

test('buildSceneAudioTimeline matches resolveSceneAtTime start timestamps with 0ms drift across all scenes', () => {
  const project = getDefaultTemplate();
  const timeline = buildSceneAudioTimeline(project);

  assert.equal(timeline.slots.length, project.scenes.length);
  for (const slot of timeline.slots) {
    const resolved = resolveSceneAtTime(project, slot.startMs);
    assert.equal(resolved.scene.id, slot.sceneId);
    assert.equal(resolved.sceneStartMs, slot.startMs);
    assert.equal(resolved.localTimeMs, 0);
  }
});

test('VoicePlaybackController reports real AudioContext playback time and freezes past audio duration', async () => {
  let mockCurrentTime = 10.0;
  const fakeCtx = {
    sampleRate: 48000,
    state: 'running' as AudioContextState,
    get currentTime() {
      return mockCurrentTime;
    },
    destination: { connect: () => undefined },
    createBufferSource: () => ({
      buffer: null as AudioBuffer | null,
      onended: null as (() => void) | null,
      connect: () => undefined,
      disconnect: () => undefined,
      start: () => undefined,
      stop: () => undefined,
    }),
  } as unknown as BaseAudioContext;

  const project = getDefaultTemplate();
  const scene = {
    ...project.scenes[0]!,
    durationMs: 3500,
    audioMeta: { audioBlobId: 'blob-sync-1', durationMs: 2500, source: 'tts' as const, textHash: 'h' },
  };
  const buf = { duration: 2.5 } as AudioBuffer;

  const ctrl = new VoicePlaybackController();
  const started = await ctrl.syncToScene(scene, 0, fakeCtx, {
    broadcastEqEnabled: false,
    loadAudioBuffer: async () => buf,
  });
  assert.equal(started, true);

  mockCurrentTime = 11.25; // 1.25s elapsed
  const mid = ctrl.getActiveAudioClock(scene, fakeCtx);
  assert.equal(mid.isPlaying, true);
  assert.ok(mid.elapsedMs !== null && Math.abs(mid.elapsedMs - 1250) < 20, `Expected ~1250ms, got ${mid.elapsedMs}`);
  assert.equal(mid.durationMs, Math.round(2500 / DEFAULT_TTS_PLAYBACK_RATE));

  mockCurrentTime = 12.8; // 2.8s elapsed > 2.5s speech duration -> silent tail
  const ended = ctrl.getActiveAudioClock(scene, fakeCtx);
  assert.equal(ended.isPlaying, false);
  assert.equal(ended.elapsedMs, null);
});
