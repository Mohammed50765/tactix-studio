import { SAFE_ZONES, pitchNormalizedToStage } from '../schema/defaults';
import type { PitchFormat } from '../schema/projectSchema';
import type { RenderCaches } from './caches';
import { clamp01, easeOutQuart } from './easing';
import { type Camera3D, project3D } from './projection3d';
import { type BrandTheme, isMaydanGoldTheme } from './themes';
import { makeFont } from './textLayout';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function drawSegment3D(
  ctx: AnyCtx,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  camera: Camera3D
): void {
  const p1 = project3D(x1, y1, z1, camera);
  const p2 = project3D(x2, y2, z2, camera);
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
}

function drawPolyline3D(
  ctx: AnyCtx,
  points: Array<{ x: number; y: number; z?: number }>,
  camera: Camera3D,
  close = false
): void {
  if (points.length === 0) return;
  const first = points[0];
  if (!first) return;
  const p0 = project3D(first.x, first.y, first.z ?? 0, camera);
  ctx.moveTo(p0.x, p0.y);
  for (let i = 1; i < points.length; i++) {
    const pt = points[i];
    if (!pt) continue;
    const p = project3D(pt.x, pt.y, pt.z ?? 0, camera);
    ctx.lineTo(p.x, p.y);
  }
  if (close) ctx.closePath();
}

function drawArc3D(
  ctx: AnyCtx,
  cx: number,
  cy: number,
  radius: number,
  startRad: number,
  endRad: number,
  segments: number,
  camera: Camera3D
): void {
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i <= segments; i++) {
    const a = startRad + ((endRad - startRad) * i) / segments;
    pts.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius });
  }
  drawPolyline3D(ctx, pts, camera, false);
}

function drawExtrudedGoal(
  ctx: AnyCtx,
  cx: number,
  goalY: number,
  isTop: boolean,
  goalWidth: number,
  goalDepth: number,
  postHeight: number,
  camera: Camera3D,
  lineColor: string,
  accentColor: string
): void {
  const left = cx - goalWidth * 0.5;
  const right = cx + goalWidth * 0.5;
  const backY = isTop ? goalY - goalDepth : goalY + goalDepth;

  // Back/side net grid
  ctx.save();
  ctx.strokeStyle = lineColor;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 1.25;
  ctx.beginPath();

  const hSteps = 5;
  for (let i = 0; i <= hSteps; i++) {
    const z = (postHeight * i) / hSteps;
    drawSegment3D(ctx, left, backY, z, right, backY, z, camera);
    drawSegment3D(ctx, left, goalY, z, left, backY, z, camera);
    drawSegment3D(ctx, right, goalY, z, right, backY, z, camera);
  }
  const vSteps = 7;
  for (let i = 1; i < vSteps; i++) {
    const x = left + (goalWidth * i) / vSteps;
    drawSegment3D(ctx, x, backY, 0, x, backY, postHeight, camera);
    drawSegment3D(ctx, x, goalY, postHeight, x, backY, postHeight, camera);
  }
  ctx.stroke();

  // Solid outer goal frame & extruded posts
  ctx.globalAlpha = 0.95;
  ctx.strokeStyle = postHeight > 4 ? accentColor : lineColor;
  ctx.lineWidth = postHeight > 4 ? 3 : 2.5;
  ctx.beginPath();
  // Ground outline
  drawPolyline3D(
    ctx,
    [
      { x: left, y: goalY, z: 0 },
      { x: left, y: backY, z: 0 },
      { x: right, y: backY, z: 0 },
      { x: right, y: goalY, z: 0 },
    ],
    camera
  );
  if (postHeight > 0.5) {
    // Vertical posts
    drawSegment3D(ctx, left, goalY, 0, left, goalY, postHeight, camera);
    drawSegment3D(ctx, right, goalY, 0, right, goalY, postHeight, camera);
    drawSegment3D(ctx, left, backY, 0, left, backY, postHeight * 0.85, camera);
    drawSegment3D(ctx, right, backY, 0, right, backY, postHeight * 0.85, camera);
    // Crossbar & top roof
    drawSegment3D(ctx, left, goalY, postHeight, right, goalY, postHeight, camera);
    drawSegment3D(ctx, left, goalY, postHeight, left, backY, postHeight * 0.85, camera);
    drawSegment3D(ctx, right, goalY, postHeight, right, backY, postHeight * 0.85, camera);
    drawSegment3D(ctx, left, backY, postHeight * 0.85, right, backY, postHeight * 0.85, camera);
  }
  ctx.stroke();
  ctx.restore();
}

