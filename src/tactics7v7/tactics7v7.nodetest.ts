import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_HANDLE,
  DEFAULT_TACTIC_CARDS,
  DEFAULT_VOICE_SPEED,
  TOTAL_DURATION_SEC,
  cloneDefaultCards,
  getActiveCard,
} from './cards';
import { evaluateTacticsFrame } from './timeline';
import {
  DEFAULT_AMBIENCE_VOLUME,
  SFX_CUES,
  computeAmbienceGainAtTime,
  findTriggeredSfxCues,
} from './audioEngine';
import {
  assembleVoiceTimeline,
  resamplePcmSpeed,
  trimSilenceFromPcm,
} from './voiceProcessor';
import { pickPreferredExportMimeType } from './videoExporter';

test('tactic cards form a contiguous 33.0s sequence with Arabic voiceover scripts', () => {
  assert.equal(TOTAL_DURATION_SEC, 33.0);
  assert.equal(DEFAULT_HANDLE, '@yourhandle');
  assert.equal(DEFAULT_VOICE_SPEED, 1.12);
  assert.equal(DEFAULT_TACTIC_CARDS.length, 7);
  assert.equal(DEFAULT_TACTIC_CARDS[0]!.startSec, 0.0);
  assert.equal(DEFAULT_TACTIC_CARDS[DEFAULT_TACTIC_CARDS.length - 1]!.endSec, 33.0);

  for (let i = 0; i < DEFAULT_TACTIC_CARDS.length; i++) {
    const card = DEFAULT_TACTIC_CARDS[i]!;
    assert.ok(card.voiceoverText.trim().length > 10);
    if (i > 0) {
      assert.equal(card.startSec, DEFAULT_TACTIC_CARDS[i - 1]!.endSec);
    }
  }

  assert.equal(getActiveCard(0.8).id, 'intro');
  assert.equal(getActiveCard(3.5).id, '01');
  assert.equal(getActiveCard(9.0).id, '02');
  assert.equal(getActiveCard(15.2).id, '03');
  assert.equal(getActiveCard(21.0).id, '04');
  assert.equal(getActiveCard(25.0).id, '05');
  assert.equal(getActiveCard(31.0).id, '06');
  assert.equal(getActiveCard(33.0).id, '06');

  const cloned = cloneDefaultCards();
  cloned[0]!.headlineWhite = 'تعديل';
  assert.notEqual(DEFAULT_TACTIC_CARDS[0]!.headlineWhite, 'تعديل');
});

test('3D tilted intro starts at 52deg and flattens smoothly to 0deg at 2.5s with 7 gold tokens', () => {
  const f0 = evaluateTacticsFrame(0.0);
  assert.equal(f0.tiltDeg, 52);

  const fMid = evaluateTacticsFrame(1.95);
  assert.ok(fMid.tiltDeg > 0 && fMid.tiltDeg < 52);

  const fEnd = evaluateTacticsFrame(2.5);
  assert.equal(fEnd.tiltDeg, 0);

  const gold = fEnd.tokens.filter((t) => t.team === 'gold');
  const opp = fEnd.tokens.filter((t) => t.team === 'opponent');
  assert.equal(gold.length, 7);
  assert.equal(opp.length, 7);
  assert.deepEqual(
    gold.map((g) => g.role),
    ['GK', 'LCB', 'RCB', 'CDM', 'LW', 'RW', 'ST']
  );
  assert.deepEqual(
    gold.map((g) => g.jersey),
    [1, 4, 5, 6, 7, 11, 9]
  );
});

