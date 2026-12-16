import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  analyzeAccountPerformance,
  computeReelPerformanceIndex,
} from '../performanceEngine';
import {
  CognitiveFormat,
  HookPattern,
  IdeaRecord,
  PILLAR_LABELS,
  PillarId,
  PitchFormat,
  PerformanceLog,
  ScoringWeights,
} from '../types';

interface PerformanceViewProps {
  logs: PerformanceLog[];
  ideas: IdeaRecord[];
  onAddLog: (log: PerformanceLog) => void;
  onDeleteLog: (id: string) => void;
  onApplyCalibratedWeights: (weights: ScoringWeights) => void;
  onGenerateFromWinningPrinciple: (pillar: PillarId, format: CognitiveFormat) => void;
  onGenerateReplyReelFromComment?: (comment: string, log: PerformanceLog) => void;
}

const PILLAR_KEYS = Object.keys(PILLAR_LABELS) as PillarId[];
const HOOK_PATTERNS: HookPattern[] = [
  'كشف غير متوقع',
  'خطأ شائع ومكلف',
  'سؤال وموقف يثير الفضول',
  'مقارنة حاسمة بين خيارين',
  'مشكلة يعيشها اللاعب بالملعب',
  'نتيجة تكتيكية صادمة',
  'إعادة تفسير موقف مألوف',
];
const COGNITIVE_FORMATS: CognitiveFormat[] = [
  'صدمة خطأ وحل',
  'فخ تكتيكي',
  'مقارنة بين قرارين أو خطتين',
  'سيناريو إنقاذ أزمة أثناء المباراة',
  'كشف سر بصري',
  'محتوى تحليلي',
  'نقاش كروي جدلي حقيقي',
];

