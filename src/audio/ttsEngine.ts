import type { ReelProject } from '../schema/projectSchema';
import { getCachedTtsBlob, putAudioBlob, putCachedTtsBlob } from '../store/db';
import { prepareArabicForTTS } from './pacingFormatter';
import {
  audioBufferToWavBlob,
  decodeAudioBlobToBuffer,
  sliceAudioBufferWithDiagnostics,
  trimAudioBlobSilence,
} from './silenceSlicer';

export type TtsProvider = 'gemini' | 'elevenlabs' | 'openai';

export const TTS_CACHE_VERSION = 'v3_ar_clean_';
export const TTS_SEQUENTIAL_COOLDOWN_MS = 1200;
export const TTS_MAX_RETRIES = 3;
export const FULL_REEL_PAUSE_DELIMITER = '\n...\n\n...\n';

export const GEMINI_TTS_MODELS = [
  'gemini-2.5-flash-preview-tts',
  'gemini-3.8-flash-lite-tts',
] as const;

export const QUOTA_EXHAUSTED_ARABIC_MESSAGE =
  'انتهت الحصة اليومية المجانية للمفاتيح الحالية — أضف مفتاحاً من مشروع جديد أو استخدم التسجيل بصوتك / استيراد MP3.';

export const LOCKED_GEMINI_TTS_VOICE = 'Charon' as const;

export interface TtsConfig {
  provider: TtsProvider;
  geminiVoice: typeof LOCKED_GEMINI_TTS_VOICE;
  /** Supports a single key OR multiple Gemini API keys separated by newlines or commas. */
  geminiApiKey: string;
  elevenLabsApiKey: string;
  elevenLabsVoiceId: string;
  openAiApiKey: string;
  openAiVoice: 'onyx' | 'ash' | 'echo';
}

export const DEFAULT_TTS_CONFIG: TtsConfig = {
  provider: 'gemini',
  geminiVoice: LOCKED_GEMINI_TTS_VOICE,
  geminiApiKey: '',
  elevenLabsApiKey: '',
  elevenLabsVoiceId: 'pNInz6obpgDQGcFmaJgB',
  openAiApiKey: '',
  openAiVoice: 'onyx',
};

const STORAGE_KEY_TTS_CONFIG = 'tactix_studio_tts_config_v1';

export class TtsError extends Error {
  public readonly code: string;
  public readonly httpStatus?: number;
  constructor(code: string, message: string, httpStatus?: number) {
    super(`[${code}] ${message}`);
    this.name = 'TtsError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

/**
 * Parses one or multiple Gemini API keys from a newline- or comma-separated string.
 */
export function parseGeminiApiKeys(rawKeys: string): string[] {
  if (!rawKeys || !rawKeys.trim()) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of rawKeys.split(/[\r\n,;]+/)) {
    const trimmed = part.trim();
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

/**
 * Returns the safe masked last-4 suffix of an API key (e.g. "...Ab12").
 */
export function maskGeminiKeySuffix(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '...NONE';
  return `...${trimmed.slice(-4)}`;
}

export function loadTtsConfig(): TtsConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_TTS_CONFIG };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_TTS_CONFIG);
    if (!raw) return { ...DEFAULT_TTS_CONFIG };
    const parsed = JSON.parse(raw) as Partial<TtsConfig>;
    return {
      ...DEFAULT_TTS_CONFIG,
      ...parsed,
      geminiVoice: LOCKED_GEMINI_TTS_VOICE,
    };
  } catch {
    return { ...DEFAULT_TTS_CONFIG };
  }
}

export function saveTtsConfig(config: TtsConfig): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(
    STORAGE_KEY_TTS_CONFIG,
    JSON.stringify({
      ...config,
      geminiVoice: LOCKED_GEMINI_TTS_VOICE,
    })
  );
}

/**
 * Deterministic versioned hash for (cacheVersion + provider + voiceId + sanitizedArabicText) TTS deduplication.
 */
