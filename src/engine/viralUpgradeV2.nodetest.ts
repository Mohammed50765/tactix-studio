import test from 'node:test';
import assert from 'node:assert/strict';
import { SFX_MIX_GAIN_DB } from '../audio/offlineMixer';
import { SFX_SPECS, buildProjectSfxSchedule, dbToLinear } from '../audio/sfxSynth';
import { DEFAULT_TTS_PLAYBACK_RATE, MAX_INTER_SCENE_GAP_MS } from '../audio/syncEngine';
import { LOCKED_GEMINI_TTS_VOICE } from '../audio/ttsEngine';
import {
  IDEA_VAULT_BLUEPRINTS,
  buildProjectFromIdeaBlueprint,
  countArabicWords,
  sanitizeDocumentaryCopy,
} from '../data/ideaVault';
import {
  buildSmartCameraKeyframes,
  computeCinematicCameraRig,
  evaluateSmartAutoCamera,
} from './cameraRig';
import { easeInOutCubic } from './easing';
import { DEFAULT_CAMERA_2D } from './projection3d';
import { applyCanvasTextDirection, formatRtlCanvasText } from './textLayout';
import { computeStoryBridgeLayout } from '../export/staticExports';
import { resolveProjectLaunchPack } from '../utils/viralAudit';

test('1. Strict 25-35s 4-beat viral architecture, 55-75 word cap, zero slow greetings & zero FIFA refs', () => {
  assert.equal(DEFAULT_TTS_PLAYBACK_RATE, 1);
  assert.equal(LOCKED_GEMINI_TTS_VOICE, 'Charon');
  assert.ok(MAX_INTER_SCENE_GAP_MS > 0 && MAX_INTER_SCENE_GAP_MS < 150);

  const sanitized = sanitizeDocumentaryCopy('أهلاً بكم في ميدان! اليوم سنتحدث عن اختراق العمق.');
  assert.ok(!sanitized.includes('أهلاً بكم في ميدان'));
  assert.ok(!sanitized.includes('اليوم سنتحدث عن'));

  for (const idea of IDEA_VAULT_BLUEPRINTS) {
    const project = buildProjectFromIdeaBlueprint(idea);
    assert.equal(project.scenes.length, 4);
    assert.deepEqual(
      project.scenes.map((s) => s.beatRole),
      ['hook', 'mistake', 'fix', 'cta']
    );

    const totalMs = project.scenes.reduce((acc, s) => acc + s.durationMs, 0);
    assert.ok(totalMs >= 25000 && totalMs <= 35000, `${idea.id} duration ${totalMs}ms out of 25-35s`);

    const totalWords = project.scenes.reduce((acc, s) => acc + countArabicWords(s.narrationText), 0);
    assert.ok(totalWords >= 55 && totalWords <= 75, `${idea.id} words ${totalWords} out of 55-75`);

    // Beat 1 (Hook): 0s-3s, <=5 word headline, Frame-0 immediate pitch motion
    const beat1 = project.scenes[0]!;
    assert.ok(beat1.durationMs <= 3200);
    assert.ok(countArabicWords(beat1.title) <= 5);
    assert.ok(
      beat1.events.some((e) => e.startRatio === 0 && (e.type === 'pass' || e.type === 'run')),
      `${idea.id} Beat 1 must animate ball/players from Frame 0`
    );

    // Beat 2 (Mistake): crimson exposed danger zone + smart-auto camera
    const beat2 = project.scenes[1]!;
    assert.equal(beat2.vfx?.cameraRig?.mode, 'smart-auto');
    assert.ok(
      beat2.vfx?.openSpaceZones?.some((z) => z.color === 'danger'),
      `${idea.id} Beat 2 must show crimson danger exposed space`
    );

    // Beat 3 (Fix): champagne-gold passing/shot path + smart-auto (or pov-drop) camera
    const beat3 = project.scenes[2]!;
    assert.ok(
      beat3.vfx?.cameraRig?.mode === 'smart-auto' || beat3.vfx?.cameraRig?.mode === 'pov-drop'
    );
    assert.ok(beat3.events.some((e) => e.type === 'pass'));
    assert.ok(beat3.events.some((e) => e.type === 'shot'));

    // Beat 4 (CTA): outro with dedicated viralCommentCTA
    const beat4 = project.scenes[3]!;
    assert.equal(beat4.kind, 'outro');
    assert.ok(project.launchPack?.storyTeaser?.viralCommentCTA);

    // Zero FIFA references anywhere in generated JSON
    const serialized = JSON.stringify(project).toLowerCase();
    assert.ok(!serialized.includes('fifa') && !serialized.includes('فيفا'));
  }
});

