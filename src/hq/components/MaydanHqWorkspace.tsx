import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Brain,
  FolderOpen,
  ClipboardCheck,
  Crown,
  Users,
} from 'lucide-react';
import { computeGrowthBrainSummary } from '../humanizerAndQa';
import {
  PipelinePausedError,
  runCeoExecutiveOrder,
  runMaydanHqPipeline,
  StageExecutionError,
} from '../pipelineRunner';
import { loadHqStateFromStorage, saveHqStateToStorage } from '../storage';
import {
  AgentId,
  AgentStatus,
  CompanyMemoryItem,
  HqFormatChoice,
  HqLanguage,
  HqPitchChoice,
  HqState,
  HqSubTab,
  HqVideoProject,
  InstagramMetrics,
  PipelineCheckpoint,
  WarRoomMessage,
} from '../types';
import { CeoApprovalDesk } from './CeoApprovalDesk';
import { CompanyMemoryView } from './CompanyMemoryView';
import { GrowthBrainView } from './GrowthBrainView';
import { LiveStudioFloor } from './LiveStudioFloor';
import { createMaydanProjectFromHqProject } from '../../core/project/adapters';
import { getMaydanProjectRepository } from '../../core/project/projectRepository';
import type { MaydanProject } from '../../core/project/projectSchema';
import { CanonicalProjectsView } from './CanonicalProjectsView';

interface MaydanHqWorkspaceProps {
  initialLanguage?: HqLanguage;
  onLanguageChange?: (lang: HqLanguage) => void;
  onSendProjectTo3D: (project: HqVideoProject) => void;
  onNotify?: (msg: string) => void;
  onOpenCanonicalProjectIn3D: (project: MaydanProject) => void;
}

const INITIAL_AGENT_STATUSES: Record<AgentId, AgentStatus> = {
  tariq: 'idle',
  karim: 'idle',
  samer: 'idle',
  zain: 'idle',
  laith: 'idle',
  fadi: 'idle',
  omar: 'idle',
  rami: 'idle',
  bassel: 'idle',
};

