import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, FolderOpen, AlertTriangle } from 'lucide-react';
import { getMaydanProjectRepository } from '../../core/project/projectRepository';
import { compileMaydanProjectForHumanMotion } from '../../core/project/projectCompiler';
import type { MaydanProject } from '../../core/project/projectSchema';
import type { HqLanguage } from '../types';

interface CanonicalProjectsViewProps {
  lang: HqLanguage;
  onOpenIn3D: (project: MaydanProject) => void;
}

const STATUS_LABELS: Record<MaydanProject['status'], { ar: string; en: string }> = {
  draft: { ar: 'مسودة', en: 'Draft' },
  planning: { ar: 'قيد التخطيط', en: 'Planning' },
  simulating: { ar: 'قيد المحاكاة', en: 'Simulating' },
  review: { ar: 'مراجعة', en: 'Review' },
  'ready-to-export': { ar: 'جاهز للإخراج', en: 'Ready to export' },
  exported: { ar: 'تم الإخراج', en: 'Exported' },
  archived: { ar: 'مؤرشف', en: 'Archived' },
};

const SOURCE_LABELS: Record<string, { ar: string; en: string }> = {
  'reel-project': { ar: 'مشروع ريل', en: 'Reel project' },
  'hq-video-project': { ar: 'مشروع HQ', en: 'HQ project' },
  'factory-idea': { ar: 'بنك الأفكار / المصنع', en: 'Factory idea' },
  'director-project': { ar: 'المخرج الواحد', en: 'One-Script Director' },
  'holosim-project': { ar: 'HoloSim', en: 'HoloSim' },
  'tactics-project': { ar: 'الاستوديو التكتيكي', en: 'Tactical Studio' },
};

