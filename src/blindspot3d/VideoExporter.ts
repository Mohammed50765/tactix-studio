import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { type AudioEngine } from './AudioEngine';
import { type EpisodeChoreography } from './episodes';
import { type ProjectedLabelCoords, type ThreeScene } from './ThreeScene';
import {
  type BlindSpotFrameState,
  MESSI_CR7_DURATION_SEC,
  resolveCalloutLabelPositions,
  TOTAL_DURATION_SEC,
} from './timeline';

export type ExportFps = 30 | 60;

export interface VideoExportOptions {
  fps: ExportFps;
  filenameBase: string;
  onProgress?: (percent: number, currentSec: number, totalSec: number) => void;
  signal?: AbortSignal;
}

export interface VideoExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
}

export const MP4_EXPORT_CONFIG = {
  width: 1080,
  height: 1920,
  videoCodec: 'avc1.420028',
  videoBitrate: 8_000_000,
  framerate: 30,
  audioCodec: 'mp4a.40.2',
  audioSampleRate: 44100,
  audioChannels: 2,
  audioBitrate: 128_000,
  fastStart: 'in-memory' as const,
  filename: 'blindspot_reel.mp4',
} as const;

const H264_CODEC_CANDIDATES: readonly string[] = [
  'avc1.420028',
  'avc1.42E028',
  'avc1.4D4028',
  'avc1.640028',
  'avc1.420032',
] as const;

export function resolveExportDurationSec(
  episodeDurationSec: number,
  voiceoverDurationSec: number | null,
  choreography: EpisodeChoreography = 'messi-cr7-47s'
): number {
  if (
    voiceoverDurationSec !== null &&
    Number.isFinite(voiceoverDurationSec) &&
    voiceoverDurationSec > 0
  ) {
    return Math.max(0.5, episodeDurationSec > 0 ? episodeDurationSec : voiceoverDurationSec);
  }
  const minFloor = choreography === 'messi-cr7-47s' ? MESSI_CR7_DURATION_SEC : TOTAL_DURATION_SEC;
  return Math.max(episodeDurationSec || 0, minFloor);
}

export interface OfflineExportSchedule {
  totalFrames: number;
  fps: number;
  durationSec: number;
  getTimestampUs: (frameIndex: number) => number;
  getDurationUs: (frameIndex: number) => number;
  getTimelineSec: (frameIndex: number) => number;
}

export function computeOfflineExportSchedule(
  durationSec: number,
  fps: number = MP4_EXPORT_CONFIG.framerate
): OfflineExportSchedule {
  const safeFps = fps > 0 ? fps : MP4_EXPORT_CONFIG.framerate;
  const safeDur = Math.max(0.1, durationSec);
  const totalFrames = Math.max(1, Math.ceil(safeDur * safeFps));
  const getTimestampUs = (frameIndex: number): number =>
    Math.round((frameIndex * 1_000_000) / safeFps);
  const getDurationUs = (frameIndex: number): number =>
    Math.max(1, getTimestampUs(frameIndex + 1) - getTimestampUs(frameIndex));
  const getTimelineSec = (frameIndex: number): number =>
    Math.min(safeDur, frameIndex / safeFps);
  return {
    totalFrames,
    fps: safeFps,
    durationSec: safeDur,
    getTimestampUs,
    getDurationUs,
    getTimelineSec,
  };
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

async function resolveSupportedVideoConfig(
  width: number,
  height: number,
  bitrate: number,
  framerate: number
): Promise<VideoEncoderConfig> {
  const hardwareModes: Array<HardwareAcceleration | undefined> = [
    undefined,
    'prefer-software',
  ];
  for (const hardwareAcceleration of hardwareModes) {
    for (const codec of H264_CODEC_CANDIDATES) {
      const candidate: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate,
        ...(hardwareAcceleration ? { hardwareAcceleration } : {}),
      };
      try {
        const res = await VideoEncoder.isConfigSupported(candidate);
        if (res.supported) {
          return candidate;
        }
      } catch {
        // Probe next H.264 profile
      }
    }
  }
  throw new Error('المتصفح لا يدعم ترميز الفيديو H.264 (avc1) عبر WebCodecs.');
}

