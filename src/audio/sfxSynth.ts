import type { ReelProject } from '../schema/projectSchema';

export type SfxKind =
  | 'whoosh3D'
  | 'sceneSwipe'
  | 'ballKick'
  | 'calloutPop'
  | 'lineTick'
  | 'rewindSfx'
  | 'countdownTick'
  | 'logoImpact'
  | 'openingImpact'
  | 'heartbeatPulse'
  | 'netSwishAndRoar'
  | 'threatTick'
  | 'laserShatter'
  | 'errorBuzz';

export interface ScheduledSfx {
  timeSec: number;
  kind: SfxKind;
  gain?: number;
}

export interface SfxParamSpec {
  durationSec: number;
  startFreqHz: number;
  endFreqHz: number;
  gainDb: number;
}

export const SFX_SPECS: Record<SfxKind, SfxParamSpec> = {
  whoosh3D: { durationSec: 0.65, startFreqHz: 140, endFreqHz: 950, gainDb: -10 },
  sceneSwipe: { durationSec: 0.22, startFreqHz: 600, endFreqHz: 2400, gainDb: -16 },
  ballKick: { durationSec: 0.08, startFreqHz: 160, endFreqHz: 48, gainDb: -6 },
  calloutPop: { durationSec: 0.06, startFreqHz: 440, endFreqHz: 720, gainDb: -12 },
  lineTick: { durationSec: 0.025, startFreqHz: 1100, endFreqHz: 600, gainDb: -14 },
  rewindSfx: { durationSec: 0.34, startFreqHz: 280, endFreqHz: 1900, gainDb: -11 },
  countdownTick: { durationSec: 0.07, startFreqHz: 880, endFreqHz: 520, gainDb: -10 },
  logoImpact: { durationSec: 0.85, startFreqHz: 70, endFreqHz: 38, gainDb: -5 },
  openingImpact: { durationSec: 0.42, startFreqHz: 55, endFreqHz: 28, gainDb: -5 },
  heartbeatPulse: { durationSec: 0.34, startFreqHz: 60, endFreqHz: 45, gainDb: -7 },
  netSwishAndRoar: { durationSec: 0.92, startFreqHz: 1800, endFreqHz: 420, gainDb: -8 },
  threatTick: { durationSec: 0.018, startFreqHz: 1200, endFreqHz: 1200, gainDb: -13 },
  laserShatter: { durationSec: 0.16, startFreqHz: 2200, endFreqHz: 640, gainDb: -9 },
  errorBuzz: { durationSec: 0.24, startFreqHz: 115, endFreqHz: 58, gainDb: -8 },
};

export function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function createNoiseBuffer(ctx: BaseAudioContext, durationSec: number, pink: boolean): AudioBuffer {
  const length = Math.max(1, Math.ceil(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let seed = pink ? 1337 : 7331;
  const nextRand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };

  for (let i = 0; i < length; i++) {
    const white = nextRand();
    if (!pink) {
      data[i] = white;
    } else {
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
  }
  return buffer;
}

/**
 * 1. Deep sub-bass drop (55Hz -> 28Hz over 400ms) + optional stadium whistle transient at frame 0.0s.
 */
export function playOpeningImpact(
  ctx: BaseAudioContext,
  destination: AudioNode,
  startTime = 0,
  gainMultiplier = 1,
  withWhistle = true
): void {
  const t0 = Math.max(0, startTime);
  const master = ctx.createGain();
  master.gain.setValueAtTime(Math.max(0.0001, gainMultiplier), t0);
  master.connect(destination);

  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(55, t0);
  sub.frequency.exponentialRampToValueAtTime(28, t0 + 0.4);

  const subGain = ctx.createGain();
  subGain.gain.setValueAtTime(dbToLinear(-5), t0);
  subGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);

  sub.connect(subGain);
  subGain.connect(master);
  sub.start(t0);
  sub.stop(t0 + 0.44);

  if (withWhistle) {
    const whistle = ctx.createOscillator();
    whistle.type = 'triangle';
    whistle.frequency.setValueAtTime(2850, t0 + 0.02);
    whistle.frequency.exponentialRampToValueAtTime(3120, t0 + 0.14);

    const wGain = ctx.createGain();
    wGain.gain.setValueAtTime(0.0001, t0);
    wGain.gain.linearRampToValueAtTime(dbToLinear(-17), t0 + 0.03);
    wGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);

    whistle.connect(wGain);
    wGain.connect(master);
    whistle.start(t0 + 0.01);
    whistle.stop(t0 + 0.19);
  }
}

