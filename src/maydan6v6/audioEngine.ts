import {
  BeatEndsTuple,
  CLIP_EDGE_MARGIN_SEC,
  CLIP_EDGE_SILENCE_THRESHOLD,
  DEFAULT_BEAT_ENDS,
  DEFAULT_SFX_VOLUME,
  INTER_SCENE_BREATH_SEC,
  OUTRO_BREATH_SEC,
  SceneSchedule,
  SILENCE_AMPLITUDE_THRESHOLD,
  TARGET_AUDIO_SAMPLE_RATE,
  TRAILING_BREATH_SEC,
  analyzeSpeechPausesAndWaveform,
  clampVoiceSpeed,
  computeAudioClockTime,
  extractWaveformPeaks,
  getTotalDuration,
  scheduleToBeatEnds,
  toSceneSchedule,
} from './beats';
import {
  compactLongPausesFloat32,
  encodeFloat32ToWavBlob,
  stitchSceneClipsFloat32,
  stitchViralColdOpenAndClipsFloat32,
  timeScalePitchPreservingFloat32,
  trimClipEdgesFloat32,
} from './ttsClient';
import { MaydanPresetId } from './presets';

export type NaturalSfxType =
  | 'kickPass'
  | 'shotKick'
  | 'refereeFreezeThud'
  | 'tapeRewindWhoosh'
  | 'tacticalWhoosh'
  | 'warningPulse'
  | 'wallLockSnap'
  | 'goalChime'
  | 'cardPop'
  | 'bass_drop'
  | 'pop'
  | 'whoosh'
  | 'tape_rewind'
  | 'tick'
  | 'ding'
  | 'network_pop'
  | 'cleanRiser'
  | 'shortAlarm'
  | 'softRelease'
  | 'lightWhistle'
  | 'cleanEndHit'
  | 'microWhoosh'
  | 'microErrorPulse'
  | 'microConfirmPop'
  | 'microBallKick';

export interface ScheduledNaturalSfx {
  id: string;
  timeSec: number;
  type: NaturalSfxType;
}

export interface BuildScheduledSfxOptions {
  microSfxEnabled?: boolean;
}

function withOptionalMicroSfx(
  baseCues: ScheduledNaturalSfx[],
  schedule: SceneSchedule,
  microSfxEnabled: boolean
): ScheduledNaturalSfx[] {
  const normalized = baseCues.map((c) => ({ ...c, timeSec: Number(c.timeSec.toFixed(4)) }));
  if (!microSfxEnabled) {
    return normalized.filter((c) => !c.type.startsWith('micro'));
  }
  const extra: ScheduledNaturalSfx[] = [];
  for (let i = 1; i < schedule.scenes.length; i++) {
    const tCut = schedule.scenes[i]?.startSec ?? 0;
    const hasNearbyTransition = normalized.some(
      (c) =>
        Math.abs(c.timeSec - tCut) < 0.25 &&
        (c.type === 'microWhoosh' ||
          c.type === 'tacticalWhoosh' ||
          c.type === 'whoosh' ||
          c.type === 'tapeRewindWhoosh' ||
          c.type === 'tape_rewind')
    );
    if (!hasNearbyTransition) {
      extra.push({
        id: `micro-cut-whoosh-${i}`,
        timeSec: Number(Math.max(0.002, tCut + 0.015).toFixed(4)),
        type: 'microWhoosh',
      });
    }
  }
  return [...normalized, ...extra].sort((a, b) => a.timeSec - b.timeSec);
}

/**
 * Computes ALL natural pitch SFX cues dynamically from exact scene boundaries
 * (sceneStart[i] & clipDur[i] = sceneEnd[i] - sceneStart[i]) — NEVER hardcoded seconds.
 */
