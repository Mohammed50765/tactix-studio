import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality } from 'mediabunny';
import {
  EXPORT_AUDIO_SAMPLE_RATE,
  H264_LEVEL_42_CODECS,
  ExportError,
} from '../export/mp4Exporter';
import { ProductionViewportAspect } from './types';
import { computeFrameDelayMs } from '../export/frameCadence';

const EXPORT_H264_CODEC_CANDIDATES = [
  'avc1.4d002a', // Main Profile Level 4.2 (explicit primary target)
  'avc1.42001f', // Baseline Profile Level 3.1 (broad OpenH264 software support)
  'avc1.64002a', // High Profile Level 4.2
  ...H264_LEVEL_42_CODECS,
  'avc1.4d001f', // Main Profile Level 3.1
  'avc1.64001f', // High Profile Level 3.1
] as const;

const HUMAN_3D_EXPORT_AUDIO_CODEC = 'opus' as const;

const MEDIARECORDER_MIME_CANDIDATES = [
  { mimeType: 'video/mp4;codecs=avc1.42E01E,opus', ext: 'mp4', engine: 'mediarecorder-mp4' as const },
  { mimeType: 'video/mp4;codecs=avc1,opus', ext: 'mp4', engine: 'mediarecorder-mp4' as const },
  { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', engine: 'mediarecorder-mp4' as const },
  { mimeType: 'video/mp4;codecs=avc1', ext: 'mp4', engine: 'mediarecorder-mp4' as const },
  { mimeType: 'video/mp4', ext: 'mp4', engine: 'mediarecorder-mp4' as const },
  { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm', engine: 'mediarecorder-webm' as const },
  { mimeType: 'video/webm;codecs=vp9', ext: 'webm', engine: 'mediarecorder-webm' as const },
  { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm', engine: 'mediarecorder-webm' as const },
  { mimeType: 'video/webm;codecs=vp8', ext: 'webm', engine: 'mediarecorder-webm' as const },
  { mimeType: 'video/webm', ext: 'webm', engine: 'mediarecorder-webm' as const },
] as const;

/**
 * Pure readiness check for the `تصدير 9:16` button.
 * Export MUST remain clickable once the engine/canvas is mounted — never blocked
 * by paused state, unapplied director edits, match format, voiceover presence, or WebCodecs probe.
 */
export function canStartVideoExport(params: {
  isExporting: boolean;
  engineReady: boolean;
}): boolean {
  return params.engineReady && !params.isExporting;
}

/**
 * Selects the best supported MediaRecorder container (Tier 2: MP4 -> Tier 3: WebM VP9/VP8/plain).
 */
export function pickMediaRecorderMimeType(
  isTypeSupported?: (mime: string) => boolean
): { mimeType: string; ext: 'mp4' | 'webm'; engine: 'mediarecorder-mp4' | 'mediarecorder-webm' } {
  if (typeof isTypeSupported === 'function') {
    for (const candidate of MEDIARECORDER_MIME_CANDIDATES) {
      try {
        if (isTypeSupported(candidate.mimeType)) {
          return {
            mimeType: candidate.mimeType,
            ext: candidate.ext,
            engine: candidate.engine,
          };
        }
      } catch {
        // continue checking next candidate
      }
    }
  }
  return {
    mimeType: 'video/webm',
    ext: 'webm',
    engine: 'mediarecorder-webm',
  };
}

export interface DeterministicExportSchedule {
  fps: 30 | 60;
  durationSec: number;
  totalFrames: number;
  dtSec: number;
  frameDurationUs: number;
}

/**
 * Pure deterministic frame-timing schedule for WebCodecs + mediabunny MP4 export.
 * Guarantees exact frame ordering, monotonic microsecond timestamps starting at t = 0,
 * and exact duration alignment (`totalFrames / fps`).
 */
export function buildDeterministicExportSchedule(
  durationSec: number,
  fps: 30 | 60 = 30
): DeterministicExportSchedule {
  const safeFps: 30 | 60 = fps === 60 ? 60 : 30;
  const safeDurationSec = Number.isFinite(durationSec) ? durationSec : 1;
  const clampedDuration = Math.max(1, Math.min(70, safeDurationSec));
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
  /** Called right before deterministic frame capture (and on fallback reset) so canvas aspect/resize matches export dimensions. */
  beforeExportSync?: (width: number, height: number, aspect: ProductionViewportAspect) => void;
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

function withExportOperationTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  const safeTimeoutMs = Number.isFinite(timeoutMs) ? Math.max(1, timeoutMs) : 1;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} exceeded ${safeTimeoutMs}ms; switching to the verified recorder fallback.`));
    }, safeTimeoutMs);
    operation.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

export interface Human3DExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  engine: 'webcodecs-mp4' | 'mediarecorder-mp4' | 'mediarecorder-webm';
  width: number;
  height: number;
  fps: 30 | 60;
  durationSec: number;
  frameCount: number;
  codec?: string;
  audioIncluded: boolean;
}

/**
 * Resolves clean H.264 dimensions for 9:16 vertical Reels (default Full HD 1080x1920)
 * or 16:9 widescreen production.
 */
export function resolveHuman3DExportDimensions(aspect: ProductionViewportAspect): {
  width: number;
  height: number;
  bitrate: number;
} {
  return aspect === '9:16'
    ? { width: 1080, height: 1920, bitrate: 8_000_000 }
    : { width: 1280, height: 720, bitrate: 6_000_000 };
}

export function resolveFallbackHuman3DExportDimensions(aspect: ProductionViewportAspect): {
  width: number;
  height: number;
  bitrate: number;
} {
  return aspect === '9:16'
    ? { width: 720, height: 1280, bitrate: 5_000_000 }
    : { width: 1280, height: 720, bitrate: 5_000_000 };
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

  // Minimal MAYDAN watermark placed in upper Instagram safe zone for 9:16 Reels
  dstCtx.save();
  const isPortrait = dstH > dstW;
  dstCtx.font = isPortrait ? 'bold 26px "Cairo", "Tajawal", sans-serif' : 'bold 20px sans-serif';
  dstCtx.fillStyle = 'rgba(245, 197, 24, 0.84)';
  dstCtx.textAlign = 'right';
  dstCtx.textBaseline = 'middle';
  dstCtx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  dstCtx.shadowBlur = 8;
  dstCtx.fillText('MAYDAN', isPortrait ? dstW - 48 : dstW - 28, isPortrait ? 132 : dstH - 28);
  dstCtx.restore();
}

async function resolveSupportedH264Config(
  width: number,
  height: number,
  fps: 30 | 60,
  bitrate = 8_000_000
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }
  const accelModes: HardwareAcceleration[] = ['no-preference', 'prefer-software'];
  // Some browser builds expose WebCodecs but stall during codec probing. Keep all probes
  // inside one bounded budget so a capability check can never freeze the export UI.
  const probeDeadlineMs = performance.now() + 12_000;
  for (const hardwareAcceleration of accelModes) {
    for (const codec of EXPORT_H264_CODEC_CANDIDATES) {
      const candidate: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        hardwareAcceleration,
        avc: { format: 'avc' },
      };
      try {
        const remainingMs = probeDeadlineMs - performance.now();
        if (remainingMs <= 0) return null;
        const support = await withExportOperationTimeout(
          VideoEncoder.isConfigSupported(candidate),
          Math.min(3_000, remainingMs),
          `H.264 capability probe (${codec}, ${hardwareAcceleration})`
        );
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
    codec: HUMAN_3D_EXPORT_AUDIO_CODEC,
    sampleRate,
    numberOfChannels,
    bitrate: 128_000,
  };
  try {
    const support = await withExportOperationTimeout(
      AudioEncoder.isConfigSupported(config),
      4_000,
      'Opus audio capability probe'
    );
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
 * Uses the browser's real-time canvas capture cadence for the MediaRecorder fallback.
 * A zero-FPS manual track is unreliable in some headless Chromium builds: the recorder can
 * mux audio while silently dropping every video frame. Deterministic frame timing remains
 * owned by the render loop; the capture stream now samples the changed canvas at the target FPS.
 */
function createCanvasCaptureHandle(
  canvas: HTMLCanvasElement,
  fps: 30 | 60
): CanvasCaptureHandle {
  const stream = canvas.captureStream(fps);
  const videoTrack = stream.getVideoTracks()[0];
  if (!videoTrack || videoTrack.readyState !== 'live') {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error('Canvas capture did not create a live video track.');
  }
  videoTrack.enabled = true;
  return {
    stream,
    requestFrame: () => undefined,
  };
}

/**
 * Exports a deterministic 3D tactical video directly from the Babylon.js canvas, reusing MAYDAN's
 * H.264 WebCodecs + mediabunny MP4 muxer pipeline with automatic MediaRecorder fallback.
 */
export async function exportHumanMotion3DVideo(
  options: Human3DExportOptions
): Promise<Human3DExportResult> {
  throwIfExportCancelled(options.signal);
  const schedule = buildDeterministicExportSchedule(options.durationSec, options.fps ?? 30);
  const { fps, durationSec, totalFrames, dtSec } = schedule;
  const primarySpec = resolveHuman3DExportDimensions(options.aspect);
  const fallbackSpec = resolveFallbackHuman3DExportDimensions(options.aspect);
  let width = primarySpec.width;
  let height = primarySpec.height;
  let bitrate = primarySpec.bitrate;
  let selectedVideoConfig = await resolveSupportedH264Config(width, height, fps, bitrate);
  if (!selectedVideoConfig && (fallbackSpec.width !== width || fallbackSpec.height !== height)) {
    selectedVideoConfig = await resolveSupportedH264Config(
      fallbackSpec.width,
      fallbackSpec.height,
      fps,
      fallbackSpec.bitrate
    );
    if (selectedVideoConfig) {
      width = fallbackSpec.width;
      height = fallbackSpec.height;
      bitrate = fallbackSpec.bitrate;
    }
  }
  const baseName = options.filenameBase ?? `maydan-human-3d-${options.aspect.replace(':', 'x')}`;

  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D composition canvas for 3D video export.');
  }

  const syncBeforeExport = () => {
    options.beforeExportSync?.(width, height, options.aspect);
  };

  const renderDeterministic = (frameIndex: number) => {
    const frameTimeSec = frameIndex / fps;
    if (options.renderFrameAtTime) {
      options.renderFrameAtTime(frameIndex, frameTimeSec, frameIndex === 0 ? 0 : dtSec);
    } else {
      options.stepManualFrame?.(frameIndex === 0 ? 0 : dtSec);
    }
  };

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
      quality: new Quality({ bitrate }),
      fullCodecString: selectedVideoConfig.codec,
      hardwareAcceleration: selectedVideoConfig.hardwareAcceleration ?? 'no-preference',
    });
    output.addVideoTrack(videoSource, { frameRate: fps });

    const audioSource =
      audioBuffer && resolvedAudio
        ? new AudioBufferSource({
            codec: HUMAN_3D_EXPORT_AUDIO_CODEC,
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
    const webCodecsDeadlineMs = performance.now() + 360_000;
    const awaitWebCodecs = <T>(operation: Promise<T>, label: string, operationTimeoutMs = 30_000): Promise<T> => {
      const remainingMs = webCodecsDeadlineMs - performance.now();
      if (remainingMs <= 0) {
        return Promise.reject(new Error(`WebCodecs export exceeded its 360000ms total budget before ${label}.`));
      }
      return withExportOperationTimeout(operation, Math.min(operationTimeoutMs, remainingMs), label);
    };
    try {
      await awaitWebCodecs(output.start(), 'Mediabunny MP4 initialization', 20_000);
      throwIfExportCancelled(options.signal);
      if (audioSource && audioBuffer) {
        options.onProgress?.(2, 'Preparing synchronized Opus audio...');
        await awaitWebCodecs(
          audioSource.add(trimAudioBufferToDuration(audioBuffer, durationSec)),
          'Mediabunny Opus audio encoding',
          30_000
        );
        audioSource.close();
        audioIncluded = true;
      }
      throwIfExportCancelled(options.signal);

      syncBeforeExport();
      for (let i = 0; i < totalFrames; i++) {
        throwIfExportCancelled(options.signal);
        renderDeterministic(i);
        blitCanvasCover(options.canvas, ctx, width, height);
        if (options.renderOverlay) {
          options.renderOverlay(ctx, width, height, i / fps);
        }

        // CanvasSource captures the canvas immediately and propagates encoder backpressure.
        await awaitWebCodecs(
          videoSource.add(i / fps, dtSec, {
            keyFrame: i % (fps * 2) === 0,
          }),
          `Mediabunny H.264 frame ${i + 1}/${totalFrames}`,
          30_000
        );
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
      await awaitWebCodecs(output.finalize(), 'Mediabunny MP4 finalization', 45_000);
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
      await withExportOperationTimeout(
        output.cancel(),
        5_000,
        'Mediabunny MP4 cancellation cleanup'
      ).catch(() => undefined);
      if (options.signal?.aborted) throw createExportCancelledError();
      options.onFallback?.(error);
      options.onProgress?.(
        1,
        `MP4 encoder unavailable; resetting the timeline and switching to WebM fallback: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  // Automatic 3-tier fallback: Tier 2 (MediaRecorder MP4) -> Tier 3 (MediaRecorder WebM VP9/VP8/plain)
  throwIfExportCancelled(options.signal);
  if (typeof MediaRecorder === 'undefined' || typeof offscreen.captureStream !== 'function') {
    throw new Error('المتصفح لا يدعم WebCodecs أو MediaRecorder لتصدير الفيديو.');
  }

  // Keep the capture surface attached to the document while recording. Chromium's
  // detached-canvas capture path can expose a live track but produce audio-only files.
  // The canvas is moved off-screen and fully transparent, so it never enters the UI.
  offscreen.style.position = 'fixed';
  offscreen.style.left = '-100000px';
  offscreen.style.top = '0';
  offscreen.style.width = `${width}px`;
  offscreen.style.height = `${height}px`;
  offscreen.style.opacity = '0';
  offscreen.style.pointerEvents = 'none';
  offscreen.style.zIndex = '-1';
  document.body.appendChild(offscreen);

  let captureHandle: CanvasCaptureHandle;
  try {
    captureHandle = createCanvasCaptureHandle(offscreen, fps);
  } catch (error) {
    offscreen.remove();
    throw error;
  }
  const videoStream = captureHandle.stream;
  const liveVideoTrack = videoStream.getVideoTracks().find((track) => track.readyState === 'live');
  const captureSettings = liveVideoTrack?.getSettings();
  if (
    !liveVideoTrack ||
    !captureSettings ||
    captureSettings.width !== width ||
    captureSettings.height !== height
  ) {
    videoStream.getTracks().forEach((track) => track.stop());
    offscreen.remove();
    throw new Error(
      `MediaRecorder fallback requires a live ${width}x${height} canvas video track; received ${captureSettings?.width ?? 'unknown'}x${captureSettings?.height ?? 'unknown'}.`
    );
  }
  liveVideoTrack.enabled = true;
  liveVideoTrack.contentHint = 'motion';
  const chosenFormat = pickMediaRecorderMimeType(
    typeof MediaRecorder.isTypeSupported === 'function'
      ? (mime) => MediaRecorder.isTypeSupported(mime)
      : undefined
  );
  const { mimeType, ext, engine: recorderEngine } = chosenFormat;

  let audioContext: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  let audioStream: MediaStream | null = null;
  let recordingStream = videoStream;
  let audioIncluded = false;

  if (audioBuffer && typeof AudioContext !== 'undefined') {
    try {
      audioContext = new AudioContext();
      await withExportOperationTimeout(
        audioContext.resume(),
        3_500,
        'MediaRecorder AudioContext resume'
      );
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
        await withExportOperationTimeout(
            audioContext.close(),
            2_500,
            'MediaRecorder AudioContext close'
          ).catch(() => undefined);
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
      await withExportOperationTimeout(
            audioContext.close(),
            2_500,
            'MediaRecorder AudioContext close'
          ).catch(() => undefined);
      audioContext = null;
    }
    recordingStream = videoStream;
    try {
      recorder = new MediaRecorder(recordingStream, recorderOptions);
    } catch {
      videoStream.getTracks().forEach((track) => track.stop());
      offscreen.remove();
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
    const recorderDeadlineMs = captureStartedAtMs + Math.max(180_000, durationSec * 20_000 + 30_000);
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

    syncBeforeExport();
    for (let i = 0; i < totalFrames; i++) {
      throwIfExportCancelled(options.signal);
      if (recorderError) throw recorderError;
      if (performance.now() > recorderDeadlineMs) {
        throw new Error(`MediaRecorder fallback exceeded its ${Math.round((recorderDeadlineMs - captureStartedAtMs) / 1000)}s recording budget.`);
      }
      renderDeterministic(i);
      blitCanvasCover(options.canvas, ctx, width, height);
      if (options.renderOverlay) {
        options.renderOverlay(ctx, width, height, i / fps);
      }
      captureHandle.requestFrame();
      if (i % 6 === 0 || i === totalFrames - 1) {
        options.onProgress?.(
          Math.round(((i + 1) / totalFrames) * 100),
          `Recording ${ext.toUpperCase()} (${i + 1}/${totalFrames})`
        );
      }
      const delayMs = computeFrameDelayMs(captureStartedAtMs, i, fps, performance.now());
      await waitForExportDelay(delayMs, options.signal);
    }

    recorder.stop();
    await withExportOperationTimeout(stopped, 10_000, 'MediaRecorder stop event');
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
      await withExportOperationTimeout(
        stopped,
        10_000,
        'MediaRecorder cleanup stop event'
      ).catch(() => undefined);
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
      await withExportOperationTimeout(
            audioContext.close(),
            2_500,
            'MediaRecorder AudioContext close'
          ).catch(() => undefined);
    }
    offscreen.remove();
  }

  const blob = new Blob(chunks, { type: mimeType });
  if (blob.size === 0) {
    throw new Error(`MediaRecorder stopped without producing ${ext.toUpperCase()} data.`);
  }
  return {
    blob,
    filename: `${baseName}.${ext}`,
    mimeType,
    engine: recorderEngine,
    width,
    height,
    fps,
    durationSec,
    frameCount: totalFrames,
    audioIncluded,
  };
}
