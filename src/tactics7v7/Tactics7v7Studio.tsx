import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  Mic,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  DEFAULT_HANDLE,
  DEFAULT_VOICE_SPEED,
  TacticCard,
  TOTAL_DURATION_SEC,
  cloneDefaultCards,
  getActiveCard,
} from './cards';
import {
  DEFAULT_AMBIENCE_VOLUME,
  TacticsAudioEngine,
  findTriggeredSfxCues,
} from './audioEngine';
import { CANVAS_HEIGHT, CANVAS_WIDTH, renderTacticsFrame } from './renderer';
import { evaluateTacticsFrame } from './timeline';
import { exportTacticsVideo1080x1920, triggerBlobDownload } from './videoExporter';

export const Tactics7v7Studio: React.FC = () => {
  const [cards, setCards] = useState<TacticCard[]>(() => cloneDefaultCards());
  const [handle, setHandle] = useState<string>(DEFAULT_HANDLE);
  const [timeSec, setTimeSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isLooping, setIsLooping] = useState<boolean>(true);
  const [showSafeZones, setShowSafeZones] = useState<boolean>(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);

  // Voice & Halal Audio Controls
  const [sfxAmbienceEnabled, setSfxAmbienceEnabled] = useState<boolean>(true);
  const [ambienceVolume, setAmbienceVolume] = useState<number>(DEFAULT_AMBIENCE_VOLUME);
  const [voiceVolume, setVoiceVolume] = useState<number>(1.0);
  const [voiceSpeed, setVoiceSpeed] = useState<number>(DEFAULT_VOICE_SPEED);

  const [voiceLabel, setVoiceLabel] = useState<string | null>(null);
  const [voiceDurationSec, setVoiceDurationSec] = useState<number>(0);
  const [isGeneratingVoice, setIsGeneratingVoice] = useState<boolean>(false);
  const [ttsProgress, setTtsProgress] = useState<{ done: number; total: number } | null>(null);

  // Microphone recording state
  const [isRecordingMic, setIsRecordingMic] = useState<boolean>(false);
  const [micElapsedSec, setMicElapsedSec] = useState<number>(0);
  const [audioNotice, setAudioNotice] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  // Export state
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportPct, setExportPct] = useState<number>(0);
  const [exportStatus, setExportStatus] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioEngineRef = useRef<TacticsAudioEngine | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const micRecorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micTimerRef = useRef<number | null>(null);

  // Mutable animation refs so 60fps Canvas loop stays independent of React renders
  const simTimeRef = useRef<number>(0);
  const lastRafMsRef = useRef<number | null>(null);
  const lastUiSyncMsRef = useRef<number>(0);
  const cardsRef = useRef<TacticCard[]>(cards);
  const handleRef = useRef<string>(handle);
  const showSafeZonesRef = useRef<boolean>(showSafeZones);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const isLoopingRef = useRef<boolean>(isLooping);
  const isExportingRef = useRef<boolean>(isExporting);

  cardsRef.current = cards;
  handleRef.current = handle;
  showSafeZonesRef.current = showSafeZones;
  isPlayingRef.current = isPlaying;
  isLoopingRef.current = isLooping;
  isExportingRef.current = isExporting;

  if (!audioEngineRef.current) {
    audioEngineRef.current = new TacticsAudioEngine();
  }

  const activeCard = useMemo(() => getActiveCard(timeSec, cards), [timeSec, cards]);

  const drawCanvasAtTime = useCallback((t: number, exportingOverride = false) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const frame = evaluateTacticsFrame(t, cardsRef.current);
    renderTacticsFrame(ctx, frame, {
      handle: handleRef.current,
      showSafeZones: showSafeZonesRef.current,
      isExporting: exportingOverride || isExportingRef.current,
    });
  }, []);

  // Re-render current frame whenever static controls/text change or fonts finish loading
  useEffect(() => {
    drawCanvasAtTime(simTimeRef.current);
    let mounted = true;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (mounted) drawCanvasAtTime(simTimeRef.current);
      });
    }
    return () => {
      mounted = false;
    };
  }, [cards, handle, showSafeZones, timeSec, drawCanvasAtTime]);

  // 60fps playback loop
  useEffect(() => {
    if (!isPlaying || isExporting) {
      lastRafMsRef.current = null;
      return;
    }

    let rafId = 0;

    const tick = (nowMs: number) => {
      if (!isPlayingRef.current || isExportingRef.current) return;

      if (lastRafMsRef.current === null) {
        lastRafMsRef.current = nowMs;
      }
      const dt = Math.min(0.1, Math.max(0, (nowMs - lastRafMsRef.current) / 1000));
      lastRafMsRef.current = nowMs;

      const prevT = simTimeRef.current;
      let nextT = prevT + dt;

      const engine = audioEngineRef.current;
      if (nextT >= TOTAL_DURATION_SEC) {
        if (isLoopingRef.current) {
          if (engine) {
            findTriggeredSfxCues(prevT, TOTAL_DURATION_SEC).forEach((c) =>
              engine.triggerSfx(c.kind)
            );
          }
          nextT = 0;
          simTimeRef.current = 0;
          if (engine) {
            engine.startTracksAt(0);
            findTriggeredSfxCues(-0.001, 0).forEach((c) => engine.triggerSfx(c.kind));
          }
        } else {
          nextT = TOTAL_DURATION_SEC;
          simTimeRef.current = TOTAL_DURATION_SEC;
          drawCanvasAtTime(TOTAL_DURATION_SEC);
          setTimeSec(TOTAL_DURATION_SEC);
          setIsPlaying(false);
          engine?.stopTracks();
          return;
        }
      } else {
        simTimeRef.current = nextT;
        if (engine) {
          findTriggeredSfxCues(prevT, nextT).forEach((c) => engine.triggerSfx(c.kind));
          engine.updateAmbienceEnvelope(nextT);
        }
      }

      drawCanvasAtTime(simTimeRef.current);

      if (nowMs - lastUiSyncMsRef.current >= 40) {
        lastUiSyncMsRef.current = nowMs;
        setTimeSec(simTimeRef.current);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isPlaying, isExporting, drawCanvasAtTime]);

  // Cleanup audio & mic on unmount
  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
      if (micTimerRef.current) window.clearInterval(micTimerRef.current);
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioEngineRef.current?.stopTracks();
      audioEngineRef.current?.stopKeepaliveForExport();
    };
  }, []);

  const handleTogglePlay = async (): Promise<void> => {
    if (isExporting) return;
    const engine = audioEngineRef.current!;
    if (isPlaying) {
      setIsPlaying(false);
      engine.stopTracks();
      return;
    }

    await engine.ensureContext();
    if (simTimeRef.current >= TOTAL_DURATION_SEC - 0.05) {
      simTimeRef.current = 0;
      setTimeSec(0);
    }
    if (simTimeRef.current <= 0.02) {
      findTriggeredSfxCues(-0.001, 0).forEach((c) => engine.triggerSfx(c.kind));
    }
    engine.startTracksAt(simTimeRef.current);
    setIsPlaying(true);
  };

  const handleRestart = async (): Promise<void> => {
    if (isExporting) return;
    const engine = audioEngineRef.current!;
    await engine.ensureContext();
    simTimeRef.current = 0;
    setTimeSec(0);
    drawCanvasAtTime(0);
    findTriggeredSfxCues(-0.001, 0).forEach((c) => engine.triggerSfx(c.kind));
    engine.startTracksAt(0);
    setIsPlaying(true);
  };

  const handleSeek = (nextSec: number): void => {
    if (isExporting) return;
    const clamped = Math.max(0, Math.min(TOTAL_DURATION_SEC, nextSec));
    simTimeRef.current = clamped;
    setTimeSec(clamped);
    drawCanvasAtTime(clamped);
    if (isPlaying) {
      audioEngineRef.current?.startTracksAt(clamped);
    }
  };

  const handleJumpToCard = (card: TacticCard): void => {
    handleSeek(card.startSec);
  };

  const handleToggleSfxAmbience = async (): Promise<void> => {
    const next = !sfxAmbienceEnabled;
    setSfxAmbienceEnabled(next);
    await audioEngineRef.current?.ensureContext();
    audioEngineRef.current?.setSfxAndAmbienceEnabled(next);
  };

  const handleAmbienceVolumeChange = (val: number): void => {
    setAmbienceVolume(val);
    audioEngineRef.current?.setAmbienceVolume(val);
    audioEngineRef.current?.updateAmbienceEnvelope(simTimeRef.current);
  };

  const handleVoiceVolumeChange = (val: number): void => {
    setVoiceVolume(val);
    audioEngineRef.current?.setVoiceVolume(val);
  };

  const handleGenerateAutoVoice = async (): Promise<void> => {
    if (isGeneratingVoice || isExporting) return;
    setAudioNotice(null);
    setIsGeneratingVoice(true);
    setTtsProgress({ done: 0, total: cards.length });

    try {
      const result = await audioEngineRef.current!.generateGeminiVoiceover(
        cardsRef.current,
        voiceSpeed,
        (done, total) => setTtsProgress({ done, total })
      );
      setVoiceLabel(`Gemini TTS (Charon • ${voiceSpeed.toFixed(2)}x)`);
      setVoiceDurationSec(result.totalVoiceDurationSec);
      setAudioNotice({
        tone: 'success',
        message: `تم توليد ${result.clipCount} مقاطع بصوت Charon مع قص الصمت (${result.totalVoiceDurationSec.toFixed(1)}s).`,
      });
      if (isPlaying) {
        audioEngineRef.current?.startTracksAt(simTimeRef.current);
      }
    } catch (err) {
      setAudioNotice({
        tone: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'تعذر توليد التعليق الصوتي عبر Gemini TTS.',
      });
    } finally {
      setIsGeneratingVoice(false);
      setTtsProgress(null);
    }
  };

  const handleVoiceFileImport = async (
    e: React.ChangeEvent<HTMLInputElement>
  ): Promise<void> => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAudioNotice(null);
    try {
      const info = await audioEngineRef.current!.loadVoiceBlob(file, voiceSpeed);
      setVoiceLabel(file.name);
      setVoiceDurationSec(info.durationSec);
      setAudioNotice({
        tone: 'success',
        message: `تم استيراد الصوت وقص الصمت (${info.durationSec.toFixed(1)}s).`,
      });
      if (isPlaying) {
        audioEngineRef.current?.startTracksAt(simTimeRef.current);
      }
    } catch {
      setAudioNotice({
        tone: 'error',
        message: 'تعذر فك تشفير الملف الصوتي. يرجى اختيار MP3 أو WAV صالح.',
      });
    }
  };

  const handleToggleMicRecord = async (): Promise<void> => {
    if (isRecordingMic) {
      micRecorderRef.current?.stop();
      return;
    }

    setAudioNotice(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setAudioNotice({
        tone: 'error',
        message: 'تسجيل الميكروفون غير مدعوم في هذا المتصفح.',
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const chunks: BlobPart[] = [];
      const rec = new MediaRecorder(stream);
      micRecorderRef.current = rec;

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      rec.onstop = async () => {
        if (micTimerRef.current) {
          window.clearInterval(micTimerRef.current);
          micTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
        setIsRecordingMic(false);
        setMicElapsedSec(0);

        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        if (blob.size > 0) {
          try {
            const info = await audioEngineRef.current!.loadVoiceBlob(blob, voiceSpeed);
            setVoiceLabel('تسجيل الميكروفون');
            setVoiceDurationSec(info.durationSec);
            setAudioNotice({
              tone: 'success',
              message: `تم حفظ التسجيل الصوتي وقص الصمت (${info.durationSec.toFixed(1)}s).`,
            });
          } catch {
            setAudioNotice({
              tone: 'error',
              message: 'تعذر معالجة التسجيل الصوتي.',
            });
          }
        }
      };

      setMicElapsedSec(0);
      setIsRecordingMic(true);
      micTimerRef.current = window.setInterval(() => {
        setMicElapsedSec((s) => s + 1);
      }, 1000);
      rec.start();
    } catch {
      setAudioNotice({
        tone: 'error',
        message: 'لم يتم منح إذن الميكروفون أو لا يوجد جهاز تسجيل متصل.',
      });
    }
  };

  const handleClearVoice = (): void => {
    audioEngineRef.current?.clearVoice();
    setVoiceLabel(null);
    setVoiceDurationSec(0);
    setAudioNotice(null);
  };

  const handleUpdateActiveCardField = (
    field: 'category' | 'headlineWhite' | 'headlineGold' | 'subtitle' | 'voiceoverText',
    value: string
  ): void => {
    setCards((prev) =>
      prev.map((c) => (c.id === activeCard.id ? { ...c, [field]: value } : c))
    );
  };

  const handleResetTexts = (): void => {
    setCards(cloneDefaultCards());
    setHandle(DEFAULT_HANDLE);
  };

  const handleStartExport = async (): Promise<void> => {
    if (isExporting) return;

    setIsPlaying(false);
    audioEngineRef.current?.stopTracks();
    setExportStatus(null);
    setExportPct(0);
    setIsExporting(true);

    simTimeRef.current = 0;
    setTimeSec(0);
    drawCanvasAtTime(0, true);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const result = await exportTacticsVideo1080x1920({
        cards: cardsRef.current,
        handle: handleRef.current,
        audioEngine: audioEngineRef.current!,
        signal: controller.signal,
        onProgress: (info) => {
          setExportPct(info.progressPct);
          simTimeRef.current = info.elapsedSec;
          setTimeSec(info.elapsedSec);
          drawCanvasAtTime(info.elapsedSec, true);
        },
      });
      triggerBlobDownload(result.blob, result.filename);
      setExportStatus({
        tone: 'success',
        message: `تم تصدير الفيديو بنجاح (${result.filename})`,
      });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setExportStatus({
          tone: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'تعذر تصدير الفيديو في هذا المتصفح.',
        });
      }
    } finally {
      exportAbortRef.current = null;
      setIsExporting(false);
    }
  };

  const handleCancelExport = (): void => {
    exportAbortRef.current?.abort();
  };

  return (
    <div
      dir="rtl"
      className="flex min-h-dvh lg:h-dvh w-full flex-col bg-[#09090B] text-[#F4F4F5] lg:overflow-hidden"
    >
      {/* Top Studio Header Bar */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-[#1E1E24] bg-[#0B0B0F] px-2.5 sm:px-5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-md border border-[#E5C158]/50 bg-[#141418] text-[11px] sm:text-xs font-extrabold text-[#E5C158]">
            231
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-xs sm:text-base font-black tracking-tight text-white">
              تكتيك السباعي <span className="text-[#E5C158]">2-3-1</span>
            </h1>
          </div>
          <span className="hidden md:inline-flex shrink-0 rounded border border-[#27272E] bg-[#141418] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[#A1A1AA]">
            1080×1920 • 60fps • 33.0s
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            aria-pressed={showSafeZones}
            onClick={() => setShowSafeZones((v) => !v)}
            className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 sm:px-2.5 text-[11px] sm:text-xs font-bold whitespace-nowrap transition-colors ${
              showSafeZones
                ? 'border-[#E5C158] bg-[#E5C158]/15 text-[#F3D98B]'
                : 'border-[#27272E] bg-[#141418] text-[#D4D4D8] hover:border-[#3F3F46]'
            }`}
          >
            {showSafeZones ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span className="hidden md:inline">مناطق الأمان IG</span>
            <span className="md:hidden">الأمان</span>
          </button>

          <button
            type="button"
            aria-expanded={sidebarOpen}
            aria-label={sidebarOpen ? 'إخفاء لوحة التحكم' : 'إظهار لوحة التحكم'}
            onClick={() => setSidebarOpen((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-[#27272E] bg-[#141418] px-2 sm:px-2.5 text-[11px] sm:text-xs font-bold text-[#D4D4D8] whitespace-nowrap hover:border-[#3F3F46]"
          >
            {sidebarOpen ? (
              <PanelRightClose className="h-3.5 w-3.5" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {sidebarOpen ? 'إخفاء الأدوات' : 'إظهار الأدوات'}
            </span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={handleStartExport}
            aria-label="تصدير فيديو 1080×1920"
            className="inline-flex h-8 items-center gap-1 rounded-md bg-[#E5C158] px-2.5 sm:px-3 text-[11px] sm:text-xs font-extrabold text-[#09090B] whitespace-nowrap transition-colors hover:bg-[#F3D98B] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">تصدير فيديو 1080×1920</span>
            <span className="sm:hidden">تصدير MP4</span>
          </button>
        </div>
      </header>

      {/* Main Workspace: 9:16 Stage + Collapsible Control Sidebar */}
      <div className="flex flex-1 flex-col lg:flex-row lg:min-h-0">
        {/* Stage Canvas Area */}
        <main className="flex flex-1 flex-col items-center justify-center bg-[#09090B] px-3 py-4 lg:p-5 lg:min-h-0">
          <div
            data-testid="tactics-stage-frame"
            data-phase={activeCard.id}
            data-time={timeSec.toFixed(2)}
            data-safe-zones={showSafeZones && !isExporting ? 'visible' : 'hidden'}
            className="relative flex aspect-[9/16] w-full max-w-[360px] lg:w-auto lg:max-w-none lg:h-full lg:max-h-[calc(100dvh-7.5rem)] items-center justify-center overflow-hidden rounded-lg border border-[#24242B] bg-[#09090B] shadow-2xl"
          >
            <canvas
              ref={canvasRef}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              data-testid="tactics-canvas"
              aria-label="معاينة فيديو تكتيك السباعي 2-3-1"
              className="h-full w-full block object-contain"
            />
          </div>

          {!sidebarOpen && (
            <div className="mt-3 flex w-full max-w-[440px] items-center gap-2 rounded-md border border-[#24242B] bg-[#111114] px-3 py-2">
              <button
                type="button"
                aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                onClick={handleTogglePlay}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[#E5C158] text-[#09090B]"
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>
              <input
                type="range"
                aria-label="شريط الزمن"
                min={0}
                max={TOTAL_DURATION_SEC}
                step={0.01}
                value={timeSec}
                onChange={(e) => handleSeek(parseFloat(e.target.value))}
                className="flex-1 accent-[#E5C158]"
              />
              <span className="font-mono-tabular text-xs font-semibold text-[#D4D4D8]">
                {timeSec.toFixed(1)}s / 33.0s
              </span>
            </div>
          )}
        </main>

        {/* Collapsible Studio Control Sidebar */}
        {sidebarOpen && (
          <aside
            aria-label="لوحة تحكم الاستوديو"
            className="w-full lg:w-[395px] shrink-0 border-t lg:border-t-0 lg:border-r border-[#1E1E24] bg-[#0D0D11] lg:overflow-y-auto"
          >
            <div className="divide-y divide-[#1E1E24]">
              {/* 1. Playback & Timeline Scrubber */}
              <section className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold tracking-wide text-[#E5C158]">
                    التحكم بالمشهد والجدول الزمني
                  </h2>
                  <span className="font-mono-tabular text-xs font-semibold text-[#D4D4D8]">
                    {timeSec.toFixed(2)}s / {TOTAL_DURATION_SEC.toFixed(1)}s
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={handleTogglePlay}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md bg-[#E5C158] px-3 text-xs font-extrabold text-[#09090B] hover:bg-[#F3D98B] disabled:opacity-50"
                  >
                    {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    <span>{isPlaying ? 'إيقاف مؤقت' : 'تشغيل المعاينة'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isExporting}
                    aria-label="إعادة التشغيل من البداية"
                    onClick={handleRestart}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#27272E] bg-[#141418] text-[#D4D4D8] hover:border-[#E5C158]/60"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    aria-pressed={isLooping}
                    aria-label="تكرار تلقائي"
                    onClick={() => setIsLooping((v) => !v)}
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      isLooping
                        ? 'border-[#E5C158] bg-[#E5C158]/15 text-[#F3D98B]'
                        : 'border-[#27272E] bg-[#141418] text-[#A1A1AA]'
                    }`}
                  >
                    <Repeat className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <input
                    type="range"
                    aria-label="مؤشر الزمن بالثواني"
                    min={0}
                    max={TOTAL_DURATION_SEC}
                    step={0.01}
                    disabled={isExporting}
                    value={timeSec}
                    onChange={(e) => handleSeek(parseFloat(e.target.value))}
                    className="w-full cursor-pointer accent-[#E5C158]"
                  />

                  <div className="grid grid-cols-7 gap-1 pt-1">
                    {cards.map((card) => {
                      const active = card.id === activeCard.id;
                      return (
                        <button
                          key={card.id}
                          type="button"
                          disabled={isExporting}
                          onClick={() => handleJumpToCard(card)}
                          aria-label={`انتقال إلى ${card.jumpLabel}`}
                          aria-current={active ? 'step' : undefined}
                          className={`h-7 rounded font-mono-tabular text-[11px] font-bold transition-colors ${
                            active
                              ? 'bg-[#E5C158] text-[#09090B]'
                              : 'border border-[#27272E] bg-[#141418] text-[#D4D4D8] hover:border-[#E5C158]/50'
                          }`}
                        >
                          {card.jumpLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* 2. Voice & Sound Generation Engine (Gemini Charon + Halal SFX + Stadium Ambience) */}
              <section className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold tracking-wide text-[#E5C158]">
                    محرك التعليق الصوتي والأجواء (بدون موسيقى)
                  </h2>
                  <button
                    type="button"
                    aria-pressed={sfxAmbienceEnabled}
                    onClick={handleToggleSfxAmbience}
                    className={`inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-bold ${
                      sfxAmbienceEnabled
                        ? 'border-[#E5C158]/60 bg-[#E5C158]/15 text-[#F3D98B]'
                        : 'border-[#27272E] bg-[#141418] text-[#A1A1AA]'
                    }`}
                  >
                    {sfxAmbienceEnabled ? (
                      <Volume2 className="h-3.5 w-3.5" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5" />
                    )}
                    <span>{sfxAmbienceEnabled ? 'المؤثرات + الجمهور' : 'صامت'}</span>
                  </button>
                </div>

                {/* Prominent Golden Gemini TTS Button */}
                <button
                  type="button"
                  disabled={isGeneratingVoice || isExporting}
                  onClick={handleGenerateAutoVoice}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-gradient-to-l from-[#E5C158] to-[#F3D98B] px-3 text-xs font-black text-[#09090B] shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span>
                    {isGeneratingVoice
                      ? 'جاري توليد التعليق الصوتي (Charon)...'
                      : 'توليد الصوت التلقائي'}
                  </span>
                </button>

                {/* Mic Record + MP3/WAV Voice Import */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isGeneratingVoice || isExporting}
                    onClick={handleToggleMicRecord}
                    className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md border px-2.5 text-xs font-bold transition-colors ${
                      isRecordingMic
                        ? 'border-[#EF4444] bg-[#EF4444]/15 text-[#FCA5A5]'
                        : 'border-[#27272E] bg-[#141418] text-[#E4E4E7] hover:border-[#E5C158]/60'
                    }`}
                  >
                    {isRecordingMic ? (
                      <>
                        <Square className="h-3.5 w-3.5 fill-current" />
                        <span className="font-mono-tabular">إيقاف ({micElapsedSec}s)</span>
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5 text-[#E5C158]" />
                        <span>تسجيل بصوتك</span>
                      </>
                    )}
                  </button>

                  <label className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-[#27272E] bg-[#141418] px-2.5 text-xs font-bold text-[#E4E4E7] hover:border-[#E5C158]/60">
                    <Upload className="h-3.5 w-3.5 text-[#E5C158]" />
                    <span>استيراد MP3/WAV</span>
                    <input
                      type="file"
                      accept="audio/mpeg,audio/mp3,audio/wav,audio/*"
                      onChange={handleVoiceFileImport}
                      className="sr-only"
                    />
                  </label>
                </div>

                {voiceLabel && (
                  <div className="flex items-center justify-between gap-2 rounded border border-[#27272E] bg-[#141418] px-2.5 py-1.5 text-[11px]">
                    <span className="truncate font-semibold text-[#F4F4F5]">{voiceLabel}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-tabular text-[#E5C158]">
                        {voiceDurationSec.toFixed(1)}s
                      </span>
                      <button
                        type="button"
                        aria-label="إزالة مسار التعليق الصوتي"
                        onClick={handleClearVoice}
                        className="text-[#FCA5A5] hover:text-[#EF4444]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {audioNotice && (
                  <p
                    role={audioNotice.tone === 'error' ? 'alert' : 'status'}
                    className={`rounded border px-2.5 py-1.5 text-[11px] font-semibold ${
                      audioNotice.tone === 'success'
                        ? 'border-[#E5C158]/40 bg-[#E5C158]/10 text-[#F3D98B]'
                        : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5]'
                    }`}
                  >
                    {audioNotice.message}
                  </p>
                )}

                {/* Voice Volume + Speed + Stadium Ambience Volume */}
                <div className="grid grid-cols-3 gap-2.5 pt-1">
                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-[#A1A1AA]">صوت المعلّق</span>
                      <span className="font-mono-tabular text-[#F3D98B]">
                        {Math.round(voiceVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="مستوى صوت المعلّق"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={voiceVolume}
                      onChange={(e) => handleVoiceVolumeChange(parseFloat(e.target.value))}
                      className="w-full accent-[#E5C158]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-[#A1A1AA]">السرعة</span>
                      <span className="font-mono-tabular text-[#F3D98B]">
                        {voiceSpeed.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="سرعة التعليق الصوتي"
                      min={1.0}
                      max={1.3}
                      step={0.02}
                      value={voiceSpeed}
                      onChange={(e) => setVoiceSpeed(parseFloat(e.target.value))}
                      className="w-full accent-[#E5C158]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-[#A1A1AA]">الجمهور</span>
                      <span className="font-mono-tabular text-[#F3D98B]">
                        {Math.round(ambienceVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="مستوى صوت همهمة الملعب"
                      min={0}
                      max={1}
                      step={0.02}
                      value={ambienceVolume}
                      onChange={(e) => handleAmbienceVolumeChange(parseFloat(e.target.value))}
                      className="w-full accent-[#E5C158]"
                    />
                  </label>
                </div>
              </section>

              {/* 3. Live Script, Text & Handle Editor */}
              <section className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold tracking-wide text-[#E5C158]">
                    تحرير السكربت والنصوص ({activeCard.jumpLabel})
                  </h2>
                  <button
                    type="button"
                    onClick={handleResetTexts}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#A1A1AA] hover:text-[#E5C158]"
                  >
                    <RotateCw className="h-3 w-3" />
                    <span>استعادة الافتراضي</span>
                  </button>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-[#A1A1AA]">حساب العلامة المائية</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    placeholder="@yourhandle"
                    className="h-8 w-full rounded-md border border-[#27272E] bg-[#141418] px-2.5 font-mono-tabular text-xs font-semibold text-white focus:border-[#E5C158] focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-[#A1A1AA]">
                    نص التعليق الصوتي (Gemini Charon)
                  </span>
                  <textarea
                    rows={2}
                    value={activeCard.voiceoverText}
                    onChange={(e) => handleUpdateActiveCardField('voiceoverText', e.target.value)}
                    className="w-full rounded-md border border-[#27272E] bg-[#141418] px-2.5 py-1.5 text-xs font-semibold text-[#F3D98B] focus:border-[#E5C158] focus:outline-none"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-[#A1A1AA]">التصنيف</span>
                    <input
                      type="text"
                      value={activeCard.category}
                      onChange={(e) => handleUpdateActiveCardField('category', e.target.value)}
                      className="h-8 w-full rounded-md border border-[#27272E] bg-[#141418] px-2.5 text-xs font-bold text-white focus:border-[#E5C158] focus:outline-none"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-[#A1A1AA]">العنوان (أبيض)</span>
                    <input
                      type="text"
                      value={activeCard.headlineWhite}
                      onChange={(e) => handleUpdateActiveCardField('headlineWhite', e.target.value)}
                      className="h-8 w-full rounded-md border border-[#27272E] bg-[#141418] px-2.5 text-xs font-bold text-white focus:border-[#E5C158] focus:outline-none"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-[#A1A1AA]">العنوان (ذهبي)</span>
                    <input
                      type="text"
                      value={activeCard.headlineGold}
                      onChange={(e) => handleUpdateActiveCardField('headlineGold', e.target.value)}
                      className="h-8 w-full rounded-md border border-[#27272E] bg-[#141418] px-2.5 text-xs font-bold text-[#F3D98B] focus:border-[#E5C158] focus:outline-none"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-[#A1A1AA]">الشرح الفرعي</span>
                    <input
                      type="text"
                      value={activeCard.subtitle}
                      onChange={(e) => handleUpdateActiveCardField('subtitle', e.target.value)}
                      className="h-8 w-full rounded-md border border-[#27272E] bg-[#141418] px-2.5 text-xs font-semibold text-[#E4E4E7] focus:border-[#E5C158] focus:outline-none"
                    />
                  </label>
                </div>
              </section>

              {/* 4. Export 1080x1920 60fps */}
              <section className="p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-extrabold tracking-wide text-[#E5C158]">
                    التصدير النهائي (Instagram Reels)
                  </h2>
                  <span className="font-mono-tabular text-[11px] text-[#A1A1AA]">
                    12 Mbps • 60fps
                  </span>
                </div>

                {!isExporting ? (
                  <button
                    type="button"
                    onClick={handleStartExport}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-[#E5C158] px-4 text-xs font-black text-[#09090B] transition-colors hover:bg-[#F3D98B]"
                  >
                    <Download className="h-4 w-4" />
                    <span>تصدير فيديو 1080×1920</span>
                  </button>
                ) : (
                  <div className="space-y-2 rounded-md border border-[#E5C158]/40 bg-[#141418] p-3">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-[#F3D98B]">جاري التصيير والدمج...</span>
                      <span className="font-mono-tabular text-white">{exportPct}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#27272E]">
                      <div
                        role="progressbar"
                        aria-valuenow={exportPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        style={{ width: `${exportPct}%` }}
                        className="h-full bg-[#E5C158] transition-all duration-100"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelExport}
                      className="inline-flex h-7 w-full items-center justify-center gap-1 rounded border border-[#27272E] bg-[#09090B] text-[11px] font-bold text-[#FCA5A5] hover:border-[#EF4444]"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>إلغاء التصدير</span>
                    </button>
                  </div>
                )}

                {exportStatus && (
                  <p
                    role="status"
                    className={`rounded border px-2.5 py-1.5 text-[11px] font-bold ${
                      exportStatus.tone === 'success'
                        ? 'border-[#E5C158]/40 bg-[#E5C158]/10 text-[#F3D98B]'
                        : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5]'
                    }`}
                  >
                    {exportStatus.message}
                  </p>
                )}
              </section>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