export function computeTtsHash(provider: TtsProvider, voiceId: string, formattedText: string): string {
  const input = `${TTS_CACHE_VERSION}${provider}::${voiceId}::${formattedText}`;
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${TTS_CACHE_VERSION}${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`;
}

function getActiveVoiceId(config: TtsConfig): string {
  if (config.provider === 'gemini') return LOCKED_GEMINI_TTS_VOICE;
  if (config.provider === 'elevenlabs') return config.elevenLabsVoiceId.trim() || 'pNInz6obpgDQGcFmaJgB';
  return config.openAiVoice;
}

export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  if (signal?.aborted) {
    return Promise.reject(new TtsError('TTS/ABORTED', 'تم إلغاء توليد التعليق الصوتي.'));
  }
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new TtsError('TTS/ABORTED', 'تم إلغاء توليد التعليق الصوتي.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  outerSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const onOuterAbort = (): void => controller.abort();
  if (outerSignal) {
    if (outerSignal.aborted) {
      throw new TtsError('TTS/ABORTED', 'تم إلغاء توليد التعليق الصوتي.');
    }
    outerSignal.addEventListener('abort', onOuterAbort, { once: true });
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (outerSignal?.aborted) {
      throw new TtsError('TTS/ABORTED', 'تم إلغاء توليد التعليق الصوتي.');
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new TtsError('TTS/TIMEOUT', 'انتهت مهلة الاتصال بخدمة الصوت.');
    }
    throw new TtsError('TTS/NETWORK_ERROR', 'تعذر الاتصال بخدمة الصوت.');
  } finally {
    clearTimeout(timer);
    if (outerSignal) {
      outerSignal.removeEventListener('abort', onOuterAbort);
    }
  }
}

async function extractProviderErrorDetails(res: Response): Promise<{ code: string; message: string }> {
  const rawText = await res.text().catch(() => '');
  let parsedMessage = '';
  let parsedCode = '';

  if (rawText) {
    try {
      const json = JSON.parse(rawText) as {
        code?: string;
        error?: string | { message?: string; status?: string };
        message?: string;
      };
      parsedCode = typeof json.code === 'string' ? json.code : '';
      if (typeof json.error === 'string') {
        parsedMessage = json.error;
      } else if (json.error && typeof json.error === 'object' && typeof json.error.message === 'string') {
        parsedMessage = json.error.message;
      } else if (typeof json.message === 'string') {
        parsedMessage = json.message;
      }
    } catch {
      parsedMessage = rawText.slice(0, 200);
    }
  }

  const fallbackMessage =
    res.status === 429
      ? QUOTA_EXHAUSTED_ARABIC_MESSAGE
      : res.status === 503
      ? 'خدمة الصوت مشغولة مؤقتاً (503).'
      : res.status === 401 || res.status === 403
      ? 'مفتاح API غير صالح أو غير مصرح به.'
      : `فشل توليد الصوت (HTTP ${res.status}).`;

  const code = parsedCode || `TTS/HTTP_${res.status}`;
  return {
    code,
    message: parsedMessage || fallbackMessage,
  };
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  if (err instanceof TtsError) {
    if (err.httpStatus === 429) return true;
    const combined = `${err.code} ${err.message}`.toLowerCase();
    return (
      combined.includes('429') ||
      combined.includes('quota') ||
      combined.includes('resource_exhausted') ||
      combined.includes('rate limit')
    );
  }
  return false;
}

/**
 * Retries transient HTTP 429 / 503 responses with exponential backoff (up to 3 retries).
 */
async function withRateLimitRetry<T>(
  op: () => Promise<T>,
  signal?: AbortSignal,
  baseBackoffMs = 2000,
  maskedKeysSuffix = ''
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await op();
    } catch (err) {
      const status = err instanceof TtsError ? err.httpStatus : undefined;
      const isRetryable = status === 429 || status === 503;
      if (!isRetryable || attempt >= TTS_MAX_RETRIES || signal?.aborted) {
        if (isQuotaOrRateLimitError(err)) {
          if (err instanceof TtsError && err.message.includes(QUOTA_EXHAUSTED_ARABIC_MESSAGE)) {
            throw err;
          }
          const serverDetail =
            err instanceof TtsError && err.message.includes('...')
              ? ` ${err.message}`
              : maskedKeysSuffix
              ? ` (المفاتيح المجربة: ${maskedKeysSuffix})`
              : '';
          throw new TtsError(
            'TTS/HTTP_429',
            `${QUOTA_EXHAUSTED_ARABIC_MESSAGE}${serverDetail}`,
            429
          );
        }
        throw err;
      }
      const waitMs = baseBackoffMs * Math.pow(2, attempt);
      attempt += 1;
      await abortableSleep(waitMs, signal);
    }
  }
}

export const GEMINI_DIRECT_TTS_BASE_URL =
  'https://generativelanguage.googleapis.com/v1beta/models';

export const MISSING_GEMINI_KEY_ARABIC_MESSAGE =
  'يرجى إدخال مفتاح Gemini API مخصص في نافذة الإعدادات للتوليد المباشر من المتصفح.';

/**
 * Decodes a base64 string into a Uint8Array in both browser and Node runtimes.
 */
export function base64ToUint8Array(base64: string): Uint8Array {
  const cleaned = base64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Wraps raw 16-bit LE mono PCM bytes into a standard 44-byte RIFF/WAVE WAV container.
 */
export function pcmBytesToWavBytes(
  pcmBytes: Uint8Array,
  sampleRate = 24000,
  channels = 1,
  bitsPerSample = 16
): Uint8Array {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const out = new Uint8Array(44 + pcmBytes.length);
  const view = new DataView(out.buffer);

  const writeAscii = (offset: number, str: string): void => {
    for (let i = 0; i < str.length; i++) {
      out[offset + i] = str.charCodeAt(i);
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.length, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, pcmBytes.length, true);
  out.set(pcmBytes, 44);
  return out;
}

/**
 * Ensures decoded Gemini TTS audio bytes form a playable browser Blob:
 * - Already-valid RIFF/WAVE bytes are preserved untouched (no double WAV header).
 * - Compressed formats (mp3/mpeg/ogg) are wrapped with their native MIME type.
 * - Headerless raw PCM (audio/L16;rate=24000) is wrapped in a 44-byte WAV header.
 */
export function ensurePlayableGeminiAudioBlob(rawBytes: Uint8Array, mimeType?: string): Blob {
  const isRiffWave =
    rawBytes.length >= 12 &&
    rawBytes[0] === 0x52 && // R
    rawBytes[1] === 0x49 && // I
    rawBytes[2] === 0x46 && // F
    rawBytes[3] === 0x46 && // F
    rawBytes[8] === 0x57 && // W
    rawBytes[9] === 0x41 && // A
    rawBytes[10] === 0x56 && // V
    rawBytes[11] === 0x45; // E

  if (isRiffWave) {
    return new Blob([new Uint8Array(rawBytes)], { type: 'audio/wav' });
  }

  const normalizedMime = (mimeType ?? '').toLowerCase();
  if (
    normalizedMime.includes('audio/mpeg') ||
    normalizedMime.includes('audio/mp3') ||
    normalizedMime.includes('audio/ogg')
  ) {
    return new Blob([new Uint8Array(rawBytes)], { type: mimeType || 'audio/mpeg' });
  }

  const rateMatch = mimeType?.match(/rate=(\d+)/i);
  const parsedRate = rateMatch?.[1] ? Number(rateMatch[1]) : 24000;
  const sampleRate = Number.isFinite(parsedRate) && parsedRate >= 8000 ? parsedRate : 24000;
  const wavBytes = pcmBytesToWavBytes(rawBytes, sampleRate, 1, 16);
  return new Blob([new Uint8Array(wavBytes)], { type: 'audio/wav' });
}

interface GeminiGenerateContentJson {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        inlineData?: {
          data?: string;
          mimeType?: string;
        };
      }>;
    };
  }>;
}

async function requestGeminiDirectSingle(
  formattedText: string,
  modelName: string,
  apiKey: string,
  signal?: AbortSignal
): Promise<Blob> {
  const endpoint = `${GEMINI_DIRECT_TTS_BASE_URL}/${encodeURIComponent(
    modelName
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: formattedText }],
          },
        ],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: 'Charon',
              },
            },
          },
        },
      }),
    },
    35000,
    signal
  );

  if (!res.ok) {
    const details = await extractProviderErrorDetails(res);
    throw new TtsError(details.code, details.message, res.status);
  }

  const json = (await res.json()) as GeminiGenerateContentJson;
  const parts = json.candidates?.[0]?.content?.parts ?? [];
  const audioPart = parts.find((p) => Boolean(p?.inlineData?.data));
  const audioBase64 = audioPart?.inlineData?.data;

  if (!audioBase64) {
    throw new TtsError('TTS/EMPTY_AUDIO', 'استجابة Gemini لم تحتوي على بيانات صوتية.');
  }

  const rawBytes = base64ToUint8Array(audioBase64);
  return ensurePlayableGeminiAudioBlob(rawBytes, audioPart?.inlineData?.mimeType);
}