export function buildScheduledSfx(
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule = DEFAULT_BEAT_ENDS,
  presetId: MaydanPresetId = '7v7-231',
  options?: BuildScheduledSfxOptions
): ScheduledNaturalSfx[] {
  const microEnabled = options?.microSfxEnabled !== false;
  const schedule = toSceneSchedule(beatEndsOrSchedule);
  const s = schedule.scenes;
  const dur = (i: number) => {
    const sc = s[i];
    return sc ? Math.max(0.2, sc.endSec - sc.startSec) : 1.0;
  };
  const start = (i: number) => s[i]?.startSec ?? 0;

  if (presetId === '5v5-121' && s.length >= 7) {
    const cues5v5: ScheduledNaturalSfx[] = [
      // Phase 1 [0.00–0.08]: 2 crisp passes -> instant contrast cut warning pulse
      { id: '5v5-p1-pass1', timeSec: start(0) + 0.12 * dur(0), type: 'kickPass' },
      { id: '5v5-p1-pass2', timeSec: start(0) + 0.34 * dur(0), type: 'kickPass' },
      { id: '5v5-p1-contrast', timeSec: start(0) + 0.52 * dur(0), type: 'warningPulse' },
      // Phase 2 [0.08–0.21]: smooth reset whoosh + diamond tether lock
      { id: '5v5-p2-reset', timeSec: start(1) + 0.08 * dur(1), type: 'tacticalWhoosh' },
      { id: '5v5-p2-tether', timeSec: start(1) + 0.72 * dur(1), type: 'wallLockSnap' },
      // Phase 3 [0.21–0.34]: forced pass -> interception freeze thud
      { id: '5v5-p3-forced', timeSec: start(2) + 0.56 * dur(2), type: 'kickPass' },
      { id: '5v5-p3-intercept', timeSec: start(2) + 0.72 * dur(2), type: 'refereeFreezeThud' },
      // Phase 4 [0.34–0.47]: moving diamond whoosh + GK->DEF->RW synchronized passes
      { id: '5v5-p4-shift', timeSec: start(3) + 0.10 * dur(3), type: 'tacticalWhoosh' },
      { id: '5v5-p4-pass1', timeSec: start(3) + 0.24 * dur(3), type: 'kickPass' },
      { id: '5v5-p4-pass2', timeSec: start(3) + 0.56 * dur(3), type: 'kickPass' },
      // Phase 5 [0.47–0.71]: triangle build pass -> pull down line -> layoff -> finish shot
      { id: '5v5-p5-tri-pass', timeSec: start(4) + 0.28 * dur(4), type: 'kickPass' },
      { id: '5v5-p5-pull-whoosh', timeSec: start(4) + 0.67 * dur(4), type: 'tacticalWhoosh' },
      { id: '5v5-p5-layoff', timeSec: start(4) + 0.80 * dur(4), type: 'kickPass' },
      { id: '5v5-p5-finish', timeSec: start(4) + 0.90 * dur(4), type: 'shotKick' },
      // Phase 6 [0.71–0.89]: danger turnover pulse -> corrective replay rewind -> emerald lock snap
      { id: '5v5-p6-danger', timeSec: start(5) + 0.06 * dur(5), type: 'warningPulse' },
      { id: '5v5-p6-replay', timeSec: start(5) + 0.28 * dur(5), type: 'tapeRewindWhoosh' },
      { id: '5v5-p6-lock', timeSec: start(5) + 0.74 * dur(5), type: 'wallLockSnap' },
      // Phase 7 [0.89–1.00]: Golden Rule Banner pop
      { id: '5v5-p7-banner', timeSec: start(6) + 0.44 * dur(6), type: 'cardPop' },
    ];
    return withOptionalMicroSfx(cues5v5, schedule, microEnabled);
  }

  if (presetId === 'blind-side-001' && s.length >= 6) {
    const cuesBlindSide: ScheduledNaturalSfx[] = [
      // Scene 1 (00:00–00:03): opening hook pass tap + crisp attention accent
      { id: 'bs-s1-open-tap', timeSec: start(0) + 0.14 * dur(0), type: 'kickPass' },
      { id: 'bs-s1-hook-pop', timeSec: start(0) + 0.42 * dur(0), type: 'cardPop' },
      // Scene 2 (00:03–00:08): tactical freeze thud as attention cone + blind-side zone lock in
      { id: 'bs-s2-zone-focus', timeSec: start(1) + 0.22 * dur(1), type: 'refereeFreezeThud' },
      // Scene 3 (00:08–00:14): ball carry tap + defender fixation snap
      { id: 'bs-s3-carry-tap', timeSec: start(2) + 0.18 * dur(2), type: 'kickPass' },
      { id: 'bs-s3-trigger-lock', timeSec: start(2) + 0.76 * dur(2), type: 'wallLockSnap' },
      // Scene 4 (00:14–00:21): diagonal burst tactical whoosh + emerald space bloom chime
      { id: 'bs-s4-burst-whoosh', timeSec: start(3) + 0.14 * dur(3), type: 'tacticalWhoosh' },
      { id: 'bs-s4-space-bloom', timeSec: start(3) + 0.56 * dur(3), type: 'goalChime' },
      // Scene 5 (00:21–00:27): weighted through-ball kick + clean stride reception snap
      { id: 'bs-s5-pass-kick', timeSec: start(4) + 0.15 * dur(4), type: 'kickPass' },
      { id: 'bs-s5-receive-lock', timeSec: start(4) + 0.68 * dur(4), type: 'wallLockSnap' },
      // Scene 6 (00:27–00:34): full-sequence replay kick + payoff formula banner pop
      { id: 'bs-s6-replay-kick', timeSec: start(5) + 0.46 * dur(5), type: 'kickPass' },
      { id: 'bs-s6-formula-pop', timeSec: start(5) + 0.72 * dur(5), type: 'cardPop' },
    ];
    return withOptionalMicroSfx(cuesBlindSide, schedule, microEnabled);
  }

  if (presetId === 'position-001' && s.length >= 6) {
    const cuesPosition001: ScheduledNaturalSfx[] = [
      // Scene 1 (0:00.0–0:02.5): gold call ring ping + 0:00.8 crimson shatter error buzz
      { id: 'pos001-s1-call-ping', timeSec: start(0) + 0.24 * dur(0), type: 'cardPop' },
      { id: 'pos001-s1-shatter-buzz', timeSec: start(0) + (0.8 / 2.5) * dur(0), type: 'warningPulse' },
      // Scene 2 (0:02.5–0:09.0): doomed pass tap -> 0:05.0 interception thud + danger pulse -> 0:08.7 rewind whoosh
      { id: 'pos001-s2-pass-tap', timeSec: start(1) + 0.18 * dur(1), type: 'kickPass' },
      { id: 'pos001-s2-intercept-thud', timeSec: start(1) + (2.5 / 6.5) * dur(1), type: 'refereeFreezeThud' },
      { id: 'pos001-s2-danger-pulse', timeSec: start(1) + (2.55 / 6.5) * dur(1), type: 'warningPulse' },
      { id: 'pos001-s2-rewind-whoosh', timeSec: start(1) + (6.2 / 6.5) * dur(1), type: 'tapeRewindWhoosh' },
      // Scene 3 (0:09.0–0:15.5): 0:10.0 radar scan ping + emerald passing lane lock
      { id: 'pos001-s3-radar-ping', timeSec: start(2) + (1.0 / 6.5) * dur(2), type: 'goalChime' },
      { id: 'pos001-s3-lane-lock', timeSec: start(2) + 0.66 * dur(2), type: 'wallLockSnap' },
      // Scene 4 (0:15.5–0:22.5): 0:16.8 one-touch pass impact + forward break swoosh + 3 gold lanes burst
      { id: 'pos001-s4-pass-impact', timeSec: start(3) + (1.3 / 7.0) * dur(3), type: 'kickPass' },
      { id: 'pos001-s4-break-swoosh', timeSec: start(3) + 0.22 * dur(3), type: 'tacticalWhoosh' },
      { id: 'pos001-s4-lanes-burst', timeSec: start(3) + 0.62 * dur(3), type: 'goalChime' },
      // Scene 5 (0:22.5–0:26.0): 3 crisp sequential UI clicks as the 3 rule bullets illuminate
      { id: 'pos001-s5-click-1', timeSec: start(4), type: 'cardPop' },
      { id: 'pos001-s5-click-2', timeSec: start(4) + (0.8 / 3.5) * dur(4), type: 'cardPop' },
      { id: 'pos001-s5-click-3', timeSec: start(4) + (1.6 / 3.5) * dur(4), type: 'wallLockSnap' },
      // Scene 6 (0:26.0–0:30.0): debate paths swoosh + EP 01/11 bar pop
      { id: 'pos001-s6-debate-swoosh', timeSec: start(5) + 0.12 * dur(5), type: 'tacticalWhoosh' },
      { id: 'pos001-s6-series-pop', timeSec: start(5) + 0.52 * dur(5), type: 'cardPop' },
    ];
    return withOptionalMicroSfx(cuesPosition001, schedule, microEnabled);
  }

  if (presetId === '7v7-321' && s.length >= 5) {
    const cues7v7_321: ScheduledNaturalSfx[] = [
      // Scene 1 (00:00–00:03): immediate red lock-line warning on flat back 3
      { id: '321-s1-flat-warning', timeSec: start(0) + 0.06 * dur(0), type: 'warningPulse' },
      // Scene 2 (00:03–00:11): isolated striker thud (~00:05) + midfield exhaustion pulse (~00:08)
      { id: '321-s2-striker-trap', timeSec: start(1) + 0.25 * dur(1), type: 'refereeFreezeThud' },
      { id: '321-s2-mid-exhaust', timeSec: start(1) + 0.625 * dur(1), type: 'warningPulse' },
      // Scene 3 (00:11–00:28): header morph -> ball right -> RB sprint -> LB+CB lock -> RM surge -> LM anchor
      { id: '321-s3-morph-pop', timeSec: start(2) + (1.0 / 17.0) * dur(2), type: 'cardPop' },
      { id: '321-s3-pass-right', timeSec: start(2) + (3.6 / 17.0) * dur(2), type: 'kickPass' },
      { id: '321-s3-rb-sprint', timeSec: start(2) + (4.2 / 17.0) * dur(2), type: 'tacticalWhoosh' },
      { id: '321-s3-shield-lock', timeSec: start(2) + (7.2 / 17.0) * dur(2), type: 'wallLockSnap' },
      { id: '321-s3-rm-surge', timeSec: start(2) + (11.2 / 17.0) * dur(2), type: 'tacticalWhoosh' },
      { id: '321-s3-lm-anchor', timeSec: start(2) + (14.2 / 17.0) * dur(2), type: 'cardPop' },
      // Scene 4 (00:28–00:37): left mirror pass, sprint, shield lock, & golden rule pop
      { id: '321-s4-mirror-pass', timeSec: start(3) + 0.08 * dur(3), type: 'kickPass' },
      { id: '321-s4-mirror-sprint', timeSec: start(3) + 0.20 * dur(3), type: 'tacticalWhoosh' },
      { id: '321-s4-mirror-lock', timeSec: start(3) + 0.45 * dur(3), type: 'wallLockSnap' },
      { id: '321-s4-rule-pop', timeSec: start(3) + 0.72 * dur(3), type: 'cardPop' },
      // Scene 5 (00:37–00:42): closing question pop
      { id: '321-s5-question-pop', timeSec: start(4) + 0.08 * dur(4), type: 'cardPop' },
    ];
    return withOptionalMicroSfx(cues7v7_321, schedule, microEnabled);
  }

  if (presetId === '8v8-331' && s.length >= 8) {
    const cues8v8_331: ScheduledNaturalSfx[] = [
      // Scene 1 (0:00–0:03): immediate red midfield danger pulse
      { id: '8v8-s1-danger', timeSec: start(0) + 0.08 * dur(0), type: 'warningPulse' },
      // Scene 2 (0:03–0:07): 3-2-2 turnover + 3v2 counter alert
      { id: '8v8-s2-turnover', timeSec: start(1) + 0.25 * dur(1), type: 'kickPass' },
      { id: '8v8-s2-counter', timeSec: start(1) + 0.42 * dur(1), type: 'warningPulse' },
      // Scene 3 (0:07–0:10): clean morph whoosh into structured 3-3-1 + lock pop
      { id: '8v8-s3-morph', timeSec: start(2) + 0.12 * dur(2), type: 'tacticalWhoosh' },
      { id: '8v8-s3-lock', timeSec: start(2) + 0.62 * dur(2), type: 'cardPop' },
      // Scene 4 (0:10–0:14): RB overlap pass + double-push warning + LB cover lock
      { id: '8v8-s4-warn', timeSec: start(3) + 0.26 * dur(3), type: 'warningPulse' },
      { id: '8v8-s4-pass', timeSec: start(3) + 0.34 * dur(3), type: 'kickPass' },
      { id: '8v8-s4-cover', timeSec: start(3) + 0.56 * dur(3), type: 'wallLockSnap' },
      // Scene 5 (0:14–0:18): crisp triangle passing circulation
      { id: '8v8-s5-pass1', timeSec: start(4) + 0.10 * dur(4), type: 'kickPass' },
      { id: '8v8-s5-pass2', timeSec: start(4) + 0.34 * dur(4), type: 'kickPass' },
      { id: '8v8-s5-pass3', timeSec: start(4) + 0.60 * dur(4), type: 'kickPass' },
      // Scene 6 (0:18–0:22): ST diagonal drag + midfield through-ball + rising finish
      { id: '8v8-s6-pull', timeSec: start(5) + 0.14 * dur(5), type: 'tacticalWhoosh' },
      { id: '8v8-s6-through', timeSec: start(5) + 0.46 * dur(5), type: 'kickPass' },
      { id: '8v8-s6-shot', timeSec: start(5) + 0.76 * dur(5), type: 'shotKick' },
      // Scene 7 (0:22–0:26): wingers sprint back + 5-1-1 wall lock snap
      { id: '8v8-s7-recover', timeSec: start(6) + 0.14 * dur(6), type: 'tacticalWhoosh' },
      { id: '8v8-s7-wall', timeSec: start(6) + 0.58 * dur(6), type: 'wallLockSnap' },
      // Scene 8 (0:26–0:30): CTA comment choices pop
      { id: '8v8-s8-cta', timeSec: start(7) + 0.14 * dur(7), type: 'cardPop' },
    ];
    return withOptionalMicroSfx(cues8v8_331, schedule, microEnabled);
  }

  if (presetId === '7v7-break-231' && s.length >= 5) {
    const cuesBreak231: ScheduledNaturalSfx[] = [
      // Scene 1 (0:00–0:04): instant short pass + hard freeze-frame thud at 1.2s (0.30) + dual-flank red alert
      { id: 'b231-s1-pass', timeSec: start(0) + 0.03 * dur(0), type: 'kickPass' },
      { id: 'b231-s1-freeze', timeSec: start(0) + 0.30 * dur(0), type: 'refereeFreezeThud' },
      { id: 'b231-s1-warn', timeSec: start(0) + 0.42 * dur(0), type: 'warningPulse' },
      // Scene 2 (0:04–0:10): crisp unfreeze whoosh + opponent wing press + wide flank exposure alert
      { id: 'b231-s2-unfreeze', timeSec: start(1) + 0.05 * dur(1), type: 'tacticalWhoosh' },
      { id: 'b231-s2-flanks-open', timeSec: start(1) + 0.42 * dur(1), type: 'warningPulse' },
      // Scene 3 (0:10–0:17): rapid wing switch pass + RB 2v1 overlap whoosh + CB drag + central red void pulse
      { id: 'b231-s3-wing-pass', timeSec: start(2) + 0.08 * dur(2), type: 'kickPass' },
      { id: 'b231-s3-overlap', timeSec: start(2) + 0.24 * dur(2), type: 'tacticalWhoosh' },
      { id: 'b231-s3-cb-drag', timeSec: start(2) + 0.48 * dur(2), type: 'warningPulse' },
      { id: 'b231-s3-void-pop', timeSec: start(2) + 0.70 * dur(2), type: 'cardPop' },
      // Scene 4 (0:17–0:25): ST diagonal pin lock + CM third-man burst + curved golden slice pass + 1v1 pop
      { id: 'b231-s4-st-pin', timeSec: start(3) + 0.10 * dur(3), type: 'wallLockSnap' },
      { id: 'b231-s4-cm-burst', timeSec: start(3) + 0.24 * dur(3), type: 'tacticalWhoosh' },
      { id: 'b231-s4-slice-pass', timeSec: start(3) + 0.44 * dur(3), type: 'kickPass' },
      { id: 'b231-s4-1v1-pop', timeSec: start(3) + 0.84 * dur(3), type: 'cardPop' },
      // Scene 5 (0:25–0:30): far-corner strike + 0.4s slow-mo net impact + seamless loop whip-back
      { id: 'b231-s5-shot', timeSec: start(4) + 0.14 * dur(4), type: 'shotKick' },
      { id: 'b231-s5-goal-chime', timeSec: start(4) + 0.36 * dur(4), type: 'goalChime' },
      { id: 'b231-s5-loop-reset', timeSec: start(4) + 0.56 * dur(4), type: 'tapeRewindWhoosh' },
    ];
    return withOptionalMicroSfx(cuesBreak231, schedule, microEnabled);
  }

  if (presetId === 'fc-viral-3roles' && s.length >= 6) {
    const hasScene2 = s.length >= 7;
    const s3 = hasScene2 ? 3 : 2;
    const s4 = hasScene2 ? 4 : 3;
    const s5 = hasScene2 ? 5 : 4;
    const s6 = hasScene2 ? 6 : 5;

    const cuesViral3Roles: ScheduledNaturalSfx[] = [
      // Scene 0 (0.0 -> 1.2s): Cold open visual sting — bass drop + notification ping, silent voice
      { id: 'v3r-s0-bass', timeSec: Math.max(0.002, start(0) + 0.002), type: 'bass_drop' },
      { id: 'v3r-s0-ping', timeSec: start(0) + 0.05, type: 'network_pop' },
      // Scene 1: Stop-scroll hook bass drop
      { id: 'v3r-s1-bass', timeSec: start(1) + 0.10, type: 'bass_drop' },
      // Scene 2 (only in full 38s mode): 3 sequential excuse pop cues
      ...(hasScene2
        ? ([
            { id: 'v3r-s2-pop1', timeSec: start(2) + 0.05 * dur(2), type: 'pop' },
            { id: 'v3r-s2-pop2', timeSec: start(2) + 0.36 * dur(2), type: 'pop' },
            { id: 'v3r-s2-pop3', timeSec: start(2) + 0.69 * dur(2), type: 'pop' },
          ] as ScheduledNaturalSfx[])
        : []),
      // Scene 3: Chaos -> 3v1 notification alert -> speed-ramp whoosh -> empty goal bass drop
      { id: 'v3r-s3-netpop', timeSec: start(s3) + 0.06 * dur(s3), type: 'network_pop' },
      { id: 'v3r-s3-whoosh', timeSec: start(s3) + 0.32 * dur(s3), type: 'whoosh' },
      { id: 'v3r-s3-goalbass', timeSec: start(s3) + 0.80 * dur(s3), type: 'bass_drop' },
      // Scene 4: Fast tape rewind scrub
      { id: 'v3r-s4-rewind', timeSec: start(s4) + 0.05 * dur(s4), type: 'tape_rewind' },
      // Scene 5: 4x role ticks + interception ding
      { id: 'v3r-s5-tick1', timeSec: start(s5) + 0.04 * dur(s5), type: 'tick' },
      { id: 'v3r-s5-tick2', timeSec: start(s5) + 0.28 * dur(s5), type: 'tick' },
      { id: 'v3r-s5-tick3', timeSec: start(s5) + 0.54 * dur(s5), type: 'tick' },
      { id: 'v3r-s5-tick4', timeSec: start(s5) + 0.78 * dur(s5), type: 'tick' },
      { id: 'v3r-s5-ding', timeSec: start(s5) + 0.90 * dur(s5), type: 'ding' },
      // Scene 6: Counter-attack goal chime + bass hit
      { id: 'v3r-s6-ding', timeSec: start(s6) + 0.48 * dur(s6), type: 'ding' },
      { id: 'v3r-s6-bass', timeSec: start(s6) + 0.50 * dur(s6), type: 'bass_drop' },
    ];
    return withOptionalMicroSfx(cuesViral3Roles, schedule, microEnabled);
  }

  if (presetId === 'build-out-331' && s.length >= 5) {
    const cuesBuildOut331: ScheduledNaturalSfx[] = [
      // Scene 1 (0:00–0:03.0): Fast press kick/interception + single strong Impact at tap-in (NO heartbeat, NO whistle)
      { id: 'bo331-s1-pass', timeSec: start(0) + 0.28 * dur(0), type: 'kickPass' },
      { id: 'bo331-s1-intercept', timeSec: start(0) + 0.56 * dur(0), type: 'kickPass' },
      { id: 'bo331-s1-impact', timeSec: start(0) + 0.72 * dur(0), type: 'bass_drop' },
      // Scene 2 (0:03.0–0:11.0): Smooth Whoosh as wingers stretch + clean Pop when 3-3-1 settles
      { id: 'bo331-s2-whoosh', timeSec: start(1) + 0.10 * dur(1), type: 'whoosh' },
      { id: 'bo331-s2-pop', timeSec: start(1) + 0.50 * dur(1), type: 'pop' },
      // Scene 3 (0:11.0–0:18.5): Rapid Tick-tick on wall-pass touches + clean non-musical Riser before 4v2 reveal
      { id: 'bo331-s3-tick1', timeSec: start(2) + 0.24 * dur(2), type: 'tick' },
      { id: 'bo331-s3-tick2', timeSec: start(2) + 0.46 * dur(2), type: 'tick' },
      { id: 'bo331-s3-tick3', timeSec: start(2) + 0.62 * dur(2), type: 'tick' },
      { id: 'bo331-s3-riser', timeSec: start(2) + 0.60 * dur(2), type: 'cleanRiser' },
      // Scene 4 (0:18.5–0:25.5): Short sharp Alarm at glowing red X -> Soft Release during -35dB Breath Moment
      { id: 'bo331-s4-alarm', timeSec: start(3) + 0.28 * dur(3), type: 'shortAlarm' },
      { id: 'bo331-s4-release', timeSec: start(3) + 0.54 * dur(3), type: 'softRelease' },
      // Scene 5 (0:25.5–0:29.5): Very light referee whistle at start + clean final hit near loop edge
      { id: 'bo331-s5-whistle', timeSec: start(4) + 0.02 * dur(4), type: 'lightWhistle' },
      { id: 'bo331-s5-endhit', timeSec: start(4) + 0.82 * dur(4), type: 'cleanEndHit' },
    ];
    return withOptionalMicroSfx(cuesBuildOut331, schedule, microEnabled);
  }

  if (presetId === 'sideline-trap-6v6' && s.length >= 6) {
    const cuesSidelineTrap: ScheduledNaturalSfx[] = [
      // Scene 1 (0.00s - 2.50s): Opening pass kick + double-rush warning pulse
      { id: 'st6-s1-pass', timeSec: start(0) + 0.14 * dur(0), type: 'kickPass' },
      { id: 'st6-s1-rush-warn', timeSec: start(0) + 0.56 * dur(0), type: 'warningPulse' },
      // Scene 2 (2.50s - 8.00s): Dribbler touch bypass + open street danger freeze
      { id: 'st6-s2-touch', timeSec: start(1) + 0.34 * dur(1), type: 'kickPass' },
      { id: 'st6-s2-highway', timeSec: start(1) + 0.52 * dur(1), type: 'refereeFreezeThud' },
      // Scene 3 (8.00s - 17.00s): Angled stance whoosh + interior cover lock snap
      { id: 'st6-s3-angle', timeSec: start(2) + 0.14 * dur(2), type: 'tacticalWhoosh' },
      { id: 'st6-s3-cover-lock', timeSec: start(2) + 0.62 * dur(2), type: 'wallLockSnap' },
      // Scene 4 (17.00s - 24.00s): Sideline trap triangle lock + blocked X + forced backward pass
      { id: 'st6-s4-trap-lock', timeSec: start(3) + 0.24 * dur(3), type: 'wallLockSnap' },
      { id: 'st6-s4-back-pass', timeSec: start(3) + 0.64 * dur(3), type: 'kickPass' },
      // Scene 5 (24.00s - 32.00s): Sharp warning SFX on reckless lunge collapse + inside break
      { id: 'st6-s5-sharp-alarm', timeSec: start(4) + 0.08 * dur(4), type: 'shortAlarm' },
      { id: 'st6-s5-collapse-warn', timeSec: start(4) + 0.22 * dur(4), type: 'warningPulse' },
      { id: 'st6-s5-cut-inside', timeSec: start(4) + 0.38 * dur(4), type: 'tacticalWhoosh' },
      // Scene 6 (32.00s - 38.00s): Clean recovery snap + fast gold counter passes
      { id: 'st6-s6-recover', timeSec: start(5) + 0.30 * dur(5), type: 'wallLockSnap' },
      { id: 'st6-s6-counter-1', timeSec: start(5) + 0.44 * dur(5), type: 'kickPass' },
      { id: 'st6-s6-counter-2', timeSec: start(5) + 0.64 * dur(5), type: 'kickPass' },
    ];
    return withOptionalMicroSfx(cuesSidelineTrap, schedule, microEnabled);
  }

  if (presetId === 'pedri-vs-bellingham' && s.length >= 6) {
    const cuesPedriBell: ScheduledNaturalSfx[] = [
      // Scene 1 (0.00–3.50s): Staggered Dual VS cutout/disc reveal (0.00 -> 0.95 -> 1.85) + zoom-out pop
      { id: 'pvb-s1-cutout-r', timeSec: Math.max(0.002, start(0) + 0.005), type: 'microWhoosh' },
      { id: 'pvb-s1-cutout-l', timeSec: start(0) + Math.min(0.95, 0.27 * dur(0)), type: 'microWhoosh' },
      { id: 'pvb-s1-vs-pop', timeSec: start(0) + Math.min(1.85, 0.53 * dur(0)), type: 'microConfirmPop' },
      { id: 'pvb-s1-pitch-set', timeSec: start(0) + 0.78 * dur(0), type: 'microConfirmPop' },
      // Scene 2 (3.50–9.00s): Split zones illumination (Pedri Control vs Bellingham Decisive)
      { id: 'pvb-s2-zone-in', timeSec: start(1) + 0.08 * dur(1), type: 'microWhoosh' },
      { id: 'pvb-s2-pedri-zone', timeSec: start(1) + 0.24 * dur(1), type: 'microConfirmPop' },
      { id: 'pvb-s2-bell-zone', timeSec: start(1) + 0.56 * dur(1), type: 'microConfirmPop' },
      // Scene 3 (9.00–16.50s): 3-man press trap warning -> half-turn escape -> line-breaking pass
      { id: 'pvb-s3-trap-warn', timeSec: start(2) + 0.16 * dur(2), type: 'microErrorPulse' },
      { id: 'pvb-s3-halfturn', timeSec: start(2) + 0.44 * dur(2), type: 'microWhoosh' },
      { id: 'pvb-s3-through-kick', timeSec: start(2) + 0.62 * dur(2), type: 'microBallKick' },
      { id: 'pvb-s3-split-confirm', timeSec: start(2) + 0.80 * dur(2), type: 'microConfirmPop' },
      // Scene 4 (16.50–24.00s): Quiet shadow 6/10 pulse -> wide cross kick -> late box surge -> top-corner goal
      { id: 'pvb-s4-quiet-warn', timeSec: start(3) + 0.14 * dur(3), type: 'microErrorPulse' },
      { id: 'pvb-s4-cross-kick', timeSec: start(3) + 0.42 * dur(3), type: 'microBallKick' },
      { id: 'pvb-s4-surge-whoosh', timeSec: start(3) + 0.56 * dur(3), type: 'microWhoosh' },
      { id: 'pvb-s4-finish-shot', timeSec: start(3) + 0.72 * dur(3), type: 'shotKick' },
      { id: 'pvb-s4-goal-chime', timeSec: start(3) + 0.78 * dur(3), type: 'goalChime' },
      // Scene 5 (24.00–31.00s): Pedri build -> line-splitting pass -> Bellingham finish combo
      { id: 'pvb-s5-pedri-kick', timeSec: start(4) + 0.24 * dur(4), type: 'microBallKick' },
      { id: 'pvb-s5-combo-whoosh', timeSec: start(4) + 0.46 * dur(4), type: 'microWhoosh' },
      { id: 'pvb-s5-bell-kick', timeSec: start(4) + 0.64 * dur(4), type: 'microBallKick' },
      { id: 'pvb-s5-combo-confirm', timeSec: start(4) + 0.82 * dur(4), type: 'microConfirmPop' },
      // Scene 6 (31.00–36.50s): Pull-back VS cutouts return + debate card confirm
      { id: 'pvb-s6-pullback', timeSec: start(5) + 0.08 * dur(5), type: 'microWhoosh' },
      { id: 'pvb-s6-vs-return', timeSec: start(5) + 0.24 * dur(5), type: 'microConfirmPop' },
    ];
    return withOptionalMicroSfx(cuesPedriBell, schedule, microEnabled);
  }

  const cues: ScheduledNaturalSfx[] = [
    // Scene 1: smooth build-up passes + counter-attack snap-cut at 0.55 * clipDur[0]
    { id: 's1-pass-1', timeSec: start(0) + 0.08 * dur(0), type: 'kickPass' },
    { id: 's1-pass-2', timeSec: start(0) + 0.30 * dur(0), type: 'kickPass' },
    { id: 's1-cut-warning', timeSec: start(0) + 0.55 * dur(0), type: 'warningPulse' },

    // Scene 2: intercepted pass + freeze-thud at 0.62 * clipDur[1]
    { id: 's2-pass-intercepted', timeSec: start(1) + 0.52 * dur(1), type: 'kickPass' },
    { id: 's2-freeze-thud', timeSec: start(1) + 0.62 * dur(1), type: 'refereeFreezeThud' },

    // Scene 3: rewind whoosh at sceneStart[2] + midfield pass
    { id: 's3-rewind-whoosh', timeSec: start(2), type: 'tapeRewindWhoosh' },
    { id: 's3-pass-cm', timeSec: start(2) + 0.55 * dur(2), type: 'kickPass' },

    // Scene 4: triangle whoosh at 0.35 * clipDur[3], wing pass, & rising shot + net swish at 0.85 * clipDur[3]
    { id: 's4-triangle-whoosh', timeSec: start(3) + 0.35 * dur(3), type: 'tacticalWhoosh' },
    { id: 's4-pass-rw', timeSec: start(3) + 0.62 * dur(3), type: 'kickPass' },
    { id: 's4-shot', timeSec: start(3) + 0.85 * dur(3), type: 'shotKick' },

    // Scene 5: 3 vs 2 warning pulse at 0.28 * clipDur[4] & 4-man wall lock-snap at 0.58 * clipDur[4]
    { id: 's5-warning-pulse', timeSec: start(4) + 0.28 * dur(4), type: 'warningPulse' },
    { id: 's5-wall-lock-snap', timeSec: start(4) + 0.58 * dur(4), type: 'wallLockSnap' },
  ];

  return withOptionalMicroSfx(cues, schedule, microEnabled);
}

