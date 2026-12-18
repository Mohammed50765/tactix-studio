import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality } from 'mediabunny';
import {
  EXPORT_AUDIO_CODEC,
  EXPORT_AUDIO_SAMPLE_RATE,
  H264_LEVEL_42_CODECS,
  ExportError,
} from '../export/mp4Exporter';
import { ProductionViewportAspect } from './types';
import { computeFrameDelayMs } from '../export/frameCadence';

const EXPORT_H264_CODEC_CANDIDATES = [
  ...H264_LEVEL_42_CODECS,
  'avc1.42001f', // Baseline Profile Level 3.1 (broad OpenH264 software support)
  'avc1.4d001f', // Main Profile Level 3.1
  'avc1.64001f', // High Profile Level 3.1
] as const;

export interface DeterministicExportSchedule {
  fps: 30 | 60;
  durationSec: number;
  totalFrames: number;
  dtSec: number;
  frameDurationUs: number;
}

/**
 * Pure deterministic frame-timing schedule for WebCodecs + mp4-muxer export.
 * Guarantees exact frame ordering, monotonic microsecond timestamps starting at t = 0,
 * and exact duration alignment (`totalFrames / fps`).
 */
export function buildDeterministicExportSchedule(
  durationSec: number,
  fps: 30 | 60 = 30
): DeterministicExportSchedule {
  const safeFps: 30 | 60 = fps === 60 ? 60 : 30;
  const safeDurationSec = Number.isFinite(durationSec) ? durationSec : 1;
  const clampedDuration = Math.max(1, Math.min(40, safeDurationSec));
  const totalFrames = Math.max(1, Math.round(clampedDuration * safeFps));
  const exactDurationSec = totalFrames / safeFps;
  return {
    fps: safeFps,
    durationSec: exactDurationSec,
    totalFrames,
    dtSec: 1 / safeFps,
    frameDurationUs: Math.round(1_000_000 / safeFps),
  };
}

export function computeExportFrameTimestampUs(frameIndex: number, fps: 30 | 60): number {
  const safeFrameIndex = Number.isFinite(frameIndex) ? Math.max(0, Math.floor(frameIndex)) : 0;
  const safeFps = fps === 60 ? 60 : 30;
  return Math.round((safeFrameIndex * 1_000_000) / safeFps);
}

export interface Human3DExportOptions {
  canvas: HTMLCanvasElement;
  aspect: ProductionViewportAspect;
  durationSec: number;
  fps?: 30 | 60;
  filenameBase?: string;
  audioBuffer?: AudioBuffer | null;
  onProgress?: (percent: number, phase: string) => void;
  /** Cancels export work when the owning engine is disposed. */
  signal?: AbortSignal;
  /** Reset stateful simulation callbacks to frame zero before retrying with MediaRecorder. */
  onFallback?: (reason: unknown) => void;
  /**
   * Renders the exact deterministic scene state at `frameTimeSec = frameIndex / fps`
   * (starting at frameIndex = 0, frameTimeSec = 0.0).
   */
  renderFrameAtTime?: (frameIndex: number, frameTimeSec: number, dtSec: number) => void;
  /**
   * Optional pure 2D overlay renderer (e.g. Arabic RTL broadcast captions & tactical callouts)
   * invoked deterministically at `frameTimeSec` on top of the 3D scene without editor chrome.
   */
  renderOverlay?: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    frameTimeSec: number
  ) => void;
  /** Legacy step callback kept for backwards compatibility. */
  stepManualFrame?: (dtSec: number) => void;
}

function createExportCancelledError(): ExportError {
  return new ExportError(
    'EXPORT/CANCELLED',
    'تم إلغاء التصدير بناءً على طلبك.',
    'The owning 3D engine was disposed or its export AbortSignal was triggered.',
    true
  );
}

function throwIfExportCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw createExportCancelledError();
}

