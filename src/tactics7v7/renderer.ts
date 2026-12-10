import { TacticCard } from './cards';
import {
  BallState,
  FloatingCallout,
  PlayerTokenState,
  TacticalArrow,
  TacticalLine,
  TacticsFrameState,
} from './timeline';

export const CANVAS_WIDTH = 1080;
export const CANVAS_HEIGHT = 1920;

export const PITCH_W = 680;
export const PITCH_H = 960;
export const PITCH_X = (CANVAS_WIDTH - PITCH_W) / 2; // 200px left & right clear margins
export const PITCH_Y = 605; // Centered inside 590px - 1580px tactical zone
export const PITCH_CX = PITCH_X + PITCH_W / 2; // 540
export const PITCH_CY = PITCH_Y + PITCH_H / 2; // 1085

const FOCAL_LENGTH = 1380;

export interface RenderOptions {
  handle: string;
  showSafeZones: boolean;
  isExporting: boolean;
}

interface ProjectedPoint {
  x: number;
  y: number;
  scale: number;
}

function projectPitchPoint(
  u: number,
  v: number,
  tiltDeg: number,
  panU: number,
  heightAbovePitchPx = 0
): ProjectedPoint {
  const px = (u - 0.5 + panU) * PITCH_W;
  const py = (v - 0.5) * PITCH_H;

  if (tiltDeg <= 0.02 && heightAbovePitchPx === 0) {
    return {
      x: PITCH_CX + px,
      y: PITCH_CY + py,
      scale: 1,
    };
  }

  const theta = (tiltDeg * Math.PI) / 180;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  // Tilted pitch plane: top edge (py < 0) goes back into +z; positive height lifts up along pitch normal
  const yWorld = py * cosT - heightAbovePitchPx * sinT;
  const zWorld = -py * sinT - heightAbovePitchPx * cosT;
  const persp = FOCAL_LENGTH / Math.max(240, FOCAL_LENGTH + zWorld);

  return {
    x: PITCH_CX + px * persp,
    y: PITCH_CY + yWorld * persp,
    scale: persp,
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawBackground(ctx: CanvasRenderingContext2D, frame: TacticsFrameState): void {
  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Subtle architectural micro-dot grid (#1A1A20, 32px spacing)
  ctx.fillStyle = '#1A1A20';
  const spacing = 32;
  for (let gx = 16; gx < CANVAS_WIDTH; gx += spacing) {
    for (let gy = 16; gy < CANVAS_HEIGHT; gy += spacing) {
      ctx.fillRect(gx - 1, gy - 1, 2.2, 2.2);
    }
  }

  // Subtle ambient obsidian-gold spotlight behind pitch
  const ambient = ctx.createRadialGradient(PITCH_CX, PITCH_CY, 60, PITCH_CX, PITCH_CY, 760);
  ambient.addColorStop(0, 'rgba(229, 193, 88, 0.065)');
  ambient.addColorStop(0.55, 'rgba(229, 193, 88, 0.02)');
  ambient.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = ambient;
  ctx.fillRect(0, 420, CANVAS_WIDTH, 1320);

  // Subtle top editorial vignette glow
  const topGlow = ctx.createRadialGradient(840, 290, 20, 840, 290, 520);
  topGlow.addColorStop(0, 'rgba(229, 193, 88, 0.055)');
  topGlow.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 120, CANVAS_WIDTH, 460);

  // 3D Floor reflection during tilted intro
  if (frame.tiltDeg > 1) {
    const tiltFactor = frame.tiltDeg / 52;
    const reflGrad = ctx.createRadialGradient(
      PITCH_CX,
      PITCH_CY + 250,
      40,
      PITCH_CX,
      PITCH_CY + 250,
      540
    );
    reflGrad.addColorStop(0, `rgba(229, 193, 88, ${0.14 * tiltFactor})`);
    reflGrad.addColorStop(0.5, `rgba(229, 193, 88, ${0.04 * tiltFactor})`);
    reflGrad.addColorStop(1, 'rgba(9, 9, 11, 0)');
    ctx.fillStyle = reflGrad;
    ctx.fillRect(40, PITCH_Y - 80, 1000, 1160);
  }
}

function wrapArabicLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const full = words.join(' ');
  if (ctx.measureText(full).width <= maxWidth) return [full];

  // Balance 2-line split so the second line avoids awkward 1-word widows
  let bestSplit = -1;
  let bestDiff = Infinity;
  for (let split = 1; split < words.length; split++) {
    const l1 = words.slice(0, split).join(' ');
    const l2 = words.slice(split).join(' ');
    const w1 = ctx.measureText(l1).width;
    const w2 = ctx.measureText(l2).width;
    if (w1 <= maxWidth && w2 <= maxWidth) {
      const diff = Math.abs(w1 - w2);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestSplit = split;
      }
    }
  }
  if (bestSplit !== -1) {
    return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
  }

  const lines: string[] = [];
  let current = words[0] ?? '';
  for (let i = 1; i < words.length; i++) {
    const word = words[i] ?? '';
    const candidate = `${current} ${word}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  lines.push(current);
  return lines.slice(0, 2);
}

function drawEditorialHeader(
  ctx: CanvasRenderingContext2D,
  card: TacticCard,
  timeSec: number
): void {
  const rightAnchor = CANVAS_WIDTH - 80; // 1000px (80px right margin)
  const maxContentW = rightAnchor - 80; // 920px safe width

  // Subtle crisp card entry reveal without ever hiding the headline at exact jump boundaries
  const phaseAge = Math.max(0, timeSec - card.startSec);
  const reveal = Math.min(1, phaseAge / 0.15);
  const entryAlpha = 0.88 + 0.12 * reveal;
  const entrySlideY = (1 - reveal) * 6;

  ctx.save();
  ctx.globalAlpha = entryAlpha;
  ctx.translate(0, entrySlideY);

  // 1. Pill Badge + Category Label row (Y: 184 - 230)
  const rowY = 184;
  ctx.textBaseline = 'middle';

  if (card.badge) {
    const pillW = 74;
    const pillH = 44;
    const pillX = rightAnchor - pillW;
    ctx.fillStyle = '#E5C158';
    drawRoundedRectPath(ctx, pillX, rowY, pillW, pillH, 10);
    ctx.fill();

    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.font = '800 26px "Montserrat", sans-serif';
    ctx.fillStyle = '#09090B';
    ctx.fillText(card.badge, pillX + pillW / 2, rowY + pillH / 2 + 1);

    // Category label immediately to the left of the gold badge
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.font = '800 32px "Cairo", sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(card.category, pillX - 18, rowY + pillH / 2 + 1);
  } else {
    // Intro pill
    const pillW = 148;
    const pillH = 42;
    const pillX = rightAnchor - pillW;
    ctx.fillStyle = '#141418';
    drawRoundedRectPath(ctx, pillX, rowY, pillW, pillH, 10);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#E5C158';
    ctx.stroke();

    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.font = '800 20px "Montserrat", sans-serif';
    ctx.fillStyle = '#F3D98B';
    ctx.fillText('7v7 TACTICS', pillX + pillW / 2, rowY + pillH / 2 + 1);

    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.font = '800 30px "Cairo", sans-serif';
    ctx.fillStyle = '#D4D4D8';
    ctx.fillText(card.category, pillX - 18, rowY + pillH / 2 + 1);
  }

  // 2. Main Headline (88px Cairo ExtraBold, split white + gold)
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';

  const whiteText = card.headlineWhite.trim();
  const goldText = card.headlineGold.trim();

  const firstText = card.goldFirst ? goldText : whiteText;
  const firstColor = card.goldFirst ? '#E5C158' : '#FFFFFF';
  const secondText = card.goldFirst ? whiteText : goldText;
  const secondColor = card.goldFirst ? '#FFFFFF' : '#E5C158';

  let headlineFontSize = 88;
  ctx.font = `900 ${headlineFontSize}px "Cairo", sans-serif`;
  const firstW = ctx.measureText(firstText).width;
  const secondW = ctx.measureText(secondText).width;
  const gapW = firstText && secondText ? 22 : 0;

  let subtitleStartY = 428;

  if (firstW + gapW + secondW <= maxContentW) {
    // Clean single-line split headline (right-to-left)
    const headlineY = 332;
    if (firstText) {
      ctx.fillStyle = firstColor;
      ctx.fillText(firstText, rightAnchor, headlineY);
    }
    if (secondText) {
      ctx.fillStyle = secondColor;
      ctx.fillText(secondText, rightAnchor - firstW - gapW, headlineY);
    }
    subtitleStartY = 414;
  } else {
    // 2-line split headline: scale down slightly only if an individual line exceeds maxContentW
    const maxSingle = Math.max(firstW, secondW);
    if (maxSingle > maxContentW) {
      headlineFontSize = Math.max(62, Math.floor((headlineFontSize * maxContentW) / maxSingle));
      ctx.font = `900 ${headlineFontSize}px "Cairo", sans-serif`;
    }
    const line1Y = 316;
    const line2Y = line1Y + Math.round(headlineFontSize * 1.06);
    if (firstText) {
      ctx.fillStyle = firstColor;
      ctx.fillText(firstText, rightAnchor, line1Y);
    }
    if (secondText) {
      ctx.fillStyle = secondColor;
      ctx.fillText(secondText, rightAnchor, line2Y);
    }
    subtitleStartY = line2Y + 62;
  }

  // 3. Supporting 1-2 line subtitle (40px Cairo SemiBold in #D4D4D8)
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '600 40px "Cairo", sans-serif';
  ctx.fillStyle = '#D4D4D8';

  const subLines = wrapArabicLines(ctx, card.subtitle, maxContentW);
  const subLineHeight = 52;
  for (let i = 0; i < subLines.length; i++) {
    const line = subLines[i] ?? '';
    const y = Math.min(548, subtitleStartY + i * subLineHeight);
    ctx.fillText(line, rightAnchor, y);
  }

  ctx.restore();
}

function drawPitchSurfaceAndLines(ctx: CanvasRenderingContext2D, frame: TacticsFrameState): void {
  const { tiltDeg, pitchPanU } = frame;
  const p = (u: number, v: number, z = 0) => projectPitchPoint(u, v, tiltDeg, pitchPanU, z);

  // Pitch base polygon (4 corners with slight 16px apron around field lines)
  const padU = 0.025;
  const padV = 0.02;
  const cTL = p(-padU, -padV);
  const cTR = p(1 + padU, -padV);
  const cBR = p(1 + padU, 1 + padV);
  const cBL = p(-padU, 1 + padV);

  // Subtle pitch elevation thickness when tilted in 3D intro
  if (tiltDeg > 1) {
    const thickness = Math.min(18, (tiltDeg / 52) * 18);
    ctx.fillStyle = '#18181F';
    ctx.beginPath();
    ctx.moveTo(cBL.x, cBL.y);
    ctx.lineTo(cBR.x, cBR.y);
    ctx.lineTo(cBR.x, cBR.y + thickness);
    ctx.lineTo(cBL.x, cBL.y + thickness);
    ctx.closePath();
    ctx.fill();
  }

  // Matte pitch turf surface
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cTL.x, cTL.y);
  ctx.lineTo(cTR.x, cTR.y);
  ctx.lineTo(cBR.x, cBR.y);
  ctx.lineTo(cBL.x, cBL.y);
  ctx.closePath();
  const turfGrad = ctx.createLinearGradient(0, cTL.y, 0, cBR.y);
  turfGrad.addColorStop(0, '#0D0D11');
  turfGrad.addColorStop(0.5, '#111116');
  turfGrad.addColorStop(1, '#0D0D11');
  ctx.fillStyle = turfGrad;
  ctx.fill();
  ctx.clip();

  // Subtle horizontal mowing stripes inside pitch
  const stripeCount = 8;
  for (let i = 0; i < stripeCount; i += 2) {
    const v0 = i / stripeCount;
    const v1 = (i + 1) / stripeCount;
    const sTL = p(0, v0);
    const sTR = p(1, v0);
    const sBR = p(1, v1);
    const sBL = p(0, v1);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.015)';
    ctx.beginPath();
    ctx.moveTo(sTL.x, sTL.y);
    ctx.lineTo(sTR.x, sTR.y);
    ctx.lineTo(sBR.x, sBR.y);
    ctx.lineTo(sBL.x, sBL.y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Subtle pitch outer border frame
  ctx.strokeStyle = tiltDeg > 1 ? 'rgba(229, 193, 88, 0.35)' : 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cTL.x, cTL.y);
  ctx.lineTo(cTR.x, cTR.y);
  ctx.lineTo(cBR.x, cBR.y);
  ctx.lineTo(cBL.x, cBL.y);
  ctx.closePath();
  ctx.stroke();

  // Standard 7v7 chalk-white/muted-silver field lines (rgba(255,255,255,0.22))
  const drawSegment = (u1: number, v1: number, u2: number, v2: number) => {
    const a = p(u1, v1);
    const b = p(u2, v2);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };

  const drawPolygonLines = (coords: Array<[number, number]>) => {
    ctx.beginPath();
    coords.forEach(([u, v], i) => {
      const pt = p(u, v);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
    ctx.stroke();
  };

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2.6;

  // Touchlines & Goal lines
  drawPolygonLines([
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ]);

  // Halfway line
  drawSegment(0, 0.5, 1, 0.5);

  // Center circle (sampled polygon so perspective foreshortens smoothly)
  const rU = 0.145;
  const rV = rU * (PITCH_W / PITCH_H);
  ctx.beginPath();
  const segs = 40;
  for (let i = 0; i <= segs; i++) {
    const ang = (i / segs) * Math.PI * 2;
    const pt = p(0.5 + Math.cos(ang) * rU, 0.5 + Math.sin(ang) * rV);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();

  // Center spot
  const cSpot = p(0.5, 0.5);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.beginPath();
  ctx.arc(cSpot.x, cSpot.y, 4.5 * cSpot.scale, 0, Math.PI * 2);
  ctx.fill();

  // Top & Bottom Penalty Areas (7v7 balanced proportions)
  drawPolygonLines([
    [0.24, 0],
    [0.76, 0],
    [0.76, 0.175],
    [0.24, 0.175],
  ]);
  drawPolygonLines([
    [0.24, 1],
    [0.76, 1],
    [0.76, 0.825],
    [0.24, 0.825],
  ]);

  // Top & Bottom 6-yard / Goal Boxes
  drawPolygonLines([
    [0.37, 0],
    [0.63, 0],
    [0.63, 0.062],
    [0.37, 0.062],
  ]);
  drawPolygonLines([
    [0.37, 1],
    [0.63, 1],
    [0.63, 0.938],
    [0.37, 0.938],
  ]);

  // Penalty spots
  for (const pv of [0.125, 0.875]) {
    const sp = p(0.5, pv);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 4 * sp.scale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Penalty arcs
  ctx.beginPath();
  for (let i = 0; i <= 18; i++) {
    const ang = (0.18 + (i / 18) * 0.64) * Math.PI;
    const pt = p(0.5 + Math.cos(ang) * 0.11, 0.125 + Math.sin(ang) * 0.08);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();

  ctx.beginPath();
  for (let i = 0; i <= 18; i++) {
    const ang = (1.18 + (i / 18) * 0.64) * Math.PI;
    const pt = p(0.5 + Math.cos(ang) * 0.11, 0.875 + Math.sin(ang) * 0.08);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();

  // Goals (with glowing golden 3D extruded goalposts during intro tilt!)
  const goalHeightPx = tiltDeg > 0.5 ? Math.min(54, (tiltDeg / 52) * 54) : 0;
  const drawGoal = (goalV: number, netDir: number) => {
    const postL = p(0.41, goalV, 0);
    const postR = p(0.59, goalV, 0);
    const netL = p(0.41, goalV + netDir * 0.024, 0);
    const netR = p(0.59, goalV + netDir * 0.024, 0);

    // Flat top-down net frame
    ctx.strokeStyle = tiltDeg > 1 ? 'rgba(229, 193, 88, 0.45)' : 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(postL.x, postL.y);
    ctx.lineTo(netL.x, netL.y);
    ctx.lineTo(netR.x, netR.y);
    ctx.lineTo(postR.x, postR.y);
    ctx.stroke();

    // Extruded golden 3D goalposts during intro tilt
    if (goalHeightPx > 1) {
      const topL = p(0.41, goalV, goalHeightPx);
      const topR = p(0.59, goalV, goalHeightPx);
      ctx.save();
      ctx.strokeStyle = '#E5C158';
      ctx.lineWidth = 4.2;
      ctx.shadowColor = 'rgba(229, 193, 88, 0.75)';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(postL.x, postL.y);
      ctx.lineTo(topL.x, topL.y);
      ctx.lineTo(topR.x, topR.y);
      ctx.lineTo(postR.x, postR.y);
      ctx.stroke();

      // Subtle vertical net mesh strings
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(243, 217, 139, 0.28)';
      ctx.lineWidth = 1.2;
      for (let s = 1; s < 6; s++) {
        const uu = 0.41 + (s / 6) * 0.18;
        const bPt = p(uu, goalV, 0);
        const tPt = p(uu, goalV, goalHeightPx);
        ctx.beginPath();
        ctx.moveTo(bPt.x, bPt.y);
        ctx.lineTo(tPt.x, tPt.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  drawGoal(0, -1);
  drawGoal(1, 1);

  // Card 05 Goal celebration golden burst around top goal
  if (frame.goalFlashOpacity > 0.01) {
    const gCenter = p(0.46, 0.02);
    const burst = ctx.createRadialGradient(gCenter.x, gCenter.y, 8, gCenter.x, gCenter.y, 240);
    burst.addColorStop(0, `rgba(243, 217, 139, ${0.75 * frame.goalFlashOpacity})`);
    burst.addColorStop(0.4, `rgba(229, 193, 88, ${0.35 * frame.goalFlashOpacity})`);
    burst.addColorStop(1, 'rgba(229, 193, 88, 0)');
    ctx.fillStyle = burst;
    ctx.fillRect(PITCH_X - 40, PITCH_Y - 120, PITCH_W + 80, 420);
  }
}

function drawTacticalLayers(ctx: CanvasRenderingContext2D, frame: TacticsFrameState): void {
  const { tiltDeg, pitchPanU, timeSec } = frame;
  const p = (u: number, v: number, z = 0) => projectPitchPoint(u, v, tiltDeg, pitchPanU, z);

  // 1. Passing triangles / Polygons
  for (const poly of frame.polygons) {
    if (poly.points.length < 3) continue;
    ctx.save();
    ctx.beginPath();
    poly.points.forEach((pt, idx) => {
      const sp = p(pt.u, pt.v);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    ctx.closePath();
    ctx.fillStyle =
      poly.color === 'gold'
        ? `rgba(229, 193, 88, ${poly.fillOpacity})`
        : `rgba(239, 68, 68, ${poly.fillOpacity})`;
    ctx.fill();
    ctx.strokeStyle =
      poly.color === 'gold'
        ? `rgba(243, 217, 139, ${poly.strokeOpacity})`
        : `rgba(239, 68, 68, ${poly.strokeOpacity})`;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([8, 8]);
    ctx.lineDashOffset = -timeSec * 36;
    ctx.stroke();
    ctx.restore();
  }

  // 2. Crimson Chaos Zones
  for (const zone of frame.crimsonZones) {
    const center = p(zone.u, zone.v);
    const radiusPx = zone.radiusNorm * PITCH_W * center.scale;
    const pulse = 1 + Math.sin(zone.pulsePhase) * 0.045;
    ctx.save();
    const glow = ctx.createRadialGradient(
      center.x,
      center.y,
      radiusPx * 0.25,
      center.x,
      center.y,
      radiusPx * pulse
    );
    glow.addColorStop(0, `rgba(239, 68, 68, ${0.14 * zone.opacity})`);
    glow.addColorStop(0.75, `rgba(239, 68, 68, ${0.22 * zone.opacity})`);
    glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(center.x, center.y, radiusPx * pulse * 1.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(239, 68, 68, ${0.88 * zone.opacity})`;
    ctx.lineWidth = 3.5;
    ctx.setLineDash([12, 8]);
    ctx.lineDashOffset = -timeSec * 28;
    ctx.beginPath();
    ctx.arc(center.x, center.y, radiusPx * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Tactical Lines & Elastic Safety Bar
  for (const line of frame.lines) {
    if (line.progress <= 0.01) continue;
    const a = p(line.from.u, line.from.v);
    const b = p(line.to.u, line.to.v);
    const endX = a.x + (b.x - a.x) * line.progress;
    const endY = a.y + (b.y - a.y) * line.progress;

    ctx.save();
    ctx.globalAlpha = line.opacity;
    ctx.lineWidth = line.width;
    ctx.lineCap = 'round';

    if (line.color === 'safety') {
      const grad = ctx.createLinearGradient(a.x, a.y, endX, endY);
      grad.addColorStop(0, '#E5C158');
      grad.addColorStop(0.5, '#EF4444');
      grad.addColorStop(1, '#E5C158');
      ctx.strokeStyle = grad;
      ctx.shadowColor = 'rgba(239, 68, 68, 0.7)';
      ctx.shadowBlur = line.pulse ? 14 + Math.sin(timeSec * 8) * 5 : 12;
    } else if (line.color === 'crimson') {
      ctx.strokeStyle = '#EF4444';
      ctx.shadowColor = 'rgba(239, 68, 68, 0.65)';
      ctx.shadowBlur = 10;
    } else {
      ctx.strokeStyle = '#E5C158';
      ctx.shadowColor = 'rgba(229, 193, 88, 0.45)';
      ctx.shadowBlur = 8;
    }

    if (line.dashed) {
      ctx.setLineDash([12, 9]);
      ctx.lineDashOffset = -timeSec * 40;
    }

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Golden Hexagonal Shield in front of CDM (Card 04)
  if (frame.hexShield && frame.hexShield.opacity > 0.01) {
    const c = p(frame.hexShield.u, frame.hexShield.v);
    const rad = 44 * frame.hexShield.scale * c.scale;
    ctx.save();
    ctx.globalAlpha = frame.hexShield.opacity;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3 - Math.PI / 6;
      const hx = c.x + Math.cos(ang) * rad;
      const hy = c.y + Math.sin(ang) * rad * 0.72;
      if (i === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(229, 193, 88, 0.16)';
    ctx.fill();
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = '#F3D98B';
    ctx.shadowColor = 'rgba(229, 193, 88, 0.75)';
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.restore();
  }

  // 5. Progressive Tactical Arrows (straight or quadratic curved)
  for (const arrow of frame.arrows) {
    if (arrow.progress <= 0.01 || arrow.points.length < 2) continue;
    drawProgressiveArrow(ctx, arrow, p, timeSec);
  }
}

function drawProgressiveArrow(
  ctx: CanvasRenderingContext2D,
  arrow: TacticalArrow,
  p: (u: number, v: number) => ProjectedPoint,
  timeSec: number
): void {
  const screenPts = arrow.points.map((pt) => p(pt.u, pt.v));
  const sampled: Array<{ x: number; y: number }> = [];
  const steps = 36;

  if (screenPts.length === 2) {
    const p0 = screenPts[0];
    const p1 = screenPts[1];
    if (p0 && p1) {
      for (let i = 0; i <= steps; i++) {
        const s = (i / steps) * arrow.progress;
        sampled.push({ x: p0.x + (p1.x - p0.x) * s, y: p0.y + (p1.y - p0.y) * s });
      }
    }
  } else {
    const p0 = screenPts[0];
    const p1 = screenPts[1];
    const p2 = screenPts[2];
    if (p0 && p1 && p2) {
      for (let i = 0; i <= steps; i++) {
        const s = (i / steps) * arrow.progress;
        const mt = 1 - s;
        sampled.push({
          x: mt * mt * p0.x + 2 * mt * s * p1.x + s * s * p2.x,
          y: mt * mt * p0.y + 2 * mt * s * p1.y + s * s * p2.y,
        });
      }
    }
  }

  if (sampled.length < 2) return;

  ctx.save();
  ctx.globalAlpha = arrow.opacity;
  const strokeHex = arrow.color === 'crimson' ? '#EF4444' : '#E5C158';
  ctx.strokeStyle = strokeHex;
  ctx.fillStyle = strokeHex;
  ctx.lineWidth = arrow.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (arrow.glow) {
    ctx.shadowColor = arrow.color === 'crimson' ? 'rgba(239, 68, 68, 0.72)' : 'rgba(229, 193, 88, 0.72)';
    ctx.shadowBlur = 14;
  }

  if (arrow.dashed) {
    ctx.setLineDash([14, 10]);
    ctx.lineDashOffset = -timeSec * 46;
  }

  ctx.beginPath();
  sampled.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.stroke();

  // Sharp arrowhead at tip
  if (arrow.progress > 0.12) {
    const tip = sampled[sampled.length - 1];
    const prev = sampled[Math.max(0, sampled.length - 3)];
    if (tip && prev) {
      const angle = Math.atan2(tip.y - prev.y, tip.x - prev.x);
      const headLen = 19;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(tip.x + Math.cos(angle) * 5, tip.y + Math.sin(angle) * 5);
      ctx.lineTo(tip.x - headLen * Math.cos(angle - Math.PI / 6), tip.y - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(tip.x - headLen * Math.cos(angle + Math.PI / 6), tip.y - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawTokensAndBall(ctx: CanvasRenderingContext2D, frame: TacticsFrameState): void {
  const { tiltDeg, pitchPanU } = frame;
  const p = (u: number, v: number, z = 0) => projectPitchPoint(u, v, tiltDeg, pitchPanU, z);

  // Draw opponents first (subtle hollow dark rings)
  const opponents = frame.tokens.filter((t) => t.team === 'opponent');
  for (const opp of opponents) {
    if (opp.opacity <= 0.01) continue;
    const pt = p(opp.u, opp.v);
    const r = 23 * pt.scale * opp.scale;
    ctx.save();
    ctx.globalAlpha = opp.dimmed ? opp.opacity * 0.35 : opp.opacity;
    ctx.fillStyle = '#141418';
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 3 * pt.scale;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 4 * pt.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Draw our 7 gold tokens sorted top-to-bottom so lower pills never get occluded awkwardly
  const golds = frame.tokens
    .filter((t) => t.team === 'gold')
    .sort((a, b) => a.v - b.v);

  for (const tok of golds) {
    drawGoldToken(ctx, tok, p);
  }

  // Draw ball with trail
  drawBall(ctx, frame.ball, p);
}

function drawGoldToken(
  ctx: CanvasRenderingContext2D,
  tok: PlayerTokenState,
  p: (u: number, v: number, z?: number) => ProjectedPoint
): void {
  if (tok.opacity <= 0.01) return;
  const ground = p(tok.u, tok.v, 0);
  const cx = ground.x;
  const cy = ground.y + tok.dropOffsetPx * ground.scale;
  const sc = ground.scale * tok.scale;
  const r = 29 * sc;

  ctx.save();
  ctx.globalAlpha = tok.dimmed ? tok.opacity * 0.35 : tok.opacity;

  // Expanding golden ripple ring on intro landing
  if (tok.rippleProgress >= 0 && tok.rippleProgress < 1) {
    const ripR = r + tok.rippleProgress * 44 * sc;
    ctx.save();
    ctx.strokeStyle = `rgba(229, 193, 88, ${(1 - tok.rippleProgress) * 0.85})`;
    ctx.lineWidth = 3 * (1 - tok.rippleProgress * 0.5);
    ctx.beginPath();
    ctx.arc(ground.x, ground.y, ripR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Ground drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.beginPath();
  ctx.ellipse(ground.x, ground.y + r * 0.55, r * 0.92, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();

  // Optional golden spotlight halo
  if (tok.haloStrength > 0.02) {
    const haloGrad = ctx.createRadialGradient(cx, cy, r * 0.7, cx, cy, r * 2.15);
    haloGrad.addColorStop(0, `rgba(229, 193, 88, ${0.42 * tok.haloStrength})`);
    haloGrad.addColorStop(1, 'rgba(229, 193, 88, 0)');
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 2.15, 0, Math.PI * 2);
    ctx.fill();
  }

  // Optional crimson alert halo (Card 04 frozen LW)
  if (tok.crimsonHaloStrength > 0.02) {
    const cGrad = ctx.createRadialGradient(cx, cy, r * 0.8, cx, cy, r * 2.3);
    cGrad.addColorStop(0, `rgba(239, 68, 68, ${0.52 * tok.crimsonHaloStrength})`);
    cGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = cGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 2.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(239, 68, 68, ${0.9 * tok.crimsonHaloStrength})`;
    ctx.lineWidth = 3 * sc;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 9 * sc, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Matte obsidian 3D-shaded circular disc (#111114)
  const discGrad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.15, cx, cy, r);
  discGrad.addColorStop(0, '#27272E');
  discGrad.addColorStop(0.55, '#111114');
  discGrad.addColorStop(1, '#09090B');
  ctx.fillStyle = discGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Thick glowing #E5C158 outer ring
  ctx.save();
  ctx.shadowColor = 'rgba(229, 193, 88, 0.55)';
  ctx.shadowBlur = 12 * sc;
  ctx.lineWidth = 3.8 * sc;
  ctx.strokeStyle = tok.crimsonHaloStrength > 0.3 ? '#EF4444' : '#E5C158';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Crisp white centered jersey number (1, 4, 5, 6, 7, 11, 9)
  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(25 * sc)}px "Montserrat", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(String(tok.jersey), cx, cy + 1 * sc);

  // Compact uppercase English position pill anchored directly underneath (GK, LCB, RCB, CDM, LW, RW, ST)
  if (tok.role) {
    const pillFontPx = Math.max(10, Math.round(13.5 * sc));
    ctx.font = `700 ${pillFontPx}px "Montserrat", sans-serif`;
    const labelW = ctx.measureText(tok.role).width;
    const pillW = Math.max(38 * sc, labelW + 14 * sc);
    const pillH = 20 * sc;
    const pillX = cx - pillW / 2;
    const pillY = cy + r + 5 * sc;

    ctx.fillStyle = '#09090B';
    drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 6 * sc);
    ctx.fill();

    ctx.lineWidth = 1.4 * sc;
    ctx.strokeStyle = tok.crimsonHaloStrength > 0.3 ? '#EF4444' : '#E5C158';
    ctx.stroke();

    ctx.fillStyle = '#F3D98B';
    ctx.fillText(tok.role, cx, pillY + pillH / 2 + 0.5 * sc);
  }

  ctx.restore();
}

function drawBall(
  ctx: CanvasRenderingContext2D,
  ball: BallState,
  p: (u: number, v: number, z?: number) => ProjectedPoint
): void {
  if (ball.opacity <= 0.01) return;

  // Motion trail
  for (const trailPt of ball.trail) {
    const tPt = p(trailPt.u, trailPt.v);
    ctx.save();
    ctx.globalAlpha = 0.28 * ball.opacity;
    ctx.fillStyle = '#F3D98B';
    ctx.beginPath();
    ctx.arc(tPt.x, tPt.y, 7.5 * tPt.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const pt = p(ball.u, ball.v);
  const r = 11.5 * pt.scale * ball.scale;

  ctx.save();
  ctx.globalAlpha = ball.opacity;
  ctx.shadowColor = 'rgba(243, 217, 139, 0.7)';
  ctx.shadowBlur = 12 * pt.scale;

  const bGrad = ctx.createRadialGradient(pt.x - r * 0.3, pt.y - r * 0.3, r * 0.1, pt.x, pt.y, r);
  bGrad.addColorStop(0, '#FFFFFF');
  bGrad.addColorStop(0.75, '#F4F4F5');
  bGrad.addColorStop(1, '#D4D4D8');
  ctx.fillStyle = bGrad;
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 1.8 * pt.scale;
  ctx.strokeStyle = '#E5C158';
  ctx.stroke();
  ctx.restore();
}

function drawCallouts(ctx: CanvasRenderingContext2D, frame: TacticsFrameState): void {
  const { tiltDeg, pitchPanU } = frame;
  const p = (u: number, v: number) => projectPitchPoint(u, v, tiltDeg, pitchPanU);

  for (const callout of frame.callouts) {
    drawSingleCallout(ctx, callout, p);
  }
}

function drawSingleCallout(
  ctx: CanvasRenderingContext2D,
  callout: FloatingCallout,
  p: (u: number, v: number) => ProjectedPoint
): void {
  if (callout.opacity <= 0.01) return;

  const pt = p(callout.u, callout.v);
  const cy = callout.absoluteCanvasY !== undefined ? callout.absoluteCanvasY : pt.y;

  ctx.save();
  ctx.globalAlpha = callout.opacity;
  ctx.direction = 'rtl';
  ctx.font = '800 26px "Cairo", sans-serif';
  const textW = ctx.measureText(callout.text).width;
  const pillW = (textW + 38) * callout.scale;
  const pillH = 48 * callout.scale;

  // Clamp horizontally inside 1080px canvas with safe margins
  const cx = Math.max(pillW / 2 + 52, Math.min(CANVAS_WIDTH - pillW / 2 - 52, pt.x));

  const bg =
    callout.tone === 'crimson'
      ? 'rgba(32, 11, 14, 0.94)'
      : callout.tone === 'gold'
      ? 'rgba(18, 16, 11, 0.94)'
      : 'rgba(17, 17, 20, 0.94)';
  const border =
    callout.tone === 'crimson'
      ? '#EF4444'
      : callout.tone === 'gold'
      ? '#E5C158'
      : 'rgba(255, 255, 255, 0.35)';
  const textColor =
    callout.tone === 'crimson'
      ? '#FCA5A5'
      : callout.tone === 'gold'
      ? '#F3D98B'
      : '#F4F4F5';

  ctx.shadowColor =
    callout.tone === 'crimson'
      ? 'rgba(239, 68, 68, 0.35)'
      : callout.tone === 'gold'
      ? 'rgba(229, 193, 88, 0.3)'
      : 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 16;

  ctx.fillStyle = bg;
  drawRoundedRectPath(ctx, cx - pillW / 2, cy - pillH / 2, pillW, pillH, 12);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = border;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textColor;
  ctx.fillText(callout.text, cx, cy + 1);
  ctx.restore();
}

function drawBottomBranding(ctx: CanvasRenderingContext2D, handle: string): void {
  const cleanHandle = handle.trim() || '@yourhandle';
  const centerY = 1672; // Centered cleanly inside 1620px - 1720px strip

  ctx.save();
  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 27px "Montserrat", "Cairo", sans-serif';
  const tw = ctx.measureText(cleanHandle).width;

  const badgeW = tw + 56;
  const badgeH = 44;
  const x = CANVAS_WIDTH / 2 - badgeW / 2;
  const y = centerY - badgeH / 2;

  ctx.fillStyle = 'rgba(17, 17, 20, 0.85)';
  drawRoundedRectPath(ctx, x, y, badgeW, badgeH, 10);
  ctx.fill();

  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(229, 193, 88, 0.38)';
  ctx.stroke();

  // Small gold emblem diamond on left of handle
  const iconX = x + 22;
  ctx.fillStyle = '#E5C158';
  ctx.beginPath();
  ctx.moveTo(iconX, centerY - 6);
  ctx.lineTo(iconX + 6, centerY);
  ctx.lineTo(iconX, centerY + 6);
  ctx.lineTo(iconX - 6, centerY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#E4E4E7';
  ctx.fillText(cleanHandle, CANVAS_WIDTH / 2 + 9, centerY + 1);
  ctx.restore();
}

function drawSafeZoneOverlay(ctx: CanvasRenderingContext2D): void {
  ctx.save();

  // Top IG Safe Margin (0 - 170px)
  ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
  ctx.fillRect(0, 0, CANVAS_WIDTH, 170);

  // Bottom IG UI Safe Margin (1720 - 1920px)
  ctx.fillRect(0, 1720, CANVAS_WIDTH, 200);

  // Left & Right 200px clear margins beside pitch (590 - 1580px)
  ctx.fillStyle = 'rgba(229, 193, 88, 0.06)';
  ctx.fillRect(0, 590, 200, 990);
  ctx.fillRect(880, 590, 200, 990);

  // Zone outlines
  ctx.setLineDash([10, 8]);
  ctx.lineWidth = 2;

  // Header Zone (170 - 560)
  ctx.strokeStyle = 'rgba(229, 193, 88, 0.65)';
  ctx.strokeRect(80, 170, CANVAS_WIDTH - 160, 390);

  // Pitch Zone (200..880, 590..1580)
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
  ctx.strokeRect(200, 590, 680, 990);

  // Branding Strip (1620 - 1720)
  ctx.strokeStyle = 'rgba(229, 193, 88, 0.55)';
  ctx.strokeRect(240, 1620, 600, 100);

  // Crisp labels positioned outside text baselines so nothing overlaps
  ctx.setLineDash([]);
  ctx.direction = 'ltr';
  ctx.font = '700 18px "Montserrat", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#FCA5A5';
  ctx.fillText('IG TOP SAFE ZONE (0 - 170px CLEAR)', CANVAS_WIDTH / 2, 76);
  ctx.fillText('IG BOTTOM UI SAFE ZONE (1720 - 1920px CLEAR)', CANVAS_WIDTH / 2, 1820);

  ctx.fillStyle = '#F3D98B';
  ctx.textAlign = 'left';
  ctx.fillText('HEADER SAFE (170 - 560px)', 96, 192);
  ctx.textAlign = 'center';
  ctx.fillText('BRANDING STRIP (1620 - 1720px)', CANVAS_WIDTH / 2, 1706);

  ctx.fillStyle = '#7DD3FC';
  ctx.fillText('PITCH 680x960 (200px SIDE MARGINS)', CANVAS_WIDTH / 2, 574);

  ctx.restore();
}

export function renderTacticsFrame(
  ctx: CanvasRenderingContext2D,
  frame: TacticsFrameState,
  options: RenderOptions
): void {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  drawBackground(ctx, frame);
  drawEditorialHeader(ctx, frame.activeCard, frame.timeSec);

  // Apply 2.5px tactical micro-shake strictly to pitch stage
  ctx.save();
  ctx.translate(frame.shakeOffsetPx.x, frame.shakeOffsetPx.y);
  drawPitchSurfaceAndLines(ctx, frame);
  drawTacticalLayers(ctx, frame);
  drawTokensAndBall(ctx, frame);
  drawCallouts(ctx, frame);
  ctx.restore();

  drawBottomBranding(ctx, options.handle);

  if (options.showSafeZones && !options.isExporting) {
    drawSafeZoneOverlay(ctx);
  }

  ctx.restore();
}
