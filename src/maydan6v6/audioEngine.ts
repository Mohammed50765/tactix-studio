import {
  BeatEndsTuple,
  CLIP_EDGE_MARGIN_SEC,
  CLIP_EDGE_SILENCE_THRESHOLD,
  DEFAULT_BEAT_ENDS,
  DEFAULT_SFX_VOLUME,
  INTER_SCENE_BREATH_SEC,
  OUTRO_BREATH_SEC,
  SceneSchedule,
  SILENCE_AMPLITUDE_THRESHOLD,
  TARGET_AUDIO_SAMPLE_RATE,
  TRAILING_BREATH_SEC,
  analyzeSpeechPausesAndWaveform,
  clampVoiceSpeed,
  computeAudioClockTime,
  extractWaveformPeaks,
  getTotalDuration,
  scheduleToBeatEnds,
  toSceneSchedule,
} from './beats';
import {
  encodeFloat32ToWavBlob,
  stitchSceneClipsFloat32,
  timeScalePitchPreservingFloat32,
  trimClipEdgesFloat32,
} from './ttsClient';
import { MaydanPresetId } from './presets';

export type NaturalSfxType =
  | 'kickPass'
  | 'shotKick'
  | 'refereeFreezeThud'
  | 'tapeRewindWhoosh'
  | 'tacticalWhoosh'
  | 'warningPulse'
  | 'wallLockSnap'
  | 'goalChime'
  | 'cardPop';

export interface ScheduledNaturalSfx {
  id: string;
  timeSec: number;
  type: NaturalSfxType;
}

/**
 * Computes ALL natural pitch SFX cues dynamically from exact scene boundaries
 * (sceneStart[i] & clipDur[i] = sceneEnd[i] - sceneStart[i]) — NEVER hardcoded seconds.
 */
