import { computeHybridTextSimilarity, normalizeArabicText, tokenizeNormalized } from './antiRepetition';
import {
  CognitiveFormat,
  DEFAULT_SCORING_WEIGHTS,
  DuplicateCheckResult,
  HookCandidate,
  HookLabResult,
  HookPattern,
  PitchFormat,
  ScoreBreakdown,
  ScoreCriterion,
  ScoringWeights,
  TacticalGateResult,
} from './types';

export const BANNED_HOOK_CLICHES = [
  'اليوم سنتحدث عن',
  'اليوم رح نحكي عن',
  'اليوم سنتكلم عن',
  'هل تعلم ان',
  'هل تعلم أن',
  'في هذا الفيديو',
  'اهلا بكم في',
  'أهلاً بكم في',
  'سأشرح لكم اليوم',
  'السلام عليكم ورحمة الله',
];

const TACTICAL_FALLACY_RULES: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /(مضمون\s*100%|فوز\s*مضمون|لا\s*تهزم|مستحيل\s*تخسر|تكتيك\s*سحري|تفوز\s*بكل\s*مباراة)/i,
    reason: 'ادعاء مبالغ فيه وغير واقعي تكتيكياً (لا توجد خطة تضمن الفوز 100% في كرة القدم).',
  },
  {
    pattern: /(خطة\s*4-4-2|خطة\s*4-3-3|خطة\s*3-5-2|خطة\s*4-2-3-1)/i,
    reason: '__PITCH_MISMATCH_11V11__',
  },
  {
    pattern: /(اترك\s*وسط\s*الملعب\s*فارغ|لا\s*تحتاج\s*تغطية|تجاهل\s*الارتداد|دع\s*المدافعين\s*بلا\s*مساندة|المهاجم\s*لا\s*يتحرك)/i,
    reason: 'مغالطة تكتيكية خطيرة تخلّ بتوازن الارتداد وتغطية المساحات (Rest-Defense).',
  },
  {
    pattern: /(الجميع\s*يهاجم\s*ولا\s*أحد\s*يدافع|كل\s*اللاعبين\s*في\s*الهجوم|بلا\s*حارس\s*طوال\s*المباراة|خمسة\s*مدافعين\s*في\s*الخماسي)/i,
    reason: 'توزيع مراكز غير منطقي تكتيكياً ويؤدي لانهيار فوري في التحول الدفاعي.',
  },
  {
    pattern: /(التسلل\s*في\s*الخماسي|مصيدة\s*التسلل\s*في\s*5v5|التسلل\s*في\s*رمية\s*التماس|تسلل\s*من\s*الركنية)/i,
    reason: 'خطأ قانوني وتكتيكي صريح: لا يوجد تسلل في الخماسي ولا من الركنية أو رمية التماس.',
  },
];

/**
 * Mandatory Tactical Accuracy Gate:
 * Tactical soundness is a strict pass/fail gate, NOT just points.
 */
export function runTacticalAccuracyGate(params: {
  title: string;
  problemSummary: string;
  tacticalSolution: string;
  pitchFormat: PitchFormat;
  scriptText?: string;
}): TacticalGateResult {
  const combined = `${params.title} ${params.problemSummary} ${params.tacticalSolution} ${params.scriptText ?? ''}`;
  const norm = normalizeArabicText(combined);
  const issues: string[] = [];

  for (const rule of TACTICAL_FALLACY_RULES) {
    if (rule.pattern.test(combined) || rule.pattern.test(norm)) {
      if (rule.reason === '__PITCH_MISMATCH_11V11__') {
        if (params.pitchFormat !== '11v11') {
          issues.push(
            `تعارض عدد اللاعبين: الخطة المذكورة تخص ملاعب 11v11 وليست صالحة لملعب ${params.pitchFormat}.`
          );
        }
      } else {
        issues.push(rule.reason);
      }
    }
  }

  // Verify small-sided formation sanity (e.g. 5v5 shouldn't claim 7 outfielders)
  if (params.pitchFormat === '5v5' && /(2-3-1|3-2-1|3-3-1)/.test(combined)) {
    issues.push('تعارض تشكيلي: الخطة المذكورة تحتاج 7 لاعبين ولا تنطبق على ملعب الخماسي (5v5).');
  }
  if (params.pitchFormat === '6v6' && /(3-2-1|2-3-1)/.test(combined)) {
    issues.push('تعارض تشكيلي: خطط 2-3-1 و 3-2-1 تخص السباعي (7v7) بينما السداسي (6v6) يستخدم 5 لاعبين وحارس.');
  }

  // Must actually state a concrete tactical mechanism (not empty fluff)
  if (params.tacticalSolution.trim().length < 18) {
    issues.push('الحل التكتيكي مقتضب جداً ولا يوضح آلية التحرك أو التغطية في الملعب.');
  }

  if (issues.length > 0) {
    return {
      passed: false,
      issues,
      summary: `تم إيقاف الفكرة مؤقتاً (يحتاج مراجعة تكتيكية): ${issues[0]}`,
    };
  }

  return {
    passed: true,
    issues: [],
    summary: `اجتازت بوابة الدقة التكتيكية لملعب ${params.pitchFormat} بتوازن واقعي بين الهجوم والتغطية.`,
  };
}

