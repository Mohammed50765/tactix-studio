import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Dices,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Video,
} from 'lucide-react';
import { getEngineTheoreticalCapacity } from '../ideaEngine';
import {
  ALL_IDEA_STATUSES,
  BatchCheckpoint,
  CognitiveFormat,
  EvidenceTier,
  IdeaRecord,
  IdeaStatus,
  PILLAR_LABELS,
  PillarId,
  PitchFormat,
} from '../types';

interface IdeaBankViewProps {
  ideas: IdeaRecord[];
  checkpoint: BatchCheckpoint | null;
  isGeneratingBatch: boolean;
  batchProgress: { done: number; total: number } | null;
  onGenerateBatch: (batchSize: 5 | 10 | 20 | 50, resume: boolean) => void;
  onStopBatch: () => void;
  onTacticalRoulette: () => void;
  onAddCustomIdea: (input: {
    title: string;
    pitchFormat: PitchFormat;
    pillar: PillarId;
    cognitiveFormat: CognitiveFormat;
    problemSummary: string;
    tacticalSolution: string;
    hookPreview: string;
    evidenceTier: EvidenceTier;
  }) => void;
  onUpdateIdea: (idea: IdeaRecord) => void;
  onDeleteIdea: (id: string) => void;
  onOpenInStudio: (idea: IdeaRecord) => void;
  onOpenInRenderer: (idea: IdeaRecord) => void;
}

const BATCH_SIZES: Array<5 | 10 | 20 | 50> = [5, 10, 20, 50];
const PITCH_OPTIONS: PitchFormat[] = ['5v5', '6v6', '7v7', '11v11'];
const PILLAR_KEYS = Object.keys(PILLAR_LABELS) as PillarId[];
const COGNITIVE_OPTIONS: CognitiveFormat[] = [
  'صدمة خطأ وحل',
  'فخ تكتيكي',
  'مقارنة بين قرارين أو خطتين',
  'سيناريو إنقاذ أزمة أثناء المباراة',
  'كشف سر بصري',
  'محتوى تحليلي',
  'نقاش كروي جدلي حقيقي',
];
const EVIDENCE_OPTIONS: EvidenceTier[] = [
  'مثبتة ببيانات أداء الحساب',
  'مدعومة بأسئلة وتعليقات الجمهور',
  'موضوع دائم الاهتمام (Evergreen)',
  'توجه حديث متحقق منه بمصدر',
  'فرضية إبداعية تحتاج اختباراً',
  'طلب غير متحقق منه مباشرة',
];

