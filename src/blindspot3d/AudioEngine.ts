import {
  type BlindSpotChapter,
  CLASSIC_42S_CHAPTERS,
  type EpisodeChoreography,
  MESSI_CR7_47S_CHAPTERS,
} from './episodes';
import { MESSI_CR7_DURATION_SEC, TOTAL_DURATION_SEC } from './timeline';

export type AudioCueKind =
  | 'sub-bass'
  | 'freeze-shimmer'
  | 'pass-whoosh'
  | 'trap-thud'
  | 'rewind-sweep'
  | 'tactical-silence'
  | 'ping-c5'
  | 'ping-e5'
  | 'ping-a5'
  | 'thinking-tick'
  | 'magnetic-swoosh'
  | 'crystal-ping'
  | 'brake-thud'
  | 'discovery-chord'
  | 'golden-pad';

export interface AudioCueDescriptor {
  id: string;
  startSec: number;
  endSec: number;
  kind: AudioCueKind;
}

export interface NormalizedAudioCue {
  id: string;
  startChapterIdx: number;
  uStart: number;
  endChapterIdx: number;
  uEnd: number;
  kind: AudioCueKind;
}

export const TACTICAL_SILENCE_START_SEC = 14.5;
export const TACTICAL_SILENCE_END_SEC = 15.1;

export const MESSI_CR7_SILENCE_START_SEC = 20.0;
export const MESSI_CR7_SILENCE_END_SEC = 20.4;

export const CLASSIC_NORMALIZED_CUES: readonly NormalizedAudioCue[] = [
  { id: 'sub-bass', startChapterIdx: 0, uStart: 0.0, endChapterIdx: 6, uEnd: 0.0, kind: 'sub-bass' },
  { id: 'freeze-shimmer', startChapterIdx: 0, uStart: 0.0, endChapterIdx: 0, uEnd: 1.4 / 3.0, kind: 'freeze-shimmer' },
  { id: 'pass-whoosh', startChapterIdx: 1, uStart: 0.2 / 4.0, endChapterIdx: 1, uEnd: 1.1 / 4.0, kind: 'pass-whoosh' },
  { id: 'trap-thud', startChapterIdx: 2, uStart: 1.2 / 6.0, endChapterIdx: 2, uEnd: 2.6 / 6.0, kind: 'trap-thud' },
  { id: 'rewind-sweep', startChapterIdx: 3, uStart: 0.0, endChapterIdx: 3, uEnd: 1.2 / 3.0, kind: 'rewind-sweep' },
  { id: 'tactical-silence', startChapterIdx: 3, uStart: 1.5 / 3.0, endChapterIdx: 3, uEnd: 2.1 / 3.0, kind: 'tactical-silence' },
  { id: 'ping-c5', startChapterIdx: 5, uStart: 1.4 / 11.0, endChapterIdx: 5, uEnd: 2.4 / 11.0, kind: 'ping-c5' },
  { id: 'ping-e5', startChapterIdx: 5, uStart: 4.6 / 11.0, endChapterIdx: 5, uEnd: 5.6 / 11.0, kind: 'ping-e5' },
  { id: 'ping-a5', startChapterIdx: 5, uStart: 7.8 / 11.0, endChapterIdx: 5, uEnd: 9.0 / 11.0, kind: 'ping-a5' },
  { id: 'golden-pad', startChapterIdx: 6, uStart: 0.0, endChapterIdx: 6, uEnd: 1.0, kind: 'golden-pad' },
] as const;