test('2. Visual Retention Engine: Smart Camera easeInOutCubic auto-zoom/pan + procedural SFX at -16dB', () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(0.5), 0.5);
  assert.equal(easeInOutCubic(1), 1);

  const project = buildProjectFromIdeaBlueprint(IDEA_VAULT_BLUEPRINTS[0]!);
  const beat2 = project.scenes[1]!;
  const beat3 = project.scenes[2]!;

  // Beat 2 Mistake: zooms 1.3x-1.45x onto tactical error zone and shifts every 3-4s
  const kfs2 = buildSmartCameraKeyframes(beat2);
  assert.ok(kfs2.length >= 3);
  const midBeat2 = evaluateSmartAutoCamera(DEFAULT_CAMERA_2D, kfs2, (beat2.durationMs * 0.42) / 1000);
  assert.ok(midBeat2.zoom >= 1.3 && midBeat2.zoom <= 1.46, `Expected 1.3x-1.45x zoom, got ${midBeat2.zoom}`);

  // Beat 3 Fix: pulls back to 1.0x full pitch for passing lanes, then zooms on decisive pass/shot
  const kfs3 = buildSmartCameraKeyframes(beat3);
  const earlyBeat3 = evaluateSmartAutoCamera(DEFAULT_CAMERA_2D, kfs3, (beat3.durationMs * 0.15) / 1000);
  const lateBeat3 = evaluateSmartAutoCamera(DEFAULT_CAMERA_2D, kfs3, (beat3.durationMs * 0.85) / 1000);
  assert.ok(earlyBeat3.zoom <= 1.08, `Expected ~1.0x wide view early in Beat 3, got ${earlyBeat3.zoom}`);
  assert.ok(lateBeat3.zoom > earlyBeat3.zoom + 0.15, `Expected zoom-in on decisive shot late in Beat 3`);

  const rig = computeCinematicCameraRig(
    DEFAULT_CAMERA_2D,
    beat2.vfx?.cameraRig,
    beat2.players,
    beat2.events,
    beat2.durationMs * 0.45,
    beat2.durationMs,
    { beatRole: beat2.beatRole, kind: beat2.kind, vfx: beat2.vfx }
  );
  assert.ok(rig.camera.zoom >= 1.3 && rig.camera.zoom <= 1.46);

  // Procedural SFX: errorBuzz, whoosh3D on Mistake->Fix, pop/tick on passes, mixed at -16dB
  assert.equal(SFX_MIX_GAIN_DB, -16);
  assert.ok(Math.abs(dbToLinear(SFX_MIX_GAIN_DB) - 0.1585) < 0.002);
  assert.ok(SFX_SPECS.errorBuzz.durationSec > 0);

  const schedule = buildProjectSfxSchedule(project);
  assert.ok(schedule.some((c) => c.kind === 'errorBuzz'), 'Expected errorBuzz cue on Mistake highlight');
  assert.ok(schedule.some((c) => c.kind === 'whoosh3D'), 'Expected whoosh3D cue on Mistake -> Fix transition');
  assert.ok(
    schedule.some((c) => c.kind === 'calloutPop') && schedule.some((c) => c.kind === 'lineTick'),
    'Expected crisp pop/tick cues synced to ball passes'
  );
});

test('3. Arabic RTL Typography & Punctuation Fix (no flipped exclamation marks, isolated emojis, ctx.direction=rtl)', () => {
  const flipped = formatRtlCanvasText('!خطأ يدمر السداسي');
  assert.equal(flipped, 'خطأ يدمر السداسي!\u200F');
  assert.ok(!flipped.startsWith('!'));

  const trailingQ = formatRtlCanvasText('ليش تخسرون السداسي؟');
  assert.equal(trailingQ, 'ليش تخسرون السداسي؟\u200F');

  const asciiQ = formatRtlCanvasText('هل تغلق العمق?');
  assert.equal(asciiQ, 'هل تغلق العمق؟\u200F');

  const withEmoji = formatRtlCanvasText('🔥 خطأ يدمر السداسي!');
  assert.ok(withEmoji.includes('\u2068🔥\u2069'));
  assert.ok(withEmoji.endsWith('!\u200F'));

  const fakeCtx = { direction: 'inherit' } as unknown as CanvasRenderingContext2D;
  applyCanvasTextDirection(fakeCtx, 'خطأ يدمر السداسي!');
  assert.equal(fakeCtx.direction, 'rtl');
  applyCanvasTextDirection(fakeCtx, 'MAYDAN 6v6');
  assert.equal(fakeCtx.direction, 'ltr');
});

test('4. Coupled Story Teaser Schema & Compact Story Bridge PNG Layout', () => {
  const project = buildProjectFromIdeaBlueprint(IDEA_VAULT_BLUEPRINTS[1]!);
  const pack = resolveProjectLaunchPack(project);
  assert.ok(pack.storyTeaser);
  assert.ok(countArabicWords(pack.storyTeaser.storyHookTitle) <= 5);
  assert.ok(countArabicWords(pack.storyTeaser.pollOption1) >= 2 && countArabicWords(pack.storyTeaser.pollOption1) <= 4);
  assert.ok(countArabicWords(pack.storyTeaser.pollOption2) >= 2 && countArabicWords(pack.storyTeaser.pollOption2) <= 4);
  assert.ok(pack.storyTeaser.viralCommentCTA.length > 8);

  const layout1Line = computeStoryBridgeLayout(1);
  const layout2Lines = computeStoryBridgeLayout(2);
  // Significantly tighter than old bloated 380px box
  assert.ok(layout1Line.cardH < 210, `Expected tight 1-line cardH < 210, got ${layout1Line.cardH}`);
  assert.ok(layout2Lines.cardH < 260, `Expected tight 2-line cardH < 260, got ${layout2Lines.cardH}`);
  assert.ok(layout2Lines.pollY > layout2Lines.cardY + layout2Lines.cardH + 600);
});
