import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLIP_EDGE_MARGIN_SEC,
  CLIP_EDGE_SILENCE_THRESHOLD,
  DEFAULT_BEAT_ENDS,
  DEFAULT_SFX_VOLUME,
  DEFAULT_SUBTITLES_TEXT,
  DEFAULT_VOICE_SPEED,
  INTER_SCENE_BREATH_SEC,
  MAX_VOICE_SPEED,
  MIN_VOICE_SPEED,
  OUTRO_BREATH_SEC,
  TARGET_AUDIO_SAMPLE_RATE,
  TRAILING_BREATH_SEC,
  VOICE_SPEED_STEP,
  analyzeSpeechPausesAndWaveform,
  applySyncOffsetToBeats,
  applySyncOffsetToSchedule,
  buildStitchedScheduleFromDurations,
  chunkArabicCaption,
  clampVoiceSpeed,
  computeAudioClockTime,
  computeScriptSplitRatios,
  getTotalDuration,
  mapCanonicalTimeToBeats,
  normalizeBeatEnds,
  parseSubtitlesLines,
  resolveActiveCaptionChunk,
  resolveSceneWindow,
  scaleBeatEndsBySpeed,
  scaleBeatsToDuration,
  scaleScheduleBySpeed,
  scheduleFromBeatEnds,
  scheduleToBeatEnds,
} from './beats';
import { project3D } from './camera3d';
import { evaluateMaydanFrame } from './choreography';
import { evaluateMaydan5v5Frame } from './choreography5v5';
import {
  evaluateBlindSideCoverFrame,
  evaluateMaydanBlindSideFrame,
} from './choreographyBlindSide';
import {
  evaluateMaydanPosition001Frame,
  evaluatePosition001CoverFrame,
} from './choreographyPosition001';
import {
  evaluate7v7_321CoverFrame,
  evaluateMaydan7v7_321Frame,
} from './choreography7v7_321';
import {
  ASPECT_RATIO_CONFIGS,
  MAYDAN_PRESETS,
  PRESET_5V5_BEAT_ENDS,
  PRESET_7V7_321_BEAT_ENDS,
  PRESET_BLINDSIDE_BEAT_ENDS,
  PRESET_LIST,
  PRESET_POSITION001_BEAT_ENDS,
} from './presets';
import {
  buildScheduledSfx,
  findCrossedSfxCues,
  findLeadingSilenceEndIndex,
  findTrailingSilenceStartIndex,
} from './audioEngine';
import {
  DEFAULT_AI_VOICEOVER_SCRIPT,
  DEFAULT_SCENE_SCRIPTS,
  MAYDAN_TTS_VOICES,
  combineSceneScriptsForSingleTts,
  compactLongPausesFloat32,
  decodeBase64ToBytes,
  encodeFloat32ToWavBytes,
  pcm16BytesToFloat32,
  resampleFloat32ToRate,
  resolveTargetPlaybackRate,
  stitchSceneClipsFloat32,
  timeScalePitchPreservingFloat32,
  trimClipEdgesFloat32,
} from './ttsClient';
import {
  PITCH_SURFACE_PALETTE,
  SERIES_BAR_SAFE_Y_RATIO,
  TACTICAL_TURF_PALETTE,
  computeReelsSafeZones,
} from './renderer';
import { computeEffectiveExportDuration } from './mp4Exporter';

test('camera3d: project3D produces accurate perspective foreshortening, elevation lift, and yaw orbit', () => {
  const lowCam = { pitchDeg: 38, yawDeg: 0, zoom: 1.0, panX: 0.5, panY: 0.5 };
  const farPt = project3D(0.5, 0.0, 0, lowCam);
  const nearPt = project3D(0.5, 1.0, 0, lowCam);
  assert.ok(nearPt.depth < farPt.depth, 'foreground goal must be closer than opponent goal');
  assert.ok(nearPt.scale > farPt.scale, 'foreground must project wider than background');
  assert.ok(farPt.sy < nearPt.sy, 'opponent goal must appear higher on screen than our goal');

  const groundBall = project3D(0.5, 0.25, 0, lowCam);
  const loftedBall = project3D(0.5, 0.25, 0.12, lowCam);
  assert.ok(loftedBall.sy < groundBall.sy, 'positive Z height must elevate screen Y upward');

  const orbitedLeft = project3D(0.5, 0.0, 0, { ...lowCam, yawDeg: -10 });
  const orbitedRight = project3D(0.5, 0.0, 0, { ...lowCam, yawDeg: 10 });
  assert.notEqual(orbitedLeft.sx, orbitedRight.sx, 'yaw orbit must shift horizontal projection');
});

test('beats: default schedule, balanced 0.28 SFX default, sync offset clamping, and pause alignment', () => {
  assert.equal(DEFAULT_SFX_VOLUME, 0.28);
  assert.equal(getTotalDuration(DEFAULT_BEAT_ENDS), 40.0);
  assert.deepEqual(DEFAULT_BEAT_ENDS, [4.5, 11.0, 19.0, 26.0, 34.0, 40.0]);

  const scaled = scaleBeatsToDuration(20.0);
  assert.equal(getTotalDuration(scaled), 20.0);
  assert.equal(scaled[0], 2.25);
  assert.equal(scaled[5], 20.0);

  const msBeats = normalizeBeatEnds([4.512, 11.125, 19.25, 26.333, 34.005, 40.125]);
  assert.equal(msBeats[0], 4.512);
  assert.equal(msBeats[3], 26.333);

  // Global sync offset shifts interior scene boundaries while locking total audio duration
  const shiftedPlus = applySyncOffsetToBeats(DEFAULT_BEAT_ENDS, 0.45);
  assert.equal(shiftedPlus[0], 4.95);
  assert.equal(shiftedPlus[1], 11.45);
  assert.equal(shiftedPlus[5], 40.0);

  const shiftedMinus = applySyncOffsetToBeats(DEFAULT_BEAT_ENDS, -0.35);
  assert.equal(shiftedMinus[0], 4.15);
  assert.equal(shiftedMinus[5], 40.0);

  const lines = parseSubtitlesLines(DEFAULT_SUBTITLES_TEXT);
  assert.equal(lines.length, 6);
  assert.ok(lines.every((l) => l.length > 10));
});

test('beats: analyzeSpeechPausesAndWaveform detects 5 natural speech pauses and extracts 120 normalized peaks', () => {
  const sr = 16000;
  const totalSec = 30.0;
  const samples = new Float32Array(sr * totalSec);
  // Fill active speech tone everywhere except 5 explicit 0.30s silent gaps near [3.4s, 8.6s, 14.2s, 20.1s, 25.4s]
  const pauseCenters = [3.4, 8.6, 14.2, 20.1, 25.4];
  for (let i = 0; i < samples.length; i++) {
    const t = i / sr;
    const inPause = pauseCenters.some((pc) => Math.abs(t - pc) < 0.15);
    samples[i] = inPause ? 0.001 * Math.sin(i) : 0.42 * Math.sin(2 * Math.PI * 220 * t);
  }

  const analysis = analyzeSpeechPausesAndWaveform(samples, sr, 120);
  assert.equal(analysis.waveformPeaks.length, 120);
  assert.ok(analysis.waveformPeaks.every((v) => v >= 0 && v <= 1));
  assert.equal(analysis.beatEnds[5], 30.0);

  for (let i = 0; i < 5; i++) {
    assert.ok(
      Math.abs(analysis.beatEnds[i]! - pauseCenters[i]!) < 0.25,
      `Scene boundary ${i + 1} (${analysis.beatEnds[i]}s) should snap near natural pause ${pauseCenters[i]}s`
    );
  }
});

test('beats: kinetic Arabic caption chunking produces 3-5 word chunks with trigger highlights', () => {
  const sentence = 'بالملعب السباعي خطة 2-3-1 يا بتخلّي فريقك يسيطر… يا بتاكل أهداف بالمرتدات!';
  const chunks = chunkArabicCaption(sentence);
  assert.ok(chunks.length >= 2);
  assert.ok(chunks.every((c) => c.length >= 2 && c.length <= 5));

  const chunkA = resolveActiveCaptionChunk(sentence, 0, 4.5, 0.5, 0, 0.11);
  assert.ok(chunkA !== null);
  assert.equal(chunkA.tone, 'gold');
  assert.ok(chunkA.highlightWordIndex >= 0 && chunkA.highlightWordIndex < chunkA.words.length);

  const chunkB = resolveActiveCaptionChunk(sentence, 0, 4.5, 3.0, 0, 0.67);
  assert.ok(chunkB !== null);
  assert.equal(chunkB.tone, 'red');

  const s2Sentence = 'الغلطة إنهم يوقفوا صفوف جامدة… وأول ما تنقطع الكرة المدافعين بينتركوا 3 ضد 2!';
  const s2Chunk = resolveActiveCaptionChunk(s2Sentence, 4.5, 11.0, 7.5, 1, 0.46);
  assert.ok(s2Chunk !== null);
  assert.notEqual(s2Chunk.words[s2Chunk.highlightWordIndex], 'وأول');
});

test('beats: resolveSceneWindow and mapCanonicalTimeToBeats stay deterministic', () => {
  assert.equal(resolveSceneWindow(0).sceneIndex, 0);
  assert.equal(resolveSceneWindow(4.5).sceneIndex, 1);
  assert.equal(resolveSceneWindow(11.0).sceneIndex, 2);
  assert.equal(resolveSceneWindow(19.0).sceneIndex, 3);
  assert.equal(resolveSceneWindow(26.0).sceneIndex, 4);
  assert.equal(resolveSceneWindow(34.0).sceneIndex, 5);
  assert.equal(resolveSceneWindow(40.0).sceneIndex, 5);

  const doubled = scaleBeatsToDuration(80.0);
  assert.equal(mapCanonicalTimeToBeats(11.0, doubled), 22.0);
  assert.equal(mapCanonicalTimeToBeats(24.8, doubled), 49.6);
});

