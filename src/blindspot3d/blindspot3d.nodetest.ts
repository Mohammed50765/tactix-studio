import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MESSI_CR7_47S_AUDIO_CUES,
  MESSI_CR7_SILENCE_END_SEC,
  MESSI_CR7_SILENCE_START_SEC,
  PROCEDURAL_AUDIO_CUES,
  resolveNormalizedAudioCues,
  TACTICAL_SILENCE_END_SEC,
  TACTICAL_SILENCE_START_SEC,
} from './AudioEngine';
import {
  BUILTIN_EPISODES,
  DEFAULT_EPISODE,
  EPISODE_01,
  EPISODE_02,
  EPISODE_STILLNESS_MESSI_CR7,
  MESSI_CR7_47S_CHAPTERS,
  normalizeEpisodeConfig,
  syncEpisodeToAudioDuration,
} from './episodes';
import {
  BLINDSPOT_CHAPTERS,
  evaluateBlindSpotFrame,
  GOLDEN_RULE_TEXT,
  INITIAL_POSITIONS,
  MESSI_CR7_DURATION_SEC,
  resolveCalloutLabelPositions,
  REWIND_END_SEC,
  REWIND_START_SEC,
  TOTAL_DURATION_SEC,
} from './timeline';
import {
  computeOfflineExportSchedule,
  MP4_EXPORT_CONFIG,
  resolveExportDurationSec,
} from './VideoExporter';

test('42-second master timeline covers all 7 contiguous chapters cleanly', () => {
  assert.equal(TOTAL_DURATION_SEC, 42.0);
  assert.equal(BLINDSPOT_CHAPTERS.length, 7);
  assert.equal(BLINDSPOT_CHAPTERS[0]?.startSec, 0.0);
  assert.equal(BLINDSPOT_CHAPTERS[6]?.endSec, 42.0);

  for (let i = 0; i < BLINDSPOT_CHAPTERS.length - 1; i++) {
    const cur = BLINDSPOT_CHAPTERS[i];
    const next = BLINDSPOT_CHAPTERS[i + 1];
    assert.ok(cur && next);
    assert.equal(cur.endSec, next.startSec);
  }
});

test('Phase 1 (0.5-3.0s): Fog active, vision cone open, BOTH Option A dashed & Option B curved previews visible', () => {
  const f0 = evaluateBlindSpotFrame(0.0, EPISODE_01);
  const f18 = evaluateBlindSpotFrame(1.8, EPISODE_01);

  assert.equal(f0.chapter.id, 'freeze-fog');
  assert.equal(f0.fogOpacity, 1.0);
  assert.ok(f18.visionConeIntensity > 0.9, 'vision cone should be open by 1.8s');
  assert.ok(f18.optionADashOpacity > 0.85, 'Option A dashed pass should be visible during 0.5-3.0s');
  assert.ok(f18.openingOptionBPreviewOpacity > 0.85, 'Option B curved preview should be visible during 0.5-3.0s');
  assert.ok(f18.centralGhostGlow > 0.75, 'Option B curved tube should illuminate during opening');
  assert.equal(f18.showOptionCallouts, true);
});

test('Phase 2 & 3 (3-13s): Option A pass reaches #2, sideline trap closes with crimson zone + micro-shake', () => {
  const f6 = evaluateBlindSpotFrame(6.2, EPISODE_01);
  const f85 = evaluateBlindSpotFrame(8.5, EPISODE_01);
  const f11 = evaluateBlindSpotFrame(11.0, EPISODE_01);

  assert.equal(f6.chapter.id, 'instinct-pass');
  assert.ok(f6.optionADashProgress > 0.95);
  assert.ok(f6.ballPos.x > 7.5);

  assert.equal(f85.chapter.id, 'trap-closure');
  assert.ok(f85.trapZoneIntensity > 0.9);
  assert.ok(f85.trapCrossIntensity > 0.5);
  assert.ok(f85.cameraShake > 0.05);

  assert.ok(f11.tokens.d1.x > 6.0);
  assert.ok(f11.tokens.d2.x > 7.0);
});

