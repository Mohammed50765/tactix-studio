import type { CognitiveFormat, HookPattern, PerformanceLog, PitchFormat, PillarId } from './types';

export type GrowthWorkflowStatus = 'draft' | 'approved' | 'scheduled' | 'published' | 'production';

export interface GrowthQueueItem {
  id: string;
  title: string;
  hook: string;
  script: string;
  caption: string;
  pillar: PillarId;
  pitchFormat: PitchFormat;
  hookPattern: HookPattern;
  cognitiveFormat: CognitiveFormat;
  durationSec: number;
  status: GrowthWorkflowStatus;
  scheduledAt: string;
  createdAt: number;
  updatedAt: number;
  source: 'ai' | 'manual';
  rationale: string;
}

export interface GrowthProductionInput {
  title: string;
  hook: string;
  script: string;
  pillar: PillarId;
  pitchFormat: PitchFormat;
  hookPattern: HookPattern;
  cognitiveFormat: CognitiveFormat;
  problemSummary: string;
  tacticalSolution: string;
}

export interface GrowthAccountSummary {
  totalReels: number;
  totalViews: number;
  totalReach: number;
  totalShares: number;
  totalSaves: number;
  totalFollows: number;
  shareRate: number;
  saveRate: number;
  followRate: number;
}

export function summarizeGrowthAccount(logs: readonly PerformanceLog[]): GrowthAccountSummary {
  const totals = logs.reduce(
    (sum, log) => ({
      views: sum.views + safeNumber(log.views),
      reach: sum.reach + safeNumber(log.reach || log.views),
      shares: sum.shares + safeNumber(log.shares),
      saves: sum.saves + safeNumber(log.saves),
      follows: sum.follows + safeNumber(log.newFollows),
    }),
    { views: 0, reach: 0, shares: 0, saves: 0, follows: 0 }
  );
  const base = Math.max(1, totals.reach);
  return {
    totalReels: logs.length,
    totalViews: totals.views,
    totalReach: totals.reach,
    totalShares: totals.shares,
    totalSaves: totals.saves,
    totalFollows: totals.follows,
    shareRate: Number(((totals.shares / base) * 100).toFixed(2)),
    saveRate: Number(((totals.saves / base) * 100).toFixed(2)),
    followRate: Number(((totals.follows / base) * 100).toFixed(2)),
  };
}

function safeNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function normalizeHeader(value: string): string {
  return value
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\s_\-./()%:]+/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي');
}

