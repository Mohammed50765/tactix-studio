import React, { useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  KeyRound,
  PlugZap,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { loadStoredByokKeys, saveStoredByokKeys, StoredByokKeys } from '../aiProvider';
import {
  AIProviderType,
  DEFAULT_PILLAR_DISTRIBUTION,
  FactoryBackupBundle,
  FactorySettings,
  PILLAR_LABELS,
  PillarId,
  ProviderConnectionStatus,
} from '../types';

interface SettingsModalProps {
  open: boolean;
  settings: FactorySettings;
  connectionStatus: ProviderConnectionStatus;
  onClose: () => void;
  onSaveSettings: (next: FactorySettings) => void;
  onTestConnection: (provider: AIProviderType, keys: StoredByokKeys) => Promise<void>;
  onExportJson: () => void;
  onExportCsv: () => void;
  onExportMarkdown: () => void;
  onImportJson: (bundle: FactoryBackupBundle, mode: 'merge' | 'replace') => Promise<void>;
}

const PILLAR_KEYS = Object.keys(PILLAR_LABELS) as PillarId[];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  connectionStatus,
  onClose,
  onSaveSettings,
  onTestConnection,
  onExportJson,
  onExportCsv,
  onExportMarkdown,
  onImportJson,
}) => {
  const [localSettings, setLocalSettings] = useState<FactorySettings>(settings);
  const [byokKeys, setByokKeys] = useState<StoredByokKeys>(() => loadStoredByokKeys());
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [testingConn, setTestingConn] = useState(false);

  if (!open) return null;

  const totalPillarPct = PILLAR_KEYS.reduce(
    (sum, k) => sum + (localSettings.pillarDistribution[k] ?? 0),
    0
  );

  const handlePillarChange = (pillar: PillarId, val: number) => {
    setLocalSettings((prev) => ({
      ...prev,
      pillarDistribution: {
        ...prev.pillarDistribution,
        [pillar]: Math.max(0, Math.min(60, val)),
      },
    }));
  };

  const handleSaveAll = () => {
    saveStoredByokKeys(byokKeys);
    onSaveSettings({ ...localSettings, updatedAt: Date.now() });
    onClose();
  };

  const handleRunConnectionTest = async () => {
    saveStoredByokKeys(byokKeys);
    setTestingConn(true);
    try {
      await onTestConnection(localSettings.provider, byokKeys);
    } finally {
      setTestingConn(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportMessage(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as FactoryBackupBundle;
      await onImportJson(parsed, importMode);
      setImportMessage(`تم استيراد النسخة الاحتياطية بنجاح (${parsed.ideas?.length ?? 0} فكرة).`);
    } catch (err) {
      setImportMessage(err instanceof Error ? err.message : 'ملف JSON غير صالح.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="إعدادات محرك MAYDAN والنسخ الاحتياطي"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-[#11151B] border border-[#242B36] rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-6">
        <div className="flex items-center justify-between border-b border-[#1E242E] pb-4">
          <div>
            <h2 className="text-lg font-extrabold text-[#F3F3EE]">
              الإعدادات، التشغيل المزدوج (Offline / BYOK)، والنسخ الاحتياطي
            </h2>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              كل البيانات محفوظة محلياً في المتصفح (IndexedDB) وقابلة للعمل على Cloudflare Pages للأبد.
            </p>
          </div>
          <button
            type="button"
            aria-label="إغلاق الإعدادات"
            onClick={onClose}
            className="p-2 rounded-lg text-[#9CA3AF] hover:text-[#F3F3EE] hover:bg-[#1A2029]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1. Dual-Mode Forever Engine + Honest Connection Status */}
        <section className="space-y-3">
          <h3 className="text-sm font-extrabold text-[#F5B700] flex items-center gap-1.5">
            <KeyRound className="w-4 h-4" />
            نظام التشغيل المزدوج (AIProviderAdapter)
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#0D1015] border border-[#1E242E] space-y-1">
              <div className="font-bold text-[#4ADE80] flex items-center gap-1.5">
                <WifiOff className="w-3.5 h-3.5" />
                يعمل 100% أوفلاين للأبد (بدون أي مفتاح API):
              </div>
              <p className="text-[#9CA3AF] leading-relaxed">
                بنك الأفكار (+2,000 فكرة)، القرعة التكتيكية، فحص التكرار (5 أبعاد)، بوابة الدقة، التقييم، Hook Lab، حزمة الـ 18 بنداً، محرك الـ 3D (32 حركة)، المزامنة الصوتية برفع MP3/WAV، وتصدير MP4 و JSON/CSV/Markdown.
              </p>
            </div>
            <div className="p-3 rounded-lg bg-[#0D1015] border border-[#1E242E] space-y-1">
              <div className="font-bold text-[#F5B700] flex items-center gap-1.5">
                <PlugZap className="w-3.5 h-3.5" />
                يحتاج مفتاح API مجاني اختياري (BYOK) في المتصفح فقط:
              </div>
              <p className="text-[#9CA3AF] leading-relaxed">
                تحسين الهوك دلالياً بالذكاء الاصطناعي وتوليد التعليق الصوتي المباشر بصوت Orus عبر Gemini API. يُحفظ المفتاح في متصفحك فقط ولا يُكتب في الكود أبداً.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-[#9CA3AF]">المزوّد النشط</span>
              <select
                value={localSettings.provider}
                onChange={(e) =>
                  setLocalSettings((prev) => ({
                    ...prev,
                    provider: e.target.value as AIProviderType,
                  }))
                }
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#F3F3EE]"
              >
                <option value="offline">الوضع المحلي الدائم (100% Offline — موصى به للأبد)</option>
                <option value="gemini">Gemini API (BYOK / Orus TTS)</option>
                <option value="openai">OpenAI API (BYOK اختياري)</option>
                <option value="anthropic">Anthropic API (BYOK اختياري)</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#9CA3AF]">الصوت المفضل عند تفعيل TTS</span>
              <select
                value={localSettings.preferredTtsVoice}
                onChange={(e) =>
                  setLocalSettings((prev) => ({
                    ...prev,
                    preferredTtsVoice: e.target.value as FactorySettings['preferredTtsVoice'],
                  }))
                }
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#F3F3EE]"
              >
                <option value="Orus">Orus — حازم وسريع (الافتراضي)</option>
                <option value="Fenrir">Fenrir — عميق وحماسي</option>
                <option value="Charon">Charon — هادئ ورزين</option>
                <option value="Puck">Puck — شبابي نشيط</option>
              </select>
            </label>
          </div>

          {localSettings.provider !== 'offline' && (
            <label className="block space-y-1">
              <span className="text-xs text-[#9CA3AF]">
                مفتاح {localSettings.provider.toUpperCase()} API الشخصي (يُحفظ في متصفحك فقط)
              </span>
              <input
                type="password"
                autoComplete="off"
                value={
                  localSettings.provider === 'gemini'
                    ? byokKeys.gemini ?? ''
                    : localSettings.provider === 'openai'
                      ? byokKeys.openai ?? ''
                      : byokKeys.anthropic ?? ''
                }
                onChange={(e) => {
                  const val = e.target.value;
                  setByokKeys((prev) => ({
                    ...prev,
                    [localSettings.provider]: val,
                  }));
                }}
                placeholder="الصق مفتاحك الشخصي هنا (لن يُرفع لأي مستودع كود)..."
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs font-mono-tabular text-[#F3F3EE]"
              />
            </label>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-[#0D1015] border border-[#1E242E]">
            <div className="text-xs space-y-0.5 flex-1">
              <div className="font-bold text-[#F3F3EE]">
                الحالة الحقيقية للاتصال:{' '}
                <span
                  className={
                    connectionStatus.state === 'connected-byok' ||
                    connectionStatus.state === 'connected-server' ||
                    connectionStatus.state === 'offline-ready'
                      ? 'text-[#4ADE80]'
                      : connectionStatus.state === 'error'
                        ? 'text-[#F87171]'
                        : 'text-[#F5B700]'
                  }
                >
                  {connectionStatus.state === 'offline-ready'
                    ? 'أوفلاين محلي 100%'
                    : connectionStatus.state === 'connected-byok'
                      ? 'متصل بمفتاحك الخاص (BYOK)'
                      : connectionStatus.state === 'connected-server'
                        ? 'متصل عبر الخادم'
                        : connectionStatus.state === 'error'
                          ? 'غير متصل'
                          : 'لم يتم الاختبار بعد'}
                </span>
              </div>
              <p className="text-[#9CA3AF]">{connectionStatus.message}</p>
            </div>
            <button
              type="button"
              disabled={testingConn}
              onClick={handleRunConnectionTest}
              className="px-3.5 py-2 rounded-lg bg-[#1A2431] border border-[#2B3B4F] hover:border-[#F5B700] text-xs font-bold text-[#F3F3EE] whitespace-nowrap"
            >
              {testingConn ? 'جاري الفحص...' : 'اختبار الاتصال الحقيقي'}
            </button>
          </div>
        </section>

        {/* 2. Viral Matrix 7-Pillar Adjustable Percentages */}
        <section className="space-y-3 pt-4 border-t border-[#1E242E]">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-[#F3F3EE]">
              توزيع مصفوفة المحتوى (7 أعمدة تكتيكية)
            </h3>
            <div className="flex items-center gap-3 text-xs">
              <span
                className={`font-mono-tabular font-bold ${
                  totalPillarPct === 100 ? 'text-[#4ADE80]' : 'text-[#F5B700]'
                }`}
              >
                المجموع: {totalPillarPct}%
              </span>
              <button
                type="button"
                onClick={() =>
                  setLocalSettings((prev) => ({
                    ...prev,
                    pillarDistribution: { ...DEFAULT_PILLAR_DISTRIBUTION },
                  }))
                }
                className="text-[#9CA3AF] hover:text-[#F3F3EE] underline"
              >
                استعادة النسب الافتراضية
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {PILLAR_KEYS.map((k) => (
              <label
                key={k}
                className="flex items-center justify-between gap-2 bg-[#0D1015] border border-[#1E242E] rounded-lg px-3 py-2 text-xs"
              >
                <span className="text-[#D1D5DB] truncate">{PILLAR_LABELS[k]}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={localSettings.pillarDistribution[k]}
                    onChange={(e) => handlePillarChange(k, Number(e.target.value))}
                    className="w-14 bg-[#11151B] border border-[#242B36] rounded px-2 py-1 text-left font-mono-tabular text-[#F5B700]"
                  />
                  <span className="text-[#6B7280]">%</span>
                </div>
              </label>
            ))}
          </div>
        </section>

        {/* 3. Audience, Dialect & Tone */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-[#1E242E]">
          <label className="block space-y-1">
            <span className="text-xs text-[#9CA3AF]">الجمهور المستهدف</span>
            <input
              type="text"
              value={localSettings.audienceProfile}
              onChange={(e) =>
                setLocalSettings((prev) => ({ ...prev, audienceProfile: e.target.value }))
              }
              className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#F3F3EE]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#9CA3AF]">اللهجة واللغة</span>
            <input
              type="text"
              value={localSettings.arabicDialect}
              onChange={(e) =>
                setLocalSettings((prev) => ({ ...prev, arabicDialect: e.target.value }))
              }
              className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#F3F3EE]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-[#9CA3AF]">نبرة التحليل</span>
            <input
              type="text"
              value={localSettings.toneStyle}
              onChange={(e) =>
                setLocalSettings((prev) => ({ ...prev, toneStyle: e.target.value }))
              }
              className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#F3F3EE]"
            />
          </label>
        </section>

        {/* 4. Full Data Portability (JSON / CSV / Markdown Export & JSON Import) */}
        <section className="space-y-3 pt-4 border-t border-[#1E242E]">
          <h3 className="text-sm font-extrabold text-[#F3F3EE] flex items-center gap-1.5">
            <Database className="w-4 h-4 text-[#4ADE80]" />
            النسخ الاحتياطي الكامل واستقلالية البيانات (Portability)
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onExportJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F3622] border border-[#1E6B43] text-[#4ADE80] text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" />
              تصدير نسخة كاملة JSON
            </button>
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#171C24] border border-[#272F3C] text-[#E5E7EB] text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" />
              تصدير جدول CSV
            </button>
            <button
              type="button"
              onClick={onExportMarkdown}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#171C24] border border-[#272F3C] text-[#E5E7EB] text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" />
              تصدير أرشيف Markdown
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <select
              aria-label="وضع استيراد JSON"
              value={importMode}
              onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
              className="bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-2 text-xs text-[#E5E7EB]"
            >
              <option value="merge">دمج مع المكتبة الحالية</option>
              <option value="replace">استبدال المكتبة بالكامل</option>
            </select>
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1A2431] border border-[#2B3B4F] text-xs font-bold text-[#F3F3EE] cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-[#F5B700]" />
              استيراد نسخة احتياطية JSON
              <input
                type="file"
                accept="application/json,.json"
                onChange={handleImportFile}
                className="sr-only"
              />
            </label>
          </div>

          {importMessage && (
            <p className="text-xs text-[#4ADE80] flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {importMessage}
            </p>
          )}
        </section>

        <div className="flex items-center justify-end gap-2 pt-4 border-t border-[#1E242E]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-[#9CA3AF] hover:text-[#F3F3EE]"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            className="px-5 py-2 rounded-lg bg-[#F5B700] hover:bg-[#E0A800] text-[#090B0E] text-xs font-extrabold"
          >
            حفظ الإعدادات
          </button>
        </div>
      </div>
    </div>
  );
};