test('choreography 3D: Scene 1 split hook (55% gold control -> 45% red snap-cut counter + pass preview)', () => {
  const f1 = evaluateMaydanFrame(0.95);
  assert.equal(f1.sceneIndex, 0);
  assert.equal(f1.topCallout, '2-3-1: سيطرة كاملة...');
  assert.equal(f1.topCalloutTone, 'gold');
  assert.equal(f1.showGrass231Watermark, 1.0);
  assert.ok(f1.camera.pitchDeg >= 36 && f1.camera.pitchDeg <= 45, 'Scene 1 starts at low broadcast tilt');
  assert.equal(f1.polygons.length, 3);

  const fPreview = evaluateMaydanFrame(1.15);
  assert.ok(fPreview.passPreviews.length >= 1, 'Dotted pass-preview arc previews CM->RW pass');

  const fCut = evaluateMaydanFrame(2.53);
  assert.equal(fCut.topCallout, 'أو كارثة مرتدة! ❌');
  assert.equal(fCut.topCalloutTone, 'red');
  assert.ok(Math.abs(fCut.camera.shakeX ?? 0) > 1, 'hard cut at 55% triggers crisp micro screen-shake');
  const redOpps = fCut.tokens.filter((t) => t.team === 'opponent' && t.dangerLevel === 1);
  assert.equal(redOpps.length, 3);
});

test('choreography 3D: Scene 2 fast interception (<1.2s) -> 3D freeze-orbit + pulsing "3 vs 2" badge', () => {
  const cranePreview = evaluateMaydanFrame(5.32);
  assert.equal(cranePreview.sceneIndex, 1);
  assert.equal(cranePreview.topCallout, 'صفوف جامدة ❌');
  assert.ok(cranePreview.camera.pitchDeg > 66, 'Scene 2 cranes up to high tactical angle');
  assert.ok(cranePreview.passPreviews.length >= 1, 'Anticipation arc shows before fast LCB->CM pass');

  const orbStart = evaluateMaydanFrame(6.7);
  const orbEnd = evaluateMaydanFrame(10.6);
  assert.ok(orbEnd.camera.pitchDeg < 50, 'Freeze-frame tilts down to ~46deg');
  assert.ok(orbEnd.camera.zoom > 1.15, 'Freeze-frame pushes in zoom');
  assert.ok(orbEnd.camera.yawDeg - orbStart.camera.yawDeg > 8, 'Freeze-frame executes smooth 3D yaw orbit');
  assert.ok(orbEnd.freezeFrameStrength > 0.8);
  const badge = orbEnd.turfBadges.find((b) => b.text === '3 vs 2');
  assert.ok(badge && badge.tone === 'red' && badge.opacity > 0.8, 'Pulsing "3 vs 2" 3D turf badge appears');
});

test('choreography 3D: Scene 3 rewinds, expands, and keeps CM scanning/dribbling continuously until Scene 4', () => {
  const rw = evaluateMaydanFrame(11.3);
  assert.equal(rw.sceneIndex, 2);
  assert.ok(rw.rewindEffectStrength > 0.5);

  const expand = evaluateMaydanFrame(13.8);
  const lwExp = expand.tokens.find((t) => t.label === 'LW')!;
  assert.ok(lwExp.trail.length > 0, 'LW shows sprint trail while stretching wide');

  const lateA = evaluateMaydanFrame(16.6);
  const lateB = evaluateMaydanFrame(18.7);
  assert.equal(lateA.topCallout, 'حالة الهجوم');
  const cmA = lateA.tokens.find((t) => t.label === 'CM')!;
  const cmB = lateB.tokens.find((t) => t.label === 'CM')!;
  assert.ok(
    Math.hypot(cmB.x - cmA.x, cmB.y - cmA.y) > 0.015,
    'CM continues alive scanning dribble through end of Scene 3 with zero frozen seconds'
  );
  assert.ok(cmB.goldHalo > 0.3);
});

test('choreography 3D: Scene 4 dives 1.22x with 10deg yaw, emerald corridor, curved 3D Z-shot, and net ripple', () => {
  const mid = evaluateMaydanFrame(22.4);
  assert.equal(mid.sceneIndex, 3);
  assert.equal(mid.topCallout, 'مثلثات + عمق');
  assert.ok(mid.camera.zoom > 1.18, 'Scene 4 diving 3D zoom reaches ~1.22x');
  assert.ok(mid.camera.yawDeg > 7, 'Scene 4 includes ~10deg yaw angle');
  assert.equal(mid.polygons.length, 1);
  assert.ok(mid.corridor !== null);

  const risingShot = evaluateMaydanFrame(24.95);
  assert.equal(risingShot.ball.isShot, true);
  assert.ok(risingShot.ball.z > 0.05, 'Shot must rise in true 3D Z height');
  assert.ok(risingShot.ball.trail.length >= 4);

  const ripple = evaluateMaydanFrame(25.35);
  assert.ok(ripple.netRippleStrength > 0.3, 'Top goal net ripples after shot scores');
  assert.ok(ripple.goalFlashOpacity > 0.3);
});

test('choreography 3D: Scene 5 keeps ball glued to red attacker outside wall (Y=0.54..0.62, NEVER CM) and locks 4-man wall', () => {
  const threat = evaluateMaydanFrame(28.8);
  assert.equal(threat.sceneIndex, 4);
  assert.equal(threat.topCallout, '3 ضد 2 ⚠️');
  assert.ok(threat.camera.pitchDeg <= 44, 'Scene 5 dips low behind defense (~40deg)');

  const wall = evaluateMaydanFrame(33.2);
  assert.equal(wall.topCallout, 'جدار من 4 ✓');
  assert.ok(wall.camera.pitchDeg >= 54, 'Scene 5 lifts smoothly toward ~58deg as wall locks');
  assert.ok(wall.energyWallStrength > 0.85, '3D vertical energy wall activates');
  assert.equal(wall.energyWallPoints.length, 4);

  // Verify ball stays strictly at red central attacker's feet (Y = 0.54..0.62) and never snaps to CM
  for (let t = 26.5; t <= 33.8; t += 0.25) {
    const f = evaluateMaydanFrame(t);
    const redCarrier = f.tokens.find((tok) => tok.id === 'opp-7')!;
    const cm = f.tokens.find((tok) => tok.label === 'CM')!;
    const distToRed = Math.hypot(f.ball.x - redCarrier.x, f.ball.y - redCarrier.y);
    assert.ok(
      distToRed < 0.04,
      `At t=${t.toFixed(2)}s ball must stay at red attacker feet (dist=${distToRed.toFixed(3)})`
    );
    if (t >= 30.2) {
      assert.ok(
        f.ball.y >= 0.535 && f.ball.y <= 0.625,
        `At t=${t.toFixed(2)}s ball Y (${f.ball.y.toFixed(3)}) must stay outside 4-man wall`
      );
      const distToCm = Math.hypot(f.ball.x - cm.x, f.ball.y - cm.y);
      assert.ok(distToCm > 0.05, `At t=${t.toFixed(2)}s ball must NEVER snap back to golden CM`);
    }
  }
});

test('choreography 3D: Scene 6 crane pull-up (~68deg) + vertical 3D spotlight cones + continuous camera breathing', () => {
  const finale = evaluateMaydanFrame(39.4);
  assert.equal(finale.sceneIndex, 5);
  assert.equal(finale.topCallout, 'التزام الأطراف');
  assert.ok(finale.camera.pitchDeg >= 64, 'Scene 6 pulls up to drone crane angle (~68deg)');
  assert.ok(finale.spotlightConeStrength > 0.5, 'Vertical 3D spotlight cones rise from LW & RW');

  // Verify continuous camera breathing guarantees zero static frames
  const a = evaluateMaydanFrame(6.0);
  const b = evaluateMaydanFrame(6.8);
  assert.ok(
    a.camera.yawDeg !== b.camera.yawDeg || a.camera.pitchDeg !== b.camera.pitchDeg,
    'Camera must continuously breathe with zero static stretches'
  );
});