export function drawPitch(
  ctx: AnyCtx,
  format: PitchFormat,
  camera: Camera3D,
  theme: BrandTheme,
  caches: RenderCaches,
  extrusionFactor: number,
  floodlightAlpha: number,
  pitchOpacity = 1
): void {
  const L = SAFE_ZONES.pitchLeft;
  const R = SAFE_ZONES.pitchRight;
  const T = SAFE_ZONES.pitchTop;
  const B = SAFE_ZONES.pitchBottom;
  const W = SAFE_ZONES.pitchWidth;
  const H = SAFE_ZONES.pitchHeight;
  const CX = L + W * 0.5;
  const CY = T + H * 0.5;

  const isMaydan = isMaydanGoldTheme(theme.id);
  const isTilted = Math.abs(camera.rotateXDeg) > 1 || Math.abs(camera.rotateZDeg) > 0.5;
  const lineColor = isMaydan
    ? isTilted
      ? theme.pitchLine3D
      : 'rgba(250, 204, 21, 0.18)'
    : isTilted
    ? theme.pitchLine3D
    : theme.pitchLine2D;

  ctx.save();
  ctx.globalAlpha = clamp01(pitchOpacity);

  // Base turf surface fill inside the pitch boundary
  // Maydan Gold blends seamlessly with the full-bleed deep obsidian #07090D canvas (no boxed card)
  ctx.beginPath();
  drawPolyline3D(
    ctx,
    [
      { x: L, y: T },
      { x: R, y: T },
      { x: R, y: B },
      { x: L, y: B },
    ],
    camera,
    true
  );
  ctx.fillStyle = isMaydan ? 'rgba(255, 255, 255, 0.012)' : 'rgba(255, 255, 255, 0.018)';
  ctx.fill();

  // Alternating mowed pitch stripes (ultra-subtle almost-flat #090B10 for Maydan Gold)
  const stripeCount = format === '11v11' ? 10 : 6;
  const stripeH = H / stripeCount;
  ctx.fillStyle = isMaydan ? 'rgba(255, 255, 255, 0.010)' : 'rgba(255, 255, 255, 0.014)';
  for (let i = 0; i < stripeCount; i += 2) {
    const sy1 = T + i * stripeH;
    const sy2 = sy1 + stripeH;
    ctx.beginPath();
    drawPolyline3D(
      ctx,
      [
        { x: L, y: sy1 },
        { x: R, y: sy1 },
        { x: R, y: sy2 },
        { x: L, y: sy2 },
      ],
      camera,
      true
    );
    ctx.fill();
  }

  // Main pitch lines
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = isTilted ? 2.4 : 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();

  // Outer perimeter & halfway line
  drawPolyline3D(
    ctx,
    [
      { x: L, y: T },
      { x: R, y: T },
      { x: R, y: B },
      { x: L, y: B },
    ],
    camera,
    true
  );
  drawSegment3D(ctx, L, CY, 0, R, CY, 0, camera);

  // Center circle
  const centerR = format === '5v5' ? W * 0.14 : format === '11v11' ? W * 0.175 : W * 0.16;
  drawArc3D(ctx, CX, CY, centerR, 0, Math.PI * 2, 40, camera);

  // Penalty areas
  const boxW = format === '11v11' ? W * 0.6 : format === '5v5' ? W * 0.5 : W * 0.54;
  const boxH = format === '11v11' ? H * 0.16 : format === '5v5' ? H * 0.13 : H * 0.145;
  const boxL = CX - boxW * 0.5;
  const boxR = CX + boxW * 0.5;

  // Top penalty box
  drawPolyline3D(
    ctx,
    [
      { x: boxL, y: T },
      { x: boxL, y: T + boxH },
      { x: boxR, y: T + boxH },
      { x: boxR, y: T },
    ],
    camera
  );

  // Bottom penalty box
  drawPolyline3D(
    ctx,
    [
      { x: boxL, y: B },
      { x: boxL, y: B - boxH },
      { x: boxR, y: B - boxH },
      { x: boxR, y: B },
    ],
    camera
  );

  // 6-yard / goalkeeper boxes (for 7v7 & 11v11)
  if (format === '11v11' || format === '7v7') {
    const gkW = W * 0.28;
    const gkH = H * 0.055;
    drawPolyline3D(
      ctx,
      [
        { x: CX - gkW * 0.5, y: T },
        { x: CX - gkW * 0.5, y: T + gkH },
        { x: CX + gkW * 0.5, y: T + gkH },
        { x: CX + gkW * 0.5, y: T },
      ],
      camera
    );
    drawPolyline3D(
      ctx,
      [
        { x: CX - gkW * 0.5, y: B },
        { x: CX - gkW * 0.5, y: B - gkH },
        { x: CX + gkW * 0.5, y: B - gkH },
        { x: CX + gkW * 0.5, y: B },
      ],
      camera
    );
  }

  // Penalty arcs
  const penArcR = W * 0.11;
  drawArc3D(ctx, CX, T + boxH * 0.72, penArcR, 0.22 * Math.PI, 0.78 * Math.PI, 20, camera);
  drawArc3D(ctx, CX, B - boxH * 0.72, penArcR, 1.22 * Math.PI, 1.78 * Math.PI, 20, camera);

  // Corner arcs
  const cornerR = 18;
  drawArc3D(ctx, L, T, cornerR, 0, Math.PI * 0.5, 8, camera);
  drawArc3D(ctx, R, T, cornerR, Math.PI * 0.5, Math.PI, 8, camera);
  drawArc3D(ctx, R, B, cornerR, Math.PI, Math.PI * 1.5, 8, camera);
  drawArc3D(ctx, L, B, cornerR, Math.PI * 1.5, Math.PI * 2, 8, camera);

  // Half-space subtle guide lines on 11v11
  if (format === '11v11') {
    ctx.stroke();
    ctx.save();
    ctx.setLineDash([8, 12]);
    ctx.globalAlpha = 0.28 * pitchOpacity;
    ctx.beginPath();
    drawSegment3D(ctx, L + W * 0.22, T, 0, L + W * 0.22, B, 0, camera);
    drawSegment3D(ctx, L + W * 0.78, T, 0, L + W * 0.78, B, 0, camera);
    ctx.stroke();
    ctx.restore();
  } else {
    ctx.stroke();
  }

  // Center & Penalty Spots in Accent color
  const spotPoints = [
    { x: CX, y: CY, r: 5.5 },
    { x: CX, y: T + boxH * 0.72, r: 4.5 },
    { x: CX, y: B - boxH * 0.72, r: 4.5 },
  ];
  ctx.fillStyle = theme.accent;
  for (const sp of spotPoints) {
    const p = project3D(sp.x, sp.y, 0, camera);
    ctx.beginPath();
    ctx.arc(p.x, p.y, sp.r * p.scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Extruded Goals (z: 0 -> 48px synced with rotateX)
  const goalW = format === '5v5' ? W * 0.24 : format === '11v11' ? W * 0.22 : W * 0.26;
  const goalD = 26;
  const postH = 48 * clamp01(extrusionFactor);
  drawExtrudedGoal(ctx, CX, T, true, goalW, goalD, postH, camera, lineColor, theme.accent);
  drawExtrudedGoal(ctx, CX, B, false, goalW, goalD, postH, camera, lineColor, theme.accent);

  // 4 Corner Volumetric Floodlights during 3D Intro
  if (floodlightAlpha > 0.02) {
    const corners = [
      { x: L - 26, y: T - 26, tx: CX, ty: CY - 120 },
      { x: R + 26, y: T - 26, tx: CX, ty: CY - 120 },
      { x: L - 26, y: B + 26, tx: CX, ty: CY + 120 },
      { x: R + 26, y: B + 26, tx: CX, ty: CY + 120 },
    ];
    const [r, g, b] = theme.accentRgb;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    for (const c of corners) {
      const base = project3D(c.x, c.y, 0, camera);
      const top = project3D(c.x, c.y, 110 * clamp01(extrusionFactor), camera);
      const target = project3D(c.tx, c.ty, 0, camera);

      // Tower mast
      ctx.globalAlpha = 0.6 * floodlightAlpha * pitchOpacity;
      ctx.strokeStyle = theme.pitchLine3D;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();

      // Volumetric light cone sweeping across pitch
      const dx = target.x - top.x;
      const dy = target.y - top.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const coneSpread = 155 * top.scale;
      const coneGrad = ctx.createLinearGradient(top.x, top.y, target.x, target.y);
      coneGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.28 * floodlightAlpha})`);
      coneGrad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${0.09 * floodlightAlpha})`);
      coneGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.globalAlpha = pitchOpacity;
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(target.x + nx * coneSpread, target.y + ny * coneSpread);
      ctx.lineTo(target.x - nx * coneSpread, target.y - ny * coneSpread);
      ctx.closePath();
      ctx.fill();

      // Pre-cached radial glow sprite
      if (caches.floodlightSprite) {
        const size = 230 * top.scale;
        ctx.globalAlpha = 0.85 * floodlightAlpha * pitchOpacity;
        ctx.drawImage(
          caches.floodlightSprite,
          top.x - size * 0.5,
          top.y - size * 0.5,
          size,
          size
        );
      }
    }
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Draws horizontal dashed tactical formation zone bands wiping bottom-to-top
 * with 300ms stagger + left numeric pills (e.g., [2, 2, 1] or [2, 1, 2]).
 */
export function drawFormationBands(
  ctx: AnyCtx,
  bands: number[],
  labels: string[] | undefined,
  eventElapsedMs: number,
  camera: Camera3D,
  theme: BrandTheme
): void {
  const count = bands.length;
  if (count === 0) return;

  const bandHeight = 1 / count;
  ctx.save();

  // Render bottom-to-top (band index 0 is bottom defensive line)
  for (let i = 0; i < count; i++) {
    const staggerMs = i * 300;
    const localMs = eventElapsedMs - staggerMs;
    if (localMs <= 0) continue;

    const progress = easeOutQuart(Math.min(1, localMs / 300));
    const yBottomNorm = 1 - i * bandHeight;
    const yTopNorm = yBottomNorm - bandHeight;
    const yMidNorm = (yTopNorm + yBottomNorm) * 0.5;

    // Horizontal dashed zone separator at top of each band (except very top boundary)
    if (i < count - 1) {
      const leftPt = pitchNormalizedToStage(0, yTopNorm);
      const rightPt = pitchNormalizedToStage(progress, yTopNorm);
      const p1 = project3D(leftPt.x, leftPt.y, 0, camera);
      const p2 = project3D(rightPt.x, rightPt.y, 0, camera);

      ctx.save();
      ctx.strokeStyle = theme.accent;
      ctx.globalAlpha = 0.72 * progress;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.restore();
    }

    // Left numeric pill anchored outside pitchLeft (inside left safe margin X: 90..185)
    const midStage = pitchNormalizedToStage(0, yMidNorm);
    const pillPos = project3D(midStage.x - 62, midStage.y, 0, camera);
    const pillScale = 0.7 + 0.3 * progress;

    ctx.save();
    ctx.translate(pillPos.x, pillPos.y);
    ctx.scale(pillScale, pillScale);
    ctx.globalAlpha = progress;

    const pillW = 64;
    const pillH = 44;
    ctx.fillStyle = theme.accent;
    ctx.beginPath();
    ctx.roundRect(-pillW * 0.5, -pillH * 0.5, pillW, pillH, 22);
    ctx.fill();

    ctx.fillStyle = '#0B0D0C';
    ctx.font = makeFont(900, 26);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(bands[i] ?? ''), 0, 2);

    const bandLabel = labels?.[i];
    if (bandLabel) {
      ctx.fillStyle = theme.textMuted;
      ctx.font = makeFont(500, 20);
      ctx.fillText(bandLabel, 0, 38);
    }
    ctx.restore();
  }

  ctx.restore();
}
