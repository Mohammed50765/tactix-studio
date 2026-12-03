import { SAFE_ZONES, pitchNormalizedToStage } from '../../schema/defaults';
import type { PlayerToken, ScanRadar } from '../../schema/projectSchema';
import { clamp01 } from '../easing';
import { type Camera3D, project3D } from '../projection3d';
import { makeFont } from '../textLayout';
import { type BrandTheme, isMaydanGoldTheme } from '../themes';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface EvaluatedScanRadar {
  active: boolean;
  localProgress: number;
  sweepAngleRad: number;
  visibleTagCount: number;
}

/**
 * Pure helper evaluating the 0.6s pre-receive scan radar sweep and telemetry tag flash state.
 */
export function computeScanRadarState(
  radar: ScanRadar,
  sceneProgress: number,
  sceneDurationMs: number
): EvaluatedScanRadar {
  const durationSec = radar.durationSec ?? 0.6;
  const spanRatio = Math.max(0.05, (durationSec * 1000) / Math.max(1000, sceneDurationMs));
  const endRatio = Math.min(1, radar.triggerRatio + spanRatio);

  if (sceneProgress < radar.triggerRatio || sceneProgress > endRatio) {
    return {
      active: false,
      localProgress: 0,
      sweepAngleRad: 0,
      visibleTagCount: 0,
    };
  }

  const localProgress = clamp01((sceneProgress - radar.triggerRatio) / Math.max(0.01, endRatio - radar.triggerRatio));
  // Sweeps left (-55 deg) then right (+55 deg) over the 0.6s window
  const sweepAngleRad = Math.sin(localProgress * Math.PI * 2) * ((55 * Math.PI) / 180);
  const tagTotal = radar.tags.length || 2;
  const visibleTagCount = Math.min(tagTotal, Math.max(1, Math.ceil(localProgress * (tagTotal + 0.5))));

  return {
    active: true,
    localProgress,
    sweepAngleRad,
    visibleTagCount,
  };
}

/**
 * 2.7 Pre-Receive "Scan / Check-Shoulder" Radar HUD:
 * For 0.6s before a player receives a pass, emits two concentric radar arcs sweeping left and right
 * from the player's head, flashing micro-telemetry tags ("خصم 1.5م", "جناح فاضي ✅").
 */
export function drawScanRadars(
  ctx: AnyCtx,
  radars: ScanRadar[] | undefined,
  players: PlayerToken[],
  sceneProgress: number,
  sceneDurationMs: number,
  camera: Camera3D,
  theme: BrandTheme
): void {
  if (!radars || radars.length === 0) return;
  const isMaydan = isMaydanGoldTheme(theme.id);
  const [r, g, b] = isMaydan ? [250, 204, 21] : theme.accentRgb;

  for (const radar of radars) {
    const player = players.find((p) => p.id === radar.playerId);
    if (!player) continue;

    const state = computeScanRadarState(radar, sceneProgress, sceneDurationMs);
    if (!state.active) continue;

    const st = pitchNormalizedToStage(player.x, player.y);
    const proj = project3D(st.x, st.y, 0, camera);

    const baseHeading = ((player.facingDeg ?? -90) * Math.PI) / 180;
    const centerAngle = baseHeading + state.sweepAngleRad;
    const arcSpan = (64 * Math.PI) / 180;

    ctx.save();

    // Two concentric radar arcs sweeping left & right (Metallic Royal Gold for Maydan Gold)
    const radii = [48 * proj.scale, 68 * proj.scale];
    radii.forEach((rad, idx) => {
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(0.88 - idx * 0.25).toFixed(2)})`;
      ctx.lineWidth = (3.5 - idx * 0.8) * proj.scale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(proj.x, proj.y, rad, centerAngle - arcSpan * 0.5, centerAngle + arcSpan * 0.5);
      ctx.stroke();
    });

    // Flash micro-telemetry tags ("خصم 1.5م", "جناح فاضي ✅")
    const tags = radar.tags.length > 0 ? radar.tags : ['خصم 1.5م ⚠️', 'جناح فاضي ✅'];
    const offsets = [
      { dx: -115, dy: -56 },
      { dx: 115, dy: -56 },
      { dx: 0, dy: -92 },
    ];

    ctx.font = makeFont(700, 21);
    for (let i = 0; i < state.visibleTagCount && i < tags.length; i++) {
      const tag = tags[i]!.replace(/\{\{|\}\}/g, '');
      const off = offsets[i % offsets.length]!;
      const tw = Math.max(126, ctx.measureText(tag).width + 24);
      const th = 34;

      const tx = Math.min(
        SAFE_ZONES.pitchRight - tw * 0.5,
        Math.max(SAFE_ZONES.pitchLeft + tw * 0.5, proj.x + off.dx * proj.scale)
      );
      const ty = proj.y + off.dy * proj.scale;

      ctx.fillStyle = isMaydan ? 'rgba(11, 14, 20, 0.88)' : 'rgba(11, 13, 12, 0.92)';
      ctx.strokeStyle = isMaydan ? 'rgba(234, 179, 8, 0.4)' : theme.accent;
      ctx.lineWidth = isMaydan ? 1 : 1.8;
      ctx.beginPath();
      ctx.roundRect(tx - tw * 0.5, ty - th * 0.5, tw, th, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isMaydan ? '#FACC15' : theme.accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, tx, ty + 1);
    }

    ctx.restore();
  }
}