interface ResolvedAudioConfig {
  encoderConfig: AudioEncoderConfig;
  muxerCodec: 'aac' | 'opus';
}

async function resolveSupportedAudioConfig(): Promise<ResolvedAudioConfig | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') {
    return null;
  }
  const candidates: Array<{ encoderConfig: AudioEncoderConfig; muxerCodec: 'aac' | 'opus' }> = [
    {
      muxerCodec: 'aac',
      encoderConfig: {
        codec: MP4_EXPORT_CONFIG.audioCodec,
        sampleRate: MP4_EXPORT_CONFIG.audioSampleRate,
        numberOfChannels: MP4_EXPORT_CONFIG.audioChannels,
        bitrate: MP4_EXPORT_CONFIG.audioBitrate,
      },
    },
    {
      muxerCodec: 'aac',
      encoderConfig: {
        codec: MP4_EXPORT_CONFIG.audioCodec,
        sampleRate: 48000,
        numberOfChannels: MP4_EXPORT_CONFIG.audioChannels,
        bitrate: MP4_EXPORT_CONFIG.audioBitrate,
      },
    },
    {
      muxerCodec: 'opus',
      encoderConfig: {
        codec: 'opus',
        sampleRate: 48000,
        numberOfChannels: MP4_EXPORT_CONFIG.audioChannels,
        bitrate: MP4_EXPORT_CONFIG.audioBitrate,
      },
    },
  ];
  for (const candidate of candidates) {
    try {
      const res = await AudioEncoder.isConfigSupported(candidate.encoderConfig);
      if (res.supported) {
        return candidate;
      }
    } catch {
      // Probe next audio encoder config
    }
  }
  return null;
}

function wrapArabicLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Draws the complete luxury minimal Arabic HUD directly onto the 1080x1920 compositing canvas
 * so every exported frame matches the live preview 100% (Cairo 900 RTL + gold brackets +
 * borderless de-overlapped on-pitch labels + Golden Rule outro card).
 */
function drawBakedHudOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: BlindSpotFrameState,
  labels: ProjectedLabelCoords
): void {
  ctx.save();

  // 1. Rich Dark Cinematic Edge Vignette
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.54,
    width * 0.28,
    width * 0.5,
    height * 0.54,
    height * 0.62
  );
  vig.addColorStop(0, 'rgba(6, 8, 11, 0)');
  vig.addColorStop(1, 'rgba(4, 6, 8, 0.80)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  // 2. Rewind Horizontal Scanlines (13.0s - 14.2s)
  if (state.rewindIntensity > 0.04) {
    ctx.save();
    ctx.globalAlpha = state.glitchIntensity * 0.55;
    ctx.fillStyle = 'rgba(232, 207, 160, 0.16)';
    for (let y = 0; y < height; y += 14) {
      ctx.fillRect(0, y, width, 3);
    }
    const barY = (((state.timeSec * 310) % 80) + 10) * 0.01 * height;
    ctx.fillStyle = 'rgba(212, 175, 55, 0.18)';
    ctx.fillRect(0, barY, width, 54);
    ctx.restore();
  }

  // 3. Phase 7 Golden Rule Outro Backdrop & Architectural Card (34.0s - 42.0s)
  const outroOpacity = state.outroFade;
  if (outroOpacity > 0.02) {
    ctx.save();
    ctx.globalAlpha = outroOpacity;
    ctx.fillStyle = 'rgba(7, 9, 12, 0.90)';
    ctx.fillRect(0, 0, width, height);

    // Subtle champagne-gold 6v6 pitch watermark behind Golden Rule card
    ctx.save();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.11)';
    ctx.lineWidth = 4;
    const wmW = width * 0.68;
    const wmH = height * 0.68;
    const wmX = (width - wmW) / 2;
    const wmY = (height - wmH) / 2;
    ctx.strokeRect(wmX, wmY, wmW, wmH);
    ctx.beginPath();
    ctx.moveTo(wmX, height / 2);
    ctx.lineTo(wmX + wmW, height / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, wmW * 0.18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeRect(width / 2 - wmW * 0.3, wmY, wmW * 0.6, wmH * 0.15);
    ctx.strokeRect(width / 2 - wmW * 0.3, wmY + wmH * 0.85, wmW * 0.6, wmH * 0.15);
    ctx.restore();

    const cardW = width * 0.82;
    const cardH = state.goldenRuleSubLine ? 485 : 440;
    const cardX = (width - cardW) / 2;
    const cardY = (height - cardH) / 2;

    ctx.fillStyle = 'rgba(12, 15, 20, 0.96)';
    ctx.fillRect(cardX, cardY, cardW, cardH);
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.68)';
    ctx.lineWidth = 3;
    ctx.strokeRect(cardX, cardY, cardW, cardH);

    const tick = 26;
    ctx.strokeStyle = '#F5DF9C';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(cardX, cardY + tick);
    ctx.lineTo(cardX, cardY);
    ctx.lineTo(cardX + tick, cardY);
    ctx.moveTo(cardX + cardW - tick, cardY);
    ctx.lineTo(cardX + cardW, cardY);
    ctx.lineTo(cardX + cardW, cardY + tick);
    ctx.moveTo(cardX, cardY + cardH - tick);
    ctx.lineTo(cardX, cardY + cardH);
    ctx.lineTo(cardX + tick, cardY + cardH);
    ctx.moveTo(cardX + cardW - tick, cardY + cardH);
    ctx.lineTo(cardX + cardW, cardY + cardH);
    ctx.lineTo(cardX + cardW, cardY + cardH - tick);
    ctx.stroke();

    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = '800 30px "Cairo", sans-serif';
    ctx.fillStyle = '#D4AF37';
    ctx.fillText('القاعدة الذهبية', width / 2, cardY + 74);

    ctx.fillStyle = 'rgba(212, 175, 55, 0.6)';
    ctx.fillRect(width / 2 - 75, cardY + 112, 150, 2);

    ctx.font = '900 50px "Cairo", sans-serif';
    ctx.fillStyle = '#F8E9BA';
    const ruleLines = wrapArabicLines(ctx, state.goldenRule, cardW - 96);
    const lineH = 72;
    const ruleCenterY = state.goldenRuleSubLine ? cardY + 215 : cardY + 230;
    const startY = ruleCenterY - ((ruleLines.length - 1) * lineH) / 2;
    ruleLines.forEach((ln, idx) => {
      ctx.fillText(ln, width / 2, startY + idx * lineH);
    });

    if (state.goldenRuleSubLine) {
      ctx.font = '800 30px "Cairo", sans-serif';
      ctx.fillStyle = '#E8CFA0';
      const subRuleLines = wrapArabicLines(ctx, state.goldenRuleSubLine, cardW - 96).slice(0, 2);
      subRuleLines.forEach((ln, idx) => {
        ctx.fillText(ln, width / 2, cardY + 338 + idx * 42);
      });
    }

    ctx.font = '700 28px "Cairo", sans-serif';
    ctx.fillStyle = '#9DA2AD';
    ctx.fillText(`الزاوية العمياء • الحلقة ${state.episodeNumber}`, width / 2, cardY + cardH - 48);
    ctx.restore();
  }

  // 4. Thin Champagne-Gold L-Shaped Viewfinder Corner Brackets (Perimeter)
  const bxL = width * 0.04;
  const bxR = width * 0.96;
  const byT = height * 0.022;
  const byB = height * 0.968;
  const bLen = 38;
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.78)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(bxL, byT + bLen);
  ctx.lineTo(bxL, byT);
  ctx.lineTo(bxL + bLen, byT);
  ctx.moveTo(bxR - bLen, byT);
  ctx.lineTo(bxR, byT);
  ctx.lineTo(bxR, byT + bLen);
  ctx.moveTo(bxL, byB - bLen);
  ctx.lineTo(bxL, byB);
  ctx.lineTo(bxL + bLen, byB);
  ctx.moveTo(bxR - bLen, byB);
  ctx.lineTo(bxR, byB);
  ctx.lineTo(bxR, byB - bLen);
  ctx.stroke();

  // 5. Top Brand Mark ("الزاوية العمياء" + "EP XX // 6v6") strictly at top-[3%] (~3x scale)
  const headerY = height * 0.042;
  const eyeX = width * 0.905;
  ctx.save();
  ctx.strokeStyle = '#E8CFA0';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(eyeX - 22, headerY);
  ctx.quadraticCurveTo(eyeX, headerY - 16, eyeX + 22, headerY);
  ctx.quadraticCurveTo(eyeX, headerY + 16, eyeX - 22, headerY);
  ctx.stroke();
  ctx.strokeStyle = '#D4AF37';
  ctx.beginPath();
  ctx.arc(eyeX, headerY, 6.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#F8E7B4';
  ctx.beginPath();
  ctx.arc(eyeX, headerY, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = '900 32px "Cairo", sans-serif';
  ctx.fillStyle = '#E8CFA0';
  ctx.fillText('الزاوية العمياء', eyeX - 34, headerY + 2);

  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.font = '700 28px "IBM Plex Mono", monospace';
  ctx.fillStyle = 'rgba(212, 175, 55, 0.85)';
  ctx.fillText(`EP ${state.episodeNumber} // 6v6`, width * 0.072, headerY + 2);

  // 6. Main Arabic Headline strictly inside top-[9%] to top-[22%] (~3x scaled from 16px / 21px)
  if (outroOpacity < 0.85) {
    const titleAlpha = Math.max(0, 1 - outroOpacity * 1.4);
    ctx.save();
    ctx.globalAlpha = titleAlpha;
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    const maxHeadlineW = width * 0.85;
    ctx.font = '900 48px "Cairo", sans-serif';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#F8F7F2';

    const line1Lines = wrapArabicLines(ctx, state.hudTitlePrimary, maxHeadlineW).slice(0, 2);
    let cursorY = height * 0.095;
    for (const ln of line1Lines) {
      ctx.fillText(ln, width / 2, cursorY);
      cursorY += 58;
    }

    cursorY += 8;
    const isTrap = state.chapter.id === 'trap-closure';
    ctx.font = '900 62px "Cairo", sans-serif';
    ctx.shadowColor = isTrap ? 'rgba(201, 42, 42, 0.65)' : 'rgba(230, 195, 100, 0.45)';
    ctx.shadowBlur = 24;
    ctx.fillStyle = isTrap ? '#FF5A5A' : '#E6C364';
    const line2Lines = wrapArabicLines(ctx, state.hudTitleAccent, maxHeadlineW).slice(0, 1);
    if (line2Lines[0]) {
      ctx.fillText(line2Lines[0], width / 2, cursorY);
    }
    ctx.restore();
  }

  // 7. Rewind Flashing HUD Badge (13.0s - 14.2s) cleanly below top-[22%]
  if (state.rewindIntensity > 0.04) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, 0.45 + state.rewindIntensity * 0.65);
    const rwW = 300;
    const rwH = 60;
    const rwX = (width - rwW) / 2;
    const rwY = height * 0.242;
    ctx.fillStyle = 'rgba(9, 11, 14, 0.92)';
    ctx.fillRect(rwX, rwY, rwW, rwH);
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 3;
    ctx.strokeRect(rwX, rwY, rwW, rwH);
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 30px "Cairo", sans-serif';
    ctx.fillStyle = '#F4DA8E';
    ctx.fillText('◄◄ إرجاع اللقطة', width / 2, rwY + rwH / 2 + 2);
    ctx.restore();
  }

  // 8. Sleek Borderless Floating Arabic On-Pitch Labels (De-overlapped, ZERO dark pill boxes!)
  if (state.showOptionCallouts) {
    const resolved = resolveCalloutLabelPositions(labels.p2, labels.p8);
    ctx.save();
    ctx.globalAlpha = state.optionCalloutOpacity;
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.font = '900 33px "Cairo", sans-serif';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 3;

    if (resolved.p2.visible) {
      const lx = resolved.p2.xPct * 0.01 * width;
      const ly = resolved.p2.yPct * 0.01 * height;
      ctx.fillStyle = '#F0D078';
      ctx.fillText(state.optionALabel, lx, ly);
    }

    if (resolved.p8.visible) {
      const lx = resolved.p8.xPct * 0.01 * width;
      const ly = resolved.p8.yPct * 0.01 * height;
      ctx.fillStyle = '#F6F5F0';
      ctx.fillText(state.optionBLabel, lx, ly);
    }
    ctx.restore();
  }

  // 8B. Dynamic Borderless Floating Pitch Callouts (e.g., "مسح الملعب", "خدعة للأمام", "3m")
  if (labels.floating.length > 0 && outroOpacity < 0.75) {
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.font = '900 34px "Cairo", sans-serif';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 3;
    for (const lbl of labels.floating) {
      if (!lbl.visible || lbl.opacity <= 0.02) continue;
      ctx.globalAlpha = lbl.opacity * Math.max(0, 1 - outroOpacity * 1.6);
      ctx.fillStyle =
        lbl.tone === 'gold' ? '#F0D078' : lbl.tone === 'crimson' ? '#FF6B6B' : '#F8F7F2';
      ctx.fillText(lbl.text, lbl.xPct * 0.01 * width, lbl.yPct * 0.01 * height);
    }
    ctx.restore();
  }

  // 9. Clean Minimal Bottom Tactical Caption strictly near bottom-[6%] (~3x scaled from 12-13px)
  if (outroOpacity < 0.75) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - outroOpacity * 1.6);
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.font = '800 36px "Cairo", sans-serif';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#E3E1D8';

    const subLines = wrapArabicLines(ctx, state.hudSubCaption, width * 0.86).slice(0, 2);
    const lineH = 46;
    const bottomBaseline = height * 0.94;
    for (let i = 0; i < subLines.length; i++) {
      const lineY = bottomBaseline - (subLines.length - 1 - i) * lineH;
      const lineText = subLines[i];
      if (lineText) {
        ctx.fillText(lineText, width / 2, lineY);
      }
    }
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Exports a 100% mobile/Instagram-compatible native MP4 (H.264 avc1.420028 + AAC mp4a.40.2)
 * using deterministic offline frame-by-frame WebCodecs encoding + OfflineAudioContext + mp4-muxer.
 */
