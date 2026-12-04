import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Lightbulb,
  Play,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  IDEA_CATEGORY_LABELS,
  IDEA_GOAL_LABELS,
  IDEA_STATUS_LABELS,
  IDEA_VAULT_BLUEPRINTS,
  type IdeaAlgorithmGoal,
  type IdeaBlueprint,
  type IdeaCategory,
  type IdeaPublishStatus,
  buildProjectFromIdeaBlueprint,
  generateTrendingIdeasViaAi,
  loadCustomIdeas,
  loadIdeaStatusMap,
  saveCustomIdeas,
  saveIdeaStatus,
} from '../data/ideaVault';
import {
  loadProVaultOverrides,
  rewriteLegacyIdeasBatch,
} from '../data/masterSeries100';
import { getTheme } from '../engine/themes';
import { useStudioStore } from '../store/useStudioStore';

interface IdeaVaultModalProps {
  open: boolean;
  onClose: () => void;
}

export const IdeaVaultModal: React.FC<IdeaVaultModalProps> = ({ open, onClose }) => {
  const { project, ttsConfig, loadProject, pushToast } = useStudioStore();
  const theme = getTheme(project.themeId);

  const [selectedCategory, setSelectedCategory] = useState<'all' | IdeaCategory>('all');
  const [selectedGoal, setSelectedGoal] = useState<'all' | IdeaAlgorithmGoal>('all');
  const [selectedStatus, setSelectedStatus] = useState<'all' | IdeaPublishStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusMap, setStatusMap] = useState<Record<string, IdeaPublishStatus>>(() =>
    loadIdeaStatusMap()
  );
  const [customIdeas, setCustomIdeas] = useState<IdeaBlueprint[]>(() => loadCustomIdeas());
  const [proOverrides, setProOverrides] = useState<Record<string, IdeaBlueprint>>(() =>
    loadProVaultOverrides()
  );
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);

  const allIdeas = useMemo(() => {
    const mergedVault = IDEA_VAULT_BLUEPRINTS.map((bp) => proOverrides[bp.id] ?? bp);
    return [...customIdeas, ...mergedVault];
  }, [customIdeas, proOverrides]);

  const filteredIdeas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allIdeas.filter((idea) => {
      if (selectedCategory !== 'all' && idea.category !== selectedCategory) return false;
      if (selectedGoal !== 'all' && idea.algorithmGoal !== selectedGoal) return false;
      const st: IdeaPublishStatus = statusMap[idea.id] ?? 'new';
      if (selectedStatus !== 'all' && st !== selectedStatus) return false;
      if (q) {
        const hay = `${idea.title} ${idea.seriesTag} ${idea.promptSeed} ${idea.hookOptions.shock}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allIdeas, selectedCategory, selectedGoal, selectedStatus, searchQuery, statusMap]);

  if (!open) return null;

  const handleStatusChange = (ideaId: string, nextStatus: IdeaPublishStatus): void => {
    const updated = saveIdeaStatus(ideaId, nextStatus);
    setStatusMap(updated);
  };

  const handleBuildReelImmediately = (idea: IdeaBlueprint): void => {
    const builtProject = buildProjectFromIdeaBlueprint(idea, project.brand);
    const totalSec = Math.round(
      builtProject.scenes.reduce((acc, s) => acc + s.durationMs, 0) / 1000
    );
    loadProject(builtProject);
    handleStatusChange(idea.id, 'in_progress');
    pushToast(
      `تم بناء الريل فوراً (${builtProject.scenes.length} مشاهد • ${totalSec} ثانية): ${idea.title}`,
      'success'
    );
    onClose();
  };

  const handleCopyLaunchPack = async (idea: IdeaBlueprint): Promise<void> => {
    const bundle = [
      `🎯 العنوان (صدمة): ${idea.hookOptions.shock}`,
      `💡 العنوان (فضول): ${idea.hookOptions.curiosity}`,
      `🔥 العنوان (تحدي): ${idea.hookOptions.challenge}`,
      '',
      '📝 الكابشن الجاهز للنشر:',
      idea.seoCaption,
      '',
      `📌 أول تعليق مثبت: ${idea.pinnedComment}`,
      `🖼️ النص البديل (Alt-Text): ${idea.altText}`,
      `🏷️ المواضيع (Topics): ${idea.instagramTopics.join(' • ')}`,
      `📁 اسم الملف (SEO): ${idea.seoFilename}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(bundle);
      pushToast('تم نسخ عدة النشر الكاملة للحافظة ✅', 'success');
    } catch {
      pushToast('تعذر النسخ التلقائي للحافظة', 'error');
    }
  };

  const handleGenerateTrendingBatch = async (): Promise<void> => {
    if (isGeneratingAi) return;
    setIsGeneratingAi(true);
    try {
      const targetCat: IdeaCategory =
        selectedCategory === 'all' ? 'cam_mastery' : selectedCategory;
      const generated = await generateTrendingIdeasViaAi(
        targetCat,
        allIdeas.filter((i) => i.category === targetCat).length,
        ttsConfig.geminiApiKey
      );
      const nextCustom = [...generated, ...customIdeas];
      setCustomIdeas(nextCustom);
      saveCustomIdeas(nextCustom);
      pushToast(`تم توليد 10 أفكار ترند جديدة في ${IDEA_CATEGORY_LABELS[targetCat]} ⚡`, 'success');
    } catch {
      pushToast('حدث خطأ أثناء توليد الأفكار الجديدة', 'error');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const publishedCount = allIdeas.filter((i) => statusMap[i.id] === 'published').length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="idea-vault-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 md:p-6"
    >
      <div className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#242B27] bg-[#111513]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#242B27] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[#0B0D0C]"
              style={{ backgroundColor: theme.accent }}
            >
              <Lightbulb className="h-5 w-5" />
            </div>
            <div>
              <h2 id="idea-vault-modal-title" className="text-base font-bold text-[#F4F7F5]">
                مكتبة الأفكار الفيرال الجاهزة ({allIdeas.length} خطة ريلز)
              </h2>
              <p className="text-xs text-[#8A948E]">
                مخططات تكتيكية كاملة مع الهوكات الثلاثية، جسر الحلقة اللانهائية، وعدة النشر SEO • منشور:{' '}
                <span className="font-bold text-[#C9F73A]">{publishedCount}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="vault-batch-rewrite-btn"
              onClick={() => {
                const res = rewriteLegacyIdeasBatch(customIdeas);
                setCustomIdeas(res.upgradedCustomIdeas);
                setProOverrides(res.upgradedVaultOverrides);
                pushToast(
                  `تمت إعادة صياغة وترتيب ${res.totalUpgradedCount} فكرة بمعيار المحلل المحترف ✨`,
                  'success'
                );
              }}
              className="flex items-center gap-1.5 rounded-xl border border-[#FACC15]/50 bg-[#FACC15]/14 px-3 py-2 text-xs font-bold text-[#FACC15] hover:bg-[#FACC15]/24"
            >
              <span>✨ إعادة صياغة وترتيب الأفكار القديمة بمعيار المحلل المحترف</span>
            </button>
            <button
              type="button"
              onClick={() => void handleGenerateTrendingBatch()}
              disabled={isGeneratingAi}
              className="flex items-center gap-1.5 rounded-xl border border-[#C9F73A]/50 bg-[#C9F73A]/15 px-3 py-2 text-xs font-bold text-[#C9F73A] hover:bg-[#C9F73A]/25 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              <span>
                {isGeneratingAi ? 'جاري توليد 10 أفكار...' : 'توليد 10 أفكار ترند جديدة'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق مكتبة الأفكار"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#242B27] text-[#B5BDB8] hover:text-[#F4F7F5]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col gap-2.5 border-b border-[#1E2420] bg-[#0D100E] px-5 py-3">
          {/* Category Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                selectedCategory === 'all'
                  ? 'bg-[#C9F73A] text-[#0B0D0C]'
                  : 'border border-[#242B27] bg-[#141916] text-[#B5BDB8]'
              }`}
            >
              الكل ({allIdeas.length})
            </button>
            {(Object.keys(IDEA_CATEGORY_LABELS) as IdeaCategory[]).map((cat) => {
              const active = selectedCategory === cat;
              const count = allIdeas.filter((i) => i.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#C9F73A] text-[#0B0D0C]'
                      : 'border border-[#242B27] bg-[#141916] text-[#B5BDB8] hover:text-[#F4F7F5]'
                  }`}
                >
                  {IDEA_CATEGORY_LABELS[cat]} ({count})
                </button>
              );
            })}
          </div>

          {/* Search + Algorithm Goal + Publish Status Filters */}
          <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
            <div className="relative">
              <Search className="pointer-events-none absolute right-3 top-2.5 h-3.5 w-3.5 text-[#8A948E]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث عن تكتيك، صانع ألعاب، سداسي، هوك..."
                className="w-full rounded-lg border border-[#242B27] bg-[#141916] py-1.5 pr-9 pl-3 text-xs text-[#F4F7F5] focus:border-[#C9F73A] focus:outline-none"
              />
            </div>

            <select
              aria-label="فلترة حسب هدف الخوارزمية"
              value={selectedGoal}
              onChange={(e) => setSelectedGoal(e.target.value as 'all' | IdeaAlgorithmGoal)}
              className="rounded-lg border border-[#242B27] bg-[#141916] px-3 py-1.5 text-xs text-[#F4F7F5]"
            >
              <option value="all">كل أهداف الخوارزمية (Algorithm Goal)</option>
              {(Object.keys(IDEA_GOAL_LABELS) as IdeaAlgorithmGoal[]).map((g) => (
                <option key={g} value={g}>
                  {IDEA_GOAL_LABELS[g]}
                </option>
              ))}
            </select>

            <select
              aria-label="فلترة حسب حالة النشر"
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value as 'all' | IdeaPublishStatus)}
              className="rounded-lg border border-[#242B27] bg-[#141916] px-3 py-1.5 text-xs text-[#F4F7F5]"
            >
              <option value="all">كل حالات النشر (جديد / قيد العمل / تم النشر)</option>
              {(Object.keys(IDEA_STATUS_LABELS) as IdeaPublishStatus[]).map((st) => (
                <option key={st} value={st}>
                  {IDEA_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Blueprint Cards Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          {filteredIdeas.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center text-center text-xs text-[#8A948E]">
              لا توجد أفكار مطابقة للفلتر الحالي. جرب تغيير التصنيف أو البحث.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {filteredIdeas.map((idea) => {
                const st: IdeaPublishStatus = statusMap[idea.id] ?? 'new';
                return (
                  <div
                    key={idea.id}
                    className="flex flex-col justify-between rounded-xl border border-[#242B27] bg-[#141916] p-4 transition-colors hover:border-[#38443D]"
                  >
                    <div>
                      {/* Top Meta Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded-md bg-[#0B0D0C] px-2 py-0.5 text-[11px] font-semibold text-[#C9F73A]">
                          {idea.seriesTag}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-md border border-[#242B27] bg-[#0B0D0C] px-2 py-0.5 text-[10px] text-[#B5BDB8]">
                            {IDEA_GOAL_LABELS[idea.algorithmGoal]}
                          </span>
                          <select
                            aria-label={`حالة نشر ${idea.title}`}
                            value={st}
                            onChange={(e) =>
                              handleStatusChange(idea.id, e.target.value as IdeaPublishStatus)
                            }
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                              st === 'published'
                                ? 'border-[#10B981]/50 bg-[#10B981]/15 text-[#10B981]'
                                : st === 'in_progress'
                                ? 'border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#F59E0B]'
                                : 'border-[#242B27] bg-[#0B0D0C] text-[#8A948E]'
                            }`}
                          >
                            <option value="new">جديد</option>
                            <option value="in_progress">قيد العمل</option>
                            <option value="published">تم النشر ✅</option>
                          </select>
                        </div>
                      </div>

                      {/* Title */}
                      <h3 className="mt-2.5 text-sm font-bold text-[#F4F7F5]">{idea.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-[#9CA6A0]">
                        {idea.promptSeed}
                      </p>

                      {/* 3 Hook Variants Preview */}
                      <div className="mt-3 flex flex-col gap-1 rounded-lg bg-[#0B0D0C] p-2.5 text-[11px]">
                        <div className="text-[#FDA4AF]">
                          <span className="font-bold">⚡ هوك صدمة: </span>
                          {idea.hookOptions.shock}
                        </div>
                        <div className="text-[#FDE68A]">
                          <span className="font-bold">🔍 هوك فضول: </span>
                          {idea.hookOptions.curiosity}
                        </div>
                        <div className="text-[#A7F3D0]">
                          <span className="font-bold">🎯 هوك تحدي: </span>
                          {idea.hookOptions.challenge}
                        </div>
                      </div>

                      {/* Recommended VFX tags */}
                      <div className="mt-2.5 flex flex-wrap items-center gap-1">
                        {idea.recommendedVfx.map((vfx) => (
                          <span
                            key={vfx}
                            className="rounded border border-[#242B27] bg-[#0B0D0C] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[#8A948E]"
                          >
                            {vfx}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="mt-4 flex items-center gap-2 border-t border-[#1E2420] pt-3">
                      <button
                        type="button"
                        onClick={() => handleBuildReelImmediately(idea)}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold text-[#0B0D0C]"
                        style={{ backgroundColor: theme.accent }}
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>بناء الريل فوراً</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyLaunchPack(idea)}
                        className="flex items-center justify-center gap-1.5 rounded-lg border border-[#242B27] bg-[#0B0D0C] px-3 py-2 text-xs font-semibold text-[#E4EAE6] hover:border-[#C9F73A]"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>نسخ عدة النشر</span>
                      </button>
                      {st === 'published' && (
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-[#10B981]"
                          aria-label="تم النشر"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