export function buildScheduledSfx(
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = DEFAULT_BEAT_ENDS,
  presetId: MaydanPresetId = '7v7-231'
): ScheduledNaturalSfx[] {
  const schedule = toSceneSchedule(beatEndsOrSchedule);
  const s = schedule.scenes;
  const dur = (i: number) => {
    const sc = s[i];
    return sc ? Math.max(0.2, sc.endSec - sc.startSec) : 1.0;
  };
  const start = (i: number) => s[i]?.startSec ?? 0;

  if (presetId === '5v5-121' && s.length >= 7) {
    const cues5v5: ScheduledNaturalSfx[] = [
      // Phase 1 [0.00–0.08]: 2 crisp passes -> instant contrast cut warning pulse
      { id: '5v5-p1-pass1', timeSec: start(0) + 0.12 * dur(0), type: 'kickPass' },
      { id: '5v5-p1-pass2', timeSec: start(0) + 0.34 * dur(0), type: 'kickPass' },
      { id: '5v5-p1-contrast', timeSec: start(0) + 0.52 * dur(0), type: 'warningPulse' },
      // Phase 2 [0.08–0.21]: smooth reset whoosh + diamond tether lock
      { id: '5v5-p2-reset', timeSec: start(1) + 0.08 * dur(1), type: 'tacticalWhoosh' },
      { id: '5v5-p2-tether', timeSec: start(1) + 0.72 * dur(1), type: 'wallLockSnap' },
      // Phase 3 [0.21–0.34]: forced pass -> interception freeze thud
      { id: '5v5-p3-forced', timeSec: start(2) + 0.56 * dur(2), type: 'kickPass' },
      { id: '5v5-p3-intercept', timeSec: start(2) + 0.72 * dur(2), type: 'refereeFreezeThud' },
      // Phase 4 [0.34–0.47]: moving diamond whoosh + GK->DEF->RW synchronized passes
      { id: '5v5-p4-shift', timeSec: start(3) + 0.10 * dur(3), type: 'tacticalWhoosh' },
      { id: '5v5-p4-pass1', timeSec: start(3) + 0.24 * dur(3), type: 'kickPass' },
      { id: '5v5-p4-pass2', timeSec: start(3) + 0.56 * dur(3), type: 'kickPass' },
      // Phase 5 [0.47–0.71]: triangle build pass -> pull down line -> layoff -> finish shot
      { id: '5v5-p5-tri-pass', timeSec: start(4) + 0.28 * dur(4), type: 'kickPass' },
      { id: '5v5-p5-pull-whoosh', timeSec: start(4) + 0.67 * dur(4), type: 'tacticalWhoosh' },
      { id: '5v5-p5-layoff', timeSec: start(4) + 0.80 * dur(4), type: 'kickPass' },
      { id: '5v5-p5-finish', timeSec: start(4) + 0.90 * dur(4), type: 'shotKick' },
      // Phase 6 [0.71–0.89]: danger turnover pulse -> corrective replay rewind -> emerald lock snap
      { id: '5v5-p6-danger', timeSec: start(5) + 0.06 * dur(5), type: 'warningPulse' },
      { id: '5v5-p6-replay', timeSec: start(5) + 0.28 * dur(5), type: 'tapeRewindWhoosh' },
      { id: '5v5-p6-lock', timeSec: start(5) + 0.74 * dur(5), type: 'wallLockSnap' },
      // Phase 7 [0.89–1.00]: Golden Rule Banner pop
      { id: '5v5-p7-banner', timeSec: start(6) + 0.44 * dur(6), type: 'cardPop' },
    ];
    return cues5v5.map((c) => ({ ...c, timeSec: Number(c.timeSec.toFixed(4)) }));
  }

  if (presetId === 'blind-side-001' && s.length >= 6) {
    const cuesBlindSide: ScheduledNaturalSfx[] = [
      // Scene 1 (00:00–00:03): opening hook pass tap + crisp attention accent
      { id: 'bs-s1-open-tap', timeSec: start(0) + 0.14 * dur(0), type: 'kickPass' },
      { id: 'bs-s1-hook-pop', timeSec: start(0) + 0.42 * dur(0), type: 'cardPop' },
      // Scene 2 (00:03–00:08): tactical freeze thud as attention cone + blind-side zone lock in
      { id: 'bs-s2-zone-focus', timeSec: start(1) + 0.22 * dur(1), type: 'refereeFreezeThud' },
      // Scene 3 (00:08–00:14): ball carry tap + defender fixation snap
      { id: 'bs-s3-carry-tap', timeSec: start(2) + 0.18 * dur(2), type: 'kickPass' },
      { id: 'bs-s3-trigger-lock', timeSec: start(2) + 0.76 * dur(2), type: 'wallLockSnap' },
      // Scene 4 (00:14–00:21): diagonal burst tactical whoosh + emerald space bloom chime
      { id: 'bs-s4-burst-whoosh', timeSec: start(3) + 0.14 * dur(3), type: 'tacticalWhoosh' },
      { id: 'bs-s4-space-bloom', timeSec: start(3) + 0.56 * dur(3), type: 'goalChime' },
      // Scene 5 (00:21–00:27): weighted through-ball kick + clean stride reception snap
      { id: 'bs-s5-pass-kick', timeSec: start(4) + 0.15 * dur(4), type: 'kickPass' },
      { id: 'bs-s5-receive-lock', timeSec: start(4) + 0.68 * dur(4), type: 'wallLockSnap' },
      // Scene 6 (00:27–00:34): full-sequence replay kick + payoff formula banner pop
      { id: 'bs-s6-replay-kick', timeSec: start(5) + 0.46 * dur(5), type: 'kickPass' },
      { id: 'bs-s6-formula-pop', timeSec: start(5) + 0.72 * dur(5), type: 'cardPop' },
    ];
    return cuesBlindSide.map((c) => ({ ...c, timeSec: Number(c.timeSec.toFixed(4)) }));
  }

  if (presetId === 'position-001' && s.length >= 6) {
    const cuesPosition001: ScheduledNaturalSfx[] = [
      // Scene 1 (0:00.0–0:02.5): gold call ring ping + 0:00.8 crimson shatter error buzz
      { id: 'pos001-s1-call-ping', timeSec: start(0) + 0.24 * dur(0), type: 'cardPop' },
      { id: 'pos001-s1-shatter-buzz', timeSec: start(0) + (0.8 / 2.5) * dur(0), type: 'warningPulse' },
      // Scene 2 (0:02.5–0:09.0): doomed pass tap -> 0:05.0 interception thud + danger pulse -> 0:08.7 rewind whoosh
      { id: 'pos001-s2-pass-tap', timeSec: start(1) + 0.18 * dur(1), type: 'kickPass' },
      { id: 'pos001-s2-intercept-thud', timeSec: start(1) + (2.5 / 6.5) * dur(1), type: 'refereeFreezeThud' },
      { id: 'pos001-s2-danger-pulse', timeSec: start(1) + (2.55 / 6.5) * dur(1), type: 'warningPulse' },
      { id: 'pos001-s2-rewind-whoosh', timeSec: start(1) + (6.2 / 6.5) * dur(1), type: 'tapeRewindWhoosh' },
      // Scene 3 (0:09.0–0:15.5): 0:10.0 radar scan ping + emerald passing lane lock
      { id: 'pos001-s3-radar-ping', timeSec: start(2) + (1.0 / 6.5) * dur(2), type: 'goalChime' },
      { id: 'pos001-s3-lane-lock', timeSec: start(2) + 0.66 * dur(2), type: 'wallLockSnap' },
      // Scene 4 (0:15.5–0:22.5): 0:16.8 one-touch pass impact + forward break swoosh + 3 gold lanes burst
      { id: 'pos001-s4-pass-impact', timeSec: start(3) + (1.3 / 7.0) * dur(3), type: 'kickPass' },
      { id: 'pos001-s4-break-swoosh', timeSec: start(3) + 0.22 * dur(3), type: 'tacticalWhoosh' },
      { id: 'pos001-s4-lanes-burst', timeSec: start(3) + 0.62 * dur(3), type: 'goalChime' },
      // Scene 5 (0:22.5–0:26.0): 3 crisp sequential UI clicks as the 3 rule bullets illuminate
      { id: 'pos001-s5-click-1', timeSec: start(4), type: 'cardPop' },
      { id: 'pos001-s5-click-2', timeSec: start(4) + (0.8 / 3.5) * dur(4), type: 'cardPop' },
      { id: 'pos001-s5-click-3', timeSec: start(4) + (1.6 / 3.5) * dur(4), type: 'wallLockSnap' },
      // Scene 6 (0:26.0–0:30.0): debate paths swoosh + EP 01/11 bar pop
      { id: 'pos001-s6-debate-swoosh', timeSec: start(5) + 0.12 * dur(5), type: 'tacticalWhoosh' },
      { id: 'pos001-s6-series-pop', timeSec: start(5) + 0.52 * dur(5), type: 'cardPop' },
    ];
    return cuesPosition001.map((c) => ({ ...c, timeSec: Number(c.timeSec.toFixed(4)) }));
  }

  if (presetId === '7v7-321' && s.length >= 5) {
    const cues7v7_321: ScheduledNaturalSfx[] = [
      // Scene 1 (00:00–00:03): immediate red lock-line warning on flat back 3
      { id: '321-s1-flat-warning', timeSec: start(0) + 0.06 * dur(0), type: 'warningPulse' },
      // Scene 2 (00:03–00:11): isolated striker thud (~00:05) + midfield exhaustion pulse (~00:08)
      { id: '321-s2-striker-trap', timeSec: start(1) + 0.25 * dur(1), type: 'refereeFreezeThud' },
      { id: '321-s2-mid-exhaust', timeSec: start(1) + 0.625 * dur(1), type: 'warningPulse' },
      // Scene 3 (00:11–00:28): header morph -> ball right -> RB sprint -> LB+CB lock -> RM surge -> LM anchor
      { id: '321-s3-morph-pop', timeSec: start(2) + (1.0 / 17.0) * dur(2), type: 'cardPop' },
      { id: '321-s3-pass-right', timeSec: start(2) + (3.6 / 17.0) * dur(2), type: 'kickPass' },
      { id: '321-s3-rb-sprint', timeSec: start(2) + (4.2 / 17.0) * dur(2), type: 'tacticalWhoosh' },
      { id: '321-s3-shield-lock', timeSec: start(2) + (7.2 / 17.0) * dur(2), type: 'wallLockSnap' },
      { id: '321-s3-rm-surge', timeSec: start(2) + (11.2 / 17.0) * dur(2), type: 'tacticalWhoosh' },
      { id: '321-s3-lm-anchor', timeSec: start(2) + (14.2 / 17.0) * dur(2), type: 'cardPop' },
      // Scene 4 (00:28–00:37): left mirror pass, sprint, shield lock, & golden rule pop
      { id: '321-s4-mirror-pass', timeSec: start(3) + 0.08 * dur(3), type: 'kickPass' },
      { id: '321-s4-mirror-sprint', timeSec: start(3) + 0.20 * dur(3), type: 'tacticalWhoosh' },
      { id: '321-s4-mirror-lock', timeSec: start(3) + 0.45 * dur(3), type: 'wallLockSnap' },
      { id: '321-s4-rule-pop', timeSec: start(3) + 0.72 * dur(3), type: 'cardPop' },
      // Scene 5 (00:37–00:42): closing question pop
      { id: '321-s5-question-pop', timeSec: start(4) + 0.08 * dur(4), type: 'cardPop' },
    ];
    return cues7v7_321.map((c) => ({ ...c, timeSec: Number(c.timeSec.toFixed(4)) }));
  }

  const cues: ScheduledNaturalSfx[] = [
    // Scene 1: smooth build-up passes + counter-attack snap-cut at 0.55 * clipDur[0]
    { id: 's1-pass-1', timeSec: start(0) + 0.08 * dur(0), type: 'kickPass' },
    { id: 's1-pass-2', timeSec: start(0) + 0.30 * dur(0), type: 'kickPass' },
    { id: 's1-cut-warning', timeSec: start(0) + 0.55 * dur(0), type: 'warningPulse' },

    // Scene 2: intercepted pass + freeze-thud at 0.62 * clipDur[1]
    { id: 's2-pass-intercepted', timeSec: start(1) + 0.52 * dur(1), type: 'kickPass' },
    { id: 's2-freeze-thud', timeSec: start(1) + 0.62 * dur(1), type: 'refereeFreezeThud' },

    // Scene 3: rewind whoosh at sceneStart[2] + midfield pass
    { id: 's3-rewind-whoosh', timeSec: start(2), type: 'tapeRewindWhoosh' },
    { id: 's3-pass-cm', timeSec: start(2) + 0.55 * dur(2), type: 'kickPass' },

    // Scene 4: triangle whoosh at 0.35 * clipDur[3], wing pass, & rising shot + net swish at 0.85 * clipDur[3]
    { id: 's4-triangle-whoosh', timeSec: start(3) + 0.35 * dur(3), type: 'tacticalWhoosh' },
    { id: 's4-pass-rw', timeSec: start(3) + 0.62 * dur(3), type: 'kickPass' },
    { id: 's4-shot', timeSec: start(3) + 0.85 * dur(3), type: 'shotKick' },

    // Scene 5: 3 vs 2 warning pulse at 0.28 * clipDur[4] & 4-man wall lock-snap at 0.58 * clipDur[4]
    { id: 's5-warning-pulse', timeSec: start(4) + 0.28 * dur(4), type: 'warningPulse' },
    { id: 's5-wall-lock-snap', timeSec: start(4) + 0.58 * dur(4), type: 'wallLockSnap' },
  ];

  return cues.map((c) => ({
    ...c,
    timeSec: Number(c.timeSec.toFixed(4)),
  }));
}

