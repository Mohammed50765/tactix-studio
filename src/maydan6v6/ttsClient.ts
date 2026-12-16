import {
  CLIP_EDGE_MARGIN_SEC,
  CLIP_EDGE_SILENCE_THRESHOLD,
  INTER_SCENE_BREATH_SEC,
  OUTRO_BREATH_SEC,
  SceneSchedule,
  TARGET_AUDIO_SAMPLE_RATE,
  buildStitchedScheduleFromDurations,
  extractWaveformPeaks,
} from './beats';

import {
  GEMINI_TTS_VOICES,
  GeminiTtsVoiceId,
  GeminiVoiceOption,
} from '../audio/geminiVoices';

export type MaydanTtsVoice = GeminiTtsVoiceId;
export type VoiceOption = GeminiVoiceOption;

export const MAYDAN_TTS_VOICES: VoiceOption[] = GEMINI_TTS_VOICES;

export const DEFAULT_SCENE_SCRIPTS: [string, string, string, string, string, string] = [
  'بالملعب السباعي، خطة اثنين-ثلاثة-واحد يا بتخلّي فريقك يسيطر عالمباراة كلها، يا بتاكل فيها أهداف بالمرتدات.',
  'الغلطة اللي بيوقع فيها الكل؟ بيوقفوا كأنهم ثلاث صفوف جامدة، ما في زوايا تمرير، وأول ما تنقطع الكرة المدافعين بينتركوا لحالهم.',
  'السر إن اثنين-ثلاثة-واحد خطة بتتغيّر مع الكرة. أول ما تستحوذوا، لاعبين الأطراف بيفتحوا لقدام عالخط، ولاعب النص بيضل رابط بينهم وبين الدفاع.',
  'شوف شو صار بالملعب: الأطراف سحبوا الخصم لبرا، فانخلقت مثلثات تمرير سهلة، وانفتح العمق للمهاجم يضرب بلمستين.',
  'بس متى بتنهار الخطة؟ لحظة ما تخسر الكرة. إذا الأطراف تكاسلوا وما نزلوا خطوتين يساندوا، دفاعك رح ينضرب ثلاثة على اثنين فوراً.',
  'القاعدة بسيطة: مع الكرة افتحوا الملعب، وبدونها سكّروا بأربعة. اللي بيحسم اثنين-ثلاثة-واحد مو المهاجم، التزام الأطراف.',
];

export const DEFAULT_AI_VOICEOVER_SCRIPT = DEFAULT_SCENE_SCRIPTS.join('\n');

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, '');
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(cleaned, 'base64'));
  }
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Converts raw 16-bit signed little-endian linear PCM bytes directly into normalized Float32 [-1, 1].
 * Never passes raw headerless PCM into AudioContext.decodeAudioData().
 */
export function pcm16BytesToFloat32(pcmBytes: Uint8Array): Float32Array {
  const sampleCount = Math.floor(pcmBytes.byteLength / 2);
  const out = new Float32Array(sampleCount);
  const view = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, sampleCount * 2);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(i * 2, true);
    out[i] = int16 < 0 ? int16 / 32768 : int16 / 32767;
  }
  return out;
}

export interface ClipEdgeTrimResult {
  trimmed: Float32Array;
  trimmedLeadingSec: number;
  trimmedTrailingSec: number;
}

/**
 * Trims ONLY dead silence at the very beginning and very end (|amp| < 0.01)
 * while keeping soft 35ms edge margins so words are NEVER clipped and internal pauses
 * inside sentences stay 100% intact.
 */
