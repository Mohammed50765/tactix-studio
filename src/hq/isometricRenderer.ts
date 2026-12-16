import { HQ_AGENT_MAP, HQ_AGENTS } from './agents';
import {
  AGENT_DESK_SPECS,
  IsoCamera,
  isoToScreen,
  OFFICE_GRID_COLS,
  OFFICE_GRID_ROWS,
  OfficeSimulationState,
  SimAgentState,
} from './isometricEngine';
import { AgentId, HqLanguage, HqVideoProject } from './types';

interface RenderableItem {
  depth: number;
  draw: () => void;
}

/**
 * Draws an extruded 3D isometric box from (x, y, z) with size (dx, dy, dz).
 */
function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  colors: { top: string; left: string; right: string; stroke?: string }
): void {
  const p000 = isoToScreen(x, y, z, cam);
  const p100 = isoToScreen(x + dx, y, z, cam);
  const p110 = isoToScreen(x + dx, y + dy, z, cam);
  const p010 = isoToScreen(x, y + dy, z, cam);

  const p001 = isoToScreen(x, y, z + dz, cam);
  const p101 = isoToScreen(x + dx, y, z + dz, cam);
  const p111 = isoToScreen(x + dx, y + dy, z + dz, cam);
  const p011 = isoToScreen(x, y + dy, z + dz, cam);

  // Left-front face (y + dy)
  ctx.beginPath();
  ctx.moveTo(p010.x, p010.y);
  ctx.lineTo(p110.x, p110.y);
  ctx.lineTo(p111.x, p111.y);
  ctx.lineTo(p011.x, p011.y);
  ctx.closePath();
  ctx.fillStyle = colors.left;
  ctx.fill();
  if (colors.stroke) {
    ctx.strokeStyle = colors.stroke;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // Right-front face (x + dx)
  ctx.beginPath();
  ctx.moveTo(p100.x, p100.y);
  ctx.lineTo(p110.x, p110.y);
  ctx.lineTo(p111.x, p111.y);
  ctx.lineTo(p101.x, p101.y);
  ctx.closePath();
  ctx.fillStyle = colors.right;
  ctx.fill();
  if (colors.stroke) {
    ctx.strokeStyle = colors.stroke;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // Top face (z + dz)
  ctx.beginPath();
  ctx.moveTo(p001.x, p001.y);
  ctx.lineTo(p101.x, p101.y);
  ctx.lineTo(p111.x, p111.y);
  ctx.lineTo(p011.x, p011.y);
  ctx.closePath();
  ctx.fillStyle = colors.top;
  ctx.fill();
  if (colors.stroke) {
    ctx.strokeStyle = colors.stroke;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
}

function drawIsoQuadFloor(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z: number,
  fill: string,
  stroke?: string,
  lineWidth = 1
): void {
  const a = isoToScreen(x0, y0, z, cam);
  const b = isoToScreen(x1, y0, z, cam);
  const c = isoToScreen(x1, y1, z, cam);
  const d = isoToScreen(x0, y1, z, cam);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function drawIsoLine(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  stroke: string,
  lineWidth = 1
): void {
  const a = isoToScreen(x0, y0, z0, cam);
  const b = isoToScreen(x1, y1, z1, cam);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Draws the matte obsidian concrete floor slab, subtle architectural tiles,
 * inlaid football pitch markings in champagne gold, and room floor accents.
 */
function drawStudioFloorAndWalls(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  sim: OfficeSimulationState,
  projects: HqVideoProject[],
  lang: HqLanguage
): void {
  // Architectural slab thickness beneath the studio floor
  drawIsoBox(ctx, cam, 0, 0, -0.45, OFFICE_GRID_COLS, OFFICE_GRID_ROWS, 0.45, {
    top: '#11141B',
    left: '#090B0F',
    right: '#0D1017',
    stroke: 'rgba(212,175,55,0.16)',
  });

  // Subtle dark concrete tile grid lines
  for (let gx = 1; gx < OFFICE_GRID_COLS; gx++) {
    drawIsoLine(ctx, cam, gx, 0, 0.005, gx, OFFICE_GRID_ROWS, 0.005, 'rgba(255,255,255,0.03)', 1);
  }
  for (let gy = 1; gy < OFFICE_GRID_ROWS; gy++) {
    drawIsoLine(ctx, cam, 0, gy, 0.005, OFFICE_GRID_COLS, gy, 0.005, 'rgba(255,255,255,0.03)', 1);
  }

  // Subtle inlaid football pitch markings on the studio floor (MAYDAN signature!)
  const pitchStroke = 'rgba(212, 175, 55, 0.14)';
  drawIsoQuadFloor(ctx, cam, 0.8, 0.8, 15.2, 11.2, 0.01, 'rgba(16, 185, 129, 0.025)', pitchStroke, 1.2);
  // Halfway line
  drawIsoLine(ctx, cam, 8.0, 0.8, 0.012, 8.0, 11.2, 0.012, pitchStroke, 1.2);
  // Penalty boxes
  drawIsoQuadFloor(ctx, cam, 0.8, 3.2, 2.8, 8.8, 0.012, 'rgba(212,175,55,0.01)', pitchStroke, 1);
  drawIsoQuadFloor(ctx, cam, 13.2, 3.2, 15.2, 8.8, 0.012, 'rgba(212,175,55,0.01)', pitchStroke, 1);
  // Center pitch circle projected in isometric ellipse
  const cCenter = isoToScreen(8.0, 6.0, 0.012, cam);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(
    cCenter.x,
    cCenter.y,
    cam.tileW * cam.zoom * 1.45,
    cam.tileH * cam.zoom * 1.45,
    0,
    0,
    Math.PI * 2
  );
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.18)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.restore();

  // Room zone floor rugs / tinted pads
  // Research & Psychology subtle warm rug
  drawIsoQuadFloor(ctx, cam, 0.5, 1.6, 4.7, 6.6, 0.015, 'rgba(212,175,55,0.04)', 'rgba(212,175,55,0.12)', 1);
  // War-Room gold tactical carpet
  drawIsoQuadFloor(ctx, cam, 5.2, 4.2, 10.5, 8.1, 0.016, 'rgba(212,175,55,0.055)', 'rgba(212,175,55,0.22)', 1.2);
  // Writing Wing subtle dark slate mat
  drawIsoQuadFloor(ctx, cam, 5.2, 0.7, 11.1, 3.6, 0.015, 'rgba(16,185,129,0.03)', 'rgba(255,255,255,0.06)', 1);
  // 3D & VFX Studio dark carbon mat
  drawIsoQuadFloor(ctx, cam, 11.0, 6.1, 15.4, 11.3, 0.015, 'rgba(212,175,55,0.035)', 'rgba(212,175,55,0.14)', 1);
  // Sound Booth acoustic floor mat
  drawIsoQuadFloor(ctx, cam, 4.7, 8.7, 9.6, 11.4, 0.02, 'rgba(16,185,129,0.06)', 'rgba(52,211,153,0.26)', 1.2);

  // Fadi's Glass QA Room floor perimeter glow (dynamic Crimson / Emerald / Neutral)
  const fadiPulse = 0.65 + 0.35 * Math.sin(sim.timeSec * 6.5);
  const fadiFloorFill =
    sim.fadiRoomGlow === 'reject'
      ? `rgba(239, 68, 68, ${0.14 + 0.12 * fadiPulse})`
      : sim.fadiRoomGlow === 'approve'
        ? `rgba(16, 185, 129, ${0.12 + 0.08 * fadiPulse})`
        : 'rgba(239, 68, 68, 0.04)';
  const fadiFloorStroke =
    sim.fadiRoomGlow === 'reject'
      ? `rgba(239, 68, 68, ${0.75 + 0.25 * fadiPulse})`
      : sim.fadiRoomGlow === 'approve'
        ? `rgba(16, 185, 129, ${0.75 + 0.25 * fadiPulse})`
        : 'rgba(212, 175, 55, 0.28)';
  drawIsoQuadFloor(ctx, cam, 11.7, 0.6, 15.5, 5.3, 0.02, fadiFloorFill, fadiFloorStroke, 1.8);

  // =========================================================================
  // BACK ARCHITECTURAL WALLS (Left-Back along x=0, Right-Back along y=0)
  // =========================================================================
  const wallH = 3.1;

  // Back-left wall (x = 0, y = 0..12)
  {
    const a = isoToScreen(0, 0, 0, cam);
    const b = isoToScreen(0, OFFICE_GRID_ROWS, 0, cam);
    const c = isoToScreen(0, OFFICE_GRID_ROWS, wallH, cam);
    const d = isoToScreen(0, 0, wallH, cam);
    const grad = ctx.createLinearGradient(d.x, d.y, b.x, b.y);
    grad.addColorStop(0, '#141720');
    grad.addColorStop(1, '#0C0E14');
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Subtle vertical architectural slats
    for (let y = 1; y < OFFICE_GRID_ROWS; y += 1.5) {
      drawIsoLine(ctx, cam, 0.02, y, 0.1, 0.02, y, wallH - 0.1, 'rgba(255,255,255,0.035)', 1);
    }
  }

  // Back-right wall (y = 0, x = 0..16)
  {
    const a = isoToScreen(0, 0, 0, cam);
    const b = isoToScreen(OFFICE_GRID_COLS, 0, 0, cam);
    const c = isoToScreen(OFFICE_GRID_COLS, 0, wallH, cam);
    const d = isoToScreen(0, 0, wallH, cam);
    const grad = ctx.createLinearGradient(d.x, d.y, b.x, b.y);
    grad.addColorStop(0, '#181C27');
    grad.addColorStop(1, '#10131A');
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Subtle top gold cove strip along back wall
    drawIsoLine(ctx, cam, 0.1, 0.04, wallH - 0.08, OFFICE_GRID_COLS - 0.1, 0.04, wallH - 0.08, 'rgba(212,175,55,0.45)', 2);
  }

  // -------------------------------------------------------------------------
  // BACK-RIGHT WALL SIGNAGE: "MAYDAN HQ" Glowing Gold Logo + "CEO MODE" Monitor
  // -------------------------------------------------------------------------
  {
    const logoCenter = isoToScreen(8.0, 0.08, 2.22, cam);
    ctx.save();
    ctx.translate(logoCenter.x, logoCenter.y);
    // Align with back-right wall perspective slope (+26.565 deg -> atan(0.5))
    ctx.transform(1, 0.5, 0, 1, 0, 0);
    const s = Math.max(0.68, cam.tileW * cam.zoom / 58);

    // Subtle gold backplate glow
    const glow = ctx.createRadialGradient(0, 0, 4 * s, 0, 0, 95 * s);
    glow.addColorStop(0, 'rgba(212, 175, 55, 0.24)');
    glow.addColorStop(1, 'rgba(212, 175, 55, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(-100 * s, -36 * s, 200 * s, 72 * s);

    ctx.font = `900 ${Math.round(18 * s)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Lightweight multi-pass gold bloom (avoids expensive software Gaussian shadowBlur)
    ctx.fillStyle = 'rgba(212, 175, 55, 0.32)';
    ctx.fillText('MAYDAN HQ', 0, -4 * s + 1.5 * s);
    ctx.fillStyle = '#F5D87A';
    ctx.fillText('MAYDAN HQ', 0, -4 * s);

    // "CEO MODE" screen box below the glowing logo
    drawRoundedRect(ctx, -44 * s, 10 * s, 88 * s, 18 * s, 4 * s);
    ctx.fillStyle = '#090B10';
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.65)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.font = `800 ${Math.round(8.5 * s)}px ui-monospace, monospace`;
    ctx.fillStyle = '#10B981';
    ctx.fillText('● CEO MODE LIVE', 0, 19.5 * s);
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // BACK-RIGHT WALL (LEFT SECTION): "READY FOR CEO APPROVAL" Screen + Thumbnails
  // -------------------------------------------------------------------------
  {
    const wallOrigin = isoToScreen(3.15, 0.08, 1.85, cam);
    ctx.save();
    ctx.translate(wallOrigin.x, wallOrigin.y);
    ctx.transform(1, 0.5, 0, 1, 0, 0);
    const s = Math.max(0.65, cam.tileW * cam.zoom / 58);

    const panelW = 112 * s;
    const panelH = 66 * s;
    drawRoundedRect(ctx, -panelW * 0.5, -panelH * 0.5, panelW, panelH, 5 * s);
    ctx.fillStyle = '#0A0D14';
    ctx.fill();
    ctx.strokeStyle =
      sim.officeApproveFlash > 0.1
        ? '#10B981'
        : 'rgba(212, 175, 55, 0.55)';
    ctx.lineWidth = sim.officeApproveFlash > 0.1 ? 2 : 1.2;
    ctx.stroke();

    ctx.font = `800 ${Math.round(7.2 * s)}px ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#D4AF37';
    ctx.fillText('READY FOR CEO APPROVAL', 0, -panelH * 0.5 + 11 * s);

    // Draw up to 3 mini reel thumbnail cards from actual projects
    const readyList = projects.filter((p) => p.status !== 'rejected').slice(0, 3);
    const cardW = 30 * s;
    const cardH = 38 * s;
    const gap = 5 * s;
    const startX = -((3 * cardW + 2 * gap) * 0.5);

    for (let i = 0; i < 3; i++) {
      const proj = readyList[i];
      const cx = startX + i * (cardW + gap);
      const cy = -panelH * 0.5 + 19 * s;
      drawRoundedRect(ctx, cx, cy, cardW, cardH, 3 * s);
      ctx.fillStyle = proj ? '#151A25' : '#0E1118';
      ctx.fill();
      ctx.strokeStyle = proj
        ? proj.status === 'approved'
          ? 'rgba(16,185,129,0.65)'
          : 'rgba(212,175,55,0.65)'
        : 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      if (proj) {
        // Mini pitch thumbnail icon
        ctx.fillStyle = 'rgba(16,185,129,0.22)';
        ctx.fillRect(cx + 3 * s, cy + 4 * s, cardW - 6 * s, 16 * s);
        ctx.strokeStyle = 'rgba(212,175,55,0.45)';
        ctx.lineWidth = 0.7;
        ctx.strokeRect(cx + 3 * s, cy + 4 * s, cardW - 6 * s, 16 * s);
        ctx.font = `800 ${Math.round(6.5 * s)}px ui-monospace, monospace`;
        ctx.fillStyle = proj.status === 'approved' ? '#34D399' : '#F5D87A';
        ctx.fillText(`${proj.qaScore.total}`, cx + cardW * 0.5, cy + 28 * s);
        ctx.font = `700 ${Math.round(5.6 * s)}px ui-monospace, monospace`;
        ctx.fillStyle = '#9CA3AF';
        ctx.fillText(proj.pitchType, cx + cardW * 0.5, cy + 35 * s);
      }
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // BACK-LEFT WALL: Tariq's Instagram Analytics Wall Monitors + Karim's Whiteboard
  // -------------------------------------------------------------------------
  {
    // Tariq IG Analytics screen on left wall (x=0.08, y=2.6)
    const screenPt = isoToScreen(0.08, 2.75, 1.85, cam);
    ctx.save();
    ctx.translate(screenPt.x, screenPt.y);
    // Align with back-left wall slope (-0.5)
    ctx.transform(1, -0.5, 0, 1, 0, 0);
    const s = Math.max(0.65, cam.tileW * cam.zoom / 58);

    drawRoundedRect(ctx, -46 * s, -24 * s, 92 * s, 48 * s, 4 * s);
    ctx.fillStyle = '#090D14';
    ctx.fill();
    ctx.strokeStyle = 'rgba(212, 175, 55, 0.5)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.font = `800 ${Math.round(6.5 * s)}px ui-monospace, monospace`;
    ctx.fillStyle = '#D4AF37';
    ctx.textAlign = 'left';
    ctx.fillText('IG GROWTH BRAIN', -40 * s, -13 * s);

    // Animated mini bar chart
    const bars = [14, 22, 18, 28, 24, 31];
    for (let i = 0; i < bars.length; i++) {
      const h = (bars[i]! + Math.sin(sim.timeSec * 2 + i) * 2.5) * s * 0.72;
      ctx.fillStyle = i === bars.length - 1 ? '#10B981' : 'rgba(212, 175, 55, 0.72)';
      ctx.fillRect(-38 * s + i * 13 * s, 16 * s - h, 8 * s, h);
    }
    ctx.restore();

    // Dr. Karim Psychology Whiteboard on left wall (x=0.08, y=6.65 — cleanly separated from Tariq's IG screen)
    const wbPt = isoToScreen(0.08, 6.65, 1.8, cam);
    ctx.save();
    ctx.translate(wbPt.x, wbPt.y);
    ctx.transform(1, -0.5, 0, 1, 0, 0);
    const s2 = Math.max(0.65, cam.tileW * cam.zoom / 58);

    drawRoundedRect(ctx, -40 * s2, -22 * s2, 80 * s2, 44 * s2, 3 * s2);
    ctx.fillStyle = '#E5E7EB';
    ctx.fill();
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Sticky notes & mind-map lines
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(-32 * s2, -13 * s2, 14 * s2, 11 * s2);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(-13 * s2, -14 * s2, 14 * s2, 11 * s2);
    ctx.fillStyle = '#10B981';
    ctx.fillRect(6 * s2, -12 * s2, 16 * s2, 11 * s2);
    ctx.strokeStyle = '#1F2937';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-28 * s2, 8 * s2);
    ctx.lineTo(26 * s2, 8 * s2);
    ctx.moveTo(-28 * s2, 14 * s2);
    ctx.lineTo(14 * s2, 14 * s2);
    ctx.stroke();
    ctx.restore();
  }

  // Subtle room floor title captions positioned in clear open floor space
  const roomLabels: Array<{ x: number; y: number; text: string }> = [
    { x: 2.5, y: 7.15, text: lang === 'en' ? 'RESEARCH & PSYCH' : 'الأبحاث والنفسية' },
    { x: 7.85, y: 8.15, text: lang === 'en' ? 'CENTRAL WAR-ROOM' : 'طاولة النقاش' },
    { x: 13.7, y: 5.75, text: lang === 'en' ? 'QA GATEKEEPER · FADI' : 'غرفة فادي (QA)' },
    { x: 12.6, y: 11.55, text: lang === 'en' ? '3D & VFX STUDIO' : 'استوديو 3D & VFX' },
    { x: 7.15, y: 11.75, text: lang === 'en' ? 'VOICE BOOTH' : 'كابينة الصوت' },
  ];
  ctx.save();
  const labelSize = Math.max(8, Math.round(9.5 * cam.zoom));
  ctx.font = `800 ${labelSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(212, 175, 55, 0.55)';
  for (const rl of roomLabels) {
    const pt = isoToScreen(rl.x, rl.y, 0.03, cam);
    ctx.fillText(rl.text, pt.x, pt.y);
  }
  ctx.restore();
}

/**
 * Draws an executive workstation desk + glowing monitor screen.
 */
function drawDeskUnit(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  x: number,
  y: number,
  dx: number,
  dy: number,
  glowColor: string,
  active: boolean,
  dualCurved = false
): void {
  // Desk shadow
  drawIsoQuadFloor(ctx, cam, x + 0.06, y + 0.06, x + dx + 0.14, y + dy + 0.14, 0.018, 'rgba(0,0,0,0.42)');

  // Desk body (dark obsidian top + champagne gold hairline)
  drawIsoBox(ctx, cam, x, y, 0.02, dx, dy, 0.56, {
    top: '#1C202B',
    left: '#12151E',
    right: '#151923',
    stroke: active ? glowColor : 'rgba(212,175,55,0.22)',
  });

  // Glowing monitor(s) on top of desk
  const screenGlow = active ? glowColor : 'rgba(212,175,55,0.45)';
  if (dualCurved) {
    // Dual ultrawide curved monitors for Omar & Rami
    drawIsoBox(ctx, cam, x + dx * 0.28, y + dy * 0.12, 0.58, 0.14, dy * 0.36, 0.52, {
      top: '#2A303E',
      left: screenGlow,
      right: '#0E1118',
      stroke: 'rgba(255,255,255,0.2)',
    });
    drawIsoBox(ctx, cam, x + dx * 0.28, y + dy * 0.54, 0.58, 0.14, dy * 0.36, 0.52, {
      top: '#2A303E',
      left: screenGlow,
      right: '#0E1118',
      stroke: 'rgba(255,255,255,0.2)',
    });
  } else {
    const monW = dx > dy ? dx * 0.55 : 0.14;
    const monD = dy >= dx ? dy * 0.55 : 0.14;
    drawIsoBox(ctx, cam, x + (dx - monW) * 0.5, y + (dy - monD) * 0.5, 0.58, monW, monD, 0.45, {
      top: '#282E3D',
      left: screenGlow,
      right: active ? glowColor : '#1C2536',
      stroke: 'rgba(255,255,255,0.18)',
    });
  }

  // Subtle ambient screen light spill when working
  if (active) {
    const c = isoToScreen(x + dx * 0.5, y + dy * 0.5, 0.85, cam);
    const rad = cam.tileW * cam.zoom * 0.85;
    const grad = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, rad);
    grad.addColorStop(0, `${glowColor}44`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(c.x, c.y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Draws the Central War-Room conference table with glowing champagne-gold tactical pitch top.
 */
function drawWarRoomTable(ctx: CanvasRenderingContext2D, cam: IsoCamera, timeSec: number): void {
  const x = 6.75;
  const y = 5.15;
  const dx = 2.2;
  const dy = 1.9;

  // Soft floor shadow
  drawIsoQuadFloor(ctx, cam, x + 0.08, y + 0.08, x + dx + 0.2, y + dy + 0.2, 0.02, 'rgba(0,0,0,0.48)');

  // Table pedestal + obsidian top
  drawIsoBox(ctx, cam, x + 0.35, y + 0.35, 0.02, dx - 0.7, dy - 0.7, 0.44, {
    top: '#12151C',
    left: '#0C0F15',
    right: '#10141C',
  });
  drawIsoBox(ctx, cam, x, y, 0.46, dx, dy, 0.14, {
    top: '#181C26',
    left: '#10131B',
    right: '#131722',
    stroke: 'rgba(212,175,55,0.72)',
  });

  // Glowing golden tactical pitch display surface embedded in table top
  const pulse = 0.75 + 0.25 * Math.sin(timeSec * 2.4);
  drawIsoQuadFloor(
    ctx,
    cam,
    x + 0.18,
    y + 0.18,
    x + dx - 0.18,
    y + dy - 0.18,
    0.615,
    `rgba(212, 175, 55, ${0.14 * pulse})`,
    `rgba(212, 175, 55, ${0.72 * pulse})`,
    1.3
  );
  // Mini tactical halfway line + dots on table
  drawIsoLine(ctx, cam, x + dx * 0.5, y + 0.2, 0.62, x + dx * 0.5, y + dy - 0.2, 0.62, 'rgba(245,216,122,0.6)', 1);
  const tc = isoToScreen(x + dx * 0.5, y + dy * 0.5, 0.62, cam);
  ctx.beginPath();
  ctx.ellipse(tc.x, tc.y, cam.tileW * cam.zoom * 0.26, cam.tileH * cam.zoom * 0.26, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(245,216,122,0.6)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 6 sleek chairs around War-Room table
  const chairs: Array<[number, number]> = [
    [6.15, 5.45],
    [6.15, 6.7],
    [7.8, 4.65],
    [9.25, 5.45],
    [9.25, 6.7],
    [7.8, 7.45],
  ];
  for (const [cx, cy] of chairs) {
    drawIsoBox(ctx, cam, cx - 0.18, cy - 0.18, 0.02, 0.36, 0.36, 0.32, {
      top: '#242936',
      left: '#151923',
      right: '#1A1F2B',
      stroke: 'rgba(212,175,55,0.2)',
    });
  }
}

/**
 * Draws a glass partition panel with matte black aluminum framing & optional status glow.
 */
function drawGlassPartition(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  height: number,
  tint: string,
  frameColor: string,
  lineWidth = 1.6
): void {
  const a = isoToScreen(x0, y0, 0.02, cam);
  const b = isoToScreen(x1, y1, 0.02, cam);
  const c = isoToScreen(x1, y1, height, cam);
  const d = isoToScreen(x0, y0, height, cam);

  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.lineTo(d.x, d.y);
  ctx.closePath();
  ctx.fillStyle = tint;
  ctx.fill();
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = lineWidth;
  ctx.stroke();

  // Subtle diagonal glass specular reflection streak
  ctx.beginPath();
  ctx.moveTo(a.x + (b.x - a.x) * 0.25, a.y + (b.y - a.y) * 0.25);
  ctx.lineTo(d.x + (c.x - d.x) * 0.45, d.y + (c.y - d.y) * 0.45);
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

/**
 * Draws an animated 2.5D Isometric employee character with breathing, walking stride,
 * typing hands, gold spinner when working, name tag, and floating speech bubble.
 */
function drawIsoAgent(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  ag: SimAgentState,
  isSelected: boolean,
  isHovered: boolean,
  lang: HqLanguage
): void {
  const spec = AGENT_DESK_SPECS[ag.agentId];
  const info = HQ_AGENT_MAP[ag.agentId];
  const scale = Math.max(0.68, (cam.tileW * cam.zoom) / 56);

  const isWalking = ag.waypoints.length > 0;
  const isWorking = ag.mode === 'working';
  const walkBob = isWalking ? Math.abs(Math.sin(ag.walkPhase)) * 4.5 * scale : 0;
  const idleBob = !isWalking ? Math.sin(ag.idlePhase) * 1.4 * scale : 0;
  const leanY = isWorking ? 2.2 * scale : 0;

  const base = isoToScreen(ag.pos.x, ag.pos.y, 0.03, cam);
  const bx = base.x;
  const by = base.y;

  ctx.save();

  // Ground selection / hover halo ring
  if (isSelected || isHovered || ag.status === 'working' || ag.status === 'debating' || ag.status === 'rejected') {
    const ringColor =
      ag.status === 'rejected'
        ? '#EF4444'
        : ag.status === 'working' || ag.status === 'approved'
          ? '#10B981'
          : ag.status === 'debating' || ag.status === 'reviewing'
            ? '#F59E0B'
            : '#D4AF37';
    ctx.beginPath();
    ctx.ellipse(bx, by, 17 * scale, 9 * scale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = isSelected ? '#F5D87A' : `${ringColor}99`;
    ctx.lineWidth = isSelected ? 2.2 : 1.4;
    ctx.stroke();
  }

  // Soft contact shadow under character
  ctx.beginPath();
  ctx.ellipse(bx, by + 1 * scale, 11 * scale, 5.5 * scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.52)';
  ctx.fill();

  const bodyY = by - walkBob - idleBob + leanY;

  // Legs (animated stride when walking)
  const stride = isWalking ? Math.sin(ag.walkPhase) * 4.5 * scale : 0;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#0D1017';
  ctx.lineWidth = 4.2 * scale;
  ctx.beginPath();
  ctx.moveTo(bx - 3.5 * scale, bodyY - 12 * scale);
  ctx.lineTo(bx - 3.5 * scale - stride * 0.6, by - 1 * scale);
  ctx.moveTo(bx + 3.5 * scale, bodyY - 12 * scale);
  ctx.lineTo(bx + 3.5 * scale + stride * 0.6, by - 1 * scale);
  ctx.stroke();

  // Torso (tailored dark obsidian jacket with subtle specialist accent trim)
  drawRoundedRect(ctx, bx - 8.5 * scale, bodyY - 28 * scale, 17 * scale, 18 * scale, 5 * scale);
  ctx.fillStyle = spec.jacketColor;
  ctx.fill();
  ctx.strokeStyle = `${spec.accentColor}88`;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Subtle gold/accent tie or collar V-line
  ctx.beginPath();
  ctx.moveTo(bx - 3 * scale, bodyY - 27 * scale);
  ctx.lineTo(bx, bodyY - 20 * scale);
  ctx.lineTo(bx + 3 * scale, bodyY - 27 * scale);
  ctx.strokeStyle = spec.accentColor;
  ctx.lineWidth = 1.5 * scale;
  ctx.stroke();

  // Animated Arms (fast typing motion when Working, gesturing when Debating/Confronting)
  const typeL = isWorking ? Math.sin(ag.typePhase) * 2.8 * scale : 0;
  const typeR = isWorking ? Math.cos(ag.typePhase * 1.15) * 2.8 * scale : 0;
  const gesture =
    ag.mode === 'debating' || ag.mode === 'fadi_confront_speak'
      ? Math.sin(ag.idlePhase * 3.5) * 3.5 * scale
      : 0;

  ctx.strokeStyle = spec.jacketColor;
  ctx.lineWidth = 3.5 * scale;
  ctx.beginPath();
  // Left arm
  ctx.moveTo(bx - 8 * scale, bodyY - 24 * scale);
  ctx.lineTo(bx - 12 * scale, bodyY - 15 * scale + typeL - gesture);
  // Right arm
  ctx.moveTo(bx + 8 * scale, bodyY - 24 * scale);
  ctx.lineTo(bx + 12 * scale, bodyY - 15 * scale + typeR + gesture * 0.6);
  ctx.stroke();

  // Hands
  ctx.fillStyle = '#D9B08C';
  ctx.beginPath();
  ctx.arc(bx - 12 * scale, bodyY - 15 * scale + typeL - gesture, 2.1 * scale, 0, Math.PI * 2);
  ctx.arc(bx + 12 * scale, bodyY - 15 * scale + typeR + gesture * 0.6, 2.1 * scale, 0, Math.PI * 2);
  ctx.fill();

  // Head (slight natural look-around offset when idle)
  const lookX = !isWalking && !isWorking ? Math.sin(ag.idlePhase * 0.65) * 1.3 * scale : 0;
  const headY = bodyY - 35 * scale;
  ctx.beginPath();
  ctx.arc(bx + lookX, headY, 7.2 * scale, 0, Math.PI * 2);
  ctx.fillStyle = '#DFB690';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Hair / Accessory silhouette distinguishing each specialist
  ctx.fillStyle = '#181A20';
  if (spec.hairStyle === 'cap') {
    // Coach Samer tactical cap
    ctx.beginPath();
    ctx.arc(bx + lookX, headY - 1.5 * scale, 7.4 * scale, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#10B981';
    ctx.fill();
    ctx.fillRect(bx + lookX - 7 * scale, headY - 3 * scale, 15 * scale, 2.5 * scale);
  } else {
    ctx.beginPath();
    ctx.arc(bx + lookX, headY - 1.5 * scale, 7.3 * scale, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();
  }

  if (spec.hairStyle === 'glasses') {
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 1.1 * scale;
    ctx.strokeRect(bx + lookX - 4.8 * scale, headY - 1.2 * scale, 3.8 * scale, 2.6 * scale);
    ctx.strokeRect(bx + lookX + 1.0 * scale, headY - 1.2 * scale, 3.8 * scale, 2.6 * scale);
  } else if (spec.hairStyle === 'headset') {
    ctx.strokeStyle = spec.accentColor;
    ctx.lineWidth = 1.8 * scale;
    ctx.beginPath();
    ctx.arc(bx + lookX, headY - 1 * scale, 8.2 * scale, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(bx + lookX - 8.5 * scale, headY - 2 * scale, 2.2 * scale, 4.5 * scale);
    ctx.fillRect(bx + lookX + 6.3 * scale, headY - 2 * scale, 2.2 * scale, 4.5 * scale);
  }

  // Small rotating gold progress ring above head when actively working/reviewing
  if (ag.status === 'working' || ag.status === 'reviewing') {
    const spinY = headY - 14 * scale;
    const angle = ag.typePhase * 0.25;
    ctx.beginPath();
    ctx.arc(bx, spinY, 4.5 * scale, angle, angle + Math.PI * 1.35);
    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 1.8 * scale;
    ctx.stroke();
  }

  // Name Tag + Live Status Dot above head
  const tagText = lang === 'en' ? info.nameEn : info.nameAr;
  const tagFontSize = Math.max(9, Math.round(10 * scale));
  ctx.font = `800 ${tagFontSize}px system-ui, -apple-system, sans-serif`;
  const textW = ctx.measureText(tagText).width;
  const pillW = textW + 18 * scale;
  const pillH = 16 * scale;
  const pillX = bx - pillW * 0.5;
  const pillY = headY - (ag.status === 'working' || ag.status === 'reviewing' ? 35 : 26) * scale;

  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 5 * scale);
  ctx.fillStyle = isSelected ? 'rgba(212,175,55,0.95)' : 'rgba(11, 13, 19, 0.88)';
  ctx.fill();
  ctx.strokeStyle = isSelected ? '#FDE68A' : `${spec.accentColor}77`;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Status dot
  const dotColor =
    ag.status === 'rejected'
      ? '#EF4444'
      : ag.status === 'working' || ag.status === 'approved'
        ? '#10B981'
        : ag.status === 'debating' || ag.status === 'reviewing'
          ? '#F59E0B'
          : '#6B7280';
  ctx.beginPath();
  ctx.arc(pillX + 7 * scale, pillY + pillH * 0.5, 2.7 * scale, 0, Math.PI * 2);
  ctx.fillStyle = isSelected ? '#0A0B0E' : dotColor;
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isSelected ? '#0A0B0E' : '#F5F2E8';
  ctx.fillText(tagText, bx + 4 * scale, pillY + pillH * 0.5 + 0.5);

  ctx.restore();
}

/**
 * Draws Floating Speech Bubbles on top of everything so they are never occluded by walls or desks.
 */
function drawSpeechBubbles(
  ctx: CanvasRenderingContext2D,
  cam: IsoCamera,
  sim: OfficeSimulationState
): void {
  const scale = Math.max(0.72, (cam.tileW * cam.zoom) / 56);

  for (const agent of HQ_AGENTS) {
    const ag = sim.agents[agent.id];
    if (!ag.speechText) continue;

    const headTop = isoToScreen(ag.pos.x, ag.pos.y, 0.03, cam);
    const bx = headTop.x;
    const by = headTop.y - 74 * scale;

    const fontSize = Math.max(9.5, Math.round(10.5 * scale));
    ctx.save();
    ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
    const metrics = ctx.measureText(ag.speechText);
    const padX = 10 * scale;
    const boxW = Math.min(220 * scale, metrics.width + padX * 2);
    const boxH = 22 * scale;
    const x = bx - boxW * 0.5;
    const y = by - boxH;

    const bg =
      ag.speechTone === 'reject'
        ? 'rgba(127, 29, 29, 0.94)'
        : ag.speechTone === 'approve'
          ? 'rgba(6, 78, 59, 0.94)'
          : ag.speechTone === 'debate'
            ? 'rgba(30, 24, 14, 0.94)'
            : 'rgba(15, 18, 26, 0.92)';
    const border =
      ag.speechTone === 'reject'
        ? '#EF4444'
        : ag.speechTone === 'approve'
          ? '#10B981'
          : ag.speechTone === 'debate'
            ? '#F59E0B'
            : '#D4AF37';

    drawRoundedRect(ctx, x, y, boxW, boxH, 7 * scale);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Pointer triangle
    ctx.beginPath();
    ctx.moveTo(bx - 5 * scale, y + boxH);
    ctx.lineTo(bx + 5 * scale, y + boxH);
    ctx.lineTo(bx, y + boxH + 6 * scale);
    ctx.closePath();
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#F9FAFB';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ag.speechText, bx, y + boxH * 0.5 + 0.5, boxW - padX * 1.4);
    ctx.restore();
  }
}

/**
 * Main 60fps Canvas Render Entry Point for `MaydanIsometricOffice`.
 */
export function renderMaydanIsometricOffice(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cam: IsoCamera,
  sim: OfficeSimulationState,
  projects: HqVideoProject[],
  lang: HqLanguage
): void {
  ctx.clearRect(0, 0, width, height);

  // Fast matte obsidian studio backdrop (avoids heavy per-frame full-canvas radial gradient on tablets)
  ctx.fillStyle = '#0B0D12';
  ctx.fillRect(0, 0, width, height);

  // Soft gold/emerald studio-wide flash when episode is approved
  if (sim.officeApproveFlash > 0.01) {
    ctx.fillStyle = `rgba(16, 185, 129, ${(0.12 * sim.officeApproveFlash).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
  }

  // 1. Floor, inlaid football pitch markings, room carpets, back walls & wall displays
  drawStudioFloorAndWalls(ctx, cam, sim, projects, lang);

  // 2. Depth-sorted Furniture, Glass Partitions & All 9 Animated Employees (Painter's Algorithm)
  const items: RenderableItem[] = [];

  // Research & Psychology Corner furniture
  // Tariq desk (1.0, 2.0)
  items.push({
    depth: 1.5 + 2.5,
    draw: () =>
      drawDeskUnit(
        ctx,
        cam,
        0.95,
        1.95,
        0.85,
        1.35,
        '#D4AF37',
        sim.agents.tariq.status === 'working' || sim.agents.tariq.status === 'debating'
      ),
  });
  // Dr. Karim desk (1.0, 4.7)
  items.push({
    depth: 1.5 + 5.2,
    draw: () =>
      drawDeskUnit(
        ctx,
        cam,
        0.95,
        4.65,
        0.85,
        1.35,
        '#F59E0B',
        sim.agents.karim.status === 'working' || sim.agents.karim.status === 'debating'
      ),
  });
  // Small emerald-green tactical mini-table next to Dr. Karim (3.2, 4.9)
  items.push({
    depth: 3.7 + 5.4,
    draw: () => {
      drawIsoBox(ctx, cam, 3.25, 4.95, 0.02, 1.05, 0.78, 0.48, {
        top: '#0F5132',
        left: '#12151C',
        right: '#171B24',
        stroke: 'rgba(212,175,55,0.55)',
      });
      drawIsoQuadFloor(ctx, cam, 3.35, 5.05, 4.2, 5.63, 0.51, 'rgba(16,185,129,0.28)', '#D4AF37', 0.9);
      drawIsoLine(ctx, cam, 3.77, 5.05, 0.515, 3.77, 5.63, 0.515, 'rgba(255,255,255,0.55)', 0.8);
    },
  });

  // Writing & Tactics Wing (Samer, Zain, Laith + Coffee Corner)
  const writingDesks: Array<{ id: AgentId; x: number; y: number; color: string }> = [
    { id: 'samer', x: 5.55, y: 1.05, color: '#10B981' },
    { id: 'zain', x: 7.65, y: 1.05, color: '#EAB308' },
    { id: 'laith', x: 9.55, y: 1.05, color: '#34D399' },
  ];
  for (const d of writingDesks) {
    items.push({
      depth: d.x + 0.6 + d.y + 0.4,
      draw: () =>
        drawDeskUnit(
          ctx,
          cam,
          d.x,
          d.y,
          1.35,
          0.78,
          d.color,
          sim.agents[d.id].status === 'working' || sim.agents[d.id].status === 'reviewing'
        ),
    });
  }
  // Coffee nook counter at (10.95, 1.0)
  items.push({
    depth: 11.2 + 1.4,
    draw: () => {
      drawIsoBox(ctx, cam, 10.95, 0.95, 0.02, 0.55, 0.9, 0.62, {
        top: '#241E18',
        left: '#151210',
        right: '#1A1613',
        stroke: 'rgba(245,158,11,0.35)',
      });
      // Espresso machine + warm amber glow
      drawIsoBox(ctx, cam, 11.05, 1.15, 0.64, 0.32, 0.38, 0.34, {
        top: '#3B3F4C',
        left: '#1F232E',
        right: '#D4AF37',
      });
    },
  });

  // Central War-Room Table
  items.push({
    depth: 7.85 + 6.1,
    draw: () => drawWarRoomTable(ctx, cam, sim.timeSec),
  });

  // Fadi's Glass QA Room — back glass divider (x=11.7, y=0.6..3.1) + desk + front glass divider (y=5.3)
  const fadiPulse = 0.65 + 0.35 * Math.sin(sim.timeSec * 6.5);
  const fadiGlassTint =
    sim.fadiRoomGlow === 'reject'
      ? `rgba(239, 68, 68, ${0.14 + 0.1 * fadiPulse})`
      : sim.fadiRoomGlow === 'approve'
        ? `rgba(16, 185, 129, ${0.14 + 0.08 * fadiPulse})`
        : 'rgba(148, 163, 184, 0.07)';
  const fadiFrame =
    sim.fadiRoomGlow === 'reject'
      ? '#EF4444'
      : sim.fadiRoomGlow === 'approve'
        ? '#10B981'
        : '#272C38';

  // Left glass partition of Fadi's office (upper segment, leaving doorway open at y=3.1..4.3)
  items.push({
    depth: 11.7 + 1.8,
    draw: () => drawGlassPartition(ctx, cam, 11.7, 0.6, 11.7, 3.0, 2.25, fadiGlassTint, fadiFrame, 2),
  });
  // Fadi's Executive Desk
  items.push({
    depth: 13.7 + 2.5,
    draw: () =>
      drawDeskUnit(
        ctx,
        cam,
        13.5,
        1.75,
        0.95,
        1.55,
        sim.fadiRoomGlow === 'approve' ? '#10B981' : '#EF4444',
        sim.agents.fadi.status === 'reviewing' || sim.agents.fadi.status === 'rejected'
      ),
  });
  // Left glass partition lower segment + front glass wall of Fadi's room
  items.push({
    depth: 11.7 + 4.8,
    draw: () => drawGlassPartition(ctx, cam, 11.7, 4.35, 11.7, 5.3, 2.25, fadiGlassTint, fadiFrame, 2),
  });
  items.push({
    depth: 13.6 + 5.35,
    draw: () => drawGlassPartition(ctx, cam, 11.7, 5.3, 15.5, 5.3, 2.25, fadiGlassTint, fadiFrame, 2),
  });

  // 3D & VFX Studio (Omar & Rami with Dual Curved Monitors)
  items.push({
    depth: 13.9 + 7.4,
    draw: () =>
      drawDeskUnit(
        ctx,
        cam,
        13.55,
        6.6,
        0.95,
        1.65,
        '#D4AF37',
        sim.agents.omar.status === 'working' || sim.agents.omar.status === 'approved',
        true
      ),
  });
  items.push({
    depth: 13.9 + 9.8,
    draw: () =>
      drawDeskUnit(
        ctx,
        cam,
        13.55,
        9.0,
        0.95,
        1.65,
        '#F59E0B',
        sim.agents.rami.status === 'working' || sim.agents.rami.status === 'approved',
        true
      ),
  });

  // Soundproof Voice Booth (Bassel — acoustic walls, studio mic, golden waveform monitor)
  // Back acoustic foam wall of booth (y=8.7, x=5.6..9.6, leaving entrance at x=4.7..5.6)
  items.push({
    depth: 7.6 + 8.7,
    draw: () => {
      drawGlassPartition(ctx, cam, 5.7, 8.7, 9.6, 8.7, 1.9, 'rgba(16,185,129,0.08)', '#253139', 1.8);
      // Acoustic ribbed foam strips on right inner wall of booth
      drawGlassPartition(ctx, cam, 9.6, 8.7, 9.6, 11.4, 1.9, 'rgba(15,23,42,0.45)', '#253139', 1.8);
    },
  });
  // Bassel's mixing console, studio mic & glowing golden waveform monitor
  items.push({
    depth: 7.1 + 10.35,
    draw: () => {
      const basselActive = sim.agents.bassel.status === 'working' || sim.agents.bassel.status === 'approved';
      drawDeskUnit(ctx, cam, 6.2, 10.1, 1.85, 0.78, '#D4AF37', basselActive, false);

      // Golden animated waveform overlay above Bassel's monitor
      const wCenter = isoToScreen(7.1, 10.3, 0.92, cam);
      ctx.save();
      ctx.beginPath();
      const waveSpan = 16 * cam.zoom;
      for (let i = -6; i <= 6; i++) {
        const px = wCenter.x + (i / 6) * waveSpan;
        const amp = (basselActive ? 5.5 : 2.2) * cam.zoom;
        const py = wCenter.y + Math.sin(sim.timeSec * 9 + i * 0.9) * amp;
        if (i === -6) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = '#F5D87A';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Studio condenser mic boom arm
      const micBase = isoToScreen(6.45, 10.2, 0.62, cam);
      const micTip = isoToScreen(6.8, 9.85, 1.15, cam);
      ctx.beginPath();
      ctx.moveTo(micBase.x, micBase.y);
      ctx.lineTo(micTip.x, micTip.y);
      ctx.strokeStyle = '#9CA3AF';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(micTip.x, micTip.y, 3.2 * cam.zoom, 0, Math.PI * 2);
      ctx.fillStyle = '#D4AF37';
      ctx.fill();
      ctx.restore();
    },
  });
  // Front-left glass partition of Sound Booth
  items.push({
    depth: 4.7 + 10.2,
    draw: () =>
      drawGlassPartition(ctx, cam, 4.7, 9.5, 4.7, 11.4, 1.9, 'rgba(52,211,153,0.08)', '#253139', 1.8),
  });

  // Add all 9 animated Isometric characters to the depth-sorted draw queue
  for (const agent of HQ_AGENTS) {
    const ag = sim.agents[agent.id];
    items.push({
      depth: ag.pos.x + ag.pos.y + 0.15,
      draw: () =>
        drawIsoAgent(
          ctx,
          cam,
          ag,
          sim.selectedAgentId === ag.agentId,
          sim.hoveredAgentId === ag.agentId,
          lang
        ),
    });
  }

  // Painter's Algorithm sort (back-to-front by isometric depth)
  items.sort((a, b) => a.depth - b.depth);
  for (const item of items) {
    item.draw();
  }

  // 3. Always draw Floating Speech Bubbles on top so conversations stay crisp & readable
  drawSpeechBubbles(ctx, cam, sim);
}
