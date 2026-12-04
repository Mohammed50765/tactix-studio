import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Copy,
  Flame,
  Lock,
  Play,
  RefreshCw,
  Trophy,
  X,
} from 'lucide-react';
import {
  ALGORITHMIC_ROLE_META,
  DAILY_PUBLISH_TIME_AR,
  MASTER_SERIES_100,
  type MasterSeriesEpisode,
  type MasterSeriesProgressState,
  SEASONS_META,
  type SeasonId,
  buildEpisodeScriptPack,
  buildMasterSeriesReelProject,
  getEpisodeStatus,
  loadMasterSeriesState,
  markEpisodePublished,
  polishMasterSeriesEpisode,
  rewriteLegacyIdeasBatch,
  saveMasterSeriesState,
} from '../data/masterSeries100';
import { useStudioStore } from '../store/useStudioStore';

interface MasterSeriesModalProps {
  open: boolean;
  onClose: () => void;
  onLegacyIdeasRewritten?: () => void;
}

export const MasterSeriesModal: React.FC<MasterSeriesModalProps> = ({
  open,
  onClose,
  onLegacyIdeasRewritten,
}) => {
  const { project, ttsConfig, loadProject, pushToast } = useStudioStore();
  const [seriesState, setSeriesState] = useState<MasterSeriesProgressState>(() =>
    loadMasterSeriesState()
  );
  const [selectedSeason, setSelectedSeason] = useState<SeasonId>(() => {
    const initial = loadMasterSeriesState();
    const activeEp = MASTER_SERIES_100.find((e) => e.number === initial.activeEpisodeNumber);
    return activeEp?.season ?? 1;
  });
  const [isPolishing, setIsPolishing] = useState(false);
  const [isRewritingLegacy, setIsRewritingLegacy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const fresh = loadMasterSeriesState();
    setSeriesState(fresh);
    const activeEp = MASTER_SERIES_100.find((e) => e.number === fresh.activeEpisodeNumber);
    if (activeEp) {
      setSelectedSeason(activeEp.season);
    }
  }, [open]);

  const activeEpisode: MasterSeriesEpisode = useMemo(() => {
    return (
      MASTER_SERIES_100.find((ep) => ep.number === seriesState.activeEpisodeNumber) ??
      MASTER_SERIES_100[1]!
    );
  }, [seriesState.activeEpisodeNumber]);

  const activeSeasonMeta = useMemo(
    () => SEASONS_META.find((s) => s.id === activeEpisode.season) ?? SEASONS_META[0]!,
    [activeEpisode.season]
  );

  const activeScriptPack = useMemo(() => {
    const customOverride = seriesState.customPolishByEpisode[activeEpisode.number];
    if (customOverride) return customOverride;
    const variantIdx = seriesState.polishVariantByEpisode[activeEpisode.number] ?? 0;
    return buildEpisodeScriptPack(activeEpisode, variantIdx);
  }, [
    activeEpisode,
    seriesState.customPolishByEpisode,
    seriesState.polishVariantByEpisode,
  ]);

  const seasonEpisodes = useMemo(
    () => MASTER_SERIES_100.filter((ep) => ep.season === selectedSeason),
    [selectedSeason]
  );

  const currentTabSeasonMeta = useMemo(
    () => SEASONS_META.find((s) => s.id === selectedSeason) ?? SEASONS_META[0]!,
    [selectedSeason]
  );

  if (!open) return null;

  const publishedCount = seriesState.publishedNumbers.length;
  const progressPercent = Math.min(100, Math.round((publishedCount / 100) * 100));
  const activeRoleMeta = ALGORITHMIC_ROLE_META[activeEpisode.role];
  const allCompleted = publishedCount >= 100;

  const handleGenerateEpisode = (episode: MasterSeriesEpisode): void => {
    const customOverride = seriesState.customPolishByEpisode[episode.number];
    const variantIndex = seriesState.polishVariantByEpisode[episode.number] ?? 0;
    const built = buildMasterSeriesReelProject(episode, {
      baseBrand: project.brand,
      variantIndex,
      polishOverride: customOverride,
    });
    loadProject(built);
    pushToast(
      `تم توليد ${episode.badgeLabel} بنجاح (4 نبضات • 31 ثانية • ${ALGORITHMIC_ROLE_META[episode.role].labelAr})`,
      'success'
    );
    onClose();
  };

  const handlePolishActiveEpisode = async (): Promise<void> => {
    if (isPolishing) return;
    setIsPolishing(true);
    try {
      const currentVariant = seriesState.polishVariantByEpisode[activeEpisode.number] ?? 0;
      const nextVariant = (currentVariant + 1) % 3;
      const { pack, usedAi } = await polishMasterSeriesEpisode(
        activeEpisode,
        nextVariant,
        ttsConfig.geminiApiKey
      );
      const nextState: MasterSeriesProgressState = {
        ...seriesState,
        polishVariantByEpisode: {
          ...seriesState.polishVariantByEpisode,
          [activeEpisode.number]: nextVariant,
        },
        customPolishByEpisode: {
          ...seriesState.customPolishByEpisode,
          [activeEpisode.number]: pack,
        },
      };
      setSeriesState(nextState);
      saveMasterSeriesState(nextState);
      pushToast(
        usedAi
          ? `تمت إعادة صياغة ${activeEpisode.badgeLabel} بالفصحى التحليلية الاحترافية عبر Gemini ✨`
          : `تمت إعادة صياغة ${activeEpisode.badgeLabel}: ${pack.angleLabel} ✨`,
        'success'
      );
    } finally {
      setIsPolishing(false);
    }
  };

  const handleMarkActivePublished = (): void => {
    const completedEp = activeEpisode;
    const nextState = markEpisodePublished(seriesState, completedEp.number);
    setSeriesState(nextState);
    saveMasterSeriesState(nextState);

    const nextActiveEp = MASTER_SERIES_100.find((e) => e.number === nextState.activeEpisodeNumber);
    if (nextActiveEp && nextActiveEp.season !== selectedSeason) {
      setSelectedSeason(nextActiveEp.season);
    }

    if (nextState.publishedNumbers.length >= 100) {
      pushToast('مبارك! اكتملت موسوعة ميدان السداسي بالكامل (100 / 100) 🏆', 'success');
    } else if (nextActiveEp) {
      pushToast(
        `تم توثيق نشر ${completedEp.badgeLabel} ✅ • تم فتح ${nextActiveEp.badgeLabel} لليلة القادمة`,
        'success'
      );
    }
  };

  const handleCopyActiveCaption = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(activeScriptPack.seoCaption);
      pushToast(`تم نسخ كابشن ${activeEpisode.badgeLabel} الجاهز للنشر ✅`, 'success');
    } catch {
      pushToast('تعذر النسخ التلقائي للحافظة', 'error');
    }
  };

  const handleBatchRewriteLegacy = (): void => {
    if (isRewritingLegacy) return;
    setIsRewritingLegacy(true);
    try {
      const result = rewriteLegacyIdeasBatch();
      onLegacyIdeasRewritten?.();
      pushToast(
        `تمت إعادة صياغة وترتيب ${result.totalUpgradedCount} فكرة بمعيار المحلل المحترف (الفصحى التحليلية + الإشارات الأربع) ✨`,
        'success'
      );
    } finally {
      setIsRewritingLegacy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="master-series-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-xs md:p-6"
    >
      <div className="flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#FACC15]/30 bg-[#090B10] shadow-2xl">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#FACC15]/20 bg-[#0B0E14] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FACC15] text-[#090B10]">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="master-series-modal-title"
                className="text-base font-black tracking-tight text-[#F8FAFC] sm:text-lg"
              >
                خطة الـ 100 يوم • موسوعة ميدان السداسي
              </h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#94A3B8]">
                <span className="inline-flex items-center gap-1 text-[#FACC15]">
                  <CalendarClock className="h-3.5 w-3.5" />
                  <span>حلقة واحدة يومياً الساعة {DAILY_PUBLISH_TIME_AR}</span>
                </span>
                <span aria-hidden="true">•</span>
                <span>4 مواسم × 25 حلقة</span>
                <span aria-hidden="true">•</span>
                <span>الفصحى التحليلية العصرية</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="batch-rewrite-legacy-btn"
              onClick={handleBatchRewriteLegacy}
              disabled={isRewritingLegacy}
              className="flex items-center gap-1.5 rounded-xl border border-[#FACC15]/45 bg-[#FACC15]/12 px-3.5 py-2 text-xs font-bold text-[#FACC15] transition-colors hover:bg-[#FACC15]/22 disabled:opacity-50"
            >
              <span>✨ إعادة صياغة وترتيب الأفكار القديمة بمعيار المحلل المحترف</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق خطة الـ 100 يوم"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#1E2430] bg-[#0F131B] text-[#94A3B8] transition-colors hover:border-[#FACC15]/40 hover:text-[#F8FAFC]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {/* Top Focus Card: Today's Active Mission */}
          <section
            aria-label="مهمة اليوم"
            data-testid="today-mission-card"
            className="rounded-2xl border border-[#FACC15]/40 bg-gradient-to-br from-[#121620] via-[#0D1017] to-[#090B10] p-4 shadow-lg sm:p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-[#FACC15] px-2.5 py-1 text-xs font-black text-[#090B10]">
                    <Flame className="h-3.5 w-3.5" />
                    <span>مهمة اليوم • {activeEpisode.badgeLabel}</span>
                  </span>

                  <span
                    className="rounded-md border px-2.5 py-1 text-[11px] font-bold"
                    style={{
                      backgroundColor: activeRoleMeta.badgeBg,
                      borderColor: activeRoleMeta.badgeBorder,
                      color: activeRoleMeta.badgeText,
                    }}
                  >
                    الدور الخوارزمي: {activeRoleMeta.labelAr}
                  </span>

                  <span className="rounded-md border border-[#1E2533] bg-[#0B0E14] px-2.5 py-1 text-[11px] font-semibold text-[#CBD5E1]">
                    {activeSeasonMeta.tabLabel}
                  </span>

                  <span className="inline-flex items-center gap-1 rounded-md border border-[#1E2533] bg-[#0B0E14] px-2.5 py-1 text-[11px] font-medium text-[#94A3B8]">
                    <CalendarClock className="h-3 w-3 text-[#FACC15]" />
                    <span>موعد النشر: {DAILY_PUBLISH_TIME_AR}</span>
                  </span>
                </div>

                <h3
                  data-testid="active-episode-title"
                  className="mt-3 text-lg font-black leading-snug text-[#F8FAFC] sm:text-xl"
                >
                  {activeEpisode.title}
                </h3>

                <p className="mt-1 text-xs text-[#94A3B8]">
                  {activeRoleMeta.signalFocusAr} •{' '}
                  <span className="text-[#FACC15]/90">{activeScriptPack.angleLabel}</span>
                  {activeEpisode.hasMaydanOrganizerCue && (
                    <span className="mr-2 text-[#E2E8F0]">
                      • تتضمن إشارة سلسة لمنظم تشكيلة ميدان 6v6
                    </span>
                  )}
                </p>
              </div>

              {/* 100-Day Progress Pill */}
              <div className="w-full shrink-0 rounded-xl border border-[#1E2533] bg-[#090B10]/90 p-3 sm:w-56">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#94A3B8]">تقدّم خطة الـ 100 يوم</span>
                  <span
                    data-testid="master-series-progress-count"
                    className="font-mono-tabular font-black text-[#FACC15]"
                  >
                    {publishedCount} / 100
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#181D27]">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-[#FEF08A] via-[#FACC15] to-[#CA8A04] transition-all duration-300"
                    style={{ width: `${Math.max(2, progressPercent)}%` }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#64748B]">
                  <span>{allCompleted ? 'مكتملة بالكامل 🏆' : `المتبقي ${100 - publishedCount} حلقة`}</span>
                  <span className="font-mono-tabular text-[#CBD5E1]">{progressPercent}%</span>
                </div>
              </div>
            </div>

            {/* Compact 4-Signal Script Preview Strip */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 rounded-xl border border-[#1E2533] bg-[#090B10]/85 p-3 md:grid-cols-3">
              <div className="rounded-lg border border-[#1A202C] bg-[#0D1118] p-2.5">
                <div className="text-[10px] font-bold text-[#FACC15]">
                  النبضة 1 • هوك الاحتفاظ (0–3 ثوانٍ)
                </div>
                <div
                  data-testid="active-hook-preview"
                  className="mt-1 text-xs font-bold text-[#F8FAFC]"
                >
                  {activeScriptPack.hookHeadline}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#94A3B8]">
                  {activeScriptPack.hookNarration}
                </p>
              </div>

              <div className="rounded-lg border border-[#1A202C] bg-[#0D1118] p-2.5">
                <div className="text-[10px] font-bold text-[#FACC15]">
                  النبضة 3 • قاعدة الحفظ (12–25 ثانية)
                </div>
                <div className="mt-1 text-xs font-bold text-[#F8FAFC]">
                  {activeScriptPack.fixHeadline}
                </div>
                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#94A3B8]">
                  {activeScriptPack.fixNarration}
                </p>
              </div>

              <div className="flex flex-col justify-between rounded-lg border border-[#1A202C] bg-[#0D1118] p-2.5">
                <div>
                  <div className="text-[10px] font-bold text-[#FACC15]">
                    النبضة 4 • سؤال التعليقات + الستوري
                  </div>
                  <p className="mt-1 text-xs font-semibold text-[#F8FAFC]">
                    {activeScriptPack.viralCommentCTA}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyActiveCaption()}
                  className="mt-2 inline-flex w-fit items-center gap-1 rounded-md border border-[#FACC15]/30 bg-[#FACC15]/10 px-2 py-1 text-[11px] font-bold text-[#FACC15] hover:bg-[#FACC15]/20"
                >
                  <Copy className="h-3 w-3" />
                  <span>نسخ الكابشن الرباعي الجاهز</span>
                </button>
              </div>
            </div>

            {/* 3 Clean Primary Actions */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                data-testid="generate-today-episode-btn"
                onClick={() => handleGenerateEpisode(activeEpisode)}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#FACC15] px-4 py-2.5 text-xs font-black text-[#090B10] shadow-md transition-transform hover:bg-[#FDE047] active:scale-[0.99] sm:text-sm"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>توليد الحلقة الآن</span>
              </button>

              <button
                type="button"
                data-testid="polish-today-episode-btn"
                onClick={() => void handlePolishActiveEpisode()}
                disabled={isPolishing}
                className="flex items-center justify-center gap-2 rounded-xl border border-[#FACC15]/45 bg-[#121620] px-4 py-2.5 text-xs font-bold text-[#FACC15] transition-colors hover:bg-[#191F2D] disabled:opacity-50 sm:text-sm"
              >
                <RefreshCw className={`h-4 w-4 ${isPolishing ? 'animate-spin' : ''}`} />
                <span>{isPolishing ? 'جاري الصياغة...' : 'إعادة صياغة احترافية'}</span>
              </button>

              <button
                type="button"
                data-testid="mark-published-btn"
                onClick={handleMarkActivePublished}
                disabled={allCompleted}
                className="flex items-center justify-center gap-2 rounded-xl border border-[#10B981]/45 bg-[#10B981]/14 px-4 py-2.5 text-xs font-bold text-[#34D399] transition-colors hover:bg-[#10B981]/22 disabled:opacity-45 sm:text-sm"
              >
                <span>تم النشر ✅</span>
              </button>
            </div>
          </section>

          {/* 4 Clean Season Tabs */}
          <div className="mt-5">
            <div
              role="tablist"
              aria-label="مواسم موسوعة الـ 100 حلقة"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {SEASONS_META.map((season) => {
                const isSelected = selectedSeason === season.id;
                const publishedInSeason = MASTER_SERIES_100.filter(
                  (ep) =>
                    ep.season === season.id && seriesState.publishedNumbers.includes(ep.number)
                ).length;

                return (
                  <button
                    key={season.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    data-testid={`season-tab-${season.id}`}
                    onClick={() => setSelectedSeason(season.id)}
                    className={`flex flex-col items-start rounded-xl border px-3.5 py-2.5 text-right transition-all ${
                      isSelected
                        ? 'border-[#FACC15] bg-[#FACC15]/14 text-[#F8FAFC]'
                        : 'border-[#1B212E] bg-[#0D1017] text-[#94A3B8] hover:border-[#2C3548] hover:text-[#E2E8F0]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span
                        className={`text-xs font-black ${
                          isSelected ? 'text-[#FACC15]' : 'text-[#E2E8F0]'
                        }`}
                      >
                        {season.tabLabel}
                      </span>
                      <span className="font-mono-tabular text-[10px] font-bold text-[#94A3B8]">
                        {publishedInSeason}/25
                      </span>
                    </div>
                    <span className="mt-0.5 line-clamp-1 text-[11px] text-[#94A3B8]">
                      {season.titleAr}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Season Subtitle */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1">
              <div>
                <h4 className="text-sm font-bold text-[#F8FAFC]">{currentTabSeasonMeta.titleAr}</h4>
                <p className="text-xs text-[#64748B]">{currentTabSeasonMeta.subtitleAr}</p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[#94A3B8]">
                <span className="text-[#34D399]">منشورة ✅</span>
                <span className="text-[#FACC15]">نشطة اليوم 🔥</span>
                <span className="text-[#64748B]">مقفولة 🔒</span>
              </div>
            </div>

            {/* 25 Episodes List for Selected Season */}
            <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {seasonEpisodes.map((ep) => {
                const status = getEpisodeStatus(seriesState, ep.number);
                const roleMeta = ALGORITHMIC_ROLE_META[ep.role];
                const isPublished = status === 'published';
                const isActive = status === 'active';
                const isLocked = status === 'locked';

                return (
                  <div
                    key={ep.number}
                    data-testid={`episode-row-${ep.number}`}
                    data-status={status}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
                      isActive
                        ? 'border-[#FACC15]/60 bg-[#141822]'
                        : isPublished
                        ? 'border-[#10B981]/30 bg-[#0D1216]'
                        : 'border-[#181D27] bg-[#0B0E14]/70 opacity-75'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`font-mono-tabular rounded px-1.5 py-0.5 text-[11px] font-black ${
                            isActive
                              ? 'bg-[#FACC15] text-[#090B10]'
                              : isPublished
                              ? 'bg-[#10B981]/18 text-[#34D399]'
                              : 'bg-[#141923] text-[#64748B]'
                          }`}
                        >
                          {ep.code}
                        </span>

                        <span
                          className="rounded border px-1.5 py-0.5 text-[10px] font-bold"
                          style={{
                            backgroundColor: roleMeta.badgeBg,
                            borderColor: roleMeta.badgeBorder,
                            color: roleMeta.badgeText,
                          }}
                        >
                          {roleMeta.labelAr}
                        </span>

                        <span
                          className={`text-[10px] font-bold ${
                            isActive
                              ? 'text-[#FACC15]'
                              : isPublished
                              ? 'text-[#34D399]'
                              : 'text-[#64748B]'
                          }`}
                        >
                          {isPublished
                            ? 'منشورة ✅'
                            : isActive
                            ? 'نشطة اليوم 🔥'
                            : 'مقفولة 🔒'}
                        </span>
                      </div>

                      <div
                        className={`mt-1.5 text-xs font-bold leading-snug ${
                          isLocked ? 'text-[#94A3B8]' : 'text-[#F8FAFC]'
                        }`}
                      >
                        {ep.title}
                      </div>
                    </div>

                    <div className="shrink-0">
                      {isActive ? (
                        <button
                          type="button"
                          onClick={() => handleGenerateEpisode(ep)}
                          className="rounded-lg bg-[#FACC15] px-3 py-1.5 text-[11px] font-black text-[#090B10] hover:bg-[#FDE047]"
                        >
                          توليد الآن
                        </button>
                      ) : isPublished ? (
                        <button
                          type="button"
                          onClick={() => handleGenerateEpisode(ep)}
                          className="rounded-lg border border-[#1E2634] bg-[#111620] px-2.5 py-1.5 text-[11px] font-semibold text-[#CBD5E1] hover:border-[#FACC15]/40 hover:text-[#FACC15]"
                        >
                          فتح
                        </button>
                      ) : (
                        <span
                          aria-label={`الحلقة ${ep.code} مقفولة`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#1B212E] bg-[#0D1017] text-[#475569]"
                        >
                          <Lock className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
