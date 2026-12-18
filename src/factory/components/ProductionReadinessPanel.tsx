import React from 'react';
import { AlertCircle, CheckCircle2, Clapperboard, Film } from 'lucide-react';
import type { ProductionReadinessReport } from '../productionReadiness';

export interface ProductionReadinessSceneSummary {
  id: string;
  startSec: number;
  endSec: number;
  label: string;
}

interface ProductionReadinessPanelProps {
  report: ProductionReadinessReport;
  scenes: readonly ProductionReadinessSceneSummary[];
  isEn: boolean;
}

export const ProductionReadinessPanel: React.FC<ProductionReadinessPanelProps> = ({
  report,
  scenes,
  isEn,
}) => {
  const requiredChecks = report.checks.filter((check) => check.required);
  const passedCount = requiredChecks.filter((check) => check.passed).length;
  const optionalEnglish = report.checks.find((check) => check.id === 'english');

  return (
    <section
      aria-label={isEn ? 'Production readiness review' : 'فحص جاهزية الإنتاج'}
      className="rounded-xl border border-[#D4AF37]/20 bg-[#11151B] p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#F3F3EE]">
            <Clapperboard className="h-4 w-4 text-[#D4AF37]" />
            {isEn ? 'Director · Production readiness' : 'المخرج · فحص جاهزية الحزمة'}
          </div>
          <p className="mt-1 text-[11px] leading-5 text-[#9CA3AF]">
            {isEn
              ? 'Reviews the script, scene timing and creative direction before opening the 3D renderer. This is not a confirmation that MP4 export has completed.'
              : 'يفحص السكربت وتوقيت المشاهد والتوجيه الإبداعي قبل فتح محرك 3D؛ ولا يعني أن تصدير MP4 قد اكتمل.'}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <div className="text-right">
            <div className="font-mono-tabular text-2xl font-black text-[#D4AF37]">{report.score}%</div>
            <div className="text-[10px] text-[#9CA3AF]">
              {passedCount}/{requiredChecks.length} {isEn ? 'required checks' : 'فحوص أساسية'}
            </div>
          </div>
          <span
            className={report.ready
              ? 'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-bold border-[#34C759]/30 bg-[#34C759]/10 text-[#86EFAC]'
              : 'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-bold border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#FCD34D]'}
          >
            {report.ready ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
            {report.ready
              ? isEn ? 'Ready for review' : 'جاهزة للمعاينة'
              : isEn ? 'Needs attention' : 'تحتاج استكمالاً'}
          </span>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label={isEn ? 'Required production checks' : 'اكتمال فحوص الإنتاج الأساسية'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={report.score}
        className="h-1.5 overflow-hidden rounded-full bg-[#242B36]"
      >
        <div
          className="h-full rounded-full bg-[#D4AF37] transition-[width]"
          style={{ width: report.score + '%' }}
        />
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {report.checks.map((check) => {
          const detail = isEn ? check.detailEn : check.detailAr;
          const stateClass = check.passed
            ? 'border-[#34C759]/15 bg-[#34C759]/[0.04] text-[#C7D6CC]'
            : check.required
              ? 'border-[#F59E0B]/20 bg-[#F59E0B]/[0.04] text-[#E8D3A3]'
              : 'border-white/[0.07] bg-white/[0.02] text-[#94A3B8]';
          return (
            <div
              key={check.id}
              title={detail}
              className={'flex min-w-0 items-start gap-2 rounded-lg border px-3 py-2 text-[11px] ' + stateClass}
            >
              {check.passed
                ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4ADE80]" />
                : <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FBBF24]" />}
              <div className="min-w-0 flex-1">
                <span>{isEn ? check.labelEn : check.labelAr}</span>
                {!check.passed && detail && (
                  <p className="mt-1 text-[10px] font-normal leading-5 opacity-80">
                    {detail}
                  </p>
                )}
              </div>
              {!check.required && (
                <span className="shrink-0 text-[9px] opacity-70">{isEn ? 'OPTIONAL' : 'اختياري'}</span>
              )}
            </div>
          );
        })}
      </div>

      <div className="border-t border-white/[0.07] pt-3 space-y-2">
        <div className="flex items-center gap-2 text-[11px] font-bold text-[#D5DCE5]">
          <Film className="h-3.5 w-3.5 text-[#D4AF37]" />
          {isEn ? 'Storyboard timeline' : 'شريط تسلسل المشاهد'}
          <span className="font-mono-tabular font-normal text-[#94A3B8]">
            {report.totalSceneDurationSec.toFixed(1)}s
          </span>
        </div>
        {scenes.length > 0 ? (
          <div className="flex min-h-[58px] gap-1.5 overflow-x-auto pb-1">
            {scenes.map((scene, index) => (
              <button
                key={scene.id}
                type="button"
                onClick={() =>
                  document
                    .getElementById('production-scene-' + scene.id)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                }
                title={isEn ? 'Jump to scene editor' : 'الانتقال إلى تحرير هذا المشهد'}
                className="flex min-w-[92px] flex-col justify-between rounded-lg border border-[#D4AF37]/25 bg-[#171C24] p-2 text-start hover:border-[#D4AF37]/70"
                style={{
                  flexGrow: Math.max(0.35, scene.endSec - scene.startSec),
                  flexBasis: 0,
                }}
              >
                <span className="text-[10px] font-bold text-[#D4AF37]">
                  {isEn ? 'Scene ' + (index + 1) : 'المشهد ' + (index + 1)}
                </span>
                <span className="line-clamp-1 text-[10px] text-[#E5E7EB]">{scene.label}</span>
                <span className="font-mono-tabular text-[9px] text-[#94A3B8]" dir="ltr">
                  {scene.startSec.toFixed(1)}–{scene.endSec.toFixed(1)}s
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-[#94A3B8]">
            {isEn ? 'No scenes have been generated yet.' : 'لم يتم توليد مشاهد بعد.'}
          </p>
        )}
      </div>

      {optionalEnglish && !optionalEnglish.passed && (
        <p className="text-[10px] text-[#7C8798]">
          {isEn
            ? 'The bilingual track is optional for Arabic publishing.'
            : 'المسار الإنجليزي اختياري؛ يمكن أن تكون الحزمة العربية جاهزة من دونه.'}
        </p>
      )}
    </section>
  );
};
