import { type ReelProject, getTotalDurationMs } from '../schema/projectSchema';
import { getAudioBlob } from '../store/db';
import { buildProjectSfxSchedule, dbToLinear, triggerSfx } from './sfxSynth';
import { trimAudioBufferSilence } from './silenceSlicer';
import { decodeAudioBlob, DEFAULT_TTS_PLAYBACK_RATE } from './syncEngine';
import { createBroadcastMasteringChain, normalizeChannelsToDbfs } from './voiceMastering';

/** Procedural SFX background level relative to voiceover (-16dB). */
export const SFX_MIX_GAIN_DB = -16;

export interface OfflineMixOptions {
  sampleRate?: number;
  enableBroadcastEq?: boolean;
  enableSfx?: boolean;
  /** Automatically trim leading/trailing silence on TTS clips during offline mix (default true). */
  trimTtsSilence?: boolean;
  /** Playback rate multiplier applied to TTS voiceover segments (default 1.10x). */
  ttsPlaybackRate?: number;
}

export interface SceneAudioTimelineSlot {
  sceneIndex: number;
  sceneId: string;
  startMs: number;
  durationMs: number;
  startSec: number;
  durationSec: number;
  audioBlobId?: string;
  audioSource?: 'tts' | 'mic' | 'import';
  declaredAudioDurationMs?: number;
}

export interface SceneAudioTimeline {
  slots: SceneAudioTimelineSlot[];
  totalDurationMs: number;
}

export interface OfflineMixWithSyncResult {
  buffer: AudioBuffer;
  /** Exact trimmed & clamped spoken audio duration (ms) mixed for each sceneId. */
  sceneAudioDurationsMs: Record<string, number>;
  /** Exact scene start timestamp (ms) aligned to video frames for each sceneId. */
  sceneStartTimesMs: Record<string, number>;
  totalDurationMs: number;
}

/**
 * Pure deterministic builder for per-scene audio start timestamps.
 * Uses integer-millisecond accumulation identical to `resolveSceneAtTime(project, timeMs)`
 * so every scene's audio starts on the exact timestamp of its first video frame with zero drift.
 */
export function buildSceneAudioTimeline(project: ReelProject): SceneAudioTimeline {
  const slots: SceneAudioTimelineSlot[] = [];
  let cursorMs = 0;

  for (let i = 0; i < project.scenes.length; i++) {
    const scene = project.scenes[i]!;
    const durationMs = Math.max(0, Math.round(scene.durationMs));
    slots.push({
      sceneIndex: i,
      sceneId: scene.id,
      startMs: cursorMs,
      durationMs,
      startSec: cursorMs / 1000,
      durationSec: durationMs / 1000,
      audioBlobId: scene.audioMeta?.audioBlobId,
      audioSource: scene.audioMeta?.source,
      declaredAudioDurationMs: scene.audioMeta?.durationMs,
    });
    cursorMs += durationMs;
  }

  return {
    slots,
    totalDurationMs: Math.max(1500, getTotalDurationMs(project)),
  };
}

/**
 * Renders the complete stereo master audio track offline via OfflineAudioContext
 * AND returns exact per-scene trimmed durations & frame-aligned start timestamps
 * so exported MP4 captions and audio stay locked down to the exact sample.
 */
