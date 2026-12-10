import type { ReelScene } from '../schema/projectSchema';
import { DEFAULT_TTS_PLAYBACK_RATE } from './syncEngine';
import { createBroadcastMasteringChain } from './voiceMastering';

export interface VoiceSyncOptions {
  broadcastEqEnabled: boolean;
  loadAudioBuffer: (audioBlobId: string) => Promise<AudioBuffer | null>;
  /** Playback rate multiplier applied to TTS voiceover clips (locked to 1.0x natural pitch). */
  ttsPlaybackRate?: number;
}

export interface ActiveAudioClockState {
  sceneId: string;
  isPlaying: boolean;
  isBuffering: boolean;
  elapsedMs: number | null;
  durationMs: number | null;
}

interface ActiveTrackTiming {
  sceneId: string;
  blobId: string;
  ctxStartTimeSec: number;
  startOffsetSec: number;
  durationSec: number;
}

/**
 * Single-Source Voiceover Playback Controller.
 *
 * Guarantees:
 * 1. Strict registry (`activeVoiceSources`) — calling `stopAllVoiceovers()` immediately stops
 *    and disconnects every active `AudioBufferSourceNode` and invalidates in-flight async loads.
 * 2. Per-pass scene deduplication (`lastTriggeredSceneId` + `playbackSessionId`) so a scene's
 *    voiceover can never trigger twice in the same playback pass or across React 19 StrictMode double-effects.
 * 3. Exact offset seeking (`source.start(0, sceneElapsedSec)`) with automatic skip when
 *    `sceneElapsedSec >= audioBuffer.duration`.
 * 4. Real-time AudioContext clock reporting (`getActiveAudioClock`) so kinetic captions stay
 *    sample-tight with spoken audio and freeze immediately when speech ends or pauses.
 */
export class VoicePlaybackController {
  private readonly activeVoiceSources = new Set<AudioBufferSourceNode>();
  private readonly decodedCache = new Map<string, AudioBuffer>();
  private lastTriggeredSceneId: string | null = null;
  private loadingSceneId: string | null = null;
  private activeTrack: ActiveTrackTiming | null = null;
  private playbackSessionId = 0;
  private disposed = false;

  public get activeCount(): number {
    return this.activeVoiceSources.size;
  }

  public get currentTriggeredSceneId(): string | null {
    return this.lastTriggeredSceneId;
  }

  public get sessionId(): number {
    return this.playbackSessionId;
  }

  private stopActiveNodesOnly(): void {
    for (const node of this.activeVoiceSources) {
      try {
        node.onended = null;
      } catch {
        // ignore read-only mock properties
      }
      try {
        node.stop();
      } catch {
        // already stopped
      }
      try {
        node.disconnect();
      } catch {
        // already disconnected
      }
    }
    this.activeVoiceSources.clear();
    this.activeTrack = null;
  }

  /**
   * Immediately halts & disconnects every active voiceover source and invalidates any pending async loads.
   */
  public stopAllVoiceovers(): void {
    this.playbackSessionId += 1;
    this.loadingSceneId = null;
    this.stopActiveNodesOnly();
  }

  /**
   * Stops all active voiceovers and clears `lastTriggeredSceneId` so the current scene can trigger cleanly
   * after a Play start, Seek/Scrub, Pause, or Loop wrap.
   */
  public resetPass(): void {
    this.stopAllVoiceovers();
    this.lastTriggeredSceneId = null;
  }

  /**
   * Flushes all cached decoded AudioBuffers and halts active playback (used when regenerating pure TTS).
   */
  public clearDecodedCache(): void {
    this.resetPass();
    this.decodedCache.clear();
  }

  /**
   * Permanently disposes this controller instance (called from React `useEffect` cleanup).
   */
  public dispose(): void {
    this.disposed = true;
    this.clearDecodedCache();
  }

  /**
   * Pre-decodes all scene audio clips into memory on Play start so scene boundaries
   * launch immediately at 0ms decode latency.
   */
  public preloadBuffers(
    scenes: ReelScene[],
    loadAudioBuffer: (audioBlobId: string) => Promise<AudioBuffer | null>
  ): void {
    if (this.disposed) return;
    for (const scene of scenes) {
      const blobId = scene.audioMeta?.audioBlobId;
      if (!blobId || this.decodedCache.has(blobId)) continue;
      void loadAudioBuffer(blobId)
        .then((decoded) => {
          if (decoded && !this.disposed) {
            this.decodedCache.set(blobId, decoded);
          }
        })
        .catch(() => undefined);
    }
  }