/** Waits for a frame deadline but wakes immediately when export is cancelled. */
export function waitForExportDelay(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(createExportCancelledError());
  const safeDelayMs = Number.isFinite(delayMs) ? Math.max(0, delayMs) : 0;
  if (safeDelayMs === 0) return Promise.resolve();

  return new Promise<void>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const cleanup = (): void => {
      if (timer !== null) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = (): void => {
      cleanup();
      reject(createExportCancelledError());
    };
    timer = setTimeout(() => {
      cleanup();
      resolve();
    }, safeDelayMs);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) onAbort();
  });
}

export interface Human3DExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  engine: 'webcodecs-mp4' | 'mediarecorder-webm';
  width: number;
  height: number;
  fps: 30 | 60;
  durationSec: number;
  frameCount: number;
  codec?: string;
  audioIncluded: boolean;
}

/**
 * Resolves clean H.264 dimensions for 9:16 vertical Reels or 16:9 widescreen production.
 */
export function resolveHuman3DExportDimensions(aspect: ProductionViewportAspect): {
  width: number;
  height: number;
} {
  return aspect === '9:16'
    ? { width: 720, height: 1280 }
    : { width: 1280, height: 720 };
}

/**
 * Draws the live Babylon.js 3D canvas cleanly into a center-cropped composition canvas
 * (pure 3D pitch + players with zero editor HUD/buttons/timers) for 9:16 or 16:9 video export.
 */
function blitCanvasCover(
  src: HTMLCanvasElement,
  dstCtx: CanvasRenderingContext2D,
  dstW: number,
  dstH: number
): void {
  const srcW = Math.max(1, src.width);
  const srcH = Math.max(1, src.height);
  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;

  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;

  if (srcAspect > dstAspect) {
    sw = srcH * dstAspect;
    sx = (srcW - sw) * 0.5;
  } else {
    sh = srcW / dstAspect;
    sy = (srcH - sh) * 0.5;
  }

  dstCtx.fillStyle = '#090B0E';
  dstCtx.fillRect(0, 0, dstW, dstH);
  dstCtx.drawImage(src, sx, sy, sw, sh, 0, 0, dstW, dstH);

  // Minimal MAYDAN watermark only (zero editor chrome)
  dstCtx.save();
  dstCtx.font = 'bold 20px sans-serif';
  dstCtx.fillStyle = 'rgba(245, 197, 24, 0.72)';
  dstCtx.textAlign = 'right';
  dstCtx.fillText('MAYDAN', dstW - 28, dstH - 28);
  dstCtx.restore();
}

async function resolveSupportedH264Config(
  width: number,
  height: number,
  fps: 30 | 60
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }
  const accelModes: HardwareAcceleration[] = ['no-preference', 'prefer-software'];
  for (const hardwareAcceleration of accelModes) {
    for (const codec of EXPORT_H264_CODEC_CANDIDATES) {
      const candidate: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate: 5_000_000,
        framerate: fps,
        hardwareAcceleration,
        avc: { format: 'avc' },
      };
      try {
        const support = await VideoEncoder.isConfigSupported(candidate);
        if (support.supported) {
          return support.config ?? candidate;
        }
      } catch {
        // continue checking next codec/acceleration candidate
      }
    }
  }
  return null;
}

interface ResolvedAudioConfig {
  encoderConfig: AudioEncoderConfig;
}

async function resolveSupportedAudioConfig(
  sampleRate: number,
  numberOfChannels: 1 | 2
): Promise<ResolvedAudioConfig | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }
  const config: AudioEncoderConfig = {
    codec: EXPORT_AUDIO_CODEC,
    sampleRate,
    numberOfChannels,
    bitrate: 128_000,
  };
  try {
    const support = await AudioEncoder.isConfigSupported(config);
    return support.supported
      ? { encoderConfig: support.config ?? config }
      : null;
  } catch {
    return null;
  }
}