export function findCrossedSfxCues(
  prevSec: number,
  nextSec: number,
  cues: ScheduledNaturalSfx[]
): ScheduledNaturalSfx[] {
  if (nextSec < prevSec) return [];
  if (nextSec - prevSec > 0.65 && prevSec >= 0) return [];
  return cues.filter((c) => c.timeSec > prevSec && c.timeSec <= nextSec);
}

/**
 * Pure leading-silence index scanner (kept for unit tests & edge checks).
 */
export function findLeadingSilenceEndIndex(
  channelDataList: Float32Array[],
  threshold = SILENCE_AMPLITUDE_THRESHOLD,
  padSamples = 0
): number {
  const numChannels = channelDataList.length;
  if (numChannels === 0) return 0;
  const len = channelDataList[0]?.length ?? 0;
  if (len === 0) return 0;

  for (let i = 0; i < len; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = channelDataList[ch]?.[i] ?? 0;
      if (Math.abs(sample) >= threshold) {
        return Math.max(0, i - padSamples);
      }
    }
  }
  return 0;
}

export function findTrailingSilenceStartIndex(
  channelDataList: Float32Array[],
  threshold = SILENCE_AMPLITUDE_THRESHOLD,
  breathSamples = 0,
  minIndex = 0
): number {
  const numChannels = channelDataList.length;
  if (numChannels === 0) return 0;
  const len = channelDataList[0]?.length ?? 0;
  if (len === 0) return 0;

  for (let i = len - 1; i >= minIndex; i--) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = channelDataList[ch]?.[i] ?? 0;
      if (Math.abs(sample) >= threshold) {
        return Math.min(len, i + 1 + breathSamples);
      }
    }
  }
  return len;
}

export function trimSilenceFromBuffer(
  ctx: BaseAudioContext,
  source: AudioBuffer,
  threshold = SILENCE_AMPLITUDE_THRESHOLD,
  trailingBreathSec = TRAILING_BREATH_SEC
): { buffer: AudioBuffer; trimmedLeadingSec: number; trimmedTrailingSec: number } {
  const channels: Float32Array[] = [];
  for (let c = 0; c < source.numberOfChannels; c++) {
    channels.push(source.getChannelData(c));
  }
  const padSamples = Math.round(source.sampleRate * CLIP_EDGE_MARGIN_SEC);
  const startIdx = findLeadingSilenceEndIndex(channels, threshold, padSamples);
  const breathSamples = Math.round(source.sampleRate * trailingBreathSec);
  const endIdx = findTrailingSilenceStartIndex(channels, threshold, breathSamples, startIdx);
  const newLen = Math.max(1, endIdx - startIdx);

  const out = ctx.createBuffer(source.numberOfChannels, newLen, source.sampleRate);
  const fadeInSamples = Math.min(Math.round(source.sampleRate * 0.005), newLen);
  const fadeOutSamples = Math.min(Math.round(source.sampleRate * 0.015), newLen);

  for (let c = 0; c < source.numberOfChannels; c++) {
    const src = channels[c]!;
    const dst = out.getChannelData(c);
    dst.set(src.subarray(startIdx, startIdx + newLen));
    for (let i = 0; i < fadeInSamples; i++) {
      dst[i] = (dst[i] ?? 0) * (i / fadeInSamples);
    }
    for (let i = 0; i < fadeOutSamples; i++) {
      const idx = newLen - 1 - i;
      dst[idx] = (dst[idx] ?? 0) * (i / fadeOutSamples);
    }
  }

  return {
    buffer: out,
    trimmedLeadingSec: startIdx / source.sampleRate,
    trimmedTrailingSec: Math.max(0, (source.length - endIdx) / source.sampleRate),
  };
}

/**
 * Generates deterministic subtle filtered open-pitch/turf air ambience (zero music).
 */
function createTurfAmbienceBuffer(ctx: BaseAudioContext, durationSec = 4.0): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * durationSec));
  const buf = ctx.createBuffer(2, len, sr);

  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let seed = ch === 0 ? 44117 : 98213;
    let lp1 = 0;
    let lp2 = 0;
    let bp = 0;

    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 4294967296) * 2 - 1;
      lp1 = lp1 * 0.96 + white * 0.04;
      lp2 = lp2 * 0.992 + lp1 * 0.008;
      bp = lp1 - lp2;
      const airSwell = 0.85 + 0.15 * Math.sin((i / len) * Math.PI * 2 + ch * 1.4);
      data[i] = Math.max(-0.85, Math.min(0.85, (lp2 * 0.7 + bp * 0.45) * 1.8 * airSwell));
    }

    const seam = Math.min(Math.floor(sr * 0.1), Math.floor(len / 4));
    for (let i = 0; i < seam; i++) {
      const k = i / seam;
      data[i] = (data[i] ?? 0) * k + (data[len - seam + i] ?? 0) * (1 - k);
    }
  }

  return buf;
}

/**
 * Generates a subtle, modern cinematic sports underscore bed (108 BPM muted sub-pulse + warm D5 harmonic pad)
 * used EXCLUSIVELY for Project 001 ('blind-side-001') so existing 7v7-231 and 5v5-121 remain 100% music-free.
 */
