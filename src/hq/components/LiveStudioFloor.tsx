import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Layers,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { HQ_AGENT_MAP, HQ_PITCH_OPTIONS, VIRAL_FORMATS } from '../agents';
import {
  AgentId,
  AgentStatus,
  HqFormatChoice,
  HqLanguage,
  HqPitchChoice,
  HqVideoProject,
  PipelineCheckpoint,
  WarRoomMessage,
} from '../types';
import { AgentAvatar } from './AgentAvatars';
import { MaydanIsometricOffice } from './MaydanIsometricOffice';

interface LiveStudioFloorProps {
  lang: HqLanguage;
  agentStatuses: Record<AgentId, AgentStatus>;
  warRoomFeed: WarRoomMessage[];
  projects: HqVideoProject[];
  pitchChoice: HqPitchChoice;
  formatChoice: HqFormatChoice;
  ceoBrief: string;
  onPitchChoiceChange: (val: HqPitchChoice) => void;
  onFormatChoiceChange: (val: HqFormatChoice) => void;
  onCeoBriefChange: (val: string) => void;
  isRunning: boolean;
  isPaused: boolean;
  batchProgress: { current: number; total: number } | null;
  stageHeadline: string;
  failedCheckpoint: { error: string; checkpoint: PipelineCheckpoint } | null;
  onRunSingle: () => void;
  onRunBatchFive: () => void;
  onTogglePause: () => void;
  onRetryFailedStage: () => void;
  onOpenDesk: () => void;
  pendingCount: number;
}

