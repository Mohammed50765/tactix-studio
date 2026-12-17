import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Film,
  Footprints,
  Play,
  Pause,
  RotateCcw,
  Upload,
  Users,
  Zap,
} from 'lucide-react';
import { HumanMotionEngine, HumanMotionEngineStateSnapshot } from '../HumanMotionEngine';
import { UNAVAILABLE_FREE_MOCAP_GAPS } from '../animationLibrary';
import { FOOTBALL_DRILLS } from '../locomotionMath';
import { MAYDAN_PRODUCTION_MODES } from '../modeArchitecture';
import { PERFORMANCE_PRESETS } from '../performanceProfiles';
import { TACTICAL_SCENARIOS } from '../tacticalScenarioCatalog';
import {
  CameraPresetId,
  FootballDrillId,
  PerformanceQualityPreset,
  StadiumPresentationMode,
} from '../types';
import {
  renderSceneGraphOverlayOnCanvas,
  synthesizeDirectorAudioBuffer,
} from '../director/cinematicDirector';
import { runQualityControlAndAutoRepair } from '../director/qualityControl';
import {
  evaluateSceneGraphOverlaysAtTime,
  TacticalSceneGraph,
} from '../director/sceneGraph';
import { AutonomousDirectorPanel } from './AutonomousDirectorPanel';
import type { MaydanProject } from '../../core/project/projectSchema';

async function fetchSingleTtsBuffer(
  text: string,
  language: 'ar' | 'en'
): Promise<AudioBuffer | null> {
  if (!text.trim()) return null;
  try {
    const res = await fetch('/api/maydan/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        script: text,
        language,
        pace: 'natural',
      }),
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as {
      ok?: boolean;
      pcmBase64?: string;
      sampleRate?: number;
    };
    if (!payload.ok || !payload.pcmBase64) return null;

    const binary = atob(payload.pcmBase64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const pcm16 = new Int16Array(bytes.buffer);
    const sampleRate = payload.sampleRate ?? 24000;
    const floatData = new Float32Array(pcm16.length);
    for (let i = 0; i < pcm16.length; i++) {
      floatData[i] = pcm16[i]! / 32768;
    }

    if (typeof OfflineAudioContext !== 'undefined') {
      const offline = new OfflineAudioContext(1, floatData.length, sampleRate);
      const buf = offline.createBuffer(1, floatData.length, sampleRate);
      buf.getChannelData(0).set(floatData);
      return buf;
    }
    const ctx = new AudioContext({ sampleRate });
    const buf = ctx.createBuffer(1, floatData.length, sampleRate);
    buf.getChannelData(0).set(floatData);
    void ctx.close();
    return buf;
  } catch {
    return null;
  }
}

async function fetchDirectorBeatNarrations(
  graph: TacticalSceneGraph
): Promise<Array<{ startSec: number; endSec: number; buffer: AudioBuffer }>> {
  if (typeof OfflineAudioContext === 'undefined' && typeof AudioContext === 'undefined') {
    return [];
  }
  const results = await Promise.all(
    graph.beats.map(async (beat) => {
      const text = (graph.language === 'ar' ? beat.narrationAr : beat.narrationEn).trim();
      if (!text) return null;
      const buffer = await fetchSingleTtsBuffer(text, graph.language);
      if (!buffer) return null;
      return {
        startSec: beat.startSec,
        endSec: beat.endSec,
        buffer,
      };
    })
  );
  return results.filter(
    (item): item is { startSec: number; endSec: number; buffer: AudioBuffer } => item !== null
  );
}

export interface HumanMotionWorkspaceProps {
  initialLang?: 'ar' | 'en';
  onOpenTacticalDiscStudio?: () => void;
  initialSceneGraph?: TacticalSceneGraph | null;
  onInitialSceneGraphLoaded?: () => void;
  initialCanonicalProject?: MaydanProject | null;
  onCanonicalProjectUpdated?: (project: MaydanProject) => void;
  onCanonicalProjectDetached?: () => void;
}

const CAMERA_PRESETS: Array<{ id: CameraPresetId; labelAr: string; labelEn: string }> = [
  { id: 'stadium_aerial', labelAr: 'جوي للملعب', labelEn: 'Aerial' },
  { id: 'stadium_exterior', labelAr: 'خارجي', labelEn: 'Exterior' },
  { id: 'tactical_overview', labelAr: 'تكتيكية', labelEn: 'Tactical' },
  { id: 'broadcast', labelAr: 'البث', labelEn: 'Broadcast' },
  { id: 'touchline', labelAr: 'الخط', labelEn: 'Sideline' },
  { id: 'low_action', labelAr: 'منخفضة', labelEn: 'Low Cam' },
  { id: 'action_closeup', labelAr: 'قريبة', labelEn: 'Close-Up' },
  { id: 'player_track', labelAr: 'تتبّع', labelEn: 'Track' },
  { id: 'three_quarter', labelAr: '3/4', labelEn: '3/4' },
];

const SLOW_MO_SPEEDS = [0.25, 0.5, 1.0, 1.5] as const;