function createCinematicSportsBedBuffer(ctx: BaseAudioContext, durationSec: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const safeDur = Math.max(1.0, durationSec);
  const len = Math.max(1, Math.ceil(sr * safeDur));
  const buf = ctx.createBuffer(2, len, sr);
  const beatDur = 60 / 108; // 108 BPM clean tactical rhythm

  const left = buf.getChannelData(0);
  const right = buf.getChannelData(1);

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const progress = t / safeDur;

    // Gentle energy arc: restrained in hook/position, lifts subtly on diagonal burst & pass, resolves cleanly
    const arc =
      progress < 0.1
        ? 0.55 + 0.45 * (progress / 0.1)
        : progress < 0.42
          ? 0.72
          : progress < 0.78
            ? 0.72 + 0.28 * Math.sin(((progress - 0.42) / 0.36) * Math.PI)
            : 0.78 * (1 - Math.max(0, (progress - 0.88) / 0.12));

    // Soft rhythmic sub-pulse on each beat (very subtle, rounded envelope)
    const beatPhase = (t % beatDur) / beatDur;
    const pulseEnv = Math.exp(-beatPhase * 7.5);
    const subPulse = Math.sin(2 * Math.PI * 55 * t) * pulseEnv * 0.42;

    // Warm dark sports pad (D2 73.42 Hz + A2 110 Hz + soft D3 146.83 Hz harmonic)
    const padL =
      Math.sin(2 * Math.PI * 73.42 * t) * 0.34 +
      Math.sin(2 * Math.PI * 110.0 * t + 0.3) * 0.22 +
      Math.sin(2 * Math.PI * 146.83 * t + 0.9) * 0.10;
    const padR =
      Math.sin(2 * Math.PI * 73.42 * t + 0.12) * 0.34 +
      Math.sin(2 * Math.PI * 110.0 * t + 0.85) * 0.22 +
      Math.sin(2 * Math.PI * 146.83 * t + 1.45) * 0.10;

    // Subtle off-beat muted tick (only during active burst scenes 0.40..0.80)
    const activeTick = progress >= 0.40 && progress <= 0.80 ? 1 : 0;
    const halfBeat = ((t + beatDur * 0.5) % beatDur) / beatDur;
    const tickEnv = Math.exp(-halfBeat * 28);
    const tick = activeTick * Math.sin(2 * Math.PI * 220 * t) * tickEnv * 0.12;

    const fadeIn = Math.min(1, t / 0.35);
    const fadeOut = Math.min(1, Math.max(0, (safeDur - t) / 0.65));
    const env = arc * fadeIn * fadeOut;

    left[i] = Math.max(-0.9, Math.min(0.9, (subPulse + padL + tick) * env));
    right[i] = Math.max(-0.9, Math.min(0.9, (subPulse + padR + tick) * env));
  }

  return buf;
}

/**
 * Generates a continuous 100 BPM bass-heavy lo-fi trap bed from 0s to durationSec
 * with zero cuts, built exclusively for FC_AR_VIRAL_3ROLES_V1 ('fc-viral-3roles').
 */
export function createLoFiTrap100BpmBedBuffer(
  ctx: BaseAudioContext,
  durationSec: number
): AudioBuffer {
  const sr = ctx.sampleRate;
  const safeDur = Math.max(1.0, durationSec);
  const len = Math.max(1, Math.ceil(sr * safeDur));
  const buf = ctx.createBuffer(2, len, sr);
  const beatDur = 60 / 100; // 100 BPM = 0.60s per beat
  const barDur = beatDur * 4; // 2.40s per 4/4 bar

  const left = buf.getChannelData(0);
  const right = buf.getChannelData(1);

  let noiseSeed = 734219;
  let lpNoise = 0;

  // Minor chord cycle (2 bars each): Am -> Fmaj7 -> Dm9 -> Em7
  const roots = [55.0, 43.65, 36.71, 41.2];
  const chords: Array<[number, number, number]> = [
    [220.0, 261.63, 329.63], // Am
    [174.61, 220.0, 329.63], // Fmaj7
    [146.83, 220.0, 261.63], // Dm7
    [164.81, 246.94, 293.66], // Em7
  ];

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const barIdx = Math.floor(t / barDur);
    const barPhase = (t % barDur) / beatDur; // 0..4 beats inside bar
    const progIdx = Math.floor(barIdx / 2) % chords.length;
    const rootHz = roots[progIdx]!;
    const [c1, c2, c3] = chords[progIdx]!;

    // 808 Sub-Kick hits at beat 0.0 and beat 2.5 (trap syncopation)
    let sub808 = 0;
    const kicks = [0.0, 2.5];
    for (const kBeat of kicks) {
      const dt = barPhase - kBeat;
      if (dt >= 0 && dt < 0.85) {
        const kSec = dt * beatDur;
        const pitchGlide = rootHz + 78 * Math.exp(-kSec * 42);
        const kEnv = Math.min(1, kSec / 0.006) * Math.exp(-kSec * 4.4);
        sub808 += Math.sin(2 * Math.PI * pitchGlide * kSec) * kEnv * 0.62;
      }
    }

    // Muted warm snare/clap transient on beat 1.0 & 3.0
    noiseSeed = (noiseSeed * 1664525 + 1013904223) >>> 0;
    const white = (noiseSeed / 4294967296) * 2 - 1;
    lpNoise = lpNoise * 0.72 + white * 0.28;
    const hpNoise = white - lpNoise;

    let snare = 0;
    for (const sBeat of [1.0, 3.0]) {
      const dt = barPhase - sBeat;
      if (dt >= 0 && dt < 0.22) {
        const sSec = dt * beatDur;
        const sEnv = Math.exp(-sSec * 24);
        snare += (lpNoise * 0.34 + Math.sin(2 * Math.PI * 185 * sSec) * 0.16) * sEnv;
      }
    }

    // Crisp 8th-note hi-hat groove (lo-fi gentle velocity swing)
    const eighthPos = (barPhase * 2) % 1;
    const eighthSec = (eighthPos * beatDur) / 2;
    const eighthIndex = Math.floor(barPhase * 2);
    const hatAccent = eighthIndex % 2 === 0 ? 0.11 : 0.065;
    const hat = hpNoise * Math.exp(-eighthSec * 72) * hatAccent;

    // Warm dark lo-fi chord Rhodes pad
    const barEnv = 0.88 + 0.12 * Math.sin(Math.PI * Math.min(1, barPhase / 4));
    const padL =
      (Math.sin(2 * Math.PI * c1 * t) * 0.15 +
        Math.sin(2 * Math.PI * c2 * t + 0.2) * 0.10 +
        Math.sin(2 * Math.PI * c3 * t + 0.5) * 0.07) *
      barEnv;
    const padR =
      (Math.sin(2 * Math.PI * c1 * t + 0.08) * 0.15 +
        Math.sin(2 * Math.PI * c2 * t + 0.55) * 0.10 +
        Math.sin(2 * Math.PI * c3 * t + 1.05) * 0.07) *
      barEnv;

    const fadeIn = Math.min(1, t / 0.06);
    const fadeOut = Math.min(1, Math.max(0, (safeDur - t) / 0.2));
    const masterEnv = fadeIn * fadeOut;

    left[i] = Math.max(-0.92, Math.min(0.92, (sub808 + snare + hat + padL) * masterEnv));
    right[i] = Math.max(-0.92, Math.min(0.92, (sub808 + snare * 0.96 - hat * 0.8 + padR) * masterEnv));
  }

  return buf;
}

export const DIEGETIC_ROOM_TONE_GAIN = Math.pow(10, -28 / 20); // -28 dB (~0.03981)
export const DIEGETIC_TURF_PULSE_GAIN = Math.pow(10, -32 / 20); // -32 dB (~0.02512)
export const DIEGETIC_BREATH_DIP_GAIN = Math.pow(10, -35 / 20); // -35 dB (~0.01778)
export const DIEGETIC_LOOP_RISE_GAIN = Math.pow(10, -26.5 / 20); // gentle loop lift (~0.04732)

/**
 * Pure envelope curve for the zero-music Diegetic Sound Bed used by 'build-out-331':
 * - Continuous -28 dB open-pitch room tone from 0.00s
 * - Smooth Breath Moment dip to -35 dB during Scene 4 solution reveal (~1.0s)
 * - Gentle rise across Scene 5 for an effortless seamless loop
 */
export function computeDiegeticBedGainAtTime(
  t: number,
  durationSec: number,
  breathStartSec: number,
  breathEndSec: number,
  scene5StartSec: number
): number {
  const safeDur = Math.max(1.0, durationSec);
  const clampedT = Math.max(0, Math.min(safeDur, t));
  const rampIn = 0.18;
  const rampOut = 0.24;

  // Breath Moment dip (-28dB -> -35dB -> -28dB)
  if (breathEndSec > breathStartSec) {
    if (clampedT >= breathStartSec && clampedT <= breathEndSec) {
      if (clampedT < breathStartSec + rampIn) {
        const u = (clampedT - breathStartSec) / rampIn;
        const k = 0.5 - 0.5 * Math.cos(Math.PI * u);
        return DIEGETIC_ROOM_TONE_GAIN + (DIEGETIC_BREATH_DIP_GAIN - DIEGETIC_ROOM_TONE_GAIN) * k;
      }
      return DIEGETIC_BREATH_DIP_GAIN;
    }
    if (clampedT > breathEndSec && clampedT < breathEndSec + rampOut) {
      const u = (clampedT - breathEndSec) / rampOut;
      const k = 0.5 - 0.5 * Math.cos(Math.PI * u);
      return DIEGETIC_BREATH_DIP_GAIN + (DIEGETIC_ROOM_TONE_GAIN - DIEGETIC_BREATH_DIP_GAIN) * k;
    }
  }

  // Scene 5 gentle loop rise (-28dB -> -26.5dB)
  if (clampedT >= scene5StartSec && safeDur > scene5StartSec) {
    const u = Math.max(0, Math.min(1, (clampedT - scene5StartSec) / (safeDur - scene5StartSec)));
    return DIEGETIC_ROOM_TONE_GAIN + (DIEGETIC_LOOP_RISE_GAIN - DIEGETIC_ROOM_TONE_GAIN) * u;
  }

  return DIEGETIC_ROOM_TONE_GAIN;
}

/**
 * Generates a strictly ZERO-MUSIC Diegetic Sound Bed for 'build-out-331':
 * - Continuous filtered open-pitch turf & stadium air room tone at -28 dB from 0.00s
 * - Subtle diegetic turf/ball-step pulses every ~3.4s at -32 dB (breaks cold silence naturally)
 * - Smooth -35 dB Breath Moment dip in Scene 4 (~55% into Scene 4 for 1.0s)
 * - Gentle lift in Scene 5 for a smooth loop transition
 */
export function createDiegeticStadiumBedBuffer(
  ctx: BaseAudioContext,
  durationSec: number,
  schedule?: SceneSchedule | null
): AudioBuffer {
  const sr = ctx.sampleRate;
  const safeDur = Math.max(1.0, durationSec);
  const len = Math.max(1, Math.ceil(sr * safeDur));
  const buf = ctx.createBuffer(2, len, sr);

  const s4 = schedule?.scenes[3];
  const s5 = schedule?.scenes[4];
  const s4Start = s4?.startSec ?? safeDur * (18.5 / 29.5);
  const s4Dur = s4 ? Math.max(0.8, s4.endSec - s4.startSec) : safeDur * (7.0 / 29.5);
  const breathStartSec = s4Start + s4Dur * 0.52;
  const breathEndSec = Math.min(s4Start + s4Dur * 0.92, breathStartSec + 1.05);
  const scene5StartSec = s5?.startSec ?? safeDur * (25.5 / 29.5);

  const pulseIntervalSec = 3.4;

  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let seed = ch === 0 ? 331019 : 881423;
    let lp1 = 0;
    let lp2 = 0;
    let bp = 0;
    let pulseLp = 0;

    for (let i = 0; i < len; i++) {
      const t = i / sr;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 4294967296) * 2 - 1;

      // Filtered open-pitch stadium air / room tone (strictly non-tonal noise spectrum)
      lp1 = lp1 * 0.955 + white * 0.045;
      lp2 = lp2 * 0.991 + lp1 * 0.009;
      bp = lp1 - lp2;
      const airMotion = 0.88 + 0.12 * Math.sin(t * 0.65 + ch * 1.3);
      const roomSample = (lp2 * 0.72 + bp * 0.48) * 1.95 * airMotion;

      const roomGain = computeDiegeticBedGainAtTime(
        t,
        safeDur,
        breathStartSec,
        breathEndSec,
        scene5StartSec
      );

      // Subtle diegetic turf footstep / grass brush pulse every ~3.4s at -32 dB
      const pulsePhase = (t + 1.1) % pulseIntervalSec;
      let turfPulse = 0;
      if (pulsePhase < 0.095) {
        pulseLp = pulseLp * 0.84 + white * 0.16;
        const env = Math.sin((pulsePhase / 0.095) * Math.PI) * Math.exp(-pulsePhase * 18);
        // Suppress pulse during Breath Moment so the 1.0s dip stays clean & focused
        const inBreath = t >= breathStartSec && t <= breathEndSec ? 0.25 : 1.0;
        const panScale = ch === 0 ? 1.0 : 0.86;
        turfPulse = pulseLp * env * DIEGETIC_TURF_PULSE_GAIN * 2.2 * inBreath * panScale;
      }

      // 0.00s instant start with click-free 12ms micro fade-in & seamless tail
      const microIn = Math.min(1, t / 0.012);
      const microOut = Math.min(1, Math.max(0, (safeDur - t) / 0.04));
      const sample = (roomSample * roomGain + turfPulse) * microIn * microOut;
      data[i] = Math.max(-0.5, Math.min(0.5, sample));
    }
  }

  return buf;
}

function createNoiseBurstBuffer(ctx: BaseAudioContext, durationSec: number, seedInit = 12345): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = seedInit;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 4294967296) * 2 - 1;
  }
  return buf;
}

/**
 * Schedules a single realistic natural pitch SFX cue onto any BaseAudioContext
 * (works identically on live AudioContext for preview and OfflineAudioContext for MP4 export).
 */
