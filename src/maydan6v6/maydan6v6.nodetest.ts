import test from 'node:test';
import assert from 'node:assert/strict';
import { GEMINI_TTS_VOICES, resolveGeminiTtsVoice } from '../audio/geminiVoices';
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
  evaluate8v8_331CoverFrame,
  evaluateMaydan8v8_331Frame,
} from './choreography8v8_331';
import {
  evaluate7v7Break231CoverFrame,
  evaluateMaydan7v7Break231Frame,
} from './choreography7v7Break231';
import {
  VIRAL_3ROLES_FIXED_FPS,
  VIRAL_3ROLES_MIN_SEPARATION,
  VIRAL_3ROLES_SEED,
  buildDefaultViral3RolesSchedule,
  evaluateMaydanViral3RolesFrame,
  evaluateViral3RolesCoverFrame,
  resolveZeroOverlapPositions,
} from './choreographyViral3Roles';
import {
  BUILD_OUT_331_BEAT_ENDS,
  BUILD_OUT_331_COLORS,
  BUILD_OUT_331_DEFAULT_SPEED,
  BUILD_OUT_331_LOOP_TAIL_SEC,
  evaluateBuildOut331CoverFrame,
  evaluateMaydanBuildOut331Frame,
} from './choreographyBuildOut331';
import {
  evaluateMaydanSidelineTrapFrame,
  evaluateSidelineTrapCoverFrame,
} from './choreographySidelineTrap6v6';
import {
  PEDRI_BELLINGHAM_BEAT_ENDS,
  evaluateMaydanPedriBellinghamFrame,
  evaluatePedriBellinghamCoverFrame,
} from './choreographyPedriBellingham';
import { getLocalizedClassicPreset, localizeClassicFrame } from './classicEnglish';
import {
  ASPECT_RATIO_CONFIGS,
  BUILD_OUT_331_STYLE_PROMPTS,
  BUILD_OUT_331_VO_SCRIPTS,
  DEFAULT_PEDRI_BELLINGHAM_SCRIPTS,
  DEFAULT_SIDELINE_TRAP_SCRIPTS,
  FC_VIRAL_3ROLES_STYLE_PROMPTS,
  MAYDAN_PRESETS,
  PRESET_5V5_BEAT_ENDS,
  PRESET_7V7_321_BEAT_ENDS,
  PRESET_7V7_BREAK_231_BEAT_ENDS,
  PRESET_8V8_331_BEAT_ENDS,
  PRESET_BLINDSIDE_BEAT_ENDS,
  PRESET_BUILD_OUT_331_BEAT_ENDS,
  PRESET_FC_VIRAL_3ROLES_BEAT_ENDS,
  PRESET_LIST,
  PRESET_PEDRI_BELLINGHAM_BEAT_ENDS,
  PRESET_POSITION001_BEAT_ENDS,
  PRESET_SIDELINE_TRAP_BEAT_ENDS,
} from './presets';
import { enforce6v6TeamNumbers, ensureArabicCanvasLabel } from '../factory/tacticalTextRules';
import {
  DIEGETIC_BREATH_DIP_GAIN,
  DIEGETIC_LOOP_RISE_GAIN,
  DIEGETIC_ROOM_TONE_GAIN,
  buildScheduledSfx,
  computeDiegeticBedGainAtTime,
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
  stitchViralColdOpenAndClipsFloat32,
  tightenViralClipSilenceFloat32,
  timeScalePitchPreservingFloat32,
  trimClipEdgesFloat32,
} from './ttsClient';
import {
  FULL_BLEED_STADIUM_PALETTE,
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
  assert.equal(MAYDAN_TTS_VOICES.length, 8);
  assert.deepEqual(
    MAYDAN_TTS_VOICES.map((v) => v.id),
    ['Orus', 'Fenrir', 'Puck', 'Charon', 'Zephyr', 'Alnilam', 'Enceladus', 'Kore']
  );
  assert.equal(GEMINI_TTS_VOICES.length, 8);
  assert.equal(resolveGeminiTtsVoice('Orus'), 'Orus', 'Orus must never be silently replaced with Charon');
  assert.equal(resolveGeminiTtsVoice('unknown-voice'), 'Orus');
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
  assert.equal(PRESET_LIST.length, 11);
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

test('Episode 8v8 3-3-1 (8v8-331): 30s 8-scene خطة الثماني 3-3-1 — exact 8v8 (16 discs), embedded 3D MAYDAN center-circle watermark, all 8 tactical scenes & zero regression', () => {
  const preset = MAYDAN_PRESETS['8v8-331'];
  assert.equal(preset.headerTitle, 'خطة الثماني 3-3-1 (8v8)');
  assert.equal(preset.pitchFormat, '8v8');
  assert.equal(preset.defaultTotalDurationSec, 30.0);
  assert.equal(preset.scenes.length, 8);
  assert.deepEqual(PRESET_8V8_331_BEAT_ENDS, [3.0, 7.0, 10.0, 14.0, 18.0, 22.0, 26.0, 30.0]);
  assert.equal(getTotalDuration(PRESET_8V8_331_BEAT_ENDS), 30.0);
  assert.ok(PRESET_LIST.some((p) => p.id === '8v8-331'));
  assert.ok(PRESET_LIST.some((p) => p.id === '5v5-121'));
  assert.ok(PRESET_LIST.some((p) => p.id === '7v7-321'));

  // Exact Arabic scripts provided by user
  assert.equal(preset.defaultScripts[0], 'أقوى خطة بالثماني 8 ضد 8.. والسبب ليش فريقك بيضيع بنص الملعب!');
  assert.equal(preset.defaultScripts[1], 'أغلب الفرق بتلعب 3-2-2 بعشوائية؛ النتيجة؟ وسط فاضي، ومرتدات رايح جاي.');
  assert.equal(preset.defaultScripts[2], 'الحل بخطة وحدة: 3-3-1.. شوف كيف بتشتغل صح:');
  assert.equal(preset.defaultScripts[3], 'الدفاع: قلب دفاع ثابت، والظهيرين ما بيطلعوا سوا أبداً؛ واحد بيساند والتاني بيغطّي وراه.');
  assert.equal(preset.defaultScripts[4], 'الوسط — سر الخطة: ارتكاز يقفل العمق، وجناحين بيعملولك مثلثات تمرير بكل مكان.');
  assert.equal(preset.defaultScripts[5], 'الهجوم: المهاجم بيسحب المدافعين معه، وبيفتح الطريق للاعبي الوسط يسددوا ويسجلوا.');
  assert.equal(preset.defaultScripts[6], 'وبالدفاع؟ أطراف الوسط بيرجعوا فوراً، فبتتحوّل لـ 5-1-1.. جدار مستحيل ينخترق!');
  assert.equal(preset.defaultScripts[7], 'ابعتها لقروب الحجز! والفيديو الجاي: 1- كيف تكسر الـ 3-3-1 ولا 2- خطة فريقكم؟ اكتبوا بالتعليقات.');

  // Verify exact 8v8 (8 Gold + 8 Opponent = 16 discs) + embedded 3D MAYDAN center-circle watermark across EVERY scene
  const sampleTimes = [1.5, 5.2, 8.8, 12.6, 16.2, 20.5, 24.8, 28.6];
  sampleTimes.forEach((t, idx) => {
    const f = evaluateMaydan8v8_331Frame(t);
    assert.equal(f.sceneIndex, idx, `Expected sceneIndex ${idx} at t=${t}`);
    assert.equal(f.presetPitchType, '8v8');
    assert.equal(f.tokens.length, 16, `Scene ${idx + 1} must have exactly 16 discs`);
    assert.equal(f.tokens.filter((tk) => tk.team === 'gold').length, 8, `Scene ${idx + 1} must have 8 gold players`);
    assert.equal(f.tokens.filter((tk) => tk.team === 'opponent').length, 8, `Scene ${idx + 1} must have 8 opponent players`);
    assert.equal(f.grassWatermarkText, 'MAYDAN');
    assert.equal(f.grassWatermarkStyle, 'center-circle-brand');
    assert.ok(f.showGrass231Watermark >= 0.85, 'Embedded 3D MAYDAN center-circle watermark must stay active');
  });

  // Scene 1: Pulsing Red Danger Zone in midfield + 2 penetrating red arrows
  const s1 = evaluateMaydan8v8_331Frame(1.6);
  assert.ok(s1.zoneBoxes?.some((z) => z.tone === 'red'), 'Scene 1 must show red danger zone in midfield');
  assert.ok(s1.arrows.filter((a) => a.color === 'red').length >= 2, 'Scene 1 must show 2 opponent penetration arrows');

  // Scene 2: Chaotic 3-2-2 + dashed red counter arrows + 3v2 badge
  const s2 = evaluateMaydan8v8_331Frame(5.5);
  assert.ok(s2.arrows.some((a) => a.color === 'red' && a.dashed), 'Scene 2 must show dashed red turnover/counter arrows');
  assert.ok(s2.turfBadges.some((b) => b.text.includes('3 ضد 2')), 'Scene 2 must display 3v2 counter badge');

  // Scene 3: Red cleared + balanced golden 3-3-1 lines
  const s3 = evaluateMaydan8v8_331Frame(9.2);
  assert.equal(s3.zoneBoxes?.length ?? 0, 0, 'Scene 3 clears red danger zone');
  assert.ok(s3.lines.filter((l) => l.color === 'gold').length >= 6, 'Scene 3 connects 3-3-1 lines in gold');

  // Scene 4: Back-3 zoom + CB anchor shield + RB emerald push + LB dashed gold cover + red X warning
  const s4Warn = evaluateMaydan8v8_331Frame(11.3);
  const s4Balanced = evaluateMaydan8v8_331Frame(13.2);
  assert.ok(s4Warn.turfBadges.some((b) => b.text.includes('❌')), 'Scene 4 warns against both fullbacks pushing together');
  assert.ok(s4Balanced.cameraZoom > 1.08, 'Scene 4 smoothly zooms on back 3');
  assert.ok(s4Balanced.shieldArc && s4Balanced.shieldArc.color === 'gold', 'CB anchored with gold shield ring');
  assert.ok(s4Balanced.arrows.some((a) => a.color === 'emerald'), 'RB pushes forward with emerald arrow');
  assert.ok(s4Balanced.arrows.some((a) => a.color === 'gold' && a.dashed), 'LB tucks inside with dashed gold cover arrow');

  // Scene 5: Midfield 3 zoom + CDM control halo + emerald/gold passing triangles
  const s5 = evaluateMaydan8v8_331Frame(16.6);
  assert.ok(s5.polygons.length >= 2, 'Scene 5 renders luminous emerald/gold passing triangles');
  assert.ok(s5.shieldArc && s5.shieldArc.color === 'emerald', 'CDM control shield active');

  // Scene 6: ST diagonal pull + golden open pocket + midfielder burst & rising shot with net ripple
  const s6Pull = evaluateMaydan8v8_331Frame(19.8);
  const s6Shot = evaluateMaydan8v8_331Frame(21.7);
  assert.ok(s6Pull.zoneBoxes?.some((z) => z.tone === 'gold'), 'Scene 6 opens golden central gap');
  assert.ok(s6Shot.ball.isShot && s6Shot.ball.y < 0.15, 'Scene 6 finishes with rising midfield shot toward goal');

  // Scene 7: Defensive 5-1-1 transition — blue/gold recovery arrows + 5-man energy wall
  const s7 = evaluateMaydan8v8_331Frame(25.2);
  assert.ok(s7.arrows.some((a) => a.color === 'blue'), 'Scene 7 uses blue defensive recovery arrows for wide mids');
  assert.equal(s7.energyWallPoints.length, 5, 'Scene 7 locks full 5-man defensive wall (LM-LB-CB-RB-RM)');
  assert.ok(s7.energyWallStrength > 0.7, 'Scene 7 5-man wall is visibly active');
  assert.ok(s7.turfBadges.some((b) => b.text.includes('5-1-1')), 'Scene 7 displays 5-1-1 wall badge');

  // Scene 8: Panoramic CTA + comment options card
  const s8 = evaluateMaydan8v8_331Frame(28.8);
  assert.ok(s8.cameraZoom < 0.92, 'Scene 8 pulls out to panoramic full-pitch framing');
  assert.ok(s8.saveCard && s8.saveCard.placement === 'lower-rule-banner');
  assert.ok(s8.saveCard.ruleLines?.some((r) => r.text.includes('1- كيف تكسر الـ \u20663-3-1\u2069')));
  assert.ok(s8.saveCard.ruleLines?.some((r) => r.text.includes('2- خطة فريقكم')));
  const s8Cdm = s8.tokens.find((tk) => tk.id === 'CDM');
  assert.ok(s8Cdm && s8Cdm.y >= 0.60, 'Scene 8 keeps CDM clear below center-circle MAYDAN watermark');

  // Cover art + scheduled SFX
  const cover = evaluate8v8_331CoverFrame();
  assert.equal(cover.tokens.length, 16);
  assert.equal(cover.grassWatermarkText, 'MAYDAN');
  const cues = buildScheduledSfx(PRESET_8V8_331_BEAT_ENDS, '8v8-331');
  assert.ok(cues.length >= 14 && cues.every((c) => c.timeSec >= 0 && c.timeSec <= 30.0));
});

test('35. Classic formations AR/EN binding: zero 3D engine mutation & zero Arabic leakage across 5v5, 6v6, 7v7, and 8v8', () => {
  const ARABIC_RE = /[\u0600-\u06FF]/;
  const presetIds = ['fc-viral-3roles', '7v7-231', '7v7-break-231', '5v5-121', 'blind-side-001', 'position-001', '7v7-321', '8v8-331'] as const;

  for (const id of presetIds) {
    const base = MAYDAN_PRESETS[id];
    const arPack = getLocalizedClassicPreset(id, 'ar');
    const enPack = getLocalizedClassicPreset(id, 'en');

    // AR pack preserves exact existing Arabic metadata
    assert.equal(arPack.selectLabel, base.selectLabel);
    assert.deepEqual(arPack.defaultScripts, base.defaultScripts);
    assert.equal(arPack.defaultSubtitlesText, base.defaultSubtitlesText);

    // EN pack matches scene counts exactly and contains zero Arabic characters
    assert.equal(enPack.shortChipLabels.length, base.scenes.length, `${id} chip count`);
    assert.equal(enPack.sceneLabels.length, base.scenes.length, `${id} sceneLabel count`);
    assert.equal(enPack.sceneTopCallouts.length, base.scenes.length, `${id} callout count`);
    assert.equal(enPack.defaultScripts.length, base.defaultScripts.length, `${id} script count`);
    assert.equal(enPack.defaultSubtitles.length, base.scenes.length, `${id} subtitle count`);

    assert.ok(!ARABIC_RE.test(enPack.selectLabel), `${id} EN selectLabel leaked Arabic`);
    assert.ok(!ARABIC_RE.test(enPack.headerTitle), `${id} EN headerTitle leaked Arabic`);
    enPack.shortChipLabels.forEach((s) => assert.ok(!ARABIC_RE.test(s), `${id} EN chip leaked Arabic: ${s}`));
    enPack.sceneLabels.forEach((s) => assert.ok(!ARABIC_RE.test(s), `${id} EN sceneLabel leaked Arabic: ${s}`));
    enPack.sceneTopCallouts.forEach((s) => assert.ok(!ARABIC_RE.test(s), `${id} EN callout leaked Arabic: ${s}`));
    enPack.defaultScripts.forEach((s) => assert.ok(!ARABIC_RE.test(s), `${id} EN script leaked Arabic: ${s}`));
    enPack.defaultSubtitles.forEach((s) => assert.ok(!ARABIC_RE.test(s), `${id} EN subtitle leaked Arabic: ${s}`));
    if (enPack.publishMeta) {
      assert.ok(!ARABIC_RE.test(enPack.publishMeta.coverHeadline), `${id} EN coverHeadline leaked Arabic`);
      assert.ok(!ARABIC_RE.test(enPack.publishMeta.caption), `${id} EN caption leaked Arabic`);
      assert.ok(!ARABIC_RE.test(enPack.publishMeta.pinnedComment), `${id} EN pinnedComment leaked Arabic`);
    }
  }

  // Evaluate frames across all 8 presets + all 6 cover frames and assert STRICT 3D ENGINE FREEZE + ZERO ARABIC LEAKAGE
  const framesToVerify = [
    ...([0.5, 2.0, 5.5, 11.0, 15.0, 17.5, 19.5, 25.0, 31.2, 35.5].map((t) => ({ tag: `fc-viral-3roles@${t}`, frame: evaluateMaydanViral3RolesFrame(t) }))),
    ...([1.5, 8.0, 15.0, 22.0, 30.0, 38.0].map((t) => ({ tag: `7v7-231@${t}`, frame: evaluateMaydanFrame(t) }))),
    ...([0.6, 2.6, 7.2, 13.5, 15.8, 20.5, 23.0, 26.9, 29.2].map((t) => ({ tag: `7v7-break-231@${t}`, frame: evaluateMaydan7v7Break231Frame(t) }))),
    ...([1.5, 5.5, 11.0, 18.0, 25.0, 35.0].map((t) => ({ tag: `5v5-121@${t}`, frame: evaluateMaydan5v5Frame(t) }))),
    ...([1.5, 6.0, 11.5, 18.0, 25.0, 32.0].map((t) => ({ tag: `blind-side@${t}`, frame: evaluateMaydanBlindSideFrame(t) }))),
    ...([1.5, 5.5, 10.5, 16.0, 20.5, 24.5].map((t) => ({ tag: `6v6-pos001@${t}`, frame: evaluateMaydanPosition001Frame(t) }))),
    ...([1.5, 6.0, 13.0, 21.0, 33.0, 39.5].map((t) => ({ tag: `7v7-321@${t}`, frame: evaluateMaydan7v7_321Frame(t) }))),
    ...([1.5, 5.5, 9.2, 11.3, 13.2, 16.6, 20.5, 25.2, 28.8].map((t) => ({ tag: `8v8-331@${t}`, frame: evaluateMaydan8v8_331Frame(t) }))),
    { tag: 'cover-fc-viral-3roles', frame: evaluateViral3RolesCoverFrame('7v7') },
    { tag: 'cover-blind-side', frame: evaluateBlindSideCoverFrame() },
    { tag: 'cover-pos001', frame: evaluatePosition001CoverFrame() },
    { tag: 'cover-7v7-321', frame: evaluate7v7_321CoverFrame() },
    { tag: 'cover-8v8-331', frame: evaluate8v8_331CoverFrame() },
    { tag: 'cover-7v7-break-231', frame: evaluate7v7Break231CoverFrame() },
  ];

  for (const { tag, frame: raw } of framesToVerify) {
    // AR returns exact reference untouched
    assert.strictEqual(localizeClassicFrame(raw, 'ar'), raw, `${tag} AR must return exact original frame`);

    const en = localizeClassicFrame(raw, 'en');
    assert.equal(en.textDirection, 'ltr', `${tag} EN textDirection must be ltr`);

    // 3D Engine Freeze: coordinates, ball, camera, arrows, polygons, lines, energyWallPoints are 100% identical
    assert.equal(en.tokens.length, raw.tokens.length, `${tag} token count`);
    en.tokens.forEach((tk, idx) => {
      const orig = raw.tokens[idx]!;
      assert.equal(tk.id, orig.id);
      assert.equal(tk.x, orig.x, `${tag} token ${tk.id} x mutated`);
      assert.equal(tk.y, orig.y, `${tag} token ${tk.id} y mutated`);
      assert.equal(tk.team, orig.team);
      assert.equal(tk.label, orig.label);
      if (tk.aboveLabel) {
        assert.ok(!ARABIC_RE.test(tk.aboveLabel), `${tag} EN aboveLabel leaked Arabic: ${tk.aboveLabel}`);
      }
    });
    assert.deepEqual(en.ball, raw.ball, `${tag} ball mutated`);
    assert.deepEqual(en.camera, raw.camera, `${tag} camera mutated`);
    assert.equal(en.cameraZoom, raw.cameraZoom, `${tag} cameraZoom mutated`);
    assert.deepEqual(en.cameraFocus, raw.cameraFocus, `${tag} cameraFocus mutated`);
    assert.deepEqual(en.arrows, raw.arrows, `${tag} arrows mutated`);
    assert.deepEqual(en.polygons, raw.polygons, `${tag} polygons mutated`);
    assert.deepEqual(en.lines, raw.lines, `${tag} lines mutated`);
    assert.deepEqual(en.energyWallPoints, raw.energyWallPoints, `${tag} energyWallPoints mutated`);

    // Zero Arabic leakage in any rendered canvas text overlay
    assert.ok(!ARABIC_RE.test(en.topCallout), `${tag} EN topCallout leaked Arabic: ${en.topCallout}`);
    en.turfBadges.forEach((b) =>
      assert.ok(!ARABIC_RE.test(b.text), `${tag} EN turfBadge leaked Arabic: ${b.text}`)
    );
    en.zoneBoxes?.forEach((z) => {
      if (z.label) {
        assert.ok(!ARABIC_RE.test(z.label), `${tag} EN zoneBox label leaked Arabic: ${z.label}`);
      }
    });
    if (en.saveCard) {
      assert.ok(!ARABIC_RE.test(en.saveCard.title), `${tag} EN saveCard.title leaked Arabic: ${en.saveCard.title}`);
      if (en.saveCard.headline) {
        assert.ok(!ARABIC_RE.test(en.saveCard.headline), `${tag} EN saveCard.headline leaked Arabic: ${en.saveCard.headline}`);
      }
      en.saveCard.items.forEach((it) =>
        assert.ok(!ARABIC_RE.test(it), `${tag} EN saveCard.item leaked Arabic: ${it}`)
      );
      en.saveCard.compactPills?.forEach((p) =>
        assert.ok(!ARABIC_RE.test(p), `${tag} EN compactPill leaked Arabic: ${p}`)
      );
      en.saveCard.ruleLines?.forEach((r) =>
        assert.ok(!ARABIC_RE.test(r.text), `${tag} EN ruleLine leaked Arabic: ${r.text}`)
      );
    }
    if (en.debatePillText) {
      assert.ok(!ARABIC_RE.test(en.debatePillText), `${tag} EN debatePillText leaked Arabic: ${en.debatePillText}`);
    }
    if (en.viralOverlay) {
      if (en.viralOverlay.kineticHeadline?.text) {
        assert.ok(!ARABIC_RE.test(en.viralOverlay.kineticHeadline.text), `${tag} EN kineticHeadline leaked Arabic: ${en.viralOverlay.kineticHeadline.text}`);
      }
      en.viralOverlay.excuseLines?.forEach((line) => {
        assert.ok(!ARABIC_RE.test(line.text), `${tag} EN excuseLine leaked Arabic: ${line.text}`);
      });
      if (en.viralOverlay.persistentBadges) {
        if (en.viralOverlay.persistentBadges.topLeft) {
          assert.ok(!ARABIC_RE.test(en.viralOverlay.persistentBadges.topLeft), `${tag} EN persistentBadges.topLeft leaked Arabic`);
        }
        if (en.viralOverlay.persistentBadges.topRight) {
          assert.ok(!ARABIC_RE.test(en.viralOverlay.persistentBadges.topRight), `${tag} EN persistentBadges.topRight leaked Arabic`);
        }
      }
      if (en.viralOverlay.ctaStack) {
        assert.ok(!ARABIC_RE.test(en.viralOverlay.ctaStack.mainText), `${tag} EN ctaStack.mainText leaked Arabic`);
        assert.ok(!ARABIC_RE.test(en.viralOverlay.ctaStack.subText), `${tag} EN ctaStack.subText leaked Arabic`);
      }
    }
  }
});

test('36. Episode 7v7 Break 2-3-1 (7v7-break-231): 30.0s 5-scene continuous breakdown — zero-gap TTS compaction, 1.2s freeze-frame + dual flank exposure, high-pressing wingers, 2v1 overlap + CB drag, ST pin + third-man slice pass, 0.4s slow-mo goal & seamless loop', () => {
  const preset = MAYDAN_PRESETS['7v7-break-231'];
  assert.equal(preset.pitchFormat, '7v7');
  assert.equal(preset.defaultTotalDurationSec, 30.0);
  assert.equal(preset.scenes.length, 5);
  assert.deepEqual(PRESET_7V7_BREAK_231_BEAT_ENDS, [4.0, 10.0, 17.0, 25.0, 30.0]);
  assert.equal(getTotalDuration(PRESET_7V7_BREAK_231_BEAT_ENDS), 30.0);
  assert.ok(PRESET_LIST.some((p) => p.id === '7v7-break-231'));
  // Ensure existing presets remain completely untouched
  assert.ok(PRESET_LIST.some((p) => p.id === '7v7-231'));
  assert.ok(PRESET_LIST.some((p) => p.id === '7v7-321'));
  assert.ok(PRESET_LIST.some((p) => p.id === '5v5-121'));
  assert.ok(PRESET_LIST.some((p) => p.id === '8v8-331'));

  // Exact 5 Arabic voiceover scripts
  assert.equal(preset.defaultScripts[0], 'أغلب فرق السباعي بتلعب 2-3-1 لأنها قوية بالوسط، بس فيها ثغرة قاتلة بتكسرها بـ 3 خطوات بس!');
  assert.equal(preset.defaultScripts[1], 'المشكلة إن الـ 2-3-1 بتترك مدافعين اتنين بس بالخلف، وبمجرد ما تتقدم أجنحتهم للضغط بتفضى المساحات عالأطراف بالكامل.');
  assert.equal(preset.defaultScripts[2], 'أول خطوة: انقل اللعب بسرعة للطرف واعمل زيادة عددية 2 ضد 1؛ جناح الخصم ما بيكفي، فبينجبر واحد من المدافعين يترك العمق ويطلع يغطي.');
  assert.equal(preset.defaultScripts[3], 'وهون الضربة القاضية: مهاجمك ما بيطلب الكرة، بس بيثبّت آخر مدافع معاه للجهة التانية، وبنفس الثانية لاعب وسطك القادم من الخلف بيضرب الفراغ اللي انفتح بالعمق!');
  assert.equal(preset.defaultScripts[4], 'تمريرة وحدة وانفراد صريح، ابعت الريل لقروب الحجز وتابع للحلقة الجاية عشان تكسر الـ 3-2-1، وهيك عرفت ليش...');

  // Continuous zero-pause TTS script join & dead-air compaction (removes 0.55s inter-paragraph pause cleanly)
  const continuousPayload = combineSceneScriptsForSingleTts(preset.defaultScripts, true);
  assert.ok(!continuousPayload.includes('\n'), 'Continuous TTS script payload must not contain paragraph newlines');
  const sr = 24000;
  const toneA = new Float32Array(sr * 0.6);
  const gap550ms = new Float32Array(Math.round(sr * 0.55));
  const toneB = new Float32Array(sr * 0.6);
  for (let i = 0; i < toneA.length; i++) {
    toneA[i] = Math.sin((2 * Math.PI * 220 * i) / sr) * 0.4;
    toneB[i] = Math.sin((2 * Math.PI * 330 * i) / sr) * 0.4;
  }
  const combined = new Float32Array(toneA.length + gap550ms.length + toneB.length);
  combined.set(toneA, 0);
  combined.set(toneB, toneA.length + gap550ms.length);
  const compacted = compactLongPausesFloat32(combined, sr, 0.14, 0.02, 0.015);
  const removedSec = (combined.length - compacted.length) / sr;
  assert.ok(
    removedSec >= 0.48 && removedSec <= 0.56,
    `Inter-paragraph 0.55s pause must collapse down to ~0.02s (removed=${removedSec.toFixed(3)}s)`
  );

  // Verify exact 7v7 (7 gold + 7 opponent = 14 discs) + embedded 3D MAYDAN center-circle watermark across EVERY scene
  const sceneTimes = [2.0, 7.2, 14.2, 21.5, 26.9];
  sceneTimes.forEach((t, idx) => {
    const f = evaluateMaydan7v7Break231Frame(t);
    assert.equal(f.sceneIndex, idx, `Expected sceneIndex ${idx} at t=${t}`);
    assert.equal(f.tokens.length, 14, `Scene ${idx + 1} must have exactly 14 discs`);
    assert.equal(f.tokens.filter((tk) => tk.team === 'gold').length, 7, `Scene ${idx + 1} must have 7 gold discs`);
    assert.equal(f.tokens.filter((tk) => tk.team === 'opponent').length, 7, `Scene ${idx + 1} must have 7 opponent discs`);
    assert.equal(f.grassWatermarkText, 'MAYDAN');
    assert.equal(f.grassWatermarkStyle, 'center-circle-brand');
    assert.ok(f.showGrass231Watermark >= 0.85, 'Embedded 3D MAYDAN center-circle watermark must be active');
  });

  // Scene 1 (0:00–0:04): Instant pass 0.0–1.2s, FULL FREEZE-FRAME 1.2–4.0s + zooming camera + 2 red flank exposure zones
  const s1Start = evaluateMaydan7v7Break231Frame(0.0);
  const s1Move = evaluateMaydan7v7Break231Frame(0.6);
  assert.ok(Math.hypot(s1Move.ball.x - s1Start.ball.x, s1Move.ball.y - s1Start.ball.y) > 0.08);
  const s1FreezeEarly = evaluateMaydan7v7Break231Frame(1.5);
  const s1FreezeLate = evaluateMaydan7v7Break231Frame(3.6);
  assert.equal(s1FreezeLate.topCallout, 'ثغرة خطة الـ \u20662-3-1\u2069 ❌');
  assert.ok(s1FreezeEarly.freezeFrameStrength > 0.85 && s1FreezeLate.freezeFrameStrength > 0.85);
  assert.equal(s1FreezeEarly.ball.x, s1FreezeLate.ball.x);
  assert.equal(s1FreezeEarly.ball.y, s1FreezeLate.ball.y);
  s1FreezeEarly.tokens.forEach((tk, idx) => {
    const lateTk = s1FreezeLate.tokens[idx]!;
    assert.equal(tk.x, lateTk.x, `Token ${tk.id} X must remain frozen during Scene 1 freeze-frame`);
    assert.equal(tk.y, lateTk.y, `Token ${tk.id} Y must remain frozen during Scene 1 freeze-frame`);
  });
  assert.ok(s1FreezeLate.cameraZoom > s1FreezeEarly.cameraZoom && s1FreezeLate.cameraZoom >= 1.22);
  assert.ok((s1FreezeLate.zoneBoxes?.filter((z) => z.tone === 'red').length ?? 0) >= 2, 'Both wide flank exposure zones light up red in Scene 1');

  // Scene 2 (0:04–0:10): High tactical angle + opponent wingers press forward + 2 isolated CBs + dual open red flanks
  const s2 = evaluateMaydan7v7Break231Frame(8.0);
  assert.equal(s2.sceneIndex, 1);
  assert.equal(s2.topCallout, 'السبب: مدافعين بس بالخلف! ⚠️');
  assert.ok(s2.camera.pitchDeg >= 55, 'Scene 2 lifts camera to high tactical overview angle');
  const oRmS2 = s2.tokens.find((tk) => tk.id === 'O4')!;
  const oLmS2 = s2.tokens.find((tk) => tk.id === 'O6')!;
  assert.ok(oRmS2.y > 0.54 && oLmS2.y > 0.54, 'Opponent wingers push forward to press in Scene 2');
  assert.ok((s2.zoneBoxes?.filter((z) => z.tone === 'red').length ?? 0) >= 2, 'Both flanks empty out in crimson behind pressing wingers');

  // Scene 3 (0:10–0:17): Right flank zoom + 2v1 overlap (RB + RM) + dashed red CB drag + pulsing red central circle
  const s3 = evaluateMaydan7v7Break231Frame(15.6);
  assert.equal(s3.sceneIndex, 2);
  assert.equal(s3.topCallout, '1️⃣ اعمل 2 ضد 1 عالطرف واسحب المدافع');
  assert.ok(s3.camera.panX > 0.58, 'Scene 3 zooms dynamically onto the right flank');
  const rbS3 = s3.tokens.find((tk) => tk.id === 'RB')!;
  assert.ok(rbS3.y < 0.42 && rbS3.x > 0.85, 'RB overlaps high on right wing to build 2v1');
  assert.ok(s3.turfBadges.some((b) => b.text === '2 ضد 1 ⚡'), '2v1 overload badge renders');
  assert.ok(s3.arrows.some((a) => a.color === 'red' && a.dashed), 'Dashed red arrow shows CB forced out wide');
  assert.ok(s3.polygons.length >= 3, 'Overload box + pulsing 3D red central danger circle render');

  // Scene 4 (0:17–0:25): Tracking shot + ST diagonal pin (dashed gold + 🔒 badge) + CM emerald third-man run + curved golden slice pass
  const s4 = evaluateMaydan7v7Break231Frame(22.4);
  assert.equal(s4.sceneIndex, 3);
  assert.equal(s4.topCallout, '2️⃣ المهاجم يثبّت.. 3️⃣ والوسط يخترق! 🎯');
  assert.ok(s4.arrows.some((a) => a.color === 'gold' && a.dashed), 'Dashed golden diagonal pin arrow for ST renders');
  assert.ok(s4.turfBadges.some((b) => b.text.includes('🔒')), 'Lock/pin icon badge renders next to pinned last CB');
  assert.ok(s4.arrows.some((a) => a.color === 'emerald'), 'Emerald arrow renders for CM third-man burst into central void');
  assert.ok(s4.passPreviews.length >= 1, 'Curved golden slice-pass trajectory arc renders');

  // Scene 5 (0:25–0:30): Far-corner shot + exact 0.4s slow-motion net impact + exact SEAMLESS LOOP back to t=0.0s
  const s5Shot = evaluateMaydan7v7Break231Frame(26.0);
  const s5SlowMo = evaluateMaydan7v7Break231Frame(26.9);
  const s5LoopEnd = evaluateMaydan7v7Break231Frame(30.0);
  assert.equal(s5Shot.sceneIndex, 4);
  assert.equal(s5Shot.topCallout, 'الحلقة 2: كسر الـ \u20663-2-1\u2069 🔥 | تابع للمزيد');
  assert.equal(s5Shot.ball.isShot, true);
  assert.ok(s5SlowMo.netRippleStrength > 0.8, '0.4s slow-motion net ripple peaks at 26.7–27.1s');
  assert.ok(
    Math.abs(s5LoopEnd.camera.pitchDeg - s1Start.camera.pitchDeg) < 0.01 &&
      Math.abs(s5LoopEnd.camera.yawDeg - s1Start.camera.yawDeg) < 0.01 &&
      Math.abs(s5LoopEnd.camera.zoom - s1Start.camera.zoom) < 0.01,
    'Seamless loop: camera at t=30.0s must return to exact t=0.0s angle and zoom'
  );
  s5LoopEnd.tokens.forEach((tk, idx) => {
    const startTk = s1Start.tokens[idx]!;
    assert.ok(
      Math.hypot(tk.x - startTk.x, tk.y - startTk.y) < 0.002,
      `Seamless loop: token ${tk.id} at t=30.0s must match exact t=0.0s position`
    );
  });

  // Cover art + scheduled SFX cues across 30.0s
  const cover = evaluate7v7Break231CoverFrame();
  assert.equal(cover.tokens.length, 14);
  assert.equal(cover.grassWatermarkText, 'MAYDAN');
  const cues = buildScheduledSfx(PRESET_7V7_BREAK_231_BEAT_ENDS, '7v7-break-231');
  assert.ok(cues.length >= 15 && cues.every((c) => c.timeSec >= 0 && c.timeSec <= 30.0));
  assert.ok(cues.some((c) => c.id === 'b231-s1-freeze' && Math.abs(c.timeSec - 1.2) < 0.05));
});

test('37. FC_AR_VIRAL_3ROLES_V1 (fc-viral-3roles): 6v6 & 7v7 deterministic seed 734219, 60fps, zero overlap, 38s/30s schedules, Cold Open/0.6s loop parity, 3-layer TTS stitcher & viral SFX', () => {
  const preset = MAYDAN_PRESETS['fc-viral-3roles'];
  assert.equal(preset.exportSlug, 'fc-ar-viral-3roles-v1');
  assert.equal(preset.defaultTotalDurationSec, 38.0);
  assert.equal(preset.scenes.length, 7);
  assert.deepEqual(PRESET_FC_VIRAL_3ROLES_BEAT_ENDS, [1.2, 3.5, 8.0, 18.0, 21.0, 31.8, 38.0]);
  assert.equal(VIRAL_3ROLES_SEED, 734219);
  assert.equal(VIRAL_3ROLES_FIXED_FPS, 60);
  assert.equal(preset.defaultScripts[0], '', 'Scene 0 Cold Open must have empty silent script');
  assert.equal(FC_VIRAL_3ROLES_STYLE_PROMPTS.length, 6, '6 per-scene voiceStylePrompts for VO_1..VO_6');

  // Original realistic 3D stadium engine palette & safe zones (> bottom_reserved_px=250 on 1080x1920)
  assert.equal(TACTICAL_TURF_PALETTE.stripeEven, '#0B2A1A');
  const safeViral = computeReelsSafeZones(1920, true, true, true);
  assert.ok(1920 - safeViral.watermarkY >= 250, 'Bottom reserved safe zone >= 250px on 1920h');

  // 1. Both 6v6 (12 tokens) and 7v7 (14 tokens) enforce zero-overlap separation & original realistic 3D styling across Scenes 0..6
  const sched38 = buildDefaultViral3RolesSchedule(true);
  assert.equal(sched38.scenes.length, 7);
  assert.equal(sched38.totalDurationSec, 38.0);

  for (const format of ['6v6', '7v7'] as const) {
    const expectedTeamCount = format === '6v6' ? 6 : 7;
    for (let t = 0.2; t <= 37.8; t += 1.4) {
      const f = evaluateMaydanViral3RolesFrame(t, sched38, undefined, { pitchFormat: format, includeScene2: true });
      assert.equal(f.pitchTheme, 'tactical-turf');
      assert.equal(f.showGrass231Watermark, 0);
      assert.equal(f.cinematicBroadcastPolish, true);
      assert.equal(f.realisticSoccerBall, true);
      assert.ok(
        f.camera.pitchDeg >= 54 && f.camera.pitchDeg <= 58,
        `Authentic broadcast camera pitch expected ~55-57deg (got ${f.camera.pitchDeg})`
      );
      assert.equal(f.tokens.length, expectedTeamCount * 2, `${format} token count at t=${t.toFixed(1)}`);
      assert.equal(
        f.tokens.filter((tk) => tk.team === 'gold' && tk.geometricShape === 'cylinder').length,
        expectedTeamCount
      );
      assert.equal(
        f.tokens.filter(
          (tk) => tk.team === 'opponent' && tk.geometricShape === 'cylinder' && tk.metallicSlate === true
        ).length,
        expectedTeamCount
      );
      for (let i = 0; i < f.tokens.length; i++) {
        for (let j = i + 1; j < f.tokens.length; j++) {
          const a = f.tokens[i]!;
          const b = f.tokens[j]!;
          const dist = Math.hypot(b.x - a.x, (b.y - a.y) * 1.56);
          assert.ok(
            dist >= VIRAL_3ROLES_MIN_SEPARATION - 0.002,
            `${format} overlap at t=${t.toFixed(1)} between ${a.id} & ${b.id}: dist=${dist.toFixed(4)}`
          );
        }
      }
    }
  }

  // Deterministic seed parity (identical timestamps -> byte-for-byte identical coordinates)
  const detA = evaluateMaydanViral3RolesFrame(13.5, sched38, undefined, { pitchFormat: '7v7' });
  const detB = evaluateMaydanViral3RolesFrame(13.5, sched38, undefined, { pitchFormat: '7v7' });
  assert.deepEqual(detA.tokens, detB.tokens);
  assert.deepEqual(detA.ball, detB.ball);

  // ResolveZeroOverlapPositions deterministic even on stacked inputs
  const stacked = resolveZeroOverlapPositions([
    { id: 'a', x: 0.5, y: 0.5 },
    { id: 'b', x: 0.5, y: 0.5 },
  ]);
  assert.ok(Math.hypot(stacked[1]!.x - stacked[0]!.x, (stacked[1]!.y - stacked[0]!.y) * 1.56) >= VIRAL_3ROLES_MIN_SEPARATION - 0.002);

  // 2. Scene keyframe behaviors & visual checkpoints
  // Scene 0 Cold Open + Cover Frame + Final 0.6s Loop Tail match
  const s0 = evaluateMaydanViral3RolesFrame(0.3, sched38);
  const cover = evaluateViral3RolesCoverFrame('7v7');
  const tail = evaluateMaydanViral3RolesFrame(37.65, sched38);
  assert.equal(s0.sceneIndex, 0);
  assert.equal(s0.activeCaptionChunk, null, 'Cold open has silent caption track');
  assert.equal(s0.viralOverlay?.kineticHeadline?.text, 'الحارس جا راس حربة 🤯');
  assert.ok(
    s0.viralOverlay?.emptyGoalArrow &&
      s0.viralOverlay.persistentBadges
  );
  assert.equal(cover.viralOverlay?.kineticHeadline?.text, 'الحارس جا راس حربة 🤯');
  assert.equal(tail.viralOverlay?.kineticHeadline?.text, 'الحارس جا راس حربة 🤯');
  assert.equal(tail.camera.pitchDeg, s0.camera.pitchDeg);
  assert.equal(tail.camera.zoom, s0.camera.zoom);

  // Scene 2 Excuses: 3 quick cuts + strikeProgress
  const s2Cut3 = evaluateMaydanViral3RolesFrame(7.4, sched38);
  assert.equal(s2Cut3.sceneIndex, 2);
  assert.equal(s2Cut3.viralOverlay?.excuseLines?.length, 3);
  assert.equal(s2Cut3.viralOverlay?.excuseLines?.[0]?.strikeProgress, 1);
  assert.ok((s2Cut3.viralOverlay?.excuseLines?.[2]?.strikeProgress ?? 0) > 0.5);

  // Scene 3: 3B RGB glitch at start + speed ramp motion blur + lofted ball z >= 0.20 + 3C empty goal flash
  const s3Glitch = evaluateMaydanViral3RolesFrame(11.1, sched38); // p=0.31 -> 3B onset
  assert.equal(s3Glitch.sceneIndex, 3);
  assert.ok((s3Glitch.viralOverlay?.rgbGlitchStrength ?? 0) > 0.5, 'Scene 3B triggers 1-frame RGB glitch');
  const s3Loft = evaluateMaydanViral3RolesFrame(13.9, sched38); // p=0.59 -> subP3B=0.604 (motion blur + peak loft)
  assert.ok((s3Loft.viralOverlay?.motionBlurStrength ?? 0) > 0.5, 'Scene 3B applies motion blur streaks');
  assert.ok(s3Loft.ball.z >= 0.18, `Lofted long ball must arch cleanly (z=${s3Loft.ball.z.toFixed(3)})`);
  const s3Goal = evaluateMaydanViral3RolesFrame(16.7, sched38); // 3C
  assert.equal(s3Goal.viralOverlay?.kineticHeadline?.text, 'المرمى فاضي ❌');
  assert.ok((s3Goal.netRippleBottomStrength ?? 0) > 0.2);

  // Scene 4: Blue desaturate rewind + rewindTimecode + final 22% color restore
  const s4Mid = evaluateMaydanViral3RolesFrame(19.0, sched38);
  const s4End = evaluateMaydanViral3RolesFrame(20.9, sched38);
  assert.equal(s4Mid.sceneIndex, 4);
  assert.ok((s4Mid.viralOverlay?.desaturateBlueShift ?? 0) > 0.8);
  assert.ok(s4Mid.viralOverlay?.rewindTimecode?.startsWith('⏪'));
  assert.ok((s4End.viralOverlay?.desaturateBlueShift ?? 1) < 0.15, 'Scene 4 restores color cleanly at end');

  // Scene 5: 3-role rule beats + GK emerald shield + clean interception freeze
  const s5B2 = evaluateMaydanViral3RolesFrame(25.3, sched38); // p~0.40
  const s5B3 = evaluateMaydanViral3RolesFrame(28.0, sched38); // p~0.65
  const s5B4 = evaluateMaydanViral3RolesFrame(30.0, sched38); // p~0.83
  const s5Ev = evaluateMaydanViral3RolesFrame(31.5, sched38); // p~0.97
  assert.ok(s5B2.polygons.length >= 1, 'Beat 2 draws 45 deg cover-shadow triangle');
  assert.ok(s5B3.lines.filter((l) => l.color === 'emerald' && l.dashed).length >= 2, 'Beat 3 cuts passing lanes');
  assert.ok(s5B4.shieldArc && s5B4.shieldArc.color === 'emerald', 'Beat 4 locks GK emerald shield');
  assert.ok(s5Ev.freezeFrameStrength > 0.6 && s5Ev.turfBadges.some((b) => b.text.includes('انقطعت بنظافة')));

  // Scene 6: Counter goal + CTA stack before tail
  const s6Cta = evaluateMaydanViral3RolesFrame(36.2, sched38);
  assert.equal(s6Cta.sceneIndex, 6);
  assert.equal(s6Cta.viralOverlay?.ctaStack?.mainText, 'منشن حارس فريقك 😂👇');
  assert.equal(s6Cta.viralOverlay?.ctaStack?.subText, '🔖 احفظه للسبت');

  // 3. 30s fallback (includeScene2: false) deletes Scene 2 cleanly
  const sched30 = buildDefaultViral3RolesSchedule(false);
  assert.equal(sched30.scenes.length, 6);
  assert.equal(sched30.totalDurationSec, 30.0);
  const s3Fallback = evaluateMaydanViral3RolesFrame(5.0, sched30, undefined, { includeScene2: false, pitchFormat: '6v6' });
  assert.equal(s3Fallback.sceneIndex, 2);
  assert.equal(s3Fallback.viralOverlay?.excuseLines, undefined, '30s fallback skips Excuses scene');

  // 4. Per-scene TTS stitcher: 1.2s silent Cold Open + 0ms inter-clip concatenation + 0.6s loop tail
  const sr = 48000;
  const voiceDurs = [2.2, 4.4, 9.8, 2.9, 10.6, 5.4];
  const clips = voiceDurs.map((sec, idx) => {
    const arr = new Float32Array(Math.round(sr * sec));
    for (let i = 0; i < arr.length; i++) {
      arr[i] = 0.25 * Math.sin((2 * Math.PI * (200 + idx * 30) * i) / sr);
    }
    return arr;
  });
  const viralStitched = stitchViralColdOpenAndClipsFloat32(clips, 1.2, 0.6, sr);
  assert.equal(viralStitched.schedule.scenes.length, 7);
  assert.equal(viralStitched.schedule.scenes[0]!.startSec, 0);
  assert.equal(viralStitched.schedule.scenes[0]!.endSec, 1.2);
  assert.equal(viralStitched.schedule.scenes[1]!.startSec, 1.2);
  const expectedTotal = 1.2 + voiceDurs.reduce((a, b) => a + b, 0) + 0.6;
  assert.ok(Math.abs(viralStitched.schedule.totalDurationSec - expectedTotal) <= 0.002);
  assert.ok(Math.abs(viralStitched.stitched.length / sr - expectedTotal) <= 0.002);

  // Verify Cold Open silence & 0ms gaps between VO_1..VO_6
  for (let i = 1; i < viralStitched.schedule.scenes.length - 1; i++) {
    assert.equal(
      viralStitched.schedule.scenes[i]!.endSec,
      viralStitched.schedule.scenes[i + 1]!.startSec,
      'Zero ms inter-clip gap between voiced scenes'
    );
  }

  // 5. Viral SFX cue scheduler handles both 38s (7-scene) and 30s (6-scene) schedules
  const cues38 = buildScheduledSfx(sched38, 'fc-viral-3roles');
  assert.ok(cues38.some((c) => c.type === 'bass_drop'));
  assert.ok(cues38.some((c) => c.type === 'pop'));
  assert.ok(cues38.some((c) => c.type === 'whoosh'));
  assert.ok(cues38.some((c) => c.type === 'tape_rewind'));
  assert.ok(cues38.some((c) => c.type === 'tick'));
  assert.ok(cues38.some((c) => c.type === 'ding'));
  assert.ok(cues38.some((c) => c.type === 'network_pop'));
  assert.ok(cues38.every((c) => c.timeSec >= 0 && c.timeSec <= 38.0));

  const cues30 = buildScheduledSfx(sched30, 'fc-viral-3roles');
  assert.ok(!cues30.some((c) => c.id.startsWith('v3r-s2-')), '30s schedule omits Scene 2 pop SFX');
  assert.ok(cues30.every((c) => c.timeSec >= 0 && c.timeSec <= 30.0));

  // 6. Auto Silence Trimmer + 1.15x fast pacing verification
  const ttsSr = 24000;
  const leadPad = Math.round(ttsSr * 0.25);
  const speechA = Math.round(ttsSr * 0.4);
  const longPause = Math.round(ttsSr * 0.42);
  const speechB = Math.round(ttsSr * 0.4);
  const trailPad = Math.round(ttsSr * 0.25);
  const rawClip = new Float32Array(leadPad + speechA + longPause + speechB + trailPad);
  for (let i = leadPad; i < leadPad + speechA; i++) {
    rawClip[i] = 0.45 * Math.sin((2 * Math.PI * 330 * i) / ttsSr);
  }
  const speechBStart = leadPad + speechA + longPause;
  for (let i = speechBStart; i < speechBStart + speechB; i++) {
    rawClip[i] = 0.45 * Math.sin((2 * Math.PI * 330 * i) / ttsSr);
  }
  const tightened = tightenViralClipSilenceFloat32(rawClip, ttsSr);
  assert.ok(tightened.trimmedTrailingSec > 0.55, 'Trailing silence + internal pause >140ms must be compacted down');
  assert.ok(tightened.trimmedLeadingSec > 0.2, 'Leading dead silence must be trimmed tight');
  assert.ok(tightened.samples.length / ttsSr < 0.92, 'Compacted clip must stay crisp & fast-paced');

  const schedFast115 = scaleScheduleBySpeed(sched38, 1.15);
  assert.ok(
    Math.abs(schedFast115.totalDurationSec - 38.0 / 1.15) < 0.05,
    '1.15x default speed tightens total reel duration cleanly'
  );
});

test('build-out-331: Pro Preset 3-3-1 Build-Out — original 3D engine, 8v8/7v7 dynamic morph, 5 scenes, diegetic -28/-35dB bed, 0.00s start & EN parity', () => {
  // 1. Preset registry, exact 5 scenes, 5 style prompts, 1.08x default speed, unlocked voices
  const preset = MAYDAN_PRESETS['build-out-331'];
  assert.ok(preset, 'build-out-331 preset must be registered');
  assert.equal(PRESET_LIST[0]?.id, 'build-out-331', 'build-out-331 must appear first in PRESET_LIST');
  assert.deepEqual(preset.defaultBeatEnds, [3.0, 11.0, 18.5, 25.5, 29.5]);
  assert.deepEqual(PRESET_BUILD_OUT_331_BEAT_ENDS, BUILD_OUT_331_BEAT_ENDS);
  assert.equal(preset.scenes.length, 5);
  assert.equal(BUILD_OUT_331_VO_SCRIPTS.length, 5);
  assert.equal(BUILD_OUT_331_STYLE_PROMPTS.length, 5);
  assert.equal(BUILD_OUT_331_DEFAULT_SPEED, 1.08);
  assert.equal(BUILD_OUT_331_LOOP_TAIL_SEC, 0.3);
  assert.equal(BUILD_OUT_331_COLORS.danger, '#FF3B30');
  assert.equal(BUILD_OUT_331_COLORS.solution, '#34C759');
  assert.equal(BUILD_OUT_331_COLORS.reward, '#FFD60A');
  assert.ok(MAYDAN_TTS_VOICES.length >= 8, 'All 8 Gemini TTS voices must remain unlocked');

  const sched = scheduleFromBeatEnds(PRESET_BUILD_OUT_331_BEAT_ENDS);

  // 2. Original realistic 3D stadium engine parity + dynamic 8v8 (16 tokens) vs 7v7 (14 tokens)
  const s1Early = evaluateMaydanBuildOut331Frame(0.5, sched, BUILD_OUT_331_VO_SCRIPTS, { pitchFormat: '8v8' });
  assert.equal(s1Early.pitchTheme, undefined, 'Must reuse exact original obsidian MAYDAN 3D pitch (zero green override)');
  assert.equal(s1Early.realisticSoccerBall, true);
  assert.equal(s1Early.cinematicBroadcastPolish, true);
  assert.equal(s1Early.showGrass231Watermark, 0);
  assert.equal(s1Early.tokens.length, 16, '8v8 format renders 16 3D tokens');
  assert.ok(s1Early.tokens.every((tok) => tok.geometricShape === 'cylinder'));
  assert.equal(s1Early.freezeFrameStrength ?? 0, 0, 'Scene 1 starts at full speed (NO silent freeze cold open)');

  const s1TapIn = evaluateMaydanBuildOut331Frame(2.5, sched, BUILD_OUT_331_VO_SCRIPTS, { pitchFormat: '8v8' });
  assert.equal(s1TapIn.ball.isShot, true, 'Scene 1 slow-mo tap-in at 0:02.0–0:03.0 triggers shot strike');
  assert.ok((s1TapIn.netRippleBottomStrength ?? 0) > 0, 'Tap-in goal ripples bottom net');
  assert.equal(s1TapIn.viralOverlay?.flashColor, 'red', 'Tap-in impact triggers #FF3B30 red flash');
  assert.equal(s1TapIn.viralOverlay?.kineticHeadline?.text, '❌ التمريرة العرضية = جول هدية');

  // 3. Scene 2: 8v8 ready vs 7v7 GK stepping up between LCB & RCB to become 3rd defender
  const s2_8v8 = evaluateMaydanBuildOut331Frame(8.5, sched, BUILD_OUT_331_VO_SCRIPTS, { pitchFormat: '8v8' });
  const s2_7v7 = evaluateMaydanBuildOut331Frame(8.5, sched, BUILD_OUT_331_VO_SCRIPTS, { pitchFormat: '7v7' });
  assert.equal(s2_8v8.tokens.length, 16);
  assert.equal(s2_7v7.tokens.length, 14, '7v7 format renders 14 3D tokens');
  const gk7v7 = s2_7v7.tokens.find((tok) => tok.id === 'gk');
  assert.ok(gk7v7 && gk7v7.y <= 0.84, 'In 7v7 Scene 2, GK steps up between LCB & RCB as 3rd defender');
  assert.equal(s2_7v7.viralOverlay?.subBanner?.text, '8 ضد 8 ✅ | 7 ضد 7 ✅');

  // 4. Scene 3: Twin emerald passing triangles + 4v2 golden breakaway corridor
  const s3Break = evaluateMaydanBuildOut331Frame(16.8, sched, BUILD_OUT_331_VO_SCRIPTS, { pitchFormat: '8v8' });
  assert.equal(s3Break.polygons.length, 2, 'Scene 3 draws twin #34C759 passing triangles');
  assert.ok(s3Break.zoneBoxes?.some((z) => z.tone === 'gold'), 'Scene 3 illuminates #FFD60A 4v2 corridor');
  assert.equal(s3Break.viralOverlay?.kineticHeadline?.text, 'بلمستين = 4 ضد 2 ⚡');

  // 5. Scene 4: Glowing red X blocking fatal lateral pass -> GK safety valve 3D lofted green curved switch
  const s4Danger = evaluateMaydanBuildOut331Frame(21.0, sched, BUILD_OUT_331_VO_SCRIPTS, { pitchFormat: '8v8' });
  assert.ok(s4Danger.viralOverlay?.forbiddenPassX && s4Danger.viralOverlay.forbiddenPassX.opacity > 0.5);
  assert.equal(s4Danger.viralOverlay?.kineticHeadline?.text, '⛔ ممنوع العرضي قدام مرماك');

  const s4Loft = evaluateMaydanBuildOut331Frame(23.6, sched, BUILD_OUT_331_VO_SCRIPTS, { pitchFormat: '8v8' });
  assert.ok(s4Loft.ball.z >= 0.16, 'GK opposite-flank switch is a true 3D lofted ball above turf');
  assert.equal(s4Loft.ball.trailColor, 'emerald', 'Lofted safe pass uses #34C759 emerald trail');
  assert.ok(s4Loft.zoneBoxes?.some((z) => z.tone === 'emerald'), 'Opposite flank opens in emerald green');
  assert.equal(s4Loft.viralOverlay?.kineticHeadline?.text, '✅ الحارس = صمام الأمان');

  // 6. Scene 5: Top-down 3-3-1 + 3 animated tactical arrow sets + subtle golden loop frame
  const s5Loop = evaluateMaydanBuildOut331Frame(27.5, sched, BUILD_OUT_331_VO_SCRIPTS, { pitchFormat: '8v8' });
  assert.ok((s5Loop.viralOverlay?.goldFrameOpacity ?? 0) > 0.5, 'Scene 5 renders golden #FFD60A loop frame');
  assert.ok(s5Loop.arrows.length >= 3, 'Scene 5 animates 3 tactical arrow sets');
  assert.equal(s5Loop.viralOverlay?.kineticHeadline?.text, '💾 احفظ | 📤 شارك');

  // Cover art frame validity
  const cover = evaluateBuildOut331CoverFrame('8v8');
  assert.equal(cover.pitchTheme, undefined);
  assert.equal(cover.viralOverlay?.kineticHeadline?.text, 'كسر الضغط العالي 3-3-1 ⚡');

  // 7. Diegetic Sound Bed gain curve (-28dB continuous -> -35dB Breath Moment in Scene 4 -> gentle Scene 5 rise)
  const breathStart = 22.14;
  const breathEnd = 23.19;
  const gS1 = computeDiegeticBedGainAtTime(0.0, 29.5, breathStart, breathEnd, 25.5);
  const gBreath = computeDiegeticBedGainAtTime(22.65, 29.5, breathStart, breathEnd, 25.5);
  const gEnd = computeDiegeticBedGainAtTime(29.5, 29.5, breathStart, breathEnd, 25.5);
  assert.ok(Math.abs(gS1 - DIEGETIC_ROOM_TONE_GAIN) < 1e-4, 'Starts immediately at -28 dB at 0.00s');
  assert.ok(Math.abs(gBreath - DIEGETIC_BREATH_DIP_GAIN) < 1e-4, 'Breath Moment dips smoothly to -35 dB');
  assert.ok(gBreath < gS1 * 0.5, '-35 dB Breath Moment is audibly lower than -28 dB room tone');
  assert.ok(Math.abs(gEnd - DIEGETIC_LOOP_RISE_GAIN) < 1e-4 && gEnd > gS1, 'Scene 5 rises gently for seamless loop');

  // 8. Tactical SFX cue scheduler (zero music, exact scene cues)
  const cues = buildScheduledSfx(sched, 'build-out-331');
  const cueTypes = new Set(cues.map((c) => c.type));
  for (const requiredType of [
    'kickPass',
    'bass_drop',
    'whoosh',
    'pop',
    'tick',
    'cleanRiser',
    'shortAlarm',
    'softRelease',
    'lightWhistle',
    'cleanEndHit',
  ] as const) {
    assert.ok(cueTypes.has(requiredType), `Missing required build-out-331 SFX cue: ${requiredType}`);
  }
  assert.ok(cues.every((c) => c.timeSec >= 0 && c.timeSec <= 29.5));

  // 9. Zero-cold-open 5-scene stitcher (starts at 0.000s, 0ms gaps, 0.30s clean loop tail)
  const sr = TARGET_AUDIO_SAMPLE_RATE;
  const durs = [2.8, 7.6, 7.1, 6.8, 3.6];
  const clips = durs.map((sec, idx) => {
    const arr = new Float32Array(Math.round(sr * sec));
    for (let i = 0; i < arr.length; i++) {
      arr[i] = 0.25 * Math.sin((2 * Math.PI * (220 + idx * 25) * i) / sr);
    }
    return arr;
  });
  const stitched = stitchSceneClipsFloat32(clips, sr, 0, BUILD_OUT_331_LOOP_TAIL_SEC);
  assert.equal(stitched.schedule.scenes.length, 5);
  assert.equal(stitched.schedule.scenes[0]!.startSec, 0, 'Scene 1 voice starts at exact 0.000s');
  const expectedTotal = durs.reduce((a, b) => a + b, 0) + BUILD_OUT_331_LOOP_TAIL_SEC;
  assert.ok(Math.abs(stitched.schedule.totalDurationSec - expectedTotal) <= 0.002);

  // 10. English localization parity — zero Arabic characters leak on any scene
  const enPack = getLocalizedClassicPreset('build-out-331', 'en');
  assert.equal(enPack.defaultScripts.length, 5);
  const arabicRe = /[\u0600-\u06FF]/;
  for (const sampleT of [1.2, 2.5, 8.5, 16.8, 21.0, 23.6, 27.5]) {
    const raw = evaluateMaydanBuildOut331Frame(sampleT, sched, enPack.defaultSubtitles, { pitchFormat: '8v8' });
    const loc = localizeClassicFrame(raw, 'en');
    assert.equal(loc.textDirection, 'ltr');
    assert.ok(!arabicRe.test(loc.topCallout), `Arabic leaked into topCallout at t=${sampleT}: ${loc.topCallout}`);
    if (loc.viralOverlay?.kineticHeadline?.text) {
      assert.ok(
        !arabicRe.test(loc.viralOverlay.kineticHeadline.text),
        `Arabic leaked into kineticHeadline at t=${sampleT}: ${loc.viralOverlay.kineticHeadline.text}`
      );
    }
    if (loc.viralOverlay?.subBanner?.text) {
      assert.ok(
        !arabicRe.test(loc.viralOverlay.subBanner.text),
        `Arabic leaked into subBanner at t=${sampleT}: ${loc.viralOverlay.subBanner.text}`
      );
    }
  }
});

test('sideline-trap-6v6: فخ الخط — إيقاف المراوغ (6v6 role numbers, 1 bright RED dribbler + 5 silver opponents, 6 scenes, Scene 5 warning SFX, Cover PNG & EN parity)', () => {
  const preset = MAYDAN_PRESETS['sideline-trap-6v6'];
  assert.ok(preset, 'sideline-trap-6v6 must be registered in MAYDAN_PRESETS');
  assert.equal(preset.headerTitle, 'فخ الخط — إيقاف المراوغ');
  assert.equal(preset.pitchFormat, '6v6');
  assert.equal(preset.defaultTotalDurationSec, 38.0);
  assert.deepEqual(preset.defaultBeatEnds, [2.5, 8.0, 17.0, 24.0, 32.0, 38.0]);
  assert.equal(preset.scenes.length, 6);
  assert.equal(DEFAULT_SIDELINE_TRAP_SCRIPTS.length, 6);
  assert.ok(PRESET_LIST.some((p) => p.id === 'sideline-trap-6v6'));
  assert.equal(PRESET_LIST[0]?.id, 'build-out-331', 'Existing first preset must remain untouched');

  // Verify exact scene titles, voiceovers, and captions
  const expectedTitles = [
    '1. لا تهجم على المراوغ',
    '2. الغلطة',
    '3. فخ الخط',
    '4. الخط مدافع ثالث',
    '5. الانهيار',
    '6. القاعدة الذهبية',
  ];
  const expectedCaptions = [
    'لا تهجم على المراوغ!',
    'مدافعين سوا = شارع للمرمى',
    'فخ الخط: زاوية + تغطية',
    'الخط = مدافع ثالث',
    'لا تمد رجلك!',
    'اسحب المساحة… لا تندفع',
  ];
  assert.deepEqual(preset.scenes.map((s) => s.label), expectedTitles);
  assert.deepEqual(preset.scenes.map((s) => s.defaultSubtitle), expectedCaptions);
  assert.equal(DEFAULT_SFX_VOLUME, 0.28);
  assert.equal(DEFAULT_VOICE_SPEED, 1.0);

  const sched = scheduleFromBeatEnds(PRESET_SIDELINE_TRAP_BEAT_ENDS);
  const sampleTimes = [0.2, 1.8, 4.2, 6.8, 11.5, 15.0, 19.8, 22.8, 26.2, 30.5, 34.0, 37.8];

  for (const t of sampleTimes) {
    const f = evaluateMaydanSidelineTrapFrame(t, sched, preset.scenes.map((s) => s.defaultSubtitle));
    assert.equal(f.pitchTheme, undefined, 'Uses default obsidian pitch');
    assert.equal(f.realisticSoccerBall, true);
    assert.equal(f.tokens.length, 12, `6v6 must render exact 12 discs at t=${t}`);

    const gold = f.tokens.filter((tok) => tok.team === 'gold');
    const opp = f.tokens.filter((tok) => tok.team === 'opponent');
    assert.equal(gold.length, 6);
    assert.equal(opp.length, 6);

    const goldNums = enforce6v6TeamNumbers(gold.map((g) => ({ id: g.id, label: g.label, x: g.x, y: g.y })), 'gold');
    assert.deepEqual([...goldNums].sort(), ['1', '11', '4', '5', '6', '9'], 'Gold 6v6 numbers must be strictly 1,4,5,6,11,9 (no #10)');
    assert.ok(!gold.some((g) => g.label === '10'), 'Must NEVER render #10 on 6v6 pitch');

    // Opponents: exactly 5 silver/grey discs + 1 glowing RED dribbler
    const redOpps = opp.filter((o) => !o.metallicSlate && o.dangerLevel >= 0.99);
    const silverOpps = opp.filter((o) => o.metallicSlate === true && o.dangerLevel === 0 && o.dangerRing === 0);
    assert.equal(redOpps.length, 1, `Must have exact 1 glowing RED dribbler at t=${t}`);
    assert.equal(silverOpps.length, 5, `Must have exact 5 silver/grey opponent discs at t=${t}`);
    assert.ok(redOpps[0]!.dangerRing > 0.35, 'Red dribbler must have pulsing warning aura');

    // Minimum separation & bounds clamp
    for (let i = 0; i < f.tokens.length; i++) {
      const a = f.tokens[i]!;
      assert.ok(a.x >= 0.04 && a.x <= 0.96 && a.y >= 0.04 && a.y <= 0.96, `Token ${a.id} out of pitch bounds at t=${t}`);
      for (let j = i + 1; j < f.tokens.length; j++) {
        const b = f.tokens[j]!;
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 0.07, `Tokens ${a.id} & ${b.id} overlap at t=${t}`);
      }
    }

    // Strict Arabic on-pitch callout (no stray English text)
    const arLabel = ensureArabicCanvasLabel(f.topCallout);
    assert.ok(arLabel.length > 0 && !/[A-Za-z]{2,}/.test(arLabel), `Arabic callout leaked Latin at t=${t}: ${arLabel}`);
  }

  // Scene-specific visual checks:
  // Scene 2: bold glowing red arrow toward GK
  const s2 = evaluateMaydanSidelineTrapFrame(6.8, sched);
  assert.ok(s2.arrows.some((a) => a.color === 'red'), 'Scene 2 opens bold red highway arrow toward GK 1');

  // Scene 3: angled gold blocking line + 6 cover
  const s3 = evaluateMaydanSidelineTrapFrame(13.5, sched);
  assert.ok(s3.lines.some((l) => l.color === 'gold'), 'Scene 3 shows glowing gold blocking line from 4');
  assert.ok(s3.shieldArc !== null, 'Scene 3 displays shield arc on 4');

  // Scene 4: glowing gold sideline + trap triangle + multiple red X marks
  const s4 = evaluateMaydanSidelineTrapFrame(20.0, sched);
  assert.ok(s4.lines.some((l) => l.color === 'gold' && l.from.x >= 0.98), 'Scene 4 illuminates right sideline in gold');
  assert.ok(s4.polygons.some((p) => p.stroke === '#F5B700'), 'Scene 4 closes tight gold triangle around dribbler');
  assert.ok((s4.viralOverlay?.forbiddenPassXs?.length ?? 0) >= 2, 'Scene 4 places multiple red X marks on blocked lanes');

  // Scene 5: 4 reckless lunge warning ring + 1v1 inside cut
  const s5 = evaluateMaydanSidelineTrapFrame(26.0, sched);
  const rcbS5 = s5.tokens.find((tok) => tok.id === 'rcb');
  assert.ok(rcbS5 && rcbS5.dangerRing >= 0.5, 'Scene 5 highlights reckless lunge by #4 with pulsing red warning ring');
  assert.ok(s5.arrows.some((a) => a.color === 'red'), 'Scene 5 shows inside breakaway red arrow onto GK 1');

  // Scene 6: fast gold counterattack up to 11 & 9 + seamless loop tail
  const s6Counter = evaluateMaydanSidelineTrapFrame(35.2, sched);
  assert.ok(s6Counter.arrows.some((a) => a.color === 'gold'), 'Scene 6 draws fast gold counterattack arrows');
  const s1Start = evaluateMaydanSidelineTrapFrame(0.0, sched);
  const s6End = evaluateMaydanSidelineTrapFrame(38.0, sched);
  assert.ok(Math.abs(s6End.camera.zoom - s1Start.camera.zoom) < 0.02, 'Scene 6 loop tail snaps camera cleanly back to Scene 1');

  // Scene 5 sharp warning SFX scheduled cleanly
  const cues = buildScheduledSfx(sched, 'sideline-trap-6v6');
  const s5Cues = cues.filter((c) => c.timeSec >= 24.0 && c.timeSec <= 32.0);
  assert.ok(s5Cues.some((c) => c.type === 'shortAlarm'), 'Scene 5 must trigger sharp shortAlarm SFX');
  assert.ok(s5Cues.some((c) => c.type === 'warningPulse'), 'Scene 5 must trigger warningPulse SFX');

  // PNG cover frame: white + gold text and trapped red dribbler against gold sideline
  const cover = evaluateSidelineTrapCoverFrame();
  assert.equal(cover.topCallout, 'كيف تطفّي أخطر لاعب\nبالحجز!');
  assert.equal(ensureArabicCanvasLabel(cover.topCallout), 'كيف تطفّي أخطر لاعب\nبالحجز!');
  assert.equal(cover.activeCaptionChunk, null);
  assert.equal(preset.publishMeta?.coverHeadline, 'كيف تطفّي أخطر لاعب بالحجز!');

  // EN parity check
  const enPack = getLocalizedClassicPreset('sideline-trap-6v6', 'en');
  assert.equal(enPack.defaultScripts.length, 6);
  const arabicRe = /[\u0600-\u06FF]/;
  for (const sampleT of [1.2, 6.0, 12.0, 20.0, 27.0, 35.0]) {
    const raw = evaluateMaydanSidelineTrapFrame(sampleT, sched, enPack.defaultSubtitles);
    const loc = localizeClassicFrame(raw, 'en');
    assert.equal(loc.textDirection, 'ltr');
    assert.ok(!arabicRe.test(loc.topCallout), `Arabic leaked in EN topCallout at t=${sampleT}: ${loc.topCallout}`);
  }
});