test('audioEngine: trims leading & trailing silence and schedules dynamic SceneSchedule SFX cues', () => {
  const ch = new Float32Array(2000);
  for (let i = 0; i < 600; i++) ch[i] = 0.005 * Math.sin(i);
  for (let i = 600; i < 1200; i++) ch[i] = i % 2 === 0 ? 0.25 : -0.25;
  for (let i = 1200; i < 2000; i++) ch[i] = 0.004 * Math.sin(i);

  const leadIdx = findLeadingSilenceEndIndex([ch], 0.015, 0);
  assert.equal(leadIdx, 600);
  const trailIdx = findTrailingSilenceStartIndex([ch], 0.015, 0, leadIdx);
  assert.equal(trailIdx, 1200);

  // Dynamic schedule built from arbitrary stitched scene clip durations
  const durs: [number, number, number, number, number, number] = [3.2, 4.5, 5.1, 4.8, 5.4, 4.0];
  const schedule = buildStitchedScheduleFromDurations(durs);
  const cues = buildScheduledSfx(schedule);

  const s1Cut = cues.find((c) => c.id === 's1-cut-warning');
  const s2Freeze = cues.find((c) => c.id === 's2-freeze-thud');
  const s3Rewind = cues.find((c) => c.id === 's3-rewind-whoosh');
  const s4Whoosh = cues.find((c) => c.id === 's4-triangle-whoosh');
  const s4Shot = cues.find((c) => c.id === 's4-shot');
  const s5Warn = cues.find((c) => c.id === 's5-warning-pulse');
  const s5Wall = cues.find((c) => c.id === 's5-wall-lock-snap');

  assert.ok(s1Cut && Math.abs(s1Cut.timeSec - (schedule.scenes[0]!.startSec + 0.55 * durs[0])) < 1e-3);
  assert.ok(s2Freeze && Math.abs(s2Freeze.timeSec - (schedule.scenes[1]!.startSec + 0.62 * durs[1])) < 1e-3);
  assert.ok(s3Rewind && Math.abs(s3Rewind.timeSec - schedule.scenes[2]!.startSec) < 1e-3);
  assert.ok(s4Whoosh && Math.abs(s4Whoosh.timeSec - (schedule.scenes[3]!.startSec + 0.35 * durs[3])) < 1e-3);
  assert.ok(s4Shot && Math.abs(s4Shot.timeSec - (schedule.scenes[3]!.startSec + 0.85 * durs[3])) < 1e-3);
  assert.ok(s5Warn && Math.abs(s5Warn.timeSec - (schedule.scenes[4]!.startSec + 0.28 * durs[4])) < 1e-3);
  assert.ok(s5Wall && Math.abs(s5Wall.timeSec - (schedule.scenes[4]!.startSec + 0.58 * durs[4])) < 1e-3);

  const crossed = findCrossedSfxCues(
    schedule.scenes[2]!.startSec - 0.05,
    schedule.scenes[2]!.startSec + 0.05,
    cues
  );
  assert.equal(crossed.length, 1);
  assert.equal(crossed[0]!.type, 'tapeRewindWhoosh');
});

test('ttsClient: decodes raw 16-bit PCM, trims ONLY outer dead silence (35ms margins) preserving internal pauses, resamples 1.00x to 48kHz, and encodes WAV', () => {
  assert.equal(MAYDAN_TTS_VOICES.length, 4);
  assert.equal(MAYDAN_TTS_VOICES[0]?.id, 'Fenrir');
  assert.equal(TARGET_AUDIO_SAMPLE_RATE, 48000);
  assert.equal(CLIP_EDGE_SILENCE_THRESHOLD, 0.01);
  assert.equal(CLIP_EDGE_MARGIN_SEC, 0.035);
  assert.equal(INTER_SCENE_BREATH_SEC, 0.20);
  assert.equal(OUTRO_BREATH_SEC, 0.35);
  assert.equal(TRAILING_BREATH_SEC, 0.35);
  assert.equal(DEFAULT_SCENE_SCRIPTS.length, 6);
  assert.ok(DEFAULT_AI_VOICEOVER_SCRIPT.includes('بالملعب السباعي'));

  // Build 24kHz PCM: 400ms dead lead + 500ms tone + 350ms INTERNAL natural pause + 500ms tone + 1500ms dead trail
  const sr = 24000;
  const leadCount = Math.round(sr * 0.4);
  const toneACount = Math.round(sr * 0.5);
  const internalPauseCount = Math.round(sr * 0.35);
  const toneBCount = Math.round(sr * 0.5);
  const trailCount = Math.round(sr * 1.5);
  const totalSamples = leadCount + toneACount + internalPauseCount + toneBCount + trailCount;
  const pcmBuf = new ArrayBuffer(totalSamples * 2);
  const pcmView = new DataView(pcmBuf);

  let cursor = 0;
  for (let i = 0; i < leadCount; i++, cursor++) {
    pcmView.setInt16(cursor * 2, Math.round(0.004 * 32767 * Math.sin(i)), true);
  }
  for (let i = 0; i < toneACount; i++, cursor++) {
    pcmView.setInt16(cursor * 2, Math.round(0.5 * 32767 * Math.sin((2 * Math.PI * 440 * i) / sr)), true);
  }
  for (let i = 0; i < internalPauseCount; i++, cursor++) {
    pcmView.setInt16(cursor * 2, Math.round(0.002 * 32767 * Math.sin(i)), true);
  }
  for (let i = 0; i < toneBCount; i++, cursor++) {
    pcmView.setInt16(cursor * 2, Math.round(0.5 * 32767 * Math.sin((2 * Math.PI * 330 * i) / sr)), true);
  }
  for (let i = 0; i < trailCount; i++, cursor++) {
    pcmView.setInt16(cursor * 2, Math.round(0.003 * 32767 * Math.sin(i)), true);
  }

  const base64 = Buffer.from(pcmBuf).toString('base64');
  const decodedBytes = decodeBase64ToBytes(base64);
  assert.equal(decodedBytes.byteLength, totalSamples * 2);

  const floatSamples = pcm16BytesToFloat32(decodedBytes);
  assert.equal(floatSamples.length, totalSamples);
  assert.ok(Math.abs(floatSamples[leadCount + 10] ?? 0) > 0.1, 'Tone samples decode accurately');

  const { trimmed, trimmedLeadingSec, trimmedTrailingSec } = trimClipEdgesFloat32(
    floatSamples,
    sr,
    CLIP_EDGE_SILENCE_THRESHOLD,
    CLIP_EDGE_MARGIN_SEC
  );
  // 0.40s lead minus 0.035s margin = ~0.365s trimmed
  assert.ok(
    trimmedLeadingSec > 0.35 && trimmedLeadingSec < 0.38,
    `Expected ~0.365s trimmed leading silence keeping 35ms margin, got ${trimmedLeadingSec}`
  );
  // 1.50s trail minus 0.035s margin = ~1.465s trimmed
  assert.ok(
    trimmedTrailingSec > 1.44 && trimmedTrailingSec < 1.49,
    `Expected ~1.465s trimmed trailing silence keeping 35ms margin, got ${trimmedTrailingSec}`
  );
  // Internal 350ms pause MUST remain 100% untouched: 1.35s active+internal + 0.07s margins = ~1.42s
  const expectedLen = toneACount + internalPauseCount + toneBCount + Math.round(sr * (CLIP_EDGE_MARGIN_SEC * 2));
  assert.ok(
    Math.abs(trimmed.length - expectedLen) <= 120,
    `Internal speech pause must remain intact (expected ~${expectedLen}, got ${trimmed.length})`
  );

  // Resample 24kHz -> 48kHz at strict 1.00x natural human speed (2x sample count, identical duration)
  const resampled48k = resampleFloat32ToRate(trimmed, sr, TARGET_AUDIO_SAMPLE_RATE);
  assert.equal(resampled48k.length, trimmed.length * 2);

  // Encode valid 44-byte RIFF/WAVE header + 48kHz PCM payload
  const wav = encodeFloat32ToWavBytes(resampled48k, TARGET_AUDIO_SAMPLE_RATE);
  assert.equal(wav.byteLength, 44 + resampled48k.length * 2);
  const headerAscii = (offset: number, len: number) =>
    String.fromCharCode(...wav.slice(offset, offset + len));
  assert.equal(headerAscii(0, 4), 'RIFF');
  assert.equal(headerAscii(8, 4), 'WAVE');
  assert.equal(headerAscii(12, 4), 'fmt ');
  assert.equal(headerAscii(36, 4), 'data');
  const wavView = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(wavView.getUint16(20, true), 1); // PCM format
  assert.equal(wavView.getUint16(22, true), 1); // Mono
  assert.equal(wavView.getUint32(24, true), 48000); // 48kHz
  assert.equal(wavView.getUint16(34, true), 16); // 16-bit
  assert.equal(wavView.getUint32(40, true), resampled48k.length * 2);
});

test('ttsClient + beats: stitchSceneClipsFloat32 builds 48kHz master buffer with 0.20s gaps, 0.35s outro, and exact window locks', () => {
  const sr = TARGET_AUDIO_SAMPLE_RATE;
  const clipSecs: [number, number, number, number, number, number] = [3.0, 4.2, 5.0, 4.5, 5.2, 3.8];
  const clips = clipSecs.map((sec, idx) => {
    const arr = new Float32Array(Math.round(sr * sec));
    const freq = 220 + idx * 35;
    for (let i = 0; i < arr.length; i++) {
      arr[i] = 0.35 * Math.sin((2 * Math.PI * freq * i) / sr);
    }
    return arr;
  }) as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];

  const stitched = stitchSceneClipsFloat32(clips, sr, INTER_SCENE_BREATH_SEC, OUTRO_BREATH_SEC);
  assert.equal(stitched.sampleRate, 48000);
  assert.equal(stitched.waveformPeaks.length, 120);

  const sch = stitched.schedule;
  assert.equal(sch.scenes[0]!.startSec, 0);
  for (let i = 0; i < 6; i++) {
    const dur = stitched.clipDurationsSec[i]!;
    assert.ok(Math.abs(dur - clipSecs[i]!) < 1e-4);
    assert.ok(Math.abs(sch.scenes[i]!.endSec - (sch.scenes[i]!.startSec + dur)) < 1e-5);
    if (i < 5) {
      assert.ok(
        Math.abs(sch.scenes[i + 1]!.startSec - (sch.scenes[i]!.endSec + INTER_SCENE_BREATH_SEC)) < 1e-5
      );
    }
  }
  assert.ok(Math.abs(sch.totalDurationSec - (sch.scenes[5]!.endSec + OUTRO_BREATH_SEC)) < 1e-5);
  assert.ok(Math.abs(stitched.stitched.length / sr - sch.totalDurationSec) < 1e-4);

  // Verify resolveSceneWindow tracks spoken clip progress 0..1 and holds p=1 during 0.20s breath gap
  const s2 = sch.scenes[1]!;
  const midWin = resolveSceneWindow((s2.startSec + s2.endSec) / 2, sch);
  assert.equal(midWin.sceneIndex, 1);
  assert.ok(Math.abs(midWin.localProgress - 0.5) < 1e-3);

  const gapWin = resolveSceneWindow(s2.endSec + 0.1, sch);
  assert.equal(gapWin.sceneIndex, 1);
  assert.equal(gapWin.localProgress, 1);

  const s3Win = resolveSceneWindow(sch.scenes[2]!.startSec + 0.001, sch);
  assert.equal(s3Win.sceneIndex, 2);
  assert.ok(s3Win.localProgress < 0.01);

  // Schedule sync offset and beatEnds conversion stay consistent
  const shiftedSch = applySyncOffsetToSchedule(sch, 0.2);
  assert.equal(shiftedSch.totalDurationSec, sch.totalDurationSec);
  const endsTuple = scheduleToBeatEnds(sch);
  assert.equal(endsTuple[5], Number(sch.totalDurationSec.toFixed(3)));

  // Hardware AudioContext clock calculation has zero RAF dt drift
  const t0 = computeAudioClockTime(12.5, 12.5, 4.2, 0.0);
  const t1 = computeAudioClockTime(15.25, 12.5, 4.2, 0.0);
  const tShifted = computeAudioClockTime(15.25, 12.5, 4.2, -0.15);
  assert.equal(t0, 4.2);
  assert.equal(t1, 6.95);
  assert.ok(Math.abs(tShifted - 6.8) < 1e-9);
});