export function findCrossedSfxCues(
  prevSec: number,
  nextSec: number,
  cues: ScheduledNaturalSfx[]
): ScheduledNaturalSfx[] {
  if (nextSec < prevSec) return [];
  if (nextSec - prevSec > 0.65 && prevSec >= 0) return [];
  return cues.filter((c) => c.timeSec > prevSec && c.timeSec <= nextSec);
}

/**
 * Pure leading-silence index scanner (kept for unit tests & edge checks).
 */
export function findLeadingSilenceEndIndex(
  channelDataList: Float32Array[],
  threshold = SILENCE_AMPLITUDE_THRESHOLD,
  padSamples = 0
): number {
  const numChannels = channelDataList.length;
  if (numChannels === 0) return 0;
  const len = channelDataList[0]?.length ?? 0;
  if (len === 0) return 0;

  for (let i = 0; i < len; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = channelDataList[ch]?.[i] ?? 0;
      if (Math.abs(sample) >= threshold) {
        return Math.max(0, i - padSamples);
      }
    }
  }
  return 0;
}

export function findTrailingSilenceStartIndex(
  channelDataList: Float32Array[],
  threshold = SILENCE_AMPLITUDE_THRESHOLD,
  breathSamples = 0,
  minIndex = 0
): number {
  const numChannels = channelDataList.length;
  if (numChannels === 0) return 0;
  const len = channelDataList[0]?.length ?? 0;
  if (len === 0) return 0;

  for (let i = len - 1; i >= minIndex; i--) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = channelDataList[ch]?.[i] ?? 0;
      if (Math.abs(sample) >= threshold) {
        return Math.min(len, i + 1 + breathSamples);
      }
    }
  }
  return len;
}

export function trimSilenceFromBuffer(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  threshold = SILENCE_AMPLITUDE_THRESHOLD,
  trailingBreathSec = TRAILING_BREATH_SEC
): { buffer: AudioBuffer; trimmedLeadingSec: number; trimmedTrailingSec: number } {
  const channels: Float32Array[] = [];
  for (let c = 0; c < source.numberOfChannels; c++) {
    channels.push(source.getChannelData(c));
  }
  const padSamples = Math.round(source.sampleRate * CLIP_EDGE_MARGIN_SEC);
  const startIdx = findLeadingSilenceEndIndex(channels, threshold, padSamples);
  const breathSamples = Math.round(source.sampleRate * trailingBreathSec);
  const endIdx = findTrailingSilenceStartIndex(channels, threshold, breathSamples, startIdx);
  const newLen = Math.max(1, endIdx - startIdx);

  const out = ctx.createBuffer(source.numberOfChannels, newLen, source.sampleRate);
  const fadeInSamples = Math.min(Math.round(source.sampleRate * 0.005), newLen);
  const fadeOutSamples = Math.min(Math.round(source.sampleRate * 0.015), newLen);

  for (let c = 0; c < source.numberOfChannels; c++) {
    const src = channels[c]!;
    const dst = out.getChannelData(c);
    dst.set(src.subarray(startIdx, startIdx + newLen));
    for (let i = 0; i < fadeInSamples; i++) {
      dst[i] = (dst[i] ?? 0) * (i / fadeInSamples);
    }
    for (let i = 0; i < fadeOutSamples; i++) {
      const idx = newLen - 1 - i;
      dst[idx] = (dst[idx] ?? 0) * (i / fadeOutSamples);
    }
  }

  return {
    buffer: out,
    trimmedLeadingSec: startIdx / source.sampleRate,
    trimmedTrailingSec: Math.max(0, (source.length - endIdx) / source.sampleRate),
  };
}

/**
 * Generates deterministic subtle filtered open-pitch/turf air ambience (zero music).
 */
