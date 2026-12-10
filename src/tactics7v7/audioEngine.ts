import { DEFAULT_VOICE_SPEED, TacticCard, TOTAL_DURATION_SEC } from './cards';
import {
  assembleVoiceTimeline,
  resamplePcmSpeed,
  trimSilenceFromPcm,
} from './voiceProcessor';

export type SfxKind =
  | 'snapWhistle'
  | 'lockClick'
  | 'kickPassClick'
  | 'crimsonDangerAlarm'
  | 'safeBlockThud'
  | 'goalImpact';

export interface ScheduledSfxCue {
  id: string;
  timeSec: number;
  kind: SfxKind;
}

/**
 * 100% Halal Procedural Tactical SFX Schedule (Zero Musical Instruments):
 * - Snap Whistle (750Hz-1200Hz): 0.0s kickoff & 7.0s 2-3-1 transition
 * - Metallic Lock Click: 2.2s intro drop lock
 * - Kick/Pass Click (220Hz): every pass (12.15s, 13.0s, 13.85s, 25.6s)
 * - Safe Block Thud (110Hz): LCB/RCB midfield lock (14.8s) & CDM hex shield (17.8s)
 * - Crimson Danger Alarm: chaos/interception alerts (5.0s, 11.0s, 17.5s, 20.2s)
 * - Goal Impact Burst: percussive sub-bass thud + net snap at 26.5s
 */
export const SFX_CUES: ScheduledSfxCue[] = [
  { id: 's1-whistle', timeSec: 0.0, kind: 'snapWhistle' },
  { id: 'intro-lock', timeSec: 2.2, kind: 'lockClick' },
  { id: 'c01-danger', timeSec: 5.0, kind: 'crimsonDangerAlarm' },
  { id: 's2-whistle', timeSec: 7.0, kind: 'snapWhistle' },
  { id: 'c02-intercept-alarm', timeSec: 11.0, kind: 'crimsonDangerAlarm' },
  { id: 'c03-pass1', timeSec: 12.15, kind: 'kickPassClick' },
  { id: 'c03-pass2', timeSec: 13.0, kind: 'kickPassClick' },
  { id: 'c03-pass3', timeSec: 13.85, kind: 'kickPassClick' },
  { id: 'c03-safe-block', timeSec: 14.8, kind: 'safeBlockThud' },
  { id: 'c04-turnover', timeSec: 17.5, kind: 'crimsonDangerAlarm' },
  { id: 'c04-cdm-shield', timeSec: 17.8, kind: 'safeBlockThud' },
  { id: 'c04-lw-alarm', timeSec: 20.2, kind: 'crimsonDangerAlarm' },
  { id: 'c05-cutback-pass', timeSec: 25.6, kind: 'kickPassClick' },
  { id: 'c05-goal-impact', timeSec: 26.5, kind: 'goalImpact' },
];

export const AMBIENCE_FADE_START_SEC = 31.5;
export const AMBIENCE_FADE_END_SEC = 33.0;
export const DEFAULT_AMBIENCE_VOLUME = 0.3;

/**
 * Pure stadium crowd murmur gain curve:
 * - Default 30% base volume
 * - Swells gently on Goal Finish (25.5s -> 28.2s)
 * - Fades out cleanly across 31.5s -> 33.0s
 */
export function computeAmbienceGainAtTime(timeSec: number, baseVolume: number): number {
  const base = Math.max(0, Math.min(1, baseVolume));
  if (timeSec >= AMBIENCE_FADE_END_SEC) return 0;

  // Goal finish crowd swell (25.5s - 28.5s)
  let swellFactor = 1.0;
  if (timeSec >= 25.5 && timeSec <= 28.5) {
    const p = (timeSec - 25.5) / 3.0;
    swellFactor = 1.0 + 0.78 * Math.sin(p * Math.PI);
  }

  if (timeSec <= AMBIENCE_FADE_START_SEC) {
    return Math.min(1, base * swellFactor);
  }

  const fadeP =
    (timeSec - AMBIENCE_FADE_START_SEC) / (AMBIENCE_FADE_END_SEC - AMBIENCE_FADE_START_SEC);
  return Math.min(1, base * swellFactor * (1 - fadeP));
}

