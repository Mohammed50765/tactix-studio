import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import {
  EXPORT_AUDIO_CODEC,
  EXPORT_AUDIO_SAMPLE_RATE,
  H264_LEVEL_42_CODECS,
} from '../export/mp4Exporter';
import { ProductionViewportAspect } from './types';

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
  const clampedDuration = Math.max(1, Math.min(40, durationSec));
  const totalFrames = Math.max(1, Math.round(clampedDuration * fps));
  const exactDurationSec = totalFrames / fps;
  return {
    fps,
    durationSec: exactDurationSec,
    totalFrames,
    dtSec: 1 / fps,
    frameDurationUs: Math.round(1_000_000 / fps),
  };
}

export function computeExportFrameTimestampUs(frameIndex: number, fps: 30 | 60): number {
  return Math.round((frameIndex * 1_000_000) / fps);
}

export interface Human3DExportOptions {
  canvas: HTMLCanvasElement;
  aspect: ProductionViewportAspect;
  durationSec: number;
  fps?: 30 | 60;
  filenameBase?: string;
  audioBuffer?: AudioBuffer | null;
  onProgress?: (percent: number, phase: string) => void;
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
  muxerCodec: 'aac' | 'opus';
  encoderConfig: AudioEncoderConfig;
}

async function resolveSupportedAudioConfig(
  sampleRate: number,
  numberOfChannels: 1 | 2
): Promise<ResolvedAudioConfig | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }
  const candidates: Array<{ muxerCodec: 'aac' | 'opus'; codec: string }> = [
    { muxerCodec: 'aac', codec: EXPORT_AUDIO_CODEC },
    { muxerCodec: 'opus', codec: 'opus' },
  ];
  for (const cand of candidates) {
    const config: AudioEncoderConfig = {
      codec: cand.codec,
      sampleRate,
      numberOfChannels,
      bitrate: 128_000,
    };
    try {
      const support = await AudioEncoder.isConfigSupported(config);
      if (support.supported) {
        return {
          muxerCodec: cand.muxerCodec,
          encoderConfig: support.config ?? config,
        };
      }
    } catch {
      // try next audio codec
    }
  }
  return null;
}

async function encodeAudioTrackIfSupported(
  audioBuffer: AudioBuffer,
  durationSec: number,
  muxer: Muxer<ArrayBufferTarget>,
  resolvedAudio: ResolvedAudioConfig
): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return false;
  }
  const numberOfChannels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels)) as 1 | 2;
  const sampleRate = resolvedAudio.encoderConfig.sampleRate || audioBuffer.sampleRate || EXPORT_AUDIO_SAMPLE_RATE;

  let audioErr: Error | null = null;
  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      audioErr = err instanceof Error ? err : new Error(String(err));
    },
  });
  audioEncoder.configure(resolvedAudio.encoderConfig);

  try {
    const maxSamples = Math.min(audioBuffer.length, Math.round(durationSec * sampleRate));
    const chunkFrames = 960;
    for (let offset = 0; offset < maxSamples; offset += chunkFrames) {
      if (audioErr) throw audioErr;
      const frames = Math.min(chunkFrames, maxSamples - offset);
      const planar = new Float32Array(frames * numberOfChannels);
      for (let ch = 0; ch < numberOfChannels; ch++) {
        const channelData = audioBuffer.getChannelData(ch);
        planar.set(channelData.subarray(offset, offset + frames), ch * frames);
      }
      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: frames,
        numberOfChannels,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();
      if (audioEncoder.encodeQueueSize >= 8) {
        await audioEncoder.flush();
      }
    }
    await audioEncoder.flush();
    if (audioErr) throw audioErr;
    return true;
  } finally {
    if (audioEncoder.state !== 'closed') {
      audioEncoder.close();
    }
  }
}

/**
 * Exports a deterministic 3D tactical video directly from the Babylon.js canvas, reusing MAYDAN's
 * H.264 WebCodecs + mp4-muxer pipeline with automatic MediaRecorder fallback.
 */
export async function exportHumanMotion3DVideo(
  options: Human3DExportOptions
): Promise<Human3DExportResult> {
  const schedule = buildDeterministicExportSchedule(options.durationSec, options.fps ?? 30);
  const { fps, durationSec, totalFrames, dtSec, frameDurationUs } = schedule;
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

  // Try MAYDAN's WebCodecs + mp4-muxer H.264 pipeline first.
  // If the browser cannot encode the requested audio format, prefer the real-time
  // MediaRecorder path below so narration/SFX can still be captured as a live audio track.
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

  if (selectedVideoConfig && (!audioBuffer || resolvedAudio)) {

    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width,
        height,
      },
      ...(resolvedAudio && audioBuffer
        ? {
            audio: {
              codec: resolvedAudio.muxerCodec,
              numberOfChannels: audioChannels,
              sampleRate: audioSampleRate,
            },
          }
        : {}),
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    let encoderError: Error | null = null;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });

    encoder.configure(selectedVideoConfig);

    try {
      for (let i = 0; i < totalFrames; i++) {
        if (encoderError) throw encoderError;

        renderDeterministic(i);
        blitCanvasCover(options.canvas, ctx, width, height);
        if (options.renderOverlay) {
          options.renderOverlay(ctx, width, height, i / fps);
        }

        const frame = new VideoFrame(offscreen, {
          timestamp: computeExportFrameTimestampUs(i, fps),
          duration: frameDurationUs,
        });
        try {
          encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
        } finally {
          frame.close();
        }

        while (encoder.encodeQueueSize >= 8) {
          if (encoderError) throw encoderError;
          await new Promise((r) => setTimeout(r, 4));
        }
        if (i % 4 === 0 || i === totalFrames - 1) {
          options.onProgress?.(
            Math.round(((i + 1) / totalFrames) * 95),
            `Encoding MP4 (${i + 1}/${totalFrames})`
          );
          await new Promise((r) => setTimeout(r, 8));
        }
      }

      await encoder.flush();
      if (encoderError) throw encoderError;
    } finally {
      if (encoder.state !== 'closed') {
        encoder.close();
      }
    }

    let audioIncluded = false;
    if (resolvedAudio && audioBuffer) {
      options.onProgress?.(97, 'Encoding synchronized audio track...');
      audioIncluded = await encodeAudioTrackIfSupported(
        audioBuffer,
        durationSec,
        muxer,
        resolvedAudio
      );
    }

    muxer.finalize();
    options.onProgress?.(100, `Finalized MP4 (${totalFrames} frames)`);

    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    return {
      blob,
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
  }

  // Automatic fallback: MediaRecorder capture from composition canvas
  if (typeof MediaRecorder === 'undefined' || typeof offscreen.captureStream !== 'function') {
    throw new Error('Browser supports neither WebCodecs nor MediaRecorder video export.');
  }

  const videoStream = offscreen.captureStream(fps);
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

  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });
  let recorderStarted = false;
  try {
    recorder.start(200);
    recorderStarted = true;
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
      renderDeterministic(i);
      blitCanvasCover(options.canvas, ctx, width, height);
      if (options.renderOverlay) {
        options.renderOverlay(ctx, width, height, i / fps);
      }
      if (i % 6 === 0 || i === totalFrames - 1) {
        options.onProgress?.(
          Math.round(((i + 1) / totalFrames) * 100),
          `Recording WebM (${i + 1}/${totalFrames})`
        );
      }
      await new Promise((r) => setTimeout(r, Math.round(1000 / fps)));
    }

    recorder.stop();
    recorderStarted = false;
    await stopped;
  } finally {
    if (recorderStarted && recorder.state !== 'inactive') {
      recorder.stop();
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