export const MESSI_CR7_NORMALIZED_CUES: readonly NormalizedAudioCue[] = [
  { id: 'sub-bass-50hz', startChapterIdx: 0, uStart: 0.0, endChapterIdx: 6, uEnd: 3.0 / 7.0, kind: 'sub-bass' },
  { id: 'freeze-pulse-1', startChapterIdx: 0, uStart: 0.2 / 4.5, endChapterIdx: 0, uEnd: 1.2 / 4.5, kind: 'freeze-shimmer' },
  { id: 'freeze-pulse-2', startChapterIdx: 0, uStart: 2.1 / 4.5, endChapterIdx: 0, uEnd: 3.1 / 4.5, kind: 'freeze-shimmer' },
  { id: 'air-whoosh', startChapterIdx: 1, uStart: 0.1 / 7.5, endChapterIdx: 1, uEnd: 0.9 / 7.5, kind: 'pass-whoosh' },
  { id: 'thinking-ticks', startChapterIdx: 1, uStart: 1.3 / 7.5, endChapterIdx: 1, uEnd: 6.9 / 7.5, kind: 'thinking-tick' },
  { id: 'pass-whoosh-messi', startChapterIdx: 2, uStart: 0.0, endChapterIdx: 2, uEnd: 0.8 / 8.0, kind: 'pass-whoosh' },
  { id: 'magnetic-pull', startChapterIdx: 2, uStart: 1.5 / 8.0, endChapterIdx: 2, uEnd: 2.5 / 8.0, kind: 'magnetic-swoosh' },
  { id: 'through-ball-ping', startChapterIdx: 2, uStart: 4.8 / 8.0, endChapterIdx: 2, uEnd: 5.8 / 8.0, kind: 'crystal-ping' },
  { id: 'tactical-silence', startChapterIdx: 3, uStart: 0.0, endChapterIdx: 3, uEnd: 0.4 / 3.0, kind: 'tactical-silence' },
  { id: 'decoy-swish', startChapterIdx: 4, uStart: 0.2 / 9.0, endChapterIdx: 4, uEnd: 0.9 / 9.0, kind: 'pass-whoosh' },
  { id: 'brake-thud-chime', startChapterIdx: 4, uStart: 3.0 / 9.0, endChapterIdx: 4, uEnd: 4.0 / 9.0, kind: 'brake-thud' },
  { id: 'golden-cross-chord', startChapterIdx: 5, uStart: 0.5 / 6.0, endChapterIdx: 5, uEnd: 2.2 / 6.0, kind: 'discovery-chord' },
  { id: 'golden-pad-outro', startChapterIdx: 6, uStart: 3.0 / 7.0, endChapterIdx: 6, uEnd: 1.0, kind: 'golden-pad' },
] as const;

function chapterTimeAt(chapters: readonly BlindSpotChapter[], chIdx: number, u: number): number {
  const ch = chapters[Math.min(chIdx, chapters.length - 1)]!;
  return ch.startSec + Math.max(0, Math.min(1, u)) * (ch.endSec - ch.startSec);
}

/**
 * Resolves normalized chapter-progress SFX & silence cues (0.0 -> 1.0) into
 * exact timeline seconds for any synced episode duration.
 */
export function resolveNormalizedAudioCues(
  choreography: EpisodeChoreography,
  chapters?: readonly BlindSpotChapter[]
): AudioCueDescriptor[] {
  const activeChapters =
    chapters && chapters.length > 0
      ? chapters
      : choreography === 'messi-cr7-47s'
      ? MESSI_CR7_47S_CHAPTERS
      : CLASSIC_42S_CHAPTERS;
  const templates =
    choreography === 'messi-cr7-47s' ? MESSI_CR7_NORMALIZED_CUES : CLASSIC_NORMALIZED_CUES;

  return templates.map((cue) => ({
    id: cue.id,
    kind: cue.kind,
    startSec: Number(chapterTimeAt(activeChapters, cue.startChapterIdx, cue.uStart).toFixed(4)),
    endSec: Number(chapterTimeAt(activeChapters, cue.endChapterIdx, cue.uEnd).toFixed(4)),
  }));
}

export const PROCEDURAL_AUDIO_CUES: readonly AudioCueDescriptor[] = resolveNormalizedAudioCues(
  'classic-42s',
  CLASSIC_42S_CHAPTERS
);

export const MESSI_CR7_47S_AUDIO_CUES: readonly AudioCueDescriptor[] = resolveNormalizedAudioCues(
  'messi-cr7-47s',
  MESSI_CR7_47S_CHAPTERS
);

