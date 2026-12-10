import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import {
  findCrossedSfxCues,
  scheduleNaturalSfxOnContext,
} from '../../maydan6v6/audioEngine';
import {
  BeatEndsTuple,
  extractWaveformPeaks,
  resolveSceneWindow,
} from '../../maydan6v6/beats';
import { exportMaydanMp4, isWebCodecsMp4Supported } from '../../maydan6v6/mp4Exporter';
import { CANVAS_H, CANVAS_W, renderMaydanFrame } from '../../maydan6v6/renderer';
import { resampleFloat32ToRate } from '../../maydan6v6/ttsClient';
import { AIProviderAdapter } from '../aiProvider';
import { ensureBilingualProduction, MOVE_ENGLISH_META } from '../bilingualEngine';
import { decodeSafeDataUrlImage } from '../playerImageCache';
import { buildFactoryTacticalSfxCues } from '../playerReelEngine';
import {
  computeWordProportionalSceneBeats,
  evaluateFactoryReelFrame,
  parseArabicScriptToStoryboard,
  TACTICAL_MOVE_LIST,
} from '../tacticalMoves';
import {
  FactorySettings,
  IdeaRecord,
  PitchFormat,
  PlayerAssetRecord,
  ProductionPackage18,
  ReelLanguage,
  TacticalMoveId,
} from '../types';
import { BilingualToggle } from './BilingualToggle';

interface FactoryRendererViewProps {
  idea: IdeaRecord | null;
  settings: FactorySettings;
  aiAdapter: AIProviderAdapter;
  reelLanguage: ReelLanguage;
  playerAssets: Record<string, PlayerAssetRecord>;
  onChangeReelLanguage: (lang: ReelLanguage) => void;
  onUpdateSettings: (patch: Partial<FactorySettings>) => void;
  onSaveProduction: (ideaId: string, production: ProductionPackage18) => void;
  onCreateFromRawScript: (script: string, pitchFormat: PitchFormat) => void;
}

