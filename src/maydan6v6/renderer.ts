import { WATERMARK_HANDLE } from './beats';
import { Camera3D, ViewportDimensions, project3D } from './camera3d';
import {
  BallVisual,
  Coord,
  CurvedArrowVisual,
  DualCutoutOverlayState,
  FollowCardVisual,
  MaydanFrameState,
  PassPreviewArcVisual,
  PlayerCardFrameOverlay,
  SaveCardVisual,
  TokenVisual,
  TurfBadgeVisual,
  TurfZoneBoxVisual,
  VisionConeVisual,
  clamp01,
  easeOutExpo,
  lerp,
} from './choreography';
import {
  enforce6v6TeamNumbers,
  ensureArabicCanvasLabel,
  getArabicRoleTitleFromCode,
  naturalizeArabicTacticalText,
  resolveStandardPositionNumber,
} from '../factory/tacticalTextRules';

export const CANVAS_W = 1080;
export const CANVAS_H = 1920;

// Safe vertical stage band (top 14% header zone, bottom IG safe zone)
export const STAGE_TOP = Math.round(CANVAS_H * 0.14); // 269px
export const STAGE_BOTTOM = Math.round(CANVAS_H * 0.82); // 1574px
// Episode 001 Scene 6 series bar vertical anchor (24% above bottom edge — inside 22%–25% Reels safe zone)
export const SERIES_BAR_SAFE_Y_RATIO = 0.76;

/**
 * Computes vertical safe-zone anchors. For 5v5 Reels, raises subtitles & watermark
 * upward by ~92-96px so ~12.2% (234px in 9:16) remains clear for Instagram's bottom UI.
 */
export function computeReelsSafeZones(
  vpHeight: number,
  is5v5: boolean,
  hasSubtitle: boolean,
  isViralOverlay = false
): { stageTop: number; stageBottom: number; subtitleY: number; watermarkY: number } {
  const stageTop = Math.round(vpHeight * 0.14);
  if (isViralOverlay) {
    const baseSubY = is5v5 ? Math.round(vpHeight * 0.81) : Math.round(vpHeight * 0.858);
    return {
      stageTop,
      stageBottom: is5v5 ? Math.round(vpHeight * 0.775) : Math.round(vpHeight * 0.82),
      subtitleY: Math.min(baseSubY, Math.round(vpHeight * 0.805)), // Strictly above bottom_reserved_px=250 (1670px at 1920h)
      watermarkY: Math.round(vpHeight * 0.858), // ~1647px at 1920h, safely inside 250px bottom clearance
    };
  }
  if (is5v5) {
    return {
      stageTop,
      stageBottom: Math.round(vpHeight * 0.775),
      subtitleY: Math.round(vpHeight * 0.81), // 1555px in 1920h (+92px higher than 1647px)
      watermarkY: hasSubtitle
        ? Math.round(vpHeight * 0.878) // 1686px in 1920h (~12.2% / 234px from bottom!)
        : Math.round(vpHeight * 0.845),
    };
  }
  return {
    stageTop,
    stageBottom: Math.round(vpHeight * 0.82),
    subtitleY: Math.round(vpHeight * 0.858),
    watermarkY: hasSubtitle ? Math.round(vpHeight * 0.928) : Math.round(vpHeight * 0.89),
  };
}

export interface MaydanRenderOptions {
  showSubtitles: boolean;
  width?: number;
  height?: number;
  /** Strictly pre-decoded local DataURL images (zero external URLs / zero CORS taint) */
  playerImages?: Record<string, HTMLImageElement | null>;
  playerAssetsMeta?: Record<string, { isCutout: boolean }>;
  matchCutImage?: HTMLImageElement | null;
  /** Activates PART A Global Studio Engine upgrades (full-bleed 3D stadium, LED boards, Broadcast HUD, 20% caption bar) */
  studioBroadcastMode?: boolean;
  /** Scene counter tag displayed in top-right HUD pill (e.g. 'السيناريو 1/6') */
  sceneTag?: string;
  /** Optional scene title fallback so Alert Card never duplicates identical bottom captions */
  sceneTitle?: string;
}

const matchCutImageCache = new Map<string, HTMLImageElement>();

function resolveMatchCutImage(dataUrl: string, provided?: HTMLImageElement | null): HTMLImageElement | null {
  if (provided && provided.complete && provided.naturalWidth > 0) return provided;
  if (typeof Image === 'undefined' || !dataUrl) return null;
  let img = matchCutImageCache.get(dataUrl);
  if (!img) {
    img = new Image();
    img.src = dataUrl;
    matchCutImageCache.set(dataUrl, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function preloadMatchCutImage(dataUrl?: string | null): Promise<HTMLImageElement | null> {
  if (!dataUrl || typeof Image === 'undefined') return Promise.resolve(null);
  const existing = matchCutImageCache.get(dataUrl);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve) => {
    const img = existing ?? new Image();
    matchCutImageCache.set(dataUrl, img);
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    if (!existing) img.src = dataUrl;
  });
}

export const PITCH_SURFACE_PALETTE = {
  studioBg: '#050608',
  apronBase: '#0D0F12',
  stripeEven: '#0D0F12',
  stripeOdd: '#13161B',
  skirtFront: '#0B0D10',
  skirtSide: '#080A0C',
  lineStroke: 'rgba(255, 255, 255, 0.25)',
} as const;

export const TACTICAL_TURF_PALETTE = {
  studioBg: '#07090C',
  apronBase: '#082014',
  stripeEven: '#0B2A1A',
  stripeOdd: '#0F3622',
  skirtFront: '#071B11',
  skirtSide: '#05140C',
  lineStroke: 'rgba(248, 250, 252, 0.76)',
} as const;

export const FULL_BLEED_STADIUM_PALETTE = {
  studioBg: '#06090D',
  apronBase: '#071A12',
  stripeEven: '#0B281B',
  stripeOdd: '#103524',
  skirtFront: '#06150E',
  skirtSide: '#040F0A',
  lineStroke: 'rgba(248, 250, 252, 0.74)',
} as const;

let cachedMatteGrainCanvas: HTMLCanvasElement | null = null;
const mattePatternCache = new WeakMap<CanvasRenderingContext2D, CanvasPattern | null>();

function getObsidianMattePattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (mattePatternCache.has(ctx)) {
    return mattePatternCache.get(ctx) ?? null;
  }
  if (typeof document === 'undefined') {
    return null;
  }
  if (!cachedMatteGrainCanvas) {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    if (g) {
      let seed = 0x51a7c3;
      const nextRand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let y = 0; y < size; y += 2) {
        for (let x = 0; x < size; x += 2) {
          const r = nextRand();
          if (r > 0.62) {
            g.fillStyle = `rgba(255, 255, 255, ${(0.012 + (r - 0.62) * 0.032).toFixed(4)})`;
            g.fillRect(x, y, 2, 2);
          } else if (r < 0.34) {
            g.fillStyle = `rgba(0, 0, 0, ${(0.02 + (0.34 - r) * 0.045).toFixed(4)})`;
            g.fillRect(x, y, 2, 2);
          }
        }
      }
    }
    cachedMatteGrainCanvas = c;
  }
  const pat = ctx.createPattern(cachedMatteGrainCanvas, 'repeat');
  mattePatternCache.set(ctx, pat);
  return pat;
}

const SLATE_RGB: [number, number, number] = [100, 116, 139]; // #64748B
const DANGER_RGB: [number, number, number] = [239, 68, 68]; // #EF4444
const CRIMSON_RGB: [number, number, number] = [225, 29, 72]; // #E11D48

function blendRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  const k = clamp01(t);
  return [
    Math.round(lerp(a[0], b[0], k)),
    Math.round(lerp(a[1], b[1], k)),
    Math.round(lerp(a[2], b[2], k)),
  ];
}

function tracePoly3D(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number; z?: number }>,
  camera: Camera3D,
  close = true,
  vp?: ViewportDimensions
): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const pt = pts[i]!;
    const p = project3D(pt.x, pt.y, pt.z ?? 0, camera, vp);
    if (i === 0) ctx.moveTo(p.sx, p.sy);
    else ctx.lineTo(p.sx, p.sy);
  }
  if (close) ctx.closePath();
}

function strokeLine3D(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  camera: Camera3D,
  vp?: ViewportDimensions
): void {
  const a = project3D(x1, y1, z1, camera, vp);
  const b = project3D(x2, y2, z2, camera, vp);
  ctx.beginPath();
  ctx.moveTo(a.sx, a.sy);
  ctx.lineTo(b.sx, b.sy);
  ctx.stroke();
}

function drawArc3D(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startAng: number,
  endAng: number,
  camera: Camera3D,
  segments = 36,
  vp?: ViewportDimensions
): void {
  ctx.beginPath();
  for (let i = 0; i <= segments; i++) {
    const ang = lerp(startAng, endAng, i / segments);
    const p = project3D(cx + Math.cos(ang) * rx, cy + Math.sin(ang) * ry, 0, camera, vp);
    if (i === 0) ctx.moveTo(p.sx, p.sy);
    else ctx.lineTo(p.sx, p.sy);
  }
  ctx.stroke();
}

/**
 * 1. Pure Deep Black Studio Atmosphere + Subtle Top-Corner Broadcast Floodlight Vignettes (Zero Green Glow)
 */
function drawStadiumBackdrop(
  ctx: CanvasRenderingContext2D,
  vp: ViewportDimensions,
  cinematicPolish = false,
  customBg?: string
): void {
  ctx.fillStyle = customBg || PITCH_SURFACE_PALETTE.studioBg;
  ctx.fillRect(0, 0, vp.width, vp.height);

  const cx = vp.width * 0.5;
  const cy = vp.height * 0.485;
  const rad = Math.max(vp.width, vp.height) * 0.44;
  const centerGlow = ctx.createRadialGradient(cx, cy, 60, cx, cy, rad);
  centerGlow.addColorStop(0, cinematicPolish ? 'rgba(245, 197, 24, 0.045)' : 'rgba(255, 255, 255, 0.018)');
  centerGlow.addColorStop(0.55, cinematicPolish ? 'rgba(16, 185, 129, 0.022)' : 'rgba(5, 6, 8, 0)');
  centerGlow.addColorStop(1, 'rgba(5, 6, 8, 0)');
  ctx.fillStyle = centerGlow;
  ctx.fillRect(0, 0, vp.width, vp.height);
}

function drawTopFloodlightVignettes(ctx: CanvasRenderingContext2D, vp: ViewportDimensions): void {
  const hBand = Math.round(vp.height * 0.56);
  const spread = Math.max(vp.width, vp.height) * 0.46;

  const leftFlood = ctx.createRadialGradient(70, 72, 14, 70, 72, spread);
  leftFlood.addColorStop(0, 'rgba(241, 245, 249, 0.11)');
  leftFlood.addColorStop(0.32, 'rgba(245, 197, 24, 0.048)');
  leftFlood.addColorStop(1, 'rgba(5, 6, 8, 0)');
  ctx.fillStyle = leftFlood;
  ctx.fillRect(0, 0, vp.width, hBand);

  const rightFlood = ctx.createRadialGradient(vp.width - 70, 72, 14, vp.width - 70, 72, spread);
  rightFlood.addColorStop(0, 'rgba(241, 245, 249, 0.11)');
  rightFlood.addColorStop(0.32, 'rgba(245, 197, 24, 0.048)');
  rightFlood.addColorStop(1, 'rgba(5, 6, 8, 0)');
  ctx.fillStyle = rightFlood;
  ctx.fillRect(0, 0, vp.width, hBand);
}