function createTurfAmbienceBuffer(ctx: BaseAudioContext, durationSec = 4.0): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * durationSec));
  const buf = ctx.createBuffer(2, len, sr);

  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let seed = ch === 0 ? 44117 : 98213;
    let lp1 = 0;
    let lp2 = 0;
    let bp = 0;

    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 4294967296) * 2 - 1;
      lp1 = lp1 * 0.96 + white * 0.04;
      lp2 = lp2 * 0.992 + lp1 * 0.008;
      bp = lp1 - lp2;
      const airSwell = 0.85 + 0.15 * Math.sin((i / len) * Math.PI * 2 + ch * 1.4);
      data[i] = Math.max(-0.85, Math.min(0.85, (lp2 * 0.7 + bp * 0.45) * 1.8 * airSwell));
    }

    const seam = Math.min(Math.floor(sr * 0.1), Math.floor(len / 4));
    for (let i = 0; i < seam; i++) {
      const k = i / seam;
      data[i] = (data[i] ?? 0) * k + (data[len - seam + i] ?? 0) * (1 - k);
    }
  }

  return buf;
}

/**
 * Generates a subtle, modern cinematic sports underscore bed (108 BPM muted sub-pulse + warm D5 harmonic pad)
 * used EXCLUSIVELY for Project 001 ('blind-side-001') so existing 7v7-231 and 5v5-121 remain 100% music-free.
 */
function createCinematicSportsBedBuffer(ctx: BaseAudioContext, durationSec: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const safeDur = Math.max(1.0, durationSec);
  const len = Math.max(1, Math.ceil(sr * safeDur));
  const buf = ctx.createBuffer(2, len, sr);
  const beatDur = 60 / 108; // 108 BPM clean tactical rhythm

  const left = buf.getChannelData(0);
  const right = buf.getChannelData(1);

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const progress = t / safeDur;

    // Gentle energy arc: restrained in hook/position, lifts subtly on diagonal burst & pass, resolves cleanly
    const arc =
      progress < 0.1
        ? 0.55 + 0.45 * (progress / 0.1)
        : progress < 0.42
          ? 0.72
          : progress < 0.78
            ? 0.72 + 0.28 * Math.sin(((progress - 0.42) / 0.36) * Math.PI)
            : 0.78 * (1 - Math.max(0, (progress - 0.88) / 0.12));

    // Soft rhythmic sub-pulse on each beat (very subtle, rounded envelope)
    const beatPhase = (t % beatDur) / beatDur;
    const pulseEnv = Math.exp(-beatPhase * 7.5);
    const subPulse = Math.sin(2 * Math.PI * 55 * t) * pulseEnv * 0.42;

    // Warm dark sports pad (D2 73.42 Hz + A2 110 Hz + soft D3 146.83 Hz harmonic)
    const padL =
      Math.sin(2 * Math.PI * 73.42 * t) * 0.34 +
      Math.sin(2 * Math.PI * 110.0 * t + 0.3) * 0.22 +
      Math.sin(2 * Math.PI * 146.83 * t + 0.9) * 0.10;
    const padR =
      Math.sin(2 * Math.PI * 73.42 * t + 0.12) * 0.34 +
      Math.sin(2 * Math.PI * 110.0 * t + 0.85) * 0.22 +
      Math.sin(2 * Math.PI * 146.83 * t + 1.45) * 0.10;

    // Subtle off-beat muted tick (only during active burst scenes 0.40..0.80)
    const activeTick = progress >= 0.40 && progress <= 0.80 ? 1 : 0;
    const halfBeat = ((t + beatDur * 0.5) % beatDur) / beatDur;
    const tickEnv = Math.exp(-halfBeat * 28);
    const tick = activeTick * Math.sin(2 * Math.PI * 220 * t) * tickEnv * 0.12;

    const fadeIn = Math.min(1, t / 0.35);
    const fadeOut = Math.min(1, Math.max(0, (safeDur - t) / 0.65));
    const env = arc * fadeIn * fadeOut;

    left[i] = Math.max(-0.9, Math.min(0.9, (subPulse + padL + tick) * env));
    right[i] = Math.max(-0.9, Math.min(0.9, (subPulse + padR + tick) * env));
  }

  return buf;
}

function createNoiseBurstBuffer(ctx: BaseAudioContext, durationSec: number, seedInit = 12345): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = seedInit;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 4294967296) * 2 - 1;
  }
  return buf;
}

/**
 * Schedules a single realistic natural pitch SFX cue onto any BaseAudioContext
 * (works identically on live AudioContext for preview and OfflineAudioContext for MP4 export).
 */