test('5v5 1-2-1 Moving Diamond Masterpiece: 7 phases (38s, exact 0.08/0.21/0.34/0.47/0.71/0.89/1.00), sleek hollow 5v5 tokens with Arabic labels, strict color discipline & Golden Rule Banner', () => {
  assert.equal(PRESET_LIST.length, 5);
  const p5 = MAYDAN_PRESETS['5v5-121'];
  assert.equal(p5.defaultTotalDurationSec, 38.0);
  assert.equal(p5.scenes.length, 7);
  assert.deepEqual(PRESET_5V5_BEAT_ENDS, [3.04, 7.98, 12.92, 17.86, 26.98, 33.82, 38.0]);
  assert.equal(getTotalDuration(PRESET_5V5_BEAT_ENDS), 38.0);

  // Multi-aspect projection keeps pitch centered inside 9:16, 4:5, and 16:9
  const cam = { pitchDeg: 52, yawDeg: 0, zoom: 1.0, panX: 0.5, panY: 0.5 };
  for (const ar of Object.values(ASPECT_RATIO_CONFIGS)) {
    const center = project3D(0.5, 0.5, 0, cam, { width: ar.width, height: ar.height });
    assert.ok(Math.abs(center.sx - ar.width / 2) < 2, `Center X should align in ${ar.id}`);
    assert.ok(center.sy > 0 && center.sy < ar.height, `Center Y should stay inside viewport for ${ar.id}`);
  }

  // Phase 1 [0.00–0.08] (0:00–0:03.04): Contrast Hook — close low-angle gold diamond (0.00–0.04) -> 2v1 crimson counter on isolated مدافع (0.04–0.08)
  const p1Ctrl = evaluateMaydan5v5Frame(0.6);
  assert.equal(p1Ctrl.sceneIndex, 0);
  assert.equal(p1Ctrl.presetPitchType, '5v5');
  assert.equal(p1Ctrl.grassWatermarkText, '1-2-1');
  assert.equal(p1Ctrl.topCallout, 'سيطرة أو مرتدة! ❌');
  assert.ok(p1Ctrl.camera.pitchDeg <= 45 && p1Ctrl.camera.zoom >= 1.15, 'Frame 1 starts close & punchy low-angle');
  const p1Gold = p1Ctrl.tokens.filter((t) => t.team === 'gold');
  const p1Opp = p1Ctrl.tokens.filter((t) => t.team === 'opponent');
  assert.equal(p1Gold.length, 5);
  assert.equal(p1Opp.length, 5);
  assert.deepEqual(p1Gold.map((t) => t.label), ['GK', 'DEF', 'RW', 'LW', 'ST']);
  assert.ok(p1Gold.every((t) => !t.aboveLabel && !t.hollowStyle), 'Gold 5v5 tokens match 7v7 solid dark-gold 3D pucks with inside labels');
  assert.ok(p1Opp.every((t) => t.metallicSlate === true && !t.hollowStyle && t.dangerLevel === 0 && t.dangerRing === 0), 'Opponent 5v5 tokens are solid matte metallic slate-gray/silver pucks without red rims');

  const p1Chaos = evaluateMaydan5v5Frame(2.2);
  assert.equal(p1Chaos.topCalloutTone, 'red');
  assert.ok(p1Chaos.tokens.find((t) => t.label === 'DEF')!.dangerRing >= 0.88, 'Isolated DEF has pulsing red danger halo');
  assert.ok(p1Chaos.arrows.some((a) => a.color === 'red'), 'Crisp crimson counter arrow during Phase 1 chaos cut');

  // Phase 2 [0.08–0.21]: Base 1-2-1 Structure + gold diamond tethers
  const p2 = evaluateMaydan5v5Frame(7.2);
  assert.equal(p2.sceneIndex, 1);
  assert.equal(p2.topCallout, 'التمركز الأساسي 1-2-1 💎');
  assert.equal(p2.polygons.length, 1);
  assert.equal(p2.arrows.length, 0, 'Phase 2 has zero arrow clutter');

  // Phase 3 [0.21–0.34]: Static Freezing -> 3 dashed red blocked pass lines ('مقفول ❌') -> intercept red gap
  const p3Blocked = evaluateMaydan5v5Frame(9.8);
  assert.equal(p3Blocked.sceneIndex, 2);
  assert.equal(p3Blocked.topCallout, 'الغلط القاتل: التجمّد ❌');
  assert.equal(p3Blocked.lines.filter((l) => l.color === 'red' && l.dashed).length, 3, '3 dashed red blocked lanes from DEF');
  assert.ok(p3Blocked.turfBadges.some((b) => b.text.includes('مقفول')));
  const p3Intercept = evaluateMaydan5v5Frame(12.2);
  assert.ok(p3Intercept.zoneBoxes?.some((zb) => zb.tone === 'red'), 'Exposed red gap flashes after forced pass interception');

  // Phase 4 [0.34–0.47]: The Moving Diamond — whole diamond shifts right together with emerald balance glow
  const p4Early = evaluateMaydan5v5Frame(14.0);
  const p4Late = evaluateMaydan5v5Frame(17.2);
  assert.equal(p4Early.sceneIndex, 3);
  assert.equal(p4Early.topCallout, 'السر: المعيّن المتحرّك 🎯');
  const defEarly = p4Early.tokens.find((t) => t.label === 'DEF')!;
  const defLate = p4Late.tokens.find((t) => t.label === 'DEF')!;
  const lwEarly = p4Early.tokens.find((t) => t.label === 'LW')!;
  const lwLate = p4Late.tokens.find((t) => t.label === 'LW')!;
  assert.ok(defLate.x > defEarly.x + 0.08 && lwLate.x > lwEarly.x + 0.08, 'Entire gold diamond shifts right together');
  assert.ok((defLate.emeraldHalo ?? 0) > 0.3, 'Subtle emerald balance glow active on moving diamond');

  // Phase 5 [0.47–0.71]: Part A (width + gold triangle + emerald rear-protection arc) & Part B (pull + gold space + emerald layoff + finish)
  const p5A = evaluateMaydan5v5Frame(22.0);
  assert.equal(p5A.sceneIndex, 4);
  assert.equal(p5A.topCallout, 'الهجوم: عرض + مثلثات ⚽');
  assert.equal(p5A.polygons.length, 1, 'Glowing gold passing triangle connects مدافع–يمين–مهاجم');
  assert.ok(p5A.shieldArc && p5A.shieldArc.color === 'emerald' && p5A.shieldArc.opacity > 0.4, 'Emerald rear-protection arc behind مدافع');
  const p5B = evaluateMaydan5v5Frame(25.7);
  assert.equal(p5B.topCallout, 'فتح العمق والمساحة البعيدة ✅');
  assert.ok(p5B.zoneBoxes?.some((zb) => zb.tone === 'gold'), 'Radiant gold central space zone blooms when مهاجم pulls wide');
  assert.ok(p5B.arrows.some((a) => a.color === 'emerald'), 'Soft emerald layoff pass arrow inside to يسار');

  // Phase 6 [0.71–0.89]: Part A (isolated مدافع red corridor) -> Part B (far-side يسار turns corridor emerald + dead-gray opponent pass lane)
  const p6Danger = evaluateMaydan5v5Frame(27.8);
  assert.equal(p6Danger.sceneIndex, 5);
  assert.equal(p6Danger.topCallout, 'خطر التحول: عزل المدافع ⚠️');
  assert.ok(p6Danger.zoneBoxes?.some((zb) => zb.tone === 'red'), 'Wide red central corridor on turnover');
  const p6Sol = evaluateMaydan5v5Frame(32.8);
  assert.equal(p6Sol.topCallout, 'الحل الدفاعي السريع 🛡️');
  assert.ok(p6Sol.zoneBoxes?.some((zb) => zb.tone === 'emerald'), 'Central corridor turns emerald green when يسار tucks inside');
  assert.ok(p6Sol.lines.some((l) => l.color === 'gray' && l.dashed), 'Opponent inside/backward pass lane turns dead gray');

  // Phase 7 [0.89–1.00]: High-Save Final Rule — slow orbit over balanced diamond + 2-line upper-rule-banner
  const p7 = evaluateMaydan5v5Frame(36.8);
  assert.equal(p7.sceneIndex, 6);
  assert.equal(p7.topCallout, 'قاعدة 1-2-1 الذهبية 📌');
  assert.ok(p7.saveCard && p7.saveCard.placement === 'upper-rule-banner' && p7.saveCard.opacity > 0.85);
  assert.deepEqual(
    p7.saveCard.ruleLines,
    [
      { text: 'وسّع المثلث بالهجوم ⚽', tone: 'gold' },
      { text: 'ضمّ العمق بأول ثانية تحوّل 🛡️', tone: 'emerald' },
    ]
  );
  assert.equal(p7.polygons.length, 1, 'Glowing Gold 1-2-1 Diamond stays unobstructed below Golden Rule Banner');

  // 7-phase SFX cue builder and 7-clip TTS stitcher work seamlessly
  const cues5v5 = buildScheduledSfx(PRESET_5V5_BEAT_ENDS, '5v5-121');
  assert.ok(cues5v5.some((c) => c.type === 'refereeFreezeThud'));
  assert.ok(cues5v5.some((c) => c.type === 'wallLockSnap'));
  assert.ok(cues5v5.some((c) => c.type === 'cardPop'));

  const sr = TARGET_AUDIO_SAMPLE_RATE;
  const sevenClips = Array.from({ length: 7 }, () => new Float32Array(sr * 2));
  const stitched7 = stitchSceneClipsFloat32(sevenClips, sr, INTER_SCENE_BREATH_SEC, OUTRO_BREATH_SEC);
  assert.equal(stitched7.schedule.scenes.length, 7);
  assert.equal(stitched7.clipDurationsSec.length, 7);
});

