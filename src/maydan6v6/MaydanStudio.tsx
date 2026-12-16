import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Gauge,
  Image as ImageIcon,
  Loader2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BeatEndsTuple,
  DEFAULT_SFX_VOLUME,
  DEFAULT_VOICE_SPEED,
  EXPORT_FPS,
  MAX_VOICE_SPEED,
  MIN_VOICE_SPEED,
  SceneSchedule,
  TARGET_AUDIO_SAMPLE_RATE,
  VOICE_SPEED_STEP,
  WATERMARK_HANDLE,
  applySyncOffsetToBeats,
  applySyncOffsetToSchedule,
  clampVoiceSpeed,
  computeScriptSplitRatios,
  getTotalDuration,
  normalizeBeatEnds,
  parseSubtitlesLines,
  scaleScheduleBySpeed,
  scheduleFromBeatEnds,
  scheduleToBeatEnds,
} from './beats';
import {
  MaydanAudioEngine,
  buildScheduledSfx,
  findCrossedSfxCues,
} from './audioEngine';
import { evaluateMaydanFrame } from './choreography';
import { evaluateMaydan5v5Frame } from './choreography5v5';
import {
  evaluateBlindSideCoverFrame,
  evaluateMaydanBlindSideFrame,
} from './choreographyBlindSide';
import {
  evaluateMaydanPosition001Frame,
  evaluatePosition001CoverFrame,
} from './choreographyPosition001';
import {
  evaluate7v7_321CoverFrame,
  evaluateMaydan7v7_321Frame,
} from './choreography7v7_321';
import {
  evaluate8v8_331CoverFrame,
  evaluateMaydan8v8_331Frame,
} from './choreography8v8_331';
import {
  evaluate7v7Break231CoverFrame,
  evaluateMaydan7v7Break231Frame,
} from './choreography7v7Break231';
import {
  VIRAL_3ROLES_COLD_OPEN_SEC,
  VIRAL_3ROLES_FIXED_FPS,
  VIRAL_3ROLES_TAIL_LOOP_SEC,
  evaluateMaydanViral3RolesFrame,
  evaluateViral3RolesCoverFrame,
} from './choreographyViral3Roles';
import {
  BUILD_OUT_331_DEFAULT_SPEED,
  BUILD_OUT_331_LOOP_TAIL_SEC,
  BuildOut331PitchFormat,
  evaluateBuildOut331CoverFrame,
  evaluateMaydanBuildOut331Frame,
} from './choreographyBuildOut331';
import {
  evaluateMaydanSidelineTrapFrame,
  evaluateSidelineTrapCoverFrame,
} from './choreographySidelineTrap6v6';
import {
  evaluateMaydanPedriBellinghamFrame,
  evaluatePedriBellinghamCoverFrame,
} from './choreographyPedriBellingham';
import {
  ClassicStudioLanguage,
  getLocalizedClassicPreset,
  localizeClassicFrame,
} from './classicEnglish';
import {
  Mp4ExportProgress,
  downloadMp4Blob,
  exportMaydanMp4,
  isWebCodecsMp4Supported,
} from './mp4Exporter';
import {
  ASPECT_RATIO_CONFIGS,
  AspectRatioId,
  BUILD_OUT_331_STYLE_PROMPTS,
  FC_VIRAL_3ROLES_STYLE_PROMPTS,
  MAYDAN_PRESETS,
  MaydanPresetId,
  PRESET_LIST,
} from './presets';
import { Maydan3DPitchCanvas } from './Maydan3DPitchCanvas';
import { renderMaydanFrame } from './renderer';
import {
  MAYDAN_TTS_VOICES,
  MaydanTtsVoice,
  combineSceneScriptsForSingleTts,
  generateMaydanFullVoiceover,
  tightenViralClipSilenceFloat32,
} from './ttsClient';

function getDefaultSpeedForPreset(id: MaydanPresetId): number {
  if (id === 'build-out-331') return BUILD_OUT_331_DEFAULT_SPEED;
  if (id === 'fc-viral-3roles') return 1.15;
  if (id === '7v7-break-231') return 1.1;
  return DEFAULT_VOICE_SPEED;
}

function getDefaultVoiceForPreset(id: MaydanPresetId): MaydanTtsVoice {
  if (id === 'build-out-331') return 'Orus';
  return 'Fenrir';
}

interface LoadedVoiceInfo {
  name: string;
  durationSec: number;
  trimmedLeadingSec: number;
  trimmedTrailingSec?: number;
}

function formatSec(sec: number): string {
  return `${Math.max(0, sec).toFixed(1)}s`;
}

function getProjectStorageKey(
  id: MaydanPresetId,
  language: ClassicStudioLanguage = 'ar'
): string | null {
  const prefix = language === 'en' ? 'maydan-project:en:' : 'maydan-project:';
  if (id === 'build-out-331') return `${prefix}build-out-331`;
  if (id === 'fc-viral-3roles') return `${prefix}fc-viral-3roles`;
  if (id === 'blind-side-001') return `${prefix}blind-side-001`;
  if (id === 'position-001') return `${prefix}position-001`;
  if (id === '7v7-321') return `${prefix}7v7-321`;
  if (id === '8v8-331') return `${prefix}8v8-331`;
  if (id === '7v7-break-231') return `${prefix}7v7-break-231`;
  if (id === 'sideline-trap-6v6') return `${prefix}sideline-trap-6v6`;
  if (id === 'pedri-vs-bellingham') return `${prefix}pedri-vs-bellingham`;
  return null;
}

interface SavedEditableProject {
  sceneScripts: string[];
  subtitlesText: string;
  beatEnds: BeatEndsTuple;
  captionText: string;
}

function loadSavedProject(
  id: MaydanPresetId,
  language: ClassicStudioLanguage = 'ar'
): SavedEditableProject | null {
  const key = getProjectStorageKey(id, language);
  if (!key || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedEditableProject>;
    const defaults = MAYDAN_PRESETS[id];
    const localized = getLocalizedClassicPreset(id, language);
    if (
      !Array.isArray(parsed.sceneScripts) ||
      parsed.sceneScripts.length !== defaults.scenes.length ||
      typeof parsed.subtitlesText !== 'string' ||
      !Array.isArray(parsed.beatEnds) ||
      parsed.beatEnds.length !== defaults.scenes.length
    ) {
      return null;
    }
    return {
      sceneScripts: parsed.sceneScripts.map((s) => String(s)),
      subtitlesText: parsed.subtitlesText,
      beatEnds: normalizeBeatEnds(parsed.beatEnds.map(Number), defaults.defaultBeatEnds),
      captionText:
        typeof parsed.captionText === 'string'
          ? parsed.captionText
          : (localized.publishMeta?.caption ?? ''),
    };
  } catch {
    return null;
  }
}