test('Phase 4 (13-16s): Fast 1.2s rewind restores exact 0.0s positions, then dissolves fog completely', () => {
  const f0 = evaluateBlindSpotFrame(0.0, EPISODE_01);
  const fMidRewind = evaluateBlindSpotFrame((REWIND_START_SEC + REWIND_END_SEC) / 2, EPISODE_01);
  const fRewindDone = evaluateBlindSpotFrame(REWIND_END_SEC, EPISODE_01);
  const fCleared = evaluateBlindSpotFrame(16.0, EPISODE_01);

  assert.equal(fMidRewind.chapter.id, 'rewind-clear');
  assert.ok(fMidRewind.rewindIntensity > 0.9);
  assert.ok(fMidRewind.glitchIntensity > 0.9);

  const ids = ['p6', 'p2', 'p8', 'p10', 'd1', 'd2', 'd3', 'd4'] as const;
  for (const id of ids) {
    assert.ok(Math.abs(fRewindDone.tokens[id].x - INITIAL_POSITIONS[id].x) < 0.001);
    assert.ok(Math.abs(fRewindDone.tokens[id].z - INITIAL_POSITIONS[id].z) < 0.001);
  }
  assert.ok(Math.abs(fRewindDone.ballPos.x - f0.ballPos.x) < 0.001);
  assert.ok(Math.abs(fRewindDone.ballPos.z - f0.ballPos.z) < 0.001);

  assert.equal(fCleared.fogOpacity, 0);
  assert.ok(fCleared.fogRevealRadius >= 47.9);
});

test('Phase 6 & 7 (23-42s): Bait step + tension tether + curved gold beam #8 -> #10 + Golden Rule outro', () => {
  const f25 = evaluateBlindSpotFrame(25.2, EPISODE_01);
  assert.equal(f25.chapter.id, 'mind-path');
  assert.ok(f25.tensionTetherOpacity > 0.85);

  const f285 = evaluateBlindSpotFrame(28.5, EPISODE_01);
  assert.ok(f285.optionBBeamProgress > 0.75);
  assert.ok(f285.targetZone8Intensity > 0.75);

  const f38 = evaluateBlindSpotFrame(38.0, EPISODE_01);
  assert.equal(f38.chapter.id, 'golden-rule');
  assert.equal(f38.outroFade, 1);
  assert.equal(GOLDEN_RULE_TEXT, 'أخطر فخ في الملعب: التمريرة التي تبدو «آمنة»');
});

test('Scalable EpisodeConfig supports Flagship 47s + Episode 01 + Episode 02 and safely clamps AI coordinates', () => {
  assert.equal(BUILTIN_EPISODES.length, 3);
  assert.equal(DEFAULT_EPISODE.id, EPISODE_STILLNESS_MESSI_CR7.id);
  assert.equal(BUILTIN_EPISODES[0]?.id, EPISODE_STILLNESS_MESSI_CR7.id);

  const fEp2 = evaluateBlindSpotFrame(1.5, EPISODE_02);
  assert.equal(fEp2.episodeNumber, '02');
  assert.equal(fEp2.tokens.p6.numberLabel, EPISODE_02.tokenNumbers.p6);
  assert.equal(fEp2.tokens.p2.numberLabel, EPISODE_02.tokenNumbers.p2);
  assert.equal(fEp2.tokens.d5.visible, false);

  const clamped = normalizeEpisodeConfig(
    {
      title: 'حلقة مخصصة',
      initialPositions: {
        p6: { x: 999, z: -999 },
        p2: { x: -88, z: 77 },
      },
    },
    '03'
  );
  assert.equal(clamped.episodeNumber, '03');
  assert.ok(clamped.initialPositions.p6.x <= 10 && clamped.initialPositions.p6.x >= -10);
  assert.ok(clamped.initialPositions.p6.z <= 16 && clamped.initialPositions.p6.z >= -16);
});

test('AudioEngine cue schedule includes exact 14.5-15.1s tactical silence & native MP4 WebCodecs schedule works', () => {
  assert.equal(TACTICAL_SILENCE_START_SEC, 14.5);
  assert.equal(TACTICAL_SILENCE_END_SEC, 15.1);
  const silenceCue = PROCEDURAL_AUDIO_CUES.find((c) => c.kind === 'tactical-silence');
  assert.ok(silenceCue);
  assert.equal(silenceCue.startSec, 14.5);
  assert.equal(silenceCue.endSec, 15.1);

  assert.equal(MP4_EXPORT_CONFIG.width, 1080);
  assert.equal(MP4_EXPORT_CONFIG.height, 1920);
  assert.equal(MP4_EXPORT_CONFIG.videoCodec, 'avc1.420028');
  assert.equal(MP4_EXPORT_CONFIG.videoBitrate, 8_000_000);
  assert.equal(MP4_EXPORT_CONFIG.framerate, 30);
  assert.equal(MP4_EXPORT_CONFIG.audioCodec, 'mp4a.40.2');
  assert.equal(MP4_EXPORT_CONFIG.audioSampleRate, 44100);
  assert.equal(MP4_EXPORT_CONFIG.audioChannels, 2);
  assert.equal(MP4_EXPORT_CONFIG.audioBitrate, 128_000);
  assert.equal(MP4_EXPORT_CONFIG.fastStart, 'in-memory');
  assert.equal(MP4_EXPORT_CONFIG.filename, 'blindspot_reel.mp4');

  const schedule45 = computeOfflineExportSchedule(45.0, 30);
  assert.equal(schedule45.totalFrames, 1350);
  assert.equal(schedule45.getTimestampUs(0), 0);
  assert.equal(schedule45.getTimelineSec(0), 0);
  assert.equal(schedule45.getTimestampUs(1350), 45_000_000);

  // Export duration locks cleanly without premature cutoff
  assert.equal(resolveExportDurationSec(45.0, null, 'messi-cr7-47s'), 45.0);
  assert.equal(resolveExportDurationSec(4.0, null, 'messi-cr7-47s'), 45.0);
  assert.equal(resolveExportDurationSec(38.4, 38.4, 'messi-cr7-47s'), 38.4);
  assert.equal(resolveExportDurationSec(49.2, 49.2, 'messi-cr7-47s'), 49.2);
  assert.equal(resolveExportDurationSec(42.0, null, 'classic-42s'), 42.0);
});

