import { SAFE_ZONES } from '../../schema/defaults';
import type { PitchScaleMorphConfig } from '../../schema/projectSchema';
import { clamp01, easeInOutSine } from '../easing';
import { type Camera3D, project3D } from '../projection3d';
import { makeFont } from '../textLayout';
import type { BrandTheme } from '../themes';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface EvaluatedPitchMorph {
  active: boolean;
  morphT: number;
  badgeText: string;
}

/**
 * Pure helper evaluating 11v11 -> 6v6 pitch scale morphing progress.
 */
export function computePitchMorphState(
  config: PitchScaleMorphConfig | undefined,
  sceneProgress: number
): EvaluatedPitchMorph {
  if (!config || !config.enabled) {
    return { active: false, morphT: 0, badgeText: '' };
  }
  const start = config.startRatio ?? 0.15;
  const end = config.endRatio ?? 0.65;
  const raw = clamp01((sceneProgress - start) / Math.max(0.01, end - start));
  const morphT = easeInOutSine(raw);
  const badgeText =
    morphT < 0.5
      ? `ملعب ${config.fromFormat} الاحترافي`
      : `تحويل التكتيك إلى ملعب ${config.toFormat} سداسي ⚡`;

  return {
    active: true,
    morphT,
    badgeText,
  };
}

/**
 * 2.11 11v11-to-6v6 Pitch Scale Morphing:
 * Smoothly morphs 11v11 full-pitch tactical geometry (18-yard box + half-space lanes)
 * into compact 6v6 turf court lines on the same canvas without cutting.
 */
export function drawMorphedPitchOverlay(
  ctx: AnyCtx,
  config: PitchScaleMorphConfig | undefined,
  sceneProgress: number,
  camera: Camera3D,
  theme: BrandTheme
): void {
  const state = computePitchMorphState(config, sceneProgress);
  if (!state.active) return;

  const L = SAFE_ZONES.pitchLeft;
  const R = SAFE_ZONES.pitchRight;
  const T = SAFE_ZONES.pitchTop;
  const B = SAFE_ZONES.pitchBottom;
  const W = SAFE_ZONES.pitchWidth;
  const H = SAFE_ZONES.pitchHeight;
  const CX = L + W * 0.5;

  // Interpolate penalty box dimensions from 11v11 (0.60W x 0.16H) to 6v6 (0.52W x 0.14H)
  // and visually contract an outer 11v11 ghost frame inward onto the 6v6 court
  const shrinkOffset = (1 - state.morphT) * 34;
  const [r, g, b] = theme.accentRgb;

  ctx.save();

  // Animated contracting neon 11v11 -> 6v6 tactical frame
  const p1 = project3D(L - shrinkOffset, T - shrinkOffset, 0, camera);
  const p2 = project3D(R + shrinkOffset, T - shrinkOffset, 0, camera);
  const p3 = project3D(R + shrinkOffset, B + shrinkOffset, 0, camera);
  const p4 = project3D(L - shrinkOffset, B + shrinkOffset, 0, camera);

  ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(0.75 * (1 - Math.abs(state.morphT - 0.5))).toFixed(3)})`;
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 8]);
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.lineTo(p3.x, p3.y);
  ctx.lineTo(p4.x, p4.y);
  ctx.closePath();
  ctx.stroke();

  // Morphing half-space corridor guides converging into 6v6 diamond channels
  const hsOffsetNorm = 0.22 + (0.28 - 0.22) * state.morphT;
  const leftX = L + W * hsOffsetNorm;
  const rightX = L + W * (1 - hsOffsetNorm);

  const lTop = project3D(leftX, T, 0, camera);
  const lBot = project3D(leftX, B, 0, camera);
  const rTop = project3D(rightX, T, 0, camera);
  const rBot = project3D(rightX, B, 0, camera);

  ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.35)`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(lTop.x, lTop.y);
  ctx.lineTo(lBot.x, lBot.y);
  ctx.moveTo(rTop.x, rTop.y);
  ctx.lineTo(rBot.x, rBot.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Floating transformation pill at top of pitch
  const pillPos = project3D(CX, T + 34, 0, camera);
  ctx.font = makeFont(700, 23);
  const pw = Math.max(260, ctx.measureText(state.badgeText).width + 38);
  const ph = 42;

  ctx.fillStyle = 'rgba(11, 13, 12, 0.92)';
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(pillPos.x - pw * 0.5, pillPos.y - ph * 0.5, pw, ph, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = theme.accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.badgeText, pillPos.x, pillPos.y + 1);

  ctx.restore();
}
