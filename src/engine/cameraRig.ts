import { pitchNormalizedToStage } from '../schema/defaults';
import type {
  CameraRigConfig,
  PlayerToken,
  ReelScene,
  TacticalEvent,
} from '../schema/projectSchema';
import {
  clamp01,
  computeControlPoint,
  easeInOutCubic,
  easeInOutSine,
  easeOutCubic,
  lerp,
  quadBezierPoint,
} from './easing';
import { type Camera3D, DEFAULT_CAMERA_2D } from './projection3d';

export interface EvaluatedCameraRig {
  camera: Camera3D;
  extrusionBoost: number;
  slowMoRemappedProgress: number;
  isSlowMoActive: boolean;
  shakeOffsetPx: { x: number; y: number };
  goalFlashAlpha: number;
}

export interface SmartCameraKeyframe {
  timeSec: number;
  zoom: number;
  focusNorm: { x: number; y: number };
}

/**
 * Builds deterministic 3–4s Smart Auto-Camera keyframes for any scene beat:
 * - Beat 1 (Hook): Immediate subtle motion from Frame 0 (zoom 1.10 -> 1.02)
 * - Beat 2 (Mistake): Zooms in 1.32x–1.42x onto the tactical error zone / focal player every ~3.5s
 * - Beat 3 (Fix): Pulls back to 1.0x full-pitch view for passing lanes, then zooms 1.28x on decisive pass/shot
 */
export function buildSmartCameraKeyframes(
  scene: Pick<ReelScene, 'beatRole' | 'kind' | 'durationMs' | 'players' | 'events' | 'vfx'>
): SmartCameraKeyframe[] {
  const durSec = Math.max(1.5, scene.durationMs / 1000);
  const hero = scene.players.find((p) => p.highlight) ?? scene.players[0];
  const heroPt = hero ? { x: hero.x, y: hero.y } : { x: 0.5, y: 0.48 };
  const centerPt = { x: 0.5, y: 0.5 };

  // Infer role cleanly even on legacy scenes without explicit beatRole
  const hasDangerCallout = scene.events.some(
    (e) => e.type === 'callout' && e.tone === 'danger'
  );
  const hasDangerZone = Boolean(
    scene.vfx?.openSpaceZones?.some((z) => z.color === 'danger')
  );
  const hasShot = scene.events.some((e) => e.type === 'shot');
  const inferredRole =
    scene.beatRole ??
    (scene.kind === 'intro_3d'
      ? 'hook'
      : scene.kind === 'outro'
      ? 'cta'
      : hasDangerCallout || hasDangerZone || scene.kind === 'wrong_vs_right'
      ? 'mistake'
      : 'fix');

  if (inferredRole === 'cta') {
    return [{ timeSec: 0, zoom: 1.0, focusNorm: centerPt }];
  }

  if (inferredRole === 'hook') {
    return [
      { timeSec: 0, zoom: 1.12, focusNorm: heroPt },
      { timeSec: durSec, zoom: 1.02, focusNorm: centerPt },
    ];
  }

  if (inferredRole === 'mistake') {
    const dangerCallout = scene.events.find(
      (e) => e.type === 'callout' && e.tone === 'danger'
    );
    const errorPt =
      dangerCallout && dangerCallout.type === 'callout'
        ? { x: dangerCallout.x, y: dangerCallout.y }
        : heroPt;
    const altPt = {
      x: clamp01(errorPt.x * 0.65 + heroPt.x * 0.35),
      y: clamp01(Math.min(0.66, errorPt.y + 0.08)),
    };

    // Shift focus every ~3.2s–3.6s inside Beat 2 while zooming 1.32x..1.42x onto the tactical error zone
    const t1 = Math.min(durSec * 0.38, 3.2);
    const t2 = Math.min(durSec * 0.76, 6.6);
    return [
      { timeSec: 0, zoom: 1.04, focusNorm: centerPt },
      { timeSec: t1, zoom: 1.38, focusNorm: errorPt },
      { timeSec: t2, zoom: 1.42, focusNorm: altPt },
      { timeSec: durSec, zoom: 1.18, focusNorm: centerPt },
    ];
  }

  // Beat 3 (The Tactical Fix): Full-pitch 1.0x view for passing lanes, then subtle zoom (1.28x) on decisive pass/shot
  const shotEv = scene.events.find((e) => e.type === 'shot');
  const lastPassEv = [...scene.events].reverse().find((e) => e.type === 'pass');
  const finishPt =
    shotEv && shotEv.type === 'shot'
      ? { x: (shotEv.from.x + shotEv.to.x) * 0.5, y: Math.max(0.16, (shotEv.from.y + shotEv.to.y) * 0.5) }
      : lastPassEv && lastPassEv.type === 'pass'
      ? { x: lastPassEv.to.x, y: lastPassEv.to.y }
      : { x: 0.5, y: 0.24 };

  const shift1 = Math.min(3.6, durSec * 0.3);
  const shift2 = Math.min(7.4, durSec * 0.62);
  const finishTime = Math.min(durSec * 0.88, Math.max(shift2 + 2.5, durSec - 1.4));

  return [
    { timeSec: 0, zoom: 1.0, focusNorm: centerPt },
    { timeSec: shift1, zoom: 1.0, focusNorm: centerPt },
    { timeSec: shift2, zoom: 1.14, focusNorm: heroPt },
    { timeSec: finishTime, zoom: hasShot ? 1.32 : 1.24, focusNorm: finishPt },
    { timeSec: durSec, zoom: hasShot ? 1.28 : 1.16, focusNorm: finishPt },
  ];
}

