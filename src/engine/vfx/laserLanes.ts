import { SAFE_ZONES, pitchNormalizedToStage } from '../../schema/defaults';
import type { LaserLane, PlayerToken } from '../../schema/projectSchema';
import { clamp01, easeOutCubic } from '../easing';
import { type Camera3D, project3D } from '../projection3d';
import { type BrandTheme, isMaydanGoldTheme } from '../themes';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface LaserLaneEvaluatedState {
  phase: 'barrier' | 'shattering' | 'corridor';
  fractureProgress: number;
  corridorProgress: number;
  sparks: Array<{ dxNorm: number; dyNorm: number; alpha: number; radiusPx: number }>;
}

/**
 * Pure deterministic evaluator for a Laser Passing Lane at `sceneTimeSec`.
 */
export function computeLaserLaneState(
  lane: LaserLane,
  sceneTimeSec: number
): LaserLaneEvaluatedState {
  const breakAt = lane.breakAtSec;
  if (sceneTimeSec < breakAt) {
    return {
      phase: 'barrier',
      fractureProgress: 0,
      corridorProgress: 0,
      sparks: [],
    };
  }

  const elapsedSinceBreak = sceneTimeSec - breakAt;
  const shatterDuration = 0.35;
  const corridorRamp = 0.55;

  const fractureProgress = clamp01(elapsedSinceBreak / shatterDuration);
  const corridorProgress = easeOutCubic(clamp01(elapsedSinceBreak / corridorRamp));
  const phase = elapsedSinceBreak < shatterDuration ? 'shattering' : 'corridor';

  // Deterministic particle sparks bursting outward from the fractured laser midpoint
  const sparks: Array<{ dxNorm: number; dyNorm: number; alpha: number; radiusPx: number }> = [];
  if (fractureProgress < 1) {
    const sparkCount = 12;
    const easeBurst = easeOutCubic(fractureProgress);
    for (let i = 0; i < sparkCount; i++) {
      const angle = (i / sparkCount) * Math.PI * 2 + 0.37 * (i % 3);
      const speed = 0.045 + (i % 4) * 0.018;
      sparks.push({
        dxNorm: Math.cos(angle) * speed * easeBurst,
        dyNorm: Math.sin(angle) * speed * easeBurst,
        alpha: 1 - fractureProgress,
        radiusPx: (4.5 - 2.5 * fractureProgress) * (1 + (i % 2) * 0.3),
      });
    }
  }

  return {
    phase,
    fractureProgress,
    corridorProgress,
    sparks,
  };
}

/**
 * 2.5 Laser Passing Lanes & Line-Breaking Shatter Effect:
 * Draws glowing red (#F43F5E) laser barriers between defender pairs. At `breakAtSec` (when a through-ball
 * crosses the line), the red laser fractures with particle sparks and morphs into a wide
 * illuminated passing corridor (Metallic Royal Gold in Maydan Gold, Emerald/Volt in Classic).
 */
