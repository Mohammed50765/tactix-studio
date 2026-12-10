import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Scan,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AudioEngine } from './AudioEngine';
import {
  BUILTIN_EPISODES,
  DEFAULT_EPISODE,
  type EpisodeConfig,
  generateEpisodeWithAi,
  syncEpisodeToAudioDuration,
} from './episodes';
import { type ProjectedLabelCoords, ThreeScene } from './ThreeScene';
import {
  type BlindSpotFrameState,
  evaluateBlindSpotFrame,
  resolveCalloutLabelPositions,
} from './timeline';
import {
  exportBakedReel1080x1920,
  type ExportFps,
} from './VideoExporter';
import {
  type DocumentaryVoiceName,
  VoiceoverManager,
  type VoiceoverTrackInfo,
} from './VoiceoverManager';

function formatTimecode(sec: number, maxSec: number): string {
  const clamped = Math.max(0, Math.min(maxSec, sec));
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const tenths = Math.floor((clamped - Math.floor(clamped)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export const BlindSpot3DStudio: React.FC = () => {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<ThreeScene | null>(null);
  const audioRef = useRef<AudioEngine | null>(null);
  const voiceMgrRef = useRef<VoiceoverManager | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  // Episode state (Flagship 47.0s episode active by default)
  const [episodes, setEpisodes] = useState<EpisodeConfig[]>(() => [...BUILTIN_EPISODES]);
  const [activeEpisode, setActiveEpisode] = useState<EpisodeConfig>(DEFAULT_EPISODE);
  const [scriptText, setScriptText] = useState<string>(DEFAULT_EPISODE.voiceoverScript);

  // Playback & visual state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [showSafeZones, setShowSafeZones] = useState<boolean>(false);
  const [frameState, setFrameState] = useState<BlindSpotFrameState>(() =>
    evaluateBlindSpotFrame(0, DEFAULT_EPISODE)
  );
  const [labelCoords, setLabelCoords] = useState<ProjectedLabelCoords>({
    p2: { xPct: 72, yPct: 58, visible: true },
    p8: { xPct: 48, yPct: 54, visible: true },
    floating: [],
  });

  // Audio & Voiceover state
  const [muted, setMuted] = useState<boolean>(false);
  const [sfxVolume, setSfxVolume] = useState<number>(0.78);
  const [voiceVolume, setVoiceVolume] = useState<number>(0.95);
  const [selectedVoice, setSelectedVoice] = useState<DocumentaryVoiceName>('Charon');
  const [voiceTrack, setVoiceTrack] = useState<VoiceoverTrackInfo | null>(null);
  const [voiceBusy, setVoiceBusy] = useState<boolean>(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // Export state
  const [exportFps, setExportFps] = useState<ExportFps>(30);
  const [exporting, setExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  // Collapsible Control Panels (Collapsed by default so the 9:16 3D stage is the hero)
  const [aiPanelOpen, setAiPanelOpen] = useState<boolean>(false);
  const [voicePanelOpen, setVoicePanelOpen] = useState<boolean>(false);
  const [aiTopic, setAiTopic] = useState<string>('');
  const [aiBusy, setAiBusy] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const hudSyncRef = useRef<(state: BlindSpotFrameState, labels: ProjectedLabelCoords) => void>(
    () => {}
  );
  const playbackEndRef = useRef<() => void>(() => {});
  const isPlayingRef = useRef<boolean>(false);
  const activeEpisodeRef = useRef<EpisodeConfig>(activeEpisode);
  const baseEpisodeRef = useRef<EpisodeConfig>(DEFAULT_EPISODE);
  const voiceRequestEpochRef = useRef<number>(0);

  isPlayingRef.current = isPlaying;
  activeEpisodeRef.current = activeEpisode;

  hudSyncRef.current = (state, labels) => {
    setFrameState(state);
    setLabelCoords(labels);
  };

  playbackEndRef.current = () => {
    setIsPlaying(false);
    audioRef.current?.stopPlayback();
  };

  // Mount ThreeScene + AudioEngine + VoiceoverManager strictly once; complete disposal on unmount
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const audio = new AudioEngine();
    const voiceMgr = new VoiceoverManager(audio);
    const scene = new ThreeScene(mountEl, DEFAULT_EPISODE, {
      onFrameHudSync: (state, labels) => hudSyncRef.current(state, labels),
      onPlaybackEnd: () => playbackEndRef.current(),
    });

    audioRef.current = audio;
    voiceMgrRef.current = voiceMgr;
    sceneRef.current = scene;
    scene.setTime(0);

    return () => {
      exportAbortRef.current?.abort();
      scene.dispose();
      audio.dispose();
      sceneRef.current = null;
      audioRef.current = null;
      voiceMgrRef.current = null;
    };
  }, []);

  const handleSelectEpisode = useCallback((ep: EpisodeConfig): void => {
    voiceRequestEpochRef.current++;
    voiceMgrRef.current?.clearTrack();
    setVoiceTrack(null);
    baseEpisodeRef.current = ep;
    setActiveEpisode(ep);
    setScriptText(ep.voiceoverScript);
    setIsPlaying(false);
    setVoiceError(null);
    setExportStatus(null);
    audioRef.current?.stopPlayback();
    sceneRef.current?.setPlaying(false);
    sceneRef.current?.setEpisode(ep);
  }, []);

  const handleScriptChange = useCallback((nextScript: string): void => {
    setScriptText(nextScript);
    voiceRequestEpochRef.current++;
    const hadVoice = Boolean(
      voiceMgrRef.current?.getCurrentTrack() || audioRef.current?.getVoiceoverBuffer()
    );
    voiceMgrRef.current?.clearTrack();
    if (hadVoice) {
      setVoiceTrack(null);
    }
    setVoiceError(null);
    setIsPlaying(false);
    audioRef.current?.stopPlayback();
    sceneRef.current?.setPlaying(false);

    const baseEp = baseEpisodeRef.current;
    if (activeEpisodeRef.current.durationSec !== baseEp.durationSec) {
      setActiveEpisode(baseEp);
      sceneRef.current?.syncEpisodeWithDuration(baseEp);
    }
  }, []);

  const handleTogglePlay = useCallback((): void => {
    if (exporting) return;
    const scene = sceneRef.current;
    const audio = audioRef.current;
    if (!scene) return;

    setIsPlaying((prev) => {
      const next = !prev;
      const ep = activeEpisodeRef.current;
      if (next) {
        const startAt = scene.getTime() >= ep.durationSec - 0.05 ? 0 : scene.getTime();
        if (startAt === 0) scene.setTime(0);
        audio?.startPlayback(startAt, ep.choreography, ep.durationSec, ep.chapters);
        scene.setPlaying(true, () => audio?.getPlaybackTimeSec() ?? null);
      } else {
        scene.setPlaying(false);
        audio?.stopPlayback();
      }
      return next;
    });
  }, [exporting]);

  const handleReset = useCallback((): void => {
    if (exporting) return;
    setIsPlaying(false);
    audioRef.current?.stopPlayback();
    sceneRef.current?.setPlaying(false);
    sceneRef.current?.setTime(0);
  }, [exporting]);

  const handleSeek = useCallback(
    (nextTime: number): void => {
      if (exporting) return;
      const scene = sceneRef.current;
      if (!scene) return;
      scene.setTime(nextTime);
      if (isPlayingRef.current) {
        const ep = activeEpisodeRef.current;
        audioRef.current?.startPlayback(nextTime, ep.choreography, ep.durationSec, ep.chapters);
        scene.syncPlaybackAnchor(nextTime);
      }
    },
    [exporting]
  );

  const handleToggleMute = useCallback((): void => {
    setMuted((prev) => {
      const next = !prev;
      audioRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleSfxVolumeChange = useCallback((val: number): void => {
    setSfxVolume(val);
    audioRef.current?.setSfxVolume(val);
  }, []);

  const handleVoiceVolumeChange = useCallback((val: number): void => {
    setVoiceVolume(val);
    audioRef.current?.setVoiceVolume(val);
  }, []);

  const handleGenerateGeminiVoice = useCallback(async (): Promise<void> => {
    const mgr = voiceMgrRef.current;
    if (!mgr) return;
    const reqEpoch = ++voiceRequestEpochRef.current;
    const targetBaseEp = baseEpisodeRef.current;
    setIsPlaying(false);
    sceneRef.current?.setPlaying(false);
    audioRef.current?.stopPlayback();
    setVoiceBusy(true);
    setVoiceError(null);
    try {
      const track = await mgr.generateGeminiVoiceover(scriptText, selectedVoice, targetBaseEp.id);
      if (reqEpoch !== voiceRequestEpochRef.current) return;
      const syncedEp = syncEpisodeToAudioDuration(targetBaseEp, track.durationSec, scriptText);
      setActiveEpisode(syncedEp);
      sceneRef.current?.syncEpisodeWithDuration(syncedEp, 0);
      setVoiceTrack(track);
    } catch (err) {
      if (reqEpoch !== voiceRequestEpochRef.current) return;
      setVoiceError(err instanceof Error ? err.message : 'تعذر توليد الصوت العربي.');
    } finally {
      if (reqEpoch === voiceRequestEpochRef.current) {
        setVoiceBusy(false);
      }
    }
  }, [scriptText, selectedVoice]);

  const handleUploadVoiceFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || !voiceMgrRef.current) return;
      const reqEpoch = ++voiceRequestEpochRef.current;
      const targetBaseEp = baseEpisodeRef.current;
      setIsPlaying(false);
      sceneRef.current?.setPlaying(false);
      audioRef.current?.stopPlayback();
      setVoiceBusy(true);
      setVoiceError(null);
      try {
        const track = await voiceMgrRef.current.loadUploadedVoiceover(file, targetBaseEp.id);
        if (reqEpoch !== voiceRequestEpochRef.current) return;
        const syncedEp = syncEpisodeToAudioDuration(targetBaseEp, track.durationSec, scriptText);
        setActiveEpisode(syncedEp);
        sceneRef.current?.syncEpisodeWithDuration(syncedEp, 0);
        setVoiceTrack(track);
      } catch (err) {
        if (reqEpoch !== voiceRequestEpochRef.current) return;
        setVoiceError(err instanceof Error ? err.message : 'تعذر قراءة الملف الصوتي.');
      } finally {
        if (reqEpoch === voiceRequestEpochRef.current) {
          setVoiceBusy(false);
        }
      }
    },
    [scriptText]
  );

  const handleClearVoice = useCallback((): void => {
    voiceRequestEpochRef.current++;
    voiceMgrRef.current?.clearTrack();
    setVoiceTrack(null);
    setVoiceError(null);
    setIsPlaying(false);
    sceneRef.current?.setPlaying(false);
    const baseEp = baseEpisodeRef.current;
    setActiveEpisode(baseEp);
    sceneRef.current?.syncEpisodeWithDuration(baseEp);
  }, []);

  const handleExportVideo = useCallback(async (): Promise<void> => {
    const scene = sceneRef.current;
    const audio = audioRef.current;
    if (!scene || !audio || exporting) return;

    const abortController = new AbortController();
    exportAbortRef.current = abortController;
    setIsPlaying(false);
    setExporting(true);
    setExportProgress(0);
    setExportStatus('جاري تجهيز تصدير MP4 بدقة 1080×1920...');

    try {
      const result = await exportBakedReel1080x1920(scene, audio, {
        fps: exportFps,
        filenameBase: `AlZawiya_EP${activeEpisode.episodeNumber}_${activeEpisode.title}`,
        signal: abortController.signal,
        onProgress: (pct, sec, totalSec) => {
          setExportProgress(pct);
          setExportStatus(
            `جاري دمج الإطارات والصوت... ${pct}% (\u2066${sec.toFixed(1)}s / ${totalSec.toFixed(1)}s\u2069)`
          );
        },
      });
      setExportProgress(100);
      setExportStatus(`تم تنزيل الفيديو بنجاح: ${result.filename}`);
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : 'تعذر تصدير الفيديو.');
    } finally {
      exportAbortRef.current = null;
      setExporting(false);
    }
  }, [activeEpisode, exportFps, exporting]);

  const handleCancelExport = useCallback((): void => {
    exportAbortRef.current?.abort();
  }, []);

  const handleCreateAiEpisode = useCallback(
    async (e: React.FormEvent): Promise<void> => {
      e.preventDefault();
      if (aiBusy) return;
      setAiBusy(true);
      setAiError(null);
      try {
        const nextNum = String(episodes.length + 1).padStart(2, '0');
        const generated = await generateEpisodeWithAi(aiTopic, nextNum);
        setEpisodes((prev) => [...prev, generated]);
        handleSelectEpisode(generated);
        setAiTopic('');
        setAiPanelOpen(false);
      } catch (err) {
        setAiError(err instanceof Error ? err.message : 'تعذر إنشاء الحلقة الجديدة.');
      } finally {
        setAiBusy(false);
      }
    },
    [aiBusy, aiTopic, episodes.length, handleSelectEpisode]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        const s = sceneRef.current;
        if (s) handleSeek(s.getTime() + 1.0);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        const s = sceneRef.current;
        if (s) handleSeek(s.getTime() - 1.0);
      } else if (e.key === 'r' || e.key === 'R') {
        handleReset();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleReset, handleSeek, handleTogglePlay]);

  const isTrapPhase = frameState.chapter.id === 'trap-closure';
  const isRewindActive = frameState.rewindIntensity > 0.04;
  const outroOpacity = frameState.outroFade;
  const progressPct = (frameState.timeSec / Math.max(1, frameState.durationSec)) * 100;
  const resolvedCallouts = resolveCalloutLabelPositions(labelCoords.p2, labelCoords.p8);

  return (
    <div
      dir="rtl"
      data-testid="blindspot-3d-studio"
      data-chapter={frameState.chapter.id}
      data-episode={activeEpisode.id}
      data-time={frameState.timeSec.toFixed(1)}
      className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#06080B] text-[#F4F3EE] lg:overflow-hidden"
      style={{ fontFamily: '"Cairo", "IBM Plex Sans Arabic", sans-serif' }}
    >
      {/* Responsive Workspace: Mobile/Tablet puts 9:16 Stage + Timeline at VERY TOP; Desktop uses 2-col grid with sticky Stage */}
      <div className="flex flex-col lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_390px] lg:overflow-hidden">
        {/* 1. Primary Hero Column (FIRST on Mobile/Tablet, Sticky Left Stage on RTL Desktop) */}
        <section
          aria-label="المسرح التكتيكي 3D 9:16"
          className="flex flex-col items-center px-3 pb-3 pt-2 sm:px-5 lg:col-start-1 lg:row-start-1 lg:sticky lg:top-0 lg:h-full lg:overflow-y-auto"
        >
          {/* Compact Top Stage Bar */}
          <div className="flex w-full max-w-[540px] shrink-0 items-center justify-between gap-2 pb-2">
            <h1 className="truncate text-xs font-black text-[#F4F3EE] sm:text-sm">
              الزاوية العمياء 3D — الحلقة {activeEpisode.episodeNumber}: {activeEpisode.title}
            </h1>

            <button
              type="button"
              aria-pressed={showSafeZones}
              data-testid="toggle-safe-zones"
              onClick={() => setShowSafeZones((v) => !v)}
              className={`inline-flex h-7 shrink-0 items-center gap-1.5 border px-2.5 text-[11px] font-extrabold transition-colors ${
                showSafeZones
                  ? 'border-[#D4AF37] bg-[#211B0D] text-[#F5DF9C]'
                  : 'border-[#232834] bg-[#0D1016] text-[#A8ADB8] hover:border-[#D4AF37]/50 hover:text-[#F4F3EE]'
              }`}
            >
              <Scan className="h-3.5 w-3.5 shrink-0" />
              <span>حدود الأمان</span>
            </button>
          </div>

          {/* Non-Collapsible Explicit 9:16 Vertical Viewport Wrapper */}
          <div
            data-testid="blindspot-9x16-frame"
            className="relative mx-auto aspect-[9/16] w-full max-w-[380px] shrink-0 overflow-hidden border border-[#D4AF37]/30 bg-[#06080B] shadow-[0_0_64px_rgba(0,0,0,0.92)]"
          >
            {/* Dedicated Empty Mount Point for Three.js WebGLRenderer */}
            <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

            {/* Rich Dark Cinematic Edge Vignette (No backdrop-filter) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse at 50% 54%, rgba(6,8,11,0) 46%, rgba(4,6,8,0.82) 100%)',
              }}
            />

            {/* Phase 4A Rewind Horizontal Scanline Glitch Overlay (13.0s - 14.2s) */}
            {isRewindActive && (
              <div
                aria-hidden="true"
                data-testid="rewind-glitch-overlay"
                className="pointer-events-none absolute inset-0"
                style={{
                  opacity: frameState.glitchIntensity * 0.72,
                  backgroundImage:
                    'repeating-linear-gradient(0deg, rgba(232,207,160,0.14) 0px, rgba(232,207,160,0.14) 1px, transparent 1px, transparent 5px)',
                }}
              >
                <div
                  className="absolute inset-x-0 h-7 bg-[#D4AF37]/15"
                  style={{ top: `${((frameState.timeSec * 310) % 80) + 10}%` }}
                />
              </div>
            )}

            {/* Proportional Minimal HUD Overlay (Strictly Separated Vertical Zones) */}
            <div className="pointer-events-none absolute inset-0 select-none">
              {/* Phase 7 Golden Rule Outro Backdrop & Card (34.0s - 42.0s) */}
              {outroOpacity > 0.02 && (
                <div
                  data-testid="golden-rule-outro"
                  className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#07090C]/90 px-6 text-center"
                  style={{ opacity: outroOpacity }}
                >
                  <svg
                    viewBox="0 0 220 360"
                    aria-hidden="true"
                    className="pointer-events-none absolute h-[72%] w-auto opacity-[0.1]"
                  >
                    <rect x="10" y="10" width="200" height="340" fill="none" stroke="#D4AF37" strokeWidth="2" />
                    <line x1="10" y1="180" x2="210" y2="180" stroke="#D4AF37" strokeWidth="2" />
                    <circle cx="110" cy="180" r="36" fill="none" stroke="#D4AF37" strokeWidth="2" />
                    <rect x="48" y="10" width="124" height="54" fill="none" stroke="#D4AF37" strokeWidth="2" />
                    <rect x="48" y="296" width="124" height="54" fill="none" stroke="#D4AF37" strokeWidth="2" />
                  </svg>

                  <div className="relative z-10 w-full border border-[#D4AF37]/65 bg-[#0C0F14]/96 px-5 py-6">
                    <span className="absolute -left-px -top-px h-3 w-3 border-l-2 border-t-2 border-[#F5DF9C]" />
                    <span className="absolute -right-px -top-px h-3 w-3 border-r-2 border-t-2 border-[#F5DF9C]" />
                    <span className="absolute -bottom-px -left-px h-3 w-3 border-b-2 border-l-2 border-[#F5DF9C]" />
                    <span className="absolute -bottom-px -right-px h-3 w-3 border-b-2 border-r-2 border-[#F5DF9C]" />

                    <p className="text-[11px] font-extrabold tracking-[0.14em] text-[#D4AF37]">
                      القاعدة الذهبية
                    </p>
                    <div className="mx-auto my-2.5 h-px w-12 bg-[#D4AF37]/60" />
                    <h2 className="text-[18px] font-black leading-relaxed text-[#F8E9BA]">
                      {frameState.goldenRule}
                    </h2>
                    {frameState.goldenRuleSubLine && (
                      <p className="mt-2 text-[12px] font-extrabold leading-snug text-[#E8CFA0]">
                        {frameState.goldenRuleSubLine}
                      </p>
                    )}
                    <p className="mt-3 text-[11px] font-bold text-[#9DA2AD]">
                      الزاوية العمياء • الحلقة {frameState.episodeNumber}
                    </p>
                  </div>
                </div>
              )}

              {/* Thin Champagne-Gold L-Shaped Perimeter Corner Brackets */}
              <div
                aria-hidden="true"
                className="absolute left-[4%] top-[2.2%] z-20 h-3.5 w-3.5 border-l-[1.5px] border-t-[1.5px] border-[#D4AF37]/75"
              />
              <div
                aria-hidden="true"
                className="absolute right-[4%] top-[2.2%] z-20 h-3.5 w-3.5 border-r-[1.5px] border-t-[1.5px] border-[#D4AF37]/75"
              />
              <div
                aria-hidden="true"
                className="absolute bottom-[3%] left-[4%] z-20 h-3.5 w-3.5 border-b-[1.5px] border-l-[1.5px] border-[#D4AF37]/75"
              />
              <div
                aria-hidden="true"
                className="absolute bottom-[3%] right-[4%] z-20 h-3.5 w-3.5 border-b-[1.5px] border-r-[1.5px] border-[#D4AF37]/75"
              />

              {/* Brand Mark & Episode Tag: Strictly at top-[3%], crisp 11px font */}
              <div
                data-testid="hud-brand-bar"
                className="absolute inset-x-[7.5%] top-[3%] z-20 flex items-center justify-between"
              >
                <div className="flex items-center gap-1.5">
                  <svg viewBox="0 0 28 20" className="h-3 w-4" aria-hidden="true">
                    <path
                      d="M2 10C5.4 4.5 9.4 2.2 14 2.2C18.6 2.2 22.6 4.5 26 10C22.6 15.5 18.6 17.8 14 17.8C9.4 17.8 5.4 15.5 2 10Z"
                      fill="none"
                      stroke="#E8CFA0"
                      strokeWidth="1.6"
                    />
                    <line x1="14" y1="3" x2="14" y2="17" stroke="#D4AF37" strokeWidth="1" opacity="0.55" />
                    <circle cx="14" cy="10" r="3.2" fill="none" stroke="#D4AF37" strokeWidth="1.5" />
                    <circle cx="14" cy="10" r="1.2" fill="#F8E7B4" />
                  </svg>
                  <span className="text-[11px] font-black tracking-wide text-[#E8CFA0]">
                    الزاوية العمياء
                  </span>
                </div>

                <div
                  dir="ltr"
                  className="font-mono text-[11px] font-bold tracking-[0.14em] text-[#D4AF37]/85"
                >
                  EP {frameState.episodeNumber} // 6v6
                </div>
              </div>

              {/* Main Arabic Headline: Strictly inside top-[9%] to top-[22%], centered max-w-[85%] */}
              {outroOpacity < 0.85 && (
                <div
                  data-testid="hud-dynamic-title"
                  className="absolute inset-x-0 top-[9%] z-20 mx-auto flex max-h-[13%] max-w-[85%] flex-col items-center text-center transition-opacity duration-200"
                  style={{ opacity: Math.max(0, 1 - outroOpacity * 1.4) }}
                >
                  <p
                    className="text-[15px] font-black leading-snug text-[#F8F7F2] sm:text-[17px]"
                    style={{ textShadow: '0 2px 12px rgba(0, 0, 0, 0.96)' }}
                  >
                    {frameState.hudTitlePrimary}
                  </p>
                  <p
                    className={`mt-1 text-[20px] font-black leading-snug sm:text-[22px] ${
                      isTrapPhase ? 'text-[#FF5A5A]' : 'text-[#E6C364]'
                    }`}
                    style={{
                      textShadow: isTrapPhase
                        ? '0 0 18px rgba(201, 42, 42, 0.6), 0 2px 10px rgba(0,0,0,0.98)'
                        : '0 0 18px rgba(230, 195, 100, 0.44), 0 2px 10px rgba(0,0,0,0.98)',
                    }}
                  >
                    {frameState.hudTitleAccent}
                  </p>
                </div>
              )}

              {/* Rewind Flashing HUD Badge (13.0s - 14.2s) cleanly below headline */}
              {isRewindActive && (
                <div
                  data-testid="hud-rewind-badge"
                  className="absolute left-1/2 top-[24%] z-20 -translate-x-1/2 border border-[#D4AF37] bg-[#090B0E]/92 px-3 py-1 text-[11px] font-black tracking-wider text-[#F4DA8E]"
                  style={{ opacity: Math.min(1, 0.45 + frameState.rewindIntensity * 0.65) }}
                >
                  ◄◄ إرجاع اللقطة
                </div>
              )}

              {/* Sleek Borderless Floating Arabic On-Pitch Labels (De-overlapped, ZERO dark pill boxes) */}
              {frameState.showOptionCallouts && (
                <>
                  {resolvedCallouts.p2.visible && (
                    <div
                      data-testid="callout-option-a"
                      className="absolute z-20 -translate-x-1/2 -translate-y-full text-[11px] font-black text-[#F0D078] whitespace-nowrap"
                      style={{
                        left: `${resolvedCallouts.p2.xPct}%`,
                        top: `${resolvedCallouts.p2.yPct}%`,
                        opacity: frameState.optionCalloutOpacity,
                        textShadow:
                          '0 2px 10px rgba(0, 0, 0, 0.98), 0 0 18px rgba(0, 0, 0, 0.92)',
                      }}
                    >
                      {frameState.optionALabel}
                    </div>
                  )}

                  {resolvedCallouts.p8.visible && (
                    <div
                      data-testid="callout-option-b"
                      className="absolute z-20 -translate-x-1/2 -translate-y-full text-[11px] font-black text-[#F8F7F2] whitespace-nowrap"
                      style={{
                        left: `${resolvedCallouts.p8.xPct}%`,
                        top: `${resolvedCallouts.p8.yPct}%`,
                        opacity: frameState.optionCalloutOpacity,
                        textShadow:
                          '0 2px 10px rgba(0, 0, 0, 0.98), 0 0 18px rgba(0, 0, 0, 0.92)',
                      }}
                    >
                      {frameState.optionBLabel}
                    </div>
                  )}
                </>
              )}

              {/* Dynamic Borderless Floating Pitch Callouts (مسح الملعب / خدعة للأمام / انفصال للخلف / 3m) */}
              {outroOpacity < 0.75 &&
                labelCoords.floating.map((lbl) =>
                  lbl.visible && lbl.opacity > 0.02 ? (
                    <div
                      key={lbl.id}
                      data-testid={`floating-label-${lbl.id}`}
                      className={`absolute z-20 -translate-x-1/2 -translate-y-full text-[11px] font-black whitespace-nowrap ${
                        lbl.tone === 'gold'
                          ? 'text-[#F0D078]'
                          : lbl.tone === 'crimson'
                          ? 'text-[#FF6B6B]'
                          : 'text-[#F8F7F2]'
                      }`}
                      style={{
                        left: `${lbl.xPct}%`,
                        top: `${lbl.yPct}%`,
                        opacity: lbl.opacity * Math.max(0, 1 - outroOpacity * 1.6),
                        textShadow:
                          '0 2px 10px rgba(0, 0, 0, 0.98), 0 0 18px rgba(0, 0, 0, 0.92)',
                      }}
                    >
                      {lbl.text}
                    </div>
                  ) : null
                )}

              {/* Secondary Phase Subtitle / Caption: Strictly near bottom-[6%], 12-13px, max 2 lines */}
              {outroOpacity < 0.75 && (
                <div
                  data-testid="hud-bottom-caption"
                  className="absolute inset-x-0 bottom-[6%] z-20 mx-auto flex max-w-[86%] justify-center text-center"
                  style={{ opacity: Math.max(0, 1 - outroOpacity * 1.6) }}
                >
                  <span
                    className="line-clamp-2 text-[12px] font-extrabold leading-snug text-[#E4E2DA] sm:text-[13px]"
                    style={{ textShadow: '0 2px 12px rgba(0, 0, 0, 0.98)' }}
                  >
                    {frameState.hudSubCaption}
                  </span>
                </div>
              )}

              {/* Optional Instagram Reels Safe-Zone Overlay Guide */}
              {showSafeZones && (
                <div
                  data-testid="safe-zone-overlay"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-30"
                >
                  <div className="absolute inset-x-0 top-0 h-[14%] border-b border-dashed border-[#D4AF37]/75 bg-[#C92A2A]/12" />
                  <div className="absolute inset-x-0 bottom-0 h-[22%] border-t border-dashed border-[#D4AF37]/75 bg-[#C92A2A]/12" />
                  <div className="absolute bottom-[22%] right-0 top-[42%] w-[16%] border-l border-dashed border-[#D4AF37]/75 bg-[#C92A2A]/12" />
                  <div className="absolute bottom-[23%] left-3 border border-[#D4AF37]/80 bg-[#090B0E]/92 px-2 py-0.5 text-[10px] font-extrabold text-[#F5DF9C]">
                    حدود الأمان — Reels 1080×1920
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Playback & 7-Chapter Control Bar Directly Under 9:16 Stage */}
          <div className="mt-2.5 w-full max-w-[540px] shrink-0 border border-[#1B202A] bg-[#0B0E14] px-3 py-2">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={exporting}
                onClick={handleTogglePlay}
                data-testid="blindspot-play-toggle"
                aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل المشهد'}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 bg-[#D4AF37] px-3.5 text-xs font-black text-[#090B0E] transition-colors hover:bg-[#E7C660] disabled:opacity-50"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-3.5 w-3.5 fill-current" />
                    <span>إيقاف</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>تشغيل</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={exporting}
                onClick={handleReset}
                data-testid="blindspot-reset"
                aria-label="إعادة من البداية"
                className="inline-flex h-8 shrink-0 items-center gap-1 border border-[#242A36] bg-[#10141D] px-2.5 text-xs font-bold text-[#C6CAD4] transition-colors hover:border-[#D4AF37]/60 hover:text-[#F4F3EE] disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">إعادة</span>
              </button>

              <div dir="ltr" className="relative flex flex-1 items-center">
                <div className="pointer-events-none absolute inset-x-0 h-1.5 bg-[#191F2A]">
                  <div className="h-full bg-[#D4AF37]" style={{ width: `${progressPct}%` }} />
                </div>
                <input
                  type="range"
                  min={0}
                  max={frameState.durationSec}
                  step={0.05}
                  disabled={exporting}
                  value={frameState.timeSec}
                  aria-label="شريط التمرير الزمني للحلقة"
                  data-testid="blindspot-scrubber"
                  onChange={(e) => handleSeek(parseFloat(e.target.value))}
                  className="relative z-10 h-5 w-full cursor-pointer appearance-none bg-transparent accent-[#E8CFA0]"
                />
              </div>

              <div
                dir="ltr"
                data-testid="blindspot-timecode"
                className="shrink-0 font-mono text-xs font-bold tabular-nums text-[#E8CFA0]"
              >
                {formatTimecode(frameState.timeSec, frameState.durationSec)} /{' '}
                {formatTimecode(frameState.durationSec, frameState.durationSec)}
              </div>
            </div>

            <div
              role="group"
              aria-label="فصول المشهد"
              className={`mt-2 grid gap-1 ${
                frameState.chapters.length > 7
                  ? 'grid-cols-3 sm:grid-cols-5'
                  : 'grid-cols-4 sm:grid-cols-7'
              }`}
            >
              {frameState.chapters.map((ch) => {
                const active = frameState.chapter.id === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    disabled={exporting}
                    data-testid={`chapter-btn-${ch.id}`}
                    onClick={() => handleSeek(ch.startSec)}
                    className={`flex flex-col items-start border px-1.5 py-1 text-right transition-colors ${
                      active
                        ? 'border-[#D4AF37] bg-[#1E190C] text-[#F8E6B0]'
                        : 'border-[#1E2430] bg-[#0F131B] text-[#9EA4B0] hover:border-[#D4AF37]/45 hover:text-[#F4F3EE]'
                    }`}
                  >
                    <span className="w-full truncate text-[10px] font-extrabold leading-tight">
                      {ch.shortLabel}
                    </span>
                    <span dir="ltr" className="font-mono text-[9px] text-[#7D8390]">
                      {ch.startSec.toFixed(0)}s–{ch.endSec.toFixed(0)}s
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 2. Compact Control Panels (BELOW Stage on Mobile/Tablet, Right Rail on RTL Desktop) */}
        <aside
          aria-label="أدوات الإنتاج والصوت والتصدير"
          className="flex w-full shrink-0 flex-col gap-3 border-t border-[#191E28] bg-[#090C11] p-3 lg:col-start-2 lg:row-start-1 lg:h-full lg:overflow-y-auto lg:border-r lg:border-t-0"
        >
          {/* 1. Episode Selector & Collapsible AI Generator (Collapsed by default) */}
          <section className="border border-[#1C222D] bg-[#0C1017] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black tracking-wide text-[#E6C364]">
                الحلقات الجاهزة (6 ضد 6)
              </span>
              <span className="font-mono text-[10px] text-[#7D8494]">
                {episodes.length} حلقات
              </span>
            </div>

            <div className="mt-2 flex flex-col gap-1.5" role="group" aria-label="اختيار الحلقة">
              {episodes.map((ep) => {
                const active = ep.id === activeEpisode.id;
                return (
                  <button
                    key={ep.id}
                    type="button"
                    data-testid={`episode-btn-${ep.episodeNumber}`}
                    onClick={() => handleSelectEpisode(ep)}
                    disabled={exporting}
                    className={`flex items-center justify-between gap-2 border px-2.5 py-2 text-right transition-colors ${
                      active
                        ? 'border-[#D4AF37] bg-[#1B160B] text-[#F8E7B4]'
                        : 'border-[#1E2431] bg-[#090C12] text-[#AEB4C0] hover:border-[#D4AF37]/45 hover:text-[#F4F3EE]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-black">
                        الحلقة {ep.episodeNumber}: {ep.title}
                      </p>
                      <p className="truncate text-[10px] font-semibold text-[#848B99]">
                        {ep.subtitle}
                      </p>
                    </div>
                    <span
                      dir="ltr"
                      className="shrink-0 font-mono text-[10px] font-bold text-[#D4AF37]"
                    >
                      EP {ep.episodeNumber}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Collapsible AI Episode Generator */}
            <div className="mt-2.5 border-t border-[#1A202B] pt-2.5">
              <button
                type="button"
                data-testid="toggle-ai-episode-panel"
                aria-expanded={aiPanelOpen}
                onClick={() => setAiPanelOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-2 border border-[#242B3A] bg-[#0F141D] px-2.5 py-1.5 text-xs font-extrabold text-[#E8CFA0] hover:border-[#D4AF37]/60"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-[#D4AF37]" />
                  <span>إنشاء حلقة جديدة بالذكاء الاصطناعي</span>
                </span>
                {aiPanelOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {aiPanelOpen && (
                <form onSubmit={handleCreateAiEpisode} className="mt-2 flex flex-col gap-2">
                  <label htmlFor="ai-episode-topic" className="text-[11px] font-bold text-[#9BA1AE]">
                    اكتب فكرة تكتيكية (مثال: فخ التمرير للحارس تحت الضغط العالي)
                  </label>
                  <input
                    id="ai-episode-topic"
                    data-testid="ai-episode-topic-input"
                    type="text"
                    value={aiTopic}
                    onChange={(e) => setAiTopic(e.target.value)}
                    placeholder="فخ التمرير القطري في السداسي..."
                    className="h-8 border border-[#272F3F] bg-[#07090D] px-2.5 text-xs text-[#F4F3EE] outline-none focus:border-[#D4AF37]"
                  />
                  {aiError && (
                    <p role="alert" className="text-[11px] font-bold text-[#FF6B6B]">
                      {aiError}
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={aiBusy || !aiTopic.trim()}
                    data-testid="generate-ai-episode-submit"
                    className="inline-flex h-8 items-center justify-center gap-1.5 bg-[#D4AF37] px-3 text-xs font-black text-[#07090C] disabled:opacity-50"
                  >
                    {aiBusy ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>جاري بناء التكتيك 3D...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>توليد وتحميل الحلقة</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </section>

          {/* 2. Collapsible Arabic Documentary Voiceover Studio & Procedural SFX Mixer (Collapsed by default) */}
          <section className="border border-[#1C222D] bg-[#0C1017] p-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                data-testid="toggle-voice-panel"
                aria-expanded={voicePanelOpen}
                onClick={() => setVoicePanelOpen((v) => !v)}
                className="flex flex-1 items-center justify-between gap-2 text-right text-xs font-black tracking-wide text-[#E6C364]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Mic className="h-3.5 w-3.5 text-[#D4AF37]" />
                  <span>التعليق الصوتي والمؤثرات</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#9BA1AE]">
                  {voiceTrack ? voiceTrack.label : 'SFX جاهز'}
                  {voicePanelOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </span>
              </button>

              <button
                type="button"
                onClick={handleToggleMute}
                aria-pressed={muted}
                data-testid="blindspot-mute-toggle"
                className={`inline-flex h-7 shrink-0 items-center gap-1 border px-2 text-[11px] font-bold ${
                  muted
                    ? 'border-[#C92A2A] bg-[#210D0D] text-[#FF8A8A]'
                    : 'border-[#252C3A] bg-[#0F141D] text-[#C8CDD8] hover:border-[#D4AF37]/50'
                }`}
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                <span>{muted ? 'صامت' : 'مفعل'}</span>
              </button>
            </div>

            {voicePanelOpen && (
              <div className="mt-2.5 border-t border-[#1A202B] pt-2.5">
                <label htmlFor="blindspot-vo-script" className="block text-[11px] font-bold text-[#8E95A3]">
                  النص الوثائقي العربي ({Math.round(activeEpisode.durationSec)} ثانية)
                </label>
                <textarea
                  id="blindspot-vo-script"
                  data-testid="blindspot-vo-script"
                  value={scriptText}
                  onChange={(e) => handleScriptChange(e.target.value)}
                  rows={4}
                  className="mt-1 w-full resize-none border border-[#222836] bg-[#07090D] p-2 text-[11px] leading-relaxed text-[#E6E4DC] outline-none focus:border-[#D4AF37]"
                />

                <div className="mt-2 flex items-center gap-1.5">
                  <select
                    aria-label="اختيار نبرة المعلّق"
                    value={selectedVoice}
                    onChange={(e) => setSelectedVoice(e.target.value as DocumentaryVoiceName)}
                    className="h-8 border border-[#242B3A] bg-[#080B10] px-2 text-[11px] font-bold text-[#E8CFA0] outline-none focus:border-[#D4AF37]"
                  >
                    <option value="Charon">Charon (عميق)</option>
                    <option value="Orus">Orus (وثائقي)</option>
                  </select>

                  <button
                    type="button"
                    disabled={voiceBusy || exporting}
                    data-testid="generate-gemini-vo-btn"
                    onClick={() => void handleGenerateGeminiVoice()}
                    className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 border border-[#D4AF37]/70 bg-[#1B160B] px-2.5 text-[11px] font-black text-[#F5DF9C] hover:bg-[#271F0E] disabled:opacity-50"
                  >
                    {voiceBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Mic className="h-3.5 w-3.5" />
                    )}
                    <span>توليد Gemini TTS</span>
                  </button>

                  <input
                    ref={uploadInputRef}
                    type="file"
                    accept="audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,audio/ogg,.mp3,.wav,.m4a"
                    onChange={(e) => void handleUploadVoiceFile(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={voiceBusy || exporting}
                    data-testid="upload-vo-btn"
                    onClick={() => uploadInputRef.current?.click()}
                    className="inline-flex h-8 items-center gap-1 border border-[#272F3F] bg-[#0F141D] px-2.5 text-[11px] font-bold text-[#CFD4DE] hover:border-[#D4AF37]/50"
                    title="رفع تعليق صوتي (MP3/WAV/M4A)"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>رفع صوت</span>
                  </button>
                </div>

                {voiceTrack && (
                  <div className="mt-2 flex items-center justify-between gap-2 border border-[#D4AF37]/40 bg-[#151209] px-2.5 py-1.5 text-[11px]">
                    <span className="truncate font-bold text-[#F3DDA0]">
                      {voiceTrack.label} ({voiceTrack.durationSec.toFixed(1)}s)
                    </span>
                    <button
                      type="button"
                      onClick={handleClearVoice}
                      aria-label="إزالة التعليق الصوتي"
                      className="shrink-0 text-[#A8ADB8] hover:text-[#FF6B6B]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {voiceError && (
                  <p role="alert" className="mt-2 text-[11px] font-bold leading-snug text-[#FF6B6B]">
                    {voiceError}
                  </p>
                )}

                <div className="mt-2.5 grid grid-cols-2 gap-2.5 border-t border-[#1A202B] pt-2.5">
                  <div>
                    <div className="flex items-center justify-between text-[10px] font-bold text-[#9DA3B0]">
                      <label htmlFor="sfx-vol-slider">المؤثرات SFX</label>
                      <span dir="ltr" className="font-mono text-[#E8CFA0]">
                        {Math.round(sfxVolume * 100)}%
                      </span>
                    </div>
                    <input
                      id="sfx-vol-slider"
                      data-testid="sfx-volume-slider"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={sfxVolume}
                      onChange={(e) => handleSfxVolumeChange(parseFloat(e.target.value))}
                      className="mt-1 w-full accent-[#D4AF37]"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[10px] font-bold text-[#9DA3B0]">
                      <label htmlFor="vo-vol-slider">التعليق الصوتي</label>
                      <span dir="ltr" className="font-mono text-[#E8CFA0]">
                        {Math.round(voiceVolume * 100)}%
                      </span>
                    </div>
                    <input
                      id="vo-vol-slider"
                      data-testid="voice-volume-slider"
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={voiceVolume}
                      onChange={(e) => handleVoiceVolumeChange(parseFloat(e.target.value))}
                      className="mt-1 w-full accent-[#E8CFA0]"
                    />
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* 3. True 1080x1920 Baked Reel Exporter */}
          <section className="border border-[#1C222D] bg-[#0C1017] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black tracking-wide text-[#E6C364]">
                تصدير ريل 1080×1920 (مدمج)
              </span>
              <div className="flex items-center gap-1 border border-[#242B3A] bg-[#07090D] p-0.5">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => setExportFps(30)}
                  className={`px-2 py-0.5 font-mono text-[10px] font-bold ${
                    exportFps === 30
                      ? 'bg-[#D4AF37] text-[#07090C]'
                      : 'text-[#8E95A3] hover:text-[#F4F3EE]'
                  }`}
                >
                  30 FPS
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => setExportFps(60)}
                  className={`px-2 py-0.5 font-mono text-[10px] font-bold ${
                    exportFps === 60
                      ? 'bg-[#D4AF37] text-[#07090C]'
                      : 'text-[#8E95A3] hover:text-[#F4F3EE]'
                  }`}
                >
                  60 FPS
                </button>
              </div>
            </div>

            <p className="mt-1.5 text-[10px] font-semibold leading-relaxed text-[#8C93A1]">
              يدمج مشهد 3D + كامل العناوين والشعار العربي + المؤثرات والتعليق الصوتي في ملف جاهز للنشر.
            </p>

            <button
              type="button"
              disabled={exporting}
              data-testid="export-baked-reel-btn"
              onClick={() => void handleExportVideo()}
              className="mt-2.5 inline-flex h-9 w-full items-center justify-center gap-2 bg-[#D4AF37] px-3 text-xs font-black text-[#07090C] transition-colors hover:bg-[#E7C660] disabled:opacity-90"
            >
              {exporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="inline-flex items-center gap-1.5">
                    <span>جاري تصدير MP4...</span>
                    <span dir="ltr" className="font-mono tabular-nums">
                      {exportProgress}%
                    </span>
                  </span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span>تصدير ريل 1080×1920 ({exportFps} FPS)</span>
                </>
              )}
            </button>

            {exporting && (
              <div className="mt-2 flex flex-col gap-2">
                <div className="h-2 w-full overflow-hidden bg-[#181E2A]">
                  <div
                    className="h-full bg-[#D4AF37] transition-all duration-150"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-bold text-[#F0D078]">
                    {exportStatus}
                  </span>
                  <button
                    type="button"
                    data-testid="cancel-export-btn"
                    onClick={handleCancelExport}
                    className="inline-flex h-7 shrink-0 items-center gap-1 border border-[#C92A2A] bg-[#210D0D] px-2 text-[11px] font-bold text-[#FF8A8A]"
                  >
                    <X className="h-3 w-3" />
                    <span>إلغاء</span>
                  </button>
                </div>
              </div>
            )}

            {!exporting && exportStatus && (
              <p className="mt-1.5 text-[11px] font-bold text-[#E8CFA0]">{exportStatus}</p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
};