export function scheduleNaturalSfxOnContext(
  ctx: BaseAudioContext,
  destination: AudioNode,
  type: NaturalSfxType,
  whenSec: number
): void {
  const t = Math.max(0, whenSec);

  switch (type) {
    case 'kickPass': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.085);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.62, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(g);
      g.connect(destination);
      osc.start(t);
      osc.stop(t + 0.12);

      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.04, 1901);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 650;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.18, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      nSrc.connect(filt);
      filt.connect(ng);
      ng.connect(destination);
      nSrc.start(t);
      break;
    }

    case 'shotKick': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(205, t);
      osc.frequency.exponentialRampToValueAtTime(40, t + 0.16);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.92, t + 0.007);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
      osc.connect(g);
      g.connect(destination);
      osc.start(t);
      osc.stop(t + 0.22);

      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.32, 2480);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 1.4;
      filt.frequency.setValueAtTime(1850, t + 0.14);
      filt.frequency.exponentialRampToValueAtTime(760, t + 0.42);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, t + 0.13);
      ng.gain.linearRampToValueAtTime(0.38, t + 0.18);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
      nSrc.connect(filt);
      filt.connect(ng);
      ng.connect(destination);
      nSrc.start(t + 0.13);
      break;
    }

    case 'refereeFreezeThud': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(118, t);
      osc.frequency.exponentialRampToValueAtTime(44, t + 0.2);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.68, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(destination);
      osc.start(t);
      osc.stop(t + 0.26);

      const wOsc = ctx.createOscillator();
      const wg = ctx.createGain();
      wOsc.type = 'sine';
      wOsc.frequency.setValueAtTime(1020, t);
      wOsc.frequency.exponentialRampToValueAtTime(840, t + 0.11);
      wg.gain.setValueAtTime(0.001, t);
      wg.gain.linearRampToValueAtTime(0.11, t + 0.012);
      wg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      wOsc.connect(wg);
      wg.connect(destination);
      wOsc.start(t);
      wOsc.stop(t + 0.13);
      break;
    }

    case 'tapeRewindWhoosh': {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.55, 1100);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 2.4;
      filt.frequency.setValueAtTime(360, t);
      filt.frequency.exponentialRampToValueAtTime(2200, t + 0.36);
      filt.frequency.exponentialRampToValueAtTime(520, t + 0.52);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.45, t + 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.54);

      nSrc.connect(filt);
      filt.connect(g);
      g.connect(destination);
      nSrc.start(t);

      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(180, t);
      osc.frequency.exponentialRampToValueAtTime(760, t + 0.42);
      og.gain.setValueAtTime(0.001, t);
      og.gain.linearRampToValueAtTime(0.16, t + 0.1);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
      osc.connect(og);
      og.connect(destination);
      osc.start(t);
      osc.stop(t + 0.48);
      break;
    }

    case 'tacticalWhoosh': {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.42, 2020);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 1.6;
      filt.frequency.setValueAtTime(420, t);
      filt.frequency.exponentialRampToValueAtTime(1250, t + 0.22);
      filt.frequency.exponentialRampToValueAtTime(380, t + 0.4);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.28, t + 0.1);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.41);

      nSrc.connect(filt);
      filt.connect(g);
      g.connect(destination);
      nSrc.start(t);
      break;
    }

    case 'warningPulse': {
      [0, 0.24].forEach((offset) => {
        const onset = t + offset;
        const osc = ctx.createOscillator();
        const filt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(122, onset);
        osc.frequency.exponentialRampToValueAtTime(88, onset + 0.18);
        filt.type = 'lowpass';
        filt.frequency.value = 340;
        g.gain.setValueAtTime(0.001, onset);
        g.gain.linearRampToValueAtTime(0.32, onset + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, onset + 0.2);
        osc.connect(filt);
        filt.connect(g);
        g.connect(destination);
        osc.start(onset);
        osc.stop(onset + 0.22);
      });
      break;
    }

    case 'wallLockSnap': {
      const thud = ctx.createOscillator();
      const tg = ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(130, t);
      thud.frequency.exponentialRampToValueAtTime(54, t + 0.11);
      tg.gain.setValueAtTime(0.001, t);
      tg.gain.linearRampToValueAtTime(0.55, t + 0.005);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      thud.connect(tg);
      tg.connect(destination);
      thud.start(t);
      thud.stop(t + 0.14);

      const snap = ctx.createOscillator();
      const sg = ctx.createGain();
      snap.type = 'triangle';
      snap.frequency.setValueAtTime(920, t);
      snap.frequency.exponentialRampToValueAtTime(280, t + 0.045);
      sg.gain.setValueAtTime(0.3, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
      snap.connect(sg);
      sg.connect(destination);
      snap.start(t);
      snap.stop(t + 0.06);
      break;
    }

    case 'goalChime': {
      [587.33, 880].forEach((freq, idx) => {
        const onset = t + idx * 0.06;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, onset);
        g.gain.setValueAtTime(0.001, onset);
        g.gain.linearRampToValueAtTime(0.24, onset + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, onset + 0.34);
        osc.connect(g);
        g.connect(destination);
        osc.start(onset);
        osc.stop(onset + 0.36);
      });
      break;
    }

    case 'cardPop': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, t);
      osc.frequency.exponentialRampToValueAtTime(660, t + 0.055);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.26, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(g);
      g.connect(destination);
      osc.start(t);
      osc.stop(t + 0.1);
      break;
    }

    case 'bass_drop': {
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(118, t);
      sub.frequency.exponentialRampToValueAtTime(36, t + 0.28);
      sg.gain.setValueAtTime(0.001, t);
      sg.gain.linearRampToValueAtTime(0.88, t + 0.01);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      sub.connect(sg);
      sg.connect(destination);
      sub.start(t);
      sub.stop(t + 0.38);

      const punch = ctx.createOscillator();
      const pg = ctx.createGain();
      punch.type = 'triangle';
      punch.frequency.setValueAtTime(190, t);
      punch.frequency.exponentialRampToValueAtTime(52, t + 0.08);
      pg.gain.setValueAtTime(0.42, t);
      pg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      punch.connect(pg);
      pg.connect(destination);
      punch.start(t);
      punch.stop(t + 0.1);
      break;
    }

    case 'pop': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, t);
      osc.frequency.exponentialRampToValueAtTime(780, t + 0.045);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.32, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      osc.connect(g);
      g.connect(destination);
      osc.start(t);
      osc.stop(t + 0.085);
      break;
    }

    case 'whoosh': {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.36, 7342);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 1.8;
      filt.frequency.setValueAtTime(340, t);
      filt.frequency.exponentialRampToValueAtTime(1650, t + 0.16);
      filt.frequency.exponentialRampToValueAtTime(420, t + 0.34);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.36, t + 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);

      nSrc.connect(filt);
      filt.connect(g);
      g.connect(destination);
      nSrc.start(t);
      break;
    }

    case 'tape_rewind': {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.48, 3917);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 2.8;
      filt.frequency.setValueAtTime(420, t);
      filt.frequency.exponentialRampToValueAtTime(2400, t + 0.28);
      filt.frequency.exponentialRampToValueAtTime(560, t + 0.45);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.46, t + 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
      nSrc.connect(filt);
      filt.connect(g);
      g.connect(destination);
      nSrc.start(t);

      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(980, t + 0.32);
      osc.frequency.exponentialRampToValueAtTime(310, t + 0.44);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;
      og.gain.setValueAtTime(0.001, t);
      og.gain.linearRampToValueAtTime(0.18, t + 0.08);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(lp);
      lp.connect(og);
      og.connect(destination);
      osc.start(t);
      osc.stop(t + 0.47);
      break;
    }

    case 'tick': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1450, t);
      osc.frequency.exponentialRampToValueAtTime(620, t + 0.024);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.32, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.036);
      osc.connect(g);
      g.connect(destination);
      osc.start(t);
      osc.stop(t + 0.045);
      break;
    }

    case 'ding': {
      [784.0, 1174.66].forEach((freq, idx) => {
        const onset = t + idx * 0.045;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, onset);
        g.gain.setValueAtTime(0.001, onset);
        g.gain.linearRampToValueAtTime(0.28, onset + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, onset + 0.34);
        osc.connect(g);
        g.connect(destination);
        osc.start(onset);
        osc.stop(onset + 0.36);
      });
      break;
    }

    case 'network_pop': {
      [523.25, 659.25].forEach((freq, idx) => {
        const onset = t + idx * 0.05;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, onset);
        g.gain.setValueAtTime(0.001, onset);
        g.gain.linearRampToValueAtTime(0.25, onset + 0.006);
        g.gain.exponentialRampToValueAtTime(0.001, onset + 0.14);
        osc.connect(g);
        g.connect(destination);
        osc.start(onset);
        osc.stop(onset + 0.15);
      });
      break;
    }

    case 'cleanRiser': {
      // Strictly non-musical filtered air/turf pressure riser before 4v2 reveal
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.72, 33107);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 2.6;
      filt.frequency.setValueAtTime(310, t);
      filt.frequency.exponentialRampToValueAtTime(2450, t + 0.62);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.28, t + 0.56);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      nSrc.connect(filt);
      filt.connect(g);
      g.connect(destination);
      nSrc.start(t);
      break;
    }

    case 'shortAlarm': {
      // Brief sharp tactical danger double-blip at glowing red X (non-musical)
      [0, 0.085].forEach((offset) => {
        const onset = t + offset;
        const osc = ctx.createOscillator();
        const filt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(580, onset);
        osc.frequency.exponentialRampToValueAtTime(420, onset + 0.055);
        filt.type = 'bandpass';
        filt.frequency.value = 950;
        filt.Q.value = 1.6;
        g.gain.setValueAtTime(0.001, onset);
        g.gain.linearRampToValueAtTime(0.24, onset + 0.006);
        g.gain.exponentialRampToValueAtTime(0.001, onset + 0.068);
        osc.connect(filt);
        filt.connect(g);
        g.connect(destination);
        osc.start(onset);
        osc.stop(onset + 0.075);
      });
      break;
    }

    case 'softRelease': {
      // Clean open-air release tone as GK opens the opposite flank during -35dB Breath Moment
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.34, 33199);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 1.5;
      filt.frequency.setValueAtTime(1150, t);
      filt.frequency.exponentialRampToValueAtTime(420, t + 0.3);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, t);
      ng.gain.linearRampToValueAtTime(0.18, t + 0.045);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      nSrc.connect(filt);
      filt.connect(ng);
      ng.connect(destination);
      nSrc.start(t);

      const thump = ctx.createOscillator();
      const tg = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(220, t);
      thump.frequency.exponentialRampToValueAtTime(110, t + 0.14);
      tg.gain.setValueAtTime(0.001, t);
      tg.gain.linearRampToValueAtTime(0.22, t + 0.012);
      tg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      thump.connect(tg);
      tg.connect(destination);
      thump.start(t);
      thump.stop(t + 0.18);
      break;
    }

    case 'lightWhistle': {
      // Very light short referee whistle at Scene 5 transition
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2720, t);
      osc.frequency.linearRampToValueAtTime(2640, t + 0.17);
      lfo.type = 'sine';
      lfo.frequency.value = 34;
      lfoGain.gain.value = 0.035;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.13, t + 0.015);
      g.gain.setValueAtTime(0.11, t + 0.13);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      lfo.connect(lfoGain);
      lfoGain.connect(g.gain);
      osc.connect(g);
      g.connect(destination);
      osc.start(t);
      lfo.start(t);
      osc.stop(t + 0.2);
      lfo.stop(t + 0.2);
      break;
    }

    case 'cleanEndHit': {
      // Crisp tight broadcast closing hit (non-musical)
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(142, t);
      sub.frequency.exponentialRampToValueAtTime(46, t + 0.16);
      sg.gain.setValueAtTime(0.001, t);
      sg.gain.linearRampToValueAtTime(0.58, t + 0.008);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      sub.connect(sg);
      sg.connect(destination);
      sub.start(t);
      sub.stop(t + 0.22);

      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.055, 33155);
      const filt = ctx.createBiquadFilter();
      filt.type = 'highpass';
      filt.frequency.value = 1200;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.16, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      nSrc.connect(filt);
      filt.connect(ng);
      ng.connect(destination);
      nSrc.start(t);
      break;
    }

    case 'microWhoosh': {
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.28, 8401);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 1.9;
      filt.frequency.setValueAtTime(360, t);
      filt.frequency.exponentialRampToValueAtTime(1480, t + 0.12);
      filt.frequency.exponentialRampToValueAtTime(460, t + 0.26);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.56, t + 0.065);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.27);
      nSrc.connect(filt);
      filt.connect(g);
      g.connect(destination);
      nSrc.start(t);
      break;
    }

    case 'microErrorPulse': {
      [0, 0.13].forEach((offset) => {
        const onset = t + offset;
        const osc = ctx.createOscillator();
        const filt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(145, onset);
        osc.frequency.exponentialRampToValueAtTime(74, onset + 0.11);
        filt.type = 'lowpass';
        filt.frequency.value = 380;
        g.gain.setValueAtTime(0.001, onset);
        g.gain.linearRampToValueAtTime(0.54, onset + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, onset + 0.12);
        osc.connect(filt);
        filt.connect(g);
        g.connect(destination);
        osc.start(onset);
        osc.stop(onset + 0.13);
      });
      break;
    }

    case 'microConfirmPop': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(920, t + 0.055);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.58, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(g);
      g.connect(destination);
      osc.start(t);
      osc.stop(t + 0.12);

      const chime = ctx.createOscillator();
      const cg = ctx.createGain();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(1046.5, t + 0.025);
      cg.gain.setValueAtTime(0.001, t + 0.025);
      cg.gain.linearRampToValueAtTime(0.28, t + 0.036);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      chime.connect(cg);
      cg.connect(destination);
      chime.start(t + 0.025);
      chime.stop(t + 0.17);
      break;
    }

    case 'microBallKick': {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(182, t);
      osc.frequency.exponentialRampToValueAtTime(54, t + 0.075);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.72, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
      osc.connect(g);
      g.connect(destination);
      osc.start(t);
      osc.stop(t + 0.11);

      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBurstBuffer(ctx, 0.035, 9204);
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 740;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.24, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
      nSrc.connect(filt);
      filt.connect(ng);
      ng.connect(destination);
      nSrc.start(t);
      break;
    }
  }
}