/**
 * 2. Dual low-frequency heartbeat thump (60Hz / 45Hz) triggered during Pause-and-Guess / Debate scenes.
 */
export function playHeartbeatPulse(
  ctx: BaseAudioContext,
  destination: AudioNode,
  startTime = 0,
  intensity = 1
): void {
  const t0 = Math.max(0, startTime);
  const safeIntensity = Math.max(0.2, Math.min(2, intensity));
  const master = ctx.createGain();
  master.gain.setValueAtTime(safeIntensity, t0);
  master.connect(destination);

  // First lub (60Hz)
  const lub = ctx.createOscillator();
  lub.type = 'sine';
  lub.frequency.setValueAtTime(60, t0);
  lub.frequency.exponentialRampToValueAtTime(36, t0 + 0.11);

  const lubGain = ctx.createGain();
  lubGain.gain.setValueAtTime(dbToLinear(-7), t0);
  lubGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
  lub.connect(lubGain);
  lubGain.connect(master);
  lub.start(t0);
  lub.stop(t0 + 0.13);

  // Second dub (45Hz) at +170ms
  const dubStart = t0 + 0.17;
  const dub = ctx.createOscillator();
  dub.type = 'sine';
  dub.frequency.setValueAtTime(45, dubStart);
  dub.frequency.exponentialRampToValueAtTime(30, dubStart + 0.14);

  const dubGain = ctx.createGain();
  dubGain.gain.setValueAtTime(dbToLinear(-8), dubStart);
  dubGain.gain.exponentialRampToValueAtTime(0.0001, dubStart + 0.15);
  dub.connect(dubGain);
  dubGain.connect(master);
  dub.start(dubStart);
  dub.stop(dubStart + 0.16);
}

/**
 * 3. High-passed white-noise net snap + warm band-passed pink-noise stadium crowd swell on goal completion.
 */
export function playNetSwishAndRoar(
  ctx: BaseAudioContext,
  destination: AudioNode,
  startTime = 0,
  gainMultiplier = 1
): void {
  const t0 = Math.max(0, startTime);
  const master = ctx.createGain();
  master.gain.setValueAtTime(Math.max(0.0001, gainMultiplier), t0);
  master.connect(destination);

  // Crisp net swish snap (160ms white noise -> highpass 1800Hz)
  const swishDur = 0.18;
  const swishSrc = ctx.createBufferSource();
  swishSrc.buffer = createNoiseBuffer(ctx, swishDur, false);
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(1800, t0);
  const swishGain = ctx.createGain();
  swishGain.gain.setValueAtTime(0.0001, t0);
  swishGain.gain.linearRampToValueAtTime(dbToLinear(-9), t0 + 0.025);
  swishGain.gain.exponentialRampToValueAtTime(0.0001, t0 + swishDur);
  swishSrc.connect(hp);
  hp.connect(swishGain);
  swishGain.connect(master);
  swishSrc.start(t0);
  swishSrc.stop(t0 + swishDur + 0.02);

  // Warm stadium crowd roar swell (900ms pink noise -> bandpass 420Hz -> 880Hz)
  const roarDur = 0.9;
  const roarSrc = ctx.createBufferSource();
  roarSrc.buffer = createNoiseBuffer(ctx, roarDur, true);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.setValueAtTime(1.1, t0 + 0.04);
  bp.frequency.setValueAtTime(420, t0 + 0.04);
  bp.frequency.exponentialRampToValueAtTime(880, t0 + 0.38);
  bp.frequency.exponentialRampToValueAtTime(520, t0 + roarDur);

  const roarGain = ctx.createGain();
  roarGain.gain.setValueAtTime(0.0001, t0 + 0.04);
  roarGain.gain.linearRampToValueAtTime(dbToLinear(-8), t0 + 0.24);
  roarGain.gain.exponentialRampToValueAtTime(0.0001, t0 + roarDur);
  roarSrc.connect(bp);
  bp.connect(roarGain);
  roarGain.connect(master);
  roarSrc.start(t0 + 0.04);
  roarSrc.stop(t0 + roarDur + 0.04);
}

