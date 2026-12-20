import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { resolveGeminiTtsVoice } from './src/audio/geminiVoices.ts';
import { naturalizeArabicTacticalText } from './src/factory/tacticalTextRules.ts';
import {
  ALLOWED_GEMINI_TEXT_MODELS,
  ALLOWED_GEMINI_TTS_MODELS,
  createInMemoryRateLimiter,
  createModelCooldownRegistry,
  isAllowedPlayerImageUrl,
  readResponseBytesLimited,
  normalizeGeminiApiKeys,
  hasOversizedTextFields,
  resolveAllowedModel,
} from './src/server/httpSecurity.ts';

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';
const SERVER_PACKAGE_VERSION = (() => {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as {
      version?: string;
    };
    return typeof pkg.version === 'string' && pkg.version.trim() ? pkg.version.trim() : '1.0.0';
  } catch {
    return '1.0.0';
  }
})();
const SERVER_STARTED_AT = new Date().toISOString();

function getDefaultServerApiKey(): string {
  return (process.env.GEMINI_API_KEY ?? '').trim();
}

const sharedServerStandardClient = getDefaultServerApiKey()
  ? new GoogleGenAI({
      apiKey: getDefaultServerApiKey(),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const sharedServerTtsClient = getDefaultServerApiKey()
  ? new GoogleGenAI({
      apiKey: getDefaultServerApiKey(),
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

export function maskApiKeySuffix(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '...NONE';
  const suffix = trimmed.slice(-4);
  return `...${suffix}`;
}

export function resolveKeysToTry(
  userApiKeys?: unknown,
  fallbackEnvKey = getDefaultServerApiKey()
): string[] {
  return normalizeGeminiApiKeys(userApiKeys, fallbackEnvKey, 5, 256);
}

function getServerStandardClient(apiKey: string): GoogleGenAI {
  if (sharedServerStandardClient && apiKey === getDefaultServerApiKey()) {
    return sharedServerStandardClient;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getServerTtsClient(apiKey: string): GoogleGenAI {
  if (sharedServerTtsClient && apiKey === getDefaultServerApiKey()) {
    return sharedServerTtsClient;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractHttpStatus(err: unknown): number {
  const maybeStatus =
    (err as { status?: number; statusCode?: number } | null)?.status ??
    (err as { status?: number; statusCode?: number } | null)?.statusCode;
  if (typeof maybeStatus === 'number' && maybeStatus >= 400) {
    return maybeStatus;
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('QuotaFailure') ||
    msg.toLowerCase().includes('quota')
  ) {
    return 429;
  }
  const codeMatch = msg.match(/\b(400|401|403|404|429|500|502|503)\b/);
  if (codeMatch?.[1]) {
    return Number(codeMatch[1]);
  }
  if (msg.includes('API_KEY') || msg.includes('UNAUTHENTICATED')) {
    return 401;
  }
  return 502;
}

interface GeminiTtsBody {
  text?: string;
  style?: string;
  voiceName?: string;
  model?: string;
  apiKeys?: string[] | string;
}

interface GeminiJsonBody {
  prompt?: string;
  audioBase64?: string;
  mimeType?: string;
  apiKeys?: string[] | string;
}

interface ProducerEpisodeBody {
  topic?: string;
  apiKeys?: string[] | string;
}

function pcmToWav(pcmBuffer: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

function ensureWavBuffer(rawBuffer: Buffer): Buffer {
  const isRiff =
    rawBuffer.length >= 12 &&
    rawBuffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    rawBuffer.subarray(8, 12).toString('ascii') === 'WAVE';
  if (isRiff) {
    return rawBuffer;
  }
  // Gemini raw 16-bit mono PCM is strictly 24000 Hz
  return pcmToWav(rawBuffer, 24000, 1, 16);
}

function extractSampleRateFromMimeType(mimeType?: string): number | null {
  if (!mimeType) return null;
  const match = mimeType.match(/rate=(\d+)/i);
  if (!match?.[1]) return null;
  const parsed = Number(match[1]);
  if (Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000) {
    return parsed;
  }
  return null;
}

function extractRawPcmFromBuffer(
  rawBuffer: Buffer,
  mimeType?: string
): { pcm: Buffer; sampleRate: number } {
  const isRiff =
    rawBuffer.length >= 44 &&
    rawBuffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    rawBuffer.subarray(8, 12).toString('ascii') === 'WAVE';
  if (!isRiff) {
    return { pcm: rawBuffer, sampleRate: extractSampleRateFromMimeType(mimeType) ?? 24000 };
  }
  const sampleRate = rawBuffer.readUInt32LE(24) || extractSampleRateFromMimeType(mimeType) || 24000;
  // Walk RIFF subchunks cleanly to locate 'data' chunk
  let offset = 12;
  while (offset + 8 <= rawBuffer.length) {
    const chunkId = rawBuffer.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = rawBuffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    if (chunkId === 'data') {
      const dataEnd = Math.min(rawBuffer.length, dataStart + chunkSize);
      return { pcm: rawBuffer.subarray(dataStart, dataEnd), sampleRate };
    }
    offset = dataStart + chunkSize + (chunkSize % 2);
  }
  return { pcm: rawBuffer.subarray(44), sampleRate };
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
  app.use((_req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    next();
  });
  app.use(
    '/api',
    createInMemoryRateLimiter({
      windowMs: 60_000,
      maxRequests: 120,
      message: 'تم تجاوز عدد الطلبات المسموح به. حاول مجدداً بعد قليل.',
    })
  );
  app.use(
    [
      '/api/maydan/tts',
      '/api/tts/gemini',
      '/api/ai/generate-json',
      '/api/producer/generate-episode',
      '/api/hq/agent-stage',
      '/api/factory/script-to-board',
      '/api/human-motion/analyze-script',
    ],
    createInMemoryRateLimiter({
      windowMs: 60_000,
      maxRequests: 12,
      globalMaxRequests: 60,
      message: 'تم الوصول إلى حد توليد الذكاء الاصطناعي مؤقتاً. أعد المحاولة بعد قليل.',
    })
  );
  app.use(
    '/api/maydan/player-image-proxy',
    createInMemoryRateLimiter({
      windowMs: 60_000,
      maxRequests: 45,
      message: 'عدد طلبات الصور مرتفع. حاول مجدداً بعد قليل.',
    })
  );

  // Rate-limit before parsing large request bodies to reduce CPU and memory abuse.
  app.use(express.json({ limit: '12mb' }));
  app.use('/api', (req, res, next) => {
    if (hasOversizedTextFields(req.body, 50_000)) {
      res.status(413).json({
        code: 'HTTP/INPUT_TOO_LARGE',
        error: 'أحد حقول النص يتجاوز الحد المسموح به (50 ألف حرف).',
      });
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      version: SERVER_PACKAGE_VERSION,
      startedAt: SERVER_STARTED_AT,
      commitSha: null,
      serverGeminiConfigured: Boolean(getDefaultServerApiKey()),
    });
  });

  const ALLOWED_PLAYER_IMAGE_HOSTS = new Set([
    'www.thesportsdb.com',
    'r2.thesportsdb.com',
    'thesportsdb.com',
    'upload.wikimedia.org',
    'commons.wikimedia.org',
  ]);

  app.get('/api/maydan/player-image-proxy', async (req, res) => {
    try {
      const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
      if (!rawUrl) {
        res.status(400).json({ error: 'Missing url parameter.' });
        return;
      }
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        res.status(400).json({ error: 'Invalid URL.' });
        return;
      }
      if (!isAllowedPlayerImageUrl(parsed, ALLOWED_PLAYER_IMAGE_HOSTS)) {
        res.status(403).json({ error: 'Image host is not on the allowed sports media list.' });
        return;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9000);
      try {
        const upstream = await fetch(parsed.toString(), {
          headers: {
            'User-Agent': 'MaydanTacticalStudio/1.0 (https://maydan.app; tactical-education)',
            Accept: 'image/png,image/webp,image/jpeg,image/*;q=0.8',
          },
          signal: controller.signal,
          redirect: 'manual',
        });
        if (upstream.status >= 300 && upstream.status < 400) {
          res.status(502).json({ error: 'Image redirects are not permitted by the proxy.' });
          return;
        }
        if (!upstream.ok) {
          res.status(upstream.status).json({ error: `Upstream HTTP ${upstream.status}` });
          return;
        }
        const contentType = (upstream.headers.get('content-type') || '').split(';', 1)[0]!.trim().toLowerCase();
        const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
        if (!allowedImageTypes.has(contentType)) {
          res.status(415).json({ error: 'Upstream response is not a supported raster image.' });
          return;
        }
        let imageBytes: Uint8Array;
        try {
          imageBytes = await readResponseBytesLimited(upstream, 6 * 1024 * 1024);
        } catch {
          res.status(413).json({ error: 'Image exceeds 6MB limit.' });
          return;
        }
        res.setHeader('Content-Type', contentType);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.send(Buffer.from(imageBytes));
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to proxy player image.';
      res.status(502).json({ error: msg });
    }
  });

  const sharedModelCooldowns = createModelCooldownRegistry();
  const maydanTtsCache = new Map<
    string,
    { pcmBase64: string; sampleRate: number; voiceName: string; modelUsed: string }
  >();
  const MAX_TTS_CACHE_ENTRIES = 12;

  function isDailyQuotaError(err: unknown): boolean {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    return (
      msg.includes('per day') ||
      msg.includes('GenerateRequestsPerDay') ||
      msg.includes('free_tier_requests')
    );
  }

  app.post('/api/maydan/tts', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        script?: string;
        voiceName?: string;
        pace?: 'natural' | 'energetic';
        language?: 'ar' | 'en';
        voiceStylePrompt?: string;
        apiKeys?: string[] | string;
      };
      const keysToTry = resolveKeysToTry(body.apiKeys ?? req.headers['x-gemini-api-keys']);
      if (keysToTry.length === 0) {
        res.status(401).json({
          code: 'TTS/AUTH_INVALID',
          error: 'مفتاح Gemini API غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets.',
        });
        return;
      }

      const requestedLang: 'ar' | 'en' = body.language === 'en' ? 'en' : 'ar';

      const rawScriptText = typeof body.script === 'string' ? body.script.trim() : '';
      const scriptText =
        requestedLang === 'ar' || /[\u0600-\u06FF]/.test(rawScriptText)
          ? naturalizeArabicTacticalText(rawScriptText)
          : rawScriptText;
      if (!scriptText) {
        res.status(400).json({
          code: 'TTS/EMPTY_SCRIPT',
          error:
            requestedLang === 'en'
              ? 'Please enter the English voiceover script before generating audio.'
              : 'يرجى كتابة النص العربي أولاً قبل توليد الصوت.',
        });
        return;
      }

      const requestedVoice = resolveGeminiTtsVoice(body.voiceName, 'Orus');
      const requestedPace: 'natural' | 'energetic' =
        body.pace === 'energetic' ? 'energetic' : 'natural';
      const customStylePrompt =
        typeof body.voiceStylePrompt === 'string' ? body.voiceStylePrompt.trim() : '';

      const cacheKey = `v6::${requestedLang}::${requestedPace}::${requestedVoice}::${customStylePrompt}::${scriptText}`;
      const cachedHit = maydanTtsCache.get(cacheKey);
      if (cachedHit) {
        res.json({
          ok: true,
          pcmBase64: cachedHit.pcmBase64,
          sampleRate: cachedHit.sampleRate,
          channels: 1,
          bitsPerSample: 16,
          voiceName: cachedHit.voiceName,
          modelUsed: cachedHit.modelUsed,
          cached: true,
        });
        return;
      }

      const defaultStyleInstruction =
        requestedLang === 'en'
          ? requestedPace === 'energetic'
            ? 'Read the following football tactical script straight through in ONE continuous, fast-paced, energetic male football analyst voice built for Instagram Reels and YouTube Shorts — punchy delivery, crisp articulation, ZERO dead-air gaps or paragraph pauses between sentences:'
            : 'Read the following football tactical script straight through in crisp, confident, natural English like a sharp modern football analyst delivering an Instagram Reel — punchy cadence, zero robotic pauses, slight natural breath between sentences:'
          : requestedPace === 'energetic'
            ? 'اقرأ النص التالي كاملاً بتدفق واحد متصل وسريع وحماسي بدون أي توقف أو سكتات بين الجمل والفقرات، بنبرة محلل كرة قدم واثق وحماسي لريلز إنستغرام وشورتس يوتيوب:'
            : 'اقرأ النص التالي كاملاً بشكل متصل باللهجة العربية المحكية الطبيعية بنبرة محلل كرة قدم واثق وهادئ وواضح، بسرعة طبيعية متماسكة بدون استعجال ومع وقفة خفيفة طبيعية بين كل فقرة وأخرى:';
      const analystStyleInstruction = customStylePrompt || defaultStyleInstruction;
      const wrappedPrompt = `${analystStyleInstruction}\n\n${scriptText}`;

      const allModels = [
        'gemini-3.8-flash-lite-tts',
        'gemini-3.8-flash-tts',
        'gemini-2.5-flash-preview-tts',
      ];
      const activeModels = sharedModelCooldowns.filterAvailable(allModels);
      // If every model was marked on cooldown, still allow one fresh probe of the two Gemini 3.8 TTS models
      const modelCandidates =
        activeModels.length > 0
          ? activeModels
          : ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];

      let rawAudioBase64: string | undefined;
      let rawAudioMimeType: string | undefined;
      let usedModel = modelCandidates[0]!;
      let lastError: unknown;
      let lastStatus = 502;
      let sawDailyQuota = false;
      const attemptErrors: string[] = [];

      outerTtsLoop: for (const apiKey of keysToTry) {
        const client = getServerTtsClient(apiKey);
        for (const modelName of modelCandidates) {
          const isV38 = modelName.startsWith('gemini-3.8');
          const voiceForModel = requestedVoice;
          const partPayload = isV38
            ? { text: scriptText, speechMetadata: { style: analystStyleInstruction } }
            : { text: wrappedPrompt };

          try {
            const response = await client.models.generateContent({
              model: modelName,
              contents: [{ role: 'user', parts: [partPayload as { text: string }] }],
              config: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: voiceForModel },
                  },
                },
              },
            });

            const parts = response.candidates?.[0]?.content?.parts ?? [];
            const audioPart = parts.find((p) => Boolean(p?.inlineData?.data));
            if (audioPart?.inlineData?.data) {
              rawAudioBase64 = audioPart.inlineData.data;
              rawAudioMimeType = audioPart.inlineData.mimeType;
              usedModel = modelName;
              sharedModelCooldowns.clear(modelName);
              break outerTtsLoop;
            }
          } catch (err) {
            lastError = err;
            lastStatus = extractHttpStatus(err);
            attemptErrors.push(`${modelName}:HTTP_${lastStatus}`);
            if (lastStatus === 429) {
              const daily = isDailyQuotaError(err);
              if (daily) {
                sawDailyQuota = true;
                // Skip daily-exhausted model for 15 minutes so subsequent calls go straight to healthy fallback
                sharedModelCooldowns.markCooldown(modelName, 15 * 60 * 1000);
              }
              continue;
            }
            if (lastStatus === 401 || lastStatus === 403) {
              break;
            }
          }
        }
      }

      if (!rawAudioBase64) {
        const rawMsg =
          lastError instanceof Error ? lastError.message : 'تعذر توليد الصوت من Gemini TTS.';
        const isDailyQuota = sawDailyQuota || isDailyQuotaError(lastError);
        const friendlyMsg =
          lastStatus === 429
            ? isDailyQuota
              ? 'تم بلوغ الحد اليومي المجاني لمولّد الصوت في Gemini (429). يمكنك اختيار مفتاح API مفعّل للفوترة من Settings > Secrets لزيادة الحصة، أو رفع ملف تعليق صوتي محلي.'
              : 'تم بلوغ حد الطلبات المؤقت لمولّد الصوت في Gemini (429). يرجى الانتظار لحظات والمحاولة مجدداً أو رفع ملف تعليق صوتي محلي.'
            : rawMsg;
        res.status(lastStatus).json({
          code: `TTS/HTTP_${lastStatus}`,
          dailyQuotaExceeded: isDailyQuota,
          attemptedModels: attemptErrors,
          error: friendlyMsg,
        });
        return;
      }

      const rawBuf = Buffer.from(rawAudioBase64, 'base64');
      const { pcm, sampleRate } = extractRawPcmFromBuffer(rawBuf, rawAudioMimeType);
      const pcmBase64 = pcm.toString('base64');

      if (maydanTtsCache.size >= MAX_TTS_CACHE_ENTRIES) {
        const oldestKey = maydanTtsCache.keys().next().value;
        if (oldestKey !== undefined) {
          maydanTtsCache.delete(oldestKey);
        }
      }
      maydanTtsCache.set(cacheKey, {
        pcmBase64,
        sampleRate,
        voiceName: requestedVoice,
        modelUsed: usedModel,
      });

      res.json({
        ok: true,
        pcmBase64,
        sampleRate,
        channels: 1,
        bitsPerSample: 16,
        voiceName: requestedVoice,
        modelUsed: usedModel,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ غير متوقع في مولّد الصوت.';
      res.status(500).json({ code: 'TTS/SERVER_ERROR', error: message });
    }
  });

  app.post('/api/tts/gemini', async (req, res) => {
    try {
      const body = (req.body ?? {}) as GeminiTtsBody;
      const headerKeys = req.headers['x-gemini-api-keys'];
      const keysToTry = resolveKeysToTry(body.apiKeys ?? headerKeys);

      if (keysToTry.length === 0) {
        res.status(401).json({
          code: 'TTS/AUTH_INVALID',
          error: 'مفتاح Gemini غير مهيأ. أضف مفتاحك في الإعدادات أو عبر الخادم.',
        });
        return;
      }

      const rawText = typeof body.text === 'string' ? body.text.trim() : '';
      const text = /[\u0600-\u06FF]/.test(rawText)
        ? naturalizeArabicTacticalText(rawText)
        : rawText;
      const style = typeof body.style === 'string' ? body.style.trim() : '';
      const requestedVoice = resolveGeminiTtsVoice(body.voiceName, 'Orus');
      const modelCheck = resolveAllowedModel(
        body.model,
        ALLOWED_GEMINI_TTS_MODELS,
        'gemini-3.8-flash-lite-tts'
      );
      if (!modelCheck.ok) {
        res.status(400).json({
          code: 'TTS/INVALID_MODEL',
          error: `Unsupported TTS model "${modelCheck.rejected}".`,
        });
        return;
      }
      const requestedModel = modelCheck.model;

      if (!text) {
        res.status(400).json({
          code: 'TTS/EMPTY_TEXT',
          error: 'النص المطلوب تحويله إلى صوت فارغ.',
        });
        return;
      }

      const rawModelsToTry =
        requestedModel === 'gemini-3.8-flash-lite-tts'
          ? ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', 'gemini-2.5-flash-preview-tts']
          : [
              requestedModel,
              'gemini-3.8-flash-lite-tts',
              'gemini-3.8-flash-tts',
              'gemini-2.5-flash-preview-tts',
            ];
      const availableTtsModels = sharedModelCooldowns.filterAvailable(rawModelsToTry);
      const modelsToTry = availableTtsModels.length > 0 ? availableTtsModels : rawModelsToTry;

      let audioBase64: string | undefined;
      let usedKeyMask = '';
      let lastError: unknown;
      let lastStatus = 502;
      const triedMaskedKeys: string[] = [];

      // Rotate across configured keys and TTS models on HTTP 429/404
      outerLoop: for (const apiKey of keysToTry) {
        const masked = maskApiKeySuffix(apiKey);
        if (!triedMaskedKeys.includes(masked)) {
          triedMaskedKeys.push(masked);
        }
        const client = getServerTtsClient(apiKey);

        for (const modelName of modelsToTry) {
          const isV38 = modelName.startsWith('gemini-3.8');
          const voiceForModel = requestedVoice;
          // Preserve raw untouched text for Mode 1 when no style is provided
          const partPayload =
            isV38 && style
              ? { text, speechMetadata: { style } }
              : style
                ? { text: `${style}\n\n${text}` }
                : { text };

          try {
            const response = await client.models.generateContent({
              model: modelName,
              contents: [{ role: 'user', parts: [partPayload as { text: string }] }],
              config: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: voiceForModel },
                  },
                },
              },
            });

            const parts = response.candidates?.[0]?.content?.parts ?? [];
            const audioPart = parts.find((p) => Boolean(p?.inlineData?.data));
            const inlineData = audioPart?.inlineData;
            if (inlineData?.data) {
              audioBase64 = inlineData.data;
              usedKeyMask = masked;
              sharedModelCooldowns.clear(modelName);
              break outerLoop;
            }
          } catch (err) {
            lastError = err;
            lastStatus = extractHttpStatus(err);
            if (lastStatus === 429 && isDailyQuotaError(err)) {
              sharedModelCooldowns.markCooldown(modelName, 15 * 60 * 1000);
            }
            console.warn(
              `[TTS] Key ${masked} failed on model ${modelName} (${voiceForModel}) with HTTP ${lastStatus}`
            );
            continue;
          }
        }
      }

      if (!audioBase64) {
        const rawMsg = lastError instanceof Error ? lastError.message : 'فشل توليد الصوت من Gemini.';
        const keysSummary = triedMaskedKeys.join(', ');
        const errorCode =
          lastStatus === 401 || lastStatus === 403
            ? 'TTS/AUTH_INVALID'
            : `TTS/HTTP_${lastStatus}`;
        res.status(lastStatus).json({
          code: errorCode,
          status: lastStatus,
          triedKeys: triedMaskedKeys,
          error: `[المفاتيح المجربة: ${keysSummary}] ${rawMsg}`,
        });
        return;
      }

      const raw = Buffer.from(audioBase64, 'base64');
      const wav = ensureWavBuffer(raw);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Gemini-Key-Used', usedKeyMask);
      res.send(wav);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطأ غير متوقع في خادم الصوت.';
      res.status(500).json({
        code: 'TTS/SERVER_ERROR',
        error: message,
      });
    }
  });

  app.post('/api/ai/generate-json', async (req, res) => {
    try {
      const body = (req.body ?? {}) as GeminiJsonBody & {
        systemInstruction?: string;
        fastThinking?: boolean;
        stage?: string;
        model?: string;
      };
      const headerKeys = req.headers['x-gemini-api-keys'];
      const keysToTry = resolveKeysToTry(body.apiKeys ?? headerKeys);

      if (keysToTry.length === 0) {
        res.status(401).json({
          ok: false,
          status: 401,
          code: 'AI/AUTH_INVALID',
          error: 'مفتاح Gemini غير مهيأ على الخادم (Settings > Secrets).',
        });
        return;
      }

      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt) {
        res.status(400).json({
          ok: false,
          status: 400,
          code: 'AI/EMPTY_PROMPT',
          error: 'النص المطلوب فارغ.',
        });
        return;
      }

      const targetModelCheck = resolveAllowedModel(
        body.model,
        ALLOWED_GEMINI_TEXT_MODELS,
        'gemini-3.5-flash-lite'
      );
      if (!targetModelCheck.ok) {
        res.status(400).json({
          ok: false,
          status: 400,
          code: 'AI/INVALID_MODEL',
          error: `Unsupported Gemini model "${targetModelCheck.rejected}".`,
        });
        return;
      }
      const targetModel = targetModelCheck.model;
      const systemInstruction =
        typeof body.systemInstruction === 'string' ? body.systemInstruction.trim() : '';

      const parts: Array<{ text?: string; inlineData?: { data: string; mimeType: string } }> = [];
      if (typeof body.audioBase64 === 'string' && body.audioBase64.trim()) {
        parts.push({
          inlineData: {
            data: body.audioBase64.trim(),
            mimeType: typeof body.mimeType === 'string' && body.mimeType ? body.mimeType : 'audio/webm',
          },
        });
      }
      parts.push({ text: prompt });

      let lastError: unknown;
      let lastStatus = 500;
      const triedMaskedKeys: string[] = [];

      const fastThinkingConfig = body.fastThinking
        ? targetModel.startsWith('gemini-2.5')
          ? { thinkingConfig: { thinkingBudget: 0 } }
          : { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
        : {};

      for (const apiKey of keysToTry) {
        const masked = maskApiKeySuffix(apiKey);
        triedMaskedKeys.push(masked);
        const client = getServerStandardClient(apiKey);

        try {
          const response = await client.models.generateContent({
            model: targetModel,
            contents: { parts },
            config: {
              ...(systemInstruction ? { systemInstruction } : {}),
              responseMimeType: 'application/json',
              ...fastThinkingConfig,
            },
          });

          const textOut = (response.text ?? '').trim();
          if (!textOut) {
            throw new Error(`Empty response text from Gemini (stage: ${body.stage ?? 'json'}).`);
          }
          res.json({ ok: true, jsonText: textOut, keyUsed: masked, modelUsed: targetModel });
          return;
        } catch (err) {
          lastError = err;
          lastStatus = extractHttpStatus(err);
          console.warn(
            `[AI/JSON${body.stage ? `:${body.stage}` : ''}] Key ${masked} failed with HTTP ${lastStatus}:`,
            err instanceof Error ? err.message : String(err)
          );
          if (lastStatus === 401 || lastStatus === 403) {
            break;
          }
        }
      }

      const message = lastError instanceof Error ? lastError.message : 'تعذر توليد البيانات من Gemini.';
      const keysSummary = triedMaskedKeys.join(', ');
      res.status(lastStatus).json({
        ok: false,
        status: lastStatus,
        code: lastStatus === 429 ? 'AI/HTTP_429' : `AI/HTTP_${lastStatus}`,
        triedKeys: triedMaskedKeys,
        error: `[HTTP ${lastStatus}] [المفاتيح المجربة: ${keysSummary}] ${message}`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر توليد البيانات من Gemini.';
      res.status(500).json({ ok: false, status: 500, code: 'AI/SERVER_ERROR', error: message });
    }
  });

  app.post('/api/producer/generate-episode', async (req, res) => {
    try {
      const body = (req.body ?? {}) as ProducerEpisodeBody;
      const headerKeys = req.headers['x-gemini-api-keys'];
      const keysToTry = resolveKeysToTry(body.apiKeys ?? headerKeys);

      if (keysToTry.length === 0) {
        res.status(401).json({
          code: 'PRODUCER/AUTH_INVALID',
          error: 'مفتاح Gemini غير مهيأ على الخادم.',
        });
        return;
      }

      const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
      if (!topic) {
        res.status(400).json({
          code: 'PRODUCER/EMPTY_TOPIC',
          error: 'اكتب فكرة أو مقارنة تكتيكية لتوليد الحلقة.',
        });
        return;
      }

      const systemPrompt = `أنت محلل تكتيكي وكاتب وثائقيات كرة قدم قصيرة بأسلوب فاخر وهادئ وحاد (9:16 Reels مدته ~40 ثانية).
اكتب حلقة كاملة من 6 مشاهد بالعربية الفصحى الوثائقية حول الموضوع التالي:
"${topic}"

القواعد الصارمة:
- ممنوع تماماً ذكر كلمة FIFA أو أي تحية تقليدية مثل "أهلاً بكم".
- يجب أن يكون نص التعليق الصوتي (voiceoverScript) بين 85 و115 كلمة عربية فصيحة مشكّلة جزئياً بنبرة وثائقية حادة، مع وضع ثلاث نقاط "..." قبل كل كشف درامي لوقفة 0.4 ثانية، وأن ينتهي بسؤال اختباري مباشر للمشاهد عند الدقيقة 88:00.
- يجب ربط المقارنة بطرفين أو دورين تكتيكيين (playerA و playerB) لكل منهما رقم مركز قياسي (1 إلى 11 فقط مثل "10" و"7" أو "6" و"9") واسم دور مختصر (كلمة أو كلمتان).
- ممنوع تماماً الإشارة للاعبين بأرقام قمصانهم داخل نص التعليق الصوتي أو الكابشنات العربية (ممنوع كتابة "لاعب 6" أو "رقم 9" أو "اللاعب 10")؛ استخدم أسماء الأدوار الطبيعية فقط ("الحارس"، "المدافع"، "الوسط"، "الجناح"، "المهاجم").
- يجب أن تكون جميع الكابشنات والنصوص الظاهرة على اللوحة بالعربية الخالصة فقط بدون أي كلمات إنجليزية (مثل REWIND أو اختصارات المراكز)، وقصيرة جداً وحادة (2 إلى 4 كلمات كحد أقصى) لتناسب حدود أمان إنستغرام ريلز.

أرجع JSON صالحاً فقط بهذا الشكل بالضبط:
{
  "title": "عنوان الحلقة الكامل (مثل: المقارنة الظالمة: العقل أم القناص؟)",
  "coverKicker": "سطر صغير أعلى الغلاف (2-3 كلمات مثل: لوحة تحليل تكتيكي)",
  "coverMainTitle": "السطر الأول الكبير على الغلاف (2-3 كلمات)",
  "coverSubTitle": "السطر الثاني الذهبي على الغلاف (2-4 كلمات)",
  "voiceoverScript": "النص الوثائقي العربي الكامل مع وقفات ...",
  "playerA": {
    "number": "10",
    "name": "اسم الدور الأول (كلمة-كلمتان)",
    "zoneTitle": "عنوان منطقة الأول",
    "zoneSubtitle": "وصف قصير لمنطقة الأول (2-3 كلمات)",
    "splitLabel": "الاسم | 5 طرق"
  },
  "playerB": {
    "number": "7",
    "name": "اسم الدور الثاني (كلمة-كلمتان)",
    "zoneTitle": "عنوان منطقة الثاني",
    "zoneSubtitle": "وصف قصير لمنطقة الثاني (2-3 كلمات)",
    "splitLabel": "الاسم | رصاصة واحدة"
  },
  "scenes": [
    { "id": 1, "navTitle": "صدمة التبديل", "captionPrimary": "كابشن حاد 2-3 كلمات" },
    { "id": 2, "navTitle": "الانقسام العمودي", "captionPrimary": "كابشن 2-4 كلمات" },
    { "id": 3, "navTitle": "اختبار الطرف الثاني", "captionPrimary": "كابشن النصف الأول (2-3 كلمات)", "captionSecondary": "كابشن النصف الثاني (2-3 كلمات)" },
    { "id": 4, "navTitle": "اختبار الطرف الأول", "captionPrimary": "كابشن النصف الأول (2-3 كلمات)", "captionSecondary": "كابشن النصف الثاني (2-3 كلمات)" },
    { "id": 5, "navTitle": "الذروة المنقسمة", "captionPrimary": "" },
    { "id": 6, "navTitle": "الدقيقة 88:00", "captionPrimary": "السؤال الختامي" }
  ],
  "dilemma": {
    "clock": "88:00",
    "score": "0 - 1",
    "subtitle": "بقي دقيقتان فقط... من تُنزل؟",
    "question": "السؤال الختامي القصير (3-4 كلمات مع ...)"
  }
}`;

      let lastError: unknown;
      let lastStatus = 500;
      for (const apiKey of keysToTry) {
        const client = getServerStandardClient(apiKey);
        try {
          const response = await client.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: [{ role: 'user', parts: [{ text: systemPrompt }] }],
            config: {
              responseMimeType: 'application/json',
            },
          });
          const rawText = (response.text ?? '').trim();
          const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
          const parsed = JSON.parse(cleaned) as Record<string, unknown>;
          res.json({ ok: true, storyboard: parsed });
          return;
        } catch (err) {
          lastError = err;
          lastStatus = extractHttpStatus(err);
          console.warn(`[Producer/Episode] Failed with HTTP ${lastStatus}`);
        }
      }

      const message =
        lastError instanceof Error ? lastError.message : 'تعذر توليد سيناريو الحلقة من Gemini.';
      res.status(lastStatus).json({
        code: lastStatus === 429 ? 'PRODUCER/HTTP_429' : 'PRODUCER/SERVER_ERROR',
        error: message,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'تعذر توليد سيناريو الحلقة من Gemini.';
      res.status(500).json({ code: 'PRODUCER/SERVER_ERROR', error: message });
    }
  });

  app.post('/api/hq/agent-stage', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        stage?: string;
        systemInstruction?: string;
        prompt?: string;
        apiKeys?: string[] | string;
      };
      const keysToTry = resolveKeysToTry(body.apiKeys ?? req.headers['x-gemini-api-keys']);
      if (keysToTry.length === 0) {
        res.status(401).json({
          code: 'HQ/AUTH_INVALID',
          error: 'مفتاح Gemini API غير مهيأ على الخادم. يرجى التحقق من Settings > Secrets.',
        });
        return;
      }

      const stage = typeof body.stage === 'string' && body.stage.trim() ? body.stage.trim() : 'stage';
      const systemInstruction =
        typeof body.systemInstruction === 'string' ? body.systemInstruction.trim() : '';
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';

      if (!prompt) {
        res.status(400).json({
          code: 'HQ/EMPTY_PROMPT',
          error: 'بيانات المرحلة المطلوبة فارغة.',
        });
        return;
      }

      let lastError: unknown;
      let lastStatus = 502;
      const triedMaskedKeys: string[] = [];

      for (const apiKey of keysToTry) {
        const masked = maskApiKeySuffix(apiKey);
        if (!triedMaskedKeys.includes(masked)) triedMaskedKeys.push(masked);
        const client = getServerStandardClient(apiKey);

        try {
          const response = await client.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            config: {
              ...(systemInstruction ? { systemInstruction } : {}),
              responseMimeType: 'application/json',
            },
          });

          const rawText = (response.text ?? '').trim();
          if (!rawText) {
            throw new Error(`Empty JSON response from Gemini for stage "${stage}".`);
          }
          const cleaned = rawText
            .replace(/^```json\s*/i, '')
            .replace(/^```\s*/i, '')
            .replace(/```$/i, '')
            .trim();
          const parsed = JSON.parse(cleaned) as Record<string, unknown>;
          res.json({ ok: true, stage, data: parsed, keyUsed: masked });
          return;
        } catch (err) {
          lastError = err;
          lastStatus = extractHttpStatus(err);
          console.warn(`[MAYDAN HQ:${stage}] Key ${masked} failed with HTTP ${lastStatus}`);
          if (lastStatus === 401 || lastStatus === 403) {
            break;
          }
        }
      }

      const rawMsg =
        lastError instanceof Error ? lastError.message : 'تعذر تنفيذ مرحلة الموظف عبر Gemini API.';
      const friendlyMsg =
        lastStatus === 429
          ? 'تم بلوغ حد طلبات Gemini API (429). انتظر ثوانٍ ثم اضغط «إعادة محاولة هذه الخطوة».'
          : lastStatus === 401 || lastStatus === 403
            ? 'مفتاح Gemini API غير صالح أو يفتقد الصلاحية. تحقق من Settings > Secrets.'
            : rawMsg;

      res.status(lastStatus).json({
        code: `HQ/HTTP_${lastStatus}`,
        stage,
        triedKeys: triedMaskedKeys,
        error: friendlyMsg,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ غير متوقع في محرك MAYDAN HQ.';
      res.status(500).json({ code: 'HQ/SERVER_ERROR', error: message });
    }
  });

  app.post('/api/factory/script-to-board', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        rawScript?: string;
        pitchFormat?: string;
        pacingMode?: string;
        endingMode?: string;
        targetLang?: string;
        audioBase64?: string;
        mimeType?: string;
        apiKeys?: string[] | string;
      };
      const keysToTry = resolveKeysToTry(body.apiKeys ?? req.headers['x-gemini-api-keys']);
      if (keysToTry.length === 0) {
        res.status(401).json({
          ok: false,
          code: 'DIRECTOR/NO_SERVER_KEY',
          error: 'No Gemini API key configured on server.',
        });
        return;
      }

      const rawScript = typeof body.rawScript === 'string' ? body.rawScript.trim() : '';
      const hasAudio = typeof body.audioBase64 === 'string' && body.audioBase64.trim().length > 0;
      if (!rawScript && !hasAudio) {
        res.status(400).json({
          ok: false,
          code: 'DIRECTOR/EMPTY_INPUT',
          error: 'يرجى كتابة السكربت أو تسجيل التعليق الصوتي أولاً.',
        });
        return;
      }

      const pitchFormat = body.pitchFormat || '7v7';
      const pacingMode = body.pacingMode === 'luxury_calm' ? 'luxury_calm' : 'fast_shock';
      const endingMode = body.endingMode === 'debate_5050' ? 'debate_5050' : 'save_share';

      const validMoveIds = [
        'third_man_combination',
        'fullback_overlap',
        'central_channel_lock',
        'touchline_pressing_trap',
        'blind_side_ghost_run',
        'cover_shadow_escape',
        'morph_321_to_222',
        'rest_defense_4man_wall',
        'corner_near_post_flick',
        'kickoff_direct_diagonal',
        'throw_in_overload',
        'split_cb_buildup',
        'half_space_cutback',
        'inverted_winger_pin',
        'false9_drop_space_attack',
        'high_line_offside_trap',
        'counter_press_5sec',
        'diamond_rotation_121',
        'back_post_isolation',
        'switch_of_play_diagonal',
        'decoy_run_opening_lane',
        'flank_2v1_overload',
        'goalkeeper_plus_one',
        'box_midfield_superiority',
        'mid_block_compact_shift',
        'fast_vertical_counter_3v2',
        'wall_pass_give_and_go',
        'underlap_inside_channel',
        'free_kick_decoy_wall',
        'rest_defense_pivot_anchor',
        'pressing_cue_bad_backpass',
        'double_pivot_screen',
      ];

      const systemInstruction = `You are an elite tactical football Reels director & bilingual Arabic/English scriptwriter for a luxury Obsidian & Royal Gold 3D tactical studio.
Convert the user's single raw script (or audio voiceover) into a tight, flexible, high-retention 3D storyboard calibrated for ${pitchFormat}.

STRICT RULES:
1. NEVER force 5 generic filler scenes. Split naturally into 4 to 8 punchy visual beats matching the exact pacing (${pacingMode === 'fast_shock' ? '2.0s to 4.5s per beat, sharp cuts, pattern interrupt beat' : '2.8s to 5.5s per beat, smooth tactical breathing room'}). Target ~25-32s total when given a full 30s script.
2. Beat #1 (0-3s hook): Spoken hook must be punchy (ZERO "أهلاً بكم", ZERO greetings, ZERO AI clichés). Give Beat #1 onScreenTone="red" if exposing a mistake, or "gold" if revealing a weapon.
3. On-screen text MUST be ultra-short (2 to 4 words MAX) in both Arabic (onScreenTextAr) and natural football English (onScreenTextEn). In Arabic mode (onScreenTextAr, aboveLabel, phaseLabelAr), keep EVERY label strictly in Arabic — ZERO English words (no "REWIND", no "BLOCKED", no "· RW" / "· CB" suffixes).
4. NATURAL ARABIC ROLE NAMES & AI-VOICE-SAFE ARABIC (CRITICAL): In "voiceLineAr", "onScreenTextAr", "hookAr", "saveRule1Ar", "saveRule2Ar", and "debateAr", NEVER refer to players by their jersey numbers (FORBIDDEN: "لاعب 6", "رقم 9", "اللاعب 10", "#10"). Always refer to players naturally by their Arabic role names ("الحارس", "المدافع", "الوسط", "الجناح", "المهاجم"). Write clean spoken Arabic WITHOUT raw Latin acronyms (write "الخماسي" not "5v5", "الجناح الأيمن" not "RW", "الخيار الأول" not "A") and WITHOUT emojis.
5. Pick "moveId" strictly from this exact whitelist: ${validMoveIds.join(', ')}.
6. POSITION-LOCKED 3D CHOREOGRAPHY & STANDARD 1–11 NUMBERS (CRITICAL): For every beat, emit "actorTracks" (1-3 key movers), "spotlightIds" (1-2 key tokenIds to spotlight while dimming others), and "ballTrajectory" (with "control" curve point and "triggerNetRipple": true on shots!).
   - ${pitchFormat === '6v6' ? 'STRICT 6v6 RULE: NEVER emit "10" or CAM in 6v6! Always use 2 back-line defenders (4 = right defender, 5 = left defender) and ONLY these exact 6 numbers/tokenIds: "1" (GK, bottom center), "4" (RCB, right back line), "5" (LCB, left back line), "6" (CM, center midfield), "11" (LW, wide flank), "9" (ST, front/top).' : 'ALWAYS assign standard football position numbers "1" through "11" to actorTracks.label (1=GK, 2=RB, 3=LB, 4/5=CB, 6=DM/Pivot, 7=RW, 8=CM, 9=ST, 10=CAM, 11=LW). NEVER leave label blank, NEVER use letters/acronyms like "CB"/"ST", NEVER use numbers above 11.'}
   - Pitch coordinates: x in [0.08..0.92] (left=0.12, center=0.50, right=0.88), y in [0.08..0.92] (attacking goal top=0.05, midfield=0.50, own goal bottom=0.92).
   - STRICT POSITION LOCK: NEVER assign an attacker to RB/LB/CB! If the script mentions Messi / Yamal / Salah / RW -> tokenId="${pitchFormat === '6v6' ? 'LW' : 'RW'}" on flank. Vinícius / LW -> tokenId="LW" (x: 0.12..0.28). Haaland / Mbappé / ST -> tokenId="ST" (x: 0.42..0.58, y: 0.12..0.28). Hakimi / Trent / RB -> tokenId="${pitchFormat === '6v6' ? 'RCB' : 'RB'}". Van Dijk / CB -> tokenId="${pitchFormat === '6v6' ? 'RCB' : 'CB'}". Courtois / GK -> tokenId="GK" (x: 0.50, y: 0.82..0.91).
7. POV FREEZE CHOICES: If the script poses a decision / quiz / "A B C" / "تجميد" / "ماذا تفعل", populate "povChoices" on the freeze beat with 3 turf markers ({ key: "A"|"B"|"C", x, y, labelAr, labelEn, correct: boolean }).
8. Use restrained 3D camera zooms (cameraZoom between 0.94 and 1.18) and optional tactical markers (showCoverShadow, showHalfSpace, rewindEffect) ONLY where helpful.
9. Output Ending aligned with endingMode="${endingMode}": crisp Save/Share 2-line rule + sharp 50/50 tactical debate question in both AR and EN.

Return ONLY valid JSON matching this schema:
{
  "titleAr": "string",
  "titleEn": "string",
  "hookAr": "string",
  "hookEn": "string",
  "fullScriptEn": "string",
  "thumbnailHeadlineAr": "string",
  "thumbnailHeadlineEn": "string",
  "saveRule1Ar": "string",
  "saveRule2Ar": "string",
  "saveRule1En": "string",
  "saveRule2En": "string",
  "debateAr": "string",
  "debateEn": "string",
  "beats": [
    {
      "phaseLabelAr": "string",
      "phaseLabelEn": "string",
      "voiceLineAr": "clean AI-voice-safe spoken Arabic",
      "voiceLineEn": "native football English",
      "onScreenTextAr": "2-4 words",
      "onScreenTextEn": "2-4 words",
      "onScreenTone": "red" | "gold" | "emerald" | "white",
      "durationSec": 3.5,
      "moveId": "third_man_combination",
      "cameraZoom": 1.12,
      "cameraFocus": { "x": 0.65, "y": 0.28 },
      "showCoverShadow": false,
      "showHalfSpace": false,
      "rewindEffect": false,
      "sfxCue": "pass" | "whistle" | "whoosh" | "impact" | "none",
      "spotlightIds": ["RW"],
      "actorTracks": [
        {
          "tokenId": "RW",
          "team": "gold",
          "label": "10",
          "aboveLabel": "ميسي",
          "from": { "x": 0.84, "y": 0.36 },
          "to": { "x": 0.66, "y": 0.20 },
          "control": { "x": 0.78, "y": 0.24 },
          "arrowColor": "gold",
          "spotlight": true
        }
      ],
      "ballTrajectory": {
        "from": { "x": 0.66, "y": 0.20 },
        "to": { "x": 0.44, "y": 0.05 },
        "control": { "x": 0.48, "y": 0.16 },
        "loftZ": 0.02,
        "color": "gold",
        "triggerNetRipple": true
      },
      "povChoices": []
    }
  ]
}`;

      const parts: Array<{ text?: string; inlineData?: { data: string; mimeType: string } }> = [];
      if (hasAudio && body.audioBase64) {
        parts.push({
          inlineData: {
            data: body.audioBase64.trim(),
            mimeType: typeof body.mimeType === 'string' && body.mimeType ? body.mimeType : 'audio/webm',
          },
        });
      }
      parts.push({
        text: rawScript
          ? `Raw Script (${pitchFormat}, pacing=${pacingMode}, ending=${endingMode}):\n${rawScript}`
          : `Transcribe the attached football tactical audio note cleanly and turn it into a synchronized ${pitchFormat} storyboard.`,
      });

      const modelCandidates = ['gemini-4-hydrogen', 'gemini-4-neon'];
      let lastError: unknown;
      let lastStatus = 502;

      for (const apiKey of keysToTry) {
        const client = getServerStandardClient(apiKey);
        for (const modelName of modelCandidates) {
          try {
            const response = await client.models.generateContent({
              model: modelName,
              contents: [{ role: 'user', parts }],
              config: {
                systemInstruction,
                responseMimeType: 'application/json',
              },
            });
            const rawText = (response.text ?? '').trim();
            if (!rawText) {
              throw new Error('Empty JSON from Gemini script-to-board.');
            }
            const cleaned = rawText
              .replace(/^```json\s*/i, '')
              .replace(/^```\s*/i, '')
              .replace(/```$/i, '')
              .trim();
            const parsed = JSON.parse(cleaned) as Record<string, unknown>;
            res.json({ ok: true, modelUsed: modelName, storyboard: parsed });
            return;
          } catch (err) {
            lastError = err;
            lastStatus = extractHttpStatus(err);
            console.warn(`[Factory/ScriptToBoard] ${modelName} failed HTTP ${lastStatus}`);
            if (lastStatus === 401 || lastStatus === 403) break;
          }
        }
      }

      const rawMsg =
        lastError instanceof Error ? lastError.message : 'تعذر تحويل السكربت إلى لوحة 3D عبر Gemini.';
      res.status(lastStatus).json({
        ok: false,
        code: `DIRECTOR/HTTP_${lastStatus}`,
        error: rawMsg,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'حدث خطأ غير متوقع في محرك السكربت التكتيكي.';
      res.status(500).json({ ok: false, code: 'DIRECTOR/SERVER_ERROR', error: message });
    }
  });

  app.post('/api/human-motion/analyze-script', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        script?: string;
        durationSec?: number;
        language?: 'ar' | 'en';
        aspect?: '9:16' | '16:9';
        baselineConceptId?: string;
        apiKeys?: string[] | string;
      };
      const script = typeof body.script === 'string' ? body.script.trim() : '';
      if (!script) {
        res.status(400).json({ ok: false, code: 'DIRECTOR/EMPTY_SCRIPT', error: 'Football script is required.' });
        return;
      }

      const keysToTry = resolveKeysToTry(body.apiKeys ?? req.headers['x-gemini-api-keys']);
      if (keysToTry.length === 0) {
        res.status(401).json({
          ok: false,
          code: 'DIRECTOR/AUTH_MISSING',
          error: 'Gemini API key is not configured on the server.',
        });
        return;
      }

      const lang: 'ar' | 'en' = body.language === 'en' ? 'en' : 'ar';
      const durationSec = Math.max(6, Math.min(40, Number(body.durationSec) || 10));
      const aspect = body.aspect === '16:9' ? '16:9' : '9:16';

      const systemInstruction = `You are a UEFA Pro tactical football film director for the MAYDAN 3D simulation engine.
Analyze the provided football script honestly and map it strictly to one of these supported engine concepts:
- "winger-cut-inside-finish"
- "third-man-penetration"
- "fullback-overlap-cross"
- "pressing-trap-counter"
- "high-line-recovery"
- "one-two-wall-pass"
- "central-switch-and-shoot"
- "press-escape-231"

Rules:
1. Respect the requested duration (${durationSec}s), primary language (${lang}), and viewport (${aspect}).
2. Write clean spoken Arabic (no Latin tokens inside Arabic voice/caption fields) and sharp tactical English.
3. Produce 3 cohesive narrative beats (setup -> progression/transition -> finish). Keep on-screen captions concise (2-6 words).
4. If the script mentions unsupported free-mocap moves (headers, sliding tackles, bicycle kicks, goalkeeper dives), mention that honest limitation in uncertainties.`;

      const schema = {
        type: 'object',
        properties: {
          conceptId: {
            type: 'string',
            enum: [
              'winger-cut-inside-finish',
              'third-man-penetration',
              'fullback-overlap-cross',
              'pressing-trap-counter',
              'high-line-recovery',
              'one-two-wall-pass',
              'central-switch-and-shoot',
              'press-escape-231',
            ],
          },
          conceptLabelAr: { type: 'string' },
          conceptLabelEn: { type: 'string' },
          teachingObjectiveAr: { type: 'string' },
          teachingObjectiveEn: { type: 'string' },
          homeFormation: { type: 'string' },
          awayFormation: { type: 'string' },
          interpretationConfidence: {
            type: 'string',
            enum: ['high', 'moderate', 'conservative-fallback'],
          },
          uncertainties: {
            type: 'array',
            items: { type: 'string' },
          },
          beats: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                titleAr: { type: 'string' },
                titleEn: { type: 'string' },
                narrationAr: { type: 'string' },
                narrationEn: { type: 'string' },
                captionAr: { type: 'string' },
                captionEn: { type: 'string' },
                explanationAr: { type: 'string' },
                explanationEn: { type: 'string' },
              },
              required: [
                'titleAr',
                'titleEn',
                'narrationAr',
                'narrationEn',
                'captionAr',
                'captionEn',
                'explanationAr',
                'explanationEn',
              ],
            },
          },
        },
        required: [
          'conceptId',
          'conceptLabelAr',
          'conceptLabelEn',
          'teachingObjectiveAr',
          'teachingObjectiveEn',
          'homeFormation',
          'awayFormation',
          'interpretationConfidence',
          'uncertainties',
          'beats',
        ],
      };

      const userPrompt = `Script (${lang}, ${durationSec}s, ${aspect}, baseline=${body.baselineConceptId ?? 'auto'}):\n${script}`;
      const candidateModels = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;
      const activeModels = sharedModelCooldowns.filterAvailable(candidateModels);

      let lastError: unknown;
      let lastStatus = 502;
      for (const apiKey of keysToTry) {
        const client = getServerStandardClient(apiKey);
        for (const modelName of activeModels) {
          try {
            let rawText = '';
            if (modelName === 'gemini-4-hydrogen') {
              const interaction = await client.interactions.create({
                model: modelName,
                input: userPrompt,
                system_instruction: systemInstruction,
                store: false,
                response_format: {
                  type: 'text',
                  mime_type: 'application/json',
                  schema,
                },
              });
              rawText = (interaction.output_text ?? '').trim();
            } else {
              const response = await client.models.generateContent({
                model: modelName,
                contents: [
                  {
                    role: 'user',
                    parts: [
                      {
                        text: `${userPrompt}\n\nReturn JSON matching keys: conceptId, conceptLabelAr, conceptLabelEn, teachingObjectiveAr, teachingObjectiveEn, homeFormation, awayFormation, interpretationConfidence, uncertainties, beats[].`,
                      },
                    ],
                  },
                ],
                config: {
                  systemInstruction,
                  responseMimeType: 'application/json',
                  thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                },
              });
              rawText = (response.text ?? '').trim();
            }
            if (!rawText) {
              throw new Error(`Empty JSON output from ${modelName}.`);
            }
            const cleaned = rawText
              .replace(/^```json\s*/i, '')
              .replace(/^```\s*/i, '')
              .replace(/```$/i, '')
              .trim();
            const analysis = JSON.parse(cleaned) as Record<string, unknown>;
            sharedModelCooldowns.clear(modelName);
            res.json({ ok: true, modelUsed: modelName, analysis });
            return;
          } catch (err) {
            lastError = err;
            lastStatus = extractHttpStatus(err);
            if (lastStatus === 429) {
              sharedModelCooldowns.markCooldown(modelName, 5 * 60 * 1000);
              continue;
            }
            if (lastStatus === 401 || lastStatus === 403) break;
          }
        }
      }

      if (lastStatus === 429 || activeModels.length === 0) {
        res.status(200).json({
          ok: false,
          fallbackUsed: true,
          code: 'DIRECTOR/HTTP_429',
          note: 'Deterministic Football Intelligence active (AI rate limit reached).',
        });
        return;
      }

      const rawMsg =
        lastError instanceof Error ? lastError.message : 'Unable to analyze football script via Gemini.';
      res.status(lastStatus).json({
        ok: false,
        code: `DIRECTOR/HTTP_${lastStatus}`,
        error: rawMsg,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unexpected server error in football script analyzer.';
      res.status(500).json({ ok: false, code: 'DIRECTOR/SERVER_ERROR', error: message });
    }
  });

  // Never let unknown /api/* requests fall through to SPA index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({
      ok: false,
      code: 'API/NOT_FOUND',
      error: 'API route not found.',
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MAYDAN Studio server running on http://localhost:${PORT}`);
  });
}

if (process.env.VITEST !== 'true') {
  void startServer();
}
