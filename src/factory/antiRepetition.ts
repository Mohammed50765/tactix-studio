import { DuplicateCheckResult, DuplicateStatus, IdeaFingerprint, IdeaRecord } from './types';

const ARABIC_STOP_WORDS = new Set([
  'في',
  'من',
  'على',
  'الى',
  'عن',
  'مع',
  'هذا',
  'هذه',
  'التي',
  'الذي',
  'اللي',
  'ما',
  'لا',
  'لم',
  'لن',
  'ان',
  'أن',
  'إن',
  'كان',
  'تكون',
  'يكون',
  'هو',
  'هي',
  'هم',
  'انت',
  'كل',
  'بين',
  'عند',
  'كيف',
  'لماذا',
  'ليش',
  'متى',
  'اذا',
  'لو',
  'بس',
  'فقط',
  'عشان',
  'حتى',
  'قبل',
  'بعد',
  'ضد',
  'او',
  'أو',
  'و',
  'ف',
  'ب',
  'ل',
  'ك',
  'فريقك',
  'الملعب',
  'مباراة',
  'كرة',
  'القدم',
]);

/**
 * Normalizes Arabic text for root-aware offline duplicate detection:
 * strips tashkeel, tatweel, punctuation, unifies Alef/Ya/Taa Marbuta,
 * and trims common Arabic prefixes/suffixes.
 */
export function normalizeArabicText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // diacritics & tatweel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\u0600-\u06FFa-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stemArabicToken(token: string): string {
  let t = token.trim();
  if (t.length <= 2) return t;
  // Remove leading conjunctions + definite article
  t = t.replace(/^(وال|بال|كال|فال|لل|ال)/, '');
  if (t.length > 4 && /^[وبفكل]/.test(t)) {
    t = t.slice(1);
  }
  // Remove common plural/pronoun suffixes conservatively
  if (t.length > 4) {
    t = t.replace(/(ون|ين|ات|هم|كم|ها|نا)$/, '');
  }
  if (t.length > 3 && /[هي]$/.test(t)) {
    t = t.slice(0, -1);
  }
  return t;
}

export function tokenizeNormalized(input: string): string[] {
  const norm = normalizeArabicText(input);
  if (!norm) return [];
  return norm
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length > 1 && !ARABIC_STOP_WORDS.has(w))
    .map(stemArabicToken)
    .filter((w) => w.length > 1 && !ARABIC_STOP_WORDS.has(w));
}

function buildCharTrigrams(input: string): Set<string> {
  const clean = normalizeArabicText(input).replace(/\s+/g, ' ');
  const out = new Set<string>();
  if (clean.length < 3) {
    if (clean) out.add(clean);
    return out;
  }
  for (let i = 0; i <= clean.length - 3; i++) {
    out.add(clean.slice(i, i + 3));
  }
  return out;
}

