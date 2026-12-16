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
import { evaluateMaydan7v7Break231Frame } from './choreography7v7Break231';
import { evaluateMaydan8v8_331Frame } from './choreography8v8_331';
import {
  VIRAL_3ROLES_FIXED_FPS,
  Viral3RolesEvalOptions,
  evaluateMaydanViral3RolesFrame,
} from './choreographyViral3Roles';
import {
  BuildOut331EvalOptions,
  evaluateMaydanBuildOut331Frame,
} from './choreographyBuildOut331';
import { evaluateMaydanSidelineTrapFrame } from './choreographySidelineTrap6v6';
import { evaluateMaydanPedriBellinghamFrame } from './choreographyPedriBellingham';
import { ClassicStudioLanguage, getLocalizedClassicPreset, localizeClassicFrame } from './classicEnglish';
import { MAYDAN_PRESETS, MaydanPresetId } from './presets';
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
  fps?: number;
  viralOptions?: Viral3RolesEvalOptions;
  buildOut331Options?: BuildOut331EvalOptions;
  language?: ClassicStudioLanguage;
  canvasWidth?: number;
  canvasHeight?: number;
  filenameSlug?: string;
  customFrameEvaluator?: (timeSec: number) => MaydanFrameState;
  customSfxCues?: ScheduledNaturalSfx[];
  playerImages?: Record<string, HTMLImageElement | null>;
  playerAssetsMeta?: Record<string, { isCutout: boolean }>;
  microSfxEnabled?: boolean;
  studioBroadcastMode?: boolean;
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

