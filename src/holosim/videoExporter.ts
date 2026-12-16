import { getHoloDict } from './i18n';
import { HoloAspectMode, HoloLang, HoloScenarioId, HoloSimHudSnapshot } from './types';

export interface SelectedVideoCodec {
  mimeType: string;
  extension: 'mp4' | 'webm';
}

const PREFERRED_MIME_TYPES: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
  { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
  { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4' },
  { mimeType: 'video/mp4', extension: 'mp4' },
  { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
  { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
  { mimeType: 'video/webm', extension: 'webm' },
];

/**
 * Pure smart codec selector preferring H.264/AAC MP4 and falling back smoothly to VP9/Opus WebM.
 */
export function pickBestVideoMimeType(
  isTypeSupported: (mime: string) => boolean = (m) =>
    typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? MediaRecorder.isTypeSupported(m)
      : false,
): SelectedVideoCodec {
  for (const candidate of PREFERRED_MIME_TYPES) {
    try {
      if (isTypeSupported(candidate.mimeType)) {
        return candidate;
      }
    } catch {
      // Ignore browser codec probe quirks
    }
  }
  return { mimeType: 'video/webm', extension: 'webm' };
}

/**
 * Resolve exact target composite canvas dimensions for 9:16 Reels or 16:9 Coaching exports.
 */
export function resolveExportDimensions(
  aspectMode: HoloAspectMode,
  liteCaptureMode: boolean,
): { width: number; height: number; fps: number; bitrate: number } {
  if (aspectMode === '9:16') {
    return liteCaptureMode
      ? { width: 720, height: 1280, fps: 30, bitrate: 5_000_000 }
      : { width: 1080, height: 1920, fps: 60, bitrate: 8_000_000 };
  }
  return liteCaptureMode
    ? { width: 1280, height: 720, fps: 30, bitrate: 5_000_000 }
    : { width: 1920, height: 1080, fps: 60, bitrate: 8_000_000 };
}

/**
 * Render one composited video frame onto the offscreen 2D export canvas:
 *  (1) Center-cropped WebGL 3D frame matching selected aspect ratio (zero stretching, zero letterboxing)
 *  (2) Active on-pitch HUD overlays (Tunnel Vision vignette, Decision Countdown ring + prompt pill,
 *      top Callout Ribbon, sleek bottom caption banner, and @maydan.6v6 watermark)
 *  (3) ZERO editor buttons, scrubbers, or export progress badges!
 */
export function drawCompositeExportFrame(
  ctx: CanvasRenderingContext2D,
  glCanvas: HTMLCanvasElement,
  outW: number,
  outH: number,
  hud: HoloSimHudSnapshot,
  lang: HoloLang,
): void {
  const dict = getHoloDict(lang);
  const isRtl = lang === 'ar';

  // 1. Pure black studio void background fill (#050608)
  ctx.fillStyle = '#050608';
  ctx.fillRect(0, 0, outW, outH);

  // 2. Center-crop WebGL 3D canvas cleanly into target aspect ratio
  const srcW = Math.max(1, glCanvas.width);
  const srcH = Math.max(1, glCanvas.height);
  const srcAspect = srcW / srcH;
  const dstAspect = outW / outH;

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
  ctx.drawImage(glCanvas, sx, sy, sw, sh, 0, 0, outW, outH);

  const scale = outW / (outH > outW ? 1080 : 1920);
  const isPortrait = outH > outW;

  // 3. FPV Red Tunnel Vision radial vignette when defender presses < 2.5m
  if (hud.tunnelVisionIntensity > 0.02) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, hud.tunnelVisionIntensity);
    const rOuter = Math.max(outW, outH) * 0.65;
    const grad = ctx.createRadialGradient(
      outW * 0.5,
      outH * 0.5,
      rOuter * 0.38,
      outW * 0.5,
      outH * 0.5,
      rOuter,
    );
    grad.addColorStop(0, 'rgba(255, 59, 48, 0)');
    grad.addColorStop(0.72, 'rgba(255, 59, 48, 0.42)');
    grad.addColorStop(1, 'rgba(255, 59, 48, 0.72)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, outW, outH);
    ctx.restore();
  }

  const magic = hud.magicOverlay ?? null;

  // 3B. Magic Half-Turn Beat 1 Pulsing Crimson Screen-Edge Flash
  if (magic && magic.edgeFlashRedOpacity > 0.01) {
    ctx.save();
    const alpha = Math.min(0.6, magic.edgeFlashRedOpacity);
    const rOuter = Math.max(outW, outH) * 0.68;
    const grad = ctx.createRadialGradient(
      outW * 0.5,
      outH * 0.5,
      rOuter * 0.42,
      outW * 0.5,
      outH * 0.5,
      rOuter,
    );
    grad.addColorStop(0, 'rgba(255, 59, 48, 0)');
    grad.addColorStop(0.76, `rgba(255, 59, 48, ${(alpha * 0.65).toFixed(3)})`);
    grad.addColorStop(1, `rgba(255, 59, 48, ${alpha.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, outW, outH);
    ctx.strokeStyle = `rgba(255, 59, 48, ${(alpha * 1.15).toFixed(3)})`;
    ctx.lineWidth = Math.max(8, 18 * scale);
    ctx.strokeRect(0, 0, outW, outH);
    ctx.restore();
  }

  // 3C. Magic Half-Turn Beat 3 Quick Golden Rewind Flash (8.0s - 8.4s)
  if (magic && magic.rewindFlashGoldOpacity > 0.01) {
    ctx.save();
    const gAlpha = Math.min(0.65, magic.rewindFlashGoldOpacity);
    const grad = ctx.createRadialGradient(
      outW * 0.5,
      outH * 0.5,
      0,
      outW * 0.5,
      outH * 0.5,
      Math.max(outW, outH) * 0.65,
    );
    grad.addColorStop(0, `rgba(255, 240, 170, ${(gAlpha * 0.92).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(255, 214, 10, ${(gAlpha * 0.62).toFixed(3)})`);
    grad.addColorStop(1, `rgba(255, 214, 10, ${(gAlpha * 0.25).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, outW, outH);
    ctx.restore();
  }

  // 3D. Magic Half-Turn Beat 5 Soft Spotlight Darkening Vignette (vignette 0.55)
  if (magic && magic.vignetteDarkOpacity > 0.01) {
    ctx.save();
    const vAlpha = Math.min(0.75, magic.vignetteDarkOpacity);
    const rOuter = Math.max(outW, outH) * 0.68;
    const grad = ctx.createRadialGradient(
      outW * 0.5,
      outH * 0.44,
      rOuter * 0.16,
      outW * 0.5,
      outH * 0.48,
      rOuter,
    );
    grad.addColorStop(0, `rgba(5, 6, 8, ${(vAlpha * 0.24).toFixed(3)})`);
    grad.addColorStop(0.58, `rgba(5, 6, 8, ${(vAlpha * 0.72).toFixed(3)})`);
    grad.addColorStop(1, `rgba(5, 6, 8, ${Math.min(0.92, vAlpha * 1.25).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, outW, outH);
    ctx.restore();
  }

  // 4. Top Callout Ribbon (Magic Overlay Top Badge takes precedence so captions never double up)
  const magicTopBadge = magic
    ? isRtl
      ? magic.topBadgeTextAr || null
      : magic.topBadgeTextEn || null
    : null;

  if (magicTopBadge) {
    ctx.save();
    const isDanger = magic?.topBadgeVariant === 'danger';
    const fontSize = Math.round((isPortrait ? 44 : 38) * scale);
    ctx.font = `900 ${fontSize}px "Cairo", "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    const textW = ctx.measureText(magicTopBadge).width;
    const pillW = Math.min(outW * 0.88, textW + 86 * scale);
    const pillH = Math.round(84 * scale);
    const px = (outW - pillW) * 0.5;
    const py = Math.round((isPortrait ? 156 : 56) * scale);

    ctx.fillStyle = isDanger ? 'rgba(26, 8, 10, 0.94)' : 'rgba(14, 13, 10, 0.94)';
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, 20 * scale);
    ctx.fill();
    ctx.strokeStyle = isDanger ? 'rgba(255, 59, 48, 0.92)' : 'rgba(255, 214, 10, 0.92)';
    ctx.lineWidth = Math.max(2.5, 4 * scale);
    ctx.stroke();

    ctx.fillStyle = isDanger ? '#FF5E57' : '#FFD60A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(magicTopBadge, outW * 0.5, py + pillH * 0.52);
    ctx.restore();
  } else {
    let calloutText: string | null = null;
    let calloutColor = '#FFD60A';
    if (hud.calloutBadge === 'save') {
      calloutText = dict.hud3d.save;
      calloutColor = '#FFD60A';
    } else if (hud.calloutBadge === 'goal') {
      calloutText = dict.hud3d.goal;
      calloutColor = '#FFD60A';
    } else if (hud.calloutBadge === 'post') {
      calloutText = dict.hud3d.post;
      calloutColor = '#FFD60A';
    } else if (hud.calloutBadge === 'bulletTime') {
      calloutText = dict.hud3d.bulletTime;
      calloutColor = '#FFD60A';
    } else if (hud.calloutBadge === 'multiverse') {
      calloutText = dict.hud3d.multiverse;
      calloutColor = '#34C759';
    }

    if (calloutText) {
      ctx.save();
      const fontSize = Math.round((isPortrait ? 38 : 34) * scale);
      ctx.font = `900 ${fontSize}px "Cairo", "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.direction = isRtl ? 'rtl' : 'ltr';
      const textW = ctx.measureText(calloutText).width;
      const pillW = Math.min(outW * 0.88, textW + 68 * scale);
      const pillH = Math.round(70 * scale);
      const px = (outW - pillW) * 0.5;
      const py = Math.round((isPortrait ? 128 : 48) * scale);

      ctx.fillStyle = 'rgba(10, 11, 13, 0.90)';
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 18 * scale);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 214, 10, 0.65)';
      ctx.lineWidth = Math.max(2, 3 * scale);
      ctx.stroke();

      ctx.fillStyle = calloutColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(calloutText, outW * 0.5, py + pillH * 0.52);
      ctx.restore();
    }
  }

  // 5. Circular Decision Countdown Ring + Prompt Pill (never shown when countdown is null, e.g. Magic Half-Turn)
  if (hud.countdown && hud.countdown.active) {
    ctx.save();
    const cx = outW * 0.5;
    const ringR = Math.round((isPortrait ? 66 : 54) * scale);
    const cy = Math.round((isPortrait ? 285 : 170) * scale);

    ctx.fillStyle = 'rgba(10, 11, 13, 0.90)';
    ctx.beginPath();
    ctx.arc(cx, cy, ringR + 10 * scale, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = Math.max(4, 9 * scale);
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    const ratio = Math.max(
      0,
      Math.min(1, hud.countdown.remainingSec / Math.max(0.1, hud.countdown.totalSec)),
    );
    ctx.strokeStyle = '#FFD60A';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
    ctx.stroke();

    ctx.fillStyle = '#FFD60A';
    ctx.font = `900 ${Math.round((isPortrait ? 40 : 34) * scale)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${hud.countdown.remainingSec.toFixed(1)}s`, cx, cy + 2 * scale);

    const promptText = isRtl
      ? hud.countdown.customTextAr || dict.hud3d.whereDoYouPass
      : hud.countdown.customTextEn || dict.hud3d.whereDoYouPass;
    const pFont = Math.round((isPortrait ? 38 : 34) * scale);
    ctx.font = `900 ${pFont}px "Cairo", "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    const pTextW = ctx.measureText(promptText).width;
    const pW = Math.min(outW * 0.88, pTextW + 70 * scale);
    const pH = Math.round(72 * scale);
    const px = cx - pW * 0.5;
    const py = cy + ringR + 28 * scale;

    ctx.fillStyle = 'rgba(10, 11, 13, 0.90)';
    ctx.beginPath();
    ctx.roundRect(px, py, pW, pH, 18 * scale);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 214, 10, 0.65)';
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(promptText, cx, py + pH * 0.52);
    ctx.restore();
  }

  // 6. Magic Half-Turn Beat 5 Animated Gold & White Bookmark / Save CTA Card (24.0s - 30.0s)
  if (magic && magic.showCtaSaveCard) {
    ctx.save();
    const pulse = magic.ctaPulse ?? 1.0;
    const cx = outW * 0.5;
    const cardW = Math.round((isPortrait ? 820 : 760) * scale);
    const cardH = Math.round((isPortrait ? 340 : 285) * scale);
    const cardX = cx - cardW * 0.5;
    const cardY = outH - cardH - Math.round((isPortrait ? 210 : 96) * scale);

    ctx.fillStyle = 'rgba(10, 11, 13, 0.92)';
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 28 * scale);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 214, 10, 0.82)';
    ctx.lineWidth = Math.max(2.5, 4 * scale);
    ctx.stroke();

    // Pulsing Gold & White Bookmark / Save pill button inside CTA card
    const btnScale = 0.97 + 0.06 * pulse;
    const btnW = Math.round(280 * scale * btnScale);
    const btnH = Math.round(86 * scale * btnScale);
    const btnX = cx - btnW * 0.5;
    const btnY = cardY + Math.round(36 * scale);

    ctx.fillStyle = '#FFD60A';
    ctx.beginPath();
    ctx.roundRect(btnX, btnY, btnW, btnH, 18 * scale);
    ctx.fill();

    // Crisp white/dark Bookmark ribbon icon + SAVE / حفظ label
    const iconSize = 34 * scale * btnScale;
    const iconX = btnX + 42 * scale;
    const iconY = btnY + (btnH - iconSize) * 0.5;
    ctx.fillStyle = '#0A0B0D';
    ctx.beginPath();
    ctx.moveTo(iconX, iconY);
    ctx.lineTo(iconX + iconSize * 0.78, iconY);
    ctx.lineTo(iconX + iconSize * 0.78, iconY + iconSize);
    ctx.lineTo(iconX + iconSize * 0.39, iconY + iconSize * 0.72);
    ctx.lineTo(iconX, iconY + iconSize);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0A0B0D';
    ctx.font = `900 ${Math.round(36 * scale * btnScale)}px "Cairo", "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(dict.hud3d.saveCtaLabel, cx + 18 * scale, btnY + btnH * 0.53);

    // Main CTA line ("احفظ الفيديو وابعته لصاحبك 👇")
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${Math.round((isPortrait ? 38 : 34) * scale)}px "Cairo", "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillText(dict.hud3d.ctaSubtext, cx, cardY + cardH * 0.62);

    // Clean @maydan.6v6 handle inside CTA footer
    ctx.fillStyle = 'rgba(255, 214, 10, 0.90)';
    ctx.font = `800 ${Math.round((isPortrait ? 30 : 26) * scale)}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.direction = 'ltr';
    ctx.fillText('@maydan.6v6', cx, cardY + cardH * 0.84);
    ctx.restore();
  } else {
    // 6B. Sleek Bottom Tactical Caption Banner (Magic bottomCaption OR generic phaseText)
    const bottomText = magic
      ? (isRtl ? magic.bottomCaptionAr : magic.bottomCaptionEn) || ''
      : (dict.phases[hud.phaseLabelKey] ?? '');
    if (bottomText) {
      ctx.save();
      const fontSize = Math.round((isPortrait ? 36 : 30) * scale);
      ctx.font = `900 ${fontSize}px "Cairo", "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.direction = isRtl ? 'rtl' : 'ltr';
      const textW = ctx.measureText(bottomText).width;
      const pillW = Math.min(outW * 0.92, textW + 76 * scale);
      const pillH = Math.round(74 * scale);
      const px = (outW - pillW) * 0.5;
      const py = outH - Math.round((isPortrait ? 220 : 102) * scale);

      ctx.fillStyle = 'rgba(10, 11, 13, 0.90)';
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 18 * scale);
      ctx.fill();
      ctx.strokeStyle = magic?.showRedXStamp
        ? 'rgba(255, 59, 48, 0.72)'
        : 'rgba(255, 214, 10, 0.55)';
      ctx.lineWidth = Math.max(2, 2.8 * scale);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bottomText, outW * 0.5, py + pillH * 0.52);
      ctx.restore();
    }

    // 7. Subtle @maydan.6v6 Brand Caption cleanly outside/below pitch boundary (opacity 0.35)
    ctx.save();
    const wmSize = Math.round((isPortrait ? 22 : 20) * scale);
    ctx.font = `700 ${wmSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('@maydan.6v6', outW * 0.5, outH - Math.round((isPortrait ? 112 : 34) * scale));
    ctx.restore();
  }
}

/**
 * Trigger an instant browser file download from a Blob without navigating or opening popups.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}

export interface VideoExportSession {
  compositeFrame: (hud: HoloSimHudSnapshot) => void;
  finishAndDownload: () => void;
  cancel: () => void;
}

/**
 * Start a composited MediaRecorder export session combining offscreen 2D Canvas (3D + HUD)
 * with live procedural Web Audio MediaStreamAudioDestinationNode (when audioEnabled).
 */
export function createVideoExportSession(opts: {
  glCanvas: HTMLCanvasElement;
  audioStream: MediaStream | null;
  aspectMode: HoloAspectMode;
  liteCaptureMode: boolean;
  lang: HoloLang;
  scenarioId: HoloScenarioId;
  onFinished: () => void;
  onError: (message: string) => void;
}): VideoExportSession | null {
  if (typeof MediaRecorder === 'undefined') {
    opts.onError('MediaRecorder not supported');
    return null;
  }

  const dims = resolveExportDimensions(opts.aspectMode, opts.liteCaptureMode);
  const codec = pickBestVideoMimeType();

  const compositeCanvas = document.createElement('canvas');
  compositeCanvas.width = dims.width;
  compositeCanvas.height = dims.height;
  const ctx = compositeCanvas.getContext('2d');
  if (!ctx) {
    opts.onError('2D Canvas context unavailable');
    return null;
  }

  const canvasStream = compositeCanvas.captureStream(dims.fps);
  const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
  if (opts.audioStream) {
    for (const at of opts.audioStream.getAudioTracks()) {
      tracks.push(at);
    }
  }
  const combinedStream = new MediaStream(tracks);

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(combinedStream, {
      mimeType: codec.mimeType,
      videoBitsPerSecond: dims.bitrate,
    });
  } catch {
    try {
      recorder = new MediaRecorder(combinedStream, {
        videoBitsPerSecond: dims.bitrate,
      });
    } catch {
      opts.onError('MediaRecorder failed to initialize');
      return null;
    }
  }

  const chunks: Blob[] = [];
  let cancelled = false;
  let stopped = false;

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  recorder.onerror = () => {
    if (!cancelled) {
      opts.onError('Video recording failed');
    }
  };

  recorder.onstop = () => {
    for (const vt of canvasStream.getVideoTracks()) {
      vt.stop();
    }
    if (!cancelled && chunks.length > 0) {
      const outBlob = new Blob(chunks, { type: recorder.mimeType || codec.mimeType });
      const ext = (recorder.mimeType || codec.mimeType).includes('mp4') ? 'mp4' : 'webm';
      const safeName = `maydan-holosim-${opts.scenarioId}.${ext}`;
      triggerBlobDownload(outBlob, safeName);
    }
    opts.onFinished();
  };

  recorder.start(250);

  return {
    compositeFrame: (hud: HoloSimHudSnapshot) => {
      if (stopped || cancelled) return;
      drawCompositeExportFrame(ctx, opts.glCanvas, dims.width, dims.height, hud, opts.lang);
    },
    finishAndDownload: () => {
      if (stopped) return;
      stopped = true;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        opts.onFinished();
      }
    },
    cancel: () => {
      cancelled = true;
      if (stopped) return;
      stopped = true;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        opts.onFinished();
      }
    },
  };
}
