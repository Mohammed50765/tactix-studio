import { pitchNormalizedToStage } from '../../schema/defaults';
import type { OpenSpaceZone } from '../../schema/projectSchema';
import { clamp01, easeInOutSine, lerp } from '../easing';
import { type Camera3D, project3D } from '../projection3d';
import { applyCanvasTextDirection, formatRtlCanvasText, makeFont } from '../textLayout';
import { type BrandTheme, isMaydanGoldTheme } from '../themes';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * Interpolates polygon vertices smoothly between start points and optional targetMorphPoints.
 */
export function interpolatePolygonVertices(
  points: Array<{ x: number; y: number }>,
  targetPoints: Array<{ x: number; y: number }> | undefined,
  t: number
): Array<{ x: number; y: number }> {
  if (!targetPoints || targetPoints.length !== points.length) {
    return points;
  }
  const eased = easeInOutSine(clamp01(t));
  return points.map((pt, idx) => {
    const target = targetPoints[idx] ?? pt;
    return {
      x: lerp(pt.x, target.x, eased),
      y: lerp(pt.y, target.y, eased),
    };
  });
}

/**
 * Computes the geometric centroid of a 2D polygon.
 */
export function computePolygonCentroid(
  points: Array<{ x: number; y: number }>
): { x: number; y: number } {
  if (points.length === 0) return { x: 0.5, y: 0.5 };
  let sx = 0;
  let sy = 0;
  for (const pt of points) {
    sx += pt.x;
    sy += pt.y;
  }
  return { x: sx / points.length, y: sy / points.length };
}

/**
 * 2.3 Dynamic Open-Space Hatched Polygon:
 * Renders animated 45-degree diagonal hatched neon/royal-gold polygons with pulsing border,
 * vertex interpolation as players move, and a floating tactical tag ("مساحة مفتوحة!").
 */
export function drawOpenSpaceZones(
  ctx: AnyCtx,
  zones: OpenSpaceZone[] | undefined,
  sceneProgress: number,
  sceneTimeSec: number,
  camera: Camera3D,
  theme: BrandTheme
): void {
  if (!zones || zones.length === 0) return;
  const isMaydan = isMaydanGoldTheme(theme.id);

  for (const zone of zones) {
    if (sceneProgress < zone.startRatio || sceneProgress > zone.endRatio) continue;
    const span = Math.max(0.01, zone.endRatio - zone.startRatio);
    const localP = clamp01((sceneProgress - zone.startRatio) / span);

    const activeNormPts = interpolatePolygonVertices(
      zone.points,
      zone.targetMorphPoints,
      localP
    );
    if (activeNormPts.length < 3) continue;

    const projectedPts = activeNormPts.map((np) => {
      const st = pitchNormalizedToStage(np.x, np.y);
      return project3D(st.x, st.y, 0, camera);
    });

    const pulse = 0.72 + 0.28 * Math.sin(sceneTimeSec * 6.5);
    const isDangerZone = zone.color === 'danger';
    // Tactical Crimson-Red (#F43F5E) strictly for exposed error zones; Champagne-Gold (#FACC15) for Maydan Gold fix corridors
    const [r, g, b] = isDangerZone
      ? [244, 63, 94]
      : isMaydan
      ? [250, 204, 21]
      : zone.color === 'emerald'
      ? [16, 185, 129]
      : zone.color === 'amber'
      ? [245, 158, 11]
      : theme.accentRgb;

    ctx.save();

    // Build polygon path
    ctx.beginPath();
    ctx.moveTo(projectedPts[0]!.x, projectedPts[0]!.y);
    for (let i = 1; i < projectedPts.length; i++) {
      ctx.lineTo(projectedPts[i]!.x, projectedPts[i]!.y);
    }
    ctx.closePath();

    // Base translucent glow fill
    const baseFillAlpha = isDangerZone ? 0.28 * pulse : isMaydan ? 0.24 * pulse : 0.16 * pulse;
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${baseFillAlpha.toFixed(3)})`;
    ctx.fill();

    // Clip to polygon and draw animated 45° diagonal hatching lines
    ctx.save();
    ctx.clip();
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    for (const pt of projectedPts) {
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }

    const hatchStep = 18;
    const scrollOffset = (sceneTimeSec * 36) % hatchStep;
    const diagSpan = maxY - minY + (maxX - minX);

    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(0.36 * pulse).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let d = -diagSpan; d <= diagSpan; d += hatchStep) {
      const x1 = minX + d + scrollOffset;
      const y1 = minY;
      const x2 = x1 - (maxY - minY);
      const y2 = maxY;
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
    ctx.restore();

    // Rebuild polygon path before stroking perimeter (ctx.restore does not restore path)
    ctx.beginPath();
    ctx.moveTo(projectedPts[0]!.x, projectedPts[0]!.y);
    for (let i = 1; i < projectedPts.length; i++) {
      ctx.lineTo(projectedPts[i]!.x, projectedPts[i]!.y);
    }
    ctx.closePath();

    // Pulsing neon/gold perimeter border
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${(0.88 * pulse).toFixed(3)})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 6]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Corner node beacons
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    for (const pt of projectedPts) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5 * pt.scale, 0, Math.PI * 2);
      ctx.fill();
    }

    // Floating tag at centroid ("مساحة مفتوحة!" / "ثغرة مكشوفة!")
    const centroidNorm = computePolygonCentroid(activeNormPts);
    const centroidStage = pitchNormalizedToStage(centroidNorm.x, centroidNorm.y);
    const centroidProj = project3D(centroidStage.x, centroidStage.y, 0, camera);
    const tagText = formatRtlCanvasText(zone.label || (isDangerZone ? 'مساحة مكشوفة!' : 'مساحة مفتوحة!'));

    applyCanvasTextDirection(ctx, tagText);
    ctx.font = makeFont(700, 24);
    const tagW = Math.max(145, ctx.measureText(tagText).width + 36);
    const tagH = 42;

    ctx.fillStyle = isDangerZone
      ? 'rgba(24, 9, 14, 0.92)'
      : isMaydan
      ? 'rgba(11, 14, 20, 0.88)'
      : 'rgba(11, 13, 12, 0.9)';
    ctx.strokeStyle = isDangerZone
      ? '#F43F5E'
      : isMaydan
      ? 'rgba(234, 179, 8, 0.4)'
      : `rgb(${r}, ${g}, ${b})`;
    ctx.lineWidth = isDangerZone ? 2 : isMaydan ? 1.5 : 2;
    ctx.beginPath();
    ctx.roundRect(centroidProj.x - tagW * 0.5, centroidProj.y - tagH * 0.5, tagW, tagH, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isDangerZone ? '#FDA4AF' : isMaydan ? '#FACC15' : `rgb(${r}, ${g}, ${b})`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tagText, centroidProj.x, centroidProj.y + 1);

    ctx.restore();
  }
}
