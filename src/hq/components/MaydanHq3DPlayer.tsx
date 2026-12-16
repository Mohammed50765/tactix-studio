import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  Film,
  Loader2,
  Play,
  RefreshCw,
  Square,
  Volume2,
  Wind,
} from 'lucide-react';
import {
  generateAllProjectScenesAudio,
  GeneratedSceneAudioAsset,
  getProjectSceneAudio,
  hasCompleteProjectSceneAudio,
} from '../audioStudioUtils';
import { GEMINI_TTS_VOICES, GeminiTtsVoiceId } from '../../audio/geminiVoices';
import { applyMeasuredSceneAudioDurations } from '../humanizerAndQa';
import { renderHq3DSceneFrame } from '../hq3dRenderer';
import { HqLanguage, HqVideoProject } from '../types';

export const TRAILING_EXPORT_SILENCE_MS = 800; // Required +0.8s silence hold after final scene & audio finish

interface MaydanHq3DPlayerProps {
  project: HqVideoProject;
  contentLang: HqLanguage;
  uiLang: HqLanguage;
  onUpdateProjectBlueprint?: (projectId: string, updated: HqVideoProject) => void;
}

const CANVAS_W = 540;
const CANVAS_H = 960;

export const MaydanHq3DPlayer: React.FC<MaydanHq3DPlayerProps> = ({
  project,
  contentLang,
  uiLang,
  onUpdateProjectBlueprint,
}) => {
  const scenes = project.blueprint.scenes;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [activeSceneIdx, setActiveSceneIdx] = useState(0);
  const [sceneProgress, setSceneProgress] = useState(0.5);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatusText, setExportStatusText] = useState('');
  const [isGeneratingAudio, setIsGeneratingAudio] = useState(false);
  const [audioGenProgress, setAudioGenProgress] = useState('');
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [showSceneInspector, setShowSceneInspector] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState<GeminiTtsVoiceId>('Orus');
  const [audioVersion, setAudioVersion] = useState(0);

  const cancelPlaybackRef = useRef(false);
  const activeAudioCtxRef = useRef<AudioContext | null>(null);
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);

  const audioReady = hasCompleteProjectSceneAudio(project.id, contentLang, scenes);
  const audioAssetsMap = getProjectSceneAudio(project.id, contentLang);

  // Stop any running playback/export cleanly
  const stopAllPlayback = useCallback(() => {
    cancelPlaybackRef.current = true;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    try {
      activeSourceRef.current?.stop();
    } catch {
      // ignore if already stopped
    }
    activeSourceRef.current = null;
    if (activeAudioCtxRef.current) {
      void activeAudioCtxRef.current.close().catch(() => undefined);
      activeAudioCtxRef.current = null;
    }
    setIsPlaying(false);
    setIsExporting(false);
    setExportStatusText('');
  }, []);

  useEffect(() => {
    stopAllPlayback();
    setActiveSceneIdx(0);
    setSceneProgress(0.5);
    setPlayerError(null);
  }, [project.id, contentLang, stopAllPlayback]);

  useEffect(() => {
    return () => {
      stopAllPlayback();
    };
  }, [stopAllPlayback]);

  // Render static/scrubbed frame whenever idle or scrubbing in Scene Inspector
  useEffect(() => {
    if (isPlaying || isExporting) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderHq3DSceneFrame({
      ctx,
      width: CANVAS_W,
      height: CANVAS_H,
      blueprint: project.blueprint,
      sceneIndex: activeSceneIdx,
      sceneNormalizedT: sceneProgress,
      pulseClockSec: activeSceneIdx * 2 + sceneProgress * 4,
      language: contentLang,
    });
  }, [
    project.blueprint,
    activeSceneIdx,
    sceneProgress,
    contentLang,
    isPlaying,
    isExporting,
    audioVersion,
  ]);

  // Generate real per-scene TTS audio via `/api/maydan/tts` (zero mock audio)
  const ensureSceneAudioAssets = useCallback(async (): Promise<
    Record<string, GeneratedSceneAudioAsset>
  > => {
    const existing = getProjectSceneAudio(project.id, contentLang);
    if (existing && scenes.every((sc) => Boolean(existing[sc.sceneId]))) {
      return existing;
    }

    setIsGeneratingAudio(true);
    setPlayerError(null);
    try {
      const result = await generateAllProjectScenesAudio({
        projectId: project.id,
        scenes,
        language: contentLang,
        voiceName: selectedVoice,
        onSceneProgress: (idx, total, sceneId) => {
          setAudioGenProgress(
            uiLang === 'en'
              ? `Generating real TTS audio (${idx}/${total}: ${sceneId})...`
              : `جاري توليد الصوت الحقيقي (${idx}/${total}: ${sceneId})...`
          );
        },
      });

      const updatedBlueprint = applyMeasuredSceneAudioDurations(
        project.blueprint,
        result.durationsBySceneId
      );
      onUpdateProjectBlueprint?.(project.id, {
        ...project,
        blueprint: updatedBlueprint,
        audioLanguageGenerated: contentLang,
        updatedAt: Date.now(),
      });
      setAudioVersion((v) => v + 1);
      return result.assets;
    } finally {
      setIsGeneratingAudio(false);
      setAudioGenProgress('');
    }
  }, [project, contentLang, scenes, selectedVoice, uiLang, onUpdateProjectBlueprint]);

  /**
   * Core Audio-Driven Scene Runner:
   * - Plays each scene's real TTS AudioBuffer from t = 0 to t = actualAudioDuration
   * - Locks 3D animation strictly to elapsedAudioTime / actualAudioDuration
   * - Never advances to the next scene until BOTH audio playback finishes AND t >= actualAudioDuration
   */
  const playSingleSceneAudioDriven = useCallback(
    async (params: {
      sceneIndex: number;
      asset: GeneratedSceneAudioAsset;
      audioCtx: AudioContext;
      destinationNode: AudioNode;
    }): Promise<void> => {
      const { sceneIndex, asset, audioCtx, destinationNode } = params;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;

      const audioBuffer = audioCtx.createBuffer(1, asset.samples.length, asset.sampleRate);
      audioBuffer.copyToChannel(new Float32Array(asset.samples), 0);
      const actualAudioDuration = Math.max(0.25, audioBuffer.duration);

      setActiveSceneIdx(sceneIndex);

      await new Promise<void>((resolve) => {
        if (cancelPlaybackRef.current) {
          resolve();
          return;
        }

        const source = audioCtx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(destinationNode);
        activeSourceRef.current = source;

        let audioEnded = false;
        let animationEnded = false;
        const startCtxTime = audioCtx.currentTime;

        const tryFinish = () => {
          if (cancelPlaybackRef.current || (audioEnded && animationEnded)) {
            if (rafRef.current !== null) {
              cancelAnimationFrame(rafRef.current);
              rafRef.current = null;
            }
            activeSourceRef.current = null;
            resolve();
          }
        };

        source.onended = () => {
          audioEnded = true;
          tryFinish();
        };

        const tick = () => {
          if (cancelPlaybackRef.current) {
            tryFinish();
            return;
          }
          const elapsed = Math.max(0, audioCtx.currentTime - startCtxTime);
          const normT = Math.min(1, elapsed / actualAudioDuration);
          setSceneProgress(normT);

          renderHq3DSceneFrame({
            ctx,
            width: CANVAS_W,
            height: CANVAS_H,
            blueprint: project.blueprint,
            sceneIndex,
            sceneNormalizedT: normT,
            pulseClockSec: audioCtx.currentTime,
            language: contentLang,
          });

          if (elapsed >= actualAudioDuration) {
            animationEnded = true;
            tryFinish();
            return;
          }
          rafRef.current = requestAnimationFrame(tick);
        };

        source.start(startCtxTime);
        rafRef.current = requestAnimationFrame(tick);
      });
    },
    [project.blueprint, contentLang]
  );

  // Play all scenes sequentially driven by each scene's real TTS audio
  const handlePlayAudioDriven = async (startFromIdx = 0) => {
    if (isPlaying || isExporting || isGeneratingAudio || scenes.length === 0) return;
    setPlayerError(null);
    cancelPlaybackRef.current = false;

    try {
      const assets = await ensureSceneAudioAssets();
      if (cancelPlaybackRef.current) return;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      await audioCtx.resume().catch(() => undefined);
      activeAudioCtxRef.current = audioCtx;
      setIsPlaying(true);

      for (let i = startFromIdx; i < scenes.length; i++) {
        if (cancelPlaybackRef.current) break;
        const sc = scenes[i]!;
        const asset = assets[sc.sceneId];
        if (!asset) {
          throw new Error(`Missing real audio buffer for scene "${sc.sceneId}".`);
        }
        await playSingleSceneAudioDriven({
          sceneIndex: i,
          asset,
          audioCtx,
          destinationNode: audioCtx.destination,
        });
      }
    } catch (err) {
      setPlayerError(
        err instanceof Error
          ? err.message
          : uiLang === 'en'
            ? 'Playback failed.'
            : 'تعذر تشغيل المعاينة الصوتية.'
      );
    } finally {
      if (activeAudioCtxRef.current) {
        void activeAudioCtxRef.current.close().catch(() => undefined);
        activeAudioCtxRef.current = null;
      }
      setIsPlaying(false);
    }
  };

  // Record & Export FULL Audio-Driven Video (all scenes + real audio + 0.8s trailing silence)
  const handleExportFullVideo = async () => {
    if (isPlaying || isExporting || isGeneratingAudio || scenes.length === 0) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    setPlayerError(null);
    cancelPlaybackRef.current = false;

    try {
      const assets = await ensureSceneAudioAssets();
      if (cancelPlaybackRef.current) return;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      await audioCtx.resume().catch(() => undefined);
      activeAudioCtxRef.current = audioCtx;

      const streamDest = audioCtx.createMediaStreamDestination();
      // Keep audio stream alive cleanly during the +0.8s trailing silence with a silent zero-gain carrier
      const silentOsc = audioCtx.createOscillator();
      const silentGain = audioCtx.createGain();
      silentGain.gain.value = 0.00001;
      silentOsc.connect(silentGain);
      silentGain.connect(streamDest);
      silentOsc.start();

      // Route scene audio both to recorder stream AND monitor speakers
      const masterGain = audioCtx.createGain();
      masterGain.gain.value = 1;
      masterGain.connect(streamDest);
      masterGain.connect(audioCtx.destination);

      const canvasStream = canvas.captureStream(30);
      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...streamDest.stream.getAudioTracks(),
      ]);

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : MediaRecorder.isTypeSupported('video/mp4')
            ? 'video/mp4'
            : 'video/webm';

      const recorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: 4_500_000,
      });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const stoppedPromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: recorder.mimeType || mimeType }));
        };
      });

      setIsExporting(true);
      recorder.start(200);

      const totalAudioSec = scenes.reduce(
        (sum, sc) => sum + (assets[sc.sceneId]?.actualAudioDuration ?? sc.actualAudioDuration ?? 4),
        0
      );

      for (let i = 0; i < scenes.length; i++) {
        if (cancelPlaybackRef.current) break;
        const sc = scenes[i]!;
        const asset = assets[sc.sceneId];
        if (!asset) {
          throw new Error(`Missing real audio for scene "${sc.sceneId}".`);
        }
        setExportStatusText(
          uiLang === 'en'
            ? `Recording Scene ${i + 1}/${scenes.length} (${asset.actualAudioDuration.toFixed(1)}s · Total ${(totalAudioSec + 0.8).toFixed(1)}s)...`
            : `جاري تسجيل المشهد ${i + 1}/${scenes.length} (${asset.actualAudioDuration.toFixed(1)}ث · الإجمالي ${(totalAudioSec + 0.8).toFixed(1)}ث)...`
        );

        await playSingleSceneAudioDriven({
          sceneIndex: i,
          asset,
          audioCtx,
          destinationNode: masterGain,
        });
      }

      // Mandatory +0.8s (800ms) trailing silence/hold on the final frame before stopping recorder
      if (!cancelPlaybackRef.current) {
        setExportStatusText(
          uiLang === 'en'
            ? 'Holding final frame (+0.8s trailing silence)...'
            : 'تثبيت المشهد الأخير (+0.8 ثانية صمت قبل الإغلاق)...'
        );
        const holdStart = performance.now();
        const lastIdx = Math.max(0, scenes.length - 1);
        await new Promise<void>((resolve) => {
          const holdTick = () => {
            if (cancelPlaybackRef.current) {
              resolve();
              return;
            }
            renderHq3DSceneFrame({
              ctx,
              width: CANVAS_W,
              height: CANVAS_H,
              blueprint: project.blueprint,
              sceneIndex: lastIdx,
              sceneNormalizedT: 1,
              pulseClockSec: audioCtx.currentTime,
              language: contentLang,
            });
            if (performance.now() - holdStart >= TRAILING_EXPORT_SILENCE_MS) {
              resolve();
              return;
            }
            rafRef.current = requestAnimationFrame(holdTick);
          };
          rafRef.current = requestAnimationFrame(holdTick);
        });
      }

      silentOsc.stop();
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      const videoBlob = await stoppedPromise;

      if (!cancelPlaybackRef.current && videoBlob.size > 0) {
        const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
        const url = URL.createObjectURL(videoBlob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${project.id}-${contentLang}-maydan-3d.${ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
    } catch (err) {
      setPlayerError(
        err instanceof Error
          ? err.message
          : uiLang === 'en'
            ? 'Video export failed.'
            : 'فشل تصدير الفيديو.'
      );
    } finally {
      if (activeAudioCtxRef.current) {
        void activeAudioCtxRef.current.close().catch(() => undefined);
        activeAudioCtxRef.current = null;
      }
      setIsExporting(false);
      setExportStatusText('');
    }
  };

  const activeScene = scenes[activeSceneIdx] ?? scenes[0];
  const dynamicTotalSec = scenes.reduce(
    (sum, sc) =>
      sum +
      (audioAssetsMap?.[sc.sceneId]?.actualAudioDuration ??
        sc.actualAudioDuration ??
        Math.max(1.5, sc.endSec - sc.startSec)),
    0
  );

  return (
    <div className="bg-[#12141A] border border-[#D4AF37]/30 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm sm:text-base font-extrabold text-[#F5F2E8] flex items-center gap-2">
            <Film className="w-4 h-4 text-[#D4AF37]" />
            <span>
              {uiLang === 'en'
                ? 'Audio-Driven 3D Tactical Preview & Exporter'
                : 'معاينة وتصدير الـ 3D المتزامن مع الصوت الفعلي'}
            </span>
          </h4>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            {uiLang === 'en'
              ? `Dynamic duration: ${dynamicTotalSec.toFixed(1)}s across ${scenes.length} Unified Scenes (+0.8s end hold on export).`
              : `مدة ديناميكية حقيقية: ${dynamicTotalSec.toFixed(1)} ثانية عبر ${scenes.length} مشاهد موحدة (+0.8ث صمت بنهاية التصدير).`}
          </p>
        </div>

        {/* Scene Inspector Toggle Button */}
        <button
          type="button"
          data-testid="hq-scene-inspector-btn"
          onClick={() => setShowSceneInspector((v) => !v)}
          className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer transition-colors ${
            showSceneInspector
              ? 'bg-[#D4AF37] text-[#0A0B0E] border-[#D4AF37]'
              : 'bg-[#1A1D26] hover:bg-[#232836] text-[#F3D878] border-[#D4AF37]/35'
          }`}
        >
          <Eye className="w-4 h-4" />
          <span>
            {uiLang === 'en' ? 'Scene Inspector' : 'فحص المشاهد (Scene Inspector)'}
          </span>
        </button>
      </div>

      {/* Main 9:16 3D Tactical Canvas + Live Controls */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
        <div className="md:col-span-5 flex flex-col items-center">
          <div className="w-full max-w-[290px] aspect-[9/16] rounded-2xl overflow-hidden border border-[#D4AF37]/35 bg-[#050609] shadow-xl relative">
            <canvas
              ref={canvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              data-testid="hq-3d-preview-canvas"
              className="w-full h-full block"
            />
          </div>
        </div>

        <div className="md:col-span-7 space-y-3.5">
          {/* Audio Sync Readiness Banner */}
          <div
            className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
              audioReady
                ? 'bg-[#0E1E17] border-[#10B981]/40 text-[#A7F3D0]'
                : 'bg-[#1F180D] border-[#F59E0B]/40 text-[#FDE68A]'
            }`}
          >
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 shrink-0" />
              <span>
                {audioReady
                  ? uiLang === 'en'
                    ? `Real per-scene TTS loaded (${scenes.length} clips · ${dynamicTotalSec.toFixed(1)}s exact).`
                    : `الصوت الفعلي لكل مشهد جاهز (${scenes.length} مقاطع · المدة الدقيقة ${dynamicTotalSec.toFixed(1)}ث).`
                  : uiLang === 'en'
                    ? `Scene audio for ${contentLang.toUpperCase()} will be generated via Gemini TTS before playback/export.`
                    : `سيتم توليد الصوت الفعلي (${contentLang.toUpperCase()}) عبر Gemini TTS لكل مشهد تلقائياً عند التشغيل أو التصدير.`}
              </span>
            </div>
            {!audioReady && (
              <button
                type="button"
                disabled={isGeneratingAudio || isPlaying || isExporting}
                onClick={() => void ensureSceneAudioAssets().catch((e) => setPlayerError(e instanceof Error ? e.message : String(e)))}
                className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#0A0B0E] font-extrabold text-[11px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isGeneratingAudio ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>{uiLang === 'en' ? 'Generate Audio Now' : 'توليد الصوت الآن'}</span>
              </button>
            )}
          </div>

          {/* Unified Gemini TTS Voice Selector */}
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="hq-3d-voice-select" className="text-[11px] font-bold text-[#9CA3AF]">
              {uiLang === 'en' ? 'Gemini TTS Voice:' : 'صوت المعلق (Gemini TTS):'}
            </label>
            <select
              id="hq-3d-voice-select"
              value={selectedVoice}
              disabled={isGeneratingAudio || isPlaying || isExporting}
              onChange={(e) => setSelectedVoice(e.target.value as GeminiTtsVoiceId)}
              className="h-8 rounded-lg bg-[#0A0B0E] border border-white/15 px-2.5 text-xs font-semibold text-[#F5F2E8] focus:border-[#D4AF37] focus:outline-none disabled:opacity-50"
            >
              {GEMINI_TTS_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {uiLang === 'en' ? v.enLabel : v.label}
                </option>
              ))}
            </select>
          </div>

          {/* Primary Play / Stop / Export Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            {!isPlaying && !isExporting ? (
              <>
                <button
                  type="button"
                  data-testid="hq-3d-play-btn"
                  disabled={isGeneratingAudio || scenes.length === 0}
                  onClick={() => void handlePlayAudioDriven(0)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#E2C15A] disabled:opacity-50 text-[#0A0B0E] font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>
                    {uiLang === 'en'
                      ? 'Play Audio-Synced 3D'
                      : 'تشغيل الـ 3D متزامناً مع الصوت'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="hq-3d-export-btn"
                  disabled={isGeneratingAudio || scenes.length === 0}
                  onClick={() => void handleExportFullVideo()}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 text-[#05140E] font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {uiLang === 'en'
                      ? `Export Full Video (${(dynamicTotalSec + 0.8).toFixed(1)}s)`
                      : `تصدير الفيديو الكامل (${(dynamicTotalSec + 0.8).toFixed(1)}ث)`}
                  </span>
                </button>
              </>
            ) : (
              <button
                type="button"
                data-testid="hq-3d-stop-btn"
                onClick={stopAllPlayback}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#EF4444] hover:bg-[#DC2626] text-white font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>{uiLang === 'en' ? 'Stop' : 'إيقاف'}</span>
              </button>
            )}
          </div>

          {(isGeneratingAudio || exportStatusText) && (
            <div className="p-3 rounded-xl bg-[#0A0B0E] border border-[#D4AF37]/30 text-xs text-[#F3D878] flex items-center gap-2 font-mono-tabular">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>{audioGenProgress || exportStatusText}</span>
            </div>
          )}

          {playerError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[#2A1215] border border-[#EF4444]/50 text-xs text-[#FECACA] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
              <span className="break-words">{playerError}</span>
            </div>
          )}

          {/* Active Scene Live Telemetry & Scrubber */}
          {activeScene && (
            <div className="p-3.5 rounded-xl bg-[#0A0B0E] border border-white/10 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-extrabold text-[#D4AF37] font-mono-tabular">
                  {activeScene.sceneId} ({activeSceneIdx + 1}/{scenes.length})
                </span>
                <span className="text-[#9CA3AF] font-mono-tabular">
                  {activeScene.cameraView.angle} · zoom {activeScene.cameraView.zoom}x
                  {activeScene.animationData.ball.isLofted
                    ? ` · Lofted H=${activeScene.animationData.ball.arcHeight}`
                    : ''}
                  {activeScene.animationData.isRewindTransition ? ' · ⏪ Rewind' : ''}
                </span>
              </div>

              <p className="text-xs sm:text-sm font-bold text-[#F5F2E8] leading-relaxed">
                {contentLang === 'en' ? activeScene.voiceEN : activeScene.voiceAR}
              </p>

              {/* Manual Scene Scrub Slider (when paused) */}
              <div className="flex items-center gap-3">
                <span className="text-[11px] text-[#8B93A1] font-mono-tabular">0%</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  disabled={isPlaying || isExporting}
                  value={Math.round(sceneProgress * 100)}
                  onChange={(e) => setSceneProgress(Number(e.target.value) / 100)}
                  aria-label={uiLang === 'en' ? 'Scrub scene animation' : 'تحريك زمن المشهد'}
                  className="flex-1 accent-[#D4AF37]"
                />
                <span className="text-[11px] text-[#8B93A1] font-mono-tabular">
                  {Math.round(sceneProgress * 100)}%
                </span>
              </div>

              {/* Quick Scene Jump Pills */}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {scenes.map((sc, idx) => (
                  <button
                    key={sc.sceneId}
                    type="button"
                    disabled={isPlaying || isExporting}
                    onClick={() => {
                      setActiveSceneIdx(idx);
                      setSceneProgress(0.55);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-tabular font-bold border cursor-pointer transition-colors ${
                      idx === activeSceneIdx
                        ? 'bg-[#D4AF37] text-[#0A0B0E] border-[#D4AF37]'
                        : 'bg-[#12141A] text-[#9CA3AF] border-white/10 hover:text-white'
                    }`}
                  >
                    #{idx + 1} ·{' '}
                    {(
                      audioAssetsMap?.[sc.sceneId]?.actualAudioDuration ??
                      sc.actualAudioDuration ??
                      Math.max(1.5, sc.endSec - sc.startSec)
                    ).toFixed(1)}
                    s
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Expandable Scene Inspector Panel ("فحص المشاهد (Scene Inspector)") */}
      {showSceneInspector && (
        <div
          data-testid="hq-scene-inspector-panel"
          className="border-t border-[#D4AF37]/25 pt-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h5 className="text-xs sm:text-sm font-extrabold text-[#F3D878]">
              {uiLang === 'en'
                ? 'Scene Inspector — Verify Narration-to-3D Alignment Before Export'
                : 'فحص المشاهد (Scene Inspector) — التأكد من تطابق النص مع حركة الـ 3D قبل التصدير'}
            </h5>
            <span className="text-[11px] text-[#9CA3AF] font-mono-tabular">
              {scenes.length} {uiLang === 'en' ? 'scenes' : 'مشاهد'}
            </span>
          </div>

          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            {scenes.map((sc, idx) => {
              const dur =
                audioAssetsMap?.[sc.sceneId]?.actualAudioDuration ??
                sc.actualAudioDuration ??
                Math.max(1.5, sc.endSec - sc.startSec);
              const isSelected = idx === activeSceneIdx;
              return (
                <div
                  key={sc.sceneId}
                  className={`p-3 rounded-xl border text-xs space-y-2 ${
                    isSelected
                      ? 'bg-[#1A1710] border-[#D4AF37]/65'
                      : 'bg-[#0A0B0E] border-white/8'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 font-mono-tabular">
                      <span className="font-extrabold text-[#D4AF37]">{sc.sceneId}</span>
                      <span className="text-[#10B981] font-bold">
                        {dur.toFixed(2)}s
                        {sc.actualAudioDuration ? ' (Audio)' : ' (Est)'}
                      </span>
                      <span className="text-[#9CA3AF]">
                        cam: {sc.cameraView.angle} ({sc.cameraView.zoom}x)
                      </span>
                      {sc.animationData.ball.isLofted && (
                        <span className="text-[#F59E0B] inline-flex items-center gap-1 font-bold">
                          <Wind className="w-3 h-3" />
                          Lofted H={sc.animationData.ball.arcHeight}
                        </span>
                      )}
                      {sc.animationData.isRewindTransition && (
                        <span className="text-[#FCA5A5] font-bold">⏪ Rewind</span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={isPlaying || isExporting}
                      onClick={() => {
                        setActiveSceneIdx(idx);
                        setSceneProgress(0.55);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#1F2330] hover:bg-[#2B3142] border border-[#D4AF37]/30 text-[#F3D878] font-bold text-[11px] cursor-pointer"
                    >
                      {uiLang === 'en' ? 'Inspect on 3D' : 'معاينة الحركة'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="p-2 rounded-lg bg-black/35">
                      <div className="text-[10px] text-[#8B93A1] mb-0.5">
                        {uiLang === 'en' ? 'Narration Text (Voice)' : 'النص الصوتي (narrationText)'}
                      </div>
                      <p className="text-[#F5F2E8] font-semibold">
                        {contentLang === 'en' ? sc.voiceEN : sc.voiceAR}
                      </p>
                    </div>
                    <div className="p-2 rounded-lg bg-black/35">
                      <div className="text-[10px] text-[#8B93A1] mb-0.5">
                        {uiLang === 'en' ? 'Overlay & Animation Data' : 'نص الشاشة وبيانات الحركة'}
                      </div>
                      <p className="text-[#F3D878] font-bold">
                        {contentLang === 'en' ? sc.captionEN : sc.captionAR}
                      </p>
                      <p className="text-[11px] text-[#9CA3AF] mt-1 font-mono-tabular">
                        {sc.animationData.players.length} players · pass:{' '}
                        {sc.animationData.passType} · VFX:{' '}
                        {sc.animationData.vfx.map((v) => v.type).join(', ') || 'none'}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
