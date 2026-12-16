import { detectHookCliche } from './scoringAndGates';
import {
  HookGateIssue,
  HookGateReport,
  ProductionPackage18,
  ReelLanguage,
  SceneKeyframePlan,
} from './types';

const ENGLISH_BANNED_OPENERS = [
  'welcome back',
  'in this video',
  'today we are going to',
  'hey guys',
  'did you know',
  "let's talk about",
];

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Trims leading filler phrases ("اليوم", "في هذا الفيديو", "أهلاً بكم", etc.)
 * and sharpens the opening sentence into <= 5 punchy scroll-stopping words.
 */
export function autoSharpenOpeningHook(text: string, lang: ReelLanguage = 'ar'): string {
  let clean = text.trim();
  if (!clean) {
    return lang === 'en' ? 'STOP DOING THIS ❌' : 'وقف هالغلط فوراً ❌';
  }

  if (lang === 'en') {
    clean = clean
      .replace(/^(welcome back to|hey guys|in this video|today we're looking at|did you know that)\s*/i, '')
      .replace(/^how to\s+/i, 'Stop losing on ')
      .trim();
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length <= 5) return words.join(' ');
    return words.slice(0, 5).join(' ').replace(/[،,.!؟?]+$/, '') + '!';
  }

  clean = clean
    .replace(
      /^(السلام عليكم ورحمة الله|أهلاً بكم في|اهلا بكم في|في هذا الفيديو|اليوم سنتحدث عن|اليوم رح نحكي عن|اليوم سنتكلم عن|هل تعلم أن|هل تعلم ان|سأشرح لكم اليوم)\s*/i,
      ''
    )
    .replace(/^(بصراحة|تخيّل لو|شاهد كيف)\s+/i, '')
    .trim();

  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length <= 5) return words.join(' ');
  return words.slice(0, 5).join(' ').replace(/[،,.!؟?]+$/, '') + '!';
}

/**
 * 0–3s Hook Stress-Test Gate:
 * Evaluates a Reel's opening 3 seconds for Skip Rate prevention before export.
 */
