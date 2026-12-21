import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  FileAudio,
  Film,
  Footprints,
  Loader2,
  Mic,
  Pause,
  PencilLine,
  Play,
  RotateCcw,
  Upload,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { loadStoredByokKeys } from '../../factory/aiProvider';
import { getAppBuildInfo } from '../../factory/appBuildInfo';
import { HumanMotionEngine, HumanMotionEngineStateSnapshot } from '../HumanMotionEngine';
import { UNAVAILABLE_FREE_MOCAP_GAPS } from '../animationLibrary';
import { PLAYER_WORKBENCH_DRILLS } from '../locomotionMath';
import { IncomingBallKind, MOTION_LAB_ACTIONS, MotionLabActionGroup } from '../motionLabActions';
import { MATCH_FORMAT_PRESETS } from '../matchFormats';
import { PERFORMANCE_PRESETS } from '../performanceProfiles';
import { TACTICAL_SCENARIOS } from '../tacticalScenarioCatalog';
import {
  CameraPresetId,
  FootballDrillId,
  MatchFormatId,
  PerformanceQualityPreset,
  PlayerRole,
  StadiumPresentationMode,
} from '../types';
import {
  renderSceneGraphOverlayOnCanvas,
  synthesizeDirectorAudioBuffer,
} from '../director/cinematicDirector';
import { getCriticalQualityBlockers, runQualityControlAndAutoRepair } from '../director/qualityControl';
import {
  evaluateSceneGraphOverlaysAtTime,
  TacticalSceneGraph,
} from '../director/sceneGraph';
import {
  VIRAL_REEL_EPISODES,
  ViralReelEpisodeId,
} from '../director/viralReelsEpisodes';
import { canStartVideoExport } from '../productionExporter';
import {
  AI_VOICE_OPTIONS,
  AiVoiceName,
  decodeUploadedVoiceoverFile,
  DEFAULT_AI_VOICE_NAME,
  DEFAULT_ARABIC_REEL_VOICE_STYLE_PROMPT,
  extractEpisodeVoiceoverScript,
  generateTtsVoiceoverBuffer,
  resolveExportVoiceoverInput,
  VoiceoverSyncController,
} from '../voiceoverAudio';
import { AutonomousDirectorPanel } from './AutonomousDirectorPanel';

async function fetchDirectorBeatNarrations(
  graph: TacticalSceneGraph,
  voiceName: AiVoiceName
): Promise<Array<{ startSec: number; endSec: number; buffer: AudioBuffer }>> {
  if (typeof OfflineAudioContext === 'undefined' && typeof AudioContext === 'undefined') {
    throw new Error('هذا المتصفح لا يدعم معالجة الصوت اللازمة لدمج التعليق. استخدم Chrome محدّثاً أو ارفع الصوت من جهاز مدعوم.');
  }
  const hasNarrationText = graph.beats.some((beat) =>
    (graph.language === 'ar' ? beat.narrationAr : beat.narrationEn).trim().length > 0
  );
  if (!hasNarrationText) {
    throw new Error('لا يوجد نص تعليق صوتي داخل مشاهد الحلقة. أضف نصاً لكل مشهد ثم أعد التصدير.');
  }
  const geminiApiKey = (loadStoredByokKeys().gemini ?? '').trim();
  const results = await Promise.all(
    graph.beats.map(async (beat) => {
      const text = (graph.language === 'ar' ? beat.narrationAr : beat.narrationEn).trim();
      if (!text) return { track: null, error: null as string | null };
      const res = await generateTtsVoiceoverBuffer({
        script: text,
        language: graph.language,
        voiceName,
        voiceStylePrompt: graph.language === 'ar' ? DEFAULT_ARABIC_REEL_VOICE_STYLE_PROMPT : undefined,
        geminiApiKey,
      });
      if (!res.ok) return { track: null, error: res.error };
      return {
        track: {
          startSec: beat.startSec,
          endSec: beat.endSec,
          buffer: res.buffer,
        },
        error: null,
      };
    })
  );
  const failed = results.filter((result) => result.error !== null);
  if (failed.length > 0) {
    const detail = failed[0]?.error;
    throw new Error(
      graph.language === 'ar'
        ? `تعذر توليد التعليق الصوتي لـ ${failed.length} مقطع. لم نكمل التصدير بصمت. ${detail ?? ''}`.trim()
        : `Voiceover generation failed for ${failed.length} scene(s). Export was stopped rather than silently omitting narration. ${detail ?? ''}`.trim()
    );
  }
  return results.flatMap((result) => result.track ? [result.track] : []);
}

