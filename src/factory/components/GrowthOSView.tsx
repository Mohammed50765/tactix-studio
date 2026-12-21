import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, CalendarDays, CheckCircle2, Clipboard, Download, FileUp, Lightbulb, Send, Sparkles, Target, TrendingUp } from 'lucide-react';
import { analyzeAccountPerformance, computeReelPerformanceIndex } from '../performanceEngine';
import { callSharedGeminiJson } from '../aiProvider';
import { parseMetricoolCsv, summarizeGrowthAccount } from '../growthOS';
import type { GrowthProductionInput, GrowthQueueItem, GrowthWorkflowStatus } from '../growthOS';
import {
  CognitiveFormat,
  HookPattern,
  IdeaRecord,
  PILLAR_LABELS,
  PillarId,
  PerformanceLog,
  PitchFormat,
  ReelLanguage,
} from '../types';

interface GrowthOSViewProps {
  logs: PerformanceLog[];
  ideas: IdeaRecord[];
  language: ReelLanguage;
  onOpenPerformance: () => void;
  onImportLogs: (logs: PerformanceLog[]) => Promise<void>;
  onCreateProduction: (input: GrowthProductionInput) => Promise<void>;
  onNotify: (message: string) => void;
}

type GrowthSection = 'overview' | 'intelligence' | 'studio' | 'calendar' | 'approval' | 'metricool';

interface GeminiReelDraft {
  title?: unknown;
  hook?: unknown;
  script?: unknown;
  caption?: unknown;
  pillar?: unknown;
  hookPattern?: unknown;
  cognitiveFormat?: unknown;
  pitchFormat?: unknown;
  durationSec?: unknown;
  problemSummary?: unknown;
  tacticalSolution?: unknown;
  rationale?: unknown;
}

const STORAGE_KEY = 'maydan_growth_os_queue_v1';
const PILLARS = Object.keys(PILLAR_LABELS) as PillarId[];
const HOOKS: HookPattern[] = [
  'كشف غير متوقع',
  'خطأ شائع ومكلف',
  'سؤال وموقف يثير الفضول',
  'مقارنة حاسمة بين خيارين',
  'مشكلة يعيشها اللاعب بالملعب',
  'نتيجة تكتيكية صادمة',
  'إعادة تفسير موقف مألوف',
];
const FORMATS: CognitiveFormat[] = [
  'صدمة خطأ وحل',
  'فخ تكتيكي',
  'مقارنة بين قرارين أو خطتين',
  'سيناريو إنقاذ أزمة أثناء المباراة',
  'كشف سر بصري',
  'محتوى تحليلي',
  'نقاش كروي جدلي حقيقي',
];

const STATUS_LABELS: Record<GrowthWorkflowStatus, string> = {
  draft: 'مسودة',
  approved: 'موافق عليها',
  scheduled: 'مجدولة يدوياً',
  published: 'تم النشر يدوياً',
  production: 'أُرسلت للإنتاج',
};

function readQueue(): GrowthQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is GrowthQueueItem => {
      if (typeof item !== 'object' || item === null) return false;
      const row = item as Partial<GrowthQueueItem>;
      return typeof row.id === 'string' && typeof row.title === 'string' &&
        typeof row.script === 'string' && typeof row.status === 'string';
    });
  } catch {
    return [];
  }
}

