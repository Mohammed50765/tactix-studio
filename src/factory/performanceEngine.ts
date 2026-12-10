import {
  AccountBenchmarks,
  CognitiveFormat,
  DEFAULT_SCORING_WEIGHTS,
  HookPattern,
  PILLAR_LABELS,
  PillarId,
  PerformanceLog,
  ScoringWeights,
} from './types';

function safeDiv(num: number, den: number): number {
  return den > 0 ? num / den : 0;
}

/**
 * Computes a relative Performance Index for a single reel strictly compared
 * to the account's own average (1.00 = exact account average, 1.45 = +45% above account average).
 */
export function computeReelPerformanceIndex(
  log: PerformanceLog,
  accountAvg: {
    avgViews: number;
    avgWatchRatioPct: number;
    avgShareRatePct: number;
    avgSaveRatePct: number;
  }
): number {
  const reachBase = Math.max(1, log.reach || log.views);
  const watchRatioPct = safeDiv(log.avgWatchTimeSec, Math.max(1, log.durationSec)) * 100;
  const shareRatePct = safeDiv(log.shares, reachBase) * 100;
  const saveRatePct = safeDiv(log.saves, reachBase) * 100;

  const viewsRel = safeDiv(log.views, Math.max(1, accountAvg.avgViews));
  const watchRel = safeDiv(watchRatioPct, Math.max(1, accountAvg.avgWatchRatioPct));
  const shareRel = safeDiv(shareRatePct, Math.max(0.1, accountAvg.avgShareRatePct));
  const saveRel = safeDiv(saveRatePct, Math.max(0.1, accountAvg.avgSaveRatePct));

  return Number((viewsRel * 0.25 + watchRel * 0.30 + shareRel * 0.25 + saveRel * 0.20).toFixed(2));
}

/**
 * Performance Memory & Feedback Loop Engine:
 * Strictly compares reels against the account's own historical average (NEVER fabricated global numbers).
 * Automatically extracts winning pillars, hook patterns, optimal duration, top share/save formats,
 * saturated topics, and recalibrates Scoring Engine weights summing strictly to 100.
 */