export interface HumanMotionWorkspaceProps {
  initialLang?: 'ar' | 'en';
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
}) => {
  const isEn = initialLang === 'en';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<HumanMotionEngine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const voiceoverUploadRef = useRef<HTMLInputElement | null>(null);
  const voiceoverCtrlRef = useRef<VoiceoverSyncController | null>(null);
  const lastGraphIdRef = useRef<string | null>(null);
  const lastTimelineTimeRef = useRef<number>(0);

  const [snapshot, setSnapshot] = useState<HumanMotionEngineStateSnapshot | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgressPct, setExportProgressPct] = useState(0);
  const [exportFps, setExportFps] = useState<30 | 60>(30);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportedVideo, setExportedVideo] = useState<{
    url: string;
    filename: string;
    mimeType: string;
    formatLabel: 'MP4' | 'WEBM';
    sizeBytes: number;
    durationSec: number;
    fps: 30 | 60;
    audioIncluded: boolean;
    narrationIncluded: boolean;
  } | null>(null);
  const exportedVideoUrlRef = useRef<string | null>(null);
  const [scenariosTab, setScenariosTab] = useState<'reels' | 'formats'>('reels');
  const [, setHasUnappliedDirectorChanges] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [walkHeld, setWalkHeld] = useState(false);
  const [sprintHeld, setSprintHeld] = useState(false);
  const [jockeyHeld, setJockeyHeld] = useState(false);

  // Expressive AI Voiceover state
  const [selectedVoice, setSelectedVoice] = useState<AiVoiceName>(DEFAULT_AI_VOICE_NAME);
  const [voiceoverScript, setVoiceoverScript] = useState('');
  const [showScriptEditor, setShowScriptEditor] = useState(false);
  const [voiceoverBuffer, setVoiceoverBuffer] = useState<AudioBuffer | null>(null);
  const [voiceoverDurationSec, setVoiceoverDurationSec] = useState<number | null>(null);
  const [isGeneratingVoice, setIsGeneratingVoice] = useState(false);
  const [voiceoverError, setVoiceoverError] = useState<string | null>(null);
  const [voiceoverMuted, setVoiceoverMuted] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const voiceCtrl = new VoiceoverSyncController();
    voiceoverCtrlRef.current = voiceCtrl;
    const engine = new HumanMotionEngine(canvas);
    engineRef.current = engine;
    const unsubscribe = engine.subscribe((next) => {
      setSnapshot(next);
    });
    return () => {
      unsubscribe();
      voiceCtrl.dispose();
      voiceoverCtrlRef.current = null;
      if (exportedVideoUrlRef.current) {
        URL.revokeObjectURL(exportedVideoUrlRef.current);
        exportedVideoUrlRef.current = null;
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // A new episode or language must never inherit narration from the previous scene.
  useEffect(() => {
    const g = snapshot?.activeSceneGraph ?? null;
    const nextId = g?.id ?? null;
    const nextGraphKey = nextId ? `${nextId}:${isEn ? 'en' : 'ar'}` : null;
    if (g && nextGraphKey && nextGraphKey !== lastGraphIdRef.current) {
      lastGraphIdRef.current = nextGraphKey;
      voiceoverCtrlRef.current?.setBuffer(null);
      setVoiceoverBuffer(null);
      setVoiceoverDurationSec(null);
      setVoiceoverError(null);
      setVoiceoverScript(extractEpisodeVoiceoverScript(g, isEn ? 'en' : 'ar'));
      if (exportedVideoUrlRef.current) {
        URL.revokeObjectURL(exportedVideoUrlRef.current);
        exportedVideoUrlRef.current = null;
      }
      setExportedVideo(null);
      setExportError(null);
      setExportStatus(null);
    }
  }, [snapshot?.activeSceneGraph, isEn]);

  // Keep voiceover controller synced 1:1 with the 3D scene timeline (play/pause/rate/loop)
  useEffect(() => {
    const ctrl = voiceoverCtrlRef.current;
    if (!ctrl || !voiceoverBuffer) return;
    ctrl.setMuted(voiceoverMuted);
    const t = snapshot?.diagnostics?.scenario?.currentTimeSec ?? 0;
    const jumped =
      t < lastTimelineTimeRef.current - 0.5 ||
      Math.abs(t - lastTimelineTimeRef.current) > 0.8;
    lastTimelineTimeRef.current = t;
    ctrl.syncTimeline({
      paused: snapshot?.paused ?? false,
      timeSec: t,
      timeScale: snapshot?.timeScale ?? 1,
      forceRestart: jumped,
    });
  }, [
    voiceoverBuffer,
    voiceoverMuted,
    snapshot?.paused,
    snapshot?.timeScale,
    snapshot?.diagnostics?.scenario?.currentTimeSec,
  ]);

  const handleGenerateVoiceover = async () => {
    if (isGeneratingVoice) return;
    const activeGraphNow = engineRef.current?.getActiveSceneGraph() ?? null;
    const scriptToSpeak = (
      voiceoverScript.trim() ||
      extractEpisodeVoiceoverScript(activeGraphNow, isEn ? 'en' : 'ar')
    ).trim();
    if (!scriptToSpeak) {
      setVoiceoverError(
        isEn
          ? 'Load an episode or enter narration script first.'
          : 'افتح حلقة أو اكتب النص الصوتي أولاً.'
      );
      return;
    }
    setVoiceoverError(null);
    setIsGeneratingVoice(true);
    try {
      const geminiApiKey = (loadStoredByokKeys().gemini ?? '').trim();
      const res = await generateTtsVoiceoverBuffer({
        script: scriptToSpeak,
        voiceName: selectedVoice,
        language: isEn ? 'en' : 'ar',
        pace: 'natural',
        voiceStylePrompt: isEn ? undefined : DEFAULT_ARABIC_REEL_VOICE_STYLE_PROMPT,
        geminiApiKey,
      });
      if (!res.ok) {
        setVoiceoverError(res.error);
        return;
      }
      setVoiceoverScript(scriptToSpeak);
      setVoiceoverBuffer(res.buffer);
      setVoiceoverDurationSec(res.durationSec);
      const ctrl = voiceoverCtrlRef.current;
      if (ctrl) {
        ctrl.setBuffer(res.buffer);
        ctrl.setMuted(voiceoverMuted);
        ctrl.setPlaybackRate(snapshot?.timeScale ?? 1);
        if (!(snapshot?.paused ?? false)) {
          const curTime = snapshot?.diagnostics?.scenario?.currentTimeSec ?? 0;
          ctrl.playFrom(curTime);
          lastTimelineTimeRef.current = curTime;
        }
      }
    } catch (err) {
      setVoiceoverError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not generate the voiceover. Check your connection and API key.'
            : 'تعذر توليد التعليق الصوتي. تحقق من الاتصال ومفتاح Gemini.'
      );
    } finally {
      setIsGeneratingVoice(false);
    }
  };

  const handleVoiceoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setVoiceoverError(null);
    try {
      const buffer = await decodeUploadedVoiceoverFile(file);
      setVoiceoverBuffer(buffer);
      setVoiceoverDurationSec(buffer.duration);
      const ctrl = voiceoverCtrlRef.current;
      if (ctrl) {
        ctrl.setBuffer(buffer);
        ctrl.setMuted(voiceoverMuted);
        ctrl.setPlaybackRate(snapshot?.timeScale ?? 1);
        if (!(snapshot?.paused ?? false)) {
          const curTime = snapshot?.diagnostics?.scenario?.currentTimeSec ?? 0;
          ctrl.playFrom(curTime);
          lastTimelineTimeRef.current = curTime;
        }
      }
    } catch (err) {
      setVoiceoverError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not decode uploaded audio file.'
            : 'تعذر قراءة ملف الصوت. استخدم صيغة MP3 أو WAV.'
      );
    }
  };

  const handleToggleVoiceoverMute = () => {
    setVoiceoverMuted((prev) => {
      const next = !prev;
      voiceoverCtrlRef.current?.setMuted(next);
      return next;
    });
  };

  const handleReplayWithAudio = () => {
    engineRef.current?.replayScenario();
    lastTimelineTimeRef.current = 0;
    if (voiceoverBuffer && !(snapshot?.paused ?? false)) {
      voiceoverCtrlRef.current?.playFrom(0);
    } else {
      voiceoverCtrlRef.current?.stop();
    }
  };

  const handleSeekWithAudio = (timeSec: number) => {
    engineRef.current?.seekScenarioTo(timeSec);
    lastTimelineTimeRef.current = timeSec;
    if (voiceoverBuffer && !(snapshot?.paused ?? false)) {
      voiceoverCtrlRef.current?.playFrom(timeSec);
    } else {
      voiceoverCtrlRef.current?.stop();
    }
  };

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
    setExportError(null);
    setExportProgressPct(0);
    setExportStatus(isEn ? 'Preparing 3D export...' : 'جاري تجهيز تصدير الفيديو 3D...');
    voiceoverCtrlRef.current?.stop();
    try {
      let activeGraph = engineRef.current.getActiveSceneGraph();
      let audioBuffer: AudioBuffer | null = null;
      let narrationIncluded = false;
      const resolvedAudio = resolveExportVoiceoverInput({
        customVoiceoverBuffer: voiceoverBuffer,
        includeDirectorFallback: includeDirectorVoiceover,
      });

      if (activeGraph) {
        setExportStatus(isEn ? 'Running pre-export QC...' : 'فحص الجودة قبل التصدير...');
        const qc = runQualityControlAndAutoRepair(activeGraph, 2);
        if (qc.report.repairsApplied.length > 0) {
          activeGraph = qc.graph;
          await engineRef.current.loadSceneGraph(activeGraph);
        }
        const criticalBlockers = getCriticalQualityBlockers(qc.report);
        if (!qc.report.passed || criticalBlockers.length > 0) {
          const details = criticalBlockers
            .slice(0, 3)
            .map((issue) => issue.message)
            .join(' · ');
          throw new Error(
            isEn
              ? `Pre-export quality control blocked the render. Fix the remaining critical issue(s) and try again. ${details}`.trim()
              : `أوقف فحص الجودة التصدير بسبب أخطاء حرجة لم تُحل. أصلحها ثم أعد المحاولة. ${details}`.trim()
          );
        }
        const beatNarrationTracks = resolvedAudio.shouldFetchDirectorBeats
          ? await fetchDirectorBeatNarrations(activeGraph, selectedVoice)
          : [];
        narrationIncluded = Boolean(resolvedAudio.narrationBuffer) || beatNarrationTracks.length > 0;
        audioBuffer = await synthesizeDirectorAudioBuffer({
          graph: activeGraph,
          narrationBuffer: resolvedAudio.narrationBuffer,
          beatNarrationTracks,
        });
        if (narrationIncluded && !audioBuffer) {
          throw new Error(
            isEn
              ? 'Narration could not be mixed into the export. Check browser audio support and try again.'
              : 'تعذر دمج التعليق الصوتي مع الفيديو. تحقق من دعم الصوت في المتصفح ثم أعد المحاولة.'
          );
        }
      } else if (resolvedAudio.narrationBuffer) {
        audioBuffer = resolvedAudio.narrationBuffer;
        narrationIncluded = true;
      }

      const graphForRender = activeGraph;
      const exportAspect = snapshot?.aspectMode ?? '9:16';
      const result = await engineRef.current.exportProductionVideo({
        durationSec: graphForRender?.durationSec,
        fps: exportFps,
        aspect: exportAspect,
        audioBuffer,
        renderOverlay: graphForRender
          ? (ctx, width, height, frameTimeSec) =>
              renderSceneGraphOverlayOnCanvas(ctx, width, height, graphForRender, frameTimeSec)
          : undefined,
        onProgress: (pct, phase) => {
          setExportProgressPct(Math.max(0, Math.min(100, pct)));
          setExportStatus(`${pct}% · ${phase}`);
        },
      });

      // Replace previous ObjectURL safely to avoid memory leaks
      if (exportedVideoUrlRef.current) {
        URL.revokeObjectURL(exportedVideoUrlRef.current);
      }
      const url = URL.createObjectURL(result.blob);
      exportedVideoUrlRef.current = url;
      const formatLabel: 'MP4' | 'WEBM' =
        result.mimeType.includes('mp4') || result.filename.endsWith('.mp4') ? 'MP4' : 'WEBM';
      setExportedVideo({
        url,
        filename: result.filename,
        mimeType: result.mimeType,
        formatLabel,
        sizeBytes: result.blob.size,
        durationSec: result.durationSec,
        fps: result.fps,
        audioIncluded: result.audioIncluded,
        narrationIncluded,
      });

      // Best-effort automatic download (iframe/mobile users also have the direct card below)
      try {
        const a = document.createElement('a');
        a.href = url;
        a.download = result.filename;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
      } catch {
        // Iframe sandbox may block programmatic click; manual download card remains visible
      }
      setExportProgressPct(100);
      setExportStatus(
        `${isEn ? 'Ready' : 'جاهز للتحميل'}: ${result.filename} (${result.width}×${result.height})`
      );
      return { ok: true };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : isEn
            ? 'Export failed. Please try again.'
            : 'تعذر تصدير الفيديو. حاول مرة أخرى.';
      setExportError(msg);
      setExportStatus(null);
      return { ok: false, error: msg };
    } finally {
      setIsExporting(false);
    }
  };

  const handleCancelExport = () => {
    engineRef.current?.cancelExport();
    setExportStatus(isEn ? 'Cancelling export...' : 'جاري إلغاء التصدير...');
  };

  const diag = snapshot?.diagnostics;
  const anim = snapshot?.animation;
  const loc = diag?.locomotion;
  const asset = diag?.asset;
  const ik = diag?.footIK;
  const ball = diag?.ball;
  const scenario = diag?.scenario;
  const actors = diag?.actors ?? [];
  const activeCamera = snapshot?.cameraPreset ?? 'player_track';
  const presentationMode: StadiumPresentationMode = snapshot?.presentationMode ?? 'cinematic';
  const aspectMode = snapshot?.aspectMode ?? '9:16';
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
      {/* Focused Player Motion Workbench Header */}
      <div className="border-b border-white/[0.08] bg-[#0D1016] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-sm sm:text-base font-black tracking-tight text-[#F5C518]">
            {isEn ? 'MAYDAN PLAYER MOTION WORKBENCH' : 'ورشة MAYDAN لحركة اللاعب 3D'}
          </h1>
          <p className="text-[11px] text-[#94A3B8]">
            {isEn
              ? 'Skinned 3D athlete · Natural locomotion · Football actions · Ball contact · Vertical 9:16'
              : 'لاعب 3D مهيكل · حركة طبيعية · مهارات كروية · تلامس الكرة · إخراج عمودي 9:16'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="hm-version-pill"
            dir="ltr"
            className="rounded-lg border border-white/[0.1] bg-[#12161D] px-2.5 py-1.5 text-[10px] font-mono text-[#CBD5E1]"
          >
            v{getAppBuildInfo().version} · {getAppBuildInfo().buildId}
          </span>
          <span className="rounded-lg border border-[#F5C518]/35 bg-[#F5C518]/10 px-2.5 py-1.5 text-[10px] font-bold text-[#F5C518]">
            {isMultiPlayer
              ? isEn
                ? 'MULTI-PLAYER SCENARIO'
                : 'سيناريو جماعي'
              : isEn
                ? 'MOTION LAB · SINGLE'
                : 'مختبر الحركة · فردي'}
          </span>
          <span className="rounded-lg border border-white/[0.08] bg-[#12161D] px-2.5 py-1.5 text-[10px] font-mono text-[#CBD5E1]">
            {actors.length} {isEn ? (actors.length === 1 ? 'ATHLETE' : 'ATHLETES') : 'لاعب'}
          </span>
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
          className={`relative bg-[#07090D] min-h-[480px] lg:min-h-[640px] overflow-hidden border-b xl:border-b-0 xl:border-e border-white/[0.08] flex flex-col items-center gap-2 p-2 ${
            aspectMode === '9:16'
              ? 'justify-between'
              : 'md:flex-row justify-between md:justify-center md:p-0'
          }`}
        >
          {/* Responsive 16:9 full-bleed or centered 9:16 vertical Reels composition frame */}
          <div
            className={
              aspectMode === '9:16'
                ? 'order-2 relative w-[290px] sm:w-[330px] md:w-auto md:flex-1 md:min-h-[380px] md:max-h-[540px] aspect-[9/16] max-w-full rounded-xl overflow-hidden border-2 border-[#F5C518]/65 shadow-2xl'
                : 'order-2 md:order-none relative w-full h-[260px] sm:h-[340px] md:h-full'
            }
          >
            <canvas
              ref={canvasRef}
              data-testid="human-motion-canvas"
              className="w-full h-full block outline-none touch-none"
            />

            {/* Synchronized Broadcast Title & Caption Preview (matches exported 9:16 Reels safe zones) */}
            {activeGraph && liveOverlayState && (
              <div
                dir={activeGraph.language === 'ar' ? 'rtl' : 'ltr'}
                data-testid="director-live-overlay"
                className={`pointer-events-none absolute inset-0 flex flex-col justify-between ${
                  aspectMode === '9:16'
                    ? 'pl-3 pr-12 pt-6 pb-14'
                    : 'p-2.5 sm:p-4 md:p-6'
                }`}
              >
                <div className={`flex justify-center ${aspectMode === '9:16' ? 'pt-0.5' : 'pt-1 md:pt-8'}`}>
                  {liveOverlayState.topBanner && (() => {
                    const tone = liveOverlayState.topBanner.tone;
                    const borderCls =
                      tone === 'crimson'
                        ? 'border-red-500/80'
                        : tone === 'emerald'
                          ? 'border-emerald-400/80'
                          : tone === 'white'
                            ? 'border-slate-100/85'
                            : 'border-[#F5C518]/75';
                    const textCls =
                      tone === 'crimson'
                        ? 'text-red-400'
                        : tone === 'emerald'
                          ? 'text-emerald-300'
                          : tone === 'white'
                            ? 'text-slate-50'
                            : 'text-[#F5C518]';
                    return (
                      <div
                        className={`max-w-[94%] bg-[#090B0E]/82 border ${borderCls} rounded-lg text-center shadow-lg ${
                          aspectMode === '9:16' ? 'px-2.5 py-1' : 'px-3.5 py-2'
                        }`}
                      >
                        <div className={`${aspectMode === '9:16' ? 'text-[10.5px] leading-tight' : 'text-xs sm:text-sm'} font-black ${textCls}`}>
                          {activeGraph.language === 'ar'
                            ? liveOverlayState.topBanner.textAr
                            : liveOverlayState.topBanner.textEn}
                        </div>
                        {(activeGraph.language === 'ar'
                          ? liveOverlayState.topBanner.subtextAr
                          : liveOverlayState.topBanner.subtextEn) && (
                          <div className={`${aspectMode === '9:16' ? 'text-[9px] leading-tight' : 'text-[10px]'} font-semibold text-[#E2E8F0] mt-0.5`}>
                            {activeGraph.language === 'ar'
                              ? liveOverlayState.topBanner.subtextAr
                              : liveOverlayState.topBanner.subtextEn}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className={`flex justify-center ${aspectMode === '9:16' ? 'pb-1' : 'pb-2 md:pb-24'}`}>
                  {liveOverlayState.bottomCaption && (() => {
                    const tone = liveOverlayState.bottomCaption.tone;
                    const borderCls =
                      tone === 'crimson'
                        ? 'border-red-500/85'
                        : tone === 'emerald'
                          ? 'border-emerald-400/85'
                          : tone === 'white'
                            ? 'border-slate-100/90'
                            : 'border-[#F5C518]/80';
                    const textCls =
                      tone === 'crimson'
                        ? 'text-red-400'
                        : tone === 'emerald'
                          ? 'text-emerald-300'
                          : tone === 'white'
                            ? 'text-slate-50'
                            : 'text-[#F5C518]';
                    return (
                      <div
                        className={`max-w-[96%] bg-[#090B0E]/88 border ${borderCls} rounded-xl text-center shadow-xl ${
                          aspectMode === '9:16' ? 'px-3 py-1.5' : 'border-2 px-3 py-2 sm:px-4 sm:py-2.5'
                        }`}
                      >
                        <div className={`${aspectMode === '9:16' ? 'text-[12px] leading-tight' : 'text-xs sm:text-sm md:text-base'} font-black ${textCls}`}>
                          {activeGraph.language === 'ar'
                            ? liveOverlayState.bottomCaption.textAr
                            : liveOverlayState.bottomCaption.textEn}
                        </div>
                        {(activeGraph.language === 'ar'
                          ? liveOverlayState.bottomCaption.subtextAr
                          : liveOverlayState.bottomCaption.subtextEn) && (
                          <div className={`${aspectMode === '9:16' ? 'text-[8.5px] leading-tight' : 'text-[11px]'} font-medium text-[#E2E8F0] mt-0.5`}>
                            {activeGraph.language === 'ar'
                              ? liveOverlayState.bottomCaption.subtextAr
                              : liveOverlayState.bottomCaption.subtextEn}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}
          </div>

          {/* Top Compact HUD Overlay */}
          <div
            className={
              aspectMode === '9:16'
                ? 'order-1 w-full flex flex-wrap items-start justify-between gap-2'
                : 'order-1 md:order-none w-full md:w-auto md:pointer-events-none md:absolute md:top-3 md:left-3 md:right-3 flex flex-wrap items-start justify-between gap-2'
            }
          >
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

            <div
              role="group"
              aria-label={isEn ? 'Camera, presentation and frame controls' : 'أدوات الكاميرا والعرض وأبعاد الفيديو'}
              data-testid="human-motion-camera-toolbar"
              className="pointer-events-auto flex w-full min-w-0 flex-nowrap items-center gap-1 overflow-x-auto overscroll-x-contain whitespace-nowrap bg-[#090B0E]/90 border border-white/[0.1] rounded-lg p-1 md:w-auto md:max-w-full md:flex-wrap md:overflow-visible"
            >
              <Camera className="w-3.5 h-3.5 text-[#F5C518] mx-1 shrink-0" />
              {CAMERA_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`camera-preset-${preset.id}`}
                  aria-pressed={activeCamera === preset.id}
                  onClick={() => engineRef.current?.setCameraPreset(preset.id)}
                  className={`shrink-0 px-1.5 py-1 rounded text-[10px] font-bold transition-colors ${
                    activeCamera === preset.id
                      ? 'bg-[#F5C518] text-[#090B0E]'
                      : 'text-[#CBD5E1] hover:bg-white/10'
                  }`}
                >
                  {isEn ? preset.labelEn : preset.labelAr}
                </button>
              ))}
              <div className="w-px h-4 bg-white/15 mx-0.5 shrink-0" />
              <button
                type="button"
                data-testid="presentation-mode-cinematic"
                aria-pressed={presentationMode === 'cinematic'}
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
                aria-pressed={presentationMode === 'tactical'}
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
                aria-pressed={aspectMode === '16:9'}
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
                aria-pressed={aspectMode === '9:16'}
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
          <div
            className={
              aspectMode === '9:16'
                ? 'order-3 w-full space-y-2'
                : 'order-3 md:order-none w-full md:w-auto md:pointer-events-none md:absolute md:bottom-3 md:left-3 md:right-3 space-y-2'
            }
          >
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
                      onClick={() => handleSeekWithAudio(m.timeSec)}
                      className="px-2 py-0.5 rounded bg-[#151B25] hover:bg-[#1E2635] border border-white/[0.08] text-[10px] text-[#CBD5E1]"
                    >
                      {m.timeSec.toFixed(1)}s · {isEn ? m.labelEn : m.labelAr}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Collapsible Editable Arabic Voiceover Script Box */}
            {showScriptEditor && (
              <div
                data-testid="voiceover-script-editor"
                className="pointer-events-auto bg-[#090B0E]/92 backdrop-blur-md border border-[#F5C518]/35 rounded-xl p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-bold text-[#F5C518]">
                    {isEn ? 'Editable Voiceover Script' : 'نص التعليق الصوتي (قابل للتعديل)'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowScriptEditor(false)}
                    className="text-[#94A3B8] hover:text-white font-bold"
                  >
                    {isEn ? 'Close' : 'إغلاق'}
                  </button>
                </div>
                <textarea
                  dir={isEn ? 'ltr' : 'rtl'}
                  rows={3}
                  value={voiceoverScript}
                  onChange={(e) => setVoiceoverScript(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Enter the narration script to generate...'
                      : 'اكتب أو عدّل نص التعليق الصوتي العربي هنا...'
                  }
                  className="w-full rounded-lg bg-[#12161D] border border-white/[0.12] focus:border-[#F5C518]/70 outline-none px-2.5 py-2 text-xs text-[#F4F5F7] resize-y"
                />
              </div>
            )}

            <div className="flex flex-wrap items-end justify-between gap-1.5 sm:gap-2 max-w-full">
              <div className="pointer-events-auto max-w-full bg-[#090B0E]/88 backdrop-blur-md border border-white/[0.1] rounded-xl px-2 sm:px-3 py-1.5 sm:py-2 flex flex-wrap items-center gap-1 sm:gap-1.5">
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
                  aria-pressed={snapshot?.paused ?? false}
                  onClick={() => engineRef.current?.setPaused(!(snapshot?.paused ?? false))}
                  className="px-2.5 py-1.5 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/[0.12] text-xs font-bold text-[#F4F5F7] inline-flex items-center gap-1"
                >
                  {snapshot?.paused ? <Play className="w-3.5 h-3.5 text-[#F5C518]" /> : <Pause className="w-3.5 h-3.5 text-[#F5C518]" />}
                  <span>{snapshot?.paused ? (isEn ? 'Resume' : 'استئناف') : isEn ? 'Pause' : 'إيقاف'}</span>
                </button>
                <button
                  type="button"
                  data-testid="action-reset-btn"
                  onClick={handleReplayWithAudio}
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
                      aria-pressed={Math.abs((snapshot?.timeScale ?? 1) - spd) < 0.05}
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

                {/* One-Click Expressive AI Voiceover Controls (Obsidian & Gold) */}
                <div className="w-px h-5 bg-white/15 mx-0.5 hidden sm:block" />
                <select
                  aria-label={isEn ? 'AI voice preset' : 'اختيار الصوت'}
                  data-testid="voiceover-voice-select"
                  value={selectedVoice}
                  onChange={(e) => setSelectedVoice(e.target.value as AiVoiceName)}
                  className="px-2 py-1.5 rounded-lg bg-[#12161D] border border-[#F5C518]/35 text-[11px] font-bold text-[#F4F5F7] outline-none focus:border-[#F5C518]"
                >
                  {AI_VOICE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id} className="bg-[#0D1016] text-[#F4F5F7]">
                      {isEn ? opt.labelEn : opt.labelAr}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  data-testid="generate-voiceover-btn"
                  disabled={isGeneratingVoice}
                  onClick={() => void handleGenerateVoiceover()}
                  className="px-3 py-1.5 rounded-lg bg-[#F5C518] hover:bg-[#eab308] disabled:opacity-60 disabled:cursor-wait text-[#090B0E] text-xs font-black inline-flex items-center gap-1.5 shadow-sm"
                >
                  {isGeneratingVoice ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Mic className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isGeneratingVoice
                      ? isEn
                        ? 'Generating voice...'
                        : 'جاري توليد الصوت...'
                      : isEn
                        ? 'Generate Voice'
                        : 'توليد الصوت'}
                  </span>
                </button>
                <button
                  type="button"
                  data-testid="toggle-voiceover-script-btn"
                  aria-pressed={showScriptEditor}
                  title={isEn ? 'Edit narration script' : 'تعديل نص التعليق'}
                  onClick={() => setShowScriptEditor((prev) => !prev)}
                  className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 ${
                    showScriptEditor
                      ? 'bg-[#F5C518]/20 border-[#F5C518]/60 text-[#F5C518]'
                      : 'bg-[#161B24] hover:bg-[#1E2531] border-white/[0.12] text-[#CBD5E1]'
                  }`}
                >
                  <PencilLine className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{isEn ? 'Script' : 'النص'}</span>
                </button>
                <input
                  ref={voiceoverUploadRef}
                  type="file"
                  accept="audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,.mp3,.wav,.m4a"
                  className="hidden"
                  onChange={(e) => void handleVoiceoverUpload(e)}
                />
                <button
                  type="button"
                  data-testid="upload-voiceover-btn"
                  title={isEn ? 'Upload local MP3/WAV voiceover' : 'رفع ملف صوتي MP3/WAV'}
                  onClick={() => voiceoverUploadRef.current?.click()}
                  className="px-2 py-1.5 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/[0.12] text-[11px] font-bold text-[#CBD5E1] inline-flex items-center gap-1"
                >
                  <FileAudio className="w-3.5 h-3.5 text-[#F5C518]" />
                  <span className="hidden md:inline">{isEn ? 'Upload' : 'رفع صوت'}</span>
                </button>
                {voiceoverBuffer && (
                  <>
                    <button
                      type="button"
                      data-testid="voiceover-mute-btn"
                      aria-pressed={voiceoverMuted}
                      title={voiceoverMuted ? (isEn ? 'Unmute voiceover' : 'تشغيل الصوت') : isEn ? 'Mute voiceover' : 'كتم الصوت'}
                      onClick={handleToggleVoiceoverMute}
                      className="px-2 py-1.5 rounded-lg bg-[#161B24] hover:bg-[#1E2531] border border-white/[0.12] text-[#F5C518] inline-flex items-center"
                    >
                      {voiceoverMuted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>
                    <span
                      data-testid="voiceover-ready-badge"
                      className="px-2 py-1 rounded-lg bg-[#F5C518]/15 border border-[#F5C518]/40 text-[10px] font-mono font-bold text-[#F5C518]"
                    >
                      {isEn
                        ? `Voice ready • ${(voiceoverDurationSec ?? voiceoverBuffer.duration).toFixed(1)}s`
                        : `الصوت جاهز • ${(voiceoverDurationSec ?? voiceoverBuffer.duration).toFixed(1)}s`}
                    </span>
                  </>
                )}

                <div
                  role="group"
                  aria-label={isEn ? 'Video frame rate' : 'معدل إطارات الفيديو'}
                  data-testid="export-fps-selector"
                  className="inline-flex items-center gap-0.5 rounded-lg border border-white/[0.12] bg-[#161B24] p-0.5"
                >
                  <span className="px-1 text-[9px] font-bold text-[#94A3B8]">FPS</span>
                  <button
                    type="button"
                    data-testid="export-fps-30-btn"
                    disabled={isExporting}
                    aria-pressed={exportFps === 30}
                    onClick={() => setExportFps(30)}
                    className={`rounded px-1.5 py-1 text-[10px] font-black transition-colors disabled:opacity-45 ${exportFps === 30 ? 'bg-[#F5C518] text-[#090B0E]' : 'text-[#CBD5E1] hover:bg-white/10'}`}
                  >
                    30
                  </button>
                  <button
                    type="button"
                    data-testid="export-fps-60-btn"
                    disabled={isExporting}
                    aria-pressed={exportFps === 60}
                    title={isEn ? 'Smoother motion, higher render load and a larger video' : 'حركة أنعم، مع حمل تصيير وحجم فيديو أكبر'}
                    onClick={() => setExportFps(60)}
                    className={`rounded px-1.5 py-1 text-[10px] font-black transition-colors disabled:opacity-45 ${exportFps === 60 ? 'bg-[#F5C518] text-[#090B0E]' : 'text-[#CBD5E1] hover:bg-white/10'}`}
                  >
                    60
                  </button>
                </div>

                <button
                  type="button"
                  data-testid="export-3d-video-btn"
                  disabled={!canStartVideoExport({ isExporting, engineReady: Boolean(snapshot) })}
                  onClick={() => void handleExportVideo()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45 text-[#06120D] text-xs font-black inline-flex items-center gap-1.5 shadow-sm"
                >
                  {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  <span>
                    {isExporting
                      ? isEn
                        ? `Exporting ${exportProgressPct}%`
                        : `جاري التصدير ${exportProgressPct}%`
                      : isEn
                        ? `Export ${aspectMode}`
                        : `تصدير ${aspectMode}`}
                  </span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {voiceoverError && (
                  <div
                    data-testid="voiceover-error-banner"
                    className="pointer-events-auto bg-[#1B1012]/95 border border-red-500/50 rounded-lg px-2.5 py-1.5 text-[10.5px] font-bold text-red-300"
                  >
                    {voiceoverError}
                  </div>
                )}
                {exportError && (
                  <div
                    data-testid="export-3d-error"
                    className="pointer-events-auto bg-[#1B1012]/95 border border-red-500/55 rounded-lg px-2.5 py-1.5 text-[10.5px] font-bold text-red-300"
                  >
                    {exportError}
                  </div>
                )}
              </div>
            </div>

            {/* Live Export Progress Bar + Working Cancel Button */}
            {isExporting && (
              <div
                data-testid="export-progress-panel"
                className="pointer-events-auto bg-[#090B0E]/95 border border-emerald-500/45 rounded-xl px-3 py-2 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-emerald-300 truncate">
                    {exportStatus ?? (isEn ? 'Rendering video...' : 'جاري تجهيز الفيديو...')}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span dir="ltr" className="font-mono font-bold text-[#F5C518]">
                      {exportProgressPct}%
                    </span>
                    <button
                      type="button"
                      data-testid="export-cancel-btn"
                      onClick={handleCancelExport}
                      className="px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/35 border border-red-400/50 text-[10px] font-bold text-red-300"
                    >
                      {isEn ? 'Cancel' : 'إلغاء'}
                    </button>
                  </div>
                </div>
                <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-150"
                    style={{ width: `${exportProgressPct}%` }}
                  />
                </div>
              </div>
            )}

            {/* Iframe-Safe Post-Export Preview & Manual Download Card */}
            {exportedVideo && !isExporting && (
              <div
                data-testid="exported-video-ready-card"
                className="pointer-events-auto bg-[#0B0F15]/96 border-2 border-[#F5C518]/65 rounded-xl p-3 space-y-2.5 shadow-2xl"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black text-[#F5C518]">
                      {exportedVideo.formatLabel === 'MP4' ? (isEn ? 'MP4 Ready for Publishing' : 'ملف MP4 جاهز للتجهيز للنشر') : (isEn ? 'Video Ready to Preview / Download' : 'الفيديو جاهز للمعاينة والتنزيل')}
                    </span>
                    <span
                      dir="ltr"
                      className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/45 text-[9.5px] font-mono font-bold text-emerald-300"
                    >
                      {exportedVideo.formatLabel}
                    </span>
                    <span dir="ltr" className="text-[10px] font-mono text-[#CBD5E1]">
                      {(exportedVideo.sizeBytes / (1024 * 1024)).toFixed(2)} MB · {exportedVideo.durationSec.toFixed(1)}s · {exportedVideo.fps} FPS
                    </span>
                    {exportedVideo.audioIncluded && (
                      <span className="px-1.5 py-0.5 rounded bg-[#F5C518]/15 border border-[#F5C518]/40 text-[9.5px] font-bold text-[#F5C518]">
                        {isEn ? 'Audio included' : 'مع صوت'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={exportedVideo.url}
                      download={exportedVideo.filename}
                      data-testid="manual-download-video-link"
                      className="px-3 py-1.5 rounded-lg bg-[#F5C518] hover:bg-[#eab308] text-[#090B0E] text-xs font-black inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isEn ? 'Download Video Now' : '⬇️ تحميل الفيديو الآن'}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        if (exportedVideoUrlRef.current) {
                          URL.revokeObjectURL(exportedVideoUrlRef.current);
                          exportedVideoUrlRef.current = null;
                        }
                        setExportedVideo(null);
                      }}
                      className="px-2 py-1.5 rounded-lg bg-[#161B24] border border-white/[0.12] text-[10px] font-bold text-[#94A3B8] hover:text-white"
                    >
                      {isEn ? 'Close' : 'إغلاق'}
                    </button>
                  </div>
                </div>
                {exportedVideo.formatLabel === 'WEBM' && (
                  <div role="status" className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-[10px] leading-5 text-amber-200">
                    {isEn
                      ? 'This fallback is WEBM, not MP4. Convert it to MP4 (H.264/AAC) before uploading to Instagram.'
                      : 'هذه النسخة بصيغة WEBM وليست MP4. حوّلها إلى MP4 بترميز H.264/AAC قبل رفعها إلى إنستغرام.'}
                  </div>
                )}
                {!exportedVideo.narrationIncluded && (
                  <div role="status" className="rounded-lg border border-amber-400/30 bg-amber-400/[0.06] px-3 py-2 text-[10px] leading-5 text-amber-200">
                    {isEn
                      ? 'No voiceover narration was included. Generate or upload narration, or enable the Director voiceover option, then export again.'
                      : 'لم يُدمج تعليق صوتي. ولإضافة التعليق، ولّد الصوت أو ارفع ملفاً صوتياً أو فعّل خيار التعليق في المخرج ثم أعد التصدير.'}
                  </div>
                )}
                <video
                  data-testid="exported-video-preview"
                  src={exportedVideo.url}
                  controls
                  playsInline
                  muted={false}
                  className="w-full max-h-[260px] rounded-lg bg-black border border-white/[0.1]"
                />
              </div>
            )}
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
          <details
            data-testid="director-tools-details"
            className="rounded-xl border border-white/[0.08] bg-[#12161D] p-3"
          >
            <summary className="cursor-pointer select-none text-xs font-black text-[#F5C518]">
              {isEn ? 'AI Director & Scene Builder · Advanced' : 'المخرج الذكي وبناء المشاهد · أدوات متقدمة'}
            </summary>
            <div className="pt-3">
              <AutonomousDirectorPanel
                isEn={isEn}
                engineRef={engineRef}
                snapshot={snapshot}
                isExporting={isExporting}
                onExportDirectedVideo={(withVoiceover) => handleExportVideo(withVoiceover)}
                onUnappliedChangesChange={setHasUnappliedDirectorChanges}
              />
            </div>
          </details>

          {/* Active Scenario & Match Format Switcher — 2 Clean Tabs */}
          <section
            data-testid="scenario-switcher-panel"
            className="bg-[#12161D] border border-white/[0.1] rounded-xl p-3 space-y-2.5"
          >
            <div className="grid grid-cols-2 gap-1 bg-[#090B0E] p-1 rounded-lg border border-white/[0.08]">
              <button
                type="button"
                data-testid="tab-viral-reels"
                aria-pressed={scenariosTab === 'reels'}
                onClick={() => setScenariosTab('reels')}
                className={`px-2 py-1.5 rounded-md text-[10.5px] font-black transition-colors ${
                  scenariosTab === 'reels'
                    ? 'bg-[#F5C518] text-[#090B0E]'
                    : 'text-[#CBD5E1] hover:text-white'
                }`}
              >
                {isEn ? '🎬 Viral Reels' : '🎬 حلقات الريلز الجاهزة'}
              </button>
              <button
                type="button"
                data-testid="tab-match-formats"
                aria-pressed={scenariosTab === 'formats'}
                onClick={() => setScenariosTab('formats')}
                className={`px-2 py-1.5 rounded-md text-[10.5px] font-black transition-colors ${
                  scenariosTab === 'formats'
                    ? 'bg-[#F5C518] text-[#090B0E]'
                    : 'text-[#CBD5E1] hover:text-white'
                }`}
              >
                {isEn ? '⚽ Formats & Drills' : '⚽ صيغ المباريات والتدريبات'}
              </button>
            </div>

            {scenariosTab === 'reels' ? (
              <div className="space-y-1.5" data-testid="viral-reels-list">
                {VIRAL_REEL_EPISODES.map((ep) => {
                  const isActive = activeGraph?.id === ep.id;
                  return (
                    <button
                      key={ep.id}
                      type="button"
                      data-testid={`load-viral-ep-${ep.id}`}
                      onClick={() =>
                        void engineRef.current?.loadViralEpisode(
                          ep.id as ViralReelEpisodeId,
                          isEn ? 'en' : 'ar'
                        )
                      }
                      className={`w-full rounded-xl border px-3 py-2 text-start transition-colors flex items-center justify-between gap-2 ${
                        isActive
                          ? 'border-[#F5C518] bg-[#F5C518]/20'
                          : 'border-[#F5C518]/40 bg-[#0D1117] hover:bg-[#F5C518]/12'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-black text-[#F5C518] truncate">
                            {isEn ? ep.titleEn : ep.titleAr}
                          </span>
                          <span
                            dir="ltr"
                            className="shrink-0 px-1.5 py-0.5 rounded bg-[#161B24] border border-white/[0.1] text-[8.5px] font-mono text-[#E2E8F0]"
                          >
                            {isEn ? ep.badgeEn : ep.badgeAr}
                          </span>
                        </div>
                        <div className="text-[9.5px] text-[#CBD5E1] truncate mt-0.5">
                          {isEn ? ep.subtitleEn : ep.subtitleAr}
                        </div>
                      </div>
                      <Play className="w-4 h-4 text-[#F5C518] shrink-0" />
                    </button>
                  );
                })}

                <button
                  type="button"
                  data-testid="load-master-showcase-7v7-btn"
                  onClick={() =>
                    void engineRef.current?.loadMasterShowcase7v7(isEn ? 'en' : 'ar')
                  }
                  className="w-full rounded-xl border border-emerald-400/50 bg-emerald-500/10 hover:bg-emerald-500/20 px-3 py-2 text-start transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-[10.5px] font-black text-emerald-300 truncate">
                      {isEn
                        ? '★ Master Showcase 7v7 (Full Highlights)'
                        : '★ الحلقة الشاملة 7v7 (مرتدة · رأسية · تصدٍ)'}
                    </div>
                    <div className="text-[9px] text-[#CBD5E1] truncate">
                      {isEn
                        ? 'Counter · Freeze · Cross+Header · GK Save'
                        : 'هدف مرتد · تجميد · عرضية+رأسية · صد الحارس'}
                    </div>
                  </div>
                  <Play className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                </button>
              </div>
            ) : (
              <div className="space-y-2" data-testid="match-formats-list">
                <div className="grid grid-cols-4 gap-1" dir="ltr">
                  <button
                    type="button"
                    data-testid="format-btn-single"
                    aria-pressed={(scenario?.activeScenarioId ?? 'single-player-lab') === 'single-player-lab'}
                    onClick={() => void engineRef.current?.loadScenario('single-player-lab')}
                    className={`px-1.5 py-1.5 rounded-lg text-[10px] font-bold border ${
                      (scenario?.activeScenarioId ?? 'single-player-lab') === 'single-player-lab'
                        ? 'bg-[#F5C518] text-[#090B0E] border-[#F5C518]'
                        : 'bg-[#090B0E] text-[#CBD5E1] border-white/[0.08] hover:border-white/25'
                    }`}
                  >
                    Lab 1v1
                  </button>
                  {(['5v5', '6v6', '7v7'] as Array<Exclude<MatchFormatId, 'custom'>>).map((fmt) => {
                    const isFmtActive =
                      snapshot?.matchFormat === fmt ||
                      scenario?.activeScenarioId === `match-${fmt}-integrated`;
                    return (
                      <button
                        key={fmt}
                        type="button"
                        data-testid={`format-btn-${fmt}`}
                        aria-pressed={isFmtActive}
                        onClick={() => void engineRef.current?.loadMatchFormatScenario(fmt)}
                        className={`px-1.5 py-1.5 rounded-lg text-[10px] font-bold border ${
                          isFmtActive
                            ? 'bg-[#F5C518] text-[#090B0E] border-[#F5C518]'
                            : 'bg-[#090B0E] text-[#CBD5E1] border-white/[0.08] hover:border-white/25'
                        }`}
                      >
                        {fmt}
                      </button>
                    );
                  })}
                </div>

                {snapshot?.matchFormat && snapshot.matchFormat !== 'custom' && (
                  <div className="space-y-1">
                    <div className="text-[9.5px] font-bold text-[#94A3B8]">
                      {isEn
                        ? `Formation (${snapshot.matchFormat}) · ${snapshot.pitchDimensionsLabel}`
                        : `التشكيل (${snapshot.matchFormat}) · ${snapshot.pitchDimensionsLabel}`}
                    </div>
                    <div className="flex flex-wrap gap-1" dir="ltr">
                      {Object.keys(MATCH_FORMAT_PRESETS[snapshot.matchFormat].formations).map((fm) => {
                        const isActive = snapshot.homeFormation === fm;
                        return (
                          <button
                            key={fm}
                            type="button"
                            data-testid={`formation-btn-${fm}`}
                            aria-pressed={isActive}
                            onClick={() =>
                              void engineRef.current?.loadMatchFormatScenario(
                                snapshot.matchFormat as Exclude<MatchFormatId, 'custom'>,
                                fm,
                                snapshot.awayFormation
                              )
                            }
                            className={`px-2 py-1 rounded text-[9.5px] font-mono font-bold border ${
                              isActive
                                ? 'bg-[#F5C518]/20 border-[#F5C518] text-[#F5C518]'
                                : 'bg-[#090B0E] border-white/[0.08] text-[#CBD5E1] hover:border-white/25'
                            }`}
                          >
                            {fm}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <select
                  aria-label={isEn ? 'Select Tactical Scenario' : 'اختر السيناريو التكتيكي'}
                  data-testid="scenario-selector"
                  value={scenario?.activeScenarioId ?? 'single-player-lab'}
                  onChange={(e) => void engineRef.current?.loadScenario(e.target.value)}
                  className="w-full bg-[#090B0E] border border-white/[0.12] rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-[#F4F5F7] focus:outline-none focus:border-[#F5C518]"
                >
                  {scenario?.activeScenarioId &&
                    !TACTICAL_SCENARIOS.some((s) => s.id === scenario.activeScenarioId) && (
                      <option
                        value={scenario.activeScenarioId}
                        className="bg-[#12161D] text-[#F5C518]"
                      >
                        {isEn
                          ? `${snapshot?.matchFormat?.toUpperCase() ?? 'Custom'} Match (${snapshot?.homeFormation ?? ''} vs ${snapshot?.awayFormation ?? ''} · ${actors.length} Players)`
                          : `مباراة ${snapshot?.matchFormat?.toUpperCase() ?? 'مخصصة'} (${snapshot?.homeFormation ?? ''} ضد ${snapshot?.awayFormation ?? ''} · ${actors.length} لاعب)`}
                      </option>
                    )}
                  {TACTICAL_SCENARIOS.map((s) => {
                    const title = isEn ? s.titleEn : s.titleAr;
                    const alreadyHasCount = /(\(\d+|·\s*\d+)\s*(players?|لاعب)/i.test(title);
                    return (
                      <option key={s.id} value={s.id} className="bg-[#12161D] text-[#F4F5F7]">
                        {alreadyHasCount ? title : `${title} (${s.players.length})`}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </section>

          {/* Compact Engine Readiness & Build Diagnostics Card */}
          <section
            data-testid="engine-readiness-card"
            className="bg-[#12161D] border border-emerald-500/25 rounded-xl p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[11px] font-black text-emerald-300">
                {isEn ? 'Version & Engine Readiness' : 'الإصدار وجاهزية المحرك'}
              </h2>
              <span
                dir="ltr"
                className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#090B0E] border border-white/[0.08] text-[#CBD5E1]"
              >
                {diag?.fps ?? 0} FPS
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[10px]" dir="ltr">
              <div className="bg-[#090B0E] border border-white/[0.06] rounded-lg px-2 py-1">
                <div className="text-[9px] text-[#64748B]">Build</div>
                <div className="font-mono text-[#F4F5F7] truncate">{getAppBuildInfo().buildId}</div>
              </div>
              <div className="bg-[#090B0E] border border-white/[0.06] rounded-lg px-2 py-1">
                <div className="text-[9px] text-[#64748B]">Git SHA</div>
                <div className="font-mono text-amber-300 truncate">
                  {getAppBuildInfo().commitSha ?? 'N/A (no .git)'}
                </div>
              </div>
              <div className="bg-[#090B0E] border border-white/[0.06] rounded-lg px-2 py-1">
                <div className="text-[9px] text-[#64748B]">Renderer</div>
                <div className="font-mono text-[#F4F5F7] truncate">{diag?.engineBackend ?? 'Loading...'}</div>
              </div>
              <div className="bg-[#090B0E] border border-white/[0.06] rounded-lg px-2 py-1">
                <div className="text-[9px] text-[#64748B]">Rig / Model</div>
                <div className="font-mono text-[#F4F5F7] truncate">
                  {asset?.sourceType === 'skinned-humanoid'
                    ? 'Skinned GLB'
                    : asset?.sourceType === 'glb-import'
                      ? 'Imported GLB'
                      : asset?.sourceType ?? 'Loading'}
                </div>
              </div>
              <div className="bg-[#090B0E] border border-white/[0.06] rounded-lg px-2 py-1">
                <div className="text-[9px] text-[#64748B]">Clips / Bones</div>
                <div className="font-mono text-[#F4F5F7] truncate">
                  {asset?.animationClipNames.length ?? 0} / {asset?.boneCount ?? 0}
                </div>
              </div>
              <div className="bg-[#090B0E] border border-white/[0.06] rounded-lg px-2 py-1">
                <div className="text-[9px] text-[#64748B]">Ball / Errors</div>
                <div className="font-mono text-[#F4F5F7] truncate">
                  {ball?.possessionState ?? '—'} ·{' '}
                  <span className={(diag?.events ?? []).filter((e) => e.level === 'error').length > 0 ? 'text-red-400' : 'text-emerald-400'}>
                    {(diag?.events ?? []).filter((e) => e.level === 'error').length} err
                  </span>
                </div>
              </div>
            </div>
          </section>

          <section
            data-testid="player-motion-workbench"
            className="bg-[#12161D] border border-[#F5C518]/25 rounded-xl p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-black text-[#F5C518] inline-flex items-center gap-1.5">
                <Footprints className="w-3.5 h-3.5" />
                <span>{isEn ? 'MAYDAN Motion Lab' : 'مختبر حركة اللاعب'}</span>
              </h2>
              <span className="text-[10px] font-mono text-[#94A3B8]">
                {isMultiPlayer
                  ? `${actors.length} ${isEn ? 'actors' : 'لاعبين'}`
                  : isEn ? 'SINGLE ATHLETE' : 'لاعب فردي'}
              </span>
            </div>

            {/* Visual 3D Debug Overlay Toggles (works in both single & multi-player scenes) */}
            <div className="space-y-1">
              <div className="text-[9.5px] font-bold text-[#94A3B8]">
                {isEn ? '3D Debug Overlays' : 'طبقات الفحص ثلاثية الأبعاد'}
              </div>
              <div className="grid grid-cols-3 gap-1" dir="ltr">
                {(
                  [
                    { key: 'skeleton', label: isEn ? 'Skeleton' : 'الهيكل' },
                    { key: 'ik', label: 'Foot IK' },
                    { key: 'ballTrail', label: isEn ? 'Ball Trail' : 'مسار الكرة' },
                  ] as const
                ).map((item) => {
                  const active = snapshot?.debugOverlays?.[item.key] ?? false;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      data-testid={`overlay-toggle-${item.key}`}
                      aria-pressed={active}
                      onClick={() =>
                        engineRef.current?.setDebugOverlays({ [item.key]: !active })
                      }
                      className={`px-1.5 py-1 rounded text-[9.5px] font-bold border ${
                        active
                          ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                          : 'bg-[#090B0E] border-white/[0.08] text-[#CBD5E1] hover:border-white/25'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {!isMultiPlayer && (
              <div
                data-testid="motion-lab-actions"
                className="space-y-2"
              >
                {/* Live Player Role Switcher (changes kit & biomechanical posture) */}
                <div className="space-y-1">
                  <div className="text-[9.5px] font-bold text-[#94A3B8]">
                    {isEn ? 'Athlete Role & Kit' : 'مركز اللاعب والطقم'}
                  </div>
                  <div className="grid grid-cols-6 gap-1" dir="ltr">
                    {(['GK', 'CB', 'CDM', 'CM', 'RW', 'ST'] as PlayerRole[]).map((role) => {
                      const active = (snapshot?.primaryActorRole ?? 'CM') === role;
                      return (
                        <button
                          key={role}
                          type="button"
                          data-testid={`role-btn-${role}`}
                          aria-pressed={active}
                          onClick={() => engineRef.current?.setPrimaryActorRole(role)}
                          className={`py-1 rounded text-[9.5px] font-mono font-bold border ${
                            active
                              ? role === 'GK'
                                ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300'
                                : 'bg-[#F5C518] border-[#F5C518] text-[#090B0E]'
                              : 'bg-[#090B0E] border-white/[0.08] text-[#CBD5E1] hover:border-white/25'
                          }`}
                        >
                          {role}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {(
                  [
                    { id: 'attack', labelAr: 'الهجوم والتحكم', labelEn: 'Attack & Control' },
                    { id: 'aerial', labelAr: 'الكرات الهوائية', labelEn: 'Aerial' },
                    { id: 'defense', labelAr: 'الدفاع', labelEn: 'Defense' },
                    { id: 'goalkeeper', labelAr: 'حراسة المرمى', labelEn: 'Goalkeeper' },
                  ] as Array<{ id: MotionLabActionGroup; labelAr: string; labelEn: string }>
                ).map((group) => {
                  const items = MOTION_LAB_ACTIONS.filter((a) => a.group === group.id);
                  return (
                    <div key={group.id} className="space-y-1">
                      <div className="text-[10px] font-bold text-[#94A3B8]">
                        {isEn ? group.labelEn : group.labelAr}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {items.map((action, idx) => {
                          const isLoneLast = items.length % 2 === 1 && idx === items.length - 1;
                          const badge =
                            action.provenance === 'mocap'
                              ? 'MOCAP'
                              : action.provenance === 'hybrid'
                                ? 'HYB'
                                : 'PROC';
                          return (
                            <button
                              key={action.id}
                              type="button"
                              data-testid={`motion-action-${action.id}`}
                              onClick={() =>
                                engineRef.current?.triggerAction(action.id, false, {
                                  autoFeedBall: Boolean(action.incomingBall),
                                })
                              }
                              className={`${isLoneLast ? 'col-span-2 ' : ''}px-2 py-1.5 rounded-lg bg-[#090B0E] hover:bg-[#191F29] border border-white/[0.1] hover:border-[#F5C518]/50 text-[10px] font-bold text-[#F4F5F7] flex items-center justify-between gap-1 text-start`}
                            >
                              <span className="truncate">{isEn ? action.labelEn : action.labelAr}</span>
                              <span
                                dir="ltr"
                                className={`text-[8px] font-mono px-1 rounded shrink-0 ${
                                  badge === 'MOCAP'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : badge === 'HYB'
                                      ? 'bg-sky-500/20 text-sky-300'
                                      : 'bg-amber-500/20 text-amber-300'
                                }`}
                              >
                                {badge}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {/* Extra real engine skill triggers */}
                <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/[0.06]">
                  <button
                    type="button"
                    data-testid="motion-action-lofted-pass"
                    onClick={() => engineRef.current?.triggerLoftedPass()}
                    className="px-2 py-1.5 rounded-lg bg-[#090B0E] hover:bg-[#191F29] border border-white/[0.1] hover:border-[#F5C518]/50 text-[10px] font-bold text-[#F4F5F7] flex items-center justify-between gap-1 text-start"
                  >
                    <span className="truncate">{isEn ? 'Lofted Pass' : 'تمريرة عالية'}</span>
                    <span dir="ltr" className="text-[8px] font-mono px-1 rounded shrink-0 bg-emerald-500/20 text-emerald-300">
                      MOCAP
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="motion-action-volley"
                    onClick={() => engineRef.current?.triggerVolley()}
                    className="px-2 py-1.5 rounded-lg bg-[#090B0E] hover:bg-[#191F29] border border-white/[0.1] hover:border-[#F5C518]/50 text-[10px] font-bold text-[#F4F5F7] flex items-center justify-between gap-1 text-start"
                  >
                    <span className="truncate">{isEn ? 'Volley Strike' : 'تسديدة على الطائر'}</span>
                    <span dir="ltr" className="text-[8px] font-mono px-1 rounded shrink-0 bg-sky-500/20 text-sky-300">
                      HYB
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="motion-action-jump-land"
                    onClick={() => engineRef.current?.playClip('UAL_Jump_Land')}
                    className="px-2 py-1.5 rounded-lg bg-[#090B0E] hover:bg-[#191F29] border border-white/[0.1] hover:border-[#F5C518]/50 text-[10px] font-bold text-[#F4F5F7] flex items-center justify-between gap-1 text-start"
                  >
                    <span className="truncate">{isEn ? 'Jump / Land' : 'قفز وهبوط'}</span>
                    <span dir="ltr" className="text-[8px] font-mono px-1 rounded shrink-0 bg-emerald-500/20 text-emerald-300">
                      UAL
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="motion-action-stop"
                    onClick={() => {
                      setWalkHeld(false);
                      setSprintHeld(false);
                      setJockeyHeld(false);
                      engineRef.current?.stopPrimaryActor();
                    }}
                    className="px-2 py-1.5 rounded-lg bg-[#090B0E] hover:bg-[#191F29] border border-white/[0.1] hover:border-[#F5C518]/50 text-[10px] font-bold text-[#F4F5F7] flex items-center justify-between gap-1 text-start"
                  >
                    <span className="truncate">{isEn ? 'Stop / Brake' : 'توقف / فرملة'}</span>
                    <span dir="ltr" className="text-[8px] font-mono px-1 rounded shrink-0 bg-white/10 text-[#CBD5E1]">
                      CTRL
                    </span>
                  </button>
                </div>

                <div className="pt-1 border-t border-white/[0.06] space-y-1">
                  <div className="text-[10px] font-bold text-[#94A3B8]">
                    {isEn ? 'Ball Feed (Test Incoming Physics)' : 'إرسال كرة اختبارية'}
                  </div>
                  <div className="grid grid-cols-4 gap-1" dir="ltr">
                    {(
                      [
                        { kind: 'ground', label: 'Ground' },
                        { kind: 'high', label: 'High' },
                        { kind: 'shot-left', label: 'Shot L' },
                        { kind: 'shot-right', label: 'Shot R' },
                      ] as Array<{ kind: IncomingBallKind; label: string }>
                    ).map((feed) => (
                      <button
                        key={feed.kind}
                        type="button"
                        data-testid={`ball-feed-${feed.kind}`}
                        onClick={() => engineRef.current?.launchIncomingBall(feed.kind)}
                        className="px-1.5 py-1 rounded bg-[#161B24] hover:bg-[#1E2531] border border-white/[0.08] text-[9px] font-bold text-[#CBD5E1]"
                      >
                        {feed.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Active Multi-Player Actor Roster + Camera Focus Tracking */}
            {isMultiPlayer && actors.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-[#94A3B8]">
                  <span>{isEn ? 'Track Focus:' : 'تتبّع الكاميرا:'}</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      aria-pressed={snapshot?.focusActorId === 'centroid'}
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
                      aria-pressed={snapshot?.focusActorId === 'ball'}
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
                      aria-pressed={snapshot?.focusActorId === a.id}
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

            {/* Live single-player movement controls */}
            {!isMultiPlayer && (
              <div className="space-y-2.5 pt-1 border-t border-white/[0.06]">
                <select
                  aria-label={isEn ? 'Football Drill' : 'التمرين الكروي'}
                  data-testid="drill-selector"
                  value={loc?.activeDrillId ?? 'free-roam'}
                  onChange={(e) => engineRef.current?.setDrill(e.target.value as FootballDrillId)}
                  className="w-full bg-[#090B0E] border border-white/[0.12] rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-[#F4F5F7] focus:outline-none focus:border-[#F5C518]"
                >
                  {PLAYER_WORKBENCH_DRILLS.map((d) => (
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
                      aria-pressed={walkHeld}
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
                      aria-pressed={sprintHeld}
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
                      aria-pressed={jockeyHeld}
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

          <details
            data-testid="engine-tools-details"
            className="rounded-xl border border-white/[0.08] bg-[#12161D] p-3"
          >
            <summary className="cursor-pointer select-none text-xs font-black text-[#CBD5E1]">
              {isEn ? 'Rig, Animation & Engine Diagnostics' : 'إعدادات الهيكل والحركات وتشخيص المحرك'}
            </summary>
            <div className="space-y-3 pt-3">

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
                aria-pressed={snapshot?.footIkEnabled ?? true}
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
                    aria-pressed={isSelected}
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
            </div>
          </details>
        </aside>
      </div>
    </div>
  );
};

export default HumanMotionWorkspace;
