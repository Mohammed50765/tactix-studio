import { renderOfflineMasterMixWithSync } from '../audio/offlineMixer';
import { buildRenderCaches } from '../engine/caches';
import { type RenderAssets, renderFrame } from '../engine/renderer';
import { getTheme } from '../engine/themes';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../schema/defaults';
import { type ReelProject, getTotalDurationMs } from '../schema/projectSchema';
import type { ExportProgress, ExportResult } from './mp4Exporter';

export interface FallbackExportOptions {
  fps: 30 | 60;
  enableBroadcastEq?: boolean;
  enableSfx?: boolean;
  assets?: RenderAssets;
  signal?: AbortSignal;
  onProgress?: (p: ExportProgress) => void;
  webCodecsFallbackReason?: string;
}

export interface ExportErrorLike extends Error {
  code: string;
  technicalDetail: string;
  isCancelled: boolean;
}

function createFallbackError(
  code: string,
  userMessage: string,
  technicalDetail: string,
  isCancelled = false
): ExportErrorLike {
  const err = new Error(`${userMessage} [${code}]`) as ExportErrorLike;
  err.name = 'ExportError';
  err.code = code;
  err.technicalDetail = technicalDetail;
  err.isCancelled = isCancelled;
  return err;
}

export function selectSupportedMediaRecorderMime(): { mimeType: string; ext: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  const candidates: Array<{ mimeType: string; ext: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.64002a,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1.4d002a,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(c.mimeType)) {
        return c;
      }
    } catch {
      // ignore invalid MIME check errors on older browsers
    }
  }
  return null;
}

/**
 * Graceful MediaRecorder fallback (video/mp4 -> video/webm) using `MediaRecorder.isTypeSupported`
 * ONLY when WebCodecs VideoEncoder / H.264 Level 4.2 is unavailable on the device.
 */
