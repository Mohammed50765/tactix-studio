import { CANVAS_HEIGHT, CANVAS_WIDTH, SAFE_ZONES } from '../schema/defaults';
import { clamp01 } from './easing';
import type { BrandTheme } from './themes';
import { makeFont } from './textLayout';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface FreezeFrameOptions {
  image: HTMLImageElement | ImageBitmap | null;
  dimLevel: number;
  kenBurns: boolean;
  progress: number;
  theme: BrandTheme;
}

/**
 * Renders an uploaded real-match Freeze-Frame screenshot inside the 1080x1920 stage
 * using cover crop, subtle Ken Burns zoom, dark tactical scrim + vignette,
 * so glowing tactical arrows, vision cones, and callouts read crisply on top.
 */
export function drawFreezeFrameBackdrop(
  ctx: AnyCtx,
  options: FreezeFrameOptions
): void {
  const { image, dimLevel, kenBurns, progress, theme } = options;

  ctx.save();
  const stageLeft = 0;
  const stageTop = 0;
  const stageW = CANVAS_WIDTH;
  const stageH = CANVAS_HEIGHT;

  if (image) {
    const iw = 'naturalWidth' in image ? image.naturalWidth : image.width;
    const ih = 'naturalHeight' in image ? image.naturalHeight : image.height;
    if (iw > 0 && ih > 0) {
      const zoom = kenBurns ? 1.0 + 0.06 * clamp01(progress) : 1.0;
      const coverScale = Math.max(stageW / iw, stageH / ih) * zoom;
      const drawW = iw * coverScale;
      const drawH = ih * coverScale;
      const dx = stageLeft + (stageW - drawW) * 0.5;
      const dy = stageTop + (stageH - drawH) * 0.5;
      ctx.drawImage(image, dx, dy, drawW, drawH);
    }

    // Tactical dim veil
    ctx.fillStyle = `rgba(8, 10, 9, ${clamp01(dimLevel)})`;
    ctx.fillRect(0, 0, stageW, stageH);

    // Top & bottom contrast scrims for legible RTL headers & captions
    const topScrim = ctx.createLinearGradient(0, 0, 0, 440);
    topScrim.addColorStop(0, 'rgba(8, 10, 9, 0.88)');
    topScrim.addColorStop(0.65, 'rgba(8, 10, 9, 0.45)');
    topScrim.addColorStop(1, 'rgba(8, 10, 9, 0)');
    ctx.fillStyle = topScrim;
    ctx.fillRect(0, 0, stageW, 440);

    const botScrim = ctx.createLinearGradient(0, 1480, 0, CANVAS_HEIGHT);
    botScrim.addColorStop(0, 'rgba(8, 10, 9, 0)');
    botScrim.addColorStop(1, 'rgba(8, 10, 9, 0.85)');
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, 1480, stageW, CANVAS_HEIGHT - 1480);
  } else {
    // Clean analytical frame guide when user hasn't uploaded a match screenshot yet
    const { pitchLeft, pitchTop, pitchWidth, pitchHeight } = SAFE_ZONES;
    ctx.strokeStyle = theme.pitchLine2D;
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 10]);
    ctx.strokeRect(pitchLeft, pitchTop, pitchWidth, pitchHeight);
    ctx.setLineDash([]);

    // Analytical corner brackets
    const bLen = 32;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 4;
    const corners: Array<[number, number, number, number]> = [
      [pitchLeft, pitchTop, 1, 1],
      [pitchLeft + pitchWidth, pitchTop, -1, 1],
      [pitchLeft, pitchTop + pitchHeight, 1, -1],
      [pitchLeft + pitchWidth, pitchTop + pitchHeight, -1, -1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * bLen, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + sy * bLen);
      ctx.stroke();
    }

    ctx.fillStyle = theme.textMuted;
    ctx.font = makeFont(500, 28);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      'ارفع لقطة مباراة حقيقية من تبويب المشهد لتحليلها مباشرة',
      pitchLeft + pitchWidth * 0.5,
      pitchTop + pitchHeight * 0.5
    );
  }

  ctx.restore();
}