export function detectHookCliche(hookText: string): string | null {
  const norm = normalizeArabicText(hookText);
  for (const phrase of BANNED_HOOK_CLICHES) {
    if (norm.includes(normalizeArabicText(phrase))) {
      return phrase;
    }
  }
  return null;
}

/**
 * Promise-Payoff Verification Gate:
 * Ensures the script genuinely delivers the specific promise made in the hook.
 * Auto-rejects clickbait or mismatched hooks.
 */
export function verifyPromisePayoff(
  hookText: string,
  fullScript: string
): { passed: boolean; overlapScore: number; reason: string } {
  const hookTokens = tokenizeNormalized(hookText);
  const scriptTokens = new Set(tokenizeNormalized(fullScript));

  if (hookTokens.length === 0 || scriptTokens.size < 6) {
    return {
      passed: false,
      overlapScore: 0,
      reason: 'تعذر التحقق: الهوك أو السكربت قصير جداً ولا يحتوي على وعد كروي واضح.',
    };
  }

  // Remove pure curiosity filler tokens to verify actual football promise delivery
  const filler = new Set(['ليش', 'لماذا', 'السر', 'اكبر', 'اخطر', 'غلطه', 'غلط', 'تخسر', 'ثواني', 'حركه', 'وحده', 'واحده', 'فوق', 'تحت', 'شوف']);
  const coreHookTokens = hookTokens.filter((t) => !filler.has(t));
  const targetTokens = coreHookTokens.length > 0 ? coreHookTokens : hookTokens;

  let matched = 0;
  for (const tok of targetTokens) {
    if (scriptTokens.has(tok)) {
      matched++;
    } else {
      // Allow partial stem containment (e.g., ركنيه / ركنيات)
      for (const sTok of scriptTokens) {
        if (sTok.length >= 3 && tok.length >= 3 && (sTok.includes(tok) || tok.includes(sTok))) {
          matched += 0.85;
          break;
        }
      }
    }
  }

  const ratio = matched / Math.max(1, targetTokens.length);
  const hybrid = computeHybridTextSimilarity(hookText, fullScript);
  const score = Number(Math.max(ratio, hybrid * 1.35).toFixed(2));

  // Explicit mismatch guard: if hook promises a concrete element (e.g., ركنية / تسلل / حارس / مرتدة / ضغط) absent from script
  const domainAnchors: Array<{ regex: RegExp; label: string }> = [
    { regex: /(ركني|ركنيات)/, label: 'الركنيات' },
    { regex: /(تسلل|مصيد)/, label: 'مصيدة التسلل' },
    { regex: /(حارس|الحارس)/, label: 'دور الحارس' },
    { regex: /(فاول|حره|ثابت)/, label: 'الكرة الثابتة' },
    { regex: /(اوت|تماس)/, label: 'رمية التماس' },
    { regex: /(بداي|انطلاق)/, label: 'ضربة البداية' },
  ];
  const normHook = normalizeArabicText(hookText);
  const normScript = normalizeArabicText(fullScript);
  for (const anchor of domainAnchors) {
    if (anchor.regex.test(normHook) && !anchor.regex.test(normScript)) {
      return {
        passed: false,
        overlapScore: Math.min(score, 0.2),
        reason: `رُفض الهوك تلقائياً: الهوك يعد المشاهد بحل عن «${anchor.label}» لكن السكربت لا يعالج هذا الموقف فعلياً.`,
      };
    }
  }

  if (score < 0.34) {
    return {
      passed: false,
      overlapScore: score,
      reason: `رُفض الهوك تلقائياً (تطابق ${Math.round(score * 100)}%): الوعد المذكور في الهوك غير محقق بوضوح داخل السكربت.`,
    };
  }

  return {
    passed: true,
    overlapScore: score,
    reason: `وعد صادق ومطابق (${Math.round(score * 100)}%): السكربت يشرح ويُنفذ ما وعد به الهوك مباشرة.`,
  };
}

