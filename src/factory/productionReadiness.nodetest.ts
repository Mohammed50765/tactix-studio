import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeProductionReadiness,
  type ProductionReadinessInput,
} from './productionReadiness';

function completeInput(): ProductionReadinessInput {
  return {
    language: 'ar',
    title: 'كسر الضغط بالرجل الثالث',
    selectedHook: 'لماذا ينجح هذا التحرك رغم وجود ثلاثة مدافعين؟',
    fullVoiceoverScript: 'اسحب المدافع ثم حرر الرجل الثالث.',
    voiceAndSfxDirection: 'صوت واضح ومؤثر تمرير خفيف عند لحظة التحول.',
    totalDurationSec: 6,
    scenes: [
      {
        id: 'scene-1',
        phaseLabel: 'سحب المدافع',
        startSec: 0,
        endSec: 3,
        voiceLine: 'اسحب المدافع من موقعه.',
        onScreenText: 'اسحب المدافع',
        moveId: 'third_man_combination',
        visualDirection: 'لقطة واسعة تظهر خطوط الفريق.',
        ballAndSpaceNotes: 'المساحة خلف لاعب الوسط.',
        cameraNote: 'لقطة بث واسعة ثم اقتراب.',
      },
      {
        id: 'scene-2',
        phaseLabel: 'تحرير الثالث',
        startSec: 3,
        endSec: 6,
        voiceLine: 'حرر اللاعب الثالث في العمق.',
        onScreenText: 'حرر الرجل الثالث',
        moveId: 'third_man_combination',
        visualDirection: 'تركيز على مسار الانطلاق.',
        ballAndSpaceNotes: 'ممر التمرير خلف الخط.',
        cameraNote: 'تتبع الكرة ثم تثبيت على المستلم.',
      },
    ],
    thumbnailHeadline: 'الرجل الثالث',
    caption: 'قاعدة تكتيكية تكسر الضغط.',
    finalRuleLine1: 'اسحب لاعباً',
    finalRuleLine2: 'ثم مرر للثالث',
  };
}

test('complete production package passes all required checks', () => {
  const report = analyzeProductionReadiness(completeInput());
  assert.equal(report.ready, true);
  assert.equal(report.score, 100);
  assert.equal(report.sceneCount, 2);
  assert.equal(report.totalSceneDurationSec, 6);
  assert.equal(report.checks.find((check) => check.id === 'english')?.required, false);
});

test('missing narration, captions and camera direction are surfaced with actionable details', () => {
  const input = completeInput();
  input.scenes = input.scenes.map((scene, index) =>
    index === 1
      ? { ...scene, voiceLine: '', onScreenText: '', cameraNote: '', ballAndSpaceNotes: '' }
      : scene
  );
  const report = analyzeProductionReadiness(input);
  assert.equal(report.ready, false);
  assert.equal(report.checks.find((check) => check.id === 'voice')?.passed, false);
  assert.equal(report.checks.find((check) => check.id === 'captions')?.passed, false);
  assert.equal(report.checks.find((check) => check.id === 'cinematography')?.passed, false);
  assert.match(report.checks.find((check) => check.id === 'voice')?.detailAr ?? '', /1/);
  assert.match(report.checks.find((check) => check.id === 'captions')?.detailEn ?? '', /1/);
  assert.ok(report.checks.find((check) => check.id === 'cinematography')?.detailAr);
});

test('gaps and overlaps fail the timeline gate and explain the correction', () => {
  const input = completeInput();
  input.scenes = input.scenes.map((scene, index) =>
    index === 1 ? { ...scene, startSec: 3.5 } : scene
  );
  const report = analyzeProductionReadiness(input);
  const timeline = report.checks.find((check) => check.id === 'timeline');
  assert.equal(timeline?.passed, false);
  assert.equal(report.ready, false);
  assert.match(timeline?.detailAr ?? '', /الفجوات/);
  assert.match(timeline?.detailEn ?? '', /gaps or overlaps/);
});

