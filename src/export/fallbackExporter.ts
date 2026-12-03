import { renderOfflineMasterMix } from '../audio/offlineMixer';
import { buildRenderCaches } from '../engine/caches';
import { type RenderAssets, renderFrame } from '../engine/renderer';
import { getTheme } from '../engine/themes';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../schema/defaults';
import { type ReelProject, getTotalDurationMs } from '../schema/projectSchema';
import type { ExportProgress, ExportResult } from './mp4Exporter';

interface FallbackExportOptions {
  fps: 30 | 60;
  enableBroadcastEq?: boolean;
  enableSfx?: boolean;
  assets?: RenderAssets;
  signal?: AbortSignal;
  onProgress?: (p: ExportProgress) => void;
}

export function selectSupportedMediaRecorderMime(): { mimeType: string; ext: 'mp4' | 'webm' } | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates: Array<{ mimeType: string; ext: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mimeType: 'video/mp4', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return null;
}

/**
 * Graceful MediaRecorder fallback (video/mp4 -> video/webm) ONLY when WebCodecs VideoEncoder is unavailable.
 */
export async function exportViaMediaRecorder(
  project: ReelProject,
  options: FallbackExportOptions
): Promise<ExportResult> {
  const { fps, enableBroadcastEq = true, enableSfx = true, assets = {}, signal, onProgress } =
    options;

  const picked = selectSupportedMediaRecorderMime();
  if (!picked) {
    throw new Error('المتصفح لا يدعم تصدير الفيديو [EXPORT/CODEC_UNSUPPORTED]');
  }

  const totalDurationMs = Math.max(1500, getTotalDurationMs(project));
  const totalFrames = Math.max(1, Math.ceil((totalDurationMs / 1000) * fps));

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر إنشاء سياق الرسم للتصدير [EXPORT/CANVAS_ERROR]');
  }

  const videoStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream(videoStream.getVideoTracks());

  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;

  try {
    if (typeof OfflineAudioContext !== 'undefined' && typeof AudioContext !== 'undefined') {
      const masterAudio = await renderOfflineMasterMix(project, {
        sampleRate: 48000,
        enableBroadcastEq,
        enableSfx,
      });
      audioCtx = new AudioContext({ sampleRate: 48000 });
      const dest = audioCtx.createMediaStreamDestination();
      audioSource = audioCtx.createBufferSource();
      audioSource.buffer = masterAudio;
      audioSource.connect(dest);
      for (const track of dest.stream.getAudioTracks()) {
        combinedStream.addTrack(track);
      }
    }

    const recorder = new MediaRecorder(combinedStream, {
      mimeType: picked.mimeType,
      videoBitsPerSecond: fps === 60 ? 8_000_000 : 5_500_000,
    });

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    const stopPromise = new Promise<Blob>((resolve, reject) => {
      recorder.onerror = () => reject(new Error('فشل تسجيل الفيديو [EXPORT/RECORDER_ERROR]'));
      recorder.onstop = () => resolve(new Blob(chunks, { type: picked.mimeType }));
    });

    const theme = getTheme(project.themeId);
    let caches = buildRenderCaches(theme);

    recorder.start(200);
    audioSource?.start(0);

    const startTime = performance.now();
    await new Promise<void>((resolve, reject) => {
      let rafId = 0;
      const onAbort = (): void => {
        cancelAnimationFrame(rafId);
        reject(new Error('تم إلغاء التصدير [EXPORT/CANCELLED]'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      const step = (): void => {
        if (signal?.aborted) {
          onAbort();
          return;
        }
        const elapsedMs = performance.now() - startTime;
        const clampedMs = Math.min(totalDurationMs, elapsedMs);
        caches = renderFrame(ctx, clampedMs, project, theme, caches, {
          ...assets,
          showSafeZone: false,
          showProfileSquareCrop: false,
          selectedPlayerId: undefined,
        });

        const currentFrame = Math.min(totalFrames, Math.floor((clampedMs / 1000) * fps));
        onProgress?.({
          phase: 'rendering',
          currentFrame,
          totalFrames,
          percent: Math.min(96, Math.round((clampedMs / totalDurationMs) * 96)),
          etaSec: Math.max(0, Math.ceil((totalDurationMs - clampedMs) / 1000)),
          engine: 'mediarecorder',
        });

        if (elapsedMs >= totalDurationMs) {
          signal?.removeEventListener('abort', onAbort);
          resolve();
          return;
        }
        rafId = requestAnimationFrame(step);
      };

      rafId = requestAnimationFrame(step);
    });

    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    const blob = await stopPromise;

    onProgress?.({
      phase: 'done',
      currentFrame: totalFrames,
      totalFrames,
      percent: 100,
      etaSec: 0,
      engine: 'mediarecorder',
    });

    const safeName = project.name.trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_') || 'tactix_reel';
    return {
      blob,
      filename: `${safeName}.${picked.ext}`,
      mimeType: picked.mimeType,
      engine: 'mediarecorder',
    };
  } finally {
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
