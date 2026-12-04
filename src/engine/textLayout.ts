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

/**
 * Sanitizes and formats Arabic text for HTML5 Canvas RTL rendering:
 * 1. Strips {{ and }} template artifacts and collapses redundant spaces.
 * 2. Fixes inverted leading punctuation before Arabic lines (e.g., "!خطأ يدمر السداسي" -> "خطأ يدمر السداسي!").
 * 3. Isolates emojis cleanly using Unicode First-Strong Isolate (U+2068..U+2069) so emojis never invert punctuation.
 * 4. Anchors trailing punctuation (!, ؟, ?, ., …) with Right-to-Left Mark (U+200F) so punctuation always
 *    renders on the true visual LEFT end of Arabic sentences under `ctx.direction = 'rtl'`.
 */
export function formatRtlCanvasText(raw: string): string {
  let clean = stripTemplateBrackets(raw)
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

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
  const sanitizedText = stripTemplateBrackets(text);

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
