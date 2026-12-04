import { CANVAS_HEIGHT, CANVAS_WIDTH, SAFE_ZONES } from '../../schema/defaults';
import { clamp01, easeSpringCallout } from '../easing';
import { applyCanvasTextDirection, formatRtlCanvasText, makeFont } from '../textLayout';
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

/**
 * Computes deterministic word-by-word timing windows across the scene narration duration.
 * Automatically strips accidental {{ or }} template brackets.
 */
export function computeKineticWordTimings(narrationText: string): KineticWordTiming[] {
  const cleaned = narrationText
    .replace(/\{\{|\}\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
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
 * Groups timed words into short readable 3-4 word phrase chunks for 9:16 mobile viewing.
 */
export function groupWordsIntoKineticChunks(
  timings: KineticWordTiming[],
  wordsPerChunk = 4
): KineticChunk[] {
  if (timings.length === 0) return [];
  const chunks: KineticChunk[] = [];
  const size = Math.max(2, Math.min(6, wordsPerChunk));

  for (let i = 0; i < timings.length; i += size) {
    const slice = timings.slice(i, i + size);
    if (slice.length === 0) continue;
    chunks.push({
      words: slice,
      startRatio: slice[0]!.startRatio,
      endRatio: slice[slice.length - 1]!.endRatio,
    });
  }
  return chunks;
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
  const chunks = groupWordsIntoKineticChunks(timings, 4);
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
    ? 1 + 0.12 * Math.sin(clamp01(easeSpringCallout(Math.min(1, wordLocalP * 2.4))) * Math.PI * 0.5)
    : 1;

  // Center X shifted slightly left to stay 100% clear of the Instagram right action rail
  const safeLeft = 64;
  const safeRight = CANVAS_WIDTH - SAFE_ZONES.rightRailWidth + 16;
  const centerX = (safeLeft + safeRight) * 0.5;
  const targetY = Math.min(SAFE_ZONES.bottomCaptionTop - 68, Math.max(1180, CANVAS_HEIGHT * yRatio));

  ctx.save();
  const baseFont = makeFont(900, 40);
  ctx.font = baseFont;
  ctx.textBaseline = 'middle';

  const formattedWords = activeChunk.words.map((w) => formatRtlCanvasText(w.word));
  const wordGap = 16;
  const widths = formattedWords.map((fw) => {
    applyCanvasTextDirection(ctx, fw);
    return ctx.measureText(fw).width;
  });
  const totalTextWidth =
    widths.reduce((a, b) => a + b, 0) + Math.max(0, activeChunk.words.length - 1) * wordGap;

  const pillPadX = 34;
  const pillW = Math.min(safeRight - safeLeft, totalTextWidth + pillPadX * 2);
  const pillH = 78;

  // Smoked glass rgba(11, 14, 20, 0.88) with 1px metallic gold border rgba(234, 179, 8, 0.4) for Maydan Gold
  ctx.fillStyle = isMaydan ? 'rgba(11, 14, 20, 0.88)' : 'rgba(8, 11, 10, 0.86)';
  ctx.strokeStyle = isMaydan ? 'rgba(234, 179, 8, 0.4)' : 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = isMaydan ? 1 : 2;
  ctx.beginPath();
  ctx.roundRect(centerX - pillW * 0.5, targetY - pillH * 0.5, pillW, pillH, 24);
  ctx.fill();
  ctx.stroke();

  // Render words RTL (right-to-left)
  let cursorRight = centerX + totalTextWidth * 0.5;
  const showActiveHighlight = mode === 'speaking' || mode === 'paused' || mode === 'buffering';

  for (let i = 0; i < activeChunk.words.length; i++) {
    const wObj = activeChunk.words[i]!;
    const drawWord = formattedWords[i]!;
    const wWidth = widths[i]!;
    const wordCenterX = cursorRight - wWidth * 0.5;
    const isCurrent = showActiveHighlight && wObj.index === activeWord.index;
    const isPast = mode === 'silent_tail' ? true : mode === 'no_audio' ? false : wObj.index < activeWord.index;

    ctx.save();
    ctx.translate(wordCenterX, targetY);
    if (isCurrent) {
      ctx.scale(popScale, popScale);
      // Active word highlight pill
      const [r, g, b] = isMaydan ? [250, 204, 21] : theme.accentRgb;
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${isSpeaking ? '0.22' : '0.14'})`;
      ctx.beginPath();
      ctx.roundRect(-wWidth * 0.5 - 10, -24, wWidth + 20, 48, 12);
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
        ? 'rgba(248, 250, 252, 0.82)'
        : 'rgba(244, 247, 245, 0.78)'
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

  ctx.restore();
}
