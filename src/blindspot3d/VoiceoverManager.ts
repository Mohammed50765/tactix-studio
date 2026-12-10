import type { AudioEngine } from './AudioEngine';

export type DocumentaryVoiceName = 'Charon' | 'Orus';

export interface VoiceoverTrackInfo {
  source: 'gemini-tts' | 'upload';
  label: string;
  durationSec: number;
  episodeId?: string;
  scriptKey?: string;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Decodes raw 16-bit mono PCM @ 24000 Hz into a standard AudioBuffer
 * if the backend ever returns raw PCM rather than a WAV container.
 */
function decodeRawPcm24k(ctx: AudioContext, pcmBytes: ArrayBuffer): AudioBuffer {
  const view = new DataView(pcmBytes);
  const sampleCount = Math.floor(pcmBytes.byteLength / 2);
  const buffer = ctx.createBuffer(1, sampleCount, 24000);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    channel[i] = view.getInt16(i * 2, true) / 32768;
  }
  return buffer;
}

/**
 * Manages both Arabic Voiceover workflows for Blind Spot 3D Studio:
 * 1. Gemini TTS via existing server-side route POST /api/tts/gemini (Charon / Orus)
 * 2. Custom user-uploaded MP3 / WAV / M4A decoded via AudioContext.decodeAudioData
 */
export class VoiceoverManager {
  private readonly audioEngine: AudioEngine;
  private currentTrack: VoiceoverTrackInfo | null = null;
  private generationNonce = 0;

  constructor(audioEngine: AudioEngine) {
    this.audioEngine = audioEngine;
  }

  public getCurrentTrack(): VoiceoverTrackInfo | null {
    return this.currentTrack;
  }

  public clearTrack(): void {
    this.generationNonce++;
    this.audioEngine.stopPlayback();
    this.audioEngine.setVoiceoverBuffer(null);
    this.currentTrack = null;
  }

  public clearIfStale(episodeId: string, script?: string): boolean {
    if (!this.currentTrack && !this.audioEngine.getVoiceoverBuffer()) {
      return false;
    }
    const normalizedScript = typeof script === 'string' ? script.trim() : undefined;
    const episodeMismatch =
      Boolean(this.currentTrack?.episodeId) && this.currentTrack?.episodeId !== episodeId;
    const scriptMismatch =
      normalizedScript !== undefined &&
      this.currentTrack?.source === 'gemini-tts' &&
      this.currentTrack.scriptKey !== normalizedScript;

    if (episodeMismatch || scriptMismatch) {
      this.clearTrack();
      return true;
    }
    return false;
  }

  public async generateGeminiVoiceover(
    arabicScript: string,
    voiceName: DocumentaryVoiceName = 'Charon',
    episodeId?: string
  ): Promise<VoiceoverTrackInfo> {
    const cleanScript = arabicScript.trim();
    if (!cleanScript) {
      throw new Error('يرجى إدخال النص العربي أولاً قبل التوليد الصوتي.');
    }

    // Clear any previously cached buffer immediately before synthesizing the new one
    this.clearTrack();
    const myNonce = this.generationNonce;

    const res = await fetch('/api/tts/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: cleanScript,
        voiceName,
      }),
    });

    if (!res.ok) {
      let detail = `تعذر توليد الصوت (${res.status}).`;
      try {
        const errJson = (await res.json()) as { error?: string };
        if (errJson.error) detail = errJson.error;
      } catch {
        // Use fallback Arabic message
      }
      throw new Error(`${detail} يمكنك رفع ملف صوتي جاهز (MP3/WAV) كبديل فوري.`);
    }

    const contentType = res.headers.get('content-type') || '';
    let audioBuffer: AudioBuffer;

    if (contentType.includes('application/json')) {
      const payload = (await res.json()) as {
        audioBase64?: string;
        mimeType?: string;
        data?: string;
      };
      const b64 = payload.audioBase64 || payload.data;
      if (!b64) {
        throw new Error('لم يصل ملف صوتي من الخادم. جرّب مرة أخرى أو ارفع ملفك الصوتي.');
      }
      const rawBuf = base64ToArrayBuffer(b64);
      const mime = (payload.mimeType || '').toLowerCase();
      if (mime.includes('pcm') || mime.includes('l16')) {
        audioBuffer = decodeRawPcm24k(this.audioEngine.ensureContext(), rawBuf);
      } else {
        audioBuffer = await this.audioEngine.decodeAudioArrayBuffer(rawBuf);
      }
    } else {
      const arrayBuf = await res.arrayBuffer();
      if (contentType.includes('pcm') || contentType.includes('l16')) {
        audioBuffer = decodeRawPcm24k(this.audioEngine.ensureContext(), arrayBuf);
      } else {
        audioBuffer = await this.audioEngine.decodeAudioArrayBuffer(arrayBuf);
      }
    }

    if (myNonce !== this.generationNonce) {
      throw new Error('تم تحديث الحلقة أو النص قبل اكتمال توليد الصوت.');
    }

    this.audioEngine.setVoiceoverBuffer(audioBuffer);
    this.currentTrack = {
      source: 'gemini-tts',
      label: `Gemini TTS (${voiceName})`,
      durationSec: audioBuffer.duration,
      episodeId,
      scriptKey: cleanScript,
    };
    return this.currentTrack;
  }

  public async loadUploadedVoiceover(
    file: File,
    episodeId?: string
  ): Promise<VoiceoverTrackInfo> {
    this.clearTrack();
    const myNonce = this.generationNonce;
    const arrayBuf = await file.arrayBuffer();
    const audioBuffer = await this.audioEngine.decodeAudioArrayBuffer(arrayBuf);
    if (myNonce !== this.generationNonce) {
      throw new Error('تم تغيير الحلقة قبل اكتمال تحميل الملف الصوتي.');
    }
    this.audioEngine.setVoiceoverBuffer(audioBuffer);
    this.currentTrack = {
      source: 'upload',
      label: file.name,
      durationSec: audioBuffer.duration,
      episodeId,
    };
    return this.currentTrack;
  }
}