test('single-call TTS: combineSceneScriptsForSingleTts, spelled-out Arabic numbers, computeScriptSplitRatios, and 7-phase 5v5 pause alignment', () => {
  const p7 = MAYDAN_PRESETS['7v7-231'];
  const p5 = MAYDAN_PRESETS['5v5-121'];

  const combined7 = combineSceneScriptsForSingleTts(p7.defaultScripts);
  assert.equal(combined7.split('\n').length, 6);
  for (const line of p7.defaultScripts) {
    assert.ok(combined7.includes(line.trim()), 'Combined 7v7 script must contain every scene line');
  }

  const combined5 = combineSceneScriptsForSingleTts(p5.defaultScripts);
  assert.equal(combined5.split('\n').length, 7);
  assert.ok(combined5.includes('واحد اثنين واحد'), '5v5 TTS script must use spelled-out Arabic numbers');
  assert.ok(!combined5.includes('1-2-1'), '5v5 TTS script should not contain raw hyphenated digits');
  for (const line of p5.defaultScripts) {
    assert.ok(combined5.includes(line.trim()), 'Combined 5v5 script must contain every phase line');
  }

  const ratios7 = computeScriptSplitRatios(p7.defaultScripts, p7.splitRatios);
  assert.equal(ratios7.length, 5);
  for (let i = 0; i < ratios7.length; i++) {
    assert.ok(ratios7[i]! > 0 && ratios7[i]! < 1);
    if (i > 0) assert.ok(ratios7[i]! > ratios7[i - 1]!, '7v7 split ratios must strictly increase');
  }

  const ratios5 = computeScriptSplitRatios(p5.defaultScripts, p5.splitRatios);
  assert.equal(ratios5.length, 6);
  for (let i = 0; i < ratios5.length; i++) {
    assert.ok(ratios5[i]! > 0 && ratios5[i]! < 1);
    if (i > 0) assert.ok(ratios5[i]! > ratios5[i - 1]!, '5v5 split ratios must strictly increase');
  }

  // Synthesize a single continuous 38s 7-phase voiceover with natural 0.28s pauses near script-weighted splits
  const sr = 16000;
  const totalSec = 38.0;
  const pauseCenters = ratios5.map((r) => Number((r * totalSec).toFixed(2)));
  const samples = new Float32Array(sr * totalSec);
  for (let i = 0; i < samples.length; i++) {
    const t = i / sr;
    const inPause = pauseCenters.some((pc) => Math.abs(t - pc) < 0.14);
    samples[i] = inPause ? 0.001 * Math.sin(i) : 0.4 * Math.sin(2 * Math.PI * 210 * t);
  }

  const aligned = analyzeSpeechPausesAndWaveform(samples, sr, 120, ratios5);
  assert.equal(aligned.beatEnds.length, 7);
  assert.equal(aligned.beatEnds[6], totalSec);
  for (let i = 0; i < 6; i++) {
    assert.ok(
      Math.abs(aligned.beatEnds[i]! - pauseCenters[i]!) < 0.25,
      `5v5 phase ${i + 1} boundary (${aligned.beatEnds[i]}s) should snap near ${pauseCenters[i]}s`
    );
  }
});

test('5v5 polish & locks: pitch-preserving speed scaling, zero Phase 1 edge clipping, Reels safe zone, dark obsidian pitch, and Voice Speed Slider bounds', () => {
  // 1. Pitch-preserving time-scaling yields exact effective duration & preserves signal energy
  const sr = TARGET_AUDIO_SAMPLE_RATE;
  const origSec = 2.0;
  const origSamples = new Float32Array(sr * origSec);
  for (let i = 0; i < origSamples.length; i++) {
    origSamples[i] = 0.5 * Math.sin((2 * Math.PI * 220 * i) / sr);
  }
  const scaled = timeScalePitchPreservingFloat32(origSamples, sr, 1.22);
  const expectedLen = Math.round(origSamples.length / 1.22);
  assert.ok(Math.abs(scaled.length - expectedLen) <= 2, `Expected ~${expectedLen} samples, got ${scaled.length}`);
  let rmsSum = 0;
  for (let i = 0; i < scaled.length; i++) rmsSum += scaled[i]! * scaled[i]!;
  const scaledRms = Math.sqrt(rmsSum / scaled.length);
  assert.ok(scaledRms > 0.25 && scaledRms < 0.45, `Scaled audio RMS (${scaledRms}) should remain close to source`);

  assert.equal(resolveTargetPlaybackRate(40.5, 1.22, 34.6), 1.22);
  const slowTakeRate = resolveTargetPlaybackRate(48.0, 1.22, 34.6);
  assert.ok(slowTakeRate > 1.22 && slowTakeRate <= 1.48);
  assert.ok(48.0 / slowTakeRate <= 34.7);

  // Pause compactor trims a 0.60s internal dead gap down to ~0.14s while keeping speech intact
  const pauseTest = new Float32Array(sr * 2.0);
  for (let i = 0; i < pauseTest.length; i++) {
    const t = i / sr;
    pauseTest[i] = t >= 0.7 && t <= 1.3 ? 0 : 0.4 * Math.sin(2 * Math.PI * 200 * t);
  }
  const compacted = compactLongPausesFloat32(pauseTest, sr, 0.28, 0.14);
  const compactedSec = compacted.length / sr;
  assert.ok(
    compactedSec > 1.45 && compactedSec < 1.65,
    `Compacted 2.0s audio with 0.60s pause should land near 1.54s, got ${compactedSec.toFixed(3)}s`
  );

  // 2. Phase 7 Golden Rule Banner SFX fires cleanly inside Phase 7 (~35.66s on canonical 38s schedule)
  const cues = buildScheduledSfx(PRESET_5V5_BEAT_ENDS, '5v5-121');
  const cardCue = cues.find((c) => c.id === '5v5-p7-banner');
  assert.ok(cardCue, '5v5-p7-banner cue must exist');
  assert.ok(
    Math.abs(cardCue.timeSec - (33.82 + 4.18 * 0.44)) < 0.05,
    `Expected banner cue at ~35.66s, got ${cardCue.timeSec}`
  );

  // 3. Phase 1 chaos cut keeps ALL 4 corners of the pulsing red 2v1 danger box inside 1080x1920 with zero edge clipping
  const vp = { width: 1080, height: 1920 };
  for (const t of [1.7, 2.2, 2.8]) {
    const frame = evaluateMaydan5v5Frame(t);
    const redBox = frame.zoneBoxes?.find((zb) => zb.tone === 'red');
    assert.ok(redBox, `Red danger box must exist at t=${t}`);
    const cam = frame.camera;
    const corners: [number, number][] = [
      [redBox.xMin, redBox.yMin],
      [redBox.xMax, redBox.yMin],
      [redBox.xMax, redBox.yMax],
      [redBox.xMin, redBox.yMax],
    ];
    for (const [cx, cy] of corners) {
      const pt = project3D(cx, cy, 0, cam, vp);
      assert.ok(
        pt.sx >= 24 && pt.sx <= vp.width - 24,
        `Phase 1 red box corner (${cx},${cy}) at t=${t} projected sx=${pt.sx.toFixed(1)} outside safe width [24, 1056]`
      );
    }
  }

  // 4. Instagram Reels safe zone raises bottom captions & watermark for 5v5 while leaving 7v7 untouched
  const safe5 = computeReelsSafeZones(1920, true, true);
  const safe7 = computeReelsSafeZones(1920, false, true);
  assert.ok(safe7.subtitleY - safe5.subtitleY >= 90, '5v5 subtitle must be raised >= 90px vs 7v7');
  assert.ok(safe7.watermarkY - safe5.watermarkY >= 90, '5v5 watermark must be raised >= 90px vs 7v7');
  assert.ok(1920 - safe5.watermarkY >= 1920 * 0.12, '5v5 watermark must leave >= 12% Reels safe bottom clearance');

  // 5. Strict MP4 effective export duration calculation (audioBuffer.duration / playbackRate)
  assert.equal(computeEffectiveExportDuration(41.48, 1.22), 34);
  assert.equal(computeEffectiveExportDuration(38.0, 1.0), 38.0);

  // 6. Dark obsidian matte pitch surface palette (zero green tints)
  assert.equal(PITCH_SURFACE_PALETTE.studioBg, '#050608');
  assert.equal(PITCH_SURFACE_PALETTE.stripeEven, '#0D0F12');
  assert.equal(PITCH_SURFACE_PALETTE.stripeOdd, '#13161B');
  assert.equal(PITCH_SURFACE_PALETTE.lineStroke, 'rgba(255, 255, 255, 0.25)');

  // 7. Manual Voice Speed Slider bounds (0.80x..1.40x, step 0.05, default 1.00x) & schedule scaling
  assert.equal(MIN_VOICE_SPEED, 0.8);
  assert.equal(MAX_VOICE_SPEED, 1.4);
  assert.equal(VOICE_SPEED_STEP, 0.05);
  assert.equal(DEFAULT_VOICE_SPEED, 1.0);
  assert.equal(clampVoiceSpeed(0.5), 0.8);
  assert.equal(clampVoiceSpeed(2.0), 1.4);
  assert.equal(clampVoiceSpeed(1.25), 1.25);

  const base5 = scheduleFromBeatEnds(PRESET_5V5_BEAT_ENDS);
  const faster = scaleScheduleBySpeed(base5, 1.25);
  assert.equal(faster.totalDurationSec, 30.4); // 38.0 / 1.25
  assert.equal(faster.scenes[0]!.endSec, 2.432); // 3.04 / 1.25 = 2.432
  const slower = scaleScheduleBySpeed(base5, 0.8);
  assert.equal(slower.totalDurationSec, 47.5); // 38.0 / 0.80
  const scaledBeats = scaleBeatEndsBySpeed(PRESET_5V5_BEAT_ENDS, 1.25);
  assert.equal(scaledBeats[6], 30.4);
});