function drawFullBleedStadiumBackdrop(
  ctx: CanvasRenderingContext2D,
  vp: ViewportDimensions,
  camera: Camera3D,
  customBg?: string
): void {
  ctx.fillStyle = customBg || FULL_BLEED_STADIUM_PALETTE.studioBg;
  ctx.fillRect(0, 0, vp.width, vp.height);

  const fitScale = Math.min(vp.width / 1080, vp.height / 1920);
  const topHorizon = project3D(0.5, -0.08, 0, camera, vp);
  const standBotY = Math.max(vp.height * 0.34, topHorizon.sy + 48 * fitScale);

  // 1. Atmospheric Night Stadium Sky & Softly Blurred Tiered Stands
  const skyGrad = ctx.createLinearGradient(0, 0, 0, vp.height);
  skyGrad.addColorStop(0, '#04070B');
  skyGrad.addColorStop(0.28, '#0A1219');
  skyGrad.addColorStop(0.65, '#071811');
  skyGrad.addColorStop(1, '#050F0B');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, vp.width, vp.height);

  // Softly blurred upper stadium bowl tiers (3 concentric arc tiers)
  ctx.save();
  for (let tier = 0; tier < 3; tier++) {
    const tY = standBotY - (tier + 1) * 78 * fitScale;
    const archSag = 38 * fitScale;
    ctx.beginPath();
    ctx.moveTo(-40, tY - archSag);
    ctx.quadraticCurveTo(vp.width * 0.5, tY + archSag, vp.width + 40, tY - archSag);
    ctx.lineTo(vp.width + 40, tY + 95 * fitScale);
    ctx.quadraticCurveTo(vp.width * 0.5, tY + archSag + 95 * fitScale, -40, tY + 95 * fitScale);
    ctx.closePath();
    const tierGrad = ctx.createLinearGradient(0, tY - archSag, 0, tY + 95 * fitScale);
    const baseShade = 12 + tier * 5;
    tierGrad.addColorStop(0, `rgba(${baseShade}, ${baseShade + 7}, ${baseShade + 15}, ${0.82 - tier * 0.12})`);
    tierGrad.addColorStop(1, `rgba(5, 8, 12, ${0.95 - tier * 0.1})`);
    ctx.fillStyle = tierGrad;
    ctx.fill();

    ctx.strokeStyle = `rgba(212, 175, 55, ${0.14 - tier * 0.035})`;
    ctx.lineWidth = Math.max(1.2, 2.0 * fitScale);
    ctx.stroke();
  }

  // Subtle out-of-focus crowd bokeh & stadium depth specks across stands
  let seed = 0x73f19b;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 120; i++) {
    const bx = rand() * vp.width;
    const by = Math.max(12, standBotY - (12 + rand() * 260) * fitScale);
    const br = (2.0 + rand() * 5.2) * fitScale;
    const isGold = rand() > 0.72;
    const isWarm = !isGold && rand() > 0.65;
    const alpha = 0.06 + rand() * 0.14;
    ctx.fillStyle = isGold
      ? `rgba(245, 197, 24, ${alpha})`
      : isWarm
        ? `rgba(248, 250, 252, ${alpha * 0.85})`
        : `rgba(148, 163, 184, ${alpha * 0.65})`;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dim stadium roof floodlight bokeh beams (left & right upper corners)
  const beamRadius = Math.max(vp.width, vp.height) * 0.42;
  for (const fx of [vp.width * 0.12, vp.width * 0.88]) {
    const fy = vp.height * 0.04;
    const fg = ctx.createRadialGradient(fx, fy, 8 * fitScale, fx, fy, beamRadius);
    fg.addColorStop(0, 'rgba(248, 250, 252, 0.18)');
    fg.addColorStop(0.24, 'rgba(245, 197, 24, 0.065)');
    fg.addColorStop(1, 'rgba(6, 9, 13, 0)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, vp.width, vp.height * 0.48);

    // Subtle soft lens bokeh dots at floodlight rig
    ctx.fillStyle = 'rgba(255, 250, 232, 0.18)';
    ctx.beginPath();
    ctx.arc(fx, fy + 16 * fitScale, 14 * fitScale, 0, Math.PI * 2);
    ctx.fill();
  }

  // Atmospheric turf sheen extending seamlessly down the sides & bottom so ZERO dead black margins exist
  const pitchGlow = ctx.createRadialGradient(
    vp.width * 0.5,
    vp.height * 0.56,
    40 * fitScale,
    vp.width * 0.5,
    vp.height * 0.56,
    Math.max(vp.width, vp.height) * 0.62
  );
  pitchGlow.addColorStop(0, 'rgba(16, 53, 36, 0.42)');
  pitchGlow.addColorStop(0.6, 'rgba(8, 28, 19, 0.35)');
  pitchGlow.addColorStop(1, 'rgba(5, 14, 10, 0.88)');
  ctx.fillStyle = pitchGlow;
  ctx.fillRect(0, Math.max(0, standBotY - 30 * fitScale), vp.width, vp.height);
  ctx.restore();
}

function drawPerimeterLedBoards(
  ctx: CanvasRenderingContext2D,
  camera: Camera3D,
  vp: ViewportDimensions,
  apX: number,
  apY: number,
  brandText = 'MAYDAN'
): void {
  const fitScale = Math.min(vp.width / 1080, vp.height / 1920);
  const boardH = 0.036;
  const topY = -apY - 0.008;
  const leftX = -apX - 0.006;
  const rightX = 1 + apX + 0.006;

  // Helper to draw glowing LED board strip with subtle gold MAYDAN branding
  const drawBoardStrip = (
    a: Coord,
    b: Coord,
    repeats: number,
    showText = true
  ) => {
    const pA0 = project3D(a.x, a.y, 0, camera, vp);
    const pB0 = project3D(b.x, b.y, 0, camera, vp);
    const pB1 = project3D(b.x, b.y, boardH, camera, vp);
    const pA1 = project3D(a.x, a.y, boardH, camera, vp);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pA0.sx, pA0.sy);
    ctx.lineTo(pB0.sx, pB0.sy);
    ctx.lineTo(pB1.sx, pB1.sy);
    ctx.lineTo(pA1.sx, pA1.sy);
    ctx.closePath();

    const grad = ctx.createLinearGradient(pA1.sx, pA1.sy, pA0.sx, pA0.sy);
    grad.addColorStop(0, '#0C1016');
    grad.addColorStop(0.5, '#070A0F');
    grad.addColorStop(1, '#040608');
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(212, 175, 55, 0.34)';
    ctx.lineWidth = Math.max(1.2, 1.8 * fitScale);
    ctx.stroke();

    if (showText) {
      for (let i = 0; i < repeats; i++) {
        const u = (i + 0.5) / repeats;
        const wx = lerp(a.x, b.x, u);
        const wy = lerp(a.y, b.y, u);
        const mid = project3D(wx, wy, boardH * 0.48, camera, vp);
        const segNext = project3D(
          lerp(a.x, b.x, Math.min(1, u + 0.08)),
          lerp(a.y, b.y, Math.min(1, u + 0.08)),
          boardH * 0.48,
          camera,
          vp
        );
        const ang = Math.atan2(segNext.sy - mid.sy, segNext.sx - mid.sx);
        ctx.save();
        ctx.translate(mid.sx, mid.sy);
        ctx.rotate(ang);
        ctx.direction = 'ltr';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const fSz = Math.max(8, Math.round(13 * mid.scale));
        ctx.font = `900 ${fSz}px "Montserrat", sans-serif`;
        ctx.fillStyle = 'rgba(245, 197, 24, 0.62)';
        ctx.shadowColor = 'rgba(245, 197, 24, 0.38)';
        ctx.shadowBlur = 6;
        ctx.fillText(brandText, 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  };

  drawBoardStrip({ x: leftX, y: topY }, { x: rightX, y: topY }, 4, true);
  drawBoardStrip({ x: leftX, y: topY }, { x: leftX, y: 1 + apY }, 5, true);
  drawBoardStrip({ x: rightX, y: topY }, { x: rightX, y: 1 + apY }, 5, true);
}

/**
 * 2. 3D Extruded Pitch Slab, Turf Mowing Stripes, Glowing 2-3-1 Watermark, & Markings
 */
function draw3DPitchSurface(
  ctx: CanvasRenderingContext2D,
  frame: MaydanFrameState,
  vp: ViewportDimensions,
  fullBleedMode = false
): void {
  const { camera } = frame;
  const is5v5 = frame.presetPitchType === '5v5';
  const isTurf = frame.pitchTheme === 'tactical-turf';
  const basePalette = fullBleedMode
    ? FULL_BLEED_STADIUM_PALETTE
    : isTurf
      ? TACTICAL_TURF_PALETTE
      : PITCH_SURFACE_PALETTE;
  const bp = frame.brandPalette;
  const palette = bp
    ? {
        studioBg: bp.studioBg || basePalette.studioBg,
        apronBase: bp.stripeEven || basePalette.apronBase,
        stripeEven: bp.stripeEven || basePalette.stripeEven,
        stripeOdd: bp.stripeOdd || basePalette.stripeOdd,
        skirtFront: basePalette.skirtFront,
        skirtSide: basePalette.skirtSide,
        lineStroke: bp.lineColor || basePalette.lineStroke,
      }
    : basePalette;
  const fitScale = Math.min(vp.width / 1080, vp.height / 1920);
  const apX = fullBleedMode ? 0.14 : 0.038;
  const apY = fullBleedMode ? 0.085 : 0.032;
  const slabZ = -0.028;

  const tl = { x: -apX, y: -apY };
  const tr = { x: 1 + apX, y: -apY };
  const br = { x: 1 + apX, y: 1 + apY };
  const bl = { x: -apX, y: 1 + apY };

  if (fullBleedMode) {
    drawPerimeterLedBoards(
      ctx,
      camera,
      vp,
      apX,
      apY,
      frame.broadcastHud?.topLeftBrand || 'MAYDAN'
    );
  }

  // Subtle drop shadow underneath floating 3D tactical pitch slab
  ctx.save();
  tracePoly3D(
    ctx,
    [
      { ...tl, z: slabZ - 0.014 },
      { ...tr, z: slabZ - 0.014 },
      { ...br, z: slabZ - 0.014 },
      { ...bl, z: slabZ - 0.014 },
    ],
    camera,
    true,
    vp
  );
  ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
  ctx.shadowBlur = 36;
  ctx.fill();
  ctx.restore();

  // 3D extruded pitch table skirt (front + left/right visible edges based on yaw)
  const edges: Array<[Coord, Coord, string]> = [
    [bl, br, palette.skirtFront],
    [tl, bl, palette.skirtSide],
    [tr, br, palette.skirtSide],
  ];
  for (const [p1, p2, fill] of edges) {
    ctx.save();
    tracePoly3D(
      ctx,
      [
        { x: p1.x, y: p1.y, z: 0 },
        { x: p2.x, y: p2.y, z: 0 },
        { x: p2.x, y: p2.y, z: slabZ },
        { x: p1.x, y: p1.y, z: slabZ },
      ],
      camera,
      true,
      vp
    );
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = isTurf ? 'rgba(245, 183, 0, 0.14)' : 'rgba(255, 255, 255, 0.055)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  // Apron base quad
  ctx.save();
  tracePoly3D(ctx, [tl, tr, br, bl], camera, true, vp);
  ctx.fillStyle = palette.apronBase;
  ctx.fill();
  ctx.strokeStyle = isTurf ? 'rgba(245, 183, 0, 0.22)' : 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Clip alternating mow stripes cleanly inside outer apron
  ctx.clip();

  const stripeCount = 12;
  for (let i = 0; i < stripeCount; i++) {
    const y0 = i / stripeCount;
    const y1 = (i + 1) / stripeCount;
    tracePoly3D(
      ctx,
      [
        { x: -apX, y: y0 },
        { x: 1 + apX, y: y0 },
        { x: 1 + apX, y: y1 },
        { x: -apX, y: y1 },
      ],
      camera,
      true,
      vp
    );
    ctx.fillStyle = i % 2 === 0 ? palette.stripeEven : palette.stripeOdd;
    ctx.fill();
  }

  // Subtle matte roughness micro-grain across pitch surface
  const mattePat = getObsidianMattePattern(ctx);
  if (mattePat) {
    ctx.fillStyle = mattePat;
    ctx.fillRect(0, 0, vp.width, vp.height);
  }

  // Stadium overhead lighting falloff + central broadcast floodlight pool
  const pTop = project3D(0.5, 0, 0, camera, vp);
  const pBot = project3D(0.5, 1, 0, camera, vp);
  const pMid = project3D(0.5, 0.48, 0, camera, vp);
  const turfSheen = ctx.createLinearGradient(pTop.sx, pTop.sy, pBot.sx, pBot.sy);
  if (isTurf) {
    turfSheen.addColorStop(0, 'rgba(255, 250, 225, 0.11)');
    turfSheen.addColorStop(0.45, 'rgba(16, 185, 129, 0.05)');
    turfSheen.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
  } else {
    turfSheen.addColorStop(0, 'rgba(248, 250, 252, 0.065)');
    turfSheen.addColorStop(0.45, 'rgba(255, 245, 210, 0.028)');
    turfSheen.addColorStop(1, 'rgba(0, 0, 0, 0.16)');
  }
  ctx.fillStyle = turfSheen;
  ctx.fillRect(0, 0, vp.width, vp.height);

  const floodRad = Math.max(vp.width, vp.height) * 0.42;
  const centerPool = ctx.createRadialGradient(pMid.sx, pMid.sy, 24, pMid.sx, pMid.sy, floodRad);
  centerPool.addColorStop(0, isTurf ? 'rgba(255, 250, 225, 0.08)' : 'rgba(255, 248, 224, 0.075)');
  centerPool.addColorStop(0.55, isTurf ? 'rgba(16, 185, 129, 0.025)' : 'rgba(148, 163, 184, 0.025)');
  centerPool.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = centerPool;
  ctx.fillRect(0, 0, vp.width, vp.height);

  // Translucent formation or anti-theft center-circle brand watermark projected flat on 3D turf
  if (frame.showGrass231Watermark > 0.01) {
    const cMid = project3D(0.5, 0.5, 0, camera, vp);
    const cRight = project3D(0.66, 0.5, 0, camera, vp);
    const cDown = project3D(0.5, 0.62, 0, camera, vp);
    const ux = (cRight.sx - cMid.sx) / (0.16 * fitScale);
    const uy = (cRight.sy - cMid.sy) / (0.16 * fitScale);
    const vx = (cDown.sx - cMid.sx) / (0.12 * fitScale);
    const vy = (cDown.sy - cMid.sy) / (0.12 * fitScale);

    ctx.save();
    ctx.transform(
      (ux / 792) * fitScale,
      (uy / 792) * fitScale,
      (vx / 1235) * fitScale,
      (vy / 1235) * fitScale,
      cMid.sx,
      cMid.sy
    );
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = frame.grassWatermarkText ?? '2-3-1';
    if (frame.grassWatermarkStyle === 'center-circle-brand') {
      // Anti-theft brand mark embedded cleanly INSIDE the 3D center circle (15%-20% opacity)
      ctx.globalAlpha = 0.185 * clamp01(frame.showGrass231Watermark);
      ctx.font = '900 44px "Montserrat", sans-serif';
      ctx.fillStyle = '#F4E5BE';
      ctx.shadowColor = 'rgba(212, 175, 55, 0.42)';
      ctx.shadowBlur = 10;
      ctx.fillText(label, 0, 0);
    } else {
      ctx.globalAlpha = 0.14 * frame.showGrass231Watermark;
      ctx.font = '800 144px "Montserrat", sans-serif';
      ctx.fillStyle = '#F5B700';
      ctx.shadowColor = 'rgba(245, 183, 0, 0.45)';
      ctx.shadowBlur = 18;
      ctx.fillText(label, 0, 0);
    }
    ctx.restore();
  }

  // Goal net burst glow on shot score
  if (frame.goalFlashOpacity > 0.01) {
    const gPt = project3D(0.47, 0.02, 0.04, camera, vp);
    const rad = 240 * gPt.scale;
    const g = ctx.createRadialGradient(gPt.sx, gPt.sy, 8, gPt.sx, gPt.sy, rad);
    g.addColorStop(0, `rgba(16, 185, 129, ${0.72 * frame.goalFlashOpacity})`);
    g.addColorStop(0.5, `rgba(245, 183, 0, ${0.34 * frame.goalFlashOpacity})`);
    g.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, vp.width, vp.height);
  }

  ctx.restore(); // End turf clip

  // Crisp 3D projected tactical pitch markings
  ctx.save();
  ctx.strokeStyle = palette.lineStroke;
  ctx.lineWidth = (isTurf ? 2.6 : 2.0) * fitScale;
  ctx.lineJoin = 'round';

  tracePoly3D(
    ctx,
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
    camera,
    true,
    vp
  );
  ctx.stroke();

  strokeLine3D(ctx, 0, 0.5, 0, 1, 0.5, 0, camera, vp);

  const circleRx = 0.148;
  const circleRy = circleRx / 1.56;
  drawArc3D(ctx, 0.5, 0.5, circleRx, circleRy, 0, Math.PI * 2, camera, 48, vp);

  const spot = project3D(0.5, 0.5, 0, camera, vp);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.beginPath();
  ctx.ellipse(spot.sx, spot.sy, 5 * spot.scale, 3.6 * spot.scale, 0, 0, Math.PI * 2);
  ctx.fill();

  if (is5v5) {
    // 5v5 Futsal penalty D-arcs + 6m/10m spots
    const dRx = 0.23;
    const dRy = 0.145;
    drawArc3D(ctx, 0.5, 0, dRx, dRy, 0.04 * Math.PI, 0.96 * Math.PI, camera, 28, vp);
    drawArc3D(ctx, 0.5, 1, dRx, dRy, 1.04 * Math.PI, 1.96 * Math.PI, camera, 28, vp);
    for (const py of [0.135, 0.865]) {
      const sp = project3D(0.5, py, 0, camera, vp);
      ctx.beginPath();
      ctx.ellipse(sp.sx, sp.sy, 4 * sp.scale, 3 * sp.scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const bx0 = 0.23;
    const bx1 = 0.77;
    const boxH = 0.165;
    tracePoly3D(ctx, [{ x: bx0, y: 0 }, { x: bx1, y: 0 }, { x: bx1, y: boxH }, { x: bx0, y: boxH }], camera, true, vp);
    ctx.stroke();
    tracePoly3D(
      ctx,
      [
        { x: bx0, y: 1 - boxH },
        { x: bx1, y: 1 - boxH },
        { x: bx1, y: 1 },
        { x: bx0, y: 1 },
      ],
      camera,
      true,
      vp
    );
    ctx.stroke();

    const sx0 = 0.36;
    const sx1 = 0.64;
    const sixH = 0.058;
    tracePoly3D(ctx, [{ x: sx0, y: 0 }, { x: sx1, y: 0 }, { x: sx1, y: sixH }, { x: sx0, y: sixH }], camera, true, vp);
    ctx.stroke();
    tracePoly3D(
      ctx,
      [
        { x: sx0, y: 1 - sixH },
        { x: sx1, y: 1 - sixH },
        { x: sx1, y: 1 },
        { x: sx0, y: 1 },
      ],
      camera,
      true,
      vp
    );
    ctx.stroke();

    const penRx = 0.105;
    const penRy = penRx / 1.56;
    drawArc3D(ctx, 0.5, 0.115, penRx, penRy, 0.22 * Math.PI, 0.78 * Math.PI, camera, 22, vp);
    drawArc3D(ctx, 0.5, 0.885, penRx, penRy, 1.22 * Math.PI, 1.78 * Math.PI, camera, 22, vp);

    for (const py of [0.115, 0.885]) {
      const sp = project3D(0.5, py, 0, camera, vp);
      ctx.beginPath();
      ctx.ellipse(sp.sx, sp.sy, 3.8 * sp.scale, 2.8 * sp.scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * 3. Real 3D Extruded Goalposts, Crossbars & Translucent Nets (with net-ripple animation)
 */
function draw3DGoal(
  ctx: CanvasRenderingContext2D,
  end: 'top' | 'bottom',
  camera: Camera3D,
  netRippleStrength: number,
  timeSec: number,
  vp: ViewportDimensions
): void {
  const gx0 = 0.41;
  const gx1 = 0.59;
  const yLine = end === 'top' ? 0 : 1;
  const yBack = end === 'top' ? -0.042 : 1.042;
  const goalZ = 0.088;
  const ripple = netRippleStrength;

  const evalBackPt = (u: number, v: number): { x: number; y: number; z: number } => {
    const x = lerp(gx0, gx1, u);
    const z = lerp(0, goalZ, v);
    const dir = end === 'top' ? -1 : 1;
    const wave =
      ripple > 0.01
        ? Math.sin(u * Math.PI) *
          Math.sin(v * Math.PI) *
          Math.sin(timeSec * 28 - u * 7) *
          0.018 *
          ripple
        : 0;
    const pushBack = ripple > 0.01 ? dir * 0.014 * ripple * Math.sin(u * Math.PI) * Math.sin(v * Math.PI) : 0;
    return { x, y: yBack + wave + pushBack, z };
  };

  ctx.save();

  const rippleRgb = end === 'bottom' ? '248, 113, 113' : '110, 231, 183';
  const netFill = ripple > 0.05 ? `rgba(${rippleRgb}, ${0.14 + ripple * 0.14})` : 'rgba(226, 232, 240, 0.075)';
  const netLine = ripple > 0.05 ? `rgba(${rippleRgb}, ${0.32 + ripple * 0.25})` : 'rgba(226, 232, 240, 0.19)';

  tracePoly3D(
    ctx,
    [evalBackPt(0, 0), evalBackPt(1, 0), evalBackPt(1, 1), evalBackPt(0, 1)],
    camera,
    true,
    vp
  );
  ctx.fillStyle = netFill;
  ctx.fill();

  tracePoly3D(
    ctx,
    [
      { x: gx0, y: yLine, z: goalZ },
      { x: gx1, y: yLine, z: goalZ },
      evalBackPt(1, 1),
      evalBackPt(0, 1),
    ],
    camera,
    true,
    vp
  );
  ctx.fillStyle = netFill;
  ctx.fill();

  for (const gx of [gx0, gx1]) {
    const u = gx === gx0 ? 0 : 1;
    tracePoly3D(
      ctx,
      [
        { x: gx, y: yLine, z: 0 },
        { x: gx, y: yLine, z: goalZ },
        evalBackPt(u, 1),
        evalBackPt(u, 0),
      ],
      camera,
      true,
      vp
    );
    ctx.fillStyle = 'rgba(226, 232, 240, 0.06)';
    ctx.fill();
  }

  ctx.strokeStyle = netLine;
  ctx.lineWidth = 1.1;

  const cols = 8;
  for (let i = 0; i <= cols; i++) {
    const u = i / cols;
    ctx.beginPath();
    for (let j = 0; j <= 4; j++) {
      const pt = evalBackPt(u, j / 4);
      const sp = project3D(pt.x, pt.y, pt.z, camera, vp);
      if (j === 0) ctx.moveTo(sp.sx, sp.sy);
      else ctx.lineTo(sp.sx, sp.sy);
    }
    ctx.stroke();

    const topBack = evalBackPt(u, 1);
    strokeLine3D(ctx, lerp(gx0, gx1, u), yLine, goalZ, topBack.x, topBack.y, topBack.z, camera, vp);
  }

  const rows = 4;
  for (let j = 1; j <= rows; j++) {
    const v = j / rows;
    ctx.beginPath();
    for (let i = 0; i <= cols; i++) {
      const pt = evalBackPt(i / cols, v);
      const sp = project3D(pt.x, pt.y, pt.z, camera, vp);
      if (i === 0) ctx.moveTo(sp.sx, sp.sy);
      else ctx.lineTo(sp.sx, sp.sy);
    }
    ctx.stroke();

    strokeLine3D(ctx, gx0, yLine, goalZ * v, gx0, yBack, goalZ * v, camera, vp);
    strokeLine3D(ctx, gx1, yLine, goalZ * v, gx1, yBack, goalZ * v, camera, vp);
  }

  ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
  ctx.lineWidth = 2;
  strokeLine3D(ctx, gx0, yBack, 0, gx0, yBack, goalZ, camera, vp);
  strokeLine3D(ctx, gx1, yBack, 0, gx1, yBack, goalZ, camera, vp);
  strokeLine3D(ctx, gx0, yBack, 0, gx1, yBack, 0, camera, vp);
  strokeLine3D(ctx, gx0, yLine, 0, gx0, yBack, 0, camera, vp);
  strokeLine3D(ctx, gx1, yLine, 0, gx1, yBack, 0, camera, vp);

  const refScale = project3D(0.5, yLine, goalZ * 0.5, camera, vp).scale;
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = Math.max(3.0, 4.4 * refScale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(255, 255, 255, 0.35)';
  ctx.shadowBlur = 8;

  const pLBot = project3D(gx0, yLine, 0, camera, vp);
  const pLTop = project3D(gx0, yLine, goalZ, camera, vp);
  const pRTop = project3D(gx1, yLine, goalZ, camera, vp);
  const pRBot = project3D(gx1, yLine, 0, camera, vp);
  ctx.beginPath();
  ctx.moveTo(pLBot.sx, pLBot.sy);
  ctx.lineTo(pLTop.sx, pLTop.sy);
  ctx.lineTo(pRTop.sx, pRTop.sy);
  ctx.lineTo(pRBot.sx, pRBot.sy);
  ctx.stroke();

  ctx.restore();
}

function draw3DVisionCone(
  ctx: CanvasRenderingContext2D,
  cone: VisionConeVisual,
  camera: Camera3D,
  vp: ViewportDimensions
): void {
  if (cone.opacity <= 0.02) return;
  const origin = project3D(cone.x, cone.y, 0.002, camera, vp);
  const steps = 14;
  const pts: Coord[] = [{ x: cone.x, y: cone.y }];
  for (let i = 0; i <= steps; i++) {
    const a = cone.facingRad - cone.spreadRad * 0.5 + (i / steps) * cone.spreadRad;
    pts.push({
      x: cone.x + Math.cos(a) * cone.range,
      y: cone.y + Math.sin(a) * (cone.range / 1.56),
    });
  }
  const farTip = project3D(
    cone.x + Math.cos(cone.facingRad) * cone.range,
    cone.y + Math.sin(cone.facingRad) * (cone.range / 1.56),
    0.002,
    camera,
    vp
  );

  ctx.save();
  ctx.globalAlpha = cone.opacity;
  const grad = ctx.createLinearGradient(origin.sx, origin.sy, farTip.sx, farTip.sy);
  if (cone.color === 'emerald') {
    grad.addColorStop(0, 'rgba(52, 211, 153, 0.34)');
    grad.addColorStop(1, 'rgba(52, 211, 153, 0.02)');
  } else if (cone.color === 'red') {
    grad.addColorStop(0, 'rgba(239, 68, 68, 0.36)');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0.03)');
  } else if (cone.color === 'white') {
    grad.addColorStop(0, 'rgba(248, 250, 252, 0.36)');
    grad.addColorStop(0.65, 'rgba(226, 232, 240, 0.16)');
    grad.addColorStop(1, 'rgba(226, 232, 240, 0.02)');
  } else {
    grad.addColorStop(0, 'rgba(245, 183, 0, 0.34)');
    grad.addColorStop(1, 'rgba(245, 183, 0, 0.02)');
  }

  tracePoly3D(ctx, pts, camera, true, vp);
  ctx.fillStyle = grad;
  ctx.fill();

  if (cone.strokeBorder) {
    ctx.strokeStyle =
      cone.color === 'red'
        ? 'rgba(248, 113, 113, 0.65)'
        : cone.color === 'white'
          ? 'rgba(248, 250, 252, 0.52)'
          : 'rgba(245, 183, 0, 0.55)';
    ctx.lineWidth = Math.max(1.5, 2.0 * origin.scale);
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function draw3DZoneBox(
  ctx: CanvasRenderingContext2D,
  box: TurfZoneBoxVisual,
  camera: Camera3D,
  timeSec: number,
  vp: ViewportDimensions
): void {
  if (box.opacity <= 0.02) return;
  const drawProg = clamp01(box.progress ?? 1);
  if (drawProg <= 0.02) return;
  const rgb =
    box.tone === 'red' ? '239, 68, 68' : box.tone === 'emerald' ? '16, 185, 129' : '245, 183, 0';
  const pulseAlpha = 0.72 + box.pulse * 0.28;

  ctx.save();
  ctx.globalAlpha = box.opacity;
  const corners = [
    { x: box.xMin, y: box.yMin, z: 0.003 },
    { x: box.xMax, y: box.yMin, z: 0.003 },
    { x: box.xMax, y: box.yMax, z: 0.003 },
    { x: box.xMin, y: box.yMax, z: 0.003 },
  ];
  tracePoly3D(ctx, corners, camera, true, vp);
  ctx.fillStyle = `rgba(${rgb}, ${(0.18 + box.pulse * 0.14) * clamp01(drawProg * 1.15)})`;
  ctx.fill();

  ctx.strokeStyle = `rgba(${rgb}, ${pulseAlpha})`;
  ctx.lineWidth = 3.2;
  ctx.setLineDash([12, 8]);
  ctx.lineDashOffset = -timeSec * 36;
  if (drawProg >= 0.995) {
    ctx.stroke();
  } else {
    const segTotal = 4;
    const activeSegs = drawProg * segTotal;
    ctx.beginPath();
    for (let s = 0; s < segTotal; s++) {
      const segFrac = clamp01(activeSegs - s);
      if (segFrac <= 0) break;
      const cA = corners[s]!;
      const cB = corners[(s + 1) % segTotal]!;
      const pA = project3D(cA.x, cA.y, cA.z, camera, vp);
      const pB = project3D(
        lerp(cA.x, cB.x, segFrac),
        lerp(cA.y, cB.y, segFrac),
        cA.z,
        camera,
        vp
      );
      if (s === 0) ctx.moveTo(pA.sx, pA.sy);
      else ctx.lineTo(pA.sx, pA.sy);
      ctx.lineTo(pB.sx, pB.sy);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);

  if (box.label) {
    const isCompactBox = box.yMax - box.yMin <= 0.25;
    const labelY = isCompactBox ? box.yMin - 0.032 : lerp(box.yMin, box.yMax, 0.78);
    const labelZ = isCompactBox ? 0.045 : 0.015;
    const anchor = project3D((box.xMin + box.xMax) * 0.5, labelY, labelZ, camera, vp);
    const s = Math.max(0.75, Math.min(1.15, anchor.scale));
    const isLtrZone = !/[\u0600-\u06FF]/.test(box.label);
    ctx.direction = isLtrZone ? 'ltr' : 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = Math.round((isCompactBox ? (isLtrZone ? 20 : 22) : (isLtrZone ? 22 : 25)) * s);
    ctx.font = isLtrZone
      ? `800 ${fontSize}px "Montserrat", "Inter", sans-serif`
      : `800 ${fontSize}px "Cairo", "Tajawal", sans-serif`;
    if (isCompactBox) {
      const tw = ctx.measureText(box.label).width;
      const pw = tw + 24 * s;
      const ph = 34 * s;
      ctx.fillStyle = 'rgba(9, 11, 14, 0.88)';
      ctx.strokeStyle = `rgba(${rgb}, 0.9)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(anchor.sx - pw * 0.5, anchor.sy - ph * 0.5, pw, ph, 8 * s);
      ctx.fill();
      ctx.stroke();
    }
    ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(box.label, anchor.sx, anchor.sy);
  }

  ctx.restore();
}

/**
 * 4. 3D Turf Tactical Overlays (Zone Boxes, Vision Cones, Corridor, Triangles, Lines, Arrows, Sprint Trails)
 */
function draw3DTacticalOverlays(
  ctx: CanvasRenderingContext2D,
  frame: MaydanFrameState,
  vp: ViewportDimensions
): void {
  const { camera } = frame;

  // 4.0 Vision cones & 3D glowing turf zone boxes
  if (frame.visionCones) {
    for (const cone of frame.visionCones) {
      draw3DVisionCone(ctx, cone, camera, vp);
    }
  }
  if (frame.zoneBoxes) {
    const isArMode = frame.textDirection !== 'ltr';
    for (const box of frame.zoneBoxes) {
      const safeBox =
        isArMode && box.label
          ? { ...box, label: ensureArabicCanvasLabel(box.label) }
          : box;
      draw3DZoneBox(ctx, safeBox, camera, frame.timeSec, vp);
    }
  }
  if (frame.shieldArc && frame.shieldArc.opacity > 0.02) {
    const arc = frame.shieldArc;
    const isEmerald = arc.color === 'emerald';
    const steps = 18;
    const halfSpan = Math.PI * 0.56;
    ctx.save();
    ctx.globalAlpha = arc.opacity;
    ctx.strokeStyle = isEmerald ? '#10B981' : '#F5B700';
    ctx.shadowColor = isEmerald ? 'rgba(16, 185, 129, 0.85)' : 'rgba(245, 183, 0, 0.85)';
    ctx.shadowBlur = 14;
    ctx.lineCap = 'round';
    const centerProj = project3D(arc.x, arc.y, 0.008, camera, vp);
    ctx.lineWidth = Math.max(4, 6.8 * centerProj.scale);
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const ang = arc.facingRad - halfSpan + (i / steps) * (halfSpan * 2);
      const px = arc.x + Math.cos(ang) * arc.radius;
      const py = arc.y + Math.sin(ang) * arc.radius;
      const sp = project3D(px, py, 0.008, camera, vp);
      if (i === 0) ctx.moveTo(sp.sx, sp.sy);
      else ctx.lineTo(sp.sx, sp.sy);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = isEmerald ? 'rgba(209, 250, 229, 0.88)' : 'rgba(255, 245, 200, 0.85)';
    ctx.lineWidth = Math.max(1.5, 2.2 * centerProj.scale);
    ctx.stroke();
    ctx.restore();
  }

  // 4a. Glowing soft emerald central corridor projected on turf
  if (frame.corridor && frame.corridor.opacity > 0.01) {
    const { xMin, xMax, yMin, yMax, opacity } = frame.corridor;
    const pTop = project3D((xMin + xMax) / 2, yMin, 0.002, camera, vp);
    const pBot = project3D((xMin + xMax) / 2, yMax, 0.002, camera, vp);

    ctx.save();
    ctx.globalAlpha = opacity;
    const corrGrad = ctx.createLinearGradient(pBot.sx, pBot.sy, pTop.sx, pTop.sy);
    corrGrad.addColorStop(0, 'rgba(16, 185, 129, 0.08)');
    corrGrad.addColorStop(0.5, 'rgba(16, 185, 129, 0.26)');
    corrGrad.addColorStop(1, 'rgba(16, 185, 129, 0.38)');

    tracePoly3D(
      ctx,
      [
        { x: xMin, y: yMin, z: 0.002 },
        { x: xMax, y: yMin, z: 0.002 },
        { x: xMax, y: yMax, z: 0.002 },
        { x: xMin, y: yMax, z: 0.002 },
      ],
      camera,
      true,
      vp
    );
    ctx.fillStyle = corrGrad;
    ctx.fill();

    ctx.strokeStyle = 'rgba(52, 211, 153, 0.78)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([12, 9]);
    ctx.lineDashOffset = -frame.timeSec * 42;
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(110, 231, 183, 0.52)';
    ctx.lineWidth = 3;
    const midX = (xMin + xMax) / 2;
    const spanY = yMax - yMin;
    for (let i = 0; i < 3; i++) {
      const cy = yMax - 0.04 - ((i / 3 + (frame.timeSec * 0.45) % 1) % 1) * (spanY - 0.06);
      if (cy > yMin + 0.025 && cy < yMax - 0.02) {
        const l = project3D(midX - 0.032, cy + 0.018, 0.003, camera, vp);
        const m = project3D(midX, cy - 0.008, 0.003, camera, vp);
        const r = project3D(midX + 0.032, cy + 0.018, 0.003, camera, vp);
        ctx.beginPath();
        ctx.moveTo(l.sx, l.sy);
        ctx.lineTo(m.sx, m.sy);
        ctx.lineTo(r.sx, r.sy);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 4b. Translucent golden 3D passing triangles & progressive zone polygons
  for (const poly of frame.polygons) {
    if (poly.opacity <= 0.01 || poly.points.length < 3) continue;
    const polyProg = clamp01(poly.progress ?? 1);
    if (polyProg <= 0.02) continue;
    ctx.save();
    ctx.globalAlpha = poly.opacity;
    tracePoly3D(
      ctx,
      poly.points.map((pt) => ({ x: pt.x, y: pt.y, z: 0.002 })),
      camera,
      true,
      vp
    );
    ctx.save();
    ctx.globalAlpha = poly.opacity * clamp01(polyProg * 1.15);
    ctx.fillStyle = poly.fill;
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = poly.stroke;
    ctx.lineWidth = 3.0;
    if (polyProg >= 0.995) {
      ctx.stroke();
    } else {
      const n = poly.points.length;
      const activeEdges = polyProg * n;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const edgeFrac = clamp01(activeEdges - i);
        if (edgeFrac <= 0) break;
        const aPt = poly.points[i]!;
        const bPt = poly.points[(i + 1) % n]!;
        const pA = project3D(aPt.x, aPt.y, 0.002, camera, vp);
        const pB = project3D(lerp(aPt.x, bPt.x, edgeFrac), lerp(aPt.y, bPt.y, edgeFrac), 0.002, camera, vp);
        if (i === 0) ctx.moveTo(pA.sx, pA.sy);
        else ctx.lineTo(pA.sx, pA.sy);
        ctx.lineTo(pB.sx, pB.sy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4c. Subtle animated sprint trails behind fast-moving players (LW, RW, ST)
  for (const tok of frame.tokens) {
    if (tok.trail.length < 2) continue;
    ctx.save();
    const pts = [{ x: tok.x, y: tok.y }, ...tok.trail];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = project3D(pts[i]!.x, pts[i]!.y, 0.003, camera, vp);
      const b = project3D(pts[i + 1]!.x, pts[i + 1]!.y, 0.003, camera, vp);
      const fade = ((pts.length - 1 - i) / pts.length) * 0.42 * tok.opacity;
      ctx.strokeStyle = `rgba(245, 183, 0, ${fade})`;
      ctx.lineWidth = Math.max(2, (12 - i * 1.9) * a.scale);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4d. Tactical turf lines
  for (const ln of frame.lines) {
    if (ln.opacity <= 0.01 || ln.progress <= 0.01) continue;
    const ex = lerp(ln.from.x, ln.to.x, ln.progress);
    const ey = lerp(ln.from.y, ln.to.y, ln.progress);
    const a = project3D(ln.from.x, ln.from.y, 0.003, camera, vp);
    const b = project3D(ex, ey, 0.003, camera, vp);

    ctx.save();
    ctx.globalAlpha = ln.opacity;
    ctx.lineWidth = ln.width * ((a.scale + b.scale) * 0.5);
    ctx.lineCap = 'round';

    const strokeColor =
      ln.color === 'red'
        ? '#EF4444'
        : ln.color === 'emerald'
          ? '#10B981'
          : ln.color === 'gray'
            ? '#64748B'
            : '#F5B700';
    ctx.strokeStyle = strokeColor;
    ctx.shadowColor =
      ln.color === 'red'
        ? 'rgba(239, 68, 68, 0.55)'
        : ln.color === 'emerald'
          ? 'rgba(16, 185, 129, 0.65)'
          : ln.color === 'gray'
            ? 'rgba(100, 116, 139, 0.25)'
            : 'rgba(245, 183, 0, 0.6)';
    ctx.shadowBlur = ln.color === 'gray' ? 2 : ln.dashed ? 8 : 14;

    if (ln.dashed) {
      ctx.setLineDash([14, 10]);
      ctx.lineDashOffset = -frame.timeSec * 38;
    }

    ctx.beginPath();
    ctx.moveTo(a.sx, a.sy);
    ctx.lineTo(b.sx, b.sy);
    ctx.stroke();
    ctx.restore();
  }

  // 4e. Animated dotted pass-preview anticipation arcs on 3D turf (0.35s before key passes/shots)
  for (const preview of frame.passPreviews) {
    if (preview.opacity <= 0.01 || preview.points.length < 2) continue;
    draw3DPassPreviewArc(ctx, preview, camera, frame.timeSec, vp);
  }

  // 4f. Motion / Threat arrows projected on turf
  for (const arrow of frame.arrows) {
    if (arrow.opacity <= 0.01 || arrow.progress <= 0.02 || arrow.points.length < 2) continue;
    draw3DArrow(ctx, arrow, camera, frame.timeSec, vp);
  }
}

function sampleCurvePoints(points: Coord[], steps: number): Coord[] {
  const out: Coord[] = [];
  if (points.length === 2) {
    const p0 = points[0]!;
    const p1 = points[1]!;
    for (let i = 0; i <= steps; i++) {
      const s = i / steps;
      out.push({ x: lerp(p0.x, p1.x, s), y: lerp(p0.y, p1.y, s) });
    }
  } else if (points.length >= 3) {
    const p0 = points[0]!;
    const p1 = points[1]!;
    const p2 = points[2]!;
    for (let i = 0; i <= steps; i++) {
      const s = i / steps;
      const mt = 1 - s;
      out.push({
        x: mt * mt * p0.x + 2 * mt * s * p1.x + s * s * p2.x,
        y: mt * mt * p0.y + 2 * mt * s * p1.y + s * s * p2.y,
      });
    }
  }
  return out;
}

function draw3DPassPreviewArc(
  ctx: CanvasRenderingContext2D,
  preview: PassPreviewArcVisual,
  camera: Camera3D,
  timeSec: number,
  vp: ViewportDimensions
): void {
  const worldPts = sampleCurvePoints(preview.points, 22);
  if (worldPts.length < 2) return;
  const screenPts = worldPts.map((pt) => project3D(pt.x, pt.y, 0.004, camera, vp));
  const strokeHex =
    preview.color === 'red' ? '#F87171' : preview.color === 'emerald' ? '#34D399' : '#F5B700';

  ctx.save();
  ctx.globalAlpha = preview.opacity;
  ctx.strokeStyle = strokeHex;
  ctx.lineWidth = 3.2 * (screenPts[0]?.scale ?? 1);
  ctx.lineCap = 'round';
  ctx.setLineDash([7, 11]);
  ctx.lineDashOffset = -timeSec * 64;
  ctx.shadowColor =
    preview.color === 'red'
      ? 'rgba(239, 68, 68, 0.65)'
      : preview.color === 'emerald'
        ? 'rgba(16, 185, 129, 0.65)'
        : 'rgba(245, 183, 0, 0.65)';
  ctx.shadowBlur = 10;

  ctx.beginPath();
  screenPts.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.sx, pt.sy);
    else ctx.lineTo(pt.sx, pt.sy);
  });
  ctx.stroke();

  const pulseIdx = Math.min(
    screenPts.length - 1,
    Math.max(0, Math.floor(clamp01(preview.pulsePhase) * (screenPts.length - 1)))
  );
  const pulsePt = screenPts[pulseIdx]!;
  ctx.setLineDash([]);
  ctx.fillStyle = strokeHex;
  ctx.beginPath();
  ctx.arc(pulsePt.sx, pulsePt.sy, 5.5 * pulsePt.scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function draw3DTurfBadge(
  ctx: CanvasRenderingContext2D,
  badge: TurfBadgeVisual,
  camera: Camera3D,
  vp: ViewportDimensions,
  isArMode = false
): void {
  if (badge.opacity <= 0.02) return;
  const displayText = isArMode ? ensureArabicCanvasLabel(badge.text) : badge.text.trim();
  if (!displayText) return;
  const anchor = project3D(badge.x, badge.y, badge.z, camera, vp);
  const pulseScale = 0.96 + badge.pulse * 0.08;
  const s = Math.max(0.6, Math.min(1.22, anchor.scale)) * pulseScale;

  const boxW = (displayText.length >= 5 ? 148 : 112) * s;
  const boxH = 44 * s;
  const x = anchor.sx - boxW / 2;
  const y = anchor.sy - boxH / 2;
  const r = 10 * s;

  const borderHex =
    badge.tone === 'red' ? '#EF4444' : badge.tone === 'emerald' ? '#10B981' : '#F5B700';
  const fillHex =
    badge.tone === 'red'
      ? 'rgba(28, 10, 14, 0.92)'
      : badge.tone === 'emerald'
        ? 'rgba(8, 24, 18, 0.92)'
        : 'rgba(22, 18, 9, 0.92)';

  ctx.save();
  ctx.globalAlpha = badge.opacity;
  ctx.shadowColor =
    badge.tone === 'red'
      ? `rgba(239, 68, 68, ${0.55 + badge.pulse * 0.35})`
      : 'rgba(245, 183, 0, 0.55)';
  ctx.shadowBlur = 18 * s;

  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, r);
  ctx.fillStyle = fillHex;
  ctx.fill();
  ctx.lineWidth = Math.max(2, 2.5 * s);
  ctx.strokeStyle = borderHex;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(anchor.sx - 7 * s, y + boxH - 1);
  ctx.lineTo(anchor.sx, y + boxH + 8 * s);
  ctx.lineTo(anchor.sx + 7 * s, y + boxH - 1);
  ctx.closePath();
  ctx.fillStyle = borderHex;
  ctx.fill();

  const hasArabic = /[\u0600-\u06FF]/.test(displayText);
  ctx.direction = hasArabic ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = hasArabic
    ? `800 ${Math.round(21 * s)}px "Cairo", "Tajawal", sans-serif`
    : `800 ${Math.round(23 * s)}px "Montserrat", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowBlur = 0;
  ctx.fillText(displayText, anchor.sx, anchor.sy + 1);
  ctx.restore();
}

function draw3DArrow(
  ctx: CanvasRenderingContext2D,
  arrow: CurvedArrowVisual,
  camera: Camera3D,
  timeSec: number,
  vp: ViewportDimensions
): void {
  const sampled: Array<{ sx: number; sy: number; scale: number }> = [];
  const steps = 26;

  if (arrow.points.length === 2) {
    const p0 = arrow.points[0]!;
    const p1 = arrow.points[1]!;
    for (let i = 0; i <= steps; i++) {
      const s = (i / steps) * arrow.progress;
      sampled.push(project3D(lerp(p0.x, p1.x, s), lerp(p0.y, p1.y, s), 0.003, camera, vp));
    }
  } else {
    const p0 = arrow.points[0]!;
    const p1 = arrow.points[1]!;
    const p2 = arrow.points[2]!;
    for (let i = 0; i <= steps; i++) {
      const s = (i / steps) * arrow.progress;
      const mt = 1 - s;
      const x = mt * mt * p0.x + 2 * mt * s * p1.x + s * s * p2.x;
      const y = mt * mt * p0.y + 2 * mt * s * p1.y + s * s * p2.y;
      sampled.push(project3D(x, y, 0.003, camera, vp));
    }
  }

  if (sampled.length < 2) return;

  ctx.save();
  ctx.globalAlpha = arrow.opacity;
  const strokeHex =
    arrow.color === 'red'
      ? '#EF4444'
      : arrow.color === 'emerald'
        ? '#10B981'
        : arrow.color === 'blue'
          ? '#38BDF8'
          : arrow.color === 'white'
            ? '#E2E8F0'
            : '#F5B700';
  ctx.strokeStyle = strokeHex;
  ctx.fillStyle = strokeHex;
  const midScale = sampled[Math.floor(sampled.length / 2)]?.scale ?? 1;
  ctx.lineWidth = Math.max(3, 4.8 * midScale);
  ctx.lineCap = 'round';
  ctx.shadowColor =
    arrow.color === 'red'
      ? 'rgba(239, 68, 68, 0.58)'
      : arrow.color === 'emerald'
        ? 'rgba(16, 185, 129, 0.58)'
        : arrow.color === 'blue'
          ? 'rgba(56, 189, 248, 0.58)'
          : arrow.color === 'white'
            ? 'rgba(226, 232, 240, 0.45)'
            : 'rgba(212, 175, 55, 0.62)';
  ctx.shadowBlur = 9;

  if (arrow.dashed) {
    ctx.setLineDash([12, 9]);
    ctx.lineDashOffset = -timeSec * 44;
  }

  ctx.beginPath();
  sampled.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.sx, pt.sy);
    else ctx.lineTo(pt.sx, pt.sy);
  });
  ctx.stroke();

  // Lightweight crisp broadcast inner sheen (zero shadowBlur overhead)
  if (!arrow.dashed) {
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = Math.max(1.2, 1.5 * midScale);
    ctx.stroke();
    ctx.restore();
  }

  if (arrow.progress > 0.14) {
    const tip = sampled[sampled.length - 1]!;
    const prev = sampled[Math.max(0, sampled.length - 3)]!;
    const ang = Math.atan2(tip.sy - prev.sy, tip.sx - prev.sx);
    const head = 16 * tip.scale;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(tip.sx + Math.cos(ang) * 4, tip.sy + Math.sin(ang) * 4);
    ctx.lineTo(tip.sx - head * Math.cos(ang - Math.PI / 6), tip.sy - head * Math.sin(ang - Math.PI / 6));
    ctx.lineTo(tip.sx - head * Math.cos(ang + Math.PI / 6), tip.sy - head * Math.sin(ang + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 5. Glowing 3D Semi-Transparent Vertical Energy Wall/Barrier
 */
function draw3DEnergyWallSegment(
  ctx: CanvasRenderingContext2D,
  pA: Coord,
  pB: Coord,
  strength: number,
  camera: Camera3D,
  timeSec: number,
  isCenterSpan: boolean,
  wallColor: 'emerald-gold' | 'red',
  vp: ViewportDimensions
): void {
  if (strength <= 0.02) return;
  const wallH = 0.098 * strength;

  const botA = project3D(pA.x, pA.y, 0.002, camera, vp);
  const botB = project3D(pB.x, pB.y, 0.002, camera, vp);
  const topA = project3D(pA.x, pA.y, wallH, camera, vp);
  const topB = project3D(pB.x, pB.y, wallH, camera, vp);

  ctx.save();
  ctx.globalAlpha = strength;

  const midBotX = (botA.sx + botB.sx) / 2;
  const midBotY = (botA.sy + botB.sy) / 2;
  const midTopX = (topA.sx + topB.sx) / 2;
  const midTopY = (topA.sy + topB.sy) / 2;

  const grad = ctx.createLinearGradient(midBotX, midBotY, midTopX, midTopY);
  if (wallColor === 'red') {
    grad.addColorStop(0, 'rgba(225, 29, 72, 0.52)');
    grad.addColorStop(0.55, 'rgba(239, 68, 68, 0.28)');
    grad.addColorStop(1, 'rgba(239, 68, 68, 0.06)');
  } else if (isCenterSpan) {
    grad.addColorStop(0, 'rgba(245, 183, 0, 0.42)');
    grad.addColorStop(0.5, 'rgba(16, 185, 129, 0.24)');
    grad.addColorStop(1, 'rgba(245, 183, 0, 0.06)');
  } else {
    grad.addColorStop(0, 'rgba(16, 185, 129, 0.44)');
    grad.addColorStop(0.55, 'rgba(52, 211, 153, 0.22)');
    grad.addColorStop(1, 'rgba(52, 211, 153, 0.05)');
  }

  ctx.beginPath();
  ctx.moveTo(botA.sx, botA.sy);
  ctx.lineTo(botB.sx, botB.sy);
  ctx.lineTo(topB.sx, topB.sy);
  ctx.lineTo(topA.sx, topA.sy);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  const scanPhase = (timeSec * 0.9) % 1;
  const scanZ = wallH * scanPhase;
  const sA = project3D(pA.x, pA.y, scanZ, camera, vp);
  const sB = project3D(pB.x, pB.y, scanZ, camera, vp);
  ctx.strokeStyle =
    wallColor === 'red'
      ? `rgba(254, 202, 202, ${0.65 * (1 - scanPhase)})`
      : isCenterSpan
        ? `rgba(255, 218, 92, ${0.55 * (1 - scanPhase)})`
        : `rgba(110, 231, 183, ${0.55 * (1 - scanPhase)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sA.sx, sA.sy);
  ctx.lineTo(sB.sx, sB.sy);
  ctx.stroke();

  ctx.strokeStyle =
    wallColor === 'red'
      ? 'rgba(248, 113, 113, 0.92)'
      : isCenterSpan
        ? 'rgba(245, 183, 0, 0.88)'
        : 'rgba(52, 211, 153, 0.85)';
  ctx.lineWidth = 3;
  ctx.shadowColor =
    wallColor === 'red'
      ? 'rgba(239, 68, 68, 0.82)'
      : isCenterSpan
        ? 'rgba(245, 183, 0, 0.7)'
        : 'rgba(16, 185, 129, 0.75)';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(topA.sx, topA.sy);
  ctx.lineTo(topB.sx, topB.sy);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.globalAlpha = strength * 0.65;
  ctx.beginPath();
  ctx.moveTo(botA.sx, botA.sy);
  ctx.lineTo(topA.sx, topA.sy);
  ctx.moveTo(botB.sx, botB.sy);
  ctx.lineTo(topB.sx, topB.sy);
  ctx.stroke();

  ctx.restore();
}

function stripPositionAcronymFromAboveLabel(text: string, isArMode = true): string {
  if (isArMode || /[\u0600-\u06FF]/.test(text)) {
    return ensureArabicCanvasLabel(text);
  }
  return text
    .replace(/\s*[·\-|]\s*(GK|LCB|RCB|CB|LB|RB|LWB|RWB|CDM|DM|LCM|RCM|CM|CAM|AM|LM|RM|LW|RW|ST|CF|SS|DEF|MID|FWD)\b/gi, '')
    .trim();
}

/**
 * 6. 3D Elevated Player Discs (Cylinder Thickness + Grounded Drop Shadow + Glowing Directional Turf Rings)
 */
function draw3DToken(
  ctx: CanvasRenderingContext2D,
  tok: TokenVisual,
  camera: Camera3D,
  vp: ViewportDimensions,
  useCrimsonOpponents: boolean,
  isArMode = true,
  broadcastStyle = false
): void {
  const numericLabel = resolveStandardPositionNumber({
    label: tok.label,
    id: tok.id,
    x: tok.x,
    y: tok.y,
    team: tok.team,
  });
  const basePt = project3D(tok.x, tok.y, 0, camera, vp);
  const discHeight = broadcastStyle
    ? tok.team === 'gold'
      ? 0.026
      : 0.021
    : tok.team === 'gold'
      ? 0.02
      : 0.015;
  const topPt = project3D(tok.x, tok.y, discHeight, camera, vp);

  const pitchRad = (Math.max(22, Math.min(90, camera.pitchDeg)) * Math.PI) / 180;
  const tiltSquash = Math.max(0.52, Math.sin(pitchRad));

  const rx = (broadcastStyle ? (tok.team === 'gold' ? 35 : 28.5) : tok.team === 'gold' ? 30 : 23.5) * basePt.scale;
  const ry = rx * tiltSquash;
  const cylDy = Math.max(broadcastStyle ? 5 : 3, basePt.sy - topPt.sy);

  ctx.save();
  ctx.globalAlpha = tok.opacity;

  // Strictly non-living 3D Hexagonal Prism renderer (used by Blind-Side Reel 001)
  if (tok.geometricShape === 'hex-prism') {
    const hexRx = (tok.team === 'gold' ? 32 : 29) * basePt.scale;
    const hexRy = hexRx * tiltSquash;
    const hexH = Math.max(5.5, (tok.team === 'gold' ? 11 : 9.5) * basePt.scale);
    const hexTopY = basePt.sy - hexH;
    const hexVerts = (cx: number, cy: number, rX: number, rY: number): Array<[number, number]> => {
      const out: Array<[number, number]> = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i + Math.PI / 6;
        out.push([cx + Math.cos(a) * rX, cy + Math.sin(a) * rY]);
      }
      return out;
    };
    const traceHex = (verts: Array<[number, number]>) => {
      ctx.beginPath();
      verts.forEach(([vx, vy], i) => {
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      });
      ctx.closePath();
    };

    // Soft grounded drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    traceHex(hexVerts(basePt.sx + 2.5 * basePt.scale, basePt.sy + 5 * basePt.scale, hexRx * 1.07, hexRy * 1.05));
    ctx.fill();

    // Ambient team / status turf halo
    if (tok.team === 'gold') {
      const gR = hexRx * (tok.goldHalo > 0.02 ? 2.1 + tok.goldHalo * 0.45 : 1.7);
      const gA = tok.goldHalo > 0.02 ? 0.28 + tok.goldHalo * 0.28 : 0.16;
      const gGrad = ctx.createRadialGradient(basePt.sx, basePt.sy, hexRx * 0.35, basePt.sx, basePt.sy, gR);
      gGrad.addColorStop(0, `rgba(245, 183, 0, ${gA})`);
      gGrad.addColorStop(1, 'rgba(245, 183, 0, 0)');
      ctx.fillStyle = gGrad;
      ctx.beginPath();
      ctx.ellipse(basePt.sx, basePt.sy, gR, gR * tiltSquash, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if ((tok.emeraldHalo ?? 0) > 0.02) {
      const eA = tok.emeraldHalo ?? 0;
      const eR = hexRx * 2.1;
      const eGrad = ctx.createRadialGradient(basePt.sx, basePt.sy, hexRx * 0.4, basePt.sx, basePt.sy, eR);
      eGrad.addColorStop(0, `rgba(16, 185, 129, ${0.44 * eA})`);
      eGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = eGrad;
      ctx.beginPath();
      ctx.ellipse(basePt.sx, basePt.sy, eR, eR * tiltSquash, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (tok.dangerRing > 0.02) {
      const rR = hexRx * 2.05;
      const rGrad = ctx.createRadialGradient(basePt.sx, basePt.sy, hexRx * 0.4, basePt.sx, basePt.sy, rR);
      rGrad.addColorStop(0, `rgba(239, 68, 68, ${0.42 * tok.dangerRing})`);
      rGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = rGrad;
      ctx.beginPath();
      ctx.ellipse(basePt.sx, basePt.sy, rR, rR * tiltSquash, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(239, 68, 68, ${0.88 * tok.dangerRing})`;
      ctx.lineWidth = 2.6 * basePt.scale;
      ctx.beginPath();
      ctx.ellipse(basePt.sx, basePt.sy, hexRx * 1.32, hexRy * 1.32, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crisp geometric directional pointer wedge on turf showing exact body/attention orientation
    if (tok.showDirectionPointer) {
      const pDist = 0.048;
      const tipWorld = {
        x: tok.x + Math.cos(tok.facingRad) * pDist,
        y: tok.y + Math.sin(tok.facingRad) * (pDist / 1.56),
      };
      const leftWorld = {
        x: tok.x + Math.cos(tok.facingRad - 0.34) * (pDist * 0.68),
        y: tok.y + Math.sin(tok.facingRad - 0.34) * ((pDist * 0.68) / 1.56),
      };
      const rightWorld = {
        x: tok.x + Math.cos(tok.facingRad + 0.34) * (pDist * 0.68),
        y: tok.y + Math.sin(tok.facingRad + 0.34) * ((pDist * 0.68) / 1.56),
      };
      const tipP = project3D(tipWorld.x, tipWorld.y, 0.004, camera, vp);
      const lP = project3D(leftWorld.x, leftWorld.y, 0.004, camera, vp);
      const rP = project3D(rightWorld.x, rightWorld.y, 0.004, camera, vp);

      const pColor =
        tok.directionPointerColor === 'red'
          ? '#F87171'
          : tok.directionPointerColor === 'white'
            ? '#F8FAFC'
            : '#FFE066';
      ctx.save();
      ctx.fillStyle = pColor;
      ctx.shadowColor =
        tok.directionPointerColor === 'red'
          ? 'rgba(239, 68, 68, 0.75)'
          : tok.directionPointerColor === 'white'
            ? 'rgba(248, 250, 252, 0.65)'
            : 'rgba(245, 183, 0, 0.75)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(tipP.sx, tipP.sy);
      ctx.lineTo(lP.sx, lP.sy);
      ctx.lineTo(rP.sx, rP.sy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    const botV = hexVerts(basePt.sx, basePt.sy, hexRx, hexRy);
    const topV = hexVerts(basePt.sx, hexTopY, hexRx, hexRy);

    // Extruded visible lower facets of the 3D hexagonal prism
    const facetFillsGold = ['#6B4B00', '#A87800', '#D9A000', '#8A6200', '#543A00', '#785500'];
    const facetFillsWhite = ['#64748B', '#94A3B8', '#CBD5E1', '#94A3B8', '#475569', '#64748B'];
    const facetFills = tok.team === 'gold' ? facetFillsGold : facetFillsWhite;
    for (let i = 0; i < 6; i++) {
      const next = (i + 1) % 6;
      // Draw front-facing faces (bottom half of hexagon where avg Y >= center Y)
      const avgY = (botV[i]![1] + botV[next]![1]) * 0.5;
      if (avgY >= basePt.sy - 1) {
        ctx.beginPath();
        ctx.moveTo(topV[i]![0], topV[i]![1]);
        ctx.lineTo(topV[next]![0], topV[next]![1]);
        ctx.lineTo(botV[next]![0], botV[next]![1]);
        ctx.lineTo(botV[i]![0], botV[i]![1]);
        ctx.closePath();
        ctx.fillStyle = facetFills[i]!;
        ctx.fill();
      }
    }

    // Top hexagonal face
    traceHex(topV);
    if (tok.team === 'gold') {
      const gTop = ctx.createRadialGradient(
        basePt.sx - hexRx * 0.25,
        hexTopY - hexRy * 0.25,
        hexRx * 0.1,
        basePt.sx,
        hexTopY,
        hexRx
      );
      gTop.addColorStop(0, '#FFE47A');
      gTop.addColorStop(0.62, '#F5B700');
      gTop.addColorStop(1, '#B88400');
      ctx.fillStyle = gTop;
      ctx.fill();

      // Matte obsidian inner hexagon for razor-sharp number readability
      traceHex(hexVerts(basePt.sx, hexTopY, hexRx * 0.78, hexRy * 0.78));
      ctx.fillStyle = '#0D1014';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 224, 102, 0.65)';
      ctx.lineWidth = Math.max(1.2, 1.6 * basePt.scale);
      ctx.stroke();
    } else {
      const wTop = ctx.createRadialGradient(
        basePt.sx - hexRx * 0.25,
        hexTopY - hexRy * 0.25,
        hexRx * 0.1,
        basePt.sx,
        hexTopY,
        hexRx
      );
      wTop.addColorStop(0, '#FFFFFF');
      wTop.addColorStop(0.68, '#E2E8F0');
      wTop.addColorStop(1, '#94A3B8');
      ctx.fillStyle = wTop;
      ctx.fill();

      ctx.strokeStyle = tok.dangerRing > 0.35 ? '#EF4444' : 'rgba(15, 23, 42, 0.35)';
      ctx.lineWidth = Math.max(1.5, 2.2 * basePt.scale);
      ctx.stroke();

      traceHex(hexVerts(basePt.sx, hexTopY, hexRx * 0.78, hexRy * 0.78));
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.lineWidth = Math.max(1.1, 1.4 * basePt.scale);
      ctx.stroke();
    }

    // Bold high-contrast geometric number on the top surface
    if (numericLabel) {
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const fontSz = Math.max(14, Math.round(21.5 * Math.min(1.25, Math.max(0.76, basePt.scale))));
      ctx.font = `900 ${fontSz}px "Montserrat", sans-serif`;
      if (tok.team === 'gold') {
        ctx.fillStyle = '#FFE47A';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = 4;
      } else {
        ctx.fillStyle = '#0F172A';
        ctx.shadowColor = 'rgba(255, 255, 255, 0.5)';
        ctx.shadowBlur = 2;
      }
      ctx.fillText(numericLabel, basePt.sx, hexTopY + 1);
    }

    ctx.restore();
    return;
  }

  ctx.fillStyle = broadcastStyle ? 'rgba(0, 0, 0, 0.68)' : 'rgba(0, 0, 0, 0.56)';
  ctx.beginPath();
  ctx.ellipse(
    basePt.sx + (broadcastStyle ? 3.5 : 2) * basePt.scale,
    basePt.sy + (broadcastStyle ? 6.5 : 4.5) * basePt.scale,
    rx * (broadcastStyle ? 1.12 : 1.06),
    ry * (broadcastStyle ? 1.08 : 1.02),
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  if (tok.team === 'opponent') {
    if (tok.hollowStyle) {
      // 5v5 Sleek Hollow Opponent Token: matte dark-charcoal fill (#181A20) + thin crisp crimson/silver rim (#DC2626 / #6B7280)
      const [rimR, rimG, rimB] = blendRgb([107, 114, 128], [220, 38, 38], tok.dangerLevel);
      const rimColor = `rgb(${rimR}, ${rimG}, ${rimB})`;

      if (tok.dangerRing > 0.02) {
        const aura = ctx.createRadialGradient(basePt.sx, basePt.sy, rx * 0.4, basePt.sx, basePt.sy, rx * 2.15);
        aura.addColorStop(0, `rgba(220, 38, 38, ${0.42 * tok.dangerRing})`);
        aura.addColorStop(1, 'rgba(220, 38, 38, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.ellipse(basePt.sx, basePt.sy, rx * 2.15, ry * 2.15, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Subtle 3D matte dark-charcoal side extrusion
      ctx.fillStyle = '#0F1116';
      ctx.beginPath();
      ctx.ellipse(basePt.sx, basePt.sy, rx, ry, 0, 0, Math.PI);
      ctx.lineTo(topPt.sx - rx, topPt.sy);
      ctx.ellipse(topPt.sx, topPt.sy, rx, ry, 0, Math.PI, 0, true);
      ctx.closePath();
      ctx.fill();

      // Matte dark-charcoal top fill (#181A20) — ZERO solid red fill
      ctx.fillStyle = '#181A20';
      ctx.beginPath();
      ctx.ellipse(topPt.sx, topPt.sy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Thin crisp crimson/silver rim
      ctx.save();
      if (tok.dangerLevel > 0.35) {
        ctx.shadowColor = `rgba(220, 38, 38, ${0.5 * tok.dangerLevel})`;
        ctx.shadowBlur = 9;
      }
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = Math.max(2.2, 3.0 * basePt.scale);
      ctx.beginPath();
      ctx.ellipse(topPt.sx, topPt.sy, rx * 0.94, ry * 0.94, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Subtle inner precision hairline
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = Math.max(1, 1.2 * basePt.scale);
      ctx.beginPath();
      ctx.ellipse(topPt.sx, topPt.sy, rx * 0.62, ry * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Render crisp position number (1–11) centered inside hollow opponent disc
      if (numericLabel) {
        ctx.direction = 'ltr';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const oppFont = Math.max(11, Math.round(14 * Math.min(1.2, Math.max(0.76, basePt.scale))));
        ctx.font = `800 ${oppFont}px "Montserrat", sans-serif`;
        ctx.fillStyle = tok.dangerLevel > 0.35 ? '#FECACA' : '#E2E8F0';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
        ctx.shadowBlur = 3;
        ctx.fillText(numericLabel, topPt.sx, topPt.sy + 0.5);
        ctx.shadowBlur = 0;
      }

      ctx.restore();
      return;
    }

    const [rCol, gCol, bCol] = blendRgb(
      SLATE_RGB,
      useCrimsonOpponents ? CRIMSON_RGB : DANGER_RGB,
      tok.dangerLevel
    );
    const bodyHex = `rgb(${rCol}, ${gCol}, ${bCol})`;
    const sideHex = `rgb(${Math.round(rCol * 0.56)}, ${Math.round(gCol * 0.56)}, ${Math.round(bCol * 0.56)})`;

    if (tok.dangerRing > 0.02) {
      const aura = ctx.createRadialGradient(basePt.sx, basePt.sy, rx * 0.4, basePt.sx, basePt.sy, rx * 2.3);
      aura.addColorStop(0, `rgba(239, 68, 68, ${0.5 * tok.dangerRing})`);
      aura.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.ellipse(basePt.sx, basePt.sy, rx * 2.3, ry * 2.3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(239, 68, 68, ${0.88 * tok.dangerRing})`;
      ctx.lineWidth = 2.6 * basePt.scale;
      ctx.beginPath();
      ctx.ellipse(
        basePt.sx,
        basePt.sy,
        rx + 9 * tok.dangerRing * basePt.scale,
        ry + 9 * tok.dangerRing * basePt.scale * tiltSquash,
        0,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }

    if (tok.metallicSlate) {
      // High-contrast brushed titanium/silver 3D puck (with luminous crimson press rim when pressing)
      const isPressingDanger = tok.dangerRing > 0.14;
      const sideGrad = ctx.createLinearGradient(topPt.sx - rx, topPt.sy, topPt.sx + rx, topPt.sy);
      sideGrad.addColorStop(0, isPressingDanger ? '#7F1D1D' : '#475569');
      sideGrad.addColorStop(0.35, isPressingDanger ? '#B91C1C' : '#64748B');
      sideGrad.addColorStop(0.7, isPressingDanger ? '#991B1B' : '#526075');
      sideGrad.addColorStop(1, isPressingDanger ? '#450A0A' : '#334155');
      ctx.fillStyle = sideGrad;
      ctx.beginPath();
      ctx.ellipse(basePt.sx, basePt.sy, rx, ry, 0, 0, Math.PI);
      ctx.lineTo(topPt.sx - rx, topPt.sy);
      ctx.ellipse(topPt.sx, topPt.sy, rx, ry, 0, Math.PI, 0, true);
      ctx.closePath();
      ctx.fill();

      const capGrad = ctx.createRadialGradient(
        topPt.sx - rx * 0.28,
        topPt.sy - ry * 0.28,
        rx * 0.08,
        topPt.sx,
        topPt.sy,
        rx
      );
      if (isPressingDanger) {
        capGrad.addColorStop(0, '#FCA5A5');
        capGrad.addColorStop(0.52, '#DC2626');
        capGrad.addColorStop(1, '#991B1B');
      } else {
        capGrad.addColorStop(0, '#E2E8F0');
        capGrad.addColorStop(0.55, '#94A3B8');
        capGrad.addColorStop(1, '#64748B');
      }
      ctx.fillStyle = capGrad;
      ctx.beginPath();
      ctx.ellipse(topPt.sx, topPt.sy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isPressingDanger
        ? 'rgba(254, 202, 202, 0.85)'
        : 'rgba(248, 250, 252, 0.64)';
      ctx.lineWidth = Math.max(1.8, 2.4 * basePt.scale);
      ctx.beginPath();
      ctx.ellipse(topPt.sx, topPt.sy, rx * 0.88, ry * 0.88, 0, 0, Math.PI * 2);
      ctx.stroke();

      if (numericLabel) {
        const baseFont = numericLabel.length >= 2 ? 16.5 : 18.5;
        const scaledFont = Math.max(12, Math.round(baseFont * Math.min(1.22, Math.max(0.76, basePt.scale))));
        ctx.direction = 'ltr';
        ctx.font = `900 ${scaledFont}px "Montserrat", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isPressingDanger ? '#FFFFFF' : '#0F172A';
        ctx.shadowColor = isPressingDanger ? 'rgba(0,0,0,0.75)' : 'rgba(255,255,255,0.45)';
        ctx.shadowBlur = 2.5;
        ctx.fillText(numericLabel, topPt.sx, topPt.sy + 0.5);
        ctx.shadowBlur = 0;
      }

      ctx.restore();
      return;
    }

    ctx.fillStyle = sideHex;
    ctx.beginPath();
    ctx.ellipse(basePt.sx, basePt.sy, rx, ry, 0, 0, Math.PI);
    ctx.lineTo(topPt.sx - rx, topPt.sy);
    ctx.ellipse(topPt.sx, topPt.sy, rx, ry, 0, Math.PI, 0, true);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = bodyHex;
    ctx.beginPath();
    ctx.ellipse(topPt.sx, topPt.sy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(9, 11, 14, 0.55)';
    ctx.lineWidth = Math.max(1.8, 2.6 * basePt.scale);
    ctx.beginPath();
    ctx.ellipse(topPt.sx, topPt.sy, rx * 0.82, ry * 0.82, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (numericLabel) {
      const baseFont = numericLabel.length >= 2 ? 16.5 : 18.5;
      const scaledFont = Math.max(12, Math.round(baseFont * Math.min(1.22, Math.max(0.76, basePt.scale))));
      ctx.direction = 'ltr';
      ctx.font = `900 ${scaledFont}px "Montserrat", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 4;
      ctx.fillText(numericLabel, topPt.sx, topPt.sy + 0.5);
      ctx.shadowBlur = 0;
    }

    ctx.restore();
    return;
  }

  // OUR TEAM: 3D Elevated Glowing Gold/Amber Cylinder + Directional Turf Ring + Crisp Upright Label
  // Ambient turf radial glow
  const glowR = tok.goldHalo > 0.02 ? rx * (2.25 + tok.goldHalo * 0.6) : rx * 1.8;
  const glowAlpha = tok.goldHalo > 0.02 ? 0.34 + tok.goldHalo * 0.32 : 0.22;
  const glowGrad = ctx.createRadialGradient(basePt.sx, basePt.sy, rx * 0.35, basePt.sx, basePt.sy, glowR);
  glowGrad.addColorStop(0, `rgba(245, 183, 0, ${glowAlpha})`);
  glowGrad.addColorStop(1, 'rgba(245, 183, 0, 0)');
  ctx.fillStyle = glowGrad;
  ctx.beginPath();
  ctx.ellipse(basePt.sx, basePt.sy, glowR, glowR * tiltSquash, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glowing directional turf ring + forward directional notch
  const ringRx = rx * (1.28 + tok.goldHalo * 0.14);
  const ringRy = ringRx * tiltSquash;
  ctx.strokeStyle = `rgba(245, 183, 0, ${0.38 + tok.goldHalo * 0.45})`;
  ctx.lineWidth = Math.max(1.6, 2.3 * basePt.scale);
  ctx.beginPath();
  ctx.ellipse(basePt.sx, basePt.sy, ringRx, ringRy, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Directional arc highlight on turf ring showing player orientation
  ctx.strokeStyle = `rgba(255, 224, 112, ${0.65 + tok.goldHalo * 0.3})`;
  ctx.lineWidth = Math.max(2.2, 3.2 * basePt.scale);
  ctx.beginPath();
  ctx.ellipse(
    basePt.sx,
    basePt.sy,
    ringRx,
    ringRy,
    0,
    tok.facingRad - 0.55,
    tok.facingRad + 0.55
  );
  ctx.stroke();

  // Pulsing crimson warning ring on exposed LCB / RCB during 3 vs 2 threats
  if (tok.dangerRing > 0.02) {
    const redR = rx * 2.35;
    const redAura = ctx.createRadialGradient(basePt.sx, basePt.sy, rx * 0.5, basePt.sx, basePt.sy, redR);
    redAura.addColorStop(0, `rgba(239, 68, 68, ${0.48 * tok.dangerRing})`);
    redAura.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = redAura;
    ctx.beginPath();
    ctx.ellipse(basePt.sx, basePt.sy, redR, redR * tiltSquash, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(239, 68, 68, ${0.92 * tok.dangerRing})`;
    ctx.lineWidth = 3.2 * basePt.scale;
    ctx.beginPath();
    ctx.ellipse(
      basePt.sx,
      basePt.sy,
      rx + (11 + tok.dangerRing * 4) * basePt.scale,
      ry + (11 + tok.dangerRing * 4) * basePt.scale * tiltSquash,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();
  }

  // Subtle emerald balance/coverage halo when active (5v5 Moving Diamond & Defensive Lock)
  if ((tok.emeraldHalo ?? 0) > 0.02) {
    const emAlpha = tok.emeraldHalo ?? 0;
    const emR = rx * 2.15;
    const emAura = ctx.createRadialGradient(basePt.sx, basePt.sy, rx * 0.45, basePt.sx, basePt.sy, emR);
    emAura.addColorStop(0, `rgba(16, 185, 129, ${0.42 * emAlpha})`);
    emAura.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = emAura;
    ctx.beginPath();
    ctx.ellipse(basePt.sx, basePt.sy, emR, emR * tiltSquash, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(16, 185, 129, ${0.84 * emAlpha})`;
    ctx.lineWidth = 2.6 * basePt.scale;
    ctx.beginPath();
    ctx.ellipse(
      basePt.sx,
      basePt.sy,
      rx + 9 * basePt.scale,
      ry + 9 * basePt.scale * tiltSquash,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();
  }

  // 3D cylinder rim/extrusion (metallic amber-bronze side wall)
  const rimGrad = ctx.createLinearGradient(topPt.sx - rx, topPt.sy, topPt.sx + rx, topPt.sy);
  rimGrad.addColorStop(0, '#8A6200');
  rimGrad.addColorStop(0.35, '#D49A00');
  rimGrad.addColorStop(0.7, '#996D00');
  rimGrad.addColorStop(1, '#5C4000');
  ctx.fillStyle = rimGrad;
  ctx.beginPath();
  ctx.ellipse(basePt.sx, basePt.sy, rx, ry, 0, 0, Math.PI);
  ctx.lineTo(topPt.sx - rx, topPt.sy);
  ctx.ellipse(topPt.sx, topPt.sy, rx, ry, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fill();

  // Elevated top glowing gold rim disc
  const topY = basePt.sy - cylDy;
  const goldGrad = ctx.createRadialGradient(
    topPt.sx - rx * 0.25,
    topY - ry * 0.25,
    rx * 0.12,
    topPt.sx,
    topY,
    rx
  );
  goldGrad.addColorStop(0, '#FFE066');
  goldGrad.addColorStop(0.65, '#F5B700');
  goldGrad.addColorStop(1, '#C99200');
  ctx.fillStyle = goldGrad;
  ctx.beginPath();
  ctx.ellipse(topPt.sx, topY, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Matte dark inner core (#14161B for sleek 5v5 hollow style, #0D1014 for 7v7)
  ctx.fillStyle = tok.hollowStyle ? '#14161B' : '#0D1014';
  ctx.beginPath();
  ctx.ellipse(topPt.sx, topY, rx * (tok.hollowStyle ? 0.85 : 0.83), ry * (tok.hollowStyle ? 0.85 : 0.83), 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(245, 183, 0, 0.5)';
  ctx.lineWidth = Math.max(1.2, 1.5 * basePt.scale);
  ctx.beginPath();
  ctx.ellipse(topPt.sx, topY, rx * 0.72, ry * 0.72, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp upright readable standard position number (1–11) centered inside EVERY gold disc
  if (numericLabel) {
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const baseFont = broadcastStyle
      ? numericLabel.length >= 2
        ? 20
        : 22.5
      : numericLabel.length >= 2
        ? 17.5
        : 19.5;
    const scaledFont = Math.max(13, Math.round(baseFont * Math.min(1.25, Math.max(0.78, basePt.scale))));
    ctx.font = `900 ${scaledFont}px "Montserrat", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 4;
    ctx.fillText(numericLabel, topPt.sx, topY + 0.5);
    ctx.shadowBlur = 0;
  }

  if (tok.hollowStyle && tok.aboveLabel) {
    const cleanAbove = stripPositionAcronymFromAboveLabel(tok.aboveLabel, isArMode);
    // Crisp short label floating cleanly ABOVE the token (AR or EN LTR)
    if (cleanAbove) {
      const isLtrAbove = !/[\u0600-\u06FF]/.test(cleanAbove);
      const arFont = Math.max(
        isLtrAbove ? 12.5 : 14,
        Math.round((isLtrAbove ? 15.5 : 18.5) * Math.min(1.2, Math.max(0.76, basePt.scale)))
      );
      const labelY = topY - ry - Math.max(11, 13.5 * basePt.scale);
      ctx.direction = isLtrAbove ? 'ltr' : 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = isLtrAbove
        ? `800 ${arFont}px "Montserrat", "Inter", sans-serif`
        : `800 ${arFont}px "Cairo", "Tajawal", sans-serif`;
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(3.5, 4.5 * basePt.scale);
      ctx.strokeStyle = 'rgba(5, 6, 8, 0.92)';
      ctx.strokeText(cleanAbove, topPt.sx, labelY);
      ctx.fillStyle = tok.goldHalo > 0.7 ? '#FFE066' : '#F8FAFC';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 5;
      ctx.fillText(cleanAbove, topPt.sx, labelY);
    }
  }

  ctx.restore();
}

/**
 * 7. True 3D Ball Physics (Grounded shadow scaling with Z height + glowing 3D motion trail + elevated sphere)
 */
function draw3DBall(
  ctx: CanvasRenderingContext2D,
  ball: BallVisual,
  camera: Camera3D,
  vp: ViewportDimensions,
  realisticPanels = false
): void {
  if (ball.opacity <= 0.01) return;

  const groundPt = project3D(ball.x, ball.y, 0, camera, vp);
  const airPt = project3D(ball.x, ball.y, ball.z + 0.014, camera, vp);
  const pitchRad = (Math.max(22, Math.min(90, camera.pitchDeg)) * Math.PI) / 180;
  const tiltSquash = Math.max(0.5, Math.sin(pitchRad));

  const heightAtten = Math.max(0.28, 1 - ball.z * 2.8);
  const shRx = 13.5 * groundPt.scale * heightAtten;
  const shRy = shRx * tiltSquash;
  ctx.save();
  ctx.fillStyle = `rgba(0, 0, 0, ${0.58 * heightAtten * ball.opacity})`;
  ctx.beginPath();
  ctx.ellipse(groundPt.sx, groundPt.sy + 2 * groundPt.scale, shRx, shRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (ball.trail.length > 0) {
    ctx.save();
    const pts = [{ x: ball.x, y: ball.y, z: ball.z + 0.014 }, ...ball.trail.map((tr) => ({ ...tr, z: tr.z + 0.014 }))];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = project3D(pts[i]!.x, pts[i]!.y, pts[i]!.z, camera, vp);
      const b = project3D(pts[i + 1]!.x, pts[i + 1]!.y, pts[i + 1]!.z, camera, vp);
      const frac = (pts.length - 1 - i) / pts.length;
      ctx.strokeStyle =
        ball.trailColor === 'emerald'
          ? `rgba(52, 199, 89, ${0.92 * frac * ball.opacity})`
          : ball.isShot
            ? `rgba(255, 224, 112, ${0.88 * frac * ball.opacity})`
            : `rgba(255, 255, 255, ${0.52 * frac * ball.opacity})`;
      ctx.lineWidth = Math.max(2.5, (ball.trailColor === 'emerald' ? 14 : ball.isShot ? 16 : 11) * frac * a.scale);
      ctx.lineCap = 'round';
      if (ball.trailColor === 'emerald') {
        ctx.shadowColor = 'rgba(52, 199, 89, 0.9)';
        ctx.shadowBlur = 16;
      } else if (ball.isShot) {
        ctx.shadowColor = 'rgba(245, 183, 0, 0.85)';
        ctx.shadowBlur = 16;
      }
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  const r = Math.max(6.5, (realisticPanels ? 13.4 : 12.2) * ball.scale * airPt.scale);
  ctx.save();
  ctx.globalAlpha = ball.opacity;
  ctx.shadowColor = ball.isShot ? 'rgba(255, 224, 112, 0.95)' : 'rgba(255, 255, 255, 0.72)';
  ctx.shadowBlur = ball.isShot ? 22 : 13;

  const grad = ctx.createRadialGradient(
    airPt.sx - r * 0.28,
    airPt.sy - r * 0.28,
    r * 0.14,
    airPt.sx,
    airPt.sy,
    r
  );
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.7, '#F1F5F9');
  grad.addColorStop(1, '#94A3B8');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(airPt.sx, airPt.sy, r, 0, Math.PI * 2);
  ctx.fill();

  // Crisp realistic geometric pentagon panels on 3D football
  if (realisticPanels) {
    ctx.shadowBlur = 0;
    ctx.save();
    ctx.beginPath();
    ctx.arc(airPt.sx, airPt.sy, r * 0.96, 0, Math.PI * 2);
    ctx.clip();

    const spin = (ball.x * 16 + ball.y * 19) % (Math.PI * 2);
    const drawPent = (cx: number, cy: number, pr: number, rot: number) => {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = rot + (i * Math.PI * 2) / 5;
        const px = cx + Math.cos(a) * pr;
        const py = cy + Math.sin(a) * pr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = '#0F172A';
      ctx.fill();
    };
    drawPent(airPt.sx + Math.cos(spin) * r * 0.12, airPt.sy + Math.sin(spin) * r * 0.12, r * 0.31, spin);
    for (let k = 0; k < 5; k++) {
      const ang = spin + (k * Math.PI * 2) / 5;
      drawPent(airPt.sx + Math.cos(ang) * r * 0.84, airPt.sy + Math.sin(ang) * r * 0.84, r * 0.25, ang);
    }
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.beginPath();
    ctx.arc(airPt.sx, airPt.sy, r * 0.97, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * 8. Scene 6 Vertical 3D Glowing Spotlight Cones rising from LW & RW
 */
function draw3DSpotlightCone(
  ctx: CanvasRenderingContext2D,
  tok: TokenVisual,
  strength: number,
  camera: Camera3D,
  vp: ViewportDimensions
): void {
  if (strength <= 0.02) return;
  const base = project3D(tok.x, tok.y, 0.005, camera, vp);
  const top = project3D(tok.x, tok.y, 0.22, camera, vp);
  const pitchRad = (Math.max(22, Math.min(90, camera.pitchDeg)) * Math.PI) / 180;
  const tiltSquash = Math.max(0.5, Math.sin(pitchRad));

  const baseRx = 34 * base.scale;
  const topRx = 58 * top.scale;

  ctx.save();
  ctx.globalAlpha = strength;

  const coneGrad = ctx.createLinearGradient(base.sx, base.sy, top.sx, top.sy);
  coneGrad.addColorStop(0, 'rgba(245, 197, 24, 0.34)');
  coneGrad.addColorStop(0.45, 'rgba(255, 224, 112, 0.12)');
  coneGrad.addColorStop(1, 'rgba(245, 197, 24, 0)');

  ctx.beginPath();
  ctx.moveTo(base.sx - baseRx, base.sy);
  ctx.lineTo(base.sx + baseRx, base.sy);
  ctx.lineTo(top.sx + topRx, top.sy);
  ctx.lineTo(top.sx - topRx, top.sy);
  ctx.closePath();
  ctx.fillStyle = coneGrad;
  ctx.fill();

  const beamGrad = ctx.createLinearGradient(base.sx, base.sy, top.sx, top.sy);
  beamGrad.addColorStop(0, 'rgba(255, 232, 138, 0.42)');
  beamGrad.addColorStop(0.52, 'rgba(245, 197, 24, 0.09)');
  beamGrad.addColorStop(1, 'rgba(245, 197, 24, 0)');

  ctx.beginPath();
  ctx.moveTo(base.sx - baseRx * 0.46, base.sy);
  ctx.lineTo(base.sx + baseRx * 0.46, base.sy);
  ctx.lineTo(top.sx + topRx * 0.34, top.sy);
  ctx.lineTo(top.sx - topRx * 0.34, top.sy);
  ctx.closePath();
  ctx.fillStyle = beamGrad;
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 224, 112, 0.72)';
  ctx.lineWidth = 2.4 * base.scale;
  ctx.beginPath();
  ctx.ellipse(base.sx, base.sy, baseRx * 1.05, baseRx * 1.05 * tiltSquash, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function computeCenterMinimalCardMetrics(
  itemCount: number,
  vp: ViewportDimensions,
  scale: number
): { cardW: number; cardH: number; headerH: number; rowH: number; padBot: number } {
  const safeCount = Math.max(1, itemCount);
  const cardW = Math.round(Math.min(vp.width * 0.86, 880 * scale));
  const headerH = Math.round(94 * scale);
  const rowH = Math.round((safeCount >= 4 ? 76 : 82) * scale);
  const padBot = Math.round(28 * scale);
  const cardH = headerH + safeCount * rowH + padBot;
  return { cardW, cardH, headerH, rowH, padBot };
}

function measureDebatePillBox(
  ctx: CanvasRenderingContext2D,
  text: string,
  vp: ViewportDimensions,
  scale: number
): {
  lines: string[];
  fontSize: number;
  fontStack: string;
  isLtr: boolean;
  boxW: number;
  boxH: number;
  lineH: number;
} {
  const isLtr = !/[\u0600-\u06FF]/.test(text) && /[A-Za-z]/.test(text);
  const fontStack = isLtr ? '"Montserrat", "Inter", sans-serif' : '"Cairo", "Tajawal", sans-serif';
  const maxBoxW = Math.round(Math.min(vp.width * 0.86, 880 * scale));
  const innerMaxW = maxBoxW - Math.round(56 * scale);
  let fontSize = Math.round((isLtr ? 23 : 26) * scale);
  ctx.font = `800 ${fontSize}px ${fontStack}`;

  const words = text.trim().split(/\s+/);
  let lines: string[] = [text.trim()];
  if (ctx.measureText(text.trim()).width > innerMaxW && words.length > 3) {
    // Split at the most balanced word boundary
    let bestSplit = Math.ceil(words.length / 2);
    let bestDiff = Infinity;
    for (let i = 1; i < words.length; i++) {
      const w1 = ctx.measureText(words.slice(0, i).join(' ')).width;
      const w2 = ctx.measureText(words.slice(i).join(' ')).width;
      const diff = Math.abs(w1 - w2);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestSplit = i;
      }
    }
    lines = [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
  }
  while (lines.some((l) => ctx.measureText(l).width > innerMaxW) && fontSize > 15) {
    fontSize -= 1;
    ctx.font = `800 ${fontSize}px ${fontStack}`;
  }

  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const boxW = Math.min(maxBoxW, Math.max(Math.round(460 * scale), Math.round(widest + 60 * scale)));
  const lineH = Math.round(fontSize * 1.4);
  const boxH = Math.round((lines.length === 1 ? 74 : 112) * scale);
  return { lines, fontSize, fontStack, isLtr, boxW, boxH, lineH };
}

function drawDebatePill(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  vp: ViewportDimensions,
  overrideTopY?: number,
  isArMode = true
): number {
  const text = isArMode ? naturalizeArabicTacticalText(rawText) : rawText;
  const fit = Math.min(vp.width / 1080, vp.height / 1920);
  const scale = Math.max(0.72, fit);
  const cx = vp.width * 0.5;

  ctx.save();
  const isLtr = !isArMode && !/[\u0600-\u06FF]/.test(text) && /[A-Za-z]/.test(text);
  const fontStack = isLtr ? '"Montserrat", "Inter", sans-serif' : '"Cairo", "Tajawal", sans-serif';
  ctx.direction = isLtr ? 'ltr' : 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Classic short pill when no overrideTopY is given
  if (overrideTopY === undefined) {
    const cy = Math.round(vp.height * 0.22);
    const boxW = Math.round(480 * scale);
    const boxH = Math.round(68 * scale);
    ctx.shadowColor = 'rgba(245, 183, 0, 0.35)';
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.roundRect(cx - boxW * 0.5, cy - boxH * 0.5, boxW, boxH, boxH * 0.5);
    ctx.fillStyle = 'rgba(13, 16, 22, 0.86)';
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(245, 183, 0, 0.85)';
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.font = `900 ${Math.round(32 * scale)}px ${fontStack}`;
    ctx.fillStyle = '#FFE066';
    ctx.fillText(text, cx, cy + 2);
    ctx.restore();
    return boxH;
  }

  const m = measureDebatePillBox(ctx, text, vp, scale);
  const cy = overrideTopY + m.boxH * 0.5;
  ctx.font = `800 ${m.fontSize}px ${m.fontStack}`;

  ctx.shadowColor = 'rgba(212, 175, 55, 0.28)';
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.roundRect(cx - m.boxW * 0.5, overrideTopY, m.boxW, m.boxH, Math.round(20 * scale));
  ctx.fillStyle = 'rgba(10, 14, 21, 0.92)';
  ctx.fill();
  ctx.lineWidth = 1.9;
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.78)';
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#FDE68A';
  if (m.lines.length === 1) {
    ctx.fillText(m.lines[0]!, cx, cy + 1);
  } else {
    ctx.fillText(m.lines[0]!, cx, cy - m.lineH * 0.5 + 1);
    ctx.fillText(m.lines[1]!, cx, cy + m.lineH * 0.5 + 1);
  }
  ctx.restore();
  return m.boxH;
}

function drawAnimatedFollowCard(
  ctx: CanvasRenderingContext2D,
  card: FollowCardVisual,
  vp: ViewportDimensions,
  topY: number
): number {
  const fit = Math.min(vp.width / 1080, vp.height / 1920);
  const scale = Math.max(0.68, fit);
  const cardW = Math.round(Math.min(vp.width * 0.86, 880 * scale));
  const cardH = Math.round(132 * scale);
  if (card.opacity <= 0.02) return cardH;

  const cx = vp.width * 0.5;
  const x0 = cx - cardW * 0.5;
  const slideOffset = Math.round((1 - easeOutExpo(card.opacity)) * 22 * scale);
  const y0 = topY + slideOffset;
  const isEn = Boolean(card.isEnglish);
  const p = clamp01(card.animProgress);

  // Timeline across final 4 seconds:
  // 0.00..0.40 -> cursor glides smoothly toward Follow button
  // 0.40..0.48 -> click press + expanding click ripple
  // 0.46..1.00 -> button switches immediately to glowing gold "تمت المتابعة ✓"
  const isFollowed = p >= 0.46;
  const clickPress =
    p >= 0.40 && p <= 0.52 ? Math.sin(((p - 0.40) / 0.12) * Math.PI) : 0;
  const btnScale = 1 - clickPress * 0.07 + (isFollowed && p < 0.62 ? Math.sin(((p - 0.46) / 0.16) * Math.PI) * 0.04 : 0);

  ctx.save();
  ctx.globalAlpha = clamp01(card.opacity);

  // Obsidian & Gold card shell
  ctx.shadowColor = 'rgba(0, 0, 0, 0.82)';
  ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.roundRect(x0, y0, cardW, cardH, Math.round(24 * scale));
  const shellGrad = ctx.createLinearGradient(x0, y0, x0 + cardW, y0 + cardH);
  shellGrad.addColorStop(0, 'rgba(12, 16, 23, 0.96)');
  shellGrad.addColorStop(1, 'rgba(7, 9, 14, 0.95)');
  ctx.fillStyle = shellGrad;
  ctx.fill();

  ctx.shadowBlur = 0;
  const borderGrad = ctx.createLinearGradient(x0, y0, x0 + cardW, y0);
  borderGrad.addColorStop(0, 'rgba(245, 197, 24, 0.85)');
  borderGrad.addColorStop(0.5, 'rgba(212, 175, 55, 0.42)');
  borderGrad.addColorStop(1, 'rgba(245, 197, 24, 0.85)');
  ctx.lineWidth = 2;
  ctx.strokeStyle = borderGrad;
  ctx.stroke();

  // Horizontal layout (RTL: Avatar + Handle on right, Follow Button on left; LTR: mirrored)
  const padX = Math.round(30 * scale);
  const avatarR = Math.round(36 * scale);
  const midY = y0 + cardH * 0.5;
  const avatarCx = isEn ? x0 + padX + avatarR : x0 + cardW - padX - avatarR;

  // Circular Channel Avatar (Golden M emblem inside obsidian ring)
  ctx.save();
  const avGrad = ctx.createRadialGradient(
    avatarCx - avatarR * 0.25,
    midY - avatarR * 0.25,
    avatarR * 0.1,
    avatarCx,
    midY,
    avatarR
  );
  avGrad.addColorStop(0, '#232834');
  avGrad.addColorStop(1, '#090B0E');
  ctx.beginPath();
  ctx.arc(avatarCx, midY, avatarR, 0, Math.PI * 2);
  ctx.fillStyle = avGrad;
  ctx.fill();
  ctx.lineWidth = Math.max(2.4, 3 * scale);
  ctx.strokeStyle = '#F5C518';
  ctx.shadowColor = 'rgba(245, 197, 24, 0.55)';
  ctx.shadowBlur = 12;
  ctx.stroke();

  ctx.shadowBlur = 6;
  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round(36 * scale)}px "Montserrat", "Inter", sans-serif`;
  ctx.fillStyle = '#FFD60A';
  ctx.fillText(card.channelBadgeLetter || 'M', avatarCx, midY + Math.round(2 * scale));
  ctx.restore();

  // Channel Handle (@Maydan.tactics) + subtle tagline
  const textAnchorX = isEn
    ? avatarCx + avatarR + Math.round(20 * scale)
    : avatarCx - avatarR - Math.round(20 * scale);

  ctx.save();
  ctx.direction = 'ltr';
  ctx.textAlign = isEn ? 'left' : 'right';
  ctx.textBaseline = 'middle';
  let handleFontSz = Math.round(28 * scale);
  ctx.font = `900 ${handleFontSz}px "Montserrat", "Inter", sans-serif`;
  const maxHandleW = cardW * 0.44;
  while (ctx.measureText(card.handle).width > maxHandleW && handleFontSz > 16) {
    handleFontSz -= 1;
    ctx.font = `900 ${handleFontSz}px "Montserrat", "Inter", sans-serif`;
  }
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText(card.handle, textAnchorX, midY - Math.round(14 * scale));

  ctx.direction = isEn ? 'ltr' : 'rtl';
  ctx.textAlign = isEn ? 'left' : 'right';
  ctx.font = `700 ${Math.round(19 * scale)}px ${
    isEn ? '"Montserrat", "Inter", sans-serif' : '"Cairo", "Tajawal", sans-serif'
  }`;
  ctx.fillStyle = 'rgba(245, 197, 24, 0.82)';
  ctx.fillText(
    isEn ? '6v6 & Small-Sided Tactics' : 'تكتيك السداسي والسباعي',
    textAnchorX,
    midY + Math.round(18 * scale)
  );
  ctx.restore();

  // Interactive Follow -> Followed ✓ Button
  const btnW = Math.round(244 * scale);
  const btnH = Math.round(64 * scale);
  const btnCx = isEn ? x0 + cardW - padX - btnW * 0.5 : x0 + padX + btnW * 0.5;
  const btnCy = midY;

  // Expanding Golden Click Ripple around button click point
  if (p >= 0.42 && p <= 0.72) {
    const ripT = clamp01((p - 0.42) / 0.30);
    const ripR = lerp(12 * scale, 78 * scale, easeOutExpo(ripT));
    ctx.save();
    ctx.globalAlpha = clamp01(card.opacity * (1 - ripT) * 0.85);
    ctx.beginPath();
    ctx.arc(btnCx, btnCy, ripR, 0, Math.PI * 2);
    ctx.strokeStyle = '#FFD60A';
    ctx.lineWidth = Math.max(2, (4.5 - ripT * 3) * scale);
    ctx.shadowColor = 'rgba(255, 214, 10, 0.75)';
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(btnCx, btnCy);
  ctx.scale(btnScale, btnScale);
  ctx.beginPath();
  ctx.roundRect(-btnW * 0.5, -btnH * 0.5, btnW, btnH, Math.round(16 * scale));

  if (isFollowed) {
    const goldGrad = ctx.createLinearGradient(-btnW * 0.5, -btnH * 0.5, btnW * 0.5, btnH * 0.5);
    goldGrad.addColorStop(0, '#FFE066');
    goldGrad.addColorStop(0.5, '#F5C518');
    goldGrad.addColorStop(1, '#D4AF37');
    ctx.shadowColor = 'rgba(245, 197, 24, 0.68)';
    ctx.shadowBlur = 24;
    ctx.fillStyle = goldGrad;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255, 246, 196, 0.9)';
    ctx.stroke();
  } else {
    const neutralGrad = ctx.createLinearGradient(0, -btnH * 0.5, 0, btnH * 0.5);
    neutralGrad.addColorStop(0, '#F8FAFC');
    neutralGrad.addColorStop(1, '#CBD5E1');
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = neutralGrad;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.stroke();
  }

  const btnText = isFollowed
    ? isEn
      ? 'Followed ✓'
      : 'تمت المتابعة ✓'
    : isEn
      ? 'Follow'
      : 'متابعة';
  ctx.direction = isEn ? 'ltr' : 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round((isEn ? 23 : 24) * scale)}px ${
    isEn ? '"Montserrat", "Inter", sans-serif' : '"Cairo", "Tajawal", sans-serif'
  }`;
  ctx.fillStyle = '#090B0E';
  ctx.fillText(btnText, 0, Math.round(1 * scale));
  ctx.restore();

  // Animated Mouse Cursor gliding smoothly to button, clicking, then fading out cleanly
  if (p >= 0.04 && p <= 0.86) {
    const glideT = easeOutExpo(clamp01((p - 0.04) / 0.36));
    const exitT = p > 0.56 ? clamp01((p - 0.56) / 0.30) : 0;
    const cursorAlpha =
      clamp01((p - 0.04) / 0.10) * (1 - exitT) * clamp01(card.opacity);

    const startX = btnCx + Math.round((isEn ? -110 : 120) * scale);
    const startY = btnCy + Math.round(74 * scale);
    const targetX = btnCx + Math.round(14 * scale);
    const targetY = btnCy + Math.round(8 * scale);

    const curX = lerp(startX, targetX, glideT) + Math.round(exitT * 24 * scale);
    const curY = lerp(startY, targetY, glideT) + Math.round(exitT * 20 * scale);
    const curScale = (1 - clickPress * 0.16) * scale;

    ctx.save();
    ctx.globalAlpha = cursorAlpha;
    ctx.translate(curX, curY);
    ctx.scale(curScale, curScale);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 34);
    ctx.lineTo(9, 25);
    ctx.lineTo(15, 38);
    ctx.lineTo(21, 35);
    ctx.lineTo(15, 22);
    ctx.lineTo(27, 22);
    ctx.closePath();
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#090B0E';
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
  return cardH;
}

function drawSaveCardOverlay(
  ctx: CanvasRenderingContext2D,
  rawCard: SaveCardVisual,
  vp: ViewportDimensions,
  stageTop: number,
  stageBottom: number,
  isArMode = true
): void {
  if (rawCard.opacity <= 0.02) return;
  const card: SaveCardVisual = isArMode
    ? {
        ...rawCard,
        title: naturalizeArabicTacticalText(rawCard.title),
        headline: rawCard.headline ? naturalizeArabicTacticalText(rawCard.headline) : undefined,
        items: rawCard.items.map((item) => naturalizeArabicTacticalText(item)),
        compactPills: rawCard.compactPills?.map((pill) => ensureArabicCanvasLabel(pill)),
        ruleLines: rawCard.ruleLines?.map((line) => ({
          ...line,
          text: naturalizeArabicTacticalText(line.text),
        })),
      }
    : rawCard;
  const fit = Math.min(vp.width / 1080, vp.height / 1920);
  const cx = vp.width * 0.5;

  if (card.placement === 'upper-rule-banner' || card.placement === 'lower-rule-banner') {
    // Sleek, ultra-clean semi-transparent dark-glass 2-line Golden Rule Banner
    // Clear of Instagram right-side icons (<= 74% width) and never blocking pitch or bottom caption
    const scale = Math.max(0.68, fit);
    const cardW = Math.round(Math.min(vp.width * 0.74, 780 * scale));
    const cardH = Math.round(156 * scale);
    const x0 = cx - cardW * 0.5;
    const y0 =
      card.placement === 'lower-rule-banner'
        ? Math.round(stageBottom - cardH - 18 * scale)
        : Math.round(stageTop + 12 * scale);

    ctx.save();
    if (card.dimStrength > 0.005) {
      ctx.fillStyle = `rgba(5, 6, 8, ${card.dimStrength})`;
      ctx.fillRect(0, stageTop, vp.width, stageBottom - stageTop);
    }

    ctx.globalAlpha = card.opacity;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
    ctx.shadowBlur = 28;
    ctx.beginPath();
    ctx.roundRect(x0, y0, cardW, cardH, 22 * scale);
    ctx.fillStyle = 'rgba(11, 14, 20, 0.86)';
    ctx.fill();

    const borderGrad = ctx.createLinearGradient(x0, y0, x0, y0 + cardH);
    borderGrad.addColorStop(0, 'rgba(245, 183, 0, 0.78)');
    borderGrad.addColorStop(1, 'rgba(16, 185, 129, 0.72)');
    ctx.lineWidth = 2.1;
    ctx.strokeStyle = borderGrad;
    ctx.stroke();

    // Subtle divider hairline between the two rule lines
    ctx.shadowBlur = 0;
    const divGrad = ctx.createLinearGradient(x0 + 44 * scale, y0 + cardH * 0.5, x0 + cardW - 44 * scale, y0 + cardH * 0.5);
    divGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    divGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.14)');
    divGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.strokeStyle = divGrad;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x0 + 44 * scale, y0 + cardH * 0.5);
    ctx.lineTo(x0 + cardW - 44 * scale, y0 + cardH * 0.5);
    ctx.stroke();

    const linesToDraw = card.ruleLines && card.ruleLines.length > 0
      ? card.ruleLines
      : card.items.map((text, idx) => ({ text, tone: (idx === 0 ? 'gold' : 'emerald') as 'gold' | 'emerald' }));
    const sampleTexts = linesToDraw.map((l) => l.text);
    const isLtr =
      sampleTexts.length > 0 &&
      sampleTexts.every((s) => !/[\u0600-\u06FF]/.test(s)) &&
      sampleTexts.some((s) => /[A-Za-z]/.test(s));
    ctx.direction = isLtr ? 'ltr' : 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const maxRuleW = cardW - 56 * scale;
    linesToDraw.slice(0, 2).forEach((line, idx) => {
      const ly = y0 + cardH * (idx === 0 ? 0.28 : 0.74);
      let ruleSz = Math.round((isLtr ? 28 : 33) * scale);
      const fontStack = isLtr ? '"Montserrat", "Inter", sans-serif' : '"Cairo", "Tajawal", sans-serif';
      ctx.font = `800 ${ruleSz}px ${fontStack}`;
      while (ctx.measureText(line.text).width > maxRuleW && ruleSz > 16) {
        ruleSz -= 1;
        ctx.font = `800 ${ruleSz}px ${fontStack}`;
      }
      ctx.fillStyle = line.tone === 'emerald' ? '#34D399' : '#F5B700';
      ctx.shadowColor = line.tone === 'emerald' ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 183, 0, 0.35)';
      ctx.shadowBlur = 10;
      ctx.fillText(line.text, cx, ly);
    });

    ctx.restore();
    return;
  }

  if (card.placement === 'upper-glass') {
    // Sleek semi-transparent dark-glass Reference Save Card in the upper-middle Reels safe zone
    // Clear of right-side Instagram UI icons (<= 74% width) and never blocking the 1-2-1 diamond below
    const scale = Math.max(0.68, fit);
    const cardW = Math.round(Math.min(vp.width * 0.74, 780 * scale));
    const cardH = Math.round(252 * scale);
    const x0 = cx - cardW * 0.5;
    const y0 = Math.round(stageTop + 10 * scale);

    ctx.save();
    if (card.dimStrength > 0.005) {
      ctx.fillStyle = `rgba(5, 6, 8, ${card.dimStrength})`;
      ctx.fillRect(0, stageTop, vp.width, stageBottom - stageTop);
    }

    ctx.globalAlpha = card.opacity;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
    ctx.shadowBlur = 32;
    ctx.beginPath();
    ctx.roundRect(x0, y0, cardW, cardH, 24 * scale);
    ctx.fillStyle = 'rgba(11, 14, 20, 0.86)';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(245, 183, 0, 0.72)';
    ctx.stroke();

    // Subtle top gold accent hairline
    ctx.shadowBlur = 0;
    const accentGrad = ctx.createLinearGradient(x0 + 40 * scale, y0, x0 + cardW - 40 * scale, y0);
    accentGrad.addColorStop(0, 'rgba(245, 183, 0, 0)');
    accentGrad.addColorStop(0.5, 'rgba(245, 183, 0, 0.85)');
    accentGrad.addColorStop(1, 'rgba(245, 183, 0, 0)');
    ctx.strokeStyle = accentGrad;
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.moveTo(x0 + 40 * scale, y0 + 2);
    ctx.lineTo(x0 + cardW - 40 * scale, y0 + 2);
    ctx.stroke();

    // Gold Title
    const isLtrGlass = !/[\u0600-\u06FF]/.test(card.title + (card.headline ?? ''));
    const glassFont = isLtrGlass ? '"Montserrat", "Inter", sans-serif' : '"Cairo", "Tajawal", sans-serif';
    ctx.direction = isLtrGlass ? 'ltr' : 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round((isLtrGlass ? 25 : 29) * scale)}px ${glassFont}`;
    ctx.fillStyle = '#F5B700';
    ctx.fillText(card.title, cx, y0 + cardH * 0.23);

    // Bold High-Contrast Main Line (White + Red glow)
    if (card.headline) {
      ctx.font = `900 ${Math.round(40 * scale)}px "Cairo", "Tajawal", sans-serif`;
      ctx.shadowColor = 'rgba(239, 68, 68, 0.45)';
      ctx.shadowBlur = 14;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(card.headline, cx, y0 + cardH * 0.51);
      ctx.shadowBlur = 0;
    }

    // 3 Compact Pills beneath in a clean horizontal row
    const pills = card.compactPills && card.compactPills.length > 0 ? card.compactPills : card.items;
    if (pills.length > 0) {
      const pillY = y0 + cardH * 0.79;
      const pillH = Math.round(44 * scale);
      const pillGap = Math.round(11 * scale);
      const pillPadX = Math.round(16 * scale);
      ctx.font = `800 ${Math.round(22 * scale)}px "Cairo", "Tajawal", sans-serif`;
      const widths = pills.map((p) => Math.ceil(ctx.measureText(p).width) + pillPadX * 2);
      const totalW = widths.reduce((a, b) => a + b, 0) + pillGap * Math.max(0, pills.length - 1);
      // Draw RTL right-to-left
      let cursorRight = cx + totalW * 0.5;
      pills.forEach((pillText, idx) => {
        const pw = widths[idx]!;
        const px = cursorRight - pw;
        ctx.beginPath();
        ctx.roundRect(px, pillY - pillH * 0.5, pw, pillH, pillH * 0.5);
        ctx.fillStyle = 'rgba(245, 183, 0, 0.12)';
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = 'rgba(245, 183, 0, 0.52)';
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(pillText, px + pw * 0.5, pillY + 1);
        cursorRight -= pw + pillGap;
      });
    }

    ctx.restore();
    return;
  }

  if (card.placement === 'center-minimal') {
    // Dynamic Obsidian & Champagne-Gold Save Card (supports 3 or 4+ steps cleanly without overflow)
    const scale = Math.max(0.68, fit);
    const { cardW, cardH, headerH, rowH } = computeCenterMinimalCardMetrics(
      card.items.length,
      vp,
      scale
    );
    const x0 = cx - cardW * 0.5;
    const y0 = Math.round(stageTop + 24 * scale);
    const isLtrCard = !/[\u0600-\u06FF]/.test(card.title + (card.items[0] ?? ''));
    const fontFamily = isLtrCard
      ? '"Montserrat", "Inter", sans-serif'
      : '"Cairo", "Tajawal", sans-serif';

    ctx.save();
    if (card.dimStrength > 0.005) {
      ctx.fillStyle = `rgba(5, 6, 8, ${card.dimStrength})`;
      ctx.fillRect(0, stageTop, vp.width, stageBottom - stageTop);
    }

    ctx.globalAlpha = card.opacity;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.84)';
    ctx.shadowBlur = 26;
    ctx.beginPath();
    ctx.roundRect(x0, y0, cardW, cardH, 24 * scale);
    ctx.fillStyle = 'rgba(9, 12, 18, 0.94)';
    ctx.fill();

    const borderGrad = ctx.createLinearGradient(x0, y0, x0, y0 + cardH);
    borderGrad.addColorStop(0, 'rgba(212, 175, 55, 0.88)');
    borderGrad.addColorStop(1, 'rgba(16, 185, 129, 0.78)');
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = borderGrad;
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.direction = isLtrCard ? 'ltr' : 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Gold Card Header (auto-fit inside 88% card width)
    let titleSize = Math.round((isLtrCard ? 29 : 33) * scale);
    ctx.font = `900 ${titleSize}px ${fontFamily}`;
    while (ctx.measureText(card.title).width > cardW * 0.88 && titleSize > 18) {
      titleSize -= 2;
      ctx.font = `900 ${titleSize}px ${fontFamily}`;
    }
    ctx.fillStyle = '#F5C518';
    ctx.fillText(card.title, cx, y0 + Math.round(headerH * 0.52));

    // Subtle divider hairline below header
    const divY = y0 + headerH;
    const divGrad = ctx.createLinearGradient(x0 + 48 * scale, divY, x0 + cardW - 48 * scale, divY);
    divGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    divGrad.addColorStop(0.5, 'rgba(212, 175, 55, 0.42)');
    divGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.strokeStyle = divGrad;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x0 + 48 * scale, divY);
    ctx.lineTo(x0 + cardW - 48 * scale, divY);
    ctx.stroke();

    // Clean sequential stacked rows with generous vertical padding & auto-fit inside card bounds
    const maxItemW = cardW - Math.round(72 * scale);
    const lastIdx = card.items.length - 1;
    card.items.forEach((item, idx) => {
      const ry = divY + Math.round((idx + 0.5) * rowH);
      let itemSize = Math.round((isLtrCard ? 24 : card.items.length >= 4 ? 26 : 29) * scale);
      ctx.font = `800 ${itemSize}px ${fontFamily}`;
      while (ctx.measureText(item).width > maxItemW && itemSize > 16) {
        itemSize -= 1;
        ctx.font = `800 ${itemSize}px ${fontFamily}`;
      }
      ctx.fillStyle =
        idx === lastIdx ? '#34D399' : idx % 2 === 0 ? '#F8FAFC' : '#FDE68A';
      ctx.shadowColor = idx === lastIdx ? 'rgba(16, 185, 129, 0.30)' : 'rgba(0, 0, 0, 0.65)';
      ctx.shadowBlur = 8;
      ctx.fillText(item, cx, ry);
    });

    ctx.restore();
    return;
  }

  const cy = (stageTop + stageBottom) * 0.5;

  ctx.save();
  // Dim pitch cleanly behind save card
  ctx.fillStyle = `rgba(8, 10, 15, ${card.dimStrength})`;
  ctx.fillRect(0, stageTop, vp.width, stageBottom - stageTop);

  ctx.globalAlpha = card.opacity;
  const cardW = Math.round(760 * Math.max(0.68, fit));
  const cardH = Math.round(540 * Math.max(0.68, fit));
  const x0 = cx - cardW * 0.5;
  const y0 = cy - cardH * 0.5;

  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 42;
  ctx.beginPath();
  ctx.roundRect(x0, y0, cardW, cardH, 26 * fit);
  ctx.fillStyle = 'rgba(13, 17, 24, 0.94)';
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = 'rgba(245, 183, 0, 0.65)';
  ctx.stroke();

  // Minimal glowing 1-2-1 diamond diagram icon at top of card
  const iconCx = cx;
  const iconCy = y0 + cardH * 0.22;
  const dx = 54 * fit;
  const dy = 44 * fit;
  const nodes: Array<[number, number]> = [
    [iconCx, iconCy - dy],
    [iconCx - dx, iconCy],
    [iconCx, iconCy + dy],
    [iconCx + dx, iconCy],
  ];
  ctx.shadowBlur = 12;
  ctx.shadowColor = 'rgba(245, 183, 0, 0.6)';
  ctx.strokeStyle = 'rgba(245, 183, 0, 0.82)';
  ctx.lineWidth = 2.8 * fit;
  ctx.beginPath();
  ctx.moveTo(nodes[0]![0], nodes[0]![1]);
  ctx.lineTo(nodes[1]![0], nodes[1]![1]);
  ctx.lineTo(nodes[2]![0], nodes[2]![1]);
  ctx.lineTo(nodes[3]![0], nodes[3]![1]);
  ctx.closePath();
  ctx.fillStyle = 'rgba(245, 183, 0, 0.14)';
  ctx.fill();
  ctx.stroke();

  for (const [nx, ny] of nodes) {
    ctx.beginPath();
    ctx.arc(nx, ny, 7.5 * fit, 0, Math.PI * 2);
    ctx.fillStyle = '#F5B700';
    ctx.fill();
  }

  // Title
  const isLtrDefault = !/[\u0600-\u06FF]/.test(card.title + (card.items[0] ?? ''));
  const defaultFont = isLtrDefault ? '"Montserrat", "Inter", sans-serif' : '"Cairo", "Tajawal", sans-serif';
  ctx.shadowBlur = 0;
  ctx.direction = isLtrDefault ? 'ltr' : 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round((isLtrDefault ? 30 : 36) * Math.max(0.7, fit))}px ${defaultFont}`;
  ctx.fillStyle = '#F5B700';
  ctx.fillText(card.title, cx, y0 + cardH * 0.42);

  // 3 Bold Bullets
  const rowStartY = y0 + cardH * 0.58;
  const rowStep = cardH * 0.14;
  ctx.font = `800 ${Math.round((isLtrDefault ? 27 : 34) * Math.max(0.7, fit))}px ${defaultFont}`;
  card.items.forEach((item, idx) => {
    const ry = rowStartY + idx * rowStep;
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(item, cx, ry);
  });

  ctx.restore();
}

function drawTopMinimalCallout(
  ctx: CanvasRenderingContext2D,
  frame: MaydanFrameState,
  vp: ViewportDimensions
): void {
  const y = Math.round(vp.height * 0.082);
  const fit = Math.min(vp.width / 1080, vp.height / 1920);
  const scale = Math.max(0.68, fit);
  const rawText = frame.topCallout.trim();
  const text = frame.textDirection === 'ltr' ? rawText : ensureArabicCanvasLabel(rawText);
  if (!text) return;

  ctx.save();
  const isLatinOnly = /^[0-9\-\s]+$/.test(text);
  const isLtr = frame.textDirection === 'ltr' || isLatinOnly;
  ctx.direction = isLtr ? 'ltr' : 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Strict side padding (8% left + 8% right = 84% max text width) so no character ever clips in 9:16
  const maxCalloutW = Math.round(vp.width * 0.84);
  const fontStack = isLtr ? '"Montserrat", "Inter", sans-serif' : '"Cairo", "Tajawal", sans-serif';
  const weight = isLtr ? 800 : 900;

  let lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  let sz = Math.round((isLatinOnly ? 68 : lines.length > 1 ? 44 : isLtr ? 48 : 54) * scale);
  ctx.font = `${weight} ${sz}px ${fontStack}`;

  // Automatic balanced word-wrap into 2 lines when a single line overflows safe horizontal padding
  if (lines.length === 1 && ctx.measureText(lines[0]!).width > maxCalloutW) {
    const words = lines[0]!.split(/\s+/).filter(Boolean);
    if (words.length >= 3) {
      let bestSplit = Math.ceil(words.length / 2);
      let bestDiff = Infinity;
      for (let i = 1; i < words.length; i++) {
        const w1 = ctx.measureText(words.slice(0, i).join(' ')).width;
        const w2 = ctx.measureText(words.slice(i).join(' ')).width;
        const diff = Math.abs(w1 - w2);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestSplit = i;
        }
      }
      lines = [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
      sz = Math.round((isLtr ? 42 : 44) * scale);
      ctx.font = `${weight} ${sz}px ${fontStack}`;
    }
  }

  // Final responsive font-size clamp so EVERY wrapped line strictly stays inside horizontal margins
  const widestLine = () => Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
  while (widestLine() > maxCalloutW && sz > Math.round(24 * scale)) {
    sz -= 2;
    ctx.font = `${weight} ${sz}px ${fontStack}`;
  }

  const isMultiLine = lines.length > 1;
  const color =
    frame.topCalloutTone === 'gold'
      ? '#F5B700'
      : frame.topCalloutTone === 'red'
        ? '#F87171'
        : frame.topCalloutTone === 'emerald'
          ? '#34D399'
          : '#F8FAFC';

  const pop = frame.topCalloutPopScale || 1;
  if (Math.abs(pop - 1) > 0.001) {
    ctx.translate(vp.width / 2, y);
    ctx.scale(pop, pop);
    ctx.translate(-vp.width / 2, -y);
  }

  ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
  ctx.shadowBlur = 22;
  ctx.fillStyle = color;
  if (isMultiLine) {
    const lineGap = Math.round(sz * 1.28);
    const startY = y - ((lines.length - 1) * lineGap) / 2;
    lines.forEach((line, idx) => {
      ctx.fillStyle = idx === 0 ? '#F8FAFC' : color;
      ctx.fillText(line, vp.width / 2, startY + idx * lineGap);
    });
  } else {
    ctx.fillText(lines[0]!, vp.width / 2, y);
  }
  ctx.restore();
}

function drawKineticSubtitle(
  ctx: CanvasRenderingContext2D,
  frame: MaydanFrameState,
  vp: ViewportDimensions,
  baseY: number,
  studioBroadcastMode = false
): void {
  const rawChunk = frame.activeCaptionChunk;
  if (!rawChunk || rawChunk.words.length === 0) return;

  const isLtr = frame.textDirection === 'ltr';
  const displayWords = isLtr
    ? rawChunk.words
    : naturalizeArabicTacticalText(rawChunk.words.join(' '))
        .split(/\s+/)
        .filter(Boolean);
  if (displayWords.length === 0) return;
  const chunk = {
    ...rawChunk,
    words: displayWords,
    highlightWordIndex: Math.min(
      displayWords.length - 1,
      Math.max(0, rawChunk.highlightWordIndex)
    ),
  };

  const fit = Math.min(vp.width / 1080, vp.height / 1920);
  const scale = Math.max(0.72, fit);
  const maxW = Math.round(vp.width * 0.84);

  const ms = chunk.popProgressMs;
  let popScale = 1;
  if (ms < 65) {
    const u = Math.max(0, ms / 65);
    popScale = lerp(0.88, 1.03, 1 - Math.pow(1 - u, 2));
  } else if (ms < 110) {
    const u = (ms - 65) / 45;
    popScale = lerp(1.03, 1.0, u);
  }

  ctx.save();
  ctx.translate(vp.width / 2, baseY);
  ctx.scale(popScale, popScale);
  ctx.translate(-vp.width / 2, -baseY);

  const fontStack = isLtr ? '"Montserrat", "Inter", sans-serif' : '"Cairo", "Tajawal", sans-serif';
  let fontSize = Math.round((studioBroadcastMode ? (isLtr ? 38 : 44) : isLtr ? 36 : 40) * scale);
  ctx.font = `900 ${fontSize}px ${fontStack}`;
  const spaceW = () => ctx.measureText(' ').width * (isLtr ? 1.05 : 1.14);

  const measureWords = () => {
    const widths = chunk.words.map((w) => ctx.measureText(w).width);
    const total =
      widths.reduce((acc, w) => acc + w, 0) + spaceW() * Math.max(0, chunk.words.length - 1);
    return { widths, total };
  };

  let measured = measureWords();
  while (measured.total > maxW && fontSize > 22) {
    fontSize -= 2;
    ctx.font = `900 ${fontSize}px ${fontStack}`;
    measured = measureWords();
  }

  // Zero tiny/dim red text on captions: broadcast mode uses pure high-contrast White + Gold highlight
  const highlightHex = studioBroadcastMode
    ? '#F5C518'
    : chunk.tone === 'red'
      ? '#EF4444'
      : frame.topCalloutTone === 'emerald'
        ? '#10B981'
        : '#D4AF37';
  const highlightGlow = studioBroadcastMode
    ? 'rgba(245, 197, 24, 0.42)'
    : chunk.tone === 'red'
      ? 'rgba(239, 68, 68, 0.48)'
      : frame.topCalloutTone === 'emerald'
        ? 'rgba(16, 185, 129, 0.45)'
        : 'rgba(212, 175, 55, 0.45)';

  // Broadcast Obsidian-Gold sleek pill container (always enabled in studioBroadcastMode)
  if (studioBroadcastMode || frame.cinematicBroadcastPolish) {
    const padX = Math.round((studioBroadcastMode ? 36 : 28) * scale);
    const padY = Math.round((studioBroadcastMode ? 18 : 14) * scale);
    const pillW = Math.min(vp.width * 0.92, measured.total + padX * 2);
    const pillH = fontSize + padY * 2;
    const px = vp.width / 2 - pillW / 2;
    const py = baseY - pillH / 2;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, Math.round(22 * scale));
    ctx.fillStyle = studioBroadcastMode ? 'rgba(7, 10, 16, 0.90)' : 'rgba(7, 10, 16, 0.80)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
    ctx.shadowBlur = 20;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = studioBroadcastMode ? 2.0 : 1.3;
    ctx.strokeStyle = studioBroadcastMode
      ? 'rgba(212, 175, 55, 0.72)'
      : chunk.tone === 'red'
        ? 'rgba(239, 68, 68, 0.38)'
        : frame.topCalloutTone === 'emerald'
          ? 'rgba(16, 185, 129, 0.38)'
          : 'rgba(212, 175, 55, 0.34)';
    ctx.stroke();
    ctx.restore();
  }

  ctx.textBaseline = 'middle';
  const sp = spaceW();

  if (isLtr) {
    ctx.textAlign = 'left';
    ctx.direction = 'ltr';
    let cursorLeft = vp.width / 2 - measured.total / 2;

    for (let i = 0; i < chunk.words.length; i++) {
      const word = chunk.words[i]!;
      const wWidth = measured.widths[i]!;
      const isHit = i === chunk.highlightWordIndex;

      ctx.fillStyle = isHit ? highlightHex : '#FFFFFF';
      ctx.shadowColor = isHit ? highlightGlow : 'rgba(0, 0, 0, 0.9)';
      ctx.shadowBlur = isHit ? 10 : 8;

      ctx.fillText(word, cursorLeft, baseY);
      cursorLeft += wWidth + sp;
    }
  } else {
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    let cursorRight = vp.width / 2 + measured.total / 2;

    for (let i = 0; i < chunk.words.length; i++) {
      const word = chunk.words[i]!;
      const wWidth = measured.widths[i]!;
      const isHit = i === chunk.highlightWordIndex;

      ctx.fillStyle = isHit ? highlightHex : '#FFFFFF';
      ctx.shadowColor = isHit ? highlightGlow : 'rgba(0, 0, 0, 0.9)';
      ctx.shadowBlur = isHit ? 10 : 8;

      ctx.fillText(word, cursorRight, baseY);
      cursorRight -= wWidth + sp;
    }
  }

  ctx.restore();
}

function drawBottomWatermark(
  ctx: CanvasRenderingContext2D,
  y: number,
  vp: ViewportDimensions,
  text = WATERMARK_HANDLE,
  opacity = 1
): void {
  if (opacity <= 0.01) return;
  const fit = Math.min(vp.width / 1080, vp.height / 1920);
  const isBrandWordmark = text === 'MAYDAN';
  const isSeriesBar =
    text.includes('EP 01 / 11') || text.includes('NEXT: EP') || text.includes('EP 01/11');
  ctx.save();
  ctx.globalAlpha = clamp01(opacity);
  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (isSeriesBar) {
    const barY = Math.round(vp.height * SERIES_BAR_SAFE_Y_RATIO);
    const pillH = Math.round(44 * Math.max(0.75, fit));
    ctx.font = `800 ${Math.round(22 * Math.max(0.75, fit))}px "Montserrat", sans-serif`;
    const tw = ctx.measureText(text).width;
    const pillW = tw + Math.round(48 * Math.max(0.75, fit));
    ctx.beginPath();
    ctx.roundRect(vp.width / 2 - pillW / 2, barY - pillH / 2, pillW, pillH, pillH / 2);
    ctx.fillStyle = 'rgba(10, 14, 20, 0.88)';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(245, 183, 0, 0.55)';
    ctx.stroke();
    ctx.fillStyle = '#F5B700';
    ctx.fillText(text, vp.width / 2, barY + 1);
  } else {
    ctx.font = isBrandWordmark
      ? `800 ${Math.round(24 * Math.max(0.75, fit))}px "Montserrat", sans-serif`
      : `700 ${Math.round(25 * Math.max(0.75, fit))}px "Montserrat", sans-serif`;
    ctx.fillStyle = isBrandWordmark ? 'rgba(245, 183, 0, 0.82)' : 'rgba(241, 245, 249, 0.46)';
    ctx.fillText(isBrandWordmark ? 'M A Y D A N' : text, vp.width / 2, y);
  }
  ctx.restore();
}

function drawSeriesCornerBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  vp: ViewportDimensions
): void {
  const fit = Math.min(vp.width / 1080, vp.height / 1920);
  const scale = Math.max(0.72, fit);
  const padX = Math.round(18 * scale);
  const h = Math.round(40 * scale);
  const x = Math.round(vp.width * 0.055);
  const y = Math.round(vp.height * 0.145);

  ctx.save();
  ctx.direction = 'ltr';
  ctx.font = `800 ${Math.round(22 * scale)}px "Montserrat", sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10 * scale);
  ctx.fillStyle = 'rgba(10, 14, 20, 0.82)';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(245, 183, 0, 0.62)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F5B700';
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}

function drawTopProgressBar(
  ctx: CanvasRenderingContext2D,
  progress01: number,
  vp: ViewportDimensions
): void {
  const p = clamp01(progress01);
  if (p <= 0.001) return;
  const w = vp.width * p;

  ctx.save();
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, 'rgba(245, 183, 0, 0.82)');
  grad.addColorStop(1, '#FFD54F');
  ctx.fillStyle = grad;
  ctx.shadowColor = 'rgba(245, 183, 0, 0.85)';
  ctx.shadowBlur = 10;
  ctx.fillRect(0, 0, w, 3);
  ctx.restore();
}

function drawPlayerPortraitOrJersey(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  img: HTMLImageElement | null | undefined,
  isCutout: boolean,
  jerseyNumber: number,
  positionCode: string,
  accentHex: string,
  isLtr = false
): void {
  const stdNumber = resolveStandardPositionNumber({
    label: String(jerseyNumber),
    role: positionCode.split(' ')[0],
    id: positionCode.split(' ')[0],
  });
  ctx.save();
  if (img && img.complete && img.naturalWidth > 0) {
    if (isCutout) {
      // Transparent cutout floats cleanly with subtle champagne-gold rim backlight
      const rim = ctx.createRadialGradient(cx, cy - radius * 0.1, radius * 0.15, cx, cy, radius * 1.18);
      rim.addColorStop(0, 'rgba(212, 175, 55, 0.42)');
      rim.addColorStop(0.65, 'rgba(212, 175, 55, 0.10)');
      rim.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.18, 0, Math.PI * 2);
      ctx.fill();

      const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const drawH = radius * 2.15;
      const drawW = drawH * aspect;
      ctx.shadowColor = 'rgba(212, 175, 55, 0.38)';
      ctx.shadowBlur = 10;
      ctx.drawImage(img, cx - drawW * 0.5, cy - drawH * 0.52, drawW, drawH);
    } else {
      // Opaque portrait clipped cleanly inside a sleek circular obsidian-gold medallion frame
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.save();
      ctx.clip();
      const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
      const box = radius * 2;
      let drawW = box;
      let drawH = box;
      if (aspect > 1) {
        drawW = box * aspect;
      } else {
        drawH = box / Math.max(0.2, aspect);
      }
      ctx.drawImage(img, cx - drawW * 0.5, cy - drawH * 0.44, drawW, drawH);
      ctx.restore();

      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(2, radius * 0.065);
      ctx.strokeStyle = accentHex;
      ctx.stroke();
    }
  } else {
    // Built-in Obsidian & Champagne-Gold tactical jersey badge fallback (zero empty boxes)
    const grad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
    grad.addColorStop(0, '#171C26');
    grad.addColorStop(1, '#090C12');

    // Shield silhouette
    ctx.beginPath();
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx + radius * 0.86, cy - radius * 0.68);
    ctx.lineTo(cx + radius * 0.78, cy + radius * 0.25);
    ctx.quadraticCurveTo(cx + radius * 0.45, cy + radius * 0.85, cx, cy + radius);
    ctx.quadraticCurveTo(cx - radius * 0.45, cy + radius * 0.85, cx - radius * 0.78, cy + radius * 0.25);
    ctx.lineTo(cx - radius * 0.86, cy - radius * 0.68);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = Math.max(2, radius * 0.065);
    ctx.strokeStyle = accentHex;
    ctx.stroke();

    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accentHex;
    ctx.font = `900 ${Math.round(radius * 0.78)}px "Montserrat", sans-serif`;
    ctx.fillText(stdNumber, cx, cy - radius * 0.08);

    const roleCaption = isLtr
      ? positionCode.split(' ')[0] ?? positionCode
      : getArabicRoleTitleFromCode(positionCode);
    ctx.direction = isLtr ? 'ltr' : 'rtl';
    ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
    ctx.font = isLtr
      ? `800 ${Math.max(10, Math.round(radius * 0.28))}px "Montserrat", sans-serif`
      : `800 ${Math.max(10, Math.round(radius * 0.26))}px "Cairo", "Tajawal", sans-serif`;
    ctx.fillText(roleCaption, cx, cy + radius * 0.50);
  }
  ctx.restore();
}

function drawPlayerCardOverlay(
  ctx: CanvasRenderingContext2D,
  overlay: PlayerCardFrameOverlay,
  vp: ViewportDimensions,
  stageTop: number,
  isLtr: boolean,
  playerImages?: Record<string, HTMLImageElement | null>,
  playerAssetsMeta?: Record<string, { isCutout: boolean }>
): void {
  if (overlay.opacity <= 0.01) return;
  const fit = Math.min(vp.width / 1080, vp.height / 1920);
  const scale = Math.max(0.68, fit);
  const m = clamp01(overlay.morphT);
  const isVs = overlay.mode === 'style_vs_style' && Boolean(overlay.comparePlayerId);

  const imgA = playerImages?.[overlay.playerId] ?? null;
  const isCutoutA = Boolean(playerAssetsMeta?.[overlay.playerId]?.isCutout);
  const imgB = overlay.comparePlayerId ? playerImages?.[overlay.comparePlayerId] ?? null : null;
  const isCutoutB = Boolean(
    overlay.comparePlayerId && playerAssetsMeta?.[overlay.comparePlayerId]?.isCutout
  );

  const fontStack = isLtr ? '"Plus Jakarta Sans", "Montserrat", sans-serif' : '"Cairo", "Tajawal", sans-serif';

  // Sleek 1.8s Minimal Hairline Broadcast Intro (no oversized card blocking tokens)
  if (overlay.minimalBroadcastIntro) {
    const barW = Math.round((isVs ? 420 : 380) * scale);
    const barH = Math.round(76 * scale);
    const barX = Math.round(vp.width * 0.052);
    const barY = stageTop + Math.round(16 * scale);
    ctx.save();
    ctx.globalAlpha = clamp01(overlay.opacity);
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, Math.round(12 * scale));
    ctx.fillStyle = 'rgba(11, 15, 22, 0.90)';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(245, 197, 24, 0.65)';
    ctx.stroke();

    const avR = Math.round(25 * scale);
    const avY = barY + barH * 0.5;
    drawPlayerPortraitOrJersey(
      ctx,
      barX + avR + 12 * scale,
      avY,
      avR,
      imgA,
      isCutoutA,
      overlay.jerseyNumber,
      overlay.positionCode,
      '#F5C518',
      isLtr
    );
    const textX = barX + avR * 2 + 24 * scale;
    const maxTextW = barW - (avR * 2 + 34 * scale);
    ctx.direction = isLtr ? 'ltr' : 'rtl';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let nameSz = Math.round(21 * scale);
    ctx.font = `800 ${nameSz}px ${fontStack}`;
    while (ctx.measureText(overlay.playerName).width > maxTextW && nameSz > 13) {
      nameSz -= 1;
      ctx.font = `800 ${nameSz}px ${fontStack}`;
    }
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(overlay.playerName, textX, barY + barH * 0.34);
    ctx.font = `700 ${Math.round(14 * scale)}px ${fontStack}`;
    ctx.fillStyle = '#F5C518';
    const microSub = isLtr
      ? `${overlay.positionCode} · #${overlay.jerseyNumber} — ${overlay.subtitle}`
      : `${getArabicRoleTitleFromCode(overlay.positionCode)} — ${naturalizeArabicTacticalText(overlay.subtitle)}`;
    ctx.fillText(microSub, textX, barY + barH * 0.68, maxTextW);
    ctx.restore();
    return;
  }

  // Morph smoothly from centered intro card (m=0) to sleek top-corner badge (m=1)
  const introW = Math.round((isVs ? 820 : 660) * scale);
  const introH = Math.round((isVs ? 440 : 480) * scale);
  const badgeW = Math.round((isVs ? 348 : 300) * scale);
  const badgeH = Math.round(86 * scale);

  const curW = lerp(introW, badgeW, m);
  const curH = lerp(introH, badgeH, m);

  const introX = vp.width * 0.5 - introW * 0.5;
  const introY = stageTop + Math.round(140 * scale);
  const badgeX = Math.round(vp.width * 0.052);
  const badgeY = stageTop + Math.round(18 * scale);

  const x0 = lerp(introX, badgeX, m);
  const y0 = lerp(introY, badgeY, m);
  const radius = lerp(28 * scale, 18 * scale, m);

  ctx.save();
  ctx.globalAlpha = clamp01(overlay.opacity);

  // Subtle dark scrim only during centered intro card phase
  if (m < 0.75) {
    ctx.fillStyle = `rgba(5, 7, 11, ${(1 - m / 0.75) * 0.42})`;
    ctx.fillRect(0, stageTop, vp.width, vp.height * 0.68);
  }

  // Obsidian & Champagne-Gold Card Shell
  ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
  ctx.shadowBlur = lerp(28, 12, m);
  ctx.beginPath();
  ctx.roundRect(x0, y0, curW, curH, radius);
  const bgGrad = ctx.createLinearGradient(x0, y0, x0 + curW, y0 + curH);
  bgGrad.addColorStop(0, 'rgba(13, 17, 25, 0.95)');
  bgGrad.addColorStop(1, 'rgba(7, 9, 14, 0.93)');
  ctx.fillStyle = bgGrad;
  ctx.fill();

  ctx.shadowBlur = 0;
  const borderGrad = ctx.createLinearGradient(x0, y0, x0 + curW, y0 + curH);
  borderGrad.addColorStop(0, 'rgba(212, 175, 55, 0.92)');
  borderGrad.addColorStop(0.5, 'rgba(245, 208, 102, 0.55)');
  borderGrad.addColorStop(1, isVs ? 'rgba(16, 185, 129, 0.85)' : 'rgba(212, 175, 55, 0.82)');
  ctx.lineWidth = lerp(2.6, 1.6, m);
  ctx.strokeStyle = borderGrad;
  ctx.stroke();

  if (m < 0.52) {
    // Centered Cinematic Intro Card Layout
    const contentAlpha = 1 - m / 0.52;
    ctx.save();
    ctx.globalAlpha = clamp01(overlay.opacity * contentAlpha);

    if (isVs && overlay.comparePlayerName) {
      // Split-screen Dual VS Card
      const leftCx = x0 + curW * 0.27;
      const rightCx = x0 + curW * 0.73;
      const pCy = y0 + curH * 0.41;
      const pRad = Math.round(92 * scale);

      drawPlayerPortraitOrJersey(
        ctx,
        leftCx,
        pCy,
        pRad,
        imgA,
        isCutoutA,
        overlay.jerseyNumber,
        overlay.positionCode,
        '#D4AF37',
        isLtr
      );
      drawPlayerPortraitOrJersey(
        ctx,
        rightCx,
        pCy,
        pRad,
        imgB,
        isCutoutB,
        overlay.compareJerseyNumber ?? 10,
        overlay.positionCode,
        '#10B981',
        isLtr
      );

      // Center VS Medallion
      ctx.beginPath();
      ctx.arc(x0 + curW * 0.5, pCy, 32 * scale, 0, Math.PI * 2);
      ctx.fillStyle = '#090C12';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#D4AF37';
      ctx.stroke();
      ctx.direction = isLtr ? 'ltr' : 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#D4AF37';
      ctx.font = `900 ${Math.round(24 * scale)}px ${isLtr ? '"Montserrat", sans-serif' : '"Cairo", "Tajawal", sans-serif'}`;
      ctx.fillText(isLtr ? 'VS' : 'ضد', x0 + curW * 0.5, pCy + 1);

      // Names & Subtitles
      ctx.direction = isLtr ? 'ltr' : 'rtl';
      ctx.font = `900 ${Math.round(28 * scale)}px ${fontStack}`;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(overlay.playerName, leftCx, y0 + curH * 0.76);
      ctx.fillText(overlay.comparePlayerName, rightCx, y0 + curH * 0.76);

      ctx.font = `700 ${Math.round(19 * scale)}px ${fontStack}`;
      ctx.fillStyle = '#D4AF37';
      ctx.fillText(isLtr ? overlay.subtitle : naturalizeArabicTacticalText(overlay.subtitle), leftCx, y0 + curH * 0.88);
      ctx.fillStyle = '#34D399';
      ctx.fillText(
        isLtr ? overlay.compareSubtitle ?? '' : naturalizeArabicTacticalText(overlay.compareSubtitle ?? ''),
        rightCx,
        y0 + curH * 0.88
      );
    } else {
      // Single World-Class Star Card
      const centerX = x0 + curW * 0.5;
      const pCy = y0 + curH * 0.39;
      const pRad = Math.round(112 * scale);

      // Top position tag (strictly Arabic role title in AR mode, EN code+# in EN mode)
      ctx.direction = isLtr ? 'ltr' : 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = isLtr
        ? `800 ${Math.round(20 * scale)}px "Montserrat", sans-serif`
        : `800 ${Math.round(22 * scale)}px "Cairo", "Tajawal", sans-serif`;
      ctx.fillStyle = '#D4AF37';
      ctx.fillText(
        isLtr
          ? `${overlay.positionCode}  ·  #${overlay.jerseyNumber}`
          : getArabicRoleTitleFromCode(overlay.positionCode),
        centerX,
        y0 + curH * 0.11
      );

      drawPlayerPortraitOrJersey(
        ctx,
        centerX,
        pCy,
        pRad,
        imgA,
        isCutoutA,
        overlay.jerseyNumber,
        overlay.positionCode,
        '#D4AF37',
        isLtr
      );

      // Player Name
      ctx.direction = isLtr ? 'ltr' : 'rtl';
      let nameSize = Math.round(42 * scale);
      ctx.font = `900 ${nameSize}px ${fontStack}`;
      while (ctx.measureText(overlay.playerName).width > curW * 0.88 && nameSize > 22) {
        nameSize -= 2;
        ctx.font = `900 ${nameSize}px ${fontStack}`;
      }
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(overlay.playerName, centerX, y0 + curH * 0.74);

      // Blueprint Subtitle
      ctx.font = `800 ${Math.round(23 * scale)}px ${fontStack}`;
      ctx.fillStyle = '#D4AF37';
      ctx.fillText(
        isLtr ? overlay.subtitle : naturalizeArabicTacticalText(overlay.subtitle),
        centerX,
        y0 + curH * 0.87
      );
    }
    ctx.restore();
  } else {
    // Sleek Top-Corner Badge Layout (0:03–0:22)
    const badgeAlpha = clamp01((m - 0.52) / 0.48);
    ctx.save();
    ctx.globalAlpha = clamp01(overlay.opacity * badgeAlpha);

    const avR = Math.round(29 * scale);
    const avY = y0 + curH * 0.5;
    if (isVs && overlay.comparePlayerName) {
      drawPlayerPortraitOrJersey(
        ctx,
        x0 + avR + 12 * scale,
        avY,
        avR * 0.88,
        imgA,
        isCutoutA,
        overlay.jerseyNumber,
        overlay.positionCode,
        '#D4AF37',
        isLtr
      );
      drawPlayerPortraitOrJersey(
        ctx,
        x0 + curW - avR - 12 * scale,
        avY,
        avR * 0.88,
        imgB,
        isCutoutB,
        overlay.compareJerseyNumber ?? 10,
        overlay.positionCode,
        '#10B981',
        isLtr
      );
      ctx.direction = isLtr ? 'ltr' : 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#D4AF37';
      ctx.font = `900 ${Math.round(20 * scale)}px ${isLtr ? '"Montserrat", sans-serif' : '"Cairo", "Tajawal", sans-serif'}`;
      ctx.fillText(isLtr ? 'VS' : 'ضد', x0 + curW * 0.5, y0 + curH * 0.36);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = `800 ${Math.round(14 * scale)}px ${isLtr ? '"Montserrat", sans-serif' : '"Cairo", "Tajawal", sans-serif'}`;
      ctx.fillText(
        isLtr ? overlay.positionCode : getArabicRoleTitleFromCode(overlay.positionCode),
        x0 + curW * 0.5,
        y0 + curH * 0.68
      );
    } else {
      drawPlayerPortraitOrJersey(
        ctx,
        x0 + avR + 14 * scale,
        avY,
        avR,
        imgA,
        isCutoutA,
        overlay.jerseyNumber,
        overlay.positionCode,
        '#D4AF37',
        isLtr
      );

      const textX = x0 + avR * 2 + 28 * scale;
      const maxTextW = curW - (avR * 2 + 40 * scale);
      ctx.direction = isLtr ? 'ltr' : 'rtl';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      let badgeNameSize = Math.round(22 * scale);
      ctx.font = `900 ${badgeNameSize}px ${fontStack}`;
      while (ctx.measureText(overlay.playerName).width > maxTextW && badgeNameSize > 14) {
        badgeNameSize -= 1;
        ctx.font = `900 ${badgeNameSize}px ${fontStack}`;
      }
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(overlay.playerName, textX, y0 + curH * 0.36);

      ctx.direction = isLtr ? 'ltr' : 'rtl';
      ctx.font = isLtr
        ? `800 ${Math.round(15 * scale)}px "Montserrat", sans-serif`
        : `800 ${Math.round(16 * scale)}px "Cairo", "Tajawal", sans-serif`;
      ctx.fillStyle = '#D4AF37';
      ctx.fillText(
        isLtr
          ? `${overlay.positionCode} · #${overlay.jerseyNumber}`
          : getArabicRoleTitleFromCode(overlay.positionCode),
        textX,
        y0 + curH * 0.68
      );
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawBroadcastHudOverlay(
  ctx: CanvasRenderingContext2D,
  frame: MaydanFrameState,
  vp: ViewportDimensions,
  options: MaydanRenderOptions
): void {
  const fit = Math.min(vp.width / 1080, vp.height / 1920);
  const scale = Math.max(0.68, fit);
  const isLtr = frame.textDirection === 'ltr';

  // Derive BroadcastHudState automatically in studioBroadcastMode if preset didn't specify it explicitly
  const derivedHeadline = (frame.topCallout || '')
    .replace(/[❌⚠️✓💎🎯🛡️📌⚽🤯🔥⚡]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanSceneTitle = (options.sceneTitle || '')
    .replace(/^\d+\.\s*/, '')
    .replace(/[❌⚠️✓💎🎯🛡️📌⚽🤯🔥⚡]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const rawSubtitle = (frame.subtitleText || '').trim();
  const resolvedDerivedHeadline =
    cleanSceneTitle.length > 0 && (derivedHeadline === rawSubtitle || !derivedHeadline)
      ? cleanSceneTitle
      : derivedHeadline;
  const hud = frame.broadcastHud ?? {
    sceneTag: options.sceneTag || `${isLtr ? 'Scene' : 'السيناريو'} ${frame.sceneIndex + 1}`,
    headline: resolvedDerivedHeadline,
    badgeType: frame.topCalloutTone === 'red' ? ('x' as const) : ('check' as const),
    slideProgress: clamp01(frame.localProgress * 5.5 + 0.15),
    topLeftBrand: 'MAYDAN',
  };

  // 1. Top Broadcast Bar (Safe Area: ~4.4% from top)
  const topBarY = Math.round(vp.height * 0.044);
  const sidePad = Math.round(vp.width * 0.055);
  const pillH = Math.round(48 * scale);

  // Top-Left Clean MAYDAN Logo Badge
  const brandLabel = hud.topLeftBrand || 'MAYDAN';
  ctx.save();
  ctx.direction = 'ltr';
  ctx.font = `900 ${Math.round(25 * scale)}px "Montserrat", sans-serif`;
  const logoTextW = ctx.measureText(brandLabel).width;
  const logoBadgeW = logoTextW + Math.round(44 * scale);
  ctx.beginPath();
  ctx.roundRect(sidePad, topBarY, logoBadgeW, pillH, Math.round(14 * scale));
  ctx.fillStyle = 'rgba(8, 12, 18, 0.78)';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.65)';
  ctx.stroke();

  // Small gold emblem dot/bar inside logo
  ctx.fillStyle = '#F5C518';
  ctx.beginPath();
  ctx.roundRect(sidePad + 12 * scale, topBarY + pillH * 0.28, 5 * scale, pillH * 0.44, 3);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(brandLabel, sidePad + 24 * scale, topBarY + pillH * 0.52);
  ctx.restore();

  // Top-Right Bold White Scene Tag Pill
  const cleanSceneTag = hud.sceneTag.trim();
  if (cleanSceneTag) {
    ctx.save();
    const isTagLtr = !/[\u0600-\u06FF]/.test(cleanSceneTag);
    ctx.direction = isTagLtr ? 'ltr' : 'rtl';
    ctx.font = isTagLtr
      ? `800 ${Math.round(21 * scale)}px "Montserrat", sans-serif`
      : `800 ${Math.round(22 * scale)}px "Cairo", "Tajawal", sans-serif`;
    const tw = ctx.measureText(cleanSceneTag).width;
    const tagW = Math.min(vp.width * 0.42, tw + Math.round(38 * scale));
    const tagX = vp.width - sidePad - tagW;
    ctx.beginPath();
    ctx.roundRect(tagX, topBarY, tagW, pillH, Math.round(14 * scale));
    ctx.fillStyle = 'rgba(8, 12, 18, 0.80)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.34)';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(cleanSceneTag, tagX + tagW * 0.5, topBarY + pillH * 0.52, tagW - 18 * scale);
    ctx.restore();
  }

  // Suppress Glassmorphism alert card if a center saveCard or viral excuseLines / explicit kineticHeadline (without custom broadcastHud) is occupying the upper-middle zone
  const hasCenterCard =
    frame.saveCard &&
    (frame.saveCard.placement === 'center' || frame.saveCard.placement === 'center-minimal');
  const hasViralHeadlineCollision =
    !frame.broadcastHud && Boolean(frame.viralOverlay?.kineticHeadline || frame.viralOverlay?.excuseLines);
  if (hasCenterCard || hasViralHeadlineCollision || !hud.headline) {
    return;
  }

  // 2. Upper-Middle Frosted Glassmorphism Alert Card
  const slideEase = easeOutExpo(clamp01(hud.slideProgress));
  const slideOffsetX = (1 - slideEase) * Math.round(70 * scale);
  const cardAlpha = clamp01(hud.slideProgress * 2.2);

  ctx.save();
  ctx.globalAlpha = cardAlpha;
  const isHeadlineLtr = !/[\u0600-\u06FF]/.test(hud.headline);
  const fontStack = isHeadlineLtr
    ? '"Montserrat", "Inter", sans-serif'
    : '"Cairo", "Tajawal", sans-serif';
  let fontSize = Math.round((isHeadlineLtr ? 33 : 38) * scale);
  ctx.font = `900 ${fontSize}px ${fontStack}`;

  const maxCardW = Math.round(vp.width * 0.89);
  const badgeRadius = Math.round(28 * scale);
  const textReserve = badgeRadius * 2 + Math.round(64 * scale);
  let headlineLines = hud.headline
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (headlineLines.length === 1 && ctx.measureText(headlineLines[0]!).width > maxCardW - textReserve) {
    const words = headlineLines[0]!.split(/\s+/).filter(Boolean);
    if (words.length >= 3) {
      let bestSplit = Math.ceil(words.length / 2);
      let bestDiff = Infinity;
      for (let i = 1; i < words.length; i++) {
        const w1 = ctx.measureText(words.slice(0, i).join(' ')).width;
        const w2 = ctx.measureText(words.slice(i).join(' ')).width;
        if (Math.abs(w1 - w2) < bestDiff) {
          bestDiff = Math.abs(w1 - w2);
          bestSplit = i;
        }
      }
      headlineLines = [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
      fontSize = Math.round((isHeadlineLtr ? 28 : 32) * scale);
      ctx.font = `900 ${fontSize}px ${fontStack}`;
    }
  }
  while (
    Math.max(...headlineLines.map((l) => ctx.measureText(l).width), 0) > maxCardW - textReserve &&
    fontSize > Math.round(20 * scale)
  ) {
    fontSize -= 2;
    ctx.font = `900 ${fontSize}px ${fontStack}`;
  }

  const widestLine = Math.max(...headlineLines.map((l) => ctx.measureText(l).width), 160 * scale);
  const cardW = Math.min(maxCardW, Math.max(Math.round(440 * scale), widestLine + textReserve + 28 * scale));
  const lineGap = Math.round(fontSize * 1.32);
  const cardH = Math.max(Math.round(86 * scale), headlineLines.length * lineGap + Math.round(32 * scale));
  const cardX = vp.width * 0.5 - cardW * 0.5 + slideOffsetX;
  const cardY = Math.round(vp.height * 0.098);

  // Frosted dark-glass card shell
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, Math.round(22 * scale));
  const glassGrad = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
  glassGrad.addColorStop(0, 'rgba(20, 26, 36, 0.84)');
  glassGrad.addColorStop(1, 'rgba(9, 13, 20, 0.88)');
  ctx.fillStyle = glassGrad;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Rim border tinted by badge type
  ctx.lineWidth = 1.8;
  ctx.strokeStyle =
    hud.badgeType === 'x'
      ? 'rgba(239, 68, 68, 0.75)'
      : 'rgba(212, 175, 55, 0.78)';
  ctx.stroke();

  // Top frosted specular highlight
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(cardX + 20 * scale, cardY + 2);
  ctx.lineTo(cardX + cardW - 20 * scale, cardY + 2);
  ctx.stroke();

  // Glowing circular badge on the RIGHT side of the card
  const badgeCx = cardX + cardW - Math.round(24 * scale) - badgeRadius;
  const badgeCy = cardY + cardH * 0.5;
  ctx.save();
  ctx.shadowColor =
    hud.badgeType === 'x' ? 'rgba(239, 68, 68, 0.85)' : 'rgba(245, 197, 24, 0.85)';
  ctx.shadowBlur = 18 * scale;
  ctx.beginPath();
  ctx.arc(badgeCx, badgeCy, badgeRadius, 0, Math.PI * 2);
  const badgeGrad = ctx.createRadialGradient(
    badgeCx - badgeRadius * 0.25,
    badgeCy - badgeRadius * 0.25,
    badgeRadius * 0.1,
    badgeCx,
    badgeCy,
    badgeRadius
  );
  if (hud.badgeType === 'x') {
    badgeGrad.addColorStop(0, '#FF6B6B');
    badgeGrad.addColorStop(1, '#DC2626');
  } else {
    badgeGrad.addColorStop(0, '#FFE47A');
    badgeGrad.addColorStop(1, '#D4AF37');
  }
  ctx.fillStyle = badgeGrad;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = hud.badgeType === 'x' ? '#FECACA' : '#FFFBEB';
  ctx.stroke();

  // Badge symbol ('✕' / '✓' / 'VS')
  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = hud.badgeType === 'x' ? '#FFFFFF' : '#090B0E';
  if (hud.badgeType === 'vs') {
    ctx.font = `900 ${Math.round(22 * scale)}px "Montserrat", sans-serif`;
    ctx.fillText('VS', badgeCx, badgeCy + 1);
  } else if (hud.badgeType === 'x') {
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = Math.max(3, 4.2 * scale);
    ctx.lineCap = 'round';
    const d = badgeRadius * 0.38;
    ctx.beginPath();
    ctx.moveTo(badgeCx - d, badgeCy - d);
    ctx.lineTo(badgeCx + d, badgeCy + d);
    ctx.moveTo(badgeCx + d, badgeCy - d);
    ctx.lineTo(badgeCx - d, badgeCy + d);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#090B0E';
    ctx.lineWidth = Math.max(3, 4.4 * scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(badgeCx - badgeRadius * 0.36, badgeCy + 2 * scale);
    ctx.lineTo(badgeCx - badgeRadius * 0.08, badgeCy + badgeRadius * 0.30);
    ctx.lineTo(badgeCx + badgeRadius * 0.38, badgeCy - badgeRadius * 0.28);
    ctx.stroke();
  }
  ctx.restore();

  // Bold white Arabic headline text beside badge
  const textAreaLeft = cardX + Math.round(22 * scale);
  const textAreaRight = badgeCx - badgeRadius - Math.round(18 * scale);
  const textMidX = (textAreaLeft + textAreaRight) * 0.5;
  ctx.direction = isHeadlineLtr ? 'ltr' : 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${fontSize}px ${fontStack}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 8;

  const firstY = cardY + cardH * 0.5 - ((headlineLines.length - 1) * lineGap) * 0.5;
  headlineLines.forEach((line, idx) => {
    ctx.fillText(line, textMidX, firstY + idx * lineGap, textAreaRight - textAreaLeft);
  });

  ctx.restore();
}

function drawDualCutoutPngOverlay(
  ctx: CanvasRenderingContext2D,
  frame: MaydanFrameState,
  vp: ViewportDimensions,
  playerImages?: Record<string, HTMLImageElement | null>
): void {
  const rightImg = playerImages?.['cutout-right'] ?? null;
  const leftImg = playerImages?.['cutout-left'] ?? null;
  const hasRight = Boolean(rightImg && rightImg.complete && rightImg.naturalWidth > 0);
  const hasLeft = Boolean(leftImg && leftImg.complete && leftImg.naturalWidth > 0);

  // STRICT ZERO PLACEHOLDER RULE: when no PNG cutouts are uploaded, draw nothing!
  if (!hasRight && !hasLeft) return;

  // Determine cutout choreography state: explicit dualCutoutOverlay OR clean Scene 1 entrance fallback
  const explicit = frame.dualCutoutOverlay;
  const fallbackActive =
    !explicit && frame.sceneIndex === 0 && frame.timeSec < 2.6 && frame.progress01 > 0;
  const state: DualCutoutOverlayState | null = explicit
    ? explicit
    : fallbackActive
      ? {
          active: true,
          rightProgress: clamp01((frame.timeSec - 0.0) / 0.45),
          leftProgress: clamp01((frame.timeSec - (hasRight ? 0.85 : 0.0)) / 0.45),
          vsSnapProgress: clamp01((frame.timeSec - 1.65) / 0.35),
          exitProgress: clamp01((frame.timeSec - 2.2) / 0.4),
        }
      : null;

  if (!state || !state.active) return;
  const exit = clamp01(state.exitProgress ?? 0);
  if (exit >= 0.99) return;

  const fit = Math.min(vp.width / 1080, vp.height / 1920);
  const scale = Math.max(0.68, fit);
  const overallAlpha = 1 - easeOutExpo(exit);
  const cy = Math.round(vp.height * 0.43);

  const drawCutoutFigure = (
    img: HTMLImageElement,
    targetCx: number,
    progress: number,
    slideDir: 1 | -1,
    rimColor: string,
    title?: string
  ) => {
    const p = clamp01(progress);
    if (p <= 0.01) return;
    const ep = easeOutExpo(p);
    const popS = lerp(0.84, 1.0, ep);
    const slideX = (1 - ep) * slideDir * 220 * scale + exit * slideDir * 280 * scale;
    const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
    const maxH = Math.round(375 * scale);
    const maxW = Math.round(300 * scale);
    let drawH = maxH;
    let drawW = drawH * aspect;
    if (drawW > maxW) {
      drawW = maxW;
      drawH = drawW / Math.max(0.2, aspect);
    }

    const cx = targetCx + slideX;
    ctx.save();
    ctx.globalAlpha = overallAlpha * clamp01(p * 1.8);
    ctx.translate(cx, cy);
    ctx.scale(popS, popS);

    // Warm champagne-gold rim glow behind transparent PNG cutout
    const glowR = Math.max(drawW, drawH) * 0.62;
    const rimGrad = ctx.createRadialGradient(0, -drawH * 0.08, glowR * 0.14, 0, 0, glowR);
    rimGrad.addColorStop(0, rimColor);
    rimGrad.addColorStop(0.58, 'rgba(212, 175, 55, 0.12)');
    rimGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = 'rgba(245, 197, 24, 0.55)';
    ctx.shadowBlur = 22 * scale;
    ctx.drawImage(img, -drawW * 0.5, -drawH * 0.52, drawW, drawH);

    if (title) {
      ctx.shadowBlur = 10;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
      const badgeW = Math.round(160 * scale);
      const badgeH = Math.round(40 * scale);
      const by = drawH * 0.39;
      ctx.beginPath();
      ctx.roundRect(-badgeW * 0.5, by, badgeW, badgeH, Math.round(12 * scale));
      ctx.fillStyle = 'rgba(8, 12, 18, 0.90)';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#D4AF37';
      ctx.stroke();

      ctx.direction = /[\u0600-\u06FF]/.test(title) ? 'rtl' : 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(21 * scale)}px "Cairo", "Tajawal", sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(title, 0, by + badgeH * 0.52);
    }
    ctx.restore();
  };

  if (hasRight && hasLeft) {
    // Dual VS Mode (Staggered in Scene 1, Simultaneous in Scene 6)
    drawCutoutFigure(
      rightImg!,
      vp.width * 0.75,
      state.rightProgress,
      1,
      'rgba(245, 197, 24, 0.44)',
      state.rightLabel
    );
    drawCutoutFigure(
      leftImg!,
      vp.width * 0.25,
      state.leftProgress,
      -1,
      'rgba(245, 197, 24, 0.44)',
      state.leftLabel
    );

    const vsP = clamp01(state.vsSnapProgress);
    if (vsP > 0.02) {
      const vsEase = easeOutExpo(vsP);
      const vsScale = lerp(0.35, 1.0, vsEase);
      const vsR = Math.round(44 * scale);
      ctx.save();
      ctx.globalAlpha = overallAlpha * clamp01(vsP * 2);
      ctx.translate(vp.width * 0.5, cy - Math.round(10 * scale));
      ctx.scale(vsScale, vsScale);

      ctx.shadowColor = 'rgba(245, 197, 24, 0.9)';
      ctx.shadowBlur = 28 * scale;
      ctx.beginPath();
      ctx.arc(0, 0, vsR, 0, Math.PI * 2);
      const vsGrad = ctx.createRadialGradient(-vsR * 0.25, -vsR * 0.25, vsR * 0.1, 0, 0, vsR);
      vsGrad.addColorStop(0, '#FFF1A8');
      vsGrad.addColorStop(0.55, '#F5C518');
      vsGrad.addColorStop(1, '#B88400');
      ctx.fillStyle = vsGrad;
      ctx.fill();

      ctx.lineWidth = 3 * scale;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(34 * scale)}px "Montserrat", sans-serif`;
      ctx.fillStyle = '#090B0E';
      ctx.fillText('VS', 0, 2);
      ctx.restore();
    }
  } else if (hasRight) {
    drawCutoutFigure(
      rightImg!,
      vp.width * 0.5,
      state.rightProgress,
      1,
      'rgba(245, 197, 24, 0.48)',
      state.rightLabel
    );
  } else if (hasLeft) {
    drawCutoutFigure(
      leftImg!,
      vp.width * 0.5,
      state.leftProgress,
      -1,
      'rgba(245, 197, 24, 0.48)',
      state.leftLabel
    );
  }
}

interface Renderable3DItem {
  depth: number;
  draw: () => void;
}

export function renderMaydanFrame(
  ctx: CanvasRenderingContext2D,
  frame: MaydanFrameState,
  options: MaydanRenderOptions
): void {
  const vp: ViewportDimensions = {
    width: options.width ?? CANVAS_W,
    height: options.height ?? CANVAS_H,
  };
  const isFullBleed = Boolean(options.studioBroadcastMode || frame.stadiumFullBleed);
  const is5v5 = frame.presetPitchType === '5v5';
  const useRaisedBottom = is5v5 || Boolean(frame.reelsSafeBottom);
  const showingSub = options.showSubtitles && frame.activeCaptionChunk !== null;
  const safeZones = computeReelsSafeZones(
    vp.height,
    useRaisedBottom,
    showingSub,
    Boolean(frame.viralOverlay)
  );
  const stageTop = isFullBleed ? 0 : safeZones.stageTop;
  const stageBottom = isFullBleed ? vp.height : safeZones.stageBottom;
  const effectiveSubtitleY = isFullBleed ? Math.round(vp.height * 0.80) : safeZones.subtitleY;
  const effectiveWatermarkY = isFullBleed ? Math.round(vp.height * 0.878) : safeZones.watermarkY;
  const useCrimson = Boolean(frame.opponentColorHex);

  // Angled close broadcast 3D camera in full-bleed mode so pitch fills 9:16 edge-to-edge (zero black bars)
  const camera: Camera3D = isFullBleed
    ? {
        ...frame.camera,
        pitchDeg: Math.min(54, Math.max(32, frame.camera.pitchDeg)),
        zoom: Math.max(1.16, frame.camera.zoom * 1.16),
      }
    : frame.camera;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  // 1. 3D Stadium Backdrop (Atmospheric stands + floodlights + full-bleed turf ambiance OR matte obsidian)
  if (isFullBleed) {
    drawFullBleedStadiumBackdrop(ctx, vp, camera, frame.brandPalette?.studioBg);
  } else {
    drawStadiumBackdrop(
      ctx,
      vp,
      Boolean(frame.cinematicBroadcastPolish),
      frame.brandPalette?.studioBg
    );
  }

  // 2. Clipped 3D Broadcast Stage
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, stageTop, vp.width, stageBottom - stageTop);
  ctx.clip();

  // 2a. 3D Pitch Slab, Mowing Stripes, Grass Watermark, LED Perimeter Boards & Pitch Lines
  draw3DPitchSurface(ctx, { ...frame, camera }, vp, isFullBleed);

  // 2b. Flat Turf Tactical Overlays (Zone Boxes, Vision Cones, Corridor, Triangles, Sprint Trails, Lines, Arrows)
  draw3DTacticalOverlays(ctx, { ...frame, camera }, vp);

  // 2c. Depth-Sorted 3D Entities (Painter's Algorithm: far -> near)
  const items: Renderable3DItem[] = [];

  // Top & Bottom 3D Extruded Goals
  items.push({
    depth: project3D(0.5, -0.02, 0.04, camera, vp).depth,
    draw: () => draw3DGoal(ctx, 'top', camera, frame.netRippleStrength, frame.timeSec, vp),
  });
  items.push({
    depth: project3D(0.5, 1.02, 0.04, camera, vp).depth,
    draw: () =>
      draw3DGoal(ctx, 'bottom', camera, frame.netRippleBottomStrength ?? 0, frame.timeSec, vp),
  });

  // Glowing 3D Vertical Energy Wall Segments (supports 4-man or 5-man defensive walls)
  if (frame.energyWallStrength > 0.02 && frame.energyWallPoints.length >= 2) {
    const segCount = frame.energyWallPoints.length - 1;
    const midSeg = Math.floor(segCount / 2);
    for (let i = 0; i < segCount; i++) {
      const pA = frame.energyWallPoints[i]!;
      const pB = frame.energyWallPoints[i + 1]!;
      const midDepth = project3D((pA.x + pB.x) / 2, (pA.y + pB.y) / 2, 0.04, camera, vp).depth;
      items.push({
        depth: midDepth + 0.015,
        draw: () =>
          draw3DEnergyWallSegment(
            ctx,
            pA,
            pB,
            frame.energyWallStrength,
            camera,
            frame.timeSec,
            i === midSeg,
            frame.energyWallColor ?? 'emerald-gold',
            vp
          ),
      });
    }
  }

  // Elevated 3D Player Discs (Opponents & Glowing Gold Team)
  const isArRender = frame.textDirection !== 'ltr';
  const goldRenderTokens = frame.tokens.filter((t) => t.team === 'gold');
  const oppRenderTokens = frame.tokens.filter((t) => t.team === 'opponent');
  const is6v6RenderFrame = goldRenderTokens.length === 6 && oppRenderTokens.length === 6;
  const enforced6v6Labels = new Map<TokenVisual, string>();
  if (is6v6RenderFrame) {
    const goldNums = enforce6v6TeamNumbers(
      goldRenderTokens.map((t) => ({ id: t.id, label: t.label, x: t.x, y: t.y })),
      'gold'
    );
    goldRenderTokens.forEach((t, idx) => enforced6v6Labels.set(t, goldNums[idx]!));
    const oppNums = enforce6v6TeamNumbers(
      oppRenderTokens.map((t) => ({ id: t.id, label: t.label, x: t.x, y: t.y })),
      'opponent'
    );
    oppRenderTokens.forEach((t, idx) => enforced6v6Labels.set(t, oppNums[idx]!));
  }
  for (const tok of frame.tokens) {
    const drawTok = is6v6RenderFrame ? { ...tok, label: enforced6v6Labels.get(tok) ?? tok.label } : tok;
    const d = project3D(drawTok.x, drawTok.y, 0.01, camera, vp).depth;
    items.push({
      depth: d,
      draw: () => draw3DToken(ctx, drawTok, camera, vp, useCrimson, isArRender, isFullBleed),
    });
  }

  // True 3D Ball with Z-height & grounded shadow
  items.push({
    depth: project3D(frame.ball.x, frame.ball.y, frame.ball.z, camera, vp).depth - 0.02,
    draw: () => draw3DBall(ctx, frame.ball, camera, vp, Boolean(frame.realisticSoccerBall)),
  });

  // Sort strictly far-to-near (larger depth first)
  items.sort((a, b) => b.depth - a.depth);
  for (const item of items) {
    item.draw();
  }

  // Pulsing 3D turf alert badges
  const isArMode = frame.textDirection !== 'ltr';
  for (const badge of frame.turfBadges) {
    draw3DTurfBadge(ctx, badge, camera, vp, isArMode);
  }

  // Glowing Vertical 3D Spotlight Cones rising from spotlighted tokens (or classic LW & RW)
  if (frame.spotlightConeStrength > 0.02) {
    const spotlightTokens = frame.tokens.filter(
      (t) => t.team === 'gold' && t.goldHalo >= 0.88 && t.opacity >= 0.9
    );
    if (spotlightTokens.length > 0) {
      for (const st of spotlightTokens.slice(0, 2)) {
        draw3DSpotlightCone(ctx, st, frame.spotlightConeStrength, camera, vp);
      }
    } else {
      const lw = frame.tokens.find((t) => t.label === 'LW');
      const rw = frame.tokens.find((t) => t.label === 'RW');
      if (lw) draw3DSpotlightCone(ctx, lw, frame.spotlightConeStrength, camera, vp);
      if (rw) draw3DSpotlightCone(ctx, rw, frame.spotlightConeStrength, camera, vp);
    }
  }

  // Subtle crimson vignette during Freeze-Frames
  if (frame.freezeFrameStrength > 0.02) {
    const vig = ctx.createRadialGradient(
      vp.width * 0.5,
      vp.height * 0.485,
      Math.min(vp.width, vp.height) * 0.22,
      vp.width * 0.5,
      vp.height * 0.485,
      Math.max(vp.width, vp.height) * 0.45
    );
    vig.addColorStop(0, 'rgba(239, 68, 68, 0)');
    vig.addColorStop(1, `rgba(239, 68, 68, ${0.16 * frame.freezeFrameStrength})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, stageTop, vp.width, stageBottom - stageTop);
  }

  // Subtle horizontal tape-rewind sheen during rewinds
  if (frame.rewindEffectStrength > 0.02) {
    ctx.fillStyle = `rgba(245, 183, 0, ${0.075 * frame.rewindEffectStrength})`;
    for (let sy = stageTop; sy < stageBottom; sy += 26) {
      ctx.fillRect(0, sy, vp.width, 4);
    }
  }

  // Outro Flex-Column Stack (Save Card -> Gap -> Question Box -> Gap -> Animated Follow Card)
  // Guaranteed zero overlap regardless of 3-step vs 4-step checklist or 1-line vs 2-line question
  const cardStageTop = isFullBleed ? safeZones.stageTop : stageTop;
  const cardStageBottom = isFullBleed ? safeZones.stageBottom : stageBottom;
  if (frame.saveCard) {
    drawSaveCardOverlay(ctx, frame.saveCard, vp, cardStageTop, cardStageBottom, isArMode);
  }

  const outroFit = Math.min(vp.width / 1080, vp.height / 1920);
  const outroScale = Math.max(0.68, outroFit);
  const stackGap = Math.round(28 * outroScale);

  if (frame.saveCard?.placement === 'center-minimal') {
    const { cardH } = computeCenterMinimalCardMetrics(
      frame.saveCard.items.length,
      vp,
      outroScale
    );
    let stackCursorY = Math.round(cardStageTop + 24 * outroScale) + cardH + stackGap;

    if (frame.debatePillText) {
      const debateH = drawDebatePill(ctx, frame.debatePillText, vp, stackCursorY, isArMode);
      stackCursorY += debateH + stackGap;
    }

    if (frame.followCard && frame.followCard.opacity > 0.02) {
      const maxFollowTop = cardStageBottom - Math.round(142 * outroScale);
      drawAnimatedFollowCard(ctx, frame.followCard, vp, Math.min(stackCursorY, maxFollowTop));
    }
  } else {
    if (frame.debatePillText) {
      drawDebatePill(ctx, frame.debatePillText, vp, undefined, isArMode);
    }
    if (frame.followCard && frame.followCard.opacity > 0.02) {
      const followH = Math.round(132 * outroScale);
      const hasLowerRule = frame.saveCard?.placement === 'lower-rule-banner';
      const followTopY = hasLowerRule
        ? Math.round(cardStageBottom - Math.round(156 * outroScale) - 18 * outroScale - followH - stackGap)
        : Math.round(cardStageBottom - followH - 28 * outroScale);
      drawAnimatedFollowCard(ctx, frame.followCard, vp, followTopY);
    }
  }

  if (frame.viralOverlay) {
    const vo = frame.viralOverlay;

    // 1. Empty-goal pointing curved red 3D arrow (drawn over pitch coordinates inside stage band)
    if (vo.emptyGoalArrow && vo.emptyGoalArrow.opacity > 0.01) {
      const a = vo.emptyGoalArrow;
      const p0 = project3D(a.from.x, a.from.y, 0.04, camera, vp);
      const p2 = project3D(a.to.x, a.to.y, 0.04, camera, vp);
      const ctrlX = (p0.sx + p2.sx) * 0.5 + (p2.sx >= p0.sx ? -46 : 46);
      const ctrlY = Math.min(p0.sy, p2.sy) - 42;
      ctx.save();
      ctx.globalAlpha = clamp01(a.opacity);
      ctx.strokeStyle = '#EF4444';
      ctx.fillStyle = '#EF4444';
      ctx.lineWidth = Math.max(4, 6.5 * p0.scale);
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(239, 68, 68, 0.78)';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.quadraticCurveTo(ctrlX, ctrlY, p2.sx, p2.sy);
      ctx.stroke();
      const ang = Math.atan2(p2.sy - ctrlY, p2.sx - ctrlX);
      const head = Math.max(14, 20 * p2.scale);
      ctx.beginPath();
      ctx.moveTo(p2.sx + Math.cos(ang) * 4, p2.sy + Math.sin(ang) * 4);
      ctx.lineTo(p2.sx - head * Math.cos(ang - Math.PI / 6), p2.sy - head * Math.sin(ang - Math.PI / 6));
      ctx.lineTo(p2.sx - head * Math.cos(ang + Math.PI / 6), p2.sy - head * Math.sin(ang + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 1b. Glowing red X (#FF3B30) warnings projected over forbidden passing lanes (progressive stroke)
    const redXs = [
      ...(vo.forbiddenPassX ? [vo.forbiddenPassX] : []),
      ...(vo.forbiddenPassXs ?? []),
    ];
    for (const fx of redXs) {
      if (fx.opacity <= 0.01) continue;
      const fxProg = clamp01(fx.progress ?? 1);
      if (fxProg <= 0.02) continue;
      const p = project3D(fx.x, fx.y, 0.035, camera, vp);
      const half = (fx.size ?? 34) * Math.max(0.7, p.scale);
      const arm1 = clamp01(fxProg / 0.5);
      const arm2 = clamp01((fxProg - 0.5) / 0.5);
      ctx.save();
      ctx.globalAlpha = clamp01(fx.opacity);
      ctx.strokeStyle = '#FF3B30';
      ctx.shadowColor = 'rgba(255, 59, 48, 0.95)';
      ctx.shadowBlur = 22;
      ctx.lineWidth = Math.max(6, 10 * p.scale);
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (arm1 > 0) {
        ctx.moveTo(p.sx - half, p.sy - half);
        ctx.lineTo(lerp(p.sx - half, p.sx + half, arm1), lerp(p.sy - half, p.sy + half, arm1));
      }
      if (arm2 > 0) {
        ctx.moveTo(p.sx + half, p.sy - half);
        ctx.lineTo(lerp(p.sx + half, p.sx - half, arm2), lerp(p.sy - half, p.sy + half, arm2));
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255, 235, 235, 0.72)';
      ctx.lineWidth = Math.max(2, 3 * p.scale);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Cool blue-shift desaturation rewind grading
    if ((vo.desaturateBlueShift ?? 0) > 0.01) {
      const ds = clamp01(vo.desaturateBlueShift ?? 0);
      ctx.save();
      ctx.fillStyle = `rgba(14, 34, 68, ${0.42 * ds})`;
      ctx.fillRect(0, stageTop, vp.width, stageBottom - stageTop);
      ctx.fillStyle = `rgba(148, 185, 232, ${0.14 * ds})`;
      for (let sy = stageTop; sy < stageBottom; sy += 18) {
        ctx.fillRect(0, sy, vp.width, 3);
      }
      ctx.restore();
    }

    // 3. Speed-ramp diagonal directional motion blur streaks
    if ((vo.motionBlurStrength ?? 0) > 0.01) {
      const mb = clamp01(vo.motionBlurStrength ?? 0);
      ctx.save();
      ctx.strokeStyle = `rgba(248, 250, 252, ${0.22 * mb})`;
      ctx.lineWidth = 2.5;
      for (let k = 0; k < 14; k++) {
        const yPos = stageTop + ((k + 0.5) / 14) * (stageBottom - stageTop);
        const xOff = ((k * 173 + Math.round(frame.timeSec * 900)) % vp.width);
        ctx.beginPath();
        ctx.moveTo(xOff - 70, yPos - 18);
        ctx.lineTo(xOff + 70, yPos + 18);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. 1-frame chromatic RGB horizontal glitch slice cut
    if ((vo.rgbGlitchStrength ?? 0) > 0.01) {
      const gStr = clamp01(vo.rgbGlitchStrength ?? 0);
      ctx.save();
      const slices = [0.24, 0.39, 0.54, 0.67, 0.76];
      slices.forEach((yr, idx) => {
        const sy = Math.round(vp.height * yr);
        const sh = Math.round(14 + (idx % 3) * 10);
        ctx.fillStyle = idx % 2 === 0
          ? `rgba(239, 68, 68, ${0.32 * gStr})`
          : `rgba(56, 189, 248, ${0.32 * gStr})`;
        ctx.fillRect(idx % 2 === 0 ? 18 : 0, sy, vp.width - 18, sh);
      });
      ctx.restore();
    }
  }

  // Optional Match-Cut real photo cross-dissolving smoothly into the 3D tactical board
  if (frame.matchCutOverlay && frame.matchCutOverlay.opacity > 0.01) {
    const mc = frame.matchCutOverlay;
    const mcImg = resolveMatchCutImage(mc.imageDataUrl, options.matchCutImage);
    if (mcImg) {
      ctx.save();
      ctx.globalAlpha = clamp01(mc.opacity);
      const stageW = vp.width;
      const stageH = stageBottom - stageTop;
      const imgAspect = mcImg.naturalWidth / Math.max(1, mcImg.naturalHeight);
      const boxAspect = stageW / Math.max(1, stageH);
      let drawW = stageW;
      let drawH = stageH;
      let drawX = 0;
      let drawY = stageTop;
      if (imgAspect > boxAspect) {
        drawH = stageH;
        drawW = stageH * imgAspect;
        drawX = (stageW - drawW) * 0.5;
      } else {
        drawW = stageW;
        drawH = stageW / Math.max(0.01, imgAspect);
        drawY = stageTop + (stageH - drawH) * 0.5;
      }
      ctx.drawImage(mcImg, drawX, drawY, drawW, drawH);
      const scrim = ctx.createLinearGradient(0, stageTop, 0, stageBottom);
      scrim.addColorStop(0, 'rgba(9, 11, 14, 0.55)');
      scrim.addColorStop(0.5, 'rgba(9, 11, 14, 0.16)');
      scrim.addColorStop(1, 'rgba(9, 11, 14, 0.65)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, stageTop, stageW, stageH);
      if (mc.badgeText) {
        const cleanMcBadge = isArMode ? ensureArabicCanvasLabel(mc.badgeText) : mc.badgeText;
        if (cleanMcBadge) {
          ctx.fillStyle = 'rgba(11, 15, 22, 0.88)';
          ctx.strokeStyle = frame.brandPalette?.accentGold || '#F5C518';
          ctx.lineWidth = 1.6;
          const bx = Math.round(vp.width * 0.06);
          const by = stageTop + 18;
          ctx.beginPath();
          ctx.roundRect(bx, by, 260, 42, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = frame.brandPalette?.accentGold || '#F5C518';
          ctx.font = '800 18px "Cairo", "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(cleanMcBadge, bx + 130, by + 22);
        }
      }
      ctx.restore();
    }
  }

  ctx.restore(); // End stage clip

  if (!isFullBleed) {
    const bgHex = frame.brandPalette?.studioBg || PITCH_SURFACE_PALETTE.studioBg;
    const fadeRgba = 'rgba(5, 6, 8, 0)';
    const topFade = ctx.createLinearGradient(0, stageTop, 0, stageTop + 54);
    topFade.addColorStop(0, bgHex);
    topFade.addColorStop(1, fadeRgba);
    ctx.fillStyle = topFade;
    ctx.fillRect(0, stageTop, vp.width, 54);

    const botFade = ctx.createLinearGradient(0, stageBottom - 54, 0, stageBottom);
    botFade.addColorStop(0, fadeRgba);
    botFade.addColorStop(1, bgHex);
    ctx.fillStyle = botFade;
    ctx.fillRect(0, stageBottom - 54, vp.width, 54);
  }

  drawTopFloodlightVignettes(ctx, vp);

  // Subtle outer obsidian framing vignette for cinematic broadcast depth
  if (frame.cinematicBroadcastPolish || isFullBleed) {
    const outerVig = ctx.createRadialGradient(
      vp.width * 0.5,
      vp.height * 0.48,
      Math.min(vp.width, vp.height) * 0.36,
      vp.width * 0.5,
      vp.height * 0.48,
      Math.max(vp.width, vp.height) * 0.72
    );
    outerVig.addColorStop(0, 'rgba(5, 6, 8, 0)');
    outerVig.addColorStop(1, isFullBleed ? 'rgba(3, 5, 8, 0.32)' : 'rgba(3, 4, 7, 0.42)');
    ctx.fillStyle = outerVig;
    ctx.fillRect(0, 0, vp.width, vp.height);
  }

  if (isFullBleed || frame.broadcastHud) {
    drawBroadcastHudOverlay(ctx, frame, vp, options);
  } else {
    drawTopMinimalCallout(ctx, frame, vp);
  }

  if (frame.seriesBadgeText && !isFullBleed) {
    drawSeriesCornerBadge(ctx, frame.seriesBadgeText, vp);
  }

  if (isFullBleed || frame.dualCutoutOverlay) {
    drawDualCutoutPngOverlay(ctx, frame, vp, options.playerImages);
  }

  if (frame.playerCardOverlay) {
    drawPlayerCardOverlay(
      ctx,
      frame.playerCardOverlay,
      vp,
      stageTop,
      frame.textDirection === 'ltr',
      options.playerImages,
      options.playerAssetsMeta
    );
  }

  if (frame.viralOverlay) {
    const vo = frame.viralOverlay;
    const fit = Math.min(vp.width / 1080, vp.height / 1920);
    const scale = Math.max(0.68, fit);
    const isLtr = frame.textDirection === 'ltr';
    const arFont = isLtr ? '"Montserrat", "Inter", sans-serif' : '"Cairo", "Tajawal", sans-serif';

    // 5. Screen flash (red mistake / green interception-goal)
    if ((vo.flashOpacity ?? 0) > 0.01) {
      const fCol = vo.flashColor === 'green' ? '16, 185, 129' : '239, 68, 68';
      ctx.save();
      ctx.fillStyle = `rgba(${fCol}, ${clamp01(vo.flashOpacity ?? 0)})`;
      ctx.fillRect(0, 0, vp.width, vp.height);
      ctx.restore();
    }

    // 7. Persistent dual top badges strictly below top_reserved_px = 120
    if (vo.persistentBadges) {
      const badgeY = Math.round(134 * (vp.height / 1920));
      const badgeH = Math.round(44 * scale);
      const sidePad = Math.round(32 * (vp.width / 1080));
      ctx.save();
      ctx.font = `800 ${Math.round(21 * scale)}px ${arFont}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';

      const drawBadgeBox = (rawBadge: string | undefined, align: 'left' | 'right', accentHex: string) => {
        if (!rawBadge) return;
        const text = isLtr ? rawBadge : ensureArabicCanvasLabel(rawBadge);
        if (!text) return;
        const tw = ctx.measureText(text).width;
        const bw = Math.min(vp.width * 0.44, tw + Math.round(28 * scale));
        const bx = align === 'left' ? sidePad : vp.width - sidePad - bw;
        ctx.beginPath();
        ctx.roundRect(bx, badgeY, bw, badgeH, Math.round(10 * scale));
        ctx.fillStyle = 'rgba(10, 14, 20, 0.84)';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = accentHex;
        ctx.stroke();
        ctx.direction = isLtr ? 'ltr' : 'rtl';
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(text, bx + bw / 2, badgeY + badgeH / 2 + 1, bw - 14 * scale);
      };

      drawBadgeBox(vo.persistentBadges.topLeft, 'left', 'rgba(245, 183, 0, 0.55)');
      drawBadgeBox(vo.persistentBadges.topRight, 'right', 'rgba(248, 250, 252, 0.25)');
      ctx.restore();
    }

    // 8. Rewind monospace timecode badge (strictly Arabic/numeric in AR mode)
    if (vo.rewindTimecode) {
      const cleanRewind = isLtr ? vo.rewindTimecode : ensureArabicCanvasLabel(vo.rewindTimecode);
      if (cleanRewind) {
        const rY = Math.round(202 * (vp.height / 1920));
        const rW = Math.round(174 * scale);
        const rH = Math.round(42 * scale);
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(vp.width / 2 - rW / 2, rY, rW, rH, Math.round(8 * scale));
        ctx.fillStyle = 'rgba(10, 14, 20, 0.9)';
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = '#60A5FA';
        ctx.stroke();
        ctx.direction = isLtr || !/[\u0600-\u06FF]/.test(cleanRewind) ? 'ltr' : 'rtl';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${Math.round(22 * scale)}px ${
          /[\u0600-\u06FF]/.test(cleanRewind) ? '"Cairo", "Tajawal", sans-serif' : '"Montserrat", monospace'
        }`;
        ctx.fillStyle = '#93C5FD';
        ctx.fillText(cleanRewind, vp.width / 2, rY + rH / 2 + 1);
        ctx.restore();
      }
    }

    // 9. Kinetic headline strictly inside safe band (>= 195px below top safe margin)
    if (vo.kineticHeadline && vo.kineticHeadline.text.trim()) {
      const hl = vo.kineticHeadline;
      const animP = clamp01(hl.animProgress);
      const hlY = Math.max(
        Math.round(212 * (vp.height / 1920)),
        Math.round(vp.height * (hl.yRatio ?? 0.16))
      );
      const fullText = isLtr ? hl.text.trim() : naturalizeArabicTacticalText(hl.text.trim());
      const visibleText =
        hl.animation === 'typewriter'
          ? fullText.slice(0, Math.max(1, Math.ceil(fullText.length * animP)))
          : fullText;
      const slideOffset =
        hl.animation === 'slide_up' ? Math.round((1 - easeOutExpo(animP)) * 42 * scale) : 0;
      const popScale =
        hl.animation === 'pop' ? lerp(0.84, 1.0, easeOutExpo(animP)) : 1.0;
      const shakeAmp = (hl.microShake ?? 0) * 6 * scale;
      const shakeX = shakeAmp > 0 ? Math.sin(frame.timeSec * 42) * shakeAmp : 0;

      ctx.save();
      ctx.globalAlpha = clamp01(animP * 2.2);
      ctx.translate(vp.width / 2 + shakeX, hlY + slideOffset);
      ctx.scale(popScale, popScale);
      ctx.translate(-(vp.width / 2 + shakeX), -(hlY + slideOffset));
      ctx.direction = isLtr ? 'ltr' : 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const lines = visibleText.split('\n').map((l) => l.trim()).filter(Boolean);
      let sz = Math.round((lines.length > 1 ? 42 : 48) * scale);
      ctx.font = `900 ${sz}px ${arFont}`;
      const maxW = Math.round(vp.width * 0.88);
      while (Math.max(...lines.map((l) => ctx.measureText(l).width), 0) > maxW && sz > 24) {
        sz -= 2;
        ctx.font = `900 ${sz}px ${arFont}`;
      }

      const mainColor =
        hl.tone === 'gold'
          ? '#F5B700'
          : hl.tone === 'red'
            ? '#F87171'
            : hl.tone === 'emerald'
              ? '#34D399'
              : '#FFFFFF';
      const shadowCol =
        hl.tone === 'white-red-shadow' ? 'rgba(220, 38, 38, 0.92)' : 'rgba(0, 0, 0, 0.88)';
      ctx.shadowColor = shadowCol;
      ctx.shadowBlur = hl.tone === 'white-red-shadow' ? 20 : 16;

      // Crisp obsidian backing ribbon behind headline for readability on vibrant green pitch
      const lineGap = Math.round(sz * 1.32);
      const boxH = lines.length * lineGap + Math.round(24 * scale);
      const boxW = Math.min(
        vp.width * 0.92,
        Math.max(...lines.map((l) => ctx.measureText(l).width), 120) + Math.round(54 * scale)
      );
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.roundRect(vp.width / 2 - boxW / 2, hlY + slideOffset - boxH / 2, boxW, boxH, Math.round(14 * scale));
      ctx.fillStyle = 'rgba(7, 10, 16, 0.78)';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle =
        hl.tone === 'white-red-shadow' || hl.tone === 'red'
          ? 'rgba(239, 68, 68, 0.58)'
          : hl.tone === 'emerald'
            ? 'rgba(16, 185, 129, 0.58)'
            : 'rgba(245, 183, 0, 0.52)';
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = 'rgba(0, 0, 0, 0.88)';
      ctx.lineWidth = Math.max(4, Math.round(5 * scale));
      ctx.lineJoin = 'round';
      ctx.fillStyle = mainColor;

      const startY = hlY + slideOffset - ((lines.length - 1) * lineGap) / 2;
      lines.forEach((line, idx) => {
        const ly = startY + idx * lineGap;
        ctx.strokeText(line, vp.width / 2 + shakeX, ly);
        ctx.fillText(line, vp.width / 2 + shakeX, ly);
      });
      ctx.restore();
    }

    // 9b. Optional compact sub-banner badge cleanly under the main kinetic headline
    if (vo.subBanner && vo.subBanner.opacity > 0.01 && vo.subBanner.text.trim()) {
      const sb = vo.subBanner;
      const sbText = isLtr ? sb.text : ensureArabicCanvasLabel(sb.text);
      if (sbText) {
        const sbY = Math.round(vp.height * 0.215);
        const sbH = Math.round(52 * scale);
        ctx.save();
        ctx.globalAlpha = clamp01(sb.opacity);
        ctx.font = `800 ${Math.round(25 * scale)}px ${arFont}`;
        ctx.direction = isLtr ? 'ltr' : 'rtl';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tw = ctx.measureText(sbText).width;
        const sbW = Math.min(vp.width * 0.82, tw + Math.round(48 * scale));
        const borderCol =
          sb.tone === 'red'
            ? '#FF3B30'
            : sb.tone === 'gold'
              ? '#FFD60A'
              : '#34C759';
        ctx.beginPath();
        ctx.roundRect(vp.width / 2 - sbW / 2, sbY - sbH / 2, sbW, sbH, Math.round(12 * scale));
        ctx.fillStyle = 'rgba(7, 11, 16, 0.88)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = borderCol;
        ctx.stroke();
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(sbText, vp.width / 2, sbY + 1, sbW - 24 * scale);
        ctx.restore();
      }
    }

    // 9c. Optional sleek subtle golden loop frame (#FFD60A)
    if ((vo.goldFrameOpacity ?? 0) > 0.01) {
      const inset = Math.round(18 * scale);
      ctx.save();
      ctx.globalAlpha = clamp01(vo.goldFrameOpacity ?? 0);
      ctx.strokeStyle = '#FFD60A';
      ctx.lineWidth = Math.max(2.5, 4 * scale);
      ctx.shadowColor = 'rgba(255, 214, 10, 0.72)';
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.roundRect(inset, inset, vp.width - inset * 2, vp.height - inset * 2, Math.round(22 * scale));
      ctx.stroke();
      ctx.restore();
    }

    // 10. Scene 2 sequential Excuses Stack with animated red strikethrough bars
    if (vo.excuseLines && vo.excuseLines.length > 0) {
      const boxW = Math.round(vp.width * 0.76);
      const rowH = Math.round(84 * scale);
      const rowGap = Math.round(22 * scale);
      const totalH = vo.excuseLines.length * rowH + (vo.excuseLines.length - 1) * rowGap;
      const topY = Math.round(vp.height * 0.44 - totalH / 2);
      const leftX = Math.round(vp.width / 2 - boxW / 2);

      vo.excuseLines.forEach((line, idx) => {
        if (line.appearProgress <= 0.01) return;
        const ap = easeOutExpo(line.appearProgress);
        const y = topY + idx * (rowH + rowGap) + Math.round((1 - ap) * 20 * scale);
        ctx.save();
        ctx.globalAlpha = clamp01(line.appearProgress * 1.6);
        ctx.beginPath();
        ctx.roundRect(leftX, y, boxW, rowH, Math.round(14 * scale));
        ctx.fillStyle = 'rgba(10, 14, 22, 0.90)';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = line.strikeProgress > 0.1 ? 'rgba(239, 68, 68, 0.82)' : 'rgba(248, 250, 252, 0.25)';
        ctx.stroke();

        ctx.direction = isLtr ? 'ltr' : 'rtl';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${Math.round(36 * scale)}px ${arFont}`;
        ctx.fillStyle = line.strikeProgress > 0.4 ? 'rgba(226, 232, 240, 0.56)' : '#F8FAFC';
        const lineText = isLtr ? line.text : naturalizeArabicTacticalText(line.text);
        ctx.fillText(lineText, vp.width / 2, y + rowH / 2 + 1, boxW - 36 * scale);

        if (line.strikeProgress > 0.02) {
          const sp = clamp01(line.strikeProgress);
          const padIn = Math.round(42 * scale);
          const barW = (boxW - padIn * 2) * sp;
          const barX = isLtr ? leftX + padIn : leftX + boxW - padIn - barW;
          const barY = y + rowH / 2;
          ctx.fillStyle = '#EF4444';
          ctx.shadowColor = 'rgba(239, 68, 68, 0.9)';
          ctx.shadowBlur = 10;
          ctx.fillRect(barX, barY - Math.round(4 * scale), barW, Math.round(8 * scale));
        }
        ctx.restore();
      });
    }

    // 11. Scene 6 CTA Stack positioned cleanly above bottom_reserved_px = 250 (safe clearance)
    if (vo.ctaStack && vo.ctaStack.opacity > 0.01) {
      const ctaW = Math.round(vp.width * 0.80);
      const ctaH = Math.round(138 * scale);
      const ctaX = Math.round(vp.width / 2 - ctaW / 2);
      const ctaY = Math.round(vp.height * 0.72 - ctaH); // ~1244px top -> ends ~1382px (far above 1670px limit!)
      ctx.save();
      ctx.globalAlpha = clamp01(vo.ctaStack.opacity);
      ctx.beginPath();
      ctx.roundRect(ctaX, ctaY, ctaW, ctaH, Math.round(16 * scale));
      ctx.fillStyle = 'rgba(8, 13, 20, 0.92)';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 22;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#10B981';
      ctx.stroke();

      ctx.direction = isLtr ? 'ltr' : 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(36 * scale)}px ${arFont}`;
      ctx.fillStyle = '#F5B700';
      const mainCta = isLtr ? vo.ctaStack.mainText : naturalizeArabicTacticalText(vo.ctaStack.mainText);
      const subCta = isLtr ? vo.ctaStack.subText : naturalizeArabicTacticalText(vo.ctaStack.subText);
      ctx.fillText(mainCta, vp.width / 2, ctaY + ctaH * 0.36, ctaW - 32 * scale);

      ctx.font = `800 ${Math.round(28 * scale)}px ${arFont}`;
      ctx.fillStyle = '#34D399';
      ctx.fillText(subCta, vp.width / 2, ctaY + ctaH * 0.74, ctaW - 32 * scale);
      ctx.restore();
    }
  }

  if (showingSub) {
    drawKineticSubtitle(ctx, frame, vp, effectiveSubtitleY, isFullBleed);
  }

  drawBottomWatermark(
    ctx,
    effectiveWatermarkY,
    vp,
    frame.brandPalette?.watermarkHandle || frame.watermarkText || WATERMARK_HANDLE,
    frame.brandPalette?.watermarkOpacity ?? frame.watermarkOpacity ?? 1
  );

  drawTopProgressBar(ctx, frame.progress01, vp);

  ctx.restore();
}
