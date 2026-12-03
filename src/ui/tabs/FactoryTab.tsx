import React, { useRef, useState } from 'react';
import { Copy, FileJson, Layers, Play, Repeat, Trash2, X } from 'lucide-react';
import { getTheme } from '../../engine/themes';
import { runBatchQueue } from '../../export/batchExporter';
import { buildAiReelFactoryPrompt, importProjectsFromJson } from '../../library/jsonFactory';
import { useStudioStore } from '../../store/useStudioStore';

export const FactoryTab: React.FC = () => {
  const {
    project,
    batchQueue,
    commitProject,
    updateBrand,
    loadProject,
    addToBatchQueue,
    removeFromBatchQueue,
    updateBatchItem,
    clearBatchQueue,
    pushToast,
  } = useStudioStore();

  const [jsonInput, setJsonInput] = useState('');
  const [jsonErrors, setJsonErrors] = useState<string[]>([]);
  const [batchFps, setBatchFps] = useState<30 | 60>(30);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const batchAbortRef = useRef<AbortController | null>(null);

  const theme = getTheme(project.themeId);

  const handleCopyPrompt = async (): Promise<void> => {
    const promptText = buildAiReelFactoryPrompt();
    try {
      await navigator.clipboard.writeText(promptText);
      pushToast('تم نسخ برومت صناعة الحلقات الجاهز للصق في أي ذكاء اصطناعي', 'success');
    } catch {
      pushToast('تعذر النسخ التلقائي للحافظة [CLIPBOARD/DENIED]', 'error');
    }
  };

  const handleImportJson = (mode: 'load' | 'batch'): void => {
    const res = importProjectsFromJson(jsonInput);
    if (!res.success) {
      setJsonErrors(res.details);
      pushToast(res.message, 'error');
      return;
    }

    setJsonErrors([]);
    if (mode === 'load') {
      const first = res.projects[0]!;
      loadProject(first);
      if (res.projects.length > 1) {
        addToBatchQueue(res.projects.slice(1));
      }
      pushToast(`تم استيراد ${res.projects.length} حلقة بنجاح`, 'success');
    } else {
      addToBatchQueue(res.projects);
    }
    setJsonInput('');
  };

  const handleRunBatch = async (): Promise<void> => {
    if (isBatchRunning || batchQueue.length === 0) return;
    const controller = new AbortController();
    batchAbortRef.current = controller;
    setIsBatchRunning(true);

    try {
      const summary = await runBatchQueue(batchQueue, {
        fps: batchFps,
        brandOverride: {
          themeId: project.themeId,
          brand: project.brand,
          loopSeamless: project.loopSeamless,
        },
        signal: controller.signal,
        onItemUpdate: updateBatchItem,
      });
      pushToast(
        `اكتمل الإنتاج الدفعي: ${summary.completed} ناجح · ${summary.failed} فشل · ${summary.cancelled} ملغي`,
        summary.failed > 0 ? 'error' : 'success'
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'فشل تشغيل الإنتاج الدفعي [EXPORT/BATCH_ERROR]',
        'error'
      );
    } finally {
      batchAbortRef.current = null;
      setIsBatchRunning(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Section 1: AI Script-to-Reel JSON Factory */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#F4F7F5]">
            <FileJson className="h-4 w-4 text-[#C9F73A]" />
            مصنع الحلقات (AI JSON Factory)
          </h2>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyPrompt()}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#242B27] bg-[#141916] py-2 text-xs font-semibold text-[#F4F7F5] hover:border-[#C9F73A]"
        >
          <Copy className="h-3.5 w-3.5 text-[#C9F73A]" />
          <span>نسخ برومت صناعة حلقة جديدة</span>
        </button>

        <label htmlFor="json-factory-input" className="sr-only">
          لصق كود JSON لحلقة أو دفعة حلقات
        </label>
        <textarea
          id="json-factory-input"
          rows={4}
          dir="ltr"
          value={jsonInput}
          onChange={(e) => setJsonInput(e.target.value)}
          placeholder='الصق JSON لحلقة واحدة {...} أو مصفوفة حلقات [{...}, {...}]'
          className="font-mono-tabular w-full rounded-lg border border-[#242B27] bg-[#0B0D0C] p-2.5 text-[11px] text-[#E4EAE6] placeholder-[#5F6A64] focus:border-[#C9F73A] focus:outline-none"
        />

        {jsonErrors.length > 0 && (
          <div className="rounded-lg border border-[#FF455E]/40 bg-[#FF455E]/10 p-2.5 text-[11px] text-[#FDA4AF]">
            {jsonErrors.map((err, i) => (
              <div key={i}>{err}</div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleImportJson('load')}
            className="rounded-lg py-2 text-xs font-bold text-[#0B0D0C]"
            style={{ backgroundColor: theme.accent }}
          >
            استيراد وتشغيل
          </button>
          <button
            type="button"
            onClick={() => handleImportJson('batch')}
            className="rounded-lg border border-[#242B27] bg-[#141916] py-2 text-xs font-semibold text-[#E4EAE6] hover:border-[#3A443E]"
          >
            إضافة للدفعة
          </button>
        </div>
      </div>

      {/* Section 2: Batch Render Queue */}
      <div className="flex flex-col gap-2.5 border-t border-[#1E2420] pt-4">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#F4F7F5]">
            <Layers className="h-3.5 w-3.5 text-[#C9F73A]" />
            طابور التصدير الدفعي ({batchQueue.length})
          </h3>
          {batchQueue.length > 0 && !isBatchRunning && (
            <button
              type="button"
              onClick={clearBatchQueue}
              className="text-[11px] text-[#8A948E] hover:text-[#FF455E]"
            >
              تفريغ
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => addToBatchQueue([project])}
          className="w-full rounded-lg border border-[#242B27] bg-[#141916] py-1.5 text-xs font-medium text-[#D0D8D3] hover:border-[#3A443E]"
        >
          + إضافة المشروع الحالي للطابور
        </button>

        {batchQueue.length === 0 ? (
          <p className="text-[11px] text-[#6F7A74]">
            أضف قوالب من المكتبة أو JSON لتصديرها كلها بهوية حسابك وثيمك الحالي دفعة واحدة.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {batchQueue.map((item) => (
              <div
                key={item.queueId}
                className="flex flex-col gap-1.5 rounded-lg border border-[#242B27] bg-[#141916] p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-[#F4F7F5]">
                    {item.project.name}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono-tabular text-[11px] text-[#8A948E]">
                      {item.status === 'rendering'
                        ? `${item.percent}%`
                        : item.status === 'done'
                        ? 'تم'
                        : item.status === 'error'
                        ? 'خطأ'
                        : item.status === 'cancelled'
                        ? 'ملغي'
                        : 'قيد الانتظار'}
                    </span>
                    {!isBatchRunning && (
                      <button
                        type="button"
                        aria-label={`إزالة ${item.project.name}`}
                        onClick={() => removeFromBatchQueue(item.queueId)}
                        className="text-[#8A948E] hover:text-[#FF455E]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                {item.status === 'rendering' && (
                  <div className="h-1 overflow-hidden rounded-full bg-[#242B27]">
                    <div
                      className="h-full"
                      style={{ width: `${item.percent}%`, backgroundColor: theme.accent }}
                    />
                  </div>
                )}
              </div>
            ))}

            <div className="flex items-center gap-2 pt-1">
              <select
                aria-label="معدل الإطارات للدفعة"
                value={batchFps}
                onChange={(e) => setBatchFps(Number(e.target.value) as 30 | 60)}
                disabled={isBatchRunning}
                className="rounded-lg border border-[#242B27] bg-[#141916] px-2.5 py-2 text-xs text-[#F4F7F5]"
              >
                <option value={30}>30fps سريع</option>
                <option value={60}>60fps فائق</option>
              </select>

              {isBatchRunning ? (
                <button
                  type="button"
                  onClick={() => batchAbortRef.current?.abort()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#FF455E] bg-[#FF455E]/15 py-2 text-xs font-bold text-[#FF455E]"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>إلغاء الدفعة</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleRunBatch()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold text-[#0B0D0C]"
                  style={{ backgroundColor: theme.accent }}
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>بدء تصدير الدفعة</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Section 3: Brand Identity + Promo Outro + Infinite Loop */}
      <div className="flex flex-col gap-3 border-t border-[#1E2420] pt-4">
        <h3 className="text-xs font-bold text-[#F4F7F5]">هوية القناة والحلقة اللانهائية</h3>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="brand-ar" className="block text-[11px] text-[#8A948E]">
              اسم القناة (عربي)
            </label>
            <input
              id="brand-ar"
              type="text"
              value={project.brand.brandNameAr}
              onChange={(e) => updateBrand({ brandNameAr: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#242B27] bg-[#141916] px-2.5 py-1.5 text-xs text-[#F4F7F5]"
            />
          </div>
          <div>
            <label htmlFor="brand-handle" className="block text-[11px] text-[#8A948E]">
              حساب إنستغرام @
            </label>
            <input
              id="brand-handle"
              type="text"
              dir="ltr"
              value={project.brand.igHandle}
              onChange={(e) => updateBrand({ igHandle: e.target.value })}
              className="mt-1 w-full rounded-lg border border-[#242B27] bg-[#141916] px-2.5 py-1.5 text-xs text-[#F4F7F5]"
            />
          </div>
        </div>

        <div>
          <label htmlFor="brand-cta" className="block text-[11px] text-[#8A948E]">
            دعوة الخاتمة الترويجية (Promo Outro CTA)
          </label>
          <input
            id="brand-cta"
            type="text"
            value={project.brand.promoCtaText}
            onChange={(e) => updateBrand({ promoCtaText: e.target.value })}
            className="mt-1 w-full rounded-lg border border-[#242B27] bg-[#141916] px-2.5 py-1.5 text-xs text-[#F4F7F5]"
          />
        </div>

        <label className="flex cursor-pointer items-center justify-between text-xs text-[#E4EAE6]">
          <span>إظهار شاشة الترويج في الخاتمة</span>
          <input
            type="checkbox"
            checked={project.brand.showPromoOutro}
            onChange={(e) => updateBrand({ showPromoOutro: e.target.checked })}
            className="accent-[#C9F73A]"
          />
        </label>

        <div className="flex flex-col gap-2 rounded-lg border border-[#242B27] bg-[#141916] p-2.5">
          <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-[#E4EAE6]">
            <span>إظهار جملة تطبيق ميدان في النهاية (Outro)</span>
            <input
              type="checkbox"
              checked={Boolean(project.brand.showMaydanPlug)}
              onChange={(e) => updateBrand({ showMaydanPlug: e.target.checked })}
              className="accent-[#C9F73A]"
            />
          </label>
          {project.brand.showMaydanPlug && (
            <input
              type="text"
              aria-label="نص جملة تطبيق ميدان في شاشة النهاية"
              value={
                project.brand.maydanPlugText ??
                'رتّب فريقك السداسي مجاناً على تطبيق ميدان • الرابط بالبايو'
              }
              onChange={(e) => updateBrand({ maydanPlugText: e.target.value })}
              className="w-full rounded-lg border border-[#242B27] bg-[#0B0D0C] px-2.5 py-1.5 text-[11px] text-[#F4F7F5]"
            />
          )}
        </div>

        <label className="flex cursor-pointer items-center justify-between text-xs text-[#E4EAE6]">
          <span className="flex items-center gap-1.5">
            <Repeat className="h-3.5 w-3.5 text-[#C9F73A]" />
            حلقة لا نهائية سلسة (Seamless Loop 600ms)
          </span>
          <input
            type="checkbox"
            checked={project.loopSeamless}
            onChange={(e) => commitProject((p) => ({ ...p, loopSeamless: e.target.checked }))}
            className="accent-[#C9F73A]"
          />
        </label>
      </div>
    </div>
  );
};