export function trimClipEdgesFloat32(
  samples: Float32Array,
  sampleRate = 24000,
  threshold = CLIP_EDGE_SILENCE_THRESHOLD,
  edgeMarginSec = CLIP_EDGE_MARGIN_SEC
): ClipEdgeTrimResult {
  const sr = Math.max(8000, sampleRate || 24000);
  const len = samples.length;
  if (len === 0) {
    return { trimmed: new Float32Array(0), trimmedLeadingSec: 0, trimmedTrailingSec: 0 };
  }

  let firstActive = -1;
  for (let i = 0; i < len; i++) {
    if (Math.abs(samples[i] ?? 0) >= threshold) {
      firstActive = i;
      break;
    }
  }

  if (firstActive === -1) {
    return {
      trimmed: new Float32Array(samples),
      trimmedLeadingSec: 0,
      trimmedTrailingSec: 0,
    };
  }

  let lastActive = firstActive;
  for (let i = len - 1; i >= firstActive; i--) {
    if (Math.abs(samples[i] ?? 0) >= threshold) {
      lastActive = i;
      break;
    }
  }

  const marginSamples = Math.round(sr * edgeMarginSec);
  const startIdx = Math.max(0, firstActive - marginSamples);
  const endIdx = Math.min(len, lastActive + 1 + marginSamples);
  const outLen = Math.max(1, endIdx - startIdx);
  const trimmed = new Float32Array(outLen);
  trimmed.set(samples.subarray(startIdx, endIdx));

  // Soft 5ms fade on outer edges of the 35ms margin to guarantee zero clicks
  const fadeSamples = Math.min(Math.round(sr * 0.005), Math.floor(outLen / 3));
  for (let i = 0; i < fadeSamples; i++) {
    const k = i / fadeSamples;
    trimmed[i] = (trimmed[i] ?? 0) * k;
    const tail = outLen - 1 - i;
    trimmed[tail] = (trimmed[tail] ?? 0) * k;
  }

  return {
    trimmed,
    trimmedLeadingSec: startIdx / sr,
    trimmedTrailingSec: Math.max(0, (len - endIdx) / sr),
  };
}

/**
 * Clean linear resampler for converting 24kHz PCM to 48000 Hz at natural 1.00x speed
 * (browser runtime also uses OfflineAudioContext 48kHz polyphase resampling).
 */