function trimAudioBufferToDuration(
  audioBuffer: AudioBuffer,
  durationSec: number
): AudioBuffer {
  const frameCount = Math.max(
    1,
    Math.min(audioBuffer.length, Math.round(durationSec * audioBuffer.sampleRate))
  );
  if (frameCount >= audioBuffer.length) return audioBuffer;

  const trimmed = new AudioBuffer({
    length: frameCount,
    numberOfChannels: audioBuffer.numberOfChannels,
    sampleRate: audioBuffer.sampleRate,
  });
  for (let channel = 0; channel < audioBuffer.numberOfChannels; channel++) {
    trimmed.copyToChannel(audioBuffer.getChannelData(channel).subarray(0, frameCount), channel);
  }
  return trimmed;
}


interface CanvasCaptureHandle {
  stream: MediaStream;
  requestFrame: () => void;
}

/**
 * Prefer manual canvas capture so one explicit request maps to one rendered frame.
 * Older browsers fall back to the native frame-rate capture behavior.
 */
function createCanvasCaptureHandle(
  canvas: HTMLCanvasElement,
  fps: 30 | 60
): CanvasCaptureHandle {
  try {
    const manualStream = canvas.captureStream(0);
    const manualTrack = manualStream.getVideoTracks()[0] as
      | (MediaStreamTrack & { requestFrame?: () => void })
      | undefined;
    if (manualTrack && typeof manualTrack.requestFrame === 'function') {
      return {
        stream: manualStream,
        requestFrame: () => manualTrack.requestFrame?.call(manualTrack),
      };
    }
    manualStream.getTracks().forEach((track) => track.stop());
  } catch {
    // Fall through to timed automatic capture on browsers without manual frame requests.
  }

  return {
    stream: canvas.captureStream(fps),
    requestFrame: () => undefined,
  };
}

/**
 * Exports a deterministic 3D tactical video directly from the Babylon.js canvas, reusing MAYDAN's
 * H.264 WebCodecs + mp4-muxer pipeline with automatic MediaRecorder fallback.
 */
