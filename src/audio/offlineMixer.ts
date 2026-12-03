import { type ReelProject, getTotalDurationMs } from '../schema/projectSchema';
import { getAudioBlob } from '../store/db';
import { buildProjectSfxSchedule, dbToLinear, triggerSfx } from './sfxSynth';
import { decodeAudioBlob } from './syncEngine';
import { createBroadcastMasteringChain, normalizeChannelsToDbfs } from './voiceMastering';

export interface OfflineMixOptions {
  sampleRate?: number;
  enableBroadcastEq?: boolean;
  enableSfx?: boolean;
}

/**
 * Renders the complete stereo master audio track offline via OfflineAudioContext:
 * Mastered Voiceover + Frame-Accurate Procedural SFX + Auto-Ducking (-16dB) Background Music.
 */
export async function renderOfflineMasterMix(
  project: ReelProject,
  options: OfflineMixOptions = {}
): Promise<AudioBuffer> {
  const sampleRate = options.sampleRate ?? 48000;
  const enableBroadcastEq = options.enableBroadcastEq ?? true;
  const enableSfx = options.enableSfx ?? true;

  const totalDurationSec = Math.max(1, getTotalDurationMs(project) / 1000);
  const totalSamples = Math.ceil(totalDurationSec * sampleRate);

  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  // Decode scene voiceovers and track voice activity intervals for music auto-ducking
  const voiceIntervals: Array<{ startSec: number; endSec: number }> = [];
  let cursorSec = 0;

  for (const scene of project.scenes) {
    const sceneStartSec = cursorSec;
    const sceneDurSec = scene.durationMs / 1000;

    if (scene.audioMeta?.audioBlobId) {
      const blob = await getAudioBlob(scene.audioMeta.audioBlobId);
      if (blob) {
        try {
          const decoded = await decodeAudioBlob(blob);
          const src = offline.createBufferSource();
          src.buffer = decoded;

          if (enableBroadcastEq) {
            const chain = createBroadcastMasteringChain(offline);
            src.connect(chain.input);
            chain.output.connect(offline.destination);
          } else {
            src.connect(offline.destination);
          }

          src.start(sceneStartSec);
          voiceIntervals.push({
            startSec: sceneStartSec,
            endSec: Math.min(totalDurationSec, sceneStartSec + decoded.duration),
          });
        } catch {
          // Skip corrupt audio blob rather than crashing entire mix
        }
      }
    }
    cursorSec += sceneDurSec;
  }

  // Schedule procedural Web Audio SFX
  if (enableSfx) {
    const sfxBus = offline.createGain();
    sfxBus.gain.value = 0.72;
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
        musicGain.gain.linearRampToValueAtTime(0.0001, totalDurationSec);
        musicGain.gain.setValueAtTime(musicGain.gain.value, fadeStart);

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
  return master;
}
