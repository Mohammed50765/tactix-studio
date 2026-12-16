export type SceneIndex = number;

export interface BeatMeta {
  index: SceneIndex;
  label: string;
  defaultEndSec: number;
  topCallout: string;
  defaultSubtitle: string;
}

export const WATERMARK_HANDLE = '@Maydan.tactics';
export const DEFAULT_TOTAL_DURATION_SEC = 40.0;
export const EXPORT_FPS = 30;
export const TARGET_AUDIO_SAMPLE_RATE = 48000;
export const DEFAULT_SFX_VOLUME = 0.28;
export const SILENCE_AMPLITUDE_THRESHOLD = 0.01;
export const CLIP_EDGE_SILENCE_THRESHOLD = 0.01;
export const CLIP_EDGE_MARGIN_SEC = 0.035;
export const INTER_SCENE_BREATH_SEC = 0.20;
export const OUTRO_BREATH_SEC = 0.35;
export const TRAILING_BREATH_SEC = 0.35;

export type BeatEndsTuple = number[];

export interface SceneTiming {
  startSec: number;
  endSec: number;
}

export interface SceneSchedule {
  scenes: SceneTiming[];
  totalDurationSec: number;
}

export const DEFAULT_BEAT_ENDS: BeatEndsTuple = [
  4.5,
  11.0,
  19.0,
  26.0,
  34.0,
  40.0,
];

/** Canonical proportional scene split targets for single-file upload fallback alignment */
export const SCENE_SPLIT_RATIOS: [number, number, number, number, number] = [
  0.11,
  0.28,
  0.48,
  0.66,
  0.85,
];

export const SCENE_META: BeatMeta[] = [
  {
    index: 0,
    label: 'المشهد 1 — التناقض',
    defaultEndSec: 4.5,
    topCallout: '2-3-1: سيطرة كاملة...',
    defaultSubtitle:
      'بالملعب السباعي خطة 2-3-1 يا بتخلّي فريقك يسيطر… يا بتاكل أهداف بالمرتدات!',
  },
  {
    index: 1,
    label: 'المشهد 2 — الصفوف الجامدة',
    defaultEndSec: 11.0,
    topCallout: 'صفوف جامدة ❌',
    defaultSubtitle:
      'الغلطة إنهم يوقفوا صفوف جامدة… وأول ما تنقطع الكرة المدافعين بينتركوا 3 ضد 2!',
  },
  {
    index: 2,
    label: 'المشهد 3 — حالة الهجوم',
    defaultEndSec: 19.0,
    topCallout: 'حالة الهجوم',
    defaultSubtitle:
      'السر إنها بتتغيّر مع الكرة! الأطراف بتفتح عالخط والنص بيضل رابط مع الدفاع.',
  },
  {
    index: 3,
    label: 'المشهد 4 — المثلثات والعمق',
    defaultEndSec: 26.0,
    topCallout: 'مثلثات + عمق',
    defaultSubtitle:
      'الأطراف سحبوا الخصم لبرا فانخلقت مثلثات تمرير… وانفتح العمق للمهاجم بالشباك!',
  },
  {
    index: 4,
    label: 'المشهد 5 — اختبار التحوّل',
    defaultEndSec: 34.0,
    topCallout: '3 ضد 2 ⚠️',
    defaultSubtitle:
      'لو الأطراف تكاسلوا بتاكل مرتدة 3 على 2… رجوعهم يبني جدار من 4 يوقف الهجمة!',
  },
  {
    index: 5,
    label: 'المشهد 6 — القاعدة الذهبية',
    defaultEndSec: 40.0,
    topCallout: 'التزام الأطراف',
    defaultSubtitle:
      'مع الكرة افتحوا الملعب وبدونها سكّروا بأربعة… اللي بيحسم 2-3-1 التزام الأطراف!',
  },
];

export const DEFAULT_SUBTITLES_TEXT = SCENE_META.map((m) => m.defaultSubtitle).join('\n');

export function isSceneSchedule(
  value: BeatEndsTuple | SceneSchedule
): value is SceneSchedule {
  return !Array.isArray(value) && typeof value === 'object' && value !== null && 'scenes' in value;
}

