import { describe, expect, it } from 'vitest';
import {
  cubicBezier,
  easeMorphCubic,
  easeTiltBack,
  quadBezierAngle,
  quadBezierDerivative,
  quadBezierPoint,
} from '../engine/easing';
import { DEFAULT_CAMERA_2D, computeIntroCamera, project3D } from '../engine/projection3d';
import { morphPlayers, renderFrame } from '../engine/renderer';
import { getTheme } from '../engine/themes';
import { getDefaultTemplate } from '../library/index';
import { getTotalDurationMs } from '../schema/projectSchema';

function createRecordingCanvasContext(): {
  ctx: CanvasRenderingContext2D;
  hasInvalidNumber: () => boolean;
} {
  let invalid = false;
  const checkArgs = (args: unknown[]): void => {
    for (const a of args) {
      if (typeof a === 'number' && !Number.isFinite(a)) {
        invalid = true;
      }
    }
  };

  const fakeGrad = {
    addColorStop: (...args: unknown[]) => checkArgs(args),
  };

  const proxy = new Proxy(
    {
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      font: '700 24px sans-serif',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      measureText: (txt: string) => ({ width: txt.length * 14 }),
      createLinearGradient: (...args: unknown[]) => {
        checkArgs(args);
        return fakeGrad;
      },
      createRadialGradient: (...args: unknown[]) => {
        checkArgs(args);
        return fakeGrad;
      },
      setLineDash: () => undefined,
    } as Record<string, unknown>,
    {
      get(target, prop: string) {
        if (prop in target) return target[prop];
        return (...args: unknown[]) => {
          checkArgs(args);
        };
      },
      set(target, prop: string, value: unknown) {
        if (typeof value === 'number' && !Number.isFinite(value)) {
          invalid = true;
        }
        target[prop] = value;
        return true;
      },
    }
  );

  return {
    ctx: proxy as unknown as CanvasRenderingContext2D,
    hasInvalidNumber: () => invalid,
  };
}

describe('projection3d, easing, and deterministic renderFrame', () => {
  it('matches exact 2D pixel coordinates when rotateX=0 and rotateZ=0', () => {
    const pt = project3D(412.5, 987.25, 0, DEFAULT_CAMERA_2D);
    expect(pt.x).toBe(412.5);
    expect(pt.y).toBe(987.25);
    expect(pt.scale).toBe(1);
  });

  it('produces accurate perspective foreshortening at rotateX=58deg', () => {
    const cam = { ...DEFAULT_CAMERA_2D, rotateXDeg: 58, rotateZDeg: 0, zoom: 1.08 };
    const topLeft = project3D(205, 470, 0, cam);
    const topRight = project3D(875, 470, 0, cam);
    const botLeft = project3D(205, 1590, 0, cam);
    const botRight = project3D(875, 1590, 0, cam);

    const topWidth = Math.abs(topRight.x - topLeft.x);
    const botWidth = Math.abs(botRight.x - botLeft.x);

    expect(topLeft.scale).toBeLessThan(botLeft.scale);
    expect(topWidth).toBeLessThan(botWidth);
    expect(Number.isFinite(topLeft.y)).toBe(true);
  });

  it('computes intro camera cleanly and returns to 2D at end of intro scene', () => {
    const mid = computeIntroCamera(1200, 3400, easeTiltBack, easeMorphCubic, easeTiltBack);
    expect(mid.camera.rotateXDeg).toBeCloseTo(58, 1);
    expect(mid.extrusionFactor).toBeCloseTo(1, 2);

    const end = computeIntroCamera(3400, 3400, easeTiltBack, easeMorphCubic, easeTiltBack);
    expect(end.camera.rotateXDeg).toBeCloseTo(0, 3);
    expect(end.camera.rotateZDeg).toBeCloseTo(0, 3);
    expect(end.extrusionFactor).toBeCloseTo(0, 3);
  });

  it('evaluates cubic-bezier and quadratic Bezier points & derivatives accurately', () => {
    expect(cubicBezier(0.22, 1, 0.36, 1, 0)).toBe(0);
    expect(cubicBezier(0.22, 1, 0.36, 1, 1)).toBe(1);
    expect(easeTiltBack(0.5)).toBeGreaterThan(0.5);

    const p0 = { x: 0, y: 0 };
    const p1 = { x: 50, y: 100 };
    const p2 = { x: 100, y: 0 };
    const mid = quadBezierPoint(p0, p1, p2, 0.5);
    expect(mid.x).toBeCloseTo(50, 5);
    expect(mid.y).toBeCloseTo(50, 5);

    const derivMid = quadBezierDerivative(p0, p1, p2, 0.5);
    expect(derivMid.x).toBeCloseTo(100, 5);
    expect(derivMid.y).toBeCloseTo(0, 5);
    expect(quadBezierAngle(p0, p1, p2, 0.5)).toBeCloseTo(0, 5);
  });

  it('renders deterministically across 0..totalDuration with zero NaN/Infinity and maintains seamless loop parity', () => {
    const project = getDefaultTemplate();
    project.loopSeamless = true;
    const totalMs = getTotalDurationMs(project);
    const theme = getTheme(project.themeId);
    const { ctx, hasInvalidNumber } = createRecordingCanvasContext();

    let caches = null;
    const sampleSteps = 24;
    for (let i = 0; i <= sampleSteps; i++) {
      const t = (totalMs * i) / sampleSteps;
      caches = renderFrame(ctx, t, project, theme, caches, { showSafeZone: i % 5 === 0 });
    }
    expect(hasInvalidNumber()).toBe(false);

    // Seamless loop endpoint parity: morphing to t=1 matches first scene exact coordinates
    const firstPlayers = project.scenes[0]!.players;
    const lastPlayers = project.scenes[project.scenes.length - 1]!.players;
    const looped = morphPlayers(lastPlayers, firstPlayers, 1);
    expect(looped.length).toBe(firstPlayers.length);
    for (let i = 0; i < firstPlayers.length; i++) {
      expect(looped[i]!.x).toBeCloseTo(firstPlayers[i]!.x, 5);
      expect(looped[i]!.y).toBeCloseTo(firstPlayers[i]!.y, 5);
    }
  });
});
