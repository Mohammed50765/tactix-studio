import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Flame,
  Plus,
  Search,
  Star,
  Trash2,
  Video,
  Wand2,
} from 'lucide-react';
import {
  AMBUSH_PLAN_FLAGSHIP_EPISODE,
  isLegacyRoboticIdea,
  PRO_VAULT_30S,
  PRO_VAULT_CATEGORIES,
  ProVaultReelEntry,
  THIRD_MAN_MIRROR_35S_PRESET,
  WHY_LOSE_6V6_50S_PRESET,
} from '../proVault30s';
import { TWO_TWO_TWO_7V7_PRESET } from '../twoTwoTwo7v7Episode';
import { TWO_TWO_ONE_6V6_PRESET } from '../twoTwoOne6v6Episode';
import {
  ALL_IDEA_STATUSES,
  CognitiveFormat,
  EvidenceTier,
  IdeaRecord,
  IdeaStatus,
  PILLAR_LABELS,
  PillarId,
  PitchFormat,
  ReelLanguage,
  VaultCategoryId,
} from '../types';

interface IdeaBankViewProps {
  ideas: IdeaRecord[];
  reelLanguage: ReelLanguage;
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
  onLaunchVaultEpisode: (
    entry: ProVaultReelEntry,
    targetTab: 'renderer' | 'studio',
    autoPlay?: boolean
  ) => void;
  onLaunchVaultInOneScript: (entry: ProVaultReelEntry) => void;
  onPurgeLegacyRoboticIdeas: () => void;
  onSendToOneScriptDirector?: (idea: IdeaRecord) => void;
}

const PITCH_OPTIONS: PitchFormat[] = ['5v5', '6v6', '7v7', '11v11'];
const VAULT_LIBRARY: ProVaultReelEntry[] = [...PRO_VAULT_30S, TWO_TWO_TWO_7V7_PRESET, TWO_TWO_ONE_6V6_PRESET];
const PILLAR_KEYS = Object.keys(PILLAR_LABELS) as PillarId[];
const COGNITIVE_OPTIONS: CognitiveFormat[] = [
  'صدمة خطأ وحل',
  'فخ تكتيكي',
  'مقارنة بين قرارين أو خطتين',
  'كشف سر بصري',
  'نقاش كروي جدلي حقيقي',
];
const EVIDENCE_OPTIONS: EvidenceTier[] = [
  'موضوع دائم الاهتمام (Evergreen)',
  'مدعومة بأسئلة وتعليقات الجمهور',
  'مثبتة ببيانات أداء الحساب',
  'فرضية إبداعية تحتاج اختباراً',
];

