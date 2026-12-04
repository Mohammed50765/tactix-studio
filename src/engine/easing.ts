export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Exact cubic-bezier(p1x, p1y, p2x, p2y) solver using Newton-Raphson + bisection fallback.
 */
export function cubicBezier(
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
  x: number
): number {
  const tClamped = clamp01(x);
  if (tClamped === 0 || tClamped === 1) return tClamped;

  const sampleX = (t: number): number =>
    ((1 - 3 * p2x + 3 * p1x) * t + (3 * p2x - 6 * p1x)) * t * t + 3 * p1x * t;
  const sampleDX = (t: number): number =>
    (3 * (1 - 3 * p2x + 3 * p1x) * t + 2 * (3 * p2x - 6 * p1x)) * t + 3 * p1x;
  const sampleY = (t: number): number =>
    ((1 - 3 * p2y + 3 * p1y) * t + (3 * p2y - 6 * p1y)) * t * t + 3 * p1y * t;

  let t = tClamped;
  for (let i = 0; i < 6; i++) {
    const err = sampleX(t) - tClamped;
    if (Math.abs(err) < 1e-6) break;
    const dx = sampleDX(t);
    if (Math.abs(dx) < 1e-6) break;
    t -= err / dx;
    if (t < 0 || t > 1) {
      t = tClamped;
      break;
    }
  }

  let lo = 0;
  let hi = 1;
  if (Math.abs(sampleX(t) - tClamped) >= 1e-5) {
    t = tClamped;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) * 0.5;
      const val = sampleX(mid);
      if (val < tClamped) lo = mid;
      else hi = mid;
      t = mid;
    }
  }

  return sampleY(t);
}

export const easeTiltBack = (t: number): number => cubicBezier(0.22, 1, 0.36, 1, t);
export const easeInOutSine = (t: number): number => cubicBezier(0.45, 0, 0.55, 1, t);
export const easeReturn2D = (t: number): number => cubicBezier(0.16, 1, 0.3, 1, t);
export const easeMorphCubic = (t: number): number => cubicBezier(0.65, 0, 0.35, 1, t);
export const easePassQuad = (t: number): number => cubicBezier(0.25, 0.46, 0.45, 0.94, t);
export const easeSpringCallout = (t: number): number => cubicBezier(0.34, 1.56, 0.64, 1, t);

export function easeOutQuart(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 4);
}

export function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

export function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function easeOutQuad(t: number): number {
  const c = clamp01(t);
  return 1 - (1 - c) * (1 - c);
}

export function easeInQuad(t: number): number {
  const c = clamp01(t);
  return c * c;
}

export interface Vec2 {
  x: number;
  y: number;
}

/**
 * Compute quadratic Bezier control point offset perpendicular to P0->P2.
 */
export function computeControlPoint(p0: Vec2, p2: Vec2, curveOffsetPx: number): Vec2 {
  const mx = (p0.x + p2.x) * 0.5;
  const my = (p0.y + p2.y) * 0.5;
  const dx = p2.x - p0.x;
  const dy = p2.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  return {
    x: mx + nx * curveOffsetPx,
    y: my + ny * curveOffsetPx,
  };
}

/**
 * Quadratic Bezier point B(t) = (1-t)^2 P0 + 2(1-t)t P1 + t^2 P2
 */
export function quadBezierPoint(p0: Vec2, p1: Vec2, p2: Vec2, t: number): Vec2 {
  const u = clamp01(t);
  const inv = 1 - u;
  return {
    x: inv * inv * p0.x + 2 * inv * u * p1.x + u * u * p2.x,
    y: inv * inv * p0.y + 2 * inv * u * p1.y + u * u * p2.y,
  };
}

/**
 * First derivative B'(t) = 2(1-t)(P1 - P0) + 2t(P2 - P1)
 */
export function quadBezierDerivative(p0: Vec2, p1: Vec2, p2: Vec2, t: number): Vec2 {
  const u = clamp01(t);
  const inv = 1 - u;
  return {
    x: 2 * inv * (p1.x - p0.x) + 2 * u * (p2.x - p1.x),
    y: 2 * inv * (p1.y - p0.y) + 2 * u * (p2.y - p1.y),
  };
}

export function quadBezierAngle(p0: Vec2, p1: Vec2, p2: Vec2, t: number): number {
  const d = quadBezierDerivative(p0, p1, p2, t);
  if (Math.abs(d.x) < 1e-6 && Math.abs(d.y) < 1e-6) {
    return Math.atan2(p2.y - p0.y, p2.x - p0.x);
  }
  return Math.atan2(d.y, d.x);
}