/**
 * Resamples any mono Float32 PCM clip cleanly to 48000 Hz at strict 1.00x speed
 * using OfflineAudioContext polyphase resampling (zero speedup, zero pitch distortion).
 */
export async function resampleMonoTo48kHz(
  samples: Float32Array,
  sourceSampleRate: number
): Promise<Float32Array> {
  const safeSrcSr = Math.max(8000, sourceSampleRate || 24000);
  if (safeSrcSr === TARGET_AUDIO_SAMPLE_RATE) {
    return new Float32Array(samples);
  }
  const durationSec = samples.length / safeSrcSr;
  const targetLen = Math.max(1, Math.round(durationSec * TARGET_AUDIO_SAMPLE_RATE));

  const helperCtx = new OfflineAudioContext(1, Math.max(1, samples.length), safeSrcSr);
  const srcBuf = helperCtx.createBuffer(1, Math.max(1, samples.length), safeSrcSr);
  srcBuf.getChannelData(0).set(samples);

  const outCtx = new OfflineAudioContext(1, targetLen, TARGET_AUDIO_SAMPLE_RATE);
  const srcNode = outCtx.createBufferSource();
  srcNode.buffer = srcBuf;
  srcNode.playbackRate.value = 1.0;
  srcNode.connect(outCtx.destination);
  srcNode.start(0);
  const rendered = await outCtx.startRendering();
  return new Float32Array(rendered.getChannelData(0));
}

/**
 * Resamples any decoded AudioBuffer cleanly to mono 48000 Hz at strict 1.00x speed.
 */
export async function resampleAudioBufferTo48kHzMono(sourceBuffer: AudioBuffer): Promise<AudioBuffer> {
  const mono = new Float32Array(sourceBuffer.length);
  const chCount = Math.max(1, sourceBuffer.numberOfChannels);
  for (let c = 0; c < chCount; c++) {
    const chData = sourceBuffer.getChannelData(c);
    for (let i = 0; i < sourceBuffer.length; i++) {
      mono[i] = (mono[i] ?? 0) + (chData[i] ?? 0) / chCount;
    }
  }

  const samples48k = await resampleMonoTo48kHz(mono, sourceBuffer.sampleRate);
  const outCtx = new OfflineAudioContext(1, samples48k.length, TARGET_AUDIO_SAMPLE_RATE);
  const buf = outCtx.createBuffer(1, samples48k.length, TARGET_AUDIO_SAMPLE_RATE);
  buf.getChannelData(0).set(samples48k);
  return buf;
}

/**
 * Renders the complete stereo mixed soundtrack (48kHz stitched voiceover + ultra-low 0.03 turf ambience
 * + dynamically scene-locked natural pitch SFX scaled by sfxVolume) offline using 48000 Hz OfflineAudioContext.
 */
export async function renderOfflineMixedAudio(params: {
  beatEndsOrSchedule: BeatEndsTuple | SceneSchedule;
  sfxVolume: number;
  voiceBuffer: AudioBuffer | null;
  sampleRate?: number;
  durationSecOverride?: number;
  presetId?: MaydanPresetId;
  customSfxCues?: ScheduledNaturalSfx[];
  microSfxEnabled?: boolean;
}): Promise<AudioBuffer> {
  const {
    beatEndsOrSchedule,
    sfxVolume,
    voiceBuffer,
    sampleRate = TARGET_AUDIO_SAMPLE_RATE,
    durationSecOverride,
    presetId = '7v7-231',
    customSfxCues,
    microSfxEnabled = true,
  } = params;
  const durationSec =
    durationSecOverride ?? (voiceBuffer ? voiceBuffer.duration : getTotalDuration(beatEndsOrSchedule));
  const totalSamples = Math.max(1, Math.ceil(durationSec * sampleRate));

  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  const isViral3Roles = presetId === 'fc-viral-3roles';
  const isBuildOut331 = presetId === 'build-out-331';
  const schedule = toSceneSchedule(beatEndsOrSchedule);

  // 1. Ultra-low filtered open-pitch turf ambience (skipped on build-out-331 which has its own calibrated -28/-32/-35dB diegetic bed)
  if (!isBuildOut331) {
    const ambBuf = createTurfAmbienceBuffer(offline, 4.0);
    const ambSrc = offline.createBufferSource();
    ambSrc.buffer = ambBuf;
    ambSrc.loop = true;
    const ambGain = offline.createGain();
    const baseAmb = sfxVolume > 0 ? 0.03 : 0;
    ambGain.gain.setValueAtTime(baseAmb, 0);
    const fadeStart = Math.max(0, durationSec - 1.2);
    ambGain.gain.setValueAtTime(baseAmb, fadeStart);
    ambGain.gain.linearRampToValueAtTime(0, durationSec);
    ambSrc.connect(ambGain);
    ambGain.connect(offline.destination);
    ambSrc.start(0);
  }

  const duckGainFactor = Math.pow(10, -6 / 20); // -6dB ducking (~0.5012) during active speech
  const speechStartSec =
    isViral3Roles && schedule.scenes.length >= 2 ? (schedule.scenes[1]?.startSec ?? 1.2) : 0;
  const speechEndSec =
    isViral3Roles && voiceBuffer
      ? Math.max(speechStartSec, durationSec - 0.6)
      : isViral3Roles && schedule.scenes.length >= 2
        ? Math.max(speechStartSec, (schedule.scenes[schedule.scenes.length - 1]?.endSec ?? durationSec) - 0.6)
        : 0;
  const hasViralSpeechDuck = isViral3Roles && Boolean(voiceBuffer) && speechEndSec > speechStartSec;

  // 1b. Preset-specific underscore / diegetic beds:
  // - 'build-out-331': strictly ZERO-MUSIC diegetic stadium turf bed (-28dB room tone + -32dB pulses + -35dB Breath Moment)
  // - 'blind-side-001': 108 BPM sports bed
  // - 'fc-viral-3roles': 100 BPM lo-fi trap bed with -6dB speech ducking
  if (isBuildOut331 && !customSfxCues && sfxVolume > 0) {
    const diegeticBuf = createDiegeticStadiumBedBuffer(offline, durationSec, schedule);
    const diegeticSrc = offline.createBufferSource();
    diegeticSrc.buffer = diegeticBuf;
    const diegeticGain = offline.createGain();
    diegeticGain.gain.setValueAtTime(Math.max(0.45, Math.min(1.25, sfxVolume / DEFAULT_SFX_VOLUME)), 0);
    diegeticSrc.connect(diegeticGain);
    diegeticGain.connect(offline.destination);
    diegeticSrc.start(0);
  } else if (presetId === 'blind-side-001' && !customSfxCues && sfxVolume > 0) {
    const bedBuf = createCinematicSportsBedBuffer(offline, durationSec);
    const bedSrc = offline.createBufferSource();
    bedSrc.buffer = bedBuf;
    const bedGain = offline.createGain();
    const bedLevel = Math.min(0.055, 0.042 * Math.max(0.4, Math.min(1.2, sfxVolume / 0.28)));
    bedGain.gain.setValueAtTime(bedLevel, 0);
    bedSrc.connect(bedGain);
    bedGain.connect(offline.destination);
    bedSrc.start(0);
  } else if (isViral3Roles && !customSfxCues && sfxVolume > 0) {
    const bedBuf = createLoFiTrap100BpmBedBuffer(offline, durationSec);
    const bedSrc = offline.createBufferSource();
    bedSrc.buffer = bedBuf;
    const bedGain = offline.createGain();
    const fullBedLevel = Math.min(0.16, 0.13 * Math.max(0.35, Math.min(1.2, sfxVolume / 0.28)));
    if (hasViralSpeechDuck) {
      bedGain.gain.setValueAtTime(fullBedLevel, 0);
      bedGain.gain.setValueAtTime(fullBedLevel, Math.max(0, speechStartSec - 0.06));
      bedGain.gain.linearRampToValueAtTime(fullBedLevel * duckGainFactor, speechStartSec);
      bedGain.gain.setValueAtTime(fullBedLevel * duckGainFactor, Math.max(speechStartSec, speechEndSec - 0.04));
      bedGain.gain.linearRampToValueAtTime(fullBedLevel, Math.min(durationSec, speechEndSec + 0.05));
    } else {
      bedGain.gain.setValueAtTime(fullBedLevel, 0);
    }
    bedSrc.connect(bedGain);
    bedGain.connect(offline.destination);
    bedSrc.start(0);
  }

  // 2. Dynamically scene-locked natural pitch SFX bus (with -6dB speech ducking on fc-viral-3roles)
  const sfxBus = offline.createGain();
  const baseSfxGain = Math.max(0, Math.min(1, sfxVolume));
  if (hasViralSpeechDuck) {
    sfxBus.gain.setValueAtTime(baseSfxGain, 0);
    sfxBus.gain.setValueAtTime(baseSfxGain, Math.max(0, speechStartSec - 0.05));
    sfxBus.gain.linearRampToValueAtTime(baseSfxGain * duckGainFactor, speechStartSec);
    sfxBus.gain.setValueAtTime(baseSfxGain * duckGainFactor, Math.max(speechStartSec, speechEndSec - 0.04));
    sfxBus.gain.linearRampToValueAtTime(baseSfxGain, Math.min(durationSec, speechEndSec + 0.05));
  } else {
    sfxBus.gain.value = baseSfxGain;
  }
  sfxBus.connect(offline.destination);

  const cues = customSfxCues ?? buildScheduledSfx(beatEndsOrSchedule, presetId, { microSfxEnabled });
  for (const cue of cues) {
    if (cue.timeSec <= durationSec) {
      scheduleNaturalSfxOnContext(offline, sfxBus, cue.type, cue.timeSec);
    }
  }

  // 3. Stitched 48kHz master voiceover
  if (voiceBuffer) {
    const vSrc = offline.createBufferSource();
    vSrc.buffer = voiceBuffer;
    const vGain = offline.createGain();
    vGain.gain.value = 1.0;
    vSrc.connect(vGain);
    vGain.connect(offline.destination);
    vSrc.start(0);
  }

  return await offline.startRendering();
}

export interface LoadedVoiceResult {
  name: string;
  durationSec: number;
  trimmedLeadingSec: number;
  trimmedTrailingSec: number;
  alignedBeatEnds: BeatEndsTuple;
  sceneSchedule: SceneSchedule;
  clipDurationsSec?: number[];
  waveformPeaks: number[];
  wavBlob: Blob;
}

/**
 * Live preview audio controller mirroring the 48kHz offline export mix
 * with hardware AudioContext clock locking at strict 1.00x natural speed.
 */
