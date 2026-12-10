import { TYPOGRAPHY } from '../schema/defaults';

export interface TextSpan {
  text: string;
  accent: boolean;
}

export interface WrappedLine {
  spans: TextSpan[];
  plainText: string;
}

const layoutCache = new Map<string, WrappedLine[]>();
const MAX_CACHE_ENTRIES = 250;

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const EMOJI_SEQ_RE = /(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)/gu;
const RLM = '\u200F';
const FSI = '\u2068';
const PDI = '\u2069';

/**
 * Returns true if the given string contains Arabic script characters.
 */
export function hasArabicChars(text: string): boolean {
  return ARABIC_CHAR_RE.test(text);
}

/**
 * Strips any accidental template syntax artifacts like {{ or }} from titles, subtitles, and narration text.
 */
export function stripTemplateBrackets(text: string): string {
  return text.replace(/\{\{|\}\}/g, '');
}

export const INTERNAL_ALGORITHMIC_ROLE_LABELS: readonly string[] = [
  'حل أزمة + تحويل',
  'حل أزمة',
  'تعليقات وجدل',
  'هيبة واحتفاظ',
  'ختام الموسوعة',
  'مشاركات',
  'حفظ',
  'التأسيس',
];

const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u0640]/g;
const WORD_EDGE_PUNCT_RE = /^[.,،؛:!?؟…—\-()[\]«»"']+|[.,،؛:!?؟…—\-()[\]«»"']+$/g;

function normalizeWordForDedup(word: string): string {
  return word
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(WORD_EDGE_PUNCT_RE, '')
    .toLowerCase();
}

/**
 * Collapses consecutive repeated words (e.g. "فخ فخ الضغط المزدوج" -> "فخ الضغط المزدوج")
 * while preserving line breaks and trailing punctuation.
 */
export function deduplicateConsecutiveWords(raw: string): string {
  if (!raw) return '';
  return raw
    .split(/\r?\n/)
    .map((line) => {
      const tokens = line.trim().split(/\s+/).filter(Boolean);
      if (tokens.length <= 1) return tokens.join(' ');
      const deduped: string[] = [];
      let prevKey = '';
      for (const token of tokens) {
        const key = normalizeWordForDedup(token);
        if (key && key === prevKey) {
          // Preserve trailing punctuation from the dropped duplicate if the kept token lacked it
          const trailingPunct = /[.,،؛:!?؟…]+$/.exec(token)?.[0];
          const lastIdx = deduped.length - 1;
          if (trailingPunct && lastIdx >= 0 && !/[.,،؛:!?؟…]+$/.test(deduped[lastIdx]!)) {
            deduped[lastIdx] = `${deduped[lastIdx]}${trailingPunct}`;
          }
          continue;
        }
        deduped.push(token);
        prevKey = key;
      }
      return deduped.join(' ');
    })
    .join('\n');
}

const ROLE_TAGS_ALT = INTERNAL_ALGORITHMIC_ROLE_LABELS.map((label) =>
  label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')
).join('|');

const TRAILING_ROLE_TAG_RE = new RegExp(
  `(?:^|[•|—\\-/])\\s*(?:${ROLE_TAGS_ALT})\\s*(?=$|[•|—\\-/])`,
  'g'
);
const EXACT_SERIES_EPISODE_RE = /الحلقة\s+\d{1,3}\s*\/\s*100/;

/**
 * Strips internal 100-day organizer algorithmic role tags (مشاركات, حفظ, تعليقات وجدل,
 * هيبة واحتفاظ, حل أزمة, التأسيس, ختام الموسوعة) so they NEVER render on video Canvas overlays.
 */
export function stripInternalAlgorithmicRoleTags(raw: string): string {
  let clean = stripTemplateBrackets(raw).replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  // Remove any exact role tags appearing standalone or delimited by • | - — /
  let prev = '';
  while (prev !== clean) {
    prev = clean;
    clean = clean
      .replace(TRAILING_ROLE_TAG_RE, '')
      .replace(/^[\s•|—\-/]+|[\s•|—\-/]+$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  return clean;
}

/**
 * Sanitizes a scene subtitle for Canvas rendering:
 * - Removes any internal organizer algorithmic role tags.
 * - Drops redundant episode badge text ("الحلقة XX / 100") if it was the only remaining content.
 * - Deduplicates consecutive repeated words.
 */
export function sanitizeCanvasSubtitle(raw: string): string {
  const withoutRoles = stripInternalAlgorithmicRoleTags(raw);
  if (!withoutRoles) return '';
  // If subtitle was just "الحلقة XX / 100 • <role>" and only the badge remains, don't repeat the corner badge
  const withoutBadge = withoutRoles
    .replace(EXACT_SERIES_EPISODE_RE, '')
    .replace(/^[\s•|—\-/:]+|[\s•|—\-/:]+$/g, '')
    .trim();
  if (!withoutBadge) return '';
  return deduplicateConsecutiveWords(withoutRoles);
}

/**
 * Sanitizes the top-corner series badge so Master Series episodes render ONLY "الحلقة XX / 100"
 * and never leak internal algorithmic role labels.
 */
export function sanitizeSeriesBadgeForCanvas(raw: string): string {
  const withoutRoles = stripInternalAlgorithmicRoleTags(raw);
  if (!withoutRoles) return '';
  const epMatch = EXACT_SERIES_EPISODE_RE.exec(withoutRoles);
  if (epMatch) {
    return epMatch[0].replace(/\s*\/\s*/, ' / ').replace(/\s+/g, ' ').trim();
  }
  return deduplicateConsecutiveWords(withoutRoles);
}

/**
 * Sanitizes and formats Arabic text for HTML5 Canvas RTL rendering:
 * 1. Strips {{ and }} template artifacts, deduplicates consecutive repeated words, and collapses redundant spaces.
 * 2. Fixes inverted leading punctuation before Arabic lines (e.g., "!خطأ يدمر السداسي" -> "خطأ يدمر السداسي!").
 * 3. Isolates emojis cleanly using Unicode First-Strong Isolate (U+2068..U+2069) so emojis never invert punctuation.
 * 4. Anchors trailing punctuation (!, ؟, ?, ., …) with Right-to-Left Mark (U+200F) so punctuation always
 *    renders on the true visual LEFT end of Arabic sentences under `ctx.direction = 'rtl'`.
 */
export function formatRtlCanvasText(raw: string): string {
  let clean = deduplicateConsecutiveWords(
    stripTemplateBrackets(raw)
      .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  );

  if (!clean) return '';
  if (!hasArabicChars(clean)) {
    return clean;
  }

  // Convert ASCII question mark inside Arabic text to Arabic question mark for typographic consistency
  clean = clean.replace(/\?/g, '؟');

  // Fix accidentally flipped leading exclamation/question punctuation before Arabic text
  const leadingPunct = /^([!؟.…]+)\s*(?=[\u0600-\u06FF])/.exec(clean);
  if (leadingPunct) {
    const punct = leadingPunct[1]!;
    clean = clean.slice(leadingPunct[0].length).trim();
    if (!/[!؟.…]$/.test(clean)) {
      clean = `${clean}${punct}`;
    }
  }

  // Isolate emoji sequences so they don't disrupt Arabic bidi runs or drag punctuation
  clean = clean.replace(EMOJI_SEQ_RE, `${FSI}$1${PDI}`);

  // Anchor trailing punctuation or trailing isolated emoji with RLM so it stays on the visual left
  if (/[!؟.…:»)\]]$/.test(clean) || clean.endsWith(PDI)) {
    clean = `${clean}${RLM}`;
  }

  return clean;
}

/**
 * Explicitly applies `ctx.direction = 'rtl'` for Arabic text (or `'ltr'` for pure Latin/numeric tokens)
 * so offscreen canvases and exports never fall back to LTR punctuation inversion.
 */
export function applyCanvasTextDirection(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  text: string
): void {
  try {
    ctx.direction = hasArabicChars(text) ? 'rtl' : 'ltr';
  } catch {
    // Some headless canvas mocks may not implement ctx.direction
  }
}

/**
 * Splits a single line into normal vs accent keyword spans safely (no regex injection).
 */
export function splitAccentSpans(line: string, accentWord?: string): TextSpan[] {
  const cleanLine = stripTemplateBrackets(line);
  const cleanAccent = stripTemplateBrackets(accentWord?.trim() ?? '');
  if (!cleanAccent) {
    return [{ text: cleanLine, accent: false }];
  }
  const idx = cleanLine.indexOf(cleanAccent);
  if (idx === -1) {
    return [{ text: cleanLine, accent: false }];
  }
  const spans: TextSpan[] = [];
  if (idx > 0) {
    spans.push({ text: cleanLine.slice(0, idx), accent: false });
  }
  spans.push({ text: cleanAccent, accent: true });
  const after = idx + cleanAccent.length;
  if (after < cleanLine.length) {
    spans.push({ text: cleanLine.slice(after), accent: false });
  }
  return spans;
}

/**
 * Pre-computes RTL Arabic word wrapping & accent spans. Cached by (text|font|maxWidth|accentWord)
 * so per-frame 60fps rendering never re-measures text. Never leaves {{ or }} in plainText or spans.
 */
export function computeWrappedLines(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  text: string,
  font: string,
  maxWidth: number,
  accentWord?: string
): WrappedLine[] {
  // Extract optional inline {{accent}} if accentWord wasn't explicitly passed, then strip {{ and }}
  const inlineMatch = !accentWord ? /\{\{([^}]+)\}\}/.exec(text) : null;
  const effectiveAccent = accentWord ?? inlineMatch?.[1]?.trim();
  const sanitizedText = deduplicateConsecutiveWords(stripTemplateBrackets(text));

  const key = `${sanitizedText}|${font}|${Math.round(maxWidth)}|${effectiveAccent ?? ''}`;
  const cached = layoutCache.get(key);
  if (cached) return cached;

  const trimmed = sanitizedText.trim();
  if (!trimmed) return [];

  ctx.save();
  ctx.font = font;
  applyCanvasTextDirection(ctx, trimmed);

  const paragraphs = trimmed.split(/\r?\n/);
  const lines: WrappedLine[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    let currentLine = words[0] ?? '';
    for (let i = 1; i < words.length; i++) {
      const word = words[i] ?? '';
      const candidate = `${currentLine} ${word}`;
      const width = ctx.measureText(formatRtlCanvasText(candidate)).width;
      if (width <= maxWidth) {
        currentLine = candidate;
      } else {
        const formatted = formatRtlCanvasText(currentLine);
        lines.push({
          plainText: formatted,
          spans: splitAccentSpans(formatted, effectiveAccent),
        });
        currentLine = word;
      }
    }
    if (currentLine) {
      const formatted = formatRtlCanvasText(currentLine);
      lines.push({
        plainText: formatted,
        spans: splitAccentSpans(formatted, effectiveAccent),
      });
    }
  }

  ctx.restore();

  if (layoutCache.size > MAX_CACHE_ENTRIES) {
    layoutCache.clear();
  }
  layoutCache.set(key, lines);
  return lines;
}

