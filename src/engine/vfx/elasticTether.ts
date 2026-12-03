import { SAFE_ZONES, pitchNormalizedToStage } from '../../schema/defaults';
import type { ElasticTether, PlayerToken } from '../../schema/projectSchema';
import { clamp01, computeControlPoint, quadBezierPoint } from '../easing';
import { type Camera3D, project3D } from '../projection3d';
import { makeFont } from '../textLayout';
import type { BrandTheme } from '../themes';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface TetherTensionMetrics {
  distanceNorm: number;
  tensionRatio: number;
  isStressed: boolean;
}

/**
 * Computes normalized distance and tension stress ratio (0..1) between two tethered players.
 */
export function computeTetherTension(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  maxStretchNorm = 0.45
): TetherTensionMetrics {
  const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const tensionRatio = clamp01(dist / Math.max(0.1, maxStretchNorm));
  return {
    distanceNorm: dist,
    tensionRatio,
    isStressed: tensionRatio >= 0.65,
  };
}

/**
 * 2.8 Elastic Defensive Tether & Gravity Pull Lines:
 * Draws glowing dashed/elastic curved tether lines between a defender and the attacker/ball
 * they are marking, stretching taut with increasing tension glow as the attacker pulls them out of position.
 */
export function drawElasticTethers(
  ctx: AnyCtx,
  tethers: ElasticTether[] | undefined,
  players: PlayerToken[],
  sceneProgress: number,
  sceneTimeSec: number,
  camera: Camera3D,
  theme: BrandTheme
): void {
  if (!tethers || tethers.length === 0) return;

  for (const tether of tethers) {
    if (sceneProgress < tether.startRatio || sceneProgress > tether.endRatio) continue;
    const p1 = players.find((p) => p.id === tether.fromPlayerId);
    const p2 = players.find((p) => p.id === tether.toPlayerId);
    if (!p1 || !p2) continue;

    const metrics = computeTetherTension(p1, p2);
    const st1 = pitchNormalizedToStage(p1.x, p1.y);
    const st2 = pitchNormalizedToStage(p2.x, p2.y);

    // Subtle elastic wave oscillation perpendicular to the tether
    const sagPx = (1 - metrics.tensionRatio) * 32 * Math.sin(sceneTimeSec * 5);
    const ctrlStage = computeControlPoint(st1, st2, sagPx);

    const color = metrics.isStressed ? theme.danger : theme.accent;
    const steps = 20;

    ctx.save();
    // Outer tension halo
    ctx.strokeStyle = metrics.isStressed
      ? 'rgba(255, 59, 92, 0.28)'
      : 'rgba(201, 247, 58, 0.24)';
    ctx.lineWidth = 8 + metrics.tensionRatio * 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const pt = quadBezierPoint(st1, ctrlStage, st2, t);
      const proj = project3D(pt.x, pt.y, 0, camera);
      if (i === 0) ctx.moveTo(proj.x, proj.y);
      else ctx.lineTo(proj.x, proj.y);
    }
    ctx.stroke();

    // Inner taut elastic dashed cord
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.2;
    ctx.setLineDash([10, Math.round(6 + metrics.tensionRatio * 8)]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (tether.label) {
      const midStage = quadBezierPoint(st1, ctrlStage, st2, 0.5);
      const midProj = project3D(midStage.x, midStage.y, 0, camera);
      ctx.font = makeFont(700, 20);
      const w = Math.max(110, ctx.measureText(tether.label).width + 22);
      const h = 32;
      const bx = Math.min(SAFE_ZONES.pitchRight - w * 0.5, Math.max(SAFE_ZONES.pitchLeft + w * 0.5, midProj.x));

      ctx.fillStyle = 'rgba(11, 13, 12, 0.9)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(bx - w * 0.5, midProj.y - h * 0.5, w, h, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tether.label, bx, midProj.y + 1);
    }

    ctx.restore();
  }
}
