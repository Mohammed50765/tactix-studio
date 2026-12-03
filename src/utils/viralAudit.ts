import {
  type LaunchPack,
  type ReelProject,
  getTotalDurationMs,
} from '../schema/projectSchema';

export interface ViralAuditCheckItem {
  id:
    | 'hook_duration'
    | 'golden_window'
    | 'seamless_loop'
    | 'captions_safe_zone'
    | 'audio_vfx_sync';
  label: string;
  detail: string;
  passed: boolean;
  points: number;
  maxPoints: number;
}

export interface ViralAuditReport {
  score: number;
  gradeLabel: string;
  colorHex: string;
  checks: ViralAuditCheckItem[];
}

const ARABIC_TO_SEO_SLUG_MAP: Array<[RegExp, string]> = [
  [/صانع\s*الألعاب|رقم\s*10|CAM/gi, 'cam-playmaker'],
  [/سداسي|6v6/gi, '6v6'],
  [/خماسي|5v5/gi, '5v5'],
  [/محترفين|11v11/gi, 'pro-11v11'],
  [/عمياء|ظل/gi, 'blindspot'],
  [/مسح|رادار/gi, 'scan-radar'],
  [/تمويه|خدعة/gi, 'body-feint'],
  [/ممر|ليزر|بينية/gi, 'through-ball'],
  [/ذكي|عادي/gi, 'smart-vs-average'],
  [/ضغط/gi, 'pressing'],
  [/مرتدة|تحول/gi, 'counter-attack'],
  [/حارس/gi, 'goalkeeper'],
];

/**
 * Generates an English SEO-friendly MP4 filename slug for Instagram's upload indexing.
 */
export function buildSeoMp4Filename(project: ReelProject, variantSuffix?: 'hook-A' | 'hook-B'): string {
  const rawConfigured = project.launchPack?.seoFilename?.trim();
  let baseSlug = '';

  if (rawConfigured) {
    baseSlug = rawConfigured
      .replace(/\.mp4$/i, '')
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  }

  if (!baseSlug) {
    const tokens: string[] = ['football'];
    const sourceText = `${project.name} ${project.format} ${project.scenes[0]?.title ?? ''}`;
    for (const [pattern, slugToken] of ARABIC_TO_SEO_SLUG_MAP) {
      if (pattern.test(sourceText) && !tokens.includes(slugToken)) {
        tokens.push(slugToken);
      }
    }
    if (!tokens.includes(project.format.replace('_', '-'))) {
      tokens.push(project.format.replace('_', '-'));
    }
    tokens.push('tactics');
    baseSlug = tokens.slice(0, 6).join('-');
  }

  return variantSuffix ? `${baseSlug}-${variantSuffix}.mp4` : `${baseSlug}.mp4`;
}

/**
 * Resolves a complete LaunchPack for any ReelProject (using project.launchPack or generating smart defaults).
 */
export function resolveProjectLaunchPack(project: ReelProject): LaunchPack {
  if (project.launchPack) {
    return {
      ...project.launchPack,
      seoFilename: buildSeoMp4Filename(project),
    };
  }

  const cleanTitle = (project.scenes[0]?.title ?? project.name).replace(/\{\{|\}\}/g, '').trim();
  const shortWords = cleanTitle.split(/\s+/).slice(0, 5).join(' ');

  const coverTitles = {
    shock: `خطأ يدمر ${shortWords}! ❌`,
    curiosity: `سر ${shortWords} الخفي 🧠`,
    challenge: `راقب تحرك رقم 10 هنا 👀`,
  };

  const takeaways = project.scenes
    .filter((s) => s.kind !== 'intro_3d' && s.kind !== 'outro')
    .slice(0, 3)
    .map((s, i) => `${i + 1}️⃣ ${s.title.replace(/\{\{|\}\}/g, '')}`)
    .join('\n');

  const seoCaption = [
    `${coverTitles.shock} — تحليل تكتيكي عملي لـ ${project.name}.`,
    '',
    'أهم 3 قواعد لتطبيقها في مباراتك القادمة:',
    takeaways || '1️⃣ المسح البصري قبل الاستلام\n2️⃣ التحرك في النقطة العمياء\n3️⃣ التمرير في المساحة المفتوحة',
    '',
    'احفظ الريل للتطبيق وشاركه مع فريقك قبل الحجز القادم ⚽🔥',
    '#تكتيك_كرة_القدم #سداسي #صانع_الألعاب #ذكاء_كروي #تكتيكس',
  ].join('\n');

  const pinnedComment =
    'بصراحة: كم لاعب في فريقكم يطبق هذه القاعدة في المباريات؟ اكتب رأيك بالتعليقات 👇';

  const altText = `تحليل تكتيكي لكرة القدم السداسي (${project.format}) يشرح ${cleanTitle} بالرسوم المتحركة مع مسارات التمرير والركض`;

  return {
    coverTitles,
    seoCaption,
    pinnedComment,
    altText,
    instagramTopics: ['كرة القدم', 'تكتيكات كرة القدم', 'كرة قدم سداسي'],
    seoFilename: buildSeoMp4Filename(project),
  };
}