export const LiveStudioFloor: React.FC<LiveStudioFloorProps> = ({
  lang,
  agentStatuses,
  warRoomFeed,
  projects,
  pitchChoice,
  formatChoice,
  ceoBrief,
  onPitchChoiceChange,
  onFormatChoiceChange,
  onCeoBriefChange,
  isRunning,
  isPaused,
  batchProgress,
  stageHeadline,
  failedCheckpoint,
  onRunSingle,
  onRunBatchFive,
  onTogglePause,
  onRetryFailedStage,
  onOpenDesk,
  pendingCount,
}) => {
  const feedContainerRef = useRef<HTMLDivElement | null>(null);
  const hasCeoBrief = ceoBrief.trim().length > 0;

  useEffect(() => {
    const el = feedContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [warRoomFeed.length]);

  return (
    <div className="space-y-5">
      {/* Executive Autopilot Control Bar */}
      <section className="bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-extrabold text-[#F5F2E8]">
            {lang === 'en'
              ? 'Autonomous Studio Floor — Zero Prompting Needed'
              : 'طابق الإنتاج المؤتمت — بدون كتابة أي برومبت'}
          </h2>
          <p className="text-xs sm:text-sm text-[#9CA3AF]">
            {lang === 'en'
              ? 'Leave the CEO Directive empty for full autopilot, or type a specific plan/formation to lock all 9 specialists onto your special mission.'
              : 'اترك التوجيه فارغاً للعمل التلقائي المعتاد، أو اكتب موضوعاً أو خطة محددة ليلتزم بها جميع الموظفين التسعة حرفياً.'}
          </p>
        </div>

        {/* Optional CEO Directive (Special Mission) directly ABOVE the Run Studio button */}
        <div
          className={`rounded-xl border p-3.5 transition-colors ${
            hasCeoBrief
              ? 'bg-[#1A160E] border-[#D4AF37]/65'
              : 'bg-[#0A0B0E] border-[#D4AF37]/25'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label
              htmlFor="hq-ceo-brief-input"
              className="text-xs sm:text-sm font-extrabold text-[#F3D878]"
            >
              {lang === 'en'
                ? 'CEO Directive (Special Mission)'
                : 'توجيه الـ CEO (مهمة خاصة)'}
            </label>
            <div className="flex items-center gap-3 text-[11px]">
              <span
                data-testid="hq-ceo-brief-mode"
                className={
                  hasCeoBrief
                    ? 'font-extrabold text-[#D4AF37]'
                    : 'font-medium text-[#8B93A1]'
                }
              >
                {hasCeoBrief
                  ? lang === 'en'
                    ? 'Mandatory Brief Active (All 9 Agents Locked)'
                    : 'مهمة خاصة مُفعّلة — ستُمرَّر إلزامياً لجميع الوكلاء'
                  : lang === 'en'
                    ? 'Optional · Empty = Autonomous Mode'
                    : 'اختياري · فارغ = الوضع التلقائي المعتاد'}
              </span>
              {hasCeoBrief && !isRunning && (
                <button
                  type="button"
                  data-testid="hq-ceo-brief-clear"
                  onClick={() => onCeoBriefChange('')}
                  className="text-[#9CA3AF] hover:text-[#F5F2E8] underline cursor-pointer"
                >
                  {lang === 'en' ? 'Clear' : 'مسح'}
                </button>
              )}
            </div>
          </div>

          <textarea
            id="hq-ceo-brief-input"
            data-testid="hq-ceo-brief-input"
            rows={2}
            disabled={isRunning}
            value={ceoBrief}
            onChange={(e) => onCeoBriefChange(e.target.value)}
            placeholder={
              lang === 'en'
                ? 'Optional: Enter a tactic, exact script, or specific scenes (e.g. "7v7 lofted switch over 2-3-1 press + rewind fix") — overrides all defaults literally, or leave empty for autopilot...'
                : 'اختياري: اكتب توجيهاً تكتيكياً أو سكربتاً أو مشاهد محددة (مثال: «كسر ضغط 2-3-1 بكرة طويلة مقوّسة للطرف + ترجيع من الخطأ للحل») وسيلتزم به جميع الوكلاء حرفياً، أو اتركه فارغاً للوضع التلقائي...'
            }
            className="w-full bg-[#12141A] border border-white/10 focus:border-[#D4AF37]/70 focus:outline-none rounded-lg px-3.5 py-2.5 text-xs sm:text-sm text-[#F5F2E8] placeholder:text-[#6B7280] resize-y disabled:opacity-60"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-testid="hq-run-single-btn"
            disabled={isRunning}
            onClick={onRunSingle}
            className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#E2C04B] disabled:opacity-50 text-[#0A0B0E] font-extrabold text-sm flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>
              {hasCeoBrief
                ? lang === 'en'
                  ? 'Run Special Mission: Produce 1 Video'
                  : 'تنفيذ المهمة الخاصة: إنتاج فيديو 1'
                : lang === 'en'
                  ? 'Run Studio: Produce 1 Video'
                  : 'تشغيل الشركة: إنتاج فيديو 1'}
            </span>
          </button>

            <button
              type="button"
              data-testid="hq-run-batch-btn"
              disabled={isRunning}
              onClick={onRunBatchFive}
              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#1A1D26] hover:bg-[#232735] border border-[#D4AF37]/40 disabled:opacity-50 text-[#F3D878] font-bold text-sm flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Layers className="w-4 h-4" />
              <span>
                {lang === 'en' ? 'Autopilot: Batch 5 Videos' : 'وضع الطيار الآلي: دفعة 5 فيديوهات'}
              </span>
            </button>

            {isRunning && (
              <button
                type="button"
                data-testid="hq-pause-resume-btn"
                onClick={onTogglePause}
                className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#251E12] border border-[#F59E0B]/50 text-[#FBBF24] font-bold text-sm flex items-center gap-2 cursor-pointer"
              >
                {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                <span>
                  {isPaused
                    ? lang === 'en'
                      ? 'Resume'
                      : 'استكمال'
                    : lang === 'en'
                      ? 'Pause'
                      : 'إيقاف مؤقت'}
                </span>
              </button>
            )}

            {pendingCount > 0 && (
              <button
                type="button"
                onClick={onOpenDesk}
                className="min-h-[48px] px-4 py-2.5 rounded-xl bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/45 text-[#34D399] font-bold text-sm flex items-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {lang === 'en'
                    ? `Approval Desk (${pendingCount})`
                    : `مكتب الاعتماد (${pendingCount})`}
                </span>
              </button>
            )}
        </div>

        {/* Pitch & Viral Format Selectors */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/10">
          <label className="flex items-center gap-2 text-xs text-[#A3AAB8]">
            <span className="font-semibold">
              {lang === 'en' ? 'Pitch Size:' : 'نوع الملعب:'}
            </span>
            <select
              aria-label={lang === 'en' ? 'Select pitch type' : 'اختر نوع الملعب'}
              disabled={isRunning}
              value={pitchChoice}
              onChange={(e) => onPitchChoiceChange(e.target.value as HqPitchChoice)}
              className="min-h-[42px] bg-[#0A0B0E] border border-[#D4AF37]/30 rounded-lg px-3 py-1.5 text-xs font-bold text-[#F5F2E8]"
            >
              <option value="auto">
                {lang === 'en' ? 'Smart Auto (5v5–8v8)' : 'تلقائي ذكي (5v5–8v8)'}
              </option>
              {HQ_PITCH_OPTIONS.map((pitch) => (
                <option key={pitch} value={pitch}>
                  {pitch}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-2 text-xs text-[#A3AAB8]">
            <span className="font-semibold">
              {lang === 'en' ? 'Viral Format:' : 'النمط المليوني:'}
            </span>
            <select
              aria-label={lang === 'en' ? 'Select viral format' : 'اختر النمط المليوني'}
              disabled={isRunning}
              value={formatChoice}
              onChange={(e) => onFormatChoiceChange(e.target.value as HqFormatChoice)}
              className="min-h-[42px] bg-[#0A0B0E] border border-[#D4AF37]/30 rounded-lg px-3 py-1.5 text-xs font-bold text-[#F5F2E8]"
            >
              <option value="auto">
                {lang === 'en' ? 'Smart Auto (Rotate all 4)' : 'تلقائي ذكي (تنويع الأنماط الـ 4)'}
              </option>
              {VIRAL_FORMATS.map((f) => (
                <option key={f.id} value={f.id}>
                  {lang === 'en' ? f.labelEn : f.labelAr}
                </option>
              ))}
            </select>
          </label>

          {batchProgress && (
            <div className="text-xs font-mono-tabular font-bold text-[#D4AF37]">
              {lang === 'en'
                ? `Batch Progress: Video ${batchProgress.current} / ${batchProgress.total}`
                : `تقدّم الدفعة: فيديو ${batchProgress.current} من ${batchProgress.total}`}
            </div>
          )}
        </div>

        {/* Live Stage Progress Strip */}
        {(isRunning || stageHeadline) && (
          <div
            data-testid="hq-stage-headline"
            className="flex items-center justify-between gap-3 rounded-xl bg-[#0A0B0E] border border-[#D4AF37]/25 px-4 py-2.5 text-xs sm:text-sm"
          >
            <span className="text-[#F3D878] font-semibold">
              {stageHeadline ||
                (lang === 'en' ? 'Ready for your executive command.' : 'الشركة جاهزة لأمر التشغيل.')}
            </span>
            {isRunning && (
              <span className="text-xs font-mono-tabular text-[#10B981] font-bold whitespace-nowrap">
                {isPaused
                  ? lang === 'en'
                    ? 'PAUSED'
                    : 'متوقف مؤقتاً'
                  : lang === 'en'
                    ? 'GEMINI LIVE'
                    : 'اتصال حي'}
              </span>
            )}
          </div>
        )}

        {/* Graceful Stage Failure + Full Real Error (Status + Message) + Checkpoint Retry */}
        {failedCheckpoint && !isRunning && (
          <div
            role="alert"
            data-testid="hq-retry-banner"
            className="rounded-xl bg-[#2A1215] border border-[#EF4444]/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs sm:text-sm min-w-0">
                <p className="font-extrabold text-[#FCA5A5]">
                  {lang === 'en'
                    ? `Stage "${failedCheckpoint.checkpoint.nextStage}" failed after auto-retries — completed stages are safely preserved.`
                    : `فشلت خطوة «${failedCheckpoint.checkpoint.nextStage}» بعد المحاولات التلقائية — شغل الموظفين السابقين محفوظ بالكامل.`}
                </p>
                <p
                  data-testid="hq-error-detail"
                  className="text-[#FECACA] font-mono-tabular text-xs break-words bg-black/30 rounded-lg px-2.5 py-1.5 border border-[#EF4444]/25"
                >
                  {failedCheckpoint.error}
                </p>
              </div>
            </div>
            <button
              type="button"
              data-testid="hq-retry-stage-btn"
              onClick={onRetryFailedStage}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#EF4444] hover:bg-[#DC2626] text-white font-bold text-xs sm:text-sm flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{lang === 'en' ? 'Retry This Step' : 'إعادة محاولة هذه الخطوة'}</span>
            </button>
          </div>
        )}
      </section>

      {/* Centerpiece: Live 2.5D Isometric HTML5 Canvas Office (Replaces Static 3x3 Agent Cards) */}
      <MaydanIsometricOffice
        lang={lang}
        agentStatuses={agentStatuses}
        warRoomFeed={warRoomFeed}
        projects={projects}
      />

      {/* Live War-Room Chat Feed directly below the Isometric Office */}
      <section
        aria-label={lang === 'en' ? 'Live War-Room Chat' : 'غرفة النقاش المباشر'}
        className="bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl flex flex-col"
      >
        <div className="px-4 py-3.5 border-b border-[#D4AF37]/20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#D4AF37]" />
            <h3 className="text-sm font-extrabold text-[#F5F2E8]">
              {lang === 'en' ? 'Live War-Room Chat' : 'غرفة النقاش المباشر (Live War-Room Chat)'}
            </h3>
          </div>
          <span className="text-xs text-[#9CA3AF] font-mono-tabular">
            {warRoomFeed.length} {lang === 'en' ? 'messages' : 'رسالة'}
          </span>
        </div>

        <div
          ref={feedContainerRef}
          data-testid="hq-warroom-feed"
          className="max-h-[300px] overflow-y-auto p-3.5 grid grid-cols-1 md:grid-cols-2 gap-3"
        >
          {warRoomFeed.length === 0 ? (
            <div className="md:col-span-2 py-8 flex flex-col items-center justify-center text-center px-4 text-xs text-[#8B93A1] space-y-2">
              <ShieldAlert className="w-6 h-6 text-[#D4AF37]/50" />
              <p>
                {lang === 'en'
                  ? 'Press "Run Studio" to watch the 9-agent team debate and produce your next reel.'
                  : 'اضغط «تشغيل الشركة» لمشاهدة نقاش الفريق ورفض فادي للنسخ الضعيفة مباشرة.'}
              </p>
            </div>
          ) : (
            warRoomFeed.map((msg) => {
              const agent = HQ_AGENT_MAP[msg.agentId];
              const toneClass =
                msg.tone === 'reject'
                  ? 'bg-[#241215] border-[#EF4444]/45'
                  : msg.tone === 'approve'
                    ? 'bg-[#0F1F19] border-[#10B981]/40'
                    : msg.tone === 'ceo'
                      ? 'bg-[#221D11] border-[#D4AF37]/50'
                      : msg.tone === 'debate'
                        ? 'bg-[#1D1810] border-[#F59E0B]/35'
                        : 'bg-[#0E1016] border-white/10';

              return (
                <div
                  key={msg.id}
                  className={`rounded-xl border p-3 text-xs leading-relaxed ${toneClass}`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <AgentAvatar agentId={msg.agentId} size={24} className="shrink-0" />
                      <span className="font-extrabold text-[#F5F2E8] truncate">
                        {lang === 'en' ? agent.nameEn : agent.nameAr}
                      </span>
                      <span className="text-[11px] text-[#9CA3AF] truncate">
                        · {lang === 'en' ? agent.roleEn : agent.roleAr}
                      </span>
                    </div>
                    {msg.tone === 'reject' && (
                      <span className="text-[11px] font-extrabold text-[#EF4444] whitespace-nowrap">
                        {lang === 'en' ? 'REJECTED' : 'رفض QA'}
                      </span>
                    )}
                    {msg.tone === 'approve' && (
                      <span className="text-[11px] font-extrabold text-[#10B981] whitespace-nowrap">
                        {lang === 'en' ? 'APPROVED' : 'اعتماد'}
                      </span>
                    )}
                  </div>
                  <p className="text-[#E5E7EB]">
                    {lang === 'en' ? msg.textEn : msg.textAr}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
};