export function findTriggeredSfxCues(prevSec: number, nextSec: number): ScheduledSfxCue[] {
  if (nextSec < prevSec) return [];
  if (nextSec - prevSec > 0.65 && prevSec >= 0) return [];
  return SFX_CUES.filter((cue) => cue.timeSec > prevSec && cue.timeSec <= nextSec);
}

/**
 * Synthesizes a seamless 4-second procedural football stadium crowd murmur buffer
 * (strictly non-musical vocal formant noise + distant low rumble).
 */
function buildStadiumMurmurBuffer(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const seconds = 4.0;
  const len = Math.floor(sr * seconds);
  const buffer = ctx.createBuffer(2, len, sr);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let lp1 = 0;
    let lp2 = 0;

    // Deterministic LCG seed per channel so left/right stereo field feels wide & natural
    let seed = ch === 0 ? 13379 : 79133;
    const nextWhite = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 4294967296) * 2 - 1;
    };

    for (let i = 0; i < len; i++) {
      const white = nextWhite();
      // Pink-ish noise shaping
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      b3 = 0.85 * b3 + white * 0.09;
      const pink = b0 + b1 + b2 + b3 * 0.6;

      // Lowpass + crowd formant modulation (~280Hz-900Hz murmur character)
      lp1 = lp1 * 0.92 + pink * 0.08;
      lp2 = lp2 * 0.72 + (pink - lp1) * 0.28;

      const phase = (i / len) * Math.PI * 2;
      const organicSwell = 0.82 + 0.18 * Math.sin(phase * 2 + ch * 1.1);
      data[i] = Math.max(-0.9, Math.min(0.9, (lp1 * 0.55 + lp2 * 0.75) * organicSwell * 1.6));
    }

    // Crossfade loop seam (first/last 120ms) so looping is click-free
    const seam = Math.floor(sr * 0.12);
    for (let i = 0; i < seam; i++) {
      const t = i / seam;
      const a = data[i] ?? 0;
      const b = data[len - seam + i] ?? 0;
      data[i] = a * t + b * (1 - t);
    }
  }

  return buffer;
}