export const IdeaBankView: React.FC<IdeaBankViewProps> = ({
  ideas,
  checkpoint,
  isGeneratingBatch,
  batchProgress,
  onGenerateBatch,
  onStopBatch,
  onTacticalRoulette,
  onAddCustomIdea,
  onUpdateIdea,
  onDeleteIdea,
  onOpenInStudio,
  onOpenInRenderer,
}) => {
  const [batchSize, setBatchSize] = useState<5 | 10 | 20 | 50>(10);
  const [searchQuery, setSearchQuery] = useState('');
  const [pitchFilter, setPitchFilter] = useState<PitchFormat | 'all'>('all');
  const [pillarFilter, setPillarFilter] = useState<PillarId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<IdeaStatus | 'all'>('all');
  const [evidenceFilter, setEvidenceFilter] = useState<EvidenceTier | 'all'>('all');
  const [minScore, setMinScore] = useState<number>(0);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showCustomForm, setShowCustomForm] = useState(false);

  // Custom idea composer state
  const [cTitle, setCTitle] = useState('');
  const [cPitch, setCPitch] = useState<PitchFormat>('7v7');
  const [cPillar, setCPillar] = useState<PillarId>('off_ball');
  const [cFormat, setCFormat] = useState<CognitiveFormat>('صدمة خطأ وحل');
  const [cProblem, setCProblem] = useState('');
  const [cSolution, setCSolution] = useState('');
  const [cHook, setCHook] = useState('');
  const [cEvidence, setCEvidence] = useState<EvidenceTier>('فرضية إبداعية تحتاج اختباراً');
  const [customError, setCustomError] = useState<string | null>(null);

  const theoreticalCapacity = useMemo(() => getEngineTheoreticalCapacity(), []);

  const filteredIdeas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ideas.filter((idea) => {
      if (pitchFilter !== 'all' && idea.pitchFormat !== pitchFilter) return false;
      if (pillarFilter !== 'all' && idea.pillar !== pillarFilter) return false;
      if (statusFilter !== 'all' && idea.status !== statusFilter) return false;
      if (evidenceFilter !== 'all' && idea.demand.evidenceTier !== evidenceFilter) return false;
      if (idea.scoring.total < minScore) return false;
      if (favoritesOnly && !idea.favorite) return false;
      if (q) {
        const hay = `${idea.title} ${idea.hookPreview} ${idea.problemSummary} ${idea.tacticalSolution} ${PILLAR_LABELS[idea.pillar]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [ideas, searchQuery, pitchFilter, pillarFilter, statusFilter, evidenceFilter, minScore, favoritesOnly]);

  const stats = useMemo(() => {
    const readyCount = ideas.filter((i) => i.production !== null).length;
    const gatedCount = ideas.filter((i) => !i.scoring.tacticalGate.passed).length;
    const dupCount = ideas.filter(
      (i) => i.duplicateCheck.status === 'مشابهة' || i.duplicateCheck.status === 'مكررة'
    ).length;
    return { readyCount, gatedCount, dupCount };
  }, [ideas]);

  const handleSubmitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cTitle.trim() || !cProblem.trim() || !cSolution.trim() || !cHook.trim()) {
      setCustomError('يرجى تعبئة العنوان، الهوك، المشكلة الكروية، والحل التكتيكي لتشغيل فحص الدقة والتكرار.');
      return;
    }
    setCustomError(null);
    onAddCustomIdea({
      title: cTitle,
      pitchFormat: cPitch,
      pillar: cPillar,
      cognitiveFormat: cFormat,
      problemSummary: cProblem,
      tacticalSolution: cSolution,
      hookPreview: cHook,
      evidenceTier: cEvidence,
    });
    setCTitle('');
    setCProblem('');
    setCSolution('');
    setCHook('');
    setShowCustomForm(false);
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Primary Command Bar */}
      <section className="bg-[#11151B] border border-[#1E242E] rounded-xl p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#F3F3EE]">
              بنك الأفكار الكروية والقرعة التكتيكية
            </h1>
            <p className="text-sm text-[#9CA3AF]">
              تخزين محلي دائم في IndexedDB · السعة التوافقية {theoreticalCapacity.toLocaleString('en-US')}+ فكرة أوفلاين بدون API
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto">
            {/* Batch Size Segmented Control */}
            <div
              role="group"
              aria-label="حجم الدفعة"
              className="w-full sm:w-auto grid grid-cols-4 sm:inline-flex items-center bg-[#0B0D10] border border-[#232934] rounded-lg p-1 gap-0.5"
            >
              {BATCH_SIZES.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setBatchSize(sz)}
                  className={`px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold rounded-md transition-colors whitespace-nowrap font-mono-tabular text-center ${
                    batchSize === sz
                      ? 'bg-[#1D2530] text-[#F5B700]'
                      : 'text-[#9CA3AF] hover:text-[#F3F3EE]'
                  }`}
                >
                  {sz} أفكار
                </button>
              ))}
            </div>

            {isGeneratingBatch ? (
              <button
                type="button"
                onClick={onStopBatch}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-bold transition-colors whitespace-nowrap shrink-0"
              >
                <Pause className="w-4 h-4" />
                إيقاف وحفظ النقطة
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onGenerateBatch(batchSize, false)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F5B700] hover:bg-[#E0A800] text-[#090B0E] text-sm font-extrabold transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-4 h-4" />
                توليد دفعة ({batchSize})
              </button>
            )}

            {checkpoint && checkpoint.paused && !isGeneratingBatch && (
              <button
                type="button"
                onClick={() => onGenerateBatch(checkpoint.batchSize, true)}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#0F3622] border border-[#1E6B43] text-[#4ADE80] hover:bg-[#14472D] text-sm font-bold transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4" />
                استكمال من #{checkpoint.cursorIndex}
              </button>
            )}

            <button
              type="button"
              onClick={onTacticalRoulette}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#152821] border border-[#1E523A] hover:bg-[#1B352B] text-[#E6F4EC] text-sm font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <Dices className="w-4 h-4 text-[#F5B700]" />
              قرعة تكتيكية
            </button>

            <button
              type="button"
              onClick={() => setShowCustomForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-[#171C24] border border-[#272F3C] hover:border-[#3A4557] text-[#E5E7EB] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              إضافة فكرة وفحصها
            </button>
          </div>
        </div>

        {/* Clean Unboxed KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-[#1D222B]">
          <div>
            <div className="text-xs text-[#9CA3AF]">الأفكار المحفوظة (IndexedDB)</div>
            <div className="text-xl font-extrabold text-[#F3F3EE] font-mono-tabular mt-0.5">
              {ideas.length.toLocaleString('en-US')}{' '}
              <span className="text-xs font-normal text-[#6B7280]">/ 2,000+</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-[#9CA3AF]">جاهزة للإخراج والـ 3D</div>
            <div className="text-xl font-extrabold text-[#4ADE80] font-mono-tabular mt-0.5">
              {stats.readyCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#9CA3AF]">تشابه أو تكرار مرصود</div>
            <div className="text-xl font-extrabold text-[#F5B700] font-mono-tabular mt-0.5">
              {stats.dupCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#9CA3AF]">موقوفة ببوابة الدقة التكتيكية</div>
            <div className="text-xl font-extrabold text-[#F87171] font-mono-tabular mt-0.5">
              {stats.gatedCount}
            </div>
          </div>
        </div>

        {/* Active Batch Progress Bar */}
        {batchProgress && (
          <div className="space-y-1.5 pt-2">
            <div className="flex items-center justify-between text-xs text-[#D1D5DB]">
              <span>جاري التوليد والحفظ الفوري في IndexedDB مع فحص التكرار والدقة...</span>
              <span className="font-mono-tabular text-[#F5B700]">
                {batchProgress.done} / {batchProgress.total}
              </span>
            </div>
            <div className="w-full h-2 bg-[#0B0D10] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#F5B700] transition-all duration-150"
                style={{
                  width: `${Math.min(100, Math.round((batchProgress.done / Math.max(1, batchProgress.total)) * 100))}%`,
                }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Custom Idea Entry + Live Duplicate & Tactical Gate Tester */}
      {showCustomForm && (
        <form
          onSubmit={handleSubmitCustom}
          className="bg-[#11151B] border border-[#26303D] rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[#F3F3EE]">
                إضافة فكرة جديدة وتمريرها على بوابة الدقة ومنع التكرار
              </h2>
              <p className="text-xs text-[#9CA3AF] mt-0.5">
                يفحص النظام تلقائياً التشابه عبر 5 أبعاد ويوقف أي مغالطة تكتيكية بحالة «يحتاج مراجعة تكتيكية».
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCustomForm(false)}
              className="text-xs text-[#9CA3AF] hover:text-[#F3F3EE] px-2 py-1"
            >
              إغلاق
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="md:col-span-2 block space-y-1">
              <span className="text-xs text-[#D1D5DB]">عنوان الفكرة</span>
              <input
                type="text"
                value={cTitle}
                onChange={(e) => setCTitle(e.target.value)}
                placeholder="مثال: الهروب من ظل التغطية للاعب الوسط في السباعي"
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-sm text-[#F3F3EE] focus:outline-none focus:border-[#F5B700]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#D1D5DB]">نوع الملعب</span>
              <select
                value={cPitch}
                onChange={(e) => setCPitch(e.target.value as PitchFormat)}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-sm text-[#F3F3EE]"
              >
                {PITCH_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#D1D5DB]">العمود التكتيكي</span>
              <select
                value={cPillar}
                onChange={(e) => setCPillar(e.target.value as PillarId)}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-sm text-[#F3F3EE]"
              >
                {PILLAR_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {PILLAR_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-[#D1D5DB]">الهوك الافتتاحي (أول 3 ثوانٍ)</span>
              <input
                type="text"
                value={cHook}
                onChange={(e) => setCHook(e.target.value)}
                placeholder="ليش المدافع ما يقدر يمررلك تحت الضغط؟"
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-sm text-[#F3F3EE]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#D1D5DB]">الصيغة المعرفية</span>
              <select
                value={cFormat}
                onChange={(e) => setCFormat(e.target.value as CognitiveFormat)}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-sm text-[#F3F3EE]"
              >
                {COGNITIVE_OPTIONS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#D1D5DB]">تصنيف قوة الدليل</span>
              <select
                value={cEvidence}
                onChange={(e) => setCEvidence(e.target.value as EvidenceTier)}
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-sm text-[#F3F3EE]"
              >
                {EVIDENCE_OPTIONS.map((ev) => (
                  <option key={ev} value={ev}>
                    {ev}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-[#D1D5DB]">المشكلة الكروية في الملعب</span>
              <textarea
                rows={2}
                value={cProblem}
                onChange={(e) => setCProblem(e.target.value)}
                placeholder="صف الموقف أو الخطأ التكتيكي بوضوح..."
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-sm text-[#F3F3EE]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#D1D5DB]">الحل التكتيكي والنتيجة العملية</span>
              <textarea
                rows={2}
                value={cSolution}
                onChange={(e) => setCSolution(e.target.value)}
                placeholder="صف التحرك الصحيح وكيف يحافظ على التوازن..."
                className="w-full bg-[#0B0D10] border border-[#242B36] rounded-lg px-3 py-2 text-sm text-[#F3F3EE]"
              />
            </label>
          </div>

          {customError && <p className="text-xs text-[#F87171]">{customError}</p>}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCustomForm(false)}
              className="px-4 py-2 text-xs font-semibold text-[#9CA3AF] hover:text-[#F3F3EE]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#F5B700] hover:bg-[#E0A800] text-[#090B0E] text-xs font-extrabold"
            >
              فحص وحفظ الفكرة
            </button>
          </div>
        </form>
      )}

      {/* Search & Multi-Filters Bar */}
      <section className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#6B7280] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="بحث فوري في بنك الأفكار"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث بالعنوان أو الهوك أو الموقف التكتيكي..."
            className="w-full bg-[#11151B] border border-[#1E242E] rounded-lg pr-9 pl-3 py-2 text-sm text-[#F3F3EE] placeholder:text-[#6B7280] focus:outline-none focus:border-[#F5B700]"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <select
            aria-label="تصفية حسب الملعب"
            value={pitchFilter}
            onChange={(e) => setPitchFilter(e.target.value as PitchFormat | 'all')}
            className="w-full sm:w-auto bg-[#11151B] border border-[#1E242E] rounded-lg px-2.5 py-2 text-xs text-[#E5E7EB] min-w-0"
          >
            <option value="all">كل الملاعب</option>
            {PITCH_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            aria-label="تصفية حسب العمود التكتيكي"
            value={pillarFilter}
            onChange={(e) => setPillarFilter(e.target.value as PillarId | 'all')}
            className="w-full sm:w-auto sm:max-w-[210px] bg-[#11151B] border border-[#1E242E] rounded-lg px-2.5 py-2 text-xs text-[#E5E7EB] min-w-0"
          >
            <option value="all">كل الأعمدة الـ 7</option>
            {PILLAR_KEYS.map((k) => (
              <option key={k} value={k}>
                {PILLAR_LABELS[k]}
              </option>
            ))}
          </select>

          <select
            aria-label="تصفية حسب الحالة"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as IdeaStatus | 'all')}
            className="w-full sm:w-auto bg-[#11151B] border border-[#1E242E] rounded-lg px-2.5 py-2 text-xs text-[#E5E7EB] min-w-0"
          >
            <option value="all">كل الحالات</option>
            {ALL_IDEA_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            aria-label="تصفية حسب قوة الدليل"
            value={evidenceFilter}
            onChange={(e) => setEvidenceFilter(e.target.value as EvidenceTier | 'all')}
            className="w-full sm:w-auto sm:max-w-[190px] bg-[#11151B] border border-[#1E242E] rounded-lg px-2.5 py-2 text-xs text-[#E5E7EB] min-w-0"
          >
            <option value="all">كل مستويات الدليل</option>
            {EVIDENCE_OPTIONS.map((ev) => (
              <option key={ev} value={ev}>
                {ev}
              </option>
            ))}
          </select>

          <select
            aria-label="الحد الأدنى للتقييم"
            value={minScore}
            onChange={(e) => setMinScore(Number(e.target.value))}
            className="w-full sm:w-auto bg-[#11151B] border border-[#1E242E] rounded-lg px-2.5 py-2 text-xs text-[#E5E7EB] min-w-0"
          >
            <option value={0}>كل التقييمات</option>
            <option value={75}>75+ نقطة</option>
            <option value={85}>85+ نقطة</option>
          </select>

          <button
            type="button"
            onClick={() => setFavoritesOnly((v) => !v)}
            aria-pressed={favoritesOnly}
            className={`w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
              favoritesOnly
                ? 'bg-[#26200D] border-[#F5B700]/60 text-[#F5B700]'
                : 'bg-[#11151B] border-[#1E242E] text-[#9CA3AF] hover:text-[#F3F3EE]'
            }`}
          >
            <Star className="w-3.5 h-3.5" />
            المفضلة
          </button>
        </div>
      </section>

      {/* Idea List */}
      {filteredIdeas.length === 0 ? (
        <div className="bg-[#11151B] border border-[#1E242E] rounded-xl p-10 text-center space-y-3">
          <p className="text-base font-bold text-[#F3F3EE]">
            {ideas.length === 0
              ? 'بنك الأفكار فارغ حالياً — ابدأ بتوليد أول دفعة أو اضغط القرعة التكتيكية.'
              : 'لا توجد أفكار تطابق الفلاتر الحالية.'}
          </p>
          <p className="text-xs text-[#9CA3AF]">
            كل فكرة تُحفظ تلقائياً في قاعدة بيانات المتصفح IndexedDB مع فحص التكرار والدقة التكتيكية.
          </p>
          {ideas.length === 0 && (
            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onGenerateBatch(10, false)}
                className="px-4 py-2 rounded-lg bg-[#F5B700] text-[#090B0E] text-sm font-extrabold"
              >
                توليد أول 10 أفكار الآن
              </button>
              <button
                type="button"
                onClick={onTacticalRoulette}
                className="px-4 py-2 rounded-lg bg-[#152821] border border-[#1E523A] text-[#E6F4EC] text-sm font-bold"
              >
                قرعة تكتيكية فورية
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="divide-y divide-[#1C212B] bg-[#11151B] border border-[#1E242E] rounded-xl overflow-hidden">
          {filteredIdeas.map((idea) => {
            const isExpanded = expandedId === idea.id;
            const gatePassed = idea.scoring.tacticalGate.passed;
            const dupStatus = idea.duplicateCheck.status;

            return (
              <article key={idea.id} className="p-4 sm:p-5 hover:bg-[#141921] transition-colors">
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                  <div className="space-y-1.5 flex-1 min-w-0">
                    {/* Clean Unboxed Metadata Line (Zero-Pill Discipline) */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#9CA3AF]">
                      <span className="font-mono-tabular text-[#6B7280]">#{idea.serialNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-[#E5E7EB]">{idea.pitchFormat}</span>
                      <span aria-hidden="true">·</span>
                      <span>{PILLAR_LABELS[idea.pillar]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{idea.cognitiveFormat}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          dupStatus === 'جديدة'
                            ? 'text-[#4ADE80]'
                            : dupStatus === 'مكررة'
                              ? 'text-[#F87171] font-bold'
                              : 'text-[#F5B700] font-semibold'
                        }
                      >
                        التكرار: {dupStatus}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={gatePassed ? 'text-[#4ADE80]' : 'text-[#F87171] font-bold'}>
                        {gatePassed ? 'الدقة التكتيكية: سليمة' : 'بوابة الدقة: يحتاج مراجعة تكتيكية'}
                      </span>
                    </div>

                    <h3 className="text-base font-extrabold text-[#F3F3EE] leading-snug">
                      {idea.title}
                    </h3>
                    <p className="text-sm text-[#D1D5DB]">
                      <span className="text-[#F5B700] font-semibold">الهوك: </span>
                      {idea.hookPreview}
                    </p>
                    <p className="text-xs text-[#9CA3AF]">
                      الدليل: {idea.demand.evidenceTier} · الهدف: {idea.goal} · {idea.demand.evergreenOrSeasonal}
                    </p>
                  </div>

                  {/* Right Actions & Calibratable Score */}
                  <div className="flex flex-wrap lg:flex-nowrap items-center gap-2.5 shrink-0">
                    <div className="text-left pl-2 border-l border-[#1F2530]">
                      <div className="text-lg font-extrabold text-[#F5B700] font-mono-tabular leading-none">
                        {idea.scoring.total}
                        <span className="text-xs text-[#6B7280] font-normal">/100</span>
                      </div>
                      <div className="text-[11px] text-[#6B7280] mt-0.5">مؤشر داخلي</div>
                    </div>

                    <select
                      aria-label={`حالة الفكرة ${idea.title}`}
                      value={idea.status}
                      onChange={(e) =>
                        onUpdateIdea({
                          ...idea,
                          status: e.target.value as IdeaStatus,
                          updatedAt: Date.now(),
                        })
                      }
                      className="bg-[#0B0D10] border border-[#242B36] rounded-lg px-2.5 py-1.5 text-xs text-[#E5E7EB]"
                    >
                      {ALL_IDEA_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => onOpenInStudio(idea)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A2431] hover:bg-[#233143] text-[#F3F3EE] text-xs font-bold whitespace-nowrap"
                    >
                      <Clapperboard className="w-3.5 h-3.5 text-[#F5B700]" />
                      استوديو الإخراج
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenInRenderer(idea)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F3622] hover:bg-[#14472D] text-[#E6F4EC] text-xs font-bold whitespace-nowrap"
                    >
                      <Video className="w-3.5 h-3.5 text-[#4ADE80]" />
                      معاينة 3D
                    </button>

                    <button
                      type="button"
                      aria-label={idea.favorite ? `إزالة ${idea.title} من المفضلة` : `إضافة ${idea.title} للمفضلة`}
                      onClick={() =>
                        onUpdateIdea({ ...idea, favorite: !idea.favorite, updatedAt: Date.now() })
                      }
                      className={`p-1.5 rounded-lg border transition-colors ${
                        idea.favorite
                          ? 'border-[#F5B700]/60 text-[#F5B700] bg-[#26200D]'
                          : 'border-[#232934] text-[#6B7280] hover:text-[#E5E7EB]'
                      }`}
                    >
                      <Star className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      aria-label={`تفاصيل الفكرة ${idea.title}`}
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedId(isExpanded ? null : idea.id)}
                      className="p-1.5 rounded-lg border border-[#232934] text-[#9CA3AF] hover:text-[#F3F3EE]"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      aria-label={`حذف الفكرة ${idea.title}`}
                      onClick={() => onDeleteIdea(idea.id)}
                      className="p-1.5 rounded-lg border border-[#232934] text-[#9CA3AF] hover:text-[#F87171]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Expanded Audit: Demand Discovery (6 fields) + 100-pt Scoring Rationales + Anti-Repetition */}
                {isExpanded && (
                  <div className="mt-4 pt-4 border-t border-[#1E242E] grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
                    <div className="space-y-3">
                      <h4 className="text-sm font-bold text-[#F3F3EE]">
                        توثيق اكتشاف الطلب (6 حقول إلزامية)
                      </h4>
                      <dl className="space-y-2 text-[#D1D5DB]">
                        <div>
                          <dt className="text-[#9CA3AF]">1. المشكلة الكروية:</dt>
                          <dd className="mt-0.5">{idea.demand.footballProblem}</dd>
                        </div>
                        <div>
                          <dt className="text-[#9CA3AF]">2. سبب اهتمام الجمهور:</dt>
                          <dd className="mt-0.5">{idea.demand.audienceReason}</dd>
                        </div>
                        <div>
                          <dt className="text-[#9CA3AF]">3. الفائدة العملية (لماذا تُحفظ وتُرسل للفريق؟):</dt>
                          <dd className="mt-0.5">{idea.demand.practicalBenefit}</dd>
                        </div>
                        <div>
                          <dt className="text-[#9CA3AF]">4. قوة الدليل ونوع الاهتمام:</dt>
                          <dd className="mt-0.5">
                            {idea.demand.evidenceTier} · {idea.demand.evergreenOrSeasonal}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#9CA3AF]">5. نتيجة فحص التشابه (5 أبعاد):</dt>
                          <dd className="mt-0.5">
                            {idea.demand.archiveSimilaritySummary}
                            {idea.duplicateCheck.suggestedNewAngle && (
                              <span className="block text-[#F5B700] mt-1">
                                زاوية بديلة مقترحة: {idea.duplicateCheck.suggestedNewAngle}
                              </span>
                            )}
                          </dd>
                        </div>
                      </dl>

                      {/* Mandatory Tactical Accuracy Gate Callout */}
                      <div
                        className={`p-3 rounded-lg border ${
                          gatePassed
                            ? 'bg-[#0C2117] border-[#1B4A32] text-[#A7F3D0]'
                            : 'bg-[#281214] border-[#7F1D1D] text-[#FECACA]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-bold">
                          {gatePassed ? (
                            <CheckCircle2 className="w-4 h-4 text-[#4ADE80]" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-[#F87171]" />
                          )}
                          <span>بوابة الدقة التكتيكية الإلزامية</span>
                        </div>
                        <p className="mt-1">{idea.scoring.tacticalGate.summary}</p>
                        {idea.scoring.tacticalGate.issues.length > 1 && (
                          <ul className="list-disc pr-4 mt-1 space-y-0.5">
                            {idea.scoring.tacticalGate.issues.slice(1).map((iss, i) => (
                              <li key={i}>{iss}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    {/* 100-Point Scoring Engine Breakdown with Textual Reasons */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-bold text-[#F3F3EE]">
                          تفصيل التقييم ({idea.scoring.total}/100)
                        </h4>
                        <span className="text-[11px] text-[#F5B700]">
                          {idea.scoring.label}
                          {idea.scoring.calibratedFromAccountData ? ' · معاير بأداء حسابك' : ''}
                        </span>
                      </div>
                      <div className="divide-y divide-[#1C212B] border border-[#1E242E] rounded-lg bg-[#0D1015]">
                        {idea.scoring.criteria.map((c) => (
                          <div key={c.key} className="p-2.5 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#E5E7EB]">{c.label}</span>
                              <span className="font-mono-tabular font-bold text-[#F5B700]">
                                {c.score} / {c.maxScore}
                              </span>
                            </div>
                            <p className="text-[#9CA3AF] leading-relaxed">{c.reason}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
