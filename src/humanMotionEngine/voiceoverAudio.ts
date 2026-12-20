import type { TacticalSceneGraph } from './director/sceneGraph';

export type AiVoiceName = 'Orus' | 'Puck' | 'Charon';

export interface AiVoiceOption {
  id: AiVoiceName;
  labelAr: string;
  labelEn: string;
  recommended?: boolean;
}

export const AI_VOICE_OPTIONS: readonly AiVoiceOption[] = [
  {
    id: 'Orus',
    labelAr: 'أوروس — دافئ ومريح ★',
    labelEn: 'Orus — Warm Analyst ★',
    recommended: true,
  },
  {
    id: 'Puck',
    labelAr: 'باك — حماسي وحيوي',
    labelEn: 'Puck — Energetic & Lively',
  },
  {
    id: 'Charon',
    labelAr: 'كارون — وثائقي عميق',
    labelEn: 'Charon — Deep Documentary',
  },
] as const;

export const DEFAULT_AI_VOICE_NAME: AiVoiceName = 'Orus';

export const DEFAULT_ARABIC_REEL_VOICE_STYLE_PROMPT =
  'اقرأ النص العربي التالي بأسلوب محلل كرة قدم عصري قريب من الجمهور بصوت دافئ، مريح للأذن، وحيوي جداً — ممنوع تماماً القراءة على نبرة واحدة ثابتة أو أسلوب إخباري آلي! نوّع طبقة الصوت والإيقاع بوضوح مع المعنى: ابدأ الهوك بنبرة حادة ومشدودة تشد الانتباه فوراً، توقف لثانية خفيفة واهدأ بنبرة تحليلية ذكية عند جملة (وقّف ثانية)، ارفع الحماس تدريجياً مع حركة الجناح والتمريرة والهدف بنبرة انتصار واضحة، واختم السؤال الأخير بنبرة حوارية ودّية تحفّز المشاهد على الرد. نطق طبيعي سلس باللهجة البيضاء المفهومة بدون تكلّف وبدون سكتات ميتة.';

export interface TtsRequestPayload {
  script: string;
  voiceName: AiVoiceName;
  pace: 'slow' | 'natural' | 'fast';
  language: 'ar' | 'en';
  voiceStylePrompt?: string;
}

/**
 * Builds the exact JSON payload expected by `POST /api/maydan/tts`.
 */
export function buildTtsRequestPayload(params: {
  script: string;
  voiceName?: AiVoiceName;
  language?: 'ar' | 'en';
  pace?: 'slow' | 'natural' | 'fast';
  voiceStylePrompt?: string;
}): TtsRequestPayload {
  const language = params.language ?? 'ar';
  const voiceName = params.voiceName ?? DEFAULT_AI_VOICE_NAME;
  const pace = params.pace ?? 'natural';
  const stylePrompt =
    params.voiceStylePrompt !== undefined
      ? params.voiceStylePrompt.trim()
      : language === 'ar'
        ? DEFAULT_ARABIC_REEL_VOICE_STYLE_PROMPT
        : '';

  const payload: TtsRequestPayload = {
    script: params.script.trim(),
    voiceName,
    pace,
    language,
  };
  if (stylePrompt) {
    payload.voiceStylePrompt = stylePrompt;
  }
  return payload;
}

/**
 * Joins an episode's ordered beats into a single cohesive narration script.
 */