export class TacticsAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private exportDest: MediaStreamAudioDestinationNode | null = null;
  private keepaliveOsc: OscillatorNode | null = null;

  private ambienceBuffer: AudioBuffer | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private ambienceEnabled = true;
  private ambienceVolume = DEFAULT_AMBIENCE_VOLUME;
  private sfxEnabled = true;

  private voiceBuffer: AudioBuffer | null = null;
  private voiceSource: AudioBufferSourceNode | null = null;
  private voiceVolume = 1.0;
  private voiceDurationSec = 0;

  public async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1.0;

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxEnabled ? 0.9 : 0.0;

      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.value = this.ambienceEnabled ? this.ambienceVolume : 0.0;

      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = this.voiceVolume;

      this.exportDest = this.ctx.createMediaStreamDestination();

      this.sfxGain.connect(this.masterGain);
      this.ambienceGain.connect(this.masterGain);
      this.voiceGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.masterGain.connect(this.exportDest);

      this.ambienceBuffer = buildStadiumMurmurBuffer(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  public getExportAudioStream(): MediaStream | null {
    return this.exportDest?.stream ?? null;
  }

  public setSfxAndAmbienceEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    this.ambienceEnabled = enabled;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(enabled ? 0.9 : 0.0, this.ctx.currentTime, 0.02);
    }
    if (this.ambienceGain && this.ctx) {
      this.ambienceGain.gain.setTargetAtTime(
        enabled ? this.ambienceVolume : 0.0,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public setAmbienceVolume(vol: number): void {
    this.ambienceVolume = Math.max(0, Math.min(1, vol));
    if (this.ambienceGain && this.ctx && this.ambienceEnabled) {
      this.ambienceGain.gain.setTargetAtTime(this.ambienceVolume, this.ctx.currentTime, 0.02);
    }
  }

  public setVoiceVolume(vol: number): void {
    this.voiceVolume = Math.max(0, Math.min(1.5, vol));
    if (this.voiceGain && this.ctx) {
      this.voiceGain.gain.setTargetAtTime(this.voiceVolume, this.ctx.currentTime, 0.02);
    }
  }

  public hasVoice(): boolean {
    return this.voiceBuffer !== null;
  }

  public getVoiceDurationSec(): number {
    return this.voiceDurationSec;
  }

  public clearVoice(): void {
    this.stopVoice();
    this.voiceBuffer = null;
    this.voiceDurationSec = 0;
  }

  /**
   * Calls server-side Gemini TTS (Charon) in a single combined request for all scenes,
   * applies the 180ms Silence Trimmer + 1.12x speed pacing, and locks the voice sequence
   * tightly onto the 33.0s master audio buffer.
   */
  public async generateGeminiVoiceover(
    cards: TacticCard[],
    speed = DEFAULT_VOICE_SPEED,
    onProgress?: (done: number, total: number) => void
  ): Promise<{ totalVoiceDurationSec: number; clipCount: number }> {
    const ctx = await this.ensureContext();
    const activeScripts = cards
      .map((c) => c.voiceoverText.trim())
      .filter((t) => t.length > 0);

    if (activeScripts.length === 0) {
      throw new Error('لا يوجد نص تعليق صوتي لتوليده.');
    }

    onProgress?.(0, 1);

    const combinedScript = activeScripts.join(' ... ');
    const res = await fetch('/api/tts/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: combinedScript,
        voiceName: 'Charon',
        model: 'gemini-3.8-flash-lite-tts',
        style: 'Crisp, fast-paced, energetic Arabic football tactical analyst narration',
      }),
    });

    if (!res.ok) {
      let errMsg = `تعذر توليد الصوت (${res.status})`;
      try {
        const j = (await res.json()) as { error?: string; code?: string };
        const raw = j.error ?? '';
        if (res.status === 429 || raw.includes('RESOURCE_EXHAUSTED') || raw.includes('quota')) {
          errMsg =
            'تم استنفاد حصة Gemini TTS المجانية اليومية مؤقتاً (429). يمكنك استخدام "تسجيل بصوتك" أو "استيراد MP3/WAV"، أو تفعيل مفتاح مدفوع من Settings > Secrets.';
        } else if (res.status === 401 || res.status === 403 || j.code === 'TTS/AUTH_INVALID') {
          errMsg = 'مفتاح Gemini API غير صالح أو غير مفعّل في Settings > Secrets.';
        } else if (raw) {
          errMsg = raw;
        }
      } catch {
        // Keep HTTP status fallback
      }
      throw new Error(errMsg);
    }

    const wavBytes = await res.arrayBuffer();
    const decoded = await ctx.decodeAudioData(wavBytes);
    const channel0 = decoded.getChannelData(0);

    const trimmed = trimSilenceFromPcm(channel0, {
      sampleRate: decoded.sampleRate,
      rmsThreshold: 0.012,
      maxSilenceMs: 180,
      keepSilenceMs: 80,
      edgePadMs: 30,
    });
    const paced = resamplePcmSpeed(trimmed, speed);

    const assembled = assembleVoiceTimeline(
      [
        {
          sceneStartSec: 0.0,
          sceneEndSec: TOTAL_DURATION_SEC,
          samples: paced,
        },
      ],
      decoded.sampleRate,
      TOTAL_DURATION_SEC,
      AMBIENCE_FADE_START_SEC
    );

    const outBuf = ctx.createBuffer(1, assembled.buffer.length, assembled.sampleRate);
    outBuf.getChannelData(0).set(assembled.buffer);

    this.voiceBuffer = outBuf;
    this.voiceDurationSec = assembled.totalVoiceDurationSec;
    onProgress?.(1, 1);

    return {
      totalVoiceDurationSec: assembled.totalVoiceDurationSec,
      clipCount: activeScripts.length,
    };
  }

  /**
   * Loads an imported MP3/WAV file or recorded microphone Blob into the voice track,
   * automatically applying the 180ms Silence Trimmer and 1.12x speed pacing.
   */
  public async loadVoiceBlob(
    blob: Blob,
    speed = DEFAULT_VOICE_SPEED
  ): Promise<{ durationSec: number }> {
    const ctx = await this.ensureContext();
    const arr = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr);

    const trimmed = trimSilenceFromPcm(decoded.getChannelData(0), {
      sampleRate: decoded.sampleRate,
      rmsThreshold: 0.011,
      maxSilenceMs: 180,
      keepSilenceMs: 85,
      edgePadMs: 35,
    });
    const paced = resamplePcmSpeed(trimmed, speed);

    const finalSamples = paced.length > 0 ? paced : decoded.getChannelData(0);
    const outBuf = ctx.createBuffer(1, finalSamples.length, decoded.sampleRate);
    outBuf.getChannelData(0).set(finalSamples);

    this.voiceBuffer = outBuf;
    this.voiceDurationSec = outBuf.duration;
    return { durationSec: outBuf.duration };
  }

  public startTracksAt(timelineSec: number): void {
    this.stopTracks();
    if (!this.ctx) return;

    // 1. Looped Stadium Crowd Murmur Ambience
    if (this.ambienceGain && this.ambienceBuffer) {
      const amb = this.ctx.createBufferSource();
      amb.buffer = this.ambienceBuffer;
      amb.loop = true;
      amb.connect(this.ambienceGain);
      this.updateAmbienceEnvelope(timelineSec);
      amb.start(0, Math.max(0, timelineSec) % this.ambienceBuffer.duration);
      this.ambienceSource = amb;
    }

    // 2. Synced Voice Track (if generated/recorded/imported)
    if (this.voiceGain && this.voiceBuffer && timelineSec < this.voiceBuffer.duration) {
      const vSrc = this.ctx.createBufferSource();
      vSrc.buffer = this.voiceBuffer;
      vSrc.connect(this.voiceGain);
      this.voiceGain.gain.setTargetAtTime(this.voiceVolume, this.ctx.currentTime, 0.015);
      vSrc.start(0, Math.max(0, timelineSec));
      this.voiceSource = vSrc;
    }
  }

  public stopTracks(): void {
    this.stopAmbience();
    this.stopVoice();
  }

  private stopAmbience(): void {
    if (this.ambienceSource) {
      try {
        this.ambienceSource.stop();
        this.ambienceSource.disconnect();
      } catch {
        // Ignore
      }
      this.ambienceSource = null;
    }
  }

  private stopVoice(): void {
    if (this.voiceSource) {
      try {
        this.voiceSource.stop();
        this.voiceSource.disconnect();
      } catch {
        // Ignore
      }
      this.voiceSource = null;
    }
  }

  public updateAmbienceEnvelope(timelineSec: number): void {
    if (!this.ctx || !this.ambienceGain) return;
    const base = this.ambienceEnabled ? this.ambienceVolume : 0;
    const targetGain = computeAmbienceGainAtTime(timelineSec, base);
    this.ambienceGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.03);
  }

  public startKeepaliveForExport(): void {
    if (!this.ctx || !this.exportDest || this.keepaliveOsc) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.frequency.value = 30;
      gain.gain.value = 0.00001;
      osc.connect(gain);
      gain.connect(this.exportDest);
      osc.start();
      this.keepaliveOsc = osc;
    } catch {
      // Ignore
    }
  }

  public stopKeepaliveForExport(): void {
    if (this.keepaliveOsc) {
      try {
        this.keepaliveOsc.stop();
        this.keepaliveOsc.disconnect();
      } catch {
        // Ignore
      }
      this.keepaliveOsc = null;
    }
  }

  public triggerSfx(kind: SfxKind): void {
    if (!this.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const ctx = this.ctx;
    const out = this.sfxGain;
    const now = ctx.currentTime;

    switch (kind) {
      case 'snapWhistle': {
        // Clean high-freq whistle burst (750Hz - 1200Hz sweep + crisp pea flutter)
        const osc = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const g = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(780, now);
        osc.frequency.exponentialRampToValueAtTime(1180, now + 0.06);
        osc.frequency.setValueAtTime(1120, now + 0.22);

        lfo.frequency.value = 42;
        lfoGain.gain.value = 65;
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);

        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.24, now + 0.02);
        g.gain.setValueAtTime(0.22, now + 0.16);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.27);

        osc.connect(g);
        g.connect(out);
        lfo.start(now);
        osc.start(now);
        lfo.stop(now + 0.28);
        osc.stop(now + 0.28);
        break;
      }

      case 'lockClick': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(980, now);
        osc.frequency.exponentialRampToValueAtTime(240, now + 0.08);
        g.gain.setValueAtTime(0.32, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.1);
        break;
      }

      case 'kickPassClick': {
        // Snappy 220Hz decay transient SFX on every pass of the ball
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(82, now + 0.065);
        g.gain.setValueAtTime(0.42, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        osc.connect(g);
        g.connect(out);
        osc.start(now);
        osc.stop(now + 0.085);
        break;
      }

      case 'crimsonDangerAlarm': {
        // Warbling alerting low-frequency drone (no musical melody)
        const osc = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(145, now);

        lfo.type = 'sine';
        lfo.frequency.value = 10;
        lfoGain.gain.value = 28;
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);

        filter.type = 'lowpass';
        filter.frequency.value = 520;

        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.24, now + 0.03);
        g.gain.setValueAtTime(0.2, now + 0.24);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

        osc.connect(filter);
        filter.connect(g);
        g.connect(out);
        lfo.start(now);
        osc.start(now);
        lfo.stop(now + 0.44);
        osc.stop(now + 0.44);
        break;
      }

      case 'safeBlockThud': {
        // Muted 110Hz impact thud + sharp lock click
        const thud = ctx.createOscillator();
        const tg = ctx.createGain();
        thud.type = 'sine';
        thud.frequency.setValueAtTime(110, now);
        thud.frequency.exponentialRampToValueAtTime(46, now + 0.14);
        tg.gain.setValueAtTime(0.48, now);
        tg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        thud.connect(tg);
        tg.connect(out);
        thud.start(now);
        thud.stop(now + 0.17);

        const click = ctx.createOscillator();
        const cg = ctx.createGain();
        click.type = 'triangle';
        click.frequency.setValueAtTime(640, now);
        click.frequency.exponentialRampToValueAtTime(190, now + 0.045);
        cg.gain.setValueAtTime(0.22, now);
        cg.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        click.connect(cg);
        cg.connect(out);
        click.start(now);
        click.stop(now + 0.06);
        break;
      }

      case 'goalImpact': {
        // 100% Halal percussive goal impact: deep sub thud + crisp net rattle burst (zero musical chords)
        const sub = ctx.createOscillator();
        const sg = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(135, now);
        sub.frequency.exponentialRampToValueAtTime(38, now + 0.34);
        sg.gain.setValueAtTime(0.58, now);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        sub.connect(sg);
        sg.connect(out);
        sub.start(now);
        sub.stop(now + 0.4);

        // Filtered net whoosh burst
        const noiseLen = Math.floor(ctx.sampleRate * 0.25);
        const nBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
        const nData = nBuf.getChannelData(0);
        for (let i = 0; i < noiseLen; i++) {
          nData[i] = (Math.random() * 2 - 1) * (1 - i / noiseLen);
        }
        const nSrc = ctx.createBufferSource();
        nSrc.buffer = nBuf;
        const nFilter = ctx.createBiquadFilter();
        nFilter.type = 'bandpass';
        nFilter.frequency.value = 1100;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.28, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        nSrc.connect(nFilter);
        nFilter.connect(ng);
        ng.connect(out);
        nSrc.start(now);
        break;
      }
    }
  }
}
