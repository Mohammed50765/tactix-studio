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

/**
 * Strips any accidental template syntax artifacts like {{ or }} from titles, subtitles, and narration text.
 */
export function stripTemplateBrackets(text: string): string {
  return text.replace(/\{\{|\}\}/g, '');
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

  const paragraphs = trimmed.split(/\r?\n/);
  const lines: WrappedLine[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    let currentLine = words[0] ?? '';
    for (let i = 1; i < words.length; i++) {
      const word = words[i] ?? '';
      const candidate = `${currentLine} ${word}`;
      const width = ctx.measureText(candidate).width;
      if (width <= maxWidth) {
        currentLine = candidate;
      } else {
        lines.push({
          plainText: currentLine,
          spans: splitAccentSpans(currentLine, effectiveAccent),
        });
        currentLine = word;
      }
    }
    if (currentLine) {
      lines.push({
        plainText: currentLine,
        spans: splitAccentSpans(currentLine, effectiveAccent),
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
  if (line.spans.length === 1 && !line.spans[0]?.accent) {
    ctx.fillStyle = baseColor;
    ctx.textAlign = align;
    ctx.fillText(line.plainText, anchorX, y);
    return;
  }

  const totalWidth = ctx.measureText(line.plainText).width;
  // In RTL reading order, the first span starts on the RIGHT edge and flows leftward.
  let cursorRight = align === 'center' ? anchorX + totalWidth * 0.5 : anchorX;

  ctx.textAlign = 'right';
  for (const span of line.spans) {
    ctx.fillStyle = span.accent ? accentColor : baseColor;
    ctx.fillText(span.text, cursorRight, y);
    cursorRight -= ctx.measureText(span.text).width;
  }
}

export function makeFont(weight: 400 | 500 | 700 | 900, sizePx: number): string {
  return `${weight} ${sizePx}px ${TYPOGRAPHY.fontFamily}`;
}

export function clearTextLayoutCache(): void {
  layoutCache.clear();
}