export async function renderOfflineMasterMixWithSync(
  project: ReelProject,
  options: OfflineMixOptions = {}
): Promise<OfflineMixWithSyncResult> {
  const sampleRate = options.sampleRate ?? 48000;
  const enableBroadcastEq = options.enableBroadcastEq ?? true;
  const enableSfx = options.enableSfx ?? true;
  const trimTtsSilence = options.trimTtsSilence ?? true;

  const timeline = buildSceneAudioTimeline(project);
  const totalDurationMs = timeline.totalDurationMs;
  const totalDurationSec = totalDurationMs / 1000;
  const totalSamples = Math.ceil(totalDurationSec * sampleRate);

  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  // Decode scene voiceovers and schedule each at its exact sample-aligned scene start timestamp
  const voiceIntervals: Array<{ startSec: number; endSec: number }> = [];
  const sceneAudioDurationsMs: Record<string, number> = {};
  const sceneStartTimesMs: Record<string, number> = {};

  for (const slot of timeline.slots) {
    // Snap start time to exact PCM sample matching video frame timestamp `slot.startMs`
    const exactStartSample = Math.round((slot.startMs / 1000) * sampleRate);
    const sceneStartSec = exactStartSample / sampleRate;
    sceneStartTimesMs[slot.sceneId] = slot.startMs;

    if (slot.audioBlobId && slot.durationSec > 0) {
      const blob = await getAudioBlob(slot.audioBlobId);
      if (blob) {
        try {
          const decoded = await decodeAudioBlob(blob);
          const finalBuffer =
            trimTtsSilence && slot.audioSource === 'tts'
              ? trimAudioBufferSilence(decoded).buffer
              : decoded;

          const playbackRate =
            slot.audioSource === 'tts'
              ? Math.max(1, Math.min(1.25, options.ttsPlaybackRate ?? DEFAULT_TTS_PLAYBACK_RATE))
              : 1;
          // Clamp playback strictly to scene duration so speech never bleeds into the next scene
          const playableDurationSec = Math.min(
            finalBuffer.duration / playbackRate,
            slot.durationSec
          );
          if (playableDurationSec > 0.005) {
            const src = offline.createBufferSource();
            src.buffer = finalBuffer;
            if (src.playbackRate && typeof src.playbackRate.value === 'number') {
              src.playbackRate.value = playbackRate;
            }

            if (enableBroadcastEq) {
              const chain = createBroadcastMasteringChain(offline);
              src.connect(chain.input);
              chain.output.connect(offline.destination);
            } else {
              src.connect(offline.destination);
            }

            src.start(sceneStartSec, 0, playableDurationSec);
            sceneAudioDurationsMs[slot.sceneId] = Math.round(playableDurationSec * 1000);
            voiceIntervals.push({
              startSec: sceneStartSec,
              endSec: Math.min(totalDurationSec, sceneStartSec + playableDurationSec),
            });
          }
        } catch {
          // Skip corrupt audio blob rather than crashing entire mix
        }
      }
    }
  }

  // Schedule procedural Web Audio SFX mixed cleanly at -16dB under voiceover
  if (enableSfx) {
    const sfxBus = offline.createGain();
    sfxBus.gain.value = dbToLinear(SFX_MIX_GAIN_DB);
    sfxBus.connect(offline.destination);

    const cues = buildProjectSfxSchedule(project);
    for (const cue of cues) {
      if (cue.timeSec < totalDurationSec) {
        triggerSfx(offline, sfxBus, cue.kind, cue.timeSec, cue.gain ?? 1);
      }
    }
  }

  // Optional Background Music with startOffsetSec trim and automatic -16dB Auto-Ducking
  if (project.music?.audioBlobId) {
    const musicBlob = await getAudioBlob(project.music.audioBlobId);
    if (musicBlob) {
      try {
        const musicBuf = await decodeAudioBlob(musicBlob);
        const musicSrc = offline.createBufferSource();
        musicSrc.buffer = musicBuf;
        musicSrc.loop = true;

        const baseGain = dbToLinear(project.music.volumeDb ?? -14);
        const duckGain = baseGain * dbToLinear(project.music.autoDuckDb ?? -16);
        const musicGain = offline.createGain();
        musicGain.gain.setValueAtTime(baseGain, 0);

        // Apply smooth 120ms ducking ramps around every spoken voiceover interval
        for (const iv of voiceIntervals) {
          const duckIn = Math.max(0, iv.startSec - 0.08);
          const duckOut = Math.min(totalDurationSec, iv.endSec + 0.14);
          musicGain.gain.setValueAtTime(baseGain, duckIn);
          musicGain.gain.linearRampToValueAtTime(duckGain, duckIn + 0.12);
          musicGain.gain.setValueAtTime(duckGain, Math.max(duckIn + 0.12, iv.endSec));
          musicGain.gain.linearRampToValueAtTime(baseGain, duckOut);
        }

        // Gentle fade-out on final 0.5s
        const fadeStart = Math.max(0, totalDurationSec - 0.5);
        musicGain.gain.setValueAtTime(baseGain, fadeStart);
        musicGain.gain.linearRampToValueAtTime(0.0001, totalDurationSec);

        musicSrc.connect(musicGain);
        musicGain.connect(offline.destination);

        const offset = Math.min(
          Math.max(0, project.music.startOffsetSec ?? 0),
          Math.max(0, musicBuf.duration - 0.25)
        );
        musicSrc.start(0, offset, totalDurationSec);
      } catch {
        // Skip invalid music file cleanly
      }
    }
  }

  const master = await offline.startRendering();
  normalizeChannelsToDbfs([master.getChannelData(0), master.getChannelData(1)], -1);
  return {
    buffer: master,
    sceneAudioDurationsMs,
    sceneStartTimesMs,
    totalDurationMs,
  };
}

/**
 * Renders the complete stereo master audio track offline via OfflineAudioContext:
 * Mastered Voiceover + Frame-Accurate Procedural SFX + Auto-Ducking (-16dB) Background Music.
 */
export async function renderOfflineMasterMix(
  project: ReelProject,
  options: OfflineMixOptions = {}
): Promise<AudioBuffer> {
  const result = await renderOfflineMasterMixWithSync(project, options);
  return result.buffer;
}