test('timeline duration drift fails even when scene boundaries are contiguous', () => {
  const input = completeInput();
  input.totalDurationSec = 7;
  const report = analyzeProductionReadiness(input);
  assert.equal(report.durationDriftSec, 1);
  const timeline = report.checks.find((check) => check.id === 'timeline');
  assert.equal(timeline?.passed, false);
  assert.match(timeline?.detailAr ?? '', /مجموع مدد المشاهد/);
});

test('English checks use English scene text and English scene end times', () => {
  const input = completeInput();
  input.language = 'en';
  input.totalDurationSec = 6;
  input.scenes = input.scenes.map((scene, index) => ({
    ...scene,
    phaseLabelEn: index === 0 ? 'Draw the defender' : 'Release the third man',
    endSecEn: index === 0 ? 2.5 : 5,
    voiceLine: index === 0 ? 'Draw the defender.' : 'Release the third player.',
    onScreenText: index === 0 ? 'Draw the defender' : 'Release the third man',
  }));
  const report = analyzeProductionReadiness(input);
  assert.equal(report.ready, true);
  assert.equal(report.totalSceneDurationSec, 5);
});

test('the bilingual track is optional and never blocks Arabic readiness', () => {
  const report = analyzeProductionReadiness(completeInput());
  const english = report.checks.find((check) => check.id === 'english');
  assert.equal(english?.passed, false);
  assert.equal(english?.required, false);
  assert.equal(report.ready, true);
});

test('missing global production fields explain what the editor must complete', () => {
  const input = completeInput();
  input.title = ' ';
  input.selectedHook = '';
  input.fullVoiceoverScript = '';
  input.thumbnailHeadline = '';
  input.caption = '';
  input.finalRuleLine2 = '';
  const report = analyzeProductionReadiness(input);

  for (const id of ['title', 'hook', 'script', 'cover', 'caption', 'payoff']) {
    const check = report.checks.find((item) => item.id === id);
    assert.equal(check?.passed, false, id + ' should fail');
    assert.ok(check?.detailAr, id + ' should explain how to fix it');
    assert.ok(check?.detailEn, id + ' should include English guidance');
  }
});

test('an empty scene list fails with a direct timeline instruction', () => {
  const input = completeInput();
  input.scenes = [];
  const report = analyzeProductionReadiness(input);
  const timeline = report.checks.find((check) => check.id === 'timeline');
  assert.equal(timeline?.passed, false);
  assert.equal(report.ready, false);
  assert.match(timeline?.detailAr ?? '', /أضف مشهداً/);
  assert.match(timeline?.detailEn ?? '', /Add at least one scene/);
});


test('missing scene labels block readiness in the active language', () => {
  const arabicInput = completeInput();
  arabicInput.scenes = arabicInput.scenes.map((scene, index) =>
    index === 1 ? { ...scene, phaseLabel: '' } : scene
  );
  const arabicReport = analyzeProductionReadiness(arabicInput);
  const arabicCheck = arabicReport.checks.find((check) => check.id === 'sceneLabels');
  assert.equal(arabicCheck?.passed, false);
  assert.equal(arabicReport.ready, false);
  assert.match(arabicCheck?.detailAr ?? '', /عنواناً واضحاً/);
  assert.match(arabicCheck?.detailAr ?? '', /1/);

  const englishInput = completeInput();
  englishInput.language = 'en';
  englishInput.scenes = englishInput.scenes.map((scene, index) => ({
    ...scene,
    phaseLabelEn: index === 1 ? '' : 'Draw the defender',
  }));
  const englishReport = analyzeProductionReadiness(englishInput);
  const englishCheck = englishReport.checks.find((check) => check.id === 'sceneLabels');
  assert.equal(englishCheck?.passed, false);
  assert.equal(englishReport.ready, false);
  assert.match(englishCheck?.detailEn ?? '', /clear label/);
  assert.match(englishCheck?.detailEn ?? '', /1/);
});