export function resampleFloat32ToRate(
  samples: Float32Array,
  fromRate: number,
  toRate = TARGET_AUDIO_SAMPLE_RATE
): Float32Array {
  if (samples.length === 0 || fromRate === toRate) {
    return new Float32Array(samples);
  }
  const ratio = toRate / Math.max(8000, fromRate);
  const outLen = Math.max(1, Math.round(samples.length * ratio));
  const out = new Float32Array(outLen);
  const maxIdx = samples.length - 1;

  for (let i = 0; i < outLen; i++) {
    const srcPos = i / ratio;
    const i0 = Math.min(maxIdx, Math.floor(srcPos));
    const i1 = Math.min(maxIdx, i0 + 1);
    const frac = srcPos - i0;
    const s0 = samples[i0] ?? 0;
    const s1 = samples[i1] ?? 0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

/**
 * Tightens excessively long internal dead-air pauses (> maxPauseSec) down to targetPauseSec
 * with smooth 12ms linear crossfades so brisk 5v5 Reels stay punchy without losing natural speech flow.
 */
export function compactLongPausesFloat32(
  samples: Float32Array,
  sampleRate = TARGET_AUDIO_SAMPLE_RATE,
  maxPauseSec = 0.28,
  targetPauseSec = 0.14,
  rmsThreshold = 0.013
): Float32Array {
  const sr = Math.max(8000, sampleRate);
  if (samples.length < sr * 0.5) return new Float32Array(samples);

  const hop = Math.max(1, Math.round(sr * 0.01));
  const frameCount = Math.floor(samples.length / hop);
  if (frameCount < 20) return new Float32Array(samples);

  const isQuiet: boolean[] = new Array(frameCount).fill(false);
  for (let f = 0; f < frameCount; f++) {
    const start = f * hop;
    const end = Math.min(samples.length, start + hop);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const v = samples[i] ?? 0;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    isQuiet[f] = rms < rmsThreshold;
  }

  const minRunFrames = Math.max(2, Math.round(maxPauseSec / 0.01));
  const keepSamples = Math.max(hop, Math.round(sr * targetPauseSec));
  const xfadeSamples = Math.min(Math.round(sr * 0.012), Math.floor(keepSamples / 3));

  const segments: Float32Array[] = [];
  let cursorSample = 0;
  let f = 0;

  while (f < frameCount) {
    if (!isQuiet[f]) {
      f++;
      continue;
    }
    const runStart = f;
    while (f < frameCount && isQuiet[f]) f++;
    const runLen = f - runStart;

    // Only compact interior pauses (never touch very start or very end here)
    if (runStart > 2 && f < frameCount - 2 && runLen > minRunFrames) {
      const pauseStartSample = runStart * hop;
      const pauseEndSample = Math.min(samples.length, f * hop);
      const halfKeep = Math.floor(keepSamples / 2);
      const leftCutEnd = Math.min(pauseEndSample, pauseStartSample + halfKeep);
      const rightCutStart = Math.max(leftCutEnd, pauseEndSample - (keepSamples - halfKeep));

      if (leftCutEnd > cursorSample) {
        segments.push(samples.subarray(cursorSample, leftCutEnd));
      }
      if (rightCutStart > leftCutEnd && xfadeSamples > 0) {
        // Crossfade seamlessly across the seam inside the quiet zone
        const prevSeg = segments[segments.length - 1];
        if (prevSeg && prevSeg.length >= xfadeSamples) {
          const copyPrev = new Float32Array(prevSeg);
          const rightHead = samples.subarray(
            Math.max(0, rightCutStart - xfadeSamples),
            rightCutStart
          );
          const blendLen = Math.min(xfadeSamples, rightHead.length, copyPrev.length);
          for (let j = 0; j < blendLen; j++) {
            const k = j / blendLen;
            const idx = copyPrev.length - blendLen + j;
            copyPrev[idx] = (copyPrev[idx] ?? 0) * (1 - k) + (rightHead[j] ?? 0) * k;
          }
          segments[segments.length - 1] = copyPrev;
        }
      }
      cursorSample = rightCutStart;
    }
  }

  if (cursorSample < samples.length) {
    segments.push(samples.subarray(cursorSample));
  }

  let totalOut = 0;
  for (const seg of segments) totalOut += seg.length;
  const out = new Float32Array(Math.max(1, totalOut));
  let offset = 0;
  for (const seg of segments) {
    out.set(seg, offset);
    offset += seg.length;
  }
  return out;
}

/**
 * Auto Silence Trimmer for viral Reels clips:
 * 1) Strips leading/trailing dead air aggressively down to crisp 15ms safety margins.
 * 2) Compacts internal pauses longer than 140ms down to 25ms with smooth 12ms crossfades
 *    so the delivery feels snappy with zero awkward dead air.
 */
export function tightenViralClipSilenceFloat32(
  samples: Float32Array,
  sampleRate = TARGET_AUDIO_SAMPLE_RATE
): { samples: Float32Array; trimmedLeadingSec: number; trimmedTrailingSec: number } {
  const sr = Math.max(8000, sampleRate || TARGET_AUDIO_SAMPLE_RATE);
  const edgeTrim = trimClipEdgesFloat32(samples, sr, 0.014, 0.015);
  const compacted = compactLongPausesFloat32(edgeTrim.trimmed, sr, 0.14, 0.025, 0.015);
  const removedInternalSec = Math.max(0, (edgeTrim.trimmed.length - compacted.length) / sr);
  return {
    samples: compacted,
    trimmedLeadingSec: edgeTrim.trimmedLeadingSec,
    trimmedTrailingSec: edgeTrim.trimmedTrailingSec + removedInternalSec,
  };
}

/**
 * Resolves the pitch-preserving playbackRate for speech pacing:
 * - Always applies at least baseRate (e.g. 1.22x for 5v5).
 * - If maxTargetDurationSec is set and spokenDurationSec / baseRate would exceed it
 *   (e.g. an unusually slow TTS take), smoothly scales up to maxRate so total duration lands cleanly on target.
 */
export function resolveTargetPlaybackRate(
  spokenDurationSec: number,
  baseRate = 1.0,
  maxTargetDurationSec?: number,
  maxRate = 1.48
): number {
  const safeBase = Number.isFinite(baseRate) ? Math.max(0.5, Math.min(2.0, baseRate)) : 1.0;
  if (!maxTargetDurationSec || maxTargetDurationSec <= 0 || !Number.isFinite(spokenDurationSec)) {
    return safeBase;
  }
  const required = spokenDurationSec / maxTargetDurationSec;
  if (required <= safeBase) {
    return safeBase;
  }
  return Number(Math.min(maxRate, required).toFixed(3));
}

/**
 * Pitch-preserving WSOLA (Waveform Similarity Overlap-Add) time-scale for mono speech.
 * Speeds up playback cleanly by speedFactor (e.g. 1.22x) while preserving original vocal pitch,
 * so effectiveDuration = originalDuration / speedFactor deterministically in both preview and MP4 export.
 */
export function timeScalePitchPreservingFloat32(
  samples: Float32Array,
  sampleRate = TARGET_AUDIO_SAMPLE_RATE,
  speedFactor = 1.0
): Float32Array {
  const safeSpeed = Number.isFinite(speedFactor) ? Math.max(0.5, Math.min(2.0, speedFactor)) : 1.0;
  if (Math.abs(safeSpeed - 1.0) < 0.005 || samples.length < 2048) {
    return new Float32Array(samples);
  }

  const sr = Math.max(8000, sampleRate);
  const winLen = Math.max(256, Math.round(sr * 0.032) & ~1); // ~32ms even window
  const synHop = winLen >> 1; // 50% overlap
  const searchRad = Math.max(32, Math.round(sr * 0.008)); // ±8ms waveform phase search
  const outLen = Math.max(1, Math.round(samples.length / safeSpeed));

  const hann = new Float32Array(winLen);
  for (let i = 0; i < winLen; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (winLen - 1)));
  }

  const out = new Float32Array(outLen + winLen);
  const norm = new Float32Array(outLen + winLen);

  // Copy initial frame directly
  for (let i = 0; i < winLen && i < samples.length; i++) {
    const w = hann[i]!;
    out[i] = (samples[i] ?? 0) * w;
    norm[i] = w;
  }

  let prevNaturalEnd = synHop;
  const maxSrcStart = Math.max(0, samples.length - winLen);
  const corrStride = Math.max(1, Math.floor(sr / 12000)); // Stride 4 at 48kHz for fast phase match

  for (let outPos = synHop; outPos < outLen; outPos += synHop) {
    const nominalSrc = Math.min(maxSrcStart, Math.round(outPos * safeSpeed));
    const searchLo = Math.max(0, nominalSrc - searchRad);
    const searchHi = Math.min(maxSrcStart, nominalSrc + searchRad);

    // Match new window head against natural continuation of previous grain
    let bestSrc = nominalSrc;
    let bestCorr = -Infinity;
    const refStart = Math.min(maxSrcStart, prevNaturalEnd);

    for (let cand = searchLo; cand <= searchHi; cand += corrStride) {
      let dot = 0;
      let engA = 0;
      let engB = 0;
      for (let j = 0; j < synHop; j += corrStride) {
        const a = samples[refStart + j] ?? 0;
        const b = samples[cand + j] ?? 0;
        dot += a * b;
        engA += a * a;
        engB += b * b;
      }
      const denom = Math.sqrt(engA * engB) + 1e-8;
      const score = dot / denom;
      if (score > bestCorr) {
        bestCorr = score;
        bestSrc = cand;
      }
    }

    for (let i = 0; i < winLen && bestSrc + i < samples.length; i++) {
      const w = hann[i]!;
      out[outPos + i] = (out[outPos + i] ?? 0) + (samples[bestSrc + i] ?? 0) * w;
      norm[outPos + i] = (norm[outPos + i] ?? 0) + w;
    }

    prevNaturalEnd = bestSrc + synHop;
  }

  const finalBuf = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const n = norm[i] ?? 0;
    const v = n > 1e-4 ? (out[i] ?? 0) / n : 0;
    finalBuf[i] = Math.max(-1, Math.min(1, v));
  }
  return finalBuf;
}

