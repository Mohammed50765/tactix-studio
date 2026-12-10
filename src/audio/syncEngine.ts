import type { AudioMeta, ReelScene, TacticalEvent } from '../schema/projectSchema';
import { createAudioBufferFromChannels } from './silenceSlicer';

export const MIN_LOCKED_SCENE_MS = 2000;

/** Strict 1.0x natural playback rate for pure untouched Charon voiceover. */
export const DEFAULT_TTS_PLAYBACK_RATE = 1;

/** Explicit Gemini TTS 16-bit mono PCM sample rate (24000 Hz, never host AudioContext rate). */
export const GEMINI_PCM_SAMPLE_RATE = 24000 as const;

/** Strict upper bound (< 150ms) for inter-scene silence padding between TTS segments. */
export const MAX_INTER_SCENE_GAP_MS = 120;

/**
 * Lockstep Audio-to-Motion duration formula:
 * scene.durationMs = Math.max(2000, Math.ceil(audioDurationSec * 1000) + paddingMs)
 */
export function computeLockedSceneDurationMs(
  audioDurationSec: number,
  paddingMs = 350
): number {
  const safeAudioSec = Number.isFinite(audioDurationSec) && audioDurationSec > 0 ? audioDurationSec : 0;
  const safePadding = Number.isFinite(paddingMs) && paddingMs >= 0 ? paddingMs : 350;
  return Math.max(MIN_LOCKED_SCENE_MS, Math.ceil(safeAudioSec * 1000) + safePadding);
}

/**
 * Clamps and preserves normalized event ratios (0..1) so cues stay mathematically locked
 * to speech timing regardless of scene duration updates.
 */
export function normalizeEventRatios(events: TacticalEvent[]): TacticalEvent[] {
  return events.map((ev) => {
    const startRatio = Math.min(0.98, Math.max(0, Number(ev.startRatio.toFixed(4))));
    const endRatio = Math.min(1, Math.max(startRatio + 0.02, Number(ev.endRatio.toFixed(4))));
    return {
      ...ev,
      startRatio,
      endRatio,
    };
  });
}

/**
 * Locks a scene's duration and audio metadata to an acquired AudioBuffer duration.
 */
export function lockSceneToAudio(
  scene: ReelScene,
  audioDurationSec: number,
  audioMeta: Omit<AudioMeta, 'durationMs'>
): ReelScene {
  const durationMs = computeLockedSceneDurationMs(audioDurationSec, scene.paddingMs);
  return {
    ...scene,
    durationMs,
    events: normalizeEventRatios(scene.events),
    audioMeta: {
      ...audioMeta,
      durationMs: Math.ceil(audioDurationSec * 1000),
    },
  };
}

/**
 * Updates a single cue pin's startRatio when dragged over the mini waveform in TimelineBar.
 */
export function moveEventCueRatio(
  scene: ReelScene,
  eventId: string,
  newStartRatio: number
): ReelScene {
  const clampedStart = Math.min(0.95, Math.max(0, newStartRatio));
  const updated = scene.events.map((ev) => {
    if (ev.id !== eventId) return ev;
    const originalSpan = Math.max(0.08, ev.endRatio - ev.startRatio);
    const nextEnd = Math.min(1, clampedStart + originalSpan);
    return {
      ...ev,
      startRatio: Number(clampedStart.toFixed(3)),
      endRatio: Number(nextEnd.toFixed(3)),
    };
  });
  return { ...scene, events: updated };
}

/**
 * Extracts normalized waveform bar amplitudes (0..1) for compact scene timeline rendering.
 */
export function extractWaveformPeaks(buffer: AudioBuffer, bars = 36): number[] {
  const channel = buffer.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(channel.length / bars));
  const peaks: number[] = [];

  for (let b = 0; b < bars; b++) {
    const start = b * blockSize;
    const end = Math.min(channel.length, start + blockSize);
    let maxVal = 0;
    for (let i = start; i < end; i++) {
      const v = Math.abs(channel[i] ?? 0);
      if (v > maxVal) maxVal = v;
    }
    peaks.push(Math.min(1, maxVal));
  }
  return peaks;
}

