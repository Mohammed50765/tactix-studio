import { SAFE_ZONES } from '../../schema/defaults';
import type { PitchFormat, PlayerToken, SplitScreenConfig, TacticalEvent } from '../../schema/projectSchema';
import type { RenderCaches } from '../caches';
import { drawPlayerTokens, drawTacticalEvents } from '../drawEntities';
import { drawPitch } from '../drawPitch';
import { clamp01, easeOutCubic } from '../easing';
import { type Camera3D, DEFAULT_CAMERA_2D } from '../projection3d';
import { makeFont } from '../textLayout';
import { type BrandTheme, isMaydanGoldTheme } from '../themes';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface SplitScreenHalfBox {
  x: number;
  y: number;
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
}

/**
 * Computes exact top & bottom split-screen viewport boxes inside the 9:16 Instagram safe zone.
 */
export function computeSplitScreenBoxes(): { top: SplitScreenHalfBox; bottom: SplitScreenHalfBox } {
  const gap = 26;
  const padX = 18;
  const boxWidth = SAFE_ZONES.pitchWidth - padX * 2;
  const boxHeight = Math.floor((SAFE_ZONES.pitchHeight - gap) * 0.5);
  const x = SAFE_ZONES.pitchLeft + padX;
  const topY = SAFE_ZONES.pitchTop;
  const bottomY = topY + boxHeight + gap;

  return {
    top: {
      x,
      y: topY,
      width: boxWidth,
      height: boxHeight,
      scaleX: boxWidth / SAFE_ZONES.pitchWidth,
      scaleY: boxHeight / SAFE_ZONES.pitchHeight,
    },
    bottom: {
      x,
      y: bottomY,
      width: boxWidth,
      height: boxHeight,
      scaleX: boxWidth / SAFE_ZONES.pitchWidth,
      scaleY: boxHeight / SAFE_ZONES.pitchHeight,
    },
  };
}

function drawHalfViewport(
  ctx: AnyCtx,
  box: SplitScreenHalfBox,
  label: string,
  borderColor: string,
  tintRgba: string,
  format: PitchFormat,
  players: PlayerToken[],
  events: TacticalEvent[],
  sceneProgress: number,
  sceneDurationMs: number,
  theme: BrandTheme,
  caches: RenderCaches,
  eventTint?: string
): void {
  const isMaydan = isMaydanGoldTheme(theme.id);
  const cleanLabel = label.replace(/\{\{|\}\}/g, '');

  ctx.save();

  // Clipping rounded container for the half-pitch
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.width, box.height, 20);
  ctx.clip();

  // Subtle background tint
  ctx.fillStyle = tintRgba;
  ctx.fillRect(box.x, box.y, box.width, box.height);

  // Transform standard stage pitch area (SAFE_ZONES.pitchLeft..Right, pitchTop..Bottom) into half box
  ctx.save();
  ctx.translate(box.x, box.y);
  ctx.scale(box.scaleX, box.scaleY);
  ctx.translate(-SAFE_ZONES.pitchLeft, -SAFE_ZONES.pitchTop);

  const flatCamera: Camera3D = { ...DEFAULT_CAMERA_2D };
  drawPitch(ctx, format, flatCamera, theme, caches, 0, 0, 0.92);
  drawTacticalEvents(ctx, events, sceneProgress, sceneDurationMs, flatCamera, theme, eventTint);
  drawPlayerTokens(ctx, players, flatCamera, theme, 0);
  ctx.restore();

  ctx.restore();

  // Outer glowing border & top-right header pill
  ctx.save();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.width, box.height, 20);
  ctx.stroke();

  ctx.font = makeFont(900, 26);
  const pillW = Math.min(box.width - 32, Math.max(210, ctx.measureText(cleanLabel).width + 44));
  const pillH = 44;
  const pillX = box.x + box.width - pillW - 16;
  const pillY = box.y + 14;

  ctx.fillStyle = isMaydan ? 'rgba(11, 14, 20, 0.88)' : 'rgba(11, 13, 12, 0.92)';
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = borderColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cleanLabel, pillX + pillW * 0.5, pillY + pillH * 0.5 + 1);
  ctx.restore();
}

/**
 * 2.1 Simultaneous Split-Screen Engine ("اللاعب العادي ❌ vs اللاعب الذكي ✅"):
 * Divides the 9:16 stage vertically into two synchronized mini-pitches running in parallel.
 */
export function drawSplitScreenScene(
  ctx: AnyCtx,
  config: SplitScreenConfig,
  fallbackPlayers: PlayerToken[],
  fallbackEvents: TacticalEvent[],
  format: PitchFormat,
  sceneProgress: number,
  sceneDurationMs: number,
  theme: BrandTheme,
  caches: RenderCaches
): void {
  const isMaydan = isMaydanGoldTheme(theme.id);
  const boxes = computeSplitScreenBoxes();
  const topPlayers = config.topPlayers.length > 0 ? config.topPlayers : fallbackPlayers;
  const bottomPlayers = config.bottomPlayers.length > 0 ? config.bottomPlayers : fallbackPlayers;
  const topEvents = config.topEvents.length > 0 ? config.topEvents : fallbackEvents;
  const bottomEvents = config.bottomEvents.length > 0 ? config.bottomEvents : fallbackEvents;

  const enterP = easeOutCubic(clamp01(sceneProgress * 4));
  const topColor = isMaydan ? '#F43F5E' : theme.danger;
  const bottomColor = isMaydan ? '#10B981' : theme.accent;

  ctx.save();
  ctx.globalAlpha = enterP;

  // Top Half: Average Player (Crisp Crimson #F43F5E border & warning tint)
  drawHalfViewport(
    ctx,
    boxes.top,
    config.topLabel || 'اللاعب العادي ❌',
    topColor,
    'rgba(244, 63, 94, 0.08)',
    format,
    topPlayers,
    topEvents,
    sceneProgress,
    sceneDurationMs,
    theme,
    caches,
    topColor
  );

  // Bottom Half: Smart Player (Emerald #10B981 border in Maydan Gold, Volt in Classic)
  drawHalfViewport(
    ctx,
    boxes.bottom,
    config.bottomLabel || 'اللاعب الذكي ✅',
    bottomColor,
    'rgba(16, 185, 129, 0.08)',
    format,
    bottomPlayers,
    bottomEvents,
    sceneProgress,
    sceneDurationMs,
    theme,
    caches,
    isMaydan ? '#FACC15' : theme.accent
  );

  ctx.restore();
}
