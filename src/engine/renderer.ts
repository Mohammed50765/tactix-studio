import { CANVAS_HEIGHT, CANVAS_WIDTH, pitchNormalizedToStage } from '../schema/defaults';
import {
  type PlayerToken,
  type ReelProject,
  type ReelScene,
  getTotalDurationMs,
} from '../schema/projectSchema';
import { type RenderCaches, ensureCachesForTheme } from './caches';
import { computeCinematicCameraRig } from './cameraRig';
import { drawPlayerTokens, drawTacticalEvents } from './drawEntities';
import { drawFreezeFrameBackdrop } from './drawFreezeFrame';
import {
  drawChecklistOverlay,
  drawIgSafeZoneGhost,
  drawOutroOverlay,
  drawPauseGuessOverlay,
  drawSceneHeader,
  drawVsOverlay,
  drawWatermark,
  drawWrongRightOverlay,
} from './drawOverlays';
import { drawFormationBands, drawPitch } from './drawPitch';
import {
  clamp01,
  easeInOutSine,
  easeMorphCubic,
  easeOutQuad,
  easeReturn2D,
  easeTiltBack,
  lerp,
} from './easing';
import { type Camera3D, DEFAULT_CAMERA_2D, computeIntroCamera } from './projection3d';
import type { BrandTheme } from './themes';
import { drawElasticTethers } from './vfx/elasticTether';
import { drawFogOfWar } from './vfx/fogOfWar';
import { drawGhostTrails } from './vfx/ghostTrail';
import { drawKineticCaptions, resolveCaptionSyncState } from './vfx/kineticCaptions';
import { drawLaserLanes } from './vfx/laserLanes';
import { drawOpenSpaceZones } from './vfx/openSpaceZone';
import { drawMorphedPitchOverlay } from './vfx/pitchMorph';
import {
  drawDebateTrapOverlay,
  drawHiddenDetailRewatchHook,
  drawSeamlessLoopBridgeCue,
  drawSeriesBadgeAndTopProgressBar,
} from './vfx/retentionLayer';
import { drawScanRadars } from './vfx/scanRadar';
import { drawSplitScreenScene } from './vfx/splitScreenRenderer';
import { drawThreatMeterHud } from './vfx/threatMeter';

export type AnyCanvasContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface CaptionRenderSync {
  isPlaying?: boolean;
  isExporting?: boolean;
  liveAudioElapsedMs?: number | null;
  liveAudioDurationMs?: number | null;
  isAudioBuffering?: boolean;
  /** Exact trimmed audio duration (ms) per sceneId, injected during offline MP4/MediaRecorder export. */
  exportedAudioDurationsMs?: Record<string, number>;
}

export interface RenderAssets {
  freezeImages?: Record<string, HTMLImageElement | ImageBitmap>;
  showSafeZone?: boolean;
  showProfileSquareCrop?: boolean;
  selectedPlayerId?: string;
  captionSync?: CaptionRenderSync;
}

export interface ResolvedSceneAtTime {
  sceneIndex: number;
  scene: ReelScene;
  prevScene: ReelScene | null;
  firstScene: ReelScene;
  localTimeMs: number;
  sceneStartMs: number;
  totalDurationMs: number;
}

export function resolveSceneAtTime(
  project: ReelProject,
  timeMs: number
): ResolvedSceneAtTime {
  const totalDurationMs = Math.max(1, getTotalDurationMs(project));
  const clamped = Math.min(Math.max(0, timeMs), totalDurationMs);
  const firstScene = project.scenes[0]!;

  let cursor = 0;
  for (let i = 0; i < project.scenes.length; i++) {
    const scene = project.scenes[i]!;
    const end = cursor + scene.durationMs;
    if (clamped < end || i === project.scenes.length - 1) {
      return {
        sceneIndex: i,
        scene,
        prevScene: i > 0 ? project.scenes[i - 1]! : null,
        firstScene,
        localTimeMs: Math.min(scene.durationMs, Math.max(0, clamped - cursor)),
        sceneStartMs: cursor,
        totalDurationMs,
      };
    }
    cursor = end;
  }

  return {
    sceneIndex: 0,
    scene: firstScene,
    prevScene: null,
    firstScene,
    localTimeMs: 0,
    sceneStartMs: 0,
    totalDurationMs,
  };
}

