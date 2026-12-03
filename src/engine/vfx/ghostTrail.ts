import { pitchNormalizedToStage } from '../../schema/defaults';
import type { GhostTrail, PlayerToken } from '../../schema/projectSchema';
import { clamp01, easeOutCubic } from '../easing';
import { type Camera3D, project3D } from '../projection3d';
import { makeFont } from '../textLayout';
import type { BrandTheme } from '../themes';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface GhostSilhouette {
  x: number;
  y: number;
  opacity: number;
  scale: number;
}

/**
 * Pure helper computing the 3 translucent neon afterimage silhouettes (opacity: 0.45 -> 0.12)
 * along the deceptive feint direction and the real burst displacement.
 */
export function computeGhostSilhouettes(
  basePlayer: { x: number; y: number },
  trail: GhostTrail,
  sceneProgress: number
): {
  active: boolean;
  silhouettes: GhostSilhouette[];
  burstPosition: { x: number; y: number };
} {
  if (sceneProgress < trail.feintAtRatio || sceneProgress > trail.endRatio) {
    return {
      active: false,
      silhouettes: [],
      burstPosition: { x: basePlayer.x, y: basePlayer.y },
    };
  }

  const span = Math.max(0.01, trail.endRatio - trail.feintAtRatio);
  const localP = clamp01((sceneProgress - trail.feintAtRatio) / span);
  const eased = easeOutCubic(localP);

  const opacities = [0.45, 0.28, 0.12];
  const stepFactors = [0.38, 0.7, 1.0];

  const silhouettes: GhostSilhouette[] = opacities.map((baseOp, idx) => {
    const f = stepFactors[idx]! * eased;
    return {
      x: clamp01(basePlayer.x + (trail.fakeDirection.x - basePlayer.x) * f),
      y: clamp01(basePlayer.y + (trail.fakeDirection.y - basePlayer.y) * f),
      opacity: Number((baseOp * (1 - localP * 0.25)).toFixed(3)),
      scale: 0.96 - idx * 0.05,
    };
  });

  const burstPosition = {
    x: clamp01(basePlayer.x + (trail.burstDirection.x - basePlayer.x) * eased),
    y: clamp01(basePlayer.y + (trail.burstDirection.y - basePlayer.y) * eased),
  };

  return {
    active: true,
    silhouettes,
    burstPosition,
  };
}

/**
 * 2.6 Ghost Trail & Body-Feint Afterimage:
 * Renders 3 translucent neon afterimage silhouettes (opacity: 0.45 -> 0.12) continuing
 * along the fake direction while the real player token bursts in the opposite direction.
 */
export function drawGhostTrails(
  ctx: AnyCtx,
  trails: GhostTrail[] | undefined,
  players: PlayerToken[],
  sceneProgress: number,
  camera: Camera3D,
  theme: BrandTheme
): void {
  if (!trails || trails.length === 0) return;
  const [r, g, b] = theme.accentRgb;

  for (const trail of trails) {
    const player = players.find((p) => p.id === trail.playerId);
    if (!player) continue;

    const state = computeGhostSilhouettes(player, trail, sceneProgress);
    if (!state.active) continue;

    ctx.save();

    // Render the 3 ghost afterimages along the fake direction
    for (const sil of state.silhouettes) {
      const st = pitchNormalizedToStage(sil.x, sil.y);
      const proj = project3D(st.x, st.y, 0, camera);
      const radius = 26 * proj.scale * sil.scale;

      ctx.globalAlpha = sil.opacity;
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.35)`;
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 2.5 * proj.scale;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = theme.textPrimary;
      ctx.font = makeFont(900, Math.round(21 * proj.scale));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(player.number), proj.x, proj.y + 1);
    }

    // Draw deceptive feint arrow & real burst vector
    const originSt = pitchNormalizedToStage(player.x, player.y);
    const originProj = project3D(originSt.x, originSt.y, 0, camera);
    const burstSt = pitchNormalizedToStage(state.burstPosition.x, state.burstPosition.y);
    const burstProj = project3D(burstSt.x, burstSt.y, 0, camera);

    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(originProj.x, originProj.y);
    ctx.lineTo(burstProj.x, burstProj.y);
    ctx.stroke();

    ctx.restore();
  }
}
