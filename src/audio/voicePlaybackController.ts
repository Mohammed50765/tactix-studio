import type { ReelScene } from '../schema/projectSchema';
import { createBroadcastMasteringChain } from './voiceMastering';

export interface VoiceSyncOptions {
  broadcastEqEnabled: boolean;
  loadAudioBuffer: (audioBlobId: string) => Promise<AudioBuffer | null>;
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
 */
export class VoicePlaybackController {
  private readonly activeVoiceSources = new Set<AudioBufferSourceNode>();
  private readonly decodedCache = new Map<string, AudioBuffer>();
  private lastTriggeredSceneId: string | null = null;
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
  }

  /**
   * Immediately halts & disconnects every active voiceover source and invalidates any pending async loads.
   */
  public stopAllVoiceovers(): void {
    this.playbackSessionId += 1;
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
   * Permanently disposes this controller instance (called from React `useEffect` cleanup).
   */
  public dispose(): void {
    this.disposed = true;
    this.resetPass();
    this.decodedCache.clear();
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

      const exactOffsetSec = Math.max(0, requestedOffsetSec + Math.max(0, elapsedSinceRequestSec));
      if (exactOffsetSec >= buffer.duration) {
        return false;
      }

      // Belt-and-suspenders guard: guarantee zero overlapping voiceover sources
      this.stopActiveNodesOnly();

      const source = audioCtx.createBufferSource();
      source.buffer = buffer;

      if (options.broadcastEqEnabled) {
        const chain = createBroadcastMasteringChain(audioCtx);
        source.connect(chain.input);
        chain.output.connect(audioCtx.destination);
      } else {
        source.connect(audioCtx.destination);
      }

      this.activeVoiceSources.add(source);
      source.onended = () => {
        this.activeVoiceSources.delete(source);
        try {
          source.disconnect();
        } catch {
          // ignore
        }
      };

      source.start(0, exactOffsetSec);
      return true;
    };

    const cached = this.decodedCache.get(blobId);
    if (cached) {
      return Promise.resolve(startFromBuffer(cached, 0));
    }

    return options
      .loadAudioBuffer(blobId)
      .then((decoded) => {
        if (!decoded || this.disposed || mySessionId !== this.playbackSessionId) {
          return false;
        }
        this.decodedCache.set(blobId, decoded);
        const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const decodeLagSec = Math.max(0, (nowMs - requestWallMs) / 1000);
        return startFromBuffer(decoded, decodeLagSec);
      })
      .catch(() => false);
  }
}
