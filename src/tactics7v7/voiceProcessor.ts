export interface SilenceTrimOptions {
  sampleRate: number;
  /** RMS threshold below which a 10ms window is considered silence/breath */
  rmsThreshold?: number;
  /** Internal silence gaps longer than this (ms) get compressed */
  maxSilenceMs?: number;
  /** Compressed gap length (ms) replacing long pauses */
  keepSilenceMs?: number;
  /** Edge padding (ms) kept at start and end of voiced segments */
  edgePadMs?: number;
}

/**
 * Pure DSP Silence Trimmer:
 * Strips leading/trailing dead air and compresses internal pauses/breaths
 * exceeding 180ms down to crisp ~80ms transitions with short crossfades.
 */
export function trimSilenceFromPcm(
  samples: Float32Array,
  options: SilenceTrimOptions
): Float32Array {
  const {
    sampleRate,
    rmsThreshold = 0.012,
    maxSilenceMs = 180,
    keepSilenceMs = 80,
    edgePadMs = 30,
  } = options;

  if (samples.length === 0 || sampleRate <= 0) {
    return new Float32Array(0);
  }

  const winSamples = Math.max(1, Math.round((sampleRate * 10) / 1000)); // 10ms analysis windows
  const numWins = Math.ceil(samples.length / winSamples);
  const active = new Uint8Array(numWins);

  for (let w = 0; w < numWins; w++) {
    const start = w * winSamples;
    const end = Math.min(samples.length, start + winSamples);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = samples[i] ?? 0;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    active[w] = rms >= rmsThreshold ? 1 : 0;
  }

  // Find first and last active window
  let firstActive = -1;
  let lastActive = -1;
  for (let w = 0; w < numWins; w++) {
    if (active[w] === 1) {
      if (firstActive === -1) firstActive = w;
      lastActive = w;
    }
  }

  if (firstActive === -1 || lastActive === -1) {
    return new Float32Array(0);
  }

  const padWins = Math.ceil(edgePadMs / 10);
  const startWin = Math.max(0, firstActive - padWins);
  const endWin = Math.min(numWins - 1, lastActive + padWins);

  const maxSilentWins = Math.max(1, Math.floor(maxSilenceMs / 10));
  const keepSilentWins = Math.max(1, Math.floor(keepSilenceMs / 10));

  // Build kept window ranges [fromWin, toWinExclusive]
  const ranges: Array<{ fromSample: number; toSample: number }> = [];
  let cursor = startWin;
  let segStart = startWin;

  while (cursor <= endWin) {
    if (active[cursor] === 0) {
      let silentEnd = cursor;
      while (silentEnd <= endWin && active[silentEnd] === 0) {
        silentEnd++;
      }
      const silentLen = silentEnd - cursor;
      if (silentLen > maxSilentWins && cursor > startWin && silentEnd <= endWin) {
        const halfKeep = Math.floor(keepSilentWins / 2);
        const cutStart = cursor + halfKeep;
        const cutEnd = silentEnd - (keepSilentWins - halfKeep);
        if (cutEnd > cutStart) {
          ranges.push({
            fromSample: segStart * winSamples,
            toSample: Math.min(samples.length, cutStart * winSamples),
          });
          segStart = cutEnd;
        }
      }
      cursor = silentEnd;
    } else {
      cursor++;
    }
  }

  ranges.push({
    fromSample: segStart * winSamples,
    toSample: Math.min(samples.length, (endWin + 1) * winSamples),
  });

  const totalSamples = ranges.reduce(
    (acc, r) => acc + Math.max(0, r.toSample - r.fromSample),
    0
  );
  const out = new Float32Array(totalSamples);
  const fadeSamples = Math.min(Math.round((sampleRate * 6) / 1000), 144);

  let writeOffset = 0;
  for (let rIdx = 0; rIdx < ranges.length; rIdx++) {
    const r = ranges[rIdx]!;
    const len = Math.max(0, r.toSample - r.fromSample);
    for (let i = 0; i < len; i++) {
      let sample = samples[r.fromSample + i] ?? 0;
      if (i < fadeSamples && rIdx > 0) {
        sample *= i / fadeSamples;
      }
      if (i >= len - fadeSamples && rIdx < ranges.length - 1) {
        sample *= (len - 1 - i) / fadeSamples;
      }
      out[writeOffset + i] = sample;
    }
    writeOffset += len;
  }

  return out;
}

