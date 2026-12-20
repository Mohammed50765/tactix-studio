import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  ImagePlus,
  Mic,
  MousePointerClick,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Square,
  Trash2,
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
  analyzeSpeechPausesAndWaveform,
  BeatEndsTuple,
  computeScriptSplitRatios,
  extractWaveformPeaks,
  resolveSceneWindow,
} from '../../maydan6v6/beats';
import { project3D, unprojectToTurf } from '../../maydan6v6/camera3d';
import { exportMaydanMp4, isWebCodecsMp4Supported } from '../../maydan6v6/mp4Exporter';
import { Maydan3DPitchCanvas } from '../../maydan6v6/Maydan3DPitchCanvas';
import {
  CANVAS_H,
  CANVAS_W,
  preloadMatchCutImage,
  renderMaydanFrame,
} from '../../maydan6v6/renderer';
import { resampleFloat32ToRate } from '../../maydan6v6/ttsClient';
import { AIProviderAdapter } from '../aiProvider';
import { ensureBilingualProduction, MOVE_ENGLISH_META } from '../bilingualEngine';
import {
  analyzeHookRetentionGate,
  analyzeScriptForAiVoiceAndPacing,
  autoFixHookGateProduction,
  autoSharpenOpeningHook,
  HookGateIssueId,
  sanitizeArabicScriptForAiVoice,
  trimDeadAirFromAudioBuffer,
} from '../hookGate';
import { decodeSafeDataUrlImage } from '../playerImageCache';
import { buildFactoryTacticalSfxCues } from '../playerReelEngine';
import { generateDirectorStoryboard } from '../scriptDirectorEngine';
import {
  computeWordProportionalSceneBeats,
  evaluateFactoryReelFrame,
  parseArabicScriptToStoryboard,
  TACTICAL_MOVE_LIST,
} from '../tacticalMoves';
import {
  BrandPack,
  EndingMode,
  ExportAspectRatio,
  FactorySettings,
  IdeaRecord,
  PacingMode,
  PitchFormat,
  PlayerAssetRecord,
  ProductionPackage18,
  ReelLanguage,
  SceneKeyframePlan,
  TacticalMoveId,
} from '../types';
import {
  CAMERA_FRAMING_PRESETS,
  CAMERA_FOCUS_MAX,
  CAMERA_FOCUS_MIN,
  getSceneCameraFramingPresetId,
  getSceneCameraDefaults,
  normalizeSceneCameraPitch,
  normalizeSceneCameraRoll,
  normalizeSceneCameraYaw,
  normalizeSceneCameraZoom,
  normalizeSceneCameraFocus,
} from '../sceneDirectorControls';
import { BilingualToggle } from './BilingualToggle';

const TACTICAL_POSITION_NUMBER_OPTIONS: Array<{ value: string; labelAr: string; labelEn: string }> = [
  { value: '', labelAr: 'بدون رقم', labelEn: 'No number (Blank)' },
  { value: '1', labelAr: '1 (حارس)', labelEn: '1 (Goalkeeper)' },
  { value: '2', labelAr: '2 (ظهير أيمن)', labelEn: '2 (Right Back)' },
  { value: '3', labelAr: '3 (ظهير أيسر)', labelEn: '3 (Left Back)' },
  { value: '4', labelAr: '4 (قلب دفاع)', labelEn: '4 (Center Back)' },
  { value: '5', labelAr: '5 (مدافع)', labelEn: '5 (Defender)' },
  { value: '6', labelAr: '6 (ارتكاز)', labelEn: '6 (Holding Mid)' },
  { value: '7', labelAr: '7 (جناح أيمن)', labelEn: '7 (Right Wing)' },
  { value: '8', labelAr: '8 (وسط)', labelEn: '8 (Central Mid)' },
  { value: '9', labelAr: '9 (مهاجم)', labelEn: '9 (Striker)' },
  { value: '10', labelAr: '10 (صانع ألعاب)', labelEn: '10 (Playmaker)' },
  { value: '11', labelAr: '11 (جناح أيسر)', labelEn: '11 (Left Wing)' },
];

interface FactoryRendererViewProps {
  idea: IdeaRecord | null;
  settings: FactorySettings;
  aiAdapter: AIProviderAdapter;
  reelLanguage: ReelLanguage;
  playerAssets: Record<string, PlayerAssetRecord>;
  activeBrandPack?: BrandPack | null;
  pendingDirectorScript?: { script: string; titleHint?: string; pitchFormat?: PitchFormat } | null;
  onClearPendingDirectorScript?: () => void;
  onChangeReelLanguage: (lang: ReelLanguage) => void;
  onUpdateSettings: (patch: Partial<FactorySettings>) => void;
  onSaveProduction: (ideaId: string, production: ProductionPackage18) => void;
  onCreateFromRawScript: (script: string, pitchFormat: PitchFormat) => void;
  onCreateProductionFromDirector?: (
    pkg: ProductionPackage18,
    pitchFormat: PitchFormat,
    titleHint?: string
  ) => Promise<void> | void;
  autoPlayTrigger?: number;
}