/**
 * 4. Crisp digital telemetry tick (1200Hz sine burst, 18ms) when the Threat/xG meter surges.
 */
export function playThreatTick(
  ctx: BaseAudioContext,
  destination: AudioNode,
  startTime = 0,
  gainMultiplier = 1
): void {
  const t0 = Math.max(0, startTime);
  const master = ctx.createGain();
  master.gain.setValueAtTime(Math.max(0.0001, gainMultiplier), t0);
  master.connect(destination);

  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(1200, t0);

  const env = ctx.createGain();
  env.gain.setValueAtTime(dbToLinear(-13), t0);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.018);

  osc.connect(env);
  env.connect(master);
  osc.start(t0);
  osc.stop(t0 + 0.022);
}

/**
 * 5. Metallic FM burst when a pass breaks a defensive laser lane.
 */
export function playLaserShatter(
  ctx: BaseAudioContext,
  destination: AudioNode,
  startTime = 0,
  gainMultiplier = 1
): void {
  const t0 = Math.max(0, startTime);
  const master = ctx.createGain();
  master.gain.setValueAtTime(Math.max(0.0001, gainMultiplier), t0);
  master.connect(destination);

  // Carrier + high harmonic metallic chirp
  const carrier = ctx.createOscillator();
  carrier.type = 'sawtooth';
  carrier.frequency.setValueAtTime(2200, t0);
  carrier.frequency.exponentialRampToValueAtTime(640, t0 + 0.14);

  const shimmer = ctx.createOscillator();
  shimmer.type = 'triangle';
  shimmer.frequency.setValueAtTime(3400, t0);
  shimmer.frequency.exponentialRampToValueAtTime(1280, t0 + 0.12);

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1850, t0);
  bp.Q.setValueAtTime(2.4, t0);

  const env = ctx.createGain();
  env.gain.setValueAtTime(dbToLinear(-9), t0);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);

  carrier.connect(bp);
  shimmer.connect(bp);
  bp.connect(env);
  env.connect(master);

  carrier.start(t0);
  shimmer.start(t0);
  carrier.stop(t0 + 0.17);
  shimmer.stop(t0 + 0.17);
}

/**
 * 6. Muted low buzz/thud when a tactical error zone or crimson arrow highlights.
 */
export function playErrorBuzz(
  ctx: BaseAudioContext,
  destination: AudioNode,
  startTime = 0,
  gainMultiplier = 1
): void {
  const t0 = Math.max(0, startTime);
  const dur = 0.24;
  const master = ctx.createGain();
  master.gain.setValueAtTime(Math.max(0.0001, gainMultiplier), t0);
  master.connect(destination);

  // Muted low thud body (115Hz -> 58Hz triangle)
  const thud = ctx.createOscillator();
  thud.type = 'triangle';
  thud.frequency.setValueAtTime(115, t0);
  thud.frequency.exponentialRampToValueAtTime(58, t0 + dur);

  // Subtle low-passed sawtooth buzz layer
  const buzz = ctx.createOscillator();
  buzz.type = 'sawtooth';
  buzz.frequency.setValueAtTime(92, t0);
  buzz.frequency.exponentialRampToValueAtTime(64, t0 + dur);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(260, t0);
  lp.Q.setValueAtTime(1.2, t0);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(dbToLinear(-8), t0 + 0.018);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  thud.connect(lp);
  buzz.connect(lp);
  lp.connect(env);
  env.connect(master);

  thud.start(t0);
  buzz.start(t0);
  thud.stop(t0 + dur + 0.02);
  buzz.stop(t0 + dur + 0.02);
}

/**
 * 100% Procedural Web Audio Tactical SFX trigger (zero external MP3 assets).
 */
