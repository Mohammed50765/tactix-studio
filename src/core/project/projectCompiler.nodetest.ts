import assert from 'node:assert/strict';
import test from 'node:test';
import { compileMaydanProjectForHumanMotion } from './projectCompiler';
import { MaydanProjectSchema } from './projectSchema';

function createProject(overrides: Record<string, unknown> = {}) {
  return MaydanProjectSchema.parse({
    schemaVersion: 1,
    id: 'maydan-compiler-press-escape',
    title: 'كسر الضغط 2-3-1',
    description: 'استدرج الضغط ثم غيّر جهة اللعب نحو المساحة البعيدة.',
    createdAt: 1_800_000_000_000,
    updatedAt: 1_800_000_000_000,
    language: 'ar',
    matchFormat: '7v7',
    tacticalBrief: {
      sourceText: 'في كرة السباعيات وبخطة 2-3-1، نكسر الضغط العالي بالتمرير للطرف ثم الارتكاز وتغيير اتجاه اللعب نحو الجهة الفارغة مع التحرك بدون كرة والإنهاء.',
      objective: 'تعليم الخروج من الضغط وتغيير جهة اللعب.',
      context: 'content',
      constraints: [],
    },
    exportSettings: {
      aspect: '9:16',
      fps: 30,
      durationSec: 12,
      width: 1080,
      height: 1920,
      includeVoiceover: false,
    },
    sourceReferences: [{ system: 'factory-idea', id: 'factory-press-001' }],
    legacySnapshots: [{
      system: 'factory-idea',
      id: 'factory-press-001',
      capturedAt: 1_800_000_000_000,
      payload: { original: true, nested: { retained: true } },
    }],
    ...overrides,
  });
}

test('canonical MAYDAN project compiles offline into a QC-passed Human Motion scene', () => {
  const original = createProject();
  const result = compileMaydanProjectForHumanMotion(original);

  assert.equal(result.source, 'deterministic-offline');
  assert.equal(result.project.status, 'ready-to-export');
  assert.equal(result.project.qualityReport?.passed, true);
  assert.ok(result.graph.players.length >= 5);
  assert.ok(result.graph.actions.length >= 3);
  assert.ok(result.graph.beats.length >= 3);
  assert.ok(result.graph.cameras.length >= 3);
  assert.ok(result.graph.overlays.length >= 3);
  assert.ok(result.graph.audioCues.some((cue) => cue.kind === 'narration-beat'));
  assert.equal(result.project.sceneGraph?.id, result.graph.id);
  assert.equal(result.project.exportSettings.durationSec, result.graph.durationSec);
  assert.equal(result.project.tacticalPlan?.conceptId, result.plan?.conceptId);
  assert.ok(result.project.tacticalPlan?.unsupportedActions);
  assert.equal(result.project.sourceReferences[0]?.id, 'factory-press-001');
  assert.deepEqual(result.project.legacySnapshots[0]?.payload, original.legacySnapshots[0]?.payload);
  assert.equal(result.project.revisions.length, 1);
});

test('existing scene graphs are checked and preserved rather than silently regenerated', () => {
  const first = compileMaydanProjectForHumanMotion(createProject());
  const withGraph = {
    ...first.project,
    title: 'Edited project title',
    updatedAt: first.project.updatedAt + 1,
  };
  const result = compileMaydanProjectForHumanMotion(withGraph);

  assert.equal(result.source, 'existing-scene');
  assert.equal(result.graph.id, first.graph.id);
  assert.equal(result.project.title, 'Edited project title');
  assert.equal(result.project.revisions.length, 2);
  assert.equal(result.project.legacySnapshots[0]?.payload.original, true);
});

test('empty projects fail with an actionable message instead of creating a fabricated scene', () => {
  const empty = createProject({
    tacticalBrief: { sourceText: '', objective: '', context: 'content', constraints: [] },
    description: '',
    title: 'Short',
  });

  assert.throws(
    () => compileMaydanProjectForHumanMotion(empty),
    /no usable tactical brief/i
  );
});


test('moderate or uncertain tactical interpretation stays in review even when the 3D geometry passes QC', () => {
  const generic = createProject({
    title: 'General attacking movement',
    description: 'Show footballers attacking quickly without a named tactical pattern.',
    tacticalBrief: {
      sourceText: 'Show footballers attacking quickly without a named pattern or formation.',
      objective: 'Demonstrate an attacking sequence.',
      context: 'content',
      constraints: [],
    },
  });
  const result = compileMaydanProjectForHumanMotion(generic);

  assert.equal(result.report.passed, true);
  assert.equal(result.project.status, 'review');
  assert.equal(result.project.qualityReport?.passed, false);
  assert.ok(result.project.qualityReport?.issues.some((issue) => issue.category === 'tactical-completeness'));
  assert.ok(result.project.tacticalPlan?.uncertainties.length);
});

test('unsupported mocap requests are explicitly held for review instead of labeled ready to export', () => {
  const unsupported = createProject({
    title: 'Press and sliding tackle',
    description: 'قطع التمريرة مع تدخل زاحف ثم ارتداد هجومي.',
    tacticalBrief: {
      sourceText: 'نضغط عالياً لقطع التمريرة ثم تدخل زاحف لاستعادة الكرة والارتداد الهجومي.',
      objective: 'شرح الضغط وقطع التمريرة.',
      context: 'content',
      constraints: [],
    },
  });
  const result = compileMaydanProjectForHumanMotion(unsupported);

  assert.equal(result.project.status, 'review');
  assert.equal(result.project.qualityReport?.passed, false);
  assert.ok(result.project.tacticalPlan?.unsupportedActions.some((item) => item.includes('تدخل زاحف')));
});