function buildExactSampleRateAudioBuffer(
  channels: Float32Array[],
  sampleRate: number
): AudioBuffer {
  const numChannels = Math.max(1, channels.length);
  const length = Math.max(1, channels[0]?.length ?? 1);
  const safeRate = Math.max(8000, Math.round(sampleRate || GEMINI_PCM_SAMPLE_RATE));

  if (typeof AudioBuffer === 'function') {
    try {
      const buf = new AudioBuffer({
        numberOfChannels: numChannels,
        length,
        sampleRate: safeRate,
      });
      for (let ch = 0; ch < numChannels; ch++) {
        buf.getChannelData(ch).set((channels[ch] ?? channels[0]!).subarray(0, length));
      }
      return buf;
    } catch {
      // Fall through to OfflineAudioContext / shim helper
    }
  }
  return createAudioBufferFromChannels(channels, safeRate);
}

/**
 * Decodes raw 16-bit signed LE mono PCM bytes from Gemini TTS into an AudioBuffer
 * at an explicit, strict 24000 Hz sample rate (never audioContext.sampleRate).
 */
export function decodeRawPcm16Mono24kToAudioBuffer(pcmBytes: Uint8Array): AudioBuffer {
  const numFrames = Math.max(1, Math.floor(pcmBytes.byteLength / 2));
  const view = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength);
  const channel = new Float32Array(numFrames);
  for (let i = 0; i < numFrames; i++) {
    const sample = view.getInt16(i * 2, true);
    channel[i] = sample < 0 ? sample / 0x8000 : sample / 0x7fff;
  }
  return buildExactSampleRateAudioBuffer([channel], GEMINI_PCM_SAMPLE_RATE);
}

/**
 * Decodes a 16-bit PCM WAV Blob directly using its explicit WAV sample rate (strict 24000 Hz
 * for Gemini TTS) without resampling through a 44100/48000 Hz host AudioContext.
 * Falls back to Web Audio `decodeAudioData` only for compressed formats (MP3/M4A/OGG/WebM).
 */
export async function decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
  const arr = await blob.arrayBuffer();
  const bytes = new Uint8Array(arr);

  const isRiffWave =
    bytes.length >= 44 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x41 && // A
    bytes[10] === 0x56 && // V
    bytes[11] === 0x45; // E

  if (isRiffWave) {
    const view = new DataView(arr);
    const audioFormat = view.getUint16(20, true);
    const numChannels = Math.max(1, view.getUint16(22, true));
    const sampleRate = view.getUint32(24, true) || GEMINI_PCM_SAMPLE_RATE;
    const bitsPerSample = view.getUint16(34, true) || 16;

    let chunkOffset = 12;
    let dataOffset = 44;
    let dataSize = Math.max(0, bytes.length - 44);
    while (chunkOffset + 8 <= bytes.length) {
      const id = String.fromCharCode(
        bytes[chunkOffset]!,
        bytes[chunkOffset + 1]!,
        bytes[chunkOffset + 2]!,
        bytes[chunkOffset + 3]!
      );
      const size = view.getUint32(chunkOffset + 4, true);
      if (id === 'data') {
        dataOffset = chunkOffset + 8;
        dataSize = Math.min(size, bytes.length - dataOffset);
        break;
      }
      chunkOffset += 8 + size;
    }

    if (audioFormat === 1 && bitsPerSample === 16 && dataSize >= 2) {
      const bytesPerFrame = numChannels * 2;
      const numFrames = Math.max(1, Math.floor(dataSize / bytesPerFrame));
      const channels = Array.from({ length: numChannels }, () => new Float32Array(numFrames));

      let ptr = dataOffset;
      for (let i = 0; i < numFrames; i++) {
        for (let ch = 0; ch < numChannels; ch++) {
          const sample = view.getInt16(ptr, true);
          channels[ch]![i] = sample < 0 ? sample / 0x8000 : sample / 0x7fff;
          ptr += 2;
        }
      }
      return buildExactSampleRateAudioBuffer(channels, sampleRate);
    }
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(arr.slice(0));
  } finally {
    await ctx.close().catch(() => undefined);
  }
}