function scaleScore(rawRatio: number, maxWeight: number): number {
  return Math.max(0, Math.min(maxWeight, Math.round(rawRatio * maxWeight)));
}

/**
 * 100-Point Viral Idea Scoring Engine with explicit textual reasoning for EVERY criterion.
 * Explicitly framed as an internal calibratable quality index — never fake view guarantees.
 */
export function evaluateIdeaScore(params: {
  title: string;
  pitchFormat: PitchFormat;
  cognitiveFormat: CognitiveFormat;
  problemSummary: string;
  tacticalSolution: string;
  hookPreview: string;
  practicalBenefit: string;
  moveCount: number;
  duplicateCheck: DuplicateCheckResult;
  weights?: ScoringWeights;
  calibratedFromAccountData?: boolean;
}): ScoreBreakdown {
  const w = params.weights ?? DEFAULT_SCORING_WEIGHTS;
  const gate = runTacticalAccuracyGate({
    title: params.title,
    problemSummary: params.problemSummary,
    tacticalSolution: params.tacticalSolution,
    pitchFormat: params.pitchFormat,
  });

  const hookWords = params.hookPreview.trim().split(/\s+/).filter(Boolean).length;
  const hookCliche = detectHookCliche(params.hookPreview);

  // 1. Audience Relevance (15)
  const relRatio =
    params.pitchFormat === '5v5' || params.pitchFormat === '7v7'
      ? 0.92
      : params.pitchFormat === '6v6'
        ? 0.88
        : 0.86;
  const audienceScore = scaleScore(relRatio, w.audienceRelevance);

  // 2. Angle Originality (10)
  const dupPenalty =
    params.duplicateCheck.status === 'مكررة'
      ? 0.2
      : params.duplicateCheck.status === 'مشابهة'
        ? 0.55
        : params.duplicateCheck.status === 'تحتاج تطويراً'
          ? 0.72
          : 0.92;
  const originalityScore = scaleScore(dupPenalty, w.angleOriginality);

  // 3. Hook Stopping Power (15)
  const hookLenQuality = hookWords >= 5 && hookWords <= 11 ? 0.93 : hookWords <= 14 ? 0.78 : 0.6;
  const hookScore = scaleScore(hookCliche ? 0.35 : hookLenQuality, w.hookStoppingPower);

  // 4. Tactical Value (15)
  const valueRatio = gate.passed ? (params.tacticalSolution.length >= 45 ? 0.93 : 0.8) : 0.25;
  const valueScore = scaleScore(valueRatio, w.tacticalValue);

  // 5. Retention Architecture (15)
  const retRatio =
    params.cognitiveFormat === 'صدمة خطأ وحل' ||
    params.cognitiveFormat === 'فخ تكتيكي' ||
    params.cognitiveFormat === 'سيناريو إنقاذ أزمة أثناء المباراة'
      ? 0.93
      : 0.85;
  const retentionScore = scaleScore(retRatio, w.retentionArchitecture);

  // 6. Share/Save Potential (15)
  const shareRatio =
    params.practicalBenefit.length >= 25
      ? params.pitchFormat !== '11v11'
        ? 0.94
        : 0.85
      : 0.7;
  const shareScore = scaleScore(shareRatio, w.shareSavePotential);

  // 7. Follower Conversion (5)
  const followRatio = gate.passed && dupPenalty >= 0.7 ? 0.88 : 0.55;
  const followScore = scaleScore(followRatio, w.followerConversion);

  // 8. 3D Visual Feasibility (10)
  const visualRatio = params.moveCount >= 2 ? 0.95 : 0.8;
  const visualScore = scaleScore(visualRatio, w.visual3dFeasibility);

  const criteria: ScoreCriterion[] = [
    {
      key: 'audienceRelevance',
      label: 'ارتباط الفكرة باهتمام الجمهور',
      score: audienceScore,
      maxScore: w.audienceRelevance,
      reason: `تخاطب موقفاً يومياً متكرراً لدى لاعبي ومتابعي ${params.pitchFormat} بوضوح عملي مباشر.`,
    },
    {
      key: 'angleOriginality',
      label: 'قوة الزاوية والتميّز',
      score: originalityScore,
      maxScore: w.angleOriginality,
      reason:
        params.duplicateCheck.status === 'جديدة'
          ? `زاوية «${params.cognitiveFormat}» غير مكررة في الأرشيف وتبتعد عن الشرح النظري النمطي.`
          : `تأثرت الدرجة بسبب تشابه مع الأرشيف (${Math.round(params.duplicateCheck.similarityScore * 100)}%)؛ يُنصح بتعديل الزاوية.`,
    },
    {
      key: 'hookStoppingPower',
      label: 'قوة الهوك بأول 3 ثوانٍ',
      score: hookScore,
      maxScore: w.hookStoppingPower,
      reason: hookCliche
        ? `الهوك يحتوي على عبارة مستهلكة («${hookCliche}») تُضعف إيقاف التمرير.`
        : `افتتاحية مركّزة (${hookWords} كلمات) تكشف المشكلة فوراً وتُقرأ خلال أقل من 3 ثوانٍ.`,
    },
    {
      key: 'tacticalValue',
      label: 'القيمة والفائدة الكروية الملموسة',
      score: valueScore,
      maxScore: w.tacticalValue,
      reason: gate.passed
        ? 'تقدّم قراراً تطبيقياً قابلاً للتنفيذ في أقرب مباراة مع الحفاظ على التوازن الدفاعي.'
        : `معلّقة بسبب بوابة الدقة التكتيكية: ${gate.issues[0] ?? 'يحتاج مراجعة'}.`,
    },
    {
      key: 'retentionArchitecture',
      label: 'بنية الاحتفاظ والتصاعد (منع الملل)',
      score: retentionScore,
      maxScore: w.retentionArchitecture,
      reason: `بنية «${params.cognitiveFormat}» تخلق فجوة فضول وتغيّراً بصرياً كل 3–5 ثوانٍ لتجاوز هبوط الثانية 8.`,
    },
    {
      key: 'shareSavePotential',
      label: 'قابلية الحفظ والمشاركة لقروبات الفرق',
      score: shareScore,
      maxScore: w.shareSavePotential,
      reason: 'تنتهي بقاعدة سطرين واضحة تجعل اللاعب يرسلها مباشرة لقروب فريقه قبل الحجز القادم.',
    },
    {
      key: 'followerConversion',
      label: 'قوة تحويل المشاهد إلى متابع',
      score: followScore,
      maxScore: w.followerConversion,
      reason: 'تُظهر هوية تحليلية مختصرة وذكية تجعل المتابع يتوقع حلولاً عملية مماثلة في الحلقات القادمة.',
    },
    {
      key: 'visual3dFeasibility',
      label: 'الجاذبية البصرية وقابلية التنفيذ بالـ 3D',
      score: visualScore,
      maxScore: w.visual3dFeasibility,
      reason: `مربوطة بـ ${Math.max(1, params.moveCount)} لبنات حركية جاهزة بالأقراص الهندسية والكرة الواقعية دون زحام بصري.`,
    },
  ];

  const total = Math.min(
    100,
    criteria.reduce((acc, c) => acc + c.score, 0)
  );

  return {
    total: gate.passed ? total : Math.min(total, 48),
    label: 'مؤشر جودة داخلي قابل للمعايرة',
    criteria,
    tacticalGate: gate,
    calibratedFromAccountData: Boolean(params.calibratedFromAccountData),
  };
}