/**
 * Pure Web Audio API Procedural Sound Engine — ZERO external MP3 files.
 * Routes all SFX + Arabic Voiceover simultaneously to live speakers AND
 * a MediaStreamAudioDestinationNode for 1080x1920 baked video export.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private speakerGain: GainNode | null = null;
  private exportDest: MediaStreamAudioDestinationNode | null = null;

  private activeNodes: AudioNode[] = [];
  private activeSources: AudioScheduledSourceNode[] = [];
  private voiceBuffer: AudioBuffer | null = null;

  private muted = false;
  private sfxVolume = 0.78;
  private voiceVolume = 0.95;

  private playbackActive = false;
  private playbackStartCtxTime = 0;
  private playbackStartWallMs = 0;
  private playbackStartOffsetSec = 0;
  private playbackTotalDurSec = 0;

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.voiceGain = this.ctx.createGain();
      this.speakerGain = this.ctx.createGain();
      this.exportDest = this.ctx.createMediaStreamDestination();

      this.sfxGain.gain.value = this.sfxVolume;
      this.voiceGain.gain.value = this.voiceVolume;
      this.masterGain.gain.value = 1.0;
      this.speakerGain.gain.value = this.muted ? 0 : 1.0;

      this.sfxGain.connect(this.masterGain);
      this.voiceGain.connect(this.masterGain);
      this.masterGain.connect(this.speakerGain);
      this.speakerGain.connect(this.ctx.destination);
      this.masterGain.connect(this.exportDest);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public async prepareForPlayback(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Ignore resume rejection in non-gesture contexts
      }
    }
  }

  /**
   * Returns the authoritative playback clock (seconds) locked to AudioContext.currentTime
   * and performance.now() so the 3D scene and 1080x1920 exporter stay 1:1 with audio.
   */
  public getPlaybackTimeSec(): number | null {
    if (!this.playbackActive) return null;
    const wallElapsed = Math.max(0, (performance.now() - this.playbackStartWallMs) / 1000);
    if (this.ctx && this.ctx.state === 'running') {
      const ctxElapsed = Math.max(0, this.ctx.currentTime - this.playbackStartCtxTime);
      const elapsed = ctxElapsed > 0.005 || wallElapsed < 0.08 ? ctxElapsed : wallElapsed;
      return Math.min(this.playbackTotalDurSec, this.playbackStartOffsetSec + elapsed);
    }
    return Math.min(this.playbackTotalDurSec, this.playbackStartOffsetSec + wallElapsed);
  }

  public getExportStream(): MediaStream {
    this.ensureContext();
    return this.exportDest!.stream;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.speakerGain && this.ctx) {
      this.speakerGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.02);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.02);
    }
  }

  public setVoiceVolume(vol: number): void {
    this.voiceVolume = Math.max(0, Math.min(1, vol));
    if (this.voiceGain && this.ctx) {
      this.voiceGain.gain.setTargetAtTime(this.voiceVolume, this.ctx.currentTime, 0.02);
    }
  }

  public setVoiceoverBuffer(buffer: AudioBuffer | null): void {
    this.voiceBuffer = buffer;
  }

  public getVoiceoverBuffer(): AudioBuffer | null {
    return this.voiceBuffer;
  }

  public async decodeAudioArrayBuffer(data: ArrayBuffer): Promise<AudioBuffer> {
    const ctx = this.ensureContext();
    return ctx.decodeAudioData(data.slice(0));
  }

  public stopPlayback(): void {
    this.playbackActive = false;
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Already stopped
      }
    }
    for (const node of this.activeNodes) {
      try {
        node.disconnect();
      } catch {
        // Already disconnected
      }
    }
    this.activeSources = [];
    this.activeNodes = [];
  }

  /**
   * Renders the full synchronized audio track (SFX + Sub-Bass + Tactical Silence + Arabic Voiceover)
   * offline at 44.1kHz stereo for deterministic WebCodecs AAC + MP4 muxing.
   */
  public async renderOfflineMix(
    choreography: EpisodeChoreography = 'classic-42s',
    durationSec?: number,
    chapters?: readonly BlindSpotChapter[],
    sampleRate = 44100
  ): Promise<AudioBuffer> {
    const activeChapters =
      chapters && chapters.length > 0
        ? chapters
        : choreography === 'messi-cr7-47s'
        ? MESSI_CR7_47S_CHAPTERS
        : CLASSIC_42S_CHAPTERS;

    const totalDur = Math.max(
      0.5,
      durationSec ??
        activeChapters[activeChapters.length - 1]?.endSec ??
        (choreography === 'messi-cr7-47s' ? MESSI_CR7_DURATION_SEC : TOTAL_DURATION_SEC)
    );

    const safeRate = sampleRate > 0 ? sampleRate : 44100;
    const totalSamples = Math.max(1, Math.ceil(totalDur * safeRate));
    const offlineCtx = new OfflineAudioContext(2, totalSamples, safeRate);

    const masterGain = offlineCtx.createGain();
    const sfxGain = offlineCtx.createGain();
    const voiceGain = offlineCtx.createGain();

    masterGain.gain.value = 1.0;
    sfxGain.gain.value = this.sfxVolume;
    voiceGain.gain.value = this.voiceVolume;

    sfxGain.connect(masterGain);
    voiceGain.connect(masterGain);
    masterGain.connect(offlineCtx.destination);

    this.scheduleMixOnContext(
      offlineCtx,
      sfxGain,
      voiceGain,
      0,
      0,
      totalDur,
      activeChapters,
      choreography,
      null
    );

    return offlineCtx.startRendering();
  }

  /**
   * Schedules the entire remaining procedural soundscape + voiceover
   * starting from `offsetSec`, mapping all SFX cues & silence dynamically to
   * normalized chapter progress (0.0 -> 1.0) and locking to AudioContext.currentTime.
   */
  public startPlayback(
    offsetSec = 0,
    choreography: EpisodeChoreography = 'classic-42s',
    durationSec?: number,
    chapters?: readonly BlindSpotChapter[]
  ): void {
    this.stopPlayback();
    const ctx = this.ensureContext();
    if (!this.sfxGain || !this.voiceGain) return;

    const activeChapters =
      chapters && chapters.length > 0
        ? chapters
        : choreography === 'messi-cr7-47s'
        ? MESSI_CR7_47S_CHAPTERS
        : CLASSIC_42S_CHAPTERS;

    const totalDur =
      durationSec ??
      activeChapters[activeChapters.length - 1]?.endSec ??
      (choreography === 'messi-cr7-47s' ? MESSI_CR7_DURATION_SEC : TOTAL_DURATION_SEC);

    const now = ctx.currentTime;
    const clampedOffset = Math.max(0, Math.min(totalDur - 0.05, offsetSec));

    this.playbackActive = true;
    this.playbackStartCtxTime = now;
    this.playbackStartWallMs = performance.now();
    this.playbackStartOffsetSec = clampedOffset;
    this.playbackTotalDurSec = totalDur;

    const collector = { sources: this.activeSources, nodes: this.activeNodes };
    this.scheduleMixOnContext(
      ctx,
      this.sfxGain,
      this.voiceGain,
      now,
      clampedOffset,
      totalDur,
      activeChapters,
      choreography,
      collector
    );
  }

  private scheduleMixOnContext(
    ctx: BaseAudioContext,
    sfxGain: GainNode,
    voiceGain: GainNode,
    now: number,
    clampedOffset: number,
    totalDur: number,
    activeChapters: readonly BlindSpotChapter[],
    choreography: EpisodeChoreography,
    collector: { sources: AudioScheduledSourceNode[]; nodes: AudioNode[] } | null
  ): void {
    const resolvedCues = resolveNormalizedAudioCues(choreography, activeChapters);
    const cueById = new Map(resolvedCues.map((c) => [c.id, c]));
    const silenceCue = cueById.get('tactical-silence');
    const silenceStart =
      silenceCue?.startSec ??
      (choreography === 'messi-cr7-47s' ? MESSI_CR7_SILENCE_START_SEC : TACTICAL_SILENCE_START_SEC);
    const silenceEnd =
      silenceCue?.endSec ??
      (choreography === 'messi-cr7-47s' ? MESSI_CR7_SILENCE_END_SEC : TACTICAL_SILENCE_END_SEC);

    // Dedicated silence-gated bus for SFX so tactical silence drops cleanly to 0.0001
    const sfxGate = ctx.createGain();
    sfxGate.gain.setValueAtTime(1.0, now);
    if (clampedOffset < silenceEnd) {
      const muteStart = now + Math.max(0, silenceStart - clampedOffset);
      const muteEnd = now + Math.max(0.01, silenceEnd - clampedOffset);
      if (clampedOffset >= silenceStart) {
        sfxGate.gain.setValueAtTime(0.0001, now);
      } else {
        sfxGate.gain.setValueAtTime(1.0, Math.max(now, muteStart - 0.02));
        sfxGate.gain.linearRampToValueAtTime(0.0001, Math.max(now + 0.005, muteStart));
      }
      sfxGate.gain.setValueAtTime(0.0001, Math.max(now, muteEnd - 0.01));
      sfxGate.gain.linearRampToValueAtTime(1.0, Math.max(now + 0.015, muteEnd));
    }
    sfxGate.connect(sfxGain);
    collector?.nodes.push(sfxGate);

    const scheduleTime = (timelineSec: number): number => now + (timelineSec - clampedOffset);

    if (choreography === 'messi-cr7-47s') {
      this.scheduleMessiCr7Soundscape(
        ctx,
        sfxGate,
        now,
        clampedOffset,
        totalDur,
        activeChapters,
        cueById,
        scheduleTime,
        collector
      );
      this.scheduleVoiceover(ctx, voiceGain, clampedOffset, totalDur, collector);
      return;
    }

    const subBassCue = cueById.get('sub-bass');
    const subBassEnd = subBassCue?.endSec ?? 34.0;
    const freezeCue = cueById.get('freeze-shimmer');
    const passCue = cueById.get('pass-whoosh');
    const trapCue = cueById.get('trap-thud');
    const rewindCue = cueById.get('rewind-sweep');
    const pingC5 = cueById.get('ping-c5');
    const pingE5 = cueById.get('ping-e5');
    const pingA5 = cueById.get('ping-a5');
    const padCue = cueById.get('golden-pad');
    const rewindEndSec = rewindCue?.endSec ?? 14.2;

    // 1. Sub-Bass Atmospheric Pulse (Ch 0 -> Ch 6)
    if (clampedOffset < subBassEnd) {
      const start = Math.max(now, scheduleTime(subBassCue?.startSec ?? 0.0));
      const end = Math.max(start + 0.1, scheduleTime(subBassEnd));
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(52, start);
      if (clampedOffset < (activeChapters[4]?.startSec ?? 16.0)) {
        osc.frequency.setValueAtTime(
          56,
          Math.max(start, scheduleTime(activeChapters[4]?.startSec ?? 16.0))
        );
      }

      lfo.type = 'sine';
      lfo.frequency.value = 0.42;
      lfoGain.gain.value = 0.045;

      filter.type = 'lowpass';
      filter.frequency.value = 95;

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, Math.min(end, start + 0.6));
      gain.gain.setValueAtTime(0.16, Math.max(start + 0.6, end - 1.2));
      gain.gain.linearRampToValueAtTime(0.0001, end);

      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(sfxGate);

      osc.start(start);
      osc.stop(end + 0.05);
      lfo.start(start);
      lfo.stop(end + 0.05);

      collector?.sources.push(osc, lfo);
      collector?.nodes.push(lfoGain, filter, gain);
    }

    // 2. Crisp Digital Freeze / Hologram Shimmer
    if (freezeCue && clampedOffset < freezeCue.startSec + 0.8) {
      const start = Math.max(now, scheduleTime(freezeCue.startSec + 0.02));
      const freqs = [880, 1318.5, 1760];
      for (const f of freqs) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, start);
        osc.frequency.exponentialRampToValueAtTime(f * 1.12, start + 0.9);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.04, start + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 1.15);
        osc.connect(g);
        g.connect(sfxGate);
        osc.start(start);
        osc.stop(start + 1.2);
        collector?.sources.push(osc);
        collector?.nodes.push(g);
      }
    }

    // 3. Filtered Noise Whoosh for Pass A
    if (passCue && clampedOffset < passCue.endSec - 0.1) {
      const start = Math.max(now, scheduleTime(passCue.startSec));
      const dur = Math.max(0.25, passCue.endSec - passCue.startSec);
      this.scheduleNoiseWhoosh(ctx, sfxGate, start, dur, 320, 1650, 0.16, collector);
    }

    // 4. Heavy Metallic Crimson Trap Thud + Tension Drone
    if (trapCue && clampedOffset < trapCue.startSec + 0.8) {
      const start = Math.max(now, scheduleTime(trapCue.startSec));
      const thudOsc = ctx.createOscillator();
      const thudGain = ctx.createGain();
      thudOsc.type = 'triangle';
      thudOsc.frequency.setValueAtTime(128, start);
      thudOsc.frequency.exponentialRampToValueAtTime(34, start + 0.42);
      thudGain.gain.setValueAtTime(0.42, start);
      thudGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
      thudOsc.connect(thudGain);
      thudGain.connect(sfxGate);
      thudOsc.start(start);
      thudOsc.stop(start + 0.95);
      collector?.sources.push(thudOsc);
      collector?.nodes.push(thudGain);

      const metalOsc = ctx.createOscillator();
      const metalFilter = ctx.createBiquadFilter();
      const metalGain = ctx.createGain();
      metalOsc.type = 'sawtooth';
      metalOsc.frequency.setValueAtTime(312, start);
      metalOsc.frequency.exponentialRampToValueAtTime(145, start + 0.55);
      metalFilter.type = 'bandpass';
      metalFilter.frequency.value = 620;
      metalFilter.Q.value = 6.5;
      metalGain.gain.setValueAtTime(0.16, start);
      metalGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
      metalOsc.connect(metalFilter);
      metalFilter.connect(metalGain);
      metalGain.connect(sfxGate);
      metalOsc.start(start);
      metalOsc.stop(start + 0.7);
      collector?.sources.push(metalOsc);
      collector?.nodes.push(metalFilter, metalGain);
    }

    // 5. Tape / Vinyl Rewind Pitch-Sweep
    if (rewindCue && clampedOffset < rewindEndSec - 0.1) {
      const start = Math.max(now, scheduleTime(rewindCue.startSec));
      const end = Math.max(start + 0.12, scheduleTime(rewindEndSec));
      const dur = end - start;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, start);
      osc.frequency.exponentialRampToValueAtTime(1180, start + dur * 0.62);
      osc.frequency.exponentialRampToValueAtTime(160, end);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(520, start);
      filter.frequency.exponentialRampToValueAtTime(2100, start + dur * 0.62);
      filter.Q.value = 3.2;

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.18, Math.min(end, start + 0.12));
      gain.gain.linearRampToValueAtTime(0.0001, end);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(sfxGate);

      osc.start(start);
      osc.stop(end + 0.04);
      collector?.sources.push(osc);
      collector?.nodes.push(filter, gain);
      this.scheduleNoiseWhoosh(ctx, sfxGate, start, dur, 1800, 420, 0.11, collector);
    }

    // 6. 3 Ascending Rhythmic Digital Pings (C5 -> E5 -> A5)
    const pings: Array<{ t: number; freq: number }> = [
      { t: pingC5?.startSec ?? 24.4, freq: 523.25 },
      { t: pingE5?.startSec ?? 27.6, freq: 659.25 },
      { t: pingA5?.startSec ?? 30.8, freq: 880.0 },
    ];
    for (const ping of pings) {
      if (clampedOffset < ping.t + 0.3) {
        const start = Math.max(now, scheduleTime(ping.t));
        const osc = ctx.createOscillator();
        const harmonic = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = ping.freq;
        harmonic.type = 'triangle';
        harmonic.frequency.value = ping.freq * 2;

        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.14, start + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.85);

        const hGain = ctx.createGain();
        hGain.gain.value = 0.25;
        osc.connect(g);
        harmonic.connect(hGain);
        hGain.connect(g);
        g.connect(sfxGate);

        osc.start(start);
        osc.stop(start + 0.9);
        harmonic.start(start);
        harmonic.stop(start + 0.9);
        collector?.sources.push(osc, harmonic);
        collector?.nodes.push(g, hGain);
      }
    }

    // 7. Warm Deep Resonant Pad Fading Out Smoothly
    const padStartSec = padCue?.startSec ?? subBassEnd;
    if (clampedOffset < totalDur) {
      const start = Math.max(now, scheduleTime(padStartSec));
      const end = Math.max(start + 0.15, scheduleTime(totalDur));
      const chord = [110.0, 164.81, 220.0, 277.18];
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.setValueAtTime(680, start);
      padFilter.frequency.exponentialRampToValueAtTime(220, end);

      const padGain = ctx.createGain();
      padGain.gain.setValueAtTime(0.0001, start);
      padGain.gain.linearRampToValueAtTime(0.11, Math.min(end, start + 1.4));
      padGain.gain.setValueAtTime(0.11, Math.max(start + 1.4, end - 2.6));
      padGain.gain.linearRampToValueAtTime(0.0001, end);

      padFilter.connect(padGain);
      padGain.connect(sfxGate);
      collector?.nodes.push(padFilter, padGain);

      for (const freq of chord) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.connect(padFilter);
        osc.start(start);
        osc.stop(end + 0.05);
        collector?.sources.push(osc);
      }
    }

    // 8. Synchronized Arabic Voiceover Buffer starting cleanly at exact offset
    this.scheduleVoiceover(ctx, voiceGain, clampedOffset, totalDur, collector);
  }

  private scheduleVoiceover(
    ctx: BaseAudioContext,
    voiceGain: GainNode,
    clampedOffset: number,
    totalDur: number,
    collector: { sources: AudioScheduledSourceNode[]; nodes: AudioNode[] } | null
  ): void {
    if (!this.voiceBuffer || clampedOffset >= this.voiceBuffer.duration) {
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.voiceBuffer;
    src.connect(voiceGain);
    const remainingDur = Math.min(
      this.voiceBuffer.duration - clampedOffset,
      totalDur - clampedOffset
    );
    if (remainingDur > 0.02) {
      src.start(0, clampedOffset, remainingDur);
      collector?.sources.push(src);
    }
  }

  private scheduleMessiCr7Soundscape(
    ctx: BaseAudioContext,
    sfxGate: GainNode,
    now: number,
    clampedOffset: number,
    totalDur: number,
    activeChapters: readonly BlindSpotChapter[],
    cueById: Map<string, AudioCueDescriptor>,
    scheduleTime: (t: number) => number,
    collector: { sources: AudioScheduledSourceNode[]; nodes: AudioNode[] } | null
  ): void {
    const subBass = cueById.get('sub-bass-50hz');
    const subBassEnd = subBass?.endSec ?? 41.0;

    // 1. Subtle 50Hz Low-Pass Pulse (-22dB)
    if (clampedOffset < subBassEnd) {
      const start = Math.max(now, scheduleTime(subBass?.startSec ?? 0.0));
      const end = Math.max(start + 0.1, scheduleTime(subBassEnd));
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(50, start);
      lfo.type = 'sine';
      lfo.frequency.value = 0.5;
      lfoGain.gain.value = 0.028;

      filter.type = 'lowpass';
      filter.frequency.value = 90;

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.085, Math.min(end, start + 0.5));
      gain.gain.setValueAtTime(0.085, Math.max(start + 0.5, end - 1.2));
      gain.gain.linearRampToValueAtTime(0.0001, end);

      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(sfxGate);

      osc.start(start);
      osc.stop(end + 0.05);
      lfo.start(start);
      lfo.stop(end + 0.05);
      collector?.sources.push(osc, lfo);
      collector?.nodes.push(lfoGain, filter, gain);
    }

    // 2. Soft Holographic Freeze Pulses (Ch 0)
    for (const pulseId of ['freeze-pulse-1', 'freeze-pulse-2']) {
      const cue = cueById.get(pulseId);
      if (!cue) continue;
      if (clampedOffset < cue.startSec + 0.6) {
        const start = Math.max(now, scheduleTime(cue.startSec));
        for (const freq of [740, 1108.7]) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, start);
          osc.frequency.exponentialRampToValueAtTime(freq * 1.06, start + 0.7);
          g.gain.setValueAtTime(0.0001, start);
          g.gain.linearRampToValueAtTime(0.035, start + 0.06);
          g.gain.exponentialRampToValueAtTime(0.0001, start + 0.85);
          osc.connect(g);
          g.connect(sfxGate);
          osc.start(start);
          osc.stop(start + 0.9);
          collector?.sources.push(osc);
          collector?.nodes.push(g);
        }
      }
    }

    // 3. Air Whoosh (Ch 1 zoom onto Messi & 4 defenders)
    const airWhoosh = cueById.get('air-whoosh');
    if (airWhoosh && clampedOffset < airWhoosh.endSec - 0.1) {
      const dur = Math.max(0.25, airWhoosh.endSec - airWhoosh.startSec);
      this.scheduleNoiseWhoosh(
        ctx,
        sfxGate,
        Math.max(now, scheduleTime(airWhoosh.startSec)),
        dur,
        280,
        1320,
        0.14,
        collector
      );
    }

    // 4. Subtle Radar Scan Thinking Ticks (5 evenly spaced normalized ticks inside Ch 1)
    const ch1 = activeChapters[1] ?? MESSI_CR7_47S_CHAPTERS[1]!;
    for (const uTick of [1.3 / 7.5, 2.7 / 7.5, 4.1 / 7.5, 5.5 / 7.5, 6.9 / 7.5]) {
      const tickT = ch1.startSec + uTick * (ch1.endSec - ch1.startSec);
      if (clampedOffset < tickT + 0.15) {
        const start = Math.max(now, scheduleTime(tickT));
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(320, start);
        osc.frequency.exponentialRampToValueAtTime(140, start + 0.08);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.085, start + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);
        osc.connect(g);
        g.connect(sfxGate);
        osc.start(start);
        osc.stop(start + 0.15);
        collector?.sources.push(osc);
        collector?.nodes.push(g);
      }
    }

    // 5. Crisp Ground Pass (#6 -> #10)
    const passMessi = cueById.get('pass-whoosh-messi');
    if (passMessi && clampedOffset < passMessi.endSec - 0.1) {
      this.scheduleNoiseWhoosh(
        ctx,
        sfxGate,
        Math.max(now, scheduleTime(passMessi.startSec)),
        Math.max(0.25, passMessi.endSec - passMessi.startSec),
        320,
        1540,
        0.15,
        collector
      );
    }

    // 6. Magnetic Pull Swoosh + Through-ball Ping (Ch 2)
    const magPull = cueById.get('magnetic-pull');
    if (magPull && clampedOffset < magPull.endSec - 0.1) {
      this.scheduleNoiseWhoosh(
        ctx,
        sfxGate,
        Math.max(now, scheduleTime(magPull.startSec)),
        Math.max(0.3, magPull.endSec - magPull.startSec),
        220,
        1820,
        0.18,
        collector
      );
    }
    const throughPing = cueById.get('through-ball-ping');
    if (throughPing && clampedOffset < throughPing.endSec - 0.1) {
      const start = Math.max(now, scheduleTime(throughPing.startSec));
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 1174.66;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(0.12, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
      osc.connect(g);
      g.connect(sfxGate);
      osc.start(start);
      osc.stop(start + 0.95);
      collector?.sources.push(osc);
      collector?.nodes.push(g);
    }

    // 7. Decoy Sprint Directional Swish (Ch 4 start)
    const decoySwish = cueById.get('decoy-swish');
    if (decoySwish && clampedOffset < decoySwish.endSec - 0.1) {
      this.scheduleNoiseWhoosh(
        ctx,
        sfxGate,
        Math.max(now, scheduleTime(decoySwish.startSec)),
        Math.max(0.25, decoySwish.endSec - decoySwish.startSec),
        360,
        1520,
        0.15,
        collector
      );
    }

    // 8. Braking Thud + Separation Chime (Ch 4 brake point)
    const brakeCue = cueById.get('brake-thud-chime');
    if (brakeCue && clampedOffset < brakeCue.endSec - 0.1) {
      const start = Math.max(now, scheduleTime(brakeCue.startSec));
      const thud = ctx.createOscillator();
      const thudG = ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(118, start);
      thud.frequency.exponentialRampToValueAtTime(38, start + 0.35);
      thudG.gain.setValueAtTime(0.34, start);
      thudG.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
      thud.connect(thudG);
      thudG.connect(sfxGate);
      thud.start(start);
      thud.stop(start + 0.7);
      collector?.sources.push(thud);
      collector?.nodes.push(thudG);

      const chime = ctx.createOscillator();
      const chimeG = ctx.createGain();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(783.99, start + 0.04);
      chimeG.gain.setValueAtTime(0.0001, start + 0.04);
      chimeG.gain.linearRampToValueAtTime(0.12, start + 0.07);
      chimeG.gain.exponentialRampToValueAtTime(0.0001, start + 0.85);
      chime.connect(chimeG);
      chimeG.connect(sfxGate);
      chime.start(start + 0.04);
      chime.stop(start + 0.9);
      collector?.sources.push(chime);
      collector?.nodes.push(chimeG);
    }

    // 9. Golden Cross Shimmering Discovery Chord (Ch 5)
    const crossChord = cueById.get('golden-cross-chord');
    if (crossChord && clampedOffset < crossChord.endSec - 0.1) {
      const start = Math.max(now, scheduleTime(crossChord.startSec));
      const chordFreqs = [440.0, 554.37, 659.25, 880.0];
      chordFreqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const tOn = start + idx * 0.06;
        osc.type = 'sine';
        osc.frequency.value = f;
        g.gain.setValueAtTime(0.0001, tOn);
        g.gain.linearRampToValueAtTime(0.07, tOn + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, tOn + 1.5);
        osc.connect(g);
        g.connect(sfxGate);
        osc.start(tOn);
        osc.stop(tOn + 1.55);
        collector?.sources.push(osc);
        collector?.nodes.push(g);
      });
    }

    // 10. Deep Resonant Pad Fading to Silence (Ch 6 outro)
    const outroPad = cueById.get('golden-pad-outro');
    const padStartSec = outroPad?.startSec ?? subBassEnd;
    if (clampedOffset < totalDur) {
      const start = Math.max(now, scheduleTime(padStartSec));
      const end = Math.max(start + 0.15, scheduleTime(totalDur));
      const chord = [110.0, 164.81, 220.0, 277.18];
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.setValueAtTime(620, start);
      padFilter.frequency.exponentialRampToValueAtTime(180, end);

      const padGain = ctx.createGain();
      padGain.gain.setValueAtTime(0.0001, start);
      padGain.gain.linearRampToValueAtTime(0.11, Math.min(end, start + 1.0));
      padGain.gain.setValueAtTime(0.11, Math.max(start + 1.0, end - 1.8));
      padGain.gain.linearRampToValueAtTime(0.0001, end);

      padFilter.connect(padGain);
      padGain.connect(sfxGate);
      collector?.nodes.push(padFilter, padGain);

      for (const freq of chord) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.connect(padFilter);
        osc.start(start);
        osc.stop(end + 0.05);
        collector?.sources.push(osc);
      }
    }
  }

  private scheduleNoiseWhoosh(
    ctx: BaseAudioContext,
    dest: AudioNode,
    startTime: number,
    durationSec: number,
    startFreq: number,
    endFreq: number,
    peakGain: number,
    collector: { sources: AudioScheduledSourceNode[]; nodes: AudioNode[] } | null
  ): void {
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2.0;
    filter.frequency.setValueAtTime(startFreq, startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFreq), startTime + durationSec);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + durationSec * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    src.start(startTime);
    src.stop(startTime + durationSec + 0.03);
    collector?.sources.push(src);
    collector?.nodes.push(filter, gain);
  }

  public dispose(): void {
    this.stopPlayback();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.masterGain = null;
    this.sfxGain = null;
    this.voiceGain = null;
    this.speakerGain = null;
    this.exportDest = null;
    this.voiceBuffer = null;
  }
}