test('Cards 01 through 06 execute expected tactical geometry and callouts', () => {
  const chaos = evaluateTacticsFrame(4.0);
  assert.equal(chaos.phaseId, '01');
  assert.equal(chaos.crimsonZones.length, 1);
  assert.ok(chaos.callouts.some((c) => c.text.includes('فوضى')));

  const danger = evaluateTacticsFrame(6.2);
  assert.equal(danger.arrows.length, 1);
  assert.equal(danger.arrows[0]!.color, 'crimson');

  const c02 = evaluateTacticsFrame(10.8);
  assert.equal(c02.lines.length, 5);
  assert.ok(c02.tokens.find((t) => t.role === 'CDM')!.haloStrength > 0.2);

  const c03 = evaluateTacticsFrame(16.2);
  const lcb = c03.tokens.find((t) => t.role === 'LCB')!;
  const rcb = c03.tokens.find((t) => t.role === 'RCB')!;
  assert.ok(rcb.v < lcb.v);
  assert.ok(c03.lines.some((l) => l.color === 'safety'));

  const c04 = evaluateTacticsFrame(21.6);
  const lw = c04.tokens.find((t) => t.role === 'LW')!;
  assert.ok(lw.crimsonHaloStrength > 0.3);
  assert.ok(c04.callouts.some((c) => c.text.includes('المتفرّج')));

  const c05Goal = evaluateTacticsFrame(26.85);
  assert.ok(c05Goal.goalFlashOpacity > 0.2);
  assert.ok(c05Goal.ball.v < 0.05);

  const c06 = evaluateTacticsFrame(31.5);
  assert.equal(c06.arrows.length, 3);
  assert.ok(c06.callouts.some((c) => c.text.includes('احفظ الخطة')));
});

test('Halal tactical SFX cues & stadium crowd murmur ambience curve work deterministically', () => {
  assert.equal(SFX_CUES.length, 14);

  // Snap whistle at 0.0s and 7.0s
  const kickoff = findTriggeredSfxCues(-0.001, 0.02);
  assert.equal(kickoff[0]!.kind, 'snapWhistle');
  const scene2 = findTriggeredSfxCues(6.98, 7.02);
  assert.equal(scene2[0]!.kind, 'snapWhistle');

  // Danger alarms at 11.0s & 20.2s, safe block thuds at 14.8s & 17.8s
  assert.equal(findTriggeredSfxCues(10.98, 11.02)[0]!.kind, 'crimsonDangerAlarm');
  assert.equal(findTriggeredSfxCues(14.78, 14.82)[0]!.kind, 'safeBlockThud');
  assert.equal(findTriggeredSfxCues(17.78, 17.82)[0]!.kind, 'safeBlockThud');
  assert.equal(findTriggeredSfxCues(20.18, 20.22)[0]!.kind, 'crimsonDangerAlarm');

  // Stadium ambience defaults to 30%, swells around goal finish (25.5s-28.5s), and fades 31.5s->33.0s
  assert.equal(DEFAULT_AMBIENCE_VOLUME, 0.3);
  assert.equal(computeAmbienceGainAtTime(10.0, 0.3), 0.3);
  assert.ok(computeAmbienceGainAtTime(27.0, 0.3) > 0.45);
  assert.ok(Math.abs(computeAmbienceGainAtTime(32.25, 0.3) - 0.15) < 1e-6);
  assert.equal(computeAmbienceGainAtTime(33.0, 0.3), 0);

  const webm = pickPreferredExportMimeType((m) => m === 'video/webm;codecs=vp9,opus');
  assert.equal(webm.mimeType, 'video/webm;codecs=vp9,opus');
});

test('Silence Trimmer strips leading/trailing silence and pauses >180ms, and 1.12x pacing tightens timeline', () => {
  const sr = 1000; // 10ms = 10 samples
  const signal = new Float32Array(1200); // 1.2s total
  // 0.2s leading silence -> 0.2s speech -> 0.4s long pause (>180ms) -> 0.2s speech -> 0.2s trailing silence
  for (let i = 200; i < 400; i++) signal[i] = 0.5;
  for (let i = 800; i < 1000; i++) signal[i] = 0.5;

  const trimmed = trimSilenceFromPcm(signal, {
    sampleRate: sr,
    rmsThreshold: 0.012,
    maxSilenceMs: 180,
    keepSilenceMs: 80,
    edgePadMs: 20,
  });

  // Trimmed duration should be much shorter than 1.2s (around ~0.52s)
  assert.ok(trimmed.length > 400 && trimmed.length < 620);

  const spedUp = resamplePcmSpeed(trimmed, 1.12);
  assert.ok(spedUp.length < trimmed.length);
  assert.ok(Math.abs(spedUp.length - Math.floor(trimmed.length / 1.12)) <= 1);

  const assembled = assembleVoiceTimeline(
    [
      { sceneStartSec: 0, sceneEndSec: 2.5, samples: new Float32Array(1800) },
      { sceneStartSec: 2.5, sceneEndSec: 7.0, samples: new Float32Array(3000) },
    ],
    1000,
    33.0,
    31.5
  );
  assert.equal(assembled.placements.length, 2);
  assert.ok(assembled.placements[1]!.startSec >= 2.58);
});
