import type { AudioMeta, ReelScene, TacticalEvent } from '../schema/projectSchema';

export const MIN_LOCKED_SCENE_MS = 2000;

/** Natural 1.0x TTS playback speed preserving Charon's deep voice pitch without resampling shift. */
export const DEFAULT_TTS_PLAYBACK_RATE = 1;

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

export async function decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const arr = await blob.arrayBuffer();
    return await ctx.decodeAudioData(arr.slice(0));
  } finally {
    await ctx.close().catch(() => undefined);
  }
}
