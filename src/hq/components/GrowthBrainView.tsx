import React, { useState } from 'react';
import { BarChart3, Brain, CheckCircle2, Save, TrendingUp } from 'lucide-react';
import { VIRAL_FORMAT_MAP } from '../agents';
import {
  GrowthBrainSummary,
  HqLanguage,
  HqVideoProject,
  InstagramMetrics,
} from '../types';
import { AgentAvatar } from './AgentAvatars';

interface GrowthBrainViewProps {
  lang: HqLanguage;
  projects: HqVideoProject[];
  summary: GrowthBrainSummary;
  onSaveMetrics: (projectId: string, metrics: InstagramMetrics) => void;
}

export const GrowthBrainView: React.FC<GrowthBrainViewProps> = ({
  lang,
  projects,
  summary,
  onSaveMetrics,
}) => {
  const approvedProjects = projects.filter((p) => p.status === 'approved');
  const [editingId, setEditingId] = useState<string | null>(approvedProjects[0]?.id ?? null);
  const activeProj = approvedProjects.find((p) => p.id === editingId) ?? approvedProjects[0] ?? null;

  const [skipRate, setSkipRate] = useState<string>(() =>
    activeProj?.instagramMetrics ? String(activeProj.instagramMetrics.skipRatePct) : '28'
  );
  const [retention, setRetention] = useState<string>(() =>
    activeProj?.instagramMetrics ? String(activeProj.instagramMetrics.avgRetentionPct) : '92'
  );
  const [shares, setShares] = useState<string>(() =>
    activeProj?.instagramMetrics ? String(activeProj.instagramMetrics.shares) : '250'
  );
  const [comments, setComments] = useState<string>(() =>
    activeProj?.instagramMetrics ? String(activeProj.instagramMetrics.comments) : '85'
  );
  const [views, setViews] = useState<string>(() =>
    activeProj?.instagramMetrics ? String(activeProj.instagramMetrics.views) : '24000'
  );
  const [savedBanner, setSavedBanner] = useState(false);

  const selectForLogging = (proj: HqVideoProject) => {
    setEditingId(proj.id);
    setSavedBanner(false);
    if (proj.instagramMetrics) {
      setSkipRate(String(proj.instagramMetrics.skipRatePct));
      setRetention(String(proj.instagramMetrics.avgRetentionPct));
      setShares(String(proj.instagramMetrics.shares));
      setComments(String(proj.instagramMetrics.comments));
      setViews(String(proj.instagramMetrics.views));
    } else {
      setSkipRate('');
      setRetention('');
      setShares('');
      setComments('');
      setViews('');
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProj) return;
    const skipNum = Number(skipRate);
    const retNum = Number(retention);
    const sharesNum = Number(shares);
    const commentsNum = Number(comments);
    const viewsNum = Number(views);

    if (
      !Number.isFinite(skipNum) ||
      !Number.isFinite(retNum) ||
      !Number.isFinite(sharesNum) ||
      !Number.isFinite(commentsNum) ||
      !Number.isFinite(viewsNum) ||
      viewsNum <= 0
    ) {
      return;
    }

    onSaveMetrics(activeProj.id, {
      skipRatePct: Math.max(0, Math.min(100, skipNum)),
      avgRetentionPct: Math.max(0, Math.min(300, retNum)),
      shares: Math.max(0, Math.round(sharesNum)),
      comments: Math.max(0, Math.round(commentsNum)),
      views: Math.max(1, Math.round(viewsNum)),
      loggedAt: Date.now(),
    });
    setSavedBanner(true);
    window.setTimeout(() => setSavedBanner(false), 2600);
  };

  return (
    <div className="space-y-5">
      {/* Automated Growth Intelligence KPI Row */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-bold text-[#9CA3AF]">
            {lang === 'en' ? 'Strongest Format Right Now' : 'أقوى نمط فيديوهات عندك حالياً'}
          </div>
          <div
            data-testid="hq-growth-best-format"
            className="text-lg font-black text-[#D4AF37] mt-1.5"
          >
            {summary.bestFormat
              ? lang === 'en'
                ? VIRAL_FORMAT_MAP[summary.bestFormat].labelEn
                : VIRAL_FORMAT_MAP[summary.bestFormat].shortAr
              : lang === 'en'
                ? 'Awaiting IG Data'
                : 'بانتظار أول بيانات'}
          </div>
          <p className="text-xs text-[#9CA3AF] font-mono-tabular mt-1">
            {summary.bestFormat
              ? lang === 'en'
                ? `~${summary.bestFormatAvgShares} avg shares / reel`
                : `متوسط ${summary.bestFormatAvgShares} مشاركة لكل ريل`
              : lang === 'en'
                ? 'Log 1 approved video below'
                : 'سجّل أرقام أول فيديو معتمد بالأسفل'}
          </p>
        </div>

        <div className="bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-bold text-[#9CA3AF]">
            {lang === 'en' ? 'Lowest 3-Sec Skip Rate' : 'أقل معدل تخطي (أول 3 ثواني)'}
          </div>
          <div
            data-testid="hq-growth-lowest-skip"
            className="text-lg font-black text-[#10B981] font-mono-tabular mt-1.5"
          >
            {summary.lowestSkipRatePct !== null ? `${summary.lowestSkipRatePct}%` : '—'}
          </div>
          <p className="text-xs text-[#9CA3AF] font-mono-tabular mt-1">
            {summary.avgRetentionPct !== null
              ? lang === 'en'
                ? `Avg Watch Retention: ${summary.avgRetentionPct}% · ${summary.totalShares} shares`
                : `متوسط وقت المشاهدة: ${summary.avgRetentionPct}% · ${summary.totalShares} مشاركة`
              : lang === 'en'
                ? 'No metrics logged yet'
                : 'لم تُسجل أرقام بعد'}
          </p>
        </div>

        <div className="bg-[#12141A] border border-[#D4AF37]/30 rounded-2xl p-4 sm:p-5 flex items-start gap-3">
          <AgentAvatar agentId="tariq" size={44} className="shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#D4AF37] flex items-center gap-1.5">
              <Brain className="w-3.5 h-3.5" />
              <span>
                {lang === 'en' ? "Tariq's Next-Batch Strategy" : 'توصية طارق للدفعة القادمة'}
              </span>
            </div>
            <p
              data-testid="hq-tariq-recommendation"
              className="text-xs text-[#E5E7EB] leading-relaxed mt-1"
            >
              {lang === 'en' ? summary.tariqRecommendationEn : summary.tariqRecommendationAr}
            </p>
          </div>
        </div>
      </section>

      {/* Main Split: Approved Videos List + 4-Metric Instagram Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Approved Reels List */}
        <section className="lg:col-span-6 bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-[#F5F2E8] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#D4AF37]" />
              <span>
                {lang === 'en'
                  ? `Approved Reels (${approvedProjects.length})`
                  : `الفيديوهات المعتمدة والمنشورة (${approvedProjects.length})`}
              </span>
            </h3>
            <span className="text-[11px] text-[#9CA3AF]">
              {lang === 'en' ? 'Auto-injected into Tariq Stage 1' : 'تُحقن تلقائياً في عقل طارق'}
            </span>
          </div>

          {approvedProjects.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#8B93A1] border border-dashed border-white/10 rounded-xl">
              {lang === 'en'
                ? 'Approve a video from the CEO Desk first to unlock real Instagram performance tracking.'
                : 'اعتمد فيديو من مكتب الاعتماد أولاً لتظهر بطاقته هنا وتُسجّل أرقام إنستغرام الحقيقية.'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {approvedProjects.map((proj) => {
                const isSelected = activeProj?.id === proj.id;
                const m = proj.instagramMetrics;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => selectForLogging(proj)}
                    className={`w-full text-start p-3.5 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#191C25] border-[#D4AF37]/75'
                        : 'bg-[#0A0B0E] border-white/8 hover:border-[#D4AF37]/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular mb-1">
                      <span className="text-[#D4AF37] font-bold">
                        {proj.pitchType} ·{' '}
                        {lang === 'en'
                          ? VIRAL_FORMAT_MAP[proj.format].shortEn
                          : VIRAL_FORMAT_MAP[proj.format].shortAr}
                      </span>
                      <span className="text-[#10B981] font-bold">QA {proj.qaScore.total}/100</span>
                    </div>
                    <p className="text-xs sm:text-sm font-extrabold text-[#F5F2E8]">
                      {lang === 'en' ? proj.titleEn : proj.titleAr}
                    </p>
                    {m ? (
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] font-mono-tabular text-[#A3AAB8]">
                        <span>
                          {lang === 'en' ? 'Skip' : 'تخطي'}:{' '}
                          <strong className="text-[#F5F2E8]">{m.skipRatePct}%</strong>
                        </span>
                        <span>
                          {lang === 'en' ? 'Retention' : 'مشاهدة'}:{' '}
                          <strong className="text-[#10B981]">{m.avgRetentionPct}%</strong>
                        </span>
                        <span>
                          {lang === 'en' ? 'Shares' : 'مشاركات'}:{' '}
                          <strong className="text-[#D4AF37]">{m.shares}</strong>
                        </span>
                        <span>
                          {lang === 'en' ? 'Views' : 'مشاهدات'}:{' '}
                          <strong className="text-[#F5F2E8]">{m.views.toLocaleString()}</strong>
                        </span>
                      </div>
                    ) : (
                      <p className="mt-2 text-[11px] text-[#F59E0B]">
                        {lang === 'en'
                          ? 'Awaiting 24–48h Instagram metrics...'
                          : 'بانتظار إدخال أرقام إنستغرام بعد 24–48 ساعة...'}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 4-Metric Real Instagram Entry Form */}
        <section className="lg:col-span-6 bg-[#12141A] border border-[#D4AF37]/25 rounded-2xl p-4 sm:p-5 space-y-4">
          <div>
            <h3 className="text-sm font-extrabold text-[#F5F2E8] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#10B981]" />
              <span>
                {lang === 'en'
                  ? 'Log Real Instagram Metrics (24–48h Post-Publish)'
                  : 'إدخال أرقام إنستغرام الحقيقية (بعد 24–48 ساعة)'}
              </span>
            </h3>
            {activeProj && (
              <p className="text-xs text-[#D4AF37] font-semibold mt-1">
                {lang === 'en' ? activeProj.titleEn : activeProj.titleAr}
              </p>
            )}
          </div>

          {!activeProj ? (
            <p className="text-xs text-[#8B93A1]">
              {lang === 'en'
                ? 'Select an approved video on the left to record its real Instagram stats.'
                : 'اختر فيديو معتمد من القائمة لتسجيل إحصاءاته الحقيقية.'}
            </p>
          ) : (
            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[#D1D5DB]">
                    {lang === 'en' ? '1. First 3s Skip Rate (%)' : '1. نسبة التخطي بأول 3 ثواني (%)'}
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    required
                    data-testid="hq-metric-skip"
                    value={skipRate}
                    onChange={(e) => setSkipRate(e.target.value)}
                    placeholder="24.5"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0A0B0E] border border-[#D4AF37]/25 text-sm font-mono-tabular text-[#F5F2E8] focus:outline-none focus:border-[#D4AF37]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[#D1D5DB]">
                    {lang === 'en'
                      ? '2. Avg Watch Time / Retention (%)'
                      : '2. متوسط وقت المشاهدة / الاحتفاظ (%)'}
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="300"
                    required
                    data-testid="hq-metric-retention"
                    value={retention}
                    onChange={(e) => setRetention(e.target.value)}
                    placeholder="98.0"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0A0B0E] border border-[#D4AF37]/25 text-sm font-mono-tabular text-[#F5F2E8] focus:outline-none focus:border-[#D4AF37]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[#D1D5DB]">
                    {lang === 'en' ? '3. Total Shares' : '3. عدد المشاركات (Shares)'}
                  </span>
                  <input
                    type="number"
                    min="0"
                    required
                    data-testid="hq-metric-shares"
                    value={shares}
                    onChange={(e) => setShares(e.target.value)}
                    placeholder="520"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0A0B0E] border border-[#D4AF37]/25 text-sm font-mono-tabular text-[#F5F2E8] focus:outline-none focus:border-[#D4AF37]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-bold text-[#D1D5DB]">
                    {lang === 'en' ? '4a. Comments' : '4أ. عدد التعليقات (Comments)'}
                  </span>
                  <input
                    type="number"
                    min="0"
                    required
                    data-testid="hq-metric-comments"
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    placeholder="140"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0A0B0E] border border-[#D4AF37]/25 text-sm font-mono-tabular text-[#F5F2E8] focus:outline-none focus:border-[#D4AF37]"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-bold text-[#D1D5DB]">
                  {lang === 'en' ? '4b. Total Views' : '4ب. إجمالي المشاهدات (Views)'}
                </span>
                <input
                  type="number"
                  min="1"
                  required
                  data-testid="hq-metric-views"
                  value={views}
                  onChange={(e) => setViews(e.target.value)}
                  placeholder="48000"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0A0B0E] border border-[#D4AF37]/25 text-sm font-mono-tabular text-[#F5F2E8] focus:outline-none focus:border-[#D4AF37]"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="submit"
                  data-testid="hq-save-metrics-btn"
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#E2C15A] text-[#0A0B0E] font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>
                    {lang === 'en'
                      ? 'Save Stats & Train Tariq'
                      : 'حفظ الإحصاءات وتحديث دماغ طارق'}
                  </span>
                </button>

                {savedBanner && (
                  <span className="text-xs font-bold text-[#10B981] inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    {lang === 'en'
                      ? 'Saved! Injected into Tariq’s next run.'
                      : 'تم الحفظ! ستُحقن تلقائياً في الدفعة القادمة.'}
                  </span>
                )}
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
};