function saveEditableProject(
  id: MaydanPresetId,
  data: SavedEditableProject,
  language: ClassicStudioLanguage = 'ar'
): void {
  const key = getProjectStorageKey(id, language);
  if (!key || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function getInitialPresetFromUrl(): MaydanPresetId {
  if (typeof window === 'undefined') return '7v7-231';
  const raw = new URLSearchParams(window.location.search).get('preset');
  if (raw === 'build-out-331') return 'build-out-331';
  if (raw === 'fc-viral-3roles') return 'fc-viral-3roles';
  if (raw === '7v7-break-231') return '7v7-break-231';
  if (raw === '8v8-331') return '8v8-331';
  if (raw === '7v7-321') return '7v7-321';
  if (raw === 'position-001') return 'position-001';
  if (raw === 'blind-side-001') return 'blind-side-001';
  if (raw === '5v5-121') return '5v5-121';
  if (raw === 'sideline-trap-6v6') return 'sideline-trap-6v6';
  if (raw === 'pedri-vs-bellingham') return 'pedri-vs-bellingham';
  return '7v7-231';
}

function getInitialAspectRatioFromUrl(): AspectRatioId {
  if (typeof window === 'undefined') return '9:16';
  const raw = new URLSearchParams(window.location.search).get('ar');
  if (raw === '4:5' || raw === '16:9') return raw;
  return '9:16';
}

function getInitialTimeFromUrl(maxDur: number): number {
  if (typeof window === 'undefined') return 0;
  const raw = new URLSearchParams(window.location.search).get('t');
  if (!raw) return 0;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(maxDur, parsed));
}

export interface MaydanStudioProps {
  language?: ClassicStudioLanguage;
  onLanguageChange?: (lang: ClassicStudioLanguage) => void;
}

export function MaydanStudio({
  language: controlledLanguage,
  onLanguageChange,
}: MaydanStudioProps = {}): React.ReactElement {
  const [internalLanguage, setInternalLanguage] = useState<ClassicStudioLanguage>(
    controlledLanguage ?? 'ar'
  );
  const language: ClassicStudioLanguage = controlledLanguage ?? internalLanguage;
  const isEn = language === 'en';
  const handleSelectLanguage = useCallback(
    (nextLang: ClassicStudioLanguage) => {
      if (nextLang === language) return;
      if (onLanguageChange) {
        onLanguageChange(nextLang);
      } else {
        setInternalLanguage(nextLang);
      }
    },
    [language, onLanguageChange]
  );
  const initialPresetId = useMemo(() => getInitialPresetFromUrl(), []);
  const initialSavedProject = useMemo(
    () => loadSavedProject(initialPresetId, language),
    [initialPresetId, language]
  );

  const [presetId, setPresetId] = useState<MaydanPresetId>(initialPresetId);
  const [buildOutFormat, setBuildOutFormat] = useState<BuildOut331PitchFormat>('8v8');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioId>(() => getInitialAspectRatioFromUrl());

  const activePreset = MAYDAN_PRESETS[presetId];
  const localizedPreset = useMemo(
    () => getLocalizedClassicPreset(presetId, language),
    [presetId, language]
  );
  const aspectCfg = ASPECT_RATIO_CONFIGS[aspectRatio];

  const [beatEnds, setBeatEnds] = useState<BeatEndsTuple>(() =>
    initialSavedProject
      ? [...initialSavedProject.beatEnds]
      : [...MAYDAN_PRESETS[initialPresetId].defaultBeatEnds]
  );
  const [baseSchedule, setBaseSchedule] = useState<SceneSchedule | null>(null);
  const [beatDrafts, setBeatDrafts] = useState<string[]>(() =>
    (initialSavedProject
      ? initialSavedProject.beatEnds
      : MAYDAN_PRESETS[initialPresetId].defaultBeatEnds
    ).map((v) => v.toFixed(1))
  );

  const [syncOffsetSec, setSyncOffsetSec] = useState<number>(0);
  const [voiceSpeed, setVoiceSpeed] = useState<number>(() =>
    getDefaultSpeedForPreset(initialPresetId)
  );
  const activeFps = presetId === 'fc-viral-3roles' ? VIRAL_3ROLES_FIXED_FPS : EXPORT_FPS;

  const activeSchedule = useMemo<SceneSchedule>(() => {
    const baseWithOffset = baseSchedule
      ? applySyncOffsetToSchedule(baseSchedule, syncOffsetSec)
      : scheduleFromBeatEnds(applySyncOffsetToBeats(beatEnds, syncOffsetSec));
    if (baseSchedule) {
      return scaleScheduleBySpeed(baseWithOffset, voiceSpeed);
    }
    const defaultSpeedForPreset = getDefaultSpeedForPreset(presetId);
    return scaleScheduleBySpeed(baseWithOffset, voiceSpeed / defaultSpeedForPreset);
  }, [baseSchedule, beatEnds, syncOffsetSec, voiceSpeed, presetId]);

  const effectiveBeatEnds = useMemo(
    () => scheduleToBeatEnds(activeSchedule),
    [activeSchedule]
  );

  const totalDuration = useMemo(() => getTotalDuration(activeSchedule), [activeSchedule]);

  const [currentTime, setCurrentTime] = useState<number>(() =>
    getInitialTimeFromUrl(MAYDAN_PRESETS[initialPresetId].defaultTotalDurationSec)
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [loop, setLoop] = useState<boolean>(true);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);

  const [sfxVolume, setSfxVolume] = useState<number>(DEFAULT_SFX_VOLUME);
  const [lastNonZeroSfx, setLastNonZeroSfx] = useState<number>(DEFAULT_SFX_VOLUME);
  const [microSfxEnabled, setMicroSfxEnabled] = useState<boolean>(true);
  const [cutoutUrls, setCutoutUrls] = useState<Record<'cutout-right' | 'cutout-left', string | null>>({
    'cutout-right': null,
    'cutout-left': null,
  });
  const [cutoutImages, setCutoutImages] = useState<Record<string, HTMLImageElement | null>>({});
  const [showSubtitles, setShowSubtitles] = useState<boolean>(true);
  const [subtitlesText, setSubtitlesText] = useState<string>(() =>
    initialSavedProject
      ? initialSavedProject.subtitlesText
      : getLocalizedClassicPreset(initialPresetId, language).defaultSubtitlesText
  );
  const [waveformPeaks, setWaveformPeaks] = useState<number[] | null>(null);

  const [sceneScripts, setSceneScripts] = useState<string[]>(() =>
    initialSavedProject
      ? [...initialSavedProject.sceneScripts]
      : [...getLocalizedClassicPreset(initialPresetId, language).defaultScripts]
  );
  const [captionText, setCaptionText] = useState<string>(() =>
    initialSavedProject
      ? initialSavedProject.captionText
      : (getLocalizedClassicPreset(initialPresetId, language).publishMeta?.caption ?? '')
  );
  const [copiedTarget, setCopiedTarget] = useState<'caption' | 'comment' | 'hashtags' | string | null>(null);

  const [aiVoice, setAiVoice] = useState<MaydanTtsVoice>(() =>
    getDefaultVoiceForPreset(initialPresetId)
  );
  const [isGeneratingAiVoice, setIsGeneratingAiVoice] = useState<boolean>(false);
  const [aiProgressText, setAiProgressText] = useState<string | null>(null);
  const [aiVoiceError, setAiVoiceError] = useState<string | null>(null);
  const [aiWavBlob, setAiWavBlob] = useState<Blob | null>(null);
  const [aiWavUrl, setAiWavUrl] = useState<string | null>(null);

  const [voiceInfo, setVoiceInfo] = useState<LoadedVoiceInfo | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isLoadingVoice, setIsLoadingVoice] = useState<boolean>(false);
  const [isAuditioningVoice, setIsAuditioningVoice] = useState<boolean>(false);

  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<Mp4ExportProgress | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportSuccessMsg, setExportSuccessMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const coverCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<MaydanAudioEngine | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Refs synced for smooth 60fps RAF loop without tearing down effect
  const isPlayingRef = useRef<boolean>(false);
  const loopRef = useRef<boolean>(loop);
  const voiceSpeedRef = useRef<number>(voiceSpeed);
  const timeRef = useRef<number>(currentTime);
  const presetIdRef = useRef<MaydanPresetId>(presetId);
  const buildOutFormatRef = useRef<BuildOut331PitchFormat>(buildOutFormat);
  const languageRef = useRef<ClassicStudioLanguage>(language);
  const prevLanguageRef = useRef<ClassicStudioLanguage>(language);
  const aspectCfgRef = useRef(aspectCfg);
  const activeScheduleRef = useRef<SceneSchedule>(activeSchedule);
  const subtitleLinesRef = useRef<string[]>([]);
  const showSubtitlesRef = useRef<boolean>(showSubtitles);
  const cutoutImagesRef = useRef<Record<string, HTMLImageElement | null>>(cutoutImages);
  const cuesRef = useRef(
    buildScheduledSfx(MAYDAN_PRESETS[getInitialPresetFromUrl()].defaultBeatEnds, getInitialPresetFromUrl(), {
      microSfxEnabled: true,
    })
  );

  const subtitleLines = useMemo(
    () => parseSubtitlesLines(subtitlesText, activePreset.scenes.length),
    [subtitlesText, activePreset.scenes.length]
  );
  const visibleSceneList = activePreset.scenes;
  const scheduledCues = useMemo(
    () => buildScheduledSfx(activeSchedule, presetId, { microSfxEnabled }),
    [activeSchedule, presetId, microSfxEnabled]
  );

  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  useEffect(() => {
    voiceSpeedRef.current = voiceSpeed;
  }, [voiceSpeed]);

  useEffect(() => {
    presetIdRef.current = presetId;
  }, [presetId]);

  useEffect(() => {
    buildOutFormatRef.current = buildOutFormat;
  }, [buildOutFormat]);

  languageRef.current = language;

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    aspectCfgRef.current = aspectCfg;
  }, [aspectCfg]);

  useEffect(() => {
    activeScheduleRef.current = activeSchedule;
    cuesRef.current = scheduledCues;
  }, [activeSchedule, scheduledCues]);

  useEffect(() => {
    subtitleLinesRef.current = subtitleLines;
  }, [subtitleLines]);

  useEffect(() => {
    showSubtitlesRef.current = showSubtitles;
  }, [showSubtitles]);

  useEffect(() => {
    cutoutImagesRef.current = cutoutImages;
  }, [cutoutImages]);

  const getAudioEngine = useCallback((): MaydanAudioEngine => {
    if (!audioRef.current) {
      audioRef.current = new MaydanAudioEngine();
      audioRef.current.setPresetId(presetIdRef.current);
    }
    return audioRef.current;
  }, []);

  const drawAtTime = useCallback((t: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    const dims = aspectCfgRef.current;
    const rawFrame =
      presetIdRef.current === 'build-out-331'
        ? evaluateMaydanBuildOut331Frame(t, activeScheduleRef.current, subtitleLinesRef.current, {
            pitchFormat: buildOutFormatRef.current,
          })
        : presetIdRef.current === 'sideline-trap-6v6'
          ? evaluateMaydanSidelineTrapFrame(t, activeScheduleRef.current, subtitleLinesRef.current)
          : presetIdRef.current === 'pedri-vs-bellingham'
            ? evaluateMaydanPedriBellinghamFrame(t, activeScheduleRef.current, subtitleLinesRef.current)
            : presetIdRef.current === 'fc-viral-3roles'
              ? evaluateMaydanViral3RolesFrame(t, activeScheduleRef.current, subtitleLinesRef.current)
              : presetIdRef.current === '7v7-break-231'
                ? evaluateMaydan7v7Break231Frame(t, activeScheduleRef.current, subtitleLinesRef.current)
                : presetIdRef.current === '8v8-331'
                  ? evaluateMaydan8v8_331Frame(t, activeScheduleRef.current, subtitleLinesRef.current)
                  : presetIdRef.current === '7v7-321'
                    ? evaluateMaydan7v7_321Frame(t, activeScheduleRef.current, subtitleLinesRef.current)
                    : presetIdRef.current === 'position-001'
                      ? evaluateMaydanPosition001Frame(t, activeScheduleRef.current, subtitleLinesRef.current)
                      : presetIdRef.current === 'blind-side-001'
                        ? evaluateMaydanBlindSideFrame(t, activeScheduleRef.current, subtitleLinesRef.current)
                        : presetIdRef.current === '5v5-121'
                          ? evaluateMaydan5v5Frame(t, activeScheduleRef.current, subtitleLinesRef.current)
                          : evaluateMaydanFrame(t, activeScheduleRef.current, subtitleLinesRef.current);
    const frame = localizeClassicFrame(rawFrame, languageRef.current);
    const totalScenes = MAYDAN_PRESETS[presetIdRef.current]?.scenes.length ?? 6;
    const computedSceneTag =
      frame.broadcastHud?.sceneTag ||
      `${languageRef.current === 'en' ? 'Scene' : 'السيناريو'} ${frame.sceneIndex + 1}/${totalScenes}`;
    const localizedPreset = getLocalizedClassicPreset(presetIdRef.current, languageRef.current);
    const computedSceneTitle = localizedPreset.sceneLabels[frame.sceneIndex] ?? '';
    renderMaydanFrame(ctx, frame, {
      showSubtitles: showSubtitlesRef.current,
      width: dims.width,
      height: dims.height,
      playerImages: cutoutImagesRef.current,
      studioBroadcastMode: true,
      sceneTag: computedSceneTag,
      sceneTitle: computedSceneTitle,
    });
  }, []);

  // Re-render current frame whenever static visual parameters change or fonts finish loading
  useEffect(() => {
    drawAtTime(timeRef.current);
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) drawAtTime(timeRef.current);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [
    drawAtTime,
    activeSchedule,
    subtitleLines,
    showSubtitles,
    presetId,
    buildOutFormat,
    aspectCfg,
    language,
    cutoutImages,
  ]);

  // Render live 9:16 Cover Art preview when a standalone publishable project is active and sidebar is open
  useEffect(() => {
    if (
      (presetId !== 'build-out-331' &&
        presetId !== 'sideline-trap-6v6' &&
        presetId !== 'pedri-vs-bellingham' &&
        presetId !== 'fc-viral-3roles' &&
        presetId !== 'blind-side-001' &&
        presetId !== 'position-001' &&
        presetId !== '7v7-321' &&
        presetId !== '8v8-331' &&
        presetId !== '7v7-break-231') ||
      !sidebarOpen
    ) {
      return;
    }
    const renderCover = () => {
      const coverCanvas = coverCanvasRef.current;
      if (!coverCanvas) return;
      const ctx = coverCanvas.getContext('2d', { alpha: false });
      if (!ctx) return;
      const rawCoverFrame =
        presetId === 'build-out-331'
          ? evaluateBuildOut331CoverFrame(buildOutFormat)
          : presetId === 'sideline-trap-6v6'
            ? evaluateSidelineTrapCoverFrame()
            : presetId === 'pedri-vs-bellingham'
              ? evaluatePedriBellinghamCoverFrame()
              : presetId === 'fc-viral-3roles'
                ? evaluateViral3RolesCoverFrame()
                : presetId === '7v7-break-231'
                  ? evaluate7v7Break231CoverFrame()
                  : presetId === '8v8-331'
                    ? evaluate8v8_331CoverFrame()
                    : presetId === '7v7-321'
                      ? evaluate7v7_321CoverFrame()
                      : presetId === 'position-001'
                        ? evaluatePosition001CoverFrame()
                        : evaluateBlindSideCoverFrame();
      const coverFrame = localizeClassicFrame(rawCoverFrame, language);
      renderMaydanFrame(ctx, coverFrame, {
        showSubtitles: false,
        width: 1080,
        height: 1920,
        playerImages: cutoutImages,
        studioBroadcastMode: true,
        sceneTag: coverFrame.broadcastHud?.sceneTag ?? (language === 'en' ? 'Cover' : 'غلاف'),
      });
    };
    renderCover();
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) renderCover();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [presetId, buildOutFormat, sidebarOpen, language, cutoutImages]);

  // Persist standalone editable project settings automatically in localStorage per project ID & language
  useEffect(() => {
    if (!getProjectStorageKey(presetId, language)) return;
    if (prevLanguageRef.current !== language) return;
    saveEditableProject(
      presetId,
      {
        sceneScripts,
        subtitlesText,
        beatEnds,
        captionText,
      },
      language
    );
  }, [presetId, language, sceneScripts, subtitlesText, beatEnds, captionText]);

  // React smoothly whenever the existing global AR / EN toggle switches language
  useEffect(() => {
    if (prevLanguageRef.current === language) return;
    prevLanguageRef.current = language;
    isPlayingRef.current = false;
    setIsPlaying(false);
    setIsAuditioningVoice(false);
    audioRef.current?.stopPlayback();
    audioRef.current?.clearVoice();
    setVoiceInfo(null);
    setWaveformPeaks(null);
    setAiWavBlob(null);
    setAiWavUrl(null);
    setAiVoiceError(null);
    setVoiceError(null);
    setExportSuccessMsg(null);
    setExportError(null);

    const saved = loadSavedProject(presetId, language);
    const loc = getLocalizedClassicPreset(presetId, language);
    setSceneScripts(saved ? [...saved.sceneScripts] : [...loc.defaultScripts]);
    setSubtitlesText(saved ? saved.subtitlesText : loc.defaultSubtitlesText);
    if (loc.publishMeta) {
      setCaptionText(saved?.captionText ?? loc.publishMeta.caption);
    }
  }, [language, presetId]);

  // Keep AudioEngine volume & active preset synced
  useEffect(() => {
    audioRef.current?.setSfxVolume(sfxVolume);
  }, [sfxVolume]);

  useEffect(() => {
    audioRef.current?.setPresetId(presetId);
  }, [presetId]);

  // Clean up audio on unmount
  useEffect(() => {
    return () => {
      audioRef.current?.stopPlayback();
      exportAbortRef.current?.abort();
    };
  }, []);

  // Revoke previous AI WAV object URL when replaced or unmounted
  useEffect(() => {
    return () => {
      if (aiWavUrl) {
        URL.revokeObjectURL(aiWavUrl);
      }
    };
  }, [aiWavUrl]);

  // Clamp currentTime if duration shrinks
  useEffect(() => {
    if (timeRef.current > totalDuration) {
      timeRef.current = totalDuration;
      setCurrentTime(totalDuration);
      drawAtTime(totalDuration);
    }
  }, [totalDuration, drawAtTime]);

  const stopPlayback = useCallback(() => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    audioRef.current?.stopPlayback();
  }, []);

  const syncAudioEngineSpeedNow = useCallback((speed: number) => {
    const engine = audioRef.current;
    if (!engine?.hasVoiceLoaded()) return;
    const updated = engine.ensureVoiceSpeed(speed);
    if (updated) {
      setAiWavBlob(updated.wavBlob);
      setAiWavUrl(URL.createObjectURL(updated.wavBlob));
      setVoiceInfo((prev) =>
        prev ? { ...prev, durationSec: updated.durationSec } : prev
      );
    }
  }, []);

  // Re-bake pitch-preserved 48kHz voice buffer smoothly whenever the manual speed slider moves
  useEffect(() => {
    if (!voiceInfo) return;
    const timer = window.setTimeout(() => {
      syncAudioEngineSpeedNow(voiceSpeed);
    }, 110);
    return () => window.clearTimeout(timer);
  }, [voiceSpeed, voiceInfo, syncAudioEngineSpeedNow]);

  const handleVoiceSpeedChange = useCallback(
    (nextRaw: number) => {
      const nextSpeed = clampVoiceSpeed(nextRaw);
      const prevSpeed = voiceSpeedRef.current;
      if (Math.abs(nextSpeed - prevSpeed) < 0.001) return;
      if (isPlayingRef.current) {
        stopPlayback();
      }
      if (isAuditioningVoice) {
        audioRef.current?.stopVoicePreview();
        setIsAuditioningVoice(false);
      }
      // Keep playhead at the exact same relative position along the video
      const scaledTime = Number(((timeRef.current * prevSpeed) / nextSpeed).toFixed(3));
      voiceSpeedRef.current = nextSpeed;
      setVoiceSpeed(nextSpeed);
      timeRef.current = scaledTime;
      setCurrentTime(scaledTime);
    },
    [isAuditioningVoice, stopPlayback]
  );

  const startPlayback = useCallback(async () => {
    setIsAuditioningVoice(false);
    const engine = getAudioEngine();
    await engine.ensureContext();
    engine.setPresetId(presetIdRef.current);
    engine.setSfxVolume(sfxVolume);
    syncAudioEngineSpeedNow(voiceSpeedRef.current);

    const dur = getTotalDuration(activeScheduleRef.current);
    if (timeRef.current >= dur - 0.05) {
      timeRef.current = 0;
      setCurrentTime(0);
    }

    engine.startPlaybackAt(timeRef.current, () => {
      if (!loopRef.current && isPlayingRef.current) {
        const endDur = getTotalDuration(activeScheduleRef.current);
        timeRef.current = endDur;
        drawAtTime(endDur);
        setCurrentTime(endDur);
        stopPlayback();
      }
    });
    isPlayingRef.current = true;
    setIsPlaying(true);
  }, [drawAtTime, getAudioEngine, sfxVolume, stopPlayback, syncAudioEngineSpeedNow]);

  const togglePlay = useCallback(() => {
    if (isPlayingRef.current) {
      stopPlayback();
    } else {
      void startPlayback();
    }
  }, [startPlayback, stopPlayback]);

  // Smooth 60fps preview loop locked strictly to the hardware AudioContext clock when active
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastStamp = performance.now();
    let lastUiSync = lastStamp;

    const tick = (now: number) => {
      if (!isPlayingRef.current) return;
      const dt = Math.min(0.1, Math.max(0, (now - lastStamp) / 1000));
      lastStamp = now;

      const dur = getTotalDuration(activeScheduleRef.current);
      const prevT = timeRef.current;
      const hwClockSec = audioRef.current?.getHardwarePlaybackTimeSec();
      let nextT =
        hwClockSec !== null && hwClockSec !== undefined ? hwClockSec : prevT + dt;

      if (nextT >= dur) {
        if (loopRef.current) {
          const tailCues = findCrossedSfxCues(prevT, dur, cuesRef.current);
          for (const cue of tailCues) {
            audioRef.current?.triggerSfxNow(cue.type);
          }
          nextT = 0;
          audioRef.current?.startPlaybackAt(0);
        } else {
          nextT = dur;
          timeRef.current = nextT;
          drawAtTime(nextT);
          setCurrentTime(nextT);
          stopPlayback();
          return;
        }
      } else {
        const crossed = findCrossedSfxCues(prevT, nextT, cuesRef.current);
        for (const cue of crossed) {
          audioRef.current?.triggerSfxNow(cue.type);
        }
      }

      timeRef.current = nextT;
      drawAtTime(nextT);

      if (now - lastUiSync >= 66) {
        lastUiSync = now;
        setCurrentTime(nextT);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, drawAtTime, stopPlayback]);

  // Spacebar play/pause when not typing in an input or textarea
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay]);

  const seekTo = useCallback(
    (sec: number) => {
      const dur = getTotalDuration(activeScheduleRef.current);
      const clamped = Math.max(0, Math.min(dur, sec));
      timeRef.current = clamped;
      setCurrentTime(clamped);
      drawAtTime(clamped);
      if (isPlayingRef.current) {
        audioRef.current?.startPlaybackAt(clamped, () => {
          if (!loopRef.current && isPlayingRef.current) {
            const endDur = getTotalDuration(activeScheduleRef.current);
            timeRef.current = endDur;
            drawAtTime(endDur);
            setCurrentTime(endDur);
            stopPlayback();
          }
        });
      }
    },
    [drawAtTime, stopPlayback]
  );

  const handleRestart = useCallback(() => {
    seekTo(0);
  }, [seekTo]);

  const jumpToScene = useCallback(
    (sceneIdx: number) => {
      const win = activeSchedule.scenes[sceneIdx];
      const start = win?.startSec ?? 0;
      const end = win?.endSec ?? totalDuration;
      const previewOffset = Math.min(0.9, (end - start) * 0.22);
      seekTo(Number((start + previewOffset).toFixed(2)));
    },
    [activeSchedule, totalDuration, seekTo]
  );

  const applyBeats = useCallback((next: BeatEndsTuple) => {
    setBeatEnds(next);
    setBeatDrafts(
      next.map((v) => {
        const r = Number(v.toFixed(3));
        return Number.isInteger(r * 10) ? r.toFixed(1) : String(r);
      })
    );
  }, []);

  const handleBeatDraftChange = (idx: number, raw: string) => {
    setBeatDrafts((prev) => {
      const copy = [...prev];
      copy[idx] = raw;
      return copy;
    });
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      setBaseSchedule(null);
      const nextRaw = [...beatEnds];
      nextRaw[idx] = parsed;
      const normalized = normalizeBeatEnds(nextRaw, activePreset.defaultBeatEnds);
      setBeatEnds(normalized);
    }
  };

  const handleBeatDraftBlur = (idx: number) => {
    const parsed = Number(beatDrafts[idx]);
    setBaseSchedule(null);
    const nextRaw = [...beatEnds];
    if (Number.isFinite(parsed) && parsed > 0) {
      nextRaw[idx] = parsed;
    }
    const normalized = normalizeBeatEnds(nextRaw, activePreset.defaultBeatEnds);
    applyBeats(normalized);
  };

  const handleResetBeats = () => {
    setSyncOffsetSec(0);
    setBaseSchedule(null);
    applyBeats([...activePreset.defaultBeatEnds]);
  };

  const handlePresetChange = (nextId: MaydanPresetId) => {
    if (nextId === presetId || isGeneratingAiVoice || isExporting) return;
    const nextPreset = MAYDAN_PRESETS[nextId];
    const nextLocalized = getLocalizedClassicPreset(nextId, language);
    const savedProject = loadSavedProject(nextId, language);
    stopPlayback();
    setIsAuditioningVoice(false);
    audioRef.current?.clearVoice();
    audioRef.current?.setPresetId(nextId);

    presetIdRef.current = nextId;
    setPresetId(nextId);

    setSceneScripts(
      savedProject ? [...savedProject.sceneScripts] : [...nextLocalized.defaultScripts]
    );
    setBaseSchedule(null);
    setSyncOffsetSec(0);
    setAiVoice(getDefaultVoiceForPreset(nextId));
    const nextDefaultSpeed = getDefaultSpeedForPreset(nextId);
    setVoiceSpeed(nextDefaultSpeed);
    voiceSpeedRef.current = nextDefaultSpeed;
    applyBeats(savedProject ? [...savedProject.beatEnds] : [...nextPreset.defaultBeatEnds]);
    setSubtitlesText(
      savedProject ? savedProject.subtitlesText : nextLocalized.defaultSubtitlesText
    );
    if (nextLocalized.publishMeta) {
      setCaptionText(savedProject?.captionText ?? nextLocalized.publishMeta.caption);
    }

    setVoiceInfo(null);
    setWaveformPeaks(null);
    setAiWavBlob(null);
    setAiWavUrl(null);
    setAiVoiceError(null);
    setVoiceError(null);
    setExportSuccessMsg(null);
    setExportError(null);

    timeRef.current = 0;
    setCurrentTime(0);
  };

  const handleDownloadCoverPng = () => {
    const offscreen = document.createElement('canvas');
    offscreen.width = 1080;
    offscreen.height = 1920;
    const ctx = offscreen.getContext('2d', { alpha: false });
    if (!ctx) return;
    const rawCoverFrame =
      presetId === 'build-out-331'
        ? evaluateBuildOut331CoverFrame(buildOutFormat)
        : presetId === 'sideline-trap-6v6'
          ? evaluateSidelineTrapCoverFrame()
          : presetId === 'pedri-vs-bellingham'
            ? evaluatePedriBellinghamCoverFrame()
            : presetId === 'fc-viral-3roles'
              ? evaluateViral3RolesCoverFrame()
              : presetId === '7v7-break-231'
                ? evaluate7v7Break231CoverFrame()
                : presetId === '8v8-331'
                  ? evaluate8v8_331CoverFrame()
                  : presetId === '7v7-321'
                    ? evaluate7v7_321CoverFrame()
                    : presetId === 'position-001'
                      ? evaluatePosition001CoverFrame()
                      : evaluateBlindSideCoverFrame();
    const coverFrame = localizeClassicFrame(rawCoverFrame, language);
    renderMaydanFrame(ctx, coverFrame, {
      showSubtitles: false,
      width: 1080,
      height: 1920,
      playerImages: cutoutImages,
      studioBroadcastMode: true,
      sceneTag: coverFrame.broadcastHud?.sceneTag ?? (isEn ? 'Cover' : 'غلاف'),
    });
    offscreen.toBlob((blob) => {
      if (!blob) return;
      const suffix = isEn ? '-en' : '';
      downloadMp4Blob(blob, `${activePreset.exportSlug}${suffix}-cover-1080x1920.png`);
    }, 'image/png');
  };

  const handleCopyText = async (text: string, target: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      window.setTimeout(() => {
        setCopiedTarget((cur) => (cur === target ? null : cur));
      }, 1800);
    } catch {
      // Clipboard fallback ignored if permission unavailable
    }
  };

  const handleResetEditableProject = () => {
    const defaults = MAYDAN_PRESETS[presetId];
    const loc = getLocalizedClassicPreset(presetId, language);
    const key = getProjectStorageKey(presetId, language);
    if (key) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore
      }
    }
    setSceneScripts([...loc.defaultScripts]);
    setSubtitlesText(loc.defaultSubtitlesText);
    setBaseSchedule(null);
    setSyncOffsetSec(0);
    applyBeats([...defaults.defaultBeatEnds]);
    setCaptionText(loc.publishMeta?.caption ?? '');
  };

  const handleGenerateFullVoice = async () => {
    if (isGeneratingAiVoice) return;
    const isBuildOut331 = presetId === 'build-out-331';
    const isViral3Roles = presetId === 'fc-viral-3roles';
    const is5v5 = presetId === '5v5-121';
    const isBreak231 = presetId === '7v7-break-231';

    if (isBuildOut331) {
      // Zero silent cold open: 5 separate per-scene clips with dedicated voiceStylePrompts,
      // full unlocked voice selector, Auto Silence Trimmer, 0ms gaps, 0.30s loop tail, 1.08x default speed.
      const sceneIndices = [0, 1, 2, 3, 4];
      const missingScript = sceneIndices.some((i) => !(sceneScripts[i] ?? '').trim());
      if (missingScript) {
        setAiVoiceError(
          isEn
            ? 'Please ensure all 5 scene voiceover scripts are filled before generating.'
            : 'يرجى التأكد من تعبئة نصوص التعليق الصوتي للمشاهد الـ 5 قبل التوليد.'
        );
        return;
      }

      setAiVoiceError(null);
      setVoiceError(null);
      setExportSuccessMsg(null);
      setIsAuditioningVoice(false);
      stopPlayback();
      setIsGeneratingAiVoice(true);

      try {
        const selectedVoice: MaydanTtsVoice = aiVoice;
        const engine = getAudioEngine();
        const clips48k: Float32Array[] = [];
        let totalTrimLead = 0;
        let totalTrimTrail = 0;

        for (let step = 0; step < sceneIndices.length; step++) {
          const sIdx = sceneIndices[step]!;
          const scriptLine = (sceneScripts[sIdx] ?? '').trim();
          const stylePrompt = BUILD_OUT_331_STYLE_PROMPTS[sIdx];
          setAiProgressText(
            isEn
              ? `Generating scene VO ${step + 1}/5 (${selectedVoice} · per-scene tone)...`
              : `جاري توليد مشهد الصوت ${step + 1}/5 (${selectedVoice} · نبرة مخصصة)...`
          );

          const clip = await generateMaydanFullVoiceover({
            script: scriptLine,
            voiceName: selectedVoice,
            pace: 'energetic',
            language,
            voiceStylePrompt: stylePrompt,
            onRateLimitWait: () => {
              setAiProgressText(
                isEn
                  ? `Waiting briefly before clip ${step + 1}/5...`
                  : `انتظار قصير لإكمال مقطع ${step + 1}/5...`
              );
            },
          });

          const tightened = tightenViralClipSilenceFloat32(clip.trimmedSamples, clip.sampleRate);
          const prepared = await engine.prepareClip48kHz(tightened.samples, clip.sampleRate);
          clips48k.push(prepared.samples48k);
          totalTrimLead += clip.trimmedLeadingSec + tightened.trimmedLeadingSec;
          totalTrimTrail += clip.trimmedTrailingSec + tightened.trimmedTrailingSec;
        }

        setAiProgressText(
          isEn
            ? 'Trimming dead silence, locking 0.00s instant start & 0.30s loop tail...'
            : 'جاري قص السكتات وتثبيت بداية 0.00s فورية مع 0.30s ذيل Loop...'
        );
        const effectiveSpeed = voiceSpeedRef.current;
        const loaded = await engine.loadInstantStartSceneClips({
          clips48k,
          voiceNameLabel: isEn
            ? `AI EN (${selectedVoice}) · 5 Scenes (0.00s Start · Zero Music)`
            : `AI (${selectedVoice}) · 5 نبرات فورية (0.00s · صفر موسيقى)`,
          tailLoopSec: BUILD_OUT_331_LOOP_TAIL_SEC,
          totalTrimmedLeadingSec: totalTrimLead,
          totalTrimmedTrailingSec: totalTrimTrail,
          initialSpeed: effectiveSpeed,
        });

        const effectiveDur = engine.getVoiceBuffer()?.duration ?? loaded.durationSec / effectiveSpeed;
        setBaseSchedule(loaded.sceneSchedule);
        setSyncOffsetSec(0);
        setVoiceInfo({
          ...loaded,
          durationSec: effectiveDur,
        });
        setWaveformPeaks(loaded.waveformPeaks);
        setAiWavBlob(loaded.wavBlob);
        setAiWavUrl(URL.createObjectURL(loaded.wavBlob));

        activeScheduleRef.current = scaleScheduleBySpeed(loaded.sceneSchedule, effectiveSpeed);
        timeRef.current = 0;
        setCurrentTime(0);
        drawAtTime(0);
      } catch (err) {
        setAiVoiceError(
          err instanceof Error
            ? err.message
            : isEn
              ? 'Could not generate AI voiceover. Please try again.'
              : 'تعذر توليد الصوت بالذكاء الاصطناعي. حاول مرة أخرى.'
        );
      } finally {
        setIsGeneratingAiVoice(false);
        setAiProgressText(null);
      }
      return;
    }

    if (isViral3Roles) {
      // Layer 1 (Voice): full voice selector unlocked, per-scene VO_1..VO_6 style prompts preserved,
      // Auto Silence Trimmer compacts gaps & edges before stitching at user/default speed (1.15x).
      const voicedIndices = [1, 2, 3, 4, 5, 6];
      const missingScript = voicedIndices.some((i) => !(sceneScripts[i] ?? '').trim());
      if (missingScript) {
        setAiVoiceError(
          isEn
            ? 'Please ensure all active scene scripts (VO_1..VO_6) are filled before generating.'
            : 'يرجى التأكد من تعبئة نصوص التعليق الصوتي لكل المشاهد النشطة قبل التوليد.'
        );
        return;
      }

      setAiVoiceError(null);
      setVoiceError(null);
      setExportSuccessMsg(null);
      setIsAuditioningVoice(false);
      stopPlayback();
      setIsGeneratingAiVoice(true);

      try {
        const selectedVoice: MaydanTtsVoice = aiVoice;
        const engine = getAudioEngine();
        const clips48k: Float32Array[] = [];
        let totalTrimLead = 0;
        let totalTrimTrail = 0;

        for (let step = 0; step < voicedIndices.length; step++) {
          const sIdx = voicedIndices[step]!;
          const scriptLine = (sceneScripts[sIdx] ?? '').trim();
          const stylePrompt = FC_VIRAL_3ROLES_STYLE_PROMPTS[sIdx - 1];
          setAiProgressText(
            isEn
              ? `Generating scene VO ${step + 1}/${voicedIndices.length} (${selectedVoice} · per-scene delivery)...`
              : `جاري توليد مقطع الصوت ${step + 1}/${voicedIndices.length} (${selectedVoice} · أداء مخصص)...`
          );

          const clip = await generateMaydanFullVoiceover({
            script: scriptLine,
            voiceName: selectedVoice,
            pace: 'energetic',
            language,
            voiceStylePrompt: stylePrompt,
            onRateLimitWait: () => {
              setAiProgressText(
                isEn
                  ? `Waiting briefly before clip ${step + 1}/${voicedIndices.length}...`
                  : `انتظار قصير لإكمال مقطع ${step + 1}/${voicedIndices.length}...`
              );
            },
          });

          const tightened = tightenViralClipSilenceFloat32(clip.trimmedSamples, clip.sampleRate);
          const prepared = await engine.prepareClip48kHz(tightened.samples, clip.sampleRate);
          clips48k.push(prepared.samples48k);
          totalTrimLead += clip.trimmedLeadingSec + tightened.trimmedLeadingSec;
          totalTrimTrail += clip.trimmedTrailingSec + tightened.trimmedTrailingSec;
        }

        setAiProgressText(
          isEn
            ? 'Trimming pauses, locking scene cuts & adding 1.2s silent hook...'
            : 'جاري قص السكتات ومزامنة المشاهد وإضافة التوقف الصامت (1.2s)...'
        );
        const effectiveSpeed = voiceSpeedRef.current;
        const loaded = await engine.loadViralVoiceClips({
          clips48k,
          voiceNameLabel: isEn
            ? `AI EN (${selectedVoice}) · ${voicedIndices.length} Scene Tracks (Trimmed)`
            : `AI (${selectedVoice}) · ${voicedIndices.length} مقاطع سريعة بدون سكتات`,
          coldOpenSilenceSec: VIRAL_3ROLES_COLD_OPEN_SEC,
          tailLoopSec: VIRAL_3ROLES_TAIL_LOOP_SEC,
          totalTrimmedLeadingSec: totalTrimLead,
          totalTrimmedTrailingSec: totalTrimTrail,
          initialSpeed: effectiveSpeed,
        });

        const effectiveDur = engine.getVoiceBuffer()?.duration ?? loaded.durationSec / effectiveSpeed;
        setBaseSchedule(loaded.sceneSchedule);
        setSyncOffsetSec(0);
        setVoiceInfo({
          ...loaded,
          durationSec: effectiveDur,
        });
        setWaveformPeaks(loaded.waveformPeaks);
        setAiWavBlob(loaded.wavBlob);
        setAiWavUrl(URL.createObjectURL(loaded.wavBlob));

        activeScheduleRef.current = scaleScheduleBySpeed(loaded.sceneSchedule, effectiveSpeed);
        timeRef.current = 0;
        setCurrentTime(0);
        drawAtTime(0);
      } catch (err) {
        setAiVoiceError(
          err instanceof Error
            ? err.message
            : isEn
              ? 'Could not generate AI voiceover. Please try again.'
              : 'تعذر توليد الصوت بالذكاء الاصطناعي. حاول مرة أخرى.'
        );
      } finally {
        setIsGeneratingAiVoice(false);
        setAiProgressText(null);
      }
      return;
    }

    const combinedScript = combineSceneScriptsForSingleTts(sceneScripts, isBreak231);
    if (!combinedScript) {
      setAiVoiceError(
        isEn
          ? 'Please enter the English voiceover script before generating.'
          : 'يرجى كتابة نص التعليق الصوتي قبل التوليد.'
      );
      return;
    }

    setAiVoiceError(null);
    setVoiceError(null);
    setExportSuccessMsg(null);
    setIsAuditioningVoice(false);
    stopPlayback();
    setIsGeneratingAiVoice(true);
    setAiProgressText(
      isEn
        ? isBreak231
          ? 'Generating continuous 1.10x English voiceover (0ms inter-scene gaps)...'
          : 'Generating energetic English male voiceover in 1 call...'
        : isBreak231
          ? 'جاري توليد ملف صوتي متصل واحد (1.10x · بدون سكتات بين الفقرات)...'
          : 'جاري توليد التعليق الصوتي الطبيعي كاملاً بطلب واحد...'
    );

    try {
      const generated = await generateMaydanFullVoiceover({
        script: combinedScript,
        voiceName: aiVoice,
        pace: isEn || isBreak231 ? 'energetic' : 'natural',
        language,
        onRateLimitWait: () => {
          setAiProgressText(
            isEn
              ? 'Brief wait to finish generating voiceover...'
              : 'انتظار قصير لإكمال توليد الصوت...'
          );
        },
      });

      setAiProgressText(
        isEn
          ? 'Preparing 48kHz continuous audio & syncing scenes...'
          : 'جاري تجهيز الصوت المتصل 48kHz وقص أي صمت ومزامنة المشاهد...'
      );
      const engine = getAudioEngine();
      const splitRatios = computeScriptSplitRatios(sceneScripts, activePreset.splitRatios);
      let effectiveSpeed = voiceSpeedRef.current;
      if (isBreak231 && Math.abs(effectiveSpeed - 1.0) < 0.01) {
        effectiveSpeed = 1.1;
        setVoiceSpeed(1.1);
        voiceSpeedRef.current = 1.1;
      }
      const loaded = await engine.loadSingleTtsVoice({
        trimmedSamples: generated.trimmedSamples,
        sourceSampleRate: generated.sampleRate,
        voiceNameLabel: isEn
          ? `AI EN (${generated.voiceName}) · Continuous`
          : isBreak231
            ? `AI (${generated.voiceName}) · متصل بدون فجوات`
            : `AI (${generated.voiceName}) · طلب واحد`,
        trimmedLeadingSec: generated.trimmedLeadingSec,
        trimmedTrailingSec: generated.trimmedTrailingSec,
        splitRatios,
        initialSpeed: effectiveSpeed,
        outroBreathSec: isBreak231 ? 0.02 : is5v5 ? 0.15 : 0.35,
        compactSilence: isBreak231
          ? { maxPauseSec: 0.14, targetPauseSec: 0.02, rmsThreshold: 0.015 }
          : undefined,
      });

      const effectiveDur = engine.getVoiceBuffer()?.duration ?? loaded.durationSec / effectiveSpeed;
      setBaseSchedule(null);
      setSyncOffsetSec(0);
      applyBeats(loaded.alignedBeatEnds);
      setVoiceInfo({
        ...loaded,
        durationSec: effectiveDur,
      });
      setWaveformPeaks(loaded.waveformPeaks);
      setAiWavBlob(loaded.wavBlob);
      setAiWavUrl(URL.createObjectURL(loaded.wavBlob));

      activeScheduleRef.current = scaleScheduleBySpeed(loaded.sceneSchedule, effectiveSpeed);
      timeRef.current = 0;
      setCurrentTime(0);
      drawAtTime(0);
    } catch (err) {
      setAiVoiceError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not generate AI voiceover. Please try again.'
            : 'تعذر توليد الصوت بالذكاء الاصطناعي. حاول مرة أخرى.'
      );
    } finally {
      setIsGeneratingAiVoice(false);
      setAiProgressText(null);
    }
  };

  const handleSceneScriptChange = (sceneIdx: number, nextValue: string) => {
    setSceneScripts((prev) => {
      const copy = [...prev];
      copy[sceneIdx] = nextValue;
      return copy;
    });
  };

  const handleDownloadAiWav = () => {
    if (!aiWavBlob) return;
    const langTag = isEn ? '-en' : '';
    downloadMp4Blob(
      aiWavBlob,
      `${activePreset.exportSlug}${langTag}-voiceover-${aiVoice.toLowerCase()}.wav`
    );
  };

  const handleVoiceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVoiceError(null);
    setAiVoiceError(null);
    setExportSuccessMsg(null);
    setIsLoadingVoice(true);
    stopPlayback();

    try {
      const engine = getAudioEngine();
      const is5v5 = presetId === '5v5-121';
      const isBreak231 = presetId === '7v7-break-231';
      let effectiveSpeed = voiceSpeedRef.current;
      if (isBreak231 && Math.abs(effectiveSpeed - 1.0) < 0.01) {
        effectiveSpeed = 1.1;
        setVoiceSpeed(1.1);
        voiceSpeedRef.current = 1.1;
      }
      const loaded = await engine.loadVoiceFile(file, activePreset.splitRatios, {
        initialSpeed: effectiveSpeed,
        outroBreathSec: isBreak231 ? 0.02 : is5v5 ? 0.15 : 0.35,
        compactSilence: isBreak231
          ? { maxPauseSec: 0.14, targetPauseSec: 0.02, rmsThreshold: 0.015 }
          : undefined,
      });
      const effectiveDur = engine.getVoiceBuffer()?.duration ?? loaded.durationSec / effectiveSpeed;
      setAiWavBlob(loaded.wavBlob);
      setAiWavUrl(URL.createObjectURL(loaded.wavBlob));
      setBaseSchedule(null);
      setSyncOffsetSec(0);
      setVoiceInfo({
        ...loaded,
        durationSec: effectiveDur,
      });
      setWaveformPeaks(loaded.waveformPeaks);
      applyBeats(loaded.alignedBeatEnds);
      timeRef.current = 0;
      setCurrentTime(0);
      drawAtTime(0);
    } catch (err) {
      setVoiceError(
        err instanceof Error
          ? isEn
            ? `Could not read audio file: ${err.message}`
            : `تعذر قراءة الملف الصوتي: ${err.message}`
          : isEn
            ? 'Could not read audio file. Please use MP3, WAV, or M4A.'
            : 'تعذر قراءة الملف الصوتي. استخدم صيغة MP3 أو WAV أو M4A.'
      );
    } finally {
      setIsLoadingVoice(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleClearVoice = () => {
    stopPlayback();
    setIsAuditioningVoice(false);
    audioRef.current?.clearVoice();
    setBaseSchedule(null);
    setVoiceInfo(null);
    setWaveformPeaks(null);
    setSyncOffsetSec(0);
    const presetDefaultSpeed = getDefaultSpeedForPreset(presetId);
    setVoiceSpeed(presetDefaultSpeed);
    voiceSpeedRef.current = presetDefaultSpeed;
    setVoiceError(null);
    setAiVoiceError(null);
    setAiWavBlob(null);
    setAiWavUrl(null);
    applyBeats([...activePreset.defaultBeatEnds]);
  };

  const handleToggleVoiceAudition = async () => {
    if (!voiceInfo) return;
    if (isAuditioningVoice) {
      audioRef.current?.stopVoicePreview();
      setIsAuditioningVoice(false);
      return;
    }
    stopPlayback();
    syncAudioEngineSpeedNow(voiceSpeedRef.current);
    setIsAuditioningVoice(true);
    const engine = getAudioEngine();
    await engine.previewVoiceOnly(() => {
      setIsAuditioningVoice(false);
    });
  };

  const handleCutoutUpload = (
    slot: 'cutout-right' | 'cutout-left',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const prevUrl = cutoutUrls[slot];
    if (prevUrl) {
      URL.revokeObjectURL(prevUrl);
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setCutoutUrls((prev) => ({ ...prev, [slot]: url }));
      setCutoutImages((prev) => {
        const next = { ...prev, [slot]: img };
        cutoutImagesRef.current = next;
        return next;
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleClearCutout = (slot: 'cutout-right' | 'cutout-left') => {
    const prevUrl = cutoutUrls[slot];
    if (prevUrl) {
      URL.revokeObjectURL(prevUrl);
    }
    setCutoutUrls((prev) => ({ ...prev, [slot]: null }));
    setCutoutImages((prev) => {
      const next = { ...prev, [slot]: null };
      cutoutImagesRef.current = next;
      return next;
    });
  };

  const handleToggleSfxMute = () => {
    if (sfxVolume > 0) {
      setLastNonZeroSfx(sfxVolume);
      setSfxVolume(0);
    } else {
      setSfxVolume(lastNonZeroSfx > 0 ? lastNonZeroSfx : DEFAULT_SFX_VOLUME);
    }
  };

  const handleExportMp4 = async () => {
    if (isExporting) return;
    setExportError(null);
    setExportSuccessMsg(null);
    stopPlayback();

    if (!isWebCodecsMp4Supported()) {
      setExportError(
        isEn
          ? 'Your browser does not support WebCodecs direct export. Please use Chrome or Edge.'
          : 'متصفحك لا يدعم WebCodecs للتصدير المباشر. يرجى استخدام Chrome أو Edge.'
      );
      return;
    }

    // Flush pitch-preserved voice buffer synchronously at exact slider speed before encoding
    syncAudioEngineSpeedNow(voiceSpeedRef.current);

    const controller = new AbortController();
    exportAbortRef.current = controller;
    setIsExporting(true);
    setExportProgress({
      phase: 'audio',
      pct: 1,
      frame: 0,
      totalFrames: Math.round(totalDuration * activeFps),
    });

    try {
      const result = await exportMaydanMp4({
        beatEnds: effectiveBeatEnds,
        sceneSchedule: activeSchedule,
        subtitleLines,
        showSubtitles,
        sfxVolume,
        microSfxEnabled,
        studioBroadcastMode: true,
        playerImages: cutoutImagesRef.current,
        voiceBuffer: audioRef.current?.getVoiceBuffer() ?? null,
        presetId,
        fps: activeFps,
        buildOut331Options: presetId === 'build-out-331' ? { pitchFormat: buildOutFormat } : undefined,
        language,
        canvasWidth: aspectCfg.width,
        canvasHeight: aspectCfg.height,
        filenameSlug: activePreset.exportSlug,
        onProgress: (info) => setExportProgress(info),
        signal: controller.signal,
      });

      downloadMp4Blob(result.blob, result.filename);
      setExportSuccessMsg(
        isEn
          ? `Exported & downloaded ${result.filename} (${result.durationSec.toFixed(1)}s · ${result.frameCount} frames).`
          : `تم تجهيز وتنزيل ${result.filename} (${result.durationSec.toFixed(1)}s · ${result.frameCount} إطار).`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setExportError(isEn ? 'Export canceled.' : 'تم إلغاء عملية التصدير.');
      } else {
        setExportError(
          err instanceof Error
            ? err.message
            : isEn
              ? 'Unexpected error while exporting MP4.'
              : 'حدث خطأ غير متوقع أثناء تصدير الفيديو.'
        );
      }
    } finally {
      setIsExporting(false);
      exportAbortRef.current = null;
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const activeSceneIndex = useMemo(() => {
    const count = activeSchedule.scenes.length;
    for (let i = 0; i < count; i++) {
      const nextStart = i < count - 1 ? activeSchedule.scenes[i + 1]!.startSec : totalDuration + 1;
      if (currentTime < nextStart || i === count - 1) return i;
    }
    return Math.max(0, count - 1);
  }, [currentTime, activeSchedule, totalDuration]);

  const exportPhaseLabel =
    exportProgress?.phase === 'audio'
      ? isEn
        ? 'Mixing Audio & Pitch SFX'
        : 'مزج الصوت والمؤثرات'
      : exportProgress?.phase === 'video'
        ? isEn
          ? `Encoding ${aspectCfg.width}×${aspectCfg.height} Frames`
          : `ترميز إطارات ${aspectCfg.width}×${aspectCfg.height}`
        : isEn
          ? 'Finalizing MP4'
          : 'إنهاء ملف MP4';

  const isAnyTtsBusy = isGeneratingAiVoice;

  const canvasStageFrameClass =
    aspectRatio === '16:9'
      ? 'w-full max-w-[820px] max-h-[62vh] lg:max-h-[72vh] aspect-video'
      : aspectRatio === '4:5'
        ? 'h-[58vh] sm:h-[64vh] lg:h-full max-h-[740px] max-w-full aspect-[4/5]'
        : 'h-[62vh] sm:h-[68vh] lg:h-full max-h-[760px] max-w-full aspect-[9/16]';

  return (
    <div
      dir={isEn ? 'ltr' : 'rtl'}
      data-testid="maydan-classic-studio"
      data-lang={language}
      className="min-h-screen lg:h-screen flex flex-col bg-[#090B0E] text-[#F1F5F9] selection:bg-[#F5B700]/30 selection:text-[#F5B700]"
    >
      {/* Top Broadcast Studio Bar (3-zone single-row header) */}
      <header className="h-14 shrink-0 border-b border-white/[0.08] bg-[#0D1014]/95 backdrop-blur-sm px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <span
            dir="ltr"
            className="text-sm font-extrabold tracking-tight text-[#F5B700] shrink-0"
            style={{ fontFamily: '"Montserrat", sans-serif' }}
          >
            {WATERMARK_HANDLE}
          </span>
          <select
            aria-label={isEn ? 'Select tactical formation preset' : 'اختيار قالب الفيديو التكتيكي'}
            data-testid="preset-select"
            value={presetId}
            disabled={isAnyTtsBusy || isExporting}
            onChange={(e) => handlePresetChange(e.target.value as MaydanPresetId)}
            className="h-8 max-w-[180px] sm:max-w-[290px] rounded-lg bg-[#090B0E] border border-white/[0.12] focus:border-[#F5B700] focus:outline-none px-2.5 text-xs font-bold text-[#F1F5F9] cursor-pointer truncate disabled:opacity-55"
          >
            {PRESET_LIST.map((preset) => (
              <option key={preset.id} value={preset.id} className="bg-[#0D1014] text-[#F1F5F9]">
                {getLocalizedClassicPreset(preset.id, language).selectLabel}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {/* Aspect Ratio Switcher (9:16 | 4:5 | 16:9) */}
          <div
            dir="ltr"
            role="group"
            aria-label={isEn ? 'Aspect ratio' : 'نسبة العرض'}
            data-testid="aspect-ratio-switcher"
            className="hidden sm:flex items-center rounded-lg border border-white/[0.1] bg-[#090B0E] p-0.5 gap-0.5"
          >
            {(Object.keys(ASPECT_RATIO_CONFIGS) as AspectRatioId[]).map((arId) => {
              const isSelected = aspectRatio === arId;
              return (
                <button
                  key={arId}
                  type="button"
                  data-testid={`aspect-btn-${arId}`}
                  aria-pressed={isSelected}
                  disabled={isExporting}
                  onClick={() => setAspectRatio(arId)}
                  className={`h-7 px-2 rounded-md text-[11px] font-mono-tabular font-bold transition-colors cursor-pointer disabled:opacity-55 ${
                    isSelected
                      ? 'bg-[#F5B700] text-[#090B0E]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {arId}
                </button>
              );
            })}
          </div>

          <div
            dir="ltr"
            data-testid="resolution-readout"
            className="hidden xl:flex items-center gap-2 text-xs text-[#94A3B8] font-mono-tabular whitespace-nowrap"
          >
            <span>
              {aspectCfg.width}×{aspectCfg.height}
            </span>
            <span className="text-white/20">·</span>
            <span>{activeFps} FPS</span>
            <span className="text-white/20">·</span>
            <span>{formatSec(totalDuration)}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Visible AR | EN Language Toggle inside MAYDAN Formations Studio */}
          <div
            dir="ltr"
            role="group"
            aria-label={isEn ? 'Formations language (AR / EN)' : 'لغة الخطط (عربي / إنجليزي)'}
            data-testid="classic-lang-toggle"
            className="inline-flex items-center h-9 rounded-lg border border-[#F5B700]/35 bg-[#090B0E] p-0.5 gap-0.5 shrink-0"
          >
            <button
              type="button"
              data-testid="classic-lang-ar"
              aria-pressed={!isEn}
              disabled={isAnyTtsBusy || isExporting}
              onClick={() => handleSelectLanguage('ar')}
              className={`h-7 px-2.5 rounded-md text-[11px] font-extrabold transition-colors cursor-pointer disabled:opacity-55 whitespace-nowrap ${
                !isEn
                  ? 'bg-[#F5B700] text-[#090B0E] shadow-sm'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              AR
            </button>
            <button
              type="button"
              data-testid="classic-lang-en"
              aria-pressed={isEn}
              disabled={isAnyTtsBusy || isExporting}
              onClick={() => handleSelectLanguage('en')}
              className={`h-7 px-2.5 rounded-md text-[11px] font-extrabold transition-colors cursor-pointer disabled:opacity-55 whitespace-nowrap ${
                isEn
                  ? 'bg-[#F5B700] text-[#090B0E] shadow-sm'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-expanded={sidebarOpen}
            aria-controls="maydan-inspector-sidebar"
            className="h-9 px-2.5 sm:px-3 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.07] text-xs font-semibold text-[#CBD5E1] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#F5B700]" />
            <span className="hidden xs:inline sm:inline">
              {sidebarOpen ? (isEn ? 'Hide Panel' : 'إخفاء اللوحة') : isEn ? 'Settings' : 'الإعدادات'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleExportMp4}
            disabled={isExporting}
            className="h-9 px-3 sm:px-3.5 rounded-lg bg-[#F5B700] hover:bg-[#FFC41F] disabled:opacity-50 text-[#090B0E] text-xs font-extrabold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>
              {isExporting
                ? isEn
                  ? 'Exporting...'
                  : 'جاري التصدير...'
                : isEn
                  ? 'Export MP4'
                  : 'تصدير MP4'}
            </span>
          </button>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* Stage Column: Centered Broadcast Canvas + Transport Bar */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col items-center justify-between px-4 py-3 lg:py-5 gap-3 bg-[#090B0E]">
          {/* Mobile Aspect Ratio Switcher */}
          <div
            dir="ltr"
            className="sm:hidden flex items-center rounded-lg border border-white/[0.1] bg-[#0D1014] p-0.5 gap-0.5"
          >
            {(Object.keys(ASPECT_RATIO_CONFIGS) as AspectRatioId[]).map((arId) => {
              const isSelected = aspectRatio === arId;
              return (
                <button
                  key={arId}
                  type="button"
                  aria-pressed={isSelected}
                  disabled={isExporting}
                  onClick={() => setAspectRatio(arId)}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-mono-tabular font-bold transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#F5B700] text-[#090B0E]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {arId}
                </button>
              );
            })}
          </div>

          <div className="flex-1 min-h-0 w-full flex items-center justify-center">
            <div
              className={`relative ${canvasStageFrameClass} rounded-xl overflow-hidden border border-white/[0.1] bg-[#090B0E] shadow-[0_24px_80px_rgba(0,0,0,0.72)]`}
            >
              <Maydan3DPitchCanvas
                ref={canvasRef}
                width={aspectCfg.width}
                height={aspectCfg.height}
                data-testid="maydan-canvas"
                data-preset={presetId}
                data-lang={language}
                data-aspect={aspectRatio}
                data-scene={activeSceneIndex + 1}
                data-time={currentTime.toFixed(2)}
                data-subtitles={showSubtitles ? 'on' : 'off'}
                className="w-full h-full block"
              />
            </div>
          </div>

          {/* Compact Transport & Scene Scrubber Bar */}
          <div className="w-full max-w-[660px] shrink-0 bg-[#0D1014] border border-white/[0.08] rounded-xl px-3 sm:px-3.5 py-2.5 flex flex-col gap-2.5 overflow-hidden">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? (isEn ? 'Pause' : 'إيقاف مؤقت') : isEn ? 'Play preview' : 'تشغيل المعاينة'}
                className="w-8 h-8 rounded-lg bg-[#F5B700] hover:bg-[#FFC41F] text-[#090B0E] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current -mr-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={handleRestart}
                aria-label={isEn ? 'Restart from beginning' : 'العودة للبداية'}
                className="w-8 h-8 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.08] text-[#CBD5E1] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <input
                type="range"
                min={0}
                max={totalDuration}
                step={0.05}
                value={Math.min(currentTime, totalDuration)}
                onChange={(e) => seekTo(Number(e.target.value))}
                aria-label={isEn ? 'Timeline scrubber' : 'شريط الوقت'}
                dir="ltr"
                className="flex-1 min-w-0 w-full accent-[#F5B700] h-1.5 bg-white/15 rounded-lg cursor-pointer"
              />

              <span
                dir="ltr"
                data-testid="time-readout"
                className="text-[11px] sm:text-xs font-mono-tabular text-[#CBD5E1] shrink-0 min-w-[70px] sm:min-w-[82px] text-right"
              >
                {formatSec(currentTime)} / {formatSec(totalDuration)}
              </span>

              <button
                type="button"
                onClick={() => setLoop((v) => !v)}
                aria-label={isEn ? 'Loop playback' : 'تكرار التشغيل'}
                aria-pressed={loop}
                className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  loop
                    ? 'border-[#F5B700]/45 bg-[#F5B700]/12 text-[#F5B700]'
                    : 'border-white/[0.08] bg-white/[0.02] text-[#64748B] hover:text-[#CBD5E1]'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Direct Voice Speed Slider (0.80x – 1.40x, step 0.05, default 1.00x) + Live Resulting Duration */}
            <div
              data-testid="voice-speed-bar"
              className="flex items-center gap-2.5 pt-1.5 border-t border-white/[0.06]"
            >
              <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-bold text-[#CBD5E1]">
                <Gauge className="w-3.5 h-3.5 text-[#F5B700]" />
                <span>{isEn ? 'Voice Speed' : 'سرعة الصوت'}</span>
              </div>

              <input
                type="range"
                min={MIN_VOICE_SPEED}
                max={MAX_VOICE_SPEED}
                step={VOICE_SPEED_STEP}
                value={voiceSpeed}
                disabled={isExporting || isAnyTtsBusy}
                onChange={(e) => handleVoiceSpeedChange(Number(e.target.value))}
                aria-label={isEn ? 'Voice Speed' : 'سرعة الصوت'}
                data-testid="voice-speed-slider"
                dir="ltr"
                className="flex-1 min-w-0 accent-[#F5B700] h-1.5 bg-white/15 rounded-lg cursor-pointer disabled:opacity-50"
              />

              <button
                type="button"
                onClick={() => handleVoiceSpeedChange(getDefaultSpeedForPreset(presetId))}
                disabled={isExporting || isAnyTtsBusy}
                title={
                  isEn
                    ? `Reset speed to ${getDefaultSpeedForPreset(presetId).toFixed(2)}x`
                    : `إعادة السرعة إلى ${getDefaultSpeedForPreset(presetId).toFixed(2)}x`
                }
                data-testid="voice-speed-value"
                dir="ltr"
                className={`h-6 px-2 rounded-md border text-[11px] font-mono-tabular font-bold shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${
                  Math.abs(voiceSpeed - getDefaultSpeedForPreset(presetId)) >= 0.01
                    ? 'border-[#F5B700]/45 bg-[#F5B700]/12 text-[#F5B700]'
                    : 'border-white/[0.08] bg-white/[0.03] text-[#CBD5E1]'
                }`}
              >
                {voiceSpeed.toFixed(2)}x
              </button>

              <span
                dir="ltr"
                data-testid="voice-speed-duration"
                className="text-[11px] font-mono-tabular font-bold text-[#F5B700] bg-[#F5B700]/10 border border-[#F5B700]/25 rounded-md px-2 h-6 flex items-center shrink-0"
              >
                {formatSec(totalDuration)}
              </span>
            </div>

            <div
              className={`grid gap-1.5 ${
                visibleSceneList.length <= 4
                  ? 'grid-cols-2 sm:grid-cols-4'
                  : visibleSceneList.length > 6
                    ? 'grid-cols-4 sm:grid-cols-8'
                    : 'grid-cols-3 sm:grid-cols-6'
              }`}
              role="group"
              aria-label={isEn ? 'Quick scene jump' : 'الانتقال السريع بين المشاهد'}
            >
              {visibleSceneList.map((scene, vIdx) => {
                const isActive = activeSceneIndex === vIdx;
                const sceneLabel = localizedPreset.sceneLabels[scene.index] ?? scene.label;
                return (
                  <button
                    key={scene.index}
                    type="button"
                    onClick={() => jumpToScene(vIdx)}
                    aria-label={isEn ? `Jump to ${sceneLabel}` : `الانتقال إلى ${sceneLabel}`}
                    aria-pressed={isActive}
                    className={`h-8 px-1.5 rounded-md text-[10.5px] font-bold transition-colors whitespace-nowrap truncate cursor-pointer ${
                      isActive
                        ? 'bg-[#F5B700]/16 text-[#F5B700] border border-[#F5B700]/45'
                        : 'bg-white/[0.02] text-[#94A3B8] border border-white/[0.06] hover:bg-white/[0.06] hover:text-[#F1F5F9]'
                    }`}
                  >
                    {localizedPreset.shortChipLabels[scene.index] ?? `${scene.index + 1}`}
                  </button>
                );
              })}
            </div>
          </div>
        </main>

        {/* Collapsible Inspector Sidebar */}
        {sidebarOpen && (
          <aside
            id="maydan-inspector-sidebar"
            aria-label={isEn ? 'Controls and export panel' : 'لوحة التحكم والتصدير'}
            className={`w-full lg:w-[400px] shrink-0 border-t lg:border-t-0 ${isEn ? 'lg:border-l' : 'lg:border-r'} border-white/[0.08] bg-[#0D1014] overflow-y-auto p-4 lg:p-5 flex flex-col gap-5`}
          >
            {/* 0. Dynamic 8v8 / 7v7 Tactical Mode Switcher (exclusively for build-out-331) */}
            {presetId === 'build-out-331' && (
              <>
                <section data-testid="build-out-331-format-panel" className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[12.5px] font-extrabold text-[#F1F5F9]">
                      {isEn ? 'Match Format (3-3-1 Build-Out)' : 'نمط الملعب (تشكيل 3-3-1)'}
                    </h2>
                    <span className="text-[10.5px] font-bold text-[#34C759]">
                      {buildOutFormat === '8v8'
                        ? isEn
                          ? '8v8 Ready'
                          : '8 ضد 8 جاهزة'
                        : isEn
                          ? '7v7 GK Steps Up'
                          : '7 ضد 7 — الحارس مدافع 3'}
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label={isEn ? 'Select 8v8 or 7v7 format' : 'اختيار نمط 8 ضد 8 أو 7 ضد 7'}
                    className="grid grid-cols-2 gap-1.5 rounded-lg border border-white/[0.1] bg-[#090B0E] p-1"
                  >
                    <button
                      type="button"
                      data-testid="build-out-format-8v8"
                      aria-pressed={buildOutFormat === '8v8'}
                      disabled={isExporting}
                      onClick={() => setBuildOutFormat('8v8')}
                      className={`h-8 rounded-md text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-55 ${
                        buildOutFormat === '8v8'
                          ? 'bg-[#34C759] text-[#090B0E]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      {isEn ? '8v8 (3-3-1 Ready)' : '8 ضد 8 (3-3-1 جاهزة)'}
                    </button>
                    <button
                      type="button"
                      data-testid="build-out-format-7v7"
                      aria-pressed={buildOutFormat === '7v7'}
                      disabled={isExporting}
                      onClick={() => setBuildOutFormat('7v7')}
                      className={`h-8 rounded-md text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-55 ${
                        buildOutFormat === '7v7'
                          ? 'bg-[#34C759] text-[#090B0E]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      {isEn ? '7v7 (GK = 3rd CB)' : '7 ضد 7 (الحارس مدافع 3)'}
                    </button>
                  </div>
                </section>
                <hr className="border-white/[0.07]" />
              </>
            )}

            {/* 1. AI Voiceover Generator (48kHz) */}
            <section data-testid="ai-voiceover-panel" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#F5B700]" />
                  <h2 className="text-[13px] font-extrabold text-[#F1F5F9]">
                    {presetId === 'build-out-331'
                      ? isEn
                        ? 'AI Voiceover (5 Directed Scenes · 0.00s Start)'
                        : 'مولّد الصوت (5 نبرات فورية · 0.00s)'
                      : presetId === 'fc-viral-3roles'
                        ? isEn
                          ? 'AI Voiceover (Per-Scene Style · 48kHz)'
                          : 'مولّد الصوت (أداء مخصص لكل مشهد)'
                        : isEn
                          ? 'AI Voiceover (Single Call · 48kHz)'
                          : 'مولّد الصوت (طلب واحد · 48kHz)'}
                  </h2>
                </div>
                {voiceInfo && (
                  <button
                    type="button"
                    onClick={handleClearVoice}
                    className="text-[11px] font-semibold text-[#F87171] hover:text-[#FCA5A5] flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>{isEn ? 'Clear Voice' : 'إزالة الصوت'}</span>
                  </button>
                )}
              </div>

              {/* Voice Selector */}
              <div className="flex flex-col gap-1">
                <label htmlFor="ai-voice-select" className="text-[11px] text-[#94A3B8]">
                  {presetId === 'build-out-331'
                    ? isEn
                      ? 'Voice Actor (5 Per-Scene Tone Prompts · Auto Silence Trim · 1.08x · Zero Music):'
                      : 'اختر المعلق الصوتي (5 نبرات مخصصة لكل مشهد + قص سكتات تلقائي + 1.08x · صفر موسيقى):'
                    : presetId === 'fc-viral-3roles'
                      ? isEn
                        ? 'Voice Actor (Per-Scene Delivery Prompts · Auto Silence Trim · 1.15x):'
                        : 'اختر المعلق الصوتي (يطبّق الأداء المتغيّر لكل مشهد + إزالة السكتات):'
                      : isEn
                        ? 'Analyst Voice (Full script generated in 1 energetic English TTS call · 48kHz):'
                        : 'صوت المحلل (يُرسل النص كاملاً في طلب TTS واحد · 48kHz):'}
                </label>
                <select
                  id="ai-voice-select"
                  value={aiVoice}
                  onChange={(e) => setAiVoice(e.target.value as MaydanTtsVoice)}
                  disabled={isAnyTtsBusy}
                  className="h-9 w-full rounded-lg bg-[#090B0E] border border-white/[0.1] focus:border-[#F5B700] focus:outline-none px-2.5 text-xs font-semibold text-[#F1F5F9] cursor-pointer disabled:opacity-60"
                >
                  {MAYDAN_TTS_VOICES.map((voice) => (
                    <option key={voice.id} value={voice.id} className="bg-[#0D1014] text-[#F1F5F9]">
                      {isEn ? voice.enLabel : voice.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Editable Scene Script Boxes */}
              <div className="flex flex-col gap-2">
                {visibleSceneList.map((scene) => {
                  const idx = scene.index;
                  const inputId = `scene-script-${idx + 1}`;
                  const isSilentColdOpen = presetId === 'fc-viral-3roles' && idx === 0;
                  return (
                    <div
                      key={scene.index}
                      className="flex flex-col gap-1.5 rounded-lg bg-[#090B0E]/85 border border-white/[0.08] p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={inputId}
                          className="text-[11px] font-bold text-[#CBD5E1] truncate"
                        >
                          {localizedPreset.sceneLabels[idx] ?? scene.label}
                        </label>
                        {isSilentColdOpen && (
                          <span className="text-[10px] font-bold text-[#94A3B8] shrink-0">
                            {isEn ? 'Silent Hook 1.2s' : 'بصري صامت 1.2s'}
                          </span>
                        )}
                      </div>
                      {isSilentColdOpen ? (
                        <div className="text-[11px] text-[#94A3B8] px-1 py-0.5">
                          {isEn
                            ? 'Audio: Bass drop + alert sting only (intentional 1.2s silent voiceover before VO_1).'
                            : 'مؤثر Bass Drop + إشعار فقط (صمت متعمّد للتعليق قبل VO_1).'}
                        </div>
                      ) : (
                        <textarea
                          id={inputId}
                          data-testid={inputId}
                          rows={2}
                          value={sceneScripts[idx] ?? ''}
                          onChange={(e) => handleSceneScriptChange(idx, e.target.value)}
                          disabled={isAnyTtsBusy}
                          className="w-full rounded bg-[#0D1014] border border-white/[0.08] focus:border-[#F5B700] focus:outline-none px-2.5 py-1.5 text-[11.5px] leading-relaxed text-[#E2E8F0] resize-y disabled:opacity-60"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleGenerateFullVoice}
                disabled={isAnyTtsBusy || isExporting}
                data-testid="generate-ai-voice-btn"
                className="h-11 w-full rounded-lg bg-[#F5B700] hover:bg-[#FFC41F] disabled:opacity-55 text-[#090B0E] text-xs sm:text-[13px] font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {isAnyTtsBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span data-testid="ai-generation-progress">
                      {aiProgressText ?? (isEn ? 'Generating voiceover...' : 'جاري توليد الصوت...')}
                    </span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {presetId === 'build-out-331'
                        ? isEn
                          ? 'Generate 5 Directed Voiceovers (0.00s Start)'
                          : 'توليد التعليق الصوتي (5 نبرات فورية · 0.00s)'
                        : presetId === 'fc-viral-3roles'
                          ? isEn
                            ? 'Generate 6 Scene Voiceovers (3-Layer Mix)'
                            : 'توليد التعليق الصوتي (6 مقاطع مضبوطة)'
                          : isEn
                            ? 'Generate Full Voiceover (1 Call)'
                            : 'توليد الصوت كاملاً (طلب واحد)'}
                    </span>
                  </>
                )}
              </button>

              {aiWavUrl && (
                <div
                  data-testid="ai-voice-preview-box"
                  className="flex flex-col gap-2 bg-white/[0.03] border border-[#F5B700]/25 rounded-lg p-2.5"
                >
                  <audio
                    controls
                    src={aiWavUrl}
                    ref={(el) => {
                      if (el) {
                        el.preservesPitch = true;
                      }
                    }}
                    data-testid="ai-voice-audio-player"
                    className="w-full h-9"
                  />
                  <button
                    type="button"
                    onClick={handleDownloadAiWav}
                    data-testid="download-ai-wav-btn"
                    className="h-8 w-full rounded-md border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.09] text-xs font-bold text-[#F1F5F9] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#F5B700]" />
                    <span>{isEn ? 'Download WAV (48kHz)' : 'تحميل الصوت WAV (48kHz)'}</span>
                  </button>
                </div>
              )}

              {aiVoiceError && (
                <p role="alert" data-testid="ai-voice-error" className="text-xs text-[#F87171] leading-relaxed">
                  {aiVoiceError}
                </p>
              )}
            </section>

            <hr className="border-white/[0.07]" />

            {/* 2. Secondary Fallback: Local Voiceover Upload (Edge-Trim Only, 1.00x) */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[13px] font-extrabold text-[#CBD5E1]">
                  {isEn ? 'Or Upload Local Voiceover (Fallback)' : 'أو رفع تعليق صوتي محلي (بديل)'}
                </h2>
              </div>

              <input
                ref={fileInputRef}
                id="voiceover-file-input"
                type="file"
                accept=".mp3,.wav,.m4a,audio/*"
                onChange={handleVoiceUpload}
                className="sr-only"
              />

              <label
                htmlFor="voiceover-file-input"
                className="flex items-center justify-center gap-2 h-11 px-4 rounded-lg border border-dashed border-white/[0.16] hover:border-[#F5B700]/60 bg-white/[0.02] hover:bg-[#F5B700]/[0.05] text-xs font-bold text-[#E2E8F0] transition-colors cursor-pointer"
              >
                <Upload className="w-4 h-4 text-[#F5B700]" />
                <span>
                  {isLoadingVoice
                    ? isEn
                      ? 'Processing audio file...'
                      : 'جاري معالجة الملف الصوتي...'
                    : voiceInfo
                      ? isEn
                        ? 'Replace Voiceover File'
                        : 'استبدال ملف التعليق الصوتي'
                      : isEn
                        ? 'Upload Voiceover (MP3 / WAV / M4A)'
                        : 'رفع تعليق صوتي (MP3 / WAV / M4A)'}
                </span>
              </label>

              {voiceInfo ? (
                <div
                  data-testid="voiceover-summary"
                  className="text-xs text-[#CBD5E1] bg-white/[0.03] border border-[#F5B700]/25 rounded-lg px-3 py-2.5 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[#F1F5F9] truncate">{voiceInfo.name}</div>
                      <div className="text-[11px] text-[#94A3B8] flex items-center gap-1.5 flex-wrap">
                        <span dir="ltr" className="font-mono-tabular text-[#E2E8F0]">
                          {voiceInfo.durationSec.toFixed(2)}s
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{isEn ? 'Edge trim:' : 'تنظيف الحواف:'}</span>
                        <span dir="ltr" className="font-mono-tabular">
                          {Math.round(voiceInfo.trimmedLeadingSec * 1000)}ms
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleVoiceAudition}
                      aria-label={
                        isAuditioningVoice
                          ? isEn
                            ? 'Stop audio preview'
                            : 'إيقاف معاينة الصوت'
                          : isEn
                            ? 'Preview uploaded audio'
                            : 'معاينة الصوت المرفوع'
                      }
                      className={`h-8 px-2.5 rounded-md border text-[11px] font-bold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                        isAuditioningVoice
                          ? 'border-[#F5B700] bg-[#F5B700]/20 text-[#F5B700]'
                          : 'border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.09] text-[#F1F5F9]'
                      }`}
                    >
                      {isAuditioningVoice ? (
                        <Pause className="w-3 h-3 fill-current" />
                      ) : (
                        <Play className="w-3 h-3 fill-current" />
                      )}
                      <span>
                        {isAuditioningVoice
                          ? isEn
                            ? 'Stop'
                            : 'إيقاف'
                          : isEn
                            ? 'Preview'
                            : 'فحص الصوت'}
                      </span>
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] leading-relaxed text-[#94A3B8]">
                  {isEn
                    ? 'Preserves natural 1.00x pacing with zero internal pause cutting, trimming dead silence at leading/trailing edges only.'
                    : 'يتم الحفاظ على الإيقاع الطبيعي 1.00x بدون قصّ داخلي للوقفات، مع تنظيف الصمت الميت عند البداية والنهاية فقط.'}
                </p>
              )}

              {voiceError && (
                <p role="alert" className="text-xs text-[#F87171]">
                  {voiceError}
                </p>
              )}
            </section>

            <hr className="border-white/[0.07]" />

            {/* 3. Audio-Visual Sync Engine: Waveform + Offset Slider + N Scene Timestamps */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[13px] font-extrabold text-[#F1F5F9]">
                  {isEn
                    ? `Audio & ${activePreset.scenes.length}-Scene Sync`
                    : `مزامنة الصوت والمشاهد الـ ${activePreset.scenes.length}`}
                </h2>
                <button
                  type="button"
                  onClick={handleResetBeats}
                  className="text-[11px] font-semibold text-[#94A3B8] hover:text-[#F5B700] transition-colors cursor-pointer"
                >
                  {isEn
                    ? `Reset ${activePreset.defaultTotalDurationSec.toFixed(1)}s`
                    : `إعادة ${activePreset.defaultTotalDurationSec.toFixed(1)}s`}
                </button>
              </div>

              {/* Compact Visual Audio Waveform Bar + Vertical Scene Start Markers */}
              <div
                dir="ltr"
                data-testid="waveform-sync-bar"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                  seekTo(Number((frac * totalDuration).toFixed(2)));
                }}
                role="slider"
                aria-label={isEn ? 'Audio waveform and scene markers' : 'المخطط الموجي للصوت وعلامات المشاهد'}
                aria-valuemin={0}
                aria-valuemax={totalDuration}
                aria-valuenow={Number(currentTime.toFixed(2))}
                tabIndex={0}
                className="relative h-14 w-full rounded-lg bg-[#090B0E] border border-white/[0.08] px-1.5 flex items-center gap-[1px] overflow-hidden cursor-pointer select-none"
              >
                {(waveformPeaks ?? Array.from({ length: 120 }, (_, i) => 0.14 + 0.08 * Math.sin(i * 0.45))).map(
                  (peak, idx) => (
                    <span
                      key={idx}
                      className={`flex-1 rounded-full ${
                        waveformPeaks ? 'bg-[#F5B700]/60' : 'bg-white/15'
                      }`}
                      style={{ height: `${Math.max(12, Math.round(peak * 86))}%` }}
                    />
                  )
                )}

                {activeSchedule.scenes.map((sc, sIdx) => {
                  const pct = Math.max(
                    0,
                    Math.min(99, (sc.startSec / Math.max(0.1, totalDuration)) * 100)
                  );
                  return (
                    <div
                      key={sIdx}
                      data-testid={`waveform-scene-marker-${sIdx + 1}`}
                      style={{ left: `${pct}%` }}
                      className="absolute top-0 bottom-0 w-px bg-[#34D399]/80 pointer-events-none"
                    >
                      <span className="absolute top-0.5 left-0.5 text-[9px] font-mono-tabular font-bold text-[#34D399] leading-none">
                        {sIdx + 1}
                      </span>
                    </div>
                  );
                })}

                <div
                  style={{
                    left: `${Math.max(0, Math.min(100, (currentTime / Math.max(0.1, totalDuration)) * 100))}%`,
                  }}
                  className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)] pointer-events-none"
                />
              </div>

              {/* Global Audio-Visual Sync Offset Slider (-1.00s to +1.00s, step 0.05s) */}
              <div className="flex flex-col gap-1.5 bg-white/[0.02] border border-white/[0.07] rounded-lg px-2.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="sync-offset-slider"
                    className="text-[11px] font-bold text-[#CBD5E1]"
                  >
                    {isEn ? 'Sync Offset (Video / Audio)' : 'إزاحة التزامن (صورة / صوت)'}
                  </label>
                  <div className="flex items-center gap-2">
                    {Math.abs(syncOffsetSec) > 0.001 && (
                      <button
                        type="button"
                        onClick={() => setSyncOffsetSec(0)}
                        className="text-[10px] font-semibold text-[#94A3B8] hover:text-[#F5B700] cursor-pointer"
                      >
                        {isEn ? 'Zero' : 'تصفير'}
                      </button>
                    )}
                    <span
                      dir="ltr"
                      data-testid="sync-offset-readout"
                      className="text-xs font-mono-tabular font-bold text-[#F5B700]"
                    >
                      {syncOffsetSec >= 0 ? `+${syncOffsetSec.toFixed(2)}s` : `${syncOffsetSec.toFixed(2)}s`}
                    </span>
                  </div>
                </div>
                <input
                  id="sync-offset-slider"
                  type="range"
                  min={-1}
                  max={1}
                  step={0.05}
                  value={syncOffsetSec}
                  onChange={(e) => setSyncOffsetSec(Number(e.target.value))}
                  dir="ltr"
                  className="w-full accent-[#F5B700] h-1.5 bg-white/15 rounded-lg cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {visibleSceneList.map((scene, vIdx) => {
                  const idx = scene.index;
                  const win = activeSchedule.scenes[vIdx] ?? { startSec: 0, endSec: totalDuration };
                  const inputId = `beat-end-${idx + 1}`;
                  const calloutLabel = (localizedPreset.sceneTopCallouts[idx] ?? scene.topCallout)
                    .replace(/[❌⚠️✓]/g, '')
                    .trim();
                  const sceneLabel = localizedPreset.sceneLabels[idx] ?? scene.label;
                  return (
                    <div
                      key={scene.index}
                      className="flex flex-col gap-1 bg-white/[0.02] border border-white/[0.07] rounded-lg px-2.5 py-2"
                    >
                      <label
                        htmlFor={inputId}
                        className="text-[11px] font-bold text-[#CBD5E1] truncate"
                      >
                        {idx + 1}. {calloutLabel}
                      </label>
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          dir="ltr"
                          className="text-[10px] font-mono-tabular text-[#64748B] shrink-0"
                        >
                          {win.startSec.toFixed(2)}→
                        </span>
                        <input
                          id={inputId}
                          type="number"
                          step="0.01"
                          min="0.5"
                          dir="ltr"
                          value={baseSchedule ? win.endSec.toFixed(2) : (beatDrafts[idx] ?? '')}
                          onChange={(e) => handleBeatDraftChange(idx, e.target.value)}
                          onBlur={() => handleBeatDraftBlur(idx)}
                          aria-label={isEn ? `${sceneLabel} end in seconds` : `نهاية ${sceneLabel} بالثواني`}
                          className="w-full bg-[#090B0E] border border-white/[0.1] focus:border-[#F5B700] focus:outline-none rounded px-2 py-1 text-xs font-mono-tabular text-[#F1F5F9] text-left"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <hr className="border-white/[0.07]" />

            {/* 4. Natural Pitch SFX Volume (Zero Music) */}
            <section className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="sfx-volume-slider"
                  className="text-[13px] font-extrabold text-[#F1F5F9]"
                >
                  {isEn ? 'Natural Pitch SFX' : 'مؤثرات الملعب الطبيعية'}
                </label>
                <div className="flex items-center gap-2">
                  <span dir="ltr" className="text-xs font-mono-tabular text-[#CBD5E1]">
                    {Math.round(sfxVolume * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleSfxMute}
                    aria-label={
                      sfxVolume > 0
                        ? isEn
                          ? 'Mute SFX'
                          : 'كتم المؤثرات'
                        : isEn
                          ? 'Enable SFX'
                          : 'تفعيل المؤثرات'
                    }
                    className="w-7 h-7 rounded-md border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.08] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
                  >
                    {sfxVolume > 0 ? (
                      <Volume2 className="w-3.5 h-3.5 text-[#F5B700]" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5 text-[#64748B]" />
                    )}
                  </button>
                </div>
              </div>

              <input
                id="sfx-volume-slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={sfxVolume}
                onChange={(e) => setSfxVolume(Number(e.target.value))}
                dir="ltr"
                className="w-full accent-[#F5B700] h-1.5 bg-white/15 rounded-lg cursor-pointer"
              />
              <p className="text-[11px] text-[#94A3B8]">
                {isEn
                  ? presetId === 'fc-viral-3roles'
                    ? '100 BPM bass-heavy lo-fi trap bed + viral SFX cues with automatic -6dB speech ducking.'
                    : presetId === 'position-001'
                      ? 'Dark 110 BPM tactical pulse + scan, interception, recovery, and one-touch SFX while keeping voiceover crystal clear.'
                      : presetId === 'blind-side-001'
                        ? 'Tactical movement & passing SFX + subtle cinematic sports pulse keeping voiceover front and center.'
                        : 'Crisp pass kicks, shot strikes, whistle cuts, rewind whoosh, and subtle stadium ambience.'
                  : presetId === 'fc-viral-3roles'
                    ? 'إيقاع 100 BPM Lo-Fi Trap مستمر بدون تقطيع + مؤثرات Bass Drop وPop وRewind مع خفض تلقائي -6dB أثناء الصوت.'
                    : presetId === 'position-001'
                      ? 'نبض تكتيكي داكن 110 BPM + مؤثرات المسح والاعتراض والرجوع واللمسة الواحدة مع إبقاء التعليق الصوتي واضحاً تماماً.'
                      : presetId === 'blind-side-001'
                        ? 'مؤثرات حركة وتمرير تكتيكية + نبض رياضي سينمائي خافت جداً يبقي التعليق الصوتي واضحاً تماماً.'
                        : 'ضربات تمرير وتسديد، صفارة قطع، إعادة شريط، وصوت ملعب خافت جداً بدون موسيقى.'}
              </p>

              {/* Micro-SFX Toggle */}
              <div className="flex items-center justify-between gap-2 bg-white/[0.02] border border-white/[0.07] rounded-lg px-2.5 py-2 mt-1">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#F1F5F9]">
                    {isEn ? 'Motion SFX (SFX)' : 'مؤثرات الحركة (SFX)'}
                  </div>
                  <div className="text-[10.5px] text-[#94A3B8]">
                    {isEn
                      ? 'Whoosh, confirm pop, error pulse & crisp pass kicks'
                      : 'سويش، نبض تنبيه، وتأكيد بصري متزامن مع اللقطات'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={microSfxEnabled}
                  data-testid="micro-sfx-toggle"
                  aria-label={isEn ? 'Motion SFX' : 'مؤثرات الحركة (SFX)'}
                  onClick={() => setMicroSfxEnabled((v) => !v)}
                  className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer flex items-center shrink-0 ${
                    microSfxEnabled
                      ? 'bg-[#F5B700] justify-start'
                      : 'bg-white/15 justify-end'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-[#090B0E] block shadow-sm" />
                </button>
              </div>
            </section>

            <hr className="border-white/[0.07]" />

            {/* 4b. Optional Transparent Player Cutout PNG Overlays (Dual VS / Single) */}
            <section className="flex flex-col gap-2.5" data-testid="player-cutouts-panel">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-extrabold text-[#F1F5F9]">
                  {isEn ? 'Player Cutouts (Optional PNG)' : 'صور اللاعبين (PNG مفرّغ — اختياري)'}
                </span>
              </div>
              <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                {isEn
                  ? 'Upload 1 or 2 transparent PNG cutouts for Scene 1 & Scene 6 VS overlays. Leave empty for pure tactical discs.'
                  : 'ارفع صورة أو صورتين مفرّغتين (PNG) لظهور مواجهة VS في المشهد 1 و 6. بدون رفع، تظهر الأقراص التكتيكية فقط.'}
              </p>

              <div className="grid grid-cols-1 gap-2">
                {(
                  [
                    {
                      slot: 'cutout-right' as const,
                      arLabel: 'صورة اللاعب الأيمن (PNG مفرّغ — اختياري)',
                      enLabel: 'Right Player Cutout (Optional PNG)',
                      testId: 'cutout-right-input',
                      clearTestId: 'cutout-right-clear',
                    },
                    {
                      slot: 'cutout-left' as const,
                      arLabel: 'صورة اللاعب الأيسر (PNG مفرّغ — اختياري)',
                      enLabel: 'Left Player Cutout (Optional PNG)',
                      testId: 'cutout-left-input',
                      clearTestId: 'cutout-left-clear',
                    },
                  ] as const
                ).map((item) => {
                  const previewUrl = cutoutUrls[item.slot];
                  return (
                    <div
                      key={item.slot}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[#090B0E]/80 border border-white/[0.08] p-2"
                    >
                      <input
                        id={item.slot}
                        data-testid={item.testId}
                        type="file"
                        accept="image/png,image/webp,image/*"
                        onChange={(e) => handleCutoutUpload(item.slot, e)}
                        className="sr-only"
                      />
                      <label
                        htmlFor={item.slot}
                        className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer"
                      >
                        {previewUrl ? (
                          <img
                            src={previewUrl}
                            alt={isEn ? item.enLabel : item.arLabel}
                            className="w-9 h-9 rounded-md object-contain bg-white/[0.04] border border-[#F5B700]/40 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-md border border-dashed border-white/[0.16] bg-white/[0.02] flex items-center justify-center shrink-0">
                            <Upload className="w-3.5 h-3.5 text-[#F5B700]" />
                          </div>
                        )}
                        <span className="text-[11px] font-bold text-[#E2E8F0] truncate">
                          {isEn ? item.enLabel : item.arLabel}
                        </span>
                      </label>
                      {previewUrl && (
                        <button
                          type="button"
                          data-testid={item.clearTestId}
                          onClick={() => handleClearCutout(item.slot)}
                          className="h-7 px-2 rounded border border-red-400/30 bg-red-500/10 hover:bg-red-500/20 text-[10.5px] font-bold text-red-300 shrink-0 cursor-pointer"
                        >
                          {isEn ? 'Remove' : 'إزالة'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <hr className="border-white/[0.07]" />

            {/* 5. Synchronized Kinetic Subtitles */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Subtitles className="w-4 h-4 text-[#F5B700]" />
                  <span className="text-[13px] font-extrabold text-[#F1F5F9]">
                    {isEn ? 'Kinetic Captions' : 'الترجمة الحركية'}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showSubtitles}
                  aria-label={isEn ? 'Kinetic Captions' : 'الترجمة الحركية'}
                  onClick={() => setShowSubtitles((v) => !v)}
                  className={`w-10 h-5 rounded-full transition-colors p-0.5 cursor-pointer flex items-center ${
                    showSubtitles
                      ? 'bg-[#F5B700] justify-start'
                      : 'bg-white/15 justify-end'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-[#090B0E] block shadow-sm" />
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="kinetic-subtitles-textarea"
                  className="text-[11px] text-[#94A3B8]"
                >
                  {isEn
                    ? `${activePreset.scenes.length} lines (one per scene from 1 to ${activePreset.scenes.length}):`
                    : `${activePreset.scenes.length} أسطر (سطر لكل مشهد من 1 إلى ${activePreset.scenes.length}):`}
                </label>
                <textarea
                  id="kinetic-subtitles-textarea"
                  rows={4}
                  value={subtitlesText}
                  onChange={(e) => setSubtitlesText(e.target.value)}
                  className="w-full rounded-lg bg-[#090B0E] border border-white/[0.1] focus:border-[#F5B700] focus:outline-none px-3 py-2 text-xs leading-relaxed text-[#E2E8F0] resize-none"
                />
              </div>
            </section>

            <hr className="border-white/[0.07]" />

            {/* 5b. Project Cover Art, Caption & Pinned Comment (Shown ONLY for presets with publishMeta) */}
            {localizedPreset.publishMeta && (
              <>
                <section
                  data-testid="project-publish-panel"
                  className="flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-[#F5B700]" />
                      <h2 className="text-[13px] font-extrabold text-[#F1F5F9]">
                        {isEn ? 'Reel Cover & Caption' : 'غلاف الريل والـ Caption'}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetEditableProject}
                      className="text-[11px] font-semibold text-[#94A3B8] hover:text-[#F5B700] transition-colors cursor-pointer"
                    >
                      {isEn ? 'Reset Defaults' : 'استعادة الافتراضي'}
                    </button>
                  </div>

                  {localizedPreset.publishMeta.seriesLabel && (
                    <div
                      dir="ltr"
                      data-testid="project-series-label"
                      className="text-[10.5px] font-mono-tabular font-bold tracking-wide text-[#F5B700] bg-[#F5B700]/10 border border-[#F5B700]/25 rounded-md px-2.5 py-1.5 text-center"
                    >
                      {localizedPreset.publishMeta.seriesLabel}
                    </div>
                  )}

                  {/* Live 9:16 Cover Art Preview + PNG Download */}
                  <div className="flex items-start gap-3 bg-[#090B0E]/85 border border-white/[0.08] rounded-lg p-2.5">
                    <div className="w-[104px] aspect-[9/16] rounded-md overflow-hidden border border-white/[0.12] bg-[#07090C] shrink-0">
                      <Maydan3DPitchCanvas
                        ref={coverCanvasRef}
                        width={1080}
                        height={1920}
                        data-testid="blindside-cover-canvas"
                        className="w-full h-full block"
                      />
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col gap-2">
                      <div className="text-xs font-extrabold text-[#F1F5F9] leading-snug">
                        {localizedPreset.publishMeta.coverHeadline}
                      </div>
                      <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                        {isEn
                          ? presetId === 'build-out-331'
                            ? 'Vertical 9:16 tactical cover for Break the High Press 3-3-1 on the original MAYDAN 3D pitch with 8v8/7v7 badge (1080×1920).'
                            : presetId === 'sideline-trap-6v6'
                              ? 'Vertical 9:16 tactical cover showing the glowing red dribbler boxed against the illuminated gold sideline by discs 4 & 6 (1080×1920).'
                              : presetId === 'pedri-vs-bellingham'
                                ? 'Vertical 9:16 full-bleed 3D stadium cover comparing #8 and #5 with Glassmorphism VS HUD & optional dual cutouts (1080×1920).'
                                : presetId === 'fc-viral-3roles'
                                ? 'Vertical 9:16 viral hook cover with stranded GK as striker, empty goal arrow, & Reels safe zones (1080×1920).'
                                : presetId === '7v7-break-231'
                                  ? 'Vertical 9:16 high-retention cover for How to Break 2-3-1 (7v7) with freeze-frame red exposure & 3D MAYDAN watermark (1080×1920).'
                                  : presetId === '8v8-331'
                                    ? 'Vertical 9:16 cover for the 8v8 3-3-1 blueprint with embedded 3D MAYDAN center-circle watermark (1080×1920).'
                                    : presetId === '7v7-321'
                                      ? 'Vertical 9:16 cover from Scene 1 with obsidian turf and 7v7 tactical discs (1080×1920).'
                                      : presetId === 'position-001'
                                        ? 'Vertical 9:16 cover from Scene 1 with obsidian turf and 6v6 tactical discs (1080×1920).'
                                        : 'Vertical 9:16 dark 3D turf cover with geometric tactical tokens only (1080×1920).'
                          : presetId === 'build-out-331'
                            ? 'غلاف عمودي 9:16 تكتيكي لحلقة كسر الضغط العالي 3-3-1 على ملعب الـ 3D الأصلي مع شارة 8v8 / 7v7 (1080×1920).'
                            : presetId === 'sideline-trap-6v6'
                              ? 'غلاف عمودي 9:16 يظهر المراوغ الأحمر محصوراً على الخط الذهبي المضيء بين القرصين 4 و 6 (1080×1920).'
                              : presetId === 'pedri-vs-bellingham'
                                ? 'غلاف عمودي 9:16 على ملعب 3D كامل الإطار يقارن القرصين 8 و 5 مع بطاقة VS وإمكانية دمج الصور المفرّغة (1080×1920).'
                                : presetId === 'fc-viral-3roles'
                                ? 'غلاف عمودي 9:16 عالي الجاذبية بلقطة التجميد الأولى «الحارس جا راس حربة 🤯» داخل مناطق الأمان (1080×1920).'
                                : presetId === '7v7-break-231'
                                  ? 'غلاف عمودي 9:16 عالي التفاعل لحلقة كيف تكسر الـ 2-3-1 (7v7) مع خطاف التجميد وعلامة MAYDAN الـ 3D (1080×1920).'
                                  : presetId === '8v8-331'
                                    ? 'غلاف عمودي 9:16 لخطة الثماني 3-3-1 (8v8) مع علامة MAYDAN ثلاثية الأبعاد في دائرة المنتصف (1080×1920).'
                                    : presetId === '7v7-321'
                                      ? 'غلاف عمودي 9:16 من المشهد الأول بنفس الملعب الداكن وأقراص السباعي 7v7 (1080×1920).'
                                      : presetId === 'position-001'
                                        ? 'غلاف عمودي 9:16 من المشهد الأول بنفس الملعب والأقراص التكتيكية 6v6 (1080×1920).'
                                        : 'غلاف عمودي 9:16 بعشب 3D داكن وعناصر هندسية فقط (1080×1920).'}
                      </p>
                      <button
                        type="button"
                        onClick={handleDownloadCoverPng}
                        data-testid="download-cover-png-btn"
                        className="h-8 px-2.5 rounded-md border border-[#F5B700]/40 bg-[#F5B700]/12 hover:bg-[#F5B700]/20 text-[#F5B700] text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Download Cover PNG' : 'تحميل الغلاف PNG'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Editable Instagram Caption + Copy */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="project-caption-textarea"
                        className="text-[11px] font-bold text-[#CBD5E1]"
                      >
                        {isEn ? 'Post Caption (Reels / Shorts):' : 'وصف النشر (Instagram Caption):'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleCopyText(captionText, 'caption')}
                        data-testid="copy-caption-btn"
                        className="text-[11px] font-bold text-[#F5B700] hover:text-[#FFC41F] flex items-center gap-1 cursor-pointer"
                      >
                        {copiedTarget === 'caption' ? (
                          <>
                            <Check className="w-3 h-3 text-[#34D399]" />
                            <span className="text-[#34D399]">{isEn ? 'Copied' : 'تم النسخ'}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>{isEn ? 'Copy Caption' : 'نسخ الوصف'}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <textarea
                      id="project-caption-textarea"
                      data-testid="project-caption-textarea"
                      rows={5}
                      value={captionText}
                      onChange={(e) => setCaptionText(e.target.value)}
                      className="w-full rounded-lg bg-[#090B0E] border border-white/[0.1] focus:border-[#F5B700] focus:outline-none px-3 py-2 text-[11.5px] leading-relaxed text-[#E2E8F0] resize-y"
                    />
                  </div>

                  {/* Pinned Comment Box */}
                  <div className="flex flex-col gap-1.5 bg-white/[0.02] border border-white/[0.08] rounded-lg px-2.5 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#CBD5E1]">
                        {isEn ? 'Suggested Pinned Comment:' : 'التعليق المثبّت المقترح:'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(localizedPreset.publishMeta!.pinnedComment, 'comment')
                        }
                        data-testid="copy-comment-btn"
                        className="text-[11px] font-bold text-[#F5B700] hover:text-[#FFC41F] flex items-center gap-1 cursor-pointer"
                      >
                        {copiedTarget === 'comment' ? (
                          <>
                            <Check className="w-3 h-3 text-[#34D399]" />
                            <span className="text-[#34D399]">{isEn ? 'Copied' : 'تم النسخ'}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>{isEn ? 'Copy' : 'نسخ'}</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-[11.5px] text-[#E2E8F0] leading-relaxed">
                      {localizedPreset.publishMeta.pinnedComment}
                    </p>
                  </div>

                  {/* Optional Hashtags Box (Episode 001+) */}
                  {localizedPreset.publishMeta.hashtags && (
                    <div
                      data-testid="project-hashtags-box"
                      className="flex flex-col gap-1.5 bg-white/[0.02] border border-white/[0.08] rounded-lg px-2.5 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#CBD5E1]">
                          {isEn ? 'Hashtags:' : 'الهاشتاقات (Hashtags):'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(localizedPreset.publishMeta!.hashtags!, 'hashtags')
                          }
                          data-testid="copy-hashtags-btn"
                          className="text-[11px] font-bold text-[#F5B700] hover:text-[#FFC41F] flex items-center gap-1 cursor-pointer"
                        >
                          {copiedTarget === 'hashtags' ? (
                            <>
                              <Check className="w-3 h-3 text-[#34D399]" />
                              <span className="text-[#34D399]">{isEn ? 'Copied' : 'تم النسخ'}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>{isEn ? 'Copy' : 'نسخ'}</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                        {localizedPreset.publishMeta.hashtags}
                      </p>
                    </div>
                  )}

                  {/* Optional Audio & SFX Direction Note */}
                  {localizedPreset.publishMeta.audioNotes && (
                    <div className="flex flex-col gap-1 bg-white/[0.02] border border-white/[0.08] rounded-lg px-2.5 py-2">
                      <span className="text-[11px] font-bold text-[#CBD5E1]">
                        {isEn ? 'Audio & SFX Direction:' : 'إخراج الصوت والمؤثرات:'}
                      </span>
                      <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                        {localizedPreset.publishMeta.audioNotes}
                      </p>
                    </div>
                  )}

                  {/* Optional Collapsible 3D Scene Prompts Reference (All Ordered Scenes) */}
                  {localizedPreset.publishMeta.scenePrompts &&
                    localizedPreset.publishMeta.scenePrompts.length > 0 && (
                      <details
                        data-testid="project-scene-prompts"
                        className="bg-white/[0.02] border border-white/[0.08] rounded-lg px-2.5 py-2"
                      >
                        <summary className="text-[11px] font-bold text-[#CBD5E1] cursor-pointer select-none">
                          {isEn
                            ? `3D Visual Prompts (${localizedPreset.publishMeta.scenePrompts.length} Scenes)`
                            : `برومبتات المشاهد الـ ${localizedPreset.publishMeta.scenePrompts.length} (3D Visual Prompts)`}
                        </summary>
                        <div className="mt-2.5 flex flex-col gap-2">
                          {localizedPreset.publishMeta.scenePrompts.map((promptText, pIdx) => {
                            const sceneTitle =
                              localizedPreset.sceneLabels[pIdx] ??
                              activePreset.scenes[pIdx]?.label ??
                              `Scene ${pIdx + 1}`;
                            const copyKey = `prompt-${pIdx}`;
                            return (
                              <div
                                key={pIdx}
                                className="flex flex-col gap-1 bg-[#090B0E] border border-white/[0.07] rounded-md p-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10.5px] font-bold text-[#F5B700]">
                                    {sceneTitle}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyText(promptText, copyKey)}
                                    className="text-[10px] font-bold text-[#94A3B8] hover:text-[#F5B700] flex items-center gap-1 cursor-pointer"
                                  >
                                    {copiedTarget === copyKey ? (
                                      <>
                                        <Check className="w-3 h-3 text-[#34D399]" />
                                        <span className="text-[#34D399]">{isEn ? 'Done' : 'تم'}</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3 h-3" />
                                        <span>{isEn ? 'Copy' : 'نسخ'}</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                                <p
                                  dir="ltr"
                                  className="text-[10.5px] leading-relaxed text-[#CBD5E1] text-left font-mono"
                                >
                                  {promptText}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </details>
                    )}
                </section>

                <hr className="border-white/[0.07]" />
              </>
            )}

            {/* 6. MP4 Export Panel */}
            <section className="flex flex-col gap-3 pb-2">
              <div className="flex items-center justify-between">
                <h2 className="text-[13px] font-extrabold text-[#F1F5F9]">
                  {isEn ? 'Export Reel (MP4)' : 'تصدير الريلز (MP4)'}
                </h2>
                <span dir="ltr" className="text-[11px] font-mono-tabular text-[#94A3B8]">
                  H.264 · AAC {Math.round(TARGET_AUDIO_SAMPLE_RATE / 1000)}kHz · {activeFps} FPS
                </span>
              </div>

              <div className="flex items-center justify-between text-xs bg-white/[0.02] border border-white/[0.07] rounded-lg px-3 py-1.5">
                <span className="text-[#94A3B8]">
                  {isEn ? 'Baked export duration:' : 'مدة التصدير المخبوزة:'}
                </span>
                <span
                  data-testid="final-export-duration"
                  className="font-bold text-[#F5B700]"
                >
                  {isEn
                    ? `Final duration: ${totalDuration.toFixed(1)}s`
                    : `المدة النهائية: ${totalDuration.toFixed(1)} ثانية`}
                </span>
              </div>

              {!isExporting ? (
                <button
                  type="button"
                  onClick={handleExportMp4}
                  data-testid="export-mp4-btn"
                  className="h-11 w-full rounded-lg bg-[#F5B700] hover:bg-[#FFC41F] text-[#090B0E] text-sm font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4 stroke-[2.5]" />
                  <span>
                    {isEn
                      ? `Export MP4 Video (${aspectCfg.width}×${aspectCfg.height})`
                      : `تصدير فيديو MP4 (${aspectCfg.width}×${aspectCfg.height})`}
                  </span>
                </button>
              ) : (
                <div
                  data-testid="export-progress-panel"
                  className="flex flex-col gap-2.5 bg-white/[0.03] border border-[#F5B700]/30 rounded-lg p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#F5B700]">{exportPhaseLabel}</span>
                    <span dir="ltr" className="font-mono-tabular text-[#CBD5E1]">
                      {exportProgress?.pct ?? 0}% ({exportProgress?.frame ?? 0}/
                      {exportProgress?.totalFrames ?? 0})
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#F5B700] transition-all duration-150"
                      style={{ width: `${exportProgress?.pct ?? 0}%` }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleCancelExport}
                    className="h-8 rounded-md border border-white/[0.12] hover:bg-white/[0.06] text-xs font-bold text-[#CBD5E1] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Cancel Export' : 'إلغاء التصدير'}</span>
                  </button>
                </div>
              )}

              {exportSuccessMsg && (
                <p role="status" className="text-xs text-[#34D399] leading-relaxed">
                  {exportSuccessMsg}
                </p>
              )}

              {exportError && (
                <p role="alert" className="text-xs text-[#F87171] leading-relaxed">
                  {exportError}
                </p>
              )}
            </section>
          </aside>
        )}
      </div>
    </div>
  );
}