  /**
   * Reports the real AudioContext-clocked playback state for a given scene so kinetic captions
   * move strictly in lockstep with live speech and freeze when paused, buffering, or silent.
   */
  public getActiveAudioClock(
    scene: ReelScene,
    audioCtx: BaseAudioContext | null
  ): ActiveAudioClockState {
    const blobId = scene.audioMeta?.audioBlobId;
    const cachedBuf = blobId ? this.decodedCache.get(blobId) : undefined;
    const rate = scene.audioMeta?.source === 'tts' ? DEFAULT_TTS_PLAYBACK_RATE : 1;
    const knownDurationMs =
      cachedBuf && Number.isFinite(cachedBuf.duration) && cachedBuf.duration > 0
        ? Math.round(Math.min((cachedBuf.duration / rate) * 1000, scene.durationMs))
        : scene.audioMeta?.durationMs ?? null;

    if (this.loadingSceneId === scene.id) {
      return {
        sceneId: scene.id,
        isPlaying: false,
        isBuffering: true,
        elapsedMs: null,
        durationMs: knownDurationMs,
      };
    }

    if (this.activeTrack && this.activeTrack.sceneId === scene.id && audioCtx) {
      const ctxState = (audioCtx as { state?: AudioContextState }).state;
      if (ctxState && ctxState !== 'running') {
        return {
          sceneId: scene.id,
          isPlaying: false,
          isBuffering: false,
          elapsedMs: null,
          durationMs: Math.round(this.activeTrack.durationSec * 1000),
        };
      }

      const ctxNow =
        typeof audioCtx.currentTime === 'number' && Number.isFinite(audioCtx.currentTime)
          ? audioCtx.currentTime
          : 0;
      const elapsedSec =
        this.activeTrack.startOffsetSec + Math.max(0, ctxNow - this.activeTrack.ctxStartTimeSec);
      const durationMs = Math.round(this.activeTrack.durationSec * 1000);

      if (elapsedSec >= this.activeTrack.durationSec) {
        return {
          sceneId: scene.id,
          isPlaying: false,
          isBuffering: false,
          elapsedMs: null,
          durationMs,
        };
      }

      return {
        sceneId: scene.id,
        isPlaying: true,
        isBuffering: false,
        elapsedMs: elapsedSec * 1000,
        durationMs,
      };
    }

    return {
      sceneId: scene.id,
      isPlaying: false,
      isBuffering: false,
      elapsedMs: null,
      durationMs: knownDurationMs,
    };
  }

  /**
   * Synchronizes voiceover playback to the active scene and exact elapsed offset within that scene.
   * Safe to call on every animation frame: triggers at most once per scene per playback pass.
   */
  public syncToScene(
    scene: ReelScene,
    sceneElapsedSec: number,
    audioCtx: BaseAudioContext,
    options: VoiceSyncOptions
  ): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);
    if (scene.id === this.lastTriggeredSceneId) {
      return Promise.resolve(false);
    }

    // Scene changed (or fresh pass): stop all previous voiceovers immediately before triggering new one
    this.stopAllVoiceovers();
    this.lastTriggeredSceneId = scene.id;

    const blobId = scene.audioMeta?.audioBlobId;
    if (!blobId) {
      return Promise.resolve(false);
    }

    const mySessionId = this.playbackSessionId;
    const requestedOffsetSec = Math.max(0, sceneElapsedSec);
    const requestWallMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const startFromBuffer = (buffer: AudioBuffer, elapsedSinceRequestSec: number): boolean => {
      if (this.disposed || mySessionId !== this.playbackSessionId) {
        return false;
      }

      const isTts = scene.audioMeta?.source === 'tts';
      const playbackRate = 1;
      const exactOffsetSec = Math.max(0, requestedOffsetSec + Math.max(0, elapsedSinceRequestSec));
      const scaledBufDurSec = buffer.duration;
      const sceneDurSec = scene.durationMs > 0 ? scene.durationMs / 1000 : scaledBufDurSec;
      const effectiveDurSec = Math.min(scaledBufDurSec, sceneDurSec);

      if (exactOffsetSec >= effectiveDurSec) {
        return false;
      }

      // Belt-and-suspenders guard: guarantee zero overlapping voiceover sources
      this.stopActiveNodesOnly();

      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      if (source.playbackRate && typeof source.playbackRate.value === 'number') {
        source.playbackRate.value = playbackRate;
      }

      // Play raw, untouched Gemini TTS directly with ZERO EQ/filters/compression
      if (options.broadcastEqEnabled && !isTts) {
        const chain = createBroadcastMasteringChain(audioCtx);
        source.connect(chain.input);
        chain.output.connect(audioCtx.destination);
      } else {
        source.connect(audioCtx.destination);
      }

      const ctxNow =
        typeof audioCtx.currentTime === 'number' && Number.isFinite(audioCtx.currentTime)
          ? audioCtx.currentTime
          : 0;

      const trackTiming: ActiveTrackTiming = {
        sceneId: scene.id,
        blobId,
        ctxStartTimeSec: ctxNow,
        startOffsetSec: exactOffsetSec,
        durationSec: effectiveDurSec,
      };
      this.activeTrack = trackTiming;

      this.activeVoiceSources.add(source);
      source.onended = () => {
        this.activeVoiceSources.delete(source);
        if (this.activeTrack === trackTiming) {
          this.activeTrack = null;
        }
        try {
          source.disconnect();
        } catch {
          // ignore
        }
      };

      const bufferOffsetSec = exactOffsetSec * playbackRate;
      const remainingAllowedSec = Math.max(0.01, effectiveDurSec - exactOffsetSec);
      if (scaledBufDurSec > sceneDurSec + 0.02) {
        source.start(0, bufferOffsetSec, remainingAllowedSec);
      } else {
        source.start(0, bufferOffsetSec);
      }
      return true;
    };

    const cached = this.decodedCache.get(blobId);
    if (cached) {
      return Promise.resolve(startFromBuffer(cached, 0));
    }

    this.loadingSceneId = scene.id;
    return options
      .loadAudioBuffer(blobId)
      .then((decoded) => {
        if (this.loadingSceneId === scene.id) {
          this.loadingSceneId = null;
        }
        if (!decoded || this.disposed || mySessionId !== this.playbackSessionId) {
          return false;
        }
        this.decodedCache.set(blobId, decoded);
        const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const decodeLagSec = Math.max(0, (nowMs - requestWallMs) / 1000);
        return startFromBuffer(decoded, decodeLagSec);
      })
      .catch(() => {
        if (this.loadingSceneId === scene.id) {
          this.loadingSceneId = null;
        }
        return false;
      });
  }
}