export async function exportBakedReel1080x1920(
  threeScene: ThreeScene,
  audioEngine: AudioEngine,
  options: VideoExportOptions
): Promise<VideoExportResult> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error('المتصفح لا يدعم WebCodecs (VideoEncoder) لتصدير MP4.');
  }

  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const width = MP4_EXPORT_CONFIG.width;
  const height = MP4_EXPORT_CONFIG.height;
  const fps = options.fps || MP4_EXPORT_CONFIG.framerate;

  const compositeCanvas = document.createElement('canvas');
  compositeCanvas.width = width;
  compositeCanvas.height = height;
  const ctx = compositeCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر إنشاء طبقة الدمج الرسومي 1080×1920.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const videoConfig = await resolveSupportedVideoConfig(
    width,
    height,
    MP4_EXPORT_CONFIG.videoBitrate,
    fps
  );
  const audioConfig = await resolveSupportedAudioConfig();

  threeScene.setPlaying(false);
  audioEngine.stopPlayback();

  const episode = threeScene.getEpisode();
  const voiceBuffer = audioEngine.getVoiceoverBuffer();
  const exportDuration = resolveExportDurationSec(
    episode.durationSec,
    voiceBuffer ? voiceBuffer.duration : null,
    episode.choreography
  );
  const schedule = computeOfflineExportSchedule(exportDuration, fps);

  let aborted = false;
  const onAbort = (): void => {
    aborted = true;
  };
  options.signal?.addEventListener('abort', onAbort, { once: true });

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
      frameRate: fps,
    },
    audio: audioConfig
      ? {
          codec: audioConfig.muxerCodec,
          numberOfChannels: audioConfig.encoderConfig.numberOfChannels,
          sampleRate: audioConfig.encoderConfig.sampleRate,
        }
      : undefined,
    fastStart: MP4_EXPORT_CONFIG.fastStart,
    firstTimestampBehavior: 'strict',
  });

  let encoderError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error('حدث خطأ في ترميز الفيديو H.264.');
    },
  });
  videoEncoder.configure(videoConfig);

  let audioEncoder: AudioEncoder | null = null;
  if (audioConfig) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        muxer.addAudioChunk(chunk, meta);
      },
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error('حدث خطأ في ترميز الصوت.');
      },
    });
    audioEncoder.configure(audioConfig.encoderConfig);
  }

  const webglCanvas = threeScene.getCanvas();
  const renderCompositeAt = (tSec: number): void => {
    const { state, labels } = threeScene.renderFrameAt(tSec);
    ctx.fillStyle = '#06080B';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(webglCanvas, 0, 0, width, height);
    drawBakedHudOverlay(ctx, width, height, state, labels);
  };

  try {
    options.onProgress?.(0, 0, exportDuration);

    // 1. Offline Audio Render (Voiceover + SFX + Tactical Silence -> 44.1kHz Stereo AAC)
    if (audioEncoder && audioConfig) {
      const audioBuffer = await audioEngine.renderOfflineMix(
        episode.choreography,
        exportDuration,
        episode.chapters,
        audioConfig.encoderConfig.sampleRate
      );
      if (aborted) throw new Error('تم إلغاء عملية التصدير.');

      const ch0 = audioBuffer.getChannelData(0);
      const ch1 =
        audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : ch0;
      const totalSamples = audioBuffer.length;
      const sampleRate = audioBuffer.sampleRate;
      const chunkFrames = 1024;

      for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
        if (aborted) throw new Error('تم إلغاء عملية التصدير.');
        if (encoderError) throw encoderError;

        const frames = Math.min(chunkFrames, totalSamples - offset);
        const planar = new Float32Array(frames * 2);
        planar.set(ch0.subarray(offset, offset + frames), 0);
        planar.set(ch1.subarray(offset, offset + frames), frames);

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate,
          numberOfFrames: frames,
          numberOfChannels: 2,
          timestamp: Math.round((offset / sampleRate) * 1_000_000),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();

        if (audioEncoder.encodeQueueSize >= 16) {
          while (audioEncoder.encodeQueueSize >= 12 && !aborted && !encoderError) {
            await yieldToBrowser();
          }
        }
      }

      await audioEncoder.flush();
      audioEncoder.close();
      audioEncoder = null;
      if (encoderError) throw encoderError;
    }

    options.onProgress?.(8, 0, exportDuration);
    await yieldToBrowser();

    // 2. Deterministic Frame-by-Frame 1080x1920 WebGL + HUD -> H.264 Encoding
    threeScene.beginExportResolution(width, height);

    const keyFrameInterval = fps * 2;
    for (let frameIndex = 0; frameIndex < schedule.totalFrames; frameIndex++) {
      if (aborted) throw new Error('تم إلغاء عملية التصدير.');
      if (encoderError) throw encoderError;

      const t = schedule.getTimelineSec(frameIndex);
      renderCompositeAt(t);

      const videoFrame = new VideoFrame(compositeCanvas, {
        timestamp: schedule.getTimestampUs(frameIndex),
        duration: schedule.getDurationUs(frameIndex),
      });
      videoEncoder.encode(videoFrame, {
        keyFrame: frameIndex % keyFrameInterval === 0,
      });
      videoFrame.close();

      while (videoEncoder.encodeQueueSize >= 8 && !aborted && !encoderError) {
        await yieldToBrowser();
      }

      if (frameIndex % 2 === 0 || frameIndex === schedule.totalFrames - 1) {
        const pct = Math.min(98, 8 + Math.round(((frameIndex + 1) / schedule.totalFrames) * 90));
        options.onProgress?.(pct, t, exportDuration);
        await yieldToBrowser();
      }
    }

    if (aborted) throw new Error('تم إلغاء عملية التصدير.');
    await videoEncoder.flush();
    videoEncoder.close();
    if (encoderError) throw encoderError;

    // 3. Finalize Fast-Start MP4 Container
    muxer.finalize();
    options.onProgress?.(100, exportDuration, exportDuration);
  } finally {
    options.signal?.removeEventListener('abort', onAbort);
    try {
      if (audioEncoder && audioEncoder.state !== 'closed') {
        audioEncoder.close();
      }
    } catch {
      // Ignore encoder close on abort
    }
    try {
      if (videoEncoder.state !== 'closed') {
        videoEncoder.close();
      }
    } catch {
      // Ignore encoder close on abort
    }
    threeScene.endExportResolution();
  }

  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  const filename = MP4_EXPORT_CONFIG.filename;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);

  threeScene.setTime(0);
  return { blob, filename, mimeType: 'video/mp4' };
}
