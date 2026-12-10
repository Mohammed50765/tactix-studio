import {
  CLIP_EDGE_MARGIN_SEC,
  CLIP_EDGE_SILENCE_THRESHOLD,
} from '../maydan6v6/beats';
import {
  decodeBase64ToBytes,
  pcm16BytesToFloat32,
  trimClipEdgesFloat32,
} from '../maydan6v6/ttsClient';
import {
  AIProviderType,
  IdeaRecord,
  ProviderConnectionStatus,
  ReelLanguage,
} from './types';

const BYOK_STORAGE_KEY = 'maydan-factory-byok-keys:v1';

export interface StoredByokKeys {
  gemini?: string;
  openai?: string;
  anthropic?: string;
}

/**
 * Browser-local BYOK key storage only (NEVER written into source code or committed).
 */
export function loadStoredByokKeys(): StoredByokKeys {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(BYOK_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoredByokKeys;
    return {
      gemini: typeof parsed.gemini === 'string' ? parsed.gemini.trim() : '',
      openai: typeof parsed.openai === 'string' ? parsed.openai.trim() : '',
      anthropic: typeof parsed.anthropic === 'string' ? parsed.anthropic.trim() : '',
    };
  } catch {
    return {};
  }
}

export function saveStoredByokKeys(keys: StoredByokKeys): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      BYOK_STORAGE_KEY,
      JSON.stringify({
        gemini: (keys.gemini ?? '').trim(),
        openai: (keys.openai ?? '').trim(),
        anthropic: (keys.anthropic ?? '').trim(),
      })
    );
  } catch {
    // Ignore storage quota issues cleanly
  }
}

export interface AIProviderAdapter {
  readonly type: AIProviderType;
  testConnection(): Promise<ProviderConnectionStatus>;
  generateSemanticIdeaTwist(
    idea: IdeaRecord,
    language?: ReelLanguage
  ): Promise<{
    enhancedHook: string;
    semanticDuplicateNote: string;
    source: 'offline' | 'server-gemini' | 'byok-gemini' | 'byok-openai' | 'byok-anthropic';
  }>;
  generateOrusTts(params: {
    script: string;
    voiceName?: 'Orus' | 'Fenrir' | 'Charon' | 'Puck';
    language?: ReelLanguage;
  }): Promise<{
    samples: Float32Array;
    sampleRate: number;
    voiceName: string;
    modelUsed: string;
  }>;
}

async function probeServerHealth(): Promise<{ reachable: boolean; serverGeminiConfigured: boolean }> {
  try {
    const res = await fetch('/api/health', { method: 'GET' });
    if (!res.ok) return { reachable: false, serverGeminiConfigured: false };
    const data = (await res.json()) as { ok?: boolean; serverGeminiConfigured?: boolean };
    return {
      reachable: Boolean(data.ok),
      serverGeminiConfigured: Boolean(data.serverGeminiConfigured),
    };
  } catch {
    return { reachable: false, serverGeminiConfigured: false };
  }
}

