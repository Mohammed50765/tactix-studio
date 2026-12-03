import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { renderOfflineMasterMix } from '../audio/offlineMixer';
import { buildRenderCaches } from '../engine/caches';
import { type RenderAssets, renderFrame } from '../engine/renderer';
import { getTheme } from '../engine/themes';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../schema/defaults';
import { type ReelProject, getTotalDurationMs } from '../schema/projectSchema';
import { exportViaMediaRecorder } from './fallbackExporter';

export interface ExportProgress {
  phase: 'preparing' | 'audio' | 'rendering' | 'muxing' | 'done';
  currentFrame: number;
  totalFrames: number;
  percent: number;
  etaSec: number;
  engine: 'webcodecs' | 'mediarecorder';
}

export interface ExportOptions {
  fps: 30 | 60;
  enableBroadcastEq?: boolean;
  enableSfx?: boolean;
  assets?: RenderAssets;
  signal?: AbortSignal;
  onProgress?: (p: ExportProgress) => void;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  engine: 'webcodecs' | 'mediarecorder';
}

export interface WebCodecsCapability {
  supported: boolean;
  hasVideoEncoder: boolean;
  hasAudioEncoder: boolean;
  codecSupported: boolean;
}

export async function detectWebCodecsSupport(): Promise<WebCodecsCapability> {
  const hasVideoEncoder = typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
  const hasAudioEncoder = typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined';
  if (!hasVideoEncoder) {
    return {
      supported: false,
      hasVideoEncoder: false,
      hasAudioEncoder,
      codecSupported: false,
    };
  }

  try {
    const check = await VideoEncoder.isConfigSupported({
      codec: 'avc1.640028',
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      bitrate: 8_000_000,
      framerate: 60,
    });
    return {
      supported: Boolean(check.supported),
      hasVideoEncoder,
      hasAudioEncoder,
      codecSupported: Boolean(check.supported),
    };
  } catch {
    return {
      supported: false,
      hasVideoEncoder,
      hasAudioEncoder,
      codecSupported: false,
    };
  }
}

export function sanitizeFilename(name: string, ext: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 60);
  return `${cleaned || 'tactix_reel'}.${ext}`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
}

async function encodeAudioBufferAac(
  masterAudio: AudioBuffer,
  muxer: Muxer<ArrayBufferTarget>,
  signal?: AbortSignal
): Promise<void> {
  const sampleRate = masterAudio.sampleRate;
  const channels = Math.min(2, masterAudio.numberOfChannels);
  const support = await AudioEncoder.isConfigSupported({
    codec: 'mp4a.40.2',
    sampleRate,
    numberOfChannels: channels,
    bitrate: 192_000,
  });

  if (!support.supported) {
    return;
  }

  let encodeError: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });

  encoder.configure({
    codec: 'mp4a.40.2',
    sampleRate,
    numberOfChannels: channels,
    bitrate: 192_000,
  });

  try {
    const chunkFrames = 1024;
    const totalFrames = masterAudio.length;
    const left = masterAudio.getChannelData(0);
    const right = channels > 1 ? masterAudio.getChannelData(1) : left;

    for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
      if (signal?.aborted) {
        throw new Error('تم إلغاء التصدير [EXPORT/CANCELLED]');
      }
      if (encodeError) throw encodeError;

      const count = Math.min(chunkFrames, totalFrames - offset);
      const planar = new Float32Array(count * channels);
      planar.set(left.subarray(offset, offset + count), 0);
      if (channels > 1) {
        planar.set(right.subarray(offset, offset + count), count);
      }

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: count,
        numberOfChannels: channels,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar,
      });

      encoder.encode(audioData);
      audioData.close();
    }

    await encoder.flush();
    if (encodeError) throw encodeError;
  } finally {
    if (encoder.state !== 'closed') {
      encoder.close();
    }
  }
}

/**
 * Primary Deterministic Offline MP4 Exporter using WebCodecs (H.264 avc1.640028 + AAC) + mp4-muxer.
 * Automatically falls back to MediaRecorder if VideoEncoder / H.264 is unavailable.
 */