export function analyzeHookRetentionGate(
  production: ProductionPackage18,
  opts?: {
    language?: ReelLanguage;
    voiceBuffer?: AudioBuffer | null;
    maxDeadAirGapSec?: number;
  }
): HookGateReport {
  const lang = opts?.language ?? 'ar';
  const isEn = lang === 'en';
  const scenes = production.scenes ?? [];
  const firstScene = scenes[0];

  const openerText = isEn
    ? firstScene?.onScreenTextEn || production.en?.selectedHook || firstScene?.voiceLineEn || production.selectedHook
    : firstScene?.onScreenText || firstScene?.voiceLine || production.selectedHook;

  const spokenOpener = isEn
    ? firstScene?.voiceLineEn || production.en?.selectedHook || ''
    : firstScene?.voiceLine || production.selectedHook || '';

  const hookWordCount = countWords(openerText);
  const firstBeatDur = firstScene
    ? Math.max(0.5, (isEn && typeof firstScene.endSecEn === 'number' ? firstScene.endSecEn : firstScene.endSec) - firstScene.startSec)
    : 3.0;

  let maxBeatGapSec = 0;
  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i]!;
    const end = isEn && typeof sc.endSecEn === 'number' ? sc.endSecEn : sc.endSec;
    const dur = Math.max(0, end - sc.startSec);
    if (dur > maxBeatGapSec) maxBeatGapSec = dur;
  }

  const issues: HookGateIssue[] = [];
  let score = 100;

  // 1. On-screen opener <= 5 words (Reels eye-scan under 0.6s)
  if (hookWordCount > 5) {
    score -= 22;
    issues.push({
      id: 'hook-word-count',
      severity: 'error',
      labelAr: `نص الهوك على الشاشة طويل (${hookWordCount} كلمات) — الحد الأعلى 5 كلمات`,
      labelEn: `On-screen hook is too wordy (${hookWordCount} words) — max 5 words`,
      fixHintAr: 'اضغط «شحذ الهوك تلقائياً» لاختصاره لـ 3–4 كلمات صادمة.',
    });
  } else {
    issues.push({
      id: 'hook-word-count',
      severity: 'pass',
      labelAr: `نص الشاشة الأولى حاد (${hookWordCount} كلمات ≤ 5)`,
      labelEn: `On-screen opener is punchy (${hookWordCount} words <= 5)`,
    });
  }

  // 2. Banned cliché detection
  const arCliche = detectHookCliche(spokenOpener);
  const enLower = spokenOpener.toLowerCase();
  const enCliche = ENGLISH_BANNED_OPENERS.find((p) => enLower.includes(p)) ?? null;
  if (arCliche || enCliche) {
    score -= 26;
    issues.push({
      id: 'hook-cliche',
      severity: 'error',
      labelAr: `مقدمة تقليدية مرفوضة (${arCliche ?? enCliche}) ترفع معدل التخطي`,
      labelEn: `Filler opener detected ("${enCliche ?? arCliche}") — hurts 3s retention`,
      fixHintAr: 'ابدأ مباشرة بالخطأ أو الفخ بلا تحية.',
    });
  } else {
    issues.push({
      id: 'hook-cliche',
      severity: 'pass',
      labelAr: 'خلو تام من المقدمات البطيئة أو الكليشيهات',
      labelEn: 'Zero slow greetings or filler intros',
    });
  }

  // 3. First visual shift speed & shock contrast
  const hasMatchCut = Boolean(production.matchCut?.imageDataUrl);
  const hasOpeningPunch =
    hasMatchCut ||
    firstScene?.onScreenTone === 'red' ||
    firstScene?.onScreenTone === 'gold' ||
    firstBeatDur <= 2.4;

  if (!hasOpeningPunch || firstBeatDur > 3.2) {
    score -= 18;
    issues.push({
      id: 'first-visual-shift',
      severity: 'warn',
      labelAr: `أول تغيّر بصري بطيء (${firstBeatDur.toFixed(1)}ث) — يُفضّل حركة/صدمة خلال ≤ 2.2ث`,
      labelEn: `Opening beat holds for ${firstBeatDur.toFixed(1)}s — tighten below 2.2s`,
      fixHintAr: 'فعّل نمط الصدمة السريعة أو ارفع لقطة مباراة لثانية 0–2.',
    });
  } else {
    issues.push({
      id: 'first-visual-shift',
      severity: 'pass',
      labelAr: hasMatchCut
        ? 'انتقال بصري قوي: لقطة مباراة حقيقية ← لوحة 3D'
        : `تحوّل بصري سريع عند ${firstBeatDur.toFixed(1)}ث`,
      labelEn: hasMatchCut
        ? 'Real Match-Cut opener -> 3D board cross-dissolve active'
        : `Visual beat shifts briskly at ${firstBeatDur.toFixed(1)}s`,
    });
  }

  // 4. Mid-reel beat pace (prevent drop-off)
  if (maxBeatGapSec > 4.6) {
    score -= 14;
    issues.push({
      id: 'beat-gap',
      severity: 'warn',
      labelAr: `يوجد مشهد ثابت بطول ${maxBeatGapSec.toFixed(1)}ث — قسّمه لحركتين لرفع الإكمال`,
      labelEn: `Static beat spans ${maxBeatGapSec.toFixed(1)}s — split under 3.8s`,
    });
  }

  // 5. Audio dead-air check
  let hasDeadAirRisk = false;
  if (opts?.voiceBuffer) {
    const measuredGap = measureLongestSilenceSec(opts.voiceBuffer);
    if (measuredGap > (opts.maxDeadAirGapSec ?? 0.42)) {
      hasDeadAirRisk = true;
      score -= 16;
      issues.push({
        id: 'dead-air',
        severity: 'warn',
        labelAr: `صمت صوتي بطول ${measuredGap.toFixed(2)}ث — قصّ الصمت بضغطة واحدة`,
        labelEn: `Dead-air silence (${measuredGap.toFixed(2)}s) detected — auto-trim ready`,
      });
    } else {
      issues.push({
        id: 'dead-air',
        severity: 'pass',
        labelAr: 'التدفق الصوتي مشدود بلا فجوات صمت > 0.35ث',
        labelEn: 'Audio waveform tight with zero dead-air gaps',
      });
    }
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  const hasError = issues.some((i) => i.severity === 'error');
  return {
    passed: !hasError && finalScore >= 72,
    score: finalScore,
    hookWordCount,
    maxBeatGapSec: Number(maxBeatGapSec.toFixed(2)),
    hasOpeningPunch,
    hasDeadAirRisk,
    issues,
  };
}

/**
 * Measures the longest internal/leading silence span inside an AudioBuffer.
 */
