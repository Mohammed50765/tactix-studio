import { GeminiTtsVoiceId } from '../audio/geminiVoices';
import {
  compactLongPausesFloat32,
  decodeBase64ToBytes,
  encodeFloat32ToWavBytes,
  pcm16BytesToFloat32,
  resampleFloat32ToRate,
  trimClipEdgesFloat32,
} from '../maydan6v6/ttsClient';
import { loadStoredByokKeys } from '../factory/aiProvider';
import { BlueprintScene, HqLanguage } from './types';

function wavBytesToBlob(bytes: Uint8Array): Blob {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: 'audio/wav' });
}

export interface GeneratedSceneAudioAsset {
  sceneId: string;
  language: HqLanguage;
  samples: Float32Array;
  sampleRate: number;
  wavBlob: Blob;
  wavUrl: string;
  actualAudioDuration: number;
}

/**
 * Runtime in-memory cache of real per-scene generated TTS audio assets,
 * keyed by `${projectId}::${language}` -> Record<sceneId, GeneratedSceneAudioAsset>.
 * Keeps large WAV/PCM buffers out of localStorage while giving the 3D Player & Exporter
 * zero-latency access to exact Float32 PCM and measured `actualAudioDuration`.
 */
const runtimeSceneAudioCache = new Map<string, Record<string, GeneratedSceneAudioAsset>>();

function audioCacheKey(projectId: string, language: HqLanguage): string {
  return `${projectId}::${language}`;
}

export function storeProjectSceneAudio(
  projectId: string,
  language: HqLanguage,
  assets: Record<string, GeneratedSceneAudioAsset>
): void {
  const key = audioCacheKey(projectId, language);
  const existing = runtimeSceneAudioCache.get(key);
  if (existing) {
    Object.values(existing).forEach((item) => {
      try {
        URL.revokeObjectURL(item.wavUrl);
      } catch {
        // Ignore in non-browser environments
      }
    });
  }
  runtimeSceneAudioCache.set(key, assets);
}

export function getProjectSceneAudio(
  projectId: string,
  language: HqLanguage
): Record<string, GeneratedSceneAudioAsset> | null {
  return runtimeSceneAudioCache.get(audioCacheKey(projectId, language)) ?? null;
}

export function hasCompleteProjectSceneAudio(
  projectId: string,
  language: HqLanguage,
  scenes: BlueprintScene[]
): boolean {
  const map = getProjectSceneAudio(projectId, language);
  if (!map || scenes.length === 0) return false;
  return scenes.every((sc) => Boolean(map[sc.sceneId] && map[sc.sceneId]!.actualAudioDuration > 0.2));
}

/**
 * Trims leading, trailing, and long internal dead-air gaps (>180ms) from a recorded human
 * voiceover Float32 buffer using Web Audio API PCM samples.
 */
export function trimHumanRecordingFloat32(
  samples: Float32Array,
  sampleRate: number
): {
  samples: Float32Array;
  originalDurationSec: number;
  trimmedDurationSec: number;
  removedSec: number;
} {
  const originalDurationSec = samples.length / sampleRate;
  const edgeTrimmed = trimClipEdgesFloat32(samples, sampleRate, 0.015, 0.03).trimmed;
  const compacted = compactLongPausesFloat32(edgeTrimmed, sampleRate, 0.18, 0.04, 0.014);
  const trimmedDurationSec = compacted.length / sampleRate;
  return {
    samples: compacted,
    originalDurationSec,
    trimmedDurationSec,
    removedSec: Math.max(0, originalDurationSec - trimmedDurationSec),
  };
}

/**
 * Decodes a recorded MediaRecorder Blob (WebM/MP4/OGG), trims silence if enabled,
 * and encodes a ready-to-edit 48kHz mono WAV Blob for instant download or playback.
 */