async function resolveSupportedVideoConfig(
  width: number,
  height: number,
  framerate: number
): Promise<VideoEncoderConfig> {
  const candidates: VideoEncoderConfig[] = [
    {
      codec: 'avc1.640028', // H.264 High Profile Level 4.0 (Instagram Reels optimal)
      width,
      height,
      bitrate: framerate >= 60 ? 10_000_000 : 8_000_000,
      framerate,
      avc: { format: 'avc' },
    },
    {
      codec: 'avc1.4d0028', // Main Profile Level 4.0 fallback
      width,
      height,
      bitrate: framerate >= 60 ? 10_000_000 : 8_000_000,
      framerate,
      avc: { format: 'avc' },
    },
    {
      codec: 'avc1.420028', // Baseline Level 4.0 fallback
      width,
      height,
      bitrate: 7_500_000,
      framerate,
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
    fps,
    viralOptions,
    buildOut331Options,
    language = 'ar',
    canvasWidth = CANVAS_W,
    canvasHeight = CANVAS_H,
    filenameSlug,
    customFrameEvaluator,
    customSfxCues,
    playerImages,
    playerAssetsMeta,
    microSfxEnabled = true,
    studioBroadcastMode = true,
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

  const exportFps = fps ?? (presetId === 'fc-viral-3roles' ? VIRAL_3ROLES_FIXED_FPS : EXPORT_FPS);
  const scheduleOrBeats = sceneSchedule ?? beatEnds;
  // voiceBuffer is pre-baked at the effective sped-up duration (or divided by playbackRate if unbaked)
  // so finalAudioDuration stops immediately after the last word with zero trailing silence.
  const rawDuration = voiceBuffer ? voiceBuffer.duration : getTotalDuration(scheduleOrBeats);
  const finalAudioDuration = computeEffectiveExportDuration(rawDuration, playbackRate);
  const totalFrames = Math.max(1, Math.floor(finalAudioDuration * exportFps));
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
    microSfxEnabled,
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

  const videoConfig = await resolveSupportedVideoConfig(canvasWidth, canvasHeight, exportFps);
  checkAbort();

  // 3. Configure mp4-muxer
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width: canvasWidth,
      height: canvasHeight,
      frameRate: exportFps,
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

  const frameDurationUs = Math.round(1_000_000 / exportFps);

  try {
    for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
      checkAbort();
      if (encoderError) throw encoderError;

      const t = frameIdx / exportFps;
      const rawFrameState = customFrameEvaluator
        ? customFrameEvaluator(t)
        : presetId === 'build-out-331'
          ? evaluateMaydanBuildOut331Frame(t, scheduleOrBeats, subtitleLines, buildOut331Options)
          : presetId === 'sideline-trap-6v6'
            ? evaluateMaydanSidelineTrapFrame(t, scheduleOrBeats, subtitleLines)
            : presetId === 'pedri-vs-bellingham'
              ? evaluateMaydanPedriBellinghamFrame(t, scheduleOrBeats, subtitleLines)
              : presetId === 'fc-viral-3roles'
                ? evaluateMaydanViral3RolesFrame(t, scheduleOrBeats, subtitleLines, viralOptions)
                : presetId === '8v8-331'
                  ? evaluateMaydan8v8_331Frame(t, scheduleOrBeats, subtitleLines)
                  : presetId === '7v7-break-231'
                    ? evaluateMaydan7v7Break231Frame(t, scheduleOrBeats, subtitleLines)
                    : presetId === '7v7-321'
                      ? evaluateMaydan7v7_321Frame(t, scheduleOrBeats, subtitleLines)
                      : presetId === 'position-001'
                        ? evaluateMaydanPosition001Frame(t, scheduleOrBeats, subtitleLines)
                        : presetId === 'blind-side-001'
                          ? evaluateMaydanBlindSideFrame(t, scheduleOrBeats, subtitleLines)
                          : presetId === '5v5-121'
                            ? evaluateMaydan5v5Frame(t, scheduleOrBeats, subtitleLines)
                            : evaluateMaydanFrame(t, scheduleOrBeats, subtitleLines);
      const frameState = customFrameEvaluator
        ? rawFrameState
        : localizeClassicFrame(rawFrameState, language);
      const sceneCount = MAYDAN_PRESETS[presetId]?.scenes.length ?? 6;
      const computedSceneTag =
        frameState.broadcastHud?.sceneTag ||
        `${language === 'en' ? 'Scene' : 'السيناريو'} ${frameState.sceneIndex + 1}/${sceneCount}`;
      const localizedSceneTitle = getLocalizedClassicPreset(presetId, language).sceneLabels[frameState.sceneIndex] ?? '';
      renderMaydanFrame(ctx, frameState, {
        showSubtitles,
        width: canvasWidth,
        height: canvasHeight,
        playerImages,
        playerAssetsMeta,
        studioBroadcastMode,
        sceneTag: computedSceneTag,
        sceneTitle: localizedSceneTitle,
      });

      const timestampUs = Math.round((frameIdx / exportFps) * 1_000_000);
      const videoFrame = new VideoFrame(offscreen, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });

      const keyFrame = frameIdx % (exportFps * 2) === 0;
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
    (presetId === 'build-out-331'
      ? 'maydan-break-high-press-331'
      : presetId === 'sideline-trap-6v6'
        ? 'maydan-6v6-sideline-trap'
        : presetId === 'pedri-vs-bellingham'
          ? 'maydan-pedri-vs-bellingham'
          : presetId === 'fc-viral-3roles'
        ? 'fc-ar-viral-3roles-v1'
        : presetId === '8v8-331'
          ? 'maydan-8v8-331-tactics'
          : presetId === '7v7-321'
            ? 'maydan-7v7-321-secret'
            : presetId === 'position-001'
              ? 'maydan-position-intelligence-ep001'
              : presetId === 'blind-side-001'
                ? 'maydan-blind-side-movement-reel-001'
                : presetId === '5v5-121'
                  ? 'maydan-5v5-121-diamond'
                  : 'maydan-6v6-231');
  const langSuffix = language === 'en' && !slug.endsWith('-en') ? '-en' : '';
  return {
    blob,
    filename: `${slug}${langSuffix}-${canvasWidth}x${canvasHeight}.mp4`,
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