export class MaydanAudioEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private ambienceBuffer: AudioBuffer | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private cinematicBedGain: GainNode | null = null;
  private cinematicBedBuffer: AudioBuffer | null = null;
  private cinematicBedSource: AudioBufferSourceNode | null = null;
  private activePresetId: MaydanPresetId = '7v7-231';
  private viralBedBuffer: AudioBuffer | null = null;
  private viralBedGain: GainNode | null = null;
  private viralBedSource: AudioBufferSourceNode | null = null;
  private viralSpeechWindow: { startSec: number; endSec: number } | null = null;
  private diegeticBedBuffer: AudioBuffer | null = null;
  private diegeticBedGain: GainNode | null = null;
  private diegeticBedSource: AudioBufferSourceNode | null = null;
  private baseVoiceSamples48k: Float32Array | null = null; // Clean unscaled 1.00x 48kHz mono voice samples
  private appliedVoiceSpeed = 1.0;
  private voiceBuffer: AudioBuffer | null = null; // Active 48kHz master AudioBuffer baked at appliedVoiceSpeed
  private voiceSource: AudioBufferSourceNode | null = null;
  private sfxVolume = DEFAULT_SFX_VOLUME;
  private playbackAnchorCtxTime: number | null = null;
  private playbackStartOffsetSec = 0;

  public async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      try {
        this.ctx = new AudioCtx({ sampleRate: TARGET_AUDIO_SAMPLE_RATE });
      } catch {
        this.ctx = new AudioCtx();
      }

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.ctx.destination);

      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.value = this.computeAmbienceGain();
      this.ambienceGain.connect(this.ctx.destination);

      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = 1.0;
      this.voiceGain.connect(this.ctx.destination);

      this.cinematicBedGain = this.ctx.createGain();
      this.cinematicBedGain.gain.value = this.computeCinematicBedGain();
      this.cinematicBedGain.connect(this.ctx.destination);

      this.viralBedGain = this.ctx.createGain();
      this.viralBedGain.gain.value = this.computeViralBedGain();
      this.viralBedGain.connect(this.ctx.destination);

      this.diegeticBedGain = this.ctx.createGain();
      this.diegeticBedGain.gain.value = this.computeDiegeticBedGain();
      this.diegeticBedGain.connect(this.ctx.destination);

      this.ambienceBuffer = createTurfAmbienceBuffer(this.ctx, 4.0);
      this.cinematicBedBuffer = createCinematicSportsBedBuffer(this.ctx, 34.0);
      this.viralBedBuffer = createLoFiTrap100BpmBedBuffer(this.ctx, 43.2);
      this.diegeticBedBuffer = createDiegeticStadiumBedBuffer(this.ctx, 29.5);
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    return this.ctx;
  }

  private computeAmbienceGain(): number {
    if (this.activePresetId === 'build-out-331' || this.sfxVolume <= 0) {
      return 0;
    }
    return 0.03;
  }

  private computeDiegeticBedGain(): number {
    if (this.activePresetId !== 'build-out-331' || this.sfxVolume <= 0) {
      return 0;
    }
    return Math.max(0.45, Math.min(1.25, this.sfxVolume / DEFAULT_SFX_VOLUME));
  }

  private computeCinematicBedGain(): number {
    if (this.activePresetId !== 'blind-side-001' || this.sfxVolume <= 0) {
      return 0;
    }
    return Math.min(0.055, 0.042 * Math.max(0.4, Math.min(1.2, this.sfxVolume / 0.28)));
  }

  private computeViralBedGain(): number {
    if (this.activePresetId !== 'fc-viral-3roles' || this.sfxVolume <= 0) {
      return 0;
    }
    return Math.min(0.16, 0.13 * Math.max(0.35, Math.min(1.2, this.sfxVolume / 0.28)));
  }

  public setPresetId(presetId: MaydanPresetId): void {
    this.activePresetId = presetId;
    if (this.ambienceGain && this.ctx) {
      this.ambienceGain.gain.setTargetAtTime(
        this.computeAmbienceGain(),
        this.ctx.currentTime,
        0.02
      );
    }
    if (this.cinematicBedGain && this.ctx) {
      this.cinematicBedGain.gain.setTargetAtTime(
        this.computeCinematicBedGain(),
        this.ctx.currentTime,
        0.02
      );
    }
    if (this.viralBedGain && this.ctx) {
      this.viralBedGain.gain.setTargetAtTime(
        this.computeViralBedGain(),
        this.ctx.currentTime,
        0.02
      );
    }
    if (this.diegeticBedGain && this.ctx) {
      this.diegeticBedGain.gain.setTargetAtTime(
        this.computeDiegeticBedGain(),
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.02);
    }
    if (this.ambienceGain && this.ctx) {
      this.ambienceGain.gain.setTargetAtTime(
        this.computeAmbienceGain(),
        this.ctx.currentTime,
        0.02
      );
    }
    if (this.cinematicBedGain && this.ctx) {
      this.cinematicBedGain.gain.setTargetAtTime(
        this.computeCinematicBedGain(),
        this.ctx.currentTime,
        0.02
      );
    }
    if (this.viralBedGain && this.ctx) {
      this.viralBedGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.viralBedGain.gain.setTargetAtTime(
        this.computeViralBedGain(),
        this.ctx.currentTime,
        0.02
      );
    }
    if (this.diegeticBedGain && this.ctx) {
      this.diegeticBedGain.gain.setTargetAtTime(
        this.computeDiegeticBedGain(),
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public getVoiceBuffer(): AudioBuffer | null {
    return this.voiceBuffer;
  }

  public hasVoiceLoaded(): boolean {
    return this.voiceBuffer !== null;
  }

  public getAppliedVoiceSpeed(): number {
    return this.appliedVoiceSpeed;
  }

  public getBaseVoiceDurationSec(): number | null {
    if (!this.baseVoiceSamples48k) return null;
    return this.baseVoiceSamples48k.length / TARGET_AUDIO_SAMPLE_RATE;
  }

  /**
   * Re-bakes the active 48kHz voiceBuffer from the unscaled 1.00x source at the given slider speed
   * using pitch-preserving WSOLA (preservesPitch = true), so effectiveDuration = baseDuration / speed
   * identically across live preview, <audio> player, and WebCodecs MP4 export.
   */
  public applyVoiceSpeed(
    speed: number
  ): { durationSec: number; wavBlob: Blob; speed: number } | null {
    if (!this.baseVoiceSamples48k || !this.ctx) return null;
    const safeSpeed = clampVoiceSpeed(speed);
    const activeSamples =
      Math.abs(safeSpeed - 1.0) < 0.005
        ? this.baseVoiceSamples48k
        : timeScalePitchPreservingFloat32(
            this.baseVoiceSamples48k,
            TARGET_AUDIO_SAMPLE_RATE,
            safeSpeed
          );
    const buf = this.ctx.createBuffer(1, Math.max(1, activeSamples.length), TARGET_AUDIO_SAMPLE_RATE);
    buf.getChannelData(0).set(activeSamples);
    this.voiceBuffer = buf;
    this.appliedVoiceSpeed = safeSpeed;
    return {
      durationSec: buf.duration,
      wavBlob: encodeFloat32ToWavBlob(activeSamples, TARGET_AUDIO_SAMPLE_RATE),
      speed: safeSpeed,
    };
  }

  /**
   * Ensures voiceBuffer matches targetSpeed immediately (no-op if already baked at that speed).
   */
  public ensureVoiceSpeed(
    speed: number
  ): { durationSec: number; wavBlob: Blob; speed: number } | null {
    const safeSpeed = clampVoiceSpeed(speed);
    if (!this.baseVoiceSamples48k || !this.ctx) return null;
    if (this.voiceBuffer && Math.abs(this.appliedVoiceSpeed - safeSpeed) < 0.005) {
      return null;
    }
    return this.applyVoiceSpeed(safeSpeed);
  }

  public getHardwarePlaybackTimeSec(): number | null {
    if (!this.ctx || this.playbackAnchorCtxTime === null) return null;
    return computeAudioClockTime(
      this.ctx.currentTime,
      this.playbackAnchorCtxTime,
      this.playbackStartOffsetSec,
      0
    );
  }

  /**
   * Resamples a raw 24kHz trimmed PCM clip cleanly to 48000 Hz (1.00x speed)
   * using OfflineAudioContext polyphase resampling.
   */
  public async prepareClip48kHz(
    trimmedSamples: Float32Array,
    sourceSampleRate: number
  ): Promise<{ samples48k: Float32Array; durationSec: number }> {
    const samples48k = await resampleMonoTo48kHz(trimmedSamples, sourceSampleRate);
    return {
      samples48k,
      durationSec: samples48k.length / TARGET_AUDIO_SAMPLE_RATE,
    };
  }

  /**
   * Stitches N resampled 48kHz clips into one seamless 48000 Hz master AudioBuffer
   * with exact 0.20s breath gaps between scenes and 0.35s clean outro at the end.
   */
  public async loadStitchedSceneClips(params: {
    clips48k: Float32Array[];
    voiceNameLabel: string;
    totalTrimmedLeadingSec: number;
    totalTrimmedTrailingSec: number;
  }): Promise<LoadedVoiceResult> {
    const ctx = await this.ensureContext();
    const result = stitchSceneClipsFloat32(
      params.clips48k,
      TARGET_AUDIO_SAMPLE_RATE,
      INTER_SCENE_BREATH_SEC,
      OUTRO_BREATH_SEC
    );

    const masterBuf = ctx.createBuffer(1, result.stitched.length, TARGET_AUDIO_SAMPLE_RATE);
    masterBuf.getChannelData(0).set(result.stitched);
    this.voiceBuffer = masterBuf;

    const wavBlob = encodeFloat32ToWavBlob(result.stitched, TARGET_AUDIO_SAMPLE_RATE);

    return {
      name: params.voiceNameLabel,
      durationSec: masterBuf.duration,
      trimmedLeadingSec: params.totalTrimmedLeadingSec,
      trimmedTrailingSec: params.totalTrimmedTrailingSec,
      alignedBeatEnds: scheduleToBeatEnds(result.schedule),
      sceneSchedule: result.schedule,
      clipDurationsSec: result.clipDurationsSec,
      waveformPeaks: result.waveformPeaks,
      wavBlob,
    };
  }

  /**
   * Loads N separate per-scene 48kHz voice clips prefixed by a silent cold-open window (1.2s)
   * and closed by a 0.6s loop tail for FC_AR_VIRAL_3ROLES_V1 (0ms inter-clip gap after edge-trim).
   */
  public async loadViralVoiceClips(params: {
    clips48k: Float32Array[];
    voiceNameLabel: string;
    coldOpenSilenceSec?: number;
    tailLoopSec?: number;
    totalTrimmedLeadingSec: number;
    totalTrimmedTrailingSec: number;
    initialSpeed?: number;
  }): Promise<LoadedVoiceResult> {
    const ctx = await this.ensureContext();
    const coldSec = params.coldOpenSilenceSec ?? 1.2;
    const tailSec = params.tailLoopSec ?? 0.6;
    const result = stitchViralColdOpenAndClipsFloat32(
      params.clips48k,
      coldSec,
      tailSec,
      TARGET_AUDIO_SAMPLE_RATE
    );

    this.baseVoiceSamples48k = result.stitched;
    const baseDurationSec = result.stitched.length / TARGET_AUDIO_SAMPLE_RATE;
    this.viralSpeechWindow = {
      startSec: coldSec,
      endSec: Math.max(coldSec, baseDurationSec - tailSec),
    };

    const initialSpeed = clampVoiceSpeed(params.initialSpeed ?? 1.0);
    const baked = this.applyVoiceSpeed(initialSpeed);
    const wavBlob = baked?.wavBlob ?? encodeFloat32ToWavBlob(result.stitched, TARGET_AUDIO_SAMPLE_RATE);

    if (!baked) {
      const masterBuf = ctx.createBuffer(1, result.stitched.length, TARGET_AUDIO_SAMPLE_RATE);
      masterBuf.getChannelData(0).set(result.stitched);
      this.voiceBuffer = masterBuf;
      this.appliedVoiceSpeed = 1.0;
    }

    return {
      name: params.voiceNameLabel,
      durationSec: baseDurationSec,
      trimmedLeadingSec: params.totalTrimmedLeadingSec,
      trimmedTrailingSec: params.totalTrimmedTrailingSec,
      alignedBeatEnds: scheduleToBeatEnds(result.schedule),
      sceneSchedule: result.schedule,
      clipDurationsSec: result.clipDurationsSec,
      waveformPeaks: result.waveformPeaks,
      wavBlob,
    };
  }

  /**
   * Loads N separate per-scene 48kHz voice clips starting instantaneously at 0.00s (ZERO cold-open silence),
   * with 0ms inter-scene gaps and a clean loop tail (e.g. 0.30s) for 'build-out-331'.
   * Stores unscaled 1.00x master samples so the Voice Speed Slider re-bakes cleanly with pitch preservation.
   */
  public async loadInstantStartSceneClips(params: {
    clips48k: Float32Array[];
    voiceNameLabel: string;
    tailLoopSec?: number;
    totalTrimmedLeadingSec: number;
    totalTrimmedTrailingSec: number;
    initialSpeed?: number;
  }): Promise<LoadedVoiceResult> {
    const ctx = await this.ensureContext();
    const tailSec = params.tailLoopSec ?? 0.3;
    const result = stitchSceneClipsFloat32(
      params.clips48k,
      TARGET_AUDIO_SAMPLE_RATE,
      0,
      tailSec
    );

    this.baseVoiceSamples48k = result.stitched;
    const baseDurationSec = result.stitched.length / TARGET_AUDIO_SAMPLE_RATE;

    const initialSpeed = clampVoiceSpeed(params.initialSpeed ?? 1.08);
    const baked = this.applyVoiceSpeed(initialSpeed);
    const wavBlob = baked?.wavBlob ?? encodeFloat32ToWavBlob(result.stitched, TARGET_AUDIO_SAMPLE_RATE);

    if (!baked) {
      const masterBuf = ctx.createBuffer(1, result.stitched.length, TARGET_AUDIO_SAMPLE_RATE);
      masterBuf.getChannelData(0).set(result.stitched);
      this.voiceBuffer = masterBuf;
      this.appliedVoiceSpeed = 1.0;
    }

    // Re-generate diegetic stadium bed aligned to the actual spoken duration & Scene 4 Breath Moment
    const effectiveDur = this.voiceBuffer?.duration ?? baseDurationSec / initialSpeed;
    const scaledSchedule: SceneSchedule = {
      totalDurationSec: effectiveDur,
      scenes: result.schedule.scenes.map((sc) => ({
        startSec: sc.startSec / initialSpeed,
        endSec: sc.endSec / initialSpeed,
      })),
    };
    this.diegeticBedBuffer = createDiegeticStadiumBedBuffer(ctx, effectiveDur, scaledSchedule);

    return {
      name: params.voiceNameLabel,
      durationSec: baseDurationSec,
      trimmedLeadingSec: params.totalTrimmedLeadingSec,
      trimmedTrailingSec: params.totalTrimmedTrailingSec,
      alignedBeatEnds: scheduleToBeatEnds(result.schedule),
      sceneSchedule: result.schedule,
      clipDurationsSec: result.clipDurationsSec,
      waveformPeaks: result.waveformPeaks,
      wavBlob,
    };
  }

  /**
   * Loads a single-call continuous AI voiceover track at 48000 Hz, optionally applying
   * pitch-preserving time-scale (e.g. 1.18x for brisk 5v5 Reels) and gentle long-pause tightening,
   * appends a crisp outro breath, and aligns scene transitions onto natural speech pauses
   * guided by script-weighted split ratios.
   */
  public async loadSingleTtsVoice(params: {
    trimmedSamples: Float32Array;
    sourceSampleRate: number;
    voiceNameLabel: string;
    trimmedLeadingSec: number;
    trimmedTrailingSec: number;
    splitRatios?: readonly number[];
    initialSpeed?: number;
    outroBreathSec?: number;
    compactSilence?: {
      maxPauseSec: number;
      targetPauseSec: number;
      rmsThreshold?: number;
    };
  }): Promise<LoadedVoiceResult> {
    const ctx = await this.ensureContext();
    const resampled48k = await resampleMonoTo48kHz(params.trimmedSamples, params.sourceSampleRate);

    // Trim outer dead silence cleanly; optionally collapse inter-paragraph dead-air gaps (e.g. 0.5s -> 0.02s)
    const finalTrim = trimClipEdgesFloat32(
      resampled48k,
      TARGET_AUDIO_SAMPLE_RATE,
      0.014,
      params.compactSilence ? 0.015 : 0.03
    );
    const spokenSamples = params.compactSilence
      ? compactLongPausesFloat32(
          finalTrim.trimmed,
          TARGET_AUDIO_SAMPLE_RATE,
          params.compactSilence.maxPauseSec,
          params.compactSilence.targetPauseSec,
          params.compactSilence.rmsThreshold ?? 0.015
        )
      : finalTrim.trimmed;

    const outroSec = params.outroBreathSec ?? OUTRO_BREATH_SEC;
    const outroSamples = Math.max(0, Math.round(TARGET_AUDIO_SAMPLE_RATE * outroSec));
    const base1xSamples = new Float32Array(spokenSamples.length + outroSamples);
    base1xSamples.set(spokenSamples, 0);

    // Store clean unscaled 1.00x source so the UI Voice Speed Slider can re-scale cleanly anytime
    this.baseVoiceSamples48k = base1xSamples;
    const baseDurationSec = base1xSamples.length / TARGET_AUDIO_SAMPLE_RATE;

    // Detect pauses across the 1.00x spoken portion, locking final beat to 1.00x base duration
    const analysis = analyzeSpeechPausesAndWaveform(
      spokenSamples,
      TARGET_AUDIO_SAMPLE_RATE,
      120,
      params.splitRatios
    );
    const alignedBeatEnds = [...analysis.beatEnds];
    alignedBeatEnds[alignedBeatEnds.length - 1] = Number(baseDurationSec.toFixed(3));
    const sceneSchedule = toSceneSchedule(alignedBeatEnds);
    const waveformPeaks = extractWaveformPeaks(base1xSamples, 120);

    const baked = this.applyVoiceSpeed(params.initialSpeed ?? 1.0);
    const wavBlob = baked?.wavBlob ?? encodeFloat32ToWavBlob(base1xSamples, TARGET_AUDIO_SAMPLE_RATE);

    return {
      name: params.voiceNameLabel,
      durationSec: baseDurationSec,
      trimmedLeadingSec: params.trimmedLeadingSec + finalTrim.trimmedLeadingSec,
      trimmedTrailingSec: params.trimmedTrailingSec + finalTrim.trimmedTrailingSec,
      alignedBeatEnds,
      sceneSchedule,
      waveformPeaks,
      wavBlob,
    };
  }

  /**
   * Fallback local audio file upload: trims leading/trailing dead silence, resamples to 48000 Hz at 1.00x,
   * stores unscaled base samples for live UI speed-slider control, and aligns scenes onto natural pauses.
   */
  public async loadVoiceFile(
    file: File,
    splitRatios?: readonly number[],
    options?: {
      initialSpeed?: number;
      outroBreathSec?: number;
      compactSilence?: {
        maxPauseSec: number;
        targetPauseSec: number;
        rmsThreshold?: number;
      };
    }
  ): Promise<LoadedVoiceResult> {
    const ctx = await this.ensureContext();
    const rawBytes = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(rawBytes);

    const mono = new Float32Array(decoded.length);
    const chCount = Math.max(1, decoded.numberOfChannels);
    for (let c = 0; c < chCount; c++) {
      const chData = decoded.getChannelData(c);
      for (let i = 0; i < decoded.length; i++) {
        mono[i] = (mono[i] ?? 0) + (chData[i] ?? 0) / chCount;
      }
    }

    const edgeTrim = trimClipEdgesFloat32(
      mono,
      decoded.sampleRate,
      CLIP_EDGE_SILENCE_THRESHOLD,
      CLIP_EDGE_MARGIN_SEC
    );

    const samples48k = await resampleMonoTo48kHz(edgeTrim.trimmed, decoded.sampleRate);
    const finalTrim = trimClipEdgesFloat32(
      samples48k,
      TARGET_AUDIO_SAMPLE_RATE,
      0.014,
      options?.compactSilence ? 0.015 : 0.03
    );
    const spokenSamples = options?.compactSilence
      ? compactLongPausesFloat32(
          finalTrim.trimmed,
          TARGET_AUDIO_SAMPLE_RATE,
          options.compactSilence.maxPauseSec,
          options.compactSilence.targetPauseSec,
          options.compactSilence.rmsThreshold ?? 0.015
        )
      : finalTrim.trimmed;
    const outroSec = options?.outroBreathSec ?? 0;
    const outroSamples = Math.max(0, Math.round(TARGET_AUDIO_SAMPLE_RATE * outroSec));
    const base1xSamples = new Float32Array(spokenSamples.length + outroSamples);
    base1xSamples.set(spokenSamples, 0);

    this.baseVoiceSamples48k = base1xSamples;
    const baseDurationSec = base1xSamples.length / TARGET_AUDIO_SAMPLE_RATE;

    const analysis = analyzeSpeechPausesAndWaveform(
      spokenSamples,
      TARGET_AUDIO_SAMPLE_RATE,
      120,
      splitRatios
    );
    const alignedBeatEnds = [...analysis.beatEnds];
    alignedBeatEnds[alignedBeatEnds.length - 1] = Number(baseDurationSec.toFixed(3));
    const sceneSchedule = toSceneSchedule(alignedBeatEnds);
    const waveformPeaks = extractWaveformPeaks(base1xSamples, 120);

    const baked = this.applyVoiceSpeed(options?.initialSpeed ?? 1.0);
    const wavBlob = baked?.wavBlob ?? encodeFloat32ToWavBlob(base1xSamples, TARGET_AUDIO_SAMPLE_RATE);

    return {
      name: file.name,
      durationSec: baseDurationSec,
      trimmedLeadingSec: edgeTrim.trimmedLeadingSec + finalTrim.trimmedLeadingSec,
      trimmedTrailingSec: edgeTrim.trimmedTrailingSec + finalTrim.trimmedTrailingSec,
      alignedBeatEnds,
      sceneSchedule,
      waveformPeaks,
      wavBlob,
    };
  }

  public clearVoice(): void {
    this.stopVoice();
    this.baseVoiceSamples48k = null;
    this.appliedVoiceSpeed = 1.0;
    this.voiceBuffer = null;
    this.viralSpeechWindow = null;
    this.playbackAnchorCtxTime = null;
  }

  public startPlaybackAt(timeSec: number, onVoiceEnded?: () => void): void {
    this.stopPlayback();
    if (!this.ctx) return;

    const startOffset = Math.max(0, timeSec);
    const audioStartTime = this.ctx.currentTime;
    this.playbackAnchorCtxTime = audioStartTime;
    this.playbackStartOffsetSec = startOffset;

    if (this.ambienceBuffer && this.ambienceGain) {
      const amb = this.ctx.createBufferSource();
      amb.buffer = this.ambienceBuffer;
      amb.loop = true;
      amb.connect(this.ambienceGain);
      amb.start(0, startOffset % this.ambienceBuffer.duration);
      this.ambienceSource = amb;
    }

    if (this.activePresetId === 'blind-side-001' && this.cinematicBedBuffer && this.cinematicBedGain) {
      const bed = this.ctx.createBufferSource();
      bed.buffer = this.cinematicBedBuffer;
      bed.loop = true;
      bed.connect(this.cinematicBedGain);
      bed.start(0, startOffset % this.cinematicBedBuffer.duration);
      this.cinematicBedSource = bed;
    }

    if (this.activePresetId === 'fc-viral-3roles' && this.viralBedBuffer && this.viralBedGain && this.sfxGain) {
      const fullBed = this.computeViralBedGain();
      const fullSfx = this.sfxVolume;
      const duckMult = Math.pow(10, -6 / 20);
      const speed = Math.max(0.5, this.appliedVoiceSpeed || 1.0);
      const winStart = this.viralSpeechWindow ? this.viralSpeechWindow.startSec / speed : 1.2 / speed;
      const winEnd = this.viralSpeechWindow
        ? this.viralSpeechWindow.endSec / speed
        : this.voiceBuffer
          ? Math.max(winStart, this.voiceBuffer.duration - 0.6 / speed)
          : 0;

      this.viralBedGain.gain.cancelScheduledValues(audioStartTime);
      this.sfxGain.gain.cancelScheduledValues(audioStartTime);
      if (this.voiceBuffer && winEnd > winStart && startOffset < winEnd) {
        const inSpeechNow = startOffset >= winStart && startOffset < winEnd;
        this.viralBedGain.gain.setValueAtTime(inSpeechNow ? fullBed * duckMult : fullBed, audioStartTime);
        this.sfxGain.gain.setValueAtTime(inSpeechNow ? fullSfx * duckMult : fullSfx, audioStartTime);
        if (!inSpeechNow && winStart > startOffset) {
          const dtDuck = winStart - startOffset;
          this.viralBedGain.gain.setValueAtTime(fullBed, audioStartTime + Math.max(0, dtDuck - 0.04));
          this.viralBedGain.gain.linearRampToValueAtTime(fullBed * duckMult, audioStartTime + dtDuck);
          this.sfxGain.gain.setValueAtTime(fullSfx, audioStartTime + Math.max(0, dtDuck - 0.04));
          this.sfxGain.gain.linearRampToValueAtTime(fullSfx * duckMult, audioStartTime + dtDuck);
        }
        const dtRestore = Math.max(0, winEnd - startOffset);
        this.viralBedGain.gain.setValueAtTime(fullBed * duckMult, audioStartTime + Math.max(0, dtRestore - 0.03));
        this.viralBedGain.gain.linearRampToValueAtTime(fullBed, audioStartTime + dtRestore + 0.04);
        this.sfxGain.gain.setValueAtTime(fullSfx * duckMult, audioStartTime + Math.max(0, dtRestore - 0.03));
        this.sfxGain.gain.linearRampToValueAtTime(fullSfx, audioStartTime + dtRestore + 0.04);
      } else {
        this.viralBedGain.gain.setValueAtTime(fullBed, audioStartTime);
        this.sfxGain.gain.setValueAtTime(fullSfx, audioStartTime);
      }

      const vBed = this.ctx.createBufferSource();
      vBed.buffer = this.viralBedBuffer;
      vBed.loop = true;
      vBed.connect(this.viralBedGain);
      vBed.start(0, startOffset % this.viralBedBuffer.duration);
      this.viralBedSource = vBed;
    }

    if (this.activePresetId === 'build-out-331' && this.diegeticBedBuffer && this.diegeticBedGain) {
      const dBed = this.ctx.createBufferSource();
      dBed.buffer = this.diegeticBedBuffer;
      dBed.loop = true;
      dBed.connect(this.diegeticBedGain);
      dBed.start(0, startOffset % this.diegeticBedBuffer.duration);
      this.diegeticBedSource = dBed;
    }

    if (this.voiceBuffer && this.voiceGain && startOffset < this.voiceBuffer.duration) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.voiceBuffer;
      src.connect(this.voiceGain);
      if (onVoiceEnded) {
        src.onended = () => {
          if (this.voiceSource === src) {
            this.voiceSource = null;
            onVoiceEnded();
          }
        };
      }
      src.start(0, startOffset);
      this.voiceSource = src;
    }
  }

  public stopPlayback(): void {
    this.playbackAnchorCtxTime = null;
    if (this.ambienceSource) {
      try {
        this.ambienceSource.stop();
        this.ambienceSource.disconnect();
      } catch {
        // Ignore
      }
      this.ambienceSource = null;
    }
    if (this.cinematicBedSource) {
      try {
        this.cinematicBedSource.stop();
        this.cinematicBedSource.disconnect();
      } catch {
        // Ignore
      }
      this.cinematicBedSource = null;
    }
    if (this.viralBedSource) {
      try {
        this.viralBedSource.stop();
        this.viralBedSource.disconnect();
      } catch {
        // Ignore
      }
      this.viralBedSource = null;
    }
    if (this.diegeticBedSource) {
      try {
        this.diegeticBedSource.stop();
        this.diegeticBedSource.disconnect();
      } catch {
        // Ignore
      }
      this.diegeticBedSource = null;
    }
    if (this.ctx && this.sfxGain) {
      this.sfxGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.sfxGain.gain.setValueAtTime(this.sfxVolume, this.ctx.currentTime);
    }
    this.stopVoice();
  }

  private stopVoice(): void {
    if (this.voiceSource) {
      try {
        this.voiceSource.stop();
        this.voiceSource.disconnect();
      } catch {
        // Ignore
      }
      this.voiceSource = null;
    }
  }

  public async previewVoiceOnly(onEnded?: () => void): Promise<void> {
    this.stopPlayback();
    const ctx = await this.ensureContext();
    if (!this.voiceBuffer || !this.voiceGain) {
      onEnded?.();
      return;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.voiceBuffer;
    src.connect(this.voiceGain);
    src.onended = () => {
      if (this.voiceSource === src) {
        this.voiceSource = null;
        onEnded?.();
      }
    };
    src.start(0, 0);
    this.voiceSource = src;
  }

  public stopVoicePreview(): void {
    this.stopVoice();
  }

  public triggerSfxNow(type: NaturalSfxType): void {
    if (!this.ctx || !this.sfxGain || this.sfxVolume <= 0) return;
    scheduleNaturalSfxOnContext(this.ctx, this.sfxGain, type, this.ctx.currentTime);
  }
}