export async function processRecordedHumanAudio(
  rawBlob: Blob,
  enableSilenceTrim: boolean
): Promise<{
  wavBlob: Blob;
  wavUrl: string;
  originalDurationSec: number;
  finalDurationSec: number;
  removedSec: number;
}> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const arrayBuffer = await rawBlob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channel0 = decoded.getChannelData(0);
    const mono = new Float32Array(channel0.length);
    mono.set(channel0);

    const resampled48k = resampleFloat32ToRate(mono, decoded.sampleRate, 48000);
    if (!enableSilenceTrim) {
      const wavBytes = encodeFloat32ToWavBytes(resampled48k, 48000);
      const wavBlob = wavBytesToBlob(wavBytes);
      return {
        wavBlob,
        wavUrl: URL.createObjectURL(wavBlob),
        originalDurationSec: resampled48k.length / 48000,
        finalDurationSec: resampled48k.length / 48000,
        removedSec: 0,
      };
    }

    const trimmed = trimHumanRecordingFloat32(resampled48k, 48000);
    const wavBytes = encodeFloat32ToWavBytes(trimmed.samples, 48000);
    const wavBlob = wavBytesToBlob(wavBytes);
    return {
      wavBlob,
      wavUrl: URL.createObjectURL(wavBlob),
      originalDurationSec: trimmed.originalDurationSec,
      finalDurationSec: trimmed.trimmedDurationSec,
      removedSec: trimmed.removedSec,
    };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

/**
 * Calls the real `/api/maydan/tts` endpoint for ONE specific scene, trims dead edge silence,
 * encodes a clean 48kHz WAV Blob, and measures its exact `actualAudioDuration` in seconds.
 * ZERO mock audio, ZERO fallback silence — throws exact HTTP status + message on failure.
 */
export async function generateRealSceneTtsAudio(params: {
  sceneId: string;
  narrationText: string;
  language: HqLanguage;
  voiceName?: GeminiTtsVoiceId;
  maxRetries?: number;
  retryDelayMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<GeneratedSceneAudioAsset> {
  const {
    sceneId,
    narrationText,
    language,
    voiceName = 'Orus',
    maxRetries = 2,
    retryDelayMs = 2500,
    fetchImpl = fetch,
  } = params;

  const cleanText = narrationText.trim();
  if (!cleanText) {
    throw new Error(
      language === 'en'
        ? `Scene "${sceneId}" has empty narration text.`
        : `المشهد "${sceneId}" لا يحتوي على نص تعليق صوتي.`
    );
  }

  const storedKeys = loadStoredByokKeys();
  const userGeminiKey = (storedKeys.gemini ?? '').trim();
  const maxAttempts = Math.max(1, 1 + maxRetries);
  let lastErrorMsg = '';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const resp = await fetchImpl('/api/maydan/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(userGeminiKey ? { 'x-gemini-api-keys': userGeminiKey } : {}),
        },
        body: JSON.stringify({
          script: cleanText,
          voiceName,
          pace: 'energetic',
          language,
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        pcmBase64?: string;
        sampleRate?: number;
        error?: string;
        status?: number;
      };

      if (!resp.ok || !data.ok || !data.pcmBase64) {
        const status = data.status || resp.status || 500;
        const msg =
          data.error ||
          (language === 'en'
            ? `TTS API failed for scene "${sceneId}" (HTTP ${status}).`
            : `فشل توليد الصوت للمشهد "${sceneId}" (HTTP ${status}).`);
        const fullErr = `[HTTP ${status}] ${msg}`;
        if (status === 401 || status === 403) {
          throw new Error(fullErr);
        }
        throw new Error(fullErr);
      }

      const rawRate = data.sampleRate || 24000;
      const rawFloat = pcm16BytesToFloat32(decodeBase64ToBytes(data.pcmBase64));
      const edgeTrimmed = trimClipEdgesFloat32(rawFloat, rawRate, 0.014, 0.03).trimmed;
      const compacted = compactLongPausesFloat32(edgeTrimmed, rawRate, 0.16, 0.03, 0.014);
      // 48kHz high-clarity PCM at energetic 1.06x pace
      const resampled48k = resampleFloat32ToRate(compacted, rawRate, Math.round(48000 / 1.06));
      const actualAudioDuration = Number((resampled48k.length / 48000).toFixed(3));
      const wavBytes = encodeFloat32ToWavBytes(resampled48k, 48000);
      const wavBlob = wavBytesToBlob(wavBytes);
      const wavUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(wavBlob)
        : '';

      return {
        sceneId,
        language,
        samples: resampled48k,
        sampleRate: 48000,
        wavBlob,
        wavUrl,
        actualAudioDuration,
      };
    } catch (err) {
      lastErrorMsg = err instanceof Error ? err.message : String(err);
      console.error(
        `[MAYDAN HQ · TTS] Scene "${sceneId}" failed (attempt ${attempt}/${maxAttempts}): ${lastErrorMsg}`
      );
      if (lastErrorMsg.includes('HTTP 401') || lastErrorMsg.includes('HTTP 403')) {
        break;
      }
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, retryDelayMs));
      }
    }
  }

  throw new Error(lastErrorMsg || `Failed to generate TTS audio for scene "${sceneId}".`);
}

