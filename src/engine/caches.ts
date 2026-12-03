import { CANVAS_HEIGHT, CANVAS_WIDTH } from '../schema/defaults';
import type { BrandTheme } from './themes';

export interface RenderCaches {
  themeId: string;
  backdropCanvas: HTMLCanvasElement | OffscreenCanvas | null;
  floodlightSprite: HTMLCanvasElement | OffscreenCanvas | null;
}

function createCanvasSurface(
  width: number,
  height: number
): HTMLCanvasElement | OffscreenCanvas | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c;
  }
  return null;
}

function get2DContext(
  surface: HTMLCanvasElement | OffscreenCanvas | null
): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null {
  if (!surface) return null;
  return surface.getContext('2d') as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
}

/**
 * Pre-renders the static full-bleed stage backdrop (solid bg + exact 32x32 2.4px dot grid
 * + soft outer dark edge radial vignette) and volumetric floodlight glow sprite once per theme.
 */
export function buildRenderCaches(theme: BrandTheme): RenderCaches {
  const backdrop = createCanvasSurface(CANVAS_WIDTH, CANVAS_HEIGHT);
  const bctx = get2DContext(backdrop);

  if (bctx) {
    // 1. Solid full-bleed stage background (#07090D for Maydan Gold, #0B0D0C for Classic)
    bctx.fillStyle = theme.stageBg;
    bctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // 2. Exact 32px x 32px dot grid, dot diameter 2.4px (radius 1.2px)
    bctx.fillStyle = theme.dotGrid;
    const step = 32;
    const radius = 1.2;
    bctx.beginPath();
    for (let y = 16; y < CANVAS_HEIGHT; y += step) {
      for (let x = 16; x < CANVAS_WIDTH; x += step) {
        bctx.moveTo(x + radius, y);
        bctx.arc(x, y, radius, 0, Math.PI * 2);
      }
    }
    bctx.fill();

    // 3. Soft outer radial vignette rgba(0,0,0,0.45)
    const cx = CANVAS_WIDTH * 0.5;
    const cy = CANVAS_HEIGHT * 0.5;
    const vignette = bctx.createRadialGradient(
      cx,
      cy,
      CANVAS_WIDTH * 0.32,
      cx,
      cy,
      CANVAS_HEIGHT * 0.68
    );
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(0.7, 'rgba(0,0,0,0.12)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.45)');
    bctx.fillStyle = vignette;
    bctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  // 4. Pre-cached volumetric corner floodlight glow sprite (320x320)
  const spriteSize = 320;
  const sprite = createCanvasSurface(spriteSize, spriteSize);
  const sctx = get2DContext(sprite);
  if (sctx) {
    const [r, g, b] = theme.accentRgb;
    const half = spriteSize * 0.5;
    const grad = sctx.createRadialGradient(half, half, 4, half, half, half);
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.90)`);
    grad.addColorStop(0.28, `rgba(${r}, ${g}, ${b}, 0.42)`);
    grad.addColorStop(0.62, `rgba(${r}, ${g}, ${b}, 0.14)`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, spriteSize, spriteSize);
  }

  return {
    themeId: theme.id,
    backdropCanvas: backdrop,
    floodlightSprite: sprite,
  };
}

export function ensureCachesForTheme(
  current: RenderCaches | null,
  theme: BrandTheme
): RenderCaches {
  if (current && current.themeId === theme.id) {
    return current;
  }
  return buildRenderCaches(theme);
}