export const HumanMotionWorkspace: React.FC<HumanMotionWorkspaceProps> = ({
  initialLang = 'ar',
  onOpenTacticalDiscStudio,
  initialSceneGraph,
  onInitialSceneGraphLoaded,
  initialCanonicalProject,
  onCanonicalProjectUpdated,
  onCanonicalProjectDetached,
}) => {
  const isEn = initialLang === 'en';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<HumanMotionEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [snapshot, setSnapshot] = useState<HumanMotionEngineStateSnapshot | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [walkHeld, setWalkHeld] = useState(false);
  const [sprintHeld, setSprintHeld] = useState(false);
  const [jockeyHeld, setJockeyHeld] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new HumanMotionEngine(canvas);
    engineRef.current = engine;
    const unsubscribe = engine.subscribe((next) => {
      setSnapshot(next);
    });
    return () => {
      unsubscribe();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!initialSceneGraph || !engine) return;
    let active = true;
    setUploadError(null);

    // loadSceneGraph advances the engine's load generation, so this import
    // safely supersedes the workspace's default single-player bootstrap load.
    void engine.loadSceneGraph(initialSceneGraph).then(() => {
      if (active) onInitialSceneGraphLoaded?.();
    }).catch((cause) => {
      if (!active) return;
      setUploadError(
        cause instanceof Error
          ? cause.message
          : isEn
            ? 'Could not open the canonical project in Human Motion.'
            : 'تعذر فتح المشروع الموحد داخل محرك الحركة البشرية.'
      );
    });

    return () => {
      active = false;
    };
  }, [initialSceneGraph, isEn, onInitialSceneGraphLoaded]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !engineRef.current) return;
    setUploadError(null);
    setIsImporting(true);
    const res = await engineRef.current.importCharacterFile(file);
    setIsImporting(false);
    if (!res.ok) {
      setUploadError(res.error ?? (isEn ? 'Failed to load GLB/glTF.' : 'تعذر تحميل ملف GLB/glTF.'));
    }
  };

  const handleExportVideo = async (
    includeDirectorVoiceover = false
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!engineRef.current || isExporting) {
      return { ok: false, error: isEn ? 'Export already in progress or engine unavailable.' : 'التصدير قيد التشغيل أو المحرك غير جاهز.' };
    }
    setIsExporting(true);
    setExportStatus(isEn ? 'Preparing 3D export...' : 'جاري تجهيز تصدير الفيديو 3D...');
    try {
      let activeGraph = engineRef.current.getActiveSceneGraph();
      let audioBuffer: AudioBuffer | null = null;

      if (activeGraph) {
        setExportStatus(isEn ? 'Running pre-export QC...' : 'فحص الجودة قبل التصدير...');
        const qc = runQualityControlAndAutoRepair(activeGraph, 2);
        if (qc.report.repairsApplied.length > 0) {
          activeGraph = qc.graph;
          await engineRef.current.loadSceneGraph(activeGraph);
        }
        if (!qc.report.passed) {
          const criticalIssues = qc.report.remainingIssues
            .filter((issue) => issue.severity === 'critical')
            .map((issue) => issue.message)
            .slice(0, 3);
          throw new Error(
            isEn
              ? `Pre-export QC blocked the render: ${criticalIssues.join(' ')}`
              : `أوقف فحص ما قبل التصدير إخراج الفيديو لوجود مشكلات حرجة: ${criticalIssues.join(' ')}`
          );
        }
        const beatNarrationTracks = includeDirectorVoiceover
          ? await fetchDirectorBeatNarrations(activeGraph)
          : [];
        audioBuffer = await synthesizeDirectorAudioBuffer({
          graph: activeGraph,
          beatNarrationTracks,
        });
      }

      const graphForRender = activeGraph;
      const result = await engineRef.current.exportProductionVideo({
        durationSec: graphForRender?.durationSec,
        audioBuffer,
        renderOverlay: graphForRender
          ? (ctx, width, height, frameTimeSec) =>
              renderSceneGraphOverlayOnCanvas(ctx, width, height, graphForRender, frameTimeSec)
          : undefined,
        onProgress: (pct, phase) => {
          setExportStatus(`${pct}% · ${phase}`);
        },
      });
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setExportStatus(`${isEn ? 'Saved' : 'تم الحفظ'}: ${result.filename} (${result.width}×${result.height})`);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : isEn ? 'Export failed.' : 'تعذر تصدير الفيديو.';
      setExportStatus(msg);
      return { ok: false, error: msg };
    } finally {
      setIsExporting(false);
    }
  };

  const diag = snapshot?.diagnostics;
  const anim = snapshot?.animation;
  const loc = diag?.locomotion;
  const asset = diag?.asset;
  const ik = diag?.footIK;
  const ball = diag?.ball;
  const scenario = diag?.scenario;
  const actors = diag?.actors ?? [];
  const activeCamera = snapshot?.cameraPreset ?? 'broadcast';
  const presentationMode: StadiumPresentationMode = snapshot?.presentationMode ?? 'cinematic';
  const aspectMode = snapshot?.aspectMode ?? '16:9';
  const isMultiPlayer = scenario?.isMultiPlayer ?? false;
  const activeGraph = snapshot?.activeSceneGraph ?? null;
  const liveOverlayState = activeGraph
    ? evaluateSceneGraphOverlaysAtTime(activeGraph, scenario?.currentTimeSec ?? 0)
    : null;

  const bindDpadDir = (dir: 'forward' | 'backward' | 'left' | 'right') => ({
    onPointerDown: () => engineRef.current?.setVirtualInput({ [dir]: true }),
    onPointerUp: () => engineRef.current?.setVirtualInput({ [dir]: false }),
    onPointerLeave: () => engineRef.current?.setVirtualInput({ [dir]: false }),
    onPointerCancel: () => engineRef.current?.setVirtualInput({ [dir]: false }),
  });

  return (
    <div
      dir={isEn ? 'ltr' : 'rtl'}
      className="w-full min-h-[calc(100vh-52px)] bg-[#090B0E] text-[#F4F5F7] flex flex-col"
    >
      {/* Top Production Mode & Studio Bar */}
      <div className="border-b border-white/[0.08] bg-[#0D1016] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-sm sm:text-base font-black tracking-tight text-[#F5C518]">
            {isEn ? 'HUMAN MOTION & FOOTBALL SIMULATION STUDIO' : 'استوديو الحركة البشرية والمحاكاة الكروية 3D'}
          </h1>
          <p className="text-[11px] text-[#94A3B8]">
            {isEn
              ? 'Babylon.js 3D · 2-Bone Foot IK · CMU Optical Mocap + Quaternius UAL · Multi-Player Scenarios · 9:16 Export'
              : 'Babylon.js 3D · Foot IK ثنائي العظام · CMU Mocap + Quaternius · سيناريوهات جماعية · تصدير 9:16'}
          </p>
        </div>

        {/* 3-Mode Future Architecture Switcher */}
        <div
          aria-label={isEn ? 'MAYDAN Production Modes' : 'أوضاع إنتاج MAYDAN'}
          className="flex flex-wrap items-center gap-1.5"
        >
          {MAYDAN_PRODUCTION_MODES.map((mode) => {
            const isActive = mode.id === 'human-player';
            const isTacticalLink = mode.id === 'tactical-disc';
            return (
              <button
                key={mode.id}
                type="button"
                data-testid={`production-mode-${mode.id}`}
                disabled={!mode.available}
                onClick={() => {
                  if (isTacticalLink && onOpenTacticalDiscStudio) {
                    onOpenTacticalDiscStudio();
                  }
                }}
                title={isEn ? mode.descriptionEn : mode.descriptionAr}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-[#F5C518]/15 border-[#F5C518]/60 text-[#F5C518]'
                    : mode.available
                      ? 'bg-[#12161D] border-white/[0.08] text-[#CBD5E1] hover:border-white/25'
                      : 'bg-[#12161D]/50 border-white/[0.05] text-[#64748B] cursor-not-allowed'
                }`}
              >
                <span>{isEn ? mode.labelEn : mode.labelAr}</span>
                <span className="text-[10px] opacity-80">
                  ({isEn ? mode.statusTagEn : mode.statusTagAr})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split Stage: Dominant 3D Viewport + Focused Controls & Diagnostics */}
      <div className="flex-1 grid grid-cols-1 xl:grid-cols-[1fr_390px] min-h-0">
        {/* 3D Babylon.js Canvas Stage */}
        <div
          data-testid="human-motion-stage"
          data-character-source={asset?.sourceType ?? 'loading'}
          data-is-skinned={String(asset?.skinning?.isSkinned ?? false)}
          data-foot-ik-status={ik?.solverStatus ?? 'no-leg-chains'}
          data-scenario-id={scenario?.activeScenarioId ?? 'single-player-lab'}
          data-actor-count={String(actors.length)}
          data-locomotion-state={loc?.locomotionState ?? 'idle'}
          data-active-clip={anim?.activeClipName ?? ''}
          data-aspect-mode={aspectMode}
          data-camera-preset={activeCamera}
          data-presentation-mode={presentationMode}
          className="relative bg-[#07090D] min-h-[480px] lg:min-h-[640px] overflow-hidden border-b xl:border-b-0 xl:border-l border-white/[0.08] flex flex-col md:flex-row items-center justify-between md:justify-center gap-2 p-2 md:p-0"
        >
          {/* Responsive 16:9 full-bleed or centered 9:16 vertical Reels composition frame */}
          <div
            className={
              aspectMode === '9:16'
                ? 'order-2 md:order-none relative w-[290px] sm:w-[340px] md:w-auto md:h-[calc(100%-225px)] min-h-[340px] aspect-[9/16] max-w-full rounded-xl overflow-hidden border-2 border-[#F5C518]/65 shadow-2xl md:mb-12'
                : 'order-2 md:order-none relative w-full h-[260px] sm:h-[340px] md:h-full'
            }
          >
            <canvas
              ref={canvasRef}
              data-testid="human-motion-canvas"
              className="w-full h-full block outline-none touch-none"
            />

            {/* Synchronized Broadcast Title & Caption Preview (matches exported video burn-in) */}
            {activeGraph && liveOverlayState && (
              <div
                dir={activeGraph.language === 'ar' ? 'rtl' : 'ltr'}
                data-testid="director-live-overlay"
                className="pointer-events-none absolute inset-0 flex flex-col justify-between p-2.5 sm:p-4 md:p-6"
              >
                <div className="flex justify-center pt-1 md:pt-8">
                  {liveOverlayState.topBanner && (
                    <div className="max-w-[92%] bg-[#090B0E]/82 border border-[#F5C518]/70 rounded-xl px-3.5 py-2 text-center shadow-lg">
                      <div className="text-xs sm:text-sm font-black text-[#F5C518]">
                        {activeGraph.language === 'ar'
                          ? liveOverlayState.topBanner.textAr
                          : liveOverlayState.topBanner.textEn}
                      </div>
                      {(activeGraph.language === 'ar'
                        ? liveOverlayState.topBanner.subtextAr
                        : liveOverlayState.topBanner.subtextEn) && (
                        <div className="text-[10px] font-semibold text-[#E2E8F0] mt-0.5">
                          {activeGraph.language === 'ar'
                            ? liveOverlayState.topBanner.subtextAr
                            : liveOverlayState.topBanner.subtextEn}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className={`flex justify-center ${aspectMode === '9:16' ? 'pb-2 md:pb-6' : 'pb-2 md:pb-24'}`}>
                  {liveOverlayState.bottomCaption && (
                    <div className="max-w-[94%] bg-[#090B0E]/85 border-2 border-[#F5C518]/75 rounded-2xl px-3 py-2 sm:px-4 sm:py-2.5 text-center shadow-xl">
                      <div className="text-xs sm:text-sm md:text-base font-black text-[#F5C518]">
                        {activeGraph.language === 'ar'
                          ? liveOverlayState.bottomCaption.textAr
                          : liveOverlayState.bottomCaption.textEn}
                      </div>
                      {(activeGraph.language === 'ar'
                        ? liveOverlayState.bottomCaption.subtextAr
                        : liveOverlayState.bottomCaption.subtextEn) && (
                        <div className="text-[11px] font-medium text-[#E2E8F0] mt-0.5">
                          {activeGraph.language === 'ar'
                            ? liveOverlayState.bottomCaption.subtextAr
                            : liveOverlayState.bottomCaption.subtextEn}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Top Compact HUD Overlay */}
          <div className="order-1 md:order-none w-full md:w-auto md:pointer-events-none md:absolute md:top-3 md:left-3 md:right-3 flex flex-wrap items-start justify-between gap-2">
            <div className="pointer-events-auto bg-[#090B0E]/85 backdrop-blur-md border border-white/[0.1] rounded-lg px-3 py-1.5 text-[11px] flex flex-wrap items-center gap-3">
              <span className="font-bold text-[#F5C518]">
                {isMultiPlayer
                  ? isEn
                    ? scenario?.activeMarkerLabelEn
                    : scenario?.activeMarkerLabelAr
                  : loc
                    ? isEn
                      ? loc.drillStepLabelEn
                      : loc.drillStepLabelAr
                    : isEn
                      ? 'Initializing Babylon.js...'
                      : 'جاري تشغيل محرك Babylon.js...'}
              </span>
              {loc && (
                <span dir="ltr" className="text-[#94A3B8] font-mono">
                  {isMultiPlayer
                    ? `${actors.length} Actors · ${(scenario?.currentTimeSec ?? 0).toFixed(1)}s / ${(scenario?.durationSec ?? 0).toFixed(1)}s`
                    : `${loc.speedMps.toFixed(1)} m/s · ${loc.locomotionState.toUpperCase()}`}
                </span>
              )}
              {ik && (
                <span
                  data-testid="hud-ik-badge"
                  dir="ltr"
                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                    ik.solverStatus === 'active'
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-white/5 text-[#94A3B8]'
                  }`}
                >
                  IK:{ik.solverStatus === 'active' ? 'ON' : 'OFF'} L:{ik.leftFootLocked ? '🔒' : ik.leftFootContact ? '●' : '○'} R:{ik.rightFootLocked ? '🔒' : ik.rightFootContact ? '●' : '○'}
                </span>
              )}
            </div>

            <div className="pointer-events-auto flex flex-wrap items-center gap-1 bg-[#090B0E]/90 border border-white/[0.1] rounded-lg p-1 max-w-full">
              <Camera className="w-3.5 h-3.5 text-[#F5C518] mx-1 shrink-0" />
              {CAMERA_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`camera-preset-${preset.id}`}
                  onClick={() => engineRef.current?.setCameraPreset(preset.id)}
                  className={`px-1.5 py-1 rounded text-[10px] font-bold transition-colors ${
                    activeCamera === preset.id
                      ? 'bg-[#F5C518] text-[#090B0E]'
                      : 'text-[#CBD5E1] hover:bg-white/10'
                  }`}
                >
                  {isEn ? preset.labelEn : preset.labelAr}
                </button>
              ))}
              <div className="w-px h-4 bg-white/15 mx-0.5" />
              <button
                type="button"
                data-testid="presentation-mode-cinematic"
                onClick={() => engineRef.current?.setPresentationMode('cinematic')}
                className={`px-2 py-1 rounded text-[10px] font-bold transition-colors ${
                  presentationMode === 'cinematic'
                    ? 'bg-[#F5C518]/25 border border-[#F5C518]/70 text-[#F5C518]'
                    : 'text-[#94A3B8] hover:bg-white/10'
                }`}
              >
                {isEn ? 'Cinematic' : 'سينمائي'}
              </button>
              <button
                type="button"
                data-testid="presentation-mode-tactical"
                onClick={() => engineRef.current?.setPresentationMode('tactical')}
                className={`px-2 py-1 rounded text-[10px] font-bold transition-colors ${
                  presentationMode === 'tactical'
                    ? 'bg-emerald-500/25 border border-emerald-400/70 text-emerald-300'
                    : 'text-[#94A3B8] hover:bg-white/10'
                }`}
              >
                {isEn ? 'Tactical' : 'تكتيكي'}
              </button>
              <div className="w-px h-4 bg-white/15 mx-0.5" />
              <button
                type="button"
                data-testid="aspect-16-9-btn"
                onClick={() => engineRef.current?.setAspectMode('16:9')}
                className={`px-2 py-1 rounded text-[10px] font-mono font-bold ${
                  aspectMode === '16:9' ? 'bg-[#F5C518] text-[#090B0E]' : 'text-[#94A3B8] hover:bg-white/10'
                }`}
              >
                16:9
              </button>
              <button
                type="button"
                data-testid="aspect-9-16-btn"
                onClick={() => engineRef.current?.setAspectMode('9:16')}
                className={`px-2 py-1 rounded text-[10px] font-mono font-bold ${
                  aspectMode === '9:16' ? 'bg-[#F5C518] text-[#090B0E]' : 'text-[#94A3B8] hover:bg-white/10'
                }`}
              >
                9:16
              </button>
            </div>
          </div>

          {/* Bottom Interactive Action & Production Timeline Bar */}
          <div className="order-3 md:order-none w-full md:w-auto md:pointer-events-none md:absolute md:bottom-3 md:left-3 md:right-3 space-y-2">
            {/* Multi-Player Scenario Timeline & Event Markers */}
            {isMultiPlayer && scenario && (
              <div
                data-testid="scenario-timeline-bar"
                className="pointer-events-auto bg-[#090B0E]/88 backdrop-blur-md border border-white/[0.1] rounded-xl px-3 py-2 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-bold text-[#F5C518] truncate">
                    {isEn ? scenario.titleEn : scenario.titleAr}
                  </span>
                  <span dir="ltr" className="font-mono text-[#CBD5E1]">
                    {scenario.currentTimeSec.toFixed(1)}s / {scenario.durationSec.toFixed(1)}s
                  </span>
                </div>
                <div className="relative h-2 bg-white/10 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#F5C518] transition-all duration-100"
                    style={{ width: `${Math.round(scenario.normalizedProgress * 100)}%` }}
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {scenario.markers.map((m, idx) => (
                    <button
                      key={`${m.timeSec}_${idx}`}
                      type="button"
                      data-testid={`scenario-marker-${idx}`}
                      onClick={() => engineRef.current?.seekScenarioTo(m.timeSec)}
                      className="px-2 py-0.5 rounded bg-[#151B25] hover:bg-[#1E2635] border border-white/[0.08] text-[10px] text-[#CBD5E1]"
                    >
                      {m.timeSec.toFixed(1)}s · {isEn ? m.labelEn : m.labelAr}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-end justify-between gap-2">
              <div className="pointer-events-auto bg-[#090B0E]/88 backdrop-blur-md border border-white/[0.1] rounded-xl px-3 py-2 flex flex-wrap items-center gap-1.5">
                {!isMultiPlayer && (
                  <>
                    <button
                      type="button"
                      data-testid="action-pass-btn"
                      onClick={() => engineRef.current?.triggerAction('pass')}
                      className="px-2.5 py-1.5 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-[#F5C518]/45 text-xs font-bold text-[#F5C518]"
                    >
                      {isEn ? 'Pass (CMU)' : 'تمريرة (CMU)'}
                    </button>
                    <button
                      type="button"
                      data-testid="action-kick-btn"
                      onClick={() => engineRef.current?.triggerAction('kick')}
                      className="px-2.5 py-1.5 rounded-lg bg-[#F5C518] hover:bg-[#eab308] text-[#090B0E] text-xs font-black flex items-center gap-1"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Shoot (Space)' : 'تسديد (Space)'}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="action-receive-btn"
                      onClick={() => engineRef.current?.triggerAction('receive')}
                      className="px-2.5 py-1.5 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/[0.12] text-xs font-bold text-[#F4F5F7]"
                    >
                      {isEn ? 'Trap (E)' : 'استلام (E)'}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  data-testid="action-pause-btn"
                  onClick={() => engineRef.current?.setPaused(!(snapshot?.paused ?? false))}
                  className="px-2.5 py-1.5 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/[0.12] text-xs font-bold text-[#F4F5F7] inline-flex items-center gap-1"
                >
                  {snapshot?.paused ? <Play className="w-3.5 h-3.5 text-[#F5C518]" /> : <Pause className="w-3.5 h-3.5 text-[#F5C518]" />}
                  <span>{snapshot?.paused ? (isEn ? 'Resume' : 'استئناف') : isEn ? 'Pause' : 'إيقاف'}</span>
                </button>
                <button
                  type="button"
                  data-testid="action-reset-btn"
                  onClick={() => engineRef.current?.replayScenario()}
                  className="px-2.5 py-1.5 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/[0.12] text-xs font-bold text-[#CBD5E1] inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Replay' : 'إعادة'}</span>
                </button>

                {/* Slow Motion Presets */}
                <div className="flex items-center gap-0.5 bg-[#0D1117] border border-white/[0.08] rounded-lg p-0.5" dir="ltr">
                  {SLOW_MO_SPEEDS.map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      data-testid={`speed-${spd}x-btn`}
                      onClick={() => engineRef.current?.setTimeScale(spd)}
                      className={`px-1.5 py-1 rounded text-[10px] font-mono font-bold ${
                        Math.abs((snapshot?.timeScale ?? 1) - spd) < 0.05
                          ? 'bg-[#F5C518] text-[#090B0E]'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  data-testid="export-3d-video-btn"
                  disabled={isExporting}
                  onClick={() => void handleExportVideo()}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-xs font-bold text-emerald-300 inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isExporting ? '...' : isEn ? `Export ${aspectMode}` : `تصدير ${aspectMode}`}</span>
                </button>
              </div>

              {exportStatus && (
                <div
                  data-testid="export-3d-status"
                  className="pointer-events-auto bg-[#090B0E]/90 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-[10px] font-mono text-emerald-300"
                >
                  {exportStatus}
                </div>
              )}
            </div>
          </div>

          {/* WebGL Context Lost Banner */}
          {diag?.contextLost && (
            <div className="absolute inset-0 bg-[#090B0E]/90 flex items-center justify-center p-6 text-center">
              <div className="bg-[#12161D] border border-red-500/40 rounded-xl p-5 max-w-md space-y-2">
                <div className="text-sm font-black text-red-400">
                  {isEn ? 'WebGL Context Interrupted' : 'انقطع سياق WebGL مؤقتاً'}
                </div>
                <p className="text-xs text-[#CBD5E1]">
                  {isEn
                    ? 'Waiting for browser GPU context restoration...'
                    : 'بانتظار استعادة المتصفح لسياق الرسوميات الثلاثية...'}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Right Control & Diagnostics Sidebar */}
        <aside className="bg-[#0D1016] p-3.5 space-y-3 overflow-y-auto xl:max-h-[calc(100vh-115px)]">
          {/* 0. Autonomous Football Tactical Film Director (Phases 7-12) */}
          <AutonomousDirectorPanel
            isEn={isEn}
            engineRef={engineRef}
            snapshot={snapshot}
            isExporting={isExporting}
            onExportDirectedVideo={(withVoiceover) => handleExportVideo(withVoiceover)}
            canonicalProject={initialCanonicalProject}
            onCanonicalProjectUpdated={onCanonicalProjectUpdated}
            onCanonicalProjectDetached={onCanonicalProjectDetached}
          />

          {/* 1. Tactical Scenario Engine (Single-Player Lab + 5 Multi-Player Collective Demonstrations) */}
          <section className="bg-[#12161D] border border-white/[0.08] rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-black text-[#F5C518] inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                <span>{isEn ? 'Tactical Scenario Engine' : 'محرك السيناريوهات التكتيكية'}</span>
              </h2>
              <span className="text-[10px] font-mono text-[#94A3B8]">
                {actors.length} {isEn ? 'Players' : 'لاعبين'}
              </span>
            </div>

            <select
              aria-label={isEn ? 'Tactical Scenario' : 'السيناريو التكتيكي'}
              data-testid="scenario-selector"
              value={scenario?.activeScenarioId ?? 'single-player-lab'}
              onChange={(e) => void engineRef.current?.loadScenario(e.target.value)}
              className="w-full bg-[#090B0E] border border-[#F5C518]/40 rounded-lg px-2.5 py-2 text-xs font-bold text-[#F4F5F7] focus:outline-none focus:border-[#F5C518]"
            >
              {TACTICAL_SCENARIOS.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {isEn ? sc.titleEn : sc.titleAr}
                </option>
              ))}
            </select>

            {/* Active Multi-Player Actor Roster + Camera Focus Tracking */}
            {isMultiPlayer && actors.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-[#94A3B8]">
                  <span>{isEn ? 'Track Focus:' : 'تتبّع الكاميرا:'}</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => engineRef.current?.setFocusActor('centroid')}
                      className={`px-1.5 py-0.5 rounded font-bold ${
                        snapshot?.focusActorId === 'centroid'
                          ? 'bg-[#F5C518] text-[#090B0E]'
                          : 'bg-[#191F29] text-[#CBD5E1]'
                      }`}
                    >
                      {isEn ? 'Group' : 'المجموعة'}
                    </button>
                    <button
                      type="button"
                      onClick={() => engineRef.current?.setFocusActor('ball')}
                      className={`px-1.5 py-0.5 rounded font-bold ${
                        snapshot?.focusActorId === 'ball'
                          ? 'bg-[#F5C518] text-[#090B0E]'
                          : 'bg-[#191F29] text-[#CBD5E1]'
                      }`}
                    >
                      {isEn ? 'Ball' : 'الكرة'}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {actors.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      data-testid={`actor-focus-${a.id}`}
                      onClick={() => engineRef.current?.setFocusActor(a.id)}
                      className={`px-2 py-1 rounded-lg border text-[10px] flex flex-col gap-0.5 text-start ${
                        snapshot?.focusActorId === a.id
                          ? 'bg-[#F5C518]/15 border-[#F5C518]/60 text-[#F5C518]'
                          : 'bg-[#090B0E] border-white/[0.06] text-[#CBD5E1]'
                      }`}
                    >
                      <div className="w-full flex items-center justify-between gap-1">
                        <span className="font-bold truncate">
                          <span className={a.team === 'home' ? 'text-[#F5C518]' : 'text-[#E63946]'}>●</span>{' '}
                          {a.label}
                        </span>
                        <span dir="ltr" className="font-mono text-[9px] text-[#94A3B8] shrink-0">
                          {a.speedMps.toFixed(1)}m/s
                        </span>
                      </div>
                      {a.reactionTag && (
                        <span dir="ltr" className="font-mono text-[8.5px] text-[#F5C518]/80 truncate">
                          {a.reactionTag}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Single-Player Movement Drills & D-Pad */}
            {!isMultiPlayer && (
              <div className="space-y-2.5 pt-1 border-t border-white/[0.06]">
                <select
                  aria-label={isEn ? 'Football Drill' : 'التمرين الكروي'}
                  data-testid="drill-selector"
                  value={loc?.activeDrillId ?? 'free-roam'}
                  onChange={(e) => engineRef.current?.setDrill(e.target.value as FootballDrillId)}
                  className="w-full bg-[#090B0E] border border-white/[0.12] rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-[#F4F5F7] focus:outline-none focus:border-[#F5C518]"
                >
                  {FOOTBALL_DRILLS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {isEn ? d.labelEn : d.labelAr}
                    </option>
                  ))}
                </select>

                <div className="flex items-center justify-between gap-2.5">
                  <div className="grid grid-cols-3 gap-1 w-24" dir="ltr">
                    <div />
                    <button
                      type="button"
                      aria-label="Move Forward"
                      {...bindDpadDir('forward')}
                      className="h-7 rounded bg-[#191F29] hover:bg-[#262F3F] border border-white/[0.1] flex items-center justify-center"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <div />
                    <button
                      type="button"
                      aria-label="Move Left"
                      {...bindDpadDir('left')}
                      className="h-7 rounded bg-[#191F29] hover:bg-[#262F3F] border border-white/[0.1] flex items-center justify-center"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Move Backward"
                      {...bindDpadDir('backward')}
                      className="h-7 rounded bg-[#191F29] hover:bg-[#262F3F] border border-white/[0.1] flex items-center justify-center"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Move Right"
                      {...bindDpadDir('right')}
                      className="h-7 rounded bg-[#191F29] hover:bg-[#262F3F] border border-white/[0.1] flex items-center justify-center"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex-1 space-y-1">
                    <button
                      type="button"
                      data-testid="toggle-walk-btn"
                      onClick={() => {
                        const next = !walkHeld;
                        setWalkHeld(next);
                        if (next) {
                          setSprintHeld(false);
                          setJockeyHeld(false);
                        }
                        engineRef.current?.setVirtualInput({ walk: next, sprint: false, jockey: false });
                      }}
                      className={`w-full px-2 py-1 rounded-lg text-[10px] font-bold border ${
                        walkHeld
                          ? 'bg-[#F5C518] text-[#090B0E] border-[#F5C518]'
                          : 'bg-[#191F29] text-[#CBD5E1] border-white/[0.1]'
                      }`}
                    >
                      {isEn ? 'Walk Pace (Alt)' : 'مشي طبيعي (Alt)'}
                    </button>
                    <button
                      type="button"
                      data-testid="toggle-sprint-btn"
                      onClick={() => {
                        const next = !sprintHeld;
                        setSprintHeld(next);
                        if (next) {
                          setWalkHeld(false);
                          setJockeyHeld(false);
                        }
                        engineRef.current?.setVirtualInput({ sprint: next, walk: false, jockey: false });
                      }}
                      className={`w-full px-2 py-1 rounded-lg text-[10px] font-bold border ${
                        sprintHeld
                          ? 'bg-[#F5C518] text-[#090B0E] border-[#F5C518]'
                          : 'bg-[#191F29] text-[#CBD5E1] border-white/[0.1]'
                      }`}
                    >
                      {isEn ? 'Sprint Lock (Shift)' : 'انطلاق سريع (Shift)'}
                    </button>
                    <button
                      type="button"
                      data-testid="toggle-jockey-btn"
                      onClick={() => {
                        const next = !jockeyHeld;
                        setJockeyHeld(next);
                        if (next) {
                          setWalkHeld(false);
                          setSprintHeld(false);
                        }
                        engineRef.current?.setVirtualInput({ jockey: next, walk: false, sprint: false });
                      }}
                      className={`w-full px-2 py-1 rounded-lg text-[10px] font-bold border ${
                        jockeyHeld
                          ? 'bg-[#F5C518] text-[#090B0E] border-[#F5C518]'
                          : 'bg-[#191F29] text-[#CBD5E1] border-white/[0.1]'
                      }`}
                    >
                      {isEn ? 'Defensive Jockey (C)' : 'تغطية دفاعية (C)'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 2. Runtime Two-Bone Foot IK & Ball Interaction Diagnostics */}
          <section className="bg-[#12161D] border border-white/[0.08] rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-black text-[#F5C518] inline-flex items-center gap-1.5">
                <Footprints className="w-3.5 h-3.5" />
                <span>{isEn ? '2-Bone Foot IK & Ball Sync' : 'Foot IK ثنائي العظام ومزامنة الكرة'}</span>
              </h2>
              <button
                type="button"
                data-testid="toggle-foot-ik-btn"
                onClick={() => engineRef.current?.setFootIkEnabled(!(snapshot?.footIkEnabled ?? true))}
                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                  snapshot?.footIkEnabled
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                    : 'bg-[#191F29] border-white/[0.1] text-[#94A3B8]'
                }`}
              >
                {snapshot?.footIkEnabled ? 'IK: ON' : 'IK: OFF'}
              </button>
            </div>

            {ik && (
              <div
                data-testid="foot-ik-diagnostics"
                data-ik-status={ik.solverStatus}
                dir="ltr"
                className="grid grid-cols-2 gap-1.5 text-[10px] font-mono bg-[#090B0E] border border-white/[0.06] rounded-lg p-2"
              >
                <div>
                  <span className="text-[#94A3B8]">Left Foot: </span>
                  <span className={ik.solverStatus === 'disabled' ? 'text-[#64748B]' : ik.leftFootLocked ? 'text-emerald-400 font-bold' : ik.leftFootContact ? 'text-[#F5C518]' : 'text-[#CBD5E1]'}>
                    {ik.solverStatus === 'disabled' ? 'OFF' : ik.leftFootLocked ? 'LOCKED' : ik.leftFootContact ? 'CONTACT' : `${ik.leftFootHeightM.toFixed(2)}m`}
                  </span>
                </div>
                <div>
                  <span className="text-[#94A3B8]">Right Foot: </span>
                  <span className={ik.solverStatus === 'disabled' ? 'text-[#64748B]' : ik.rightFootLocked ? 'text-emerald-400 font-bold' : ik.rightFootContact ? 'text-[#F5C518]' : 'text-[#CBD5E1]'}>
                    {ik.solverStatus === 'disabled' ? 'OFF' : ik.rightFootLocked ? 'LOCKED' : ik.rightFootContact ? 'CONTACT' : `${ik.rightFootHeightM.toFixed(2)}m`}
                  </span>
                </div>
                <div className="text-[#94A3B8]">
                  Pelvis Δ: <span className="text-[#F4F5F7]">{ik.pelvisOffsetM.toFixed(3)}m</span>
                </div>
                <div className="text-[#94A3B8]">
                  Errors: <span className={ik.solverErrorCount > 0 ? 'text-red-400' : 'text-emerald-400'}>{ik.solverErrorCount}</span>
                </div>
              </div>
            )}

            {ball && (
              <div
                data-testid="ball-sync-diagnostics"
                dir="ltr"
                className="text-[10px] font-mono bg-[#090B0E] border border-white/[0.06] rounded-lg px-2 py-1.5 text-[#CBD5E1] flex items-center justify-between gap-2"
              >
                <span className="truncate">{ball.lastEventLabel}</span>
                <span className="text-[#F5C518] shrink-0">
                  {ball.possessionState.toUpperCase()}
                </span>
              </div>
            )}
          </section>

          {/* 3. Character Asset System & GLB/glTF Importer */}
          <section className="bg-[#12161D] border border-white/[0.08] rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-black text-[#F5C518]">
                {isEn ? 'Character Rig & GLB/glTF' : 'الشخصية البشرية واستيراد GLB'}
              </h2>
              <span data-testid="character-source-badge" className="text-[10px] font-mono text-[#94A3B8]">
                {asset?.sourceType === 'skinned-humanoid'
                  ? 'Skinned + CMU/UAL'
                  : asset?.sourceType === 'glb-import'
                    ? 'GLB/glTF'
                    : 'Procedural Fallback'}
              </span>
            </div>

            <div className="text-[11px] font-bold text-[#F4F5F7] truncate">
              {asset?.name ?? (isEn ? 'Loading Skinned Athlete...' : 'جاري تحميل الشخصية...')}
            </div>
            <div className="text-[10px] text-[#94A3B8] flex flex-wrap gap-x-2.5 gap-y-0.5">
              <span>{isEn ? 'Bones' : 'العظام'}: {asset?.boneCount ?? 0}</span>
              <span>{isEn ? 'Clips' : 'الحركات'}: {asset?.animationClipNames.length ?? 0}</span>
              <span className={asset?.skinning?.isSkinned ? 'text-emerald-400 font-bold' : 'text-amber-300'}>
                {asset?.skinning?.isSkinned ? 'GPU Skinned' : 'Rigid Fallback'}
              </span>
            </div>

            {asset?.retargeting && asset.retargeting.status !== 'not-needed' && (
              <div
                data-testid="retargeting-summary"
                dir="ltr"
                className="bg-[#090B0E] border border-white/[0.06] rounded-lg px-2 py-1.5 text-[10px] text-[#94A3B8]"
              >
                <div className="flex justify-between font-bold text-[#F5C518]">
                  <span>AnimatorAvatar + CMU BVH</span>
                  <span>{asset.retargeting.mappedBoneCount} bones · {asset.retargeting.retargetedClipCount} clips</span>
                </div>
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".glb,.gltf"
              data-testid="glb-file-input"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                data-testid="load-skinned-athlete-btn"
                onClick={() => {
                  setUploadError(null);
                  void engineRef.current?.loadDefaultSkinnedRig();
                }}
                className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold ${
                  asset?.sourceType === 'skinned-humanoid'
                    ? 'bg-[#F5C518]/20 border-[#F5C518]/60 text-[#F5C518]'
                    : 'bg-[#191F29] border-white/[0.1] text-[#E2E8F0]'
                }`}
              >
                {isEn ? 'Skinned Rig' : 'اللاعب المكسو'}
              </button>
              <button
                type="button"
                data-testid="upload-glb-btn"
                disabled={isImporting}
                onClick={() => fileInputRef.current?.click()}
                className="px-2 py-1.5 rounded-lg bg-[#F5C518]/15 hover:bg-[#F5C518]/25 border border-[#F5C518]/45 text-[10px] font-bold text-[#F5C518] flex items-center justify-center gap-1"
              >
                <Upload className="w-3 h-3" />
                <span>{isImporting ? '...' : isEn ? 'Import GLB' : 'استيراد GLB'}</span>
              </button>
              <button
                type="button"
                data-testid="reset-procedural-rig-btn"
                onClick={() => {
                  setUploadError(null);
                  engineRef.current?.loadProceduralRig();
                }}
                className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold ${
                  asset?.sourceType === 'procedural-rig'
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                    : 'bg-[#191F29] border-white/[0.1] text-[#E2E8F0]'
                }`}
              >
                {isEn ? 'Fallback Rig' : 'المجسم البديل'}
              </button>
            </div>
            {uploadError && (
              <div
                data-testid="glb-upload-error"
                className="text-[10px] text-red-400 bg-red-950/30 border border-red-500/30 rounded-lg px-2 py-1"
              >
                {uploadError}
              </div>
            )}
          </section>

          {/* 4. Animation Library (CMU Optical Mocap + Quaternius UAL CC0 + Xbot Native) */}
          <section className="bg-[#12161D] border border-white/[0.08] rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-black text-[#F5C518] inline-flex items-center gap-1.5">
                <Film className="w-3.5 h-3.5" />
                <span>{isEn ? 'Animation Library (Mocap + UAL)' : 'مكتبة الحركات (Mocap + UAL)'}</span>
              </h2>
              <button
                type="button"
                onClick={() => engineRef.current?.setAutoLocomotionMode()}
                className="text-[10px] font-bold text-[#94A3B8] hover:text-[#F5C518]"
              >
                {isEn ? 'Auto Blend' : 'دمج تلقائي'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 max-h-36 overflow-y-auto pr-0.5" dir="ltr">
              {(anim?.clips ?? []).map((clip) => {
                const isSelected = anim?.activeClipName === clip.name;
                const originBadge =
                  clip.originType === 'optical-mocap'
                    ? 'MOCAP'
                    : clip.originType === 'procedural'
                      ? 'PROC'
                      : 'UAL';
                return (
                  <button
                    key={clip.name}
                    type="button"
                    data-testid={`clip-btn-${clip.name}`}
                    title={`${clip.sourceLabel ?? 'Rig'} · ${clip.originType ?? 'authored'} · ${clip.rootMotionMode ?? 'in-place'} · ${clip.durationSec}s`}
                    onClick={() => engineRef.current?.playClip(clip.name)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border text-left truncate flex items-center justify-between gap-1 ${
                      isSelected
                        ? 'bg-[#F5C518]/15 border-[#F5C518]/60 text-[#F5C518]'
                        : 'bg-[#090B0E]/70 border-white/[0.08] text-[#CBD5E1] hover:border-white/25'
                    }`}
                  >
                    <span className="truncate">{clip.name}</span>
                    <span
                      className={`text-[8px] font-mono px-1 rounded shrink-0 ${
                        originBadge === 'MOCAP'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : originBadge === 'PROC'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-white/10 text-[#94A3B8]'
                      }`}
                    >
                      {originBadge}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="text-[9px] text-[#64748B]">
              {isEn
                ? `Verified gaps (${UNAVAILABLE_FREE_MOCAP_GAPS.length}): Heading, Sliding Tackle, Outside-Foot Curler not in free CMU/CC0 packs.`
                : `فجوات موثقة (${UNAVAILABLE_FREE_MOCAP_GAPS.length}): الضرب بالرأس والتدخل الزاحف غير متوفرة في حزم CMU/CC0 المجانية.`}
            </div>
          </section>

          {/* 5. Android Performance Profile & Engine Diagnostics */}
          <section
            data-testid="human-motion-diagnostics"
            className="bg-[#12161D] border border-white/[0.08] rounded-xl p-3 space-y-2"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-black text-[#F5C518] inline-flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5" />
                <span>{isEn ? 'Performance & Diagnostics' : 'الأداء والتشخيص'}</span>
              </h2>
              <span className="text-[10px] font-mono text-[#94A3B8]">
                {diag?.engineBackend ?? '—'}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {(['high', 'balanced', 'android-mobile'] as PerformanceQualityPreset[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  data-testid={`perf-preset-${p}`}
                  title={PERFORMANCE_PRESETS[p].note}
                  onClick={() => engineRef.current?.setPerformancePreset(p)}
                  className={`px-1.5 py-1 rounded-lg text-[9px] font-bold border ${
                    snapshot?.performancePreset === p
                      ? 'bg-[#F5C518] text-[#090B0E] border-[#F5C518]'
                      : 'bg-[#090B0E] text-[#CBD5E1] border-white/[0.08]'
                  }`}
                >
                  {p === 'high'
                    ? isEn
                      ? 'High'
                      : 'عالية'
                    : p === 'balanced'
                      ? isEn
                        ? 'Balanced'
                        : 'متوازن'
                      : isEn
                        ? 'Android'
                        : 'أندرويد'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="bg-[#090B0E] border border-white/[0.06] rounded-lg py-1 px-1.5">
                <div className="text-[9px] text-[#94A3B8]">FPS</div>
                <div className="text-xs font-black font-mono text-[#F4F5F7]">{diag?.fps ?? 0}</div>
              </div>
              <div className="bg-[#090B0E] border border-white/[0.06] rounded-lg py-1 px-1.5">
                <div className="text-[9px] text-[#94A3B8]">{isEn ? 'Frame' : 'الإطار'}</div>
                <div className="text-xs font-black font-mono text-[#F4F5F7]">
                  {(diag?.frameTimeMs ?? 0).toFixed(1)}ms
                </div>
              </div>
              <div className="bg-[#090B0E] border border-white/[0.06] rounded-lg py-1 px-1.5">
                <div className="text-[9px] text-[#94A3B8]">{isEn ? 'Verts' : 'النقاط'}</div>
                <div className="text-xs font-black font-mono text-[#F4F5F7]">
                  {diag?.totalVertices ?? 0}
                </div>
              </div>
            </div>

            <div
              dir="ltr"
              className="bg-[#090B0E] border border-white/[0.06] rounded-lg p-2 max-h-24 overflow-y-auto space-y-0.5 text-[9px] font-mono"
            >
              {(diag?.events ?? []).slice(0, 6).map((ev) => (
                <div
                  key={ev.id}
                  className={
                    ev.level === 'error'
                      ? 'text-red-400'
                      : ev.level === 'warn'
                        ? 'text-amber-300'
                        : 'text-[#94A3B8]'
                  }
                >
                  [{ev.source}] {ev.message}
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
};

export default HumanMotionWorkspace;