export function measureLongestSilenceSec(
  buffer: AudioBuffer,
  amplitudeThreshold = 0.012
): number {
  const ch = buffer.getChannelData(0);
  const sr = buffer.sampleRate;
  const step = Math.max(1, Math.floor(sr * 0.02)); // 20ms window
  let maxSilentSamples = 0;
  let currentSilent = 0;

  for (let i = 0; i < ch.length; i += step) {
    let peak = 0;
    const end = Math.min(ch.length, i + step);
    for (let j = i; j < end; j++) {
      const v = Math.abs(ch[j]!);
      if (v > peak) peak = v;
    }
    if (peak < amplitudeThreshold) {
      currentSilent += end - i;
      if (currentSilent > maxSilentSamples) {
        maxSilentSamples = currentSilent;
      }
    } else {
      currentSilent = 0;
    }
  }
  return maxSilentSamples / sr;
}

/**
 * Removes dead-air pauses longer than maxSilenceSec (default 0.35s) from any AudioBuffer,
 * keeping crisp natural breaths (0.14s) for effortless zero-skip voiceover pacing.
 */
export function trimDeadAirFromAudioBuffer(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  maxSilenceSec = 0.35,
  retainedBreathSec = 0.14,
  amplitudeThreshold = 0.012
): { buffer: AudioBuffer; trimmedSec: number } {
  const sr = buffer.sampleRate;
  const chCount = buffer.numberOfChannels;
  const leadData = buffer.getChannelData(0);
  const winSize = Math.max(1, Math.floor(sr * 0.02)); // 20ms blocks

  const windows: Array<{ start: number; end: number; silent: boolean }> = [];
  for (let start = 0; start < buffer.length; start += winSize) {
    const end = Math.min(buffer.length, start + winSize);
    let peak = 0;
    for (let i = start; i < end; i++) {
      const v = Math.abs(leadData[i]!);
      if (v > peak) peak = v;
    }
    windows.push({ start, end, silent: peak < amplitudeThreshold });
  }

  // Strip leading and trailing pure silence, compress mid silent runs > maxSilenceSec
  let firstSpeechIdx = windows.findIndex((w) => !w.silent);
  let lastSpeechIdx = -1;
  for (let i = windows.length - 1; i >= 0; i--) {
    if (!windows[i]!.silent) {
      lastSpeechIdx = i;
      break;
    }
  }
  if (firstSpeechIdx < 0 || lastSpeechIdx < firstSpeechIdx) {
    return { buffer, trimmedSec: 0 };
  }

  const keepLeadWindows = Math.max(0, firstSpeechIdx - 2);
  const keepTailWindows = Math.min(windows.length - 1, lastSpeechIdx + 3);
  const maxSilentWindows = Math.max(1, Math.round(maxSilenceSec / 0.02));
  const keepBreathWindows = Math.max(1, Math.round(retainedBreathSec / 0.02));

  const keptRanges: Array<{ start: number; end: number }> = [];
  let silentRun: Array<{ start: number; end: number }> = [];

  const flushSilentRun = () => {
    if (silentRun.length === 0) return;
    if (silentRun.length > maxSilentWindows) {
      const slice = silentRun.slice(0, keepBreathWindows);
      keptRanges.push(...slice);
    } else {
      keptRanges.push(...silentRun);
    }
    silentRun = [];
  };

  for (let i = keepLeadWindows; i <= keepTailWindows; i++) {
    const w = windows[i]!;
    if (w.silent) {
      silentRun.push({ start: w.start, end: w.end });
    } else {
      flushSilentRun();
      keptRanges.push({ start: w.start, end: w.end });
    }
  }
  flushSilentRun();

  const totalOutSamples = keptRanges.reduce((sum, r) => sum + (r.end - r.start), 0);
  if (totalOutSamples <= 0 || totalOutSamples >= buffer.length * 0.99) {
    return { buffer, trimmedSec: 0 };
  }

  const out = ctx.createBuffer(chCount, totalOutSamples, sr);
  for (let c = 0; c < chCount; c++) {
    const src = buffer.getChannelData(c);
    const dst = out.getChannelData(c);
    let cursor = 0;
    for (const range of keptRanges) {
      dst.set(src.subarray(range.start, range.end), cursor);
      cursor += range.end - range.start;
    }
  }

  const trimmedSec = Math.max(0, Number(((buffer.length - totalOutSamples) / sr).toFixed(2)));
  return { buffer: out, trimmedSec };
}

export interface AiVoicePacingAnalysis {
  wordCount: number;
  estimatedSec: number;
  pacingStatus: 'too_short' | 'ideal_30s' | 'too_long';
  pacingLabelAr: string;
  pacingLabelEn: string;
  stumbleTokens: string[];
  isAiVoiceClean: boolean;
}

