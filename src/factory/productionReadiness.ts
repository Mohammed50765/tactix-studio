export type ReadinessLanguage = 'ar' | 'en';

export interface ProductionReadinessScene {
  id: string;
  phaseLabel: string;
  phaseLabelEn?: string;
  startSec: number;
  endSec: number;
  endSecEn?: number;
  voiceLine: string;
  onScreenText: string;
  moveId: string;
  visualDirection: string;
  ballAndSpaceNotes: string;
  cameraNote: string;
}

export interface ProductionReadinessInput {
  language: ReadinessLanguage;
  title: string;
  selectedHook: string;
  fullVoiceoverScript: string;
  voiceAndSfxDirection: string;
  totalDurationSec: number;
  scenes: readonly ProductionReadinessScene[];
  thumbnailHeadline: string;
  caption: string;
  finalRuleLine1: string;
  finalRuleLine2: string;
  hasEnglishTrack?: boolean;
}

export interface ProductionReadinessCheck {
  id: string;
  labelAr: string;
  labelEn: string;
  passed: boolean;
  required: boolean;
  detailAr?: string;
  detailEn?: string;
}

export interface ProductionReadinessReport {
  checks: ProductionReadinessCheck[];
  score: number;
  ready: boolean;
  sceneCount: number;
  totalSceneDurationSec: number;
  durationDriftSec: number;
}

function hasText(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFiniteNumber(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function analyzeProductionReadiness(
  input: ProductionReadinessInput
): ProductionReadinessReport {
  const scenes = input.scenes ?? [];
  const isEnglish = input.language === 'en';

  const windows = scenes.map((scene, index) => {
    const end = isEnglish && isFiniteNumber(scene.endSecEn) ? scene.endSecEn : scene.endSec;
    const start = isEnglish ? (index === 0 ? 0 : windowsEndAt(scenes, index - 1, true)) : scene.startSec;
    return { start, end };
  });

  const rangesAreValid = windows.every(
    (window) => isFiniteNumber(window.start) && isFiniteNumber(window.end) &&
      window.start >= -0.05 && window.end > window.start
  );
  const startsAtZero = windows.length > 0 && Math.abs(windows[0]!.start) <= 0.15;
  const windowsAreContiguous = windows.every((window, index) => {
    if (index === 0) return true;
    return Math.abs(window.start - windows[index - 1]!.end) <= 0.15;
  });
  const totalSceneDurationSec = windows.reduce(
    (sum, window) => sum + (isFiniteNumber(window.start) && isFiniteNumber(window.end)
      ? Math.max(0, window.end - window.start)
      : 0),
    0
  );
  const durationDriftSec = isEnglish
    ? 0
    : isFiniteNumber(input.totalDurationSec)
      ? Math.abs(totalSceneDurationSec - input.totalDurationSec)
      : totalSceneDurationSec;
  const durationMatches = isEnglish ||
    (isFiniteNumber(input.totalDurationSec) && input.totalDurationSec > 0 && durationDriftSec <= 0.25);
  const timelineReady = scenes.length > 0 && rangesAreValid && startsAtZero &&
    windowsAreContiguous && durationMatches;

  const everySceneHas = (value: (scene: ProductionReadinessScene) => string | null | undefined) =>
    scenes.length > 0 && scenes.every((scene) => hasText(value(scene)));

  const requiredChecks: ProductionReadinessCheck[] = [
    {
      id: 'title',
      labelAr: 'عنوان واضح للفيديو',
      labelEn: 'Clear video title',
      passed: hasText(input.title),
      required: true,
    },
    {
      id: 'hook',
      labelAr: 'افتتاحية معتمدة',
      labelEn: 'Selected opening hook',
      passed: hasText(input.selectedHook),
      required: true,
    },
    {
      id: 'script',
      labelAr: 'سكربت التعليق الكامل',
      labelEn: 'Complete voiceover script',
      passed: hasText(input.fullVoiceoverScript),
      required: true,
    },
    {
      id: 'timeline',
      labelAr: 'توقيت المشاهد متصل ومتطابق مع المدة',
      labelEn: 'Scene timing is continuous and matches the duration',
      passed: timelineReady,
      required: true,
      detailAr: timelineReady ? undefined : 'راجع بدايات ونهايات المشاهد والمدة الإجمالية.',
      detailEn: timelineReady ? undefined : 'Review scene boundaries and the total duration.',
    },
    {
      id: 'voice',
      labelAr: 'تعليق صوتي لكل مشهد',
      labelEn: 'Voiceover line for every scene',
      passed: everySceneHas((scene) => scene.voiceLine),
      required: true,
    },
    {
      id: 'captions',
      labelAr: 'نص شاشة لكل مشهد',
      labelEn: 'On-screen caption for every scene',
      passed: everySceneHas((scene) => scene.onScreenText),
      required: true,
    },
    {
      id: 'tactical',
      labelAr: 'حركة تكتيكية محددة لكل مشهد',
      labelEn: 'Tactical move assigned to every scene',
      passed: everySceneHas((scene) => scene.moveId),
      required: true,
    },
    {
      id: 'cinematography',
      labelAr: 'توجيه بصري وكاميرا ومساحات لكل مشهد',
      labelEn: 'Visual, camera and space direction for every scene',
      passed: everySceneHas((scene) =>
        hasText(scene.visualDirection) && hasText(scene.cameraNote) && hasText(scene.ballAndSpaceNotes)
          ? 'complete'
          : ''
      ),
      required: true,
    },
    {
      id: 'audioDirection',
      labelAr: 'توجيه نبرة الصوت والمؤثرات',
      labelEn: 'Voice and sound-effects direction',
      passed: hasText(input.voiceAndSfxDirection),
      required: true,
    },
    {
      id: 'cover',
      labelAr: 'عنوان غلاف الفيديو',
      labelEn: 'Video cover headline',
      passed: hasText(input.thumbnailHeadline),
      required: true,
    },
    {
      id: 'caption',
      labelAr: 'وصف النشر',
      labelEn: 'Publishing caption',
      passed: hasText(input.caption),
      required: true,
    },
    {
      id: 'payoff',
      labelAr: 'قاعدة ختامية من سطرين قابلة للحفظ',
      labelEn: 'Two-line, saveable final takeaway',
      passed: hasText(input.finalRuleLine1) && hasText(input.finalRuleLine2),
      required: true,
    },
  ];

  const checks = [
    ...requiredChecks,
    {
      id: 'english',
      labelAr: 'المسار الإنجليزي الثنائي',
      labelEn: 'Bilingual English track',
      passed: input.hasEnglishTrack === true,
      required: false,
      detailAr: 'اختياري؛ لا يمنع جاهزية النسخة العربية.',
      detailEn: 'Optional; it does not block the Arabic package.',
    },
  ];

  const passedRequired = requiredChecks.filter((check) => check.passed).length;

  return {
    checks,
    score: Math.round((passedRequired / requiredChecks.length) * 100),
    ready: requiredChecks.length > 0 && passedRequired === requiredChecks.length,
    sceneCount: scenes.length,
    totalSceneDurationSec,
    durationDriftSec,
  };
}

function windowsEndAt(
  scenes: readonly ProductionReadinessScene[],
  index: number,
  isEnglish: boolean
): number {
  const scene = scenes[index];
  if (!scene) return 0;
  if (isEnglish && isFiniteNumber(scene.endSecEn)) return scene.endSecEn;
  return scene.endSec;
}