/**
 * Evaluates smooth easeInOutCubic camera zoom & pan across Smart Camera keyframes.
 */
export function evaluateSmartAutoCamera(
  baseCamera: Camera3D,
  keyframes: SmartCameraKeyframe[],
  localTimeSec: number
): Camera3D {
  if (keyframes.length === 0) return baseCamera;
  if (keyframes.length === 1) {
    const only = keyframes[0]!;
    const st = pitchNormalizedToStage(only.focusNorm.x, only.focusNorm.y);
    return {
      ...baseCamera,
      zoom: only.zoom,
      pivotX: lerp(baseCamera.pivotX, st.x, 0.72),
      pivotY: lerp(baseCamera.pivotY, st.y, 0.72),
    };
  }

  let k0 = keyframes[0]!;
  let k1 = keyframes[keyframes.length - 1]!;

  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i]!;
    const b = keyframes[i + 1]!;
    if (localTimeSec >= a.timeSec && localTimeSec <= b.timeSec) {
      k0 = a;
      k1 = b;
      break;
    }
    if (localTimeSec < a.timeSec) {
      k0 = a;
      k1 = a;
      break;
    }
  }

  const span = Math.max(0.001, k1.timeSec - k0.timeSec);
  const rawT = clamp01((localTimeSec - k0.timeSec) / span);
  const eased = easeInOutCubic(rawT);

  const zoom = lerp(k0.zoom, k1.zoom, eased);
  const fx = lerp(k0.focusNorm.x, k1.focusNorm.x, eased);
  const fy = lerp(k0.focusNorm.y, k1.focusNorm.y, eased);
  const focusStage = pitchNormalizedToStage(fx, fy);

  // Pull pivot smoothly toward focus stage proportional to zoom intensity so edges never drift
  const zoomPull = clamp01((zoom - 1.0) / 0.42);
  const targetPivotX = lerp(DEFAULT_CAMERA_2D.pivotX, focusStage.x, 0.78 * zoomPull);
  const targetPivotY = lerp(DEFAULT_CAMERA_2D.pivotY, focusStage.y, 0.78 * zoomPull);

  return {
    ...baseCamera,
    zoom: baseCamera.zoom === 1 ? zoom : Math.max(baseCamera.zoom, zoom),
    pivotX: lerp(baseCamera.pivotX, targetPivotX, zoomPull),
    pivotY: lerp(baseCamera.pivotY, targetPivotY, zoomPull),
  };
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
 * Cinematic & Smart Auto-Camera Rig:
 * Evaluates deterministic camera choreography (smart-auto easeInOutCubic zoom/pan,
 * 1st-person POV drop, ball-tracking zoom, slow-mo & impact shake) at `localTimeMs`.
 */
export function computeCinematicCameraRig(
  baseCamera: Camera3D,
  config: CameraRigConfig | undefined,
  players: PlayerToken[],
  events: TacticalEvent[],
  localTimeMs: number,
  sceneDurationMs: number,
  sceneContext?: Pick<ReelScene, 'beatRole' | 'kind' | 'vfx'>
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

  // Dynamic Smart Auto-Zoom & Pan ("smart-auto") using easeInOutCubic every 3–4s
  if (config.mode === 'smart-auto') {
    const keyframes = buildSmartCameraKeyframes({
      beatRole: sceneContext?.beatRole,
      kind: sceneContext?.kind ?? 'tactical',
      durationMs: sceneDurationMs,
      players,
      events,
      vfx: sceneContext?.vfx,
    });
    const smartCam = evaluateSmartAutoCamera(camera, keyframes, localTimeMs / 1000);
    camera = {
      ...smartCam,
      panX: smartCam.panX,
      panY: smartCam.panY,
    };
  }

  // 1st-Person POV Drop ("pov-drop"): drops camera behind the selected player's shoulder for 1.5-2.5s
  if (config.mode === 'pov-drop') {
    const startR = config.povStartRatio ?? 0.18;
    const endR = config.povEndRatio ?? 0.75;
    if (rawProgress >= startR && rawProgress <= endR) {
      const span = Math.max(0.05, endR - startR);
      const localP = (rawProgress - startR) / span;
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
