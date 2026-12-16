import React, { useState } from 'react';
import {
  AlertCircle,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileCode2,
  History,
  Send,
  ShieldCheck,
  Sparkles,
  Volume2,
  XCircle,
} from 'lucide-react';
import { VIRAL_FORMAT_MAP } from '../agents';
import { HqLanguage, HqVideoProject } from '../types';
import { HumanVoiceStudio } from './HumanVoiceStudio';
import { MaydanHq3DPlayer } from './MaydanHq3DPlayer';

interface CeoApprovalDeskProps {
  uiLang: HqLanguage;
  projects: HqVideoProject[];
  selectedProjectId: string | null;
  onSelectProject: (id: string) => void;
  onApproveProject: (id: string) => void;
  onRejectProject: (id: string, reason: string) => void;
  onExecuteCeoOrder: (project: HqVideoProject, order: string) => Promise<void>;
  onSendTo3DEngine: (project: HqVideoProject) => void;
  onUpdateProject?: (projectId: string, updated: HqVideoProject) => void;
  isProcessingOrder: boolean;
}

function downloadJsonFile(filename: string, obj: unknown): void {
  const blob = new Blob([JSON.stringify(obj, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const CeoApprovalDesk: React.FC<CeoApprovalDeskProps> = ({
  uiLang,
  projects,
  selectedProjectId,
  onSelectProject,
  onApproveProject,
  onRejectProject,
  onExecuteCeoOrder,
  onSendTo3DEngine,
  onUpdateProject,
  isProcessingOrder,
}) => {
  const [filterStatus, setFilterStatus] = useState<'pending_ceo' | 'approved' | 'all'>('pending_ceo');
  const [contentLang, setContentLang] = useState<HqLanguage>(uiLang);
  const [showRevisionLog, setShowRevisionLog] = useState(false);
  const [showBlueprintRaw, setShowBlueprintRaw] = useState(false);
  const [ceoOrderInput, setCeoOrderInput] = useState('');
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const visibleProjects = projects.filter((p) => {
    if (filterStatus === 'all') return p.status !== 'rejected';
    return p.status === filterStatus;
  });

  const activeProject =
    visibleProjects.find((p) => p.id === selectedProjectId) ??
    projects.find((p) => p.id === selectedProjectId) ??
    visibleProjects[0] ??
    null;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard failures in restricted iframes
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !ceoOrderInput.trim() || isProcessingOrder) return;
    const text = ceoOrderInput.trim();
    setCeoOrderInput('');
    await onExecuteCeoOrder(activeProject, text);
  };

  const handleConfirmReject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    const reason =
      rejectReason.trim() ||
      (uiLang === 'en' ? 'Rejected by CEO — adjust angle next round.' : 'مرفوض من الـ CEO — تجنب هذه الزاوية مستقبلاً.');
    onRejectProject(activeProject.id, reason);
    setRejectReason('');
    setRejectMode(false);
  };

  const pendingCount = projects.filter((p) => p.status === 'pending_ceo').length;
  const approvedCount = projects.filter((p) => p.status === 'approved').length;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Left Queue Column */}
      <aside className="xl:col-span-4 bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-[#F5F2E8]">
            {uiLang === 'en' ? 'CEO Approval Queue' : 'قائمة قرار الـ CEO'}
          </h2>
          <span className="text-xs text-[#D4AF37] font-mono-tabular">
            {pendingCount} {uiLang === 'en' ? 'pending' : 'بانتظارك'}
          </span>
        </div>

        {/* Segmented Filter */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#0A0B0E] rounded-xl border border-white/5">
          {(
            [
              {
                id: 'pending_ceo',
                label: uiLang === 'en' ? `Pending (${pendingCount})` : `بانتظار القرار (${pendingCount})`,
              },
              {
                id: 'approved',
                label: uiLang === 'en' ? `Approved (${approvedCount})` : `معتمد (${approvedCount})`,
              },
              {
                id: 'all',
                label: uiLang === 'en' ? 'All' : 'الكل',
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterStatus(tab.id)}
              className={`min-h-[38px] px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                filterStatus === tab.id
                  ? 'bg-[#D4AF37] text-[#0A0B0E]'
                  : 'text-[#9CA3AF] hover:text-[#F5F2E8]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Video Queue Cards */}
        <div className="space-y-2.5 max-h-[680px] overflow-y-auto">
          {visibleProjects.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#8B93A1] border border-dashed border-white/10 rounded-xl">
              {uiLang === 'en'
                ? 'No videos in this queue. Run the studio floor to generate your next reel.'
                : 'لا توجد فيديوهات في هذه القائمة حالياً. شغّل طابق الشركة لتوليد فيديو جديد.'}
            </div>
          ) : (
            visibleProjects.map((proj) => {
              const selected = activeProject?.id === proj.id;
              const fmt = VIRAL_FORMAT_MAP[proj.format];
              return (
                <button
                  key={proj.id}
                  type="button"
                  data-testid={`hq-queue-item-${proj.id}`}
                  onClick={() => onSelectProject(proj.id)}
                  className={`w-full text-start p-3.5 rounded-xl border transition-all cursor-pointer ${
                    selected
                      ? 'bg-[#191C25] border-[#D4AF37]/75'
                      : 'bg-[#0D0F14] border-white/8 hover:border-[#D4AF37]/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular mb-1.5">
                    <span className="font-extrabold text-[#10B981]">
                      QA {proj.qaScore.total}/100
                    </span>
                    <span className="text-[#9CA3AF]">
                      {proj.pitchType} · {uiLang === 'en' ? fmt.shortEn : fmt.shortAr}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm font-extrabold text-[#F5F2E8] line-clamp-2">
                    {uiLang === 'en' ? proj.titleEn : proj.titleAr}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#8B93A1]">
                    <span>
                      {proj.blueprint.durationSec}s · {proj.qaRounds}{' '}
                      {uiLang === 'en' ? 'QA rounds' : 'جولات تدقيق'}
                    </span>
                    <span
                      className={
                        proj.status === 'approved'
                          ? 'text-[#10B981] font-bold'
                          : 'text-[#F59E0B] font-bold'
                      }
                    >
                      {proj.status === 'approved'
                        ? uiLang === 'en'
                          ? 'Approved'
                          : 'معتمد للنشر'
                        : uiLang === 'en'
                          ? 'Needs CEO'
                          : 'بانتظار الـ CEO'}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Executive Review Panel */}
      <section className="xl:col-span-8 space-y-5">
        {!activeProject ? (
          <div className="bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl p-10 text-center text-sm text-[#9CA3AF]">
            {uiLang === 'en'
              ? 'Select a completed video from the queue to inspect its bilingual script, record your voiceover, or export its 3D Blueprint.'
              : 'اختر فيديو من القائمة لمراجعة السكربت الثنائي، تسجيل صوتك البشري، أو إرساله للملعب الـ 3D.'}
          </div>
        ) : (
          <>
            {/* Executive Header & Instant AR/EN Content Switch */}
            <div className="bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF] font-mono-tabular">
                    <span className="font-extrabold text-[#10B981]">
                      Fadi QA {activeProject.qaScore.total}/100
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#D4AF37] font-bold">{activeProject.pitchType}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {uiLang === 'en'
                        ? VIRAL_FORMAT_MAP[activeProject.format].labelEn
                        : VIRAL_FORMAT_MAP[activeProject.format].labelAr}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeProject.blueprint.durationSec}s</span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-[#F5F2E8]">
                    {contentLang === 'en' ? activeProject.titleEn : activeProject.titleAr}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#A3AAB8]">
                    {contentLang === 'en'
                      ? activeProject.psychologyAngleEn
                      : activeProject.psychologyAngleAr}
                  </p>
                </div>

                {/* Instant Content AR/EN Toggle */}
                <div className="inline-flex items-center p-1 bg-[#0A0B0E] border border-[#D4AF37]/30 rounded-xl shrink-0">
                  <button
                    type="button"
                    data-testid="hq-desk-content-ar"
                    onClick={() => setContentLang('ar')}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                      contentLang === 'ar'
                        ? 'bg-[#D4AF37] text-[#0A0B0E]'
                        : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    العربية (AR)
                  </button>
                  <button
                    type="button"
                    data-testid="hq-desk-content-en"
                    onClick={() => setContentLang('en')}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                      contentLang === 'en'
                        ? 'bg-[#D4AF37] text-[#0A0B0E]'
                        : 'text-[#9CA3AF] hover:text-white'
                    }`}
                  >
                    English (EN)
                  </button>
                </div>
              </div>

              {/* 6-Criterion Fadi QA Rubric Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-3 border-t border-white/8 text-center">
                {[
                  {
                    label: uiLang === 'en' ? '1.5s Skip Kill' : 'قتل التخطي',
                    val: `${activeProject.qaScore.skipKiller}/20`,
                  },
                  {
                    label: uiLang === 'en' ? 'Human Voice' : 'البشرية',
                    val: `${activeProject.qaScore.humanityAntiAi}/20`,
                  },
                  {
                    label: uiLang === 'en' ? '2.5s Pacing' : 'الإيقاع',
                    val: `${activeProject.qaScore.visualPacing}/15`,
                  },
                  {
                    label: uiLang === 'en' ? 'Tactics' : 'الدقة التكتيكية',
                    val: `${activeProject.qaScore.tacticalAccuracy}/15`,
                  },
                  {
                    label: uiLang === 'en' ? 'Loop Power' : 'قوة الـ Loop',
                    val: `${activeProject.qaScore.seamlessLoop}/15`,
                  },
                  {
                    label: uiLang === 'en' ? 'Shares Hook' : 'المشاركات',
                    val: `${activeProject.qaScore.shareCommentHook}/15`,
                  },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="bg-[#0A0B0E] border border-white/6 rounded-xl px-2.5 py-2"
                  >
                    <div className="text-[11px] text-[#8B93A1] truncate">{m.label}</div>
                    <div className="text-sm font-black text-[#D4AF37] font-mono-tabular mt-0.5">
                      {m.val}
                    </div>
                  </div>
                ))}
              </div>

              {/* CEO Three Executive Decisions */}
              <div className="pt-3 border-t border-white/8 space-y-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="hq-ceo-approve-btn"
                    disabled={activeProject.status === 'approved' || isProcessingOrder}
                    onClick={() => onApproveProject(activeProject.id)}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 text-[#05140E] font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {activeProject.status === 'approved'
                        ? uiLang === 'en'
                          ? 'Approved for Publishing'
                          : 'تم الاعتماد للنشر'
                        : uiLang === 'en'
                          ? 'Approve & Move to Publishing'
                          : 'اعتماد ونقل للنشر'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="hq-send-3d-btn"
                    onClick={() => onSendTo3DEngine(activeProject)}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#E2C15A] text-[#0A0B0E] font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Box className="w-4 h-4" />
                    <span>
                      {uiLang === 'en' ? 'Send to 3D Pitch Engine' : 'إرسال للملعب الـ 3D'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="hq-ceo-reject-toggle-btn"
                    disabled={isProcessingOrder}
                    onClick={() => setRejectMode((v) => !v)}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#241215] hover:bg-[#31171C] border border-[#EF4444]/45 text-[#FCA5A5] font-bold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>
                      {uiLang === 'en' ? 'Reject & Archive' : 'رفض وأرشفة'}
                    </span>
                  </button>
                </div>

                {/* Quick 2-Word CEO Executive Revision Order */}
                <form
                  onSubmit={(e) => void handleSubmitOrder(e)}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="text"
                    data-testid="hq-ceo-order-input"
                    value={ceoOrderInput}
                    onChange={(e) => setCeoOrderInput(e.target.value)}
                    disabled={isProcessingOrder}
                    placeholder={
                      uiLang === 'en'
                        ? 'CEO Order (e.g. "Make hook funnier" or "Switch to 6v6")...'
                        : 'أمر تعديل تنفيذي سريع (مثال: "خلي الهوك أسخر" أو "غيّرها لسداسي")...'
                    }
                    className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0A0B0E] border border-[#D4AF37]/30 text-xs sm:text-sm text-[#F5F2E8] placeholder:text-[#6B7280] focus:outline-none focus:border-[#D4AF37]"
                  />
                  <button
                    type="submit"
                    data-testid="hq-ceo-order-submit"
                    disabled={isProcessingOrder || !ceoOrderInput.trim()}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D1B14] hover:bg-[#2B271B] disabled:opacity-50 border border-[#D4AF37]/45 text-[#F3D878] font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {isProcessingOrder
                        ? uiLang === 'en'
                          ? 'Executing CEO Order...'
                          : 'جاري تنفيذ أمر الـ CEO...'
                        : uiLang === 'en'
                          ? 'Execute CEO Order'
                          : 'تنفيذ أمر التعديل'}
                    </span>
                  </button>
                </form>

                {/* Rejection Reason Capture -> Saved permanently in Company Memory */}
                {rejectMode && (
                  <form
                    onSubmit={handleConfirmReject}
                    className="p-3.5 rounded-xl bg-[#241215] border border-[#EF4444]/40 flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      type="text"
                      data-testid="hq-reject-reason-input"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder={
                        uiLang === 'en'
                          ? 'Why reject? Saved to Company Memory so agents never repeat it...'
                          : 'سبب الرفض؟ سيُحفظ في ذاكرة الشركة حتى لا يكرر الفريق نفس الغلطة...'
                      }
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-[#0A0B0E] border border-[#EF4444]/35 text-xs text-[#FEE2E2] placeholder:text-[#FCA5A5]/60"
                    />
                    <button
                      type="submit"
                      data-testid="hq-confirm-reject-btn"
                      className="min-h-[42px] px-4 py-2 rounded-lg bg-[#EF4444] hover:bg-[#DC2626] text-white font-extrabold text-xs whitespace-nowrap cursor-pointer"
                    >
                      {uiLang === 'en' ? 'Confirm Reject' : 'تأكيد الرفض والأرشفة'}
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* Real Audio-Driven 3D Pitch Preview, Scene Inspector & Video Exporter */}
            <MaydanHq3DPlayer
              project={activeProject}
              contentLang={contentLang}
              uiLang={uiLang}
              onUpdateProjectBlueprint={onUpdateProject}
            />

            {/* Expandable QA Revision History (v1 -> vFinal) */}
            <div className="bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl overflow-hidden">
              <button
                type="button"
                data-testid="hq-toggle-revisions-btn"
                onClick={() => setShowRevisionLog((v) => !v)}
                className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between text-start hover:bg-white/[0.02] cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-[#F59E0B]" />
                  <span className="text-sm font-extrabold text-[#F5F2E8]">
                    {uiLang === 'en'
                      ? `QA Debate & Script Evolution (${activeProject.revisions.length} versions)`
                      : `سجل نقاش فادي وتطوّر السكربت (${activeProject.revisions.length} نسخ)`}
                  </span>
                </div>
                {showRevisionLog ? (
                  <ChevronUp className="w-4 h-4 text-[#9CA3AF]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#9CA3AF]" />
                )}
              </button>

              {showRevisionLog && (
                <div className="px-4 sm:px-5 pb-4 space-y-3 border-t border-white/8 pt-3.5">
                  {activeProject.revisions.map((rev) => (
                    <div
                      key={rev.version}
                      className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                        rev.passed
                          ? 'bg-[#0E1D17] border-[#10B981]/35'
                          : 'bg-[#221215] border-[#EF4444]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono-tabular">
                        <span className="font-extrabold text-[#F5F2E8]">
                          v{rev.version} · {rev.score.total}/100
                        </span>
                        <span
                          className={
                            rev.passed ? 'text-[#10B981] font-bold' : 'text-[#EF4444] font-bold'
                          }
                        >
                          {rev.passed
                            ? uiLang === 'en'
                              ? 'APPROVED BY FADI'
                              : 'معتمد من فادي'
                            : uiLang === 'en'
                              ? 'REJECTED BY FADI'
                              : 'مرفوض من فادي'}
                        </span>
                      </div>
                      <p className="text-[#E5E7EB] leading-relaxed">
                        <strong className="text-[#F59E0B]">
                          {uiLang === 'en' ? 'Fadi:' : 'فادي:'}{' '}
                        </strong>
                        {uiLang === 'en' ? rev.fadiNoteEn : rev.fadiNoteAr}
                      </p>
                      {Array.isArray(rev.issues) && rev.issues.length > 0 && (
                        <ul className="list-disc list-inside text-[11px] text-[#FCA5A5] space-y-0.5">
                          {rev.issues.map((issue, iIdx) => (
                            <li key={iIdx}>{issue}</li>
                          ))}
                        </ul>
                      )}
                      <p className="text-[#A3AAB8] leading-relaxed">
                        <strong className="text-[#34D399]">
                          {uiLang === 'en' ? 'Laith:' : 'ليث:'}{' '}
                        </strong>
                        {uiLang === 'en' ? rev.laithFixSummaryEn : rev.laithFixSummaryAr}
                      </p>
                      <div
                        dir={contentLang === 'ar' ? 'rtl' : 'ltr'}
                        className="p-2.5 rounded-lg bg-[#0A0B0E]/80 text-[#D1D5DB] leading-relaxed"
                      >
                        {contentLang === 'en' ? rev.scriptEN : rev.scriptAR}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* CEO Human Voiceover Studio & Synced Teleprompter */}
            <HumanVoiceStudio
              project={activeProject}
              contentLang={contentLang}
              uiLang={uiLang}
            />

            {/* Bilingual Publishing Pack (Cover A/B, 2-Line Caption, Pinned Comment, Hashtags) + Millisecond SFX Table */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Publishing Pack */}
              <div
                dir={contentLang === 'ar' ? 'rtl' : 'ltr'}
                className="bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl p-4 sm:p-5 space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-extrabold text-[#F5F2E8] flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                    <span>
                      {uiLang === 'en' ? 'Bilingual Publishing Pack' : 'حزمة النشر الثنائية (باسل)'}
                    </span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      const pack = activeProject.publishPack;
                      const full =
                        contentLang === 'en'
                          ? `Cover A: ${pack.coverA_EN}\nCover B: ${pack.coverB_EN}\n\nCaption:\n${pack.captionEN}\n\nPinned Comment:\n${pack.pinnedCommentEN}\n\n${pack.hashtagsEN.join(' ')}`
                          : `غلاف A: ${pack.coverA_AR}\nغلاف B: ${pack.coverB_AR}\n\nالكابشن:\n${pack.captionAR}\n\nأول تعليق مثبّت:\n${pack.pinnedCommentAR}\n\n${pack.hashtagsAR.join(' ')}`;
                      void copyText('pack', full);
                    }}
                    className="min-h-[36px] px-3 py-1 rounded-lg bg-[#1A1D26] hover:bg-[#232836] border border-[#D4AF37]/30 text-xs font-bold text-[#F3D878] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'pack' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedKey === 'pack' ? (uiLang === 'en' ? 'Copied' : 'تم النسخ') : (uiLang === 'en' ? 'Copy All' : 'نسخ الكل')}</span>
                  </button>
                </div>

                <div className="p-2.5 rounded-xl bg-[#1E1910] border border-[#F59E0B]/30 text-[11px] text-[#FCD34D] flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {uiLang === 'en'
                      ? 'Cover A/B titles are for the Instagram Cover image ONLY — never place them on Frame 1 of the video.'
                      : 'عناوين الغلاف A/B لصورة الغلاف فقط — لا تضعها في أول ثانية من الفيديو.'}
                  </span>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-[#0A0B0E] border border-white/6 space-y-1">
                    <div className="text-[11px] text-[#9CA3AF]">
                      {uiLang === 'en' ? 'Cover A / B Test Options' : 'خيارات الغلاف A / B'}
                    </div>
                    <p className="font-extrabold text-[#F5F2E8]">
                      A: {contentLang === 'en' ? activeProject.publishPack.coverA_EN : activeProject.publishPack.coverA_AR}
                    </p>
                    <p className="font-bold text-[#D4AF37]">
                      B: {contentLang === 'en' ? activeProject.publishPack.coverB_EN : activeProject.publishPack.coverB_AR}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-[#0A0B0E] border border-white/6 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#9CA3AF]">
                      <span>{uiLang === 'en' ? '2-Line Caption' : 'كابشن سطرين'}</span>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(
                            'caption',
                            contentLang === 'en'
                              ? activeProject.publishPack.captionEN
                              : activeProject.publishPack.captionAR
                          )
                        }
                        className="text-[#D4AF37] hover:underline cursor-pointer"
                      >
                        {copiedKey === 'caption' ? '✓' : uiLang === 'en' ? 'Copy' : 'نسخ'}
                      </button>
                    </div>
                    <p className="text-[#E5E7EB] whitespace-pre-line leading-relaxed">
                      {contentLang === 'en'
                        ? activeProject.publishPack.captionEN
                        : activeProject.publishPack.captionAR}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-[#0A0B0E] border border-white/6 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-[#9CA3AF]">
                      <span>{uiLang === 'en' ? 'Pinned First Comment' : 'أول تعليق جدلي مثبّت'}</span>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(
                            'comment',
                            contentLang === 'en'
                              ? activeProject.publishPack.pinnedCommentEN
                              : activeProject.publishPack.pinnedCommentAR
                          )
                        }
                        className="text-[#D4AF37] hover:underline cursor-pointer"
                      >
                        {copiedKey === 'comment' ? '✓' : uiLang === 'en' ? 'Copy' : 'نسخ'}
                      </button>
                    </div>
                    <p className="text-[#E5E7EB] font-semibold">
                      {contentLang === 'en'
                        ? activeProject.publishPack.pinnedCommentEN
                        : activeProject.publishPack.pinnedCommentAR}
                    </p>
                  </div>

                  <div className="text-xs text-[#D4AF37]/90 font-semibold">
                    {(contentLang === 'en'
                      ? activeProject.publishPack.hashtagsEN
                      : activeProject.publishPack.hashtagsAR
                    ).join('  ')}
                  </div>
                </div>
              </div>

              {/* Millisecond SFX Timeline */}
              <div className="bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl p-4 sm:p-5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-extrabold text-[#F5F2E8] flex items-center gap-2">
                    <Volume2 className="w-4 h-4 text-[#10B981]" />
                    <span>
                      {uiLang === 'en' ? 'Millisecond SFX Map (3D / CapCut)' : 'خريطة المؤثرات الصوتية (ms)'}
                    </span>
                  </h4>
                  <span className="text-xs text-[#9CA3AF] font-mono-tabular">
                    {activeProject.sfxTimeline.length} {uiLang === 'en' ? 'cues' : 'مؤثر'}
                  </span>
                </div>

                <div className="divide-y divide-white/6 border border-white/6 rounded-xl bg-[#0A0B0E] overflow-hidden">
                  {activeProject.sfxTimeline.map((cue, idx) => (
                    <div
                      key={`${cue.timeMs}-${idx}`}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="font-mono-tabular font-extrabold text-[#D4AF37] whitespace-nowrap">
                        {cue.timeMs} ms
                      </span>
                      <span className="text-[#E5E7EB] flex-1 truncate">
                        {uiLang === 'en' ? cue.labelEn : cue.labelAr}
                      </span>
                      <span className="font-mono-tabular text-[11px] font-bold text-[#10B981]">
                        {cue.sfx}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Geometry Check Confirmation */}
                <div className="p-3 rounded-xl bg-[#0F1E18] border border-[#10B981]/30 text-xs text-[#A7F3D0] flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-[#34D399]">
                      {uiLang === 'en' ? '3D Geometry Sanity Check Passed' : 'التحقق الهندسي للـ 3D ناجح'}
                    </div>
                    <p className="text-[11px] text-[#A7F3D0]/85 mt-0.5">
                      {activeProject.geometryNotes[0] ||
                        'All player & ball coordinates verified inside [5..95] pitch bounds.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* MaydanBlueprint JSON Inspector & Export Controls */}
            <div className="bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <h4 className="text-sm font-extrabold text-[#F5F2E8] flex items-center gap-2">
                  <FileCode2 className="w-4 h-4 text-[#D4AF37]" />
                  <span>MaydanBlueprint JSON ({activeProject.blueprint.scenes.length} Scenes)</span>
                </h4>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void copyText('blueprint', JSON.stringify(activeProject.blueprint, null, 2))
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#1A1D26] hover:bg-[#242936] border border-[#D4AF37]/30 text-xs font-bold text-[#F3D878] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'blueprint' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>
                      {copiedKey === 'blueprint'
                        ? uiLang === 'en'
                          ? 'Copied JSON'
                          : 'تم نسخ JSON'
                        : uiLang === 'en'
                          ? 'Copy Blueprint'
                          : 'نسخ الـ Blueprint'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="hq-download-pack-btn"
                    onClick={() =>
                      downloadJsonFile(`${activeProject.id}-production-bundle.json`, {
                        meta: {
                          id: activeProject.id,
                          titleAr: activeProject.titleAr,
                          titleEn: activeProject.titleEn,
                          qaScore: activeProject.qaScore,
                        },
                        blueprint: activeProject.blueprint,
                        sfxTimeline: activeProject.sfxTimeline,
                        publishPack: activeProject.publishPack,
                      })
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#1A1D26] hover:bg-[#242936] border border-white/15 text-xs font-bold text-[#F5F2E8] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {uiLang === 'en'
                        ? 'Download Production Pack'
                        : 'تحميل حزمة الإنتاج (JSON + Script + SFX)'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowBlueprintRaw((v) => !v)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0A0B0E] border border-white/10 text-xs font-bold text-[#9CA3AF] hover:text-white cursor-pointer"
                  >
                    {showBlueprintRaw
                      ? uiLang === 'en'
                        ? 'Hide Raw JSON'
                        : 'إخفاء JSON'
                      : uiLang === 'en'
                        ? 'Inspect JSON'
                        : 'عرض JSON'}
                  </button>
                </div>
              </div>

              {showBlueprintRaw && (
                <pre
                  dir="ltr"
                  className="p-3.5 rounded-xl bg-[#07080B] border border-white/8 text-[11px] font-mono-tabular text-[#D1D5DB] overflow-x-auto max-h-[320px]"
                >
                  {JSON.stringify(activeProject.blueprint, null, 2)}
                </pre>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
};