/**
 * Synthesizes Arabic audio directly from the browser (Client-side fetch) using user-supplied
 * Gemini API keys — with zero dependency on `/api` backend routes — rotating automatically
 * across keys and TTS models (`gemini-2.5-flash-preview-tts` -> `gemini-3.8-flash-lite-tts`) on HTTP 429.
 */
async function synthesizeGeminiWithRotation(
  formattedText: string,
  config: TtsConfig,
  signal?: AbortSignal
): Promise<Blob> {
  const apiKeys = parseGeminiApiKeys(config.geminiApiKey);
  if (apiKeys.length === 0) {
    throw new TtsError('TTS/AUTH_INVALID', MISSING_GEMINI_KEY_ARABIC_MESSAGE, 401);
  }

  const triedMaskedKeys: string[] = [];
  let lastError: unknown = null;
  let sawQuota429 = false;

  for (const apiKey of apiKeys) {
    const masked = maskGeminiKeySuffix(apiKey);
    if (!triedMaskedKeys.includes(masked)) {
      triedMaskedKeys.push(masked);
    }

    for (const modelName of GEMINI_TTS_MODELS) {
      try {
        return await requestGeminiDirectSingle(
          formattedText,
          modelName,
          apiKey,
          signal
        );
      } catch (err) {
        if (signal?.aborted || (err instanceof TtsError && err.code === 'TTS/ABORTED')) {
          throw err;
        }
        lastError = err;
        const status = err instanceof TtsError ? err.httpStatus : undefined;

        if (isQuotaOrRateLimitError(err)) {
          sawQuota429 = true;
          continue; // Rotate immediately to next model, then next key
        }
        if (status === 404) {
          continue; // Try fallback TTS model on this key
        }
        if (status === 401 || status === 403) {
          break; // Key invalid/unauthorized — try next custom key if available
        }
        throw err;
      }
    }
  }

  const maskedList = triedMaskedKeys.join(', ');
  if (sawQuota429) {
    throw new TtsError(
      'TTS/HTTP_429',
      `${QUOTA_EXHAUSTED_ARABIC_MESSAGE} (المفاتيح المجربة: ${maskedList})`,
      429
    );
  }
  if (lastError instanceof TtsError) {
    const withKeys =
      maskedList && !lastError.message.includes('...')
        ? `${lastError.message.replace(/^\[[^\]]+\]\s*/, '')} (المفاتيح المجربة: ${maskedList})`
        : lastError.message.replace(/^\[[^\]]+\]\s*/, '');
    throw new TtsError(lastError.code, withKeys, lastError.httpStatus);
  }
  throw new TtsError('TTS/ERROR', 'فشل توليد الصوت من Gemini.');
}

