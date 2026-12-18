import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { renderOfflineMasterMixWithSync } from '../audio/offlineMixer';
import { buildRenderCaches } from '../engine/caches';
import { type RenderAssets, renderFrame } from '../engine/renderer';
import { getTheme } from '../engine/themes';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../schema/defaults';
import { type ReelProject, getTotalDurationMs } from '../schema/projectSchema';
import { exportViaMediaRecorder } from './fallbackExporter';

export const H264_LEVEL_42_CODECS = [
  'avc1.64002a', // High Profile Level 4.2 (supports 1080p @ 60fps)
  'avc1.4d002a', // Main Profile Level 4.2 (broad Android / Tablet hardware encoder support)
  'avc1.42002a', // Baseline Profile Level 4.2 (maximum device compatibility)
] as const;

export const MAX_ENCODE_QUEUE_SIZE = 4;
export const EXPORT_AUDIO_CODEC = 'mp4a.40.2' as const;
export const EXPORT_AUDIO_SAMPLE_RATE = 48000 as const;

export const FALLBACK_720P_WIDTH = 720;
export const FALLBACK_720P_HEIGHT = 1280;

export class ExportError extends Error {
  public readonly code: string;
  public readonly technicalDetail: string;
  public readonly isCancelled: boolean;

  constructor(code: string, userMessage: string, technicalDetail: string, isCancelled = false) {
    super(`${userMessage} [${code}]`);
    this.name = 'ExportError';
    this.code = code;
    this.technicalDetail = technicalDetail;
    this.isCancelled = isCancelled;
  }
}

export interface ResolvedVideoConfig {
  codec: (typeof H264_LEVEL_42_CODECS)[number] | string;
  width: number;
  height: number;
  framerate: 30 | 60;
  bitrate: number;
  hardwareAcceleration: HardwareAcceleration;
  resolutionLabel: '1080p' | '720p';
  downgradedTo720p: boolean;
}

export interface ResolvedAudioConfig {
  codec: typeof EXPORT_AUDIO_CODEC;
  sampleRate: typeof EXPORT_AUDIO_SAMPLE_RATE;
  numberOfChannels: 1 | 2;
  bitrate: number;
}

export interface ExportProgress {
  phase: 'preparing' | 'audio' | 'rendering' | 'muxing' | 'done';
  currentFrame: number;
  totalFrames: number;
  percent: number;
  etaSec: number;
  engine: 'webcodecs' | 'mediarecorder';
  width?: number;
  height?: number;
  fps?: 30 | 60;
  codec?: string;
  downgradedTo720p?: boolean;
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
  width?: number;
  height?: number;
  fps?: 30 | 60;
  codec?: string;
  audioIncluded?: boolean;
  downgradedTo720p?: boolean;
}

export interface WebCodecsCapability {
  supported: boolean;
  hasVideoEncoder: boolean;
  hasAudioEncoder: boolean;
  codecSupported: boolean;
  selectedVideoConfig: ResolvedVideoConfig | null;
  supportedVideoConfigs: ResolvedVideoConfig[];
  selectedAudioConfig: ResolvedAudioConfig | null;
  audioCodecSupported: boolean;
  diagnostics: string;
}

/**
 * Builds the ordered list of H.264 Level 4.2 WebCodecs VideoEncoder candidates:
 * 1) 1080x1920 @ target fps: avc1.64002a -> avc1.4d002a -> avc1.42002a (prefer-hardware, then no-preference)
 * 2) Automatic fallback to 720x1280 @ target fps: avc1.64002a -> avc1.4d002a -> avc1.42002a
 */
