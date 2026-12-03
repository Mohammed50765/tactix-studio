import type { ReelProject } from '../schema/projectSchema';

export interface GeneratedIgCaption {
  hook: string;
  takeaways: string[];
  commentBait: string;
  promoCta: string;
  hashtags: string[];
  fullText: string;
}

const FORMAT_HASHTAGS: Record<ReelProject['format'], string[]> = {
  '5v5': ['#كرة_خماسية', '#خماسيات', '#تكتيك_خماسي'],
  '6v6': ['#سداسي', '#تكتيك_السداسي', '#كرة_سداسية', '#خطة_لعب'],
  '7v7': ['#سباعي', '#تكتيك_سباعي', '#كرة_قدم_هواة'],
  '11v11': ['#تحليل_تكتيكي', '#تكتيك_كرة_القدم', '#دوري_أبطال_أوروبا', '#الدوري_الإنجليزي'],
  freeze_frame: ['#تحليل_مباريات', '#لقطة_تكتيكية', '#قراءة_ملعب'],
};

const CORE_HASHTAGS = [
  '#تكتيك',
  '#كرة_القدم',
  '#كورة',
  '#تحليل_كروي',
  '#ريلز_كورة',
  '#ذكاء_كروي',
  '#مدرب_كرة_قدم',
];

/**
 * Auto-generates a viral Arabic Instagram Reels caption with Hook, Tactical Takeaways,
 * Comment-Bait Question, Custom App Promo CTA, and targeted football hashtags.
 */
export function generateViralIgCaption(project: ReelProject): GeneratedIgCaption {
  const firstScene = project.scenes[0];
  const hook = firstScene?.subtitle
    ? `${project.name} — ${firstScene.subtitle}`
    : `${project.name} | تفاصيل تكتيكية تغيّر لعبك فوراً`;

  const takeaways: string[] = [];
  for (const scene of project.scenes) {
    if (scene.kind === 'intro_3d' || scene.kind === 'outro') continue;
    const prefix = scene.badge ? `${scene.badge}. ` : '• ';
    const line = scene.subtitle
      ? `${prefix}${scene.title}: ${scene.subtitle}`
      : `${prefix}${scene.title}`;
    takeaways.push(line);
    if (takeaways.length >= 5) break;
  }

  const hasPauseGuess = project.scenes.some((s) => s.kind === 'pause_guess');
  const hasWrongRight = project.scenes.some((s) => s.kind === 'wrong_vs_right');

  const commentBait = hasPauseGuess
    ? 'اكتب قرارك بالتعليقات قبل نهاية العدّ التنازلي — هل اخترت التمريرة الصح؟ 👇'
    : hasWrongRight
    ? 'كم مرة شفت هالغلطة بفريقك؟ منشن صاحبك اللي يحتاج يشوف هاللقطة 👇'
    : 'أنت أي دور أو خطة تفضّلها بالملعب؟ اكتب رأيك بالتعليقات وشاركها مع فريقك 👇';

  const promoCta = project.brand.showPromoOutro
    ? `${project.brand.promoCtaText} — تابع ${project.brand.igHandle} (${project.brand.brandNameAr})`
    : `تابع ${project.brand.igHandle} للمزيد من التحليلات التكتيكية اليومية.`;

  const formatTags = FORMAT_HASHTAGS[project.format] ?? [];
  const hashtags = Array.from(new Set([...formatTags, ...CORE_HASHTAGS]));

  const sections = [
    hook,
    '',
    'أهم النقاط التكتيكية في هذا التحليل:',
    ...takeaways,
    '',
    commentBait,
    '',
    promoCta,
    '',
    hashtags.join(' '),
  ];

  return {
    hook,
    takeaways,
    commentBait,
    promoCta,
    hashtags,
    fullText: sections.join('\n'),
  };
}