export const MaydanHqWorkspace: React.FC<MaydanHqWorkspaceProps> = ({
  initialLanguage = 'ar',
  onLanguageChange,
  onSendProjectTo3D,
  onNotify,
  onOpenCanonicalProjectIn3D,
}) => {
  const [lang, setLang] = useState<HqLanguage>(initialLanguage);
  const [subTab, setSubTab] = useState<HqSubTab>('floor');
  const [hqState, setHqState] = useState<HqState>(() => loadHqStateFromStorage());

  const [pitchChoice, setPitchChoice] = useState<HqPitchChoice>('auto');
  const [formatChoice, setFormatChoice] = useState<HqFormatChoice>('auto');
  const [ceoBrief, setCeoBrief] = useState('');
  const [agentStatuses, setAgentStatuses] = useState<Record<AgentId, AgentStatus>>(
    INITIAL_AGENT_STATUSES
  );
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(
    null
  );
  const [stageHeadline, setStageHeadline] = useState('');
  const [failedCheckpoint, setFailedCheckpoint] = useState<{
    error: string;
    checkpoint: PipelineCheckpoint;
  } | null>(null);
  const [isProcessingOrder, setIsProcessingOrder] = useState(false);

  const pausedRef = useRef(false);
  const resumeResolverRef = useRef<((keepGoing: boolean) => void) | null>(null);
  const hqStateRef = useRef(hqState);
  const canonicalMigrationStartedRef = useRef(false);
  hqStateRef.current = hqState;

  // Auto-persist every company state update to localStorage immediately
  useEffect(() => {
    saveHqStateToStorage(hqState);
  }, [hqState]);

  // Import pre-existing HQ projects once so the unified registry is complete
  // even when a project has never been sent to the 3D workspace.
  useEffect(() => {
    if (canonicalMigrationStartedRef.current || hqState.projects.length === 0) return;
    canonicalMigrationStartedRef.current = true;

    void (async () => {
      let failedCount = 0;
      for (const project of hqState.projects) {
        try {
          const canonical = createMaydanProjectFromHqProject(project, { language: lang });
          await getMaydanProjectRepository().save({
            ...canonical,
            status: project.status === 'rejected' ? 'archived' : canonical.status,
          });
        } catch {
          failedCount += 1;
        }
      }
      if (failedCount > 0) {
        onNotify?.(
          lang === 'en'
            ? `Unified registry migration skipped ${failedCount} HQ project(s); the HQ archive is unchanged.`
            : `تعذرت مزامنة ${failedCount} مشروعاً قديماً من HQ؛ أرشيف HQ الأصلي لم يتغير.`
        );
      }
    })();
  }, [hqState.projects, lang, onNotify]);


  const handleSetLang = (next: HqLanguage) => {
    setLang(next);
    onLanguageChange?.(next);
  };

  const growthSummary = useMemo(
    () => computeGrowthBrainSummary(hqState.projects),
    [hqState.projects]
  );

  const producedCount = hqState.projects.filter((p) => p.status !== 'rejected').length;
  const pendingCount = hqState.projects.filter((p) => p.status === 'pending_ceo').length;
  const avgCompanyQuality = useMemo(() => {
    const active = hqState.projects.filter((p) => p.status !== 'rejected');
    if (active.length === 0) return 0;
    const sum = active.reduce((acc, p) => acc + p.qaScore.total, 0);
    return Math.round(sum / active.length);
  }, [hqState.projects]);

  const appendWarRoomMessage = useCallback((msg: WarRoomMessage) => {
    setHqState((prev) => ({
      ...prev,
      warRoomFeed: [...prev.warRoomFeed.slice(-60), msg],
    }));
  }, []);

  const waitWhilePaused = useCallback((): Promise<boolean> => {
    if (!pausedRef.current) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => {
      resumeResolverRef.current = resolve;
    });
  }, []);

  const handleTogglePause = () => {
    if (!isRunning) return;
    if (pausedRef.current) {
      pausedRef.current = false;
      setIsPaused(false);
      resumeResolverRef.current?.(true);
      resumeResolverRef.current = null;
    } else {
      pausedRef.current = true;
      setIsPaused(true);
    }
  };

  const executeSingleRun = useCallback(
    async (resumeCp?: PipelineCheckpoint) => {
      setFailedCheckpoint(null);
      const currentState = hqStateRef.current;
      const summary = computeGrowthBrainSummary(currentState.projects);

      const produced = await runMaydanHqPipeline({
        pitchChoice,
        formatChoice,
        audioLanguage: lang,
        ceoBrief: ceoBrief.trim() || undefined,
        memory: currentState.memory,
        growthBrain: summary,
        resumeCheckpoint: resumeCp,
        callbacks: {
          onAgentStatuses: (patch) =>
            setAgentStatuses((prev) => ({ ...prev, ...patch })),
          onWarRoomMessage: appendWarRoomMessage,
          onStageChange: (_stage, detailAr, detailEn) =>
            setStageHeadline(lang === 'en' ? detailEn : detailAr),
          onCheckpointUpdate: () => {
            // Checkpoint tracked in error path if a step fails
          },
          shouldPause: () => pausedRef.current,
          waitWhilePaused,
        },
      });

      const memItem: CompanyMemoryItem = {
        id: `mem-${produced.id}`,
        projectId: produced.id,
        titleAr: produced.titleAr,
        titleEn: produced.titleEn,
        hookAr: produced.selectedHookAr,
        hookEn: produced.selectedHookEn,
        pitchType: produced.pitchType,
        format: produced.format,
        outcome: 'produced',
        qaScore: produced.qaScore.total,
        createdAt: produced.createdAt,
      };

      setHqState((prev) => ({
        ...prev,
        projects: [produced, ...prev.projects],
        memory: [memItem, ...prev.memory],
        selectedProjectId: produced.id,
      }));

      onNotify?.(
        lang === 'en'
          ? `Delivered to CEO Desk: "${produced.titleEn}" (QA ${produced.qaScore.total}/100)`
          : `تم تسليم فيديو جديد لمكتب الاعتماد: «${produced.titleAr}» (${produced.qaScore.total}/100)`
      );
      return produced;
    },
    [pitchChoice, formatChoice, ceoBrief, appendWarRoomMessage, lang, waitWhilePaused, onNotify]
  );

  const handleRunProduction = async (count: 1 | 5, resumeCp?: PipelineCheckpoint) => {
    if (isRunning) return;
    pausedRef.current = false;
    setIsPaused(false);
    setIsRunning(true);
    setBatchProgress(count > 1 ? { current: 1, total: count } : null);

    try {
      for (let i = 0; i < count; i++) {
        if (count > 1) {
          setBatchProgress({ current: i + 1, total: count });
        }
        await executeSingleRun(i === 0 ? resumeCp : undefined);
      }
      setStageHeadline(
        lang === 'en'
          ? `Production complete! ${count} reel(s) awaiting your decision on the CEO Approval Desk.`
          : `اكتمل الإنتاج بنجاح! تم تسليم ${count === 1 ? 'فيديو جديد' : `${count} فيديوهات جديدة`} لمكتب الاعتماد.`
      );
    } catch (err) {
      if (err instanceof PipelinePausedError) {
        setStageHeadline(lang === 'en' ? 'Production paused.' : 'تم إيقاف الإنتاج مؤقتاً.');
      } else if (err instanceof StageExecutionError) {
        setFailedCheckpoint({ error: err.message, checkpoint: err.checkpoint });
        setStageHeadline(
          lang === 'en'
            ? `Paused at stage "${err.stage}". Click "Retry This Step" to continue without losing completed stages.`
            : `توقفت المرحلة عند خطوة «${err.stage}». اضغط «إعادة محاولة هذه الخطوة» للاستكمال بدون ضياع شغل الموظفين السابقين.`
        );
      } else {
        const msg = err instanceof Error ? err.message : 'Unexpected studio error';
        setStageHeadline(msg);
      }
    } finally {
      setIsRunning(false);
      setIsPaused(false);
      pausedRef.current = false;
      setBatchProgress(null);
    }
  };

  const handleApproveProject = (projectId: string) => {
    setHqState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === projectId ? { ...p, status: 'approved', updatedAt: Date.now() } : p
      ),
      memory: prev.memory.map((m) =>
        m.projectId === projectId ? { ...m, outcome: 'approved' } : m
      ),
    }));
    onNotify?.(
      lang === 'en'
        ? 'Approved! You can log its real Instagram numbers in Growth Brain after 24–48h.'
        : 'تم الاعتماد للنشر! يمكنك إدخال أرقام إنستغرام الحقيقية في تبويب «دماغ النمو والإحصاءات».'
    );
  };

  const handleRejectProject = (projectId: string, reason: string) => {
    setHqState((prev) => {
      const target = prev.projects.find((p) => p.id === projectId);
      const updatedProjects = prev.projects.map((p) =>
        p.id === projectId
          ? { ...p, status: 'rejected' as const, rejectionReason: reason, updatedAt: Date.now() }
          : p
      );
      const hasMem = prev.memory.some((m) => m.projectId === projectId);
      const updatedMemory: CompanyMemoryItem[] = hasMem
        ? prev.memory.map((m) =>
            m.projectId === projectId
              ? { ...m, outcome: 'rejected', reasonAr: reason, reasonEn: reason }
              : m
          )
        : target
          ? [
              {
                id: `mem-rej-${target.id}`,
                projectId: target.id,
                titleAr: target.titleAr,
                titleEn: target.titleEn,
                hookAr: target.selectedHookAr,
                hookEn: target.selectedHookEn,
                pitchType: target.pitchType,
                format: target.format,
                outcome: 'rejected',
                qaScore: target.qaScore.total,
                reasonAr: reason,
                reasonEn: reason,
                createdAt: Date.now(),
              },
              ...prev.memory,
            ]
          : prev.memory;
      const nextSelected =
        updatedProjects.find((p) => p.status !== 'rejected')?.id ?? null;

      return {
        ...prev,
        projects: updatedProjects,
        memory: updatedMemory,
        selectedProjectId: nextSelected,
      };
    });
    onNotify?.(
      lang === 'en'
        ? 'Rejected & logged in Company Memory so the team avoids this angle next time.'
        : 'تم الرفض وحفظ السبب في أرشيف الذاكرة حتى لا يكرر الفريق نفس الغلطة.'
    );
  };

  const handleExecuteCeoOrder = async (project: HqVideoProject, orderText: string) => {
    if (isProcessingOrder) return;
    setIsProcessingOrder(true);
    try {
      const updated = await runCeoExecutiveOrder({
        project,
        ceoOrder: orderText,
        audioLanguage: lang,
        onWarRoomMessage: appendWarRoomMessage,
      });
      setHqState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => (p.id === updated.id ? updated : p)),
      }));
      onNotify?.(
        lang === 'en'
          ? `CEO Order executed! Updated score: ${updated.qaScore.total}/100.`
          : `تم تنفيذ أمر الـ CEO وإعادة الفحص مع فادي! النتيجة الجديدة: ${updated.qaScore.total}/100.`
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : lang === 'en'
            ? 'Failed to execute CEO order.'
            : 'تعذر تنفيذ أمر التعديل عبر Gemini API.'
      );
    } finally {
      setIsProcessingOrder(false);
    }
  };

  const handleSaveInstagramMetrics = (projectId: string, metrics: InstagramMetrics) => {
    setHqState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === projectId
          ? { ...p, instagramMetrics: metrics, updatedAt: Date.now() }
          : p
      ),
    }));
    onNotify?.(
      lang === 'en'
        ? 'Instagram analytics saved! Tariq will use these numbers on the next run.'
        : 'تم حفظ أرقام إنستغرام وتحديث دماغ طارق للدفعة القادمة.'
    );
  };

  const handleUpdateProject = useCallback((projectId: string, updated: HqVideoProject) => {
    setHqState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) => (p.id === projectId ? updated : p)),
    }));
  }, []);

  const subTabs: Array<{
    id: HqSubTab;
    labelAr: string;
    labelEn: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'floor',
      labelAr: 'طابق الشركة الحي',
      labelEn: 'Live Studio Floor',
      icon: <Users className="w-4 h-4" />,
    },
    {
      id: 'desk',
      labelAr: 'مكتب الاعتماد',
      labelEn: 'CEO Approval Desk',
      icon: <ClipboardCheck className="w-4 h-4" />,
      badge: pendingCount,
    },
    {
      id: 'projects',
      labelAr: 'مشاريع MAYDAN الموحدة',
      labelEn: 'Unified Projects',
      icon: <FolderOpen className="w-4 h-4" />,
    },
    {
      id: 'growth',
      labelAr: 'دماغ النمو والإحصاءات',
      labelEn: 'Growth Brain',
      icon: <Brain className="w-4 h-4" />,
    },
    {
      id: 'memory',
      labelAr: 'أرشيف الذاكرة',
      labelEn: 'Company Memory',
      icon: <Archive className="w-4 h-4" />,
      badge: hqState.memory.length,
    },
  ];

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      data-testid="maydan-hq-workspace"
      className="min-h-[calc(100vh-3.5rem)] bg-[#0A0B0E] text-[#F5F2E8] -mx-3 sm:-mx-5 -my-4 sm:-my-6 px-3 sm:px-6 py-4 sm:py-6"
    >
      <div className="max-w-7xl mx-auto space-y-5">
        {/* MAYDAN HQ Executive Header */}
        <header className="bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5 text-[#D4AF37]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-lg sm:text-xl font-black tracking-tight text-[#D4AF37]">
                  MAYDAN HQ
                </h1>
                <span className="text-[11px] font-extrabold tracking-wider text-[#F5F2E8] border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2 py-0.5 rounded-md font-mono-tabular">
                  CEO MODE
                </span>
              </div>
              <p className="text-xs text-[#9CA3AF] mt-0.5">
                {lang === 'en'
                  ? 'Autonomous 3D Football Content Studio · 9 AI Specialists'
                  : 'شركة إنتاج محتوى كرة قدم 3D مؤتمتة بالكامل · 9 موظفين متخصصين'}
              </p>
            </div>
          </div>

          {/* Right Executive Metrics & AR/EN Switch */}
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <div className="flex items-center gap-5 text-xs">
              <div>
                <div className="text-[#8B93A1]">
                  {lang === 'en' ? 'Videos Produced' : 'الفيديوهات المنتجة'}
                </div>
                <div
                  data-testid="hq-produced-count"
                  className="text-base font-black text-[#F5F2E8] font-mono-tabular"
                >
                  {producedCount}
                </div>
              </div>
              <div className="h-7 w-px bg-white/10" aria-hidden="true" />
              <div>
                <div className="text-[#8B93A1]">
                  {lang === 'en' ? 'Avg QA Quality' : 'معدل جودة الشركة'}
                </div>
                <div
                  data-testid="hq-avg-quality"
                  className="text-base font-black text-[#10B981] font-mono-tabular"
                >
                  {avgCompanyQuality > 0 ? `${avgCompanyQuality}/100` : '—'}
                </div>
              </div>
            </div>

            {/* Global HQ AR / EN Switch */}
            <div
              role="group"
              aria-label={lang === 'en' ? 'HQ Language Switch' : 'تبديل لغة مقر الشركة'}
              className="inline-flex p-1 rounded-xl bg-[#0A0B0E] border border-[#D4AF37]/30 shrink-0"
            >
              <button
                type="button"
                data-testid="hq-lang-ar"
                onClick={() => handleSetLang('ar')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                  lang === 'ar'
                    ? 'bg-[#D4AF37] text-[#0A0B0E]'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                AR
              </button>
              <button
                type="button"
                data-testid="hq-lang-en"
                onClick={() => handleSetLang('en')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[#D4AF37] text-[#0A0B0E]'
                    : 'text-[#9CA3AF] hover:text-white'
                }`}
              >
                EN
              </button>
            </div>
          </div>
        </header>

        {/* 4 Tablet-First Sub-Tabs */}
        <nav
          aria-label={lang === 'en' ? 'MAYDAN HQ Sections' : 'أقسام مقر الشركة'}
          className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2.5"
        >
          {subTabs.map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`hq-subtab-${tab.id}`}
                onClick={() => setSubTab(tab.id)}
                className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#D4AF37]/15 border-[#D4AF37]/75 text-[#F3D878]'
                    : 'bg-[#12141A] border-[#D4AF37]/20 text-[#A3AAB8] hover:text-[#F5F2E8] hover:border-[#D4AF37]/40'
                }`}
              >
                {tab.icon}
                <span className="truncate">{lang === 'en' ? tab.labelEn : tab.labelAr}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span className="font-mono-tabular text-[11px] font-black text-[#D4AF37]">
                    ({tab.badge})
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Active Sub-Tab Body */}
        {subTab === 'floor' ? (
          <LiveStudioFloor
            lang={lang}
            agentStatuses={agentStatuses}
            warRoomFeed={hqState.warRoomFeed}
            projects={hqState.projects}
            pitchChoice={pitchChoice}
            formatChoice={formatChoice}
            ceoBrief={ceoBrief}
            onPitchChoiceChange={setPitchChoice}
            onFormatChoiceChange={setFormatChoice}
            onCeoBriefChange={setCeoBrief}
            isRunning={isRunning}
            isPaused={isPaused}
            batchProgress={batchProgress}
            stageHeadline={stageHeadline}
            failedCheckpoint={failedCheckpoint}
            onRunSingle={() => void handleRunProduction(1)}
            onRunBatchFive={() => void handleRunProduction(5)}
            onTogglePause={handleTogglePause}
            onRetryFailedStage={() =>
              failedCheckpoint && void handleRunProduction(1, failedCheckpoint.checkpoint)
            }
            onOpenDesk={() => setSubTab('desk')}
            pendingCount={pendingCount}
          />
        ) : subTab === 'desk' ? (
          <CeoApprovalDesk
            uiLang={lang}
            projects={hqState.projects}
            selectedProjectId={hqState.selectedProjectId}
            onSelectProject={(id) =>
              setHqState((prev) => ({ ...prev, selectedProjectId: id }))
            }
            onApproveProject={handleApproveProject}
            onRejectProject={handleRejectProject}
            onExecuteCeoOrder={handleExecuteCeoOrder}
            onSendTo3DEngine={onSendProjectTo3D}
            onUpdateProject={handleUpdateProject}
            isProcessingOrder={isProcessingOrder}
          />
        ) : subTab === 'projects' ? (
          <CanonicalProjectsView lang={lang} onOpenIn3D={onOpenCanonicalProjectIn3D} />
        ) : subTab === 'growth' ? (
          <GrowthBrainView
            lang={lang}
            projects={hqState.projects}
            summary={growthSummary}
            onSaveMetrics={handleSaveInstagramMetrics}
          />
        ) : (
          <CompanyMemoryView lang={lang} memory={hqState.memory} />
        )}
      </div>
    </div>
  );
};
