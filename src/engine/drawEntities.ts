import { SAFE_ZONES, pitchNormalizedToStage } from '../schema/defaults';
import type { PlayerToken, TacticalEvent } from '../schema/projectSchema';
import {
  clamp01,
  computeControlPoint,
  easeInQuad,
  easeOutQuad,
  easePassQuad,
  easeSpringCallout,
  quadBezierAngle,
  quadBezierPoint,
} from './easing';
import { type Camera3D, project3D } from './projection3d';
import { type BrandTheme, isMaydanGoldTheme } from './themes';
import {
  applyCanvasTextDirection,
  computeWrappedLines,
  formatRtlCanvasText,
  makeFont,
} from './textLayout';
import {
  ensureArabicCanvasLabel,
  resolveStandardPositionNumber,
} from '../factory/tacticalTextRules';

type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function drawArrowhead(
  ctx: AnyCtx,
  x: number,
  y: number,
  angle: number,
  size: number,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(size * 0.7, 0);
  ctx.lineTo(-size * 0.65, -size * 0.52);
  ctx.lineTo(-size * 0.35, 0);
  ctx.lineTo(-size * 0.65, size * 0.52);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawBall(
  ctx: AnyCtx,
  stageX: number,
  stageY: number,
  camera: Camera3D,
  theme: BrandTheme,
  z = 0
): void {
  const ground = project3D(stageX, stageY, 0, camera);
  const ballPos = project3D(stageX, stageY, z, camera);
  const r = 10 * ballPos.scale; // 20px diameter

  ctx.save();
  // Soft drop shadow under ball — no ctx.shadowBlur!
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.beginPath();
  ctx.ellipse(ground.x + 2, ground.y + 4, r * 1.08, r * 0.74, 0, 0, Math.PI * 2);
  ctx.fill();

  // Pure White #FFFFFF ball
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(ballPos.x, ballPos.y, r, 0, Math.PI * 2);
  ctx.fill();

  // Subtle pentagon core accent for clarity
  ctx.strokeStyle = isMaydanGoldTheme(theme.id)
    ? 'rgba(234, 179, 8, 0.42)'
    : 'rgba(11, 13, 12, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

/**
 * Draws progressive quadratic Bezier pass or curved R2 shot with moving ball & B'(t) arrowhead.
 */
export function drawBezierTrajectory(
  ctx: AnyCtx,
  fromNorm: { x: number; y: number },
  toNorm: { x: number; y: number },
  curveOffsetNorm: number,
  rawProgress: number,
  isShot: boolean,
  targetCorner: 'top_left' | 'top_right' | undefined,
  camera: Camera3D,
  theme: BrandTheme,
  tintOverride?: string
): void {
  const p = easePassQuad(clamp01(rawProgress));
  if (p <= 0.005) return;

  const isMaydan = isMaydanGoldTheme(theme.id);
  const p0Stage = pitchNormalizedToStage(fromNorm.x, fromNorm.y);
  const p2Stage = pitchNormalizedToStage(toNorm.x, toNorm.y);
  const p1Stage = computeControlPoint(p0Stage, p2Stage, curveOffsetNorm * SAFE_ZONES.pitchWidth);

  const steps = 28;
  const maxStep = Math.max(1, Math.floor(steps * p));
  const strokeColor = tintOverride ?? (isShot ? theme.accent : '#FFFFFF');

  // If R2 shot, highlight top-corner goal target zone
  if (isShot) {
    const targetStage =
      targetCorner === 'top_left'
        ? pitchNormalizedToStage(0.39, 0.015)
        : targetCorner === 'top_right'
        ? pitchNormalizedToStage(0.61, 0.015)
        : p2Stage;
    const tp = project3D(targetStage.x, targetStage.y, 0, camera);
    const [r, g, b] = theme.accentRgb;
    ctx.save();
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.22 * p})`;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(tp.x, tp.y, 26 * tp.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = isShot ? 5.5 : 4.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (isShot) {
    ctx.setLineDash([14, 8]);
  }

  ctx.beginPath();
  for (let i = 0; i <= maxStep; i++) {
    const t = (i / steps) * (p / Math.max(0.001, maxStep / steps));
    const clampedT = Math.min(p, t);
    const pt = quadBezierPoint(p0Stage, p1Stage, p2Stage, clampedT);
    const proj = project3D(pt.x, pt.y, isShot ? Math.sin(clampedT * Math.PI) * 28 : 0, camera);
    if (i === 0) ctx.moveTo(proj.x, proj.y);
    else ctx.lineTo(proj.x, proj.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Exact tangent angle via first derivative B'(t)
  const headStage = quadBezierPoint(p0Stage, p1Stage, p2Stage, p);
  const headZ = isShot ? Math.sin(p * Math.PI) * 28 : 0;
  const headProj = project3D(headStage.x, headStage.y, headZ, camera);

  // Champagne-gold motion trail (#FEF08A -> transparent) for Maydan Gold ball movement
  if (isMaydan && p > 0.04) {
    const trailStartT = Math.max(0, p - 0.28);
    const trailStartStage = quadBezierPoint(p0Stage, p1Stage, p2Stage, trailStartT);
    const trailStartProj = project3D(
      trailStartStage.x,
      trailStartStage.y,
      isShot ? Math.sin(trailStartT * Math.PI) * 28 : 0,
      camera
    );
    const trailGrad = ctx.createLinearGradient(
      trailStartProj.x,
      trailStartProj.y,
      headProj.x,
      headProj.y
    );
    trailGrad.addColorStop(0, 'rgba(254, 240, 138, 0)');
    trailGrad.addColorStop(0.55, 'rgba(254, 240, 138, 0.35)');
    trailGrad.addColorStop(1, '#FEF08A');

    ctx.save();
    ctx.strokeStyle = trailGrad;
    ctx.lineWidth = (isShot ? 9 : 7.5) * headProj.scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const trailSteps = 10;
    for (let i = 0; i <= trailSteps; i++) {
      const tt = trailStartT + ((p - trailStartT) * i) / trailSteps;
      const tpt = quadBezierPoint(p0Stage, p1Stage, p2Stage, tt);
      const tproj = project3D(tpt.x, tpt.y, isShot ? Math.sin(tt * Math.PI) * 28 : 0, camera);
      if (i === 0) ctx.moveTo(tproj.x, tproj.y);
      else ctx.lineTo(tproj.x, tproj.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  const prevT = Math.max(0, p - 0.03);
  const prevStage = quadBezierPoint(p0Stage, p1Stage, p2Stage, prevT);
  const prevProj = project3D(prevStage.x, prevStage.y, isShot ? Math.sin(prevT * Math.PI) * 28 : 0, camera);
  const projAngle =
    Math.hypot(headProj.x - prevProj.x, headProj.y - prevProj.y) > 0.5
      ? Math.atan2(headProj.y - prevProj.y, headProj.x - prevProj.x)
      : quadBezierAngle(p0Stage, p1Stage, p2Stage, p);

  drawArrowhead(ctx, headProj.x, headProj.y, projAngle, (isShot ? 22 : 18) * headProj.scale, strokeColor);

  // Moving ball riding the trajectory
  drawBall(ctx, headStage.x, headStage.y, camera, theme, headZ);
  ctx.restore();
}

export function drawRunVector(
  ctx: AnyCtx,
  fromNorm: { x: number; y: number },
  toNorm: { x: number; y: number },
  rawProgress: number,
  camera: Camera3D,
  theme: BrandTheme,
  tintOverride?: string
): void {
  const p = easePassQuad(clamp01(rawProgress));
  if (p <= 0.01) return;

  const p0 = pitchNormalizedToStage(fromNorm.x, fromNorm.y);
  const p2 = pitchNormalizedToStage(toNorm.x, toNorm.y);
  const cur = {
    x: p0.x + (p2.x - p0.x) * p,
    y: p0.y + (p2.y - p0.y) * p,
  };

  const s0 = project3D(p0.x, p0.y, 0, camera);
  const s1 = project3D(cur.x, cur.y, 0, camera);
  const color = tintOverride ?? theme.accentSecondary;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.5;
  ctx.setLineDash([10, 9]);
  ctx.beginPath();
  ctx.moveTo(s0.x, s0.y);
  ctx.lineTo(s1.x, s1.y);
  ctx.stroke();
  ctx.setLineDash([]);

  const angle = Math.atan2(s1.y - s0.y, s1.x - s0.x);
  drawArrowhead(ctx, s1.x, s1.y, angle, 15 * s1.scale, color);
  ctx.restore();
}

export function drawVisionCone(
  ctx: AnyCtx,
  originNorm: { x: number; y: number },
  angleDeg: number,
  spreadDeg: number,
  lengthNorm: number,
  rawProgress: number,
  camera: Camera3D,
  theme: BrandTheme
): void {
  const p = easeOutQuad(clamp01(rawProgress));
  if (p <= 0.01) return;

  const origin = pitchNormalizedToStage(originNorm.x, originNorm.y);
  const radius = lengthNorm * SAFE_ZONES.pitchHeight * p;
  const radCenter = (angleDeg * Math.PI) / 180;
  const halfSpread = ((spreadDeg * 0.5) * Math.PI) / 180;

  const originProj = project3D(origin.x, origin.y, 0, camera);
  const tipX = origin.x + Math.cos(radCenter) * radius;
  const tipY = origin.y + Math.sin(radCenter) * radius;
  const tipProj = project3D(tipX, tipY, 0, camera);

  const [r, g, b] = theme.accentRgb;
  const grad = ctx.createLinearGradient(originProj.x, originProj.y, tipProj.x, tipProj.y);
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.44)`);
  grad.addColorStop(0.65, `rgba(${r}, ${g}, ${b}, 0.16)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0.02)`);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(originProj.x, originProj.y);
  const arcSteps = 18;
  for (let i = 0; i <= arcSteps; i++) {
    const a = radCenter - halfSpread + ((halfSpread * 2) * i) / arcSteps;
    const ax = origin.x + Math.cos(a) * radius;
    const ay = origin.y + Math.sin(a) * radius;
    const ap = project3D(ax, ay, 0, camera);
    ctx.lineTo(ap.x, ap.y);
  }
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.52)`;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

export function drawRadarPulse(
  ctx: AnyCtx,
  normX: number,
  normY: number,
  elapsedMs: number,
  camera: Camera3D,
  theme: BrandTheme
): void {
  const stage = pitchNormalizedToStage(normX, normY);
  const proj = project3D(stage.x, stage.y, 0, camera);
  const baseRadius = 30 * proj.scale;
  const cycleMs = 900;
  const [r, g, b] = theme.accentRgb;

  ctx.save();
  // Dual staggered rings (350ms stagger), radius 1.0r -> 2.2r, opacity 0.75 -> 0
  for (const offsetMs of [0, 350]) {
    const t = elapsedMs - offsetMs;
    if (t < 0) continue;
    const phase = (t % cycleMs) / cycleMs;
    const eased = easeOutQuad(phase);
    const radius = baseRadius * (1.0 + 1.2 * eased);
    const alpha = 0.75 * (1 - eased);
    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 3.5 * proj.scale;
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawCalloutBadge(
  ctx: AnyCtx,
  xNorm: number,
  yNorm: number,
  text: string,
  emoji: string | undefined,
  tone: 'accent' | 'danger' | 'neutral' | undefined,
  elapsedMs: number,
  totalEventMs: number,
  camera: Camera3D,
  theme: BrandTheme
): void {
  const enterMs = 260;
  const exitMs = 220;
  let scale = 1;
  let alpha = 1;
  let offsetY = 0;

  if (elapsedMs < enterMs) {
    const p = easeSpringCallout(elapsedMs / enterMs);
    scale = 0.82 + 0.18 * p;
    alpha = clamp01(elapsedMs / (enterMs * 0.65));
    offsetY = 8 * (1 - clamp01(p));
  } else if (totalEventMs - elapsedMs < exitMs) {
    const exitP = clamp01((totalEventMs - elapsedMs) / exitMs);
    alpha = 1 - easeInQuad(1 - exitP);
  }

  if (alpha <= 0.01) return;

  const isMaydan = isMaydanGoldTheme(theme.id);
  const stage = pitchNormalizedToStage(xNorm, yNorm);
  const proj = project3D(stage.x, stage.y, 0, camera);
  const cleanedText = /[\u0600-\u06FF]/.test(text) ? ensureArabicCanvasLabel(text) : text;
  const rawLabel = emoji ? `${cleanCalloutParts(cleanedText, emoji)}` : cleanedText;
  const label = formatRtlCanvasText(rawLabel);

  ctx.save();
  const calloutFont = makeFont(700, 26);
  ctx.font = calloutFont;
  applyCanvasTextDirection(ctx, label);
  const padX = 24;
  const maxContentW = 336;
  const wrappedLines = computeWrappedLines(ctx, rawLabel, calloutFont, maxContentW).slice(0, 2);
  const displayLines =
    wrappedLines.length > 0 ? wrappedLines.map((l) => formatRtlCanvasText(l.plainText)) : [label];
  const widestLineW = Math.max(
    ...displayLines.map((ln) => {
      applyCanvasTextDirection(ctx, ln);
      return ctx.measureText(ln).width;
    })
  );
  const boxW = Math.min(392, Math.max(116, widestLineW + padX * 2));
  const lineStep = 34;
  const boxH = displayLines.length === 1 ? 48 : displayLines.length * lineStep + 18;

  // Clamp callout cleanly inside safe horizontal bounds so it never clips off 1080px stage
  const clampedX = Math.min(
    SAFE_ZONES.pitchRight - boxW * 0.5 + 16,
    Math.max(70 + boxW * 0.5, proj.x)
  );
  const clampedY = proj.y - (displayLines.length === 1 ? 52 : 62) + offsetY;

  ctx.translate(clampedX, clampedY);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;

  const bg =
    tone === 'danger'
      ? isMaydan
        ? '#F43F5E'
        : theme.danger
      : tone === 'neutral'
      ? isMaydan
        ? 'rgba(11, 14, 20, 0.88)'
        : '#1A201D'
      : theme.accent;
  const fg = tone === 'neutral' ? (isMaydan ? '#F8FAFC' : theme.textPrimary) : '#090B10';

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(-boxW * 0.5, -boxH * 0.5, boxW, boxH, 14);
  ctx.fill();

  if (tone === 'neutral') {
    ctx.strokeStyle = isMaydan ? 'rgba(234, 179, 8, 0.4)' : theme.pitchLine3D;
    ctx.lineWidth = isMaydan ? 1.5 : 2;
    ctx.stroke();
  }

  ctx.fillStyle = fg;
  ctx.font = calloutFont;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const startLineY = -((displayLines.length - 1) * lineStep) * 0.5 + 2;
  for (let i = 0; i < displayLines.length; i++) {
    const ln = displayLines[i]!;
    applyCanvasTextDirection(ctx, ln);
    ctx.fillText(ln, 0, startLineY + i * lineStep);
  }
  ctx.restore();
}

function cleanCalloutParts(text: string, emoji: string): string {
  const clean = text.replace(/\{\{|\}\}/g, '').trim();
  return `${clean} ${emoji}`.trim();
}

export function drawPlayerTokens(
  ctx: AnyCtx,
  players: PlayerToken[],
  camera: Camera3D,
  theme: BrandTheme,
  extrusionFactor: number,
  selectedPlayerId?: string
): void {
  const isMaydan = isMaydanGoldTheme(theme.id);

  // Depth-sort tokens back-to-front when tilted in 3D
  const projected = players.map((pl) => {
    const stage = pitchNormalizedToStage(pl.x, pl.y);
    const ground = project3D(stage.x, stage.y, 0, camera);
    const pinHeight = 32 * clamp01(extrusionFactor);
    const top = project3D(stage.x, stage.y, pinHeight, camera);
    return { pl, ground, top, pinHeight };
  });

  projected.sort((a, b) => a.ground.depth - b.ground.depth);

  for (const { pl, ground, top, pinHeight } of projected) {
    const isHero =
      pl.team === 'home' &&
      (Boolean(pl.highlight) || String(pl.number) === '10');
    const radius = (isHero || pl.highlight ? 31 : 27) * top.scale;

    ctx.save();

    // Soft drop shadow oval under player (zero shadowBlur)
    ctx.fillStyle = isMaydan ? 'rgba(0, 0, 0, 0.52)' : 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(
      ground.x,
      ground.y + 4.5 * ground.scale,
      radius * 0.96,
      radius * (pinHeight > 2 ? 0.52 : 0.92),
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // 3D standing pin stem during 3D intro tilt
    if (pinHeight > 1.5) {
      ctx.strokeStyle =
        pl.team === 'home'
          ? isMaydan
            ? '#FACC15'
            : theme.accent
          : theme.opponentStroke;
      ctx.lineWidth = 4 * ground.scale;
      ctx.beginPath();
      ctx.moveTo(ground.x, ground.y);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();
    }

    // Highlight / selection halo
    if (isMaydan) {
      if (pl.team === 'home' && isHero) {
        // Subtle golden outer glow on the focal hero (#10)
        const glowRadius = radius * 1.9;
        const glowGrad = ctx.createRadialGradient(
          top.x,
          top.y,
          radius * 0.72,
          top.x,
          top.y,
          glowRadius
        );
        glowGrad.addColorStop(0, 'rgba(250, 204, 21, 0.36)');
        glowGrad.addColorStop(0.55, 'rgba(250, 204, 21, 0.13)');
        glowGrad.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.arc(top.x, top.y, glowRadius, 0, Math.PI * 2);
        ctx.fill();
      }
      if (pl.id === selectedPlayerId) {
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 3 * top.scale;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(top.x, top.y, radius + 7 * top.scale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (isHero) {
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.5)';
        ctx.lineWidth = 2.5 * top.scale;
        ctx.beginPath();
        ctx.arc(top.x, top.y, radius + 6 * top.scale, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (isHero || pl.highlight || pl.id === selectedPlayerId) {
      ctx.strokeStyle = pl.id === selectedPlayerId ? '#FFFFFF' : theme.accent;
      ctx.lineWidth = 3 * top.scale;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(top.x, top.y, radius + 7 * top.scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (isMaydan) {
      if (pl.team === 'home') {
        // Our team: SOLID Royal Gold (#FACC15) with bold Obsidian Black numbers (#060709)
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(top.x, top.y, radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#060709';
      } else {
        // Opponents: Dark #11151C fill with crisp #94A3B8 border and pure white numbers
        ctx.fillStyle = '#11151C';
        ctx.beginPath();
        ctx.arc(top.x, top.y, radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 4 * top.scale;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
      }
    } else {
      // Classic TACTIX Lime / Standard Theme Tokens
      if (pl.team === 'home') {
        ctx.fillStyle = theme.accent;
        ctx.beginPath();
        ctx.arc(top.x, top.y, radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = theme.opponentFill;
        ctx.beginPath();
        ctx.arc(top.x, top.y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = theme.opponentStroke;
        ctx.lineWidth = 4 * top.scale;
        ctx.stroke();
      }
      ctx.fillStyle = pl.team === 'home' ? '#0B0D0C' : theme.textPrimary;
    }

    // Automatic role-based jersey number (1–11, never blank, never letters)
    const displayNum = resolveStandardPositionNumber({
      label: pl.number !== undefined && pl.number !== null ? String(pl.number) : '',
      id: pl.id,
      role: pl.role,
      x: pl.x,
      y: pl.y,
      team: pl.team === 'home' ? 'gold' : 'opponent',
    });
    ctx.font = makeFont(900, Math.round(25 * top.scale));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayNum, top.x, top.y + 1.5 * top.scale);

    // Clean jersey number only — no position letters on the pitch

    ctx.restore();
  }
}

export function drawTacticalEvents(
  ctx: AnyCtx,
  events: TacticalEvent[],
  sceneProgress: number,
  sceneDurationMs: number,
  camera: Camera3D,
  theme: BrandTheme,
  tintOverride?: string
): void {
  // Pass 1: Vision cones & runs beneath arrows
  for (const ev of events) {
    if (sceneProgress < ev.startRatio) continue;
    const span = Math.max(0.01, ev.endRatio - ev.startRatio);
    const rawLocal = clamp01((sceneProgress - ev.startRatio) / span);
    const localProgress = ev.startRatio === 0 ? Math.max(0.1, rawLocal) : rawLocal;
    const eventElapsedMs = (sceneProgress - ev.startRatio) * sceneDurationMs;

    if (ev.type === 'vision_cone') {
      drawVisionCone(
        ctx,
        ev.origin,
        ev.angleDeg,
        ev.spreadDeg,
        ev.length,
        localProgress,
        camera,
        theme
      );
    } else if (ev.type === 'run') {
      drawRunVector(ctx, ev.from, ev.to, localProgress, camera, theme, tintOverride);
    } else if (ev.type === 'pulse' && sceneProgress <= ev.endRatio) {
      drawRadarPulse(ctx, ev.x, ev.y, Math.max(140, eventElapsedMs), camera, theme);
    }
  }

  // Pass 2: Passes & R2 Shots
  for (const ev of events) {
    if (sceneProgress < ev.startRatio) continue;
    const span = Math.max(0.01, ev.endRatio - ev.startRatio);
    const rawLocal = clamp01((sceneProgress - ev.startRatio) / span);
    const localProgress = ev.startRatio === 0 ? Math.max(0.12, rawLocal) : rawLocal;
    if (ev.type === 'pass') {
      drawBezierTrajectory(
        ctx,
        ev.from,
        ev.to,
        ev.curveOffset,
        localProgress,
        false,
        undefined,
        camera,
        theme,
        tintOverride
      );
    } else if (ev.type === 'shot') {
      drawBezierTrajectory(
        ctx,
        ev.from,
        ev.to,
        ev.curveOffset,
        localProgress,
        true,
        ev.targetCorner,
        camera,
        theme,
        tintOverride
      );
    }
  }

  // Pass 3: Callout badges on top
  for (const ev of events) {
    if (ev.type !== 'callout') continue;
    if (sceneProgress < ev.startRatio || sceneProgress > ev.endRatio) continue;
    const eventElapsedMs = (sceneProgress - ev.startRatio) * sceneDurationMs;
    const totalEventMs = Math.max(300, (ev.endRatio - ev.startRatio) * sceneDurationMs);
    drawCalloutBadge(
      ctx,
      ev.x,
      ev.y,
      ev.text,
      ev.emoji,
      ev.tone,
      eventElapsedMs,
      totalEventMs,
      camera,
      theme
    );
  }
}
