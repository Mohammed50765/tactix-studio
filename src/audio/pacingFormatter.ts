/**
 * Arabic Narration Sanitizer & Dramatic Pacing Formatter.
 * 1) Converts English tactical acronyms, symbols, and terms into pure Arabic phonetics
 *    and strips emojis & stray Latin letters so TTS engines never switch to English.
 * 2) Models close-mic documentary cadence with clean dramatic micro-pauses after tactical beats.
 */

const TACTICAL_BEAT_KEYWORDS = [
  'الرقم عشرة',
  'الرقم 10',
  'الدور الأول',
  'الدور الثاني',
  'الدور الثالث',
  'المشكلة',
  'المتوازنة',
  'الهجومية',
  'الضغط',
  'الدفاع',
  'الكرات الثابتة',
  'الحل',
  'طيب',
];

const ENGLISH_TACTICAL_REPLACEMENTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bhalf[\s-]?spaces?\b/gi, 'أنصاف المساحات'],
  [/\bcut[\s-]?backs?\b/gi, 'الكات باك'],
  [/\btactix\b/gi, 'تكتيكس'],
  [/\bkhutta\b/gi, 'خطة'],
  [/\b11\s*(?:v|vs\.?)\s*11\b/gi, 'إحدعش ضد إحدعش'],
  [/\b7\s*(?:v|vs\.?)\s*7\b/gi, 'سبعة ضد سبعة'],
  [/\b6\s*(?:v|vs\.?)\s*6\b/gi, 'ستة ضد ستة'],
  [/\b5\s*(?:v|vs\.?)\s*5\b/gi, 'خمسة ضد خمسة'],
  [/\b(?:CAM|AMF)\b/gi, 'صانع الألعاب'],
  [/\bCDM\b/gi, 'المحور الدفاعي'],
  [/\bST\b/gi, 'رأس الحربة'],
  [/\b(?:RW|LW)\b/gi, 'الجناح'],
  [/\bCB\b/gi, 'قلب الدفاع'],
  [/\bGK\b/gi, 'حارس المرمى'],
  [/\bR2\b/gi, 'آر تو'],
  [/\bvs\.?\b/gi, 'ضد'],
];

/**
 * Strict Pre-TTS Arabic Sanitizer.
 * Converts known English tactical acronyms/terms into pure Arabic phonetics,
 * strips emojis, and keeps all Arabic letters, punctuation (.,،؟!...!), and digits (0-9 / ٠-٩) intact.
 */
export function sanitizeArabicForTTS(rawText: string): string {
  let text = rawText;

  // 1. Replace known football tactical terms & acronyms before cleaning stray Latin tokens
  for (const [pattern, arabicReplacement] of ENGLISH_TACTICAL_REPLACEMENTS) {
    text = text.replace(pattern, ` ${arabicReplacement} `);
  }

  // 2. Strip emojis, pictographs, variation selectors, and ZWJ joiners
  text = text.replace(/[\p{Extended_Pictographic}\uFE0E\uFE0F\u200D]/gu, ' ');

  // 3. Remove any remaining stray Latin words so TTS never switches language
  //    (preserves Arabic letters, digits 0-9 / ٠-٩, and punctuation .,،؟!—:؛...)
  text = text.replace(/[A-Za-z]+/g, ' ');

  // 4. Clean up empty or redundant brackets/slashes left behind after removing Latin acronyms
  text = text.replace(/\(\s*[/،,.\-–—]*\s*\)/g, ' ');
  text = text.replace(/\[\s*[/،,.\-–—]*\s*\]/g, ' ');
  text = text.replace(/\s*\/\s*/g, ' ');

  // 5. Collapse whitespace cleanly without stripping meaningful punctuation or digits
  const collapsed = text.replace(/\s+/g, ' ').trim();
  // Ensure text contains at least one speakable Arabic letter or digit
  if (!/[\p{Script=Arabic}0-9٠-٩]/u.test(collapsed)) {
    return '';
  }
  return collapsed;
}

export function formatArabicNarrationPacing(rawText: string): string {
  let text = rawText.replace(/\s+/g, ' ').trim();
  if (!text) return '';

  // Normalize repeated dots to clean documentary ellipsis "..."
  text = text.replace(/\.{2,}/g, '...');

  // Normalize dashes to em-dash with breathing spaces
  text = text.replace(/\s*[-–—]{1,2}\s*/g, ' — ');

  // Normalize Arabic & Latin commas and question marks with clean spacing
  text = text.replace(/\s*،\s*/g, '، ');
  text = text.replace(/\s*؛\s*/g, '؛ ');
  text = text.replace(/\s*؟\s*/g, '؟ ');
  text = text.replace(/\s*:\s*/g, ': ');

  // Insert subtle documentary beat after key section openers if not already punctuated
  for (const kw of TACTICAL_BEAT_KEYWORDS) {
    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(^|[.؟!\\s])(${escaped})(?!\\s*([.:،؛؟—]|\\.\\.\\.))(?=\\s+\\S)`, 'g');
    text = text.replace(pattern, '$1$2...');
  }

  // Ensure ending punctuation so TTS closes intonation cleanly
  if (!/[.؟!…]$/.test(text)) {
    text = `${text}.`;
  }

  return text.replace(/\s{2,}/g, ' ').trim();
}

/**
 * Full pre-TTS preparation pipeline: strict Arabic sanitization + documentary pacing.
 * Falls back to `fallbackText` (e.g., scene title) if primary narration becomes empty after sanitization.
 */
export function prepareArabicForTTS(rawText: string, fallbackText = ''): string {
  const sanitizedPrimary = sanitizeArabicForTTS(rawText);
  const chosen = sanitizedPrimary || sanitizeArabicForTTS(fallbackText);
  if (!chosen) return '';
  return formatArabicNarrationPacing(chosen);
}

/**
 * Estimates natural Arabic Reels documentary spoken duration in milliseconds (~2.65 words/sec + pause beats).
 */
export function estimateNarrationDurationMs(text: string, paddingMs = 350): number {
  const formatted = formatArabicNarrationPacing(text);
  if (!formatted) return 2500;
  const words = formatted.split(/\s+/).filter(Boolean).length;
  const ellipsisCount = (formatted.match(/\.\.\./g) ?? []).length;
  const dashCount = (formatted.match(/—/g) ?? []).length;
  const spokenMs = (words / 2.65) * 1000 + ellipsisCount * 280 + dashCount * 220;
  return Math.max(2200, Math.round(spokenMs + paddingMs));
}