export const FactoryRendererView: React.FC<FactoryRendererViewProps> = ({
  idea,
  settings,
  aiAdapter,
  reelLanguage,
  playerAssets,
  onChangeReelLanguage,
  onUpdateSettings,
  onSaveProduction,
  onCreateFromRawScript,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const playStartWallRef = useRef<number>(0);
  const playStartTimeRef = useRef<number>(0);
  const lastSfxTimeRef = useRef<number>(-0.01);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sfxGainRef = useRef<GainNode | null>(null);
  const activeVoiceSourceRef = useRef<AudioBufferSourceNode | null>(null);

  const [pitchFormat, setPitchFormat] = useState<PitchFormat>(idea?.pitchFormat ?? '7v7');
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [sfxVolume, setSfxVolume] = useState(0.24);
  const tacticalSfxEnabled = settings.tacticalSfxEnabled !== false;
  const [decodedPlayerImages, setDecodedPlayerImages] = useState<
    Record<string, HTMLImageElement | null>
  >({});
  // Independent AR and EN voiceover tracks so flipping languages preserves both tracks!
  const [voiceBuffersByLang, setVoiceBuffersByLang] = useState<
    Record<ReelLanguage, AudioBuffer | null>
  >({ ar: null, en: null });
  const [waveformByLang, setWaveformByLang] = useState<Record<ReelLanguage, number[]>>({
    ar: [],
    en: [],
  });
  const [audioStatus, setAudioStatus] = useState<string | null>(null);
  const [isGeneratingVoice, setIsGeneratingVoice] = useState(false);

  const [exportPct, setExportPct] = useState<number | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [quickScriptText, setQuickScriptText] = useState('');
  const [showQuickScript, setShowQuickScript] = useState(false);

  const isEn = reelLanguage === 'en';
  const voiceBuffer = voiceBuffersByLang[reelLanguage];
  const waveformPeaks = waveformByLang[reelLanguage];

  useEffect(() => {
    if (idea?.pitchFormat) {
      setPitchFormat(idea.pitchFormat);
    }
    setVoiceBuffersByLang({ ar: null, en: null });
    setWaveformByLang({ ar: [], en: [] });
  }, [idea?.id, idea?.pitchFormat]);

  const production = useMemo(() => {
    if (!idea?.production) return null;
    return ensureBilingualProduction(idea, idea.production);
  }, [idea]);

  const beatEnds: BeatEndsTuple = useMemo(() => {
    if (!production || production.scenes.length === 0) return [6, 12, 18, 24, 30];
    return production.scenes.map((s) =>
      isEn && typeof s.endSecEn === 'number' ? s.endSecEn : s.endSec
    );
  }, [production, isEn]);

  const totalDuration = useMemo(() => {
    if (voiceBuffer) return Number(voiceBuffer.duration.toFixed(2));
    return beatEnds[beatEnds.length - 1] ?? 30;
  }, [voiceBuffer, beatEnds]);

  const activeSceneIdx = useMemo(() => {
    if (!production || production.scenes.length === 0) return 0;
    const win = resolveSceneWindow(currentTime, beatEnds);
    return Math.min(production.scenes.length - 1, Math.max(0, win.sceneIndex));
  }, [currentTime, beatEnds, production]);

  const activeScene = production?.scenes[activeSceneIdx] ?? null;

  const tacticalSfxCues = useMemo(
    () => (production ? buildFactoryTacticalSfxCues(production, beatEnds) : []),
    [production, beatEnds]
  );

  const playerAssetsMeta = useMemo(() => {
    const out: Record<string, { isCutout: boolean }> = {};
    const overlay = production?.playerOverlay;
    if (overlay?.playerId && playerAssets[overlay.playerId]) {
      out[overlay.playerId] = { isCutout: playerAssets[overlay.playerId]!.isCutout };
    }
    if (overlay?.comparePlayerId && playerAssets[overlay.comparePlayerId]) {
      out[overlay.comparePlayerId] = { isCutout: playerAssets[overlay.comparePlayerId]!.isCutout };
    }
    return out;
  }, [production?.playerOverlay, playerAssets]);

  // Decode ONLY local CORS-safe DataURLs needed by the active Star Blueprint reel
  useEffect(() => {
    let cancelled = false;
    const overlay = production?.playerOverlay;
    const ids = [overlay?.playerId, overlay?.comparePlayerId].filter(
      (id): id is string => Boolean(id)
    );
    if (ids.length === 0) {
      setDecodedPlayerImages({});
      return;
    }
    void (async () => {
      const next: Record<string, HTMLImageElement | null> = {};
      for (const id of ids) {
        next[id] = await decodeSafeDataUrlImage(playerAssets[id]?.dataUrl);
      }
      if (!cancelled) {
        setDecodedPlayerImages(next);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [production?.playerOverlay?.playerId, production?.playerOverlay?.comparePlayerId, playerAssets]);

  const evaluateFrameAt = useCallback(
    (t: number) => {
      if (!production) {
        const fallback = parseArabicScriptToStoryboard(
          'أغلب الفرق تخسر وسط الملعب بسبب الوقوف على خط واحد.\nالحل تمريرة الرجل الثالث لكسر الخطوط بلمستين.\nاحفظ القاعدة وشاركها مع فريقك!',
          pitchFormat
        );
        const dummyPkg: ProductionPackage18 = {
          title: 'معاينة MAYDAN 3D',
          primaryGoal: 'حفظ',
          targetAudienceAndPitch: pitchFormat,
          selectedHook: fallback.scenes[0]?.voiceLine ?? '',
          hookLab: { candidates: [], selectedHookId: '', winnerReason: '' },
          fullVoiceoverScript: fallback.scenes.map((s) => s.voiceLine).join('\n'),
          scenes: fallback.scenes,
          totalDurationSec: fallback.totalDurationSec,
          voiceAndSfxDirection: '',
          finalRevealAndSaveRule: {
            revealBeat: '',
            ruleLine1: 'افتح زاوية التمرير قبل استلام الكرة',
            ruleLine2: 'واحد يهاجم العمق ← الثاني يثبت للمرتدة',
          },
          thumbnailConcept: { headline: '', visualComposition: '' },
          captionAndHashtags: { caption: '', hashtags: [] },
          debateQuestion5050: '',
          expectedSaveShareReason: '',
          primaryKpiToWatch: 'Saves per Reach',
          antiDropCompliant: true,
          en: {
            title: 'MAYDAN 3D Tactical Preview',
            targetAudienceAndPitch: `${pitchFormat}`,
            selectedHook: 'Stop standing flat in midfield — split the low block in two touches.',
            hookCandidates: [],
            fullVoiceoverScript:
              'Stop standing flat in midfield.\nThe third-man run splits the press in two touches.\nSave this rule for your squad!',
            voiceAndSfxDirection: '',
            finalRevealAndSaveRule: {
              revealBeat: '',
              ruleLine1: 'Open your passing lane before the ball arrives',
              ruleLine2: 'One attacks the half-space → One locks rest defense',
            },
            thumbnailConcept: { headline: 'FLAT MIDFIELD ❌', visualComposition: '' },
            captionAndHashtags: { caption: '', hashtags: [] },
            debateQuestion5050: '',
          },
          generatedAt: 0,
          updatedAt: 0,
        };
        const enFallbackLines = [
          'Stop standing flat in midfield — you lose every second ball.',
          'The third-man run breaks the press in two touches.',
          'Save this rule and drop it in your team group chat!',
        ];
        const enFallbackCallouts = ['FLAT MIDFIELD ❌', 'THIRD-MAN RUN ✅', 'SAVE THE RULE ⚖️'];
        dummyPkg.scenes = dummyPkg.scenes.map((sc, idx) => ({
          ...sc,
          voiceLineEn: enFallbackLines[idx % enFallbackLines.length]!,
          onScreenTextEn: enFallbackCallouts[idx % enFallbackCallouts.length]!,
        }));
        return evaluateFactoryReelFrame({
          timeSec: t,
          production: dummyPkg,
          pitchFormat,
          pitchTheme: settings.pitchVisualStyle,
          tokenGeometry: settings.tokenGeometry,
          showSubtitles,
          language: reelLanguage,
        });
      }

      return evaluateFactoryReelFrame({
        timeSec: t,
        production,
        pitchFormat,
        pitchTheme: settings.pitchVisualStyle,
        tokenGeometry: settings.tokenGeometry,
        beatEndsOverride: beatEnds,
        showSubtitles,
        language: reelLanguage,
      });
    },
    [
      production,
      pitchFormat,
      settings.pitchVisualStyle,
      settings.tokenGeometry,
      beatEnds,
      showSubtitles,
      reelLanguage,
    ]
  );

  // Render canvas whenever time or visual settings change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;
    const frame = evaluateFrameAt(currentTime);
    renderMaydanFrame(ctx, frame, {
      showSubtitles,
      width: CANVAS_W,
      height: CANVAS_H,
      playerImages: decodedPlayerImages,
      playerAssetsMeta,
    });
  }, [currentTime, evaluateFrameAt, showSubtitles, decodedPlayerImages, playerAssetsMeta]);

  const stopAudioPlayback = useCallback(() => {
    if (activeVoiceSourceRef.current) {
      try {
        activeVoiceSourceRef.current.stop();
        activeVoiceSourceRef.current.disconnect();
      } catch {
        // Already stopped
      }
      activeVoiceSourceRef.current = null;
    }
  }, []);

  const stopPlayback = useCallback(() => {
    setIsPlaying(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    stopAudioPlayback();
  }, [stopAudioPlayback]);

  // Smooth deterministic 1.0x preview loop (+ lightweight procedural Web Audio tactical SFX)
  useEffect(() => {
    if (!isPlaying) return;

    playStartWallRef.current = performance.now();
    playStartTimeRef.current = currentTime >= totalDuration - 0.05 ? 0 : currentTime;
    lastSfxTimeRef.current = playStartTimeRef.current - 0.01;

    const needsAudio = Boolean(voiceBuffer) || (tacticalSfxEnabled && sfxVolume > 0 && tacticalSfxCues.length > 0);
    if (needsAudio) {
      try {
        const ctx = audioCtxRef.current ?? new AudioContext();
        audioCtxRef.current = ctx;
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        if (!sfxGainRef.current || sfxGainRef.current.context !== ctx) {
          const g = ctx.createGain();
          g.connect(ctx.destination);
          sfxGainRef.current = g;
        }
        sfxGainRef.current.gain.value = tacticalSfxEnabled ? sfxVolume : 0;

        if (voiceBuffer) {
          stopAudioPlayback();
          const src = ctx.createBufferSource();
          src.buffer = voiceBuffer;
          src.playbackRate.value = 1.0;
          src.connect(ctx.destination);
          src.start(0, Math.min(voiceBuffer.duration - 0.05, playStartTimeRef.current));
          activeVoiceSourceRef.current = src;
        }
      } catch {
        // Continue silent preview if AudioContext blocked
      }
    }

    const tick = (now: number) => {
      const elapsed = (now - playStartWallRef.current) / 1000;
      const nextT = playStartTimeRef.current + elapsed;
      if (tacticalSfxEnabled && sfxVolume > 0 && audioCtxRef.current && sfxGainRef.current) {
        const crossed = findCrossedSfxCues(lastSfxTimeRef.current, nextT, tacticalSfxCues);
        for (const cue of crossed) {
          scheduleNaturalSfxOnContext(
            audioCtxRef.current,
            sfxGainRef.current,
            cue.type,
            audioCtxRef.current.currentTime + 0.005
          );
        }
      }
      lastSfxTimeRef.current = nextT;
      if (nextT >= totalDuration) {
        setCurrentTime(totalDuration);
        stopPlayback();
        return;
      }
      setCurrentTime(nextT);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      stopAudioPlayback();
    };
  }, [
    isPlaying,
    totalDuration,
    voiceBuffer,
    tacticalSfxEnabled,
    sfxVolume,
    tacticalSfxCues,
    stopAudioPlayback,
    stopPlayback,
  ]);

  // Option 1: Generate Orus TTS via BYOK / server adapter (automatically switches AR/EN script!)
  const handleGenerateOrusVoice = async () => {
    if (!production) return;
    setIsGeneratingVoice(true);
    setAudioStatus(null);
    const activeScript =
      isEn && production.en?.fullVoiceoverScript
        ? production.en.fullVoiceoverScript
        : production.fullVoiceoverScript;
    try {
      const res = await aiAdapter.generateOrusTts({
        script: activeScript,
        voiceName: settings.preferredTtsVoice || 'Orus',
        language: reelLanguage,
      });
      const resampled48k = resampleFloat32ToRate(res.samples, res.sampleRate, 48000);
      const ctx = audioCtxRef.current ?? new AudioContext();
      audioCtxRef.current = ctx;
      const buf = ctx.createBuffer(1, resampled48k.length, 48000);
      buf.copyToChannel(new Float32Array(resampled48k), 0);
      setVoiceBuffersByLang((prev) => ({ ...prev, [reelLanguage]: buf }));
      setWaveformByLang((prev) => ({
        ...prev,
        [reelLanguage]: extractWaveformPeaks(resampled48k, 96),
      }));

      // Word-Proportional Auto-Sync to match exact TTS duration for the active language
      if (idea) {
        const linesForSync = production.scenes.map((s) =>
          isEn && s.voiceLineEn ? s.voiceLineEn : s.voiceLine
        );
        const syncedEnds = computeWordProportionalSceneBeats(linesForSync, buf.duration);
        const syncedScenes = production.scenes.map((s, idx) =>
          isEn
            ? { ...s, endSecEn: syncedEnds[idx]! }
            : {
                ...s,
                startSec: idx === 0 ? 0 : syncedEnds[idx - 1]!,
                endSec: syncedEnds[idx]!,
              }
        );
        onSaveProduction(idea.id, {
          ...production,
          scenes: syncedScenes,
          totalDurationSec: isEn
            ? production.totalDurationSec
            : Number(buf.duration.toFixed(2)),
          updatedAt: Date.now(),
        });
      }
      setAudioStatus(
        isEn
          ? `English voiceover generated (${res.voiceName} · ${buf.duration.toFixed(1)}s) & synced to the exact same 3D choreography.`
          : `تم توليد الصوت العربي (${res.voiceName} · ${buf.duration.toFixed(1)}s) ومزامنة المشاهد تلقائياً 100%.`
      );
    } catch (err) {
      setAudioStatus(err instanceof Error ? err.message : 'تعذر توليد الصوت.');
    } finally {
      setIsGeneratingVoice(false);
    }
  };

  // Option 2: Guaranteed Offline MP3 / WAV Upload + Word-Proportional Auto-Sync (per language track!)
  const handleUploadAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAudioStatus(null);
    try {
      const arr = await file.arrayBuffer();
      const ctx = audioCtxRef.current ?? new AudioContext();
      audioCtxRef.current = ctx;
      const decoded = await ctx.decodeAudioData(arr.slice(0));
      setVoiceBuffersByLang((prev) => ({ ...prev, [reelLanguage]: decoded }));
      const mono = decoded.getChannelData(0);
      setWaveformByLang((prev) => ({
        ...prev,
        [reelLanguage]: extractWaveformPeaks(mono, 96),
      }));

      if (idea && production) {
        const linesForSync = production.scenes.map((s) =>
          isEn && s.voiceLineEn ? s.voiceLineEn : s.voiceLine
        );
        const syncedEnds = computeWordProportionalSceneBeats(linesForSync, decoded.duration);
        const syncedScenes = production.scenes.map((s, idx) =>
          isEn
            ? { ...s, endSecEn: syncedEnds[idx]! }
            : {
                ...s,
                startSec: idx === 0 ? 0 : syncedEnds[idx - 1]!,
                endSec: syncedEnds[idx]!,
              }
        );
        onSaveProduction(idea.id, {
          ...production,
          scenes: syncedScenes,
          totalDurationSec: isEn
            ? production.totalDurationSec
            : Number(decoded.duration.toFixed(2)),
          updatedAt: Date.now(),
        });
      }
      setAudioStatus(
        isEn
          ? `Uploaded EN track «${file.name}» (${decoded.duration.toFixed(1)}s) — auto-synced word-proportionally.`
          : `تم رفع «${file.name}» (${decoded.duration.toFixed(1)}s) وتوزيع المشاهد تلقائياً بنسبة عدد الكلمات.`
      );
    } catch {
      setAudioStatus('تعذر قراءة الملف الصوتي. يرجى رفع ملف MP3 أو WAV سليم.');
    } finally {
      e.target.value = '';
    }
  };

  const handleAdjustSceneBoundary = (sceneIdx: number, newEndSec: number) => {
    if (!idea || !production) return;
    const prevStart = sceneIdx === 0 ? 0 : beatEnds[sceneIdx - 1]!;
    const nextEnd =
      sceneIdx < production.scenes.length - 1
        ? beatEnds[sceneIdx + 1]! - 0.8
        : totalDuration;
    const clamped = Number(Math.max(prevStart + 0.8, Math.min(nextEnd, newEndSec)).toFixed(1));
    const nextScenes = production.scenes.map((s, i) => {
      if (isEn) {
        return i === sceneIdx ? { ...s, endSecEn: clamped } : s;
      }
      if (i === sceneIdx) return { ...s, endSec: clamped };
      if (i === sceneIdx + 1) return { ...s, startSec: clamped };
      return s;
    });
    onSaveProduction(idea.id, { ...production, scenes: nextScenes, updatedAt: Date.now() });
  };

  const handleSceneMoveOrHeadlineChange = (
    sceneIdx: number,
    patch: { moveId?: TacticalMoveId; onScreenText?: string; onScreenTextEn?: string }
  ) => {
    if (!idea || !production) return;
    const nextScenes = production.scenes.map((s, i) =>
      i === sceneIdx ? { ...s, ...patch } : s
    );
    onSaveProduction(idea.id, { ...production, scenes: nextScenes, updatedAt: Date.now() });
  };

  const handleNudgeCustomArrow = (sceneIdx: number, enable: boolean) => {
    if (!idea || !production) return;
    const nextScenes = production.scenes.map((s, i) => {
      if (i !== sceneIdx) return s;
      return {
        ...s,
        customArrow: enable
          ? { fromX: 0.34, fromY: 0.62, toX: 0.66, toY: 0.28, color: 'gold' as const }
          : null,
      };
    });
    onSaveProduction(idea.id, { ...production, scenes: nextScenes, updatedAt: Date.now() });
  };

  const handleExportMp4 = async () => {
    if (!isWebCodecsMp4Supported()) {
      setExportError('المتصفح الحالي لا يدعم WebCodecs للتصدير المباشر (استخدم Chrome أو Edge).');
      return;
    }
    stopPlayback();
    setExportError(null);
    setExportPct(1);
    try {
      const res = await exportMaydanMp4({
        beatEnds,
        subtitleLines: production
          ? production.scenes.map((s) => (isEn && s.voiceLineEn ? s.voiceLineEn : s.voiceLine))
          : [],
        showSubtitles,
        sfxVolume: tacticalSfxEnabled ? sfxVolume : 0,
        voiceBuffer,
        playbackRate: 1.0,
        canvasWidth: CANVAS_W,
        canvasHeight: CANVAS_H,
        filenameSlug: `maydan-factory-${reelLanguage}-${pitchFormat}-${Date.now()}`,
        customFrameEvaluator: evaluateFrameAt,
        customSfxCues: tacticalSfxEnabled ? tacticalSfxCues : [],
        playerImages: decodedPlayerImages,
        playerAssetsMeta,
        onProgress: (info) => setExportPct(info.pct),
      });
      const url = URL.createObjectURL(res.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setExportPct(null);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'تعذر تصدير MP4.');
      setExportPct(null);
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left/Main 9:16 3D Preview Stage (5 cols) */}
      <section className="xl:col-span-5 flex flex-col items-center gap-4 bg-[#11151B] border border-[#1E242E] rounded-xl p-4 sm:p-5">
        <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs text-[#9CA3AF]">
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#F3F3EE]">معاينة 9:16 ثلاثية الأبعاد (1.0x)</span>
            <BilingualToggle
              value={reelLanguage}
              onChange={(nextLang) => {
                stopPlayback();
                onChangeReelLanguage(nextLang);
              }}
            />
          </div>
          <span className="font-mono-tabular">
            1080×1920 · 30 FPS · {totalDuration.toFixed(1)}s
          </span>
        </div>

        <div className="w-full max-w-[340px] aspect-[9/16] rounded-xl overflow-hidden border border-[#262E3B] bg-[#090B0E] shadow-xl">
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            data-testid="factory-3d-canvas"
            className="w-full h-full block"
          />
        </div>

        {/* Transport Controls */}
        <div className="w-full max-w-[380px] space-y-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label={isPlaying ? 'إيقاف المعاينة' : 'تشغيل المعاينة'}
              onClick={() => (isPlaying ? stopPlayback() : setIsPlaying(true))}
              className="w-9 h-9 rounded-lg bg-[#F5B700] hover:bg-[#E0A800] text-[#090B0E] flex items-center justify-center shrink-0"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
            <button
              type="button"
              aria-label="العودة للبداية"
              onClick={() => {
                stopPlayback();
                setCurrentTime(0);
              }}
              className="w-9 h-9 rounded-lg bg-[#171C24] border border-[#272F3C] text-[#E5E7EB] flex items-center justify-center shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <input
              type="range"
              aria-label="شريط وقت المعاينة ثلاثية الأبعاد"
              min={0}
              max={totalDuration}
              step={0.05}
              value={currentTime}
              onChange={(e) => {
                stopPlayback();
                setCurrentTime(Number(e.target.value));
              }}
              className="flex-1 accent-[#F5B700]"
            />
            <span className="text-xs font-mono-tabular text-[#D1D5DB] whitespace-nowrap">
              {currentTime.toFixed(1)}s / {totalDuration.toFixed(1)}s
            </span>
          </div>

          <button
            type="button"
            disabled={exportPct !== null}
            onClick={handleExportMp4}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#F5B700] hover:bg-[#E0A800] disabled:opacity-60 text-[#090B0E] text-sm font-extrabold transition-colors"
          >
            <Download className="w-4 h-4" />
            {exportPct !== null
              ? `جاري تصدير MP4 السلس 1.0x (${exportPct}%)...`
              : isEn
                ? 'تصدير فيديو MP4 بالإنجليزية (🇬🇧 EN · 1080×1920)'
                : 'تصدير فيديو MP4 بالعربية (🇸🇦 AR · 1080×1920)'}
          </button>

          {exportError && <p className="text-xs text-[#F87171] text-center">{exportError}</p>}
        </div>
      </section>

      {/* Right Control Studio (7 cols): Pitch Style + Quick Script + Manual Scene Editor + Dual Audio Sync */}
      <div className="xl:col-span-7 space-y-5">
        {/* 1. Pitch Identity & Quick Text-to-Reel Input */}
        <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold text-[#F3F3EE]">
                إعدادات الملعب الـ 3D والتمثيل التجريدي
              </h2>
              <p className="text-xs text-[#9CA3AF]">
                أقراص هندسية غير حية + كرة واقعية + ألوان تكتيكية واضحة (أحمر خطر / أخضر حل / ذهبي تركيز)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowQuickScript((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#171C24] border border-[#272F3C] text-xs font-bold text-[#F5B700]"
            >
              <Wand2 className="w-3.5 h-3.5" />
              لصق نص عربي مباشر
            </button>
          </div>

          {showQuickScript && (
            <div className="p-3.5 rounded-lg bg-[#0D1015] border border-[#26303D] space-y-2.5">
              <textarea
                rows={3}
                value={quickScriptText}
                onChange={(e) => setQuickScriptText(e.target.value)}
                placeholder="الصق أي سكربت عربي هنا (كل سطر مشهد) ليتم تحويله فوراً لمشهد تكتيكي 3D متحرك..."
                className="w-full bg-[#090B0E] border border-[#242B36] rounded-lg p-2.5 text-xs text-[#F3F3EE]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowQuickScript(false)}
                  className="text-xs text-[#9CA3AF] px-2 py-1"
                >
                  إغلاق
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!quickScriptText.trim()) return;
                    onCreateFromRawScript(quickScriptText, pitchFormat);
                    setQuickScriptText('');
                    setShowQuickScript(false);
                    setCurrentTime(0);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#0F3622] border border-[#1E6B43] text-[#4ADE80] text-xs font-bold"
                >
                  تحويل النص إلى مشهد 3D الآن
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-[#9CA3AF]">نظام الملعب</span>
              <select
                value={pitchFormat}
                onChange={(e) => setPitchFormat(e.target.value as PitchFormat)}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#F3F3EE]"
              >
                <option value="5v5">خماسي (5v5)</option>
                <option value="6v6">سداسي (6v6)</option>
                <option value="7v7">سباعي (7v7)</option>
                <option value="11v11">ملعب كامل (11v11)</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#9CA3AF]">لون أرضية الملعب الـ 3D</span>
              <select
                value={settings.pitchVisualStyle}
                onChange={(e) =>
                  onUpdateSettings({
                    pitchVisualStyle: e.target.value as 'tactical-turf' | 'obsidian',
                  })
                }
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-2 text-xs text-[#F3F3EE]"
              >
                <option value="tactical-turf">أخضر زمردي داكن (افتراضي)</option>
                <option value="obsidian">أوبسيديان داكن (MAYDAN)</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#9CA3AF]">شكل الأقراص الهندسية</span>
              <select
                value={settings.tokenGeometry}
                onChange={(e) =>
                  onUpdateSettings({
                    tokenGeometry: e.target.value as 'cylinder' | 'hex-prism',
                  })
                }
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#F3F3EE]"
              >
                <option value="cylinder">أقراص دائرية ثلاثية الأبعاد</option>
                <option value="hex-prism">مواشير سداسية هندسية (Hex-Prism)</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#1D222B] text-xs">
            <label className="inline-flex items-center gap-2 text-[#D1D5DB] cursor-pointer">
              <input
                type="checkbox"
                checked={showSubtitles}
                onChange={(e) => setShowSubtitles(e.target.checked)}
                className="accent-[#F5B700]"
              />
              {isEn
                ? 'Show Safe-Zone Broadcast Captions'
                : 'إظهار الترجمة الحركية داخل المنطقة الآمنة'}
            </label>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-testid="toggle-tactical-sfx-btn"
                onClick={() => onUpdateSettings({ tacticalSfxEnabled: !tacticalSfxEnabled })}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                  tacticalSfxEnabled
                    ? 'bg-[#D4AF37]/15 border-[#D4AF37]/45 text-[#F3D878]'
                    : 'bg-[#0C0F14] border-[#242C38] text-[#9CA3AF]'
                }`}
              >
                {tacticalSfxEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
                <span>
                  {isEn ? 'Light Tactical SFX' : 'مؤثرات تكتيكية خفيفة'}
                </span>
              </button>

              <input
                type="range"
                aria-label={isEn ? 'Light tactical SFX mix level' : 'مستوى المؤثرات التكتيكية الخفيفة'}
                min={0}
                max={0.45}
                step={0.02}
                disabled={!tacticalSfxEnabled}
                value={tacticalSfxEnabled ? sfxVolume : 0}
                onChange={(e) => setSfxVolume(Number(e.target.value))}
                className="w-20 accent-[#D4AF37] disabled:opacity-40"
              />
              <span className="font-mono-tabular text-[#D1D5DB] w-9 text-left">
                {tacticalSfxEnabled ? `${Math.round(sfxVolume * 100)}%` : 'OFF'}
              </span>
            </div>
          </div>
        </section>

        {/* 2. Quick Manual Scene Tweak Panel */}
        {production && activeScene && (
          <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#F3F3EE] flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#F5B700]" />
                {isEn
                  ? `تعديل سريع للمشهد النشط (${activeSceneIdx + 1} · ${activeScene.phaseLabelEn || activeScene.phaseLabel})`
                  : `تعديل سريع للمشهد النشط (${activeSceneIdx + 1} · ${activeScene.phaseLabel})`}
              </h2>
              <div className="flex items-center gap-1">
                {production.scenes.map((sc, idx) => {
                  const scStart = idx === 0 ? 0 : beatEnds[idx - 1] ?? sc.startSec;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => {
                        stopPlayback();
                        setCurrentTime(scStart + 0.05);
                      }}
                      className={`px-2 py-1 rounded text-[11px] font-mono-tabular font-bold ${
                        idx === activeSceneIdx
                          ? 'bg-[#F5B700] text-[#090B0E]'
                          : 'bg-[#0B0D10] text-[#9CA3AF] hover:text-[#F3F3EE]'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-[#9CA3AF]">
                  اللبنة التكتيكية (مشتركة بين AR و EN — نفس حركة الـ 3D)
                </span>
                <select
                  dir={isEn ? 'ltr' : 'rtl'}
                  value={activeScene.moveId}
                  onChange={(e) =>
                    handleSceneMoveOrHeadlineChange(activeSceneIdx, {
                      moveId: e.target.value as TacticalMoveId,
                    })
                  }
                  className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#F3F3EE]"
                >
                  {TACTICAL_MOVE_LIST.map((m) => (
                    <option key={m.id} value={m.id}>
                      {isEn
                        ? `${MOVE_ENGLISH_META[m.id].name} — ${MOVE_ENGLISH_META[m.id].shortCue}`
                        : `${m.arabicName} — ${m.shortCue}`}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#9CA3AF]">
                  {isEn
                    ? 'النص العلوي الإنجليزي الآمن (🇬🇧 LTR Safe Zone)'
                    : 'النص العلوي الآمن (🇸🇦 Reels Safe Zone)'}
                </span>
                <input
                  type="text"
                  dir={isEn ? 'ltr' : 'rtl'}
                  value={isEn ? activeScene.onScreenTextEn || '' : activeScene.onScreenText}
                  onChange={(e) =>
                    handleSceneMoveOrHeadlineChange(
                      activeSceneIdx,
                      isEn
                        ? { onScreenTextEn: e.target.value }
                        : { onScreenText: e.target.value }
                    )
                  }
                  className={`w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#F5B700] font-bold ${
                    isEn ? 'text-left' : ''
                  }`}
                />
              </label>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-[#9CA3AF]">
                إضافة سهم تكتيكي ذهبي مخصص على المشهد:
              </span>
              <button
                type="button"
                onClick={() => handleNudgeCustomArrow(activeSceneIdx, !activeScene.customArrow)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                  activeScene.customArrow
                    ? 'bg-[#26200D] border-[#F5B700] text-[#F5B700]'
                    : 'bg-[#171C24] border-[#272F3C] text-[#D1D5DB]'
                }`}
              >
                {activeScene.customArrow ? 'إزالة السهم الإضافي' : '+ إضافة سهم تمرير مخصص'}
              </button>
            </div>
          </section>
        )}

        {/* 3. Dual Audio & Word-Proportional Auto-Sync Engine (Independent AR / EN Tracks) */}
        <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-extrabold text-[#F3F3EE]">
              {isEn
                ? 'محرك الصوت والمزامنة — المسار الإنجليزي (🇬🇧 EN Track)'
                : 'محرك الصوت والمزامنة — المسار العربي (🇸🇦 AR Track)'}
            </h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              {isEn
                ? 'مسار صوتي إنجليزي مستقل على نفس حركة الـ 3D: توليد فوري بصوت Orus (BYOK) أو رفع MP3/WAV إنجليزي ومزامنة المشاهد تلقائياً.'
                : 'خيار 1: توليد بصوت Orus عبر مفتاحك (BYOK) أو الخادم · خيار 2 (مضمون للأبد أوفلاين): رفع MP3/WAV ومطابقة المشاهد بنسبة الكلمات.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={!production || isGeneratingVoice}
              onClick={handleGenerateOrusVoice}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1A2431] border border-[#2B3B4F] hover:border-[#F5B700] text-xs font-bold text-[#F3F3EE] disabled:opacity-50"
            >
              <Mic className="w-4 h-4 text-[#F5B700]" />
              {isGeneratingVoice
                ? 'جاري توليد الصوت...'
                : isEn
                  ? `توليد الصوت الإنجليزي بـ ${settings.preferredTtsVoice} (🇬🇧 EN)`
                  : `توليد الصوت العربي بـ ${settings.preferredTtsVoice} (🇸🇦 AR)`}
            </button>

            <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F3622] border border-[#1E6B43] hover:bg-[#14472D] text-xs font-bold text-[#E6F4EC] cursor-pointer">
              <Upload className="w-4 h-4 text-[#4ADE80]" />
              {isEn
                ? 'رفع صوت إنجليزي (MP3 / WAV) + مزامنة'
                : 'رفع صوت عربي (MP3 / WAV) + مزامنة تلقائية'}
              <input
                type="file"
                accept="audio/mpeg,audio/wav,audio/mp4,audio/*"
                onChange={handleUploadAudio}
                className="sr-only"
              />
            </label>
          </div>

          {audioStatus && (
            <p className="text-xs text-[#F5B700] bg-[#1D180A] border border-[#3E3213] rounded-lg px-3 py-2">
              {audioStatus}
            </p>
          )}

          {/* Waveform + Scene Timing Sliders */}
          {production && (
            <div className="space-y-3 pt-2 border-t border-[#1D222B]">
              <div className="h-14 bg-[#0B0D10] border border-[#1E242E] rounded-lg px-2 py-2 flex items-end gap-[2px] relative overflow-hidden">
                {(waveformPeaks.length > 0
                  ? waveformPeaks
                  : Array.from({ length: 72 }, (_, i) => 0.18 + Math.abs(Math.sin(i * 0.45)) * 0.52)
                ).map((pk, idx) => (
                  <div
                    key={idx}
                    className="flex-1 rounded-t bg-[#2B3B4F]"
                    style={{ height: `${Math.max(12, Math.round(pk * 100))}%` }}
                  />
                ))}
                {/* Playhead line */}
                <div
                  className="absolute top-0 bottom-0 w-[2px] bg-[#F5B700] pointer-events-none"
                  style={{ left: `${Math.min(100, (currentTime / Math.max(0.1, totalDuration)) * 100)}%` }}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {production.scenes.map((sc, idx) => {
                  const scStart = idx === 0 ? 0 : beatEnds[idx - 1] ?? sc.startSec;
                  const scEnd = beatEnds[idx] ?? sc.endSec;
                  return (
                    <label
                      key={sc.id}
                      className="flex items-center justify-between gap-2 bg-[#0D1015] border border-[#1E242E] rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      <span className="text-[#9CA3AF] truncate">نهاية م{idx + 1}</span>
                      <input
                        type="number"
                        step={0.1}
                        min={scStart + 0.8}
                        max={totalDuration}
                        disabled={idx === production.scenes.length - 1}
                        value={scEnd}
                        onChange={(e) => handleAdjustSceneBoundary(idx, Number(e.target.value))}
                        className="w-16 bg-[#11151B] border border-[#242B36] rounded px-1.5 py-0.5 text-left font-mono-tabular text-[#F3F3EE] disabled:opacity-50"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