test('PART A & PART B — Full-Bleed Stadium, Micro-SFX Engine & pedri-vs-bellingham (بيدري VS بيلينغهام)', () => {
  // PART A: Full-bleed stadium palette preserves existing palettes untouched
  assert.equal(FULL_BLEED_STADIUM_PALETTE.studioBg, '#06090D');
  assert.ok(FULL_BLEED_STADIUM_PALETTE.stripeEven.startsWith('#'));
  assert.ok(FULL_BLEED_STADIUM_PALETTE.stripeOdd.startsWith('#'));
  assert.ok(FULL_BLEED_STADIUM_PALETTE.lineStroke.includes('rgba'));

  // PART B: Preset registration & non-destructive order
  const preset = MAYDAN_PRESETS['pedri-vs-bellingham'];
  assert.ok(preset, 'pedri-vs-bellingham must be registered');
  assert.equal(preset.headerTitle, 'بيدري VS بيلينغهام — شو الفرق الحقيقي؟');
  assert.equal(preset.defaultTotalDurationSec, 36.5);
  assert.deepEqual(preset.defaultBeatEnds, PRESET_PEDRI_BELLINGHAM_BEAT_ENDS);
  assert.equal(preset.scenes.length, 6);
  assert.equal(DEFAULT_PEDRI_BELLINGHAM_SCRIPTS.length, 6);
  assert.equal(PRESET_LIST[0]?.id, 'build-out-331');

  // Verify scripts & captions never refer to players by jersey numbers
  const numberRefRe = /(لاعب\s*\d+|اللاعب\s*\d+|رقم\s*\d+)/;
  for (const script of DEFAULT_PEDRI_BELLINGHAM_SCRIPTS) {
    assert.ok(!numberRefRe.test(script), `Script leaked player number reference: ${script}`);
  }
  for (const sc of preset.scenes) {
    assert.ok(!numberRefRe.test(sc.defaultSubtitle), `Caption leaked player number reference: ${sc.defaultSubtitle}`);
  }

  const sched = scheduleFromBeatEnds(PEDRI_BELLINGHAM_BEAT_ENDS);

  // Scene 1: Staggered Dual VS cutout timing & #8/#5 side-by-side
  const s1Start = evaluateMaydanPedriBellinghamFrame(0.2, sched);
  const s1Mid = evaluateMaydanPedriBellinghamFrame(1.1, sched);
  const s1Vs = evaluateMaydanPedriBellinghamFrame(2.05, sched);
  assert.equal(s1Start.sceneIndex, 0);
  assert.equal(s1Start.stadiumFullBleed, true);
  assert.equal(s1Start.broadcastHud?.badgeType, 'vs');
  assert.equal(s1Start.broadcastHud?.sceneTag, 'السيناريو 1/6');
  assert.ok(s1Start.dualCutoutOverlay?.active);
  assert.ok(s1Start.dualCutoutOverlay!.rightProgress > 0.2 && s1Start.dualCutoutOverlay!.leftProgress === 0);
  assert.ok(s1Mid.dualCutoutOverlay!.leftProgress > 0.2);
  assert.ok(s1Vs.dualCutoutOverlay!.vsSnapProgress > 0.4);

  // Pitch tokens include exact #8 and #5 (7 gold tokens -> untouched by 6v6 overrider)
  const goldLabels = s1Start.tokens.filter((tok) => tok.team === 'gold').map((tok) => tok.label);
  assert.equal(goldLabels.length, 7);
  assert.ok(goldLabels.includes('8') && goldLabels.includes('5'));

  // Scene 2: Split progressive zones (Control vs Decisive)
  const s2 = evaluateMaydanPedriBellinghamFrame(6.8, sched);
  assert.equal(s2.sceneIndex, 1);
  assert.equal(s2.broadcastHud?.badgeType, 'vs');
  assert.equal(s2.zoneBoxes?.length, 2);
  assert.ok(s2.zoneBoxes!.every((z) => (z.progress ?? 0) > 0.5));

  // Scene 3: Pedri 3-man press trap -> half-turn escape + progressive through pass
  const s3Early = evaluateMaydanPedriBellinghamFrame(10.0, sched);
  const s3Late = evaluateMaydanPedriBellinghamFrame(15.2, sched);
  assert.equal(s3Early.broadcastHud?.badgeType, 'x');
  assert.equal(s3Late.broadcastHud?.badgeType, 'check');
  assert.ok((s3Late.polygons[0]?.progress ?? 0) > 0.8);
  assert.ok(s3Late.arrows.some((a) => a.color === 'gold' && a.progress > 0.7));

  // Scene 4: Bellingham quiet 6/10 -> late box surge 10/10 -> top-corner goal + net ripple
  const s4Quiet = evaluateMaydanPedriBellinghamFrame(17.5, sched);
  const s4Goal = evaluateMaydanPedriBellinghamFrame(22.9, sched);
  assert.equal(s4Quiet.broadcastHud?.badgeType, 'x');
  assert.ok(s4Quiet.turfBadges.some((b) => b.text === '6/10'));
  assert.equal(s4Goal.broadcastHud?.badgeType, 'check');
  assert.ok(s4Goal.turfBadges.some((b) => b.text.includes('10/10')));
  assert.ok(s4Goal.ball.isShot && s4Goal.netRippleStrength > 0.2);

  // Scene 5 & Scene 6: Combo + simultaneous VS return + zero-overlap bounds across all scenes
  const s5 = evaluateMaydanPedriBellinghamFrame(28.2, sched);
  assert.equal(s5.sceneIndex, 4);
  assert.equal(s5.broadcastHud?.badgeType, 'vs');
  const s6 = evaluateMaydanPedriBellinghamFrame(33.2, sched);
  assert.equal(s6.sceneIndex, 5);
  assert.equal(s6.dualCutoutOverlay?.simultaneous, true);
  assert.ok((s6.dualCutoutOverlay?.rightProgress ?? 0) > 0.9 && (s6.dualCutoutOverlay?.leftProgress ?? 0) > 0.9);
  assert.equal(s6.debatePillText, 'عقل بيدري  🆚  حسم بيلينغهام');

  for (const t of [0.5, 5.5, 12.5, 19.5, 22.8, 27.5, 34.5]) {
    const f = evaluateMaydanPedriBellinghamFrame(t, sched, preset.scenes.map((s) => s.defaultSubtitle));
    for (let i = 0; i < f.tokens.length; i++) {
      const a = f.tokens[i]!;
      assert.ok(a.x >= 0.05 && a.x <= 0.95 && a.y >= 0.05 && a.y <= 0.95);
      for (let j = i + 1; j < f.tokens.length; j++) {
        const b = f.tokens[j]!;
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 0.064, `Overlap at t=${t} between ${a.id} and ${b.id}`);
      }
    }
  }

  // Micro-SFX Engine cues & toggle ON/OFF
  const cuesOn = buildScheduledSfx(sched, 'pedri-vs-bellingham', { microSfxEnabled: true });
  const cuesOff = buildScheduledSfx(sched, 'pedri-vs-bellingham', { microSfxEnabled: false });
  assert.ok(cuesOn.some((c) => c.type === 'microWhoosh'));
  assert.ok(cuesOn.some((c) => c.type === 'microErrorPulse'));
  assert.ok(cuesOn.some((c) => c.type === 'microConfirmPop'));
  assert.ok(cuesOn.some((c) => c.type === 'microBallKick'));
  assert.ok(!cuesOff.some((c) => c.type.startsWith('micro')), 'Turning Micro-SFX OFF must strip micro* cues');

  // Cover & EN localization
  const cover = evaluatePedriBellinghamCoverFrame();
  assert.equal(cover.broadcastHud?.headline, 'بيدري VS بيلينغهام: شو الفرق الحقيقي؟');
  const enPack = getLocalizedClassicPreset('pedri-vs-bellingham', 'en');
  assert.equal(enPack.defaultScripts.length, 6);
  const arabicRe = /[\u0600-\u06FF]/;
  for (const sampleT of [1.0, 6.0, 14.0, 21.0, 28.0, 34.0]) {
    const raw = evaluateMaydanPedriBellinghamFrame(sampleT, sched, enPack.defaultSubtitles);
    const loc = localizeClassicFrame(raw, 'en');
    assert.equal(loc.textDirection, 'ltr');
    assert.ok(!arabicRe.test(loc.broadcastHud?.headline ?? ''), `Arabic leaked in EN HUD at t=${sampleT}`);
    assert.ok(!arabicRe.test(loc.broadcastHud?.sceneTag ?? ''), `Arabic leaked in EN tag at t=${sampleT}`);
  }
});





