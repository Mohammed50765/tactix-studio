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
  Mp4ExportProgress,
  downloadMp4Blob,
  exportMaydanMp4,
  isWebCodecsMp4Supported,
} from './mp4Exporter';
import {
  ASPECT_RATIO_CONFIGS,
  AspectRatioId,
  MAYDAN_PRESETS,
  MaydanPresetId,
  PRESET_LIST,
} from './presets';
import { renderMaydanFrame } from './renderer';
import {
  MAYDAN_TTS_VOICES,
  MaydanTtsVoice,
  combineSceneScriptsForSingleTts,
  generateMaydanFullVoiceover,
} from './ttsClient';

interface LoadedVoiceInfo {
  name: string;
  durationSec: number;
  trimmedLeadingSec: number;
  trimmedTrailingSec?: number;
}

function formatSec(sec: number): string {
  return `${Math.max(0, sec).toFixed(1)}s`;
}

function getProjectStorageKey(id: MaydanPresetId): string | null {
  if (id === 'blind-side-001') return 'maydan-project:blind-side-001';
  if (id === 'position-001') return 'maydan-project:position-001';
  if (id === '7v7-321') return 'maydan-project:7v7-321';
  return null;
}

interface SavedEditableProject {
  sceneScripts: string[];
  subtitlesText: string;
  beatEnds: BeatEndsTuple;
  captionText: string;
}

function loadSavedProject(id: MaydanPresetId): SavedEditableProject | null {
  const key = getProjectStorageKey(id);
  if (!key || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedEditableProject>;
    const defaults = MAYDAN_PRESETS[id];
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
          : (defaults.publishMeta?.caption ?? ''),
    };
  } catch {
    return null;
  }
}