async function synthesizeElevenLabs(
  formattedText: string,
  config: TtsConfig,
  signal?: AbortSignal
): Promise<Blob> {
  const apiKey = config.elevenLabsApiKey.trim();
  if (!apiKey) {
    throw new TtsError('TTS/AUTH_INVALID', 'يرجى إدخال مفتاح ElevenLabs في نافذة الإعدادات.', 401);
  }
  const voiceId = config.elevenLabsVoiceId.trim() || 'pNInz6obpgDQGcFmaJgB';
  const res = await fetchWithTimeout(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': apiKey,
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: formattedText,
        model_id: 'eleven_multilingual_v2',
        voice_settings: {
          stability: 0.45,
          similarity_boost: 0.8,
          style: 0.35,
          use_speaker_boost: true,
        },
      }),
    },
    30000,
    signal
  );

  if (!res.ok) {
    const details = await extractProviderErrorDetails(res);
    throw new TtsError(details.code, details.message, res.status);
  }
  return await res.blob();
}

async function synthesizeOpenAi(
  formattedText: string,
  config: TtsConfig,
  signal?: AbortSignal
): Promise<Blob> {
  const apiKey = config.openAiApiKey.trim();
  if (!apiKey) {
    throw new TtsError('TTS/AUTH_INVALID', 'يرجى إدخال مفتاح OpenAI في نافذة الإعدادات.', 401);
  }
  const res = await fetchWithTimeout(
    'https://api.openai.com/v1/audio/speech',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini-tts',
        voice: config.openAiVoice,
        input: formattedText,
        response_format: 'mp3',
      }),
    },
    30000,
    signal
  );

  if (!res.ok) {
    const details = await extractProviderErrorDetails(res);
    throw new TtsError(details.code, details.message, res.status);
  }
  return await res.blob();
}