export async function exportViaMediaRecorder(
  project: ReelProject,
  options: FallbackExportOptions
): Promise<ExportResult> {
  const {
    fps,
    enableBroadcastEq = true,
    enableSfx = true,
    assets = {},
    signal,
    onProgress,
    webCodecsFallbackReason,
  } = options;

  if (signal?.aborted) {
    throw createFallbackError(
      'EXPORT/CANCELLED',
      'تم إلغاء التصدير قبل البدء.',
      'AbortSignal was already aborted before MediaRecorder fallback started',
      true
    );
  }

  const picked = selectSupportedMediaRecorderMime();
  if (!picked) {
    const detail = [
      'MediaRecorder.isTypeSupported returned false for all MP4/WebM MIME types.',
      webCodecsFallbackReason ? `WebCodecs: ${webCodecsFallbackReason}` : null,
    ]
      .filter(Boolean)
      .join(' | ');
    throw createFallbackError(
      'EXPORT/CODEC_UNSUPPORTED',
      'المتصفح لا يدعم WebCodecs أو MediaRecorder لتصدير الفيديو.',
      detail
    );
  }

  const totalDurationMs = Math.max(1500, getTotalDurationMs(project));
  const totalFrames = Math.max(1, Math.ceil((totalDurationMs / 1000) * fps));

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw createFallbackError(
      'EXPORT/CANVAS_ERROR',
      'تعذر إنشاء سياق الرسم للتصدير.',
      'HTMLCanvasElement.getContext("2d") returned null in MediaRecorder fallback'
    );
  }

  if (typeof canvas.captureStream !== 'function') {
    throw createFallbackError(
      'EXPORT/CAPTURE_UNSUPPORTED',
      'المتصفح لا يدعم التقاط إطارات اللوحة (captureStream).',
      `canvas.captureStream is undefined | ${webCodecsFallbackReason ?? 'no WebCodecs'}`
    );
  }

  const videoStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream(videoStream.getVideoTracks());

  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  let audioIncluded = false;
  let exportedAudioDurationsMs: Record<string, number> | undefined;
  let activeRecorder: MediaRecorder | null = null;
  let recorderStarted = false;
  let recordingStopPromise: Promise<Blob> | null = null;

  try {
    if (typeof OfflineAudioContext !== 'undefined' && typeof AudioContext !== 'undefined') {
      try {
        const mixResult = await renderOfflineMasterMixWithSync(project, {
          sampleRate: 48000,
          enableBroadcastEq,
          enableSfx,
        });
        exportedAudioDurationsMs = mixResult.sceneAudioDurationsMs;
        audioCtx = new AudioContext({ sampleRate: 48000 });
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume().catch(() => undefined);
        }
        const dest = audioCtx.createMediaStreamDestination();
        audioSource = audioCtx.createBufferSource();
        audioSource.buffer = mixResult.buffer;
        audioSource.connect(dest);
        for (const track of dest.stream.getAudioTracks()) {
          combinedStream.addTrack(track);
          audioIncluded = true;
        }
      } catch {
        // Continue video-only MediaRecorder export if audio track init fails
        audioIncluded = false;
        exportedAudioDurationsMs = undefined;
      }
    }

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(combinedStream, {
        mimeType: picked.mimeType,
        videoBitsPerSecond: fps === 60 ? 8_000_000 : 5_500_000,
      });
    } catch (err) {
      const reason = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      throw createFallbackError(
        'EXPORT/RECORDER_INIT_ERROR',
        'تعذر تهيئة مسجّل الفيديو البديل (MediaRecorder).',
        `mimeType=${picked.mimeType} | ${reason}`
      );
    }
    activeRecorder = recorder;

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    let recorderError: ExportErrorLike | null = null;
    const stopPromise = new Promise<Blob>((resolve, reject) => {
      recorder.onerror = (ev) => {
        const mediaErr = (ev as Event & { error?: DOMException }).error;
        const detail = mediaErr
          ? `${mediaErr.name}: ${mediaErr.message}`
          : `MediaRecorder error event (mimeType=${picked.mimeType})`;
        recorderError = createFallbackError(
          'EXPORT/RECORDER_ERROR',
          'حدث خطأ أثناء تسجيل الفيديو عبر MediaRecorder.',
          detail
        );
        reject(recorderError);
      };
      recorder.onstop = () => resolve(new Blob(chunks, { type: picked.mimeType }));
    });
    recordingStopPromise = stopPromise;
    // The recorder may fail while the animation loop is still active. Mark the rejection
    // handled immediately; the frame loop and finalizer will surface/consume it explicitly.
    void stopPromise.catch(() => undefined);

    const theme = getTheme(project.themeId);
    let caches = buildRenderCaches(theme);

    recorder.start(200);
    recorderStarted = true;
    audioSource?.start(0);

    const startTime = performance.now();
    await new Promise<void>((resolve, reject) => {
      let rafId = 0;
      const cleanup = (): void => {
        cancelAnimationFrame(rafId);
        signal?.removeEventListener('abort', onAbort);
      };
      const onAbort = (): void => {
        cleanup();
        reject(
          createFallbackError(
            'EXPORT/CANCELLED',
            'تم إلغاء التصدير بناءً على طلبك.',
            'AbortSignal triggered during MediaRecorder capture loop',
            true
          )
        );
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      const step = (): void => {
        if (signal?.aborted) {
          onAbort();
          return;
        }
        if (recorderError) {
          cleanup();
          reject(recorderError);
          return;
        }

        try {
          const elapsedMs = performance.now() - startTime;
          const clampedMs = Math.min(totalDurationMs, elapsedMs);
          caches = renderFrame(ctx, clampedMs, project, theme, caches, {
            ...assets,
            showSafeZone: false,
            showProfileSquareCrop: false,
            selectedPlayerId: undefined,
            captionSync: {
              isExporting: true,
              isPlaying: true,
              exportedAudioDurationsMs,
            },
          });

          const currentFrame = Math.min(totalFrames, Math.floor((clampedMs / 1000) * fps));
          onProgress?.({
            phase: 'rendering',
            currentFrame,
            totalFrames,
            percent: Math.min(96, Math.round((clampedMs / totalDurationMs) * 96)),
            etaSec: Math.max(0, Math.ceil((totalDurationMs - clampedMs) / 1000)),
            engine: 'mediarecorder',
            width: CANVAS_WIDTH,
            height: CANVAS_HEIGHT,
            fps,
            codec: picked.mimeType,
            downgradedTo720p: false,
          });

          if (elapsedMs >= totalDurationMs) {
            cleanup();
            resolve();
            return;
          }
          rafId = requestAnimationFrame(step);
        } catch (error) {
          cleanup();
          reject(error);
        }
      };

      rafId = requestAnimationFrame(step);
    });

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const blob = await stopPromise;
    recorderStarted = false;

    if (blob.size === 0) {
      throw createFallbackError(
        'EXPORT/EMPTY_OUTPUT',
        'لم يتم إنتاج أي بيانات فيديو من MediaRecorder.',
        `MediaRecorder stopped with 0 bytes (mimeType=${picked.mimeType})`
      );
    }

    onProgress?.({
      phase: 'done',
      currentFrame: totalFrames,
      totalFrames,
      percent: 100,
      etaSec: 0,
      engine: 'mediarecorder',
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      fps,
      codec: picked.mimeType,
      downgradedTo720p: false,
    });

    const safeName =
      project.name
        .trim()
        .replace(/[\\/:*?"<>|]+/g, '')
        .replace(/\s+/g, '_') || 'tactix_reel';
    return {
      blob,
      filename: `${safeName}.${picked.ext}`,
      mimeType: picked.mimeType,
      engine: 'mediarecorder',
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      fps,
      codec: picked.mimeType,
      audioIncluded,
      downgradedTo720p: false,
    };
  } finally {
    if (recorderStarted && activeRecorder && activeRecorder.state !== 'inactive') {
      try {
        activeRecorder.stop();
      } catch {
        // The stream may already be stopping after a MediaRecorder error.
      }
    }
    if (recorderStarted && recordingStopPromise) {
      await recordingStopPromise.catch(() => undefined);
    }
    try {
      audioSource?.stop();
    } catch {
      // ignore if already stopped
    }
    for (const t of combinedStream.getTracks()) {
      t.stop();
    }
    for (const t of videoStream.getTracks()) {
      t.stop();
    }
    if (audioCtx) {
      await audioCtx.close().catch(() => undefined);
    }
  }
}
