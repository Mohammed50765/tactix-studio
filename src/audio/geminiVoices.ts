export type GeminiTtsVoiceId =
  | 'Orus'
  | 'Fenrir'
  | 'Puck'
  | 'Charon'
  | 'Zephyr'
  | 'Alnilam'
  | 'Enceladus'
  | 'Kore';

export interface GeminiVoiceOption {
  id: GeminiTtsVoiceId;
  label: string;
  enLabel: string;
}

export const GEMINI_TTS_VOICES: GeminiVoiceOption[] = [
  {
    id: 'Orus',
    label: 'Orus — واثق وحازم (صوت مدرب تكتيكي)',
    enLabel: 'Orus — Confident & Firm (Tactical Coach)',
  },
  {
    id: 'Fenrir',
    label: 'Fenrir — عميق وحماسي',
    enLabel: 'Fenrir — Deep & Energetic (Male)',
  },
  {
    id: 'Puck',
    label: 'Puck — شبابي حيوي ومضحك',
    enLabel: 'Puck — Lively, Youthful & Playful (Male)',
  },
  {
    id: 'Charon',
    label: 'Charon — إخباري درامي',
    enLabel: 'Charon — Dramatic Broadcast (Male)',
  },
  {
    id: 'Zephyr',
    label: 'Zephyr — سريع وعصري',
    enLabel: 'Zephyr — Fast & Modern',
  },
  {
    id: 'Alnilam',
    label: 'Alnilam — رياضي معلّق',
    enLabel: 'Alnilam — Sports Commentator (Male)',
  },
  {
    id: 'Enceladus',
    label: 'Enceladus — دافئ ومتّزن',
    enLabel: 'Enceladus — Warm & Resonant (Male)',
  },
  {
    id: 'Kore',
    label: 'Kore — واضح ومتوازن',
    enLabel: 'Kore — Crisp & Balanced',
  },
];

export const ALLOWED_GEMINI_TTS_VOICE_IDS = new Set<string>(
  GEMINI_TTS_VOICES.map((voice) => voice.id)
);

export function isGeminiTtsVoiceId(value: unknown): value is GeminiTtsVoiceId {
  return typeof value === 'string' && ALLOWED_GEMINI_TTS_VOICE_IDS.has(value.trim());
}

/**
 * Resolves a requested Gemini TTS voice ID verbatim without ever silently
 * substituting Orus with another voice.
 */
export function resolveGeminiTtsVoice(
  value: unknown,
  fallback: GeminiTtsVoiceId = 'Orus'
): GeminiTtsVoiceId {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (ALLOWED_GEMINI_TTS_VOICE_IDS.has(trimmed)) {
      return trimmed as GeminiTtsVoiceId;
    }
  }
  return fallback;
}