export function scheduleNaturalSfxOnContext(
  ctx: BaseAudioContext,
  destination: AudioNode,
  type: NaturalSfxType,
  whenSec: number
): void {
  const t = Math.max(0, whenSec);

  switch (type) {
    case 'kickPass': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.085);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.62, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(g);
      g.connect(destination);
      osc.start(t);
      osc.stop(t + 0.12);

      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.04, 1901);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 650;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.18, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      nSrc.connect(filt);
      filt.connect(ng);
      ng.connect(destination);
      nSrc.start(t);
      break;
    }

    case 'shotKick': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(205, t);
      osc.frequency.exponentialRampToValueAtTime(40, t + 0.16);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.92, t + 0.007);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
      osc.connect(g);
      g.connect(destination);
      osc.start(t);
      osc.stop(t + 0.22);

      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.32, 2480);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 1.4;
      filt.frequency.setValueAtTime(1850, t + 0.14);
      filt.frequency.exponentialRampToValueAtTime(760, t + 0.42);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, t + 0.13);
      ng.gain.linearRampToValueAtTime(0.38, t + 0.18);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
      nSrc.connect(filt);
      filt.connect(ng);
      ng.connect(destination);
      nSrc.start(t + 0.13);
      break;
    }

    case 'refereeFreezeThud': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(118, t);
      osc.frequency.exponentialRampToValueAtTime(44, t + 0.2);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.68, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(destination);
      osc.start(t);
      osc.stop(t + 0.26);

      const wOsc = ctx.createOscillator();
      const wg = ctx.createGain();
      wOsc.type = 'sine';
      wOsc.frequency.setValueAtTime(1020, t);
      wOsc.frequency.exponentialRampToValueAtTime(840, t + 0.11);
      wg.gain.setValueAtTime(0.001, t);
      wg.gain.linearRampToValueAtTime(0.11, t + 0.012);
      wg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      wOsc.connect(wg);
      wg.connect(destination);
      wOsc.start(t);
      wOsc.stop(t + 0.13);
      break;
    }

    case 'tapeRewindWhoosh': {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.55, 1100);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 2.4;
      filt.frequency.setValueAtTime(360, t);
      filt.frequency.exponentialRampToValueAtTime(2200, t + 0.36);
      filt.frequency.exponentialRampToValueAtTime(520, t + 0.52);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.45, t + 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.54);

      nSrc.connect(filt);
      filt.connect(g);
      g.connect(destination);
      nSrc.start(t);

      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(180, t);
      osc.frequency.exponentialRampToValueAtTime(760, t + 0.42);
      og.gain.setValueAtTime(0.001, t);
      og.gain.linearRampToValueAtTime(0.16, t + 0.1);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
      osc.connect(og);
      og.connect(destination);
      osc.start(t);
      osc.stop(t + 0.48);
      break;
    }

    case 'tacticalWhoosh': {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.42, 2020);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 1.6;
      filt.frequency.setValueAtTime(420, t);
      filt.frequency.exponentialRampToValueAtTime(1250, t + 0.22);
      filt.frequency.exponentialRampToValueAtTime(380, t + 0.4);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.28, t + 0.1);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.41);

      nSrc.connect(filt);
      filt.connect(g);
      g.connect(destination);
      nSrc.start(t);
      break;
    }

    case 'warningPulse': {
      [0, 0.24].forEach((offset) => {
        const onset = t + offset;
        const osc = ctx.createOscillator();
        const filt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(122, onset);
        osc.frequency.exponentialRampToValueAtTime(88, onset + 0.18);
        filt.type = 'lowpass';
        filt.frequency.value = 340;
        g.gain.setValueAtTime(0.001, onset);
        g.gain.linearRampToValueAtTime(0.32, onset + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, onset + 0.2);
        osc.connect(filt);
        filt.connect(g);
        g.connect(destination);
        osc.start(onset);
        osc.stop(onset + 0.22);
      });
      break;
    }

    case 'wallLockSnap': {
      const thud = ctx.createOscillator();
      const tg = ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(130, t);
      thud.frequency.exponentialRampToValueAtTime(54, t + 0.11);
      tg.gain.setValueAtTime(0.001, t);
      tg.gain.linearRampToValueAtTime(0.55, t + 0.005);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      thud.connect(tg);
      tg.connect(destination);
      thud.start(t);
      thud.stop(t + 0.14);

      const snap = ctx.createOscillator();
      const sg = ctx.createGain();
      snap.type = 'triangle';
      snap.frequency.setValueAtTime(920, t);
      snap.frequency.exponentialRampToValueAtTime(280, t + 0.045);
      sg.gain.setValueAtTime(0.3, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      snap.connect(sg);
      sg.connect(destination);
      snap.start(t);
      snap.stop(t + 0.06);
      break;
    }

    case 'goalChime': {
      [587.33, 880].forEach((freq, idx) => {
        const onset = t + idx * 0.06;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, onset);
        g.gain.setValueAtTime(0.001, onset);
        g.gain.linearRampToValueAtTime(0.24, onset + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, onset + 0.34);
        osc.connect(g);
        g.connect(destination);
        osc.start(onset);
        osc.stop(onset + 0.36);
      });
      break;
    }

    case 'cardPop': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, t);
      osc.frequency.exponentialRampToValueAtTime(660, t + 0.055);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.26, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g);
      g.connect(destination);
      osc.start(t);
      osc.stop(t + 0.1);
      break;
    }
  }
}

/**
 * Resamples any mono Float32 PCM clip cleanly to 48000 Hz at strict 1.00x speed
 * using OfflineAudioContext polyphase resampling (zero speedup, zero pitch distortion).
 */
export async function resampleMonoTo48kHz(
  samples: Float32Array,
  sourceSampleRate: number
): Promise<Float32Array> {
  const safeSrcSr = Math.max(8000, sourceSampleRate || 24000);
  if (safeSrcSr === TARGET_AUDIO_SAMPLE_RATE) {
    return new Float32Array(samples);
  }
  const durationSec = samples.length / safeSrcSr;
  const targetLen = Math.max(1, Math.round(durationSec * TARGET_AUDIO_SAMPLE_RATE));

  const helperCtx = new OfflineAudioContext(1, Math.max(1, samples.length), safeSrcSr);
  const srcBuf = helperCtx.createBuffer(1, Math.max(1, samples.length), safeSrcSr);
  srcBuf.getChannelData(0).set(samples);

  const outCtx = new OfflineAudioContext(1, targetLen, TARGET_AUDIO_SAMPLE_RATE);
  const srcNode = outCtx.createBufferSource();
  srcNode.buffer = srcBuf;
  srcNode.playbackRate.value = 1.0;
  srcNode.connect(outCtx.destination);
  srcNode.start(0);
  const rendered = await outCtx.startRendering();
  return new Float32Array(rendered.getChannelData(0));
}

/**
 * Resamples any decoded AudioBuffer cleanly to mono 48000 Hz at strict 1.00x speed.
 */
export async function resampleAudioBufferTo48kHzMono(sourceBuffer: AudioBuffer): Promise<AudioBuffer> {
  const mono = new Float32Array(sourceBuffer.length);
  const chCount = Math.max(1, sourceBuffer.numberOfChannels);
  for (let c = 0; c < chCount; c++) {
    const chData = sourceBuffer.getChannelData(c);
    for (let i = 0; i < sourceBuffer.length; i++) {
      mono[i] = (mono[i] ?? 0) + (chData[i] ?? 0) / chCount;
    }
  }

  const samples48k = await resampleMonoTo48kHz(mono, sourceBuffer.sampleRate);
  const outCtx = new OfflineAudioContext(1, samples48k.length, TARGET_AUDIO_SAMPLE_RATE);
  const buf = outCtx.createBuffer(1, samples48k.length, TARGET_AUDIO_SAMPLE_RATE);
  buf.getChannelData(0).set(samples48k);
  return buf;
}

/**
 * Renders the complete stereo mixed soundtrack (48kHz stitched voiceover + ultra-low 0.03 turf ambience
 * + dynamically scene-locked natural pitch SFX scaled by sfxVolume) offline using 48000 Hz OfflineAudioContext.
 */