/**
 * Pure linear speed acceleration helper (e.g. 1.12x pacing) returning resampled PCM.
 */
export function resamplePcmSpeed(samples: Float32Array, speed: number): Float32Array {
  const safeSpeed = Math.max(0.5, Math.min(2.0, speed));
  if (samples.length === 0 || Math.abs(safeSpeed - 1.0) < 1e-4) {
    return samples;
  }
  const outLen = Math.max(1, Math.floor(samples.length / safeSpeed));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const srcIdx = i * safeSpeed;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(samples.length - 1, i0 + 1);
    const frac = srcIdx - i0;
    const s0 = samples[i0] ?? 0;
    const s1 = samples[i1] ?? s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

export interface SceneClipInput {
  sceneStartSec: number;
  sceneEndSec: number;
  samples: Float32Array;
}

export interface PlacedSceneClip {
  startSec: number;
  endSec: number;
  samples: Float32Array;
}

export interface AssembledVoiceTimeline {
  sampleRate: number;
  totalVoiceDurationSec: number;
  placements: PlacedSceneClip[];
  buffer: Float32Array;
}

/**
 * Places trimmed & speed-adjusted scene clips onto a tight 33.0s master buffer
 * so there is zero dead air and all 7 clips finish cleanly before the 31.5s-33.0s fade-out
 * (total spoken span ~28s).
 */
export function assembleVoiceTimeline(
  clips: SceneClipInput[],
  sampleRate: number,
  totalTimelineSec = 33.0,
  fadeStartSec = 31.5
): AssembledVoiceTimeline {
  const totalSamples = Math.round(totalTimelineSec * sampleRate);
  const master = new Float32Array(totalSamples);
  const placements: PlacedSceneClip[] = [];

  let prevEndSec = 0.0;
  for (const clip of clips) {
    if (clip.samples.length === 0) continue;
    const durSec = clip.samples.length / sampleRate;
    // Start slightly after scene boundary (0.08s) or immediately after previous clip
    const desiredStartSec = Math.max(prevEndSec + 0.06, clip.sceneStartSec + 0.08);
    const startSec = Math.min(desiredStartSec, Math.max(0, totalTimelineSec - 0.5 - durSec));
    const startIdx = Math.max(0, Math.round(startSec * sampleRate));

    for (let i = 0; i < clip.samples.length; i++) {
      const dst = startIdx + i;
      if (dst >= totalSamples) break;
      master[dst] = Math.max(-1, Math.min(1, (master[dst] ?? 0) + (clip.samples[i] ?? 0)));
    }

    const actualEnd = Math.min(totalTimelineSec, startSec + durSec);
    placements.push({
      startSec,
      endSec: actualEnd,
      samples: clip.samples,
    });
    prevEndSec = actualEnd;
  }

  // Apply clean fade-out across 31.5s -> 33.0s
  const fadeStartIdx = Math.round(fadeStartSec * sampleRate);
  const fadeLen = Math.max(1, totalSamples - fadeStartIdx);
  for (let i = fadeStartIdx; i < totalSamples; i++) {
    const p = (i - fadeStartIdx) / fadeLen;
    master[i] = (master[i] ?? 0) * (1 - p);
  }

  const firstStart = placements[0]?.startSec ?? 0;
  const lastEnd = placements[placements.length - 1]?.endSec ?? 0;

  return {
    sampleRate,
    totalVoiceDurationSec: Math.max(0, lastEnd - firstStart),
    placements,
    buffer: master,
  };
}
