import { WATERMARK_HANDLE } from './beats';
import { Camera3D, ViewportDimensions, project3D } from './camera3d';
import {
  BallVisual,
  Coord,
  CurvedArrowVisual,
  MaydanFrameState,
  PassPreviewArcVisual,
  PlayerCardFrameOverlay,
  SaveCardVisual,
  TokenVisual,
  TurfBadgeVisual,
  TurfZoneBoxVisual,
  VisionConeVisual,
  clamp01,
  lerp,
} from './choreography';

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
  hasSubtitle: boolean
): { stageTop: number; stageBottom: number; subtitleY: number; watermarkY: number } {
  const stageTop = Math.round(vpHeight * 0.14);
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
  cinematicPolish = false
): void {
  ctx.fillStyle = PITCH_SURFACE_PALETTE.studioBg;
  ctx.fillRect(0, 0, vp.width, vp.height);

  const cx = vp.width * 0.5;
  const cy = vp.height * 0.485;
  const rad = Math.max(vp.width, vp.height) * 0.44;
  const centerGlow = ctx.createRadialGradient(cx, cy, 60, cx, cy, rad);
  centerGlow.addColorStop(0, cinematicPolish ? 'rgba(212, 175, 55, 0.048)' : 'rgba(255, 255, 255, 0.018)');
  centerGlow.addColorStop(0.55, cinematicPolish ? 'rgba(16, 185, 129, 0.025)' : 'rgba(5, 6, 8, 0)');
  centerGlow.addColorStop(1, 'rgba(5, 6, 8, 0)');
  ctx.fillStyle = centerGlow;
  ctx.fillRect(0, 0, vp.width, vp.height);
}

function drawTopFloodlightVignettes(ctx: CanvasRenderingContext2D, vp: ViewportDimensions): void {
  const hBand = Math.round(vp.height * 0.5);
  const spread = Math.max(vp.width, vp.height) * 0.42;

  const leftFlood = ctx.createRadialGradient(70, 80, 12, 70, 80, spread);
  leftFlood.addColorStop(0, 'rgba(226, 232, 240, 0.06)');
  leftFlood.addColorStop(0.35, 'rgba(245, 183, 0, 0.022)');
  leftFlood.addColorStop(1, 'rgba(5, 6, 8, 0)');
  ctx.fillStyle = leftFlood;
  ctx.fillRect(0, 0, vp.width, hBand);

  const rightFlood = ctx.createRadialGradient(vp.width - 70, 80, 12, vp.width - 70, 80, spread);
  rightFlood.addColorStop(0, 'rgba(226, 232, 240, 0.06)');
  rightFlood.addColorStop(0.35, 'rgba(245, 183, 0, 0.022)');
  rightFlood.addColorStop(1, 'rgba(5, 6, 8, 0)');
  ctx.fillStyle = rightFlood;
  ctx.fillRect(0, 0, vp.width, hBand);
}

/**
 * 2. 3D Extruded Pitch Slab, Turf Mowing Stripes, Glowing 2-3-1 Watermark, & Markings
 */