const ARABIC_DIGIT_WORDS: Record<string, string> = {
  '0': 'صفر',
  '1': 'واحد',
  '2': 'اثنين',
  '3': 'ثلاث',
  '4': 'أربع',
  '5': 'خمس',
  '6': 'ست',
  '7': 'سبع',
  '8': 'ثماني',
  '9': 'تسع',
  '10': 'عشر',
  '11': 'أحد عشر',
  '15': 'خمس عشرة',
  '20': 'عشرين',
  '24': 'أربع وعشرين',
  '25': 'خمس وعشرين',
  '30': 'ثلاثين',
  '45': 'خمس وأربعين',
  '50': 'خمسين',
  '60': 'ستين',
  '70': 'سبعين',
  '80': 'ثمانين',
  '90': 'تسعين',
  '95': 'خمس وتسعين',
  '100': 'مئة',
};

/**
 * Evaluates a script against the ideal ~30s Million-View Reel cadence (~60–78 Arabic words
 * at ~2.45 words/sec) and detects raw Latin acronyms, percentages, numbers, emojis, or
 * parenthetical notes that make Arabic AI TTS stumble.
 */
export function analyzeScriptForAiVoiceAndPacing(
  script: string,
  lang: ReelLanguage = 'ar'
): AiVoicePacingAnalysis {
  const trimmed = script.trim();
  const wordCount = countWords(trimmed);
  const wps = lang === 'en' ? 2.75 : 2.45;
  const estimatedSec = wordCount > 0 ? Number((wordCount / wps).toFixed(1)) : 0;

  let pacingStatus: AiVoicePacingAnalysis['pacingStatus'] = 'ideal_30s';
  let pacingLabelAr = `مثالي لريل 30ث (~${estimatedSec.toFixed(0)}ث)`;
  let pacingLabelEn = `Ideal ~30s Reel (~${estimatedSec.toFixed(0)}s)`;

  if (wordCount === 0 || estimatedSec < 22) {
    pacingStatus = 'too_short';
    pacingLabelAr = wordCount === 0 ? 'اكتب السكربت للقياس' : `قصير (${estimatedSec.toFixed(0)}ث — المستهدف 25–32ث)`;
    pacingLabelEn = wordCount === 0 ? 'Write a script to measure' : `Short (${estimatedSec.toFixed(0)}s — target 25–32s)`;
  } else if (estimatedSec > 34) {
    pacingStatus = 'too_long';
    pacingLabelAr = `طويل (${estimatedSec.toFixed(0)}ث — اختصره تحت 32ث لرفع الإكمال)`;
    pacingLabelEn = `Long (${estimatedSec.toFixed(0)}s — tighten under 32s)`;
  }

  const stumbleSet = new Set<string>();
  if (lang === 'ar' && trimmed) {
    const latinMatches = trimmed.match(/\b[A-Za-z][A-Za-z0-9/+-]*\b/g) ?? [];
    for (const m of latinMatches) stumbleSet.add(m);

    const numPctMatches = trimmed.match(/\b\d+\s*%|\b\d+\/\d+\b|\b\d+v\d+\b|\b\d+\b/gi) ?? [];
    for (const m of numPctMatches) stumbleSet.add(m.trim());

    const parenMatches = trimmed.match(/\([^)]{1,40}\)|\[[^\]]{1,40}\]/g) ?? [];
    for (const m of parenMatches) stumbleSet.add(m);

    const emojiMatches = trimmed.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu) ?? [];
    if (emojiMatches.length > 0) stumbleSet.add('رموز إيموجي');
  }

  const stumbleTokens = Array.from(stumbleSet).slice(0, 8);
  return {
    wordCount,
    estimatedSec,
    pacingStatus,
    pacingLabelAr,
    pacingLabelEn,
    stumbleTokens,
    isAiVoiceClean: stumbleTokens.length === 0,
  };
}

/**
 * 1-Click Arabic AI TTS Sanitizer:
 * Rewrites Latin acronyms, pitch formats, ratios, numbers, emojis, and parenthetical notes
 * into natural spoken Arabic so Gemini / ElevenLabs TTS reads smoothly with zero robotic stumbles.
 */
