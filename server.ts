import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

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
  const userKeys: string[] = [];
  const seen = new Set<string>();

  if (Array.isArray(userApiKeys)) {
    for (const item of userApiKeys) {
      if (typeof item === 'string') {
        for (const part of item.split(/[\r\n,;]+/)) {
          const trimmed = part.trim();
          if (trimmed.length > 0 && !seen.has(trimmed)) {
            seen.add(trimmed);
            userKeys.push(trimmed);
          }
        }
      }
    }
  } else if (typeof userApiKeys === 'string') {
    for (const part of userApiKeys.split(/[\r\n,;]+/)) {
      const trimmed = part.trim();
      if (trimmed.length > 0 && !seen.has(trimmed)) {
        seen.add(trimmed);
        userKeys.push(trimmed);
      }
    }
  }

  // Use optional user-supplied keys first when provided; otherwise use server process.env.GEMINI_API_KEY
  if (userKeys.length > 0) {
    return userKeys;
  }

  return fallbackEnvKey ? [fallbackEnvKey] : [];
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

const ALLOWED_TTS_VOICES = new Set(['Fenrir', 'Charon', 'Orus', 'Puck']);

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
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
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
      if (parsed.protocol !== 'https:' || !ALLOWED_PLAYER_IMAGE_HOSTS.has(parsed.hostname)) {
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
        });
        if (!upstream.ok) {
          res.status(upstream.status).json({ error: `Upstream HTTP ${upstream.status}` });
          return;
        }
        const contentType = upstream.headers.get('content-type') || 'image/png';
        if (!contentType.toLowerCase().startsWith('image/')) {
          res.status(415).json({ error: 'Upstream response is not an image.' });
          return;
        }
        const arrayBuf = await upstream.arrayBuffer();
        if (arrayBuf.byteLength > 6 * 1024 * 1024) {
          res.status(413).json({ error: 'Image exceeds 6MB limit.' });
          return;
        }
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.send(Buffer.from(arrayBuf));
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to proxy player image.';
      res.status(502).json({ error: msg });
    }
  });

  const maydanTtsModelCooldownUntilMs = new Map<string, number>();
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

      const scriptText = typeof body.script === 'string' ? body.script.trim() : '';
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

      const requestedVoice =
        typeof body.voiceName === 'string' && ALLOWED_TTS_VOICES.has(body.voiceName.trim())
          ? body.voiceName.trim()
          : 'Fenrir';
      const requestedPace: 'natural' | 'energetic' =
        body.pace === 'energetic' ? 'energetic' : 'natural';

      const cacheKey = `v3::${requestedLang}::${requestedVoice}::${scriptText}`;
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

      const analystStyleInstruction =
        requestedLang === 'en'
          ? 'Read the following football tactical script straight through in crisp, confident, natural English like a sharp modern football analyst delivering an Instagram Reel — punchy cadence, zero robotic pauses, slight natural breath between sentences:'
          : 'اقرأ النص التالي كاملاً بشكل متصل باللهجة العربية المحكية الطبيعية بنبرة محلل كرة قدم واثق وهادئ وواضح، بسرعة طبيعية متماسكة بدون استعجال ومع وقفة خفيفة طبيعية بين كل فقرة وأخرى:';
      const wrappedPrompt = `${analystStyleInstruction}\n\n${scriptText}`;

      const nowMs = Date.now();
      const allModels = [
        'gemini-3.8-flash-lite-tts',
        'gemini-3.8-flash-tts',
        'gemini-2.5-flash-preview-tts',
      ];
      const activeModels = allModels.filter(
        (m) => (maydanTtsModelCooldownUntilMs.get(m) ?? 0) <= nowMs
      );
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
          const voiceForModel = isV38 && requestedVoice === 'Orus' ? 'Charon' : requestedVoice;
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
              maydanTtsModelCooldownUntilMs.delete(modelName);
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
                maydanTtsModelCooldownUntilMs.set(modelName, Date.now() + 15 * 60 * 1000);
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

      const text = typeof body.text === 'string' ? body.text.trim() : '';
      const style = typeof body.style === 'string' ? body.style.trim() : '';
      const requestedVoice =
        typeof body.voiceName === 'string' && ALLOWED_TTS_VOICES.has(body.voiceName.trim())
          ? body.voiceName.trim()
          : 'Charon';
      const requestedModel =
        typeof body.model === 'string' && body.model.trim()
          ? body.model.trim()
          : 'gemini-3.8-flash-lite-tts';

      if (!text) {
        res.status(400).json({
          code: 'TTS/EMPTY_TEXT',
          error: 'النص المطلوب تحويله إلى صوت فارغ.',
        });
        return;
      }

      const modelsToTry =
        requestedModel === 'gemini-3.8-flash-lite-tts'
          ? ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', 'gemini-2.5-flash-preview-tts']
          : [
              requestedModel,
              'gemini-3.8-flash-lite-tts',
              'gemini-3.8-flash-tts',
              'gemini-2.5-flash-preview-tts',
            ];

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
          const voiceForModel = isV38 && requestedVoice === 'Orus' ? 'Charon' : requestedVoice;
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
              break outerLoop;
            }
          } catch (err) {
            lastError = err;
            lastStatus = extractHttpStatus(err);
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
      const body = (req.body ?? {}) as GeminiJsonBody;
      const headerKeys = req.headers['x-gemini-api-keys'];
      const keysToTry = resolveKeysToTry(body.apiKeys ?? headerKeys);

      if (keysToTry.length === 0) {
        res.status(401).json({
          code: 'AI/AUTH_INVALID',
          error: 'مفتاح Gemini غير مهيأ على الخادم.',
        });
        return;
      }

      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      if (!prompt) {
        res.status(400).json({ code: 'AI/EMPTY_PROMPT', error: 'النص المطلوب فارغ.' });
        return;
      }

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

      for (const apiKey of keysToTry) {
        const masked = maskApiKeySuffix(apiKey);
        triedMaskedKeys.push(masked);
        const client = getServerStandardClient(apiKey);

        try {
          const response = await client.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: { parts },
            config: {
              responseMimeType: 'application/json',
            },
          });

          const textOut = response.text ?? '';
          res.json({ ok: true, jsonText: textOut, keyUsed: masked });
          return;
        } catch (err) {
          lastError = err;
          lastStatus = extractHttpStatus(err);
          console.warn(`[AI/JSON] Key ${masked} failed with HTTP ${lastStatus}`);
        }
      }

      const message = lastError instanceof Error ? lastError.message : 'تعذر توليد البيانات من Gemini.';
      const keysSummary = triedMaskedKeys.join(', ');
      res.status(lastStatus).json({
        code: lastStatus === 429 ? 'AI/HTTP_429' : 'AI/SERVER_ERROR',
        triedKeys: triedMaskedKeys,
        error: `[المفاتيح المجربة: ${keysSummary}] ${message}`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر توليد البيانات من Gemini.';
      res.status(500).json({ code: 'AI/SERVER_ERROR', error: message });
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
- يجب ربط المقارنة بطرفين أو دورين تكتيكيين (playerA و playerB) لكل منهما رقم قميص قصير (1-2 رقم مثل "10" و"7" أو "6" و"9") واسم دور مختصر (كلمة أو كلمتان).
- يجب أن تكون جميع الكابشنات قصيرة جداً وحادة (2 إلى 4 كلمات كحد أقصى) لتناسب حدود أمان إنستغرام ريلز.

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
    console.log(`TACTIX Studio server running on http://localhost:${PORT}`);
  });
}

if (process.env.VITEST !== 'true') {
  void startServer();
}