function downloadText(filename: string, text: string, mimeType: string): void {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function numberText(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

function textValue(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function allowedValue<T extends string>(value: unknown, choices: readonly T[], fallback: T): T {
  return typeof value === 'string' && choices.includes(value as T) ? value as T : fallback;
}

function createEmptyDraft(): GrowthQueueItem {
  const now = Date.now();
  return {
    id: 'growth-' + now.toString(36),
    title: 'فكرة ريل جديدة',
    hook: '',
    script: '',
    caption: '',
    pillar: 'off_ball',
    pitchFormat: '7v7',
    hookPattern: 'كشف غير متوقع',
    cognitiveFormat: 'صدمة خطأ وحل',
    durationSec: 35,
    status: 'draft',
    scheduledAt: '',
    createdAt: now,
    updatedAt: now,
    source: 'manual',
    rationale: 'مسودة يدوية؛ لم تُختبر بعد.',
  };
}

export const GrowthOSView: React.FC<GrowthOSViewProps> = ({
  logs,
  ideas,
  language,
  onOpenPerformance,
  onImportLogs,
  onCreateProduction,
  onNotify,
}) => {
  const isEn = language === 'en';
  const [section, setSection] = useState<GrowthSection>('overview');
  const [queue, setQueue] = useState<GrowthQueueItem[]>(readQueue);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [importMessage, setImportMessage] = useState('');
  const [pendingImport, setPendingImport] = useState<PerformanceLog[]>([]);
  const [importBusy, setImportBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const benchmarks = useMemo(() => analyzeAccountPerformance(logs), [logs]);
  const classifiedBenchmarks = useMemo(
    () => analyzeAccountPerformance(logs.filter((log) => !log.retentionCurveNote.startsWith('مستورد من CSV'))),
    [logs]
  );
  const account = useMemo(() => summarizeGrowthAccount(logs), [logs]);
  const selected = queue.find((item) => item.id === selectedId) ?? queue[0] ?? null;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
    } catch {
      onNotify(isEn ? 'Browser storage is full or unavailable. Export your Growth OS backup.' : 'مساحة التخزين المحلية ممتلئة أو غير متاحة؛ صدّر نسخة Growth OS الاحتياطية.');
    }
  }, [queue, isEn, onNotify]);

  const rankedLogs = useMemo(() => {
    const average = {
      avgViews: benchmarks.avgViews,
      avgWatchRatioPct: benchmarks.avgWatchRatioPct,
      avgShareRatePct: benchmarks.avgShareRatePct,
      avgSaveRatePct: benchmarks.avgSaveRatePct,
    };
    return [...logs]
      .map((log) => ({ log, index: computeReelPerformanceIndex(log, average) }))
      .sort((a, b) => b.index - a.index)
      .slice(0, 5);
  }, [logs, benchmarks]);

  const updateSelected = (patch: Partial<GrowthQueueItem>) => {
    if (!selected) return;
    setQueue((current) => current.map((item) =>
      item.id === selected.id ? { ...item, ...patch, updatedAt: Date.now() } : item
    ));
  };

  const addManualDraft = () => {
    const draft = createEmptyDraft();
    setQueue((current) => [draft, ...current]);
    setSelectedId(draft.id);
    setSection('studio');
  };

  const generateAiReel = async () => {
    setIsGenerating(true);
    setActionError('');
    try {
      const winningPillars = classifiedBenchmarks.bestPillars.slice(0, 3)
        .map((item) => PILLAR_LABELS[item.pillar] + ' (' + item.avgPerformanceIndex + 'x / ' + item.count + ' ريلز)')
        .join('، ') || 'لا توجد بيانات كافية؛ اختر موضوعاً تكتيكياً دائماً دون ادعاء وجود نمط رابح';
      const winningHooks = classifiedBenchmarks.bestHookPatterns.slice(0, 3)
        .map((item) => item.pattern + ' (' + item.avgPerformanceIndex + 'x)')
        .join('، ') || 'لا يوجد نمط هوك مثبت بعد';
      const topTopics = rankedLogs.slice(0, 8).map((item) => item.log.title).join(' | ') || 'لا توجد عناوين منشورة مسجلة';
      const prompt = [
        'أنشئ حزمة ريل تكتيكي واحدة لحساب MAYDAN على إنستغرام.',
        'الجمهور: شباب ولاعبو كرة القدم العرب، والمحتوى عملي بصري وسريع.',
        'أنت محرر تكتيكي دقيق؛ لا تخترع إحصائيات أو معلومات عن الحساب ولا تضمن الانتشار.',
        'المدة 30 إلى 40 ثانية. افتح بخطاف محدد خلال أول ثانيتين، ثم سؤال/فجوة فضول، ثم كشف تكتيكي واضح، ثم تطبيق عملي، ثم خاتمة تشجع الحفظ أو المشاركة دون استعطاف.',
        'ابتعد عن التكرار، والمقدمات العامة، والعبارات المبالغ فيها، وشرح كرة قدم خاطئ.',
        'اكتب نصاً عربياً طبيعياً جاهزاً للتعليق الصوتي، مقسماً إلى 5-7 أسطر/نبضات مشهدية قصيرة.',
        'أرجع JSON فقط بالمفاتيح: title, hook, script, caption, pillar, hookPattern, cognitiveFormat, pitchFormat, durationSec, problemSummary, tacticalSolution, rationale.',
        'pillar يجب أن تكون واحدة من: ' + PILLARS.join(', ') + '.',
        'hookPattern يجب أن تكون واحدة من: ' + HOOKS.join(' | ') + '.',
        'cognitiveFormat يجب أن تكون واحدة من: ' + FORMATS.join(' | ') + '.',
        'pitchFormat واحدة من: 5v5, 6v6, 7v7, 11v11.',
        'بيانات الحساب الحقيقية: ' + account.totalReels + ' ريلز، ' + account.totalViews + ' مشاهدة إجمالية، متوسط المشاهدة ' + benchmarks.avgWatchTimeSec + ' ثانية، متوسط نسبة المشاهدة ' + benchmarks.avgWatchRatioPct + '%، معدل المشاركة ' + benchmarks.avgShareRatePct + '%، معدل الحفظ ' + benchmarks.avgSaveRatePct + '%.',
        'أفضل محاور الحساب حسب سجلاتنا: ' + winningPillars + '.',
        'أفضل أنماط الهوك المسجلة: ' + winningHooks + '.',
        'عدد الأفكار المحفوظة في البنك: ' + ideas.length + '.',
        'عناوين منشورة لتجنب إعادة تدويرها: ' + topTopics + '.',
        'إذا لم توجد بيانات كافية، صرّح في rationale أن الفكرة فرضية تحتاج اختباراً.',
      ].join('\n');

      const response = await callSharedGeminiJson<GeminiReelDraft>({
        stage: 'growth-os-reel-package',
        model: 'gemini-3.5-flash-lite',
        fastThinking: true,
        maxRetries: 0,
        prompt,
        systemInstruction: 'Return one valid JSON object only. Keep all Arabic natural, concise, tactically correct, and ready for a faceless 3D football reel.',
      });

      const hook = textValue(response.hook, '');
      const script = textValue(response.script, '');
      const title = textValue(response.title, 'فكرة ريل تكتيكي جديدة');
      if (!hook || script.length < 60) {
        throw new Error('أعاد الذكاء الاصطناعي مسودة ناقصة؛ لم تُحفظ في النظام.');
      }
      const now = Date.now();
      const draft: GrowthQueueItem = {
        id: 'growth-ai-' + now.toString(36),
        title,
        hook,
        script,
        caption: textValue(response.caption, 'ما القرار الصحيح برأيك؟ احفظ القاعدة وشاركها مع لاعب يحتاجها.'),
        pillar: allowedValue(response.pillar, PILLARS, 'off_ball'),
        pitchFormat: allowedValue(response.pitchFormat, ['5v5', '6v6', '7v7', '11v11'] as const, '7v7'),
        hookPattern: allowedValue(response.hookPattern, HOOKS, 'كشف غير متوقع'),
        cognitiveFormat: allowedValue(response.cognitiveFormat, FORMATS, 'صدمة خطأ وحل'),
        durationSec: typeof response.durationSec === 'number' && Number.isFinite(response.durationSec)
          ? Math.min(60, Math.max(20, Math.round(response.durationSec)))
          : 35,
        status: 'draft',
        scheduledAt: '',
        createdAt: now,
        updatedAt: now,
        source: 'ai',
        rationale: textValue(response.rationale, 'اقتراح مولّد بمساعدة Gemini؛ راجع الدقة التكتيكية قبل الموافقة.'),
      };
      setQueue((current) => [draft, ...current]);
      setSelectedId(draft.id);
      setSection('studio');
      onNotify(isEn ? 'AI reel draft created. Review it before approval.' : 'تم إنشاء مسودة الريل بالذكاء الاصطناعي. راجعها قبل الموافقة.');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setActionError(message);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCsvFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportBusy(true);
    setImportMessage('');
    try {
      const contents = await file.text();
      const imported = parseMetricoolCsv(contents);
      if (imported.length === 0) {
        throw new Error('لم أجد صفوفاً صالحة. تأكد أن CSV يحتوي عمود Views أو المشاهدات مع قيم أكبر من صفر.');
      }
      const signature = (log: PerformanceLog) => [log.title.trim().toLowerCase(), log.publishedAt, log.views].join('|');
      const existing = new Set(logs.map(signature));
      const fresh = imported.filter((log) => {
        const key = signature(log);
        if (existing.has(key)) return false;
        existing.add(key);
        return true;
      });
      if (fresh.length === 0) throw new Error('كل الصفوف الصالحة موجودة مسبقاً؛ لم أكرر استيرادها.');
      setPendingImport(fresh);
      setImportMessage('تمت قراءة ' + fresh.length + ' ريلز جديدة، وتجاوز ' + (imported.length - fresh.length) + ' صفاً مكرراً. راجع المعاينة ثم اضغط تأكيد الحفظ. التصنيفات التكتيكية الافتراضية تحتاج مراجعة.');

    } catch (error) {
      setImportMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setImportBusy(false);
    }
  };

  const confirmMetricoolImport = async () => {
    if (pendingImport.length === 0) return;
    setImportBusy(true);
    try {
      const count = pendingImport.length;
      await onImportLogs(pendingImport);
      setPendingImport([]);
      setImportMessage('تم حفظ ' + count + ' ريلز في ذاكرة الأداء بنجاح.');
      onNotify('تم استيراد ' + count + ' ريلز من Metricool.');
    } catch (error) {
      setImportMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setImportBusy(false);
    }
  };

  const changeStatus = (status: GrowthWorkflowStatus) => updateSelected({ status });
  const sendSelectedToProduction = async () => {
    if (!selected || !selected.script.trim()) {
      setActionError('أضف نص السكربت قبل إرساله إلى المخرج.');
      return;
    }
    const lines = selected.script.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    const input: GrowthProductionInput = {
      title: selected.title,
      script: selected.script,
      hook: selected.hook,
      pillar: selected.pillar,
      pitchFormat: selected.pitchFormat,
      hookPattern: selected.hookPattern,
      cognitiveFormat: selected.cognitiveFormat,
      problemSummary: lines[1] || selected.hook,
      tacticalSolution: lines[lines.length - 1] || selected.script,
    };
    setQueue((current) => current.map((item) =>
      item.id === selected.id ? { ...item, status: 'production', updatedAt: Date.now() } : item
    ));
    try {
      await onCreateProduction(input);
    } catch (error) {
      setQueue((current) => current.map((item) =>
        item.id === selected.id ? { ...item, status: 'approved', updatedAt: Date.now() } : item
      ));
      throw error;
    }
  };

  const exportQueue = () => {
    downloadText('maydan-growth-os-backup.json', JSON.stringify({
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      items: queue,
    }, null, 2), 'application/json;charset=utf-8');
  };

  const exportCalendarCsv = () => {
    const rows = [
      ['publish_at', 'status', 'title', 'hook', 'script', 'caption'],
      ...queue.filter((item) => item.status === 'scheduled' || item.status === 'approved').map((item) => [
        item.scheduledAt,
        STATUS_LABELS[item.status],
        item.title,
        item.hook,
        item.script,
        item.caption,
      ]),
    ];
    const csv = rows.map((row) => row.map((value) => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n');
    downloadText('maydan-growth-calendar.csv', '\\uFEFF' + csv, 'text/csv;charset=utf-8');
  };

  const sections: Array<{ id: GrowthSection; label: string }> = [
    { id: 'overview', label: isEn ? 'Overview' : 'الرئيسية' },
    { id: 'intelligence', label: isEn ? 'Viral Intelligence' : 'ذكاء الانتشار' },
    { id: 'studio', label: isEn ? 'AI Reels Studio' : 'استوديو الريلز' },
    { id: 'calendar', label: isEn ? 'Calendar' : 'التقويم' },
    { id: 'approval', label: isEn ? 'Approval Center' : 'الموافقات' },
    { id: 'metricool', label: 'Metricool' },
  ];

  const bestReel = rankedLogs[0];
  const queuePending = queue.filter((item) => item.status === 'draft').length;
  const approvedCount = queue.filter((item) => item.status === 'approved' || item.status === 'scheduled').length;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <header className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111821]">
        <div className="flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[10px] font-black tracking-[0.18em] text-[#D4AF37]">
              <Target className="h-4 w-4" /> MAYDAN · GROWTH OS
            </div>
            <h1 className="text-2xl font-black text-[#F4F5F7]">{isEn ? 'Growth Operating System' : 'نظام MAYDAN لإدارة النمو'}</h1>
            <p className="max-w-3xl text-xs leading-6 text-[#A7B2C2]">
              {isEn
                ? 'One feedback loop: measure real reels, learn what works, create the next reel, approve it, then publish through your chosen channel.'
                : 'حلقة عمل واحدة: نقيس أداء الريلز الحقيقي، نستخرج ما نجح، نجهّز الريل التالي، تراجعه وتوافق عليه، ثم تنشره عبر قناتك.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onOpenPerformance} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-bold text-[#CBD5E1] hover:border-[#D4AF37]/50">
              {isEn ? 'Open full analytics' : 'فتح تحليلات الأداء'}
            </button>
            <button type="button" onClick={exportQueue} className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-3 py-2 text-xs font-black text-[#10151D] hover:bg-[#E2C35B]">
              <Download className="h-3.5 w-3.5" /> {isEn ? 'Export Growth backup' : 'نسخ احتياطي للنظام'}
            </button>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto border-t border-white/[0.07] px-3 py-2" aria-label="Growth OS sections">
          {sections.map((item) => (
            <button key={item.id} type="button" onClick={() => setSection(item.id)}
              className={section === item.id
                ? 'shrink-0 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-2 text-[11px] font-extrabold text-[#D4AF37]'
                : 'shrink-0 rounded-lg border border-transparent px-3 py-2 text-[11px] font-bold text-[#94A3B8] hover:text-white'}>
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {section === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { label: 'الريلز المسجلة', value: numberText(account.totalReels), note: 'سجلات أداء فعلية' },
              { label: 'إجمالي المشاهدات', value: numberText(account.totalViews), note: 'مجموع الريلز المسجلة' },
              { label: 'معدل المشاركات', value: account.shareRate + '%', note: 'المشاركات ÷ الوصول' },
              { label: 'معدل الحفظ', value: account.saveRate + '%', note: 'الحفظ ÷ الوصول' },
            ].map((item) => (
              <section key={item.label} className="rounded-xl border border-white/[0.08] bg-[#121821] p-4">
                <p className="text-[11px] text-[#94A3B8]">{item.label}</p>
                <p className="mt-2 font-mono-tabular text-2xl font-black text-[#F4F5F7]" dir="ltr">{item.value}</p>
                <p className="mt-1 text-[10px] text-[#64748B]">{item.note}</p>
              </section>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <section className="rounded-xl border border-white/[0.08] bg-[#121821] p-4 xl:col-span-2">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-extrabold"><TrendingUp className="h-4 w-4 text-[#D4AF37]" /> أفضل الريلز مقارنة بمتوسط حسابك</h2>
                <span className="text-[10px] text-[#64748B]">مؤشر نسبي · 1.00 = متوسط الحساب</span>
              </div>
              {rankedLogs.length === 0 ? (
                <p className="rounded-lg bg-[#0A0F16] p-4 text-xs leading-6 text-[#94A3B8]">لا توجد سجلات بعد. استورد CSV من Metricool أو سجّل أول ريل في «ذاكرة الأداء» لتبدأ المقارنة.</p>
              ) : (
                <div className="space-y-3">
                  {rankedLogs.map(({ log, index }, position) => (
                    <div key={log.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="min-w-0 truncate text-[#E2E8F0]">{position + 1}. {log.title}</span>
                        <span className="shrink-0 font-mono-tabular font-bold text-[#D4AF37]" dir="ltr">{index.toFixed(2)}x</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[#080C12]">
                        <div className="h-full rounded-full bg-[#D4AF37]" style={{ width: Math.min(100, Math.max(4, (index / Math.max(1.5, rankedLogs[0]!.index)) * 100)) + '%' }} />
                      </div>
                      <p className="text-[10px] text-[#64748B]" dir="ltr">{numberText(log.views)} views · {numberText(log.shares)} shares · {numberText(log.saves)} saves · {log.durationSec}s</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
            <section className="rounded-xl border border-white/[0.08] bg-[#121821] p-4 space-y-3">
              <h2 className="flex items-center gap-2 text-sm font-extrabold"><Lightbulb className="h-4 w-4 text-[#D4AF37]" /> لوحة القرار</h2>
              <p className="text-xs leading-6 text-[#CBD5E1]">{classifiedBenchmarks.winningPrincipleSummary}</p>
              <div className="grid grid-cols-2 gap-2 border-t border-white/[0.07] pt-3">
                <div><p className="text-[10px] text-[#94A3B8]">مسودات تنتظر</p><p className="text-xl font-black text-[#F4F5F7]">{queuePending}</p></div>
                <div><p className="text-[10px] text-[#94A3B8]">موافق عليها/مجدولة</p><p className="text-xl font-black text-[#D4AF37]">{approvedCount}</p></div>
              </div>
              <button type="button" onClick={generateAiReel} disabled={isGenerating}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-3 py-2.5 text-xs font-black text-[#10151D] disabled:opacity-50">
                <Sparkles className="h-4 w-4" /> {isGenerating ? 'جاري توليد ريل مبني على بياناتك…' : 'أنشئ الريل التالي بالذكاء الاصطناعي'}
              </button>
              <p className="text-[10px] leading-5 text-[#64748B]">الاقتراح تحليل ومساعدة إبداعية، وليس ضماناً للانتشار أو نتيجة مؤكدة.</p>
            </section>
          </div>
          {bestReel && (
            <p className="rounded-lg border border-[#D4AF37]/20 bg-[#D4AF37]/[0.05] p-3 text-xs leading-6 text-[#CBD5E1]">
              أعلى ريل مسجل وفق المؤشر النسبي الحالي: <b className="text-[#D4AF37]">{bestReel.log.title}</b> — {bestReel.index.toFixed(2)} ضعف متوسط الأداء المركّب لحسابك.
            </p>
          )}
        </div>
      )}

      {section === 'intelligence' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="rounded-xl border border-white/[0.08] bg-[#121821] p-4 space-y-3">
            <h2 className="text-sm font-extrabold">أقوى المحاور حسب بياناتك</h2>
            {classifiedBenchmarks.bestPillars.length === 0 ? <p className="text-xs text-[#94A3B8]">أضف سجلات أداء أولاً.</p> : benchmarks.bestPillars.map((row) => (
              <div key={row.pillar} className="flex items-center justify-between gap-3 rounded-lg bg-[#0A0F16] p-3">
                <div><p className="text-xs font-bold text-[#E2E8F0]">{PILLAR_LABELS[row.pillar]}</p><p className="text-[10px] text-[#64748B]">{row.count} ريلز مسجلة</p></div>
                <b className="font-mono-tabular text-sm text-[#D4AF37]" dir="ltr">{row.avgPerformanceIndex.toFixed(2)}x</b>
              </div>
            ))}
          </section>
          <section className="rounded-xl border border-white/[0.08] bg-[#121821] p-4 space-y-3">
            <h2 className="text-sm font-extrabold">أنماط الهوك الأفضل</h2>
            {classifiedBenchmarks.bestHookPatterns.length === 0 ? <p className="text-xs text-[#94A3B8]">أضف سجلات أداء أولاً.</p> : benchmarks.bestHookPatterns.map((row) => (
              <div key={row.pattern} className="flex items-center justify-between gap-3 rounded-lg bg-[#0A0F16] p-3">
                <span className="text-xs text-[#E2E8F0]">{row.pattern}</span>
                <b className="font-mono-tabular text-sm text-[#D4AF37]" dir="ltr">{row.avgPerformanceIndex.toFixed(2)}x</b>
              </div>
            ))}
          </section>
          <section className="rounded-xl border border-white/[0.08] bg-[#121821] p-4 space-y-3 lg:col-span-2">
            <h2 className="text-sm font-extrabold">قواعد القرار المستخلصة</h2>
            {classifiedBenchmarks.saturatedTopics.length > 0 ? (
              <div className="space-y-2">{classifiedBenchmarks.saturatedTopics.map((topic) => (
                <p key={topic.pillar} className="rounded-lg border border-amber-400/20 bg-amber-400/[0.04] p-3 text-xs leading-6 text-amber-100">{PILLAR_LABELS[topic.pillar]}: {topic.reason}</p>
              ))}</div>
            ) : (
              <p className="text-xs leading-6 text-[#94A3B8]">لا توجد محاور مشبعة وفق شرط المحرك الحالي. لا يعني ذلك أن كل المحاور متساوية؛ راقب عدد السجلات وحجم العينة.</p>
            )}
            <p className="text-[10px] leading-5 text-[#64748B]">المقارنة هنا داخل حسابك فقط. النتائج تتأثر بعدد السجلات وبالتصنيفات التي أدخلتها؛ سجلات CSV المستوردة تبدأ بتصنيف افتراضي يحتاج مراجعة.</p>
          </section>
        </div>
      )}

      {section === 'studio' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
          <section className="rounded-xl border border-white/[0.08] bg-[#121821] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="text-base font-extrabold">استوديو أفكار وسيناريوهات الريلز</h2><p className="mt-1 text-[10px] text-[#94A3B8]">أنشئ مسودة، راجعها وعدّلها ثم أرسلها إلى المخرج.</p></div>
              <div className="flex gap-2">
                <button type="button" onClick={addManualDraft} className="rounded-lg border border-white/10 px-3 py-2 text-[11px] font-bold text-[#CBD5E1]">مسودة يدوية</button>
                <button type="button" onClick={generateAiReel} disabled={isGenerating} className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-2 text-[11px] font-black text-[#10151D] disabled:opacity-50"><Sparkles className="h-3.5 w-3.5" />{isGenerating ? 'جاري التوليد…' : 'توليد بالذكاء الاصطناعي'}</button>
              </div>
            </div>
            {actionError && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/[0.05] p-3 text-xs leading-6 text-rose-200">{actionError}</p>}
            {selected ? (
              <div className="space-y-3">
                <label className="block space-y-1"><span className="text-[11px] text-[#94A3B8]">عنوان الريل</span><input value={selected.title} onChange={(e) => updateSelected({ title: e.target.value })} className="w-full rounded-lg border border-white/10 bg-[#090F16] px-3 py-2.5 text-sm text-white" /></label>
                <label className="block space-y-1"><span className="text-[11px] text-[#94A3B8]">الهوك — أول ثانيتين</span><textarea rows={2} value={selected.hook} onChange={(e) => updateSelected({ hook: e.target.value })} className="w-full rounded-lg border border-white/10 bg-[#090F16] px-3 py-2.5 text-sm leading-6 text-white" /></label>
                <label className="block space-y-1"><span className="text-[11px] text-[#94A3B8]">السيناريو / التعليق الصوتي</span><textarea rows={9} value={selected.script} onChange={(e) => updateSelected({ script: e.target.value })} className="w-full rounded-lg border border-white/10 bg-[#090F16] px-3 py-2.5 text-sm leading-7 text-white" /></label>
                <label className="block space-y-1"><span className="text-[11px] text-[#94A3B8]">وصف إنستغرام وCTA</span><textarea rows={3} value={selected.caption} onChange={(e) => updateSelected({ caption: e.target.value })} className="w-full rounded-lg border border-white/10 bg-[#090F16] px-3 py-2.5 text-sm leading-6 text-white" /></label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1 text-[11px] text-[#94A3B8]">الملعب<select value={selected.pitchFormat} onChange={(e) => updateSelected({ pitchFormat: e.target.value as PitchFormat })} className="w-full rounded-lg border border-white/10 bg-[#090F16] px-2 py-2 text-xs text-white"><option>5v5</option><option>6v6</option><option>7v7</option><option>11v11</option></select></label>
                  <label className="space-y-1 text-[11px] text-[#94A3B8]">المحور التكتيكي<select value={selected.pillar} onChange={(e) => updateSelected({ pillar: e.target.value as PillarId })} className="w-full rounded-lg border border-white/10 bg-[#090F16] px-2 py-2 text-xs text-white">{PILLARS.map((p) => <option key={p} value={p}>{PILLAR_LABELS[p]}</option>)}</select></label>
                </div>
                <div className="flex flex-wrap gap-2 border-t border-white/[0.07] pt-3">
                  <button type="button" onClick={() => changeStatus('approved')} className="rounded-lg border border-emerald-500/30 px-3 py-2 text-[11px] font-bold text-emerald-300">موافقة على المسودة</button>
                  <button type="button" onClick={() => void sendSelectedToProduction()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-2 text-[11px] font-black text-[#10151D]"><Send className="h-3.5 w-3.5" />إرسال إلى المخرج 3D</button>
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-[#090F16] p-6 text-center text-xs leading-6 text-[#94A3B8]">أنشئ مسودة يدوية أو ولّد اقتراحاً بالذكاء الاصطناعي لتبدأ التحرير.</div>
            )}
          </section>
          <aside className="rounded-xl border border-white/[0.08] bg-[#121821] p-4 space-y-3">
            <h3 className="text-sm font-extrabold">سياق الاقتراح</h3>
            {selected ? <><p className="text-xs leading-6 text-[#CBD5E1]">{selected.rationale}</p><p className="text-[10px] text-[#94A3B8]">المصدر: {selected.source === 'ai' ? 'Gemini AI' : 'إدخال يدوي'}</p><p className="text-[10px] text-[#94A3B8]">الحالة: {STATUS_LABELS[selected.status]}</p></> : <p className="text-xs leading-6 text-[#94A3B8]">لا توجد مسودة محددة.</p>}
            <div className="border-t border-white/[0.07] pt-3"><h4 className="mb-2 text-xs font-bold text-[#D4AF37]">مسوداتك الأخيرة</h4>{queue.slice(0, 8).map((item) => <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} className={selected?.id === item.id ? 'mb-1 w-full rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-2 text-start text-[11px] text-white' : 'mb-1 w-full rounded-lg border border-white/[0.06] bg-[#090F16] p-2 text-start text-[11px] text-[#CBD5E1]'}>{item.title}<span className="mt-1 block text-[9px] text-[#94A3B8]">{STATUS_LABELS[item.status]}</span></button>)}</div>
          </aside>
        </div>
      )}

      {section === 'calendar' && (
        <section className="rounded-xl border border-white/[0.08] bg-[#121821] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-base font-extrabold">تقويم المحتوى</h2><p className="mt-1 text-[10px] text-[#94A3B8]">التقويم ينظم خطتك ويحفظ المواعيد محلياً؛ لا يطلق النشر الآلي.</p></div><button type="button" onClick={exportCalendarCsv} className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/30 px-3 py-2 text-[11px] font-bold text-[#D4AF37]"><Download className="h-3.5 w-3.5" />تصدير التقويم CSV</button></div>
          {queue.length === 0 ? <p className="rounded-lg bg-[#090F16] p-5 text-xs text-[#94A3B8]">لا توجد عناصر في التقويم. أضف مسودة من الاستوديو أولاً.</p> : queue.map((item) => (
            <div key={item.id} className="grid grid-cols-1 gap-3 rounded-lg border border-white/[0.07] bg-[#090F16] p-3 md:grid-cols-[minmax(0,1fr)_220px] md:items-center">
              <div className="min-w-0"><p className="truncate text-xs font-bold text-[#E2E8F0]">{item.title}</p><p className="mt-1 text-[10px] text-[#94A3B8]">{STATUS_LABELS[item.status]} {item.scheduledAt ? ' · ' + new Date(item.scheduledAt).toLocaleString() : ' · دون موعد محدد'}</p></div>
              <div className="flex gap-2"><input aria-label="موعد النشر" type="datetime-local" value={item.scheduledAt} onChange={(e) => setQueue((current) => current.map((entry) => entry.id === item.id ? { ...entry, scheduledAt: e.target.value, status: e.target.value ? 'scheduled' : entry.status === 'scheduled' ? 'approved' : entry.status, updatedAt: Date.now() } : entry))} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#111821] px-2 py-2 text-[10px] text-white" /><button type="button" onClick={() => { setSelectedId(item.id); setSection('studio'); }} className="rounded-lg border border-white/10 px-3 text-[10px] text-[#CBD5E1]">فتح</button></div>
            </div>
          ))}
        </section>
      )}

      {section === 'approval' && (
        <section className="rounded-xl border border-white/[0.08] bg-[#121821] p-4 space-y-4">
          <div><h2 className="text-base font-extrabold">مركز المراجعة والموافقة</h2><p className="mt-1 text-[10px] leading-5 text-[#94A3B8]">لا ينتقل أي عنصر إلى حالة «موافق عليه» أو «منشور» دون إجراء منك. الموافقة ليست نشراً.</p></div>
          {queue.length === 0 ? <p className="rounded-lg bg-[#090F16] p-5 text-xs text-[#94A3B8]">لا توجد مسودات للمراجعة.</p> : queue.map((item) => (
            <article key={item.id} className="rounded-lg border border-white/[0.07] bg-[#090F16] p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><h3 className="truncate text-xs font-bold text-[#F4F5F7]">{item.title}</h3><p className="mt-1 text-[10px] text-[#94A3B8]">{STATUS_LABELS[item.status]} · {item.source === 'ai' ? 'AI' : 'Manual'}</p></div><button type="button" onClick={() => { setSelectedId(item.id); setSection('studio'); }} className="rounded-lg border border-white/10 px-3 py-2 text-[10px] text-[#CBD5E1]">مراجعة وتعديل</button></div>
              <p className="line-clamp-2 text-xs leading-6 text-[#CBD5E1]">{item.hook || item.script}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setQueue((current) => current.map((entry) => entry.id === item.id ? { ...entry, status: 'approved', updatedAt: Date.now() } : entry))} className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 px-3 py-2 text-[10px] font-bold text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5" />موافقة</button>
                <button type="button" onClick={() => setQueue((current) => current.map((entry) => entry.id === item.id ? { ...entry, status: 'scheduled', updatedAt: Date.now() } : entry))} className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/25 px-3 py-2 text-[10px] font-bold text-[#D4AF37]"><CalendarDays className="h-3.5 w-3.5" />اعتماد كخطة مجدولة</button>
                <button type="button" onClick={() => setQueue((current) => current.map((entry) => entry.id === item.id ? { ...entry, status: 'published', updatedAt: Date.now() } : entry))} className="rounded-lg border border-sky-500/25 px-3 py-2 text-[10px] font-bold text-sky-300">تأكيد النشر اليدوي</button>
              </div>
            </article>
          ))}
        </section>
      )}

      {section === 'metricool' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <section className="rounded-xl border border-white/[0.08] bg-[#121821] p-5 space-y-4">
            <div className="flex items-center gap-2"><BarChart3 className="h-5 w-5 text-[#D4AF37]" /><h2 className="text-base font-extrabold">استيراد تحليلات Metricool</h2></div>
            <p className="text-xs leading-6 text-[#CBD5E1]">صدّر بيانات المنشورات من Metricool بصيغة CSV ثم ارفع الملف هنا. يستورد MAYDAN الأعمدة الشائعة مثل المشاهدات والوصول والمشاركات والحفظ والتعليقات والإعجابات والمتابعين الجدد ووقت المشاهدة عندما تكون موجودة.</p>
            <input ref={csvInputRef} type="file" accept=".csv,text/csv" onChange={(e) => void handleCsvFile(e)} className="hidden" />
            <button type="button" disabled={importBusy} onClick={() => csvInputRef.current?.click()} className="inline-flex items-center gap-2 rounded-lg bg-[#D4AF37] px-4 py-3 text-xs font-black text-[#10151D] disabled:opacity-50"><FileUp className="h-4 w-4" />{importBusy ? 'جاري قراءة الملف…' : 'اختيار ملف CSV من Metricool'}</button>
            {importMessage && <p role="status" className="rounded-lg border border-white/10 bg-[#090F16] p-3 text-xs leading-6 text-[#CBD5E1]">{importMessage}</p>}
            {pendingImport.length > 0 && (
              <div className="space-y-3 rounded-lg border border-[#D4AF37]/20 bg-[#090F16] p-3">
                <div className="flex items-center justify-between gap-2"><b className="text-xs text-[#D4AF37]">معاينة قبل الحفظ</b><span className="text-[10px] text-[#94A3B8]">{pendingImport.length} ريلز</span></div>
                <div className="space-y-2">
                  {pendingImport.slice(0, 5).map((log) => (
                    <div key={log.id} className="flex items-center justify-between gap-3 text-[11px]">
                      <span className="min-w-0 truncate text-[#CBD5E1]">{log.title}</span>
                      <span className="shrink-0 font-mono-tabular text-[#D4AF37]" dir="ltr">{numberText(log.views)} views</span>
                    </div>
                  ))}
                  {pendingImport.length > 5 && <p className="text-[10px] text-[#64748B]">و {pendingImport.length - 5} ريلز أخرى…</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={importBusy} onClick={() => void confirmMetricoolImport()} className="rounded-lg bg-[#D4AF37] px-3 py-2 text-[11px] font-black text-[#10151D] disabled:opacity-50">{importBusy ? 'جاري الحفظ…' : 'تأكيد استيراد البيانات'}</button>
                  <button type="button" disabled={importBusy} onClick={() => { setPendingImport([]); setImportMessage('تم إلغاء المعاينة دون حفظ أي بيانات.'); }} className="rounded-lg border border-white/10 px-3 py-2 text-[11px] font-bold text-[#CBD5E1]">إلغاء</button>
                </div>
              </div>
            )}
            <p className="text-[10px] leading-5 text-[#64748B]">لا تُرسل بيانات حسابك إلى أي خدمة عند رفع CSV؛ تتم المعالجة داخل المتصفح ثم تحفظ السجلات محلياً في قاعدة MAYDAN بعد تأكيدك.</p>
          </section>
          <section className="rounded-xl border border-white/[0.08] bg-[#121821] p-5 space-y-3">
            <div className="flex items-center gap-2"><Clipboard className="h-5 w-5 text-[#D4AF37]" /><h2 className="text-base font-extrabold">مسار النشر عبر Metricool</h2></div>
            <ol className="space-y-2 text-xs leading-6 text-[#CBD5E1]">
              <li>1. أنشئ الريل في MAYDAN وأرسله إلى المخرج ثم صدّر الفيديو.</li>
              <li>2. راجع الوصف والغطاء والتوقيت في مركز النشر.</li>
              <li>3. وافق على العنصر في مركز الموافقات، ثم افتح Metricool لجدولة/نشر المحتوى يدوياً.</li>
              <li>4. بعد ظهور النتائج، صدّر CSV وأعد استيراده لتحديث ذاكرة الأداء.</li>
            </ol>
            <button type="button" onClick={() => window.open('https://app.metricool.com/', '_blank', 'noopener,noreferrer')} className="w-full rounded-lg border border-[#D4AF37]/30 px-3 py-2.5 text-xs font-bold text-[#D4AF37] hover:bg-[#D4AF37]/[0.06]">فتح Metricool</button>
            <p className="text-[10px] leading-5 text-[#64748B]">لا يوجد ربط API مباشر مفعّل داخل نسخة MAYDAN هذه ولا نشر تلقائي. هذا المسار لا يطلب كلمة مرور Metricool أو رمز وصول.</p>
            <div className="border-t border-white/[0.07] pt-3"><p className="text-[11px] text-[#94A3B8]">ملخص السجلات الحالية</p><p className="mt-1 text-lg font-black text-[#F4F5F7]">{account.totalReels} ريلز · {numberText(account.totalReach)} وصول</p></div>
          </section>
        </div>
      )}

      {actionError && section !== 'studio' && <p role="alert" className="rounded-lg border border-rose-400/20 bg-rose-400/[0.05] p-3 text-xs text-rose-200">{actionError}</p>}
    </div>
  );
};
