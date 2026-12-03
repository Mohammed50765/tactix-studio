import { pitchNormalizedToStage } from '../schema/defaults';
import type {
  CameraRigConfig,
  PlayerToken,
  TacticalEvent,
} from '../schema/projectSchema';
import { clamp01, computeControlPoint, easeInOutSine, easeOutCubic, lerp, quadBezierPoint } from './easing';
import { type Camera3D, DEFAULT_CAMERA_2D } from './projection3d';

export interface EvaluatedCameraRig {
  camera: Camera3D;
  extrusionBoost: number;
  slowMoRemappedProgress: number;
  isSlowMoActive: boolean;
  shakeOffsetPx: { x: number; y: number };
  goalFlashAlpha: number;
}

/**
 * Estimates current normalized ball position on the pitch from active pass/shot events.
 */
export function resolveActiveBallPositionNorm(
  events: TacticalEvent[],
  sceneProgress: number,
  players: PlayerToken[]
): { x: number; y: number } {
  for (const ev of events) {
    if ((ev.type === 'pass' || ev.type === 'shot') && sceneProgress >= ev.startRatio && sceneProgress <= ev.endRatio) {
      const span = Math.max(0.01, ev.endRatio - ev.startRatio);
      const t = clamp01((sceneProgress - ev.startRatio) / span);
      const ctrl = computeControlPoint(ev.from, ev.to, ev.curveOffset);
      return quadBezierPoint(ev.from, ctrl, ev.to, t);
    }
  }
  const highlighted = players.find((p) => p.highlight) ?? players[0];
  return highlighted ? { x: highlighted.x, y: highlighted.y } : { x: 0.5, y: 0.5 };
}

/**
 * Remaps sceneProgress (0..1) through an optional 0.25x slow-motion time-dilation window
 * so the key pass/feint expands smoothly in time and catches up cleanly after the window.
 */
export function computeSlowMoProgress(
  sceneProgress: number,
  config?: CameraRigConfig
): { remappedProgress: number; isSlowMoActive: boolean } {
  const start = config?.slowMoStartRatio;
  const end = config?.slowMoEndRatio;
  const factor = config?.slowMoFactor ?? 0.25;

  if (
    typeof start !== 'number' ||
    typeof end !== 'number' ||
    end <= start ||
    sceneProgress < start
  ) {
    return { remappedProgress: clamp01(sceneProgress), isSlowMoActive: false };
  }

  const windowSpan = end - start;
  if (sceneProgress <= end) {
    const local = (sceneProgress - start) / windowSpan;
    const dilatedSpan = windowSpan * factor;
    return {
      remappedProgress: clamp01(start + local * dilatedSpan),
      isSlowMoActive: true,
    };
  }

  // Smooth catch-up after slow-mo window ends
  const slowEndValue = start + windowSpan * factor;
  const remainingInput = Math.max(0.001, 1 - end);
  const catchupT = clamp01((sceneProgress - end) / remainingInput);
  return {
    remappedProgress: clamp01(lerp(slowEndValue, 1, easeOutCubic(catchupT))),
    isSlowMoActive: false,
  };
}

/**
 * Computes deterministic 3px high-frequency damped camera shake for 120ms upon pass/shot impact
 * plus a crisp white flash alpha when a shot hits the net.
 */
export function computeImpactShakeAndFlash(
  events: TacticalEvent[],
  localTimeMs: number,
  sceneDurationMs: number,
  enableShake = true
): { shakeOffsetPx: { x: number; y: number }; goalFlashAlpha: number } {
  let shakeX = 0;
  let shakeY = 0;
  let goalFlashAlpha = 0;

  const shakeDurationMs = 120;
  const flashDurationMs = 220;

  for (const ev of events) {
    if (ev.type !== 'pass' && ev.type !== 'shot') continue;

    // 1. Kick impact at startRatio
    const kickTimeMs = ev.startRatio * sceneDurationMs;
    const kickElapsed = localTimeMs - kickTimeMs;
    if (enableShake && kickElapsed >= 0 && kickElapsed <= shakeDurationMs) {
      const decay = 1 - kickElapsed / shakeDurationMs;
      const amp = (ev.type === 'shot' ? 3.5 : 2.6) * decay;
      shakeX += Math.sin(kickElapsed * 0.65) * amp;
      shakeY += Math.cos(kickElapsed * 0.82) * amp;
    }

    // 2. Goal net impact at endRatio for shots
    if (ev.type === 'shot') {
      const hitTimeMs = ev.endRatio * sceneDurationMs;
      const hitElapsed = localTimeMs - hitTimeMs;
      if (hitElapsed >= 0 && hitElapsed <= shakeDurationMs && enableShake) {
        const decay = 1 - hitElapsed / shakeDurationMs;
        shakeX += Math.cos(hitElapsed * 0.75) * 3.8 * decay;
        shakeY += Math.sin(hitElapsed * 0.9) * 3.8 * decay;
      }
      if (hitElapsed >= 0 && hitElapsed <= flashDurationMs) {
        const flashDecay = 1 - hitElapsed / flashDurationMs;
        goalFlashAlpha = Math.max(goalFlashAlpha, 0.34 * flashDecay * flashDecay);
      }
    }
  }

  return {
    shakeOffsetPx: {
      x: Number(shakeX.toFixed(2)),
      y: Number(shakeY.toFixed(2)),
    },
    goalFlashAlpha: Number(goalFlashAlpha.toFixed(3)),
  };
}

