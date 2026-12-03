import React from 'react';
import { KeyRound, ShieldCheck, X } from 'lucide-react';
import { type TtsProvider, maskGeminiKeySuffix, parseGeminiApiKeys } from '../audio/ttsEngine';
import { getTheme } from '../engine/themes';
import { useStudioStore } from '../store/useStudioStore';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, onClose }) => {
  const { project, ttsConfig, updateTtsConfig, pushToast } = useStudioStore();
  const theme = getTheme(project.themeId);
  const parsedGeminiKeys = parseGeminiApiKeys(ttsConfig.geminiApiKey);
  const maskedSuffixes = parsedGeminiKeys.map(maskGeminiKeySuffix).join(' • ');

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#242B27] bg-[#111513]">
        <div className="flex items-center justify-between border-b border-[#242B27] px-5 py-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#C9F73A]" />
            <h2 id="settings-modal-title" className="text-base font-bold text-[#F4F7F5]">
              إعدادات محركات التعليق الصوتي وتدوير المفاتيح
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الإعدادات"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#242B27] text-[#B5BDB8] hover:text-[#F4F7F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col gap-4 p-5">
          {/* Provider Selector */}
          <div>
            <span className="block text-xs font-semibold text-[#B5BDB8]">مزوّد الصوت الافتراضي</span>
            <div className="mt-2 grid grid-cols-3 gap-1.5 rounded-lg bg-[#0B0D0C] p-1">
              {(
                [
                  { id: 'gemini', label: 'Gemini TTS' },
                  { id: 'elevenlabs', label: 'ElevenLabs' },
                  { id: 'openai', label: 'OpenAI TTS' },
                ] as Array<{ id: TtsProvider; label: string }>
              ).map((p) => {
                const active = ttsConfig.provider === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => updateTtsConfig({ provider: p.id })}
                    className={`rounded-md py-2 text-xs font-semibold ${
                      active ? 'text-[#0B0D0C]' : 'text-[#8A948E]'
                    }`}
                    style={active ? { backgroundColor: theme.accent } : undefined}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Gemini Multi-Key Rotation Settings (Direct Client-Side Browser Fetch) */}
          <div className="flex flex-col gap-2 border-t border-[#1E2420] pt-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-[#F4F7F5]">
                Gemini TTS (توليد مباشر من المتصفح + تدوير المفاتيح)
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-md border border-[#242B27] bg-[#0B0D0C] px-2 py-0.5 text-[10px] font-semibold ${
                  parsedGeminiKeys.length > 0 ? 'text-[#C9F73A]' : 'text-[#FACC15]'
                }`}
              >
                <ShieldCheck className="h-3 w-3" />
                {parsedGeminiKeys.length > 0
                  ? `${parsedGeminiKeys.length} مفاتيح نشطة (${maskedSuffixes})`
                  : 'مطلوب مفتاح مخصص'}
              </span>
            </div>
            <p className="text-[11px] leading-relaxed text-[#8A948E]">
              أدخل مفتاحاً أو عدة مفاتيح Gemini API (مفتاح في كل سطر أو مفصولة بفواصل). يتم التوليد مباشرة من المتصفح (Client-side) بدون الحاجة لخادم /api مع تدوير تلقائي بين المفاتيح والنماذج عند خطأ 429.
            </p>
            <label htmlFor="key-gemini" className="text-[11px] text-[#B5BDB8]">
              مفاتيح Gemini API المخصصة (تُحفظ محلياً في المتصفح للتوليد المباشر)
            </label>
            <textarea
              id="key-gemini"
              rows={3}
              dir="ltr"
              value={ttsConfig.geminiApiKey}
              onChange={(e) => updateTtsConfig({ geminiApiKey: e.target.value })}
              placeholder={'AIzaSy... (Key 1)\nAIzaSy... (Key 2)\nأدخل مفتاحاً أو أكثر للتوليد المباشر من المتصفح'}
              className="font-mono-tabular rounded-lg border border-[#242B27] bg-[#0B0D0C] px-3 py-2 text-xs text-[#F4F7F5] focus:border-[#C9F73A] focus:outline-none"
            />
          </div>

          {/* ElevenLabs Settings */}
          <div className="flex flex-col gap-2 border-t border-[#1E2420] pt-3">
            <div className="text-xs font-bold text-[#F4F7F5]">ElevenLabs (eleven_multilingual_v2)</div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="key-eleven" className="text-[11px] text-[#B5BDB8]">
                  ElevenLabs Key
                </label>
                <input
                  id="key-eleven"
                  type="password"
                  dir="ltr"
                  value={ttsConfig.elevenLabsApiKey}
                  onChange={(e) => updateTtsConfig({ elevenLabsApiKey: e.target.value })}
                  placeholder="sk_..."
                  className="mt-1 w-full rounded-lg border border-[#242B27] bg-[#0B0D0C] px-3 py-2 text-xs text-[#F4F7F5]"
                />
              </div>
              <div>
                <label htmlFor="voice-eleven" className="text-[11px] text-[#B5BDB8]">
                  Custom Voice ID
                </label>
                <input
                  id="voice-eleven"
                  type="text"
                  dir="ltr"
                  value={ttsConfig.elevenLabsVoiceId}
                  onChange={(e) => updateTtsConfig({ elevenLabsVoiceId: e.target.value })}
                  className="font-mono-tabular mt-1 w-full rounded-lg border border-[#242B27] bg-[#0B0D0C] px-3 py-2 text-xs text-[#F4F7F5]"
                />
              </div>
            </div>
          </div>

          {/* OpenAI Settings */}
          <div className="flex flex-col gap-2 border-t border-[#1E2420] pt-3">
            <div className="text-xs font-bold text-[#F4F7F5]">OpenAI TTS (gpt-4o-mini-tts · onyx)</div>
            <input
              aria-label="OpenAI Key"
              type="password"
              dir="ltr"
              value={ttsConfig.openAiApiKey}
              onChange={(e) => updateTtsConfig({ openAiApiKey: e.target.value })}
              placeholder="sk-..."
              className="rounded-lg border border-[#242B27] bg-[#0B0D0C] px-3 py-2 text-xs text-[#F4F7F5]"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              pushToast('تم حفظ إعدادات الصوت وتدوير المفاتيح محلياً', 'success');
              onClose();
            }}
            className="mt-1 w-full rounded-xl py-2.5 text-sm font-bold text-[#0B0D0C]"
            style={{ backgroundColor: theme.accent }}
          >
            حفظ وإغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