export function drawLaserLanes(
  ctx: AnyCtx,
  lanes: LaserLane[] | undefined,
  players: PlayerToken[],
  sceneTimeSec: number,
  camera: Camera3D,
  theme: BrandTheme
): void {
  if (!lanes || lanes.length === 0) return;
  const isMaydan = isMaydanGoldTheme(theme.id);

  for (const lane of lanes) {
    const defA = players.find((p) => p.id === lane.fromDefenderId);
    const defB = players.find((p) => p.id === lane.toDefenderId);
    if (!defA || !defB) continue;

    const state = computeLaserLaneState(lane, sceneTimeSec);
    const stA = pitchNormalizedToStage(defA.x, defA.y);
    const stB = pitchNormalizedToStage(defB.x, defB.y);
    const projA = project3D(stA.x, stA.y, 0, camera);
    const projB = project3D(stB.x, stB.y, 0, camera);

    const midStage = {
      x: (stA.x + stB.x) * 0.5,
      y: (stA.y + stB.y) * 0.5,
    };

    ctx.save();

    if (state.phase === 'barrier' || state.phase === 'shattering') {
      // Glowing crimson (#F43F5E) laser barrier (splits open from center during shattering)
      const gapRatio = state.fractureProgress * 0.72;
      const pulse = 0.8 + 0.2 * Math.sin(sceneTimeSec * 14);
      const alpha = (1 - state.fractureProgress * 0.85) * pulse;

      const leftBreak = {
        x: projA.x + (projB.x - projA.x) * (0.5 - gapRatio * 0.5),
        y: projA.y + (projB.y - projA.y) * (0.5 - gapRatio * 0.5),
      };
      const rightBreak = {
        x: projA.x + (projB.x - projA.x) * (0.5 + gapRatio * 0.5),
        y: projA.y + (projB.y - projA.y) * (0.5 + gapRatio * 0.5),
      };

      // Outer crimson (#F43F5E) laser glow
      ctx.strokeStyle = `rgba(244, 63, 94, ${(0.38 * alpha).toFixed(3)})`;
      ctx.lineWidth = 11;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(projA.x, projA.y);
      ctx.lineTo(leftBreak.x, leftBreak.y);
      ctx.moveTo(rightBreak.x, rightBreak.y);
      ctx.lineTo(projB.x, projB.y);
      ctx.stroke();

      // Inner high-intensity laser core (#F43F5E -> #FDA4AF)
      ctx.strokeStyle = isMaydan
        ? `rgba(244, 63, 94, ${alpha.toFixed(3)})`
        : `rgba(255, 110, 136, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(projA.x, projA.y);
      ctx.lineTo(leftBreak.x, leftBreak.y);
      ctx.moveTo(rightBreak.x, rightBreak.y);
      ctx.lineTo(projB.x, projB.y);
      ctx.stroke();
    }

    // Particle fracture sparks
    if (state.sparks.length > 0) {
      for (const sp of state.sparks) {
        const spStage = {
          x: midStage.x + sp.dxNorm * SAFE_ZONES.pitchWidth,
          y: midStage.y + sp.dyNorm * SAFE_ZONES.pitchHeight,
        };
        const spProj = project3D(spStage.x, spStage.y, 0, camera);
        ctx.fillStyle = `rgba(250, 204, 21, ${sp.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(spProj.x, spProj.y, sp.radiusPx * spProj.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Illuminated Smart Passing Corridor after shatter
    if (state.corridorProgress > 0.02) {
      const targetStage = lane.corridorTarget
        ? pitchNormalizedToStage(lane.corridorTarget.x, lane.corridorTarget.y)
        : {
            x: midStage.x,
            y: Math.max(SAFE_ZONES.pitchTop + 60, midStage.y - SAFE_ZONES.pitchHeight * 0.26),
          };
      const startStage = {
        x: midStage.x,
        y: Math.min(SAFE_ZONES.pitchBottom - 60, midStage.y + SAFE_ZONES.pitchHeight * 0.14),
      };

      const curEndStage = {
        x: startStage.x + (targetStage.x - startStage.x) * state.corridorProgress,
        y: startStage.y + (targetStage.y - startStage.y) * state.corridorProgress,
      };

      const dx = curEndStage.x - startStage.x;
      const dy = curEndStage.y - startStage.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const halfW = (lane.corridorWidthNorm ?? 0.09) * SAFE_ZONES.pitchWidth * 0.5;

      const c1 = project3D(startStage.x + nx * halfW, startStage.y + ny * halfW, 0, camera);
      const c2 = project3D(curEndStage.x + nx * halfW, curEndStage.y + ny * halfW, 0, camera);
      const c3 = project3D(curEndStage.x - nx * halfW, curEndStage.y - ny * halfW, 0, camera);
      const c4 = project3D(startStage.x - nx * halfW, startStage.y - ny * halfW, 0, camera);

      const grad = ctx.createLinearGradient(c1.x, c1.y, c2.x, c2.y);
      if (isMaydan) {
        // Metallic Royal Gold smart passing corridor (rgba(250, 204, 21, 0.24) / #FACC15)
        grad.addColorStop(0, 'rgba(250, 204, 21, 0.06)');
        grad.addColorStop(0.5, 'rgba(250, 204, 21, 0.24)');
        grad.addColorStop(1, 'rgba(254, 240, 138, 0.32)');
      } else {
        grad.addColorStop(0, 'rgba(16, 185, 129, 0.06)');
        grad.addColorStop(0.5, 'rgba(16, 185, 129, 0.28)');
        grad.addColorStop(1, 'rgba(201, 247, 58, 0.34)');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(c1.x, c1.y);
      ctx.lineTo(c2.x, c2.y);
      ctx.lineTo(c3.x, c3.y);
      ctx.lineTo(c4.x, c4.y);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = isMaydan ? '#FACC15' : theme.success;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }
}
