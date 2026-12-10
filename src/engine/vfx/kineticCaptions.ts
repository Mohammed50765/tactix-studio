import { CANVAS_HEIGHT, CANVAS_WIDTH, SAFE_ZONES } from '../../schema/defaults';
import { clamp01, easeSpringCallout } from '../easing';
import {
  applyCanvasTextDirection,
  deduplicateConsecutiveWords,
  formatRtlCanvasText,
  makeFont,
} from '../textLayout';
import { type BrandTheme, isMaydanGoldTheme } from '../themes';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface KineticWordTiming {
  word: string;
  index: number;
  startRatio: number;
  endRatio: number;
  isEmphasis: boolean;
}

export interface KineticChunk {
  words: KineticWordTiming[];
  startRatio: number;
  endRatio: number;
}

const EMPHASIS_KEYWORDS = new Set([
  'خطأ',
  'صح',
  'مساحة',
  'عمياء',
  'هدف',
  'سرك',
  'السر',
  'فخ',
  'كارثة',
  'ذكي',
  'عادي',
  'تمريرة',
  'زاوية',
  'الرقم',
  '10',
  '6v6',
  'خطورة',
]);

const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u0640]/g;
const CLAUSE_END_PUNCT_RE = /[.،؛؟!…—:]$/;

/**
 * Arabic prepositions, conjunctions, interrogatives, and phrase heads that must NEVER
 * dangle at the end of a caption chunk (preventing cut-offs like "هل تفقد السيطرة بسبب").
 */
const DANGLING_END_WORDS = new Set([
  'بسبب',
  'في',
  'من',
  'على',
  'إلى',
  'الى',
  'عن',
  'مع',
  'قبل',
  'بعد',
  'خلال',
  'عند',
  'حول',
  'بين',
  'تحت',
  'فوق',
  'دون',
  'بدون',
  'نحو',
  'ضد',
  'حتى',
  'كي',
  'لكي',
  'لأن',
  'لان',
  'إذا',
  'اذا',
  'حين',
  'عندما',
  'بينما',
  'الذي',
  'التي',
  'الذين',
  'هل',
  'كيف',
  'لماذا',
  'متى',
  'أين',
  'اين',
  'ما',
  'لا',
  'لم',
  'لن',
  'ليس',
  'لكن',
  'بل',
  'أو',
  'او',
  'أم',
  'ام',
  'ثم',
  'و',
  'إن',
  'ان',
  'أن',
  'كل',
  'أغلب',
  'اغلب',
  'أكثر',
  'اكثر',
  'أول',
  'اول',
  'هو',
  'هي',
  'فخ',
  'سر',
  'إتقان',
  'اتقان',
]);

/** Words that naturally START a new sub-clause or prepositional phrase (preferred break-before points). */
const PREFERRED_BREAK_BEFORE_WORDS = new Set([
  'في',
  'من',
  'على',
  'إلى',
  'الى',
  'عن',
  'مع',
  'بين',
  'بسبب',
  'قبل',
  'بعد',
  'خلال',
  'دون',
  'بدون',
  'لكن',
  'ثم',
  'حين',
  'عندما',
  'بينما',
  'لأن',
  'لان',
  'حتى',
  'كي',
  'أو',
  'او',
  'أم',
  'ام',
]);