export function buildVideoEncoderCandidates(fps: 30 | 60): ResolvedVideoConfig[] {
  const tiers: Array<{
    width: number;
    height: number;
    resolutionLabel: '1080p' | '720p';
    downgradedTo720p: boolean;
    bitrate: number;
  }> = [
    {
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      resolutionLabel: '1080p',
      downgradedTo720p: false,
      bitrate: fps === 60 ? 8_000_000 : 5_500_000,
    },
    {
      width: FALLBACK_720P_WIDTH,
      height: FALLBACK_720P_HEIGHT,
      resolutionLabel: '720p',
      downgradedTo720p: true,
      bitrate: fps === 60 ? 5_000_000 : 3_500_000,
    },
  ];

  const accelModes: HardwareAcceleration[] = ['prefer-hardware', 'no-preference'];
  const candidates: ResolvedVideoConfig[] = [];

  for (const tier of tiers) {
    for (const hardwareAcceleration of accelModes) {
      for (const codec of H264_LEVEL_42_CODECS) {
        candidates.push({
          codec,
          width: tier.width,
          height: tier.height,
          framerate: fps,
          bitrate: tier.bitrate,
          hardwareAcceleration,
          resolutionLabel: tier.resolutionLabel,
          downgradedTo720p: tier.downgradedTo720p,
        });
      }
    }
  }

  return candidates;
}

/**
 * Probes `AudioEncoder.isConfigSupported` for AAC-LC (`mp4a.40.2`) at 48000Hz (stereo, then mono).
 */
export async function detectAudioEncoderSupport(): Promise<ResolvedAudioConfig | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }

  const candidates: ResolvedAudioConfig[] = [
    {
      codec: EXPORT_AUDIO_CODEC,
      sampleRate: EXPORT_AUDIO_SAMPLE_RATE,
      numberOfChannels: 2,
      bitrate: 128_000,
    },
    {
      codec: EXPORT_AUDIO_CODEC,
      sampleRate: EXPORT_AUDIO_SAMPLE_RATE,
      numberOfChannels: 1,
      bitrate: 96_000,
    },
  ];

  for (const cfg of candidates) {
    try {
      const check = await AudioEncoder.isConfigSupported(cfg);
      if (check.supported) {
        return cfg;
      }
    } catch {
      // Try next audio candidate
    }
  }

  return null;
}

/**
 * Probes all prioritized Level 4.2 H.264 configs via `VideoEncoder.isConfigSupported`
 * (1080p -> 720p auto-downgrade) plus AAC 48kHz AudioEncoder availability.
 */
export async function detectWebCodecsSupport(fps: 30 | 60 = 60): Promise<WebCodecsCapability> {
  const hasVideoEncoder =
    typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
  const hasAudioEncoder =
    typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined';

  if (!hasVideoEncoder) {
    return {
      supported: false,
      hasVideoEncoder: false,
      hasAudioEncoder,
      codecSupported: false,
      selectedVideoConfig: null,
      supportedVideoConfigs: [],
      selectedAudioConfig: null,
      audioCodecSupported: false,
      diagnostics: 'VideoEncoder / VideoFrame API غير متوفر في هذا المتصفح.',
    };
  }

  const candidates = buildVideoEncoderCandidates(fps);
  const supportedVideoConfigs: ResolvedVideoConfig[] = [];
  const rejectedReasons: string[] = [];

  for (const cand of candidates) {
    try {
      const check = await VideoEncoder.isConfigSupported({
        codec: cand.codec,
        width: cand.width,
        height: cand.height,
        bitrate: cand.bitrate,
        framerate: cand.framerate,
        hardwareAcceleration: cand.hardwareAcceleration,
      });
      if (check.supported) {
        supportedVideoConfigs.push(cand);
      } else {
        rejectedReasons.push(
          `${cand.codec}@${cand.width}x${cand.height}/${cand.framerate}fps(${cand.hardwareAcceleration}):unsupported`
        );
      }
    } catch (err) {
      const reason = err instanceof Error ? `${err.name}:${err.message}` : String(err);
      rejectedReasons.push(
        `${cand.codec}@${cand.width}x${cand.height}/${cand.framerate}fps(${cand.hardwareAcceleration}):${reason}`
      );
    }
  }

  const selectedVideoConfig = supportedVideoConfigs[0] ?? null;
  const selectedAudioConfig = hasAudioEncoder ? await detectAudioEncoderSupport() : null;

  const diagnostics = selectedVideoConfig
    ? `WebCodecs ready: ${selectedVideoConfig.codec} ${selectedVideoConfig.width}x${selectedVideoConfig.height}@${selectedVideoConfig.framerate}fps (${selectedVideoConfig.hardwareAcceleration}) | Audio AAC 48kHz: ${
        selectedAudioConfig ? `${selectedAudioConfig.numberOfChannels}ch` : 'unavailable'
      }`
    : `All H.264 Level 4.2 configs rejected (${rejectedReasons.slice(0, 4).join('; ')})`;

  return {
    supported: Boolean(selectedVideoConfig),
    hasVideoEncoder,
    hasAudioEncoder,
    codecSupported: Boolean(selectedVideoConfig),
    selectedVideoConfig,
    supportedVideoConfigs,
    selectedAudioConfig,
    audioCodecSupported: Boolean(selectedAudioConfig),
    diagnostics,
  };
}