test('Project 001 — Blind-Side Movement (34s, 6 scenes): non-living geometric hex-prisms, dark green turf isolation, blind-side & offside math, end-only MAYDAN mark, cover frame & SFX', () => {
  const preset = MAYDAN_PRESETS['blind-side-001'];
  assert.equal(preset.defaultTotalDurationSec, 34.0);
  assert.equal(preset.scenes.length, 6);
  assert.deepEqual(PRESET_BLINDSIDE_BEAT_ENDS, [3.0, 8.0, 14.0, 21.0, 27.0, 34.0]);
  assert.ok(preset.publishMeta);
  assert.equal(preset.publishMeta.coverHeadline, 'فلت من الرقابة بدون مراوغة!');
  assert.equal(
    preset.publishMeta.pinnedComment,
    'عندك زميل بيضل واقف تحت رقابة المدافع؟ شاركه هالفكرة.'
  );

  // Dark green realistic stadium turf palette exists separately from obsidian matte palette
  assert.equal(TACTICAL_TURF_PALETTE.stripeEven, '#0B2A1A');
  assert.equal(TACTICAL_TURF_PALETTE.stripeOdd, '#0F3622');
  assert.equal(PITCH_SURFACE_PALETTE.stripeEven, '#0D0F12');
  assert.equal(evaluateMaydanFrame(1.0).pitchTheme, undefined);
  assert.equal(evaluateMaydan5v5Frame(1.0).pitchTheme, undefined);

  // Helper to compute smallest angular distance in radians (0..PI)
  const angleDiff = (a: number, b: number) => {
    let d = Math.abs(a - b) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    return d;
  };

  // Scene 1 (00:00–00:03): Hook — NO MAYDAN watermark, realistic turf, geometric hex-prisms
  const s1 = evaluateMaydanBlindSideFrame(1.2);
  assert.equal(s1.sceneIndex, 0);
  assert.equal(s1.topCallout, 'قريب منك… بس مو منتبه إلك!');
  assert.equal(s1.pitchTheme, 'tactical-turf');
  assert.equal(s1.realisticSoccerBall, true);
  assert.equal(s1.watermarkOpacity, 0, 'Scene 1 must NOT show MAYDAN watermark');
  assert.ok(
    s1.tokens.every((t) => t.geometricShape === 'hex-prism'),
    'All tokens must be geometric non-living 3D hex-prisms'
  );

  // Scene 2 (00:03–00:08): Position — attention sector cone + blind-side angle > 100deg + strictly onside
  const s2 = evaluateMaydanBlindSideFrame(5.6);
  assert.equal(s2.sceneIndex, 1);
  assert.equal(s2.topCallout, 'الموقع يصنع الفرق');
  assert.equal(s2.watermarkOpacity, 0);
  assert.ok((s2.visionCones?.length ?? 0) >= 1, 'Defender #4 attention sector cone must render');
  const def4S2 = s2.tokens.find((t) => t.label === '4')!;
  const cb5S2 = s2.tokens.find((t) => t.label === '5')!;
  const att10S2 = s2.tokens.find((t) => t.label === '10')!;
  const angle4to10 = Math.atan2(att10S2.y - def4S2.y, att10S2.x - def4S2.x);
  assert.ok(
    angleDiff(def4S2.facingRad, angle4to10) > 1.75,
    `Attacker #10 must be strictly in Defender #4 blind side (diff=${angleDiff(def4S2.facingRad, angle4to10).toFixed(2)} rad)`
  );
  assert.ok(att10S2.y >= cb5S2.y, 'Attacker #10 must remain strictly onside behind CB #5 line');

  // Scene 3 (00:08–00:14): Timing — #7 carries ball, #4 rotates attention cone toward ball, #10 holds patience onside
  const s3Early = evaluateMaydanBlindSideFrame(9.0);
  const s3Late = evaluateMaydanBlindSideFrame(13.2);
  assert.equal(s3Early.sceneIndex, 2);
  assert.equal(s3Early.topCallout, 'لا تتحرك مبكراً');
  assert.equal(s3Late.watermarkOpacity, 0);
  const att10S3E = s3Early.tokens.find((t) => t.label === '10')!;
  const att10S3L = s3Late.tokens.find((t) => t.label === '10')!;
  const cb5S3L = s3Late.tokens.find((t) => t.label === '5')!;
  const carrier7E = s3Early.tokens.find((t) => t.label === '7')!;
  const carrier7L = s3Late.tokens.find((t) => t.label === '7')!;
  assert.ok(
    Math.hypot(carrier7L.x - carrier7E.x, carrier7L.y - carrier7E.y) > 0.08,
    'Ball carrier #7 must advance across half-space'
  );
  assert.ok(
    Math.hypot(att10S3L.x - att10S3E.x, att10S3L.y - att10S3E.y) < 0.03,
    'Attacker #10 must hold position patiently without starting early'
  );
  assert.ok(att10S3L.y >= cb5S3L.y, 'Attacker #10 remains strictly onside throughout Scene 3');

  // Scene 4 (00:14–00:21): Diagonal Movement — progressive gold curved arrow + emerald open space
  const s4Start = evaluateMaydanBlindSideFrame(14.5);
  const s4End = evaluateMaydanBlindSideFrame(19.8);
  assert.equal(s4Start.sceneIndex, 3);
  assert.equal(s4End.topCallout, 'الانطلاق القطري');
  assert.equal(s4End.watermarkOpacity, 0);
  const att10S4Start = s4Start.tokens.find((t) => t.label === '10')!;
  const att10S4End = s4End.tokens.find((t) => t.label === '10')!;
  assert.ok(
    att10S4End.x < att10S4Start.x - 0.06 && att10S4End.y < att10S4Start.y - 0.08,
    'Attacker #10 must burst diagonally inward and forward into open space'
  );
  assert.ok(s4End.arrows.some((a) => a.color === 'gold'), 'Glowing gold diagonal trajectory arrow renders');
  assert.ok(s4End.zoneBoxes?.some((zb) => zb.tone === 'emerald'), 'Emerald open space illuminates');

  // Scene 5 (00:21–00:27): Pass Into Space — weighted through-ball ahead of #10 into emerald zone
  const s5Mid = evaluateMaydanBlindSideFrame(23.5);
  const s5End = evaluateMaydanBlindSideFrame(26.4);
  assert.equal(s5Mid.sceneIndex, 4);
  assert.equal(s5Mid.topCallout, 'مرّر للمساحة');
  assert.equal(s5End.watermarkOpacity, 0);
  const att10S5End = s5End.tokens.find((t) => t.label === '10')!;
  assert.ok(
    Math.hypot(s5End.ball.x - att10S5End.x, s5End.ball.y - att10S5End.y) < 0.07,
    'Weighted through-ball meets #10 cleanly in stride inside emerald space'
  );

  // Scene 6 (00:27–00:34): Payoff — formula card + small refined MAYDAN watermark fades in ONLY at end
  const s6Early = evaluateMaydanBlindSideFrame(27.5);
  const s6Final = evaluateMaydanBlindSideFrame(33.4);
  assert.equal(s6Early.sceneIndex, 5);
  assert.equal(s6Final.topCallout, 'المكان + التوقيت = مساحة');
  assert.ok(
    s6Final.saveCard && s6Final.saveCard.opacity > 0.85,
    'Final payoff formula card renders cleanly at end of Scene 6'
  );
  assert.equal(s6Final.watermarkText, 'MAYDAN');
  assert.ok(
    (s6Final.watermarkOpacity ?? 0) > 0.7,
    'Small refined MAYDAN mark appears at the end of Scene 6'
  );

  // Dedicated 9:16 Cover Art frame
  const cover = evaluateBlindSideCoverFrame();
  assert.equal(cover.topCallout, 'فلت من الرقابة بدون مراوغة!');
  assert.equal(cover.pitchTheme, 'tactical-turf');
  assert.equal(cover.realisticSoccerBall, true);
  assert.equal(cover.watermarkText, 'MAYDAN');
  assert.ok((cover.watermarkOpacity ?? 0) > 0.85);
  assert.ok(cover.tokens.every((t) => t.geometricShape === 'hex-prism'));

  // Scheduled SFX cues for blind-side-001
  const cues = buildScheduledSfx(PRESET_BLINDSIDE_BEAT_ENDS, 'blind-side-001');
  assert.ok(cues.length >= 10, 'Blind-side preset schedules scene-synced SFX cues');
  assert.ok(cues.every((c) => c.timeSec >= 0 && c.timeSec <= 34.0));
  assert.ok(cues.some((c) => c.id === 'bs-s4-burst-whoosh'));
  assert.ok(cues.some((c) => c.id === 'bs-s6-formula-pop'));
});