export async function renderOfflineMixedAudio(params: {
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule;
  sfxVolume: number;
  voiceBuffer: AudioBuffer | null;
  sampleRate?: number;
  durationSecOverride?: number;
  presetId?: MaydanPresetId;
  customSfxCues?: ScheduledNaturalSfx[];
}): Promise<AudioBuffer> {
  const {
    beatEndsOrSchedule,
    sfxVolume,
    voiceBuffer,
    sampleRate = TARGET_AUDIO_SAMPLE_RATE,
    durationSecOverride,
    presetId = '7v7-231',
    customSfxCues,
  } = params;
  const durationSec =
    durationSecOverride ?? (voiceBuffer ? voiceBuffer.duration : getTotalDuration(beatEndsOrSchedule));
  const totalSamples = Math.max(1, Math.ceil(durationSec * sampleRate));

  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  // 1. Ultra-low filtered open-pitch turf ambience (gain = 0.03, scaled if sfx muted)
  const ambBuf = createTurfAmbienceBuffer(offline, 4.0);
  const ambSrc = offline.createBufferSource();
  ambSrc.buffer = ambBuf;
  ambSrc.loop = true;
  const ambGain = offline.createGain();
  const baseAmb = sfxVolume > 0 ? 0.03 : 0;
  ambGain.gain.setValueAtTime(baseAmb, 0);
  const fadeStart = Math.max(0, durationSec - 1.2);
  ambGain.gain.setValueAtTime(baseAmb, fadeStart);
  ambGain.gain.linearRampToValueAtTime(0, durationSec);
  ambSrc.connect(ambGain);
  ambGain.connect(offline.destination);
  ambSrc.start(0);

  // 1b. Subtle cinematic sports underscore bed EXCLUSIVELY for 'blind-side-001' (108 BPM).
  // '7v7-231', '5v5-121', 'position-001', and Factory/Star Reels stay 100% music-free (voiceover + clean SFX only).
  if (presetId === 'blind-side-001' && !customSfxCues && sfxVolume > 0) {
    const bedBuf = createCinematicSportsBedBuffer(offline, durationSec);
    const bedSrc = offline.createBufferSource();
    bedSrc.buffer = bedBuf;
    const bedGain = offline.createGain();
    const bedLevel = Math.min(0.055, 0.042 * Math.max(0.4, Math.min(1.2, sfxVolume / 0.28)));
    bedGain.gain.setValueAtTime(bedLevel, 0);
    bedSrc.connect(bedGain);
    bedGain.connect(offline.destination);
    bedSrc.start(0);
  }

  // 2. Dynamically scene-locked natural pitch SFX bus
  const sfxBus = offline.createGain();
  sfxBus.gain.value = Math.max(0, Math.min(1, sfxVolume));
  sfxBus.connect(offline.destination);

  const cues = customSfxCues ?? buildScheduledSfx(beatEndsOrSchedule, presetId);
  for (const cue of cues) {
    if (cue.timeSec <= durationSec) {
      scheduleNaturalSfxOnContext(offline, sfxBus, cue.type, cue.timeSec);
    }
  }

  // 3. Stitched 48kHz master voiceover
  if (voiceBuffer) {
    const vSrc = offline.createBufferSource();
    vSrc.buffer = voiceBuffer;
    const vGain = offline.createGain();
    vGain.gain.value = 1.0;
    vSrc.connect(vGain);
    vGain.connect(offline.destination);
    vSrc.start(0);
  }

  return await offline.startRendering();
}

export interface LoadedVoiceResult {
  name: string;
  durationSec: number;
  trimmedLeadingSec: number;
  trimmedTrailingSec: number;
  alignedBeatEnds: BeatEndsTuple;
  sceneSchedule: SceneSchedule;
  clipDurationsSec?: number[];
  waveformPeaks: number[];
  wavBlob: Blob;
}

/**
 * Live preview audio controller mirroring the 48kHz offline export mix
 * with hardware AudioContext clock locking at strict 1.00x natural speed.
 */