export function sanitizeFilename(name: string, ext: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 60);
  return `${cleaned || 'tactix_reel'}.${ext}`;
}

export function formatTechnicalError(err: unknown): string {
  if (err instanceof ExportError) {
    return `${err.code}: ${err.technicalDetail}`;
  }
  if (err instanceof Error) {
    return `${err.name}: ${err.message}`;
  }
  return String(err);
}

/**
 * Triggers a browser file download. Uses a 60s revocation delay so mobile/tablet
 * Chrome download managers never cancel an active blob download prematurely.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

export interface BackpressureEncoderLike {
  readonly encodeQueueSize: number;
  readonly state: string;
  addEventListener?: (
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions | boolean
  ) => void;
  removeEventListener?: (
    type: string,
    listener: EventListenerOrEventListenerObject
  ) => void;
}

/**
 * Strict RAM & backpressure guard:
 * Pauses the encoding loop whenever `encoder.encodeQueueSize > maxQueueSize` (default 4),
 * waking immediately on the `dequeue` event or a short 12ms poll until the queue drains.
 */
export async function waitForEncoderBackpressure(
  encoder: BackpressureEncoderLike,
  maxQueueSize = MAX_ENCODE_QUEUE_SIZE,
  getError?: () => Error | null,
  signal?: AbortSignal,
  pollIntervalMs = 12
): Promise<void> {
  while (encoder.encodeQueueSize > maxQueueSize) {
    if (signal?.aborted) {
      throw new ExportError(
        'EXPORT/CANCELLED',
        'تم إلغاء التصدير بناءً على طلبك.',
        'AbortSignal triggered while waiting for encoder backpressure queue to drain',
        true
      );
    }

    const asyncErr = getError?.();
    if (asyncErr) {
      throw asyncErr;
    }

    if (encoder.state === 'closed') {
      throw new ExportError(
        'EXPORT/ENCODER_CLOSED',
        'توقف مشفّر الفيديو بشكل مفاجئ أثناء ضغط الإطارات.',
        `Encoder entered closed state while encodeQueueSize=${encoder.encodeQueueSize}`
      );
    }

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = (): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (typeof encoder.removeEventListener === 'function') {
          encoder.removeEventListener('dequeue', onDequeue);
        }
        resolve();
      };
      const onDequeue = (): void => {
        if (encoder.encodeQueueSize <= maxQueueSize || encoder.state === 'closed') {
          finish();
        }
      };
      const timer = setTimeout(finish, pollIntervalMs);
      if (typeof encoder.addEventListener === 'function') {
        encoder.addEventListener('dequeue', onDequeue, { once: true });
      }
    });
  }
}

