import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

const defaultServerApiKey = (process.env.GEMINI_API_KEY ?? '').trim();

export function maskApiKeySuffix(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '...NONE';
  const suffix = trimmed.slice(-4);
  return `...${suffix}`;
}

export function resolveKeysToTry(userApiKeys?: unknown, fallbackEnvKey = defaultServerApiKey): string[] {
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

  // Strictly prioritize user-supplied apiKeys FIRST; ONLY fall back to process.env.GEMINI_API_KEY if no user keys were provided
  if (userKeys.length > 0) {
    return userKeys;
  }

  return fallbackEnvKey ? [fallbackEnvKey] : [];
}

function createServerStandardClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function createServerTtsClient(apiKey: string): GoogleGenAI {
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

function ensureWavBuffer(rawBuffer: Buffer, mimeType?: string): Buffer {
  const isRiff =
    rawBuffer.length >= 12 &&
    rawBuffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    rawBuffer.subarray(8, 12).toString('ascii') === 'WAVE';
  if (isRiff) {
    return rawBuffer;
  }
  const rateMatch = mimeType?.match(/rate=(\d+)/i);
  const sampleRate = rateMatch?.[1] ? Number(rateMatch[1]) : 24000;
  return pcmToWav(rawBuffer, Number.isFinite(sampleRate) ? sampleRate : 24000, 1, 16);
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      serverGeminiConfigured: Boolean(defaultServerApiKey),
    });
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
      const voiceName = typeof body.voiceName === 'string' && body.voiceName ? body.voiceName : 'Charon';
      const requestedModel =
        typeof body.model === 'string' && body.model.trim()
          ? body.model.trim()
          : 'gemini-2.5-flash-preview-tts';

      if (!text) {
        res.status(400).json({
          code: 'TTS/EMPTY_TEXT',
          error: 'النص المطلوب تحويله إلى صوت فارغ.',
        });
        return;
      }

      const modelsToTry =
        requestedModel === 'gemini-2.5-flash-preview-tts'
          ? ['gemini-2.5-flash-preview-tts', 'gemini-3.8-flash-lite-tts']
          : [requestedModel, 'gemini-2.5-flash-preview-tts'];

      let audioBase64: string | undefined;
      let audioMime: string | undefined;
      let usedKeyMask = '';
      let lastError: unknown;
      let lastStatus = 502;
      const triedMaskedKeys: string[] = [];

      // Rotate across user-supplied keys FIRST (and across TTS models for each key on HTTP 429)
      outerLoop: for (const apiKey of keysToTry) {
        const masked = maskApiKeySuffix(apiKey);
        if (!triedMaskedKeys.includes(masked)) {
          triedMaskedKeys.push(masked);
        }
        const client = createServerTtsClient(apiKey);

        for (const modelName of modelsToTry) {
          try {
            const response = await client.models.generateContent({
              model: modelName,
              contents: [{ role: 'user', parts: [{ text }] }],
              config: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName },
                  },
                },
              },
            });

            const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
            if (inlineData?.data) {
              audioBase64 = inlineData.data;
              audioMime = inlineData.mimeType;
              usedKeyMask = masked;
              break outerLoop;
            }
          } catch (err) {
            lastError = err;
            lastStatus = extractHttpStatus(err);
            console.warn(
              `[TTS] Key ${masked} failed on model ${modelName} with HTTP ${lastStatus}`
            );
            // If non-429 auth error on this key, still try next key if user supplied multiple keys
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
      const wav = ensureWavBuffer(raw, audioMime);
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
        const client = createServerStandardClient(apiKey);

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
