import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import {
  BeatEndsTuple,
  EXPORT_FPS,
  SceneSchedule,
  TARGET_AUDIO_SAMPLE_RATE,
  getTotalDuration,
} from './beats';
import { renderOfflineMixedAudio, ScheduledNaturalSfx } from './audioEngine';
import { evaluateMaydanFrame, MaydanFrameState } from './choreography';
import { evaluateMaydan5v5Frame } from './choreography5v5';
import { evaluateMaydanBlindSideFrame } from './choreographyBlindSide';
import { evaluateMaydanPosition001Frame } from './choreographyPosition001';
import { evaluateMaydan7v7_321Frame } from './choreography7v7_321';
import { MaydanPresetId } from './presets';
import { CANVAS_H, CANVAS_W, renderMaydanFrame } from './renderer';

export interface Mp4ExportProgress {
  phase: 'audio' | 'video' | 'muxing';
  pct: number; // 0..100
  frame: number;
  totalFrames: number;
}

export interface Mp4ExportParams {
  beatEnds: BeatEndsTuple;
  sceneSchedule?: SceneSchedule | null;
  subtitleLines: string[];
  showSubtitles: boolean;
  sfxVolume: number;
  voiceBuffer: AudioBuffer | null;
  playbackRate?: number;
  presetId?: MaydanPresetId;
  canvasWidth?: number;
  canvasHeight?: number;
  filenameSlug?: string;
  customFrameEvaluator?: (timeSec: number) => MaydanFrameState;
  customSfxCues?: ScheduledNaturalSfx[];
  playerImages?: Record<string, HTMLImageElement | null>;
  playerAssetsMeta?: Record<string, { isCutout: boolean }>;
  onProgress: (info: Mp4ExportProgress) => void;
  signal?: AbortSignal;
}

export interface Mp4ExportResult {
  blob: Blob;
  filename: string;
  frameCount: number;
  durationSec: number;
}

/**
 * Computes the strict effective export duration for an audio track, dividing by playbackRate
 * when unbaked so the exported MP4 never extends to the unsped audio duration.
 */
export function computeEffectiveExportDuration(
  audioDurationSec: number,
  playbackRate = 1.0
): number {
  const safeDur = Math.max(0.5, Number.isFinite(audioDurationSec) ? audioDurationSec : 0.5);
  const safeRate = Math.max(0.5, Math.min(2.0, Number.isFinite(playbackRate) ? playbackRate : 1.0));
  return Number((safeDur / safeRate).toFixed(4));
}

export function isWebCodecsMp4Supported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof AudioEncoder !== 'undefined' &&
    typeof AudioData !== 'undefined'
  );
}

async function resolveSupportedVideoConfig(width: number, height: number): Promise<VideoEncoderConfig> {
  const candidates: VideoEncoderConfig[] = [
    {
      codec: 'avc1.640028', // H.264 High Profile Level 4.0 (Instagram Reels optimal)
      width,
      height,
      bitrate: 8_000_000,
      framerate: EXPORT_FPS,
      avc: { format: 'avc' },
    },
    {
      codec: 'avc1.4d0028', // Main Profile Level 4.0 fallback
      width,
      height,
      bitrate: 8_000_000,
      framerate: EXPORT_FPS,
      avc: { format: 'avc' },
    },
    {
      codec: 'avc1.420028', // Baseline Level 4.0 fallback
      width,
      height,
      bitrate: 7_500_000,
      framerate: EXPORT_FPS,
      avc: { format: 'avc' },
    },
  ];

  for (const cfg of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported(cfg);
      if (support.supported) {
        return cfg;
      }
    } catch {
      // Try next profile
    }
  }
  return candidates[0]!;
}

/**
 * Exports a deterministic 30 FPS Instagram/Feed/Wide MP4 using:
 * - mp4-muxer (ArrayBufferTarget, fastStart: 'in-memory')
 * - WebCodecs VideoEncoder (H.264 avc1.640028)
 * - WebCodecs AudioEncoder (AAC mp4a.40.2) fed from OfflineAudioContext
 */