export interface StitchedFloat32Result {
  stitched: Float32Array;
  sampleRate: number;
  clipDurationsSec: number[];
  schedule: SceneSchedule;
  waveformPeaks: number[];
}

/**
 * Stitches N mono 48kHz Float32 clips into one seamless master buffer with
 * exact 0.20s breath gaps between scenes and 0.35s clean outro at the end.
 */
export function stitchSceneClipsFloat32(
  clips: Float32Array[],
  sampleRate = TARGET_AUDIO_SAMPLE_RATE,
  breathGapSec = INTER_SCENE_BREATH_SEC,
  outroSec = OUTRO_BREATH_SEC
): StitchedFloat32Result {
  const count = Math.max(1, clips.length);
  const sr = Math.max(8000, sampleRate);
  const gapSamples = Math.round(sr * breathGapSec);
  const outroSamples = Math.round(sr * outroSec);

  const clipDurationsSec: number[] = [];
  let totalSamples = 0;
  for (let i = 0; i < count; i++) {
    const clip = clips[i] ?? new Float32Array(0);
    clipDurationsSec.push(clip.length / sr);
    totalSamples += clip.length;
    totalSamples += i < count - 1 ? gapSamples : outroSamples;
  }

  const stitched = new Float32Array(Math.max(1, totalSamples));
  let offset = 0;
  for (let i = 0; i < count; i++) {
    const clip = clips[i] ?? new Float32Array(0);
    stitched.set(clip, offset);
    offset += clip.length + (i < count - 1 ? gapSamples : outroSamples);
  }

  const schedule = buildStitchedScheduleFromDurations(clipDurationsSec, breathGapSec, outroSec);
  return {
    stitched,
    sampleRate: sr,
    clipDurationsSec,
    schedule,
    waveformPeaks: extractWaveformPeaks(stitched, 120),
  };
}