async function dispatchProviderSynthesis(
  formattedText: string,
  config: TtsConfig,
  signal?: AbortSignal,
  retryBackoffMs = 2000
): Promise<Blob> {
  const maskedKeysSuffix = parseGeminiApiKeys(config.geminiApiKey)
    .map(maskGeminiKeySuffix)
    .join(', ');
  return await withRateLimitRetry(
    async () => {
      if (config.provider === 'elevenlabs') {
        return await synthesizeElevenLabs(formattedText, config, signal);
      }
      if (config.provider === 'openai') {
        return await synthesizeOpenAi(formattedText, config, signal);
      }
      return await synthesizeGeminiWithRotation(formattedText, config, signal);
    },
    signal,
    retryBackoffMs,
    maskedKeysSuffix
  );
}

export interface SynthesizeResult {
  blob: Blob | null;
  audioBlobId: string;
  textHash: string;
  fromCache: boolean;
  skipped?: boolean;
}

export interface SynthesizeOptions {
  fallbackTitle?: string;
  retryBackoffMs?: number;
}

export async function synthesizeSceneNarration(
  rawText: string,
  config: TtsConfig,
  signal?: AbortSignal,
  options?: SynthesizeOptions
): Promise<SynthesizeResult> {
  const formattedText = prepareArabicForTTS(rawText, options?.fallbackTitle);
  if (!formattedText) {
    return {
      blob: null,
      audioBlobId: '',
      textHash: '',
      fromCache: false,
      skipped: true,
    };
  }

  const voiceId = getActiveVoiceId(config);
  const textHash = computeTtsHash(config.provider, voiceId, formattedText);

  // Check IndexedDB hash cache first (trimming defensively in case an older untrimmed clip was cached)
  const cached = await getCachedTtsBlob(textHash);
  if (cached) {
    const trimmedCached = await trimAudioBlobSilence(cached);
    const audioBlobId = `tts_${textHash}`;
    if (trimmedCached !== cached) {
      await putCachedTtsBlob(textHash, trimmedCached);
    }
    await putAudioBlob(audioBlobId, trimmedCached);
    return { blob: trimmedCached, audioBlobId, textHash, fromCache: true };
  }

  const rawBlob = await dispatchProviderSynthesis(
    formattedText,
    config,
    signal,
    options?.retryBackoffMs ?? 2000
  );
  const blob = await trimAudioBlobSilence(rawBlob);

  const audioBlobId = `tts_${textHash}`;
  await putCachedTtsBlob(textHash, blob);
  await putAudioBlob(audioBlobId, blob);

  return { blob, audioBlobId, textHash, fromCache: false };
}

export interface FullVoiceoverProgress {
  current: number;
  total: number;
  sceneId: string;
  fromCache: boolean;
  skipped?: boolean;
}

export interface GenerateAllOptions {
  cooldownMs?: number;
  retryBackoffMs?: number;
  onSceneReady?: (sceneId: string, result: SynthesizeResult) => Promise<void> | void;
}

interface PendingSceneBatchItem {
  sceneIndex: number;
  sceneId: string;
  formattedText: string;
  textHash: string;
  audioBlobId: string;
}

/**
 * Single-Request Full-Reel TTS ("1 API Call = Full Video"):
 * 1. Resolves cached or empty scenes first from IndexedDB.
 * 2. Combines all remaining uncached scenes into ONE single TTS API request separated by
 *    deliberate pause delimiters (`\n...\n\n...\n`), reducing 6–8 requests per Reel down to 1.
 * 3. Decodes the master AudioBuffer and slices it into individual scene AudioBuffers via
 *    `silenceSlicer.ts` (RMS silence valley detection with proportional character-length fallback).
 * 4. Encodes each sliced scene AudioBuffer to WAV Blob, caches individually in IndexedDB, and
 *    invokes `onSceneReady` to lock `scene.durationMs` via `syncEngine`.
 */