function saveEditableProject(id: MaydanPresetId, data: SavedEditableProject): void {
  const key = getProjectStorageKey(id);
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
  if (raw === '7v7-321') return '7v7-321';
  if (raw === 'position-001') return 'position-001';
  if (raw === 'blind-side-001') return 'blind-side-001';
  if (raw === '5v5-121') return '5v5-121';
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

export function MaydanStudio(): React.ReactElement {
  const initialPresetId = useMemo(() => getInitialPresetFromUrl(), []);
  const initialSavedProject = useMemo(
    () => loadSavedProject(initialPresetId),
    [initialPresetId]
  );

  const [presetId, setPresetId] = useState<MaydanPresetId>(initialPresetId);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioId>(() => getInitialAspectRatioFromUrl());

  const activePreset = MAYDAN_PRESETS[presetId];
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
  const [voiceSpeed, setVoiceSpeed] = useState<number>(DEFAULT_VOICE_SPEED);

  const activeSchedule = useMemo<SceneSchedule>(() => {
    const baseWithOffset = baseSchedule
      ? applySyncOffsetToSchedule(baseSchedule, syncOffsetSec)
      : scheduleFromBeatEnds(applySyncOffsetToBeats(beatEnds, syncOffsetSec));
    return scaleScheduleBySpeed(baseWithOffset, voiceSpeed);
  }, [baseSchedule, beatEnds, syncOffsetSec, voiceSpeed]);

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
  const [showSubtitles, setShowSubtitles] = useState<boolean>(true);
  const [subtitlesText, setSubtitlesText] = useState<string>(() =>
    initialSavedProject
      ? initialSavedProject.subtitlesText
      : MAYDAN_PRESETS[initialPresetId].defaultSubtitlesText
  );
  const [waveformPeaks, setWaveformPeaks] = useState<number[] | null>(null);

  const [sceneScripts, setSceneScripts] = useState<string[]>(() =>
    initialSavedProject
      ? [...initialSavedProject.sceneScripts]
      : [...MAYDAN_PRESETS[initialPresetId].defaultScripts]
  );
  const [captionText, setCaptionText] = useState<string>(() =>
    initialSavedProject
      ? initialSavedProject.captionText
      : (MAYDAN_PRESETS[initialPresetId].publishMeta?.caption ?? '')
  );
  const [copiedTarget, setCopiedTarget] = useState<'caption' | 'comment' | 'hashtags' | string | null>(null);

  const [aiVoice, setAiVoice] = useState<MaydanTtsVoice>('Fenrir');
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
  const aspectCfgRef = useRef(aspectCfg);
  const activeScheduleRef = useRef<SceneSchedule>(activeSchedule);
  const subtitleLinesRef = useRef<string[]>([]);
  const showSubtitlesRef = useRef<boolean>(showSubtitles);
  const cuesRef = useRef(
    buildScheduledSfx(MAYDAN_PRESETS[getInitialPresetFromUrl()].defaultBeatEnds, getInitialPresetFromUrl())
  );

  const subtitleLines = useMemo(
    () => parseSubtitlesLines(subtitlesText, activePreset.scenes.length),
    [subtitlesText, activePreset.scenes.length]
  );
  const scheduledCues = useMemo(
    () => buildScheduledSfx(activeSchedule, presetId),
    [activeSchedule, presetId]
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
    const frame =
      presetIdRef.current === '7v7-321'
        ? evaluateMaydan7v7_321Frame(t, activeScheduleRef.current, subtitleLinesRef.current)
        : presetIdRef.current === 'position-001'
          ? evaluateMaydanPosition001Frame(t, activeScheduleRef.current, subtitleLinesRef.current)
          : presetIdRef.current === 'blind-side-001'
            ? evaluateMaydanBlindSideFrame(t, activeScheduleRef.current, subtitleLinesRef.current)
            : presetIdRef.current === '5v5-121'
              ? evaluateMaydan5v5Frame(t, activeScheduleRef.current, subtitleLinesRef.current)
              : evaluateMaydanFrame(t, activeScheduleRef.current, subtitleLinesRef.current);
    renderMaydanFrame(ctx, frame, {
      showSubtitles: showSubtitlesRef.current,
      width: dims.width,
      height: dims.height,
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
  }, [drawAtTime, activeSchedule, subtitleLines, showSubtitles, presetId, aspectCfg]);

  // Render live 9:16 Cover Art preview when a standalone publishable project is active and sidebar is open
  useEffect(() => {
    if (
      (presetId !== 'blind-side-001' && presetId !== 'position-001' && presetId !== '7v7-321') ||
      !sidebarOpen
    ) {
      return;
    }
    const renderCover = () => {
      const coverCanvas = coverCanvasRef.current;
      if (!coverCanvas) return;
      const ctx = coverCanvas.getContext('2d', { alpha: false });
      if (!ctx) return;
      const coverFrame =
        presetId === '7v7-321'
          ? evaluate7v7_321CoverFrame()
          : presetId === 'position-001'
            ? evaluatePosition001CoverFrame()
            : evaluateBlindSideCoverFrame();
      renderMaydanFrame(ctx, coverFrame, {
        showSubtitles: false,
        width: 1080,
        height: 1920,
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
  }, [presetId, sidebarOpen]);

  // Persist standalone editable project settings automatically in localStorage per project ID
  useEffect(() => {
    if (!getProjectStorageKey(presetId)) return;
    saveEditableProject(presetId, {
      sceneScripts,
      subtitlesText,
      beatEnds,
      captionText,
    });
  }, [presetId, sceneScripts, subtitlesText, beatEnds, captionText]);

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
    const savedProject = loadSavedProject(nextId);
    stopPlayback();
    setIsAuditioningVoice(false);
    audioRef.current?.clearVoice();
    audioRef.current?.setPresetId(nextId);

    presetIdRef.current = nextId;
    setPresetId(nextId);

    setSceneScripts(
      savedProject ? [...savedProject.sceneScripts] : [...nextPreset.defaultScripts]
    );
    setBaseSchedule(null);
    setSyncOffsetSec(0);
    setVoiceSpeed(DEFAULT_VOICE_SPEED);
    voiceSpeedRef.current = DEFAULT_VOICE_SPEED;
    applyBeats(savedProject ? [...savedProject.beatEnds] : [...nextPreset.defaultBeatEnds]);
    setSubtitlesText(
      savedProject ? savedProject.subtitlesText : nextPreset.defaultSubtitlesText
    );
    if (nextPreset.publishMeta) {
      setCaptionText(savedProject?.captionText ?? nextPreset.publishMeta.caption);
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
    const coverFrame =
      presetId === '7v7-321'
        ? evaluate7v7_321CoverFrame()
        : presetId === 'position-001'
          ? evaluatePosition001CoverFrame()
          : evaluateBlindSideCoverFrame();
    renderMaydanFrame(ctx, coverFrame, {
      showSubtitles: false,
      width: 1080,
      height: 1920,
    });
    offscreen.toBlob((blob) => {
      if (!blob) return;
      downloadMp4Blob(blob, `${activePreset.exportSlug}-cover-1080x1920.png`);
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
    const key = getProjectStorageKey(presetId);
    if (key) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore
      }
    }
    setSceneScripts([...defaults.defaultScripts]);
    setSubtitlesText(defaults.defaultSubtitlesText);
    setBaseSchedule(null);
    setSyncOffsetSec(0);
    applyBeats([...defaults.defaultBeatEnds]);
    setCaptionText(defaults.publishMeta?.caption ?? '');
  };

  const handleGenerateFullVoice = async () => {
    if (isGeneratingAiVoice) return;
    const combinedScript = combineSceneScriptsForSingleTts(sceneScripts);
    if (!combinedScript) {
      setAiVoiceError('يرجى كتابة نص التعليق الصوتي قبل التوليد.');
      return;
    }

    setAiVoiceError(null);
    setVoiceError(null);
    setExportSuccessMsg(null);
    setIsAuditioningVoice(false);
    stopPlayback();
    setIsGeneratingAiVoice(true);
    const is5v5 = presetId === '5v5-121';
    setAiProgressText('جاري توليد التعليق الصوتي الطبيعي كاملاً بطلب واحد...');

    try {
      const generated = await generateMaydanFullVoiceover({
        script: combinedScript,
        voiceName: aiVoice,
        pace: 'natural',
        onRateLimitWait: () => {
          setAiProgressText('انتظار قصير لإكمال توليد الصوت...');
        },
      });

      setAiProgressText('جاري تجهيز الصوت بدقة 48kHz ومزامنة المشاهد...');
      const engine = getAudioEngine();
      const splitRatios = computeScriptSplitRatios(sceneScripts, activePreset.splitRatios);
      const currentSpeed = voiceSpeedRef.current;
      const loaded = await engine.loadSingleTtsVoice({
        trimmedSamples: generated.trimmedSamples,
        sourceSampleRate: generated.sampleRate,
        voiceNameLabel: `AI (${generated.voiceName}) · طلب واحد`,
        trimmedLeadingSec: generated.trimmedLeadingSec,
        trimmedTrailingSec: generated.trimmedTrailingSec,
        splitRatios,
        initialSpeed: currentSpeed,
        outroBreathSec: is5v5 ? 0.15 : 0.35,
      });

      const effectiveDur = engine.getVoiceBuffer()?.duration ?? loaded.durationSec / currentSpeed;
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

      activeScheduleRef.current = scaleScheduleBySpeed(loaded.sceneSchedule, currentSpeed);
      timeRef.current = 0;
      setCurrentTime(0);
      drawAtTime(0);
    } catch (err) {
      setAiVoiceError(
        err instanceof Error
          ? err.message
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
    downloadMp4Blob(aiWavBlob, `${activePreset.exportSlug}-voiceover-${aiVoice.toLowerCase()}.wav`);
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
      const currentSpeed = voiceSpeedRef.current;
      const loaded = await engine.loadVoiceFile(file, activePreset.splitRatios, {
        initialSpeed: currentSpeed,
        outroBreathSec: is5v5 ? 0.15 : 0.35,
      });
      const effectiveDur = engine.getVoiceBuffer()?.duration ?? loaded.durationSec / currentSpeed;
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
          ? `تعذر قراءة الملف الصوتي: ${err.message}`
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
    setVoiceSpeed(DEFAULT_VOICE_SPEED);
    voiceSpeedRef.current = DEFAULT_VOICE_SPEED;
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
        'متصفحك لا يدعم WebCodecs للتصدير المباشر. يرجى استخدام Chrome أو Edge.'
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
      totalFrames: Math.round(totalDuration * EXPORT_FPS),
    });

    try {
      const result = await exportMaydanMp4({
        beatEnds: effectiveBeatEnds,
        sceneSchedule: activeSchedule,
        subtitleLines,
        showSubtitles,
        sfxVolume,
        voiceBuffer: audioRef.current?.getVoiceBuffer() ?? null,
        presetId,
        canvasWidth: aspectCfg.width,
        canvasHeight: aspectCfg.height,
        filenameSlug: activePreset.exportSlug,
        onProgress: (info) => setExportProgress(info),
        signal: controller.signal,
      });

      downloadMp4Blob(result.blob, result.filename);
      setExportSuccessMsg(
        `تم تجهيز وتنزيل ${result.filename} (${result.durationSec.toFixed(1)}s · ${result.frameCount} إطار).`
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setExportError('تم إلغاء عملية التصدير.');
      } else {
        setExportError(
          err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء تصدير الفيديو.'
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
      ? 'مزج الصوت والمؤثرات'
      : exportProgress?.phase === 'video'
        ? `ترميز إطارات ${aspectCfg.width}×${aspectCfg.height}`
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
      dir="rtl"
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
            aria-label="اختيار قالب الفيديو التكتيكي"
            data-testid="preset-select"
            value={presetId}
            disabled={isAnyTtsBusy || isExporting}
            onChange={(e) => handlePresetChange(e.target.value as MaydanPresetId)}
            className="h-8 max-w-[180px] sm:max-w-[260px] rounded-lg bg-[#090B0E] border border-white/[0.12] focus:border-[#F5B700] focus:outline-none px-2.5 text-xs font-bold text-[#F1F5F9] cursor-pointer truncate disabled:opacity-55"
          >
            {PRESET_LIST.map((preset) => (
              <option key={preset.id} value={preset.id} className="bg-[#0D1014] text-[#F1F5F9]">
                {preset.selectLabel}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {/* Aspect Ratio Switcher (9:16 | 4:5 | 16:9) */}
          <div
            dir="ltr"
            role="group"
            aria-label="نسبة العرض"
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
            <span>{EXPORT_FPS} FPS</span>
            <span className="text-white/20">·</span>
            <span>{formatSec(totalDuration)}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-expanded={sidebarOpen}
            aria-controls="maydan-inspector-sidebar"
            className="h-9 px-2.5 sm:px-3 rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.07] text-xs font-semibold text-[#CBD5E1] flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#F5B700]" />
            <span className="hidden xs:inline sm:inline">{sidebarOpen ? 'إخفاء اللوحة' : 'الإعدادات'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportMp4}
            disabled={isExporting}
            className="h-9 px-3 sm:px-3.5 rounded-lg bg-[#F5B700] hover:bg-[#FFC41F] disabled:opacity-50 text-[#090B0E] text-xs font-extrabold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>{isExporting ? 'جاري التصدير...' : 'تصدير MP4'}</span>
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
              <canvas
                ref={canvasRef}
                width={aspectCfg.width}
                height={aspectCfg.height}
                data-testid="maydan-canvas"
                data-preset={presetId}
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
                aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل المعاينة'}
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
                aria-label="العودة للبداية"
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
                aria-label="شريط الوقت"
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
                aria-label="تكرار التشغيل"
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
                <span>سرعة الصوت</span>
              </div>

              <input
                type="range"
                min={MIN_VOICE_SPEED}
                max={MAX_VOICE_SPEED}
                step={VOICE_SPEED_STEP}
                value={voiceSpeed}
                disabled={isExporting || isAnyTtsBusy}
                onChange={(e) => handleVoiceSpeedChange(Number(e.target.value))}
                aria-label="سرعة الصوت"
                data-testid="voice-speed-slider"
                dir="ltr"
                className="flex-1 min-w-0 accent-[#F5B700] h-1.5 bg-white/15 rounded-lg cursor-pointer disabled:opacity-50"
              />

              <button
                type="button"
                onClick={() => handleVoiceSpeedChange(DEFAULT_VOICE_SPEED)}
                disabled={isExporting || isAnyTtsBusy}
                title="إعادة السرعة إلى 1.00x"
                data-testid="voice-speed-value"
                dir="ltr"
                className={`h-6 px-2 rounded-md border text-[11px] font-mono-tabular font-bold shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${
                  Math.abs(voiceSpeed - 1.0) >= 0.01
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
                activePreset.scenes.length <= 4
                  ? 'grid-cols-2 sm:grid-cols-4'
                  : activePreset.scenes.length > 6
                    ? 'grid-cols-4 sm:grid-cols-8'
                    : 'grid-cols-3 sm:grid-cols-6'
              }`}
              role="group"
              aria-label="الانتقال السريع بين المشاهد"
            >
              {activePreset.scenes.map((scene) => {
                const isActive = activeSceneIndex === scene.index;
                return (
                  <button
                    key={scene.index}
                    type="button"
                    onClick={() => jumpToScene(scene.index)}
                    aria-label={`الانتقال إلى ${scene.label}`}
                    aria-pressed={isActive}
                    className={`h-8 px-1.5 rounded-md text-[10.5px] font-bold transition-colors whitespace-nowrap truncate cursor-pointer ${
                      isActive
                        ? 'bg-[#F5B700]/16 text-[#F5B700] border border-[#F5B700]/45'
                        : 'bg-white/[0.02] text-[#94A3B8] border border-white/[0.06] hover:bg-white/[0.06] hover:text-[#F1F5F9]'
                    }`}
                  >
                    {activePreset.shortChipLabels[scene.index] ?? `${scene.index + 1}`}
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
            aria-label="لوحة التحكم والتصدير"
            className="w-full lg:w-[400px] shrink-0 border-t lg:border-t-0 lg:border-r border-white/[0.08] bg-[#0D1014] overflow-y-auto p-4 lg:p-5 flex flex-col gap-5"
          >
            {/* 1. Single-Call Built-in AI Voiceover Generator (Natural 1.00x · 48kHz) */}
            <section data-testid="ai-voiceover-panel" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#F5B700]" />
                  <h2 className="text-[13px] font-extrabold text-[#F1F5F9]">
                    مولّد الصوت (طلب واحد · 48kHz)
                  </h2>
                </div>
                {voiceInfo && (
                  <button
                    type="button"
                    onClick={handleClearVoice}
                    className="text-[11px] font-semibold text-[#F87171] hover:text-[#FCA5A5] flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>إزالة الصوت</span>
                  </button>
                )}
              </div>

              {/* Voice Selector */}
              <div className="flex flex-col gap-1">
                <label htmlFor="ai-voice-select" className="text-[11px] text-[#94A3B8]">
                  صوت المحلل (يُرسل النص كاملاً في طلب TTS واحد · 48kHz):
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
                      {voice.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Editable Scene Script Boxes (Combined into ONE single TTS call) */}
              <div className="flex flex-col gap-2">
                {activePreset.scenes.map((scene, idx) => {
                  const inputId = `scene-script-${idx + 1}`;
                  return (
                    <div
                      key={scene.index}
                      className="flex flex-col gap-1.5 rounded-lg bg-[#090B0E]/85 border border-white/[0.08] p-2.5"
                    >
                      <label
                        htmlFor={inputId}
                        className="text-[11px] font-bold text-[#CBD5E1] truncate"
                      >
                        {scene.label}
                      </label>
                      <textarea
                        id={inputId}
                        data-testid={inputId}
                        rows={2}
                        value={sceneScripts[idx] ?? ''}
                        onChange={(e) => handleSceneScriptChange(idx, e.target.value)}
                        disabled={isAnyTtsBusy}
                        className="w-full rounded bg-[#0D1014] border border-white/[0.08] focus:border-[#F5B700] focus:outline-none px-2.5 py-1.5 text-[11.5px] leading-relaxed text-[#E2E8F0] resize-y disabled:opacity-60"
                      />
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
                      {aiProgressText ?? 'جاري توليد الصوت...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>توليد الصوت كاملاً (طلب واحد)</span>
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
                    <span>تحميل الصوت WAV (48kHz)</span>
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
                  أو رفع تعليق صوتي محلي (بديل)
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
                    ? 'جاري معالجة الملف الصوتي...'
                    : voiceInfo
                      ? 'استبدال ملف التعليق الصوتي'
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
                        <span>تنظيف الحواف:</span>
                        <span dir="ltr" className="font-mono-tabular">
                          {Math.round(voiceInfo.trimmedLeadingSec * 1000)}ms
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleVoiceAudition}
                      aria-label={isAuditioningVoice ? 'إيقاف معاينة الصوت' : 'معاينة الصوت المرفوع'}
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
                      <span>{isAuditioningVoice ? 'إيقاف' : 'فحص الصوت'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] leading-relaxed text-[#94A3B8]">
                  يتم الحفاظ على الإيقاع الطبيعي 1.00x بدون قصّ داخلي للوقفات، مع تنظيف الصمت الميت عند البداية والنهاية فقط.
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
                  مزامنة الصوت والمشاهد الـ {activePreset.scenes.length}
                </h2>
                <button
                  type="button"
                  onClick={handleResetBeats}
                  className="text-[11px] font-semibold text-[#94A3B8] hover:text-[#F5B700] transition-colors cursor-pointer"
                >
                  إعادة {activePreset.defaultTotalDurationSec.toFixed(1)}s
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
                aria-label="المخطط الموجي للصوت وعلامات المشاهد"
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
                    إزاحة التزامن (صورة / صوت)
                  </label>
                  <div className="flex items-center gap-2">
                    {Math.abs(syncOffsetSec) > 0.001 && (
                      <button
                        type="button"
                        onClick={() => setSyncOffsetSec(0)}
                        className="text-[10px] font-semibold text-[#94A3B8] hover:text-[#F5B700] cursor-pointer"
                      >
                        تصفير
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
                {activePreset.scenes.map((scene, idx) => {
                  const win = activeSchedule.scenes[idx] ?? { startSec: 0, endSec: totalDuration };
                  const inputId = `beat-end-${idx + 1}`;
                  return (
                    <div
                      key={scene.index}
                      className="flex flex-col gap-1 bg-white/[0.02] border border-white/[0.07] rounded-lg px-2.5 py-2"
                    >
                      <label
                        htmlFor={inputId}
                        className="text-[11px] font-bold text-[#CBD5E1] truncate"
                      >
                        {idx + 1}. {scene.topCallout.replace(/[❌⚠️✓]/g, '').trim()}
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
                          aria-label={`نهاية ${scene.label} بالثواني`}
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
                  مؤثرات الملعب الطبيعية
                </label>
                <div className="flex items-center gap-2">
                  <span dir="ltr" className="text-xs font-mono-tabular text-[#CBD5E1]">
                    {Math.round(sfxVolume * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleSfxMute}
                    aria-label={sfxVolume > 0 ? 'كتم المؤثرات' : 'تفعيل المؤثرات'}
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
                {presetId === 'position-001'
                  ? 'نبض تكتيكي داكن 110 BPM + مؤثرات المسح والاعتراض والرجوع واللمسة الواحدة مع إبقاء التعليق الصوتي واضحاً تماماً.'
                  : presetId === 'blind-side-001'
                    ? 'مؤثرات حركة وتمرير تكتيكية + نبض رياضي سينمائي خافت جداً يبقي التعليق الصوتي واضحاً تماماً.'
                    : 'ضربات تمرير وتسديد، صفارة قطع، إعادة شريط، وصوت ملعب خافت جداً بدون موسيقى.'}
              </p>
            </section>

            <hr className="border-white/[0.07]" />

            {/* 5. Synchronized Kinetic Arabic Subtitles */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Subtitles className="w-4 h-4 text-[#F5B700]" />
                  <span className="text-[13px] font-extrabold text-[#F1F5F9]">
                    الترجمة الحركية
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={showSubtitles}
                  aria-label="الترجمة الحركية"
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
                  {activePreset.scenes.length} أسطر (سطر لكل مشهد من 1 إلى {activePreset.scenes.length}):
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

            {/* 5b. Project 001 Cover Art, Caption & Pinned Comment (Shown ONLY for presets with publishMeta) */}
            {activePreset.publishMeta && (
              <>
                <section
                  data-testid="project-publish-panel"
                  className="flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-[#F5B700]" />
                      <h2 className="text-[13px] font-extrabold text-[#F1F5F9]">
                        غلاف الريل والـ Caption
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetEditableProject}
                      className="text-[11px] font-semibold text-[#94A3B8] hover:text-[#F5B700] transition-colors cursor-pointer"
                    >
                      استعادة الافتراضي
                    </button>
                  </div>

                  {activePreset.publishMeta.seriesLabel && (
                    <div
                      dir="ltr"
                      data-testid="project-series-label"
                      className="text-[10.5px] font-mono-tabular font-bold tracking-wide text-[#F5B700] bg-[#F5B700]/10 border border-[#F5B700]/25 rounded-md px-2.5 py-1.5 text-center"
                    >
                      {activePreset.publishMeta.seriesLabel}
                    </div>
                  )}

                  {/* Live 9:16 Cover Art Preview + PNG Download */}
                  <div className="flex items-start gap-3 bg-[#090B0E]/85 border border-white/[0.08] rounded-lg p-2.5">
                    <div className="w-[104px] aspect-[9/16] rounded-md overflow-hidden border border-white/[0.12] bg-[#07090C] shrink-0">
                      <canvas
                        ref={coverCanvasRef}
                        width={1080}
                        height={1920}
                        data-testid="blindside-cover-canvas"
                        className="w-full h-full block"
                      />
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col gap-2">
                      <div className="text-xs font-extrabold text-[#F1F5F9] leading-snug">
                        {activePreset.publishMeta.coverHeadline}
                      </div>
                      <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                        {presetId === '7v7-321'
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
                        <span>تحميل الغلاف PNG</span>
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
                        وصف النشر (Instagram Caption):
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
                            <span className="text-[#34D399]">تم النسخ</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>نسخ الوصف</span>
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
                        التعليق المثبّت المقترح:
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(activePreset.publishMeta!.pinnedComment, 'comment')
                        }
                        data-testid="copy-comment-btn"
                        className="text-[11px] font-bold text-[#F5B700] hover:text-[#FFC41F] flex items-center gap-1 cursor-pointer"
                      >
                        {copiedTarget === 'comment' ? (
                          <>
                            <Check className="w-3 h-3 text-[#34D399]" />
                            <span className="text-[#34D399]">تم النسخ</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>نسخ</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-[11.5px] text-[#E2E8F0] leading-relaxed">
                      {activePreset.publishMeta.pinnedComment}
                    </p>
                  </div>

                  {/* Optional Hashtags Box (Episode 001+) */}
                  {activePreset.publishMeta.hashtags && (
                    <div
                      data-testid="project-hashtags-box"
                      className="flex flex-col gap-1.5 bg-white/[0.02] border border-white/[0.08] rounded-lg px-2.5 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#CBD5E1]">
                          الهاشتاقات (Hashtags):
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(activePreset.publishMeta!.hashtags!, 'hashtags')
                          }
                          data-testid="copy-hashtags-btn"
                          className="text-[11px] font-bold text-[#F5B700] hover:text-[#FFC41F] flex items-center gap-1 cursor-pointer"
                        >
                          {copiedTarget === 'hashtags' ? (
                            <>
                              <Check className="w-3 h-3 text-[#34D399]" />
                              <span className="text-[#34D399]">تم النسخ</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>نسخ</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                        {activePreset.publishMeta.hashtags}
                      </p>
                    </div>
                  )}

                  {/* Optional Audio & SFX Direction Note */}
                  {activePreset.publishMeta.audioNotes && (
                    <div className="flex flex-col gap-1 bg-white/[0.02] border border-white/[0.08] rounded-lg px-2.5 py-2">
                      <span className="text-[11px] font-bold text-[#CBD5E1]">
                        إخراج الصوت والمؤثرات (110 BPM):
                      </span>
                      <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                        {activePreset.publishMeta.audioNotes}
                      </p>
                    </div>
                  )}

                  {/* Optional Collapsible 3D Scene Prompts Reference (All 6 Ordered Scenes) */}
                  {activePreset.publishMeta.scenePrompts &&
                    activePreset.publishMeta.scenePrompts.length > 0 && (
                      <details
                        data-testid="project-scene-prompts"
                        className="bg-white/[0.02] border border-white/[0.08] rounded-lg px-2.5 py-2"
                      >
                        <summary className="text-[11px] font-bold text-[#CBD5E1] cursor-pointer select-none">
                          برومبتات المشاهد الـ {activePreset.publishMeta.scenePrompts.length} (3D Visual Prompts)
                        </summary>
                        <div className="mt-2.5 flex flex-col gap-2">
                          {activePreset.publishMeta.scenePrompts.map((promptText, pIdx) => {
                            const sceneTitle =
                              activePreset.scenes[pIdx]?.label ?? `Scene ${pIdx + 1}`;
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
                                        <span className="text-[#34D399]">تم</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3 h-3" />
                                        <span>نسخ</span>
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
                  تصدير الريلز (MP4)
                </h2>
                <span dir="ltr" className="text-[11px] font-mono-tabular text-[#94A3B8]">
                  H.264 · AAC {Math.round(TARGET_AUDIO_SAMPLE_RATE / 1000)}kHz · {EXPORT_FPS} FPS
                </span>
              </div>

              <div className="flex items-center justify-between text-xs bg-white/[0.02] border border-white/[0.07] rounded-lg px-3 py-1.5">
                <span className="text-[#94A3B8]">مدة التصدير المخبوزة:</span>
                <span
                  data-testid="final-export-duration"
                  className="font-bold text-[#F5B700]"
                >
                  المدة النهائية: {totalDuration.toFixed(1)} ثانية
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
                    تصدير فيديو MP4 ({aspectCfg.width}×{aspectCfg.height})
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
                    <span>إلغاء التصدير</span>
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