export const CanonicalProjectsView: React.FC<CanonicalProjectsViewProps> = ({ lang, onOpenIn3D }) => {
  const isArabic = lang === 'ar';
  const [projects, setProjects] = useState<MaydanProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [openingProjectId, setOpeningProjectId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await getMaydanProjectRepository().list();
      setProjects(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Project storage is unavailable.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleOpenIn3D = useCallback(async (project: MaydanProject) => {
    setOpeningProjectId(project.id);
    setOpenError(null);
    try {
      const result = compileMaydanProjectForHumanMotion(project);
      const saved = await getMaydanProjectRepository().save(result.project);
      setProjects((current) => [
        saved,
        ...current.filter((item) => item.id !== saved.id),
      ].sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)));
      onOpenIn3D(saved);
    } catch (cause) {
      setOpenError(cause instanceof Error ? cause.message : 'Could not compile this project into a 3D scene.');
    } finally {
      setOpeningProjectId(null);
    }
  }, [onOpenIn3D]);


  return (
    <section className="space-y-4" data-testid="canonical-projects-view">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#D4AF37]/20 bg-[#11161E] p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#D4AF37]">
            <FolderOpen className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-[#F4F5F7]">
              {isArabic ? 'سجل مشاريع MAYDAN الموحد' : 'MAYDAN Unified Project Registry'}
            </h2>
            <p className="mt-1 text-xs text-[#9AA4B2]">
              {isArabic
                ? 'قراءة مباشرة من قاعدة المشاريع المحلية المشتركة بين وحدات المنصة.'
                : 'Live read from the local canonical project store shared by platform modules.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#D4AF37]/35 bg-[#D4AF37]/10 px-4 text-xs font-bold text-[#F3D878] transition hover:bg-[#D4AF37]/20 disabled:cursor-wait disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          {isArabic ? 'تحديث السجل' : 'Refresh registry'}
        </button>
      </header>

      {openError && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/5 p-3 text-xs text-red-200">
          {openError}
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-bold">{isArabic ? 'تعذر تحميل سجل المشاريع' : 'Could not load project registry'}</p>
            <p className="mt-1 text-xs opacity-80">{error}</p>
          </div>
        </div>
      )}

      {loading && projects.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#11161E] p-10 text-center text-sm text-[#9AA4B2]">
          {isArabic ? 'جارٍ تحميل المشاريع...' : 'Loading projects...'}
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D4AF37]/25 bg-[#11161E] p-10 text-center">
          <FolderOpen className="mx-auto h-8 w-8 text-[#D4AF37]/60" />
          <p className="mt-3 text-sm font-bold text-[#E5E7EB]">
            {isArabic ? 'لا توجد مشاريع موحدة بعد' : 'No canonical projects yet'}
          </p>
          <p className="mt-1 text-xs text-[#9AA4B2]">
            {isArabic
              ? 'عند حفظ فكرة من المصنع أو إرسال مشروع HQ أو حفظ مشهد من المخرج، سيظهر هنا.'
              : 'Factory ideas, HQ transfers and Director scene saves will appear here after synchronization.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {projects.map((project) => {
            const source = project.sourceReferences[0];
            const sourceLabel = source ? SOURCE_LABELS[source.system] : undefined;
            const confidence = project.tacticalPlan?.confidence;
            return (
              <article
                key={project.id}
                className="rounded-xl border border-white/10 bg-[#11161E] p-4 transition hover:border-[#D4AF37]/30"
                data-testid={`canonical-project-${project.id}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="break-words text-sm font-extrabold text-[#F4F5F7]">{project.title}</h3>
                    <p className="mt-1 text-[11px] text-[#9AA4B2]">
                      {sourceLabel ? (isArabic ? sourceLabel.ar : sourceLabel.en) : (isArabic ? 'مشروع مستقل' : 'Standalone project')}
                      {source ? ` · ${source.id}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg border border-[#D4AF37]/25 bg-[#D4AF37]/10 px-2.5 py-1 text-[10px] font-bold text-[#F3D878]">
                    {isArabic ? STATUS_LABELS[project.status].ar : STATUS_LABELS[project.status].en}
                  </span>
                </div>
                {project.tacticalBrief.objective && (
                  <p className="mt-3 line-clamp-2 text-xs leading-6 text-[#C2C8D0]">{project.tacticalBrief.objective}</p>
                )}
                <div className="mt-4 flex flex-wrap gap-2 text-[10px] text-[#AAB2BE]">
                  <span className="rounded-md bg-white/5 px-2 py-1">{project.matchFormat}</span>
                  <span className="rounded-md bg-white/5 px-2 py-1">{project.exportSettings.aspect}</span>
                  <span className="rounded-md bg-white/5 px-2 py-1">{project.exportSettings.durationSec}s</span>
                  {confidence && (
                    <span className="rounded-md bg-white/5 px-2 py-1">
                      {isArabic ? 'الثقة التكتيكية' : 'Tactical confidence'}: {confidence}
                    </span>
                  )}
                </div>
                {project.sceneGraph && (
                  <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-[#9AA4B2]">
                    <span className="rounded-md border border-emerald-500/20 bg-emerald-500/5 px-2 py-1 text-emerald-300">
                      {project.sceneGraph.players.length} {isArabic ? 'لاعبين في مشهد 3D' : '3D actors'}
                    </span>
                    {project.qualityReport && (
                      <span className={`rounded-md border px-2 py-1 ${project.qualityReport.passed ? 'border-emerald-500/20 text-emerald-300' : 'border-amber-500/20 text-amber-300'}`}>
                        {project.qualityReport.passed ? (isArabic ? 'فحص الجودة ناجح' : 'QC passed') : (isArabic ? 'يحتاج مراجعة' : 'Needs review')}
                      </span>
                    )}
                  </div>
                )}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    data-testid={`open-canonical-project-${project.id}`}
                    onClick={() => void handleOpenIn3D(project)}
                    disabled={openingProjectId !== null}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#D4AF37]/45 bg-[#D4AF37]/10 px-4 text-xs font-extrabold text-[#F3D878] transition hover:bg-[#D4AF37]/20 disabled:cursor-wait disabled:opacity-50"
                  >
                    {openingProjectId === project.id ? (
                      <RefreshCw className="h-4 w-4 animate-spin" />
                    ) : (
                      <FolderOpen className="h-4 w-4" />
                    )}
                    {openingProjectId === project.id
                      ? (isArabic ? 'جاري تجهيز المشهد...' : 'Preparing scene...')
                      : project.sceneGraph
                        ? (isArabic ? 'افتح المشهد في 3D' : 'Open scene in 3D')
                        : (isArabic ? 'ابنِ المشهد وافتحه في 3D' : 'Build scene & open in 3D')}
                  </button>
                  {project.sceneGraph && (
                    <span className="text-[10px] text-[#818B99]">
                      {project.sceneGraph.actions.length} {isArabic ? 'حركة' : 'actions'}
                    </span>
                  )}
                </div>
                <footer className="mt-3 border-t border-white/[0.07] pt-3 text-[10px] text-[#818B99]">
                  {isArabic ? 'آخر تحديث' : 'Updated'}: {new Date(project.updatedAt).toLocaleString(isArabic ? 'ar' : 'en')}
                  <span className="mx-2">·</span>
                  v{project.schemaVersion}
                </footer>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