/**
 * Generates real TTS audio sequentially for EVERY scene in a project,
 * measuring each scene's exact `actualAudioDuration`, and stores the assets
 * in the runtime audio cache for audio-driven 3D playback & video export.
 */
export async function generateAllProjectScenesAudio(params: {
  projectId: string;
  scenes: BlueprintScene[];
  language: HqLanguage;
  voiceName?: GeminiTtsVoiceId;
  onSceneProgress?: (index: number, total: number, sceneId: string) => void;
  fetchImpl?: typeof fetch;
}): Promise<{
  assets: Record<string, GeneratedSceneAudioAsset>;
  durationsBySceneId: Record<string, number>;
  totalDurationSec: number;
}> {
  const { projectId, scenes, language, voiceName = 'Orus', onSceneProgress, fetchImpl } = params;
  const assets: Record<string, GeneratedSceneAudioAsset> = {};
  const durationsBySceneId: Record<string, number> = {};
  let totalDurationSec = 0;

  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i]!;
    onSceneProgress?.(i + 1, scenes.length, sc.sceneId);
    const narration =
      (language === 'en' ? sc.voiceEN : sc.voiceAR)?.trim() || sc.narrationText?.trim() || '';
    const asset = await generateRealSceneTtsAudio({
      sceneId: sc.sceneId,
      narrationText: narration,
      language,
      voiceName,
      fetchImpl,
    });
    assets[sc.sceneId] = asset;
    durationsBySceneId[sc.sceneId] = asset.actualAudioDuration;
    totalDurationSec += asset.actualAudioDuration;
  }

  storeProjectSceneAudio(projectId, language, assets);
  return {
    assets,
    durationsBySceneId,
    totalDurationSec: Number(totalDurationSec.toFixed(2)),
  };
}

/**
 * Generates a single merged, 0ms-gap, 1.10x energetic TTS audio draft via `/api/maydan/tts`
 * for the Human Voice Studio teleprompter audition.
 */
export async function generateSingleTrackTtsDraft(
  scenes: BlueprintScene[],
  language: HqLanguage,
  voiceName: GeminiTtsVoiceId = 'Orus'
): Promise<{
  wavBlob: Blob;
  wavUrl: string;
  durationSec: number;
}> {
  const joinedScript = scenes
    .map((s) => (language === 'en' ? s.voiceEN : s.voiceAR).trim())
    .filter(Boolean)
    .join(' ');

  if (!joinedScript) {
    throw new Error(
      language === 'en' ? 'No script text available for TTS preview.' : 'لا يوجد نص سكربت للمعاينة الصوتية.'
    );
  }

  const storedKeys = loadStoredByokKeys();
  const userGeminiKey = (storedKeys.gemini ?? '').trim();

  const resp = await fetch('/api/maydan/tts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(userGeminiKey ? { 'x-gemini-api-keys': userGeminiKey } : {}),
    },
    body: JSON.stringify({
      script: joinedScript,
      voiceName,
      pace: 'energetic',
      language,
    }),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    pcmBase64?: string;
    sampleRate?: number;
    error?: string;
  };

  if (!resp.ok || !data.ok || !data.pcmBase64) {
    throw new Error(
      data.error ||
        (language === 'en'
          ? `Failed to generate single-track TTS preview (HTTP ${resp.status}).`
          : `تعذر توليد المعاينة الصوتية المتصلة (HTTP ${resp.status}).`)
    );
  }

  const rawRate = data.sampleRate || 24000;
  const rawFloat = pcm16BytesToFloat32(decodeBase64ToBytes(data.pcmBase64));
  const edgeTrimmed = trimClipEdgesFloat32(rawFloat, rawRate, 0.015, 0.025).trimmed;
  const compacted = compactLongPausesFloat32(edgeTrimmed, rawRate, 0.14, 0.02, 0.015);
  const resampled48k = resampleFloat32ToRate(compacted, rawRate, Math.round(48000 / 1.1));
  const wavBytes = encodeFloat32ToWavBytes(resampled48k, 48000);
  const wavBlob = wavBytesToBlob(wavBytes);

  return {
    wavBlob,
    wavUrl: URL.createObjectURL(wavBlob),
    durationSec: resampled48k.length / 48000,
  };
}