export async function exportMaydanMp4(params: Mp4ExportParams): Promise<Mp4ExportResult> {
  const {
    beatEnds,
    sceneSchedule,
    subtitleLines,
    showSubtitles,
    sfxVolume,
    voiceBuffer,
    playbackRate = 1.0,
    presetId = '7v7-231',
    canvasWidth = CANVAS_W,
    canvasHeight = CANVAS_H,
    filenameSlug,
    customFrameEvaluator,
    customSfxCues,
    playerImages,
    playerAssetsMeta,
    onProgress,
    signal,
  } = params;

  if (!isWebCodecsMp4Supported()) {
    throw new Error(
      'هذا المتصفح لا يدعم WebCodecs (VideoEncoder/AudioEncoder). يرجى استخدام Chrome أو Edge الحديث.'
    );
  }

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const checkAbort = () => {
    if (signal?.aborted) {
      throw new DOMException('تم إلغاء التصدير.', 'AbortError');
    }
  };

  const scheduleOrBeats = sceneSchedule ?? beatEnds;
  // voiceBuffer is pre-baked at the effective sped-up duration (or divided by playbackRate if unbaked)
  // so finalAudioDuration stops immediately after the last word with zero trailing silence.
  const rawDuration = voiceBuffer ? voiceBuffer.duration : getTotalDuration(scheduleOrBeats);
  const finalAudioDuration = computeEffectiveExportDuration(rawDuration, playbackRate);
  const totalFrames = Math.max(1, Math.floor(finalAudioDuration * EXPORT_FPS));
  const audioSampleRate = TARGET_AUDIO_SAMPLE_RATE;

  onProgress({ phase: 'audio', pct: 2, frame: 0, totalFrames });
  checkAbort();

  // 1. Offline stereo 48kHz audio mix (stitched 48kHz voiceover + ultra-low turf ambience + scene-locked SFX)
  const mixedAudio = await renderOfflineMixedAudio({
    beatEndsOrSchedule: scheduleOrBeats,
    sfxVolume,
    voiceBuffer,
    sampleRate: audioSampleRate,
    durationSecOverride: finalAudioDuration,
    presetId,
    customSfxCues,
  });
  checkAbort();

  // 2. Check AAC encoder support
  const audioConfig: AudioEncoderConfig = {
    codec: 'mp4a.40.2',
    numberOfChannels: 2,
    sampleRate: audioSampleRate,
    bitrate: 128_000,
  };
  let includeAudio = false;
  try {
    const aSupport = await AudioEncoder.isConfigSupported(audioConfig);
    includeAudio = Boolean(aSupport.supported);
  } catch {
    includeAudio = false;
  }

  const videoConfig = await resolveSupportedVideoConfig(canvasWidth, canvasHeight);
  checkAbort();

  // 3. Configure mp4-muxer
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width: canvasWidth,
      height: canvasHeight,
      frameRate: EXPORT_FPS,
    },
    ...(includeAudio
      ? {
          audio: {
            codec: 'aac',
            numberOfChannels: 2,
            sampleRate: audioSampleRate,
          },
        }
      : {}),
    fastStart: 'in-memory',
  });

  let encoderError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });
  videoEncoder.configure(videoConfig);

  let audioEncoder: AudioEncoder | null = null;
  if (includeAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        muxer.addAudioChunk(chunk, meta);
      },
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });
    audioEncoder.configure(audioConfig);
  }

  // 4. Encode stereo AudioData chunks strictly clamped to finalAudioDuration (zero silent tail)
  if (audioEncoder) {
    const left = mixedAudio.getChannelData(0);
    const right = mixedAudio.numberOfChannels > 1 ? mixedAudio.getChannelData(1) : left;
    const maxAudioSamples = Math.min(
      mixedAudio.length,
      Math.max(1, Math.round(finalAudioDuration * audioSampleRate))
    );
    const chunkFrames = 4096;

    for (let offset = 0; offset < maxAudioSamples; offset += chunkFrames) {
      checkAbort();
      if (encoderError) throw encoderError;

      const count = Math.min(chunkFrames, maxAudioSamples - offset);
      const planar = new Float32Array(count * 2);
      planar.set(left.subarray(offset, offset + count), 0);
      planar.set(right.subarray(offset, offset + count), count);

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate: audioSampleRate,
        numberOfFrames: count,
        numberOfChannels: 2,
        timestamp: Math.round((offset / audioSampleRate) * 1_000_000),
        data: planar,
      });

      audioEncoder.encode(audioData);
      audioData.close();

      while (audioEncoder.encodeQueueSize > 12) {
        await new Promise((r) => setTimeout(r, 4));
      }
    }
    await audioEncoder.flush();
    audioEncoder.close();
  }

  // 5. Render deterministic frame-by-frame Canvas2D frames at exact 30 FPS timestamps
  const offscreen = document.createElement('canvas');
  offscreen.width = canvasWidth;
  offscreen.height = canvasHeight;
  const ctx = offscreen.getContext('2d', { alpha: false });
  if (!ctx) {
    videoEncoder.close();
    throw new Error('تعذر إنشاء سياق Canvas للتصدير.');
  }

  const frameDurationUs = Math.round(1_000_000 / EXPORT_FPS);

  try {
    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      checkAbort();
      if (encoderError) throw encoderError;

      const t = frameIdx / EXPORT_FPS;
      const frameState = customFrameEvaluator
        ? customFrameEvaluator(t)
        : presetId === '7v7-321'
          ? evaluateMaydan7v7_321Frame(t, scheduleOrBeats, subtitleLines)
          : presetId === 'position-001'
            ? evaluateMaydanPosition001Frame(t, scheduleOrBeats, subtitleLines)
            : presetId === 'blind-side-001'
              ? evaluateMaydanBlindSideFrame(t, scheduleOrBeats, subtitleLines)
              : presetId === '5v5-121'
                ? evaluateMaydan5v5Frame(t, scheduleOrBeats, subtitleLines)
                : evaluateMaydanFrame(t, scheduleOrBeats, subtitleLines);
      renderMaydanFrame(ctx, frameState, {
        showSubtitles,
        width: canvasWidth,
        height: canvasHeight,
        playerImages,
        playerAssetsMeta,
      });

      const timestampUs = Math.round((frameIdx / EXPORT_FPS) * 1_000_000);
      const videoFrame = new VideoFrame(offscreen, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });

      const keyFrame = frameIdx % (EXPORT_FPS * 2) === 0;
      videoEncoder.encode(videoFrame, { keyFrame });
      videoFrame.close();

      while (videoEncoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 4));
      }

      if (frameIdx % 4 === 0 || frameIdx === totalFrames - 1) {
        const pct = Math.min(98, Math.round(6 + ((frameIdx + 1) / totalFrames) * 92));
        onProgress({
          phase: 'video',
          pct,
          frame: frameIdx + 1,
          totalFrames,
        });
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    checkAbort();
    onProgress({ phase: 'muxing', pct: 99, frame: totalFrames, totalFrames });
    await videoEncoder.flush();
    videoEncoder.close();
  } catch (err) {
    try {
      videoEncoder.close();
    } catch {
      // Ignore already closed
    }
    throw err;
  }

  muxer.finalize();
  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  onProgress({ phase: 'muxing', pct: 100, frame: totalFrames, totalFrames });

  const slug =
    filenameSlug ??
    (presetId === '7v7-321'
      ? 'maydan-7v7-321-secret'
      : presetId === 'position-001'
        ? 'maydan-position-intelligence-ep001'
        : presetId === 'blind-side-001'
          ? 'maydan-blind-side-movement-reel-001'
          : presetId === '5v5-121'
            ? 'maydan-5v5-121-diamond'
            : 'maydan-6v6-231');
  return {
    blob,
    filename: `${slug}-${canvasWidth}x${canvasHeight}.mp4`,
    frameCount: totalFrames,
    durationSec: finalAudioDuration,
  };
}

export function downloadMp4Blob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1500);
}
