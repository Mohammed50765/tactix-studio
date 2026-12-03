import { SAFE_ZONES } from '../../schema/defaults';
import type { ThreatMeterConfig, ThreatMeterKeyframe } from '../../schema/projectSchema';
import { clamp01, easeOutCubic, lerp } from '../easing';
import { makeFont } from '../textLayout';
import type { BrandTheme } from '../themes';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface EvaluatedThreatState {
  percent: number;
  colorHex: string;
  isSurging: boolean;
}

/**
 * Pure deterministic evaluator interpolating Threat / xG percentage and semantic color at `sceneProgress`.
 */
export function evaluateThreatMeter(
  keyframes: ThreatMeterKeyframe[],
  sceneProgress: number
): EvaluatedThreatState {
  if (!keyframes || keyframes.length === 0) {
    return { percent: 15, colorHex: '#F59E0B', isSurging: false };
  }

  const sorted = [...keyframes].sort((a, b) => a.atRatio - b.atRatio);
  const clamped = clamp01(sceneProgress);

  let prev = sorted[0]!;
  let next = sorted[sorted.length - 1]!;

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    if (clamped >= a.atRatio && clamped <= b.atRatio) {
      prev = a;
      next = b;
      break;
    }
  }

  if (clamped <= sorted[0]!.atRatio) {
    prev = sorted[0]!;
    next = sorted[0]!;
  } else if (clamped >= sorted[sorted.length - 1]!.atRatio) {
    prev = sorted[sorted.length - 1]!;
    next = sorted[sorted.length - 1]!;
  }

  const span = Math.max(0.001, next.atRatio - prev.atRatio);
  const localT = easeOutCubic(clamp01((clamped - prev.atRatio) / span));
  const rawPct = lerp(prev.percent, next.percent, localT);
  const percent = Math.round(Math.max(0, Math.min(100, rawPct)));

  const isSurging = next.percent - prev.percent >= 25 && localT > 0.05 && localT < 0.92;
  const colorHex =
    percent >= 65
      ? '#10B981' // High conversion/smart play neon emerald
      : percent >= 35
      ? '#F59E0B' // Medium amber
      : '#FF3B5C'; // Low / danger crimson

  return {
    percent,
    colorHex,
    isSurging,
  };
}

/**
 * 2.10 Live Threat / xG Meter HUD ("نسبة الخطورة"):
 * Renders a broadcast-grade gauge in the top-left safe zone interpolating keyframes
 * (e.g., jumping from 14% amber to 84% neon emerald when the CAM unlocks the space).
 */
export function drawThreatMeterHud(
  ctx: AnyCtx,
  config: ThreatMeterConfig | undefined,
  sceneProgress: number,
  _theme: BrandTheme
): void {
  if (!config || !config.enabled) return;

  const state = evaluateThreatMeter(config.keyframes, sceneProgress);
  const boxX = 72;
  const boxY = SAFE_ZONES.headerTop + 8;
  const boxW = 240;
  const boxH = 92;

  ctx.save();
  if (state.isSurging) {
    ctx.translate(boxX + boxW * 0.5, boxY + boxH * 0.5);
    ctx.scale(1.04, 1.04);
    ctx.translate(-(boxX + boxW * 0.5), -(boxY + boxH * 0.5));
  }

  // Dark HUD glass container
  ctx.fillStyle = 'rgba(11, 13, 12, 0.9)';
  ctx.strokeStyle = state.colorHex;
  ctx.lineWidth = state.isSurging ? 3 : 2;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 16);
  ctx.fill();
  ctx.stroke();

  // Label ("نسبة الخطورة")
  ctx.fillStyle = '#B5BDB8';
  ctx.font = makeFont(700, 20);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText(config.label || 'نسبة الخطورة', boxX + boxW - 16, boxY + 12);

  // Percentage counter
  ctx.fillStyle = state.colorHex;
  ctx.font = makeFont(900, 30);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`${state.percent}%`, boxX + 16, boxY + 8);

  // Horizontal progress bar gauge
  const barX = boxX + 16;
  const barY = boxY + 58;
  const barW = boxW - 32;
  const barH = 14;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.beginPath();
  ctx.roundRect(barX, barY, barW, barH, 7);
  ctx.fill();

  const fillW = Math.max(10, (barW * state.percent) / 100);
  ctx.fillStyle = state.colorHex;
  ctx.beginPath();
  ctx.roundRect(barX, barY, fillW, barH, 7);
  ctx.fill();

  ctx.restore();
}