export class MaydanAudioEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private ambienceBuffer: AudioBuffer | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private cinematicBedGain: GainNode | null = null;
  private cinematicBedBuffer: AudioBuffer | null = null;
  private cinematicBedSource: AudioBufferSourceNode | null = null;
  private activePresetId: MaydanPresetId = '7v7-231';
  private baseVoiceSamples48k: Float32Array | null = null; // Clean unscaled 1.00x 48kHz mono voice samples
  private appliedVoiceSpeed = 1.0;
  private voiceBuffer: AudioBuffer | null = null; // Active 48kHz master AudioBuffer baked at appliedVoiceSpeed
  private voiceSource: AudioBufferSourceNode | null = null;
  private sfxVolume = DEFAULT_SFX_VOLUME;
  private playbackAnchorCtxTime: number | null = null;
  private playbackStartOffsetSec = 0;

  public async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      try {
        this.ctx = new AudioCtx({ sampleRate: TARGET_AUDIO_SAMPLE_RATE });
      } catch {
        this.ctx = new AudioCtx();
      }

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.ctx.destination);

      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.value = this.sfxVolume > 0 ? 0.03 : 0;
      this.ambienceGain.connect(this.ctx.destination);

      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = 1.0;
      this.voiceGain.connect(this.ctx.destination);

      this.cinematicBedGain = this.ctx.createGain();
      this.cinematicBedGain.gain.value = this.computeCinematicBedGain();
      this.cinematicBedGain.connect(this.ctx.destination);

      this.ambienceBuffer = createTurfAmbienceBuffer(this.ctx, 4.0);
      this.cinematicBedBuffer = createCinematicSportsBedBuffer(this.ctx, 34.0);
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  private computeCinematicBedGain(): number {
    if (this.activePresetId !== 'blind-side-001' || this.sfxVolume <= 0) {
      return 0;
    }
    return Math.min(0.055, 0.042 * Math.max(0.4, Math.min(1.2, this.sfxVolume / 0.28)));
  }

  public setPresetId(presetId: MaydanPresetId): void {
    this.activePresetId = presetId;
    if (this.cinematicBedGain && this.ctx) {
      this.cinematicBedGain.gain.setTargetAtTime(
        this.computeCinematicBedGain(),
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.02);
    }
    if (this.ambienceGain && this.ctx) {
      this.ambienceGain.gain.setTargetAtTime(this.sfxVolume > 0 ? 0.03 : 0, this.ctx.currentTime, 0.02);
    }
    if (this.cinematicBedGain && this.ctx) {
      this.cinematicBedGain.gain.setTargetAtTime(
        this.computeCinematicBedGain(),
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public getVoiceBuffer(): AudioBuffer | null {
    return this.voiceBuffer;
  }

  public hasVoiceLoaded(): boolean {
    return this.voiceBuffer !== null;
  }

  public getAppliedVoiceSpeed(): number {
    return this.appliedVoiceSpeed;
  }

  public getBaseVoiceDurationSec(): number | null {
    if (!this.baseVoiceSamples48k) return null;
    return this.baseVoiceSamples48k.length / TARGET_AUDIO_SAMPLE_RATE;
  }

  /**
   * Re-bakes the active 48kHz voiceBuffer from the unscaled 1.00x source at the given slider speed
   * using pitch-preserving WSOLA (preservesPitch = true), so effectiveDuration = baseDuration / speed
   * identically across live preview, <audio> player, and WebCodecs MP4 export.
   */
  public applyVoiceSpeed(
    speed: number
  ): { durationSec: number; wavBlob: Blob; speed: number } | null {
    if (!this.baseVoiceSamples48k || !this.ctx) return null;
    const safeSpeed = clampVoiceSpeed(speed);
    const activeSamples =
      Math.abs(safeSpeed - 1.0) < 0.005
        ? this.baseVoiceSamples48k
        : timeScalePitchPreservingFloat32(
            this.baseVoiceSamples48k,
            TARGET_AUDIO_SAMPLE_RATE,
            safeSpeed
          );
    const buf = this.ctx.createBuffer(1, Math.max(1, activeSamples.length), TARGET_AUDIO_SAMPLE_RATE);
    buf.getChannelData(0).set(activeSamples);
    this.voiceBuffer = buf;
    this.appliedVoiceSpeed = safeSpeed;
    return {
      durationSec: buf.duration,
      wavBlob: encodeFloat32ToWavBlob(activeSamples, TARGET_AUDIO_SAMPLE_RATE),
      speed: safeSpeed,
    };
  }

  /**
   * Ensures voiceBuffer matches targetSpeed immediately (no-op if already baked at that speed).
   */
  public ensureVoiceSpeed(
    speed: number
  ): { durationSec: number; wavBlob: Blob; speed: number } | null {
    const safeSpeed = clampVoiceSpeed(speed);
    if (!this.baseVoiceSamples48k || !this.ctx) return null;
    if (this.voiceBuffer && Math.abs(this.appliedVoiceSpeed - safeSpeed) < 0.005) {
      return null;
    }
    return this.applyVoiceSpeed(safeSpeed);
  }

  public getHardwarePlaybackTimeSec(): number | null {
    if (!this.ctx || this.playbackAnchorCtxTime === null) return null;
    return computeAudioClockTime(
      this.ctx.currentTime,
      this.playbackAnchorCtxTime,
      this.playbackStartOffsetSec,
      0
    );
  }

  /**
   * Resamples a raw 24kHz trimmed PCM clip cleanly to 48000 Hz (1.00x speed)
   * using OfflineAudioContext polyphase resampling.
   */
  public async prepareClip48kHz(
    trimmedSamples: Float32Array,
    sourceSampleRate: number
  ): Promise<{ samples48k: Float32Array; durationSec: number }> {
    const samples48k = await resampleMonoTo48kHz(trimmedSamples, sourceSampleRate);
    return {
      samples48k,
      durationSec: samples48k.length / TARGET_AUDIO_SAMPLE_RATE,
    };
  }

  /**
   * Stitches N resampled 48kHz clips into one seamless 48000 Hz master AudioBuffer
   * with exact 0.20s breath gaps between scenes and 0.35s clean outro at the end.
   */
  public async loadStitchedSceneClips(params: {
    clips48k: Float32Array[];
    voiceNameLabel: string;
    totalTrimmedLeadingSec: number;
    totalTrimmedTrailingSec: number;
  }): Promise<LoadedVoiceResult> {
    const ctx = await this.ensureContext();
    const result = stitchSceneClipsFloat32(
      params.clips48k,
      TARGET_AUDIO_SAMPLE_RATE,
      INTER_SCENE_BREATH_SEC,
      OUTRO_BREATH_SEC
    );

    const masterBuf = ctx.createBuffer(1, result.stitched.length, TARGET_AUDIO_SAMPLE_RATE);
    masterBuf.getChannelData(0).set(result.stitched);
    this.voiceBuffer = masterBuf;

    const wavBlob = encodeFloat32ToWavBlob(result.stitched, TARGET_AUDIO_SAMPLE_RATE);

    return {
      name: params.voiceNameLabel,
      durationSec: masterBuf.duration,
      trimmedLeadingSec: params.totalTrimmedLeadingSec,
      trimmedTrailingSec: params.totalTrimmedTrailingSec,
      alignedBeatEnds: scheduleToBeatEnds(result.schedule),
      sceneSchedule: result.schedule,
      clipDurationsSec: result.clipDurationsSec,
      waveformPeaks: result.waveformPeaks,
      wavBlob,
    };
  }

  /**
   * Loads a single-call continuous AI voiceover track at 48000 Hz, optionally applying
   * pitch-preserving time-scale (e.g. 1.18x for brisk 5v5 Reels) and gentle long-pause tightening,
   * appends a crisp outro breath, and aligns scene transitions onto natural speech pauses
   * guided by script-weighted split ratios.
   */
  public async loadSingleTtsVoice(params: {
    trimmedSamples: Float32Array;
    sourceSampleRate: number;
    voiceNameLabel: string;
    trimmedLeadingSec: number;
    trimmedTrailingSec: number;
    splitRatios?: readonly number[];
    initialSpeed?: number;
    outroBreathSec?: number;
  }): Promise<LoadedVoiceResult> {
    const ctx = await this.ensureContext();
    const resampled48k = await resampleMonoTo48kHz(params.trimmedSamples, params.sourceSampleRate);

    // Trim ONLY outer dead silence cleanly; never cut internal pauses or force hidden speedups
    const finalTrim = trimClipEdgesFloat32(
      resampled48k,
      TARGET_AUDIO_SAMPLE_RATE,
      0.014,
      0.03
    );
    const spokenSamples = finalTrim.trimmed;

    const outroSec = params.outroBreathSec ?? OUTRO_BREATH_SEC;
    const outroSamples = Math.max(0, Math.round(TARGET_AUDIO_SAMPLE_RATE * outroSec));
    const base1xSamples = new Float32Array(spokenSamples.length + outroSamples);
    base1xSamples.set(spokenSamples, 0);

    // Store clean unscaled 1.00x source so the UI Voice Speed Slider can re-scale cleanly anytime
    this.baseVoiceSamples48k = base1xSamples;
    const baseDurationSec = base1xSamples.length / TARGET_AUDIO_SAMPLE_RATE;

    // Detect pauses across the 1.00x spoken portion, locking final beat to 1.00x base duration
    const analysis = analyzeSpeechPausesAndWaveform(
      spokenSamples,
      TARGET_AUDIO_SAMPLE_RATE,
      120,
      params.splitRatios
    );
    const alignedBeatEnds = [...analysis.beatEnds];
    alignedBeatEnds[alignedBeatEnds.length - 1] = Number(baseDurationSec.toFixed(3));
    const sceneSchedule = toSceneSchedule(alignedBeatEnds);
    const waveformPeaks = extractWaveformPeaks(base1xSamples, 120);

    const baked = this.applyVoiceSpeed(params.initialSpeed ?? 1.0);
    const wavBlob = baked?.wavBlob ?? encodeFloat32ToWavBlob(base1xSamples, TARGET_AUDIO_SAMPLE_RATE);

    return {
      name: params.voiceNameLabel,
      durationSec: baseDurationSec,
      trimmedLeadingSec: params.trimmedLeadingSec + finalTrim.trimmedLeadingSec,
      trimmedTrailingSec: params.trimmedTrailingSec + finalTrim.trimmedTrailingSec,
      alignedBeatEnds,
      sceneSchedule,
      waveformPeaks,
      wavBlob,
    };
  }

  /**
   * Fallback local audio file upload: trims leading/trailing dead silence, resamples to 48000 Hz at 1.00x,
   * stores unscaled base samples for live UI speed-slider control, and aligns scenes onto natural pauses.
   */
  public async loadVoiceFile(
    file: File,
    splitRatios?: readonly number[],
    options?: {
      initialSpeed?: number;
      outroBreathSec?: number;
    }
  ): Promise<LoadedVoiceResult> {
    const ctx = await this.ensureContext();
    const rawBytes = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(rawBytes);

    const mono = new Float32Array(decoded.length);
    const chCount = Math.max(1, decoded.numberOfChannels);
    for (let c = 0; c < chCount; c++) {
      const chData = decoded.getChannelData(c);
      for (let i = 0; i < decoded.length; i++) {
        mono[i] = (mono[i] ?? 0) + (chData[i] ?? 0) / chCount;
      }
    }

    const edgeTrim = trimClipEdgesFloat32(
      mono,
      decoded.sampleRate,
      CLIP_EDGE_SILENCE_THRESHOLD,
      CLIP_EDGE_MARGIN_SEC
    );

    const samples48k = await resampleMonoTo48kHz(edgeTrim.trimmed, decoded.sampleRate);
    const finalTrim = trimClipEdgesFloat32(samples48k, TARGET_AUDIO_SAMPLE_RATE, 0.014, 0.03);
    const spokenSamples = finalTrim.trimmed;
    const outroSec = options?.outroBreathSec ?? 0;
    const outroSamples = Math.max(0, Math.round(TARGET_AUDIO_SAMPLE_RATE * outroSec));
    const base1xSamples = new Float32Array(spokenSamples.length + outroSamples);
    base1xSamples.set(spokenSamples, 0);

    this.baseVoiceSamples48k = base1xSamples;
    const baseDurationSec = base1xSamples.length / TARGET_AUDIO_SAMPLE_RATE;

    const analysis = analyzeSpeechPausesAndWaveform(
      spokenSamples,
      TARGET_AUDIO_SAMPLE_RATE,
      120,
      splitRatios
    );
    const alignedBeatEnds = [...analysis.beatEnds];
    alignedBeatEnds[alignedBeatEnds.length - 1] = Number(baseDurationSec.toFixed(3));
    const sceneSchedule = toSceneSchedule(alignedBeatEnds);
    const waveformPeaks = extractWaveformPeaks(base1xSamples, 120);

    const baked = this.applyVoiceSpeed(options?.initialSpeed ?? 1.0);
    const wavBlob = baked?.wavBlob ?? encodeFloat32ToWavBlob(base1xSamples, TARGET_AUDIO_SAMPLE_RATE);

    return {
      name: file.name,
      durationSec: baseDurationSec,
      trimmedLeadingSec: edgeTrim.trimmedLeadingSec + finalTrim.trimmedLeadingSec,
      trimmedTrailingSec: edgeTrim.trimmedTrailingSec + finalTrim.trimmedTrailingSec,
      alignedBeatEnds,
      sceneSchedule,
      waveformPeaks,
      wavBlob,
    };
  }

  public clearVoice(): void {
    this.stopVoice();
    this.baseVoiceSamples48k = null;
    this.appliedVoiceSpeed = 1.0;
    this.voiceBuffer = null;
    this.playbackAnchorCtxTime = null;
  }

  public startPlaybackAt(timeSec: number, onVoiceEnded?: () => void): void {
    this.stopPlayback();
    if (!this.ctx) return;

    const startOffset = Math.max(0, timeSec);
    const audioStartTime = this.ctx.currentTime;
    this.playbackAnchorCtxTime = audioStartTime;
    this.playbackStartOffsetSec = startOffset;

    if (this.ambienceBuffer && this.ambienceGain) {
      const amb = this.ctx.createBufferSource();
      amb.buffer = this.ambienceBuffer;
      amb.loop = true;
      amb.connect(this.ambienceGain);
      amb.start(0, startOffset % this.ambienceBuffer.duration);
      this.ambienceSource = amb;
    }

    if (this.activePresetId === 'blind-side-001' && this.cinematicBedBuffer && this.cinematicBedGain) {
      const bed = this.ctx.createBufferSource();
      bed.buffer = this.cinematicBedBuffer;
      bed.loop = true;
      bed.connect(this.cinematicBedGain);
      bed.start(0, startOffset % this.cinematicBedBuffer.duration);
      this.cinematicBedSource = bed;
    }

    if (this.voiceBuffer && this.voiceGain && startOffset < this.voiceBuffer.duration) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.voiceBuffer;
      src.connect(this.voiceGain);
      if (onVoiceEnded) {
        src.onended = () => {
          if (this.voiceSource === src) {
            this.voiceSource = null;
            onVoiceEnded();
          }
        };
      }
      src.start(0, startOffset);
      this.voiceSource = src;
    }
  }

  public stopPlayback(): void {
    this.playbackAnchorCtxTime = null;
    if (this.ambienceSource) {
      try {
        this.ambienceSource.stop();
        this.ambienceSource.disconnect();
      } catch {
        // Ignore
      }
      this.ambienceSource = null;
    }
    if (this.cinematicBedSource) {
      try {
        this.cinematicBedSource.stop();
        this.cinematicBedSource.disconnect();
      } catch {
        // Ignore
      }
      this.cinematicBedSource = null;
    }
    this.stopVoice();
  }

  private stopVoice(): void {
    if (this.voiceSource) {
      try {
        this.voiceSource.stop();
        this.voiceSource.disconnect();
      } catch {
        // Ignore
      }
      this.voiceSource = null;
    }
  }

  public async previewVoiceOnly(onEnded?: () => void): Promise<void> {
    this.stopPlayback();
    const ctx = await this.ensureContext();
    if (!this.voiceBuffer || !this.voiceGain) {
      onEnded?.();
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.voiceBuffer;
    src.connect(this.voiceGain);
    src.onended = () => {
      if (this.voiceSource === src) {
        this.voiceSource = null;
        onEnded?.();
      }
    };
    src.start(0, 0);
    this.voiceSource = src;
  }

  public stopVoicePreview(): void {
    this.stopVoice();
  }

  public triggerSfxNow(type: NaturalSfxType): void {
    if (!this.ctx || !this.sfxGain || this.sfxVolume <= 0) return;
    scheduleNaturalSfxOnContext(this.ctx, this.sfxGain, type, this.ctx.currentTime);
  }
}