export function triggerSfx(
  ctx: BaseAudioContext,
  destination: AudioNode,
  kind: SfxKind,
  startTime: number,
  gainMultiplier = 1
): void {
  const t0 = Math.max(0, startTime);

  switch (kind) {
    case 'openingImpact':
      playOpeningImpact(ctx, destination, t0, gainMultiplier, true);
      return;
    case 'heartbeatPulse':
      playHeartbeatPulse(ctx, destination, t0, gainMultiplier);
      return;
    case 'netSwishAndRoar':
      playNetSwishAndRoar(ctx, destination, t0, gainMultiplier);
      return;
    case 'threatTick':
      playThreatTick(ctx, destination, t0, gainMultiplier);
      return;
    case 'laserShatter':
      playLaserShatter(ctx, destination, t0, gainMultiplier);
      return;
    case 'errorBuzz':
      playErrorBuzz(ctx, destination, t0, gainMultiplier);
      return;
    default:
      break;
  }

  const master = ctx.createGain();
  master.gain.setValueAtTime(Math.max(0.0001, gainMultiplier), t0);
  master.connect(destination);

  switch (kind) {
    case 'whoosh3D': {
      const dur = 0.65;
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, dur, true);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(1.8, t0);
      bp.frequency.setValueAtTime(140, t0);
      bp.frequency.exponentialRampToValueAtTime(950, t0 + 0.28);
      bp.frequency.exponentialRampToValueAtTime(220, t0 + dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(dbToLinear(-10), t0 + 0.22);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      src.connect(bp);
      bp.connect(env);
      env.connect(master);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
      break;
    }

    case 'sceneSwipe': {
      const dur = 0.22;
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, dur, false);

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(600, t0);
      hp.frequency.exponentialRampToValueAtTime(2400, t0 + dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(dbToLinear(-16), t0 + 0.04);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      src.connect(hp);
      hp.connect(env);
      env.connect(master);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
      break;
    }

    case 'ballKick': {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(160, t0);
      osc.frequency.exponentialRampToValueAtTime(48, t0 + 0.065);

      const oscGain = ctx.createGain();
      oscGain.gain.setValueAtTime(dbToLinear(-6), t0);
      oscGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.08);
      osc.connect(oscGain);
      oscGain.connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.09);

      const clickSrc = ctx.createBufferSource();
      clickSrc.buffer = createNoiseBuffer(ctx, 0.02, false);
      const clickFilter = ctx.createBiquadFilter();
      clickFilter.type = 'bandpass';
      clickFilter.frequency.setValueAtTime(1400, t0);
      const clickGain = ctx.createGain();
      clickGain.gain.setValueAtTime(dbToLinear(-12), t0);
      clickGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.015);
      clickSrc.connect(clickFilter);
      clickFilter.connect(clickGain);
      clickGain.connect(master);
      clickSrc.start(t0);
      clickSrc.stop(t0 + 0.02);
      break;
    }

    case 'calloutPop': {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, t0);
      osc.frequency.exponentialRampToValueAtTime(720, t0 + 0.055);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(dbToLinear(-12), t0 + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.065);

      osc.connect(env);
      env.connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.075);
      break;
    }

    case 'lineTick': {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1100, t0);
      osc.frequency.exponentialRampToValueAtTime(600, t0 + 0.025);

      const env = ctx.createGain();
      env.gain.setValueAtTime(dbToLinear(-14), t0);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.028);

      osc.connect(env);
      env.connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.032);
      break;
    }

    case 'rewindSfx': {
      const dur = 0.34;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(280, t0);
      osc.frequency.exponentialRampToValueAtTime(1900, t0 + dur * 0.72);
      osc.frequency.exponentialRampToValueAtTime(420, t0 + dur);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1200, t0);
      bp.Q.setValueAtTime(2.5, t0);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(dbToLinear(-11), t0 + 0.05);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(bp);
      bp.connect(env);
      env.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
      break;
    }

    case 'countdownTick': {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, t0);
      osc.frequency.exponentialRampToValueAtTime(520, t0 + 0.06);

      const env = ctx.createGain();
      env.gain.setValueAtTime(dbToLinear(-10), t0);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07);

      osc.connect(env);
      env.connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.08);
      break;
    }

    case 'logoImpact': {
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(70, t0);
      sub.frequency.exponentialRampToValueAtTime(38, t0 + 0.45);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(dbToLinear(-5), t0);
      subGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.48);
      sub.connect(subGain);
      subGain.connect(master);
      sub.start(t0);
      sub.stop(t0 + 0.5);

      for (const freq of [880, 1320]) {
        const chime = ctx.createOscillator();
        chime.type = 'sine';
        chime.frequency.setValueAtTime(freq, t0);
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(dbToLinear(-16), t0);
        cg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.8);
        chime.connect(cg);
        cg.connect(master);
        chime.start(t0);
        chime.stop(t0 + 0.85);
      }
      break;
    }
  }
}