export function sanitizeArabicScriptForAiVoice(script: string): string {
  let out = script;

  // Strip parenthetical/bracketed stage directions like (صوت صفارة) or [Scene 1]
  out = out.replace(/\[[^\]]*\]/g, ' ').replace(/\([^)]*\)/g, ' ');

  // Strip emojis and decorative symbols
  out = out.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}✅❌⚡🔥🎯⚖️👇⚔️]/gu, '');

  // Replace pitch formats & common tactical ratios first
  out = out
    .replace(/\b5\s*v\s*5\b/gi, 'الخماسي')
    .replace(/\b6\s*v\s*6\b/gi, 'السداسي')
    .replace(/\b7\s*v\s*7\b/gi, 'السباعي')
    .replace(/\b11\s*v\s*11\b/gi, 'الملعب الكبير')
    .replace(/\b50\s*\/\s*50\b/g, 'خمسين خمسين')
    .replace(/\b1\s*v\s*1\b/gi, 'واحد ضد واحد')
    .replace(/\b2\s*v\s*1\b/gi, 'اثنين ضد واحد')
    .replace(/\b1\s*v\s*2\b/gi, 'واحد ضد اثنين')
    .replace(/\b3\s*v\s*2\b/gi, 'ثلاثة ضد اثنين');

  // Replace common tactical Latin acronyms with natural Arabic speech
  const termMap: Array<[RegExp, string]> = [
    [/\bPOV\b/gi, 'زاوية اللاعب'],
    [/\bR2\b/gi, 'المقوّسة'],
    [/\bGK\b/gi, 'حارس المرمى'],
    [/\bCB\b/gi, 'قلب الدفاع'],
    [/\bRB\b/gi, 'الظهير الأيمن'],
    [/\bLB\b/gi, 'الظهير الأيسر'],
    [/\bCDM\b/gi, 'لاعب الارتكاز'],
    [/\bCAM\b/gi, 'صانع اللعب'],
    [/\bCM\b/gi, 'لاعب الوسط'],
    [/\bRW\b/gi, 'الجناح الأيمن'],
    [/\bLW\b/gi, 'الجناح الأيسر'],
    [/\bST\b/gi, 'المهاجم'],
    [/\bVS\b/gi, 'ضد'],
    [/\b3D\b/gi, 'ثلاثي الأبعاد'],
    [/\bA\s*\/\s*B\s*\/\s*C\b/gi, 'الخيار الأول أو الثاني أو الثالث'],
    [/\bA\b/g, 'الخيار الأول'],
    [/\bB\b/g, 'الخيار الثاني'],
    [/\bC\b/g, 'الخيار الثالث'],
  ];
  for (const [regex, replacement] of termMap) {
    out = out.replace(regex, replacement);
  }

  // Replace percentages like 90% -> تسعين بالمئة
  out = out.replace(/\b(\d{1,3})\s*%/g, (_, num: string) => {
    const word = ARABIC_DIGIT_WORDS[num] ?? num;
    return `${word} بالمئة`;
  });

  // Replace standalone small/common numbers with spoken Arabic words
  out = out.replace(/\b(\d{1,3})\b/g, (match) => ARABIC_DIGIT_WORDS[match] ?? match);

  // Clean up spacing while preserving line breaks
  return out
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1] !== ''))
    .join('\n')
    .trim();
}

export type HookGateIssueId =
  | 'hook-word-count'
  | 'hook-cliche'
  | 'first-visual-shift'
  | 'beat-gap'
  | 'dead-air';

function stripOpenerCliche(text: string, lang: ReelLanguage): string {
  let out = text.trim();
  if (lang === 'en') {
    for (const phrase of ENGLISH_BANNED_OPENERS) {
      const rx = new RegExp(`^${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[,:.!?\\s-]*`, 'i');
      out = out.replace(rx, '').trim();
    }
    if (!out) return 'Watch this tactical trap before your next match!';
    return out.charAt(0).toUpperCase() + out.slice(1);
  }

  out = out
    .replace(
      /^(السلام عليكم ورحمة الله وبركاته|السلام عليكم ورحمة الله|السلام عليكم|مرحباً بكم في|مرحبا بكم في|أهلاً بكم في|اهلا بكم في|في هذا الفيديو|اليوم سنتحدث عن|اليوم رح نحكي عن|اليوم سنتكلم عن|سأشرح لكم اليوم|هل تعلم أن|هل تعلم ان|هل تعلم)[،,:!\s-]*/i,
      ''
    )
    .trim();

  if (!out || detectHookCliche(out)) {
    out = out
      .replace(/(السلام عليكم|في هذا الفيديو|اليوم سنتحدث عن|اليوم سنتكلم عن|هل تعلم|أهلاً بكم|مرحباً بكم)/gi, '')
      .replace(/^[،,:!\s-]+/, '')
      .trim();
  }
  return out || 'انتبه لهذه الحركة التكتيكية التي تحسم المباراة!';
}

function splitWordsIntoParts(text: string, parts: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (parts <= 1) return [text.trim()];
  if (words.length === 0) return Array.from({ length: parts }, () => '');
  const out: string[] = [];
  let cursor = 0;
  for (let i = 0; i < parts; i++) {
    const remainingWords = words.length - cursor;
    const remainingParts = parts - i;
    const take = Math.max(1, Math.ceil(remainingWords / remainingParts));
    const slice = words.slice(cursor, cursor + take);
    out.push(slice.length > 0 ? slice.join(' ') : words[words.length - 1]!);
    cursor = Math.min(words.length, cursor + take);
  }
  return out;
}