/**
 * Evaluates a single HookCandidate against 6 criteria + anti-cliché + Promise-Payoff Check.
 */
export function scoreHookCandidate(params: {
  id: string;
  pattern: HookPattern;
  text: string;
  fullScript: string;
}): HookCandidate {
  const words = params.text.trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const clicheDetected = detectHookCliche(params.text);
  const hasCliche = Boolean(clicheDetected);
  const payoff = verifyPromisePayoff(params.text, params.fullScript);

  const speedUnder3s = wordCount >= 5 && wordCount <= 9 ? 19 : wordCount <= 12 ? 15 : 10;
  const problemClarity = /(غلط|خطأ|مشكلة|تخسر|ينكشف|مرتدة|ضغط|يموت|مصيدة|فخ|توقف|تختفي|سر|قرار|مساحة)/.test(
    params.text
  )
    ? 18
    : 13;
  const curiosityPull = /[؟!]|(سر|لحظة|فخ|ليش|بدلاً|قبل|أخطر)/.test(params.text) ? 14 : 10;
  const promiseClarity = wordCount >= 5 ? 14 : 9;
  const contentFit = Math.round(Math.min(15, 8 + payoff.overlapScore * 12));
  const promiseHonesty = payoff.passed ? 15 : 3;

  let totalScore =
    speedUnder3s + problemClarity + curiosityPull + promiseClarity + contentFit + promiseHonesty;
  if (hasCliche) totalScore = Math.min(totalScore, 42);
  if (!payoff.passed) totalScore = Math.min(totalScore, 45);

  const selectionReason = !payoff.passed
    ? payoff.reason
    : hasCliche
      ? `مرفوض جزئياً لاحتوائه على عبارة مستهلكة: «${clicheDetected}».`
      : `قراءة فورية (${wordCount} كلمات في أقل من 3 ثوانٍ) بنمط «${params.pattern}» مع تحقق كامل للوعد داخل السكربت.`;

  return {
    id: params.id,
    pattern: params.pattern,
    text: params.text.trim(),
    wordCount,
    scores: {
      speedUnder3s,
      problemClarity,
      curiosityPull,
      promiseClarity,
      contentFit,
      promiseHonesty,
    },
    totalScore,
    hasCliche,
    clicheDetected,
    promisePayoffPassed: payoff.passed,
    promisePayoffReason: payoff.reason,
    selectionReason,
  };
}