test('resolveCalloutLabelPositions separates colliding floating Arabic labels cleanly', () => {
  const res = resolveCalloutLabelPositions(
    { xPct: 70, yPct: 55, visible: true },
    { xPct: 62, yPct: 56, visible: true }
  );
  assert.ok(
    Math.abs(res.p2.yPct - res.p8.yPct) >= 7.5,
    'colliding Arabic callouts must be vertically separated'
  );
});

test('Flagship 45.0s Messi & CR7 episode has 7 contiguous chapters, 4m/4.5m/3m/2m choreography, and TTS-proof script', () => {
  assert.equal(MESSI_CR7_DURATION_SEC, 45.0);
  assert.equal(EPISODE_STILLNESS_MESSI_CR7.durationSec, 45.0);
  assert.equal(MESSI_CR7_47S_CHAPTERS.length, 7);
  assert.equal(MESSI_CR7_47S_CHAPTERS[0]?.startSec, 0.0);
  assert.equal(MESSI_CR7_47S_CHAPTERS[6]?.endSec, 45.0);
  assert.ok(EPISODE_STILLNESS_MESSI_CR7.voiceoverScript.includes('يقولون ميسي يمشي في الملعب'));

  for (let i = 0; i < MESSI_CR7_47S_CHAPTERS.length - 1; i++) {
    const cur = MESSI_CR7_47S_CHAPTERS[i];
    const next = MESSI_CR7_47S_CHAPTERS[i + 1];
    assert.ok(cur && next);
    assert.equal(cur.endSec, next.startSec);
  }

  // Ch 1 (0.0-4.5s): alternating spotlight #10 (0-2s) -> #7 (2-4.5s) & all 8 defenders visible
  const f1 = evaluateBlindSpotFrame(1.0, EPISODE_STILLNESS_MESSI_CR7);
  const f3 = evaluateBlindSpotFrame(3.2, EPISODE_STILLNESS_MESSI_CR7);
  assert.equal(f1.chapter.id, 'hook-intro');
  assert.equal(f1.tokens.p2.numberLabel, '10');
  assert.equal(f1.tokens.p8.numberLabel, '7');
  assert.equal(f1.tokens.p6.numberLabel, '6');
  assert.equal(f1.tokens.p10.numberLabel, '11');
  assert.equal(f1.tokens.d5.visible, true);
  assert.equal(f1.tokens.d8.visible, true);
  assert.ok(f1.tokens.p2.highlight > f1.tokens.p8.highlight);
  assert.ok(f3.tokens.p8.highlight > f3.tokens.p2.highlight);

  // Ch 2 (4.5-12.0s): #10 walks ~4m laterally + scanning radar arc + nearest defender d2 steps 2m away
  const f46 = evaluateBlindSpotFrame(4.6, EPISODE_STILLNESS_MESSI_CR7);
  const f115 = evaluateBlindSpotFrame(11.5, EPISODE_STILLNESS_MESSI_CR7);
  assert.equal(f115.chapter.id, 'messi-walk-scan');
  assert.ok(Math.hypot(f115.tokens.p2.x - f46.tokens.p2.x, f115.tokens.p2.z - f46.tokens.p2.z) >= 4.0);
  assert.ok(Math.hypot(f115.tokens.d2.x - f46.tokens.d2.x, f115.tokens.d2.z - f46.tokens.d2.z) >= 2.0);
  assert.equal(f115.visionConeOriginId, 'p2');
  assert.ok(f115.visionConeIntensity > 0.85);
  assert.ok(f115.floatingLabels.some((l) => l.text === 'مسح الملعب'));

  // Ch 3 (12.0-20.0s): 13.5s 3 defenders sprint ~4.5m to #10 + 16.5-20s golden corridor + laser through-ball to #11
  const f134 = evaluateBlindSpotFrame(13.4, EPISODE_STILLNESS_MESSI_CR7);
  const f185 = evaluateBlindSpotFrame(18.5, EPISODE_STILLNESS_MESSI_CR7);
  assert.equal(f185.chapter.id, 'magnet-throughball');
  assert.ok(Math.hypot(f185.tokens.d5.x - f134.tokens.d5.x, f185.tokens.d5.z - f134.tokens.d5.z) >= 4.2);
  assert.ok(Math.hypot(f185.tokens.d1.x - f134.tokens.d1.x, f185.tokens.d1.z - f134.tokens.d1.z) >= 4.2);
  assert.ok(f185.magneticBeamOpacity > 0.85);
  assert.ok(f185.vacatedSpaceIntensity > 0.85);
  assert.ok(f185.passTo10Opacity > 0.85);
  assert.ok(f185.passTo10Progress > 0.7);
  assert.ok(f185.tokens.p10.z < -11.0);

  // Ch 4 (20.0-23.0s): CR7 shift + lock-on ring during 20.0-20.4s
  const f203 = evaluateBlindSpotFrame(20.3, EPISODE_STILLNESS_MESSI_CR7);
  assert.equal(f203.chapter.id, 'cr7-shift');
  assert.ok(f203.cr7HoldAuraIntensity > 0.4);

  // Ch 5 (23.0-32.0s): 4m decoy sprint (23-26s), 3m snap-back (26-29.5s) while CB overshoots 2m forward, 3m bracket (29.5-32s)
  const f230 = evaluateBlindSpotFrame(23.0, EPISODE_STILLNESS_MESSI_CR7);
  const f250 = evaluateBlindSpotFrame(25.0, EPISODE_STILLNESS_MESSI_CR7);
  const f260 = evaluateBlindSpotFrame(26.0, EPISODE_STILLNESS_MESSI_CR7);
  const f280 = evaluateBlindSpotFrame(28.0, EPISODE_STILLNESS_MESSI_CR7);
  const f305 = evaluateBlindSpotFrame(30.5, EPISODE_STILLNESS_MESSI_CR7);

  assert.equal(f250.chapter.id, 'decoy-separation');
  assert.ok(f250.decoyDashOpacity > 0.8);
  assert.ok(f250.floatingLabels.some((l) => l.text === 'خدعة للأمام'));
  assert.ok(Math.hypot(f260.tokens.p8.x - f230.tokens.p8.x, f260.tokens.p8.z - f230.tokens.p8.z) >= 4.0);

  // CB momentum carries 2m forward (-Z) after #7 brakes at 26.0s while #7 snaps 3m backward (+Z)
  assert.ok(f305.tokens.d3.z < f260.tokens.d3.z - 1.5, 'CB must overshoot ~2m forward after #7 brakes');
  assert.ok(f305.tokens.p8.z > f260.tokens.p8.z + 2.0, '#7 must snap ~3m backward toward penalty spot');
  assert.ok(f280.floatingLabels.some((l) => l.text === 'انفصال 3 أمتار'));
  assert.ok(f305.separationArrowOpacity > 0.8);
  assert.ok(f305.gapBracketOpacity > 0.8);
  assert.ok(f305.floatingLabels.some((l) => l.text === '3m'));

  // Ch 6 (32.0-38.0s): High curved 3D golden cross + finish zone + ghost trail
  const f345 = evaluateBlindSpotFrame(34.5, EPISODE_STILLNESS_MESSI_CR7);
  assert.equal(f345.chapter.id, 'cross-finish');
  assert.ok(f345.optionBBeamOpacity > 0.8);
  assert.ok(f345.ballPos.y > 1.5, 'cross must arc cleanly in 3D space');
  assert.ok(f345.targetZone8Intensity > 0.7);
  assert.ok(f345.cr7GhostTrailOpacity > 0.7);

  // Ch 7 (38.0-45.0s): Dual overview (38-41s) + Golden rule outro (41-45s)
  const f395 = evaluateBlindSpotFrame(39.5, EPISODE_STILLNESS_MESSI_CR7);
  assert.equal(f395.chapter.id, 'golden-rule');
  assert.ok(f395.magneticBeamOpacity > 0.8);
  assert.ok(f395.separationArrowOpacity > 0.8);
  assert.ok(f395.floatingLabels.some((l) => l.text === 'يسحب الدفاع'));
  assert.ok(f395.floatingLabels.some((l) => l.text === 'يهرب من الدفاع'));

  const f430 = evaluateBlindSpotFrame(43.0, EPISODE_STILLNESS_MESSI_CR7);
  assert.equal(f430.chapter.id, 'golden-rule');
  assert.equal(f430.outroFade, 1);
  assert.ok(f430.cr7GhostTrailOpacity > 0.15);
  assert.equal(f430.goldenRule, 'أذكى الأهداف تُصنع قبل وصول الكرة');
  assert.equal(f430.goldenRuleSubLine, 'لا تراقب الكرة فقط... راقب المهاجم بدون كرة');
});