export function analyzeAccountPerformance(logs: readonly PerformanceLog[]): AccountBenchmarks {
  if (logs.length === 0) {
    return {
      totalLogs: 0,
      avgViews: 0,
      avgReach: 0,
      avgWatchTimeSec: 0,
      avgWatchRatioPct: 0,
      avgSkipRatePct: null,
      avgShareRatePct: 0,
      avgSaveRatePct: 0,
      avgFollowRatePct: 0,
      bestPillars: [],
      bestHookPatterns: [],
      bestCognitiveFormats: [],
      optimalDurationRange: null,
      saturatedTopics: [],
      recommendedWeights: { ...DEFAULT_SCORING_WEIGHTS },
      winningPrincipleSummary:
        'سجّل إحصائيات أول ريل منشور لبدء حساب متوسط حسابك الحقيقي ومعايرة أوزان التقييم تلقائياً.',
    };
  }

  const totalLogs = logs.length;
  const avgViews = logs.reduce((s, l) => s + l.views, 0) / totalLogs;
  const avgReach = logs.reduce((s, l) => s + Math.max(l.reach, l.views), 0) / totalLogs;
  const avgWatchTimeSec = logs.reduce((s, l) => s + l.avgWatchTimeSec, 0) / totalLogs;
  const avgWatchRatioPct =
    (logs.reduce((s, l) => s + safeDiv(l.avgWatchTimeSec, Math.max(1, l.durationSec)), 0) /
      totalLogs) *
    100;

  const skipEntries = logs.filter((l) => typeof l.skipRatePct === 'number' && Number.isFinite(l.skipRatePct));
  const avgSkipRatePct =
    skipEntries.length > 0
      ? Number((skipEntries.reduce((s, l) => s + (l.skipRatePct ?? 0), 0) / skipEntries.length).toFixed(1))
      : null;

  const avgShareRatePct =
    (logs.reduce((s, l) => s + safeDiv(l.shares, Math.max(1, l.reach || l.views)), 0) / totalLogs) *
    100;
  const avgSaveRatePct =
    (logs.reduce((s, l) => s + safeDiv(l.saves, Math.max(1, l.reach || l.views)), 0) / totalLogs) *
    100;
  const avgFollowRatePct =
    (logs.reduce((s, l) => s + safeDiv(l.newFollows, Math.max(1, l.reach || l.views)), 0) / totalLogs) *
    100;

  const avgBase = { avgViews, avgWatchRatioPct, avgShareRatePct, avgSaveRatePct };

  // Group by Pillar
  const pillarAgg = new Map<PillarId, { sumIdx: number; count: number }>();
  const hookAgg = new Map<HookPattern, { sumIdx: number; count: number }>();
  const formatAgg = new Map<CognitiveFormat, { sumShareSave: number; count: number }>();
  const durationBuckets: Array<{ minSec: number; maxSec: number; sumIdx: number; count: number }> = [
    { minSec: 15, maxSec: 25, sumIdx: 0, count: 0 },
    { minSec: 26, maxSec: 34, sumIdx: 0, count: 0 },
    { minSec: 35, maxSec: 45, sumIdx: 0, count: 0 },
    { minSec: 46, maxSec: 90, sumIdx: 0, count: 0 },
  ];

  for (const log of logs) {
    const idx = computeReelPerformanceIndex(log, avgBase);
    const pCur = pillarAgg.get(log.pillar) ?? { sumIdx: 0, count: 0 };
    pillarAgg.set(log.pillar, { sumIdx: pCur.sumIdx + idx, count: pCur.count + 1 });

    const hCur = hookAgg.get(log.hookPattern) ?? { sumIdx: 0, count: 0 };
    hookAgg.set(log.hookPattern, { sumIdx: hCur.sumIdx + idx, count: hCur.count + 1 });

    const baseReach = Math.max(1, log.reach || log.views);
    const ssRate = ((log.shares + log.saves) / baseReach) * 100;
    const fCur = formatAgg.get(log.cognitiveFormat) ?? { sumShareSave: 0, count: 0 };
    formatAgg.set(log.cognitiveFormat, {
      sumShareSave: fCur.sumShareSave + ssRate,
      count: fCur.count + 1,
    });

    const bucket =
      durationBuckets.find((b) => log.durationSec >= b.minSec && log.durationSec <= b.maxSec) ??
      durationBuckets[1]!;
    bucket.sumIdx += idx;
    bucket.count += 1;
  }

  const bestPillars = Array.from(pillarAgg.entries())
    .map(([pillar, d]) => ({
      pillar,
      avgPerformanceIndex: Number((d.sumIdx / d.count).toFixed(2)),
      count: d.count,
    }))
    .sort((a, b) => b.avgPerformanceIndex - a.avgPerformanceIndex);

  const bestHookPatterns = Array.from(hookAgg.entries())
    .map(([pattern, d]) => ({
      pattern,
      avgPerformanceIndex: Number((d.sumIdx / d.count).toFixed(2)),
      count: d.count,
    }))
    .sort((a, b) => b.avgPerformanceIndex - a.avgPerformanceIndex);

  const bestCognitiveFormats = Array.from(formatAgg.entries())
    .map(([format, d]) => ({
      format,
      avgShareSaveRate: Number((d.sumShareSave / d.count).toFixed(2)),
      count: d.count,
    }))
    .sort((a, b) => b.avgShareSaveRate - a.avgShareSaveRate);

  const populatedBuckets = durationBuckets
    .filter((b) => b.count > 0)
    .map((b) => ({
      minSec: b.minSec,
      maxSec: b.maxSec,
      avgIndex: Number((b.sumIdx / b.count).toFixed(2)),
    }))
    .sort((a, b) => b.avgIndex - a.avgIndex);

  const optimalDurationRange = populatedBuckets[0] ?? null;

  // Saturated topics: pillars posted frequently (>= 2 times) performing notably below account average (< 0.88)
  const saturatedTopics = bestPillars
    .filter((p) => p.count >= 2 && p.avgPerformanceIndex < 0.88)
    .map((p) => ({
      pillar: p.pillar,
      count: p.count,
      avgIndex: p.avgPerformanceIndex,
      reason: `تكرر ${p.count} مرات بمتوسط أداء ${Math.round(p.avgPerformanceIndex * 100)}% من متوسط حسابك؛ يُنصح بتبديل الزاوية أو إراحته مؤقتاً.`,
    }));

  // Dynamic Scoring Weight Recalibration based on real account bottlenecks (strictly sums to 100)
  const w: ScoringWeights = { ...DEFAULT_SCORING_WEIGHTS };
  if (avgSkipRatePct !== null && avgSkipRatePct > 45) {
    // High skip rate -> prioritize Hook Stopping Power (+3) from Follower Conversion (-1) & Visual (-2)
    w.hookStoppingPower += 3;
    w.followerConversion = Math.max(3, w.followerConversion - 1);
    w.visual3dFeasibility = Math.max(7, w.visual3dFeasibility - 2);
  } else if (avgShareRatePct + avgSaveRatePct > 3.5) {
    // Strong share/save account -> lean further into Share/Save (+2) and Retention (+1)
    w.shareSavePotential += 2;
    w.retentionArchitecture += 1;
    w.angleOriginality = Math.max(8, w.angleOriginality - 2);
    w.followerConversion = Math.max(4, w.followerConversion - 1);
  } else if (avgWatchRatioPct < 55) {
    // Watch time bottleneck -> strengthen Retention (+3)
    w.retentionArchitecture += 3;
    w.visual3dFeasibility = Math.max(8, w.visual3dFeasibility - 2);
    w.followerConversion = Math.max(4, w.followerConversion - 1);
  }

  // Normalize strictly to 100
  const weightSum = Object.values(w).reduce((a, b) => a + b, 0);
  if (weightSum !== 100) {
    w.tacticalValue += 100 - weightSum;
  }

  const topPillar = bestPillars[0];
  const topHook = bestHookPatterns[0];
  const topFormat = bestCognitiveFormats[0];
  const winningPrincipleSummary = topPillar
    ? `أقوى محور في حسابك حالياً هو «${PILLAR_LABELS[topPillar.pillar]}» (${Math.round(topPillar.avgPerformanceIndex * 100)}% من متوسطك)، مع نمط الهوك «${topHook?.pattern ?? 'كشف غير متوقع'}» وصيغة «${topFormat?.format ?? 'صدمة خطأ وحل'}»${optimalDurationRange ? ` ضمن مدة ${optimalDurationRange.minSec}–${optimalDurationRange.maxSec} ثانية` : ''}.`
    : 'استمر بتسجيل الريلز المنشورة لاستخراج مبدأ النجاح بدقة.';

  return {
    totalLogs,
    avgViews: Math.round(avgViews),
    avgReach: Math.round(avgReach),
    avgWatchTimeSec: Number(avgWatchTimeSec.toFixed(1)),
    avgWatchRatioPct: Number(avgWatchRatioPct.toFixed(1)),
    avgSkipRatePct,
    avgShareRatePct: Number(avgShareRatePct.toFixed(2)),
    avgSaveRatePct: Number(avgSaveRatePct.toFixed(2)),
    avgFollowRatePct: Number(avgFollowRatePct.toFixed(2)),
    bestPillars,
    bestHookPatterns,
    bestCognitiveFormats,
    optimalDurationRange,
    saturatedTopics,
    recommendedWeights: w,
    winningPrincipleSummary,
  };
}