test('Episode 001 (position-001): MAYDAN POSITION INTELLIGENCE — 6 scenes (30.0s), full 6v6 (12 existing discs), existing obsidian pitch, cover shadow escape, 45° half-turn + forward pass to #7, save card & 6v6 debate', () => {
  const ep = MAYDAN_PRESETS['position-001'];
  assert.equal(ep.headerTitle, 'MAYDAN — POSITION INTELLIGENCE — EPISODE 001');
  assert.equal(ep.defaultTotalDurationSec, 30.0);
  assert.equal(ep.scenes.length, 6);
  assert.deepEqual(PRESET_POSITION001_BEAT_ENDS, [2.5, 9.0, 15.5, 22.5, 26.0, 30.0]);
  assert.equal(getTotalDuration(PRESET_POSITION001_BEAT_ENDS), 30.0);
  assert.ok(ep.publishMeta, 'Episode 001 must include publishing metadata');
  assert.equal(ep.publishMeta.coverHeadline, 'ميت تكتيكياً ❌ — ذكاء رقم 6');
  assert.equal(ep.publishMeta.scenePrompts?.length, 6);
  assert.ok(ep.publishMeta.hashtags?.includes('#سداسي'));
  assert.ok(ep.publishMeta.hashtags?.includes('#MAYDAN'));
  assert.ok(ep.publishMeta.pinnedComment.includes('الارتكاز (#6)'));
  assert.ok(ep.publishMeta.caption.includes('6v6'));

  // Scene 1 (0:00.0–0:02.5): Full 6v6 (6 gold + 6 opponent existing circular discs) on existing obsidian pitch
  const s1 = evaluateMaydanPosition001Frame(1.2);
  assert.equal(s1.sceneIndex, 0);
  assert.equal(s1.pitchTheme, undefined, 'Reuses exact existing obsidian pitch (no green grass override)');
  assert.equal(s1.topCallout, 'يطلب الكرة.. لكنه ميت تكتيكياً ❌');
  assert.equal(s1.watermarkOpacity, 0, 'Scene 1 must NOT show watermark');
  const s1Home = s1.tokens.filter((t) => t.team === 'gold');
  const s1Opp = s1.tokens.filter((t) => t.team === 'opponent');
  assert.equal(s1Home.length, 6, 'Home team must have exact 6 discs (2-1-2 + GK)');
  assert.equal(s1Opp.length, 6, 'Opponent team must have exact 6 discs (2-2-1 / 2-1-2 + GK)');
  assert.deepEqual(s1Home.map((t) => t.label), ['1', '4', '5', '6', '7', '9']);
  assert.deepEqual(s1Opp.map((t) => t.label), ['1', '4', '5', '7', '8', '9']);
  assert.ok(s1.tokens.every((t) => !t.geometricShape && !t.hollowStyle), 'Reuses exact existing circular 3D discs');
  assert.ok(s1.visionCones?.some((c) => c.color === 'red'), 'Crimson cover shadow cone must render');
  assert.ok(s1.turfBadges.some((b) => b.text.includes('❌')), 'Shattered red X appears on #6 after 0:00.8');

  // Scene 2 (0:02.5–0:09.0): Intercepted pass at ~0:05.0 + red counter-attack arrow toward Home #1 + rewind at 0:08.7
  const s2Early = evaluateMaydanPosition001Frame(4.0);
  assert.equal(s2Early.sceneIndex, 1);
  assert.equal(s2Early.topCallout, 'فخّ ظل التغطية ❌');
  const s2Counter = evaluateMaydanPosition001Frame(6.8);
  assert.equal(s2Counter.topCallout, 'مرتدة فورية.. أو صراخ عالفاضي!');
  assert.ok(s2Counter.arrows.some((a) => a.color === 'red'), 'Fast red counter-attack arrow renders after interception');
  const s2Rewind = evaluateMaydanPosition001Frame(8.85);
  assert.ok(s2Rewind.rewindEffectStrength > 0.3, 'Crisp rewind flash activates at 0:08.7–0:09.0');

  // Scene 3 (0:09.0–0:15.5): Radar scan arc -> #6 slides 2 paces right outside shadow -> green lane #4->#6
  const s3Scan = evaluateMaydanPosition001Frame(10.2);
  assert.equal(s3Scan.sceneIndex, 2);
  assert.equal(s3Scan.topCallout, '1. امسح الملعب قبل التمريرة');
  assert.ok(s3Scan.visionCones?.some((c) => c.color === 'gold'), 'Gold 180° radar scan arc activates behind #6');
  const s3Open = evaluateMaydanPosition001Frame(14.0);
  assert.equal(s3Open.topCallout, '2. خطوتان خارج الظل ✅');
  const p6S1 = s1.tokens.find((t) => t.id === 'H6')!;
  const p6S3 = s3Open.tokens.find((t) => t.id === 'H6')!;
  assert.ok(p6S3.x > p6S1.x + 0.14, '#6 glides cleanly 2 paces right outside Opp #9 red cover shadow');
  assert.ok(s3Open.polygons.length >= 1 && s3Open.passPreviews.length >= 1, 'Green passing corridor #4 -> #6 illuminates');

  // Scene 4 (0:15.5–0:22.5): Steady 1.00x scale (zero zoom animation) + 45° half-turn + forward pass to #7 + '01 / 11' badge
  const s4Start = evaluateMaydanPosition001Frame(15.55);
  const s4Turn = evaluateMaydanPosition001Frame(17.9);
  assert.equal(s4Turn.sceneIndex, 3);
  assert.equal(s4Turn.topCallout, '3. استلام بزاوية 45°');
  assert.equal(s4Turn.seriesBadgeText, '01 / 11');
  const s4Pass = evaluateMaydanPosition001Frame(21.6);
  assert.equal(s4Pass.topCallout, 'كسر خطّين + تمريرة حاسمة للأمام ⚡');
  assert.equal(s4Start.camera.zoom, 1.0, 'Scene 4 stays locked at 1.00x scale at start');
  assert.equal(s4Turn.camera.zoom, 1.0, 'Scene 4 stays locked at 1.00x scale during 45° turn');
  assert.equal(s4Pass.camera.zoom, 1.0, 'Scene 4 stays locked at 1.00x scale during forward pass');
  assert.ok(s4Pass.arrows.some((a) => a.color === 'emerald'), 'Clean green forward pass arrow from #6 to #7 renders');
  const h7S4 = s4Pass.tokens.find((t) => t.id === 'H7')!;
  assert.ok(Math.hypot(s4Pass.ball.x - h7S4.x, s4Pass.ball.y - h7S4.y) < 0.08, 'Forward pass reaches teammate #7 cleanly');
  assert.equal(s4Pass.watermarkOpacity, 0, 'Scenes 1–5 remain free of bottom watermark');

  // Scene 5 (0:22.5–0:26.0): Clean 90° top-down 6v6 save card with 3 sequential bullets
  const s5 = evaluateMaydanPosition001Frame(24.8);
  assert.equal(s5.sceneIndex, 4);
  assert.equal(s5.watermarkOpacity, 0);
  assert.equal(s5.tokens.length, 12, 'All 12 6v6 discs remain present in dimmed top-down view');
  assert.ok(s5.saveCard && s5.saveCard.placement === 'center-minimal' && s5.saveCard.opacity > 0.9);
  assert.equal(s5.saveCard.title, 'قاعدة رقم 6 (احفظها):');
  assert.deepEqual(s5.saveCard.items, [
    '• امسح قبل التمريرة',
    '• اخرج من الظل',
    '• استلم 45° ومرّر للأمام',
  ]);
  assert.ok(s5.camera.pitchDeg >= 84, 'Scene 5 uses clean top-down overhead camera');

  // Scene 6 (0:26.0–0:30.0): Wide 6v6 debate Path A (central midfield pocket gold arrow) vs Path B (white drop between #4/#5) + font-safe Reels safe-zone bar
  const s6 = evaluateMaydanPosition001Frame(28.8);
  assert.equal(s6.sceneIndex, 5);
  assert.equal(s6.tokens.length, 12);
  assert.equal(s6.topCallout, 'تحت الضغط العالي:\nيثبت بالنص 🆚 ينزل بين المدافعين؟');
  const goldArrow = s6.arrows.find((a) => a.color === 'gold');
  const whiteArrow = s6.arrows.find((a) => a.color === 'white');
  assert.ok(goldArrow, 'Path A gold central-pocket arrow renders');
  assert.ok(whiteArrow, 'Path B white-silver drop arrow renders');
  const goldEnd = goldArrow.points[goldArrow.points.length - 1]!;
  const h7S6 = s6.tokens.find((t) => t.id === 'H7')!;
  assert.ok(
    goldEnd.x <= 0.65 && goldEnd.y >= 0.48 && Math.hypot(goldEnd.x - h7S6.x, goldEnd.y - h7S6.y) > 0.22,
    `Path A gold arrow must stay inside central midfield pocket, NOT point at #7 (end=${goldEnd.x},${goldEnd.y})`
  );
  assert.ok(s6.turfBadges.some((b) => b.text === 'ينزل بين المدافعين'), 'Path B badge matches VO wording');
  assert.equal(s6.watermarkText, 'MAYDAN  •  EP 01 / 11  •  NEXT: EP 02');
  assert.ok(!/[✓→؟]/.test(s6.watermarkText ?? ''), 'Scene 6 bar uses strictly font-safe characters');
  assert.ok((s6.watermarkOpacity ?? 0) > 0.85, 'Series anchor bar fades in cleanly in Scene 6');
  const clearanceFromBottom = 1 - SERIES_BAR_SAFE_Y_RATIO;
  assert.ok(
    clearanceFromBottom >= 0.22 && clearanceFromBottom <= 0.25,
    `Scene 6 series bar must sit 22%-25% above bottom edge (got ${(clearanceFromBottom * 100).toFixed(1)}%)`
  );

  // Dedicated 9:16 Cover Art frame from Scene 1 using existing obsidian pitch & 6v6 discs
  const cover = evaluatePosition001CoverFrame();
  assert.equal(cover.topCallout, 'ميت تكتيكياً ❌ — ذكاء رقم 6');
  assert.equal(cover.seriesBadgeText, '01 / 11');
  assert.equal(cover.watermarkText, 'MAYDAN  •  EP 01 / 11');
  assert.equal(cover.pitchTheme, undefined);
  assert.equal(cover.tokens.length, 12);
  assert.ok(cover.tokens.every((t) => !t.geometricShape));

  // Scheduled SFX cues hit exact requested timestamps
  const cues = buildScheduledSfx(PRESET_POSITION001_BEAT_ENDS, 'position-001');
  assert.ok(cues.every((c) => c.timeSec >= 0 && c.timeSec <= 30.0));
  const cueAt = (id: string) => cues.find((c) => c.id === id)?.timeSec;
  assert.ok(Math.abs((cueAt('pos001-s1-shatter-buzz') ?? -1) - 0.8) < 0.01);
  assert.ok(Math.abs((cueAt('pos001-s2-intercept-thud') ?? -1) - 5.0) < 0.01);
  assert.ok(Math.abs((cueAt('pos001-s2-rewind-whoosh') ?? -1) - 8.7) < 0.01);
  assert.ok(Math.abs((cueAt('pos001-s3-radar-ping') ?? -1) - 10.0) < 0.01);
  assert.ok(Math.abs((cueAt('pos001-s4-pass-impact') ?? -1) - 16.8) < 0.01);
  assert.ok(Math.abs((cueAt('pos001-s5-click-1') ?? -1) - 22.5) < 0.01);
});

