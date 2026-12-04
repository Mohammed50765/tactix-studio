import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpRight,
  Crosshair,
  Maximize2,
  MessageSquare,
  Minimize2,
  MousePointer2,
  Pause,
  Play,
  Radar,
  ScanEye,
  TrendingUp,
} from 'lucide-react';
import { SFX_MIX_GAIN_DB } from '../audio/offlineMixer';
import { buildProjectSfxSchedule, dbToLinear, triggerSfx } from '../audio/sfxSynth';
import { trimAudioBufferSilence } from '../audio/silenceSlicer';
import { decodeAudioBlob } from '../audio/syncEngine';
import { VoicePlaybackController } from '../audio/voicePlaybackController';
import type { RenderCaches } from '../engine/caches';
import { renderFrame, resolveSceneAtTime } from '../engine/renderer';
import { getTheme } from '../engine/themes';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  pitchNormalizedToStage,
  stageToPitchNormalized,
} from '../schema/defaults';
import type { PlayerToken, TacticalEvent } from '../schema/projectSchema';
import { getAudioBlob } from '../store/db';
import { type StageTool, useStudioStore } from '../store/useStudioStore';

const PREVIEW_W = 540;
const PREVIEW_H = 960;

const TOOL_BUTTONS: Array<{ id: StageTool; label: string; icon: React.ReactNode }> = [
  { id: 'select', label: 'تحريك', icon: <MousePointer2 className="h-3.5 w-3.5" /> },
  { id: 'pass', label: 'تمريرة', icon: <ArrowUpRight className="h-3.5 w-3.5" /> },
  { id: 'shot', label: 'تسديدة R2', icon: <Crosshair className="h-3.5 w-3.5" /> },
  { id: 'run', label: 'جري', icon: <TrendingUp className="h-3.5 w-3.5" /> },
  { id: 'vision_cone', label: 'مخروط رؤية', icon: <ScanEye className="h-3.5 w-3.5" /> },
  { id: 'callout', label: 'ملاحظة', icon: <MessageSquare className="h-3.5 w-3.5" /> },
  { id: 'pulse', label: 'نبضة', icon: <Radar className="h-3.5 w-3.5" /> },
];

