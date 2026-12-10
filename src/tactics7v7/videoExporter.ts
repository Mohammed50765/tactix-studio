import { TacticCard, TOTAL_DURATION_SEC } from './cards';
import { TacticsAudioEngine, findTriggeredSfxCues } from './audioEngine';
import { CANVAS_HEIGHT, CANVAS_WIDTH, renderTacticsFrame } from './renderer';
import { evaluateTacticsFrame } from './timeline';

export interface SelectedExportCodec {
  mimeType: string;
  extension: 'mp4' | 'webm';
}

export interface ExportProgressInfo {
  progressPct: number; // 0..100
  elapsedSec: number;
  totalSec: number;
}

export interface ExportVideoParams {
  cards: TacticCard[];
  handle: string;
  audioEngine: TacticsAudioEngine;
  onProgress: (info: ExportProgressInfo) => void;
  signal?: AbortSignal;
}

export interface ExportVideoResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  extension: 'mp4' | 'webm';
}

export function pickPreferredExportMimeType(
  isTypeSupported: (mime: string) => boolean
): SelectedExportCodec {
  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];

  for (const c of candidates) {
    try {
      if (isTypeSupported(c.mimeType)) {
        return c;
      }
    } catch {
      // Ignore unsupported probe
    }
  }
  return { mimeType: 'video/webm', extension: 'webm' };
}

export async function exportTacticsVideo1080x1920(
  params: ExportVideoParams
): Promise<ExportVideoResult> {
  const { cards, handle, audioEngine, onProgress, signal } = params;

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  await audioEngine.ensureContext();
  audioEngine.startKeepaliveForExport();

  const offscreen = document.createElement('canvas');
  offscreen.width = CANVAS_WIDTH;
  offscreen.height = CANVAS_HEIGHT;
  const ctx = offscreen.getContext('2d', { alpha: false });
  if (!ctx) {
    audioEngine.stopKeepaliveForExport();
    throw new Error('تعذر إنشاء سياق الرسم للتصدير.');
  }

  const codec = pickPreferredExportMimeType((m) =>
    typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? MediaRecorder.isTypeSupported(m)
      : false
  );

  // Draw initial frame before captureStream starts
  const initialFrame = evaluateTacticsFrame(0, cards);
  renderTacticsFrame(ctx, initialFrame, {
    handle,
    showSafeZones: false,
    isExporting: true,
  });

  const videoStream = offscreen.captureStream(60);
  const combinedStream = new MediaStream();
  videoStream.getVideoTracks().forEach((track) => combinedStream.addTrack(track));

  const audioStream = audioEngine.getExportAudioStream();
  if (audioStream) {
    audioStream.getAudioTracks().forEach((track) => combinedStream.addTrack(track));
  }

  const recorder = new MediaRecorder(combinedStream, {
    mimeType: codec.mimeType,
    videoBitsPerSecond: 12_000_000,
    audioBitsPerSecond: 192_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  return new Promise<ExportVideoResult>((resolve, reject) => {
    let rafId = 0;
    let cleaned = false;

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (rafId) cancelAnimationFrame(rafId);
      audioEngine.stopTracks();
      audioEngine.stopKeepaliveForExport();
      videoStream.getTracks().forEach((t) => t.stop());
    };

    const handleAbort = () => {
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // Ignore
      }
      cleanup();
      reject(new DOMException('تم إلغاء التصدير.', 'AbortError'));
    };

    if (signal) {
      if (signal.aborted) {
        cleanup();
        reject(new DOMException('تم إلغاء التصدير.', 'AbortError'));
        return;
      }
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    recorder.onerror = () => {
      cleanup();
      reject(new Error('حدث خطأ أثناء تسجيل الفيديو.'));
    };

    recorder.onstop = () => {
      if (signal?.aborted) return;
      cleanup();
      const blob = new Blob(chunks, { type: codec.mimeType });
      const filename = `tactix-7v7-231-1080x1920.${codec.extension}`;
      resolve({
        blob,
        filename,
        mimeType: codec.mimeType,
        extension: codec.extension,
      });
    };

    // Start recording cleanly at t=0.0s
    recorder.start(250);
    audioEngine.startTracksAt(0);
    let lastSimTime = -0.001;
    const startPerf = performance.now();

    const step = (now: number) => {
      if (signal?.aborted) return;

      const elapsed = Math.min(TOTAL_DURATION_SEC, (now - startPerf) / 1000);
      const triggered = findTriggeredSfxCues(lastSimTime, elapsed);
      for (const cue of triggered) {
        audioEngine.triggerSfx(cue.kind);
      }
      audioEngine.updateAmbienceEnvelope(elapsed);
      lastSimTime = elapsed;

      const frame = evaluateTacticsFrame(elapsed, cards);
      renderTacticsFrame(ctx, frame, {
        handle,
        showSafeZones: false,
        isExporting: true,
      });

      onProgress({
        progressPct: Math.min(100, Math.round((elapsed / TOTAL_DURATION_SEC) * 100)),
        elapsedSec: elapsed,
        totalSec: TOTAL_DURATION_SEC,
      });

      if (elapsed >= TOTAL_DURATION_SEC) {
        onProgress({
          progressPct: 100,
          elapsedSec: TOTAL_DURATION_SEC,
          totalSec: TOTAL_DURATION_SEC,
        });
        setTimeout(() => {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
        }, 120);
        return;
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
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