export function extractEpisodeVoiceoverScript(
  graph: TacticalSceneGraph | null | undefined,
  preferredLang?: 'ar' | 'en'
): string {
  if (!graph || graph.beats.length === 0) return '';
  const lang = preferredLang ?? graph.language;
  return [...graph.beats]
    .sort((a, b) => a.order - b.order)
    .map((beat) => (lang === 'ar' ? beat.narrationAr : beat.narrationEn).trim())
    .filter(Boolean)
    .join(' ');
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  if (!clean) return new Uint8Array(0);
  if (typeof atob === 'function') {
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  // Node.js fallback for unit testing without DOM globals
  const buf = Buffer.from(clean, 'base64');
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

/**
 * Pure decoder: converts base64-encoded 16-bit little-endian mono PCM into normalized Float32 samples [-1, 1].
 * Safe to run in Node tests and browsers without requiring AudioContext.
 */
export function decodePcm16MonoBase64ToFloat32(pcmBase64: string): Float32Array {
  const bytes = decodeBase64ToBytes(pcmBase64);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  if (sampleCount === 0) return new Float32Array(0);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const s = view.getInt16(i * 2, true);
    out[i] = Math.max(-1, Math.min(1, s / 32768));
  }
  return out;
}

/**
 * Decodes base64 16-bit mono PCM returned by `/api/maydan/tts` into a Web Audio `AudioBuffer`.
 */
export function createAudioBufferFromPcm16Base64(
  pcmBase64: string,
  sampleRate = 24000
): AudioBuffer | null {
  const floatData = decodePcm16MonoBase64ToFloat32(pcmBase64);
  if (floatData.length === 0) return null;
  const safeRate = Number.isFinite(sampleRate) && sampleRate >= 8000 ? Math.round(sampleRate) : 24000;

  if (typeof OfflineAudioContext !== 'undefined') {
    const offline = new OfflineAudioContext(1, floatData.length, safeRate);
    const buf = offline.createBuffer(1, floatData.length, safeRate);
    buf.getChannelData(0).set(floatData);
    return buf;
  }
  if (typeof AudioContext !== 'undefined') {
    const ctx = new AudioContext({ sampleRate: safeRate });
    const buf = ctx.createBuffer(1, floatData.length, safeRate);
    buf.getChannelData(0).set(floatData);
    void ctx.close();
    return buf;
  }
  return null;
}

/**
 * Decodes a user-uploaded `.mp3` / `.wav` / `.m4a` voiceover file into a Web Audio `AudioBuffer`.
 */
export async function decodeUploadedVoiceoverFile(file: File): Promise<AudioBuffer> {
  if (typeof AudioContext === 'undefined') {
    throw new Error('المتصفح لا يدعم معالجة الصوت.');
  }
  const arrayBuffer = await file.arrayBuffer();
  const ctx = new AudioContext();
  try {
    return await ctx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    void ctx.close();
  }
}

/**
 * Fetches an expressive AI voiceover buffer from `/api/maydan/tts`.
 */
export async function generateTtsVoiceoverBuffer(params: {
  script: string;
  voiceName?: AiVoiceName;
  language?: 'ar' | 'en';
  pace?: 'slow' | 'natural' | 'fast';
  voiceStylePrompt?: string;
  geminiApiKey?: string;
}): Promise<{ ok: true; buffer: AudioBuffer; durationSec: number; voiceName: AiVoiceName } | { ok: false; error: string }> {
  const payload = buildTtsRequestPayload({
    script: params.script,
    voiceName: params.voiceName,
    language: params.language,
    pace: params.pace,
    voiceStylePrompt: params.voiceStylePrompt,
  });

  if (!payload.script) {
    return { ok: false, error: 'النص الصوتي فارغ. اكتب نصاً قبل توليد الصوت.' };
  }

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const trimmedKey = (params.geminiApiKey ?? '').trim();
    if (trimmedKey) {
      headers['x-gemini-api-keys'] = trimmedKey;
    }
    const res = await fetch('/api/maydan/tts', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      pcmBase64?: string;
      sampleRate?: number;
      voiceName?: string;
    } | null;

    if (!res.ok || !data?.ok || !data.pcmBase64) {
      const serverErr = data?.error?.trim();
      return {
        ok: false,
        error: serverErr || 'تعذر توليد الصوت حالياً. جرّب مرة أخرى أو ارفع ملف MP3/WAV.',
      };
    }

    const buffer = createAudioBufferFromPcm16Base64(data.pcmBase64, data.sampleRate ?? 24000);
    if (!buffer) {
      return {
        ok: false,
        error: 'فشل فك ترميز ملف الصوت المُولَّد.',
      };
    }
    return {
      ok: true,
      buffer,
      durationSec: buffer.duration,
      voiceName: payload.voiceName,
    };
  } catch {
    return {
      ok: false,
      error: 'تعذر الاتصال بخدمة توليد الصوت. تأكد من الاتصال ثم أعد المحاولة.',
    };
  }
}