export async function generateAllScenes(
  project: ReelProject,
  config: TtsConfig,
  onProgress: (info: FullVoiceoverProgress) => void,
  signal?: AbortSignal,
  options?: GenerateAllOptions
): Promise<Map<string, SynthesizeResult>> {
  const results = new Map<string, SynthesizeResult>();
  const total = project.scenes.length;
  const voiceId = getActiveVoiceId(config);
  const uncachedBatch: PendingSceneBatchItem[] = [];
  let completedCount = 0;

  // Pass 1: Resolve skipped and IndexedDB-cached scenes immediately
  for (let i = 0; i < total; i++) {
    if (signal?.aborted) {
      throw new TtsError('TTS/ABORTED', 'تم إلغاء توليد الصوت.');
    }
    const scene = project.scenes[i]!;
    const formattedText = prepareArabicForTTS(scene.narrationText, scene.title);

    if (!formattedText) {
      const skippedRes: SynthesizeResult = {
        blob: null,
        audioBlobId: '',
        textHash: '',
        fromCache: false,
        skipped: true,
      };
      results.set(scene.id, skippedRes);
      completedCount += 1;
      onProgress({
        current: completedCount,
        total,
        sceneId: scene.id,
        fromCache: false,
        skipped: true,
      });
      continue;
    }

    const textHash = computeTtsHash(config.provider, voiceId, formattedText);
    const cachedBlob = await getCachedTtsBlob(textHash);
    const audioBlobId = `tts_${textHash}`;

    if (cachedBlob) {
      const trimmedCached = await trimAudioBlobSilence(cachedBlob);
      if (trimmedCached !== cachedBlob) {
        await putCachedTtsBlob(textHash, trimmedCached);
      }
      await putAudioBlob(audioBlobId, trimmedCached);
      const cachedRes: SynthesizeResult = {
        blob: trimmedCached,
        audioBlobId,
        textHash,
        fromCache: true,
      };
      results.set(scene.id, cachedRes);
      if (options?.onSceneReady) {
        await options.onSceneReady(scene.id, cachedRes);
      }
      completedCount += 1;
      onProgress({
        current: completedCount,
        total,
        sceneId: scene.id,
        fromCache: true,
      });
      continue;
    }

    uncachedBatch.push({
      sceneIndex: i,
      sceneId: scene.id,
      formattedText,
      textHash,
      audioBlobId,
    });
  }

  if (uncachedBatch.length === 0) {
    return results;
  }

  if (signal?.aborted) {
    throw new TtsError('TTS/ABORTED', 'تم إلغاء توليد الصوت.');
  }

  // Pass 2: Single-Request Full-Reel TTS call for all uncached scenes
  const combinedScript =
    uncachedBatch.length === 1
      ? uncachedBatch[0]!.formattedText
      : uncachedBatch.map((item) => item.formattedText).join(FULL_REEL_PAUSE_DELIMITER);

  const masterBlob = await dispatchProviderSynthesis(
    combinedScript,
    config,
    signal,
    options?.retryBackoffMs ?? 2000
  );

  if (uncachedBatch.length === 1) {
    const single = uncachedBatch[0]!;
    const trimmedSingleBlob = await trimAudioBlobSilence(masterBlob);
    await putCachedTtsBlob(single.textHash, trimmedSingleBlob);
    await putAudioBlob(single.audioBlobId, trimmedSingleBlob);
    const singleRes: SynthesizeResult = {
      blob: trimmedSingleBlob,
      audioBlobId: single.audioBlobId,
      textHash: single.textHash,
      fromCache: false,
    };
    results.set(single.sceneId, singleRes);
    if (options?.onSceneReady) {
      await options.onSceneReady(single.sceneId, singleRes);
    }
    completedCount += 1;
    onProgress({
      current: completedCount,
      total,
      sceneId: single.sceneId,
      fromCache: false,
    });
    return results;
  }

  // Decode the combined audio and slice it into per-scene AudioBuffers
  const masterBuffer = await decodeAudioBlobToBuffer(masterBlob, uncachedBatch.length);
  const { slices } = sliceAudioBufferWithDiagnostics(
    masterBuffer,
    uncachedBatch.map((b) => b.formattedText)
  );

  for (let idx = 0; idx < uncachedBatch.length; idx++) {
    if (signal?.aborted) {
      throw new TtsError('TTS/ABORTED', 'تم إلغاء توليد الصوت.');
    }
    const item = uncachedBatch[idx]!;
    const sliceBuffer = slices[idx] ?? slices[slices.length - 1]!;
    const sliceBlob = audioBufferToWavBlob(sliceBuffer);

    await putCachedTtsBlob(item.textHash, sliceBlob);
    await putAudioBlob(item.audioBlobId, sliceBlob);

    const sceneRes: SynthesizeResult = {
      blob: sliceBlob,
      audioBlobId: item.audioBlobId,
      textHash: item.textHash,
      fromCache: false,
    };
    results.set(item.sceneId, sceneRes);

    if (options?.onSceneReady) {
      await options.onSceneReady(item.sceneId, sceneRes);
    }

    completedCount += 1;
    onProgress({
      current: completedCount,
      total,
      sceneId: item.sceneId,
      fromCache: false,
    });
  }

  return results;
}

export const generateFullReelVoiceover = generateAllScenes;