export async function exportReelToMp4(
  project: ReelProject,
  options: ExportOptions
): Promise<ExportResult> {
  const { fps, enableBroadcastEq = true, enableSfx = true, assets = {}, signal, onProgress } =
    options;

  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  const cap = await detectWebCodecsSupport();
  if (!cap.supported) {
    return exportViaMediaRecorder(project, {
      fps,
      enableBroadcastEq,
      enableSfx,
      assets,
      signal,
      onProgress,
    });
  }

  const totalDurationMs = Math.max(1500, getTotalDurationMs(project));
  const totalFrames = Math.max(1, Math.ceil((totalDurationMs / 1000) * fps));

  onProgress?.({
    phase: 'audio',
    currentFrame: 0,
    totalFrames,
    percent: 4,
    etaSec: Math.ceil(totalFrames / Math.max(15, fps * 0.6)),
    engine: 'webcodecs',
  });

  let masterAudio: AudioBuffer | null = null;
  let audioIncluded = false;
  if (cap.hasAudioEncoder && typeof OfflineAudioContext !== 'undefined') {
    const aacCheck = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: 192_000,
    }).catch(() => ({ supported: false }));
    if (aacCheck.supported) {
      masterAudio = await renderOfflineMasterMix(project, {
        sampleRate: 48000,
        enableBroadcastEq,
        enableSfx,
      });
      audioIncluded = true;
    }
  }

  if (signal?.aborted) {
    throw new Error('تم إلغاء التصدير [EXPORT/CANCELLED]');
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
    },
    audio: audioIncluded
      ? {
          codec: 'aac',
          numberOfChannels: 2,
          sampleRate: 48000,
        }
      : undefined,
    fastStart: 'in-memory',
  });

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر إنشاء سياق الرسم للتصدير [EXPORT/CANVAS_ERROR]');
  }

  let videoEncodeError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      videoEncodeError = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: 'avc1.640028',
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
    bitrate: fps === 60 ? 10_000_000 : 6_500_000,
    framerate: fps,
    hardwareAcceleration: 'prefer-hardware',
  });

  const theme = getTheme(project.themeId);
  let caches = buildRenderCaches(theme);
  const startWall = performance.now();

  try {
    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) {
        throw new Error('تم إلغاء التصدير [EXPORT/CANCELLED]');
      }
      if (videoEncodeError) throw videoEncodeError;

      const timeMs = (f / fps) * 1000;
      caches = renderFrame(ctx, timeMs, project, theme, caches, {
        ...assets,
        showSafeZone: false,
        showProfileSquareCrop: false,
        selectedPlayerId: undefined,
      });

      const timestampUs = Math.round((f * 1_000_000) / fps);
      const durationUs = Math.round(1_000_000 / fps);
      const frame = new VideoFrame(canvas, { timestamp: timestampUs, duration: durationUs });
      videoEncoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
      frame.close();

      // Backpressure guard so memory never spikes on mobile
      if (videoEncoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 4));
      }

      if (f % 6 === 0 || f === totalFrames - 1) {
        const elapsedSec = Math.max(0.05, (performance.now() - startWall) / 1000);
        const fpsRate = Math.max(1, (f + 1) / elapsedSec);
        const remainingFrames = totalFrames - (f + 1);
        const etaSec = Math.max(0, Math.ceil(remainingFrames / fpsRate));
        const percent = Math.min(92, Math.round(6 + ((f + 1) / totalFrames) * 84));

        onProgress?.({
          phase: 'rendering',
          currentFrame: f + 1,
          totalFrames,
          percent,
          etaSec,
          engine: 'webcodecs',
        });
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    await videoEncoder.flush();
    if (videoEncodeError) throw videoEncodeError;

    onProgress?.({
      phase: 'muxing',
      currentFrame: totalFrames,
      totalFrames,
      percent: 95,
      etaSec: 1,
      engine: 'webcodecs',
    });

    if (audioIncluded && masterAudio) {
      await encodeAudioBufferAac(masterAudio, muxer, signal);
    }

    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'video/mp4' });

    onProgress?.({
      phase: 'done',
      currentFrame: totalFrames,
      totalFrames,
      percent: 100,
      etaSec: 0,
      engine: 'webcodecs',
    });

    return {
      blob,
      filename: sanitizeFilename(project.name, 'mp4'),
      mimeType: 'video/mp4',
      engine: 'webcodecs',
    };
  } finally {
    if (videoEncoder.state !== 'closed') {
      videoEncoder.close();
    }
  }
}