test('Episode 7v7 3-2-1 (7v7-321): 42s 5-scene سر خطة 3-2-1 — 7v7 obsidian tokens, flat back-3 hook, striker isolation & midfield exhaustion, 3-2-1 -> 2-3-1 morph, left mirror rule & MAYDAN closing', () => {
  const preset = MAYDAN_PRESETS['7v7-321'];
  assert.equal(preset.headerTitle, 'سر خطة 3-2-1 — تكتيك السباعي');
  assert.equal(preset.defaultTotalDurationSec, 42.0);
  assert.equal(preset.scenes.length, 5);
  assert.deepEqual(PRESET_7V7_321_BEAT_ENDS, [3.0, 11.0, 28.0, 37.0, 42.0]);
  assert.equal(getTotalDuration(PRESET_7V7_321_BEAT_ENDS), 42.0);
  assert.ok(preset.defaultScripts[0]?.includes('أغلب فرق السباعي بتلعب 3-2-1 غلط'));
  assert.ok(preset.defaultScripts[4]?.includes('بالسباعي بتفضل 3-2-1 ولا 2-3-1'));

  // Scene 1 (00:00–00:03): Instant movement + 7v7 tokens + red flat back-3 lock-line + ❌
  const s1Start = evaluateMaydan7v7_321Frame(0.0);
  const s1Mid = evaluateMaydan7v7_321Frame(1.2);
  assert.equal(s1Start.sceneIndex, 0);
  assert.equal(s1Start.pitchTheme, undefined, 'Reuses exact existing dark obsidian pitch');
  assert.equal(s1Start.topCallout, '3-2-1 غلط ❌');
  assert.equal(s1Start.topCalloutTone, 'red');
  assert.equal(s1Start.tokens.filter((t) => t.team === 'gold').length, 7);
  assert.equal(s1Start.tokens.filter((t) => t.team === 'opponent').length, 7);
  assert.ok(s1Start.tokens.every((t) => !t.geometricShape && !t.hollowStyle));
  assert.ok(s1Mid.lines.some((l) => l.color === 'red'), 'Red lock-line connects the 3 flat defenders');
  assert.ok(s1Mid.turfBadges.some((b) => b.text === '❌'), 'Red ❌ badge pulses over flat defenders');
  assert.notEqual(s1Mid.ball.x, s1Start.ball.x, 'Scene 1 starts moving immediately at 0.0s');

  // Scene 2 (00:03–00:11): Frozen back 3 + isolated striker ("مهاجم معزول") + exhausted midfield ("إرهاق الوسط")
  const s2Striker = evaluateMaydan7v7_321Frame(5.4);
  const s2Mid = evaluateMaydan7v7_321Frame(8.8);
  assert.equal(s2Striker.sceneIndex, 1);
  assert.ok(s2Striker.turfBadges.some((b) => b.text === 'مهاجم معزول'));
  assert.ok((s2Striker.tokens.find((t) => t.id === 'ST')?.dangerRing ?? 0) > 0.4);
  assert.ok(s2Mid.turfBadges.some((b) => b.text === 'إرهاق الوسط'));
  assert.ok(s2Mid.arrows.filter((a) => a.color === 'red').length >= 4, 'Double-headed vertical exhaustion arrows for both LM & RM');

  // Scene 3 (00:11–00:28): Live morph 3-2-1 -> 2-3-1 (RB sprints high, LB tucks next to CB, RM enters box, LM anchors center)
  const s3Morph = evaluateMaydan7v7_321Frame(12.6);
  const s3Final = evaluateMaydan7v7_321Frame(27.6);
  assert.equal(s3Morph.sceneIndex, 2);
  assert.equal(s3Morph.topCallout, '3-2-1  ←  2-3-1');
  assert.equal(s3Morph.topCalloutTone, 'gold');
  assert.equal(s3Final.topCallout, '2-3-1');
  const rb3 = s3Final.tokens.find((t) => t.id === 'RB')!;
  const lb3 = s3Final.tokens.find((t) => t.id === 'LB')!;
  const cb3 = s3Final.tokens.find((t) => t.id === 'CB')!;
  const rm3 = s3Final.tokens.find((t) => t.id === 'RM')!;
  const lm3 = s3Final.tokens.find((t) => t.id === 'LM')!;
  assert.ok(rb3.y < 0.42 && rb3.x > 0.80, 'RB sprints forward along right touchline into winger spot');
  assert.ok(Math.abs(lb3.x - cb3.x) < 0.28 && lb3.x > 0.30, 'LB slides inward next to CB');
  assert.ok(rm3.y < 0.32, 'RM surges forward into box as second striker');
  assert.ok(Math.abs(lm3.x - 0.50) < 0.06 && s3Final.shieldArc !== null, 'LM holds central anchor with protective shield ring');
  assert.ok(s3Final.lines.some((l) => l.color === 'gold'), 'Gold defensive link connects LB & CB');

  // Scene 4 (00:28–00:37): Mirror rule to LEFT side + lower-middle 2-line golden rule
  const s4Mirror = evaluateMaydan7v7_321Frame(35.8);
  assert.equal(s4Mirror.sceneIndex, 3);
  const lb4 = s4Mirror.tokens.find((t) => t.id === 'LB')!;
  const rb4 = s4Mirror.tokens.find((t) => t.id === 'RB')!;
  const lm4 = s4Mirror.tokens.find((t) => t.id === 'LM')!;
  const rm4 = s4Mirror.tokens.find((t) => t.id === 'RM')!;
  assert.ok(lb4.y < 0.42 && lb4.x < 0.20, 'Mirrored LB pushes up as Left Winger');
  assert.ok(rb4.x < 0.68, 'Mirrored RB tucks inward next to CB');
  assert.ok(lm4.y < 0.32, 'Mirrored LM enters box');
  assert.ok(Math.abs(rm4.x - 0.50) < 0.06, 'Mirrored RM anchors center');
  assert.ok(s4Mirror.saveCard && s4Mirror.saveCard.placement === 'lower-rule-banner');
  assert.deepEqual(
    s4Mirror.saveCard.ruleLines?.map((l) => l.text),
    ['ظهير يطلع ← الثاني يقفل', 'وسط يدخل ← الثاني يثبت']
  );

  // Scene 5 (00:37–00:42): Closing prompt "3-2-1  أم  2-3-1 ؟" + pushed-up fullback pulse + MAYDAN outro
  const s5End = evaluateMaydan7v7_321Frame(41.4);
  assert.equal(s5End.sceneIndex, 4);
  assert.equal(s5End.topCallout, '\u20663-2-1\u2069  أم  \u20662-3-1\u2069 ؟');
  assert.equal(s5End.watermarkText, 'MAYDAN');
  assert.ok((s5End.watermarkOpacity ?? 0) > 0.85, 'MAYDAN closing mark fades in cleanly');
  assert.ok((s5End.tokens.find((t) => t.id === 'LB')?.goldHalo ?? 0) >= 0.6, 'Pushed-up fullback has golden pulse');

  // Cover frame + scheduled SFX cues
  const cover = evaluate7v7_321CoverFrame();
  assert.equal(cover.topCallout, '3-2-1 غلط ❌ — سر السباعي');
  assert.equal(cover.tokens.length, 14);
  const cues = buildScheduledSfx(PRESET_7V7_321_BEAT_ENDS, '7v7-321');
  assert.ok(cues.length >= 10 && cues.every((c) => c.timeSec >= 0 && c.timeSec <= 42.0));
});