function draw3DPitchSurface(
  ctx: CanvasRenderingContext2D,
  frame: MaydanFrameState,
  vp: ViewportDimensions
): void {
  const { camera } = frame;
  const is5v5 = frame.presetPitchType === '5v5';
  const isTurf = frame.pitchTheme === 'tactical-turf';
  const palette = isTurf ? TACTICAL_TURF_PALETTE : PITCH_SURFACE_PALETTE;
  const fitScale = Math.min(vp.width / 1080, vp.height / 1920);
  const apX = 0.038;
  const apY = 0.032;
  const slabZ = -0.028;

  const tl = { x: -apX, y: -apY };
  const tr = { x: 1 + apX, y: -apY };
  const br = { x: 1 + apX, y: 1 + apY };
  const bl = { x: -apX, y: 1 + apY };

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

  // Stadium overhead lighting falloff
  const pTop = project3D(0.5, 0, 0, camera, vp);
  const pBot = project3D(0.5, 1, 0, camera, vp);
  const turfSheen = ctx.createLinearGradient(pTop.sx, pTop.sy, pBot.sx, pBot.sy);
  if (isTurf) {
    turfSheen.addColorStop(0, 'rgba(255, 250, 225, 0.09)');
    turfSheen.addColorStop(0.45, 'rgba(16, 185, 129, 0.04)');
    turfSheen.addColorStop(1, 'rgba(0, 0, 0, 0.24)');
  } else {
    turfSheen.addColorStop(0, 'rgba(255, 255, 255, 0.024)');
    turfSheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.008)');
    turfSheen.addColorStop(1, 'rgba(0, 0, 0, 0.16)');
  }
  ctx.fillStyle = turfSheen;
  ctx.fillRect(0, 0, vp.width, vp.height);

  // Translucent formation watermark projected flat on center-circle turf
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
    ctx.globalAlpha = 0.14 * frame.showGrass231Watermark;
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 144px "Montserrat", sans-serif';
    ctx.fillStyle = '#F5B700';
    ctx.shadowColor = 'rgba(245, 183, 0, 0.45)';
    ctx.shadowBlur = 18;
    ctx.fillText(frame.grassWatermarkText ?? '2-3-1', 0, 0);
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
  const rgb =
    box.tone === 'red' ? '239, 68, 68' : box.tone === 'emerald' ? '16, 185, 129' : '245, 183, 0';
  const pulseAlpha = 0.72 + box.pulse * 0.28;

  ctx.save();
  ctx.globalAlpha = box.opacity;
  tracePoly3D(
    ctx,
    [
      { x: box.xMin, y: box.yMin, z: 0.003 },
      { x: box.xMax, y: box.yMin, z: 0.003 },
      { x: box.xMax, y: box.yMax, z: 0.003 },
      { x: box.xMin, y: box.yMax, z: 0.003 },
    ],
    camera,
    true,
    vp
  );
  ctx.fillStyle = `rgba(${rgb}, ${0.18 + box.pulse * 0.14})`;
  ctx.fill();
  ctx.strokeStyle = `rgba(${rgb}, ${pulseAlpha})`;
  ctx.lineWidth = 3.2;
  ctx.setLineDash([12, 8]);
  ctx.lineDashOffset = -timeSec * 36;
  ctx.stroke();
  ctx.setLineDash([]);

  if (box.label) {
    const isCompactBox = box.yMax - box.yMin <= 0.25;
    const labelY = isCompactBox ? box.yMin - 0.032 : lerp(box.yMin, box.yMax, 0.78);
    const labelZ = isCompactBox ? 0.045 : 0.015;
    const anchor = project3D((box.xMin + box.xMax) * 0.5, labelY, labelZ, camera, vp);
    const s = Math.max(0.75, Math.min(1.15, anchor.scale));
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = Math.round((isCompactBox ? 22 : 25) * s);
    ctx.font = `800 ${fontSize}px "Cairo", "Tajawal", sans-serif`;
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
    for (const box of frame.zoneBoxes) {
      draw3DZoneBox(ctx, box, camera, frame.timeSec, vp);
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

  // 4b. Translucent golden 3D passing triangles
  for (const poly of frame.polygons) {
    if (poly.opacity <= 0.01 || poly.points.length < 3) continue;
    ctx.save();
    ctx.globalAlpha = poly.opacity;
    tracePoly3D(
      ctx,
      poly.points.map((pt) => ({ x: pt.x, y: pt.y, z: 0.002 })),
      camera,
      true,
      vp
    );
    ctx.fillStyle = poly.fill;
    ctx.fill();
    ctx.strokeStyle = poly.stroke;
    ctx.lineWidth = 2.8;
    ctx.stroke();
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
  vp: ViewportDimensions
): void {
  if (badge.opacity <= 0.02) return;
  const anchor = project3D(badge.x, badge.y, badge.z, camera, vp);
  const pulseScale = 0.96 + badge.pulse * 0.08;
  const s = Math.max(0.6, Math.min(1.22, anchor.scale)) * pulseScale;

  const boxW = (badge.text.length >= 5 ? 148 : 112) * s;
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

  const hasArabic = /[\u0600-\u06FF]/.test(badge.text);
  ctx.direction = hasArabic ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = hasArabic
    ? `800 ${Math.round(21 * s)}px "Cairo", "Tajawal", sans-serif`
    : `800 ${Math.round(23 * s)}px "Montserrat", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowBlur = 0;
  ctx.fillText(badge.text, anchor.sx, anchor.sy + 1);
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

/**
 * 6. 3D Elevated Player Discs (Cylinder Thickness + Grounded Drop Shadow + Glowing Directional Turf Rings)
 */
function draw3DToken(
  ctx: CanvasRenderingContext2D,
  tok: TokenVisual,
  camera: Camera3D,
  vp: ViewportDimensions,
  useCrimsonOpponents: boolean
): void {
  const basePt = project3D(tok.x, tok.y, 0, camera, vp);
  const discHeight = tok.team === 'gold' ? 0.02 : 0.015;
  const topPt = project3D(tok.x, tok.y, discHeight, camera, vp);

  const pitchRad = (Math.max(22, Math.min(90, camera.pitchDeg)) * Math.PI) / 180;
  const tiltSquash = Math.max(0.52, Math.sin(pitchRad));

  const rx = (tok.team === 'gold' ? 30 : 23.5) * basePt.scale;
  const ry = rx * tiltSquash;
  const cylDy = Math.max(3, basePt.sy - topPt.sy);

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
    if (tok.label) {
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
      ctx.fillText(tok.label, basePt.sx, hexTopY + 1);
    }

    ctx.restore();
    return;
  }

  ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
  ctx.beginPath();
  ctx.ellipse(basePt.sx + 2 * basePt.scale, basePt.sy + 4.5 * basePt.scale, rx * 1.06, ry * 1.02, 0, 0, Math.PI * 2);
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
      // Solid matte metallic slate-gray/silver 3D puck (#6B7280 / #9CA3AF with subtle 3D shading)
      const sideGrad = ctx.createLinearGradient(topPt.sx - rx, topPt.sy, topPt.sx + rx, topPt.sy);
      sideGrad.addColorStop(0, '#374151');
      sideGrad.addColorStop(0.35, '#525B6B');
      sideGrad.addColorStop(0.7, '#434B59');
      sideGrad.addColorStop(1, '#2B323F');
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
        rx * 0.1,
        topPt.sx,
        topPt.sy,
        rx
      );
      capGrad.addColorStop(0, '#9CA3AF');
      capGrad.addColorStop(0.62, '#6B7280');
      capGrad.addColorStop(1, '#4B5563');
      ctx.fillStyle = capGrad;
      ctx.beginPath();
      ctx.ellipse(topPt.sx, topPt.sy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(15, 19, 26, 0.52)';
      ctx.lineWidth = Math.max(1.8, 2.5 * basePt.scale);
      ctx.beginPath();
      ctx.ellipse(topPt.sx, topPt.sy, rx * 0.82, ry * 0.82, 0, 0, Math.PI * 2);
      ctx.stroke();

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

    if (tok.label) {
      ctx.font = `900 ${Math.max(11, Math.round(14.5 * basePt.scale))}px "Cairo", "Tajawal", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 4;
      ctx.fillText(tok.label, topPt.sx, topPt.sy + 0.5);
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

  if (tok.hollowStyle && tok.aboveLabel) {
    // Sleek minimal gold core dot inside the matte dark disc
    ctx.fillStyle = 'rgba(245, 183, 0, 0.82)';
    ctx.beginPath();
    ctx.ellipse(topPt.sx, topY, rx * 0.17, ry * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp short Arabic label floating cleanly ABOVE the token (حارس / مدافع / يمين / يسار / مهاجم)
    const arFont = Math.max(14, Math.round(18.5 * Math.min(1.2, Math.max(0.76, basePt.scale))));
    const labelY = topY - ry - Math.max(11, 13.5 * basePt.scale);
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${arFont}px "Cairo", "Tajawal", sans-serif`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3.5, 4.5 * basePt.scale);
    ctx.strokeStyle = 'rgba(5, 6, 8, 0.92)';
    ctx.strokeText(tok.aboveLabel, topPt.sx, labelY);
    ctx.fillStyle = tok.goldHalo > 0.7 ? '#FFE066' : '#F8FAFC';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 5;
    ctx.fillText(tok.aboveLabel, topPt.sx, labelY);
  } else if (tok.label) {
    // Crisp upright readable English position label: GK, LCB, RCB, CM, LW, RW, ST
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const baseFont = tok.label.length >= 3 ? 15.5 : 18.5;
    const scaledFont = Math.max(11.5, Math.round(baseFont * Math.min(1.22, Math.max(0.76, basePt.scale))));
    ctx.font = `800 ${scaledFont}px "Montserrat", sans-serif`;
    ctx.fillStyle = '#F8FAFC';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = 4;
    ctx.fillText(tok.label, topPt.sx, topY + 0.5);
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

  const heightAtten = Math.max(0.35, 1 - ball.z * 4.5);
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
      ctx.strokeStyle = ball.isShot
        ? `rgba(255, 224, 112, ${0.88 * frac * ball.opacity})`
        : `rgba(255, 255, 255, ${0.52 * frac * ball.opacity})`;
      ctx.lineWidth = Math.max(2.5, (ball.isShot ? 16 : 11) * frac * a.scale);
      ctx.lineCap = 'round';
      if (ball.isShot) {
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
  const top = project3D(tok.x, tok.y, 0.36, camera, vp);
  const pitchRad = (Math.max(22, Math.min(90, camera.pitchDeg)) * Math.PI) / 180;
  const tiltSquash = Math.max(0.5, Math.sin(pitchRad));

  const baseRx = 42 * base.scale;
  const topRx = 96 * top.scale;

  ctx.save();
  ctx.globalAlpha = strength;

  const coneGrad = ctx.createLinearGradient(base.sx, base.sy, top.sx, top.sy);
  coneGrad.addColorStop(0, 'rgba(245, 183, 0, 0.42)');
  coneGrad.addColorStop(0.42, 'rgba(255, 218, 92, 0.16)');
  coneGrad.addColorStop(1, 'rgba(245, 183, 0, 0)');

  ctx.beginPath();
  ctx.moveTo(base.sx - baseRx, base.sy);
  ctx.lineTo(base.sx + baseRx, base.sy);
  ctx.lineTo(top.sx + topRx, top.sy);
  ctx.lineTo(top.sx - topRx, top.sy);
  ctx.closePath();
  ctx.fillStyle = coneGrad;
  ctx.fill();

  const beamGrad = ctx.createLinearGradient(base.sx, base.sy, top.sx, top.sy);
  beamGrad.addColorStop(0, 'rgba(255, 232, 138, 0.5)');
  beamGrad.addColorStop(0.55, 'rgba(245, 183, 0, 0.12)');
  beamGrad.addColorStop(1, 'rgba(245, 183, 0, 0)');

  ctx.beginPath();
  ctx.moveTo(base.sx - baseRx * 0.48, base.sy);
  ctx.lineTo(base.sx + baseRx * 0.48, base.sy);
  ctx.lineTo(top.sx + topRx * 0.36, top.sy);
  ctx.lineTo(top.sx - topRx * 0.36, top.sy);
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

function drawDebatePill(
  ctx: CanvasRenderingContext2D,
  text: string,
  vp: ViewportDimensions,
  overrideCy?: number
): void {
  const fit = Math.min(vp.width / 1080, vp.height / 1920);
  const scale = Math.max(0.72, fit);
  const cx = vp.width * 0.5;
  const cy = overrideCy ?? Math.round(vp.height * 0.22);

  ctx.save();
  const isLtr = !/[\u0600-\u06FF]/.test(text) && /[A-Za-z]/.test(text);
  const fontStack = isLtr ? '"Montserrat", "Inter", sans-serif' : '"Cairo", "Tajawal", sans-serif';
  ctx.direction = isLtr ? 'ltr' : 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Classic short pill when no overrideCy is given; responsive 1-2 line safe-zone pill below center-minimal Save Card
  if (overrideCy === undefined) {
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
    return;
  }

  const maxBoxW = Math.round(Math.min(vp.width * 0.84, 840 * scale));
  const innerMaxW = maxBoxW - Math.round(52 * scale);
  let fontSize = Math.round((isLtr ? 23 : 26) * scale);
  ctx.font = `800 ${fontSize}px ${fontStack}`;

  // Split into 1 or 2 balanced lines to keep debate question legible inside safe zone
  const words = text.trim().split(/\s+/);
  let lines: string[] = [text.trim()];
  if (ctx.measureText(text.trim()).width > innerMaxW && words.length > 3) {
    const mid = Math.ceil(words.length / 2);
    lines = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }
  while (
    lines.some((l) => ctx.measureText(l).width > innerMaxW) &&
    fontSize > 15
  ) {
    fontSize -= 1;
    ctx.font = `800 ${fontSize}px ${fontStack}`;
  }

  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const boxW = Math.min(maxBoxW, Math.max(Math.round(420 * scale), Math.round(widest + 56 * scale)));
  const lineH = Math.round(fontSize * 1.38);
  const boxH = Math.round((lines.length === 1 ? 66 : 96) * scale);

  ctx.shadowColor = 'rgba(212, 175, 55, 0.28)';
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.roundRect(cx - boxW * 0.5, cy - boxH * 0.5, boxW, boxH, Math.round(20 * scale));
  ctx.fillStyle = 'rgba(10, 14, 21, 0.90)';
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.72)';
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#FDE68A';
  if (lines.length === 1) {
    ctx.fillText(lines[0]!, cx, cy + 1);
  } else {
    ctx.fillText(lines[0]!, cx, cy - lineH * 0.5 + 1);
    ctx.fillText(lines[1]!, cx, cy + lineH * 0.5 + 1);
  }
  ctx.restore();
}

function drawSaveCardOverlay(
  ctx: CanvasRenderingContext2D,
  card: SaveCardVisual,
  vp: ViewportDimensions,
  stageTop: number,
  stageBottom: number
): void {
  if (card.opacity <= 0.02) return;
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

    const isLtr = card.items.every((s) => !/[\u0600-\u06FF]/.test(s)) && card.items.some((s) => /[A-Za-z]/.test(s));
    ctx.direction = isLtr ? 'ltr' : 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const linesToDraw = card.ruleLines && card.ruleLines.length > 0
      ? card.ruleLines
      : card.items.map((text, idx) => ({ text, tone: (idx === 0 ? 'gold' : 'emerald') as 'gold' | 'emerald' }));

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
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round(29 * scale)}px "Cairo", "Tajawal", sans-serif`;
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
    // Clean stacked Obsidian & Champagne-Gold 3-bullet Save Card inside safe band
    const scale = Math.max(0.68, fit);
    const cardW = Math.round(Math.min(vp.width * 0.84, 840 * scale));
    const cardH = Math.round(360 * scale);
    const x0 = cx - cardW * 0.5;
    const y0 = Math.round(stageTop + 26 * scale);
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
    ctx.fillStyle = 'rgba(9, 12, 18, 0.92)';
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
    let titleSize = Math.round((isLtrCard ? 30 : 34) * scale);
    ctx.font = `900 ${titleSize}px ${fontFamily}`;
    while (ctx.measureText(card.title).width > cardW * 0.88 && titleSize > 18) {
      titleSize -= 2;
      ctx.font = `900 ${titleSize}px ${fontFamily}`;
    }
    ctx.fillStyle = '#D4AF37';
    ctx.fillText(card.title, cx, y0 + cardH * 0.18);

    // Subtle divider hairline
    const divY = y0 + cardH * 0.31;
    const divGrad = ctx.createLinearGradient(x0 + 48 * scale, divY, x0 + cardW - 48 * scale, divY);
    divGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    divGrad.addColorStop(0.5, 'rgba(212, 175, 55, 0.38)');
    divGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.strokeStyle = divGrad;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x0 + 48 * scale, divY);
    ctx.lineTo(x0 + cardW - 48 * scale, divY);
    ctx.stroke();

    // Sequential 3-step stacked bullets with auto-fit
    const startY = y0 + cardH * 0.47;
    const stepY = cardH * 0.20;
    card.items.forEach((item, idx) => {
      const ry = startY + idx * stepY;
      let itemSize = Math.round((isLtrCard ? 26 : 30) * scale);
      ctx.font = `800 ${itemSize}px ${fontFamily}`;
      while (ctx.measureText(item).width > cardW * 0.88 && itemSize > 16) {
        itemSize -= 2;
        ctx.font = `800 ${itemSize}px ${fontFamily}`;
      }
      ctx.fillStyle = idx === 2 ? '#34D399' : idx === 0 ? '#F8FAFC' : '#FDE68A';
      ctx.shadowColor = idx === 2 ? 'rgba(16, 185, 129, 0.32)' : 'rgba(0, 0, 0, 0.65)';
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
  ctx.shadowBlur = 0;
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round(36 * Math.max(0.7, fit))}px "Cairo", "Tajawal", sans-serif`;
  ctx.fillStyle = '#F5B700';
  ctx.fillText(card.title, cx, y0 + cardH * 0.42);

  // 3 Bold Arabic Bullets
  const rowStartY = y0 + cardH * 0.58;
  const rowStep = cardH * 0.14;
  ctx.font = `800 ${Math.round(34 * Math.max(0.7, fit))}px "Cairo", "Tajawal", sans-serif`;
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
  const y = Math.round(vp.height * 0.088);
  const fit = Math.min(vp.width / 1080, vp.height / 1920);
  const text = frame.topCallout.trim();
  if (!text) return;

  ctx.save();
  const isLatinOnly = /^[0-9\-\s]+$/.test(text);
  const isLtr = frame.textDirection === 'ltr' || isLatinOnly;
  ctx.direction = isLtr ? 'ltr' : 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const isMultiLine = lines.length > 1;
  let sz = Math.round((isLatinOnly ? 68 : isMultiLine ? 44 : isLtr ? 50 : 58) * Math.max(0.68, fit));
  const fontStack = isLtr ? '"Montserrat", "Inter", sans-serif' : '"Cairo", "Tajawal", sans-serif';
  ctx.font = `${isLtr ? 800 : 900} ${sz}px ${fontStack}`;

  // Auto-fit single/multi-line English headlines strictly inside Instagram Reels safe margins (86% width)
  const maxCalloutW = Math.round(vp.width * 0.86);
  if (isLtr) {
    const widest = () => Math.max(...lines.map((l) => ctx.measureText(l).width));
    while (widest() > maxCalloutW && sz > 24) {
      sz -= 2;
      ctx.font = `800 ${sz}px ${fontStack}`;
    }
  }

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
    const lineGap = Math.round(sz * 1.32);
    const startY = y - ((lines.length - 1) * lineGap) / 2;
    lines.forEach((line, idx) => {
      ctx.fillStyle = idx === 0 ? '#F8FAFC' : color;
      ctx.fillText(line, vp.width / 2, startY + idx * lineGap);
    });
  } else {
    ctx.fillText(text, vp.width / 2, y);
  }
  ctx.restore();
}

function drawKineticSubtitle(
  ctx: CanvasRenderingContext2D,
  frame: MaydanFrameState,
  vp: ViewportDimensions,
  baseY: number
): void {
  const chunk = frame.activeCaptionChunk;
  if (!chunk || chunk.words.length === 0) return;

  const fit = Math.min(vp.width / 1080, vp.height / 1920);
  const maxW = Math.round(vp.width * 0.86);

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

  const isLtr = frame.textDirection === 'ltr';
  const fontStack = isLtr ? '"Montserrat", "Inter", sans-serif' : '"Cairo", "Tajawal", sans-serif';
  let fontSize = Math.round((isLtr ? 36 : 40) * Math.max(0.72, fit));
  ctx.font = `800 ${fontSize}px ${fontStack}`;
  const spaceW = () => ctx.measureText(' ').width * (isLtr ? 1.05 : 1.12);

  const measureWords = () => {
    const widths = chunk.words.map((w) => ctx.measureText(w).width);
    const total =
      widths.reduce((acc, w) => acc + w, 0) + spaceW() * Math.max(0, chunk.words.length - 1);
    return { widths, total };
  };

  let measured = measureWords();
  while (measured.total > maxW && fontSize > 20) {
    fontSize -= 2;
    ctx.font = `800 ${fontSize}px ${fontStack}`;
    measured = measureWords();
  }

  const highlightHex =
    chunk.tone === 'red'
      ? '#EF4444'
      : frame.topCalloutTone === 'emerald'
        ? '#10B981'
        : '#D4AF37';
  const highlightGlow =
    chunk.tone === 'red'
      ? 'rgba(239, 68, 68, 0.48)'
      : frame.topCalloutTone === 'emerald'
        ? 'rgba(16, 185, 129, 0.45)'
        : 'rgba(212, 175, 55, 0.45)';

  // Broadcast Obsidian translucent pill backdrop when cinematicBroadcastPolish is active
  if (frame.cinematicBroadcastPolish) {
    const padX = Math.round(28 * Math.max(0.72, fit));
    const padY = Math.round(14 * Math.max(0.72, fit));
    const pillW = Math.min(vp.width * 0.92, measured.total + padX * 2);
    const pillH = fontSize + padY * 2;
    const px = vp.width / 2 - pillW / 2;
    const py = baseY - pillH / 2;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(px, py, pillW, pillH, Math.round(18 * Math.max(0.72, fit)));
    ctx.fillStyle = 'rgba(7, 10, 16, 0.80)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 16;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.3;
    ctx.strokeStyle =
      chunk.tone === 'red'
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

      ctx.fillStyle = isHit ? highlightHex : '#F8FAFC';
      ctx.shadowColor = isHit ? highlightGlow : 'rgba(0, 0, 0, 0.88)';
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

      ctx.fillStyle = isHit ? highlightHex : '#F8FAFC';
      ctx.shadowColor = isHit ? highlightGlow : 'rgba(0, 0, 0, 0.88)';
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
  accentHex: string
): void {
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
    ctx.fillText(String(jerseyNumber), cx, cy - radius * 0.08);

    ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
    ctx.font = `800 ${Math.max(10, Math.round(radius * 0.28))}px "Montserrat", sans-serif`;
    ctx.fillText(positionCode.split(' ')[0] ?? positionCode, cx, cy + radius * 0.50);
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

  const fontStack = isLtr ? '"Montserrat", "Inter", sans-serif' : '"Cairo", "Tajawal", sans-serif';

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
        '#D4AF37'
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
        '#10B981'
      );

      // Center VS Medallion
      ctx.beginPath();
      ctx.arc(x0 + curW * 0.5, pCy, 32 * scale, 0, Math.PI * 2);
      ctx.fillStyle = '#090C12';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#D4AF37';
      ctx.stroke();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#D4AF37';
      ctx.font = `900 ${Math.round(24 * scale)}px "Montserrat", sans-serif`;
      ctx.fillText('VS', x0 + curW * 0.5, pCy + 1);

      // Names & Subtitles
      ctx.direction = isLtr ? 'ltr' : 'rtl';
      ctx.font = `900 ${Math.round(28 * scale)}px ${fontStack}`;
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(overlay.playerName, leftCx, y0 + curH * 0.76);
      ctx.fillText(overlay.comparePlayerName, rightCx, y0 + curH * 0.76);

      ctx.font = `700 ${Math.round(19 * scale)}px ${fontStack}`;
      ctx.fillStyle = '#D4AF37';
      ctx.fillText(overlay.subtitle, leftCx, y0 + curH * 0.88);
      ctx.fillStyle = '#34D399';
      ctx.fillText(overlay.compareSubtitle ?? '', rightCx, y0 + curH * 0.88);
    } else {
      // Single World-Class Star Card
      const centerX = x0 + curW * 0.5;
      const pCy = y0 + curH * 0.39;
      const pRad = Math.round(112 * scale);

      // Top position & jersey tag
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${Math.round(20 * scale)}px "Montserrat", sans-serif`;
      ctx.fillStyle = '#D4AF37';
      ctx.fillText(`${overlay.positionCode}  ·  #${overlay.jerseyNumber}`, centerX, y0 + curH * 0.11);

      drawPlayerPortraitOrJersey(
        ctx,
        centerX,
        pCy,
        pRad,
        imgA,
        isCutoutA,
        overlay.jerseyNumber,
        overlay.positionCode,
        '#D4AF37'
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
      ctx.fillText(overlay.subtitle, centerX, y0 + curH * 0.87);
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
        '#D4AF37'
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
        '#10B981'
      );
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#D4AF37';
      ctx.font = `900 ${Math.round(20 * scale)}px "Montserrat", sans-serif`;
      ctx.fillText('VS', x0 + curW * 0.5, y0 + curH * 0.36);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = `800 ${Math.round(14 * scale)}px "Montserrat", sans-serif`;
      ctx.fillText(overlay.positionCode, x0 + curW * 0.5, y0 + curH * 0.68);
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
        '#D4AF37'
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

      ctx.direction = 'ltr';
      ctx.font = `800 ${Math.round(15 * scale)}px "Montserrat", sans-serif`;
      ctx.fillStyle = '#D4AF37';
      ctx.fillText(`${overlay.positionCode} · #${overlay.jerseyNumber}`, textX, y0 + curH * 0.68);
    }
    ctx.restore();
  }

  ctx.restore();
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
  const is5v5 = frame.presetPitchType === '5v5';
  const useRaisedBottom = is5v5 || Boolean(frame.reelsSafeBottom);
  const showingSub = options.showSubtitles && frame.activeCaptionChunk !== null;
  const safeZones = computeReelsSafeZones(vp.height, useRaisedBottom, showingSub);
  const { stageTop, stageBottom } = safeZones;
  const useCrimson = Boolean(frame.opponentColorHex);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  // 1. Matte Obsidian Stadium Backdrop (+ subtle spotlight when broadcast polish enabled)
  drawStadiumBackdrop(ctx, vp, Boolean(frame.cinematicBroadcastPolish));

  // 2. Clipped 3D Broadcast Stage inside Instagram-safe margins
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, stageTop, vp.width, stageBottom - stageTop);
  ctx.clip();

  const { camera } = frame;

  // 2a. 3D Pitch Slab, Mowing Stripes, Grass Watermark, & Pitch Lines
  draw3DPitchSurface(ctx, frame, vp);

  // 2b. Flat Turf Tactical Overlays (Zone Boxes, Vision Cones, Corridor, Triangles, Sprint Trails, Lines, Arrows)
  draw3DTacticalOverlays(ctx, frame, vp);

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

  // Glowing 3D Vertical Energy Wall Segments
  if (frame.energyWallStrength > 0.02 && frame.energyWallPoints.length === 4) {
    for (let i = 0; i < 3; i++) {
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
            i === 1,
            frame.energyWallColor ?? 'emerald-gold',
            vp
          ),
      });
    }
  }

  // Elevated 3D Player Discs (Opponents & Glowing Gold Team)
  for (const tok of frame.tokens) {
    const d = project3D(tok.x, tok.y, 0.01, camera, vp).depth;
    items.push({
      depth: d,
      draw: () => draw3DToken(ctx, tok, camera, vp, useCrimson),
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
  for (const badge of frame.turfBadges) {
    draw3DTurfBadge(ctx, badge, camera, vp);
  }

  // Glowing Vertical 3D Spotlight Cones rising from LW & RW
  if (frame.spotlightConeStrength > 0.02) {
    const lw = frame.tokens.find((t) => t.label === 'LW');
    const rw = frame.tokens.find((t) => t.label === 'RW');
    if (lw) draw3DSpotlightCone(ctx, lw, frame.spotlightConeStrength, camera, vp);
    if (rw) draw3DSpotlightCone(ctx, rw, frame.spotlightConeStrength, camera, vp);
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

  // 3-Second Save-Card overlay (Scene 8 / Star Blueprint Scene 5)
  if (frame.saveCard) {
    drawSaveCardOverlay(ctx, frame.saveCard, vp, stageTop, stageBottom);
  }

  // Debate Pill overlay (classic Scene 7 at top; below Save Card when paired with center-minimal)
  if (frame.debatePillText) {
    if (frame.saveCard?.placement === 'center-minimal') {
      const fit = Math.min(vp.width / 1080, vp.height / 1920);
      const scale = Math.max(0.68, fit);
      const belowCardCy = Math.round(stageTop + 26 * scale + 360 * scale + 74 * scale);
      drawDebatePill(ctx, frame.debatePillText, vp, belowCardCy);
    } else {
      drawDebatePill(ctx, frame.debatePillText, vp);
    }
  }

  ctx.restore(); // End stage clip

  const bgHex = PITCH_SURFACE_PALETTE.studioBg;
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

  drawTopFloodlightVignettes(ctx, vp);

  // Subtle outer obsidian framing vignette for cinematic broadcast depth
  if (frame.cinematicBroadcastPolish) {
    const outerVig = ctx.createRadialGradient(
      vp.width * 0.5,
      vp.height * 0.48,
      Math.min(vp.width, vp.height) * 0.34,
      vp.width * 0.5,
      vp.height * 0.48,
      Math.max(vp.width, vp.height) * 0.68
    );
    outerVig.addColorStop(0, 'rgba(5, 6, 8, 0)');
    outerVig.addColorStop(1, 'rgba(3, 4, 7, 0.42)');
    ctx.fillStyle = outerVig;
    ctx.fillRect(0, 0, vp.width, vp.height);
  }

  drawTopMinimalCallout(ctx, frame, vp);

  if (frame.seriesBadgeText) {
    drawSeriesCornerBadge(ctx, frame.seriesBadgeText, vp);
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

  if (showingSub) {
    drawKineticSubtitle(ctx, frame, vp, safeZones.subtitleY);
  }

  drawBottomWatermark(
    ctx,
    safeZones.watermarkY,
    vp,
    frame.watermarkText ?? WATERMARK_HANDLE,
    frame.watermarkOpacity ?? 1
  );

  drawTopProgressBar(ctx, frame.progress01, vp);

  ctx.restore();
}