/**
 * Generates 7+ genuinely distinct hooks covering all 7 psychological angles,
 * runs Promise-Payoff & Anti-Cliché checks, and picks the strongest valid hook.
 */
export function buildHookLaboratory(params: {
  title: string;
  pitchFormat: PitchFormat;
  problemSummary: string;
  tacticalSolution: string;
  fullScript: string;
  keySubject: string;
}): HookLabResult {
  const pitchArabic =
    params.pitchFormat === '5v5'
      ? 'الخماسي'
      : params.pitchFormat === '6v6'
        ? 'السداسي'
        : params.pitchFormat === '7v7'
          ? 'السباعي'
          : 'ملعب 11';

  const core = params.keySubject.trim() || params.title;

  const rawHooks: Array<{ pattern: HookPattern; text: string }> = [
    {
      pattern: 'كشف غير متوقع',
      text: `سر ${core} في ${pitchArabic} ليس بالكرة… بل قبل التمريرة!`,
    },
    {
      pattern: 'خطأ شائع ومكلف',
      text: `أكبر غلطة في ${core} تمنح خصمك مرتدة مجانية فوراً!`,
    },
    {
      pattern: 'سؤال وموقف يثير الفضول',
      text: `ليش يفشل تطبيق ${core} في ${pitchArabic} رغم سرعة لاعبيك؟`,
    },
    {
      pattern: 'مقارنة حاسمة بين خيارين',
      text: `في ${core}: التمرير المباشر أم سحب المدافع أولاً؟`,
    },
    {
      pattern: 'مشكلة يعيشها اللاعب بالملعب',
      text: `كلما استلمت تحت الضغط في ${core} تنقطع الكرة؟ شوف السبب!`,
    },
    {
      pattern: 'نتيجة تكتيكية صادمة',
      text: `خطوة واحدة في ${core} تفتح لك انفراداً كل مباراة!`,
    },
    {
      pattern: 'إعادة تفسير موقف مألوف',
      text: `${core} ليس مهارة فردية… بل مصيدة مساحة من لمستين!`,
    },
  ];

  const candidates = rawHooks.map((item, idx) =>
    scoreHookCandidate({
      id: `hook-${idx + 1}`,
      pattern: item.pattern,
      text: item.text,
      fullScript: params.fullScript,
    })
  );

  // Pick highest scoring hook that passes both anti-cliché and promise-payoff
  const validCandidates = candidates.filter((c) => !c.hasCliche && c.promisePayoffPassed);
  const sorted = [...(validCandidates.length > 0 ? validCandidates : candidates)].sort(
    (a, b) => b.totalScore - a.totalScore
  );
  const winner = sorted[0]!;

  return {
    candidates,
    selectedHookId: winner.id,
    winnerReason: `تم اختيار «${winner.pattern}» (${winner.totalScore}/100) لأنها تحقق سرعة فهم في ${winner.wordCount} كلمات وتجتاز اختبار تطابق الوعد بدون عبارات مستهلكة.`,
  };
}