function lerpNum(a: number, b: number, t: number): number {
  return Number((a + (b - a) * t).toFixed(4));
}

function splitSceneIntoSubBeats(
  scene: SceneKeyframePlan,
  cutTimes: number[],
  isEn: boolean,
  sceneEnd: number
): SceneKeyframePlan[] {
  const parts = cutTimes.length + 1;
  const boundaries = [scene.startSec, ...cutTimes, sceneEnd];
  const arVoiceParts = splitWordsIntoParts(scene.voiceLine, parts);
  const enVoiceParts = scene.voiceLineEn ? splitWordsIntoParts(scene.voiceLineEn, parts) : null;
  const baseZoom = scene.cameraZoom ?? 1.0;
  const basePitch = scene.cameraPitchDeg ?? 55;
  const baseYaw = scene.cameraYawDeg ?? 0;
  const baseRoll = scene.cameraRollDeg ?? 0;
  const totalSpan = Math.max(0.1, sceneEnd - scene.startSec);

  const subBeats: SceneKeyframePlan[] = [];
  for (let pIdx = 0; pIdx < parts; pIdx++) {
    const sStart = Number(boundaries[pIdx]!.toFixed(2));
    const sEnd = Number(boundaries[pIdx + 1]!.toFixed(2));
    const t0 = Math.max(0, Math.min(1, (sStart - scene.startSec) / totalSpan));
    const t1 = Math.max(t0, Math.min(1, (sEnd - scene.startSec) / totalSpan));

    const partTracks = scene.actorTracks?.map((tr) => ({
      ...tr,
      from: {
        x: lerpNum(tr.from.x, tr.to.x, t0),
        y: lerpNum(tr.from.y, tr.to.y, t0),
      },
      to: {
        x: lerpNum(tr.from.x, tr.to.x, t1),
        y: lerpNum(tr.from.y, tr.to.y, t1),
      },
      control: undefined,
    }));

    const partBall =
      scene.ballTrajectory
        ? {
            ...scene.ballTrajectory,
            from: {
              x: lerpNum(scene.ballTrajectory.from.x, scene.ballTrajectory.to.x, t0),
              y: lerpNum(scene.ballTrajectory.from.y, scene.ballTrajectory.to.y, t0),
            },
            to: {
              x: lerpNum(scene.ballTrajectory.from.x, scene.ballTrajectory.to.x, t1),
              y: lerpNum(scene.ballTrajectory.from.y, scene.ballTrajectory.to.y, t1),
            },
            control: undefined,
            triggerNetRipple: pIdx === parts - 1 ? scene.ballTrajectory.triggerNetRipple : false,
          }
        : scene.ballTrajectory;

    // Alternate broadcast camera framing across split parts so every cut feels visually fresh
    const angleShift = pIdx % 2 === 0 ? 0 : 1;
    const nextZoom =
      pIdx === 0
        ? baseZoom
        : Number(Math.max(0.84, Math.min(1.18, angleShift ? baseZoom * 0.91 : baseZoom * 1.07)).toFixed(2));
    const nextPitch =
      pIdx === 0
        ? basePitch
        : Math.max(44, Math.min(66, angleShift ? basePitch + 7 : basePitch - 5));
    const nextYaw =
      pIdx === 0
        ? baseYaw
        : Number(Math.max(-12, Math.min(12, baseYaw + (angleShift ? 6.5 : -5.0))).toFixed(1));
    const nextRoll =
      pIdx === 0
        ? baseRoll
        : Number(Math.max(-5.5, Math.min(5.5, baseRoll + (angleShift ? 2.6 : -2.2))).toFixed(1));

    const partVoiceAr = arVoiceParts[pIdx] ?? scene.voiceLine;
    const partVoiceEn = enVoiceParts ? enVoiceParts[pIdx] ?? scene.voiceLineEn : scene.voiceLineEn;
    const partScreenAr =
      pIdx === 0 ? scene.onScreenText : autoSharpenOpeningHook(partVoiceAr, 'ar');
    const partScreenEn =
      pIdx === 0
        ? scene.onScreenTextEn
        : partVoiceEn
          ? autoSharpenOpeningHook(partVoiceEn, 'en')
          : scene.onScreenTextEn;

    subBeats.push({
      ...scene,
      startSec: sStart,
      endSec: isEn ? scene.endSec : sEnd,
      endSecEn: isEn ? sEnd : scene.endSecEn,
      phaseLabel:
        parts > 1 ? `${scene.phaseLabel} (${pIdx + 1}/${parts})` : scene.phaseLabel,
      phaseLabelEn:
        parts > 1 && scene.phaseLabelEn
          ? `${scene.phaseLabelEn} (${pIdx + 1}/${parts})`
          : scene.phaseLabelEn,
      voiceLine: partVoiceAr,
      voiceLineEn: partVoiceEn,
      onScreenText: partScreenAr,
      onScreenTextEn: partScreenEn,
      actorTracks: partTracks,
      ballTrajectory: partBall,
      cameraZoom: nextZoom,
      cameraPitchDeg: nextPitch,
      cameraYawDeg: nextYaw,
      cameraRollDeg: nextRoll,
      sfxCue: pIdx === 0 ? scene.sfxCue : 'whoosh',
      // Keep Save Card checklist cleanly on the final sub-beat
      saveChecklistAr: pIdx === parts - 1 ? scene.saveChecklistAr : undefined,
      saveChecklistEn: pIdx === parts - 1 ? scene.saveChecklistEn : undefined,
      seamlessLoopOut: pIdx === parts - 1 ? scene.seamlessLoopOut : false,
    });
  }

  return subBeats;
}