test('45s Messi & CR7 procedural audio schedule includes exact 20.0-20.4s tactical silence', () => {
  assert.equal(MESSI_CR7_SILENCE_START_SEC, 20.0);
  assert.equal(MESSI_CR7_SILENCE_END_SEC, 20.4);
  const silenceCue = MESSI_CR7_47S_AUDIO_CUES.find((c) => c.kind === 'tactical-silence');
  assert.ok(silenceCue);
  assert.equal(silenceCue.startSec, 20.0);
  assert.equal(silenceCue.endSec, 20.4);
  assert.equal(
    MESSI_CR7_47S_AUDIO_CUES.find((c) => c.kind === 'golden-pad')?.endSec,
    45.0
  );
});

test('Word-proportional chapter narration sync locks 3D keyframes and SFX cues across arbitrary audioBuffer durations (38.4s & 49.2s)', () => {
  const joined = MESSI_CR7_47S_CHAPTERS.map((c) => c.narration || '').join(' ');
  assert.equal(joined, EPISODE_STILLNESS_MESSI_CR7.voiceoverScript);

  for (const targetDur of [38.4, 49.2]) {
    const synced = syncEpisodeToAudioDuration(EPISODE_STILLNESS_MESSI_CR7, targetDur);
    assert.equal(synced.durationSec, targetDur);
    assert.equal(synced.chapters.length, 7);
    assert.equal(synced.chapters[0]?.startSec, 0);
    assert.ok(Math.abs((synced.chapters[6]?.endSec ?? 0) - targetDur) < 0.0001);

    for (let i = 0; i < synced.chapters.length - 1; i++) {
      assert.equal(synced.chapters[i]?.endSec, synced.chapters[i + 1]?.startSec);
    }

    // Ch 5 (index 4: decoy-separation) brake point sits at normalized u = 3/9 = 0.3333 inside Ch 5
    const ch5 = synced.chapters[4]!;
    const ch5BrakeSec = ch5.startSec + (ch5.endSec - ch5.startSec) * (3 / 9);
    const ch5EndHalf = ch5.startSec + (ch5.endSec - ch5.startSec) * 0.85;
    const fAtBrake = evaluateBlindSpotFrame(ch5BrakeSec, synced);
    const fAfterBrake = evaluateBlindSpotFrame(ch5EndHalf, synced);

    assert.equal(fAtBrake.chapter.id, 'decoy-separation');
    assert.ok(fAtBrake.tokens.p8.z < -14.5, '#7 reaches near-post decoy peak right at u=0.333 of Ch 5');
    assert.ok(fAfterBrake.gapBracketOpacity > 0.8, '3m separation bracket lights up at u=0.85 of Ch 5');

    // Ch 6 (index 5: cross-finish) parabolic cross arcs cleanly at u = 0.42 inside Ch 6
    const ch6 = synced.chapters[5]!;
    const ch6MidSec = ch6.startSec + (ch6.endSec - ch6.startSec) * 0.42;
    const fCross = evaluateBlindSpotFrame(ch6MidSec, synced);
    assert.equal(fCross.chapter.id, 'cross-finish');
    assert.ok(fCross.ballPos.y > 1.5, 'curved cross arcs in 3D space during synced Ch 6');

    // AudioEngine SFX cues + tactical silence shift cleanly to synced Ch 4 & Ch 5
    const cues = resolveNormalizedAudioCues('messi-cr7-47s', synced.chapters);
    const silence = cues.find((c) => c.kind === 'tactical-silence');
    const brakeSfx = cues.find((c) => c.id === 'brake-thud-chime');
    const ch4 = synced.chapters[3]!;
    assert.ok(silence && brakeSfx);
    assert.ok(Math.abs(silence.startSec - ch4.startSec) < 0.002);
    assert.ok(Math.abs(brakeSfx.startSec - ch5BrakeSec) < 0.002);
  }
});