async function encodeAudioBufferAac(
  masterAudio: AudioBuffer,
  audioConfig: ResolvedAudioConfig,
  muxer: Muxer<ArrayBufferTarget>,
  signal?: AbortSignal
): Promise<void> {
  const sampleRate = audioConfig.sampleRate;
  const channels = Math.min(audioConfig.numberOfChannels, masterAudio.numberOfChannels);

  let encodeError: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      encodeError = new ExportError(
        'EXPORT/AUDIO_ENCODE_ERROR',
        'حدث خطأ أثناء ضغط الصوت AAC.',
        formatTechnicalError(err)
      );
    },
  });

  try {
    encoder.configure({
      codec: audioConfig.codec,
      sampleRate,
      numberOfChannels: channels,
      bitrate: audioConfig.bitrate,
    });
  } catch (err) {
    if (encoder.state !== 'closed') encoder.close();
    throw new ExportError(
      'EXPORT/AUDIO_CONFIG_ERROR',
      'تعذر تهيئة مشفّر الصوت AAC (mp4a.40.2 @ 48000Hz).',
      formatTechnicalError(err)
    );
  }

  try {
    const chunkFrames = 1024;
    const totalFrames = masterAudio.length;
    const left = masterAudio.getChannelData(0);
    const right = channels > 1 ? masterAudio.getChannelData(1) : left;

    for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
      if (signal?.aborted) {
        throw new ExportError(
          'EXPORT/CANCELLED',
          'تم إلغاء التصدير بناءً على طلبك.',
          'AbortSignal triggered during AAC audio encoding',
          true
        );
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

      try {
        encoder.encode(audioData);
      } finally {
        audioData.close();
      }

      if (encoder.encodeQueueSize > 8) {
        await waitForEncoderBackpressure(encoder, 8, () => encodeError, signal);
      }
    }

    await encoder.flush();
    if (signal?.aborted) {
      throw new ExportError(
        'EXPORT/CANCELLED',
        'تم إلغاء التصدير بناءً على طلبك.',
        'AbortSignal triggered while AAC encoder was flushing.',
        true
      );
    }
    if (encodeError) throw encodeError;
  } finally {
    if (encoder.state !== 'closed') {
      encoder.close();
    }
  }
}

/**
 * Primary Deterministic Offline Frame-by-Frame MP4 Exporter using WebCodecs + mp4-muxer:
 * - Probes H.264 Level 4.2 codecs in strict order (avc1.64002a -> avc1.4d002a -> avc1.42002a)
 *   for real 60fps support on Android/Tablet Chrome.
 * - Automatically steps down from 1080x1920@60fps to 720x1280@60fps if 1080p60 is rejected.
 * - Enforces strict RAM management: immediate `frame.close()` and backpressure pause when `encodeQueueSize > 4`.
 * - Verifies `AudioEncoder` (`mp4a.40.2` @ 48000Hz) before muxing audio.
 * - Falls back automatically to `MediaRecorder` (`isTypeSupported`) if WebCodecs is unavailable.
 */