/**
 * Interpolates player tokens smoothly between two scenes over 600ms (EaseInOutCubic)
 * to create the signature persistent morphing pitch with zero abrupt cuts.
 */
export function morphPlayers(
  fromPlayers: PlayerToken[],
  toPlayers: PlayerToken[],
  t: number
): PlayerToken[] {
  const eased = easeMorphCubic(clamp01(t));
  if (eased >= 0.999) return toPlayers;
  if (eased <= 0.001 && fromPlayers.length > 0 && fromPlayers.length === toPlayers.length) {
    return toPlayers.map((tp, idx) => {
      const fp = fromPlayers.find((p) => p.id === tp.id) ?? fromPlayers[idx];
      return fp ? { ...tp, x: fp.x, y: fp.y } : tp;
    });
  }

  return toPlayers.map((tp, idx) => {
    const fp = fromPlayers.find((p) => p.id === tp.id) ?? fromPlayers[idx];
    if (!fp) return tp;
    return {
      ...tp,
      x: lerp(fp.x, tp.x, eased),
      y: lerp(fp.y, tp.y, eased),
    };
  });
}

/**
 * Pure deterministic 60fps frame renderer targeting exact 1080x1920 logical coordinates.
 */
export function renderFrame(
  ctx: AnyCanvasContext,
  timeMs: number,
  project: ReelProject,
  theme: BrandTheme,
  cachesInput: RenderCaches | null,
  assets: RenderAssets = {}
): RenderCaches {
  const caches = ensureCachesForTheme(cachesInput, theme);
  const resolved = resolveSceneAtTime(project, timeMs);
  const { scene, prevScene, firstScene, localTimeMs, sceneIndex, totalDurationMs } = resolved;
  const rawSceneProgress = clamp01(localTimeMs / Math.max(1, scene.durationMs));
  const sceneTimeSec = localTimeMs / 1000;
  const globalProgress = clamp01(timeMs / Math.max(1, totalDurationMs));

  ctx.save();
  ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // 1. Pre-cached stage backdrop (BG + 32x32 dot grid + outer radial vignette)
  if (caches.backdropCanvas) {
    ctx.drawImage(caches.backdropCanvas, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  } else {
    ctx.fillStyle = theme.stageBg;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }

  // 2. Persistent player token morphing (600ms EaseInOutCubic across scenes + optional Seamless Loop)
  const morphDurationMs = 600;
  let activePlayers: PlayerToken[] = scene.players;

  if (
    prevScene &&
    sceneIndex > 0 &&
    localTimeMs < morphDurationMs &&
    scene.kind !== 'outro' &&
    prevScene.kind !== 'outro' &&
    prevScene.players.length > 0 &&
    scene.players.length > 0
  ) {
    activePlayers = morphPlayers(prevScene.players, scene.players, localTimeMs / morphDurationMs);
  }

  // 3. Base Camera choreography (3D Intro vs Spotlight Zoom vs Exact 2D)
  let baseCamera: Camera3D = { ...DEFAULT_CAMERA_2D };
  let extrusionFactor = 0;
  let floodlightAlpha = 0;
  let spotlightDimAlpha = 0;
  let spotlightFocalStage: { x: number; y: number } | null = null;

  if (scene.kind === 'intro_3d') {
    const intro = computeIntroCamera(
      localTimeMs,
      scene.durationMs,
      easeTiltBack,
      easeInOutSine,
      easeReturn2D
    );
    baseCamera = intro.camera;
    extrusionFactor = intro.extrusionFactor;
    floodlightAlpha = intro.floodlightAlpha;
  } else {
    const spot = scene.events.find(
      (ev) =>
        ev.type === 'spotlight' &&
        rawSceneProgress >= ev.startRatio &&
        rawSceneProgress <= ev.endRatio
    );
    if (spot && spot.type === 'spotlight') {
      const span = Math.max(0.01, spot.endRatio - spot.startRatio);
      const localP = clamp01((rawSceneProgress - spot.startRatio) / span);
      const env =
        localP < 0.2
          ? easeOutQuad(localP / 0.2)
          : localP > 0.85
          ? easeOutQuad((1 - localP) / 0.15)
          : 1;
      const focalStage = pitchNormalizedToStage(spot.fx, spot.fy);
      const targetZoom = spot.zoom ?? 1.38;
      baseCamera = {
        ...DEFAULT_CAMERA_2D,
        zoom: lerp(1, targetZoom, env),
        pivotX: focalStage.x,
        pivotY: focalStage.y,
      };
      spotlightDimAlpha = 0.72 * env;
      spotlightFocalStage = focalStage;
    }
  }

  // 4. Evaluate Cinematic & Smart Auto-Camera Rig (Smart-Auto easeInOutCubic, POV Drop, Ball-Tracking, Impact Shake)
  const effectiveCameraRig =
    scene.vfx?.cameraRig ??
    (scene.kind === 'tactical' || scene.kind === 'wrong_vs_right'
      ? { mode: 'smart-auto' as const, zoomLevel: 1.38, enableImpactShake: true }
      : undefined);

  const rigState = computeCinematicCameraRig(
    baseCamera,
    effectiveCameraRig,
    activePlayers,
    scene.events,
    localTimeMs,
    scene.durationMs,
    { beatRole: scene.beatRole, kind: scene.kind, vfx: scene.vfx }
  );
  let camera = rigState.camera;
  extrusionFactor = Math.max(extrusionFactor, rigState.extrusionBoost);
  const sceneProgress = rigState.slowMoRemappedProgress;

  // Frame-0 & continuous run-path player motion: smoothly glide players along active run events
  if (scene.kind !== 'outro' && scene.events.length > 0) {
    const activeRuns = scene.events.filter(
      (ev): ev is Extract<typeof ev, { type: 'run' }> =>
        ev.type === 'run' && Boolean(ev.playerId) && sceneProgress >= ev.startRatio
    );
    if (activeRuns.length > 0) {
      activePlayers = activePlayers.map((pl) => {
        const run = activeRuns.find((r) => r.playerId === pl.id);
        if (!run) return pl;
        const span = Math.max(0.01, run.endRatio - run.startRatio);
        const rawT = clamp01((sceneProgress - run.startRatio) / span);
        // Subtle head-start at Frame 0 when startRatio === 0 so players are visibly moving at t = 0.0s
        const t = run.startRatio === 0 ? Math.max(0.08, rawT) : rawT;
        const eased = easeMorphCubic(t);
        return {
          ...pl,
          x: lerp(run.from.x, run.to.x, eased),
          y: lerp(run.from.y, run.to.y, eased),
        };
      });
    }
  }

  // Seamless Infinite Loop: final 600ms of entire Reel morphs cleanly back to 00:00 frame coordinates
  const timeRemainingTotal = totalDurationMs - Math.min(totalDurationMs, Math.max(0, timeMs));
  if (
    project.loopSeamless &&
    timeRemainingTotal <= morphDurationMs &&
    firstScene.players.length > 0 &&
    scene.players.length > 0
  ) {
    const loopT = 1 - timeRemainingTotal / morphDurationMs;
    activePlayers = morphPlayers(activePlayers, firstScene.players, loopT);
    if (firstScene.kind === 'intro_3d') {
      camera = {
        ...DEFAULT_CAMERA_2D,
        zoom: lerp(camera.zoom, 0.72, easeMorphCubic(loopT)),
      };
    }
  }

  // 5. Check Simultaneous Split-Screen Mode ("اللاعب العادي ❌ vs اللاعب الذكي ✅")
  const isSplitScreen =
    scene.mode === 'split-screen' ||
    scene.kind === 'split_screen' ||
    Boolean(scene.splitScreenConfig?.enabled);

  if (isSplitScreen) {
    const splitCfg = scene.splitScreenConfig ?? {
      enabled: true,
      topLabel: 'اللاعب العادي ❌',
      bottomLabel: 'اللاعب الذكي ✅',
      topPlayers: activePlayers,
      bottomPlayers: activePlayers,
      topEvents: scene.events,
      bottomEvents: scene.events,
    };
    drawSplitScreenScene(
      ctx,
      splitCfg,
      activePlayers,
      scene.events,
      project.format,
      sceneProgress,
      scene.durationMs,
      theme,
      caches
    );
  } else {
    // 6. Standard / Freeze-Frame Pitch Backdrop
    const isFreeze = scene.kind === 'freeze_frame' || project.format === 'freeze_frame';
    if (isFreeze) {
      const img =
        scene.freezeImageBlobId && assets.freezeImages
          ? assets.freezeImages[scene.freezeImageBlobId] ?? null
          : null;
      drawFreezeFrameBackdrop(ctx, {
        image: img,
        dimLevel: scene.freezeDim ?? 0.35,
        kenBurns: scene.freezeKenBurns ?? true,
        progress: sceneProgress,
        theme,
      });
    } else {
      const pitchOpacity = scene.kind === 'checklist' ? 0.3 : scene.kind === 'outro' ? 0.25 : 1;
      drawPitch(
        ctx,
        project.format,
        camera,
        theme,
        caches,
        extrusionFactor,
        floodlightAlpha,
        pitchOpacity
      );
      // 2.11 11v11-to-6v6 Pitch Scale Morphing overlay
      drawMorphedPitchOverlay(ctx, scene.vfx?.pitchScaleMorph, sceneProgress, camera, theme);
    }

    // 7. Formation Bands & Under-Player VFX Layers (Open-Space Zones, Elastic Tethers, Laser Lanes)
    for (const ev of scene.events) {
      if (ev.type !== 'formation_bands' || sceneProgress < ev.startRatio) continue;
      const elapsedMs = (sceneProgress - ev.startRatio) * scene.durationMs;
      drawFormationBands(ctx, ev.bands, ev.labels, elapsedMs, camera, theme);
    }

    drawOpenSpaceZones(
      ctx,
      scene.vfx?.openSpaceZones,
      sceneProgress,
      sceneTimeSec,
      camera,
      theme
    );
    drawElasticTethers(
      ctx,
      scene.vfx?.elasticTethers,
      activePlayers,
      sceneProgress,
      sceneTimeSec,
      camera,
      theme
    );
    drawLaserLanes(
      ctx,
      scene.vfx?.laserLanes,
      activePlayers,
      sceneTimeSec,
      camera,
      theme
    );

    // 8. Scene-kind specialized choreography & Tactical Events
    if (scene.kind === 'wrong_vs_right' && scene.wrongRightConfig) {
      const cfg = scene.wrongRightConfig;
      if (sceneProgress < 0.42) {
        const wp = clamp01(sceneProgress / 0.42);
        drawTacticalEvents(
          ctx,
          cfg.wrongEvents,
          wp,
          scene.durationMs * 0.42,
          camera,
          theme,
          theme.danger
        );
        drawGhostTrails(ctx, scene.vfx?.ghostTrails, activePlayers, wp, camera, theme);
        drawPlayerTokens(ctx, activePlayers, camera, theme, extrusionFactor, assets.selectedPlayerId);
        drawWrongRightOverlay(ctx, 'wrong', cfg.wrongLabel, wp, theme);
      } else if (sceneProgress < 0.54) {
        const rp = clamp01((sceneProgress - 0.42) / 0.12);
        drawTacticalEvents(
          ctx,
          cfg.wrongEvents,
          1 - rp,
          scene.durationMs * 0.12,
          camera,
          theme,
          theme.danger
        );
        drawPlayerTokens(ctx, activePlayers, camera, theme, extrusionFactor, assets.selectedPlayerId);
        drawWrongRightOverlay(ctx, 'rewind', cfg.wrongLabel, rp, theme);
      } else {
        const gp = clamp01((sceneProgress - 0.54) / 0.46);
        drawTacticalEvents(ctx, cfg.rightEvents, gp, scene.durationMs * 0.46, camera, theme);
        drawGhostTrails(ctx, scene.vfx?.ghostTrails, activePlayers, gp, camera, theme);
        drawPlayerTokens(ctx, activePlayers, camera, theme, extrusionFactor, assets.selectedPlayerId);
        drawWrongRightOverlay(ctx, 'right', cfg.rightLabel, gp, theme);
      }
    } else {
      const countdownEv = scene.events.find((e) => e.type === 'countdown');
      const isFrozenForCountdown =
        scene.kind === 'pause_guess' &&
        countdownEv &&
        countdownEv.type === 'countdown' &&
        sceneProgress >= countdownEv.startRatio &&
        sceneProgress < countdownEv.endRatio;

      // Also freeze motion during active Debate Trap pause window
      const debateCfg = scene.vfx?.debateTrap;
      const isFrozenForDebate =
        Boolean(debateCfg?.enabled) &&
        sceneTimeSec >= (debateCfg?.triggerAtSec ?? 1.2) &&
        sceneTimeSec <= (debateCfg?.triggerAtSec ?? 1.2) + (debateCfg?.pauseDurationSec ?? 2.5);

      const effectiveProgress =
        isFrozenForCountdown && countdownEv
          ? countdownEv.startRatio
          : isFrozenForDebate && debateCfg
          ? clamp01(((debateCfg.triggerAtSec ?? 1.2) * 1000) / Math.max(1, scene.durationMs))
          : sceneProgress;

      // Fog of War & Blindspot layer
      drawFogOfWar(ctx, scene.vfx?.fogOfWar, activePlayers, sceneTimeSec, camera, theme);

      // Beat 2 (The Mistake) renders glowing Tactical Crimson-Red arrows; Beat 3 (The Fix) uses Champagne-Gold
      const beatTintOverride =
        scene.beatRole === 'mistake'
          ? theme.danger
          : scene.beatRole === 'fix'
          ? theme.accent
          : undefined;
      drawTacticalEvents(
        ctx,
        scene.events,
        effectiveProgress,
        scene.durationMs,
        camera,
        theme,
        beatTintOverride
      );

      // Ghost Feint Trails & Pre-Receive Scan Radars
      drawGhostTrails(
        ctx,
        scene.vfx?.ghostTrails,
        activePlayers,
        effectiveProgress,
        camera,
        theme
      );

      if (scene.kind !== 'outro') {
        drawPlayerTokens(ctx, activePlayers, camera, theme, extrusionFactor, assets.selectedPlayerId);
      }

      drawScanRadars(
        ctx,
        scene.vfx?.scanRadars,
        activePlayers,
        effectiveProgress,
        scene.durationMs,
        camera,
        theme
      );

      // Spotlight outer dim mask
      if (spotlightDimAlpha > 0.02 && spotlightFocalStage) {
        ctx.save();
        const grad = ctx.createRadialGradient(
          spotlightFocalStage.x,
          spotlightFocalStage.y,
          145,
          spotlightFocalStage.x,
          spotlightFocalStage.y,
          420
        );
        grad.addColorStop(0, 'rgba(11, 13, 12, 0)');
        grad.addColorStop(1, `rgba(11, 13, 12, ${spotlightDimAlpha.toFixed(3)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
        ctx.restore();
      }

      // Pause & Guess 3..2..1 countdown or answer reveal
      if (scene.kind === 'pause_guess' && countdownEv && countdownEv.type === 'countdown') {
        if (sceneProgress >= countdownEv.startRatio) {
          const span = Math.max(0.01, countdownEv.endRatio - countdownEv.startRatio);
          const cdProgress = clamp01((sceneProgress - countdownEv.startRatio) / span);
          const revealed = sceneProgress >= countdownEv.endRatio;
          drawPauseGuessOverlay(
            ctx,
            countdownEv.question,
            countdownEv.seconds ?? 3,
            cdProgress,
            countdownEv.answerLabel,
            revealed,
            theme
          );
        }
      }

      // Debate Bait & Pause-and-Guess Trap
      drawDebateTrapOverlay(ctx, scene.vfx?.debateTrap, sceneTimeSec, theme);

      // VS comparison overlay
      if (scene.kind === 'vs_compare' && scene.vsConfig) {
        drawVsOverlay(
          ctx,
          scene.vsConfig.topLabel,
          scene.vsConfig.bottomLabel,
          scene.vsConfig.votePercentTop,
          sceneProgress,
          theme
        );
      }

      // Kinetic Checklist overlay
      if (scene.kind === 'checklist' && scene.checklistItems) {
        drawChecklistOverlay(ctx, scene.checklistItems, localTimeMs, scene.durationMs, theme);
      }
    }
  }

  // 9. Goal-Net White Flash upon shot impact
  if (rigState.goalFlashAlpha > 0.01) {
    ctx.save();
    ctx.fillStyle = `rgba(255, 255, 255, ${rigState.goalFlashAlpha})`;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.restore();
  }

  // 10. Top-Left Live Threat / xG Meter HUD ("نسبة الخطورة")
  if (scene.kind !== 'outro') {
    drawThreatMeterHud(ctx, scene.vfx?.threatMeter, rawSceneProgress, theme);
  }

  // 11. Built-In Auto Kinetic Arabic Captions (y ≈ 72%, strictly locked to actual audioDuration & live playback)
  const showCaptions =
    project.enableKineticCaptions !== false &&
    scene.enableKineticCaptions !== false &&
    scene.kind !== 'outro' &&
    Boolean(scene.narrationText?.trim());
  if (showCaptions) {
    const syncCfg = assets.captionSync;
    const effectiveAudioDurationMs =
      syncCfg?.exportedAudioDurationsMs?.[scene.id] ??
      syncCfg?.liveAudioDurationMs ??
      scene.audioMeta?.durationMs;
    const captionState = resolveCaptionSyncState({
      localTimeMs,
      sceneDurationMs: scene.durationMs,
      audioDurationMs: effectiveAudioDurationMs,
      isPlaying: syncCfg?.isPlaying,
      isExporting: syncCfg?.isExporting,
      liveAudioElapsedMs: syncCfg?.liveAudioElapsedMs,
      isAudioBuffering: syncCfg?.isAudioBuffering,
    });
    drawKineticCaptions(ctx, scene.narrationText, captionState.progress, theme, 0.72, {
      isSpeaking: captionState.isSpeaking,
      isFrozen: captionState.isFrozen,
      mode: captionState.mode,
    });
  }

  // 12. Scene Header / Outro / Watermark
  const hasSeriesBadge = Boolean(project.brand.seriesTag?.replace(/\{\{|\}\}/g, '').trim());
  if (scene.kind === 'outro') {
    drawOutroOverlay(
      ctx,
      scene,
      project.brand,
      localTimeMs,
      theme,
      project.launchPack?.storyTeaser?.viralCommentCTA
    );
  } else {
    drawSceneHeader(ctx, scene, localTimeMs, theme, hasSeriesBadge);
    drawWatermark(ctx, project.brand, theme);
  }

  // 13. Algorithmic Retention Overlays (Series Badge, 4px Top Progress Bar, Hidden Detail Hook, Loop Bridge)
  drawSeriesBadgeAndTopProgressBar(ctx, project, globalProgress, theme);
  drawHiddenDetailRewatchHook(
    ctx,
    project,
    activePlayers,
    timeMs,
    totalDurationMs,
    camera,
    theme
  );
  drawSeamlessLoopBridgeCue(ctx, project, timeMs, totalDurationMs, theme);

  // 14. Optional Instagram Safe-Zone Ghost Guide
  if (assets.showSafeZone || assets.showProfileSquareCrop) {
    drawIgSafeZoneGhost(ctx, Boolean(assets.showProfileSquareCrop));
  }

  ctx.restore();
  return caches;
}