/**
 * Computes a deterministic 0–100 Pre-Publish Viral Audit Score & Checklist.
 */
export function evaluateViralAudit(project: ReelProject): ViralAuditReport {
  const firstScene = project.scenes[0];
  const hookDurationMs = firstScene?.durationMs ?? 3000;
  const totalDurationMs = getTotalDurationMs(project);
  const totalSec = totalDurationMs / 1000;

  // 1. Hook Scene <= 2.8s (20 pts; partial 12 pts if <= 3.3s)
  const hookPassed = hookDurationMs <= 2800;
  const hookPoints = hookPassed ? 20 : hookDurationMs <= 3300 ? 12 : 5;

  // 2. Total Reel Duration in Golden Window (18s - 42s) (20 pts)
  const goldenPassed = totalSec >= 18 && totalSec <= 42;
  const goldenPoints = goldenPassed ? 20 : totalSec >= 14 && totalSec <= 52 ? 12 : 6;

  // 3. Seamless Infinite Loop Enabled (20 pts)
  const loopPassed = Boolean(project.loopSeamless);
  const hasLoopBridge = Boolean(
    project.loopBridge?.openingLine && project.loopBridge?.closingLine
  );
  const loopPoints = loopPassed ? (hasLoopBridge ? 20 : 16) : 4;

  // 4. Kinetic Captions & Safe-Zone Compliance (20 pts)
  const captionsEnabled = project.enableKineticCaptions !== false;
  const allHeadersClean = project.scenes.every((s) => s.title.trim().length > 0 && s.title.length <= 95);
  const captionsPassed = captionsEnabled && allHeadersClean;
  const captionsPoints = (captionsEnabled ? 12 : 4) + (allHeadersClean ? 8 : 4);

  // 5. Audio Sync & Tactical VFX Density (20 pts)
  const scenesWithNarration = project.scenes.filter((s) => s.narrationText.trim().length > 0).length;
  const scenesWithEventsOrVfx = project.scenes.filter(
    (s) =>
      s.events.length > 0 ||
      s.mode === 'split-screen' ||
      Boolean(s.vfx) ||
      Boolean(s.checklistItems?.length)
  ).length;
  const syncPassed =
    scenesWithNarration >= Math.max(1, project.scenes.length - 1) &&
    scenesWithEventsOrVfx >= Math.max(1, project.scenes.length - 1);
  const syncPoints = syncPassed ? 20 : 12;

  const checks: ViralAuditCheckItem[] = [
    {
      id: 'hook_duration',
      label: 'مشهد الهوك الافتتاحي ≤ 2.8 ثانية',
      detail: `مدة المشهد الأول الحالية: ${(hookDurationMs / 1000).toFixed(1)} ثانية (الهدف ≤ 2.8s لمنع التمرير)`,
      passed: hookPassed,
      points: hookPoints,
      maxPoints: 20,
    },
    {
      id: 'golden_window',
      label: 'مدة الريل في النافذة الذهبية (18s – 42s)',
      detail: `إجمالي المدة الحالية: ${totalSec.toFixed(1)} ثانية`,
      passed: goldenPassed,
      points: goldenPoints,
      maxPoints: 20,
    },
    {
      id: 'seamless_loop',
      label: 'الحلقة اللانهائية وجسر الصوت (Seamless Loop)',
      detail: loopPassed
        ? hasLoopBridge
          ? 'مفعّل مع جسر لغوي متصل (نهاية الجملة تكمل بدايتها)'
          : 'مفعّل بصرياً (يمكنك إضافة جسر لغوي لرفع الإعادة)'
        : 'غير مفعّل — تفعيله يرفع نسبة المشاهدة لأكثر من 115%',
      passed: loopPassed,
      points: loopPoints,
      maxPoints: 20,
    },
    {
      id: 'captions_safe_zone',
      label: 'الكابشن الحركي ومناطق أمان إنستغرام 9:16',
      detail: captionsPassed
        ? 'الكابشن الحركي مفعّل والعناوين داخل منطقة الأمان 100%'
        : 'تأكد من تفعيل الكابشن الحركي واختصار العناوين الطويلة',
      passed: captionsPassed,
      points: captionsPoints,
      maxPoints: 20,
    },
    {
      id: 'audio_vfx_sync',
      label: 'جاهزية السرد الصوتي وكثافة المؤثرات البصرية',
      detail: `${scenesWithNarration}/${project.scenes.length} مشاهد بسرد صوتي و ${scenesWithEventsOrVfx} مشاهد تفاعلية`,
      passed: syncPassed,
      points: syncPoints,
      maxPoints: 20,
    },
  ];

  const score = Math.min(
    100,
    Math.max(0, checks.reduce((acc, item) => acc + item.points, 0))
  );

  const gradeLabel =
    score >= 90
      ? 'جاهز للانفجار الفيرال 🔥'
      : score >= 75
      ? 'قوي جداً خوارزمياً ✅'
      : 'يحتاج تحسين بسيط ⚠️';

  const colorHex = score >= 85 ? '#10B981' : score >= 70 ? '#C9F73A' : '#F59E0B';

  return {
    score,
    gradeLabel,
    colorHex,
    checks,
  };
}
