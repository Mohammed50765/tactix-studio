import React, { useRef, useState } from 'react';
import { AlertCircle, Mic, Music, Square, Upload, Volume2, Wand2, X } from 'lucide-react';
import { type ActiveMicSession, startMicRecording } from '../../audio/micRecorder';
import { prepareArabicForTTS } from '../../audio/pacingFormatter';
import { generateAllScenes, synthesizeSceneNarration } from '../../audio/ttsEngine';
import { getTheme } from '../../engine/themes';
import { useStudioStore } from '../../store/useStudioStore';

export const AudioTab: React.FC = () => {
  const {
    project,
    selectedSceneId,
    ttsConfig,
    updateTtsConfig,
    broadcastEqEnabled,
    setBroadcastEqEnabled,
    sfxEnabled,
    setSfxEnabled,
    attachAudioToScene,
    attachMusicTrack,
    commitProject,
    pushToast,
  } = useStudioStore();

  const [isGenerating, setIsGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState<{ current: number; total: number } | null>(null);
  const [ttsErrorBanner, setTtsErrorBanner] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const micRef = useRef<ActiveMicSession | null>(null);

  const scene = project.scenes.find((s) => s.id === selectedSceneId) ?? project.scenes[0];
  const theme = getTheme(project.themeId);

  const handleGenerateAll = async (): Promise<void> => {
    if (isGenerating) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setTtsErrorBanner(null);
    setGenProgress({ current: 0, total: project.scenes.length });

    let syncedCount = 0;

    try {
      await generateAllScenes(
        project,
        ttsConfig,
        (info) => setGenProgress({ current: info.current, total: info.total }),
        controller.signal,
        {
          onSceneReady: async (sceneId, res) => {
            if (!res.blob || res.skipped) return;
            await attachAudioToScene(sceneId, res.blob, 'tts', res.textHash, res.audioBlobId);
            syncedCount += 1;
          },
        }
      );

      pushToast(
        syncedCount > 0
          ? `تم توليد ومزامنة التعليق الصوتي لـ ${syncedCount} مشاهد تلقائياً`
          : 'لا توجد نصوص قابلة للتوليد في المشاهد الحالية',
        syncedCount > 0 ? 'success' : 'info'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '[TTS/ERROR] فشل توليد التعليق الصوتي';
      setTtsErrorBanner(msg);
      pushToast(msg, 'error');
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
      setGenProgress(null);
    }
  };

  const handleGenerateCurrentScene = async (): Promise<void> => {
    if (!scene || isGenerating) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setTtsErrorBanner(null);
    try {
      const res = await synthesizeSceneNarration(scene.narrationText, ttsConfig, controller.signal, {
        fallbackTitle: scene.title,
      });
      if (res.skipped || !res.blob) {
        pushToast('المشهد لا يحتوي على نص منطوق فتم تخطيه بأمان', 'info');
        return;
      }
      await attachAudioToScene(scene.id, res.blob, 'tts', res.textHash, res.audioBlobId);
      pushToast(
        res.fromCache
          ? 'تم استرجاع الصوت من الكاش ومزامنة المشهد'
          : 'تم توليد صوت المشهد وقفل التوقيت تلقائياً',
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '[TTS/ERROR] فشل توليد صوت المشهد';
      setTtsErrorBanner(msg);
      pushToast(msg, 'error');
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
    }
  };

  const handleToggleMic = async (): Promise<void> => {
    if (!scene) return;
    if (isRecording && micRef.current) {
      try {
        const blob = await micRef.current.stop();
        micRef.current = null;
        setIsRecording(false);
        await attachAudioToScene(scene.id, blob, 'mic', `mic-${Date.now()}`);
        pushToast('تم تسجيل صوتك وقفل مدة المشهد بالتزامن التام', 'success');
      } catch (err) {
        micRef.current?.cancel();
        micRef.current = null;
        setIsRecording(false);
        pushToast(
          err instanceof Error ? err.message : 'فشل حفظ التسجيل الصوتي [MIC/ERROR]',
          'error'
        );
      }
      return;
    }

    try {
      const session = await startMicRecording();
      micRef.current = session;
      setIsRecording(true);
      pushToast('جاري التسجيل... اضغط إيقاف عند الانتهاء', 'info');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'تعذر الوصول إلى الميكروفون [MIC/PERMISSION_DENIED]',
        'error'
      );
    }
  };

  const handleImportVoice = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    if (!file || !scene) return;
    try {
      await attachAudioToScene(scene.id, file, 'import', `imp-${Date.now()}`);
      pushToast('تم استيراد الملف الصوتي ومزامنته مع المشهد', 'success');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'تعذر فك ترميز الملف الصوتي [AUDIO/DECODE_ERROR]',
        'error'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleMusicUpload = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await attachMusicTrack(file);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'تعذر إرفاق الموسيقى [AUDIO/MUSIC_ERROR]',
        'error'
      );
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-sm font-bold text-[#F4F7F5]">التعليق الصوتي الوثائقي والمكساج</h2>
        <p className="mt-1 text-xs text-[#8A948E]">
          إعداد «الراوي التكتيكي العميق» مع معالجة Broadcast EQ ومزامنة قفل زمني تلقائية.
        </p>
      </div>

      {/* Primary One-Click Full Reel AI Voiceover */}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => void handleGenerateAll()}
          disabled={isGenerating}
          className="flex w-full items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-bold text-[#0B0D0C] transition-opacity disabled:opacity-50"
          style={{ backgroundColor: theme.accent }}
        >
          <Wand2 className="h-4 w-4" />
          <span>توليد الصوت لجميع المشاهد تلقائياً</span>
        </button>

        {isGenerating && genProgress && (
          <div className="flex items-center gap-2 rounded-lg border border-[#242B27] bg-[#141916] p-2.5">
            <div className="flex-1">
              <div className="mb-1 flex justify-between text-[11px] text-[#B5BDB8]">
                <span>جاري التوليد...</span>
                <span className="font-mono-tabular">
                  {genProgress.current} / {genProgress.total}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[#242B27]">
                <div
                  className="h-full transition-all"
                  style={{
                    width: `${Math.round((genProgress.current / Math.max(1, genProgress.total)) * 100)}%`,
                    backgroundColor: theme.accent,
                  }}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              aria-label="إلغاء توليد الصوت"
              className="rounded-md border border-[#3A2529] px-2 py-1 text-[11px] text-[#FF455E]"
            >
              إلغاء
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleGenerateCurrentScene()}
          disabled={isGenerating || !scene}
          className="w-full rounded-lg border border-[#242B27] bg-[#141916] py-2 text-xs font-medium text-[#E4EAE6] hover:border-[#3A443E] disabled:opacity-40"
        >
          توليد صوت المشهد الحالي فقط
        </button>

        {ttsErrorBanner && (
          <div
            role="alert"
            data-testid="tts-error-badge"
            className="flex items-start justify-between gap-2 rounded-lg border border-[#FF455E]/40 bg-[#1B1013] p-2.5 text-[11px] leading-relaxed text-[#FDA4AF]"
          >
            <div className="flex items-start gap-1.5">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF455E]" />
              <span className="break-words">{ttsErrorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setTtsErrorBanner(null)}
              aria-label="إخفاء رسالة الخطأ"
              className="shrink-0 opacity-75 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Quick Gemini Documentary Voice Switch */}
      <div className="border-t border-[#1E2420] pt-3">
        <div className="mb-2 flex items-center justify-between text-xs">
          <span className="font-semibold text-[#B5BDB8]">صوت الراوي (Gemini TTS)</span>
          <span className="font-mono-tabular text-[11px] text-[#8A948E]">{ttsConfig.provider}</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {(['Charon', 'Orus', 'Fenrir'] as const).map((voice) => {
            const active = ttsConfig.geminiVoice === voice;
            return (
              <button
                key={voice}
                type="button"
                onClick={() => updateTtsConfig({ provider: 'gemini', geminiVoice: voice })}
                className={`rounded-lg border py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[#C9F73A] bg-[#C9F73A]/15 text-[#C9F73A]'
                    : 'border-[#242B27] bg-[#141916] text-[#B5BDB8]'
                }`}
              >
                {voice}
              </button>
            );
          })}
        </div>
        {scene && (
          <div className="mt-2.5 rounded-lg bg-[#0B0D0C] p-2.5 text-[11px] leading-relaxed text-[#8A948E]">
            <span className="font-semibold text-[#D0D8D3]">معاينة الإيقاع الدرامي: </span>
            {prepareArabicForTTS(scene.narrationText, scene.title) || '—'}
          </div>
        )}
      </div>

      {/* Studio Broadcast EQ + Procedural SFX Toggles */}
      <div className="flex flex-col gap-2.5 border-t border-[#1E2420] pt-3">
        <label className="flex cursor-pointer items-center justify-between text-xs text-[#E4EAE6]">
          <span className="flex items-center gap-2">
            <Volume2 className="h-3.5 w-3.5 text-[#C9F73A]" />
            معالجة استوديو عميقة (Broadcast EQ)
          </span>
          <input
            type="checkbox"
            checked={broadcastEqEnabled}
            onChange={(e) => setBroadcastEqEnabled(e.target.checked)}
            className="accent-[#C9F73A]"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between text-xs text-[#E4EAE6]">
          <span>المؤثرات الصوتية التكتيكية (Procedural SFX)</span>
          <input
            type="checkbox"
            checked={sfxEnabled}
            onChange={(e) => setSfxEnabled(e.target.checked)}
            className="accent-[#C9F73A]"
          />
        </label>
      </div>

      {/* Zero-API Modes: Live Mic Recorder + External Audio Import */}
      <div className="flex flex-col gap-2 border-t border-[#1E2420] pt-3">
        <div className="text-xs font-semibold text-[#B5BDB8]">وضع مجاني بدون API (ميكروفون / استيراد)</div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleToggleMic()}
            className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold transition-colors ${
              isRecording
                ? 'border-[#FF455E] bg-[#FF455E]/15 text-[#FF455E]'
                : 'border-[#242B27] bg-[#141916] text-[#F4F7F5] hover:border-[#3A443E]'
            }`}
          >
            {isRecording ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            <span>{isRecording ? 'إيقاف التسجيل' : 'تسجيل بصوتك'}</span>
          </button>

          <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#242B27] bg-[#141916] py-2 text-xs font-semibold text-[#F4F7F5] hover:border-[#3A443E]">
            <Upload className="h-3.5 w-3.5" />
            <span>استيراد MP3/WAV</span>
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => void handleImportVoice(e)}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Background Music with Start Trim + Auto-Ducking */}
      <div className="flex flex-col gap-2.5 border-t border-[#1E2420] pt-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#B5BDB8]">
            <Music className="h-3.5 w-3.5" />
            موسيقى خلفية (Auto-Duck -16dB)
          </span>
          {project.music && (
            <button
              type="button"
              onClick={() => commitProject((p) => ({ ...p, music: undefined }))}
              aria-label="إزالة الموسيقى الخلفية"
              className="text-[#8A948E] hover:text-[#FF455E]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#344039] bg-[#141916] py-2.5 text-xs text-[#D0D8D3] hover:border-[#C9F73A]">
          <Upload className="h-3.5 w-3.5" />
          <span>{project.music ? 'تغيير الموسيقى الخلفية' : 'رفع ملف موسيقى (MP3/WAV)'}</span>
          <input
            type="file"
            accept="audio/*"
            onChange={(e) => void handleMusicUpload(e)}
            className="hidden"
          />
        </label>

        {project.music && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="music-offset" className="block text-[11px] text-[#8A948E]">
                قص البداية (ثانية)
              </label>
              <input
                id="music-offset"
                type="number"
                min={0}
                max={600}
                step={1}
                value={project.music.startOffsetSec}
                onChange={(e) =>
                  commitProject((p) =>
                    p.music
                      ? { ...p, music: { ...p.music, startOffsetSec: Math.max(0, Number(e.target.value) || 0) } }
                      : p
                  )
                }
                className="font-mono-tabular mt-1 w-full rounded-lg border border-[#242B27] bg-[#141916] px-2.5 py-1.5 text-xs text-[#F4F7F5]"
              />
            </div>
            <div>
              <label htmlFor="music-vol" className="block text-[11px] text-[#8A948E]">
                مستوى الصوت (dB)
              </label>
              <input
                id="music-vol"
                type="number"
                min={-36}
                max={0}
                step={1}
                value={project.music.volumeDb}
                onChange={(e) =>
                  commitProject((p) =>
                    p.music
                      ? { ...p, music: { ...p.music, volumeDb: Math.min(0, Math.max(-36, Number(e.target.value) || -14)) } }
                      : p
                  )
                }
                className="font-mono-tabular mt-1 w-full rounded-lg border border-[#242B27] bg-[#141916] px-2.5 py-1.5 text-xs text-[#F4F7F5]"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