export const IdeaBankView: React.FC<IdeaBankViewProps> = ({
  ideas,
  reelLanguage,
  onAddCustomIdea,
  onUpdateIdea,
  onDeleteIdea,
  onOpenInStudio,
  onOpenInRenderer,
  onLaunchVaultEpisode,
  onLaunchVaultInOneScript,
  onPurgeLegacyRoboticIdeas,
  onSendToOneScriptDirector,
}) => {
  const isEn = reelLanguage === 'en';
  const [viewMode, setViewMode] = useState<'vault' | 'saved'>('vault');
  const [categoryFilter, setCategoryFilter] = useState<'all' | VaultCategoryId>('all');
  const [pitchFilter, setPitchFilter] = useState<PitchFormat | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedVaultId, setExpandedVaultId] = useState<string | null>(null);
  const [expandedSavedId, setExpandedSavedId] = useState<string | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [showCustomForm, setShowCustomForm] = useState(false);

  // Custom idea composer state
  const [cTitle, setCTitle] = useState('');
  const [cPitch, setCPitch] = useState<PitchFormat>('7v7');
  const [cPillar, setCPillar] = useState<PillarId>('off_ball');
  const [cFormat, setCFormat] = useState<CognitiveFormat>('صدمة خطأ وحل');
  const [cProblem, setCProblem] = useState('');
  const [cSolution, setCSolution] = useState('');
  const [cHook, setCHook] = useState('');
  const [cEvidence, setCEvidence] = useState<EvidenceTier>('موضوع دائم الاهتمام (Evergreen)');
  const [customError, setCustomError] = useState<string | null>(null);

  const legacyRoboticCount = useMemo(
    () => ideas.filter(isLegacyRoboticIdea).length,
    [ideas]
  );

  const filteredVault = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return VAULT_LIBRARY.filter((entry) => {
      if (categoryFilter !== 'all' && entry.category !== categoryFilter) return false;
      if (pitchFilter !== 'all' && entry.pitchFormat !== pitchFilter) return false;
      if (q) {
        const hay = `${entry.titleAr} ${entry.titleEn} ${entry.hookAr} ${entry.hookEn} ${entry.seriesTagAr} ${entry.seriesTagEn} ${entry.rule1Ar} ${entry.rule2Ar}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [categoryFilter, pitchFilter, searchQuery]);

  const filteredSaved = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ideas.filter((idea) => {
      if (pitchFilter !== 'all' && idea.pitchFormat !== pitchFilter) return false;
      if (favoritesOnly && !idea.favorite) return false;
      if (q) {
        const hay = `${idea.title} ${idea.hookPreview} ${idea.problemSummary} ${idea.tacticalSolution}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [ideas, pitchFilter, favoritesOnly, searchQuery]);

  const activeCategoryMeta = useMemo(
    () => PRO_VAULT_CATEGORIES.find((c) => c.id === categoryFilter) ?? null,
    [categoryFilter]
  );

  const handleSubmitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cTitle.trim() || !cProblem.trim() || !cSolution.trim() || !cHook.trim()) {
      setCustomError('يرجى تعبئة العنوان، الهوك، المشكلة الكروية، والحل التكتيكي.');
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
    setViewMode('saved');
  };

  return (
    <div dir={isEn ? 'ltr' : 'rtl'} className="space-y-5">
      {/* 1. Million-View Pro Vault Header */}
      <section className="bg-[#12161D] border border-white/[0.08] rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-black text-[#F4F5F7] flex items-center gap-2">
              <Flame className="w-5 h-5 text-[#F5C518] shrink-0" />
              <span>
                {isEn
                  ? `Million-View Pro Vault — ${VAULT_LIBRARY.length} Tactical Reels`
                  : `خزنة المليون — ${VAULT_LIBRARY.length} ريل تكتيكية مدروسة`}
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-[#94A3B8]">
              {isEn
                ? '6 numbered viral series · Zero robotic templates · AI-voice-safe Arabic + English · Custom 3D choreography & POV turf choices.'
                : '6 سلاسل مرقّمة لبناء 50–100 ألف متابع · بدون أي كلام آلي · لغة عربية نظيفة لصوت الذكاء الاصطناعي مع تحريك 3D مخصص.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="تبديل الخزنة والأرشيف"
              className="inline-flex items-center bg-[#090B0E] border border-white/10 rounded-lg p-1 gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'vault'}
                data-testid="vault-mode-tab"
                onClick={() => setViewMode('vault')}
                className={`px-3 py-1.5 rounded-md text-xs font-extrabold transition-colors whitespace-nowrap ${
                  viewMode === 'vault'
                    ? 'bg-[#F5C518] text-[#090B0E]'
                    : 'text-[#94A3B8] hover:text-[#F4F5F7]'
                }`}
              >
                {isEn ? `Pro Vault (${VAULT_LIBRARY.length})` : `خزنة المليون (${VAULT_LIBRARY.length})`}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'saved'}
                data-testid="saved-ideas-tab"
                onClick={() => setViewMode('saved')}
                className={`px-3 py-1.5 rounded-md text-xs font-extrabold transition-colors whitespace-nowrap ${
                  viewMode === 'saved'
                    ? 'bg-[#F5C518] text-[#090B0E]'
                    : 'text-[#94A3B8] hover:text-[#F4F5F7]'
                }`}
              >
                {isEn ? `My Saved (${ideas.length})` : `أفكاري المحفوظة (${ideas.length})`}
              </button>
            </div>

            {legacyRoboticCount > 0 && (
              <button
                type="button"
                data-testid="purge-legacy-ideas-btn"
                onClick={onPurgeLegacyRoboticIdeas}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#2B1215] hover:bg-[#3A171B] border border-[#EF4444]/40 text-[#FCA5A5] text-xs font-bold transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {isEn
                    ? `Purge Old Robotic Ideas (${legacyRoboticCount})`
                    : `حذف الأفكار الآلية القديمة (${legacyRoboticCount})`}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowCustomForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171C24] hover:bg-[#1F2733] border border-white/10 text-[#F4F5F7] text-xs font-bold transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-[#F5C518]" />
              <span>{isEn ? 'Add Custom Idea' : 'إضافة فكرة خاصة'}</span>
            </button>
          </div>
        </div>

        {/* Clean Unboxed KPI Strip (Zero-Pill Discipline) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-white/[0.06]">
          <div>
            <div className="text-[11px] text-[#94A3B8]">
              {isEn ? 'Pro Vault Episodes' : 'حلقات خزنة المليون'}
            </div>
            <div className="text-lg font-black text-[#F5C518] font-mono-tabular mt-0.5">
              {VAULT_LIBRARY.length}{' '}
              <span className="text-xs font-medium text-[#64748B]">
                {isEn ? '× ~30s' : '× 30 ثانية'}
              </span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#94A3B8]">
              {isEn ? 'Numbered Series' : 'سلاسل مرقّمة للمتابعة'}
            </div>
            <div className="text-lg font-black text-[#F4F5F7] font-mono-tabular mt-0.5">
              {PRO_VAULT_CATEGORIES.length}{' '}
              <span className="text-xs font-medium text-[#64748B]">
                {isEn ? 'series' : 'سلاسل'}
              </span>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#94A3B8]">
              {isEn ? 'POV A/B/C Turf Puzzles' : 'ألغاز تجميد القرار A/B/C'}
            </div>
            <div className="text-lg font-black text-[#34D399] font-mono-tabular mt-0.5">
              {VAULT_LIBRARY.filter((e) => e.category === 'pov_freeze').length}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#94A3B8]">
              {isEn ? 'Saved in Workspace' : 'محفوظة بمساحة عملك'}
            </div>
            <div className="text-lg font-black text-[#F4F5F7] font-mono-tabular mt-0.5">
              {ideas.length}
            </div>
          </div>
        </div>
      </section>

      {/* Custom Idea Composer (Optional) */}
      {showCustomForm && (
        <form
          onSubmit={handleSubmitCustom}
          className="bg-[#12161D] border border-[#F5C518]/30 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#F4F5F7]">
              {isEn ? 'Add Your Own Tactical Idea' : 'إضافة فكرة تكتيكية خاصة إلى أرشيفك'}
            </h2>
            <button
              type="button"
              onClick={() => setShowCustomForm(false)}
              className="text-xs text-[#94A3B8] hover:text-[#F4F5F7]"
            >
              {isEn ? 'Close' : 'إغلاق'}
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <label className="md:col-span-2 block space-y-1">
              <span className="text-xs text-[#CBD5E1]">عنوان الفكرة</span>
              <input
                type="text"
                value={cTitle}
                onChange={(e) => setCTitle(e.target.value)}
                placeholder="مثال: كيف تكسر مصيدة الضغط العالي بتمريرة الحارس"
                className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#CBD5E1]">الملعب</span>
              <select
                value={cPitch}
                onChange={(e) => setCPitch(e.target.value as PitchFormat)}
                className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
              >
                {PITCH_OPTIONS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#CBD5E1]">المحور</span>
              <select
                value={cPillar}
                onChange={(e) => setCPillar(e.target.value as PillarId)}
                className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
              >
                {PILLAR_KEYS.map((k) => (
                  <option key={k} value={k}>{PILLAR_LABELS[k]}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-[#CBD5E1]">الهوك الافتتاحي</span>
              <input
                type="text"
                value={cHook}
                onChange={(e) => setCHook(e.target.value)}
                placeholder="أول جملة صادمة بدون مقدمات..."
                className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#CBD5E1]">الصيغة</span>
              <select
                value={cFormat}
                onChange={(e) => setCFormat(e.target.value as CognitiveFormat)}
                className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
              >
                {COGNITIVE_OPTIONS.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#CBD5E1]">الدليل</span>
              <select
                value={cEvidence}
                onChange={(e) => setCEvidence(e.target.value as EvidenceTier)}
                className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
              >
                {EVIDENCE_OPTIONS.map((ev) => (
                  <option key={ev} value={ev}>{ev}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-[#CBD5E1]">المشكلة الكروية</span>
              <textarea
                rows={2}
                value={cProblem}
                onChange={(e) => setCProblem(e.target.value)}
                className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-[#CBD5E1]">الحل التكتيكي</span>
              <textarea
                rows={2}
                value={cSolution}
                onChange={(e) => setCSolution(e.target.value)}
                className="w-full bg-[#090B0E] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
              />
            </label>
          </div>
          {customError && <p className="text-xs text-[#F87171]">{customError}</p>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCustomForm(false)}
              className="px-3 py-1.5 text-xs text-[#94A3B8] hover:text-[#F4F5F7]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#F5C518] hover:bg-[#FFD60A] text-[#090B0E] text-xs font-extrabold"
            >
              حفظ الفكرة
            </button>
          </div>
        </form>
      )}

      {/* New 6v6 2-2-1 episode: fast turnover hook, midfield balance, press-and-cover transition */}
      {viewMode === 'vault' && (
        <section
          data-testid="two-two-one-6v6-vault-card"
          className="bg-gradient-to-l from-[#1A160B] via-[#12161D] to-[#12161D] border-2 border-[#D4AF37]/70 rounded-xl p-4 sm:p-5 shadow-[0_12px_36px_rgba(212,175,55,0.12)] space-y-3"
        >
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono-tabular">
                <span className="font-extrabold text-[#D4AF37]">
                  {isEn ? '★ NEW 6v6 EPISODE · 2-2-1' : '★ حلقة جديدة للسداسي · 2-2-1'}
                </span>
                <span className="text-[#475569]">·</span>
                <span className="text-[#CBD5E1] font-bold">6v6</span>
                <span className="text-[#475569]">·</span>
                <span className="text-[#34D399] font-bold">30.0s</span>
                <span className="text-[#475569]">·</span>
                <span className="text-[#94A3B8]">
                  {isEn
                    ? '5 scenes · 6 gold + 6 red discs · full 2-2-1 shape'
                    : '5 مشاهد · 6 أقراص ذهبية + 6 حمراء · توزيع 2-2-1 كامل'}
                </span>
              </div>
              <h2 className="text-base sm:text-xl font-black text-[#F4F5F7] leading-snug">
                {isEn ? TWO_TWO_ONE_6V6_PRESET.titleEn : TWO_TWO_ONE_6V6_PRESET.titleAr}
              </h2>
              <p className="text-xs text-[#CBD5E1]">
                <span className="text-[#D4AF37] font-bold">{isEn ? 'Sequence: ' : 'التسلسل: '}</span>
                {isEn
                  ? 'Instant counter-attack hook → expose the empty middle → stagger the midfield → press and cover → debate the rest-defence role'
                  : 'مرتدة من أول ثانية ← كشف فراغ العمق ← وسط متدرّج ← ضغط وتغطية ← سؤال عن اللاعب الذي يبقى خلف الكرة'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="play-two-two-one-6v6"
                onClick={() => onLaunchVaultEpisode(TWO_TWO_ONE_6V6_PRESET, 'renderer', true)}
                className="px-5 py-3 rounded-lg bg-[#D4AF37] hover:bg-[#E5C35B] text-[#11151B] text-sm font-black shadow-[0_0_24px_rgba(212,175,55,0.26)] active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
              >
                {isEn ? '▶ Play 2-2-1 Reel' : '▶ تشغيل حلقة 2-2-1'}
              </button>
              <button
                type="button"
                data-testid="edit-two-two-one-6v6"
                onClick={() => onLaunchVaultEpisode(TWO_TWO_ONE_6V6_PRESET, 'studio')}
                className="px-3 py-3 rounded-lg bg-[#090B0E] hover:bg-[#191F29] border border-white/10 text-xs font-bold text-[#F4F5F7] inline-flex items-center gap-1.5"
              >
                <Clapperboard className="w-3.5 h-3.5 text-[#D4AF37]" />
                {isEn ? 'Open production pack' : 'فتح حزمة الإنتاج'}
              </button>
              <button
                type="button"
                data-testid="direct-two-two-one-6v6"
                onClick={() => onLaunchVaultInOneScript(TWO_TWO_ONE_6V6_PRESET)}
                className="px-3 py-3 rounded-lg bg-[#090B0E] hover:bg-[#191F29] border border-white/10 text-xs font-bold text-[#F4F5F7] inline-flex items-center gap-1.5"
              >
                <Wand2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                {isEn ? 'Open One-Script Director' : 'فتح المخرج الواحد'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* New 7v7 2-2-2 episode: full roster, five choreographed tactical beats */}
      {viewMode === 'vault' && (
        <section
          data-testid="two-two-two-7v7-vault-card"
          className="bg-gradient-to-l from-[#1A160B] via-[#12161D] to-[#12161D] border-2 border-[#D4AF37]/70 rounded-xl p-4 sm:p-5 shadow-[0_12px_36px_rgba(212,175,55,0.12)] space-y-3"
        >
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono-tabular">
                <span className="font-extrabold text-[#D4AF37]">
                  {isEn ? '★ NEW 7v7 EPISODE · 2-2-2' : '★ حلقة جديدة للسباعي · 2-2-2'}
                </span>
                <span className="text-[#475569]">·</span>
                <span className="text-[#CBD5E1] font-bold">7v7</span>
                <span className="text-[#475569]">·</span>
                <span className="text-[#34D399] font-bold">43.0s</span>
                <span className="text-[#475569]">·</span>
                <span className="text-[#94A3B8]">
                  {isEn
                    ? '5 scenes · 7 gold + 7 red discs · exact 2-2-2'
                    : '5 مشاهد · 7 أقراص ذهبية + 7 حمراء · توزيع 2-2-2 دقيق'}
                </span>
              </div>
              <h2 className="text-base sm:text-xl font-black text-[#F4F5F7] leading-snug">
                {isEn ? TWO_TWO_TWO_7V7_PRESET.titleEn : TWO_TWO_TWO_7V7_PRESET.titleAr}
              </h2>
              <p className="text-xs text-[#CBD5E1]">
                <span className="text-[#D4AF37] font-bold">{isEn ? 'Sequence: ' : 'التسلسل: '}</span>
                {isEn
                  ? 'Reveal the shape → stagger the midfield → split the forward roles → cover the exposed flank → restore the team block'
                  : 'كشف التشكيلة ← تدرّج الوسط ← اقتراب مهاجم وانطلاق الآخر ← تغطية الطرف المكشوف ← عودة التوازن الجماعي'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="play-two-two-two-7v7"
                onClick={() => onLaunchVaultEpisode(TWO_TWO_TWO_7V7_PRESET, 'renderer', true)}
                className="px-5 py-3 rounded-lg bg-[#D4AF37] hover:bg-[#E5C35B] text-[#11151B] text-sm font-black shadow-[0_0_24px_rgba(212,175,55,0.26)] active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
              >
                {isEn ? '▶ Play 2-2-2 Reel' : '▶ تشغيل حلقة 2-2-2'}
              </button>
              <button
                type="button"
                data-testid="edit-two-two-two-7v7"
                onClick={() => onLaunchVaultEpisode(TWO_TWO_TWO_7V7_PRESET, 'studio')}
                className="px-3 py-3 rounded-lg bg-[#090B0E] hover:bg-[#191F29] border border-white/10 text-xs font-bold text-[#F4F5F7] inline-flex items-center gap-1.5"
              >
                <Clapperboard className="w-3.5 h-3.5 text-[#D4AF37]" />
                {isEn ? 'Open production pack' : 'فتح حزمة الإنتاج'}
              </button>
              <button
                type="button"
                data-testid="direct-two-two-two-7v7"
                onClick={() => onLaunchVaultInOneScript(TWO_TWO_TWO_7V7_PRESET)}
                className="px-3 py-3 rounded-lg bg-[#090B0E] hover:bg-[#191F29] border border-white/10 text-xs font-bold text-[#F4F5F7] inline-flex items-center gap-1.5"
              >
                <Wand2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                {isEn ? 'Open One-Script Director' : 'فتح المخرج الواحد'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Top Spotlight Card: The Mirror Trick (Third-Man Combination · 35s) */}
      <section
        data-testid="third-man-mirror-vault-card"
        className="bg-gradient-to-l from-[#1A160B] via-[#12161D] to-[#12161D] border-2 border-[#F5C518]/65 rounded-xl p-4 sm:p-5 shadow-[0_12px_36px_rgba(245,197,24,0.10)] space-y-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono-tabular">
              <span className="font-extrabold text-[#F5C518]">
                {isEn ? '★ NEW 35s TACTICAL PRESET · THIRD-MAN MIRROR' : '★ مشهد تكتيكي جاهز للتشغيل · 35 ثانية'}
              </span>
              <span className="text-[#475569]">·</span>
              <span className="text-[#CBD5E1] font-bold">{THIRD_MAN_MIRROR_35S_PRESET.pitchFormat}</span>
              <span className="text-[#475569]">·</span>
              <span className="text-[#34D399] font-bold">35.0s</span>
              <span className="text-[#475569]">·</span>
              <span className="text-[#94A3B8]">
                {isEn
                  ? '7 Tactical Beats · Runs on your exact existing pitch & player pieces'
                  : '7 مراحل كاملة · يعمل على نفس ملعبك وأيقوناتك الأصلية 3D'}
              </span>
            </div>
            <h2 className="text-base sm:text-xl font-black text-[#F4F5F7] leading-snug">
              {isEn ? THIRD_MAN_MIRROR_35S_PRESET.titleEn : THIRD_MAN_MIRROR_35S_PRESET.titleAr}
            </h2>
            <p className="text-xs text-[#CBD5E1]">
              <span className="text-[#F5C518] font-bold">{isEn ? 'Sequence: ' : 'التسلسل: '}</span>
              {isEn
                ? 'Hook (Mirror Pass) → Blocked Lane → Mistake + Rewind → Mirror Triangle → Pull Defenders → One-Touch 1v1 → Replay & @Maydan.tactics'
                : 'الهوك ← الخط مقطوع ← الخطأ والإعادة ← مثلث المراية ← سحب المدافعين ← لمسة وحدة وانفراد ← الإعادة والخاتمة'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="play-third-man-mirror-preset"
              onClick={() => onLaunchVaultEpisode(THIRD_MAN_MIRROR_35S_PRESET, 'renderer', true)}
              className="px-5 py-3 rounded-lg bg-[#F5C518] hover:bg-[#FFD60A] text-[#090B0E] text-sm font-black shadow-[0_0_24px_rgba(245,197,24,0.28)] active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
            >
              {isEn ? '▶ Play Scenario' : '▶ تشغيل السيناريو'}
            </button>
            <button
              type="button"
              onClick={() => onLaunchVaultInOneScript(THIRD_MAN_MIRROR_35S_PRESET)}
              className="px-3 py-3 rounded-lg bg-[#090B0E] hover:bg-[#191F29] border border-white/10 text-xs font-bold text-[#F4F5F7] inline-flex items-center gap-1.5"
            >
              <Wand2 className="w-3.5 h-3.5 text-[#F5C518]" />
              {isEn ? 'Edit Script' : 'تعديل بالمخرج الواحد'}
            </button>
          </div>
        </div>
      </section>

      {/* Top Spotlight Card: 4 Reasons You Lose in 6v6 (50s) */}
      <section
        data-testid="why-lose-6v6-vault-card"
        className="bg-gradient-to-l from-[#1A160B] via-[#12161D] to-[#12161D] border-2 border-[#F5C518]/65 rounded-xl p-4 sm:p-5 shadow-[0_12px_36px_rgba(245,197,24,0.10)] space-y-3"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono-tabular">
              <span className="font-extrabold text-[#F5C518]">
                {isEn ? '★ FEATURED 6v6 SCENARIO · 50 SECONDS' : '★ سيناريو جاهز للتشغيل الفوري · 6v6 · 50 ثانية'}
              </span>
              <span className="text-[#475569]">·</span>
              <span className="text-[#CBD5E1] font-bold">6v6</span>
              <span className="text-[#475569]">·</span>
              <span className="text-[#34D399] font-bold">50.0s</span>
              <span className="text-[#475569]">·</span>
              <span className="text-[#94A3B8]">
                {isEn
                  ? '10 Scenes · Runs directly on your original 3D pitch'
                  : '10 مشاهد كاملة · يعمل مباشرة على ملعبك الأصلي 3D'}
              </span>
            </div>
            <h2 className="text-base sm:text-xl font-black text-[#F4F5F7] leading-snug">
              {isEn
                ? '4 Reasons You Lose at 6v6 (50 Seconds) — Despite Better Skill'
                : '4 أسباب الخسارة في 6v6 (50 ثانية) — ليش بتخسروا بالسداسي رغم إنكم أحرف؟'}
            </h2>
            <p className="text-xs text-[#CBD5E1]">
              <span className="text-[#F5C518] font-bold">{isEn ? 'Chapters: ' : 'الفصول: '}</span>
              {isEn
                ? 'Hook (0-1) → 01 Swarm Trap → 02 Solo Dribbler → 03 Wandering Defender → 04 Minute-20 Fatigue → Golden Rule & CTA'
                : 'الهوك (0-1) ← 01 فخ النحل ← 02 ميسي الفريق ← 03 المدافع المهاجم ← 04 تعب الدقيقة 20 ← القاعدة الذهبية والخاتمة'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="play-why-lose-6v6-scenario"
              onClick={() => onLaunchVaultEpisode(WHY_LOSE_6V6_50S_PRESET, 'renderer', true)}
              className="px-5 py-3 rounded-lg bg-[#F5C518] hover:bg-[#FFD60A] text-[#090B0E] text-sm font-black shadow-[0_0_24px_rgba(245,197,24,0.28)] active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
            >
              {isEn ? '▶ Play Scenario' : '▶ تشغيل السيناريو'}
            </button>
          </div>
        </div>
      </section>

      {/* Flagship Ready-to-Publish Spotlight: The Ambush Plan (Part #1) */}
      {viewMode === 'vault' && (
        <section
          data-testid="ambush-flagship-card"
          className="bg-[#12161D] border border-[#F5C518]/40 rounded-xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono-tabular">
                <span className="font-extrabold text-[#F5C518]">
                  {isEn ? '★ READY TO PUBLISH NOW · ' : '★ موصى بنشرها الآن · '}
                  {isEn ? AMBUSH_PLAN_FLAGSHIP_EPISODE.seriesTagEn : AMBUSH_PLAN_FLAGSHIP_EPISODE.seriesTagAr}
                </span>
                <span className="text-[#475569]">·</span>
                <span className="text-[#CBD5E1] font-bold">{AMBUSH_PLAN_FLAGSHIP_EPISODE.pitchFormat}</span>
                <span className="text-[#475569]">·</span>
                <span className="text-[#34D399] font-bold">30.0s</span>
                <span className="text-[#475569]">·</span>
                <span className="text-[#94A3B8]">
                  {isEn
                    ? 'Full-Pitch Pull-Back + 3D Tilt/Roll + 3-Step Save Card + Seamless Loop'
                    : 'ابتعاد لكامل الملعب + ميلان 3D وتتبع الكرة + بطاقة الـ 3 خطوات + Loop سلس'}
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#F4F5F7] leading-snug">
                {isEn ? AMBUSH_PLAN_FLAGSHIP_EPISODE.titleEn : AMBUSH_PLAN_FLAGSHIP_EPISODE.titleAr}
              </h2>
              <p className="text-xs text-[#CBD5E1]">
                <span className="text-[#F5C518] font-bold">{isEn ? '0–3s Hook: ' : 'الهوك (0–3ث): '}</span>
                {isEn ? AMBUSH_PLAN_FLAGSHIP_EPISODE.hookEn : AMBUSH_PLAN_FLAGSHIP_EPISODE.hookAr}
              </p>
              <div className="text-[11px] text-[#94A3B8] flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                <span className="text-[#34D399] font-bold">
                  {isEn ? '3-Step Save Card:' : 'بطاقة الحفظ:'}
                </span>
                <span>{isEn ? '1) Bait one flank' : '1) اسحبهم لطرف واحد'}</span>
                <span className="text-[#475569]">←</span>
                <span>{isEn ? '2) Bounce 1 pass back' : '2) مرّر خطوة للخلف'}</span>
                <span className="text-[#475569]">←</span>
                <span>{isEn ? '3) Strike weak side' : '3) اضرب الجهة الفارغة'}</span>
                <span className="text-[#475569]">·</span>
                <span className="text-[#F5C518]">
                  {isEn ? 'Part #2 curiosity loop built-in' : 'فجوة فضول للجزء الثاني + متابعة القناة'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="launch-ambush-flagship-3d"
                onClick={() => onLaunchVaultEpisode(AMBUSH_PLAN_FLAGSHIP_EPISODE, 'renderer')}
                className="px-4 py-2.5 rounded-lg bg-[#F5C518] hover:bg-[#FFD60A] text-[#090B0E] text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <Video className="w-3.5 h-3.5" />
                {isEn ? 'Launch Ambush 3D Now' : 'أخرج خطة الكمين 3D الآن'}
              </button>
              <button
                type="button"
                data-testid="edit-ambush-flagship-script"
                onClick={() => onLaunchVaultInOneScript(AMBUSH_PLAN_FLAGSHIP_EPISODE)}
                className="px-3 py-2.5 rounded-lg bg-[#090B0E] hover:bg-[#191F29] border border-white/10 text-xs font-bold text-[#F4F5F7] inline-flex items-center gap-1.5"
              >
                <Wand2 className="w-3.5 h-3.5 text-[#F5C518]" />
                {isEn ? 'Edit Script' : 'تعديل بالمخرج الواحد'}
              </button>
              <button
                type="button"
                onClick={() => onLaunchVaultEpisode(AMBUSH_PLAN_FLAGSHIP_EPISODE, 'studio')}
                className="px-3 py-2.5 rounded-lg bg-[#090B0E] hover:bg-[#191F29] border border-white/10 text-xs font-bold text-[#94A3B8] hover:text-[#F4F5F7] inline-flex items-center gap-1.5"
              >
                <Clapperboard className="w-3.5 h-3.5" />
                {isEn ? '18-Pack' : 'حزمة 18'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 2. Search + Category Series Filter Bar */}
      <section className="space-y-3">
        {viewMode === 'vault' && (
          <div
            role="tablist"
            aria-label="فئات خزنة المليون"
            className="flex items-center gap-1.5 overflow-x-auto pb-1"
          >
            <button
              type="button"
              data-testid="vault-cat-all"
              onClick={() => setCategoryFilter('all')}
              className={`px-3 py-2 rounded-lg text-xs font-extrabold whitespace-nowrap border transition-colors ${
                categoryFilter === 'all'
                  ? 'bg-[#F5C518]/15 text-[#F5C518] border-[#F5C518]/45'
                  : 'bg-[#12161D] text-[#94A3B8] border-white/[0.08] hover:text-[#F4F5F7]'
              }`}
            >
              {isEn ? `All Series (${VAULT_LIBRARY.length})` : `كل السلاسل (${VAULT_LIBRARY.length})`}
            </button>
            {PRO_VAULT_CATEGORIES.map((cat) => {
              const active = categoryFilter === cat.id;
              const count = VAULT_LIBRARY.filter((e) => e.category === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-testid={`vault-cat-${cat.id}`}
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap border transition-colors ${
                    active
                      ? 'bg-[#F5C518]/15 text-[#F5C518] border-[#F5C518]/45'
                      : 'bg-[#12161D] text-[#94A3B8] border-white/[0.08] hover:text-[#F4F5F7]'
                  }`}
                >
                  {isEn ? `${cat.shortTagEn} (${count})` : `${cat.shortTagAr} (${count})`}
                </button>
              );
            })}
          </div>
        )}

        {viewMode === 'vault' && activeCategoryMeta && (
          <div className="bg-[#12161D]/70 border border-[#F5C518]/20 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="space-y-0.5">
              <div className="font-extrabold text-[#F5C518]">
                {isEn ? activeCategoryMeta.labelEn : activeCategoryMeta.labelAr}
              </div>
              <p className="text-[#94A3B8]">
                {isEn ? activeCategoryMeta.descriptionEn : activeCategoryMeta.descriptionAr}
              </p>
            </div>
            <div className="text-[11px] font-bold text-[#34D399]">
              {isEn ? `KPI: ${activeCategoryMeta.targetMetricEn}` : `الهدف: ${activeCategoryMeta.targetMetricAr}`}
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className={`w-4 h-4 text-[#64748B] absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                isEn ? 'left-3' : 'right-3'
              }`}
            />
            <input
              type="search"
              data-testid="vault-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isEn
                  ? `Search ${VAULT_LIBRARY.length} reels by topic, tournament, star, or tactic...`
                  : `ابحث في ${VAULT_LIBRARY.length} ريل بالبطولة أو النجم أو التكتيك (مثال: ميسي، تسلل، خماسي)...`
              }
              className={`w-full bg-[#12161D] border border-white/[0.08] focus:border-[#F5C518] rounded-lg py-2 text-xs text-[#F4F5F7] placeholder:text-[#64748B] outline-none ${
                isEn ? 'pl-9 pr-3' : 'pr-9 pl-3'
              }`}
            />
          </div>

          <select
            aria-label="تصفية حسب نوع الملعب"
            value={pitchFilter}
            onChange={(e) => setPitchFilter(e.target.value as PitchFormat | 'all')}
            className="bg-[#12161D] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-[#F4F5F7]"
          >
            <option value="all">{isEn ? 'All Pitches' : 'كل الملاعب'}</option>
            {PITCH_OPTIONS.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>

          {viewMode === 'saved' && (
            <button
              type="button"
              onClick={() => setFavoritesOnly((v) => !v)}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-bold whitespace-nowrap ${
                favoritesOnly
                  ? 'bg-[#26200D] border-[#F5C518]/60 text-[#F5C518]'
                  : 'bg-[#12161D] border-white/[0.08] text-[#94A3B8] hover:text-[#F4F5F7]'
              }`}
            >
              <Star className="w-3.5 h-3.5" />
              <span>{isEn ? 'Favorites' : 'المفضلة'}</span>
            </button>
          )}
        </div>
      </section>

      {/* 3A. PRO VAULT LIST (all curated and featured episodes) */}
      {viewMode === 'vault' ? (
        <div
          data-testid="pro-vault-list"
          className="divide-y divide-white/[0.06] bg-[#12161D] border border-white/[0.08] rounded-xl overflow-hidden"
        >
          {filteredVault.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#94A3B8]">
              {isEn ? 'No Pro Vault episodes match this filter.' : 'لا توجد حلقات في خزنة المليون تطابق هذا البحث.'}
            </div>
          ) : (
            filteredVault.map((entry) => {
              const isExpanded = expandedVaultId === entry.id;
              const wordCountAr = entry.scenes
                .map((s) => s.voiceAr)
                .join(' ')
                .trim()
                .split(/\s+/)
                .filter(Boolean).length;
              const isPov = entry.category === 'pov_freeze';

              return (
                <article
                  key={entry.id}
                  data-testid={`vault-card-${entry.id}`}
                  className="p-4 sm:p-5 hover:bg-[#161B24] transition-colors"
                >
                  <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                    <div className="space-y-1.5 flex-1 min-w-0">
                      {/* Zero-Pill Plain Metadata Line */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#94A3B8]">
                        <span className="font-extrabold text-[#F5C518]">
                          {isEn ? entry.seriesTagEn : entry.seriesTagAr}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-[#E2E8F0]">{entry.pitchFormat}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-[#34D399]">30.0s</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{wordCountAr} كلمة</span>
                        <span aria-hidden="true">·</span>
                        <span>{isEn ? `Goal: ${entry.goal}` : `الهدف: ${entry.goal}`}</span>
                        {isPov && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#F5C518] font-bold">POV A / B / C</span>
                          </>
                        )}
                      </div>

                      <h3 className="text-base font-extrabold text-[#F4F5F7] leading-snug">
                        {isEn ? entry.titleEn : entry.titleAr}
                      </h3>

                      <p className="text-xs sm:text-sm text-[#CBD5E1] leading-relaxed">
                        <span className="text-[#F5C518] font-bold">
                          {isEn ? '0–3s Hook: ' : 'الهوك (0–3ث): '}
                        </span>
                        {isEn ? entry.hookEn : entry.hookAr}
                      </p>

                      <p className="text-[11px] text-[#94A3B8]">
                        <span className="text-[#34D399] font-semibold">
                          {isEn ? 'Save Rule: ' : 'القاعدة الذهبية: '}
                        </span>
                        {isEn ? `${entry.rule1En} · ${entry.rule2En}` : `${entry.rule1Ar} · ${entry.rule2Ar}`}
                      </p>
                    </div>

                    {/* Direct Production Actions */}
                    <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        data-testid={`vault-launch-3d-${entry.id}`}
                        onClick={() => onLaunchVaultEpisode(entry, 'renderer')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#F5C518] hover:bg-[#FFD60A] text-[#090B0E] text-xs font-extrabold whitespace-nowrap transition-colors"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Direct in 3D Now' : 'أخرجها 3D الآن'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onLaunchVaultInOneScript(entry)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1A2431] hover:bg-[#233245] border border-white/10 text-[#F4F5F7] text-xs font-bold whitespace-nowrap transition-colors"
                      >
                        <Wand2 className="w-3.5 h-3.5 text-[#F5C518]" />
                        <span>{isEn ? 'Edit Script' : 'تعديل بالمخرج الواحد'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onLaunchVaultEpisode(entry, 'studio')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#0E1218] hover:bg-[#171E29] border border-white/10 text-[#CBD5E1] text-xs font-bold whitespace-nowrap"
                      >
                        <Clapperboard className="w-3.5 h-3.5 text-[#94A3B8]" />
                        <span>{isEn ? '18-Pack' : 'حزمة 18'}</span>
                      </button>

                      <button
                        type="button"
                        aria-label="عرض السكربت الكامل للـ 5 مشاهد"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedVaultId(isExpanded ? null : entry.id)}
                        className="p-2 rounded-lg border border-white/10 text-[#94A3B8] hover:text-[#F4F5F7]"
                      >
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Expanded 5-Beat Bilingual Script & 3D Choreography Blueprint */}
                  {isExpanded && (
                    <div className="mt-4 pt-4 border-t border-white/[0.07] space-y-3 text-xs">
                      <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
                        {entry.scenes.map((sc, sIdx) => (
                          <div
                            key={sIdx}
                            className="bg-[#090B0E] border border-white/[0.07] rounded-lg p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between text-[10px] font-mono-tabular text-[#F5C518]">
                              <span className="font-bold">
                                {isEn ? sc.phaseLabelEn : sc.phaseLabelAr}
                              </span>
                              <span>
                                {sc.startSec.toFixed(0)}–{sc.endSec.toFixed(0)}s
                              </span>
                            </div>
                            <div className="text-[11px] font-extrabold text-[#F4F5F7]">
                              {isEn ? sc.screenEn : sc.screenAr}
                            </div>
                            <p className="text-[11px] text-[#CBD5E1] leading-relaxed">
                              {isEn ? sc.voiceEn : sc.voiceAr}
                            </p>
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8] pt-1">
                        <span>
                          <strong className="text-[#F5C518]">
                            {isEn ? '50/50 Debate Question: ' : 'سؤال الجدل بالتعليقات: '}
                          </strong>
                          {isEn ? entry.debateEn : entry.debateAr}
                        </span>
                        <span className="text-[#34D399] font-semibold">
                          {isEn ? '✓ AI-Voice Safe Arabic Script' : '✓ نص عربي نظيف 100% لصوت الذكاء الاصطناعي'}
                        </span>
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      ) : (
        /* 3B. USER'S SAVED WORKSPACE ARCHIVE */
        <div className="divide-y divide-white/[0.06] bg-[#12161D] border border-white/[0.08] rounded-xl overflow-hidden">
          {filteredSaved.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-bold text-[#F4F5F7]">
                {isEn ? 'No saved reels in your archive yet.' : 'لا توجد أفكار محفوظة في أرشيفك حالياً.'}
              </p>
              <p className="text-xs text-[#94A3B8]">
                {isEn
                  ? 'Launch any episode from the Pro Vault or Player Blueprints to save and render it here.'
                  : 'أطلق أي حلقة من «خزنة المليون» أو «نجوم التكتيك» أو «المخرج الواحد» ليُحفظ مشروعك هنا.'}
              </p>
            </div>
          ) : (
            filteredSaved.map((idea) => {
              const isExpanded = expandedSavedId === idea.id;
              return (
                <article key={idea.id} className="p-4 sm:p-5 hover:bg-[#161B24] transition-colors">
                  <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#94A3B8]">
                        <span className="font-mono-tabular text-[#64748B]">#{idea.serialNumber}</span>
                        {idea.seriesTagAr && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-bold text-[#F5C518]">{idea.seriesTagAr}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-[#E2E8F0]">{idea.pitchFormat}</span>
                        <span aria-hidden="true">·</span>
                        <span>{PILLAR_LABELS[idea.pillar]}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#34D399] font-mono-tabular">{idea.scoring.total}/100</span>
                      </div>

                      <h3 className="text-base font-extrabold text-[#F4F5F7] leading-snug">
                        {isEn && idea.en?.title ? idea.en.title : idea.title}
                      </h3>
                      <p className="text-xs text-[#CBD5E1] line-clamp-2">
                        {isEn && idea.en?.hookPreview ? idea.en.hookPreview : idea.hookPreview}
                      </p>
                    </div>

                    <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
                      <select
                        aria-label={`حالة ${idea.title}`}
                        value={idea.status}
                        onChange={(e) =>
                          onUpdateIdea({
                            ...idea,
                            status: e.target.value as IdeaStatus,
                            updatedAt: Date.now(),
                          })
                        }
                        className="bg-[#090B0E] border border-white/10 rounded-lg px-2 py-1.5 text-xs text-[#F4F5F7]"
                      >
                        {ALL_IDEA_STATUSES.map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => onOpenInRenderer(idea)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F5C518] hover:bg-[#FFD60A] text-[#090B0E] text-xs font-extrabold whitespace-nowrap"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>{isEn ? '3D Studio' : 'معاينة 3D'}</span>
                      </button>

                      {onSendToOneScriptDirector && (
                        <button
                          type="button"
                          onClick={() => onSendToOneScriptDirector(idea)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1A2431] hover:bg-[#233245] text-[#F4F5F7] text-xs font-bold whitespace-nowrap"
                        >
                          <Wand2 className="w-3.5 h-3.5 text-[#F5C518]" />
                          <span>{isEn ? 'Director' : 'المخرج'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenInStudio(idea)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0E1218] border border-white/10 text-[#CBD5E1] text-xs font-bold whitespace-nowrap"
                      >
                        <Clapperboard className="w-3.5 h-3.5" />
                        <span>{isEn ? 'Studio' : 'استوديو'}</span>
                      </button>

                      <button
                        type="button"
                        aria-label="مفضلة"
                        onClick={() =>
                          onUpdateIdea({ ...idea, favorite: !idea.favorite, updatedAt: Date.now() })
                        }
                        className={`p-1.5 rounded-lg border ${
                          idea.favorite
                            ? 'border-[#F5C518]/60 text-[#F5C518] bg-[#26200D]'
                            : 'border-white/10 text-[#64748B] hover:text-[#F4F5F7]'
                        }`}
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        aria-label="تفاصيل"
                        onClick={() => setExpandedSavedId(isExpanded ? null : idea.id)}
                        className="p-1.5 rounded-lg border border-white/10 text-[#94A3B8] hover:text-[#F4F5F7]"
                      >
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>

                      <button
                        type="button"
                        aria-label="حذف"
                        onClick={() => onDeleteIdea(idea.id)}
                        className="p-1.5 rounded-lg border border-white/10 text-[#94A3B8] hover:text-[#F87171]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-white/[0.06] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#CBD5E1]">
                      <div>
                        <span className="text-[#94A3B8] block mb-0.5">المشكلة الكروية:</span>
                        {idea.problemSummary}
                      </div>
                      <div>
                        <span className="text-[#94A3B8] block mb-0.5">الحل التكتيكي:</span>
                        {idea.tacticalSolution}
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