export const FactoryRendererView: React.FC<FactoryRendererViewProps> = ({
  idea,
  settings,
  aiAdapter,
  reelLanguage,
  playerAssets,
  activeBrandPack = null,
  pendingDirectorScript = null,
  onClearPendingDirectorScript,
  onChangeReelLanguage,
  onUpdateSettings,
  onSaveProduction,
  onCreateFromRawScript,
  onCreateProductionFromDirector,
  autoPlayTrigger = 0,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const playStartWallRef = useRef<number>(0);
  const playStartTimeRef = useRef<number>(0);
  const lastSfxTimeRef = useRef<number>(-0.01);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sfxGainRef = useRef<GainNode | null>(null);
  const activeVoiceSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const [pitchFormat, setPitchFormat] = useState<PitchFormat>(idea?.pitchFormat ?? '7v7');
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [sfxVolume, setSfxVolume] = useState(0.24);
  const tacticalSfxEnabled = settings.tacticalSfxEnabled !== false;
  const [decodedPlayerImages, setDecodedPlayerImages] = useState<
    Record<string, HTMLImageElement | null>
  >({});
  const [decodedMatchCutImg, setDecodedMatchCutImg] = useState<HTMLImageElement | null>(null);

  const [voiceBuffersByLang, setVoiceBuffersByLang] = useState<
    Record<ReelLanguage, AudioBuffer | null>
  >({ ar: null, en: null });
  const [waveformByLang, setWaveformByLang] = useState<Record<ReelLanguage, number[]>>({
    ar: [],
    en: [],
  });
  const [audioStatus, setAudioStatus] = useState<string | null>(null);
  const [hookFixNotice, setHookFixNotice] = useState<string | null>(null);
  const [isGeneratingVoice, setIsGeneratingVoice] = useState(false);

  const [exportAspect, setExportAspect] = useState<ExportAspectRatio>('9:16');
  const [exportPct, setExportPct] = useState<number | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // One-Script-to-Board Director State
  const [directorScript, setDirectorScript] = useState('');
  const [directorTitleHint, setDirectorTitleHint] = useState('');
  const [pacingMode, setPacingMode] = useState<PacingMode>(settings.pacingMode ?? 'fast_shock');
  const [endingMode, setEndingMode] = useState<EndingMode>(settings.endingMode ?? 'save_share');
  const [preferProEngine, setPreferProEngine] = useState(true);
  const [isDirecting, setIsDirecting] = useState(false);
  const [directorStatus, setDirectorStatus] = useState<string | null>(null);
  const [isRecordingMic, setIsRecordingMic] = useState(false);

  // Interactive Canvas Drag / Ball Target / Piece Number Selection State
  const [draggingTokenId, setDraggingTokenId] = useState<string | null>(null);
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [ballTargetPickMode, setBallTargetPickMode] = useState(false);

  const isEn = reelLanguage === 'en';
  const voiceBuffer = voiceBuffersByLang[reelLanguage];
  const waveformPeaks = waveformByLang[reelLanguage];
  const canvasW = exportAspect === '16:9' ? 1920 : CANVAS_W;
  const canvasH = exportAspect === '16:9' ? 1080 : CANVAS_H;

  useEffect(() => {
    if (pendingDirectorScript?.script) {
      setDirectorScript(pendingDirectorScript.script);
      setDirectorTitleHint(pendingDirectorScript.titleHint ?? '');
      if (pendingDirectorScript.pitchFormat) {
        setPitchFormat(pendingDirectorScript.pitchFormat);
      }
      onClearPendingDirectorScript?.();
    }
  }, [pendingDirectorScript, onClearPendingDirectorScript]);

  useEffect(() => {
    if (idea?.pitchFormat) {
      setPitchFormat(idea.pitchFormat);
    }
    setVoiceBuffersByLang({ ar: null, en: null });
    setWaveformByLang({ ar: [], en: [] });
  }, [idea?.id, idea?.pitchFormat]);

  const lastAutoPlayRef = useRef<number>(0);
  useEffect(() => {
    if (autoPlayTrigger > 0 && autoPlayTrigger !== lastAutoPlayRef.current && idea?.id) {
      lastAutoPlayRef.current = autoPlayTrigger;
      playStartTimeRef.current = 0;
      lastSfxTimeRef.current = -0.01;
      setCurrentTime(0);
      setIsPlaying(true);
    }
  }, [autoPlayTrigger, idea?.id]);

  const production = useMemo(() => {
    if (!idea?.production) return null;
    return ensureBilingualProduction(idea, idea.production);
  }, [idea]);

  // Decode optional match-cut freeze photo
  useEffect(() => {
    let cancelled = false;
    const url = production?.matchCut?.imageDataUrl;
    if (!url) {
      setDecodedMatchCutImg(null);
      return;
    }
    void preloadMatchCutImage(url).then((img) => {
      if (!cancelled) setDecodedMatchCutImg(img);
    });
    return () => {
      cancelled = true;
    };
  }, [production?.matchCut?.imageDataUrl]);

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

  const hookGate = useMemo(
    () =>
      production
        ? analyzeHookRetentionGate(production, { language: reelLanguage, voiceBuffer })
        : null,
    [production, reelLanguage, voiceBuffer]
  );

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
            selectedHook: 'Stop standing flat in midfield.',
            hookCandidates: [],
            fullVoiceoverScript: 'Stop standing flat in midfield.',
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
        return evaluateFactoryReelFrame({
          timeSec: t,
          production: dummyPkg,
          pitchFormat,
          pitchTheme: settings.pitchVisualStyle,
          tokenGeometry: settings.tokenGeometry,
          showSubtitles,
          language: reelLanguage,
          brandPack: activeBrandPack,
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
        brandPack: activeBrandPack,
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
      activeBrandPack,
    ]
  );

  const previewFrame = useMemo(() => evaluateFrameAt(currentTime), [currentTime, evaluateFrameAt]);

  const previewRenderOptions = useMemo(
    () => ({
      showSubtitles,
      playerImages: decodedPlayerImages,
      playerAssetsMeta,
      matchCutImage: decodedMatchCutImg,
    }),
    [showSubtitles, decodedPlayerImages, playerAssetsMeta, decodedMatchCutImg]
  );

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

  useEffect(() => {
    if (!isPlaying) return;

    playStartWallRef.current = performance.now();
    playStartTimeRef.current = currentTime >= totalDuration - 0.05 ? 0 : currentTime;
    lastSfxTimeRef.current = playStartTimeRef.current - 0.01;

    const needsAudio =
      Boolean(voiceBuffer) || (tacticalSfxEnabled && sfxVolume > 0 && tacticalSfxCues.length > 0);
    if (needsAudio) {
      try {
        const ctx = audioCtxRef.current ?? new AudioContext();
        audioCtxRef.current = ctx;
        if (ctx.state === 'suspended') void ctx.resume();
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
        // Ignore AudioContext block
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

  const applyVoiceBufferAndSync = useCallback(
    (buf: AudioBuffer, statusMsg: string) => {
      setVoiceBuffersByLang((prev) => ({ ...prev, [reelLanguage]: buf }));
      const mono = buf.getChannelData(0);

      if (idea && production && production.scenes.length > 0) {
        const linesForSync = production.scenes.map((s) =>
          isEn && s.voiceLineEn ? s.voiceLineEn : s.voiceLine
        );
        const splitRatios = computeScriptSplitRatios(linesForSync);
        const aligned =
          splitRatios.length > 0
            ? analyzeSpeechPausesAndWaveform(mono, buf.sampleRate, 96, splitRatios)
            : null;
        setWaveformByLang((prev) => ({
          ...prev,
          [reelLanguage]: aligned?.waveformPeaks ?? extractWaveformPeaks(mono, 96),
        }));
        const syncedEnds =
          aligned && aligned.beatEnds.length === production.scenes.length
            ? aligned.beatEnds
            : computeWordProportionalSceneBeats(linesForSync, buf.duration);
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
      } else {
        setWaveformByLang((prev) => ({
          ...prev,
          [reelLanguage]: extractWaveformPeaks(mono, 96),
        }));
      }
      setAudioStatus(statusMsg);
    },
    [idea, production, reelLanguage, isEn, onSaveProduction]
  );

  // Dual-Engine One-Script-to-Board Director
  const handleRunOneScriptDirector = async (audioPayload?: { base64: string; mimeType: string }) => {
    if (!directorScript.trim() && !audioPayload) return;
    stopPlayback();
    setIsDirecting(true);
    setDirectorStatus(null);
    try {
      const res = await generateDirectorStoryboard({
        rawScript: directorScript.trim(),
        pitchFormat,
        pacingMode,
        endingMode,
        targetLang: reelLanguage,
        preferProEngine,
        audioBase64: audioPayload?.base64,
        mimeType: audioPayload?.mimeType,
        titleHint: directorTitleHint.trim() || undefined,
      });

      onUpdateSettings({ pacingMode, endingMode });

      if (onCreateProductionFromDirector) {
        await onCreateProductionFromDirector(
          res.production,
          pitchFormat,
          directorTitleHint.trim() || res.production.title
        );
      } else {
        onCreateFromRawScript(res.production.fullVoiceoverScript, pitchFormat);
      }

      setCurrentTime(0);
      setDirectorStatus(
        res.engineUsed === 'gemini-pro'
          ? `تم الإخراج عبر المخرج الذكي Pro (${res.modelUsed ?? 'gemini'}) في ${res.production.scenes.length} مشاهد (AR + EN جاهز).`
          : res.fallbackNotice ||
              `تم الإخراج عبر المحلل المحلي الذكي في ${res.production.scenes.length} مشاهد بدون انترنت.`
      );
    } finally {
      setIsDirecting(false);
    }
  };

  // Browser Mic Recording -> AudioBuffer + Silence Trim + optional Pro Transcription
  const handleToggleMicRecording = async () => {
    if (isRecordingMic && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecordingMic(false);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setAudioStatus('الميكروفون غير متاح في هذا المتصفح.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordedChunksRef.current = [];
      const rec = new MediaRecorder(stream);
      mediaRecorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        void (async () => {
          const blob = new Blob(recordedChunksRef.current, { type: rec.mimeType || 'audio/webm' });
          const arr = await blob.arrayBuffer();
          const ctx = audioCtxRef.current ?? new AudioContext();
          audioCtxRef.current = ctx;
          try {
            const decoded = await ctx.decodeAudioData(arr.slice(0));
            const trimmed = trimDeadAirFromAudioBuffer(ctx, decoded, 0.35);
            applyVoiceBufferAndSync(
              trimmed.buffer,
              `تم تسجيل صوتك وقص ${trimmed.trimmedSec.toFixed(2)}ث صمت تلقائياً (${trimmed.buffer.duration.toFixed(1)}ث).`
            );
          } catch {
            setAudioStatus('تم التسجيل لكن تعذر فك تشفير الصوت في المتصفح.');
          }
          if (!directorScript.trim() && preferProEngine) {
            const bytes = new Uint8Array(arr);
            let bin = '';
            for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
            await handleRunOneScriptDirector({
              base64: btoa(bin),
              mimeType: rec.mimeType || 'audio/webm',
            });
          }
        })();
      };
      rec.start();
      setIsRecordingMic(true);
      setAudioStatus('جاري التسجيل... اضغط إيقاف عند الانتهاء.');
    } catch {
      setAudioStatus('يرجى السماح بصلاحية الميكروفون للتسجيل.');
    }
  };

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
      const rawBuf = ctx.createBuffer(1, resampled48k.length, 48000);
      rawBuf.copyToChannel(new Float32Array(resampled48k), 0);
      const trimmed = trimDeadAirFromAudioBuffer(ctx, rawBuf, 0.24, 0.08);

      applyVoiceBufferAndSync(
        trimmed.buffer,
        isEn
          ? `Generated EN voice (${res.voiceName} · ${trimmed.buffer.duration.toFixed(1)}s, trimmed ${trimmed.trimmedSec}s dead-air & pause-synced).`
          : `تم توليد الصوت (${res.voiceName} · ${trimmed.buffer.duration.toFixed(1)}ث) وقص ${trimmed.trimmedSec}ث صمت ومزامنة كل مشهد مع وقفات الكلام.`
      );
    } catch (err) {
      setAudioStatus(err instanceof Error ? err.message : 'تعذر توليد الصوت.');
    } finally {
      setIsGeneratingVoice(false);
    }
  };

  const handleUploadAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAudioStatus(null);
    try {
      const arr = await file.arrayBuffer();
      const ctx = audioCtxRef.current ?? new AudioContext();
      audioCtxRef.current = ctx;
      const decoded = await ctx.decodeAudioData(arr.slice(0));
      applyVoiceBufferAndSync(
        decoded,
        isEn
          ? `Uploaded EN track «${file.name}» (${decoded.duration.toFixed(1)}s) — auto-synced.`
          : `تم رفع «${file.name}» (${decoded.duration.toFixed(1)}ث) ومزامنة المشاهد.`
      );
    } catch {
      setAudioStatus('تعذر قراءة الملف الصوتي. يرجى رفع MP3 أو WAV سليم.');
    } finally {
      e.target.value = '';
    }
  };

  const handleTrimSilenceNow = () => {
    if (!voiceBuffer) return;
    const ctx = audioCtxRef.current ?? new AudioContext();
    audioCtxRef.current = ctx;
    const res = trimDeadAirFromAudioBuffer(ctx, voiceBuffer, 0.24, 0.08);
    applyVoiceBufferAndSync(
      res.buffer,
      res.trimmedSec > 0
        ? `تم قص ${res.trimmedSec.toFixed(2)}ث صمت (>0.24ث) ومزامنة الوقفات — المدة الجديدة ${res.buffer.duration.toFixed(1)}ث.`
        : 'المسار الصوتي مشدود بالفعل بدون فجوات صمت طويلة.'
    );
  };

  const handleAutoFixHookGate = (onlyIssueId?: HookGateIssueId) => {
    if (!idea || !production) return;
    let workingProd = production;
    const notesAr: string[] = [];
    const notesEn: string[] = [];

    // 1. If fixing dead-air (or fixing all while audio has dead-air risk), trim audio first
    const shouldTrimAudio =
      Boolean(voiceBuffer) &&
      (onlyIssueId === 'dead-air' || (!onlyIssueId && Boolean(hookGate?.hasDeadAirRisk)));

    if (shouldTrimAudio && voiceBuffer) {
      const ctx = audioCtxRef.current ?? new AudioContext();
      audioCtxRef.current = ctx;
      const trimmed = trimDeadAirFromAudioBuffer(ctx, voiceBuffer, 0.24, 0.08);
      setVoiceBuffersByLang((prev) => ({ ...prev, [reelLanguage]: trimmed.buffer }));
      const mono = trimmed.buffer.getChannelData(0);
      const linesForSync = workingProd.scenes.map((s) =>
        isEn && s.voiceLineEn ? s.voiceLineEn : s.voiceLine
      );
      const splitRatios = computeScriptSplitRatios(linesForSync);
      const aligned =
        splitRatios.length > 0
          ? analyzeSpeechPausesAndWaveform(mono, trimmed.buffer.sampleRate, 96, splitRatios)
          : null;
      setWaveformByLang((prev) => ({
        ...prev,
        [reelLanguage]: aligned?.waveformPeaks ?? extractWaveformPeaks(mono, 96),
      }));
      const syncedEnds =
        aligned && aligned.beatEnds.length === workingProd.scenes.length
          ? aligned.beatEnds
          : computeWordProportionalSceneBeats(linesForSync, trimmed.buffer.duration);
      workingProd = {
        ...workingProd,
        scenes: workingProd.scenes.map((s, idx) =>
          isEn
            ? { ...s, endSecEn: syncedEnds[idx]! }
            : {
                ...s,
                startSec: idx === 0 ? 0 : syncedEnds[idx - 1]!,
                endSec: syncedEnds[idx]!,
              }
        ),
        totalDurationSec: isEn
          ? workingProd.totalDurationSec
          : Number(trimmed.buffer.duration.toFixed(2)),
      };
      if (trimmed.trimmedSec > 0) {
        notesAr.push(`قص ${trimmed.trimmedSec.toFixed(2)}ث صمت`);
        notesEn.push(`trimmed ${trimmed.trimmedSec.toFixed(2)}s dead-air`);
      }
    }

    // 2. Fix all visual/script/pacing warnings (word count, cliché, slow Beat 1, static long scenes)
    if (onlyIssueId !== 'dead-air') {
      const fixed = autoFixHookGateProduction(workingProd, {
        language: reelLanguage,
        onlyIssueId,
      });
      workingProd = fixed.production;
      notesAr.push(...fixed.fixedLabelsAr);
      notesEn.push(...fixed.fixedLabelsEn);
    } else if (onlyIssueId === 'dead-air') {
      // If dead-air trim still leaves a long beat, keep scenes saved cleanly
      workingProd = { ...workingProd, updatedAt: Date.now() };
    }

    onSaveProduction(idea.id, workingProd);
    const summary = isEn
      ? notesEn.length > 0
        ? `Fixed: ${notesEn.join(' · ')}`
        : 'All checks are already optimal.'
      : notesAr.length > 0
        ? `تم الإصلاح: ${notesAr.join(' · ')}`
        : 'جميع نقاط الفحص مثالية بالفعل.';
    setHookFixNotice(summary);
  };

  const handleAutoSharpenHook = () => {
    handleAutoFixHookGate();
  };

  const handleUploadMatchCut = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !idea || !production) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const beat0Dur = Math.min(2.6, Math.max(1.5, production.scenes[0]?.endSec ?? 2.0));
        onSaveProduction(idea.id, {
          ...production,
          matchCut: {
            imageDataUrl: reader.result,
            durationSec: beat0Dur,
            badgeTextAr: 'لقطة حقيقية ← 3D',
            badgeTextEn: 'MATCH CUT → 3D',
          },
          updatedAt: Date.now(),
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleClearMatchCut = () => {
    if (!idea || !production) return;
    onSaveProduction(idea.id, { ...production, matchCut: null, updatedAt: Date.now() });
  };

  const handleUpdateActiveScene = (patch: Partial<SceneKeyframePlan>) => {
    if (!idea || !production) return;
    const nextScenes = production.scenes.map((s, i) =>
      i === activeSceneIdx ? { ...s, ...patch } : s
    );
    onSaveProduction(idea.id, { ...production, scenes: nextScenes, updatedAt: Date.now() });
  };

  const handleAdjustSceneBoundary = (sceneIdx: number, newEndSec: number) => {
    if (!idea || !production) return;
    const prevStart = sceneIdx === 0 ? 0 : beatEnds[sceneIdx - 1]!;
    const nextEnd =
      sceneIdx < production.scenes.length - 1 ? beatEnds[sceneIdx + 1]! - 0.6 : totalDuration;
    const clamped = Number(Math.max(prevStart + 0.6, Math.min(nextEnd, newEndSec)).toFixed(1));
    const nextScenes = production.scenes.map((s, i) => {
      if (isEn) return i === sceneIdx ? { ...s, endSecEn: clamped } : s;
      if (i === sceneIdx) return { ...s, endSec: clamped };
      if (i === sceneIdx + 1) return { ...s, startSec: clamped };
      return s;
    });
    onSaveProduction(idea.id, { ...production, scenes: nextScenes, updatedAt: Date.now() });
  };

  // Interactive 3D Canvas Pointer Hit-Testing & Token Dragging + Ball Target Click
  const getCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const sx = ((e.clientX - rect.left) / rect.width) * canvasW;
    const sy = ((e.clientY - rect.top) / rect.height) * canvasH;
    return { sx, sy };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!idea || !production || !activeScene) return;
    stopPlayback();
    const pt = getCanvasCoords(e);
    if (!pt) return;

    const vp = { width: canvasW, height: canvasH };
    if (ballTargetPickMode) {
      const turf = unprojectToTurf(pt.sx, pt.sy, previewFrame.camera, vp, 0);
      handleUpdateActiveScene({
        ballTarget: {
          fromX: previewFrame.ball.x,
          fromY: previewFrame.ball.y,
          toX: turf.x,
          toY: turf.y,
          loftZ: 0.022,
        },
      });
      setBallTargetPickMode(false);
      return;
    }

    // Find nearest token projected onto screen (gold or opponent) for selection; gold tokens can also be dragged
    let nearestToken: { id: string; team: 'gold' | 'opponent' } | null = null;
    let bestDist = 56 * (canvasW / 1080);
    for (const tok of previewFrame.tokens) {
      const proj = project3D(tok.x, tok.y, 0.015, previewFrame.camera, vp);
      const d = Math.hypot(proj.sx - pt.sx, proj.sy - pt.sy);
      if (d < bestDist) {
        bestDist = d;
        nearestToken = { id: tok.id, team: tok.team };
      }
    }

    if (nearestToken) {
      setSelectedTokenId(nearestToken.id);
      if (nearestToken.team === 'gold') {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDraggingTokenId(nearestToken.id);
      }
    }
  };

  const handleAssignTokenNumber = (tokenId: string, nextNumber: string, applyAllScenes = false) => {
    if (!idea || !production || !activeScene) return;
    const patchScene = (sc: SceneKeyframePlan): SceneKeyframePlan => {
      const existing = sc.tokenOverrides ?? [];
      const nextOverrides = existing.some((o) => o.id === tokenId)
        ? existing.map((o) => (o.id === tokenId ? { ...o, label: nextNumber } : o))
        : [...existing, { id: tokenId, label: nextNumber }];
      return { ...sc, tokenOverrides: nextOverrides };
    };
    const nextScenes = production.scenes.map((sc, i) =>
      applyAllScenes || i === activeSceneIdx ? patchScene(sc) : sc
    );
    onSaveProduction(idea.id, { ...production, scenes: nextScenes, updatedAt: Date.now() });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingTokenId || !idea || !production || !activeScene) return;
    const pt = getCanvasCoords(e);
    if (!pt) return;
    const turf = unprojectToTurf(
      pt.sx,
      pt.sy,
      previewFrame.camera,
      { width: canvasW, height: canvasH },
      0.015
    );

    const existing = activeScene.tokenOverrides ?? [];
    const nextOverrides = existing.some((o) => o.id === draggingTokenId)
      ? existing.map((o) => (o.id === draggingTokenId ? { ...o, x: turf.x, y: turf.y } : o))
      : [...existing, { id: draggingTokenId, x: turf.x, y: turf.y }];

    handleUpdateActiveScene({ tokenOverrides: nextOverrides });
  };

  const handleCanvasPointerUp = () => {
    setDraggingTokenId(null);
  };

  const handleExportPeakThumbnail = () => {
    const offscreen = document.createElement('canvas');
    offscreen.width = canvasW;
    offscreen.height = canvasH;
    const ctx = offscreen.getContext('2d', { alpha: false });
    if (!ctx) return;
    renderMaydanFrame(ctx, previewFrame, {
      showSubtitles,
      width: canvasW,
      height: canvasH,
      playerImages: decodedPlayerImages,
      playerAssetsMeta,
      matchCutImage: decodedMatchCutImg,
    });
    offscreen.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `maydan-cover-${reelLanguage}-${exportAspect.replace(':', 'x')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }, 'image/png');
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
      if (production?.matchCut?.imageDataUrl) {
        await preloadMatchCutImage(production.matchCut.imageDataUrl);
      }
      const res = await exportMaydanMp4({
        beatEnds,
        subtitleLines: production
          ? production.scenes.map((s) => (isEn && s.voiceLineEn ? s.voiceLineEn : s.voiceLine))
          : [],
        showSubtitles,
        sfxVolume: tacticalSfxEnabled ? sfxVolume : 0,
        voiceBuffer,
        playbackRate: 1.0,
        canvasWidth: canvasW,
        canvasHeight: canvasH,
        filenameSlug: `maydan-director-${reelLanguage}-${pitchFormat}-${Date.now()}`,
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
    <div className="space-y-6">
      {/* TOP BAR: One-Script-to-Board Director (Single Paste or Mic -> AR + EN 3D Beats) */}
      <section className="bg-[#12161D] border border-white/[0.08] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#F4F5F7] flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#F5C518]" />
              {isEn
                ? 'One-Script Director (Script → Full Tactical Board AR + EN)'
                : 'المخرج الواحد (One-Script → لوحة تكتيكية كاملة AR + EN)'}
            </h1>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              {isEn
                ? 'Paste any script or record audio → builds beats, passes, cover shadows, and bilingual captions (Pro AI or 100% offline).'
                : 'الصق أي سكربت أو سجّل بصوتك ← يبني اللوحة والمشاهد السريعة والإنجليزية آلياً (يعمل بمحرك Pro الذكي أو محلياً للأبد).'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={isEn ? 'Director Engine' : 'محرك الإخراج'}
              value={preferProEngine ? 'pro' : 'offline'}
              onChange={(e) => setPreferProEngine(e.target.value === 'pro')}
              className="bg-[#090B0E] border border-white/10 rounded-lg ps-2.5 pe-7 py-1.5 text-xs text-[#F4F5F7]"
            >
              <option value="pro">
                {isEn ? 'Pro AI Engine (Auto Offline Fallback)' : 'محرك Pro الذكي (مع بديل محلي تلقائي)'}
              </option>
              <option value="offline">
                {isEn ? 'Local Deterministic Engine (100% Offline)' : 'المحلل المحلي الذكي 100% أوفلاين'}
              </option>
            </select>
            <BilingualToggle
              value={reelLanguage}
              onChange={(nextLang) => {
                stopPlayback();
                onChangeReelLanguage(nextLang);
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8 space-y-2.5">
            <input
              type="text"
              value={directorTitleHint}
              onChange={(e) => setDirectorTitleHint(e.target.value)}
              placeholder={
                isEn
                  ? 'Optional Reel title (e.g. Never receive with your back to goal)'
                  : 'عنوان اختياري للريل (مثلاً: غلط الاستلام بظهرك للمرمى)'
              }
              className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7] placeholder:text-[#64748B]"
            />
            <textarea
              rows={3}
              data-testid="one-script-input"
              value={directorScript}
              onChange={(e) => setDirectorScript(e.target.value)}
              placeholder={
                isEn
                  ? 'Paste your tactical script here... Each line converts into a timed scene with pass lanes, cover shadows, and subtitles.'
                  : 'الصق السكربت هنا دفعة واحدة (جمل سريعة أو نقاط)... كل جملة تتحول تلقائياً لمشهد مع زوايا التمرير، ظل التغطية، وترجمة إنجليزية احترافية.'
              }
              className="w-full bg-[#090B0E] border border-white/10 rounded-lg p-3 text-xs leading-relaxed text-[#F4F5F7] placeholder:text-[#64748B]"
            />
            {(() => {
              const pacing = analyzeScriptForAiVoiceAndPacing(directorScript, reelLanguage);
              const pacingColor =
                pacing.pacingStatus === 'ideal_30s'
                  ? 'text-[#34D399]'
                  : pacing.pacingStatus === 'too_long'
                    ? 'text-[#F87171]'
                    : 'text-[#F5C518]';
              return (
                <div
                  data-testid="ai-voice-ruler"
                  className="flex flex-wrap items-center justify-between gap-2 bg-[#090B0E] border border-white/[0.07] rounded-lg px-3 py-2 text-[11px]"
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[#94A3B8]">
                    <span className="font-mono-tabular font-bold text-[#F4F5F7]">
                      {pacing.wordCount} {isEn ? 'words' : 'كلمة'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={`font-bold ${pacingColor}`}>
                      {isEn ? pacing.pacingLabelEn : pacing.pacingLabelAr}
                    </span>
                    {!isEn && pacing.wordCount > 0 && pacing.isAiVoiceClean && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#34D399] font-semibold">
                          جاهز لصوت الذكاء الاصطناعي ✓
                        </span>
                      </>
                    )}
                    {!isEn && !pacing.isAiVoiceClean && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#FCA5A5]">
                          تعثّر محتمل للصوت الآلي: {pacing.stumbleTokens.slice(0, 4).join('، ')}
                        </span>
                      </>
                    )}
                  </div>

                  {!isEn && !pacing.isAiVoiceClean && (
                    <button
                      type="button"
                      data-testid="sanitize-ai-voice-btn"
                      onClick={() => setDirectorScript((prev) => sanitizeArabicScriptForAiVoice(prev))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F5C518]/15 hover:bg-[#F5C518]/25 border border-[#F5C518]/45 text-[#F5C518] text-[11px] font-extrabold whitespace-nowrap transition-colors"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>تنظيف النص لصوت الذكاء الاصطناعي</span>
                    </button>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="lg:col-span-4 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#94A3B8]">{isEn ? 'Pacing' : 'الإيقاع'}</span>
                <select
                  value={pacingMode}
                  onChange={(e) => setPacingMode(e.target.value as PacingMode)}
                  className="w-full bg-[#090B0E] border border-white/10 rounded-lg ps-2.5 pe-7 py-2 text-xs text-[#F4F5F7]"
                >
                  <option value="fast_shock">
                    {isEn ? 'Fast Hook (1.1–2s)' : 'صدمة سريعة (1.1–2ث)'}
                  </option>
                  <option value="luxury_calm">
                    {isEn ? 'Measured Calm (1.8–3s)' : 'فخامة هادئة (1.8–3ث)'}
                  </option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-[#94A3B8]">
                  {isEn ? 'Outro Strategy' : 'النهاية الخوارزمية'}
                </span>
                <select
                  value={endingMode}
                  onChange={(e) => setEndingMode(e.target.value as EndingMode)}
                  className="w-full bg-[#090B0E] border border-white/10 rounded-lg ps-2.5 pe-7 py-2 text-xs text-[#F4F5F7]"
                >
                  <option value="save_share">
                    {isEn ? 'Save & Share Rule' : 'قاعدة للحفظ والمشاركة'}
                  </option>
                  <option value="debate_5050">
                    {isEn ? '50/50 Comment Debate' : 'جدل تعليقات 50/50'}
                  </option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="one-script-generate-btn"
                disabled={isDirecting || !directorScript.trim()}
                onClick={() => void handleRunOneScriptDirector()}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#F5C518] hover:bg-[#FFD60A] disabled:opacity-50 text-[#090B0E] text-xs font-extrabold transition-colors"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {isDirecting
                  ? isEn
                    ? 'Directing...'
                    : 'جاري الإخراج...'
                  : isEn
                    ? 'Generate Board'
                    : 'توليد اللوحة الآن'}
              </button>

              <button
                type="button"
                onClick={() => void handleToggleMicRecording()}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-bold border transition-colors ${
                  isRecordingMic
                    ? 'bg-[#FF3B30] border-[#FF3B30] text-white'
                    : 'bg-[#090B0E] border-white/15 hover:border-[#F5C518] text-[#F4F5F7]'
                }`}
              >
                {isRecordingMic ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-[#F5C518]" />}
                {isRecordingMic
                  ? isEn
                    ? 'Stop Recording'
                    : 'إيقاف التسجيل'
                  : isEn
                    ? 'Record Voice'
                    : 'سجّل صوتك مباشرة'}
              </button>
            </div>

            {directorStatus && (
              <p className="text-[11px] text-[#34C759] bg-[#34C759]/10 border border-[#34C759]/25 rounded-lg px-2.5 py-1.5">
                {directorStatus}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* MAIN STUDIO SPLIT: Left 3D Interactive Stage + Hook Gate | Right Controls & Audio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left/Main 3D Interactive Stage (5 cols) */}
        <section className="xl:col-span-5 flex flex-col items-center gap-3.5 bg-[#12161D] border border-white/[0.08] rounded-xl p-4 sm:p-5">
          <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#F4F5F7]">
                {isEn ? 'Interactive 2.5D Tactical Board' : 'لوحة تكتيكية منظورية 2.5D'}
              </span>
              <div className="inline-flex bg-[#090B0E] border border-white/10 rounded-md p-0.5" dir="ltr">
                {(['9:16', '16:9'] as ExportAspectRatio[]).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => setExportAspect(ar)}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono-tabular font-bold ${
                      exportAspect === ar
                        ? 'bg-[#F5C518] text-[#090B0E]'
                        : 'text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    {ar}
                  </button>
                ))}
              </div>
            </div>
            <span dir="ltr" data-testid="renderer-canvas-dimensions" className="inline-block font-mono-tabular">
              {canvasW}×{canvasH} · {totalDuration.toFixed(1)}s
            </span>
          </div>

          <div
            className={`w-full rounded-xl overflow-hidden border border-white/15 bg-[#090B0E] ${
              exportAspect === '16:9' ? 'aspect-[16/9]' : 'max-w-[340px] aspect-[9/16]'
            }`}
          >
            <Maydan3DPitchCanvas
              ref={canvasRef}
              width={canvasW}
              height={canvasH}
              frame={previewFrame}
              renderOptions={previewRenderOptions}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
              data-testid="factory-3d-canvas"
              className={`w-full h-full block touch-none ${
                ballTargetPickMode
                  ? 'cursor-crosshair'
                  : draggingTokenId
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
              }`}
            />
          </div>

          <div className="w-full flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
            <span>
              {isEn
                ? 'Drag any gold disc on the pitch to adjust positions in this beat'
                : 'اسحب أي قرص ذهبي على الملعب لتحريكه في هذا المشهد'}
            </span>
            <button
              type="button"
              onClick={() => setBallTargetPickMode((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-bold border transition-colors ${
                ballTargetPickMode
                  ? 'bg-[#F5C518] text-[#090B0E] border-[#F5C518]'
                  : 'bg-[#090B0E] text-[#CBD5E1] border-white/10 hover:border-[#F5C518]/50'
              }`}
            >
              <MousePointerClick className="w-3 h-3" />
              {ballTargetPickMode
                ? isEn
                  ? 'Click ball target on pitch'
                  : 'اضغط هدف الكرة على الملعب'
                : isEn
                  ? 'Set Ball Target'
                  : 'تحديد هدف الكرة'}
            </button>
          </div>

          {/* Transport + Export Controls */}
          <div className="w-full space-y-2.5 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={
                  isPlaying
                    ? isEn
                      ? 'Pause preview'
                      : 'إيقاف المعاينة'
                    : isEn
                      ? 'Play preview'
                      : 'تشغيل المعاينة'
                }
                onClick={() => (isPlaying ? stopPlayback() : setIsPlaying(true))}
                className="w-9 h-9 rounded-lg bg-[#F5C518] hover:bg-[#FFD60A] text-[#090B0E] flex items-center justify-center shrink-0"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <button
                type="button"
                aria-label={isEn ? 'Back to start' : 'العودة للبداية'}
                onClick={() => {
                  stopPlayback();
                  setCurrentTime(0);
                }}
                className="w-9 h-9 rounded-lg bg-[#090B0E] border border-white/10 text-[#F4F5F7] flex items-center justify-center shrink-0"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <input
                type="range"
                aria-label={isEn ? 'Preview timeline scrubber' : 'شريط وقت المعاينة'}
                min={0}
                max={totalDuration}
                step={0.05}
                value={currentTime}
                onChange={(e) => {
                  stopPlayback();
                  setCurrentTime(Number(e.target.value));
                }}
                className="flex-1 accent-[#F5C518]"
              />
              <span dir="ltr" className="text-xs font-mono-tabular text-[#CBD5E1] whitespace-nowrap">
                {currentTime.toFixed(1)}s / {totalDuration.toFixed(1)}s
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={exportPct !== null}
                onClick={handleExportMp4}
                className="sm:col-span-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#F5C518] hover:bg-[#FFD60A] disabled:opacity-60 text-[#090B0E] text-xs sm:text-sm font-extrabold transition-colors"
              >
                <Download className="w-4 h-4" />
                {exportPct !== null
                  ? isEn
                    ? `Exporting MP4 (${exportPct}%)...`
                    : `جاري تصدير MP4 (${exportPct}%)...`
                  : isEn
                    ? `Export ${exportAspect} MP4 (EN)`
                    : `تصدير MP4 (${exportAspect} · ${reelLanguage.toUpperCase()})`}
              </button>
              <button
                type="button"
                onClick={handleExportPeakThumbnail}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#090B0E] border border-white/15 hover:border-[#F5C518] text-xs font-bold text-[#F4F5F7]"
              >
                <Camera className="w-3.5 h-3.5 text-[#F5C518]" />
                {isEn ? 'Cover PNG' : 'غلاف PNG'}
              </button>
            </div>

            {exportError && <p className="text-xs text-[#FF3B30] text-center">{exportError}</p>}
          </div>

          {/* 0-3s Hook Stress-Test Gate */}
          {hookGate && (
            <div
              data-testid="hook-stress-gate"
              className="w-full bg-[#090B0E] border border-white/10 rounded-xl p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs font-extrabold px-2 py-0.5 rounded font-mono-tabular ${
                      hookGate.passed
                        ? 'bg-[#34C759]/15 text-[#34C759]'
                        : 'bg-[#FF3B30]/15 text-[#FF3B30]'
                    }`}
                  >
                    {hookGate.score}/100
                  </span>
                  <span className="text-xs font-extrabold text-[#F4F5F7]">
                    {isEn ? '0–3s Retention Gate' : 'فحص احتباس أول 3 ثوانٍ'}
                  </span>
                </div>
                {hookGate.issues.some((i) => i.severity !== 'pass') ? (
                  <button
                    type="button"
                    data-testid="fix-all-hook-gate-btn"
                    onClick={() => handleAutoFixHookGate()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F5C518] hover:bg-[#FFD60A] text-[#090B0E] text-[11px] font-black transition-colors cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Fix All Automatically' : 'إصلاح الكل تلقائياً'}</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#34C759]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Hook gate passed' : 'اجتاز فحص الافتتاحية'}</span>
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                {hookGate.issues.map((issue) => (
                  <div
                    key={issue.id}
                    className="flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="flex items-start gap-1.5 min-w-0">
                      {issue.severity === 'pass' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#34C759] shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle
                          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                            issue.severity === 'error' ? 'text-[#FF3B30]' : 'text-[#F5C518]'
                          }`}
                        />
                      )}
                      <span className="text-[#CBD5E1]">
                        {isEn ? issue.labelEn : issue.labelAr}
                      </span>
                    </div>
                    {issue.severity !== 'pass' && (
                      <button
                        type="button"
                        onClick={() => handleAutoFixHookGate(issue.id as HookGateIssueId)}
                        className="shrink-0 px-2 py-0.5 rounded bg-[#F5C518]/15 hover:bg-[#F5C518]/25 border border-[#F5C518]/35 text-[#F5C518] text-[10px] font-extrabold transition-colors cursor-pointer"
                      >
                        {isEn ? 'Fix' : 'إصلاح'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {hookFixNotice && (
                <div className="text-[11px] font-bold text-[#34C759] bg-[#34C759]/10 border border-[#34C759]/25 rounded-lg px-2.5 py-1.5">
                  {hookFixNotice}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right Control Studio (7 cols) */}
        <div className="xl:col-span-7 space-y-5">
          {/* 1. Pitch Format, Style, Match-Cut Bridge & SFX */}
          <section className="bg-[#12161D] border border-white/[0.08] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-[#F4F5F7]">
                  {isEn
                    ? 'Pitch Settings & Real-Shot Match-Cut'
                    : 'إعدادات الملعب والربط بلقطة حقيقية (Match-Cut)'}
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  {isEn
                    ? 'High-contrast 60-30-10 Obsidian & Gold · optional transition from match photo to 3D tactical analysis'
                    : 'أوبسيديان 60-30-10 فائق التباين · انتقال اختياري من صورة مباراة حقيقية إلى التحليل ثلاثي الأبعاد'}
                </p>
              </div>
              {activeBrandPack && (
                <span className="text-[11px] font-mono-tabular text-[#F5C518]">
                  {activeBrandPack.name} ({activeBrandPack.handle})
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-[#94A3B8]">
                  {isEn ? 'Pitch Format' : 'نظام الملعب'}
                </span>
                <select
                  value={pitchFormat}
                  onChange={(e) => setPitchFormat(e.target.value as PitchFormat)}
                  className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
                >
                  <option value="5v5">{isEn ? '5-a-side (5v5)' : 'خماسي (5v5)'}</option>
                  <option value="6v6">{isEn ? '6-a-side (6v6)' : 'سداسي (6v6)'}</option>
                  <option value="7v7">{isEn ? '7-a-side (7v7)' : 'سباعي (7v7)'}</option>
                  <option value="11v11">{isEn ? 'Full Pitch (11v11)' : 'ملعب كامل (11v11)'}</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#94A3B8]">
                  {isEn ? 'Pitch Surface' : 'خامة الأرضية'}
                </span>
                <select
                  value={settings.pitchVisualStyle}
                  onChange={(e) =>
                    onUpdateSettings({
                      pitchVisualStyle: e.target.value as 'tactical-turf' | 'obsidian',
                    })
                  }
                  className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-2.5 py-2 text-xs text-[#F4F5F7]"
                >
                  <option value="obsidian">{isEn ? 'Luxury Obsidian (Default)' : 'أوبسيديان فاخر (افتراضي)'}</option>
                  <option value="tactical-turf">{isEn ? 'Dark Emerald Turf' : 'أخضر زمردي داكن'}</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#94A3B8]">
                  {isEn ? 'Token Geometry' : 'هندسة الأقراص'}
                </span>
                <select
                  value={settings.tokenGeometry}
                  onChange={(e) =>
                    onUpdateSettings({
                      tokenGeometry: e.target.value as 'cylinder' | 'hex-prism',
                    })
                  }
                  className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
                >
                  <option value="cylinder">{isEn ? '3D Circular Discs' : 'أقراص دائرية ثلاثية الأبعاد'}</option>
                  <option value="hex-prism">{isEn ? 'Hex-Prism Tokens' : 'مواشير سداسية (Hex-Prism)'}</option>
                </select>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06] text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSubtitles}
                    onChange={(e) => setShowSubtitles(e.target.checked)}
                    className="accent-[#F5C518]"
                  />
                  {isEn ? 'Safe-zone kinetic subtitles' : 'ترجمة حركية بالمنطقة الآمنة'}
                </label>

                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#090B0E] border border-white/15 hover:border-[#F5C518]/60 text-[11px] font-bold text-[#F4F5F7] cursor-pointer">
                  <ImagePlus className="w-3.5 h-3.5 text-[#F5C518]" />
                  {production?.matchCut
                    ? isEn ? 'Replace Match Photo' : 'تغيير لقطة المباراة'
                    : isEn ? 'Upload Match-Cut Photo' : 'رفع لقطة مباراة تمهيدية'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadMatchCut}
                    className="sr-only"
                  />
                </label>
                {production?.matchCut && (
                  <button
                    type="button"
                    onClick={handleClearMatchCut}
                    className="inline-flex items-center gap-1 text-[11px] text-[#FF3B30]"
                  >
                    <Trash2 className="w-3 h-3" />
                    {isEn ? 'Remove photo' : 'إزالة اللقطة'}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="toggle-tactical-sfx-btn"
                  onClick={() => onUpdateSettings({ tacticalSfxEnabled: !tacticalSfxEnabled })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                    tacticalSfxEnabled
                      ? 'bg-[#F5C518]/15 border-[#F5C518]/45 text-[#F5C518]'
                      : 'bg-[#090B0E] border-white/10 text-[#94A3B8]'
                  }`}
                >
                  {tacticalSfxEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  <span>{isEn ? 'Subtle SFX' : 'مؤثرات خفيفة'}</span>
                </button>
                <input
                  type="range"
                  aria-label={isEn ? 'Tactical SFX volume' : 'مستوى المؤثرات التكتيكية'}
                  min={0}
                  max={0.45}
                  step={0.02}
                  disabled={!tacticalSfxEnabled}
                  value={tacticalSfxEnabled ? sfxVolume : 0}
                  onChange={(e) => setSfxVolume(Number(e.target.value))}
                  className="w-16 accent-[#F5C518] disabled:opacity-40"
                />
              </div>
            </div>
          </section>

          {/* 2. Per-Beat Interactive Tactical Controls */}
          {production && activeScene && (
            <section className="bg-[#12161D] border border-white/[0.08] rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-[#F4F5F7] flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#F5C518]" />
                  {isEn
                    ? `Active Scene Editor (${activeSceneIdx + 1} / ${production.scenes.length} · ${activeScene.phaseLabelEn || activeScene.phaseLabel})`
                    : `تحرير المشهد النشط (${activeSceneIdx + 1} / ${production.scenes.length} · ${activeScene.phaseLabel})`}
                </h2>
                <div className="flex flex-wrap items-center gap-1">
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
                            ? 'bg-[#F5C518] text-[#090B0E]'
                            : 'bg-[#090B0E] text-[#94A3B8] hover:text-white'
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
                  <span className="text-xs text-[#94A3B8]">
                    {isEn ? 'Tactical Move (Shared AR + EN)' : 'الحركة التكتيكية (مشتركة AR + EN)'}
                  </span>
                  <select
                    dir={isEn ? 'ltr' : 'rtl'}
                    value={activeScene.moveId}
                    onChange={(e) =>
                      handleUpdateActiveScene({ moveId: e.target.value as TacticalMoveId })
                    }
                    className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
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
                  <span className="text-xs text-[#94A3B8]">
                    {isEn ? 'On-Screen Headline (2-4 words)' : 'العنوان على الشاشة (2-4 كلمات)'}
                  </span>
                  <input
                    type="text"
                    dir={isEn ? 'ltr' : 'rtl'}
                    value={isEn ? activeScene.onScreenTextEn || '' : activeScene.onScreenText}
                    onChange={(e) =>
                      handleUpdateActiveScene(
                        isEn
                          ? { onScreenTextEn: e.target.value }
                          : { onScreenText: e.target.value }
                      )
                    }
                    className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F5C518] font-bold"
                  />
                </label>
              </div>

              {/* Tactical Position Number Selector (1-11 or Blank) for Existing Player Pieces */}
              {previewFrame.tokens.length > 0 && (() => {
                const activeTok =
                  previewFrame.tokens.find((t) => t.id === selectedTokenId) ??
                  previewFrame.tokens.find((t) => t.team === 'gold') ??
                  previewFrame.tokens[0]!;
                const currentNumVal = TACTICAL_POSITION_NUMBER_OPTIONS.some(
                  (opt) => opt.value === activeTok.label
                )
                  ? activeTok.label
                  : '';
                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-white/[0.06]">
                    <label className="block space-y-1">
                      <span className="text-xs text-[#94A3B8]">
                        {isEn ? 'Player Piece on Pitch' : 'اختر قطعة اللاعب على الملعب'}
                      </span>
                      <select
                        data-testid="piece-selector"
                        dir={isEn ? 'ltr' : 'rtl'}
                        value={activeTok.id}
                        onChange={(e) => setSelectedTokenId(e.target.value)}
                        className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
                      >
                        {previewFrame.tokens.map((tok, idx) => {
                          const teamName =
                            tok.team === 'gold'
                              ? isEn
                                ? 'Team'
                                : 'فريقنا'
                              : isEn
                                ? 'Opponent'
                                : 'الخصم';
                          const numTag = tok.label
                            ? isEn
                              ? `#${tok.label}`
                              : `رقم ${tok.label}`
                            : isEn
                              ? 'Blank'
                              : 'بدون رقم';
                          return (
                            <option key={tok.id} value={tok.id}>
                              {`${teamName} (${idx + 1}) — ${numTag}`}
                            </option>
                          );
                        })}
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-[#94A3B8]">
                          {isEn ? 'Tactical Number (1–11 / Blank)' : 'رقم المركز التكتيكي (1–11 / بدون رقم)'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAssignTokenNumber(activeTok.id, currentNumVal, true)}
                          className="text-[11px] font-bold text-[#F5C518] hover:underline"
                        >
                          {isEn ? 'Apply to all scenes' : 'تطبيق على كل المشاهد'}
                        </button>
                      </div>
                      <select
                        data-testid="tactical-number-selector"
                        dir={isEn ? 'ltr' : 'rtl'}
                        value={currentNumVal}
                        onChange={(e) => handleAssignTokenNumber(activeTok.id, e.target.value, false)}
                        className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F5C518] font-bold"
                      >
                        {TACTICAL_POSITION_NUMBER_OPTIONS.map((opt) => (
                          <option key={opt.value || 'blank'} value={opt.value}>
                            {isEn ? opt.labelEn : opt.labelAr}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                );
              })()}

              {/* Tactical Visual Layer Toggles + Zoom Slider */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateActiveScene({ showCoverShadow: !activeScene.showCoverShadow })
                    }
                    className={`px-2.5 py-1 rounded-md font-bold border ${
                      activeScene.showCoverShadow
                        ? 'bg-[#F5C518]/15 border-[#F5C518] text-[#F5C518]'
                        : 'bg-[#090B0E] border-white/10 text-[#94A3B8]'
                    }`}
                  >
                    {isEn ? 'Cover Shadow' : 'ظل التغطية'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateActiveScene({ showHalfSpace: !activeScene.showHalfSpace })
                    }
                    className={`px-2.5 py-1 rounded-md font-bold border ${
                      activeScene.showHalfSpace
                        ? 'bg-[#34C759]/15 border-[#34C759] text-[#34C759]'
                        : 'bg-[#090B0E] border-white/10 text-[#94A3B8]'
                    }`}
                  >
                    {isEn ? 'Half-Space' : 'نصف المساحة'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateActiveScene({ rewindEffect: !activeScene.rewindEffect })
                    }
                    className={`px-2.5 py-1 rounded-md font-bold border ${
                      activeScene.rewindEffect
                        ? 'bg-[#F5C518]/15 border-[#F5C518] text-[#F5C518]'
                        : 'bg-[#090B0E] border-white/10 text-[#94A3B8]'
                    }`}
                  >
                    {isEn ? 'Gold Rewind' : 'رجوع ذهبي'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateActiveScene({
                        customArrow: activeScene.customArrow
                          ? null
                          : { fromX: 0.34, fromY: 0.62, toX: 0.66, toY: 0.28, color: 'gold' },
                      })
                    }
                    className={`px-2.5 py-1 rounded-md font-bold border ${
                      activeScene.customArrow
                        ? 'bg-[#F5C518]/15 border-[#F5C518] text-[#F5C518]'
                        : 'bg-[#090B0E] border-white/10 text-[#94A3B8]'
                    }`}
                  >
                    {isEn ? '+ Custom Arrow' : '+ سهم مخصص'}
                  </button>
                  {(activeScene.tokenOverrides?.length || activeScene.ballTarget) && (
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateActiveScene({ tokenOverrides: undefined, ballTarget: null })
                      }
                      className="px-2.5 py-1 rounded-md text-[#FF3B30] border border-[#FF3B30]/30"
                    >
                      {isEn ? 'Reset Scene Positions' : 'تصفير مواقع المشهد'}
                    </button>
                  )}
                </div>

                <div className="space-y-3 rounded-lg border border-[#F5C518]/20 bg-[#090B0E] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#F4F5F7]">
                      {isEn ? 'Cinematic Camera Direction' : 'إخراج الكاميرا السينمائي'}
                    </span>
                    <span className="font-mono-tabular text-[10px] text-[#F5C518]">
                      {normalizeSceneCameraZoom(activeScene.cameraZoom ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1, Boolean(production?.playerOverlay)).zoom).toFixed(2)}x
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {CAMERA_FRAMING_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={getSceneCameraFramingPresetId(
                          {
                            zoom: activeScene.cameraZoom,
                            pitchDeg: activeScene.cameraPitchDeg,
                            yawDeg: activeScene.cameraYawDeg,
                            rollDeg: activeScene.cameraRollDeg,
                          },
                          getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1, Boolean(production?.playerOverlay))
                        ) === preset.id}
                        onClick={() =>
                          handleUpdateActiveScene({
                            cameraZoom: preset.zoom,
                            cameraPitchDeg: preset.pitchDeg,
                            cameraYawDeg: preset.yawDeg,
                            cameraRollDeg: preset.rollDeg,
                            cameraNote: isEn ? preset.noteEn : preset.noteAr,
                          })
                        }
                        className={`rounded-md border px-2.5 py-1.5 text-[10px] font-bold ${
                          getSceneCameraFramingPresetId(
                          {
                            zoom: activeScene.cameraZoom,
                            pitchDeg: activeScene.cameraPitchDeg,
                            yawDeg: activeScene.cameraYawDeg,
                            rollDeg: activeScene.cameraRollDeg,
                          },
                          getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1, Boolean(production?.playerOverlay))
                        ) === preset.id
                            ? 'border-[#F5C518] bg-[#F5C518]/15 text-[#F5C518]'
                            : 'border-white/10 bg-[#12161D] text-[#94A3B8] hover:border-[#F5C518]/50'
                        }`}
                      >
                        {isEn ? preset.labelEn : preset.labelAr}
                      </button>
                    ))}
                    <button
                      type="button"
                      aria-label={isEn ? 'Restore default camera framing for this scene' : 'إعادة الكادر الافتراضي لهذا المشهد'}
                      onClick={() => {
                        const defaults = getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1, Boolean(production?.playerOverlay));
                        handleUpdateActiveScene({
                          cameraZoom: defaults.zoom,
                          cameraPitchDeg: defaults.pitchDeg,
                          cameraYawDeg: defaults.yawDeg,
                          cameraRollDeg: defaults.rollDeg,
                          cameraFocus: { x: defaults.focusX, y: defaults.focusY },
                        });
                      }}
                      className="rounded-md border border-[#F5C518]/30 px-2.5 py-1.5 text-[10px] font-bold text-[#F5C518] hover:bg-[#F5C518]/10"
                    >
                      {isEn ? 'Reset frame' : 'إعادة الكادر الافتراضي'}
                    </button>
                  </div>
                  <label className="flex items-center gap-3 text-[11px] text-[#94A3B8]">
                    <span className="w-20 shrink-0">{isEn ? 'Zoom' : 'تقريب'}</span>
                    <input
                      type="range"
                      dir="ltr"
                      min={0.84}
                      max={1.20}
                      step={0.02}
                      value={normalizeSceneCameraZoom(activeScene.cameraZoom ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1, Boolean(production?.playerOverlay)).zoom)}
                      onChange={(e) => handleUpdateActiveScene({ cameraZoom: normalizeSceneCameraZoom(Number(e.target.value)) })}
                      className="min-w-0 flex-1 accent-[#F5C518]"
                    />
                    <span className="w-10 text-right font-mono-tabular text-[#F5C518]">
                      {normalizeSceneCameraZoom(activeScene.cameraZoom ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1, Boolean(production?.playerOverlay)).zoom).toFixed(2)}x
                    </span>
                  </label>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <label className="block min-w-0 space-y-1">
                      <span className="flex items-center justify-between gap-2 text-[10px] text-[#94A3B8]">
                        <span>{isEn ? 'Pitch' : 'ارتفاع'}</span>
                        <output className="font-mono-tabular text-[#F5C518]">
                          {normalizeSceneCameraPitch(activeScene.cameraPitchDeg ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1).pitchDeg)}°
                        </output>
                      </span>
                      <input
                        type="range"
                        dir="ltr"
                        min={38}
                        max={72}
                        step={1}
                        aria-label={isEn ? 'Camera pitch' : 'ارتفاع الكاميرا'}
                        value={normalizeSceneCameraPitch(activeScene.cameraPitchDeg ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1).pitchDeg)}
                        onChange={(e) => handleUpdateActiveScene({ cameraPitchDeg: normalizeSceneCameraPitch(Number(e.target.value)) })}
                        className="w-full accent-[#F5C518]"
                      />
                    </label>
                    <label className="block min-w-0 space-y-1">
                      <span className="flex items-center justify-between gap-2 text-[10px] text-[#94A3B8]">
                        <span>{isEn ? 'Yaw' : 'دوران'}</span>
                        <output className="font-mono-tabular text-[#F5C518]">
                          {normalizeSceneCameraYaw(activeScene.cameraYawDeg ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1).yawDeg).toFixed(1)}°
                        </output>
                      </span>
                      <input
                        type="range"
                        dir="ltr"
                        min={-16}
                        max={16}
                        step={0.1}
                        aria-label={isEn ? 'Camera yaw' : 'دوران الكاميرا'}
                        value={normalizeSceneCameraYaw(activeScene.cameraYawDeg ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1).yawDeg)}
                        onChange={(e) => handleUpdateActiveScene({ cameraYawDeg: normalizeSceneCameraYaw(Number(e.target.value)) })}
                        className="w-full accent-[#F5C518]"
                      />
                    </label>
                    <label className="block min-w-0 space-y-1">
                      <span className="flex items-center justify-between gap-2 text-[10px] text-[#94A3B8]">
                        <span>{isEn ? 'Roll' : 'ميل'}</span>
                        <output className="font-mono-tabular text-[#F5C518]">
                          {normalizeSceneCameraRoll(activeScene.cameraRollDeg ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1).rollDeg).toFixed(1)}°
                        </output>
                      </span>
                      <input
                        type="range"
                        dir="ltr"
                        min={-7}
                        max={7}
                        step={0.1}
                        aria-label={isEn ? 'Camera roll' : 'ميل الكاميرا'}
                        value={normalizeSceneCameraRoll(activeScene.cameraRollDeg ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1).rollDeg)}
                        onChange={(e) => handleUpdateActiveScene({ cameraRollDeg: normalizeSceneCameraRoll(Number(e.target.value)) })}
                        className="w-full accent-[#F5C518]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-3 border-t border-white/[0.06] pt-3 sm:grid-cols-2">
                    <label className="block min-w-0 space-y-1">
                      <span className="flex items-center justify-between gap-2 text-[10px] text-[#94A3B8]">
                        <span>{isEn ? 'Horizontal frame focus' : 'تركيز الكادر أفقياً'}</span>
                        <output className="font-mono-tabular text-[#F5C518]">
                          {normalizeSceneCameraFocus(activeScene.cameraFocus?.x ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1, Boolean(production?.playerOverlay)).focusX).toFixed(2)}
                        </output>
                      </span>
                      <input
                        type="range"
                        dir="ltr"
                        min={CAMERA_FOCUS_MIN}
                        max={CAMERA_FOCUS_MAX}
                        step={0.01}
                        aria-label={isEn ? 'Horizontal camera focus' : 'تركيز الكاميرا أفقياً'}
                        value={normalizeSceneCameraFocus(activeScene.cameraFocus?.x ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1, Boolean(production?.playerOverlay)).focusX)}
                        onChange={(e) => handleUpdateActiveScene({
                          cameraFocus: {
                            x: normalizeSceneCameraFocus(Number(e.target.value)),
                            y: normalizeSceneCameraFocus(activeScene.cameraFocus?.y ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1, Boolean(production?.playerOverlay)).focusY),
                          },
                        })}
                        className="w-full accent-[#F5C518]"
                      />
                    </label>
                    <label className="block min-w-0 space-y-1">
                      <span className="flex items-center justify-between gap-2 text-[10px] text-[#94A3B8]">
                        <span>{isEn ? 'Vertical frame focus' : 'تركيز الكادر عمودياً'}</span>
                        <output className="font-mono-tabular text-[#F5C518]">
                          {normalizeSceneCameraFocus(activeScene.cameraFocus?.y ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1, Boolean(production?.playerOverlay)).focusY).toFixed(2)}
                        </output>
                      </span>
                      <input
                        type="range"
                        dir="ltr"
                        min={CAMERA_FOCUS_MIN}
                        max={CAMERA_FOCUS_MAX}
                        step={0.01}
                        aria-label={isEn ? 'Vertical camera focus' : 'تركيز الكاميرا عمودياً'}
                        value={normalizeSceneCameraFocus(activeScene.cameraFocus?.y ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1, Boolean(production?.playerOverlay)).focusY)}
                        onChange={(e) => handleUpdateActiveScene({
                          cameraFocus: {
                            x: normalizeSceneCameraFocus(activeScene.cameraFocus?.x ?? getSceneCameraDefaults(activeSceneIdx, production?.scenes.length ?? 1, Boolean(production?.playerOverlay)).focusX),
                            y: normalizeSceneCameraFocus(Number(e.target.value)),
                          },
                        })}
                        className="w-full accent-[#F5C518]"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-white/[0.06] pt-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[10px] text-[#C7D0DA]">
                      <input
                        type="checkbox"
                        checked={Boolean(activeScene.cameraFollowBall)}
                        onChange={(e) => handleUpdateActiveScene({ cameraFollowBall: e.target.checked })}
                        className="h-3.5 w-3.5 accent-[#F5C518]"
                      />
                      {isEn ? 'Follow ball' : 'تتبّع الكرة'}
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[10px] text-[#C7D0DA]">
                      <input
                        type="checkbox"
                        checked={Boolean(activeScene.goalImpactShake)}
                        onChange={(e) => handleUpdateActiveScene({ goalImpactShake: e.target.checked })}
                        className="h-3.5 w-3.5 accent-[#F5C518]"
                      />
                      {isEn ? 'Goal impact shake' : 'اهتزاز الهدف'}
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[10px] text-[#C7D0DA]">
                      <input
                        type="checkbox"
                        checked={Boolean(activeScene.seamlessLoopOut)}
                        onChange={(e) => handleUpdateActiveScene({ seamlessLoopOut: e.target.checked })}
                        className="h-3.5 w-3.5 accent-[#F5C518]"
                      />
                      {isEn ? 'Seamless loop' : 'عودة الحلقة بسلاسة'}
                    </label>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 3. Bilingual Audio Engine + Silence Trimmer + Waveform */}
          <section className="bg-[#12161D] border border-white/[0.08] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-[#F4F5F7]">
                  {isEn
                    ? 'Audio Track & Beat Sync (🇬🇧 EN)'
                    : 'محرك الصوت وموجة التوقيت (🇸🇦 AR)'}
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  {isEn
                    ? `Instant TTS via ${settings.preferredTtsVoice}, direct mic recording, or MP3/WAV upload with automatic silence trimming.`
                    : `توليد فوري بصوت ${settings.preferredTtsVoice}، تسجيل مباشر بالميكروفون، أو رفع MP3/WAV مع قص فجوات الصمت تلقائياً.`}
                </p>
              </div>

              {voiceBuffer && (
                <button
                  type="button"
                  onClick={handleTrimSilenceNow}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#090B0E] border border-[#F5C518]/40 text-[11px] font-bold text-[#F5C518]"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  {isEn ? 'Trim Silence (>0.35s)' : 'قص الصمت (>0.35ث)'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={!production || isGeneratingVoice}
                onClick={handleGenerateOrusVoice}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#090B0E] border border-white/15 hover:border-[#F5C518] text-xs font-bold text-[#F4F5F7] disabled:opacity-50"
              >
                <Mic className="w-4 h-4 text-[#F5C518]" />
                {isGeneratingVoice
                  ? isEn ? 'Generating voice...' : 'جاري توليد الصوت...'
                  : isEn
                    ? `Generate EN Voice (${settings.preferredTtsVoice})`
                    : `توليد الصوت العربي (${settings.preferredTtsVoice})`}
              </button>

              <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#34C759]/10 border border-[#34C759]/30 hover:bg-[#34C759]/20 text-xs font-bold text-[#34C759] cursor-pointer">
                <Upload className="w-4 h-4" />
                {isEn ? 'Upload EN MP3 / WAV & Sync' : 'رفع تعليق MP3 / WAV + مزامنة'}
                <input
                  type="file"
                  accept="audio/mpeg,audio/wav,audio/mp4,audio/*"
                  onChange={handleUploadAudio}
                  className="sr-only"
                />
              </label>
            </div>

            {audioStatus && (
              <p className="text-xs text-[#F5C518] bg-[#F5C518]/10 border border-[#F5C518]/25 rounded-lg px-3 py-2">
                {audioStatus}
              </p>
            )}

            {production && (
              <div className="space-y-3 pt-2 border-t border-white/[0.06]">
                <div className="h-14 bg-[#090B0E] border border-white/10 rounded-lg px-2 py-2 flex items-end gap-[2px] relative overflow-hidden">
                  {(waveformPeaks.length > 0
                    ? waveformPeaks
                    : Array.from({ length: 72 }, (_, i) => 0.18 + Math.abs(Math.sin(i * 0.45)) * 0.52)
                  ).map((pk, idx) => (
                    <div
                      key={idx}
                      className="flex-1 rounded-t bg-[#334155]"
                      style={{ height: `${Math.max(12, Math.round(pk * 100))}%` }}
                    />
                  ))}
                  <div
                    className="absolute top-0 bottom-0 w-[2px] bg-[#F5C518] pointer-events-none"
                    style={{
                      left: `${Math.min(100, (currentTime / Math.max(0.1, totalDuration)) * 100)}%`,
                    }}
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {production.scenes.map((sc, idx) => {
                    const scStart = idx === 0 ? 0 : beatEnds[idx - 1] ?? sc.startSec;
                    const scEnd = beatEnds[idx] ?? sc.endSec;
                    return (
                      <label
                        key={sc.id}
                        className="flex items-center justify-between gap-2 bg-[#090B0E] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs"
                      >
                        <span className="text-[#94A3B8] truncate">
                          {isEn ? `End ${idx + 1}` : `نهاية ${idx + 1}`}
                        </span>
                        <input
                          type="number"
                          step={0.1}
                          min={scStart + 0.6}
                          max={totalDuration}
                          disabled={idx === production.scenes.length - 1}
                          value={scEnd}
                          onChange={(e) => handleAdjustSceneBoundary(idx, Number(e.target.value))}
                          className="w-14 bg-[#12161D] border border-white/10 rounded px-1.5 py-0.5 text-left font-mono-tabular text-[#F4F5F7] disabled:opacity-50"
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
    </div>
  );
};