/**
 * Pure helper determining which voiceover source should be passed to the MP4 exporter.
 * Prioritizes an explicitly generated/uploaded `customVoiceoverBuffer`.
 */
export function resolveExportVoiceoverInput<TBuffer>(params: {
  customVoiceoverBuffer: TBuffer | null | undefined;
  includeDirectorFallback: boolean;
}): {
  narrationBuffer: TBuffer | null;
  shouldFetchDirectorBeats: boolean;
} {
  if (params.customVoiceoverBuffer) {
    return {
      narrationBuffer: params.customVoiceoverBuffer,
      shouldFetchDirectorBeats: false,
    };
  }
  return {
    narrationBuffer: null,
    shouldFetchDirectorBeats: params.includeDirectorFallback,
  };
}

/**
 * Single-instance Web Audio voiceover playback controller synced 1:1 with the 3D scene timeline.
 * Guarantees at most one active `AudioBufferSourceNode` at any time (zero double-playback).
 */
export class VoiceoverSyncController {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private buffer: AudioBuffer | null = null;
  private muted = false;
  private playbackRate = 1;
  private isPlaying = false;
  private anchorOffsetSec = 0;

  private ensureContext(): AudioContext | null {
    if (typeof AudioContext === 'undefined') return null;
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioContext();
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.muted ? 0 : 1;
      this.gainNode.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  public setBuffer(buffer: AudioBuffer | null): void {
    this.stop();
    this.buffer = buffer;
    this.anchorOffsetSec = 0;
  }

  public getBuffer(): AudioBuffer | null {
    return this.buffer;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.gainNode && this.ctx && this.ctx.state !== 'closed') {
      this.gainNode.gain.setValueAtTime(muted ? 0 : 1, this.ctx.currentTime);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setPlaybackRate(rate: number): void {
    const safeRate = Math.max(0.25, Math.min(2.0, Number.isFinite(rate) ? rate : 1));
    this.playbackRate = safeRate;
    if (this.activeSource && this.ctx && this.ctx.state !== 'closed') {
      this.activeSource.playbackRate.setValueAtTime(safeRate, this.ctx.currentTime);
    }
  }

  public playFrom(offsetSec: number): void {
    if (!this.buffer) {
      this.stop();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.gainNode) return;

    const clampedOffset = Math.max(0, offsetSec);
    if (clampedOffset >= this.buffer.duration - 0.02) {
      this.stop();
      return;
    }

    this.stop();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.playbackRate.value = this.playbackRate;
    src.connect(this.gainNode);
    src.onended = () => {
      if (this.activeSource === src) {
        this.activeSource = null;
        this.isPlaying = false;
      }
    };
    this.activeSource = src;
    this.isPlaying = true;
    this.anchorOffsetSec = clampedOffset;
    src.start(0, clampedOffset);
  }

  public syncTimeline(params: {
    paused: boolean;
    timeSec: number;
    timeScale: number;
    forceRestart?: boolean;
  }): void {
    if (!this.buffer) {
      this.stop();
      return;
    }
    this.setPlaybackRate(params.timeScale);
    if (params.paused) {
      this.stop();
      return;
    }
    if (params.timeSec >= this.buffer.duration - 0.02) {
      this.stop();
      return;
    }
    const drift = Math.abs(params.timeSec - this.anchorOffsetSec);
    if (params.forceRestart || !this.isPlaying || drift > 0.35) {
      this.playFrom(params.timeSec);
    } else {
      // Advance internal anchor smoothly only when already playing; callers using jump/seek pass forceRestart
      this.anchorOffsetSec = params.timeSec;
    }
  }

  public stop(): void {
    if (this.activeSource) {
      const prev = this.activeSource;
      this.activeSource = null;
      prev.onended = null;
      try {
        prev.stop();
      } catch {
        // Ignore already-stopped nodes
      }
      try {
        prev.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
    this.isPlaying = false;
  }

  public dispose(): void {
    this.stop();
    if (this.gainNode) {
      try {
        this.gainNode.disconnect();
      } catch {
        // Ignore
      }
      this.gainNode = null;
    }
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.buffer = null;
  }
}