/**
 * Generates a deterministic frame-accurate SFX timeline for an entire ReelProject,
 * including Subconscious Dopamine cues for opening hooks, shots, laser shatters, threat ticks, and debate traps.
 */
export function buildProjectSfxSchedule(project: ReelProject): ScheduledSfx[] {
  const cues: ScheduledSfx[] = [];
  let cursorMs = 0;

  for (let i = 0; i < project.scenes.length; i++) {
    const scene = project.scenes[i]!;
    const sceneStartSec = cursorMs / 1000;
    const durSec = scene.durationMs / 1000;

    if (i === 0) {
      // Subconscious dopamine opening impact at 0.0s
      cues.push({ timeSec: 0, kind: 'openingImpact', gain: 0.92 });
    }

    if (scene.kind === 'intro_3d') {
      cues.push({ timeSec: sceneStartSec + 0.04, kind: 'whoosh3D', gain: 0.88 });
    } else if (scene.kind === 'outro' || scene.beatRole === 'cta') {
      cues.push({ timeSec: sceneStartSec + 0.05, kind: 'logoImpact', gain: 0.95 });
    } else if (scene.beatRole === 'fix') {
      // Soft airy whoosh on Mistake -> Tactical Fix phase transition
      cues.push({ timeSec: sceneStartSec, kind: 'whoosh3D', gain: 0.92 });
    } else if (i > 0) {
      cues.push({ timeSec: sceneStartSec, kind: 'sceneSwipe', gain: 0.85 });
    }

    // Muted low buzz/thud when Beat 2 tactical error zone highlights
    if (scene.beatRole === 'mistake') {
      cues.push({ timeSec: sceneStartSec + 0.14, kind: 'errorBuzz', gain: 0.92 });
    }

    // Pause-and-Guess / Debate trap heartbeat pulses
    if (scene.kind === 'pause_guess' || scene.vfx?.debateTrap?.enabled) {
      const trapStart = scene.vfx?.debateTrap?.triggerAtSec ?? durSec * 0.25;
      cues.push({ timeSec: sceneStartSec + trapStart, kind: 'heartbeatPulse', gain: 0.95 });
      cues.push({ timeSec: sceneStartSec + trapStart + 0.85, kind: 'heartbeatPulse', gain: 1.05 });
    }

    // Laser passing lanes shatter cue
    if (scene.vfx?.laserLanes) {
      for (const lane of scene.vfx.laserLanes) {
        if (lane.breakAtSec >= 0 && lane.breakAtSec <= durSec) {
          cues.push({
            timeSec: sceneStartSec + lane.breakAtSec,
            kind: 'laserShatter',
            gain: 0.95,
          });
        }
      }
    }

    // Threat / xG meter surge ticks
    if (scene.vfx?.threatMeter?.enabled && scene.vfx.threatMeter.keyframes.length > 1) {
      for (let k = 1; k < scene.vfx.threatMeter.keyframes.length; k++) {
        const kf = scene.vfx.threatMeter.keyframes[k]!;
        cues.push({
          timeSec: sceneStartSec + kf.atRatio * durSec,
          kind: 'threatTick',
          gain: 0.85,
        });
      }
    }

    if (scene.kind === 'wrong_vs_right' && scene.wrongRightConfig) {
      cues.push({ timeSec: sceneStartSec + 0.12, kind: 'errorBuzz', gain: 0.9 });
      cues.push({ timeSec: sceneStartSec + durSec * 0.42, kind: 'whoosh3D', gain: 0.9 });
      cues.push({ timeSec: sceneStartSec + durSec * 0.44, kind: 'rewindSfx', gain: 0.88 });
      for (const ev of scene.wrongRightConfig.wrongEvents) {
        if (ev.type === 'pass' || ev.type === 'shot') {
          const evTime = sceneStartSec + durSec * 0.42 * ev.startRatio;
          cues.push({ timeSec: evTime, kind: 'ballKick', gain: 0.8 });
          if (ev.type === 'pass') {
            cues.push({ timeSec: evTime + 0.012, kind: 'lineTick', gain: 0.85 });
          }
        }
      }
      for (const ev of scene.wrongRightConfig.rightEvents) {
        if (ev.type === 'pass' || ev.type === 'shot') {
          const shotStart = sceneStartSec + durSec * (0.54 + 0.46 * ev.startRatio);
          cues.push({
            timeSec: shotStart,
            kind: 'ballKick',
          });
          if (ev.type === 'pass') {
            cues.push({ timeSec: shotStart + 0.012, kind: 'calloutPop', gain: 0.78 });
          }
          if (ev.type === 'shot') {
            const shotEnd = sceneStartSec + durSec * (0.54 + 0.46 * ev.endRatio);
            cues.push({ timeSec: shotEnd, kind: 'netSwishAndRoar', gain: 0.9 });
          }
        } else if (ev.type === 'callout') {
          cues.push({
            timeSec: sceneStartSec + durSec * (0.54 + 0.46 * ev.startRatio),
            kind: ev.tone === 'danger' ? 'errorBuzz' : 'calloutPop',
          });
        }
      }
    }

    for (const ev of scene.events) {
      const evTime = sceneStartSec + ev.startRatio * durSec;
      if (ev.type === 'pass') {
        // Crisp subtle pop/tick synced to ball pass + soft leather touch
        cues.push({ timeSec: evTime, kind: 'calloutPop', gain: 0.78 });
        cues.push({ timeSec: evTime + 0.014, kind: 'lineTick', gain: 0.86 });
        cues.push({ timeSec: evTime, kind: 'ballKick', gain: 0.72 });
      } else if (ev.type === 'shot') {
        cues.push({ timeSec: evTime, kind: 'ballKick', gain: 1 });
        const goalTime = sceneStartSec + ev.endRatio * durSec;
        cues.push({ timeSec: goalTime, kind: 'netSwishAndRoar', gain: 0.92 });
      } else if (ev.type === 'callout') {
        cues.push({
          timeSec: evTime,
          kind: ev.tone === 'danger' ? 'errorBuzz' : 'calloutPop',
          gain: ev.tone === 'danger' ? 0.9 : 0.8,
        });
      } else if (ev.type === 'formation_bands') {
        for (let b = 0; b < ev.bands.length; b++) {
          cues.push({ timeSec: evTime + b * 0.3, kind: 'lineTick', gain: 0.8 });
        }
      } else if (ev.type === 'countdown') {
        const count = ev.seconds ?? 3;
        const spanSec = Math.max(0.5, (ev.endRatio - ev.startRatio) * durSec);
        for (let s = 0; s < count; s++) {
          cues.push({ timeSec: evTime + (spanSec * s) / count, kind: 'countdownTick', gain: 0.9 });
        }
      }
    }

    if (scene.kind === 'checklist' && scene.checklistItems) {
      const stepSec = Math.min(0.85, (durSec * 0.7) / Math.max(1, scene.checklistItems.length));
      for (let k = 0; k < scene.checklistItems.length; k++) {
        cues.push({ timeSec: sceneStartSec + k * stepSec, kind: 'lineTick', gain: 0.75 });
      }
    }

    cursorMs += scene.durationMs;
  }

  return cues.sort((a, b) => a.timeSec - b.timeSec);
}