export function drawRtlSpannedLine(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  line: WrappedLine,
  anchorX: number,
  y: number,
  align: 'right' | 'center',
  baseColor: string,
  accentColor: string
): void {
  const formattedPlain = formatRtlCanvasText(line.plainText);
  applyCanvasTextDirection(ctx, formattedPlain);

  if (line.spans.length === 1 && !line.spans[0]?.accent) {
    ctx.fillStyle = baseColor;
    ctx.textAlign = align;
    ctx.fillText(formattedPlain, anchorX, y);
    return;
  }

  const totalWidth = ctx.measureText(formattedPlain).width;
  // In RTL reading order, the first span starts on the RIGHT edge and flows leftward.
  let cursorRight = align === 'center' ? anchorX + totalWidth * 0.5 : anchorX;

  ctx.textAlign = 'right';
  for (const span of line.spans) {
    const spanText = formatRtlCanvasText(span.text);
    ctx.fillStyle = span.accent ? accentColor : baseColor;
    ctx.fillText(spanText, cursorRight, y);
    cursorRight -= ctx.measureText(spanText).width;
  }
}

export function makeFont(weight: 400 | 500 | 700 | 900, sizePx: number): string {
  return `${weight} ${sizePx}px ${TYPOGRAPHY.fontFamily}`;
}

export function clearTextLayoutCache(): void {
  layoutCache.clear();
}