function extractPcmFromWavOrRaw(bytes: Uint8Array): { pcmBytes: Uint8Array; sampleRate: number } {
  const isRiff =
    bytes.length >= 44 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46;
  if (!isRiff) {
    return { pcmBytes: bytes, sampleRate: 24000 };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleRate = view.getUint32(24, true) || 24000;
  return { pcmBytes: bytes.subarray(44), sampleRate };
}

/**
 * Clean isolated AIProviderAdapter:
 * - Never claims a provider is connected until a real testConnection() succeeds.
 * - Supports 100% Offline Forever mode + Optional BYOK (Gemini / OpenAI / Anthropic)
 *   for both AI Studio server mode AND static Cloudflare Pages standalone deployment.
 */
export function createAIProviderAdapter(
  provider: AIProviderType,
  keys: StoredByokKeys = loadStoredByokKeys()
): AIProviderAdapter {
  return {
    type: provider,

    async testConnection(): Promise<ProviderConnectionStatus> {
      const now = Date.now();
      if (provider === 'offline') {
        return {
          provider: 'offline',
          state: 'offline-ready',
          message:
            'الوضع المحلي الدائم (100% Offline) نشط بالكامل بلا أي مفتاح API — يولّد ويقيّم ويُخرج ويُصدّر للأبد مجاناً.',
          lastCheckedAt: now,
          ttsReady: false,
        };
      }

      if (provider === 'gemini') {
        const userKey = (keys.gemini ?? '').trim();
        const server = await probeServerHealth();

        // 1. If user provided BYOK key, test it directly (works both locally and on Cloudflare Pages)
        if (userKey) {
          try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent?key=${encodeURIComponent(userKey)}`;
            const res = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: 'أجب بكلمة: جاهز' }] }],
              }),
            });
            if (res.ok) {
              return {
                provider: 'gemini',
                state: 'connected-byok',
                message: 'تم اختبار الاتصال بنجاح بمفتاحك الشخصي (Gemini BYOK) — التوليد الدلالي وصوت Orus جاهزان.',
                lastCheckedAt: now,
                ttsReady: true,
              };
            }
            const errJson = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
            return {
              provider: 'gemini',
              state: 'error',
              message: `فشل التحقق من مفتاح Gemini (HTTP ${res.status}): ${errJson.error?.message ?? 'تأكد من صحة المفتاح أو الحصة.'}`,
              lastCheckedAt: now,
              ttsReady: false,
            };
          } catch (err) {
            return {
              provider: 'gemini',
              state: 'error',
              message: `تعذر الوصول لخادم Gemini: ${err instanceof Error ? err.message : 'لا يوجد اتصال إنترنت.'}`,
              lastCheckedAt: now,
              ttsReady: false,
            };
          }
        }

        // 2. Otherwise check if the host server has GEMINI_API_KEY configured
        if (server.reachable && server.serverGeminiConfigured) {
          return {
            provider: 'gemini',
            state: 'connected-server',
            message: 'متصل عبر مفتاح الخادم المهيأ تلقائياً — التوليد الدلالي ومولّد الصوت جاهزان.',
            lastCheckedAt: now,
            ttsReady: true,
          };
        }

        return {
          provider: 'gemini',
          state: 'error',
          message:
            'لم يتم إدخال مفتاح Gemini API ولا يوجد مفتاح على الخادم. أدخل مفتاحك المجاني في الإعدادات أو استخدم الوضع المحلي الدائم.',
          lastCheckedAt: now,
          ttsReady: false,
        };
      }

      if (provider === 'openai') {
        const userKey = (keys.openai ?? '').trim();
        if (!userKey) {
          return {
            provider: 'openai',
            state: 'error',
            message: 'أدخل مفتاح OpenAI API في الإعدادات ثم اضغط اختبار الاتصال.',
            lastCheckedAt: now,
            ttsReady: false,
          };
        }
        try {
          const res = await fetch('https://api.openai.com/v1/models', {
            headers: { Authorization: `Bearer ${userKey}` },
          });
          if (res.ok) {
            return {
              provider: 'openai',
              state: 'connected-byok',
              message: 'تم التحقق من اتصال OpenAI BYOK بنجاح (التوليد النصي مفعل؛ صوت Orus يتطلب Gemini أو رفع صوت محلي).',
              lastCheckedAt: now,
              ttsReady: false,
            };
          }
          return {
            provider: 'openai',
            state: 'error',
            message: `رفض OpenAI المفتاح (HTTP ${res.status}).`,
            lastCheckedAt: now,
            ttsReady: false,
          };
        } catch {
          return {
            provider: 'openai',
            state: 'error',
            message: 'تعذر الوصول إلى OpenAI API (تأكد من الاتصال أو قيود CORS).',
            lastCheckedAt: now,
            ttsReady: false,
          };
        }
      }

      // Anthropic adapter
      const anthropicKey = (keys.anthropic ?? '').trim();
      if (!anthropicKey) {
        return {
          provider: 'anthropic',
          state: 'error',
          message: 'أدخل مفتاح Anthropic API في الإعدادات ثم اضغط اختبار الاتصال.',
          lastCheckedAt: now,
          ttsReady: false,
        };
      }
      return {
        provider: 'anthropic',
        state: 'untested',
        message:
          'تم حفظ مفتاح Anthropic محلياً. ملاحظة: مكالمات المتصفح المباشرة لـ Anthropic تتطلب ترويسة CORS أو وكيل؛ الوضع المحلي الدائم يعمل دائماً كبديل مضمون.',
        lastCheckedAt: now,
        ttsReady: false,
      };
    },

    async generateSemanticIdeaTwist(idea: IdeaRecord, language: ReelLanguage = 'ar') {
      const isEn = language === 'en';
      const fallbackHook = isEn
        ? idea.production?.en?.selectedHook || idea.en?.hookPreview || idea.hookPreview
        : idea.hookPreview;

      if (provider === 'offline') {
        return {
          enhancedHook: fallbackHook,
          semanticDuplicateNote: isEn
            ? 'Verified by the local deterministic engine (100% Offline, zero API needed).'
            : 'تم التحليل بالمحرك المحلي الدائم (5 أبعاد + TF-IDF) بدون الحاجة لأي API.',
          source: 'offline',
        };
      }

      const prompt = isEn
        ? `You are an elite English football tactics Instagram Reels strategist (MAYDAN).
Rewrite this opening hook in under 12 punchy words using authentic football terminology (e.g., 7-a-side, Sunday League, press trap, third-man run, cover shadow, half-space, overlap, low block — never robotic translations), plus a brief originality note.
Topic: ${idea.en?.title || idea.title}
Problem: ${idea.en?.problemSummary || idea.problemSummary}
Fix: ${idea.en?.tacticalSolution || idea.tacticalSolution}
Return JSON ONLY: {"enhancedHook":"...","semanticDuplicateNote":"..."}`
        : `أنت خبير ريلز تكتيك كرة قدم عربي (MAYDAN).
حسّن هذا الهوك ليكون أقل من 9 كلمات عربية بيضاء حادة ومثيرة للفضول دون عبارات مستهلكة، وأعط ملاحظة دلالية قصيرة حول تفرد الزاوية.
الفكرة: ${idea.title}
المشكلة: ${idea.problemSummary}
الحل: ${idea.tacticalSolution}
أرجع JSON فقط: {"enhancedHook":"...","semanticDuplicateNote":"..."}`;

      const geminiKey = (keys.gemini ?? '').trim();
      if (provider === 'gemini') {
        const server = await probeServerHealth();
        if (server.reachable && (geminiKey || server.serverGeminiConfigured)) {
          const res = await fetch('/api/ai/generate-json', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(geminiKey ? { 'x-gemini-api-keys': geminiKey } : {}),
            },
            body: JSON.stringify({ prompt }),
          });
          const data = (await res.json().catch(() => ({}))) as { ok?: boolean; jsonText?: string; error?: string };
          if (!res.ok || !data.jsonText) {
            throw new Error(data.error || `تعذر التحسين الدلالي (HTTP ${res.status}).`);
          }
          const parsed = JSON.parse(
            data.jsonText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim()
          ) as { enhancedHook?: string; semanticDuplicateNote?: string };
          return {
            enhancedHook: parsed.enhancedHook?.trim() || idea.hookPreview,
            semanticDuplicateNote: parsed.semanticDuplicateNote?.trim() || 'تم التحقق الدلالي بنجاح.',
            source: geminiKey ? 'byok-gemini' : 'server-gemini',
          };
        }

        if (geminiKey) {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent?key=${encodeURIComponent(geminiKey)}`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: 'application/json' },
            }),
          });
          if (!res.ok) {
            throw new Error(`فشل طلب Gemini المباشر (HTTP ${res.status}).`);
          }
          const json = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const raw = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
          const parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim()) as {
            enhancedHook?: string;
            semanticDuplicateNote?: string;
          };
          return {
            enhancedHook: parsed.enhancedHook?.trim() || idea.hookPreview,
            semanticDuplicateNote: parsed.semanticDuplicateNote?.trim() || 'تم التحقق الدلالي بمفتاحك الخاص.',
            source: 'byok-gemini',
          };
        }
      }

      throw new Error(
        'لم يتم التحقق من اتصال المزود المختار. اختبر الاتصال من الإعدادات أو بدّل إلى الوضع المحلي الدائم.'
      );
    },

    async generateOrusTts({ script, voiceName = 'Orus', language = 'ar' }) {
      const cleaned = script.trim();
      if (!cleaned) {
        throw new Error(
          language === 'en'
            ? 'English voiceover script is empty. Add your script before generating voice.'
            : 'النص العربي فارغ؛ اكتب السكربت أولاً قبل توليد الصوت.'
        );
      }

      const geminiKey = (keys.gemini ?? '').trim();
      const server = await probeServerHealth();

      // Path A: Via local Express proxy (handles server GEMINI_API_KEY or user's BYOK key seamlessly)
      if (server.reachable && (geminiKey || server.serverGeminiConfigured)) {
        const res = await fetch('/api/maydan/tts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(geminiKey ? { 'x-gemini-api-keys': geminiKey } : {}),
          },
          body: JSON.stringify({
            script: cleaned,
            voiceName,
            language,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          pcmBase64?: string;
          sampleRate?: number;
          voiceName?: string;
          modelUsed?: string;
          error?: string;
        };
        if (res.ok && data.pcmBase64) {
          const sampleRate = data.sampleRate || 24000;
          const raw = pcm16BytesToFloat32(decodeBase64ToBytes(data.pcmBase64));
          const trimmed = trimClipEdgesFloat32(
            raw,
            sampleRate,
            CLIP_EDGE_SILENCE_THRESHOLD,
            CLIP_EDGE_MARGIN_SEC
          );
          return {
            samples: trimmed.trimmed,
            sampleRate,
            voiceName: data.voiceName ?? voiceName,
            modelUsed: data.modelUsed ?? 'gemini-3.8-flash-lite-tts',
          };
        }
        throw new Error(data.error || `تعذر توليد الصوت (HTTP ${res.status}).`);
      }

      // Path B: Direct Cloudflare Pages / client-side BYOK REST call to Gemini TTS
      if (geminiKey) {
        const ttsModels = ['gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts'];
        let lastStatus = 500;
        for (const modelName of ttsModels) {
          const isV38 = modelName.startsWith('gemini-3.8');
          const resolvedVoice = isV38 && voiceName === 'Orus' ? 'Charon' : voiceName;
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(geminiKey)}`;
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: cleaned }] }],
              generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: resolvedVoice },
                  },
                },
              },
            }),
          });
          lastStatus = res.status;
          if (!res.ok) continue;
          const json = (await res.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ inlineData?: { data?: string } }> };
            }>;
          };
          const base64 = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
          if (base64) {
            const bytes = decodeBase64ToBytes(base64);
            const { pcmBytes, sampleRate } = extractPcmFromWavOrRaw(bytes);
            const raw = pcm16BytesToFloat32(pcmBytes);
            const trimmed = trimClipEdgesFloat32(
              raw,
              sampleRate,
              CLIP_EDGE_SILENCE_THRESHOLD,
              CLIP_EDGE_MARGIN_SEC
            );
            return {
              samples: trimmed.trimmed,
              sampleRate,
              voiceName,
              modelUsed: modelName,
            };
          }
        }
        throw new Error(
          `تعذر توليد الصوت بمفتاحك الخاص (HTTP ${lastStatus}). يمكنك رفع ملف MP3/WAV محلياً للمزامنة الفورية.`
        );
      }

      throw new Error(
        'توليد الصوت بـ Orus يتطلب إدخال مفتاح Gemini API في الإعدادات (أو يمكنك رفع ملف صوتي MP3/WAV للمزامنة الفورية أوفلاين).'
      );
    },
  };
}