export function scheduleFromBeatEnds(
  beatEnds: BeatEndsTuple = DEFAULT_BEAT_ENDS
): SceneSchedule {
  const count = Math.max(1, beatEnds.length);
  const scenes: SceneTiming[] = [];
  let prev = 0;
  for (let i = 0; i < count; i++) {
    const end = Math.max(prev + 0.05, beatEnds[i] ?? prev + 1);
    scenes.push({ startSec: Number(prev.toFixed(4)), endSec: Number(end.toFixed(4)) });
    prev = end;
  }
  return {
    scenes,
    totalDurationSec: Number((beatEnds[count - 1] ?? prev).toFixed(4)),
  };
}

export function toSceneSchedule(
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = DEFAULT_BEAT_ENDS
): SceneSchedule {
  return isSceneSchedule(beatEndsOrSchedule)
    ? beatEndsOrSchedule
    : scheduleFromBeatEnds(beatEndsOrSchedule);
}

/**
 * Computes exact non-drifting scene boundaries from N clip durations:
 * - sceneStart[0] = 0
 * - sceneEnd[i] = sceneStart[i] + clipDur[i]
 * - sceneStart[i+1] = sceneEnd[i] + 0.20s
 * - totalDuration = sceneEnd[N-1] + 0.35s
 */
export function buildStitchedScheduleFromDurations(
  clipDurationsSec: number[],
  breathGapSec = INTER_SCENE_BREATH_SEC,
  outroSec = OUTRO_BREATH_SEC
): SceneSchedule {
  const count = Math.max(1, clipDurationsSec.length);
  const scenes: SceneTiming[] = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const dur = Math.max(0.2, Number(clipDurationsSec[i] ?? 1.0));
    const startSec = Number(cursor.toFixed(6));
    const endSec = Number((startSec + dur).toFixed(6));
    scenes.push({ startSec, endSec });
    cursor = i < count - 1 ? endSec + breathGapSec : endSec;
  }
  const lastEnd = scenes[count - 1]!.endSec;
  const totalDurationSec = Number((lastEnd + outroSec).toFixed(6));
  return {
    scenes,
    totalDurationSec,
  };
}

export function scheduleToBeatEnds(schedule: SceneSchedule): BeatEndsTuple {
  const count = schedule.scenes.length;
  return schedule.scenes.map((scene, idx) =>
    idx === count - 1
      ? Number(schedule.totalDurationSec.toFixed(3))
      : Number(scene.endSec.toFixed(3))
  );
}

export function parseSubtitlesLines(multilineText: string, sceneCount = SCENE_META.length): string[] {
  const rawLines = multilineText.split(/\r?\n/);
  return Array.from({ length: sceneCount }, (_, idx) => (rawLines[idx] ?? '').trim() || '');
}

/**
 * Guarantees strictly monotonic positive beat end timestamps with at least 0.5s per scene.
 */
export function normalizeBeatEnds(
  beats: number[],
  fallbackBeats: readonly number[] = DEFAULT_BEAT_ENDS
): BeatEndsTuple {
  const count = Math.max(1, fallbackBeats.length || beats.length);
  const out: number[] = [];
  let prev = 0;
  for (let i = 0; i < count; i++) {
    const fallback = fallbackBeats[i] ?? prev + 3.0;
    const raw = Number.isFinite(beats[i]) ? (beats[i] as number) : fallback;
    const minAllowed = Number((prev + 0.5).toFixed(3));
    const val = Math.max(minAllowed, Number(raw.toFixed(3)));
    out.push(val);
    prev = val;
  }
  return out;
}

/**
 * Shifts interior scene transition timestamps by globalSyncOffsetSec (-1.00..+1.00)
 * while preserving the locked total audio duration and monotonic scene order.
 */
export function applySyncOffsetToBeats(
  beatEnds: BeatEndsTuple,
  syncOffsetSec: number
): BeatEndsTuple {
  const count = beatEnds.length;
  if (count < 2 || !Number.isFinite(syncOffsetSec) || Math.abs(syncOffsetSec) < 0.001) {
    return beatEnds;
  }
  const total = beatEnds[count - 1]!;
  const minSpan = Math.min(0.45, total / Math.max(8, count * 1.6));
  const shifted: number[] = new Array(count).fill(total);
  shifted[count - 1] = total;

  let prev = 0;
  for (let i = 0; i < count - 1; i++) {
    const remainingScenes = count - 1 - i;
    const minAllowed = prev + minSpan;
    const maxAllowed = total - remainingScenes * minSpan;
    const raw = (beatEnds[i] ?? total) + syncOffsetSec;
    const clamped = Math.max(minAllowed, Math.min(maxAllowed, raw));
    shifted[i] = Number(clamped.toFixed(3));
    prev = shifted[i]!;
  }
  return shifted;
}