/**
 * Stitches a silent Cold Open (Scene 0, default 1.2s) followed strictly sequentially by
 * N voiced clips (VO_1..VOn with 0ms inter-clip gap after edge-trim) plus tail loop silence
 * (default 0.6s after last_audio_end) so actualAudioDuration drives every scene cut with <=1ms drift.
 */
export function stitchViralColdOpenAndClipsFloat32(
  clips: Float32Array[],
  coldOpenSilenceSec = 1.2,
  tailLoopSec = 0.6,
  sampleRate = TARGET_AUDIO_SAMPLE_RATE
): StitchedFloat32Result {
  const sr = Math.max(8000, sampleRate);
  const coldSamples = Math.max(0, Math.round(sr * Math.max(0, coldOpenSilenceSec)));
  const tailSamples = Math.max(0, Math.round(sr * Math.max(0, tailLoopSec)));

  let totalClipSamples = 0;
  const clipDurationsSec: number[] = [];
  for (const clip of clips) {
    const safeClip = clip ?? new Float32Array(0);
    totalClipSamples += safeClip.length;
    clipDurationsSec.push(safeClip.length / sr);
  }

  const totalSamples = Math.max(1, coldSamples + totalClipSamples + tailSamples);
  const stitched = new Float32Array(totalSamples);
  let offset = coldSamples;
  for (const clip of clips) {
    const safeClip = clip ?? new Float32Array(0);
    stitched.set(safeClip, offset);
    offset += safeClip.length;
  }

  const scenes: Array<{ startSec: number; endSec: number }> = [];
  let cursor = coldSamples / sr;
  scenes.push({
    startSec: 0,
    endSec: Number(cursor.toFixed(4)),
  });

  for (let i = 0; i < clipDurationsSec.length; i++) {
    const dur = clipDurationsSec[i] ?? 0;
    const isLast = i === clipDurationsSec.length - 1;
    const startSec = Number(cursor.toFixed(4));
    cursor += dur + (isLast ? tailSamples / sr : 0);
    const endSec = Number(cursor.toFixed(4));
    scenes.push({
      startSec,
      endSec,
    });
  }

  const totalDurationSec = scenes[scenes.length - 1]?.endSec ?? Number((totalSamples / sr).toFixed(4));

  return {
    stitched,
    sampleRate: sr,
    clipDurationsSec,
    schedule: { scenes, totalDurationSec },
    waveformPeaks: extractWaveformPeaks(stitched, 120),
  };
}

/**
 * Encodes mono Float32 samples into a standards-compliant 16-bit PCM WAV byte array
 * with a proper 44-byte RIFF/WAVE header.
 */
export function encodeFloat32ToWavBytes(samples: Float32Array, sampleRate = 48000): Uint8Array {
  const numChannels = 1;
  const bitsPerSample = 16;
  const dataByteLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, (sampleRate * numChannels * bitsPerSample) / 8, true);
  view.setUint16(32, (numChannels * bitsPerSample) / 8, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let byteOffset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    view.setInt16(byteOffset, int16, true);
    byteOffset += 2;
  }

  return new Uint8Array(buffer);
}