function parseRows(input: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]!;
    if (char === '"') {
      if (quoted && source[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === delimiter && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if (char === '\n' && !quoted) {
      row.push(cell.trim());
      if (row.some((part) => part.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  row.push(cell.trim());
  if (row.some((part) => part.length > 0)) rows.push(row);
  return rows;
}

function numberFromCell(value: string | undefined): number {
  if (!value) return 0;
  const western = value
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[%\s]/g, '')
    .replace(/,(?=\d{3}(?:\D|$))/g, '')
    .replace(/\.(?=\d{3}(?:\D|$))/g, '')
    .replace(/٫/g, '.')
    .replace(/٬/g, '');
  const match = western.match(/-?\d+(?:\.\d+)?/);
  const number = match ? Number(match[0]) : 0;
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function secondsFromCell(value: string | undefined): number {
  if (!value) return 0;
  const time = value.trim().match(/^(?:(\\d{1,2}):)?(\\d{1,2}):(\\d{2})(?:\\.(\\d+))?$/);
  if (!time) return numberFromCell(value);
  const hours = Number(time[1] ?? 0);
  const minutes = Number(time[2] ?? 0);
  const seconds = Number(time[3] ?? 0);
  const fraction = Number(time[4] ? '0.' + time[4] : 0);
  return hours * 3600 + minutes * 60 + seconds + fraction;
}

function cellFor(
  row: string[],
  indexes: Map<string, number>,
  aliases: readonly string[]
): string {
  for (const alias of aliases) {
    const index = indexes.get(normalizeHeader(alias));
    if (index !== undefined) return row[index] ?? '';
  }
  return '';
}

function normalizePublishedDate(value: string): string {
  if (!value.trim()) return new Date().toISOString().slice(0, 10);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString().slice(0, 10) : parsed.toISOString().slice(0, 10);
}

/**
 * Imports common Metricool CSV export columns. Unknown taxonomic fields are
 * deliberately marked with neutral defaults and must be reviewed by the user.
 */
export function parseMetricoolCsv(input: string): PerformanceLog[] {
  const firstLine = input.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0] ?? '';
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows = parseRows(input, delimiter);
  if (rows.length < 2) return [];

  const headers = rows[0]!.map(normalizeHeader);
  const indexes = new Map(headers.map((header, index) => [header, index]));
  const imported: PerformanceLog[] = [];

  rows.slice(1).forEach((row, rowIndex) => {
    const title = cellFor(row, indexes, [
      'title', 'post title', 'post name', 'media', 'media title', 'caption', 'reel', 'video',
      'العنوان', 'اسم المنشور', 'المنشور', 'المحتوى',
    ]);
    const views = numberFromCell(cellFor(row, indexes, [
      'views', 'video views', 'reel views', 'reel plays', 'plays', 'visualizations',
      'المشاهدات', 'مشاهدات الفيديو', 'التشغيل',
    ]));
    if (views <= 0) return;

    const reportedReach = numberFromCell(cellFor(row, indexes, [
      'reach', 'accounts reached', 'unique reach', 'الوصول', 'الحسابات التي تم الوصول اليها',
    ]));
    const reach = reportedReach || views;
    const duration = secondsFromCell(cellFor(row, indexes, [
      'duration', 'duration sec', 'video duration', 'length sec', 'مدة الفيديو', 'المدة بالثواني',
    ])) || 30;
    const watchTime = secondsFromCell(cellFor(row, indexes, [
      'avg watch time', 'average watch time', 'watch time average', 'average watch duration',
      'متوسط وقت المشاهدة', 'متوسط مدة المشاهدة',
    ]));
    const skipRaw = cellFor(row, indexes, ['skip rate', 'skip rate pct', 'skip rate %', 'نسبة التخطي']);
    const skip = skipRaw ? numberFromCell(skipRaw) : 0;
    const date = cellFor(row, indexes, [
      'date', 'published at', 'publish date', 'published date', 'publication date',
      'التاريخ', 'تاريخ النشر',
    ]);
    const suffix = Date.now().toString(36) + '-' + rowIndex.toString(36);

    imported.push({
      id: 'metricool-' + suffix,
      ideaId: null,
      title: title.trim() || 'ريل مستورد من Metricool #' + (imported.length + 1),
      pitchFormat: '7v7',
      pillar: 'off_ball',
      hookPattern: 'كشف غير متوقع',
      cognitiveFormat: 'محتوى تحليلي',
      durationSec: Math.max(1, duration),
      views,
      reach,
      avgWatchTimeSec: watchTime,
      skipRatePct: skipRaw ? Math.min(100, skip) : null,
      retentionCurveNote: 'مستورد من CSV عبر MAYDAN Growth OS. راجع تصنيف الملعب والمحور والهوك؛ القيم الافتراضية ليست مستنتجة من Metricool.' + (reportedReach ? '' : ' لم يتوفر الوصول في الملف؛ استُخدمت المشاهدات كبديل مؤقت، فصحّح الوصول قبل اعتماد معدلاته.'),
      shares: numberFromCell(cellFor(row, indexes, ['shares', 'share', 'مشاركات', 'المشاركات'])),
      saves: numberFromCell(cellFor(row, indexes, ['saves', 'saved', 'saves count', 'حفظ', 'عمليات الحفظ'])),
      comments: numberFromCell(cellFor(row, indexes, ['comments', 'comment', 'التعليقات'])),
      likes: numberFromCell(cellFor(row, indexes, ['likes', 'like', 'الإعجابات', 'اعجابات'])),
      newFollows: numberFromCell(cellFor(row, indexes, [
        'new followers', 'followers gained', 'follows', 'متابعون جدد', 'متابعين جدد',
      ])),
      publishedAt: normalizePublishedDate(date),
      createdAt: Date.now() + rowIndex,
    });
  });
  return imported;
}