export function applySyncOffsetToSchedule(
  schedule: SceneSchedule,
  syncOffsetSec: number
): SceneSchedule {
  const count = schedule.scenes.length;
  if (count < 2 || !Number.isFinite(syncOffsetSec) || Math.abs(syncOffsetSec) < 0.001) {
    return schedule;
  }
  const total = schedule.totalDurationSec;
  const minClipSpan = Math.min(0.35, total / Math.max(10, count * 2));
  const nextScenes: SceneTiming[] = schedule.scenes.map((s) => ({ ...s }));

  for (let i = 0; i < count - 1; i++) {
    const gap = Math.max(0, schedule.scenes[i + 1]!.startSec - schedule.scenes[i]!.endSec);
    const minEnd = nextScenes[i]!.startSec + minClipSpan;
    const remaining = (count - 1 - i) * (minClipSpan + 0.05);
    const maxEnd = Math.max(minEnd, total - remaining);
    const desiredEnd = schedule.scenes[i]!.endSec + syncOffsetSec;
    const clampedEnd = Number(Math.max(minEnd, Math.min(maxEnd, desiredEnd)).toFixed(4));
    nextScenes[i]!.endSec = clampedEnd;
    nextScenes[i + 1]!.startSec = Number(
      Math.min(total - minClipSpan, clampedEnd + gap).toFixed(4)
    );
  }
  nextScenes[count - 1]!.endSec = Math.max(
    nextScenes[count - 1]!.startSec + minClipSpan,
    schedule.scenes[count - 1]!.endSec
  );

  return {
    scenes: nextScenes,
    totalDurationSec: total,
  };
}

export const MIN_VOICE_SPEED = 0.8;
export const MAX_VOICE_SPEED = 1.4;
export const VOICE_SPEED_STEP = 0.05;
export const DEFAULT_VOICE_SPEED = 1.0;

export function clampVoiceSpeed(raw: number): number {
  if (!Number.isFinite(raw)) return DEFAULT_VOICE_SPEED;
  return Number(Math.max(MIN_VOICE_SPEED, Math.min(MAX_VOICE_SPEED, raw)).toFixed(2));
}

/**
 * Scales a 1.00x SceneSchedule by manual voiceSpeed (effectiveDuration = baseDuration / speed)
 * so every scene transition stays mathematically locked to the exact spoken word at any slider speed.
 */
export function scaleScheduleBySpeed(
  schedule: SceneSchedule,
  speed: number
): SceneSchedule {
  const safeSpeed = clampVoiceSpeed(speed);
  if (Math.abs(safeSpeed - 1.0) < 0.005) {
    return schedule;
  }
  const scaledScenes: SceneTiming[] = schedule.scenes.map((s) => ({
    startSec: Number((s.startSec / safeSpeed).toFixed(4)),
    endSec: Number((s.endSec / safeSpeed).toFixed(4)),
  }));
  return {
    scenes: scaledScenes,
    totalDurationSec: Number((schedule.totalDurationSec / safeSpeed).toFixed(4)),
  };
}

/**
 * Scales 1.00x beat boundaries by manual voiceSpeed (effectiveDuration = baseDuration / speed).
 */
export function scaleBeatEndsBySpeed(
  beatEnds: BeatEndsTuple,
  speed: number
): BeatEndsTuple {
  const safeSpeed = clampVoiceSpeed(speed);
  if (Math.abs(safeSpeed - 1.0) < 0.005) {
    return [...beatEnds];
  }
  return beatEnds.map((b) => Number((b / safeSpeed).toFixed(3)));
}

/**
 * Proportionally scales the beat timestamps to match an uploaded fallback voiceover duration.
 */
export function scaleBeatsToDuration(
  targetDurationSec: number,
  baseBeats: BeatEndsTuple = DEFAULT_BEAT_ENDS
): BeatEndsTuple {
  const safeTarget = Math.max(3.0, Number(targetDurationSec.toFixed(3)));
  const lastIdx = baseBeats.length - 1;
  const baseTotal = baseBeats[lastIdx] || DEFAULT_TOTAL_DURATION_SEC;
  const ratio = safeTarget / baseTotal;
  const scaled = baseBeats.map((b, idx) =>
    idx === lastIdx ? safeTarget : Number((b * ratio).toFixed(3))
  );
  return normalizeBeatEnds(scaled, baseBeats);
}

