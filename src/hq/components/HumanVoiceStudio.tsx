import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Mic,
  Play,
  Scissors,
  Square,
  Volume2,
  Wand2,
} from 'lucide-react';
import { GEMINI_TTS_VOICES, GeminiTtsVoiceId } from '../../audio/geminiVoices';
import {
  generateSingleTrackTtsDraft,
  processRecordedHumanAudio,
} from '../audioStudioUtils';
import { HqLanguage, HqVideoProject } from '../types';

interface HumanVoiceStudioProps {
  project: HqVideoProject;
  contentLang: HqLanguage;
  uiLang: HqLanguage;
}

export const HumanVoiceStudio: React.FC<HumanVoiceStudioProps> = ({
  project,
  contentLang,
  uiLang,
}) => {
  const scenes = project.blueprint.scenes;
  const totalDuration = project.blueprint.durationSec || 26;

  const [autoTrimSilence, setAutoTrimSilence] = useState(true);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recElapsedSec, setRecElapsedSec] = useState(0);
  const [isProcessingAudio, setIsProcessingAudio] = useState(false);

  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedMeta, setRecordedMeta] = useState<{
    originalSec: number;
    finalSec: number;
    removedSec: number;
  } | null>(null);
  const [micError, setMicError] = useState<string | null>(null);

  const [isGeneratingTts, setIsGeneratingTts] = useState(false);
  const [ttsUrl, setTtsUrl] = useState<string | null>(null);
  const [ttsDuration, setTtsDuration] = useState<number | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);

  const [selectedVoice, setSelectedVoice] = useState<GeminiTtsVoiceId>('Orus');
  const [playheadSec, setPlayheadSec] = useState<number>(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const recStartRef = useRef<number>(0);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  // Clean up object URLs & streams when project changes or unmounts
  useEffect(() => {
    setRecordedUrl(null);
    setRecordedMeta(null);
    setTtsUrl(null);
    setTtsDuration(null);
    setMicError(null);
    setTtsError(null);
    setPlayheadSec(0);
    setRecElapsedSec(0);
  }, [project.id, contentLang]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const activeTimeSec = isRecording ? recElapsedSec : playheadSec;
  const activeSceneIdx = Math.max(
    0,
    scenes.findIndex((s) => activeTimeSec >= s.startSec && activeTimeSec <= s.endSec)
  );

  const beginActualRecording = async () => {
    setMicError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          uiLang === 'en'
            ? 'Microphone API is unavailable in this browser context.'
            : 'واجهة الميكروفون غير متاحة في هذا المتصفح.'
        );
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setIsRecording(false);

        const rawBlob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (rawBlob.size === 0) return;

        setIsProcessingAudio(true);
        try {
          const processed = await processRecordedHumanAudio(rawBlob, autoTrimSilence);
          setRecordedUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return processed.wavUrl;
          });
          setRecordedMeta({
            originalSec: processed.originalDurationSec,
            finalSec: processed.finalDurationSec,
            removedSec: processed.removedSec,
          });
        } catch (err) {
          // Fallback to raw recorded blob URL if decodeAudioData is restricted
          const rawUrl = URL.createObjectURL(rawBlob);
          setRecordedUrl(rawUrl);
          setMicError(
            err instanceof Error
              ? err.message
              : uiLang === 'en'
                ? 'Saved raw recording (silence trimming skipped).'
                : 'تم حفظ التسجيل الخام (تعذر قص الصمت تلقائياً).'
          );
        } finally {
          setIsProcessingAudio(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(150);
      recStartRef.current = performance.now();
      setRecElapsedSec(0);
      setIsRecording(true);

      timerRef.current = window.setInterval(() => {
        const elapsed = (performance.now() - recStartRef.current) / 1000;
        setRecElapsedSec(elapsed);
      }, 80);
    } catch (err) {
      setMicError(
        err instanceof Error
          ? err.message
          : uiLang === 'en'
            ? 'Could not access microphone. Check browser permissions.'
            : 'تعذر الوصول للميكروفون. تأكد من منح الإذن في المتصفح.'
      );
    }
  };

  const handleStartWithCountdown = () => {
    if (isRecording || countdown !== null) return;
    setMicError(null);
    setCountdown(3);
    let step = 3;
    const iv = window.setInterval(() => {
      step -= 1;
      if (step <= 0) {
        window.clearInterval(iv);
        setCountdown(null);
        void beginActualRecording();
      } else {
        setCountdown(step);
      }
    }, 850);
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleGenerateTtsDraft = async () => {
    if (isGeneratingTts) return;
    setIsGeneratingTts(true);
    setTtsError(null);
    try {
      const res = await generateSingleTrackTtsDraft(scenes, contentLang, selectedVoice);
      setTtsUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return res.wavUrl;
      });
      setTtsDuration(res.durationSec);
    } catch (err) {
      setTtsError(
        err instanceof Error
          ? err.message
          : uiLang === 'en'
            ? 'TTS preview failed.'
            : 'تعذر توليد المعاينة الصوتية.'
      );
    } finally {
      setIsGeneratingTts(false);
    }
  };

  const downloadUrl = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="bg-[#0E1016] border border-[#D4AF37]/25 rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-sm sm:text-base font-extrabold text-[#F5F2E8] flex items-center gap-2">
            <Mic className="w-4 h-4 text-[#D4AF37]" />
            <span>
              {uiLang === 'en'
                ? 'CEO Human Voiceover Studio & Synced Teleprompter'
                : 'استوديو الصوت البشري المدمج (وضع التلقين السريع)'}
            </span>
          </h4>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            {uiLang === 'en'
              ? 'Read naturally with Laith’s delivery cues, auto-trim dead air, or audition a 1.10x zero-gap TTS draft.'
              : 'اقرأ بصوتك الطبيعي مع إشارات الأداء الصوتي، قصّ الصمت تلقائياً، أو استمع لمسودة TTS متصلة بسرعة 1.10x.'}
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-[#D1D5DB] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={autoTrimSilence}
            onChange={(e) => setAutoTrimSilence(e.target.checked)}
            className="w-4 h-4 accent-[#D4AF37] rounded"
          />
          <Scissors className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span>
            {uiLang === 'en' ? 'Auto-Trim Silence (Web Audio)' : 'قص الصمت تلقائياً (Web Audio)'}
          </span>
        </label>
      </div>

      {/* Synced Teleprompter Display */}
      <div
        dir={contentLang === 'ar' ? 'rtl' : 'ltr'}
        className="relative bg-[#07080B] border border-[#D4AF37]/20 rounded-xl p-4 sm:p-5 space-y-3 max-h-[280px] overflow-y-auto"
      >
        {countdown !== null && (
          <div className="absolute inset-0 z-10 bg-[#0A0B0E]/90 backdrop-blur-sm flex flex-col items-center justify-center rounded-xl">
            <span className="text-xs font-bold text-[#D4AF37] mb-1">
              {uiLang === 'en' ? 'Get ready to speak...' : 'استعد للقراءة...'}
            </span>
            <span className="text-6xl font-black text-[#F5F2E8] font-mono-tabular">
              {countdown}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between text-[11px] text-[#8B93A1] font-mono-tabular pb-2 border-b border-white/5">
          <span>
            {uiLang === 'en' ? 'SYNCED TELEPROMPTER' : 'شاشة التلقين المتزامنة'} ·{' '}
            {contentLang.toUpperCase()}
          </span>
          <span>
            {activeTimeSec.toFixed(1)}s / {totalDuration.toFixed(1)}s
          </span>
        </div>

        {scenes.map((sc, idx) => {
          const isActive = idx === activeSceneIdx && (isRecording || playheadSec > 0);
          const cue = contentLang === 'en' ? sc.deliveryCueEN : sc.deliveryCueAR;
          const line = contentLang === 'en' ? sc.voiceEN : sc.voiceAR;
          return (
            <div
              key={`${sc.startSec}-${idx}`}
              className={`rounded-lg p-3 transition-colors ${
                isActive
                  ? 'bg-[#D4AF37]/15 border border-[#D4AF37]/50'
                  : 'bg-[#12141A]/70 border border-transparent'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                <span className="font-bold text-[#F59E0B]">{cue}</span>
                <span className="text-[#7D8596] font-mono-tabular">
                  {sc.startSec.toFixed(1)}s – {sc.endSec.toFixed(1)}s
                </span>
              </div>
              <p
                className={`text-base sm:text-lg font-extrabold leading-relaxed ${
                  isActive ? 'text-[#FFFDF5]' : 'text-[#E5E7EB]'
                }`}
              >
                {line}
              </p>
            </div>
          );
        })}
      </div>

      {/* Controls: Record Human Voice + 1.10x Single-Track TTS Draft */}
      <div className="flex flex-wrap items-center gap-2.5">
        {!isRecording ? (
          <button
            type="button"
            data-testid="hq-record-voice-btn"
            disabled={countdown !== null || isProcessingAudio}
            onClick={handleStartWithCountdown}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#EF4444] hover:bg-[#DC2626] disabled:opacity-50 text-white font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
          >
            <Mic className="w-4 h-4" />
            <span>
              {uiLang === 'en' ? 'Record Human Voice (3..2..1)' : 'تسجيل صوت بشري (3..2..1)'}
            </span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="hq-stop-voice-btn"
            onClick={handleStopRecording}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0A0B0E] font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
          >
            <Square className="w-4 h-4 fill-current" />
            <span className="font-mono-tabular">
              {uiLang === 'en'
                ? `Stop Recording (${recElapsedSec.toFixed(1)}s)`
                : `إيقاف التسجيل (${recElapsedSec.toFixed(1)}ث)`}
            </span>
          </button>
        )}

        <select
          aria-label={uiLang === 'en' ? 'Select Gemini TTS voice' : 'اختيار صوت Gemini TTS'}
          value={selectedVoice}
          disabled={isGeneratingTts}
          onChange={(e) => setSelectedVoice(e.target.value as GeminiTtsVoiceId)}
          className="min-h-[44px] px-3 rounded-xl bg-[#0A0B0E] border border-[#D4AF37]/30 text-xs font-semibold text-[#F5F2E8] focus:border-[#D4AF37] focus:outline-none disabled:opacity-50"
        >
          {GEMINI_TTS_VOICES.map((v) => (
            <option key={v.id} value={v.id}>
              {uiLang === 'en' ? v.enLabel : v.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          data-testid="hq-tts-draft-btn"
          disabled={isGeneratingTts}
          onClick={() => void handleGenerateTtsDraft()}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1A1E28] hover:bg-[#232836] disabled:opacity-50 border border-[#D4AF37]/35 text-[#F3D878] font-bold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
        >
          <Wand2 className="w-4 h-4" />
          <span>
            {isGeneratingTts
              ? uiLang === 'en'
                ? 'Generating 1.10x 0ms-Gap Draft...'
                : 'جاري توليد مسودة متصلة 1.10x...'
              : uiLang === 'en'
                ? 'Quick TTS Draft (1.10x · 0ms Gap)'
                : 'معاينة صوتية TTS سريعة (1.10x بدون سكتات)'}
          </span>
        </button>
      </div>

      {micError && (
        <p className="text-xs text-[#FCA5A5] bg-[#241215] border border-[#EF4444]/35 rounded-lg px-3 py-2">
          {micError}
        </p>
      )}
      {ttsError && (
        <p className="text-xs text-[#FCA5A5] bg-[#241215] border border-[#EF4444]/35 rounded-lg px-3 py-2">
          {ttsError}
        </p>
      )}

      {/* Recorded Human Voice Playback + Download */}
      {recordedUrl && (
        <div className="p-3.5 rounded-xl bg-[#121916] border border-[#10B981]/35 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#34D399] inline-flex items-center gap-1.5">
              <Play className="w-3.5 h-3.5" />
              {uiLang === 'en' ? 'CEO Human Recording Ready' : 'تسجيل الصوت البشري جاهز للتركيب'}
            </span>
            {recordedMeta && (
              <span className="text-[#9CA3AF] font-mono-tabular">
                {recordedMeta.finalSec.toFixed(1)}s
                {recordedMeta.removedSec > 0.05 &&
                  (uiLang === 'en'
                    ? ` (trimmed ${recordedMeta.removedSec.toFixed(1)}s dead air)`
                    : ` (تم قص ${recordedMeta.removedSec.toFixed(1)}ث صمت)`)}
              </span>
            )}
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <audio
              ref={audioPlayerRef}
              controls
              src={recordedUrl}
              onTimeUpdate={(e) => setPlayheadSec(e.currentTarget.currentTime)}
              onEnded={() => setPlayheadSec(0)}
              className="flex-1 h-9"
            />
            <button
              type="button"
              onClick={() =>
                downloadUrl(recordedUrl, `${project.id}-ceo-voice-${contentLang}.wav`)
              }
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#10B981] hover:bg-[#059669] text-[#05140E] font-extrabold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{uiLang === 'en' ? 'Download WAV' : 'تحميل WAV'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Single-Track 1.10x TTS Draft Playback + Download */}
      {ttsUrl && (
        <div className="p-3.5 rounded-xl bg-[#161510] border border-[#D4AF37]/35 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#F3D878] inline-flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5" />
              {uiLang === 'en'
                ? 'Single Merged TTS Draft (1.10x · 0ms Inter-Scene Gap)'
                : 'مسودة TTS مدمجة بمسار واحد (1.10x · فاصل 0ms)'}
            </span>
            {ttsDuration !== null && (
              <span className="text-[#9CA3AF] font-mono-tabular">{ttsDuration.toFixed(1)}s</span>
            )}
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <audio
              controls
              src={ttsUrl}
              onTimeUpdate={(e) => setPlayheadSec(e.currentTarget.currentTime)}
              onEnded={() => setPlayheadSec(0)}
              className="flex-1 h-9"
            />
            <button
              type="button"
              onClick={() =>
                downloadUrl(ttsUrl, `${project.id}-tts-draft-1.10x-${contentLang}.wav`)
              }
              className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#E2C15A] text-[#0A0B0E] font-extrabold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{uiLang === 'en' ? 'Download Draft WAV' : 'تحميل المسودة WAV'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