/**
 * 2.9 1st-Person POV Drop, Ball-Tracking Zoom & Micro Impact Camera Shake:
 * Evaluates deterministic camera choreography for a scene at `localTimeMs`.
 */
export function computeCinematicCameraRig(
  baseCamera: Camera3D,
  config: CameraRigConfig | undefined,
  players: PlayerToken[],
  events: TacticalEvent[],
  localTimeMs: number,
  sceneDurationMs: number
): EvaluatedCameraRig {
  const rawProgress = clamp01(localTimeMs / Math.max(1, sceneDurationMs));
  const { remappedProgress, isSlowMoActive } = computeSlowMoProgress(rawProgress, config);
  const { shakeOffsetPx, goalFlashAlpha } = computeImpactShakeAndFlash(
    events,
    localTimeMs,
    sceneDurationMs,
    config?.enableImpactShake ?? true
  );

  let camera: Camera3D = {
    ...baseCamera,
    panX: baseCamera.panX + shakeOffsetPx.x,
    panY: baseCamera.panY + shakeOffsetPx.y,
  };
  let extrusionBoost = 0;

  if (!config || config.mode === 'standard') {
    return {
      camera,
      extrusionBoost,
      slowMoRemappedProgress: remappedProgress,
      isSlowMoActive,
      shakeOffsetPx,
      goalFlashAlpha,
    };
  }

  // 1st-Person POV Drop ("pov-drop"): drops camera behind the selected player's shoulder for 1.5-2.5s
  if (config.mode === 'pov-drop') {
    const startR = config.povStartRatio ?? 0.18;
    const endR = config.povEndRatio ?? 0.75;
    if (rawProgress >= startR && rawProgress <= endR) {
      const span = Math.max(0.05, endR - startR);
      const localP = (rawProgress - startR) / span;
      // Smooth enter / hold / return envelope
      const env =
        localP < 0.24
          ? easeInOutSine(localP / 0.24)
          : localP > 0.76
          ? easeInOutSine((1 - localP) / 0.24)
          : 1;

      const targetPlayer =
        players.find((p) => p.id === config.povTargetPlayerId) ??
        players.find((p) => p.highlight) ??
        players[0];

      if (targetPlayer) {
        const st = pitchNormalizedToStage(targetPlayer.x, targetPlayer.y);
        camera = {
          ...camera,
          rotateXDeg: lerp(baseCamera.rotateXDeg, 62, env),
          rotateZDeg: lerp(baseCamera.rotateZDeg, (0.5 - targetPlayer.x) * 24, env),
          zoom: lerp(baseCamera.zoom, config.zoomLevel ?? 1.32, env),
          pivotX: lerp(baseCamera.pivotX, st.x, env),
          pivotY: lerp(baseCamera.pivotY, st.y, env),
        };
        extrusionBoost = env;
      }
    }
  }

  // Ball-Tracking & Slow-Mo Zoom ("ball-tracking"): smoothly tracks the ball at 1.25x-1.35x zoom
  if (config.mode === 'ball-tracking') {
    const ballNorm = resolveActiveBallPositionNorm(events, remappedProgress, players);
    const ballStage = pitchNormalizedToStage(ballNorm.x, ballNorm.y);
    const trackEnv = Math.sin(rawProgress * Math.PI);
    const targetZoom = config.zoomLevel ?? 1.3;

    camera = {
      ...camera,
      zoom: lerp(baseCamera.zoom, targetZoom, trackEnv),
      pivotX: lerp(baseCamera.pivotX, ballStage.x, 0.75 * trackEnv),
      pivotY: lerp(baseCamera.pivotY, ballStage.y, 0.75 * trackEnv),
    };
  }

  return {
    camera,
    extrusionBoost,
    slowMoRemappedProgress: remappedProgress,
    isSlowMoActive,
    shakeOffsetPx,
    goalFlashAlpha,
  };
}