export function encodeFloat32ToWavBlob(samples: Float32Array, sampleRate = 48000): Blob {
  const wavBytes = encodeFloat32ToWavBytes(samples, sampleRate);
  return new Blob([wavBytes.buffer as ArrayBuffer], { type: 'audio/wav' });
}

export interface GeneratedSceneVoiceClip {
  trimmedSamples: Float32Array;
  sampleRate: number;
  trimmedLeadingSec: number;
  trimmedTrailingSec: number;
  voiceName: MaydanTtsVoice;
  modelUsed: string;
}

function isRateLimitResponse(status: number, errorText?: string): boolean {
  if (status === 429) return true;
  const msg = (errorText ?? '').toLowerCase();
  return msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('quota') || msg.includes('rate');
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Combines all scene scripts into a single continuous script payload
 * so the voiceover is generated in ONE single TTS API call.
 * When `continuous` is true, joins with spaces (no newline paragraph breaks)
 * so the TTS narrator never inserts 0.5s+ pauses between scenes.
 */
export function combineSceneScriptsForSingleTts(
  sceneScripts: readonly string[],
  continuous = false
): string {
  return sceneScripts
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .join(continuous ? ' ' : '\n');
}

/**
 * Generates the entire voiceover in ONE SINGLE TTS API call via /api/maydan/tts,
 * auto-retrying if a transient rate-limit occurs, then trimming ONLY dead silence
 * (< 0.01) at the very start and end while preserving soft 35ms edge margins
 * and keeping all natural internal speech pauses intact.
 */
export async function generateMaydanFullVoiceover(params: {
  script: string;
  voiceName: MaydanTtsVoice;
  pace?: 'natural' | 'energetic';
  language?: 'ar' | 'en';
  voiceStylePrompt?: string;
  onRateLimitWait?: () => void;
  retryDelayMs?: number;
  maxRetries?: number;
}): Promise<GeneratedSceneVoiceClip> {
  const retryDelayMs = params.retryDelayMs ?? 2000;
  const maxRetries = params.maxRetries ?? 2;

  let lastErrMsg =
    params.language === 'en' ? 'Failed to generate English voiceover.' : 'تعذر توليد الصوت.';
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const res = await fetch('/api/maydan/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        script: params.script,
        voiceName: params.voiceName,
        ...(params.pace ? { pace: params.pace } : {}),
        ...(params.language ? { language: params.language } : {}),
        ...(params.voiceStylePrompt ? { voiceStylePrompt: params.voiceStylePrompt } : {}),
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      pcmBase64?: string;
      sampleRate?: number;
      voiceName?: MaydanTtsVoice;
      modelUsed?: string;
      dailyQuotaExceeded?: boolean;
      error?: string;
    };

    if (res.ok && data.pcmBase64) {
      const sampleRate = data.sampleRate || 24000;
      const pcmBytes = decodeBase64ToBytes(data.pcmBase64);
      const rawFloat32 = pcm16BytesToFloat32(pcmBytes);
      const trimmed = trimClipEdgesFloat32(
        rawFloat32,
        sampleRate,
        CLIP_EDGE_SILENCE_THRESHOLD,
        CLIP_EDGE_MARGIN_SEC
      );

      return {
        trimmedSamples: trimmed.trimmed,
        sampleRate,
        trimmedLeadingSec: trimmed.trimmedLeadingSec,
        trimmedTrailingSec: trimmed.trimmedTrailingSec,
        voiceName: data.voiceName ?? params.voiceName,
        modelUsed: data.modelUsed ?? 'gemini-3.8-flash-lite-tts',
      };
    }

    lastErrMsg = data.error || `تعذر توليد الصوت (HTTP ${res.status}).`;
    if (
      attempt < maxRetries &&
      !data.dailyQuotaExceeded &&
      isRateLimitResponse(res.status, data.error)
    ) {
      params.onRateLimitWait?.();
      await sleepMs(retryDelayMs * (attempt + 1));
      continue;
    }
    throw new Error(lastErrMsg);
  }

  throw new Error(lastErrMsg);
}

/** @deprecated Prefer generateMaydanFullVoiceover (single combined TTS call). */
export const generateMaydanSceneVoiceover = generateMaydanFullVoiceover;