export const PerformanceView: React.FC<PerformanceViewProps> = ({
  logs,
  ideas,
  onAddLog,
  onDeleteLog,
  onApplyCalibratedWeights,
  onGenerateFromWinningPrinciple,
  onGenerateReplyReelFromComment,
}) => {
  const [title, setTitle] = useState('');
  const [linkedIdeaId, setLinkedIdeaId] = useState<string>('');
  const [pitchFormat, setPitchFormat] = useState<PitchFormat>('7v7');
  const [pillar, setPillar] = useState<PillarId>('formations');
  const [hookPattern, setHookPattern] = useState<HookPattern>('خطأ شائع ومكلف');
  const [cognitiveFormat, setCognitiveFormat] = useState<CognitiveFormat>('صدمة خطأ وحل');
  const [durationSec, setDurationSec] = useState(32);
  const [views, setViews] = useState(24000);
  const [reach, setReach] = useState(21500);
  const [avgWatchTimeSec, setAvgWatchTimeSec] = useState(21);
  const [skipRatePct, setSkipRatePct] = useState<string>('32');
  const [shares, setShares] = useState(840);
  const [saves, setSaves] = useState(1120);
  const [comments, setComments] = useState(145);
  const [likes, setLikes] = useState(1950);
  const [newFollows, setNewFollows] = useState(290);
  const [retentionNote, setRetentionNote] = useState('');
  const [recurringComment, setRecurringComment] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [weightsAppliedNotice, setWeightsAppliedNotice] = useState(false);

  const benchmarks = useMemo(() => analyzeAccountPerformance(logs), [logs]);

  const handleLinkIdea = (id: string) => {
    setLinkedIdeaId(id);
    const found = ideas.find((i) => i.id === id);
    if (found) {
      setTitle(found.title);
      setPitchFormat(found.pitchFormat);
      setPillar(found.pillar);
      setHookPattern(found.hookPattern);
      setCognitiveFormat(found.cognitiveFormat);
      if (found.production) {
        setDurationSec(Math.round(found.production.totalDurationSec));
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || views <= 0 || durationSec <= 0) {
      setFormError('يرجى إدخال عنوان الريل وعدد المشاهدات والمدة الصحيحة.');
      return;
    }
    setFormError(null);
    const parsedSkip = skipRatePct.trim() === '' ? null : Number(skipRatePct);
    const newLog: PerformanceLog = {
      id: `perf-${Date.now().toString(36)}`,
      ideaId: linkedIdeaId || null,
      title: title.trim(),
      pitchFormat,
      pillar,
      hookPattern,
      cognitiveFormat,
      durationSec: Math.max(5, Number(durationSec)),
      views: Math.max(1, Number(views)),
      reach: Math.max(1, Number(reach || views)),
      avgWatchTimeSec: Math.max(0, Number(avgWatchTimeSec)),
      skipRatePct: parsedSkip !== null && Number.isFinite(parsedSkip) ? parsedSkip : null,
      retentionCurveNote: retentionNote.trim(),
      recurringComment: recurringComment.trim() || undefined,
      shares: Math.max(0, Number(shares)),
      saves: Math.max(0, Number(saves)),
      comments: Math.max(0, Number(comments)),
      likes: Math.max(0, Number(likes)),
      newFollows: Math.max(0, Number(newFollows)),
      publishedAt: new Date().toISOString().slice(0, 10),
      createdAt: Date.now(),
    };
    onAddLog(newLog);
    setTitle('');
    setLinkedIdeaId('');
    setRetentionNote('');
    setRecurringComment('');
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header & Account-Only Averages */}
      <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-[#F3F3EE] flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#F5B700]" />
              ذاكرة الأداء والتعلم المستمر (Performance Memory)
            </h1>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              المقارنة تتم حصراً بمتوسط أداء حسابك الحقيقي (بلا أرقام عالمية مخترعة) وتُعاير أوزان محرك التقييم تلقائياً.
            </p>
          </div>

          {benchmarks.totalLogs > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onApplyCalibratedWeights(benchmarks.recommendedWeights);
                  setWeightsAppliedNotice(true);
                  setTimeout(() => setWeightsAppliedNotice(false), 2500);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F3622] border border-[#1E6B43] text-[#4ADE80] text-xs font-bold whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {weightsAppliedNotice ? 'تمت معايرة أوزان التقييم ✓' : 'تطبيق الأوزان المعايرة في محرك التقييم'}
              </button>

              {benchmarks.bestPillars[0] && benchmarks.bestCognitiveFormats[0] && (
                <button
                  type="button"
                  onClick={() =>
                    onGenerateFromWinningPrinciple(
                      benchmarks.bestPillars[0]!.pillar,
                      benchmarks.bestCognitiveFormats[0]!.format
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F5B700] text-[#090B0E] text-xs font-extrabold whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  توليد أفكار جديدة بمبدأ النجاح
                </button>
              )}
            </div>
          )}
        </div>

        {/* Account-Only Average KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-4 border-t border-[#1D222B]">
          <div>
            <div className="text-xs text-[#9CA3AF]">الريلز المسجّلة</div>
            <div className="text-lg font-extrabold font-mono-tabular text-[#F3F3EE]">
              {benchmarks.totalLogs}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#9CA3AF]">متوسط مشاهدات حسابك</div>
            <div className="text-lg font-extrabold font-mono-tabular text-[#F5B700]">
              {benchmarks.avgViews.toLocaleString('en-US')}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#9CA3AF]">متوسط وقت المشاهدة</div>
            <div className="text-lg font-extrabold font-mono-tabular text-[#F3F3EE]">
              {benchmarks.avgWatchTimeSec}s{' '}
              <span className="text-xs text-[#9CA3AF]">({benchmarks.avgWatchRatioPct}%)</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-[#9CA3AF]">متوسط التخطي (3s)</div>
            <div className="text-lg font-extrabold font-mono-tabular text-[#E5E7EB]">
              {benchmarks.avgSkipRatePct !== null ? `${benchmarks.avgSkipRatePct}%` : '—'}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#9CA3AF]">معدل المشاركة / الوصول</div>
            <div className="text-lg font-extrabold font-mono-tabular text-[#4ADE80]">
              {benchmarks.avgShareRatePct}%
            </div>
          </div>
          <div>
            <div className="text-xs text-[#9CA3AF]">معدل الحفظ / الوصول</div>
            <div className="text-lg font-extrabold font-mono-tabular text-[#4ADE80]">
              {benchmarks.avgSaveRatePct}%
            </div>
          </div>
        </div>

        <p className="text-xs text-[#D1D5DB] bg-[#0D1015] border border-[#1E242E] rounded-lg px-3.5 py-2.5">
          <strong className="text-[#F5B700]">خلاصة مبدأ النجاح في حسابك: </strong>
          {benchmarks.winningPrincipleSummary}
        </p>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Manual Log Form (5 cols) */}
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-5 bg-[#11151B] border border-[#1E242E] rounded-xl p-5 space-y-3.5"
        >
          <h2 className="text-sm font-extrabold text-[#F3F3EE] flex items-center gap-1.5">
            <Plus className="w-4 h-4 text-[#F5B700]" />
            تسجيل إحصائيات ريل منشور
          </h2>

          {ideas.length > 0 && (
            <label className="block space-y-1">
              <span className="text-xs text-[#9CA3AF]">ربط بفكرة من المكتبة (اختياري)</span>
              <select
                value={linkedIdeaId}
                onChange={(e) => handleLinkIdea(e.target.value)}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#E5E7EB]"
              >
                <option value="">— إدخال يدوي مستقل —</option>
                {ideas.slice(0, 60).map((i) => (
                  <option key={i.id} value={i.id}>
                    #{i.serialNumber} · {i.title}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block space-y-1">
            <span className="text-xs text-[#9CA3AF]">عنوان الريل المنشور</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: سر خطة 3-2-1 في السباعي"
              className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#F3F3EE]"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-xs text-[#9CA3AF]">العمود التكتيكي</span>
              <select
                value={pillar}
                onChange={(e) => setPillar(e.target.value as PillarId)}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-2 text-xs text-[#E5E7EB]"
              >
                {PILLAR_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {PILLAR_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#9CA3AF]">نمط الهوك</span>
              <select
                value={hookPattern}
                onChange={(e) => setHookPattern(e.target.value as HookPattern)}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-2 text-xs text-[#E5E7EB]"
              >
                {HOOK_PATTERNS.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block space-y-1">
              <span className="text-xs text-[#9CA3AF]">الصيغة المعرفية</span>
              <select
                value={cognitiveFormat}
                onChange={(e) => setCognitiveFormat(e.target.value as CognitiveFormat)}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-2 text-xs text-[#E5E7EB]"
              >
                {COGNITIVE_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 min-w-0">
              <span className="text-xs text-[#9CA3AF]">الملعب والمدة (ث)</span>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={pitchFormat}
                  onChange={(e) => setPitchFormat(e.target.value as PitchFormat)}
                  className="w-full min-w-0 bg-[#0B0D10] border border-[#242B36] rounded-lg px-2 py-2 text-xs text-[#E5E7EB]"
                >
                  <option value="5v5">5v5</option>
                  <option value="6v6">6v6</option>
                  <option value="7v7">7v7</option>
                  <option value="11v11">11v11</option>
                </select>
                <input
                  type="number"
                  min={5}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value))}
                  className="w-full min-w-0 bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-2 text-xs font-mono-tabular text-[#F3F3EE]"
                />
              </div>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <label className="block space-y-1">
              <span className="text-[11px] text-[#9CA3AF]">المشاهدات</span>
              <input
                type="number"
                min={0}
                value={views}
                onChange={(e) => setViews(Number(e.target.value))}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-1.5 text-xs font-mono-tabular text-[#F3F3EE]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#9CA3AF]">الوصول (Reach)</span>
              <input
                type="number"
                min={0}
                value={reach}
                onChange={(e) => setReach(Number(e.target.value))}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-1.5 text-xs font-mono-tabular text-[#F3F3EE]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#9CA3AF]">متوسط المشاهدة (ث)</span>
              <input
                type="number"
                min={0}
                step={0.5}
                value={avgWatchTimeSec}
                onChange={(e) => setAvgWatchTimeSec(Number(e.target.value))}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-1.5 text-xs font-mono-tabular text-[#F3F3EE]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#9CA3AF]">معدل التخطي %</span>
              <input
                type="number"
                min={0}
                max={100}
                value={skipRatePct}
                onChange={(e) => setSkipRatePct(e.target.value)}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-1.5 text-xs font-mono-tabular text-[#F3F3EE]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#9CA3AF]">المشاركات</span>
              <input
                type="number"
                min={0}
                value={shares}
                onChange={(e) => setShares(Number(e.target.value))}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-1.5 text-xs font-mono-tabular text-[#F3F3EE]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#9CA3AF]">الحفظ (Saves)</span>
              <input
                type="number"
                min={0}
                value={saves}
                onChange={(e) => setSaves(Number(e.target.value))}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-1.5 text-xs font-mono-tabular text-[#F3F3EE]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#9CA3AF]">التعليقات</span>
              <input
                type="number"
                min={0}
                value={comments}
                onChange={(e) => setComments(Number(e.target.value))}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-1.5 text-xs font-mono-tabular text-[#F3F3EE]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#9CA3AF]">الإعجابات</span>
              <input
                type="number"
                min={0}
                value={likes}
                onChange={(e) => setLikes(Number(e.target.value))}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-1.5 text-xs font-mono-tabular text-[#F3F3EE]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] text-[#9CA3AF]">متابعات جديدة</span>
              <input
                type="number"
                min={0}
                value={newFollows}
                onChange={(e) => setNewFollows(Number(e.target.value))}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-1.5 text-xs font-mono-tabular text-[#F3F3EE]"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs text-[#9CA3AF]">ملاحظة منحنى الاحتفاظ (اختياري)</span>
            <input
              type="text"
              value={retentionNote}
              onChange={(e) => setRetentionNote(e.target.value)}
              placeholder="مثال: ثبات قوي بعد الثانية 8 بفضل تحوّل الخطة"
              className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#F3F3EE]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-[#9CA3AF]">
              أكثر سؤال أو اعتراض تكرر بالتعليقات (لتحويله لريل رد لاحقاً)
            </span>
            <input
              type="text"
              value={recurringComment}
              onChange={(e) => setRecurringComment(e.target.value)}
              placeholder="مثال: طيب لو الخصم ضغط برجل لرجل كيف نهرب؟"
              className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-xs text-[#F3F3EE]"
            />
          </label>

          {formError && <p className="text-xs text-[#F87171]">{formError}</p>}

          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-[#F5B700] hover:bg-[#E0A800] text-[#090B0E] text-xs font-extrabold"
          >
            حفظ وتحديث تحليل الحساب
          </button>
        </form>

        {/* Extracted Patterns & Published Reels Comparison Table (7 cols) */}
        <div className="xl:col-span-7 space-y-5">
          {/* Extracted Winning Intelligence */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-[#11151B] border border-[#1E242E] rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-extrabold text-[#F5B700] flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5" />
                أنجح الأعمدة التكتيكية في حسابك
              </h3>
              {benchmarks.bestPillars.length === 0 ? (
                <p className="text-xs text-[#6B7280]">بانتظار تسجيل أول ريل.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {benchmarks.bestPillars.slice(0, 4).map((p) => (
                    <li key={p.pillar} className="flex items-center justify-between gap-2">
                      <span className="text-[#E5E7EB] truncate">{PILLAR_LABELS[p.pillar]}</span>
                      <span className="font-mono-tabular font-bold text-[#4ADE80] shrink-0">
                        {Math.round(p.avgPerformanceIndex * 100)}% من المتوسط ({p.count})
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="bg-[#11151B] border border-[#1E242E] rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-extrabold text-[#F5B700]">
                أفضل أنماط الهوك والمدة المثالية لحسابك
              </h3>
              {benchmarks.bestHookPatterns.length === 0 ? (
                <p className="text-xs text-[#6B7280]">بانتظار تسجيل أول ريل.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  <ul className="space-y-1">
                    {benchmarks.bestHookPatterns.slice(0, 3).map((h) => (
                      <li key={h.pattern} className="flex items-center justify-between">
                        <span className="text-[#E5E7EB]">{h.pattern}</span>
                        <span className="font-mono-tabular text-[#4ADE80]">
                          {Math.round(h.avgPerformanceIndex * 100)}%
                        </span>
                      </li>
                    ))}
                  </ul>
                  {benchmarks.optimalDurationRange && (
                    <p className="text-[#D1D5DB] pt-2 border-t border-[#1D222B]">
                      أفضل مدة لحسابك:{' '}
                      <strong className="font-mono-tabular text-[#F5B700]">
                        {benchmarks.optimalDurationRange.minSec}–{benchmarks.optimalDurationRange.maxSec} ثانية
                      </strong>
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>

          {benchmarks.saturatedTopics.length > 0 && (
            <section className="bg-[#281214] border border-[#7F1D1D] rounded-xl p-4 space-y-1.5 text-xs text-[#FECACA]">
              <h3 className="font-extrabold">مواضيع استُهلكت نسبياً في حسابك:</h3>
              {benchmarks.saturatedTopics.map((sat) => (
                <p key={sat.pillar}>
                  • <strong>{PILLAR_LABELS[sat.pillar]}:</strong> {sat.reason}
                </p>
              ))}
            </section>
          )}

          {/* Published Reels Table (vs Account Average) */}
          <section className="bg-[#11151B] border border-[#1E242E] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E242E] flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#F3F3EE]">
                سجل الريلز المنشورة ومقارنتها بمتوسط الحساب
              </h3>
              <span className="text-xs text-[#9CA3AF] font-mono-tabular">{logs.length} سجل</span>
            </div>

            {logs.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#9CA3AF]">
                لم يتم تسجيل أي ريل منشور بعد. أضف أول سجل من النموذج المجاور لرؤية المقارنة الفورية بمتوسط حسابك.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-right">
                  <thead className="bg-[#0D1015] text-[#9CA3AF] border-b border-[#1E242E]">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">الريل</th>
                      <th className="py-2.5 px-3 font-semibold">المشاهدات</th>
                      <th className="py-2.5 px-3 font-semibold">المشاهدة</th>
                      <th className="py-2.5 px-3 font-semibold">مشاركة / حفظ</th>
                      <th className="py-2.5 px-3 font-semibold">مقارنة بمتوسطك</th>
                      <th className="py-2.5 px-2 font-semibold" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1C212B]">
                    {logs.map((log) => {
                      const idx = computeReelPerformanceIndex(log, benchmarks);
                      const deltaPct = Math.round((idx - 1) * 100);
                      return (
                        <tr key={log.id} className="hover:bg-[#141921]">
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-[#F3F3EE]">{log.title}</div>
                            <div className="text-[11px] text-[#9CA3AF]">
                              {log.pitchFormat} · {PILLAR_LABELS[log.pillar]} · {log.durationSec}s
                            </div>
                            {log.recurringComment && (
                              <div className="mt-1.5 text-[11px] text-[#F5C518] flex flex-wrap items-center gap-2">
                                <span>💬 «{log.recurringComment}»</span>
                                {onGenerateReplyReelFromComment && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onGenerateReplyReelFromComment(log.recurringComment!, log)
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F5C518]/15 hover:bg-[#F5C518]/25 border border-[#F5C518]/40 text-[#F5C518] font-bold"
                                  >
                                    <MessageSquarePlus className="w-3 h-3" />
                                    توليد ريل رد
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular text-[#E5E7EB]">
                            {log.views.toLocaleString('en-US')}
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular text-[#E5E7EB]">
                            {log.avgWatchTimeSec}s
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular text-[#D1D5DB]">
                            {log.shares} / {log.saves}
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular font-bold">
                            <span className={deltaPct >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'}>
                              {deltaPct >= 0 ? `+${deltaPct}% فوق متوسطك` : `${deltaPct}% دون متوسطك`}
                            </span>
                          </td>
                          <td className="py-2.5 px-2">
                            <div className="flex items-center gap-1">
                              {onGenerateReplyReelFromComment && !log.recurringComment && (
                                <button
                                  type="button"
                                  title="توليد ريل رد على تعليقات هذا المقطع"
                                  onClick={() =>
                                    onGenerateReplyReelFromComment(
                                      `أكثر سؤال على ${log.title}`,
                                      log
                                    )
                                  }
                                  className="p-1 text-[#9CA3AF] hover:text-[#F5C518]"
                                >
                                  <MessageSquarePlus className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                aria-label={`حذف سجل ${log.title}`}
                                onClick={() => onDeleteLog(log.id)}
                                className="p-1 text-[#6B7280] hover:text-[#F87171]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