/**
 * One-click auto-fixer for ALL Hook Retention Gate production warnings:
 * - Shortens wordy on-screen opener <= 5 words
 * - Strips slow greeting clichés from opening spoken line
 * - Tightens slow Beat 1 (> 3.2s) into a crisp <= 2.15s visual shock + continuation
 * - Splits any static scene > 4.4s into brisk dynamic sub-beats without altering total audio length
 */
export function autoFixHookGateProduction(
  production: ProductionPackage18,
  opts?: {
    language?: ReelLanguage;
    onlyIssueId?: HookGateIssueId;
  }
): {
  production: ProductionPackage18;
  fixedLabelsAr: string[];
  fixedLabelsEn: string[];
} {
  const lang = opts?.language ?? 'ar';
  const isEn = lang === 'en';
  const only = opts?.onlyIssueId;
  const fixedLabelsAr: string[] = [];
  const fixedLabelsEn: string[] = [];

  let scenes: SceneKeyframePlan[] = (production.scenes ?? []).map((sc) => ({ ...sc }));
  if (scenes.length === 0) {
    return { production, fixedLabelsAr, fixedLabelsEn };
  }

  let selectedHook = production.selectedHook;
  let enPack = production.en ? { ...production.en } : undefined;

  // 1. Fix hook-word-count (on-screen hook <= 5 words)
  if (!only || only === 'hook-word-count') {
    const first = scenes[0]!;
    const currentScreen = isEn
      ? first.onScreenTextEn || enPack?.selectedHook || first.voiceLineEn || ''
      : first.onScreenText || first.voiceLine || selectedHook;
    if (countWords(currentScreen) > 5) {
      const sharpened = autoSharpenOpeningHook(currentScreen, lang);
      if (isEn) {
        scenes[0] = { ...first, onScreenTextEn: sharpened, onScreenTone: 'red' };
        if (enPack) enPack.selectedHook = sharpened;
      } else {
        scenes[0] = { ...first, onScreenText: sharpened, onScreenTone: 'red' };
        selectedHook = sharpened;
      }
      fixedLabelsAr.push('تم اختصار نص الشاشة الأولى (≤ 5 كلمات)');
      fixedLabelsEn.push('Sharpened opening on-screen hook (<= 5 words)');
    }
  }

  // 2. Fix hook-cliche (strip slow greeting / cliché from spoken opener)
  if (!only || only === 'hook-cliche') {
    const first = scenes[0]!;
    const spoken = isEn ? first.voiceLineEn || enPack?.selectedHook || '' : first.voiceLine || '';
    const hasCliche = isEn
      ? ENGLISH_BANNED_OPENERS.some((p) => spoken.toLowerCase().includes(p))
      : Boolean(detectHookCliche(spoken));
    if (hasCliche) {
      const cleaned = stripOpenerCliche(spoken, lang);
      if (isEn) {
        scenes[0] = {
          ...first,
          voiceLineEn: cleaned,
          onScreenTextEn: autoSharpenOpeningHook(cleaned, 'en'),
          onScreenTone: 'red',
        };
        if (enPack) enPack.selectedHook = cleaned;
      } else {
        scenes[0] = {
          ...first,
          voiceLine: cleaned,
          onScreenText: autoSharpenOpeningHook(cleaned, 'ar'),
          onScreenTone: 'red',
        };
        selectedHook = cleaned;
      }
      fixedLabelsAr.push('تمت إزالة المقدمة البطيئة من الهوك');
      fixedLabelsEn.push('Removed filler intro from opening line');
    }
  }

  // 3. Fix first-visual-shift (tighten opening beat <= 2.2s while preserving total audio length)
  if (!only || only === 'first-visual-shift') {
    const first = scenes[0]!;
    const firstEnd = isEn && typeof first.endSecEn === 'number' ? first.endSecEn : first.endSec;
    const firstDur = Math.max(0.5, firstEnd - first.startSec);
    if (firstDur > 3.0) {
      const cutAt = Number(Math.min(first.startSec + 2.1, first.startSec + firstDur * 0.45).toFixed(2));
      const splitFirst = splitSceneIntoSubBeats(
        { ...first, onScreenTone: 'red' },
        [cutAt],
        isEn,
        firstEnd
      );
      scenes = [...splitFirst, ...scenes.slice(1)];
      fixedLabelsAr.push(`تم تسريع أول تحوّل بصري إلى ${cutAt.toFixed(1)}ث`);
      fixedLabelsEn.push(`Tightened first visual shift to ${cutAt.toFixed(1)}s`);
    } else if (first.onScreenTone !== 'red' && first.onScreenTone !== 'gold') {
      scenes[0] = { ...first, onScreenTone: 'red' };
      fixedLabelsAr.push('تم تفعيل صدمة لونية فورية للمشهد الأول');
      fixedLabelsEn.push('Added high-contrast shock tone to opening beat');
    }
  }

  // 4. Fix beat-gap (split any scene > 4.4s into brisk <= 3.9s dynamic sub-beats)
  if (!only || only === 'beat-gap') {
    let splitCount = 0;
    const nextScenes: SceneKeyframePlan[] = [];
    for (const sc of scenes) {
      const scEnd = isEn && typeof sc.endSecEn === 'number' ? sc.endSecEn : sc.endSec;
      const dur = Math.max(0.5, scEnd - sc.startSec);
      if (dur > 4.4) {
        const parts = Math.max(2, Math.ceil(dur / 3.8));
        const step = dur / parts;
        const cuts: number[] = [];
        for (let k = 1; k < parts; k++) {
          cuts.push(Number((sc.startSec + step * k).toFixed(2)));
        }
        nextScenes.push(...splitSceneIntoSubBeats(sc, cuts, isEn, scEnd));
        splitCount += 1;
      } else {
        nextScenes.push(sc);
      }
    }
    if (splitCount > 0) {
      scenes = nextScenes;
      fixedLabelsAr.push(`تم تقسيم ${splitCount} مشهد طويل لحركات سريعة (≤ 4ث)`);
      fixedLabelsEn.push(`Split ${splitCount} slow beat(s) into brisk <= 4s cuts`);
    }
  }

  // Normalize sequential IDs, indices, and continuous start/end timestamps
  let prevEnd = 0;
  const normalizedScenes: SceneKeyframePlan[] = scenes.map((sc, idx) => {
    const endVal = isEn && typeof sc.endSecEn === 'number' ? sc.endSecEn : sc.endSec;
    const safeEnd = Number(Math.max(prevEnd + 0.5, endVal).toFixed(2));
    const nextSc: SceneKeyframePlan = isEn
      ? {
          ...sc,
          id: `scene-${idx + 1}`,
          index: idx,
          startSec: Number(prevEnd.toFixed(2)),
          endSecEn: safeEnd,
        }
      : {
          ...sc,
          id: `scene-${idx + 1}`,
          index: idx,
          startSec: Number(prevEnd.toFixed(2)),
          endSec: safeEnd,
        };
    prevEnd = safeEnd;
    return nextSc;
  });

  const fullScriptAr = normalizedScenes.map((s) => s.voiceLine).join('\n');
  if (enPack) {
    enPack.fullVoiceoverScript = normalizedScenes
      .map((s) => s.voiceLineEn || '')
      .filter(Boolean)
      .join('\n');
  }

  const nextProduction: ProductionPackage18 = {
    ...production,
    selectedHook,
    scenes: normalizedScenes,
    fullVoiceoverScript: isEn ? production.fullVoiceoverScript : fullScriptAr,
    totalDurationSec: isEn
      ? production.totalDurationSec
      : normalizedScenes[normalizedScenes.length - 1]?.endSec ?? production.totalDurationSec,
    en: enPack,
    updatedAt: Date.now(),
  };

  return {
    production: nextProduction,
    fixedLabelsAr,
    fixedLabelsEn,
  };
}