export async function exportHumanMotion3DVideo(
  options: Human3DExportOptions
): Promise<Human3DExportResult> {
  throwIfExportCancelled(options.signal);
  const schedule = buildDeterministicExportSchedule(options.durationSec, options.fps ?? 30);
  const { fps, durationSec, totalFrames, dtSec } = schedule;
  const { width, height } = resolveHuman3DExportDimensions(options.aspect);
  const baseName = options.filenameBase ?? `maydan-human-3d-${options.aspect.replace(':', 'x')}`;

  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D composition canvas for 3D video export.');
  }

  const renderDeterministic = (frameIndex: number) => {
    const frameTimeSec = frameIndex / fps;
    if (options.renderFrameAtTime) {
      options.renderFrameAtTime(frameIndex, frameTimeSec, frameIndex === 0 ? 0 : dtSec);
    } else {
      options.stepManualFrame?.(frameIndex === 0 ? 0 : dtSec);
    }
  };

  // Mediabunny replaces deprecated mp4-muxer with a maintained, pipelined
  // WebCodecs-backed encoder/muxer. The deterministic scene schedule stays unchanged.
  const selectedVideoConfig = await resolveSupportedH264Config(width, height, fps);
  const audioBuffer = options.audioBuffer ?? null;
  const audioChannels = audioBuffer
    ? (Math.min(2, Math.max(1, audioBuffer.numberOfChannels)) as 1 | 2)
    : 1;
  const audioSampleRate = audioBuffer
    ? audioBuffer.sampleRate || EXPORT_AUDIO_SAMPLE_RATE
    : EXPORT_AUDIO_SAMPLE_RATE;
  const resolvedAudio = audioBuffer
    ? await resolveSupportedAudioConfig(audioSampleRate, audioChannels)
    : null;
  throwIfExportCancelled(options.signal);

  if (selectedVideoConfig && (!audioBuffer || resolvedAudio)) {
    const target = new BufferTarget();
    const output = new Output({
      format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
      target,
    });
    const videoSource = new CanvasSource(offscreen, {
      codec: 'avc',
      quality: new Quality({ bitrate: 5_000_000 }),
      fullCodecString: selectedVideoConfig.codec,
      hardwareAcceleration: selectedVideoConfig.hardwareAcceleration ?? 'no-preference',
    });
    output.addVideoTrack(videoSource, { frameRate: fps });

    const audioSource =
      audioBuffer && resolvedAudio
        ? new AudioBufferSource({
            codec: 'aac',
            quality: new Quality({ bitrate: 128_000 }),
            fullCodecString: resolvedAudio.encoderConfig.codec,
            transform: {
              numberOfChannels: audioChannels,
              sampleRate: resolvedAudio.encoderConfig.sampleRate || audioSampleRate,
            },
          })
        : null;
    if (audioSource) output.addAudioTrack(audioSource);

    let audioIncluded = false;
    try {
      await output.start();
      throwIfExportCancelled(options.signal);
      if (audioSource && audioBuffer) {
        options.onProgress?.(2, 'Preparing synchronized AAC audio...');
        await audioSource.add(trimAudioBufferToDuration(audioBuffer, durationSec));
        audioSource.close();
        audioIncluded = true;
      }
      throwIfExportCancelled(options.signal);

      for (let i = 0; i < totalFrames; i++) {
        throwIfExportCancelled(options.signal);
        renderDeterministic(i);
        blitCanvasCover(options.canvas, ctx, width, height);
        if (options.renderOverlay) {
          options.renderOverlay(ctx, width, height, i / fps);
        }

        // CanvasSource captures the canvas immediately and propagates encoder backpressure.
        await videoSource.add(i / fps, dtSec, {
          keyFrame: i % (fps * 2) === 0,
        });
        throwIfExportCancelled(options.signal);

        if (i % 4 === 0 || i === totalFrames - 1) {
          options.onProgress?.(
            Math.round(((i + 1) / totalFrames) * 95),
            `Encoding MP4 with Mediabunny (${i + 1}/${totalFrames})`
          );
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }

      videoSource.close();
      throwIfExportCancelled(options.signal);
      await output.finalize();
      throwIfExportCancelled(options.signal);
      const buffer = target.buffer;
      if (!buffer || buffer.byteLength === 0) {
        throw new Error('Mediabunny finalized an empty MP4 buffer.');
      }

      options.onProgress?.(100, `Finalized MP4 (${totalFrames} frames)`);
      return {
        blob: new Blob([buffer], { type: 'video/mp4' }),
        filename: `${baseName}.mp4`,
        mimeType: 'video/mp4',
        engine: 'webcodecs-mp4',
        width,
        height,
        fps,
        durationSec,
        frameCount: totalFrames,
        codec: selectedVideoConfig.codec,
        audioIncluded,
      };
    } catch (error) {
      videoSource.close();
      audioSource?.close();
      await output.cancel().catch(() => undefined);
      if (options.signal?.aborted) throw createExportCancelledError();
      options.onFallback?.(error);
      options.onProgress?.(
        1,
        `MP4 encoder unavailable; resetting the timeline and switching to WebM fallback: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  // Automatic fallback: MediaRecorder capture from composition canvas
  throwIfExportCancelled(options.signal);
  if (typeof MediaRecorder === 'undefined' || typeof offscreen.captureStream !== 'function') {
    throw new Error('Browser supports neither WebCodecs nor MediaRecorder video export.');
  }

  const captureHandle = createCanvasCaptureHandle(offscreen, fps);
  const videoStream = captureHandle.stream;
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  let audioContext: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  let audioStream: MediaStream | null = null;
  let recordingStream = videoStream;
  let audioIncluded = false;

  if (audioBuffer && typeof AudioContext !== 'undefined') {
    try {
      audioContext = new AudioContext();
      await audioContext.resume();
      const destination = audioContext.createMediaStreamDestination();
      audioStream = destination.stream;
      audioSource = audioContext.createBufferSource();
      audioSource.buffer = audioBuffer;
      audioSource.connect(destination);
      recordingStream = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...audioStream.getAudioTracks(),
      ]);
    } catch {
      audioSource = null;
      audioStream?.getTracks().forEach((track) => track.stop());
      audioStream = null;
      if (audioContext) {
        await audioContext.close().catch(() => undefined);
        audioContext = null;
      }
      recordingStream = videoStream;
    }
  }

  const recorderOptions = { mimeType, videoBitsPerSecond: 4_500_000 };
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(recordingStream, recorderOptions);
  } catch (error) {
    // Some browsers reject mixed MediaStreams; fall back to video-only rather than failing export.
    audioStream?.getTracks().forEach((track) => track.stop());
    audioStream = null;
    audioSource = null;
    if (audioContext) {
      await audioContext.close().catch(() => undefined);
      audioContext = null;
    }
    recordingStream = videoStream;
    try {
      recorder = new MediaRecorder(recordingStream, recorderOptions);
    } catch {
      videoStream.getTracks().forEach((track) => track.stop());
      throw error;
    }
  }

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  let recorderError: Error | null = null;
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
    recorder.onerror = (event) => {
      const mediaError = (event as Event & { error?: DOMException }).error;
      recorderError = new Error(
        mediaError
          ? `MediaRecorder failed: ${mediaError.name}: ${mediaError.message}`
          : 'MediaRecorder reported an unspecified recording error.'
      );
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // The browser may already be transitioning the recorder to inactive.
        }
      }
    };
  });
  let recorderStarted = false;
  try {
    recorder.start(200);
    recorderStarted = true;
    throwIfExportCancelled(options.signal);
    const captureStartedAtMs = performance.now();
    if (audioSource && audioBuffer) {
      try {
        const clipDuration = Math.min(durationSec, audioBuffer.duration);
        if (clipDuration > 0) {
          audioSource.start(0, 0, clipDuration);
          audioIncluded = true;
        }
      } catch {
        audioIncluded = false;
      }
    }

    for (let i = 0; i < totalFrames; i++) {
      throwIfExportCancelled(options.signal);
      if (recorderError) throw recorderError;
      renderDeterministic(i);
      blitCanvasCover(options.canvas, ctx, width, height);
      if (options.renderOverlay) {
        options.renderOverlay(ctx, width, height, i / fps);
      }
      captureHandle.requestFrame();
      if (i % 6 === 0 || i === totalFrames - 1) {
        options.onProgress?.(
          Math.round(((i + 1) / totalFrames) * 100),
          `Recording WebM (${i + 1}/${totalFrames})`
        );
      }
      const delayMs = computeFrameDelayMs(captureStartedAtMs, i, fps, performance.now());
      await waitForExportDelay(delayMs, options.signal);
    }

    recorder.stop();
    await stopped;
    throwIfExportCancelled(options.signal);
    recorderStarted = false;
    if (recorderError) throw recorderError;
  } finally {
    if (recorderStarted) {
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Continue cleanup even if the recorder is already stopping.
        }
      }
      await stopped;
    }
    try {
      audioSource?.stop();
    } catch {
      // The audio buffer may already have completed naturally.
    }
    recordingStream.getTracks().forEach((track) => track.stop());
    if (audioStream && audioStream !== recordingStream) {
      audioStream.getTracks().forEach((track) => track.stop());
    }
    if (audioContext) {
      await audioContext.close().catch(() => undefined);
    }
  }

  const blob = new Blob(chunks, { type: mimeType });
  if (blob.size === 0) {
    throw new Error('MediaRecorder stopped without producing WebM data.');
  }
  return {
    blob,
    filename: `${baseName}.webm`,
    mimeType,
    engine: 'mediarecorder-webm',
    width,
    height,
    fps,
    durationSec,
    frameCount: totalFrames,
    audioIncluded,
  };
}