function jaccardSet(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let inter = 0;
  for (const item of a) {
    if (b.has(item)) inter++;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

/**
 * Offline TF-IDF + Stemmed Token Overlap + Char 3-Gram Hybrid Similarity (0..1)
 * Detects two Arabic phrases with different wording that express the same football concept.
 */
export function computeHybridTextSimilarity(
  textA: string,
  textB: string,
  idfMap?: Map<string, number>
): number {
  const tokA = tokenizeNormalized(textA);
  const tokB = tokenizeNormalized(textB);
  if (tokA.length === 0 || tokB.length === 0) return 0;

  // 1. TF-IDF weighted cosine similarity
  const freqA = new Map<string, number>();
  const freqB = new Map<string, number>();
  for (const t of tokA) freqA.set(t, (freqA.get(t) ?? 0) + 1);
  for (const t of tokB) freqB.set(t, (freqB.get(t) ?? 0) + 1);

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [term, count] of freqA) {
    const w = count * (idfMap?.get(term) ?? 1.2);
    normA += w * w;
    const bCount = freqB.get(term);
    if (bCount) {
      const wb = bCount * (idfMap?.get(term) ?? 1.2);
      dot += w * wb;
    }
  }
  for (const [term, count] of freqB) {
    const w = count * (idfMap?.get(term) ?? 1.2);
    normB += w * w;
  }
  const cosine = normA > 0 && normB > 0 ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;

  // 2. Overlap coefficient (handles short vs detailed phrasing)
  const setA = new Set(tokA);
  const setB = new Set(tokB);
  let shared = 0;
  for (const t of setA) if (setB.has(t)) shared++;
  const overlap = shared / Math.max(1, Math.min(setA.size, setB.size));

  // 3. Character 3-gram Jaccard (handles morphological variants & typos)
  const triSim = jaccardSet(buildCharTrigrams(textA), buildCharTrigrams(textB));

  return Math.min(1, cosine * 0.52 + overlap * 0.28 + triSim * 0.20);
}

export function buildCorpusIdf(existingIdeas: readonly IdeaRecord[]): Map<string, number> {
  const docFreq = new Map<string, number>();
  const totalDocs = Math.max(1, existingIdeas.length);
  for (const idea of existingIdeas) {
    const combined = `${idea.fingerprint.topic} ${idea.fingerprint.problem} ${idea.fingerprint.angle} ${idea.fingerprint.finalPayoff}`;
    const unique = new Set(tokenizeNormalized(combined));
    for (const term of unique) {
      docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
    }
  }
  const idf = new Map<string, number>();
  for (const [term, df] of docFreq) {
    idf.set(term, Math.log((totalDocs + 1) / (df + 1)) + 1);
  }
  return idf;
}

const ANGLE_SUGGESTIONS = [
  'حوّل الزاوية إلى «فخ تكتيكي» من منظور الفريق المدافع بدلاً من الفريق المهاجم',
  'اعرض الفكرة كمقارنة حاسمة بين قرارين (خاطئ مقابل صحيح) خلال 3 ثوانٍ بالـ 3D',
  'انقل السيناريو إلى أزمة آخر 5 دقائق عندما يكون فريقك متقدماً بفارق هدف',
  'اربط الفكرة بزاوية «اللاعب الثالث بدون كرة» بدلاً من حامل الكرة المباشر',
  'قدّمها كنقاش جدلي 50/50 يختبر قرار الجمهور في موقف ضغط عالٍ',
];

/**
 * Evaluates a candidate 5-dimension fingerprint against the archive.
 * Classifies strictly into: جديدة | مشابهة | مكررة | تحتاج تطويراً
 */
export function checkIdeaDuplication(
  candidate: IdeaFingerprint,
  existingIdeas: readonly IdeaRecord[],
  excludeId?: string,
  precomputedIdf?: Map<string, number>
): DuplicateCheckResult {
  if (existingIdeas.length === 0) {
    return {
      status: 'جديدة',
      similarityScore: 0,
      matchedIdeaId: null,
      matchedIdeaTitle: null,
      dimensionScores: {
        topic: 0,
        problem: 0,
        angle: 0,
        hookStructure: 0,
        finalPayoff: 0,
      },
      suggestedNewAngle: null,
      checkedMode: 'offline-local',
    };
  }

  const idf = precomputedIdf ?? buildCorpusIdf(existingIdeas);
  let bestScore = 0;
  let bestIdea: IdeaRecord | null = null;
  let bestDims = { topic: 0, problem: 0, angle: 0, hookStructure: 0, finalPayoff: 0 };

  const candCombined = `${candidate.topic} ${candidate.problem} ${candidate.finalPayoff}`;

  for (const item of existingIdeas) {
    if (excludeId && item.id === excludeId) continue;

    const topicSim = computeHybridTextSimilarity(candidate.topic, item.fingerprint.topic, idf);
    const problemSim = computeHybridTextSimilarity(candidate.problem, item.fingerprint.problem, idf);
    const angleSim = computeHybridTextSimilarity(candidate.angle, item.fingerprint.angle, idf);
    const hookSim = computeHybridTextSimilarity(
      candidate.hookStructure,
      item.fingerprint.hookStructure,
      idf
    );
    const payoffSim = computeHybridTextSimilarity(
      candidate.finalPayoff,
      item.fingerprint.finalPayoff,
      idf
    );

    const itemCombined = `${item.fingerprint.topic} ${item.fingerprint.problem} ${item.fingerprint.finalPayoff}`;
    const holisticSim = computeHybridTextSimilarity(candCombined, itemCombined, idf);

    // Weighted 5-dimension similarity + holistic core meaning check
    const weighted =
      topicSim * 0.24 +
      problemSim * 0.28 +
      angleSim * 0.16 +
      hookSim * 0.12 +
      payoffSim * 0.20;

    const combinedScore = Math.max(weighted, holisticSim * 0.94);

    if (combinedScore > bestScore) {
      bestScore = combinedScore;
      bestIdea = item;
      bestDims = {
        topic: Number(topicSim.toFixed(2)),
        problem: Number(problemSim.toFixed(2)),
        angle: Number(angleSim.toFixed(2)),
        hookStructure: Number(hookSim.toFixed(2)),
        finalPayoff: Number(payoffSim.toFixed(2)),
      };
    }
  }

  const rounded = Number(bestScore.toFixed(2));
  let status: DuplicateStatus = 'جديدة';
  let suggestedNewAngle: string | null = null;

  if (rounded >= 0.64 || (bestDims.problem >= 0.68 && bestDims.finalPayoff >= 0.60)) {
    status = 'مكررة';
    suggestedNewAngle =
      ANGLE_SUGGESTIONS[existingIdeas.length % ANGLE_SUGGESTIONS.length] ?? ANGLE_SUGGESTIONS[0]!;
  } else if (rounded >= 0.42 || (bestDims.topic >= 0.58 && bestDims.problem >= 0.48)) {
    status = 'مشابهة';
    suggestedNewAngle =
      ANGLE_SUGGESTIONS[(existingIdeas.length + 2) % ANGLE_SUGGESTIONS.length] ??
      ANGLE_SUGGESTIONS[1]!;
  } else if (rounded >= 0.31 && bestDims.angle >= 0.55) {
    status = 'تحتاج تطويراً';
    suggestedNewAngle =
      'الفكرة قريبة من زاوية سابقة؛ غيّر بنية الهوك أو أضف شرطاً زمنياً محدداً لرفع التميّز.';
  }

  return {
    status,
    similarityScore: rounded,
    matchedIdeaId: status === 'جديدة' ? null : bestIdea?.id ?? null,
    matchedIdeaTitle: status === 'جديدة' ? null : bestIdea?.title ?? null,
    dimensionScores: bestDims,
    suggestedNewAngle,
    checkedMode: 'offline-local',
  };
}