/**
 * Computes proportional interior split ratios (N - 1 values in (0, 1))
 * weighted by the spoken character length of each scene's Arabic script
 * so single-call voiceover pause alignment lands on exact sentence transitions.
 */
export function computeScriptSplitRatios(
  sceneScripts: readonly string[],
  fallbackRatios?: readonly number[]
): number[] {
  const count = sceneScripts.length;
  if (count <= 1) return [];
  const weights = sceneScripts.map((line) => {
    const cleaned = line.replace(/[\s…،؟!.,:«»"'-]+/g, '');
    return Math.max(8, cleaned.length);
  });
  const total = weights.reduce((acc, w) => acc + w, 0);
  if (total <= 0) {
    return fallbackRatios ? [...fallbackRatios] : Array.from({ length: count - 1 }, (_, i) => Number(((i + 1) / count).toFixed(4)));
  }
  const ratios: number[] = [];
  let accum = 0;
  for (let i = 0; i < count - 1; i++) {
    accum += weights[i]!;
    ratios.push(Number((accum / total).toFixed(4)));
  }
  return ratios;
}

export interface AudioAlignmentResult {
  beatEnds: BeatEndsTuple;
  waveformPeaks: number[]; // 120 normalized peaks [0..1]
  detectedPausesSec: number[]; // N-1 snapped scene transition timestamps
}

export function extractWaveformPeaks(samples: Float32Array, barCount = 120): number[] {
  const safeBars = Math.max(24, barCount);
  const waveformPeaks: number[] = new Array(safeBars).fill(0);
  if (samples.length > 0) {
    let globalMax = 0.001;
    const step = samples.length / safeBars;
    for (let b = 0; b < safeBars; b++) {
      const s0 = Math.floor(b * step);
      const s1 = Math.max(s0 + 1, Math.floor((b + 1) * step));
      let peak = 0;
      for (let i = s0; i < s1 && i < samples.length; i++) {
        const v = Math.abs(samples[i] ?? 0);
        if (v > peak) peak = v;
      }
      waveformPeaks[b] = peak;
      if (peak > globalMax) globalMax = peak;
    }
    for (let b = 0; b < safeBars; b++) {
      waveformPeaks[b] = Number(Math.min(1, (waveformPeaks[b] ?? 0) / globalMax).toFixed(3));
    }
  }
  return waveformPeaks;
}

/**
 * Scans an uploaded fallback audio buffer's short-term RMS energy envelope to extract
 * a 120-bar normalized waveform and align scenes onto natural speech pauses.
 */
export function analyzeSpeechPausesAndWaveform(
  samples: Float32Array,
  sampleRate: number,
  barCount = 120,
  splitRatios: readonly number[] = SCENE_SPLIT_RATIOS
): AudioAlignmentResult {
  const safeSr = Math.max(8000, sampleRate || 24000);
  const totalSec = Number(Math.max(3.0, samples.length / safeSr).toFixed(3));
  const waveformPeaks = extractWaveformPeaks(samples, barCount);
  const splitCount = Math.max(1, splitRatios.length);

  const hopSamples = Math.max(1, Math.round(safeSr * 0.01));
  const winSamples = Math.max(hopSamples, Math.round(safeSr * 0.024));
  const frameRms: number[] = [];
  for (let start = 0; start + winSamples <= samples.length; start += hopSamples) {
    let sumSq = 0;
    for (let j = 0; j < winSamples; j++) {
      const v = samples[start + j] ?? 0;
      sumSq += v * v;
    }
    frameRms.push(Math.sqrt(sumSq / winSamples));
  }

  if (frameRms.length < 10) {
    const baseTemplate = [...splitRatios.map((r) => r * DEFAULT_TOTAL_DURATION_SEC), DEFAULT_TOTAL_DURATION_SEC];
    const fallbackBeats = scaleBeatsToDuration(totalSec, baseTemplate);
    return {
      beatEnds: fallbackBeats,
      waveformPeaks,
      detectedPausesSec: fallbackBeats.slice(0, splitCount),
    };
  }

  const sortedRms = [...frameRms].sort((a, b) => a - b);
  const speechRef = sortedRms[Math.floor(sortedRms.length * 0.78)] ?? 0.08;
  const minRms = sortedRms[Math.floor(sortedRms.length * 0.015)] ?? 0;
  const hasRealPauses = speechRef > 0.02 && minRms < speechRef * 0.35;
  const pauseThresh = Math.max(0.012, speechRef * 0.22);

  interface PauseRun {
    startSec: number;
    endSec: number;
    snapSec: number;
    durationSec: number;
  }
  const pauses: PauseRun[] = [];
  let inPause = false;
  let pStartIdx = 0;

  for (let idx = 0; idx < frameRms.length; idx++) {
    const r = frameRms[idx] ?? 0;
    if (r < pauseThresh) {
      if (!inPause) {
        inPause = true;
        pStartIdx = idx;
      }
    } else if (inPause) {
      const lenFrames = idx - pStartIdx;
      if (lenFrames >= 4) {
        const startSec = (pStartIdx * hopSamples) / safeSr;
        const endSec = (idx * hopSamples) / safeSr;
        const dur = endSec - startSec;
        const snapSec =
          dur > 0.14
            ? Math.max(startSec + dur * 0.45, endSec - 0.045)
            : (startSec + endSec) * 0.5;
        pauses.push({ startSec, endSec, snapSec, durationSec: dur });
      }
      inPause = false;
    }
  }

  const minSceneGap = Math.max(0.55, Math.min(1.1, totalSec * 0.055));
  const rawBreaks: number[] = [];
  let prevBreak = 0;

  for (let i = 0; i < splitCount; i++) {
    const ratio = splitRatios[i]!;
    const targetSec = totalSec * ratio;
    const remainingSlots = splitCount - i;
    const minBound = prevBreak + minSceneGap;
    const maxBound = totalSec - remainingSlots * minSceneGap;
    const searchHalf = Math.max(0.85, totalSec * 0.08);
    const winLo = Math.max(minBound, targetSec - searchHalf);
    const winHi = Math.min(maxBound, targetSec + searchHalf);

    let chosen = Math.max(minBound, Math.min(maxBound, targetSec));

    if (hasRealPauses) {
      const candidates = pauses.filter((pr) => pr.snapSec >= winLo && pr.snapSec <= winHi);
      if (candidates.length > 0) {
        let bestScore = Infinity;
        for (const cand of candidates) {
          const distPenalty = Math.abs(cand.snapSec - targetSec);
          const lengthBonus = Math.min(0.45, cand.durationSec * 1.15);
          const score = distPenalty - lengthBonus;
          if (score < bestScore) {
            bestScore = score;
            chosen = cand.snapSec;
          }
        }
      } else {
        const iLo = Math.max(0, Math.floor((winLo * safeSr) / hopSamples));
        const iHi = Math.min(frameRms.length - 1, Math.ceil((winHi * safeSr) / hopSamples));
        let bestIdx = -1;
        let lowestScore = Infinity;
        for (let k = iLo; k <= iHi; k++) {
          const tK = (k * hopSamples) / safeSr;
          const dist = Math.abs(tK - targetSec);
          const normR = (frameRms[k] ?? speechRef) / Math.max(0.001, speechRef);
          const sc = normR + dist * 0.12;
          if (sc < lowestScore) {
            lowestScore = sc;
            bestIdx = k;
          }
        }
        if (bestIdx >= 0) {
          chosen = (bestIdx * hopSamples) / safeSr;
        }
      }
    }

    chosen = Number(Math.max(minBound, Math.min(maxBound, chosen)).toFixed(3));
    rawBreaks.push(chosen);
    prevBreak = chosen;
  }

  const combined = [...rawBreaks, totalSec];
  const beatEnds = normalizeBeatEnds(combined, combined);
  beatEnds[beatEnds.length - 1] = totalSec;

  return {
    beatEnds,
    waveformPeaks,
    detectedPausesSec: beatEnds.slice(0, splitCount),
  };
}

/**
 * Computes exact preview timestamp locked strictly to the hardware AudioContext clock.
 */
export function computeAudioClockTime(
  currentCtxTime: number,
  audioStartTime: number,
  startOffsetSec = 0,
  syncOffsetSec = 0
): number {
  return Math.max(0, startOffsetSec + (currentCtxTime - audioStartTime) + syncOffsetSec);
}

export interface SceneWindow {
  sceneIndex: SceneIndex;
  startSec: number;
  endSec: number;
  localProgress: number; // 0..1 within this scene
}

export function getTotalDuration(
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule
): number {
  if (isSceneSchedule(beatEndsOrSchedule)) {
    return beatEndsOrSchedule.totalDurationSec;
  }
  return beatEndsOrSchedule[beatEndsOrSchedule.length - 1] ?? DEFAULT_TOTAL_DURATION_SEC;
}

export function resolveSceneWindow(
  timeSec: number,
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = DEFAULT_BEAT_ENDS
): SceneWindow {
  const schedule = toSceneSchedule(beatEndsOrSchedule);
  const count = Math.max(1, schedule.scenes.length);
  const total = schedule.totalDurationSec;
  const t = Math.max(0, Math.min(total, timeSec));

  for (let i = 0; i < count; i++) {
    const win = schedule.scenes[i]!;
    const nextWin = i < count - 1 ? schedule.scenes[i + 1]! : null;
    if (nextWin === null || t < nextWin.startSec) {
      const span = Math.max(0.001, win.endSec - win.startSec);
      const clampedT = Math.max(win.startSec, Math.min(win.endSec, t));
      return {
        sceneIndex: i,
        startSec: win.startSec,
        endSec: win.endSec,
        localProgress: Math.max(0, Math.min(1, (clampedT - win.startSec) / span)),
      };
    }
  }

  const last = schedule.scenes[count - 1]!;
  return {
    sceneIndex: count - 1,
    startSec: last.startSec,
    endSec: last.endSec,
    localProgress: 1,
  };
}

/**
 * Maps a canonical choreography timestamp onto the user's current schedule.
 */
export function mapCanonicalTimeToBeats(
  canonicalSec: number,
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = DEFAULT_BEAT_ENDS,
  canonicalBeatEnds: readonly number[] = DEFAULT_BEAT_ENDS
): number {
  const schedule = toSceneSchedule(beatEndsOrSchedule);
  const count = Math.min(schedule.scenes.length, canonicalBeatEnds.length);
  let baseStart = 0;
  for (let i = 0; i < count; i++) {
    const baseEnd = canonicalBeatEnds[i]!;
    const win = schedule.scenes[i]!;
    if (canonicalSec <= baseEnd || i === count - 1) {
      const p = Math.max(
        0,
        Math.min(1, (canonicalSec - baseStart) / Math.max(0.001, baseEnd - baseStart))
      );
      return win.startSec + p * (win.endSec - win.startSec);
    }
    baseStart = baseEnd;
  }
  return schedule.totalDurationSec;
}

export interface KineticCaptionChunk {
  words: string[];
  highlightWordIndex: number;
  tone: 'gold' | 'red';
  popProgressMs: number;
}

const KEY_TRIGGER_PATTERNS: RegExp[] = [
  /^(?:2-3-1|1-2-1|ثلاثة|أربعة|كارثة|مرتدة|مرتدات|سيطرة|يسيطر|بتسيطر|السباعي|الخماسي|بالخماسي|بالمرتدات|المعيّن|التدوير|غلط|بتخسر)$/,
  /^(?:صفوف|جامدة|تنقطع|زوايا|تمرير|المدافعين|ينهار|ويخسر|تنسف|دكة|دكّة|تغطّي|أقفل|العمق|بيدمّرها|قاتلة|بمرتدة|الذهبي|ممنوع|التجمّد|بتنقفل|وبتنكشف)$/,
  /^(?:تتغيّر|الأطراف|يفتحوا|النص|رابط|الهجوم|الخط|عالخط|جناحان|الجناحين|محطة|كمحطة|خيارات|بيوقف|بتخنق|ثغرة|يوسّع|يوسّعا|يسحب|المتحرّك|بيتحرّك)$/,
  /^(?:مثلثات|المثلث|العمق|المهاجم|الشباك|بالشباك|سحبوا|لبرا|مرّر|وبدّل|مركزك|فوراً|بلا|مراوغة|يغطّي|لحاله|الضغط|الممر|بنغيّر|انعزل|وحده)$/,
  /^(?:تنهار|بتنهار|تخسر|تكاسلوا|جدار|يساندوا|ضرب|يدافع|المهاري|احفظها|لحجزك|تكسرها|بالتعليقات|نرتدّ|يوجّه|يأخّر|يؤخّر|الوسطين|يضغط|تحوّل)$/,
  /^(?:التزام|افتحوا|سكّروا|يحسم|3|2|4|90%|مساند|يأمّن|يثبّت|يقطع|وسّع|ضمّ|بالهجوم)$/,
  /^(?:تفلت|مراوغة|انتباهه|اللحظة|ينشغل|قطرياً|المساحة|قدّامك|الرقابة|بالتوقيت|والمكان|بالسرعة)$/,
  /^(?:تكتيكياً|التغطية|ميت|الارتكاز|الظل|ممر|نظيف|45|درجة|بلمسة|امسح|اخرج|استلم|الضغط|المدافعين|يثبت|ينزل)$/,
  /^(?:7-a-side|5-a-side|6-a-side|8-a-side|5v5|6v6|7v7|8v8|3-3-1|3-2-1|2-3-1|1-2-1|5-1-1|3-2-2|overlap|overlaps|underlap|half-space|half-turn|blind-side|shadow|trap|third-man|cutback|counter|counter-attack|counter-attacks|block|pivot|anchor|anchors|triangles|drop|press|width|depth|wall|pocket|space|delay|freeze|freezes|trigger|switch|diamond|mistake|secret|exposed|isolated|unlocks|break|unbreakable|control|discipline)$/i,
];

function pickHighlightWordIndex(words: string[]): number {
  if (words.length === 0) return -1;
  const cleaned = words.map((w) => w.replace(/[…،؟!.,:]/g, ''));
  for (const pat of KEY_TRIGGER_PATTERNS) {
    const idx = cleaned.findIndex((w) => pat.test(w));
    if (idx !== -1) return idx;
  }
  let bestIdx = 0;
  let bestLen = -1;
  cleaned.forEach((clean, idx) => {
    if (clean.length > bestLen) {
      bestLen = clean.length;
      bestIdx = idx;
    }
  });
  return bestIdx;
}

/**
 * Splits an Arabic scene sentence cleanly into high-retention 3–5 word chunks.
 */
export function chunkArabicCaption(sentence: string): string[][] {
  const words = sentence.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  if (words.length <= 5) return [words];

  const chunkCount = Math.max(2, Math.round(words.length / 4));
  const chunks: string[][] = [];
  let cursor = 0;
  for (let c = 0; c < chunkCount; c++) {
    const remainingWords = words.length - cursor;
    const remainingChunks = chunkCount - c;
    const size = Math.ceil(remainingWords / remainingChunks);
    const slice = words.slice(cursor, cursor + size);
    if (slice.length > 0) chunks.push(slice);
    cursor += size;
  }
  return chunks;
}

/**
 * Resolves the exact 3–5 word RTL kinetic caption chunk, highlight trigger word, tone,
 * and 110ms pop elapsed time synchronized directly to scene timestamps.
 */
export function resolveActiveCaptionChunk(
  sentence: string,
  sceneStartSec: number,
  sceneEndSec: number,
  timeSec: number,
  sceneIndex: SceneIndex,
  sceneLocalProgress: number,
  toneOverride?: 'gold' | 'red'
): KineticCaptionChunk | null {
  const chunks = chunkArabicCaption(sentence);
  if (chunks.length === 0) return null;

  const span = Math.max(0.1, sceneEndSec - sceneStartSec);
  const weights = chunks.map((ch) => Math.max(4, ch.join(' ').length));
  const totalW = weights.reduce((a, b) => a + b, 0);

  const relSec = Math.max(0, Math.min(span, timeSec - sceneStartSec));
  let accumSec = 0;
  let activeWords = chunks[chunks.length - 1]!;
  let chunkStartSec = 0;

  for (let i = 0; i < chunks.length; i++) {
    const chunkDur = (weights[i]! / totalW) * span;
    const nextAccum = accumSec + chunkDur;
    if (relSec < nextAccum || i === chunks.length - 1) {
      activeWords = chunks[i]!;
      chunkStartSec = accumSec;
      break;
    }
    accumSec = nextAccum;
  }

  const isDangerScene =
    toneOverride !== undefined
      ? toneOverride === 'red'
      : (sceneIndex === 0 && sceneLocalProgress >= 0.55) ||
        sceneIndex === 1 ||
        (sceneIndex === 4 && sceneLocalProgress < 0.5625);

  return {
    words: activeWords,
    highlightWordIndex: pickHighlightWordIndex(activeWords),
    tone: isDangerScene ? 'red' : 'gold',
    popProgressMs: Math.max(0, (relSec - chunkStartSec) * 1000),
  };
}