export async function exportReelToMp4(
  project: ReelProject,
  options: ExportOptions
): Promise<ExportResult> {
  const { fps, enableBroadcastEq = true, enableSfx = true, assets = {}, signal, onProgress } =
    options;

  if (signal?.aborted) {
    throw new ExportError(
      'EXPORT/CANCELLED',
      'تم إلغاء التصدير قبل البدء.',
      'AbortSignal was already aborted at export start',
      true
    );
  }

  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready.catch(() => undefined);
  }

  const cap = await detectWebCodecsSupport(fps);
  if (!cap.supported || cap.supportedVideoConfigs.length === 0) {
    return exportViaMediaRecorder(project, {
      fps,
      enableBroadcastEq,
      enableSfx,
      assets,
      signal,
      onProgress,
      webCodecsFallbackReason: cap.diagnostics,
    });
  }

  const totalDurationMs = Math.max(1500, getTotalDurationMs(project));
  const totalFrames = Math.max(1, Math.ceil((totalDurationMs / 1000) * fps));

  // Verify which supported candidate actually configures cleanly at runtime (handles Android MediaCodec quirks)
  let chosenVideoConfig: ResolvedVideoConfig | null = null;
  let videoEncoder: VideoEncoder | null = null;
  let videoEncodeError: Error | null = null;
  const configureFailures: string[] = [];

  // Prepare audio mix BEFORE creating the muxer so we know definitively if AAC audio will be included
  onProgress?.({
    phase: 'audio',
    currentFrame: 0,
    totalFrames,
    percent: 4,
    etaSec: Math.ceil(totalFrames / Math.max(15, fps * 0.6)),
    engine: 'webcodecs',
    width: cap.selectedVideoConfig?.width,
    height: cap.selectedVideoConfig?.height,
    fps,
    codec: cap.selectedVideoConfig?.codec,
    downgradedTo720p: cap.selectedVideoConfig?.downgradedTo720p,
  });

  let masterAudio: AudioBuffer | null = null;
  let resolvedAudioConfig: ResolvedAudioConfig | null = null;
  let exportedAudioDurationsMs: Record<string, number> | undefined;

  if (cap.selectedAudioConfig && typeof OfflineAudioContext !== 'undefined') {
    try {
      const mixResult = await renderOfflineMasterMixWithSync(project, {
        sampleRate: EXPORT_AUDIO_SAMPLE_RATE,
        enableBroadcastEq,
        enableSfx,
      });
      masterAudio = mixResult.buffer;
      exportedAudioDurationsMs = mixResult.sceneAudioDurationsMs;
      resolvedAudioConfig = cap.selectedAudioConfig;
    } catch {
      // Proceed with video-only MP4 if OfflineAudioContext fails on a restricted mobile device
      masterAudio = null;
      exportedAudioDurationsMs = undefined;
      resolvedAudioConfig = null;
    }
  }

  if (signal?.aborted) {
    throw new ExportError(
      'EXPORT/CANCELLED',
      'تم إلغاء التصدير بناءً على طلبك.',
      'AbortSignal triggered after offline audio preparation',
      true
    );
  }

  const target = new ArrayBufferTarget();
  let muxer: Muxer<ArrayBufferTarget> | null = null;

  for (const candidate of cap.supportedVideoConfigs) {
    let candidateError: Error | null = null;
    const candidateMuxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width: candidate.width,
        height: candidate.height,
      },
      audio:
        resolvedAudioConfig && masterAudio
          ? {
              codec: 'aac',
              numberOfChannels: Math.min(
                resolvedAudioConfig.numberOfChannels,
                masterAudio.numberOfChannels
              ),
              sampleRate: resolvedAudioConfig.sampleRate,
            }
          : undefined,
      fastStart: 'in-memory',
    });

    const candidateEncoder = new VideoEncoder({
      output: (chunk, meta) => candidateMuxer.addVideoChunk(chunk, meta),
      error: (err) => {
        const wrapped = new ExportError(
          'EXPORT/VIDEO_ENCODE_ERROR',
          'حدث خطأ في مشفّر الفيديو (WebCodecs VideoEncoder).',
          `${candidate.codec} (${candidate.width}x${candidate.height}@${candidate.framerate}fps, ${candidate.hardwareAcceleration}): ${formatTechnicalError(err)}`
        );
        candidateError = wrapped;
        videoEncodeError = wrapped;
      },
    });

    try {
      candidateEncoder.configure({
        codec: candidate.codec,
        width: candidate.width,
        height: candidate.height,
        bitrate: candidate.bitrate,
        framerate: candidate.framerate,
        hardwareAcceleration: candidate.hardwareAcceleration,
      });
      if (candidateError || candidateEncoder.state === 'closed') {
        throw candidateError ?? new Error('VideoEncoder closed immediately after configure()');
      }
      chosenVideoConfig = candidate;
      videoEncoder = candidateEncoder;
      muxer = candidateMuxer;
      break;
    } catch (err) {
      configureFailures.push(
        `${candidate.codec}@${candidate.width}x${candidate.height}(${candidate.hardwareAcceleration}): ${formatTechnicalError(err)}`
      );
      if (candidateEncoder.state !== 'closed') {
        try {
          candidateEncoder.close();
        } catch {
          // ignore close errors on failed encoder
        }
      }
      videoEncodeError = null;
    }
  }

  if (!chosenVideoConfig || !videoEncoder || !muxer) {
    // Graceful MediaRecorder fallback if all runtime WebCodecs configurations failed on this device
    return exportViaMediaRecorder(project, {
      fps,
      enableBroadcastEq,
      enableSfx,
      assets,
      signal,
      onProgress,
      webCodecsFallbackReason: `VideoEncoder.configure failed for all candidates: ${configureFailures.join(' | ')}`,
    });
  }

  const renderCanvas = document.createElement('canvas');
  renderCanvas.width = CANVAS_WIDTH;
  renderCanvas.height = CANVAS_HEIGHT;
  const renderCtx = renderCanvas.getContext('2d');
  if (!renderCtx) {
    if (videoEncoder.state !== 'closed') videoEncoder.close();
    throw new ExportError(
      'EXPORT/CANVAS_ERROR',
      'تعذر إنشاء سياق الرسم للتصدير.',
      'HTMLCanvasElement.getContext("2d") returned null for 1080x1920 render canvas'
    );
  }

  const needsDownscale =
    chosenVideoConfig.width !== CANVAS_WIDTH || chosenVideoConfig.height !== CANVAS_HEIGHT;
  let encodeCanvas: HTMLCanvasElement = renderCanvas;
  let encodeCtx: CanvasRenderingContext2D | null = null;

  if (needsDownscale) {
    encodeCanvas = document.createElement('canvas');
    encodeCanvas.width = chosenVideoConfig.width;
    encodeCanvas.height = chosenVideoConfig.height;
    encodeCtx = encodeCanvas.getContext('2d');
    if (!encodeCtx) {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
      throw new ExportError(
        'EXPORT/CANVAS_ERROR',
        'تعذر إنشاء سياق تصغير الدقة (720p) للتصدير.',
        `HTMLCanvasElement.getContext("2d") returned null for ${chosenVideoConfig.width}x${chosenVideoConfig.height} encode canvas`
      );
    }
    encodeCtx.imageSmoothingEnabled = true;
    encodeCtx.imageSmoothingQuality = 'high';
  }

  const theme = getTheme(project.themeId);
  let caches = buildRenderCaches(theme);
  const startWall = performance.now();

  try {
    for (let f = 0; f < totalFrames; f++) {
      if (signal?.aborted) {
        throw new ExportError(
          'EXPORT/CANCELLED',
          'تم إلغاء التصدير بناءً على طلبك.',
          `AbortSignal triggered at frame ${f}/${totalFrames}`,
          true
        );
      }
      if (videoEncodeError) throw videoEncodeError;

      // Strict RAM & Backpressure control BEFORE creating the next VideoFrame
      if (videoEncoder.encodeQueueSize > MAX_ENCODE_QUEUE_SIZE) {
        await waitForEncoderBackpressure(
          videoEncoder,
          MAX_ENCODE_QUEUE_SIZE,
          () => videoEncodeError,
          signal
        );
      }

      const timeMs = (f / fps) * 1000;
      caches = renderFrame(renderCtx, timeMs, project, theme, caches, {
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

      if (needsDownscale && encodeCtx) {
        encodeCtx.clearRect(0, 0, chosenVideoConfig.width, chosenVideoConfig.height);
        encodeCtx.drawImage(
          renderCanvas,
          0,
          0,
          chosenVideoConfig.width,
          chosenVideoConfig.height
        );
      }

      const timestampUs = Math.round((f * 1_000_000) / fps);
      const durationUs = Math.round(1_000_000 / fps);
      const frame = new VideoFrame(encodeCanvas, {
        timestamp: timestampUs,
        duration: durationUs,
      });

      try {
        videoEncoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
      } catch (err) {
        throw new ExportError(
          'EXPORT/VIDEO_ENCODE_ERROR',
          'فشل ضغط أحد إطارات الفيديو أثناء التصدير.',
          `Frame ${f}/${totalFrames} (${chosenVideoConfig.codec} ${chosenVideoConfig.width}x${chosenVideoConfig.height}@${fps}fps): ${formatTechnicalError(err)}`
        );
      } finally {
        // Immediate deterministic VRAM/RAM release for every single frame
        frame.close();
      }

      // Enforce strict backpressure immediately after enqueueing if queue exceeds 4
      if (videoEncoder.encodeQueueSize > MAX_ENCODE_QUEUE_SIZE) {
        await waitForEncoderBackpressure(
          videoEncoder,
          MAX_ENCODE_QUEUE_SIZE,
          () => videoEncodeError,
          signal
        );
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
          width: chosenVideoConfig.width,
          height: chosenVideoConfig.height,
          fps,
          codec: chosenVideoConfig.codec,
          downgradedTo720p: chosenVideoConfig.downgradedTo720p,
        });
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    try {
      await videoEncoder.flush();
    } catch (err) {
      throw new ExportError(
        'EXPORT/VIDEO_FLUSH_ERROR',
        'فشل إنهاء ضغط إطارات الفيديو (flush).',
        `${chosenVideoConfig.codec} ${chosenVideoConfig.width}x${chosenVideoConfig.height}@${fps}fps: ${formatTechnicalError(err)}`
      );
    }
    if (signal?.aborted) {
      throw new ExportError(
        'EXPORT/CANCELLED',
        'تم إلغاء التصدير بناءً على طلبك.',
        'AbortSignal triggered while the video encoder was flushing.',
        true
      );
    }
    if (videoEncodeError) throw videoEncodeError;

    onProgress?.({
      phase: 'muxing',
      currentFrame: totalFrames,
      totalFrames,
      percent: 95,
      etaSec: 1,
      engine: 'webcodecs',
      width: chosenVideoConfig.width,
      height: chosenVideoConfig.height,
      fps,
      codec: chosenVideoConfig.codec,
      downgradedTo720p: chosenVideoConfig.downgradedTo720p,
    });

    const audioIncluded = Boolean(resolvedAudioConfig && masterAudio);
    if (signal?.aborted) {
      throw new ExportError(
        'EXPORT/CANCELLED',
        'تم إلغاء التصدير بناءً على طلبك.',
        'AbortSignal triggered before MP4 mux finalization.',
        true
      );
    }
    if (resolvedAudioConfig && masterAudio) {
      await encodeAudioBufferAac(masterAudio, resolvedAudioConfig, muxer, signal);
    }
    if (signal?.aborted) {
      throw new ExportError(
        'EXPORT/CANCELLED',
        'تم إلغاء التصدير بناءً على طلبك.',
        'AbortSignal triggered after audio encoding and before MP4 mux finalization.',
        true
      );
    }

    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    if (blob.size === 0) {
      throw new ExportError(
        'EXPORT/EMPTY_OUTPUT',
        'تم إنشاء ملف فيديو فارغ (0 بايت).',
        `mp4-muxer produced empty ArrayBuffer for ${chosenVideoConfig.codec} ${chosenVideoConfig.width}x${chosenVideoConfig.height}`
      );
    }

    onProgress?.({
      phase: 'done',
      currentFrame: totalFrames,
      totalFrames,
      percent: 100,
      etaSec: 0,
      engine: 'webcodecs',
      width: chosenVideoConfig.width,
      height: chosenVideoConfig.height,
      fps,
      codec: chosenVideoConfig.codec,
      downgradedTo720p: chosenVideoConfig.downgradedTo720p,
    });

    return {
      blob,
      filename: sanitizeFilename(project.name, 'mp4'),
      mimeType: 'video/mp4',
      engine: 'webcodecs',
      width: chosenVideoConfig.width,
      height: chosenVideoConfig.height,
      fps,
      codec: chosenVideoConfig.codec,
      audioIncluded,
      downgradedTo720p: chosenVideoConfig.downgradedTo720p,
    };
  } finally {
    if (videoEncoder.state !== 'closed') {
      try {
        videoEncoder.close();
      } catch {
        // ignore close error on cleanup
      }
    }
  }
}