function normalizeArabicToken(word: string): string {
  return word
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(/[.،؛؟!…—\-:«»"()[\]']/g, '')
    .trim();
}

export function isDanglingCaptionEndWord(word: string): boolean {
  if (CLAUSE_END_PUNCT_RE.test(word.trim())) return false;
  const bare = normalizeArabicToken(word);
  return DANGLING_END_WORDS.has(bare);
}

/**
 * Computes deterministic word-by-word timing windows across the scene narration duration.
 * Automatically strips accidental {{ or }} template brackets and deduplicates consecutive words.
 */
export function computeKineticWordTimings(narrationText: string): KineticWordTiming[] {
  const cleaned = deduplicateConsecutiveWords(
    narrationText
      .replace(/\{\{|\}\}/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
  if (!cleaned) return [];

  const rawWords = cleaned.split(' ').filter((w) => w.length > 0);
  if (rawWords.length === 0) return [];

  // Weight each word by character length + punctuation pause bonus
  const weights = rawWords.map((w) => {
    const base = Math.max(2, w.length);
    const hasPause = /[.،؟!…—-]/.test(w) ? 2.5 : 0;
    return base + hasPause;
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let cursor = 0;
  return rawWords.map((word, index) => {
    const span = weights[index]! / Math.max(1, totalWeight);
    const startRatio = cursor;
    const endRatio = Math.min(1, cursor + span);
    cursor = endRatio;

    const bare = word.replace(/[.،؟!…—\-«»"']/g, '');
    const isEmphasis = EMPHASIS_KEYWORDS.has(bare) || /\d/.test(bare);
    return {
      word,
      index,
      startRatio,
      endRatio,
      isEmphasis,
    };
  });
}

/**
 * Splits a single punctuation-bounded clause into complete, grammatically natural chunks
 * without ever ending on a dangling Arabic connector/preposition (like "بسبب") or leaving 1-word orphans.
 */
function splitClauseIntoNaturalChunks(
  clause: KineticWordTiming[],
  maxWords: number
): KineticWordTiming[][] {
  if (clause.length === 0) return [];
  if (clause.length <= maxWords) return [clause];

  const out: KineticWordTiming[][] = [];
  let start = 0;

  while (start < clause.length) {
    const remaining = clause.length - start;
    if (remaining <= maxWords) {
      out.push(clause.slice(start));
      break;
    }

    const chunksNeeded = Math.ceil(remaining / maxWords);
    const idealLen = Math.round(remaining / chunksNeeded);
    const minLen = Math.max(2, Math.min(3, idealLen));
    // Never leave a 1-word orphan in the remainder
    const maxLen = Math.min(maxWords, remaining - 2);

    let bestLen = Math.max(minLen, Math.min(maxLen, idealLen));
    let bestScore = -Infinity;

    for (let len = minLen; len <= maxLen; len++) {
      const lastWord = clause[start + len - 1]!.word;
      const nextWord = clause[start + len]?.word ?? '';
      let score = -Math.abs(len - idealLen) * 2;
      if (isDanglingCaptionEndWord(lastWord)) {
        score -= 50;
      }
      if (nextWord && PREFERRED_BREAK_BEFORE_WORDS.has(normalizeArabicToken(nextWord))) {
        score += 12;
      }
      if (CLAUSE_END_PUNCT_RE.test(lastWord)) {
        score += 25;
      }
      if (score > bestScore) {
        bestScore = score;
        bestLen = len;
      }
    }

    out.push(clause.slice(start, start + bestLen));
    start += bestLen;
  }

  return out;
}

/**
 * Groups timed words into complete, natural Arabic phrase chunks for 9:16 mobile viewing.
 * Respects sentence/clause punctuation boundaries and avoids breaking mid-phrase on prepositions.
 */
export function groupWordsIntoKineticChunks(
  timings: KineticWordTiming[],
  wordsPerChunk = 7
): KineticChunk[] {
  if (timings.length === 0) return [];
  const maxWords = Math.max(2, Math.min(9, wordsPerChunk));

  // 1. Split into punctuation-bounded clauses first
  const clauses: KineticWordTiming[][] = [];
  let current: KineticWordTiming[] = [];
  for (const t of timings) {
    current.push(t);
    if (CLAUSE_END_PUNCT_RE.test(t.word)) {
      clauses.push(current);
      current = [];
    }
  }
  if (current.length > 0) {
    clauses.push(current);
  }

  // Merge tiny 1-word trailing/standalone clauses into an adjacent clause when it still fits
  const mergedClauses: KineticWordTiming[][] = [];
  for (const cl of clauses) {
    const prev = mergedClauses[mergedClauses.length - 1];
    if (cl.length === 1 && prev && prev.length + cl.length <= maxWords + 1) {
      prev.push(...cl);
    } else {
      mergedClauses.push([...cl]);
    }
  }

  // 2. Convert each clause into natural complete chunks (allowing +1 word tolerance for a complete punctuated clause)
  const chunks: KineticChunk[] = [];
  for (const cl of mergedClauses) {
    const endsWithSentencePunct =
      cl.length > 0 && /[.؟!…]$/.test(cl[cl.length - 1]!.word);
    const clauseCap = endsWithSentencePunct && maxWords >= 6 ? maxWords + 1 : maxWords;
    const pieces = splitClauseIntoNaturalChunks(cl, clauseCap);
    for (const slice of pieces) {
      if (slice.length === 0) continue;
      chunks.push({
        words: slice,
        startRatio: slice[0]!.startRatio,
        endRatio: slice[slice.length - 1]!.endRatio,
      });
    }
  }
  return chunks;
}

/**
 * Arranges a chunk's measured word widths into 1 single centered line or 2 visually balanced
 * centered lines (never clipping horizontally inside the bottom caption pill).
 */
export function layoutKineticChunkLines(
  widths: number[],
  maxLineWidth: number,
  wordGap: number
): number[][] {
  const n = widths.length;
  if (n === 0) return [];

  const measureSpan = (from: number, to: number): number => {
    let w = 0;
    for (let i = from; i < to; i++) {
      w += widths[i] ?? 0;
    }
    return w + Math.max(0, to - from - 1) * wordGap;
  };

  if (n === 1 || measureSpan(0, n) <= maxLineWidth) {
    return [Array.from({ length: n }, (_, i) => i)];
  }

  // Find the most balanced 2-line split where both lines fit inside maxLineWidth
  let bestSplit = Math.ceil(n / 2);
  let bestCost = Infinity;
  for (let split = 1; split < n; split++) {
    const w1 = measureSpan(0, split);
    const w2 = measureSpan(split, n);
    const overflow = Math.max(0, w1 - maxLineWidth) + Math.max(0, w2 - maxLineWidth);
    const imbalance = Math.abs(w1 - w2);
    const orphanPenalty = split === 1 || n - split === 1 ? 160 : 0;
    const cost = overflow * 20 + imbalance + orphanPenalty;
    if (cost < bestCost) {
      bestCost = cost;
      bestSplit = split;
    }
  }

  return [
    Array.from({ length: bestSplit }, (_, i) => i),
    Array.from({ length: n - bestSplit }, (_, i) => bestSplit + i),
  ];
}

export interface CaptionSyncContext {
  /** Scene local elapsed time from timeline/export clock in ms. */
  localTimeMs: number;
  /** Total scene duration in ms (including any trailing paddingMs). */
  sceneDurationMs: number;
  /** Actual generated/trimmed audio duration in ms (undefined or <=0 if scene has no audio). */
  audioDurationMs?: number | null;
  /** True while preview playback or export is actively running. */
  isPlaying?: boolean;
  /** True during deterministic offline MP4 / MediaRecorder export. */
  isExporting?: boolean;
  /**
   * Real-time elapsed audio playback position (ms) from AudioContext.currentTime.
   * `null` means voiceover is paused, finished/silent, stopped, or unavailable.
   */
  liveAudioElapsedMs?: number | null;
  /** True while live audio is decoding/buffering prior to starting playback. */
  isAudioBuffering?: boolean;
}

export type CaptionSyncMode = 'speaking' | 'paused' | 'silent_tail' | 'no_audio' | 'buffering';

export interface CaptionPlaybackResolution {
  progress: number;
  isSpeaking: boolean;
  isFrozen: boolean;
  mode: CaptionSyncMode;
}

/**
 * Pure deterministic kinetic-caption synchronizer:
 * 1. Maps word-by-word progress strictly across the actual generated audio duration (`audioDurationMs`),
 *    NOT across the padded `sceneDurationMs`.
 * 2. Freezes captions immediately when playback is paused, when the playhead enters the silent tail
 *    after `audioDurationMs`, when audio is buffering/stopped, or when the scene has no audio.
 * 3. In live preview, locks caption progress directly to the real Web Audio playback clock (`liveAudioElapsedMs`).
 */
export function resolveCaptionSyncState(ctx: CaptionSyncContext): CaptionPlaybackResolution {
  const audioDur =
    typeof ctx.audioDurationMs === 'number' && Number.isFinite(ctx.audioDurationMs) && ctx.audioDurationMs > 0
      ? ctx.audioDurationMs
      : 0;
  const localMs = Math.max(0, Number.isFinite(ctx.localTimeMs) ? ctx.localTimeMs : 0);

  // No generated/attached audio -> never animate words forward across silence
  if (audioDur <= 0) {
    return {
      progress: 0,
      isSpeaking: false,
      isFrozen: true,
      mode: 'no_audio',
    };
  }

  // Deterministic offline export (WebCodecs MP4 or MediaRecorder)
  if (ctx.isExporting) {
    if (localMs > audioDur) {
      return {
        progress: 1,
        isSpeaking: false,
        isFrozen: true,
        mode: 'silent_tail',
      };
    }
    return {
      progress: clamp01(localMs / audioDur),
      isSpeaking: true,
      isFrozen: false,
      mode: 'speaking',
    };
  }

  // Live preview: actively playing
  if (ctx.isPlaying) {
    if (ctx.isAudioBuffering) {
      return {
        progress: clamp01(localMs / audioDur),
        isSpeaking: false,
        isFrozen: true,
        mode: 'buffering',
      };
    }

    if (typeof ctx.liveAudioElapsedMs === 'number' && Number.isFinite(ctx.liveAudioElapsedMs)) {
      const liveMs = Math.max(0, ctx.liveAudioElapsedMs);
      if (liveMs >= audioDur) {
        return {
          progress: 1,
          isSpeaking: false,
          isFrozen: true,
          mode: 'silent_tail',
        };
      }
      return {
        progress: clamp01(liveMs / audioDur),
        isSpeaking: true,
        isFrozen: false,
        mode: 'speaking',
      };
    }

    // Playing timeline but audio has finished or is silent/stopped -> freeze captions immediately
    if (localMs >= audioDur) {
      return {
        progress: 1,
        isSpeaking: false,
        isFrozen: true,
        mode: 'silent_tail',
      };
    }
    return {
      progress: clamp01(localMs / audioDur),
      isSpeaking: false,
      isFrozen: true,
      mode: 'paused',
    };
  }

  // Live preview: paused / scrubbing
  if (localMs >= audioDur) {
    return {
      progress: 1,
      isSpeaking: false,
      isFrozen: true,
      mode: 'silent_tail',
    };
  }
  return {
    progress: clamp01(localMs / audioDur),
    isSpeaking: false,
    isFrozen: true,
    mode: 'paused',
  };
}

export interface DrawKineticCaptionsOptions {
  isSpeaking?: boolean;
  isFrozen?: boolean;
  mode?: CaptionSyncMode;
}

/**
 * 2.2 Built-In Auto Kinetic Arabic Captions:
 * Renders word-by-word synchronized Arabic subtitles centered at y ≈ 72% (1382px)
 * inside the safe zone (clear of the right icon rail and bottom caption mask)
 * with smoked glass pill backing and active word highlighted in accent + 1.12x spring pop
 * ONLY while speech is actively playing.
 */
export function drawKineticCaptions(
  ctx: AnyCtx,
  narrationText: string,
  sceneProgress: number,
  theme: BrandTheme,
  yRatio = 0.72,
  options?: DrawKineticCaptionsOptions
): void {
  const timings = computeKineticWordTimings(narrationText);
  if (timings.length === 0) return;

  const isMaydan = isMaydanGoldTheme(theme.id);
  const chunks = groupWordsIntoKineticChunks(timings, 7);
  const clampedP = clamp01(sceneProgress);
  const mode: CaptionSyncMode = options?.mode ?? 'speaking';
  const isSpeaking = options?.isSpeaking ?? mode === 'speaking';

  const activeChunk =
    mode === 'no_audio'
      ? chunks[0]
      : chunks.find((c) => clampedP >= c.startRatio && clampedP <= c.endRatio) ??
        chunks[chunks.length - 1];
  if (!activeChunk) return;

  const activeWord =
    activeChunk.words.find((w) => clampedP >= w.startRatio && clampedP <= w.endRatio) ??
    activeChunk.words[activeChunk.words.length - 1]!;

  const wordSpan = Math.max(0.01, activeWord.endRatio - activeWord.startRatio);
  const wordLocalP = clamp01((clampedP - activeWord.startRatio) / wordSpan);
  // Zero spring bounce/movement when paused, silent tail, buffering, or lacking audio
  const popScale = isSpeaking
    ? 1 + 0.1 * Math.sin(clamp01(easeSpringCallout(Math.min(1, wordLocalP * 2.4))) * Math.PI * 0.5)
    : 1;

  // Center X shifted slightly left to stay 100% clear of the Instagram right action rail
  const safeLeft = 56;
  const safeRight = CANVAS_WIDTH - SAFE_ZONES.rightRailWidth + 24;
  const centerX = (safeLeft + safeRight) * 0.5;
  const maxBoxWidth = safeRight - safeLeft;
  const pillPadX = 34;
  const maxLineWidth = maxBoxWidth - pillPadX * 2;

  ctx.save();
  ctx.textBaseline = 'middle';

  const formattedWords = activeChunk.words.map((w) => formatRtlCanvasText(w.word));

  // Choose the largest crisp font size (38 -> 34 -> 30) that fits comfortably in <= 2 balanced lines
  let fontSize = 38;
  let wordGap = 15;
  let widths: number[] = [];
  let lineIndices: number[][] = [];
  let lineWidths: number[] = [];

  for (const candidateSize of [38, 34, 30]) {
    fontSize = candidateSize;
    wordGap = candidateSize >= 36 ? 15 : 12;
    ctx.font = makeFont(900, fontSize);
    widths = formattedWords.map((fw) => {
      applyCanvasTextDirection(ctx, fw);
      return ctx.measureText(fw).width;
    });
    lineIndices = layoutKineticChunkLines(widths, maxLineWidth, wordGap);
    lineWidths = lineIndices.map(
      (idxs) =>
        idxs.reduce((sum, idx) => sum + (widths[idx] ?? 0), 0) +
        Math.max(0, idxs.length - 1) * wordGap
    );
    const widest = Math.max(0, ...lineWidths);
    if (widest <= maxLineWidth) break;
  }

  const baseFont = makeFont(900, fontSize);
  const widestLine = Math.max(0, ...lineWidths);
  const lineCount = lineIndices.length;
  const lineStepY = Math.round(fontSize * 1.42);
  const pillPadY = lineCount === 1 ? 20 : 18;
  const pillW = Math.min(maxBoxWidth, Math.max(220, widestLine + pillPadX * 2));
  const pillH = lineCount === 1 ? 78 : lineCount * lineStepY + pillPadY * 2 - 8;

  const preferredY = Math.max(1180, CANVAS_HEIGHT * yRatio);
  const targetY = Math.min(SAFE_ZONES.bottomCaptionTop - pillH * 0.5 - 24, preferredY);

  // Smoked glass rgba(11, 14, 20, 0.88) with 1px metallic gold border rgba(234, 179, 8, 0.4) for Maydan Gold
  ctx.fillStyle = isMaydan ? 'rgba(11, 14, 20, 0.88)' : 'rgba(8, 11, 10, 0.86)';
  ctx.strokeStyle = isMaydan ? 'rgba(234, 179, 8, 0.4)' : 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = isMaydan ? 1 : 2;
  ctx.beginPath();
  ctx.roundRect(centerX - pillW * 0.5, targetY - pillH * 0.5, pillW, pillH, 24);
  ctx.fill();
  ctx.stroke();

  const showActiveHighlight = mode === 'speaking' || mode === 'paused' || mode === 'buffering';
  const firstLineY = targetY - ((lineCount - 1) * lineStepY) * 0.5;
  const highlightH = Math.round(fontSize * 1.18);

  for (let lineIdx = 0; lineIdx < lineCount; lineIdx++) {
    const idxs = lineIndices[lineIdx]!;
    const thisLineW = lineWidths[lineIdx]!;
    const lineY = firstLineY + lineIdx * lineStepY;
    // Render words RTL (right-to-left) centered on this line
    let cursorRight = centerX + thisLineW * 0.5;

    for (const i of idxs) {
      const wObj = activeChunk.words[i]!;
      const drawWord = formattedWords[i]!;
      const wWidth = widths[i]!;
      const wordCenterX = cursorRight - wWidth * 0.5;
      const isCurrent = showActiveHighlight && wObj.index === activeWord.index;
      const isPast =
        mode === 'silent_tail' ? true : mode === 'no_audio' ? false : wObj.index < activeWord.index;

      ctx.save();
      ctx.translate(wordCenterX, lineY);
      if (isCurrent) {
        ctx.scale(popScale, popScale);
        // Active word highlight pill
        const [r, g, b] = isMaydan ? [250, 204, 21] : theme.accentRgb;
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${isSpeaking ? '0.22' : '0.14'})`;
        ctx.beginPath();
        ctx.roundRect(-wWidth * 0.5 - 9, -highlightH * 0.5, wWidth + 18, highlightH, 12);
        ctx.fill();
      }

      applyCanvasTextDirection(ctx, drawWord);
      ctx.font = baseFont;
      ctx.fillStyle = isCurrent
        ? isMaydan
          ? '#FACC15'
          : theme.accent
        : mode === 'no_audio'
        ? isMaydan
          ? 'rgba(248, 250, 252, 0.88)'
          : 'rgba(244, 247, 245, 0.82)'
        : isMaydan
        ? isPast
          ? '#F8FAFC'
          : 'rgba(248, 250, 252, 0.72)'
        : wObj.isEmphasis && isPast
        ? theme.accentSecondary
        : isPast
        ? theme.textPrimary
        : 'rgba(244, 247, 245, 0.62)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(drawWord, 0, 2);
      ctx.restore();

      cursorRight -= wWidth + wordGap;
    }
  }

  ctx.restore();
}
