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

  const missingSceneDetails = (count: number, requirementAr: string, requirementEn: string) => ({
    detailAr: scenes.length === 0
      ? 'أضف مشهداً واحداً على الأقل ثم أكمل بياناته.'
      : count > 0
        ? requirementAr + ' عدد المشاهد التي تحتاج استكمالاً: ' + count + '.'
        : undefined,
    detailEn: scenes.length === 0
      ? 'Add at least one scene, then complete its details.'
      : count > 0
        ? requirementEn + ' Scenes needing completion: ' + count + '.'
        : undefined,
  });

  const missingVoiceScenes = scenes.filter((scene) => !hasText(scene.voiceLine)).length;
  const missingCaptionScenes = scenes.filter((scene) => !hasText(scene.onScreenText)).length;
  const missingTacticalScenes = scenes.filter((scene) => !hasText(scene.moveId)).length;
  const missingPhaseScenes = scenes.filter((scene) =>
    !hasText(isEnglish ? scene.phaseLabelEn : scene.phaseLabel)
  ).length;
  const missingCinematographyScenes = scenes.filter((scene) =>
    !hasText(scene.visualDirection) || !hasText(scene.cameraNote) || !hasText(scene.ballAndSpaceNotes)
  ).length;

  const timelineDetailAr = timelineReady
    ? undefined
    : scenes.length === 0
      ? 'أضف مشهداً واحداً على الأقل قبل فحص التسلسل الزمني.'
      : !rangesAreValid
        ? 'تأكد من أن توقيت كل مشهد رقم صالح وأن نهايته تأتي بعد بدايته.'
        : !startsAtZero
          ? 'يجب أن يبدأ أول مشهد عند 0 ثانية.'
          : !windowsAreContiguous
            ? 'أزل الفجوات أو التداخلات بين بدايات المشاهد ونهاياتها.'
            : 'طابق مجموع مدد المشاهد مع المدة الإجمالية للفيديو.';

  const timelineDetailEn = timelineReady
    ? undefined
    : scenes.length === 0
      ? 'Add at least one scene before checking the timeline.'
      : !rangesAreValid
        ? 'Ensure each scene has valid numeric timing and ends after it starts.'
        : !startsAtZero
          ? 'The first scene must start at 0 seconds.'
          : !windowsAreContiguous
            ? 'Remove gaps or overlaps between consecutive scene boundaries.'
            : 'Make the combined scene duration match the total video duration.';

  const requiredChecks: ProductionReadinessCheck[] = [
    {
      id: 'title',
      labelAr: 'عنوان واضح للفيديو',
      labelEn: 'Clear video title',
      passed: hasText(input.title),
      required: true,
      detailAr: hasText(input.title) ? undefined : 'أدخل عنواناً يوضح الفكرة الأساسية للفيديو.',
      detailEn: hasText(input.title) ? undefined : 'Enter a title that communicates the main idea of the video.',
    },
    {
      id: 'hook',
      labelAr: 'افتتاحية معتمدة',
      labelEn: 'Selected opening hook',
      passed: hasText(input.selectedHook),
      required: true,
      detailAr: hasText(input.selectedHook) ? undefined : 'اختر جملة افتتاحية واضحة قبل تجهيز المشاهد.',
      detailEn: hasText(input.selectedHook) ? undefined : 'Choose a clear opening line before preparing the scenes.',
    },
    {
      id: 'script',
      labelAr: 'سكربت التعليق الكامل',
      labelEn: 'Complete voiceover script',
      passed: hasText(input.fullVoiceoverScript),
      required: true,
      detailAr: hasText(input.fullVoiceoverScript) ? undefined : 'اكتب نص التعليق الكامل، وليس الهوك وحده.',
      detailEn: hasText(input.fullVoiceoverScript) ? undefined : 'Add the full voiceover script, not only the opening hook.',
    },
    {
      id: 'timeline',
      labelAr: 'توقيت المشاهد متصل ومتطابق مع المدة',
      labelEn: 'Scene timing is continuous and matches the duration',
      passed: timelineReady,
      required: true,
      detailAr: timelineDetailAr,
      detailEn: timelineDetailEn,
    },
    {
      id: 'sceneLabels',
      labelAr: 'عنوان واضح لكل مشهد',
      labelEn: 'Clear label for every scene',
      passed: everySceneHas((scene) => isEnglish ? scene.phaseLabelEn : scene.phaseLabel),
      required: true,
      ...missingSceneDetails(
        missingPhaseScenes,
        'أضف عنواناً واضحاً يصف كل مشهد.',
        'Add a clear label describing every scene.'
      ),
    },
    {
      id: 'voice',
      labelAr: 'تعليق صوتي لكل مشهد',
      labelEn: 'Voiceover line for every scene',
      passed: everySceneHas((scene) => scene.voiceLine),
      required: true,
      ...missingSceneDetails(missingVoiceScenes, 'أضف سطراً صوتياً لكل مشهد.', 'Add a voiceover line to every scene.'),
    },
    {
      id: 'captions',
      labelAr: 'نص شاشة لكل مشهد',
      labelEn: 'On-screen caption for every scene',
      passed: everySceneHas((scene) => scene.onScreenText),
      required: true,
      ...missingSceneDetails(missingCaptionScenes, 'أضف نص الشاشة للمشهد.', 'Add on-screen text to the scene.'),
    },
    {
      id: 'tactical',
      labelAr: 'حركة تكتيكية محددة لكل مشهد',
      labelEn: 'Tactical move assigned to every scene',
      passed: everySceneHas((scene) => scene.moveId),
      required: true,
      ...missingSceneDetails(missingTacticalScenes, 'حدد الحركة التكتيكية للمشهد.', 'Assign a tactical move to the scene.'),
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
      ...missingSceneDetails(
        missingCinematographyScenes,
        'أكمل التوجيه البصري والكاميرا وملاحظات الكرة والمساحات.',
        'Complete the visual direction, camera note, and ball-and-space notes.'
      ),
    },
    {
      id: 'audioDirection',
      labelAr: 'توجيه نبرة الصوت والمؤثرات',
      labelEn: 'Voice and sound-effects direction',
      passed: hasText(input.voiceAndSfxDirection),
      required: true,
      detailAr: hasText(input.voiceAndSfxDirection) ? undefined : 'حدد نبرة التعليق والمؤثرات المطلوبة.',
      detailEn: hasText(input.voiceAndSfxDirection) ? undefined : 'Describe the intended voice tone and sound effects.',
    },
    {
      id: 'cover',
      labelAr: 'عنوان غلاف الفيديو',
      labelEn: 'Video cover headline',
      passed: hasText(input.thumbnailHeadline),
      required: true,
      detailAr: hasText(input.thumbnailHeadline) ? undefined : 'أدخل عبارة قصيرة وواضحة للغلاف.',
      detailEn: hasText(input.thumbnailHeadline) ? undefined : 'Add a short, clear headline for the cover.',
    },
    {
      id: 'caption',
      labelAr: 'وصف النشر',
      labelEn: 'Publishing caption',
      passed: hasText(input.caption),
      required: true,
      detailAr: hasText(input.caption) ? undefined : 'اكتب وصف المنشور قبل تجهيز حزمة النشر.',
      detailEn: hasText(input.caption) ? undefined : 'Write the post caption before preparing the publishing kit.',
    },
    {
      id: 'payoff',
      labelAr: 'قاعدة ختامية من سطرين قابلة للحفظ',
      labelEn: 'Two-line, saveable final takeaway',
      passed: hasText(input.finalRuleLine1) && hasText(input.finalRuleLine2),
      required: true,
      detailAr: hasText(input.finalRuleLine1) && hasText(input.finalRuleLine2)
        ? undefined
        : 'أكمل السطرين الختاميين اللذين يلخصان القاعدة التكتيكية.',
      detailEn: hasText(input.finalRuleLine1) && hasText(input.finalRuleLine2)
        ? undefined
        : 'Complete both closing lines that summarize the tactical takeaway.',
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