export const StageCanvas: React.FC = () => {
  const {
    project,
    selectedSceneId,
    setSelectedSceneId,
    selectedPlayerId,
    setSelectedPlayerId,
    activeTool,
    setActiveTool,
    currentTimeMs,
    setCurrentTimeMs,
    isPlaying,
    setIsPlaying,
    togglePlay,
    showSafeZone,
    isFullscreen,
    setIsFullscreen,
    broadcastEqEnabled,
    sfxEnabled,
    freezeImages,
    totalDurationMs,
    commitProject,
    addEventToScene,
    pushToast,
  } = useStudioStore();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const portalRootRef = useRef<HTMLDivElement | null>(null);
  const cachesRef = useRef<RenderCaches | null>(null);
  const playheadRef = useRef<number>(currentTimeMs);
  const lastInternalTimeRef = useRef<number>(currentTimeMs);
  const selectedSceneIdRef = useRef<string>(selectedSceneId);
  const voiceControllerRef = useRef<VoicePlaybackController | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sfxResetSeekRef = useRef<((timeMs: number) => void) | null>(null);
  const dragStateRef = useRef<{
    playerId: string;
    sceneId: string;
    moved: boolean;
    initialSnapshot: typeof project;
  } | null>(null);

  const [pendingStartPoint, setPendingStartPoint] = useState<{ x: number; y: number } | null>(null);
  const [fontsLoaded, setFontsLoaded] = useState(false);

  // Keep selectedSceneIdRef current without tearing down playback effect on scene changes
  useEffect(() => {
    selectedSceneIdRef.current = selectedSceneId;
  }, [selectedSceneId]);

  // Sync ref when user scrubs/seeks externally (and immediately halt old voiceover so exact offset plays)
  useEffect(() => {
    const isExternalSeek = !isPlaying || Math.abs(currentTimeMs - lastInternalTimeRef.current) > 2;
    if (isExternalSeek) {
      playheadRef.current = currentTimeMs;
      lastInternalTimeRef.current = currentTimeMs;
      voiceControllerRef.current?.resetPass();
      sfxResetSeekRef.current?.(currentTimeMs);
    }
  }, [currentTimeMs, isPlaying]);

  // Strictly await document.fonts.ready before initial crisp Arabic canvas render
  useEffect(() => {
    let active = true;
    if (typeof document !== 'undefined' && document.fonts) {
      void document.fonts.ready.then(() => {
        if (active) setFontsLoaded(true);
      });
    } else {
      setFontsLoaded(true);
    }
    return () => {
      active = false;
    };
  }, []);

  // Body scroll lock while Fullscreen Portal is active (never resets state on resize/orientationchange)
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreen, setIsFullscreen]);

  // Draw deterministic frame onto adaptive DPR-capped preview canvas
  const paintAt = useCallback(
    (timeMs: number, playingOverride?: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(PREVIEW_W * dpr);
      const targetH = Math.round(PREVIEW_H * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const scaleX = targetW / CANVAS_WIDTH;
      const scaleY = targetH / CANVAS_HEIGHT;
      ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);

      const activePlaying = playingOverride ?? isPlaying;
      const resolved = resolveSceneAtTime(project, timeMs);
      const audioClock =
        activePlaying && voiceControllerRef.current
          ? voiceControllerRef.current.getActiveAudioClock(resolved.scene, audioCtxRef.current)
          : null;

      const theme = getTheme(project.themeId);
      cachesRef.current = renderFrame(ctx, timeMs, project, theme, cachesRef.current, {
        freezeImages,
        showSafeZone,
        selectedPlayerId,
        captionSync: {
          isPlaying: activePlaying,
          isExporting: false,
          liveAudioElapsedMs: audioClock?.elapsedMs ?? null,
          liveAudioDurationMs: audioClock?.durationMs ?? null,
          isAudioBuffering: audioClock?.isBuffering ?? false,
        },
      });
    },
    [project, freezeImages, showSafeZone, selectedPlayerId, isPlaying]
  );

  // Re-paint whenever project/time/theme/fullscreen/fonts change while paused
  useEffect(() => {
    paintAt(currentTimeMs, isPlaying);
  }, [paintAt, currentTimeMs, fontsLoaded, isFullscreen, isPlaying]);

  // Live 60fps playback + Web Audio SFX + Single-Source Mastered Voiceover controller
  useEffect(() => {
    if (!isPlaying) {
      voiceControllerRef.current?.resetPass();
      return;
    }

    let rafId = 0;
    let lastWall = performance.now();
    let audioCtx: AudioContext | null = null;
    let cancelled = false;

    const voiceController = new VoicePlaybackController();
    voiceControllerRef.current = voiceController;

    const sfxSchedule = sfxEnabled ? buildProjectSfxSchedule(project) : [];
    const computeNextSfxIdx = (timeMs: number): number => {
      const idx = sfxSchedule.findIndex((c) => c.timeSec >= timeMs / 1000);
      return idx === -1 ? sfxSchedule.length : idx;
    };
    let nextSfxIdx = computeNextSfxIdx(playheadRef.current);
    sfxResetSeekRef.current = (seekMs: number) => {
      nextSfxIdx = computeNextSfxIdx(seekMs);
    };

    const AudioCtxCtor =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;

    if (AudioCtxCtor) {
      try {
        audioCtx = new AudioCtxCtor();
        audioCtxRef.current = audioCtx;
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume();
        }
      } catch {
        audioCtx = null;
        audioCtxRef.current = null;
      }
    }

    const ttsBlobIds = new Set(
      project.scenes
        .filter((s) => s.audioMeta?.source === 'tts' && s.audioMeta.audioBlobId)
        .map((s) => s.audioMeta!.audioBlobId)
    );

    const loadAudioBuffer = async (audioBlobId: string): Promise<AudioBuffer | null> => {
      const blob = await getAudioBlob(audioBlobId).catch(() => null);
      if (!blob || cancelled) return null;
      const decoded = await decodeAudioBlob(blob).catch(() => null);
      if (!decoded || cancelled) return null;
      if (ttsBlobIds.has(audioBlobId)) {
        return trimAudioBufferSilence(decoded).buffer;
      }
      return decoded;
    };

    const triggerVoiceForPlayhead = (timeMs: number): void => {
      if (!audioCtx || cancelled) return;
      const resolved = resolveSceneAtTime(project, timeMs);
      const sceneElapsedSec = Math.max(0, resolved.localTimeMs / 1000);
      void voiceController.syncToScene(resolved.scene, sceneElapsedSec, audioCtx, {
        broadcastEqEnabled,
        loadAudioBuffer,
      });
    };

    // Pre-decode all scene clips so scene transitions fire at exact 0ms decode lag
    voiceController.preloadBuffers(project.scenes, loadAudioBuffer);

    // Immediately align voiceover at exact current playhead offset on Play start
    voiceController.resetPass();
    triggerVoiceForPlayhead(playheadRef.current);

    const tick = (now: number): void => {
      if (cancelled) return;
      const dt = Math.min(64, now - lastWall);
      lastWall = now;

      let nextTime = playheadRef.current + dt;
      if (nextTime >= totalDurationMs) {
        if (project.loopSeamless) {
          // Stop any active voiceover and reset scene trigger before wrapping to 0
          voiceController.resetPass();
          nextTime = 0;
          nextSfxIdx = 0;
        } else {
          voiceController.stopAllVoiceovers();
          playheadRef.current = totalDurationMs;
          lastInternalTimeRef.current = totalDurationMs;
          paintAt(totalDurationMs, false);
          setCurrentTimeMs(totalDurationMs);
          setIsPlaying(false);
          return;
        }
      }

      // Sync single-source voiceover to active scene (deduplicated per pass)
      triggerVoiceForPlayhead(nextTime);

      // Trigger procedural Web Audio SFX on exact cue times
      if (audioCtx && sfxEnabled) {
        const nowSec = nextTime / 1000;
        const sfxBgGain = dbToLinear(SFX_MIX_GAIN_DB);
        while (nextSfxIdx < sfxSchedule.length) {
          const cue = sfxSchedule[nextSfxIdx]!;
          if (cue.timeSec <= nowSec) {
            triggerSfx(
              audioCtx,
              audioCtx.destination,
              cue.kind,
              audioCtx.currentTime,
              (cue.gain ?? 1) * sfxBgGain
            );
            nextSfxIdx++;
          } else {
            break;
          }
        }
      }

      playheadRef.current = nextTime;
      paintAt(nextTime, true);

      // Update React playhead ~20Hz to keep DOM scrubber crisp without 60Hz React churn
      if (Math.floor(nextTime / 50) !== Math.floor((nextTime - dt) / 50)) {
        const rounded = Math.round(nextTime);
        lastInternalTimeRef.current = rounded;
        setCurrentTimeMs(rounded);
        const resolved = resolveSceneAtTime(project, nextTime);
        if (resolved.scene.id !== selectedSceneIdRef.current) {
          selectedSceneIdRef.current = resolved.scene.id;
          setSelectedSceneId(resolved.scene.id);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      voiceController.dispose();
      if (voiceControllerRef.current === voiceController) {
        voiceControllerRef.current = null;
      }
      sfxResetSeekRef.current = null;
      if (audioCtxRef.current === audioCtx) {
        audioCtxRef.current = null;
      }
      if (audioCtx) {
        void audioCtx.close().catch(() => undefined);
      }
    };
  }, [
    isPlaying,
    project,
    totalDurationMs,
    sfxEnabled,
    broadcastEqEnabled,
    paintAt,
    setCurrentTimeMs,
    setIsPlaying,
    setSelectedSceneId,
  ]);

  const getLogicalCoords = (e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * CANVAS_WIDTH;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * CANVAS_HEIGHT;
    return { x, y };
  };

  const findHitPlayer = (players: PlayerToken[], stageX: number, stageY: number): PlayerToken | null => {
    for (let i = players.length - 1; i >= 0; i--) {
      const pl = players[i]!;
      const pos = pitchNormalizedToStage(pl.x, pl.y);
      if (Math.hypot(stageX - pos.x, stageY - pos.y) <= 56) {
        return pl;
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const resolved = resolveSceneAtTime(project, currentTimeMs);
    const scene = resolved.scene;
    const stagePt = getLogicalCoords(e);
    const norm = stageToPitchNormalized(stagePt.x, stagePt.y);

    if (activeTool === 'select') {
      const hit = findHitPlayer(scene.players, stagePt.x, stagePt.y);
      if (hit) {
        setSelectedPlayerId(hit.id);
        dragStateRef.current = {
          playerId: hit.id,
          sceneId: scene.id,
          moved: false,
          initialSnapshot: project,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      } else {
        setSelectedPlayerId(undefined);
      }
      return;
    }

    // Two-click trajectory tools (pass / shot / run)
    if (activeTool === 'pass' || activeTool === 'shot' || activeTool === 'run') {
      if (!pendingStartPoint) {
        setPendingStartPoint(norm);
        pushToast('اضغط على نقطة النهاية داخل الملعب لإكمال السهم', 'info');
        return;
      }

      const id = `ev-${Date.now()}`;
      let event: TacticalEvent;
      if (activeTool === 'pass') {
        event = {
          id,
          type: 'pass',
          startRatio: 0.2,
          endRatio: 0.72,
          from: pendingStartPoint,
          to: norm,
          curveOffset: 0.14,
        };
      } else if (activeTool === 'shot') {
        event = {
          id,
          type: 'shot',
          startRatio: 0.45,
          endRatio: 0.92,
          from: pendingStartPoint,
          to: norm,
          curveOffset: 0.18,
          targetCorner: norm.x < 0.5 ? 'top_left' : 'top_right',
        };
      } else {
        event = {
          id,
          type: 'run',
          startRatio: 0.15,
          endRatio: 0.65,
          from: pendingStartPoint,
          to: norm,
        };
      }

      addEventToScene(scene.id, event);
      setPendingStartPoint(null);
      setActiveTool('select');
      pushToast('تمت إضافة الحركة التكتيكية للمشهد', 'success');
      return;
    }

    // Single-click tools (vision_cone, callout, pulse)
    const id = `ev-${Date.now()}`;
    if (activeTool === 'vision_cone') {
      addEventToScene(scene.id, {
        id,
        type: 'vision_cone',
        startRatio: 0.15,
        endRatio: 0.85,
        origin: norm,
        angleDeg: -90,
        spreadDeg: 58,
        length: 0.36,
      });
    } else if (activeTool === 'callout') {
      addEventToScene(scene.id, {
        id,
        type: 'callout',
        startRatio: 0.25,
        endRatio: 0.9,
        x: norm.x,
        y: norm.y,
        text: 'مساحة فاضية!',
        tone: 'accent',
      });
    } else if (activeTool === 'pulse') {
      addEventToScene(scene.id, {
        id,
        type: 'pulse',
        startRatio: 0.1,
        endRatio: 0.95,
        x: norm.x,
        y: norm.y,
      });
    }
    setActiveTool('select');
    pushToast('تمت إضافة العنصر التكتيكي للمشهد', 'success');
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const stagePt = getLogicalCoords(e);
    const norm = stageToPitchNormalized(stagePt.x, stagePt.y);
    drag.moved = true;

    // Update live coordinates without spamming undo stack on every pixel
    commitProject(
      (prev) => ({
        ...prev,
        scenes: prev.scenes.map((s) =>
          s.id === drag.sceneId
            ? {
                ...s,
                players: s.players.map((pl) =>
                  pl.id === drag.playerId
                    ? { ...pl, x: Number(norm.x.toFixed(3)), y: Number(norm.y.toFixed(3)) }
                    : pl
                ),
              }
            : s
        ),
      }),
      false
    );
  };

  const handlePointerUp = (): void => {
    const drag = dragStateRef.current;
    if (!drag) return;
    dragStateRef.current = null;
    if (drag.moved) {
      // Commit a single clean undo snapshot referencing the exact pre-drag state
      commitProject((curr) => ({ ...curr }), true, drag.initialSnapshot);
    }
  };

  const activeTheme = getTheme(project.themeId);

  const stageElement = (
    <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden bg-[#080A09] p-2 sm:p-4">
      {/* Compact Tactical Tool Rail */}
      <div className="mb-2 flex flex-wrap items-center justify-center gap-1 rounded-xl border border-[#242B27] bg-[#121614] p-1">
        {TOOL_BUTTONS.map((tool) => {
          const active = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => {
                setActiveTool(tool.id);
                setPendingStartPoint(null);
              }}
              aria-pressed={active}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'text-[#0B0D0C] font-bold'
                  : 'text-[#B5BDB8] hover:bg-[#1B221E] hover:text-[#F4F7F5]'
              }`}
              style={active ? { backgroundColor: activeTheme.accent } : undefined}
            >
              {tool.icon}
              <span>{tool.label}</span>
            </button>
          );
        })}

        <div className="mx-1 h-5 w-px bg-[#242B27]" aria-hidden="true" />

        <button
          type="button"
          onClick={() => setIsFullscreen(!isFullscreen)}
          aria-label={isFullscreen ? 'إغلاق ملء الشاشة' : 'معاينة بملء الشاشة'}
          title={isFullscreen ? 'خروج من ملء الشاشة (Esc)' : 'معاينة بملء الشاشة'}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#D0D8D3] transition-colors hover:bg-[#1B221E] whitespace-nowrap shrink-0"
        >
          {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">{isFullscreen ? 'تصغير' : 'ملء الشاشة'}</span>
        </button>
      </div>

      {/* 9:16 Interactive Tactical Canvas */}
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center"
        style={{ width: '100%' }}
      >
        <div
          className="relative h-full max-h-full overflow-hidden rounded-xl border border-[#242B27] bg-[#0B0D0C]"
          style={{ aspectRatio: '9 / 16' }}
        >
          <canvas
            ref={canvasRef}
            data-testid="tactix-stage-canvas"
            data-playing={isPlaying ? 'true' : 'false'}
            data-fullscreen={isFullscreen ? 'true' : 'false'}
            data-safezone={showSafeZone ? 'true' : 'false'}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`h-full w-full touch-none select-none ${
              activeTool === 'select' ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
            }`}
          />

          {pendingStartPoint && (
            <div className="pointer-events-none absolute inset-x-3 bottom-3 rounded-lg bg-[#0B0D0C]/90 px-3 py-1.5 text-center text-xs font-medium text-[#C9F73A]">
              اضغط نقطة النهاية لإكمال السهم التكتيكي
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Floating Transport Strip */}
      {isFullscreen && (
        <div className="mt-3 flex items-center gap-3 rounded-xl border border-[#242B27] bg-[#121614] px-4 py-2">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[#0B0D0C]"
            style={{ backgroundColor: activeTheme.accent }}
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <span className="font-mono-tabular text-xs text-[#E4EAE6]">
            {(currentTimeMs / 1000).toFixed(2)}s / {(totalDurationMs / 1000).toFixed(2)}s
          </span>
          <button
            type="button"
            onClick={() => setIsFullscreen(false)}
            className="rounded-lg border border-[#2A332E] px-3 py-1.5 text-xs font-medium text-[#F4F7F5] hover:bg-[#1A211D]"
          >
            إغلاق ملء الشاشة
          </button>
        </div>
      )}
    </div>
  );

  // Fullscreen Preview Portal directly in document.body so ancestor transforms never trap it
  if (isFullscreen && typeof document !== 'undefined') {
    return (
      <>
        <div className="flex flex-1 items-center justify-center bg-[#080A09] text-sm text-[#8A948E]">
          المعاينة مفتوحة في وضع ملء الشاشة
        </div>
        {createPortal(
          <div
            ref={portalRootRef}
            data-testid="fullscreen-portal"
            style={{
              position: 'fixed',
              inset: 0,
              width: '100dvw',
              height: '100dvh',
              maxWidth: 'none',
              maxHeight: 'none',
              zIndex: 9999,
              background: '#0B0D0C',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {stageElement}
          </div>,
          document.body
        )}
      </>
    );
  }

  return stageElement;
};
